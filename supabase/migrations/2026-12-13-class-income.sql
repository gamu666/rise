-- Class payments count as income (owner request 2026-12-13): the leaderboard used to add up only the amount typed when a
-- lead was marked Элссэн, so tuition recorded in Анги was missing. Re-runnable; run after 2026-12-13-classes.sql.
-- The same text lives in schema.sql.

-- Income, one row per payment. A person in a class counts with the payments recorded there, everyone else with the amount
-- typed when the lead was marked Элссэн, so the same money is never counted twice. Only functions read this view.
create or replace view private.income as
  select l.owner_id, l.branch_id, l.amount, (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date as day
    from public.leads l
   where l.status = 'enrolled' and l.amount > 0 and not exists (select 1 from public.students s where s.lead_id = l.id)
  union all
  select s.manager_id, s.branch_id, p.amount, p.paid_on
    from public.student_payments p join public.students s on s.id = p.student_id;
revoke all on private.income from public, anon, authenticated;

-- A lead handed to another manager takes its student along, so the income and the student stay with the same person.
create or replace function private.student_follows_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.students set manager_id = new.owner_id where lead_id = new.id;
  return null;
end $$;
drop trigger if exists student_follows_lead on public.leads;
create trigger student_follows_lead after update of owner_id on public.leads for each row
  when (new.owner_id is not null and new.owner_id is distinct from old.owner_id) execute function private.student_follows_lead();

create or replace function public.team_ranking(p_from date, p_to date)
returns table (id uuid, name text, level smallint, branch text, me boolean, tasks int, target int, revenue numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  my_branch smallint := private.me_branch();
  my_hidden boolean := private.me_hidden();
begin
  if lvl is null or lvl < 1 then raise exception 'Багийн амжилтыг менежер, удирдлага харна.'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  return query
    select p.id, p.display_name, p.level, b.name, p.id = auth.uid(),
           (select count(*)::int from public.tasks t where t.assignee = p.id and t.status = 'done'
               and coalesce(t.due_date, (t.created_at at time zone 'Asia/Ulaanbaatar')::date) between p_from and p_to),
           (select count(*)::int from public.tasks t where t.assignee = p.id and t.status <> 'cancelled'
               and coalesce(t.due_date, (t.created_at at time zone 'Asia/Ulaanbaatar')::date) between p_from and p_to),
           (select coalesce(sum(i.amount), 0)::numeric from private.income i where i.owner_id = p.id and i.day between p_from and p_to)
      from public.profiles p join public.branches b on b.id = p.branch_id
     where p.active and p.hidden = my_hidden and p.level between 1 and 3 and (lvl = 4 or p.branch_id = my_branch)
     order by 8 desc, p.display_name;
end $$;

create or replace function public.add_student(p_name text, p_phone text, p_group uuid, p_fee numeric, p_due date default null,
  p_paid numeric default 0, p_method text default 'transfer', p_lead uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  g public.class_groups;
  l public.leads;
  v_uid uuid := gen_random_uuid();
  v_sid uuid;
  v_login text;
  v_pwd text := private.gen_password();
begin
  if lvl is null or lvl < 1 then raise exception 'Сурагч бүртгэх эрх менежер, удирдлагад бий.'; end if;
  select * into g from public.class_groups c where c.id = p_group and c.active and private.can_read_group(c.id);
  if g.id is null then raise exception 'Ангиа сонгоно уу.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Сурагчийн нэрийг бичнэ үү.'; end if;
  if coalesce(p_fee, -1) < 0 or coalesce(p_paid, 0) < 0 then raise exception 'Төлбөрийн дүнгээ шалгана уу.'; end if;
  if p_lead is not null then
    select * into l from public.leads x where x.id = p_lead and x.status = 'enrolled'
       and (x.owner_id = auth.uid() or private.can_see_branch(x.branch_id));
    if l.id is null then raise exception 'Элссэн харилцагч олдсонгүй.'; end if;
    if exists (select 1 from public.students s where s.lead_id = p_lead) then raise exception 'Энэ хүн сурагчаар бүртгэгдсэн байна.'; end if;
  end if;
  v_login := 'st' || nextval('private.student_login_no');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_login || '@therise.invalid',
          extensions.crypt(v_pwd, extensions.gen_salt('bf', 10)), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('login', v_login), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
  values (gen_random_uuid(), v_uid, v_uid::text,
          jsonb_build_object('sub', v_uid::text, 'email', v_login || '@therise.invalid', 'email_verified', true, 'phone_verified', false),
          'email', now(), now());
  insert into public.students (user_id, login, lead_id, name, phone, branch_id, manager_id, created_by)
  values (v_uid, v_login, p_lead, btrim(p_name), nullif(btrim(coalesce(p_phone, '')), ''), g.branch_id,
          coalesce(l.owner_id, case when lvl <= 3 then auth.uid() end), auth.uid())
  returning id into v_sid;
  insert into public.class_members (group_id, student_id, fee, due_date) values (g.id, v_sid, p_fee, p_due);
  if coalesce(p_paid, 0) > 0 then
    insert into public.student_payments (group_id, student_id, amount, paid_on, method, recorded_by)
    values (g.id, v_sid, p_paid,
            case when p_paid = l.amount and l.enrolled_at is not null then (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date
                 else private.ub_today() end, p_method, auth.uid());
  end if;
  return jsonb_build_object('id', v_sid, 'login', v_login, 'password', v_pwd);
end $$;
