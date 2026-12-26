/**
 * female-hormone-single-source.test.ts — медицинская согласованность женских
 * порогов и якорей:
 *  - E2 женщины в risk-модели и верификации читает FEMALE_HORMONE_ULN.E2 (400/800),
 *    а не старые 150/220/400 (нормальная лютеиновая E2 300 больше не m=2);
 *  - lab-pharma корреляции берут PRL/E2/TT/HCT/HGB/RBC из lab-norms (PRL 37.7,
 *    E2 30–400), локальных литералов 25/400 больше нет;
 *  - якоря верификации совпадают с clinicalFloorsForLabs (LDL 3.4/4.9, PRL 25/50).
 */
import { describe, expect, it } from 'vitest';
import {
  FEMALE_E2_STEPS,
  FEMALE_HORMONE_ULN,
  FEMALE_HORMONE_ULN_READ,
  FEMALE_LAB_BOUNDS,
  getLabNorm,
} from '../lab-norms.engine';
import { clinicalFloorsForLabs, getMiLabStep } from '../risk-engine-tz-spec';
import {
  buildVerificationReport,
  markerStatus,
  markerThresholds,
  thresholdText,
  VERIFICATION_SYSTEMS,
} from '../risk-verification.engine';
import { analyzeLabDrugCorrelation } from '../lab-pharma-correlation.engine';
import type { LabPoint } from '../../core/types';

const e2Marker = () =>
  VERIFICATION_SYSTEMS.flatMap((s) => s.mechanisms)
    .find((m) => m.id === 'rep4')!
    .markers.find((m) => m.code === 'E2')!;
const lab = (code: string, value: number, unit = ''): LabPoint =>
  ({ id: `${code}-${value}`, code, name: code, value, unit, date: '2026-12-20', phase: 'mid' }) as LabPoint;

describe('женский E2: один канон 400/800 (не 150/220/400)', () => {
  it('FEMALE_E2_STEPS выводится из FEMALE_HORMONE_ULN.E2', () => {
    expect(FEMALE_E2_STEPS).toEqual([
      FEMALE_HORMONE_ULN.E2.high,
      FEMALE_HORMONE_ULN.E2.criticalHigh,
      FEMALE_HORMONE_ULN.E2.criticalHigh,
    ]);
    expect(FEMALE_E2_STEPS).toEqual([400, 800, 800]);
  });

  it('модель: нормальная лютеиновая E2 300 → m=0; 450 → m=1; 900 → m=3', () => {
    expect(getMiLabStep('rep4', { E2: 300 }, 'female')).toBe(0);
    expect(getMiLabStep('rep4', { E2: 450 }, 'female')).toBe(1);
    expect(getMiLabStep('rep4', { E2: 900 }, 'female')).toBe(3);
    // мужской путь не изменился
    expect(getMiLabStep('rep4', { E2: 90 }, 'male')).toBe(2);
  });

  it('верификация держит тот же ряд и показывает две уникальные границы', () => {
    const e2 = e2Marker();
    expect(markerThresholds(e2, 'female')).toEqual(FEMALE_E2_STEPS);
    expect(markerStatus(e2, 100, 'female')).toBe(0);
    expect(markerStatus(e2, 450, 'female')).toBe(1);
    expect(markerStatus(e2, 750, 'female')).toBe(1);
    expect(markerStatus(e2, 900, 'female')).toBe(3);
    expect(thresholdText(e2, 'female')).toBe('≥400 · ≥800');
  });
});

describe('lab-pharma: женские границы из lab-norms, без локальных литералов', () => {
  it('PRL: 30 — норма (верх 37.7), 45 — высокий; рекомендация называет 37.7', () => {
    const normal = analyzeLabDrugCorrelation([lab('PRL', 30)], [], 'on_cycle', 'female');
    expect(normal.some((x) => x.marker === 'PRL')).toBe(false);
    const high = analyzeLabDrugCorrelation([lab('PRL', 45)], [], 'on_cycle', 'female').find((x) => x.marker === 'PRL')!;
    expect(high.actualStatus).toBe('high');
    expect(high.recommendation).toContain(String(FEMALE_HORMONE_ULN_READ.PRL.high));
    expect(high.expectedRange[1]).toBeCloseTo(FEMALE_HORMONE_ULN_READ.PRL.high, 5);
  });

  it('E2: 20 — низкий (низ канона 30), 35 — норма; HCT 49 — высокий (48×0.95 на курсе)', () => {
    const low = analyzeLabDrugCorrelation([lab('E2', 20)], [], 'on_cycle', 'female').find((x) => x.marker === 'E2')!;
    expect(low.actualStatus).toBe('low');
    expect(low.expectedRange[0]).toBe(FEMALE_HORMONE_ULN.E2.low);
    expect(analyzeLabDrugCorrelation([lab('E2', 35)], [], 'on_cycle', 'female').some((x) => x.marker === 'E2')).toBe(
      false,
    );
    const hct = analyzeLabDrugCorrelation([lab('HCT', 49)], [], 'on_cycle', 'female').find((x) => x.marker === 'HCT')!;
    expect(hct.actualStatus).toBe('high');
    expect(hct.expectedRange[1]).toBeCloseTo(FEMALE_LAB_BOUNDS.HCT.uln * 0.95, 5); // on_cycle: верх ×0.95
  });

  it('HDL: 1.1 у женщины — низкий (LLN 1.2), 1.3 — норма; у мужчины 1.1 — норма', () => {
    const low = analyzeLabDrugCorrelation([lab('HDL', 1.1)], [], 'on_cycle', 'female').find((x) => x.marker === 'HDL')!;
    expect(low.actualStatus).toBe('low');
    expect(low.expectedRange[0]).toBe(1.2);
    expect(analyzeLabDrugCorrelation([lab('HDL', 1.3)], [], 'on_cycle', 'female').some((x) => x.marker === 'HDL')).toBe(
      false,
    );
    expect(analyzeLabDrugCorrelation([lab('HDL', 1.1)], [], 'on_cycle', 'male').some((x) => x.marker === 'HDL')).toBe(
      false,
    );
  });

  it('женские TT/FT/HGB: TT 50 — норма, 100 — высокий; HGB 125 — норма; FT 8 — высокий', () => {
    expect(analyzeLabDrugCorrelation([lab('TT', 50)], [], 'on_cycle', 'female').some((x) => x.marker === 'TT')).toBe(
      false,
    );
    const tt100 = analyzeLabDrugCorrelation([lab('TT', 100)], [], 'on_cycle', 'female').find((x) => x.marker === 'TT')!;
    expect(tt100.actualStatus).toBe('high');
    expect(tt100.expectedRange[1]).toBeCloseTo(FEMALE_HORMONE_ULN_READ.TT.high, 1);
    expect(tt100.recommendation).toContain(String(FEMALE_HORMONE_ULN_READ.TT.high));

    expect(analyzeLabDrugCorrelation([lab('HGB', 125)], [], 'on_cycle', 'female').some((x) => x.marker === 'HGB')).toBe(
      false,
    );
    const hgb110 = analyzeLabDrugCorrelation([lab('HGB', 110)], [], 'on_cycle', 'female').find(
      (x) => x.marker === 'HGB',
    )!;
    expect(hgb110.actualStatus).toBe('low');

    const ft8 = analyzeLabDrugCorrelation([lab('FT', 8)], [], 'on_cycle', 'female').find((x) => x.marker === 'FT')!;
    expect(ft8.actualStatus).toBe('high');
    expect(ft8.expectedRange[1]).toBeCloseTo(5.45, 2);
    expect(analyzeLabDrugCorrelation([lab('FT', 3)], [], 'on_cycle', 'female').some((x) => x.marker === 'FT')).toBe(
      false,
    );
  });

  it('getLabNorm female: PRL 37.7, TT 173, E2 30–400, HDL LLN 1.2', () => {
    expect(getLabNorm('PRL', 'female')!.uln).toBeCloseTo(FEMALE_HORMONE_ULN_READ.PRL.high, 5);
    expect(getLabNorm('TT', 'female')!.uln).toBeCloseTo(FEMALE_HORMONE_ULN_READ.TT.high, 5);
    expect(getLabNorm('E2', 'female')!.lln).toBe(FEMALE_HORMONE_ULN.E2.low);
    expect(getLabNorm('E2', 'female')!.uln).toBe(FEMALE_HORMONE_ULN.E2.high);
    expect(getLabNorm('HDL', 'female')!.lln).toBe(1.2);
  });
});

describe('якоря верификации = clinicalFloorsForLabs (без дрейфа)', () => {
  const count = (labs: Record<string, number>, sex?: 'male' | 'female') => {
    const engine = clinicalFloorsForLabs(labs, sex).length;
    const report = buildVerificationReport(labs, sex).floorsCount;
    return { engine, report };
  };
  it.each([
    ['LDL 3.4/3.5', { LDL: 3.5 }, 'male', 1],
    ['LDL 4.9 (оба якоря)', { LDL: 4.9 }, 'male', 2],
    ['PRL 30 male (>25)', { PRL: 30 }, 'male', 1],
    ['PRL 60 male (>50 и >25)', { PRL: 60 }, 'male', 2],
    ['PRL 30 female — норма (верх 37.7)', { PRL: 30 }, 'female', 0],
    ['PRL 45 female (>37.7)', { PRL: 45 }, 'female', 1],
    ['PRL 80 female (>70.8 и >37.7)', { PRL: 80 }, 'female', 2],
    ['HCT 55 male (51 и 54)', { HCT: 55 }, 'male', 2],
  ] as const)('%s', (_name, labs, sex, expected) => {
    const c = count(labs as any, sex);
    expect(c.engine).toBe(expected);
    expect(c.report).toBe(expected);
  });
});
