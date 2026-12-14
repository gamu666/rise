// Server-backed tasks (owner request 2026-12-06): with a session the planner keeps its tasks in the Supabase `tasks`
// table. An in-memory stand-in for supabase-js plays the server; it applies the same assignment rule as the database.
const assert = require('node:assert/strict');
const path = require('node:path');

const store = {};
const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const listeners = {};
const toasts = [];
const people = [
  { id: 'u-gd', display_name: 'Ерөнхий захирал', level: 4, branch_id: null, hidden: false, active: true },
  { id: 'u-a1', display_name: 'Ахлах Нэг', level: 2, branch_id: 1, hidden: false, active: true },
  { id: 'u-m1', display_name: 'Менежер Нэг', level: 1, branch_id: 1, hidden: false, active: true },
  { id: 'u-m3', display_name: 'Менежер Гурав', level: 1, branch_id: 2, hidden: false, active: true }
];
const me = 'u-m1';
let fail = false;
const T = n => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
const tasks = [{ id: '11111111-1111-4111-8111-111111111111', title: 'Ахлахаас', description: 'Тайлбар', created_by: 'u-a1', assignee: me, status: 'todo', due_date: '2026-12-08', due_time: '15:00:00', created_at: T(1), updated_at: T(1), completed_at: null }];
const writes = [];
function query(table) {
  const filters = []; let patch = null, row = null;
  const run = () => {
    if (fail && (patch || row)) return { data: null, error: { message: typeof fail === 'string' ? fail : 'TypeError: Failed to fetch' } };
    if (table === 'profiles') return { data: people, error: null };
    if (row) {
      const creator = people.find(p => p.id === me), target = people.find(p => p.id === row.assignee);
      const allowed = row.assignee === me || (creator.level >= 2 && target.level < creator.level && (creator.level === 4 || creator.branch_id === target.branch_id));
      if (!allowed) return { data: null, error: { message: 'new row violates row-level security policy for table "tasks"' } };
      writes.push(['insert', row]);
      tasks.unshift({ description: '', status: 'todo', due_date: null, due_time: null, ...row, created_by: me, created_at: T(9), updated_at: T(9), completed_at: null });
      return { data: null, error: null };
    }
    const hit = tasks.filter(t => filters.every(([k, v]) => t[k] === v));
    if (patch) { writes.push(['update', patch]); hit.forEach(t => Object.assign(t, patch, { updated_at: T(20) })); }
    return { data: hit.map(t => ({ ...t })), error: null };
  };
  const b = { select: () => b, order: () => b, limit: () => b, or: () => b, eq: (k, v) => { filters.push([k, v]); return b; },
    insert: r => { row = r; return b; }, update: p => { patch = p; return b; }, then: (ok, bad) => Promise.resolve(run()).then(ok, bad) };
  return b;
}
const nameEl = { textContent: 'Менежер Нэг' };
global.window = {
  RISE: { sb: { from: query, auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: me } } } }) } } },
  RISE_CONFIG: { staffLevel: 1 },
  toast: m => toasts.push(m),
  dispatchEvent: () => true
};
global.document = { readyState: 'complete', visibilityState: 'visible', querySelector: s => (s.includes('#manager-name') ? nameEl : null) };
global.localStorage = localStorage;
global.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
global.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
global.Event = class { constructor(type) { this.type = type; } };
const realSetInterval = global.setInterval; global.setInterval = () => 0;

// Browser-only tasks from before: one of this person's own (old id style), one an earlier cancelled one, and one of
// another account on the same computer.
const oldKey = '1:Салбар 1:Менежер Нэг';
localStorage.setItem('rise-employee-tasks-v1', JSON.stringify([
  { id: 'self-1700000000000', title: 'Хуучин ажил', description: 'Браузерт', due: '2026-12-07', dueTime: '09:30', sender: 'Менежер Нэг', senderKey: oldKey, recipient: 'Менежер Нэг', recipientKey: oldKey, kind: 'personal', state: 'active' },
  { id: 'self-1700000000001', title: 'Цуцалсан', due: '2026-12-07', recipient: 'Менежер Нэг', recipientKey: oldKey, kind: 'personal', state: 'cancel' },
  { id: 'other-1', title: 'Өөр хүнийх', due: '2026-12-07', recipient: 'Өөр Менежер', recipientKey: '1:Салбар 1:Өөр Менежер', kind: 'personal', state: 'active' }
]));
localStorage.setItem('rise-self-tasks', JSON.stringify([{ id: 'self-1700000000000', title: 'Хуучин ажил' }, { id: 'incoming-director-post', title: 'Жишээ' }]));

const S = require(path.join(__dirname, '..', 'employee-planner-store.js'));
const tick = () => new Promise(r => setTimeout(r, 0));
const until = async test => { for (let i = 0; i < 200 && !test(); i++) await tick(); assert.ok(test(), 'timed out'); };

(async () => {
  await until(() => S.identity().id === me);

  // Moved once: the old own task is on the server with a new id, the cancelled and the other account's are not.
  const moved = writes.filter(w => w[0] === 'insert');
  assert.equal(moved.length, 1);
  assert.equal(moved[0][1].title, 'Хуучин ажил');
  assert.equal(moved[0][1].assignee, me);
  assert.equal(moved[0][1].due_time, '09:30');
  assert.match(moved[0][1].id, /^[0-9a-f-]{36}$/);
  const cache = S.read();
  assert.ok(cache.some(r => r.id === 'other-1'), 'another account keeps its browser task');
  assert.ok(!cache.some(r => r.id === 'self-1700000000000'), 'the moved copy is replaced by the server row');
  assert.deepEqual(JSON.parse(localStorage.getItem('rise-self-tasks')).map(r => r.id), ['incoming-director-post'], 'old dashboard copy removed, sample task never moved');

  // Server rows: names and states come from the server; the given task carries the giver's name and rank.
  const given = cache.find(r => r.id === tasks[tasks.length - 1].id);
  assert.equal(given.sender, 'Ахлах Нэг · Ахлах менежер');
  assert.equal(given.kind, 'assigned');
  assert.equal(given.dueTime, '15:00');
  assert.equal(S.belongs(given, S.identity()), true);
  assert.equal(S.merge(S.identity(), S.read()).length, 2, 'own moved task and the given one');

  // New personal task goes to the server.
  writes.length = 0;
  const mine = S.put({ title: 'Шинэ ажил', description: 'Д', due: '2026-12-09', dueTime: '10:00' });
  assert.equal(mine.kind, 'personal');
  await until(() => writes.length === 1);
  assert.deepEqual(writes[0][1], { id: mine.id, title: 'Шинэ ажил', description: 'Д', assignee: me, due_date: '2026-12-09', due_time: '10:00', status: 'todo' });

  // Done and reopen are written as server statuses; the giver alone may move the due date.
  writes.length = 0;
  S.change(given.id, { state: 'done' });
  await until(() => writes.length === 1);
  assert.deepEqual(writes[0][1], { status: 'done' });
  assert.equal(tasks.find(t => t.id === given.id).status, 'done');
  assert.throws(() => S.change(given.id, { due: '2026-12-10' }), /ажил өгсөн/);

  // A manager cannot give tasks; a name with no account is refused instead of pretending to send it.
  assert.throws(() => S.put({ title: 'Даалгавар', due: '2026-12-09' }, { recipient: { name: 'Менежер Гурав', level: 1, branch: 'Салбар 2' } }), /эрхгүй/);
  assert.throws(() => S.put({ title: 'Даалгавар', due: '2026-12-09' }, { recipient: { name: 'Байхгүй Хүн', level: 1, branch: 'Салбар 1' } }), /бүртгэлгүй/);

  // A new task that could not be sent stays in the browser, is reported once and goes out when the connection is back.
  fail = true;
  const late = S.put({ title: 'Сүлжээгүй', due: '2026-12-09' });
  await until(() => toasts.length > 0);
  assert.match(toasts.pop(), /төхөөрөмж дээр үлдсэн/);
  assert.equal(S.read().find(r => r.id === late.id).unsent, true);
  fail = false;
  for (const fn of listeners.focus || []) fn();
  await until(() => tasks.some(t => t.id === late.id) && !S.read().find(r => r.id === late.id)?.unsent);
  assert.ok(S.read().some(r => r.id === late.id));

  // A new task the server refuses is taken back and reported; a failed change is undone.
  fail = 'new row violates row-level security policy for table "tasks"';
  const refused = S.put({ title: 'Эрхгүй', due: '2026-12-09' });
  await until(() => !S.read().some(r => r.id === refused.id));
  assert.match(toasts.pop(), /эрхгүй/);
  fail = true;
  const before = S.read().find(r => r.id === mine.id);
  S.change(mine.id, { title: 'Өөрчлөгдөөгүй' });
  await until(() => S.read().find(r => r.id === mine.id).title === before.title);
  fail = false;

  // A change made elsewhere (another device) arrives with the next refresh; a task deleted on the server goes away.
  tasks.find(t => t.id === mine.id).title = 'Утаснаас зассан';
  const removed = tasks.findIndex(t => t.id === given.id); tasks.splice(removed, 1);
  for (const fn of listeners.focus || []) fn();
  await until(() => S.read().find(r => r.id === mine.id)?.title === 'Утаснаас зассан');
  assert.ok(!S.read().some(r => r.id === given.id));

  global.setInterval = realSetInterval;
  console.log('PASS: server tasks — one-time move of own browser tasks, server names/states, create/done/reopen writes, assignment rule, unknown recipient refused, unsent tasks kept and sent later, refused ones reported, changes from other devices');
})().catch(e => { console.error(e); process.exit(1); });
