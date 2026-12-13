-- 2026-12-13 — THE RISE works with two branches, and the leaderboard gets real figures.
-- Branch 3 is closed, not deleted: its rows stay, but registration, chat channels and statistics leave it out.
-- Safe to run twice. Staff names and logins are NOT here (this repository is public).
begin;
alter table public.branches add column if not exists active boolean not null default true;
update public.branches set active = false where id = 3;

create or replace function private.sync_channels() returns void
language plpgsql security definer set search_path = '' as $$
declare b record; cid uuid;
begin
  insert into public.conversations (kind, title, key) values ('all', 'Бүх ажилтан', 'channel:all')
  on conflict (key) do nothing;
  select id into cid from public.conversations where key = 'channel:all';
  insert into public.conversation_members (conversation_id, user_id)
    select cid, p.id from public.profiles p where p.active and not p.hidden
  on conflict do nothing;
  delete from public.conversation_members m using public.profiles p
   where m.conversation_id = cid and p.id = m.user_id and (not p.active or p.hidden);

  delete from public.conversation_members m using public.conversations c, public.branches x
   where c.id = m.conversation_id and c.kind = 'branch' and x.id = c.branch_id and not x.active;
  for b in select id, name from public.branches where active loop
    insert into public.conversations (kind, title, branch_id, key) values ('branch', b.name, b.id, 'channel:branch:' || b.id)
    on conflict (key) do nothing;
    select id into cid from public.conversations where key = 'channel:branch:' || b.id;
    insert into public.conversation_members (conversation_id, user_id)
      select cid, p.id from public.profiles p
       where p.active and not p.hidden and (p.branch_id = b.id or p.level = 4)
    on conflict do nothing;
    delete from public.conversation_members m using public.profiles p
     where m.conversation_id = cid and p.id = m.user_id
       and (not p.active or p.hidden or (p.branch_id is distinct from b.id and p.level <> 4));
  end loop;
end $$;

create or replace function public.web_registration_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.id)
                            from public.branches b where b.active), '[]'::jsonb),
    'managers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'role', p.role, 'branch', p.branch_id)
                                           order by p.branch_id, p.level desc, p.display_name)
                            from public.profiles p
                           where p.active and not p.hidden and p.role in ('manager', 'senior_manager')
                             and p.branch_id is not null and p.display_name !~ '^Салбар [0-9]+ · '), '[]'::jsonb)
  )
$$;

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
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received today; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, branch_id, owner_id, preferred_time, schedule)
  values (left(btrim(p_name), 120), v_phone, v_course, 'web', v_branch, v_owner, array_to_string(v_text, ', '), v_plan);
  return true;
end $$;

create or replace function public.crm_stats(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  b smallint;
  t0 timestamptz := p_from::timestamp at time zone 'Asia/Ulaanbaatar';
  t1 timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Ulaanbaatar';
  result jsonb;
begin
  if lvl is null or lvl < 2 then raise exception 'Статистикийг зөвхөн удирдлага харна.'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  b := case when lvl = 4 then p_branch else private.me_branch() end;

  with scoped as (
         select l.* from public.leads l where b is null or l.branch_id = b),
       created as (select * from scoped where created_at >= t0 and created_at < t1),
       enrolled as (select * from scoped where status = 'enrolled' and enrolled_at >= t0 and enrolled_at < t1),
       people as (
         select p.id, p.display_name, p.role, p.branch_id from public.profiles p
          where p.active and not p.hidden and p.level between 1 and 2 and (b is null or p.branch_id = b))
  select jsonb_build_object(
    'branch', b,
    'from', p_from,
    'to', p_to,
    'totals', jsonb_build_object(
      'leads', (select count(*) from created),
      'enrolled', (select count(*) from enrolled),
      'revenue', (select coalesce(sum(amount), 0) from enrolled),
      'lost', (select count(*) from created where status = 'lost'),
      'open', (select count(*) from created where status in ('new', 'contacted', 'interested')),
      'uncontacted', (select count(*) from scoped where status = 'new'),
      'avg_contact_hours', (select round((avg(extract(epoch from contacted_at - created_at)) / 3600)::numeric, 1)
                              from created where contacted_at is not null)),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (
        select status, count(*) n from created group by status) s), '{}'::jsonb),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'leads', leads, 'enrolled', enr) order by leads desc)
        from (select source, count(*) leads, count(*) filter (where status = 'enrolled') enr from created group by source) s), '[]'::jsonb),
    'by_course', coalesce((select jsonb_agg(jsonb_build_object('course', course, 'leads', leads, 'enrolled', enr, 'revenue', rev) order by leads desc)
        from (select coalesce(course, '—') course, count(*) leads,
                     count(*) filter (where status = 'enrolled') enr,
                     coalesce(sum(amount) filter (where status = 'enrolled'), 0) rev
                from created group by 1) s), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'leads', lc, 'enrolled', ec) order by d)
        from (select g::date d,
                     (select count(*) from created c where (c.created_at at time zone 'Asia/Ulaanbaatar')::date = g::date) lc,
                     (select count(*) from enrolled e where (e.enrolled_at at time zone 'Asia/Ulaanbaatar')::date = g::date) ec
                from generate_series(p_from, p_to, interval '1 day') g) s), '[]'::jsonb),
    'by_person', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', display_name, 'role', role, 'branch', branch_id,
                                                              'leads', leads, 'enrolled', enr, 'revenue', rev)
                                            order by rev desc, enr desc, display_name)
        from (select p.id, p.display_name, p.role, p.branch_id,
                     (select count(*) from created c where c.owner_id = p.id) leads,
                     (select count(*) from enrolled e where e.owner_id = p.id) enr,
                     (select coalesce(sum(amount), 0) from enrolled e where e.owner_id = p.id) rev
                from people p) s), '[]'::jsonb),
    'by_branch', case when b is null then coalesce((select jsonb_agg(jsonb_build_object('branch', id, 'name', name,
                                                              'leads', leads, 'enrolled', enr, 'revenue', rev) order by id)
        from (select br.id, br.name,
                     (select count(*) from created c where c.branch_id = br.id) leads,
                     (select count(*) from enrolled e where e.branch_id = br.id) enr,
                     (select coalesce(sum(amount), 0) from enrolled e where e.branch_id = br.id) rev
                from public.branches br where br.active) s), '[]'::jsonb) end,
    'facebook', jsonb_build_object(
      'connected', exists (select 1 from public.integration_status where key = 'facebook' and ok),
      'status', (select jsonb_build_object('ok', ok, 'message', message, 'updated_at', updated_at)
                   from public.integration_status where key = 'facebook'),
      'followers', (select followers from public.fb_page_daily where followers is not null order by day desc limit 1),
      'new_follows', (select coalesce(sum(new_follows), 0) from public.fb_page_daily where day between p_from and p_to),
      'reach', (select coalesce(sum(reach), 0) from public.fb_page_daily where day between p_from and p_to),
      'engagements', (select coalesce(sum(engagements), 0) from public.fb_page_daily where day between p_from and p_to),
      'page_views', (select coalesce(sum(page_views), 0) from public.fb_page_daily where day between p_from and p_to),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'reach', reach, 'engagements', engagements, 'new_follows', new_follows) order by day)
                          from public.fb_page_daily where day between p_from and p_to), '[]'::jsonb),
      'top_posts', coalesce((select jsonb_agg(row_to_json(t)::jsonb) from (
                     select id, created_at, left(message, 160) message, permalink, reactions, comments, shares
                       from public.fb_posts where created_at >= t0 and created_at < t1
                      order by reactions + comments * 2 + shares * 3 desc limit 5) t), '[]'::jsonb)),
    -- website: one site serves every branch, so these totals are company-wide (counts only, no records)
    'web', jsonb_build_object(
      'pages', coalesce((select jsonb_agg(jsonb_build_object('page', page, 'view', v, 'register', r, 'call', c, 'messenger', m)
                                          order by v desc, page)
          from (select w.page,
                       coalesce(sum(w.n) filter (where w.event = 'view'), 0) v,
                       coalesce(sum(w.n) filter (where w.event = 'register'), 0) r,
                       coalesce(sum(w.n) filter (where w.event = 'call'), 0) c,
                       coalesce(sum(w.n) filter (where w.event = 'messenger'), 0) m
                  from public.web_daily w where w.day between p_from and p_to group by w.page) s), '[]'::jsonb),
      'leads', coalesce((select jsonb_agg(jsonb_build_object('course', course, 'leads', leads, 'enrolled', enr) order by leads desc)
          from (select coalesce(l.course, '—') course, count(*) leads, count(*) filter (where l.status = 'enrolled') enr
                  from public.leads l where l.source = 'web' and l.created_at >= t0 and l.created_at < t1 group by 1) s), '[]'::jsonb))
  ) into result;
  return result;
end $$;

-- Багийн амжилт: names, enrolment income and finished tasks of the managers one may compare with — the own branch, the
-- general director every branch. Only totals leave the function; other people's leads stay unreadable.
create or replace function public.team_ranking(p_from date, p_to date)
returns table (id uuid, name text, level smallint, branch text, me boolean, tasks int, target int, revenue numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  my_branch smallint := private.me_branch();
  my_hidden boolean := private.me_hidden();
begin
  if lvl is null or lvl < 1 then raise exception 'Багийн амжилтыг менежер, удирдлага харна.'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  return query
    select p.id, p.display_name, p.level, b.name, p.id = auth.uid(),
           (select count(*)::int from public.tasks t where t.assignee = p.id and t.status = 'done'
               and coalesce(t.due_date, (t.created_at at time zone 'Asia/Ulaanbaatar')::date) between p_from and p_to),
           (select count(*)::int from public.tasks t where t.assignee = p.id and t.status <> 'cancelled'
               and coalesce(t.due_date, (t.created_at at time zone 'Asia/Ulaanbaatar')::date) between p_from and p_to),
           (select coalesce(sum(l.amount), 0)::numeric from public.leads l where l.owner_id = p.id and l.status = 'enrolled'
               and (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date between p_from and p_to)
      from public.profiles p join public.branches b on b.id = p.branch_id
     where p.active and p.hidden = my_hidden and p.level between 1 and 3 and (lvl = 4 or p.branch_id = my_branch)
     order by 8 desc, p.display_name;
end $$;

revoke execute on function public.team_ranking(date, date) from public, anon;
grant execute on function public.team_ranking(date, date) to authenticated;
select private.sync_channels();
commit;
