// Цаг бүртгэл as a full page in the centre, with real records (owner request 2026-11-21). Staff press
// "Би ирлээ / Би явлаа" and the server clock is stored (supabase/schema.sql: public.attendance, public.punch());
// leaders also see their branch's attendance; the general director does not punch and only watches everyone.
// It replaces the earlier presentation-only popover (manager pages) and the browser-only log (teacher page);
// leave requests keep their existing views, which load from the server through manager-leave-store.js.
(() => {
  const teacher = document.body.classList.contains('teacher-page');
  const host = teacher ? document.querySelector('.teacher-main') : document.querySelector('#hub-profile');
  const trigger = () => document.querySelector(teacher ? '#teacher-time-toggle' : '#attendance-toggle');
  if (!host) return;

  // ───────────── helpers
  const ZONE = 'Asia/Ulaanbaatar';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(new Date());
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const weekday = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const _F_clock18=new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }),clock = iso => iso ? _F_clock18.format(new Date(iso)) : '— : —';
  const DAYS = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням'];
  const dayTitle = d => { const [y, m, dd] = d.split('-').map(Number); return `${y} оны ${m} сарын ${dd}, ${DAYS[weekday(d)]}`; };
  const shortDay = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8))} ${DAYS[weekday(d)].slice(0, 2)}`;
  const minutes = (r, d) => !r?.check_in ? 0 : Math.max(0, Math.round(((r.check_out ? Date.parse(r.check_out) : d === today() ? Date.now() : Date.parse(r.check_in)) - Date.parse(r.check_in)) / 60000));
  const hm = n => n ? `${Math.floor(n / 60)} ц ${n % 60} мин` : '—';
  const short = name => String(name || '').replace(/^Салбар\s*\d+\s*·\s*/, '').trim();
  const initials = name => short(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const ROLE = { general_director: 'Ерөнхий захирал', branch_director: 'Салбарын захирал', senior_manager: 'Ахлах менежер', manager: 'Менежер', teacher: 'Багш' };
  // iCloud Private Relay / VPN exits (same blocks as private.relay_net in supabase/schema.sql): never an office line
  const RELAY = ['104.28.', '140.248.', '146.75.', '172.224.', '172.225.', '172.226.', '2606:54c0:', '2606:54c3:', '2a02:26f7:', '2a04:4e41:', '2a09:bac2:', '2a09:bac3:'];
  const isRelay = net => RELAY.some(p => String(net).toLowerCase().startsWith(p));
  const RELAY_HELP = 'Утас тань iCloud Private Relay (эсвэл VPN)-ээр орж байна. Settings → Wi-Fi → ажлын сүлжээний (i) → «Limit IP Address Tracking»-ийг унтраагаад цагаа бүртгүүлнэ үү.';
  const range = p => { const t = today(); return p === 'day' ? [t, t] : p === 'week' ? [addDays(t, -weekday(t)), t] : [t.slice(0, 8) + '01', t]; };
  // leaders' report: any month, up to today (owner request 2026-12-18: salary is counted per month)
  const monthEnd = m => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); };
  const teamRange = () => S.teamPeriod === 'month' ? [S.month + '-01', monthEnd(S.month) < today() ? monthEnd(S.month) : today()] : range(S.teamPeriod);
  const MONTHS = ['1-р сар', '2-р сар', '3-р сар', '4-р сар', '5-р сар', '6-р сар', '7-р сар', '8-р сар', '9-р сар', '10-р сар', '11-р сар', '12-р сар'];
  const monthTitle = m => `${m.slice(0, 4)} оны ${MONTHS[Number(m.slice(5, 7)) - 1]}`;
  // late / early against the branch's working hours (public.branches.work_start/work_end; 09:00–18:00 until set)
  const toMin = hhmm => { const [h, m] = String(hhmm || '').split(':').map(Number); return h * 60 + (m || 0); };
  const hoursOf = id => { const b = S.allBranches.find(x => x.id === id); return { start: String(b?.work_start || '09:00').slice(0, 5), end: String(b?.work_end || '18:00').slice(0, 5) }; };
  const lateMin = (r, b) => r?.check_in ? Math.max(0, toMin(clock(r.check_in)) - toMin(hoursOf(b).start)) : 0;
  const earlyMin = (r, b) => r?.check_out ? Math.max(0, toMin(hoursOf(b).end) - toMin(clock(r.check_out))) : 0;
  const noOut = r => !!r?.check_in && !r.check_out && r.day < today();
  const daysBetween = (from, to) => { const out = []; for (let d = to; d >= from; d = addDays(d, -1)) out.push(d); return out; };
  function stats(rows, branch) {
    const came = rows.filter(r => r.check_in), late = came.filter(r => lateMin(r, r.branch_id ?? branch) > 0), early = came.filter(r => earlyMin(r, r.branch_id ?? branch) > 0);
    return { days: came.length, total: came.reduce((n, r) => n + minutes(r, r.day), 0), late: late.length, lateMin: late.reduce((n, r) => n + lateMin(r, r.branch_id ?? branch), 0),
      early: early.length, earlyMin: early.reduce((n, r) => n + earlyMin(r, r.branch_id ?? branch), 0), noOut: came.filter(noOut).length };
  }
  const minText = n => n >= 60 ? `${Math.floor(n / 60)} ц ${n % 60} мин` : `${n} мин`;
  const hoursNum = n => (n / 60).toFixed(2);
  // Excel opens UTF-8 CSV with a BOM; the file stays on the leader's computer
  function download(name, rows) {
    const cell = v => { const t = String(v ?? ''); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ───────────── page
  const page = document.createElement('section');
  page.className = 'att-page'; page.hidden = true; page.setAttribute('aria-label', 'Цаг бүртгэл');
  host.append(page);
  const S = { me: null, tab: 'mine', period: 'day', teamPeriod: 'day', branch: '', mine: [], team: [], people: [], problem: '', busy: false, note: '', office: null, offices: [], branches: [], allBranches: [], month: today().slice(0, 7), person: null, hoursNote: '' };
  const lvl = () => S.me?.level ?? 0;
  const LOCAL_TABS = ['leave', 'approvals']; // these views load their own data (manager-leave-store.js), not attendance
  // views borrowed from the old popover; kept by reference because every render replaces the page's markup
  let leaveView = null, approvalView = null, teacherCurrent = [];

  function show() {
    if (teacher) {
      host.querySelector('#teacher-content')?.setAttribute('hidden', '');
      host.querySelector('.teacher-page-head')?.setAttribute('hidden', '');
      // the teacher menu marks its open item with aria-current="page"; remember it so closing can give it back
      if (trigger()?.getAttribute('aria-current') !== 'page') teacherCurrent = [...document.querySelectorAll('.teacher-nav [aria-current=page]')];
      teacherCurrent.forEach(b => b.removeAttribute('aria-current'));
      trigger()?.setAttribute('aria-current', 'page');
    } else {
      if (typeof workspaceSelect === 'function') workspaceSelect('profile');
      host.querySelectorAll(':scope > .ai-home, :scope > .file-home, :scope > .crm-home').forEach(x => { x.hidden = true; });
      document.querySelectorAll('.figma-menu button').forEach(b => b.setAttribute('aria-selected', String(b === trigger())));
    }
    page.hidden = false;
    load();
  }
  function hide() {
    if (page.hidden) return;
    page.hidden = true;
    if (teacher) {
      host.querySelector('#teacher-content')?.removeAttribute('hidden'); host.querySelector('.teacher-page-head')?.removeAttribute('hidden');
      trigger()?.removeAttribute('aria-current');
      teacherCurrent.forEach(b => { if (b.isConnected) b.setAttribute('aria-current', 'page'); }); teacherCurrent = [];
    } else trigger()?.setAttribute('aria-selected', 'false');
  }
  // the menu item opens this page instead of the old popover / dialog
  document.addEventListener('click', e => {
    const t = trigger();
    if (t && t.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); show(); return; }
    if (teacher && e.target.closest('.teacher-nav button, .teacher-brand, [data-teacher-notices], .teacher-notifications')) hide();
  }, true);
  if (!teacher && typeof workspaceSelect === 'function') {
    const previous = workspaceSelect;
    workspaceSelect = function (key) { const r = previous.apply(this, arguments); page.hidden = true; trigger()?.setAttribute('aria-selected', 'false'); return r; };
    if (typeof selectHub !== 'undefined') selectHub = workspaceSelect;
  }

  // ───────────── data
  async function load() {
    if (!window.RISE) { S.problem = 'offline'; return render(); }
    try {
      S.me = S.me || await RISE.profile();
      if (!S.me) { S.problem = 'session'; return render(); }
      if (lvl() >= 4 && S.tab === 'mine') S.tab = 'team'; else if (S.tab === 'team' && lvl() < 2) S.tab = 'mine';
      S.problem = '';
      if (S.tab === 'mine') await Promise.all([loadMine(), loadOffice()]); else if (S.tab === 'team') await Promise.all([loadTeam(), loadOffice()]);
    } catch (e) { console.error(e); S.problem = 'offline'; }
    render();
  }
  async function loadMine() {
    const [from] = range('month'), start = from < addDays(today(), -weekday(today())) ? from : addDays(today(), -weekday(today()));
    const { data, error } = await RISE.sb.from('attendance').select('*').eq('user_id', S.me.id).gte('day', start).lte('day', today()).order('day', { ascending: false });
    if (error) throw error; S.mine = data || [];
  }
  // Office internet: once a branch has registered its connection, arrival and departure count only from there (the
  // server checks it in punch()). Nothing is shown while the server does not answer.
  async function loadOffice() {
    const status = await RISE.sb.rpc('office_status'); S.office = status.error ? null : status.data;
    if (S.tab !== 'team' || !S.office) return;
    const [nets, branches] = await Promise.all([RISE.sb.from('office_networks').select('*').order('created_at'), RISE.sb.from('branches').select('*').order('id')]);
    S.offices = nets.data || []; S.branches = (branches.data || []).filter(b => b.active !== false && (lvl() >= 4 || b.id === S.me.branch_id));
  }
  async function office(work, done) {
    if (S.busy) return; S.busy = true; render();
    const { error } = await work();
    S.busy = false; S.officeNote = error ? error.message || 'Хадгалж чадсангүй.' : done;
    await load();
  }
  async function loadTeam() {
    const [from, to] = teamRange();
    const [people, rows, branches] = await Promise.all([
      RISE.sb.from('profiles').select('id,display_name,role,level,branch_id,active,hidden').eq('active', true),
      RISE.sb.from('attendance').select('*').gte('day', from).lte('day', to).order('day', { ascending: false }).limit(5000),
      RISE.sb.from('branches').select('*').order('id')
    ]);
    if (rows.error) throw rows.error;
    S.allBranches = branches.data || [];
    S.people = (people.data || []).filter(p => !p.hidden && p.id !== S.me.id && p.level < 4 && (lvl() >= 4 || (p.branch_id === S.me.branch_id && p.level < lvl())));
    S.team = rows.data || [];
  }
  async function punch(kind) {
    if (S.busy) return; S.busy = true; render();
    const { data, error } = await RISE.sb.rpc('punch', { p_kind: kind });
    await loadOffice().catch(() => {}); S.busy = false;
    if (error) { S.note = error.message || 'Бүртгэж чадсангүй.'; render(); return; }
    S.note = kind === 'in' ? 'Ирсэн цаг бүртгэгдлээ.' : 'Явсан цаг бүртгэгдлээ.';
    S.mine = [data, ...S.mine.filter(r => r.day !== data.day)];
    if (typeof toast === 'function') toast(S.note);
    render();
  }

  // ───────────── views
  function render() {
    const tabs = [lvl() < 4 && ['mine', 'Миний цаг'], lvl() >= 2 && ['team', lvl() >= 4 ? 'Ажилтнуудын ирц' : 'Багийн ирц'], leaveAvailable() && ['leave', teacher ? 'Чөлөө, сурагчийн хүсэлт' : 'Чөлөөний хүсэлт'], approvalsAvailable() && ['approvals', 'Ирсэн хүсэлтүүд']].filter(Boolean);
    const body = S.tab === 'leave' ? '<div class="att-leave"></div>' : S.tab === 'approvals' ? '<div class="att-approvals"></div>'
      : S.problem ? problemHtml() : !S.me ? '<p class="att-empty">Ачаалж байна…</p>' : S.tab === 'team' ? (S.person && S.people.some(p => p.id === S.person) ? personHtml() : teamHtml()) : mineHtml();
    page.innerHTML = `<header class="att-head"><div><span class="att-eyebrow">${lvl() >= 4 || S.tab === 'team' || S.tab === 'approvals' ? 'Ирцийн хяналт' : 'Миний ажлын цаг'}</span><h1>Цаг бүртгэл</h1><p>${esc(dayTitle(today()))}</p></div>
      ${tabs.length > 1 ? `<div class="att-pills" role="group" aria-label="Цаг бүртгэлийн хэсэг">${tabs.map(([k, t]) => `<button type="button" data-tab="${k}" aria-pressed="${S.tab === k}">${t}</button>`).join('')}</div>` : ''}</header>
      <div class="att-body">${body}</div>`;
    // on a phone the tabs scroll sideways: the chosen one is brought into view
    page.querySelectorAll('.att-pills').forEach(t => { const b = t.querySelector('[aria-pressed=true]'); if (b && t.scrollWidth > t.clientWidth) t.scrollLeft += b.getBoundingClientRect().left - t.getBoundingClientRect().left - (t.clientWidth - b.offsetWidth) / 2; });
    page.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; S.note = S.officeNote = S.hoursNote = ''; S.person = null; if (LOCAL_TABS.includes(S.tab)) render(); else load(); });
    page.querySelector('[data-act=retry]')?.addEventListener('click', load);
    page.querySelector('[data-act=signin]')?.addEventListener('click', () => { try { localStorage.removeItem('rise-auth'); ['rise-demo-name', 'rise-demo-level', 'rise-demo-new-login'].forEach(k => sessionStorage.removeItem(k)); } catch {} location.href = 'staff.html'; });
    page.querySelectorAll('[data-punch]').forEach(b => b.onclick = () => punch(b.dataset.punch));
    page.querySelectorAll('[data-period]').forEach(b => b.onclick = () => { S.period = b.dataset.period; render(); });
    page.querySelectorAll('[data-team-period]').forEach(b => b.onclick = () => { S.teamPeriod = b.dataset.teamPeriod; load(); });
    const mon = page.querySelector('[data-month]'); if (mon) mon.onchange = () => { if (/^\d{4}-\d{2}$/.test(mon.value) && mon.value <= today().slice(0, 7)) { S.month = mon.value; S.teamPeriod = 'month'; load(); } };
    page.querySelectorAll('[data-person]').forEach(b => b.onclick = () => { S.person = b.dataset.person; page.scrollTop = 0; if (S.teamPeriod === 'day') { S.teamPeriod = 'month'; S.month = today().slice(0, 7); load(); } else render(); });
    page.querySelector('[data-act=back]')?.addEventListener('click', () => { S.person = null; render(); });
    page.querySelector('[data-act=csv-sum]')?.addEventListener('click', csvSummary);
    page.querySelector('[data-act=csv-days]')?.addEventListener('click', () => csvDays(S.person ? [S.person] : null));
    page.querySelectorAll('[data-hours-save]').forEach(b => b.onclick = async () => {
      const id = Number(b.dataset.hoursSave), box = b.closest('li'), start = box.querySelector('[data-h=start]').value, end = box.querySelector('[data-h=end]').value;
      if (S.busy) return; S.busy = true; render();
      const { error } = await RISE.sb.rpc('set_branch_hours', { p_branch: id, p_start: start, p_end: end });
      S.busy = false; S.hoursNote = error ? (/set_branch_hours|function/i.test(error.message || '') ? 'Ажлын цаг хадгалах шинэчлэл серверт хараахан ороогүй байна.' : error.message || 'Хадгалж чадсангүй.') : 'Ажлын цаг хадгалагдлаа.';
      await load();
    });
    const br = page.querySelector('[data-branch]'); if (br) br.onchange = () => { S.branch = br.value; render(); };
    page.querySelector('[data-act=refresh]')?.addEventListener('click', load);
    page.querySelector('[data-act=office-add]')?.addEventListener('click', () => {
      const branch = Number(page.querySelector('[data-office-branch]')?.value || S.branches[0]?.id), name = S.branches.find(b => b.id === branch)?.name || '';
      if (confirm(`Та яг одоо ${name}-ийн ажлын интернэтэд (Wi-Fi эсвэл кабель) холбогдсон уу?\n\nБүртгэсний дараа ${name}-ийн ажилтнууд зөвхөн энэ интернэтээр цагаа бүртгүүлнэ.`)) office(() => RISE.sb.rpc('save_office_network', { p_branch: branch }), name + '-ийн ажлын интернэт бүртгэгдлээ.');
    });
    page.querySelectorAll('[data-office-remove]').forEach(b => b.onclick = () => { if (confirm('Энэ интернэтийг хасах уу?')) office(() => RISE.sb.rpc('delete_office_network', { p_id: b.dataset.officeRemove }), 'Интернэтийг хаслаа.'); });
    if (S.tab === 'leave') mountLeave(page.querySelector('.att-leave'));
    if (S.tab === 'approvals') mountApprovals(page.querySelector('.att-approvals'));
  }
  const problemHtml = () => S.problem === 'session'
    ? '<div class="att-empty"><strong>Нэвтрэх хугацаа дууссан</strong><span>Цаг бүртгүүлэхийн тулд дахин нэвтэрнэ үү.</span><button type="button" class="att-btn dark" data-act="signin">Дахин нэвтрэх</button></div>'
    : '<div class="att-empty"><strong>Мэдээллийг ачаалж чадсангүй</strong><span>Интернэт холболтоо шалгаад дахин оролдоно уу.</span><button type="button" class="att-btn" data-act="retry">Дахин оролдох</button></div>';

  function mineHtml() {
    const t = today(), row = S.mine.find(r => r.day === t), [from] = range(S.period), rows = S.mine.filter(r => r.day >= from);
    const total = rows.reduce((n, r) => n + minutes(r, r.day), 0), days = rows.filter(r => r.check_in).length;
    const status = !row ? 'Өнөөдөр ирц бүртгүүлээгүй байна.' : !row.check_out ? `Ажил дээр · ${hm(minutes(row, t))}` : `Өнөөдөр ${hm(minutes(row, t))} ажилласан.`;
    return `<section class="att-card att-today">
        <div class="att-clock"><div><span>Ирсэн цаг</span><strong>${clock(row?.check_in)}</strong></div><div><span>Явсан цаг</span><strong>${clock(row?.check_out)}</strong></div></div>
        <p class="att-status">${esc(S.note || status)}</p>
        ${S.office?.required && (S.office.here || !S.note) ? `<p class="att-net${S.office.here ? ' on' : ''}">${S.office.here ? 'Ажлын интернэтэд холбогдсон.' : S.office.relay ? RELAY_HELP : 'Ажлын интернэтэд холбогдоогүй байна. Ажлын Wi-Fi эсвэл кабельд холбогдоод цагаа бүртгүүлнэ үү.'}</p>` : ''}
        <div class="att-actions"><button type="button" class="att-btn dark" data-punch="in" ${row?.check_in || S.busy ? 'disabled' : ''}>Би ирлээ</button><button type="button" class="att-btn" data-punch="out" ${!row?.check_in || S.busy ? 'disabled' : ''}>Би явлаа</button></div>
      </section>
      <div class="att-row"><div class="att-pills" role="group" aria-label="Хугацаа">${[['day', 'Өнөөдөр'], ['week', '7 хоног'], ['month', 'Энэ сар']].map(([k, t]) => `<button type="button" data-period="${k}" aria-pressed="${S.period === k}">${t}</button>`).join('')}</div></div>
      <div class="att-kpis"><article><span>Нийт ажилласан</span><strong>${hm(total)}</strong></article><article><span>Ирсэн өдөр</span><strong>${days} өдөр</strong></article></div>
      <section class="att-card"><div class="att-table" role="table" aria-label="Цагийн бүртгэл"><div class="att-tr att-th" role="row"><span>Огноо</span><span>Ирсэн</span><span>Явсан</span><span>Нийт</span></div>
        ${rows.length ? rows.map(r => `<div class="att-tr" role="row"><span>${esc(shortDay(r.day))}</span><span>${clock(r.check_in)}</span><span>${r.check_out ? clock(r.check_out) : r.day === t ? 'Ажил дээр' : 'Бүртгээгүй'}</span><span>${hm(minutes(r, r.day))}</span></div>`).join('') : '<p class="att-empty">Энэ хугацаанд бүртгэл алга.</p>'}</div></section>`;
  }

  // period pills + month picker, shared by the team list and one person's page
  function periodBar(extra) {
    const period = S.teamPeriod, max = today().slice(0, 7);
    return `<div class="att-row"><div class="att-pills" role="group" aria-label="Хугацаа">${[['day', 'Өнөөдөр'], ['week', '7 хоног'], ['month', 'Сар']].map(([k, x]) => `<button type="button" data-team-period="${k}" aria-pressed="${period === k}">${x}</button>`).join('')}</div>
        ${period === 'month' ? `<input type="month" data-month value="${S.month}" max="${max}" aria-label="Сар сонгох">` : ''}
        <span class="att-grow"></span>${extra || ''}<button type="button" class="att-btn small" data-act="refresh">Шинэчлэх</button></div>`;
  }
  const periodTitle = () => { const [from, to] = teamRange(); return S.teamPeriod === 'month' ? monthTitle(S.month) : from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`; };
  const whoHtml = (p, gd) => `<span class="att-who"><i data-staff-face="${esc(p.id || '')}">${esc(initials(p.display_name))}</i><span><strong>${esc(short(p.display_name))}</strong><small>${esc(ROLE[p.role] || '')}${gd && p.branch_id ? ' · Салбар ' + p.branch_id : ''}</small></span></span>`;
  const visiblePeople = () => S.people.filter(p => !S.branch || String(p.branch_id) === S.branch)
    .sort((a, b) => (a.branch_id || 0) - (b.branch_id || 0) || b.level - a.level || String(a.display_name).localeCompare(String(b.display_name), 'mn'));

  function teamHtml() {
    const t = today(), gd = lvl() >= 4, period = S.teamPeriod, people = visiblePeople();
    const rowsOf = id => S.team.filter(r => r.user_id === id), todayOf = id => S.team.find(r => r.user_id === id && r.day === t);
    const here = people.filter(p => todayOf(p.id)?.check_in && !todayOf(p.id)?.check_out).length, left = people.filter(p => todayOf(p.id)?.check_out).length, absent = people.length - here - left;
    const state = r => !r?.check_in ? '<span class="att-tag">Ирээгүй</span>' : !r.check_out ? '<span class="att-tag on">Ажил дээр</span>' : '<span class="att-tag off">Явсан</span>';
    const lateTag = (r, p) => { const n = lateMin(r, r?.branch_id ?? p.branch_id); return n ? `<span class="att-tag late">${minText(n)} хоцорсон</span>` : state(r); };
    const day = period === 'day';
    const head = day ? '<span>Ажилтан</span><span>Ирсэн</span><span>Явсан</span><span>Төлөв</span>'
      : '<span>Ажилтан</span><span>Ирсэн өдөр</span><span>Ажилласан</span><span>Хоцорсон</span><span>Эрт явсан</span><span>Явсныг бүртгээгүй</span>';
    const line = p => { const now = todayOf(p.id);
      if (day) return `<button type="button" class="att-tr att-link" role="row" data-person="${p.id}">${whoHtml(p, gd)}<span>${clock(now?.check_in)}</span><span>${clock(now?.check_out)}</span><span>${lateTag(now, p)}</span></button>`;
      const x = stats(rowsOf(p.id), p.branch_id);
      return `<button type="button" class="att-tr att-link" role="row" data-person="${p.id}">${whoHtml(p, gd)}<span>${x.days} өдөр</span><span>${hm(x.total)}</span><span>${x.late ? `<b class="warn">${x.late} удаа</b><small>${minText(x.lateMin)}</small>` : '—'}</span><span>${x.early ? `${x.early} удаа<small>${minText(x.earlyMin)}</small>` : '—'}</span><span>${x.noOut ? `<b class="warn">${x.noOut} өдөр</b>` : '—'}</span></button>`; };
    const all = stats(S.team.filter(r => people.some(p => p.id === r.user_id)));
    const kpis = day ? `<div class="att-kpis three"><article><span>Ажил дээр</span><strong>${here}</strong></article><article><span>Явсан</span><strong>${left}</strong></article><article><span>Ирээгүй</span><strong>${absent}</strong></article></div>`
      : `<div class="att-kpis four"><article><span>Нийт ажилласан</span><strong>${hm(all.total)}</strong></article><article><span>Ирсэн өдөр (нийт)</span><strong>${all.days}</strong></article><article><span>Хоцролт</span><strong>${all.late} удаа</strong></article><article><span>Явсныг бүртгээгүй</span><strong>${all.noOut}</strong></article></div>`;
    const branchSel = gd ? `<select data-branch aria-label="Салбар"><option value="">Бүх салбар</option>${[...new Set(S.people.map(p => p.branch_id).filter(Boolean))].sort((a, b) => a - b).map(b => `<option value="${b}" ${S.branch === String(b) ? 'selected' : ''}>Салбар ${b}</option>`).join('')}</select>` : '';
    return `${periodBar(branchSel)}${kpis}
      <section class="att-card"><div class="att-card-head"><h2>${esc(periodTitle())}</h2><span class="att-grow"></span>
          ${day ? '' : '<button type="button" class="att-btn small" data-act="csv-sum">Нэгтгэл татах</button>'}<button type="button" class="att-btn small" data-act="csv-days">Өдрөөр татах</button></div>
        <p class="att-hint">Ажилтны нэр дээр дарж өдөр бүрийн ирсэн, явсан цагийг харна.</p>
        <div class="att-table team${day ? '' : ' sum'}" role="table" aria-label="Ажилтнуудын ирц"><div class="att-tr att-th" role="row">${head}</div>
        ${people.length ? people.map(line).join('') : '<p class="att-empty">Ажилтан олдсонгүй.</p>'}</div></section>${hoursHtml()}${officeHtml()}`;
  }

  // one person: every day of the period with arrival, departure, hours worked and lateness
  function personHtml() {
    const p = S.people.find(x => x.id === S.person), gd = lvl() >= 4, [from, to] = teamRange(), t = today();
    const rows = S.team.filter(r => r.user_id === p.id), byDay = new Map(rows.map(r => [r.day, r])), x = stats(rows, p.branch_id), h = hoursOf(p.branch_id);
    const note = (r, d) => { if (!r?.check_in) return `<span class="att-tag">${d === t ? 'Ирээгүй' : 'Бүртгэлгүй'}</span>`;
      const b = r.branch_id ?? p.branch_id, l = lateMin(r, b), e = earlyMin(r, b), out = [];
      if (l) out.push(`<span class="att-tag late">${minText(l)} хоцорсон</span>`); if (e) out.push(`<span class="att-tag">${minText(e)} эрт явсан</span>`);
      if (noOut(r)) out.push('<span class="att-tag late">Явсныг бүртгээгүй</span>'); if (!r.check_out && d === t) out.push('<span class="att-tag on">Ажил дээр</span>');
      return out.join('') || '<span class="att-tag off">Хэвийн</span>'; };
    return `<div class="att-row"><button type="button" class="att-btn small" data-act="back">← Бүх ажилтан</button></div>
      <section class="att-card att-person">${whoHtml(p, gd)}<span class="att-hint">Ажлын цаг ${h.start}–${h.end}</span></section>
      ${periodBar()}
      <div class="att-kpis four"><article><span>Ирсэн өдөр</span><strong>${x.days} өдөр</strong></article><article><span>Нийт ажилласан</span><strong>${hm(x.total)}</strong></article>
        <article><span>Хоцорсон</span><strong>${x.late} удаа</strong><small>${x.late ? minText(x.lateMin) : ''}</small></article><article><span>Эрт явсан / бүртгээгүй</span><strong>${x.early} / ${x.noOut}</strong></article></div>
      <section class="att-card"><div class="att-card-head"><h2>${esc(periodTitle())}</h2><span class="att-grow"></span><button type="button" class="att-btn small" data-act="csv-days">Excel татах</button></div>
        <div class="att-table person" role="table" aria-label="Өдөр бүрийн ирц"><div class="att-tr att-th" role="row"><span>Огноо</span><span>Ирсэн</span><span>Явсан</span><span>Ажилласан</span><span>Тэмдэглэл</span></div>
        ${daysBetween(from, to).map(d => { const r = byDay.get(d); return `<div class="att-tr${r?.check_in ? '' : ' muted'}" role="row"><span>${esc(shortDay(d))}</span><span>${r?.check_in ? clock(r.check_in) : '—'}</span><span>${r?.check_out ? clock(r.check_out) : '—'}</span><span>${r?.check_in ? hm(minutes(r, d)) : '—'}</span><span class="att-notes">${note(r, d)}</span></div>`; }).join('')}</div></section>`;
  }

  // working hours per branch: branch directors their own, the general director every branch
  function hoursHtml() {
    if (lvl() < 3) return '';
    const list = S.allBranches.filter(b => b.active !== false && (lvl() >= 4 || b.id === S.me.branch_id));
    if (!list.length) return '';
    return `<section class="att-card att-office att-hours" aria-label="Ажлын цаг"><h2>Ажлын цаг</h2>
        <p>Хоцролт болон эрт явсныг энэ цагаар тооцно.</p>
        <ul>${list.map(b => { const h = hoursOf(b.id); return `<li><span>${esc(b.name)}</span><label>Эхлэх<input type="time" data-h="start" value="${h.start}"></label><label>Тарах<input type="time" data-h="end" value="${h.end}"></label><button type="button" class="att-btn small" data-hours-save="${b.id}" ${S.busy ? 'disabled' : ''}>Хадгалах</button></li>`; }).join('')}</ul>
        ${S.hoursNote ? `<p role="status">${esc(S.hoursNote)}</p>` : ''}</section>`;
  }

  const fileTag = () => S.teamPeriod === 'month' ? S.month : teamRange().join('_');
  const branchName = id => S.allBranches.find(b => b.id === id)?.name || (id ? 'Салбар ' + id : '');
  function csvSummary() {
    const rows = [['Ажилтан', 'Албан тушаал', 'Салбар', 'Ирсэн өдөр', 'Ажилласан цаг', 'Хоцорсон (удаа)', 'Хоцорсон (мин)', 'Эрт явсан (удаа)', 'Эрт явсан (мин)', 'Явсныг бүртгээгүй (өдөр)']];
    visiblePeople().forEach(p => { const x = stats(S.team.filter(r => r.user_id === p.id), p.branch_id);
      rows.push([short(p.display_name), ROLE[p.role] || '', branchName(p.branch_id), x.days, hoursNum(x.total), x.late, x.lateMin, x.early, x.earlyMin, x.noOut]); });
    download(`ирц-нэгтгэл-${fileTag()}.csv`, rows);
  }
  function csvDays(ids) {
    const [from, to] = teamRange(), people = ids ? S.people.filter(p => ids.includes(p.id)) : visiblePeople();
    const rows = [['Ажилтан', 'Салбар', 'Огноо', 'Ирсэн', 'Явсан', 'Ажилласан цаг', 'Хоцорсон (мин)', 'Эрт явсан (мин)', 'Тэмдэглэл']];
    people.forEach(p => daysBetween(from, to).reverse().forEach(d => { const r = S.team.find(x => x.user_id === p.id && x.day === d), b = r?.branch_id ?? p.branch_id;
      rows.push([short(p.display_name), branchName(p.branch_id), d, r?.check_in ? clock(r.check_in) : '', r?.check_out ? clock(r.check_out) : '', r?.check_in ? hoursNum(minutes(r, d)) : '',
        r?.check_in ? lateMin(r, b) : '', r?.check_out ? earlyMin(r, b) : '', !r?.check_in ? 'Бүртгэлгүй' : noOut(r) ? 'Явсныг бүртгээгүй' : '']); }));
    download(`ирц-${ids?.length === 1 ? short(people[0]?.display_name).replace(/\s+/g, '-') + '-' : ''}${fileTag()}.csv`, rows);
  }

  function officeHtml() {
    if (!S.office || !S.branches.length) return '';
    const _F_on193=new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }),on = iso => _F_on193.format(new Date(iso)).replaceAll('-', '.');
    const who = id => id === S.me.id ? 'Та' : short(S.people.find(p => p.id === id)?.display_name) || 'Удирдлага', branch = id => S.branches.find(b => b.id === id)?.name || 'Салбар ' + id;
    const open = S.branches.filter(b => !S.offices.some(o => o.branch_id === b.id)).map(b => b.name);
    return `<section class="att-card att-office" aria-label="Ажлын интернэт"><h2>Ажлын интернэт</h2>
        <p>${open.length ? esc(open.join(', ')) + ' одоогоор хаанаас ч цагаа бүртгүүлж болно. ' : ''}Ажлын интернэтийг бүртгэвэл ажилтнууд зөвхөн тэр интернэтээр (Wi-Fi болон кабель хоёулаа) цагаа бүртгүүлнэ. Интернэт солигдвол дахин бүртгэнэ.</p>
        ${S.offices.length ? `<ul>${S.offices.map(o => `<li><span>${esc(branch(o.branch_id))}<small>${esc(who(o.added_by))} бүртгэсэн · ${on(o.created_at)} · ${esc(String(o.net).replace(/\/\d+$/, ''))}${isRelay(o.net) ? ' · iCloud Private Relay-ийн хаяг, хасна уу' : ''}</small></span><button type="button" class="att-btn small" data-office-remove="${o.id}" ${S.busy ? 'disabled' : ''}>Хасах</button></li>`).join('')}</ul>` : ''}
        <div class="att-row">${S.branches.length > 1 ? `<select data-office-branch aria-label="Аль салбарын интернэт">${S.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select>` : ''}<button type="button" class="att-btn" data-act="office-add" ${S.busy ? 'disabled' : ''}>Энэ интернэтийг бүртгэх</button></div>
        ${S.office.relay ? `<p role="status">${esc(RELAY_HELP.replace('цагаа бүртгүүлнэ үү', 'бүртгэнэ үү, эсвэл компьютерээс бүртгэнэ үү'))}</p>` : ''}
        ${S.officeNote ? `<p role="status">${esc(S.officeNote)}</p>` : ''}</section>`;
  }

  // leave requests: the manager pages keep their existing views (own requests; directors also decide incoming ones),
  // the teacher page its existing dialog. Their data comes from the server through manager-leave-store.js.
  function leaveAvailable() { return teacher ? !!trigger() : !!(leaveView || document.querySelector('#attendance-leave-view')); }
  function approvalsAvailable() { return !teacher && !!(approvalView || document.querySelector('#attendance-popover .attendance-approval-view')); }
  function mountApprovals(box) {
    approvalView = approvalView || document.querySelector('#attendance-popover .attendance-approval-view');
    const open = document.querySelector('#attendance-popover .attendance-mode-tabs [data-mode=approvals]');
    if (!box || !approvalView) return;
    box.append(approvalView);
    if (open?.onclick) open.onclick(); else approvalView.hidden = false; // draws the queue (manager-director-views.js)
  }
  function mountLeave(box) {
    if (!box) return;
    if (!teacher) { leaveView = leaveView || document.querySelector('#attendance-leave-view'); if (!leaveView) return; leaveView.hidden = false; box.append(leaveView); window.RISE_LEAVES?.refresh?.(); return; }
    box.innerHTML = '<div class="att-empty"><strong>Чөлөө ба сурагчийн хүсэлт</strong><span>Өөрийн чөлөө хүсэх, сурагчдын хүсэлтийг шийдвэрлэх цонхыг нээнэ.</span><div class="att-actions"><button type="button" class="att-btn dark" data-old="leave">Чөлөө хүсэх</button><button type="button" class="att-btn" data-old="students">Сурагчийн хүсэлт</button></div></div>';
    box.querySelectorAll('[data-old]').forEach(b => b.onclick = () => { const t = trigger(); t?.onclick?.(); requestAnimationFrame(() => document.querySelector(`[data-support-tab="${b.dataset.old}"]`)?.click()); });
  }

  // ───────────── morning question (owner request 2026-12-21): on a working day, the first time a staff member opens
  // their dashboard and has not checked in yet, ask whether to check in; «Тийм» opens this page.
  // Not asked: the general director (does not punch), Sunday and fixed public holidays (Saturday is a workday, owner 2026-12-21), after the branch's
  // work end, on a day of approved leave, or again after «Дараа» that day on that browser.
  const HOLIDAYS = ['01-01', '03-08', '06-01', '07-11', '07-12', '07-13', '07-14', '07-15', '11-26', '12-29'];
  const workday = d => weekday(d) < 6 && !HOLIDAYS.includes(d.slice(5));
  const nowMin = () => toMin(clock(new Date().toISOString()));
  async function askCheckIn() {
    if (!window.RISE?.sb) return;
    const d = today();
    if (!workday(d)) return;
    const me = S.me || await RISE.profile();
    if (!me || (me.level ?? 0) >= 4) return;
    S.me = me;
    const key = `rise-checkin-asked:${me.id}:${d}`;
    try { if (localStorage.getItem(key)) return; } catch {}
    const [att, leave, branch] = await Promise.all([
      RISE.sb.from('attendance').select('check_in').eq('user_id', me.id).eq('day', d).maybeSingle(),
      RISE.sb.from('leave_requests').select('id').eq('user_id', me.id).eq('status', 'approved').lte('start_day', d).gte('end_day', d).limit(1),
      me.branch_id ? RISE.sb.from('branches').select('work_end').eq('id', me.branch_id).maybeSingle() : Promise.resolve({ data: null })
    ]);
    if (att.error || att.data?.check_in || leave.data?.length) return;
    if (nowMin() >= toMin(String(branch.data?.work_end || '18:00').slice(0, 5))) return;
    if (!page.hidden) return; // already on Цаг бүртгэл
    const dlg = document.createElement('dialog');
    dlg.className = 'att-ask'; dlg.setAttribute('aria-labelledby', 'att-ask-title');
    const first = short(me.display_name).split(/\s+/).pop() || '';
    dlg.innerHTML = `<form method="dialog"><span class="att-ask-icon" aria-hidden="true">☀️</span><h2 id="att-ask-title">Өглөөний мэнд${first ? ', ' + esc(first) : ''}!</h2>
      <p>Өнөөдөр ирцээ бүртгүүлээгүй байна. Ирц бүртгүүлэх үү?</p>
      <div class="att-actions"><button type="button" class="att-btn" value="later">Дараа</button><button type="button" class="att-btn dark" value="yes" autofocus>Тийм, бүртгүүлэх</button></div></form>`;
    document.body.append(dlg);
    dlg.querySelectorAll('button[value]').forEach(b => b.onclick = () => dlg.close(b.value));
    dlg.addEventListener('close', () => {
      if (dlg.returnValue === 'yes') show(); else { try { localStorage.setItem(key, '1'); } catch {} }
      dlg.remove();
    });
    dlg.showModal();
  }
  const startAsk = () => setTimeout(() => askCheckIn().catch(e => console.warn('check-in question', e)), 600);
  if (document.readyState === 'complete') startAsk(); else addEventListener('load', startAsk, { once: true });

  // the old popover stays closed for good on manager pages
  if (!teacher) document.querySelector('#attendance-popover')?.addEventListener('beforetoggle', e => { if (e.newState === 'open') e.preventDefault(); });
})();
