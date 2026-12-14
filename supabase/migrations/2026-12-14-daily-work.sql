-- What daily work still missed (owner request 2026-12-14): the day a payment was made, the manager responsible for a student,
-- certificates, personal targets and a shared file library. Re-runnable; run after 2026-12-13-class-income.sql.
-- The same text lives in schema.sql.
begin;

create or replace function private.leads_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  lvl smallint := private.me_level();
  my_b smallint := private.me_branch();
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := uid;
    if uid is not null then
      if new.branch_id is null and lvl < 4 then new.branch_id := my_b; end if;
      if new.owner_id is null and lvl <= 1 then new.owner_id := uid; end if;
    end if;
  else
    new.created_at := old.created_at; new.created_by := old.created_by;
  end if;
  if uid is not null and lvl is not null and lvl < 4 then
    -- staff below the general director keep leads inside their own branch
    if new.branch_id is distinct from my_b and not (tg_op = 'UPDATE' and new.branch_id is not distinct from old.branch_id) then
      raise exception 'Зөвхөн өөрийн салбарын харилцагчийг хариуцна.';
    end if;
    if new.owner_id is not null and new.owner_id <> uid
       and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
       and not private.can_assign(new.owner_id) then
      raise exception 'Энэ ажилтанд харилцагч хуваарилах эрхгүй.';
    end if;
  end if;
  if new.status <> 'new' and new.contacted_at is null then new.contacted_at := now(); end if;
  -- the day the money was paid: what the form sends, otherwise the day already kept, otherwise today
  if new.status = 'enrolled' then
    new.enrolled_at := coalesce(new.enrolled_at, case when tg_op = 'UPDATE' then old.enrolled_at end, now());
    if (new.enrolled_at at time zone 'Asia/Ulaanbaatar')::date > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  else new.enrolled_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop function if exists public.add_student(text, text, uuid, numeric, date, numeric, text, uuid);
drop function if exists public.update_student(uuid, text, text, boolean);
-- Registers a student into a group and creates their sign-in. The password is returned once and never stored readable.
-- May the signed-in person make `target` responsible for a student of branch b? Themselves, or someone below them there.
create or replace function private.can_give_student(target uuid, b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles t where t.id = target and t.active and t.level between 1 and 3 and t.branch_id = b)
     and (target = auth.uid() or private.can_assign(target))
$$;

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
  return jsonb_build_object('id', v_sid, 'login', v_login, 'password', v_pwd);
end $$;

create or replace function public.update_student(p_student uuid, p_name text, p_phone text, p_active boolean, p_manager uuid default null)
returns public.students language plpgsql security definer set search_path = '' as $$
declare r public.students;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн бүртгэлийг өөрчлөх эрхгүй.'; end if;
  update public.students set name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone, '')), ''), active = p_active
   where id = p_student returning * into r;
  if p_manager is not null and p_manager is distinct from r.manager_id then
    if not (private.can_see_branch(r.branch_id) and private.can_give_student(p_manager, r.branch_id)) then
      raise exception 'Хариуцах менежерээ жагсаалтаас сонгоно уу.';
    end if;
    -- the lead moves too, so the student's income stays with one person
    update public.leads set owner_id = p_manager where id = r.lead_id;
    update public.students set manager_id = p_manager where id = p_student returning * into r;
  end if;
  if not r.active then delete from auth.sessions where user_id = r.user_id; end if;
  return r;
end $$;

-- ───────────────────────────────────────── certificates, personal targets, shared files (migrations/2026-12-14-daily-work.sql)
-- One certificate per student and group. It can be ordered once the final exam is passed and the tuition is paid in full.
-- The certificate fee is kept here and is not part of the tuition income.
create table if not exists public.certificate_orders (
  group_id uuid not null,
  student_id uuid not null,
  status text not null default 'ordered' check (status in ('ordered', 'printing', 'ready', 'delivered')),
  print_name text not null check (char_length(btrim(print_name)) between 3 and 80),
  fee numeric(12, 0) not null check (fee >= 0),
  paid_on date not null,
  method text not null check (method in ('transfer', 'cash', 'card', 'qpay', 'loan', 'other')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (group_id, student_id),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
alter table public.certificate_orders enable row level security;
drop policy if exists certificate_orders_read on public.certificate_orders;
create policy certificate_orders_read on public.certificate_orders for select to authenticated
  using (private.can_manage_student(student_id) or private.can_teach_group(group_id));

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
     > (select coalesce(sum(p.amount), 0) from public.student_payments p where p.group_id = p_group and p.student_id = p_student) then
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

-- Targets a leader sets for one person. Without a row the pages use their default targets.
create table if not exists public.staff_targets (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  revenue numeric(12, 0)[] not null check (cardinality(revenue) = 3 and 0 < all (revenue)),
  students int[] not null check (cardinality(students) = 3 and 0 < all (students)),
  set_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.staff_targets enable row level security;
drop policy if exists staff_targets_read on public.staff_targets;
create policy staff_targets_read on public.staff_targets for select to authenticated
  using (profile_id = (select auth.uid()) or private.can_assign(profile_id));
drop policy if exists staff_targets_add on public.staff_targets;
create policy staff_targets_add on public.staff_targets for insert to authenticated
  with check (private.can_assign(profile_id) and set_by = (select auth.uid()));
drop policy if exists staff_targets_change on public.staff_targets;
create policy staff_targets_change on public.staff_targets for update to authenticated
  using (private.can_assign(profile_id)) with check (private.can_assign(profile_id) and set_by = (select auth.uid()));

-- Файлууд: every file belongs to the person who added it, who chooses who else sees it. Path: <owner>/<file>.
create table if not exists public.staff_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (char_length(mime) <= 150),
  size bigint not null check (size between 1 and 26214400),
  path text not null unique,
  scope text not null default 'own' check (scope in ('own', 'branch', 'all')),
  branch_id smallint references public.branches (id),
  created_at timestamptz not null default now(),
  check (scope <> 'branch' or branch_id is not null)
);
create index if not exists staff_files_owner_idx on public.staff_files (owner_id);
-- Test accounts and real staff never see each other's files.
create or replace function private.same_side(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles me join public.profiles t on t.id = target
                  where me.id = auth.uid() and me.active and t.hidden = me.hidden)
$$;
alter table public.staff_files enable row level security;
drop policy if exists staff_files_read on public.staff_files;
create policy staff_files_read on public.staff_files for select to authenticated
  using ((select private.me_level()) is not null and (owner_id = (select auth.uid()) or (private.same_side(owner_id)
         and (scope = 'all' or (scope = 'branch' and ((select private.is_gd()) or branch_id = (select private.me_branch())))))));
drop policy if exists staff_files_add on public.staff_files;
create policy staff_files_add on public.staff_files for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.me_level()) is not null and path like (select auth.uid())::text || '/%'
              and (scope <> 'branch' or branch_id = (select private.me_branch())));
drop policy if exists staff_files_delete on public.staff_files;
create policy staff_files_delete on public.staff_files for delete to authenticated
  using (owner_id = (select auth.uid()) or (scope <> 'own' and private.can_assign(owner_id)));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-files', 'staff-files', false, 26214400, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = null;

create or replace function private.staff_file(p_name text, p_op text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me_level() is null then return false; end if;
  if split_part(p_name, '/', 1) = auth.uid()::text then
    -- the plan has 1 GB in all: the library stops at 700 MB so homework and lessons keep their room
    return p_op <> 'add' or ((select coalesce(sum(f.size), 0) from public.staff_files f) < 734003200
       and (select count(*) from storage.objects o where o.bucket_id = 'staff-files' and o.name like auth.uid()::text || '/%') < 300);
  end if;
  if p_op = 'add' then return false; end if;
  return exists (select 1 from public.staff_files f where f.path = p_name and private.same_side(f.owner_id) and f.scope <> 'own'
     and case when p_op = 'delete' then private.can_assign(f.owner_id)
              else f.scope = 'all' or private.is_gd() or f.branch_id = private.me_branch() end);
end $$;
drop policy if exists staff_files_open on storage.objects;
create policy staff_files_open on storage.objects for select to authenticated
  using (bucket_id = 'staff-files' and private.staff_file(name, 'read'));
drop policy if exists staff_files_upload on storage.objects;
create policy staff_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'staff-files' and private.staff_file(name, 'add'));
drop policy if exists staff_files_remove on storage.objects;
create policy staff_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'staff-files' and private.staff_file(name, 'delete'));

revoke all on public.certificate_orders, public.staff_targets, public.staff_files from anon, authenticated;
grant select on public.certificate_orders, public.staff_targets, public.staff_files to authenticated;
grant insert, update on public.staff_targets to authenticated;
grant insert, delete on public.staff_files to authenticated;

create or replace function public.student_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.students; gs uuid[];
begin
  select * into me from public.students where user_id = auth.uid() and active;
  if me.id is null then return null; end if;
  select coalesce(array_agg(m.group_id), '{}') into gs from public.class_members m where m.student_id = me.id and m.status <> 'left';
  return jsonb_build_object(
    'student', jsonb_build_object('id', me.id, 'name', me.name, 'login', me.login, 'phone', me.phone,
      'branch', (select b.name from public.branches b where b.id = me.branch_id),
      'manager', (select jsonb_build_object('name', p.display_name, 'phone', p.phone) from public.profiles p where p.id = me.manager_id and p.active)),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'course', g.course, 'starts', g.starts, 'ends', g.ends,
        'practice_hours', g.practice_hours, 'teacher', (select p.display_name from public.profiles p where p.id = g.teacher_id),
        'status', m.status, 'fee', m.fee, 'due_date', m.due_date, 'joined_at', m.joined_at) order by m.joined_at)
      from public.class_members m join public.class_groups g on g.id = m.group_id where m.student_id = me.id and m.group_id = any (gs)), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('group_id', p.group_id, 'amount', p.amount, 'paid_on', p.paid_on, 'method', p.method) order by p.paid_on desc, p.created_at desc)
      from public.student_payments p where p.student_id = me.id and p.group_id = any (gs)), '[]'),
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'group_id', l.group_id, 'title', l.title, 'section', l.section, 'description', l.description,
        'type', l.type, 'url', l.url, 'file_path', l.file_path, 'file_name', l.file_name, 'mime', l.mime) order by l.created_at)
      from public.lessons l where l.group_id = any (gs) and l.status = 'ready'), '[]'),
    'progress', coalesce((select jsonb_object_agg(p.lesson_id, p.completed_at) from public.lesson_progress p where p.student_id = me.id), '{}'),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('group_id', s.group_id, 'day', s.day, 'time', to_char(s.start_time, 'HH24:MI'), 'kind', s.kind, 'title', s.title, 'location', s.location) order by s.day, s.start_time)
      from public.class_sessions s where s.group_id = any (gs)), '[]'),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object('group_id', a.group_id, 'day', a.day, 'present', a.present) order by a.day)
      from public.class_attendance a where a.student_id = me.id and a.group_id = any (gs)), '[]'),
    'practice', coalesce((select jsonb_agg(jsonb_build_object('group_id', p.group_id, 'day', p.day, 'hours', p.hours) order by p.day)
      from public.practice_log p where p.student_id = me.id and p.group_id = any (gs)), '[]'),
    'exams', coalesce((select jsonb_agg(jsonb_build_object('group_id', e.group_id, 'exam', e.exam, 'score', e.score, 'day', e.day))
      from public.exam_results e where e.student_id = me.id and e.group_id = any (gs)), '[]'),
    'certificates', coalesce((select jsonb_agg(jsonb_build_object('group_id', c.group_id, 'status', c.status))
      from public.certificate_orders c where c.student_id = me.id and c.group_id = any (gs)), '[]'),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'group_id', r.group_id, 'start', r.start_date, 'end', r.end_date, 'reason', r.reason, 'status', r.status, 'note', r.note, 'created_at', r.created_at, 'decided_at', r.decided_at) order by r.created_at desc)
      from public.student_leave r where r.student_id = me.id and r.group_id = any (gs)), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'group_id', n.group_id, 'body', n.body, 'created_at', n.created_at, 'by', (select p.display_name from public.profiles p where p.id = n.created_by)) order by n.created_at desc)
      from (select * from public.class_notices x where x.group_id = any (gs) order by x.created_at desc limit 50) n), '[]'));
end $$;

revoke execute on function public.add_student(text, text, uuid, numeric, date, numeric, text, uuid, date, uuid), public.update_student(uuid, text, text, boolean, uuid),
  public.save_certificate(uuid, uuid, text, text, numeric, date, text) from public, anon;
grant execute on function public.add_student(text, text, uuid, numeric, date, numeric, text, uuid, date, uuid), public.update_student(uuid, text, text, boolean, uuid),
  public.save_certificate(uuid, uuid, text, text, numeric, date, text) to authenticated;
revoke execute on function private.can_give_student(uuid, smallint), private.same_side(uuid), private.staff_file(text, text) from public, anon;
grant execute on function private.same_side(uuid), private.staff_file(text, text) to authenticated;
notify pgrst, 'reload schema';
commit;
