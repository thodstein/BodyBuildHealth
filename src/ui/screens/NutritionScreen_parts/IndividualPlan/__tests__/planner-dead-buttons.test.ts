/**
 * planner-dead-buttons.test.ts — button-audit (2026-11-29): «показано ≠ применено».
 *
 * Покрывает два движковых дефекта из аудита планировщика:
 *  1. E: спецприём «Перед сном» с явными углеводами игнорировался — движок брал только
 *     настройку «Ночь — угли» (`input.nightCarbsG`), а `specialMealOverride.c` не читал.
 *  2. E: рецептурный контур переписывал приём, занятый спецприёмом, — введённые
 *     пользователем макросы приёма исчезали после посадки блюд.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { assembleRecipeDay, type PlanMealLike } from '../planner-recipe-mode';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import type { Recipe } from '../../../../../engines/nutrition-periodization.engine';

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
  isTrainingDay: false,
  trainStartMin: 1050,
  trainDurationMin: 60,
  allowIntraWorkout: false,
  budget: 'medium',
  dayOffset: 0,
  cyclePhase: 'course',
  variety: 'max',
  eveningLowCarb: false,
  ...over,
});

const presleepOf = (plan: any) =>
  (plan?.meals || []).find((m: any) => m?.type === 'presleep' || /перед\s*сном|pre-sleep/i.test(m?.label || ''));

const carbsOfMeal = (m: any): number => {
  const items = Array.isArray(m?.items) ? m.items : [];
  if (items.length > 0) return items.reduce((s: number, it: any) => s + (Number(it.c) || 0), 0);
  return Number(m?.totals?.c) || 0;
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('E: спецприём «Перед сном» реально задаёт угли слота', () => {
  it('override c=40 даёт ночному приёму заметно больше углеводов, чем без override', () => {
    const plain = buildDayPlan(base({ nightCarbsG: 0 }));
    const withSm = buildDayPlan(
      base({
        nightCarbsG: 0,
        specialMealOverride: [{ targetLabel: 'Перед сном', kind: 'custom', p: 40, c: 40, f: 8 }],
      }),
    );
    const plainNight = presleepOf(plain);
    const smNight = presleepOf(withSm);
    expect(plainNight, 'pre-sleep приём должен существовать в обоих планах').toBeTruthy();
    expect(smNight).toBeTruthy();
    expect(carbsOfMeal(smNight as any)).toBeGreaterThan(carbsOfMeal(plainNight as any) + 10);
  });

  it('без override настройка «Ночь — угли» остаётся источником истины', () => {
    const zero = buildDayPlan(base({ nightCarbsG: 0 }));
    const withNight = buildDayPlan(base({ nightCarbsG: 40 }));
    expect(carbsOfMeal(presleepOf(withNight) as any)).toBeGreaterThan(carbsOfMeal(presleepOf(zero) as any));
  });
});

describe('E: рецептурный контур не переписывает приём, занятый спецприёмом', () => {
  const food = (id: string) => FOOD_DB.find((f) => f.id === id) as any;
  const mkRecipe = (name: string, meal: Recipe['meal'], ing: [string, number][]): Recipe => {
    let kcal = 0,
      p = 0,
      f = 0,
      c = 0;
    for (const [id, g] of ing) {
      const fd = food(id);
      const k = g / 100;
      p += (fd?.protein || 0) * k;
      f += (fd?.fat || 0) * k;
      c += (fd?.carbs || 0) * k;
    }
    kcal = Math.round(4 * p + 9 * f + 4 * c);
    return {
      name,
      meal,
      prepTimeMin: 10,
      kcal,
      protein: Math.round(p * 10) / 10,
      fat: Math.round(f * 10) / 10,
      carbs: Math.round(c * 10) / 10,
      ingredientIds: ing.map(([id]) => id),
      portions: Object.fromEntries(ing.map(([id, g]) => [id, g])),
      ingredients: ing.map(([id, g]) => `${food(id)?.name || id} ${g} г`),
      instructions: ['Готовить', 'Подать'],
      tags: ['высокий белок'],
      difficulty: 'easy',
    } as unknown as Recipe;
  };

  const pool: Recipe[] = [
    mkRecipe('Курица-рис обед', 'lunch', [
      ['chicken_breast', 150],
      ['rice_white', 120],
    ]),
    mkRecipe('Индейка-гречка обед', 'lunch', [
      ['turkey_breast', 150],
      ['buckwheat', 120],
    ]),
    mkRecipe('Омлет-овсянка завтрак', 'breakfast', [
      ['egg_whole', 150],
      ['oats', 70],
    ]),
  ];

  const mkItems = (): any[] => {
    const ch = food('chicken_breast');
    const rice = food('rice_white');
    const mk = (fd: any, g: number) => {
      const k = g / 100;
      const p = Math.round((fd.protein || 0) * k);
      const f = Math.round((fd.fat || 0) * k);
      const c = Math.round((fd.carbs || 0) * k);
      return { id: fd.id, name: fd.name, amount: g, p, f, c, kcal: Math.round(4 * p + 9 * f + 4 * c) };
    };
    return [mk(ch, 150), mk(rice, 120)];
  };

  const mkMeals = (): PlanMealLike[] =>
    [
      {
        label: 'Завтрак',
        time: '08:00',
        items: mkItems(),
        totals: { kcal: 0, p: 0, f: 0, c: 0 },
        target: { p: 40, c: 60, f: 15 },
      },
      {
        label: 'Обед',
        time: '13:00',
        items: mkItems(),
        totals: { kcal: 0, p: 0, f: 0, c: 0 },
        target: { p: 45, c: 70, f: 18 },
      },
    ] as any;

  const run = (special?: Set<string>) =>
    assembleRecipeDay({
      meals: mkMeals(),
      pool,
      targets: { kcal: 2600, p: 170, f: 75, c: 300 },
      excludedIds: new Set<string>(),
      maxPrepTimeMin: 120,
      usedNamesAcrossDays: new Set<string>(),
      goal: 'mass',
      ...(special ? { specialMealTargetLabels: special } : {}),
    } as any) as any;

  it('без метки спецприёма рецепт садится в обед', () => {
    const res = run();
    const lunch = (res.meals || []).find((m: any) => m.label === 'Обед');
    expect(lunch?.recipeApplied).toBeTruthy();
  });

  it('обед, занятый спецприёмом, остаётся продуктовым (макросы пользователя целы)', () => {
    const res = run(new Set(['Обед']));
    const lunch = (res.meals || []).find((m: any) => m.label === 'Обед');
    const breakfast = (res.meals || []).find((m: any) => m.label === 'Завтрак');
    expect(lunch?.recipeApplied).toBeFalsy();
    expect(lunch?.items?.length).toBeGreaterThan(0);
    // завтрак по-прежнему собирается рецептом — пропуск не «выключает» контур целиком
    expect(breakfast?.recipeApplied).toBeTruthy();
  });

  it('«Перекус» накрывает и «Перекус 2» (движок отдаёт snack2 с суффиксом)', () => {
    // Метка из настроек — «Перекус», собранный приём — «Перекус 2»: сравнение по includes.
    const meals = [
      ...mkMeals(),
      {
        label: 'Перекус 2',
        time: '16:00',
        items: mkItems(),
        totals: { kcal: 0, p: 0, f: 0, c: 0 },
        target: { p: 20, c: 30, f: 8 },
      },
    ] as any;
    const res = assembleRecipeDay({
      meals,
      pool: [
        ...pool,
        mkRecipe('Творог-банан перекус', 'snack', [
          ['cottage_cheese_0', 150],
          ['banana', 100],
        ]),
      ],
      targets: { kcal: 2600, p: 170, f: 75, c: 300 },
      excludedIds: new Set<string>(),
      maxPrepTimeMin: 120,
      usedNamesAcrossDays: new Set<string>(),
      goal: 'mass',
      specialMealTargetLabels: new Set(['Перекус']),
    } as any) as any;
    const snack2 = (res.meals || []).find((m: any) => m.label === 'Перекус 2');
    expect(snack2?.recipeApplied).toBeFalsy();
  });
});
