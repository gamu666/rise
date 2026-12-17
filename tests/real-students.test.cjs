// Real student figures (owner request 2026-11-28 "бодит тоо холбох", phase 1: the employee's own screens). The six
// sample students, the sample revenue chart, the fixed 78/98/50 goal rings, the sample receipts and the typed-in
// 8/12 and 26/40 enrolment counts are gone: everything comes from the employee's CRM enrolments (leads marked Элссэн).
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const manager = read('manager.js'), crm = read('manager-crm.js') + read('rise-real.js'), recent = read('manager-recent-income.js'), goals = read('manager-goals.js');

// no sample people or figures left in the employee's own screens
for (const name of ['Батбаатар Ананд', 'Наранбаатар Номин', 'Даваадорж Тэмүүлэн', 'Алтангэрэл Саруул', 'Ганболд Билгүүн', 'Отгонбаяр Мишээл'])
  assert.ok(!manager.includes(name), 'sample student removed: ' + name);
assert.ok(!/ДЕ0000000/.test(manager) && !/course:'Дамп',registered:'2026\.10\.05'/.test(manager), 'no invented register numbers or second enrolment');
assert.ok(!/const demo=\[1500000/.test(goals) && !goals.includes('[78,98,50]'), 'no sample revenue chart or fixed goal rings');
assert.ok(!/const preview=Array\.from/.test(recent) && !recent.includes('[250000,180000,350000'), 'no sample receipts');
assert.ok(!/current:8|current:26/.test(manager), 'week and month enrolments are counted, not typed in');

// where the real list comes from: the signed-in employee's own enrolments, cached for the tab, drawn again once
assert.ok(/sessionStorage\.getItem\('rise-real-v1'\)/.test(manager) && /c\.uid===uid/.test(manager), 'manager.js reads the cache only for the signed-in user');
assert.ok(/rows\.filter\(r => r\.owner === me\.id\)/.test(crm) && /from\('leads'\)[^\n]*\.eq\('status', 'enrolled'\)/.test(crm) && /from\('student_payments'\)/.test(crm), 'own people only: leads marked Элссэн and class payments');
assert.ok(/sessionStorage\.getItem\('rise-real-drawn'\) !== me\.id/.test(crm) && /!window\.RISE_REAL_STUDENTS && changed && list\.length/.test(crm), 'one redraw per tab, only when real rows exist');
// sign-in fills the cache before the dashboard opens, so the first open draws real rows without a reload
const staff = read('staff.js'), staffPage = read('staff.html');
assert.ok(/await prepareReal\(p\);location\.replace/.test(staff) && /RISE_REAL\.prepare\(p\)/.test(staff) && /setTimeout\(r,8000\)/.test(staff), 'sign-in loads the rows first, waiting at most 8 s');
assert.ok(staffPage.indexOf('class-store.js') > staffPage.indexOf('rise-sb.js') && staffPage.indexOf('rise-real.js') > staffPage.indexOf('class-store.js') && staffPage.indexOf('rise-real.js') < staffPage.indexOf('staff.js'), 'sign-in page loads the data code');
for (const f of ['manager.html', 'senior-manager.html', 'branch-director.html', 'general-director.html']) { const h = read(f); assert.ok(h.includes('rise-real.js') && h.indexOf('rise-real.js') < h.indexOf('manager-crm.js'), f + ' loads rise-real.js before manager-crm.js'); }
assert.ok(/selected=students\[0\]\?\.id\|\|''/.test(manager), 'an empty list does not stop the page');

// mapping: nothing invented — no end date, group or register number; the one recorded payment is the history
const real = read('rise-real.js'), src = real.slice(real.indexOf('  const ymd ='), real.indexOf('  async function loadRows'));
const { toStudent, enrolments } = new Function(`const ZONE = 'Asia/Ulaanbaatar';\n${src}\nreturn { toStudent, enrolments };`)();
const s = toStudent({ id: '0f8e2c1a-9b7d-4c3e-8a1f-2b3c4d5e6f70', name: 'Бат Болд', phone: '99112233', course: 'Экскаватор оператор', amount: 450000, enrolled_at: '2026-11-27T17:30:00Z' });
assert.equal(s.id, 'CRM-0F8E2C1A9B');
assert.equal(s.registered, '2026.11.28', 'Ulaanbaatar date (UTC+8)');
assert.deepEqual([s.ends, s.group, s.rd, s.total, s.paid], ['', '', '', 450000, 450000]);
assert.deepEqual(s.payments, [{ amount: 450000, recordedAt: '2026-11-27T17:30:00Z' }]);
assert.equal(toStudent({ id: 'x', name: 'Нэр', amount: null, enrolled_at: '2026-11-27T01:00:00Z' }).payments.length, 0, 'no payment without an amount');

// a person in a class counts with the payments recorded there, never also with the amount typed at enrolment
const lead = (id, owner, amount) => ({ id, owner_id: owner, branch_id: 1, name: 'Хүн ' + id, phone: '99000000', course: 'Дамп оператор', amount, enrolled_at: '2026-11-20T02:00:00Z', created_at: '2026-11-19T02:00:00Z' });
const rows = enrolments({ methods: { cash: 'Бэлнээр', other: 'Бусад' }, leads: [lead('a1', 'm1', 500000), lead('b2', 'm1', 300000)],
  registered: [{ id: 's1', lead_id: 'a1', login: 'st1001', name: 'Хүн a1', phone: null, branch_id: 1, manager_id: 'm1', created_at: '2026-12-01T02:00:00Z' }, { id: 's2', lead_id: null, login: 'st1002', name: 'Шууд <b>', phone: null, branch_id: 2, manager_id: 'm2', created_at: '2026-12-02T02:00:00Z' }],
  groups: [{ id: 'g1', name: 'Анги 1', course: 'Экскаватор оператор', ends: '2027-01-15' }], members: [{ group_id: 'g1', student_id: 's1', status: 'active', fee: 1200000, joined_at: '2026-12-01T02:00:00Z' }, { group_id: 'g1', student_id: 's2', status: 'left', fee: 900000, joined_at: '2026-12-02T02:00:00Z' }],
  payments: [{ student_id: 's1', amount: 500000, paid_on: '2026-11-20', method: 'cash', created_at: '2026-12-01T02:00:00Z' }, { student_id: 's1', amount: 200000, paid_on: '2026-12-05', method: 'cash', created_at: '2026-12-05T03:00:00Z' }, { student_id: 's2', amount: 100000, paid_on: '2026-12-02', method: 'zzz', created_at: '2026-12-02T05:00:00Z' }] });
const of = owner => rows.filter(r => r.owner === owner).map(r => r.student), income = owner => of(owner).flatMap(x => x.payments).reduce((n, p) => n + p.amount, 0);
assert.equal(rows.length, 3, 'one row per person, a registered lead is not listed twice');
assert.equal(income('m1'), 1000000, '500,000 + 200,000 from the class and 300,000 from the lead without a class');
assert.equal(income('m2'), 100000, 'a student registered without a lead counts for their manager');
const a1 = of('m1').find(x => x.leadId === 'a1');
assert.deepEqual([a1.total, a1.paid, a1.course, a1.group, a1.ends], [1200000, 700000, 'Экскаватор оператор', 'Анги 1', '2027.01.15'], 'fee, course and end date come from the class');
assert.deepEqual(a1.payments.map(p => [p.recordedAt, p.method]), [['2026-11-20T12:00:00+08:00', 'Бэлнээр'], ['2026-12-05T03:00:00Z', 'Бэлнээр']], 'each payment keeps its own day');
assert.deepEqual([of('m2')[0].total, of('m2')[0].name], [100000, 'Шууд b'], 'nothing more is owed after leaving; no markup in names');

// the home card opens the server form; no registration is kept only in the browser any more
const hub = read('manager-hub.js'), home = read('manager-home-action.js');
assert.ok(/RISE_NEW_LEAD\?\.\(name\)/.test(home) && /if \(key === 'register'\) \{ newLead\(\); return; \}/.test(crm), 'Шинэ бүртгэл үүсгэх opens the Харилцагч form');
assert.ok(!/saveLocal\('rise-added-students'/.test(hub + manager + crm) && !/rise-added-students/.test(manager + hub), 'no browser-only registration');
for (const page of ['manager.html', 'senior-manager.html', 'branch-director.html', 'general-director.html']) assert.ok(!/hub-register|registration-form|data-hub="register"/.test(read(page)), page + ': old form removed');

// screens built on the real list
assert.ok(/const tuition=\(\)=>all\(\)\.flatMap\(s=>\(s\.payments/.test(recent), 'recent income lists the recorded tuition');
assert.ok(/const all=.*RISE_TEAM_ROSTER/.test(recent), 'leaders also see the payments of their team');
assert.ok(/goalOwn=\(\)=>window\.RISE_GOAL_SELF_STUDENTS/.test(goals) && /RISE_MY_TARGETS\?\.revenue\|\|\[1000000,3000000,8000000\]/.test(goals), 'goal chart and rings use own enrolments and the default targets');
assert.ok(/function goalCurrent\(key\)/.test(manager) && /currentInput\.readOnly=true/.test(manager), 'goal dialog edits the target only');
console.log('PASS: own enrolments replace sample students, chart, rings, receipts and typed-in counts; nothing invented; empty list safe');
