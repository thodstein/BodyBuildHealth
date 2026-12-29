'use strict';
// tinyasr Web Worker (single-threaded WebAssembly).
// Derived from dkaraush/tinyasr web/index.html (GPL-3.0-or-later, see LICENSE/LICENSE-EXCEPTION.md).
// Protocol:
//   { type: 'init', wasm: ArrayBuffer, vad: ArrayBuffer } -> { type: 'ready' }
//   { type: 'model', buf: ArrayBuffer }                   -> { type: 'loaded', ms }
//   { type: 'transcribe', id, pcm: Float32Array, lang }   -> { type: 'result', id, events }
//   errors                                                -> { type: 'error', id?, text }

let x = null;
let M = 0;
let vad = null;

const mem = () => new Uint8Array(x.memory.buffer);

function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e += 1;
  return new TextDecoder().decode(m.slice(p, e));
}

function put(b) {
  const p = x.tinyasr_alloc(b.length);
  mem().set(b, p);
  return [p, b.length];
}

function cstr(s) {
  return put(new TextEncoder().encode(String(s) + '\0'));
}

function free(pair) {
  x.tinyasr_dealloc(pair[0], pair[1]);
}

function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(x.memory.buffer, p, a.length).set(a);
  try {
    return f(p);
  } finally {
    x.tinyasr_dealloc(p, a.length * 4);
  }
}

function loadModel(buf) {
  if (M) return;
  const a = put(new Uint8Array(buf));
  const v = put(vad);
  const err = x.tinyasr_alloc(256);
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a);
  free(v);
  const e = str(err);
  x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(e || 'tinyasr: could not load model');
  M = m;
}

function parseJson(raw) {
  const s = str(raw);
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// File mode (chunked sliding-window second pass) — точнее и быстрее потоковой
// сессии на записях: tinyasr_file_next() отдаёт JSON-массив слов.
function transcribe(pcm, lang) {
  if (!M) throw new Error('tinyasr: model is not loaded');
  const l = cstr(lang || '');
  const err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const f = x.tinyasr_file_new(M, l[0], 1, err, 512);
  const e = str(err);
  free(l);
  x.tinyasr_dealloc(err, 512);
  if (!f) throw new Error(e || 'tinyasr: could not start recognition');
  const events = [];
  const drain = () => {
    for (let r; (r = x.tinyasr_file_next(f));) {
      const parsed = parseJson(r);
      const list = Array.isArray(parsed) ? parsed : [];
      if (!list.length) continue;
      if (list[0] && typeof list[0].type === 'string') {
        for (const ev of list) {
          if (ev.type === 'commit' && Array.isArray(ev.words)) events.push({ type: 'commit', words: ev.words });
          else if (ev.type === 'replace' && Array.isArray(ev.words)) events.push({ type: 'replace', words: ev.words });
        }
      } else {
        events.push({ type: 'commit', words: list });
      }
    }
  };
  const CHUNK = 16000;
  for (let off = 0; off < pcm.length; off += CHUNK) {
    const chunk = pcm.subarray(off, Math.min(off + CHUNK, pcm.length));
    withPcm(chunk, (ptr) => x.tinyasr_file_push(f, ptr, chunk.length));
    drain();
  }
  x.tinyasr_file_finish(f);
  drain();
  try {
    x.tinyasr_file_free(f);
  } catch {
    /* ignore */
  }
  return events;
}

self.onmessage = function onMessage(ev) {
  const m = ev.data || {};
  try {
    if (m.type === 'init') {
      vad = new Uint8Array(m.vad);
      const instance = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), {
        env: { now: () => performance.now() / 1000 },
      });
      x = instance.exports;
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'model') {
      const t = performance.now();
      loadModel(m.buf);
      self.postMessage({ type: 'loaded', ms: performance.now() - t });
    } else if (m.type === 'transcribe') {
      const events = transcribe(m.pcm, m.lang);
      self.postMessage({ type: 'result', id: m.id, events });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, text: String((err && err.stack) || err) });
  }
};
