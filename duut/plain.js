// Understands an order without AI: compares the heard words with a short list by how alike they are spelled.
// Gives {heard, reply, choices, actions}; an AI on the server can take its place later with the same shape.
const plainPlan = (() => {
  const dist = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 0; i < a.length; i++) { const n = [i + 1]; for (let j = 0; j < b.length; j++) n.push(Math.min(n[j] + 1, p[j + 1] + 1, p[j] + (a[i] === b[j] ? 0 : 1))); p = n; } return p[b.length]; };
  // the start of the word is compared, so that endings do not matter
  const alike = (word, stem, most = .25) => Math.min(...[-1, 0, 1].map(k => dist(word.slice(0, stem.length + k), stem))) / stem.length <= most;
  const NUM = { нэг: 1, нэгэн: 1, хоёр: 2, гурав: 3, гурван: 3, дөрөв: 4, дөрвөн: 4, тав: 5, таван: 5, зургаа: 6, зургаан: 6, долоо: 7, долоон: 7, найм: 8, найман: 8, ес: 9, есөн: 9, арав: 10, арван: 10 };
  // The recogniser mixes up letters that sound alike, so whole phrases are compared by sound, without spaces.
  const SOUND = { ө: 'о', ү: 'у', ё: 'о', ю: 'у', я: 'а', э: 'и', е: 'и', й: 'и', ы: 'и', в: 'б', п: 'б', ф: 'б', т: 'д', ж: 'с', з: 'с', ц: 'с', ч: 'с', ш: 'с', щ: 'с', к: 'г', х: 'г', ъ: '', ь: '' };
  const sound = s => words(s).join('').replace(/./gu, c => SOUND[c] ?? c).replace(/(.)\1+/gu, '$1');
  const same = (a, b) => 1 - dist(a, b) / Math.max(a.length, b.length, 1);
  const ORDERS = [['Менежерүүдэд өнөөдөр залгах хүмүүсийг нь илгээ', 'Менежерүүдэд залгах хүмүүсийн мэдээллийг явуул'], ['Энэ сарын орлогыг салбараар нь хэл'], ['Өнөөдрийн орлого хэд вэ', 'Өнөөдрийн орлогыг хэл'], ['Энэ долоо хоногийн орлогыг хэл'], ['Өнөөдөр хэн ирээгүй, хэн хоцорсон бэ', 'Өнөөдөр хэн ажилдаа ирээгүй байна', 'Хэн ажилдаа ирээгүй байна', 'Хэн хоцорсон бэ'], ['Хэн зорилгодоо хүрээгүй байна'], ...MANAGERS.map(p => [`${given(p)}д залгах хүмүүсийг нь илгээ`, `${given(p)}д өнөөдөр залгах хүмүүсийг нь явуул`])].map(l => l.map(s => [l[0], sound(s)])).flat();
  const TALK = [[['байна уу', 'сайн байна уу', 'сайн уу', 'сайн байцгаана уу', 'өглөөний мэнд', 'оройн мэнд', 'юу байна', 'алло байна уу'], 'Сайн байна уу! Юу хийлгэх вэ?'], [['баярлалаа', 'гайхалтай баярлалаа', 'маш их баярлалаа'], 'Зүгээр ээ. Өөр юу хийлгэх вэ?'], [['чи юу хийж чадах вэ', 'юу хийж чаддаг вэ', 'чи хэн бэ', 'яаж ашиглах вэ', 'тусална уу'], 'Би жагсаалт, даалгавар, зар явуулж, тайлан хэлж өгнө. Жишээ нь:']].map(([l, s]) => [l.map(x => [sound(x), x[0].toUpperCase() + x.slice(1)]), s]);
  const START = ['Менежерүүдэд өнөөдөр залгах хүмүүсийг нь илгээ', 'Өнөөдрийн орлого хэд вэ', 'Өнөөдөр хэн ирээгүй, хэн хоцорсон бэ'];
  const read = text => {
    text = text.replace(/(^|\s)га[ -]+д(?=[\s,]|$)/i, '$1Га-д');
    const w = words(text), at = (...stems) => w.findIndex(x => stems.some(s => alike(x, s))), has = (...stems) => at(...stems) >= 0, say = (reply, choices = []) => ({ heard: '', reply, choices, actions: [] });
    const branch = has('салбар') || has('дугаар', 'дүгээр') ? has('хоёрдугаар', 'хоёр') || w.includes('2') ? 2 : has('нэгдүгээр') || w.includes('1') ? 1 : null : null;
    let people = STAFF.filter(p => w.some(x => alike(x, given(p).toLowerCase(), given(p).length < 4 ? 0 : .25) && (p.id !== 'dev' || /^га(д)?$/.test(x))));
    const twins = people.filter(p => people.some(q => q !== p && given(q) === given(p))), meant = twins.filter(p => w.includes(p.name[0].toLowerCase())); // the letter before the name tells two people apart
    if (meant.length) people = people.filter(p => !twins.includes(p) || meant.includes(p));
    let named = given(people[0] ?? { name: '' }).toLowerCase();
    if (!people.length && w.length > 2) { const f = sound(w[0]); people = MANAGERS.filter(p => same(f, sound(given(p))) >= .65); named = w[0]; } // an order often starts with the name, a little misheard
    const dev = has('хөгжүүлэгч') || w.some(x => alike(x, 'хөгжүүлэгч', .4)) || people.some(p => p.id === 'dev');
    const managers = MANAGERS.filter(p => !branch || p.branch === branch).map(p => p.id), one = people.filter(p => p.id !== 'dev');
    const period = has('өчигдөр') ? 'yesterday' : has('өнгөрсөн') ? 'last_week' : has('сарын') || w.includes('сар') ? 'month' : has('долоо') ? 'week' : has('өнөөдөр', 'өнөөдрийн') ? 'today' : null;
    const show = (kind, problems = false, usual = 'week') => ({ heard: '', reply: '', choices: [], actions: [{ type: 'report', kind, period: period || usual, branch, person: one[0]?.id ?? null, group: has('салбар') && !branch ? 'branch' : 'person', only_problems: problems }] });
    // what is said to people: the words after the name or «хэл», without the closing «гэж хэл», «гэж бич»
    const rest = from => { const raw = text.trim().replace(/[.!]+$/, '').split(/\s+/); let end = raw.length; if (/^(хэл|бич|явуул|илгээ|дамжуул|мэдэгд)/i.test(raw[end - 1] ?? '') && end - from > 1) end--; if (/^(гэж|гээд|гэсэн|биш)$/i.test(raw[end - 1] ?? '')) end--; const s = raw.slice(from, end).join(' ').replace(/^(хэл|хэлээрэй)[, ]+/i, ''); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
    const order = has('хэл', 'явуул', 'илгээ', 'гэж', 'бич', 'даалга');

    if (dev) {
      const raw = text.trim().split(/\s+/), ga = raw.findIndex(x => /^га-?д?[,.]?$/i.test(x)), j = ga >= 0 ? ga : raw.findIndex(x => alike(x.toLowerCase(), 'хөгжүүлэгч', .4)), title = rest(j + 1);
      if (title) return { heard: '', reply: '', choices: [], actions: [{ type: 'task', to: ['dev'], title, details: '', due_date: null, due_time: null }] };
    }
    if (has('залгах') && has('хүмүүс', 'жагсаалт', 'мэдээлэл') && !has('хэдэн')) return { heard: '', reply: '', choices: [], actions: [{ type: 'call_lists', to: one.length ? one.map(p => p.id) : managers }] };
    if (has('зорилго')) return show('targets', has('хүрээгүй', 'дутуу'));
    if ((has('ирээгүй', 'ирсэн', 'хоцорсон', 'ирцийг') || w.includes('ирц')) && !has('гэж')) return show('attendance', has('ирээгүй', 'хоцорсон'), 'today');
    if (has('орлого', 'орлогыг')) return show('income');
    if (has('залгах') && has('хэдэн')) return show('calls', false, 'today');
    const all = has('ажилтан', 'ажилчид') || has('бүгдэд'), team = has('менежерүүд');
    if (order && (all || team)) { const i = at('ажилтан', 'ажилчид', 'бүгдэд', 'менежерүүд'), said = rest(i + 1); if (said) return { heard: '', reply: '', choices: [], actions: [{ type: 'announce', to: all ? STAFF.map(p => p.id) : managers, text: said }] }; }
    if (one.length) {
      const same = one.filter(p => given(p) === given(one[0])); if (same.length > 1 && !w.some(x => x.length === 1)) return say('Аль нь вэ?', same.map(p => `${p.name}: ${rest(w.findIndex(x => alike(x, named)) + 1)} гэж хэл`.slice(0, 60)));
      const i = w.findIndex(x => alike(x, named)), said = rest(i + 1), k = w.findIndex(x => /^цаг/.test(x)), hour = k > 0 ? (NUM[w[k - 1]] ?? +w[k - 1]) + (k > 1 && /^арван?$/.test(w[k - 2]) ? 10 : 0) : NaN, day = has('маргааш') ? shift(today(), 1) : has('өнөөдөр') ? today() : null;
      if (said) return { heard: '', reply: '', choices: [], actions: [{ type: 'task', to: [one[0].id], title: said, details: '', due_date: day, due_time: day && hour >= 0 && hour < 24 ? String(hour).padStart(2, '0') + ':00' : null }] };
    }
    if (has('долоо', 'сарын') && has('салбар')) return show('income');
    return null;
  };
  // spoken: the words came from the recogniser, so a close miss of a known order is taken as that order. Typed words are taken as they are.
  // sound: how the answer was reached, near a known sentence; miss: nothing here fits.
  return (text, spoken = true) => {
    const s = sound(text), say = (reply, choices) => ({ heard: '', reply, choices, actions: [] });
    if (s.length <= 24) { const [best, reply, heard] = TALK.flatMap(([l, x]) => l.map(([p, h]) => [same(s, p), x, h])).sort((a, b) => b[0] - a[0])[0]; if (best >= (spoken ? .7 : .8)) return { ...say(reply, START), heard, near: true }; }
    const near = ORDERS.map(([o, p]) => [same(s, p), o]).sort((a, b) => b[0] - a[0]), plan = read(text);
    const act = plan?.actions[0], sure = act && (!spoken || act.type === 'report' || act.type === 'task' || act.type === 'call_lists' && act.to.length < MANAGERS.length); // the order named something of its own
    if (!sure && near[0][0] >= .72) return { ...read(near[0][1]), heard: near[0][1], near: true };
    if (plan) return plan;
    if (spoken && s.length >= 5 && s.length <= 12 && Math.max(...TALK[0][0].map(([p]) => same(s, p))) >= .5) return { ...say(TALK[0][1], START), heard: 'Байна уу' };
    const maybe = [...new Set(near.filter(x => x[0] >= (spoken ? .5 : .45)).map(x => x[1]))].slice(0, 3);
    return { ...(maybe.length ? say(spoken ? 'Үүнийг хэлсэн үү?' : 'Үүнийг хийлгэх үү?', maybe) : spoken ? say('Ойлгосонгүй. Дахиад нэг хэлээрэй.', []) : say('Үүнийг хийж чадахгүй. Эдгээрийг хийж чадна:', START)), miss: true };
  };
})();
