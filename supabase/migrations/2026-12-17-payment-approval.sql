-- 2026-12-17: payments a manager records wait for a leader's approval (owner request).
-- A payment counts as income (Зорилго, Багийн амжилт, Сүүлийн орлого, CRM figures) only once it is approved:
--   · the amount typed when a lead is marked Элссэн (leads.amount, pay_* columns);
--   · a class payment (student_payments, approval columns).
-- Who approves (owner choice 2026-12-17): private.can_approve(branch) — the senior manager and the branch director for
-- their own branch, the general director for every branch. Money a leader records themselves is approved at once. A rejected payment keeps its reason and counts nowhere;
-- the manager corrects the amount or date (back to waiting) or a leader deletes the wrong entry.
-- Everything recorded before this migration stays approved (the new columns start as 'approved' for existing rows).
-- Re-runnable. Run after 2026-12-13-class-income.sql. The same text lives in schema.sql.

-- ───────────── columns
alter table public.student_payments add column if not exists approval text not null default 'approved';
alter table public.student_payments alter column approval set default 'pending';
alter table public.student_payments drop constraint if exists student_payments_approval;
alter table public.student_payments add constraint student_payments_approval check (approval in ('pending', 'approved', 'rejected'));
alter table public.student_payments add column if not exists approved_by uuid references public.profiles (id) on delete set null;
alter table public.student_payments add column if not exists approved_at timestamptz;
alter table public.student_payments add column if not exists reject_reason text check (reject_reason is null or char_length(reject_reason) <= 200);
create index if not exists student_payments_pending_idx on public.student_payments (approval) where approval <> 'approved';

alter table public.leads add column if not exists pay_approval text not null default 'approved';
alter table public.leads alter column pay_approval set default 'pending';
alter table public.leads drop constraint if exists leads_pay_approval;
alter table public.leads add constraint leads_pay_approval check (pay_approval in ('pending', 'approved', 'rejected'));
alter table public.leads add column if not exists pay_approved_by uuid references public.profiles (id) on delete set null;
alter table public.leads add column if not exists pay_approved_at timestamptz;
alter table public.leads add column if not exists pay_reject_reason text check (pay_reject_reason is null or char_length(pay_reject_reason) <= 200);
create index if not exists leads_pay_pending_idx on public.leads (branch_id) where status = 'enrolled' and pay_approval <> 'approved';

-- ───────────── who approves
create or replace function private.can_approve(b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles me where me.id = auth.uid() and me.active
                  and (me.level = 4 or (me.level >= 2 and b is not null and me.branch_id = b)))
$$;
grant execute on function private.can_approve(smallint) to authenticated;

-- ───────────── class payments: a new row waits unless a leader of that branch recorded it, or it is the enrolment amount a
-- leader already approved, carried into the class unchanged (add_student from an Элссэн lead). approve_payment sets
-- 'rise.pay_ok' for its own writes.
create or replace function private.student_payments_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or current_setting('rise.pay_ok', true) = 'on' then return new; end if;  -- SQL editor / trusted caller
  if private.can_approve((select s.branch_id from public.students s where s.id = new.student_id)) then
    new.approval := 'approved'; new.approved_by := auth.uid(); new.approved_at := now();
  elsif exists (select 1 from public.students s join public.leads l on l.id = s.lead_id
                 where s.id = new.student_id and l.pay_approval = 'approved' and l.amount = new.amount)
        and not exists (select 1 from public.student_payments p where p.student_id = new.student_id) then
    -- the first class payment of someone whose enrolment amount a leader already approved, carried over unchanged
    select 'approved', l.pay_approved_by, coalesce(l.pay_approved_at, now()) into new.approval, new.approved_by, new.approved_at
      from public.students s join public.leads l on l.id = s.lead_id where s.id = new.student_id;
  else
    new.approval := 'pending'; new.approved_by := null; new.approved_at := null;
  end if;
  new.reject_reason := null;
  return new;
end $$;
drop trigger if exists student_payments_before_insert on public.student_payments;
create trigger student_payments_before_insert before insert on public.student_payments
  for each row execute function private.student_payments_before_insert();

-- ───────────── enrolment amount on a lead: waits again whenever the amount, the paid day or the status changes, unless a
-- leader of the lead's branch makes the change. Staff cannot set the approval columns themselves.
create or replace function private.leads_pay_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or current_setting('rise.pay_ok', true) = 'on' then return new; end if;
  if new.status <> 'enrolled' then
    new.pay_approval := 'approved'; new.pay_approved_by := null; new.pay_approved_at := null; new.pay_reject_reason := null;
  elsif tg_op = 'INSERT' or old.status is distinct from 'enrolled' or new.amount is distinct from old.amount
        or new.enrolled_at is distinct from old.enrolled_at then
    if private.can_approve(new.branch_id) then
      new.pay_approval := 'approved'; new.pay_approved_by := auth.uid(); new.pay_approved_at := now();
    else
      new.pay_approval := 'pending'; new.pay_approved_by := null; new.pay_approved_at := null;
    end if;
    new.pay_reject_reason := null;
  else
    new.pay_approval := old.pay_approval; new.pay_approved_by := old.pay_approved_by;
    new.pay_approved_at := old.pay_approved_at; new.pay_reject_reason := old.pay_reject_reason;
  end if;
  return new;
end $$;
-- runs after leads_before_write (trigger names fire in alphabetical order), so enrolled_at is already final
drop trigger if exists leads_pay_approval on public.leads;
create trigger leads_pay_approval before insert or update on public.leads
  for each row execute function private.leads_pay_approval();

-- ───────────── income counts approved money only
create or replace view private.income as
  select l.owner_id, l.branch_id, l.amount, (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date as day
    from public.leads l
   where l.status = 'enrolled' and l.amount > 0 and l.pay_approval = 'approved'
     and not exists (select 1 from public.students s where s.lead_id = l.id)
  union all
  select s.manager_id, s.branch_id, p.amount, p.paid_on
    from public.student_payments p join public.students s on s.id = p.student_id
   where p.approval = 'approved';
revoke all on private.income from public, anon, authenticated;

-- CRM figures for leaders (Шинжилгээ / Маркетинг): revenue is approved money only; enrolment counts are unchanged.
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
                     (select count(*) from enrolled e where e.owner_id = p.id) enr,
                     (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled e where e.owner_id = p.id) rev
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

-- ───────────── waiting list for the approver: everything of the branches they approve that is not approved yet
-- (rejected rows stay listed so the decision can be changed). Enrolment amounts of people who already have a class
-- record are left out: their class payments are what counts.
create or replace function public.pending_payments()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lvl smallint := private.me_level();
begin
  if lvl is null or lvl < 2 then raise exception 'Төлбөрийг ахлах менежер, салбарын захирал, ерөнхий захирал батална.'; end if;
  return coalesce((select jsonb_agg(x order by x->>'state', x->>'created_at') from (
    select jsonb_build_object('kind', 'lead', 'id', l.id, 'name', l.name, 'course', l.course, 'amount', l.amount,
             'paid_on', (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date, 'method', null,
             'manager', o.display_name, 'branch', b.name, 'branch_id', l.branch_id, 'created_at', l.updated_at,
             'state', l.pay_approval, 'reason', l.pay_reject_reason) x
      from public.leads l left join public.profiles o on o.id = l.owner_id left join public.branches b on b.id = l.branch_id
     where l.status = 'enrolled' and l.amount > 0 and l.pay_approval <> 'approved' and private.can_approve(l.branch_id)
       and not exists (select 1 from public.students s where s.lead_id = l.id)
    union all
    select jsonb_build_object('kind', 'payment', 'id', p.id, 'name', s.name, 'course', g.name, 'amount', p.amount,
             'paid_on', p.paid_on, 'method', p.method, 'manager', coalesce(o.display_name, r.display_name),
             'branch', b.name, 'branch_id', s.branch_id, 'created_at', p.created_at, 'state', p.approval, 'reason', p.reject_reason)
      from public.student_payments p join public.students s on s.id = p.student_id
      left join public.class_groups g on g.id = p.group_id left join public.profiles o on o.id = s.manager_id
      left join public.profiles r on r.id = p.recorded_by left join public.branches b on b.id = s.branch_id
     where p.approval <> 'approved' and private.can_approve(s.branch_id)
    limit 500) t), '[]'::jsonb);
end $$;

-- Approve (p_ok true) or reject with a reason (p_ok false) one payment. p_kind: 'lead' (enrolment amount) or 'payment'.
create or replace function public.approve_payment(p_kind text, p_id uuid, p_ok boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not coalesce(p_ok, false) and v_reason is null then raise exception 'Татгалзах шалтгаанаа бичнэ үү.'; end if;
  perform set_config('rise.pay_ok', 'on', true);
  if p_kind = 'lead' then
    update public.leads l set pay_approval = case when p_ok then 'approved' else 'rejected' end,
           pay_approved_by = auth.uid(), pay_approved_at = now(), pay_reject_reason = case when p_ok then null else left(v_reason, 200) end
     where l.id = p_id and l.status = 'enrolled' and private.can_approve(l.branch_id);
  elsif p_kind = 'payment' then
    update public.student_payments p set approval = case when p_ok then 'approved' else 'rejected' end,
           approved_by = auth.uid(), approved_at = now(), reject_reason = case when p_ok then null else left(v_reason, 200) end
      from public.students s
     where p.id = p_id and s.id = p.student_id and private.can_approve(s.branch_id);
  end if;
  if not found then
    perform set_config('rise.pay_ok', 'off', true);
    raise exception 'Төлбөр олдсонгүй эсвэл батлах эрхгүй.';
  end if;
  perform set_config('rise.pay_ok', 'off', true);
end $$;

revoke execute on function public.pending_payments(), public.approve_payment(text, uuid, boolean, text) from public, anon;
grant execute on function public.pending_payments(), public.approve_payment(text, uuid, boolean, text) to authenticated;
