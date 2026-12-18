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

/** Логарифм гаммы (Lanczos, g=5, n=6). */
function lgamma(x: number): number {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Непрерывная дробь для неполной беты (Numerical Recipes). */
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Регуляризованная неполная бета I_x(a,b). */
function betai(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Квантиль Beta(a,b) бисекцией по I_x(a,b). */
export function betaQuantile(p: number, a: number, b: number): number {
  if (!(a > 0) || !(b > 0)) return 0;
  const target = Math.max(0, Math.min(1, p));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (betai(a, b, mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface AttemptLogEntry {
  /** ISO-дата старта. */
  date: string;
  /** Зачётные попытки из 3 в рывке. */
  snatchMade: number;
  /** Зачётные попытки из 3 в толчке. */
  cleanJerkMade: number;
  /** Детализация по попыткам (1/0, длина 3): opener / 2-я / 3-я. */
  snatchWins?: number[];
  cleanJerkWins?: number[];
  /** Симуляция (mock): по умолчанию не идёт в статистику, пока не поправят. */
  simulated?: boolean;
}

/** 3 элемента по 0/1; undefined, если массив не передан. */
function normalizeWins(w: unknown): number[] | undefined {
  if (!Array.isArray(w)) return undefined;
  const arr = w.slice(0, 3).map((v) => (Number(v) > 0 ? 1 : 0));
  while (arr.length < 3) arr.push(0);
  return arr;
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

/** Нормализовать запись: дата обязательна, счётчики клэмпятся 0..3, simulated только true. */
function normalizeEntry(x: any): AttemptLogEntry | null {
  if (!x || !isIsoDate(x.date)) return null;
  const snatchWins = normalizeWins(x.snatchWins);
  const cleanJerkWins = normalizeWins(x.cleanJerkWins);
  const entry: AttemptLogEntry = {
    date: x.date,
    snatchMade: snatchWins ? snatchWins.reduce((a, b) => a + b, 0) : clampMade(x.snatchMade),
    cleanJerkMade: cleanJerkWins ? cleanJerkWins.reduce((a, b) => a + b, 0) : clampMade(x.cleanJerkMade),
  };
  if (snatchWins) entry.snatchWins = snatchWins;
  if (cleanJerkWins) entry.cleanJerkWins = cleanJerkWins;
  if (x.simulated === true) entry.simulated = true;
  return entry;
}

function normalizeList(list: unknown): AttemptLogEntry[] {
  return (Array.isArray(list) ? list : [])
    .map(normalizeEntry)
    .filter((x): x is AttemptLogEntry => x !== null)
    .slice(-ATTEMPT_LOG_CAP);
}

export function loadAttemptLog(): AttemptLogEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ATTEMPT_LOG_KEY);
    if (!raw) return [];
    return normalizeList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveAttemptLog(list: AttemptLogEntry[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(ATTEMPT_LOG_KEY, JSON.stringify(normalizeList(list)));
    return true;
  } catch {
    return false;
  }
}

/** Добавить старт (дата, зачёт в рывке/толчке из 3, признак симуляции) и сохранить. */
export function pushAttemptEntry(
  list: AttemptLogEntry[],
  entry: {
    date: string;
    snatchMade: number;
    cleanJerkMade: number;
    simulated?: boolean;
    snatchWins?: number[];
    cleanJerkWins?: number[];
  },
): AttemptLogEntry[] {
  const base = normalizeList(list);
  const added = normalizeEntry(entry);
  const next = (added ? [...base, added] : base).slice(-ATTEMPT_LOG_CAP);
  saveAttemptLog(next);
  return next;
}

/** Удалить старт по индексу (вне диапазона — без изменений) и сохранить. */
export function removeAttemptEntry(list: AttemptLogEntry[], index: number): AttemptLogEntry[] {
  const base = normalizeList(list);
  const i = Math.trunc(Number(index));
  const next = i >= 0 && i < base.length ? base.filter((_, j) => j !== i) : base;
  saveAttemptLog(next);
  return next;
}

/**
 * Поправить старт по индексу (счётчики клэмпятся 0..3) и сохранить.
 * wins (длина 3, bool/0/1) нормализуются; при их наличии made = число истинных
 * (для согласованности); без wins старые wins сохраняются.
 */
export function updateAttemptEntry(
  list: AttemptLogEntry[],
  index: number,
  patch: Partial<Pick<AttemptLogEntry, 'date' | 'snatchMade' | 'cleanJerkMade' | 'simulated'>> & {
    snatchWins?: Array<number | boolean>;
    cleanJerkWins?: Array<number | boolean>;
  },
): AttemptLogEntry[] {
  const base = normalizeList(list);
  const i = Math.trunc(Number(index));
  if (i < 0 || i >= base.length) return base;
  const cur = base[i];
  const patchSnatchWins = normalizeWins(patch.snatchWins);
  const patchCjWins = normalizeWins(patch.cleanJerkWins);
  const snatchWins = patchSnatchWins ?? normalizeWins(cur.snatchWins);
  const cleanJerkWins = patchCjWins ?? normalizeWins(cur.cleanJerkWins);
  const nextEntry: AttemptLogEntry = {
    date: isIsoDate(patch.date) ? patch.date : cur.date,
    snatchMade: snatchWins
      ? snatchWins.reduce((a, b) => a + b, 0)
      : patch.snatchMade !== undefined
        ? clampMade(patch.snatchMade)
        : cur.snatchMade,
    cleanJerkMade: cleanJerkWins
      ? cleanJerkWins.reduce((a, b) => a + b, 0)
      : patch.cleanJerkMade !== undefined
        ? clampMade(patch.cleanJerkMade)
        : cur.cleanJerkMade,
  };
  if (snatchWins) nextEntry.snatchWins = snatchWins;
  if (cleanJerkWins) nextEntry.cleanJerkWins = cleanJerkWins;
  const simulated = patch.simulated !== undefined ? patch.simulated : cur.simulated;
  if (simulated === true) nextEntry.simulated = true;
  const next = base.slice();
  next[i] = nextEntry;
  saveAttemptLog(next);
  return next;
}

/** Экспорт дневника в JSON-строку для переноса между устройствами. */
export function exportAttemptLog(list: AttemptLogEntry[]): string {
  return JSON.stringify({ version: 1, entries: normalizeList(list) });
}

/** Импорт JSON-строки; при ошибке — null, при успехе список сохраняется. */
export function importAttemptLog(raw: string): AttemptLogEntry[] | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (!Array.isArray(parsed.entries)) return null;
    const cleaned: AttemptLogEntry[] = [];
    for (const x of parsed.entries) {
      if (!x || typeof x !== 'object' || !isIsoDate(x.date)) return null;
      const snatchWins = normalizeWins(x.snatchWins);
      const cleanJerkWins = normalizeWins(x.cleanJerkWins);
      const snatchMade = Number(x.snatchMade);
      const cleanJerkMade = Number(x.cleanJerkMade);
      if (!snatchWins && !Number.isFinite(snatchMade)) return null;
      if (!cleanJerkWins && !Number.isFinite(cleanJerkMade)) return null;
      const entry: AttemptLogEntry = {
        date: x.date,
        snatchMade: snatchWins ? snatchWins.reduce((a, b) => a + b, 0) : clampMade(snatchMade),
        cleanJerkMade: cleanJerkWins ? cleanJerkWins.reduce((a, b) => a + b, 0) : clampMade(cleanJerkMade),
      };
      if (snatchWins) entry.snatchWins = snatchWins;
      if (cleanJerkWins) entry.cleanJerkWins = cleanJerkWins;
      if (x.simulated === true) entry.simulated = true;
      cleaned.push(entry);
    }
    const next = cleaned.slice(-ATTEMPT_LOG_CAP);
    saveAttemptLog(next);
    return next;
  } catch {
    return null;
  }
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
  /** Детализация по номеру попытки (только из записей с wins). */
  byAttempt: {
    snatch: Array<{ attempt: 1 | 2 | 3; attempts: number; made: number }>;
    cleanJerk: Array<{ attempt: 1 | 2 | 3; attempts: number; made: number }>;
  };
}

export function attemptLogStats(log: AttemptLogEntry[], opts?: { includeSimulated?: boolean }): AttemptLogStats {
  const list = (Array.isArray(log) ? log : []).filter((e) => (opts?.includeSimulated ? true : e.simulated !== true));
  const snatchMade = list.reduce((a, e) => a + clampMade(e.snatchMade), 0);
  const cjMade = list.reduce((a, e) => a + clampMade(e.cleanJerkMade), 0);
  const attempts = list.length * 6;
  const made = snatchMade + cjMade;
  const byAttempt = {
    snatch: [0, 1, 2].map((i) => {
      let a = 0;
      let m = 0;
      for (const e of list) {
        if (!e.snatchWins) continue;
        a += 1;
        m += e.snatchWins[i] ? 1 : 0;
      }
      return { attempt: (i + 1) as 1 | 2 | 3, attempts: a, made: m };
    }),
    cleanJerk: [0, 1, 2].map((i) => {
      let a = 0;
      let m = 0;
      for (const e of list) {
        if (!e.cleanJerkWins) continue;
        a += 1;
        m += e.cleanJerkWins[i] ? 1 : 0;
      }
      return { attempt: (i + 1) as 1 | 2 | 3, attempts: a, made: m };
    }),
  };
  return {
    meets: list.length,
    attempts,
    made,
    rate: attempts > 0 ? made / attempts : null,
    snatchAttempts: list.length * 3,
    snatchMade,
    cleanJerkAttempts: list.length * 3,
    cleanJerkMade: cjMade,
    byAttempt,
  };
}

export interface AttemptLiftProbability {
  p: number;
  /** 80% доверительный интервал (нормальное приближение к Beta-постериору), 0..1. */
  ci80: [number, number];
  prior: number;
  personal: number | null;
  attempts: number;
  made: number;
  label: string;
}

/** z для двустороннего 80% интервала (1.2816). */
const CI80_Z = 1.2816;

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
      ci80: [0, 1],
      prior: 0,
      personal: null,
      attempts: 0,
      made: 0,
      label: 'нет данных (нужна группа: пол/вес)',
    };
  }
  const prior = rates.length ? rates.reduce((a, b) => a + Number(b), 0) / rates.length / 100 : 0.5;
  const k = ATTEMPT_PRIOR_STRENGTH;
  const attemptsN = Math.max(0, Number(attempts) || 0);
  const madeN = Math.max(0, Math.min(attemptsN, Number(made) || 0));
  // Beta-постериор: mean = a/(a+b), дисперсия = a*b/((a+b)^2*(a+b+1)).
  const a = madeN + prior * k;
  const b = attemptsN - madeN + (1 - prior) * k;
  const p = a / (a + b);
  // Точный 80% интервал: квантили Beta(a,b), без нормального приближения.
  const ciLo = betaQuantile(0.1, a, b);
  const ciHi = betaQuantile(0.9, a, b);
  const round3 = (v: number) => Math.round(v * 1000) / 1000;
  const personal = attemptsN > 0 ? madeN / attemptsN : null;
  return {
    p: round3(p),
    ci80: [round3(Math.max(0, ciLo)), round3(Math.min(1, ciHi))],
    prior: round3(prior),
    personal,
    attempts: attemptsN,
    made: madeN,
    label: !rates.length
      ? `личные ${madeN}/${attemptsN} (группа неизвестна) → ${Math.round(p * 100)}%`
      : attemptsN === 0
        ? `групповая ${Math.round(prior * 100)}% (личных попыток нет)`
        : `личные ${madeN}/${attemptsN} + группа ${Math.round(prior * 100)}% → ${Math.round(p * 100)}%`,
  };
}

/** Постериор для конкретной попытки (opener/2-я/3-я): приор из Table 6. */
export function attemptNumberProbability(
  groupRows: Array<{ attempt: 1 | 2 | 3; snatch: number; cleanJerk: number }> | null | undefined,
  stats: AttemptLogStats,
  lift: 'snatch' | 'cleanJerk',
  attempt: 1 | 2 | 3,
): { p: number; prior: number; attempts: number; made: number; label: string } {
  const row = Array.isArray(groupRows) ? groupRows.find((r) => r.attempt === attempt) : undefined;
  const prior = row ? Math.max(0, Math.min(100, Number(row[lift]))) / 100 : 0.5;
  const cell = stats.byAttempt[lift].find((c) => c.attempt === attempt);
  const attempts = cell?.attempts || 0;
  const made = cell?.made || 0;
  const k = ATTEMPT_PRIOR_STRENGTH;
  const p = (made + prior * k) / (attempts + k);
  return {
    p: Math.round(p * 1000) / 1000,
    prior: Math.round(prior * 1000) / 1000,
    attempts,
    made,
    label:
      attempts === 0
        ? `${attempt}-я: группа ${Math.round(prior * 100)}% (личных нет)`
        : `${attempt}-я: личные ${made}/${attempts} + группа ${Math.round(prior * 100)}% → ${Math.round(p * 100)}%`,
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
