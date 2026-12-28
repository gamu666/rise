-- THE RISE · permission tests for groups and students (migrations/2026-12-13-classes.sql). Same method as qa-rules.sql:
-- simulated signed-in users inside one transaction that always ends with an error carrying the report, so nothing is kept.
create temp table qa (n serial, check_name text, ok boolean, info text);
grant all on qa to authenticated, anon; grant usage on sequence qa_n_seq to authenticated, anon;

create or replace function public.qa_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  -- leaders have passed their second sign-in step (2026-12-17-leader-two-step.sql)
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated',
    'aal', case when exists (select 1 from public.profiles where id = uid and level >= 2) then 'aal2' else 'aal1' end)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function public.qa_as(uuid) to authenticated, anon;
-- ok when running `q` as `uid` fails (want = false) or succeeds (want = true)
create or replace function public.qa_try(uid uuid, label text, want boolean, q text) returns void language plpgsql as $$
declare n bigint;
begin
  perform public.qa_as(uid);
  begin
    execute q; get diagnostics n = row_count;
    insert into qa (check_name, ok, info) values (label, case when want then n > 0 else n = 0 end, n || ' row');
  exception when others then insert into qa (check_name, ok, info) values (label, not want, sqlerrm);
  end;
end $$;
grant execute on function public.qa_try(uuid, text, boolean, text) to authenticated, anon;

do $$
declare
  z uuid; a1 uuid; a2 uuid; m1 uuid; m2 uuid; t1 uuid; t2 uuid; g uuid; g2 uuid; g3 uuid; s1 uuid; s2 uuid; s3 uuid; u1 uuid; u2 uuid; u3 uuid;
  ld uuid; les uuid; dr uuid; asg uuid; lv uuid; pay uuid; j jsonb; n int; ld1 uuid; base1 numeric; base2 numeric; gt uuid; d1 date; ub date := private.ub_today();
begin
  select id into z from public.profiles where role = 'general_director' and active and not hidden limit 1;
  select id into a1 from public.profiles where role = 'senior_manager' and branch_id = 1 and active and not hidden limit 1;
  select id into a2 from public.profiles where role = 'senior_manager' and branch_id = 2 and active and not hidden limit 1;
  select id into m1 from public.profiles where role = 'manager' and branch_id = 1 and active and not hidden order by login limit 1;
  select id into m2 from public.profiles where role = 'manager' and branch_id = 1 and active and not hidden order by login offset 1 limit 1;
  select id into t1 from public.profiles where role = 'teacher' and branch_id = 1 and active and not hidden order by login limit 1;
  select id into t2 from public.profiles where role = 'teacher' and branch_id = 1 and active and not hidden order by login offset 1 limit 1;
  insert into qa (check_name, ok) values ('roles found', z is not null and a1 is not null and a2 is not null and m1 is not null and m2 is not null and t1 is not null and t2 is not null);

  -- groups
  perform public.qa_try(m1, 'manager cannot create a group', false, 'select public.save_class_group(null, ''X'', ''Y'', 1::smallint, null)');
  perform public.qa_try(t1, 'teacher cannot create a group', false, 'select public.save_class_group(null, ''X'', ''Y'', 1::smallint, null)');
  perform public.qa_try(a2, 'other branch cannot create here', false, 'select public.save_class_group(null, ''X'', ''Y'', 1::smallint, null)');
  perform public.qa_try(a1, 'manager is not accepted as teacher', false, format('select public.save_class_group(null, ''X'', ''Y'', 1::smallint, %L)', m1));
  perform public.qa_as(a1);
  g := (public.save_class_group(null, 'QA 1', 'Экскаватор оператор', 1::smallint, t1, ub, ub + 20, 30::smallint)).id;
  perform public.qa_as(z);
  g2 := (public.save_class_group(null, 'QA 2', 'Маникюр', 1::smallint, t2)).id;
  -- teachers are not tied to a branch: a branch 2 group can have a teacher registered in branch 1
  perform public.qa_as(a2);
  g3 := (public.save_class_group(null, 'QA 3', 'Ковш оператор', 2::smallint, t1)).id;
  perform public.qa_try(t1, 'teacher opens a group of the other branch', true, format('select 1 from public.class_groups where id = %L', g3));
  perform public.qa_try(t1, 'teacher adds a lesson there', true, format('insert into public.lessons (group_id, title, type, url) values (%L, ''x'', ''video'', ''https://a.b'')', g3));
  perform public.qa_try(t2, 'another teacher does not see that group', false, format('select 1 from public.class_groups where id = %L', g3));
  perform public.qa_try(t1, 'teacher still cannot edit the group itself', false, format('select public.save_class_group(%L, ''X'', ''Y'', 2::smallint, null)', g3));

  -- several teachers and the weekly timetable (2026-12-24-class-timetable.sql)
  perform public.qa_as(a1);
  gt := (public.save_class_group(null, 'QA хуваарь', 'Сормуус', 1::smallint, t1, ub - 3, ub + 13, null, true, null, array[t2, t1, t2], '{1,2,3,4,5}', '10:00', '12:00', ' 204 ')).id;
  insert into qa (check_name, ok, info) select 'co-teacher saved once, without the first teacher', co_teachers = array[t2], co_teachers::text from public.class_groups where id = gt;
  select count(*) into n from generate_series(ub - 3, ub + 13, interval '1 day') d where extract(dow from d) between 1 and 5;
  insert into qa (check_name, ok, info) select 'lessons of the whole course are written', count(*) = n and bool_and(auto and start_time = '10:00' and end_time = '12:00' and location = '204'), count(*) || ' of ' || n from public.class_sessions where group_id = gt;
  perform public.qa_try(t2, 'second teacher opens the class', true, format('select 1 from public.class_groups where id = %L', gt));
  perform public.qa_try(t2, 'second teacher adds a lesson', true, format('insert into public.lessons (group_id, title, type, url) values (%L, ''x'', ''video'', ''https://a.b'')', gt));
  perform public.qa_try(a1, 'manager is not accepted as second teacher', false, format('select public.save_class_group(%L, ''X'', ''Y'', 1::smallint, %L, %L, %L, null, true, null, array[%L]::uuid[])', gt, t1, ub, ub + 5, m1));
  perform public.qa_try(a1, 'end hour before the start refused', false, format('select public.save_class_group(%L, ''X'', ''Y'', 1::smallint, %L, %L, %L, null, true, null, null, ''{1}'', ''12:00'', ''10:00'')', gt, t1, ub, ub + 5));
  -- the teacher takes one coming lesson off and adds one of their own; both survive a change of the hours
  select min(day) into d1 from public.class_sessions where group_id = gt and day > ub;
  perform public.qa_try(t2, 'second teacher takes a lesson off', true, format('delete from public.class_sessions where group_id = %L and day = %L', gt, d1));
  perform public.qa_as(t1); insert into public.class_sessions (group_id, day, start_time, kind) values (gt, ub + 1, '20:00', 'exam');
  perform public.qa_as(a1);
  select count(*) into n from public.class_sessions where group_id = gt and day < ub;
  perform public.save_class_group(gt, 'QA хуваарь', 'Сормуус', 1::smallint, t1, ub - 3, ub + 13, null, true, null, null, '{1,2,3,4,5}', '15:00', '17:00', '204');
  insert into qa (check_name, ok) select 'new hours: coming lessons move, past ones stay', count(*) filter (where day >= ub and auto and start_time <> '15:00') = 0 and count(*) filter (where day >= ub and auto) > 0 and count(*) filter (where day < ub and start_time = '10:00') = n from public.class_sessions where group_id = gt;
  insert into qa (check_name, ok) select 'a lesson taken off stays off', count(*) = 0 from public.class_sessions where group_id = gt and day = d1 and auto;
  insert into qa (check_name, ok) select 'the teacher''s own lesson stays', count(*) = 1 from public.class_sessions where group_id = gt and not auto;
  select count(*) into n from public.class_sessions where group_id = gt;
  perform public.save_class_group(gt, 'QA нэр', 'Сормуус', 1::smallint, t1, ub - 3, ub + 13);
  insert into qa (check_name, ok) select 'an old page changes neither teachers nor timetable', c.co_teachers = array[t2] and c.week_days = '{1,2,3,4,5}' and c.start_time = '15:00' and (select count(*) from public.class_sessions where group_id = gt) = n from public.class_groups c where c.id = gt;
  perform public.save_class_group(gt, 'QA нэр', 'Сормуус', 1::smallint, t2, ub - 3, ub + 13, null, true, null, '{}', '{}');
  insert into qa (check_name, ok) select 'timetable and co-teacher removed', c.co_teachers = '{}' and c.start_time is null and not exists (select 1 from public.class_sessions where group_id = gt and auto and day >= ub) from public.class_groups c where c.id = gt;
  perform public.qa_try(t1, 'a removed teacher no longer opens the class', false, format('select 1 from public.class_groups where id = %L', gt));
  perform public.qa_as(a1);
  perform public.save_class_group(gt, 'QA нэр', 'Сормуус', 1::smallint, t2, ub - 3, ub + 13, null, true, null, array[t1], '{0,1,2,3,4,5,6}', '09:00', '11:00', 'МУИС');
  perform public.save_class_group(gt, 'QA нэр', 'Сормуус', 1::smallint, t2, ub - 3, ub + 13, null, false);
  insert into qa (check_name, ok) select 'a closed class has no coming lessons', count(*) = 0 from public.class_sessions where group_id = gt and auto and day > ub;

  -- an enrolled lead of m1 becomes a student with a sign-in
  perform public.qa_as(m1); base1 := (select r.revenue from public.team_ranking(ub, ub) r where r.id = m1); base2 := (select r.revenue from public.team_ranking(ub, ub) r where r.id = m2);
  insert into public.leads (name, phone, status, amount) values ('QA Сурагч', '99112233', 'enrolled', 500000) returning id into ld; ld1 := ld;
  insert into qa (check_name, ok) values ('income: enrolment amount counts', (select r.revenue from public.team_ranking(ub, ub) r where r.id = m1) = base1 + 500000);
  perform public.qa_try(m2, 'another manager''s lead refused', false, format('select public.add_student(''A B'', null, %L, 1, null, 0, ''cash'', %L)', g, ld));
  perform public.qa_try(t1, 'teacher cannot register a student', false, format('select public.add_student(''A B'', null, %L, 1)', g));
  perform public.qa_try(a2, 'other branch cannot register here', false, format('select public.add_student(''A B'', null, %L, 1)', g));
  perform public.qa_as(m1);
  j := public.add_student('QA Сурагч', '99112233', g, 850000, ub + 10, 500000, 'transfer', ld); s1 := (j ->> 'id')::uuid;
  insert into qa (check_name, ok) values ('income: the same money is not counted twice', (select r.revenue from public.team_ranking(ub, ub) r where r.id = m1) = base1 + 500000);
  insert into qa (check_name, ok) values ('login and password returned once', j ->> 'login' ~ '^st\d+$' and char_length(j ->> 'password') = 14);
  perform public.qa_try(m1, 'same lead twice refused', false, format('select public.add_student(''A B'', null, %L, 1, null, 0, ''cash'', %L)', g, ld));
  perform public.qa_as(m2);
  j := public.add_student('QA Хоёр', null, g2, 300000); s2 := (j ->> 'id')::uuid;
  reset role;
  select user_id into u1 from public.students where id = s1; select user_id into u2 from public.students where id = s2;
  select count(*) into n from auth.users u join auth.identities i on i.user_id = u.id where u.id in (u1, u2) and u.confirmation_token = '' and u.email_confirmed_at is not null;
  insert into qa (check_name, ok, info) values ('student auth rows well-formed', n = 2, n::text);
  select count(*) into n from public.students where id = s1 and manager_id = m1;
  insert into qa (check_name, ok) values ('student belongs to the lead''s manager', n = 1);

  -- who sees the student
  perform public.qa_try(m1, 'own manager sees student', true, format('select 1 from public.students where id = %L', s1));
  perform public.qa_try(m2, 'other manager does not', false, format('select 1 from public.students where id = %L', s1));
  perform public.qa_try(a1, 'branch leader sees student', true, format('select 1 from public.students where id = %L', s1));
  perform public.qa_try(a2, 'other branch does not', false, format('select 1 from public.students where id = %L', s1));
  perform public.qa_try(t1, 'own teacher sees student', true, format('select 1 from public.students where id = %L', s1));
  perform public.qa_try(t2, 'other teacher does not', false, format('select 1 from public.students where id = %L', s1));
  perform public.qa_try(t1, 'teacher does not see payments', false, 'select 1 from public.student_payments');
  perform public.qa_try(m1, 'manager sees payment', true, format('select 1 from public.student_payments where student_id = %L', s1));
  perform public.qa_try(t1, 'direct insert into students refused', false, 'insert into public.students (login, name, branch_id) values (''x9'', ''x'', 1)');
  perform public.qa_try(a1, 'direct payment edit refused', false, 'update public.student_payments set amount = 1');

  -- teaching
  perform public.qa_as(t1);
  insert into public.lessons (group_id, title, type, url, status) values (g, 'Бэлэн', 'video', 'https://example.com/a.mp4', 'ready') returning id into les;
  insert into public.lessons (group_id, title, type, file_path, file_name, status) values (g, 'Ноорог', 'file', g || '/lessons/a.pdf', 'a.pdf', 'draft') returning id into dr;
  insert into public.assignments (group_id, title, description, due) values (g, 'Даалгавар', 'Заавар', ub + 2) returning id into asg;
  insert into public.class_sessions (group_id, day, start_time, location) values (g, ub, '09:00', '101');
  insert into public.class_attendance (group_id, student_id, day, present) values (g, s1, ub, true);
  insert into public.practice_log (group_id, student_id, day, hours) values (g, s1, ub, 2.5);
  insert into public.exam_results (group_id, student_id, exam, score, day) values (g, s1, 'safety', 85, ub);
  insert into public.class_notices (group_id, body) values (g, 'Маргааш 9 цагт');
  insert into qa (check_name, ok) values ('teacher writes to own group', true);
  perform public.qa_try(t2, 'other teacher cannot add a lesson', false, format('insert into public.lessons (group_id, title, type, url) values (%L, ''x'', ''video'', ''https://a.b'')', g));
  perform public.qa_try(t2, 'other teacher cannot read lessons', false, format('select 1 from public.lessons where group_id = %L', g));
  perform public.qa_try(m1, 'manager cannot mark attendance', false, format('insert into public.class_attendance values (%L, %L, %L, true)', g, s1, ub - 1));
  perform public.qa_try(t1, 'attendance needs a member', false, format('insert into public.class_attendance (group_id, student_id, day, present) values (%L, %L, %L, true)', g, s2, ub));
  perform public.qa_try(t1, 'no attendance for tomorrow', false, format('insert into public.class_attendance (group_id, student_id, day, present) values (%L, %L, %L, true)', g, s1, ub + 1));
  perform public.qa_try(t1, 'http link refused', false, format('insert into public.lessons (group_id, title, type, url) values (%L, ''x'', ''video'', ''javascript:alert(1)'')', g));
  perform public.qa_try(t1, 'lesson cannot move to a foreign group', false, format('update public.lessons set group_id = %L where id = %L', g2, les));

  -- the student
  perform public.qa_as(u1);
  j := public.student_home();
  insert into qa (check_name, ok, info) values ('student sees own class', j #>> '{student,id}' = s1::text and jsonb_array_length(j -> 'groups') = 1 and jsonb_array_length(j -> 'payments') = 1
    and jsonb_array_length(j -> 'sessions') = 1 and jsonb_array_length(j -> 'attendance') = 1 and jsonb_array_length(j -> 'notices') = 1 and jsonb_array_length(j -> 'exams') = 1, left(j::text, 60));
  insert into qa (check_name, ok) values ('student sees ready lessons only', jsonb_array_length(j -> 'lessons') = 1 and j #>> '{lessons,0,id}' = les::text);
  perform public.student_complete_lesson(les);
  perform public.student_submit(asg, 'Хариулт');
  perform public.student_submit(asg, 'Засвар');
  perform public.student_request_leave(g, ub + 1, ub + 2, 'Эмнэлэг');
  perform public.qa_try(u1, 'draft lesson cannot be completed', false, format('select public.student_complete_lesson(%L)', dr));
  perform public.qa_try(u1, 'overlapping leave refused', false, format('select public.student_request_leave(%L, %L, %L, ''x'')', g, ub + 2, ub + 3));
  perform public.qa_try(u1, 'foreign file path refused', false, format('select public.student_submit(%L, null, %L, ''a'')', asg, g || '/homework/' || s2 || '/a.pdf'));
  perform public.qa_try(u2, 'other student cannot submit here', false, format('select public.student_submit(%L, ''x'')', asg));
  perform public.qa_try(u2, 'other student cannot ask leave here', false, format('select public.student_request_leave(%L, %L, %L, ''x'')', g, ub, ub));
  perform public.qa_as(u2); j := public.student_home();
  insert into qa (check_name, ok) values ('other student sees nothing of this class', jsonb_array_length(j -> 'lessons') = 0 and jsonb_array_length(j -> 'notices') = 0 and j::text not like '%' || g || '%');
  perform public.qa_as(t1);
  insert into qa (check_name, ok) values ('staff is not a student', public.student_home() is null and public.student_me() is null);

  -- a student account against every staff table and function
  foreach ld in array array[u1] loop
    perform public.qa_try(ld, 'student: profiles', false, 'select 1 from public.profiles');
    perform public.qa_try(ld, 'student: students', false, 'select 1 from public.students');
    perform public.qa_try(ld, 'student: groups', false, 'select 1 from public.class_groups');
    perform public.qa_try(ld, 'student: members', false, 'select 1 from public.class_members');
    perform public.qa_try(ld, 'student: lessons table', false, 'select 1 from public.lessons');
    perform public.qa_try(ld, 'student: submissions table', false, 'select 1 from public.submissions');
    perform public.qa_try(ld, 'student: own grade edit', false, 'update public.submissions set score = 100');
    perform public.qa_try(ld, 'student: own attendance edit', false, 'update public.class_attendance set present = true');
    perform public.qa_try(ld, 'student: leads', false, 'select 1 from public.leads');
    perform public.qa_try(ld, 'student: new lead', false, 'insert into public.leads (name) values (''x'')');
    perform public.qa_try(ld, 'student: tasks', false, 'select 1 from public.tasks');
    perform public.qa_try(ld, 'student: new task', false, format('insert into public.tasks (title, assignee) values (''x'', %L)', m1));
    perform public.qa_try(ld, 'student: messages', false, 'select 1 from public.messages');
    perform public.qa_try(ld, 'student: conversations', false, 'select * from public.my_conversations()');
    perform public.qa_try(ld, 'student: start chat', false, format('select public.start_direct(%L)', m1));
    perform public.qa_try(ld, 'student: group chat', false, 'select public.create_group(''x'', array[]::uuid[])');
    perform public.qa_try(ld, 'student: staff attendance', false, 'select 1 from public.attendance');
    perform public.qa_try(ld, 'student: punch', false, 'select public.punch(''in'')');
    perform public.qa_try(ld, 'student: staff leave', false, format('select public.request_leave(%L, %L, ''x'')', ub, ub));
    perform public.qa_try(ld, 'student: accounts', false, 'select * from public.admin_accounts()');
    perform public.qa_try(ld, 'student: reset password', false, format('select public.reset_student_password(%L)', s2));
    perform public.qa_try(ld, 'student: record payment', false, format('select public.record_student_payment(%L, %L, 1000, %L, ''cash'')', g, s1, ub));
    perform public.qa_try(ld, 'student: statistics', false, format('select public.crm_stats(%L, %L)', ub, ub));
    perform public.qa_try(ld, 'student: ranking', false, format('select * from public.team_ranking(%L, %L)', ub, ub));
    perform public.qa_try(ld, 'student: web sources', false, format('select public.web_source_stats(%L, %L)', ub, ub));
    perform public.qa_try(ld, 'student: page statistics', false, 'select 1 from public.fb_page_daily');
  end loop;

  -- grading and leave decisions
  perform public.qa_try(t2, 'other teacher cannot grade', false, format('select public.grade_submission(%L, %L, 90::smallint, ''x'')', asg, s1));
  perform public.qa_try(t1, 'own teacher grades', true, format('select public.grade_submission(%L, %L, 90::smallint, ''Сайн'')', asg, s1));
  perform public.qa_try(t1, 'no grade for a student of another class', false, format('select public.grade_submission(%L, %L, 90::smallint, null)', asg, s2));
  perform public.qa_try(u1, 'graded work is locked', false, format('select public.student_submit(%L, ''дахин'')', asg));
  perform public.qa_as(t1); select id into lv from public.student_leave where student_id = s1;
  perform public.qa_try(t2, 'other teacher cannot decide leave', false, format('select public.decide_student_leave(%L, ''approved'')', lv));
  perform public.qa_try(t1, 'reject needs a reason', false, format('select public.decide_student_leave(%L, ''rejected'')', lv));
  perform public.qa_try(t1, 'own teacher approves leave', true, format('select public.decide_student_leave(%L, ''approved'')', lv));

  -- payments and accounts
  perform public.qa_try(m2, 'other manager cannot record payment', false, format('select public.record_student_payment(%L, %L, 1000, %L, ''cash'')', g, s1, ub));
  perform public.qa_try(m1, 'own manager records payment', true, format('select public.record_student_payment(%L, %L, 350000, %L, ''cash'')', g, s1, ub));
  perform public.qa_as(m1); select id into pay from public.student_payments where amount = 350000 and student_id = s1;
  insert into qa (check_name, ok) values ('income: class payment counts', (select r.revenue from public.team_ranking(ub, ub) r where r.id = m1) = base1 + 850000);
  perform public.qa_try(m1, 'manager cannot delete payment', false, format('select public.delete_student_payment(%L)', pay));
  perform public.qa_try(a1, 'leader deletes wrong payment', true, format('select public.delete_student_payment(%L)', pay));
  perform public.qa_as(a1);
  insert into qa (check_name, ok) values ('income: removed payment leaves', (select r.revenue from public.team_ranking(ub, ub) r where r.id = m1) = base1 + 500000);
  update public.leads set owner_id = m2 where id = ld1;
  insert into qa (check_name, ok) values ('income and student follow the lead to its new manager', (select r.revenue from public.team_ranking(ub, ub) r where r.id = m1) = base1 and (select r.revenue from public.team_ranking(ub, ub) r where r.id = m2) = base2 + 500000
    and exists (select 1 from public.students where id = s1 and manager_id = m2));
  update public.leads set owner_id = m1 where id = ld1;
  perform public.qa_try(m1, 'income view is closed', false, 'select 1 from private.income');
  perform public.qa_as(m1); insert into public.leads (name, status, amount) values ('QA Өмнөх', 'enrolled', 700000) returning id into ld;
  reset role; update public.leads set enrolled_at = now() - interval '40 days' where id = ld;
  perform public.qa_as(m1); j := public.add_student('QA Өмнөх', null, g, 900000, null, 700000, 'cash', ld);
  insert into qa (check_name, ok) values ('amount recorded at enrolment keeps its day', exists (select 1 from public.student_payments where student_id = (j ->> 'id')::uuid and paid_on = ub - 40));
  perform public.qa_try(m2, 'other manager cannot reset password', false, format('select public.reset_student_password(%L)', s1));
  perform public.qa_try(m1, 'own manager resets password', true, format('select public.reset_student_password(%L)', s1));
  perform public.qa_as(u1); perform public.password_changed();
  insert into qa (check_name, ok) values ('first password accepted', not (public.student_me() ->> 'must_change_password')::boolean);

  -- files
  perform public.qa_try(t1, 'teacher uploads lesson file', true, format('insert into storage.objects (bucket_id, name) values (''class-files'', %L)', g || '/lessons/a.pdf'));
  perform public.qa_try(t2, 'other teacher cannot upload', false, format('insert into storage.objects (bucket_id, name) values (''class-files'', %L)', g || '/lessons/b.pdf'));
  perform public.qa_try(u1, 'student cannot open a draft''s file', false, format('select 1 from storage.objects where bucket_id = ''class-files'' and name = %L', g || '/lessons/a.pdf'));
  perform public.qa_as(t1); update public.lessons set status = 'ready' where id = dr;
  perform public.qa_try(u1, 'student opens a ready lesson''s file', true, format('select 1 from storage.objects where bucket_id = ''class-files'' and name = %L', g || '/lessons/a.pdf'));
  perform public.qa_try(u2, 'student of another class cannot', false, 'select 1 from storage.objects where bucket_id = ''class-files''');
  perform public.qa_try(u1, 'student uploads homework', true, format('insert into storage.objects (bucket_id, name) values (''class-files'', %L)', g || '/homework/' || s1 || '/h.pdf'));
  perform public.qa_try(u1, 'not into another student''s folder', false, format('insert into storage.objects (bucket_id, name) values (''class-files'', %L)', g || '/homework/' || s2 || '/h.pdf'));
  perform public.qa_try(u1, 'not into the lessons folder', false, format('insert into storage.objects (bucket_id, name) values (''class-files'', %L)', g || '/lessons/h.pdf'));
  perform public.qa_try(t1, 'teacher opens homework', true, format('select 1 from storage.objects where name = %L', g || '/homework/' || s1 || '/h.pdf'));

  -- the day a payment was made, the responsible manager (migrations/2026-12-14-daily-work.sql)
  perform public.qa_as(m1); insert into public.leads (name, status, amount, enrolled_at) values ('QA Огноо', 'enrolled', 90000, now() - interval '12 days') returning id into ld;
  insert into qa (check_name, ok) values ('supplied paid day is kept', (select (enrolled_at at time zone 'Asia/Ulaanbaatar')::date from public.leads where id = ld) = ub - 12);
  update public.leads set amount = 95000 where id = ld;
  insert into qa (check_name, ok) values ('editing the amount keeps the day', (select (enrolled_at at time zone 'Asia/Ulaanbaatar')::date from public.leads where id = ld) = ub - 12);
  update public.leads set enrolled_at = now() - interval '3 days' where id = ld;
  insert into qa (check_name, ok) values ('the day can be corrected', (select (enrolled_at at time zone 'Asia/Ulaanbaatar')::date from public.leads where id = ld) = ub - 3);
  perform public.qa_try(m1, 'a future paid day is refused', false, format('update public.leads set enrolled_at = now() + interval ''2 days'' where id = %L', ld));
  perform public.qa_as(m1); insert into public.leads (name, status, amount) values ('QA Өнөөдөр', 'enrolled', 1000) returning id into ld;
  insert into qa (check_name, ok) values ('no day given means today', (select (enrolled_at at time zone 'Asia/Ulaanbaatar')::date from public.leads where id = ld) = ub);
  j := public.add_student('QA Огноотой', null, g, 600000, null, 200000, 'cash', null, ub - 25);
  insert into qa (check_name, ok) values ('student payment keeps the supplied day', exists (select 1 from public.student_payments where student_id = (j ->> 'id')::uuid and paid_on = ub - 25));
  perform public.qa_try(m1, 'future first payment refused', false, format('select public.add_student(''A B'', null, %L, 1, null, 1, ''cash'', null, %L)', g, ub + 1));
  perform public.qa_try(m1, 'manager cannot register for another manager', false, format('select public.add_student(''A B'', null, %L, 1, null, 0, ''cash'', null, null, %L)', g, m2));
  perform public.qa_as(z); j := public.add_student('QA Захирлаас', null, g, 100000, null, 100000, 'cash', null, ub, m1);
  insert into qa (check_name, ok) values ('director registers for a manager', exists (select 1 from public.students where id = (j ->> 'id')::uuid and manager_id = m1));
  perform public.qa_try(z, 'teacher is not a responsible manager', false, format('select public.add_student(''A B'', null, %L, 1, null, 0, ''cash'', null, null, %L)', g, t1));
  perform public.qa_try(m1, 'manager cannot hand a student over', false, format('select public.update_student(%L, ''QA Захирлаас'', null, true, %L)', j ->> 'id', m2));
  perform public.qa_as(a1); perform public.update_student((j ->> 'id')::uuid, 'QA Захирлаас', null, true, m2);
  insert into qa (check_name, ok) values ('leader hands a student over', exists (select 1 from public.students where id = (j ->> 'id')::uuid and manager_id = m2));
  perform public.update_student(s1, 'QA Сурагч', null, true, m2);
  insert into qa (check_name, ok) values ('the lead moves with the student', exists (select 1 from public.leads where id = ld1 and owner_id = m2) and exists (select 1 from public.students where id = s1 and manager_id = m2));
  perform public.update_student(s1, 'QA Сурагч', null, true, m1);

  -- certificates
  s3 := (j ->> 'id')::uuid;
  perform public.qa_try(a1, 'no certificate before the final exam', false, format('select public.save_certificate(%L, %L, ''ordered'', ''QA Zahiral'', 25000, %L, ''cash'')', g, s3, ub));
  perform public.qa_as(t1); insert into public.exam_results (group_id, student_id, exam, score, day) values (g, s3, 'final', 69, ub);
  perform public.qa_try(a1, 'a failed exam gives no certificate', false, format('select public.save_certificate(%L, %L, ''ordered'', ''QA Zahiral'', 25000, %L, ''cash'')', g, s3, ub));
  perform public.qa_as(t1); update public.exam_results set score = 70 where student_id = s3 and exam = 'final';
  perform public.qa_try(t1, 'teacher cannot order a certificate', false, format('select public.save_certificate(%L, %L, ''ordered'', ''QA Zahiral'', 25000, %L, ''cash'')', g, s3, ub));
  perform public.qa_try(m2, 'own manager orders a certificate', true, format('select public.save_certificate(%L, %L, ''ordered'', ''QA Zahiral'', 25000, %L, ''cash'')', g, s3, ub));
  perform public.qa_try(m2, 'and moves it on', true, format('select public.save_certificate(%L, %L, ''ready'', ''QA Zahiral'', 25000, %L, ''cash'')', g, s3, ub));
  perform public.qa_try(m1, 'another manager does not see it', false, format('select 1 from public.certificate_orders where student_id = %L', s3));
  perform public.qa_try(m2, 'no direct certificate write', false, format('update public.certificate_orders set fee = 0 where student_id = %L', s3));
  perform public.qa_as(a1); perform public.save_class_member(g, s3, 200000, null, 'active');
  perform public.qa_try(a1, 'unpaid tuition blocks a certificate', false, format('select public.save_certificate(%L, %L, ''ready'', ''QA Zahiral'', 25000, %L, ''cash'')', g, s3, ub));
  reset role; select user_id into u3 from public.students where id = s3;
  perform public.qa_as(u3); insert into qa (check_name, ok) values ('student sees the certificate status', public.student_home() #>> '{certificates,0,status}' = 'ready');

  -- personal targets
  perform public.qa_try(a1, 'leader sets a target', true, format('insert into public.staff_targets (profile_id, revenue, students) values (%L, ''{1,2,3}'', ''{1,2,3}'')', m1));
  perform public.qa_try(a1, 'leader changes a target', true, format('update public.staff_targets set revenue = ''{4,5,6}'' where profile_id = %L', m1));
  perform public.qa_try(m1, 'manager reads the own target', true, 'select 1 from public.staff_targets');
  perform public.qa_try(m1, 'manager cannot change it', false, format('update public.staff_targets set revenue = ''{1,1,1}'' where profile_id = %L', m1));
  perform public.qa_try(m2, 'another manager does not see it', false, format('select 1 from public.staff_targets where profile_id = %L', m1));
  perform public.qa_try(a2, 'other branch cannot set it', false, format('update public.staff_targets set revenue = ''{1,1,1}'' where profile_id = %L', m1));
  perform public.qa_try(a1, 'a zero target is refused', false, format('update public.staff_targets set revenue = ''{0,1,1}'' where profile_id = %L', m1));

  -- shared files
  perform public.qa_try(m1, 'file goes into the own folder', true, format('insert into storage.objects (bucket_id, name) values (''staff-files'', %L)', m1 || '/a.pdf'));
  perform public.qa_try(m1, 'not into another folder', false, format('insert into storage.objects (bucket_id, name) values (''staff-files'', %L)', m2 || '/a.pdf'));
  perform public.qa_try(u1, 'student has no staff files', false, format('insert into storage.objects (bucket_id, name) values (''staff-files'', %L)', u1 || '/a.pdf'));
  perform public.qa_try(m1, 'own file is listed', true, format('insert into public.staff_files (name, mime, size, path) values (''a.pdf'', ''application/pdf'', 10, %L)', m1 || '/a.pdf'));
  perform public.qa_try(m2, 'a private file stays private', false, format('select 1 from public.staff_files where path = %L', m1 || '/a.pdf'));
  perform public.qa_try(a1, 'also from the leader', false, format('select 1 from storage.objects where bucket_id = ''staff-files'' and name = %L', m1 || '/a.pdf'));
  perform public.qa_try(m1, 'shared with the branch', true, format('insert into public.staff_files (name, mime, size, path, scope, branch_id) values (''b.pdf'', ''application/pdf'', 10, %L, ''branch'', 1)', m1 || '/b.pdf'));
  perform public.qa_try(m1, 'not with another branch', false, format('insert into public.staff_files (name, mime, size, path, scope, branch_id) values (''c.pdf'', ''application/pdf'', 10, %L, ''branch'', 2)', m1 || '/c.pdf'));
  perform public.qa_as(m1); insert into storage.objects (bucket_id, name) values ('staff-files', m1 || '/b.pdf');
  perform public.qa_try(m2, 'colleague opens a branch file', true, format('select 1 from storage.objects where bucket_id = ''staff-files'' and name = %L', m1 || '/b.pdf'));
  perform public.qa_try(a2, 'other branch does not', false, format('select 1 from storage.objects where bucket_id = ''staff-files'' and name = %L', m1 || '/b.pdf'));
  perform public.qa_try(z, 'the director does', true, format('select 1 from storage.objects where bucket_id = ''staff-files'' and name = %L', m1 || '/b.pdf'));
  perform public.qa_try(m2, 'colleague cannot remove it', false, format('delete from public.staff_files where path = %L', m1 || '/b.pdf'));
  perform public.qa_try(a1, 'the leader can', true, format('delete from public.staff_files where path = %L', m1 || '/b.pdf'));

  -- a class without an end, counted in visits (2026-12-25-class-visits.sql)
  perform public.qa_as(a1);
  gt := (public.save_class_group(null, 'QA Маникюр 09 цаг 14 хоног', 'Маникюр', 1::smallint, t1, p_week_days => '{0,1,2,3,4,5,6}', p_start_time => '09:00', p_end_time => '11:00', p_room => '204', p_visits => 14::smallint)).id;
  insert into qa (check_name, ok, info) select 'no dates needed, ten weeks of lessons ahead', count(*) = 71 and min(day) = ub and max(day) = ub + 70, count(*)::text from public.class_sessions where group_id = gt;
  perform public.qa_try(a1, 'a timetable needs dates or visits', false, 'select public.save_class_group(null, ''X'', ''Y'', 1::smallint, null, p_week_days => ''{1}'', p_start_time => ''10:00'', p_end_time => ''12:00'')');
  perform public.qa_try(a1, 'too many visits refused', false, 'select public.save_class_group(null, ''X'', ''Y'', 1::smallint, null, p_visits => 201::smallint)');
  perform public.save_class_group(gt, 'QA нэр', 'Маникюр', 1::smallint, t1);
  insert into qa (check_name, ok) select 'visits left out stay', visits = 14 and ends is null from public.class_groups where id = gt;
  -- a lesson taken off stays off, both when the hours change and when the next days are written
  perform public.qa_as(t1); delete from public.class_sessions where group_id = gt and day = ub + 5;
  reset role; update public.class_groups set lessons_to = ub + 60 where id = gt; delete from public.class_sessions where group_id = gt and day > ub + 60;
  perform private.extend_class_sessions(); perform private.extend_class_sessions();
  insert into qa (check_name, ok, info) select 'the nightly run adds the next days once', count(*) = 70 and max(day) = ub + 70 and count(*) filter (where day = ub + 5) = 0, count(*)::text from public.class_sessions where group_id = gt;
  perform public.qa_as(a1);
  perform public.save_class_group(gt, 'QA нэр', 'Маникюр', 1::smallint, t1, p_week_days => '{0,1,2,3,4,5,6}', p_start_time => '13:00', p_end_time => '15:00', p_visits => 7::smallint);
  insert into qa (check_name, ok, info) select 'new hours: every coming lesson moves, the taken off one stays off', count(*) = 70 and bool_and(start_time = '13:00') and count(*) filter (where day = ub + 5) = 0, count(*)::text from public.class_sessions where group_id = gt;
  perform public.save_class_member(gt, s1, 0, null, 'active');
  perform public.qa_as(t1); insert into public.class_attendance (group_id, student_id, day, present) values (gt, s1, ub - 1, true), (gt, s1, ub, true), (gt, s1, ub - 2, false);
  insert into qa (check_name, ok) select 'the teacher sees the visits', used = 2 from public.class_visits() where group_id = gt and student_id = s1;
  perform public.qa_as(m1); insert into qa (check_name, ok) select 'and the own manager', used = 2 from public.class_visits() where group_id = gt and student_id = s1;
  perform public.qa_try(m2, 'another manager does not', false, format('select 1 from public.class_visits() where student_id = %L', s1));
  perform public.qa_try(u1, 'nor a student', false, 'select 1 from public.class_visits()');
  perform public.qa_try(a1, 'nobody runs the nightly job by hand', false, 'select private.extend_class_sessions()');
  perform public.qa_as(u1); insert into qa (check_name, ok) select 'the student page gets the number', exists (select 1 from jsonb_array_elements(public.student_home() -> 'groups') x where x ->> 'id' = gt::text and (x ->> 'visits')::int = 7);
  insert into qa (check_name, ok) select 'and no lessons from before the student joined', not exists (select 1 from jsonb_array_elements(public.student_home() -> 'sessions') x where x ->> 'group_id' = gt::text and (x ->> 'day')::date < ub);
  perform public.qa_as(a1);
  perform public.save_class_group(gt, 'QA нэр', 'Маникюр', 1::smallint, t1, ub, ub + 6, p_week_days => '{0,1,2,3,4,5,6}', p_start_time => '13:00', p_end_time => '15:00', p_visits => 0::smallint);
  insert into qa (check_name, ok, info) select 'back to dates', c.visits is null and c.lessons_to is null and (select count(*) = 6 from public.class_sessions where group_id = gt), (select count(*)::text from public.class_sessions where group_id = gt) from public.class_groups c where c.id = gt;
  perform public.save_class_group(gt, 'QA нэр', 'Маникюр', 1::smallint, t1, p_active => false, p_visits => 7::smallint);
  insert into qa (check_name, ok) select 'a closed class has no lessons ahead', count(*) = 0 from public.class_sessions where group_id = gt and day > ub;
  perform public.save_class_member(gt, s1, 0, null, 'left');

  -- leaving and closing
  perform public.qa_as(m1); perform public.save_class_member(g, s1, 850000, null, 'left');
  perform public.qa_as(u1); insert into qa (check_name, ok) values ('left group disappears for the student', jsonb_array_length(public.student_home() -> 'groups') = 0);
  perform public.qa_as(m1); perform public.update_student(s1, 'QA Сурагч', null, false);
  perform public.qa_as(u1); insert into qa (check_name, ok) values ('closed account sees nothing', public.student_home() is null);

  -- not signed in
  reset role; perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
  begin perform public.student_home(); insert into qa (check_name, ok) values ('anon refused', false); exception when others then insert into qa (check_name, ok) values ('anon refused', true); end;
  begin perform 1 from public.students; insert into qa (check_name, ok) values ('anon cannot read students', false); exception when others then insert into qa (check_name, ok) values ('anon cannot read students', true); end;
  reset role;
end $$;

do $$ begin raise exception E'QA REPORT (rolled back) % / % ok\n%', (select count(*) from qa where ok), (select count(*) from qa),
  (select coalesce(string_agg('FAIL ' || check_name || coalesce(' : ' || left(info, 120), ''), E'\n' order by n), 'all passed') from qa where not coalesce(ok, false)); end $$;
