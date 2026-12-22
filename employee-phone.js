// Phones: the side menu took a fifth of a narrow screen and hid the account, so nobody could sign out there. Below 760px
// the same menu becomes a bar at the bottom: four main pages and "Цэс" with every page, the account and sign-out.
// The bar only presses the real menu buttons, so each page opens exactly as it does on a computer.
(() => {
  const menu = document.querySelector('.figma-menu, .teacher-nav');
  if (!menu || document.querySelector('.phone-bar')) return;
  const teacher = menu.matches('.teacher-nav'), level = Number(sessionStorage.getItem('rise-demo-level')) || 0;
  const nameOf = b => (b.querySelector('.nav-label')?.textContent || b.getAttribute('aria-label') || b.textContent).split('·')[0].trim(), keyOf = b => b.dataset.view || b.dataset.hub || b.id || nameOf(b);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const MAIN = teacher ? ['home', 'courses', 'students', 'assignments'] : level >= 3 ? ['profile', 'goal', 'crm', 'classes'] : ['profile', 'planner', 'crm', 'classes'];
  const SHORT = { courses: 'Сургалт' };
  const originals = () => [...menu.querySelectorAll('button')].filter(b => !b.hidden);
  const iconOf = b => { const s = b.querySelector('svg')?.cloneNode(true); if (!s) return ''; s.removeAttribute('class'); s.setAttribute('aria-hidden', 'true'); return s.outerHTML; };
  const isOn = b => b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-current') === 'page';
  const countOf = b => { const n = b.querySelector('.hub-unread:not([hidden]), .teacher-notification-count:not([hidden])'), v = parseInt(n?.textContent, 10); return v > 0 ? v : 0; };

  const photoOf = () => document.querySelector('.workspace-account .profile-avatar img, .teacher-profile-toggle img')?.src || '';
  // 2026-12-21 phone app: a top bar like the social apps people know — the logo on the left, notifications and messages
  // on the right with their counts — and on the home page a row of round "stories": today's tasks, check-in, the goal and
  // new notifications. A dark ring = something not seen yet; a tap plays the cards full screen, each with a button to its page.
  const top = document.createElement('header'); top.className = 'phone-top';
  top.innerHTML = `<img class="phone-logo" src="assets/figma/rise.webp" alt="THE RISE"><span class="phone-top-actions"></span>`;
  const strip = document.createElement('nav'); strip.className = 'phone-stories'; strip.setAttribute('aria-label', 'Өнөөдөр'); strip.hidden = true;
  document.body.prepend(top, strip);
  const HOME = teacher ? 'home' : 'profile', TASKS = teacher ? 'today' : 'planner', CLOCK = teacher ? 'teacher-time-toggle' : 'attendance-toggle';
  const find = key => originals().find(b => keyOf(b) === key);
  const chatUnread = () => document.querySelectorAll('.side-chat-row.unread').length;
  function drawTop() {
    const notif = find('notif') || originals().find(b => nameOf(b) === 'Мэдэгдэл'), chatItem = find('chat'), chat = chatItem || document.querySelector('.side-chat');
    const n = notif ? countOf(notif) : 0, m = chatItem ? countOf(chatItem) || chatUnread() : chatUnread();
    const badge = v => v ? `<i class="phone-count">${v > 99 ? '99+' : v}</i>` : '';
    const html = (notif ? `<button type="button" data-top="notif" aria-label="Мэдэгдэл${n ? ' (' + n + ')' : ''}"${isOn(notif) ? ' aria-current="page"' : ''}>${svg('<path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>')}${badge(n)}</button>` : '')
      + (chat ? `<button type="button" data-top="chat" aria-label="Зурвас${m ? ' (' + m + ')' : ''}"${chatItem && isOn(chatItem) ? ' aria-current="page"' : ''}>${svg('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>')}${badge(m)}</button>` : '');
    const box = top.querySelector('.phone-top-actions'); if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
    const home = find(HOME); strip.hidden = !(home && isOn(home)) || !stories.length; drawStrip();
  }
  top.addEventListener('click', e => {
    const b = e.target.closest('[data-top]'); if (!b) return;
    if (b.dataset.top === 'notif') { const n = find('notif') || originals().find(x => nameOf(x) === 'Мэдэгдэл'); if (n) { scrollTo(0, 0); n.click(); draw(); } }
    else openChat();
  });
  // 2026-12-22 the chat opens over the whole screen like Instagram's messages (it sat as a card at the bottom of every
  // page, with the writing box under the menu bar). The bars step aside; the arrow, Escape or the phone's back closes it.
  const chatPanel = () => document.querySelector('.side-chat');
  function openChat() {
    const p = chatPanel(); if (!p) return; sheet?.open && sheet.close();
    const head = p.querySelector('.side-chat-head');
    if (head && !head.querySelector('.phone-chat-close')) {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'side-chat-icon phone-chat-close'; x.setAttribute('aria-label', 'Зурвас хаах');
      x.innerHTML = svg('<path d="m15 18-6-6 6-6"/>'); x.onclick = () => closeChat(); head.prepend(x);
    }
    if (document.body.classList.contains('phone-chat-on')) return;
    // a parent of the panel has a blur filter, which would pin a fixed box to that parent instead of the screen,
    // so the panel sits directly in <body> while open and goes back to its own place after
    if (p.parentElement !== document.body) { chatHome = [p.parentElement, p.nextSibling]; document.body.append(p); }
    document.body.classList.add('phone-chat-on'); try { history.pushState({ riseChat: 1 }, ''); } catch {}
  }
  let chatHome = null;
  function closeChat(fromHistory) {
    if (!document.body.classList.contains('phone-chat-on')) return;
    document.body.classList.remove('phone-chat-on');
    const p = chatPanel(); if (p && chatHome) { chatHome[0].insertBefore(p, chatHome[1] && chatHome[1].parentElement === chatHome[0] ? chatHome[1] : null); chatHome = null; }
    if (!fromHistory && history.state?.riseChat) try { history.back(); } catch {}
    draw();
  }
  addEventListener('popstate', () => closeChat(true));
  addEventListener('keydown', e => { if (!e.defaultPrevented && e.key === 'Escape' && document.body.classList.contains('phone-chat-on') && !document.querySelector('.side-chat-thread:not([hidden])')) closeChat(); });
  addEventListener('resize', () => { if (!matchMedia('(max-width:760px)').matches) closeChat(); });

  // Stories: read from the server (own open tasks, today's check-in) and from what the dashboard already loaded (goal, income).
  let stories = [], me = null;
  const SEEN = 'rise-staff-story-v1';
  const ubDay = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(d);
  const money = v => new Intl.NumberFormat('en-US').format(Math.round(v)) + '₮';
  const hm = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ulaanbaatar', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const dueText = t => { if (!t.due_date) return 'Хугацаагүй'; const d = Math.round((Date.parse(t.due_date) - Date.parse(ubDay())) / 864e5), w = d < 0 ? (-d) + ' хоног хоцорсон' : d === 0 ? 'Өнөөдөр' : d === 1 ? 'Маргааш' : d + ' хоногийн дараа'; return w + (t.due_time ? ' · ' + String(t.due_time).slice(0, 5) : ''); };
  const ICON = {
    tasks: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    goal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    notif: '<path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>'
  };
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN + ':' + (me?.id || '')) || '{}'); } catch { return {}; } };
  function drawStrip() {
    if (strip.hidden) return; const s = seen();
    const html = stories.map(st => `<button type="button" data-story="${st.id}" class="${s[st.id] === st.stamp ? 'is-seen' : ''}"><span class="phone-ring"><span>${svg(ICON[st.icon])}</span></span><small>${esc(st.label)}</small></button>`).join('');
    if (strip.dataset.html !== html) { strip.dataset.html = html; strip.innerHTML = html; }
  }
  async function loadStories() {
    if (!window.RISE?.sb) return;
    try { me = me || await RISE.profile(); } catch { return; } if (!me) return;
    const day = ubDay(), out = [];
    const [tasks, att] = await Promise.all([
      RISE.sb.from('tasks').select('id,title,due_date,due_time,priority').eq('assignee', me.id).eq('status', 'todo').order('due_date', { ascending: true, nullsFirst: false }).limit(10),
      RISE.sb.from('attendance').select('check_in,check_out').eq('user_id', me.id).eq('day', day).maybeSingle()
    ]).catch(() => [{}, {}]);
    const list = tasks?.data || [];
    if (list.length) out.push({ id: 'tasks', label: 'Даалгавар', icon: 'tasks', go: [TASKS, 'Даалгавар руу'], stamp: list.map(t => t.id).join(),
      cards: list.slice(0, 5).map((t, i) => ({ kicker: (i + 1) + ' / ' + list.length + ' · ' + dueText(t), text: t.title, sub: t.priority ? 'Яаралтай' : '' })) });
    if (find(CLOCK) && !att?.error) {
      const a = att?.data;
      out.push({ id: 'clock', label: 'Ирц', icon: 'clock', go: [CLOCK, a?.check_in ? 'Цаг бүртгэл' : 'Ирц бүртгүүлэх'], stamp: day + (a?.check_in || '') + (a?.check_out || ''),
        cards: [{ kicker: 'Өнөөдрийн ирц', text: a?.check_out ? 'Ажил тарсан' : a?.check_in ? 'Ирсэн' : 'Бүртгүүлээгүй', sub: a?.check_in ? hm(a.check_in) + '-д ирсэн' + (a.check_out ? ' · ' + hm(a.check_out) + '-д гарсан' : '') : 'Оффисын интернэтэд холбогдоод бүртгүүлнэ' }] });
    }
    const t = window.RISE_MY_TARGETS, income = window.RISE_INCOME;
    if (!teacher && t?.revenue && Array.isArray(income)) {
      const mine = income.filter(p => p.owner === me.id && p.at), month = day.slice(0, 7);
      const sum = test => mine.filter(p => test(ubDay(new Date(p.at)))).reduce((n, p) => n + Number(p.amount || 0), 0);
      const today = sum(d => d === day), thisMonth = sum(d => d.slice(0, 7) === month), pct = (v, g) => g > 0 ? Math.round(v / g * 100) : 0;
      out.push({ id: 'goal', label: 'Зорилго', icon: 'goal', go: ['goal', 'Зорилго руу'], stamp: day + ':' + today + ':' + thisMonth,
        cards: [{ kicker: 'Өнөөдрийн орлого', text: money(today), sub: money(t.revenue[0]) + '-ийн ' + pct(today, t.revenue[0]) + '%', meter: pct(today, t.revenue[0]) },
                { kicker: 'Энэ сарын орлого', text: money(thisMonth), sub: money(t.revenue[2]) + '-ийн ' + pct(thisMonth, t.revenue[2]) + '%', meter: pct(thisMonth, t.revenue[2]) }] });
    }
    const notif = find('notif') || originals().find(x => nameOf(x) === 'Мэдэгдэл'), n = notif ? countOf(notif) : 0;
    if (n) out.push({ id: 'notif', label: 'Мэдэгдэл', icon: 'notif', go: [keyOf(notif), 'Бүгдийг харах'], stamp: day + ':' + n, cards: [{ kicker: 'Шинэ', text: n + ' шинэ мэдэгдэл', sub: 'Хүсэлт, зөвшөөрөл, сануулга' }] });
    stories = out; strip.dataset.html = ''; drawTop();
  }
  let storyTimer = 0;
  function playStory(id) {
    let si = stories.findIndex(st => st.id === id), ci = 0; if (si < 0) return;
    const view = document.createElement('div'); view.className = 'phone-story'; view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); document.body.append(view);
    const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); };
    const close = () => { clearTimeout(storyTimer); view.remove(); removeEventListener('keydown', key); strip.dataset.html = ''; drawStrip(); };
    const mark = st => { const s = seen(); s[st.id] = st.stamp; try { localStorage.setItem(SEEN + ':' + me.id, JSON.stringify(s)); } catch {} };
    const step = d => { ci += d; if (ci < 0) { if (si > 0) { si--; ci = stories[si].cards.length - 1; } else ci = 0; } else if (ci >= stories[si].cards.length) { si++; ci = 0; if (si >= stories.length) return close(); } show(); };
    addEventListener('keydown', key);
    function show() {
      clearTimeout(storyTimer); const st = stories[si], c = st.cards[ci]; mark(st); view.dataset.kind = st.id;
      view.innerHTML = `<div class="phone-story-bars">${st.cards.map((_, i) => `<i class="${i < ci ? 'is-done' : i === ci ? 'is-now' : ''}"></i>`).join('')}</div>
        <header><span class="phone-ring is-small"><span>${svg(ICON[st.icon])}</span></span><strong>${esc(st.label)}</strong><button type="button" class="phone-story-close" aria-label="Хаах">${svg('<path d="m7 7 10 10M17 7 7 17"/>')}</button></header>
        <div class="phone-story-card"><small>${esc(c.kicker || '')}</small><p>${esc(c.text)}</p>${c.sub ? `<span>${esc(c.sub)}</span>` : ''}${c.meter != null ? `<div class="phone-story-meter"><i style="width:${Math.min(100, Math.max(0, c.meter))}%"></i></div>` : ''}<button type="button" class="phone-story-go">${esc(st.go[1])}</button></div>
        <button type="button" class="phone-story-tap is-prev" aria-label="Өмнөх"></button><button type="button" class="phone-story-tap is-next" aria-label="Дараах"></button>`;
      view.querySelector('.phone-story-close').onclick = close; view.querySelector('.is-prev').onclick = () => step(-1); view.querySelector('.is-next').onclick = () => step(1);
      view.querySelector('.phone-story-go').onclick = () => { const k = st.go[0]; close(); const b = find(k) || originals().find(x => keyOf(x) === k); if (b) { scrollTo(0, 0); b.click(); draw(); } };
      storyTimer = setTimeout(() => step(1), 6000);
    }
    show(); view.querySelector('.phone-story-close').focus();
  }
  strip.addEventListener('click', e => { const b = e.target.closest('[data-story]'); if (b) playStory(b.dataset.story); });
  if (matchMedia('(max-width:760px)').matches) {
    const later = () => setTimeout(() => loadStories().catch(() => {}), 900);
    if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
    addEventListener('rise-data-change', () => { clearTimeout(window.__riseStoryT); window.__riseStoryT = setTimeout(() => loadStories().catch(() => {}), 300); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadStories().catch(() => {}); });
  }
  const bar = document.createElement('nav'); bar.className = 'phone-bar'; bar.setAttribute('aria-label', 'Үндсэн цэс');
  const sheet = document.createElement('dialog'); sheet.className = 'phone-sheet'; sheet.setAttribute('aria-label', 'Бүх цэс');
  document.body.append(bar, sheet); document.body.classList.add('has-phone-bar');

  const press = key => { sheet.open && sheet.close(); if (key === 'chat' && chatPanel()) return openChat(); const b = originals().find(x => keyOf(x) === key); if (!b) return; closeChat(); scrollTo(0, 0); b.click(); draw(); };
  const item = (b, label) => { const n = countOf(b); return `<button type="button" data-go="${esc(keyOf(b))}"${isOn(b) ? ' aria-current="page"' : ''}><span class="phone-icon">${iconOf(b)}${n ? `<i class="phone-count">${n > 99 ? '99+' : n}</i>` : ''}</span><span>${esc(label || nameOf(b))}</span></button>`; };
  function draw() {
    const all = originals(), main = MAIN.map(k => all.find(b => keyOf(b) === k)).filter(Boolean), rest = all.filter(b => !main.includes(b));
    const html = main.map(b => item(b, SHORT[keyOf(b)])).join('') + `<button type="button" data-more aria-haspopup="dialog"${rest.some(isOn) ? ' aria-current="page"' : ''}><span class="phone-icon${photoOf() ? ' is-face' : ''}">${photoOf() ? `<img src="${esc(photoOf())}" alt="">` : svg('<path d="M4 7h16M4 12h16M4 17h16"/>')}${rest.some(countOf) ? '<i class="phone-dot"></i>' : ''}</span><span>Цэс</span></button>`;
    drawTop();
    if (bar.dataset.html !== html) { bar.dataset.html = html; bar.innerHTML = html; }
  }
  function openSheet() {
    const photo = photoOf();
    const role = document.querySelector('#profile-toggle small')?.textContent || 'Багш', name = sessionStorage.getItem('rise-demo-name') || role;
    const chat = teacher && document.querySelector('.side-chat') ? `<button type="button" data-chat><span class="phone-icon">${svg('<path d="M4 5h16v11H9l-5 4Z"/>')}</span><span>Зурвас</span></button>` : '';
    sheet.innerHTML = `<header><span class="phone-person">${photo ? `<img src="${esc(photo)}" alt="">` : ''}<span><strong>${esc(name)}</strong><small>${esc(role)}</small></span></span><button type="button" class="phone-close" aria-label="Хаах">${svg('<path d="m7 7 10 10M17 7 7 17"/>')}</button></header>
      <div class="phone-grid">${originals().map(b => item(b)).join('')}${chat}</div>
      <footer><button type="button" data-photo>Зураг солих</button><button type="button" data-out>Системээс гарах</button></footer>`;
    sheet.showModal();
  }
  bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-more')) openSheet(); else press(b.dataset.go); });
  sheet.addEventListener('click', e => {
    if (e.target === sheet || e.target.closest('.phone-close')) { sheet.close(); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) press(b.dataset.go);
    else if (b.hasAttribute('data-chat')) { sheet.close(); openChat(); }
    else if (b.hasAttribute('data-photo')) { sheet.close(); document.querySelector('#profile-photo, .teacher-profile-menu input[type=file]')?.click(); }
    else if (b.hasAttribute('data-out')) document.querySelector('#logout, #teacher-logout')?.click();
  });
  // Сурагчид: the chosen student's details are below the list on a phone, so a tap seemed to do nothing. Go there, with a way back.
  document.addEventListener('click', e => {
    if (!matchMedia('(max-width:760px)').matches || !e.target.closest('#hub-students .students-card')) return;
    setTimeout(() => {
      const panels = document.querySelector('#hub-students .students-panels'); if (!panels) return;
      let back = document.querySelector('.phone-back');
      if (!back) { back = document.createElement('button'); back.type = 'button'; back.className = 'phone-back'; back.textContent = '← Сурагчдын жагсаалт'; back.onclick = () => scrollTo({ top: 0, behavior: 'smooth' }); }
      panels.before(back); back.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 80);
  }, true); // capture: the tap redraws the list, which detaches the tapped card
  let queued = 0;
  new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); }).observe(menu, { subtree: true, childList: true, attributes: true, characterData: true, attributeFilter: ['aria-selected', 'aria-current', 'hidden'] });
  const chatList = document.querySelector('.side-chat'); if (chatList) new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); }).observe(chatList, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  draw();
})();
