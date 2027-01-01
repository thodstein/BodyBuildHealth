/**
 * daily-scores.engine.ts — дневные кольца «Daily scores»: Восстановление / Нагрузка / Сон.
 *
 * Чистый движок (без React; `loadDailyScores` — guarded-чтение localStorage):
 *  • Recovery — существующий readiness v2 (`computeReadinessV2`, НЕ меняется) по доступным
 *    сигналам: HRV (личная база медиана + 1.4826·MAD из recovery-baseline, нужно ≥7 прошлых
 *    замеров), пульс покоя (та же база), сон за ночь (`sleepDurationScore`, цель 8 ч) и
 *    sleep balance (`computeSleepBalance`, 14 дней, затухание 0.906). Нет ни одного сигнала —
 *    `recovery: null` и `missing: ['recovery']`.
 *  • Strain — нагрузка дня в AU = Σ(sRPE × durationMin) из `he_srpe_sessions`
 *    (канон training-load.engine: Foster/Impellizzeri). Нормировка 0–100 — wellness-эвристика:
 *      – если за прошлые 7 дней есть ≥3 активных дня: относительно средней нагрузки активного
 *        дня (ratio 1.0 → 50, ratio 2.0 → 100);
 *      – иначе фиксированная шкала: 1000 AU → 100 (≈ два тяжёлых сеанса 8 RPE × 60 мин = 960 AU).
 *    Это эвристика шкалы для самонаблюдения, НЕ медицинская норма. Нет нагрузки за дату —
 *    `strain: null` и `missing: ['strain']`.
 *    Фолбэк при отсутствии sRPE за дату (и без явного `strainLoadAU`): тренировки носимого
 *    (`wearableHistory[].workouts` → `dailyTrimpSummary`) → Strain по Banister TRIMP
 *    относительно личной средней за прошлые 7 дней (`strainScoreFromTrimp`: TRIMP / база × 50,
 *    0–100; wellness-эвристика из `trimp.engine.ts`). sRPE-логика не меняется.
 *  • Sleep — длительность прошлой ночи: `sleepDurationScore` (существующая формула:
 *    100 − 20·|ч − цель|) + поправка качества ±5 за балл от 3 (как в `computeEnergy`).
 *    Источник: `he_sleep_diary`, фолбэк — `sleepHours` из `he_wearable_history_v1`.
 *    Нет часов сна — `sleep: null` и `missing: ['sleep']`.
 *
 * Все числа — wellness-эвристика для самонаблюдения, не диагноз и не медицинская рекомендация.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { loadWearableHistory } from '../../core/health-telemetry-bridge';
import { readDiaryEntries } from '../diary-storage';
import { computeReadinessV2 } from '../readiness.engine';
import { loadHrvReadings } from '../pro/hrv-baseline.engine';
import { loadSRPESessions } from '../pro/srpe-store';
import { sessionLoad } from '../pro/training-load.engine';
import {
  SLEEP_BALANCE_DEFAULT_TARGET_HOURS,
  WELLNESS_DISCLAIMER_RU,
  computeMetricBaseline,
  computeSleepBalance,
  metricScoreFromZ,
  metricZ,
  sleepDurationScore,
  type SleepNight,
} from './recovery-baseline.engine';
import {
  TRIMP_BASELINE_WINDOW_DAYS,
  averageTrimpBaseline,
  dailyTrimpSummary,
  strainScoreFromTrimp,
  type TrimpWorkoutInput,
} from './trimp.engine';

export type DailyScoreKey = 'recovery' | 'strain' | 'sleep';

export interface RingScore {
  /** 0–100, целое (округлено). */
  score: number;
  /** Доля заполнения кольца 0–1 (score / 100). */
  frac: number;
  /** Короткая подпись состояния (wellness-эвристика). */
  label: string;
}

export interface DailyHrvPoint {
  date?: string | null;
  rmssd?: number | null;
}

export interface DailyWearablePoint {
  date?: string | null;
  restingHR?: number | null;
  morningHRV?: number | null;
  sleepHours?: number | null;
  /** Максимальный пульс за день (для TRIMP-фолбэка Strain). */
  maxHR?: number | null;
  /** Тренировки носимого (Health Connect / Apple Health; для TRIMP-фолбэка Strain). */
  workouts?: readonly TrimpWorkoutInput[] | null;
}

export interface DailySleepEntry {
  date?: string | null;
  hours?: number | null;
  quality?: number | null;
}

export interface DailySrpeEntry {
  date?: string | null;
  sRPE?: number | null;
  durationMin?: number | null;
}

export interface DailyScoresInput {
  /** Календарная дата ISO (YYYY-MM-DD); невалидная/пустая → локальное «сегодня». */
  date?: string;
  hrvSeries?: readonly DailyHrvPoint[] | null;
  wearableHistory?: readonly DailyWearablePoint[] | null;
  sleepEntries?: readonly DailySleepEntry[] | null;
  srpeSessions?: readonly DailySrpeEntry[] | null;
  /** Цель сна, ч (по умолчанию 8 — как в recovery-baseline). */
  sleepTargetHours?: number | null;
  /** Явные часы сна за ночь (приоритетнее дневника). */
  sleepHours?: number | null;
  /** Явное качество сна 1..5 (приоритетнее дневника). */
  sleepQuality?: number | null;
  /** Явный сегодняшний HRV RMSSD, мс (приоритетнее he_hrv_log). */
  hrvToday?: number | null;
  /** Явный сегодняшний пульс покоя (приоритетнее носимого). */
  rhrToday?: number | null;
  /** Явная нагрузка дня в AU (приоритетнее he_srpe_sessions). */
  strainLoadAU?: number | null;
}

export interface DailyScores {
  date: string;
  recovery: RingScore | null;
  strain: RingScore | null;
  sleep: RingScore | null;
  missing: DailyScoreKey[];
  note: string;
}

export const DAILY_SCORES_DISCLAIMER = WELLNESS_DISCLAIMER_RU;
export const SLEEP_DIARY_STORAGE_KEY = 'he_sleep_diary';
export const SLEEP_TARGET_HOURS_DEFAULT = SLEEP_BALANCE_DEFAULT_TARGET_HOURS;

/** Эвристический ориентир фиксированной шкалы нагрузки: 1000 AU → 100. */
export const STRAIN_REFERENCE_AU = 1000;
/** Окно личной базы нагрузки (дней до даты). */
export const STRAIN_BASELINE_DAYS = 7;
/** Минимум активных дней в окне, чтобы считать относительно личной базы. */
export const STRAIN_BASELINE_MIN_ACTIVE_DAYS = 3;
/** Середина шкалы: нагрузка = средней активного дня → 50. */
export const STRAIN_RATIO_MIDPOINT = 50;

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const finiteOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function ring(scoreRaw: number, labelOf: (score: number) => string): RingScore {
  const score = clamp(Math.round(scoreRaw), 0, 100);
  return { score, frac: score / 100, label: labelOf(score) };
}

function recoveryLabel(score: number): string {
  if (score >= 80) return 'высокое';
  if (score >= 60) return 'хорошее';
  if (score >= 40) return 'среднее';
  if (score >= 20) return 'низкое';
  return 'очень низкое';
}

function strainLabel(score: number): string {
  if (score >= 80) return 'высокая';
  if (score >= 60) return 'заметная';
  if (score >= 40) return 'умеренная';
  if (score >= 20) return 'лёгкая';
  return 'минимальная';
}

function sleepLabel(score: number): string {
  if (score >= 80) return 'хороший';
  if (score >= 60) return 'достаточный';
  if (score >= 40) return 'недостаточный';
  return 'малый';
}

interface DatedValue {
  date: string;
  value: number;
}

/** Серия HRV: he_hrv_log (rmssd) + фолбэк morningHRV из носимого для дат без лога. */
function normalizeHrvSeries(input: DailyScoresInput): DatedValue[] {
  const byDate = new Map<string, number>();
  const hrvSeries = Array.isArray(input.hrvSeries) ? input.hrvSeries : [];
  for (const p of hrvSeries) {
    if (!p || typeof p !== 'object') continue;
    const date = typeof p.date === 'string' ? p.date : '';
    const value = finiteOrNull(p.rmssd);
    if (!isIsoDate(date) || value === null || value <= 0) continue;
    byDate.set(date, value);
  }
  const wearable = Array.isArray(input.wearableHistory) ? input.wearableHistory : [];
  for (const p of wearable) {
    if (!p || typeof p !== 'object') continue;
    const date = typeof p.date === 'string' ? p.date : '';
    const value = finiteOrNull(p.morningHRV);
    if (!isIsoDate(date) || value === null || value < 10 || value > 240) continue;
    if (!byDate.has(date)) byDate.set(date, value);
  }
  return Array.from(byDate.entries())
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Серия пульса покоя из истории носимого (restingHR 20–250 уд/мин). */
function normalizeRhrSeries(input: DailyScoresInput): DatedValue[] {
  const byDate = new Map<string, number>();
  const wearable = Array.isArray(input.wearableHistory) ? input.wearableHistory : [];
  for (const p of wearable) {
    if (!p || typeof p !== 'object') continue;
    const date = typeof p.date === 'string' ? p.date : '';
    const value = finiteOrNull(p.restingHR);
    if (!isIsoDate(date) || value === null || value <= 20 || value >= 250) continue;
    byDate.set(date, value);
  }
  return Array.from(byDate.entries())
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

interface SleepValue {
  hours: number;
  quality: number | null;
}

/** Ночи сна: дневник he_sleep_diary (часы + качество) + фолбэк sleepHours из носимого. */
function normalizeSleepNights(input: DailyScoresInput): Map<string, SleepValue> {
  const byDate = new Map<string, SleepValue>();
  const entries = Array.isArray(input.sleepEntries) ? input.sleepEntries : [];
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const date = typeof e.date === 'string' ? e.date : '';
    const hours = finiteOrNull(e.hours);
    if (!isIsoDate(date) || hours === null || hours <= 0 || hours > 24) continue;
    const q = finiteOrNull(e.quality);
    byDate.set(date, { hours, quality: q !== null && q >= 1 && q <= 5 ? q : null });
  }
  const wearable = Array.isArray(input.wearableHistory) ? input.wearableHistory : [];
  for (const p of wearable) {
    if (!p || typeof p !== 'object') continue;
    const date = typeof p.date === 'string' ? p.date : '';
    const hours = finiteOrNull(p.sleepHours);
    if (!isIsoDate(date) || hours === null || hours <= 0 || hours > 24) continue;
    if (!byDate.has(date)) byDate.set(date, { hours, quality: null });
  }
  return byDate;
}

/** Ночь сна для даты: явные часы → дневник за дату → дневник за вчера (ночь накануне). */
function resolveSleepNight(input: DailyScoresInput, date: string, nights: Map<string, SleepValue>): SleepValue | null {
  const explicitHours = finiteOrNull(input.sleepHours);
  if (explicitHours !== null && explicitHours > 0 && explicitHours <= 24) {
    const q = finiteOrNull(input.sleepQuality);
    return { hours: explicitHours, quality: q !== null && q >= 1 && q <= 5 ? q : null };
  }
  const found = nights.get(date) ?? nights.get(shiftIsoDate(date, -1));
  return found ? { hours: found.hours, quality: found.quality } : null;
}

/**
 * Score одного сигнала восстановления против личной базы (recovery-baseline):
 * явное значение (если валидно) или последний замер ≤ даты; история — строго раньше дня замера.
 * Меньше 7 прошлых значений → база не готова → null.
 */
function resolveMetricScore(
  metric: 'hrv' | 'rhr',
  explicitRaw: number | null,
  date: string,
  points: readonly DatedValue[],
  isValidExplicit: (v: number) => boolean,
): number | null {
  let value: number | null = null;
  let history: number[] = [];
  if (explicitRaw !== null && isValidExplicit(explicitRaw)) {
    value = explicitRaw;
    history = points.filter((p) => p.date < date).map((p) => p.value);
  } else {
    let picked: DatedValue | null = null;
    for (const p of points) {
      if (p.date <= date) picked = p;
    }
    if (!picked) return null;
    value = picked.value;
    history = points.filter((p) => p.date < picked.date).map((p) => p.value);
  }
  const baseline = computeMetricBaseline(metric, history);
  const z = metricZ(metric, value, baseline);
  return metricScoreFromZ(metric, z);
}

/** Дневная нагрузка в AU (sRPE × минуты) по датам из he_srpe_sessions. */
function normalizeDailyLoads(input: DailyScoresInput): Map<string, number> {
  const map = new Map<string, number>();
  const sessions = Array.isArray(input.srpeSessions) ? input.srpeSessions : [];
  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const date = typeof s.date === 'string' ? s.date : '';
    const rpe = finiteOrNull(s.sRPE);
    const durationMin = finiteOrNull(s.durationMin);
    if (!isIsoDate(date) || rpe === null || rpe <= 0 || rpe > 10) continue;
    if (durationMin === null || durationMin <= 0 || durationMin > 1440) continue;
    map.set(date, (map.get(date) ?? 0) + sessionLoad(rpe, durationMin));
  }
  return map;
}

/**
 * Фолбэк Strain по тренировкам носимого, когда sRPE-источника за дату нет:
 * Banister TRIMP дня относительно личной средней TRIMP за прошлые 7 дней
 * (TRIMP / база × 50, 0–100; wellness-эвристика, не диагноз). Без базы → null.
 */
function resolveTrimpStrain(input: DailyScoresInput, date: string): RingScore | null {
  const wearable = Array.isArray(input.wearableHistory) ? input.wearableHistory : [];
  if (wearable.length === 0) return null;
  const summaries = dailyTrimpSummary(wearable);
  if (summaries.length === 0) return null;
  const today = summaries.find((s) => s.date === date);
  if (!today || !(today.trimp > 0)) return null;
  const baseline = averageTrimpBaseline(summaries, date, { windowDays: TRIMP_BASELINE_WINDOW_DAYS });
  if (baseline === null) return null;
  const score = strainScoreFromTrimp(today.trimp, baseline);
  if (score === null) return null;
  return ring(score, strainLabel);
}

/** Strain 0–100: относительно 7-дневной базы активных дней или фиксированной шкалы AU. */
function resolveStrain(input: DailyScoresInput, date: string, loads: Map<string, number>): RingScore | null {
  const explicit = finiteOrNull(input.strainLoadAU);
  if (explicit === null && !((loads.get(date) ?? 0) > 0)) {
    // sRPE за дату отсутствует — пробуем тренировки носимого (TRIMP), не ломая sRPE-ветку.
    return resolveTrimpStrain(input, date);
  }
  const dayLoad = explicit !== null ? (explicit > 0 ? explicit : 0) : (loads.get(date) ?? 0);
  if (!(dayLoad > 0)) return null;
  let priorSum = 0;
  let activeDays = 0;
  for (let i = 1; i <= STRAIN_BASELINE_DAYS; i += 1) {
    const load = loads.get(shiftIsoDate(date, -i)) ?? 0;
    priorSum += load;
    if (load > 0) activeDays += 1;
  }
  let raw: number;
  if (activeDays >= STRAIN_BASELINE_MIN_ACTIVE_DAYS && priorSum > 0) {
    const activeAverage = priorSum / activeDays;
    raw = (dayLoad / activeAverage) * STRAIN_RATIO_MIDPOINT;
  } else {
    raw = (dayLoad / STRAIN_REFERENCE_AU) * 100;
  }
  return ring(raw, strainLabel);
}

/**
 * Дневные скоры: восстановление / нагрузка / сон. Чистая функция — все источники
 * приходят во входе; нет данных → соответствующее кольцо null и ключ в `missing`.
 */
export function computeDailyScores(input: DailyScoresInput | null | undefined = {}): DailyScores {
  const src: DailyScoresInput = input && typeof input === 'object' ? input : {};
  const date = typeof src.date === 'string' && isIsoDate(src.date) ? src.date : localIsoDate();
  const rawTarget = finiteOrNull(src.sleepTargetHours);
  const targetHours = rawTarget !== null && rawTarget > 0 && rawTarget <= 14 ? rawTarget : SLEEP_TARGET_HOURS_DEFAULT;

  const nights = normalizeSleepNights(src);
  const sleepNight = resolveSleepNight(src, date, nights);
  const baseSleepScore = sleepNight ? sleepDurationScore(sleepNight.hours, targetHours) : null;
  const sleep =
    baseSleepScore !== null && sleepNight
      ? ring(
          sleepNight.quality !== null ? clamp(baseSleepScore + (sleepNight.quality - 3) * 5, 0, 100) : baseSleepScore,
          sleepLabel,
        )
      : null;

  const hrvScore = resolveMetricScore('hrv', finiteOrNull(src.hrvToday), date, normalizeHrvSeries(src), (v) => v > 0);
  const rhrScore = resolveMetricScore(
    'rhr',
    finiteOrNull(src.rhrToday),
    date,
    normalizeRhrSeries(src),
    (v) => v > 20 && v < 250,
  );

  const sleepNights: SleepNight[] = Array.from(nights.entries())
    .map(([nightDate, value]) => ({ date: nightDate, hours: value.hours }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const balance = computeSleepBalance(sleepNights, { targetHours, referenceDate: date });

  const readiness = computeReadinessV2({
    hrv: hrvScore,
    rhr: rhrScore,
    sleep: baseSleepScore,
    sleepBalance: balance.hasData ? balance.score : null,
  });
  const recovery = readiness.score !== null ? ring(readiness.score, recoveryLabel) : null;

  const strain = resolveStrain(src, date, normalizeDailyLoads(src));

  const missing: DailyScoreKey[] = [];
  if (!recovery) missing.push('recovery');
  if (!strain) missing.push('strain');
  if (!sleep) missing.push('sleep');

  return {
    date,
    recovery,
    strain,
    sleep,
    missing,
    note: DAILY_SCORES_DISCLAIMER,
  };
}

/**
 * Прочитать источники из localStorage (только чтение, без новых обязательных ключей) и
 * посчитать скоры на дату. Все чтения guarded: битый JSON/недоступное хранилище → пустые данные.
 */
export function loadDailyScores(date?: string, today?: string): DailyScores {
  const fallbackToday = typeof today === 'string' && isIsoDate(today) ? today : localIsoDate();
  const refDate = typeof date === 'string' && isIsoDate(date) ? date : fallbackToday;

  let hrvSeries: DailyHrvPoint[] = [];
  try {
    hrvSeries = loadHrvReadings();
  } catch {
    hrvSeries = [];
  }
  let wearableHistory: DailyWearablePoint[] = [];
  try {
    wearableHistory = loadWearableHistory();
  } catch {
    wearableHistory = [];
  }
  let sleepEntries: DailySleepEntry[] = [];
  try {
    sleepEntries = readDiaryEntries<DailySleepEntry>(SLEEP_DIARY_STORAGE_KEY);
  } catch {
    sleepEntries = [];
  }
  let srpeSessions: DailySrpeEntry[] = [];
  try {
    srpeSessions = loadSRPESessions();
  } catch {
    srpeSessions = [];
  }

  return computeDailyScores({ date: refDate, hrvSeries, wearableHistory, sleepEntries, srpeSessions });
}

/** Дата для шаринга: DD.MM.YYYY (невалидная строка возвращается как есть). */
export function formatDailyScoresDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso ?? '');
}

/** Короткий текст для шаринга итогов дня: дата, 3 строки (значение или «нет данных»), дисклеймер. */
export function buildDailyScoresShareText(scores: DailyScores): string {
  const line = (label: string, value: RingScore | null): string =>
    value ? `${label}: ${value.score}/100 (${value.label})` : `${label}: нет данных`;
  const note = scores.note && scores.note.trim() ? scores.note.trim() : DAILY_SCORES_DISCLAIMER;
  return [
    `Daily scores · ${formatDailyScoresDate(scores.date)}`,
    line('Восстановление', scores.recovery),
    line('Нагрузка', scores.strain),
    line('Сон', scores.sleep),
    '',
    note,
  ].join('\n');
}
