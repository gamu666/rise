// Маркетинг inside Харилцагч (owner request 2026-12-24): what the ads cost and the content calendar. manager-crm.js opens it
// with its own helpers (RISE_MARKETING(ctx)) and draws the tabs; this file draws the two parts and keeps them in Supabase
// (supabase/schema.sql: ad_campaigns, content_plan; leaders only, enforced there).
// Budget, money spent and reach are typed in from Meta Ads Manager. The people an ad brought are not typed: they are the
// customers of that source, course and branch who came while the ad ran, so nobody has to count them.
(() => {
  // The customers one ad brought. An ad outside Facebook and Instagram has no source of its own in the list: null.
  const FROM = { meta: ['facebook', 'messenger', 'instagram'], facebook: ['facebook', 'messenger'], instagram: ['instagram'] };
  const cameFrom = (ad, leads, dayOf, courses) => !FROM[ad.channel] ? null : leads.filter(l => {
    const day = dayOf(l.created_at);
    return FROM[ad.channel].includes(l.source) && day >= ad.starts && day <= ad.ends && (ad.branch_id == null || l.branch_id === ad.branch_id)
      && (!ad.course || courses.split(l.course).some(c => courses.same(c, ad.course)));
  });
  // Totals count a person once, also when two ads with the same source and course ran at the same time.
  function adTotals(ads, leads, dayOf, courses, paidOf) {
    const rows = ads.map(ad => ({ ad, people: cameFrom(ad, leads, dayOf, courses) })), all = new Set(rows.flatMap(r => r.people || []));
    const sum = key => ads.reduce((n, a) => n + (Number(a[key]) || 0), 0), figures = people => {
      const enrolled = people.filter(l => l.status === 'enrolled');
      return { leads: people.length, enrolled: enrolled.length, revenue: enrolled.reduce((n, l) => n + paidOf(l), 0) };
    };
    // money spent on ads that cannot be matched to customers stays out of «one customer cost»
    const matched = rows.filter(r => r.people).reduce((n, r) => n + (Number(r.ad.spent) || 0), 0);
    return { rows: rows.map(r => ({ ad: r.ad, ...(r.people ? figures(r.people) : { leads: null, enrolled: null, revenue: null }) })), budget: sum('budget'), spent: sum('spent'), reach: sum('reach'), matched, ...figures([...all]) };
  }
  const monday = (day, addDays, weekdayOf) => addDays(day, -weekdayOf(day));
  window.RISE_MARKETING_RULES = { cameFrom, adTotals, monday };

  const CHANNELS = { meta: 'Facebook, Instagram', facebook: 'Facebook', instagram: 'Instagram', other: 'Бусад' };
  const PLACES = { meta: 'Facebook, Instagram', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
  const FORMATS = { reels: 'Reels', post: 'Пост', story: 'Story', live: 'Live' };
  const STATES = { planned: 'Төлөвлөсөн', ready: 'Бэлэн', published: 'Нийтэлсэн' };
  const REELS_DAYS = [0, 2, 4]; // Monday, Wednesday, Friday

  window.RISE_MARKETING = ctx => {
    const { S, esc, money, compactMoney, num, today, addDays, dayOf, md, fmtDay, weekdayOf, lvl, paidOf, courses, span, say, problemText, page, render, nameOf, faceHtml, owners, branchName, branchOptions, filtersHtml, wireFilters } = ctx;
    const M = { week: '', format: 'all' };
    const plus = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    const arrow = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    const dots = day => String(day).replaceAll('-', '.');
    const pill = (kind, text) => `<span class="crm-status k-${kind}">${text}</span>`;
    const waiting = '<div class="library-empty crm-empty"><h2>Ачаалж байна…</h2></div>';
    const problem = err => `<div class="library-empty crm-empty"><h2>Мэдээлэл ачаалсангүй</h2><p>${esc(problemText(err))}</p></div>`;

    // ───────────── ad costs
    const stateOf = ad => ad.starts > today() ? ['planned', 'Эхлээгүй'] : ad.ends < today() ? ['done', 'Дууссан'] : ['active', 'Явагдаж байна'];
    const adsHtml = () => filtersHtml() + `<div class="library-results crm-stats mk-ads" aria-live="polite">${waiting}</div>`;
    async function loadAds() {
      wireFilters();
      const [from, to] = span(S.range), box = page.querySelector('.mk-ads');
      let q = RISE.sb.from('ad_campaigns').select('*').gte('ends', from).order('starts', { ascending: false }).limit(300);
      // an ad that has not started yet is always listed; one that ended before the chosen days is not
      if (lvl() === 4 && S.statsBranch) q = q.or(`branch_id.eq.${Number(S.statsBranch)},branch_id.is.null`);
      const { data, error } = await q;
      if (!box.isConnected) return;
      if (error) { box.innerHTML = problem(error); return; }
      const order = { active: 0, planned: 1, done: 2 }, ads = (data || []).sort((a, b) => order[stateOf(a)[0]] - order[stateOf(b)[0]] || b.starts.localeCompare(a.starts));
      const T = adTotals(ads, S.leads, dayOf, courses, paidOf), tile = (label, value, note) => `<article class="crm-kpi"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`;
      const cost = (spent, leads) => leads ? money(spent / leads) : '—';
      box.innerHTML = (ads.length ? `<div class="crm-kpis">
          ${tile('Зарцуулсан', compactMoney(T.spent), 'Төсөв ' + compactMoney(T.budget))}
          ${tile('Ирсэн харилцагч', num(T.leads), T.reach ? num(T.reach) + ' хүнд хүрсэн' : 'Хүрэлт оруулаагүй')}
          ${tile('Нэг харилцагчийн зардал', cost(T.matched, T.leads), T.enrolled + ' нь элссэн')}
          ${tile('Орлого', compactMoney(T.revenue), T.matched && T.revenue ? '1₮ зардалд ' + (Math.round(T.revenue / T.matched * 10) / 10) + '₮ орлого' : 'Элссэн хүмүүсийн төлсөн')}
        </div>` : '')
        + `<div class="mk-head"><h2 class="crm-section">Зар</h2><button type="button" class="mk-add" data-ad="">${plus}Зар нэмэх</button></div>`
        + (ads.length ? `<ul class="mk-list">${T.rows.map(r => {
          const ad = r.ad, [k, text] = stateOf(ad), over = Number(ad.spent) > Number(ad.budget) && Number(ad.budget) > 0;
          const fig = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
          return `<li><button type="button" class="mk-ad" data-ad="${esc(ad.id)}"><span class="mk-ad-top"><span><strong>${esc(ad.name)}</strong><small>${esc([CHANNELS[ad.channel], ad.course || 'Бүх сургалт', lvl() === 4 ? (ad.branch_id ? branchName(ad.branch_id) : 'Бүх салбар') : '', dots(ad.starts) + ' – ' + dots(ad.ends)].filter(Boolean).join(' · '))}</small></span>${pill(k, text)}</span>
            <span class="mk-spent${over ? ' is-over' : ''}"><span><b>${money(ad.spent)}</b>${Number(ad.budget) ? ' / ' + money(ad.budget) : ''}${over ? ' · төсвөөс хэтэрсэн' : ''}</span><i aria-hidden="true"><i style="width:${Number(ad.budget) ? Math.min(100, Math.round(ad.spent / ad.budget * 100)) : 0}%"></i></i></span>
            <dl>${fig('Хүрэлт', ad.reach == null ? '—' : num(ad.reach))}${fig('Харилцагч', r.leads ?? '—')}${fig('Нэг харилцагч', r.leads == null ? '—' : cost(ad.spent, r.leads))}${fig('Элссэн', r.enrolled ?? '—')}${fig('Орлого', r.revenue == null ? '—' : compactMoney(r.revenue))}</dl>
            <small class="mk-when">Зардлыг ${esc(fmtDay(dayOf(ad.updated_at)).toLowerCase())} шинэчилсэн</small></button></li>`; }).join('')}</ul>
          <p class="crm-web-note">Зардал, хүрэлтийг Meta Ads Manager-ээс гараар оруулна. Харилцагч, элсэлт, орлогыг манай бүртгэлээс эх сурвалж, сургалт, салбар, өдрөөр нь тоолдог.</p>`
          : '<div class="library-empty crm-empty"><h2>Энэ хугацаанд зар алга</h2><p>Зарынхаа төсөв, зардлыг нэмбэл нэг харилцагч хэдээр ирснийг эндээс харна.</p></div>');
      box.querySelectorAll('[data-ad]').forEach(b => { b.onclick = () => adForm(ads.find(a => a.id === b.dataset.ad)); });
    }
    function adForm(ad) {
      const branches = lvl() === 4 ? `<label>Салбар<select name="branch_id"><option value="">Бүх салбар</option>${branchOptions(String(ad?.branch_id ?? S.statsBranch ?? ''))}</select></label>` : '';
      const form = open(ad ? 'Зар засах' : 'Зар нэмэх', ad ? ad.name : 'Зарын төсөв, хугацаагаа оруулна', `
        <section class="form-part"><h3>Зар</h3><label>Зарын нэр<input name="name" required maxlength="120" value="${esc(ad?.name)}" placeholder="Маникюр, шинэ жилийн элсэлт" autocomplete="off"></label>
        <div class="crm-two"><label>Хаана<select name="channel">${options(CHANNELS, ad?.channel || 'meta')}</select></label><label>Сургалт<select name="course"><option value="">Бүх сургалт</option>${courseOptions(ad?.course)}</select></label></div>${branches}</section>
        <section class="form-part"><h3>Хугацаа</h3><div class="crm-two"><label>Эхлэх<input name="starts" type="date" required value="${esc(ad?.starts || today())}"></label><label>Дуусах<input name="ends" type="date" required value="${esc(ad?.ends || addDays(today(), 30))}"></label></div></section>
        <section class="form-part"><h3>Зардал</h3><div class="crm-two"><label>Төсөв<input name="budget" type="number" min="0" step="1" inputmode="numeric" value="${Number(ad?.budget) || ''}" placeholder="₮"></label><label>Зарцуулсан<input name="spent" type="number" min="0" step="1" inputmode="numeric" value="${Number(ad?.spent) || ''}" placeholder="₮"></label></div>
        <label>Хүрэлт<input name="reach" type="number" min="0" step="1" inputmode="numeric" value="${esc(ad?.reach ?? '')}" placeholder="Хэдэн хүнд хүрсэн"></label></section>
        <section class="form-part"><h3>Тэмдэглэл</h3><label>Нэмэлт<textarea name="note" rows="3" maxlength="1000">${esc(ad?.note)}</textarea></label></section>`, ad);
      wire(form, 'ad_campaigns', ad, f => {
        if (f.ends.value < f.starts.value) throw Error('Дуусах өдөр эхлэх өдрөөс өмнө байна.');
        const row = { name: f.name.value.trim(), channel: f.channel.value, course: f.course.value || null, starts: f.starts.value, ends: f.ends.value, budget: Number(f.budget.value) || 0, spent: Number(f.spent.value) || 0, reach: f.reach.value === '' ? null : Number(f.reach.value), note: f.note.value.trim() || null };
        if (lvl() === 4) row.branch_id = Number(f.branch_id.value) || null; else if (!ad) row.branch_id = S.me.branch_id;
        return row;
      }, 'Зар');
    }

    // ───────────── content calendar: one week at a time, Monday to Sunday
    const contentHtml = () => `<div class="mk-week"></div><div class="library-results mk-content" aria-live="polite">${waiting}</div>`;
    async function loadContent() {
      const thisWeek = monday(today(), addDays, weekdayOf); if (!M.week) M.week = thisWeek;
      const week = M.week, last = addDays(week, 6), box = page.querySelector('.mk-content'), bar = page.querySelector('.mk-week');
      bar.innerHTML = `<div class="mk-nav"><button type="button" data-move="-7" aria-label="Өмнөх 7 хоног">${arrow('M15 5l-7 7 7 7')}</button><strong>${md(week)} – ${md(last)}</strong><button type="button" data-move="7" aria-label="Дараагийн 7 хоног">${arrow('M9 5l7 7-7 7')}</button>${week === thisWeek ? '' : '<button type="button" class="mk-today" data-move="0">Энэ 7 хоног</button>'}</div><button type="button" class="mk-add" data-day="">${plus}Контент нэмэх</button>`;
      bar.querySelectorAll('[data-move]').forEach(b => { b.onclick = () => { M.week = Number(b.dataset.move) ? addDays(week, Number(b.dataset.move)) : thisWeek; loadContent(); }; });
      const { data, error } = await RISE.sb.from('content_plan').select('*').gte('day', week).lte('day', last).order('day').order('at', { nullsFirst: false }).order('created_at').limit(300);
      if (!box.isConnected || week !== M.week) return;
      if (error) { box.innerHTML = problem(error); return; }
      const items = data || [], of = k => k === 'all' ? items : items.filter(x => x.format === k), shown = of(M.format);
      const late = x => x.status !== 'published' && x.day < today();
      const card = x => `<button type="button" class="mk-post" data-post="${esc(x.id)}"><strong>${esc(x.title)}</strong><small>${esc([FORMATS[x.format], PLACES[x.channel], x.at ? x.at.slice(0, 5) : ''].filter(Boolean).join(' · '))}</small><span class="mk-post-foot">${late(x) ? pill('late', 'Нийтлээгүй') : pill(x.status, STATES[x.status])}${x.owner_id ? faceHtml(x.owner_id, 'crm-owner') : ''}</span></button>`;
      box.innerHTML = `<div class="library-categories" role="group" aria-label="Төрөл">${[['all', 'Бүгд'], ...Object.entries(FORMATS)].map(([k, v]) => `<button type="button" data-format="${k}" aria-pressed="${M.format === k}">${v} ${of(k).length}</button>`).join('')}</div>
        <div class="mk-days">${ctx.DAYS_LONG.map((name, i) => {
          const day = addDays(week, i), list = shown.filter(x => x.day === day), reels = REELS_DAYS.includes(i);
          return `<section class="mk-day${day === today() ? ' is-today' : ''}" aria-label="${name}, ${md(day)}"><header><h3>${name}</h3><b>${Number(day.slice(8))}</b><button type="button" data-day="${day}" aria-label="${name} гарагт контент нэмэх">${plus}</button></header>
            <div>${list.map(card).join('')}${reels && !items.some(x => x.day === day && x.format === 'reels') && ['all', 'reels'].includes(M.format) ? '<p>Reels гаргах өдөр</p>' : ''}</div></section>`; }).join('')}</div>`;
      box.querySelectorAll('[data-format]').forEach(b => { b.onclick = () => { M.format = b.dataset.format; loadContent(); }; });
      box.querySelectorAll('[data-post]').forEach(b => { b.onclick = () => postForm(items.find(x => x.id === b.dataset.post)); });
      page.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => postForm(null, b.dataset.day || (week === thisWeek ? today() : week)); });
    }
    function postForm(x, day) {
      const people = owners(), known = x?.owner_id && !people.some(p => p.id === x.owner_id) ? [{ id: x.owner_id, display_name: nameOf(x.owner_id) }] : [];
      const form = open(x ? 'Контент засах' : 'Контент нэмэх', x ? x.title : 'Юуг, хэзээ нийтлэхээ оруулна', `
        <section class="form-part"><h3>Контент</h3><label>Гарчиг<input name="title" required maxlength="160" value="${esc(x?.title)}" placeholder="Экскаваторын операторын нэг өдөр" autocomplete="off"></label>
        <div class="crm-two"><label>Төрөл<select name="format">${options(FORMATS, x?.format || (M.format === 'all' ? 'reels' : M.format))}</select></label><label>Хаана<select name="channel">${options(PLACES, x?.channel || 'meta')}</select></label></div>
        <label>Сургалт<select name="course"><option value="">Сонгоогүй</option>${courseOptions(x?.course)}</select></label></section>
        <section class="form-part"><h3>Нийтлэх</h3><div class="crm-two"><label>Өдөр<input name="day" type="date" required value="${esc(x?.day || day)}"></label><label>Цаг<input name="at" type="time" value="${esc(x?.at ? x.at.slice(0, 5) : '')}"></label></div>
        <div class="crm-two"><label>Төлөв<select name="status">${options(STATES, x?.status || 'planned')}</select></label><label>Хариуцагч<select name="owner_id"><option value="">Сонгоогүй</option>${known.concat(people).map(p => `<option value="${esc(p.id)}" ${x?.owner_id === p.id ? 'selected' : ''}>${esc(p.display_name)}</option>`).join('')}</select></label></div></section>
        <section class="form-part"><h3>Нэмэлт</h3><label>Холбоос<input name="link" type="url" maxlength="500" value="${esc(x?.link)}" placeholder="https://"></label>${x?.link ? `<a class="crm-link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Холбоосыг нээх</a>` : ''}
        <label>Тэмдэглэл<textarea name="note" rows="3" maxlength="2000" placeholder="Санаа, текст, зураглалын төлөвлөгөө">${esc(x?.note)}</textarea></label></section>`, x);
      wire(form, 'content_plan', x, f => {
        const link = f.link.value.trim(); if (link && !/^https?:\/\//.test(link)) throw Error('Холбоос https:// гэж эхэлнэ.');
        M.week = monday(f.day.value, addDays, weekdayOf); if (M.format !== 'all') M.format = f.format.value;
        return { title: f.title.value.trim(), format: f.format.value, channel: f.channel.value, course: f.course.value || null, day: f.day.value, at: f.at.value || null, status: f.status.value, owner_id: f.owner_id.value || null, link: link || null, note: f.note.value.trim() || null };
      }, 'Контент');
    }

    // ───────────── one window for both forms
    const options = (map, value) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === value ? 'selected' : ''}>${v}</option>`).join('');
    const courseOptions = value => courses.list.concat(value && !courses.list.includes(value) ? [value] : []).map(c => `<option ${value === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const dialog = document.createElement('dialog'); let typed = false;
    dialog.className = 'crm-dialog mk-dialog'; dialog.setAttribute('aria-labelledby', 'mk-dialog-title'); document.body.append(dialog);
    const mayLeave = () => !typed || confirm('Хадгалаагүй өөрчлөлт байна. Хаах уу?'), leave = () => { if (mayLeave()) dialog.close(); };
    dialog.addEventListener('input', () => { typed = true; });
    dialog.addEventListener('click', e => { if (e.target === dialog) leave(); });
    dialog.addEventListener('cancel', e => { if (!mayLeave()) e.preventDefault(); });
    dialog.addEventListener('close', () => { typed = false; });
    function open(title, meta, html, row) {
      typed = false;
      dialog.innerHTML = `<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="mk-dialog-title">${title}</h2><p class="crm-dialog-meta">${esc(meta)}</p><form class="crm-form" novalidate>${html}<p class="crm-error" role="alert" hidden></p>${row ? '<div class="crm-actions"><button type="button" class="crm-secondary danger" data-remove>Устгах</button></div>' : ''}<button type="submit" class="save-button">${row ? 'Хадгалах' : 'Нэмэх'}</button></form>`;
      dialog.querySelector('.dialog-close').onclick = leave; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0;
      return dialog.querySelector('form');
    }
    function wire(form, table, row, read, what) {
      const error = form.querySelector('.crm-error'), fail = text => { error.textContent = text; error.hidden = false; };
      const run = async (query, done) => {
        const buttons = form.querySelectorAll('button'); buttons.forEach(b => { b.disabled = true; });
        const { data, error: err } = await query;
        buttons.forEach(b => { b.disabled = false; });
        if (err) return fail(problemText(err));
        if (!data?.length) return fail('Энэ бичлэгийг өөрчлөх эрхгүй эсвэл устсан байна.');
        dialog.close(); say(done); render();
      };
      form.onsubmit = e => {
        e.preventDefault(); error.hidden = true;
        const wrong = [...form.elements].find(x => x.willValidate && !x.checkValidity());
        if (wrong) { wrong.focus(); return fail((wrong.closest('label')?.firstChild.textContent.trim() || 'Талбар') + ': ' + (wrong.validity.valueMissing ? 'бөглөнө үү.' : 'утгаа шалгана уу.')); }
        let values; try { values = read(form.elements); } catch (err) { return fail(err.message); }
        const q = RISE.sb.from(table);
        run((row ? q.update(values).eq('id', row.id) : q.insert(values)).select('id'), what + (row ? ' хадгалагдлаа.' : ' нэмэгдлээ.'));
      };
      // first press asks, second press removes
      form.querySelector('[data-remove]')?.addEventListener('click', e => {
        const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Устгах уу?'; return; }
        run(RISE.sb.from(table).delete().eq('id', row.id).select('id'), what + ' устлаа.');
      });
    }
    return { adsHtml, loadAds, contentHtml, loadContent };
  };
})();
