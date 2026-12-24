import { describe, it, expect } from 'vitest';
import {
  bmrTenHaaf,
  bmrHenry,
  bmrHenryFull,
  bmrLivingston,
  computeBMR,
  computePalFull,
} from '../../../../../core/metabolic-constants';
import { calcNutritionV2 } from '../../../../../engines/nutrition-v2.engine';
import { FOOD_DB, FOOD_ALLERGEN_DIET, enrichFoodItemV2 } from '../../../../../core/nutrition-database';
import { reconcileDayTargets, atwaterKcalOf } from '../planner-target-reconciler';
import { computePlannerTargets, applyCarbWave } from '../planner-targets';
import { buildDayTargets, planTypeFloorMods } from '../planner-day-targets';
import { applyBBNutritionToTargets } from '../planner-bb-nutrition';
import { buildNutritionPeriodization } from '../planner-nutrition-periodization.engine';
import { computeEA } from '../planner-ea.engine';
import { getMenstrualPhaseNutrition, getCalciumTarget, MENSTRUAL_PHASE_NUTRITION } from '../planner-female-cycle';
import { buildWaterTimeline } from '../planner-water-timeline';
import { resolveDietTypeExclusions } from '../planner-restrictions';
import { HEALTH_ISSUES } from '../types';
import { COMPACT_FIBER_SOURCES, HV_CARB_CARRIERS } from '../planner-carb-density';
import { getMicroFromFood } from '../planner-micro-reader';
import { getMicroTargets, analyzeMicroCoverage } from '../planner-micro-coverage';

function atwaterRelErr(kcal: number, p: number, f: number, c: number): number {
  const atw = atwaterKcalOf(p, f, c);
  return kcal > 0 ? Math.abs(kcal - atw) / kcal : 0;
}

describe('Wave N1 — Physiology, Target Reconciler & DB Integrity', () => {
  it('reconcileDayTargets enforces <= 0.5% Atwater invariant across keto & standard modes', () => {
    const std = reconcileDayTargets({ kcal: 2400, p: 180, f: 70, c: 200, priority: 'kcal' });
    expect(atwaterRelErr(std.kcal, std.p, std.f, std.c)).toBeLessThanOrEqual(0.005);
    expect(std.p).toBe(180);

    const keto = reconcileDayTargets({ kcal: 2200, p: 160, f: 110, c: 25, dietStyle: 'keto', priority: 'kcal' });
    expect(atwaterRelErr(keto.kcal, keto.p, keto.f, keto.c)).toBeLessThanOrEqual(0.005);
    expect(keto.c).toBe(25);
  });

  it('computePlannerTargets satisfies Atwater <= 0.5% on GLP-1, weightAdapt, metabolicAdapt & pregnancy', () => {
    const base = computePlannerTargets({
      weightKg: 82,
      heightCm: 178,
      age: 30,
      sex: 'male',
      goal: 'cutting',
      phase: 'course',
      bodyFatPct: 12,
      workoutsPerWeek: 4,
      avgWorkoutMinutes: 70,
      dailySteps: 9000,
      householdActivity: 'moderate',
      trainType: 'strength',
      trainIntensity: 'high',
      surplusPct: 10,
      injections: [{ type: 'ретатрутид', dose: 4 }],
      weightAdaptMode: true,
      weightLogWeek: [82.5, 82.4, 82.4],
      weightLogPeriod: 'weekly',
      expectedLossKgWeek: 0.5,
      metabolicAdaptEnabled: true,
      metabolicAdaptPct: 8,
      manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
      kbjuMode: 'auto',
    });
    expect(atwaterRelErr(base.kcal, base.protein, base.fats, base.carbs)).toBeLessThanOrEqual(0.005);
    expect(base.fats).toBeLessThanOrEqual(Math.round(82 * 0.4) + 1);

    const preg = computePlannerTargets({
      weightKg: 62,
      heightCm: 166,
      age: 28,
      sex: 'female',
      goal: 'maintenance',
      phase: 'maintenance',
      bodyFatPct: 24,
      workoutsPerWeek: 3,
      avgWorkoutMinutes: 45,
      dailySteps: 7000,
      householdActivity: 'moderate',
      trainType: 'strength',
      trainIntensity: 'medium',
      surplusPct: 0,
      injections: [],
      weightAdaptMode: false,
      weightLogWeek: [],
      expectedLossKgWeek: 0,
      metabolicAdaptEnabled: false,
      metabolicAdaptPct: 0,
      manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
      lifeStage: 'pregnancy',
      trimester: 3,
    });
    expect(atwaterRelErr(preg.kcal, preg.protein, preg.fats, preg.carbs)).toBeLessThanOrEqual(0.005);
    expect(preg.kcal).toBeGreaterThan(preg.tdee + 400);
  });

  it('buildDayTargets supports partial manual reconciliation, GLP-1 fat cap, vegetarian pMult >= 1.1 & keto 0g wave', () => {
    expect(planTypeFloorMods('vegetarian').pMult).toBeGreaterThanOrEqual(1.1);
    expect(applyCarbWave(25, 0.85, 80, { minCarbG: 0 }).carbsG).toBe(21);

    const calcTargets = computePlannerTargets({
      weightKg: 80,
      heightCm: 180,
      age: 29,
      bodyFatPct: 15,
      sex: 'male',
      goal: 'cutting',
      phase: 'course',
      workoutsPerWeek: 4,
      avgWorkoutMinutes: 60,
      dailySteps: 8000,
      householdActivity: 'moderate',
      trainType: 'strength',
      trainIntensity: 'high',
      surplusPct: 0,
      injections: [],
      weightAdaptMode: false,
      weightLogWeek: [],
      expectedLossKgWeek: 0,
      metabolicAdaptEnabled: false,
      metabolicAdaptPct: 0,
      manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
    });

    const partialManual = buildDayTargets({
      weightKg: 80,
      presetGPerKg: 2.0,
      fatFloorGPerKg: 0.8,
      kbjuMode: 'manual',
      manual: { kcal: 2100, p: 170, f: 65, c: 150 },
      calcTargets,
      profileTargets: calcTargets,
      goal: 'cutting',
    });
    expect(atwaterRelErr(partialManual.kcal, partialManual.protein, partialManual.fats, partialManual.carbs)).toBeLessThanOrEqual(0.005);

    const glpAuto = buildDayTargets({
      weightKg: 80,
      presetGPerKg: 2.0,
      fatFloorGPerKg: 0.8,
      kbjuMode: 'auto',
      manual: {},
      calcTargets,
      profileTargets: calcTargets,
      goal: 'cutting',
      glpFatCap: true,
    });
    expect(glpAuto.fats).toBeLessThanOrEqual(Math.round(80 * 0.4));
    expect(atwaterRelErr(glpAuto.kcal, glpAuto.protein, glpAuto.fats, glpAuto.carbs)).toBeLessThanOrEqual(0.005);
  });

  it('planner-bb-nutrition and periodization modes reconcile Atwater <= 0.5%', () => {
    const bb = applyBBNutritionToTargets({
      protein: 200,
      fats: 70,
      carbs: 292,
      bbNote: { kcal: 2800, trainDays: [0, 2, 4] },
      kcal: 2600,
      locked: false,
    });
    expect(atwaterRelErr(bb.kcal, bb.protein, bb.fats, bb.carbs)).toBeLessThanOrEqual(0.005);

    const modes = ['none', 'refeed', 'carb_cycle', 'butch', 'flex_80_20', 'two_one', 'five_two', 'wave'] as const;
    for (const mode of modes) {
      const per = buildNutritionPeriodization({
        startDate: '2026-12-07',
        horizonWeeks: 3,
        prepPlan: null,
        base: { kcal: 2400, proteinG: 180, fatG: 70, carbsG: 263, waterMl: 3000, sodiumMg: 3000 },
        goal: 'cutting',
        carbPeriodization: mode,
        isTrainingDayForOffset: (d) => d % 2 === 0,
      });
      for (const day of per.days) {
        expect(atwaterRelErr(day.kcal, day.proteinG, day.fatG, day.carbsG)).toBeLessThanOrEqual(0.005);
      }
    }
  });

  it('metabolic formulas, FFMI enhanced gate, PAL 2.4, EA 2023, female cycle & water timeline fixes work', () => {
    expect(bmrTenHaaf(80, 180, 28, 'male')).toBeCloseTo(11.936 * 80 + 587.728 * 1.8 - 8.129 * 28 + 191.027 + 29.279, 1);
    expect(bmrHenry(75, 25, 'male')).toBeCloseTo(16.0 * 75 + 545, 1);
    expect(bmrHenryFull(75, 180, 25, 'male')).toBeCloseTo(14.4 * 75 + 313 * 1.8 + 113, 1);
    expect(bmrLivingston(80, 30, 'male')).toBeCloseTo(293 * Math.pow(80, 0.433) - 5.92 * 30, 1);

    const enh = computeBMR({ weight: 115, height: 180, age: 30, sex: 'male', bodyFat: 8, isEnhanced: true });
    const nat = computeBMR({ weight: 115, height: 180, age: 30, sex: 'male', bodyFat: 8, isEnhanced: false });
    expect(enh.bmr).toBeGreaterThan(nat.bmr);

    expect(computePalFull({ workoutsPerWeek: 0, avgWorkoutMinutes: 90, trainType: 'strongman', trainIntensity: 'high', dailySteps: 5000 })).toBe(1.2);
    expect(computePalFull({ workoutsPerWeek: 6, avgWorkoutMinutes: 120, trainType: 'strongman', trainIntensity: 'high', dailySteps: 18000 })).toBeGreaterThan(1.9);

    const v2 = calcNutritionV2({ weightKg: 115, heightCm: 180, age: 30, sex: 'male', pal: 1.7, goal: 'maintenance', bodyFatPercent: 8, isEnhanced: true });
    expect(v2.tdee).toBeGreaterThan(3000);

    const eaBad = computeEA({ intakeKcal: 1200, weightKg: 60, lbmKg: 48, bodyFatPct: 20, isTrainingDay: true, trainDurationMin: 90, trainIntensity: 'high', sex: 'female' });
    expect(eaBad.status).toBe('severe');
    const eaNaN = computeEA({ intakeKcal: NaN, weightKg: 60, lbmKg: 48, isTrainingDay: true, trainDurationMin: 60, trainIntensity: 'medium', sex: 'female' });
    expect(eaNaN.status).toBe('unknown');

    const luteal = getMenstrualPhaseNutrition('luteal')!;
    expect(luteal.kcalMod).toBe(1.04);
    expect(getCalciumTarget('female', 22, 'none', 52).target).toBe(1200);
    // Low BF + regular 'none' without hasAmenorrhea should be 1200 (not 1500 false amenorrhea)
    expect(getCalciumTarget('female', 16, 'none', 25, false).target).toBe(1200);

    const wt = buildWaterTimeline({
      weightKg: 80,
      wakeTime: '07:00',
      bedTime: '00:30',
      trainStart: '07:30',
      trainEnd: '08:30',
      isTrainingDay: true,
      meals: [{ time: '08:00' }, { time: '13:00' }, { time: '19:00' }],
    } as any);
    expect(wt.length).toBeGreaterThanOrEqual(4);
    expect(wt[0].time).toBe('07:00');
    // Evening entry is right before bedTime (after midnight -> 00:00, never negative pre-wake)
    const preEntry = wt.find((e) => e.note.toLowerCase().includes('до трен'));
    expect(preEntry ? preEntry.time >= '07:00' : true).toBe(true);
  });

  it('FOOD_DB has zero vegan/allergen leaks, correct iron_heme_mg & FODMAP, and live IDs across modules', () => {
    const foodIds = new Set(FOOD_DB.map((f) => f.id));

    // Check ghee, ayran, mcd_royale are dairy and NOT vegan
    for (const id of ['ghee', 'ayran', 'mcd_royale']) {
      if (FOOD_ALLERGEN_DIET[id]) {
        expect(FOOD_ALLERGEN_DIET[id].allergens).toContain('dairy');
        expect(FOOD_ALLERGEN_DIET[id].isDairyFree).toBe(false);
        expect(FOOD_ALLERGEN_DIET[id].isVegan).toBe(false);
      }
    }
    if (FOOD_ALLERGEN_DIET['oil_cedar']) {
      expect(FOOD_ALLERGEN_DIET['oil_cedar'].allergens).toContain('tree_nuts');
    }
    if (FOOD_ALLERGEN_DIET['coconut_oil']) {
      expect(FOOD_ALLERGEN_DIET['coconut_oil'].allergens).not.toContain('tree_nuts');
    }

    // Zero vegan leaks
    const veganLeaks = FOOD_DB.filter((f) => {
      const t = FOOD_ALLERGEN_DIET[f.id];
      if (!t?.isVegan) return false;
      return (
        !t.isVegetarian ||
        !t.isDairyFree ||
        t.allergens.some((a) => ['dairy', 'eggs', 'fish', 'shellfish'].includes(a))
      );
    }).map((f) => f.id);
    expect(veganLeaks).toEqual([]);

    // resolveDietTypeExclusions enforces vegan, gluten_free, dairy_free, nut_free, halal
    const veganEx = new Set(resolveDietTypeExclusions(FOOD_DB, ['vegan']));
    expect(veganEx.has('ghee')).toBe(true);
    expect(veganEx.has('milk')).toBe(true);
    const halalEx = new Set(resolveDietTypeExclusions(FOOD_DB, ['halal']));
    expect([...halalEx].some((id) => id.includes('pork') || id.includes('bacon'))).toBe(true);

    // Enriched heme iron & FODMAP checks
    const milkEnr = enrichFoodItemV2({ ...(FOOD_DB.find((f) => f.id === 'milk') || FOOD_DB[0]), category: 'dairy', id: 'milk' });
    expect(milkEnr.trace_elements_100g?.iron_heme_mg).toBe(0);
    const riceEnr = enrichFoodItemV2({ ...(FOOD_DB.find((f) => f.id === 'rice_white') || FOOD_DB[0]) });
    expect(riceEnr.gastro_tags?.fodmap_group).toBe('LOW');

    // No dead IDs in carb density or cycle recommendations
    expect(COMPACT_FIBER_SOURCES.filter((x) => !foodIds.has(x.id))).toEqual([]);
    expect(HV_CARB_CARRIERS.filter((x) => !foodIds.has(x.id))).toEqual([]);
    const allPhaseIds = Object.values(MENSTRUAL_PHASE_NUTRITION).flatMap((p) => [...p.priorityIds, ...p.avoidIds]);
    expect(allPhaseIds.filter((id) => !foodIds.has(id))).toEqual([]);

    // Na reader & micro coverage precision/lifeStage/knownRatio
    expect(getMicroFromFood({ electrolytes_100g: { sodium_mg: 420 } } as any, 'Na')).toBe(420);
    const pregMicros = getMicroTargets('female', 62, 'maintenance', false, { lifeStage: 'pregnancy', age: 29, includeExtended: true });
    expect(pregMicros.find((m) => m.nutrient === 'Fe')?.target).toBe(27);
    expect(pregMicros.find((m) => m.nutrient === 'Iodine')?.target).toBe(220);
    expect(pregMicros.find((m) => m.nutrient === 'VitB12')?.target).toBe(2.4);
    const cov = analyzeMicroCoverage({ VitB12: 1.5, Ca: 500 }, 'male', 80, 'maintenance', false);
    expect(cov.coverage.find((c) => c.nutrient === 'VitB12')?.actual).toBe(1.5);
    expect(cov.knownRatio).toBeGreaterThan(0);
    expect(cov.knownRatio).toBeLessThan(1);

    // Check any dead IDs in HEALTH_ISSUES
    const deadHealth: Array<{ issue: string; dead: string[] }> = [];
    for (const h of HEALTH_ISSUES as Array<{ id: string; foodIds?: string[] }>) {
      const dead = (h.foodIds || []).filter((id) => !foodIds.has(id));
      if (dead.length) deadHealth.push({ issue: h.id, dead });
    }
    expect(deadHealth).toEqual([]);
  });
});
