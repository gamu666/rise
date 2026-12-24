// CRM (Харилцагч) views, owner request 2026-11-22: more sections, more ways to look at the same leads, charts and analysis.
// Everyone: Жагсаалт, Хүснэгт, Самбар, Шинжилгээ; leaders also Маркетинг. Numbers come only from the leads row level
// security lets the account read (and crm_stats for leaders); nothing is generated.
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const js = fs.readFileSync(path.join(__dirname, '../manager-crm.js'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '../manager-crm.css'), 'utf8');
const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.ok(js.includes("[['list', 'Жагсаалт'], ['table', 'Хүснэгт'], ['board', 'Самбар'], ['insights', 'Шинжилгээ']].concat(leader() ? [['marketing', 'Маркетинг']] : [])"), 'four views for everyone, Маркетинг for leaders');
assert.ok(/RISE\.sb\.from\('leads'\)\.select\('\*'\)/.test(code) && /RISE\.sb\.rpc\('crm_stats'/.test(code), 'data from Supabase: leads (RLS) and crm_stats');
assert.ok(!/Math\.random|Жишээ/.test(code), 'no generated or sample numbers');
// board: a drop saves the status through Supabase; Элссэн opens the lead because an enrolment needs its payment
assert.ok(code.includes("if (status === 'enrolled') { openLead(l, { status }); return; }"), 'dropping on Элссэн asks for the payment');
assert.ok(code.includes("RISE.sb.from('leads').update({ status }).eq('id', id).select().single()"), 'a drop is saved, not only drawn');
assert.ok(/if \(error\) \{ l\.status = before; render\(\); say\(problemText\(error\)\); return; \}/.test(code), 'a refused drop goes back and says why');
// table: every column sorts both ways
assert.equal((code.match(/\['(name|phone|course|source|status|owner|created|amount)', '[^']+'\]/g) || []).length, 8, 'eight sortable columns');
// analysis: validated palette, real-width chart that the global "svg{width:14px}" cannot shrink, a table twin, deltas
assert.ok(code.includes("leads: '#5646ee', enrolled: '#d23c86'"), 'two-series palette checked with the dataviz validator');
assert.ok(code.includes('style="width:${W}px;height:${H}px"'), 'chart size is inline');
assert.ok((code.match(/<details class="crm-data">/g) || []).length >= 3, 'trend, heat map and website figures have a table view');
assert.ok(/const since = S\.range === 'month'/.test(code) && /if \(S\.range === 'all' \|\| prev == null/.test(code), 'deltas compare with the previous period of the same length, none for Бүгд');
assert.ok(/lowerBetter: true/.test(code), 'a shorter reply time counts as better');
// layout
assert.ok(/\.crm-board\{[^}]*grid-auto-flow:column/.test(css) && /\.crm-board\{grid-auto-columns:200px\}/.test(css), 'board columns, phone columns narrower than the card');
assert.ok(/\.crm-full\{display:none\}/.test(css) && /\.crm-compact\{display:inline\}/.test(css), 'phone tiles show the short amount');
assert.ok(/\.crm-chart svg\{[^}]*stroke:none/.test(css), 'the global svg stroke rule cannot outline the charts');
// content research (owner request 2026-11-22): website traffic per day and Facebook page content, with findings
assert.ok(code.includes("RISE.sb.rpc('web_daily_stats', { p_from: prevFrom, p_to: to })"), 'daily website counters, current and previous period');
assert.ok(code.includes("RISE.sb.from('fb_page_daily')") && code.includes("RISE.sb.from('fb_posts')"), 'Facebook page days and posts (leaders may read them)');
assert.ok(/const rated = courses\.filter\(r => r\.view >= 20\)/.test(code) && /if \(posts\.length >= 6\)/.test(code) && /g\.posts >= 2/.test(code), 'a finding is said only with enough data behind it');
assert.ok(/if \(!F\.any\) return/.test(code) && code.includes('Пэйж холбогдоогүй байна'), 'an unconnected page says so instead of showing zeros');
// visit sources (owner request 2026-11-27): counted per category since 2026-11-27, shown with the unknown remainder
assert.ok(code.includes("RISE.sb.rpc('web_source_stats', { p_from: from, p_to: to })") && code.includes('Хаанаас орж ирсэн') && /const unknown = Math\.max\(0, \(M\.W \? M\.W\.cur\.view : 0\) - total\);/.test(code), 'visit sources card adds up to the view count');
const srcMig = fs.readFileSync(path.join(__dirname, '../supabase/migrations/2026-11-27-web-sources.sql'), 'utf8');
assert.ok(/drop function if exists public\.track_web\(text, text\);/.test(srcMig) && /p_src text default null/.test(srcMig) && /grant execute on function public\.track_web\(text, text, text\) to anon, authenticated;/.test(srcMig), 'track_web takes an optional source and old pages keep counting');
assert.ok(/revoke execute on function public\.web_source_stats\(date, date\) from public, anon;/.test(srcMig) && /coalesce\(private\.me_level\(\), 0\) < 2/.test(srcMig) && /src in \('facebook', 'instagram', 'google', 'search', 'site', 'direct'\)/.test(srcMig), 'source counts are for leaders only and categories only');
assert.ok(/fb\.status && fb\.status\.ok === false/.test(code) && code.includes('Facebook-ийн тоо шинэчлэгдэхээ больсон.') && /return stale \+ kpis/.test(code), 'a failing daily sync is announced above the old numbers');
assert.ok(!/тэйтэй|тойтой|[ÐÑ][\u0080-¿]/.test(js), 'Mongolian text is intact (no doubled suffix, no broken encoding)');
const mig = fs.readFileSync(path.join(__dirname, '../supabase/migrations/2026-11-22-content-stats.sql'), 'utf8');
assert.ok(/coalesce\(private\.me_level\(\), 0\) < 2/.test(mig) && /revoke execute on function public\.web_daily_stats\(date, date\) from public, anon;/.test(mig), 'web_daily_stats is for leaders, never anon');
assert.ok(/add column if not exists reach integer/.test(mig) && /add column if not exists media_type text/.test(mig), 'posts keep reach and media type');
const sync = fs.readFileSync(path.join(__dirname, '../supabase/functions/fb-sync/index.ts'), 'utf8');
// Meta retired page_impressions(_unique) and post_impressions(_unique) for every API version (2025): the media-view
// metrics are tried first, the old names second, and posts are still stored when Meta refuses all post insights.
assert.ok(/\['reach', \['page_total_media_view_unique', 'page_impressions_unique'\]\]/.test(sync) && /\['impressions', \['page_media_view', 'page_impressions'\]\]/.test(sync), 'page metrics: new names first, retired names as fallback');
assert.ok(/reach: 'post_total_media_view_unique', impressions: 'post_media_view'/.test(sync) && /if \(!names\) \{ notes\.push\(`post insights/.test(sync), 'post reach with fallbacks; posts kept without insights');
assert.ok(!/'page_follows'/.test(sync), 'new followers never fall back to a running total');
// Meta refused reactions/comments summaries without pages_read_user_content (2026-11-22, Graph API v27.0): reactions
// and comments come from the post insights instead, and a post set without them is still stored.
assert.ok(!/reactions\.summary|comments\.summary/.test(sync), 'no fields that need pages_read_user_content');
assert.ok(sync.includes("const ENGAGEMENT = 'post_reactions_by_type_total,post_activity_by_action_type';") && /engagement: false/.test(sync), 'engagement from insights, with a fallback without it');
assert.ok(/m\.period === 'lifetime'/.test(sync), 'post metrics read the lifetime value');
assert.ok(/if \(last\?\.ok && Date\.now\(\) - new Date\(last\.updated_at\)\.getTime\(\) < 3600_000\)/.test(sync), 'an open URL cannot make it call Meta more than once an hour after a success');
// A never-expiring system user token (business portfolio) is exchanged for the page's token on every run (2026-11-22).
assert.ok(/pageToken = TOKEN;\s*const own = await graph\(PAGE, \{ fields: 'access_token' \}\)\.catch\(\(\) => null\);/.test(sync) && /access_token: pageToken/.test(sync), 'a system user token is swapped for the page token, a page token still works');
// thousands of leads (speed-up 2026-12-17): list and table draw one page of 100; counts and filters still use every lead
assert.ok(/const PAGE = 100;/.test(code) && /shown\.slice\(S\.page \* PAGE, S\.page \* PAGE \+ PAGE\)/.test(code) && code.includes('${pagerHtml(total)}'), 'one page of rows is drawn');
assert.ok(/S\.q = q\.value; S\.page = 0;/.test(code) && /S\.filter = b\.dataset\.filter; S\.page = 0;/.test(code) && /S\.view = b\.dataset\.view; S\.page = 0;/.test(code), 'search, filter and view start again at page one');
assert.ok(/_F_today = new Intl\.DateTimeFormat/.test(code) && !/const today = \(\) => new Intl/.test(code), 'one date formatter, not one per row');
assert.ok(/\.crm-pager\{/.test(css), 'pager styled');
// whom to call today (2026-12-24): the rule itself is run, not only looked for
{
  const part = (from, to) => { const i = js.indexOf(from), j = js.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return js.slice(i, j); };
  const make = (me, lead) => new Function('S', 'leader', 'OPEN', 'today', 'dayOf', `${js.match(/  const daysBetween = .*/)[0]}\n${part('  const STALE = 7', '  const callDay')}; return { callOf, callList, dueNow };`)(
    { me: { id: me }, leads: [] }, () => lead, ['new', 'contacted', 'interested', 'paying'], () => '2026-12-24', v => v.slice(0, 10));
  const l = (name, status, call_on, day, owner_id = 'me') => ({ name, status, call_on, owner_id, created_at: day + 'T04:00:00Z', updated_at: day + 'T04:00:00Z' });
  const all = [l('later', 'contacted', '2026-12-25', '2026-12-01'), l('silent', 'interested', null, '2026-12-17'), l('recent', 'contacted', null, '2026-12-18'), l('new', 'new', null, '2026-12-24', null),
    l('today', 'interested', '2026-12-24', '2026-12-20'), l('late1', 'new', '2026-12-23', '2026-12-20'), l('late9', 'contacted', '2026-12-15', '2026-12-01'), l('other', 'new', null, '2026-12-24', 'x'),
    l('gone', 'lost', '2026-12-01', '2026-12-01'), l('in', 'enrolled', '2026-12-01', '2026-12-01')];
  const mine = make('me', false), names = x => x.map(([, y]) => y.name);
  assert.deepEqual(names(mine.callList(all)), ['late9', 'late1', 'today', 'new', 'silent'], 'longest overdue first; a later day, lost, enrolled and other managers stay out');
  assert.deepEqual(names(mine.dueNow(all)), ['late9', 'late1', 'today', 'new'], 'the long silent are listed but not counted');
  assert.ok(names(make('me', true).callList(all)).includes('other'), 'a leader sees every manager');
}
// ad costs (2026-12-24): people are matched by source, course, branch and day, and the totals count a person once
{
  const win = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../manager-marketing.js'), 'utf8'))(win);
  const { cameFrom, adTotals, monday } = win.RISE_MARKETING_RULES, courses = { split: v => String(v || '').split(' + ').filter(Boolean), same: (a, b) => a === b }, dayOf = v => v.slice(0, 10), paid = l => l.paid || 0;
  const l = (id, source, course, branch_id, day, status = 'new', money = 0) => ({ id, source, course, branch_id, created_at: day + 'T05:00:00Z', status, paid: money });
  const leads = [l(1, 'facebook', 'Маникюр', 1, '2026-12-01', 'enrolled', 300000), l(2, 'messenger', 'Маникюр + Үсчин', 1, '2026-12-10', 'paying'), l(3, 'phone', 'Маникюр', 1, '2026-12-10'), l(4, 'facebook', 'Маникюр', 2, '2026-12-10'), l(5, 'instagram', 'Үсчин', 1, '2026-12-31'), l(6, 'facebook', 'Маникюр', 1, '2027-01-01')];
  const ad = (x = {}) => ({ channel: 'meta', course: null, branch_id: null, starts: '2026-12-01', ends: '2026-12-31', spent: 100000, budget: 200000, ...x }), ids = a => cameFrom(a, leads, dayOf, courses)?.map(x => x.id);
  assert.deepEqual(ids(ad()), [1, 2, 4, 5]); assert.deepEqual(ids(ad({ course: 'Маникюр', branch_id: 1 })), [1, 2]);
  assert.deepEqual(ids(ad({ channel: 'instagram' })), [5]); assert.equal(ids(ad({ channel: 'other' })), undefined, 'no source to match: no number');
  const T = adTotals([ad(), ad({ course: 'Маникюр' }), ad({ channel: 'other', spent: 50000 })], leads, dayOf, courses, paid);
  assert.equal(T.leads, 4, 'two ads that ran together share their people'); assert.equal(T.revenue, 300000); assert.equal(T.spent, 250000); assert.equal(T.matched, 200000, 'money on an unmatched ad does not raise the cost of a customer');
  const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, wd = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
  assert.equal(monday('2026-12-27', add, wd), '2026-12-21'); assert.equal(monday('2026-12-21', add, wd), '2026-12-21');
  // the new state is known everywhere the old ones are
  const work = fs.readFileSync(path.join(__dirname, '../work.js'), 'utf8'), sql = ['schema.sql', 'migrations/2026-12-24-ads-content-paying.sql'].map(f => fs.readFileSync(path.join(__dirname, '../supabase', f), 'utf8'));
  assert.ok(js.includes("paying: 'Төлбөр хүлээгдэж буй'") && work.includes("paying: ['Төлбөр хүлээгдэж буй'"));
  sql.forEach(t => { assert.ok(t.includes("leads_status_check check (status in ('new', 'contacted', 'interested', 'paying', 'enrolled', 'lost'))")); assert.ok(t.includes("where status in ('new', 'contacted', 'interested', 'paying')")); assert.ok(/ad_campaigns enable row level security/.test(t) && /content_plan enable row level security/.test(t)); });
  for (const f of ['manager', 'senior-manager', 'branch-director', 'general-director']) { const h = fs.readFileSync(path.join(__dirname, `../${f}.html`), 'utf8'); assert.ok(h.indexOf('manager-marketing.js') > 0 && h.indexOf('manager-marketing.js') < h.indexOf('manager-crm.js'), f); }
}
console.log('PASS: CRM list, sortable table, drag-and-drop board, analysis with validated colours and table views, leaders-only marketing with website and Facebook content research');
