/**
 * rir-matrix-deload.test.ts — RIR делода не выходит за 0..5.
 *
 * Дефект: база матрицы для deload уже 4, а `calculateWeeklyProgression`
 * добавлял ещё +2 → RIR 6 в неделях 4/8 12-недельного плана. `calculateRIR`
 * для той же фазы возвращал 4 — два числа для одного состояния.
 */
import { describe, expect, it } from 'vitest';
import type { TrainingInput } from '../../core/types';
import {
  calculateRIR,
  calculateWeeklyProgression,
  generateWeeklyPlan,
  mesocyclePhaseForWeek,
} from '../rir-matrix.engine';

const input: TrainingInput = {
  goal: 'bulk',
  level: 'intermediate',
  daysPerWeek: 4,
  recovery: 70,
  fatigue: 40,
  nutrition: 80,
  weakPoints: [],
};

describe('RIR делода в rir-matrix', () => {
  it('неделя 4 в 12-недельном плане — deload с RIR 4, а не 6', () => {
    expect(mesocyclePhaseForWeek(4, 12)).toBe('deload');

    const week4 = calculateWeeklyProgression(input, 4, 12);

    expect(week4.phase).toBe('deload');
    expect(week4.rir).toBe(4);
  });

  it('весь план держит RIR в физиологичном 0..5', () => {
    for (const week of generateWeeklyPlan(input, 16)) {
      expect(week.rir).toBeGreaterThanOrEqual(0);
      expect(week.rir).toBeLessThanOrEqual(5);
    }
  });

  it('плохое восстановление/усталость не выталкивают RIR выше 5', () => {
    const wrecked: TrainingInput = { ...input, recovery: 20, fatigue: 90 };
    for (const week of generateWeeklyPlan(wrecked, 12)) {
      expect(week.rir).toBeLessThanOrEqual(5);
    }
  });

  it('calculateRIR тоже клампится 0..5 (rehab/base + recovery<50 + fatigue>70)', () => {
    // Раньше эта ветка давала 6: база 4 + 1 + 1 без верхнего клампа.
    const { rir } = calculateRIR('rehab', 'beginner', 'base', 1, false, false, 20, 90);
    expect(rir).toBeLessThanOrEqual(5);
    expect(rir).toBeGreaterThanOrEqual(0);
  });
});
