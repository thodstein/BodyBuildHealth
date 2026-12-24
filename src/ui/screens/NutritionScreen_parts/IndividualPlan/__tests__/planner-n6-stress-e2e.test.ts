import { describe, expect, it } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { assembleRecipeDay, sumDayTotals } from '../planner-recipe-mode';
import { getRecipes } from '../../../../../engines/nutrition-periodization.engine';
import { FOOD_ALLERGEN_DIET, FOOD_DB } from '../../../../../core/nutrition-database';
import {
  matchesSelectedAllergen,
  resolveAllExcludedFoodIds,
  resolveDietTypeExclusions,
  selectedAllergenTags,
} from '../planner-restrictions';
import { isFleshProteinId, isFishId, isProteinPowderId } from '../food-availability';
import { buildDayTargets } from '../planner-day-targets';
import { validatePlannerInputs } from '../planner-input-validation';
import { FIBER_HARD_CAP_G } from '../planner-day-limits';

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
  for (const m of meals || []) {
    const isMain = ['breakfast', 'lunch', 'dinner'].includes(String(m?.type || ''));
    for (const it of m?.items || []) {
      const a = Number(it.amount) || 0;
      if (a <= 0) continue;
      const fd = FOOD_DB.find((f) => f.id === it.id);
      const isPowder =
        isProteinPowderId(String(it.id)) ||
        /whey|casein|isolate/i.test(String(it.id)) ||
        (fd?.protein || 0) >= 60;
      const isSpiceOrCondiment =
        /^spice_|salt|pepper|garlic|ginger|herb|condiment/i.test(String(it.id)) ||
        String(fd?.category) === 'condiment' ||
        String(fd?.category) === 'spice' ||
        (fd?.protein || 0) < 12;
      const isOil = (fd?.fat || 0) >= 80 && it.role === 'fat';
      if (isOil && a < 5) bad.push(`${m.type}:${it.id}=${a}g(oil<5)`);
      if (
        isMain &&
        ['protein', 'fast_protein', 'slow_protein'].includes(String(it.role)) &&
        !isPowder &&
        !isSpiceOrCondiment &&
        a < 40
      ) {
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

describe('Wave N6 — Extreme Stress Suite (Product & Recipe Bilateral <=3% / Manual <=2%)', () => {
  const recipes = getRecipes();

  it('converges IF 2-meal, Peak Week fiberCapG=20, Keto & Halal in product + recipe modes', { timeout: 120000 }, () => {
    // 1. IF 2 meals (16:8 window)
    const ifTargets = { kcal: 2200, p: 165, f: 70, c: 228 };
    const ifProd = buildDayPlan({
      weightKg: 80,
      lbmKg: 68,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: ifTargets.kcal,
      goalProteinG: ifTargets.p,
      goalFatG: ifTargets.f,
      goalCarbsG: ifTargets.c,
      mealsCount: 2,
      isTrainingDay: false,
      budget: 'medium',
      dayOffset: 0,
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    expect(ifProd.meals.length).toBe(2);
    expect(bilatDev(ifProd.totals, ifTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(ifProd.meals)).toEqual([]);

    const ifRec = assembleRecipeDay({
      meals: ifProd.meals as any,
      pool: recipes,
      targets: ifTargets,
      excludedIds: new Set(),
      athleteWeightKg: 80,
    });
    expect(bilatDev(sumDayTotals(ifRec.meals), ifTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(ifRec.meals)).toEqual([]);

    // 2. Peak week (fiberCapG = 20)
    const pkTargets = { kcal: 2700, p: 195, f: 45, c: 379 };
    const pkProd = buildDayPlan({
      weightKg: 85,
      lbmKg: 78,
      bodyFatPct: 8,
      sex: 'male',
      goalKcal: pkTargets.kcal,
      goalProteinG: pkTargets.p,
      goalFatG: pkTargets.f,
      goalCarbsG: pkTargets.c,
      mealsCount: 5,
      isTrainingDay: true,
      fiberCapG: 20,
      lowFiberComposition: true,
      budget: 'medium',
      dayOffset: 0,
      wakeTime: '07:30',
      bedTime: '23:00',
    });
    expect(Number(pkProd.totals.fiber)).toBeLessThanOrEqual(20.6);
    expect(bilatDev(pkProd.totals, pkTargets)).toBeLessThanOrEqual(3.05);

    const pkRec = assembleRecipeDay({
      meals: pkProd.meals as any,
      pool: recipes,
      targets: pkTargets,
      excludedIds: new Set(),
      athleteWeightKg: 85,
      fiberCapG: 20,
      trainDay: true,
    });
    const pkRecTot = sumDayTotals(pkRec.meals);
    expect(Number((pkRecTot as any).fiber || 0)).toBeLessThanOrEqual(20.6);
    expect(bilatDev(pkRecTot, pkTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(pkRec.meals)).toEqual([]);

    // 3. Keto
    const ketoTargets = { kcal: 2200, p: 150, f: 165, c: 29 };
    const ketoProd = buildDayPlan({
      weightKg: 82,
      lbmKg: 68,
      bodyFatPct: 17,
      sex: 'male',
      planType: 'keto',
      dayOffset: 0,
      goalKcal: ketoTargets.kcal,
      goalProteinG: ketoTargets.p,
      goalFatG: ketoTargets.f,
      goalCarbsG: ketoTargets.c,
      mealsCount: 4,
      isTrainingDay: false,
      budget: 'medium',
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    expect(bilatDev(ketoProd.totals, ketoTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(ketoProd.meals)).toEqual([]);

    // 4. Halal
    const halalEx = new Set(resolveDietTypeExclusions(FOOD_DB, ['halal']));
    const halalTargets = { kcal: 2500, p: 180, f: 75, c: 276 };
    const halalProd = buildDayPlan({
      weightKg: 84,
      lbmKg: 71,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: halalTargets.kcal,
      goalProteinG: halalTargets.p,
      goalFatG: halalTargets.f,
      goalCarbsG: halalTargets.c,
      mealsCount: 4,
      isTrainingDay: false,
      excludedIds: halalEx,
      budget: 'medium',
      dayOffset: 0,
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    for (const m of halalProd.meals) {
      for (const it of m.items) {
        expect((FOOD_ALLERGEN_DIET[it.id] as unknown as { isHalal?: boolean } | undefined)?.isHalal ?? true, `non-halal item: ${it.id}`).toBe(true);
      }
    }
    expect(bilatDev(halalProd.totals, halalTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(halalProd.meals)).toEqual([]);
  });

  it('enforces Vegan, Vegetarian, Pescatarian & Multi-Allergen restrictions with bilateral <=3%', { timeout: 120000 }, () => {
    const runRestricted = (
      label: string,
      opts: {
        dietPrefs?: string[];
        allergens?: string[];
        isVeg?: boolean;
        allowFish?: boolean;
        targets: { kcal: number; p: number; f: number; c: number };
      },
    ) => {
      const allergens = opts.allergens || [];
      const dietPrefs = opts.dietPrefs || [];
      const ex = new Set([
        ...resolveAllExcludedFoodIds(FOOD_DB, allergens, dietPrefs),
        ...resolveDietTypeExclusions(FOOD_DB, dietPrefs),
      ]);
      const tags = selectedAllergenTags(allergens, dietPrefs);

      const prod = buildDayPlan({
        weightKg: 76,
        lbmKg: 64,
        bodyFatPct: 16,
        sex: 'male',
        goalKcal: opts.targets.kcal,
        goalProteinG: opts.targets.p,
        goalFatG: opts.targets.f,
        goalCarbsG: opts.targets.c,
        mealsCount: 4,
        isTrainingDay: false,
        isVegetarian: !!opts.isVeg,
        allowFish: !!opts.allowFish,
        excludedIds: ex,
        allergenTags: tags,
        budget: 'medium',
        dayOffset: 0,
        wakeTime: '08:00',
        bedTime: '23:00',
      });
      expect(bilatDev(prod.totals, opts.targets), `${label} prod dev`).toBeLessThanOrEqual(3.05);
      expect(findDegenerateItems(prod.meals), `${label} prod degen`).toEqual([]);

      const rec = assembleRecipeDay({
        meals: prod.meals as any,
        pool: recipes,
        targets: opts.targets,
        excludedIds: ex,
        allergenTags: tags,
        isVegetarian: !!opts.isVeg,
        allowFish: !!opts.allowFish,
        athleteWeightKg: 76,
      });
      const recTot = sumDayTotals(rec.meals);
      expect(bilatDev(recTot, opts.targets), `${label} rec dev`).toBeLessThanOrEqual(3.05);
      expect(findDegenerateItems(rec.meals), `${label} rec degen`).toEqual([]);
      for (const m of rec.meals) {
        for (const it of m.items) {
          expect(ex.has(it.id), `${label} excluded leak: ${it.id}`).toBe(false);
          const food = FOOD_DB.find((f) => f.id === it.id);
          if (food && allergens.length > 0) {
            for (const a of allergens) {
              expect(matchesSelectedAllergen(food, a, FOOD_DB), `${label} allergen leak ${a}: ${it.id}`).toBe(false);
            }
          }
          if (opts.isVeg && !opts.allowFish) {
            expect(isFleshProteinId(it.id), `${label} meat leak: ${it.id}`).toBe(false);
          } else if (opts.isVeg && opts.allowFish && isFleshProteinId(it.id)) {
            expect(isFishId(it.id), `${label} non-fish leak: ${it.id}`).toBe(true);
          }
        }
      }
    };

    runRestricted('vegan', {
      dietPrefs: ['vegan'],
      isVeg: true,
      targets: { kcal: 2400, p: 135, f: 75, c: 296 },
    });
    runRestricted('vegetarian', {
      dietPrefs: ['vegetarian'],
      isVeg: true,
      targets: { kcal: 2400, p: 140, f: 75, c: 291 },
    });
    runRestricted('pescatarian', {
      dietPrefs: ['pescatarian'],
      isVeg: true,
      allowFish: true,
      targets: { kcal: 2400, p: 150, f: 70, c: 293 },
    });
    runRestricted('dairy+gluten+nuts', {
      allergens: ['dairy', 'gluten', 'nuts'],
      targets: { kcal: 2350, p: 165, f: 72, c: 260 },
    });
  });

  it('converges 120kg mass athlete, 55kg female cut, manual <=2% & blocks pregnancy cut', { timeout: 120000 }, () => {
    // 1. Enhanced / high-volume mass athlete (120kg, 4400 kcal, 6 meals)
    const massTargets = { kcal: 4400, p: 245, f: 110, c: 608 };
    const massProd = buildDayPlan({
      weightKg: 120,
      lbmKg: 104,
      bodyFatPct: 13,
      sex: 'male',
      goalKcal: massTargets.kcal,
      goalProteinG: massTargets.p,
      goalFatG: massTargets.f,
      goalCarbsG: massTargets.c,
      mealsCount: 6,
      isTrainingDay: true,
      trainStartMin: 18 * 60,
      trainDurationMin: 90,
      budget: 'medium',
      dayOffset: 0,
      wakeTime: '07:00',
      bedTime: '23:30',
    });
    expect(Number(massProd.totals.fiber)).toBeLessThanOrEqual(FIBER_HARD_CAP_G + 2);
    expect(bilatDev(massProd.totals, massTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(massProd.meals)).toEqual([]);

    const massRec = assembleRecipeDay({
      meals: massProd.meals as any,
      pool: recipes,
      targets: massTargets,
      excludedIds: new Set(),
      athleteWeightKg: 120,
      goal: 'mass',
      trainDay: true,
    });
    expect(Number((sumDayTotals(massRec.meals) as any).fiber || 0)).toBeLessThanOrEqual(FIBER_HARD_CAP_G + 2);
    expect(bilatDev(sumDayTotals(massRec.meals), massTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(massRec.meals)).toEqual([]);

    // 2. Female cut (55kg, 1550 kcal, 4 meals)
    const femTargets = { kcal: 1550, p: 130, f: 45, c: 156 };
    const femProd = buildDayPlan({
      weightKg: 55,
      lbmKg: 43,
      bodyFatPct: 22,
      sex: 'female',
      cyclePhase: 'luteal' as unknown as MealPlanInput['cyclePhase'],
      goalKcal: femTargets.kcal,
      goalProteinG: femTargets.p,
      goalFatG: femTargets.f,
      goalCarbsG: femTargets.c,
      mealsCount: 4,
      isTrainingDay: false,
      budget: 'medium',
      dayOffset: 0,
      wakeTime: '07:30',
      bedTime: '23:00',
    });
    expect(bilatDev(femProd.totals, femTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(femProd.meals)).toEqual([]);

    const femRec = assembleRecipeDay({
      meals: femProd.meals as any,
      pool: recipes,
      targets: femTargets,
      excludedIds: new Set(),
      athleteWeightKg: 55,
      sex: 'female',
      goal: 'cut',
    });
    expect(bilatDev(sumDayTotals(femRec.meals), femTargets)).toBeLessThanOrEqual(3.05);
    expect(findDegenerateItems(femRec.meals)).toEqual([]);

    // 3. Manual locked <= 2.0% (both modes)
    const manTargets = { kcal: 2450, p: 185, f: 70, c: 270 };
    const manProd = buildDayPlan({
      weightKg: 82,
      lbmKg: 70,
      bodyFatPct: 14,
      sex: 'male',
      goalKcal: manTargets.kcal,
      goalProteinG: manTargets.p,
      goalFatG: manTargets.f,
      goalCarbsG: manTargets.c,
      mealsCount: 4,
      isTrainingDay: false,
      manualTargetsLocked: true,
      budget: 'medium',
      dayOffset: 0,
      wakeTime: '08:00',
      bedTime: '23:00',
    });
    expect(bilatDev(manProd.totals, manTargets)).toBeLessThanOrEqual(2.05);

    const manRec = assembleRecipeDay({
      meals: manProd.meals as any,
      pool: recipes,
      targets: manTargets,
      excludedIds: new Set(),
      athleteWeightKg: 82,
      canonPct: 2,
    });
    expect(bilatDev(sumDayTotals(manRec.meals), manTargets)).toBeLessThanOrEqual(2.05);

    // 4. Pregnancy cutting validation & safe targets
    const pregErr = validatePlannerInputs({
      weight: 65,
      height: 168,
      age: 29,
      sex: 'female',
      bodyFatPct: 24,
      lifeStage: 'pregnancy',
      goal: 'cutting',
      sleepHours: 8,
    });
    expect(pregErr).toBeTruthy();

    const pregTargets = buildDayTargets({
      weightKg: 65,
      presetGPerKg: 1.8,
      fatFloorGPerKg: 0.9,
      kbjuMode: 'auto',
      goal: 'maintenance',
      lifeStage: 'pregnancy',
      calcTargets: { bmr: 1400, tdee: 2050, kcal: 2390, protein: 117, fats: 65, carbs: 334, adjustment: 340 },
      profileTargets: { bmr: 1400, tdee: 2050, kcal: 2050, protein: 117, fats: 65, carbs: 249, adjustment: 0 },
    });
    expect(pregTargets.kcal).toBeGreaterThanOrEqual(2050);
  });
});
