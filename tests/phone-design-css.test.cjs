// A stray or missing brace silently drops the phone rules that follow it, so the braces in the phone styles must stay balanced.
const fs = require('fs'), path = require('path'), assert = require('assert');
const css = fs.readFileSync(path.join(__dirname, '..', 'phone-design.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
let depth = 0;
for (const c of css) if (c === '{') depth++; else if (c === '}') assert(--depth >= 0, 'no stray closing brace');
assert.strictEqual(depth, 0, 'every block is closed');
console.log('phone-design.css: ok');
