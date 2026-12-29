// The staff home page on a phone: one card with today's main figure, the line to write a task, and what today asks for.
// It only shows what the other pages already hold (calls, income, targets, tasks, timetable) and opens those pages; it saves
// nothing itself. employee-phone.js puts it on the screen in place of the wide home page. Nothing runs on a wide screen.
(() => {
  const A = window.RISE_APP; if (!A) return;
  const { esc, icon, money, thumb, tile } = A, level = Number(sessionStorage.getItem('rise-demo-level')) || 0, teacher = !!document.querySelector('.teacher-nav');
  const el = document.createElement('section'); el.id = 'app-home'; el.hidden = true; el.setAttribute('aria-label', 'Нүүр');
  el.innerHTML = '<div class="app-home-hero"></div><form class="app-ask"><label class="sr-only" for="app-ask">Хийх ажлаа бичих</label><input id="app-ask" type="text" maxlength="100" autocomplete="off" enterkeyhint="done" placeholder="Хийх ажлаа бичээрэй…"><button type="submit" aria-label="Нэмэх">' + icon('arrow-up') + '</button></form><div class="app-home-list"></div>';
  const ubDay = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(d);
  const hm = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ulaanbaatar', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const days = d => Math.round((Date.parse(d) - Date.parse(ubDay())) / 864e5), WEEK = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
  const dayName = d => { const n = days(d); return n === 0 ? 'Өнөөдөр' : n === 1 ? 'Маргааш' : n === -1 ? 'Өчигдөр' : n > 1 && n < 7 ? WEEK[new Date(d + 'T00:00:00Z').getUTCDay()] : d.slice(5).replace('-', '.'); };
  const press = key => window.RISE_PHONE?.press(key);
  const quiet = t => `<small>${esc(t)}</small>`;

  let me = null, clock = null, loading = 0;
  async function load() {
    if (!A.on() || !window.RISE?.sb || Date.now() - loading < 1500) return; loading = Date.now();
    try {
      me = me || await RISE.profile(); if (!me) return;
      const { data, error } = await RISE.sb.from('attendance').select('check_in,check_out').eq('user_id', me.id).eq('day', ubDay()).maybeSingle();
      clock = error ? null : data || {};
    } catch { /* offline: the page shows what is already loaded */ }
    window.RISE_PHONE?.draw(); draw();
  }
  // The pill in the top bar: came at, left at, or not checked in yet.
  const pill = () => clock?.check_out ? { state: 'out', text: 'Тарсан ' + hm(clock.check_out) } : clock?.check_in ? { state: 'in', text: 'Ирсэн ' + hm(clock.check_in) } : { state: 'none', text: 'Ирц' };

  // ───────────── the card
  let whole = null; // the leader's own scope (every branch, the branch), not a person opened on the goal page
  function figures() {
    const ctx = level >= 3 ? window.RISE_GOAL_OWNER_CONTEXT?.() : null;
    if (ctx?.managerRows && !ctx.selectedManager && (level === 3 || !whole || ctx.name === whole.name)) whole = ctx;
    // the same payments the list below shows: a leader's own scope comes from the server's access rules
    const mine = (window.RISE_INCOME || []).filter(p => (level >= 3 || p.owner === me?.id) && p.at && ubDay(new Date(p.at)) === ubDay());
    if (level >= 3) return { value: mine.reduce((n, p) => n + Number(p.amount || 0), 0), target: whole?.targets?.revenue?.[0] || 0 };
    return { value: mine.reduce((n, p) => n + Number(p.amount || 0), 0), target: (window.RISE_MY_TARGETS?.revenue || [1000000])[0] };
  }
  function heroHtml() {
    if (teacher) {
      const T = window.RISE_TEACHER, all = T?.data().schedule || [], n = all.filter(s => s.date === ubDay()).length, students = (T?.courses || []).reduce((k, c) => k + c.students.length, 0);
      return A.hero({ value: String(n), left: `${(T?.courses || []).length} анги · ${students} сурагч`, right: 'Өнөөдрийн хичээл', chips: [{ icon: 'users', label: 'Сурагчид', attrs: 'data-home="students"' }, { icon: 'book-open', label: 'Сургалт', attrs: 'data-home="courses"' }, { name: 'Бусад хуудас', attrs: 'data-home="more"' }] });
    }
    const f = figures(), c = window.RISE_CALLS?.(), n = c ? c.late + c.today + c.fresh : 0;
    return A.hero({ value: money(f.value), left: f.target ? `Зорилтын ${Math.round(f.value / f.target * 100)}%` : '', right: 'Өнөөдрийн орлого',
      chips: [{ icon: 'phone', label: 'Залгах' + (n ? ' ' + n : ''), attrs: 'data-home="calls"' }, { icon: 'target', label: 'Зорилго', attrs: 'data-home="goal"' }, { name: 'Бусад хуудас', attrs: 'data-home="more"' }] });
  }

  // ───────────── what today asks for
  function rows() {
    const out = [], today = ubDay(), c = window.RISE_CALLS?.(), names = window.RISE_CRM_NAMES?.(), late = '<em class="app-warn">Хугацаа хэтэрсэн</em>';
    if (teacher) {
      const T = window.RISE_TEACHER, S = T?.data() || {}, course = id => (T?.courses || []).find(x => x.id === id), KIND = { theory: 'Онол', practice: 'Дадлага', exam: 'Шалгалт' };
      const soon = (S.schedule || []).filter(s => s.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 4);
      soon.forEach(s => out.push(A.row({ lead: thumb(course(s.courseId)?.name), title: esc(s.title || course(s.courseId)?.name || KIND[s.kind]), sub: esc([course(s.courseId)?.group, s.location].filter(Boolean).join(' · ')), end: quiet(s.date === today ? String(s.time).slice(0, 5) : dayName(s.date)), attrs: `data-course="${esc(s.courseId)}"`, tint: s === soon[0] && s.date === today ? 'now' : '' })));
      const wait = (S.leaves || []).filter(l => l.status === 'pending').length; if (wait) out.push(A.row({ lead: tile('calendar-blank'), title: `${wait} чөлөөний хүсэлт`, sub: 'Сурагчаас ирсэн', end: quiet('Шийдвэрлэх'), attrs: 'data-home="teacher-time-toggle"' }));
      const grade = (S.assignments || []).filter(a => a.due <= today && (course(a.courseId)?.students || []).some(p => !(S.submissions || []).find(x => x.assignmentId === a.id && x.studentId === p.id)?.review)).length;
      if (grade) out.push(A.row({ lead: tile('clipboard-text'), title: `${grade} даалгавар шалгах`, sub: 'Үнэлгээ өгөөгүй', attrs: 'data-home="assignments"' }));
    } else {
      const n = c ? c.late + c.today + c.fresh : 0;
      if (n) out.push(A.row({ lead: `<span class="app-stack">${[...new Map(c.list.map(l => [thumb(l.course), 1])).keys()].slice(0, 3).join('')}</span>`, title: `${n} хүн рүү залгах`, sub: c.late ? `<em class="app-warn">${c.late} хугацаа хэтэрсэн</em>` : [c.today && c.today + ' өнөөдөр', c.fresh && c.fresh + ' шинэ'].filter(Boolean).join(' · '), attrs: 'data-home="calls"', tint: 'now' }));
      const paid = (window.RISE_INCOME || []).filter(p => p.at && ubDay(new Date(p.at)) === today);
      if (level >= 3) {
        const by = new Map(), key = p => level === 4 ? (names ? names.branch(p.branch) : '') : (names ? names.person(p.owner) : '');
        paid.forEach(p => { const k = key(p); if (k) by.set(k, [(by.get(k)?.[0] || 0) + Number(p.amount || 0), (by.get(k)?.[1] || 0) + 1]); });
        [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, 4).forEach(([k, [sum, count]]) => out.push(A.row({ lead: tile(level === 4 ? 'buildings' : 'user'), title: esc(k), sub: `${count} төлөлт`, end: `<span class="app-in">+${money(sum)}</span>`, attrs: 'data-home="goal"' })));
        if (names?.waiting) out.push(A.row({ lead: tile('receipt'), title: `${names.waiting} төлбөр батлах`, sub: 'Менежерээс ирсэн', attrs: 'data-home="approve"' }));
      } else {
        paid.filter(p => p.owner === me?.id).slice(0, 3).forEach(p => out.push(A.row({ lead: thumb(p.course), title: esc(p.name), sub: esc([window.RISE_COURSES?.short(p.course) || p.course, 'төлсөн'].join(' · ')), end: `<span class="app-in">+${money(p.amount)}</span>`, tint: 'in' })));
        (c?.list || []).slice(0, 3).forEach(l => out.push(A.row({ lead: thumb(l.course), title: esc(l.name), sub: esc([window.RISE_COURSES?.short(l.course) || l.course, 'залгах'].filter(Boolean).join(' · ')), end: `<small${l.kind === 'late' ? ' class="app-warn"' : ''}>${esc(l.kind === 'late' ? l.text.replace(' хэтэрсэн', '') : l.text)}</small>`, attrs: `data-lead="${esc(l.id)}"` })));
      }
    }
    const P = window.RISE_PLAN, open = (P?.tasks() || []).filter(t => t.state !== 'done' && t.state !== 'cancel' && (!t.due || days(t.due) <= 6)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || (a.dueTime || '99').localeCompare(b.dueTime || '99')).slice(0, 5);
    open.forEach(t => out.push(A.row({ lead: tile('list-checks'), title: esc(t.title), sub: P.late(t) ? late : P.mine(t) ? 'Миний төлөвлөгөө' : 'Даалгасан ажил', end: quiet(!t.due ? 'Хугацаагүй' : days(t.due) === 0 && t.dueTime ? t.dueTime : dayName(t.due)), attrs: `data-task="${esc(t.id)}"` })));
    return out;
  }
  let shown = '';
  function draw() {
    if (!A.on() || el.hidden) return;
    const list = rows(), html = heroHtml() + '|' + list.join('');
    if (html === shown) return; shown = html;
    el.querySelector('.app-home-hero').innerHTML = heroHtml();
    el.querySelector('.app-home-list').innerHTML = A.card('Өнөөдөр', list.length ? list : ['<p class="app-quiet">Өнөөдөр хүлээгдэж буй зүйл алга.</p>'], `<button type="button" data-home="${teacher ? 'today' : 'planner'}" aria-label="Төлөвлөгөө нээх">${icon('caret-right', false, 20)}</button>`);
  }

  const more = () => A.sheet('Бусад хуудас', (window.RISE_PHONE?.rest() || []).map(x => ({ icon: x.icon, label: x.label, run: () => press(x.key) })));
  // The same actions as the cards of the wide home page, plus a new task.
  const ACTION = [[/бүртгэл үүсгэх/i, 'user-plus'], [/залгах/i, 0], [/даалгах/i, 'clipboard-text'], [/ажилтан/i, 'identification-card'], [/удирдлага/i, 'gear'], [/хичээл/i, 'video-camera'], [/даалгавар/i, 'clipboard-text'], [/хуваарь/i, 'calendar-plus']];
  function add() {
    const items = [{ icon: 'list-checks', label: 'Ажил төлөвлөх', sub: 'Өөрийн хийх ажил, хугацаа', run: () => window.RISE_PLAN?.add() }];
    document.querySelectorAll('.home-quick-actions .home-registration-card').forEach(b => {
      const label = b.querySelector('strong')?.textContent.trim() || '', i = ACTION.find(a => a[0].test(label))?.[1]; if (i === 0 || b.hidden) return;
      items.push({ icon: i || 'plus', label, sub: b.querySelector('.home-registration-description')?.textContent.trim() || '', run: () => b.click() });
    });
    A.sheet('Шинээр нэмэх', items);
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.type === 'submit') return;
    if (b.dataset.lead) window.RISE_OPEN_LEAD?.(b.dataset.lead);
    else if (b.dataset.task) window.RISE_PLAN?.open(b.dataset.task);
    else if (b.dataset.course) { window.RISE_TEACHER?.navigate('courses', b.dataset.course); scrollTo(0, 0); }
    else if (b.dataset.home === 'calls') { window.RISE_OPEN_CALLS?.(); scrollTo(0, 0); }
    else if (b.dataset.home === 'approve') { window.RISE_OPEN_CRM?.('approve'); scrollTo(0, 0); }
    else if (b.dataset.home === 'more') more();
    else if (b.dataset.home) press(b.dataset.home);
  });
  el.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const i = e.target.querySelector('input'), text = i.value.trim(); if (text && window.RISE_PLAN_NEW?.(text)) { i.value = ''; i.blur(); } });

  window.RISE_APP_HOME = { el, draw, load, pill, add };
  let queued = 0; const later = () => { if (!queued) queued = setTimeout(() => { queued = 0; draw(); }, 60); };
  ['rise-data-change', 'rise-calls-change', 'rise-planner-change', 'rise-teacher-render'].forEach(n => addEventListener(n, later));
  addEventListener('rise-app-change', () => { load(); later(); });
  const start = () => setTimeout(load, 300); if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
