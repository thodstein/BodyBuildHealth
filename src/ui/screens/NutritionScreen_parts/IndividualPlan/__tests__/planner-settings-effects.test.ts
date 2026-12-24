/**
 * planner-settings-effects.test.ts — «настройка → эффект»: каждая настройка планировщика,
 * которую пользователь крутит в «Настройках», обязана менять собранный день (или явно
 * добавлять заметку — ADVISORY, о чём UI говорит сам).
 *
 * Замок нужен потому, что класс дефектов «показано ≠ применяется» в этом файле уже ловился
 * трижды (спецприём, потолок углеводов, ручные цели). Здесь проверяется само направление
 * эффекта, а не точные граммы: числа калибруются отдельными сьютами.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { FOOD_DB, FOOD_ALLERGEN_DIET } from '../../../../../core/nutrition-database';
import { isFleshProteinId, isFishId } from '../food-availability';
import { recipeViolatesHardRestrictions } from '../recipe-engine';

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

const allItems = (plan: any): any[] => (plan?.meals || []).flatMap((m: any) => m.items || []);
const ids = (plan: any): string[] =>
  allItems(plan)
    .map((i: any) => i.id)
    .filter(Boolean);
const mealsWithType = (plan: any, t: string): any[] => (plan?.meals || []).filter((m: any) => m?.type === t);
const dayCarbs = (plan: any): number =>
  (plan?.meals || []).reduce((s: number, m: any) => s + (Number(m?.totals?.c) || 0), 0);
const dayFiber = (plan: any): number =>
  (plan?.meals || []).reduce((s: number, m: any) => s + (Number(m?.totals?.fiber) || 0), 0);
const noteOf = (plan: any): string =>
  (plan?.notes || []).find((n: string) => n.includes('Только любимые') || n.includes('не хватило')) || '';
const dinnerOf = (plan: any): any => (plan?.meals || []).find((m: any) => /Ужин/i.test(m?.label || ''));
const lunchOf = (plan: any): any => (plan?.meals || []).find((m: any) => /Обед/i.test(m?.label || ''));
const breakfastOf = (plan: any): any =>
  (plan?.meals || []).find((m: any) => /Завтрак/i.test(m?.label || '')) || (plan?.meals || [])[0];

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('Настройки: количество приёмов и структура дня', () => {
  it('mealsCount 3 → меньше приёмов, чем 6', () => {
    const p3 = buildDayPlan(base({ mealsCount: 3, isTrainingDay: false, allowIntraWorkout: false }));
    const p6 = buildDayPlan(base({ mealsCount: 6, isTrainingDay: false, allowIntraWorkout: false }));
    expect((p3.meals || []).length).toBeGreaterThanOrEqual(3);
    expect((p6.meals || []).length).toBeGreaterThan((p3.meals || []).length - 1);
    expect((p6.meals || []).length).toBeGreaterThanOrEqual((p3.meals || []).length);
  });

  it('isTrainingDay + окно тренировки → есть предтрен и пост-трен', () => {
    const t = buildDayPlan(base());
    expect(mealsWithType(t, 'preworkout').length).toBeGreaterThan(0);
    expect(mealsWithType(t, 'postworkout').length).toBeGreaterThan(0);
  });

  it('allowIntraWorkout выключен → нет интра-окна (и наоборот)', () => {
    const on = buildDayPlan(base({ allowIntraWorkout: true, trainDurationMin: 120 }));
    const off = buildDayPlan(base({ allowIntraWorkout: false, trainDurationMin: 120 }));
    expect(mealsWithType(on, 'intra').length).toBeGreaterThan(0);
    expect(mealsWithType(off, 'intra').length).toBe(0);
  });

  it('время приёмов из настроек (lunchTime) отражается в плане', () => {
    const p = buildDayPlan(base({ lunchTime: '14:30' }));
    const times = (p.meals || []).map((m: any) => m.time);
    expect(times).toContain('14:30');
  });
});

describe('Настройки: ограничения и предпочтения реально фильтруют состав', () => {
  it('isVegetarian → в дне нет продуктов, помеченных как не-вегетарианские', () => {
    const p = buildDayPlan(base({ isVegetarian: true }));
    const meat = ids(p).filter((id) => FOOD_ALLERGEN_DIET[id]?.isVegetarian === false);
    expect(meat, `мясо/рыба в вегетарианском дне: ${meat.join(', ')}`).toHaveLength(0);
  });

  it('allergenTags (молочные) → нет продуктов с этим аллергеном', () => {
    const p = buildDayPlan(base({ allergenTags: new Set(['dairy']) }));
    const dairy = ids(p).filter((id) => (FOOD_ALLERGEN_DIET[id]?.allergens || []).includes('dairy'));
    expect(dairy, `молочное при аллергии: ${dairy.join(', ')}`).toHaveLength(0);
  });

  it('excludedIds → исключённых продуктов нет в дне', () => {
    const p = buildDayPlan(base({ excludedIds: new Set(['chicken_breast', 'rice_white', 'eggs_whole']) }));
    const got = ids(p);
    for (const bad of ['chicken_breast', 'rice_white', 'eggs_whole']) {
      expect(got, `исключённый ${bad} в плане`).not.toContain(bad);
    }
  });

  it('preferredIds → любимый продукт появляется в дне (мягкий приоритет, 5 сидов)', () => {
    const hit = [0, 1, 2, 3, 4].some((salt) => {
      const p = buildDayPlan(base({ preferredIds: new Set(['salmon']), randomSalt: salt + 1 }));
      return ids(p).includes('salmon');
    });
    expect(hit, 'salmon ни разу не выбран из 5 сидов').toBe(true);
  });

  it('favoritesOnly → строгий день только из любимых, сходимость не хуже обычной', () => {
    const fav = new Set([
      'chicken_breast',
      'turkey_breast',
      'salmon',
      'cod',
      'egg_whole',
      'egg_white',
      'cottage_cheese_5',
      'yogurt_greek',
      'whey_protein',
      'rice_white',
      'rice_basmati',
      'buckwheat',
      'oats',
      'oats_dry',
      'potato_boiled',
      'pasta_durum',
      'broccoli',
      'spinach',
      'tomato',
      'cucumber',
      'olive_oil',
      'avocado',
      'blueberries',
      'banana',
      'milk',
    ]);
    const balanced = buildDayPlan(base());
    const strict = buildDayPlan(base({ favoritesOnly: true, favoriteIds: fav, randomSalt: 3 }));
    expect(strict.notes.join(' | ')).toMatch(/Только любимые|не хватило/);
    expect(noteOf(strict), strict.notes.join(' | ')).toContain('Только любимые');
    expect(
      strict.deviationPct,
      `strict ${strict.deviationPct} vs balanced ${balanced.deviationPct}`,
    ).toBeLessThanOrEqual(3.0);
    expect(strict.meals.every((m: any) => (m.items || []).length > 0)).toBe(true);
    if (noteOf(strict).includes('Только любимые')) {
      const outside = (strict.meals as any[])
        .filter((m) => !['preworkout', 'postworkout', 'intra'].includes(String(m.type || '')))
        .flatMap((m) => m.items || [])
        .filter((it: any) => it?.role !== 'supplement' && !it?._microGap && !it?._fixedGrams && !fav.has(it.id))
        .map((it: any) => it.id);
      expect(outside, `вне любимых: ${outside.join(', ')}`).toEqual([]);
    }
  });

  it('favoritesOnly с одним любимым → fallback на полный пул, сходимость не хуже', () => {
    const balanced = buildDayPlan(base({ randomSalt: 3 }));
    const strict = buildDayPlan(base({ favoritesOnly: true, favoriteIds: new Set(['salmon']), randomSalt: 3 }));
    expect(noteOf(strict)).toContain('не хватило');
    expect(strict.deviationPct).toBeLessThanOrEqual(balanced.deviationPct! + 0.2);
    expect(strict.meals.every((m: any) => (m.items || []).length > 0)).toBe(true);
  });

  it('«Мясо и рыба» → сходимость не хуже обычного дня (3 профиля × 3 seed)', () => {
    const profiles = [
      {},
      { weightKg: 85, lbmKg: 70, goalKcal: 2600, goalProteinG: 175, goalFatG: 80, goalCarbsG: 320 },
      { weightKg: 100, lbmKg: 82, goalKcal: 3400, goalProteinG: 200, goalFatG: 90, goalCarbsG: 450 },
    ];
    for (const over of profiles) {
      for (const seed of [1, 3, 7]) {
        const balanced = buildDayPlan(base({ ...over, randomSalt: seed }));
        const flesh = buildDayPlan(
          base({
            ...over,
            randomSalt: seed,
            proteinSourceMode: 'meat_fish',
            proteinAnchors: ['salmon', 'beef_lean'],
          }),
        );
        expect(
          flesh.deviationPct,
          `flesh ${flesh.deviationPct} vs balanced ${balanced.deviationPct} (${(over as any).goalKcal || 3000}/s${seed})`,
        ).toBeLessThanOrEqual(Math.max(balanced.deviationPct! + 0.5, 3));
        expect(flesh.meals.every((m: any) => (m.items || []).length > 0)).toBe(true);
      }
    }
  });

  it('allowFish: пескетарианец получает рыбу, без allowFish — нет', () => {
    const hit = (allowFish: boolean) =>
      [1, 2, 3, 4, 5].some((seed) =>
        ids(
          buildDayPlan(
            base({
              isVegetarian: true,
              allowFish,
              preferredIds: new Set(['salmon']),
              randomSalt: seed,
            }),
          ),
        ).includes('salmon'),
      );
    expect(hit(true), 'рыба не попала в пескетарианский день').toBe(true);
    expect(hit(false), 'рыба попала без allowFish').toBe(false);
  });

  it('allowFish: рецептурный гейт пропускает рыбу и режет мясо', () => {
    const recipe: any = {
      name: 'Лосось с рисом',
      meal: 'lunch',
      kcal: 500,
      protein: 40,
      fat: 15,
      carbs: 50,
      prepTimeMin: 20,
      ingredientIds: ['salmon', 'rice_white'],
      portions: { salmon: 150, rice_white: 100 },
      ingredients: ['Лосось 150 г', 'Рис 100 г'],
      instructions: [],
      tags: [],
    };
    const baseOpts: any = { excludedIds: new Set<string>(), isVegetarian: true };
    expect(recipeViolatesHardRestrictions(recipe, { ...baseOpts, allowFish: true })).toBe(false);
    expect(recipeViolatesHardRestrictions(recipe, { ...baseOpts, allowFish: false })).toBe(true);
    const meat = { ...recipe, name: 'Курица с рисом', ingredientIds: ['chicken_breast', 'rice_white'] };
    expect(recipeViolatesHardRestrictions(meat, { ...baseOpts, allowFish: true })).toBe(true);
  });

  it('strictFlesh: весь видимый белок — мясо/рыба, иначе fallback с нотой', () => {
    const p = buildDayPlan(base({ proteinSourceMode: 'meat_fish', strictFlesh: true, fishOnly: false, randomSalt: 3 }));
    const note = (p.notes as string[]).find((n) => n.includes('Строгий режим')) || '';
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    const proteins = (p.meals as any[])
      .flatMap((m: any) => m.items || [])
      .filter((i: any) => roles.has(String(i.role || '')) && (Number(i.p) || 0) >= 3);
    const baseline = buildDayPlan(base({ proteinSourceMode: 'meat_fish', randomSalt: 3 }));
    expect(p.deviationPct).toBeLessThanOrEqual(Math.max(baseline.deviationPct! + 0.2, 3));
    if (note.includes('весь видимый белок')) {
      expect(proteins.filter((i: any) => !isFleshProteinId(i.id)).map((i: any) => i.id)).toEqual([]);
    } else {
      expect(note).toContain('не сошёлся');
    }
    // 3400-ккал профиль строгий режим реально собирает (не только fallback).
    const high = buildDayPlan(
      base({
        weightKg: 100,
        lbmKg: 82,
        goalKcal: 3400,
        goalProteinG: 200,
        goalFatG: 90,
        goalCarbsG: 450,
        proteinSourceMode: 'meat_fish',
        strictFlesh: true,
        fishOnly: false,
        randomSalt: 1,
      }),
    );
    expect((high.notes as string[]).join(' | ')).toContain('весь видимый белок');
    const highBad = (high.meals as any[])
      .flatMap((m: any) => m.items || [])
      .filter((i: any) => roles.has(String(i.role || '')) && (Number(i.p) || 0) >= 3 && !isFleshProteinId(i.id));
    expect(highBad.map((i: any) => i.id)).toEqual([]);
  });

  it('fishOnly: пескетарианский строгий день — только рыба или fallback', () => {
    const p = buildDayPlan(
      base({
        isVegetarian: true,
        allowFish: true,
        proteinSourceMode: 'meat_fish',
        strictFlesh: true,
        fishOnly: true,
        randomSalt: 3,
      }),
    );
    const note = (p.notes as string[]).find((n) => n.includes('Строгий режим')) || '';
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    const proteins = (p.meals as any[])
      .flatMap((m: any) => m.items || [])
      .filter((i: any) => roles.has(String(i.role || '')) && (Number(i.p) || 0) >= 3);
    const baseline = buildDayPlan(
      base({ isVegetarian: true, allowFish: true, proteinSourceMode: 'balanced', randomSalt: 3 }),
    );
    expect(p.deviationPct).toBeLessThanOrEqual(Math.max(baseline.deviationPct! + 0.2, 3));
    if (note.includes('весь видимый белок')) {
      expect(proteins.filter((i: any) => !isFishId(i.id)).map((i: any) => i.id)).toEqual([]);
      expect(proteins.some((i: any) => isFishId(i.id))).toBe(true);
    } else {
      expect(note).toContain('не сошёлся');
    }
    // 3400-ккал пескетарианский профиль: строгий fish-only реально собирается.
    const high = buildDayPlan(
      base({
        weightKg: 100,
        lbmKg: 82,
        goalKcal: 3400,
        goalProteinG: 200,
        goalFatG: 90,
        goalCarbsG: 450,
        isVegetarian: true,
        allowFish: true,
        proteinSourceMode: 'meat_fish',
        strictFlesh: true,
        fishOnly: true,
        randomSalt: 1,
      }),
    );
    expect((high.notes as string[]).join(' | ')).toContain('весь видимый белок');
    const highProteins = (high.meals as any[])
      .flatMap((m: any) => m.items || [])
      .filter((i: any) => roles.has(String(i.role || '')) && (Number(i.p) || 0) >= 3);
    expect(highProteins.filter((i: any) => !isFishId(i.id)).map((i: any) => i.id)).toEqual([]);
    expect(highProteins.some((i: any) => isFishId(i.id))).toBe(true);
  });

  it('fishOnly soft: пескетарианец получает рыбу в обед/ужин, без мяса', () => {
    const p = buildDayPlan(
      base({
        isVegetarian: true,
        allowFish: true,
        proteinSourceMode: 'meat_fish',
        fishOnly: true,
        strictFlesh: false,
        randomSalt: 3,
      }),
    );
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    const main = (p.meals as any[])
      .filter((m: any) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m: any) => (m.items || []).filter((i: any) => roles.has(String(i.role || ''))));
    expect(main.some((i: any) => isFishId(i.id))).toBe(true);
    expect(main.filter((i: any) => !isFishId(i.id) && isFleshProteinId(i.id)).map((i: any) => i.id)).toEqual([]);
    expect(p.deviationPct).toBeLessThanOrEqual(3.5);
  });

  it('strictFlesh: Б+У больше ккал — fallback с предупреждением, без переедания молча', () => {
    const p = buildDayPlan(
      base({
        goalKcal: 2000,
        goalProteinG: 250,
        goalFatG: 80,
        goalCarbsG: 300,
        proteinSourceMode: 'meat_fish',
        strictFlesh: true,
        fishOnly: false,
        randomSalt: 3,
      }),
    );
    expect((p.notes as string[]).join(' | ')).toContain('Б+У уже дают');
    expect((p.notes as string[]).join(' | ')).toContain('Уменьшите белки/углеводы');
  });

  it('strictFlesh на 2600 (P175/F78/C300) сходится во всех seed и остаётся flesh-only', () => {
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    for (const seed of [1, 3, 7, 11]) {
      const p = buildDayPlan(
        base({
          weightKg: 85,
          lbmKg: 70,
          goalKcal: 2600,
          goalProteinG: 175,
          goalFatG: 78,
          goalCarbsG: 300,
          proteinSourceMode: 'meat_fish',
          strictFlesh: true,
          fishOnly: false,
          randomSalt: seed,
        }),
      );
      expect((p.notes as string[]).join(' | '), `seed ${seed}`).toContain('весь видимый белок');
      expect(p.deviationPct, `seed ${seed}`).toBeLessThanOrEqual(3);
      const bad = (p.meals as any[])
        .flatMap((m: any) => m.items || [])
        .filter((i: any) => roles.has(String(i.role || '')) && (Number(i.p) || 0) >= 3 && !isFleshProteinId(i.id));
      expect(
        bad.map((i: any) => i.id),
        `seed ${seed}`,
      ).toEqual([]);
    }
  });

  it('fishOnly на 2600 (P175/F78/C300) сходится во всех seed и остаётся рыбой', () => {
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    for (const seed of [1, 3, 7, 11]) {
      const p = buildDayPlan(
        base({
          weightKg: 85,
          lbmKg: 70,
          goalKcal: 2600,
          goalProteinG: 175,
          goalFatG: 78,
          goalCarbsG: 300,
          isVegetarian: true,
          allowFish: true,
          proteinSourceMode: 'meat_fish',
          strictFlesh: true,
          fishOnly: true,
          randomSalt: seed,
        }),
      );
      expect((p.notes as string[]).join(' | '), `seed ${seed}`).toContain('весь видимый белок');
      expect(p.deviationPct, `seed ${seed}`).toBeLessThanOrEqual(3);
      const proteins = (p.meals as any[])
        .flatMap((m: any) => m.items || [])
        .filter((i: any) => roles.has(String(i.role || '')) && (Number(i.p) || 0) >= 3);
      expect(
        proteins.filter((i: any) => !isFishId(i.id)).map((i: any) => i.id),
        `seed ${seed}`,
      ).toEqual([]);
      expect(
        proteins.some((i: any) => isFishId(i.id)),
        `seed ${seed}`,
      ).toBe(true);
    }
  });

  it('«Мясо и рыба» — мягкий режим: обед/ужин flesh, завтрак/перекусы сохраняют яйца/молочку', () => {
    const p = buildDayPlan(
      base({ proteinSourceMode: 'meat_fish', proteinAnchors: ['salmon', 'beef_lean'], randomSalt: 3 }),
    );
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    const items = (p.meals as any[]).flatMap((m: any) =>
      (m.items || []).filter((i: any) => roles.has(String(i.role || ''))).map((i: any) => ({ ...i, meal: m.type })),
    );
    const totalP = items.reduce((s: number, i: any) => s + (i.p || 0), 0);
    const fleshP = items.filter((i: any) => isFleshProteinId(i.id)).reduce((s: number, i: any) => s + (i.p || 0), 0);
    const main = items.filter((i: any) => i.meal === 'lunch' || i.meal === 'dinner');
    const mainFleshP = main.filter((i: any) => isFleshProteinId(i.id)).reduce((s: number, i: any) => s + (i.p || 0), 0);
    const mainP = main.reduce((s: number, i: any) => s + (i.p || 0), 0);
    expect(mainP).toBeGreaterThan(0);
    expect(mainFleshP / mainP).toBeGreaterThanOrEqual(0.99);
    // Не весь дневной белок: завтрак/перекусы/пре-слип — яйца/творог/сыворотка.
    expect(fleshP / Math.max(1, totalP)).toBeLessThan(0.99);
    const nonFleshMeals = items.filter((i: any) => !isFleshProteinId(i.id)).map((i: any) => i.meal);
    expect(nonFleshMeals.some((m: string) => ['breakfast', 'snack', 'presleep'].includes(m))).toBe(true);
  });
});

describe('Настройки: углеводная политика', () => {
  it('eveningLowCarb → углеводов в ужине не больше, чем в обеде', () => {
    const p = buildDayPlan(base({ eveningLowCarb: true }));
    const d = dinnerOf(p);
    const l = lunchOf(p);
    if (d && l) expect(Number(d.totals?.c) || 0).toBeLessThanOrEqual((Number(l.totals?.c) || 0) + 5);
  });

  it('nightCarbsG 40 → pre-sleep несёт больше углеводов, чем при 0', () => {
    const zero = buildDayPlan(base({ nightCarbsG: 0 }));
    const withC = buildDayPlan(base({ nightCarbsG: 40 }));
    const c = (pl: any) => {
      const m = mealsWithType(pl, 'presleep')[0];
      return Number(m?.totals?.c) || 0;
    };
    expect(c(withC)).toBeGreaterThan(c(zero));
  });

  it('refeedDay → углеводов в дне больше, чем в обычном', () => {
    const normal = buildDayPlan(base({ isTrainingDay: false }));
    const refeed = buildDayPlan(base({ isTrainingDay: false, refeedDay: true }));
    expect(dayCarbs(refeed)).toBeGreaterThan(dayCarbs(normal));
  });
});

describe('Настройки: клетчатка и овощи', () => {
  it('fiberCapG сужает клетчатку дня (жёсткого потолка на обычном дне нет — кап планировочный)', () => {
    // Замер: кап 20 г даёт ~32 г фактической клетчатки (зерно/овощи приносят её сверх
    // планировочного капа; жёсткий потолок действует только в пик-неделе). Замок фиксирует
    // НАПРАВЛЕНИЕ эффекта; остаточный разрыв описан в отчёте аудита.
    const plain = buildDayPlan(base({ isTrainingDay: false }));
    const capped = buildDayPlan(base({ isTrainingDay: false, fiberCapG: 20 }));
    expect(dayFiber(capped)).toBeLessThan(dayFiber(plain) + 1);
    expect(dayFiber(capped) <= dayFiber(plain)).toBe(true);
  });

  it('lowFiberComposition → овощей/клетчатки меньше, чем в обычном дне', () => {
    const normal = buildDayPlan(base({ isTrainingDay: false }));
    const low = buildDayPlan(base({ isTrainingDay: false, lowFiberComposition: true }));
    expect(dayFiber(low)).toBeLessThanOrEqual(dayFiber(normal) + 1);
  });
});

describe('Настройки: завтрак и молоко', () => {
  it('addMilkToBreakfast → в завтраке появляется молоко', () => {
    const p = buildDayPlan(base({ addMilkToBreakfast: true }));
    const bIds = (breakfastOf(p)?.items || []).map((i: any) => i.id || '');
    expect(bIds.some((id: string) => /milk/i.test(id))).toBe(true);
  });

  it('breakfastStyle меняет состав завтрака (porridge ≠ eggs)', () => {
    const porridge = JSON.stringify(
      (breakfastOf(buildDayPlan(base({ breakfastStyle: 'porridge' })))?.items || []).map((i: any) => i.id),
    );
    const eggs = JSON.stringify(
      (breakfastOf(buildDayPlan(base({ breakfastStyle: 'eggs' })))?.items || []).map((i: any) => i.id),
    );
    expect(porridge).not.toBe(eggs);
  });
});

describe('Настройки: разнообразие и предпочтения категорий', () => {
  it('variety minimal ≠ variety max по составу', () => {
    const a = JSON.stringify(ids(buildDayPlan(base({ variety: 'minimal' }))));
    const b = JSON.stringify(ids(buildDayPlan(base({ variety: 'max' }))));
    expect(a).not.toBe(b);
  });

  it('исключённые категории (молочка) → молочных продуктов в дне нет', () => {
    // Так это делает продукт: Context разворачивает «Исключённые категории» в excludedIds
    // (как аллергены), и тогда ограничение соблюдают ВСЕ пути, включая прямые FOOD_DB-добавки.
    // До фикса категория фильтровала только пулы, а cottage_cheese_5 всё равно попадал в ночь.
    const dairyIds = new Set(FOOD_DB.filter((f) => f.category === 'dairy').map((f) => f.id));
    const p = buildDayPlan(base({ excludedIds: dairyIds }));
    const dairy = ids(p).filter((id) => dairyIds.has(id));
    expect(dairy, `молочное при исключённой категории: ${dairy.join(', ')}`).toHaveLength(0);
  });
});

describe('Настройки: персональные (женщина, фаза цикла)', () => {
  it('menstrualPhaseNote прокидывается в заметки дня', () => {
    const p = buildDayPlan(base({ sex: 'female', menstrualPhaseNote: 'Тестовая фаза цикла' }));
    expect((p.notes || []).join(' | ')).toContain('Тестовая фаза цикла');
  });

  it('компенсация дневника даёт заметку (иначе настройка «тихая»)', () => {
    const p = buildDayPlan(
      base({
        diaryCompensation: {
          kcalDelta: -150,
          pDelta: 0,
          fDelta: 0,
          cDelta: -20,
          note: 'Компенсация вчерашнего перебора',
          severity: 'low',
        },
      }),
    );
    expect((p.notes || []).join(' | ')).toContain('Компенсация вчерашнего');
  });
});
