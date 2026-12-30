/* The staff look for a computer (desk-look.css). Loaded in <head> so the class is there before the first paint.
   html.desk is set from 1024 px up; narrower windows and phones keep their own styles. */
(() => {
  const root = document.documentElement, wide = matchMedia('(min-width: 1024px)'), onWork = /\/work(\.html)?$/.test(location.pathname);
  /* work.html is a separate, older program: only its two pages that the dashboards lead to (staff accounts, figures) take this look */
  const here = () => !onWork || /^#\/(accounts|stats)/.test(location.hash);
  const sync = () => { root.classList.toggle('desk', wide.matches && here()); window.dispatchEvent(new Event('rise-desk-change')); };
  sync(); wide.addEventListener('change', sync);
  if (onWork) { root.classList.add('desk-work'); let was = here(); addEventListener('hashchange', () => { if (was !== here() && wide.matches) location.reload(); was = here(); }); }
  const teacher = /\/teacher(\.html)?$/.test(location.pathname);
  root.dataset.dkRole = teacher ? 'teacher' : onWork ? 'work' : (location.pathname.match(/\/([a-z-]+?)(\.html)?$/) || [])[1] || '';

  /* the dashboard's menu on the accounts page: each word opens that page of the dashboard */
  const BOARD = { 2: 'senior-manager', 3: 'branch-director', 4: 'general-director' };
  function rail() {
    const nav = document.createElement('nav'), level = (() => { try { return Number(sessionStorage.getItem('rise-demo-level')); } catch { return 0; } })(), board = BOARD[level] || 'general-director';
    nav.className = 'framed-rail'; nav.setAttribute('aria-label', 'Цэс');
    const keys = ['profile', 'planner', 'crm', 'students', ...(level > 1 || !level ? ['team'] : []), 'classes', 'goal', 'ranking', 'attendance-toggle', 'files', 'notif'];
    nav.innerHTML = `<a class="brand" href="${board}" aria-label="THE RISE"><img src="assets/figma/rise.webp" alt="THE RISE"></a><div class="figma-menu">${keys.map(k => `<button type="button" ${k === 'attendance-toggle' ? `id="${k}"` : `data-hub="${k}"`}></button>`).join('')}<button type="button" id="accounts-link" aria-selected="true"></button></div><div class="workspace-account"><button type="button" id="profile-toggle" class="profile" aria-label="Миний мэдээлэл"><span class="avatar profile-avatar"></span></button></div>`;
    nav.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.matches('.dk-bell')) return; if (b.id === 'accounts-link') { location.hash = '#/accounts'; return; } if (b.id === 'profile-toggle') { location.hash = '#/profile'; return; } location.href = board + '#go=' + (b.dataset.hub || b.id); });
    document.querySelector('.app').prepend(nav);
    const face = () => { const from = document.querySelector('#me-av img'), to = nav.querySelector('.avatar'); if (from && !to.firstChild) to.append(from.cloneNode()); return !!to.firstChild; };
    const t = setInterval(() => face() && clearInterval(t), 500);
  }
  /* an address such as general-director#go=crm opens that page */
  const go = /^#go=([\w-]+)$/.exec(location.hash)?.[1];
  if (go && !onWork) { history.replaceState(null, '', location.pathname + location.search); addEventListener('load', () => { let n = 0, seen = 0; const t = setInterval(() => { const b = [...document.querySelectorAll('.figma-menu button,.teacher-nav button')].find(x => (x.dataset.view || x.dataset.hub || x.id) === go); if (b && (b.getAttribute('aria-selected') === 'true' || go === 'notif' && document.querySelector('.notification-overlay'))) seen++; else { seen = 0; b?.click(); } if (seen > 2 || ++n > 40) clearInterval(t); }, 250); }, { once: true }); }

  document.addEventListener('DOMContentLoaded', () => {
    const ic = window.DK_ICON; if (!ic) return; if (onWork) { if (!root.classList.contains('desk')) return; rail(); }
    const $ = (s, r = document) => r.querySelector(s), nav = $(teacher ? '.teacher-nav' : '.figma-menu'); if (!nav) return;
    const director = onWork || /general/.test(root.dataset.dkRole);

    /* menu: one icon family, the words staff use, and the bell beside the profile picture */
    const ITEMS = teacher
      ? { home: ['house', 'Нүүр'], today: ['calendar-check', 'Өнөөдөр'], courses: ['book-open', 'Сургалтууд'], students: ['student', 'Сурагчид'], assignments: ['clipboard-text', 'Даалгавар'], messages: ['megaphone', 'Ангийн зар'], 'teacher-time-toggle': ['clock', 'Цаг бүртгэл'] }
      : { profile: ['house', 'Нүүр'], planner: ['calendar-check', 'Өнөөдөр'], crm: ['phone-call', 'Харилцагч'], students: director ? ['users', 'Менежерүүд'] : ['student', 'Сурагчид'], team: ['users-three', 'Манай баг'],
        classes: ['chalkboard-teacher', 'Анги'], goal: ['target', 'Зорилго'], ranking: ['trophy', 'Багийн амжилт'], 'attendance-toggle': ['clock', 'Цаг бүртгэл'], files: ['folder', 'Файлууд'], 'accounts-link': ['identification-card', 'Данс'], 'certificate-toggle': ['certificate', 'Сертификат'] };
    const keyOf = b => b.dataset.view || b.dataset.hub || b.id || '';
    const dress = () => {
      for (const b of nav.children) {
        const it = ITEMS[keyOf(b)]; if (!it || $('.dk-nav', b)) continue;
        b.insertAdjacentHTML('afterbegin', `<span class="dk-nav" aria-hidden="true">${ic(it[0], 24, 'r')}${ic(it[0] + '-fill', 24, 'f')}</span>`);
        const label = $('.nav-label', b) || [...b.children].find(e => e.tagName === 'SPAN' && !/dk-nav|unread|badge|count/.test(e.className));
        if (label && root.classList.contains('desk')) { if (label.textContent.trim() !== it[1]) { b.dataset.dkWas = label.textContent; label.textContent = it[1]; } }
        else if (!label) b.insertAdjacentHTML('beforeend', `<span class="nav-label">${it[1]}</span>`);
        b.title = it[1];
      }
    };
    const account = () => $(teacher ? '.teacher-account' : '.workspace-account');
    const notice = () => $(teacher ? '[data-teacher-notices]' : '.figma-menu [data-hub=notif]');
    const bell = document.createElement('button'); bell.type = 'button'; bell.className = 'dk-bell'; bell.setAttribute('aria-label', 'Мэдэгдэл'); bell.title = 'Мэдэгдэл';
    bell.innerHTML = ic('bell', 26, 'r') + ic('bell-fill', 26, 'f') + '<u hidden></u>';
    bell.addEventListener('click', e => { e.stopPropagation(); notice()?.click(); });
    const count = () => {
      const n = notice(), v = (n && $('.hub-unread,.teacher-notification-count,.hub-badge', n)?.textContent.trim()) || '', u = bell.lastElementChild;
      if (u.textContent !== v) u.textContent = v; u.hidden = !v || v === '0';
      const open = !!$('.notification-overlay'); if (open !== (bell.getAttribute('aria-current') === 'page')) open ? bell.setAttribute('aria-current', 'page') : bell.removeAttribute('aria-current');
    };
    const profile = () => {
      const a = account(); if (!a) return; if (!bell.isConnected) a.append(bell);
      const menu = $('.profile-menu,.teacher-profile-menu', a) || $('.profile-menu,.teacher-profile-menu'); if (!menu) return;
      if (!$('.dk-who', menu)) {
        const g = k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
        const who = document.createElement('div'); who.className = 'dk-who';
        who.append(Object.assign(document.createElement('b'), { textContent: g('rise-demo-name') }), Object.assign(document.createElement('span'), { textContent: g('rise-demo-title') || (teacher ? 'Багш' : '') }));
        menu.prepend(who);
      }
      if (teacher && !$('.dk-out', menu)) {
        const out = document.createElement('button'); out.type = 'button'; out.className = 'dk-out'; out.textContent = 'Гарах';
        out.addEventListener('click', () => $('#teacher-logout')?.click()); menu.append(out);
      }
    };

    /* the page that is open, for the styles */
    const page = () => {
      const b = nav.querySelector(teacher ? '[aria-current=page]' : '[aria-selected=true]');
      const k = $('.notification-overlay') ? 'notif' : b ? keyOf(b) : '';
      const p = { profile: 'home', 'teacher-time-toggle': 'time', 'attendance-toggle': 'time' }[k] || k;
      if (root.dataset.dkPage !== p) { root.dataset.dkPage = p; window.dispatchEvent(new CustomEvent('rise-desk-page', { detail: p })); }
    };
    const undress = () => nav.querySelectorAll('[data-dk-was]').forEach(b => { const l = $('.nav-label', b) || [...b.children].find(e => e.tagName === 'SPAN' && !/dk-nav|unread|badge|count/.test(e.className)); if (l) l.textContent = b.dataset.dkWas; delete b.dataset.dkWas; $('.dk-nav', b)?.remove(); });
    /* a phone or a narrow window keeps its own menu */
    const all = () => { if (root.classList.contains('desk')) { dress(); profile(); count(); } else undress(); page(); };
    all(); setTimeout(all, 0); addEventListener('rise-desk-change', all);
    new MutationObserver(all).observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-current', 'hidden'], characterData: true });
    const main = $(teacher ? '.teacher-main' : '#overview'); if (main) new MutationObserver(() => { count(); page(); }).observe(main, { childList: true });
    nav.addEventListener('click', () => window.RISE_CHAT_WIDE?.(false));

    /* chat: how many unread messages wait in the list, on the back arrow of an open conversation */
    const chat = () => {
      const total = $('.side-chat-total'), back = $('.side-chat-thread-head [data-act=back]'); if (!total || !back) return !1;
      const put = () => { const v = total.hidden ? '' : total.textContent.trim(); v && v !== '0' ? back.dataset.unread = v : delete back.dataset.unread; };
      new MutationObserver(put).observe(total, { childList: true, characterData: true, subtree: true, attributes: true }); put(); return !0;
    };
    if (!chat()) { const t = setInterval(() => chat() && clearInterval(t), 700); }
  });
})();
