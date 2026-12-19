/**
 * ss-wave21-event-tonnage.test.ts — волна 21 (follow-up F-5):
 * силовой тоннаж в aggregates/plan-history не смешивается с event-сетами (дистанция/время).
 *  - plannedTonnageForExerciseSS: workSets с конечными distanceM>0 / timeCapS>0 исключены
 *    (смешанный набор — только обычные сеты; 0/NaN/Infinity — не event), legacy-фолбэк без
 *    workSets: обычное упражнение считается, упражнение с distanceM/timeCapS>0 → 0;
 *    plannedSetsForExerciseSS не меняется (event-сеты — плановые слоты);
 *  - recomputeWeekTotals: totalSets включает event-сеты, totalTonnage — только силовые;
 *  - buildWeekProgress: event-логи (actualDistanceM/actualTimeSec>0) дают doneSets/madeSets,
 *    но 0 тоннажа; skipped-логика и дедуп не сломаны; plan/logs не мутированы;
 *  - comparePlanWeeks: tonnageKg без event-сетов (sets/reps/topWeightKg как раньше);
 *    comparePlanWeeksActual наследует тоннаж buildWeekProgress.
 */
import { describe, expect, it } from 'vitest';
import {
  plannedSetsForExerciseSS,
  plannedTonnageForExerciseSS,
  recomputeWeekTotals,
} from '../strength-sport-aggregates';
import { buildWeekProgress, comparePlanWeeks, comparePlanWeeksActual } from '../strength-sport-plan-history.engine';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

const PLAN_ID = 'p-ev-tonnage';

function mkSet(weight: number, reps: number, extra: Partial<StrengthSportSet> = {}): StrengthSportSet {
  return { weight, reps, rir: 2, ...extra };
}

function mkEx(id: string, workSets: StrengthSportSet[], over: Record<string, unknown> = {}): StrengthSportExercise {
  return {
    id,
    name: id,
    group: 'strongman',
    pattern: 'carry',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: '1',
    rir: 2,
    weight: workSets[0]?.weight ?? 0,
    workSets,
    ...over,
  } as unknown as StrengthSportExercise;
}

/** Legacy-упражнение без workSets (sets/reps/weight на карточке). */
function legacyEx(over: Record<string, unknown> = {}): StrengthSportExercise {
  return {
    id: 'legacy_strength',
    name: 'Legacy',
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: 3,
    reps: '2',
    rir: 2,
    weight: 100,
    ...over,
  } as unknown as StrengthSportExercise;
}

function mkSession(
  week: number,
  day: number,
  exercises: StrengthSportExercise[],
): StrengthSportWeek['sessions'][number] {
  return {
    day,
    week,
    sessionTag: day === 1 ? 'event_day' : 'strength_day',
    character: 'тяж',
    exercises,
  } as StrengthSportWeek['sessions'][number];
}

function mkWeek(week: number, sessions: StrengthSportWeek['sessions']): StrengthSportWeek {
  return { week, phase: 'accumulation', deload: false, sessions };
}

function mkPlan(weeksData: StrengthSportWeek[], id = PLAN_ID): StrengthSportPlan {
  return {
    id,
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData,
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 2,
      workMax: {},
    },
  } as unknown as StrengthSportPlan;
}

/** Неделя 1: event-упражнения (workSets с distanceM/timeCapS), силовые и legacy-фолбэк. */
function mixedWeek1(): StrengthSportWeek {
  return mkWeek(1, [
    mkSession(1, 1, [
      mkEx('yoke_walk', [mkSet(250, 1, { distanceM: 40, timeCapS: 60 }), mkSet(250, 1, { timeCapS: 60 })]),
      mkEx('snatch', [mkSet(80, 3), mkSet(85, 2)], { group: 'olympic', pattern: 'snatch' }),
      mkEx('mixed_ev', [mkSet(60, 5), mkSet(120, 1, { distanceM: 30 })]),
    ]),
    mkSession(1, 2, [
      mkEx('farmers_walk_heavy', [mkSet(120, 1, { distanceM: 20 })]),
      legacyEx(),
      legacyEx({ id: 'legacy_event_dist', sets: 2, reps: '1', weight: 250, distanceM: 30 }),
      legacyEx({ id: 'legacy_event_time', sets: 4, reps: '3', weight: 50, timeCapS: 60 }),
    ]),
  ]);
}

describe('plannedTonnageForExerciseSS: event-сеты не дают силового тоннажа (F-5)', () => {
  it('workSets с distanceM/timeCapS>0 исключены; смешанный набор — только обычные сеты; сеты/слоты считаются', () => {
    const yoke = mkEx('yoke_walk', [
      mkSet(250, 1, { distanceM: 40, timeCapS: 60 }),
      mkSet(250, 1, { distanceM: 40 }),
      mkSet(250, 1, { timeCapS: 60 }),
    ]);
    expect(plannedTonnageForExerciseSS(yoke)).toBe(0);
    expect(plannedSetsForExerciseSS(yoke)).toBe(3);

    const mixed = mkEx('mixed_ev', [
      mkSet(80, 3),
      mkSet(250, 1, { distanceM: 40 }),
      mkSet(250, 1, { timeCapS: 60 }),
      mkSet(60, 5),
    ]);
    expect(plannedTonnageForExerciseSS(mixed)).toBe(80 * 3 + 60 * 5);
    expect(plannedSetsForExerciseSS(mixed)).toBe(4);

    // Обычное упражнение не изменено; workSets: [] → 0.
    const snatch = mkEx('snatch', [mkSet(80, 3), mkSet(85, 2)]);
    expect(plannedTonnageForExerciseSS(snatch)).toBe(80 * 3 + 85 * 2);
    expect(plannedSetsForExerciseSS(snatch)).toBe(2);
    const empty = mkEx('empty', []);
    expect(plannedTonnageForExerciseSS(empty)).toBe(0);
    expect(plannedSetsForExerciseSS(empty)).toBe(0);
  });

  it('не-конечные/нулевые distanceM/timeCapS не считаются event (сет остаётся силовым)', () => {
    const ex = mkEx('edge', [
      mkSet(80, 2, { distanceM: 0 }),
      mkSet(70, 2, { timeCapS: 0 }),
      mkSet(60, 2, { distanceM: Number.NaN }),
      mkSet(50, 2, { timeCapS: Number.POSITIVE_INFINITY }),
    ]);
    expect(plannedTonnageForExerciseSS(ex)).toBe(80 * 2 + 70 * 2 + 60 * 2 + 50 * 2);
    expect(plannedSetsForExerciseSS(ex)).toBe(4);
  });

  it('legacy-фолбэк без workSets: обычное упражнение считается; с distanceM/timeCapS>0 → 0', () => {
    expect(plannedTonnageForExerciseSS(legacyEx())).toBe(3 * 2 * 100);
    expect(plannedSetsForExerciseSS(legacyEx())).toBe(3);

    const legacyDist = legacyEx({ id: 'farmers_walk_heavy', sets: 2, reps: '1', weight: 250, distanceM: 30 });
    expect(plannedTonnageForExerciseSS(legacyDist)).toBe(0);
    expect(plannedSetsForExerciseSS(legacyDist)).toBe(2);

    const legacyTime = legacyEx({ id: 'timed_carry', sets: 4, reps: '2', weight: 80, timeCapS: 60 });
    expect(plannedTonnageForExerciseSS(legacyTime)).toBe(0);
    expect(plannedSetsForExerciseSS(legacyTime)).toBe(4);

    // Нулевые/не-конечные event-поля на упражнении — обычный legacy-расчёт.
    expect(plannedTonnageForExerciseSS(legacyEx({ distanceM: 0, timeCapS: 0 }))).toBe(3 * 2 * 100);
    expect(plannedTonnageForExerciseSS(legacyEx({ distanceM: Number.NaN }))).toBe(3 * 2 * 100);

    // Не-объекты/битые формы.
    expect(plannedTonnageForExerciseSS(null)).toBe(0);
    expect(plannedTonnageForExerciseSS(undefined)).toBe(0);
    expect(plannedTonnageForExerciseSS([])).toBe(0);
    expect(plannedSetsForExerciseSS(null)).toBe(0);
  });
});

describe('recomputeWeekTotals: totalSets включает event-сеты, totalTonnage — только силовой', () => {
  it('смешанная неделя: event-сеты/legacy-event считаются в totalSets, но не в totalTonnage', () => {
    const wk = mixedWeek1();
    recomputeWeekTotals(wk);
    // Сеты: 2 yoke + 2 snatch + 2 mixed + 1 farmers + 3 legacy + 2 legacyDist + 4 legacyTime = 16.
    expect(wk.totalSets).toBe(16);
    // Тоннаж: snatch 80×3+85×2=410, mixed 60×5=300, legacy 3×2×100=600; event-сеты — 0.
    expect(wk.totalTonnage).toBe(410 + 300 + 600);
  });
});

describe('buildWeekProgress: event-логи — попытки/слоты, но не силовой тоннаж (F-5)', () => {
  function progressPlan(): StrengthSportPlan {
    return mkPlan([
      mixedWeek1(),
      mkWeek(2, [
        mkSession(2, 1, [
          mkEx('snatch', [mkSet(85, 3)], { group: 'olympic', pattern: 'snatch' }),
          mkEx('yoke_walk', [mkSet(260, 1, { distanceM: 45 })]),
        ]),
      ]),
    ]);
  }

  function progressLogs(): Array<Partial<SSessionSetLog>> {
    return [
      // Event-логи (distance/time): закрывают слоты, made, но не тоннаж.
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'yoke_walk',
        setIndex: 0,
        made: true,
        actualWeightKg: 250,
        actualReps: 1,
        actualDistanceM: 40,
        actualTimeSec: 45,
        id: 'y1s0',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'yoke_walk',
        setIndex: 1,
        made: false,
        actualWeightKg: 250,
        actualReps: 1,
        actualTimeSec: 50,
        id: 'y1s1',
      },
      // Силовые логи: входят в тоннаж.
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'snatch',
        setIndex: 0,
        made: true,
        actualWeightKg: 80,
        actualReps: 3,
        id: 'sn1',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'snatch',
        setIndex: 1,
        made: false,
        actualWeightKg: 85,
        actualReps: 2,
        id: 'sn2',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'mixed_ev',
        setIndex: 0,
        made: true,
        actualWeightKg: 60,
        actualReps: 5,
        id: 'mx0',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'mixed_ev',
        setIndex: 1,
        made: true,
        actualWeightKg: 120,
        actualReps: 1,
        actualDistanceM: 30,
        id: 'mx1',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 2,
        exerciseId: 'farmers_walk_heavy',
        setIndex: 0,
        made: true,
        actualWeightKg: 120,
        actualReps: 1,
        actualTimeSec: 30,
        id: 'fw0',
      },
      // Обычные логи дня 2; нулевые distance/time — не event.
      {
        planId: PLAN_ID,
        week: 1,
        day: 2,
        exerciseId: 'legacy_strength',
        setIndex: 0,
        made: true,
        actualWeightKg: 100,
        actualReps: 2,
        id: 'lg0',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 2,
        exerciseId: 'legacy_strength',
        setIndex: 1,
        made: true,
        actualWeightKg: 100,
        actualReps: 1,
        actualDistanceM: 0,
        actualTimeSec: 0,
        id: 'lg1',
      },
      // Skipped закрывает слот, но не попытка/тоннаж (даже с event-полем).
      {
        planId: PLAN_ID,
        week: 1,
        day: 2,
        exerciseId: 'legacy_event_dist',
        setIndex: 0,
        made: true,
        skipped: true,
        actualWeightKg: 250,
        actualReps: 1,
        actualDistanceM: 30,
        id: 'skip0',
      },
      // Неделя 2: силовой snatch + event yoke.
      {
        planId: PLAN_ID,
        week: 2,
        day: 1,
        exerciseId: 'snatch',
        setIndex: 0,
        made: true,
        actualWeightKg: 85,
        actualReps: 3,
        id: 'w2sn',
      },
      {
        planId: PLAN_ID,
        week: 2,
        day: 1,
        exerciseId: 'yoke_walk',
        setIndex: 1,
        made: true,
        actualWeightKg: 260,
        actualReps: 1,
        actualDistanceM: 45,
        actualTimeSec: 38,
        id: 'w2yk',
      },
    ];
  }

  it('planned/done тоннаж без event; doneSets/madeSets/skippedSets включают event; вход не мутирован', () => {
    const plan = progressPlan();
    const logs = progressLogs();
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);

    const prog = buildWeekProgress(plan, logs);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    expect(prog).toHaveLength(2);
    const w1 = prog[0];
    // План: 16 сетов; тоннаж 410 (snatch) + 300 (mixed обычный) + 600 (legacy) = 1310; event — 0.
    expect(w1.plannedSets).toBe(16);
    expect(w1.tonnagePlannedKg).toBe(1310);
    // Факт: 10 закрытых слотов (9 попыток + 1 skipped), 7 made; event-логи в тоннаж не входят.
    expect(w1.doneSets).toBe(10);
    expect(w1.skippedSets).toBe(1);
    expect(w1.madeSets).toBe(7);
    expect(w1.donePct).toBe(63); // round(10/16*100)
    expect(w1.madePct).toBe(78); // round(7/9*100)
    // Силовой тоннаж: 80×3 + 85×2 + 60×5 + 100×2 + 100×1 = 240+170+300+200+100 = 1010.
    expect(w1.tonnageDoneKg).toBe(1010);

    const w2 = prog[1];
    expect(w2.plannedSets).toBe(2);
    expect(w2.tonnagePlannedKg).toBe(255);
    expect(w2.doneSets).toBe(2);
    expect(w2.madeSets).toBe(2);
    expect(w2.skippedSets).toBe(0);
    expect(w2.donePct).toBe(100);
    expect(w2.madePct).toBe(100);
    expect(w2.tonnageDoneKg).toBe(255);

    const cmp = comparePlanWeeksActual(plan, 1, 2, logs);
    expect(cmp.a).toEqual(w1);
    expect(cmp.b).toEqual(w2);
    expect(cmp.deltas).toEqual({
      doneSets: 2 - 10,
      madeSets: 2 - 7,
      donePct: 100 - 63,
      madePct: 100 - 78,
      tonnageDoneKg: 255 - 1010,
    });
  });

  it('неделя только из event-логов: doneSets/madeSets есть, тоннаж 0', () => {
    const plan = mkPlan([
      mkWeek(1, [
        mkSession(1, 1, [mkEx('yoke_walk', [mkSet(250, 1, { distanceM: 40 }), mkSet(250, 1, { timeCapS: 60 })])]),
      ]),
    ]);
    const logs: Array<Partial<SSessionSetLog>> = [
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'yoke_walk',
        setIndex: 0,
        made: true,
        actualWeightKg: 250,
        actualReps: 1,
        actualDistanceM: 40,
        id: 'e0',
      },
      {
        planId: PLAN_ID,
        week: 1,
        day: 1,
        exerciseId: 'yoke_walk',
        setIndex: 1,
        made: true,
        actualWeightKg: 250,
        actualReps: 1,
        actualTimeSec: 55,
        id: 'e1',
      },
    ];
    const [w1] = buildWeekProgress(plan, logs);
    expect(w1.plannedSets).toBe(2);
    expect(w1.tonnagePlannedKg).toBe(0);
    expect(w1.doneSets).toBe(2);
    expect(w1.madeSets).toBe(2);
    expect(w1.tonnageDoneKg).toBe(0);
  });
});

describe('comparePlanWeeks: tonnageKg без event-сетов (F-5)', () => {
  function comparePlan(): StrengthSportPlan {
    return mkPlan([
      mkWeek(1, [
        mkSession(1, 1, [
          mkEx('snatch', [mkSet(80, 3), mkSet(80, 2)], { group: 'olympic', pattern: 'snatch' }),
          mkEx('yoke_walk', [mkSet(250, 1, { distanceM: 40, timeCapS: 60 }), mkSet(260, 1, { timeCapS: 60 })]),
        ]),
      ]),
      mkWeek(2, [
        mkSession(2, 1, [
          mkEx('snatch', [mkSet(85, 3)], { group: 'olympic', pattern: 'snatch' }),
          mkEx('yoke_walk', [mkSet(270, 1, { distanceM: 50 })]),
        ]),
      ]),
    ]);
  }

  it('строки A/B: sets/reps/topWeightKg как раньше, тоннаж — только обычные workSets', () => {
    const plan = comparePlan();
    const before = JSON.stringify(plan);
    const res = comparePlanWeeks(plan, 1, 2);
    expect(JSON.stringify(plan)).toBe(before);

    expect(res.a).toEqual({
      week: 1,
      phase: 'accumulation',
      deload: false,
      taper: false,
      days: 1,
      exercises: 2,
      sets: 4,
      reps: 7,
      tonnageKg: 80 * 3 + 80 * 2,
      topWeightKg: 260,
    });
    expect(res.b).toEqual({
      week: 2,
      phase: 'accumulation',
      deload: false,
      taper: false,
      days: 1,
      exercises: 2,
      sets: 2,
      reps: 4,
      tonnageKg: 85 * 3,
      topWeightKg: 270,
    });
    expect(res.deltas).toEqual({
      sets: -2,
      tonnageKg: 85 * 3 - (80 * 3 + 80 * 2),
      topWeightKg: 10,
    });
  });
});
