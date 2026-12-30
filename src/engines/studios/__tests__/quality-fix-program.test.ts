import { describe, expect, it } from 'vitest';
import type { UserProgram } from '../../user-program/user-program.types';
import { applyFixToUserProgram, fixPlanFromUserProgram } from '../quality-fix-program';
import { buildQualityFixDiff, buildQualityFixQueue, type QualityFix } from '../quality-diff.engine';

function bbSets(n: number): { reps: number; rir: number }[] {
  return Array.from({ length: n }, () => ({ reps: 8, rir: 2 }));
}

function bbWeek(week: number, chestSets: number, backSets: number, deload = false, prefix = `w${week}`): any {
  return {
    week,
    phase: deload ? 'deload' : 'accumulation',
    deload,
    sessions: [
      {
        id: `s1-${prefix}`,
        name: 'День 1 · Грудь',
        blocks: [
          {
            id: `b1-${prefix}`,
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            sets: bbSets(chestSets),
          },
          {
            id: `b2-${prefix}`,
            exerciseName: 'Тяга штанги в наклоне',
            muscle: 'back',
            sets: bbSets(backSets),
          },
        ],
      },
      {
        id: `s2-${prefix}`,
        name: 'День 2 · Ноги',
        blocks: [
          {
            id: `b3-${prefix}`,
            exerciseName: 'Присед со штангой',
            muscle: 'quads',
            sets: bbSets(4),
          },
        ],
      },
    ],
  };
}

function makeBB(): UserProgram {
  return {
    meta: {
      id: 'bb-1',
      title: 'BB тест',
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 2,
      weeks: 2,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      weeks: [bbWeek(1, 3, 4), bbWeek(2, 3, 4)],
    },
  } as unknown as UserProgram;
}

function makePL(): UserProgram {
  const week = (n: number): any => ({
    week: n,
    phase: 'accumulation',
    deload: false,
    days: [
      {
        name: 'День 1 · Ноги',
        exercises: [
          {
            name: 'Присед',
            lift: 'squat',
            muscle: 'quads',
            sets: [
              { pct: 0.75, reps: 5, sets: 3 },
              { pct: 0.85, reps: 3, sets: 2 },
            ],
          },
          {
            name: 'Жим лёжа',
            lift: 'bench',
            muscle: 'chest',
            sets: [{ pct: 0.7, reps: 5, sets: 4 }],
          },
        ],
      },
    ],
  });
  return {
    meta: {
      id: 'pl-1',
      title: 'PL тест',
      author: 'test',
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 2,
      direction: 'pl',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [week(1), week(2)],
    },
  } as unknown as UserProgram;
}

function makeHybrid(): UserProgram {
  return {
    meta: {
      id: 'hy-1',
      title: 'Hybrid тест',
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'hybrid',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    hybrid: {
      direction: 'hybrid',
      plRef: { sourceCycleId: '', sessionIndices: [] },
      bbWeeks: [bbWeek(1, 3, 4)],
      notes: '',
    },
  } as unknown as UserProgram;
}

describe('fixPlanFromUserProgram — проекция недели в FixPlan', () => {
  it('BB: сессии → дни, блоки → упражнения, sets = число подходов', () => {
    const plan = fixPlanFromUserProgram(makeBB(), 'bb');
    expect(plan).not.toBeNull();
    expect(plan!.days).toHaveLength(2);
    expect(plan!.days[0].name).toBe('День 1 · Грудь');
    expect(plan!.days[0].exercises).toEqual([
      { name: 'Жим штанги лёжа', sets: 3, muscle: 'chest' },
      { name: 'Тяга штанги в наклоне', sets: 4, muscle: 'back' },
    ]);
    expect(plan!.days[1].exercises).toEqual([{ name: 'Присед со штангой', sets: 4, muscle: 'quads' }]);
  });

  it('берёт первую не-делод неделю; если весь цикл делод — первую', () => {
    const program = makeBB();
    program.bb!.weeks = [bbWeek(1, 2, 2, true, 'd1'), bbWeek(2, 5, 4, false, 'w2')];
    const plan = fixPlanFromUserProgram(program, 'bb');
    expect(plan!.days[0].exercises[0].sets).toBe(5);

    program.bb!.weeks = [bbWeek(1, 2, 2, true, 'd1'), bbWeek(2, 1, 1, true, 'd2')];
    const allDeload = fixPlanFromUserProgram(program, 'bb');
    expect(allDeload!.days[0].exercises[0].sets).toBe(2);
  });

  it('PL: customWeeks[0] → дни, sets = Σ set.sets, muscle = muscle || lift', () => {
    const plan = fixPlanFromUserProgram(makePL(), 'pl');
    expect(plan).not.toBeNull();
    expect(plan!.days).toHaveLength(1);
    expect(plan!.days[0].name).toBe('День 1 · Ноги');
    expect(plan!.days[0].exercises).toEqual([
      { name: 'Присед', sets: 5, muscle: 'quads' },
      { name: 'Жим лёжа', sets: 4, muscle: 'chest' },
    ]);
  });

  it('hybrid: BB-часть берётся из hybrid.bbWeeks', () => {
    const plan = fixPlanFromUserProgram(makeHybrid(), 'bb');
    expect(plan).not.toBeNull();
    expect(plan!.days[0].exercises[0]).toEqual({ name: 'Жим штанги лёжа', sets: 3, muscle: 'chest' });
  });

  it('нет пригодной недели/упражнений → null', () => {
    expect(fixPlanFromUserProgram(null, 'bb')).toBeNull();
    expect(fixPlanFromUserProgram({ meta: {} } as any, 'bb')).toBeNull();
    expect(fixPlanFromUserProgram({ meta: {}, bb: { weeks: [] } } as any, 'bb')).toBeNull();
    expect(fixPlanFromUserProgram({ meta: {}, pl: { customWeeks: [] } } as any, 'pl')).toBeNull();
    const emptyWeek: any = {
      meta: {},
      bb: { weeks: [{ week: 1, sessions: [{ name: 'Пусто', blocks: [{ exerciseName: 'X', sets: [] }] }] }] },
    };
    expect(fixPlanFromUserProgram(emptyWeek, 'bb')).toBeNull();
  });
});

describe('applyFixToUserProgram — применение правки ко всем неделям', () => {
  it('BB add_sets: +1 подход во всех неделях, исходник не мутируется', () => {
    const program = makeBB();
    const snapshot = JSON.stringify(program);
    const fix: QualityFix = {
      id: 'add_sets:0:Жим штанги лёжа',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: 'мало',
      dayIndex: 0,
      exerciseName: 'Жим штанги лёжа',
      muscle: 'chest',
      setsDelta: 1,
    };
    const next = applyFixToUserProgram(program, fix, 'bb');
    expect(next).not.toBe(program);
    expect(next.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(next.bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(4);
    // другой день и другое упражнение не тронуты
    expect(next.bb!.weeks[0].sessions[1].blocks[0].sets).toHaveLength(4);
    expect(next.bb!.weeks[0].sessions[0].blocks[1].sets).toHaveLength(4);
    expect(JSON.stringify(program)).toBe(snapshot);
  });

  it('BB remove_sets: −1 подход, dayIndex ограничивает день', () => {
    const program = makeBB();
    const fix: QualityFix = {
      id: 'remove_sets:0:Жим штанги лёжа',
      kind: 'remove_sets',
      title: 'Убрать подход',
      reason: 'много',
      dayIndex: 0,
      exerciseName: 'Жим штанги лёжа',
      setsDelta: -1,
    };
    const next = applyFixToUserProgram(program, fix, 'bb');
    expect(next.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(2);
    expect(next.bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(2);
    expect(next.bb!.weeks[0].sessions[0].blocks[1].sets).toHaveLength(4);

    const wrongDay: QualityFix = { ...fix, id: 'x', dayIndex: 1 };
    const same = applyFixToUserProgram(program, wrongDay, 'bb');
    expect(same.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
  });

  it('PL add_sets/remove_sets: меняет Σ set.sets (sets[0].sets) во всех неделях', () => {
    const program = makePL();
    const snapshot = JSON.stringify(program);
    const addFix: QualityFix = {
      id: 'add_sets:0:Присед',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: 'мало',
      dayIndex: 0,
      exerciseName: 'Присед',
      setsDelta: 1,
    };
    const next = applyFixToUserProgram(program, addFix, 'pl');
    const sum = (w: any) => w.days[0].exercises[0].sets.reduce((a: number, s: any) => a + s.sets, 0);
    expect(sum(next.pl!.customWeeks![0])).toBe(6);
    expect(sum(next.pl!.customWeeks![1])).toBe(6);
    expect(next.pl!.customWeeks![0].days[0].exercises[0].sets[0].sets).toBe(4);
    expect(next.pl!.customWeeks![0].days[0].exercises[1].sets[0].sets).toBe(4);
    expect(JSON.stringify(program)).toBe(snapshot);

    const removeFix: QualityFix = { ...addFix, id: 'r', kind: 'remove_sets', setsDelta: -1 };
    const less = applyFixToUserProgram(program, removeFix, 'pl');
    expect(sum(less.pl!.customWeeks![0])).toBe(4);
    expect(sum(less.pl!.customWeeks![1])).toBe(4);
  });

  it('клампы [1, 20]: add на 20 не растёт, remove с 1 не уходит ниже одного (BLOCK_EMPTY_SETS)', () => {
    const bb = makeBB();
    bb.bb!.weeks[0].sessions[0].blocks[0].sets = bbSets(20);
    bb.bb!.weeks[1].sessions[0].blocks[0].sets = bbSets(20);
    const addFix: QualityFix = {
      id: 'add',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Жим штанги лёжа',
      setsDelta: 1,
    };
    const capped = applyFixToUserProgram(bb, addFix, 'bb');
    expect(capped.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(20);
    expect(capped.bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(20);

    bb.bb!.weeks[0].sessions[0].blocks[0].sets = bbSets(1);
    bb.bb!.weeks[1].sessions[0].blocks[0].sets = bbSets(1);
    const removeFix: QualityFix = { ...addFix, id: 'rem', kind: 'remove_sets', setsDelta: -1 };
    const floored = applyFixToUserProgram(bb, removeFix, 'bb');
    expect(floored.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(1);
    expect(floored.bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(1);

    bb.bb!.weeks[0].sessions[0].blocks[0].sets = bbSets(2);
    bb.bb!.weeks[1].sessions[0].blocks[0].sets = bbSets(2);
    const toFloor = applyFixToUserProgram(bb, removeFix, 'bb');
    expect(toFloor.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(1);
    expect(toFloor.bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(1);

    const pl = makePL();
    const plAddFix: QualityFix = { ...addFix, id: 'pl-add', exerciseName: 'Присед' };
    const plRemoveFix: QualityFix = { ...plAddFix, id: 'pl-rem', kind: 'remove_sets', setsDelta: -1 };
    for (const w of pl.pl!.customWeeks!) w.days[0].exercises[0].sets = [{ pct: 0.8, reps: 5, sets: 20 }];
    const plAdd = applyFixToUserProgram(pl, plAddFix, 'pl');
    expect(plAdd.pl!.customWeeks![0].days[0].exercises[0].sets[0].sets).toBe(20);
    for (const w of pl.pl!.customWeeks!) w.days[0].exercises[0].sets = [{ pct: 0.8, reps: 5, sets: 1 }];
    const plRemove = applyFixToUserProgram(pl, plRemoveFix, 'pl');
    expect(plRemove.pl!.customWeeks![0].days[0].exercises[0].sets[0].sets).toBe(1);
    expect(plRemove.pl!.customWeeks![1].days[0].exercises[0].sets[0].sets).toBe(1);

    // 2 подхода, разбитые на два сета: remove упирается в 1, а не в 0
    for (const w of pl.pl!.customWeeks!) {
      w.days[0].exercises[0].sets = [
        { pct: 0.8, reps: 5, sets: 1 },
        { pct: 0.85, reps: 3, sets: 1 },
      ];
    }
    const plToFloor = applyFixToUserProgram(pl, plRemoveFix, 'pl');
    const sumSets = (w: any) => w.days[0].exercises[0].sets.reduce((a: number, s: any) => a + s.sets, 0);
    expect(sumSets(plToFloor.pl!.customWeeks![0])).toBe(1);
    expect(sumSets(plToFloor.pl!.customWeeks![1])).toBe(1);
  });

  it('несериализуемая программа (цикл в данных): глубокая копия не мутирует исходник и не возвращает его же', () => {
    const program = makeBB();
    (program as any).self = program; // JSON.stringify упадёт на циклической ссылке
    const before = program.bb!.weeks[0].sessions[0].blocks[0].sets.length;
    const fix: QualityFix = {
      id: 'add-cycle',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Жим штанги лёжа',
      setsDelta: 1,
    };
    const next = applyFixToUserProgram(program, fix, 'bb');
    expect(next).not.toBe(program);
    expect(next.bb).not.toBe(program.bb);
    expect(next.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(before + 1);
    expect(program.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(before);
    expect((next as any).self).toBe(next);
    expect((program as any).self).toBe(program);
  });

  it('цель не найдена / битая правка → структурная копия без изменений', () => {
    const program = makeBB();
    const missing: QualityFix = {
      id: 'add_sets:0:Нет такого',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Нет такого',
      setsDelta: 1,
    };
    const same = applyFixToUserProgram(program, missing, 'bb');
    expect(same).toEqual(program);
    expect(same).not.toBe(program);
    expect(same.bb).not.toBe(program.bb);

    const badDay: QualityFix = { ...missing, id: 'bad', dayIndex: 99, exerciseName: 'Жим штанги лёжа' };
    expect(applyFixToUserProgram(program, badDay, 'bb')).toEqual(program);

    const move: QualityFix = { id: 'mv', kind: 'move_day', title: 'Перенести', reason: '', dayIndex: 0, to: '1' };
    expect(applyFixToUserProgram(program, move, 'bb')).toEqual(program);

    const plMissing = applyFixToUserProgram(makePL(), missing, 'pl');
    expect(plMissing).toEqual(makePL());
  });

  it('swap меняет имя упражнения во всех неделях (BB и PL)', () => {
    const bb = makeBB();
    const swapFix: QualityFix = {
      id: 'swap:0:Жим штанги лёжа',
      kind: 'swap',
      title: 'Заменить упражнение',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Жим штанги лёжа',
      from: 'Жим штанги лёжа',
      to: 'Жим гантелей лёжа',
    };
    const nextBb = applyFixToUserProgram(bb, swapFix, 'bb');
    expect(nextBb.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим гантелей лёжа');
    expect(nextBb.bb!.weeks[1].sessions[0].blocks[0].exerciseName).toBe('Жим гантелей лёжа');
    expect(nextBb.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);

    const pl = makePL();
    const plSwap: QualityFix = {
      ...swapFix,
      id: 'swap-pl',
      exerciseName: 'Присед',
      from: 'Присед',
      to: 'Присед со штангой',
    };
    const nextPl = applyFixToUserProgram(pl, plSwap, 'pl');
    expect(nextPl.pl!.customWeeks![0].days[0].exercises[0].name).toBe('Присед со штангой');
    expect(nextPl.pl!.customWeeks![1].days[0].exercises[0].name).toBe('Присед со штангой');
  });

  it('round-trip: очередь → apply → fixPlan видит применённую дельту (BB и PL)', () => {
    const bb = makeBB();
    const plan = fixPlanFromUserProgram(bb, 'bb')!;
    const queue = buildQualityFixQueue(plan, [
      { id: 'vol_low_chest', muscle: 'chest', message: 'chest: 3 сетов/нед < MEV (8)' },
    ]);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ kind: 'add_sets', dayIndex: 0, exerciseName: 'Жим штанги лёжа', setsDelta: 1 });
    const diff = buildQualityFixDiff(plan, queue[0]);
    expect(diff.changed).toBe(true);
    expect(diff.lines).toEqual([{ field: 'sets', before: '3', after: '4' }]);

    const next = applyFixToUserProgram(bb, queue[0], 'bb');
    const planNext = fixPlanFromUserProgram(next, 'bb')!;
    expect(planNext.days[0].exercises[0].sets).toBe(4);
    // и дельта совпадает с тем, что показывает applyQualityFix на FixPlan
    expect(plan.days[0].exercises[0].sets).toBe(3);

    const pl = makePL();
    const plPlan = fixPlanFromUserProgram(pl, 'pl')!;
    const plQueue = buildQualityFixQueue(plPlan, [
      { id: 'vol_low_quads', muscle: 'quads', message: 'quads: 5 сетов/нед < MEV (6)' },
    ]);
    expect(plQueue).toHaveLength(1);
    expect(plQueue[0]).toMatchObject({ kind: 'add_sets', dayIndex: 0, exerciseName: 'Присед', setsDelta: 1 });
    const plDiff = buildQualityFixDiff(plPlan, plQueue[0]);
    expect(plDiff.lines).toEqual([{ field: 'sets', before: '5', after: '6' }]);
    const plNext = applyFixToUserProgram(pl, plQueue[0], 'pl');
    const plPlanNext = fixPlanFromUserProgram(plNext, 'pl')!;
    expect(plPlanNext.days[0].exercises[0].sets).toBe(6);
  });
});
