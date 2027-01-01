/**
 * Тесты «Брось кости» (D-19): rollDice с фиксированным rng и клэмпами,
 * pickExercisesByDice (без повторов, фильтр группы, пул меньше кубиков,
 * rolls из sides), buildDiceWorkout (упражнения = кубики, подходы = грань).
 */
import { describe, expect, it } from 'vitest';
import {
  DICE_MAX_COUNT,
  DICE_MAX_SETS,
  DICE_MAX_SIDES,
  buildDiceWorkout,
  pickExercisesByDice,
  rollDice,
  type DiceExerciseLike,
} from '../dice-picker.engine';

const pool: DiceExerciseLike[] = [
  { id: 'a', name: 'Жим штанги лёжа', muscleGroup: 'chest', equipment: 'barbell' },
  { id: 'b', name: 'Тяга штанги в наклоне', muscleGroup: 'back', equipment: 'barbell' },
  { id: 'c', name: 'Жим гантелей лёжа', muscleGroup: 'chest', equipment: 'dumbbell' },
  { id: 'd', name: 'Приседания со штангой', muscleGroup: 'legs', equipment: 'barbell' },
  { id: 'e', name: 'Отжимания на брусьях', muscleGroup: 'chest', equipment: 'body only' },
  { id: 'f', name: 'Планка', muscleGroup: 'core', equipment: 'body only' },
];

describe('dice-picker: rollDice', () => {
  it('фиксированный rng даёт детерминированные грани 1..sides', () => {
    expect(rollDice(2, 6, () => 0)).toEqual([1, 1]);
    expect(rollDice(2, 6, () => 0.999)).toEqual([6, 6]);
    const seq = [0, 0.5, 0.25];
    let i = 0;
    expect(rollDice(3, 6, () => seq[i++])).toEqual([1, 4, 2]);
    expect(i).toBe(3);
  });

  it('rng = 1, отрицательный или NaN не выходит за 1..sides', () => {
    expect(rollDice(3, 6, () => 1)).toEqual([6, 6, 6]);
    expect(rollDice(2, 6, () => -5)).toEqual([1, 1]);
    expect(rollDice(2, 6, () => Number.NaN)).toEqual([1, 1]);
    expect(rollDice(1, 20, () => 0.9999999999)).toEqual([20]);
  });

  it('по умолчанию Math.random: значения всегда в 1..6', () => {
    for (let i = 0; i < 30; i += 1) {
      const rolls = rollDice(2, 6);
      expect(rolls).toHaveLength(2);
      for (const value of rolls) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(6);
      }
    }
  });

  it('клэмп count 1..6 и sides 1..20; нечисловые → значения по умолчанию', () => {
    expect(rollDice(0, 6, () => 0.5)).toHaveLength(1);
    expect(rollDice(99, 6, () => 0.5)).toHaveLength(DICE_MAX_COUNT);
    expect(rollDice(Number.NaN, 6, () => 0.5)).toHaveLength(1);
    expect(rollDice(3, 0, () => 0.99)).toEqual([1, 1, 1]);
    expect(rollDice(3, 100, () => 0.999)).toEqual([DICE_MAX_SIDES, DICE_MAX_SIDES, DICE_MAX_SIDES]);
    expect(rollDice(2, 1, () => 0.7)).toEqual([1, 1]);
  });
});

describe('dice-picker: pickExercisesByDice', () => {
  it('roll задаёт стартовую позицию (roll − 1) % pool.length', () => {
    expect(pickExercisesByDice(pool, { rolls: [2, 5] })).toEqual([pool[1], pool[4]]);
    expect(pickExercisesByDice(pool, { rolls: [1] })).toEqual([pool[0]]);
    expect(pickExercisesByDice(pool, { rolls: [6] })).toEqual([pool[5]]);
  });

  it('без повторов: занятая позиция → следующая свободная по кругу', () => {
    const small = pool.slice(0, 3);
    expect(pickExercisesByDice(small, { rolls: [1, 1, 1] })).toEqual([small[0], small[1], small[2]]);
    expect(pickExercisesByDice(small, { rolls: [2, 2] })).toEqual([small[1], small[2]]);
    expect(pickExercisesByDice(small, { rolls: [3, 1] })).toEqual([small[2], small[0]]);
  });

  it('пул меньше кубиков — возвращает сколько есть, без дублей', () => {
    const two = pool.slice(0, 2);
    expect(pickExercisesByDice(two, { rolls: [1, 2, 3, 4, 5] })).toEqual([two[0], two[1]]);
    expect(pickExercisesByDice(pool.slice(0, 1), { rolls: [1, 2, 3] })).toEqual([pool[0]]);
  });

  it('фильтр по группе мышц (без учёта регистра и пробелов)', () => {
    const chest = pickExercisesByDice(pool, { rolls: [1, 2, 3], muscleGroup: 'chest' });
    expect(chest.map((x) => x.id)).toEqual(['a', 'c', 'e']);
    expect(pickExercisesByDice(pool, { rolls: [1], muscleGroup: '  Chest ' }).map((x) => x.id)).toEqual(['a']);
    expect(pickExercisesByDice(pool, { rolls: [1], muscleGroup: 'nope' })).toEqual([]);
  });

  it('упражнения без muscleGroup отсекаются только при заданном фильтре', () => {
    const mixed: DiceExerciseLike[] = [
      { id: 'x', name: 'Без группы' },
      { id: 'y', name: 'Грудь', muscleGroup: 'chest' },
    ];
    expect(pickExercisesByDice(mixed, { rolls: [1, 2, 3] }).map((x) => x.id)).toEqual(['x', 'y']);
    expect(pickExercisesByDice(mixed, { rolls: [1, 2], muscleGroup: 'chest' }).map((x) => x.id)).toEqual(['y']);
  });

  it('пустой пул/rolls и мусорные значения не падают', () => {
    expect(pickExercisesByDice([], { rolls: [1, 2] })).toEqual([]);
    expect(pickExercisesByDice(pool, { rolls: [] })).toEqual([]);
    expect(pickExercisesByDice(pool, { rolls: [0, Number.NaN] })).toEqual([pool[0], pool[1]]);
    // 9 → (9-1)%6 = 2; 10 → (10-1)%6 = 3
    expect(pickExercisesByDice(pool, { rolls: [9, 10] })).toEqual([pool[2], pool[3]]);
    // отрицательная грань трактуется как 1
    expect(pickExercisesByDice(pool, { rolls: [-3] })).toEqual([pool[0]]);
  });

  it('возвращает исходные объекты пула и не мутирует его', () => {
    const snapshot = JSON.stringify(pool);
    const picked = pickExercisesByDice(pool, { rolls: [1, 3] });
    expect(picked[0]).toBe(pool[0]);
    expect(picked[1]).toBe(pool[2]);
    expect(JSON.stringify(pool)).toBe(snapshot);
  });
});

describe('dice-picker: buildDiceWorkout', () => {
  it('упражнения = кубики, подходы = выпавшая грань, totalSets = сумма', () => {
    const workout = buildDiceWorkout(pool, { rolls: [3, 5] });
    expect(workout.exercises).toHaveLength(2);
    expect(workout.exercises[0]).toEqual({ exercise: pool[2], sets: 3 });
    expect(workout.exercises[1]).toEqual({ exercise: pool[4], sets: 5 });
    expect(workout.totalSets).toBe(8);
  });

  it('подходы клэмпятся 1..6 (грань больше 6 → 6)', () => {
    const workout = buildDiceWorkout(pool, { rolls: [20, 1] });
    // 20 → (20-1)%6 = 1 → pool[1], подходы = min(20, 6) = 6
    expect(workout.exercises[0]).toEqual({ exercise: pool[1], sets: DICE_MAX_SETS });
    expect(workout.exercises[1]).toEqual({ exercise: pool[0], sets: 1 });
    expect(workout.totalSets).toBe(7);
  });

  it('пул меньше кубиков: без повторов, totalSets только по выбранным', () => {
    const two = pool.slice(0, 2);
    const workout = buildDiceWorkout(two, { rolls: [4, 4, 4] });
    // Грань 4 → старт (4−1)%2 = 1 → two[1]; дальше занято → следующая свободная two[0].
    expect(workout.exercises).toEqual([
      { exercise: two[1], sets: 4 },
      { exercise: two[0], sets: 4 },
    ]);
    expect(workout.totalSets).toBe(8);
  });

  it('фильтр группы и пустой пул', () => {
    const chest = buildDiceWorkout(pool, { rolls: [1, 4], muscleGroup: 'chest' });
    // Отфильтрованный пул [a, c, e]: 1 → a, 4 → (4−1)%3 = 0 занято → следующая c.
    expect(chest.exercises.map((x) => x.exercise.id)).toEqual(['a', 'c']);
    expect(chest.exercises.map((x) => x.sets)).toEqual([1, 4]);
    expect(chest.totalSets).toBe(5);
    expect(buildDiceWorkout(pool, { rolls: [1], muscleGroup: 'nope' })).toEqual({ exercises: [], totalSets: 0 });
    expect(buildDiceWorkout([], { rolls: [1, 2] })).toEqual({ exercises: [], totalSets: 0 });
    expect(buildDiceWorkout(pool, { rolls: [] })).toEqual({ exercises: [], totalSets: 0 });
  });
});
