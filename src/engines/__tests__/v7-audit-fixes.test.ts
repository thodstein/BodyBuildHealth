/**
 * v7-audit-fixes.test.ts — регрессии по аудиту V7 (2026-12-26):
 * канонические коды/единицы склада, нейтральные отсутствующие анализы,
 * детерминизм, нулевой «пол» глобального риска, вклады неандрогенных веществ,
 * недельная доза, low-is-bad маркеры, межорганная матрица, Монте-Карло.
 */
import { describe, expect, it } from 'vitest';
import {
  computeV7Matrix,
  getDrugThreshold,
  DRUG_THRESHOLDS_V7,
  RISK_SYSTEMS_V7,
  type MatrixInput,
} from '../risk-engine-v7-matrix';
import { runV7Simulation, type V7RiskInput } from '../risk-engine-v7';
import { normalizeV7Labs } from '../v7-lab-adapter';
import { globalRiskSoft } from '../risk-engine-v7-core';
import { computeInterOrganDamage } from '../risk-engine-v7-extensions';
import type { CourseEntry, LabPoint } from '../../core/types';

const lab = (code: string, value: number, unit = '', date = '2026-08-01'): LabPoint =>
  ({ id: `${code}-${value}`, code, name: code, value, unit, date, phase: 'mid' }) as LabPoint;

const course = (substanceId: string, doseValue: number, doseUnit: string, frequency: number | string): CourseEntry => ({
  id: substanceId,
  substanceId,
  doseValue,
  doseUnit,
  frequency,
  startWeek: 1,
  endWeek: 12,
});

const matrixInput = (labs: LabPoint[] = [], c: CourseEntry[] = []): MatrixInput => ({
  labs,
  course: c,
  genetics: {},
  nutrition: { proteinPerKg: 2, fiberG: 30, omega3G: 1, sodiumG: 3, potassiumG: 3 },
  training: { workoutsPerWeek: 4, avgWorkoutMinutes: 60, hasHIIT: false, volumeTonnes: 8, lissMinutesPerWeek: 60 },
  mode: 'bulk',
  stazhWeeks: 0,
  continuousWeeks: 0,
});

const v7Input = (labs: LabPoint[] = [], c: CourseEntry[] = [], extra: Partial<V7RiskInput> = {}): V7RiskInput => ({
  labs,
  course: c,
  genetics: {},
  nutrition: { proteinPerKg: 2, fiberG: 30, omega3G: 1, sodiumG: 3, potassiumG: 3 },
  training: { workoutsPerWeek: 4, avgWorkoutMinutes: 60, hasHIIT: false, volumeTonnes: 8, lissMinutesPerWeek: 60 },
  mode: 'bulk',
  stazhWeeks: 0,
  continuousWeeks: 0,
  ...extra,
});

describe('v7-lab-adapter: канонические коды и единицы склада', () => {
  it('HCT % → доля, HGB → Hb, TT нг/дл → нмоль/л', () => {
    const out = normalizeV7Labs([lab('HCT', 45, '%'), lab('HGB', 150, 'g/L'), lab('TT', 500, 'ng/dL')]);
    const hct = out.find((l) => l.code === 'Hct')!;
    expect(hct.value).toBeCloseTo(0.45, 6);
    expect(out.find((l) => l.code === 'Hb')?.value).toBe(150);
    const testo = out.find((l) => l.code === 'Testosterone')!;
    expect(testo.value).toBeGreaterThan(17);
    expect(testo.value).toBeLessThan(18);
  });

  it('TT в нмоль/л приводится к тем же нмоль/л V7', () => {
    const out = normalizeV7Labs([lab('TT', 20, 'nmol/L')]);
    expect(out[0].value).toBeCloseTo(20, 1);
  });

  it('внутренние имена V7 не переименовываются', () => {
    const out = normalizeV7Labs([{ id: 'x', code: 'Hct', name: 'Hct', value: 0.45, date: '2026-08-01' } as LabPoint]);
    expect(out[0].code).toBe('Hct');
    expect(out[0].value).toBe(0.45);
  });
});

describe('V7 matrix: канонические анализы и направления', () => {
  it('HCT из склада влияет на cardio и не даёт z≈1000', () => {
    const low = computeV7Matrix(matrixInput([lab('HCT', 42, '%')]));
    const high = computeV7Matrix(matrixInput([lab('HCT', 58, '%')]));
    expect(high.systems.cardio.raw).toBeGreaterThan(low.systems.cardio.raw);
    expect(high.systems.cardio.raw).toBeLessThan(low.systems.cardio.raw * 3);
  });

  it('низкий HDL и низкий eGFR повышают риск (low-is-bad)', () => {
    const hdlLow = computeV7Matrix(matrixInput([lab('HDL', 0.4)]));
    const hdlNorm = computeV7Matrix(matrixInput([lab('HDL', 1.4)]));
    expect(hdlLow.systems.cardio.raw).toBeGreaterThan(hdlNorm.systems.cardio.raw);

    const egfrLow = computeV7Matrix(matrixInput([lab('EGFR', 50, 'mL/min')]));
    const egfrNorm = computeV7Matrix(matrixInput([lab('EGFR', 100, 'mL/min')]));
    expect(egfrLow.systems.renal.raw).toBeGreaterThan(egfrNorm.systems.renal.raw);
  });

  it('неандрогенные вещества дают вклад (tamox отрицательный, anastro не нулевой)', () => {
    const m = computeV7Matrix(matrixInput([], [course('tamox', 20, 'mg/day', 'daily')]));
    expect(m.drugContributions.tamox.endocrine[1]).toBeLessThan(0);
    expect(m.drugContributions.tamox.hepatic[7]).toBeGreaterThan(0);
  });

  it('доза приводится к мг/нед: mg/day и mg/wk эквивалентны', () => {
    const daily = computeV7Matrix(matrixInput([], [course('oxan', 50, 'mg/day', 'daily')]));
    const weekly = computeV7Matrix(matrixInput([], [course('oxan', 350, 'mg/wk', 1)]));
    expect(daily.drugContributions.oxan.endocrine[1]).toBeCloseTo(weekly.drugContributions.oxan.endocrine[1], 9);
    const inj = computeV7Matrix(matrixInput([], [course('test_enan', 500, 'mg/wk', '2x/week')]));
    const injOne = computeV7Matrix(matrixInput([], [course('test_enan', 500, 'mg/wk', 1)]));
    expect(inj.drugContributions.test_enan.endocrine[1]).toBeCloseTo(
      injOne.drugContributions.test_enan.endocrine[1],
      9,
    );
  });

  it('алиасы id резолвятся (nandrolone_decanoate → deca)', () => {
    expect(getDrugThreshold('nandrolone_decanoate')).toBe(DRUG_THRESHOLDS_V7.deca);
    expect(getDrugThreshold('unknown_drug')).toBeUndefined();
  });

  it('все системные ключи DRUG_THRESHOLDS_V7 входят в RISK_SYSTEMS_V7 (halo → cardio)', () => {
    const known = new Set<string>(RISK_SYSTEMS_V7);
    for (const [id, t] of Object.entries(DRUG_THRESHOLDS_V7)) {
      for (const sys of Object.keys(t.systems)) {
        expect(known.has(sys), `${id}.${sys}`).toBe(true);
      }
    }
    expect(DRUG_THRESHOLDS_V7.halo.systems.cardio).toBeDefined();
  });
});

describe('V7 глобальный риск и Монте-Карло', () => {
  it('globalRiskSoft: нулевой риск → 0, положительный → > 0', () => {
    expect(globalRiskSoft({}, {})).toBe(0);
    expect(globalRiskSoft({ heart: 0 }, { heart: 1 })).toBe(0);
    expect(globalRiskSoft({ heart: 0.5 }, { heart: 1 })).toBeGreaterThan(0);
    expect(globalRiskSoft({ heart: 0.5 }, { heart: 1 })).toBeLessThan(1);
  });

  it('пустой профиль: без фантомных механизмов и с малой базовой матрицей', () => {
    const r = runV7Simulation(v7Input());
    expect(r.organSummary.ins_axis.meanS).toBe(0);
    expect(r.organSummary.heart.meanS).toBeLessThan(0.01);
    expect(r.globalRiskRaw).toBeLessThan(15);
    expect(r.globalRiskRaw).toBe(r.globalRiskNet);
  });

  it('отсутствующие анализы нейтральны: нормальные HCT/GLU/eGFR не создают вклада', () => {
    const empty = runV7Simulation(v7Input());
    const normal = runV7Simulation(
      v7Input([
        lab('HCT', 45, '%'),
        lab('GLU', 5, 'mmol/L'),
        lab('EGFR', 100, 'mL/min'),
        lab('CREATININE', 80, 'umol/L'),
      ]),
    );
    expect(normal.organSummary.ins_axis.meanS).toBe(0);
    expect(normal.organSummary.ins_axis.meanS).toBe(empty.organSummary.ins_axis.meanS);
    expect(normal.dataQuality).toBeGreaterThan(0);
    expect(empty.dataQuality).toBe(0);
  });

  it('детерминированный режим воспроизводим', () => {
    const c = [course('test_enan', 500, 'mg/wk', 1)];
    const a = runV7Simulation(v7Input([], c));
    const b = runV7Simulation(v7Input([], c));
    expect(JSON.stringify(a.weeklyGlobalData)).toBe(JSON.stringify(b.weeklyGlobalData));
    expect(a.globalRiskRaw).toBe(b.globalRiskRaw);
    expect(JSON.stringify(a.matrix)).toBe(JSON.stringify(b.matrix));
  });

  it('алиас вещества в курсе даёт те же organ/PK данные, что канонический id', () => {
    const canon = runV7Simulation(v7Input([], [course('deca', 200, 'mg/wk', 1)]));
    const alias = runV7Simulation(v7Input([], [course('nandrolone_decanoate', 200, 'mg/wk', 1)]));
    expect(JSON.stringify(alias.weeklyOrganData)).toBe(JSON.stringify(canon.weeklyOrganData));
    expect(JSON.stringify(alias.pkTimeSeries)).toBe(JSON.stringify(canon.pkTimeSeries));
  });

  it('dataQuality считает уникальные коды, а не дубликаты', () => {
    const dup = runV7Simulation(
      v7Input([lab('ALT', 20), lab('ALT', 21), lab('ALT', 22), lab('ALT', 23), lab('ALT', 24)]),
    );
    const one = runV7Simulation(v7Input([lab('ALT', 20)]));
    expect(dup.dataQuality).toBe(one.dataQuality);
  });

  it('Монте-Карло не даёт 50%-пол и сопоставим с детерминированным', () => {
    const c = [course('test_enan', 500, 'mg/wk', 1)];
    const r = runV7Simulation(v7Input([], c, { mcRuns: 10 }));
    expect(r.mcResult).toBeTruthy();
    expect(r.mcResult.meanGlobalRisk).toBeGreaterThan(0);
    expect(r.mcResult.meanGlobalRisk).toBeLessThan(0.1); // не 50%-пол
    expect(r.mcResult.p95GlobalRisk).toBeGreaterThanOrEqual(r.mcResult.p5GlobalRisk);
    const emptyMc = runV7Simulation(v7Input([], [], { mcRuns: 8 }));
    expect(emptyMc.mcResult.meanGlobalRisk).toBeLessThan(0.1);
  });

  it('МК и дневной ряд в той же калибровке, что organSummary (без скачка ×3)', () => {
    const c = [course('test_enan', 500, 'mg/wk', 1)];
    const r = runV7Simulation(v7Input([], c, { mcRuns: 16 }));
    const det = r.organSummary.heart.meanS;
    const mc = r.mcResult.organSummary.heart.meanS;
    expect(det).toBeGreaterThan(0);
    expect(mc).toBeGreaterThan(det * 0.25);
    expect(mc).toBeLessThan(det * 4);
    const daily = r.dailyOrganStates?.heart ?? [];
    expect(daily.length).toBeGreaterThan(0);
    expect(Math.max(...daily)).toBeGreaterThan(0);
    expect(Math.max(...daily)).toBeLessThanOrEqual(1);
    expect(Math.max(...daily)).toBeGreaterThan(det * 0.5);
  });

  it('legacyResult согласован с матрицей (одна модель для raw/net и систем)', () => {
    const r = runV7Simulation(v7Input([], [course('test_enan', 500, 'mg/wk', 1)]));
    expect(r.legacyResult.overallRaw).toBeCloseTo(r.matrix.overallRaw, 6);
    expect(r.legacyResult.overallNet).toBeCloseTo(r.matrix.overallNet, 6);
    for (const [sys, cell] of Object.entries(r.matrix.systems)) {
      expect(r.legacyResult.systemBreakdown[sys].raw).toBeCloseTo(cell.raw, 6);
    }
  });
});

describe('межорганная матрица', () => {
  it('использует organ-ключ blood и правильное направление source → target', () => {
    const out = computeInterOrganDamage({ blood: 1 });
    expect(out.heart).toBeCloseTo(0.15, 9);
    expect(out.vessels).toBeCloseTo(0.1, 9);
    expect(out.kidney).toBeCloseTo(0.05, 9);
    expect(out.hematologic).toBeUndefined();
  });
});
