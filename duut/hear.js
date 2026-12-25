// Listens on the phone itself: turns recorded Mongolian speech into text without sending the sound anywhere.
// Model: whisper-small-mn-v3 by Blgn94 (Apache-2.0), run with whisper.cpp (MIT). Runs as a Web Worker.
// Memory is what an older iPhone runs out of. The recogniser takes one fixed 328 MB block before anything is downloaded, the
// model goes straight into it one 24 MB part at a time, and no second copy is held.
const PARTS = 7, PART = 24e6, SIZE = 145458015, NAME = i => `https://raw.githubusercontent.com/gamu666/rise/70cbd600f869cde207997e1b2f199183038b8df1/duut/a/mn-${i}.bin`, KEY = 'mn-small-q4-1', V = '?v=3';
const lengthOf = i => Math.min(PART, SIZE - i * PART);
// The 145 MB of model parts stay in that one commit, kept off the main branch so the site and its clones stay small.
let voice = null;
const fail = (stage, e) => Object.assign(new Error(`${stage}: ${e?.name || ''} ${e?.message || e || ''}`.slice(0, 160)), { stage });

// The downloaded model is kept in this browser, so that it is fetched only once.
const store = () => new Promise(done => {
  try { const r = indexedDB.open('voice-model', 1); r.onupgradeneeded = () => r.result.createObjectStore('parts'); r.onsuccess = () => done(r.result); r.onerror = r.onblocked = () => done(null); } catch { done(null); }
});
const ask = (db, mode, run) => new Promise(done => {
  if (!db) return done(null);
  try { const t = db.transaction('parts', mode), q = run(t.objectStore('parts')); t.oncomplete = () => done(q.result ?? null); t.onerror = t.onabort = () => done(null); } catch { done(null); }
});
async function kept(db, i) {
  let b = await ask(db, 'readonly', s => s.get(KEY + i));
  if (b instanceof Blob) { try { b = await b.arrayBuffer(); } catch { return null; } } // the first version kept blobs
  return b?.byteLength === lengthOf(i) ? new Uint8Array(b) : null;
}

async function part(i, onBytes) {
  for (let tries = 0; ; tries++) {
    let got = 0, timer; const stop = new AbortController(), alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 30000); };
    try {
      alive();
      const res = await fetch(NAME(i), { signal: stop.signal }); if (!res.ok) throw new Error('HTTP ' + res.status);
      const all = new Uint8Array(lengthOf(i)), reader = res.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; alive(); all.set(value, got); got += value.length; onBytes(value.length); }
      if (got !== all.length) throw new Error('length ' + got);
      clearTimeout(timer); return all;
    } catch (e) { clearTimeout(timer); onBytes(-got); if (tries === 3) throw fail('net', e); await new Promise(r => setTimeout(r, 1500 * (tries + 1))); }
  }
}

async function load() {
  // mn-head.bin holds every small read of the model file; the big tensors are only noted here and filled in below.
  const big = [], get = async f => { const res = await fetch(f); if (!res.ok) throw new Error('HTTP ' + res.status); return new Uint8Array(await res.arrayBuffer()); }; let head, small, now, at = 0, read = 0, got = 0, ready;
  try { [head, small] = await Promise.all([get('a/mn-head.bin'), get('a/ear.bin')]); importScripts('voice.js' + V); } catch (e) { throw fail('net', e); }
  try {
    ready = await Voice({
      locateFile: f => f + V,
      readModel(out, size) {
        if (now === small) { const n = Math.min(size, small.length - got); ready.HEAPU8.set(small.subarray(got, got + n), out); got += n; return n; }
        const n = Math.min(size, SIZE - at);
        if (n >= 65536) big.push([out, at, n]); else { ready.HEAPU8.set(head.subarray(read, read + n), out); read += n; }
        at += n; return n;
      },
      modelEnd: () => now === small ? got >= small.length : at >= SIZE,
      preRun: [m => { ready = m; }],
    });
    if (!ready._voice_load() || at !== SIZE) throw new Error('model ' + at);
    now = small; if (!ready._voice_vad_load()) throw new Error('detector ' + got); // the voice detector is a small file of its own
  } catch (e) { throw fail('start', e); }
  head = small = now = null;
  const db = await store(); let bytes = 0, told = -1;
  const tell = n => { bytes += n; const p = Math.floor(bytes / SIZE * 100); if (p !== told) postMessage({ type: 'loading', part: Math.max(0, Math.min(99, told = p)) }); };
  for (let i = 0; i < PARTS; i++) {
    let b = await kept(db, i);
    if (b) tell(b.length); else { b = await part(i, tell); await ask(db, 'readwrite', s => s.put(b.buffer, KEY + i)); }
    const from = i * PART, to = from + b.length;
    for (const [out, start, n] of big) {
      const a = Math.max(from, start), z = Math.min(to, start + n);
      if (a < z) ready.HEAPU8.set(b.subarray(a - from, z - from), out + a - start);
    }
  }
  db?.close(); voice = ready;
}

// ───── one recording: pieces come in as the microphone gives them, and are made into 16 kHz here
// Sounds above 8 kHz are filtered out first: the browser's own conversion folds them back over the speech.
const TICK = 512, LONGEST = 20, REST = 1.6; // samples per answer of the voice detector; seconds
let rec = null;
function start(rate) { const step = rate / 16000; rec = { step, half: 16 * Math.max(1, step), cut: Math.min(1, 1 / step) * .94, raw: new Float32Array(0), base: 0, out: new Float32Array(LONGEST * 16000 + 32000), n: 0, asked: 0, peak: 0, sure: 0, likely: 0, quiet: 0, told: false }; }
function take(piece, end) {
  const r = rec, raw = new Float32Array(r.raw.length + piece.length); raw.set(r.raw); raw.set(piece, r.raw.length);
  const have = r.base + raw.length;
  for (; r.n < r.out.length; r.n++) {
    const c = r.n * r.step; if (end ? c > have - 1 : c + r.half > have - 1) break;
    const a = Math.max(r.base, Math.ceil(c - r.half)), z = Math.min(have - 1, Math.floor(c + r.half)); let s = 0, all = 0;
    for (let j = a; j <= z; j++) { const d = j - c, y = Math.PI * d * r.cut, k = (y ? Math.sin(y) / y : 1) * (.5 + .5 * Math.cos(Math.PI * d / r.half)); s += raw[j - r.base] * k; all += k; }
    const v = s / all; r.out[r.n] = v; r.peak = Math.max(r.peak, Math.abs(v));
  }
  const keep = Math.max(r.base, Math.floor(r.n * r.step - r.half) - 1); r.raw = raw.slice(keep - r.base); r.base = keep;
}
const louder = peak => Math.min(20, .7 / Math.max(peak, 1e-4));
// The chance of speech in every 32 ms of x.
function talk(x, first) {
  const at = voice._malloc(x.length * 4); voice.HEAPF32.set(x, at >> 2);
  const p = voice._voice_talk(at, x.length, first ? 1 : 0), all = p ? voice.HEAPF32.slice(p >> 2, (p >> 2) + x.length / TICK) : new Float32Array(0); voice._free(at); return all;
}
// While the microphone is open: tells when the person has finished, whatever other sound goes on.
function follow() {
  const r = rec, n = Math.floor((r.n - r.asked) / TICK) * TICK; if (r.told || n < TICK * 6) return;
  const up = louder(r.peak), tick = TICK / 16000;
  for (const p of talk(r.out.slice(r.asked, r.asked + n).map(v => v * up), !r.asked)) { if (p > .8) r.sure += tick; if (p > .5) { r.likely += tick; r.quiet = 0; } else r.quiet += tick; }
  r.asked += n; const secs = r.n / 16000;
  if (secs > LONGEST || (spoke(r) ? r.quiet > REST : secs > 8)) { r.told = true; postMessage({ type: 'enough' }); }
}
const spoke = r => r.sure >= .12 || r.likely >= .25;
// Only what a person said is turned into text: other sound before and after is cut away, and sound without speech gives nothing.
function said() {
  const r = rec; take(new Float32Array(0), true); rec = null;
  const all = r.out.subarray(0, Math.floor(r.n / TICK) * TICK); if (all.length < TICK * 8 || r.peak < .002) return null;
  const up = louder(r.peak), p = talk(all.map(v => v * up), true), tick = TICK / 16000, sum = most => p.reduce((s, v) => s + (v > most ? tick : 0), 0), found = { sure: sum(.8), likely: sum(.5) };
  if (!spoke(found)) return null;
  const a = p.findIndex(v => v > .5), z = p.findLastIndex(v => v > .5), x = r.out.slice(Math.max(0, a * TICK - 6400), Math.min(r.n, (z + 1) * TICK + 8000)), loud = louder(x.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  return { pcm: x.map(v => v * loud), talk: found.likely };
}

let loading = null;
onmessage = async ({ data }) => {
  try {
    if (data.type === 'start') return start(data.rate);
    if (data.type === 'sound') { if (rec) { take(data.x, false); follow(); } return; }
    if (data.type === 'drop') { rec = null; return; }
    await (loading ??= load()); if (data.type === 'load') return postMessage({ type: 'ready' });
    const began = Date.now(), got = said(); if (!got) return postMessage({ type: 'heard', text: '', talk: 0 });
    const pcm = got.pcm, at = voice._malloc(pcm.length * 4); voice.HEAPF32.set(pcm, at >> 2);
    const window50 = Math.min(1072, Math.max(600, Math.ceil(pcm.length / 320) + 300)); // a tighter window loses three times as many words
    const out = voice._voice_hear(at, pcm.length, window50); voice._free(at);
    postMessage({ type: 'heard', text: out ? voice.UTF8ToString(out).trim() : '', sure: voice._voice_sure(), talk: got.talk, took: Date.now() - began });
  } catch (e) { if (!voice) loading = null; rec = null; postMessage({ type: 'failed', stage: e?.stage || 'hear', why: String(e?.message || e) }); }
};
