-- 2026-12-18 · branch work hours for the attendance report (public.branches.work_start/work_end, public.set_branch_hours).
-- Run once in the Supabase SQL editor. Safe to run again. The same objects are part of schema.sql.

-- ───────────────────────────────────────── branch work hours (Ажлын цаг)
-- When a branch's working day starts and ends, so the attendance report can count late arrivals and early departures
-- (owner request 2026-12-18: leaders see each person's days, times and lateness for the monthly salary).
-- Branch directors set their own branch, the general director every branch; everyone reads them.
alter table public.branches add column if not exists work_start time not null default '09:00';
alter table public.branches add column if not exists work_end time not null default '18:00';

create or replace function public.set_branch_hours(p_branch smallint, p_start time, p_end time) returns public.branches
language plpgsql security definer set search_path = '' as $$
declare r public.branches;
begin
  if coalesce(private.me_level(), 0) < 3 or not private.can_see_branch(p_branch) then
    raise exception 'Ажлын цагийг зөвхөн салбарын захирал эсвэл ерөнхий захирал өөрчилнө.';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'Тарах цаг эхлэх цагаас хойш байх ёстой.'; end if;
  update public.branches set work_start = p_start, work_end = p_end where id = p_branch returning * into r;
  if not found then raise exception 'Салбар олдсонгүй.'; end if;
  return r;
end $$;
revoke execute on function public.set_branch_hours(smallint, time, time) from public, anon;
grant execute on function public.set_branch_hours(smallint, time, time) to authenticated;
