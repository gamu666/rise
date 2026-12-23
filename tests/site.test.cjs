// Public site: build output matches content, one page per course, no empty placeholders, form that claims delivery
// only after the server confirms it.
const fs = require('fs'), path = require('path'), assert = require('assert/strict'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
execFileSync(process.execPath, [path.join(root, 'tools', 'build-site.cjs')], { stdio: 'pipe' });
const C = require(path.join(root, 'site-src', 'content.cjs'));
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const titles = new Set();
for (const c of C.courses) {
  const file = path.join(root, 'surgalt', c.slug + '.html');
  assert.ok(fs.existsSync(file), 'missing course page ' + c.slug);
  const html = fs.readFileSync(file, 'utf8');
  const title = /<title>(.*?)<\/title>/.exec(html)[1];
  assert.ok(!titles.has(title), 'duplicate title ' + title); titles.add(title);
  assert.ok(html.includes(`<input type="checkbox" name="course" value="${c.slug}" data-name="${c.name}" checked>`), c.slug + ' form preselects its course');
  assert.ok(html.includes(`data-page="${c.slug}">`), c.slug + ' page names itself for the website counter');
  assert.ok(home.includes(`surgalt/${c.slug}"`), 'home links to ' + c.slug);
  // Unconfirmed sample values must stay marked so they cannot be mistaken for confirmed data.
  if (!c.sample.confirmed) assert.ok(html.includes('<span class="s">'), c.slug + ' marks sample values');
}
for (const html of [home, ...C.courses.map(c => fs.readFileSync(path.join(root, 'surgalt', c.slug + '.html'), 'utf8'))]) {
  assert.ok(!/\[(үнэ|N|огноо|нөхцөл)\b/.test(html), 'no empty [placeholder] left');
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, 'one h1 per page');
  assert.ok(html.includes('pattern="[0-9]{8}"') && html.includes('type="tel"'), 'phone field is an 8-digit tel input');
  assert.ok(html.includes('<div class="done fail" hidden'), 'form has a failure block with phone / Messenger');
  assert.ok(/<label class="hp" aria-hidden="true">[^<]*<input name="website" tabindex="-1"/.test(html), 'bot-trap field is hidden from people');
}
// v3: stock photography with srcset (no old AI images), student + staff sign-in entry points, no test/demo wording on screen.
const pages = [home, ...C.courses.map(c => fs.readFileSync(path.join(root, 'surgalt', c.slug + '.html'), 'utf8'))];
const visible = html => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ');
for (const html of pages) {
  assert.ok(!/assets\/(student-portal\/|hero\.png|machinery\.png|beauty\.png)/.test(html), 'public pages use the stock photos in assets/photos');
  for (const [, file] of html.matchAll(/assets\/photos\/([\w-]+\.jpg)/g)) assert.ok(fs.existsSync(path.join(root, 'assets', 'photos', file)), 'photo exists: ' + file);
  assert.ok(html.includes('staff#student"') && /href="(\.\.\/)?staff"/.test(html), 'student and staff sign-in links on every page');
  assert.ok(!/туршилт|\btest\b|\bdemo\b|жишээ/i.test(visible(html)), 'no test/demo/sample wording visible');
}
assert.ok(!/Туршилт|Жишээ|value="lvl/.test(fs.readFileSync(path.join(root, 'staff.html'), 'utf8')), 'sign-in page shows no test wording or internal level markers');
// Link preview (owner request 2026-11-27): each page gives Facebook, Messenger and Viber its own photo, size and address.
const SITE = 'https://usult.mn/';
[['home', home], ...C.courses.map(c => [c.slug, fs.readFileSync(path.join(root, 'surgalt', c.slug + '.html'), 'utf8')])].forEach(([slug, html]) => {
  const url = slug === 'home' ? SITE : `${SITE}surgalt/${slug}`;
  assert.ok(html.includes(`<link rel="canonical" href="${url}">`) && html.includes(`<meta property="og:url" content="${url}">`), slug + ' canonical address');
  const m = html.match(/<meta property="og:image" content="https:\/\/usult\.mn\/assets\/photos\/([\w-]+\.jpg)">/);
  assert.ok(m && fs.existsSync(path.join(root, 'assets', 'photos', m[1])), slug + ' preview photo exists');
  const w = Number((html.match(/og:image:width" content="(\d+)"/) || [])[1]), h = Number((html.match(/og:image:height" content="(\d+)"/) || [])[1]);
  assert.ok(w >= 1200 && h >= 630, slug + ' preview photo is large enough for a big card');
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">') && /og:image:alt" content="[^"]{10,}"/.test(html), slug + ' large card with alt text');
});
// Sitemap (owner request 2026-12-01): exactly the public pages — home and every course page — at the addresses of
// their canonical links; no staff, student or review pages, and no dates the build cannot know.
{
  const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n') && sitemap.endsWith('</urlset>\n'), 'sitemap is a standard urlset');
  const locs = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map(m => m[1]);
  assert.equal((sitemap.match(/<url>/g) || []).length, locs.length, 'every entry is a plain url + loc');
  assert.deepEqual(locs, [SITE, ...C.courses.map(c => `${SITE}surgalt/${c.slug}`)], 'home and every course page, nothing else');
  pages.forEach((html, i) => assert.ok(html.includes(`<link rel="canonical" href="${locs[i]}">`), 'sitemap address is the page canonical: ' + locs[i]));
  assert.ok(!/staff|student|teacher|manager|director|\.html|_review|lastmod/.test(sitemap), 'no staff, student or review pages, no lastmod');
}
// v4 (owner request): black & white only, no gradients, no web-font download.
const css = fs.readFileSync(path.join(root, 'site.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(!/gradient/i.test(css), 'public site CSS uses no gradients');
assert.ok(!/#(6d28d9|a21caf|ec4899|f2a900|0071e3)/i.test(css), 'public site CSS has no accent colours');
for (const html of pages) assert.ok(!/fonts\.googleapis/.test(html), 'system fonts only');
const js = fs.readFileSync(path.join(root, 'site.js'), 'utf8');
// All network calls go through one helper to the two public Supabase functions with the publishable key — never a
// secret key. The form shows "received" only when the server answered true; the website counter sends only the page
// and the event (no cookie, no visitor id).
assert.ok(home.includes('data-page="home">'), 'home page names itself for the website counter');
assert.equal((js.match(/fetch\(/g) || []).length, 1, 'one network helper');
assert.ok(!/XMLHttpRequest|sendBeacon|document\.cookie|localStorage\.setItem/.test(js), 'no other channel, no cookie, no browser-only copy');
assert.ok(/localStorage\.getItem\('rise-notrack'\)/.test(js) && /if \(!quiet\) rpc\('track_web'/.test(js), 'staff devices are not counted');
assert.ok(/localStorage\.setItem\('rise-notrack','1'\)/.test(fs.readFileSync(path.join(root, 'staff.js'), 'utf8')), 'staff sign-in marks the device');
assert.ok(/const API = 'https:\/\/[a-z]+\.supabase\.co\/rest\/v1\/rpc\/';/.test(js), 'calls Supabase functions');
assert.deepEqual([...new Set([...js.matchAll(/rpc\('(\w+)'/g)].map(m => m[1]))].sort(), ['register_web', 'submit_web_lead', 'track_web', 'web_registration_options'], 'only the public functions');
assert.ok(js.includes("rpc('track_web', src ? { p_event: event, p_page: page, p_src: src } : { p_event: event, p_page: page })"), 'counter sends only page, event and, for a view, a source category');
// Visit source (owner request 2026-11-27): only one of six categories, decided by the tab's first page, never the address.
const sourceFn = (js.match(/const sourceOf = \(\) => \{[\s\S]*?\n  \};/) || [''])[0];
assert.ok(sourceFn, 'source detection exists');
assert.deepEqual([...new Set([...sourceFn.matchAll(/return '(\w+)'/g)].map(m => m[1]))].sort(), ['direct', 'facebook', 'google', 'instagram', 'search', 'site'], 'six categories only');
assert.ok(/if \(host === location\.hostname\) return null;/.test(sourceFn), 'moving between own pages is not a new source');
assert.ok(/sessionStorage\.getItem\('rise-src'\)/.test(js) && /if \(!seen\) track\('view', src\);/.test(js), 'the first page of a tab decides the source, sent with the view only');
assert.ok(!/p_ref|[{,]\s*referrer\s*:|p_src: document|p_src: host/.test(js), 'the referring address is never sent');
{
  // run the real function against typical arrivals
  const classify = (search, referrer) => new Function('location', 'document', 'URL', 'URLSearchParams', sourceFn + '\nreturn sourceOf();')(
    { search, hostname: 'usult.mn' }, { referrer }, URL, URLSearchParams);
  const cases = [['?fbclid=abc', '', 'facebook'], ['', 'https://l.facebook.com/', 'facebook'], ['', 'https://m.facebook.com/', 'facebook'],
    ['', 'https://lm.facebook.com/l.php', 'facebook'], ['?utm_source=ig', '', 'instagram'], ['', 'https://l.instagram.com/', 'instagram'],
    ['', 'https://www.google.com/', 'google'], ['', 'https://www.google.mn/', 'google'], ['', 'https://www.bing.com/', 'search'],
    ['', 'https://example.mn/news', 'site'], ['', '', 'direct'], ['', 'https://usult.mn/', null]];
  for (const [search, ref, want] of cases) assert.equal(classify(search, ref), want, `source for ${search || ref || 'no referrer'}`);
}
assert.ok(/'sb_publishable_\w+'/.test(js) && !/sb_secret_|service_role/.test(js), 'publishable key only');
assert.ok(/ok = res\.ok && \(await res\.json\(\)\) === true;/.test(js), 'success requires the server to answer true');
assert.ok(/if \(ok\) \{[^}]*done\.hidden = false[^}]*\}\s*else \{[^}]*fail\.hidden = false/.test(js), 'received only when ok, otherwise contact options');
// Registration without a request step (owner request 2026-11-21): own manager or branch → course → own schedule →
// e-Mongolia → contact → contract. No "хүсэлт" wording in the form; e-Mongolia's step says exactly which 3 data
// are taken; e-Mongolia / GSign buttons stay disabled ("Удахгүй") next to "Алгасах" because they are not connected,
// and nothing claims a verification or a signature; the lead goes to register_web with the chosen manager and
// schedule, and "Бүртгэгдлээ" appears only after true.
for (const html of pages) {
  const f = /<form class="leadform acct" id="lead-form"[\s\S]*?<\/form>/.exec(html);
  assert.ok(f, 'every page has the step form');
  assert.equal((f[0].match(/class="acct-step"/g) || []).length, 6, 'six steps');
  assert.ok(f[0].includes('Таныг хариуцсан менежер байгаа юу?') && f[0].includes('name="has" value="yes"') && f[0].includes('name="has" value="no"'), 'starts with the own-manager question');
  assert.ok(f[0].includes('class="acct-days"') && f[0].includes('data-branches') && f[0].includes('class="acct-managers"'), 'own schedule, branch and manager pickers');
  assert.ok(!/хүсэлт/i.test(visible(f[0])), 'no request wording in the form');
  assert.ok(f[0].includes('зөвхөн дараах 3 мэдээллийг авна') && ['Регистрийн дугаар', 'Овог, нэр', 'Иргэний бүртгэлийн зураг'].every(x => f[0].includes(x)) && f[0].includes('Үүнээс өөр мэдээлэл авахгүй.'), 'says exactly which data e-Mongolia hands over');
  const providers = f[0].match(/<button class="btn( outline)? acct-provider"[^>]*>[\s\S]*?<\/button>/g) || [];
  // e-Mongolia supplies the account data, GSign signs the contract: two separate services (owner, 2026-11-22)
  assert.equal(providers.length, 2, 'one e-Mongolia button for the account data, one GSign button for the contract');
  assert.ok(providers[0].includes('e-Mongolia') && providers[1].includes('GSign') && !/e-Mongolia-аар зурах/.test(f[0]) && f[0].includes('GSign цахим гарын үсгээр'), 'the contract is signed with GSign only');
  assert.ok(providers.every(b => / disabled aria-disabled="true"/.test(b) && b.includes('Удахгүй')), 'not connected yet: every provider button is disabled and marked Удахгүй');
  assert.ok(f[0].includes('data-next>Алгасах</button>') && f[0].includes('type="submit">Алгасаад бүртгүүлэх</button>'), 'verification and signing can be skipped');
  assert.ok(!/Баталгаажсан|Данс нээгдлээ|гарын үсэг зурсан|-аар зурсан/i.test(visible(html)), 'nothing claims a verification or a signature');
}
const reg = js.slice(js.indexOf('function registration('));
assert.ok(/rpc\('web_registration_options', \{\}, stop\.signal\)/.test(reg), 'manager list comes from Supabase, never a hard-coded roster');
assert.ok(!/Энхжин|Тэнүүн|Энэрэн|Золбоо/.test(js), 'no demo roster names in the public script');
assert.ok(/rpc\('register_web', \{ p_name: [^}]*p_manager: [^}]*p_branch: [^}]*p_schedule: plan\(\) \}/.test(reg), 'sends the chosen manager or branch and the schedule');
assert.equal((reg.match(/done\.hidden = false/g) || []).length, 1, 'one place shows success');
assert.ok(reg.indexOf('ok = res.ok && (await res.json()) === true;') < reg.indexOf('if (ok) {') && reg.indexOf('if (ok) {') < reg.indexOf('done.hidden = false') && reg.indexOf('done.hidden = false') < reg.indexOf('fail.hidden = false; fail.focus();'), 'success only after the server answered true');
const mig = fs.readFileSync(path.join(root, 'supabase', 'migrations', '2026-11-21-web-registration.sql'), 'utf8');
const opts = mig.slice(mig.indexOf('function public.web_registration_options'), mig.indexOf('function public.register_web'));
assert.ok(!/'login'|'phone'|avatar/.test(opts), 'the public list carries no login, phone or photo');
assert.ok(/p\.active and not p\.hidden and p\.role in \('manager', 'senior_manager'\)/.test(mig), 'only active, visible managers are listed and accepted');
assert.ok(/p\.display_name !~ '\^Салбар \[0-9\]\+ · '/.test(opts), 'accounts still named with the seeded placeholder are not listed publicly');
assert.ok(/msg\.textContent = none \?/.test(reg) && /\$\('\.acct-search'\)\.hidden = none;/.test(reg), 'an empty manager list points the visitor to the branch choice');
assert.ok(/grant execute on function public\.register_web\(text, text, text, uuid, smallint, jsonb\) to anon, authenticated;/.test(mig), 'anon may register');
// Course directions (owner request 2026-12-22): the home page shows every course once, inside the card of its direction;
// a course without a page goes to the form with its name chosen; counts are the real numbers.
{
  const all = [...C.courses, ...C.signupOnly];
  const cards = home.match(/<article class="dir"[\s\S]*?<\/article>/g) || [];
  assert.equal(cards.length, C.tracks.length, 'one card per direction');
  C.tracks.forEach((t, i) => {
    const mine = all.filter(c => c.track === t.id);
    assert.equal((cards[i].match(/class="crow"/g) || []).length, mine.length, t.id + ' lists its courses');
    assert.ok(cards[i].includes(`${mine.length} сургалт</p>`) && home.includes(`${t.name} <span>${mine.length}</span>`), t.id + ' count');
    mine.forEach(c => assert.ok(cards[i].includes(c.slug ? `surgalt/${c.slug}"` : `data-pick-course="${c.name}"`), c.name + ' is in its card'));
  });
  assert.ok(all.every(c => C.tracks.some(t => t.id === c.track)), 'every course has a direction');
  assert.ok(home.includes(`<dt>${all.length}</dt><dd>мэргэжлийн сургалт</dd>`) && home.includes(`Бүгд <span>${all.length}</span>`), 'total count');
  const shared = /list: \[([^\]]*)\]/.exec(fs.readFileSync(path.join(root, 'rise-real.js'), 'utf8').split('RISE_COURSES')[1])[1];
  pages.forEach(html => all.forEach(c => assert.ok(html.includes(`data-name="${c.name}"`) && shared.includes(`'${c.name}'`), c.name + ' is in the form and in the staff list')));
}
console.log('PASS: site build, ' + C.courses.length + ' course pages, sample markers, step registration form, confirmed-only success');
// Owner request 2026-12-23: no ".html" in any address. Every link and page change uses the short form, and every page
// starts with the script that shortens an old .html address (keeping its query and hash).
{
  const htmlFiles = [...fs.readdirSync(root).filter(f => f.endsWith('.html')), ...C.courses.map(c => 'surgalt/' + c.slug + '.html')];
  const code = fs.readdirSync(root).filter(f => f.endsWith('.js'));
  for (const f of [...htmlFiles, ...code]) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    const old = text.match(/(href="|location\.(replace|assign)\(\s*'|location\.href\s*=\s*'|https:\/\/usult\.mn\/)[^"'<]*\.html/);
    assert.ok(!old, f + ' still uses a .html address: ' + (old && old[0]));
  }
  for (const f of htmlFiles) {
    const script = (fs.readFileSync(path.join(root, f), 'utf8').match(/<meta charset="utf-8">\s*<script>([\s\S]*?)<\/script>/) || [])[1] || '';
    const shorten = (pathname, search = '', hash = '') => {
      let shown = pathname + search + hash;
      new Function('location', 'history', script)({ pathname, search, hash, protocol: 'https:' }, { state: null, replaceState: (s, t, url) => { shown = url; } });
      return shown;
    };
    assert.equal(shorten('/index.html', '?utm_source=facebook', '#une'), '/?utm_source=facebook#une', f);
    assert.equal(shorten('/staff.html', '?app=staff'), '/staff?app=staff', f);
    assert.equal(shorten('/surgalt/damp.html'), '/surgalt/damp', f);
    assert.equal(shorten('/staff', '', '#student'), '/staff#student', f);
    assert.equal(shorten('/'), '/', f);
  }
  const role = fs.readFileSync(path.join(root, 'manager-role-config.js'), 'utf8');
  for (const [page, level] of [['manager', 1], ['senior-manager', 2], ['branch-director', 3], ['general-director', 4]]) for (const ext of ['', '.html']) {
    const window = {};
    new Function('window', 'location', 'document', role)(window, { pathname: '/' + page + ext }, { addEventListener() {} });
    assert.equal(window.RISE_CONFIG.staffLevel, level, page + ext + ' level');
  }
}
