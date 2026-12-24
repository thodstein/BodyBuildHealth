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
  s = logSet(s, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
  s = logSet(s, 0, { setNumber: 2, weightKg: 82.5, reps: 6, rpe: 9, rir: 1, notes: '' }).session;
  return s;
}

/** Сессия с упражнением, но БЕЗ записанных подходов. */
function emptyBenchSession(): WorkoutSession {
  let s = startSession('Жим', 1);
  s = addExerciseToSession(s, { id: 'bench_bar', name: BENCH.name, pattern: BENCH.pattern, muscleGroup: 'chest' });
  return s;
}

describe('swapSessionExercise — переименование без потери подходов', () => {
  it('без записанных подходов меняет имя/id/группу на месте', () => {
    const session = emptyBenchSession();
    const next = swapSessionExercise(session, 0, BENCH, BENCH_DB);
    const after = next.exercises[0];

    expect(next.exercises).toHaveLength(1);
    expect(after.exerciseName).toBe('Жим гантелей лёжа');
    expect(after.exerciseId).toBe('bench_db');
    expect(after.muscleGroup).toBe('chest');
    expect(after.sets).toEqual([]);
    // Запись замены — по плановому имени.
    expect(next.swaps).toEqual([expect.objectContaining({ from: BENCH.name, to: BENCH_DB.name })]);
  });

  it('с записанными подходами оставляет их под плановым именем и добавляет замену', () => {
    const session = benchSession();
    const before = session.exercises[0];
    const next = swapSessionExercise(session, 0, BENCH, BENCH_DB);

    // Старое движение не переименовано: 2 подхода и агрегаты остались с ним.
    expect(next.exercises[0]).toMatchObject({
      exerciseName: BENCH.name,
      totalSets: 2,
      totalReps: 14,
      totalVolume: before.totalVolume,
      best1RM: before.best1RM,
    });
    expect(next.exercises[0].sets).toEqual(before.sets);
    // Замена — отдельная запись с нулём подходов.
    const added = next.exercises.find((e) => e.exerciseName === BENCH_DB.name);
    expect(added).toMatchObject({ muscleGroup: 'chest', sets: [] });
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

  it('повторная замена A→B→C: B без подходов переименовывается в C, from = A', () => {
    const split = swapSessionExercise(benchSession(), 0, BENCH, BENCH_DB);
    // Плеер передаёт индекс ТЕКУЩЕЙ записи замены (0 — плановая с подходами).
    const c = swapSessionExercise(split, 1, BENCH, {
      id: 'pushup',
      name: 'Отжимания от пола',
      muscleGroup: 'chest',
    });

    expect(c.exercises).toHaveLength(2);
    expect(c.exercises[0]).toMatchObject({ exerciseName: BENCH.name });
    expect(c.exercises[0].sets).toHaveLength(2);
    expect(c.exercises[1]).toMatchObject({ exerciseName: 'Отжимания от пола', sets: [] });
    expect(c.swaps).toHaveLength(1);
    expect(c.swaps?.[0]).toMatchObject({ from: BENCH.name, to: 'Отжимания от пола' });
  });

  it('список замен ограничен: держим последние MAX_SESSION_SWAPS', () => {
    let session = emptyBenchSession();
    for (let i = 0; i < MAX_SESSION_SWAPS + 5; i++) {
      session = swapSessionExercise(session, 0, { name: `Плановое ${i}` }, { name: `Замена ${i}` });
    }
    expect(session.swaps).toHaveLength(MAX_SESSION_SWAPS);
    expect(session.swaps?.[0].from).toBe('Плановое 5');
    expect(session.swaps?.[MAX_SESSION_SWAPS - 1].to).toBe(`Замена ${MAX_SESSION_SWAPS + 4}`);
  });
});

describe('revertSessionExercise — «Вернуть исходное»', () => {
  it('без подходов на замене возвращает плановое имя/группу/паттерн', () => {
    const swapped = swapSessionExercise(emptyBenchSession(), 0, BENCH, BENCH_DB);
    expect(isSwapped(swapped, BENCH.name)).toBe(true);

    const reverted = revertSessionExercise(swapped, 0, BENCH);

    expect(reverted.exercises).toHaveLength(1);
    expect(reverted.exercises[0]).toMatchObject({
      exerciseName: BENCH.name,
      muscleGroup: 'chest',
      pattern: 'horizontal_push',
    });
    expect(reverted.swaps ?? []).toHaveLength(0);
    expect(isSwapped(reverted, BENCH.name)).toBe(false);
    expect(swapTargetFor(reverted, BENCH.name)).toBeNull();
  });

  it('после разделения снимает пустую запись замены, подходы планового остаются', () => {
    const swapped = swapSessionExercise(benchSession(), 0, BENCH, BENCH_DB);
    expect(swapped.exercises).toHaveLength(2);

    // Плеер передаёт индекс текущей записи замены.
    const reverted = revertSessionExercise(swapped, 1, BENCH);

    expect(reverted.exercises).toHaveLength(1);
    expect(reverted.exercises[0].exerciseName).toBe(BENCH.name);
    expect(reverted.exercises[0].sets).toHaveLength(2);
    expect(reverted.swaps ?? []).toHaveLength(0);
  });

  it('не переименовывает замену, если на ней уже есть подходы', () => {
    const swapped = swapSessionExercise(benchSession(), 0, BENCH, BENCH_DB);
    const withSet = logSet(swapped, 1, { setNumber: 1, weightKg: 30, reps: 10, rpe: 8, rir: 2, notes: '' }).session;

    const reverted = revertSessionExercise(withSet, 1, BENCH);
    // Данные не переатрибутируются: возврат заблокирован.
    expect(reverted).toBe(withSet);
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
