/**
 * createFromBuild: суперсеты BB-авто (`supersetGroup/supersetSlot/supersetWith`) и
 * `warmupActivator`/опциональные поля переносятся в редактируемую модель и runtime.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createFromBuild } from '../program-store';
import { buildManualRuntimePayload, type RuntimeBuild } from '../program-runtime';
import { validateProgram } from '../program-store';

function bbExercise(name: string, muscle: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    muscle,
    role: 'primary',
    character: 'тяж',
    sets: 2,
    repsRange: [6, 10],
    rir: 2,
    workSets: [
      { reps: 8, rir: 2, weight: 80 },
      { reps: 8, rir: 2, weight: 80 },
    ],
    ...extra,
  };
}

function syntheticPlan() {
  return {
    pattern: { name: 'Superset test', sessionsPerRotation: 1 },
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            weekOffset: 0,
            character: 'тяж',
            sessionTag: 'Верх',
            exercises: [
              bbExercise('Жим штанги лёжа', 'chest', {
                supersetWith: 'Тяга штанги в наклоне',
                supersetGroup: 101,
                supersetSlot: 0,
                comment: '🔗 Суперсет с «Тяга штанги в наклоне» (антагонист) — A→B, без отдыха',
              }),
              bbExercise('Тяга штанги в наклоне', 'back', {
                supersetWith: 'Жим штанги лёжа',
                supersetGroup: 101,
                supersetSlot: 1,
                comment: '🔗 Суперсет с «Жим штанги лёжа» (антагонист) — AB',
              }),
              bbExercise('Махи на среднюю дельту', 'shoulders', {
                supersetGroup: 202,
                supersetSlot: 0,
                comment: '🔄 Гигант-сет: три движения',
              }),
              bbExercise('Разведения в кроссовере', 'shoulders', {
                supersetGroup: 202,
                supersetSlot: 1,
                comment: '🔄 Гигант-сет: три движения',
              }),
              bbExercise('Жим гантелей сидя', 'shoulders', {
                supersetGroup: 202,
                supersetSlot: 2 as unknown as 0 | 1,
                comment: '🔄 Гигант-сет: три движения',
              }),
              bbExercise('Пуловер на блоке с верёвкой', 'back', {
                role: 'accessory',
                character: 'памп',
                sets: 3,
                workSets: Array.from({ length: 3 }, () => ({ reps: 12, rir: 4, weight: 15, restSeconds: 45 })),
                warmupActivator: true,
                comment: 'Разминка-активация',
              }),
              bbExercise('Подъём гантели на бицепс', 'biceps', {
                role: 'accessory',
                optional: true,
                side: 'left',
                unilateral: true,
                isBodyweight: true,
                progressionRule: '+1 повторение',
              }),
              bbExercise('Обычный блок', 'chest', { role: 'accessory' }),
            ],
          },
        ],
      },
    ],
    volumeTargets: {},
    weeklyVolume: {},
    fatigueReport: [],
    rotationReport: {},
    report: {},
    balanceReport: {},
    validation: { valid: true, issues: [] },
    rotationMuscleVolume: {},
    rationale: [],
  } as any;
}

function expectOk(result: RuntimeBuild): Extract<RuntimeBuild, { ok: true }> {
  if (!result.ok) throw new Error(`ожидался ok, получено: ${result.reason}`);
  return result;
}

beforeEach(() => {
  localStorage.clear();
});

describe('createFromBuild — суперсеты и метаданные BB-плана', () => {
  it('переносит взаимные суперсеты и giant-цепочку по реальным id блоков', () => {
    const program = createFromBuild(syntheticPlan(), {
      title: 'Из сборки',
      goal: 'hypertrophy',
      level: 'intermediate',
    });
    const blocks = program.bb!.weeks[0].sessions[0].blocks;
    const byName = (name: string) => blocks.find((b) => b.exerciseName === name)!;
    const ids = new Set(blocks.map((b) => b.id));

    const bench = byName('Жим штанги лёжа');
    const row = byName('Тяга штанги в наклоне');
    expect(bench.supersetWith).toBe(row.id);
    expect(row.supersetWith).toBe(bench.id);
    expect(bench.supersetKind).toBe('superset');
    expect(row.supersetKind).toBe('superset');
    expect(ids.has(bench.supersetWith!)).toBe(true);
    expect(ids.has(row.supersetWith!)).toBe(true);

    const giant = ['Махи на среднюю дельту', 'Разведения в кроссовере', 'Жим гантелей сидя'].map(byName);
    expect(giant[0].supersetWith).toBe(giant[1].id);
    expect(giant[1].supersetWith).toBe(giant[2].id);
    expect(giant[2].supersetWith).toBe(giant[1].id);
    expect(giant.every((b) => b.supersetKind === 'giant')).toBe(true);
    // Ссылки взаимны/существуют: валидатор не видит сирот и циклов.
    const codes = validateProgram(program).map((issue) => issue.code);
    expect(codes).not.toContain('SUPERSET_ORPHAN');
    expect(codes).not.toContain('SUPERSET_CYCLE');
  });

  it('сохраняет warmupActivator, optional, side/unilateral, isBodyweight и progressionRule', () => {
    const program = createFromBuild(syntheticPlan(), {
      title: 'Из сборки',
      goal: 'hypertrophy',
      level: 'intermediate',
    });
    const blocks = program.bb!.weeks[0].sessions[0].blocks;
    const activator = blocks.find((b) => b.exerciseName === 'Пуловер на блоке с верёвкой')!;
    const optional = blocks.find((b) => b.exerciseName === 'Подъём гантели на бицепс')!;
    const plain = blocks.find((b) => b.exerciseName === 'Обычный блок')!;

    expect(activator.warmupActivator).toBe(true);
    expect(optional.optional).toBe(true);
    expect(optional.side).toBe('left');
    expect(optional.unilateral).toBe(true);
    expect(optional.isBodyweight).toBe(true);
    expect(optional.progressionRule).toBe('+1 повторение');
    expect(plain.supersetWith).toBeUndefined();
    expect(plain.supersetKind).toBeUndefined();
    expect(plain.warmupActivator).toBeUndefined();
  });

  it('runtime получает warmupActivator и суперсет-группы без потери флага', () => {
    const program = createFromBuild(syntheticPlan(), {
      title: 'Из сборки',
      goal: 'hypertrophy',
      level: 'intermediate',
    });

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercises = result.payload.days[0].exercises;
    const activator = exercises.find((exercise) => exercise.name === 'Пуловер на блоке с верёвкой')!;
    const bench = exercises.find((exercise) => exercise.name === 'Жим штанги лёжа')!;
    const row = exercises.find((exercise) => exercise.name === 'Тяга штанги в наклоне')!;
    const giant = ['Махи на среднюю дельту', 'Разведения в кроссовере', 'Жим гантелей сидя'].map((name) =>
      exercises.find((exercise) => exercise.name === name)!,
    );

    expect(activator.warmupActivator).toBe(true);
    expect(bench.supersetGroup).toBe(row.supersetGroup);
    expect(bench.supersetGroup).toBeDefined();
    expect(giant.every((exercise) => exercise.supersetGroup === giant[0].supersetGroup)).toBe(true);
    expect(giant[0].supersetGroup).toBeDefined();
  });

  it('разминочный активатор не считается рабочим объёмом в validateProgram', () => {
    const plan = syntheticPlan();
    plan.weeks[0].sessions[0].exercises = [
      bbExercise('Пуловер на блоке с верёвкой', 'back', {
        role: 'accessory',
        sets: 3,
        workSets: Array.from({ length: 3 }, () => ({ reps: 12, rir: 4, weight: 15, restSeconds: 45 })),
        warmupActivator: true,
      }),
    ];
    const program = createFromBuild(plan, { title: 'Только разминка', goal: 'hypertrophy', level: 'intermediate' });

    const issues = validateProgram(program);
    // Разминочный блок не должен давать ошибок содержимого, а неделя — считаться объёмом.
    expect(issues.filter((issue) => issue.level === 'error')).toEqual([]);
    const result = buildManualRuntimePayload(program, { startDate: '2026-01-05' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('подходами');
  });
});
