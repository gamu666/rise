/* The home page of the desk look (owner, 2026-12-30). One violet block says what to do first; beside it this month's income
   against the target, then short lists. It shows what the other pages already hold and opens those pages. The wide page's own
   home (.ai-home) stays in the document for narrow windows. A phone shows the same blocks one under another (app-dk.css), in the
   place app-home.js keeps for them. Shared helpers for the desk pages are in window.DK. */
(() => {
  const root = document.documentElement, on = () => root.classList.contains('desk'), app = () => root.classList.contains('app'), any = () => on() || app();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n, s = 22) => window.DK_ICON?.(n, s) || '';
  const money = n => Math.round(Number(n) || 0).toLocaleString('en-US') + '₮';
  const ubDay = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(d);
  const hm = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ulaanbaatar', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const away = d => Math.round((Date.parse(d) - Date.parse(ubDay())) / 864e5);
  const WEEK = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
  const md = d => `${Number(d.slice(5, 7))} сарын ${Number(d.slice(8, 10))}`;
  const dayName = d => { const n = away(d); return n === 0 ? 'Өнөөдөр' : n === 1 ? 'Маргааш' : n === -1 ? 'Өчигдөр' : n > 1 && n < 7 ? WEEK[new Date(d + 'T00:00:00Z').getUTCDay()] : md(d); };
  const tel = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 8 ? d.slice(0, 4) + ' ' + d.slice(4) : String(p || ''); };
  const callBtn = (p, cls = 'dk-pc', size = 18) => p ? `<a class="${cls}" href="tel:${esc(String(p).replace(/[^\d+]/g, ''))}">${ic('phone-fill', size)}${esc(tel(p))}</a>` : '';
  const row = (title, sub, end = '', attrs = '', lead = '') => `<div class="dk-rw">${lead}<button type="button" class="dk-rt" ${attrs}><b>${title}</b><span>${sub}</span></button>${end}</div>`;
  const hd = (t, link = '', attrs = '') => `<div class="dk-hd"><h2>${t}</h2>${link ? `<button type="button" ${attrs}>${link}${ic('caret-right', 16)}</button>` : ''}</div>`;
  const none = t => `<p class="dk-none">${t}</p>`;

  /* a question with one line to write, for refusing a request */
  function ask({ title, text, label, go, run }) {
    const d = document.createElement('dialog'); d.className = 'dk-ask'; d.setAttribute('aria-label', title);
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><label>${esc(label)}<textarea rows="3" maxlength="200" required></textarea></label><p class="dk-err" role="alert" hidden></p><div><button type="button" data-no>Болих</button><button type="submit" class="dk-red">${esc(go)}</button></div></form>`;
    document.body.append(d); const f = d.firstChild, err = d.querySelector('.dk-err'), area = d.querySelector('textarea');
    d.querySelector('[data-no]').onclick = () => d.close(); d.addEventListener('close', () => d.remove());
    f.onsubmit = async e => { e.preventDefault(); const v = area.value.trim(); if (!v) return area.focus(); const b = d.querySelector('[type=submit]'); b.disabled = true; try { await run(v); d.close(); } catch (x) { err.textContent = x.message || 'Хадгалж чадсангүй. Дахин оролдоно уу.'; err.hidden = false; b.disabled = false; } };
    d.showModal(); area.focus();
  }
  const say = t => { if (typeof toast === 'function') toast(t); else window.RISE_TEACHER?.toast?.(t); };

  /* this month's income as one line against the target */
  function plot(box, days, goal) {
    const W = box.clientWidth, H = box.clientHeight; if (W < 80 || H < 70) { box.replaceChildren(); return; }
    let sum = 0; const V = days.map(v => (sum += v)), far = !goal || sum / goal < .5, top = Math.max(1, far ? sum * 1.06 : Math.max(goal, sum));
    const l = 28, r = 28, t = far ? 12 : 30, b = 38, X = d => l + (d - 1) / 30 * (W - l - r), Y = v => H - b - v / top * (H - b - t);
    const Q = V.map((v, i) => [X(i + 1), Y(v)]), n = Q.length, dx = [], m = [];
    for (let i = 0; i < n - 1; i++) dx.push((Q[i + 1][1] - Q[i][1]) / (Q[i + 1][0] - Q[i][0]));
    m[0] = dx[0] || 0; m[n - 1] = dx[n - 2] || 0; for (let i = 1; i < n - 1; i++) m[i] = dx[i - 1] * dx[i] <= 0 ? 0 : 2 / (1 / dx[i - 1] + 1 / dx[i]);
    let d = 'M' + Q[0]; for (let i = 0; i < n - 1; i++) { const h = (Q[i + 1][0] - Q[i][0]) / 3; d += 'C' + [Q[i][0] + h, Q[i][1] + m[i] * h, Q[i + 1][0] - h, Q[i + 1][1] - m[i + 1] * h, Q[i + 1][0], Q[i + 1][1]]; }
    const e = Q[n - 1], gy = Y(goal);
    box.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true"><path class="a" d="${d}L${e[0]} ${Y(0)}L${X(1)} ${Y(0)}Z"/>${far ? '' : `<path class="g" d="M${l} ${gy}H${W - r}"/><text x="${l}" y="${gy - 10}">Зорилго ${money(goal)}</text>`}<path class="l" d="${d}"/><circle cx="${e[0]}" cy="${e[1]}" r="9"/>${[1, 10, 20, 30].map(q => `<text x="${X(q)}" y="${H - 13}" text-anchor="${q === 1 ? 'start' : 'middle'}">${q}</text>`).join('')}</svg>`;
    box.dataset.x = e[0]; return { x: e[0], y: e[1], W, H };
  }
  window.DK = { on, app, any, esc, ic, money, ubDay, hm, away, dayName, md, tel, callBtn, row, hd, none, ask, say, plot };

  document.addEventListener('DOMContentLoaded', () => {
    const old = document.querySelector('.ai-home'); if (!old) return;
    const teacher = root.dataset.dkRole === 'teacher', level = Number(sessionStorage.getItem('rise-demo-level')) || 0, director = level >= 3;
    const el = document.createElement('section'); el.id = 'dk-home'; el.className = 'dk'; el.setAttribute('aria-label', 'Нүүр');
    el.innerHTML = `<form class="dk-top"><label class="dk-ai"><span class="dk-face" aria-hidden="true"><i></i><i></i></span><input type="text" maxlength="100" autocomplete="off" placeholder="Хийх ажлаа бичээрэй" aria-label="Хийх ажлаа бичээрэй"><button type="submit" aria-label="Ажил болгож нэмэх">${ic('arrow-up', 20)}</button></label><span class="dk-acts"></span></form><div class="dk-two"><div class="dk-lft"><section class="dk-now"></section><section class="dk-card dk-next"></section></div><div class="dk-col"><section class="dk-card dk-cheer" hidden></section><section class="dk-card dk-mon"></section><div class="dk-card dk-job"><section></section><section></section></div></div></div>`;
    const place = () => { const phone = app() && window.RISE_APP_HOME?.el; if (phone) { if (el.parentElement !== phone) phone.append(el); return true; } const home = document.querySelector('.ai-home'); if (home && el.previousElementSibling !== home) home.after(el); return !!home; };
    const $ = s => el.querySelector(s), hub = k => document.querySelector(`.figma-menu [data-hub=${k}],.figma-menu #${k},.teacher-nav [data-view=${k}],.teacher-nav #${k}`)?.click();
    const C = () => window.RISE_CRM_DESK, P = () => window.RISE_PLAN, T = () => window.RISE_TEACHER;
    const card = re => [...document.querySelectorAll('.home-quick-actions .home-registration-card')].find(b => re.test(b.querySelector('strong')?.textContent || ''));
    const leave = () => { hub(teacher ? 'teacher-time-toggle' : 'attendance-toggle'); let n = 0; const t = setInterval(() => { const b = [...document.querySelectorAll('[data-tab=leave]')].find(x => x.offsetParent); if (b) b.click(); if (b || ++n > 20) clearInterval(t); }, 100); };

    /* ───── shortcuts */
    const ACTS = teacher
      ? [['book-open', 'Хичээл', () => card(/хичээл/i)?.click()], ['clipboard-text', 'Даалгавар', () => card(/даалгавар/i)?.click()], ['calendar-blank', 'Хуваарь', () => card(/хуваарь/i)?.click()], ['airplane-tilt', 'Чөлөө', leave]]
      : [['user-plus', 'Бүртгэл', () => window.RISE_NEW_LEAD?.()],
        ...(level >= 2 ? [] : [['money', 'Төлбөр', () => hub('students')]]),
        ...(level >= 2 ? [['phone', 'Залгах', () => window.RISE_OPEN_CALLS?.()]] : [['calendar-check', 'Ажил', () => P()?.add()]]),
        ...(level >= 2 ? [['clipboard-text', 'Даалгах', () => card(/даалгах/i)?.click()], level === 2 ? ['identification-card', 'Ажилтан', () => card(/ажилтан нэмэх/i)?.click()] : ['sliders-horizontal', 'Удирдлага', () => card(/удирдлага/i)?.click()]] : [['airplane-tilt', 'Чөлөө', leave]])];
    $('.dk-acts').innerHTML = ACTS.map((a, i) => `<button type="button" class="dk-sc" data-act="${i}">${ic(a[0])}${a[1]}</button>`).join('');

    /* ───── the figures */
    const month = () => ubDay().slice(0, 7);
    function scope() {
      const all = window.RISE_TEAM_ROSTER || [], me = C()?.me()?.id;
      const men = all.filter(m => m.rank === 1);
      /* a senior manager who sells nothing this month sees the managers of the branch instead of an empty line */
      if (level === 2 && men.length && !window.DK.monthBy().get(me)) return { ids: null, branch: true, goal: men.reduce((n, m) => n + (Number(m.targets?.revenue?.[2]) || 8e6), 0) };
      if (!director) return { ids: new Set([me]), goal: Number((window.RISE_MY_TARGETS?.revenue || [])[2]) || 8e6 };
      const team = all.filter(m => m.rank >= 1 && (level === 4 || m.rank < level)).map(m => [m.id, m.targets]); if (level < 4 && (window.RISE_MY_TARGETS || (window.RISE_GOAL_SELF_STUDENTS?.() || []).length)) team.push([me, window.RISE_MY_TARGETS]);
      return { ids: null, goal: team.reduce((n, [, t]) => n + (Number(t?.revenue?.[2]) || 8e6), 0) };
    }
    function income() {
      const s = scope(), k = month(), days = Array(Number(ubDay().slice(8))).fill(0), list = (window.RISE_INCOME || []).filter(p => p.at && (!s.ids || s.ids.has(p.owner)) && ubDay(new Date(p.at)).slice(0, 7) === k);
      list.forEach(p => { days[Number(ubDay(new Date(p.at)).slice(8)) - 1] += Number(p.amount) || 0; });
      return { days, branch: s.branch, goal: s.goal, sum: days.reduce((a, b) => a + b, 0), last: list.sort((a, b) => b.at.localeCompare(a.at))[0], list };
    }
    const own = () => window.RISE_GOAL_SELF_STUDENTS?.() || (typeof students !== 'undefined' ? students : []);
    const lastName = p => p?.name || own().find(s => (s.payments || []).some(x => x.recordedAt === p.at))?.name || (window.RISE_TEAM_ROSTER || []).flatMap(m => m.students || []).find(s => (s.payments || []).some(x => x.recordedAt === p.at))?.name || '';
    let inc = null;
    function monthHtml() {
      inc = income(); const far = inc.sum / inc.goal < .5, left = inc.goal - inc.sum;
      return `<div class="dk-r"><span>${level === 4 ? (app() ? 'Сарын нийт орлого' : 'Энэ сарын орлого, бүх салбар') : level === 3 || inc.branch ? (app() ? 'Салбарын орлого' : 'Энэ сарын орлого, салбар') : 'Энэ сарын орлого'}</span><span>${left > 0 ? money(left) + ' дутуу' : 'Зорилго биелсэн'}</span></div><button type="button" class="dk-n1" data-go="goal" aria-label="Зорилго нээх">${money(inc.sum)}</button>${far ? `<div class="dk-far"><div class="dk-pb"><i style="width:${Math.min(100, inc.sum / inc.goal * 100)}%"></i></div><p>Зорилго ${money(inc.goal)}</p></div>` : ''}<div class="dk-pl"></div>`;
    }
    function chart() {
      const box = $('.dk-pl'), tip = $('.dk-tip'); if (!box || !inc) return; const at = plot(box, inc.days, inc.goal); if (!tip) return;
      tip.hidden = !at; if (!at) return;
      const early = at.x < at.W * .55; tip.style.cssText = early ? `left:${at.x + 20}px;bottom:${Math.max(46, at.H - at.y - 30)}px;text-align:left` : `right:${at.W - at.x + 22}px;bottom:46px`;
    }

    /* ───── lists */
    const kind = { late: c => `${c.days} хоног хэтэрсэн`, today: () => 'өнөөдөр', fresh: c => c.days > 0 ? `${c.days} хоног хүлээж байна` : 'шинэ' };
    const course = c => (window.RISE_COURSES?.short?.(c) || c || '').replace(/ оператор$/i, '');
    const nowCall = l => `<span class="dk-k">Одоо залгах</span><button type="button" class="dk-nm" data-lead="${esc(l.id)}">${esc(l.name)}</button><span class="dk-sb">${esc([course(l.course), kind[l.kind](l)].filter(Boolean).join(', '))}</span>${callBtn(l.phone, 'dk-call', 24)}`;
    const nextCalls = list => hd('Дараа нь залгах', list.length ? `Бүгд ${list.length}` : '', 'data-act="calls"') + `<div class="dk-ls">${list.slice(0, 12).map(l => row(esc(l.name), `${l.kind === 'late' ? '<i class="dk-dot"></i>' : ''}${esc(course(l.course) || kind[l.kind](l))}`, callBtn(l.phone), `data-lead="${esc(l.id)}"`)).join('') || none('Өнөөдөр залгах хүн дууссан.')}</div>`;
    const quiet = (t, s, label = '', act = '') => `<span class="dk-k">Өнөөдөр</span><div class="dk-nm">${t}</div><span class="dk-sb">${s}</span>${label ? `<button type="button" class="dk-call" data-go="${act}">${label}</button>` : ''}`;
    const YN = i => `<span class="dk-yn"><button type="button" data-yes="${i}" aria-label="Зөвшөөрөх" title="Зөвшөөрөх">${ic('check', 20)}</button><button type="button" data-no="${i}" aria-label="Татгалзах" title="Татгалзах">${ic('x', 20)}</button></span>`;
    const span = (a, b) => a === b ? dayName(a) : `${md(a)} – ${a.slice(5, 7) === b.slice(5, 7) ? Number(b.slice(8, 10)) : md(b)}`;
    const L = () => window.RISE_LEAVES;
    let asks = [];
    function requests() {
      asks = [];
      if (teacher) { (T()?.data().leaves || []).filter(l => l.status === 'pending').forEach(l => asks.push({ type: 'pupil', id: l.id, name: (T()?.courses || []).flatMap(c => c.students).find(p => p.id === l.studentId)?.name || 'Сурагч', what: 'Чөлөө', when: span(l.start || l.date, l.end || l.start || l.date) })); return; }
      if (level < 2) return;
      (L()?.read() || []).filter(l => l.status === 'pending' && L().permitted(l)).forEach(l => asks.push({ type: 'leave', id: l.id, name: l.name, what: 'Чөлөө', when: span(l.start, l.end), why: l.reason }));
      if (C()?.approver()) C().approvals().forEach(x => asks.push({ type: 'pay', x, name: x.name, what: 'Төлбөр батлах', when: money(x.amount), why: course(x.course) }));
    }
    const nowAsk = a => `<span class="dk-k">Таны шийдвэр хүлээж байна</span><button type="button" class="dk-nm" data-ask="0">${esc(a.name)}</button><span class="dk-sb">${esc(a.what)}, ${esc(a.when)}</span><div class="dk-duo"><button type="button" class="dk-call" data-yes="0">${ic('check')}${a.type === 'pay' ? 'Батлах' : 'Зөвшөөрөх'}</button><button type="button" class="dk-call" data-no="0">Татгалзах</button></div>`;
    const askRows = from => asks.slice(from, from + 12).map((a, i) => row(esc(a.name), esc(`${a.what}, ${a.when}`), YN(i + from), `data-ask="${i + from}"`)).join('');

    const tasks = () => { const p = P(); return (p?.tasks() || []).filter(t => t.state !== 'done' && t.state !== 'cancel').sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || (a.dueTime || '99').localeCompare(b.dueTime || '99')); };
    const taskRows = list => list.slice(0, 3).map(t => row(esc(t.title), `<em class="${P().late(t) ? 'dk-red' : ''}">${esc(!t.due ? 'Хугацаагүй' : P().late(t) ? (away(t.due) ? dayName(t.due) : 'Хэтэрсэн ' + t.dueTime) : [away(t.due) ? dayName(t.due) : t.dueTime ? '' : 'Өнөөдөр', t.dueTime].filter(Boolean).join(' '))}</em>`, '', `data-task="${esc(t.id)}"`, `<button type="button" class="dk-ck" data-done="${esc(t.id)}" aria-label="Хийсэн гэж тэмдэглэх: ${esc(t.title)}"></button>`)).join('') || none('Өнөөдөр хийх ажил алга.');
    function myTasks() { const l = tasks(); return hd('Миний ажил', l.length ? `Бүгд ${l.length}` : 'Нээх', `data-go="${teacher ? 'today' : 'planner'}"`) + taskRows(l); }
    function dues() {
      const l = own().filter(s => Number(s.total) > Number(s.paid)).sort((a, b) => (b.total - b.paid) - (a.total - a.paid));
      return hd('Дутуу төлбөр', l.length ? `Бүгд ${l.length}` : '', 'data-go="students"') + (l.slice(0, 3).map(s => row(esc(s.name), esc(course(s.course)), `<b class="dk-am">${money(s.total - s.paid)}</b>`, `data-student="${esc(s.id)}"`)).join('') || none('Бүх төлбөр бүрэн.'));
    }
    function branches() {
      const by = new Map(), who = new Map(), names = (window.RISE_TEAM_ROSTER || []);
      if (level === 4) { [...new Set(names.map(m => m.branch))].filter(Boolean).sort().forEach(b => by.set(b, 0)); inc.list.forEach(p => { const k = C().branch(p.branch) || 'Салбаргүй'; by.set(k, (by.get(k) || 0) + Number(p.amount)); }); }
      else inc.list.forEach(p => { const k = C().person(p.owner) || 'Хариуцагчгүй'; who.set(k, p.owner); by.set(k, (by.get(k) || 0) + Number(p.amount)); });
      const l = [...by].sort((a, b) => b[1] - a[1]), top = Math.max(1, ...l.map(x => x[1]));
      return hd(level === 4 ? 'Салбарууд' : 'Менежерүүд', l.length ? `Бүгд ${l.length}` : '', 'data-go="ranking"') + (l.slice(0, 3).map(([n, v]) => level === 4 ? '' + `<div class="dk-bar"><span class="dk-r"><b>${esc(n)}</b><b>${money(v)}</b></span><div class="dk-pb"><i style="width:${v / top * 100}%"></i></div></div>` : `<div class="dk-rw">${window.DK.ringOf({ id: who.get(n), name: n, size: 46 }, v)}<button type="button" class="dk-rt" data-go="ranking"><b>${esc(n)}</b><span>${money(v)}</span></button></div>`).join('') || none('Энэ сард орлого алга.'));
    }
    /* what pulls people on: one's place and the next star; for leaders the ones in front */
    function cheer() {
      const by = window.DK.monthBy(), DK = window.DK, half = (face, k, t, sub, go) => `<button type="button" data-go="${go}">${face}<span class="dk-rt"><span>${k}</span><b>${t}</b><span>${sub}</span></span></button>`;
      if (level >= 2) {
        const men = (window.RISE_TEAM_ROSTER || []).filter(m => m.rank === 1).map(m => ({ ...m, got: by.get(m.id) || 0 })).sort((a, b) => b.got - a.got); if (!men.length || !men[0].got) return '';
        const near = men.filter(m => DK.toStar(m.got).next && m.got).sort((a, b) => DK.toStar(a.got).left - DK.toStar(b.got).left)[0], one = DK.steps()[0].one;
        return half(DK.ring({ id: men[0].id, name: men[0].name, pct: 100, size: 60, crown: true }), 'Сарын тэргүүлэгч', esc(men[0].name), money(men[0].got), 'ranking')
          + (near ? half(DK.ringOf({ id: near.id, name: near.name, size: 60 }, near.got), `${esc(one ? 'Урамшуулал' : DK.toStar(near.got).next.name)} дөхсөн`, esc(near.name), `${money(DK.toStar(near.got).left)} дутуу`, 'goal') : '');
      }
      const p = DK.place(), got = by.get(C()?.me()?.id) || 0, t = DK.toStar(got), one = DK.steps()[0].one; let h = '';
      if (p && (level === 1 || p.me.revenue)) h += half(DK.ring({ id: p.me.id, name: p.me.name, self: true, pct: 100, size: 60, crown: p.place === 1 && p.me.revenue > 0 }), 'Багтаа', p.me.revenue ? `${p.up ? p.place : 1}-р байр` : p.up ? 'Эхлээгүй байна' : 'Тэргүүн байр сул', !p.up ? (!p.me.revenue ? 'Та эхлээрэй' : p.down ? `Зөрүү ${money(p.me.revenue - p.down.revenue)}` : '') : `↑ ${money(p.up.revenue - p.me.revenue)}`, 'ranking');
      if (level === 1) h += half(`<span class="dk-sr${t.has || !t.next ? ' on' : ''}">${DK.star((t.next || t.has).key)}</span>`, t.next ? (one ? 'Урамшуулал хүртэл' : `${t.next.name} хүртэл`) : one ? 'Энэ сарын урамшуулал' : `${t.has.name} авлаа`, money(t.next ? t.left : t.has.amount), t.next ? `Шагнал ${money(t.next.amount)}` : 'Баяр хүргэе!', 'goal');
      return h;
    }
    let att = null, attAt = 0;
    async function loadAtt() {
      if (!director || !window.RISE?.sb || Date.now() - attAt < 60000) return; attAt = Date.now();
      try {
        const me = await RISE.profile(); if (!me) return;
        const [p, a, b] = await Promise.all([RISE.sb.from('profiles').select('id,display_name,level,branch_id,active,hidden').eq('active', true), RISE.sb.from('attendance').select('user_id,check_in,check_out').eq('day', ubDay()), RISE.sb.from('branches').select('id,work_start')]);
        if (p.error || a.error) return;
        const people = p.data.filter(x => !x.hidden && x.level < level && (level === 4 || x.branch_id === me.branch_id)), rows = new Map(a.data.map(r => [r.user_id, r])), start = new Map((b.data || []).map(x => [x.id, String(x.work_start || '09:00').slice(0, 5)]));
        const came = people.filter(x => rows.get(x.id)?.check_in);
        att = { all: people.length, came: came.length, now: came.filter(x => !rows.get(x.id).check_out).length, late: came.filter(x => hm(rows.get(x.id).check_in) > (start.get(x.branch_id) || '09:00')).length, out: people.filter(x => !rows.get(x.id)?.check_in) }; draw();
      } catch { /* offline: the block stays as it was */ }
    }
    const attendance = () => hd('Ирц', att ? `Бүгд ${att.all}` : '', 'data-go="attendance-toggle"') + (att ? `<div class="dk-rw"><b class="dk-big">${att.came}</b><button type="button" class="dk-rt" data-go="attendance-toggle"><b>Ирсэн</b><span>${att.late ? att.late + ' хоцорсон' : 'Хоцорсон хүн алга'}</span></button></div>` + (att.out.slice(0, 2).map(x => row(esc(x.display_name), 'Ирээгүй', '', 'data-go="attendance-toggle"', `<span class="dk-av" data-face="${esc(x.id)}"></span>`)).join('') || none('Бүгд ирсэн.')) : none('Ачаалж байна…'));

    /* ───── teacher */
    const KIND = { theory: 'Онол', practice: 'Дадлага', exam: 'Шалгалт' };
    function teach() {
      const S = T()?.data() || {}, cs = T()?.courses || [], one = id => cs.find(c => c.id === id), t = ubDay(), now = hm(new Date());
      const all = (S.schedule || []).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), day = all.filter(s => s.date === t);
      const cur = day.find(s => (s.end || '99') > now) || all.find(s => s.date > t), rest = all.filter(s => s.date >= t).slice(0, 12);
      const nm = s => one(s.courseId)?.group || one(s.courseId)?.name || 'Анги';
      $('.dk-now').innerHTML = cur ? `<span class="dk-k">${cur.date !== t ? 'Дараагийн хичээл, ' + dayName(cur.date) + ' ' + cur.time : cur.time <= now ? 'Одоогийн хичээл, ' + cur.time : 'Дараагийн хичээл, ' + cur.time}</span><button type="button" class="dk-nm dk-long" data-course="${esc(cur.courseId)}">${esc(nm(cur))}</button><span class="dk-sb">${esc([cur.location, (one(cur.courseId)?.students.length || 0) + ' сурагч'].filter(Boolean).join(', '))}</span><button type="button" class="dk-call" data-roll="${esc(cur.courseId)}">${ic('check-circle')}Ирц бүртгэх</button>` : quiet('Хичээл алга', cs.length ? 'Хуваарьт хичээл нэмээрэй' : 'Танд анги хуваарилаагүй байна');
      $('.dk-next').innerHTML = hd(day.length ? 'Өнөөдрийн хуваарь' : 'Дараагийн хичээлүүд', 'Бүгд', 'data-go="today"') + `<div class="dk-ls">${(day.length ? day : rest).map(s => `<div class="dk-rw dk-les"><b>${esc(s.date === t ? s.time : s.date.slice(5).replace('-', '.'))}</b><i class="${s === cur ? 'on' : ''}"></i><button type="button" class="dk-rt" data-course="${esc(s.courseId)}"><b>${esc(nm(s))}</b><span>${esc([KIND[s.kind], s.location].filter(Boolean).join(', '))}</span></button></div>`).join('') || none('Хуваарь хоосон байна.')}</div>`;
      const sub = (a, p) => (S.submissions || []).find(x => x.assignmentId === a.id && x.studentId === p.id), check = [];
      (S.assignments || []).forEach(a => (one(a.courseId)?.students || []).forEach(p => { const x = sub(a, p); if (x && !x.review) check.push([p, a]); }));
      $('.dk-mon').innerHTML = hd('Шалгах даалгавар', check.length ? `Бүгд ${check.length}` : 'Нээх', 'data-go="assignments"') + `<div class="dk-ls">${check.slice(0, 12).map(([p, a]) => row(esc(p.name), esc(a.title), `<button type="button" class="dk-pc" data-check="${esc(a.id)}">Шалгах</button>`, `data-check="${esc(a.id)}"`)).join('') || none('Шалгах даалгавар алга.')}</div>`;
      $('.dk-mon').classList.add('dk-pad');
      const [x, y] = el.querySelectorAll('.dk-job>section');
      x.innerHTML = hd('Ангийн явц', cs.length ? `Бүгд ${cs.length}` : '', 'data-go="courses"') + (cs.slice(0, 2).map(c => { const mine = all.filter(s => s.courseId === c.id), n = mine.filter(s => s.date < t).length; return `<div class="dk-bar"><span class="dk-r"><b>${esc(c.group)}</b><span>${n} / ${mine.length}</span></span><div class="dk-pb"><i style="width:${mine.length ? n / mine.length * 100 : 0}%"></i></div></div>`; }).join('') || none('Анги алга.'));
      y.innerHTML = asks.length ? hd('Чөлөө хүссэн', `${asks.length}`, 'data-act="leave"') + askRows(0) : myTasks();
    }

    let shown = '';
    function draw() {
      if (!any() || !place()) return;
      requests();
      if (teacher) { if (T()) teach(); return; }
      const [a, b] = el.querySelectorAll('.dk-job>section'), calls = C()?.calls() || null, sets = [];
      const lead = director || (level === 2 && asks.length) ? asks[0] : null;
      sets.push([$('.dk-now'), lead ? nowAsk(lead) : calls?.length ? nowCall(calls[0]) : calls ? quiet('Залгах хүн алга', 'Өнөөдрийн дуудлага дууссан', 'Харилцагч нээх', 'crm') : quiet('Ачаалж байна', 'Түр хүлээнэ үү')]);
      sets.push([$('.dk-next'), lead && asks.length > 1 ? hd('Дараа нь шийдэх', '') + `<div class="dk-ls">${askRows(1)}</div>` : nextCalls((calls || []).slice(lead ? 0 : 1))]);
      sets.push([$('.dk-mon'), monthHtml()]); sets.push([$('.dk-cheer'), cheer()]);
      sets.push([a, director ? branches() : myTasks()], [b, director ? attendance() : level === 2 && inc.branch ? branches() : dues()]);
      const key = sets.map(s => s[1]).join('|'); if (key === shown) { chart(); return; } shown = key;
      sets.forEach(([n, h]) => { n.innerHTML = h; }); $('.dk-cheer').hidden = !$('.dk-cheer').firstChild; chart(); window.RISE_FACES?.(el);
    }

    async function decide(i, ok) {
      const a = asks[i]; if (!a) return;
      const send = why => a.type === 'pupil' ? T().decideLeave(a.id, ok ? 'approved' : 'rejected', why) : a.type === 'leave' ? L().decide(a.id, ok ? 'approved' : 'rejected', why) : C().decide(a.x, ok, why);
      if (!ok) return ask({ title: 'Татгалзах', text: `${a.name}. ${a.what}, ${a.when}`, label: 'Шалтгаан', go: 'Татгалзах', run: async why => { await send(why); say('Татгалзлаа.'); draw(); } });
      el.querySelectorAll(`[data-yes="${i}"]`).forEach(b => { b.disabled = true; });
      try { await send(null); say(a.type === 'pay' ? 'Төлбөр батлагдлаа.' : 'Зөвшөөрлөө.'); if (teacher) await T().refresh?.(true); } catch (e) { say(e.message || 'Хадгалж чадсангүй.'); }
      shown = ''; draw();
    }
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.type === 'submit') return; const d = b.dataset;
      if (d.act === 'calls') window.RISE_OPEN_CALLS?.(); else if (d.act === 'leave') leave(); else if (d.act === 'income') document.querySelector('.recent-income-all')?.click();
      else if (d.act) ACTS[d.act][2](); else if (d.lead) C().lead(d.lead); else if (d.done) window.RISE_PLAN_DONE?.(d.done); else if (d.task) P().open(d.task);
      else if (d.yes) decide(+d.yes, true); else if (d.no) decide(+d.no, false);
      else if (d.ask) { const a = asks[+d.ask]; if (a?.type === 'pay') C().view('approve'); else leave(); }
      else if (d.student) window.openRiseStudent?.(d.student); else if (d.roll) window.RISE_TEACHER_DESK?.attendance(d.roll); else if (d.check) window.RISE_TEACHER_DESK?.submissions(d.check); else if (d.course) T().navigate('courses', d.course); else if (d.go) hub(d.go);
    });
    $('form').addEventListener('submit', e => { e.preventDefault(); const i = $('form input'), t = i.value.trim(); if (t && window.RISE_PLAN_NEW?.(t)) i.value = ''; else i.focus(); });
    let queued = 0; const later = () => { if (!queued) queued = setTimeout(() => { queued = 0; draw(); }, 60); };
    ['rise-data-change', 'rise-calls-change', 'rise-planner-change', 'rise-teacher-render', 'rise-leave-change', 'rise-desk-change', 'rise-goal-rendered', 'rise-cheer', 'rise-stars'].forEach(n => addEventListener(n, later));
    addEventListener('rise-desk-page', e => { if (e.detail === 'home') { later(); loadAtt(); } }); addEventListener('rise-app-change', () => { shown = ''; later(); });
    window.RISE_DK_HOME = { el, draw, load: loadAtt };
    addEventListener('resize', () => requestAnimationFrame(chart)); document.fonts?.ready.then(later);
    draw(); setTimeout(() => { draw(); loadAtt(); }, 600); setInterval(later, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { later(); loadAtt(); } });
  });
})();
