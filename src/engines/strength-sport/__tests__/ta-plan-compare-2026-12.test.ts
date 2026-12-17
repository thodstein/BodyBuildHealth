/**
 * ta-plan-compare-2026-12.test.ts — Волна 6: сравнение двух планов ТА/стронг
 * (`compareSSPlans` в strength-sport-plan-library.engine): сводки A/B по workSets,
 * дельты B−A, ПМ из workMax (>0), отсутствие мутации/побочных эффектов.
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { compareSSPlans } from '../strength-sport-plan-library.engine';

function manualTotals(plan: any): { sets: number; tonnage: number; top: number } {
  let sets = 0;
  let tonnage = 0;
  let top = 0;
  for (const wk of plan.weeksData || []) {
    for (const s of wk.sessions || []) {
      for (const ex of s.exercises || []) {
        for (const ws of ex.workSets || []) {
          sets += 1;
          if (Number.isFinite(ws.weight) && ws.weight > 0) {
            if (ws.weight > top) top = ws.weight;
            if (Number.isFinite(ws.reps) && ws.reps > 0) tonnage += ws.weight * ws.reps;
          }
        }
      }
    }
  }
  return { sets, tonnage, top };
}

describe('Волна 6: compareSSPlans — реальные сборки buildStrengthSportPlan', () => {
  const planA: any = {
    ...buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      weeks: 4,
      daysPerWeek: 3,
      bodyweight: 80,
      sex: 'male',
      workMax: { snatch: 70, cleanJerk: 90, backSquat: 120 } as any,
    } as any),
    id: 'cmp-a',
    name: 'Мой план A',
  };
  const planB: any = {
    ...buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 4,
      bodyweight: 80,
      sex: 'male',
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 130, deadlift: 170 } as any,
    } as any),
    id: 'cmp-b',
  };

  it('сводки A/B: недели по weeksData, дни из snapshot, сеты/тоннаж/топ-вес по workSets', () => {
    const res = compareSSPlans(planA, planB);
    expect(res.a.id).toBe('cmp-a');
    expect(res.a.name).toBe('Мой план A');
    expect(res.a.mode).toBe('weightlifting');
    expect(res.a.goal).toBe('strength');
    expect(res.a.level).toBe('beginner');
    expect(res.a.weeks).toBe(planA.weeksData.length);
    expect(res.a.weeks).toBe(4);
    expect(res.a.daysPerWeek).toBe(3);

    expect(res.b.id).toBe('cmp-b');
    // Имя не задано → авто-имя (режим/недели/уровень), не пустое.
    expect(res.b.name).toContain('ТА/стронг');
    expect(res.b.name).toContain('Тяжёлая атлетика');
    expect(res.b.name).toContain('6 нед');
    expect(res.b.level).toBe('intermediate');
    expect(res.b.weeks).toBe(planB.weeksData.length);
    expect(res.b.weeks).toBe(6);
    expect(res.b.daysPerWeek).toBe(4);

    const manA = manualTotals(planA);
    const manB = manualTotals(planB);
    expect(res.a.totalSets).toBe(manA.sets);
    expect(res.a.totalTonnageKg).toBe(manA.tonnage);
    expect(res.a.topWeightKg).toBe(manA.top);
    expect(res.b.totalSets).toBe(manB.sets);
    expect(res.b.totalTonnageKg).toBe(manB.tonnage);
    expect(res.b.topWeightKg).toBe(manB.top);
    expect(res.a.totalSets).toBeGreaterThan(0);
    expect(res.a.totalTonnageKg).toBeGreaterThan(0);
    expect(res.b.totalSets).toBeGreaterThan(res.a.totalSets);
  });

  it('keyPm из workMax (>0) и дельты B−A; отсутствующая с одной стороны ПМ → undefined', () => {
    const res = compareSSPlans(planA, planB);
    expect(res.a.keyPm).toEqual({ snatch: 70, cleanJerk: 90, backSquat: 120 });
    expect(res.a.keyPm.deadlift).toBeUndefined();
    expect(res.b.keyPm).toEqual({ snatch: 80, cleanJerk: 100, backSquat: 130, deadlift: 170 });

    expect(res.delta.weeks).toBe(res.b.weeks - res.a.weeks);
    expect(res.delta.weeks).toBe(2);
    expect(res.delta.totalSets).toBe(res.b.totalSets - res.a.totalSets);
    expect(res.delta.totalTonnageKg).toBeCloseTo(res.b.totalTonnageKg - res.a.totalTonnageKg, 6);
    expect(res.delta.topWeightKg).toBe(res.b.topWeightKg - res.a.topWeightKg);

    expect(res.delta.snatch).toBe(10);
    expect(res.delta.cleanJerk).toBe(10);
    expect(res.delta.backSquat).toBe(10);
    // В плане A нет deadlift >0 → дельта не выдумывается.
    expect(res.delta.deadlift).toBeUndefined();
  });

  it('не мутирует входы, детерминирован (повторный вызов равен)', () => {
    const snapA = JSON.stringify(planA);
    const snapB = JSON.stringify(planB);
    const r1 = compareSSPlans(planA, planB);
    const r2 = compareSSPlans(planA, planB);
    expect(JSON.stringify(planA)).toBe(snapA);
    expect(JSON.stringify(planB)).toBe(snapB);
    expect(r2).toEqual(r1);
  });
});

describe('Волна 6: compareSSPlans — пустые/частичные/мусорные данные', () => {
  const emptyA: any = {
    id: 'empty-a',
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    patternId: '',
    weeksData: [],
    workMax: { yokeWalk: 220 },
    rationale: [],
  };
  const emptyB: any = {
    id: 'empty-b',
    mode: 'weightlifting',
    goal: 'peaking',
    level: 'advanced',
    weeks: 5,
    patternId: '',
    weeksData: [],
    workMax: { snatch: 80 },
    rationale: [],
    inputSnapshot: {
      mode: 'hybrid',
      goal: 'strength',
      level: 'beginner',
      daysPerWeek: 4,
      cycleId: 'ss-ta-general-8',
    },
  };

  it('пустые weeksData: недели из plan.weeks, сеты/тоннаж/топ = 0, PM-дельта undefined', () => {
    const res = compareSSPlans(emptyA, emptyB);
    expect(res.a.weeks).toBe(3);
    expect(res.b.weeks).toBe(5);
    expect(res.delta.weeks).toBe(2);
    expect(res.a.totalSets).toBe(0);
    expect(res.a.totalTonnageKg).toBe(0);
    expect(res.a.topWeightKg).toBe(0);
    expect(res.delta.totalSets).toBe(0);
    expect(res.delta.totalTonnageKg).toBe(0);
    expect(res.delta.topWeightKg).toBe(0);

    // mode/goal/level — из плана (приоритетнее snapshot); cycleId/daysPerWeek — из snapshot.
    expect(res.a.mode).toBe('strongman');
    expect(res.b.mode).toBe('weightlifting');
    expect(res.b.goal).toBe('peaking');
    expect(res.b.level).toBe('advanced');
    expect(res.b.cycleId).toBe('ss-ta-general-8');
    expect(res.b.daysPerWeek).toBe(4);
    expect(res.a.cycleId).toBeUndefined();
    expect(res.a.daysPerWeek).toBe(0);

    expect(res.a.keyPm).toEqual({});
    expect(res.b.keyPm).toEqual({ snatch: 80 });
    expect(res.delta.snatch).toBeUndefined();
    expect(res.delta.cleanJerk).toBeUndefined();
    expect(res.delta.backSquat).toBeUndefined();
    expect(res.delta.deadlift).toBeUndefined();

    // Нет имени → авто-имя (режим/недели/уровень).
    expect(res.a.name).toContain('Силовой экстрим');
    expect(res.a.name).toContain('3 нед');
    expect(res.b.name).toContain('5 нед');
  });

  it('нулевые/нечисловые веса и reps не раздувают тоннаж/топ; пустые записи не падают', () => {
    const a: any = {
      id: 'zero-a',
      mode: 'weightlifting',
      weeks: 1,
      workMax: { snatch: 0, cleanJerk: -5, backSquat: '120' },
      weeksData: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  workSets: [
                    { weight: 0, reps: 5 },
                    { weight: 100, reps: 0 },
                    { weight: 80, reps: 3 },
                  ],
                },
                { workSets: [null, { weight: NaN, reps: 5 }] },
              ],
            },
          ],
        },
      ],
    };
    const b: any = { id: 'zero-b', mode: 'weightlifting', weeks: 1, weeksData: [], workMax: {} };
    const res = compareSSPlans(a, b);
    expect(res.a.totalSets).toBe(4);
    expect(res.a.topWeightKg).toBe(100);
    expect(res.a.totalTonnageKg).toBe(240);
    expect(res.a.keyPm).toEqual({});
    expect(res.b.totalSets).toBe(0);
    expect(res.delta.topWeightKg).toBe(-100);
    expect(res.delta.totalTonnageKg).toBe(-240);
  });

  it('мусорные входы (null/{}): не бросает, отдаёт нули', () => {
    expect(() => compareSSPlans({} as any, null as any)).not.toThrow();
    const res = compareSSPlans({} as any, null as any);
    expect(res.a.weeks).toBe(0);
    expect(res.a.totalSets).toBe(0);
    expect(res.b.keyPm).toEqual({});
    expect(res.a.mode).toBe('weightlifting');
    expect(res.delta.weeks).toBe(0);
    expect(res.delta.snatch).toBeUndefined();
  });
});
