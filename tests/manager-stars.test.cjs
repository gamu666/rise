// Award stars (owner request 2026-12-24): one star a month, the highest the income reaches; a rule holds from its month on.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const src = fs.readFileSync(path.join(__dirname, '..', 'manager-stars.js'), 'utf8');
const NOW = Date.parse('2026-12-24T04:00:00Z');
class Clock extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } }
const open = async reply => {
  const ctx = { Date: Clock, Intl, Map, Object, Array, Number, String, Math, setTimeout, Event: class {}, addEventListener() {}, dispatchEvent() {}, document: { querySelectorAll: () => [] },
    RISE: { sb: { from: () => ({ select: async () => reply }) } }, RISE_CONFIG: { staffLevel: 1 } };
  ctx.window = ctx; vm.runInNewContext(src, ctx); await new Promise(r => setTimeout(r)); return ctx.RISE_STARS;
};
const rule = (from_month, o) => Object.entries(o).map(([star, [threshold, amount]]) => ({ star, from_month, threshold, amount }));
const pay = (recordedAt, amount) => ({ payments: [{ recordedAt, amount }] }), plain = v => JSON.parse(JSON.stringify(v));
(async () => {
  const s = await open({ data: [...rule('2026-10-01', { silver: [100, 1], gold: [200, 2], diamond: [null, 0], rainbow: [400, 4] }), ...rule('2026-12-01', { silver: [1000, 1], gold: [null, 0], diamond: [null, 0], rainbow: [null, 0] })] });
  const count = list => plain(s.count(list)), none = { silver: 0, gold: 0, diamond: 0, rainbow: 0 };
  assert.deepEqual(count([]), none);
  assert.deepEqual(count([pay('2026-10-05T04:00:00Z', 150), pay('2026-10-09T04:00:00Z', 60)]), { ...none, gold: 1 }, 'a month adds up and gives only its highest star');
  assert.deepEqual(count([pay('2026-11-05T04:00:00Z', 350)]), { ...none, gold: 1 }, 'a star without an income is not given');
  assert.deepEqual(count([pay('2026-12-05T04:00:00Z', 400)]), none, 'a new rule counts from its month');
  assert.deepEqual(count([pay('2026-11-05T04:00:00Z', 400), pay('2026-12-05T04:00:00Z', 1000)]), { ...none, rainbow: 1, silver: 1 }, 'and leaves the months before it');
  assert.deepEqual(count([pay('2026-09-05T04:00:00Z', 9999), pay('2025-12-05T04:00:00Z', 9999)]), none, 'nothing before the first rule');
  assert.deepEqual(count([pay('2026-10-31T17:00:00Z', 100), pay('2026-10-30T04:00:00Z', 100)]), { ...none, silver: 2 }, 'months are Ulaanbaatar months');
  // the owner's figures start in January 2027: December has no star and manager-bonus.js keeps the 11,000,000₮ rule
  const later = await open({ data: rule('2027-01-01', { silver: [6000000, 300000], gold: [10000000, 600000], diamond: [15000000, 1200000], rainbow: [20000000, 2500000] }) });
  assert.equal(later.ladder().length, 0); assert.deepEqual(plain(later.count([pay('2026-12-20T04:00:00Z', 12000000)])), none);
  assert.deepEqual([5999999, 6000000, 9999999, 10000000, 14999999, 15000000, 19999999, 20000000].map(n => later.reached(n, '2027-01')?.key || '-'), ['-', 'silver', 'silver', 'gold', 'gold', 'diamond', 'diamond', 'rainbow']);
  assert.equal(later.reached(12000000, '2027-01').amount, 600000);
  // the server without the table yet: no stars, nothing breaks, manager-bonus.js keeps the older rule
  const off = await open({ data: null, error: { message: 'no table' } });
  assert.equal(off.ladder().length, 0); assert.deepEqual(plain(off.count([pay('2026-12-05T04:00:00Z', 1e9)])), none);
  console.log('manager stars: ok');
})().catch(e => { console.error(e); process.exit(1); });
