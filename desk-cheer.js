/* What makes people want to sell more (owner, 2026-12-30: these parts must inspire, never be a plain table). On a computer only:
   the recent income card with the face of who brought it in, a short celebration when money comes, a ring round each face that
   fills towards the next star, the ladder of stars, and each person's place in the team. The pages use them through window.DK. */
(() => {
  const D = window.DK; if (!D) return;
  const { on, esc, ic, money, ubDay, hm } = D, root = document.documentElement, still = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (s, r = document) => r.querySelector(s), level = Number(sessionStorage.getItem('rise-demo-level')) || 0;
  const letter = n => (String(n || '?').replace(/^[^\s.]{1,3}\.\s*(?=\S)/, '')[0] || '?').toUpperCase();
  const meId = () => window.RISE_CRM_DESK?.me()?.id || '';
  const mine = () => window.RISE_GOAL_SELF_STUDENTS?.() || (typeof students !== 'undefined' ? students : []);
  const team = () => window.RISE_TEAM_ROSTER || [];
  const month = d => ubDay(new Date(d)).slice(0, 7), now = () => ubDay().slice(0, 7);

  /* ───── the stars: this month's rule, or the single bonus of before */
  D.rule = { threshold: 11e6, amount: 6e5 };
  const steps = m => window.RISE_STARS?.ladder(m) || [];
  D.steps = () => { const s = steps(); return s.length ? s : [{ key: 'gold', name: 'Урамшуулал', one: true, ...D.rule }]; };
  D.toStar = got => { const S = D.steps(), i = S.findIndex(s => got < s.threshold), next = S[i], has = i < 0 ? S[S.length - 1] : S[i - 1]; return { next, has, left: next ? next.threshold - got : 0, pct: next ? Math.max(0, got / next.threshold * 100) : 100 }; };
  D.star = key => window.RISE_STARS?.icon(key) || '';
  /* stars in a row on one track; the track fills to where the person is */
  D.ladder = (got, S = D.steps()) => {
    const n = S.length, i = S.findIndex(s => got < s.threshold), a = i < 1 ? 0 : S[i - 1].threshold, part = i < 0 ? 1 : (got - a) / (S[i].threshold - a);
    const at = i < 0 ? 1 - .5 / n : i === 0 ? part * .5 / n : (i - .5 + part) / n;
    return `<div class="dk-ladder" style="--n:${n}"><u><i style="width:${Math.min(100, at / (1 - .5 / n) * 100)}%"></i></u>${S.map((s, k) => `<div class="${got >= s.threshold ? 'on' : k === i ? 'next' : ''}"><span>${D.star(s.key)}</span><b>${money(s.amount)}</b><small>${money(s.threshold)}</small></div>`).join('')}</div>`;
  };

  /* ───── a face; the ring round it is the way to the next star */
  D.pic = (id, name, self) => { const src = self && ($('#profile-toggle img') || $('.workspace-account img'))?.src; return src ? `<span class="dk-av"><img src="${esc(src)}" alt=""></span>` : `<span class="dk-av" data-staff-face="${esc(id || '')}">${esc(letter(name))}</span>`; };
  D.ring = ({ id, name, self, pct = 0, size = 56, star = '', crown = false, cls = '' }) => `<span class="dk-fr ${cls}" style="--z:${size}px"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/>${pct > 0 ? `<circle class="p" cx="50" cy="50" r="46" stroke-dasharray="${Math.min(100, pct) * 2.8903} 400" transform="rotate(-90 50 50)"/>` : ''}</svg>${D.pic(id, name, self)}${star ? `<span class="dk-bg">${D.star(star)}</span>` : ''}${crown ? `<span class="dk-cr">${ic('crown-simple-fill', Math.round(size * .42))}</span>` : ''}</span>`;
  D.ringOf = (o, got) => { const t = D.toStar(got); return D.ring({ ...o, pct: t.pct, star: t.has?.key || '' }); };

  /* ───── this month's sums, and one's own place in the team */
  D.monthBy = () => { const by = new Map(), k = now(); (window.RISE_INCOME || []).forEach(p => { if (p.at && month(p.at) === k) by.set(p.owner, (by.get(p.owner) || 0) + (Number(p.amount) || 0)); }); return by; };
  let rank = null, rankAt = 0;
  D.place = () => {
    if (!rank) return null; const l = rank.slice().sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name, 'mn')), i = l.findIndex(r => r.me); if (i < 0) return null;
    return { list: l, place: i + 1, me: l[i], up: l.slice(0, i).reverse().find(r => r.revenue > l[i].revenue), down: l[i + 1] };
  };
  async function loadRank(force) {
    if (!D.any() || !window.RISE?.sb || root.dataset.dkRole === 'teacher' || !level || level > 2 || !force && Date.now() - rankAt < 60000) return; rankAt = Date.now();
    try { const { data } = await RISE.sb.rpc('team_ranking', { p_from: now() + '-01', p_to: ubDay() }); if (Array.isArray(data)) { rank = data.map(r => ({ ...r, revenue: Number(r.revenue) || 0 })); dispatchEvent(new Event('rise-cheer')); } } catch { /* offline: the place stays as it was */ }
  }

  /* last month's sums, asked for only while the new month has none; the ranking is drawn again when they come */
  let past = null, asked = '';
  D.lastMonth = () => {
    const [y, m] = now().split('-').map(Number), from = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}-01`, to = new Date(Date.parse(now() + '-01') - 864e5).toISOString().slice(0, 10);
    if (asked !== from && window.RISE?.sb) { asked = from; past = null; Promise.resolve(RISE.sb.rpc('team_ranking', { p_from: from, p_to: to })).then(({ data }) => { if (!Array.isArray(data)) { asked = ''; return; } past = data.map(r => ({ ...r, revenue: Number(r.revenue) || 0 })); const h = $('#hub-ranking'); if (h && !h.hidden && typeof renderRanking === 'function') renderRanking(); }).catch(() => { asked = ''; }); }
    return past;
  };

  /* ───── movement: numbers run up, paper falls. Nothing moves for people who asked for less motion. */
  D.run = box => { if (still.matches) return; const t0 = performance.now(), L = [...box.querySelectorAll('[data-run]')].map(e => [e, Number(e.dataset.run)]).filter(x => x[1] > 0); const f = t => { const p = Math.min(1, (t - t0) / 1000), k = 1 - (1 - p) ** 4; L.forEach(([e, n]) => { e.textContent = (e.dataset.sign || '') + money(n * k); }); if (p < 1) requestAnimationFrame(f); }; L.length && requestAnimationFrame(f); };
  D.burst = (box, n = 34) => {
    if (still.matches || !box) return; const b = document.createElement('span'); b.className = 'dk-boom'; b.setAttribute('aria-hidden', 'true');
    const C = ['#ffc93c', '#fff', '#b9b0ff', '#8f84f4', '#ffc93c'];
    b.innerHTML = Array.from({ length: n }, (_, i) => { const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 190; return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r * .7 - 70)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;--d:${Math.round(Math.random() * 140)}ms;background:${C[i % C.length]}"></i>`; }).join('');
    box.append(b); setTimeout(() => b.remove(), 2600);
  };

  /* ───── Сүүлийн орлого */
  document.addEventListener('DOMContentLoaded', () => {
    const old = $('.recent-income'); if (!old || root.dataset.dkRole === 'teacher') return;
    const card = document.createElement('section'); card.className = 'dk-inc'; card.setAttribute('aria-label', 'Сүүлийн орлого'); old.after(card);
    /* on a phone the card stands on the home page, under one's own place */
    const seat = () => { const home = D.app() && $('#dk-home .dk-col'); if (home) { if (card.parentElement !== home) home.insertBefore(card, $('.dk-mon', home)); } else if (card.previousElementSibling !== old) old.after(card); };
    const rows = () => window.RISE_RECENT_INCOME?.() || [], owner = id => team().find(m => (m.students || []).some(s => s.id === id));
    const KEY = () => 'rise-income-seen:' + meId(); let shown = '', timer = 0;
    const when = at => { const d = ubDay(new Date(at)); return d === ubDay() ? hm(at) : D.dayName(d).toLowerCase(); };
    function draw() {
      if (!D.any()) return; seat(); const L = rows(), last = L[0], today = ubDay();
      const days = Array.from({ length: 14 }, (_, i) => ubDay(new Date(Date.now() - (13 - i) * 864e5))), sum = Object.fromEntries(days.map(d => [d, 0])); L.forEach(r => { const d = ubDay(new Date(r.recordedAt)); if (d in sum) sum[d] += Number(r.amount); });
      const top = Math.max(1, ...Object.values(sum)), who = last && owner(last.studentId), self = last && !who, name = who?.name || sessionStorage.getItem('rise-demo-name') || '';
      const html = `<div class="dk-r"><h2>Сүүлийн орлого</h2><span>${sum[today] ? 'Өнөөдөр ' + money(sum[today]) : 'Бүгд'}</span></div>${last ? `<div class="dk-iw">${D.ring({ id: who?.id, name, self, size: 60 })}<span><b data-run="${Number(last.amount)}" data-sign="+">+${money(last.amount)}</b><em>${esc(level > 1 ? name : last.name)}, ${esc(when(last.recordedAt))}</em></span></div>` : '<p class="dk-mu">Энд орлого орох бүр харагдана.</p>'}<div class="dk-spark">${days.map(d => `<i class="${d === today ? 'on' : ''}" style="height:${sum[d] ? Math.max(12, sum[d] / top * 100) : 7}%" title="${esc(D.dayName(d))}, ${money(sum[d])}"></i>`).join('')}</div><button type="button" class="dk-iall" aria-label="Сүүлийн бүх орлого"></button>`;
      if (html !== shown) { shown = html; card.innerHTML = html; window.RISE_FACES?.(card); }
      if (last && meId() && card.getClientRects().length) {
        let seen = ''; try { seen = localStorage.getItem(KEY()) || ''; } catch { /* private window */ }
        const at = new Date(last.recordedAt).toISOString(); if (seen !== at) { try { localStorage.setItem(KEY(), at); } catch { /* same */ } if (seen && at > seen && Date.now() - Date.parse(at) < 3 * 864e5) cheer(Date.now() - Date.parse(at) < 12e4); }
      }
    }
    function cheer(live) {
      clearTimeout(timer); card.classList.add('dk-new'); $('h2', card).textContent = 'Шинэ орлого орлоо!'; D.run(card); D.burst(card, 40);
      if (live) try { window.RISE_INCOME_CHIME?.(); } catch { /* no sound */ }
      timer = setTimeout(() => { card.classList.remove('dk-new'); shown = ''; draw(); }, 6000);
    }
    card.addEventListener('click', e => { if (e.target.closest('.dk-iall')) $('.recent-income-all', old)?.click(); });
    let q = 0; const later = () => { if (!q) q = setTimeout(() => { q = 0; if (!card.classList.contains('dk-new')) draw(); }, 80); };
    ['rise-data-change', 'rise-desk-change', 'rise-calls-change', 'rise-app-change', 'rise-desk-page'].forEach(n => addEventListener(n, later)); later(); setInterval(later, 60000);
    addEventListener('rise-data-change', () => loadRank(true)); addEventListener('rise-calls-change', () => loadRank()); addEventListener('rise-desk-page', () => loadRank()); setTimeout(loadRank, 1200);
  });
})();
