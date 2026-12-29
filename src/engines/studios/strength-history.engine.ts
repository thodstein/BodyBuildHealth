/**
 * strength-history.engine.ts — L-S2 / L-S4: история e1RM по упражнению, PR-лента, вехи, суммарный тоннаж.
 *
 * Правила:
 * - битые подходы (weight <= 0, reps <= 0, NaN/Infinity) пропускаются;
 * - e1RM — консенсус формул `estimate1RMConsensus` (медиана применимых формул, 0.1 кг);
 * - RIR/RPE: эффективные повторы = reps + max(0, RIR), RPE ≈ 10 − RIR; поправка применяется,
 *   только если reps в пределах капа точности движения (`LIFT_REPS_CAP`), эффективные повторы ≤ 15;
 * - тоннаж = фактический weight × reps (без клампа повторов) по валидным подходам;
 * - вехи — только накопительные бытовые итоги (тоннаж/подходы) и факт первого PR по упражнению,
 *   без выдуманных силовых «норм».
 *
 * @module strength-history-engine
 */

import { estimate1RMConsensus, liftRepsCap } from '../pro/estimate1rm.engine';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface HistorySetInput {
  weightKg: number;
  reps: number;
  rir?: number;
  rpe?: number;
}
export interface HistoryExerciseInput {
  exerciseId?: string;
  exerciseName?: string;
  muscleGroup?: string;
  sets?: HistorySetInput[];
}
export interface HistoryWorkoutInput {
  date: string;
  exercises?: HistoryExerciseInput[];
}
export interface ExerciseHistoryPoint {
  date: string;
  e1rm: number;
  bestSetWeight: number;
  bestSetReps: number;
  tonnage: number;
}
export interface RepRangeDef {
  id: string;
  minReps: number;
  maxReps: number | null;
  label: string;
}
/** Канонические диапазоны повторов (детерминированный порядок). */
export const STRENGTH_REP_RANGES: readonly RepRangeDef[] = [
  { id: '1', minReps: 1, maxReps: 1, label: '1 повт' },
  { id: '2-3', minReps: 2, maxReps: 3, label: '2–3 повт' },
  { id: '4-5', minReps: 4, maxReps: 5, label: '4–5 повт' },
  { id: '6-8', minReps: 6, maxReps: 8, label: '6–8 повт' },
  { id: '9-10', minReps: 9, maxReps: 10, label: '9–10 повт' },
  { id: '11-12', minReps: 11, maxReps: 12, label: '11–12 повт' },
  { id: '13-15', minReps: 13, maxReps: 15, label: '13–15 повт' },
];
export interface RepRangeBest {
  rangeId: string;
  label: string;
  weightKg: number;
  reps: number;
  e1rm: number;
  date: string;
}
export interface ExerciseHistorySummary {
  exerciseId: string;
  exerciseName: string;
  points: ExerciseHistoryPoint[];
  bestE1rm: number | null;
  bestDate: string | null;
  latestE1rm: number | null;
  prDeltaKg: number | null;
  lastDoneDate: string | null;
  daysSince: number | null;
  totalTonnage: number;
  totalSets: number;
  repRangeBests: RepRangeBest[];
}
export interface StrengthHistoryResult {
  exercises: ExerciseHistorySummary[];
  prs: { exerciseName: string; date: string; e1rm: number; previousBest: number | null }[];
  milestones: { id: string; label: string; achieved: boolean; value: number | null; target: number }[];
  lifetimeTonnage: number;
  totalSets: number;
}

// ═══════════════════════════════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════════════════════════════

const STORAGE_KEY = 'he_workout_log_v2';
const MAX_REPS = 15;

/** Накопительные вехи (кг и подходы) — не силовые нормативы, а факты тренировочного стажа. */
const TONNAGE_MILESTONES: Array<{ target: number; label: string }> = [
  { target: 10_000, label: '10 тонн поднято' },
  { target: 50_000, label: '50 тонн поднято' },
  { target: 100_000, label: '100 тонн поднято' },
  { target: 500_000, label: '500 тонн поднято' },
];

const SETS_MILESTONES: Array<{ target: number; label: string }> = [
  { target: 100, label: '100 подходов' },
  { target: 500, label: '500 подходов' },
  { target: 1000, label: '1000 подходов' },
];

// ═══════════════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════════════

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** RIR/RPE из записи подхода: RPE вне шкалы 1–10 (например, 0-заполнитель) игнорируется. */
function setEstimationOpts(set: { rir?: number; rpe?: number; rirMissing?: boolean }): { rir?: number; rpe?: number } {
  const opts: { rir?: number; rpe?: number } = {};
  // rirMissing: `rir: 0` — заполнитель обязательного поля, а не «до отказа» (как в WorkoutSet).
  const rir = set.rirMissing === true ? null : finiteNumber(set.rir);
  if (rir !== null) opts.rir = Math.max(0, rir);
  const rpe = finiteNumber(set.rpe);
  if (rpe !== null && rpe >= 1 && rpe <= 10) opts.rpe = rpe;
  return opts;
}

/** Кап повторов по названию/id упражнения (для `LIFT_REPS_CAP`); null — дефолтный кап. */
function liftKeyForExercise(exerciseId: string, exerciseName: string): string | null {
  const raw = `${exerciseId} ${exerciseName}`.toLowerCase();
  if (!raw.trim()) return null;
  if (raw.includes('присед') || raw.includes('squat')) return 'squat';
  if (raw.includes('становая') || raw.includes('deadlift') || raw.includes('rdl') || raw.includes('румын'))
    return 'deadlift';
  if (raw.includes('жим лёжа') || raw.includes('жим лежа') || raw.includes('bench')) return 'bench';
  if (raw.includes('армейский') || raw.includes('жим стоя') || raw.includes('overhead') || raw.includes('ohp'))
    return 'ohp';
  if (raw.includes('тяга в наклоне') || raw.includes('row')) return 'row';
  return null;
}

/**
 * Внутренний расчёт e1RM подхода.
 * RIR-to-reps: подход с RIR x — эквивалент reps + x повторов до отказа (стандартная поправка).
 * RPE → RIR: RIR = 10 − RPE (шкала 6–10, RPE 10 = отказ). Явный RIR имеет приоритет над RPE.
 * Поправка не применяется, если reps уже выше капа точности движения.
 */
function computeSetE1rm(
  weightKg: number,
  reps: number,
  opts: { rir?: number; rpe?: number } | undefined,
  repCap: number,
): number | null {
  if (typeof weightKg !== 'number' || typeof reps !== 'number') return null;
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return null;
  if (weightKg <= 0 || reps <= 0) return null;
  const baseReps = Math.min(MAX_REPS, Math.round(reps));
  if (baseReps < 1) return null;

  let rir: number | null = null;
  if (opts) {
    if (typeof opts.rir === 'number' && Number.isFinite(opts.rir)) {
      rir = opts.rir;
    } else if (typeof opts.rpe === 'number' && Number.isFinite(opts.rpe)) {
      rir = 10 - opts.rpe;
    }
  }

  let effectiveReps = baseReps;
  if (rir !== null && baseReps <= repCap) {
    effectiveReps = Math.min(MAX_REPS, baseReps + Math.max(0, rir));
  }

  const e1rm = estimate1RMConsensus(weightKg, effectiveReps).value;
  return Number.isFinite(e1rm) && e1rm > 0 ? e1rm : null;
}

function parseIsoDay(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ms;
}

function localIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveToday(today?: string): string {
  if (typeof today === 'string' && parseIsoDay(today) !== null) return today.trim().slice(0, 10);
  return localIsoDate();
}

function daysBetweenDates(from: string, to: string): number | null {
  const a = parseIsoDay(from);
  const b = parseIsoDay(to);
  if (a === null || b === null) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Диапазон повторов для подхода: только целые reps 1..15 (дробные/больше 15 — мимо). */
function repRangeForReps(reps: number): RepRangeDef | null {
  if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) return null;
  for (const range of STRENGTH_REP_RANGES) {
    if (reps < range.minReps) continue;
    if (range.maxReps !== null && reps > range.maxReps) continue;
    return range;
  }
  return null;
}

interface RepRangeBestAccumulator {
  range: RepRangeDef;
  weightKg: number;
  reps: number;
  e1rm: number;
  date: string;
}

/** Лучший подход диапазона: e1RM → больший вес → более ранняя дата; полное равенство — оставить первый. */
function isBetterRepRangeBest(candidate: RepRangeBestAccumulator, current: RepRangeBestAccumulator): boolean {
  if (candidate.e1rm !== current.e1rm) return candidate.e1rm > current.e1rm;
  if (candidate.weightKg !== current.weightKg) return candidate.weightKg > current.weightKg;
  if (candidate.date !== current.date) return compareText(candidate.date, current.date) < 0;
  return false;
}

interface ExerciseAccumulator {
  key: string;
  exerciseId: string;
  exerciseName: string;
  pointsByDate: Map<string, { e1rm: number; bestSetWeight: number; bestSetReps: number; tonnage: number }>;
  repRangeBests: Map<string, RepRangeBestAccumulator>;
  totalTonnage: number;
  totalSets: number;
}

// ═══════════════════════════════════════════════════════════════════════════
// Public API — L-S4: 1RM из любого подхода
// ═══════════════════════════════════════════════════════════════════════════

export function estimateSetE1rm(weightKg: number, reps: number, opts?: { rir?: number; rpe?: number }): number | null {
  return computeSetE1rm(weightKg, reps, opts, liftRepsCap(null));
}

// ═══════════════════════════════════════════════════════════════════════════
// Public API — L-S2: история, PR, вехи, тоннаж
// ═══════════════════════════════════════════════════════════════════════════

export function buildStrengthHistory(
  workouts: HistoryWorkoutInput[],
  opts?: { today?: string },
): StrengthHistoryResult {
  const today = resolveToday(opts?.today);
  const byKey = new Map<string, ExerciseAccumulator>();
  const list = Array.isArray(workouts) ? workouts : [];

  for (const workout of list) {
    if (!workout || typeof workout !== 'object') continue;
    const date = typeof workout.date === 'string' ? workout.date.trim() : '';
    if (!date) continue;
    const exercises = Array.isArray(workout.exercises) ? workout.exercises : [];

    for (const ex of exercises) {
      if (!ex || typeof ex !== 'object') continue;
      const exerciseIdRaw = typeof ex.exerciseId === 'string' ? ex.exerciseId.trim() : '';
      const exerciseNameRaw = typeof ex.exerciseName === 'string' ? ex.exerciseName.trim() : '';
      const key = exerciseIdRaw || exerciseNameRaw.toLowerCase();
      if (!key) continue;
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      const repCap = liftRepsCap(liftKeyForExercise(exerciseIdRaw, exerciseNameRaw));

      for (const set of sets) {
        if (!set || typeof set !== 'object') continue;
        const weightKg = finiteNumber(set.weightKg);
        const reps = finiteNumber(set.reps);
        if (weightKg === null || reps === null || weightKg <= 0 || reps <= 0) continue;

        const e1rm = computeSetE1rm(weightKg, reps, setEstimationOpts(set), repCap);
        if (e1rm === null) continue;
        const tonnage = weightKg * reps;
        if (!Number.isFinite(tonnage) || tonnage <= 0) continue;

        let acc = byKey.get(key);
        if (!acc) {
          acc = {
            key,
            exerciseId: exerciseIdRaw || key,
            exerciseName: exerciseNameRaw || exerciseIdRaw || key,
            pointsByDate: new Map(),
            repRangeBests: new Map(),
            totalTonnage: 0,
            totalSets: 0,
          };
          byKey.set(key, acc);
        } else if (exerciseNameRaw && (acc.exerciseName === acc.exerciseId || !acc.exerciseName)) {
          acc.exerciseName = exerciseNameRaw;
        }

        acc.totalSets += 1;
        acc.totalTonnage += tonnage;

        const range = repRangeForReps(reps);
        if (range) {
          const candidate: RepRangeBestAccumulator = { range, weightKg, reps, e1rm, date };
          const current = acc.repRangeBests.get(range.id);
          if (!current || isBetterRepRangeBest(candidate, current)) {
            acc.repRangeBests.set(range.id, candidate);
          }
        }

        const day = acc.pointsByDate.get(date);
        if (!day) {
          acc.pointsByDate.set(date, {
            e1rm,
            bestSetWeight: weightKg,
            bestSetReps: reps,
            tonnage,
          });
        } else {
          day.tonnage += tonnage;
          if (e1rm > day.e1rm) {
            day.e1rm = e1rm;
            day.bestSetWeight = weightKg;
            day.bestSetReps = reps;
          }
        }
      }
    }
  }

  const exercises: ExerciseHistorySummary[] = [];
  const prs: StrengthHistoryResult['prs'] = [];
  const prCounts: Array<{ key: string; name: string; count: number }> = [];
  let lifetimeTonnage = 0;
  let totalSets = 0;

  for (const acc of byKey.values()) {
    if (acc.pointsByDate.size === 0) continue;

    const points: ExerciseHistoryPoint[] = [...acc.pointsByDate.entries()]
      .map(([date, d]) => ({
        date,
        e1rm: round1(d.e1rm),
        bestSetWeight: round1(d.bestSetWeight),
        bestSetReps: d.bestSetReps,
        tonnage: round1(d.tonnage),
      }))
      .sort((a, b) => compareText(a.date, b.date));

    let bestE1rm: number | null = null;
    let bestDate: string | null = null;
    for (const p of points) {
      if (bestE1rm === null || p.e1rm > bestE1rm) {
        bestE1rm = p.e1rm;
        bestDate = p.date;
      }
    }

    const latest = points[points.length - 1];
    const latestE1rm = latest ? latest.e1rm : null;
    const lastDoneDate = latest ? latest.date : null;
    const daysSince = lastDoneDate ? daysBetweenDates(lastDoneDate, today) : null;
    // prDeltaKg — разница последнего e1RM с личным рекордом: 0 на пике, отрицательная — ниже рекорда.
    const prDeltaKg = latestE1rm !== null && bestE1rm !== null ? round1(latestE1rm - bestE1rm) : null;
    const totalTonnage = round1(acc.totalTonnage);

    let previousBest: number | null = null;
    let prCount = 0;
    for (const p of points) {
      if (previousBest === null || p.e1rm > previousBest) {
        prs.push({
          exerciseName: acc.exerciseName,
          date: p.date,
          e1rm: p.e1rm,
          previousBest,
        });
        previousBest = p.e1rm;
        prCount++;
      }
    }
    prCounts.push({ key: acc.key, name: acc.exerciseName, count: prCount });

    const repRangeBests: RepRangeBest[] = [];
    for (const range of STRENGTH_REP_RANGES) {
      const best = acc.repRangeBests.get(range.id);
      if (!best) continue;
      repRangeBests.push({
        rangeId: range.id,
        label: range.label,
        weightKg: round1(best.weightKg),
        reps: best.reps,
        e1rm: round1(best.e1rm),
        date: best.date,
      });
    }

    exercises.push({
      exerciseId: acc.exerciseId,
      exerciseName: acc.exerciseName,
      points,
      bestE1rm,
      bestDate,
      latestE1rm,
      prDeltaKg,
      lastDoneDate,
      daysSince,
      totalTonnage,
      totalSets: acc.totalSets,
      repRangeBests,
    });
    lifetimeTonnage += acc.totalTonnage;
    totalSets += acc.totalSets;
  }

  // Детерминированный порядок: выше лучший e1RM, затем по названию.
  exercises.sort((a, b) => {
    const av = a.bestE1rm ?? -Infinity;
    const bv = b.bestE1rm ?? -Infinity;
    if (av !== bv) return bv - av;
    return compareText(a.exerciseName, b.exerciseName);
  });
  prs.sort((a, b) => compareText(a.date, b.date) || compareText(a.exerciseName, b.exerciseName));
  lifetimeTonnage = round1(lifetimeTonnage);

  const milestones: StrengthHistoryResult['milestones'] = [];
  for (const m of TONNAGE_MILESTONES) {
    milestones.push({
      id: `tonnage_${m.target}`,
      label: m.label,
      achieved: lifetimeTonnage >= m.target,
      value: lifetimeTonnage,
      target: m.target,
    });
  }
  for (const m of SETS_MILESTONES) {
    milestones.push({
      id: `sets_${m.target}`,
      label: m.label,
      achieved: totalSets >= m.target,
      value: totalSets,
      target: m.target,
    });
  }
  for (const pr of prCounts) {
    if (pr.count < 1) continue;
    milestones.push({
      id: `pr_${pr.key}`,
      label: `Личный рекорд: ${pr.name}`,
      achieved: true,
      value: pr.count,
      target: 1,
    });
  }

  return { exercises, prs, milestones, lifetimeTonnage, totalSets };
}

// ═══════════════════════════════════════════════════════════════════════════
// localStorage adapter (he_workout_log_v2)
// ═══════════════════════════════════════════════════════════════════════════

function toHistoryWorkout(raw: unknown): HistoryWorkoutInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const date = typeof rec.date === 'string' ? rec.date : '';
  if (!date) return null;
  const rawExercises = Array.isArray(rec.exercises) ? rec.exercises : [];
  const exercises: HistoryExerciseInput[] = [];

  for (const rawEx of rawExercises) {
    if (!rawEx || typeof rawEx !== 'object') continue;
    const ex = rawEx as Record<string, unknown>;
    const rawSets = Array.isArray(ex.sets) ? ex.sets : [];
    const sets: HistorySetInput[] = [];

    for (const rawSet of rawSets) {
      if (!rawSet || typeof rawSet !== 'object') continue;
      const st = rawSet as Record<string, unknown>;
      const weight = finiteNumber(st.weightKg) ?? finiteNumber(st.weight);
      const reps = finiteNumber(st.reps);
      if (weight === null || reps === null) continue;
      const set: HistorySetInput = { weightKg: weight, reps };
      if (st.rirMissing !== true) {
        const rir = finiteNumber(st.rir);
        if (rir !== null && rir >= 0 && rir <= 10) set.rir = rir;
      }
      const rpe = finiteNumber(st.rpe);
      if (rpe !== null && rpe >= 1 && rpe <= 10) set.rpe = rpe;
      sets.push(set);
    }

    exercises.push({
      exerciseId: typeof ex.exerciseId === 'string' ? ex.exerciseId : undefined,
      exerciseName: typeof ex.exerciseName === 'string' ? ex.exerciseName : undefined,
      muscleGroup: typeof ex.muscleGroup === 'string' ? ex.muscleGroup : undefined,
      sets,
    });
  }

  return { date, exercises };
}

export function loadStrengthHistoryFromStorage(opts?: { today?: string }): StrengthHistoryResult {
  try {
    if (typeof localStorage === 'undefined') return buildStrengthHistory([], opts);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildStrengthHistory([], opts);
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return buildStrengthHistory([], opts);
    const workouts: HistoryWorkoutInput[] = [];
    for (const item of parsed) {
      const mapped = toHistoryWorkout(item);
      if (mapped) workouts.push(mapped);
    }
    return buildStrengthHistory(workouts, opts);
  } catch {
    return buildStrengthHistory([], opts);
  }
}
