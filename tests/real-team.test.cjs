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

// server side: branch 3 is closed, registration offers open branches only, the leaderboard is closed to visitors
const sql = read('supabase/migrations/2026-12-13-two-branches.sql'), schema = read('supabase/schema.sql').replace(/\r\n/g, '\n');
assert.ok(/update public\.branches set active = false where id = 3/.test(sql) && /where b\.id = p_branch and b\.active/.test(sql) && /from public\.branches b where b\.active/.test(sql));
assert.ok(/revoke execute on function public\.team_ranking\(date, date\) from public, anon/.test(sql));
for (const name of ['private.sync_channels', 'public.register_web', 'public.crm_stats']) {
  const cut = t => { const a = t.indexOf('create or replace function ' + name); return t.slice(a, t.indexOf('end $$;', a)); };
  assert.ok(cut(sql).length > 200 && cut(sql) === cut(schema), name + ' is the same in schema.sql and the migration');
}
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
const view = income.slice(income.indexOf('create or replace view private.income'), income.indexOf('create or replace function public.team_ranking'));
assert.ok(schema.includes(view.trim()) && /not exists \(select 1 from public\.students s where s\.lead_id = l\.id\)/.test(view) && /revoke all on private\.income from public, anon, authenticated/.test(view), 'the server counts each payment once and keeps the view closed');
console.log('PASS: real team only, own-account cache, markup-free names, two branches, protected leaderboard');
