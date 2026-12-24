// Listens on the phone itself: turns recorded Mongolian speech into text without sending the sound anywhere.
// Model: whisper-small-mn-v3 by Blgn94 (Apache-2.0), run with whisper.cpp (MIT). Runs as a Web Worker.
const PARTS = 7, SIZE = 145458015, NAME = i => `https://raw.githubusercontent.com/gamu666/rise/70cbd600f869cde207997e1b2f199183038b8df1/duut/a/mn-${i}.bin`, KEY = 'mn-small-q4-1';
// The 145 MB of model parts stay in that one commit, kept off the main branch so the site and its clones stay small.
let voice = null;

// The downloaded model is kept in this browser, so that it is fetched only once.
const store = () => new Promise(done => {
  try { const r = indexedDB.open('voice-model', 1); r.onupgradeneeded = () => r.result.createObjectStore('parts'); r.onsuccess = () => done(r.result); r.onerror = r.onblocked = () => done(null); } catch { done(null); }
});
const ask = (db, mode, run) => new Promise(done => {
  if (!db) return done(null);
  try { const t = db.transaction('parts', mode), q = run(t.objectStore('parts')); t.oncomplete = () => done(q.result ?? null); t.onerror = t.onabort = () => done(null); } catch { done(null); }
});

async function part(i, onBytes) {
  for (let tries = 0; ; tries++) {
    let got = 0;
    try {
      const res = await fetch(NAME(i)); if (!res.ok) throw new Error('HTTP ' + res.status);
      const chunks = [], reader = res.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes(value.length); }
      return new Blob(chunks);
    } catch (e) { onBytes(-got); if (tries === 2) throw e; await new Promise(r => setTimeout(r, 1500)); }
  }
}

async function load() {
  const db = await store(), blobs = []; let bytes = 0, told = -1;
  const tell = n => { bytes += n; const p = Math.floor(bytes / SIZE * 100); if (p !== told) postMessage({ type: 'loading', part: Math.max(0, Math.min(99, told = p)) }); };
  for (let i = 0; i < PARTS; i++) {
    let b = await ask(db, 'readonly', s => s.get(KEY + i));
    if (b?.size) tell(b.size); else { b = await part(i, tell); await ask(db, 'readwrite', s => s.put(b, KEY + i)); }
    blobs.push(b);
  }
  if (blobs.reduce((n, b) => n + b.size, 0) !== SIZE) { await ask(db, 'readwrite', s => s.clear()); throw new Error('size'); }
  const file = new Blob(blobs), files = new FileReaderSync(), STEP = 4e6; let at = 0, from = 0, piece = new Uint8Array(0);
  importScripts('voice.js');
  voice = await Voice({
    locateFile: f => f,
    readModel(out, size) {
      let put = 0;
      while (put < size && at < SIZE) {
        if (at >= from + piece.length) { from = at; piece = new Uint8Array(files.readAsArrayBuffer(file.slice(from, from + STEP))); }
        const some = piece.subarray(at - from, at - from + size - put);
        voice.HEAPU8.set(some, out + put); put += some.length; at += some.length;
      }
      return put;
    },
    modelEnd: () => at >= SIZE,
    preRun: [m => { voice = m; }],
  });
  if (!voice._voice_load()) throw new Error('model');
  piece = null;
}

let ready = null;
onmessage = async ({ data }) => {
  try {
    await (ready ??= load()); if (data.type === 'load') return postMessage({ type: 'ready' });
    const pcm = data.pcm, at = voice._malloc(pcm.length * 4); voice.HEAPF32.set(pcm, at >> 2);
    const began = Date.now(), window50 = Math.min(1500, Math.max(300, Math.ceil(pcm.length / 320) + 64));
    const out = voice._voice_hear(at, pcm.length, window50); voice._free(at);
    postMessage({ type: 'heard', id: data.id, text: out ? voice.UTF8ToString(out).trim() : '', took: Date.now() - began });
  } catch (e) { if (!voice) ready = null; postMessage({ type: 'failed', id: data.id, why: String(e?.message || e) }); }
};
