// The navy block with a page's figures (owner's choice, 2026-12-23). One per page, real figures only.
// RISE_SUM({ when: 'Сүүлийн 30 хоног', figs: [['Шинэ', '14', '14 (full)']], bars: [['Ирсэн', 14]] }) returns its HTML.
// `app` is the same block as the phone draws it (app-look.js, RISE_APP.hero): one main figure and the page's chips; computers hide it.
// A figure is [label, text, short text for phones]; a bar is [label, number, text shown above it].
window.RISE_SUM = ({ when, figs = [], bars = [], last = bars.length - 1, name = '', app = null }) => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const top = Math.max(1, ...bars.map(b => Number(b[1]) || 0));
  const text = f => f[2] == null || f[2] === f[1] ? esc(f[1]) : `<span class="lk-full">${esc(f[1])}</span><span class="lk-short" aria-hidden="true">${esc(f[2])}</span>`;
  return `<section class="lk-sum${bars.length ? '' : ' lk-solo'}"${name ? ` data-sum="${esc(name)}"` : ''} aria-label="${esc(when)}"><div><span class="lk-when">${esc(when)}</span><div class="lk-figs">${figs.map(f => `<div><small>${esc(f[0])}</small><b>${text(f)}</b></div>`).join('')}</div></div>${
    bars.length ? `<div class="lk-bars">${bars.map((b, i) => `<div${i === last ? ' class="on"' : ''}><b>${esc(b[2] ?? b[1])}</b><i style="height:${Math.round((Number(b[1]) || 0) / top * 52)}px"></i><small>${esc(b[0])}</small></div>`).join('')}</div>` : ''}</section>${app && window.RISE_APP ? `<div class="lk-phone">${RISE_APP.hero(app)}</div>` : ''}`;
};

/* The mouse wheel works wherever the pointer is on a page. Each page scrolls inside a sheet or a list, so beside it (the empty sides of a
   wide window, the page head) the wheel did nothing and the page looked stuck. There the turn goes to the largest list on the page. */
(() => {
  const scrolls = e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);
  document.addEventListener('wheel', e => {
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || innerWidth <= 760) return;
    const main = e.target.closest?.('.main-column,.teacher-main');
    if (!main || e.target.closest('dialog,.notification-overlay')) return;
    for (let p = e.target; p !== main; p = p.parentElement) if (scrolls(p)) return;
    let best = null, size = 0;
    for (const el of main.querySelectorAll('*')) {
      if (el.matches('textarea,select') || !el.offsetParent || el.scrollHeight <= el.clientHeight + 1 || !scrolls(el) || el.closest('dialog')) continue;
      const area = el.clientWidth * el.clientHeight;
      if (area > size) { best = el; size = area; }
    }
    best?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1) });
  }, { passive: true });
})();
