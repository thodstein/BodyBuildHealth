/**
 * planner-edit-invariants.test.ts — инварианты РЕДАКТИРОВАНИЯ плана после генерации.
 *
 * Пользователь меняет вес продукта, заменяет/удаляет/дублирует приём, переносит день в
 * дневник — и ожидает, что числа сойдутся, соседние дни не поедут, а повторный перенос
 * не создаст дублей. Это те «тихие» баги, которые не видно на скриншоте.
 */
import { describe, it, expect } from 'vitest';
import {
  sumMealsTotals,
  sumPlanDaysTotals,
  writeMealsToPlanDay,
  shouldMirrorToDayPlan,
  mergePlanDayIntoDiary,
} from '../planner-plan-write';
import { totalsAfterGramChange, sumDayTotals } from '../planner-recipe-mode';

const meal = (items: any[], label = 'Обед') => ({
  label,
  time: '13:00',
  items,
  totals: {
    kcal: items.reduce((s, i) => s + (i.kcal || 0), 0),
    p: items.reduce((s, i) => s + (i.p || 0), 0),
    f: items.reduce((s, i) => s + (i.f || 0), 0),
    c: items.reduce((s, i) => s + (i.c || 0), 0),
    fiber: items.reduce((s, i) => s + (i.fiber || 0), 0),
  },
});

const item = (id: string, amount: number, per100: { p: number; f: number; c: number }) => {
  const k = amount / 100;
  const p = per100.p * k;
  const f = per100.f * k;
  const c = per100.c * k;
  return { id, name: id, amount, p, f, c, kcal: 4 * p + 9 * f + 4 * c, fiber: 0 };
};

describe('Правка веса продукта: КБЖУ пересчитывается per100', () => {
  it('totalsAfterGramChange держит Atwater-согласованность после увеличения веса', () => {
    const m: any = meal([item('chicken_breast', 100, { p: 31, f: 3.6, c: 0 })]);
    m.items[0].amount = 200;
    const t = totalsAfterGramChange(m);
    const atwater = 4 * t.p + 9 * t.f + 4 * t.c;
    expect(Math.abs(t.kcal - atwater)).toBeLessThanOrEqual(Math.max(6, atwater * 0.02));
  });

  it('сумма дня равна сумме приёмов (без «фантомных» калорий)', () => {
    const meals = [
      meal([item('chicken_breast', 150, { p: 31, f: 3.6, c: 0 })]),
      meal([item('rice_white', 200, { p: 2.7, f: 0.3, c: 28 })]),
    ] as any[];
    const day = sumDayTotals(meals);
    const manual = meals.reduce(
      (a: any, m: any) => ({
        kcal: a.kcal + m.items.reduce((s: number, i: any) => s + i.kcal, 0),
        p: a.p + m.items.reduce((s: number, i: any) => s + i.p, 0),
        f: a.f + m.items.reduce((s: number, i: any) => s + i.f, 0),
        c: a.c + m.items.reduce((s: number, i: any) => s + i.c, 0),
      }),
      { kcal: 0, p: 0, f: 0, c: 0 },
    );
    expect(Math.abs(day.kcal - manual.kcal)).toBeLessThanOrEqual(2);
    expect(Math.abs(day.p - manual.p)).toBeLessThanOrEqual(0.5);
  });
});

describe('Запись правки в конкретный день плана', () => {
  const week: any = {
    days: [
      { meals: [meal([item('chicken_breast', 150, { p: 31, f: 3.6, c: 0 })])] },
      { meals: [meal([item('turkey_breast', 150, { p: 29, f: 7, c: 0 })])] },
      { meals: [meal([item('salmon', 150, { p: 20, f: 13, c: 0 })])] },
    ],
  };
  week.days.forEach((d: any) => (d.totals = sumMealsTotals(d.meals)));
  week.totals = sumPlanDaysTotals(week.days);

  it('правка меняет ТОЛЬКО выбранный день, соседние дни не мутируются', () => {
    const before1 = JSON.stringify(week.days[1]);
    const next = writeMealsToPlanDay(week, 0, (meals) => {
      const copy = [...meals];
      const edited: any = { ...copy[0], items: [item('chicken_breast', 200, { p: 31, f: 3.6, c: 0 })] };
      // Как в продукте: после смены граммов пересчитываются итоги ПРИЁМА, потом дня.
      edited.totals = totalsAfterGramChange(edited);
      copy[0] = edited;
      return copy;
    }) as any;
    expect(next).toBeTruthy();
    expect(JSON.stringify(next.days[1])).toBe(before1);
    expect(next.days[0].totals.p).toBeGreaterThan(week.days[0].totals.p);
  });

  it('итоги плана пересчитываются после правки (шапка недели не врёт)', () => {
    const next = writeMealsToPlanDay(week, 0, (meals) =>
      meals.map((m: any) => ({ ...m, totals: { ...m.totals, kcal: m.totals.kcal + 100 } })),
    ) as any;
    const sumDays = next.days.reduce((s: number, d: any) => s + (d.totals?.kcal || 0), 0);
    expect(Math.abs((next.totals?.kcal || 0) - sumDays)).toBeLessThanOrEqual(1);
  });

  it('несуществующий день → null (не создаём пустой день)', () => {
    expect(writeMealsToPlanDay(week, 9, (m) => m)).toBeNull();
    expect(writeMealsToPlanDay(null, 0, (m) => m)).toBeNull();
  });

  it('shouldMirrorToDayPlan отражает только реально открытый день', () => {
    expect(shouldMirrorToDayPlan('week', 2, 2, null)).toBe(true);
    expect(shouldMirrorToDayPlan('week', 2, 1, null)).toBe(false);
    expect(shouldMirrorToDayPlan('three', 1, null, 1)).toBe(true);
    expect(shouldMirrorToDayPlan('three', 1, 1, null)).toBe(false);
  });
});

describe('Перенос дня плана в дневник (идемпотентность)', () => {
  const dayPlan: any = {
    meals: [
      { label: 'Завтрак', items: [item('oats_dry', 80, { p: 12, f: 7, c: 60 })] },
      { label: 'Обед', items: [item('chicken_breast', 150, { p: 31, f: 3.6, c: 0 })] },
    ],
  };

  it('первый вызов добавляет позиции, второй — не дублирует', () => {
    const diary: any = {};
    const first = mergePlanDayIntoDiary(diary, dayPlan, '2026-11-29');
    expect(first.added).toBe(2);
    const second = mergePlanDayIntoDiary(diary, dayPlan, '2026-11-29');
    expect(second.added).toBe(0);
    expect(second.skipped).toBe(2);
    expect(diary['2026-11-29'].meals['Завтрак']).toHaveLength(1);
  });

  it('изменённые граммы — это новая позиция (правка доезжает), старые не удаляются', () => {
    const diary: any = {};
    mergePlanDayIntoDiary(diary, dayPlan, '2026-11-29');
    const edited = JSON.parse(JSON.stringify(dayPlan));
    edited.meals[1].items[0].amount = 180;
    const res = mergePlanDayIntoDiary(diary, edited, '2026-11-29');
    expect(res.added).toBe(1);
    expect(diary['2026-11-29'].meals['Обед'].length).toBeGreaterThanOrEqual(2);
  });

  it('пустой план не создаёт пустую запись дня', () => {
    const diary: any = {};
    const res = mergePlanDayIntoDiary(diary, { meals: [] }, '2026-11-29');
    expect(res.added).toBe(0);
    expect(diary['2026-11-29']).toBeUndefined();
  });
});
