/* The pages of the desk look (owner, 2026-12-30). Each page is still drawn by its own file; right after a page draws, and before
   the browser paints, the functions here put its parts in the new order: a title row, one table or list, and beside it one
   violet block with what to do for the chosen person. Buttons are moved, not copied, so they keep doing what they did. */
(() => {
  const D = window.DK; if (!D) return;
  const { on, esc, ic, money, tel } = D, root = document.documentElement, pages = [];
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const page = (sel, fn) => pages.push([sel, fn]);
  const make = (cls, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
  const course = c => window.RISE_COURSES?.short?.(c) || c || '';
  /* a row of buttons shown as one small menu: choosing an entry presses the button */
  const pickOf = (buttons, label) => {
    const s = make('dk-pick', '', 'select'); s.setAttribute('aria-label', label);
    s.innerHTML = buttons.map((b, i) => `<option value="${i}"${b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true' ? ' selected' : ''}>${esc(b.textContent.trim())}</option>`).join('');
    s.onchange = () => buttons[s.value].click(); return s;
  };
  const icon = (b, name, size) => { if (b && !$('.dk-i', b)) b.insertAdjacentHTML('afterbegin', ic(name, size)); };
  /* the words of a filter and its number, so that the number can stand back */
  const split = b => { const m = /^(.*\S)\s+(\d+)$/.exec(b.textContent.trim()); if (m && !$('em', b)) b.innerHTML = `${esc(m[1])}<em>${m[2]}</em>`; };

  /* a row of choices never runs past its edge: what does not fit (first the ones with nothing in them) goes in «Бусад» */
  const fit = bar => {
    if (!bar || bar.dataset.dkFit || !bar.clientWidth) return; bar.dataset.dkFit = 1;
    const all = $$(':scope>button', bar), live = b => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true', gone = [];
    const over = () => bar.scrollWidth + (gone.length ? 122 : 0) > bar.parentElement.clientWidth - (gone.length ? 0 : 1);
    while (over()) { const left = all.filter(b => !gone.includes(b) && !live(b)); if (left.length < 2) break; const b = left.filter(x => $('em', x)?.textContent === '0').pop() || left.pop(); b.hidden = true; gone.push(b); }
    if (!gone.length) return;
    const list = all.filter(b => gone.includes(b)), s = make('dk-pick dk-more-pick', `<option value="" selected hidden>Бусад</option>` + list.map((b, i) => `<option value="${i}">${esc([...b.childNodes].map(n => n.textContent.trim()).join('  '))}</option>`).join(''), 'select');
    s.setAttribute('aria-label', 'Бусад сонголт'); s.onchange = () => list[s.value]?.click(); const wrap = make('dk-segs'); bar.before(wrap); wrap.append(bar, s);
  };

  /* ───────── Харилцагч */
  page('.crm-home:not(.class-home)', el => {
    const head = $('.library-header', el); el.classList.add('dk');
    if (head && !head.dataset.dk) {
      head.dataset.dk = 1; const views = $('.crm-views', el), list = $('.lk-split', el) || $('.crm-grid-wrap', el) || $('.crm-board-wrap', el);
      const active = document.activeElement, caret = el.contains(active) && active.matches('input') ? [active.selectionStart, active.selectionEnd] : null;
      const bar = make('dk-top dk-head'), tools = $('.library-toolbar', el);
      bar.append($('h1', head)); if (tools) bar.append(...tools.children); if (views) bar.append(pickOf($$('button', views), 'Харагдац'), views);
      const add = $('[data-act=new]', head); if (add) { icon(add, 'plus'); bar.append(add); }
      head.replaceWith(bar); bar.dataset.dk = 1; bar.classList.add('library-header'); tools?.remove();
      if (caret) { active.focus({ preventScroll: true }); active.setSelectionRange(...caret); }
      $$('.library-categories [data-filter],.library-categories [data-who]', el).forEach(split);
      const kinds = $('.lk-list>.library-categories:not(.crm-views)', el); if (kinds) { $('.lk-split', el).before(kinds); }
      fit($(':scope>.library-categories:not(.crm-views,.dk-keep)', el));
      if (!list) { el.classList.add('dk-free'); [...el.children].forEach(c => { if (c !== bar && !c.matches('.crm-approve')) c.classList.add('dk-keep'); }); } else el.classList.remove('dk-free');
      $$('.crm-lead-card', el).forEach(c => { const p = $(':scope>span:not(.crm-lead-foot)', c); if (p) p.textContent = course(p.textContent.split(' · ')[0]); });
      $$('.crm-grid tbody tr', el).forEach(r => { const t = r.children; t[1].textContent = tel(t[1].textContent); t[2].textContent = course(t[2].textContent); });
      const rows = $$('.crm-row[data-lead]', el), lead = window.RISE_CRM_DESK?.row(rows[0]?.dataset.lead)?.leader;
      if (rows.length) {
        const box = $('.crm-results', el); box.classList.toggle('dk-lead', !!lead);
        box.prepend(make('crm-th', `<span>Нэр</span><span>Утас</span><span>Сургалт</span>${lead ? '<span>Хариуцагч</span>' : ''}<span>Төлөв</span><span>Залгах</span>`));
        rows.forEach(r => { const x = window.RISE_CRM_DESK.row(r.dataset.lead); if (x) r.innerHTML = `<b>${esc(x.name)}</b><span>${esc(tel(x.phone) || '—')}</span><span>${esc(course(x.course) || '—')}</span>${lead ? `<span>${esc(x.owner)}</span>` : ''}<span class="dk-st s-${x.st}">${esc(x.status)}</span><span class="${x.kind === 'late' ? 'dk-red' : x.kind === 'today' ? '' : 'dk-mu'}">${esc(x.call)}</span>`; });
      }
    }
    const d = $('.lk-side>.lk-detail', el); if (d && !d.dataset.dk) detail(d);
  });
  function detail(d) {
    d.dataset.dk = 1; const who = $('.lk-who', d); if (!who) return;
    const main = $('.lk-main', d), dd = [...d.querySelectorAll('dl dt')].map(t => [t.textContent, t.nextElementSibling]), of = k => dd.find(x => x[0] === k)?.[1]?.textContent.trim() || '';
    const now = make('dk-now'), body = make('dk-card dk-more'), acts = $('.lk-acts', d);
    const name = $('h3,h2', who); name.classList.add('dk-nm'); now.append(name, make('dk-sb', esc([course(of('Сургалт')), of('Эх сурвалж')].filter(Boolean).join(', ')), 'span'));
    if (main) { main.className = 'dk-call lk-main'; main.innerHTML = ic('phone-fill', 22) + esc(tel($('p', who).textContent)); now.append(main); }
    else now.append(make('dk-sb', 'Утасны дугаар алга', 'span'));
    const call = $('.lk-call', d), steps = $('.lk-steps', d), dl = $('dl', d), hist = $('.crm-history-list', d);
    if (call) { const done = $('.lk-call-done', call); $('h3', call).textContent = 'Дахин хэзээ залгах вэ?'; if (acts) { if (done) acts.prepend(done); call.append(acts); } body.append(call); }
    if (steps) { const at = $('[aria-current]', steps)?.textContent, next = $('[aria-current]', steps)?.nextElementSibling?.textContent; steps.after(make('dk-stp', esc(at + (next ? ', дараа нь ' + next.toLowerCase() : '')), 'p')); body.append(steps, d.querySelector('.dk-stp')); }
    if (dl) body.append(dl); if (acts && !call) body.append(acts); if (hist) body.append(make('dk-hd', '<h2>Түүх</h2>'), hist);
    d.replaceChildren(now, body);
  }

  /* ───────── Сурагчид. The page keeps choosing and filtering in its own file; the table and the block beside it are drawn here. */
  const kv = (k, v) => `<div class="dk-kv"><span>${k}</span>${/^</.test(v) ? v : `<b>${v}</b>`}</div>`;
  const level = Number(sessionStorage.getItem('rise-demo-level')) || 0, director = level >= 3;
  let lastRoster = null;
  page('#hub-students:not(.director-manager-view)', el => {
    const bar = $('.students-toolbar', el), roster = $('.students-roster', el); if (!bar || !roster) return;
    el.classList.add('dk');
    if (!bar.dataset.dk) {
      bar.dataset.dk = 1; bar.className = 'students-toolbar dk-top dk-head'; const search = $('.students-query', bar), sel = $$('select', bar);
      search.classList.add('dk-find'); $('input', search).placeholder = 'Хайх'; bar.prepend(make('', 'Сурагчид', 'h1'), search, ...sel); sel.forEach(x => { x.hidden = false; });
      ['Сургалт', 'Он сар', 'Төлбөр'].forEach((t, i) => { sel[i].options[0].textContent = t; });
      bar.after(make('dk-two', '<section class="dk-card dk-tb" aria-label="Сурагчид"></section><aside class="dk-side" aria-label="Сонгосон сурагч"></aside>'));
    }
    const pick = $(':scope>.role-owner-picker', el); if (pick) $('.dk-find', bar).before(pick);
    $$('select', bar).forEach((x, i) => { const t = ['Сургалт', 'Он сар', 'Төлбөр'][i]; if (x.options[0].textContent !== t) x.options[0].textContent = t; });
    if (roster.firstElementChild === lastRoster) return; lastRoster = roster.firstElementChild;
    const q = $('#student-search').value.trim().toLocaleLowerCase('mn');
    const rows = students.filter(s => (s.name + ' ' + s.phone + ' ' + s.rd).toLocaleLowerCase('mn').includes(q) && (!courseFilter.value || studentEnrollments(s).some(e => String(e.course || '').split(' + ').includes(courseFilter.value))) && (!monthFilter.value || s.ends.startsWith(monthFilter.value)) && (filter !== 'unpaid' || s.paid < s.total) && (filter !== 'paid' || s.paid >= s.total) && (filter !== 'graduating' || finishingSoon(s)));
    const box = $('.dk-tb', el), side = $('.dk-side', el), top = box.scrollTop, due = s => Math.max(0, s.total - s.paid), pc = s => s.total > 0 ? Math.min(100, Math.round(s.paid / s.total * 100)) : 100;
    if (!rows.length) { box.innerHTML = `<p class="dk-empty">${students.length ? 'Тохирох сурагч олдсонгүй.' : 'Сурагч алга. Харилцагчаа «Элссэн» болгоход энд гарна.'}</p>`; side.replaceChildren(); return; }
    box.innerHTML = `<div class="dk-tr dk-th stu"><span>Нэр</span><span>Сургалт</span><span>Анги</span><span>Төлсөн</span><span>Үлдэгдэл</span></div>` + rows.map(s => {
      const n = studentEnrollments(s).length;
      return `<button type="button" class="dk-tr stu" data-id="${esc(s.id)}" aria-pressed="${s.id === selected}"><b>${esc(s.name)}</b><span>${esc(course(s.course))}${n > 1 ? ` +${n - 1}` : ''}</span><span class="${s.group ? '' : 'dk-mu'}">${esc(s.group || 'Ангид ороогүй')}</span><span class="dk-pb"><i style="width:${pc(s)}%"></i></span><span class="${due(s) ? '' : 'dk-mu'}">${due(s) ? money(due(s)) : 'Бүрэн'}</span></button>`;
    }).join('');
    box.scrollTop = top; $$('[data-id]', box).forEach(b => { b.onclick = () => { selected = b.dataset.id; renderStudents(); }; });
    const s = students.find(x => x.id === selected) || rows[0], all = studentEnrollments(s), e = all.find(x => x.course === selectedCourses[s.id]) || all[0], group = e.groupId ?? s.groupId, cert = $('#certificate-order', el);
    const photo = (() => { try { return JSON.parse(localStorage.getItem('rise-student-portraits') || '{}')[s.id]; } catch { return ''; } })();
    const ends = e.visits ? `${e.used} / ${e.visits} оролт` : e.ends ? esc(e.ends) : '';
    side.innerHTML = `<div class="dk-now"><span class="dk-k">${esc(s.name)}${due(s) ? ', үлдэгдэл' : ''}</span><span class="dk-nm">${due(s) ? money(due(s)) : 'Төлбөр бүрэн'}</span><button type="button" class="dk-face-in" aria-label="Сурагчийн зураг солих" title="Зураг солих">${photo ? `<img src="${esc(photo)}" alt="">` : ic('camera', 22)}</button>${due(s) || !group ? `<button type="button" class="dk-call" data-do="pay">${ic('money', 22)}Төлбөр бүртгэх</button>` : `<a class="dk-call" href="tel:${esc(String(s.phone).replace(/[^\d+]/g, ''))}">${ic('phone-fill', 22)}${esc(tel(s.phone))}</a>`}</div>
      <div class="dk-card dk-more">${kv('Утас', D.callBtn(s.phone) || '—')}${kv('Нийт төлбөр', money(s.total))}${kv('Төлсөн', money(s.paid))}${s.waiting ? kv('Батлалт хүлээж буй', money(s.waiting)) : ''}${kv('Сургалт', all.length > 1 ? `<select aria-label="Сургалт">${all.map(x => `<option${x === e ? ' selected' : ''} value="${esc(x.course)}">${esc(course(x.course))}</option>`).join('')}</select>` : esc(course(e.course)))}${kv('Анги', esc(e.group || s.group || 'Ороогүй'))}${ends ? kv(e.visits ? 'Ирсэн' : 'Төгсөх өдөр', ends) : ''}${kv('Сертификат', esc($('.student-cert-paid-state', el)?.textContent.trim() || 'Захиалаагүй'))}
      <div class="dk-does">${group ? '' : '<button type="button" class="dk-pc" data-do="place">Ангид оруулах</button>'}${cert ? `<button type="button" class="dk-pc dk-soft" data-do="cert">${esc(cert.textContent.trim())}</button>` : ''}</div>
      ${(s.payments || []).length ? `<div class="dk-hd"><h2>Төлбөрийн түүх</h2></div>${s.payments.map(p => `<div class="dk-kv"><span>${esc(D.dayName(D.ubDay(new Date(p.recordedAt))))}${p.method ? ', ' + esc(p.method.toLowerCase()) : ''}</span><b>${money(p.amount)}</b></div>`).join('')}` : ''}</div>`;
    side.onclick = ev => {
      if (ev.target.closest('.dk-face-in')) return $('.student-photo-button', el)?.click();
      const k = ev.target.closest('[data-do]')?.dataset.do;
      if (k === 'cert') cert.click(); if (k === 'place') window.RISE_CLASS_PLACE?.(s.leadId);
      if (k === 'pay') group ? window.RISE_OPEN_MEMBER?.(group, s.studentId) : window.RISE_CRM_DESK?.lead(s.leadId);
    };
    const sel = $('select', side); if (sel) sel.onchange = () => { const c = $('#enrollment-course'); if (c) { c.value = sel.value; c.dispatchEvent(new Event('change', { bubbles: true })); } };
  });

  /* ───────── Өнөөдөр: the week as one strip, the chosen day as a list, and beside it what is late and what comes next */
  let day = '';
  const DAYS = ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'], LONG = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням'];
  page('.planner-root', el => {
    if (el.dataset.dk) return; const P = window.RISE_PLAN; if (!P) return; el.dataset.dk = 1; el.classList.add('dk');
    const today = D.ubDay(), week = $$('.planner-day-add', el).map(b => b.dataset.planDate), kind = $('[data-plan-filter][aria-pressed=true]', el)?.dataset.planFilter || 'all';
    if (!week.includes(day)) day = week.includes(today) ? today : week[0];
    const tasks = P.tasks().filter(t => t.state !== 'cancel'), shown = tasks.filter(t => kind === 'all' || (kind === 'mine') === P.mine(t)), byTime = (a, b) => (a.due + (a.dueTime || '00:00')).localeCompare(b.due + (b.dueTime || '00:00'));
    const late = shown.filter(t => P.late(t) && t.due !== day).sort(byTime), next = shown.filter(t => t.state !== 'done' && t.due > day && t.due > today).sort(byTime), undated = shown.filter(t => !t.due && t.state !== 'done');
    const bar = make('dk-top dk-head'), range = make('dk-range'), [prev, fwd] = $$('[data-week]', el), date = $('.planner-date-tools label', el), now = $('[data-week-now]', el), add = $('[data-planner-add]', el);
    prev.innerHTML = ic('caret-left', 18); fwd.innerHTML = ic('caret-right', 18); add.innerHTML = ic('plus', 20) + 'Ажил нэмэх'; add.className = 'dk-main'; now.textContent = 'Өнөөдөр'; now.className = 'dk-sc'; now.hidden = week.includes(today) && day === today;
    $('svg', date)?.remove(); date.prepend(make('dk-daytx', $('.planner-range strong', el).textContent.replace('—', '–'), 'span')); range.append(prev, date, fwd);
    bar.append($('h1', el), now, range, add);
    const strip = make('dk-card dk-days', week.map((d, i) => `<button type="button" data-d="${d}" class="${d === today ? 'now' : ''}" aria-pressed="${d === day}" aria-label="${LONG[i]}, ${D.md(d)}"><span>${DAYS[i]}</span><b>${Number(d.slice(8))}</b><i>${'<u></u>'.repeat(Math.min(4, shown.filter(t => t.due === d && t.state !== 'done').length))}</i></button>`).join(''));
    const line = (t, sub) => `<div class="dk-rw"><button type="button" class="dk-ck" data-done="${esc(t.id)}" aria-label="${esc(t.title)}, дуусгах"></button><button type="button" class="dk-rt" data-open="${esc(t.id)}"><b>${esc(t.title)}</b><span>${sub}</span></button></div>`;
    const from = t => P.mine(t) ? 'Миний' : esc(String(t.sender || '').split(' · ')[0]);
    const list = shown.filter(t => t.due === day).sort(byTime), i = week.indexOf(day), box = make('dk-card dk-day', `<div class="dk-hd"><h2>${LONG[i]}, ${D.md(day)}</h2></div><div class="dk-dl">${list.map(t => `<div class="dk-tk${t.state === 'done' ? ' done' : P.late(t) ? ' late' : ''}"><time>${esc(t.dueTime || '')}</time><button type="button" class="dk-ck${t.state === 'done' ? ' on' : ''}" ${t.state === 'done' ? `data-open="${esc(t.id)}" aria-label="${esc(t.title)}, дууссан"` : `data-done="${esc(t.id)}" aria-label="${esc(t.title)}, дуусгах"`}>${t.state === 'done' ? ic('check', 16) : ''}</button><button type="button" class="dk-rt" data-open="${esc(t.id)}"><b>${esc(t.title)}</b></button><span class="dk-by">${from(t)}</span><span class="dk-of" data-of="${esc(t.id)}"></span></div>`).join('')}<button type="button" class="dk-tk dk-plus" data-add>${ic('plus', 20)}Ажил нэмэх</button>${list.length ? '' : D.none('Энэ өдөр ажил алга.')}</div>`);
    const seg = $('.planner-filters', el); seg.className = 'dk-seg planner-filters'; [...seg.children].forEach((b, n) => { b.textContent = ['Бүгд', 'Миний', 'Надад ирсэн'][n]; }); $('.dk-hd', box).append(seg);
    $$('[data-of]', box).forEach(x => { const a = $(`.planner-week [data-planner-task="${CSS.escape(x.dataset.of)}"] .planner-avatar`, el); if (a) x.append(...a.cloneNode(true).childNodes); });
    const side = make('dk-side', `${late.length ? `<div class="dk-card dk-pad"><div class="dk-hd"><h2 class="dk-red">Хугацаа хэтэрсэн</h2></div>${late.slice(0, 4).map(t => line(t, esc(D.dayName(t.due) + (t.dueTime ? ' ' + t.dueTime : '') + (P.mine(t) ? '' : ', ' + from(t))))).join('')}</div>` : ''}<div class="dk-card dk-pad dk-grow"><div class="dk-hd"><h2>Дараагийн өдрүүд</h2></div>${next.length ? next.slice(0, 12).map(t => line(t, esc(D.dayName(t.due) + (t.dueTime ? ' ' + t.dueTime : '')))).join('') : D.none('Төлөвлөсөн ажил алга.')}</div>`, 'aside');
    for (const [k, n, t] of [['late', late.length - 4, 'Бүх хэтэрсэн ажил'], ['undated', undated.length, 'Өдөр заагаагүй ажил']]) { const b = $(`[data-plan-attention=${k}]`, el); if (b && n > 0) { b.innerHTML = `${t} ${k === 'late' ? late.length : n}`; b.className = 'dk-pc dk-soft'; side.firstElementChild[k === 'late' ? 'append' : 'after'](b); } }
    const two = make('dk-two'); two.append(box, side); const old = make('dk-old'); old.hidden = true; old.append(...el.childNodes); el.append(bar, strip, two, old);
    el.addEventListener('click', e => {
      const d = e.target.closest('[data-d]'), g = e.target.closest('[data-done]'), o = e.target.closest('[data-open]');
      if (d) { day = d.dataset.d; $('[data-plan-filter][aria-pressed=true]', el).click(); }
      else if (g) { g.classList.add('on'); window.RISE_PLAN_DONE(g.dataset.done); } else if (o) P.open(o.dataset.open);
      else if (e.target.closest('[data-add]')) $(`.planner-day-add[data-plan-date="${day}"]`, old)?.click();
    });
    $('input', date).addEventListener('change', e => { day = e.target.value; }, true); now.addEventListener('click', () => { day = today; }, true);
  });

  /* moving a box must not take the cursor out of it */
  const keep = (el, fn) => { const a = document.activeElement, on = el.contains(a) && a.matches('input,textarea'), at = on && a.type !== 'date' && a.type !== 'month' ? [a.selectionStart, a.selectionEnd] : null; fn(); if (on && a.isConnected) { a.focus({ preventScroll: true }); try { if (at) a.setSelectionRange(...at); } catch {} } };
  const face = (id, name, cls = 'dk-av') => `<span class="${cls}" data-staff-face="${esc(id || '')}">${esc((String(name || '?').replace(/^[^\s.]{1,3}\.\s*(?=\S)/, '')[0] || '?').toUpperCase())}</span>`;

  /* ───────── Анги */
  page('.class-home', el => {
    const head = $('.library-header', el); el.classList.add('dk'); if (!head || head.dataset.dk) return;
    keep(el, () => {
      const bar = make('library-header dk-top dk-head'), tools = $('.library-toolbar', el), cats = $(':scope>.library-categories', el), back = $('.class-back', el), notice = $('.class-notice', el); bar.dataset.dk = 1;
      if (back) { back.className = 'dk-back'; back.innerHTML = ic('arrow-left', 22); back.setAttribute('aria-label', 'Бүх анги'); back.title = 'Бүх анги'; bar.append(back); }
      bar.append($('h1', head)); if (tools) bar.append(...tools.children); if (cats) { $$('button', cats).forEach(split); bar.append(cats); }
      const add = $('[data-act=new],[data-act=add]', head), edit = $('[data-act=edit]', head);
      if (edit) { edit.className = 'dk-sc'; edit.innerHTML = ic('pencil-simple', 20) + 'Засах'; bar.append(edit); } if (add) { add.innerHTML = ic('plus', 20) + (add.dataset.act === 'new' ? 'Анги нээх' : 'Сурагч бүртгэх'); add.className = 'dk-main'; bar.append(add); }
      const sub = $('p', head)?.textContent; head.replaceWith(bar); tools?.remove(); const find = $('.library-search input', bar); if (find) find.placeholder = 'Хайх';
      if (notice) { const b = $('button', notice), n = $('strong', notice).textContent; b.className = ''; notice.replaceChildren(make('', `<b>${esc(n)} байна</b><i>Ангид оруулбал багш, ирц, үлдэгдэл нь хамт бүртгэгдэнэ</i>`, 'span'), b); notice.className = 'dk-now dk-band'; }
      const rows = $$('.crm-row[data-group]', el);
      if (rows.length) {
        const box = $('.crm-results', el), big = rows.length <= 3; box.className = 'library-results dk-cls' + (big ? ' big' : '');
        rows.forEach(r => {
          const x = window.RISE_CLASS_DESK?.(r.dataset.group); if (!x) return; const name = $('.crm-copy strong', r).textContent, f = $('.crm-owner', r), n = x.seats || Math.max(x.taken, 1);
          r.className = 'dk-card dk-cl'; r.innerHTML = `<b class="dk-t">${esc(name)}</b><span class="dk-mu">${esc([level === 4 ? x.branch : '', x.when || x.course].filter(Boolean).join(', '))}</span>${n <= 40 ? `<span class="dk-seats" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < x.taken ? 'on' : ''}"></i>`).join('')}</span>` : `<span class="dk-pb"><i style="width:${Math.min(100, x.taken / n * 100)}%"></i></span>`}<span class="dk-r"><b>${x.taken} сурагч</b><span class="dk-mu">${x.seats ? x.taken >= x.seats ? 'Дүүрсэн' : x.seats - x.taken + ' сул суудал' : 'Суудал заагаагүй'}</span></span>${big ? `<span class="dk-kvs"><span class="dk-kv"><span>Багш</span><span class="dk-tw"></span></span><span class="dk-kv"><span>Хугацаа</span><b>${esc((x.length || 'Оруулаагүй').replace(/\d{4}\.(\d\d\.\d\d)/g, '$1'))}</b></span><span class="dk-kv"><span>Үлдэгдэл</span><b>${x.due ? money(x.due) : 'Бүрэн'}</b></span></span><span class="dk-pc">Анги нээж үзэх</span>` : `<span class="dk-ft"><span class="dk-tw"></span><b>${x.due ? money(x.due) : 'Төлбөр бүрэн'}</b></span>`}`;
          const w = $('.dk-tw', r); if (f && x.teachers) { f.className = 'dk-av'; w.append(f); } w.append(make('', esc(x.teachers || 'Багшгүй'), 'b'));
        });
      }
      const facts = $('.class-facts', el);
      if (facts) {
        const x = window.RISE_CLASS_DESK?.($('.class-home')?.dataset.open) , seats = $('.class-seats', el), foot = $('.library-footer', el), total = foot ? [...foot.children].map(c => c.textContent) : [];
        const more = [['Салбар', sub], ...(seats ? [['Суудал', $('b', seats).textContent.replace('Суудал ', '') + ', ' + ($('span', seats).lastChild.textContent.trim())]] : [])].filter(a => a[1]);
        facts.className = 'dk-card dk-facts'; facts.insertAdjacentHTML('beforeend', more.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')); seats?.remove();
        if (total.length) { facts.insertAdjacentHTML('beforeend', `<div><dt>Төлсөн</dt><dd>${esc(total[0].split('төлсөн ')[1] || '')}</dd></div><div><dt>Үлдэгдэл</dt><dd>${esc(total[1].replace('Үлдэгдэл ', ''))}</dd></div>`); }
        $$('.crm-grid td:nth-child(2)', el).forEach(t => { t.textContent = tel(t.textContent); });
      }
    });
  });

  /* ───────── Файлууд */
  const FILE = { pdf: 'file-pdf', doc: 'file-doc', docx: 'file-doc', xls: 'file-xls', xlsx: 'file-xls', csv: 'file-xls' };
  page('.file-home', el => {
    const head = $('.library-header', el); if (!head) return; el.classList.add('dk');
    if (!head.dataset.dk) keep(el, () => {
      const bar = make('library-header dk-top dk-head'), tools = $('.library-toolbar', el), add = $('[data-add]', head); bar.dataset.dk = 1; add.innerHTML = ic('plus', 20) + 'Файл нэмэх'; add.className = 'dk-main'; $('input', tools).placeholder = 'Хайх';
      bar.append($('h1', head), ...tools.children, add); head.replaceWith(bar); tools.remove(); const row = make('dk-segs'), cats = $('.library-categories', el); cats.before(row); row.append(cats, make('dk-mu dk-limit', 'Нэг файл 25 MB хүртэл', 'span'));
    });
    $$('.library-categories>button', el).forEach(split);
    const box = $('.library-results', el); if (box.firstElementChild?.dataset.dk) return; const rows = $$('.library-file', box); if (!rows.length) { if (box.firstElementChild) box.firstElementChild.dataset.dk = 1; return; }
    rows.forEach(r => {
      const name = $('strong', r).textContent, m = $('.library-file-copy span', r).textContent.split(' · '), cat = $('.library-file-icon', r).className.split(' ').pop(), ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase(), scope = $('.library-file-type', r).textContent, get = $('[data-get]', r), del = $('.library-remove', r);
      const i = FILE[ext] || { image: 'image', photo: 'image', video: 'video-camera' }[cat] || 'file'; get.innerHTML = ic('download-simple', 22); if (del) del.innerHTML = ic('trash', 20);
      const line = make('dk-tr fil', `<span class="dk-ico">${ic(i, 22)}</span><b>${esc(name)}</b><span class="dk-mu">${esc(scope)}</span><span>${esc(m[2] || 'Та')}</span><span class="dk-mu">${esc(/^\d{4}\.\d\d\.\d\d$/.test(m[1]) ? D.dayName(m[1].replaceAll('.', '-')) : m[1])}</span><span class="dk-mu">${esc(m[0])}</span>`); const end = make('dk-ends', '', 'span'); if (del) end.append(del); end.append(get); line.append(end); r.replaceChildren(line);
    });
    box.prepend(make('dk-tr dk-th fil', '<span></span><span>Нэр</span><span>Хэн харах</span><span>Нэмсэн хүн</span><span>Өдөр</span><span>Хэмжээ</span><span></span>')); box.firstElementChild.dataset.dk = 1;
  });

  /* ───────── Багийн амжилт */
  page('#hub-ranking', el => {
    const tabs = $('.team-rank-tabs', el), rows = el.rankRows; if (!tabs || !rows || $('.dk-head', el)) return; el.classList.add('dk');
    const bar = make('dk-top dk-head'), old = make('dk-old'); bar.append(make('', 'Багийн амжилт', 'h1')); old.append(...el.childNodes);
    [...$$('.team-rank-tabs', old)].reverse().forEach(t => { t.className = 'dk-seg'; $$('button', t).forEach(b => { if (b.textContent === 'Энэ 7 хоног') b.textContent = '7 хоног'; }); bar.append(t); });
    const open = i => ($(`.team-champion.place-${i + 1} .team-profile-button,.team-rank-row.place-${i + 1} button`, old))?.click(), top = Math.max(1, rows[0]?.revenue || 0), pic = r => r.branchRow ? `<span class="dk-av dk-bl">${ic('buildings', 20)}</span>` : r.self ? `<span class="dk-av"><img src="${esc($('#profile-toggle img')?.src || '')}" alt=""></span>` : face(r.id, r.name);
    const line = (r, i, on, t = top) => `<button type="button" class="dk-rk${on ? ' on' : ''}" data-n="${i}"><span class="dk-no">${i + 1}</span>${pic(r)}<span class="dk-rt"><b>${esc(r.name)}</b><span>${esc([r.role, r.self ? 'та' : '', r.branch && level === 4 && !r.branchRow ? r.branch : ''].filter(Boolean).join(', '))}</span></span><span class="dk-pb"><i style="width:${r.revenue / t * 100}%"></i></span><span class="dk-tkn dk-mu">${r.target ? `${r.tasks} / ${r.target} ажил` : ''}</span><b class="dk-am">${money(r.revenue)}</b></button>`;
    if (rows[0]?.branchRow) {
      const p = el.dataset.period, today = D.ubDay(), from = p === 'day' ? today : p === 'month' ? today.slice(0, 8) + '01' : new Date(Date.parse(today) - (new Date(today).getUTCDay() + 6) % 7 * 864e5).toISOString().slice(0, 10), sum = {};
      (window.RISE_INCOME || []).forEach(x => { if (x.at && D.ubDay(new Date(x.at)) >= from) sum[x.owner] = (sum[x.owner] || 0) + Number(x.amount || 0); });
      const best = (window.RISE_TEAM_ROSTER || []).filter(m => m.rank === 1).map(m => ({ id: m.id, name: m.name, role: m.branch, revenue: sum[m.id] || 0 })).sort((a, b) => b.revenue - a.revenue).slice(0, 8), high = Math.max(1, best[0]?.revenue || 0);
      el.append(bar, make('dk-brs', rows.map((r, i) => `<button type="button" class="${i ? 'dk-card' : 'dk-now'}" data-n="${i}"><span class="dk-k">${i + 1}-р байр</span><span class="dk-nm">${esc(r.name)}</span><span class="dk-sb">${esc(r.role || '')}</span><b class="dk-amt">${money(r.revenue)}</b><span class="dk-pb"><i style="width:${r.revenue / top * 100}%"></i></span></button>`).join('')), make('dk-card dk-rank slim', `<div class="dk-hd"><h2>Шилдэг менежерүүд</h2></div>` + best.map((r, i) => line(r, i, 0, high).replace('data-n', 'data-m="' + esc(r.id) + '" data-x')).join('')), old);
    } else el.append(bar, make('dk-card dk-rank', rows.map((r, i) => line(r, i, !i && r.revenue)).join('') || '<p class="dk-empty">Мэдээлэл алга.</p>'), old);
    el.onclick = e => { const b = e.target.closest('[data-n]'), m = e.target.closest('[data-m]'); if (b) open(Number(b.dataset.n)); else if (m) window.RISE_ROLE_SHOW_GOAL?.(m.dataset.m); };
  });

  /* ───────── Цаг бүртгэл */
  const bars = (list, on, show) => { const top = Math.max(1, ...list.map(x => x[1])); return `<div class="dk-bars">${list.map((x, i) => `<div class="${i === on ? 'on' : ''}"><span>${x[1] ? show(x[1]) : ''}</span><i style="height:${x[1] / top * 72}%"></i><span>${x[0]}</span></div>`).join('')}</div>`; };
  const mins = t => { const m = /(?:(\d+)\s*ц)?\s*(?:(\d+)\s*мин)?/.exec(t || ''); return (Number(m?.[1]) || 0) * 60 + (Number(m?.[2]) || 0); }, long = t => String(t).replace(/(\d+) ц(?= |$)/, '$1 цаг');
  page('.att-page', el => {
    const head = $('.att-head', el), body = $('.att-body', el); if (!head || head.dataset.dk) return; el.classList.add('dk');
    const bar = make('att-head dk-top dk-head'), tabs = $('.att-pills', head); bar.dataset.dk = 1; bar.append($('h1', head)); if (tabs) { tabs.className = 'dk-seg'; } head.replaceWith(bar);
    const row = $(':scope>.att-row:has([data-team-period])', body) , seg = $('[data-period],[data-team-period]', body)?.closest('.att-pills'); if (seg) { seg.className = 'dk-seg'; [...seg.children].forEach(b => { if (b.textContent === 'Энэ сар') b.textContent = 'Сар'; }); }
    const today = $('.att-today', body);
    if (today) {
      if (tabs) bar.append(tabs);
      const [came, left] = $$('.att-clock strong', today).map(x => x.textContent.trim()), status = $('.att-status', today).textContent.trim(), here = /^Ажил дээр/.test(status), worked = mins(status.split('·').pop()), out = $('[data-punch=out]', today), inn = $('[data-punch=in]', today), net = $('.att-net', today);
      inn.innerHTML = ic('check', 22) + 'Би ирлээ'; out.innerHTML = ic('sign-out', 22) + 'Би явлаа'; [inn, out].forEach(b => { b.className = 'dk-call'; });
      const now = make('dk-now', `<span class="dk-k">${/\d/.test(came) ? here ? `${esc(came)}-д ирсэн, ажил дээр` : `${esc(came)}-д ирсэн, ${esc(left)}-д явсан` : 'Өнөөдөр'}</span><span class="dk-nm">${/\d/.test(came) ? esc(long(status.match(/\d+ ц(?: \d+ мин)?|\d+ мин/)?.[0] || '0 мин')) : 'Ирээгүй байна'}</span>`);
      if (!/^(Ажил дээр|Өнөөдөр)/.test(status)) now.append(make('dk-sb dk-wrap', esc(status), 'span')); if (net) { net.className = 'dk-sb dk-wrap'; now.append(net); } now.append(inn.disabled ? out : inn); if (inn.disabled && out.disabled) out.hidden = true;
      const mine = window.RISE_LEAVES?.mine?.() || [], leave = tabs && $('[data-tab=leave]', tabs), ST = { pending: ['Хүлээж байна', 's-contacted'], approved: ['Зөвшөөрсөн', 's-enrolled'], rejected: ['Татгалзсан', 's-no'] };
      const span = r => D.md(r.start) + (r.end !== r.start ? ' – ' + (r.end.slice(0, 7) === r.start.slice(0, 7) ? Number(r.end.slice(8)) : D.md(r.end)) : '');
      const off = make('dk-card dk-pad dk-grow', `<div class="dk-hd"><h2>Миний чөлөө</h2></div>${mine.length ? mine.slice(0, 4).map(r => `<div class="dk-rw"><span class="dk-ico">${ic('airplane-tilt', 22)}</span><span class="dk-rt"><b>${span(r)}</b><span>${esc(r.reason || '')}</span></span><span class="dk-st ${ST[r.status]?.[1] || ''}">${ST[r.status]?.[0] || ''}</span></div>`).join('') : D.none('Чөлөөний хүсэлт алга.')}${leave ? `<button type="button" class="dk-pc dk-wide" data-leave>${ic('plus', 18)}Чөлөө хүсэх</button>` : ''}`);
      off.onclick = e => { if (e.target.closest('[data-leave]')) leave.click(); };
      const period = $('[aria-pressed=true]', seg)?.dataset.period, [total, days] = $$('.att-kpis strong', body).map(x => x.textContent.trim()), table = $('.att-table', body), sum = make('dk-card dk-mon dk-hours', `<div class="dk-r"><span>${{ day: 'Өнөөдөр', week: 'Энэ 7 хоногт', month: 'Энэ сард' }[period]} ажилласан</span></div><p class="dk-n1">${esc(long(total))}</p><p class="dk-un dk-mu">${esc(days)} ирсэн</p>`);
      $('.dk-r', sum).append(seg); const rows = $$('.att-tr:not(.att-th)', table), WD = ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'];
      if (period === 'week') { const at = Object.fromEntries(rows.map(r => [WD.indexOf(r.children[0].textContent.trim().split(/\s+/)[1]?.slice(0, 2)), mins(r.children[3].textContent)])), t = (new Date(D.ubDay()).getUTCDay() + 6) % 7; sum.insertAdjacentHTML('beforeend', bars(WD.map((d, i) => [d, at[i] || 0]), t, n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`)); sum.classList.add('tall'); }
      const card = make('dk-card dk-tb'); $('.att-th', table).firstElementChild.textContent = 'Өдөр'; card.append(table); const two = make('dk-two'), a = make('dk-lft'), b = make('dk-col'); a.append(now, off); b.append(sum, card); two.append(a, b); body.replaceChildren(two); return;
    }
    if (row) {
      const branch = $('[data-branch]', row), mon = $('[data-month]', row), re = $('[data-act=refresh]', row), kp = $$('.att-kpis article', body), person = $('.att-person', body), back = $('[data-act=back]', body), table = $('.att-table', body), box = table.closest('.att-card'), csv = $$('[data-act^=csv]', box), day = $('[data-team-period=day][aria-pressed=true]', seg);
      if (back) { back.className = 'dk-back'; back.innerHTML = ic('arrow-left', 22); back.setAttribute('aria-label', 'Бүх ажилтан'); bar.prepend(back); if (person) { $('h1', bar).textContent = $('.att-who strong', person).textContent; } }
      if (branch) bar.append(branch); if (mon) { mon.className = 'dk-sc dk-month'; bar.append(mon); } bar.append(seg); if (tabs && !back) bar.append(tabs);
      csv.forEach(b => { b.innerHTML = ic('download-simple', 20) + (csv.length > 1 ? b.dataset.act === 'csv-sum' ? 'Нэгтгэл' : 'Өдрөөр' : 'Татах'); b.className = 'dk-pc dk-soft'; }); re.className = 'dk-pc dk-soft'; re.textContent = 'Шинэчлэх';
      $$('.att-tr>span', table).forEach(x => { if (x.textContent.trim() === '— : —') x.textContent = '–'; });
      const card = make('dk-card dk-tb'); card.append(table); const side = make('dk-side', '', 'aside'), num = kp.map(a => [$('span', a).textContent, $('strong', a).textContent, $('small', a)?.textContent || '']);
      if (day && !person) {
        const all = num.reduce((n, a) => n + Number(a[1]), 0), at = {}; $$('.att-link', table).forEach(r => { const b = $('.att-who small', r).textContent.split(' · ')[1]; if (b) { at[b] ||= [0, 0]; at[b][1]++; if (!/Ирээгүй/.test(r.lastElementChild.textContent)) at[b][0]++; } });
        side.append(make('dk-now', `<span class="dk-k">Ажил дээр</span><span class="dk-nm">${num[0][1]}</span><span class="dk-sb">${all} ажилтнаас${Number(num[1][1]) ? `, ${num[1][1]} явсан` : ''}</span>`)); const ks = Object.entries(at);
        side.append(make('dk-card dk-pad', (ks.length > 1 ? `<div class="dk-hd"><h2>Салбараар</h2></div>` + ks.sort().map(([b, x]) => `<div class="dk-bar"><div class="dk-r"><b>${esc(b)}</b><span>${x[0]} / ${x[1]}</span></div><div class="dk-pb"><i style="width:${x[0] / x[1] * 100}%"></i></div></div>`).join('') : `<div class="dk-kv"><span>Ирээгүй</span><b>${num[2][1]}</b></div>`)));
      } else side.append(make('dk-now', `<span class="dk-k">${esc(num[0][0])}</span><span class="dk-nm">${esc(long(num[0][1]))}</span>`), make('dk-card dk-pad', num.slice(1).map(a => kv(esc(a[0]), esc(a[1] + (a[2] ? ', ' + a[2] : '')))).join('')));
      const act = make('dk-card dk-pad dk-acts2'); act.append(...csv, re); side.append(act); $$('.att-office', body).forEach(c => { c.className = 'dk-card dk-pad dk-set ' + (/hours/.test(c.className) ? 'att-hours' : ''); side.append(c); });
      if (!day && !person) { const names = ['Ажилтан', 'Ирсэн', 'Ажилласан', 'Хоцорсон', 'Эрт явсан', 'Явсан цаггүй']; [...$('.att-th', table).children].forEach((c, i) => { c.textContent = names[i]; }); }
      const two = make('dk-two dk-team'); two.append(card, side); body.replaceChildren(two); return;
    }
    if (tabs) bar.append(tabs);
  });

  /* ───────── Зорилго */
  page('#hub-goals-design', el => {
    const per = $('.goal-periods', el), panel = $('.goal-chart-panel', el), side = $('.dk-gside', el);
    if (side && !per) { const late = $(':scope>.goal-details>.goal-bonus', el); if (late) { $$('.goal-bonus', side).forEach(x => x.remove()); bonus(late, side); } return; }
    if (!per || !panel) return; el.classList.add('dk');
    const owner = $('.role-owner-picker', el), bar = make('dk-top dk-head'), on = $('[aria-pressed=true]', per), key = on.dataset.period, now = [...per.children], seg = make('dk-seg');
    bar.append(make('', 'Зорилго', 'h1')); if (owner) bar.append(owner);
    const pct = now.map(b => [$('strong', b).textContent, $('.goal-ring b', b).textContent]), left = $('em', on).textContent, total = $('.goal-chart-head strong', panel).textContent, what = $('.goal-chart-head span', panel).textContent.split(' · ')[0].toLowerCase();
    now.forEach((b, i) => { b.innerHTML = ['Өнөөдөр', '7 хоног', 'Сар'][i]; seg.append(b); }); seg.setAttribute('aria-label', 'Зорилгын хугацаа'); bar.append(seg);
    const box = make('dk-card dk-mon dk-goal', `<div class="dk-r"><span>${{ today: 'Өнөөдрийн', week: 'Энэ 7 хоногийн', month: 'Энэ сарын' }[key]} ${esc(what)}</span><span>${esc(left)}</span></div><p class="dk-n1">${esc(total)}</p>`), chart = $('.goal-chart', panel), met = $('.goal-metrics', panel);
    met.className = 'dk-met'; $$('button', met).forEach(b => { const l = $('.goal-metric-label', b), v = $('small', l)?.textContent || ''; b.innerHTML = `<b>${esc(v)}</b><span>${esc(l.firstChild.textContent.trim())}</span>`; }); box.append(chart, met);
    $$('.goal-bars>button>span', chart).forEach(b => { b.style.height = b.style.height === '6px' ? '7px' : Math.max(3, parseFloat(b.style.height) / 200 * 82) + '%'; });
    const R = [[62, '#5646ee', '#e8e6fd'], [46, '#8f84f4', '#eeecfe'], [30, '#c3bdfa', '#f3f2fe']], arc = (r, c, bg, p) => { const L = 2 * Math.PI * r; return `<circle cx="75" cy="75" r="${r}" stroke="${bg}"/><circle cx="75" cy="75" r="${r}" stroke="${c}" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, Math.min(1, p / 100)) * L} ${L}" transform="rotate(-90 75 75)"${p ? '' : ' opacity="0"'}/>`; };
    const s = make('dk-gside', `<div class="dk-card dk-ring dk-keep"><svg viewBox="0 0 150 150" width="150" height="150" aria-hidden="true">${pct.map((p, i) => arc(...R[i], parseInt(p[1]) || 0)).join('')}</svg><div>${pct.map((p, i) => `<p><i style="background:${R[i][1]}"></i>${esc(p[0])}<b>${esc(p[1])}</b></p>`).join('')}</div></div>`, 'aside');
    const det = $('.goal-details', el), rec = make('dk-card dk-rec'), sheet = $('.goal-manager-sheet', det), h = $('header:not(.goal-manager-sheet header)', det), all = $('.goal-all', det), t = $('h2', h); t.textContent = t.textContent.split(' — ').filter(x => !/^[\d,]+₮$/.test(x)).join(', ').replace(' дэлгэрэнгүй', '').replace(/ орлогын$/, ' орлого').replace(/ ажлын$/, ' ажил').replace(/ сурагчдын$/, ' сурагч'); h.className = 'dk-hd'; if (all) all.textContent = /өдөр|харах/i.test(all.textContent) ? 'Бүгд' : all.textContent;
    rec.append(h, $('.goal-records', det)); s.append(rec); const two = make('dk-two'); two.append(box, s); el.append(bar, two); per.remove(); panel.remove(); $('.goal-connector', el)?.remove(); $('.goal-surface', el)?.remove();
    if (sheet) { const a = $('.gms-actions', sheet), f = $('.gms-facts', sheet), w = $('.gms-who', sheet), card = make('dk-card dk-sheet'), top = make('dk-rw'); top.append($('.gms-avatar', sheet), w); $('.gms-avatar', top).classList.add('dk-av'); w.className = 'dk-rt'; $$('button', a).forEach(b => { b.className = b.className.includes('back') ? 'dk-back' : 'dk-pc' + (b.className.includes('primary') ? '' : ' dk-soft'); if (b.className === 'dk-back') { b.innerHTML = ic('arrow-left', 22); b.setAttribute('aria-label', 'Буцах'); bar.prepend(b); } }); a.className = 'dk-duo'; f.className = 'dk-fx'; card.append(top, a, f); s.prepend(card); sheet.remove(); }
    const b = $('.goal-bonus', det); if (b) bonus(b, s);
  });
  function bonus(b, side) {
    const people = $('.bonus-people', b), txt = $('.bonus-head strong', b)?.textContent.replace(/^\D*?(?=\d)/, '').trim() || '', rule = $('.bonus-head span small', b)?.textContent || '';
    if (people) {
      const rows = $$(':scope>span', people).map(x => [$('i', x).textContent, $('b', x).textContent.replace(/[^\d%]/g, ''), x.title]);
      b.className = 'goal-bonus dk-card dk-rec'; b.innerHTML = `<div class="dk-hd"><h2>Урамшуулалд хүрсэн</h2><span class="dk-mu">${esc(txt.replace(/ менежер хүрсэн/, ''))}</span></div><p class="dk-mu">${esc(rule)}</p><div class="dk-bp">${rows.map(r => `<div title="${esc(r[2])}"><b>${esc(r[0])}</b><span class="dk-pb"><i style="width:${Math.min(100, parseInt(r[1]) || 0)}%"></i></span><em>${esc(r[1])}</em></div>`).join('')}</div>`;
      const list = $('.dk-rec:not(.goal-bonus)', side); list.before(b); return;
    }
    const money2 = /[\d,]+₮/.exec($('.bonus-head strong', b)?.textContent || '')?.[0], done = /авлаа|хүрсэн/.test($('.bonus-head strong', b)?.textContent || ''), note = $(':scope>small', b)?.textContent || '', pc = $('.bonus-track', b)?.getAttribute('aria-valuenow');
    b.className = 'goal-bonus dk-now'; b.innerHTML = `<span class="dk-k">Энэ сарын урамшуулал</span><span class="dk-nm">${esc(money2 || $('.bonus-head strong', b)?.textContent || '')}</span><span class="dk-sb dk-wrap">${done ? 'Босго давсан, та авлаа' : esc(($('.bonus-head strong', b)?.textContent || '') )}</span>${pc != null && !done ? `<span class="dk-pb"><i style="width:${pc}%"></i></span>` : ''}`; b.title = note; side.prepend(b);
  }

  /* ───────── Мэдэгдэл */
  page('.notification-overlay', el => { if (!el.classList.contains('dk')) { el.classList.add('dk'); const c = $('.notification-center', el), x = $('.notification-center-close', el); x.innerHTML = ic('x', 20); $('.notification-center-header', c).append($('.notification-center-tabs', c), x); } });

  /* ───────── Менежерүүд (the general director) */
  page('#hub-students.director-manager-view', el => {
    const box = $(':scope>.director-manager-overview', el), list = box && $('.director-manager-income-list', box); if (!list || list.dataset.dk) return; list.dataset.dk = 1; el.classList.add('dk');
    let bar = $(':scope>.dk-mgr', el); const pick = $(':scope>.role-owner-picker', el);
    if (!bar) { bar = make('dk-top dk-head dk-mgr', `<h1>Менежерүүд</h1><label class="dk-find">${ic('magnifying-glass', 20)}<input type="search" placeholder="Хайх" aria-label="Менежер хайх"></label>`); el.prepend(bar); if (pick) bar.append(pick); $('input', bar).oninput = () => find(el); }
    const rows = $$('.director-manager-income-row', list), num = t => Number(t.replace(/\D/g, '')) || 0, top = Math.max(1, ...rows.map(r => num($('.director-manager-amount strong', r).textContent)));
    list.className = 'director-manager-income-list dk-card dk-tb'; list.prepend(make('dk-tr dk-th mgr', '<span>Менежер</span><span>Салбар</span><span>Сурагч</span><span>Энэ сарын орлого</span><span></span><span>Нийт</span>'));
    rows.forEach(r => {
      const face = $('[data-staff-face]', r), [now, all] = [$('.director-manager-amount strong', r).textContent, $('.director-manager-amount span', r).textContent.replace('Нийт ', '')], name = $('div>strong', r).textContent, about = $('div>span', r).textContent.split(' · ');
      const who = make('dk-whom', '', 'span'); who.append(face, make('', esc(name), 'b')); r.dataset.find = name.toLowerCase(); r.classList.add('dk-tr', 'mgr'); r.title = about[0];
      r.replaceChildren(who, make('', esc(about[1]), 'span'), make('', String(num(about[2])), 'span'), make('dk-pb', `<i style="width:${num(now) / top * 100}%"></i>`, 'span'), make('', esc(now), 'b'), make('dk-mu', esc(all), 'span'));
    }); find(el);
  });
  const find = el => { const q = $('.dk-mgr input', el).value.trim().toLowerCase(); $$('.director-manager-income-row', el).forEach(r => { r.hidden = !!q && !r.dataset.find.includes(q); }); };

  /* ───────── Манай баг */
  page('#hub-team', el => {
    const head = $('.role-team-heading', el), dir = $('.role-member-directory', el); if (!head || !dir) return; el.classList.add('dk');
    let bar = $(':scope>.dk-head', el);
    if (!bar) {
      bar = make('dk-top dk-head'); const find = $('.role-directory-search', el), rules = $('.star-rules-open', head); find.className = 'role-directory-search dk-find'; find.insertAdjacentHTML('afterbegin', ic('magnifying-glass', 20));
      bar.append($('h1', head), find); if (rules) { rules.className = 'star-rules-open dk-sc'; icon(rules, 'star', 20); bar.append(rules); } el.prepend(bar); $('input', find).placeholder = 'Хайх';
    }
    const back = $('.director-back', el), branches = $$('.director-branch-card', dir);
    if (branches.length) {
      if (!$('.dk-branches', bar)) {
        const seg = make('dk-seg dk-branches'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Салбар');
        branches.map(b => $('strong', b).textContent).forEach((n, i) => { const b = make('', i ? esc(n) : 'Бүгд', 'button'); b.type = 'button'; b.dataset.name = n; b.onclick = () => { back.click(); $$('.director-branch-card', dir).find(c => $('strong', c).textContent === n)?.click(); }; seg.append(b); }); bar.append(seg);
      }
      /* the page opens on everybody instead of a list of branches */
      if (!$('input', bar).value) branches[0].click();
    }
    const at = $('p', head)?.textContent.split(' · ')[0]; $$('.dk-branches button', bar).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.name === at))); $('input', bar).placeholder = 'Хайх';
    $$('.role-member-card:not(.dk-in)', dir).forEach(c => {
      if (c.matches('.director-branch-card')) return; c.classList.add('dk-in'); const wrap = make('dk-mate'), id = $('[data-staff-face]', c)?.dataset.staffFace, copy = $('.role-member-copy', c), small = $('small', copy);
      if (small) { const role = $('span', copy); if (/^Менежер$/.test(role.textContent) && level === 4) role.remove(); else if (level < 4) small.remove(); }
      $('.director-branch-arrow,.role-member-more', c)?.remove(); c.before(wrap); wrap.append(c);
      if (id && window.RISE_CHAT_WITH) { const b = make('dk-say', ic('chat-circle', 22), 'button'); b.type = 'button'; b.setAttribute('aria-label', $('strong', copy).textContent + ' руу зурвас бичих'); b.title = 'Зурвас бичих'; b.onclick = () => window.RISE_CHAT_WITH(id, b); wrap.append(b); }
    });
  });

  /* ───────── Удирдлага */
  page('#hub-role-admin', el => {
    const acts = $('.leadership-actions', el); if (!acts || acts.dataset.dk) return; acts.dataset.dk = 1; el.classList.add('dk');
    const bar = make('dk-top dk-head', '<h1>Удирдлага</h1>'), NAME = { leave: 'Чөлөөний хүсэлт', meeting: 'Хурал зарлах', pricing: 'Хямдрал', accounts: 'Ажилтны данс' };
    acts.className = 'leadership-actions dk-seg'; $$('button', acts).forEach(b => { b.className = 'leadership-action'; b.textContent = NAME[b.dataset.feature] || $('strong', b)?.textContent || b.textContent; });
    $('.leadership-heading', el)?.remove(); bar.append(acts); el.prepend(bar);
    if (!$('[aria-pressed=true]', acts)) $('[data-feature=leave]', acts)?.click();
  });

  /* ───────── Данс, and the figures page (work.html) */
  let accFind = '', accBranch = '';
  page('.desk-work #view:has(#acc-body)', el => {
    el.classList.add('dk'); const head = $('.page-head', el), table = $('.t-accounts', el);
    if (head && !head.dataset.dk) {
      head.dataset.dk = 1; $('.back-link', el)?.remove(); const add = $('#new-acc', head), bar = make('dk-top dk-head page-head', `<h1>Данс</h1><label class="dk-find">${ic('magnifying-glass', 20)}<input type="search" placeholder="Хайх" aria-label="Ажилтан хайх"></label>`); bar.dataset.dk = 1;
      const st = make('dk-sc', ic('chart-line-up', 20) + 'Статистик', 'a'); st.href = '#/stats'; add.className = 'dk-main'; add.innerHTML = ic('plus', 20) + 'Данс нээх'; bar.append(st, add); head.replaceWith(bar);
      const i = $('input', bar); i.value = accFind; i.oninput = () => { accFind = i.value; sift(el); };
    }
    if (!table || table.dataset.dk) return; table.dataset.dk = 1;
    const rows = $$('tbody tr', table), body = $('#acc-body', el), closed = $('#acc-closed', el), box = make('dk-card dk-tb', '<div class="dk-tr dk-th acc"><span>Нэр</span><span>Нэвтрэх нэр</span><span>Албан тушаал</span><span>Салбар</span><span>Төлөв</span><span>2 алхам</span><span>Сүүлд орсон</span></div>'), names = new Set();
    rows.forEach(r => {
      const t = [...r.children], who = $('.who', r), branch = $('.small', t[1])?.textContent.trim() || '', chip = c => { const x = $('.chip', c); if (!x) return '<span class="dk-mu">–</span>'; const s = x.textContent.replace(/^2 алхам /, '').trim(); return `<span class="dk-st ${x.classList.contains('ok') ? 's-enrolled' : x.classList.contains('bad') ? 's-no' : 's-contacted'}">${esc(s)}</span>`; };
      const b = make('dk-tr acc', '', 'button'), w = make('dk-whom', '', 'span'), login = $('small', who).lastChild.textContent, name = $('strong', who).textContent; b.type = 'button'; b.dataset.find = `${name} ${login}`.toLowerCase(); b.dataset.branch = branch; if (branch !== 'Бүх салбар') names.add(branch);
      const face = $('.av', who); face.className = 'demo-manager-avatar'; w.append(face, make('', esc(name), 'b')); b.append(w, make('', esc(login), 'span'), make('', esc(t[1].firstChild.textContent), 'span'), make('', esc(branch === 'Бүх салбар' ? 'Бүгд' : branch), 'span'), ...[2, 3].map(i => make('', chip(t[i]), 'span')), make('dk-mu', esc(t[4].textContent.trim()), 'span')); b.onclick = () => r.click(); box.append(b);
    });
    if (closed) { closed.className = 'dk-pc dk-soft'; const p = make('dk-foot'); p.append(closed); box.append(p); }
    [...body.children].forEach(c => { c.className = 'dk-old'; c.hidden = true; }); body.append(box);
    const bar = $('.dk-head', el); $('.dk-pick', bar)?.remove(); const s = make('dk-pick', '<option value="">Бүх салбар</option>' + [...names].sort().map(n => `<option${n === accBranch ? ' selected' : ''}>${esc(n)}</option>`).join(''), 'select'); s.setAttribute('aria-label', 'Салбар'); s.onchange = () => { accBranch = s.value; sift(el); }; $('.dk-find', bar).after(s); sift(el); window.RISE_FACES?.(box);
  });
  const sift = el => $$('button.dk-tr.acc', el).forEach(r => { r.hidden = !r.dataset.find.includes(accFind.trim().toLowerCase()) || !!accBranch && r.dataset.branch !== accBranch; });
  page('.desk-work #view:has(#stats-body)', el => {
    el.classList.add('dk'); const head = $('.page-head', el); if (!head || head.dataset.dk) return; head.dataset.dk = 1; const back = make('dk-back', ic('arrow-left', 22), 'a'); back.href = '#/accounts'; back.setAttribute('aria-label', 'Данс руу буцах');
    const bar = $('.toolbar', el), h = $('h1', head); head.className = 'dk-top dk-head page-head'; const [per, br] = $$('.seg', bar); per.className = 'dk-seg'; head.replaceChildren(back, h, ...(br ? [pickOf($$('button', br), 'Салбар')] : []), per); if (br) { br.hidden = true; head.append(br); } bar.remove();
  });

  /* ───────── run */
  const run = () => { if (!on()) return; for (const [sel, fn] of pages) { const el = $(sel); if (el && el.getClientRects().length) try { fn(el); } catch (e) { console.error('desk page', sel, e); } } look?.takeRecords(); };
  let look = null;
  document.addEventListener('DOMContentLoaded', () => {
    const host = $('.browser-stage') || $('.teacher-main') || on() && $('.desk-work #view'); if (!host) return;
    look = new MutationObserver(run); look.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); run();
    /* every window gets the same form look; the chat's own windows and the question window have theirs */
    const plain = d => d.matches('dialog') && !d.matches('.dk-ask,.side-chat-dialog,.chat-manage-dialog,.dk-form') && d.classList.add('dk-form');
    $$('dialog').forEach(plain); new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && plain(n)))).observe(document.body, { childList: true });
    let was = on();
    addEventListener('rise-desk-change', () => { if (was === on()) return; was = on(); $('.figma-menu [aria-selected=true],.teacher-nav [aria-current=page]')?.click(); });
  });
  window.DK_PAGE = page;
})();
