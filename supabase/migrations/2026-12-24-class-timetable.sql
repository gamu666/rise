-- Several teachers in one class, and the weekly timetable of a class (owner request 2026-12-24). The class form takes up to
-- five teachers, the week days, the hours and the room; the lessons of the whole course are written from them, so the
-- teacher and student pages show the timetable without anybody entering it day by day.
-- Run after 2026-12-24-call-back-seats.sql. Re-runnable. The same text lives in schema.sql.
begin;

-- Several teachers and the weekly timetable (owner request 2026-12-24).
-- teacher_id is the first teacher, co_teachers the others; all of them have the same rights in the class.
-- week_days: 0 = Sunday … 6 = Saturday, the same numbers as extract(dow).
alter table public.class_groups add column if not exists co_teachers uuid[] not null default '{}';
alter table public.class_groups add column if not exists week_days smallint[] not null default '{}';
alter table public.class_groups add column if not exists start_time time;
alter table public.class_groups add column if not exists end_time time;
alter table public.class_groups add column if not exists room text;
alter table public.class_groups drop constraint if exists class_groups_timetable;
alter table public.class_groups add constraint class_groups_timetable check (
  week_days <@ '{0,1,2,3,4,5,6}'::smallint[] and (room is null or char_length(room) <= 100)
  and (week_days = '{}' or (start_time is not null and end_time > start_time and starts is not null and ends is not null)));
create index if not exists class_groups_co_teachers_idx on public.class_groups using gin (co_teachers);

-- auto = made from the weekly timetable of the class (private.fill_class_sessions); the rest was entered by a teacher
alter table public.class_sessions add column if not exists end_time time;
alter table public.class_sessions add column if not exists auto boolean not null default false;
alter table public.class_sessions drop constraint if exists class_sessions_end;
alter table public.class_sessions add constraint class_sessions_end check (end_time is null or end_time > start_time);

-- every teacher of the class works in it
create or replace function private.can_teach_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_groups c join public.profiles me on me.id = auth.uid() and me.active
                  where c.id = g and (c.teacher_id = me.id or me.id = any (c.co_teachers) or me.level = 4 or (me.level >= 2 and me.branch_id = c.branch_id)))
$$;

create or replace function private.can_read_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_groups c join public.profiles me on me.id = auth.uid() and me.active
                  where c.id = g and (c.teacher_id = me.id or me.id = any (c.co_teachers) or me.level = 4 or (me.level >= 1 and me.branch_id = c.branch_id)))
$$;

create or replace function private.teaches_student(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m join public.class_groups c on c.id = m.group_id
                   join public.profiles me on me.id = auth.uid() and me.active
                  where m.student_id = s and (c.teacher_id = me.id or me.id = any (c.co_teachers)))
$$;

-- p_seats: left out = unchanged, 0 = clear it. p_co_teachers: the teachers besides p_teacher; left out = unchanged, '{}' = none.
-- p_week_days: left out = the timetable (days, hours, room) stays as it is, '{}' = no timetable.
drop function if exists public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean);
drop function if exists public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint);

-- Writes the lessons of the weekly timetable into class_sessions, which the teacher and student pages read. Lessons that a
-- teacher entered are never touched, and neither are past days. A lesson the teacher took off (a holiday) stays off.
create or replace function private.fill_class_sessions(was public.class_groups, g public.class_groups) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.ub_today(); v_from date; v_off date[] := '{}';
begin
  if (was.week_days, was.start_time, was.end_time, was.room, was.starts, was.ends, was.active)
     is not distinct from (g.week_days, g.start_time, g.end_time, g.room, g.starts, g.ends, g.active) then return; end if;
  if was.active and was.week_days <> '{}' then
    select coalesce(array_agg(d::date), '{}') into v_off
      from generate_series(greatest(was.starts, v_today)::timestamp, was.ends::timestamp, interval '1 day') d
     where extract(dow from d)::smallint = any (was.week_days)
       and not exists (select 1 from public.class_sessions s where s.group_id = g.id and s.auto and s.day = d::date);
  end if;
  delete from public.class_sessions s where s.group_id = g.id and s.auto and (s.day >= v_today or s.day < g.starts)
     and not (not g.active and s.day = v_today);  -- closing a class keeps what was held today
  if not g.active or g.week_days = '{}' then return; end if;
  -- a class that already has lessons behind it is filled from today, a new one from its first day
  v_from := case when exists (select 1 from public.class_sessions s where s.group_id = g.id and s.day < v_today) then greatest(g.starts, v_today) else g.starts end;
  insert into public.class_sessions (group_id, day, start_time, end_time, location, auto)
  select g.id, d::date, g.start_time, g.end_time, g.room, true
    from generate_series(v_from::timestamp, g.ends::timestamp, interval '1 day') d
   where extract(dow from d)::smallint = any (g.week_days) and not d::date = any (v_off)
  on conflict (group_id, day, start_time) do nothing;
end $$;
revoke execute on function private.fill_class_sessions(public.class_groups, public.class_groups) from public, anon, authenticated;

create or replace function public.save_class_group(p_id uuid, p_name text, p_course text, p_branch smallint, p_teacher uuid,
  p_starts date default null, p_ends date default null, p_practice smallint default null, p_active boolean default true,
  p_seats smallint default null, p_co_teachers uuid[] default null, p_week_days smallint[] default null,
  p_start_time time default null, p_end_time time default null, p_room text default null)
returns public.class_groups language plpgsql security definer set search_path = '' as $$
declare r public.class_groups; old public.class_groups; v_co uuid[]; v_days smallint[]; v_start time; v_end time; v_room text;
begin
  if not private.can_see_branch(p_branch) then raise exception 'Анги үүсгэх, засах эрх зөвхөн салбарын удирдлагад бий.'; end if;
  if p_id is not null then
    select * into old from public.class_groups g where g.id = p_id and private.can_see_branch(g.branch_id) for update;
    if old.id is null then raise exception 'Анги олдсонгүй.'; end if;
  end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.active) then raise exception 'Салбараа сонгоно уу.'; end if;
  if p_teacher is null and cardinality(p_co_teachers) > 0 then raise exception 'Эхний багшаа сонгоно уу.'; end if;
  -- each teacher once, in the order chosen
  select coalesce(array_agg(x.id order by x.n), '{}') into v_co
    from (select u.id, min(u.n) as n from unnest(case when p_teacher is null then '{}' else coalesce(p_co_teachers, old.co_teachers, '{}') end) with ordinality u(id, n)
           where u.id is not null and u.id <> p_teacher group by u.id) x;
  if cardinality(v_co) > 4 then raise exception 'Нэг ангид 5 хүртэл багш сонгоно.'; end if;
  if exists (select 1 from unnest(array_append(v_co, p_teacher)) x(id) where x.id is not null and not exists (
       select 1 from public.profiles t where t.id = x.id and t.active and t.role = 'teacher' and t.hidden = private.me_hidden())) then
    raise exception 'Багшийг жагсаалтаас сонгоно уу.';
  end if;
  if p_ends < p_starts then raise exception 'Дуусах огноо эхлэх огнооноос өмнө байна.'; end if;
  if p_seats not between 0 and 500 then raise exception 'Суудлын тоо 1-ээс 500 хүртэл байна.'; end if;
  if p_week_days is null then
    v_days := coalesce(old.week_days, '{}'); v_start := old.start_time; v_end := old.end_time; v_room := old.room;
  elsif p_week_days <> '{}' then
    select array_agg(distinct x order by x) into v_days from unnest(p_week_days) x;
    v_start := p_start_time; v_end := p_end_time; v_room := nullif(btrim(coalesce(p_room, '')), '');
  else
    v_days := '{}';
  end if;
  if v_days <> '{}' then
    if not v_days <@ '{0,1,2,3,4,5,6}'::smallint[] then raise exception 'Хичээллэх өдрөө шалгана уу.'; end if;
    if v_start is null or v_end is null then raise exception 'Хичээл эхлэх, дуусах цагаа оруулна уу.'; end if;
    if v_end <= v_start then raise exception 'Дуусах цаг эхлэх цагаас хойш байна.'; end if;
    if p_starts is null or p_ends is null then raise exception 'Ангийн эхлэх, дуусах огноог оруулна уу.'; end if;
    if p_ends - p_starts > 730 then raise exception 'Ангийн хугацаа 2 жилээс урт байна. Огноогоо шалгана уу.'; end if;
  end if;
  if p_id is null then
    insert into public.class_groups (name, course, branch_id, teacher_id, co_teachers, starts, ends, practice_hours, active, seats, week_days, start_time, end_time, room, created_by)
    values (btrim(p_name), btrim(p_course), p_branch, p_teacher, v_co, p_starts, p_ends, p_practice, p_active, nullif(p_seats, 0), v_days, v_start, v_end, v_room, auth.uid()) returning * into r;
  else
    if old.branch_id <> p_branch and exists (select 1 from public.class_members m where m.group_id = p_id) then
      raise exception 'Сурагчтай ангийн салбарыг солих боломжгүй.';
    end if;
    update public.class_groups set name = btrim(p_name), course = btrim(p_course), branch_id = p_branch, teacher_id = p_teacher, co_teachers = v_co,
           starts = p_starts, ends = p_ends, practice_hours = p_practice, active = p_active,
           seats = case when p_seats is null then seats else nullif(p_seats, 0) end,
           week_days = v_days, start_time = v_start, end_time = v_end, room = v_room
     where id = p_id returning * into r;
  end if;
  perform private.fill_class_sessions(old, r);
  return r;
end $$;
revoke execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint, uuid[], smallint[], time, time, text) from public, anon;
grant execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint, uuid[], smallint[], time, time, text) to authenticated;

-- the student page names all the teachers and shows when a lesson ends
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
        'practice_hours', g.practice_hours, 'teacher', (select string_agg(p.display_name, ', ' order by p.id = g.teacher_id desc, array_position(g.co_teachers, p.id))
          from public.profiles p where p.id = g.teacher_id or p.id = any (g.co_teachers)),
        'status', m.status, 'fee', m.fee, 'due_date', m.due_date, 'joined_at', m.joined_at) order by m.joined_at)
      from public.class_members m join public.class_groups g on g.id = m.group_id where m.student_id = me.id and m.group_id = any (gs)), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('group_id', p.group_id, 'amount', p.amount, 'paid_on', p.paid_on, 'method', p.method) order by p.paid_on desc, p.created_at desc)
      from public.student_payments p where p.student_id = me.id and p.group_id = any (gs) and p.approval <> 'rejected'), '[]'),  -- refused ones were never paid
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'group_id', l.group_id, 'title', l.title, 'section', l.section, 'description', l.description,
        'type', l.type, 'url', l.url, 'file_path', l.file_path, 'file_name', l.file_name, 'mime', l.mime) order by l.created_at)
      from public.lessons l where l.group_id = any (gs) and l.status = 'ready'), '[]'),
    'progress', coalesce((select jsonb_object_agg(p.lesson_id, p.completed_at) from public.lesson_progress p where p.student_id = me.id), '{}'),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('group_id', s.group_id, 'day', s.day, 'time', to_char(s.start_time, 'HH24:MI'), 'end', to_char(s.end_time, 'HH24:MI'), 'kind', s.kind, 'title', s.title, 'location', s.location) order by s.day, s.start_time)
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

-- someone who leaves: the class goes to the chosen teacher, and they are taken out of the classes they helped in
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
      update public.class_groups set teacher_id = v_to, co_teachers = array_remove(co_teachers, v_to) where id = v_id;
      n_groups := n_groups + 1;
    else
      raise exception 'Хуваарилалт буруу байна.';
    end if;
  end loop;

  select (select count(*) from public.leads where owner_id = p_user and status <> 'lost')
       + (select count(*) from public.students where manager_id = p_user and active)
       + (select count(*) from public.class_groups where teacher_id = p_user and active) into v_left;
  if v_left > 0 then raise exception 'Хүлээлгэж өгөөгүй % зүйл үлдлээ. Бүгдийг хуваарилна уу.', v_left; end if;

  -- a class they only helped in goes on with its other teachers
  update public.class_groups set co_teachers = array_remove(co_teachers, p_user) where p_user = any (co_teachers);

  update public.profiles set active = false, left_at = now() where id = p_user;
  delete from auth.sessions where user_id = p_user;
  return jsonb_build_object('leads', n_leads, 'students', n_students, 'groups', n_groups);
end $$;

commit;
notify pgrst, 'reload schema';
