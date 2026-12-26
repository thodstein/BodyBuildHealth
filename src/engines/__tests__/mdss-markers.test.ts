import { describe, expect, it } from 'vitest';
import { buildMdssMarkers, MDSS_MARKER_NAMES } from '../mdss-markers';
import { runMDSS } from '../mdss-engine';

const one = (code: string, value: number, unit?: string) => buildMdssMarkers([{ code, value, unit }]);

describe('mdss-markers: канонические коды и правильные органы-маркеры', () => {
  it('TT → Testosterone_Total (раньше ошибочно уходил в DHT)', () => {
    const m = one('TT', 500, 'ng/dL');
    expect(m[0].name).toBe('Testosterone_Total');
    expect(m[0].name).not.toBe('DHT');
  });

  it('TSH → TSH (раньше ошибочно уходил в Cortisol_night)', () => {
    const m = one('TSH', 6, 'mIU/L');
    expect(m[0].name).toBe('TSH');
    expect(m[0].name).not.toBe('Cortisol_night');
  });

  it('HDL → HDL с inverted=true (раньше был oxLDL)', () => {
    const m = one('HDL', 0.7, 'mmol/L');
    expect(m[0].name).toBe('HDL');
    expect(m[0].isInverted).toBe(true);
  });

  it('канонические коды склада: CREATININE, CYSTATIN_C, NT_PROBNP, PRL, UACR', () => {
    expect(one('CREATININE', 150, 'umol/L')[0].name).toBe('Creatinine');
    expect(one('CYSTATIN_C', 2, 'mg/L')[0].name).toBe('Cystatin_C');
    expect(one('NT_PROBNP', 300, 'pg/mL')[0].name).toBe('NT-proBNP');
    expect(one('PRL', 30, 'ng/mL')[0].name).toBe('Prolactin');
    expect(one('UACR', 80, 'mg/g')[0].name).toBe('UACR');
  });

  it('единицы приводятся к канону (TT nmol/L → ng/dL)', () => {
    const m = one('TT', 20, 'nmol/L');
    expect(m[0].value).toBeGreaterThan(500);
    expect(m[0].value).toBeLessThan(650);
  });

  it('неизвестный код игнорируется', () => {
    expect(one('UNKNOWN_MARKER_XYZ', 1)).toEqual([]);
  });

  it('MDSS получает правильные маркеры для щитовидки и простаты', () => {
    const markers = buildMdssMarkers([
      { code: 'TSH', value: 10, unit: 'mIU/L' },
      { code: 'TT', value: 1500, unit: 'ng/dL' },
    ]);
    expect(markers.map((m) => m.name)).toEqual(expect.arrayContaining(['TSH', 'Testosterone_Total']));
    expect(MDSS_MARKER_NAMES).toEqual(expect.arrayContaining(['TSH', 'Testosterone_Total', 'HDL']));
    const res = runMDSS({ tWeeks: 12, weeksSinceLab: 1, genetics: [], markers });
    expect(res.organSystemsReport.thyroid?.markersUsed).toContain('TSH');
    expect(res.organSystemsReport.prostate?.markersUsed).toContain('Testosterone_Total');
  });
});
