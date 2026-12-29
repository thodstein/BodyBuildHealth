/**
 * note-speech.ts — один вход для диктовки и озвучки заметок.
 *
 * Порядок выбора честный и предсказуемый:
 *  1. нативный плагин APK (системные SpeechRecognizer/TextToSpeech) — он есть
 *     там, где web-API отсутствует, то есть в WebView;
 *  2. Windows desktop: диктовка идёт через системный распознаватель речи
 *     Windows (`desktop-dictation`), если он установлен; озвучка — web-API
 *     `speechSynthesis`, если он есть;
 *  3. web-API (Chrome/Telegram; диктовка только при наличии
 *     SpeechRecognition) — как раньше;
 *  4. ничего — тогда UI говорит словами, что здесь недоступно.
 *
 * UI не должен знать, кто именно отвёл звук: он получает текст кусками и
 * одно поле `source`, чтобы объяснить пользователю разницу (офлайн, сервис
 * системы и т. п.).
 */

import {
  isDictationSupported,
  isSpeechOutputSupported,
  readDictationChunk,
  speakText as webSpeak,
  speechRecognitionCtor,
  stopSpeaking as webStopSpeaking,
  type SpeechRecognitionLike,
} from './note-media.engine';
import { isDesktopApp } from '../core/app-platform';
import { desktopGetSpeechCapabilities } from '../core/desktop-bridge';
import {
  nativeSpeak,
  nativeSpeechCaps,
  nativeStartDictation,
  nativeStopDictation,
  nativeStopSpeak,
  openNativeAppSettings,
} from '../core/speech-native';
import { startDesktopDictation } from './desktop-dictation';
import { isTinyAsrSupported } from './tinyasr-dictation';

export type SpeechSource = 'native' | 'web' | 'desktop' | 'none';

export interface SpeechSupport {
  dictation: SpeechSource;
  speak: SpeechSource;
  /**
   * Установленные культуры распознавателей речи Windows (`ru-RU`, `en-US`, …).
   * Поле есть только когда загружены возможности desktop-моста и распознаватели
   * найдены; при пустом списке ключ не добавляется — форма `{dictation, speak}`
   * остаётся прежней.
   */
  cultures?: string[];
  /**
   * Движок desktop-диктовки: `tinyasr` — встроенный офлайн WASM-движок
   * (работает без языкового пакета Windows), `windows` — системный
   * распознаватель System.Speech. Поле есть только при `dictation === 'desktop'`.
   */
  engine?: 'tinyasr' | 'windows';
}

const MAX_SPEECH_CULTURES = 12;

/** Культуры распознавателей Windows: трим, дедуп без учёта регистра, лимит 12. */
function normalizeSpeechCultures(recognizers: ReadonlyArray<{ culture?: unknown }> | null | undefined): string[] {
  const list = Array.isArray(recognizers) ? recognizers : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const culture = typeof item?.culture === 'string' ? item.culture.trim() : '';
    if (!culture) continue;
    const key = culture.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(culture);
    if (out.length >= MAX_SPEECH_CULTURES) break;
  }
  return out;
}

/**
 * Синхронная оценка: нужна для первого рендера без мигания. В Windows desktop
 * наличие распознавателя Windows проверяется асинхронно (PowerShell), поэтому
 * до первого ответа диктовка честно `none` — кнопка не обещает лишнего.
 */
export function speechSupportSync(): SpeechSupport {
  if (isDesktopApp()) {
    return {
      dictation: 'none',
      speak: isSpeechOutputSupported() ? 'web' : 'none',
    };
  }
  return {
    dictation: isDictationSupported() ? 'web' : 'none',
    speak: isSpeechOutputSupported() ? 'web' : 'none',
  };
}

/** Полная оценка (с нативным мостом APK и распознавателем Windows). */
export async function speechSupport(): Promise<SpeechSupport> {
  const native = await nativeSpeechCaps();
  const speak: SpeechSource = native.speak ? 'native' : isSpeechOutputSupported() ? 'web' : 'none';
  if (native.dictation) return { dictation: 'native', speak };
  const { dictation, cultures, engine } = await dictationSource();
  return {
    dictation,
    speak,
    ...(cultures.length > 0 ? { cultures } : {}),
    ...(engine && dictation === 'desktop' ? { engine } : {}),
  };
}

async function dictationSource(): Promise<{
  dictation: SpeechSource;
  cultures: string[];
  engine?: 'tinyasr' | 'windows';
}> {
  if (isDesktopApp()) {
    // Встроенный tinyasr (WASM, модель en-ru-uk в public/tinyasr) работает без
    // сети и без языкового пакета «Речь Windows» — основной путь диктовки.
    if (isTinyAsrSupported()) {
      return { dictation: 'desktop', cultures: ['ru-RU', 'en-US', 'uk-UA'], engine: 'tinyasr' };
    }
    const caps = await desktopGetSpeechCapabilities();
    // Мост ответил — его ответ и есть правда о Windows (0 распознавателей =
    // честное «недоступно»). Если моста нет/он не ответил (null), остаётся
    // обычная проверка web-API.
    if (caps) {
      const recognizers = Array.isArray(caps.recognizers) ? caps.recognizers : [];
      return {
        dictation: recognizers.length > 0 ? 'desktop' : 'none',
        cultures: normalizeSpeechCultures(recognizers),
        engine: 'windows',
      };
    }
  }
  return { dictation: isDictationSupported() ? 'web' : 'none', cultures: [] };
}

/**
 * Язык для системного распознавателя Windows: запрошенный (если он установлен,
 * точно или по базовому языку) → язык интерфейса (`en*` или `ru*`) → первый
 * установленный → запрошенный как есть → `ru-RU`.
 */
export function pickDictationLang(requested: string | undefined, cultures: string[], uiLocale: 'ru' | 'en'): string {
  const installed = (Array.isArray(cultures) ? cultures : [])
    .map((c) => (typeof c === 'string' ? c.trim() : ''))
    .filter((c) => c.length > 0);
  const req = typeof requested === 'string' ? requested.trim() : '';
  if (installed.length > 0) {
    const norm = (value: string) => value.toLowerCase().replace(/_/g, '-');
    const baseOf = (value: string) => norm(value).split('-')[0];
    const want = norm(req);
    if (want) {
      const exact = installed.find((c) => norm(c) === want);
      if (exact) return exact;
      const wantBase = want.split('-')[0];
      const byBase = installed.find((c) => baseOf(c) === wantBase);
      if (byBase) return byBase;
    }
    const preferredBase = uiLocale === 'en' ? 'en' : 'ru';
    const preferred = installed.find((c) => baseOf(c) === preferredBase);
    if (preferred) return preferred;
    return installed[0] ?? (req || 'ru-RU');
  }
  return req || 'ru-RU';
}

export interface DictationOptions {
  lang?: string;
  /** Язык интерфейса для текстов ошибок (RU — дефолт, байт-в-байт). */
  locale?: 'ru' | 'en';
  /** Кусок распознанного текста; `final: false` — промежуточная гипотеза. */
  onText: (text: string, final: boolean) => void;
  onError: (message: string) => void;
  /**
   * Код отказа до перевода в текст: UI по нему понимает, что нужны настройки
   * Android, а не «попробуйте ещё раз».
   */
  onErrorCode?: (code: string) => void;
  onEnd: () => void;
}

export interface DictationSession {
  source: SpeechSource;
  stop: () => void;
}

let webRecognition: SpeechRecognitionLike | null = null;
/** Активная диктовка Windows: stopAllSpeech / уход с вкладки обязан её погасить. */
let desktopDictation: DictationSession | null = null;

/**
 * Текст ошибки по коду web-распознавания. Коды разные по смыслу: «нет прав»,
 * «нет сети» и «ничего не сказали» лечатся по-разному, поэтому и тексты разные —
 * иначе человек читает «недоступно» там, где нужно просто разрешить микрофон.
 */
export function webDictationError(ev: unknown, locale: 'ru' | 'en' = 'ru'): string {
  const en = locale === 'en';
  const code = String((ev as { error?: unknown } | null)?.error ?? '');
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return en
        ? 'Microphone access is blocked. Allow microphone access for this app and try again.'
        : 'Микрофон запрещён. Разрешите доступ к микрофону для этого приложения и попробуйте снова.';
    case 'audio-capture':
      return en
        ? 'No microphone found, or it is busy in another app.'
        : 'Микрофон не найден или занят другим приложением.';
    case 'network':
      return en
        ? 'Recognition runs through an online service — check your connection and try again.'
        : 'Распознавание идёт через сервис в интернете — проверьте сеть и попробуйте снова.';
    case 'no-speech':
      return en
        ? 'Nothing heard. Try again, closer to the microphone.'
        : 'Ничего не расслышал. Попробуйте ещё раз, ближе к микрофону.';
    case 'aborted':
      return en ? 'Recognition stopped.' : 'Распознавание остановлено.';
    default:
      return en
        ? 'Recognition was interrupted. Check microphone access; recognition uses the system service and does not work offline.'
        : 'Распознавание прервалось. Проверьте доступ к микрофону; распознавание идёт через сервис системы и в офлайне не работает.';
  }
}

/**
 * Текст ошибки по коду нативного движка (`no-permission`, `not-available`,
 * `error-N`). Коды SpeechRecognizer: 2 — сеть, 3 — звук, 4/11 — сервер,
 * 6 — тишина, 7 — не расслышал, 8 — движок занят, 10 — слишком часто.
 *
 * Отдельно — коды разрешения: окно могло не появиться вовсе
 * (`permission-timeout`) или Android уже не показывает его (`permission-blocked`).
 * В обоих случаях человеку нужен ручной путь через настройки, и он есть.
 */
export function nativeDictationError(code: string, locale: 'ru' | 'en' = 'ru'): string {
  const en = locale === 'en';
  switch (code) {
    case 'no-permission':
      return en
        ? 'Microphone access is blocked in Android settings. Tap “Microphone settings” below, enable access and try again.'
        : 'Микрофон запрещён в настройках Android. Нажмите «Настройки микрофона» ниже, включите доступ и попробуйте снова.';
    case 'permission-blocked':
      return en
        ? 'Microphone access is blocked for the app: Android no longer shows the permission dialog. Tap “Microphone settings” below → “Permissions” → “Microphone” → “Allow”.'
        : 'Микрофон запрещён для приложения: Android больше не показывает окно разрешения. Нажмите «Настройки микрофона» ниже → «Разрешения» → «Микрофон» → «Разрешить».';
    case 'permission-timeout':
      return en
        ? 'Android did not show the microphone permission dialog. Tap “Microphone settings” below and enable access manually.'
        : 'Android не показал окно разрешения на микрофон. Нажмите «Настройки микрофона» ниже и включите доступ вручную.';
    case 'permission-request-failed':
    case 'no-activity':
      return en
        ? 'Could not request microphone access. Open “Microphone settings” below and grant permission manually.'
        : 'Не удалось запросить доступ к микрофону. Откройте «Настройки микрофона» ниже и выдайте разрешение вручную.';
    case 'bridge-timeout':
    case 'bridge-error':
      return en
        ? 'System recognition did not respond. Close and reopen the app, then try again.'
        : 'Системное распознавание не ответило. Закройте и снова откройте приложение, затем попробуйте ещё раз.';
    case 'cancelled':
    case 'superseded':
      return en ? 'Recognition stopped.' : 'Распознавание остановлено.';
    case 'not-available':
      return en
        ? 'Speech recognition is unavailable on this phone: the system has no recognition engine. You can record voice and attach it to the note.'
        : 'Распознавание речи на этом телефоне недоступно: в системе нет русского движка. Голос можно записать и приложить к заметке.';
    case 'error-6':
    case 'error-7':
      return en
        ? 'Nothing heard. Try again, closer to the microphone.'
        : 'Ничего не расслышал. Попробуйте ещё раз, ближе к микрофону.';
    case 'error-2':
      return en
        ? 'The recognition service needs internet — check your connection.'
        : 'Сервису распознавания нужен интернет — проверьте сеть.';
    case 'error-4':
    case 'error-11':
      return en
        ? 'The recognition service is not responding. Try again later or check your connection.'
        : 'Сервис распознавания не отвечает. Попробуйте позже или проверьте интернет.';
    case 'error-3':
      return en
        ? 'Could not get audio from the microphone: it is busy in another app.'
        : 'Не удалось получить звук с микрофона: он занят другим приложением.';
    case 'error-8':
      return en
        ? 'The recognition engine is still busy with the previous attempt — wait a second and tap again.'
        : 'Движок распознавания ещё занят прошлой попыткой — подождите секунду и нажмите снова.';
    case 'error-10':
      return en
        ? 'Too many recognition requests in a row — wait a bit.'
        : 'Слишком много запросов к распознаванию подряд — подождите немного.';
    case 'start-failed':
    case 'not-started':
      return en
        ? 'Could not start recognition on this phone. You can record voice and attach it to the note.'
        : 'Не удалось запустить распознавание на этом телефоне. Голос можно записать и приложить к заметке.';
    default:
      return en
        ? 'Recognition was interrupted. Check microphone access and your internet connection.'
        : 'Распознавание прервалось. Проверьте доступ к микрофону и интернет.';
  }
}

function startWebDictation(opts: DictationOptions): DictationSession | null {
  const Ctor = speechRecognitionCtor();
  if (!Ctor) return null;
  try {
    const recognition = new Ctor();
    recognition.lang = opts.lang ?? 'ru-RU';
    recognition.continuous = true;
    // Промежуточные гипотезы нужны, чтобы человек видел, что его слышат.
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const chunk = readDictationChunk(event);
      if (!chunk.text) return;
      opts.onText(chunk.text, chunk.final);
    };
    recognition.onerror = (event) => {
      opts.onError(webDictationError(event, opts.locale));
    };
    recognition.onend = () => {
      webRecognition = null;
      opts.onEnd();
    };
    webRecognition = recognition;
    recognition.start();
    return {
      source: 'web',
      stop: () => {
        try {
          recognition.stop();
        } catch {
          /* ignore */
        }
      },
    };
  } catch (err) {
    webRecognition = null;
    // start() бросает при отказе в микрофоне и когда движок ещё занят прошлой
    // попыткой. Молчать нельзя: иначе UI скажет «недоступно» вместо причины.
    const name = String((err as { name?: unknown } | null)?.name ?? '');
    const en = opts.locale === 'en';
    opts.onError(
      name === 'NotAllowedError'
        ? en
          ? 'Microphone access is blocked. Allow microphone access for this app and try again.'
          : 'Микрофон запрещён. Разрешите доступ к микрофону для этого приложения и попробуйте снова.'
        : en
          ? 'Recognition did not start: the previous attempt may still be finishing. Try again.'
          : 'Распознавание не запустилось: возможно, прошлая попытка ещё не завершилась. Попробуйте ещё раз.',
    );
    return null;
  }
}

/**
 * Начать диктовку. null — нет ни нативного движка, ни web-API (UI скажет
 * «недоступно» и предложит приложить файл).
 */
export async function startDictation(opts: DictationOptions): Promise<DictationSession | null> {
  const support = await speechSupport();
  if (support.dictation === 'native') {
    let stopped = false;
    const started = await nativeStartDictation(opts.lang ?? 'ru-RU', {
      onText: opts.onText,
      onError: (code) => {
        opts.onErrorCode?.(code);
        opts.onError(nativeDictationError(code, opts.locale));
      },
      onEnd: opts.onEnd,
    });
    if (!started) return null;
    return {
      source: 'native',
      stop: () => {
        if (stopped) return;
        stopped = true;
        void nativeStopDictation();
      },
    };
  }
  if (support.dictation === 'desktop') {
    let stopped = false;
    let thisSession: DictationSession | null = null;
    const lang = pickDictationLang(opts.lang, support.cultures ?? [], opts.locale === 'en' ? 'en' : 'ru');
    const inner = await startDesktopDictation({
      lang,
      locale: opts.locale,
      onText: opts.onText,
      onError: opts.onError,
      onErrorCode: opts.onErrorCode,
      onEnd: () => {
        if (thisSession && desktopDictation === thisSession) desktopDictation = null;
        opts.onEnd();
      },
    });
    if (!inner) return null;
    const session: DictationSession = {
      source: 'desktop',
      stop: () => {
        if (stopped) return;
        stopped = true;
        inner.stop();
      },
    };
    thisSession = session;
    desktopDictation = session;
    return session;
  }
  if (support.dictation === 'web') {
    const session = startWebDictation(opts);
    if (session) return session;
  }
  return null;
}

/** Остановить всё, что говорит или слушает (уход с вкладки, закрытие редактора). */
export function stopAllSpeech(): void {
  try {
    if (webRecognition) {
      webRecognition.stop();
      webRecognition = null;
    }
  } catch {
    /* ignore */
  }
  try {
    desktopDictation?.stop();
  } catch {
    /* ignore */
  }
  desktopDictation = null;
  try {
    webStopSpeaking();
  } catch {
    /* ignore */
  }
  void nativeStopDictation();
  void nativeStopSpeak();
}

/**
 * Озвучить заметку. false — движка нет или он отказал (UI скажет словами).
 * Озвучка ничего не сохраняет и не меняет: это чтение вслух.
 */
export async function speakTextBest(text: string, opts: { onEnd?: () => void } = {}): Promise<boolean> {
  const support = await speechSupport();
  if (support.speak === 'native') {
    return nativeSpeak(text, { onEnd: opts.onEnd });
  }
  if (support.speak === 'web') {
    return webSpeak(text, { onEnd: opts.onEnd });
  }
  return false;
}

export function stopSpeakingBest(): void {
  try {
    webStopSpeaking();
  } catch {
    /* ignore */
  }
  void nativeStopSpeak();
}

/**
 * Открыть системные настройки приложения. Нужны, когда Android больше не
 * показывает окно разрешения на микрофон: выдать доступ можно только руками.
 * false — не APK или система не приняла запрос (тогда UI просто не обещает).
 */
export async function openMicrophoneSettings(): Promise<boolean> {
  return openNativeAppSettings();
}
