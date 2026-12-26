import { describe, expect, it } from 'vitest';
import { ucumInfo } from '../../core/constants';
import { calculateRiskFromAnalyses } from '../risk-calculator-v2.engine';

function lab(code: string, side: 'high' | 'low') {
  const info = ucumInfo(code) as { lln: number; uln: number; prefUnit: string } | undefined;
  if (!info) throw new Error(`нет нормы для ${code}`);
  const value = side === 'high' ? info.uln * 1.5 : info.lln * 0.5;
  return { code, name: code, value, unit: info.prefUnit, date: '2026-12-20' };
}

function contrib(code: string, side: 'high' | 'low' = 'high') {
  const res = calculateRiskFromAnalyses([lab(code, side)] as any, 'male');
  return (res as { systemContributions: Record<string, number> }).systemContributions;
}

describe('risk-calculator-v2: канонические коды склада не теряются', () => {
  it('CHOL → cardio', () => {
    expect(contrib('CHOL').cardio).toBeGreaterThan(0);
  });

  it('UREA → renal', () => {
    expect(contrib('UREA').renal).toBeGreaterThan(0);
  });

  it('EGFR (низкий) → renal (inverse-маркер)', () => {
    expect(contrib('EGFR', 'low').renal).toBeGreaterThan(0);
  });

  it('PROTEIN_URINE → renal', () => {
    expect(contrib('PROTEIN_URINE').renal).toBeGreaterThan(0);
  });

  it('URIC_ACID → renal и metabolic', () => {
    const c = contrib('URIC_ACID');
    expect(c.renal).toBeGreaterThan(0);
    expect(c.metabolic).toBeGreaterThan(0);
  });

  it('CYSTATIN_C (раньше опечатка CYSATIN_C) → renal', () => {
    expect(contrib('CYSTATIN_C').renal).toBeGreaterThan(0);
  });

  it('FOL (низкий) → neuro', () => {
    expect(contrib('FOL', 'low').neuro).toBeGreaterThan(0);
  });

  it('HOMAIR → metabolic и endocrine', () => {
    const c = contrib('HOMAIR');
    expect(c.metabolic).toBeGreaterThan(0);
    expect(c.endocrine).toBeGreaterThan(0);
  });

  it('T3/T4 → endocrine', () => {
    expect(contrib('T3').endocrine).toBeGreaterThan(0);
    expect(contrib('T4').endocrine).toBeGreaterThan(0);
  });
});
