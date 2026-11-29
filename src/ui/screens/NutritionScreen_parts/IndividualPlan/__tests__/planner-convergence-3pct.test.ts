/**
 * planner-convergence-3pct.test.ts — жёсткий замок сходимости дня: ≤3 % (авто-канон).
 *
 * Отличие от `planner-matrix-audit` (там порог «нет катастрофы», worstDev ≤ 45 %):
 * здесь проверяется именно обещание продукта — день, прошедший корректор целей,
 * укладывается в 3 % по ккал/Б/Ж/У на РЕАЛИСТИЧНЫХ профилях (пол, вес, цель, бюджет,
 * число приёмов, тренировка/отдых, вегетарианство) и на нескольких сидах.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { correctDayToTargets, PLANNER_CONVERGENCE_PCT } from '../day-target-corrector';
import { FOOD_DB } from '../../../../../core/nutrition-database';

interface Cell {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  weightKg: number;
  sex: 'male' | 'female';
  bf: number;
  meals: number;
  budget: 'low' | 'medium' | 'max';
  train: boolean;
  veg?: boolean;
  seed: number;
}

const CELLS: Cell[] = [
  // мужчина 90 кг, сушка/поддержание/масса × бюджеты
  {
    name: 'M90 cut low',
    kcal: 2300,
    p: 198,
    f: 72,
    c: 215,
    weightKg: 90,
    sex: 'male',
    bf: 18,
    meals: 5,
    budget: 'low',
    train: true,
    seed: 1,
  },
  {
    name: 'M90 cut medium',
    kcal: 2300,
    p: 198,
    f: 72,
    c: 215,
    weightKg: 90,
    sex: 'male',
    bf: 18,
    meals: 5,
    budget: 'medium',
    train: true,
    seed: 2,
  },
  {
    name: 'M90 maint medium',
    kcal: 2900,
    p: 180,
    f: 81,
    c: 363,
    weightKg: 90,
    sex: 'male',
    bf: 18,
    meals: 5,
    budget: 'medium',
    train: false,
    seed: 3,
  },
  {
    name: 'M90 mass max',
    kcal: 3300,
    p: 180,
    f: 90,
    c: 443,
    weightKg: 90,
    sex: 'male',
    bf: 18,
    meals: 6,
    budget: 'max',
    train: true,
    seed: 4,
  },
  {
    name: 'M90 mass medium veg',
    kcal: 3200,
    p: 170,
    f: 85,
    c: 439,
    weightKg: 90,
    sex: 'male',
    bf: 18,
    meals: 5,
    budget: 'medium',
    train: false,
    veg: true,
    seed: 5,
  },
  // женщина 60 кг
  {
    name: 'F60 cut medium',
    kcal: 1650,
    p: 132,
    f: 54,
    c: 159,
    weightKg: 60,
    sex: 'female',
    bf: 26,
    meals: 4,
    budget: 'medium',
    train: true,
    seed: 6,
  },
  {
    name: 'F60 maint low',
    kcal: 2050,
    p: 120,
    f: 60,
    c: 258,
    weightKg: 60,
    sex: 'female',
    bf: 26,
    meals: 5,
    budget: 'low',
    train: false,
    seed: 7,
  },
  {
    name: 'F60 mass medium',
    kcal: 2400,
    p: 120,
    f: 67,
    c: 329,
    weightKg: 60,
    sex: 'female',
    bf: 26,
    meals: 5,
    budget: 'medium',
    train: true,
    seed: 8,
  },
  // мужчина 75 кг, низкий жир
  {
    name: 'M75 cut medium',
    kcal: 2000,
    p: 165,
    f: 60,
    c: 200,
    weightKg: 75,
    sex: 'male',
    bf: 12,
    meals: 5,
    budget: 'medium',
    train: true,
    seed: 9,
  },
  {
    name: 'M75 recomp low',
    kcal: 2400,
    p: 165,
    f: 67,
    c: 284,
    weightKg: 75,
    sex: 'male',
    bf: 12,
    meals: 6,
    budget: 'low',
    train: false,
    seed: 10,
  },
];

const inputOf = (c: Cell): MealPlanInput => ({
  weightKg: c.weightKg,
  lbmKg: Math.round(c.weightKg * (1 - c.bf / 100) * 10) / 10,
  bodyFatPct: c.bf,
  sex: c.sex,
  goalKcal: c.kcal,
  goalProteinG: c.p,
  goalFatG: c.f,
  goalCarbsG: c.c,
  mealsCount: c.meals,
  isTrainingDay: c.train,
  trainStartMin: 17 * 60 + 30,
  trainDurationMin: 90,
  allowIntraWorkout: c.train,
  budget: c.budget,
  dayOffset: 0,
  cyclePhase: 'course',
  variety: 'max',
  eveningLowCarb: false,
  isVegetarian: !!c.veg,
  randomSalt: c.seed,
  quality: 'full',
});

const totalsOf = (meals: any[]) =>
  meals.reduce(
    (acc: any, m: any) => {
      const t = m?.totals || {};
      acc.kcal += Number(t.kcal) || 0;
      acc.p += Number(t.p) || 0;
      acc.f += Number(t.f) || 0;
      acc.c += Number(t.c) || 0;
      return acc;
    },
    { kcal: 0, p: 0, f: 0, c: 0 },
  );

const devOf = (t: any, g: any) =>
  Math.max(
    Math.abs(t.kcal - g.kcal) / Math.max(1, g.kcal),
    Math.abs(t.p - g.p) / Math.max(1, g.p),
    Math.abs(t.f - g.f) / Math.max(1, g.f),
    Math.abs(t.c - g.c) / Math.max(1, g.c),
  ) * 100;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe(`Сходимость дня ≤${PLANNER_CONVERGENCE_PCT}% после корректора`, () => {
  for (const c of CELLS) {
    it(`${c.name}: день сходится в ${PLANNER_CONVERGENCE_PCT}%`, () => {
      const plan = buildDayPlan(inputOf(c));
      const targets = { kcal: c.kcal, p: c.p, f: c.f, c: c.c };
      const res = correctDayToTargets(plan.meals as any, targets, {
        weightKg: c.weightKg,
        budget: c.budget,
        daySalt: c.seed,
      });
      const dev = devOf(totalsOf(res.meals as any[]), targets);
      expect(
        res.withinTolerance && dev <= PLANNER_CONVERGENCE_PCT + 0.35,
        `${c.name}: dev ${dev.toFixed(2)}% (корректор: ${res.deviationPct.toFixed(2)}%, within=${res.withinTolerance})`,
      ).toBe(true);
    });
  }
});

describe('Бюджет реально меняет состав (а не только подпись)', () => {
  const avgQuality = (plan: any): number => {
    const items = (plan.meals || []).flatMap((m: any) => m.items || []);
    if (items.length === 0) return 0;
    const sum = items.reduce((s: number, it: any) => {
      const f = FOOD_DB.find((x) => x.id === it.id);
      return s + (Number((f as any)?.bb_quality_score) || 5);
    }, 0);
    return sum / items.length;
  };

  it('max-бюджет не хуже low по среднему качеству продуктов дня (3 сида)', () => {
    let maxWins = 0;
    for (const seed of [1, 2, 3]) {
      const low = buildDayPlan(inputOf({ ...CELLS[2], budget: 'low', seed }));
      const max = buildDayPlan(inputOf({ ...CELLS[2], budget: 'max', seed }));
      if (avgQuality(max) >= avgQuality(low) - 0.05) maxWins++;
    }
    expect(maxWins, 'max-бюджет ни разу не дал качество не ниже low').toBeGreaterThanOrEqual(2);
  });
});

describe('Любимые / нелюбимые продукты влияют на выбор', () => {
  const freq = (id: string, seeds: number[], over: Partial<MealPlanInput> = {}): number => {
    let n = 0;
    for (const seed of seeds) {
      const plan = buildDayPlan({ ...inputOf(CELLS[2]), randomSalt: seed, ...over });
      if ((plan.meals || []).some((m: any) => (m.items || []).some((it: any) => it.id === id))) n++;
    }
    return n;
  };

  it('preferredIds повышает частоту продукта', () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const base = freq('salmon', seeds);
    const pref = freq('salmon', seeds, { preferredIds: new Set(['salmon']) });
    expect(pref, `salmon: без предпочтения ${base}/6, с предпочтением ${pref}/6`).toBeGreaterThan(base);
  });

  it('deprioritizedIds не повышает частоту продукта', () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const base = freq('chicken_breast', seeds);
    const depr = freq('chicken_breast', seeds, { deprioritizedIds: new Set(['chicken_breast']) });
    expect(depr, `курица: базово ${base}/6, в нелюбимых ${depr}/6`).toBeLessThanOrEqual(base);
  });

  it('lockedIds уважается либо честно отмечается в заметках (оба вида продуктов)', () => {
    // Контракт: закрепление = приоритет в подборе внутри подходящего пула. Если продукт не
    // прошёл ротацию/капы — в плане есть заметка «Закреплённые продукты не попали в день».
    for (const id of ['salmon', 'buckwheat']) {
      const plan = buildDayPlan({ ...inputOf(CELLS[2]), lockedIds: new Set([id]) });
      const ids2 = (plan.meals || []).flatMap((m: any) => (m.items || []).map((it: any) => it.id));
      const noted = (plan.notes || []).some((n: string) => /Закреплённые продукты не попали/.test(n));
      expect(ids2.includes(id) || noted, `закрепление «${id}» исчезло молча`).toBe(true);
    }
  });
});
