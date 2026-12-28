import { describe, expect, it } from 'vitest';
import { buildPeriodGoal } from '../period-targets';

const T = (kcal: number, protein = 160, fats = 70, carbs = 250) => ({ kcal, protein, fats, carbs });

describe('buildPeriodGoal: цели по дням (тренировка/отдых/рефид)', () => {
  it('без per-day целей поведение прежнее: daily × дни', () => {
    const goal = buildPeriodGoal(T(5000, 300, 140, 500), T(2500), 2, 7);
    expect(goal.goalPerLoggedDays).toEqual(T(5000, 320, 140, 500));
    expect(goal.goalPerPeriod).toEqual(T(17500, 1120, 490, 1750));
    expect(goal.pctOfDaily.kcal).toBe(100);
  });

  it('норма за дни с записями = сумма целей этих дней, а не средняя × N', () => {
    // День 1 — отдых 1900, день 2 — рефид 2600 (сумма 4500, а не 2×2250 = 4500).
    // Возьмём цели с заметной разницей: 1900 и 3000 → сумма 4900.
    const loggedGoals = [T(1900, 170, 55, 180), T(3000, 170, 40, 480)];
    const periodGoals = [...loggedGoals, ...Array.from({ length: 5 }, () => T(2200, 170, 60, 240))];
    const goal = buildPeriodGoal(T(4600, 340, 95, 500), T(2200, 170, 60, 240), 2, 7, loggedGoals, periodGoals);
    expect(goal.goalPerLoggedDays).toEqual(T(4900, 340, 95, 660));
    expect(goal.goalPerPeriod.kcal).toBe(1900 + 3000 + 5 * 2200);
    // % выполнения — против средней цели этих же дней (2450), а не 2200.
    expect(goal.avgPerDay.kcal).toBe(2300);
    expect(goal.pctOfDaily.kcal).toBe(Math.round((2300 / 2450) * 100));
    expect(goal.pctOfPeriod.kcal).toBe(Math.round((4600 / 4900) * 100));
  });

  it('переданные цели неверной длины игнорируются (честный фолбэк)', () => {
    const goal = buildPeriodGoal(T(2500), T(2500), 2, 7, [T(3000)], null);
    expect(goal.goalPerLoggedDays.kcal).toBe(5000);
    expect(goal.goalPerPeriod.kcal).toBe(17500);
  });
});
