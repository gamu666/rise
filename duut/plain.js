// Understands an order without AI: compares the heard words with a short list by how alike they are spelled.
// Gives {heard, reply, choices, actions}; an AI on the server can take its place later with the same shape.
const plainPlan = (() => {
  const dist = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 0; i < a.length; i++) { const n = [i + 1]; for (let j = 0; j < b.length; j++) n.push(Math.min(n[j] + 1, p[j + 1] + 1, p[j] + (a[i] === b[j] ? 0 : 1))); p = n; } return p[b.length]; };
  // the start of the word is compared, so that endings do not matter
  const alike = (word, stem, most = .25) => Math.min(...[-1, 0, 1].map(k => dist(word.slice(0, stem.length + k), stem))) / stem.length <= most;
  const NUM = { нэг: 1, хоёр: 2, гурав: 3, гурван: 3, дөрөв: 4, дөрвөн: 4, тав: 5, таван: 5, зургаа: 6, зургаан: 6, долоо: 7, долоон: 7, найм: 8, найман: 8, ес: 9, есөн: 9, арав: 10, арван: 10 };
  return function (text) {
    const w = words(text), at = (...stems) => w.findIndex(x => stems.some(s => alike(x, s))), has = (...stems) => at(...stems) >= 0, say = (reply, choices = []) => ({ heard: '', reply, choices, actions: [] });
    const branch = has('салбар') || has('дугаар', 'дүгээр') ? has('хоёрдугаар', 'хоёр') || w.includes('2') ? 2 : has('нэгдүгээр') || w.includes('1') ? 1 : null : null;
    const people = STAFF.filter(p => w.some(x => alike(x, given(p).toLowerCase(), given(p).length < 4 ? 0 : .25) && (p.id !== 'dev' || /^га(д)?$/.test(x)))), dev = has('хөгжүүлэгч') || w.some(x => alike(x, 'хөгжүүлэгч', .4)) || people.some(p => p.id === 'dev');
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
    if (has('ирээгүй', 'ирсэн', 'хоцорсон', 'ирцийг') && !has('гэж')) return show('attendance', has('ирээгүй', 'хоцорсон'), 'today');
    if (has('орлого', 'орлогыг')) return show('income');
    if (has('залгах') && has('хэдэн')) return show('calls', false, 'today');
    const all = has('ажилтан', 'ажилчид') || has('бүгдэд'), team = has('менежерүүд');
    if (order && (all || team)) { const i = at('ажилтан', 'ажилчид', 'бүгдэд', 'менежерүүд'), said = rest(i + 1); if (said) return { heard: '', reply: '', choices: [], actions: [{ type: 'announce', to: all ? STAFF.map(p => p.id) : managers, text: said }] }; }
    if (one.length) {
      const same = one.filter(p => given(p) === given(one[0])); if (same.length > 1 && !w.some(x => x.length === 1)) return say('Аль нь вэ?', same.map(p => `${p.name}: ${text}`.slice(0, 60)));
      const i = w.findIndex(x => alike(x, given(one[0]).toLowerCase())), said = rest(i + 1), k = w.findIndex(x => /^цаг/.test(x)), hour = k > 0 ? NUM[w[k - 1]] ?? +w[k - 1] : NaN, day = has('маргааш') ? shift(today(), 1) : has('өнөөдөр') ? today() : null;
      if (said) return { heard: '', reply: '', choices: [], actions: [{ type: 'task', to: [one[0].id], title: said, details: '', due_date: day, due_time: day && hour >= 0 && hour < 24 ? String(hour).padStart(2, '0') + ':00' : null }] };
    }
    if (has('долоо', 'сарын') && has('салбар')) return show('income');
    return say('Ойлгосонгүй. Дахин хэлэх, эсвэл дээрх үгээ засаад илгээнэ үү.');
  };
})();
