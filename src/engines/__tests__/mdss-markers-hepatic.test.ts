import { describe, expect, it } from 'vitest';
import { buildMdssMarkers, MDSS_MARKER_NAMES } from '../mdss-markers';
import { runMDSS } from '../mdss-engine';
import { analyzeWithCompliance } from '../compliance-engine';

describe('mdss-markers: печёночные ALP/билирубин из CLINICAL_DB.hepatic', () => {
  it('ALP и BIL → ALP и Bilirubin_Total с каноническими порогами UCUM_MAP', () => {
    const markers = buildMdssMarkers([
      { code: 'ALP', value: 250, unit: 'U/L' },
      { code: 'BIL', value: 60, unit: 'umol/L' },
    ]);
    expect(markers.map((m) => m.name)).toEqual(['ALP', 'Bilirubin_Total']);
    const alp = markers.find((m) => m.name === 'ALP')!;
    const bil = markers.find((m) => m.name === 'Bilirubin_Total')!;
    expect(alp.value).toBe(250);
    expect(alp.ec50).toBe(130); // UCUM_MAP.ALP.uln
    expect(bil.value).toBe(60);
    expect(bil.ec50).toBe(17.1); // UCUM_MAP.BIL.uln
    expect(MDSS_MARKER_NAMES).toEqual(expect.arrayContaining(['ALP', 'Bilirubin_Total']));
  });

  it('длинные имена и алиасы (Bilirubin_Total, BILIRUBIN, CK-18) сводятся к канону', () => {
    expect(buildMdssMarkers([{ name: 'Bilirubin_Total', value: 60, unit: 'umol/L' }])[0].name).toBe('Bilirubin_Total');
    expect(buildMdssMarkers([{ code: 'BILIRUBIN', value: 60, unit: 'umol/L' }])[0].name).toBe('Bilirubin_Total');
    expect(buildMdssMarkers([{ code: 'CK-18', value: 300, unit: 'U/L' }])[0].name).toBe('CK-18');
    expect(buildMdssMarkers([{ code: 'DBIL', value: 8, unit: 'umol/L' }])[0].name).toBe('Bilirubin_Direct');
  });

  it('единица mg/dL пересчитывается для BIL', () => {
    const m = buildMdssMarkers([{ code: 'BIL', value: 1.5, unit: 'mg/dL' }])[0];
    expect(m.name).toBe('Bilirubin_Total');
    expect(m.value).toBeCloseTo(1.5 * 17.104, 1);
  });

  it('MDSS: заполненные ALP/BIL участвуют в hepatic и не числятся отсутствующими', () => {
    const markers = buildMdssMarkers([
      { code: 'ALP', value: 250, unit: 'U/L' },
      { code: 'BIL', value: 60, unit: 'umol/L' },
    ]);
    const res = runMDSS({ tWeeks: 12, weeksSinceLab: 1, genetics: [], markers });
    expect(res.organSystemsReport.hepatic?.markersUsed).toEqual(expect.arrayContaining(['ALP', 'Bilirubin_Total']));
    expect(res.markersNotFound).not.toContain('ALP');
    expect(res.markersNotFound).not.toContain('Bilirubin_Total');
  });

  it('Compliance: ALP/BIL распознаны как hepatic-маркеры', () => {
    const markers = buildMdssMarkers([
      { code: 'ALP', value: 250, unit: 'U/L' },
      { code: 'BIL', value: 60, unit: 'umol/L' },
    ]);
    const report = analyzeWithCompliance({
      cycleStartDate: '2026-08-01',
      latestLabDate: '2026-09-01',
      currentDate: '2026-09-15',
      genetics: [],
      markers,
    });
    expect(report.riskAnalysis.insufficientData).toBe(false);
    expect(report.organDetails.hepatic).toBeDefined();
    expect(report.organDetails.hepatic.riskPercent).toBeGreaterThan(0);
  });
});
