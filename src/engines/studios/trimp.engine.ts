/**
 * trimp.engine.ts — Banister TRIMP по тренировкам носимого (Health Connect / Apple Health /
 * импорт) и wellness-эвристика Strain относительно личной базы TRIMP.
 *
 * Формулы:
 *  • Banister TRIMP (Banister 1991, «Modeling elite athletic performance»; Morton,
 *    Fitz-Clarke & Banister 1990, J Appl Physiol — экспоненциальная поправка):
 *      HRr = (avgHr − hrRest) / (hrMax − hrRest)   [зажимается в 0..1]
 *      TRIMP = durationMin × HRr × k × e^(b·HRr)
 *      мужчины: k = 0.64, b = 1.92; женщины: k = 0.86, b = 1.67
 *    (те же коэффициенты уже используются в `src/engines/lms/cardio-physiology.engine.ts`).
 *  • Strain по TRIMP (wellness-эвристика для самонаблюдения, НЕ медицинская норма):
 *      score = clamp(TRIMP / средняя_личная_база_TRIMP × 50, 0..100).
 *
 * Без обязательных полей (durationMin, avgHr, hrRest, hrMax) или при некорректных
 * значениях возвращается null — значения не выдумываются. Длительность зажимается
 * в 0..600 мин (свыше 600 → 600), пульс принимается только в диапазоне 30..250 уд/мин
 * (вне диапазона → null), hrMax должен быть больше hrRest.
 */
import { isIsoDate, shiftIsoDate } from '../../core/local-date';

/** Допустимый диапазон пульса, уд/мин (валидация сырых данных, не медицинская норма). */
export const TRIMP_HR_MIN = 30;
export const TRIMP_HR_MAX = 250;
/** Максимальная учитываемая длительность тренировки, мин (свыше зажимается). */
export const TRIMP_DURATION_MAX_MIN = 600;
/** Середина шкалы Strain: TRIMP равен личной средней → 50. */
export const TRIMP_STRAIN_MIDPOINT = 50;
/** Окно личной базы TRIMP (дней до даты, как в daily-scores Strain). */
export const TRIMP_BASELINE_WINDOW_DAYS = 7;
/** Пометка источника: эвристика, не диагноз. */
export const TRIMP_STRAIN_NOTE_RU = 'wellness-эвристика: TRIMP относительно личной средней, не диагноз';

export type TrimpSex = 'm' | 'f';

export interface TrimpInput {
  durationMin?: number | null;
  avgHr?: number | null;
  hrRest?: number | null;
  hrMax?: number | null;
  sex?: TrimpSex | null;
}

export interface TrimpProfile {
  hrRest?: number | null;
  hrMax?: number | null;
  sex?: TrimpSex | null;
}

export interface TrimpWorkoutInput {
  type?: string | null;
  start?: string | null;
  end?: string | null;
  durationMin?: number | null;
  activeKcal?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
}

/** Минимальный срез дневной записи носимого, нужный для TRIMP. */
export interface TrimpDailyEntry {
  date?: string | null;
  restingHR?: number | null;
  maxHR?: number | null;
  workouts?: readonly TrimpWorkoutInput[] | null;
}

export interface DailyTrimpSummary {
  date: string;
  /** Суммарный Banister TRIMP сессий с валидными HR-данными. */
  trimp: number;
  /** Число сессий, по которым TRIMP посчитан. */
  sessions: number;
  /** Число сессий без достаточных HR-данных (пропущены, не выдумываются). */
  skipped: number;
  /** Суммарная длительность сессий с TRIMP, мин (каждая зажата 0..600). */
  durationMin: number;
}

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

const finiteOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseTimeMs(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return null;
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/**
 * Banister TRIMP одной тренировки/сессии.
 * Возвращает null, если не хватает durationMin / avgHr / hrRest / hrMax или значения
 * некорректны (NaN, ≤ 0, пульс вне 30–250, hrMax ≤ hrRest).
 * Длительность > 600 мин зажимается в 600; HRr зажимается в 0..1.
 */
export function computeTrimp(input: TrimpInput | null | undefined): number | null {
  if (!input || typeof input !== 'object') return null;
  const durationRaw = finiteOrNull(input.durationMin);
  const avgHr = finiteOrNull(input.avgHr);
  const hrRest = finiteOrNull(input.hrRest);
  const hrMax = finiteOrNull(input.hrMax);
  if (durationRaw === null || avgHr === null || hrRest === null || hrMax === null) return null;
  if (!(durationRaw > 0)) return null;
  if (avgHr < TRIMP_HR_MIN || avgHr > TRIMP_HR_MAX) return null;
  if (hrRest < TRIMP_HR_MIN || hrRest > TRIMP_HR_MAX) return null;
  if (hrMax < TRIMP_HR_MIN || hrMax > TRIMP_HR_MAX) return null;
  if (!(hrMax > hrRest)) return null;

  const durationMin = clamp(durationRaw, 0, TRIMP_DURATION_MAX_MIN);
  if (!(durationMin > 0)) return null;
  const hrr = clamp((avgHr - hrRest) / (hrMax - hrRest), 0, 1);
  const female = input.sex === 'f';
  const k = female ? 0.86 : 0.64;
  const b = female ? 1.67 : 1.92;
  const trimp = durationMin * hrr * k * Math.exp(b * hrr);
  if (!Number.isFinite(trimp) || trimp < 0) return null;
  return Math.round(trimp * 10) / 10;
}

function resolveWorkoutDurationMin(workout: TrimpWorkoutInput): number | null {
  const explicit = finiteOrNull(workout.durationMin);
  if (explicit !== null && explicit > 0) return explicit;
  const startMs = parseTimeMs(workout.start);
  const endMs = parseTimeMs(workout.end);
  if (startMs === null || endMs === null || !(endMs > startMs)) return null;
  return (endMs - startMs) / 60000;
}

/**
 * TRIMP тренировки из носимого по профилю (пульс покоя/макс, пол).
 * Длительность берётся из `durationMin`, иначе из разницы `start`/`end`.
 * `maxHr` самой тренировки НЕ подменяет индивидуальный `hrMax` профиля — без него null.
 */
export function trimpFromWorkout(
  workout: TrimpWorkoutInput | null | undefined,
  profile: TrimpProfile | null | undefined,
): number | null {
  if (!workout || typeof workout !== 'object' || !profile || typeof profile !== 'object') return null;
  const durationMin = resolveWorkoutDurationMin(workout);
  if (durationMin === null || !(durationMin > 0)) return null;
  return computeTrimp({
    durationMin,
    avgHr: finiteOrNull(workout.avgHr),
    hrRest: finiteOrNull(profile.hrRest),
    hrMax: finiteOrNull(profile.hrMax),
    sex: profile.sex ?? null,
  });
}

/**
 * Дневная сводка TRIMP по записям носимого: тренировки группируются по дате записи,
 * дубли (например, daily поверх history) схлопываются по ключу сессии. Дни без единой
 * сессии с посчитанным TRIMP не входят; `skipped` считает сессии без HR-данных.
 */
export function dailyTrimpSummary(
  entries: readonly TrimpDailyEntry[] | null | undefined,
  opts?: { sex?: TrimpSex | null; hrRest?: number | null; hrMax?: number | null },
): DailyTrimpSummary[] {
  if (!Array.isArray(entries)) return [];
  interface DayBucket {
    date: string;
    rest: number | null;
    max: number | null;
    workouts: Map<string, TrimpWorkoutInput>;
  }
  const byDate = new Map<string, DayBucket>();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const date = typeof entry.date === 'string' ? entry.date.trim() : '';
    if (!isIsoDate(date)) continue;
    let bucket = byDate.get(date);
    if (!bucket) {
      bucket = { date, rest: null, max: null, workouts: new Map() };
      byDate.set(date, bucket);
    }
    if (bucket.rest === null) {
      const r = finiteOrNull(entry.restingHR);
      if (r !== null && r >= TRIMP_HR_MIN && r <= TRIMP_HR_MAX) bucket.rest = r;
    }
    if (bucket.max === null) {
      const m = finiteOrNull(entry.maxHR);
      if (m !== null && m >= TRIMP_HR_MIN && m <= TRIMP_HR_MAX) bucket.max = m;
    }
    const list = Array.isArray(entry.workouts) ? entry.workouts : [];
    for (const w of list) {
      if (!w || typeof w !== 'object') continue;
      const key = `${String(w.start ?? '')}|${String(w.end ?? '')}|${String(w.type ?? '')}|${String(
        w.durationMin ?? '',
      )}`;
      if (!bucket.workouts.has(key)) bucket.workouts.set(key, w);
    }
  }

  const overrideRest = finiteOrNull(opts?.hrRest);
  const overrideMax = finiteOrNull(opts?.hrMax);
  const out: DailyTrimpSummary[] = [];
  for (const bucket of [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const profile: TrimpProfile = {
      hrRest: overrideRest ?? bucket.rest,
      hrMax: overrideMax ?? bucket.max,
      sex: opts?.sex ?? null,
    };
    let trimpSum = 0;
    let sessions = 0;
    let skipped = 0;
    let durationMin = 0;
    for (const w of bucket.workouts.values()) {
      const trimp = trimpFromWorkout(w, profile);
      if (trimp === null) {
        skipped += 1;
        continue;
      }
      const dur = resolveWorkoutDurationMin(w);
      if (dur !== null) durationMin += clamp(dur, 0, TRIMP_DURATION_MAX_MIN);
      trimpSum += trimp;
      sessions += 1;
    }
    if (sessions === 0) continue;
    out.push({
      date: bucket.date,
      trimp: Math.round(trimpSum * 10) / 10,
      sessions,
      skipped,
      durationMin: Math.round(durationMin * 10) / 10,
    });
  }
  return out;
}

/**
 * Средний дневной TRIMP по активным дням в окне `windowDays` (7) дней строго до
 * `beforeDate` (окно как у Strain sRPE в daily-scores). Нет активных дней → null.
 */
export function averageTrimpBaseline(
  summaries: readonly DailyTrimpSummary[] | null | undefined,
  beforeDate: string,
  opts?: { windowDays?: number },
): number | null {
  if (!Array.isArray(summaries) || !isIsoDate(beforeDate)) return null;
  const rawWindow = opts?.windowDays;
  const windowDays =
    typeof rawWindow === 'number' && Number.isFinite(rawWindow) && rawWindow > 0
      ? Math.max(1, Math.floor(rawWindow))
      : TRIMP_BASELINE_WINDOW_DAYS;
  const allowed = new Set<string>();
  for (let i = 1; i <= windowDays; i += 1) {
    allowed.add(shiftIsoDate(beforeDate, -i));
  }
  let sum = 0;
  let activeDays = 0;
  const seen = new Set<string>();
  for (const s of summaries) {
    if (!s || typeof s !== 'object') continue;
    if (!allowed.has(s.date) || seen.has(s.date)) continue;
    const v = finiteOrNull(s.trimp);
    if (v === null || !(v > 0)) continue;
    seen.add(s.date);
    sum += v;
    activeDays += 1;
  }
  if (activeDays === 0 || !(sum > 0)) return null;
  return Math.round((sum / activeDays) * 10) / 10;
}

/**
 * Strain 0–100 по TRIMP относительно личной средней базы:
 * TRIMP / средняя_база × 50, кламп 0..100 (wellness-эвристика, не диагноз).
 * Нет/невалиден TRIMP или база ≤ 0 → null.
 */
export function strainScoreFromTrimp(
  dailyTrimp: number | null | undefined,
  baselineDailyTrimp: number | null | undefined,
): number | null {
  const daily = finiteOrNull(dailyTrimp);
  const baseline = finiteOrNull(baselineDailyTrimp);
  if (daily === null || baseline === null) return null;
  if (!(daily > 0) || !(baseline > 0)) return null;
  const raw = (daily / baseline) * TRIMP_STRAIN_MIDPOINT;
  if (!Number.isFinite(raw)) return null;
  return clamp(Math.round(raw), 0, 100);
}
