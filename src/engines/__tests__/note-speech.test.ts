/**
 * note-speech.test.ts — единый вход диктовки и озвучки.
 *
 * Проверяем порядок выбора: нативный мост APK → web-API → «недоступно».
 * Особенно важен третий случай: там, где ничего нет, функции обязаны вернуть
 * false/null, чтобы UI сказал словами, а не показал кнопку-пустышку.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  native: false,
  desktop: false,
  tinyAsr: false,
  desktopCaps: null as null | { ok: boolean; recognizers: Array<{ culture: string; name: string }>; error: string },
  desktopStartCalls: [] as Array<Record<string, any>>,
  desktopStops: 0,
  desktopStartFails: false,
  recognition: false,
  synthesis: false,
  subs: {} as Record<string, Array<(data: unknown) => void>>,
  started: 0,
  stopped: 0,
  spoken: [] as string[],
  speakStarts: 0,
}));

vi.mock('../../core/app-platform', () => ({
  isCapacitorNative: () => h.native,
  isDesktopApp: () => h.desktop,
}));

vi.mock('../../core/desktop-bridge', () => ({
  desktopGetSpeechCapabilities: async () => h.desktopCaps,
}));

vi.mock('../tinyasr-dictation', () => ({
  isTinyAsrSupported: () => h.tinyAsr,
}));

vi.mock('../desktop-dictation', () => ({
  startDesktopDictation: async (opts: {
    lang?: string;
    locale?: 'ru' | 'en';
    onText: (text: string, final: boolean) => void;
    onError: (message: string) => void;
    onErrorCode?: (code: string) => void;
    onEnd: () => void;
  }) => {
    h.desktopStartCalls.push(opts);
    if (h.desktopStartFails) {
      opts.onErrorCode?.('no-permission');
      opts.onError('Микрофон запрещён (desktop)');
      return null;
    }
    return {
      stop: () => {
        h.desktopStops += 1;
        opts.onEnd();
      },
    };
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable: () => true },
  registerPlugin: () => ({
    capabilities: async () => ({ recognition: h.recognition, synthesis: h.synthesis }),
    startRecognition: async () => {
      h.started += 1;
      return { started: true };
    },
    stopRecognition: async () => {
      h.stopped += 1;
    },
    speak: async (opts: { text: string }) => {
      h.spoken.push(opts.text);
      h.speakStarts += 1;
      return { started: true };
    },
    stopSpeaking: async () => {},
    openAppSettings: async () => ({ opened: true }),
    addListener: async (event: string, cb: (data: unknown) => void) => {
      const list = h.subs[event] ?? (h.subs[event] = []);
      list.push(cb);
      return {
        remove: () => {
          h.subs[event] = (h.subs[event] ?? []).filter((x) => x !== cb);
        },
      };
    },
  }),
}));

import {
  nativeDictationError,
  openMicrophoneSettings,
  pickDictationLang,
  speakTextBest,
  speechSupport,
  speechSupportSync,
  startDictation,
  stopAllSpeech,
  webDictationError,
} from '../note-speech';
import { __resetNativeSpeechForTests } from '../../core/speech-native';

const emit = (event: string, data: unknown) => {
  for (const cb of [...(h.subs[event] ?? [])]) cb(data);
};

beforeEach(() => {
  h.native = false;
  h.desktop = false;
  h.desktopCaps = null;
  h.desktopStartCalls = [];
  h.desktopStops = 0;
  h.desktopStartFails = false;
  h.recognition = false;
  h.synthesis = false;
  h.subs = {};
  h.started = 0;
  h.stopped = 0;
  h.spoken = [];
  h.speakStarts = 0;
  __resetNativeSpeechForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  __resetNativeSpeechForTests();
});

describe('выбор движка', () => {
  it('ничего нет — честное «недоступно» без исключений', async () => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
    expect(speechSupportSync()).toEqual({ dictation: 'none', speak: 'none' });
    expect(await speechSupport()).toEqual({ dictation: 'none', speak: 'none' });
    expect(await startDictation({ onText: () => {}, onError: () => {}, onEnd: () => {} })).toBeNull();
    expect(await speakTextBest('привет')).toBe(false);
  });

  it('web-API: диктовка идёт кусками и отдаёт финальный текст', async () => {
    type Fake = {
      emit: (text: string, final: boolean) => void;
      stop: () => void;
    };
    const created: Fake[] = [];
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      constructor() {
        created.push(this as unknown as Fake);
      }
      start() {}
      stop() {
        this.onend?.();
      }
      emit(text: string, final: boolean) {
        const item = Object.assign([{ transcript: text }], { isFinal: final });
        this.onresult?.({ resultIndex: 0, results: [item] });
      }
    }
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    const seen: Array<{ text: string; final: boolean }> = [];
    const ended: number[] = [];
    const session = await startDictation({
      onText: (text, final) => seen.push({ text, final }),
      onError: () => {},
      onEnd: () => ended.push(1),
    });
    expect(session?.source).toBe('web');
    expect(created).toHaveLength(1);
    created[0].emit('колено', false);
    created[0].emit('колено беречь', true);
    expect(seen).toEqual([
      { text: 'колено', final: false },
      { text: 'колено беречь', final: true },
    ]);
    session?.stop();
    expect(ended).toHaveLength(1);
  });

  it('нативный мост важнее web-API и умеет озвучку', async () => {
    h.native = true;
    h.recognition = true;
    h.synthesis = true;
    __resetNativeSpeechForTests();
    expect(await speechSupport()).toEqual({ dictation: 'native', speak: 'native' });

    const seen: Array<{ text: string; final: boolean }> = [];
    const ended: number[] = [];
    const session = await startDictation({
      onText: (text, final) => seen.push({ text, final }),
      onError: () => {},
      onEnd: () => ended.push(1),
    });
    expect(session?.source).toBe('native');
    expect(h.started).toBe(1);

    emit('recognitionText', { text: 'колено', final: false });
    emit('recognitionText', { text: 'колено беречь', final: true });
    expect(seen).toEqual([
      { text: 'колено', final: false },
      { text: 'колено беречь', final: true },
    ]);

    emit('recognitionEnd', {});
    expect(ended).toHaveLength(1);

    expect(await speakTextBest('Заметка вслух')).toBe(true);
    expect(h.spoken).toEqual(['Заметка вслух']);

    stopAllSpeech();
    // Нативная остановка идёт через мост (async) — даём ей тик.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.stopped).toBeGreaterThan(0);
  });

  it('нативный движок молчит, а web есть — уходим на web, а не сдаёмся', async () => {
    h.native = true;
    h.recognition = false;
    h.synthesis = false;
    __resetNativeSpeechForTests();
    const w = window as unknown as { SpeechSynthesisUtterance?: unknown; speechSynthesis?: unknown };
    // speechSynthesis без движка: isSpeechOutputSupported смотрит на наличие speak.
    w.speechSynthesis = { speak: () => {}, cancel: () => {} };
    w.SpeechSynthesisUtterance = function Utterance() {};
    const support = await speechSupport();
    expect(support.speak).toBe('web');
    expect(support.dictation).toBe('none');
  });

  it('Windows desktop: speechSynthesis есть → озвучка web, диктовка честно none без SpeechRecognition', async () => {
    h.native = false;
    h.desktop = true;
    __resetNativeSpeechForTests();
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
      SpeechSynthesisUtterance?: unknown;
      speechSynthesis?: { speak: (u: unknown) => void; cancel: () => void };
    };
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
    const spoken: string[] = [];
    let cancelled = 0;
    w.speechSynthesis = {
      speak: (u: any) => spoken.push(u.text),
      cancel: () => {
        cancelled += 1;
      },
    };
    w.SpeechSynthesisUtterance = function Utterance(this: any, text: string) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
    };
    try {
      expect(speechSupportSync()).toEqual({ dictation: 'none', speak: 'web' });
      expect(await speechSupport()).toEqual({ dictation: 'none', speak: 'web' });
      expect(await speakTextBest('Заметка вслух')).toBe(true);
      expect(spoken).toEqual(['Заметка вслух']);
      expect(cancelled).toBeGreaterThan(0);
      expect(await startDictation({ onText: () => {}, onError: () => {}, onEnd: () => {} })).toBeNull();
    } finally {
      delete w.speechSynthesis;
      delete w.SpeechSynthesisUtterance;
    }
  });

  it('Windows desktop без speechSynthesis: озвучка честно none, а не падение', async () => {
    h.native = false;
    h.desktop = true;
    __resetNativeSpeechForTests();
    const w = window as unknown as { SpeechSynthesisUtterance?: unknown; speechSynthesis?: unknown };
    delete w.speechSynthesis;
    delete w.SpeechSynthesisUtterance;
    expect(speechSupportSync().speak).toBe('none');
    expect((await speechSupport()).speak).toBe('none');
    expect(await speakTextBest('Заметка')).toBe(false);
  });

  it('нативный отказ микрофона объясняется словами', async () => {
    h.native = true;
    h.recognition = true;
    __resetNativeSpeechForTests();
    const errors: string[] = [];
    await startDictation({
      onText: () => {},
      onError: (message) => errors.push(message),
      onEnd: () => {},
    });
    emit('recognitionError', { code: 'no-permission' });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('Микрофон');
  });
});

describe('Windows desktop: системный распознаватель речи', () => {
  const clearWebSpeech = () => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
  };

  it('0 распознавателей Windows — диктовка честно none, без исключений', async () => {
    h.native = false;
    h.desktop = true;
    h.desktopCaps = { ok: true, recognizers: [], error: '' };
    clearWebSpeech();
    expect(speechSupportSync().dictation).toBe('none');
    const support = await speechSupport();
    expect(support.dictation).toBe('none');
    expect(support.cultures).toBeUndefined();
    expect('cultures' in support).toBe(false);
    const errors: string[] = [];
    expect(
      await startDictation({
        onText: () => {},
        onError: (message) => errors.push(message),
        onEnd: () => {},
      }),
    ).toBeNull();
    expect(errors).toEqual([]);
    expect(h.desktopStartCalls).toHaveLength(0);
  });

  it('распознаватель Windows есть — desktop важнее web-API, синхронно всё ещё none', async () => {
    h.desktop = true;
    h.desktopCaps = {
      ok: true,
      recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }],
      error: '',
    };
    vi.stubGlobal('webkitSpeechRecognition', function FakeWebRecognition() {});
    expect(speechSupportSync()).toEqual({ dictation: 'none', speak: 'none' });
    const support = await speechSupport();
    expect(support.dictation).toBe('desktop');
    expect(support.cultures).toEqual(['ru-RU']);
  });

  it('cultures: культуры распознавателей без дублей (регистр не важен) и не больше 12', async () => {
    h.desktop = true;
    h.desktopCaps = {
      ok: true,
      recognizers: [
        { culture: 'ru-RU', name: 'RU' },
        { culture: 'RU-ru', name: 'RU duplicate' },
        { culture: 'en-US', name: 'EN' },
        { culture: 'en-GB', name: 'EN-GB' },
        { culture: 'de-DE', name: 'DE' },
        { culture: 'fr-FR', name: 'FR' },
        { culture: 'es-ES', name: 'ES' },
        { culture: 'it-IT', name: 'IT' },
        { culture: 'pl-PL', name: 'PL' },
        { culture: 'uk-UA', name: 'UK' },
        { culture: 'tr-TR', name: 'TR' },
        { culture: 'pt-BR', name: 'PT' },
        { culture: 'zh-CN', name: 'ZH' },
        { culture: 'ja-JP', name: 'JA' },
        { culture: 'ko-KR', name: 'KO' },
        { culture: 'ar-SA', name: 'AR' },
      ],
      error: '',
    };
    const support = await speechSupport();
    expect(support.dictation).toBe('desktop');
    expect(support.cultures).toEqual([
      'ru-RU',
      'en-US',
      'en-GB',
      'de-DE',
      'fr-FR',
      'es-ES',
      'it-IT',
      'pl-PL',
      'uk-UA',
      'tr-TR',
      'pt-BR',
      'zh-CN',
    ]);
    expect(support.cultures).toHaveLength(12);
  });

  it('startDictation передаёт в desktop язык, подобранный под установленные культуры', async () => {
    h.desktop = true;
    h.desktopCaps = {
      ok: true,
      recognizers: [{ culture: 'en-US', name: 'MSR English (United States)' }],
      error: '',
    };
    const session = await startDictation({
      lang: 'ru-RU',
      locale: 'en',
      onText: () => {},
      onError: () => {},
      onEnd: () => {},
    });
    expect(session?.source).toBe('desktop');
    expect(h.desktopStartCalls).toHaveLength(1);
    expect(h.desktopStartCalls[0].lang).toBe('en-US');
    session?.stop();
  });

  it('мост не ответил (null) — честный фолбэк на web-проверку', async () => {
    h.desktop = true;
    h.desktopCaps = null;
    clearWebSpeech();
    expect((await speechSupport()).dictation).toBe('none');
    vi.stubGlobal('webkitSpeechRecognition', function FakeWebRecognition() {});
    expect((await speechSupport()).dictation).toBe('web');
  });

  it('startDictation уходит в desktop-модуль и возвращает сессию desktop', async () => {
    h.desktop = true;
    h.desktopCaps = {
      ok: true,
      recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }],
      error: '',
    };
    const seen: Array<{ text: string; final: boolean }> = [];
    const errors: string[] = [];
    const ended: number[] = [];
    const session = await startDictation({
      lang: 'ru-RU',
      locale: 'ru',
      onText: (text, final) => seen.push({ text, final }),
      onError: (message) => errors.push(message),
      onEnd: () => ended.push(1),
    });
    expect(session?.source).toBe('desktop');
    expect(h.desktopStartCalls).toHaveLength(1);
    const passed = h.desktopStartCalls[0];
    expect(passed.lang).toBe('ru-RU');
    expect(passed.locale).toBe('ru');
    passed.onText('колено беречь', true);
    expect(seen).toEqual([{ text: 'колено беречь', final: true }]);
    session?.stop();
    session?.stop();
    expect(h.desktopStops).toBe(1);
    expect(ended).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('отказ desktop-старта — null и причина через onError/onErrorCode', async () => {
    h.desktop = true;
    h.desktopCaps = {
      ok: true,
      recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }],
      error: '',
    };
    h.desktopStartFails = true;
    const errors: string[] = [];
    const codes: string[] = [];
    const session = await startDictation({
      onText: () => {},
      onError: (message) => errors.push(message),
      onErrorCode: (code) => codes.push(code),
      onEnd: () => {},
    });
    expect(session).toBeNull();
    expect(errors).toEqual(['Микрофон запрещён (desktop)']);
    expect(codes).toEqual(['no-permission']);
  });

  it('stopAllSpeech гасит активную desktop-диктовку', async () => {
    h.desktop = true;
    h.desktopCaps = {
      ok: true,
      recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }],
      error: '',
    };
    const session = await startDictation({ onText: () => {}, onError: () => {}, onEnd: () => {} });
    expect(session?.source).toBe('desktop');
    stopAllSpeech();
    expect(h.desktopStops).toBe(1);
  });
});

describe('pickDictationLang — выбор языка под установленные распознаватели', () => {
  it('точное совпадение без учёта регистра возвращает установленное имя культуры', () => {
    expect(pickDictationLang('EN-us', ['ru-RU', 'en-US'], 'ru')).toBe('en-US');
    expect(pickDictationLang('ru-RU', ['en-US', 'ru-RU'], 'en')).toBe('ru-RU');
  });

  it('базовый язык запроса подбирает установленную культуру (ru → ru-RU, en-US → en-GB)', () => {
    expect(pickDictationLang('ru', ['en-US', 'ru-RU'], 'en')).toBe('ru-RU');
    expect(pickDictationLang('en-US', ['ru-RU', 'en-GB'], 'ru')).toBe('en-GB');
  });

  it('без совпадения — предпочтение языка интерфейса: ru → ru*, en → en*', () => {
    expect(pickDictationLang(undefined, ['en-US', 'ru-RU'], 'ru')).toBe('ru-RU');
    expect(pickDictationLang(undefined, ['ru-RU', 'en-US'], 'en')).toBe('en-US');
    expect(pickDictationLang('de-DE', ['en-US', 'ru-RU'], 'en')).toBe('en-US');
    expect(pickDictationLang('de-DE', ['en-US', 'ru-RU'], 'ru')).toBe('ru-RU');
  });

  it('нет предпочтительного языка — первый установленный, иначе запрошенный или ru-RU', () => {
    expect(pickDictationLang('de-DE', ['fr-FR', 'es-ES'], 'ru')).toBe('fr-FR');
    expect(pickDictationLang('en-US', [], 'ru')).toBe('en-US');
    expect(pickDictationLang(undefined, [], 'ru')).toBe('ru-RU');
    expect(pickDictationLang('   ', [], 'en')).toBe('ru-RU');
  });
});

describe('причина отказа называется словами, а не «недоступно»', () => {
  it('web: у каждого кода ошибки свой текст', () => {
    expect(webDictationError({ error: 'not-allowed' })).toContain('Микрофон запрещён');
    expect(webDictationError({ error: 'network' })).toContain('интернет');
    expect(webDictationError({ error: 'no-speech' })).toContain('Ничего не расслышал');
    expect(webDictationError({ error: 'audio-capture' })).toContain('занят');
    // Неизвестный код — общий текст, но не пустая строка.
    expect(webDictationError({})).toContain('Распознавание прервалось');
  });

  it('нативный движок: коды SpeechRecognizer переводятся', () => {
    expect(nativeDictationError('error-7')).toContain('Ничего не расслышал');
    expect(nativeDictationError('error-6')).toContain('Ничего не расслышал');
    expect(nativeDictationError('error-2')).toContain('интернет');
    expect(nativeDictationError('error-8')).toContain('занят');
    expect(nativeDictationError('no-permission')).toContain('Микрофон');
    expect(nativeDictationError('not-available')).toContain('нет русского движка');
    expect(nativeDictationError('error-42')).toContain('Распознавание прервалось');
  });

  it('код движка доходит до UI через onError', async () => {
    h.native = true;
    h.recognition = true;
    __resetNativeSpeechForTests();
    const errors: string[] = [];
    await startDictation({
      onText: () => {},
      onError: (message) => errors.push(message),
      onEnd: () => {},
    });
    emit('recognitionError', { code: 'error-7' });
    expect(errors).toEqual([nativeDictationError('error-7')]);
  });

  it('отрицательный ответ движка не приговор на всю сессию', async () => {
    h.native = true;
    h.recognition = false;
    h.synthesis = false;
    __resetNativeSpeechForTests();
    expect((await speechSupport()).dictation).toBe('none');
    // Сервис объявился позже (так бывает: TTS/распознавание поднимаются
    // асинхронно) — второй запрос обязан это увидеть, а не жить на кэше.
    h.recognition = true;
    expect((await speechSupport()).dictation).toBe('native');
  });

  it('частичный ответ (распознавание есть, TTS ещё не готов) не залипает в кэше', async () => {
    h.native = true;
    h.recognition = true;
    h.synthesis = false;
    __resetNativeSpeechForTests();
    const first = await speechSupport();
    expect(first.dictation).toBe('native');
    expect(first.speak).not.toBe('native');
    // TTS поднялся после первого запроса (реальный кейс эмулятора: первый
    // capabilities() → synthesis:false, следующий → true).
    h.synthesis = true;
    const second = await speechSupport();
    expect(second).toEqual({ dictation: 'native', speak: 'native' });
  });

  it('web-движок бросил на старте — причина названа, сессии нет', async () => {
    class Denied {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const err = new Error('denied');
        (err as { name?: string }).name = 'NotAllowedError';
        throw err;
      }
      stop() {}
    }
    vi.stubGlobal('webkitSpeechRecognition', Denied);
    const errors: string[] = [];
    const session = await startDictation({
      onText: () => {},
      onError: (message) => errors.push(message),
      onEnd: () => {},
    });
    expect(session).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('Микрофон запрещён');
  });

  it('разрешение не выдано — назван путь через настройки, и он работает', async () => {
    expect(nativeDictationError('permission-blocked')).toContain('не показывает окно');
    expect(nativeDictationError('permission-blocked')).toContain('Настройки микрофона');
    expect(nativeDictationError('permission-timeout')).toContain('Настройки микрофона');
    expect(nativeDictationError('bridge-timeout')).toContain('не ответило');
    h.native = true;
    __resetNativeSpeechForTests();
    expect(await openMicrophoneSettings()).toBe(true);
  });

  it('код отказа уходит в UI отдельно от текста', async () => {
    h.native = true;
    h.recognition = true;
    __resetNativeSpeechForTests();
    const codes: string[] = [];
    await startDictation({
      onText: () => {},
      onError: () => {},
      onErrorCode: (code) => codes.push(code),
      onEnd: () => {},
    });
    emit('recognitionError', { code: 'permission-blocked' });
    expect(codes).toEqual(['permission-blocked']);
  });
});

describe('Windows desktop: встроенный tinyasr (офлайн WASM)', () => {
  afterEach(() => {
    h.tinyAsr = false;
    h.desktopCaps = null;
    h.desktopStartCalls = [];
    h.desktop = false;
  });

  it('tinyasr поддерживается: dictation=desktop, engine=tinyasr, культуры ru/en/uk (без Windows-распознавателей)', async () => {
    h.native = false;
    h.desktop = true;
    h.tinyAsr = true;
    h.desktopCaps = { ok: true, recognizers: [], error: '' };
    __resetNativeSpeechForTests();
    const support = await speechSupport();
    expect(support.dictation).toBe('desktop');
    expect(support.engine).toBe('tinyasr');
    expect(support.cultures).toEqual(['ru-RU', 'en-US', 'uk-UA']);
    expect(speechSupportSync().dictation).toBe('none');
    const session = await startDictation({
      lang: 'en-US',
      locale: 'en',
      onText: () => {},
      onError: () => {},
      onEnd: () => {},
    });
    expect(session?.source).toBe('desktop');
    expect(h.desktopStartCalls[0].lang).toBe('en-US');
    session?.stop();
  });

  it('tinyasr недоступен и Windows-распознаватели есть: engine=windows', async () => {
    h.native = false;
    h.desktop = true;
    h.tinyAsr = false;
    h.desktopCaps = {
      ok: true,
      recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }],
      error: '',
    };
    __resetNativeSpeechForTests();
    const support = await speechSupport();
    expect(support.dictation).toBe('desktop');
    expect(support.engine).toBe('windows');
    expect(support.cultures).toEqual(['ru-RU']);
  });
});
