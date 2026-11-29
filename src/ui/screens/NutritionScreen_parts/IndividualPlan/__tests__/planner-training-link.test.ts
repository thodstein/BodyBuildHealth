/**
 * planner-training-link.test.ts — «Привязать рацион к тренировке» реально строит день вокруг сессии,
 * БУЧ привязан к ударным тренировкам, спецприём можно привязать к пред-/пост-трену.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { applyCarbPeriodizationMods } from '../planner-carb-periodization';
import { SPECIAL_MEAL_TIMING_TARGETS, effectiveSpecialMealTarget } from '../planner-special-meal-state';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';

const base = (over: Partial<MealPlanInput> = {}): MealPlanInput => ({
  weightKg: 90,
  lbmKg: 73.8,
  bodyFatPct: 18,
  sex: 'male',
  goalKcal: 3000,
  goalProteinG: 180,
  goalFatG: 72,
  goalCarbsG: 408,
  mealsCount: 5,
  isTrainingDay: true,
  trainStartMin: 17 * 60 + 30,
  trainDurationMin: 90,
  allowIntraWorkout: true,
  budget: 'medium',
  dayOffset: 0,
  cyclePhase: 'course',
  variety: 'max',
  eveningLowCarb: false,
  ...over,
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('БУЧ привязан к тренировкам (3 ударных дня цикла)', () => {
  const high = new Set([0, 2, 4]);

  it('высокие дни — только из набора ударных', () => {
    for (const offset of [0, 1, 2, 3, 4, 5, 6]) {
      const m = applyCarbPeriodizationMods('butch', offset, true, high);
      if (high.has(offset)) expect(m.dayCarbMod, `offset ${offset}`).toBeGreaterThan(1);
      else expect(m.dayCarbMod, `offset ${offset}`).toBeLessThan(1);
    }
  });

  it('без набора — прежнее поведение (все тренировки высокие)', () => {
    const m = applyCarbPeriodizationMods('butch', 1, true);
    expect(m.dayCarbMod).toBeGreaterThan(1);
    const rest = applyCarbPeriodizationMods('butch', 1, false);
    expect(rest.dayCarbMod).toBeLessThan(1);
  });
});

describe('Спецприём, привязанный к тренировке', () => {
  it('«Время приёма» знает пред-/пост-трен', () => {
    expect(SPECIAL_MEAL_TIMING_TARGETS.pre_train).toBe('Предтрен');
    expect(SPECIAL_MEAL_TIMING_TARGETS.post_train).toBe('Пост-трен');
    expect(effectiveSpecialMealTarget('', 'pre_train')).toBe('Предтрен');
    expect(effectiveSpecialMealTarget('', 'post_train')).toBe('Пост-трен');
  });

  it('custom-спецприём на «Предтрен» реально меняет предтрен-окно', () => {
    const plain = buildDayPlan(base());
    const custom = buildDayPlan(
      base({ specialMealOverride: [{ targetLabel: 'Предтрен', kind: 'custom', p: 30, c: 80, f: 5 }] }),
    );
    const preOf = (p: any) => (p.meals || []).find((m: any) => m?.type === 'preworkout');
    expect(preOf(plain), 'предтрен-окно должно быть в трен-день').toBeTruthy();
    expect(preOf(custom)).toBeTruthy();
    expect(Number(preOf(custom)?.totals?.c) || 0).not.toBe(Number(preOf(plain)?.totals?.c) || 0);
    expect((custom.notes || []).join(' | ')).toMatch(/Предтрен/);
  });

  it('на день отдыха предтрен-спецприём честно сообщает, что применять некуда', () => {
    const rest = buildDayPlan(
      base({
        isTrainingDay: false,
        allowIntraWorkout: false,
        specialMealOverride: [{ targetLabel: 'Предтрен', kind: 'custom', p: 30, c: 40 }],
      }),
    );
    const noted = (rest.notes || []).some((n: string) => /Спецприём «Предтрен» не применён/.test(n));
    const hasPre = (rest.meals || []).some((m: any) => m?.type === 'preworkout');
    expect(hasPre || noted, 'спецприём исчез молча').toBe(true);
  });
});
