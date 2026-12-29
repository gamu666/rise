// The student's pages on a phone, in the apps' look (app-look.js): one violet card, calm lists, a floating bar.
// student.js keeps the data, the dialogs and every action; it calls these views at phone width and passes what they need (`S`).
// Buttons carry the same data-* names as the wide pages, so student.js handles the taps.
window.RISE_STUDENT_PHONE = S => {
  const A = window.RISE_APP, { esc, money, icon, tile, thumb, photo, row, card, hero } = A;
  const of = (n, total) => `${n}<small>/${total}</small>`, now = '<small class="app-acc">Одоо</small>';
  const top = document.createElement('header'), bar = document.createElement('nav');
  top.className = 'phone-top'; bar.className = 'phone-bar'; bar.setAttribute('aria-label', 'Сурагчийн цэс');
  document.body.prepend(top); document.body.append(bar); document.body.classList.add('has-phone-bar');

  const TABS = { home: 'house', courses: 'book-open', payments: 'wallet', certificates: 'certificate', profile: 'user' };
  const KIND = { theory: ['Онол', 'book-open'], practice: ['Дадлага', 'steering-wheel'], exam: ['Шалгалт', 'shield-check'] };
  const kindOf = s => KIND[s.kind] || ['Хичээл', 'calendar-dots'];
  const STEP = { theory: 'book-open', safety: 'shield-check', practice: 'steering-wheel', final: 'clipboard-text' };
  const days = n => n < 0 ? `${-n} хоног хэтэрсэн` : n === 0 ? 'Өнөөдөр төлнө' : `${n} хоног үлдсэн`;

  // Lessons already watched, and the first one that is not.
  const progress = c => { const own = S.lessons().filter(l => !c || l.courseId === c.id), seen = l => S.records()[l.id]?.complete === true; return { own, seen, done: own.filter(seen).length, next: own.find(l => !seen(l)) }; };
  const lessonChip = p => p.own.length ? [{ icon: 'play', label: !p.next ? 'Дахин үзэх' : p.done ? 'Үргэлжлүүлэх' : 'Эхлэх', attrs: `data-lesson="${esc((p.next || p.own[0]).id)}"` }] : [];
  const more = { name: 'Бусад', attrs: 'data-phone-more' };
  const dayText = d => !d ? '' : d.visits ? `${d.day} / ${d.total} оролт` : d.day < 1 ? S.dayLabel(d) : `${d.day}/${d.total} дахь өдөр`;
  const sessionRow = (s, withDay) => row({ lead: tile(kindOf(s)[1]), title: esc(s.title || S.courseName(s.courseId)), sub: esc([s.title === kindOf(s)[0] ? '' : kindOf(s)[0], s.location].filter(Boolean).join(' · ')), end: withDay ? `<b>${esc(s.time || '—')}</b><small>${esc(S.relative(s.day))}</small>` : esc(s.time || '—'), attrs: 'data-nav="schedule"' });
  const none = (title, text) => `<section class="app-card"><header><h2>${esc(title)}</h2></header><p class="app-quiet">${esc(text)}</p></section>`;
  const noGroup = () => none('Анги хуваарилаагүй байна', 'Менежер таныг ангид бүртгэхэд хичээл, хуваарь, төлбөр энд харагдана.');
  const courseRow = c => { const p = progress(c); return row({ lead: thumb(c.name), title: esc(c.name), sub: esc([c.group, dayText(S.courseDay(c))].filter(Boolean).join(' · ')), end: p.own.length ? `<b>${of(p.done, p.own.length)}</b><small>хичээл</small>` : '', attrs: `data-course="${esc(c.id)}"` }); };

  function home() {
    const courses = S.courses(); if (!courses.length) return noGroup();
    const c = courses[0], d = S.courseDay(c), f = S.finance(), p = progress(), today = S.today(), all = S.schedule(), here = all.filter(s => s.day === today), next = all.find(s => s.day > today);
    const att = S.attendance(), present = att.filter(a => a.present).length, need = courses.reduce((n, x) => n + (x.practice || 0), 0), done = courses.reduce((n, x) => n + S.practiceDone(x), 0), news = S.notices()[0], rows = [];
    if (S.graduated().length) rows.push(row({ lead: tile('certificate'), title: 'Төгсөлтийн шалгалтад тэнцлээ', sub: 'Сертификатаа захиалаарай', attrs: 'data-nav="certificates"', tint: 'in', end: icon('caret-right') }));
    if (f?.due > 0) { const soon = f.dueDate && S.daysUntil(f.dueDate) <= 7; rows.push(row({ lead: tile('wallet'), title: 'Төлбөрийн үлдэгдэл', sub: f.dueDate ? `<em class="${soon ? 'app-warn' : ''}">${esc(S.dueWhen(f.dueDate))}</em>` : `Нийт ${money(f.total)}`, end: money(f.due), attrs: 'data-nav="payments"', tint: 'now' })); }
    here.forEach(s => rows.push(sessionRow(s))); if (!here.length && next) rows.push(sessionRow(next, true));
    if (p.next) rows.push(row({ lead: thumb(S.courseName(p.next.courseId)), title: esc(p.next.title), sub: p.next.type === 'video' ? 'Видео хичээл' : 'Унших материал', end: of(p.done, p.own.length), attrs: `data-lesson="${esc(p.next.id)}"` }));
    if (need) rows.push(row({ lead: photo('safety'), title: 'Дадлагын цаг', sub: done ? 'Машин дээр ажилласан' : 'Дадлага эхлээгүй', end: of(done, need), attrs: 'data-nav="courses"' }));
    if (att.length) rows.push(row({ lead: tile('check-circle'), title: 'Ирц', sub: `${att.length} хичээлээс ${present}-д ирсэн`, end: `${Math.round(present / att.length * 100)}<small>%</small>`, attrs: 'data-nav="profile"' }));
    if (news) rows.push(row({ lead: tile('megaphone'), title: esc(news.text), sub: esc([news.by, 'ангийн зар'].filter(Boolean).join(' · ')), attrs: 'data-notices' }));
    if (!rows.length) rows.push('<p class="app-quiet">Өнөөдөр хийх зүйл алга.</p>');
    return hero({ value: d ? d.day < 1 ? S.shortDate(d.start).slice(5) : of(d.day, d.total) : String(p.done), left: esc(`${c.name} · ${c.group}`), right: !d ? 'Үзсэн хичээл' : d.visits ? 'Оролт' : d.day < 1 ? 'Эхлэх өдөр' : 'Сургалтын өдөр', chips: [...lessonChip(p), { icon: 'calendar-blank', label: 'Хуваарь', attrs: 'data-nav="schedule"' }, more] })
      + card('Өнөөдөр', rows) + (courses.length > 1 ? card('Миний сургалтууд', courses.map(courseRow)) : '');
  }

  function courses() {
    const all = S.courses(); if (!all.length) return noGroup();
    const c = S.course(); if (!c) return card('Миний сургалтууд', all.map(courseRow));
    const p = progress(c), filter = S.filter(), mixed = new Set(p.own.map(l => l.type)).size > 1 && p.own.length > 5, list = p.own.filter(l => !mixed || filter === 'all' || l.type === filter);
    const lesson = l => row({ lead: tile(l.type === 'video' ? 'play' : 'file-text'), title: esc(l.title), sub: `${esc(l.section || 'Ерөнхий')} · ${l.type === 'video' ? 'видео' : 'унших материал'}`, end: p.seen(l) ? `<span class="app-in">${icon('check')}</span>` : l === p.next ? now : '', attrs: `data-lesson="${esc(l.id)}"`, tint: l === p.next ? 'now' : '' });
    const steps = S.journey(c).map(s => row({ lead: tile(STEP[s.id]), title: esc(s.title), sub: esc(s.copy), end: s.done ? `<span class="app-in">${icon('check')}</span>` : s.id === 'practice' && s.total ? of(s.count, s.total) : s.now ? now : '' }));
    const cert = S.graduated().includes(c); steps.push(row({ lead: tile('certificate'), title: 'Сертификат', sub: cert ? 'Төгсөлтийн шалгалтад тэнцсэн' : 'Төгсөлтийн шалгалтад тэнцсэний дараа', end: cert ? icon('caret-right') : '', attrs: cert ? 'data-nav="certificates"' : '' }));
    return hero({ title: c.name, value: of(p.done, p.own.length), left: esc([c.group, dayText(S.courseDay(c))].filter(Boolean).join(' · ')), right: 'Хичээл үзсэн', chips: [...lessonChip(p), { icon: 'calendar-blank', label: 'Хуваарь', attrs: 'data-nav="schedule"' }] })
      + (mixed ? `<div class="student-segment" role="group" aria-label="Хичээлийн төрөл">${[['all', 'Бүгд'], ['video', 'Видео'], ['file', 'Материал']].map(([k, label]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${label}</button>`).join('')}</div>` : '')
      + (list.length ? card('Хичээлүүд', list.map(lesson)) : none('Хичээлүүд', 'Багшийн бэлэн болгосон хичээлүүд энд харагдана.')) + card('Сургалтын явц', steps);
  }

  // The coming lessons, a card for each day.
  function schedule() {
    const today = S.today(), coming = S.schedule().filter(s => s.day >= today), dates = [...new Set(coming.map(s => s.day))];
    if (!dates.length) return none('Хуваарь оруулаагүй байна', 'Багш хичээлийн өдөр, цагийг оруулахад энд харагдана.');
    const name = d => { const rel = S.relative(d); return /^(Өнөөдөр|Маргааш|Нөгөөдөр)$/.test(rel) ? `${rel}, ${S.monthDay(d)}` : S.longDate(d); };
    return dates.slice(0, 30).map(d => card(name(d), coming.filter(s => s.day === d).map(s => row({ lead: tile(kindOf(s)[1]), title: esc(s.title || S.courseName(s.courseId)), sub: esc([s.title === kindOf(s)[0] ? '' : kindOf(s)[0], s.location].filter(Boolean).join(' · ')), end: `<b>${esc(s.time || '—')}</b>${s.end ? `<small>${esc(s.end)} хүртэл</small>` : ''}` })))).join('');
  }

  function payments() {
    const f = S.finance(), rows = S.payments(), all = S.courses();
    if (!f) return none('Төлбөрийн мэдээлэл ирээгүй', 'Менежер таны бүртгэлийг баталгаажуулсны дараа төлбөр, үлдэгдэл энд харагдана.');
    const left = f.due > 0 ? hero({ title: 'Үлдэгдэл', value: money(f.due), left: f.dueDate ? esc(S.monthDay(f.dueDate)) + ' хүртэл' : `Нийт ${money(f.total)}`, right: f.dueDate ? days(S.daysUntil(f.dueDate)) : '', chips: [{ icon: 'bank', label: 'Хэрхэн төлөх вэ?', attrs: 'data-pay' }] }) : hero({ title: 'Бүрэн төлсөн', value: money(f.paid), left: 'Үлдэгдэлгүй', right: 'Нийт төлбөр' });
    return left + `<section class="app-card app-paid"><p><b>Төлсөн</b><b>${money(f.paid)}</b></p><div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${f.percent}" aria-label="Төлбөрийн явц"><i style="width:${f.percent}%"></i></div><p><span>Нийт ${money(f.total)}</span><span>${f.percent}%</span></p></section>`
      + (all.length > 1 ? card('Сургалт тус бүрээр', all.map(c => { const e = S.enrollment(c), due = Math.max(0, e.total - e.paid); return row({ lead: thumb(c.name), title: esc(c.name), sub: `Нийт ${money(e.total)}`, end: due ? `<b>${money(due)}</b><small>үлдсэн</small>` : '<small>Төлсөн</small>' }); })) : '')
      + (rows.length ? card('Төлөлтийн түүх', rows.map(r => row({ lead: tile('check-circle'), title: esc(r.method || 'Төлбөр'), sub: esc([S.shortDate(r.recordedAt || r.date), all.length > 1 ? r.course : ''].filter(Boolean).join(' · ')), end: money(r.amount) }))) : none('Төлөлтийн түүх', 'Баталгаажсан төлөлтийн огноо, дүн энд харагдана.'));
  }

  function profile() {
    const me = S.me(), att = S.attendance(), present = att.filter(a => a.present).length, c = S.courses()[0], leaves = S.leaves();
    const STATE = { pending: ['Хүлээгдэж байна', ''], approved: ['Зөвшөөрсөн', 'app-acc'], rejected: ['Татгалзсан', 'app-warn'] };
    return hero({ title: me.name, value: att.length ? `${Math.round(present / att.length * 100)}<small>%</small>` : '', left: esc([c && `${c.name} · ${c.group}`, me.branch].filter(Boolean).join(' · ')), right: att.length ? 'Ирц' : '' })
      + card('Миний мэдээлэл', [row({ lead: tile('identification-card'), title: esc(me.login), sub: 'Нэвтрэх нэр' }), ...(me.manager ? [row({ lead: tile('phone'), title: esc(me.manager.name), sub: esc(['Хариуцсан менежер', me.manager.phone].filter(Boolean).join(' · ')), end: me.manager.phone ? '<small class="app-acc">Залгах</small>' : '', attrs: me.manager.phone ? `data-call="${esc(String(me.manager.phone).replace(/[^\d+]/g, ''))}"` : '' })] : [])])
      + (c ? card('Чөлөөний хүсэлт', leaves.length ? leaves.map(r => { const [label, cls] = STATE[r.status] || STATE.pending; return row({ lead: tile('calendar-dots'), title: esc(S.dateRange(r.start, r.end)), sub: esc(r.note ? `Багш: ${r.note}` : r.reason), end: `<small class="${cls}">${label}</small>` }); }) : ['<p class="app-quiet">Хичээл таслахаар бол урьдчилан чөлөө хүсээрэй. Багш шийдвэрлэнэ.</p>'], '<button type="button" class="app-more" data-leave>Чөлөө хүсэх</button>') : '')
      + A.modes() + card('Бүртгэл', [row({ lead: tile('key'), title: 'Нууц үг солих', end: icon('caret-right'), attrs: 'data-password' }), row({ lead: tile('sign-out'), title: 'Системээс гарах', attrs: 'data-logout' })]);
  }

  function bars() {
    const view = S.view(), n = S.unread(), sub = view === 'schedule' || (view === 'courses' && S.course() && S.courses().length > 1), bell = `<span class="phone-group"><button type="button" data-notices aria-label="Мэдэгдэл${n ? ` (${n})` : ''}">${icon('bell')}${n ? `<i class="phone-count">${n}</i>` : ''}</button></span>`;
    const title = view === 'schedule' ? 'Хуваарь' : sub ? S.course().name : { courses: 'Сургалт', payments: 'Төлбөр', profile: 'Профайл', certificates: 'Сертификат' }[view];
    top.innerHTML = view === 'home' ? `<button type="button" class="phone-me" data-nav="profile" aria-label="Профайл">${icon('user')}</button><button type="button" class="phone-pill" data-nav="profile" data-state="">${esc(S.me().name)}</button>${bell}`
      : `${sub ? `<button type="button" class="phone-round" data-phone-back aria-label="Буцах">${icon('caret-left')}</button>` : ''}<h1>${esc(title)}</h1>${bell}`;
    bar.innerHTML = S.nav().map(([id, label]) => `<button type="button" data-nav="${id}"${id === view || (view === 'schedule' && id === 'home') ? ' aria-current="page"' : ''}><span class="phone-icon">${icon(TABS[id], id === view || (view === 'schedule' && id === 'home'))}</span><span>${esc(label)}</span></button>`).join('');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-phone-back')) S.navigate(S.view() === 'schedule' ? 'home' : 'courses');
    else if (b.dataset.call) location.href = 'tel:' + b.dataset.call;
    else if (b.hasAttribute('data-phone-more')) A.sheet('Бусад', [{ icon: 'megaphone', label: 'Ангийн зар', sub: 'Багшийн зар, чөлөөний шийдвэр', run: S.openNotices }, { icon: 'calendar-plus', label: 'Чөлөө хүсэх', sub: 'Багш шийдвэрлэнэ', run: S.openLeave }, { icon: 'bank', label: 'Төлбөр төлөх', sub: 'Менежерийн утас, үлдэгдэл', run: S.openPayment }]);
  });
  return { home, courses, schedule, payments, profile, bars };
};
