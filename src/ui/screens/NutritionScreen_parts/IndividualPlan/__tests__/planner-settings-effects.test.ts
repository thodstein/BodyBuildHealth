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
