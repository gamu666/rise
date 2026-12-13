-- 2026-11-21 · leave requests on the server (public.leave_requests, public.request_leave, public.decide_leave).
-- Run once in the Supabase SQL editor on a database that already has schema.sql. Safe to run again. The same objects
-- are part of schema.sql. Until now leave requests lived only in the browser that sent them, so a director on another
-- device never saw them.

-- ───────────────────────────────────────── leave requests (Чөлөөний хүсэлт)
-- Staff ask through request_leave() and leaders answer through decide_leave(); nobody writes the table directly.
-- Everyone reads their own requests. A branch director decides the lower ranks of their own branch, the general
-- director everyone below them; the general director does not ask for leave. A rejection needs a reason.
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  start_day date not null,
  end_day date not null,
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text check (note is null or char_length(note) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint leave_requests_days check (end_day >= start_day and end_day - start_day <= 365)
);
create index if not exists leave_requests_user_idx on public.leave_requests (user_id, start_day);

-- May the signed-in person decide the leave requests of `target`? Never their own.
create or replace function private.can_review_leave(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles me join public.profiles t on t.id = target
    where me.id = auth.uid() and me.active and t.id <> me.id
      and me.level >= 3 and t.level < me.level
      and (me.level = 4 or t.branch_id = me.branch_id)
      and t.hidden = me.hidden
  )
$$;

alter table public.leave_requests enable row level security;
drop policy if exists leave_requests_read on public.leave_requests;
create policy leave_requests_read on public.leave_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.can_review_leave(user_id));
revoke all on public.leave_requests from anon;
revoke insert, update, delete, truncate on public.leave_requests from authenticated;

create or replace function public.request_leave(p_start date, p_end date, p_reason text) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  lvl smallint := private.me_level();
  d date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  v_reason text := regexp_replace(coalesce(p_reason, ''), '^\s+|\s+$', '', 'g');
  r public.leave_requests;
begin
  if me is null or lvl is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if lvl >= 4 then raise exception 'Ерөнхий захирал чөлөөний хүсэлт илгээхгүй.'; end if;
  if p_start is null or p_end is null or p_end < p_start then raise exception 'Огноогоо шалгана уу.'; end if;
  if p_start < d then raise exception 'Өнгөрсөн өдрийн чөлөө хүсэх боломжгүй.'; end if;
  if p_end - p_start > 365 then raise exception 'Чөлөөний хугацаа нэг жилээс урт байж болохгүй.'; end if;
  if v_reason = '' or char_length(v_reason) > 500 then raise exception 'Шалтгаанаа 500 тэмдэгт хүртэл бичнэ үү.'; end if;
  -- one request at a time per person, so a double click cannot slip two overlapping requests past the check below
  perform pg_advisory_xact_lock(hashtext('leave:' || me::text));
  if exists (select 1 from public.leave_requests x
              where x.user_id = me and x.status in ('pending', 'approved') and x.start_day <= p_end and x.end_day >= p_start) then
    raise exception 'Энэ хугацаатай давхцах хүсэлт байна.';
  end if;
  insert into public.leave_requests (user_id, start_day, end_day, reason) values (me, p_start, p_end, v_reason)
  returning * into r;
  return r;
end $$;

create or replace function public.decide_leave(p_id uuid, p_status text, p_note text default null) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := nullif(regexp_replace(coalesce(p_note, ''), '^\s+|\s+$', '', 'g'), '');
  r public.leave_requests;
begin
  if auth.uid() is null or private.me_level() is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if p_status is null or p_status not in ('approved', 'rejected') then raise exception 'Шийдвэр буруу байна.'; end if;
  if p_status = 'rejected' and v_note is null then raise exception 'Татгалзсан шалтгаанаа бичнэ үү.'; end if;
  if char_length(v_note) > 500 then raise exception 'Тайлбар 500 тэмдэгтээс хэтрэхгүй.'; end if;
  select * into r from public.leave_requests where id = p_id for update;
  if not found or not private.can_review_leave(r.user_id) then raise exception 'Энэ хүсэлтийг шийдвэрлэх эрхгүй.'; end if;
  if r.status <> 'pending' then raise exception 'Энэ хүсэлт аль хэдийн шийдвэрлэгдсэн.'; end if;
  update public.leave_requests set status = p_status, note = v_note, decided_by = auth.uid(), decided_at = now()
   where id = p_id
  returning * into r;
  return r;
end $$;

-- ───────────────────────────────────────── grants for the new functions
revoke execute on function private.can_review_leave(uuid) from public, anon;
grant execute on function private.can_review_leave(uuid) to authenticated;
revoke execute on function public.request_leave(date, date, text), public.decide_leave(uuid, text, text) from public, anon;
grant execute on function public.request_leave(date, date, text), public.decide_leave(uuid, text, text) to authenticated;

-- ───────────────────────────────────────── live updates: a new request or decision reaches open pages
do $$
begin
  alter publication supabase_realtime add table public.leave_requests;
exception when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
