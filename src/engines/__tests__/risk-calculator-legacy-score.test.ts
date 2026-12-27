import { describe, expect, it } from 'vitest';
import { calculateRiskScore } from '../risk-calculator.engine';
import type { LabPoint } from '../../core/types';

const lab = (code: string, value: number, unit: string): LabPoint =>
  ({ id: `${code}-${value}`, code, name: code, value, unit, date: '2026-12-27', phase: 'course' }) as LabPoint;
const bounded = (code: string, value: number, unit: string, bound: '<' | '>'): LabPoint =>
  ({ ...lab(code, value, unit), id: `${code}-${value}-${bound}`, bound }) as LabPoint;

describe('risk-calculator.engine (legacy HealthDiary score) на канонических данных', () => {
  it('tren_acet + test_enan дают ненулевой totalRisk и score < 100', () => {
    const r = calculateRiskScore(['tren_acet', 'test_enan']);
    expect(r.totalRisk).toBeGreaterThan(0);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThan(100);
    expect(r.organLoad.hepatic).toBeGreaterThan(0);
    expect(r.organLoad.hematologic).toBeGreaterThan(0);
    expect(r.systemLoad.hepatic).toBeGreaterThan(0);
    expect(r.flags.some((f) => f.includes('tren_acet'))).toBe(true);
  });

  it('алиас tren_ace сводится к tren_acet через resolvePedAlias', () => {
    expect(calculateRiskScore(['tren_ace']).totalRisk).toBe(calculateRiskScore(['tren_acet']).totalRisk);
  });

  it('неизвестное вещество — честный флаг и score < 100, а не «здоровые 100»', () => {
    const r = calculateRiskScore(['mystery_aas_xyz']);
    expect(r.totalRisk).toBeGreaterThan(0);
    expect(r.score).toBeLessThan(100);
    expect(r.organLoad.unknown).toBeGreaterThan(0);
    expect(r.flags.some((f) => f.includes('mystery_aas_xyz'))).toBe(true);
  });

  it('анализы: единицы и канон UCUM вместо порога value > 100', () => {
    // BIL 60 мкмоль/л повышен при ULN 17.1 — старый `value > 100` его не видел.
    const bil = calculateRiskScore([], [lab('BIL', 60, 'umol/L')]);
    expect(bil.flags.some((f) => f.includes('BIL'))).toBe(true);
    expect(bil.risks.map((x) => x.id)).toContain('BIL');
    expect(bil.score).toBeLessThan(100);

    // HGB 150 г/л — норма (ULN 170): число > 100, но флага быть не должно.
    const hgb = calculateRiskScore([], [lab('HGB', 150, 'g/L')]);
    expect(hgb.flags).toEqual([]);
    expect(hgb.risks).toEqual([]);
    expect(hgb.score).toBe(100);

    // ALT 80 Ед/л выше ULN 40.
    const alt = calculateRiskScore([], [lab('ALT', 80, 'U/L')]);
    expect(alt.risks.map((x) => x.id)).toContain('ALT');
  });

  it('несовместимая единица (КФК-МВ 100 нг/мл против нормы Е/л) не даёт ложного высокого риска', () => {
    const r = calculateRiskScore([], [lab('CK_MB', 100, 'ng/mL')]);
    expect(r.flags).toEqual([]);
    expect(r.risks).toEqual([]);
    expect(r.score).toBe(100);
  });

  it('граница «>5» у TT не доказывает низкое: флага ↓ и штрафа нет', () => {
    const r = calculateRiskScore([], [bounded('TT', 5, 'ng/dL', '>')]);
    expect(r.flags).toEqual([]);
    expect(r.risks).toEqual([]);
    expect(r.score).toBe(100);
  });

  it('доказанная граница считается: TT «>1000» — высокий, TT «<5» — низкий', () => {
    const high = calculateRiskScore([], [bounded('TT', 1000, 'ng/dL', '>')]);
    expect(high.risks.map((x) => x.id)).toContain('TT');
    expect(high.flags.some((f) => f.includes('TT ↑'))).toBe(true);
    const low = calculateRiskScore([], [bounded('TT', 5, 'ng/dL', '<')]);
    expect(low.risks.map((x) => x.id)).toContain('TT');
    expect(low.flags.some((f) => f.includes('TT ↓'))).toBe(true);
  });

  it('без единицы значение читается как prefUnit (точное отклонение по-прежнему видно)', () => {
    const r = calculateRiskScore([], [lab('ALT', 80, '')]);
    expect(r.risks.map((x) => x.id)).toContain('ALT');
    expect(r.flags.some((f) => f.includes('ALT ↑'))).toBe(true);
    expect(r.score).toBeLessThan(100);
  });
});
