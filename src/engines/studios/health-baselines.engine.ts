/**
 * health-baselines.engine.ts — W3 «Сон и HRV база» студии «Здоровье» (HS-волна 2).
 *
 * Обёртки над существующими движками:
 *  - HRV: личная база — `computePersonalHrvBaseline` (усечённое среднее по
 *    валидным замерам 15–220 мс, минимум 2 дня), последний замер, отклонение %.
 *  - Сон: `computeSleepFacts` (7-дневное среднее/долг), `avgSleepEfficiency`,
 *    `cumulativeSleepDebt`, `computeSleepRegularity`.
 *
 * Любое отклонение — только от личной базы/цели, не диагноз. Нет данных →
 * `status: 'nodata'` и `null` в значениях (никаких выдуманных нулей).
 * Если дневник сна пуст — сон берётся из истории носимого (если поля есть).
 */
import {
  computePersonalHrvBaseline,
  loadWearableHistory,
  type WearableTelemetryPayload,
} from '../../core/health-telemetry-bridge';
import { isIsoDate } from '../../core/local-date';
import { readDiaryEntries, readJSONSafe } from '../diary-storage';
import {
  avgSleepEfficiency,
  computeSleepFacts,
  computeSleepRegularity,
  cumulativeSleepDebt,
  type SleepDiaryEntry,
} from '../sleep-facts.engine';
import { SLEEP_DIARY_KEY, readWearableDaily } from './health-devices.engine';

export type BaselineStatus = 'ok' | 'watch' | 'nodata';

/** Ориентир по сну, если пользователь не задал цель (не медицинская норма). */
export const SLEEP_TARGET_REFERENCE_HOURS = 8;
/** HRV ниже личной базы более чем на 15% — флаг «отклонение от базы». */
export const HRV_WATCH_DROP_PCT = 15;
/** Эвристика флага сна: среднее ниже цели/ориентира на ≥1 ч. */
export const SLEEP_WATCH_SHORTFALL_HOURS = 1;
/** Эвристика флага сна: накопленный недобор за 7 дней ≥3 ч. */
export const SLEEP_WATCH_DEBT_HOURS = 3;
export const HRV_MIN_BASELINE_SAMPLES = 2;
export const SLEEP_GOALS_KEY = 'he_sleep_goals';
export const DIARY_GOALS_KEY = 'he_diary_goals';

export interface HrvBaselineView {
  /** Личная база HRV (мс) по `computePersonalHrvBaseline`; null — замеров < 2. */
  baseline: number | null;
  /** Последний валидный утренний HRV (мс). */
  last: number | null;
  lastDate: string | null;
  /** Отклонение последнего замера от личной базы, % (1 знак). */
  deltaPct: number | null;
  /** Число валидных замеров HRV (15–220 мс) в истории. */
  n: number;
  status: BaselineStatus;
  note: string;
}

export interface SleepRegularitySummary {
  bedtimeStdMin: number;
  wakeStdMin: number;
  jetlagMin: number | null;
  samples: number;
}

export interface SleepBaselineView {
  /** Число валидных записей сна (0 < часы ≤ 24) в дневнике/источнике. */
  n: number;
  /** Средний сон за 7 дней (`computeSleepFacts.avgHours7`), ч. */
  avgHours: number | null;
  /** Средняя эффективность сна по последним ≤30 записям, %. */
  avgEfficiency: number | null;
  /** Накопленный недобор за 7 дней, ч (null — нет записей за 7 дней). */
  debt: number | null;
  debtRecordedDays: number;
  regularity: SleepRegularitySummary | null;
  /** Цель/ориентир по сну, ч. */
  targetHours: number;
  /** true — цель не задана пользователем, используется ориентир 8 ч (не норма). */
  targetIsReference: boolean;
  lastNightHours: number | null;
  lastDate: string | null;
  status: BaselineStatus;
  note: string;
}

export interface SleepTargetInfo {
  hours: number;
  source: 'sleep_goals' | 'diary_goals' | 'reference';
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function toFinite(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

function validHrv(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 15 && n <= 220 ? Math.round(n) : null;
}

function validSleepHours(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n > 0 && n <= 24 ? round1(n) : null;
}

function asIsoOrNull(v: unknown): string | null {
  return typeof v === 'string' && isIsoDate(v) ? v : null;
}

function mergeWearableHistory(
  history: WearableTelemetryPayload[] | null | undefined,
  daily: WearableTelemetryPayload | null,
): WearableTelemetryPayload[] {
  const rows: WearableTelemetryPayload[] = Array.isArray(history)
    ? history.filter((row) => isRecord(row)).map((row) => ({ ...row }))
    : [];
  if (!isRecord(daily)) return rows;
  const date = asIsoOrNull(daily.date);
  if (!date) return [...rows, { ...daily }];
  const idx = rows.findIndex((row) => row.date === date);
  if (idx >= 0) rows[idx] = { ...rows[idx], ...daily, date };
  else rows.push({ ...daily, date });
  rows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return rows;
}

/**
 * Чистая оценка личной базы HRV по массиву замеров (история носимого).
 * Валидность и база — по тем же правилам, что `computePersonalHrvBaseline`
 * (15–220 мс, минимум 2 замера, усечённое среднее при N ≥ 5).
 */
export function buildHrvBaselineView(history: WearableTelemetryPayload[] | null | undefined): HrvBaselineView {
  const rows: WearableTelemetryPayload[] = Array.isArray(history) ? history.filter((row) => isRecord(row)) : [];
  const dated: Array<{ date: string; value: number }> = [];
  const undated: Array<{ date: null; value: number }> = [];
  for (const row of rows) {
    const value = validHrv(row.morningHRV);
    if (value == null) continue;
    const date = asIsoOrNull(row.date);
    if (date) dated.push({ date, value });
    else undated.push({ date: null, value });
  }
  dated.sort((a, b) => a.date.localeCompare(b.date));
  const ordered: Array<{ date: string | null; value: number }> = [...dated, ...undated];
  const n = ordered.length;
  if (n === 0) {
    return {
      baseline: null,
      last: null,
      lastDate: null,
      deltaPct: null,
      n: 0,
      status: 'nodata',
      note: 'Нет замеров утреннего HRV в истории носимого — заполните дневник или импортируйте CSV/JSON/файл часов.',
    };
  }
  const lastReading = ordered[n - 1];
  const baseline = computePersonalHrvBaseline(rows) ?? null;
  const deltaPct = baseline != null && baseline > 0 ? round1(((lastReading.value - baseline) / baseline) * 100) : null;
  const status: BaselineStatus = deltaPct != null && deltaPct < -HRV_WATCH_DROP_PCT ? 'watch' : 'ok';
  let note: string;
  if (baseline == null) {
    note = `Замеров HRV: ${n}. Для личной базы нужно минимум ${HRV_MIN_BASELINE_SAMPLES} дня с валидными замерами (15–220 мс).`;
  } else if (deltaPct == null) {
    note = `Последний HRV: ${lastReading.value} мс · личная база: ${baseline} мс (замеров: ${n}).`;
  } else {
    const sign = deltaPct > 0 ? '+' : '';
    const tail =
      status === 'watch'
        ? ` Снижение более чем на ${HRV_WATCH_DROP_PCT}% от личной базы — ориентир, не диагноз.`
        : ' Отклонение от личной базы — не диагноз.';
    note = `Последний HRV: ${lastReading.value} мс · личная база: ${baseline} мс (замеров: ${n}) · ${sign}${deltaPct}%.${tail}`;
  }
  return {
    baseline,
    last: lastReading.value,
    lastDate: lastReading.date,
    deltaPct,
    n,
    status,
    note,
  };
}

/** Цель сна из существующих настроек (`he_sleep_goals` → `he_diary_goals`), иначе ориентир 8 ч. */
export function readSleepTargetHours(): SleepTargetInfo {
  const valid = (v: unknown): number | null => {
    const n = toFinite(v);
    return n != null && n >= 3 && n <= 14 ? round1(n) : null;
  };
  const sleepGoals = readJSONSafe<Record<string, unknown> | null>(SLEEP_GOALS_KEY, null);
  if (isRecord(sleepGoals)) {
    const hours = valid(sleepGoals.targetHours);
    if (hours != null) return { hours, source: 'sleep_goals' };
  }
  const diaryGoals = readJSONSafe<Record<string, unknown> | null>(DIARY_GOALS_KEY, null);
  if (isRecord(diaryGoals)) {
    const hours = valid(diaryGoals.sleepHours);
    if (hours != null) return { hours, source: 'diary_goals' };
  }
  return { hours: SLEEP_TARGET_REFERENCE_HOURS, source: 'reference' };
}

/**
 * Чистая оценка сна: средний сон/эффективность/долг/регулярность.
 * `targetHours` не задан (или невалиден) → ориентир 8 ч, `targetIsReference: true`.
 */
export function buildSleepBaselineView(
  entries: SleepDiaryEntry[] | null | undefined,
  targetHours?: number,
): SleepBaselineView {
  const explicitTarget = toFinite(targetHours);
  let target = SLEEP_TARGET_REFERENCE_HOURS;
  let targetIsReference = true;
  if (explicitTarget != null && explicitTarget > 0) {
    target = round1(Math.min(24, Math.max(0.5, explicitTarget)));
    targetIsReference = false;
  }
  const rows = (Array.isArray(entries) ? entries : []).filter(
    (e): e is SleepDiaryEntry => isRecord(e) && typeof e.date === 'string' && isIsoDate(e.date),
  );
  const measured = rows.filter((e) => validSleepHours(e.hours) != null);
  const n = measured.length;
  if (n === 0) {
    return {
      n: 0,
      avgHours: null,
      avgEfficiency: null,
      debt: null,
      debtRecordedDays: 0,
      regularity: null,
      targetHours: target,
      targetIsReference,
      lastNightHours: null,
      lastDate: null,
      status: 'nodata',
      note: 'Нет записей сна в дневнике (he_sleep_diary) и данных сна с носимого устройства — заполните дневник сна или импортируйте сон.',
    };
  }

  const facts = computeSleepFacts(rows, target);
  const avgEfficiency = avgSleepEfficiency(rows, 30);
  const debtCalc = cumulativeSleepDebt(rows, target, 7);
  const debt = debtCalc.recordedDays > 0 ? debtCalc.debt : null;
  const reg = computeSleepRegularity(rows, 14);
  const regularity: SleepRegularitySummary | null = reg
    ? {
        bedtimeStdMin: reg.bedtimeStdMin,
        wakeStdMin: reg.wakeStdMin,
        jetlagMin: reg.jetlagMin,
        samples: reg.samples,
      }
    : null;

  const shortfall = facts.avgHours7 != null ? target - facts.avgHours7 : null;
  const watch =
    (shortfall != null && shortfall >= SLEEP_WATCH_SHORTFALL_HOURS) || (debt != null && debt >= SLEEP_WATCH_DEBT_HOURS);
  const status: BaselineStatus = watch ? 'watch' : 'ok';

  const targetLabel = targetIsReference ? 'ориентир' : 'цель';
  const parts: string[] = [];
  if (facts.avgHours7 != null) {
    parts.push(`Средний сон за 7 дней: ${facts.avgHours7} ч (${targetLabel} ${target} ч)`);
  } else {
    parts.push(`За последние 7 дней записей сна нет — есть более ранние записи (${n})`);
  }
  if (debt != null && debt > 0) parts.push(`недобор за 7 дней: ${debt} ч`);
  if (targetIsReference) parts.push('8 ч — ориентир, а не медицинская норма');
  if (status === 'watch') parts.push('отклонение от личной цели/ориентира, не диагноз');
  const note = `${parts.join(' · ')}.`;

  return {
    n,
    avgHours: facts.avgHours7,
    avgEfficiency,
    debt,
    debtRecordedDays: debtCalc.recordedDays,
    regularity,
    targetHours: target,
    targetIsReference,
    lastNightHours: facts.lastNightHours,
    lastDate: facts.lastNightDate,
    status,
    note,
  };
}

/** HRV-база по реальному хранилищу: история носимого + текущий срез `he_wearable_daily`. */
export function readHrvBaselineView(): HrvBaselineView {
  let history: WearableTelemetryPayload[] = [];
  try {
    history = loadWearableHistory();
  } catch {
    history = [];
  }
  return buildHrvBaselineView(mergeWearableHistory(history, readWearableDaily()));
}

/** Записи сна из носимого (история + дневной срез) — фолбэк, если дневник сна пуст. */
function readWearableSleepEntries(): SleepDiaryEntry[] {
  let history: WearableTelemetryPayload[] = [];
  try {
    history = loadWearableHistory();
  } catch {
    history = [];
  }
  const merged = mergeWearableHistory(history, readWearableDaily());
  const out: SleepDiaryEntry[] = [];
  for (const row of merged) {
    const date = asIsoOrNull(row.date);
    const hours = validSleepHours(row.sleepHours);
    if (!date || hours == null) continue;
    out.push({ date, hours });
  }
  return out;
}

/** Сон-база по реальному хранилищу: дневник сна, если пуст — сон из носимого. */
export function readSleepBaselineView(): SleepBaselineView {
  let entries: SleepDiaryEntry[] = [];
  try {
    entries = readDiaryEntries<SleepDiaryEntry>(SLEEP_DIARY_KEY);
  } catch {
    entries = [];
  }
  const hasDiarySleep =
    Array.isArray(entries) && entries.some((e) => isRecord(e) && isIsoDate(e.date) && validSleepHours(e.hours) != null);
  const sourceEntries = hasDiarySleep ? entries : readWearableSleepEntries();
  const target = readSleepTargetHours();
  return buildSleepBaselineView(sourceEntries, target.source === 'reference' ? undefined : target.hours);
}
