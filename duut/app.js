// Trial of the director's voice assistant. Speech: recognised on the device itself (hear.js), so it also works in Safari. Understanding: plain.js picks an
// action from a short list. Every figure, recipient list and confirmation text is made here from the data, never by the listener,
// and nothing reaches a person before the director says yes.
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n >= 1e6 ? (Math.round(n / 1e5) / 10).toLocaleString('en-US') + ' сая₮' : Math.round(n).toLocaleString('en-US') + '₮';
const face = p => `<img src="${p.pic}" alt="">`;
const turns = [], inbox = [];
let pending = null, busy = false, shown = 's1';

// Only known people, dates and kinds pass; anything else is dropped here.
function readPlan(raw) {
  if (!raw || typeof raw !== 'object') throw { code: 'bad_answer' };
  const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  const ids = (v, from) => [...new Set(Array.isArray(v) ? v : [])].filter(id => from.some(p => p.id === id));
  const pick = (v, list, other) => list.includes(v) ? v : other;
  const actions = [];
  for (const a of Array.isArray(raw.actions) ? raw.actions.slice(0, 6) : []) {
    if (a?.type === 'task') {
      const to = ids(a.to, STAFF), title = str(a.title, 200);
      const day = /^\d{4}-\d\d-\d\d$/.test(a.due_date) && a.due_date >= today() ? a.due_date : null;
      if (to.length && title) actions.push({ type: 'task', to, title, details: str(a.details, 1000), day, time: day && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.due_time) ? a.due_time : null });
    } else if (a?.type === 'call_lists') {
      const to = ids(a.to, MANAGERS); if (to.length) actions.push({ type: 'calls', to });
    } else if (a?.type === 'announce') {
      const to = ids(a.to, STAFF), text = str(a.text, 1000); if (to.length && text) actions.push({ type: 'announce', to, text });
    } else if (a?.type === 'report') {
      actions.push({ type: 'report', kind: pick(a.kind, ['income', 'targets', 'attendance', 'calls', 'tasks'], 'income'), period: pick(a.period, ['today', 'yesterday', 'week', 'last_week', 'month'], 'week'),
        branch: pick(a.branch, [1, 2], null), person: person(a.person) ? a.person : null, group: pick(a.group, ['branch', 'person'], 'person'), problems: a.only_problems === true });
    }
  }
  const plan = { heard: str(raw.heard, 600), raw: Array.isArray(raw.actions) ? raw.actions : [], actions, reply: str(raw.reply, 400), choices: (Array.isArray(raw.choices) ? raw.choices : []).map(c => str(c, 60)).filter(Boolean).slice(0, 6), near: raw.near === true, miss: raw.miss === true };
  if (!actions.length && !plan.reply) plan.reply = 'Ойлгосонгүй. Өөрөөр хэлээд үзнэ үү.';
  return plan;
}

// ───────── reports, worked out from the data
const PERIOD = { today: 'Өнөөдөр', yesterday: 'Өчигдөр', week: 'Энэ долоо хоног', last_week: 'Өнгөрсөн долоо хоног', month: 'Энэ сар' };
function daysOf(period) {
  const t = today(), monday = shift(t, -weekday(t));
  const [from, to] = { today: [t, t], yesterday: [shift(t, -1), shift(t, -1)], week: [monday, t], last_week: [shift(monday, -7), shift(monday, -1)], month: [t.slice(0, 8) + '01', t] }[period];
  const days = []; for (let d = from; d <= to; d = shift(d, 1)) days.push(d); return days;
}
const goal = (p, period) => period === 'month' ? p.target * 4 : /week/.test(period) ? p.target : p.target / 5;
function report(a) {
  const people = MANAGERS.filter(p => (!a.branch || p.branch === a.branch) && (!a.person || p.id === a.person)), days = daysOf(a.period);
  const where = a.person ? person(a.person)?.name : a.branch ? 'Салбар ' + a.branch : '';
  const title = [PERIOD[a.period], where].filter(Boolean).join(' · ');
  const list = rows => rows.length ? `<div class="card"><div class="rows">${rows.join('')}</div></div>` : '';
  const row = (p, small, end) => `<div class="p">${face(p)}<span>${esc(p.name)}<small>${esc(small)}</small></span>${end}</div>`;
  const pill = (text, colour) => `<em class="pill" style="font-style:normal;--d:var(--${colour})">${esc(text)}</em>`;
  const sum = (head, figs, bars = []) => `<section class="sum"><b>${esc(head)}</b><div class="figs">${figs.map(f => `<div><small>${esc(f[0])}</small><strong>${esc(f[1])}</strong></div>`).join('')}</div>${bars.length ? `<div class="bars">${bars.map(b => `<div><span>${esc(b[0])}</span><b>${esc(b[1])}</b><i style="--w:${Math.round(Math.max(0, Math.min(1, b[2])) * 100)}%"></i></div>`).join('')}</div>` : ''}</section>`;

  if (a.kind === 'income') {
    const got = people.map(p => [p, days.reduce((s, d) => s + income(p, d), 0)]), total = got.reduce((s, x) => s + x[1], 0);
    const parts = a.group === 'branch' && !a.person ? [1, 2].filter(b => !a.branch || b === a.branch).map(b => ['Салбар ' + b, got.filter(x => x[0].branch === b).reduce((s, x) => s + x[1], 0)]) : got.map(x => [x[0].name, x[1]]).sort((x, y) => y[1] - x[1]);
    const top = Math.max(1, ...parts.map(x => x[1]));
    return { say: `${title}: нийт орлого ${money(total)}.${parts.length > 1 ? ' ' + parts.slice(0, 3).map(x => `${x[0]} ${money(x[1])}`).join(', ') + '.' : ''}`, html: sum(title, [['Орлого', money(total)]], parts.length > 1 ? parts.map(x => [x[0], money(x[1]), x[1] / top]) : []) };
  }
  if (a.kind === 'targets') {
    let rows = people.map(p => { const got = days.reduce((s, d) => s + income(p, d), 0), aim = goal(p, a.period); return { p, got, aim, part: got / aim }; }).sort((x, y) => y.part - x.part);
    const got = rows.reduce((s, r) => s + r.got, 0), aim = rows.reduce((s, r) => s + r.aim, 0), below = rows.filter(r => r.part < 1);
    if (a.problems) rows = below;
    return { say: below.length ? `${title}: ${rows.length === 1 && a.person ? rows[0].p.name + ' зорилгынхоо ' + Math.round(rows[0].part * 100) + ' хувьд явна.' : `${people.length} менежерээс ${below.length} нь зорилгодоо хүрээгүй байна.`}` : `${title}: бүгд зорилгодоо хүрсэн.`,
      html: sum(title, [['Гүйцэтгэл', Math.round(got / aim * 100) + '%'], ['Орлого', money(got)], ['Зорилго', money(aim)]], rows.map(r => [r.p.name, `${Math.round(r.part * 100)}% · ${r.part < 1 ? money(r.aim - r.got) + ' дутуу' : 'хүрсэн'}`, r.part])) };
  }
  if (a.kind === 'attendance') {
    const d = a.period === 'yesterday' ? shift(today(), -1) : today(), all = people.map(p => ({ p, ...attendance(p, d) })), count = s => all.filter(x => x.state === s).length;
    const head = [d === today() ? PERIOD.today : PERIOD.yesterday, where].filter(Boolean).join(' · '), away = all.filter(x => x.state === 'absent');
    const mark = { in: ['Ирсэн', 'ok'], late: ['Хоцорсон', 'warn'], absent: ['Ирээгүй', 'bad'], leave: ['Чөлөөтэй', 'mute'] };
    return { say: `${head}: ${away.length ? away.map(x => x.p.name).join(', ') + ' ирээгүй' : 'бүгд ирсэн'}${count('late') ? `, ${all.filter(x => x.state === 'late').map(x => x.p.name).join(', ')} хоцорсон` : ''}${count('leave') ? `, ${count('leave')} хүн чөлөөтэй` : ''}.`,
      html: sum(head, [['Ирсэн', count('in') + count('late')], ['Хоцорсон', count('late')], ['Ирээгүй', count('absent')], ['Чөлөөтэй', count('leave')]]) + list(all.filter(x => !a.problems || x.state !== 'in').map(x => row(x.p, x.state === 'absent' || x.state === 'leave' ? 'Салбар ' + x.p.branch : x.text, pill(...mark[x.state])))) };
  }
  if (a.kind === 'calls') {
    const n = people.reduce((s, p) => s + LEADS[p.id].length, 0), late = people.reduce((s, p) => s + LEADS[p.id].filter(l => l.late).length, 0);
    return { say: `Өнөөдөр нийт ${n} хүнд залгана${late ? `, ${late} нь хугацаа хэтэрсэн` : ''}.`, html: sum(['Өнөөдөр залгах', where].filter(Boolean).join(' · '), [['Нийт', n], ['Хугацаа хэтэрсэн', late]]) + list(people.map(p => row(p, 'Салбар ' + p.branch, `<b>${LEADS[p.id].length} хүн</b>`))) };
  }
  const sent = inbox.filter(x => x.type === 'task' && (!a.person || x.to === a.person)), done = sent.filter(x => x.done).length;
  return { say: sent.length ? `${sent.length} даалгавраас ${done} нь хийгдсэн.` : 'Одоогоор даалгавар явуулаагүй байна.', html: sent.length ? list(sent.map(x => row(person(x.to), x.title, pill(x.done ? 'Хийсэн' : 'Хийгээгүй', x.done ? 'ok' : 'warn')))) : '' };
}

// ───────── the card the director approves
const nameList = ids => ids.length === STAFF.length ? 'бүх ажилтан' : ids.length === MANAGERS.length && !ids.includes('dev') ? 'бүх менежер' : ids.map(id => person(id).name).join(', ');
const due = a => a.day ? dayText(a.day) + (a.time ? ', ' + a.time : '') : '';
const leadsHtml = id => `<ul class="leads">${LEADS[id].map(l => `<li><span>${esc(l.name)}</span><span>${esc(l.phone)}</span><small>${esc(l.course)}</small><small class="${l.late ? 'late' : ''}">${esc(l.why)}</small></li>`).join('')}</ul>`;
const peopleHtml = ids => ids.length > 3 ? `<span>${esc(nameList(ids))} · ${ids.length} хүн</span>` : `<div class="tos">${ids.map(id => `<div class="p">${face(person(id))}<span>${esc(person(id).name)}</span></div>`).join('')}</div>`;
function askText(acts) {
  if (acts.length > 1) return `${acts.length} зүйл явуулна. Ингэж явуулах уу?`;
  const a = acts[0];
  if (a.type === 'calls') return a.to.length > 1 ? `${a.to.length} менежерт өнөөдөр залгах жагсаалтыг нь явуулах уу?` : `${person(a.to[0]).name}: өнөөдөр залгах ${LEADS[a.to[0]].length} хүний жагсаалтыг явуулах уу?`;
  return a.type === 'task' ? `${nameList(a.to)}: «${a.title}». Ингэж явуулах уу?` : `Хүлээн авах: ${nameList(a.to)}. Энэ зарыг явуулах уу?`;
}
const actionHtml = a => a.type === 'calls'
  ? `<div class="what"><small>Менежер бүрт зөвхөн өөрийнх нь хүмүүс очно.</small>${a.to.map(id => `<details><summary><span class="p">${face(person(id))}<span>${esc(person(id).name)}</span><b>${LEADS[id].length} хүн</b></span></summary>${leadsHtml(id)}</details>`).join('')}</div>`
  : a.type === 'task'
    ? `<div class="what"><small>Даалгавар${due(a) ? ' · ' + esc(due(a)) : ''}</small><strong>${esc(a.title)}</strong>${a.details ? `<p>${esc(a.details)}</p>` : ''}${peopleHtml(a.to)}</div>`
    : `<div class="what"><small>Зар</small><strong>${esc(a.text)}</strong>${peopleHtml(a.to)}</div>`;

// ───────── conversation
function draw(t) {
  if (!t.el) { t.el = [document.createElement('div'), document.createElement('div')]; t.el[0].className = 'me'; t.el[1].className = 'bot'; $('log').append(...t.el); }
  const words = t.plan?.heard || t.text;
  if (t.fixing) {
    if (!t.el[0].querySelector('textarea')) t.el[0].innerHTML = `<div class="fix"><textarea rows="1" maxlength="600" aria-label="Зассан үг">${esc(words)}</textarea><div class="acts"><button class="btn" data-unfix>Болих</button><button class="btn main" data-again>Дахин хайх</button></div></div>`;
  } else t.el[0].innerHTML = `<p>${esc(words)}</p>${t.state === 'sent' || !t.plan ? '' : `<button class="link" data-fix>${t.spoken ? 'Буруу сонссон бол засах' : 'Засах'}</button>`}`;
  const [, bot] = t.el; bot.hidden = !!t.fixing; // the old answer is out of the way while its words are being changed
  if (t.error) { bot.innerHTML = `<p class="say">${esc(t.error)}</p>`; return; }
  if (!t.plan) { bot.innerHTML = `<p class="wait">${t.fixed ? 'Дахин хайж байна…' : 'Бодож байна…'}</p>`; return; }
  const send = t.plan.actions.filter(a => a.type !== 'report');
  let html = t.plan.reply && !(send.length && t.state) ? `<p class="say">${esc(t.plan.reply)}</p>` : '';
  for (const r of t.reports) html += `<p class="say">${esc(r.say)}</p>${r.html}`;
  if (send.length) html += `<div class="card"><h3>${t.state === 'waiting' ? esc(askText(send)) : t.state === 'sent' ? 'Явууллаа' : 'Явуулаагүй'}</h3>${send.map(actionHtml).join('')}${
    t.state === 'waiting' ? '<div class="acts"><button class="btn" data-no>Болих</button><button class="btn main" data-yes>Тийм, явуул</button></div>'
      : t.state === 'sent' ? `<p class="done">${esc(t.at)}-д очсон</p>` : '<p class="done no">Болигдсон</p>'}</div>`;
  if (t.plan.choices.length && !send.length && t === turns.at(-1)) html += `<div class="chips">${t.plan.choices.map(c => `<button class="btn" data-choice="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
  bot.innerHTML = html;
}
const bottom = t => (t?.el?.[0] ?? $('log').lastElementChild)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });

const YES = ['тийм', 'тиймээ', 'за', 'явуул', 'явуулаарай', 'илгээ', 'илгээгээрэй', 'зөв', 'болно', 'тэг', 'тэгээрэй', 'ок', 'окей', 'зүгээр'], NO = ['үгүй', 'болих', 'боль', 'болъё', 'болиоч', 'битгий', 'цуцал', 'цуцлаарай', 'хэрэггүй'];
// One wrong letter is allowed in a longer word, as long as it then fits only one of the two answers.
const near = (x, y) => { if (x === y) return true; if (Math.min(x.length, y.length) < 4 || Math.abs(x.length - y.length) > 1) return false; let i = 0; while (i < x.length && x[i] === y[i]) i++; const a = x.slice(i), b = y.slice(i); return a.slice(1) === b.slice(1) || a.slice(1) === b || a === b.slice(1); };
const side = x => YES.includes(x) ? 'yes' : NO.includes(x) ? 'no' : [YES, NO].map(l => l.some(y => near(x, y))).join() === 'true,false' ? 'yes' : [YES, NO].map(l => l.some(y => near(x, y))).join() === 'false,true' ? 'no' : '';
const answerOf = s => { const w = words(s).filter(x => x !== 'нь').map(side); return !w.length || w.includes('') ? null : w.includes('no') ? 'no' : 'yes'; };


// A report or a list that was asked for by voice is written out as it was understood, not with the letters that were heard wrong.
function inWords([a, more]) {
  if (!a || more) return '';
  if (a.type === 'calls') return `Өнөөдөр залгах хүмүүсийг нь явуул: ${[1, 2].map(b => MANAGERS.filter(p => p.branch === b).map(p => p.id).join() === a.to.join() ? 'салбар ' + b : '').join('') || nameList(a.to)}`;
  if (a.type !== 'report') return '';
  const time = { today: 'Өнөөдрийн', yesterday: 'Өчигдрийн', week: 'Энэ долоо хоногийн', last_week: 'Өнгөрсөн долоо хоногийн', month: 'Энэ сарын' }[a.period], who = a.person ? ', ' + person(a.person).name : a.branch ? `, салбар ${a.branch}` : '';
  return { income: `${time} орлого${a.group === 'branch' ? ' салбараар' : ''}`, targets: a.problems ? `${time} зорилгодоо хүрээгүй хүмүүс` : `${time} зорилгын биелэлт`, attendance: a.problems ? `${a.period === 'yesterday' ? 'Өчигдөр' : 'Өнөөдөр'} ирээгүй, хоцорсон хүмүүс` : `${time} ирц`, calls: 'Өнөөдөр хэдэн хүнд залгах вэ', tasks: 'Явуулсан даалгаврууд' }[a.kind] + who;
}
// Works out the answer to one turn. A corrected turn gets a new answer in the place of the old one.
async function answer(t) {
  busy = true; t.plan = t.error = t.state = null; t.reports = []; draw(t); bottom(t); sendState();
  if (t.fixed) await new Promise(r => setTimeout(r, 700)); // long enough to see that the answer is a new one
  try {
    t.plan = readPlan(plainPlan(t.text, t.spoken));
    if (t.spoken && !t.plan.heard) t.plan.heard = inWords(t.plan.actions);
    if (pending && !t.plan.actions.length && words(t.text).length < 4) Object.assign(t.plan, { reply: 'Дээрхийг явуулах уу?', choices: ['Тийм, явуул', 'Болих'] });
    t.reports = t.plan.actions.filter(a => a.type === 'report').map(report);
    if (t.plan.actions.some(a => a.type !== 'report')) { if (pending) { pending.state = 'cancelled'; draw(pending); } t.state = 'waiting'; pending = t; }
  } catch (e) {
    t.error = 'Болсонгүй. Дахин оролдоно уу.';
  }
  busy = false; draw(t); bottom(t); sendState();
}
function order(text, spoken = false) {
  text = text.trim(); if (!text || busy) return;
  forget();
  const reply = pending && answerOf(text);
  if (reply) return finish(reply === 'yes');
  if (!turns.length) $('log').replaceChildren();
  const t = { id: Date.now().toString(36), text, spoken, reports: [] }, before = turns.at(-1);
  turns.push(t); if (before) draw(before); return answer(t);
}
// The person changed the words of a turn: the same turn is worked out again from the new words, exactly as typed.
function correct(t) {
  const text = t.el[0].querySelector('textarea').value.trim(); if (!text || busy) return;
  forget(); t.fixing = false; if (pending === t) pending = null;
  Object.assign(t, { text, spoken: false, fixed: true }); return answer(t);
}
// Speech that was not understood is not written out and not answered: only a short request to say it again, gone at the next try.
let again = null;
const forget = () => { again?.remove(); again = null; };
function sayAgain(text, choices = []) {
  forget(); again = document.createElement('div'); again.className = 'bot';
  again.innerHTML = `<p class="say">${esc(text)}</p>${choices.length ? `<div class="chips">${choices.map(c => `<button class="btn" data-choice="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}`;
  $('log').append(again); again.scrollIntoView({ block: 'nearest' });
}
const CLEAR = -.35; // how sure the recogniser is; real speech measured above it, noise mostly below
function heardWords({ text, sure, talk }) {
  const plan = plainPlan(text), known = pending && answerOf(text) ? sure >= CLEAR : !plan.miss && (plan.near || sure >= CLEAR);
  if (known) return order(text, true);
  if (talk < .3 && !pending || sure < -.7 && talk < 1) return; // a sound that is hardly speech: nothing is said about it
  if (pending && !(plan.miss && plan.choices.length)) return sayAgain('Ойлгосонгүй. «Тийм» эсвэл «Болих» гэж хэлээрэй.');
  sayAgain(plan.miss && plan.choices.length ? plan.reply : 'Ойлгосонгүй. Дахиад нэг хэлээрэй.', plan.miss ? plan.choices : []);
}
function finish(yes) {
  const t = pending; if (!t) return; pending = null;
  t.state = yes ? 'sent' : 'cancelled'; t.at = clock();
  if (yes) {
    for (const a of t.plan.actions) for (const to of a.type === 'report' ? [] : a.to) inbox.unshift({ id: Math.random().toString(36).slice(2), type: a.type, to, title: a.title, details: a.details, due: a.type === 'task' ? due(a) : '', text: a.text, words: t.plan.heard || t.text, at: t.at, fresh: true });
    shown = t.plan.actions.find(a => a.to)?.to[0] ?? shown; drawInbox();
  }
  draw(t); bottom(t);
}

$('log').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ex) return order(b.dataset.ex);
  if (b.hasAttribute('data-load')) return prepare();
  if (b.hasAttribute('data-names')) return openNames();
  if (b.hasAttribute('data-test')) return go('test');
  if (b.dataset.choice) return order(b.dataset.choice);
  const t = turns.find(x => x.el?.some(el => el.contains(b))); if (!t) return;
  if (b.hasAttribute('data-yes')) finish(true);
  else if (b.hasAttribute('data-no')) finish(false);
  else if (b.hasAttribute('data-again')) correct(t);
  else if (b.hasAttribute('data-unfix')) { t.fixing = false; draw(t); }
  else if (b.hasAttribute('data-fix') && !busy) { t.fixing = true; draw(t); const f = t.el[0].querySelector('textarea'); tall(f); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
});
$('log').addEventListener('input', e => { if (e.target.matches('.fix textarea')) tall(e.target); });
$('log').addEventListener('keydown', e => { if (e.target.matches('.fix textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); correct(turns.find(x => x.el?.[0].contains(e.target))); } });
const tall = f => { f.style.height = '44px'; f.style.height = Math.min(158, f.scrollHeight + 4) + 'px'; };

// ───────── what each person received
// The given name alone where only one person has it, so that it fits under the picture.
const calledName = p => STAFF.filter(q => given(q) === given(p)).length > 1 ? p.name : given(p);
function drawInbox() {
  const n = id => inbox.filter(x => x.to === id && x.fresh && id !== shown).length, all = inbox.filter(x => x.fresh).length;
  if (document.body.dataset.view === 'inbox' || matchMedia('(min-width:901px)').matches) inbox.forEach(x => { if (x.to === shown) x.fresh = false; });
  const badge = $('navInbox').querySelector('b'); badge.textContent = all; badge.hidden = !all || document.body.dataset.view === 'inbox';
  $('who').innerHTML = STAFF.map(p => `<button data-who="${p.id}" aria-pressed="${p.id === shown}">${face(p)}<span>${esc(calledName(p))}</span>${n(p.id) ? `<b>${n(p.id)}</b>` : ''}</button>`).join('');
  const mine = inbox.filter(x => x.to === shown);
  $('inbox').innerHTML = mine.length ? mine.map(x => `<article class="it"><header><span>${x.type === 'task' ? 'Шинэ даалгавар' : x.type === 'calls' ? 'Өнөөдөр залгах' : 'Зар'} · Ерөнхий захирал</span><time>${esc(x.at)}</time></header>${
    x.type === 'task' ? `<strong>${esc(x.title)}</strong>${x.details ? `<p>${esc(x.details)}</p>` : ''}${x.due ? `<span class="pill" style="--d:var(--acc);align-self:flex-start">${esc(x.due)}</span>` : ''}<div><span class="lab">Захирлын хэлсэн үг</span><blockquote>${esc(x.words)}</blockquote></div>${x.done ? '<p class="done">Хийсэн</p>' : `<button class="btn" data-done="${x.id}">Хийсэн</button>`}`
      : x.type === 'calls' ? `<strong>Таны ${LEADS[x.to].length} хүн</strong>${leadsHtml(x.to)}` : `<strong>${esc(x.text)}</strong>`}</article>`).join('')
    : `<p class="none">${esc(person(shown).name)} одоогоор юу ч аваагүй. Захирал «тийм» гэсний дараа энд гарна.</p>`;
}
$('who').addEventListener('click', e => { const b = e.target.closest('[data-who]'); if (b) { shown = b.dataset.who; drawInbox(); } });
$('inbox').addEventListener('click', e => { const x = inbox.find(i => i.id === e.target.dataset.done); if (x) { x.done = true; drawInbox(); } });

// ───────── listening
// The sound stays on the phone: it is recorded here and turned into text by hear.js. The first time the listener is downloaded.
const MB = 145;
let ear = null, earState = 'none', rec = null, waiting = null; // earState: none, loading, ready, failed
const canHear = !!(navigator.mediaDevices?.getUserMedia && window.Worker && window.WebAssembly && (window.AudioContext || window.webkitAudioContext));
const note = text => { $('note').textContent = text; $('note').hidden = !text; };
let loadPart = 0, loadDone = [], loadWhy = null; // loadWhy: {stage, why} of the last failure
const whyText = () => loadWhy?.stage === 'net' ? 'Интернетээ шалгаад дахин дарна уу.' : 'Бусад таб, апп-аа хаагаад дахин дарна уу.';
function drawLoad() {
  const b = $('ready'); if (!b) return;
  b.hidden = earState === 'ready' || !canHear;
  b.innerHTML = earState === 'loading' ? `<b>Бэлдэж байна</b><strong>${loadPart}%</strong><i style="--w:${loadPart}%"></i><small>Хуудсаа хаахгүй байгаарай.</small>`
    : `<b>${earState === 'failed' ? (loadWhy?.stage === 'net' ? 'Татаж чадсангүй' : 'Асаж чадсангүй') : 'Эхлээд нэг удаа бэлдэнэ'}</b><small>${earState === 'failed' ? `${whyText()}${loadPart > 20 ? '<br>Татсан хэсэг хадгалагдсан, дахин татахгүй.' : ''}<br>Алдаа: ${esc(loadWhy?.why || 'тодорхойгүй')}` : `${MB} MB татна, Wi-Fi дээр дараарай. Дараа нь шууд ажиллана.`}</small><button class="btn main" data-load>${earState === 'failed' ? 'Дахин оролдох' : 'Бэлдэх'}</button>`;
}
function prepare() {
  if (earState === 'ready') return Promise.resolve(true);
  return new Promise(done => {
    loadDone.push(done); if (earState === 'loading') return;
    const end = ok => { earState = ok ? 'ready' : 'failed'; drawLoad(); if (ok) { try { localStorage.setItem('voice-ready', '1'); } catch { /* asked again next time */ } } else { ear?.terminate(); ear = null; } loadDone.splice(0).forEach(f => f(ok)); };
    earState = 'loading'; loadPart = 0; loadWhy = null; drawLoad();
    try { ear = new Worker('duut/hear.js?v=3'); } catch (e) { loadWhy = { stage: 'start', why: String(e?.message || e) }; return end(false); }
    ear.onmessage = ({ data }) => {
      if (data.type === 'loading') { loadPart = data.part; drawLoad(); } else if (data.type === 'ready') end(true);
      else if (data.type === 'enough') rec?.finish();
      else if (earState === 'loading') { loadWhy = data; end(false); }
      else { waiting?.(data.type === 'heard' ? data : null); waiting = null; }
    };
    ear.onerror = e => { if (earState === 'loading') { loadWhy = { stage: 'start', why: 'worker ' + (e?.message || '') }; return end(false); } waiting?.(null); waiting = null; earState = 'none'; ear = null; };
    ear.postMessage({ type: 'load' });
  });
}
// The microphone stays open for a minute between orders. Opening it again takes a moment, and what was said in that moment was lost.
let mic = null;
function closeMic() { const m = mic; mic = null; if (!m) return; clearTimeout(m.timer); m.tap.onaudioprocess = null; m.tap.disconnect(); m.from.disconnect(); m.stream.getTracks().forEach(t => t.stop()); m.ctx.close(); }
const micWorks = () => mic && mic.ctx.state === 'running' && mic.stream.getAudioTracks().every(t => t.readyState === 'live' && !t.muted) && Date.now() - mic.last < 1500;
async function openMic() {
  if (micWorks()) return;
  closeMic();
  const ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); } catch (e) { ctx.close(); throw e; }
  const from = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(4096, 1, 1), m = mic = { ctx, stream, from, tap, last: 0, piece: null, before: null };
  await new Promise((ok, no) => {
    const late = setTimeout(() => { closeMic(); no(new Error('silent')); }, 5000);
    tap.onaudioprocess = e => {
      const x = new Float32Array(e.inputBuffer.getChannelData(0)); if (!m.last && !x.some(v => v)) return; // the first moments after opening are empty
      if (!m.last) { clearTimeout(late); ok(); }
      m.last = Date.now(); if (m.piece) m.piece(x); else m.before = x;
    };
    from.connect(tap); tap.connect(ctx.destination); ctx.resume();
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { rec?.finish(); closeMic(); } });
window.addEventListener('pagehide', closeMic);
// Records until the button is pressed again, or until the person has finished. The listener decides that: it knows speech from other sound.
async function record(onLevel, onReady) {
  await openMic(); clearTimeout(mic.timer); const m = mic;
  ear.postMessage({ type: 'start', rate: m.ctx.sampleRate });
  const send = x => { onLevel(Math.min(1, Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) * 9)); ear?.postMessage({ type: 'sound', x }, [x.buffer]); };
  await new Promise(done => {
    const stuck = setInterval(() => { if (Date.now() - m.last > 1500) rec?.finish(); }, 500), most = setTimeout(() => rec?.finish(), 25000);
    rec = { finish: () => { clearInterval(stuck); clearTimeout(most); m.piece = null; rec = null; done(); } };
    if (m.before) send(m.before); m.before = null; m.piece = send; onReady();
  });
  if (mic === m) m.timer = setTimeout(closeMic, 60000);
}
// The recogniser sometimes says a short phrase over and over: keep it once.
const once = s => { let t = s.replace(/\s+/g, ' ').trim(), was; do { was = t; t = t.replace(/(^| )(\S+(?: \S+){0,4}?)(?:[,.]? \2)+(?=[ ,.!?]|$)/gi, '$1$2'); } while (t !== was); return t; };
const HEAR = { NotAllowedError: 'Микрофоны зөвшөөрөл хэрэгтэй. «Allow» дарсны дараа хуудас дахин ачаалбал микрофоноо дахин нэг дарна уу.', NotFoundError: 'Микрофон олдсонгүй.' };
// Gives {text, sure, talk}, or null when nobody spoke. show(state, level) draws what is going on.
async function listen(show, noteTo = note) {
  if (rec) { rec.finish(); return null; }
  if (!canHear) { noteTo('Энэ хөтөч дээр микрофон ажиллахгүй байна. iPhone дээр Safari-аар нээнэ үү.'); return null; }
  noteTo('');
  if (earState !== 'ready') { prepare().then(ok => noteTo(ok ? 'Бэлэн боллоо. Микрофоноо дараад ярина уу.' : 'Дуу сонсогч бэлэн болсонгүй. ' + whyText())); noteTo('Бэлдэж байна. Бэлэн болохоор ярьж болно.'); return null; }
  try { await record(level => show('on', level), () => show('ready', 0)); } catch (e) { rec = null; closeMic(); noteTo(HEAR[e?.name] || 'Микрофон нээгдсэнгүй. Дахин дарна уу.'); return null; }
  show('work', 0);
  const got = await new Promise(done => { if (!ear) return done(null); waiting = done; ear.postMessage({ type: 'hear' }); });
  if (!got) { noteTo('Дуу сонсогч зогслоо. Микрофоноо дахин дарна уу.'); return null; }
  got.text = once(got.text); return got.text ? got : null;
}
let hearing = false;
$('mic').onclick = async () => {
  if (busy || hearing || testing >= 0) return;
  hearing = true;
  const open = on => { $('live').hidden = !on; $('form').hidden = on; };
  forget(); if (earState === 'ready') { $('state').textContent = 'Микрофон нээж байна'; $('partial').textContent = 'Түр хүлээгээрэй…'; $('stop').hidden = false; open(true); }
  const got = await listen((state, level) => {
    $('stop').style.setProperty('--v', level); if (state === 'on') return;
    if (state === 'ready') { $('state').textContent = 'Сонсож байна'; $('partial').textContent = 'Одоо ярина уу'; return; }
    $('state').textContent = 'Сонслоо'; $('partial').textContent = 'Бичиж байна, түр хүлээгээрэй…'; $('stop').hidden = true;
  });
  hearing = false; open(false); if (got) heardWords(got);
};
$('stop').onclick = () => rec?.finish();

// ───────── typing
const sendState = () => { $('send').disabled = busy || !$('text').value.trim(); $('mic').disabled = busy; };
const grow = () => { const t = $('text'); t.style.height = '44px'; t.style.height = Math.min(132, t.scrollHeight) + 'px'; sendState(); };
$('text').addEventListener('input', grow);
$('text').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); } });
$('form').addEventListener('submit', e => { e.preventDefault(); const v = $('text').value; if (!v.trim() || busy) return; $('text').value = ''; grow(); order(v); });

// ───────── listening test
const LINES = ['Менежерүүдэд өнөөдөр залгах хүмүүсийг нь илгээ', 'Хөгжүүлэгч Га-д хэл сайт дээр шинэ товч нэмээрэй', 'Энэ долоо хоногийн орлогыг салбараар нь хэл', 'Өнөөдөр хэн ажилдаа ирээгүй байна', 'Бүх ажилтанд маргааш арван цагт хуралтай гэж бич', 'Саруулд өнөөдөр таван хүнтэй холбогдоорой гэж явуул', 'Хэн зорилгодоо хүрээгүй байна', 'Хоёрдугаар салбарын менежерүүдэд төлбөрийн үлдэгдлээ шалгаарай гэж хэл', 'Өчигдөр хэдэн төгрөгийн орлого орсон бэ', 'Тийм явуул'];
const heard = [];
const NUM = { нэг: 1, хоёр: 2, гурав: 3, гурван: 3, дөрөв: 4, дөрвөн: 4, тав: 5, таван: 5, арав: 10, арван: 10 };
function match(said, got) { // share of the words that came out right
  const a = words(said).map(w => String(NUM[w] ?? w)), b = words(got).map(w => String(NUM[w] ?? w)); let prev = b.map((_, i) => i + 1); prev.unshift(0);
  a.forEach((x, i) => { const next = [i + 1]; b.forEach((y, j) => next.push(Math.min(next[j] + 1, prev[j + 1] + 1, prev[j] + (x === y ? 0 : 1)))); prev = next; });
  return Math.max(0, Math.round((1 - prev.at(-1) / a.length) * 100));
}
let testNote = '', testing = -1, testWork = false;
function drawTest() {
  const got = heard.filter(Boolean), avg = got.length ? Math.round(got.reduce((s, h) => s + h.score, 0) / got.length) : null;
  $('test').innerHTML = `<section class="sum"><b>Монгол яриаг хэр зөв сонсож байна</b><div class="figs"><div><small>Зөв сонссон үг</small><strong>${avg === null ? 'Шалгаагүй' : avg + '%'}</strong></div><div><small>Уншсан өгүүлбэр</small><strong>${got.length} / ${LINES.length}</strong></div></div></section>
    <p class="note" role="status" style="padding:0">${esc(testNote || 'Микрофон дараад өгүүлбэрийг ердийнхөөрөө уншина. Захирал өөрөө уншвал хамгийн үнэн дүн гарна.')}</p>${LINES.map((s, i) => `<div class="t"><div><p>${esc(s)}</p>${testing === i ? `<small>${testWork ? 'Бичвэр болгож байна…' : 'Сонсож байна…'}</small>` : heard[i] ? `<small>Сонссон нь: ${esc(heard[i].text)}</small>` : ''}</div>${heard[i] ? `<b>${heard[i].score}%</b>` : ''}<button class="round${testing === i ? ' on' : ''}" data-line="${i}" aria-label="${testing === i ? 'Дууслаа' : 'Унших'}">${$('mic').innerHTML}</button></div>`).join('')}`;
}
$('test').addEventListener('click', async e => {
  const b = e.target.closest('[data-line]'); if (!b) return;
  if (rec) return rec.finish();
  if (testing >= 0) return;
  const i = testing = +b.dataset.line; testNote = ''; testWork = false;
  const turn = listen(state => { if (state === 'work') { testWork = true; drawTest(); } }, text => { testNote = text; drawTest(); }); drawTest();
  const got = await turn; testing = -1;
  if (got) heard[i] = { text: got.text, score: match(LINES[i], got.text) }; else testNote ||= 'Яриа сонсогдсонгүй. Дахин уншина уу.';
  drawTest();
});

// ───────── names
function openNames() { $('fields').innerHTML = STAFF.map(p => `<label>${esc(p.role)}${p.branch ? ', салбар ' + p.branch : ''}<input id="n-${p.id}" value="${esc(p.name)}" maxlength="40" autocomplete="off"></label>`).join(''); $('names').returnValue = ''; $('names').showModal(); }
$('names').addEventListener('close', () => {
  if ($('names').returnValue !== 'ok') return;
  STAFF.forEach(p => { p.name = $('n-' + p.id).value.trim() || p.name; });
  try { localStorage.setItem('voice-names', JSON.stringify(Object.fromEntries(STAFF.map(p => [p.id, p.name])))); } catch { /* kept for this visit only */ }
  if (!turns.length) hello(); drawInbox();
});

// ───────── views and start
function go(view) {
  rec?.finish();
  document.body.dataset.view = view; document.querySelectorAll('nav [data-go]').forEach(b => b.setAttribute('aria-pressed', b.dataset.go === view));
  $('test').hidden = view !== 'test'; $('log').hidden = $('bar').hidden = view === 'test'; if (view === 'test') drawTest(); drawInbox();
}
document.querySelector('nav').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
function hello() {
  const one = given(person('s1')), ex = [
    ['Залгах жагсаалт', 'Менежерүүдэд өнөөдөр залгах хүмүүсийг нь илгээ'],
    ['Хөгжүүлэгчид хүсэлт', 'Хөгжүүлэгч Га-д хэл, нүүр хуудсан дээр өнөөдрийн орлогыг том харуулдаг болгоорой'],
    ['Даалгавар', `${one}, маргааш 11 цаг гэхэд 5 хүнтэй холбогдоорой гэж явуул`],
    ['Тайлан', 'Энэ сарын орлогыг салбараар нь хэл'],
    ['Хяналт', 'Өнөөдөр хэн ирээгүй, хэн хоцорсон бэ?'],
    ['Зар', 'Бүх ажилтанд маргааш 10 цагт хуралтай гэж бич']];
  $('log').innerHTML = `<div class="hello"><div id="ready"></div><h2>Юу хийлгэх вэ?</h2><p>Микрофоны товч дараад, «Одоо ярина уу» гарахаар ердийнхөөрөө хэлээрэй. Эсвэл доорхоос дарж үзээрэй.</p><div class="ex">${ex.map(([k, v]) => `<button data-ex="${esc(v)}"><small>${k}</small><span>${esc(v)}</span></button>`).join('')}</div><button class="link" data-names style="padding:0;margin-top:12px;min-height:44px">Жишээ нэрсийг солих</button><button class="link" data-test style="padding:0;margin:12px 0 0 20px;min-height:44px">Хэр зөв сонсохыг шалгах</button></div>`; drawLoad();
}
matchMedia('(min-width:901px)').addEventListener('change', e => { if (e.matches && document.body.dataset.view === 'inbox') go('talk'); });
hello(); drawInbox();
try { if (canHear && localStorage.getItem('voice-ready')) prepare(); } catch { /* the button does it */ }
