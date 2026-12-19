/**
 * ta-plan-history-2026-12.test.ts — чистые функции верхнего уровня плана ТА/стронга:
 * история правок (undo/redo/лимит), сдвиг дат цикла (месяц/год/високосный),
 * прогресс недель по журналу сессий и сравнение недель по workSets.
 */
import { describe, it, expect } from 'vitest';
import {
  buildWeekProgress,
  canRedoPlanHistory,
  canUndoPlanHistory,
  clonePlanSnapshot,
  comparePlanWeeks,
  createPlanHistory,
  planStartDateIso,
  recordPlanHistory,
  redoPlanHistory,
  shiftPlanDates,
  undoPlanHistory,
} from '../strength-sport-plan-history.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

function makePlan(over: Partial<StrengthSportPlan> = {}): StrengthSportPlan {
  return {
    id: 'ss-history-test',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    weeksData: [],
    workMax: { snatch: 80, cleanJerk: 100 },
    rationale: ['тест'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      workMax: { snatch: 80, cleanJerk: 100 },
      startDate: '2028-02-28',
      competitionDate: '2028-03-10',
    },
    ...over,
  };
}

function mkSet(weight: number, reps: number): StrengthSportSet {
  return { weight, reps, rir: 1 };
}

function mkExercise(id: string, sets: StrengthSportSet[]): StrengthSportExercise {
  return {
    id,
    name: id,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: sets.length,
    reps: '5',
    rir: 1,
    weight: sets.reduce((a, s) => (Number.isFinite(Number(s.weight)) ? Math.max(a, Number(s.weight)) : a), 0),
    workSets: sets,
  };
}

function mkSession(
  week: number,
  day: number,
  exercises: StrengthSportExercise[] = [],
  date?: string,
): StrengthSportSession {
  const base: StrengthSportSession = { day, week, sessionTag: 'strength_day', character: 'тяж', exercises };
  return date !== undefined ? { ...base, date } : base;
}

function mkWeek(week: number, over: Partial<StrengthSportWeek> & { taper?: boolean } = {}): StrengthSportWeek {
  const { taper, ...rest } = over;
  const w: any = { week, phase: 'accumulation', sessions: [], ...rest };
  if (taper !== undefined) w.taper = taper;
  return w as StrengthSportWeek;
}

function planWithDates(): StrengthSportPlan {
  return makePlan({
    weeksData: [
      mkWeek(1, {
        sessions: [mkSession(1, 1, [], '2028-02-28'), mkSession(1, 2, [], '2028-03-01')],
      }),
      mkWeek(2, {
        sessions: [mkSession(2, 1), mkSession(2, 2, [], '2028-03-08')],
      }),
    ],
  });
}

describe('SSPlanHistory: create/record/undo/redo', () => {
  it('пустая история: undo/redo недоступны и возвращают null без изменения состояния', () => {
    const h = createPlanHistory();
    expect(h).toEqual({ past: [], future: [] });
    expect(canUndoPlanHistory(h)).toBe(false);
    expect(canRedoPlanHistory(h)).toBe(false);
    const p = makePlan({ id: 'plan-now' });
    const u = undoPlanHistory(h, p);
    expect(u.plan).toBeNull();
    expect(u.state).toEqual({ past: [], future: [] });
    const r = redoPlanHistory(h, p);
    expect(r.plan).toBeNull();
    expect(r.state).toEqual({ past: [], future: [] });
  });

  it('record глубоко клонирует снимок и не мутирует вход; future очищается новой веткой', () => {
    const h0 = createPlanHistory();
    const p0 = makePlan({ id: 'p0', rationale: ['исходный'] });
    const snapshot = JSON.stringify(p0);
    const h1 = recordPlanHistory(h0, p0);
    expect(h0).toEqual({ past: [], future: [] });
    expect(canUndoPlanHistory(h1)).toBe(true);
    expect(h1.past).toHaveLength(1);
    expect(h1.past[0]).toEqual(p0);
    expect(h1.past[0]).not.toBe(p0);
    expect(h1.past[0].weeksData).not.toBe(p0.weeksData);
    // Мутация исходного снимка после записи не меняет копию в истории.
    p0.rationale.push('мутация');
    expect(h1.past[0].rationale).toEqual(['исходный']);
    expect(JSON.parse(snapshot).rationale).toEqual(['исходный']);

    const hWithFuture = { past: h1.past, future: [makePlan({ id: 'old-future' })] };
    const h2 = recordPlanHistory(hWithFuture, makePlan({ id: 'p1' }));
    expect(h2.future).toEqual([]);
    expect(h2.past).toHaveLength(2);
    expect(canRedoPlanHistory(h2)).toBe(false);
  });

  it('undo/redo цепочка: глубокие клоны, порядок past/future, вход не мутируется', () => {
    const p0 = makePlan({ id: 'p0', rationale: ['v0'] });
    const p1 = makePlan({ id: 'p1', rationale: ['v1'] });
    const p2 = makePlan({ id: 'p2', rationale: ['v2'] });
    const p1Snapshot = JSON.stringify(p1);
    const p2Snapshot = JSON.stringify(p2);

    const h1 = recordPlanHistory(createPlanHistory(), p0);
    const h2 = recordPlanHistory(h1, p1);
    expect(h2.past.map((p) => p.id)).toEqual(['p0', 'p1']);

    const u1 = undoPlanHistory(h2, p2);
    expect(u1.plan?.id).toBe('p1');
    expect(u1.plan?.rationale).toEqual(['v1']);
    expect(u1.plan).not.toBe(h2.past[1]);
    expect(u1.state.past.map((p) => p.id)).toEqual(['p0']);
    expect(u1.state.future.map((p) => p.id)).toEqual(['p2']);
    expect(u1.state.future[0]).not.toBe(p2);

    // Мутация возвращённого плана не портит future/исходники.
    u1.plan!.rationale.push('испорчено');
    expect(u1.state.future[0].rationale).toEqual(['v2']);
    expect(p2.rationale).toEqual(['v2']);
    expect(JSON.stringify(p2)).toBe(p2Snapshot);
    expect(JSON.stringify(p1)).toBe(p1Snapshot);
    // Исходное состояние не тронуто.
    expect(h2.past.map((p) => p.id)).toEqual(['p0', 'p1']);
    expect(h2.future).toEqual([]);

    const u2 = undoPlanHistory(u1.state, u1.plan!);
    expect(u2.plan?.id).toBe('p0');
    expect(u2.state.past).toEqual([]);
    expect(u2.state.future.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(canUndoPlanHistory(u2.state)).toBe(false);
    expect(canRedoPlanHistory(u2.state)).toBe(true);

    const r1 = redoPlanHistory(u2.state, u2.plan!);
    expect(r1.plan?.id).toBe('p1');
    expect(r1.state.past.map((p) => p.id)).toEqual(['p0']);
    expect(r1.state.future.map((p) => p.id)).toEqual(['p2']);

    const r2 = redoPlanHistory(r1.state, r1.plan!);
    expect(r2.plan?.id).toBe('p2');
    expect(r2.state.past.map((p) => p.id)).toEqual(['p0', 'p1']);
    expect(r2.state.future).toEqual([]);
    expect(canRedoPlanHistory(r2.state)).toBe(false);

    // Повторный redo на пустом future — null.
    const r3 = redoPlanHistory(r2.state, r2.plan!);
    expect(r3.plan).toBeNull();
    expect(r3.state).toEqual(r2.state);
  });

  it('лимит истории (limit=3) держит только последние снимки и в past, и в future', () => {
    let hist = createPlanHistory();
    for (let i = 1; i <= 5; i++) {
      hist = recordPlanHistory(hist, makePlan({ id: `snap-${i}` }), 3);
    }
    expect(hist.past.map((p) => p.id)).toEqual(['snap-3', 'snap-4', 'snap-5']);
    expect(hist.past).toHaveLength(3);

    let cur = makePlan({ id: 'current' });
    const undone: string[] = [];
    for (let i = 0; i < 4; i++) {
      const res = undoPlanHistory(hist, cur, 3);
      if (!res.plan) break;
      undone.push(res.plan.id);
      hist = res.state;
      cur = res.plan;
    }
    expect(undone).toEqual(['snap-5', 'snap-4', 'snap-3']);
    expect(hist.past).toEqual([]);
    expect(hist.future).toHaveLength(3);
    expect(hist.future.map((p) => p.id)).toEqual(['current', 'snap-5', 'snap-4']);
  });

  it('clonePlanSnapshot: независимая глубокая копия', () => {
    const p = planWithDates();
    const c = clonePlanSnapshot(p);
    expect(c).toEqual(p);
    expect(c).not.toBe(p);
    expect(c.weeksData[0].sessions[0]).not.toBe(p.weeksData[0].sessions[0]);
    c.inputSnapshot!.startDate = '2000-01-01';
    c.weeksData[0].sessions[0].date = '2000-01-02';
    expect(p.inputSnapshot!.startDate).toBe('2028-02-28');
    expect(p.weeksData[0].sessions[0].date).toBe('2028-02-28');
  });
});

describe('planStartDateIso / shiftPlanDates', () => {
  it('planStartDateIso: валидная ISO → строка, отсутствующая/невалидная → null', () => {
    expect(planStartDateIso(planWithDates())).toBe('2028-02-28');
    expect(planStartDateIso(makePlan({ inputSnapshot: undefined }))).toBeNull();
    expect(
      planStartDateIso(makePlan({ inputSnapshot: { ...makePlan().inputSnapshot!, startDate: '2028-02-31' } })),
    ).toBeNull();
    expect(
      planStartDateIso(makePlan({ inputSnapshot: { ...makePlan().inputSnapshot!, startDate: undefined } })),
    ).toBeNull();
    expect(planStartDateIso(null)).toBeNull();
  });

  it('високосный +1: 2028-02-28 → 2028-02-29; competitionDate и даты сессий сдвинуты; отсутствующая дата не выдумана', () => {
    const plan = planWithDates();
    const before = JSON.stringify(plan);
    const shifted = shiftPlanDates(plan, 1);
    expect(shifted).not.toBeNull();
    expect(JSON.stringify(plan)).toBe(before);

    expect(shifted!.inputSnapshot!.startDate).toBe('2028-02-29');
    expect(shifted!.inputSnapshot!.competitionDate).toBe('2028-03-11');
    expect(shifted!.weeksData[0].sessions[0].date).toBe('2028-02-29');
    expect(shifted!.weeksData[0].sessions[1].date).toBe('2028-03-02');
    expect('date' in shifted!.weeksData[1].sessions[0]).toBe(false);
    expect(shifted!.weeksData[1].sessions[1].date).toBe('2028-03-09');
    expect(shifted).not.toBe(plan);
    expect(shifted!.weeksData[0]).not.toBe(plan.weeksData[0]);

    // Мутация результата не задевает исходный план.
    shifted!.inputSnapshot!.startDate = '1999-01-01';
    shifted!.weeksData[0].sessions[0].date = '1999-01-02';
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('переход через границу года +1 и отрицательный сдвиг −7 через месяц', () => {
    const winter = makePlan({
      inputSnapshot: { ...makePlan().inputSnapshot!, startDate: '2026-12-31', competitionDate: '2027-01-05' },
      weeksData: [mkWeek(1, { sessions: [mkSession(1, 1, [], '2026-12-31'), mkSession(1, 2, [], '2027-01-02')] })],
    });
    const plus1 = shiftPlanDates(winter, 1)!;
    expect(plus1.inputSnapshot!.startDate).toBe('2027-01-01');
    expect(plus1.inputSnapshot!.competitionDate).toBe('2027-01-06');
    expect(plus1.weeksData[0].sessions.map((s) => s.date)).toEqual(['2027-01-01', '2027-01-03']);

    const march = makePlan({
      inputSnapshot: { ...makePlan().inputSnapshot!, startDate: '2026-03-01', competitionDate: '2026-03-10' },
      weeksData: [mkWeek(1, { sessions: [mkSession(1, 1, [], '2026-03-01')] })],
    });
    const minus7 = shiftPlanDates(march, -7)!;
    expect(minus7.inputSnapshot!.startDate).toBe('2026-02-22');
    expect(minus7.inputSnapshot!.competitionDate).toBe('2026-03-03');
    expect(minus7.weeksData[0].sessions[0].date).toBe('2026-02-22');
    expect(march.inputSnapshot!.startDate).toBe('2026-03-01');
  });

  it('невалидный competitionDate/session.date не ломают сдвиг и не переписываются', () => {
    const plan = makePlan({
      inputSnapshot: { ...makePlan().inputSnapshot!, startDate: '2026-03-01', competitionDate: 'not-a-date' },
      weeksData: [
        mkWeek(1, {
          sessions: [mkSession(1, 1, [], '2026-02-31'), mkSession(1, 2, [], '2026-03-02')],
        }),
      ],
    });
    const shifted = shiftPlanDates(plan, 1)!;
    expect(shifted.inputSnapshot!.startDate).toBe('2026-03-02');
    expect(shifted.inputSnapshot!.competitionDate).toBe('not-a-date');
    expect(shifted.weeksData[0].sessions[0].date).toBe('2026-02-31');
    expect(shifted.weeksData[0].sessions[1].date).toBe('2026-03-03');
  });

  it('нет/невалидная startDate, дробные/NaN/0/слишком большие days → null', () => {
    const ok = planWithDates();
    expect(shiftPlanDates(ok, 0)).toBeNull();
    expect(shiftPlanDates(ok, 1.5)).toBeNull();
    expect(shiftPlanDates(ok, NaN)).toBeNull();
    expect(shiftPlanDates(ok, Infinity)).toBeNull();
    expect(shiftPlanDates(ok, 367)).toBeNull();
    expect(shiftPlanDates(ok, -367)).toBeNull();
    expect(shiftPlanDates(ok, 366)).not.toBeNull();
    expect(shiftPlanDates(ok, -366)).not.toBeNull();

    expect(shiftPlanDates(makePlan({ inputSnapshot: undefined }), 1)).toBeNull();
    expect(
      shiftPlanDates(makePlan({ inputSnapshot: { ...makePlan().inputSnapshot!, startDate: undefined } }), 1),
    ).toBeNull();
    expect(
      shiftPlanDates(makePlan({ inputSnapshot: { ...makePlan().inputSnapshot!, startDate: '2028-02-31' } }), 1),
    ).toBeNull();
    const before = JSON.stringify(ok);
    expect(shiftPlanDates(ok, 0)).toBeNull();
    expect(JSON.stringify(ok)).toBe(before);
  });
});

describe('buildWeekProgress: прогресс недель по журналу', () => {
  function progressPlan(): StrengthSportPlan {
    return makePlan({
      id: 'plan-progress',
      weeksData: [
        mkWeek(1, {
          phase: 'accumulation',
          sessions: [
            mkSession(1, 1, [mkExercise('exA', [mkSet(100, 5), mkSet(100, 5)])]),
            mkSession(1, 2, [mkExercise('exB', [mkSet(50, 10)])]),
          ],
        }),
        mkWeek(2, {
          phase: 'deload',
          deload: true,
          taper: true,
          sessions: [mkSession(2, 1, [mkExercise('exC', [mkSet(80, 3), mkSet(NaN, 5)])])],
        }),
      ],
    });
  }

  it('пустые логи → 0%, но плановые сеты/тоннаж и флаги недели на месте', () => {
    const plan = progressPlan();
    const before = JSON.stringify(plan);
    const prog = buildWeekProgress(plan, []);
    expect(prog).toHaveLength(2);
    expect(prog[0]).toEqual({
      week: 1,
      phase: 'accumulation',
      deload: false,
      taper: false,
      plannedSets: 3,
      doneSets: 0,
      skippedSets: 0,
      madeSets: 0,
      donePct: 0,
      madePct: 0,
      tonnagePlannedKg: 1500,
      tonnageDoneKg: 0,
    });
    expect(prog[1].week).toBe(2);
    expect(prog[1].phase).toBe('deload');
    expect(prog[1].deload).toBe(true);
    expect(prog[1].taper).toBe(true);
    expect(prog[1].plannedSets).toBe(2);
    expect(prog[1].tonnagePlannedKg).toBe(240); // NaN-вес не входит в тоннаж
    expect(prog[1].doneSets).toBe(0);
    expect(prog[1].donePct).toBe(0);
    expect(prog[1].madePct).toBe(0);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('частичное выполнение, фильтр planId/week, фактический тоннаж и make%', () => {
    const plan = progressPlan();
    const logs: Array<Partial<import('../strength-sport-session-runner.engine').SSessionSetLog>> = [
      {
        planId: 'plan-progress',
        week: 1,
        day: 1,
        exerciseId: 'exA',
        setIndex: 0,
        made: true,
        actualWeightKg: 100,
        actualReps: 5,
        id: 'l1',
      },
      {
        planId: 'plan-progress',
        week: 1,
        day: 1,
        exerciseId: 'exA',
        setIndex: 1,
        made: false,
        actualWeightKg: 90,
        actualReps: 3,
        id: 'l2',
      },
      // Чужие planId/week не должны попасть в неделю 1.
      {
        planId: 'other-plan',
        week: 1,
        day: 1,
        exerciseId: 'exA',
        setIndex: 0,
        made: true,
        actualWeightKg: 200,
        actualReps: 5,
        id: 'x1',
      },
      {
        planId: 'plan-progress',
        week: 99,
        day: 1,
        exerciseId: 'exA',
        setIndex: 0,
        made: true,
        actualWeightKg: 200,
        actualReps: 5,
        id: 'x2',
      },
      // Неделя 2: 3 уникальных сета при плане 2 → clamp 100%.
      {
        planId: 'plan-progress',
        week: 2,
        day: 1,
        exerciseId: 'exC',
        setIndex: 0,
        made: true,
        actualWeightKg: 80,
        actualReps: 3,
        id: 'w2s0',
      },
      {
        planId: 'plan-progress',
        week: 2,
        day: 1,
        exerciseId: 'exC',
        setIndex: 1,
        made: false,
        actualWeightKg: 80,
        actualReps: 2,
        id: 'w2s1',
      },
      {
        planId: 'plan-progress',
        week: 2,
        day: 1,
        exerciseId: 'exC',
        setIndex: 2,
        made: true,
        actualWeightKg: 70,
        actualReps: 1,
        id: 'w2s2',
      },
      // NaN-тоннаж игнорируется (не ломает сумму).
      {
        planId: 'plan-progress',
        week: 2,
        day: 1,
        exerciseId: 'exC',
        setIndex: 0,
        made: true,
        actualWeightKg: NaN,
        actualReps: 5,
        id: 'w2nan',
      },
    ];
    const prog = buildWeekProgress(plan, logs);
    const w1 = prog[0];
    expect(w1.plannedSets).toBe(3);
    expect(w1.doneSets).toBe(2);
    expect(w1.madeSets).toBe(1);
    expect(w1.donePct).toBe(67); // round(2/3*100)
    expect(w1.madePct).toBe(50);
    expect(w1.tonnagePlannedKg).toBe(1500);
    expect(w1.tonnageDoneKg).toBe(770); // 500 + 270

    const w2 = prog[1];
    expect(w2.plannedSets).toBe(2);
    expect(w2.doneSets).toBe(3);
    expect(w2.madeSets).toBe(2); // set0 (made, дубль w2nan тоже made) + set2 (made)
    expect(w2.donePct).toBe(100);
    expect(w2.madePct).toBe(67); // round(2/3*100)
    expect(w2.tonnageDoneKg).toBe(470); // 240 + 160 + 70, NaN-вес пропущен
  });

  it('дедуп по сету/id и clamp >100%', () => {
    const plan = makePlan({
      id: 'plan-dedup',
      weeksData: [
        mkWeek(1, {
          sessions: [mkSession(1, 1, [mkExercise('exA', [mkSet(100, 5), mkSet(100, 5)])])],
        }),
      ],
    });
    const base = { planId: 'plan-dedup', week: 1, day: 1, exerciseId: 'exA', actualWeightKg: 100, actualReps: 5 };
    const logs = [
      { ...base, setIndex: 0, made: true, id: 'same-id' },
      { ...base, setIndex: 0, made: true, id: 'same-id' }, // точный дубль
      { ...base, setIndex: 0, made: true, id: 'other-id-same-set' }, // тот же сет, другой id → один сет
      { ...base, setIndex: 1, made: false, id: 'id-2' },
      { ...base, setIndex: 2, made: true, id: 'id-3' }, // сверх плана
    ];
    const [w1] = buildWeekProgress(plan, logs);
    expect(w1.plannedSets).toBe(2);
    expect(w1.doneSets).toBe(3);
    expect(w1.madeSets).toBe(2);
    expect(w1.donePct).toBe(100);
    expect(w1.madePct).toBe(67);
    // Тоннаж тоже дедуплицирован: 3 уникальных сета × 100×5 = 1500 (а не 5 записей × 500)
    expect(w1.tonnageDoneKg).toBe(1500);
  });
});

describe('comparePlanWeeks: строки A/B и дельты B−A', () => {
  function comparePlan(): StrengthSportPlan {
    return makePlan({
      id: 'plan-compare',
      weeksData: [
        mkWeek(1, {
          phase: 'accumulation',
          sessions: [
            mkSession(1, 1, [mkExercise('exA', [mkSet(100, 5), mkSet(100, 3)]), mkExercise('exB', [mkSet(50, 10)])]),
            mkSession(1, 2, [mkExercise('exC', [mkSet(70, 5)])]),
          ],
        }),
        mkWeek(2, {
          phase: 'peaking',
          taper: true,
          sessions: [mkSession(2, 1, [mkExercise('exD', [mkSet(120, 2), mkSet(110, 3)])])],
        }),
      ],
    });
  }

  it('A и B считаются по workSets, дельты = B − A; план не мутирован', () => {
    const plan = comparePlan();
    const before = JSON.stringify(plan);
    const res = comparePlanWeeks(plan, 1, 2);
    expect(res.a).toEqual({
      week: 1,
      phase: 'accumulation',
      deload: false,
      taper: false,
      days: 2,
      exercises: 3,
      sets: 4,
      reps: 23,
      tonnageKg: 1650,
      topWeightKg: 100,
    });
    expect(res.b).toEqual({
      week: 2,
      phase: 'peaking',
      deload: false,
      taper: true,
      days: 1,
      exercises: 1,
      sets: 2,
      reps: 5,
      tonnageKg: 570,
      topWeightKg: 120,
    });
    expect(res.deltas).toEqual({ sets: -2, tonnageKg: -1080, topWeightKg: 20 });
    expect(JSON.stringify(plan)).toBe(before);

    const rev = comparePlanWeeks(plan, 2, 1);
    expect(rev.deltas).toEqual({ sets: 2, tonnageKg: 1080, topWeightKg: -20 });
  });

  it('несуществующая/невалидная неделя → null соответствующей строки и null дельт', () => {
    const plan = comparePlan();
    const noB = comparePlanWeeks(plan, 1, 99);
    expect(noB.a?.week).toBe(1);
    expect(noB.b).toBeNull();
    expect(noB.deltas).toBeNull();

    const noA = comparePlanWeeks(plan, 42, 2);
    expect(noA.a).toBeNull();
    expect(noA.b?.week).toBe(2);
    expect(noA.deltas).toBeNull();

    const nan = comparePlanWeeks(plan, NaN, 2);
    expect(nan.a).toBeNull();
    expect(nan.b?.week).toBe(2);
    expect(nan.deltas).toBeNull();

    const empty = comparePlanWeeks(makePlan({ weeksData: [] }), 1, 2);
    expect(empty).toEqual({ a: null, b: null, deltas: null });
  });

  it('workSet без reps: reps учитывается как 0, тоннаж не считается, topWeight берётся', () => {
    const plan = makePlan({
      weeksData: [
        mkWeek(1, {
          sessions: [
            mkSession(1, 1, [mkExercise('exNoReps', [{ weight: 40, rir: 1 } as unknown as StrengthSportSet])]),
          ],
        }),
      ],
    });
    const res = comparePlanWeeks(plan, 1, 1);
    expect(res.a).toEqual({
      week: 1,
      phase: 'accumulation',
      deload: false,
      taper: false,
      days: 1,
      exercises: 1,
      sets: 1,
      reps: 0,
      tonnageKg: 0,
      topWeightKg: 40,
    });
    expect(res.deltas).toEqual({ sets: 0, tonnageKg: 0, topWeightKg: 0 });
  });
});
