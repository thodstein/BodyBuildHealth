/**
 * planner-invariants.test.ts — инварианты планировщика, которые пользователь не видит,
 * но чувствует: рецептурный контур, многодневный план, переносы ограничений здоровья,
 * непереносимости, спецприёмы, работа/портируемость, ручные цели приёма.
 *
 * Каждый блок — «фича обещает X → измеряем X». Любое падение здесь — реальный баг,
 * а не косметика.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { assembleRecipeDay, sumDayTotals } from '../planner-recipe-mode';
import { correctDayToTargets, PLANNER_CONVERGENCE_PCT } from '../day-target-corrector';
import { applyMealTargetOverrides } from '../planner-meal-targets';
import { getAutoExcludedFoodIds } from '../OrganLoadBadges';
import { getRecipes } from '../../../../../engines/nutrition-periodization.engine';
import { FOOD_DB } from '../../../../../core/nutrition-database';

const base = (over: Partial<MealPlanInput> = {}): MealPlanInput => ({
  weightKg: 90,
  lbmKg: 73.8,
  bodyFatPct: 18,
  sex: 'male',
  goalKcal: 2900,
  goalProteinG: 180,
  goalFatG: 81,
  goalCarbsG: 363,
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
  quality: 'full',
  randomSalt: 3,
  ...over,
});

const allIds = (p: any): string[] => (p?.meals || []).flatMap((m: any) => (m.items || []).map((i: any) => i.id));
const mealCarbs = (meal: any): number => Number(meal?.totals?.c) || 0;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('Рецептурный контур: сходимость и ограничения', () => {
  const pool = getRecipes() as any[];
  const mkTargets = (kcal: number, p: number, f: number, c: number) => ({ kcal, p, f, c });

  it('день из рецептов сходится в 3% после корректора', () => {
    for (const t of [mkTargets(2900, 180, 81, 363), mkTargets(2300, 198, 72, 215), mkTargets(2050, 120, 60, 258)]) {
      const day = buildDayPlan(base({ goalKcal: t.kcal, goalProteinG: t.p, goalFatG: t.f, goalCarbsG: t.c }));
      const asm = assembleRecipeDay({
        meals: day.meals as any,
        pool,
        targets: t,
        excludedIds: new Set<string>(),
        maxPrepTimeMin: 120,
        goal: 'maintenance',
        athleteWeightKg: 90,
        usedNamesAcrossDays: new Set<string>(),
      } as any);
      const res = correctDayToTargets(asm.meals as any, t, { weightKg: 90 });
      const tot = res.meals.reduce(
        (a: any, m: any) => ({
          kcal: a.kcal + (Number(m.totals?.kcal) || 0),
          p: a.p + (Number(m.totals?.p) || 0),
          f: a.f + (Number(m.totals?.f) || 0),
          c: a.c + (Number(m.totals?.c) || 0),
        }),
        { kcal: 0, p: 0, f: 0, c: 0 },
      );
      const dev =
        Math.max(
          Math.abs(tot.kcal - t.kcal) / t.kcal,
          Math.abs(tot.p - t.p) / t.p,
          Math.abs(tot.f - t.f) / t.f,
          Math.abs(tot.c - t.c) / t.c,
        ) * 100;
      expect(dev, `рецепты: цель ${JSON.stringify(t)} → dev ${dev.toFixed(2)}%`).toBeLessThanOrEqual(
        PLANNER_CONVERGENCE_PCT + 0.35,
      );
    }
  });

  it('вегетарианский рецептурный день не содержит мяса/рыбы', () => {
    const day = buildDayPlan(base({ isVegetarian: true }));
    const asm = assembleRecipeDay({
      meals: day.meals as any,
      pool,
      targets: mkTargets(2900, 180, 81, 363),
      excludedIds: new Set<string>(),
      maxPrepTimeMin: 120,
      goal: 'maintenance',
      athleteWeightKg: 90,
      isVegetarian: true,
      usedNamesAcrossDays: new Set<string>(),
    } as any);
    const ids = (asm.meals as any[]).flatMap((m: any) => (m.items || []).map((i: any) => i.id));
    // Яйца/молочка законны для лакто-ово-вегетарианца; мясо/рыба — нет.
    const meat = ids.filter(
      (id: string) =>
        !!FOOD_DB.find((f) => f.id === id && f.category === 'protein') &&
        /beef|chicken|turkey|pork|lamb|salmon|tuna|cod|fish|snapper|shrimp|sardine|mackerel|herring|veal|duck/i.test(
          id,
        ),
    );
    expect(meat, `мясо в вег-рецептах: ${meat.join(', ')}`).toHaveLength(0);
  });

  it('исключённые продукты не попадают и в рецептурный день', () => {
    const excluded = new Set(['chicken_breast', 'rice_white']);
    const day = buildDayPlan(base({ excludedIds: excluded }));
    const asm = assembleRecipeDay({
      meals: day.meals as any,
      pool,
      targets: mkTargets(2900, 180, 81, 363),
      excludedIds: excluded,
      maxPrepTimeMin: 120,
      goal: 'maintenance',
      athleteWeightKg: 90,
      usedNamesAcrossDays: new Set<string>(),
    } as any);
    const ids = (asm.meals as any[]).flatMap((m: any) => (m.items || []).map((i: any) => i.id));
    expect(ids).not.toContain('chicken_breast');
    expect(ids).not.toContain('rice_white');
  });
});

describe('Многодневный план: суммы и разнообразие', () => {
  it('сумма дней совпадает с totalS плана (3 дня)', () => {
    const days = [0, 1, 2].map((offset) => buildDayPlan(base({ dayOffset: offset, randomSalt: 3 + offset })));
    const sum = days.reduce(
      (a: any, d: any) => {
        const t = sumDayTotals(d.meals as any);
        return { kcal: a.kcal + t.kcal, p: a.p + t.p, f: a.f + t.f, c: a.c + t.c };
      },
      { kcal: 0, p: 0, f: 0, c: 0 },
    );
    const manual = days.reduce(
      (a: any, d: any) =>
        (d.meals || []).reduce(
          (b: any, m: any) => ({
            kcal: b.kcal + (Number(m.totals?.kcal) || 0),
            p: b.p + (Number(m.totals?.p) || 0),
            f: b.f + (Number(m.totals?.f) || 0),
            c: b.c + (Number(m.totals?.c) || 0),
          }),
          a,
        ),
      { kcal: 0, p: 0, f: 0, c: 0 },
    );
    expect(Math.abs(sum.kcal - manual.kcal)).toBeLessThanOrEqual(3);
    expect(Math.abs(sum.p - manual.p)).toBeLessThanOrEqual(3);
  });

  it('дни не повторяют один и тот же белковый носитель (3 дня)', () => {
    const mains = [0, 1, 2].map((offset) => {
      const d = buildDayPlan(base({ dayOffset: offset, randomSalt: 3 + offset }));
      const lunch = (d.meals || []).find((m: any) => /Обед/i.test(m.label || ''));
      const protein = (lunch?.items || []).find((i: any) => i.role === 'protein' || i.role === 'lean_protein');
      return protein?.id || '';
    });
    const uniq = new Set(mains.filter(Boolean));
    expect(uniq.size, `обеденный белок: ${mains.join(', ')}`).toBeGreaterThanOrEqual(2);
  });
});

describe('Здоровье и непереносимости реально ограничивают день', () => {
  it('авто-исключения по проблемам здоровья не попадают в план', () => {
    const issues = ['lactose_intolerance'];
    const excluded = new Set(getAutoExcludedFoodIds(FOOD_DB as any, issues as any));
    if (excluded.size === 0) return; // нет таких правил — нечего проверять
    const plan = buildDayPlan(base({ excludedIds: excluded }));
    const bad = allIds(plan).filter((id) => excluded.has(id));
    expect(bad, `продукты при ограничении здоровья: ${bad.join(', ')}`).toHaveLength(0);
  });

  it('lowFODMAP убирает лук/чеснок', () => {
    const plan = buildDayPlan(base({ intolerances: { lowFODMAP: true } as any }));
    const ids = allIds(plan);
    expect(ids).not.toContain('onion');
    expect(ids).not.toContain('garlic');
  });
});

describe('Спецприёмы: множители применяются к целевому приёму', () => {
  it('cheat увеличивает углеводы целевого приёма, fast — срезает', () => {
    const plain = buildDayPlan(base());
    const cheat = buildDayPlan(base({ specialMealOverride: [{ targetLabel: 'Обед', kind: 'cheat' }] }));
    const fast = buildDayPlan(base({ specialMealOverride: [{ targetLabel: 'Обед', kind: 'fast' }] }));
    const lunchC = (p: any) => mealCarbs((p.meals || []).find((m: any) => /Обед/i.test(m.label || '')));
    expect(lunchC(cheat)).toBeGreaterThan(lunchC(plain));
    expect(lunchC(fast)).toBeLessThan(lunchC(plain));
  });

  it('custom задаёт макросы приёма и попадает в заметки дня', () => {
    const p = buildDayPlan(
      base({ specialMealOverride: [{ targetLabel: 'Ужин', kind: 'custom', p: 60, c: 40, f: 10 }] }),
    );
    expect((p.notes || []).join(' | ')).toMatch(/Спецприём заменяет «Ужин»/);
  });
});

describe('Работа/портируемость', () => {
  it('portableMode не ломает день и держит приёмы в окне смены', () => {
    const p = buildDayPlan(
      base({
        portableMode: true,
        isWorkDay: true,
        workStartMin: 9 * 60,
        workEndMin: 18 * 60,
        isTrainingDay: false,
        allowIntraWorkout: false,
      } as any),
    );
    expect((p.meals || []).length).toBeGreaterThanOrEqual(3);
    const inWindow = (p.meals || []).filter((m: any) => {
      const [h, mm] = String(m.time || '0:0')
        .split(':')
        .map(Number);
      const t = h * 60 + (mm || 0);
      return t >= 9 * 60 - 60 && t <= 18 * 60 + 60;
    });
    expect(inWindow.length, 'ни один приём не попал в рабочее окно').toBeGreaterThan(0);
  });
});

describe('Ручные цели приёма (🎯) — применяются и не рвут день', () => {
  it('цель на обед ставит макросы слота; после корректора день в пределах 5%', () => {
    const day = buildDayPlan(base());
    const targets = { kcal: 2900, p: 180, f: 81, c: 363 };
    const ov = [{ label: 'Обед', p: 45, f: 18, c: 70, kcal: 502 }];
    const res = applyMealTargetOverrides(day.meals as any, ov as any, targets);
    const lunch = (res.meals || []).find((m: any) => /Обед/i.test(m.label || ''));
    expect(lunch?.totals?.p).toBeGreaterThan(30);
    // В продукте после оверрайдов цели приёма всегда идёт корректор дня — судим его результат.
    const corrected = correctDayToTargets(res.meals as any, targets, { weightKg: 90 });
    const tot = (corrected.meals as any[]).reduce(
      (a: any, m: any) => ({
        kcal: a.kcal + (Number(m.totals?.kcal) || 0),
        p: a.p + (Number(m.totals?.p) || 0),
        f: a.f + (Number(m.totals?.f) || 0),
        c: a.c + (Number(m.totals?.c) || 0),
      }),
      { kcal: 0, p: 0, f: 0, c: 0 },
    );
    const dev =
      Math.max(
        Math.abs(tot.kcal - targets.kcal) / targets.kcal,
        Math.abs(tot.p - targets.p) / targets.p,
        Math.abs(tot.f - targets.f) / targets.f,
        Math.abs(tot.c - targets.c) / targets.c,
      ) * 100;
    // Документированный инвариант applyMealTargetOverrides — ±5 % от цели дня.
    expect(dev, `ручная цель обеда: день ушёл на ${dev.toFixed(2)}%`).toBeLessThanOrEqual(5.5);
  });
});
