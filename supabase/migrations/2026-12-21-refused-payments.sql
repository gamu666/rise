-- 2026-12-21: a payment the branch director / general director REFUSED still counted as paid in three places:
--   * the student's own page (student_home) showed it in the history with a green tick and lowered the balance;
--   * record_student_payment counted it, so the manager could not record the correct amount again ("Төлбөр бүрэн төлөгдсөн");
--   * save_certificate counted it toward "fee fully paid".
-- The manager's class page and the morning reminders already left refused payments out. Re-runnable; same text in schema.sql.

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
      from public.student_payments p where p.student_id = me.id and p.group_id = any (gs) and p.approval <> 'rejected'), '[]'),  -- refused ones were never paid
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


create or replace function public.record_student_payment(p_group uuid, p_student uuid, p_amount numeric, p_day date, p_method text,
  p_note text default null)
returns public.student_payments language plpgsql security definer set search_path = '' as $$
declare r public.student_payments; v_fee numeric; v_paid numeric;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн төлбөрийг бүртгэх эрхгүй.'; end if;
  -- the member row is locked, so two people recording at the same moment cannot both pass the balance check below
  select m.fee into v_fee from public.class_members m where m.group_id = p_group and m.student_id = p_student for update;
  if not found then raise exception 'Анги олдсонгүй.'; end if;
  if p_day is null or p_day > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  select coalesce(sum(p.amount), 0) into v_paid from public.student_payments p where p.group_id = p_group and p.student_id = p_student
     and p.approval <> 'rejected';  -- a refused payment is not money received (2026-12-21)
  if p_amount is null or p_amount <= 0 then raise exception 'Төлбөрийн дүнгээ шалгана уу.'; end if;
  if p_amount > v_fee - v_paid then
    raise exception '%', case when v_fee - v_paid <= 0 then 'Төлбөр бүрэн төлөгдсөн байна.'
                              else 'Үлдэгдэл ' || to_char(v_fee - v_paid, 'FM999G999G999') || '₮ байна. Дүнгээ шалгана уу.' end;
  end if;
  insert into public.student_payments (group_id, student_id, amount, paid_on, method, note, recorded_by)
  values (p_group, p_student, p_amount, p_day, p_method, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning * into r;
  return r;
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
  if p_paid_on is null or p_paid_on > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  insert into public.certificate_orders (group_id, student_id, status, print_name, fee, paid_on, method, created_by)
  values (p_group, p_student, p_status, btrim(p_print_name), p_fee, p_paid_on, p_method, auth.uid())
  on conflict (group_id, student_id) do update set status = excluded.status, print_name = excluded.print_name, fee = excluded.fee,
    paid_on = excluded.paid_on, method = excluded.method, updated_at = now()
  returning * into r;
  return r;
end $$;

