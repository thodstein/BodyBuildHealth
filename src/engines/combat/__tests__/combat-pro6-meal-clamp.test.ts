/**
 * combat-pro6-meal-clamp.test.ts — PRO-6: `meals` принимает только 4 или 5,
 * а округлённые граммы слотов в сумме точно дают округлённый дневной макрос.
 */
import { describe, it, expect } from 'vitest';
import { buildMealSchedule } from '../combat-meal-schedule';

const BASE = { kcal: 3000, proteinG: 180, carbsG: 375, fatG: 80 };

describe('PRO-6 buildMealSchedule: строгий meals', () => {
  it('meals 3, 6, NaN и строка "5" — null, а не тихие 4 слота', () => {
    expect(buildMealSchedule({ ...BASE, meals: 3 })).toBeNull();
    expect(buildMealSchedule({ ...BASE, meals: 6 })).toBeNull();
    expect(buildMealSchedule({ ...BASE, meals: NaN })).toBeNull();
    expect(buildMealSchedule({ ...BASE, meals: '5' as any })).toBeNull();
  });

  it('meals 4/5 (и 5.0) — ровно 4/5 слотов; без meals — 4', () => {
    expect(buildMealSchedule({ ...BASE })!.slots).toHaveLength(4);
    expect(buildMealSchedule({ ...BASE, meals: 4 })!.slots).toHaveLength(4);
    expect(buildMealSchedule({ ...BASE, meals: 5 })!.slots).toHaveLength(5);
    expect(buildMealSchedule({ ...BASE, meals: 5.0 })!.slots).toHaveLength(5);
  });
});

describe('PRO-6 buildMealSchedule: округление граммов', () => {
  type MacroKey = 'kcal' | 'proteinG' | 'carbsG' | 'fatG';
  const INPUT: Record<MacroKey, number> = { kcal: 2800.4, proteinG: 180.6, carbsG: 330.4, fatG: 90.5 };
  const KEYS: MacroKey[] = ['kcal', 'proteinG', 'carbsG', 'fatG'];

  it('4 и 5 приёмов: все слоты целые, суммы === round(вход), остаток у первого', () => {
    for (const meals of [4, 5] as const) {
      const schedule = buildMealSchedule({ ...INPUT, meals });
      expect(schedule, `meals ${meals}`).not.toBeNull();
      const slots = schedule!.slots;
      for (const slot of slots) {
        for (const key of KEYS) {
          expect(Number.isInteger(slot[key]), `meals ${meals}: ${key}=${slot[key]}`).toBe(true);
        }
      }
      for (const key of KEYS) {
        const total = Math.round(INPUT[key]);
        const sum = slots.reduce((acc, slot) => acc + slot[key], 0);
        expect(sum, `meals ${meals}: сумма ${key}`).toBe(total);
        const base = Math.floor(total / slots.length);
        expect(slots[0][key], `meals ${meals}: остаток в первом слоте ${key}`).toBe(
          base + (total - base * slots.length),
        );
      }
    }
    expect(buildMealSchedule({ ...INPUT, meals: 4 })!.kcal).toBe(Math.round(INPUT.kcal));
  });
});
