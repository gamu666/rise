-- 2026-12-24 (owner request): what the ads cost, the content calendar, and the state «Төлбөр хүлээгдэж буй».
--  • leads.status gets 'paying': the person agreed and the payment is awaited. It stands between Сонирхсон and Элссэн and
--    counts as open.
--  • ad_campaigns: budget, money spent and reach, typed in by a leader. Who came from an ad is not typed: the page counts it
--    from leads (source, course, branch, days). A branch leader works with the ads of their own branch, the general director
--    with every ad; an ad for all branches has no branch.
--  • content_plan: the posts of the week, one plan for the centre, kept by the leaders.
-- Nothing existing changes. Re-runnable, one transaction. The same text lives in schema.sql.
begin;

alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads add constraint leads_status_check check (status in ('new', 'contacted', 'interested', 'paying', 'enrolled', 'lost'));

create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  channel text not null default 'meta' check (channel in ('meta', 'facebook', 'instagram', 'other')),
  course text check (course is null or char_length(course) <= 120),
  branch_id smallint references public.branches (id),
  starts date not null,
  ends date not null,
  budget numeric(12, 0) not null default 0 check (budget >= 0),
  spent numeric(12, 0) not null default 0 check (spent >= 0),
  reach integer check (reach is null or reach >= 0),
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_campaigns_days check (ends >= starts)
);
create index if not exists ad_campaigns_days_idx on public.ad_campaigns (starts, ends);

create table if not exists public.content_plan (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  at time,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  format text not null default 'reels' check (format in ('reels', 'post', 'story', 'live')),
  channel text not null default 'meta' check (channel in ('meta', 'facebook', 'instagram', 'tiktok')),
  course text check (course is null or char_length(course) <= 120),
  status text not null default 'planned' check (status in ('planned', 'ready', 'published')),
  owner_id uuid references public.profiles (id) on delete set null,
  link text check (link is null or (link ~ '^https?://' and char_length(link) <= 500)),
  note text check (note is null or char_length(note) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_plan_day_idx on public.content_plan (day);

create or replace function private.marketing_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now();
  else new.created_by := old.created_by; new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists ad_campaigns_before_write on public.ad_campaigns;
create trigger ad_campaigns_before_write before insert or update on public.ad_campaigns
  for each row execute function private.marketing_before_write();
drop trigger if exists content_plan_before_write on public.content_plan;
create trigger content_plan_before_write before insert or update on public.content_plan
  for each row execute function private.marketing_before_write();

alter table public.ad_campaigns enable row level security;
alter table public.content_plan enable row level security;
revoke all on public.ad_campaigns, public.content_plan from anon;
grant select, insert, update, delete on public.ad_campaigns, public.content_plan to authenticated;

drop policy if exists ad_campaigns_leaders on public.ad_campaigns;
create policy ad_campaigns_leaders on public.ad_campaigns for all to authenticated
  using (private.can_see_branch(branch_id)) with check (private.can_see_branch(branch_id));
drop policy if exists content_plan_leaders on public.content_plan;
create policy content_plan_leaders on public.content_plan for all to authenticated
  using ((select private.me_level()) >= 2) with check ((select private.me_level()) >= 2);

-- the same figures as before; «open» also counts the new state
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
      'revenue', (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled),
      'lost', (select count(*) from created where status = 'lost'),
      'open', (select count(*) from created where status in ('new', 'contacted', 'interested', 'paying')),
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
                     coalesce(sum(amount) filter (where status = 'enrolled' and pay_approval = 'approved'), 0) rev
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
                     (select count(*) from enrolled e where coalesce(e.credited_to, e.owner_id) = p.id) enr,
                     (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled e
                       where coalesce(e.credited_to, e.owner_id) = p.id) rev
                from people p) s), '[]'::jsonb),
    'by_branch', case when b is null then coalesce((select jsonb_agg(jsonb_build_object('branch', id, 'name', name,
                                                              'leads', leads, 'enrolled', enr, 'revenue', rev) order by id)
        from (select br.id, br.name,
                     (select count(*) from created c where c.branch_id = br.id) leads,
                     (select count(*) from enrolled e where e.branch_id = br.id) enr,
                     (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled e where e.branch_id = br.id) rev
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

commit;
notify pgrst, 'reload schema';
