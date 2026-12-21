-- THE RISE · reminders and morning report by push notification (owner request 2026-12-21, "бүгдийг хий").
--   · A payment that waits for approval, or a leave request, notifies the people who may decide it, at once.
--   · Every day at 10:00 (Ulaanbaatar) one run sends:
--       - the general director a short report: yesterday's income, new contacts and enrolments, who came in today and
--         what still waits for approval;
--       - each branch's leaders (and the general director) on a workday: who has not checked in yet (approved leave
--         excluded);
--       - the deciders again: payments and leave requests that have waited over 24 hours;
--       - each manager: their students with an unpaid balance (every Monday, and any day one is past its due date).
-- The database decides who gets what (public.push_notes); the Edge Function push-send only delivers. Needs
-- 2026-12-19-push-notifications.sql (push_hook, push_claim) and pg_cron. Safe to run again.

create extension if not exists pg_cron with schema pg_catalog;

-- active, visible staff that may decide a payment of branch b (as private.can_approve)
create or replace function private.pay_deciders(b smallint) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}') from public.profiles p
   where p.active and not p.hidden and (p.level = 4 or (p.level >= 2 and b is not null and p.branch_id = b))
$$;
-- who may decide a leave request of `target` (as private.can_review_leave)
create or replace function private.leave_deciders(target uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(me.id), '{}') from public.profiles me join public.profiles t on t.id = target
   where me.active and me.id <> t.id and me.level >= 3 and t.level < me.level
     and (me.level = 4 or t.branch_id = me.branch_id) and t.hidden = me.hidden
$$;
create or replace function private.money(n numeric) returns text language sql immutable set search_path = '' as $$
  select to_char(coalesce(n, 0), 'FM999,999,999,990') || '₮'
$$;
create or replace function private.short_name(n text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(n, ''), '^Салбар\s*\d+\s*·\s*', ''))
$$;
revoke execute on function private.pay_deciders(smallint), private.leave_deciders(uuid) from public, anon, authenticated;

-- The notifications for one event, as [{users, title, body, tag}]. Empty when there is nothing (any more) to say.
-- kind 'pay_lead' / 'pay_class' / 'leave': ref = the row id, only while it still waits and is under 10 minutes old.
-- kind 'daily': ref = today's date in Ulaanbaatar (any other day gives nothing).
create or replace function public.push_notes(p_kind text, p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  workday boolean := extract(isodow from today) < 7
    and to_char(today, 'MM-DD') <> all ('{01-01,03-08,06-01,07-11,07-12,07-13,07-14,07-15,11-26,12-29}');
  out jsonb := '[]';
  l public.leads; p public.student_payments; r public.leave_requests;
  who text; b record; n int; s numeric; txt text; ids uuid[];
begin
  if p_kind = 'pay_lead' then
    select * into l from public.leads where id = p_ref::uuid;
    if not found or l.status <> 'enrolled' or l.pay_approval <> 'pending' or l.updated_at < now() - interval '10 minutes' then return out; end if;
    select private.short_name(display_name) into who from public.profiles where id = coalesce(l.owner_id, l.created_by);
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(l.branch_id), l.owner_id)),
      'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), l.name, private.money(l.amount)), 'tag', 'pay-' || l.id));

  elsif p_kind = 'pay_class' then
    select * into p from public.student_payments where id = p_ref::uuid;
    if not found or p.approval <> 'pending' or p.created_at < now() - interval '10 minutes' then return out; end if;
    select s.name, s.branch_id, private.short_name(pr.display_name) into txt, n, who
      from public.students s left join public.profiles pr on pr.id = p.recorded_by where s.id = p.student_id;
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(n::smallint), p.recorded_by)),
      'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), txt, private.money(p.amount)), 'tag', 'pay-' || p.id));

  elsif p_kind = 'leave' then
    select * into r from public.leave_requests where id = p_ref::uuid;
    if not found or r.status <> 'pending' or r.created_at < now() - interval '10 minutes' then return out; end if;
    select private.short_name(display_name) into who from public.profiles where id = r.user_id;
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(private.leave_deciders(r.user_id)),
      'title', 'Чөлөөний хүсэлт', 'body', left(concat(who, ' · ', to_char(r.start_day, 'MM/DD'),
        case when r.end_day > r.start_day then '–' || to_char(r.end_day, 'MM/DD') end, ' · ', r.reason), 180), 'tag', 'leave-' || r.id));

  elsif p_kind <> 'daily' or p_ref is distinct from to_char(today, 'YYYY-MM-DD') then
    return out;
  end if;

  -- ── 1. the general director's morning report
  with yi as (select coalesce(sum(amount), 0) s from private.income where day = today - 1),
       nl as (select count(*) c from public.leads where (created_at at time zone 'Asia/Ulaanbaatar')::date = today - 1),
       ne as (select count(*) c from public.leads where status = 'enrolled' and (enrolled_at at time zone 'Asia/Ulaanbaatar')::date = today - 1),
       staff as (select pf.id from public.profiles pf left join public.branches br on br.id = pf.branch_id
                 where pf.active and not pf.hidden and pf.level < 4 and coalesce(br.active, true)),
       came as (select count(*) c from public.attendance a join staff on staff.id = a.user_id where a.day = today and a.check_in is not null),
       wp as (select (select count(*) from public.leads where status = 'enrolled' and pay_approval = 'pending')
                   + (select count(*) from public.student_payments where approval = 'pending') c),
       wl as (select count(*) c from public.leave_requests where status = 'pending')
  select concat('Өчигдөр: орлого ', private.money(yi.s), ', ', nl.c, ' шинэ харилцагч, ', ne.c, ' элсэлт. ',
                'Өнөөдөр ирсэн: ', came.c, '/', (select count(*) from staff), '.',
                case when wp.c + wl.c > 0 then concat(' Батлах: ', nullif(concat_ws(', ',
                  case when wp.c > 0 then wp.c || ' төлбөр' end, case when wl.c > 0 then wl.c || ' чөлөө' end), ''), '.') end)
    into txt from yi, nl, ne, came, wp, wl;
  select coalesce(array_agg(id), '{}') into ids from public.profiles where active and not hidden and level = 4;
  out := out || jsonb_build_object('users', to_jsonb(ids), 'title', 'Өглөөний тайлан · ' || to_char(today, 'MM/DD'), 'body', txt, 'tag', 'report-' || today);

  -- ── 2. who has not checked in (workdays only), per branch
  if workday then
    for b in select br.id, br.name from public.branches br where br.active order by br.id loop
      select count(*), string_agg(private.short_name(pf.display_name), ', ' order by pf.level desc, pf.display_name)
        into n, txt
        from public.profiles pf
       where pf.active and not pf.hidden and pf.level < 4 and pf.branch_id = b.id
         and not exists (select 1 from public.attendance a where a.user_id = pf.id and a.day = today and a.check_in is not null)
         and not exists (select 1 from public.leave_requests x where x.user_id = pf.id and x.status = 'approved' and today between x.start_day and x.end_day);
      if n > 0 then
        select coalesce(array_agg(id), '{}') into ids from public.profiles
         where active and not hidden and (level = 4 or (level >= 2 and branch_id = b.id));
        out := out || jsonb_build_object('users', to_jsonb(ids), 'title', b.name || ': ' || n || ' хүн ирээгүй',
          'body', left(txt, 180), 'tag', 'absent-' || b.id || '-' || today);
      end if;
    end loop;
  end if;

  -- ── 3. approvals that have waited over 24 hours, to whoever may decide them
  for b in
    select x.users, count(*) c, sum(x.amount) s from (
      select private.pay_deciders(ld.branch_id) users, ld.amount from public.leads ld
       where ld.status = 'enrolled' and ld.pay_approval = 'pending' and ld.updated_at < now() - interval '24 hours'
      union all
      select private.pay_deciders(st.branch_id), sp.amount from public.student_payments sp join public.students st on st.id = sp.student_id
       where sp.approval = 'pending' and sp.created_at < now() - interval '24 hours') x
    group by x.users
  loop
    out := out || jsonb_build_object('users', to_jsonb(b.users), 'title', 'Батлагдаагүй төлбөр',
      'body', b.c || ' төлбөр (' || private.money(b.s) || ') 24 цагаас удаан хүлээж байна. Харилцагч → Төлбөр батлах.', 'tag', 'pay-wait-' || today || '-' || left(md5(b.users::text), 8));
  end loop;
  for b in
    select private.leave_deciders(x.user_id) users, count(*) c from public.leave_requests x
     where x.status = 'pending' and x.created_at < now() - interval '24 hours' group by 1
  loop
    out := out || jsonb_build_object('users', to_jsonb(b.users), 'title', 'Хариугүй чөлөөний хүсэлт',
      'body', b.c || ' хүсэлт 24 цагаас удаан хүлээж байна. Цаг бүртгэл → Ирсэн хүсэлтүүд.', 'tag', 'leave-wait-' || today || '-' || left(md5(b.users::text), 8));
  end loop;

  -- ── 4. unpaid balances, to the responsible manager (Mondays, or any day one is past due)
  for b in
    select st.manager_id, count(*) c, sum(m.fee - coalesce(pd.s, 0)) s, count(*) filter (where m.due_date <= today) late
      from public.class_members m join public.students st on st.id = m.student_id
      left join lateral (select sum(amount) s from public.student_payments sp
                          where sp.group_id = m.group_id and sp.student_id = m.student_id and sp.approval <> 'rejected') pd on true
     where m.status = 'active' and st.active and st.manager_id is not null and m.fee > coalesce(pd.s, 0)
     group by st.manager_id
  loop
    if extract(isodow from today) = 1 or b.late > 0 then
      out := out || jsonb_build_object('users', to_jsonb(array[b.manager_id]), 'title', 'Төлбөрийн үлдэгдэл',
        'body', b.c || ' сурагч үлдэгдэлтэй, нийт ' || private.money(b.s) ||
          case when b.late > 0 then ' (' || b.late || ' нь хугацаа хэтэрсэн)' else '' end || '. Сурагчид → Үлдэгдэлтэй.',
        'tag', 'balance-' || today || '-' || left(b.manager_id::text, 8));
    end if;
  end loop;
  return out;
end $$;
revoke execute on function public.push_notes(text, text) from public, anon, authenticated;
grant execute on function public.push_notes(text, text) to service_role;

-- ── events → push-send (after commit, never blocks the write)
create or replace function private.push_on_lead_pay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'enrolled' and new.pay_approval = 'pending'
     and (tg_op = 'INSERT' or old.pay_approval is distinct from 'pending' or old.amount is distinct from new.amount) then
    perform private.push_hook('pay_lead', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists leads_pay_push on public.leads;
create trigger leads_pay_push after insert or update on public.leads for each row execute function private.push_on_lead_pay();

create or replace function private.push_on_class_pay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.approval = 'pending' then perform private.push_hook('pay_class', new.id::text); end if;
  return null;
end $$;
drop trigger if exists student_payments_push on public.student_payments;
create trigger student_payments_push after insert on public.student_payments for each row execute function private.push_on_class_pay();

create or replace function private.push_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_hook('leave', new.id::text);
  return null;
end $$;
drop trigger if exists leave_requests_push on public.leave_requests;
create trigger leave_requests_push after insert on public.leave_requests for each row execute function private.push_on_leave();

-- ── every day 10:00 Ulaanbaatar (02:00 UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'rise-morning';
select cron.schedule('rise-morning', '0 2 * * *',
  $$select private.push_hook('daily', to_char((now() at time zone 'Asia/Ulaanbaatar')::date, 'YYYY-MM-DD'))$$);
