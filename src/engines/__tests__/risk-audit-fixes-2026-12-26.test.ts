/**
 * risk-audit-fixes-2026-12-26.test.ts — регрессии аудита расчётов риска:
 * агрегатор (geom/веса), risk-calculator-v2 (overload/totalRisk/женские нормы),
 * ped-risk-matrix (stan vs masteron/sustanon), risk-verification (нет данных,
 * HbA1c), interpretLabs (последнее по дате), risk-engine-tz (канон/доза),
 * женские границы yellow/red.
 */
import { describe, expect, it } from 'vitest';
import { calculateAggregatedRisks } from '../risk.engine';
import { calculateRiskFromAnalyses } from '../risk-calculator-v2.engine';
import { assessPedRisk } from '../ped-risk-matrix';
import { buildVerificationReport, buildVerificationText } from '../risk-verification.engine';
import { interpretLabs } from '../lab-analysis.engine';
import { calculateTZRisk, type TZRiskInput } from '../risk-engine-tz';
import { assessFemaleAas } from '../female-aas-risk';
import { calculateWeeklyRiskDynamics } from '../weekly-risk-dynamics.engine';
import type { LabPoint, RiskResult } from '../../core/types';
import { normalizeV7Labs } from '../v7-lab-adapter';
import { ALL_RISK_SYSTEMS } from '../../core/constants';

const lab = (code: string, value: number, date = '2026-08-01', unit = ''): LabPoint =>
  ({ id: `${code}-${value}-${date}`, code, name: code, value, unit, date, phase: 'mid' }) as LabPoint;

const baseRisk = (systemBreakdown: Record<string, { raw: number; net: number }>): RiskResult => ({
  overallRaw: 0,
  overallNet: 0,
  systemBreakdown,
  mechanismBreakdown: {},
  mechanismDetail: {},
});

describe('v7-lab-adapter: кириллические единицы бланков/OCR', () => {
  it('нмоль/л, мг/дл, г/дл, мЕд/л, пмоль/л приводятся к канону V7', () => {
    const out = normalizeV7Labs([
      lab('TT', 20, '2026-08-01', 'нмоль/л'),
      lab('CREATININE', 1.2, '2026-08-01', 'мг/дл'),
      lab('HGB', 15, '2026-08-01', 'г/дл'),
      lab('PRL', 318, '2026-08-01', 'мЕд/л'),
      lab('E2', 110, '2026-08-01', 'пмоль/л'),
    ]);
    const by = (code: string) => out.find((l) => l.code === code)!;
    expect(by('Testosterone').value).toBeGreaterThan(19);
    expect(by('Testosterone').value).toBeLessThan(21);
    expect(by('Creatinine').value).toBeGreaterThan(100);
    expect(by('Creatinine').value).toBeLessThan(112);
    expect(by('Hb').value).toBe(150);
    expect(by('Prolactin').value).toBeCloseTo(15, 1);
    expect(by('Estradiol').value).toBeGreaterThan(28);
    expect(by('Estradiol').value).toBeLessThan(32);
  });
});

describe('calculateAggregatedRisks: масштаб geom и веса источников', () => {
  it('18 систем raw 40 / net 20 → overall 40 / 20 (не 100)', () => {
    const systems: Record<string, { raw: number; net: number }> = {};
    for (const sys of ALL_RISK_SYSTEMS) systems[sys] = { raw: 40, net: 20 };
    const res = calculateAggregatedRisks(
      baseRisk(systems),
      { systemContributions: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
    );
    expect(res.overallRaw).toBeCloseTo(40, 6);
    expect(res.overallNet).toBeCloseTo(20, 6);
    expect(res.overallNet).toBeLessThan(100);
  });

  it('присутствующие нормальные анализы (0) занимают долю веса, отсутствующие — нет', () => {
    const res = calculateAggregatedRisks(
      baseRisk({ cardio: { raw: 30, net: 30 } }),
      { systemContributions: { cardio: 0 }, totalRisk: 0 },
      { overallRaw: 20, overallNet: 20, systemBreakdown: { cardio: { raw: 20, net: 20 } } },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
    );
    // (30*0.35 + 0*0.25 + 20*0.20) / (0.35 + 0.25 + 0.20) = 18.125
    expect(res.overallNet).toBeCloseTo(18.125, 3);
  });

  it('только pharma-источник: net не разбавляется отсутствующими источниками', () => {
    const res = calculateAggregatedRisks(
      baseRisk({ cardio: { raw: 40, net: 20 } }),
      { systemContributions: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
      { overallRaw: 0, overallNet: 0, systemBreakdown: {} },
    );
    expect(res.overallRaw).toBeCloseTo(40, 6);
    expect(res.overallNet).toBeCloseTo(20, 6);
    expect(res.systemBreakdown.cardio.raw).toBeCloseTo(40, 6);
    expect(res.systemBreakdown.cardio.net).toBeCloseTo(20, 6);
  });
});

describe('risk-calculator-v2: overload, totalRisk, женские нормы', () => {
  it('overload без вкладов анализов сохраняет базовые overall', () => {
    const base = baseRisk({ cardio: { raw: 20, net: 10 } });
    base.overallRaw = 20;
    base.overallNet = 10;
    const out = calculateRiskFromAnalyses(base, [], 'male');
    expect(out.overallRaw).toBe(20);
    expect(out.overallNet).toBe(10);
    expect(out.systemBreakdown.hematologic.raw).toBe(0);
  });

  it('слабый вклад ALT 50 в новую систему не снижает общий риск ниже базы', () => {
    const base = baseRisk({ cardio: { raw: 20, net: 10 } });
    base.overallRaw = 20;
    base.overallNet = 10;
    const out = calculateRiskFromAnalyses(base, [lab('ALT', 50)], 'male');
    expect(out.systemBreakdown.hepatic.raw).toBeGreaterThan(0);
    expect(out.overallRaw).toBeGreaterThanOrEqual(20);
    expect(out.overallNet).toBeGreaterThanOrEqual(10);
  });

  it('overload с ALT 200: вклад добавляется, база не обнуляется', () => {
    const base = baseRisk({ cardio: { raw: 20, net: 10 } });
    base.overallRaw = 20;
    base.overallNet = 10;
    const out = calculateRiskFromAnalyses(base, [lab('ALT', 200)], 'male');
    expect(out.systemBreakdown.hepatic.raw).toBeGreaterThan(0);
    expect(out.overallRaw).toBeGreaterThan(20);
    expect(out.overallRaw).toBeLessThan(100);
  });

  it('totalRisk считается по 8 мапящимся системам, а не по 18', () => {
    const res = calculateRiskFromAnalyses([lab('ALT', 1000)], 'male');
    expect(res.systemContributions.hepatic).toBe(100);
    expect(res.totalRisk).toBeCloseTo(100 / 8, 4);
  });

  it('женские гормональные границы: PRL 20 не риск у женщины, риск у мужчины', () => {
    const male = calculateRiskFromAnalyses([lab('PRL', 20)], 'male');
    const female = calculateRiskFromAnalyses([lab('PRL', 20)], 'female');
    expect(male.systemContributions.endocrine).toBeGreaterThan(0);
    expect(female.systemContributions.endocrine).toBe(0);
  });

  it('женский TT 100 нг/дл выше женского порога, мужской — норма', () => {
    const male = calculateRiskFromAnalyses([lab('TT', 100)], 'male');
    const female = calculateRiskFromAnalyses([lab('TT', 100)], 'female');
    expect(male.systemContributions.endocrine).toBe(0);
    expect(male.systemContributions.reproductive).toBe(0);
    expect(female.systemContributions.endocrine).toBeGreaterThan(0);
    expect(female.systemContributions.reproductive).toBeGreaterThan(0);
  });

  it('женский HDL 1.0 ниже 1.2 (риск), мужской 1.0 — норма', () => {
    const male = calculateRiskFromAnalyses([lab('HDL', 1.0)], 'male');
    const female = calculateRiskFromAnalyses([lab('HDL', 1.0)], 'female');
    expect(male.systemContributions.cardio).toBe(0);
    expect(female.systemContributions.cardio).toBeGreaterThan(0);
  });
});

describe('ped-risk-matrix: stan не перехватывает masteron/sustanon', () => {
  const ped = (id: string) => [{ id, pClass: 'other' as any, mgPerWeek: 300, form: 'inject' as const }];

  it('masteron — своё правило (не станазолол, hepatic не high)', () => {
    const r = assessPedRisk(ped('masteron_prop'), 'medium');
    expect(r.perSubstance[0].matchedBy).not.toContain("'stan'");
    expect(r.perSubstance[0].matchedBy).toMatch(/masteron|drostanolone|master/);
    expect(r.hepaticRisk).not.toBe('high');
  });

  it('sustanon — правило тестостерона, не станазолол', () => {
    const r = assessPedRisk(ped('sustanon'), 'medium');
    expect(r.perSubstance[0].matchedBy).not.toContain("'stan'");
    expect(r.perSubstance[0].matchedBy).toMatch(/test|sustanon|sust|omnadren/);
  });

  it('женщина: RAD-140 10 мг/сут oral (=70/нед, жёлтая граница) → reproductive moderate', () => {
    const r = assessPedRisk(
      [{ id: 'rad140', pClass: 'other', mgPerWeek: 10, form: 'oral' } as any],
      'medium',
      'female',
    );
    expect(r.reproductiveRisk).toBe('moderate');
  });

  it('женщина: оксандролон 20 мг oral (=140/нед, красная граница) → reproductive/hepatic high', () => {
    const r = assessPedRisk(
      [{ id: 'oxandrolone', pClass: 'other', mgPerWeek: 20, form: 'oral' } as any],
      'medium',
      'female',
    );
    expect(r.reproductiveRisk).toBe('high');
    expect(r.hepaticRisk).toBe('high');
  });

  it('stanozolol по-прежнему станазолол (hepatic high)', () => {
    const r = assessPedRisk([{ id: 'stan', pClass: 'aas_oral_winny', mgPerWeek: 300, form: 'oral' }], 'medium');
    expect(r.perSubstance[0].matchedBy).toContain("'stan'");
    expect(r.hepaticRisk).toBe('high');
  });
});

describe('risk-verification: текст без ложной «нормы» и HbA1c', () => {
  it('пустой набор: нет данных, а не «норма»', () => {
    const txt = buildVerificationText({});
    expect(txt).toContain('нет данных');
    expect(txt).not.toContain('→ норма');
  });

  it('HbA1c (канон склада) найден каталогом HBA1C', () => {
    const rep = buildVerificationReport({ HbA1c: 8 });
    const codes = rep.systems.flatMap((s) => s.mechanisms.flatMap((m) => m.markers)).filter((m) => m.code === 'HBA1C');
    expect(codes.length).toBeGreaterThan(0);
    expect(codes.some((m) => m.present && m.status >= 2)).toBe(true);
  });
});

describe('interpretLabs: последнее значение по дате', () => {
  it('старый критический ALT не перекрывает свежий нормальный', () => {
    const oldLab = lab('ALT', 300, '2025-01-01');
    const newLab = lab('ALT', 20, '2026-12-01');
    const a = interpretLabs([oldLab, newLab], 'male');
    const b = interpretLabs([newLab, oldLab], 'male');
    const altA = a.interpretations.find((i) => i.code === 'ALT');
    const altB = b.interpretations.find((i) => i.code === 'ALT');
    expect(altA?.status).not.toBe('critical_high');
    expect(altB?.status).not.toBe('critical_high');
    expect(altA?.status ?? 'normal').toBe(altB?.status ?? 'normal');
  });
});

describe('risk-engine-tz: канон анализов и недельная доза', () => {
  const tz = (labs: LabPoint[], course: TZRiskInput['course'] = []): TZRiskInput => ({
    course,
    labs,
    genetics: {},
    nutrition: { proteinPerKg: 2, fiberG: 25, omega3G: 1.5, sodiumG: 3, potassiumG: 3, waterL: 2, calories: 2500 },
    training: { hasHIIT: false, weeklyMinutes: 240, volumeTonnes: 8000, lissMinutesPerWeek: 60 },
    weight: 80,
    age: 30,
    sex: 'male',
    supportSubstances: [],
  });

  it('канонический GLU влияет на endocrine (раньше GLUCOSE не находился)', () => {
    const noLabs = calculateTZRisk(tz([]));
    const glu = calculateTZRisk(tz([lab('GLU', 15)]));
    expect(glu.labMultipliers.endocrine[4]).not.toBe(noLabs.labMultipliers.endocrine[4]);
    expect(glu.labMultipliers.endocrine[4]).toBeGreaterThan(noLabs.labMultipliers.endocrine[4]);
  });

  it('низкий eGFR повышает фактор риска почек (low-is-bad)', () => {
    const normal = calculateTZRisk(tz([lab('EGFR', 100, '2026-08-01', 'мл/мин')]));
    const low = calculateTZRisk(tz([lab('EGFR', 50, '2026-08-01', 'мл/мин')]));
    expect(low.labMultipliers.renal[1]).toBeGreaterThan(normal.labMultipliers.renal[1]);
  });

  it('доза 250 мг × 2/нед = 500 мг/нед (week)', () => {
    const a = calculateTZRisk(
      tz(
        [],
        [
          {
            id: '1',
            substanceId: 'test_enan',
            doseValue: 250,
            doseUnit: 'mg',
            frequency: '2x/wk',
            startWeek: 1,
            endWeek: 12,
          },
        ],
      ),
    );
    const b = calculateTZRisk(
      tz(
        [],
        [
          {
            id: '1',
            substanceId: 'test_enan',
            doseValue: 500,
            doseUnit: 'mg/wk',
            frequency: 1,
            startWeek: 1,
            endWeek: 12,
          },
        ],
      ),
    );
    expect(a.drugDoseFactors.test_enan).toBeCloseTo(b.drugDoseFactors.test_enan, 9);
  });
});

describe('weekly-risk-dynamics: нейтральные дефолты факторов', () => {
  it('без nutritionFactor/trainingFactor = явные 1.0, а не занижение 0.8/0.7', () => {
    const course = [
      { id: 'c', substanceId: 'test_enan', doseValue: 500, doseUnit: 'mg/wk', frequency: 1, startWeek: 1, endWeek: 12 },
    ];
    const activeDrugs = { test_enan: { dosePerWeek: 500 } };
    const noDefaults = calculateWeeklyRiskDynamics({ genetics: {}, activeDrugs, supportCoverage: {} }, course as any);
    const explicitOne = calculateWeeklyRiskDynamics(
      { genetics: {}, activeDrugs, supportCoverage: {}, nutritionFactor: 1, trainingFactor: 1 },
      course as any,
    );
    const oldDefaults = calculateWeeklyRiskDynamics(
      { genetics: {}, activeDrugs, supportCoverage: {}, nutritionFactor: 0.8, trainingFactor: 0.7 },
      course as any,
    );
    expect(noDefaults.peakRiskValue).toBeCloseTo(explicitOne.peakRiskValue, 9);
    expect(noDefaults.peakRiskValue).toBeGreaterThan(oldDefaults.peakRiskValue);
  });
});

describe('assessFemaleAas: границы yellow/red из профиля', () => {
  it('RAD-140 70 мг/нед = yellow граница → yellow (раньше ok)', () => {
    // 10 мг/сут oral → 70 мг/нед (жёлтая граница RAD-140)
    const r = assessFemaleAas([{ id: 'rad140', form: 'oral', mgPerWeek: 10 } as any]);
    expect(r.findings[0].level).toBe('yellow');
  });

  it('тестостерон 11 мг/нед (> yellow 10) → yellow', () => {
    const r = assessFemaleAas([{ id: 'test_enan', form: 'inject', mgPerWeek: 11 } as any]);
    expect(r.findings[0].level).toBe('yellow');
  });

  it('мастерон 70 мг/нед (< yellow 75) → ok', () => {
    const r = assessFemaleAas([{ id: 'drostanolone_prop', form: 'inject', mgPerWeek: 70 } as any]);
    expect(r.findings[0].level).toBe('ok');
  });
});
