-- Work internet: refuse Apple iCloud Private Relay addresses (owner report 2026-12-18). A leader registered Branch 1 from
-- an iPhone with Private Relay on, so the saved address (172.225.79.219) was Apple's shared relay exit, not the office:
-- the office's own staff could not punch from it, and strangers on the same relay exit could. Relay addresses are now
-- refused when registering, punching tells the person how to turn the relay off for the office Wi-Fi, and relay
-- addresses already saved are removed. Re-runnable; run after 2026-12-14-office-net-ai.sql. Same text in schema.sql.
begin;

-- Apple's published relay exits (mask-api.icloud.com/egress-ip-ranges.csv, December 2026) all fall in these blocks,
-- which belong to the relay partners (Akamai, Cloudflare, Fastly). An office line never comes from them.
create or replace function private.relay_net(p cidr) returns boolean language sql immutable set search_path = '' as $$
  select p is not null and p <<= any ('{104.28.0.0/16,140.248.0.0/16,146.75.0.0/16,172.224.0.0/15,172.226.0.0/16,2606:54c0::/32,2606:54c3::/32,2a02:26f7::/32,2a04:4e41::/32,2a09:bac2::/31}'::cidr[])
$$;

create or replace function public.office_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me_level() is null then return null; end if;
  return jsonb_build_object('required', private.office_required(), 'here', private.at_office(), 'known', private.client_net() is not null,
    'relay', private.relay_net(private.client_net()));
end $$;

create or replace function public.save_office_network(p_branch smallint) returns public.office_networks
language plpgsql security definer set search_path = '' as $$
declare v cidr := private.client_net(); r public.office_networks;
begin
  if coalesce(private.me_level(), 0) < 2 or not private.can_see_branch(p_branch) then raise exception 'Зөвхөн салбарын удирдлага ажлын интернэтийг бүртгэнэ.'; end if;
  if v is null then raise exception 'Интернэтийн хаягийг тодорхойлж чадсангүй. Дахин оролдоно уу.'; end if;
  if private.relay_net(v) then
    raise exception 'Энэ төхөөрөмж iCloud Private Relay (эсвэл VPN)-ээр орж байгаа тул ажлын интернэтийн жинхэнэ хаяг харагдахгүй байна. Settings → Wi-Fi → ажлын сүлжээний (i) → «Limit IP Address Tracking»-ийг унтраагаад дахин бүртгэнэ үү, эсвэл компьютерээс бүртгэнэ үү.';
  end if;
  insert into public.office_networks (branch_id, net, added_by) values (p_branch, v, auth.uid())
    on conflict (branch_id, net) do update set added_by = excluded.added_by, created_at = now() returning * into r;
  return r;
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
    if private.relay_net(private.client_net()) then
      raise exception 'Утас тань iCloud Private Relay (эсвэл VPN)-ээр орж байна. Settings → Wi-Fi → ажлын сүлжээний (i) → «Limit IP Address Tracking»-ийг унтраагаад дахин дарна уу.';
    end if;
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

-- a relay exit saved earlier is never the office
delete from public.office_networks where private.relay_net(net);

revoke execute on function private.relay_net(cidr) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
