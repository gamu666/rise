-- Classes: groups, students with their own sign-in, lessons, timetable, class attendance, homework, practice hours,
-- exam results, payments, student leave and class notices (owner request 2026-12-13: teachers and students must work in
-- a real system). Re-runnable. The same text lives in schema.sql.
--
-- Access
--   * A student is NOT a profiles row: private.me_level() stays null for them, so every staff table and function refuses
--     them. Students have no table policies at all; they read through student_home() and write through student_*().
--   * Teacher: own groups. Manager: the groups of the branch and the students they are responsible for. Senior manager and
--     branch director: their branch. General director: everything.

-- ───────────────────────────────────────── tables
create table if not exists public.class_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  course text not null check (char_length(btrim(course)) between 1 and 80),
  branch_id smallint not null references public.branches (id),
  teacher_id uuid references public.profiles (id) on delete set null,
  starts date,
  ends date,
  practice_hours smallint check (practice_hours is null or practice_hours between 1 and 500),  -- required practice, if any
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (starts is null or ends is null or ends >= starts)
);
create index if not exists class_groups_teacher_idx on public.class_groups (teacher_id);
create index if not exists class_groups_branch_idx on public.class_groups (branch_id);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  login text not null unique,
  lead_id uuid unique references public.leads (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  phone text check (phone is null or phone ~ '^[0-9+ ]{6,20}$'),
  branch_id smallint not null references public.branches (id),
  manager_id uuid references public.profiles (id) on delete set null,
  must_change_password boolean not null default true,
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists students_branch_idx on public.students (branch_id);
create index if not exists students_manager_idx on public.students (manager_id);

create table if not exists public.class_members (
  group_id uuid not null references public.class_groups (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'finished', 'left')),
  fee numeric(12, 0) not null default 0 check (fee >= 0),
  due_date date,
  joined_at timestamptz not null default now(),
  primary key (group_id, student_id)
);
create index if not exists class_members_student_idx on public.class_members (student_id);

create table if not exists public.student_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  student_id uuid not null,
  amount numeric(12, 0) not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('transfer', 'cash', 'card', 'qpay', 'loan', 'other')),
  note text check (note is null or char_length(note) <= 200),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
create index if not exists student_payments_member_idx on public.student_payments (student_id, group_id);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  section text check (section is null or char_length(section) <= 80),
  description text check (description is null or char_length(description) <= 2000),
  type text not null check (type in ('video', 'file')),
  url text check (url is null or (url ~ '^https://' and char_length(url) <= 600)),
  file_path text,
  file_name text check (file_name is null or char_length(file_name) <= 200),
  mime text check (mime is null or char_length(mime) <= 120),
  status text not null default 'draft' check (status in ('draft', 'ready')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((url is null) <> (file_path is null)),
  check (file_path is null or file_path like group_id::text || '/lessons/%')
);
create index if not exists lessons_group_idx on public.lessons (group_id, created_at);
create index if not exists lessons_file_idx on public.lessons (file_path);

create table if not exists public.lesson_progress (
  student_id uuid not null references public.students (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  day date not null,
  start_time time not null,
  kind text not null default 'theory' check (kind in ('theory', 'practice', 'exam')),
  title text check (title is null or char_length(title) <= 100),
  location text check (location is null or char_length(location) <= 100),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, day, start_time)
);

create table if not exists public.class_attendance (
  group_id uuid not null,
  student_id uuid not null,
  day date not null,
  present boolean not null,
  marked_by uuid default auth.uid() references public.profiles (id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (group_id, student_id, day),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null check (char_length(btrim(description)) between 1 and 3000),
  due date not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists assignments_group_idx on public.assignments (group_id, due);

create table if not exists public.submissions (
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  body text check (body is null or char_length(body) <= 5000),
  file_path text,
  file_name text check (file_name is null or char_length(file_name) <= 200),
  submitted_at timestamptz not null default now(),
  score smallint check (score is null or score between 0 and 100),
  feedback text check (feedback is null or char_length(feedback) <= 2000),
  graded_by uuid references public.profiles (id) on delete set null,
  graded_at timestamptz,
  primary key (assignment_id, student_id)
);

create table if not exists public.practice_log (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  student_id uuid not null,
  day date not null,
  hours numeric(4, 1) not null check (hours > 0 and hours <= 24),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
create index if not exists practice_log_member_idx on public.practice_log (student_id, group_id);

create table if not exists public.exam_results (
  group_id uuid not null,
  student_id uuid not null,
  exam text not null check (exam in ('safety', 'final')),
  score smallint not null check (score between 0 and 100),
  day date not null,
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (group_id, student_id, exam),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);

create table if not exists public.student_leave (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  student_id uuid not null,
  start_date date not null,
  end_date date not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text check (note is null or char_length(note) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
create index if not exists student_leave_group_idx on public.student_leave (group_id, status);

create table if not exists public.class_notices (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists class_notices_group_idx on public.class_notices (group_id, created_at desc);

create sequence if not exists private.student_login_no start 1001;

-- ───────────────────────────────────────── who may do what
create or replace function private.me_student() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.students where user_id = auth.uid() and active
$$;

create or replace function private.student_in(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m
                  where m.group_id = g and m.student_id = private.me_student() and m.status <> 'left')
$$;

-- Runs the group's classes: its teacher, or a leader of the branch (level 2+), or the general director.
create or replace function private.can_teach_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_groups c join public.profiles me on me.id = auth.uid() and me.active
                  where c.id = g and (c.teacher_id = me.id or me.level = 4 or (me.level >= 2 and me.branch_id = c.branch_id)))
$$;

-- Sees the group, its lessons, timetable and homework: the above plus the managers of the branch.
create or replace function private.can_read_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_groups c join public.profiles me on me.id = auth.uid() and me.active
                  where c.id = g and (c.teacher_id = me.id or me.level = 4 or (me.level >= 1 and me.branch_id = c.branch_id)))
$$;

-- Responsible for the student's registration and payments: their manager, a leader of the branch, the general director.
create or replace function private.can_manage_student(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students x join public.profiles me on me.id = auth.uid() and me.active
                  where x.id = s and (me.level = 4 or (me.level >= 2 and me.branch_id = x.branch_id)
                                      or (me.level >= 1 and x.manager_id = me.id)))
$$;

create or replace function private.teaches_student(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m join public.class_groups c on c.id = m.group_id
                   join public.profiles me on me.id = auth.uid() and me.active
                  where m.student_id = s and c.teacher_id = me.id)
$$;

create or replace function private.ub_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Ulaanbaatar')::date $$;

-- ───────────────────────────────────────── row level security (staff only; students have no policies)
alter table public.class_groups enable row level security;
alter table public.students enable row level security;
alter table public.class_members enable row level security;
alter table public.student_payments enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.class_sessions enable row level security;
alter table public.class_attendance enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.practice_log enable row level security;
alter table public.exam_results enable row level security;
alter table public.student_leave enable row level security;
alter table public.class_notices enable row level security;

drop policy if exists class_groups_read on public.class_groups;
create policy class_groups_read on public.class_groups for select to authenticated using (private.can_read_group(id));
drop policy if exists students_read on public.students;
create policy students_read on public.students for select to authenticated
  using (private.can_manage_student(id) or private.teaches_student(id));
-- A teacher sees the members of their own groups only, never the same student's other groups.
drop policy if exists class_members_read on public.class_members;
create policy class_members_read on public.class_members for select to authenticated
  using (private.can_manage_student(student_id) or private.can_teach_group(group_id));
-- Payments are for the managing side; a teacher does not see them.
drop policy if exists student_payments_read on public.student_payments;
create policy student_payments_read on public.student_payments for select to authenticated
  using (private.can_manage_student(student_id));

drop policy if exists lessons_read on public.lessons;
create policy lessons_read on public.lessons for select to authenticated using (private.can_read_group(group_id));
drop policy if exists lessons_write on public.lessons;
create policy lessons_write on public.lessons for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));
drop policy if exists lesson_progress_read on public.lesson_progress;
create policy lesson_progress_read on public.lesson_progress for select to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id and private.can_teach_group(l.group_id))
         or private.can_manage_student(student_id));

drop policy if exists class_sessions_read on public.class_sessions;
create policy class_sessions_read on public.class_sessions for select to authenticated using (private.can_read_group(group_id));
drop policy if exists class_sessions_write on public.class_sessions;
create policy class_sessions_write on public.class_sessions for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));

drop policy if exists class_attendance_read on public.class_attendance;
create policy class_attendance_read on public.class_attendance for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));
drop policy if exists class_attendance_write on public.class_attendance;
create policy class_attendance_write on public.class_attendance for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id) and day <= private.ub_today());

drop policy if exists assignments_read on public.assignments;
create policy assignments_read on public.assignments for select to authenticated using (private.can_read_group(group_id));
drop policy if exists assignments_write on public.assignments;
create policy assignments_write on public.assignments for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));
drop policy if exists submissions_read on public.submissions;
create policy submissions_read on public.submissions for select to authenticated
  using (exists (select 1 from public.assignments a where a.id = assignment_id and private.can_teach_group(a.group_id))
         or private.can_manage_student(student_id));

drop policy if exists practice_log_read on public.practice_log;
create policy practice_log_read on public.practice_log for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));
drop policy if exists practice_log_write on public.practice_log;
create policy practice_log_write on public.practice_log for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id) and day <= private.ub_today());

drop policy if exists exam_results_read on public.exam_results;
create policy exam_results_read on public.exam_results for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));
drop policy if exists exam_results_write on public.exam_results;
create policy exam_results_write on public.exam_results for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id) and day <= private.ub_today());

drop policy if exists student_leave_read on public.student_leave;
create policy student_leave_read on public.student_leave for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));

drop policy if exists class_notices_read on public.class_notices;
create policy class_notices_read on public.class_notices for select to authenticated using (private.can_read_group(group_id));
drop policy if exists class_notices_write on public.class_notices;
create policy class_notices_write on public.class_notices for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));

-- ───────────────────────────────────────── staff functions
create or replace function public.save_class_group(p_id uuid, p_name text, p_course text, p_branch smallint, p_teacher uuid,
  p_starts date default null, p_ends date default null, p_practice smallint default null, p_active boolean default true)
returns public.class_groups language plpgsql security definer set search_path = '' as $$
declare r public.class_groups;
begin
  if not private.can_see_branch(p_branch) then raise exception 'Анги үүсгэх, засах эрх зөвхөн салбарын удирдлагад бий.'; end if;
  if p_id is not null and not exists (select 1 from public.class_groups g where g.id = p_id and private.can_see_branch(g.branch_id)) then
    raise exception 'Анги олдсонгүй.';
  end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.active) then raise exception 'Салбараа сонгоно уу.'; end if;
  if p_teacher is not null and not exists (select 1 from public.profiles t where t.id = p_teacher and t.active
       and t.role = 'teacher' and t.branch_id = p_branch and t.hidden = private.me_hidden()) then
    raise exception 'Багшийг тухайн салбараас сонгоно уу.';
  end if;
  if p_ends < p_starts then raise exception 'Дуусах огноо эхлэх огнооноос өмнө байна.'; end if;
  if p_id is null then
    insert into public.class_groups (name, course, branch_id, teacher_id, starts, ends, practice_hours, active, created_by)
    values (btrim(p_name), btrim(p_course), p_branch, p_teacher, p_starts, p_ends, p_practice, p_active, auth.uid()) returning * into r;
  else
    if exists (select 1 from public.class_groups g where g.id = p_id and g.branch_id <> p_branch) and
       exists (select 1 from public.class_members m where m.group_id = p_id) then
      raise exception 'Сурагчтай ангийн салбарыг солих боломжгүй.';
    end if;
    update public.class_groups set name = btrim(p_name), course = btrim(p_course), branch_id = p_branch, teacher_id = p_teacher,
           starts = p_starts, ends = p_ends, practice_hours = p_practice, active = p_active
     where id = p_id returning * into r;
  end if;
  return r;
end $$;

-- Registers a student into a group and creates their sign-in. The password is returned once and never stored readable.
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
          coalesce(l.owner_id, case when lvl <= 2 then auth.uid() end), auth.uid())
  returning id into v_sid;
  insert into public.class_members (group_id, student_id, fee, due_date) values (g.id, v_sid, p_fee, p_due);
  if coalesce(p_paid, 0) > 0 then
    insert into public.student_payments (group_id, student_id, amount, paid_on, method, recorded_by)
    values (g.id, v_sid, p_paid, private.ub_today(), p_method, auth.uid());
  end if;
  return jsonb_build_object('id', v_sid, 'login', v_login, 'password', v_pwd);
end $$;

-- Adds a registered student to one more group, or changes their fee, due date or status in a group they are in.
create or replace function public.save_class_member(p_group uuid, p_student uuid, p_fee numeric, p_due date default null,
  p_status text default 'active')
returns public.class_members language plpgsql security definer set search_path = '' as $$
declare r public.class_members;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн бүртгэлийг өөрчлөх эрхгүй.'; end if;
  if not exists (select 1 from public.class_groups g join public.students s on s.id = p_student
                  where g.id = p_group and g.branch_id = s.branch_id) then raise exception 'Анги олдсонгүй.'; end if;
  insert into public.class_members (group_id, student_id, fee, due_date, status) values (p_group, p_student, p_fee, p_due, p_status)
  on conflict (group_id, student_id) do update set fee = excluded.fee, due_date = excluded.due_date, status = excluded.status
  returning * into r;
  return r;
end $$;

create or replace function public.update_student(p_student uuid, p_name text, p_phone text, p_active boolean)
returns public.students language plpgsql security definer set search_path = '' as $$
declare r public.students;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн бүртгэлийг өөрчлөх эрхгүй.'; end if;
  update public.students set name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone, '')), ''), active = p_active
   where id = p_student returning * into r;
  if not r.active then delete from auth.sessions where user_id = r.user_id; end if;
  return r;
end $$;

create or replace function public.reset_student_password(p_student uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.students; v_pwd text := private.gen_password();
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн нууц үгийг шинэчлэх эрхгүй.'; end if;
  select * into s from public.students where id = p_student;
  update auth.users set encrypted_password = extensions.crypt(v_pwd, extensions.gen_salt('bf', 10)), updated_at = now()
   where id = s.user_id;
  if not found then raise exception 'Данс олдсонгүй.'; end if;
  delete from auth.sessions where user_id = s.user_id;
  update public.students set must_change_password = true where id = p_student;
  return jsonb_build_object('login', s.login, 'password', v_pwd);
end $$;

create or replace function public.record_student_payment(p_group uuid, p_student uuid, p_amount numeric, p_day date, p_method text,
  p_note text default null)
returns public.student_payments language plpgsql security definer set search_path = '' as $$
declare r public.student_payments;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн төлбөрийг бүртгэх эрхгүй.'; end if;
  if not exists (select 1 from public.class_members m where m.group_id = p_group and m.student_id = p_student) then
    raise exception 'Анги олдсонгүй.';
  end if;
  if p_day is null or p_day > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  insert into public.student_payments (group_id, student_id, amount, paid_on, method, note, recorded_by)
  values (p_group, p_student, p_amount, p_day, p_method, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning * into r;
  return r;
end $$;

-- A wrong entry is removed by a leader, not by the manager who recorded it.
create or replace function public.delete_student_payment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.student_payments p using public.students s
   where p.id = p_id and s.id = p.student_id and private.can_see_branch(s.branch_id);
  if not found then raise exception 'Буруу бүртгэсэн төлбөрийг зөвхөн удирдлага устгана.'; end if;
end $$;

-- Homework may be handed in on paper: a score can be given with or without a submission from the student page.
create or replace function public.grade_submission(p_assignment uuid, p_student uuid, p_score smallint, p_feedback text)
returns public.submissions language plpgsql security definer set search_path = '' as $$
declare r public.submissions; v_feedback text := nullif(btrim(coalesce(p_feedback, '')), '');
begin
  if not exists (select 1 from public.assignments a join public.class_members m on m.group_id = a.group_id and m.student_id = p_student
                  where a.id = p_assignment and private.can_teach_group(a.group_id)) then
    raise exception 'Даалгавар олдсонгүй.';
  end if;
  if p_score is null then raise exception 'Оноогоо оруулна уу.'; end if;
  insert into public.submissions (assignment_id, student_id, score, feedback, graded_by, graded_at)
  values (p_assignment, p_student, p_score, v_feedback, auth.uid(), now())
  on conflict (assignment_id, student_id) do update
    set score = excluded.score, feedback = excluded.feedback, graded_by = excluded.graded_by, graded_at = excluded.graded_at
  returning * into r;
  return r;
end $$;

create or replace function public.decide_student_leave(p_id uuid, p_status text, p_note text default null)
returns public.student_leave language plpgsql security definer set search_path = '' as $$
declare r public.student_leave; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_status not in ('approved', 'rejected') then raise exception 'Буруу үйлдэл.'; end if;
  if p_status = 'rejected' and v_note is null then raise exception 'Татгалзсан шалтгаанаа бичнэ үү.'; end if;
  update public.student_leave set status = p_status, note = v_note, decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'pending' and private.can_teach_group(group_id) returning * into r;
  if r.id is null then raise exception 'Энэ хүсэлтийг шийдвэрлэх боломжгүй.'; end if;
  return r;
end $$;

-- ───────────────────────────────────────── student functions
create or replace function public.student_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 'login', login, 'must_change_password', must_change_password)
    from public.students where user_id = auth.uid() and active
$$;

-- Everything the student page shows, limited to the signed-in student's own records. Null for anybody else.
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
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'group_id', r.group_id, 'start', r.start_date, 'end', r.end_date, 'reason', r.reason, 'status', r.status, 'note', r.note, 'created_at', r.created_at, 'decided_at', r.decided_at) order by r.created_at desc)
      from public.student_leave r where r.student_id = me.id and r.group_id = any (gs)), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'group_id', n.group_id, 'body', n.body, 'created_at', n.created_at, 'by', (select p.display_name from public.profiles p where p.id = n.created_by)) order by n.created_at desc)
      from (select * from public.class_notices x where x.group_id = any (gs) order by x.created_at desc limit 50) n), '[]'));
end $$;

create or replace function public.student_complete_lesson(p_lesson uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lessons l where l.id = p_lesson and l.status = 'ready' and private.student_in(l.group_id)) then
    raise exception 'Хичээл олдсонгүй.';
  end if;
  insert into public.lesson_progress (student_id, lesson_id) values (private.me_student(), p_lesson) on conflict do nothing;
end $$;

create or replace function public.student_submit(p_assignment uuid, p_body text, p_file_path text default null, p_file_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me_student(); g uuid; v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  select a.group_id into g from public.assignments a where a.id = p_assignment and private.student_in(a.group_id);
  if g is null then raise exception 'Даалгавар олдсонгүй.'; end if;
  if v_body is null and p_file_path is null then raise exception 'Хариултаа бичих эсвэл файл хавсаргана уу.'; end if;
  if p_file_path is not null and p_file_path not like g::text || '/homework/' || me::text || '/%' then raise exception 'Файлын зам буруу байна.'; end if;
  insert into public.submissions (assignment_id, student_id, body, file_path, file_name)
  values (p_assignment, me, v_body, p_file_path, case when p_file_path is not null then left(p_file_name, 200) end)
  on conflict (assignment_id, student_id) do update
    set body = excluded.body, file_path = excluded.file_path, file_name = excluded.file_name, submitted_at = now()
  where public.submissions.graded_at is null;
  if not found then raise exception 'Үнэлэгдсэн даалгаврыг дахин илгээх боломжгүй.'; end if;
end $$;

create or replace function public.student_request_leave(p_group uuid, p_start date, p_end date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me_student();
begin
  if me is null or not private.student_in(p_group) then raise exception 'Анги олдсонгүй.'; end if;
  if p_start is null or p_end is null or p_start < private.ub_today() or p_end < p_start or p_end - p_start > 60 then
    raise exception 'Огноогоо шалгана уу.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'Шалтгаанаа бичнэ үү.'; end if;
  if exists (select 1 from public.student_leave r where r.student_id = me and r.group_id = p_group and r.status <> 'rejected'
               and r.start_date <= p_end and r.end_date >= p_start) then
    raise exception 'Энэ хугацаанд хүсэлт илгээсэн байна.';
  end if;
  insert into public.student_leave (group_id, student_id, start_date, end_date, reason) values (p_group, me, p_start, p_end, btrim(p_reason));
end $$;

-- One function for both kinds of account: the first-password form does not need to know which one is signed in.
create or replace function public.password_changed() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set must_change_password = false where id = auth.uid();
  update public.students set must_change_password = false where user_id = auth.uid();
$$;

-- ───────────────────────────────────────── files (private bucket; pages open them through short-lived signed links)
--   <group>/lessons/<file>            lesson material, uploaded by whoever teaches the group
--   <group>/homework/<student>/<file> homework, uploaded by that student
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('class-files', 'class-files', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.class_file(p_name text, p_op text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  part text[] := string_to_array(p_name, '/');
  is_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  g uuid; s uuid;
begin
  if coalesce(part[1], '') !~ is_uuid then return false; end if;
  g := part[1]::uuid;
  if part[2] = 'lessons' and cardinality(part) = 3 then
    if p_op <> 'read' then return private.can_teach_group(g); end if;
    return private.can_read_group(g) or (private.student_in(g) and exists (
      select 1 from public.lessons l where l.file_path = p_name and l.group_id = g and l.status = 'ready'));
  elsif part[2] = 'homework' and cardinality(part) = 4 and part[3] ~ is_uuid then
    s := part[3]::uuid;
    if p_op = 'read' then return coalesce(s = private.me_student(), false) or private.can_teach_group(g) or private.can_manage_student(s); end if;
    if p_op = 'add' then
      return coalesce(s = private.me_student(), false) and private.student_in(g)
         and (select count(*) from storage.objects o where o.bucket_id = 'class-files' and o.name like g::text || '/homework/' || s::text || '/%') < 60;
    end if;
  end if;
  return false;
end $$;

drop policy if exists class_files_read on storage.objects;
create policy class_files_read on storage.objects for select to authenticated
  using (bucket_id = 'class-files' and private.class_file(name, 'read'));
drop policy if exists class_files_add on storage.objects;
create policy class_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'class-files' and private.class_file(name, 'add'));
drop policy if exists class_files_delete on storage.objects;
create policy class_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'class-files' and private.class_file(name, 'delete'));

-- ───────────────────────────────────────── grants
do $$
declare t text;
begin
  foreach t in array array['class_groups', 'students', 'class_members', 'student_payments', 'lessons', 'lesson_progress', 'class_sessions',
                           'class_attendance', 'assignments', 'submissions', 'practice_log', 'exam_results', 'student_leave', 'class_notices'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['lessons', 'class_sessions', 'class_attendance', 'assignments', 'practice_log', 'exam_results', 'class_notices'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
revoke execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean),
  public.add_student(text, text, uuid, numeric, date, numeric, text, uuid), public.save_class_member(uuid, uuid, numeric, date, text),
  public.update_student(uuid, text, text, boolean), public.reset_student_password(uuid),
  public.record_student_payment(uuid, uuid, numeric, date, text, text), public.delete_student_payment(uuid),
  public.grade_submission(uuid, uuid, smallint, text), public.decide_student_leave(uuid, text, text),
  public.student_me(), public.student_home(), public.student_complete_lesson(uuid), public.student_submit(uuid, text, text, text),
  public.student_request_leave(uuid, date, date, text), public.password_changed() from public, anon;
grant execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean),
  public.add_student(text, text, uuid, numeric, date, numeric, text, uuid), public.save_class_member(uuid, uuid, numeric, date, text),
  public.update_student(uuid, text, text, boolean), public.reset_student_password(uuid),
  public.record_student_payment(uuid, uuid, numeric, date, text, text), public.delete_student_payment(uuid),
  public.grade_submission(uuid, uuid, smallint, text), public.decide_student_leave(uuid, text, text),
  public.student_me(), public.student_home(), public.student_complete_lesson(uuid), public.student_submit(uuid, text, text, text),
  public.student_request_leave(uuid, date, date, text), public.password_changed() to authenticated;
revoke execute on function private.me_student(), private.student_in(uuid), private.can_teach_group(uuid), private.can_read_group(uuid),
  private.can_manage_student(uuid), private.teaches_student(uuid), private.ub_today(), private.class_file(text, text) from public, anon;
grant execute on function private.me_student(), private.student_in(uuid), private.can_teach_group(uuid), private.can_read_group(uuid),
  private.can_manage_student(uuid), private.teaches_student(uuid), private.ub_today(), private.class_file(text, text) to authenticated;
