// Listens on the phone itself: turns recorded Mongolian speech into text without sending the sound anywhere.
// Model: whisper-small-mn-v3 by Blgn94 (Apache-2.0), run with whisper.cpp (MIT). Runs as a Web Worker.
// Memory is what an older iPhone runs out of. The recogniser takes one fixed 320 MB block before anything is downloaded, the
// model goes straight into it one 24 MB part at a time, and no second copy is held.
const PARTS = 7, PART = 24e6, SIZE = 145458015, NAME = i => `https://raw.githubusercontent.com/gamu666/rise/70cbd600f869cde207997e1b2f199183038b8df1/duut/a/mn-${i}.bin`, KEY = 'mn-small-q4-1', V = '?v=2';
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
  const big = []; let head, at = 0, read = 0, ready;
  try { const res = await fetch('a/mn-head.bin'); if (!res.ok) throw new Error('HTTP ' + res.status); head = new Uint8Array(await res.arrayBuffer()); importScripts('voice.js' + V); } catch (e) { throw fail('net', e); }
  try {
    ready = await Voice({
      locateFile: f => f + V,
      readModel(out, size) {
        const n = Math.min(size, SIZE - at);
        if (n >= 65536) big.push([out, at, n]); else { ready.HEAPU8.set(head.subarray(read, read + n), out); read += n; }
        at += n; return n;
      },
      modelEnd: () => at >= SIZE,
      preRun: [m => { ready = m; }],
    });
    if (!ready._voice_load() || at !== SIZE) throw new Error('model ' + at);
  } catch (e) { throw fail('start', e); }
  head = null;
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

let loading = null;
onmessage = async ({ data }) => {
  try {
    await (loading ??= load()); if (data.type === 'load') return postMessage({ type: 'ready' });
    const pcm = data.pcm, at = voice._malloc(pcm.length * 4); voice.HEAPF32.set(pcm, at >> 2);
    const began = Date.now(), window50 = Math.min(1072, Math.max(600, Math.ceil(pcm.length / 320) + 300)); // a tighter window loses three times as many words
    const out = voice._voice_hear(at, pcm.length, window50); voice._free(at);
    postMessage({ type: 'heard', id: data.id, text: out ? voice.UTF8ToString(out).trim() : '', took: Date.now() - began });
  } catch (e) { if (!voice) loading = null; postMessage({ type: 'failed', id: data.id, stage: e?.stage || 'hear', why: String(e?.message || e) }); }
};
