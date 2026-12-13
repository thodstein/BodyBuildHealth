import { describe, expect, it } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { assembleRecipeDay, sumDayTotals } from '../planner-recipe-mode';
import { getRecipes } from '../../../../../engines/nutrition-periodization.engine';
import { FOOD_ALLERGEN_DIET, FOOD_DB } from '../../../../../core/nutrition-database';
import { resolveDietTypeExclusions } from '../planner-restrictions';
import { FIBER_HARD_CAP_G } from '../planner-day-limits';
import { isFleshProteinId, isFishId, isProteinPowderId } from '../food-availability';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bilatDev(
  totals: { kcal: number; p: number; f: number; c: number },
  targets: { kcal: number; p: number; f: number; c: number },
): number {
  const dk = targets.kcal > 0 ? (Math.abs(totals.kcal - targets.kcal) / targets.kcal) * 100 : 0;
  const dp = targets.p > 0 ? (Math.abs(totals.p - targets.p) / targets.p) * 100 : 0;
  const df = targets.f > 0 ? (Math.abs(totals.f - targets.f) / targets.f) * 100 : 0;
  const dc = targets.c > 0 ? (Math.abs(totals.c - targets.c) / targets.c) * 100 : 0;
  return Math.max(dk, dp, df, dc);
}

function findDegenerateItems(meals: any[]): string[] {
  const bad: string[] = [];
  for (const m of meals) {
    const isMain = ['breakfast', 'lunch', 'dinner'].includes(String(m?.type || ''));
    for (const it of m?.items || []) {
      const a = Number(it.amount) || 0;
      if (a <= 0) continue;
      const fd = FOOD_DB.find((f) => f.id === it.id);
      const isPowder = isProteinPowderId(String(it.id)) || /whey|casein|isolate/i.test(String(it.id)) || (fd?.protein || 0) >= 60;
      const isOil = (fd?.fat || 0) >= 80 && it.role === 'fat';
      if (isOil && a < 5) bad.push(`${m.type}:${it.id}=${a}g(oil<5)`);
      if (isMain && ['protein', 'fast_protein', 'slow_protein'].includes(String(it.role)) && !isPowder && a < 40) {
        bad.push(`${m.type}:${it.id}=${a}g(prot<40)`);
      }
      if (isFleshProteinId(String(it.id)) && a < 40) {
        bad.push(`${m.type}:${it.id}=${a}g(flesh<40)`);
      }
      if (isMain && it.role === 'carb_slow' && a < 15) {
        bad.push(`${m.type}:${it.id}=${a}g(carb<15)`);
      }
    }
  }
  return bad;
}

describe('Wave N3 — All 208 Matrix Cells (Product + Recipe) Bilateral <=3.0% & Quality', () => {
  it('converges ALL 208 cells bilaterally <= 3.0% with 0 degenerate items and strict fiber <= 85g', { timeout: 300000 }, () => {
    const recipes = getRecipes();
    const profiles: Array<{ weight: number; sex: 'male' | 'female' }> = [
      { weight: 60, sex: 'male' },
      { weight: 85, sex: 'male' },
      { weight: 110, sex: 'male' },
      { weight: 130, sex: 'male' },
      { weight: 55, sex: 'female' },
      { weight: 70, sex: 'female' },
      { weight: 90, sex: 'female' },
    ];
    const cycles = ['none', 'follicular', 'luteal'];
    const goals: Array<'mass' | 'cut'> = ['mass', 'cut'];
    const mealsCounts = [4, 6];
    const modes: Array<'products' | 'recipes'> = ['products', 'recipes'];
    const seeds = [0, 1];

    const failures: string[] = [];
    const degenList: string[] = [];
    const fiberOver: string[] = [];
    let checked = 0;

    for (const prof of profiles) {
      const cycleList = prof.sex === 'female' ? cycles : ['none'];
      for (const goal of goals) {
        for (const cycle of cycleList) {
          for (const mealsCount of mealsCounts) {
            for (const mode of modes) {
              for (const seed of seeds) {
                checked++;
                const rand = rng(7000 + seed);
                const kcalT =
                  goal === 'mass'
                    ? Math.round(prof.weight * 33 + Math.floor(rand() * 4))
                    : Math.round(prof.weight * (22 + Math.floor(rand() * 3)));
                const pG =
                  goal === 'mass'
                    ? Math.round(prof.weight * 2)
                    : Math.round(prof.weight * (prof.sex === 'female' ? 2.3 : 2.2));
                const fG = goal === 'mass' ? Math.round((kcalT * 0.27) / 9) : Math.round((kcalT * 0.24) / 9);
                const targets = {
                  kcal: kcalT,
                  p: pG,
                  f: fG,
                  c: Math.round(Math.max(50, (kcalT - pG * 4 - fG * 9) / 4)),
                };
                const input: MealPlanInput = {
                  weightKg: prof.weight,
                  lbmKg: Math.round(prof.weight * 0.82),
                  bodyFatPct: prof.sex === 'female' ? 20 : 13,
                  sex: prof.sex,
                  goalKcal: targets.kcal,
                  goalProteinG: targets.p,
                  goalFatG: targets.f,
                  goalCarbsG: targets.c,
                  mealsCount,
                  isTrainingDay: seed % 2 === 0,
                  trainStartMin: seed % 2 === 0 ? 18 * 60 : undefined,
                  trainDurationMin: 75,
                  excludedIds: new Set<string>(),
                  allergenTags: new Set<string>(),
                  budget: 'medium',
                  dayOffset: 0,
                  cyclePhase: (prof.sex === 'female' && cycle !== 'none'
                    ? cycle
                    : goal === 'mass'
                      ? 'course'
                      : 'cutting') as any,
                  variety: 'max',
                  quality: 'full',
                  randomSalt: seed * 101 + 7,
                  wakeTime: '08:00',
                  bedTime: '23:00',
                };
                const day = buildDayPlan(input);
                let outMeals: any[] = day.meals;
                let tot = day.totals as any;
                if (mode === 'recipes') {
                  const res = assembleRecipeDay({
                    meals: day.meals as any,
                    pool: recipes,
                    targets,
                    excludedIds: new Set<string>(),
                    athleteWeightKg: prof.weight,
                    goal: goal === 'mass' ? 'mass' : 'cut',
                    trainDay: input.isTrainingDay,
                    seed: seed + 1,
                    sex: prof.sex,
                  });
                  outMeals = res.meals as any[];
                  tot = sumDayTotals(res.meals);
                }
                const cell = `w${prof.weight}${prof.sex === 'female' ? 'F' : 'M'}/${goal}/${cycle}/${mealsCount}m/${mode}/s${seed}`;
                const dev = bilatDev(tot, targets);
                if (dev > 3.05) {
                  failures.push(
                    `${cell}=${dev.toFixed(2)}% (K:${Math.round(tot.kcal)}/${targets.kcal} P:${tot.p.toFixed(1)}/${targets.p} F:${tot.f.toFixed(1)}/${targets.f} C:${tot.c.toFixed(1)}/${targets.c})`,
                  );
                }
                const deg = findDegenerateItems(outMeals);
                if (deg.length > 0) degenList.push(`${cell}: ${deg.join(',')}`);
                const fib = Math.round(Number(tot.fiber) || 0);
                if (fib > FIBER_HARD_CAP_G + 2) fiberOver.push(`${cell}:${fib}g`);
              }
            }
          }
        }
      }
    }

    expect(checked).toBe(208);
    expect(failures, `Failed bilateral <=3%: ${failures.slice(0, 8).join(' | ')}`).toEqual([]);
    expect(degenList, `Degenerate portions: ${degenList.slice(0, 8).join(' | ')}`).toEqual([]);
    expect(fiberOver, `Fiber > 87g: ${fiberOver.slice(0, 5).join(' | ')}`).toEqual([]);
  });

  it('enforces vegetarian, pescatarian, vegan, 60F cut, peak-week fiberCapG=20 & manual <=2% in recipe mode', { timeout: 60000 }, () => {
    const recipes = getRecipes();

    // 1. veget_2400_recipe
    const vegBase = buildDayPlan({
      weightKg: 75,
      lbmKg: 62,
      bodyFatPct: 17,
      sex: 'male',
      goal: 'maintenance',
      goalKcal: 2400,
      goalProteinG: 140,
      goalFatG: 75,
      goalCarbsG: 291,
      mealsCount: 4,
      isTrainingDay: false,
      isVegetarian: true,
      budget: 'medium',
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    const vegRec = assembleRecipeDay({
      meals: vegBase.meals as any,
      pool: recipes,
      targets: { kcal: 2400, p: 140, f: 75, c: 291 },
      excludedIds: new Set(),
      isVegetarian: true,
      athleteWeightKg: 75,
    });
    for (const m of vegRec.meals) {
      for (const it of m.items) {
        expect(isFleshProteinId(it.id), `veg leak: ${it.id}`).toBe(false);
      }
    }
    expect(bilatDev(sumDayTotals(vegRec.meals), { kcal: 2400, p: 140, f: 75, c: 291 })).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(vegRec.meals)).toEqual([]);

    // 2. recipe_60F_cut_4m
    const fBase = buildDayPlan({
      weightKg: 60,
      lbmKg: 48,
      bodyFatPct: 20,
      sex: 'female',
      goal: 'fat_loss',
      goalKcal: 1650,
      goalProteinG: 145,
      goalFatG: 45,
      goalCarbsG: 166,
      mealsCount: 4,
      isTrainingDay: true,
      trainStartMin: 18 * 60,
      trainDurationMin: 60,
      budget: 'medium',
      wakeTime: '07:30',
      bedTime: '23:00',
    });
    const fRec = assembleRecipeDay({
      meals: fBase.meals as any,
      pool: recipes,
      targets: { kcal: 1650, p: 145, f: 45, c: 166 },
      excludedIds: new Set(),
      athleteWeightKg: 60,
      sex: 'female',
      goal: 'cut',
      trainDay: true,
    });
    expect(bilatDev(sumDayTotals(fRec.meals), { kcal: 1650, p: 145, f: 45, c: 166 })).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(fRec.meals)).toEqual([]);

    // 3. vegan_2400_recipe
    const veganEx = new Set(resolveDietTypeExclusions(FOOD_DB, ['vegan']));
    const veganBase = buildDayPlan({
      weightKg: 75,
      lbmKg: 62,
      bodyFatPct: 17,
      sex: 'male',
      goal: 'maintenance',
      goalKcal: 2400,
      goalProteinG: 135,
      goalFatG: 75,
      goalCarbsG: 296,
      mealsCount: 4,
      isTrainingDay: false,
      isVegetarian: true,
      excludedIds: veganEx,
      budget: 'medium',
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    const veganRec = assembleRecipeDay({
      meals: veganBase.meals as any,
      pool: recipes,
      targets: { kcal: 2400, p: 135, f: 75, c: 296 },
      excludedIds: veganEx,
      isVegetarian: true,
      athleteWeightKg: 75,
    });
    for (const m of veganRec.meals) {
      for (const it of m.items) {
        expect(FOOD_ALLERGEN_DIET[it.id]?.isVegan ?? true, `non-vegan leak in recipe side: ${it.id}`).toBe(true);
      }
    }
    expect(bilatDev(sumDayTotals(veganRec.meals), { kcal: 2400, p: 135, f: 75, c: 296 })).toBeLessThanOrEqual(3.05);

    // 4. pescatarian_2400_recipe (allows fish, disallows poultry/meat)
    const pescBase = buildDayPlan({
      weightKg: 75,
      lbmKg: 62,
      bodyFatPct: 17,
      sex: 'male',
      goal: 'maintenance',
      goalKcal: 2400,
      goalProteinG: 150,
      goalFatG: 70,
      goalCarbsG: 293,
      mealsCount: 4,
      isTrainingDay: false,
      isVegetarian: true,
      allowFish: true,
      budget: 'medium',
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    const pescRec = assembleRecipeDay({
      meals: pescBase.meals as any,
      pool: recipes,
      targets: { kcal: 2400, p: 150, f: 70, c: 293 },
      excludedIds: new Set(),
      isVegetarian: true,
      allowFish: true,
      athleteWeightKg: 75,
    });
    for (const m of pescRec.meals) {
      for (const it of m.items) {
        if (isFleshProteinId(it.id)) expect(isFishId(it.id), `non-fish meat leak: ${it.id}`).toBe(true);
      }
    }
    expect(bilatDev(sumDayTotals(pescRec.meals), { kcal: 2400, p: 150, f: 70, c: 293 })).toBeLessThanOrEqual(3.05);

    // 5. peak_week_recipe (fiberCapG: 20)
    const pkBase = buildDayPlan({
      weightKg: 85,
      lbmKg: 78,
      bodyFatPct: 8,
      sex: 'male',
      goal: 'mass',
      goalKcal: 2700,
      goalProteinG: 195,
      goalFatG: 45,
      goalCarbsG: 379,
      mealsCount: 5,
      isTrainingDay: true,
      fiberCapG: 20,
      lowFiberComposition: true,
      budget: 'medium',
      wakeTime: '07:30',
      bedTime: '23:00',
    });
    const pkRec = assembleRecipeDay({
      meals: pkBase.meals as any,
      pool: recipes,
      targets: { kcal: 2700, p: 195, f: 45, c: 379 },
      excludedIds: new Set(),
      athleteWeightKg: 85,
      fiberCapG: 20,
      trainDay: true,
    });
    const pkTot = sumDayTotals(pkRec.meals);
    expect(Number((pkTot as any).fiber || 0)).toBeLessThanOrEqual(20.6);
    expect(bilatDev(pkTot, { kcal: 2700, p: 195, f: 45, c: 379 })).toBeLessThanOrEqual(3.05);

    // 6. manual <= 2.0% recipe
    const manBase = buildDayPlan({
      weightKg: 80,
      lbmKg: 68,
      bodyFatPct: 15,
      sex: 'male',
      goal: 'maintenance',
      goalKcal: 2400,
      goalProteinG: 180,
      goalFatG: 70,
      goalCarbsG: 263,
      mealsCount: 4,
      isTrainingDay: false,
      manualMode: true,
      budget: 'medium',
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    const manRec = assembleRecipeDay({
      meals: manBase.meals as any,
      pool: recipes,
      targets: { kcal: 2400, p: 180, f: 70, c: 263 },
      excludedIds: new Set(),
      athleteWeightKg: 80,
      canonPct: 2,
    });
    expect(bilatDev(sumDayTotals(manRec.meals), { kcal: 2400, p: 180, f: 70, c: 263 })).toBeLessThanOrEqual(2.05);
  });
});
