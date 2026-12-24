-- 2026-12-24 (owner request): the day to call a person back, and the seats of a class.
--  • leads.call_on: the day a manager promised to call again. It leaves the row by itself when the person enrols or refuses.
--    Every change of the day is kept in the history (lead_events, kind 'call': from_value → to_value).
--  • class_groups.seats: how many people a class takes; empty = not set. save_class_group takes it as p_seats:
--    left out = unchanged (a page opened before this change keeps working), 0 = clear it.
--  • class_seats_taken: how many study in each class, for accounts that see only their own students.
-- Existing rows get neither, so nothing changes for them. Re-runnable, one transaction. The same text lives in schema.sql.
begin;

alter table public.leads add column if not exists call_on date;
create index if not exists leads_call_idx on public.leads (owner_id, call_on) where call_on is not null;

create or replace function private.leads_call_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('enrolled', 'lost') then new.call_on := null; end if;
  return new;
end $$;
drop trigger if exists leads_call_day on public.leads;
create trigger leads_call_day before insert or update on public.leads
  for each row execute function private.leads_call_day();

alter table public.lead_events drop constraint if exists lead_events_kind_check;
alter table public.lead_events add constraint lead_events_kind_check check (kind in ('note', 'status', 'owner', 'call'));

create or replace function private.leads_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.lead_events (lead_id, author_id, kind, from_value, to_value)
    values (new.id, auth.uid(), 'status', old.status, new.status);
  end if;
  if new.owner_id is distinct from old.owner_id then
    insert into public.lead_events (lead_id, author_id, kind, from_value, to_value)
    values (new.id, auth.uid(), 'owner', old.owner_id::text, new.owner_id::text);
  end if;
  -- the day goes away by itself with Элссэн / Татгалзсан; the status line already says that
  if new.call_on is distinct from old.call_on and new.status not in ('enrolled', 'lost') then
    insert into public.lead_events (lead_id, author_id, kind, from_value, to_value)
    values (new.id, auth.uid(), 'call', old.call_on::text, new.call_on::text);
  end if;
  return null;
end $$;

alter table public.class_groups add column if not exists seats smallint;
alter table public.class_groups drop constraint if exists class_groups_seats;
alter table public.class_groups add constraint class_groups_seats check (seats is null or seats between 1 and 500);

drop function if exists public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean);
create or replace function public.save_class_group(p_id uuid, p_name text, p_course text, p_branch smallint, p_teacher uuid,
  p_starts date default null, p_ends date default null, p_practice smallint default null, p_active boolean default true,
  p_seats smallint default null)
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
  if p_seats not between 0 and 500 then raise exception 'Суудлын тоо 1-ээс 500 хүртэл байна.'; end if;
  if p_id is null then
    insert into public.class_groups (name, course, branch_id, teacher_id, starts, ends, practice_hours, active, seats, created_by)
    values (btrim(p_name), btrim(p_course), p_branch, p_teacher, p_starts, p_ends, p_practice, p_active, nullif(p_seats, 0), auth.uid()) returning * into r;
  else
    if exists (select 1 from public.class_groups g where g.id = p_id and g.branch_id <> p_branch) and
       exists (select 1 from public.class_members m where m.group_id = p_id) then
      raise exception 'Сурагчтай ангийн салбарыг солих боломжгүй.';
    end if;
    update public.class_groups set name = btrim(p_name), course = btrim(p_course), branch_id = p_branch, teacher_id = p_teacher,
           starts = p_starts, ends = p_ends, practice_hours = p_practice, active = p_active,
           seats = case when p_seats is null then seats else nullif(p_seats, 0) end
     where id = p_id returning * into r;
  end if;
  return r;
end $$;
revoke execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint) from public, anon;
grant execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint) to authenticated;

-- How many people study in each class the signed-in person may open. A manager reads only their own students, so the count of
-- taken seats comes from here, without names.
create or replace function public.class_seats_taken() returns table (group_id uuid, taken int)
language sql stable security definer set search_path = '' as $$
  select g.id, (select count(*)::int from public.class_members m where m.group_id = g.id and m.status = 'active')
    from public.class_groups g
   where private.can_read_group(g.id)
$$;
revoke execute on function public.class_seats_taken() from public, anon;
grant execute on function public.class_seats_taken() to authenticated;

commit;
notify pgrst, 'reload schema';
