/**
 * ta-week-compare-actual-2026-12.test.ts — сравнение недель по ФАКТУ журнала (волна 9).
 * Переиспользует buildWeekProgress (те же сеты/made/тоннаж/дедуп, фильтр planId+week);
 * новых порогов/формул нет. Неделя без записей → честные нули, несуществующая → null.
 */
import { describe, it, expect } from 'vitest';
import { buildWeekProgress, comparePlanWeeks, comparePlanWeeksActual } from '../strength-sport-plan-history.engine';
import type { StrengthSportPlan } from '../strength-sport.types';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';

const PLAN_ID = 'ss-compare-actual';

function makePlan(): StrengthSportPlan {
  return {
    id: PLAN_ID,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    patternId: 'test-pattern',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                workSets: [
                  { weight: 80, reps: 3 },
                  { weight: 80, reps: 3 },
                ],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 2,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                workSets: [{ weight: 82.5, reps: 2 }],
              },
            ],
          },
        ],
      },
      {
        week: 3,
        phase: 'intensification',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 3,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                workSets: [
                  { weight: 85, reps: 1 },
                  { weight: 85, reps: 1 },
                  { weight: 85, reps: 1 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      daysPerWeek: 1,
    },
  } as any;
}

function mkLog(over: Partial<SSessionSetLog> = {}): Partial<SSessionSetLog> {
  return {
    planId: PLAN_ID,
    week: 1,
    day: 1,
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ...over,
  };
}

describe('comparePlanWeeksActual: факт журнала по неделям', () => {
  it('пустой журнал → строки с нулями (план известен), дельты нулевые', () => {
    const plan = makePlan();
    const r = comparePlanWeeksActual(plan, 1, 3, []);
    expect(r.a).not.toBeNull();
    expect(r.b).not.toBeNull();
    expect(r.a!.plannedSets).toBe(2);
    expect(r.b!.plannedSets).toBe(3);
    expect(r.a!.doneSets).toBe(0);
    expect(r.b!.doneSets).toBe(0);
    expect(r.a!.madeSets).toBe(0);
    expect(r.a!.tonnageDoneKg).toBe(0);
    expect(r.deltas).toEqual({ doneSets: 0, madeSets: 0, donePct: 0, madePct: 0, tonnageDoneKg: 0 });
  });

  it('факт = buildWeekProgress (сеты/made/проценты/тоннаж), фильтр planId, дедуп, дельты B−A', () => {
    const plan = makePlan();
    const logs: Array<Partial<SSessionSetLog>> = [
      // неделя 1: 2 сета, один промах
      mkLog({ setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      mkLog({ setIndex: 1, actualWeightKg: 80, actualReps: 2, made: false }),
      // неделя 1: дубль того же сета (тот же composite-ключ) — не должен удвоить тоннаж
      mkLog({ setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      // неделя 3: 3 сета, все сделаны, вес 85×1
      mkLog({ week: 3, setIndex: 0, actualWeightKg: 85, actualReps: 1, made: true }),
      mkLog({ week: 3, setIndex: 1, actualWeightKg: 85, actualReps: 1, made: true }),
      mkLog({ week: 3, setIndex: 2, actualWeightKg: 85, actualReps: 1, made: true }),
      // чужой план — игнорируется
      mkLog({ planId: 'other-plan', week: 3, setIndex: 9, actualWeightKg: 200, actualReps: 5, made: true }),
    ];
    const before = JSON.stringify(logs);
    const planBefore = JSON.stringify(plan);
    const progress = buildWeekProgress(plan, logs);
    const p1 = progress.find((x) => x.week === 1)!;
    const p3 = progress.find((x) => x.week === 3)!;
    const r = comparePlanWeeksActual(plan, 1, 3, logs);

    expect(r.a).toEqual(p1);
    expect(r.b).toEqual(p3);
    expect(r.a!.doneSets).toBe(2);
    expect(r.a!.madeSets).toBe(1);
    expect(r.a!.madePct).toBe(50);
    expect(r.a!.donePct).toBe(100);
    expect(r.a!.tonnageDoneKg).toBe(80 * 3 + 80 * 2);
    expect(r.b!.doneSets).toBe(3);
    expect(r.b!.madeSets).toBe(3);
    expect(r.b!.madePct).toBe(100);
    expect(r.b!.tonnageDoneKg).toBe(85 * 3);
    expect(r.deltas).toEqual({
      doneSets: p3.doneSets - p1.doneSets,
      madeSets: p3.madeSets - p1.madeSets,
      donePct: p3.donePct - p1.donePct,
      madePct: p3.madePct - p1.madePct,
      tonnageDoneKg: Math.round((p3.tonnageDoneKg - p1.tonnageDoneKg) * 10) / 10,
    });
    // вход не мутирован
    expect(JSON.stringify(logs)).toBe(before);
    expect(JSON.stringify(plan)).toBe(planBefore);
  });

  it('несуществующая/невалидная неделя → строка null и дельты null', () => {
    const plan = makePlan();
    const logs = [mkLog()];
    expect(comparePlanWeeksActual(plan, 1, 99, logs)).toEqual({
      a: expect.objectContaining({ week: 1 }),
      b: null,
      deltas: null,
    });
    expect(comparePlanWeeksActual(plan, 0, 1, logs)).toEqual({
      a: null,
      b: expect.objectContaining({ week: 1 }),
      deltas: null,
    });
    expect(comparePlanWeeksActual(plan, NaN, 1, logs).a).toBeNull();
    expect(comparePlanWeeksActual(plan, 1, NaN, logs).b).toBeNull();
  });

  it('comparePlanWeeks (план) не изменился и не смешивается с фактом', () => {
    const plan = makePlan();
    const planCmp = comparePlanWeeks(plan, 1, 3);
    const actual = comparePlanWeeksActual(plan, 1, 3, []);
    expect(planCmp.a!.sets).toBe(2);
    expect(planCmp.b!.sets).toBe(3);
    expect(planCmp.deltas!.sets).toBe(1);
    // в фактических строках нет поля plan-sets (только SSWeekProgress-поля)
    expect((actual.a as any).sets).toBeUndefined();
    expect(actual.a!.doneSets).toBe(0);
  });
});
