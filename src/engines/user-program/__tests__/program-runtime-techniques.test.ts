/**
 * Контракт runtime: интенсив-техники приходят и массивом `techniques` (редактор),
 * и singular `technique` (legacy/старые планы); setKind и явный restSec=0 не теряются.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank, validateProgram } from '../program-store';
import { buildManualRuntimePayload, type RuntimeBuild } from '../program-runtime';
import type { UserBlock, UserProgram, UserSet } from '../user-program.types';

function makeBlock(id: string, exerciseName: string, sets: UserSet[], extra: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName,
    muscle: 'chest',
    role: 'primary',
    sets,
    ...extra,
  };
}

function expectOk(result: RuntimeBuild): Extract<RuntimeBuild, { ok: true }> {
  if (!result.ok) throw new Error(`ожидался ok, получено: ${result.reason}`);
  return result;
}

function bbProgram(): UserProgram {
  return createBlank('bb');
}

beforeEach(() => {
  localStorage.clear();
});

describe('runtime: техники сета (techniques[] + technique)', () => {
  it('сет только с techniques:[myo_reps] → target.technique = myo_reps (не теряется)', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100, techniques: ['myo_reps'] }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const target = result.payload.days[0].exercises[0].targetSets[0];

    expect(target.technique).toBe('myo_reps');
    expect(target.techniques).toEqual(['myo_reps']);
  });

  it('сет только с technique:rest_pause работает как раньше', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100, technique: 'rest_pause' }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const target = result.payload.days[0].exercises[0].targetSets[0];

    expect(target.technique).toBe('rest_pause');
    expect(target.techniques).toEqual(['rest_pause']);
  });

  it('оба поля не дублируют технику; первая — из techniques[]', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [
        { reps: 8, rir: 2, weight: 100, technique: 'drop_set', techniques: ['drop_set', 'rest_pause'] },
        { reps: 8, rir: 2, weight: 100, technique: 'drop_set', techniques: ['rest_pause'] },
      ]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const sets = result.payload.days[0].exercises[0].targetSets;

    expect(sets[0].techniques).toEqual(['drop_set', 'rest_pause']);
    expect(sets[0].technique).toBe('drop_set');
    expect(sets[1].techniques).toEqual(['rest_pause', 'drop_set']);
    expect(sets[1].technique).toBe('rest_pause');
  });

  it('техника none/пустые значения не попадают в target', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100, technique: 'none', techniques: ['none', ''] as unknown as NonNullable<UserSet['techniques']> }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const target = result.payload.days[0].exercises[0].targetSets[0];

    expect(target.technique).toBeUndefined();
    expect(target.techniques).toBeUndefined();
  });

  it('безымянный блок с техникой только в techniques[] — не пустая заготовка', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', '', [{ reps: 8, rir: 2, weight: 0, techniques: ['myo_reps'] }]),
    ];

    const issues = validateProgram(program);
    expect(issues.map((issue) => issue.code)).toContain('NO_EXERCISE_NAME');
  });

  it('setKind (AMRAP) и warmupActivator/optional/side/unilateral доезжают до runtime', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 0, rir: 0, weight: 60, setKind: 'amrap' }]),
      makeBlock('b2', 'Разминка плеч', [{ reps: 12, rir: 4, weight: 10 }], {
        warmupActivator: true,
        optional: true,
        side: 'left',
        unilateral: true,
        progressionRule: '+2.5 кг',
      }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const [bench, activator] = result.payload.days[0].exercises;

    expect(bench.targetSets[0].setKind).toBe('amrap');
    expect(activator.warmupActivator).toBe(true);
    expect(activator.optional).toBe(true);
    expect(activator.side).toBe('left');
    expect(activator.unilateral).toBe(true);
    expect(activator.progressionRule).toBe('+2.5 кг');
  });

  it('неделя только из разминочного активатора не публикуется как работа', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('act', 'Разминка плеч', [{ reps: 12, rir: 4, weight: 10 }], { warmupActivator: true }),
    ];

    const result = buildManualRuntimePayload(program, { startDate: '2026-01-05' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('подходами');
  });
});

describe('runtime: restSec=0 — явный ноль, а не «не задан»', () => {
  it('сет с restSec:0 → target.restSeconds = 0 и exercise.restSec = 0', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100, restSec: 0 }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].restSeconds).toBe(0);
    expect(exercise.restSec).toBe(0);
  });

  it('сет1=120 / сет2=0 → у сет2 0, у сет1 120', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [
        { reps: 8, rir: 2, weight: 100, restSec: 120 },
        { reps: 8, rir: 2, weight: 100, restSec: 0 },
      ]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].restSeconds).toBe(120);
    expect(exercise.targetSets[1].restSeconds).toBe(0);
    expect(exercise.restSec).toBe(120);
  });

  it('без restSec поле не выдумывается (undefined — плеер применит 90)', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].restSeconds).toBeUndefined();
    expect(exercise.restSec).toBeUndefined();
  });

  it('первый сет без restSec, второй с 0 → упражнение получает явный 0', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [
        { reps: 8, rir: 2, weight: 100 },
        { reps: 8, rir: 2, weight: 100, restSec: 0 },
      ]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.restSec).toBe(0);
  });
});

describe('runtime: выбор недели по полю week с фолбэком на индекс', () => {
  it('custom ПЛ: недели в массиве не по порядку — берём week===1, не неделю 2', () => {
    const program = createBlank('pl');
    program.meta.weeks = 2;
    program.pl!.customWeeks = [
      {
        week: 2,
        phase: 'intensification',
        deload: false,
        days: [
          {
            name: 'Неделя 2',
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.8, reps: 3, sets: 3, rir: 2 }] }],
          },
        ],
      },
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Неделя 1',
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }] }],
          },
        ],
      },
    ];

    const result = expectOk(buildManualRuntimePayload(program, { week: 1, startDate: '2026-01-05' }));

    expect(result.payload.days[0].label).toContain('Неделя 1');
    expect(result.payload.days[0].label).toContain('Нед 1');
  });

  it('legacy-неделя без поля week ищется по индексу', () => {
    const program = bbProgram();
    const week = program.bb!.weeks[0] as any;
    delete week.week;
    week.sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { week: 1, startDate: '2026-01-05' }));
    expect(result.payload.days[0].label).toContain('Нед 1');
  });
});
