-- 2026-12-22 (owner request): a prepayment at enrolment and the balance paid later.
--  • leads.amount stays what was paid at enrolment (the prepayment); leads.balance is what is still owed, balance_due the
--    promised day. Existing rows have no balance, so nothing changes for them.
--  • record_lead_payment records a later part (lead_payments) with its own day; a manager's entry waits for approval like
--    every other payment, then counts as income on that day. add_student moves these rows into the class.
--  • leads.course has room for any number of courses, on the website form too.
--  • the approval list, approvals, reminders, offboarding and the income view know the new rows.
-- Re-runnable, one transaction. The same text lives in schema.sql.
begin;

alter table public.leads add column if not exists balance numeric(12, 0) check (balance is null or balance >= 0);
alter table public.leads add column if not exists balance_due date;
alter table public.leads add column if not exists balance_paid numeric(12, 0) not null default 0;

-- a person may take any number of courses, joined with ' + ' in leads.course: room for all the names
alter table public.leads drop constraint if exists leads_course_check;
alter table public.leads add constraint leads_course_check check (course is null or char_length(course) <= 400);

create or replace function public.submit_web_lead(p_name text, p_phone text, p_course text, p_time text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{8}$' then
    raise exception 'Нэр, 8 оронтой утасны дугаараа шалгана уу.';
  end if;
  perform private.web_signup_gate();
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, preferred_time)
  values (left(btrim(p_name), 120), v_phone, left(nullif(btrim(coalesce(p_course, '')), ''), 400), 'web', left(p_time, 40));
  return true;
end $$;

create or replace function public.register_web(p_name text, p_phone text, p_course text, p_manager uuid,
                                                p_branch smallint, p_schedule jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_course text := left(nullif(btrim(coalesce(p_course, '')), ''), 400);
  v_owner uuid;
  v_branch smallint;
  v_days constant text[] := array['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'];
  v_seen int[] := '{}';
  v_plan jsonb := '[]'::jsonb;
  v_text text[] := '{}';
  e jsonb; d int; f text; t text;
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{8}$' then
    raise exception 'Нэр, 8 оронтой утасны дугаараа шалгана уу.';
  end if;
  if v_course is null then raise exception 'Сургалтаа сонгоно уу.'; end if;
  if p_manager is not null then
    select p.id, p.branch_id into v_owner, v_branch from public.profiles p
     where p.id = p_manager and p.active and not p.hidden and p.role in ('manager', 'senior_manager');
    if v_owner is null then raise exception 'Сонгосон менежер олдсонгүй. Жагсаалтаас дахин сонгоно уу.'; end if;
  else
    select b.id into v_branch from public.branches b where b.id = p_branch and b.active;
    if v_branch is null then raise exception 'Суралцах салбараа сонгоно уу.'; end if;
  end if;
  if p_schedule is null or jsonb_typeof(p_schedule) <> 'array' or jsonb_array_length(p_schedule) not between 1 and 7 then
    raise exception 'Суралцах өдрөө сонгоно уу.';
  end if;
  for e in select value from jsonb_array_elements(p_schedule) order by value->>'d' loop
    d := case when e->>'d' ~ '^[0-6]$' then (e->>'d')::int end;
    f := e->>'from'; t := e->>'to';
    if d is null or d = any (v_seen)
       or coalesce(f, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(t, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or t <= f then
      raise exception 'Хуваарийн өдөр, цагаа шалгана уу.';
    end if;
    v_seen := v_seen || d;
    v_plan := v_plan || jsonb_build_array(jsonb_build_object('d', d, 'from', f, 'to', t));
    v_text := v_text || (v_days[d + 1] || ' ' || f || '–' || t);
  end loop;
  perform private.web_signup_gate();
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received today; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, branch_id, owner_id, preferred_time, schedule)
  values (left(btrim(p_name), 120), v_phone, v_course, 'web', v_branch, v_owner, array_to_string(v_text, ', '), v_plan);
  return true;
end $$;

create or replace function private.leads_credit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and coalesce(current_setting('rise.offboard', true), '') <> 'on' then
    new.credited_to := case when tg_op = 'UPDATE' then old.credited_to end;
  end if;
  if auth.uid() is not null and coalesce(current_setting('rise.balance', true), '') <> 'on' then
    new.balance_paid := case when tg_op = 'UPDATE' then old.balance_paid else 0 end;
    -- in a class the fee and the balance live there (class_members, student_payments)
    if tg_op = 'UPDATE' and new.balance > 0 and new.balance is distinct from old.balance
       and exists (select 1 from public.students s where s.lead_id = new.id) then
      raise exception 'Энэ хүн ангид бүртгэгдсэн. Үлдэгдлийг Анги хэсэгт бүртгэнэ үү.';
    end if;
  end if;
  return new;
end $$;

-- ───────────── balance payments of an enrolled person who is in no class yet (owner request 2026-12-22): the prepayment is
-- leads.amount on its own day; each later part is a row here with its own day and approval. add_student moves the rows into
-- student_payments, so the same money is never counted twice. Written only by the functions below.
create table if not exists public.lead_payments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  amount numeric(12, 0) not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('transfer', 'cash', 'card', 'qpay', 'loan', 'other')),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  approval text not null default 'pending' check (approval in ('pending', 'approved', 'rejected')),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 200),
  credited_to uuid references public.profiles (id) on delete set null
);
create index if not exists lead_payments_lead_idx on public.lead_payments (lead_id);
alter table public.lead_payments enable row level security;
-- whoever sees the lead sees its payments (the leads policies apply inside this check)
drop policy if exists lead_payments_read on public.lead_payments;
create policy lead_payments_read on public.lead_payments for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));
revoke insert, update, delete, truncate on public.lead_payments from authenticated;
revoke all on public.lead_payments from anon;

create or replace view private.income as
  select coalesce(l.credited_to, l.owner_id) as owner_id, l.branch_id, l.amount, (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date as day
    from public.leads l
   where l.status = 'enrolled' and l.amount > 0 and l.pay_approval = 'approved'
     and not exists (select 1 from public.students s where s.lead_id = l.id)
  union all
  select coalesce(p.credited_to, l.owner_id), l.branch_id, p.amount, p.paid_on
    from public.lead_payments p join public.leads l on l.id = p.lead_id
   where l.status = 'enrolled' and p.approval = 'approved'
  union all
  select coalesce(p.credited_to, s.manager_id), s.branch_id, p.amount, p.paid_on
    from public.student_payments p join public.students s on s.id = p.student_id
   where p.approval = 'approved';
revoke all on private.income from public, anon, authenticated;

create or replace function public.add_student(p_name text, p_phone text, p_group uuid, p_fee numeric, p_due date default null,
  p_paid numeric default 0, p_method text default 'transfer', p_lead uuid default null, p_paid_on date default null, p_manager uuid default null)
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
  if p_paid_on > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  if p_manager is not null and not private.can_give_student(p_manager, g.branch_id) then raise exception 'Хариуцах менежерээ жагсаалтаас сонгоно уу.'; end if;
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
          coalesce(l.owner_id, p_manager, case when lvl <= 3 then auth.uid() end), auth.uid())
  returning id into v_sid;
  insert into public.class_members (group_id, student_id, fee, due_date) values (g.id, v_sid, p_fee, p_due);
  if coalesce(p_paid, 0) > 0 then
    insert into public.student_payments (group_id, student_id, amount, paid_on, method, recorded_by)
    values (g.id, v_sid, p_paid,
            coalesce(p_paid_on, case when p_paid = l.amount then (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date end, private.ub_today()),
            p_method, auth.uid());
  end if;
  if p_lead is not null then
    -- balance payments made before the class come along with their own day and approval; the class keeps the balance from here
    if p_fee < coalesce(p_paid, 0) + (select coalesce(sum(p.amount), 0) from public.lead_payments p where p.lead_id = p_lead and p.approval <> 'rejected') then
      raise exception 'Төлсөн дүн нийт төлбөрөөс их байна.';
    end if;
    perform set_config('rise.pay_ok', 'on', true);
    insert into public.student_payments (group_id, student_id, amount, paid_on, method, recorded_by, created_at, approval, approved_by, approved_at, reject_reason, credited_to)
    select g.id, v_sid, p.amount, p.paid_on, p.method, p.recorded_by, p.created_at, p.approval, p.approved_by, p.approved_at, p.reject_reason, p.credited_to
      from public.lead_payments p where p.lead_id = p_lead;
    perform set_config('rise.pay_ok', 'off', true);
    delete from public.lead_payments where lead_id = p_lead;
    perform set_config('rise.balance', 'on', true);
    update public.leads set balance = null, balance_due = null, balance_paid = 0
     where id = p_lead and (balance is not null or balance_due is not null or balance_paid <> 0);
    perform set_config('rise.balance', 'off', true);
  end if;
  return jsonb_build_object('id', v_sid, 'login', v_login, 'password', v_pwd);
end $$;

create or replace function public.save_certificate(p_group uuid, p_student uuid, p_status text, p_print_name text, p_fee numeric,
  p_paid_on date, p_method text)
returns public.certificate_orders language plpgsql security definer set search_path = '' as $$
declare r public.certificate_orders;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн сертификатыг хариуцах эрхгүй.'; end if;
  if not exists (select 1 from public.exam_results e where e.group_id = p_group and e.student_id = p_student and e.exam = 'final' and e.score >= 70) then
    raise exception 'Төгсөлтийн шалгалтад 70-аас дээш оноо авсны дараа захиална.';
  end if;
  if (select m.fee from public.class_members m where m.group_id = p_group and m.student_id = p_student)
     > (select coalesce(sum(p.amount), 0) from public.student_payments p where p.group_id = p_group and p.student_id = p_student and p.approval <> 'rejected') then
    raise exception 'Сургалтын төлбөр дутуу байна.';
  end if;
  -- the second course of a two-course enrolment has fee 0: its price is inside the first class (2026-12-22)
  if exists (select 1 from public.class_members m where m.group_id = p_group and m.student_id = p_student and m.fee = 0)
     and exists (select 1 from public.class_members m where m.student_id = p_student and m.group_id <> p_group and m.status <> 'left'
                   and m.fee > (select coalesce(sum(p.amount), 0) from public.student_payments p where p.group_id = m.group_id and p.student_id = p_student and p.approval <> 'rejected')) then
    raise exception 'Сургалтын төлбөр дутуу байна.';
  end if;
  if p_paid_on is null or p_paid_on > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  insert into public.certificate_orders (group_id, student_id, status, print_name, fee, paid_on, method, created_by)
  values (p_group, p_student, p_status, btrim(p_print_name), p_fee, p_paid_on, p_method, auth.uid())
  on conflict (group_id, student_id) do update set status = excluded.status, print_name = excluded.print_name, fee = excluded.fee,
    paid_on = excluded.paid_on, method = excluded.method, updated_at = now()
  returning * into r;
  return r;
end $$;

create or replace function public.pending_payments()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lvl smallint := private.me_level();
begin
  if lvl is null or lvl < 2 then raise exception 'Төлбөрийг ахлах менежер, салбарын захирал, ерөнхий захирал батална.'; end if;
  return coalesce((select jsonb_agg(x order by x->>'state', x->>'created_at') from (
    select jsonb_build_object('kind', 'lead', 'id', l.id, 'name', l.name, 'course', l.course, 'amount', l.amount,
             'paid_on', (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date, 'method', null,
             'manager', o.display_name, 'branch', b.name, 'branch_id', l.branch_id, 'created_at', l.updated_at,
             'state', l.pay_approval, 'reason', l.pay_reject_reason, 'balance', l.balance) x
      from public.leads l left join public.profiles o on o.id = l.owner_id left join public.branches b on b.id = l.branch_id
     where l.status = 'enrolled' and l.amount > 0 and l.pay_approval <> 'approved' and private.can_approve(l.branch_id)
       and not exists (select 1 from public.students s where s.lead_id = l.id)
    union all
    select jsonb_build_object('kind', 'lead_payment', 'id', p.id, 'name', l.name, 'course', l.course, 'amount', p.amount,
             'paid_on', p.paid_on, 'method', p.method, 'manager', coalesce(o.display_name, r.display_name),
             'branch', b.name, 'branch_id', l.branch_id, 'created_at', p.created_at, 'state', p.approval, 'reason', p.reject_reason, 'balance', l.balance)
      from public.lead_payments p join public.leads l on l.id = p.lead_id
      left join public.profiles o on o.id = l.owner_id left join public.profiles r on r.id = p.recorded_by
      left join public.branches b on b.id = l.branch_id
     where l.status = 'enrolled' and p.approval <> 'approved' and private.can_approve(l.branch_id)
    union all
    select jsonb_build_object('kind', 'payment', 'id', p.id, 'name', s.name, 'course', g.name, 'amount', p.amount,
             'paid_on', p.paid_on, 'method', p.method, 'manager', coalesce(o.display_name, r.display_name),
             'branch', b.name, 'branch_id', s.branch_id, 'created_at', p.created_at, 'state', p.approval, 'reason', p.reject_reason)
      from public.student_payments p join public.students s on s.id = p.student_id
      left join public.class_groups g on g.id = p.group_id left join public.profiles o on o.id = s.manager_id
      left join public.profiles r on r.id = p.recorded_by left join public.branches b on b.id = s.branch_id
     where p.approval <> 'approved' and private.can_approve(s.branch_id)
    limit 500) t), '[]'::jsonb);
end $$;

create or replace function public.approve_payment(p_kind text, p_id uuid, p_ok boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not coalesce(p_ok, false) and v_reason is null then raise exception 'Татгалзах шалтгаанаа бичнэ үү.'; end if;
  perform set_config('rise.pay_ok', 'on', true);
  if p_kind = 'lead' then
    update public.leads l set pay_approval = case when p_ok then 'approved' else 'rejected' end,
           pay_approved_by = auth.uid(), pay_approved_at = now(), pay_reject_reason = case when p_ok then null else left(v_reason, 200) end
     where l.id = p_id and l.status = 'enrolled' and private.can_approve(l.branch_id);
  elsif p_kind = 'lead_payment' then
    update public.lead_payments p set approval = case when p_ok then 'approved' else 'rejected' end,
           approved_by = auth.uid(), approved_at = now(), reject_reason = case when p_ok then null else left(v_reason, 200) end
      from public.leads l
     where p.id = p_id and l.id = p.lead_id and private.can_approve(l.branch_id);
  elsif p_kind = 'payment' then
    update public.student_payments p set approval = case when p_ok then 'approved' else 'rejected' end,
           approved_by = auth.uid(), approved_at = now(), reject_reason = case when p_ok then null else left(v_reason, 200) end
      from public.students s
     where p.id = p_id and s.id = p.student_id and private.can_approve(s.branch_id);
  end if;
  if not found then
    perform set_config('rise.pay_ok', 'off', true);
    raise exception 'Төлбөр олдсонгүй эсвэл батлах эрхгүй.';
  end if;
  perform set_config('rise.pay_ok', 'off', true);
end $$;

-- ───────────── balance payments (owner request 2026-12-22)
-- leads.balance goes down with every payment that is not refused, and comes back when one is refused or removed.
create or replace function private.lead_payments_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_lead uuid := case when tg_op = 'DELETE' then old.lead_id else new.lead_id end;
  v_was numeric := 0; v_is numeric := 0;
begin
  if tg_op <> 'INSERT' and old.approval <> 'rejected' then v_was := old.amount; end if;
  if tg_op <> 'DELETE' and new.approval <> 'rejected' then v_is := new.amount; end if;
  perform set_config('rise.balance', 'on', true);
  update public.leads l set balance = greatest(0, coalesce(l.balance, 0) + v_was - v_is),
         balance_paid = (select coalesce(sum(p.amount), 0) from public.lead_payments p where p.lead_id = v_lead and p.approval = 'approved')
   where l.id = v_lead;
  perform set_config('rise.balance', 'off', true);
  return null;
end $$;
drop trigger if exists lead_payments_sync on public.lead_payments;
create trigger lead_payments_sync after insert or delete or update of approval, amount on public.lead_payments
  for each row execute function private.lead_payments_sync();

create or replace function public.record_lead_payment(p_lead uuid, p_amount numeric, p_day date, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.leads; r public.lead_payments; v_ok boolean;
begin
  -- the lead row is locked, so two people recording at the same moment cannot both pass the balance check
  select * into l from public.leads x where x.id = p_lead and (x.owner_id = auth.uid() or private.can_see_branch(x.branch_id)) for update;
  if l.id is null or coalesce(private.me_level(), 0) < 1 then raise exception 'Энэ хүний төлбөрийг бүртгэх эрхгүй.'; end if;
  if l.status <> 'enrolled' then raise exception 'Үлдэгдэл төлбөрийг элссэн хүнд бүртгэнэ.'; end if;
  if exists (select 1 from public.students s where s.lead_id = p_lead) then raise exception 'Энэ хүн ангид бүртгэгдсэн. Төлбөрийг Анги хэсэгт бүртгэнэ үү.'; end if;
  if p_day is null or p_day > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Төлбөрийн дүнгээ шалгана уу.'; end if;
  if p_amount > coalesce(l.balance, 0) then
    raise exception '%', case when coalesce(l.balance, 0) = 0 then 'Төлбөр бүрэн төлөгдсөн байна.'
                              else 'Үлдэгдэл ' || private.money(l.balance) || ' байна. Дүнгээ шалгана уу.' end;
  end if;
  v_ok := private.can_approve(l.branch_id);
  insert into public.lead_payments (lead_id, amount, paid_on, method, recorded_by, approval, approved_by, approved_at)
  values (p_lead, p_amount, p_day, p_method, auth.uid(), case when v_ok then 'approved' else 'pending' end,
          case when v_ok then auth.uid() end, case when v_ok then now() end) returning * into r;
  select * into l from public.leads x where x.id = p_lead;
  return jsonb_build_object('lead', to_jsonb(l), 'payment', to_jsonb(r));
end $$;

-- A wrong entry is removed by a leader, as with class payments.
create or replace function public.delete_lead_payment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.lead_payments p using public.leads l
   where p.id = p_id and l.id = p.lead_id and private.can_see_branch(l.branch_id);
  if not found then raise exception 'Буруу бүртгэсэн төлбөрийг зөвхөн удирдлага устгана.'; end if;
end $$;
revoke execute on function public.record_lead_payment(uuid, numeric, date, text), public.delete_lead_payment(uuid) from public, anon;
grant execute on function public.record_lead_payment(uuid, numeric, date, text), public.delete_lead_payment(uuid) to authenticated;

create or replace function public.offboard_staff(p_user uuid, p_moves jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
  m jsonb;
  v_kind text; v_id uuid; v_to uuid; v_lead uuid;
  n_leads int := 0; n_students int := 0; n_groups int := 0; v_left int;
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал ажилтныг чөлөөлнө.'; end if;
  if p_user = auth.uid() then raise exception 'Өөрийгөө чөлөөлөх боломжгүй.'; end if;
  select * into t from public.profiles where id = p_user for update;
  if t.id is null then raise exception 'Данс олдсонгүй.'; end if;
  if t.left_at is not null then raise exception 'Энэ ажилтан аль хэдийн чөлөөлөгдсөн.'; end if;
  if jsonb_typeof(coalesce(p_moves, '[]'::jsonb)) <> 'array' then raise exception 'Хуваарилалт буруу байна.'; end if;
  perform set_config('rise.offboard', 'on', true);

  -- income already taken stays with the person who took it
  update public.student_payments p set credited_to = p_user
    from public.students s where s.id = p.student_id and s.manager_id = p_user and p.credited_to is null;
  update public.lead_payments p set credited_to = p_user
    from public.leads l where l.id = p.lead_id and l.owner_id = p_user and p.credited_to is null;
  update public.leads set credited_to = p_user where owner_id = p_user and status = 'enrolled' and credited_to is null;

  for m in select * from jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) loop
    begin
      v_kind := m->>'kind'; v_id := (m->>'id')::uuid; v_to := (m->>'to')::uuid;
    exception when others then raise exception 'Хуваарилалт буруу байна.';
    end;
    if v_to is null or v_to = p_user then raise exception 'Хүлээн авах ажилтнаа сонгоно уу.'; end if;
    if v_kind = 'lead' then
      if not exists (select 1 from public.leads l join public.profiles x on x.id = v_to
                      where l.id = v_id and l.owner_id = p_user and x.active and x.hidden = t.hidden and x.level between 1 and 3
                        and x.branch_id = coalesce(l.branch_id, t.branch_id)) then
        raise exception 'Харилцагчийг өөрийн салбарын идэвхтэй менежерт өгнө.';
      end if;
      update public.leads set owner_id = v_to where id = v_id;
      n_leads := n_leads + 1;
    elsif v_kind = 'student' then
      if not exists (select 1 from public.students s join public.profiles x on x.id = v_to
                      where s.id = v_id and s.manager_id = p_user and x.active and x.hidden = t.hidden and x.level between 1 and 3
                        and x.branch_id = s.branch_id) then
        raise exception 'Сурагчийг өөрийн салбарын идэвхтэй менежерт өгнө.';
      end if;
      -- the lead goes along, so the student and their lead stay with one person
      select lead_id into v_lead from public.students where id = v_id;
      update public.leads set owner_id = v_to where id = v_lead and owner_id = p_user;
      update public.students set manager_id = v_to where id = v_id;
      n_students := n_students + 1;
    elsif v_kind = 'group' then
      if not exists (select 1 from public.class_groups g join public.profiles x on x.id = v_to
                      where g.id = v_id and g.teacher_id = p_user and x.active and x.hidden = t.hidden and x.role = 'teacher') then
        raise exception 'Ангийг идэвхтэй багшид өгнө.';
      end if;
      update public.class_groups set teacher_id = v_to where id = v_id;
      n_groups := n_groups + 1;
    else
      raise exception 'Хуваарилалт буруу байна.';
    end if;
  end loop;

  select (select count(*) from public.leads where owner_id = p_user and status <> 'lost')
       + (select count(*) from public.students where manager_id = p_user and active)
       + (select count(*) from public.class_groups where teacher_id = p_user and active) into v_left;
  if v_left > 0 then raise exception 'Хүлээлгэж өгөөгүй % зүйл үлдлээ. Бүгдийг хуваарилна уу.', v_left; end if;

  update public.profiles set active = false, left_at = now() where id = p_user;
  delete from auth.sessions where user_id = p_user;
  return jsonb_build_object('leads', n_leads, 'students', n_students, 'groups', n_groups);
end $$;

create or replace function public.push_notes(p_kind text, p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  workday boolean := extract(isodow from today) < 7
    and to_char(today, 'MM-DD') <> all ('{01-01,03-08,06-01,07-11,07-12,07-13,07-14,07-15,11-26,12-29}');
  out jsonb := '[]';
  l public.leads; p public.student_payments; lp public.lead_payments; r public.leave_requests;
  who text; b record; n int; s numeric; txt text; ids uuid[];
begin
  if p_kind = 'pay_lead' then
    select * into l from public.leads where id = p_ref::uuid;
    if not found or l.status <> 'enrolled' or l.pay_approval <> 'pending' or l.updated_at < now() - interval '10 minutes' then return out; end if;
    select private.short_name(display_name) into who from public.profiles where id = coalesce(l.owner_id, l.created_by);
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(l.branch_id), l.owner_id)),
      'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), l.name, private.money(l.amount)), 'tag', 'pay-' || l.id));

  elsif p_kind = 'pay_class' then
    -- the same kind carries a balance paid before a class (lead_payments), so push-send needs no new version
    select * into lp from public.lead_payments where id = p_ref::uuid;
    if found then
      if lp.approval <> 'pending' or lp.created_at < now() - interval '10 minutes' then return out; end if;
      select x.name, x.branch_id, private.short_name(pr.display_name) into txt, n, who
        from public.leads x left join public.profiles pr on pr.id = lp.recorded_by where x.id = lp.lead_id;
      return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(n::smallint), lp.recorded_by)),
        'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), txt, 'үлдэгдэл төлбөр ' || private.money(lp.amount)), 'tag', 'pay-' || lp.id));
    end if;
    select * into p from public.student_payments where id = p_ref::uuid;
    if not found or p.approval <> 'pending' or p.created_at < now() - interval '10 minutes' then return out; end if;
    select s.name, s.branch_id, private.short_name(pr.display_name) into txt, n, who
      from public.students s left join public.profiles pr on pr.id = p.recorded_by where s.id = p.student_id;
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(n::smallint), p.recorded_by)),
      'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), txt, private.money(p.amount)), 'tag', 'pay-' || p.id));

  elsif p_kind = 'leave' then
    select * into r from public.leave_requests where id = p_ref::uuid;
    if not found or r.status <> 'pending' or r.created_at < now() - interval '10 minutes' then return out; end if;
    select private.short_name(display_name) into who from public.profiles where id = r.user_id;
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(private.leave_deciders(r.user_id)),
      'title', 'Чөлөөний хүсэлт', 'body', left(concat(who, ' · ', to_char(r.start_day, 'MM/DD'),
        case when r.end_day > r.start_day then '–' || to_char(r.end_day, 'MM/DD') end, ' · ', r.reason), 180), 'tag', 'leave-' || r.id));

  elsif p_kind <> 'daily' or p_ref is distinct from to_char(today, 'YYYY-MM-DD') then
    return out;
  end if;

  -- ── 1. the general director's morning report
  with yi as (select coalesce(sum(amount), 0) s from private.income where day = today - 1),
       nl as (select count(*) c from public.leads where (created_at at time zone 'Asia/Ulaanbaatar')::date = today - 1),
       ne as (select count(*) c from public.leads where status = 'enrolled' and (enrolled_at at time zone 'Asia/Ulaanbaatar')::date = today - 1),
       staff as (select pf.id from public.profiles pf left join public.branches br on br.id = pf.branch_id
                 where pf.active and not pf.hidden and pf.level < 4 and coalesce(br.active, true)),
       came as (select count(*) c from public.attendance a join staff on staff.id = a.user_id where a.day = today and a.check_in is not null),
       wp as (select (select count(*) from public.leads where status = 'enrolled' and pay_approval = 'pending')
                   + (select count(*) from public.lead_payments where approval = 'pending')
                   + (select count(*) from public.student_payments where approval = 'pending') c),
       wl as (select count(*) c from public.leave_requests where status = 'pending')
  select concat('Өчигдөр: орлого ', private.money(yi.s), ', ', nl.c, ' шинэ харилцагч, ', ne.c, ' элсэлт. ',
                'Өнөөдөр ирсэн: ', came.c, '/', (select count(*) from staff), '.',
                case when wp.c + wl.c > 0 then concat(' Батлах: ', nullif(concat_ws(', ',
                  case when wp.c > 0 then wp.c || ' төлбөр' end, case when wl.c > 0 then wl.c || ' чөлөө' end), ''), '.') end)
    into txt from yi, nl, ne, came, wp, wl;
  select coalesce(array_agg(id), '{}') into ids from public.profiles where active and not hidden and level = 4;
  out := out || jsonb_build_object('users', to_jsonb(ids), 'title', 'Өглөөний тайлан · ' || to_char(today, 'MM/DD'), 'body', txt, 'tag', 'report-' || today);

  -- ── 2. who has not checked in (workdays only), per branch
  if workday then
    for b in select br.id, br.name from public.branches br where br.active order by br.id loop
      select count(*), string_agg(private.short_name(pf.display_name), ', ' order by pf.level desc, pf.display_name)
        into n, txt
        from public.profiles pf
       where pf.active and not pf.hidden and pf.level < 4 and pf.branch_id = b.id
         and not exists (select 1 from public.attendance a where a.user_id = pf.id and a.day = today and a.check_in is not null)
         and not exists (select 1 from public.leave_requests x where x.user_id = pf.id and x.status = 'approved' and today between x.start_day and x.end_day);
      if n > 0 then
        select coalesce(array_agg(id), '{}') into ids from public.profiles
         where active and not hidden and (level = 4 or (level >= 2 and branch_id = b.id));
        out := out || jsonb_build_object('users', to_jsonb(ids), 'title', b.name || ': ' || n || ' хүн ирээгүй',
          'body', left(txt, 180), 'tag', 'absent-' || b.id || '-' || today);
      end if;
    end loop;
  end if;

  -- ── 3. approvals that have waited over 24 hours, to whoever may decide them
  for b in
    select x.users, count(*) c, sum(x.amount) s from (
      select private.pay_deciders(ld.branch_id) users, ld.amount from public.leads ld
       where ld.status = 'enrolled' and ld.pay_approval = 'pending' and ld.updated_at < now() - interval '24 hours'
      union all
      select private.pay_deciders(st.branch_id), sp.amount from public.student_payments sp join public.students st on st.id = sp.student_id
       where sp.approval = 'pending' and sp.created_at < now() - interval '24 hours'
      union all
      select private.pay_deciders(ld.branch_id), bp.amount from public.lead_payments bp join public.leads ld on ld.id = bp.lead_id
       where ld.status = 'enrolled' and bp.approval = 'pending' and bp.created_at < now() - interval '24 hours') x
    group by x.users
  loop
    out := out || jsonb_build_object('users', to_jsonb(b.users), 'title', 'Батлагдаагүй төлбөр',
      'body', b.c || ' төлбөр (' || private.money(b.s) || ') 24 цагаас удаан хүлээж байна. Харилцагч → Төлбөр батлах.', 'tag', 'pay-wait-' || today || '-' || left(md5(b.users::text), 8));
  end loop;
  for b in
    select private.leave_deciders(x.user_id) users, count(*) c from public.leave_requests x
     where x.status = 'pending' and x.created_at < now() - interval '24 hours' group by 1
  loop
    out := out || jsonb_build_object('users', to_jsonb(b.users), 'title', 'Хариугүй чөлөөний хүсэлт',
      'body', b.c || ' хүсэлт 24 цагаас удаан хүлээж байна. Цаг бүртгэл → Ирсэн хүсэлтүүд.', 'tag', 'leave-wait-' || today || '-' || left(md5(b.users::text), 8));
  end loop;

  -- ── 4. unpaid balances, to the responsible manager (Mondays, or any day one is past due)
  for b in
    select x.manager_id, count(*) c, sum(x.owed) s, count(*) filter (where x.due_date <= today) late from (
    select st.manager_id, m.fee - coalesce(pd.s, 0) owed, m.due_date
      from public.class_members m join public.students st on st.id = m.student_id
      left join lateral (select sum(amount) s from public.student_payments sp
                          where sp.group_id = m.group_id and sp.student_id = m.student_id and sp.approval <> 'rejected') pd on true
     where m.status = 'active' and st.active and st.manager_id is not null and m.fee > coalesce(pd.s, 0)
    union all
    -- enrolled with a prepayment, in no class yet
    select ld.owner_id, ld.balance, ld.balance_due from public.leads ld
     where ld.status = 'enrolled' and ld.balance > 0 and ld.owner_id is not null) x
     group by x.manager_id
  loop
    if extract(isodow from today) = 1 or b.late > 0 then
      out := out || jsonb_build_object('users', to_jsonb(array[b.manager_id]), 'title', 'Төлбөрийн үлдэгдэл',
        'body', b.c || ' сурагч үлдэгдэлтэй, нийт ' || private.money(b.s) ||
          case when b.late > 0 then ' (' || b.late || ' нь хугацаа хэтэрсэн)' else '' end || '. Сурагчид → Үлдэгдэлтэй.',
        'tag', 'balance-' || today || '-' || left(b.manager_id::text, 8));
    end if;
  end loop;
  return out;
end $$;

drop trigger if exists lead_payments_push on public.lead_payments;
create trigger lead_payments_push after insert on public.lead_payments for each row execute function private.push_on_class_pay();

commit;
