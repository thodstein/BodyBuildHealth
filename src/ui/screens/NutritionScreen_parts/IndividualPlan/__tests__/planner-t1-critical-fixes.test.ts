import { describe, it, expect, beforeEach } from 'vitest';
import {
  calcNutritionV2,
  computeWeightTrendAdjustment,
  KCAL_PER_DAY_PER_KG_WEEK,
} from '../../../../../engines/nutrition-v2.engine';
import { computePlannerTargets } from '../planner-targets';
import { computeRollingCompensation } from '../planner-diary-adaptation';
import { detectMealInteractions } from '../planner-food-interactions';
import { writeDiaryV2 } from '../../diary-storage-v2';

function makeWeightHistory(startKg: number, weeklyRateKg: number, days = 14) {
  const out: { date: string; kg: number }[] = [];
  const base = new Date('2026-10-01T12:00:00Z').getTime();
  for (let i = 0; i < days; i++) {
    const d = new Date(base + i * 86400000).toISOString().slice(0, 10);
    const kg = Math.round((startKg + (weeklyRateKg / 7) * i) * 100) / 100;
    out.push({ date: d, kg });
  }
  return out;
}

const basePlannerInput = (overrides: Record<string, any> = {}) => ({
  weightKg: 90,
  heightCm: 180,
  age: 30,
  sex: 'male' as const,
  goal: 'cutting',
  phase: 'course',
  bodyFatPct: 15,
  workoutsPerWeek: 4,
  avgWorkoutMinutes: 75,
  dailySteps: 9000,
  householdActivity: 'moderate',
  trainType: 'mixed',
  trainIntensity: 'high',
  surplusPct: 10,
  injections: [] as any[],
  weightAdaptMode: false,
  weightLogWeek: [] as number[],
  expectedLossKgWeek: 0.5,
  metabolicAdaptEnabled: false,
  metabolicAdaptPct: 0,
  manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
  kbjuMode: 'auto',
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
});

describe('T1-A.1: nutrition-v2 weight trend sign & 1100 kcal/(kg/wk) constant', () => {
  it('uses 1100 kcal/day per 1.0 kg/wk (7700 / 7)', () => {
    expect(KCAL_PER_DAY_PER_KG_WEEK).toBe(1100);
    // cut expectedLoss = -0.5; slow loss -0.1 => diff = -0.4 => -440 kcal
    expect(computeWeightTrendAdjustment('cut', -0.1)).toBe(-440);
    expect(computeWeightTrendAdjustment('deficit', -0.1)).toBe(-440);
    // cut losing too fast (-1.0) => diff = +0.5 => clamped +500
    expect(computeWeightTrendAdjustment('cut', -1.0)).toBe(500);
    // mini_cut expectedLoss = -0.7; losing -0.2 => diff = -0.5 => clamped -500
    expect(computeWeightTrendAdjustment('mini_cut', -0.2)).toBe(-500);
  });

  it('bulk trend sign: excessive gain lowers target, slow gain raises target', () => {
    // bulk expectedGain = 0.25; gaining 0.6 => diff = -0.35 => clamped -300
    expect(computeWeightTrendAdjustment('bulk', 0.6)).toBe(-300);
    // gaining 0.1 => diff = +0.15 => +165
    expect(computeWeightTrendAdjustment('bulk', 0.1)).toBe(165);
    expect(computeWeightTrendAdjustment('maintenance', 0.5)).toBe(0);
  });

  it('calcNutritionV2 reduces TDEE and kcal on stalled cut and excessive bulk', () => {
    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({ proteinGPerKg: 0, fatMinGPerKg: 0, dietWeeks: 0, weightHistory: [] }),
    );
    const baselineCut = calcNutritionV2({
      weightKg: 90,
      heightCm: 180,
      age: 30,
      sex: 'male',
      pal: 1.55,
      goal: 'cut',
      bodyFatPercent: 15,
    });

    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({
        proteinGPerKg: 0,
        fatMinGPerKg: 0,
        dietWeeks: 0,
        weightHistory: makeWeightHistory(90, -0.1, 14),
      }),
    );
    const slowCut = calcNutritionV2({
      weightKg: 90,
      heightCm: 180,
      age: 30,
      sex: 'male',
      pal: 1.55,
      goal: 'cut',
      bodyFatPercent: 15,
    });
    expect(slowCut.adjustment).toBeLessThan(0);
    expect(slowCut.tdee).toBeLessThan(baselineCut.tdee);
    expect(slowCut.kcal).toBeLessThan(baselineCut.kcal);

    // Excessive bulk gain lowers TDEE vs baseline
    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({ proteinGPerKg: 0, fatMinGPerKg: 0, dietWeeks: 0, weightHistory: [] }),
    );
    const baselineBulk = calcNutritionV2({
      weightKg: 90,
      heightCm: 180,
      age: 30,
      sex: 'male',
      pal: 1.55,
      goal: 'bulk',
      bodyFatPercent: 15,
    });
    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({
        proteinGPerKg: 0,
        fatMinGPerKg: 0,
        dietWeeks: 0,
        weightHistory: makeWeightHistory(90, 0.6, 14),
      }),
    );
    const fastBulk = calcNutritionV2({
      weightKg: 90,
      heightCm: 180,
      age: 30,
      sex: 'male',
      pal: 1.55,
      goal: 'bulk',
      bodyFatPercent: 15,
    });
    expect(fastBulk.adjustment).toBe(-300);
    expect(fastBulk.tdee).toBeLessThan(baselineBulk.tdee);
  });

  it('enforces safe floor tdee >= bmr * 1.05 even with severe negative adjustments', () => {
    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({
        proteinGPerKg: 0,
        fatMinGPerKg: 0,
        dietWeeks: 20, // max 15% metabolic adaptation
        weightHistory: makeWeightHistory(60, 0.3, 14), // gaining during cut -> -500 adj
      }),
    );
    const r = calcNutritionV2({
      weightKg: 60,
      heightCm: 165,
      age: 35,
      sex: 'female',
      pal: 1.15,
      goal: 'cut',
      bodyFatPercent: 25,
    });
    const approxBmr = r.baseTdee / 1.15;
    expect(r.tdee).toBeGreaterThanOrEqual(Math.floor(approxBmr * 1.05));
  });
});

describe('T1-A.2: planner-targets prevents triple-stacking with calcNutritionV2', () => {
  it('does not stack duplicate weightAdj or metabolicAdaptPct when V2 already applied them', () => {
    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({
        proteinGPerKg: 0,
        fatMinGPerKg: 0,
        dietWeeks: 8, // V2 applies metabolic adaptation (~9.6%)
        weightHistory: makeWeightHistory(90, -0.1, 14), // V2 applies negative trend adjustment
      }),
    );
    const withoutPlannerAdapt = computePlannerTargets(
      basePlannerInput({
        weightAdaptMode: false,
        weightLogWeek: [],
        metabolicAdaptEnabled: false,
        metabolicAdaptPct: 0,
      }),
    );
    const withPlannerAdapt = computePlannerTargets(
      basePlannerInput({
        weightAdaptMode: true,
        weightLogWeek: [90, 89.98, 89.96, 89.94, 89.92, 89.9],
        weightLogPeriod: 'daily',
        expectedLossKgWeek: 0.5,
        metabolicAdaptEnabled: true,
        metabolicAdaptPct: 10,
      }),
    );
    expect(withPlannerAdapt.kcal).toBe(withoutPlannerAdapt.kcal);
    expect(withPlannerAdapt.fats).toBe(withoutPlannerAdapt.fats);
    expect(withPlannerAdapt.carbs).toBe(withoutPlannerAdapt.carbs);
  });

  it('keeps standalone weightAdapt & metabolicAdapt working when V2 has no adaptation data', () => {
    localStorage.setItem(
      'he_nutrition_v2',
      JSON.stringify({ proteinGPerKg: 0, fatMinGPerKg: 0, dietWeeks: 0, weightHistory: [] }),
    );
    const baseline = computePlannerTargets(basePlannerInput());
    const adapted = computePlannerTargets(
      basePlannerInput({
        weightAdaptMode: true,
        weightLogWeek: [90, 90, 90, 90, 90, 90, 90],
        expectedLossKgWeek: 0.5,
        metabolicAdaptEnabled: true,
        metabolicAdaptPct: 10,
      }),
    );
    expect(adapted.kcal).toBeLessThan(baseline.kcal);
  });
});

describe('T1-A.3: planner-diary-adaptation partial-logging guard & alcohol energy logic', () => {
  const TARGET = { kcal: 2500, p: 160, f: 70, c: 300 };

  it('ignores incomplete yesterday (< max(400, 0.35 * target.kcal)) such as 50 kcal black coffee', () => {
    writeDiaryV2({
      '2026-11-28': { meals: { Завтрак: [{ name: 'Чёрный кофе', qty: 200, kcal: 50, p: 0, f: 0, c: 0 }] } },
    } as any);
    const r = computeRollingCompensation(TARGET, 7, '2026-11-29');
    expect(r.applied).toBe(false);
    expect(r.yesterday).toBeNull();
    expect(r.delta).toEqual({ kcal: 0, p: 0, f: 0, c: 0 });
  });

  it('enforces 400 kcal floor when 0.35 * target.kcal < 400 and skips partial older days', () => {
    const lowTarget = { kcal: 1000, p: 90, f: 35, c: 80 };
    writeDiaryV2({
      // 350 kcal < Math.max(400, 350) = 400 -> ignored
      '2026-11-28': { meals: { Завтрак: [{ name: 'Кофе с молоком', qty: 300, kcal: 350, p: 10, f: 10, c: 20 }] } },
      // 300 kcal older day -> also ignored
      '2026-11-27': { meals: { Перекус: [{ name: 'Йогурт', qty: 200, kcal: 300, p: 12, f: 8, c: 25 }] } },
    } as any);
    const r = computeRollingCompensation(lowTarget, 7, '2026-11-29');
    expect(r.applied).toBe(false);
    expect(r.delta).toEqual({ kcal: 0, p: 0, f: 0, c: 0 });
  });

  it('counts alcohol kcal as real energy intake (not a false deficit) while preserving protein deficit', () => {
    // 2026-11-27 (older day): 3000 kcal total, macroKcal = 100*4 + 50*9 + 150*4 = 1450 -> 1550 kcal alcohol.
    // Old buggy code treated effKcal = 1450 -> +1050 deficit -> positive delta.kcal!
    // Fixed code counts target.kcal - s.kcal = 2500 - 3000 = -500 (surplus -> negative delta.kcal),
    // while protein deficit remains 160 - 100 = +60g (positive delta.p).
    writeDiaryV2({
      '2026-11-27': { meals: { Ужин: [{ name: 'Стейк + вино', qty: 500, kcal: 3000, p: 100, f: 50, c: 150 }] } },
    } as any);
    const r = computeRollingCompensation(TARGET, 7, '2026-11-29');
    expect(r.applied).toBe(true);
    expect(r.delta.kcal).toBeLessThan(0);
    expect(r.delta.p).toBeGreaterThan(0);
  });

  it('treats alcohol consistently across yesterday and older days', () => {
    writeDiaryV2({
      '2026-11-28': { meals: { Ужин: [{ name: 'Пиво + закуска', qty: 500, kcal: 3000, p: 100, f: 50, c: 150 }] } },
    } as any);
    const yOnly = computeRollingCompensation(TARGET, 7, '2026-11-29');
    expect(yOnly.delta.kcal).toBeLessThan(0);
    expect(yOnly.delta.p).toBeGreaterThan(0);
  });
});

describe('T1-A.4: planner-food-interactions false positives, dose thresholds & Zn×Cu / Ca×Mg/Zn', () => {
  it('black_pepper does NOT falsely match Vitamin C synergy', () => {
    const w = detectMealInteractions([{ id: 'spice_black_pepper', amount: 2 }, { id: 'lentils', amount: 150 }]);
    expect(w.some(x => x.type === 'synergy' && x.text.includes('витамин C'))).toBe(false);

    const w2 = detectMealInteractions([{ id: 'black_pepper' }, { id: 'lentils' }]);
    expect(w2.some(x => x.type === 'synergy' && x.text.includes('витамин C'))).toBe(false);
  });

  it('bell_pepper and sweet_pepper still match Vitamin C synergy', () => {
    const w1 = detectMealInteractions([{ id: 'veg_bell_pepper_red', amount: 120 }, { id: 'lentils', amount: 150 }]);
    expect(w1.some(x => x.type === 'synergy' && x.text.includes('витамин C'))).toBe(true);

    const w2 = detectMealInteractions([{ id: 'sweet_pepper', amount: 100 }, { id: 'chickpeas', amount: 150 }]);
    expect(w2.some(x => x.type === 'synergy' && x.text.includes('витамин C'))).toBe(true);
  });

  it('almonds are not in HIGH_CALCIUM (no oxalate × Ca self-overlap or false conflict with spinach)', () => {
    const w1 = detectMealInteractions([{ id: 'almonds', amount: 50 }, { id: 'spinach', amount: 100 }]);
    expect(w1.some(x => x.type === 'conflict' && x.text.includes('Оксалаты × кальций'))).toBe(false);

    const w2 = detectMealInteractions([{ id: 'almonds', amount: 30 }, { id: 'almond_butter', amount: 30 }]);
    expect(w2.some(x => x.type === 'conflict' && x.text.includes('Оксалаты × кальций'))).toBe(false);
  });

  it('enforces dose thresholds when amount is provided (10g cheese + beef does NOT warn Ca×Fe)', () => {
    const smallCheese = detectMealInteractions([
      { id: 'cheese_hard', amount: 10 },
      { id: 'beef_lean', amount: 180 },
    ]);
    expect(smallCheese.some(x => x.text.includes('Кальций × железо'))).toBe(false);

    const largeDairy = detectMealInteractions([
      { id: 'cottage_cheese', amount: 150 },
      { id: 'beef_lean', amount: 180 },
    ]);
    expect(largeDairy.some(x => x.text.includes('Кальций × железо'))).toBe(true);
  });

  it('keeps piperine × curcumin synergy active for small culinary concentrate amounts', () => {
    const w = detectMealInteractions([
      { id: 'spice_black_pepper', amount: 1 },
      { id: 'turmeric', amount: 2 },
    ]);
    expect(w.some(x => x.type === 'synergy' && x.text.includes('пиперин'))).toBe(true);
  });

  it('detects Zn × Cu conflict above threshold and ignores trace garnish', () => {
    const conflict = detectMealInteractions([
      { id: 'seafood_oysters', amount: 120 },
      { id: 'cashew', amount: 30 },
    ]);
    expect(conflict.some(x => x.type === 'conflict' && x.text.includes('Цинк × медь'))).toBe(true);

    const liverCocoa = detectMealInteractions([
      { id: 'beef_liver', amount: 150 },
      { id: 'cocoa', amount: 25 },
    ]);
    expect(liverCocoa.some(x => x.type === 'conflict' && x.text.includes('Цинк × медь'))).toBe(true);

    const traceSesame = detectMealInteractions([
      { id: 'oysters', amount: 120 },
      { id: 'sesame_seeds', amount: 5 },
    ]);
    expect(traceSesame.some(x => x.text.includes('Цинк × медь'))).toBe(false);
  });

  it('detects Ca × Mg/Zn when dairy >= 80g is paired with pumpkin_seeds/almonds/cashew', () => {
    const w = detectMealInteractions([
      { id: 'cottage_cheese', amount: 150 },
      { id: 'pumpkin_seeds', amount: 30 },
    ]);
    expect(w.some(x => x.type === 'conflict' && x.text.includes('Кальций × магний/цинк'))).toBe(true);

    const wAlmond = detectMealInteractions([
      { id: 'milk', amount: 200 },
      { id: 'almonds', amount: 25 },
    ]);
    expect(wAlmond.some(x => x.type === 'conflict' && x.text.includes('Кальций × магний/цинк'))).toBe(true);

    const smallDairy = detectMealInteractions([
      { id: 'cheese_hard', amount: 50 },
      { id: 'pumpkin_seeds', amount: 30 },
    ]);
    expect(smallDairy.some(x => x.text.includes('Кальций × магний/цинк'))).toBe(false);
  });
});
