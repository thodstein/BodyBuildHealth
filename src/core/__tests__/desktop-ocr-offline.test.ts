/**
 * desktop-ocr-offline.test.ts — Windows desktop (Electron, app://) ведёт себя
 * как локальный хост: серверные ./api/ocr-* не вызываются, tesseract получает
 * native-like попытки (-lstm ядро и local-direct запасным механизмом), фото
 * бланка/еды доводится до результата оффлайн.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../app-platform', () => ({
  isNativeApp: () => false,
  isCapacitorNative: () => false,
  isDesktopApp: () => true,
}));

const createWorker = vi.fn();
vi.mock('tesseract.js', () => ({ createWorker: (...args: any[]) => createWorker(...args) }));

import { processUploadedFile } from '../ocr-engine';
import { resetOcrLangProbeCache } from '../../engines/ocr-assets';

const okWorker = () => ({
  setParameters: async () => {},
  recognize: async () => ({
    data: { text: 'ИНВИТРО\nАЛТ 35 Е/л 0-41\nГлюкоза 5,4 ммоль/л 3,9-5,5\nКреатинин 92 мкмоль/л 62-106' },
  }),
  terminate: async () => {},
});

describe('Windows desktop: офлайн-OCR без серверных ./api', () => {
  let originalFetch: typeof fetch;
  let cobDescriptor: PropertyDescriptor | undefined;
  let fetchCalls: string[];

  beforeEach(() => {
    fetchCalls = [];
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: any) => {
      fetchCalls.push(String(input));
      throw new TypeError('offline desktop test');
    }) as any;
    // jsdom не декодирует изображения: без стабов молчат до 15с-таймаутов.
    vi.stubGlobal('createImageBitmap', undefined);
    cobDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    if (cobDescriptor) Object.defineProperty(URL, 'createObjectURL', { ...cobDescriptor, value: undefined });
    createWorker.mockReset();
    resetOcrLangProbeCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
    if (cobDescriptor) Object.defineProperty(URL, 'createObjectURL', cobDescriptor);
    resetOcrLangProbeCache();
  });

  it('фото бланка распознаётся локально: /api/ocr-* не вызывается, ядро -lstm', async () => {
    createWorker.mockImplementation(async () => okWorker());
    const file = new File(['x'.repeat(64)], 'lab-photo.jpg', { type: 'image/jpeg' });
    const result = await processUploadedFile(file, { purpose: 'labs' });

    expect(fetchCalls.some((url) => /\/api\//.test(url))).toBe(false);
    expect(createWorker).toHaveBeenCalled();
    expect((createWorker.mock.calls[0][2] as any).corePath).toMatch(
      /\/tesseract\/core\/tesseract-core-lstm\.wasm\.js$/,
    );
    expect(result.labs.map((l) => l.code)).toEqual(expect.arrayContaining(['ALT', 'GLU', 'CREATININE']));
    expect(result.warnings.join(' ')).toMatch(/оффлайн/i);
  });

  it('при отказе Blob-воркера desktop пробует local-direct и доходит до маркеров', async () => {
    createWorker.mockImplementation(async (...args: any[]) => {
      if (args[2]?.workerBlobURL !== false) throw new Error('Failed to fetch worker script');
      return okWorker();
    });
    const file = new File(['x'.repeat(64)], 'lab-photo.jpg', { type: 'image/jpeg' });
    const result = await processUploadedFile(file, { purpose: 'labs' });

    expect(createWorker.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(createWorker.mock.calls[0][2]).toMatchObject({ workerBlobURL: true });
    const flags = createWorker.mock.calls.map((c) => c[2]?.workerBlobURL);
    expect(flags).toContain(false);
    expect(createWorker.mock.calls.every((c) => /tesseract-core-lstm\.wasm\.js$/.test(String(c[2]?.corePath)))).toBe(
      true,
    );
    expect(result.labs.map((l) => l.code)).toEqual(expect.arrayContaining(['ALT', 'GLU']));
  });
});
