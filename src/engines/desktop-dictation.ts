/**
 * desktop-dictation.ts — диктовка Windows-версии через системный распознаватель.
 *
 * В Electron нет Web Speech Recognition, поэтому речь пишется в браузерном
 * AudioContext (getUserMedia + ScriptProcessor), уплотняется до 16 кГц моно
 * 16 бит WAV и уходит в main-процесс (`window.heDesktop.recognizeSpeech`) —
 * там её разбирает System.Speech (языковые пакеты «Речь Windows»).
 *
 * Честность:
 *  • нет распознавателя Windows → ошибка `no-recognizer` словами, а не тишина;
 *  • нет микрофона/доступа → свой код и свой текст;
 *  • ни один шаг не бросает наружу: причина уходит в onError.
 */

import { desktopRecognizeSpeech } from '../core/desktop-bridge';
import { isTinyAsrSupported, transcribeTinyAsrPcm } from './tinyasr-dictation';

export type DesktopDictationLocale = 'ru' | 'en';

export interface DesktopDictationOptions {
  lang?: string;
  locale?: DesktopDictationLocale;
  onText: (text: string, final: boolean) => void;
  onError: (message: string) => void;
  /** Код отказа (`no-permission`, `no-microphone`, …) отдельно от текста. */
  onErrorCode?: (code: string) => void;
  onEnd: () => void;
}

export interface DesktopDictationSession {
  stop: () => void;
}

const TARGET_RATE = 16000;
/** Короче ~0.3 с распознаватель Windows всё равно не разберёт — говорим прямо. */
const MIN_AUDIO_MS = 300;
const MIN_SAMPLES = Math.round((TARGET_RATE * MIN_AUDIO_MS) / 1000);
const PROCESSOR_BUFFER = 4096;

interface ScriptProcessorLike {
  onaudioprocess: ((event: { inputBuffer: { getChannelData: (channel: number) => Float32Array } }) => void) | null;
  connect: (node: unknown) => void;
  disconnect?: () => void;
}

interface SourceNodeLike {
  connect: (node: unknown) => void;
  disconnect?: () => void;
}

interface AudioContextLike {
  sampleRate: number;
  state?: string;
  destination: unknown;
  createMediaStreamSource: (stream: MediaStream) => SourceNodeLike;
  createScriptProcessor: (bufferSize: number, inputChannels: number, outputChannels: number) => ScriptProcessorLike;
  resume?: () => Promise<void>;
  close?: () => Promise<void> | void;
}

type AudioContextCtor = new () => AudioContextLike;

interface MediaDevicesLike {
  getUserMedia?: (constraints: { audio: boolean }) => Promise<MediaStream>;
}

/**
 * Текст ошибки диктовки Windows по коду. Windows-специфика (распознаватель
 * System.Speech и путь в «Параметры → Время и язык → Речь») названа прямо:
 * иначе человек читает «недоступно» и не знает, что доустановить.
 */
export function desktopDictationError(code: string, locale: DesktopDictationLocale = 'ru'): string {
  const en = locale === 'en';
  switch (code) {
    case 'no-recognizer':
      return en
        ? 'No Windows speech recognizer is installed. Add a language in Settings → Time & Language → Speech (or install the Windows speech recognition language pack) and try again.'
        : 'Распознаватель речи Windows не установлен. Добавьте язык в «Параметры → Время и язык → Речь» (или установите языковой пакет распознавания речи Windows) и попробуйте снова.';
    case 'no-permission':
      return en
        ? 'Microphone access is blocked. Allow microphone access for this app in Windows settings and try again.'
        : 'Микрофон запрещён. Разрешите доступ к микрофону для этого приложения в параметрах Windows и попробуйте снова.';
    case 'no-microphone':
      return en
        ? 'No microphone found, or it is busy in another app.'
        : 'Микрофон не найден или занят другим приложением.';
    case 'too-short':
      return en
        ? 'Recording is too short: say a phrase and tap “Stop dictation”.'
        : 'Слишком короткая запись: скажите фразу и нажмите «Стоп диктовку».';
    case 'no-speech':
      return en
        ? 'Nothing heard. Try again, closer to the microphone.'
        : 'Ничего не расслышал. Попробуйте ещё раз, ближе к микрофону.';
    case 'recognition-failed':
      return en
        ? 'Could not recognize the speech. Try again, closer to the microphone, and speak clearly.'
        : 'Не удалось распознать речь. Попробуйте ещё раз, ближе к микрофону, и говорите чётче.';
    case 'timeout':
      return en
        ? 'The Windows speech recognizer did not respond in time. Try again with a shorter phrase.'
        : 'Распознаватель речи Windows не ответил вовремя. Попробуйте ещё раз с более короткой фразой.';
    case 'unavailable':
      return en
        ? 'Windows speech recognition is unavailable: the system recognizer is not connected. You can record voice and attach it to the note.'
        : 'Распознавание речи Windows недоступно: системный распознаватель не подключён. Голос можно записать и приложить к заметке.';
    default:
      return en
        ? 'Recognition was interrupted. Check microphone access and try again.'
        : 'Распознавание прервалось. Проверьте доступ к микрофону и попробуйте снова.';
  }
}

/**
 * RIFF/WAVE: 44-байтный заголовок + PCM 16 бит little-endian, моно.
 * Заголовок пишется вручную (DataView), чтобы не зависеть от браузерных API.
 */
export function encodeWavPcm16(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataSize = samples.length * 2;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const rate = Number.isFinite(sampleRate) && sampleRate > 0 ? Math.round(sampleRate) : TARGET_RATE;
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) out[offset + i] = text.charCodeAt(i) & 0xff;
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // размер fmt-чанка
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // моно
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); // byteRate = rate * каналы * 2 байта
  view.setUint16(32, 2, true); // blockAlign
  view.setUint16(34, 16, true); // bitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(44 + i * 2, samples[i] | 0, true);
  }
  return out;
}

/**
 * Ресемплинг Float32 PCM в 16 кГц моно 16 бит линейной интерполяцией.
 * Пустой вход или неположительная частота → пустой массив (не бросаем).
 */
export function downsampleTo16k(input: Float32Array, inputRate: number): Int16Array {
  if (!input || input.length === 0) return new Int16Array(0);
  if (!Number.isFinite(inputRate) || inputRate <= 0) return new Int16Array(0);
  const outLength = Math.max(1, Math.round((input.length * TARGET_RATE) / inputRate));
  const out = new Int16Array(outLength);
  const ratio = inputRate / TARGET_RATE;
  const last = input.length - 1;
  for (let i = 0; i < outLength; i += 1) {
    let srcPos = i * ratio;
    if (srcPos > last) srcPos = last;
    const i0 = Math.floor(srcPos);
    const i1 = i0 + 1 <= last ? i0 + 1 : last;
    const frac = srcPos - i0;
    const a = input[i0];
    const b = input[i1];
    // При frac === 0 соседний отсчёт не должен влиять (иначе NaN рядом
    // превращал бы точное значение в NaN).
    let value = frac > 0 && i1 !== i0 ? a + (b - a) * frac : a;
    if (!Number.isFinite(value)) value = 0;
    if (value > 1) value = 1;
    else if (value < -1) value = -1;
    out[i] = value < 0 ? Math.round(value * 0x8000) : Math.round(value * 0x7fff);
  }
  return out;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Base64 без spread по всему массиву (стек не переполняется на сотнях КБ):
 * троекратный проход побайтово, куски склеиваются частями.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  if (!bytes || bytes.length === 0) return '';
  const parts: string[] = [];
  let chunk = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    chunk +=
      BASE64_ALPHABET[b0 >> 2] +
      BASE64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)] +
      (has1 ? BASE64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : '=') +
      (has2 ? BASE64_ALPHABET[b2 & 63] : '=');
    if (chunk.length >= 16384) {
      parts.push(chunk);
      chunk = '';
    }
  }
  if (chunk) parts.push(chunk);
  return parts.join('');
}

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return typeof Ctor === 'function' ? Ctor : null;
}

function stopStream(stream: MediaStream): void {
  try {
    const tracks = typeof stream?.getTracks === 'function' ? stream.getTracks() : [];
    for (const track of tracks) {
      try {
        track.stop();
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

function closeContext(ctx: AudioContextLike): void {
  try {
    const res = ctx?.close?.();
    if (res && typeof (res as Promise<void>).catch === 'function') {
      void (res as Promise<void>).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

/** Коды ошибок моста (main/speech-caps) → коды текстов эта модуля. */
function mapRecognitionError(raw: string): string {
  const code = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (code === 'no-recognizer') return 'no-recognizer';
  if (code === 'no-speech') return 'no-speech';
  if (code === 'timeout') return 'timeout';
  if (code === 'only-windows' || code === 'unavailable' || code === 'missing-path') return 'unavailable';
  return 'recognition-failed';
}

/**
 * Начать диктовку Windows: пишем микрофон, по stop() отправляем WAV в
 * системный распознаватель. null — старт не удался (причина уже в onError).
 */
export async function startDesktopDictation(opts: DesktopDictationOptions): Promise<DesktopDictationSession | null> {
  const locale: DesktopDictationLocale = opts.locale === 'en' ? 'en' : 'ru';
  const fail = (code: string): null => {
    opts.onErrorCode?.(code);
    opts.onError(desktopDictationError(code, locale));
    return null;
  };

  const mediaDevices =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { mediaDevices?: MediaDevicesLike }).mediaDevices
      : undefined;
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') return fail('unavailable');
  const Ctor = audioContextCtor();
  if (!Ctor) return fail('unavailable');

  let stream: MediaStream;
  try {
    stream = await mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = String((err as { name?: unknown } | null)?.name ?? '');
    if (name === 'NotAllowedError' || name === 'SecurityError') return fail('no-permission');
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
      return fail('no-microphone');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') return fail('no-microphone');
    return fail('unavailable');
  }

  let ctx: AudioContextLike;
  try {
    ctx = new Ctor();
  } catch {
    stopStream(stream);
    return fail('unavailable');
  }

  let source: SourceNodeLike;
  let processor: ScriptProcessorLike;
  try {
    source = ctx.createMediaStreamSource(stream);
    processor = ctx.createScriptProcessor(PROCESSOR_BUFFER, 1, 1);
  } catch {
    stopStream(stream);
    closeContext(ctx);
    return fail('unavailable');
  }

  const chunks: Float32Array[] = [];
  let totalSamples = 0;
  processor.onaudioprocess = (event) => {
    try {
      const input = event?.inputBuffer?.getChannelData(0);
      if (!input || input.length === 0) return;
      // Копия обязательна: буфер события переиспользуется браузером.
      const copy = new Float32Array(input.length);
      copy.set(input);
      chunks.push(copy);
      totalSamples += copy.length;
    } catch {
      /* ignore */
    }
  };

  try {
    source.connect(processor);
    // ScriptProcessor в Chromium обрабатывает звук только в цепочке до destination;
    // выход при этом нулевой (буфер не заполняем), так что эха нет.
    processor.connect(ctx.destination);
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void Promise.resolve(ctx.resume()).catch(() => {});
    }
  } catch {
    processor.onaudioprocess = null;
    try {
      source.disconnect?.();
    } catch {
      /* ignore */
    }
    try {
      processor.disconnect?.();
    } catch {
      /* ignore */
    }
    stopStream(stream);
    closeContext(ctx);
    return fail('unavailable');
  }

  const inputRate = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 48000;
  let stopped = false;
  let finished = false;

  const release = () => {
    processor.onaudioprocess = null;
    try {
      source.disconnect?.();
    } catch {
      /* ignore */
    }
    try {
      processor.disconnect?.();
    } catch {
      /* ignore */
    }
    stopStream(stream);
    closeContext(ctx);
  };

  const finish = async () => {
    if (finished) return;
    finished = true;
    release();

    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    chunks.length = 0;

    const finishError = (code: string) => {
      opts.onErrorCode?.(code);
      opts.onError(desktopDictationError(code, locale));
      opts.onEnd();
    };

    const pcm = downsampleTo16k(merged, inputRate);
    if (pcm.length < MIN_SAMPLES) {
      finishError('too-short');
      return;
    }

    // Основной путь — встроенный офлайн-движок tinyasr (WASM): не требует
    // языкового пакета «Речь Windows» и сети. Если он недоступен/не смог
    // загрузиться — откатываемся на системный распознаватель Windows (WAV).
    if (isTinyAsrSupported()) {
      const f32 = new Float32Array(pcm.length);
      for (let i = 0; i < pcm.length; i += 1) f32[i] = pcm[i] / 32768;
      let tiny: Awaited<ReturnType<typeof transcribeTinyAsrPcm>> | null = null;
      try {
        tiny = await transcribeTinyAsrPcm(f32, opts.lang ?? 'ru-RU', { locale });
      } catch {
        tiny = null;
      }
      if (tiny && tiny.ok) {
        const text = String(tiny.text ?? '').trim();
        if (!text) {
          finishError('no-speech');
          return;
        }
        opts.onText(text, true);
        opts.onEnd();
        return;
      }
    }

    const wav = encodeWavPcm16(pcm, TARGET_RATE);
    const base64 = bytesToBase64(wav);
    let result: Awaited<ReturnType<typeof desktopRecognizeSpeech>> = null;
    try {
      result = await desktopRecognizeSpeech(base64, opts.lang ?? 'ru-RU');
    } catch {
      result = null;
    }
    if (!result) {
      finishError('unavailable');
      return;
    }
    if (!result.ok) {
      finishError(mapRecognitionError(result.error));
      return;
    }
    const text = String(result.text ?? '').trim();
    if (!text) {
      finishError('no-speech');
      return;
    }
    opts.onText(text, true);
    opts.onEnd();
  };

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      void finish();
    },
  };
}
