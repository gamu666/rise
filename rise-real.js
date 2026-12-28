// The signed-in employee's students and team, mapped for the dashboard screens (moved out of manager-crm.js so the sign-in
// page can load them too). Sign-in (staff.js) fills the tab's cache before it opens the dashboard, so the dashboard draws
// real rows straight away; before, the first open of a tab was drawn empty and then reloaded once (CRM speed-up 2026-12-17).
// manager-crm.js reads the same functions to refresh the lists in place later.
// Income (owner request 2026-12-13): a person in a class counts with the payments recorded there, on their own dates;
// everyone else with the amount typed at enrolment. Never both. The server does the same in private.income.
// Approval (owner request 2026-12-17): only money a leader approved counts (approval / pay_approval = 'approved'); a
// payment still waiting, or rejected, is kept aside in `waiting` and adds to no total. Rows from before the approval
// columns existed have none and count as before.
// The courses every staff form offers (Харилцагч, Анги). One person may take any number: leads.course then holds the names
// joined with « + » (owner request 2026-12-22).
window.RISE_COURSES = {
  list: ['Экскаватор оператор', 'Дамп оператор', 'Ковш оператор', 'Маникюр', 'Сормуус', 'Үсчин', 'Сантехник', 'Цахилгаан', 'Нярав (танхим)', 'Нярав (онлайн)', 'Нягтлан (танхим)', 'Нягтлан (онлайн)', 'Гагнуур', 'ХАБЭА (нийт ажилчид)', 'Хүний нөөц', 'Архив'],
  split: v => String(v || '').split(' + ').map(x => x.trim()).filter(Boolean),
  join: list => [...new Set(list.filter(Boolean))].join(' + '),
  // Courses the branch teaches as one class (2026-12-24): the class form picks them all with one button.
  sets: [{ name: 'ХММ', of: ['Экскаватор оператор', 'Дамп оператор', 'Ковш оператор'] }],
  // The same courses in few words, for list rows: a whole set shows by its name.
  short: v => { const R = window.RISE_COURSES; let list = R.split(v); R.sets.forEach(x => { if (x.of.every(c => list.includes(c))) list = [`${x.name} (${x.of.length} сургалт)`, ...list.filter(c => !x.of.includes(c))]; }); return R.join(list); },
  // Class hours of every course (the branch's timetable, 2026-12-24): the class form offers them and other hours can still be
  // typed. days: 0 = Sunday … 6 = Saturday; terms: how long the course runs, in days or months;
  // visits: the class has no end, every student comes that many times (2026-12-25; which courses: the branch, 2026-12-28).
  // A course with both opens with visits, its terms are for a class opened by dates.
  hours: [
    { of: ['Маникюр'], days: [1, 2, 3, 4, 5], at: ['09:00-11:00', '13:00-15:00', '16:00-18:00', '19:00-21:00'], visits: [7, 14, 30] },
    { of: ['Сормуус'], days: [1, 2, 3, 4, 5], at: ['10:00-12:00', '12:00-14:00', '15:00-17:00', '18:00-20:00'], visits: [7, 14, 30] },
    { of: ['Нярав (танхим)', 'Нягтлан (танхим)'], days: [1, 2, 3], at: ['10:00-12:00', '13:00-15:00', '15:00-17:00'], visits: [7, 14, 30] },
    { of: ['Экскаватор оператор', 'Дамп оператор', 'Ковш оператор'], days: [4, 5, 6], at: ['09:00-11:00', '11:00-13:00', '14:00-16:00'] }, // theory
    { of: ['Гагнуур'], days: [1, 2, 3, 4, 5], at: ['10:00-12:00', '12:00-14:00', '14:00-16:00', '16:00-18:00'], visits: [7, 14, 30] },
    { of: ['Үсчин'], days: [1, 2, 3, 4, 5, 6], at: ['09:00-11:00', '11:40-13:40', '13:50-15:50', '16:00-18:00', '18:40-20:40'], room: 'МУИС', visits: [14, 30], terms: [{ name: 'Дан үсчин', days: 14 }, { name: 'Хос үсчин', months: 1 }] },
    { of: ['Сантехник', 'Цахилгаан'], days: [2, 4], at: ['09:00-13:00', '14:00-18:00'], room: 'Зүүн 4 зам, VIP оффис', terms: [{ days: 21 }] }
  ],
  hoursOf: course => window.RISE_COURSES.hours.find(h => h.of.some(c => window.RISE_COURSES.same(c, course))) || null,
  // 2026-12-23 (owner): Нярав and Нягтлан are separate online and classroom courses. People and classes saved before that
  // have the plain name, which fits either one.
  same: (a, b) => { const base = v => String(v || '').replace(/ \((онлайн|танхим)\)$/, ''); return a === b || (base(a) === base(b) && (a === base(a) || b === base(b))); }
};
(() => {
  if (!window.RISE) return;
  const KEY = 'rise-real-v1', ZONE = 'Asia/Ulaanbaatar';
  const ymd = (f => iso => f.format(new Date(iso)).replaceAll('-', '.'))(new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE })); // one formatter for every call
  const initial = name => ((String(name || '').trim().split(/\s+/).at(-1) || '?')[0] || '?').toUpperCase();
  // Names arrive from the public registration form and other screens put them into markup, so markup characters go here.
  const clean = v => String(v ?? '').replace(/[<>&"'`]/g, '').trim();
  // l: the lead, if there is one; s: the registered student with their classes and payments, if there is one; later: the
  // balance payments of a lead that is in no class yet (lead_payments).
  const toStudent = (l, s = null, later = []) => {
    // someone entered later than they paid (an old student) joined on the day of the first payment
    const first = (s?.payments || []).map(p => p.paid_on + 'T12:00:00+08:00').sort()[0], joined = s?.created_at, earlier = first && joined && Date.parse(first) < Date.parse(joined) ? first : joined;
    const at = l?.enrolled_at || earlier || l?.created_at, name = clean(s?.name || l?.name) || 'Нэргүй';
    const list = (s?.classes || []).map(c => ({ groupId: c.group_id, certificate: c.certificate || null, course: clean(c.course) || '—', registered: ymd(l?.enrolled_at || c.joined_at || at), ends: c.ends ? String(c.ends).replaceAll('-', '.') : '', visits: c.visits || null, used: c.used || 0, status: c.status, group: clean(c.name) }))
      .sort((a, b) => b.registered.localeCompare(a.registered));
    // two courses chosen at enrolment, no class yet: both are listed
    const chosen = s ? [] : clean(l.course).split(' + ').filter(Boolean);
    if (chosen.length > 1) list.push(...chosen.map(course => ({ groupId: null, certificate: null, course, registered: ymd(at), ends: '', visits: null, used: 0, group: '' })));
    // a payment has a date, not a time: the time it was recorded is shown when that was the same day
    const ok = state => (state ?? 'approved') === 'approved';
    const row = p => ({ amount: Number(p.amount), method: p.method, recordedAt: ymd(p.created_at) === p.paid_on.replaceAll('-', '.') ? p.created_at : p.paid_on + 'T12:00:00+08:00', credit: p.credited_to });
    const approved = s ? (s.payments || []).filter(p => ok(p.approval)).map(row)
      : (Number(l.amount) > 0 && ok(l.pay_approval) ? [{ amount: Number(l.amount), recordedAt: at, credit: l.credited_to }] : []).concat(later.filter(p => ok(p.approval)).map(row));
    // Money taken by someone who has since left the job stays their income (owner, 2026-12-18): it still counts as paid
    // for the student, but not in the new manager's income lists, which all read `payments`.
    const owner = s ? s.manager_id : l?.owner_id;
    const payments = approved.filter(p => !p.credit || p.credit === owner).map(({ credit, ...p }) => p);
    const waiting = s ? (s.payments || []).filter(p => !ok(p.approval)).reduce((n, p) => n + Number(p.amount), 0)
      : (Number(l.amount) > 0 && !ok(l.pay_approval) ? Number(l.amount) : 0) + later.filter(p => p.approval === 'pending').reduce((n, p) => n + Number(p.amount), 0);
    const paid = approved.reduce((n, p) => n + p.amount, 0);
    // someone who left a class owes nothing more there
    const total = s ? Math.max(paid, (s.classes || []).filter(c => c.status !== 'left').reduce((n, c) => n + Number(c.fee || 0), 0))
      : Number(l.balance) > 0 || later.length ? paid + waiting + Number(l.balance || 0) : paid; // prepaid: what is still owed counts in the total
    return { id: l ? 'CRM-' + String(l.id).replace(/-/g, '').slice(0, 10).toUpperCase() : String(s.login).toUpperCase(), leadId: l?.id || null, name, initial: initial(name),
      studentId: s?.id || null, groupId: list[0]?.groupId || null, certificate: list[0]?.certificate || null, course: list[0]?.course || clean(l?.course) || '—', registered: ymd(at), enrolledAt: at, ends: list[0]?.ends || '', visits: list[0]?.visits || null, used: list[0]?.used || 0, classStatus: list[0]?.status || '', total, paid, status: 'Суралцаж байгаа', group: list[0]?.group || '',
      phone: clean(s?.phone || l?.phone), rd: '', payments, waiting, ...(list.length > 1 ? { enrollments: list } : {}) };
  };
  // Everyone this account may see, one row per person: who is responsible, the branch and the mapped student.
  const enrolments = ({ leads, registered, members, groups, payments, methods, certificates = [], leadPayments = [], visits = [] }) => {
    const group = new Map(groups.map(g => [g.id, g])), byLead = new Map(), of = (rows, id) => rows.filter(r => r.student_id === id);
    const full = registered.map(s => ({ ...s, classes: of(members, s.id).map(m => ({ ...group.get(m.group_id), group_id: m.group_id, certificate: certificates.find(c => c.group_id === m.group_id && c.student_id === s.id) || null, fee: m.fee, status: m.status, joined_at: m.joined_at, used: visits.find(v => v.group_id === m.group_id && v.student_id === s.id)?.used || 0 })),
      payments: of(payments, s.id).map(p => ({ ...p, method: methods[p.method] || methods.other })) }));
    full.forEach(s => { if (s.lead_id) byLead.set(s.lead_id, s); });
    const lead = new Map(leads.map(l => [l.id, l])), later = new Map();
    leadPayments.forEach(p => { if (!later.has(p.lead_id)) later.set(p.lead_id, []); later.get(p.lead_id).push({ ...p, method: methods[p.method] || methods.other }); });
    return [...full.map(s => ({ owner: s.manager_id, branch: s.branch_id, student: toStudent(lead.get(s.lead_id) || null, s) })),
      ...leads.filter(l => !byLead.has(l.id)).map(l => ({ owner: l.owner_id, branch: l.branch_id, student: toStudent(l, null, later.get(l.id)) }))]
      .sort((a, b) => String(b.student.enrolledAt).localeCompare(String(a.student.enrolledAt)));
  };
  async function loadRows() {
    const { pull, METHODS } = RISE_CLASSES, sb = RISE.sb;
    const [leads, registered, members, groups, payments, certificates, leadPayments, visits] = await Promise.all([
      pull(() => sb.from('leads').select('*').eq('status', 'enrolled').order('enrolled_at', { ascending: false }).order('id')),
      pull(() => sb.from('students').select('id,lead_id,login,name,phone,branch_id,manager_id,created_at').order('id')),
      pull(() => sb.from('class_members').select('group_id,student_id,status,fee,joined_at').order('student_id').order('group_id')),
      pull(() => sb.from('class_groups').select('id,name,course,ends,visits').order('id')),
      pull(() => sb.from('student_payments').select('*').order('paid_on').order('id')),
      pull(() => sb.from('certificate_orders').select('group_id,student_id,status,fee').order('student_id').order('group_id')),
      RISE_CLASSES.leadPayments(), RISE_CLASSES.visitsUsed()]);
    return enrolments({ leads, registered, members, groups, payments, certificates, leadPayments, visits, methods: METHODS });
  }
  // Leaders also get their team: active lower positions of their branch (the general director: everyone) with each
  // person's enrolments. manager-team-demo.js hands it to Манай баг, Зорилго, Сурагчид and Багийн амжилт.
  const TEAM_KEY = 'rise-real-team-v1';
  async function loadTeam(me, rows, targets) {
    const [people, branches] = await Promise.all([
      RISE.sb.from('profiles').select('id,display_name,level,branch_id,active,hidden').eq('active', true),
      RISE.sb.from('branches').select('*').order('id')
    ]);
    if (people.error || branches.error) return null;
    const names = new Map((branches.data || []).map(b => [b.id, clean(b.name)]));
    return (people.data || []).filter(p => p.active && !p.hidden && p.level < me.level && (me.level === 4 || p.branch_id === me.branch_id))
      .sort((a, b) => (a.branch_id || 0) - (b.branch_id || 0) || b.level - a.level || a.display_name.localeCompare(b.display_name, 'mn'))
      .map(p => { const name = clean(p.display_name); return { id: p.id, name, initial: initial(name.replace(/^[^\s.]{1,3}\.\s*(?=\S)/, '')), rank: p.level, branch: names.get(p.branch_id) || 'Салбар ' + p.branch_id, targets: targetsOf(targets, p.id),
        students: rows.filter(r => r.owner === p.id).map(r => r.student) }; });
  }
  // Targets a leader set (manager-targets.js): [today, this week, this month]; without them the pages use their defaults.
  const targetsOf = (targets, id) => { const t = targets.find(x => x.profile_id === id); return t ? { revenue: t.revenue.map(Number), students: t.students.map(Number) } : null; };
  // Loads everything the dashboard reads at start and keeps it for this tab (sessionStorage), exactly as manager-crm.js does
  // after a refresh. The keys belong to the signed-in account only; another account's cache is ignored by the readers.
  async function prepare(me) {
    if (!me || me.level < 1 || !window.RISE_CLASSES) return false;
    const [rows, targets] = await Promise.all([loadRows(), RISE_CLASSES.run(RISE.sb.from('staff_targets').select('profile_id,revenue,students'))]);
    const list = rows.filter(r => r.owner === me.id).map(r => r.student), team = me.level >= 2 ? await loadTeam(me, rows, targets) : null;
    sessionStorage.setItem(KEY, JSON.stringify({ uid: me.id, students: list }));
    if (team) sessionStorage.setItem(TEAM_KEY, JSON.stringify({ uid: me.id, team }));
    return true;
  }
  window.RISE_REAL = { KEY, TEAM_KEY, toStudent, enrolments, loadRows, loadTeam, targetsOf, prepare };
})();
