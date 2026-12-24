// Зорилт тавих: a leader sets a person's income and new-student targets for a day, a week and a month. Saved on the server
// (public.staff_targets, supabase/migrations/2026-12-14-daily-work.sql); Зорилго and its percentages read them.
(() => {
  if (Number(window.RISE_CONFIG?.staffLevel || 1) < 2 || !window.RISE) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DEFAULT = { revenue: [1000000, 3000000, 8000000], students: [2, 6, 15] }, PERIOD = ['Өдөр', '7 хоног', 'Сар'];
  const dialog = document.createElement('dialog');
  dialog.className = 'crm-dialog'; dialog.setAttribute('aria-labelledby', 'target-dialog-title'); document.body.append(dialog);
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  window.RISE_SET_TARGETS = member => {
    const now = member.targets || DEFAULT;
    const row = (key, label) => `<section class="form-part" data-part="${key === 'revenue' ? 'pay' : 'person'}"><h3>${label}</h3><div class="crm-three">${PERIOD.map((p, i) => `<label>${p}<input name="${key}${i}" type="number" required min="1" step="1" inputmode="numeric" value="${esc(now[key][i])}" aria-label="${label}, ${p}"></label>`).join('')}</div></section>`;
    dialog.innerHTML = `<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="target-dialog-title">Зорилт тавих</h2><p class="crm-dialog-meta">${esc(member.name)} · ${esc(member.branch)}</p>
      <form class="crm-form" novalidate>${row('revenue', 'Орлого (₮)')}${row('students', 'Шинэ сурагч')}<p class="crm-error" role="alert" hidden></p><button type="submit" class="save-button">Хадгалах</button></form>`;
    const form = dialog.querySelector('form'), error = form.querySelector('.crm-error'), button = form.querySelector('button');
    dialog.querySelector('.dialog-close').onclick = () => dialog.close();
    form.onsubmit = async e => {
      e.preventDefault(); error.hidden = true;
      const read = key => PERIOD.map((_, i) => Number(form.elements[key + i].value)), revenue = read('revenue'), students = read('students');
      const fail = text => { error.textContent = text; error.hidden = false; };
      if ([...revenue, ...students].some(n => !Number.isInteger(n) || n < 1)) return fail('Бүх зорилтыг 1-ээс дээш бүхэл тоогоор оруулна уу.');
      if ([revenue, students].some(t => t[0] > t[1] || t[1] > t[2])) return fail('Өдрийн зорилт 7 хоногийнхоос, 7 хоногийнх сарынхаас их байж болохгүй.');
      button.disabled = true;
      try {
        const me = await RISE.profile();
        await RISE_CLASSES.run(RISE.sb.from('staff_targets').upsert({ profile_id: member.id, revenue, students, set_by: me.id, updated_at: new Date().toISOString() }, { onConflict: 'profile_id' }));
        member.targets = { revenue, students }; dialog.close(); window.RISE_REFRESH_REAL?.();
        if (typeof toast === 'function') toast(member.name + ': зорилт хадгалагдлаа.');
      } catch (err) { fail(err.message); } finally { button.disabled = false; }
    };
    dialog.showModal();
  };
})();
