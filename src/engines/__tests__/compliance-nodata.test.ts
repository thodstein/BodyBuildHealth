/**
 * compliance-nodata.test.ts — пустые/нераспознанные маркеры и битые даты
 * не должны давать ложные ~0.8% / NaN%; возвращается insufficientData.
 */
import { describe, it, expect } from 'vitest';
import { analyzeWithCompliance, type ComplianceInput } from '../compliance-engine';

const base = (over: Partial<ComplianceInput> = {}): ComplianceInput =>
  ({
    cycleStartDate: '2026-08-01',
    latestLabDate: '2026-09-01',
    currentDate: '2026-09-15',
    genetics: [],
    markers: [{ name: 'ALT', value: 150, ec50: 50 }],
    ...over,
  }) as ComplianceInput;

describe('compliance-engine: insufficient data', () => {
  it('empty markers -> insufficientData true, probabilityPercent 0, clinicalStatus содержит Недостаточно', () => {
    const r = analyzeWithCompliance(base({ markers: [] }));
    expect(r.riskAnalysis.insufficientData).toBe(true);
    expect(r.riskAnalysis.probabilityPercent).toBe(0);
    expect(r.riskAnalysis.clinicalStatus).toContain('Недостаточно');
    expect(r.organDetails).toEqual({});
  });

  it('unknown marker name -> insufficientData true, probabilityPercent 0, organDetails empty', () => {
    const r = analyzeWithCompliance(base({ markers: [{ name: 'NOT_A_REAL_MARKER', value: 999, ec50: 1 }] }));
    expect(r.riskAnalysis.insufficientData).toBe(true);
    expect(r.riskAnalysis.probabilityPercent).toBe(0);
    expect(r.riskAnalysis.clinicalStatus).toContain('Недостаточно');
    expect(r.organDetails).toEqual({});
  });

  it('valid ALT 150 with real dates -> finite probability in (0,100), insufficientData false', () => {
    const r = analyzeWithCompliance(base());
    expect(r.riskAnalysis.insufficientData).toBe(false);
    expect(Number.isFinite(r.riskAnalysis.probabilityPercent)).toBe(true);
    expect(r.riskAnalysis.probabilityPercent).toBeGreaterThan(0);
    expect(r.riskAnalysis.probabilityPercent).toBeLessThan(100);
    expect(r.organDetails.hepatic).toBeDefined();
  });

  it('invalid date strings -> finite numbers, no NaN, insufficientData true', () => {
    const cases: Array<[string, ComplianceInput]> = [
      ['cycleStartDate not-a-date', base({ cycleStartDate: 'not-a-date' })],
      ['latestLabDate invalid month/day', base({ latestLabDate: '2026-13-45' })],
      ['currentDate rolled-over calendar date', base({ currentDate: '2026-02-30' })],
    ];
    for (const [label, input] of cases) {
      const r = analyzeWithCompliance(input);
      expect(r.riskAnalysis.insufficientData, label).toBe(true);
      expect(r.riskAnalysis.probabilityPercent, label).toBe(0);
      expect(r.systemWarnings.weeksOnCycle, label).toBe(0);
      expect(r.systemWarnings.weeksSinceLastLab, label).toBe(0);
      expect(r.riskAnalysis.penaltyMultiplierApplied, label).toBe(1);
      expect(r.riskAnalysis.clinicalStatus, label).toContain('Недостаточно');
      expect(r.systemWarnings.penaltyStatus, label).toContain('Некорректная дата');
      expect(r.organDetails, label).toEqual({});
      const numericValues = [
        r.systemWarnings.weeksOnCycle,
        r.systemWarnings.weeksSinceLastLab,
        r.riskAnalysis.penaltyMultiplierApplied,
        r.riskAnalysis.worstHillScore,
        r.riskAnalysis.severity95th,
        r.riskAnalysis.zTotalRaw,
        r.riskAnalysis.zTotalAdjusted,
        r.riskAnalysis.probabilityPercent,
      ];
      for (const n of numericValues) {
        expect(Number.isFinite(n), `${label}: ${n}`).toBe(true);
      }
    }
  });

  it('NaN-значение/ec50 маркера не проходит гейт; null-запись не роняет расчёт', () => {
    const nanVal = analyzeWithCompliance(base({ markers: [{ name: 'ALT', value: NaN, ec50: 50 }] }));
    expect(nanVal.riskAnalysis.insufficientData).toBe(true);
    expect(nanVal.riskAnalysis.probabilityPercent).toBe(0);
    const nanEc50 = analyzeWithCompliance(base({ markers: [{ name: 'ALT', value: 150, ec50: NaN }] }));
    expect(nanEc50.riskAnalysis.insufficientData).toBe(true);
    expect(nanEc50.riskAnalysis.probabilityPercent).toBe(0);

    const mixed = analyzeWithCompliance(
      base({ markers: [null as any, { name: 'ALT', value: '150' as any, ec50: 50 }] }),
    );
    expect(mixed.riskAnalysis.insufficientData).toBe(false);
    expect(Number.isFinite(mixed.riskAnalysis.probabilityPercent)).toBe(true);
    expect(mixed.riskAnalysis.probabilityPercent).toBeGreaterThan(0);
    expect(mixed.organDetails.hepatic).toBeDefined();
  });

  it('пустая строка/null/bool не превращаются в 0; имя маркера триммится', () => {
    for (const v of ['', '   ', null, undefined, false]) {
      const r = analyzeWithCompliance(base({ markers: [{ name: 'ALT', value: v as any, ec50: 50 }] }));
      expect(r.riskAnalysis.insufficientData, String(v)).toBe(true);
      expect(r.riskAnalysis.probabilityPercent, String(v)).toBe(0);
    }
    const trimmed = analyzeWithCompliance(base({ markers: [{ name: ' ALT ', value: 150, ec50: 50 }] }));
    expect(trimmed.riskAnalysis.insufficientData).toBe(false);
    expect(trimmed.organDetails.hepatic).toBeDefined();
    expect(Number.isFinite(trimmed.riskAnalysis.probabilityPercent)).toBe(true);
  });

  it('IGF-1 и Zinc — распознанные маркеры MDSS (ghigf/skin), а не «неизвестно»', () => {
    const igf = analyzeWithCompliance(base({ markers: [{ name: 'IGF-1', value: 300, ec50: 150 }] }));
    expect(igf.riskAnalysis.insufficientData).toBe(false);
    expect(igf.organDetails.ghigf).toBeDefined();
    expect(Number.isFinite(igf.riskAnalysis.probabilityPercent)).toBe(true);

    const zinc = analyzeWithCompliance(base({ markers: [{ name: 'Zinc', value: 130, ec50: 100 }] }));
    expect(zinc.riskAnalysis.insufficientData).toBe(false);
    expect(zinc.organDetails.skin).toBeDefined();
    expect(Number.isFinite(zinc.riskAnalysis.probabilityPercent)).toBe(true);
  });
});
