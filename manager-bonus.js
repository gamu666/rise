// Сарын урамшуулал (owner rule 2026-12-18): a manager who brings in 11,000,000₮ of income in one calendar month
// (Ulaanbaatar time) gets a 600,000₮ bonus. Senior managers and leaders are not part of it, so only level-1 managers count.
// The amounts live per branch on the server (public.branches.bonus_threshold/bonus_amount,
// supabase/migrations/2026-12-18-monthly-bonus.sql); until that runs the rule's defaults are used.
// Since 2026-12-24 the award stars (manager-stars.js) take the place of this one bonus as soon as the general director sets
// them; the single rule below is drawn only until then, so a month never shows two bonuses.
// Drawn on Зорилго at the top of the details, under the chart: a manager sees their own progress, a leader sees the selected manager's,
// or for a whole team/branch who has reached it. Income = the same approved payments Зорилго counts.
(() => {
  if (!window.RISE) return;
  const DEFAULT = { threshold: 11000000, amount: 600000 }, level = Number(window.RISE_CONFIG?.staffLevel || 1);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => Math.round(n).toLocaleString('en-US') + '₮';
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date()).slice(0, 7);
  const dayOf = (f => at => f.format(new Date(at)).slice(0, 7))(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }));
  const income = list => (list || []).reduce((n, s) => n + (s.payments || []).filter(p => dayOf(p.recordedAt) === month).reduce((m, p) => m + (Number(p.amount) || 0), 0), 0);
  let rules = null, myBranch = null;
  const load = async () => {
    const [branches, me] = await Promise.all([RISE.sb.from('branches').select('*'), RISE.profile().catch(() => null)]);
    rules = new Map((branches.data || []).map(b => [b.name, { id: b.id, threshold: Number(b.bonus_threshold) || DEFAULT.threshold, amount: Number(b.bonus_amount ?? DEFAULT.amount) }]));
    myBranch = [...rules.entries()].find(([, r]) => r.id === me?.branch_id)?.[0] || null;
    draw();
  };
  const ruleOf = branch => rules?.get(branch) || DEFAULT;
  // the team cache (rise-real.js) knows each person's level for a leader looking at one person
  const rankOf = name => { try { return JSON.parse(sessionStorage.getItem(window.RISE_REAL?.TEAM_KEY) || 'null')?.team?.find(m => m.name === name)?.rank; } catch { return undefined; } };
  // the stars of one person: what this month still needs, and how many of each star the year has given
  const starPerson = (name, list, steps) => {
    const got = income(list), now = steps.filter(s => got >= s.threshold).pop(), next = steps.find(s => got < s.threshold), goal = next || now, pct = Math.min(100, Math.round(got / goal.threshold * 100)), n = RISE_STARS.count(list);
    return `<div class="bonus-head"><span>Сарын од</span><strong>${next ? next.name + ' авахад ' + money(next.threshold - got) + ' дутуу' : now.name + ' авлаа'}</strong></div>
      <div class="bonus-track" data-near="${near(next ? Math.min(99, pct) : 100)}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(name)} дараагийн од хүрэх явц"><span style="width:${pct}%"></span></div>
      <small>${esc(name)} · энэ сар ${money(got)}${now ? ' · ' + now.name + ', ' + money(now.amount) + ' урамшуулал' : ''}</small>
      <div class="star-steps">${steps.map(s => `<div${s === now ? ' class="on"' : ''}>${RISE_STARS.icon(s.key)}<span><b>${s.name}</b><small>Сард ${money(s.threshold)}</small><small>Урамшуулал ${money(s.amount)}</small><small>Энэ онд ${n[s.key]} удаа</small></span></div>`).join('')}</div>`;
  };
  const starTeam = (rows, steps) => {
    const list = rows.filter(m => m.rank === 1).map(m => { const got = income(m.students); return { m, got, now: steps.filter(s => got >= s.threshold).pop(), next: steps.find(s => got < s.threshold) }; }).sort((a, b) => b.got - a.got);
    if (!list.length) return '';
    return `<div class="bonus-head"><span>Сарын од <small>энэ сар</small></span><strong>${list.filter(x => x.now).length} / ${list.length} менежер од авсан</strong></div>
      <div class="bonus-people">${list.map(x => { const pct = x.next ? Math.min(99, Math.round(x.got / x.next.threshold * 100)) : 100; return `<span data-near="${near(pct)}" title="${esc(x.m.name)}: ${money(x.got)}${x.next ? ' · ' + x.next.name + ' хүртэл ' + money(x.next.threshold - x.got) : ''}"><i>${esc(x.m.name)}</i> <b>${x.now ? RISE_STARS.icon(x.now.key) + `<span class="star-said">${x.now.name}</span>` : pct + '%'}</b><u style="--p:${pct}%"></u></span>`; }).join('')}</div>
      <small>Зураас нь дараагийн од хүртэлх явц. Ахлах менежер, удирдлага хамаарахгүй.</small>`;
  };
  const person = (name, branch, list) => {
    const steps = window.RISE_STARS?.ladder() || []; if (steps.length) return starPerson(name, list, steps);
    const r = ruleOf(branch), got = income(list), pct = Math.min(100, Math.round(got / r.threshold * 100)), done = got >= r.threshold;
    return `<div class="bonus-head"><span>Сарын урамшуулал</span><strong>${done ? '🎉 ' + money(r.amount) + ' урамшуулал авлаа' : money(r.amount) + ' авахад ' + money(r.threshold - got) + ' дутуу'}</strong></div>
      <div class="bonus-track" data-near="${near(done ? 100 : Math.min(99, pct))}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(name)} урамшуулалд хүрэх явц"><span style="width:${pct}%"></span></div>
      <small>${esc(name)} · энэ сар ${money(got)} / ${money(r.threshold)} (${pct}%)</small>`;
  };
  // how close to the bonus: reached, almost there (80%+), on the way (40%+), just started, nothing yet
  const near = pct => pct >= 100 ? 'done' : pct >= 80 ? 'close' : pct >= 40 ? 'way' : pct > 0 ? 'start' : 'none';
  const team = rows => {
    const steps = window.RISE_STARS?.ladder() || []; if (steps.length) return starTeam(rows, steps);
    const list = rows.filter(m => m.rank === 1).map(m => ({ m, r: ruleOf(m.branch), got: income(m.students) })).sort((a, b) => b.got - a.got);
    if (!list.length) return '';
    const reached = list.filter(x => x.got >= x.r.threshold), r = list[0].r;
    return `<div class="bonus-head"><span>Сарын урамшуулал <small>${money(r.threshold)} хүрвэл ${money(r.amount)}</small></span><strong>${reached.length} / ${list.length} менежер хүрсэн</strong></div>
      <div class="bonus-people">${list.map(x => { const pct = Math.min(100, Math.round(x.got / x.r.threshold * 100)); return `<span data-near="${near(x.got >= x.r.threshold ? 100 : Math.min(99, pct))}" title="${esc(x.m.name)}: ${money(x.got)}"><i>${esc(x.m.name)}</i> <b>${x.got >= x.r.threshold ? '🎉 ' : ''}${pct}%</b><u style="--p:${pct}%"></u></span>`; }).join('')}</div>
      <small>Ахлах менежер, удирдлага хамаарахгүй.</small>`;
  };
  function draw() {
    const view = document.querySelector('#hub-goals-design');
    if (!view || view.hidden || !rules) return;
    view.querySelector('.goal-bonus')?.remove();
    const ctx = window.RISE_GOAL_OWNER_CONTEXT?.();
    let html = '';
    if (!ctx) { if (level === 1) html = person('Та', myBranch, window.RISE_GOAL_SELF_STUDENTS?.() || (typeof students !== 'undefined' ? students : [])); }
    else if (ctx.selectedManager) { if (ctx.selectedManager.rank === 1) html = person(ctx.selectedManager.name, ctx.selectedManager.branch, ctx.selectedManager.students); }
    else if (ctx.managerRows) html = team(ctx.managerRows);
    else if (ctx.teamMember && (ctx.teamMember.rank ?? rankOf(ctx.teamMember.name)) === 1) html = person(ctx.teamMember.name, ctx.teamMember.branch, ctx.students);
    if (!html) return;
    const box = document.createElement('section');
    box.className = 'goal-bonus'; box.innerHTML = html;
    view.querySelector('.goal-details')?.prepend(box);
  }
  addEventListener('rise-goal-rendered', draw);
  addEventListener('rise-data-change', () => setTimeout(draw));
  addEventListener('rise-stars', draw);
  load().catch(() => { rules = new Map(); draw(); });
})();
