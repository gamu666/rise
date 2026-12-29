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
  const A = window.RISE_APP, ICON = { profile: 'house', home: 'house', planner: 'calendar-dots', today: 'calendar-dots', crm: 'users', classes: 'graduation-cap', courses: 'book-open', students: 'user-focus', goal: 'target', ranking: 'star', team: 'storefront', chat: 'chat-circle', messages: 'megaphone', files: 'folder', notif: 'bell', assignments: 'clipboard-text', 'attendance-toggle': 'clock', 'teacher-time-toggle': 'clock', 'accounts-link': 'identification-card' };
  const iconName = b => ICON[keyOf(b)] || (nameOf(b).startsWith('Мэдэгдэл') ? 'bell' : 'squares-four');
  // 2026-12-29 the look the owner chose: the home page shows the person, today's check-in, the bell and the chat; every other
  // page shows its own name with its search, the bell and one round button for its main action. The page's own head is hidden
  // (app-look.css) and these buttons press the real ones, so every page keeps working as on a computer.
  const top = document.createElement('header'); top.className = 'phone-top';
  document.body.prepend(top); const homePage = window.RISE_APP_HOME; if (homePage) top.after(homePage.el);
  const HOME = teacher ? 'home' : 'profile', CLOCK = teacher ? 'teacher-time-toggle' : 'attendance-toggle';
  const find = key => originals().find(b => keyOf(b) === key), bell = () => find('notif') || originals().find(b => nameOf(b).startsWith('Мэдэгдэл'));
  const chatUnread = () => document.querySelectorAll('.side-chat-row.unread').length;
  const seen = s => [...document.querySelectorAll(s)].find(x => x.getClientRects().length || x.closest('.library-header,.planner-heading,.teacher-page-head,.att-head')?.parentElement?.getClientRects().length);
  const mainAction = () => seen('.library-header .library-upload:not(.class-outline),.planner-heading .planner-primary,.teacher-main .teacher-filter-bar .teacher-dark:not([data-teacher-action=attendance])');
  const notifOpen = () => [...document.querySelectorAll('.notification-overlay .notification-center')].find(x => x.getClientRects().length);
  const studentOpen = () => document.body.classList.contains('app-student-open') && [...document.querySelectorAll('#hub-students .students-panels')].find(x => x.getClientRects().length);
  const backAction = () => notifOpen()?.querySelector('.notification-center-close') || (studentOpen() ? { click: () => document.body.classList.remove('app-student-open') } : null) || seen('.class-back,.teacher-back,.director-back:not([hidden])');
  const searchBox = () => [...document.querySelectorAll('.library-toolbar,.students-toolbar,.students-filters,.role-directory-search,.teacher-filter-bar:has(input)')].find(x => x.parentElement?.getClientRects().length && !x.closest('.director-manager-view'));
  function drawTop() {
    const notif = bell(), chatItem = find('chat'), chat = chatItem || document.querySelector('.side-chat'), here = originals().find(isOn), home = !here || keyOf(here) === HOME;
    const n = notif ? countOf(notif) : 0, m = chatItem ? countOf(chatItem) || chatUnread() : chatUnread();
    const atHome = !!homePage && home && !seen('.crm-home,.file-home,.class-home,.att-page,.center-page,.notification-center'), badge = v => v ? `<i class="phone-count">${v > 99 ? '99+' : v}</i>` : '';
    const round = (key, name, icon, count = 0, attrs = '') => `<button type="button" data-top="${key}" aria-label="${name}${count ? ' (' + count + ')' : ''}" ${attrs}>${A.icon(icon)}${badge(count)}</button>`;
    const bellBtn = notif ? round('notif', 'Мэдэгдэл', 'bell', n) : '', chatBtn = chat ? round('chat', 'Зурвас', 'chat-circle', m) : '';
    let html;
    if (atHome) {
      const p = homePage.pill(), photo = photoOf();
      html = `<button type="button" class="phone-me" data-top="menu" aria-label="Цэс">${photo ? `<img src="${esc(photo)}" alt="">` : A.icon('user')}</button><button type="button" class="phone-pill" data-top="clock" data-state="${level === 4 ? '' : p.state}">${esc(level === 4 ? 'Ирц' : p.text)}</button><span class="phone-group">${bellBtn}${chatBtn}</span>${round('add', 'Шинээр нэмэх', 'plus', 0, 'class="phone-plus"')}`;
    } else {
      const back = backAction(), over = notifOpen() || studentOpen(), act = !over && mainAction(), search = !over && searchBox(), head = !back || notifOpen() ? null : seen(over ? '#hub-students .student-hero-copy h1 strong' : '.library-header h1,.teacher-detail-hero h2,.role-team-heading h1');
      const title = head?.textContent.trim() || (here ? SHORT[keyOf(here)] || nameOf(here).replace(/\d+\+?$/, '') : seen('main h1,.workspace h1')?.textContent.trim() || '');
      html = `${back ? round('back', 'Буцах', 'caret-left', 0, 'class="phone-round"') : ''}<h1>${esc(title)}</h1><span class="phone-group">${search ? round('search', 'Хайх', 'magnifying-glass', 0, `aria-expanded="${document.body.classList.contains('app-search')}"`) + bellBtn : bellBtn + chatBtn}</span>${act ? round('act', (act.getAttribute('aria-label') || act.textContent).replace('+', '').trim(), 'plus', 0, 'class="phone-plus"') : ''}`;
    }
    if (top.dataset.html !== html) { top.dataset.html = html; top.innerHTML = html; }
    if (homePage) { const was = homePage.el.hidden; homePage.el.hidden = !atHome || !A.on(); document.body.classList.toggle('app-at-home', atHome); if (atHome) { if (was) homePage.load(); homePage.draw(); } }
  }
  top.addEventListener('click', e => {
    const b = e.target.closest('[data-top]'); if (!b) return; const k = b.dataset.top;
    if (k === 'notif') { const n = bell(); if (n) { scrollTo(0, 0); n.click(); draw(); } }
    else if (k === 'chat') openChat();
    else if (k === 'menu') openSheet();
    else if (k === 'clock') press(CLOCK);
    else if (k === 'add') homePage.add();
    else if (k === 'act') mainAction()?.click();
    else if (k === 'back') { backAction()?.click(); scrollTo(0, 0); draw(); }
    else if (k === 'search') { const on = document.body.classList.toggle('app-search'); if (on) { scrollTo(0, 0); searchBox()?.querySelector('input')?.focus(); } drawTop(); }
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
  addEventListener('rise-app-change', () => setTimeout(draw));

  const bar = document.createElement('nav'); bar.className = 'phone-bar'; bar.setAttribute('aria-label', 'Үндсэн цэс');
  const sheet = document.createElement('dialog'); sheet.className = 'phone-sheet'; sheet.setAttribute('aria-label', 'Бүх цэс');
  document.body.append(bar, sheet); document.body.classList.add('has-phone-bar');

  const press = key => { sheet.open && sheet.close(); document.body.classList.remove('app-search', 'app-student-open'); if (key === 'chat' && chatPanel()) return openChat(); const b = originals().find(x => keyOf(x) === key); if (!b) return; closeChat(); scrollTo(0, 0); b.click(); draw(); };
  const item = (b, label) => { const n = countOf(b); return `<button type="button" data-go="${esc(keyOf(b))}"${isOn(b) ? ' aria-current="page"' : ''}><span class="phone-icon">${A.icon(iconName(b), isOn(b))}${n ? `<i class="phone-count">${n > 99 ? '99+' : n}</i>` : ''}</span><span>${esc(label || nameOf(b))}</span></button>`; };
  function draw() {
    const all = originals(), main = MAIN.map(k => all.find(b => keyOf(b) === k)).filter(Boolean), rest = all.filter(b => !main.includes(b));
    const html = main.map(b => item(b, SHORT[keyOf(b)])).join('') + `<button type="button" data-more aria-haspopup="dialog"${rest.some(isOn) ? ' aria-current="page"' : ''}><span class="phone-icon">${A.icon('squares-four', rest.some(isOn))}${rest.some(b => countOf(b) && b !== bell() && keyOf(b) !== 'chat') ? '<i class="phone-dot"></i>' : ''}</span><span>Цэс</span></button>`;
    drawTop();
    if (bar.dataset.html !== html) { bar.dataset.html = html; bar.innerHTML = html; }
  }
  function openSheet() {
    const photo = photoOf();
    const role = document.querySelector('#profile-toggle small')?.textContent || 'Багш', name = sessionStorage.getItem('rise-demo-name') || role;
    const chat = teacher && document.querySelector('.side-chat') ? `<button type="button" data-chat><span class="phone-icon">${A.icon('chat-circle')}</span><span>Зурвас</span></button>` : '';
    sheet.innerHTML = `<header><span class="phone-person">${photo ? `<img src="${esc(photo)}" alt="">` : ''}<span><strong>${esc(name)}</strong><small>${esc(role)}</small></span></span><button type="button" class="phone-close" aria-label="Хаах">${A.icon('x', false, 18)}</button></header>
      <div class="phone-grid">${originals().map(b => item(b)).join('')}${chat}</div>
      ${A.modes()}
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
      if (A.on() && CSS.supports('selector(:has(a))')) { document.body.classList.add('app-student-open'); scrollTo(0, 0); draw(); return; }
      let back = document.querySelector('.phone-back');
      if (!back) { back = document.createElement('button'); back.type = 'button'; back.className = 'phone-back'; back.textContent = '← Сурагчдын жагсаалт'; back.onclick = () => scrollTo({ top: 0, behavior: 'smooth' }); }
      panels.before(back); back.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 80);
  }, true); // capture: the tap redraws the list, which detaches the tapped card
  window.RISE_PHONE = { press, draw, rest: () => originals().filter(b => !MAIN.includes(keyOf(b))).map(b => ({ key: keyOf(b), label: nameOf(b).replace(/\d+\+?$/, ''), icon: iconName(b) })) };
  let queued = 0;
  // a page that draws itself again (a class opened, a list filtered) may change its title and buttons
  const pages = document.querySelector('.workspace, .teacher-main'); if (pages) new MutationObserver(() => { if (A.on() && !queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); }).observe(pages, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  // the page itself may be drawn a moment after its menu button turns on, so the top row is worked out once more
  let late = 0; const soon = () => { clearTimeout(late); late = setTimeout(draw, 120); };
  new MutationObserver(() => { soon(); if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); }).observe(menu, { subtree: true, childList: true, attributes: true, characterData: true, attributeFilter: ['aria-selected', 'aria-current', 'hidden'] });
  const chatList = document.querySelector('.side-chat'); if (chatList) new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); }).observe(chatList, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  draw();
})();
