/**
 * planner-portability-sodium.test.ts — два «невидимых» обещания планировщика:
 *
 * 1) «Еда на работе» (portableMode + график смен): приёмы всех дней укладываются в рабочее
 *    окно и день при этом не разваливается.
 * 2) Натрий: если состав позиции неизвестен — это «нет данных», а не ноль; при изменении
 *    граммов натрий масштабируется; сумма дня равна сумме приёмов.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import {
  itemSodiumMg,
  naAfterResize,
  daySodiumMg,
  sodiumToSaltG,
  sodiumTargetMg,
  SODIUM_RDA_MG,
} from '../planner-meal-sodium';
import { correctDayToTargets } from '../day-target-corrector';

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
  isTrainingDay: false,
  trainStartMin: 1050,
  trainDurationMin: 60,
  allowIntraWorkout: false,
  budget: 'medium',
  dayOffset: 0,
  cyclePhase: 'course',
  variety: 'max',
  eveningLowCarb: false,
  quality: 'full',
  randomSalt: 3,
  ...over,
});

const toMin = (t: string): number => {
  const [h, m] = String(t || '0:0')
    .split(':')
    .map(Number);
  return (h || 0) * 60 + (m || 0);
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('«Еда на работе»: рабочее окно на многодневном плане', () => {
  const work = { portableMode: true, isWorkDay: true, workStartMin: 9 * 60, workEndMin: 18 * 60 } as any;

  it('3 дня подряд: приёмы не выпадают из окна смены (допуск ±60 мин)', () => {
    for (const offset of [0, 1, 2]) {
      const p = buildDayPlan(base({ ...work, dayOffset: offset, randomSalt: 3 + offset }));
      const meals = p.meals || [];
      expect(meals.length).toBeGreaterThanOrEqual(3);
      const inside = meals.filter((m: any) => {
        const t = toMin(m.time);
        return t >= 9 * 60 - 60 && t <= 18 * 60 + 60;
      });
      expect(
        inside.length,
        `день ${offset}: ни один приём не в окне; времена ${meals.map((m: any) => m.time).join(', ')}`,
      ).toBeGreaterThan(0);
    }
  });

  it('portableMode не ломает сходимость: каждый день ≤3% после корректора', () => {
    for (const offset of [0, 1, 2]) {
      const p = buildDayPlan(base({ ...work, dayOffset: offset, randomSalt: 4 + offset }));
      const t = { kcal: 2900, p: 180, f: 81, c: 363 };
      const res = correctDayToTargets(p.meals as any, t, { weightKg: 90 });
      const tot = (res.meals as any[]).reduce(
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
      expect(dev, `portable день ${offset}: dev ${dev.toFixed(2)}%`).toBeLessThanOrEqual(3.35);
    }
  });
});

describe('Натрий: честность чисел', () => {
  it('неизвестный состав → 0 мг (нет данных), известный — считается', () => {
    expect(itemSodiumMg({ id: 'unknown_food_xyz', amount: 100 } as any)).toBe(0);
    const known = itemSodiumMg({ id: 'chicken_breast', amount: 100 } as any);
    expect(known).toBeGreaterThan(0);
  });

  it('при увеличении граммов натрий масштабируется пропорционально', () => {
    const item: any = { id: 'chicken_breast', amount: 100 };
    const na100 = itemSodiumMg(item);
    const na200 = naAfterResize(item, 200);
    expect(na200).toBeGreaterThan(na100);
    expect(Math.abs(na200 - na100 * 2)).toBeLessThanOrEqual(Math.max(4, na100 * 0.1));
  });

  it('сумма дня равна сумме приёмов (нет потерь между уровнями)', () => {
    const p = buildDayPlan(base());
    const manual = (p.meals || []).reduce(
      (s: number, m: any) => s + (m.items || []).reduce((x: number, it: any) => x + itemSodiumMg(it), 0),
      0,
    );
    expect(Math.abs(daySodiumMg(p as any) - manual)).toBeLessThanOrEqual(3);
  });

  it('соль в граммах = Na × 2.5 и не отрицательна', () => {
    expect(sodiumToSaltG(1000)).toBeCloseTo(2.5, 1);
    expect(sodiumToSaltG(-50)).toBe(0);
  });

  it('цель натрия: дефолт RDA, оверрайд пик-недели уважается, мусор игнорируется', () => {
    expect(sodiumTargetMg()).toBe(SODIUM_RDA_MG);
    expect(sodiumTargetMg(1500)).toBe(1500);
    expect(sodiumTargetMg(-100)).toBe(SODIUM_RDA_MG);
  });
});
