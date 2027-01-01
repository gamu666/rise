// The phone apps' look (chosen by the owner 2026-12-28/29): one violet card with the page's main figure, a calm list below,
// Onest, light and dark. Loaded in <head> before the page draws, so the right colours are there from the first frame.
// On a wide screen nothing here applies: the class `app` is set on <html> only at phone width, and app-look.css reads it.
// Styles: app-look.css. Icons: app-icons.js. Staff bars and home: employee-phone.js, app-home.js. Student pages: student-phone.js.
(() => {
  const root = document.documentElement, KEY = 'rise-theme';
  const student = /student(\.html)?$/.test(location.pathname), signIn = /staff(\.html)?$/.test(location.pathname);
  const narrow = matchMedia(`(max-width:${student ? 859 : 760}px)`), night = matchMedia('(prefers-color-scheme:dark)');
  const saved = () => { try { const v = localStorage.getItem(KEY); return ['light', 'dark'].includes(v) ? v : 'auto'; } catch { return 'auto'; } };
  const dark = () => { const v = saved(); return v === 'dark' || (v === 'auto' && night.matches); };
  function apply() {
    const on = narrow.matches, d = on && dark();
    root.classList.toggle('app', on); root.classList.toggle('app-dark', d); root.classList.toggle('app-sign-in', on && signIn);
    root.style.colorScheme = on ? (d ? 'dark' : 'light') : '';
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) { meta.dataset.wide ??= meta.content; meta.content = on ? (d ? '#0e0e13' : '#f1f1f6') : meta.dataset.wide; }
  }
  apply();
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  narrow.addEventListener('change', () => { apply(); dispatchEvent(new Event('rise-app-change')); });
  night.addEventListener('change', () => { apply(); dispatchEvent(new Event('rise-app-change')); });
  addEventListener('storage', e => { if (e.key === KEY) apply(); });

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, fill = false, size = 22) => {
    const set = window.RISE_ICONS || { b: {}, f: {} }, d = (fill && set.f[name]) || set.b[name] || set.f[name];
    return d ? `<svg class="app-i" width="${size}" height="${size}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>` : '';
  };
  const money = n => new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0)) + '₮';

  // The picture of a course in a list row; a course without a photo gets an icon tile.
  const PHOTOS = [[/экскаватор|^хмм/i, 'excavator'], [/дамп/i, 'dump'], [/ковш/i, 'loader'], [/гагнуур/i, 'welder'], [/маникюр/i, 'manicure'], [/сормуус|гоо сайхан/i, 'lash'], [/нягтлан|нярав/i, 'accounting'], [/хүний нөөц|архив/i, 'office'], [/хабэа/i, 'safety']];
  const TILES = [[/үсчин/i, 'scissors'], [/сантехник/i, 'wrench'], [/цахилгаан/i, 'lightning']];
  // Staff lists are long and the same photo would repeat on every line, so they show one icon per course.
  const MARKS = [[/экскаватор|^хмм/i, 'shovel'], [/дамп/i, 'truck'], [/ковш|ачигч/i, 'tractor'], [/кран/i, 'crane-tower'], [/гагнуур/i, 'fire'], [/маникюр|хумс/i, 'hand'], [/сормуус|гоо сайхан/i, 'eye'], [/нягтлан|нярав/i, 'calculator'], [/хүний нөөц|архив/i, 'briefcase'], [/хабэа/i, 'hard-hat'], ...TILES];
  const tile = name => `<span class="app-thumb app-tile">${icon(name, true, 20)}</span>`;
  const photo = name => `<span class="app-thumb" style="background-image:url(assets/app/course-${name}.webp)"></span>`;
  function thumb(course) {
    const c = String(course || ''), p = student && PHOTOS.find(x => x[0].test(c)); if (p) return photo(p[1]);
    return tile(((student ? TILES : MARKS).find(x => x[0].test(c)) || [0, 'graduation-cap'])[1]);
  }

  // A chip or a row with `attrs` is a button (the page wires the attribute); without it, plain text.
  // `value`, `title`, `sub` and `end` may be ready HTML: callers escape what people typed.
  const chip = c => `<button type="button" class="app-chip${c.label ? '' : ' is-round'}" ${c.attrs || ''}${c.label ? '' : ` aria-label="${esc(c.name || 'Бусад')}"`}>${c.icon ? icon(c.icon, true, 18) : c.label ? '' : icon('dots-three', false, 22)}${c.label ? `<span>${esc(c.label)}</span>` : ''}</button>`;
  const hero = ({ title = '', value = '', left = '', right = '', chips = [], cls = '' }) => `<section class="app-hero ${cls}" aria-label="${esc(title || right)}"><div class="app-hero-main">${title ? `<h2>${esc(title)}</h2>` : '<img src="assets/rise-logo.png" alt="THE RISE">'}<strong class="${String(value).replace(/<[^>]*>/g, '').length > 10 ? 'is-long' : ''}">${value}</strong></div>${left || right ? `<div class="app-hero-sub"><span>${left}</span><span>${right}</span></div>` : ''}${chips.length ? `<div class="app-chips">${chips.map(chip).join('')}</div>` : ''}</section>`;
  const brief = s => student ? s : s.replace(/ оператор(?=$| ·|, | \+)/g, '');
  const row = ({ lead = '', title, sub = '', end = '', attrs = '', tint = '' }) => `<${attrs ? 'button type="button"' : 'div'} class="app-row${tint ? ' is-' + tint : ''}" ${attrs}>${lead}<span class="app-row-copy"><b>${title}</b>${sub ? `<span>${brief(sub)}</span>` : ''}</span>${end ? `<span class="app-row-end">${end}</span>` : ''}</${attrs ? 'button' : 'div'}>`;
  const card = (title, rows, more = '') => `<section class="app-card"><header><h2>${esc(title)}</h2>${more}</header>${rows.join('')}</section>`;

  // A bottom sheet with a list of choices: [{ icon, label, sub, on, run }].
  function sheet(title, items) {
    const d = document.createElement('dialog'); d.className = 'app-sheet'; d.setAttribute('aria-label', title);
    d.innerHTML = `<header><h2>${esc(title)}</h2><button type="button" class="app-close" aria-label="Хаах">${icon('x', false, 18)}</button></header>${items.map((x, i) => row({ lead: tile(x.icon), title: esc(x.label), sub: esc(x.sub || ''), end: x.on ? icon('check', false, 20) : '', attrs: `data-i="${i}"${x.on ? ' aria-current="true"' : ''}` })).join('')}`;
    d.addEventListener('click', e => {
      if (e.target === d || e.target.closest('.app-close')) { d.close(); return; }
      const b = e.target.closest('[data-i]'); if (!b) return; d.close(); items[b.dataset.i].run();
    });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  // Light, dark or as the phone is set. Shown in the menu (staff) and on the profile page (student).
  const MODES = [['auto', 'Автомат', 'circle-half'], ['light', 'Цайвар', 'sun'], ['dark', 'Бараан', 'moon']];
  const modes = () => `<div class="app-modes" role="group" aria-label="Дэлгэцийн өнгө">${MODES.map(([k, label, i]) => `<button type="button" data-theme-mode="${k}" aria-pressed="${saved() === k}">${icon(i, false, 18)}<span>${label}</span></button>`).join('')}</div>`;
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-theme-mode]'); if (!b) return;
    try { if (b.dataset.themeMode === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, b.dataset.themeMode); } catch {}
    apply(); dispatchEvent(new Event('rise-app-change')); document.querySelectorAll('[data-theme-mode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.themeMode === saved())));
  });

  window.RISE_APP = { on: () => narrow.matches, dark: () => root.classList.contains('app-dark'), esc, icon, money, thumb, tile, photo, chip, hero, row, card, sheet, modes };
})();
