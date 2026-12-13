/**
 * strength-sport-attempt-log.engine.ts — персональный дневник соревновательных попыток.
 *
 * Зачем: групповая таблица (Erdağı 2024, PMID 39543189) даёт долю зачёта у медалистов
 * ЧМ, но не знает конкретного атлета. Здесь атлет записывает свои попытки (0-3 в рывке
 * и 0-3 в толчке за старт), и модель обновляет групповую априорку его статистикой.
 *
 * Это МОДЕЛЬ ПРИЛОЖЕНИЯ, а не предсказание федерации/науки:
 * - априорка — групповая доля зачёта (пол × весовая группа) из Table 6;
 * - сила априорки k = 12 «виртуальных попыток» (Beta(α=p·k, β=(1−p)·k));
 * - постериор = (зачёт + α) / (попытки + k);
 * - при n = 0 возвращается ровно групповая доля (модель ничего не выдумывает).
 * Выбор k — параметр модели (не из статьи), поэтому в UI он подписан как модель.
 */

export interface AttemptLogEntry {
  /** ISO-дата старта. */
  date: string;
  /** Зачётные попытки из 3 в рывке. */
  snatchMade: number;
  /** Зачётные попытки из 3 в толчке. */
  cleanJerkMade: number;
}

export const ATTEMPT_LOG_KEY = 'he_ss_attempt_log_v1';
export const ATTEMPT_LOG_CAP = 24;
/** Сила групповой априорки в «виртуальных попытках» (параметр модели). */
export const ATTEMPT_PRIOR_STRENGTH = 12;

function clampMade(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, n));
}

function isIsoDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function loadAttemptLog(): AttemptLogEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ATTEMPT_LOG_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x: any) => x && isIsoDate(x.date))
      .map((x: any) => ({
        date: x.date,
        snatchMade: clampMade(x.snatchMade),
        cleanJerkMade: clampMade(x.cleanJerkMade),
      }))
      .slice(-ATTEMPT_LOG_CAP);
  } catch {
    return [];
  }
}

export function saveAttemptLog(list: AttemptLogEntry[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const clean = (Array.isArray(list) ? list : [])
      .filter((x) => x && isIsoDate(x.date))
      .map((x) => ({ date: x.date, snatchMade: clampMade(x.snatchMade), cleanJerkMade: clampMade(x.cleanJerkMade) }))
      .slice(-ATTEMPT_LOG_CAP);
    localStorage.setItem(ATTEMPT_LOG_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

/** Добавить старт (дата, зачёт в рывке/толчке из 3) и сохранить. */
export function pushAttemptEntry(
  list: AttemptLogEntry[],
  entry: { date: string; snatchMade: number; cleanJerkMade: number },
): AttemptLogEntry[] {
  const next = [
    ...(Array.isArray(list) ? list : []),
    { date: entry.date, snatchMade: clampMade(entry.snatchMade), cleanJerkMade: clampMade(entry.cleanJerkMade) },
  ].slice(-ATTEMPT_LOG_CAP);
  saveAttemptLog(next);
  return next;
}

export interface AttemptLogStats {
  meets: number;
  /** Все попытки (рывок + толчок). */
  attempts: number;
  made: number;
  /** Доля зачёта по факту (0..1); null при 0 попыток. */
  rate: number | null;
  /** По лифтам: 3 попытки за старт в каждом. */
  snatchAttempts: number;
  snatchMade: number;
  cleanJerkAttempts: number;
  cleanJerkMade: number;
}

export function attemptLogStats(log: AttemptLogEntry[]): AttemptLogStats {
  const list = Array.isArray(log) ? log : [];
  const snatchMade = list.reduce((a, e) => a + clampMade(e.snatchMade), 0);
  const cjMade = list.reduce((a, e) => a + clampMade(e.cleanJerkMade), 0);
  const attempts = list.length * 6;
  const made = snatchMade + cjMade;
  return {
    meets: list.length,
    attempts,
    made,
    rate: attempts > 0 ? made / attempts : null,
    snatchAttempts: list.length * 3,
    snatchMade,
    cleanJerkAttempts: list.length * 3,
    cleanJerkMade: cjMade,
  };
}

export interface AttemptLiftProbability {
  p: number;
  prior: number;
  personal: number | null;
  attempts: number;
  made: number;
  label: string;
}

/** Постериор для одного лифта: априорка = средняя доля зачёта по 3 попыткам группы. */
export function attemptLiftProbability(
  groupRates: number[] | null | undefined,
  made: number,
  attempts: number,
): AttemptLiftProbability {
  const rates = Array.isArray(groupRates) ? groupRates.filter((x) => Number.isFinite(Number(x))) : [];
  // Без групповой таблицы и без личных попыток честно «нет данных», а не 50%.
  if (!rates.length && attempts === 0) {
    return {
      p: 0,
      prior: 0,
      personal: null,
      attempts: 0,
      made: 0,
      label: 'нет данных (нужна группа: пол/вес)',
    };
  }
  const prior = rates.length ? rates.reduce((a, b) => a + Number(b), 0) / rates.length / 100 : 0.5;
  const k = ATTEMPT_PRIOR_STRENGTH;
  const p = (made + prior * k) / (attempts + k);
  const personal = attempts > 0 ? made / attempts : null;
  return {
    p: Math.round(p * 1000) / 1000,
    prior: Math.round(prior * 1000) / 1000,
    personal,
    attempts,
    made,
    label: !rates.length
      ? `личные ${made}/${attempts} (группа неизвестна) → ${Math.round(p * 100)}%`
      : attempts === 0
        ? `групповая ${Math.round(prior * 100)}% (личных попыток нет)`
        : `личные ${made}/${attempts} + группа ${Math.round(prior * 100)}% → ${Math.round(p * 100)}%`,
  };
}

export interface AttemptProbability {
  /** Модельная вероятность зачёта попытки (0..1). */
  p: number;
  /** Групповая априорка (0..1) или null, если группу не определить. */
  prior: number | null;
  /** Персональная доля по факту (0..1) или null. */
  personal: number | null;
  attempts: number;
  made: number;
  /** Человекочитаемая подпись: что именно посчитано. */
  label: string;
}

/**
 * Постериорная вероятность зачёта попытки: Beta-априорка из групповой таблицы,
 * обновлённая личным дневником. Без личных попыток = групповая доля.
 */
export function attemptProbability(groupPct: number | null | undefined, log: AttemptLogEntry[]): AttemptProbability {
  const stats = attemptLogStats(log);
  const prior = Number.isFinite(Number(groupPct)) ? Math.max(0, Math.min(100, Number(groupPct))) / 100 : null;
  if (prior == null && stats.rate == null) {
    return { p: 0, prior: null, personal: null, attempts: 0, made: 0, label: 'нет данных для оценки' };
  }
  const k = ATTEMPT_PRIOR_STRENGTH;
  const priorP = prior ?? stats.rate ?? 0.5;
  const alpha = priorP * k;
  const beta = (1 - priorP) * k;
  const p = (stats.made + alpha) / (stats.attempts + k);
  const personalPct = stats.rate != null ? Math.round(stats.rate * 100) : null;
  const label =
    stats.attempts === 0
      ? `групповая оценка ${Math.round(priorP * 100)}% (личных попыток нет)`
      : `модель: групповая ${Math.round(priorP * 100)}% + личные ${stats.made}/${stats.attempts} (${personalPct}%) → ${Math.round(p * 100)}%`;
  return {
    p: Math.round(p * 1000) / 1000,
    prior: priorP,
    personal: stats.rate,
    attempts: stats.attempts,
    made: stats.made,
    label,
  };
}
