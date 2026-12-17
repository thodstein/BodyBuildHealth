/**
 * profile-avatar-robustness.test.ts — надёжность чтения/обработки фото (W5-C).
 *
 * Проверяет: FileReader timeout/abort/error снимает обработчики и таймер;
 * Image-загрузчик при таймауте/ошибке чистит обработчики и src, а settled не
 * даёт позднему onload повторить settle; следующий вызов после сбоя работает.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FILE_READ_TIMEOUT_MS,
  IMAGE_LOAD_TIMEOUT_MS,
  compressAvatarDataUrl,
  readFileAsDataUrl,
} from '../screens/ProfileScreen_v2/profile-avatar';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const ORIGINAL_GET_CONTEXT = HTMLCanvasElement.prototype.getContext;
const ORIGINAL_TO_DATA_URL = HTMLCanvasElement.prototype.toDataURL;

class FakeFileReader {
  static instances: FakeFileReader[] = [];
  static failRead = false;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onloadend: (() => void) | null = null;
  result: string | null = null;
  readAsDataURL = vi.fn(() => {
    if (FakeFileReader.failRead) throw new Error('boom');
  });
  abort = vi.fn(() => {
    this.onabort?.();
  });
  constructor() {
    FakeFileReader.instances.push(this);
  }
}

const makeFile = () => new File([new Uint8Array([1, 2, 3])], 'avatar.png', { type: 'image/png' });

const stubCanvas = (ctx: Record<string, unknown>, toDataURL: (type?: string) => string) => {
  HTMLCanvasElement.prototype.getContext = vi.fn(
    () => ctx as unknown as CanvasRenderingContext2D,
  ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(toDataURL) as unknown as typeof HTMLCanvasElement.prototype.toDataURL;
};

beforeEach(() => {
  FakeFileReader.instances = [];
  FakeFileReader.failRead = false;
});

afterEach(() => {
  vi.useRealTimers();
  HTMLCanvasElement.prototype.getContext = ORIGINAL_GET_CONTEXT;
  HTMLCanvasElement.prototype.toDataURL = ORIGINAL_TO_DATA_URL;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('profile-avatar — надёжность FileReader', () => {
  it('успешное чтение: снимает обработчики и таймер', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('FileReader', FakeFileReader as unknown as typeof FileReader);
    const promise = readFileAsDataUrl(makeFile());
    const reader = FakeFileReader.instances[0];
    expect(reader.readAsDataURL).toHaveBeenCalledTimes(1);
    reader.result = TINY_PNG;
    reader.onload?.();
    await expect(promise).resolves.toBe(TINY_PNG);
    expect(reader.onload).toBeNull();
    expect(reader.onerror).toBeNull();
    expect(reader.onabort).toBeNull();
    expect(reader.onloadend).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('таймаут: отклоняет, зовёт abort и снимает обработчики', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('FileReader', FakeFileReader as unknown as typeof FileReader);
    const promise = readFileAsDataUrl(makeFile());
    const assertion = expect(promise).rejects.toThrow(/истекло время ожидания/);
    const reader = FakeFileReader.instances[0];
    vi.advanceTimersByTime(FILE_READ_TIMEOUT_MS);
    await assertion;
    expect(reader.abort).toHaveBeenCalledTimes(1);
    expect(reader.onload).toBeNull();
    expect(reader.onerror).toBeNull();
    expect(reader.onabort).toBeNull();
    expect(reader.onloadend).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('onabort/onerror: отклоняет, снимает обработчики и таймер', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('FileReader', FakeFileReader as unknown as typeof FileReader);

    for (const event of ['onabort', 'onerror'] as const) {
      const promise = readFileAsDataUrl(makeFile());
      const assertion = expect(promise).rejects.toThrow(/Не удалось прочитать файл/);
      const reader = FakeFileReader.instances[FakeFileReader.instances.length - 1];
      reader[event]?.();
      await assertion;
      expect(reader.onload).toBeNull();
      expect(reader.onerror).toBeNull();
      expect(reader.onabort).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it('readAsDataURL бросает синхронно: отклоняет и снимает обработчики/таймер', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('FileReader', FakeFileReader as unknown as typeof FileReader);
    FakeFileReader.failRead = true;
    const promise = readFileAsDataUrl(makeFile());
    const assertion = expect(promise).rejects.toThrow(/Не удалось прочитать файл/);
    const reader = FakeFileReader.instances[0];
    await assertion;
    expect(reader.onload).toBeNull();
    expect(reader.onerror).toBeNull();
    expect(reader.onabort).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('profile-avatar — загрузчик изображения', () => {
  it('таймаут: отклоняет, снимает обработчики и очищает src; поздний onload игнорируется; следующий вызов работает', async () => {
    class HangingImage {
      static instances: HangingImage[] = [];
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 512;
      naturalHeight = 512;
      width = 512;
      height = 512;
      src = '';
      constructor() {
        HangingImage.instances.push(this);
      }
    }
    vi.stubGlobal('Image', HangingImage as unknown as typeof Image);
    const ctx = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    stubCanvas(ctx, () => 'data:image/webp;base64,AAAA');

    vi.useFakeTimers();
    const promise = compressAvatarDataUrl(TINY_PNG);
    const assertion = expect(promise).rejects.toThrow(/Не удалось обработать фото/);
    const img = HangingImage.instances[0];
    expect(img).toBeDefined();
    expect(img.src).toBe(TINY_PNG);
    const lateOnload = img.onload;
    expect(lateOnload).not.toBeNull();

    vi.advanceTimersByTime(IMAGE_LOAD_TIMEOUT_MS);
    await assertion;
    expect(img.onload).toBeNull();
    expect(img.onerror).toBeNull();
    expect(img.src).toBe('');
    expect(vi.getTimerCount()).toBe(0);
    // Поздний колбэк после settled ничего не ломает и не запускает отрисовку.
    expect(() => lateOnload?.()).not.toThrow();
    expect(ctx.drawImage).not.toHaveBeenCalled();

    // Следующий вызов после сброса не залипает на settled/старом таймере.
    class LoadingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 512;
      naturalHeight = 512;
      width = 512;
      height = 512;
      set src(_value: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('Image', LoadingImage as unknown as typeof Image);
    stubCanvas(ctx, (type?: string) => (type === 'image/jpeg' ? 'data:image/jpeg;base64,AAAA' : 'data:,'));
    await expect(compressAvatarDataUrl(TINY_PNG)).resolves.toBe('data:image/jpeg;base64,AAAA');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ошибка декодирования: отклоняет, снимает обработчики и очищает src', async () => {
    class ErrorImage {
      static instances: ErrorImage[] = [];
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 512;
      naturalHeight = 512;
      width = 512;
      height = 512;
      private _src = '';
      get src() {
        return this._src;
      }
      set src(value: string) {
        this._src = value;
        if (value) this.onerror?.();
      }
      constructor() {
        ErrorImage.instances.push(this);
      }
    }
    vi.stubGlobal('Image', ErrorImage as unknown as typeof Image);
    const ctx = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    stubCanvas(ctx, () => 'data:image/webp;base64,AAAA');

    await expect(compressAvatarDataUrl(TINY_PNG)).rejects.toThrow(/Не удалось прочитать изображение/);
    const img = ErrorImage.instances[0];
    expect(img.onload).toBeNull();
    expect(img.onerror).toBeNull();
    expect(img.src).toBe('');
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });
});
