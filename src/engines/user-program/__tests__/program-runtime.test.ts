import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank } from '../program-store';
import { availableWeeks, buildManualRuntimePayload, type RuntimeBuild } from '../program-runtime';
import type { UserBlock, UserProgram, UserSet } from '../user-program.types';
import { lmsCycleToSchedule } from '../../lms/lms-to-pl';
import { runtimeDaysToBridgeSessions } from '../../../ui/screens/TrainingScreen_parts/TrainingCalendarTab';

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

describe('buildManualRuntimePayload — ББ', () => {
  it('публикует выбранную неделю: дни, упражнения, подходы и startDate', () => {
    const program = bbProgram();
    const week = program.bb!.weeks[0];
    week.sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }]),
      makeBlock('b2', 'Тяга штанги в наклоне', [{ reps: 10, rir: 3, weight: 80 }], { muscle: 'back' }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days).toHaveLength(week.sessions.length);
    expect(result.payload.days[0].exercises[0].name).toBe('Жим лёжа');
    expect(result.payload.days[0].exercises[0].targetSets[0]).toEqual({ weight: 100, reps: 8, rir: 2 });
    expect(result.payload.startDate).toBe('2026-01-05');
    expect(result.week).toBe(1);
    expect(result.weeks).toBe(1);
    expect(result.payload.days.every((day) => day.weekNumber === 1)).toBe(true);
  });

  it('переносит estimatedMin в durationMin (1..480)', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];
    program.bb!.weeks[0].sessions[0].estimatedMin = 65;

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days[0].durationMin).toBe(65);
    expect(result.payload.days[1].durationMin).toBeUndefined();
  });

  it('AMRAP: reps 0 и исходный текст в notes, число не выдумывается', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 'AMRAP', rir: 1, weight: 60 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].reps).toBe(0);
    expect(exercise.notes).toContain('AMRAP');
  });

  it('pctOf1RM без веса: weight 0 и %1RM в notes', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 5, rir: 2, pctOf1RM: 0.75 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].weight).toBe(0);
    expect(exercise.notes).toContain('75');
    expect(exercise.isBodyweight).toBeUndefined();
  });

  it('взаимный supersetWith → группа 1 и слоты 0/1', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('a', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }], { supersetWith: 'b' }),
      makeBlock('b', 'Тяга штанги в наклоне', [{ reps: 10, rir: 2, weight: 80 }], {
        muscle: 'back',
        supersetWith: 'a',
      }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const [first, second] = result.payload.days[0].exercises;

    expect(first.supersetGroup).toBe(1);
    expect(first.supersetSlot).toBe(0);
    expect(second.supersetGroup).toBe(1);
    expect(second.supersetSlot).toBe(1);
  });

  it('giant-сет из трёх: все три в одной группе (третий не выпадает)', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('a', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }], { supersetWith: 'b' }),
      makeBlock('b', 'Тяга штанги в наклоне', [{ reps: 10, rir: 2, weight: 80 }], {
        muscle: 'back',
        supersetWith: 'c',
      }),
      makeBlock('c', 'Разведения гантелей', [{ reps: 12, rir: 2, weight: 20 }], { supersetWith: 'b' }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const [first, second, third] = result.payload.days[0].exercises;

    expect(first.supersetGroup).toBe(1);
    expect(second.supersetGroup).toBe(1);
    expect(third.supersetGroup).toBe(1);
    // Слот — только подпись: чередуем A/B, группу не рвём.
    expect(third.supersetSlot).toBe(0);
  });

  it('«8-10» — берём 8, но диапазон остаётся в notes', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: '8-10', rir: 2, weight: 60 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].reps).toBe(8);
    expect(exercise.notes).toContain('8-10');
  });

  it('«60 сек» — это холд, а не 60 повторений', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Планка', [{ reps: '60 сек', rir: 2, holdSeconds: 60 }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].reps).toBe(0);
    expect(exercise.notes).toContain('60 сек');
  });

  it('пустая неделя не публикуется — рабочий план не затирается', () => {
    // createBlank('bb') — 4 сессии без единого блока: это валидный черновик,
    // но публиковать его нельзя (иначе в плеер уйдёт пустая тренировка).
    const program = bbProgram();

    const result = buildManualRuntimePayload(program, { startDate: '2026-01-05' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('подходами');
  });

  it('блок-заготовка без имени и нагрузки не публикуется, но именованный остаётся', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      // Такой блок создаёт resizeTrainingSessions для нового дня в делод-неделе.
      makeBlock('draft', '', [{ reps: 15, rir: 4, weight: 0 }]),
      makeBlock('real', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days[0].exercises.map((exercise) => exercise.name)).toEqual(['Жим лёжа']);
  });

  it('opts.today — якорь, когда startDate не задан', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { today: '2026-02-01' }));

    expect(result.payload.startDate).toBe('2026-02-01');
  });

  it('week клампится к доступным неделям', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { week: 6, startDate: '2026-01-05' }));

    expect(result.week).toBe(1);
    expect(result.weeks).toBe(1);
  });
});

describe('buildManualRuntimePayload — G9/G15/G2/G6 структурные поля', () => {
  it('старый подход без новых полей остаётся точной формы { weight, reps, rir }', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const target = result.payload.days[0].exercises[0].targetSets[0];

    // Аддитивный контракт: без hold/velocity/pct лишних ключей быть не должно.
    expect(target).toEqual({ weight: 100, reps: 8, rir: 2 });
  });

  it('holdSeconds → holdSec 1..600 + прежний текст «Холд Nс»', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Планка', [
        { reps: 1, rir: 2, weight: 0, holdSeconds: 45 },
        { reps: 1, rir: 2, weight: 0, holdSeconds: 900 },
        { reps: 1, rir: 2, weight: 0, holdSeconds: 0 },
      ]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets[0].holdSec).toBe(45);
    expect(exercise.targetSets[1].holdSec).toBe(600);
    expect(exercise.targetSets[2].holdSec).toBeUndefined();
    expect(exercise.notes).toContain('Холд 45с');
    expect(exercise.isBodyweight).toBe(true);
  });

  it('velocityMs → targetVelocity (2 знака), вне 0..5 — поля нет', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [
        { reps: 5, rir: 2, weight: 100, velocityMs: 0.83 },
        { reps: 5, rir: 2, weight: 100, velocityMs: 0 },
        { reps: 5, rir: 2, weight: 100, velocityMs: 6 },
      ]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const sets = result.payload.days[0].exercises[0].targetSets;

    expect(sets[0].targetVelocity).toBe(0.83);
    expect(sets[1].targetVelocity).toBeUndefined();
    expect(sets[2].targetVelocity).toBeUndefined();
  });

  it('pctOf1RM → pct (% от 1RM); вес 0 сохраняет «%1RM N» в notes', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 5, rir: 2, weight: 80, pctOf1RM: 0.75 }]),
      makeBlock('b2', 'Присед', [{ reps: 5, rir: 2, pctOf1RM: 0.7 }], { muscle: 'quads' }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const [bench, squat] = result.payload.days[0].exercises;

    expect(bench.targetSets[0].pct).toBe(75);
    // Вес известен — текст «%1RM» не дублируется (обратная совместимость).
    expect(bench.notes).not.toContain('%1RM');
    expect(squat.targetSets[0].pct).toBe(70);
    expect(squat.targetSets[0].weight).toBe(0);
    expect(squat.notes).toContain('%1RM 70');
  });

  it('UserBlock.technique → exercise.technique, note остаётся заметкой', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }], {
        technique: 'Лопатки сведены, ноги в пол',
        note: 'тяжёлая неделя',
      }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.technique).toBe('Лопатки сведены, ноги в пол');
    expect(exercise.notes).toContain('тяжёлая неделя');
    expect(exercise.notes).not.toContain('Лопатки сведены');
  });

  it('session.warmup и session.note → day.warmup/day.note', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];
    program.bb!.weeks[0].sessions[0].warmup = '3 мин пульс + мобилити плеч';
    program.bb!.weeks[0].sessions[0].note = 'делод: RIR выше плана';

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const day = result.payload.days[0];

    expect(day.warmup).toBe('3 мин пульс + мобилити плеч');
    expect(day.note).toBe('делод: RIR выше плана');
    // Без данных полей нет — пустые строки не публикуются.
    expect(result.payload.days[1].warmup).toBeUndefined();
    expect(result.payload.days[1].note).toBeUndefined();
  });
});

describe('buildManualRuntimePayload — дни недели и даты', () => {
  /** ББ-неделя из N сессий с заданным днём недели и рабочими блоками. */
  function bbWeekWithDays(dayOfWeeks: Array<number | undefined>): UserProgram {
    const program = bbProgram();
    const week = program.bb!.weeks[0];
    week.sessions = dayOfWeeks.map((dow, index) => ({
      ...(week.sessions[index] ?? week.sessions[0]),
      id: `s${index + 1}`,
      dayOfWeek: dow,
      blocks: [makeBlock(`b${index + 1}`, 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])],
    }));
    return program;
  }

  it('bb: день недели уходит метаданными, но даты дней не эмитятся', () => {
    // Общий расчёт дня — `pickPlanDayIndex` по якорю и графику профиля; если бы
    // payload писал `day.date`, календарь и плеер начали бы считать по-разному.
    const result = expectOk(buildManualRuntimePayload(bbWeekWithDays([0, 2, 4]), { startDate: '2026-01-07' }));
    const days = result.payload.days;

    expect(days.map((day) => day.dayOfWeek)).toEqual([0, 2, 4]);
    expect(days.every((day) => day.date === undefined)).toBe(true);
    expect(result.payload.startDate).toBe('2026-01-07');
  });

  it('bb без dayOfWeek: день недели не выдумывается, дата не пишется', () => {
    const result = expectOk(
      buildManualRuntimePayload(bbWeekWithDays([undefined, undefined, undefined, undefined]), {
        startDate: '2026-01-05',
      }),
    );
    const days = result.payload.days;

    expect(days.every((day) => day.dayOfWeek === undefined)).toBe(true);
    expect(days.every((day) => day.date === undefined)).toBe(true);
  });

  it('bb: битый dayOfWeek (пустая строка/числовая строка) не превращается в понедельник', () => {
    // legacy/JSON: `Number('') === 0` давал ложный понедельник, `'2'` — среду.
    const program = bbWeekWithDays([undefined, undefined]);
    (program.bb!.weeks[0].sessions[0] as unknown as { dayOfWeek: unknown }).dayOfWeek = '';
    (program.bb!.weeks[0].sessions[1] as unknown as { dayOfWeek: unknown }).dayOfWeek = '2';

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days.every((day) => day.dayOfWeek === undefined)).toBe(true);
  });

  it('custom ПЛ: dayOfWeek дней доходит до payload', () => {
    const program = createBlank('pl');
    const week = program.pl!.customWeeks![0];
    week.days = week.days.slice(0, 2);
    week.days[0].dayOfWeek = 1;
    week.days[1].dayOfWeek = 3;

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days.map((day) => day.dayOfWeek)).toEqual([1, 3]);
    expect(result.payload.days.every((day) => day.date === undefined)).toBe(true);
  });

  it('LMS cycle-01: дни недели из расписания цикла, даты не пишутся', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'cycle-01';
    program.pl!.workMax = { squat: 140, bench: 100, dead: 180 };

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days.length).toBeGreaterThan(0);
    expect(result.payload.days.every((day) => typeof day.dayOfWeek === 'number')).toBe(true);
    expect(result.payload.days.every((day) => day.date === undefined)).toBe(true);
  });
});

describe('buildManualRuntimePayload — ПЛ', () => {
  it('custom ПЛ: sets разворачиваются, вес = workMax × pct с округлением до 2.5 кг', () => {
    const program = createBlank('pl');
    program.pl!.workMax = { squat: 140 };
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Присед',
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
          },
        ],
      },
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.targetSets).toHaveLength(3);
    for (const set of exercise.targetSets) {
      expect(set.weight).toBe(105);
      expect(set.reps).toBe(5);
      expect(set.rir).toBe(2);
    }
  });

  it('не выбрасывает упражнение без имени — данные не теряются', () => {
    const program = createBlank('pl');
    program.pl!.workMax = { squat: 140 };
    program.pl!.customWeeks![0].days[0].exercises[0].sets = [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.days[0].exercises).toHaveLength(1);
    expect(result.payload.days[0].exercises[0].targetSets).toHaveLength(3);
    expect(result.payload.days[0].exercises[0].targetSets[0].weight).toBe(105);
  });

  it('LMS-цикл: публикуется выбранная неделя (week 1 и week 3), а не activeWeek', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'cycle-01';
    program.pl!.workMax = { squat: 140, bench: 100, dead: 180 };
    program.pl!.activeWeek = 1;

    const first = expectOk(buildManualRuntimePayload(program));
    expect(first.week).toBe(1);
    expect(first.weeks).toBe(12);
    expect(first.payload.days.length).toBeGreaterThan(0);

    const third = expectOk(buildManualRuntimePayload(program, { week: 3 }));
    const expected = lmsCycleToSchedule('cycle-01', program.pl!.workMax, {}, 3);

    expect(third.week).toBe(3);
    expect(third.payload.week).toBe(3);
    expect(third.payload.days).toHaveLength(expected.length);
    expect(third.payload.days[0].exercises.map((exercise) => exercise.name)).toEqual(
      expected[0].exercises.map((exercise) => exercise.name),
    );
    expect(third.payload.days[0].exercises[0].targetSets[0].weight).toBe(expected[0].exercises[0].sets[0].weight);
    expect(third.payload.days.every((day) => day.weekNumber === 3)).toBe(true);
  });

  it('PL с протухшим sourceCycleId и customWeeks публикуется по customWeeks (fallback)', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'no-such-cycle';
    program.pl!.customWeeks![0].days[0].exercises[0].sets = [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }];
    expect(availableWeeks(program)).toBe(program.pl!.customWeeks!.length);

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    expect(result.payload.days.length).toBeGreaterThan(0);
  });
});

describe('buildManualRuntimePayload — гейты', () => {
  it('блокирующая ошибка дня (11 упражнений) не публикуется', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = Array.from({ length: 11 }, (_, index) =>
      makeBlock(`b${index}`, `Упражнение ${index + 1}`, [{ reps: 8, rir: 2, weight: 50 }]),
    );

    const result = buildManualRuntimePayload(program, { startDate: '2026-01-05' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('лимит 10');
  });

  it('программа без недель не публикуется', () => {
    const program = bbProgram();
    program.bb!.weeks = [];

    const result = buildManualRuntimePayload(program, { startDate: '2026-01-05' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('нет недель');
  });
});

describe('buildManualRuntimePayload — прочие направления', () => {
  it('arm и combat публикуются со своим track и неделями', () => {
    for (const direction of ['arm', 'combat'] as const) {
      const program = createBlank(direction);
      const body = direction === 'arm' ? program.arm! : program.combat!;
      body.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

      const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

      expect(result.payload.track).toBe(direction);
      expect(result.payload.days).toHaveLength(body.weeks[0].sessions.length);
      expect(result.payload.days[0].exercises[0].name).toBe('Жим лёжа');
    }
  });

  it('hybrid публикует ББ-недели как bb', () => {
    const program = createBlank('hybrid');
    program.hybrid!.bbWeeks = createBlank('bb').bb!.weeks;
    // Длина hybrid задаётся weeksOverride — иначе валидатор блокирует публикацию.
    program.hybrid!.weeksOverride = program.hybrid!.bbWeeks.length;
    program.hybrid!.bbWeeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));

    expect(result.payload.track).toBe('bb');
    expect(result.payload.days[0].exercises[0].name).toBe('Жим лёжа');
  });

  it('LMS без рабочих ПМ: вес 0, %1RM в notes, вес не выдумывается', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'cycle-01';
    program.pl!.workMax = {};

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const firstSet = result.payload.days[0].exercises[0].targetSets[0];
    const exercise = result.payload.days[0].exercises[0];

    expect(firstSet.weight).toBe(0);
    expect(exercise.notes).toMatch(/%1RM \d+/);
  });
});

describe('availableWeeks', () => {
  it('ББ — число недель тела, программа без недель — 0', () => {
    const program = bbProgram();
    expect(availableWeeks(program)).toBe(1);

    program.bb!.weeks.push({ ...program.bb!.weeks[0], week: 2 });
    expect(availableWeeks(program)).toBe(2);

    program.bb!.weeks = [];
    expect(availableWeeks(program)).toBe(0);
  });

  it('ПЛ custom без недель — 0', () => {
    const program = createBlank('pl');
    program.pl!.customWeeks = [];
    expect(availableWeeks(program)).toBe(0);
  });
});

describe('раунд-трип через потребитель he_pl_runtime', () => {
  it('runtimeDaysToBridgeSessions читает payload ручной программы', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { daysPerWeek: 4 } } }));

    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const sessions = runtimeDaysToBridgeSessions(result.payload);

    expect(sessions).not.toBeNull();
    expect(sessions![0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sessions![0].exercises[0].sets[0].plannedRir).toBe(2);
    expect(sessions![0].exercises[0].sets[0].plannedWeight).toBe(100);
  });
});
