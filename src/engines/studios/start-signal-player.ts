/**
 * start-signal-player.ts — D-20 (волна 30): воспроизведение звуковых сигналов
 * старта (`start-signal.engine.ts`) через WebAudio с безопасными фолбэками.
 *
 * Поведение:
 *  - `muted: true` → `false` и НИКАКОЙ работы (AudioContext не создаётся);
 *  - нет `AudioContext`/`webkitAudioContext` (jsdom, старый WebView, SSR) →
 *    `false` без исключений;
 *  - иначе создаётся/переиспользуется общий контекст, тоны команды планируются
 *    через oscillator + gain с короткой огибающей (атака/релиз), возвращается
 *    `true`; любая ошибка WebAudio → `false` (наружу не бросаем).
 *
 * Громкость — 0…1 (клэмп), по умолчанию `DEFAULT_SIGNAL_VOLUME`.
 * UI-интеграция (хаб армрестлинга) — в окно разморозки `arm/**`.
 */
import { buildStartSignalTones, type StartSignalCommand } from './start-signal.engine';

export const DEFAULT_SIGNAL_VOLUME = 0.2;

export interface PlayStartSignalOptions {
  /** Громкость 0…1; вне диапазона/не число — клэмп/дефолт. */
  volume?: number;
  /** true — не трогать WebAudio и вернуть false. */
  muted?: boolean;
}

type AudioContextCtor = new () => AudioContext;

let sharedContext: AudioContext | null = null;

function audioContextCtor(): AudioContextCtor | null {
  try {
    const scope = (typeof window !== 'undefined' ? window : globalThis) as unknown as {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    const ctor = scope.AudioContext ?? scope.webkitAudioContext;
    return typeof ctor === 'function' ? ctor : null;
  } catch {
    return null;
  }
}

/** Есть ли в окружении WebAudio (`AudioContext` / `webkitAudioContext`). */
export function isStartSignalSupported(): boolean {
  return audioContextCtor() !== null;
}

/** Клэмп громкости в 0…1; не число/NaN/Infinity → DEFAULT_SIGNAL_VOLUME. */
export function clampSignalVolume(volume: unknown): number {
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return DEFAULT_SIGNAL_VOLUME;
  return Math.min(1, Math.max(0, volume));
}

/**
 * Запланировать огибающую громкости: тихий старт → volume → тихий хвост.
 * Если AudioParam — упрощённая заглушка без методов автоматизации, просто
 * выставляем `value` (моки/старые реализации).
 */
function scheduleGainEnvelope(
  param: AudioParam | undefined,
  volume: number,
  startSec: number,
  durationSec: number,
): void {
  if (!param || typeof param !== 'object') return;
  try {
    param.value = volume;
  } catch {
    /* значение может быть только для чтения */
  }
  const attackSec = Math.min(0.005, durationSec / 4);
  const releaseSec = Math.min(0.02, durationSec / 3);
  const attackEnd = startSec + attackSec;
  const releaseStart = Math.max(attackEnd, startSec + durationSec - releaseSec);
  const end = startSec + durationSec;
  const canRamp = typeof param.setValueAtTime === 'function' && typeof param.linearRampToValueAtTime === 'function';
  if (canRamp) {
    param.setValueAtTime(0, startSec);
    param.linearRampToValueAtTime(volume, attackEnd);
    param.setValueAtTime(volume, releaseStart);
    param.linearRampToValueAtTime(0, end);
  }
}

/**
 * Проиграть сигнал команды. Возвращает true, только если тоны реально
 * запланированы в WebAudio; false — при muted, отсутствии AudioContext,
 * неизвестной команде или ошибке WebAudio.
 */
export async function playStartSignal(command: StartSignalCommand, opts?: PlayStartSignalOptions): Promise<boolean> {
  if (opts?.muted === true) return false;
  const tones = buildStartSignalTones(command);
  if (tones.length === 0) return false;
  const Ctor = audioContextCtor();
  if (!Ctor) return false;
  try {
    let ctx = sharedContext;
    if (!ctx || ctx.state === 'closed') {
      ctx = new Ctor();
      sharedContext = ctx;
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const resumed: unknown = ctx.resume();
        if (resumed && typeof (resumed as Promise<void>).catch === 'function') {
          void (resumed as Promise<void>).catch(() => {
            /* автозапуск может быть заблокирован до жеста — расписание уже создано */
          });
        }
      } catch {
        /* resume недоступен в заглушке/старом WebView */
      }
    }
    const volume = clampSignalVolume(opts?.volume);
    const currentTime = typeof ctx.currentTime === 'number' && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    let cursor = currentTime + 0.01;
    for (const tone of tones) {
      const durationSec = tone.durationMs / 1000;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = tone.freqHz;
      scheduleGainEnvelope(gain?.gain, volume, cursor, durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(cursor);
      osc.stop(cursor + durationSec);
      cursor += durationSec + tone.gapAfterMs / 1000;
    }
    return true;
  } catch {
    // Сбойное окружение/контекст не переиспользуем: закрываем best-effort и
    // сбрасываем, чтобы следующий вызов начал с чистого AudioContext.
    const broken = sharedContext;
    sharedContext = null;
    if (broken && typeof broken.close === 'function') {
      try {
        const closing: unknown = broken.close();
        if (closing && typeof (closing as Promise<void>).catch === 'function') {
          void (closing as Promise<void>).catch(() => {
            /* закрытие сбойного контекста не критично */
          });
        }
      } catch {
        /* контекст уже непригоден */
      }
    }
    return false;
  }
}

/** Закрыть общий AudioContext; следующий `playStartSignal` создаст новый. */
export async function closeStartSignalContext(): Promise<void> {
  const ctx = sharedContext;
  sharedContext = null;
  if (!ctx || typeof ctx.close !== 'function') return;
  try {
    await ctx.close();
  } catch {
    /* контекст уже закрыт или закрытие недоступно */
  }
}
