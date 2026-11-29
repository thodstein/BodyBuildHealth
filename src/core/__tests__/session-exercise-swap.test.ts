/**
 * session-exercise-swap.test.ts — замена упражнения в живой тренировке.
 *
 * План не переписывается: замена живёт в `WorkoutSession.swaps`, подходы и
 * агрегаты упражнения сохраняются, цепочка A→B→C помнит исходное A, а
 * «Вернуть исходное» возвращает плановое имя. Вход не мутируется, битые
 * данные не бросают.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_SESSION_SWAPS,
  isSwapped,
  revertSessionExercise,
  swapSessionExercise,
  swapTargetFor,
} from '../session-exercise-swap';
import { addExerciseToSession, logSet, startSession, type WorkoutSession } from '../../engines/workout-logger.engine';

const BENCH = { name: 'Жим штанги лёжа', muscleGroup: 'chest', pattern: 'horizontal_push' };
const BENCH_DB = { id: 'bench_db', name: 'Жим гантелей лёжа', muscleGroup: 'chest' };

/** Живая сессия с двумя записанными подходами жима. */
function benchSession(): WorkoutSession {
  let s = startSession('Жим', 1);
  s = addExerciseToSession(s, { id: 'bench_bar', name: BENCH.name, pattern: BENCH.pattern, muscleGroup: 'chest' });
  s = logSet(s, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2 }).session;
  s = logSet(s, 0, { setNumber: 2, weightKg: 82.5, reps: 6, rpe: 9, rir: 1 }).session;
  return s;
}

describe('swapSessionExercise — переименование без потери подходов', () => {
  it('меняет имя/id/группу, подходы и агрегаты остаются те же', () => {
    const session = benchSession();
    const before = session.exercises[0];

    const next = swapSessionExercise(session, 0, BENCH, BENCH_DB);
    const after = next.exercises[0];

    expect(after.exerciseName).toBe('Жим гантелей лёжа');
    expect(after.exerciseId).toBe('bench_db');
    expect(after.muscleGroup).toBe('chest');
    // Подходы и производные — факт тренировки: замена их не трогает.
    expect(after.sets).toEqual(before.sets);
    expect(after.totalVolume).toBe(before.totalVolume);
    expect(after.best1RM).toBe(before.best1RM);
    expect(after.totalSets).toBe(2);
    expect(after.totalReps).toBe(14);
    // Запись замены — по плановому имени.
    expect(next.swaps).toEqual([expect.objectContaining({ from: BENCH.name, to: BENCH_DB.name })]);
  });

  it('вход не мутируется', () => {
    const session = benchSession();
    const snapshot = JSON.parse(JSON.stringify(session));

    swapSessionExercise(session, 0, BENCH, BENCH_DB);

    expect(session).toEqual(snapshot);
    expect(session.swaps).toBeUndefined();
    expect(session.exercises[0].exerciseName).toBe(BENCH.name);
  });

  it('упражнения нет в сессии — добавляется с нулём подходов (order = индекс дня)', () => {
    const empty = startSession('Пустая', 1);
    const next = swapSessionExercise(empty, 0, BENCH, BENCH_DB);

    expect(next.exercises).toHaveLength(1);
    expect(next.exercises[0]).toMatchObject({
      exerciseName: BENCH_DB.name,
      muscleGroup: 'chest',
      order: 0,
      sets: [],
    });
    expect(next.swaps?.[0]).toMatchObject({ from: BENCH.name, to: BENCH_DB.name });
  });

  it('повторная замена A→B→C держит from = A и одну запись', () => {
    const session = benchSession();
    const b = swapSessionExercise(session, 0, BENCH, BENCH_DB);
    const c = swapSessionExercise(b, 0, BENCH, { id: 'pushup', name: 'Отжимания от пола', muscleGroup: 'chest' });

    expect(c.exercises[0].exerciseName).toBe('Отжимания от пола');
    expect(c.swaps).toHaveLength(1);
    expect(c.swaps?.[0]).toMatchObject({ from: BENCH.name, to: 'Отжимания от пола' });
    // Подходы всё ещё на месте — они писались в это же упражнение дня.
    expect(c.exercises[0].sets).toHaveLength(2);
  });

  it('список замен ограничен: держим последние MAX_SESSION_SWAPS', () => {
    let session = benchSession();
    for (let i = 0; i < MAX_SESSION_SWAPS + 5; i++) {
      session = swapSessionExercise(session, 0, { name: `Плановое ${i}` }, { name: `Замена ${i}` });
    }
    expect(session.swaps).toHaveLength(MAX_SESSION_SWAPS);
    expect(session.swaps?.[0].from).toBe('Плановое 5');
    expect(session.swaps?.[MAX_SESSION_SWAPS - 1].to).toBe(`Замена ${MAX_SESSION_SWAPS + 4}`);
  });
});

describe('revertSessionExercise — «Вернуть исходное»', () => {
  it('возвращает плановое имя/группу/паттерн и снимает запись замены', () => {
    const session = benchSession();
    const swapped = swapSessionExercise(session, 0, BENCH, BENCH_DB);
    expect(isSwapped(swapped, BENCH.name)).toBe(true);

    const reverted = revertSessionExercise(swapped, 0, BENCH);

    expect(reverted.exercises[0]).toMatchObject({
      exerciseName: BENCH.name,
      muscleGroup: 'chest',
      pattern: 'horizontal_push',
    });
    expect(reverted.exercises[0].sets).toHaveLength(2);
    expect(reverted.swaps ?? []).toHaveLength(0);
    expect(isSwapped(reverted, BENCH.name)).toBe(false);
    expect(swapTargetFor(reverted, BENCH.name)).toBeNull();
  });
});

describe('swapTargetFor / isSwapped', () => {
  it('находит замену по плановому имени и не путает чужие', () => {
    const swapped = swapSessionExercise(benchSession(), 0, BENCH, BENCH_DB);
    expect(swapTargetFor(swapped, BENCH.name)?.to).toBe(BENCH_DB.name);
    expect(swapTargetFor(swapped, BENCH_DB.name)).toBeNull();
    expect(isSwapped(swapped, BENCH.name)).toBe(true);
    expect(isSwapped(swapped, 'Приседания со штангой')).toBe(false);
  });
});

describe('битые/пустые входы', () => {
  it('не бросают и не портят сессию', () => {
    const session = benchSession();

    expect(() => swapSessionExercise(null as unknown as WorkoutSession, 0, BENCH, BENCH_DB)).not.toThrow();
    expect(() =>
      swapSessionExercise(
        { ...session, exercises: null as unknown as WorkoutSession['exercises'] },
        0,
        BENCH,
        BENCH_DB,
      ),
    ).not.toThrow();
    expect(swapSessionExercise(session, 0, { name: '' }, BENCH_DB)).toBe(session);
    expect(swapSessionExercise(session, 0, BENCH, { name: '' })).toBe(session);
    expect(swapSessionExercise(session, -1, BENCH, BENCH_DB)).toBe(session);

    expect(() => revertSessionExercise(undefined as unknown as WorkoutSession, 0, BENCH)).not.toThrow();
    expect(revertSessionExercise(session, Number.NaN, BENCH)).toBe(session);
    expect(swapTargetFor(null, BENCH.name)).toBeNull();
    expect(swapTargetFor(session, '')).toBeNull();
    expect(swapTargetFor({ ...session, swaps: 'нет' as unknown as WorkoutSession['swaps'] }, BENCH.name)).toBeNull();
    expect(isSwapped(undefined, BENCH.name)).toBe(false);
  });
});
