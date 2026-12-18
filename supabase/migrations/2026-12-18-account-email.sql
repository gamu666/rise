-- 2026-12-18: every account (staff and students) keeps a verified e-mail address (owner request).
-- It is used for a 6-digit code when somebody forgets the password, and when a leader loses the phone with the
-- authenticator app. The e-mail alone never opens an account: after a password reset a leader still enters the phone
-- code, and a lost phone is replaced only after the password AND the e-mail code. Codes are sent by the Edge Function
-- `account-email`; the functions named svc_* below are for that function alone (service role).

create table if not exists private.account_emails (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists private.email_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('verify', 'reset', 'phone')),
  email text not null,
  code_hash text not null,
  attempts smallint not null default 0,
  used_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists email_codes_user_idx on private.email_codes (user_id, purpose, created_at desc);

create or replace function private.code_hash(p_user uuid, p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_user::text || ':' || p_code, 'sha256'), 'hex')
$$;

-- A new code for (user, purpose). At most 5 codes an hour for one person; older unused codes of the same purpose stop working.
create or replace function private.issue_code(p_user uuid, p_purpose text, p_email text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_code text := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
begin
  if (select count(*) from private.email_codes where user_id = p_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Хэт олон код хүссэн байна. 1 цагийн дараа дахин оролдоно уу.';
  end if;
  update private.email_codes set used_at = now() where user_id = p_user and purpose = p_purpose and used_at is null;
  insert into private.email_codes (user_id, purpose, email, code_hash, expires_at)
  values (p_user, p_purpose, lower(btrim(p_email)), private.code_hash(p_user, v_code), now() + interval '15 minutes');
  delete from private.email_codes where created_at < now() - interval '2 days';
  return v_code;
end $$;

-- Checks a code; true once, for the newest unused code. Five wrong tries end that code.
create or replace function private.use_code(p_user uuid, p_purpose text, p_code text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare r private.email_codes;
begin
  select * into r from private.email_codes
   where user_id = p_user and purpose = p_purpose and used_at is null and expires_at > now()
   order by created_at desc limit 1 for update;
  if r.id is null then return null; end if;
  if r.code_hash <> private.code_hash(p_user, regexp_replace(coalesce(p_code, ''), '\D', '', 'g')) then
    update private.email_codes set attempts = attempts + 1, used_at = case when attempts + 1 >= 5 then now() end where id = r.id;
    return null;
  end if;
  update private.email_codes set used_at = now() where id = r.id;
  return r.email;
end $$;

-- ───────────────────────── for the signed-in person
-- {email, verified}: the page asks for an e-mail until it is verified.
create or replace function public.my_email() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', e.email, 'verified', e.verified_at is not null)
    from (select auth.uid() as id) me left join private.account_emails e on e.user_id = me.id
   where me.id is not null
$$;
revoke all on function public.my_email() from public, anon;
grant execute on function public.my_email() to authenticated;

-- Confirms the code sent to a new address and saves the address.
create or replace function public.confirm_my_email(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  if auth.uid() is null then raise exception 'Нэвтрээгүй байна.'; end if;
  v_email := private.use_code(auth.uid(), 'verify', p_code);
  if v_email is null then raise exception 'Код буруу эсвэл хугацаа нь дууссан байна.'; end if;
  insert into private.account_emails (user_id, email, verified_at) values (auth.uid(), v_email, now())
  on conflict (user_id) do update set email = excluded.email, verified_at = now(), updated_at = now();
  return public.my_email();
end $$;
revoke all on function public.confirm_my_email(text) from public, anon;
grant execute on function public.confirm_my_email(text) to authenticated;

-- ───────────────────────── for the Edge Function (service role only)
-- The signed-in person asks for a code to a new address: the Edge Function checks who they are, then calls this.
create or replace function public.svc_code_for_new_email(p_user uuid, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if lower(btrim(p_email)) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or lower(btrim(p_email)) like '%@therise.invalid' then
    raise exception 'Имэйл хаяг буруу байна.';
  end if;
  return private.issue_code(p_user, 'verify', p_email);
end $$;

-- Forgotten password / lost phone: the account behind a sign-in name and its verified address (no rows when none).
create or replace function public.svc_account(p_auth_email text)
returns table (user_id uuid, email text, leader boolean, active boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, e.email,
         exists (select 1 from public.profiles p where p.id = u.id and p.level >= 2),
         coalesce((select p.active from public.profiles p where p.id = u.id),
                  (select s.active from public.students s where s.user_id = u.id), false)
    from auth.users u join private.account_emails e on e.user_id = u.id and e.verified_at is not null
   where u.email = lower(btrim(p_auth_email))
$$;

create or replace function public.svc_issue_code(p_user uuid, p_purpose text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_email text := (select email from private.account_emails where user_id = p_user and verified_at is not null);
begin
  if p_purpose not in ('reset', 'phone') or v_email is null then raise exception 'no verified email'; end if;
  return private.issue_code(p_user, p_purpose, v_email);
end $$;

-- Uses a code. For 'phone' the old authenticator is removed, so the person sets up the new phone right away.
-- For 'reset' the person is signed out everywhere; the Edge Function then sets the new password.
create or replace function public.svc_use_code(p_user uuid, p_purpose text, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_purpose not in ('reset', 'phone') or private.use_code(p_user, p_purpose, p_code) is null then return false; end if;
  if p_purpose = 'phone' then delete from auth.mfa_factors where user_id = p_user; end if;
  if p_purpose = 'reset' then
    delete from auth.sessions where user_id = p_user;
    update public.profiles set must_change_password = false where id = p_user;
    update public.students set must_change_password = false where user_id = p_user;
  end if;
  return true;
end $$;

revoke all on function public.svc_code_for_new_email(uuid, text), public.svc_account(text), public.svc_issue_code(uuid, text),
  public.svc_use_code(uuid, text, text) from public, anon, authenticated;
grant execute on function public.svc_code_for_new_email(uuid, text), public.svc_account(text), public.svc_issue_code(uuid, text),
  public.svc_use_code(uuid, text, text) to service_role;

-- The general director sees whose address is verified on the accounts page.
drop function if exists public.admin_accounts();
create or replace function public.admin_accounts()
returns table (id uuid, login text, display_name text, role text, level smallint, branch_id smallint, active boolean,
               must_change_password boolean, last_sign_in_at timestamptz, created_at timestamptz, two_step boolean, email text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.login, p.display_name, p.role, p.level, p.branch_id, p.active, p.must_change_password,
         u.last_sign_in_at, p.created_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         (select e.email from private.account_emails e where e.user_id = p.id and e.verified_at is not null)
    from public.profiles p join auth.users u on u.id = p.id
   where private.is_gd() and not p.hidden
   order by p.level desc, p.branch_id nulls first, p.login
$$;
revoke all on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;

notify pgrst, 'reload schema';
