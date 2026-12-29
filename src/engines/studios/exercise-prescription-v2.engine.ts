/**
 * exercise-prescription-v2.engine.ts — E-04: прескрипция и weight picker под зал.
 *
 * Правила:
 *  - вес не выдумывается: без истории и инвентаря weightKg = null (no_data),
 *    с профилем зала без истории — weightKg = null (gym-step, шаг из профиля);
 *  - вес из истории — double progression: все рабочие подходы достигли цели →
 *    +шаг, иначе вес сохраняется, цель повторов = min(цель, max(last) + 1);
 *  - шаг веса: явный gym.weightStepKg → шаг из gym-profile
 *    (weightStepForExercise: гантели/тренажёр/блины) → fallback 2.5 кг;
 *  - рабочий вес и warm-up ramp (40/60/80% × 8/5/3, reps capped рабочими)
 *    округляются к шагу; для штанги разминка ниже грифа отбрасывается,
 *    дубли весов убираются;
 *  - bodyweight: учитывается только добавленный вес из истории; без него
 *    weightKg = null, source = 'bodyweight';
 *  - sets 1..10, reps 1..30, RIR по умолчанию 2 (rirTarget не выдумывает вес).
 */
import { weightStepForExercise, type GymProfile } from '../gym-profile.engine';

export interface PrescriptionHistorySet {
  date?: string;
  weightKg: number;
  reps: number;
  rir?: number;
  rpe?: number;
}

export interface PrescriptionGymInput {
  name?: string;
  barKg?: number;
  platesKg?: number[];
  dumbbellsKg?: number[];
  weightStepKg?: number;
}

export interface PrescriptionV2Input {
  exerciseName: string;
  goal: 'strength' | 'hypertrophy' | 'power' | 'technique';
  level: 'beginner' | 'intermediate' | 'advanced';
  repsTarget: number;
  setsTarget: number;
  rirTarget?: number;
  history?: PrescriptionHistorySet[];
  gym?: PrescriptionGymInput | null;
  bodyweightKg?: number;
  bodyweightExercise?: boolean;
}

export interface PrescriptionV2Result {
  sets: number;
  reps: number;
  weightKg: number | null;
  weightStepKg: number;
  warmup: { pct: number; weightKg: number; reps: number }[];
  rounding: string;
  reason: string;
  source: 'history' | 'gym-step' | 'bodyweight' | 'no_data';
}

const DEFAULT_STEP_KG = 2.5;
const DEFAULT_SETS = 3;
const DEFAULT_REPS = 8;
const MIN_SETS = 1;
const MAX_SETS = 10;
const MIN_REPS = 1;
const MAX_REPS = 30;
/** pct — процент рабочего веса (40 = 40%). */
const WARMUP_PCTS = [40, 60, 80] as const;
const WARMUP_REPS = [8, 5, 3] as const;
const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function fmt(value: number): string {
  return String(round2(value));
}

function positiveFinite(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function normalizeStep(step: unknown, fallback = DEFAULT_STEP_KG): number {
  const n = positiveFinite(step);
  if (n === null) return fallback;
  const rounded = round2(n);
  return rounded > 0 ? rounded : fallback;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normText(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е');
}

function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value)) return 0;
  const s = normalizeStep(step);
  return round2(Math.round(value / s) * s);
}

function equipmentKeyword(equipment: string | undefined): string {
  const e = normText(equipment ?? '');
  if (!e) return '';
  if (/dumbbell|гантел/.test(e)) return 'dumbbell';
  if (/kettlebell|гир/.test(e)) return 'kettlebell';
  if (/cable|блок|кроссовер/.test(e)) return 'cable';
  if (/machine|тренаж|стек/.test(e)) return 'machine';
  if (/barbell|штанг|e-?z|гриф/.test(e)) return 'barbell';
  if (/body ?only|свое тело|bodyweight/.test(e)) return 'body only';
  return e;
}

function deriveDumbbellStep(gym: Record<string, unknown> | null): number {
  if (!gym) return DEFAULT_STEP_KG;
  const explicit = positiveFinite(gym.dumbbellStepKg);
  if (explicit !== null) return normalizeStep(explicit);
  const rawList = gym.dumbbellsKg;
  if (Array.isArray(rawList)) {
    const values = [...new Set(rawList.map((v) => positiveFinite(v)).filter((v): v is number => v !== null))].sort(
      (a, b) => a - b,
    );
    if (values.length >= 2) {
      let minDiff = Number.POSITIVE_INFINITY;
      for (let i = 1; i < values.length; i += 1) {
        const diff = values[i] - values[i - 1];
        if (diff > 1e-9 && diff < minDiff) minDiff = diff;
      }
      if (Number.isFinite(minDiff) && minDiff > 0) return normalizeStep(minDiff, DEFAULT_STEP_KG);
    }
  }
  return DEFAULT_STEP_KG;
}

/**
 * Шаг веса под упражнение/оборудование и профиль зала.
 * Принимает как упрощённый профиль прескрипции (barKg, dumbbellsKg, weightStepKg),
 * так и GymProfile (barWeightKg, dumbbellStepKg, machineStepKg). Fallback — 2.5 кг.
 */
export function estimateExerciseWeightStep(input: { equipment?: string; gym?: any; exerciseName?: string }): number {
  const gym = isRecord(input?.gym) ? (input.gym as Record<string, unknown>) : null;

  // Явный шаг из упрощённого профиля зала имеет приоритет.
  const explicit = gym ? positiveFinite(gym.weightStepKg) : null;
  if (explicit !== null) return normalizeStep(explicit);

  const rawPlates = gym && Array.isArray(gym.platesKg) ? gym.platesKg : [];
  const plates = [...new Set(rawPlates.map((v) => positiveFinite(v)).filter((v): v is number => v !== null))].sort(
    (a, b) => b - a,
  );
  const barWeightKg = (gym ? (positiveFinite(gym.barWeightKg) ?? positiveFinite(gym.barKg)) : null) ?? 20;
  const machineStepKg = (gym ? positiveFinite(gym.machineStepKg) : null) ?? DEFAULT_STEP_KG;
  const profile: GymProfile = {
    id: 'prescription-gym',
    name: gym && typeof gym.name === 'string' && gym.name.trim() ? gym.name.trim() : 'Зал',
    barWeightKg,
    platesKg: plates.length > 0 ? plates : [...DEFAULT_PLATES_KG],
    dumbbellStepKg: deriveDumbbellStep(gym),
    machineStepKg,
  };

  const descriptor = `${typeof input?.exerciseName === 'string' ? input.exerciseName : ''} ${equipmentKeyword(
    input?.equipment,
  )}`.trim();
  const step = weightStepForExercise(descriptor, profile);
  return normalizeStep(step, DEFAULT_STEP_KG);
}

interface CleanHistorySet {
  date: string;
  weightKg: number;
  reps: number;
}

function cleanHistory(history: PrescriptionV2Input['history']): CleanHistorySet[] {
  if (!Array.isArray(history)) return [];
  const out: CleanHistorySet[] = [];
  for (const item of history) {
    if (!isRecord(item)) continue;
    const weightKg = positiveFinite(item.weightKg);
    const reps = positiveFinite(item.reps);
    if (weightKg === null || reps === null) continue;
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    out.push({ date, weightKg, reps });
  }
  return out;
}

/** Подходы последней сессии: при наличии дат — только самая поздняя дата, иначе все записи. */
function latestSessionSets(entries: CleanHistorySet[]): CleanHistorySet[] {
  if (entries.length === 0) return [];
  const dated = entries.filter((e) => e.date.length > 0);
  if (dated.length === 0) return entries;
  let latest = dated[0].date;
  for (const e of dated) {
    if (e.date > latest) latest = e.date;
  }
  return dated.filter((e) => e.date === latest);
}

/**
 * Double progression по истории:
 *  - все рабочие подходы последней сессии (на максимальном весе) сделали >= repsTarget →
 *    следующий вес = вес + шаг, повторы = repsTarget;
 *  - иначе вес сохраняется, повторы = min(repsTarget, max(reps) + 1);
 *  - нет валидной истории → weightKg = null (вес не выдумывается).
 */
export function doubleProgressionNext(
  history: PrescriptionV2Input['history'],
  repsTarget: number,
  stepKg: number,
): { weightKg: number | null; reps: number; reason: string } {
  const target = clampInt(repsTarget, MIN_REPS, MAX_REPS, DEFAULT_REPS);
  const step = normalizeStep(stepKg, DEFAULT_STEP_KG);
  const session = latestSessionSets(cleanHistory(history));
  if (session.length === 0) {
    return {
      weightKg: null,
      reps: target,
      reason: 'Нет истории подходов — вес не выдумывается',
    };
  }

  const topWeight = Math.max(...session.map((s) => s.weightKg));
  const workingSets = session.filter((s) => Math.abs(s.weightKg - topWeight) < 1e-6);
  const maxReps = Math.max(...workingSets.map((s) => s.reps));
  const allReachedTarget = workingSets.every((s) => s.reps >= target);

  if (allReachedTarget) {
    const nextWeight = round2(topWeight + step);
    return {
      weightKg: nextWeight,
      reps: target,
      reason: `Все рабочие подходы на ${fmt(topWeight)} кг достигли цели ${target} повт. → вес +${fmt(
        step,
      )} кг до ${fmt(nextWeight)} кг, повторы снова ${target}`,
    };
  }

  const nextReps = Math.min(target, Math.max(1, Math.floor(maxReps) + 1));
  const keptWeight = round2(topWeight);
  return {
    weightKg: keptWeight,
    reps: nextReps,
    reason: `Не все рабочие подходы достигли цели ${target} повт. (макс. ${fmt(
      maxReps,
    )}) → вес ${fmt(keptWeight)} кг сохраняется, цель повторов ${nextReps}`,
  };
}

function isBarbellLike(name: string): boolean {
  return /barbell|штанг|e-?z|curl bar/i.test(name);
}

function buildWarmup(
  weightKg: number,
  reps: number,
  step: number,
  exerciseName: string,
  gym: PrescriptionGymInput | null,
): { pct: number; weightKg: number; reps: number }[] {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return [];
  const gymRec = gym ? (gym as Record<string, unknown>) : null;
  const barKg = (gymRec ? (positiveFinite(gymRec.barKg) ?? positiveFinite(gymRec.barWeightKg)) : null) ?? 20;
  const minBarbellWeight = isBarbellLike(exerciseName) ? barKg : 0;
  const out: { pct: number; weightKg: number; reps: number }[] = [];
  const seen = new Set<number>();

  for (let i = 0; i < WARMUP_PCTS.length; i += 1) {
    const pct = WARMUP_PCTS[i];
    const rampWeight = roundToStep((weightKg * pct) / 100, step);
    if (rampWeight <= 0) continue;
    if (rampWeight >= weightKg) continue;
    if (minBarbellWeight > 0 && rampWeight < minBarbellWeight) continue;
    const key = round2(rampWeight);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      pct,
      weightKg: key,
      reps: Math.max(1, Math.min(WARMUP_REPS[i], reps)),
    });
  }

  out.sort((a, b) => a.weightKg - b.weightKg || a.pct - b.pct);
  return out;
}

/**
 * Собрать прескрипцию: подходы/повторы (clamp), вес из истории по double progression
 * с округлением к шагу зала, разминочная лесенка и честный source/reason.
 */
export function buildPrescriptionV2(input: PrescriptionV2Input): PrescriptionV2Result {
  const raw: Record<string, unknown> = isRecord(input) ? input : {};
  const sets = clampInt(raw.setsTarget, MIN_SETS, MAX_SETS, DEFAULT_SETS);
  const targetReps = clampInt(raw.repsTarget, MIN_REPS, MAX_REPS, DEFAULT_REPS);
  const exerciseName = typeof raw.exerciseName === 'string' ? raw.exerciseName.trim() : '';
  const gym = isRecord(raw.gym) ? (raw.gym as PrescriptionGymInput & Record<string, unknown>) : null;
  const step = estimateExerciseWeightStep({ exerciseName, gym });
  const gymName = gym && typeof gym.name === 'string' ? gym.name.trim() : '';
  const gymLabel = gymName ? ` (зал «${gymName}»)` : '';
  const rounding = `Округление до шага ${fmt(step)} кг${gymLabel}`;
  const bodyweightExercise = raw.bodyweightExercise === true;
  const bodyweightKg = positiveFinite(raw.bodyweightKg);
  const progression = doubleProgressionNext(raw.history as PrescriptionV2Input['history'], targetReps, step);

  if (bodyweightExercise) {
    // Свой вес — не вес снаряда; учитываем только добавленный вес из истории.
    if (progression.weightKg !== null) {
      const roundedWeight = Math.max(step, roundToStep(progression.weightKg, step));
      const changed = roundedWeight !== progression.weightKg;
      return {
        sets,
        reps: progression.reps,
        weightKg: roundedWeight,
        weightStepKg: step,
        warmup: [],
        rounding,
        reason: changed
          ? `${progression.reason}; округлено до шага ${fmt(step)} кг: ${fmt(roundedWeight)} кг`
          : progression.reason,
        source: 'history',
      };
    }
    const bwNote = bodyweightKg !== null ? ` (свой вес ${fmt(bodyweightKg)} кг)` : '';
    return {
      sets,
      reps: targetReps,
      weightKg: null,
      weightStepKg: step,
      warmup: [],
      rounding,
      reason: `Упражнение с собственным весом${bwNote} — добавочный вес не выдумывается`,
      source: 'bodyweight',
    };
  }

  if (progression.weightKg !== null) {
    const roundedWeight = Math.max(step, roundToStep(progression.weightKg, step));
    const changed = roundedWeight !== progression.weightKg;
    return {
      sets,
      reps: progression.reps,
      weightKg: roundedWeight,
      weightStepKg: step,
      warmup: buildWarmup(roundedWeight, progression.reps, step, exerciseName, gym),
      rounding,
      reason: changed
        ? `${progression.reason}; округлено до шага ${fmt(step)} кг: ${fmt(roundedWeight)} кг`
        : progression.reason,
      source: 'history',
    };
  }

  if (gym) {
    return {
      sets,
      reps: targetReps,
      weightKg: null,
      weightStepKg: step,
      warmup: [],
      rounding,
      reason: `Нет истории подходов — рабочий вес не выдумывается; шаг из профиля зала${gymLabel}: ${fmt(step)} кг`,
      source: 'gym-step',
    };
  }

  return {
    sets,
    reps: targetReps,
    weightKg: null,
    weightStepKg: step,
    warmup: [],
    rounding: `Шаг веса по умолчанию: ${fmt(step)} кг`,
    reason: 'Нет истории и инвентаря — вес не выдумывается',
    source: 'no_data',
  };
}
