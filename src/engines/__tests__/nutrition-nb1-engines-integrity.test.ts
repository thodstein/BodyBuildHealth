import { describe, it, expect, beforeEach } from 'vitest';
import { FOOD_DB, FOOD_ALLERGEN_DIET } from '../../core/nutrition-database';
import { getMicro, getSatFatGrams, getOmega3Grams, getMicroRda, getMicroUpperLimit } from '../../core/nutrition-micros';
import { generateNutritionReport } from '../nutrition-report.engine';
import { calcMealQuality } from '../nutrition-quality.engine';
import { calculateHGI } from '../nutrition-hgi.engine';
import { computeHydration } from '../hydration.engine';
import { findBestCombo, analyzeNutrientGaps } from '../nutrient-gap-filler.engine';

describe('Wave NB1: Core Nutrition Engines, Micros & FOOD_DB Integrity', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });

  it('normalizes SatFat and Omega3 units across FOOD_DB without mixing mg and g', () => {
    const salmon = FOOD_DB.find((f) => f.id === 'salmon');
    const seeds = FOOD_DB.find((f) => f.id === 'seeds');
    expect(salmon).toBeTruthy();
    expect(seeds).toBeTruthy();
    expect(getOmega3Grams(salmon!)).toBeCloseTo(2.5, 2);
    expect(getOmega3Grams(seeds!)).toBeCloseTo(18, 2);
    expect(getSatFatGrams(salmon!)).toBeGreaterThan(0);

    // Phosphorus, B1, B5 now resolve cleanly via getMicro
    const pFoods = FOOD_DB.filter((f) => getMicro(f, 'P') > 0);
    const b1Foods = FOOD_DB.filter((f) => getMicro(f, 'VitB1') > 0);
    expect(pFoods.length).toBeGreaterThan(400);
    expect(b1Foods.length).toBeGreaterThan(800);
  });

  it('provides sex-aware RDA and unified UL from registry', () => {
    expect(getMicroRda('Fe', 'male')).toBe(8);
    expect(getMicroRda('Fe', 'female')).toBe(18);
    expect(getMicroUpperLimit('Se')).toBe(255);
    expect(getMicroUpperLimit('Fe')).toBe(40);
  });

  it('does not auto-tag high net-carb foods as keto', () => {
    const pelmeni = FOOD_DB.find((f) => f.id === 'pelmeni');
    const passion = FOOD_DB.find((f) => f.id === 'passion_fruit');
    if (pelmeni) expect(FOOD_ALLERGEN_DIET[pelmeni.id]?.dietTags.includes('keto')).toBe(false);
    if (passion && (passion.carbs - (passion.fiber || 0)) > 10) {
      expect(FOOD_ALLERGEN_DIET[passion.id]?.dietTags.includes('keto')).toBe(false);
    }
  });

  it('computes accurate 7-day maintenance weight dynamics, PRAL & Cholesterol UL in generateNutritionReport', () => {
    const dayTargets = { kcal: 2500, protein: 160, fats: 75, carbs: 296 };
    const report = generateNutritionReport({
      userWeight: 80,
      userTDEE: 2500,
      periodDays: 7,
      targets: dayTargets,
      totals: { kcal: 2500 * 7, p: 160 * 7, f: 75 * 7, c: 296 * 7 },
      meals: [
        {
          label: 'Обед',
          time: '13:00',
          totals: { kcal: 2500 * 7, p: 160 * 7, f: 75 * 7, c: 296 * 7 },
          items: [
            { id: 'chicken_breast', name: 'Куриная грудка', amount: 400 * 7, kcal: 660 * 7, p: 124 * 7, f: 14 * 7, c: 0 },
            { id: 'buckwheat', name: 'Гречка', amount: 300 * 7, kcal: 990 * 7, p: 36 * 7, f: 10 * 7, c: 190 * 7 },
          ],
        },
      ],
      allergens: [],
      healthIssues: [],
      planType: 'classic',
      variety: 'medium',
      budget: 'medium',
      cyclingMode: 'none',
      goal: 'maintenance',
    });

    expect(report.weightDynamicsBasic.direction).toBe('maintenance');
    expect(report.weightDynamicsBasic.weeklyKg).toBeLessThanOrEqual(0.1);
    expect(report.micros.Cholesterol.status).toBe('ok');
    expect(report.pral.mEq).toBeGreaterThan(-100);
    expect(report.pral.mEq).toBeLessThan(150);
  });

  it('fixes gi===0, Infinity kNaRatio, and O(N^3) findBestCombo performance', () => {
    expect(calculateHGI({ name: 'Zero GI Oil', kcal: 100, protein: 0, fat: 11, carbs: 0, fiber: 0, gi: 0 }).glycemicLoad).toBe(0);
    const hyd = computeHydration({ products: [{ foodId: 'banana', weightGrams: 100 }] });
    expect(Number.isFinite(hyd.kNaRatio)).toBe(true);

    const t0 = Date.now();
    const gaps = analyzeNutrientGaps([{ foodId: 'white_rice', weightGrams: 200 }]);
    expect(gaps.suggestions.sodium).toBeUndefined();
    const combos = findBestCombo([{ foodId: 'white_rice', weightGrams: 200 }], 3);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(combos.every((c) => c.items.every((it) => it.grams <= 300))).toBe(true);
  });

  it('scores %RDA microDensity & GI glycemicLoad realistically in calcMealQuality', () => {
    const q = calcMealQuality([
      { id: 'salmon', name: 'Лосось', kcal: 208, p: 20, f: 13, c: 0, amount: 150 },
      { id: 'buckwheat', name: 'Гречка', kcal: 330, p: 12, f: 3, c: 62, amount: 100 },
    ]);
    expect(q.breakdown.microDensity).toBeGreaterThan(0);
    expect(q.breakdown.microDensity).toBeLessThanOrEqual(30);
    expect(q.breakdown.fatQuality).toBe(15);
    expect(q.glycemicLoad).toBeGreaterThan(0);
  });
});
