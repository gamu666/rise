// Award stars of managers (owner request 2026-12-24): silver, gold, diamond and rainbow. Each star has its own monthly
// income and its own bonus, paid with the salary; at the end of the year the stars count towards the KPI.
// A month gives one star, the highest its approved income reaches (the same payments Зорилго counts, Ulaanbaatar months).
// Both amounts are data (public.bonus_stars, supabase/migrations/2026-12-24-bonus-stars.sql): the general director sets
// them on Манай баг, and a rule holds from its month on. In a month without a rule nobody has a star. Level-1 managers only.
// The team pages (manager-role-workflows.js, manager-director-views.js) leave an empty strip: any element with data-star-owner="<profile id>" is painted here.
// manager-bonus.js draws Зорилго.
(() => {
  if (!window.RISE) return;
  // two flat tones per star, five pairs for the rainbow (logo colours and the gold star's yellow)
  const STARS = [
    { key: 'silver', name: 'Мөнгөн од', tones: [['#d5d9e6', '#a4abc0']] },
    { key: 'gold', name: 'Алтан од', tones: [['#ffd454', '#eda71a']] },
    { key: 'diamond', name: 'Алмазан од', tones: [['#b4e6ff', '#45aef0']] },
    { key: 'rainbow', name: 'Солонгон од', tones: [['#f06aa9', '#d23c86'], ['#ffd454', '#eda71a'], ['#8fdcff', '#45aef0'], ['#6f8dff', '#3d5fe0'], ['#a093ff', '#5646ee']] }
  ];
  // a five-point star cut from its centre into ten flat facets, the left of each point light and the right dark
  const at = (i, r) => { const a = (i * 36 - 90) * Math.PI / 180; return (12 + r * Math.cos(a)).toFixed(2) + ' ' + (12.8 + r * Math.sin(a)).toFixed(2); };
  const outline = 'M' + Array.from({ length: 10 }, (_, i) => at(i, i % 2 ? 5.1 : 11)).join('L') + 'Z';
  const icon = key => { const { tones } = STARS.find(s => s.key === key); return `<svg class="star-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${outline}" fill="${tones[0][1]}"/>${Array.from({ length: 5 }, (_, p) => { const [light, dark] = tones[p % tones.length], tip = at(p * 2, 11); return `<path d="M12 12.8L${at(p * 2 + 9, 5.1)}L${tip}Z" fill="${light}"/><path d="M12 12.8L${tip}L${at(p * 2 + 1, 5.1)}Z" fill="${dark}"/>`; }).join('')}</svg>`; };

  const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }), monthOf = when => dayFormat.format(new Date(when)).slice(0, 7);
  const thisMonth = () => monthOf(Date.now());
  let rules = null, ready = false; // [{ month: '2026-12', stars: { gold: { threshold, amount } } }], newest first
  const use = rows => {
    const months = new Map();
    (rows || []).forEach(r => { const m = String(r.from_month).slice(0, 7); if (!months.has(m)) months.set(m, {}); if (Number(r.threshold) > 0) months.get(m)[r.star] = { threshold: Number(r.threshold), amount: Number(r.amount) || 0 }; });
    rules = [...months].map(([month, stars]) => ({ month, stars })).sort((a, b) => b.month.localeCompare(a.month));
  };
  // the stars given in a month, lowest first; empty when no rule covers it
  const ladder = (month = thisMonth()) => { const rule = rules?.find(r => r.month <= month)?.stars || {}; return STARS.filter(s => rule[s.key]).map(s => ({ ...s, ...rule[s.key] })); };
  const reached = (income, month) => ladder(month).filter(s => income >= s.threshold).pop() || null;
  const incomes = list => { const months = new Map(); (list || []).forEach(s => (s.payments || []).forEach(p => { const m = monthOf(p.recordedAt); months.set(m, (months.get(m) || 0) + (Number(p.amount) || 0)); })); return months; };
  const count = (list, year = thisMonth().slice(0, 4)) => { const n = Object.fromEntries(STARS.map(s => [s.key, 0])); incomes(list).forEach((sum, month) => { const star = month.startsWith(year) && reached(sum, month); if (star) n[star.key]++; }); return n; };

  const label = n => 'Энэ оны од: ' + STARS.map(s => s.name.replace(' од', '').toLowerCase() + ' ' + n[s.key]).join(', ');
  const row = list => { const n = ready ? count(list) : null; return STARS.map(s => `<span${n && n[s.key] ? ' class="on"' : ''} title="${s.name}">${icon(s.key)}<b>${n ? n[s.key] : ' '}</b></span>`).join(''); };
  const paint = (root = document) => root.querySelectorAll('[data-star-owner]').forEach(el => {
    const member = (window.RISE_ROLE_MEMBERS || []).find(m => m.id === el.dataset.starOwner); if (!member) return;
    el.innerHTML = row(member.students); el.setAttribute('role', 'img'); el.setAttribute('aria-label', label(count(member.students)));
  });

  const changed = () => { paint(); dispatchEvent(new Event('rise-stars')); };
  const load = async () => { const { data, error } = await RISE.sb.from('bonus_stars').select('star,from_month,threshold,amount'); use(error ? [] : data); ready = true; changed(); };
  addEventListener('rise-data-change', () => setTimeout(paint));
  window.RISE_STARS = { STARS, icon, ladder, reached, count, row, paint, label };
  load().catch(() => { use([]); ready = true; changed(); });

  // Одны дүрэм: the general director sets the income and the bonus of each star.
  if (Number(window.RISE_CONFIG?.staffLevel || 1) !== 4) return;
  const number = v => Number(String(v).replace(/[^\d]/g, '')), grouped = n => n ? Number(n).toLocaleString('en-US') : '';
  const dialog = document.createElement('dialog');
  dialog.className = 'crm-dialog star-rules'; dialog.setAttribute('aria-labelledby', 'star-rules-title'); document.body.append(dialog);
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  window.RISE_STARS.edit = () => {
    // the newest rule, also one that starts in a later month: saving replaces it from the chosen month on
    const month = thisMonth(), first = !rules?.length, now = rules?.[0]?.stars || {}, from = first || rules[0].month < month ? month : rules[0].month;
    dialog.innerHTML = `<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="star-rules-title">Одны дүрэм</h2><p class="crm-dialog-meta">Менежер нэг сард хүрсэн хамгийн өндөр нэг одоо авна. Орлогыг хоосон орхивол тэр одыг өгөхгүй.</p>
      <form class="crm-form" novalidate>${STARS.map(s => `<section class="form-part star-rule"><h3>${icon(s.key)}${s.name}</h3><div class="crm-two">
        <label>Сарын орлого (₮)<input name="${s.key}-threshold" inputmode="numeric" autocomplete="off" maxlength="15" value="${grouped(now[s.key]?.threshold)}" aria-label="${s.name}, сарын орлого"></label>
        <label>Урамшуулал (₮)<input name="${s.key}-amount" inputmode="numeric" autocomplete="off" maxlength="15" value="${grouped(now[s.key]?.amount)}" aria-label="${s.name}, урамшуулал"></label></div></section>`).join('')}
        <section class="form-part"><label>Аль сараас тоолох<input name="from" type="month" required min="${first ? month.slice(0, 4) + '-01' : month}" value="${from}"></label></section>
        <p class="crm-error" role="alert" hidden></p><button type="submit" class="save-button">Хадгалах</button></form>`;
    const form = dialog.querySelector('form'), error = form.querySelector('.crm-error'), button = form.querySelector('.save-button');
    dialog.querySelector('.dialog-close').onclick = () => dialog.close();
    form.addEventListener('input', e => { if (e.target.inputMode === 'numeric') e.target.value = grouped(number(e.target.value)); });
    form.onsubmit = async e => {
      e.preventDefault(); error.hidden = true;
      const fail = text => { error.textContent = text; error.hidden = false; };
      const stars = {}; let last = 0;
      for (const s of STARS) {
        const threshold = number(form.elements[s.key + '-threshold'].value), amount = number(form.elements[s.key + '-amount'].value);
        if (!threshold && amount) return fail(s.name + ': хэдэн төгрөгийн орлогоор авахыг оруулна уу.');
        if (!threshold) continue;
        if (threshold <= last) return fail(s.name + ': орлого нь өмнөх одныхоос их байх ёстой.');
        stars[s.key] = { threshold, amount }; last = threshold;
      }
      if (!/^\d{4}-\d{2}$/.test(form.elements.from.value)) return fail('Аль сараас тоолохыг сонгоно уу.');
      button.disabled = true;
      try {
        const { error: refused } = await RISE.sb.rpc('set_bonus_stars', { p_from: form.elements.from.value + '-01', p_stars: stars });
        if (refused) throw refused;
        await load(); dialog.close(); if (typeof toast === 'function') toast('Одны дүрэм хадгалагдлаа.');
      } catch (err) { fail(RISE.message?.(err) || err.message); } finally { button.disabled = false; }
    };
    dialog.showModal();
  };
})();
