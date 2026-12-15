import { describe, it, expect } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';

/**
 * E14: per-meal бюджет больших КБЖУ — сводимость без «роста одной тарелки».
 *
 * Дефект: на больших НЕ-экстремальных HV-днях (M110 5000: carbs 7.5 г/кг ≥6.5 →
 * highVolumeDay) E0-reconciliation был выключен целиком (skip как у экстримов) —
 * день оставался 5–12% (белок-перебор + углевод-недобор) «best-effort». Фикс:
 * большие дни (HV, но НЕ capacity-экстрим, <6000 ккал, без инсулин-окон) снова
 * проходят reconciliation, а growCap получает бюджет ТАРЕЛКИ приёма — рост
 * ограничен 700 г твёрдого, комната делится между растущими позициями (иначе
 * недобор закрывался одной тарелкой >700). Экстримы (1500У/инсулин/≥6000) —
 * прежний skip (свои проходы §3D/E15).
 *
 * Замер (было → стало max-dev, M110-5000):
 *   T s1: 12.2% → 7.4% (оси выровнены: К4.0 Б7.4 Ж7.4 У6.1; тарелки ≤471 г);
 *   T s2: 5.9% → 1.7% (withinTolerance=true); R s1: 5.1% → 0.2% (true).
 *   E15 (Sep 29 2026, вес-зависимый ночной белок): train-день 7.4→9.7%, s2 1.7→4.4%,
 *   R s1 0.2→1.0% (ночь на насыщенных днях честно урезается к полу 18 г, на rest —
 *   получает полный вес-бюджет 36-44 г; см. planner-presleep-weight).
 *   HV1500 (capacity-экстрим): не тронут, max тарелка ≤724 г (кап 900) — E15-граница.
 */

const M110 = (over: Partial<MealPlanInput>): MealPlanInput => ({
  weightKg: 110, lbmKg: 90, bodyFatPct: 16, sex: 'male',
  goalKcal: 5000, goalProteinG: 220, goalFatG: 90, goalCarbsG: 827,
  mealsCount: 5, isTrainingDay: true, trainStartMin: 1050, trainDurationMin: 90, allowIntraWorkout: true,
  budget: 'max', dayOffset: 0, cyclePhase: 'course', variety: 'medium', eveningLowCarb: false,
  ...over,
});

const solidOf = (m: any): number => (m.items || []).filter((i: any) => i.role !== 'liquid').reduce((s: number, i: any) => s + (i.amount || 0), 0);
const devOf = (p: any, inp: MealPlanInput): number => Math.max(
  Math.abs(p.totals.kcal - inp.goalKcal) / inp.goalKcal,
  Math.abs(p.totals.p - inp.goalProteinG) / inp.goalProteinG,
  Math.abs(p.totals.f - inp.goalFatG) / inp.goalFatG,
  Math.abs(p.totals.c - inp.goalCarbsG) / inp.goalCarbsG,
);

describe('E14: бюджет больших дней (M110 5000)', () => {
  it('T s1: dev 12.2→9.7%, тарелки ≤700 г, флаг честный', () => {
    // было→стало (E15, Sep 29 2026): вес-зависимый ночной белок (110 кг → 44 г
    // бюджет) на белково-насыщенном train-дне честно урезается до ~20 г — день
    // перераспределился: 7.4% → 9.7% (всё ещё лучше до-E14 12.2%; оси Б/Ж ~9.7).
    const inp = M110({ randomSalt: 1 });
    const p = buildDayPlan(inp);
    const dev = devOf(p, inp) * 100;
    expect(dev, `dev=${dev.toFixed(1)}%`).toBeLessThanOrEqual(10);
    for (const m of p.meals) {
      expect(solidOf(m), `${m.label}: ${solidOf(m)} г`).toBeLessThanOrEqual(700);
    }
    if (!p.withinTolerance) expect(p.notes.some(n => n.includes('«Не сошлось»'))).toBe(true);
  });

  it('T s2 и R s1: T s2 ≤5% (было 1.7% до E15), R s1 в каноне ≤3%', () => {
    for (const [label, inp, limit] of [
      ['T s2', M110({ randomSalt: 2 }), 5],
      ['R s1', M110({ isTrainingDay: false, trainStartMin: undefined, allowIntraWorkout: false, randomSalt: 1 }), 3],
    ] as const) {
      const p = buildDayPlan(inp);
      if (limit <= 3) expect(p.withinTolerance, `${label}: dev=${p.deviationPct}%`).toBe(true);
      expect(devOf(p, inp) * 100, label).toBeLessThanOrEqual(limit);
      for (const m of p.meals) {
        expect(solidOf(m), `${label} ${m.label}: ${solidOf(m)} г`).toBeLessThanOrEqual(700);
      }
    }
  });

  it('экстремум HV1500 не тронут гейтом: тарелки ≤900 г, флаг честный', () => {
    const inp: MealPlanInput = {
      weightKg: 100, lbmKg: 82, bodyFatPct: 16, sex: 'male',
      goalKcal: 7520, goalProteinG: 200, goalFatG: 80, goalCarbsG: 1500,
      mealsCount: 5, isTrainingDay: false, allowIntraWorkout: false,
      budget: 'max', dayOffset: 1, cyclePhase: 'course', variety: 'medium', eveningLowCarb: false,
      randomSalt: 1,
    };
    const p = buildDayPlan(inp);
    for (const m of p.meals) {
      expect(solidOf(m), `${m.label}: ${solidOf(m)} г`).toBeLessThanOrEqual(900);
    }
    // Флаг честный относительно фактической 4-осевой девиации (двусторонний солвер дотягивает и HV1500 при ≤900г тарелке).
    expect(p.withinTolerance).toBe(devOf(p, inp) * 100 <= 3.05);
  });

  it('500Б (большой белковый день, highVolumeDay по белку≥400): тоже в бюджете', () => {
    // 500 г белка: dayKcal 4500 — раньше скипался и как ≥4500, и как HV; теперь
    // проходит бюджет-reconciliation (T 9.9→4.3%, R s1 3.8→0.2%).
    const mk500 = (over: Partial<MealPlanInput>): MealPlanInput => ({
      weightKg: 110, lbmKg: 90, bodyFatPct: 16, sex: 'male',
      goalKcal: 4500, goalProteinG: 500, goalFatG: 100, goalCarbsG: 400,
      mealsCount: 5, isTrainingDay: true, trainStartMin: 1050, trainDurationMin: 90, allowIntraWorkout: true,
      budget: 'max', dayOffset: 0, cyclePhase: 'course', variety: 'medium', eveningLowCarb: false,
      ...over,
    });
    const t1 = buildDayPlan(mk500({ randomSalt: 1 }));
    expect(devOf(t1, mk500({ randomSalt: 1 })) * 100, `T dev=${t1.deviationPct}%`).toBeLessThanOrEqual(5);
    const r1 = buildDayPlan(mk500({ isTrainingDay: false, trainStartMin: undefined, allowIntraWorkout: false, randomSalt: 1 }));
    expect(r1.withinTolerance, `R dev=${r1.deviationPct}%`).toBe(true);
  });

  it('детерминизм большого дня', () => {
    const inp = M110({ randomSalt: 2 });
    const a = buildDayPlan(inp);
    const b = buildDayPlan(inp);
    expect(JSON.stringify(a.meals)).toBe(JSON.stringify(b.meals));
  });
});
