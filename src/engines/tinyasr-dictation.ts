/**
 * tinyasr-dictation.ts — офлайн-распознавание речи для диктовки Windows-версии
 * (Electron) на движке tinyasr (WebAssembly, GPL-3.0-or-later + исключение для
 * магазинов приложений; см. public/tinyasr/NOTICE.md, LICENSE).
 *
 * Ассеты (wasm, worker, модель en-ru-uk ~33 МБ gzip, Silero VAD) лежат в
 * public/tinyasr/ и упаковываются в приложение: распознавание работает без
 * сети и без языкового пакета «Речь Windows». Модель и wasm загружаются один
 * раз в Web Worker и держатся в памяти; main-поток только передаёт PCM.
 *
 * Контракт: `transcribeTinyAsrPcm(pcm16k, lang, options)` принимает Float32
 * PCM 16 кГц моно и возвращает `{ ok, text, error, engine }`, никогда не
 * бросает. При любой ошибке (нет ассетов/воркера/таймаут) — `ok:false`, чтобы
 * вызывающий код мог откатиться на системный распознаватель Windows.
 */

import { isDesktopApp } from '../core/app-platform';

export const TINYASR_LANGS = ['ru', 'en', 'uk'] as const;
export type TinyAsrLang = (typeof TINYASR_LANGS)[number];

export const TINYASR_ASSET_DIR = 'tinyasr/';
export const TINYASR_MAX_TEXT_LENGTH = 20000;
const TINYASR_INIT_TIMEOUT_MS = 45000;
const TINYASR_TRANSCRIBE_TIMEOUT_MS = 90000;

export interface TinyAsrResult {
  ok: boolean;
  text: string;
  error: string;
  engine: 'tinyasr' | '';
}

export interface TinyAsrOptions {
  locale?: 'ru' | 'en';
  /** Базовый URL приложения (по умолчанию document.baseURI). */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  workerFactory?: (workerUrl: string) => Worker;
  timeoutMs?: number;
}

/** Доступен ли движок в текущем окружении (desktop + нужные Web API). */
export function isTinyAsrSupported(): boolean {
  try {
    return (
      isDesktopApp() &&
      typeof WebAssembly !== 'undefined' &&
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof DecompressionStream !== 'undefined' &&
      typeof TextDecoder !== 'undefined'
    );
  } catch {
    return false;
  }
}

/** Язык запроса → код языка модели en-ru-uk (ru|en|uk) с фолбэком по локали. */
export function tinyAsrLangCode(requested: string | undefined, locale: 'ru' | 'en' = 'ru'): TinyAsrLang {
  const base = String(requested || '')
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  if (base === 'ru' || base === 'en' || base === 'uk') return base;
  return locale === 'en' ? 'en' : 'ru';
}

interface TinyAsrWord {
  text?: unknown;
  join?: unknown;
}

function wordsFromEvents(events: unknown): TinyAsrWord[] {
  const words: TinyAsrWord[] = [];
  if (!Array.isArray(events)) return words;
  for (const raw of events) {
    if (!raw || typeof raw !== 'object') continue;
    const event = raw as { type?: unknown; words?: unknown };
    if (event.type === 'commit' && Array.isArray(event.words)) {
      for (const w of event.words) if (w && typeof w === 'object') words.push(w as TinyAsrWord);
    } else if (event.type === 'replace' && Array.isArray(event.words)) {
      words.length = 0;
      for (const w of event.words) if (w && typeof w === 'object') words.push(w as TinyAsrWord);
    }
  }
  return words;
}

/**
 * События tinyasr (`commit`/`replace`/`partial`) → итоговый текст: слова
 * склеиваются с пробелом, если у слова нет флага `join`; токены перевода
 * строки дают `\n`. Мусор игнорируется, длина ограничена.
 */
export function tinyAsrEventsToText(events: unknown): string {
  const words = wordsFromEvents(events);
  let text = '';
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const raw = typeof w.text === 'string' ? w.text : '';
    if (!raw) continue;
    if (raw === '\n' || raw === '\n\n') {
      if (text && !text.endsWith('\n')) text += '\n';
      continue;
    }
    if (i > 0 && w.join !== true && text && !text.endsWith('\n')) text += ' ';
    text += raw;
    if (text.length >= TINYASR_MAX_TEXT_LENGTH) break;
  }
  return text
    .replace(/[ \t]+\n/g, '\n')
    .trim()
    .slice(0, TINYASR_MAX_TEXT_LENGTH);
}

function assetUrl(name: string, baseUrl: string): string {
  return new URL(`${TINYASR_ASSET_DIR}${name}`, baseUrl).href;
}

async function fetchBytes(url: string, fetchImpl: typeof fetch): Promise<ArrayBuffer> {
  const res = await fetchImpl(url);
  if (!res || !res.ok) throw new Error(`Не удалось загрузить ${url}: ${res ? res.status : 'network'}`);
  return res.arrayBuffer();
}

/** Ограничивает ожидание промиса (зависшая загрузка/распаковка не вешает диктовку). */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function gunzipBytes(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream недоступен');
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface TinyAsrWorkerState {
  worker: Worker;
  nextId: number;
  pending: Map<string, PendingRequest>;
  blobUrl: string;
}

let workerState: TinyAsrWorkerState | null = null;
let enginePromise: Promise<TinyAsrWorkerState> | null = null;

function rejectAll(state: TinyAsrWorkerState, message: string): void {
  for (const [, pending] of state.pending) {
    clearTimeout(pending.timer);
    pending.reject(new Error(message));
  }
  state.pending.clear();
}

function disposeWorker(state: TinyAsrWorkerState | null): void {
  if (!state) return;
  try {
    state.worker.terminate();
  } catch {
    /* воркер уже завершён */
  }
  try {
    if (state.blobUrl) URL.revokeObjectURL(state.blobUrl);
  } catch {
    /* ignore */
  }
  rejectAll(state, 'tinyasr worker остановлен');
  if (workerState === state) workerState = null;
}

function waitFor<T>(state: TinyAsrWorkerState, key: string, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      state.pending.delete(key);
      reject(new Error('tinyasr: превышено время ожидания'));
    }, timeoutMs);
    state.pending.set(key, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value as T);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
      timer,
    });
  });
}

async function initEngine(options: TinyAsrOptions): Promise<TinyAsrWorkerState> {
  const baseUrl =
    options.baseUrl ||
    (typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : typeof location !== 'undefined'
        ? location.href
        : 'http://localhost/');
  const fetchImpl = options.fetchImpl || fetch;
  const workerUrl = assetUrl('tinyasr-worker.js', baseUrl);
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : TINYASR_INIT_TIMEOUT_MS;

  // Скрипт воркера грузим через fetch (проверяем наличие ассета и не зависим
  // от путей app://) и запускаем из blob: URL (CSP worker-src blob: разрешён).
  let worker: Worker;
  let blobUrl = '';
  if (options.workerFactory) {
    worker = options.workerFactory(workerUrl);
  } else {
    const scriptResponse = await withTimeout(fetchImpl(workerUrl), timeoutMs, 'tinyasr: таймаут загрузки воркера');
    if (!scriptResponse || !scriptResponse.ok) {
      throw new Error(`tinyasr: нет воркера (${scriptResponse ? scriptResponse.status : 'network'})`);
    }
    const scriptText = await scriptResponse.text();
    blobUrl = URL.createObjectURL(new Blob([scriptText], { type: 'text/javascript' }));
    worker = new Worker(blobUrl);
  }

  const state: TinyAsrWorkerState = { worker, nextId: 1, pending: new Map(), blobUrl };
  worker.onmessage = (event: MessageEvent) => {
    const data = (event?.data || {}) as Record<string, unknown>;
    const type = data.type;
    const settle = (key: string, fn: (pending: PendingRequest) => void) => {
      const pending = state.pending.get(key);
      if (!pending) return false;
      state.pending.delete(key);
      fn(pending);
      return true;
    };
    if (type === 'ready') {
      settle('ready', (pending) => pending.resolve(true));
      return;
    }
    if (type === 'loaded') {
      settle('loaded', (pending) => pending.resolve(true));
      return;
    }
    if (type === 'result') {
      settle(`id:${Number(data.id)}`, (pending) => pending.resolve(data.events));
      return;
    }
    if (type === 'error') {
      const message = typeof data.text === 'string' ? data.text : 'tinyasr: ошибка движка';
      if (typeof data.id === 'number') {
        if (settle(`id:${Number(data.id)}`, (pending) => pending.reject(new Error(message)))) return;
      }
      rejectAll(state, message);
    }
  };
  worker.onerror = () => {
    rejectAll(state, 'tinyasr: ошибка воркера');
  };

  try {
    const [wasmRelaxed, wasmPlain] = await withTimeout(
      Promise.all([
        fetchBytes(assetUrl('tinyasr-relaxed.wasm', baseUrl), fetchImpl).catch(() => null),
        fetchBytes(assetUrl('tinyasr.wasm', baseUrl), fetchImpl).catch(() => null),
      ]),
      timeoutMs,
      'tinyasr: таймаут загрузки wasm',
    );
    const wasmBytes = wasmRelaxed && WebAssembly.validate(wasmRelaxed) ? wasmRelaxed : wasmPlain;
    if (!wasmBytes) throw new Error('tinyasr: не найден wasm движка');
    const [vadGz, modelGz] = await withTimeout(
      Promise.all([
        fetchBytes(assetUrl('silero_vad.onnx.gz', baseUrl), fetchImpl),
        fetchBytes(assetUrl('en-ru-uk.tzf.gz', baseUrl), fetchImpl),
      ]),
      timeoutMs,
      'tinyasr: таймаут загрузки модели',
    );
    const [vad, model] = await withTimeout(
      Promise.all([gunzipBytes(vadGz), gunzipBytes(modelGz)]),
      timeoutMs,
      'tinyasr: таймаут распаковки модели',
    );

    const ready = waitFor<boolean>(state, 'ready', timeoutMs);
    worker.postMessage({ type: 'init', wasm: wasmBytes, vad }, [wasmBytes, vad]);
    await ready;

    const loaded = waitFor<boolean>(state, 'loaded', timeoutMs);
    worker.postMessage({ type: 'model', buf: model }, [model]);
    await loaded;
    return state;
  } catch (error) {
    disposeWorker(state);
    throw error;
  }
}

function ensureEngine(options: TinyAsrOptions): Promise<TinyAsrWorkerState> {
  if (workerState) return Promise.resolve(workerState);
  if (!enginePromise) {
    enginePromise = initEngine(options)
      .then((state) => {
        workerState = state;
        return state;
      })
      .finally(() => {
        enginePromise = null;
      });
  }
  return enginePromise;
}

/** Сброс воркера (тесты/освобождение памяти при смене профиля). */
export function resetTinyAsrForTests(): void {
  disposeWorker(workerState);
  workerState = null;
  enginePromise = null;
}

/**
 * Распознать Float32 PCM 16 кГц моно. Никогда не бросает; при ошибке
 * `ok:false` — вызывающий код может откатиться на системный распознаватель.
 */
export async function transcribeTinyAsrPcm(
  pcm: Float32Array,
  requestedLang?: string,
  options: TinyAsrOptions = {},
): Promise<TinyAsrResult> {
  let state: TinyAsrWorkerState | null = null;
  try {
    if (!pcm || pcm.length < 800) {
      return { ok: false, text: '', error: 'tinyasr: слишком короткое аудио', engine: '' };
    }
    state = await ensureEngine(options);
    const lang = tinyAsrLangCode(requestedLang, options.locale);
    const copy = new Float32Array(pcm.length);
    copy.set(pcm);
    const id = state.nextId;
    state.nextId += 1;
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : TINYASR_TRANSCRIBE_TIMEOUT_MS;
    const key = `id:${id}`;
    const pending = waitFor<unknown>(state, key, timeoutMs);
    try {
      state.worker.postMessage({ type: 'transcribe', id, pcm: copy, lang }, [copy.buffer]);
    } catch (error) {
      const entry = state.pending.get(key);
      if (entry) {
        state.pending.delete(key);
        clearTimeout(entry.timer);
        entry.reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
    const events = await pending;
    return { ok: true, text: tinyAsrEventsToText(events), error: '', engine: 'tinyasr' };
  } catch (error) {
    // Сбрасываем только свой (сломанный) воркер: если параллельный вызов уже
    // создал новый, его enginePromise/воркер не трогаем.
    if (state && workerState === state) resetTinyAsrForTests();
    return {
      ok: false,
      text: '',
      error: String((error as { message?: unknown })?.message ?? error),
      engine: '',
    };
  }
}
