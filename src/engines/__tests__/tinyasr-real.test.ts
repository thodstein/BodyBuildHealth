// @vitest-environment node
/**
 * tinyasr-real.test.ts — реальный прогон встроенного офлайн-движка tinyasr:
 * настоящие wasm/модель/VAD из public/tinyasr/, воркер через node:worker_threads
 * (тот же public/tinyasr/tinyasr-worker.js, что и в Electron). Проверяет, что
 * движок загружается, модель читается и инференс отрабатывает без ошибок.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetTinyAsrForTests, transcribeTinyAsrPcm } from '../tinyasr-dictation';

const root = path.resolve(__dirname, '..', '..', '..');
const assetDir = path.join(root, 'public', 'tinyasr');
const hasAssets =
  existsSync(path.join(assetDir, 'tinyasr.wasm')) &&
  existsSync(path.join(assetDir, 'en-ru-uk.tzf.gz')) &&
  existsSync(path.join(assetDir, 'silero_vad.onnx.gz')) &&
  existsSync(path.join(assetDir, 'tinyasr-worker.js'));

function fileBuffer(fileName: string): Buffer {
  const buf = readFileSync(path.join(assetDir, fileName));
  return Buffer.from(buf);
}

function fileFetch() {
  return vi.fn(async (url: string) => {
    const name = String(url).split('/tinyasr/')[1] || '';
    if (!name || !existsSync(path.join(assetDir, name))) {
      return { ok: false, status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) };
    }
    if (name.endsWith('.js')) {
      const text = readFileSync(path.join(assetDir, name), 'utf8');
      return { ok: true, status: 200, text: async () => text, arrayBuffer: async () => new ArrayBuffer(0) };
    }
    const bytes = fileBuffer(name);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { ok: true, status: 200, text: async () => '', arrayBuffer: async () => ab };
  }) as unknown as typeof fetch;
}

function nodeWorkerFactory() {
  const workerPath = path.join(assetDir, 'tinyasr-worker.js');
  const boot = `
    const { parentPort } = require('node:worker_threads');
    const fs = require('node:fs');
    globalThis.self = globalThis;
    globalThis.postMessage = (m) => parentPort.postMessage(m);
    parentPort.on('message', (data) => {
      if (typeof globalThis.onmessage === 'function') globalThis.onmessage({ data });
    });
    (0, eval)(fs.readFileSync(${JSON.stringify(workerPath)}, 'utf8'));
  `;
  return (): Worker => {
    const nodeWorker = new NodeWorker(boot, { eval: true });
    const adapter = {
      onmessage: null as ((event: { data: unknown }) => void) | null,
      onerror: null as (() => void) | null,
      postMessage(msg: unknown, transfer?: Transferable[]) {
        nodeWorker.postMessage(msg, transfer as never);
      },
      terminate() {
        void nodeWorker.terminate();
      },
    };
    nodeWorker.on('message', (data) => adapter.onmessage?.({ data }));
    nodeWorker.on('error', () => adapter.onerror?.());
    return adapter as unknown as Worker;
  };
}

afterEach(() => {
  resetTinyAsrForTests();
});

describe.skipIf(!hasAssets)('tinyasr: реальный WASM + модель en-ru-uk', () => {
  it('загружает wasm/VAD/модель и обрабатывает 1 с тишины без ошибок (пустой текст)', async () => {
    const fetchImpl = fileFetch();
    const res = await transcribeTinyAsrPcm(new Float32Array(16000), 'ru-RU', {
      baseUrl: 'http://local/index.html',
      fetchImpl,
      workerFactory: nodeWorkerFactory(),
      timeoutMs: 90000,
    });
    expect(res.engine).toBe('tinyasr');
    expect(res.ok).toBe(true);
    expect(res.error).toBe('');
    expect(res.text).toBe('');
    // ассеты действительно запрашивались из public/tinyasr
    const urls = (fetchImpl.mock.calls as Array<[string]>).map((c) => c[0]);
    expect(urls.some((u) => u.endsWith('/tinyasr/tinyasr-relaxed.wasm') || u.endsWith('/tinyasr/tinyasr.wasm'))).toBe(
      true,
    );
    expect(urls.some((u) => u.endsWith('/tinyasr/en-ru-uk.tzf.gz'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/tinyasr/silero_vad.onnx.gz'))).toBe(true);
  }, 120000);
});
