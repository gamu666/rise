-- Someone leaves the job (owner request 2026-12-18): the general director marks them «Ажлаас чөлөөлөгдсөн» and hands
-- their open leads, students and class groups to colleagues in one step (offboard_staff). The account is kept closed, not
-- deleted; money they already took stays their income (credited_to). Re-runnable; run after 2026-12-18-chat-delete.sql.
-- Same text in schema.sql.
begin;

alter table public.profiles add column if not exists left_at timestamptz;
alter table public.student_payments add column if not exists credited_to uuid references public.profiles (id) on delete set null;

drop function if exists public.admin_accounts();  -- 2026-12-17/18: two_step, email and left_at columns added
create or replace function public.admin_accounts()
returns table (id uuid, login text, display_name text, role text, level smallint, branch_id smallint, active boolean,
               must_change_password boolean, last_sign_in_at timestamptz, created_at timestamptz, two_step boolean, email text,
               left_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.login, p.display_name, p.role, p.level, p.branch_id, p.active, p.must_change_password,
         u.last_sign_in_at, p.created_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         (select e.email from private.account_emails e where e.user_id = p.id and e.verified_at is not null),
         p.left_at
    from public.profiles p join auth.users u on u.id = p.id
   where private.is_gd() and not p.hidden
   order by p.level desc, p.branch_id nulls first, p.login
$$;

revoke all on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;

create or replace function public.admin_update_account(p_user uuid, p_name text, p_role text, p_branch smallint, p_active boolean)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare r public.profiles;
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал дансыг өөрчилнө.'; end if;
  if p_user = auth.uid() and (p_role <> 'general_director' or not p_active) then
    raise exception 'Өөрийн эрхийг бууруулах, хаах боломжгүй.';
  end if;
  update public.profiles
     set display_name = btrim(p_name), role = p_role,
         branch_id = case when p_role = 'general_director' then null else p_branch end,
         active = p_active,
         left_at = case when p_active then null else left_at end  -- reopening someone who left takes them back
   where id = p_user
  returning * into r;
  if r.id is null then raise exception 'Данс олдсонгүй.'; end if;
  if not p_active then delete from auth.sessions where user_id = p_user; end if;
  return r;
end $$;

-- Whose income an enrolment amount is when that is not the lead's current owner: set only by offboard_staff (someone left
-- the job and their leads went to others, 2026-12-18). Staff can neither set nor change it.
alter table public.leads add column if not exists credited_to uuid references public.profiles (id) on delete set null;
create or replace function private.leads_credit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and coalesce(current_setting('rise.offboard', true), '') <> 'on' then
    new.credited_to := case when tg_op = 'UPDATE' then old.credited_to end;
  end if;
  return new;
end $$;
drop trigger if exists leads_credit_guard on public.leads;
create trigger leads_credit_guard before insert or update on public.leads
  for each row execute function private.leads_credit_guard();

-- Money taken by someone who later left the job stays theirs (credited_to, 2026-12-18).
create or replace view private.income as
  select coalesce(l.credited_to, l.owner_id) as owner_id, l.branch_id, l.amount, (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date as day
    from public.leads l
   where l.status = 'enrolled' and l.amount > 0 and l.pay_approval = 'approved'
     and not exists (select 1 from public.students s where s.lead_id = l.id)
  union all
  select coalesce(p.credited_to, s.manager_id), s.branch_id, p.amount, p.paid_on
    from public.student_payments p join public.students s on s.id = p.student_id
   where p.approval = 'approved';

revoke all on private.income from public, anon, authenticated;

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

-- ───────────────────────────────────────── someone leaves the job (owner request 2026-12-18)
-- The general director marks them «Ажлаас чөлөөлөгдсөн»: the account closes (active = false, left_at set) but is kept, and
-- everything they still handle goes to colleagues the director picked (or split evenly in the browser), all in one step:
--   p_moves = [{"kind": "lead" | "student" | "group", "id": "<uuid>", "to": "<profile uuid>"}, …]
-- Leads and students go to an active manager, senior manager or branch director of the same branch; class groups to an
-- active teacher. Lost leads stay with the person (history). Money they already took stays their income (credited_to),
-- so the new manager's income starts with the next payment. Every lead's owner change is logged in lead_events as usual.
-- Nothing changes unless every open lead, active student and active group is handed over.
create or replace function public.offboard_staff(p_user uuid, p_moves jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
  m jsonb;
  v_kind text; v_id uuid; v_to uuid; v_lead uuid;
  n_leads int := 0; n_students int := 0; n_groups int := 0; v_left int;
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал ажилтныг чөлөөлнө.'; end if;
  if p_user = auth.uid() then raise exception 'Өөрийгөө чөлөөлөх боломжгүй.'; end if;
  select * into t from public.profiles where id = p_user for update;
  if t.id is null then raise exception 'Данс олдсонгүй.'; end if;
  if t.left_at is not null then raise exception 'Энэ ажилтан аль хэдийн чөлөөлөгдсөн.'; end if;
  if jsonb_typeof(coalesce(p_moves, '[]'::jsonb)) <> 'array' then raise exception 'Хуваарилалт буруу байна.'; end if;
  perform set_config('rise.offboard', 'on', true);

  -- income already taken stays with the person who took it
  update public.student_payments p set credited_to = p_user
    from public.students s where s.id = p.student_id and s.manager_id = p_user and p.credited_to is null;
  update public.leads set credited_to = p_user where owner_id = p_user and status = 'enrolled' and credited_to is null;

  for m in select * from jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) loop
    begin
      v_kind := m->>'kind'; v_id := (m->>'id')::uuid; v_to := (m->>'to')::uuid;
    exception when others then raise exception 'Хуваарилалт буруу байна.';
    end;
    if v_to is null or v_to = p_user then raise exception 'Хүлээн авах ажилтнаа сонгоно уу.'; end if;
    if v_kind = 'lead' then
      if not exists (select 1 from public.leads l join public.profiles x on x.id = v_to
                      where l.id = v_id and l.owner_id = p_user and x.active and x.hidden = t.hidden and x.level between 1 and 3
                        and x.branch_id = coalesce(l.branch_id, t.branch_id)) then
        raise exception 'Харилцагчийг өөрийн салбарын идэвхтэй менежерт өгнө.';
      end if;
      update public.leads set owner_id = v_to where id = v_id;
      n_leads := n_leads + 1;
    elsif v_kind = 'student' then
      if not exists (select 1 from public.students s join public.profiles x on x.id = v_to
                      where s.id = v_id and s.manager_id = p_user and x.active and x.hidden = t.hidden and x.level between 1 and 3
                        and x.branch_id = s.branch_id) then
        raise exception 'Сурагчийг өөрийн салбарын идэвхтэй менежерт өгнө.';
      end if;
      -- the lead goes along, so the student and their lead stay with one person
      select lead_id into v_lead from public.students where id = v_id;
      update public.leads set owner_id = v_to where id = v_lead and owner_id = p_user;
      update public.students set manager_id = v_to where id = v_id;
      n_students := n_students + 1;
    elsif v_kind = 'group' then
      if not exists (select 1 from public.class_groups g join public.profiles x on x.id = v_to
                      where g.id = v_id and g.teacher_id = p_user and x.active and x.hidden = t.hidden and x.role = 'teacher') then
        raise exception 'Ангийг идэвхтэй багшид өгнө.';
      end if;
      update public.class_groups set teacher_id = v_to where id = v_id;
      n_groups := n_groups + 1;
    else
      raise exception 'Хуваарилалт буруу байна.';
    end if;
  end loop;

  select (select count(*) from public.leads where owner_id = p_user and status <> 'lost')
       + (select count(*) from public.students where manager_id = p_user and active)
       + (select count(*) from public.class_groups where teacher_id = p_user and active) into v_left;
  if v_left > 0 then raise exception 'Хүлээлгэж өгөөгүй % зүйл үлдлээ. Бүгдийг хуваарилна уу.', v_left; end if;

  update public.profiles set active = false, left_at = now() where id = p_user;
  delete from auth.sessions where user_id = p_user;
  return jsonb_build_object('leads', n_leads, 'students', n_students, 'groups', n_groups);
end $$;
revoke all on function public.offboard_staff(uuid, jsonb) from public, anon;
grant execute on function public.offboard_staff(uuid, jsonb) to authenticated;


commit;
