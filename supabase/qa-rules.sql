-- THE RISE · permission tests. Runs as simulated signed-in users inside one transaction and ROLLS BACK:
-- nothing is kept: the script always ends with an error that carries the report, which aborts the transaction.
create temp table qa (n serial, check_name text, ok boolean, info text);
grant all on qa to authenticated, anon; grant usage on sequence qa_n_seq to authenticated, anon;

create or replace function public.qa_act(login_name text) returns void language plpgsql as $$
declare uid uuid := (select id from public.profiles where login = login_name);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function public.qa_uid(login_name text) returns uuid language sql as $$ select id from public.profiles where login = login_name $$;
grant execute on function public.qa_act(text), public.qa_uid(text) to authenticated, anon;

do $$
declare t uuid; c uuid; u uuid; n int; n0 int; j jsonb; m1 uuid := public.qa_uid('s1.menejer1'); b1 uuid := public.qa_uid('s1.bagsh1');
  a1 uuid := public.qa_uid('s1.ahlah'); a2 uuid := public.qa_uid('s2.ahlah'); z uuid := public.qa_uid('zahiral'); m21 uuid := public.qa_uid('s2.menejer1');
  m12 uuid := public.qa_uid('s1.menejer2'); ub date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  d1 uuid := public.qa_uid('s1.zahiral'); lr uuid; lr2 uuid; lr3 uuid;
begin
  -- senior manager → own-branch manager: allowed, and the task appears in their direct chat
  perform public.qa_act('s1.ahlah');
  insert into public.tasks (title, assignee, due_date) values ('QA: тайлан бэлдэх', m1, current_date + 1) returning id into t;
  insert into qa (check_name, ok) values ('ahlah → own manager task', t is not null);
  select count(*) into n from public.messages where task_id = t and kind = 'task';
  insert into qa (check_name, ok, info) values ('task card posted to DM', n = 1, n::text);

  -- manager cannot assign to a teacher; senior manager of branch 2 cannot assign into branch 1
  perform public.qa_act('s1.menejer1');
  begin insert into public.tasks (title, assignee) values ('QA bad', b1); insert into qa values (default, 'manager → teacher blocked', false, 'inserted');
  exception when others then insert into qa values (default, 'manager → teacher blocked', true, sqlerrm); end;
  perform public.qa_act('s2.ahlah');
  begin insert into public.tasks (title, assignee) values ('QA bad', m1); insert into qa values (default, 'other-branch assign blocked', false, 'inserted');
  exception when others then insert into qa values (default, 'other-branch assign blocked', true, sqlerrm); end;
  select count(*) into n from public.tasks where id = t;
  insert into qa values (default, 'other branch cannot see task', n = 0, n::text);

  -- assignee sees it, cannot edit the title, can complete it; completion posts a system message
  perform public.qa_act('s1.menejer1');
  select count(*) into n from public.tasks where id = t;
  insert into qa values (default, 'assignee sees task', n = 1, n::text);
  begin update public.tasks set title = 'hacked' where id = t; insert into qa values (default, 'assignee title edit blocked', false, 'updated');
  exception when others then insert into qa values (default, 'assignee title edit blocked', true, sqlerrm); end;
  update public.tasks set status = 'done' where id = t;
  select count(*) into n from public.messages where task_id = t and kind = 'system';
  insert into qa values (default, 'done → system message', n = 1, n::text);

  -- branch director and general director oversee; a teacher does not
  perform public.qa_act('s1.zahiral'); select count(*) into n from public.tasks where id = t;
  insert into qa values (default, 'branch director oversees', n = 1, n::text);
  perform public.qa_act('zahiral'); select count(*) into n from public.tasks where id = t;
  insert into qa values (default, 'general director oversees', n = 1, n::text);
  perform public.qa_act('s1.bagsh1'); select count(*) into n from public.tasks where id = t;
  insert into qa values (default, 'teacher cannot see others task', n = 0, n::text);

  -- general director → branch 2 manager allowed
  perform public.qa_act('zahiral');
  begin insert into public.tasks (title, assignee) values ('QA: GD task', m21); insert into qa values (default, 'GD → any branch', true, null);
  exception when others then insert into qa values (default, 'GD → any branch', false, sqlerrm); end;

  -- chat: direct message, outsiders cannot read, channels have the right members
  perform public.qa_act('s1.menejer1');
  c := public.start_direct(b1);
  insert into public.messages (conversation_id, body) values (c, 'QA сайн уу');
  perform public.qa_act('s1.bagsh1');
  select coalesce(sum(unread), 0) into n from public.my_conversations() where id = c;
  insert into qa values (default, 'recipient unread = 1', n = 1, n::text);
  perform public.mark_read(c);
  select coalesce(sum(unread), 0) into n from public.my_conversations() where id = c;
  insert into qa values (default, 'mark_read clears', n = 0, n::text);
  perform public.qa_act('s2.menejer1'); select count(*) into n from public.messages where conversation_id = c;
  insert into qa values (default, 'outsider cannot read DM', n = 0, n::text);
  begin insert into public.messages (conversation_id, body) values (c, 'intrude'); insert into qa values (default, 'outsider cannot post', false, 'inserted');
  exception when others then insert into qa values (default, 'outsider cannot post', true, sqlerrm); end;
  begin insert into public.messages (conversation_id, body, kind) values (c, 'fake', 'system'); insert into qa values (default, 'fake system msg blocked', false, 'inserted');
  exception when others then insert into qa values (default, 'fake system msg blocked', true, sqlerrm); end;
  reset role;
  select count(*) into n from public.conversation_members m join public.conversations v on v.id = m.conversation_id where v.key = 'channel:all';
  insert into qa values (default, 'all-staff channel = 35', n = 35, n::text);
  select count(*) into n from public.conversation_members m join public.conversations v on v.id = m.conversation_id where v.key = 'channel:branch:2';
  insert into qa values (default, 'branch 2 channel = 11 + GD', n = 12, n::text);

  -- CRM: manager lead gets owner + branch; other branch cannot see; stats for leaders only
  perform public.qa_act('s1.menejer1');
  insert into public.leads (name, phone, course, source) values ('QA Харилцагч', '99112233', 'Маникюр', 'facebook') returning id into t;
  select count(*) into n from public.leads where id = t and owner_id = m1 and branch_id = 1;
  insert into qa values (default, 'lead owner/branch defaulted', n = 1, n::text);
  update public.leads set status = 'enrolled', amount = 250000 where id = t;
  begin perform public.crm_stats(current_date - 7, current_date, null); insert into qa values (default, 'manager stats blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'manager stats blocked', true, sqlerrm); end;

  -- CRM history: every note is kept with its author, the lead shows the latest one, status changes are logged,
  -- people cannot write status entries themselves, and nothing in the history can be edited or deleted
  insert into public.lead_events (lead_id, kind, body) values (t, 'note', '  QA: эхний тэмдэглэл ');
  insert into public.lead_events (lead_id, kind, body, author_id) values (t, 'note', 'QA: хоёр дахь тэмдэглэл', z) returning author_id into u;
  insert into qa values (default, 'note author is the signed-in person', u = m1, u::text);
  select count(*) into n from public.lead_events where lead_id = t and kind = 'note' and author_id = m1;
  insert into qa values (default, 'both notes kept', n = 2, n::text);
  select count(*) into n from public.lead_events where lead_id = t and body = 'QA: эхний тэмдэглэл';
  insert into qa values (default, 'note text trimmed', n = 1, n::text);
  select count(*) into n from public.leads where id = t and note = 'QA: хоёр дахь тэмдэглэл';
  insert into qa values (default, 'lead shows the latest note', n = 1, n::text);
  select count(*) into n from public.lead_events where lead_id = t and kind = 'status' and from_value = 'new' and to_value = 'enrolled' and author_id = m1;
  insert into qa values (default, 'status change logged with author', n = 1, n::text);
  begin insert into public.lead_events (lead_id, kind, from_value, to_value) values (t, 'status', 'new', 'lost'); insert into qa values (default, 'fake status entry blocked', false, 'inserted');
  exception when others then insert into qa values (default, 'fake status entry blocked', true, sqlerrm); end;
  begin update public.lead_events set body = 'edited' where lead_id = t; get diagnostics n = row_count; insert into qa values (default, 'history cannot be edited', n = 0, n::text);
  exception when others then insert into qa values (default, 'history cannot be edited', true, sqlerrm); end;
  begin delete from public.lead_events where lead_id = t; get diagnostics n = row_count; insert into qa values (default, 'history cannot be deleted', n = 0, n::text);
  exception when others then insert into qa values (default, 'history cannot be deleted', true, sqlerrm); end;

  perform public.qa_act('s2.ahlah'); select count(*) into n from public.leads where id = t;
  insert into qa values (default, 'other branch cannot see lead', n = 0, n::text);
  select count(*) into n from public.lead_events where lead_id = t;
  insert into qa values (default, 'other branch cannot see history', n = 0, n::text);
  begin insert into public.lead_events (lead_id, kind, body) values (t, 'note', 'QA intrude'); insert into qa values (default, 'other branch cannot add a note', false, 'inserted');
  exception when others then insert into qa values (default, 'other branch cannot add a note', true, sqlerrm); end;
  j := public.crm_stats(current_date - 7, current_date, 1::smallint);
  insert into qa values (default, 'branch-2 senior sees only branch 2', (j->>'branch')::int = 2 and (j->'totals'->>'enrolled')::int = 0, j->>'branch');
  perform public.qa_act('zahiral'); j := public.crm_stats(current_date - 7, current_date, null);
  -- the manager's enrolment amount waits for approval: counted as enrolled, not yet as revenue (2026-12-17)
  insert into qa values (default, 'GD stats: unapproved amount not revenue', (j->'totals'->>'enrolled')::int = 1 and (j->'totals'->>'revenue')::int = 0, j->'totals'::text);
  perform public.approve_payment('lead', t, true);
  j := public.crm_stats(current_date - 7, current_date, null);
  insert into qa values (default, 'GD stats include enrolment', (j->'totals'->>'enrolled')::int = 1 and (j->'totals'->>'revenue')::int = 250000, j->'totals'::text);
  insert into qa values (default, 'GD stats by_branch present', jsonb_array_length(j->'by_branch') = 3, null);

  -- reassignment by the branch's senior manager is logged as an owner change
  perform public.qa_act('s1.ahlah');
  update public.leads set owner_id = m12 where id = t;
  select count(*) into n from public.lead_events where lead_id = t and kind = 'owner' and from_value = m1::text and to_value = m12::text and author_id = a1;
  insert into qa values (default, 'owner change logged', n = 1, n::text);

  -- accounts: only the general director
  perform public.qa_act('s1.zahiral');
  begin perform * from public.admin_accounts(); select count(*) into n from public.admin_accounts(); insert into qa values (default, 'non-GD admin list empty', n = 0, n::text);
  exception when others then insert into qa values (default, 'non-GD admin list empty', true, sqlerrm); end;
  begin perform public.admin_reset_password(m1); insert into qa values (default, 'non-GD reset blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'non-GD reset blocked', true, sqlerrm); end;
  perform public.qa_act('zahiral'); select count(*) into n from public.admin_accounts();
  insert into qa values (default, 'GD lists 35 accounts', n = 35, n::text);
  begin perform public.admin_reset_password(m1); insert into qa values (default, 'GD can reset password', true, null);
  exception when others then insert into qa values (default, 'GD can reset password', false, sqlerrm); end;
  reset role;

  -- public web form (anon)
  perform set_config('role', 'anon', true);
  begin perform public.submit_web_lead('QA Вэб', '88001122', 'Дамп оператор', 'Орой'); insert into qa values (default, 'anon web lead accepted', true, null);
  exception when others then insert into qa values (default, 'anon web lead accepted', false, sqlerrm); end;
  begin perform 1 from public.leads limit 1; insert into qa values (default, 'anon cannot read leads', false, 'read');
  exception when others then insert into qa values (default, 'anon cannot read leads', true, sqlerrm); end;
  reset role;

  -- registration without a request step (anon): the list shows only branches and managers by name; the chosen
  -- manager gets the lead directly, a branch choice leaves it unassigned in that branch; reversed hours and a
  -- non-manager owner are refused
  perform set_config('role', 'anon', true);
  j := public.web_registration_options();
  insert into qa values (default, 'anon registration list: branches + named managers only',
    jsonb_array_length(j->'branches') = 3
    and not exists (select 1 from jsonb_array_elements(j->'managers') x
                     where x->>'role' not in ('manager', 'senior_manager') or x ? 'login' or x ? 'phone'
                        or x->>'name' ~ '^Салбар [0-9]+ · '),
    jsonb_array_length(j->'managers')::text);
  begin perform public.register_web('QA Бүртгэл', '88002233', 'Маникюр', m1, null,
                                    '[{"d":2,"from":"18:00","to":"20:30"},{"d":0,"from":"10:00","to":"12:00"}]');
    insert into qa values (default, 'anon registration with own manager', true, null);
  exception when others then insert into qa values (default, 'anon registration with own manager', false, sqlerrm); end;
  begin perform public.register_web('QA Салбар', '88002244', 'Сормуус', null, 2::smallint, '[{"d":5,"from":"11:00","to":"13:00"}]');
    insert into qa values (default, 'anon registration with a branch', true, null);
  exception when others then insert into qa values (default, 'anon registration with a branch', false, sqlerrm); end;
  begin perform public.register_web('QA Буруу', '88002255', 'Маникюр', null, 1::smallint, '[{"d":0,"from":"12:00","to":"10:00"}]');
    insert into qa values (default, 'reversed hours refused', false, 'accepted');
  exception when others then insert into qa values (default, 'reversed hours refused', true, sqlerrm); end;
  begin perform public.register_web('QA Буруу', '88002266', 'Маникюр', b1, null, '[{"d":0,"from":"10:00","to":"12:00"}]');
    insert into qa values (default, 'teacher as owner refused', false, 'accepted');
  exception when others then insert into qa values (default, 'teacher as owner refused', true, sqlerrm); end;
  reset role;
  select count(*) into n from public.leads where phone = '88002233' and owner_id = m1 and branch_id = 1 and source = 'web'
    and preferred_time = 'Да 10:00–12:00, Лх 18:00–20:30' and jsonb_array_length(schedule) = 2;
  insert into qa values (default, 'registration lands with the chosen manager', n = 1, n::text);
  select count(*) into n from public.leads where phone = '88002244' and owner_id is null and branch_id = 2;
  insert into qa values (default, 'branch registration unassigned in that branch', n = 1, n::text);
  perform public.qa_act('s1.menejer1'); select count(*) into n from public.leads where phone = '88002233';
  insert into qa values (default, 'chosen manager sees the registration', n = 1, n::text);
  reset role;

  -- website counters: anonymous +1 per call, junk ignored without an error, unreadable from the public key,
  -- and the general director's statistics carry them together with web requests by course
  select coalesce(sum(w.n), 0) into n0 from public.web_daily w where w.day = ub and w.page = 'damp' and w.event = 'view';
  perform set_config('role', 'anon', true);
  perform public.track_web('view', 'damp'); perform public.track_web('view', 'damp'); perform public.track_web('register', 'damp');
  begin perform public.track_web('hack', 'damp'); perform public.track_web('view', 'Bad Page!'); perform public.track_web(null, null);
    insert into qa values (default, 'junk web events ignored', true, null);
  exception when others then insert into qa values (default, 'junk web events ignored', false, sqlerrm); end;
  begin perform 1 from public.web_daily limit 1; insert into qa values (default, 'anon cannot read web counters', false, 'read');
  exception when others then insert into qa values (default, 'anon cannot read web counters', true, sqlerrm); end;
  begin perform 1 from public.lead_events limit 1; insert into qa values (default, 'anon cannot read history', false, 'read');
  exception when others then insert into qa values (default, 'anon cannot read history', true, sqlerrm); end;
  reset role;
  select coalesce(sum(w.n), 0) into n from public.web_daily w where w.day = ub and w.page = 'damp' and w.event = 'view';
  insert into qa values (default, 'two page views counted', n = n0 + 2, n0 || ' -> ' || n);
  perform public.qa_act('zahiral'); j := public.crm_stats(ub, ub, null);
  insert into qa values (default, 'GD stats include website',
    exists (select 1 from jsonb_array_elements(j->'web'->'pages') x where x->>'page' = 'damp' and (x->>'view')::int >= 2 and (x->>'register')::int >= 1)
    and exists (select 1 from jsonb_array_elements(j->'web'->'leads') x where x->>'course' = 'Дамп оператор' and (x->>'leads')::int >= 1),
    left((j->'web')::text, 90));
  perform public.qa_act('s1.menejer1');
  begin perform public.crm_stats(ub, ub, null); insert into qa values (default, 'manager cannot read website stats', false, 'allowed');
  exception when others then insert into qa values (default, 'manager cannot read website stats', true, sqlerrm); end;
  reset role;

  -- attendance: people punch with the server clock, see their own day, leaders see their branch, the general
  -- director sees everyone but cannot punch; nobody writes the table directly
  perform public.qa_act('s1.menejer1');
  perform public.punch('in'); perform public.punch('in');
  select count(*) into n from public.attendance where user_id = m1 and day = ub and check_in is not null and branch_id = 1;
  insert into qa values (default, 'manager punch in (twice = one row)', n = 1, n::text);
  perform public.punch('out');
  select count(*) into n from public.attendance where user_id = m1 and day = ub and check_out >= check_in;
  insert into qa values (default, 'manager punch out', n = 1, n::text);
  begin update public.attendance set check_in = now() - interval '5 hours' where user_id = m1; insert into qa values (default, 'attendance not editable', false, 'updated');
  exception when others then insert into qa values (default, 'attendance not editable', true, sqlerrm); end;
  perform public.qa_act('s1.menejer2');
  begin perform public.punch('out'); insert into qa values (default, 'out before in blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'out before in blocked', true, sqlerrm); end;
  select count(*) into n from public.attendance where user_id = m1;
  insert into qa values (default, 'colleague cannot see attendance', n = 0, n::text);
  perform public.qa_act('s2.ahlah'); select count(*) into n from public.attendance where user_id = m1;
  insert into qa values (default, 'other branch cannot see attendance', n = 0, n::text);
  perform public.qa_act('s1.ahlah'); select count(*) into n from public.attendance where user_id = m1;
  insert into qa values (default, 'branch senior sees attendance', n = 1, n::text);
  perform public.qa_act('zahiral'); select count(*) into n from public.attendance where user_id = m1;
  insert into qa values (default, 'GD sees attendance', n = 1, n::text);
  begin perform public.punch('in'); insert into qa values (default, 'GD cannot punch', false, 'allowed');
  exception when others then insert into qa values (default, 'GD cannot punch', true, sqlerrm); end;
  reset role;

  -- leave requests: people ask through request_leave and see their own; the branch director decides the lower ranks
  -- of their branch, the general director everyone below them; a rejection needs a reason; nobody writes the table
  -- directly. Dates are ~300 days ahead so real requests never collide with these.
  perform public.qa_act('s1.menejer1');
  lr := (public.request_leave(ub + 301, ub + 302, '  QA: гэр бүлийн ажил  ')).id;
  select count(*) into n from public.leave_requests where id = lr and user_id = m1 and status = 'pending' and reason = 'QA: гэр бүлийн ажил';
  insert into qa values (default, 'manager leave request stored (trimmed)', n = 1, n::text);
  begin perform public.request_leave(ub + 302, ub + 303, 'QA давхар'); insert into qa values (default, 'overlapping leave blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'overlapping leave blocked', true, sqlerrm); end;
  begin perform public.request_leave(ub - 1, ub - 1, 'QA өнгөрсөн'); insert into qa values (default, 'past leave blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'past leave blocked', true, sqlerrm); end;
  begin perform public.request_leave(ub + 305, ub + 305, '   '); insert into qa values (default, 'leave needs a reason', false, 'allowed');
  exception when others then insert into qa values (default, 'leave needs a reason', true, sqlerrm); end;
  begin perform public.decide_leave(lr, 'approved', null); insert into qa values (default, 'manager cannot decide leave', false, 'allowed');
  exception when others then insert into qa values (default, 'manager cannot decide leave', true, sqlerrm); end;
  begin update public.leave_requests set status = 'approved' where id = lr; insert into qa values (default, 'leave not editable', false, 'updated');
  exception when others then insert into qa values (default, 'leave not editable', true, sqlerrm); end;
  begin insert into public.leave_requests (user_id, start_day, end_day, reason) values (m1, ub + 309, ub + 309, 'QA шууд'); insert into qa values (default, 'leave not insertable', false, 'inserted');
  exception when others then insert into qa values (default, 'leave not insertable', true, sqlerrm); end;
  perform public.qa_act('s1.menejer2'); select count(*) into n from public.leave_requests where id = lr;
  insert into qa values (default, 'colleague cannot see leave', n = 0, n::text);
  perform public.qa_act('s1.ahlah'); select count(*) into n from public.leave_requests where id = lr;
  insert into qa values (default, 'senior manager does not review leave', n = 0, n::text);
  begin perform public.decide_leave(lr, 'approved', null); insert into qa values (default, 'senior manager decide blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'senior manager decide blocked', true, sqlerrm); end;
  perform public.qa_act('s1.zahiral'); select count(*) into n from public.leave_requests where id = lr;
  insert into qa values (default, 'branch director sees own-branch leave', n = 1, n::text);
  begin perform public.decide_leave(lr, 'rejected', '  '); insert into qa values (default, 'rejection needs a reason', false, 'allowed');
  exception when others then insert into qa values (default, 'rejection needs a reason', true, sqlerrm); end;
  perform public.decide_leave(lr, 'approved', 'QA: зөвшөөрөв');
  begin perform public.decide_leave(lr, 'rejected', 'QA дахин'); insert into qa values (default, 'decision is final', false, 'allowed');
  exception when others then insert into qa values (default, 'decision is final', true, sqlerrm); end;
  lr3 := (public.request_leave(ub + 304, ub + 304, 'QA: захирлын чөлөө')).id;
  begin perform public.decide_leave(lr3, 'approved', null); insert into qa values (default, 'own leave cannot be decided', false, 'allowed');
  exception when others then insert into qa values (default, 'own leave cannot be decided', true, sqlerrm); end;
  perform public.qa_act('s1.menejer1');
  select count(*) into n from public.leave_requests where id = lr and status = 'approved' and decided_by = d1 and note = 'QA: зөвшөөрөв' and decided_at is not null;
  insert into qa values (default, 'requester sees the decision', n = 1, n::text);
  perform public.qa_act('s2.menejer1'); lr2 := (public.request_leave(ub + 303, ub + 303, 'QA: эмнэлэг')).id;
  perform public.qa_act('s1.zahiral'); select count(*) into n from public.leave_requests where id = lr2;
  insert into qa values (default, 'other-branch leave hidden from branch director', n = 0, n::text);
  begin perform public.decide_leave(lr2, 'approved', null); insert into qa values (default, 'other-branch decide blocked', false, 'allowed');
  exception when others then insert into qa values (default, 'other-branch decide blocked', true, sqlerrm); end;
  perform public.qa_act('zahiral'); select count(*) into n from public.leave_requests where id in (lr, lr2, lr3);
  insert into qa values (default, 'GD sees every leave request', n = 3, n::text);
  perform public.decide_leave(lr2, 'rejected', 'QA: ажлын ачаалал'); perform public.decide_leave(lr3, 'approved', null);
  select count(*) into n from public.leave_requests where decided_by = z
    and ((id = lr2 and status = 'rejected' and note = 'QA: ажлын ачаалал') or (id = lr3 and status = 'approved' and note is null));
  insert into qa values (default, 'GD decides other branch and branch director', n = 2, n::text);
  begin perform public.request_leave(ub + 305, ub + 305, 'QA GD'); insert into qa values (default, 'GD cannot request leave', false, 'allowed');
  exception when others then insert into qa values (default, 'GD cannot request leave', true, sqlerrm); end;
  perform public.qa_act('s1.bagsh1'); lr := (public.request_leave(ub + 306, ub + 306, 'QA: багшийн чөлөө')).id;
  perform public.qa_act('s1.zahiral'); perform public.decide_leave(lr, 'approved', null);
  select count(*) into n from public.leave_requests where id = lr and status = 'approved' and decided_by = d1;
  insert into qa values (default, 'branch director decides teacher leave', n = 1, n::text);
  reset role;
  perform set_config('role', 'anon', true);
  begin perform 1 from public.leave_requests limit 1; insert into qa values (default, 'anon cannot read leave', false, 'read');
  exception when others then insert into qa values (default, 'anon cannot read leave', true, sqlerrm); end;
  begin perform public.request_leave(ub + 307, ub + 307, 'QA anon'); insert into qa values (default, 'anon cannot request leave', false, 'allowed');
  exception when others then insert into qa values (default, 'anon cannot request leave', true, sqlerrm); end;
  reset role;

  -- sign-in records are well-formed (NULL token columns break GoTrue sign-in)
  select count(*) into n from auth.users where email like '%@therise.invalid'
    and confirmation_token = '' and recovery_token = '' and email_change = '' and email_change_token_new = '' and email_confirmed_at is not null;
  insert into qa values (default, 'auth rows well-formed (35)', n = 35, n::text);
  select count(*) into n from auth.identities i join auth.users u on u.id = i.user_id where u.email like '%@therise.invalid' and i.provider = 'email';
  insert into qa values (default, 'identities present (35)', n = 35, n::text);
end $$;

do $$ begin raise exception E'QA REPORT (rolled back)\n%', (select string_agg(case when ok then 'PASS ' else 'FAIL ' end || check_name || coalesce(' : ' || left(info, 90), ''), E'\n' order by n) from qa); end $$;
