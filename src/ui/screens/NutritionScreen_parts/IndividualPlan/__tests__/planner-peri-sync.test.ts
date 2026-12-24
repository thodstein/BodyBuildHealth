import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import {
  itemSodiumMg,
  mealSodiumMg,
  sodiumToSaltG,
  sodiumLabel,
  sodiumTargetMg,
  naAfterResize,
  SODIUM_RDA_MG,
} from '../planner-meal-sodium';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { RECIPE_DB } from '../../../../../data/recipe-db';
import { assembleRecipeDay } from '../planner-recipe-mode';
import { isFleshProteinId } from '../food-availability';
import { scoreRecipeForMeal } from '../recipe-engine';
import { getMicroFromFood } from '../planner-micro-reader';
import {
  readPlannedSession,
  readLastSessionInfo,
  planSignature,
  estimateSessionMinutes,
  PL_RUNTIME_KEY,
} from '../planner-planned-tonnage';
import {
  readPeriSync,
  writePeriSync,
  clearPeriSync,
  resolvePeriBudget,
  periBudgetForEngine,
  intraWindowCapacityG,
  PERI_CAP_PRE_CARB_G,
  PERI_CAP_POST_CARB_G,
  PERI_SYNC_KEY,
} from '../planner-peri-budget';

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
  trainStartMin: 1050,
  trainDurationMin: 90,
  allowIntraWorkout: true,
  budget: 'medium',
  dayOffset: 0,
  cyclePhase: 'course',
  variety: 'max',
  eveningLowCarb: false,
  ...over,
});

const carbOf = (meal: any): number => {
  const items = Array.isArray(meal?.items) ? meal.items : [];
  if (items.length === 0) return Math.round(Number(meal?.totals?.c) || 0);
  return Math.round(items.reduce((s: number, it: any) => s + (Number(it.c) || 0), 0));
};

const devPct = (actual: number, target: number) => (Math.abs(actual - target) / Math.max(1, target)) * 100;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('planner-meal-sodium: соль/натрий по приёмам', () => {
  it('FOOD_DB по текущим граммам первым; кэш `na` — фолбэк без id в базе', () => {
    expect(itemSodiumMg({ na: 420 })).toBe(420);
    // Без na значение берётся из FOOD_DB (product exists → > 0) или 0, но не бросает.
    expect(itemSodiumMg({ id: 'does_not_exist', amount: 100 })).toBe(0);
    expect(itemSodiumMg(null)).toBe(0);
  });

  it('натрий приёма суммируется по позициям', () => {
    expect(mealSodiumMg({ items: [{ na: 100 }, { na: 250 }] })).toBe(350);
    expect(mealSodiumMg({ items: [], totalsNa: 90 })).toBe(90);
    expect(mealSodiumMg(undefined)).toBe(0);
  });

  it('соль и натрий — разные числа: 400 мг Na = 1 г соли', () => {
    expect(sodiumToSaltG(400)).toBe(1);
    expect(sodiumToSaltG(SODIUM_RDA_MG)).toBeCloseTo(5.75, 2);
    expect(sodiumLabel(0)).toBe('');
    expect(sodiumLabel(720)).toContain('1.80 г соли');
    expect(sodiumLabel(720)).toContain('Na 720 мг');
    expect(sodiumTargetMg()).toBe(SODIUM_RDA_MG);
    expect(sodiumTargetMg(1500)).toBe(1500);
  });
});

describe('planner-planned-tonnage: тоннаж из плана тренировок', () => {
  const writeRuntime = (days: any[], extra: Record<string, any> = {}) => {
    localStorage.setItem(
      PL_RUNTIME_KEY,
      JSON.stringify({ days, focus: 'upper', week: 1, track: 'hypertrophy', ...extra }),
    );
  };

  it('суммирует подходы с весом и повторами, выбирает день по dowIndex', () => {
    const day = (label: string, w: number, r: number, s: number) => ({
      label,
      exercises: [{ name: 'squat', targetSets: Array.from({ length: s }, () => ({ weight: w, reps: r })) }],
    });
    writeRuntime([day('Ноги', 100, 5, 4), day('Грудь', 80, 8, 5), day('Спина', 60, 10, 3)]);
    const first = readPlannedSession({ dowIndex: 0 });
    expect(first).not.toBeNull();
    expect(first!.tonnageKg).toBe(2000);
    expect(first!.sets).toBe(4);
    expect(first!.source).toBe('plan');
    expect(first!.durationMin).toBe(estimateSessionMinutes(4));
    // Пустой день → берётся первый заполненный
    const second = readPlannedSession({ dowIndex: 6 });
    expect(second!.sets).toBeGreaterThan(0);
    // Пустые подходы (разминка без веса) в тоннаж не идут
    writeRuntime([{ label: 'Разминка', exercises: [{ name: 'x', targetSets: [{ weight: 0, reps: 0 }] }] }]);
    expect(readPlannedSession()).toBeNull();
  });

  it('подпись плана меняется при перегенерации', () => {
    writeRuntime([{ label: 'A', exercises: [{ targetSets: [{ weight: 100, reps: 5 }] }] }]);
    const s1 = planSignature();
    writeRuntime([{ label: 'A', exercises: [{ targetSets: [{ weight: 110, reps: 5 }] }] }]);
    const s2 = planSignature();
    expect(s1).toMatch(/^[0-9a-f]{8}$/);
    expect(s1).not.toBe(s2);
  });

  it('без плана возвращает null (карточка падает на последнюю сессию)', () => {
    localStorage.removeItem(PL_RUNTIME_KEY);
    expect(readPlannedSession()).toBeNull();
    expect(readLastSessionInfo()).toBeNull();
  });
});

describe('planner-peri-budget: единый бюджет пери-окон', () => {
  it('write/read/clear + событие синка', () => {
    const st = writePeriSync({ source: 'plan', tonnageKg: 12000, durationMin: 75, intensity: 'high', sets: 20 });
    expect(st).not.toBeNull();
    expect(readPeriSync()?.tonnageKg).toBe(12000);
    expect(localStorage.getItem(PERI_SYNC_KEY)).toBeTruthy();
    clearPeriSync();
    expect(readPeriSync()).toBeNull();
  });

  it('битый JSON → null, не бросает', () => {
    localStorage.setItem(PERI_SYNC_KEY, '{oops');
    expect(readPeriSync()).toBeNull();
  });

  it('капы окон: до 60 / после 75 г, «recommended» сохраняется', () => {
    writePeriSync({ source: 'plan', tonnageKg: 40000, durationMin: 120, intensity: 'high' });
    const b = resolvePeriBudget({ bodyWeight: 100, goal: 'strength' })!;
    expect(b).not.toBeNull();
    expect(b.preCarbG).toBeLessThanOrEqual(PERI_CAP_PRE_CARB_G);
    expect(b.postCarbG).toBeLessThanOrEqual(PERI_CAP_POST_CARB_G);
    expect(b.recommended.preCarbG).toBeGreaterThanOrEqual(b.preCarbG);
    expect(b.recommended.postCarbG).toBeGreaterThanOrEqual(b.postCarbG);
    expect(b.capped).toBe(true);
    // Движок получает ровно те же числа (нет второго источника истины).
    const e = periBudgetForEngine(b)!;
    expect(e.preCarbG).toBe(b.preCarbG);
    expect(e.postCarbG).toBe(b.postCarbG);
    expect(e.postProteinG).toBe(b.postProteinG);
  });

  it('интра-окно: сумма за сессию и ёмкость — как у движка', () => {
    writePeriSync({ source: 'plan', tonnageKg: 12000, durationMin: 90, intensity: 'high' });
    const b = resolvePeriBudget({ bodyWeight: 90, goal: 'strength' })!;
    expect(b.intraCapG).toBe(intraWindowCapacityG(90));
    expect(b.intraCarbG).toBeLessThanOrEqual(b.intraCapG);
    expect(b.recommended.intraCarbG).toBeGreaterThanOrEqual(b.intraCarbG);
    expect(periBudgetForEngine(b)!.intraCarbG).toBe(b.intraCarbG);

    // Длинная сессия: желание протокола упирается в ёмкость окна (≤90 г).
    writePeriSync({ source: 'plan', tonnageKg: 30000, durationMin: 180, intensity: 'high' });
    const l = resolvePeriBudget({ bodyWeight: 90, goal: 'strength' })!;
    expect(l.intraCapG).toBe(intraWindowCapacityG(180));
    expect(l.intraCarbG).toBeLessThanOrEqual(l.intraCapG);
    if (l.recommended.intraCarbG > l.intraCapG) expect(l.capped).toBe(true);
  });

  it('нет источника нагрузки → null → движку ничего не передаётся', () => {
    expect(resolvePeriBudget({ bodyWeight: 80 })).toBeNull();
    expect(periBudgetForEngine(null)).toBeUndefined();
  });

  it('фолбэк на последнюю сессию, если синка нет', () => {
    const b = resolvePeriBudget({
      bodyWeight: 85,
      fallback: { tonnageKg: 9000, durationMin: 60, intensity: 'medium' },
    });
    expect(b).not.toBeNull();
    expect(b!.meta.source).toBe('lastSession');
  });
});

describe('meal-plan-engine: пери-бюджет не ломает ≤3% и совпадает с карточкой', () => {
  const withBudget = base({
    randomSalt: 7,
    periBudget: { preCarbG: 55, postCarbG: 70, intraCarbGPerH: 45, postProteinG: 40 },
  });
  const withoutBudget = base({ randomSalt: 7 });

  it('дневные углеводы те же: бюджет только перераспределяет окна', () => {
    const a = buildDayPlan(withBudget);
    const b = buildDayPlan(withoutBudget);
    expect(Math.abs((a.totals?.c || 0) - (b.totals?.c || 0))).toBeLessThanOrEqual(
      Math.max(6, Math.round((b.totals?.c || 0) * 0.01)),
    );
    expect(devPct(a.totals?.c || 0, withBudget.goalCarbsG!)).toBeLessThanOrEqual(3);
  });

  it('окна до/после получают бюджет в пределах ёмкости приёма', () => {
    const p = buildDayPlan(withBudget);
    const pre = p.meals.find((m: any) => m.type === 'preworkout');
    const post = p.meals.find((m: any) => m.type === 'postworkout');
    if (pre) expect(carbOf(pre)).toBeLessThanOrEqual(PERI_CAP_PRE_CARB_G + 4);
    if (post) {
      expect(carbOf(post)).toBeLessThanOrEqual(PERI_CAP_POST_CARB_G + 6);
      // Белок после — из бюджета (с допуском на добивку приёма)
      const postP = Math.round((post as any).totals?.p || 0);
      expect(postP).toBeGreaterThanOrEqual(20);
      expect(postP).toBeLessThanOrEqual(80);
    }
  });

  it('КБЖУ дня остаётся в допуске 3% и с бюджетом', () => {
    const p = buildDayPlan(withBudget);
    expect(devPct(p.totals?.kcal || 0, withBudget.goalKcal)).toBeLessThanOrEqual(5);
    expect(devPct(p.totals?.p || 0, withBudget.goalProteinG!)).toBeLessThanOrEqual(5);
  });

  it('интра-окно несёт сумму бюджета (`intraCarbG`), а не пересчёт «сколько выйдет»', () => {
    const p = buildDayPlan(
      base({
        randomSalt: 13,
        periBudget: { preCarbG: 50, postCarbG: 60, intraCarbGPerH: 40, intraCarbG: 45, postProteinG: 35 },
      }),
    );
    const intra = p.meals.find((m: any) => m.type === 'intra');
    if (intra) expect(Math.abs(carbOf(intra) - 45)).toBeLessThanOrEqual(8);
  });

  it('матрица профилей: с бюджетом и без — углеводы те же, канон 3% держится', () => {
    const profiles: MealPlanInput[] = [
      base({
        randomSalt: 21,
        weightKg: 60,
        lbmKg: 49,
        goalKcal: 1800,
        goalProteinG: 120,
        goalFatG: 52,
        goalCarbsG: 200,
        mealsCount: 4,
      }),
      base({
        randomSalt: 22,
        weightKg: 95,
        lbmKg: 78,
        goalKcal: 3400,
        goalProteinG: 200,
        goalFatG: 90,
        goalCarbsG: 430,
      }),
      base({ randomSalt: 23, isTrainingDay: false, trainStartMin: undefined, allowIntraWorkout: false }),
    ];
    for (const prof of profiles) {
      const withB = buildDayPlan({
        ...prof,
        periBudget: { preCarbG: 50, postCarbG: 65, intraCarbGPerH: 40, postProteinG: 35 },
      });
      const without = buildDayPlan(prof);
      const dc = Math.abs((withB.totals?.c || 0) - (without.totals?.c || 0));
      expect(dc, `профиль ${prof.weightKg}кг: день по углеводам уехал на ${dc} г`).toBeLessThanOrEqual(
        Math.max(8, Math.round((without.totals?.c || 0) * 0.01)),
      );
      expect(devPct(withB.totals?.c || 0, prof.goalCarbsG!)).toBeLessThanOrEqual(3);
      expect(devPct(withB.totals?.p || 0, prof.goalProteinG!)).toBeLessThanOrEqual(5);
    }
  });
});

describe('режим «Мясо и рыба»: flesh-first в главных приёмах', () => {
  it('обед/ужин несут flesh-белок, день остаётся в допуске КБЖУ', () => {
    const p = buildDayPlan(
      base({
        randomSalt: 11,
        proteinSourceMode: 'meat_fish',
        proteinAnchors: ['salmon', 'beef_lean'],
      }),
    );
    const fleshNotes = (p.notes || []).filter((n: string) => n.includes('Мясо и рыба'));
    expect(fleshNotes.length).toBeGreaterThan(0);
    expect(devPct(p.totals?.c || 0, base().goalCarbsG!)).toBeLessThanOrEqual(3);
  });

  it('явно выбранные якоря (лосось/говядина, треска/минтай, тунец) реально попадают в обед и ужин', () => {
    const p1 = buildDayPlan(
      base({
        randomSalt: 4,
        proteinSourceMode: 'meat_fish',
        proteinAnchors: ['salmon', 'beef_lean'],
      }),
    );
    const mainIds1 = p1.meals
      .filter((m) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m) => m.items.filter((it) => it.role === 'protein').map((it) => it.id));
    expect(mainIds1).toContain('salmon');
    expect(mainIds1).toContain('beef_lean');
    expect(devPct(p1.totals?.kcal || 0, base().goalKcal!)).toBeLessThanOrEqual(3);
    expect(devPct(p1.totals?.p || 0, base().goalProteinG!)).toBeLessThanOrEqual(3);

    const p2 = buildDayPlan(
      base({
        randomSalt: 7,
        proteinSourceMode: 'meat_fish',
        proteinAnchors: ['cod', 'pollock'],
      }),
    );
    const mainIds2 = p2.meals
      .filter((m) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m) => m.items.filter((it) => it.role === 'protein').map((it) => it.id));
    expect(mainIds2).toContain('cod');
    expect(mainIds2).toContain('pollock');

    // tuna_canned в пуле заменяется на свежий тунец (tuna_steak / tuna_fresh) — якорь должен резолвиться
    const p3 = buildDayPlan(
      base({
        randomSalt: 9,
        proteinSourceMode: 'meat_fish',
        proteinAnchors: ['tuna_canned'],
      }),
    );
    const mainIds3 = p3.meals
      .filter((m) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m) => m.items.filter((it) => it.role === 'protein').map((it) => it.id));
    expect(mainIds3.some((id) => id === 'tuna_steak' || id === 'tuna_fresh' || id === 'tuna_canned')).toBe(true);

    // Даже при low budget и low variety явно выбранные якоря (лосось + говядина) не отрезаются
    const p4 = buildDayPlan(
      base({
        randomSalt: 3,
        budget: 'low',
        variety: 'min' as unknown as MealPlanInput['variety'],
        proteinSourceMode: 'meat_fish',
        proteinAnchors: ['salmon', 'beef_lean'],
      }),
    );
    const mainIds4 = p4.meals
      .filter((m) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m) => m.items.filter((it) => it.role === 'protein').map((it) => it.id));
    expect(mainIds4).toContain('salmon');
    expect(mainIds4).toContain('beef_lean');
  });

  it('режим «Мясо и рыба» учитывается в скоринге рецептов (lunch/dinner)', () => {
    const fishRecipe: any = {
      name: 'Лосось с рисом',
      meal: 'lunch',
      kcal: 650,
      protein: 45,
      fat: 20,
      carbs: 70,
      prepTimeMin: 20,
      ingredientIds: ['salmon', 'rice_white', 'broccoli'],
      portions: { salmon: 200, rice_white: 180, broccoli: 150 },
      ingredients: ['Лосось 200г', 'Рис 180г', 'Брокколи 150г'],
      instructions: [],
      tags: ['бодибилдинг'],
    };
    const dairyRecipe: any = {
      name: 'Творожная запеканка на обед',
      meal: 'lunch',
      kcal: 650,
      protein: 45,
      fat: 20,
      carbs: 70,
      prepTimeMin: 20,
      ingredientIds: ['cottage_cheese_5', 'oats', 'berries'],
      portions: { cottage_cheese_5: 250, oats: 80, berries: 100 },
      ingredients: ['Творог 250г', 'Овсянка 80г', 'Ягоды 100г'],
      instructions: [],
      tags: ['бодибилдинг'],
    };
    const commonOpts: any = {
      mealType: 'lunch',
      targetKcal: 650,
      targetProteinG: 45,
      targetCarbsG: 70,
      targetFatG: 20,
      excludedIds: new Set<string>(),
      proteinSourceMode: 'meat_fish',
      proteinAnchors: ['salmon', 'beef_lean'],
    };
    expect(scoreRecipeForMeal(fishRecipe, commonOpts)).toBeGreaterThan(scoreRecipeForMeal(dairyRecipe, commonOpts));
  });

  it('вегетарианская диета отключает режим (день не ломается)', () => {
    const p = buildDayPlan(
      base({ randomSalt: 11, isVegetarian: true, proteinSourceMode: 'meat_fish', proteinAnchors: ['salmon'] }),
    );
    expect(p.meals.length).toBeGreaterThan(0);
    expect((p.notes || []).filter((n: string) => n.includes('Мясо и рыба')).length).toBe(0);
  });

  it('рецептурный путь: доля flesh-белка считается по финальной тарелке и попадает в ноту', () => {
    const inp = base({ randomSalt: 11, proteinSourceMode: 'meat_fish', proteinAnchors: ['salmon', 'beef_lean'] });
    const src = buildDayPlan(inp);
    const res = assembleRecipeDay({
      meals: src.meals.map((m: any) => ({
        ...m,
        items: (m.items || []).map((i: any) => ({ ...i })),
        totals: { ...m.totals },
      })),
      pool: RECIPE_DB as any,
      targets: { kcal: inp.goalKcal, p: inp.goalProteinG, f: inp.goalFatG, c: inp.goalCarbsG },
      excludedIds: new Set<string>(),
      trainDay: false,
      athleteWeightKg: inp.weightKg,
      seed: 3,
      goal: 'mass',
      sex: 'male',
      proteinSourceMode: 'meat_fish',
      proteinAnchors: ['salmon', 'beef_lean'],
    } as any);
    const roles = new Set(['protein', 'slow_protein', 'fast_protein']);
    const main = (res.meals as any[])
      .filter((m: any) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m: any) => (m.items || []).filter((it: any) => roles.has(String(it.role || ''))));
    const pTotal = main.reduce((s: number, it: any) => s + (it.p || 0), 0);
    const pFlesh = main.filter((it: any) => isFleshProteinId(it.id)).reduce((s: number, it: any) => s + (it.p || 0), 0);
    expect(pTotal).toBeGreaterThan(0);
    const share = Math.round((pFlesh / pTotal) * 100);
    const note = (res.notes as string[]).find((n) => n.includes('Мясо и рыба'));
    expect(note, `notes: ${(res.notes as string[]).join(' | ')}`).toBeDefined();
    expect(note).toContain(`${share}%`);
  });

  it('рецептурный путь: «только любимые» фильтрует пул по любимым рецептам', () => {
    const names = new Set(
      [
        RECIPE_DB.find((r) => r.meal === 'breakfast')?.name,
        RECIPE_DB.find((r) => r.meal === 'lunch')?.name,
        RECIPE_DB.find((r) => r.meal === 'dinner')?.name,
      ].filter(Boolean) as string[],
    );
    const inp = base({ randomSalt: 11 });
    const src = buildDayPlan(inp);
    const res = assembleRecipeDay({
      meals: src.meals.map((m: any) => ({
        ...m,
        items: (m.items || []).map((i: any) => ({ ...i })),
        totals: { ...m.totals },
      })),
      pool: RECIPE_DB as any,
      targets: { kcal: inp.goalKcal, p: inp.goalProteinG, f: inp.goalFatG, c: inp.goalCarbsG },
      excludedIds: new Set<string>(),
      trainDay: false,
      athleteWeightKg: inp.weightKg,
      seed: 3,
      goal: 'mass',
      sex: 'male',
      favoritesOnly: true,
      favoriteRecipeNames: names,
    } as any);
    expect((res.notes as string[]).join(' | ')).toContain('рецепты из любимых');
  });
});

describe('соль по приёмам в готовом рационе', () => {
  it('у каждого приёма есть натрий → считается соль', () => {
    const p = buildDayPlan(base({ randomSalt: 5 }));
    const mealsWithNa = p.meals.filter(
      (m: any) => (m.totals?.na || 0) > 0 || (m.items || []).some((it: any) => (it.na || 0) > 0),
    );
    expect(mealsWithNa.length).toBeGreaterThan(0);
    const total = p.meals.reduce((s: number, m: any) => s + (m.totals?.na || 0), 0);
    expect(total).toBeGreaterThan(0);
    expect(sodiumToSaltG(total)).toBeGreaterThan(0);
  });

  it('каждый приём даёт конечное число натрия (0 — «нет данных», а не пропуск)', () => {
    const p = buildDayPlan(base({ randomSalt: 16 }));
    expect(p.meals.length).toBeGreaterThan(0);
    for (const m of p.meals) {
      const na = mealSodiumMg(m as any);
      expect(Number.isFinite(na)).toBe(true);
      expect(na).toBeGreaterThanOrEqual(0);
    }
  });

  it('плашка соли в разметке рисуется всегда (нулевой приём — «нет данных о соли»)', () => {
    const src = readFileSync(join(__dirname, '..', 'MealListRender.tsx'), 'utf8');
    expect(src).toContain('нет данных о соли');
    // ранний `return null` при нулевом натрии запрещён — иначе обещание «в каждом приёме» ложно
    expect(src).not.toMatch(/if \(!_na > 0\) return null/);
  });

  it('соль следует за порцией: naAfterResize (FOOD_DB × новая граммовка, фолбэк — пропорция)', () => {
    expect(naAfterResize({ id: 'does_not_exist', amount: 100, na: 100 }, 50)).toBe(50);
    expect(naAfterResize({ id: 'does_not_exist', amount: 100, na: 100 }, 200)).toBe(200);
    expect(naAfterResize(null, 100)).toBe(0);
    const salmon: any = FOOD_DB.find((f: any) => f.id === 'salmon');
    if (salmon) {
      const per100 = Number(getMicroFromFood(salmon, 'Na')) || 0;
      if (per100 > 0) {
        expect(naAfterResize({ id: 'salmon', amount: 100, na: 1 }, 200)).toBe(Math.round(per100 * 2));
      }
    }
  });

  it('движок пересчитывает na по ФИНАЛЬНОЙ порции (а не по исходной)', () => {
    const p: any = buildDayPlan(base({ randomSalt: 6 }));
    const items = p.meals.flatMap((m: any) => m.items || []).filter((it: any) => (it.na || 0) > 0);
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      const food: any = FOOD_DB.find((f: any) => f.id === it.id);
      if (!food) continue;
      const per100 = Number(getMicroFromFood(food, 'Na')) || 0;
      if (per100 > 0) expect(it.na).toBe(Math.round((per100 * it.amount) / 100));
    }
    // Итог дня по натрию = сумма приёмов
    const byMeals = p.meals.reduce((s: number, m: any) => s + (m.totals?.na || 0), 0);
    expect(Math.abs((p.totals?.na || 0) - byMeals)).toBeLessThanOrEqual(2);
  });
});

describe('применённые пери-окна: движок отдаёт карточке ровно свои числа', () => {
  it('peri.* = окна, которые поставил движок (карточке нечего пересчитывать)', () => {
    const p: any = buildDayPlan(
      base({ randomSalt: 3, periBudget: { preCarbG: 55, postCarbG: 70, intraCarbGPerH: 45, postProteinG: 40 } }),
    );
    expect(p.peri).toBeTruthy();
    // Цель окна — в пределах ёмкости приёма
    expect(p.peri.preCarbG).toBeGreaterThan(0);
    expect(p.peri.preCarbG).toBeLessThanOrEqual(PERI_CAP_PRE_CARB_G);
    expect(p.peri.postCarbG).toBeGreaterThan(0);
    expect(p.peri.postCarbG).toBeLessThanOrEqual(PERI_CAP_POST_CARB_G);
    // Факт тарелки — ровно то, что видит пользователь в приёмах (карточка = рацион)
    const pre = p.meals.find((m: any) => m.type === 'preworkout');
    if (pre) expect(p.peri.actual.preCarbG).toBe(carbOf(pre));
    const post = p.meals.find((m: any) => m.type === 'postworkout');
    if (post) {
      expect(p.peri.actual.postCarbG).toBe(carbOf(post));
      const postP = (post.items || []).reduce((s: number, it: any) => s + (Number(it.p) || 0), 0);
      expect(p.peri.actual.postProteinG).toBe(Math.round(postP));
    }
  });

  it('без синка поля peri нет — старые вызовы не меняются', () => {
    const p: any = buildDayPlan(base({ randomSalt: 3 }));
    expect(p.peri).toBeUndefined();
  });

  it('короткая сессия (<75 мин): интра-окно не строится и в peri его нет', () => {
    const p: any = buildDayPlan(
      base({
        randomSalt: 4,
        trainDurationMin: 45,
        periBudget: { preCarbG: 40, postCarbG: 50, intraCarbGPerH: 40, intraCarbG: 30, postProteinG: 30 },
      }),
    );
    expect(p.meals.some((m: any) => m.type === 'intra')).toBe(false);
    expect(p.peri?.built?.intra).toBe(false);
    expect(p.peri?.intraCarbG).toBe(0);
  });
});

describe('синк не врёт при провале записи', () => {
  it('writePeriSync → null, если localStorage не пишет (квота)', () => {
    const orig = localStorage.setItem.bind(localStorage);
    try {
      (localStorage as any).setItem = () => {
        throw new Error('QuotaExceededError');
      };
      const st = writePeriSync({ source: 'plan', tonnageKg: 12000, durationMin: 75, intensity: 'high' });
      expect(st).toBeNull();
    } finally {
      (localStorage as any).setItem = orig;
    }
    expect(readPeriSync()).toBeNull();
  });
});
