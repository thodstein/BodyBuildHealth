import { describe, expect, it } from 'vitest';
import {
  CALC_BARS_KG,
  estimateOneRepMax,
  percentOfOneRm,
  plateBreakdown,
  roundHalfKg,
  trainingPercentTable,
  warmupCalcSteps,
} from '../strength-sport-load-calc.engine';
import { platesLabel } from '../strength-sport-plates.engine';

describe('ss-load-calc-2026-12-25: калькуляторы нагрузки ТА/стронгмена', () => {
  it('estimateOneRepMax: Epley/Brzycki, reps=1 → сам вес, невалидное → null', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 1, 'brzycki')).toBe(100);
    expect(estimateOneRepMax(100, 5, 'epley')).toBe(116.5); // 100 * (1 + 5/30) = 116.67 → 116.5
    expect(estimateOneRepMax(100, 5, 'brzycki')).toBe(112.5); // 100 * 36/32
    expect(estimateOneRepMax(82.5, 3, 'epley')).toBe(91); // 82.5 * 1.1 = 90.75 → 91
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(100, 16)).toBeNull();
    expect(estimateOneRepMax(Number.NaN, 5)).toBeNull();
  });

  it('percentOfOneRm / trainingPercentTable: 0.5 кг шаг и честный null вне диапазона', () => {
    expect(roundHalfKg(90.75)).toBe(91);
    expect(percentOfOneRm(100, 85)).toBe(85);
    expect(percentOfOneRm(120, 90)).toBe(108);
    expect(percentOfOneRm(101, 75)).toBe(76);
    expect(percentOfOneRm(100, 0)).toBeNull();
    expect(percentOfOneRm(100, 151)).toBeNull();
    expect(percentOfOneRm(0, 80)).toBeNull();
    const rows = trainingPercentTable(100);
    expect(rows[0]).toEqual({ pct: 100, kg: 100 });
    expect(rows.find((r) => r.pct === 50)).toEqual({ pct: 50, kg: 50 });
    expect(trainingPercentTable(0).every((r) => r.kg === null)).toBe(true);
  });

  it('warmupCalcSteps: делегирует warmupRampFor и добавляет % и блины', () => {
    const steps = warmupCalcSteps(100, 'snatch', 'intermediate');
    expect(steps.map((s) => s.weight)).toEqual([40, 60, 80]);
    expect(steps.map((s) => s.pctOfWorking)).toEqual([40, 60, 80]);
    expect(steps.map((s) => s.reps)).toEqual([5, 3, 2]);
    expect(steps[0].plates && platesLabel(steps[0].plates)).toBe('5+2.5'); // 20 + 5 + 2*(5+2.5) = 40
    expect(steps[2].plates?.remainderKg).toBe(0);
    expect(warmupCalcSteps(10, 'snatch')).toEqual([]);
    expect(warmupCalcSteps(0, 'snatch')).toEqual([]);
  });

  it('plateBreakdown: гриф 20/15/7, замки, остаток при неточном весе', () => {
    const men = plateBreakdown(100, { barKg: 20, collars: true });
    expect(men.barKg).toBe(20);
    expect(men.collarsKg).toBe(5);
    expect(platesLabel(men)).toBe('25+10+2.5');
    expect(men.loadedKg).toBe(100);
    expect(men.remainderKg).toBe(0);

    const noCollars = plateBreakdown(100, { barKg: 20, collars: false });
    expect(noCollars.collarsKg).toBe(0);
    expect(platesLabel(noCollars)).toBe('25+15');
    expect(noCollars.remainderKg).toBe(0);

    const women = plateBreakdown(100, { barKg: 15, collars: true });
    expect(women.barKg).toBe(15);
    expect(platesLabel(women)).toBe('25+15');
    expect(women.loadedKg).toBe(100);

    const tech = plateBreakdown(40, { barKg: 7, collars: true });
    expect(tech.barKg).toBe(7);
    expect(tech.loadedKg).toBe(40);
    expect(tech.remainderKg).toBe(0);

    const inexact = plateBreakdown(97.5, { barKg: 20, collars: true });
    expect(inexact.loadedKg).toBe(97);
    expect(inexact.remainderKg).toBe(0.5);
    expect(platesLabel(inexact)).toBe('25+10+1');

    expect([...CALC_BARS_KG]).toEqual([20, 15, 7]);
  });
});
