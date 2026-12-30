/**
 * tonnage-analytics.engine.ts — L-V6 «Тоннаж-аналитика v2»: аналитика дневника
 * тренировок за всё время.
 *
 * Источник — живой дневник `he_workout_log_v2` (WorkoutSession[]):
 * `{ date, exercises: [{ exerciseName? | name? | exerciseId?, sets: [{ weightKg? | weight?, reps, rir?, rpe?, rirMissing? }] }] }`.
 *
 * Считается по дневнику, без выдуманных норм:
 * - тоннаж = вес × повторы по каждому валидному подходу; КПШ = фактическое число
 *   подъёмов (сумма повторов), подходы = число валидных подходов;
 * - e1RM подхода — `estimateSetE1rm` (strength-history: консенсус формул + RIR/RPE);
 *   интенсивность = вес / e1RM × 100; без e1RM (вес 0/нет) подход входит в тоннаж
 *   и КПШ, но не в INOL, УОИ и зоны Прилепина (честный `unknownSets`);
 * - INOL — `inolForReps(reps, intensityPct)` (Hristov), недельный вердикт —
 *   `inolScopeVerdict(inol, 'week')` (оптимум недели INOL_OPT_WEEK_ALL = 7.2);
 *   у недели без подходов с e1RM (`classifiedSets === 0`) `inol = 0`,
 *   а `inolVerdict = null` — INOL не считался, это не «недобор»;
 * - зоны Прилепина — `prilepinZoneFor(intensityPct)` (PRILEPIN_TABLE);
 * - УОИ за всё время — средневзвешенная по КПШ относительная интенсивность
 *   подходов с e1RM;
 * - недели — календарные с понедельника (локальные даты, `core/local-date`),
 *   окно из `weeks` недель (по умолчанию 12) заканчивается неделей `today`;
 *   пустые недели остаются в окне нулями (честный тренд); месяцы — последние
 *   `months` календарных месяцев (по умолчанию 6), тоже с нулями;
 * - битые записи (нет валидной даты, exercises не массив, отрицательный вес/повторы,
 *   NaN/Infinity) пропускаются; отсутствующий вес трактуется как 0 (своё тело) —
 *   подход остаётся в КПШ, но без e1RM уходит в `unknownSets`;
 * - пустой/битый ввод → `hasData:false`, нули/null, пустые массивы; без NaN/Infinity.
 *
 * @module tonnage-analytics-engine
 */

import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';
import { estimateSetE1rm } from './strength-history.engine';
import {
  PRILEPIN_TABLE,
  inolForReps,
  inolScopeVerdict,
  prilepinZoneFor,
  type InolVerdictKind,
  type PrilepinZone,
} from '../tonnage-prilepin.engine';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface TonnageAnalyticsOptions {
  /** Якорь «сегодня» (YYYY-MM-DD); невалидная/отсутствует → локальная сегодняшняя дата. */
  today?: string;
  /** Окно недель (1..104), по умолчанию 12. */
  weeks?: number;
  /** Окно месяцев (1..60), по умолчанию 6. */
  months?: number;
  /** Топ упражнений в распределении (1..50), по умолчанию 10. */
  topN?: number;
}

export interface TonnageWeekPoint {
  /** Понедельник недели, YYYY-MM-DD (локальный календарь). */
  weekStart: string;
  tonnageKg: number;
  reps: number;
  sets: number;
  /** Подходы недели с e1RM, вошедшие в INOL (0 — INOL недели не считался). */
  classifiedSets: number;
  /** Сумма INOL подходов недели с e1RM (Hristov). */
  inol: number;
  /** Вердикт INOL недели; null — нет подходов с e1RM (INOL не считался). */
  inolVerdict: InolVerdictKind | null;
}

export interface TonnageMonthPoint {
  /** Календарный месяц YYYY-MM. */
  month: string;
  tonnageKg: number;
  reps: number;
  sets: number;
}

export interface TonnageExerciseSlice {
  name: string;
  tonnageKg: number;
  reps: number;
  sets: number;
  /** Доля в общем тоннаже за всё время, % (0..100, 1 знак). */
  sharePct: number;
  /** Лучший e1RM подходов упражнения, кг; null — не оценивался. */
  e1rmKg: number | null;
}

export interface TonnagePrilepinZoneSlice {
  id: PrilepinZone['id'];
  label: string;
  reps: number;
  sets: number;
  /** Доля подходов зоны от всех валидных подходов дневника, % (1 знак). */
  sharePct: number;
}

export interface TonnageAnalyticsResult {
  hasData: boolean;
  sessions: number;
  totalTonnageKg: number;
  totalSets: number;
  /** КПШ — фактическое число подъёмов (сумма повторов). */
  totalReps: number;
  firstDate: string | null;
  lastDate: string | null;
  avgWeightKg: number | null;
  weekly: TonnageWeekPoint[];
  monthly: TonnageMonthPoint[];
  byExercise: TonnageExerciseSlice[];
  otherTonnageKg: number;
  otherCount: number;
  prilepin: { zones: TonnagePrilepinZoneSlice[]; unknownSets: number };
  overall: { avgIntensityPct: number | null; inolAllSets: number | null };
}

// ═══════════════════════════════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════════════════════════════

export const TONNAGE_ANALYTICS_STORAGE_KEY = 'he_workout_log_v2';
const DEFAULT_WEEKS = 12;
const DEFAULT_MONTHS = 6;
const DEFAULT_TOP_N = 10;
const MAX_WEEKS = 104;
const MAX_MONTHS = 60;
const MAX_TOP_N = 50;

// ═══════════════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════════════

function round1(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
}

function round2(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Число из дневника (number или numeric string); всё нечисловое/нефинитное → null. */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstNonEmptyText(...values: unknown[]): string {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return '';
}

function clampIntOption(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

function resolveToday(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (isIsoDate(trimmed)) return trimmed;
  }
  return localIsoDate();
}

// ═══════════════════════════════════════════════════════════════════════════
// Санитизация входа
// ═══════════════════════════════════════════════════════════════════════════

interface CleanSet {
  weightKg: number;
  reps: number;
  rir?: number;
  rpe?: number;
}

interface CleanExercise {
  name: string;
  key: string;
  sets: CleanSet[];
}

interface CleanWorkout {
  date: string;
  exercises: CleanExercise[];
}

function parseSet(raw: unknown): CleanSet | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const repsRaw = toFiniteNumber(rec.reps);
  if (repsRaw === null) return null;
  const reps = Math.round(repsRaw);
  if (reps <= 0) return null;
  const rawWeight = rec.weightKg !== undefined && rec.weightKg !== null ? rec.weightKg : rec.weight;
  let weightKg = 0;
  // Отсутствие веса — 0 кг (своё тело), без e1RM; битый/отрицательный вес — пропуск записи.
  if (rawWeight !== undefined && rawWeight !== null && rawWeight !== '') {
    const weightNum = toFiniteNumber(rawWeight);
    if (weightNum === null || weightNum < 0) return null;
    weightKg = weightNum;
  }
  const set: CleanSet = { weightKg, reps };
  if (rec.rirMissing !== true) {
    const rir = toFiniteNumber(rec.rir);
    if (rir !== null && rir >= 0 && rir <= 10) set.rir = rir;
  }
  const rpe = toFiniteNumber(rec.rpe);
  if (rpe !== null && rpe >= 1 && rpe <= 10) set.rpe = rpe;
  return set;
}

function parseWorkout(raw: unknown): CleanWorkout | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const dateRaw = typeof rec.date === 'string' ? rec.date.trim() : '';
  const date = dateRaw.slice(0, 10);
  if (!isIsoDate(date)) return null;
  if (!Array.isArray(rec.exercises)) return null;
  const exercises: CleanExercise[] = [];
  for (const rawEx of rec.exercises) {
    const exRec = asRecord(rawEx);
    if (!exRec) continue;
    const name = firstNonEmptyText(exRec.exerciseName, exRec.name, exRec.exerciseId);
    if (!name) continue;
    if (!Array.isArray(exRec.sets)) continue;
    const sets: CleanSet[] = [];
    for (const rawSet of exRec.sets) {
      const set = parseSet(rawSet);
      if (set) sets.push(set);
    }
    if (sets.length === 0) continue;
    exercises.push({ name, key: name.toLowerCase(), sets });
  }
  if (exercises.length === 0) return null;
  return { date, exercises };
}

// ═══════════════════════════════════════════════════════════════════════════
// Внутренние аккумуляторы
// ═══════════════════════════════════════════════════════════════════════════

interface WeeklyAcc {
  weekStart: string;
  tonnageKg: number;
  reps: number;
  sets: number;
  classifiedSets: number;
  inol: number;
}

interface MonthlyAcc {
  month: string;
  tonnageKg: number;
  reps: number;
  sets: number;
}

interface ExerciseAcc {
  name: string;
  tonnageKg: number;
  reps: number;
  sets: number;
  e1rmKg: number | null;
}

function emptyResult(): TonnageAnalyticsResult {
  return {
    hasData: false,
    sessions: 0,
    totalTonnageKg: 0,
    totalSets: 0,
    totalReps: 0,
    firstDate: null,
    lastDate: null,
    avgWeightKg: null,
    weekly: [],
    monthly: [],
    byExercise: [],
    otherTonnageKg: 0,
    otherCount: 0,
    prilepin: { zones: [], unknownSets: 0 },
    overall: { avgIntensityPct: null, inolAllSets: null },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Public API
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Строит тоннаж-аналитику за всё время по массиву сессий дневника (сырой JSON
 * `he_workout_log_v2` или типизированный массив). Чистая функция: вход не мутируется,
 * битые записи пропускаются, результат детерминирован.
 */
export function buildTonnageAnalytics(input: unknown, opts: TonnageAnalyticsOptions = {}): TonnageAnalyticsResult {
  const weeks = clampIntOption(opts.weeks, DEFAULT_WEEKS, 1, MAX_WEEKS);
  const months = clampIntOption(opts.months, DEFAULT_MONTHS, 1, MAX_MONTHS);
  const topN = clampIntOption(opts.topN, DEFAULT_TOP_N, 1, MAX_TOP_N);
  const today = resolveToday(opts.today);
  const weekAnchor = mondayOfIso(today) ?? today;

  const workouts: CleanWorkout[] = [];
  if (Array.isArray(input)) {
    for (const raw of input) {
      const parsed = parseWorkout(raw);
      if (parsed) workouts.push(parsed);
    }
  }
  if (workouts.length === 0) return emptyResult();
  workouts.sort((a, b) => compareText(a.date, b.date));

  // Окно недель: от самой старой к текущей (последний элемент — неделя today).
  const weekRows: WeeklyAcc[] = [];
  const weekByStart = new Map<string, WeeklyAcc>();
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = shiftIsoDate(weekAnchor, -7 * i);
    const row: WeeklyAcc = { weekStart, tonnageKg: 0, reps: 0, sets: 0, classifiedSets: 0, inol: 0 };
    weekRows.push(row);
    weekByStart.set(weekStart, row);
  }

  // Окно месяцев: последние `months` календарных месяцев, включая месяц today.
  const [todayYearStr, todayMonthStr] = today.split('-');
  const currentMonthIndex = Number(todayYearStr) * 12 + (Number(todayMonthStr) - 1);
  const monthRows: MonthlyAcc[] = [];
  const monthByKey = new Map<string, MonthlyAcc>();
  for (let i = months - 1; i >= 0; i--) {
    const idx = currentMonthIndex - i;
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const row: MonthlyAcc = { month: key, tonnageKg: 0, reps: 0, sets: 0 };
    monthRows.push(row);
    monthByKey.set(key, row);
  }

  const byExerciseMap = new Map<string, ExerciseAcc>();
  const zoneReps: Record<PrilepinZone['id'], number> = { tech: 0, hypertrophy: 0, strength: 0, max: 0 };
  const zoneSets: Record<PrilepinZone['id'], number> = { tech: 0, hypertrophy: 0, strength: 0, max: 0 };
  let unknownSets = 0;
  let totalTonnageRaw = 0;
  let totalSets = 0;
  let totalReps = 0;
  let classifiedReps = 0;
  let weightedIntensity = 0;
  let inolAllRaw = 0;
  let inolClassifiedCount = 0;

  for (const workout of workouts) {
    const weekStart = mondayOfIso(workout.date);
    const weekRow = weekStart ? weekByStart.get(weekStart) : undefined;
    const monthRow = monthByKey.get(workout.date.slice(0, 7));

    for (const exercise of workout.exercises) {
      let exAcc = byExerciseMap.get(exercise.key);
      if (!exAcc) {
        exAcc = { name: exercise.name, tonnageKg: 0, reps: 0, sets: 0, e1rmKg: null };
        byExerciseMap.set(exercise.key, exAcc);
      }
      for (const set of exercise.sets) {
        const tonnage = set.weightKg * set.reps;
        if (!Number.isFinite(tonnage)) continue;
        totalTonnageRaw += tonnage;
        totalSets += 1;
        totalReps += set.reps;
        exAcc.tonnageKg += tonnage;
        exAcc.reps += set.reps;
        exAcc.sets += 1;
        if (weekRow) {
          weekRow.tonnageKg += tonnage;
          weekRow.reps += set.reps;
          weekRow.sets += 1;
        }
        if (monthRow) {
          monthRow.tonnageKg += tonnage;
          monthRow.reps += set.reps;
          monthRow.sets += 1;
        }

        const setOpts = set.rir !== undefined || set.rpe !== undefined ? { rir: set.rir, rpe: set.rpe } : undefined;
        const candidate = set.weightKg > 0 ? estimateSetE1rm(set.weightKg, set.reps, setOpts) : null;
        const e1rm = candidate !== null && Number.isFinite(candidate) && candidate > 0 ? candidate : null;
        if (e1rm === null) {
          unknownSets += 1;
          continue;
        }
        const intensityPct = (set.weightKg / e1rm) * 100;
        if (!Number.isFinite(intensityPct) || intensityPct <= 0) {
          unknownSets += 1;
          continue;
        }

        if (exAcc.e1rmKg === null || e1rm > exAcc.e1rmKg) exAcc.e1rmKg = e1rm;
        const zone = prilepinZoneFor(intensityPct);
        zoneSets[zone.id] += 1;
        zoneReps[zone.id] += set.reps;
        const inol = inolForReps(set.reps, intensityPct);
        if (Number.isFinite(inol)) {
          if (weekRow) {
            weekRow.inol += inol;
            weekRow.classifiedSets += 1;
          }
          inolAllRaw += inol;
          inolClassifiedCount += 1;
        }
        classifiedReps += set.reps;
        weightedIntensity += set.reps * intensityPct;
      }
    }
  }

  if (totalSets === 0) return emptyResult();

  const weekly: TonnageWeekPoint[] = weekRows.map((w) => ({
    weekStart: w.weekStart,
    tonnageKg: round1(w.tonnageKg),
    reps: w.reps,
    sets: w.sets,
    classifiedSets: w.classifiedSets,
    inol: round2(w.inol),
    inolVerdict: w.classifiedSets > 0 ? inolScopeVerdict(w.inol, 'week').kind : null,
  }));

  const monthly: TonnageMonthPoint[] = monthRows.map((m) => ({
    month: m.month,
    tonnageKg: round1(m.tonnageKg),
    reps: m.reps,
    sets: m.sets,
  }));

  const sortedExercises = [...byExerciseMap.values()].sort((a, b) => {
    if (a.tonnageKg !== b.tonnageKg) return b.tonnageKg - a.tonnageKg;
    return compareText(a.name, b.name);
  });
  const topExercises = sortedExercises.slice(0, topN);
  const restExercises = sortedExercises.slice(topN);
  const byExercise: TonnageExerciseSlice[] = topExercises.map((e) => ({
    name: e.name,
    tonnageKg: round1(e.tonnageKg),
    reps: e.reps,
    sets: e.sets,
    sharePct: totalTonnageRaw > 0 ? round1((e.tonnageKg / totalTonnageRaw) * 100) : 0,
    e1rmKg: e.e1rmKg === null ? null : round1(e.e1rmKg),
  }));
  const otherTonnageKg = round1(restExercises.reduce((sum, e) => sum + e.tonnageKg, 0));

  const zones: TonnagePrilepinZoneSlice[] = PRILEPIN_TABLE.map((z) => ({
    id: z.id,
    label: z.label,
    reps: zoneReps[z.id],
    sets: zoneSets[z.id],
    sharePct: totalSets > 0 ? round1((zoneSets[z.id] / totalSets) * 100) : 0,
  }));

  const totalTonnageKg = round1(totalTonnageRaw);
  return {
    hasData: true,
    sessions: workouts.length,
    totalTonnageKg,
    totalSets,
    totalReps,
    firstDate: workouts[0].date,
    lastDate: workouts[workouts.length - 1].date,
    avgWeightKg: totalReps > 0 ? round1(totalTonnageRaw / totalReps) : null,
    weekly,
    monthly,
    byExercise,
    otherTonnageKg,
    otherCount: restExercises.length,
    prilepin: { zones, unknownSets },
    overall: {
      avgIntensityPct: classifiedReps > 0 ? round1(weightedIntensity / classifiedReps) : null,
      inolAllSets: inolClassifiedCount > 0 ? round2(inolAllRaw) : null,
    },
  };
}

/**
 * Читает живой дневник `he_workout_log_v2` из localStorage (try/catch) и строит
 * тоннаж-аналитику. Битый JSON / не массив / недоступное хранилище → пустой результат.
 */
export function loadTonnageAnalyticsFromStorage(opts: TonnageAnalyticsOptions = {}): TonnageAnalyticsResult {
  try {
    if (typeof localStorage === 'undefined') return buildTonnageAnalytics([], opts);
    const raw = localStorage.getItem(TONNAGE_ANALYTICS_STORAGE_KEY);
    if (!raw) return buildTonnageAnalytics([], opts);
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return buildTonnageAnalytics([], opts);
    return buildTonnageAnalytics(parsed, opts);
  } catch {
    return buildTonnageAnalytics([], opts);
  }
}
