/**
 * desktop-dictation.test.ts — диктовка Windows-версии:
 *  • чистые помощники: WAV PCM16, ресемплинг 16 кГц, base64, тексты ошибок;
 *  • поток start/stop с подменёнными getUserMedia/AudioContext и мостом
 *    `window.heDesktop.recognizeSpeech` (jsdom не умеет Web Audio).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  desktopDictationError,
  downsampleTo16k,
  encodeWavPcm16,
  startDesktopDictation,
} from '../desktop-dictation';

const tiny = vi.hoisted(() => ({
  supported: false,
  calls: [] as Array<{ pcm: Float32Array; lang?: string; locale?: string }>,
  result: { ok: true, text: '', error: '', engine: 'tinyasr' as const },
  impl: null as null | ((pcm: Float32Array, lang?: string) => Promise<unknown>),
}));

vi.mock('../tinyasr-dictation', () => ({
  isTinyAsrSupported: () => tiny.supported,
  transcribeTinyAsrPcm: async (pcm: Float32Array, lang?: string, opts?: { locale?: 'ru' | 'en' }) => {
    tiny.calls.push({ pcm, lang, locale: opts?.locale });
    if (tiny.impl) return tiny.impl(pcm, lang);
    return tiny.result;
  },
}));

const flush = async () => {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

const deleteMediaDevices = () => {
  try {
    delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  } catch {
    /* ignore */
  }
};

const deleteBridge = () => {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
};

interface DesktopBridgeStub {
  recognizeSpeech: ReturnType<typeof vi.fn>;
}

function installBridge(recognizeSpeech: (wavBase64: string, lang?: string) => Promise<unknown>): DesktopBridgeStub {
  const stub: DesktopBridgeStub = { recognizeSpeech: vi.fn(recognizeSpeech) };
  (window as unknown as { heDesktop?: unknown }).heDesktop = {
    isDesktop: true,
    recognizeSpeech: stub.recognizeSpeech,
  };
  return stub;
}

interface AudioEnv {
  getUserMedia: ReturnType<typeof vi.fn>;
  trackStop: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  emit: (data: Float32Array) => void;
}

function installAudio(sampleRate = 48000): AudioEnv {
  const trackStop = vi.fn();
  const stream = { getTracks: () => [{ stop: trackStop }] };
  const getUserMedia = vi.fn(async () => stream);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  let processor: {
    onaudioprocess: ((e: { inputBuffer: { getChannelData: (ch: number) => Float32Array } }) => void) | null;
    connect: () => void;
    disconnect: () => void;
  } | null = null;
  const close = vi.fn(async () => {});
  class FakeAudioContext {
    sampleRate = sampleRate;
    state = 'running';
    destination = {};
    resume = vi.fn(async () => {});
    createMediaStreamSource() {
      return { connect: () => {}, disconnect: () => {} };
    }
    createScriptProcessor() {
      processor = { onaudioprocess: null, connect: () => {}, disconnect: () => {} };
      return processor;
    }
    close = close;
  }
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return {
    getUserMedia,
    trackStop,
    close,
    emit: (data: Float32Array) => {
      processor?.onaudioprocess?.({ inputBuffer: { getChannelData: () => data } });
    },
  };
}

/** Запускает диктовку с заданным ответом моста, скармливает 1 с звука и ждёт финиша. */
async function runSession(
  bridgeResult: unknown | (() => Promise<unknown>),
  options: { samples?: number; locale?: 'ru' | 'en'; sampleRate?: number } = {},
) {
  const audio = installAudio(options.sampleRate ?? 48000);
  const recognize = vi.fn(
    typeof bridgeResult === 'function' ? (bridgeResult as () => Promise<unknown>) : async () => bridgeResult,
  );
  installBridge(recognize as (wavBase64: string, lang?: string) => Promise<unknown>);
  const texts: Array<{ text: string; final: boolean }> = [];
  const errors: string[] = [];
  const codes: string[] = [];
  const ended = vi.fn();
  const session = await startDesktopDictation({
    lang: 'ru-RU',
    locale: options.locale ?? 'ru',
    onText: (text, final) => texts.push({ text, final }),
    onError: (message) => errors.push(message),
    onErrorCode: (code) => codes.push(code),
    onEnd: ended,
  });
  if (session) {
    audio.emit(new Float32Array(options.samples ?? 48000).fill(0.25));
    session.stop();
    await flush();
  }
  return { audio, recognize, texts, errors, codes, ended, session };
}

beforeEach(() => {
  deleteMediaDevices();
  deleteBridge();
  vi.unstubAllGlobals();
  tiny.supported = false;
  tiny.calls = [];
  tiny.impl = null;
  tiny.result = { ok: true, text: '', error: '', engine: 'tinyasr' };
});

afterEach(() => {
  deleteMediaDevices();
  deleteBridge();
  vi.unstubAllGlobals();
});

describe('encodeWavPcm16', () => {
  it('пишет корректный RIFF/WAVE-заголовок и PCM little-endian', () => {
    const samples = Int16Array.from([0, 1, -1, 32767, -32768]);
    const wav = encodeWavPcm16(samples, 16000);
    expect(wav.length).toBe(44 + samples.length * 2);
    const text = (start: number, len: number) => String.fromCharCode(...wav.subarray(start, start + len));
    expect(text(0, 4)).toBe('RIFF');
    expect(text(8, 4)).toBe('WAVE');
    expect(text(12, 4)).toBe('fmt ');
    expect(text(36, 4)).toBe('data');
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
    // little-endian: 1 = 01 00, -1 = FF FF, 32767 = FF 7F, -32768 = 00 80.
    expect(Array.from(wav.subarray(44, 54))).toEqual([0, 0, 1, 0, 255, 255, 255, 127, 0, 128]);
  });

  it('пустой буфер — валидный заголовок без данных', () => {
    const wav = encodeWavPcm16(new Int16Array(0), 44100);
    expect(wav.length).toBe(44);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(view.getUint32(4, true)).toBe(36);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(28, true)).toBe(88200);
    expect(view.getUint32(40, true)).toBe(0);
  });
});

describe('downsampleTo16k', () => {
  it('пустой вход или неположительная частота — пустой Int16Array', () => {
    expect(downsampleTo16k(new Float32Array(0), 48000)).toHaveLength(0);
    expect(downsampleTo16k(new Float32Array(100), 0)).toHaveLength(0);
    expect(downsampleTo16k(new Float32Array(100), -48000)).toHaveLength(0);
    expect(downsampleTo16k(new Float32Array(100), Number.NaN)).toHaveLength(0);
  });

  it('48 кГц → 16 кГц: длина в 3 раза меньше, амплитуда сохраняется', () => {
    const out = downsampleTo16k(new Float32Array(48000).fill(0.5), 48000);
    expect(out).toHaveLength(16000);
    expect(out[0]).toBe(16384);
    expect(out[15999]).toBe(16384);
  });

  it('линейная интерполяция между отсчётами', () => {
    const out = downsampleTo16k(Float32Array.from([0, 0.5, 1]), 24000);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(24575);
  });

  it('клампит [-1, 1] и превращает NaN в тишину', () => {
    const out = downsampleTo16k(Float32Array.from([2, -2, Number.NaN, 1, -1]), 16000);
    expect(Array.from(out)).toEqual([32767, -32768, 0, 32767, -32768]);
  });
});

describe('bytesToBase64', () => {
  it('кодирует с паддингом и пустой буфер', () => {
    expect(bytesToBase64(new Uint8Array(0))).toBe('');
    expect(bytesToBase64(Uint8Array.from([72, 105]))).toBe('SGk=');
    expect(bytesToBase64(Uint8Array.from([0, 1, 2, 3]))).toBe('AAECAw==');
    expect(bytesToBase64(Uint8Array.from([255, 254, 253]))).toBe('//79');
  });

  it('большой буфер кодируется без переполнения стека', () => {
    const bytes = new Uint8Array(200_003);
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = i % 251;
    const b64 = bytesToBase64(bytes);
    const nodeBuffer = (
      globalThis as unknown as { Buffer: { from: (b: Uint8Array) => { toString: (enc: string) => string } } }
    ).Buffer;
    expect(b64).toBe(nodeBuffer.from(bytes).toString('base64'));
  });
});

describe('desktopDictationError', () => {
  const codes = [
    'no-recognizer',
    'no-permission',
    'no-microphone',
    'too-short',
    'no-speech',
    'recognition-failed',
    'timeout',
    'unavailable',
  ];

  it('каждый код даёт осмысленный текст на RU и EN', () => {
    for (const code of codes) {
      const ru = desktopDictationError(code, 'ru');
      const en = desktopDictationError(code, 'en');
      expect(ru.length).toBeGreaterThan(10);
      expect(en.length).toBeGreaterThan(10);
      expect(ru).not.toBe(en);
    }
  });

  it('no-recognizer называет распознаватель речи Windows и путь в Параметры', () => {
    const ru = desktopDictationError('no-recognizer', 'ru');
    expect(ru).toContain('Распознаватель речи Windows');
    expect(ru).toContain('Время и язык');
    expect(ru).toContain('Речь');
    const en = desktopDictationError('no-recognizer', 'en');
    expect(en).toContain('Windows speech recognizer');
    expect(en).toContain('Time & Language');
    expect(en).toContain('Speech');
  });

  it('ошибки микрофона, записи и моста объясняют причину', () => {
    expect(desktopDictationError('no-permission', 'ru')).toContain('Микрофон запрещён');
    expect(desktopDictationError('no-permission', 'en')).toContain('Microphone access is blocked');
    expect(desktopDictationError('no-microphone', 'ru')).toContain('Микрофон не найден');
    expect(desktopDictationError('too-short', 'ru')).toContain('короткая');
    expect(desktopDictationError('recognition-failed', 'ru')).toContain('Не удалось распознать');
    expect(desktopDictationError('timeout', 'ru')).toContain('не ответил');
    expect(desktopDictationError('unavailable', 'ru')).toContain('не подключён');
    expect(desktopDictationError('unavailable', 'en')).toContain('unavailable');
    expect(desktopDictationError('no-speech', 'ru')).toBe(
      'Ничего не расслышал. Попробуйте ещё раз, ближе к микрофону.',
    );
    expect(desktopDictationError('no-speech', 'en')).toBe('Nothing heard. Try again, closer to the microphone.');
  });

  it('неизвестный код — общий текст, а не пустая строка', () => {
    expect(desktopDictationError('weird', 'ru')).toContain('Распознавание прервалось');
    expect(desktopDictationError('weird', 'en')).toContain('Recognition was interrupted');
  });
});

describe('startDesktopDictation', () => {
  it('пишет WAV 16 кГц, отправляет в мост и отдаёт финальный текст', async () => {
    const run = await runSession({ ok: true, text: 'колено беречь', error: '' });
    expect(run.session).not.toBeNull();
    expect(run.audio.getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(run.recognize).toHaveBeenCalledTimes(1);
    const [b64, lang] = run.recognize.mock.calls[0] as [string, string];
    expect(lang).toBe('ru-RU');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.subarray(8, 12))).toBe('WAVE');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint32(40, true)).toBe(16000 * 2);
    expect(bytes.length).toBe(44 + 16000 * 2);
    // 0.25 → round(0.25 * 32767) = 8192.
    expect(view.getInt16(44, true)).toBe(8192);
    expect(run.texts).toEqual([{ text: 'колено беречь', final: true }]);
    expect(run.errors).toEqual([]);
    expect(run.ended).toHaveBeenCalledTimes(1);
    expect(run.audio.trackStop).toHaveBeenCalled();
    expect(run.audio.close).toHaveBeenCalled();
  });

  it('двойной stop() вызывает распознавание один раз', async () => {
    const audio = installAudio(48000);
    const bridge = installBridge(async () => ({ ok: true, text: 'раз', error: '' }));
    const ended = vi.fn();
    const session = await startDesktopDictation({
      onText: () => {},
      onError: () => {},
      onEnd: ended,
    });
    audio.emit(new Float32Array(48000).fill(0.25));
    session?.stop();
    session?.stop();
    await flush();
    // Повторный stop() уже после завершения тоже ничего не делает.
    session?.stop();
    await flush();
    expect(bridge.recognizeSpeech).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('слишком короткая запись — too-short без вызова распознавания', async () => {
    const run = await runSession({ ok: true, text: 'x', error: '' }, { samples: 4800 });
    expect(run.session).not.toBeNull();
    expect(run.recognize).not.toHaveBeenCalled();
    expect(run.codes).toEqual(['too-short']);
    expect(run.errors).toEqual([desktopDictationError('too-short', 'ru')]);
    expect(run.texts).toEqual([]);
    expect(run.ended).toHaveBeenCalledTimes(1);
  });

  it('пустой текст распознавания — no-speech, onText не вызывается', async () => {
    for (const text of ['', '   ']) {
      const run = await runSession({ ok: true, text, error: '' });
      expect(run.codes).toEqual(['no-speech']);
      expect(run.errors).toEqual([desktopDictationError('no-speech', 'ru')]);
      expect(run.texts).toEqual([]);
      expect(run.ended).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
    }
    const runEn = await runSession({ ok: true, text: '', error: '' }, { locale: 'en' });
    expect(runEn.codes).toEqual(['no-speech']);
    expect(runEn.errors).toEqual([desktopDictationError('no-speech', 'en')]);
    expect(runEn.ended).toHaveBeenCalledTimes(1);
  });

  it('ошибки моста переводятся в понятные коды', async () => {
    const cases: Array<[string, string]> = [
      ['timeout', 'timeout'],
      ['no-recognizer', 'no-recognizer'],
      ['no-speech', 'no-speech'],
      ['only-windows', 'unavailable'],
      ['recognition-failed', 'recognition-failed'],
    ];
    for (const [raw, expected] of cases) {
      const run = await runSession({ ok: false, text: '', error: raw });
      expect(run.codes).toEqual([expected]);
      expect(run.errors).toEqual([desktopDictationError(expected, 'ru')]);
      expect(run.ended).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
    }
  });

  it('мост вернул null — честное unavailable', async () => {
    const run = await runSession(null);
    expect(run.codes).toEqual(['unavailable']);
    expect(run.errors).toEqual([desktopDictationError('unavailable', 'ru')]);
    expect(run.ended).toHaveBeenCalledTimes(1);
  });

  it('отказ в микрофоне — no-permission, null, без onEnd', async () => {
    const denied = new Error('denied');
    (denied as { name?: string }).name = 'NotAllowedError';
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => Promise.reject(denied)) },
    });
    vi.stubGlobal('AudioContext', class FakeAudioContext {});
    const errors: string[] = [];
    const codes: string[] = [];
    const ended = vi.fn();
    const session = await startDesktopDictation({
      locale: 'en',
      onText: () => {},
      onError: (message) => errors.push(message),
      onErrorCode: (code) => codes.push(code),
      onEnd: ended,
    });
    expect(session).toBeNull();
    expect(codes).toEqual(['no-permission']);
    expect(errors).toEqual([desktopDictationError('no-permission', 'en')]);
    expect(ended).not.toHaveBeenCalled();
  });

  it('нет микрофона — no-microphone', async () => {
    const missing = new Error('missing');
    (missing as { name?: string }).name = 'NotFoundError';
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => Promise.reject(missing)) },
    });
    vi.stubGlobal('AudioContext', class FakeAudioContext {});
    const errors: string[] = [];
    const codes: string[] = [];
    const session = await startDesktopDictation({
      onText: () => {},
      onError: (message) => errors.push(message),
      onErrorCode: (code) => codes.push(code),
      onEnd: () => {},
    });
    expect(session).toBeNull();
    expect(codes).toEqual(['no-microphone']);
    expect(errors).toEqual([desktopDictationError('no-microphone', 'ru')]);
  });

  it('нет mediaDevices или AudioContext — unavailable, а не исключение', async () => {
    deleteMediaDevices();
    const codes: string[] = [];
    expect(
      await startDesktopDictation({
        onText: () => {},
        onError: () => {},
        onErrorCode: (code) => codes.push(code),
        onEnd: () => {},
      }),
    ).toBeNull();
    expect(codes).toEqual(['unavailable']);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    });
    vi.stubGlobal('AudioContext', undefined);
    const codes2: string[] = [];
    expect(
      await startDesktopDictation({
        onText: () => {},
        onError: () => {},
        onErrorCode: (code) => codes2.push(code),
        onEnd: () => {},
      }),
    ).toBeNull();
    expect(codes2).toEqual(['unavailable']);
  });
});

describe('desktop-dictation: встроенный tinyasr (офлайн WASM) и фолбэк на Windows', () => {
  it('tinyasr доступен: текст берётся из него, системный мост не вызывается', async () => {
    tiny.supported = true;
    tiny.result = { ok: true, text: 'Привет мир', error: '', engine: 'tinyasr' };
    const run = await runSession({ ok: true, text: 'системный' }, { samples: 48000, locale: 'ru' });
    expect(tiny.calls).toHaveLength(1);
    expect(tiny.calls[0].lang).toBe('ru-RU');
    expect(tiny.calls[0].locale).toBe('ru');
    expect(tiny.calls[0].pcm).toBeInstanceOf(Float32Array);
    expect(tiny.calls[0].pcm.length).toBe(16000);
    expect(run.recognize).not.toHaveBeenCalled();
    expect(run.texts).toEqual([{ text: 'Привет мир', final: true }]);
    expect(run.errors).toEqual([]);
    expect(run.ended).toHaveBeenCalledTimes(1);
  });

  it('tinyasr вернул пустой текст — no-speech без обращения к Windows', async () => {
    tiny.supported = true;
    tiny.result = { ok: true, text: '   ', error: '', engine: 'tinyasr' };
    const run = await runSession({ ok: true, text: 'системный' });
    expect(run.recognize).not.toHaveBeenCalled();
    expect(run.codes).toEqual(['no-speech']);
    expect(run.errors[0]).toContain('Ничего не расслышал');
    expect(run.texts).toEqual([]);
  });

  it('tinyasr недоступен/ошибка — откат на системный распознаватель Windows', async () => {
    tiny.supported = true;
    tiny.impl = async () => ({ ok: false, text: '', error: 'нет модели', engine: '' });
    const run = await runSession({ ok: true, text: 'системный текст' });
    expect(tiny.calls).toHaveLength(1);
    expect(run.recognize).toHaveBeenCalledTimes(1);
    expect(run.texts).toEqual([{ text: 'системный текст', final: true }]);
    expect(run.errors).toEqual([]);
    expect(run.ended).toHaveBeenCalledTimes(1);
  });
});
