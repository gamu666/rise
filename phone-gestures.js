// iPhone/Android touch gestures for the phone layout (2026-12-22). Works on the staff pages (employee-phone.js),
// the work page and the student page; each gesture looks for what is on the screen and does nothing otherwise.
//  - keyboard: the full-screen chat follows the visible area, so the writing box stays right above the keyboard
//  - left-edge swipe = back (only in the home-screen app / installed app: Safari has its own edge swipe)
//  - pull down at the top of a page = reload (home-screen app / installed app have no pull-to-refresh of their own)
//  - swipe a chat message to the right = reply (like Instagram)
(() => {
  if (window.__riseGestures) return; window.__riseGestures = true;
  const root = document.documentElement, body = () => document.body;
  const phone = () => matchMedia('(max-width: 760px)').matches || document.body.classList.contains('student-page') && matchMedia('(max-width: 859px)').matches;
  const app = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || !!window.Capacitor?.isNativePlatform?.();
  const buzz = () => { try { navigator.vibrate?.(10); } catch {} };
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

  // ───────────── keyboard
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty('--ph-vv-top', Math.round(vv.offsetTop) + 'px');
      root.style.setProperty('--ph-vv-h', Math.round(vv.height) + 'px');
      root.style.setProperty('--ph-kb', kb + 'px');
      body()?.classList.toggle('ph-kb-open', kb > 80);
    };
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
  }

  // ───────────── back (left-edge swipe)
  function goBack() {
    const b = body();
    const dlg = [...document.querySelectorAll('dialog[open]')].pop();
    if (dlg) { (dlg.querySelector('.student-close,.dialog-close,.phone-sheet-close,[data-close],button[aria-label="Хаах"]') || { click: () => dlg.close() }).click(); return true; }
    const story = document.querySelector('.phone-story,.student-story-view');
    if (story) { const x = story.querySelector('.student-story-close,.phone-story-close,[data-close]'); if (x) x.click(); else dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return true; }
    if (b.classList.contains('phone-chat-on')) {
      const gifs = document.querySelector('.side-chat-gifs:not([hidden]) [data-act=gif-close]'); if (gifs) { gifs.click(); return true; }
      const emoji = document.querySelector('.chat-emoji-panel .emoji-close'); if (emoji) { emoji.click(); return true; }
      const thread = document.querySelector('.side-chat-thread:not([hidden]) [data-act=back]'); if (thread && visible(thread.closest('.side-chat-thread'))) { thread.click(); return true; }
      const close = document.querySelector('.phone-chat-close'); if (close) { close.click(); return true; }
    }
    const notif = document.querySelector('.notification-overlay .notification-center-close'); if (visible(notif)) { notif.click(); return true; }
    const sback = document.querySelector('#student-back:not([hidden])'); if (visible(sback)) { sback.click(); return true; }
    const wback = document.querySelector('.back-link'); if (visible(wback)) { wback.click(); return true; }
    const homeTab = document.querySelector('.phone-bar button, .student-nav button');
    if (homeTab && homeTab.getAttribute('aria-current') !== 'page') { homeTab.click(); scrollTo(0, 0); return true; }
    return false;
  }
  let edge = null, arrow = null;
  const arrowEl = () => { if (!arrow) { arrow = document.createElement('div'); arrow.className = 'ph-edge-back'; arrow.setAttribute('aria-hidden', 'true'); arrow.innerHTML = '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>'; document.body.append(arrow); } return arrow; };
  addEventListener('touchstart', e => {
    if (!phone() || !app() || e.touches.length !== 1) return;
    const t = e.touches[0]; if (t.clientX > 24) return;
    edge = { x: t.clientX, y: t.clientY, dx: 0, lock: '' };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!edge) return; const t = e.touches[0]; const dx = t.clientX - edge.x, dy = t.clientY - edge.y;
    if (!edge.lock) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { edge = null; return; } if (dx > 10) edge.lock = 'x'; }
    if (edge.lock !== 'x') return;
    edge.dx = dx; const a = arrowEl(), p = Math.min(1, dx / 80);
    a.style.transform = `translate(${Math.min(dx, 80) - 44}px, ${t.clientY - 22}px) scale(${0.6 + p * 0.4})`; a.style.opacity = String(p); a.classList.toggle('is-ready', p >= 1);
  }, { passive: true });
  const edgeEnd = () => { if (!edge) return; const go = edge.dx >= 80; edge = null; if (arrow) { arrow.style.opacity = '0'; arrow.classList.remove('is-ready'); } if (go && goBack()) buzz(); };
  addEventListener('touchend', edgeEnd, { passive: true }); addEventListener('touchcancel', () => { edge = null; if (arrow) arrow.style.opacity = '0'; }, { passive: true });

  // ───────────── pull to refresh
  const scrollerOf = el => { for (let x = el; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowY) && x.scrollHeight > x.clientHeight + 1) return x; } return null; };
  let pull = null, ring = null;
  const ringEl = () => { if (!ring) { ring = document.createElement('div'); ring.className = 'ph-pull'; ring.setAttribute('aria-hidden', 'true'); ring.innerHTML = '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>'; document.body.append(ring); } return ring; };
  addEventListener('touchstart', e => {
    if (!phone() || !app() || e.touches.length !== 1 || edge) return;
    const b = body(); if (b.classList.contains('phone-chat-on') || document.querySelector('dialog[open],.phone-story,.student-story-view')) return;
    const t = e.touches[0], sc = scrollerOf(e.target);
    if ((sc && sc.scrollTop > 0) || scrollY > 0) return;
    if (e.target.closest('input,textarea,select,[contenteditable],.phone-stories,.side-chat')) return;
    pull = { y: t.clientY, x: t.clientX, d: 0, lock: '' };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!pull) return; const t = e.touches[0], dy = t.clientY - pull.y, dx = t.clientX - pull.x;
    if (!pull.lock) { if (Math.abs(dx) > 10 && Math.abs(dx) > dy) { pull = null; return; } if (dy > 10) pull.lock = 'y'; else if (dy < -4) { pull = null; return; } }
    if (pull.lock !== 'y') return;
    pull.d = Math.max(0, dy * 0.5); const r = ringEl(), p = Math.min(1, pull.d / 64);
    r.style.transform = `translate(-50%, ${Math.min(pull.d, 80) - 44}px) rotate(${p * 270}deg)`; r.style.opacity = String(p); r.classList.toggle('is-ready', p >= 1);
  }, { passive: true });
  addEventListener('touchend', () => {
    if (!pull) return; const go = pull.d >= 64; pull = null; if (!ring) return;
    if (go) { ring.classList.add('is-loading'); buzz(); setTimeout(() => location.reload(), 150); }
    else { ring.style.opacity = '0'; ring.classList.remove('is-ready'); }
  }, { passive: true });
  addEventListener('touchcancel', () => { pull = null; if (ring && !ring.classList.contains('is-loading')) { ring.style.opacity = '0'; ring.classList.remove('is-ready'); } }, { passive: true });

  // ───────────── swipe a chat message right to reply
  let sw = null;
  addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return; const t = e.touches[0]; if (t.clientX <= 24) return;
    const row = e.target.closest?.('.side-chat-msgs .side-chat-msg[data-mid]'); if (!row || e.target.closest('audio')) return;
    const reply = row.querySelector('[data-act=reply]'); if (!reply) return;
    sw = { row, reply, x: t.clientX, y: t.clientY, dx: 0, lock: '', bubble: row.querySelector('.side-chat-bubble') };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!sw) return; const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (!sw.lock) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } if (dx > 10) { sw.lock = 'x'; sw.row.classList.add('ph-swiping'); } else if (dx < -10) { sw = null; return; } }
    if (sw.lock !== 'x') return;
    sw.dx = Math.max(0, Math.min(72, dx * 0.6)); sw.row.style.setProperty('--ph-swipe', sw.dx + 'px'); sw.row.style.setProperty('--ph-swipe-o', Math.min(1, sw.dx / 56).toFixed(2));
    const ready = sw.dx >= 56; if (ready && !sw.row.classList.contains('ph-swipe-ready')) buzz(); sw.row.classList.toggle('ph-swipe-ready', ready);
  }, { passive: true });
  const swEnd = () => { if (!sw) return; const { row, reply, dx } = sw; sw = null; row.classList.remove('ph-swiping', 'ph-swipe-ready'); row.style.removeProperty('--ph-swipe'); row.style.removeProperty('--ph-swipe-o'); if (dx >= 56) reply.click(); };
  addEventListener('touchend', swEnd, { passive: true }); addEventListener('touchcancel', swEnd, { passive: true });
})();
