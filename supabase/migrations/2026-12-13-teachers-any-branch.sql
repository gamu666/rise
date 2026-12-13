-- THE RISE · teachers are not tied to a branch (owner, 2026-12-13): any active teacher can take a group of either branch.
-- Only the teacher check in save_class_group changes; who may open or edit a group stays the same. Re-runnable.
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
       and t.role = 'teacher' and t.hidden = private.me_hidden()) then
    raise exception 'Багшийг жагсаалтаас сонгоно уу.';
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
