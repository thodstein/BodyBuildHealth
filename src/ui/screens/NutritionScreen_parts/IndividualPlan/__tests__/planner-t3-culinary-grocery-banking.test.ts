import { describe, it, expect } from 'vitest';
import {
  RAW_TO_COOKED_PROTEIN,
  cookedProteinYield,
  formatHouseholdUnit,
} from '../planner-weight-mode';
import { buildMealPrep } from '../planner-mealprep';
import {
  estimateItemPriceRub,
  filterCartExportItems,
  mapFoodAisle,
  summarizeSmartGrocery,
} from '../planner-grocery-smart';
import { buildCalorieBankingSchedule } from '../planner-calorie-banking';

describe('Wave T3-A: Culinary Realism, Smart Grocery & Calorie Banking', () => {
  describe('planner-weight-mode: cooked protein yield & household units', () => {
    it('returns realistic cooked protein yields for meat/fish/potato and 1.0 for raw salads', () => {
      expect(RAW_TO_COOKED_PROTEIN.chicken_breast).toBeGreaterThan(0.65);
      expect(RAW_TO_COOKED_PROTEIN.chicken_breast).toBeLessThan(0.8);

      const chk = cookedProteinYield('chicken_breast', 200);
      expect(chk.factor).toBeLessThan(0.8);
      expect(chk.cookedGrams).toBe(Math.round(200 * chk.factor));

      const sal = cookedProteinYield('salmon', 150);
      expect(sal.factor).toBeLessThan(0.9);
      expect(sal.cookedGrams).toBeLessThan(150);

      const cuc = cookedProteinYield('cucumber', 150);
      expect(cuc.factor).toBe(1);
      expect(cuc.cookedGrams).toBe(150);
    });

    it('formats intuitive household units for common foods', () => {
      expect(formatHouseholdUnit('egg_whole', 110)).toMatch(/2\s*шт|яйц/i);
      expect(formatHouseholdUnit('olive_oil', 14)).toMatch(/1\s*ст\.л\./i);
      expect(formatHouseholdUnit('whey_isolate', 30)).toMatch(/1\s*скуп/i);
      expect(formatHouseholdUnit('banana', 120)).toMatch(/1\s*шт/i);
      expect(formatHouseholdUnit('unknown_mystery_item_xyz', 100)).toBeNull();
    });
  });

  describe('planner-mealprep: multi-day batch aggregation & parallel wall-clock time', () => {
    it('aggregates multi-day batch grams and computes parallel time <= linear sum', () => {
      const makeDay = (offset: number) => ({
        dayOffset: offset,
        meals: [
          {
            label: 'Обед',
            items: [
              { id: 'chicken_breast', name: 'Куриная грудка', amount: 200, role: 'protein', category: 'meat' },
              { id: 'rice_white', name: 'Рис белый', amount: 100, role: 'carb_slow', category: 'grain' },
              { id: 'broccoli', name: 'Брокколи', amount: 150, role: 'veg', category: 'vegetable' },
            ],
          },
        ],
      });
      const threeDay = { days: [makeDay(0), makeDay(1), makeDay(2)] };
      const res = buildMealPrep({
        mealPrepDays: 3,
        dayPlan: makeDay(0),
        threeDayPlan: threeDay,
        weekPlan: null,
        batchCooking: true,
      });
      expect(res).not.toBeNull();
      expect(res!.batches && res!.batches.length).toBeGreaterThanOrEqual(2);
      const chickenBatch = res!.batches!.find((b) => /курин|chicken/i.test(b.name + ' ' + b.key));
      expect(chickenBatch).toBeTruthy();
      expect(chickenBatch!.totalGrams).toBe(600);
      expect(chickenBatch!.daysCount).toBe(3);
      expect(res!.parallelTimeMin).toBeDefined();
      const linearSum = res!.steps.reduce((s, st) => s + (st.duration || 0), 0);
      expect(res!.parallelTimeMin!).toBeLessThanOrEqual(linearSum);
    });
  });

  describe('planner-grocery-smart: aisles, tiered pricing & pantry exclusion', () => {
    it('prices salmon and whey higher per kg than potatoes and oats', () => {
      const salmonPrice = estimateItemPriceRub({ id: 'salmon', name: 'Лосось', grams: 1000, category: 'fish' });
      const wheyPrice = estimateItemPriceRub({ id: 'whey_isolate', name: 'Изолят', grams: 1000, category: 'supplement' });
      const potatoPrice = estimateItemPriceRub({ id: 'potato', name: 'Картофель', grams: 1000, category: 'carb' });
      const oatsPrice = estimateItemPriceRub({ id: 'oatmeal', name: 'Овсянка', grams: 1000, category: 'grain' });

      expect(salmonPrice).toBeGreaterThan(potatoPrice * 5);
      expect(wheyPrice).toBeGreaterThan(oatsPrice * 5);
    });

    it('groups non-overlapping aisles and excludes checked pantry items on cart export', () => {
      const items = [
        { id: 'chicken_breast', name: 'Куриная грудка', grams: 600, category: 'meat' },
        { id: 'egg_whole', name: 'Яйца куриные', grams: 330, category: 'eggs' },
        { id: 'potato', name: 'Картофель', grams: 1000, category: 'carb' },
        { id: 'broccoli', name: 'Брокколи', grams: 500, category: 'vegetable' },
      ];
      expect(mapFoodAisle(items[2])).not.toBe(mapFoodAisle(items[3]));

      const checked = new Set(['Картофель']);
      const summary = summarizeSmartGrocery(items, checked);
      expect(summary.inPantryCount).toBe(1);
      expect(summary.toBuyCount).toBe(3);
      expect(summary.totalCostRub).toBeGreaterThan(0);

      const exported = filterCartExportItems(items, checked);
      expect(exported.map((i) => i.name)).not.toContain('Картофель');
      expect(exported).toHaveLength(3);
    });
  });

  describe('planner-calorie-banking: weekly conservation & macro floors', () => {
    it('preserves weekly calorie sum while protecting protein and hormonal fat floor', () => {
      const sched = buildCalorieBankingSchedule({
        baseDailyKcal: 2400,
        daysCount: 7,
        eventDayOffset: 5,
        eventBoostPct: 0.25,
        weightKg: 80,
        proteinG: 160,
        fatG: 65,
      });
      expect(sched).toHaveLength(7);
      const totalKcal = sched.reduce((s, d) => s + d.kcal, 0);
      expect(totalKcal).toBe(2400 * 7);

      const sat = sched[5];
      expect(sat.role).toBe('event');
      expect(sat.deltaKcal).toBe(600);
      expect(sat.kcal).toBe(3000);

      for (const d of sched) {
        expect(d.p).toBeGreaterThanOrEqual(80 * 1.6);
        expect(d.f).toBeGreaterThanOrEqual(30);
        if (d.role === 'bank') {
          expect(d.deltaKcal).toBeLessThan(0);
          expect(Math.abs(d.deltaKcal)).toBeLessThanOrEqual(Math.round(2400 * 0.15) + 1);
        }
      }
    });
  });
});
