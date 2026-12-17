// Leaders' screens use the real staff list (owner request 2026-12-13): no sample colleagues, notices or leaderboard rows,
// two working branches, and names from the public form cannot carry markup into the dashboards.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const files = ['manager-team-demo.js', 'manager-role-workflows.js', 'manager-hub.js', 'manager-team-ranking.js', 'manager-crm.js'];
for (const f of files) for (const name of ['Амарсайхан', 'Мөнхжин', 'Тэнүүн', 'Золбоо', 'Энэрэн', 'Саруул', 'Б. Ананд', 'Д. Тэмүүлэн', 'Н. Номин', 'demo-student', 'demo-senior'])
  assert.ok(!read(f).includes(name), `${f}: sample person removed (${name})`);
assert.ok(!read('manager-hub.js').includes('Өмнөх сарын 3-р байр') && /const announcements=\[\]/.test(read('manager-hub.js')), 'no invented notices or medals');
assert.ok(!/\[1, 2, 3\]\.map/.test(read('manager-crm.js')), 'branch lists come from the server');

// the cached team is used only for the signed-in user
const run = cache => { const ctx = { window: {}, localStorage: { getItem: () => JSON.stringify({ user: { id: 'me' } }) }, sessionStorage: { getItem: () => cache && JSON.stringify(cache) } }; vm.runInNewContext(read('manager-team-demo.js'), ctx); return ctx.window; };
assert.equal(run({ uid: 'me', team: [{ id: 'a' }] }).RISE_TEAM_ROSTER.length, 1);
assert.equal(run({ uid: 'someone', team: [{ id: 'a' }] }).RISE_TEAM_ROSTER.length, 0, 'another account\'s cache is ignored');
assert.equal(run(null).RISE_TEAM_ROSTER.length, 0);

// markup in a registration name does not survive the mapping
const crm = read('manager-crm.js'), src = crm.slice(crm.indexOf('  const ymd ='), crm.indexOf('  async function loadRows'));
const toStudent = new Function(`const ZONE = 'Asia/Ulaanbaatar';\n${src}\nreturn toStudent;`)();
const s = toStudent({ id: 'x', name: '<img src=x onerror="alert(1)">Бат', course: '<b>Дамп</b>', phone: '99112233', enrolled_at: '2026-12-01T01:00:00Z' });
assert.ok(!/[<>"'`&]/.test(s.name + s.course + s.phone + s.initial), 'no markup characters in names');
// a payment waiting for approval adds to no income (owner request 2026-12-17); older rows without the column still count
const paidOf = x => x.payments.reduce((n, p) => n + p.amount, 0);
assert.equal(paidOf(toStudent({ id: 'a', name: 'Бат', amount: 100000, enrolled_at: '2026-12-01T01:00:00Z', pay_approval: 'pending' })), 0);
assert.equal(toStudent({ id: 'a', name: 'Бат', amount: 100000, enrolled_at: '2026-12-01T01:00:00Z', pay_approval: 'pending' }).waiting, 100000);
assert.equal(paidOf(toStudent({ id: 'a', name: 'Бат', amount: 100000, enrolled_at: '2026-12-01T01:00:00Z', pay_approval: 'approved' })), 100000);
assert.equal(paidOf(toStudent({ id: 'a', name: 'Бат', amount: 100000, enrolled_at: '2026-12-01T01:00:00Z' })), 100000);
const st = toStudent(null, { id: 's', login: 'st1', name: 'Сурагч', created_at: '2026-12-01T01:00:00Z', classes: [], payments: [
  { amount: 50000, paid_on: '2026-12-01', method: 'cash', created_at: '2026-12-01T01:00:00Z', approval: 'approved' },
  { amount: 30000, paid_on: '2026-12-02', method: 'cash', created_at: '2026-12-02T01:00:00Z', approval: 'pending' },
  { amount: 20000, paid_on: '2026-12-03', method: 'cash', created_at: '2026-12-03T01:00:00Z', approval: 'rejected' }] });
assert.equal(paidOf(st), 50000, 'only approved class payments count');
assert.equal(st.waiting, 50000);

// server side: branch 3 is closed, registration offers open branches only, the leaderboard is closed to visitors
const sql = read('supabase/migrations/2026-12-13-two-branches.sql'), schema = read('supabase/schema.sql').replace(/\r\n/g, '\n');
assert.ok(/update public\.branches set active = false where id = 3/.test(sql) && /where b\.id = p_branch and b\.active/.test(sql) && /from public\.branches b where b\.active/.test(sql));
assert.ok(/revoke execute on function public\.team_ranking\(date, date\) from public, anon/.test(sql));
// register_web and crm_stats were replaced later (2026-12-17 signup limits, payment approval): compare with the newest text
const limits = read('supabase/migrations/2026-12-17-web-signup-limits.sql').replace(/\r\n/g, '\n');
const approval = read('supabase/migrations/2026-12-17-payment-approval.sql').replace(/\r\n/g, '\n');
for (const [name, text] of [['private.sync_channels', sql], ['public.register_web', limits], ['public.submit_web_lead', limits], ['private.web_signup_gate', limits], ['public.crm_stats', approval],
  ['private.student_payments_before_insert', approval], ['private.leads_pay_approval', approval], ['public.pending_payments', approval], ['public.approve_payment', approval]]) {
  const cut = t => { const a = t.indexOf('create or replace function ' + name); return a < 0 ? '' : t.slice(a, t.indexOf('end $$;', a)); };
  assert.ok(cut(text).length > 200 && cut(text) === cut(schema), name + ' is the same in schema.sql and the migration');
}
{ const view = t => { const a = t.indexOf('create or replace view private.income'); return t.slice(a, t.indexOf(';', a)); };
  assert.ok(view(approval) === view(schema) && /p\.approval = 'approved'/.test(view(schema)) && /l\.pay_approval = 'approved'/.test(view(schema)), 'income counts approved money only'); }
assert.ok(/perform private\.web_signup_gate\(\);/.test(limits) && /'10 minutes'\) >= 3/.test(limits) && /'1 hour'\) >= 100/.test(limits), 'website registrations are limited per address and site-wide');
const income = read('supabase/migrations/2026-12-13-class-income.sql').replace(/\r\n/g, '\n');
const daily = read('supabase/migrations/2026-12-14-daily-work.sql').replace(/\r\n/g, '\n');
for (const name of ['private.leads_before_write', 'public.add_student', 'public.update_student', 'public.student_home', 'public.save_certificate', 'private.staff_file(']) {
  const cut = t => { const a = t.indexOf('create or replace function ' + name); return t.slice(a, t.indexOf('end $$;', a)); };
  assert.ok(cut(daily).length > 200 && cut(daily) === cut(schema), name + ' is the same in schema.sql and the daily work migration');
}
assert.ok(/paid_on > private\.ub_today\(\)/.test(daily) && /Төлсөн огноо/.test(read('manager-crm.js')) && /p_paid_on: f\.paid_on\.value/.test(read('manager-classes.js')), 'the paid day is asked and checked');
assert.ok(/const markRead = cid => RISE\.sb\.rpc\('mark_read'[^;]*\.then\(/.test(read('employee-side-chat.js')), 'read marks are really sent');
for (const name of ['public.team_ranking']) {
  const cut = t => { const a = t.indexOf('create or replace function ' + name); return t.slice(a, t.indexOf('end $$;', a)); };
  assert.ok(cut(income).length > 200 && cut(income) === cut(schema), name + ' is the same in schema.sql and the income migration');
}
// the view was replaced on 2026-12-17 (approved money only): the newest text is the one schema.sql must hold
const approvalSql = read('supabase/migrations/2026-12-17-payment-approval.sql').replace(/\r\n/g, '\n');
const view = approvalSql.slice(approvalSql.indexOf('create or replace view private.income'), approvalSql.indexOf('-- CRM figures for leaders'));
assert.ok(schema.includes(view.trim()) && /not exists \(select 1 from public\.students s where s\.lead_id = l\.id\)/.test(view) && /revoke all on private\.income from public, anon, authenticated/.test(view), 'the server counts each payment once and keeps the view closed');
console.log('PASS: real team only, own-account cache, markup-free names, two branches, protected leaderboard');
