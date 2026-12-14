-- Arrival and departure only from the office's internet, and the daily limit for AI reading of registrations
-- (owner request 2026-12-14). Re-runnable; run after 2026-12-14-daily-work.sql. The same text lives in schema.sql.
begin;

-- ───────────────────────────────────────── office internet (owner request 2026-12-14)
-- Arrival and departure count only from the office's internet. A leader standing in the office registers the connection
-- they are on; until a branch has one, its people punch from anywhere. The address is the one Cloudflare saw
-- (cf-connecting-ip), which a visitor cannot set. IPv6 devices share their /64.
create table if not exists public.office_networks (
  id uuid primary key default gen_random_uuid(),
  branch_id smallint not null references public.branches (id) on delete cascade,
  net cidr not null,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (branch_id, net)
);
alter table public.office_networks enable row level security;
drop policy if exists office_networks_read on public.office_networks;
create policy office_networks_read on public.office_networks for select to authenticated using (private.can_see_branch(branch_id));
revoke all on public.office_networks from anon, authenticated;
grant select on public.office_networks to authenticated;

create or replace function private.client_net() returns cidr language plpgsql stable set search_path = '' as $$
declare ip inet;
begin
  ip := nullif(btrim(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip'), '')::inet;
  if ip is null then return null; end if;
  return network(set_masklen(ip, case when family(ip) = 4 then 32 else 64 end));
exception when others then return null;
end $$;
-- Teachers work in both branches, so they are bound only when every open branch has registered its internet.
create or replace function private.office_required() returns boolean language sql stable security definer set search_path = '' as $$
  select case when private.me_level() = 0 or private.me_branch() is null
    then exists (select 1 from public.office_networks)
      and not exists (select 1 from public.branches b where b.active and not exists (select 1 from public.office_networks o where o.branch_id = b.id))
    else exists (select 1 from public.office_networks o where o.branch_id = private.me_branch()) end
$$;
create or replace function private.at_office() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.office_networks o where o.net = private.client_net())
$$;

create or replace function public.office_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me_level() is null then return null; end if;
  return jsonb_build_object('required', private.office_required(), 'here', private.at_office(), 'known', private.client_net() is not null);
end $$;

create or replace function public.save_office_network(p_branch smallint) returns public.office_networks
language plpgsql security definer set search_path = '' as $$
declare v cidr := private.client_net(); r public.office_networks;
begin
  if coalesce(private.me_level(), 0) < 2 or not private.can_see_branch(p_branch) then raise exception 'Зөвхөн салбарын удирдлага ажлын интернэтийг бүртгэнэ.'; end if;
  if v is null then raise exception 'Интернэтийн хаягийг тодорхойлж чадсангүй. Дахин оролдоно уу.'; end if;
  insert into public.office_networks (branch_id, net, added_by) values (p_branch, v, auth.uid())
    on conflict (branch_id, net) do update set added_by = excluded.added_by, created_at = now() returning * into r;
  return r;
end $$;
create or replace function public.delete_office_network(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.office_networks where id = p_id and coalesce(private.me_level(), 0) >= 2 and private.can_see_branch(branch_id);
  if not found then raise exception 'Ажлын интернэт олдсонгүй.'; end if;
end $$;

create or replace function public.punch(p_kind text) returns public.attendance
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  lvl smallint := private.me_level();
  d date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  r public.attendance;
begin
  if me is null or lvl is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if lvl >= 4 then raise exception 'Ерөнхий захирал цаг бүртгүүлэхгүй, бусдын ирцийг хянана.'; end if;
  if private.office_required() and not private.at_office() then
    raise exception 'Ажлын интернэтэд холбогдоогүй байна. Ажлын Wi-Fi-д холбогдоод дахин дарна уу.';
  end if;
  if p_kind = 'in' then
    -- the first arrival of the day counts; pressing again keeps it
    insert into public.attendance (user_id, day, branch_id, check_in) values (me, d, private.me_branch(), now())
    on conflict (user_id, day) do nothing;
  elsif p_kind = 'out' then
    -- the last departure counts
    update public.attendance set check_out = now() where user_id = me and day = d and check_in is not null;
    if not found then raise exception 'Эхлээд "Би ирлээ" дарна уу.'; end if;
  else
    raise exception 'Буруу үйлдэл.';
  end if;
  select * into r from public.attendance where user_id = me and day = d;
  return r;
end $$;

-- ───────────────────────────────────────── AI reading of registrations (owner request 2026-12-14)
-- The Edge Function read-registration asks here, as the signed-in person, before every paid call: only managers and
-- leaders may use it, 60 readings a day each. Only the count is kept, never the text or the photo.
create table if not exists public.ai_reads (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_reads enable row level security;
revoke all on public.ai_reads from anon, authenticated;
create or replace function public.ai_read_start() returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); used int;
begin
  if me is null or coalesce(private.me_level(), 0) < 1 then raise exception 'Зөвхөн менежер, удирдлага ашиглана.'; end if;
  insert into public.ai_reads as a (user_id, day, n) values (me, private.ub_today(), 1)
    on conflict (user_id, day) do update set n = a.n + 1 returning a.n into used;
  if used > 60 then raise exception 'Өнөөдрийн AI унших хязгаар (60) дууслаа. Гараар бөглөнө үү.'; end if;
  return used;
end $$;

revoke execute on function public.office_status(), public.save_office_network(smallint), public.delete_office_network(uuid), public.ai_read_start(), public.punch(text) from public, anon;
grant execute on function public.office_status(), public.save_office_network(smallint), public.delete_office_network(uuid), public.ai_read_start(), public.punch(text) to authenticated;
revoke execute on function private.client_net(), private.office_required(), private.at_office() from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
