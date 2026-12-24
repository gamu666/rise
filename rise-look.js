// The navy block with a page's figures (owner's choice, 2026-12-23). One per page, real figures only.
// RISE_SUM({ when: 'Сүүлийн 30 хоног', figs: [['Шинэ', '14', '14 (full)']], bars: [['Ирсэн', 14]] }) returns its HTML.
// A figure is [label, text, short text for phones]; a bar is [label, number, text shown above it].
window.RISE_SUM = ({ when, figs = [], bars = [], last = bars.length - 1, name = '' }) => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const top = Math.max(1, ...bars.map(b => Number(b[1]) || 0));
  const text = f => f[2] == null || f[2] === f[1] ? esc(f[1]) : `<span class="lk-full">${esc(f[1])}</span><span class="lk-short" aria-hidden="true">${esc(f[2])}</span>`;
  return `<section class="lk-sum${bars.length ? '' : ' lk-solo'}"${name ? ` data-sum="${esc(name)}"` : ''} aria-label="${esc(when)}"><div><span class="lk-when">${esc(when)}</span><div class="lk-figs">${figs.map(f => `<div><small>${esc(f[0])}</small><b>${text(f)}</b></div>`).join('')}</div></div>${
    bars.length ? `<div class="lk-bars">${bars.map((b, i) => `<div${i === last ? ' class="on"' : ''}><b>${esc(b[2] ?? b[1])}</b><i style="height:${Math.round((Number(b[1]) || 0) / top * 52)}px"></i><small>${esc(b[0])}</small></div>`).join('')}</div>` : ''}</section>`;
};
