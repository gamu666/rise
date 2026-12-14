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

  const bar = document.createElement('nav'); bar.className = 'phone-bar'; bar.setAttribute('aria-label', 'Үндсэн цэс');
  const sheet = document.createElement('dialog'); sheet.className = 'phone-sheet'; sheet.setAttribute('aria-label', 'Бүх цэс');
  document.body.append(bar, sheet); document.body.classList.add('has-phone-bar');

  const press = key => { sheet.open && sheet.close(); const b = originals().find(x => keyOf(x) === key); if (!b) return; if (key !== 'chat') scrollTo(0, 0); b.click(); draw(); };
  const item = (b, label) => { const n = countOf(b); return `<button type="button" data-go="${esc(keyOf(b))}"${isOn(b) ? ' aria-current="page"' : ''}><span class="phone-icon">${iconOf(b)}${n ? `<i class="phone-count">${n > 99 ? '99+' : n}</i>` : ''}</span><span>${esc(label || nameOf(b))}</span></button>`; };
  function draw() {
    const all = originals(), main = MAIN.map(k => all.find(b => keyOf(b) === k)).filter(Boolean), rest = all.filter(b => !main.includes(b));
    const html = main.map(b => item(b, SHORT[keyOf(b)])).join('') + `<button type="button" data-more aria-haspopup="dialog"${rest.some(isOn) ? ' aria-current="page"' : ''}><span class="phone-icon">${svg('<path d="M4 7h16M4 12h16M4 17h16"/>')}${rest.some(countOf) ? '<i class="phone-dot"></i>' : ''}</span><span>Цэс</span></button>`;
    if (bar.dataset.html !== html) { bar.dataset.html = html; bar.innerHTML = html; }
  }
  function openSheet() {
    const photo = document.querySelector('.workspace-account .profile-avatar img, .teacher-profile-toggle img')?.src || '';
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
    else if (b.hasAttribute('data-chat')) { sheet.close(); document.querySelector('.side-chat').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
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
  draw();
})();
