-- 2026-12-17: two-step sign-in (password + 6-digit code from an authenticator app) for leaders.
-- Leaders = general director, branch directors, senior managers (level >= 2). Their data opens only in a session that
-- has passed the second step (JWT "aal" = aal2). A leader who has not set it up yet can still sign in with the password,
-- but the server returns nothing until they finish the setup; the sign-in page walks them through it first.
-- Recovery: a general director clears another person's two-step setup (admin_reset_two_step); that person sets it up
-- again at their next sign-in. Two general director accounts can do this for each other; the SQL editor is the last resort:
--   delete from auth.mfa_factors where user_id = (select id from public.profiles where login = '<login>');

-- true when the signed-in person may read and change data in this session.
create or replace function private.two_step_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from public.profiles where id = auth.uid() and active and level >= 2)
$$;
grant execute on function private.two_step_ok() to anon, authenticated;

-- Every API request (tables and functions) runs this first. Anonymous visitors and students pass straight through.
create or replace function public.rise_before_request() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.two_step_ok() then
    raise exception 'TWO_STEP_REQUIRED' using errcode = '42501',
      hint = 'Удирдлагын данс 2 алхамт баталгаажуулалтаар нэвтэрнэ.';
  end if;
end $$;
revoke all on function public.rise_before_request() from public;
grant execute on function public.rise_before_request() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request to 'public.rise_before_request';
notify pgrst, 'reload config';

-- Realtime and file storage do not pass through the API above, so every table and the file store get the same rule.
do $$
declare t record;
begin
  for t in select schemaname, tablename from pg_tables
            where (schemaname = 'public' and rowsecurity) or (schemaname = 'storage' and tablename = 'objects') loop
    execute format('drop policy if exists two_step on %I.%I', t.schemaname, t.tablename);
    execute format('create policy two_step on %I.%I as restrictive for all to authenticated using ((select private.two_step_ok())) with check ((select private.two_step_ok()))',
                   t.schemaname, t.tablename);
  end loop;
end $$;

-- Accounts list for the general director: who has finished the two-step setup.
drop function if exists public.admin_accounts();
create or replace function public.admin_accounts()
returns table (id uuid, login text, display_name text, role text, level smallint, branch_id smallint, active boolean,
               must_change_password boolean, last_sign_in_at timestamptz, created_at timestamptz, two_step boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.login, p.display_name, p.role, p.level, p.branch_id, p.active, p.must_change_password,
         u.last_sign_in_at, p.created_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
    from public.profiles p join auth.users u on u.id = p.id
   where private.is_gd() and not p.hidden
   order by p.level desc, p.branch_id nulls first, p.login
$$;
revoke all on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;

-- Lost or replaced phone: the general director clears the person's authenticator and signs them out everywhere.
create or replace function public.admin_reset_two_step(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал 2 алхамт баталгаажуулалтыг шинэчилнэ.'; end if;
  if p_user = auth.uid() then raise exception 'Өөрийнхөө тохиргоог өөр ерөнхий захирлын данснаас шинэчилнэ.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Данс олдсонгүй.'; end if;
  delete from auth.mfa_factors where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end $$;
revoke all on function public.admin_reset_two_step(uuid) from public, anon;
grant execute on function public.admin_reset_two_step(uuid) to authenticated;
