/**
 * start-signal.engine.ts — D-20 (волна 30): звуковые сигналы старта для
 * армрестлинга — «Приготовиться / Старт / Стоп / Отдых».
 *
 * Чистый детерминированный движок без WebAudio/React: только команды и
 * раскладка тонов. Воспроизведение — в `start-signal-player.ts` (graceful
 * fallback при недоступном AudioContext: jsdom, старый WebView, SSR).
 *
 * Инварианты:
 *  - частота тона — целое число в 100…2000 Гц;
 *  - длительность тона — целое число в 40…1000 мс;
 *  - пауза после тона — целое число в 0…1000 мс;
 *  - не больше MAX_SIGNAL_TONES = 6 тонов на команду;
 *  - раскладка детерминирована: без random/Date/сети.
 *
 * UI-интеграция (хаб армрестлинга) — в окно разморозки `arm/**`.
 */

export type StartSignalCommand = 'ready' | 'go' | 'stop' | 'rest';

export interface StartSignalTone {
  freqHz: number;
  durationMs: number;
  gapAfterMs: number;
}

export const START_SIGNAL_COMMANDS: readonly StartSignalCommand[] = ['ready', 'go', 'stop', 'rest'];

export const SIGNAL_MIN_FREQ_HZ = 100;
export const SIGNAL_MAX_FREQ_HZ = 2000;
export const SIGNAL_MIN_DURATION_MS = 40;
export const SIGNAL_MAX_DURATION_MS = 1000;
export const SIGNAL_MIN_GAP_MS = 0;
export const SIGNAL_MAX_GAP_MS = 1000;
export const MAX_SIGNAL_TONES = 6;

/** Русские подписи команд (для HUD/озвучки/логов). */
export const SIGNAL_LABELS: Record<StartSignalCommand, string> = {
  ready: 'Приготовиться',
  go: 'Старт',
  stop: 'Стоп',
  rest: 'Отдых',
};

/**
 * Эталонные раскладки тонов: одна команда — короткая узнаваемая фраза.
 * `gapAfterMs` — пауза ПОСЛЕ тона; у последнего тона команды всегда 0.
 */
export const SIGNAL_TONE_RECIPES: Readonly<Record<StartSignalCommand, readonly StartSignalTone[]>> = {
  // «Приготовиться» — один ровный тон 880 Гц.
  ready: [{ freqHz: 880, durationMs: 150, gapAfterMs: 0 }],
  // «Старт» — два коротких импульса 1100 Гц.
  go: [
    { freqHz: 1100, durationMs: 120, gapAfterMs: 70 },
    { freqHz: 1100, durationMs: 120, gapAfterMs: 0 },
  ],
  // «Стоп» — один низкий длинный тон 300 Гц.
  stop: [{ freqHz: 300, durationMs: 350, gapAfterMs: 0 }],
  // «Отдых» — три ровных сигнала 660 Гц.
  rest: [
    { freqHz: 660, durationMs: 100, gapAfterMs: 80 },
    { freqHz: 660, durationMs: 100, gapAfterMs: 80 },
    { freqHz: 660, durationMs: 100, gapAfterMs: 0 },
  ],
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Привести один тон к допустимым диапазонам: частота 100…2000 Гц,
 * длительность 40…1000 мс, пауза 0…1000 мс; нечисловое значение → минимум
 * диапазона. Возвращает новый объект, исходный тон не меняется.
 */
export function clampSignalTone(tone: StartSignalTone): StartSignalTone {
  const raw: Partial<StartSignalTone> = tone && typeof tone === 'object' ? tone : {};
  return {
    freqHz: clampInt(raw.freqHz, SIGNAL_MIN_FREQ_HZ, SIGNAL_MAX_FREQ_HZ, SIGNAL_MIN_FREQ_HZ),
    durationMs: clampInt(raw.durationMs, SIGNAL_MIN_DURATION_MS, SIGNAL_MAX_DURATION_MS, SIGNAL_MIN_DURATION_MS),
    gapAfterMs: clampInt(raw.gapAfterMs, SIGNAL_MIN_GAP_MS, SIGNAL_MAX_GAP_MS, SIGNAL_MIN_GAP_MS),
  };
}

/** Клэмп всех тонов и ограничение списка MAX_SIGNAL_TONES тонами (лишние отбрасываются). */
export function normalizeSignalTones(tones: readonly StartSignalTone[]): StartSignalTone[] {
  if (!Array.isArray(tones)) return [];
  return tones.slice(0, MAX_SIGNAL_TONES).map((tone) => clampSignalTone(tone));
}

/**
 * Раскладка тонов для команды. Неизвестная команда (runtime-мусор) → [].
 * Каждый вызов возвращает новый массив: мутация результата не портит эталон.
 */
export function buildStartSignalTones(command: StartSignalCommand): StartSignalTone[] {
  if (!Object.prototype.hasOwnProperty.call(SIGNAL_TONE_RECIPES, command)) return [];
  const recipe = SIGNAL_TONE_RECIPES[command];
  return normalizeSignalTones(recipe);
}

/** RU-подпись команды; неизвестная команда → пустая строка. */
export function signalLabel(command: StartSignalCommand): string {
  if (!Object.prototype.hasOwnProperty.call(SIGNAL_LABELS, command)) return '';
  return SIGNAL_LABELS[command];
}
