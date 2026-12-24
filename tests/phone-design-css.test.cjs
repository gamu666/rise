// A stray or missing brace silently drops or misplaces the rules that follow it, so the braces in every style file must stay balanced.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const files = fs.readdirSync(root).filter(f => f.endsWith('.css'));
assert(files.includes('phone-design.css') && files.includes('rise-look.css'), 'the style files are found');
for (const f of files) {
  const css = fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const c of css) if (c === '{') depth++; else if (c === '}') assert(--depth >= 0, f + ': no stray closing brace');
  assert.strictEqual(depth, 0, f + ': every block is closed');
}
console.log('style files: ok');
