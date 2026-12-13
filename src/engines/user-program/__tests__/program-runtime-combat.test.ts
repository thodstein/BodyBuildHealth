/**
 * program-runtime-combat.test.ts — контракт runtime для боевого экспорта.
 *
 * Плеер считает упражнение «своим весом» по `isBodyweight` и отказывается писать
 * подход `weightKg<=0` без него. Регулярка по имени не ловила «Мёртвый жук»,
 * «Лодочку», «Щипок блинов» и изометрии шеи — сессию нельзя было завершить.
 * Эти локи держат весь путь: combat plan → UserProgram → runtime payload.
 */
import { describe, it, expect } from 'vitest';
import { buildManualRuntimePayload, type RuntimeBuild } from '../program-runtime';
import { combatPlanToUserProgram } from '../../combat/combat-integration.engine';
import type { CombatExercise, CombatPlan, CombatSession, CombatSet } from '../../combat/combat.types';

const cSet = (weight: number, reps = 8, extra: Partial<CombatSet> = {}): CombatSet => ({
  reps,
  rir: 2,
  weight,
  ...extra,
});

function cExercise(
  id: string,
  name: string,
  group: string,
  workSets: CombatSet[],
  extra: Partial<CombatExercise> = {},
): CombatExercise {
  return {
    id,
    name,
    group,
    pattern: 'isolation',
    role: 'accessory',
    character: 'памп',
    sets: workSets.length,
    reps: '8-10',
    rir: 2,
    weight: workSets[0]?.weight ?? 0,
    workSets,
    ...extra,
  };
}

function cSession(day: number, sessionTag: string, exercises: CombatExercise[]): CombatSession {
  return { day, week: 1, sessionTag, character: 'тяж', exercises, durationMin: 50 };
}

function minimalPlan(sessions: CombatSession[]): CombatPlan {
  const totalSets = sessions.reduce(
    (sum, session) => sum + session.exercises.reduce((count, exercise) => count + exercise.workSets.length, 0),
    0,
  );
  return {
    id: 'cb_runtime_test',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData: [{ week: 1, phase: 'accumulation', sessions, totalSets }],
    rationale: [],
    inputSnapshot: {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: sessions.length,
      bodyweight: 80,
      sex: 'male',
    } as CombatPlan['inputSnapshot'],
  };
}

function expectOk(result: RuntimeBuild): Extract<RuntimeBuild, { ok: true }> {
  if (!result.ok) throw new Error(`ожидался ok, получено: ${result.reason}`);
  return result;
}

describe('combat export → runtime: свой вес', () => {
  it('«Мёртвый жук» помечен isBodyweight, «Жим лёжа» с 80 кг — нет', () => {
    const program = combatPlanToUserProgram(
      minimalPlan([
        cSession(1, 'upper_power', [
          cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5), cSet(72.5, 5)]),
          cExercise('deadbug', 'Мёртвый жук', 'core', [cSet(0, 8), cSet(0, 8), cSet(0, 8)]),
        ]),
      ]),
    );

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercises = result.payload.days[0].exercises;
    const bench = exercises.find((exercise) => exercise.name === 'Жим лёжа')!;
    const deadbug = exercises.find((exercise) => exercise.name === 'Мёртвый жук')!;

    expect(deadbug.isBodyweight).toBe(true);
    expect(bench.isBodyweight ?? false).toBe(false);
  });
});

describe('combat export → runtime: warmupSets', () => {
  it('разминка bench [32.5×8, 47.5×5, 60×3] доезжает до runtime', () => {
    const bench = cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5), cSet(72.5, 5)], {
      role: 'primary',
      character: 'тяж',
      warmupSets: [cSet(32.5, 8), cSet(47.5, 5), cSet(60, 3)],
    });
    const program = combatPlanToUserProgram(minimalPlan([cSession(1, 'upper_power', [bench])]));

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.warmupSets).toHaveLength(3);
    expect(exercise.warmupSets![0]).toEqual({ load: 32.5, reps: 8 });
    expect(exercise.warmupSets![2]).toEqual({ load: 60, reps: 3 });
  });

  it('блок без разминки не получает пустой warmupSets', () => {
    const deadbug = cExercise('deadbug', 'Мёртвый жук', 'core', [cSet(0, 8)]);
    const program = combatPlanToUserProgram(minimalPlan([cSession(1, 'upper_power', [deadbug])]));

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days[0].exercises[0].warmupSets).toBeUndefined();
  });
});

describe('combat export → runtime: день недели и имя', () => {
  it('dayOfWeek = day-1, подпись дня — русская', () => {
    const program = combatPlanToUserProgram(
      minimalPlan([cSession(1, 'upper_power', [cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5)])])]),
    );

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const day = result.payload.days[0];

    expect(day.dayOfWeek).toBe(0);
    expect(day.label).toBe('Нед 1 · Верх · тяж');
    expect(day.exercises[0].name).toBe('Жим лёжа');
  });
});
