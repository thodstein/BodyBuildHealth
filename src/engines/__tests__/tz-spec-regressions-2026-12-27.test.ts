import { describe, expect, it } from 'vitest';
import { calculateTzSpecRisk } from '../risk-engine-tz-spec';

const base = (over: Partial<Parameters<typeof calculateTzSpecRisk>[0]> = {}) => ({
  drugClass: 'aas' as const,
  drugName: 'test_enan',
  dose: 500,
  duration: 12,
  form: 'inject' as const,
  combinations: 1,
  labCoverage: 0.3,
  labValues: {} as Record<string, number>,
  drugs: [{ drugClass: 'aas' as const, drugName: 'test_enan', dose: 500, form: 'inject' as const }],
  supportSubstances: [] as string[],
  ...over,
});

describe('risk-engine-tz-spec: explanation для умеренной зоны (25–49%)', () => {
  it('органы 25–49% не печатают «Все системы в норме.» и называют топ-орган', () => {
    const r = calculateTzSpecRisk(base());
    const maxAfter = Math.max(...r.organs.map((o) => o.afterPercent));
    expect(maxAfter).toBeGreaterThanOrEqual(25);
    expect(maxAfter).toBeLessThan(50);
    expect(r.explanation).not.toContain('Все системы в норме');
    expect(r.explanation).toContain('умеренная зона');
    expect(r.explanation).toContain('Печень');
  });

  it('низкий риск (<25%) по-прежнему «Все системы в норме.»', () => {
    const r = calculateTzSpecRisk(
      base({
        drugName: 'prim_enan',
        dose: 200,
        drugs: [{ drugClass: 'aas', drugName: 'prim_enan', dose: 200, form: 'inject' }],
      }),
    );
    expect(Math.max(...r.organs.map((o) => o.afterPercent))).toBeLessThan(25);
    expect(r.explanation).toContain('Все системы в норме.');
  });

  it('нет смоделированных препаратов — не «в норме», а честный no_data', () => {
    const r = calculateTzSpecRisk(
      base({
        drugName: 'unknown_drug_xyz',
        drugs: [{ drugClass: 'aas', drugName: 'unknown_drug_xyz', dose: 500, form: 'inject' }],
      }),
    );
    expect(r.riskStatus).toBe('no_data');
    expect(r.explanation).not.toContain('Все системы в норме');
    expect(r.explanation).toContain('Нет данных для оценки систем');
  });
});

describe('risk-engine-tz-spec: длительность препарата без endWeek', () => {
  const drug = (over: Record<string, unknown> = {}) => ({
    drugClass: 'aas' as const,
    drugName: 'test_enan',
    dose: 500,
    form: 'inject' as const,
    ...over,
  });

  it('20-недельный курс: открытый хвост (startWeek 1) получает T как явный 1–20', () => {
    const open = calculateTzSpecRisk(base({ duration: 20, drugs: [drug({ startWeek: 1 })] }));
    const explicit = calculateTzSpecRisk(base({ duration: 20, drugs: [drug({ startWeek: 1, endWeek: 20 })] }));
    expect(open.overallAfter).toBe(explicit.overallAfter);
    expect(open.organs.map((o) => o.afterPercent)).toEqual(explicit.organs.map((o) => o.afterPercent));
    // Старое поведение (12 недель → T=1.4) давало меньший риск, чем 20 недель (T=1.6).
    const twelve = calculateTzSpecRisk(base({ duration: 12, drugs: [drug({ startWeek: 1 })] }));
    expect(open.overallAfter).toBeGreaterThan(twelve.overallAfter);
  });

  it('явный endWeek за концом курса обрезается длительностью курса', () => {
    const over = calculateTzSpecRisk(base({ duration: 12, drugs: [drug({ startWeek: 1, endWeek: 20 })] }));
    const exact = calculateTzSpecRisk(base({ duration: 12, drugs: [drug({ startWeek: 1, endWeek: 12 })] }));
    expect(over.overallAfter).toBe(exact.overallAfter);
    expect(over.organs.map((o) => o.afterPercent)).toEqual(exact.organs.map((o) => o.afterPercent));
  });
});
