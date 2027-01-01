/**
 * dice-picker.engine.ts — «Брось кости» (D-19): кубики выбирают упражнения и подходы.
 *
 * Чистые функции без сети и без побочных эффектов: rng инъектируется (по
 * умолчанию Math.random), при фиксированном rng/rolls результат детерминирован.
 *  - rollDice(count, sides, rng) — count кубиков (клэмп 1..6), sides граней
 *    (клэмп 1..20), значения 1..sides;
 *  - pickExercisesByDice(pool, { rolls, muscleGroup }) — грань задаёт стартовую
 *    позицию `(roll − 1) % pool.length`; повторов нет: если позиция занята,
 *    берётся следующая свободная по кругу. Пул меньше кубиков → вернём сколько
 *    есть; пустой пул/rolls → [];
 *  - buildDiceWorkout(pool, opts) — упражнений столько же, сколько кубиков
 *    (с учётом пула), подходы на упражнение = выпавшая грань (клэмп 1..6),
 *    totalSets = сумма подходов.
 */

export interface DiceExerciseLike {
  id: string;
  name: string;
  muscleGroup?: string;
  equipment?: string;
}

export interface DicePickOptions {
  rolls: number[];
  muscleGroup?: string;
}

export interface DiceWorkoutItem<T extends DiceExerciseLike = DiceExerciseLike> {
  exercise: T;
  sets: number;
}

export interface DiceWorkout<T extends DiceExerciseLike = DiceExerciseLike> {
  exercises: DiceWorkoutItem<T>[];
  totalSets: number;
}

export const DICE_MIN_COUNT = 1;
export const DICE_MAX_COUNT = 6;
export const DICE_MIN_SIDES = 1;
export const DICE_MAX_SIDES = 20;
export const DICE_MIN_SETS = 1;
export const DICE_MAX_SETS = 6;

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function normText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function filterPool<T extends DiceExerciseLike>(pool: T[], muscleGroup?: string): T[] {
  const list = Array.isArray(pool)
    ? pool.filter((item): item is T => !!item && typeof item.id === 'string' && typeof item.name === 'string')
    : [];
  const group = normText(muscleGroup);
  if (!group) return list;
  return list.filter((item) => normText(item.muscleGroup) === group);
}

/** Бросить count кубиков с sides гранями; rng ∈ [0, 1) → значения 1..sides. */
export function rollDice(count: number, sides: number, rng: () => number = Math.random): number[] {
  const n = clampInt(count, DICE_MIN_COUNT, DICE_MAX_COUNT, DICE_MIN_COUNT);
  const s = clampInt(sides, DICE_MIN_SIDES, DICE_MAX_SIDES, 6);
  const gen = typeof rng === 'function' ? rng : Math.random;
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) {
    let r = Number(gen());
    if (!Number.isFinite(r)) r = 0;
    r = Math.min(0.999999999, Math.max(0, r));
    out.push(Math.min(s, Math.floor(r * s) + 1));
  }
  return out;
}

interface DiceSelection {
  index: number;
  face: number;
}

function selectWithRolls(length: number, rolls: number[]): DiceSelection[] {
  if (length <= 0 || !Array.isArray(rolls) || rolls.length === 0) return [];
  const taken = new Set<number>();
  const out: DiceSelection[] = [];
  for (const raw of rolls) {
    if (out.length >= length) break;
    const rollNum = Number(raw);
    const face = Number.isFinite(rollNum) && rollNum >= 1 ? Math.floor(rollNum) : 1;
    const start = (((face - 1) % length) + length) % length;
    for (let offset = 0; offset < length; offset += 1) {
      const idx = (start + offset) % length;
      if (taken.has(idx)) continue;
      taken.add(idx);
      out.push({ index: idx, face });
      break;
    }
  }
  return out;
}

/** Выбрать уникальные упражнения по значениям кубиков (с опциональным фильтром группы). */
export function pickExercisesByDice<T extends DiceExerciseLike>(pool: T[], opts: DicePickOptions): T[] {
  const list = filterPool(pool, opts?.muscleGroup);
  const selections = selectWithRolls(list.length, opts?.rolls ?? []);
  return selections.map((sel) => list[sel.index]);
}

/** Готовый набор «брось кости»: список упражнений с числом подходов и суммой подходов. */
export function buildDiceWorkout<T extends DiceExerciseLike>(pool: T[], opts: DicePickOptions): DiceWorkout<T> {
  const list = filterPool(pool, opts?.muscleGroup);
  const selections = selectWithRolls(list.length, opts?.rolls ?? []);
  const exercises: DiceWorkoutItem<T>[] = [];
  let totalSets = 0;
  for (const sel of selections) {
    const sets = Math.max(DICE_MIN_SETS, Math.min(DICE_MAX_SETS, sel.face));
    exercises.push({ exercise: list[sel.index], sets });
    totalSets += sets;
  }
  return { exercises, totalSets };
}
