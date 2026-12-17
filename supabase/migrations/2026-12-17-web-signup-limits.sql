-- 2026-12-17: limits on the public registration form (owner request: stop mass fake sign-ups).
-- Until now register_web / submit_web_lead only refused a 4th registration of the same phone number within a day, so a
-- script typing a new random number each time could fill the CRM. Now every accepted call is counted per internet
-- address (cf-connecting-ip, which a visitor cannot set; IPv6 devices share their /64, private.client_net()) and for the
-- whole site:
--   · one address: at most 3 registrations in 10 minutes and 10 in a day;
--   · the whole site: at most 100 registrations in an hour (a flood from many addresses stops here, real visitors
--     see the message and can still call or write on Messenger).
-- Counts are kept two days and hold the address and the time only — no name or phone number.
-- Re-runnable. Run after 2026-12-13-two-branches.sql and 2026-12-14-office-net-ai.sql. The same text lives in schema.sql.

create table if not exists private.web_signups (
  net cidr,
  at timestamptz not null default now()
);
create index if not exists web_signups_net_idx on private.web_signups (net, at);
create index if not exists web_signups_at_idx on private.web_signups (at);
revoke all on private.web_signups from public, anon, authenticated;

create or replace function private.web_signup_gate() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_net cidr := private.client_net();
begin
  -- one caller at a time, so parallel requests cannot all slip under the limit together
  perform pg_advisory_xact_lock(hashtext('rise.web_signup_gate'));
  if v_net is not null and (
       (select count(*) from private.web_signups w where w.net = v_net and w.at > now() - interval '10 minutes') >= 3
    or (select count(*) from private.web_signups w where w.net = v_net and w.at > now() - interval '1 day') >= 10) then
    raise exception 'Энэ интернэтээс хэт олон бүртгэл илгээгдлээ. Түр хүлээгээд дахин оролдох эсвэл утсаар холбогдоно уу.';
  end if;
  if (select count(*) from private.web_signups w where w.at > now() - interval '1 hour') >= 100 then
    raise exception 'Бүртгэл түр ачаалалтай байна. Хэсэг хүлээгээд дахин оролдох эсвэл утсаар холбогдоно уу.';
  end if;
  insert into private.web_signups (net) values (v_net);
  delete from private.web_signups w where w.at < now() - interval '2 days';
end $$;
revoke execute on function private.web_signup_gate() from public, anon, authenticated;

-- Public website registration form (older page). Validates, then the limits above, then per phone number.
create or replace function public.submit_web_lead(p_name text, p_phone text, p_course text, p_time text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{8}$' then
    raise exception 'Нэр, 8 оронтой утасны дугаараа шалгана уу.';
  end if;
  perform private.web_signup_gate();
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, preferred_time)
  values (left(btrim(p_name), 120), v_phone, left(nullif(btrim(coalesce(p_course, '')), ''), 80), 'web', left(p_time, 40));
  return true;
end $$;

create or replace function public.register_web(p_name text, p_phone text, p_course text, p_manager uuid,
                                                p_branch smallint, p_schedule jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_course text := left(nullif(btrim(coalesce(p_course, '')), ''), 80);
  v_owner uuid;
  v_branch smallint;
  v_days constant text[] := array['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'];
  v_seen int[] := '{}';
  v_plan jsonb := '[]'::jsonb;
  v_text text[] := '{}';
  e jsonb; d int; f text; t text;
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{8}$' then
    raise exception 'Нэр, 8 оронтой утасны дугаараа шалгана уу.';
  end if;
  if v_course is null then raise exception 'Сургалтаа сонгоно уу.'; end if;
  if p_manager is not null then
    select p.id, p.branch_id into v_owner, v_branch from public.profiles p
     where p.id = p_manager and p.active and not p.hidden and p.role in ('manager', 'senior_manager');
    if v_owner is null then raise exception 'Сонгосон менежер олдсонгүй. Жагсаалтаас дахин сонгоно уу.'; end if;
  else
    select b.id into v_branch from public.branches b where b.id = p_branch and b.active;
    if v_branch is null then raise exception 'Суралцах салбараа сонгоно уу.'; end if;
  end if;
  if p_schedule is null or jsonb_typeof(p_schedule) <> 'array' or jsonb_array_length(p_schedule) not between 1 and 7 then
    raise exception 'Суралцах өдрөө сонгоно уу.';
  end if;
  for e in select value from jsonb_array_elements(p_schedule) order by value->>'d' loop
    d := case when e->>'d' ~ '^[0-6]$' then (e->>'d')::int end;
    f := e->>'from'; t := e->>'to';
    if d is null or d = any (v_seen)
       or coalesce(f, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(t, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or t <= f then
      raise exception 'Хуваарийн өдөр, цагаа шалгана уу.';
    end if;
    v_seen := v_seen || d;
    v_plan := v_plan || jsonb_build_array(jsonb_build_object('d', d, 'from', f, 'to', t));
    v_text := v_text || (v_days[d + 1] || ' ' || f || '–' || t);
  end loop;
  perform private.web_signup_gate();
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received today; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, branch_id, owner_id, preferred_time, schedule)
  values (left(btrim(p_name), 120), v_phone, v_course, 'web', v_branch, v_owner, array_to_string(v_text, ', '), v_plan);
  return true;
end $$;
