import { describe, it, expect } from 'vitest';
import { stepLocalIsoDate, parseLocalIsoDate, localIsoDate } from '../planner-date-utils';
import { mergePlanDayIntoDiary } from '../planner-plan-write';
import { applyBBNutritionToTargets } from '../planner-bb-nutrition';
import { buildShoppingFromPlans } from '../planner-recipe-mode';
import { analyzeMicroCoverage } from '../planner-micro-coverage';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';

describe('Wave N5 — diary local-date sync, BB-Auto handoff, shopping & lab/micro closure', () => {
  it('stepLocalIsoDate handles month-end, leap-year, year-rollover & DST without UTC -1 shift', () => {
    expect(stepLocalIsoDate('2026-01-31', 1)).toBe('2026-02-01');
    expect(stepLocalIsoDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(stepLocalIsoDate('2024-02-29', 1)).toBe('2024-03-01');
    expect(stepLocalIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(stepLocalIsoDate('2026-03-07', 7)).toBe('2026-03-14');
    expect(stepLocalIsoDate('2026-10-31', 7)).toBe('2026-11-07');

    const d = parseLocalIsoDate('2026-05-10');
    expect(d).not.toBeNull();
    expect(localIsoDate(d!)).toBe('2026-05-10');
  });

  it('mergePlanDayIntoDiary is idempotent per local date and never duplicates items on re-run', () => {
    const diary: Record<string, any> = {};
    const dayPlan = {
      meals: [
        {
          label: 'Завтрак',
          type: 'breakfast',
          time: '08:00',
          items: [
            { id: 'oats', name: 'Овсянка', amount: 80, kcal: 290, p: 10, f: 5, c: 50 },
            { id: 'egg_whole', name: 'Яйцо куриное', amount: 150, kcal: 215, p: 19, f: 15, c: 1 },
          ],
        },
      ],
    };

    const date0 = stepLocalIsoDate('2026-12-31', 0);
    const date1 = stepLocalIsoDate('2026-12-31', 1);
    const first = mergePlanDayIntoDiary(diary, dayPlan, date0);
    expect(first.added).toBe(2);
    expect(first.skipped).toBe(0);

    const repeat = mergePlanDayIntoDiary(diary, dayPlan, date0);
    expect(repeat.added).toBe(0);
    expect(repeat.skipped).toBe(2);

    const nextDay = mergePlanDayIntoDiary(diary, dayPlan, date1);
    expect(nextDay.added).toBe(2);
    expect(Object.keys(diary).sort()).toEqual(['2026-12-31', '2027-01-01']);
  });

  it('applyBBNutritionToTargets cycles carbs on train vs rest day and respects locked/cleared states', () => {
    const bbNote = { kcal: 2600, trainDays: [1, 3, 5] };

    const train = applyBBNutritionToTargets({
      protein: 170,
      fats: 70,
      carbs: 320,
      kcal: 2590,
      bbNote,
      todayDow: 1,
      locked: false,
    });
    expect(train.isTrainToday).toBe(true);
    expect(train.carbs).toBeGreaterThan(320);

    const rest = applyBBNutritionToTargets({
      protein: 170,
      fats: 70,
      carbs: 320,
      kcal: 2590,
      bbNote,
      todayDow: 2,
      locked: false,
    });
    expect(rest.isTrainToday).toBe(false);
    expect(rest.carbs).toBeLessThan(320);

    const manual = applyBBNutritionToTargets({
      protein: 170,
      fats: 70,
      carbs: 320,
      kcal: 2590,
      bbNote,
      todayDow: 1,
      locked: true,
    });
    expect(manual.protein).toBe(170);
    expect(manual.fats).toBe(70);
    expect(manual.carbs).toBe(320);
    expect(manual.kcal).toBe(2590);

    const cleared = applyBBNutritionToTargets({
      protein: 170,
      fats: 70,
      carbs: 320,
      kcal: 2590,
      bbNote: null,
      todayDow: 1,
    });
    expect(cleared.isTrainToday).toBeNull();
    expect(cleared.carbs).toBe(320);
  });

  it('buildShoppingFromPlans aggregates exact amounts & dayCount without double-counting', () => {
    const day0 = {
      meals: [
        {
          items: [
            { id: 'chicken_breast', name: 'Куриная грудка', amount: 200, kcal: 220, p: 46, f: 2, c: 0 },
            { id: 'rice_white', name: 'Рис белый', amount: 150, kcal: 195, p: 4, f: 0.5, c: 42 },
          ],
        },
      ],
    };
    const day1 = {
      meals: [
        {
          items: [
            { id: 'chicken_breast', name: 'Куриная грудка', amount: 180, kcal: 198, p: 41.4, f: 1.8, c: 0 },
            { id: 'olive_oil', name: 'Оливковое масло', amount: 10, kcal: 88, p: 0, f: 10, c: 0 },
          ],
        },
      ],
    };
    const list = buildShoppingFromPlans([day0, day1]);
    const chicken = list.find((x) => x.id === 'chicken_breast');
    const rice = list.find((x) => x.id === 'rice_white');
    const oil = list.find((x) => x.id === 'olive_oil');
    expect(chicken?.amount).toBe(380);
    expect(chicken?.dayCount).toBe(2);
    expect(rice?.amount).toBe(150);
    expect(rice?.dayCount).toBe(1);
    expect(oil?.amount).toBe(10);
  });

  it('analyzeMicroCoverage marks missing nutrients unknown cleanly and buildDayPlanV2 preserves knownRatio & manual lock with labs', () => {
    const cov = analyzeMicroCoverage({ Ca: 800, Fe: 12 }, 'male', 80, undefined, false);
    expect(cov.knownRatio).toBeLessThan(1);
    expect(cov.knownRatio).toBeGreaterThan(0);
    const zn = cov.coverage.find((c) => c.nutrient === 'Zn');
    expect(zn?.known).toBe(false);
    expect(zn?.status).toBe('unknown');
    expect(cov.deficits.some((d) => d.includes('Цинк'))).toBe(false);

    const plan = buildDayPlan({
      weightKg: 82,
      sex: 'male',
      goal: 'cut',
      goalKcal: 2200,
      goalProteinG: 175,
      goalFatG: 65,
      goalCarbsG: 229,
      mealsCount: 4,
      kbjuMode: 'manual',
      manualTargetsLocked: true,
      labValues: { GLUCOSE: 7.2, ALT: 65 },
      seed: 11,
    } as unknown as MealPlanInput);
    expect(typeof plan.microSummary?.knownRatio).toBe('number');
    expect(plan.microSummary!.knownRatio!).toBeGreaterThan(0);
    const devK = (Math.abs(plan.totals.kcal - 2200) / 2200) * 100;
    const devP = (Math.abs(plan.totals.p - 175) / 175) * 100;
    const devF = (Math.abs(plan.totals.f - 65) / 65) * 100;
    const devC = (Math.abs(plan.totals.c - 229) / 229) * 100;
    expect(Math.max(devK, devP, devF, devC)).toBeLessThanOrEqual(2.05);
  });
});
