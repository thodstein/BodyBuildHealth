/**
 * timer-voice.engine.ts — голосовые счёты таймеров (TTS).
 *
 * Волна 30 / D-16: чистый модуль без обращения к speechSynthesis — строит
 * русские фразы для повторов/раундов (1…60 словами, дальше числом), фразы фаз
 * и хранит настройку голоса `he_timer_voice_v1`.
 *
 * По умолчанию ВСЁ выключено (звук off by default): мастер-флаг `enabled`,
 * объявления фаз `announcePhases` и счёт повторов `countReps`. Битые записи
 * хранилища безопасно сводятся к дефолту — без исключений и без ложного «вкл».
 */

export const TIMER_VOICE_KEY = 'he_timer_voice_v1';

export interface TimerVoiceSettings {
  /** Мастер-переключатель голоса (TTS). */
  enabled: boolean;
  /** Объявлять смену фаз/этапов. */
  announcePhases: boolean;
  /** Считать завершённые повторы/раунды числом. */
  countReps: boolean;
}

/** Дефолт — всё выключено (звук off by default). */
export const DEFAULT_TIMER_VOICE_SETTINGS: Readonly<TimerVoiceSettings> = Object.freeze({
  enabled: false,
  announcePhases: false,
  countReps: false,
});

const UNITS = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять'] as const;

const TEENS = [
  'одиннадцать',
  'двенадцать',
  'тринадцать',
  'четырнадцать',
  'пятнадцать',
  'шестнадцать',
  'семнадцать',
  'восемнадцать',
  'девятнадцать',
] as const;

const TENS: readonly string[] = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят'];

const MAX_WORD_COUNT = 60;

function numberWord(value: number): string {
  if (value <= 10) return UNITS[value];
  if (value < 20) return TEENS[value - 11];
  const ten = Math.floor(value / 10);
  const unit = value % 10;
  const tenWord = TENS[ten] || '';
  return unit === 0 ? tenWord : `${tenWord} ${UNITS[unit]}`.trim();
}

/**
 * Фраза счёта для номера повтора/раунда:
 * 1 → «раз», 2 → «два», … 60 → «шестьдесят»; больше 60 — числом («61»).
 * Неконечное значение → пустая строка; ≤ 0 — числом.
 */
export function buildCountPhrase(n: number): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  const value = Math.trunc(n);
  if (value < 1 || value > MAX_WORD_COUNT) return String(value);
  if (value === 1) return 'раз';
  return numberWord(value);
}

export type TimerVoicePhaseKind = 'work' | 'rest' | 'prepare' | 'cooldown' | 'next' | 'done';

export interface TimerVoiceAnnouncementOptions {
  /** Добавить подпись этапа к базовой фразе: «Работа: Спринт». */
  includeLabel?: boolean;
  /** Номер раунда (вместе с totalRounds): «Работа. Раунд 2 из 5». */
  round?: number;
  totalRounds?: number;
}

const PHASE_BASE: Record<Exclude<TimerVoicePhaseKind, 'next'>, string> = {
  work: 'Работа',
  rest: 'Отдых',
  prepare: 'Приготовься',
  cooldown: 'Заминка',
  done: 'Готово',
};

function validRound(round: number | undefined, totalRounds: number | undefined): boolean {
  return (
    typeof round === 'number' &&
    typeof totalRounds === 'number' &&
    Number.isInteger(round) &&
    Number.isInteger(totalRounds) &&
    round >= 1 &&
    totalRounds >= 1 &&
    round <= totalRounds
  );
}

/**
 * Фраза объявления фазы:
 * work → «Работа», rest → «Отдых», prepare → «Приготовься»,
 * next → «Следующий этап: <label>», done → «Готово».
 */
export function buildPhaseAnnouncement(
  kind: TimerVoicePhaseKind,
  label?: string,
  opts: TimerVoiceAnnouncementOptions = {},
): string {
  const cleanLabel = typeof label === 'string' ? label.trim() : '';
  if (kind === 'next') {
    return cleanLabel ? `Следующий этап: ${cleanLabel}` : 'Следующий этап';
  }
  const base = (PHASE_BASE as Record<string, string>)[kind] || 'Этап';
  let text = base;
  if (kind !== 'done' && opts.includeLabel !== false && cleanLabel && cleanLabel.toLowerCase() !== base.toLowerCase()) {
    text = `${base}: ${cleanLabel}`;
  }
  if (kind !== 'done' && validRound(opts.round, opts.totalRounds)) {
    text = `${text}. Раунд ${opts.round} из ${opts.totalRounds}`;
  }
  return text;
}

/**
 * Включён ли голос (мастер-флаг). Сами подрежимы (`announcePhases`,
 * `countReps`) проверяются отдельно — без них речь не произносится.
 */
export function timerVoiceEnabled(settings: TimerVoiceSettings | null | undefined): boolean {
  return Boolean(settings && typeof settings === 'object' && settings.enabled === true);
}

function normalizeVoiceSettings(raw: unknown): TimerVoiceSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_TIMER_VOICE_SETTINGS };
  }
  const r = raw as Record<string, unknown>;
  return {
    enabled: r.enabled === true,
    announcePhases: r.announcePhases === true,
    countReps: r.countReps === true,
  };
}

/** Безопасно нормализовать произвольное значение в настройки голоса. */
export function parseTimerVoiceSettings(raw: unknown): TimerVoiceSettings {
  return normalizeVoiceSettings(raw);
}

/** Прочитать настройки голоса; битое хранилище → всё выключено. */
export function loadTimerVoiceSettings(): TimerVoiceSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_TIMER_VOICE_SETTINGS };
    const text = localStorage.getItem(TIMER_VOICE_KEY);
    if (!text) return { ...DEFAULT_TIMER_VOICE_SETTINGS };
    return normalizeVoiceSettings(JSON.parse(text));
  } catch {
    return { ...DEFAULT_TIMER_VOICE_SETTINGS };
  }
}

/** Сохранить настройки голоса. Возвращает false при недоступном хранилище. */
export function saveTimerVoiceSettings(settings: TimerVoiceSettings): boolean {
  const normalized = normalizeVoiceSettings(settings);
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(TIMER_VOICE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}
