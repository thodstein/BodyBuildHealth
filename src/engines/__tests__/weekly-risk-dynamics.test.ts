import { describe, expect, it } from 'vitest';
import { calculateWeeklyRiskDynamics } from '../weekly-risk-dynamics.engine';

const course = (startWeek: number, endWeek: number) =>
  [
    {
      id: 'c1',
      substanceId: 'test_enan',
      doseValue: 500,
      doseUnit: 'mg',
      frequency: '2x/wk',
      startWeek,
      endWeek,
    },
  ] as any;

const base = () => ({
  genetics: {},
  nutritionFactor: 0.8,
  trainingFactor: 0.7,
  activeDrugs: { test_enan: { dosePerWeek: 500 } },
  supportCoverage: {},
});

describe('weekly-risk-dynamics: PK-концентрация и честный старт/смыв', () => {
  it('первая неделя уже накапливает препарат, а не даёт 0', () => {
    const res = calculateWeeklyRiskDynamics(base(), course(1, 12));
    expect(res.weeks[0].week).toBe(1);
    expect(res.weeks[0].activeDrugs).toContain('test_enan');
    expect(res.weeks[0].peakConcentration).toBeGreaterThan(0);
    expect(res.weeks[11].peakConcentration).toBeGreaterThan(res.weeks[0].peakConcentration);
    // хвост смыва: после 12-й недели концентрация падает
    expect(res.weeks.length).toBeGreaterThan(12);
    expect(res.weeks[res.weeks.length - 1].peakConcentration).toBeLessThan(res.weeks[11].peakConcentration);
  });

  it('до старта курса препарат не даёт фантомного «пола 5%» риска', () => {
    const late = calculateWeeklyRiskDynamics(base(), course(5, 8));
    const noDrugs = calculateWeeklyRiskDynamics({ ...base(), activeDrugs: {} }, course(5, 8));
    expect(late.weeks[0].peakConcentration).toBe(0);
    expect(late.weeks[0].activeDrugs).toEqual([]);
    expect(late.weeks[0].overallRaw).toBeCloseTo(noDrugs.weeks[0].overallRaw, 6);
    expect(late.weeks[0].overallNet).toBeCloseTo(noDrugs.weeks[0].overallNet, 6);
  });

  it('после полного смыва препарат не остаётся навсегда с 5% дозой', () => {
    const res = calculateWeeklyRiskDynamics(base(), course(1, 4));
    const noDrugs = calculateWeeklyRiskDynamics({ ...base(), activeDrugs: {} }, course(1, 4));
    const last = res.weeks[res.weeks.length - 1];
    const peakWeek = res.weeks[3];
    expect(peakWeek.peakConcentration).toBeGreaterThan(last.peakConcentration);
    expect(last.overallRaw).toBeLessThan(peakWeek.overallRaw);
    expect(last.overallRaw).toBeLessThanOrEqual(noDrugs.weeks[noDrugs.weeks.length - 1].overallRaw + 0.5);
  });

  it('endWeek/startWeek undefined не дают NaN (дефолты 1/12)', () => {
    const res = calculateWeeklyRiskDynamics(base(), [
      { id: 'c1', substanceId: 'test_enan', doseValue: 500, doseUnit: 'mg', frequency: '2x/wk' },
    ] as any);
    expect(res.weeks.length).toBe(18);
    expect(Number.isFinite(res.peakRiskValue)).toBe(true);
    expect(Number.isFinite(res.peakRiskWeek)).toBe(true);
  });
});
