// @vitest-environment node
/**
 * tinyasr-dictation.test.ts — офлайн-диктовка Windows на tinyasr (WASM):
 * выбор языка, склейка событий в текст, оркестрация воркера (инициализация,
 * модель, транскрибация, ошибки/таймаут/повторное создание воркера).
 */
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TINYASR_LANGS,
  TINYASR_MAX_TEXT_LENGTH,
  isTinyAsrSupported,
  resetTinyAsrForTests,
  tinyAsrEventsToText,
  tinyAsrLangCode,
  transcribeTinyAsrPcm,
} from '../tinyasr-dictation';

interface FakeWorker extends Worker {
  sent: Array<{ msg: Record<string, unknown>; transfer?: Transferable[] }>;
  terminated: boolean;
}

type Responder = (msg: Record<string, unknown>, worker: FakeWorker) => void;

function makeWorkerFactory(responder: Responder) {
  const workers: FakeWorker[] = [];
  const factory = vi.fn((url: string) => {
    const worker = {
      url,
      sent: [],
      terminated: false,
      onmessage: null as ((event: { data: unknown }) => void) | null,
      onerror: null as (() => void) | null,
      postMessage(msg: Record<string, unknown>, transfer?: Transferable[]) {
        worker.sent.push({ msg, transfer });
        setTimeout(() => responder(msg, worker), 0);
      },
      terminate() {
        worker.terminated = true;
      },
      emit(data: unknown) {
        worker.onmessage?.({ data });
      },
    };
    workers.push(worker);
    return worker as unknown as FakeWorker;
  });
  return { factory, workers };
}

function fakeFetch(
  overrides: Record<string, { ok?: boolean; status?: number; bytes?: Uint8Array; text?: string }> = {},
) {
  const gz = (text: string) => gzipSync(Buffer.from(text, 'utf8'));
  const defaults: Record<string, { ok?: boolean; status?: number; bytes?: Uint8Array; text?: string }> = {
    'http://test.local/tinyasr/tinyasr-worker.js': { text: '/* worker */' },
    'http://test.local/tinyasr/tinyasr-relaxed.wasm': { bytes: new Uint8Array([1, 2, 3]) },
    'http://test.local/tinyasr/tinyasr.wasm': { bytes: new Uint8Array([0, 97, 115, 109]) },
    'http://test.local/tinyasr/silero_vad.onnx.gz': { bytes: new Uint8Array(gz('vad-bytes')) },
    'http://test.local/tinyasr/en-ru-uk.tzf.gz': { bytes: new Uint8Array(gz('model-bytes')) },
    ...overrides,
  };
  return vi.fn(async (url: string) => {
    const entry = defaults[url];
    if (!entry) {
      return { ok: false, status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) };
    }
    return {
      ok: entry.ok !== false,
      status: entry.status ?? (entry.ok === false ? 500 : 200),
      text: async () => entry.text ?? '',
      arrayBuffer: async () =>
        entry.bytes
          ? entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength)
          : new ArrayBuffer(0),
    };
  }) as unknown as typeof fetch;
}

const pcm = (length = 1600) => new Float32Array(length).fill(0.01);

afterEach(() => {
  resetTinyAsrForTests();
});

describe('tinyasr-dictation: чистые функции', () => {
  it('tinyAsrLangCode: ru/en/uk по базе языка, иначе локаль (ru/en)', () => {
    expect(TINYASR_LANGS).toEqual(['ru', 'en', 'uk']);
    expect(tinyAsrLangCode('ru-RU', 'en')).toBe('ru');
    expect(tinyAsrLangCode('en-US', 'ru')).toBe('en');
    expect(tinyAsrLangCode('uk_UA', 'ru')).toBe('uk');
    expect(tinyAsrLangCode('de-DE', 'en')).toBe('en');
    expect(tinyAsrLangCode('de-DE', 'ru')).toBe('ru');
    expect(tinyAsrLangCode(undefined, 'ru')).toBe('ru');
    expect(tinyAsrLangCode('', 'en')).toBe('en');
    expect(tinyAsrLangCode('  RU-ru ', 'en')).toBe('ru');
  });

  it('tinyAsrEventsToText: commit/replace/partial, пробелы по join, переводы строк, мусор', () => {
    const events = [
      { type: 'commit', words: [{ text: 'Привет' }, { text: ',', join: true }, { text: 'мир' }] },
      { type: 'partial', open: [{ text: 'игнор' }] },
      { type: 'commit', words: [{ text: '!' }, { text: '\n' }, { text: 'Вторая' }, { text: 'строка' }] },
      { type: 'replace', words: [{ text: 'Итог' }, { text: '\n\n' }, { text: 'абзац' }] },
    ];
    expect(tinyAsrEventsToText(events)).toBe('Итог\nабзац');
    expect(tinyAsrEventsToText(null)).toBe('');
    expect(tinyAsrEventsToText('bad')).toBe('');
    expect(tinyAsrEventsToText([{ type: 'commit', words: [null, 1, { text: 42 }, { text: 'ok' }] }])).toBe('ok');
    expect(tinyAsrEventsToText([{ type: 'commit', words: [{ text: 'слово' }, { text: 'слово2' }] }])).toBe(
      'слово слово2',
    );
    expect(tinyAsrEventsToText([{ type: 'commit', words: [{ text: 'a' }, { text: 'b', join: true }] }])).toBe('ab');
    const long = tinyAsrEventsToText([
      { type: 'commit', words: Array.from({ length: 5000 }, () => ({ text: 'оченьдлинноеслово' })) },
    ]);
    expect(long.length).toBeLessThanOrEqual(TINYASR_MAX_TEXT_LENGTH);
  });

  it('isTinyAsrSupported: в Node без Worker — false, не бросает', () => {
    expect(typeof isTinyAsrSupported()).toBe('boolean');
    expect(isTinyAsrSupported()).toBe(false);
  });
});

describe('tinyasr-dictation: оркестрация воркера', () => {
  const baseUrl = 'http://test.local/index.html';

  it('успешное распознавание: init → model → transcribe, текст из событий', async () => {
    const { factory, workers } = makeWorkerFactory((msg, worker) => {
      if (msg.type === 'init') worker.emit({ type: 'ready' });
      else if (msg.type === 'model') worker.emit({ type: 'loaded', ms: 1 });
      else if (msg.type === 'transcribe') {
        worker.emit({
          type: 'result',
          id: msg.id,
          events: [{ type: 'commit', words: [{ text: 'Проверка' }, { text: 'связи' }] }],
        });
      }
    });
    const fetchImpl = fakeFetch();
    const res = await transcribeTinyAsrPcm(pcm(), 'ru-RU', { baseUrl, fetchImpl, workerFactory: factory });
    expect(res).toEqual({ ok: true, text: 'Проверка связи', error: '', engine: 'tinyasr' });
    expect(factory).toHaveBeenCalledTimes(1);
    expect((factory.mock.calls[0] as unknown[])[0]).toBe('http://test.local/tinyasr/tinyasr-worker.js');
    const sent = workers[0].sent.map((s) => s.msg);
    expect(sent.map((m) => m.type)).toEqual(['init', 'model', 'transcribe']);
    expect(sent[2].lang).toBe('ru');
    expect(sent[2].pcm).toBeInstanceOf(Float32Array);
    expect(sent[2].pcm).toHaveLength(1600);
    // адаптер не должен пересоздавать воркер и повторно грузить модель
    const second = await transcribeTinyAsrPcm(pcm(900), 'en-US', { baseUrl, fetchImpl, workerFactory: factory });
    expect(second.ok).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(workers[0].sent.filter((s) => s.msg.type === 'model')).toHaveLength(1);
    expect(workers[0].sent[workers[0].sent.length - 1].msg.lang).toBe('en');
  });

  it('пустой результат — ok:true с пустым текстом (вызывающий код скажет «ничего не расслышал»)', async () => {
    const { factory } = makeWorkerFactory((msg, worker) => {
      if (msg.type === 'init') worker.emit({ type: 'ready' });
      else if (msg.type === 'model') worker.emit({ type: 'loaded' });
      else if (msg.type === 'transcribe') worker.emit({ type: 'result', id: msg.id, events: [] });
    });
    const res = await transcribeTinyAsrPcm(pcm(), 'ru-RU', { baseUrl, fetchImpl: fakeFetch(), workerFactory: factory });
    expect(res).toEqual({ ok: true, text: '', error: '', engine: 'tinyasr' });
  });

  it('ошибка движка — ok:false, воркер пересоздаётся при следующем вызове', async () => {
    let calls = 0;
    const { factory, workers } = makeWorkerFactory((msg, worker) => {
      if (msg.type === 'init') worker.emit({ type: 'ready' });
      else if (msg.type === 'model') worker.emit({ type: 'loaded' });
      else if (msg.type === 'transcribe') {
        calls += 1;
        if (calls === 1) worker.emit({ type: 'error', id: msg.id, text: 'boom' });
        else worker.emit({ type: 'result', id: msg.id, events: [{ type: 'commit', words: [{ text: 'ок' }] }] });
      }
    });
    const fetchImpl = fakeFetch();
    const bad = await transcribeTinyAsrPcm(pcm(), 'ru-RU', { baseUrl, fetchImpl, workerFactory: factory });
    expect(bad).toEqual({ ok: false, text: '', error: 'boom', engine: '' });
    expect(workers[0].terminated).toBe(true);
    const good = await transcribeTinyAsrPcm(pcm(), 'ru-RU', { baseUrl, fetchImpl, workerFactory: factory });
    expect(good).toEqual({ ok: true, text: 'ок', error: '', engine: 'tinyasr' });
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('нет модели/ассета — ok:false без зависания, воркер завершается', async () => {
    const { factory, workers } = makeWorkerFactory((msg, worker) => {
      if (msg.type === 'init') worker.emit({ type: 'ready' });
      else if (msg.type === 'model') worker.emit({ type: 'loaded' });
    });
    const fetchImpl = fakeFetch({
      'http://test.local/tinyasr/en-ru-uk.tzf.gz': { ok: false, status: 404 },
    });
    const res = await transcribeTinyAsrPcm(pcm(), 'ru-RU', { baseUrl, fetchImpl, workerFactory: factory });
    expect(res.ok).toBe(false);
    expect(res.engine).toBe('');
    expect(res.error).toContain('404');
    expect(workers[0].terminated).toBe(true);
  });

  it('слишком короткое аудио — ok:false без запуска воркера', async () => {
    const { factory } = makeWorkerFactory(() => {});
    const res = await transcribeTinyAsrPcm(new Float32Array(100), 'ru-RU', {
      baseUrl,
      fetchImpl: fakeFetch(),
      workerFactory: factory,
    });
    expect(res.ok).toBe(false);
    expect(factory).not.toHaveBeenCalled();
  });

  it('зависшая загрузка модели — таймаут инициализации (ok:false), воркер завершается', async () => {
    const { factory, workers } = makeWorkerFactory((msg, worker) => {
      if (msg.type === 'init') worker.emit({ type: 'ready' });
    });
    const baseFetch = fakeFetch();
    const hangingFetch = vi.fn(async (url: string) => {
      if (url.endsWith('en-ru-uk.tzf.gz')) return new Promise(() => {});
      return baseFetch(url as never);
    });
    const res = await transcribeTinyAsrPcm(pcm(), 'ru-RU', {
      baseUrl,
      fetchImpl: hangingFetch as unknown as typeof fetch,
      workerFactory: factory,
      timeoutMs: 40,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/таймаут/);
    expect(res.engine).toBe('');
    expect(workers[0].terminated).toBe(true);
  });

  it('таймаут распознавания — ok:false и сброс воркера', async () => {
    const { factory, workers } = makeWorkerFactory((msg, worker) => {
      if (msg.type === 'init') worker.emit({ type: 'ready' });
      else if (msg.type === 'model') worker.emit({ type: 'loaded' });
      // transcribe — молчит
    });
    const res = await transcribeTinyAsrPcm(pcm(), 'ru-RU', {
      baseUrl,
      fetchImpl: fakeFetch(),
      workerFactory: factory,
      timeoutMs: 40,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/время/);
    expect(workers[0].terminated).toBe(true);
  });
});
