// Анги: training groups and student accounts inside the staff dashboards. Opens like Харилцагч (manager-crm.js) and uses
// the same page, row and dialog styles. The branch leadership opens a group and gives it a teacher; managers register
// their students into it (from an enrolled lead or by hand), record tuition and hand over the student's login.
// Data: supabase/migrations/2026-12-13-classes.sql. Row level security decides what each account sees and changes; a
// manager sees their own students only, the leadership their branch, the general director everything.
(() => {
  const menu = document.querySelector('.figma-menu'), hub = document.querySelector('#hub-profile');
  if (!menu || !hub || !window.RISE_CLASSES) return;
  const { run, pull, METHODS, weekText, hours } = RISE_CLASSES;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0)) + '₮';
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date());
  const day = d => d ? String(d).slice(0, 10).replaceAll('-', '.') : '';
  const short = name => String(name || '').replace(/^Салбар\s*\d+\s*·\s*/, '').trim();
  const say = text => { if (typeof toast === 'function') toast(text); };
  const COURSES = RISE_COURSES.list; // one list for every form (rise-real.js)
  // A class can teach several courses: class_groups.course holds the names joined with " + ", as leads.course does.
  const coursesOf = g => RISE_COURSES.split(g?.course), teaches = (g, course) => coursesOf(g).some(c => RISE_COURSES.same(c, course));
  const MEMBER = { active: 'Суралцаж байгаа', finished: 'Төгссөн', left: 'Гарсан' };
  const options = (map, value) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${esc(v)}</option>`).join('');

  // ───────────── menu button + page
  const button = document.createElement('button');
  button.type = 'button'; button.dataset.hub = 'classes'; button.setAttribute('aria-label', 'Анги'); button.setAttribute('aria-selected', 'false');
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="stroke-width:1.8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.4 10.9a1 1 0 0 0 0-1.8l-8.6-3.9a2 2 0 0 0-1.6 0L2.6 9.1a1 1 0 0 0 0 1.8l8.6 3.9a2 2 0 0 0 1.6 0z" fill="currentColor" fill-opacity=".12"/><path d="M22 10v6M6 12.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-3.5"/></svg><span class="nav-label">Анги</span>';
  (menu.querySelector('[data-hub="crm"]') || menu.lastElementChild).after(button);
  const page = document.createElement('section');
  page.className = 'crm-home class-home'; page.hidden = true; page.setAttribute('aria-label', 'Анги');
  hub.append(page);
  function show() {
    if (typeof workspaceSelect === 'function') workspaceSelect('profile');
    hub.querySelectorAll(':scope > .ai-home, :scope > .file-home').forEach(x => { x.hidden = true; });
    page.hidden = false;
    menu.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b === button)));
    S.open = null; render(); load();
  }
  button.addEventListener('click', e => { e.stopPropagation(); show(); });
  if (typeof workspaceSelect === 'function') {
    const previous = workspaceSelect;
    workspaceSelect = function (key) { previous(key); page.hidden = true; };
    if (typeof selectHub !== 'undefined') selectHub = workspaceSelect;
  }

  // ───────────── data
  const S = { me: null, problem: '', groups: [], members: [], payments: [], exams: [], certificates: [], staff: [], teachers: [], branches: [], leads: [], later: [], seatsTaken: new Map(), visits: [], taken: new Set(), open: null, q: '', branch: '', filter: 'active' };
  const lvl = () => S.me?.level ?? 0, leader = () => lvl() >= 2;
  const branchName = id => S.branches.find(b => b.id === id)?.name || 'Салбар ' + id;
  const teacherName = id => short(S.teachers.find(t => t.id === id)?.display_name) || 'Багш сонгоогүй';
  // A class has one to five teachers with equal rights (owner request 2026-12-24) and may have a weekly timetable.
  const teachersOf = g => [g.teacher_id, ...(g.co_teachers || [])].filter(id => id && S.teachers.some(t => t.id === id));
  const teacherNames = g => teachersOf(g).map(teacherName).join(', ') || 'Багш сонгоогүй';
  const whenText = (g, short) => g.week_days?.length ? weekText(g.week_days, short) + ' ' + hours(g.start_time, g.end_time) : '';
  const teacherFaces = g => {
    const ids = teachersOf(g), names = teacherNames(g);
    if (!ids.length) return `<span class="crm-owner free">${esc(names)}</span>`;
    const face = (id, more) => `<span class="crm-owner lk-face" data-staff-face="${esc(id)}" ${more}>${esc(teacherName(id).trim().slice(0, 1).toUpperCase())}</span>`;
    if (ids.length === 1) return face(ids[0], `title="${esc(names)}" role="img" aria-label="Багш: ${esc(names)}"`);
    return `<span class="crm-owner class-faces" title="${esc(names)}" role="img" aria-label="Багш: ${esc(names)}">${ids.slice(0, ids.length > 3 ? 2 : 3).map(id => face(id, 'aria-hidden="true"')).join('')}${ids.length > 3 ? `<b aria-hidden="true">+${ids.length - 2}</b>` : ''}</span>`;
  };
  // who can be responsible for a student of a branch: the signed-in leader and the people below them there
  const managersOf = branch => S.staff.filter(p => p.level >= 1 && p.level <= 3 && p.branch_id === branch && (p.id === S.me.id || p.level < lvl()));
  const managerOptions = (branch, value, empty) => `<option value="">${empty}</option>` + managersOf(branch).map(p => `<option value="${p.id}" ${p.id === value ? 'selected' : ''}>${esc(short(p.display_name))}</option>`).join('');
  const membersOf = id => S.members.filter(m => m.group_id === id);
  const paidOf = m => S.payments.filter(p => p.group_id === m.group_id && p.student_id === m.student_id && p.approval !== 'rejected').reduce((n, p) => n + Number(p.amount), 0);
  const dueOf = m => Math.max(0, Number(m.fee) - paidOf(m));
  // Seats (owner request 2026-12-24). The server counts who studies in the class: a manager's own list holds only their students.
  const seatsOf = g => { const taken = S.seatsTaken.get(g?.id); if (!g?.seats || taken == null) return null; return { all: g.seats, taken, free: Math.max(0, g.seats - taken), full: taken >= g.seats }; };
  const seatsText = g => { const s = seatsOf(g); return !s ? '' : s.full ? `дүүрсэн ${s.taken}/${s.all}` : `${s.free} сул суудал`; };
  const seatBar = g => { const s = seatsOf(g); return s ? `<span class="class-seats${s.full ? ' is-full' : ''}"><span><b>${s.taken}/${s.all}</b> ${s.full ? 'Дүүрсэн' : s.free + ' сул'}</span><i aria-hidden="true"><i style="width:${Math.min(100, Math.round(s.taken / s.all * 100))}%"></i></i></span>` : ''; };
  // A class without an end (owner request 2026-12-25): every student comes `visits` times, counted from their attendance.
  const usedOf = m => S.visits.find(v => v.group_id === m.group_id && v.student_id === m.student_id)?.used || 0;
  const lengthText = g => g.visits ? g.visits + ' оролт' : g.starts ? day(g.starts) + (g.ends ? ' – ' + day(g.ends) : '') : '';
  async function load() {
    try {
      const sb = RISE.sb; S.me = await RISE.profile();
      if (!S.me) { S.problem = 'session'; return; }
      const [groups, members, payments, staff, branches, leads, students, exams, certificates, later, seats, visits] = await Promise.all([
        pull(() => sb.from('class_groups').select('*').order('created_at', { ascending: false }).order('id')),
        pull(() => sb.from('class_members').select('group_id,student_id,status,fee,due_date,joined_at,students(name,phone,login,active,manager_id)').order('joined_at').order('student_id').order('group_id')),
        pull(() => sb.from('student_payments').select('*').order('paid_on', { ascending: false }).order('id')),
        run(sb.from('profiles').select('id,display_name,branch_id,role,level').eq('active', true).order('display_name')),
        run(sb.from('branches').select('*').order('id')),
        pull(() => sb.from('leads').select('*').eq('status', 'enrolled').order('created_at', { ascending: false }).order('id')),
        pull(() => sb.from('students').select('id,lead_id').order('id')),
        pull(() => sb.from('exam_results').select('group_id,student_id,score').eq('exam', 'final').order('student_id').order('group_id')),
        pull(() => sb.from('certificate_orders').select('*').order('student_id').order('group_id')),
        RISE_CLASSES.leadPayments(),
        // without the counts the page still opens and shows no seats, rather than a wrong number
        run(sb.rpc('class_seats_taken')).catch(() => []), RISE_CLASSES.visitsUsed()]);
      Object.assign(S, { groups, payments, exams, certificates, staff, teachers: staff.filter(p => p.role === 'teacher'), branches, leads, later, visits, seatsTaken: new Map((seats || []).map(x => [x.group_id, x.taken])), members: members.filter(m => m.students), taken: new Set(students.map(s => s.lead_id).filter(Boolean)), problem: '' });
    } catch (e) { console.error(e); S.problem = S.groups.length ? '' : 'offline'; say(e.message); }
    finally { if (!page.hidden) render(); }
  }

  // ───────────── page
  const problemHtml = () => S.problem === 'session' ? '<div class="library-empty crm-empty"><h2>Нэвтрэх хугацаа дууссан</h2><p>Системээс гараад дахин нэвтэрнэ үү.</p></div>'
    : S.problem ? '<div class="library-empty crm-empty"><h2>Мэдээллийг ачаалж чадсангүй</h2><p>Интернэт холболтоо шалгаад дахин оролдоно уу.</p><button type="button" class="library-upload" data-act="retry">Дахин оролдох</button></div>'
    : '<div class="library-empty crm-empty"><h2>Ачаалж байна…</h2></div>';
  const searchBox = label => `<label class="library-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" data-q placeholder="${label}" aria-label="${label}" value="${esc(S.q)}"></label>`;
  const on = (selector, fn) => page.querySelectorAll(selector).forEach(b => { b.onclick = () => fn(b); });
  function render() {
    if (S.problem || !S.me) { page.innerHTML = problemHtml(); on('[data-act=retry]', () => { S.problem = ''; S.me = null; render(); load(); }); return; }
    const group = S.groups.find(g => g.id === S.open);
    if (group) renderGroup(group); else renderList();
    const q = page.querySelector('[data-q]');
    if (q) q.oninput = () => { S.q = q.value; const at = q.selectionStart; render(); const n = page.querySelector('[data-q]'); n.focus(); n.setSelectionRange(at, at); };
  }
  // Running classes in figures: how many study, what is still owed, who has no class yet, and the fullest classes.
  function classSum(scope) {
    const rows = scope.filter(g => g.active).map(g => ({ g, m: membersOf(g.id).filter(m => m.status === 'active') }));
    const seated = rows.map(r => seatsOf(r.g)).filter(Boolean), free = seated.reduce((n, x) => n + x.free, 0);
    const owed = rows.reduce((n, r) => n + r.m.reduce((k, m) => k + dueOf(m), 0), 0), full = rows.filter(r => r.m.length).sort((a, b) => b.m.length - a.m.length).slice(0, 5);
    return RISE_SUM({ name: 'classes', when: 'Явагдаж байгаа анги', figs: [['Анги', rows.length], ['Сурагч', rows.reduce((n, r) => n + r.m.length, 0)], ...(seated.length ? [['Сул суудал', free]] : []), ['Үлдэгдэл төлбөр', money(owed), owed >= 1e6 ? (owed / 1e6).toFixed(1).replace(/\.0$/, '') + ' сая₮' : money(owed)]], bars: full.length > 1 ? full.map(r => [r.g.name, r.m.length]) : [], last: 0,
      app: { title: 'Үлдэгдэл', value: money(owed), left: `${rows.length} анги · ${rows.reduce((n, r) => n + r.m.length, 0)} сурагч`, right: seated.length ? `${free} сул суудал` : 'Төлбөр' } });
  }
  function renderList() {
    const q = S.q.trim().toLowerCase(), scope = S.groups.filter(g => !S.branch || String(g.branch_id) === S.branch);
    const shown = scope.filter(g => g.active === (S.filter === 'active') && (!q || (g.name + ' ' + g.course + ' ' + RISE_COURSES.short(g.course) + ' ' + teacherNames(g)).toLowerCase().includes(q)));
    const row = g => {
      const members = membersOf(g.id).filter(m => m.status === 'active'), due = members.reduce((n, m) => n + dueOf(m), 0);
      if (window.RISE_APP?.on()) return RISE_APP.row({ lead: RISE_APP.thumb(g.course), title: esc(g.name), sub: [g.name.toLowerCase().startsWith(String(g.course || '').split(' ')[0].toLowerCase()) ? '' : RISE_COURSES.short(g.course), whenText(g, true) || lengthText(g).replace(/\d{4}\./g, ''), lvl() === 4 ? branchName(g.branch_id) : ''].filter(Boolean).map((x, i, all) => `<i>${esc(x)}${all[i + 1] ? ' ·' : ''}</i>`).join(' '), end: `<b>${members.length} сурагч</b><small>${due ? money(due) : teachersOf(g).length ? 'Төлсөн' : 'Багшгүй'}</small>`, attrs: `data-group="${g.id}"` });
      return `<button type="button" class="crm-row" data-group="${g.id}"><span class="crm-avatar" aria-hidden="true">${esc((g.name.trim()[0] || 'А').toUpperCase())}</span><span class="crm-copy"><strong>${esc(g.name)}</strong><span>${esc([RISE_COURSES.short(g.course), whenText(g, true), lengthText(g), lvl() === 4 ? branchName(g.branch_id) : ''].filter(Boolean).join(' · '))}</span></span>
        ${teacherFaces(g)}${seatBar(g)}<span class="crm-status">${members.length} сурагч${due ? ' · үлдэгдэл ' + money(due) : ''}</span></button>`;
    };
    const none = S.groups.length ? ['Тохирох анги олдсонгүй', 'Шүүлт эсвэл хайлтаа өөрчилж үзээрэй.'] : ['Анги нээгээгүй байна', leader() ? '“Анги нээх” товчоор сургалт, багш, хуваарийг оруулна. Дараа нь сурагчдаа бүртгэнэ.' : 'Салбарын удирдлага анги нээсний дараа сурагчдаа эндээс бүртгэнэ.'];
    page.innerHTML = `<header class="library-header"><div><span class="library-eyebrow">Сургалтын анги</span><h1>Анги</h1><p>${leader() ? 'Анги нээж, багш хуваарилж, сурагчдын бүртгэл, төлбөрийг хянана.' : 'Сурагчаа ангид бүртгэж, нэвтрэх эрх, төлбөрийг нь хариуцна.'}</p></div>${leader() ? '<button type="button" class="library-upload" data-act="new"><span>+</span> Анги нээх</button>' : ''}</header>${classSum(scope)}
      <div class="library-toolbar">${searchBox('Анги, сургалт, багшаар хайх…')}${lvl() === 4 ? `<select data-branch aria-label="Салбар"><option value="">Бүх салбар</option>${S.branches.filter(b => b.active !== false).map(b => `<option value="${b.id}" ${S.branch === String(b.id) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>` : ''}</div>
      <div class="library-categories" role="group" aria-label="Шүүлт">${[['active', 'Явагдаж байгаа'], ['closed', 'Хаагдсан']].map(([k, v]) => `<button type="button" data-filter="${k}" aria-pressed="${S.filter === k}">${v} ${scope.filter(g => g.active === (k === 'active')).length}</button>`).join('')}</div>
      ${unplaced().length ? `<div class="class-notice" role="status"><span><strong>${unplaced().length} элссэн сурагч ангид ороогүй</strong> Ангид оруулбал багш, сурагчийн хуудас, үлдэгдлийн хяналт ажиллана.</span><button type="button" class="library-upload" data-act="place">Ангид оруулах</button></div>` : ''}
      <div class="library-results crm-results">${shown.length && window.RISE_APP?.on() ? RISE_APP.card(S.filter === 'active' ? 'Явагдаж байгаа' : 'Хаагдсан', shown.map(row)) : shown.map(row).join('') || `<div class="library-empty"><h2>${none[0]}</h2><p>${none[1]}</p></div>`}</div>`;
    on('[data-act=new]', () => groupForm(null)); on('[data-act=place]', () => placeDialog(unplaced())); on('[data-group]', b => { S.open = b.dataset.group; S.q = ''; render(); }); on('[data-filter]', b => { S.filter = b.dataset.filter; render(); });
    const br = page.querySelector('[data-branch]'); if (br) br.onchange = () => { S.branch = br.value; render(); };
  }
  addEventListener('rise-app-change', () => { if (!page.hidden && S.me) render(); });
  function renderGroup(g) {
    const q = S.q.trim().toLowerCase(), all = membersOf(g.id), shown = all.filter(m => !q || (m.students.name + ' ' + (m.students.phone || '') + ' ' + m.students.login).toLowerCase().includes(q));
    const row = m => `<tr data-member="${m.student_id}" tabindex="0"><td><strong>${esc(m.students.name)}</strong></td><td>${esc(m.students.phone || '—')}</td><td>${esc(m.students.login)}</td><td><span class="crm-status${m.status === 'left' || !m.students.active ? ' s-lost' : m.status === 'finished' ? ' s-enrolled' : ''}">${m.students.active ? MEMBER[m.status] : 'Эрх хаасан'}</span>${g.visits ? `<small class="class-visits">${usedOf(m)} / ${g.visits} оролт${usedOf(m) >= g.visits ? ' · дууссан' : ''}</small>` : ''}</td><td>${m.due_date && dueOf(m) ? day(m.due_date) : '—'}</td><td class="num">${money(paidOf(m))}</td><td class="num">${dueOf(m) ? money(dueOf(m)) : 'Бүрэн'}</td></tr>`;
    // on a phone the students are rows like every other list: name, state, what is owed
    const appRow = m => { const owed = dueOf(m); return RISE_APP.row({ lead: `<span class="app-thumb app-face">${esc((m.students.name.trim()[0] || '?').toUpperCase())}</span>`, title: esc(m.students.name), sub: esc([!m.students.active ? 'Эрх хаасан' : m.status === 'active' ? '' : MEMBER[m.status], g.visits ? `${usedOf(m)} / ${g.visits} оролт` : '', m.students.phone].filter(Boolean).join(' · ')), end: owed ? `<b>${money(owed)}</b>${m.due_date ? `<small>${day(m.due_date)}</small>` : ''}` : '<small>Төлсөн</small>', attrs: `data-member="${m.student_id}"` }); };
    const facts = [['Сургалт', coursesOf(g).join(', ')], ['Багш', teacherNames(g)], ['Хуваарь', [whenText(g) || 'Оруулаагүй', g.room].filter(Boolean).join(' · ')], ['Хугацаа', g.visits ? g.visits + ' оролт, сурагч бүрээр' : lengthText(g) || 'Оруулаагүй'], ...(g.visits && all.some(m => m.status === 'active' && usedOf(m) >= g.visits) ? [['Оролт дууссан', all.filter(m => m.status === 'active' && usedOf(m) >= g.visits).length + ' сурагч']] : []), ...(g.practice_hours ? [['Дадлага', g.practice_hours + ' цаг']] : [])];
    page.innerHTML = `<header class="library-header"><div><button type="button" class="class-back" data-act="back">← Бүх анги</button><h1>${esc(g.name)}</h1><p>${esc(branchName(g.branch_id))}</p></div>
      <div class="class-head-actions">${leader() ? '<button type="button" class="library-upload class-outline" data-act="edit">Анги засах</button>' : ''}${g.active ? '<button type="button" class="library-upload" data-act="add"><span>+</span> Сурагч бүртгэх</button>' : ''}</div></header>${window.RISE_APP ? `<div class="lk-phone">${RISE_APP.hero({ title: 'Үлдэгдэл', value: money(all.filter(m => m.status !== 'left').reduce((n, m) => n + dueOf(m), 0)), left: `${all.length} сурагч`, right: 'Төлсөн ' + money(all.reduce((n, m) => n + paidOf(m), 0)), chips: leader() ? [{ icon: 'pencil-simple', label: 'Анги засах', attrs: 'data-act="edit"' }] : [] })}</div>` : ''}
      <dl class="class-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${seatBar(g).replace('class-seats', 'class-seats is-wide').replace('<b>', '<b>Суудал ')}<div class="library-toolbar">${searchBox('Сурагчийн нэр, утас, нэвтрэх нэрээр хайх…')}</div>
      <div class="library-results crm-results">${shown.length && window.RISE_APP?.on() ? RISE_APP.card('Сурагчид', shown.map(appRow)) : shown.length ? `<div class="crm-table-wrap crm-grid-wrap"><table class="crm-table crm-grid"><thead><tr>${['Сурагч', 'Утас', 'Нэвтрэх нэр', 'Төлөв', 'Төлөх огноо'].map(h => `<th scope="col">${h}</th>`).join('')}<th scope="col" class="num">Төлсөн</th><th scope="col" class="num">Үлдэгдэл</th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>` : `<div class="library-empty"><h2>${all.length ? 'Сурагч олдсонгүй' : 'Сурагч бүртгээгүй байна'}</h2><p>${all.length ? 'Хайлтаа өөрчилж үзээрэй.' : 'Сурагч бүртгэхэд нэвтрэх нэр, нууц үг шууд үүснэ.'}</p></div>`}</div>
      <footer class="library-footer"><span>${all.length} сурагч · төлсөн ${money(all.reduce((n, m) => n + paidOf(m), 0))}</span><span>Үлдэгдэл ${money(all.filter(m => m.status !== 'left').reduce((n, m) => n + dueOf(m), 0))}</span></footer>`;
    on('[data-act=back]', () => { S.open = null; S.q = ''; render(); }); on('[data-act=edit]', () => groupForm(g)); on('[data-act=add]', () => studentForm(g));
    page.querySelectorAll('[data-member]').forEach(r => { const open = () => memberDialog(g, r.dataset.member); r.onclick = open; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }; });
  }

  // ───────────── dialogs
  const dialog = document.createElement('dialog');
  dialog.className = 'crm-dialog class-dialog'; dialog.setAttribute('aria-labelledby', 'class-dialog-title'); document.body.append(dialog);
  let locked = false; // the one-time password window closes only with its own button
  dialog.addEventListener('click', e => { if (e.target === dialog && !locked) dialog.close(); });
  dialog.addEventListener('cancel', e => { if (locked) e.preventDefault(); });
  function open(title, meta, html) {
    locked = false;
    dialog.innerHTML = `<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="class-dialog-title">${esc(title)}</h2><p class="crm-dialog-meta">${esc(meta)}</p>${html}`;
    dialog.querySelector('.dialog-close').onclick = () => dialog.close(); if (!dialog.open) dialog.showModal();
  }
  const ERROR = '<p class="crm-error" role="alert" hidden></p>';
  // Runs one change; a refusal from the server is shown inside the form it belongs to.
  function wire(form, work, done) {
    const error = form.querySelector('.crm-error'), fail = text => { error.textContent = text; error.hidden = false; };
    form.onsubmit = async e => {
      e.preventDefault(); error.hidden = true;
      const wrong = [...form.elements].find(x => x.willValidate && !x.checkValidity());
      if (wrong) { wrong.focus(); return fail((wrong.closest('label')?.firstChild.textContent.trim() || 'Талбар') + ': ' + (wrong.validity.valueMissing ? 'бөглөнө үү.' : 'утгаа шалгана уу.')); }
      const buttons = form.querySelectorAll('button'); buttons.forEach(b => { b.disabled = true; });
      try { const result = await work(form.elements); await load(); done(result); window.RISE_REFRESH_REAL?.(); } catch (err) { fail(err.message); } finally { buttons.forEach(b => { b.disabled = false; }); }
    };
  }
  const rpc = (name, args) => run(RISE.sb.rpc(name, args));
  const number = input => input.value === '' ? null : Number(input.value);
  const phoneOf = input => { const v = input.value.replace(/[^\d+ ]/g, '').trim(); if (v && !/^[0-9+ ]{6,20}$/.test(v)) throw Error('Утасны дугаараа шалгана уу.'); return v || null; };

  const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  function groupForm(g) {
    const branches = S.branches.filter(b => b.active !== false && (lvl() === 4 || b.id === S.me.branch_id)), branch = g?.branch_id || (lvl() === 4 ? Number(S.branch) || branches[0]?.id : S.me.branch_id);
    // teachers work in both branches, so every group offers all of them
    const teachers = (value, empty) => `<option value="">${empty}</option>` + S.teachers.map(t => `<option value="${t.id}" ${value === t.id ? 'selected' : ''}>${esc(short(t.display_name))}</option>`).join('');
    // a course that is no longer offered stays selectable in the class that has it
    const taught = coursesOf(g), courses = (value, empty) => (empty ? `<option value="">${empty}</option>` : '') + COURSES.concat(taught.filter(c => !COURSES.includes(c))).map(c => `<option ${value === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const chosen = g ? teachersOf(g) : [], at = t => t ? String(t).slice(0, 5) : '';
    open(g ? 'Анги засах' : 'Анги нээх', g ? g.name : 'Сургалт, багш, хуваариа оруулна', `<form class="crm-form" novalidate>
      <section class="form-part" data-part="course"><h3>Анги</h3><label>Ангийн нэр<input name="name" required maxlength="80" value="${esc(g?.name)}" placeholder="Экскаватор 12-р анги" autocomplete="off"></label>
      <label>Сургалт<select name="course" required>${courses(taught[0] || COURSES[0])}</select></label>
      <div class="crm-more" data-courses><button type="button" class="crm-add" data-add-course>${PLUS}Сургалт нэмэх</button></div>
      <div class="class-hours" data-sets><p>Нэг товчоор бүгдийг сонгох</p><div role="group" aria-label="Багц сургалт">${RISE_COURSES.sets.map((x, i) => `<button type="button" data-set="${i}">${esc(x.name)} · ${x.of.length} сургалт</button>`).join('')}</div></div>
      <label>Багш<select name="teacher">${teachers(chosen[0], 'Дараа сонгоно')}</select></label>
      <div class="crm-more" data-teachers><button type="button" class="crm-add" data-add-teacher>${PLUS}Багш нэмэх</button></div>
      <div class="crm-two"><label>Салбар<select name="branch" ${branches.length < 2 ? 'disabled' : ''}>${branches.map(b => `<option value="${b.id}" ${b.id === branch ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label><label>Суудлын тоо<input name="seats" type="number" min="1" max="500" step="1" inputmode="numeric" value="${esc(g?.seats ?? '')}" placeholder="Жишээ нь 24"></label></div></section>
      <section class="form-part" data-part="week"><h3>Хуваарь</h3>
      <div class="class-hours" data-hours hidden></div>
      <div class="class-field" role="group" aria-label="Хичээллэх өдөр"><span>Хичээллэх өдөр</span><div class="class-days">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" data-day="${d}" aria-label="${weekText([d])}" aria-pressed="${!!g?.week_days?.includes(d)}">${weekText([d], true)}</button>`).join('')}</div></div>
      <div class="crm-two"><label>Эхлэх цаг<input name="from" type="time" value="${at(g?.start_time)}"></label><label>Дуусах цаг<input name="to" type="time" value="${at(g?.end_time)}"></label></div>
      <label>Танхим / байршил<input name="room" maxlength="100" value="${esc(g?.room)}" placeholder="Заавал биш" autocomplete="off"></label></section>
      <section class="form-part" data-part="time"><h3>Хугацаа</h3>
      <div class="class-hours"><div role="group" aria-label="Хугацааг юугаар тоолох" data-length><button type="button" data-by="visits">Оролтоор</button><button type="button" data-by="dates">Огноогоор</button></div></div>
      <div class="class-length" data-visits><div class="class-hours" data-counts hidden></div>
      <label>Оролтын тоо<input name="visits" type="number" min="1" max="200" step="1" inputmode="numeric" value="${esc(g?.visits ?? '')}" placeholder="Жишээ нь 14"></label>
      <p class="crm-dialog-meta" data-visits-note role="status"></p></div>
      <div class="class-length" data-dates><div class="class-hours" data-terms hidden></div>
      <div class="crm-two"><label>Эхлэх<input name="starts" type="date" required value="${esc(g?.starts || '')}"></label><label>Дуусах<input name="ends" type="date" required value="${esc(g?.ends || '')}"></label></div>
      <p class="crm-dialog-meta" data-count role="status" hidden></p></div>
      <div class="crm-two"><label>Дадлагын нийт цаг<input name="practice" type="number" min="0" max="1000" step="1" inputmode="numeric" value="${esc(g?.practice_hours ?? '')}"></label><label>Төлөв<select name="active"><option value="1">Явагдаж байгаа</option><option value="0" ${g && !g.active ? 'selected' : ''}>Хаагдсан</option></select></label></div></section>
      ${ERROR}<button type="submit" class="save-button">${g ? 'Хадгалах' : 'Анги нээх'}</button></form>`);
    const form = dialog.querySelector('form'), f = form.elements;

    // «+ Сургалт нэмэх», «+ Багш нэмэх»: further selects under the first one, each value only once
    const several = ({ first, box, add, most, html, label, remove, changed }) => {
      const all = () => [first, ...box.querySelectorAll('select')], values = () => all().map(x => x.value).filter(Boolean);
      const pair = () => {
        const taken = values();
        all().forEach((x, i) => { if (i) x.setAttribute('aria-label', i + 1 + label); [...x.options].forEach(o => { o.disabled = !!o.value && o.value !== x.value && taken.includes(o.value); }); });
        add.hidden = all().length >= most; changed?.();
      };
      const more = value => {
        const row = document.createElement('div'); row.className = 'crm-more-row';
        row.innerHTML = `<select>${html(value)}</select><button type="button" class="crm-remove" aria-label="${remove}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
        row.querySelector('button').onclick = () => { row.remove(); pair(); };
        add.before(row); return row.querySelector('select');
      };
      const set = list => { box.querySelectorAll('.crm-more-row').forEach(x => x.remove()); first.value = list[0] || ''; list.slice(1).forEach(more); pair(); };
      add.onclick = () => { const x = more(''); pair(); x.focus(); };
      first.addEventListener('change', pair); box.addEventListener('change', pair);
      return { values, set };
    };
    const part = name => form.querySelector(`[data-${name}]`);
    const teacherPick = several({ first: f.teacher, box: part('teachers'), add: part('add-teacher'), most: Math.min(5, S.teachers.length), html: v => teachers(v, 'Багш сонгоно уу'), label: ' дахь багш', remove: 'Энэ багшийг хасах' });
    teacherPick.set(chosen);

    // The branch's own hours of the course (RISE_COURSES.hours) fill the days, hours and room; anything else is set by hand.
    const hoursBox = form.querySelector('[data-hours]'), termsBox = form.querySelector('[data-terms]'), count = form.querySelector('[data-count]'), dayButtons = [...form.querySelectorAll('[data-day]')];
    const days = () => dayButtons.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => Number(b.dataset.day)).sort(), setDays = list => dayButtons.forEach(b => b.setAttribute('aria-pressed', String(list.includes(Number(b.dataset.day)))));
    // Length: by visits (no dates, every student is counted on their own) or by dates. A new class opens with what its course
    // uses until someone presses the other button.
    const countsBox = part('counts'), visitsNote = part('visits-note'), byButtons = [...form.querySelectorAll('[data-by]')];
    let by = g?.visits ? 'visits' : 'dates', byChosen = !!g, suggested = '';
    const counts = () => [...new Set(plans.flatMap(p => p.visits || []))];
    // «Маникюр 09 цаг 14 хоног»: the branch names these classes by course, hour and length; a typed name is left alone
    const suggestName = () => {
      if (g || (f.name.value && f.name.value !== suggested)) return;
      suggested = by === 'visits' && f.visits.value ? [RISE_COURSES.short(RISE_COURSES.join(coursePick.values())), f.from.value ? (f.from.value.endsWith(':00') ? f.from.value.slice(0, 2) : f.from.value) + ' цаг' : '', f.visits.value + ' хоног'].filter(Boolean).join(' ').slice(0, 80) : '';
      f.name.value = suggested;
    };
    let plans = [], term = null; // the hours of the chosen courses (courses taught together share one entry) and the chosen length
    const isSlot = (plan, slot) => slot === f.from.value + '-' + f.to.value && days().join() === plan.days.join();
    const terms = () => plans.flatMap(p => p.terms || []);
    const termName = t => [t.name, t.days ? t.days + ' хоног' : t.months + ' сар'].filter(Boolean).join(' · ');
    const endOf = (start, t) => { const d = new Date(start + 'T00:00:00Z'), date = d.getUTCDate(); if (t.days) d.setUTCDate(date + t.days); else { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + t.months); d.setUTCDate(Math.min(date, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); } d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
    const lessons = () => { let n = 0; const on = days(); if (f.starts.value && f.ends.value) for (let d = Date.parse(f.starts.value); d <= Date.parse(f.ends.value) && n < 1000; d += 864e5) if (on.includes(new Date(d).getUTCDay())) n++; return n; };
    const sync = () => {
      hoursBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(isSlot(plans[b.dataset.plan], b.dataset.slot))));
      termsBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(terms()[b.dataset.term] === term)));
      const on = days().length > 0; f.from.required = f.to.required = on;
      const visits = by === 'visits', n = Number(f.visits.value);
      byButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.by === by)));
      part('visits').hidden = !visits; part('dates').hidden = visits;
      f.visits.required = visits; f.starts.required = f.ends.required = !visits;
      // a hidden field must not stop the form
      f.visits.disabled = !visits; f.starts.disabled = f.ends.disabled = visits;
      countsBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.n === f.visits.value)));
      visitsNote.textContent = `Эхлэх, дуусах өдөр хэрэггүй. Сурагч бүр ${n > 0 ? n + ' удаа' : 'энэ тоогоор'} ирнэ, ирцээр нь тус тусад нь тоолно.`;
      suggestName();
      const ready = on && f.from.value && f.to.value && f.starts.value && f.ends.value;
      count.hidden = !ready; count.textContent = ready ? `Нийт ${lessons()} хичээл багш, сурагчийн хуваарьт өөрөө орно.` : '';
    };
    const setTerm = t => { term = t; if (term && f.starts.value) f.ends.value = endOf(f.starts.value, term); };
    const drawPlans = picked => {
      hoursBox.hidden = !plans.length; termsBox.hidden = !terms().length;
      countsBox.hidden = !counts().length;
      countsBox.innerHTML = counts().length ? `<div role="group" aria-label="Бэлэн сонголт">${counts().map(n => `<button type="button" data-n="${n}">${n} хоног</button>`).join('')}</div>` : '';
      countsBox.querySelectorAll('button').forEach(b => { b.onclick = () => { f.visits.value = b.dataset.n; sync(); }; });
      hoursBox.innerHTML = plans.map((p, i) => `<p>${esc([plans.length > 1 ? picked.filter(c => RISE_COURSES.hoursOf(c) === p).join(', ') : '', weekText(p.days), p.room].filter(Boolean).join(' · '))}</p><div role="group" aria-label="Сургалтын цаг">${p.at.map(x => `<button type="button" data-plan="${i}" data-slot="${x}">${x.replace('-', '–')}</button>`).join('')}</div>`).join('');
      termsBox.innerHTML = terms().length ? `<div role="group" aria-label="Сургалтын хугацаа">${terms().map((t, i) => `<button type="button" data-term="${i}">${esc(termName(t))}</button>`).join('')}</div>` : '';
      hoursBox.querySelectorAll('button').forEach(b => { b.onclick = () => {
        const p = plans[b.dataset.plan], rooms = plans.map(x => x.room).filter(Boolean);
        if (isSlot(p, b.dataset.slot)) { setDays([]); f.from.value = f.to.value = ''; if (f.room.value === p.room) f.room.value = ''; }
        else { setDays(p.days); [f.from.value, f.to.value] = b.dataset.slot.split('-'); if (!f.room.value.trim() || rooms.includes(f.room.value)) f.room.value = p.room || ''; }
        sync(); }; });
      termsBox.querySelectorAll('button').forEach(b => { b.onclick = () => { setTerm(terms()[b.dataset.term]); sync(); }; });
    };
    let drawn = null; // the courses shown now
    const coursesChanged = () => {
      const picked = coursePick.values(), old = plans, opening = drawn === null;
      setButtons.forEach(b => b.setAttribute('aria-pressed', String(RISE_COURSES.sets[b.dataset.set].of.every(c => picked.includes(c)))));
      if (drawn === picked.join()) return;
      drawn = picked.join(); plans = [...new Set(picked.map(RISE_COURSES.hoursOf).filter(Boolean))];
      // hours taken from a course that was removed go with it; hours set by hand stay
      const gone = old.find(p => !plans.includes(p) && p.at.some(x => isSlot(p, x)));
      if (gone && !plans.some(p => p.at.some(x => isSlot(p, x)))) { setDays([]); f.from.value = f.to.value = ''; if (f.room.value === gone.room) f.room.value = ''; }
      if (term && !terms().includes(term)) { f.ends.value = ''; term = null; }
      if (!g && !term && terms().length === 1 && plans.length === 1) setTerm(terms()[0]);
      if (!byChosen) by = counts().length ? 'visits' : 'dates';
      drawPlans(picked); if (!opening) sync();
    };
    const setButtons = [...form.querySelectorAll('[data-set]')];
    const coursePick = several({ first: f.course, box: part('courses'), add: part('add-course'), most: COURSES.length, html: v => courses(v, 'Сургалт сонгоно уу'), label: ' дахь сургалт', remove: 'Энэ сургалтыг хасах', changed: () => coursesChanged() });
    coursePick.set(taught.length ? taught : [COURSES[0]]); sync();
    // one press takes the whole set and a second press takes it off again; other courses chosen by hand stay
    setButtons.forEach(b => { b.onclick = () => {
      const of = RISE_COURSES.sets[b.dataset.set].of, now = coursePick.values(), on = b.getAttribute('aria-pressed') === 'true';
      const rest = now.filter(c => !of.includes(c));
      coursePick.set(on ? (rest.length ? rest : [of[0]]) : [...of, ...rest]);
    }; });
    dayButtons.forEach(b => { b.onclick = () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); sync(); }; });
    f.from.oninput = f.to.oninput = f.visits.oninput = sync;
    byButtons.forEach(b => { b.onclick = () => { by = b.dataset.by; byChosen = true; sync(); }; });
    f.starts.onchange = () => { setTerm(term); sync(); };
    f.ends.onchange = () => { term = null; sync(); };

    wire(form, () => {
      const on = days(), [first = null, ...rest] = teacherPick.values();
      if (!on.length && (f.from.value || f.to.value)) throw Error('Хичээллэх өдрөө сонгоно уу.');
      if (on.length && f.to.value <= f.from.value) throw Error('Дуусах цаг эхлэх цагаас хойш байна.');
      if (by === 'dates' && on.length && f.ends.value >= f.starts.value && !lessons()) throw Error('Энэ хугацаанд хичээллэх өдөр алга. Огноогоо шалгана уу.');
      return rpc('save_class_group', { p_id: g?.id || null, p_name: f.name.value.trim(), p_course: RISE_COURSES.join(coursePick.values()), p_branch: Number(f.branch.value), p_teacher: first, p_starts: by === 'dates' ? f.starts.value : null, p_ends: by === 'dates' ? f.ends.value : null, p_visits: by === 'visits' ? number(f.visits) : 0, p_practice: number(f.practice), p_active: f.active.value === '1',
        ...((number(f.seats) || 0) !== (g?.seats || 0) ? { p_seats: number(f.seats) || 0 } : {}), // 0 clears it
        p_co_teachers: rest, p_week_days: on, p_start_time: on.length ? f.from.value : null, p_end_time: on.length ? f.to.value : null, p_room: on.length ? f.room.value.trim() || null : null });
    }, saved => { S.open = saved.id; dialog.close(); render(); say(g ? 'Анги хадгалагдлаа.' : 'Анги нээгдлээ.'); });
  }

  // 2026-12-21 (owner): enrolled people (Харилцагч → Элссэн) who are in no class yet. Until they are, teachers and students
  // see empty pages and no balance can be followed, so the list page and the CRM (after an enrolment) offer a class.
  const unplaced = () => S.leads.filter(l => !S.taken.has(l.id));
  // How many of the person's courses this class teaches; between equals the class with the fewest other courses comes first.
  const covers = (l, g) => RISE_COURSES.split(l?.course).filter(c => teaches(g, c)).length;
  const groupsFor = l => S.groups.filter(g => g.active && (l.branch_id == null || g.branch_id === l.branch_id))
    .sort((a, b) => covers(l, b) - covers(l, a) || (covers(l, a) ? coursesOf(a).length - coursesOf(b).length : 0) || String(b.starts || '').localeCompare(String(a.starts || '')));
  function placeDialog(list, single = false) {
    if (!list.length) return;
    const row = l => { const gs = groupsFor(l);
      return `<li class="class-place" data-lead="${l.id}"><span><strong>${esc(l.name)}</strong><small>${esc([l.course, l.amount ? money(l.amount) : '', Number(l.balance) > 0 ? 'үлдэгдэл ' + money(l.balance) : '', l.enrolled_at ? day(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date(l.enrolled_at))) : ''].filter(Boolean).join(' · '))}</small></span>
        ${gs.length ? `<select aria-label="Анги">${gs.map(g => `<option value="${g.id}">${esc([g.name, RISE_COURSES.short(g.course), whenText(g, true), g.visits ? lengthText(g) : '', seatsText(g)].filter(Boolean).join(' · '))}</option>`).join('')}</select><button type="button" class="crm-secondary" data-pick>Оруулах</button>`
          : `<em>Энэ салбарт явагдаж буй анги алга${leader() ? '' : ' — удирдлагаас анги нээхийг хүснэ үү'}.</em>${leader() ? '<button type="button" class="crm-secondary" data-newgroup>Анги нээх</button>' : ''}`}</li>`; };
    open(single ? 'Ангид оруулах уу?' : 'Ангид оруулах', single ? 'Элссэн сурагчийг одоо ангид бүртгэвэл нэвтрэх эрх нь шууд гарна.' : list.length + ' элссэн сурагч ангид ороогүй байна.',
      `<ul class="class-place-list">${list.map(row).join('')}</ul>${single ? '<button type="button" class="crm-secondary class-later" data-later>Дараа</button>' : ''}`);
    dialog.querySelectorAll('[data-pick]').forEach(b => { b.onclick = () => { const li = b.closest('[data-lead]'), g = S.groups.find(x => x.id === li.querySelector('select').value); if (g) studentForm(g, li.dataset.lead); }; });
    dialog.querySelectorAll('[data-newgroup]').forEach(b => { b.onclick = () => groupForm(null); });
    dialog.querySelector('[data-later]')?.addEventListener('click', () => dialog.close());
  }
  window.RISE_CLASS_PLACE = async leadId => {
    await load(); const l = S.leads.find(x => x.id === leadId);
    if (l && !S.taken.has(l.id) && !dialog.open && !document.querySelector('dialog[open]')) placeDialog([l], true);
  };

  function studentForm(g, preset = '') {
    const leads = S.leads.filter(l => !S.taken.has(l.id) && (l.branch_id == null || l.branch_id === g.branch_id));
    // a full class warns and still takes the person: the branch decides whether to add a chair
    const seat = seatsOf(g);
    open('Сурагч бүртгэх', [g.name, RISE_COURSES.short(g.course), whenText(g, true), g.visits ? lengthText(g) : '', seatsText(g)].filter(Boolean).join(' · '), `<form class="crm-form" novalidate>
      ${seat?.full ? `<p class="crm-pay-note" role="status">Анги дүүрсэн байна (${seat.taken}/${seat.all}). Бүртгэвэл суудлаас илүү болно.</p>` : ''}
      <section class="form-part" data-part="person"><h3>Сурагч</h3>${leads.length ? `<label>Элссэн харилцагчаас<select name="lead"><option value="">Гараар бүртгэх</option>${leads.map(l => `<option value="${l.id}">${esc([l.name, l.phone, l.course].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>` : ''}
      <div class="crm-two"><label>Овог, нэр<input name="name" required minlength="2" maxlength="120" autocomplete="off"></label><label>Утас<input name="phone" type="tel" inputmode="tel" maxlength="20" placeholder="8 оронтой"></label></div>
      <div class="crm-more" data-classes hidden><p class="crm-dialog-meta" data-noclass hidden></p><button type="button" class="crm-add" data-add-class>${PLUS}Өөр анги нэмэх</button></div>
      ${leader() ? `<label>Хариуцах менежер<select name="manager" required>${managerOptions(g.branch_id, S.me.id, 'Сонгоно уу')}</select></label>` : ''}</section>
      <section class="form-part" data-part="pay"><h3>Төлбөр</h3>
      <div class="crm-two"><label>Сургалтын нийт төлбөр<input name="fee" type="number" required min="0" step="any" inputmode="numeric" placeholder="₮"></label><label>Үлдэгдэл төлөх огноо<input name="due" type="date"></label></div>
      <div class="crm-two"><label>Одоо төлсөн<input name="paid" type="number" min="0" step="any" inputmode="numeric" placeholder="₮"></label><label>Төлсөн огноо<input name="paid_on" type="date" required max="${today()}" value="${today()}"></label></div>
      <p class="crm-dialog-meta" data-carry hidden></p>
      <label>Төлсөн арга<select name="method">${options(METHODS, 'transfer')}</select></label></section>
      ${ERROR}<button type="submit" class="save-button">Бүртгээд нэвтрэх эрх үүсгэх</button></form>`);
    const form = dialog.querySelector('form'), f = form.elements;
    // «+ Өөр анги нэмэх» (owner, 2026-12-22): any number of further classes, each only once
    const others = S.groups.filter(x => x.active && x.id !== g.id && x.branch_id === g.branch_id), moreBox = form.querySelector('[data-classes]'), addClass = form.querySelector('[data-add-class]'), noClass = form.querySelector('[data-noclass]');
    const classSelects = () => [...moreBox.querySelectorAll('select')];
    const pairClasses = () => {
      const taken = classSelects().map(s => s.value).filter(Boolean);
      classSelects().forEach(s => [...s.options].forEach(o => { o.disabled = !!o.value && o.value !== s.value && taken.includes(o.value); }));
      addClass.hidden = classSelects().length >= others.length;
    };
    const moreClass = id => {
      const row = document.createElement('div'); row.className = 'crm-more-row';
      row.innerHTML = `<select aria-label="Нэмэлт анги"><option value="">Анги сонгоно уу</option>${others.map(x => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${esc([x.name, RISE_COURSES.short(x.course), whenText(x, true), x.visits ? lengthText(x) : '', seatsText(x)].filter(Boolean).join(' · '))}</option>`).join('')}</select><button type="button" class="crm-remove" aria-label="Энэ ангийг хасах"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
      row.querySelector('button').onclick = () => { row.remove(); pairClasses(); };
      addClass.before(row); pairClasses(); return row.querySelector('select');
    };
    addClass.onclick = () => moreClass('').focus();
    moreBox.addEventListener('change', pairClasses); moreBox.hidden = !others.length; pairClasses();
    // the balance and its earlier parts come from Харилцагч; the server moves those parts into this class
    const carried = () => S.later.filter(p => f.lead?.value && p.lead_id === f.lead.value && p.approval !== 'rejected').reduce((n, p) => n + Number(p.amount), 0);
    const fromLead = l => {
      const later = carried(), owed = Number(l?.balance) || 0, carry = form.querySelector('[data-carry]'), other = RISE_COURSES.split(l?.course).filter(c => !teaches(g, c));
      f.fee.value = owed || later ? Number(l.amount || 0) + later + owed : ''; f.due.value = l?.balance_due || '';
      carry.hidden = !later; carry.textContent = 'Үлдэгдлээс төлсөн ' + money(later) + ' энэ ангид дагаж орно.';
      // several courses at once: a class for each of the others is chosen here too, their price is inside the total
      const matching = covers(l, g) ? other : [], without = matching.filter(c => !others.some(x => teaches(x, c)));
      moreBox.querySelectorAll('.crm-more-row').forEach(r => r.remove());
      const added = [];
      matching.forEach(c => { if (added.some(x => teaches(x, c))) return; const x = others.find(y => coursesOf(y).includes(c)) || others.find(y => teaches(y, c)); if (x) { added.push(x); moreClass(x.id); } });
      noClass.hidden = !without.length; noClass.textContent = without.join(', ') + ': нээлттэй анги алга, дараа оруулна.';
      moreBox.hidden = !others.length && !without.length; pairClasses();
    };
    if (f.lead) f.lead.onchange = () => { const l = leads.find(x => x.id === f.lead.value); fromLead(l); f.name.value = l?.name || ''; f.phone.value = l?.phone || ''; f.paid.value = l?.amount ?? '';
      f.paid_on.value = l?.enrolled_at ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date(l.enrolled_at)) : today();
      // a lead keeps its own manager
      if (f.manager) { f.manager.disabled = !!l?.owner_id; f.manager.value = l?.owner_id || (managersOf(g.branch_id).some(p => p.id === S.me.id) ? S.me.id : ''); } };
    if (preset && f.lead && leads.some(l => l.id === preset)) { f.lead.value = preset; f.lead.onchange(); (f.fee.value ? f.due : f.fee).focus(); }
    window.RISE_AI?.attach(form, { courses: COURSES, fill: p => {
      const digits = v => String(v || '').replace(/\D/g, ''), notes = [], same = digits(p.phone).length > 5 && leads.find(l => digits(l.phone) === digits(p.phone));
      // someone already in Харилцагч is registered from there, so their payment is not counted twice
      if (f.lead) { f.lead.value = same ? same.id : ''; f.lead.onchange(); if (same) notes.push('Харилцагчийн бүртгэлээс ' + same.name + '-г сонголоо.'); }
      if (p.name) f.name.value = p.name; if (p.phone) f.phone.value = p.phone; if (p.total_fee > 0) f.fee.value = p.total_fee; else if (!same) f.fee.value = '';
      if (p.paid > 0) f.paid.value = p.paid; if (p.paid_on && p.paid_on <= today()) f.paid_on.value = p.paid_on;
      if (p.course && !teaches(g, p.course)) notes.push('Анхаар: сургалт нь “' + p.course + '” гэж байна, энэ анги “' + coursesOf(g).join(', ') + '”.');
      return { inputs: { name: f.name, phone: f.phone, total_fee: f.fee, paid: f.paid, paid_on: f.paid_on }, notes };
    } });
    wire(form, async () => {
      const fee = number(f.fee), paid = number(f.paid) || 0; if (paid + carried() > fee) throw Error('Төлсөн дүн нийт төлбөрөөс их байна.');
      const name = f.name.value.trim(), made = await rpc('add_student', { p_name: name, p_phone: phoneOf(f.phone), p_group: g.id, p_fee: fee, p_due: f.due.value || null, p_paid: paid, p_method: f.method.value, p_lead: f.lead?.value || null, p_paid_on: f.paid_on.value, p_manager: f.manager && !f.manager.disabled ? f.manager.value : null });
      // the account exists now: a failure here must not hide its password, so it is only reported
      for (const s of classSelects().filter(x => x.value)) await rpc('save_class_member', { p_group: s.value, p_student: made.id, p_fee: 0, p_due: null, p_status: 'active' }).catch(e => { made.problem = s.selectedOptions[0].textContent + ': ' + e.message; });
      return { ...made, name };
    }, made => { credentials(made.name, made); if (made.problem) say('Нэмэлт ангид оруулж чадсангүй. ' + made.problem); });
  }
  // The password exists in readable form only here, once.
  function credentials(name, made) {
    const address = location.origin + '/staff#student';
    open('Нэвтрэх эрх бэлэн', name, `<dl class="class-login"><div><dt>Хаяг</dt><dd>${esc(address)}</dd></div><div><dt>Нэвтрэх нэр</dt><dd>${esc(made.login)}</dd></div><div><dt>Нууц үг</dt><dd>${esc(made.password)}</dd></div></dl>
      <p class="crm-dialog-meta">Нууц үг зөвхөн одоо харагдана. Сурагчид өгнө үү — анх нэвтрэхдээ өөрийн нууц үгийг тохируулна.</p><div class="crm-actions"><button type="button" class="crm-secondary" data-copy>Хуулах</button></div><button type="button" class="save-button" data-done>Сурагчид өгсөн</button>`);
    locked = true; dialog.querySelector('.dialog-close').hidden = true;
    dialog.querySelector('[data-done]').onclick = () => { locked = false; dialog.close(); };
    dialog.querySelector('[data-copy]').onclick = async e => { try { await navigator.clipboard.writeText(`THE RISE · ${name}\nХаяг: ${address}\nНэвтрэх нэр: ${made.login}\nНууц үг: ${made.password}`); e.target.textContent = 'Хуулсан'; } catch { e.target.textContent = 'Хуулж чадсангүй — гараар бичиж авна уу'; } };
  }

  // One certificate per student and group, once the final exam is passed and the tuition is paid (the server checks both).
  const CERTIFICATE = { ordered: 'Захиалсан', printing: 'Хэвлэж байна', ready: 'Авахад бэлэн', delivered: 'Гардуулсан' }, CERTIFICATE_FEE = 25000; // for one course
  function certificateHtml(m) {
    const mine = x => x.group_id === m.group_id && x.student_id === m.student_id, score = S.exams.find(mine)?.score, c = S.certificates.find(mine);
    // a second course with no price of its own waits for the tuition of the first class (save_certificate checks the same)
    const due = Number(m.fee) ? dueOf(m) : S.members.filter(x => x.student_id === m.student_id && x.status !== 'left').reduce((n, x) => n + dueOf(x), 0);
    const wait = score == null ? 'Багш төгсөлтийн шалгалтын дүн оруулсны дараа захиална.' : score < 70 ? `Төгсөлтийн шалгалт ${score} оноо. 70-аас дээш бол захиална.` : due ? `Сургалтын төлбөрийн үлдэгдэл ${money(due)} төлөгдсөний дараа захиална.` : '';
    return `<section class="class-block"><h3>Сертификат${c ? ' · ' + CERTIFICATE[c.status] : ''}</h3>${wait ? `<p class="crm-dialog-meta">${wait}</p>` : `<form class="crm-form" data-certificate novalidate>
      <div class="crm-two"><label>Хэвлэх нэр<input name="print" required minlength="3" maxlength="80" value="${esc(c?.print_name ?? m.students.name)}" autocomplete="off"></label><label>Төлөв<select name="status">${options(CERTIFICATE, c?.status || 'ordered')}</select></label></div>
      <div class="crm-two"><label>Хураамж<input name="fee" type="number" required min="0" step="any" inputmode="numeric" value="${esc(Number(c?.fee ?? CERTIFICATE_FEE * Math.max(1, coursesOf(S.groups.find(x => x.id === m.group_id)).length)))}"></label><label>Төлсөн огноо<input name="day" type="date" required max="${today()}" value="${esc(c?.paid_on || today())}"></label></div>
      <label>Арга<select name="method">${options(METHODS, c?.method || 'transfer')}</select></label>${ERROR}<button type="submit" class="crm-secondary">${c ? 'Хадгалах' : 'Сертификат захиалах'}</button></form>`}</section>`;
  }
  // what one class card shows on a computer (desk-pages.js)
  window.RISE_CLASS_DESK = id => { const g = S.groups.find(x => x.id === id); if (!g) return null; const m = membersOf(id).filter(x => x.status === 'active'), s = seatsOf(g); return { when: whenText(g, true), length: lengthText(g), branch: branchName(g.branch_id), course: RISE_COURSES.short(g.course), teachers: teacherNames(g), count: m.length, taken: s?.taken ?? m.length, seats: s?.all || 0, due: m.reduce((n, x) => n + dueOf(x), 0) }; };
  // Opened from the student card (manager-student-cards.js).
  window.RISE_OPEN_MEMBER = async (group, student) => { show(); await load(); const g = S.groups.find(x => x.id === group); if (!g) return; S.open = g.id; render(); memberDialog(g, student); };

  function memberDialog(g, id) {
    const m = membersOf(g.id).find(x => x.student_id === id); if (!m) return;
    const payments = S.payments.filter(p => p.group_id === g.id && p.student_id === id), joined = new Set(S.members.filter(x => x.student_id === id).map(x => x.group_id));
    const others = S.groups.filter(x => x.active && x.branch_id === g.branch_id && !joined.has(x.id));
    open(m.students.name, [g.name, m.students.login, ...(g.visits ? [usedOf(m) + ' / ' + g.visits + ' оролт'] : []), dueOf(m) ? 'үлдэгдэл ' + money(dueOf(m)) : 'төлбөр бүрэн'].join(' · '), `<form class="crm-form" data-info novalidate>
        <section class="form-part" data-part="person"><h3>Сурагч</h3><div class="crm-two"><label>Овог, нэр<input name="name" required minlength="2" maxlength="120" value="${esc(m.students.name)}"></label><label>Утас<input name="phone" type="tel" inputmode="tel" maxlength="20" value="${esc(m.students.phone || '')}"></label></div>
        <div class="crm-two"><label>Төлөв<select name="status">${options(MEMBER, m.status)}</select></label><label>Нэвтрэх эрх<select name="active"><option value="1">Нээлттэй</option><option value="0" ${m.students.active ? '' : 'selected'}>Хаасан</option></select></label></div>
        ${leader() ? `<label>Хариуцах менежер<select name="manager">${managerOptions(g.branch_id, m.students.manager_id, managersOf(g.branch_id).some(p => p.id === m.students.manager_id) || !m.students.manager_id ? 'Сонгоогүй' : 'Хэвээр үлдээх')}</select></label>` : ''}</section>
        <section class="form-part" data-part="pay"><h3>Төлбөр</h3><div class="crm-two"><label>Сургалтын нийт төлбөр<input name="fee" type="number" required min="0" step="any" inputmode="numeric" value="${esc(Number(m.fee))}"></label><label>Үлдэгдэл төлөх огноо<input name="due" type="date" value="${esc(m.due_date || '')}"></label></div></section>
        ${ERROR}<button type="submit" class="save-button">Хадгалах</button></form>
      <section class="class-block"><h3>Төлбөр · ${money(paidOf(m))} / ${money(m.fee)}</h3>${payments.length ? `<ul class="class-payments">${payments.map(p => `<li><span>${day(p.paid_on)} · ${esc(METHODS[p.method] || METHODS.other)}${p.note ? ' · ' + esc(p.note) : ''}${p.approval === 'pending' ? ' · Батлалт хүлээж буй' : p.approval === 'rejected' ? ' · Татгалзсан' + (p.reject_reason ? ': ' + esc(p.reject_reason) : '') : ''}</span><b>${money(p.amount)}</b>${leader() ? `<button type="button" data-remove="${p.id}" aria-label="${day(p.paid_on)} өдрийн ${money(p.amount)} төлбөрийг хасах">Хасах</button>` : ''}</li>`).join('')}</ul>` : '<p class="crm-dialog-meta">Төлбөр бүртгээгүй байна.</p>'}
        <form class="crm-form" data-pay novalidate><div class="crm-two"><label>Төлсөн дүн<input name="amount" type="number" required min="1" step="any" inputmode="numeric" placeholder="₮"></label><label>Төлсөн огноо<input name="day" type="date" required max="${today()}" value="${today()}"></label></div><div class="crm-two"><label>Арга<select name="method">${options(METHODS, 'transfer')}</select></label><label>Тайлбар<input name="note" maxlength="200" placeholder="Заавал биш"></label></div>${ERROR}<button type="submit" class="crm-secondary">Төлбөр бүртгэх</button></form></section>
      ${certificateHtml(m)}
      ${others.length ? `<section class="class-block"><h3>Өөр ангид нэмэх</h3><form class="crm-form" data-join novalidate><div class="crm-two"><label>Анги<select name="group">${others.map(o => `<option value="${o.id}">${esc([o.name, whenText(o, true), o.visits ? lengthText(o) : '', seatsText(o)].filter(Boolean).join(' · '))}</option>`).join('')}</select></label><label>Төлбөр<input name="fee" type="number" required min="0" step="any" inputmode="numeric" placeholder="₮"></label></div>${ERROR}<button type="submit" class="crm-secondary">Ангид нэмэх</button></form></section>` : ''}
      <section class="class-block"><h3>Нууц үг</h3><form class="crm-form" data-reset novalidate><p class="crm-dialog-meta">Мартсан бол шинээр үүсгэнэ. Хуучин нууц үг шууд хүчингүй болно.</p>${ERROR}<button type="submit" class="crm-secondary">Шинэ нууц үг үүсгэх</button></form></section>`);
    const again = text => { memberDialog(g, id); say(text); }, form = name => dialog.querySelector(`form[data-${name}]`);
    wire(form('info'), async f => { await rpc('update_student', { p_student: id, p_name: f.name.value.trim(), p_phone: phoneOf(f.phone), p_active: f.active.value === '1', p_manager: f.manager?.value || null }); await rpc('save_class_member', { p_group: g.id, p_student: id, p_fee: number(f.fee), p_due: f.due.value || null, p_status: f.status.value }); }, () => { dialog.close(); say('Хадгаллаа.'); });
    wire(form('pay'), f => {
      const amount = number(f.amount); if (amount > dueOf(m)) throw Error(dueOf(m) ? 'Үлдэгдэл ' + money(dueOf(m)) + ' байна. Дүнгээ шалгана уу.' : 'Төлбөр бүрэн төлөгдсөн байна.');
      return rpc('record_student_payment', { p_group: g.id, p_student: id, p_amount: amount, p_day: f.day.value, p_method: f.method.value, p_note: f.note.value.trim() || null });
    }, made => again('Төлбөр бүртгэгдлээ.' + (made?.approval === 'pending' ? ' Удирдлага батласны дараа орлогод тооцогдоно.' : '')));
    if (form('certificate')) wire(form('certificate'), f => rpc('save_certificate', { p_group: g.id, p_student: id, p_status: f.status.value, p_print_name: f.print.value.trim(), p_fee: number(f.fee), p_paid_on: f.day.value, p_method: f.method.value }), () => again('Сертификатын мэдээлэл хадгалагдлаа.'));
    if (others.length) wire(form('join'), f => rpc('save_class_member', { p_group: f.group.value, p_student: id, p_fee: number(f.fee), p_due: null, p_status: 'active' }), () => again('Ангид нэмэгдлээ.'));
    wire(form('reset'), () => rpc('reset_student_password', { p_student: id }), made => credentials(m.students.name, made));
    // First press asks, second press removes.
    dialog.querySelectorAll('[data-remove]').forEach(b => { b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Хасах уу?'; return; } b.disabled = true; try { await rpc('delete_student_payment', { p_id: b.dataset.remove }); await load(); again('Төлбөрийн бүртгэл хасагдлаа.'); window.RISE_REFRESH_REAL?.(); } catch (e) { b.disabled = false; say(e.message); } }; });
  }
})();
