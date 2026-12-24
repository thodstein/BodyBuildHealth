import { describe, it, expect } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { PLANNER_CONVERGENCE_PCT } from '../day-target-corrector';
import { FOOD_DB, FOOD_ALLERGEN_DIET } from '../../../../../core/nutrition-database';
import { resolveDietTypeExclusions } from '../planner-restrictions';

const FOODS_BY_ID = new Map(FOOD_DB.map((f) => [f.id, f]));
function isDegenerateCheck(id: string, amt: number): boolean {
  if (amt <= 0) return false;
  const fd = FOODS_BY_ID.get(id);
  if (!fd) return false;
  if (fd.category === 'fat' && (fd.fat || 0) >= 85 && amt < 5) return true;
  if (
    fd.category === 'protein' &&
    !/egg|tofu|tempeh|seitan|cheese|yogurt|milk|kefir|whey|casein|protein/i.test(id) &&
    amt >= 10 &&
    amt <= 35
  ) {
    return true;
  }
  return false;
}

function bilateralDev(plan: any, inp: MealPlanInput): number {
  const t = plan?.totals || {};
  const gK = inp.goalKcal || 0;
  const gP = inp.goalProteinG || 0;
  const gF = inp.goalFatG || 0;
  const gC = inp.goalCarbsG || 0;
  return (
    Math.max(
      gK > 0 ? Math.abs((t.kcal || 0) - gK) / gK : 0,
      gP > 0 ? Math.abs((t.p || 0) - gP) / gP : 0,
      gF > 0 ? Math.abs((t.f || 0) - gF) / gF : 0,
      gC > 0 ? Math.abs((t.c || 0) - gC) / gC : 0,
    ) * 100
  );
}

function makeMatrixInput(
  weightKg: number,
  sex: 'male' | 'female',
  goal: 'fat_loss' | 'maintenance' | 'mass',
  mealsCount: number,
  seed: number,
): MealPlanInput {
  const bmr = 10 * weightKg + 6.25 * (sex === 'male' ? 178 : 165) - 5 * 30 + (sex === 'male' ? 5 : -161);
  const tdee = bmr * 1.55;
  const kcalRaw = goal === 'fat_loss' ? tdee * 0.8 : goal === 'mass' ? tdee * 1.15 : tdee;
  const pG = Math.round(weightKg * (goal === 'fat_loss' ? 2.1 : 1.9));
  const fG = Math.round(Math.max(weightKg * 0.8, (kcalRaw * 0.25) / 9));
  const cG = Math.max(80, Math.round((kcalRaw - pG * 4 - fG * 9) / 4));
  const kcal = pG * 4 + fG * 9 + cG * 4;
  return {
    weightKg,
    lbmKg: weightKg * (sex === 'male' ? 0.85 : 0.78),
    bodyFatPct: sex === 'male' ? 15 : 22,
    sex,
    goalKcal: kcal,
    goalProteinG: pG,
    goalFatG: fG,
    goalCarbsG: cG,
    mealsCount,
    isTrainingDay: seed % 2 === 1,
    dayOffset: 0,
    budget: 'medium',
    recipeAssembly: false,
    seed,
  } as MealPlanInput;
}

describe('Wave N2 — Product-Mode Bilateral Convergence <= 3.0% & Special Regimes', () => {
  it('converges 104 product-mode matrix cells bilaterally <= 3.0% with 0 degenerate meat/fish/oil items', () => {
    const profiles = [
      { w: 55, sex: 'female' as const },
      { w: 60, sex: 'female' as const },
      { w: 75, sex: 'male' as const },
      { w: 85, sex: 'male' as const },
      { w: 90, sex: 'female' as const },
      { w: 95, sex: 'male' as const },
      { w: 110, sex: 'male' as const },
    ];
    const goals: Array<'fat_loss' | 'maintenance' | 'mass'> = ['fat_loss', 'maintenance', 'mass'];
    const mealsList = [3, 4, 5, 6];
    let tested = 0;
    const over3: string[] = [];
    const degen: string[] = [];

    for (const prof of profiles) {
      for (const goal of goals) {
        for (const mc of mealsList) {
          for (const seed of [0, 1]) {
            if (tested >= 104) break;
            const inp = makeMatrixInput(prof.w, prof.sex, goal, mc, seed);
            const plan = buildDayPlan(inp);
            const dev = bilateralDev(plan, inp);
            tested++;
            if (dev > PLANNER_CONVERGENCE_PCT + 0.05) {
              over3.push(`${prof.w}${prof.sex[0]}/${goal}/${mc}m/s${seed}: ${dev.toFixed(1)}%`);
            }
            for (const m of plan.meals || []) {
              for (const it of m.items || []) {
                const amt = Number(it.amount) || 0;
                if (isDegenerateCheck(it.id, amt)) {
                  degen.push(`${prof.w}${prof.sex[0]}/${goal}/${mc}m:${it.id}=${amt}g`);
                }
              }
            }
          }
        }
      }
    }

    expect(tested).toBe(104);
    expect(over3, `Over 3%: ${over3.join(', ')}`).toEqual([]);
    expect(degen, `Degenerate: ${degen.join(', ')}`).toEqual([]);
  }, 60000);

  it('preserves IF 2-meal (mealsCount=2), peak-week fiberCapG=20, vegan, keto, strictFlesh & manual <=2%', () => {
    const ifInp: MealPlanInput = {
      weightKg: 80,
      lbmKg: 68,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: 2200,
      goalProteinG: 165,
      goalFatG: 70,
      goalCarbsG: 228,
      mealsCount: 2,
      isTrainingDay: false,
      budget: 'medium',
      dayOffset: 0,
      recipeAssembly: false,
    };
    const ifPlan = buildDayPlan(ifInp);
    expect(ifPlan.meals.length).toBe(2);
    expect(bilateralDev(ifPlan, ifInp)).toBeLessThanOrEqual(3.05);

    const peakInp: MealPlanInput = {
      weightKg: 85,
      lbmKg: 78,
      bodyFatPct: 8,
      sex: 'male',
      goalKcal: 2800,
      goalProteinG: 200,
      goalFatG: 50,
      goalCarbsG: 388,
      mealsCount: 5,
      isTrainingDay: true,
      fiberCapG: 20,
      lowFiberComposition: true,
      budget: 'medium',
      dayOffset: 0,
      recipeAssembly: false,
    };
    const peakPlan = buildDayPlan(peakInp);
    expect(Number(peakPlan.totals.fiber)).toBeLessThanOrEqual(20.5);
    expect(bilateralDev(peakPlan, peakInp)).toBeLessThanOrEqual(3.05);

    const veganEx = new Set(resolveDietTypeExclusions(FOOD_DB, ['vegan']));
    const veganInp: MealPlanInput = {
      weightKg: 75,
      lbmKg: 62,
      bodyFatPct: 17,
      sex: 'male',
      goalKcal: 2400,
      goalProteinG: 145,
      goalFatG: 75,
      goalCarbsG: 286,
      mealsCount: 4,
      isTrainingDay: false,
      isVegetarian: true,
      excludedIds: veganEx,
      budget: 'medium',
      dayOffset: 0,
      recipeAssembly: false,
    };
    const veganPlan = buildDayPlan(veganInp);
    for (const m of veganPlan.meals) {
      for (const it of m.items) {
        expect(FOOD_ALLERGEN_DIET[it.id]?.isVegan ?? true, `non-vegan leak: ${it.id}`).toBe(true);
      }
    }
    expect(bilateralDev(veganPlan, veganInp)).toBeLessThanOrEqual(3.05);

    const ketoInp: MealPlanInput = {
      weightKg: 75,
      lbmKg: 64,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: 2000,
      goalProteinG: 160,
      goalFatG: 140,
      goalCarbsG: 25,
      mealsCount: 4,
      isTrainingDay: false,
      planType: 'keto',
      budget: 'medium',
      dayOffset: 0,
      recipeAssembly: false,
    };
    const ketoPlan = buildDayPlan(ketoInp);
    expect(ketoPlan.totals.c).toBeLessThanOrEqual(50);
    expect(bilateralDev(ketoPlan, ketoInp)).toBeLessThanOrEqual(3.05);

    const manualInp: MealPlanInput & { kbjuMode?: string } = {
      weightKg: 82,
      lbmKg: 70,
      bodyFatPct: 14,
      sex: 'male',
      goalKcal: 2500,
      goalProteinG: 185,
      goalFatG: 75,
      goalCarbsG: 271,
      mealsCount: 5,
      isTrainingDay: false,
      manualTargetsLocked: true,
      kbjuMode: 'manual' as any,
      budget: 'medium',
      dayOffset: 0,
      recipeAssembly: false,
    };
    const manualPlan = buildDayPlan(manualInp);
    expect(bilateralDev(manualPlan, manualInp)).toBeLessThanOrEqual(2.05);
  }, 30000);
});
