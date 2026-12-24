// The trial opens for one account only. The page holds sample data and nothing else, so nothing real can be seen here either way.
(async () => {
  const say = (text, go) => { document.getElementById('gateText').textContent = text; document.getElementById('gateGo').hidden = !go; };
  let who = null;
  try { who = await RISE.profile(); } catch (e) { return say(RISE.isTwoStep(e) ? 'Утасныхаа 6 оронтой кодоор баталгаажуулаад энэ хуудсыг дахин нээнэ үү.' : 'Холбогдож чадсангүй. Интернетээ шалгаад дахин нээнэ үү.', RISE.isTwoStep(e)); }
  if (who?.login !== 'gaorm') return say(who ? 'Энэ хуудас хаалттай.' : 'Самбарын бүртгэлээрээ нэвтэрсний дараа энэ хуудсыг дахин нээнэ үү.', !who);
  for (const f of ['data.js', 'plain.js', 'app.js']) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'duut/' + f + '?v=2'; s.onload = ok; s.onerror = no; document.body.append(s); });
  document.getElementById('gate').remove(); document.getElementById('app').hidden = false;
})().catch(() => { document.getElementById('gateText').textContent = 'Ачаалж чадсангүй. Дахин нээнэ үү.'; });
