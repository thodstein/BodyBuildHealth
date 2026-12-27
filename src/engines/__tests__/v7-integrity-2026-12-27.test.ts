/**
 * v7-integrity-2026-12-27.test.ts — целостность V7 после медицинского/методологического ревью:
 *  - пропорциональный распад chronic (core + дневной цикл);
 *  - множители режима применяются к именам систем матрицы (cardio/hepatic/renal/blood);
 *  - веса органов V7_ORGAN_WEIGHTS нормированы к 1.00;
 *  - детерминированный organSummary без синтетических p5S/p95S, у МК — реальные квантили;
 *  - шум МК включает органную динамику (noiseCV>0 в runTimeSeriesSimulation).
 */
import { describe, expect, it } from 'vitest';
import { stepOrganChronic, getModeMultiplier, V7_ORGAN_WEIGHTS } from '../risk-engine-v7-core';
import { runV7Simulation, type V7RiskInput } from '../risk-engine-v7';
import { runTimeSeriesSimulation, runMonteCarlo, type PKSimulationResult } from '../risk-engine-v7-simulation';
import type { OrganInput } from '../risk-engine-v7-organs';
import { computeV7Matrix, type MatrixInput } from '../risk-engine-v7-matrix';
import type { CourseEntry } from '../../core/types';

const course = (substanceId: string, doseValue: number, doseUnit: string, frequency: number | string): CourseEntry => ({
  id: substanceId,
  substanceId,
  doseValue,
  doseUnit,
  frequency,
  startWeek: 1,
  endWeek: 12,
});

const baseMatrix = (extra: Partial<MatrixInput> = {}): MatrixInput => ({
  labs: [],
  course: [],
  genetics: {},
  nutrition: { proteinPerKg: 2, fiberG: 30, omega3G: 1, sodiumG: 3, potassiumG: 3 },
  training: { workoutsPerWeek: 4, avgWorkoutMinutes: 60, hasHIIT: false, volumeTonnes: 8, lissMinutesPerWeek: 60 },
  mode: 'bulk',
  stazhWeeks: 0,
  continuousWeeks: 0,
  ...extra,
});

const baseV7 = (c: CourseEntry[] = [], extra: Partial<V7RiskInput> = {}): V7RiskInput => ({
  ...baseMatrix(),
  course: c,
  ...extra,
});

const blankOrganInput = (): OrganInput => ({
  BPz: 0,
  Hctz: 0,
  Viscz: 0,
  LVHz: 0,
  NaH2O: 0,
  Athero: 0,
  IRz: 0,
  TGz: 0,
  HDLz: 0,
  Proteinz: 0,
  GHIGFcore: 0,
  C_AAS_oral: 0,
  Alcohol_core: 0,
  ALTz: 0,
  ASTz: 0,
  GGTz: 0,
  ALPz: 0,
  Bilirubinz: 0,
  eGFRz: 0,
  Creatininez: 0,
  Proteinuria_z: 0,
  AR_eff: 0,
  ER_eff: 0,
  IGF1R_eff: 0,
  GHSR_eff: 0,
  IR_eff: 0,
  mTOR: 0,
  C_GH: 0,
  STAT: 0,
  Inflamm_core: 0,
  Oxid_core: 0,
  Stim_core: 0,
  Dep_core: 0,
  Psycho_core: 0,
  Smoke_core: 0,
  Coag_core: 0,
  Hypo_core: 0,
  tOverT: 0,
  Stazh_life: 0,
  Stazh_cont: 0,
  Sleepz: 0,
  Stressz: 0,
  Activityz: 0,
  Alcoholz: 0,
  DA_z: 0,
  Glu_z: 0,
  GABA_z: 0,
  Serotonin_z: 0,
  S100b_z: 0,
  PRL_z: 0,
  LH_z: 0,
  FSH_z: 0,
  Waist_z: 0,
  HOMAIR_z: 0,
  TSH_z: 0,
  Cortisol_z: 0,
  eGFRz_abs: 0,
  Creatz_abs: 0,
  labValues: {},
  labRefs: {},
  mode: 'bulk',
  concentrations: {},
  Neurotox_chem: 0,
  Lipid_met: 0,
});

describe('V7 integrity: chronic recovery — пропорциональный распад', () => {
  it('stepOrganChronic: s=0.5 без повреждения убывает (rBase·s)', () => {
    const next = stepOrganChronic(0.5, 0, 0.1, 0, 0);
    expect(next).toBeLessThan(0.5);
    expect(next).toBeCloseTo(0.45, 9);
  });

  it('stepOrganChronic: s=1 без повреждения распадается; значения конечны и в [0,1]', () => {
    const fromOne = stepOrganChronic(1, 0, 0.1, 0, 0);
    expect(fromOne).toBeLessThan(1);
    expect(fromOne).toBeCloseTo(0.9, 9);

    const cases: Array<[number, number, number, number, number]> = [
      [0.5, 0, 5, 0, 0],
      [0.5, 1, 0.1, 0, 0],
      [0.5, 0, 0.1, 0.05, 1000],
      [0.5, 0, 0.1, 0.05, -1000],
      [1, 1, 0, 0, 0],
    ];
    for (const [s, dmg, r, sigma, z] of cases) {
      const v = stepOrganChronic(s, dmg, r, sigma, z);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('дневной цикл: после прекращения повреждения chronic затухает, а не обнуляется/не растёт', () => {
    const days = 30;
    const concentrations = Array.from({ length: days }, (_, t) => (t < 20 ? 500 : 0));
    const pkResults = {
      test_enan: { concentrations } as unknown as PKSimulationResult,
    };
    const ts = runTimeSeriesSimulation(blankOrganInput(), pkResults, days, 1, 0);
    const chronic = ts.organStates.heart.map((s) => s.chronic);
    expect(chronic[19]).toBeGreaterThan(0);
    expect(chronic[20]).toBeGreaterThan(0);
    expect(chronic[20]).toBeLessThan(chronic[19]);
    expect(chronic[days - 1]).toBeLessThan(chronic[20]);
    expect(chronic[days - 1]).toBeGreaterThanOrEqual(0);

    for (const state of ts.organStates.heart) {
      for (const v of [state.acute, state.chronic, state.fibrosis, state.composite]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('V7 integrity: множители режима для имён систем матрицы', () => {
  it('алиасы cardio/hepatic/renal/blood → heart/liver/kidney/hematologic', () => {
    expect(getModeMultiplier('blast', 'cardio', 1)).toBe(getModeMultiplier('blast', 'heart', 1));
    expect(getModeMultiplier('blast', 'cardio', 1)).toBeGreaterThan(1);
    expect(getModeMultiplier('blast', 'hepatic', 1)).toBe(getModeMultiplier('blast', 'liver', 1));
    expect(getModeMultiplier('blast', 'renal', 2)).toBe(getModeMultiplier('blast', 'kidney', 2));
    expect(getModeMultiplier('blast', 'blood', 1)).toBe(getModeMultiplier('blast', 'hematologic', 1));
    // Органные ключи не сломаны.
    expect(getModeMultiplier('blast', 'heart', 1)).toBe(1.3);
  });

  it('неизвестная система/механизм → 1.0', () => {
    expect(getModeMultiplier('blast', 'unknown', 1)).toBe(1);
    expect(getModeMultiplier('blast', 'cardio', 99)).toBe(1);
    expect(getModeMultiplier('bulk', 'musculoskeletal', 1)).toBe(1);
  });

  it('computeV7Matrix применяет modeFactor для cardio и blood', () => {
    const bulk = computeV7Matrix(baseMatrix({ mode: 'bulk' }));
    const blast = computeV7Matrix(baseMatrix({ mode: 'blast' }));
    expect(bulk.systems.cardio.mechanisms[1].modeFactor).toBe(1.1);
    expect(blast.systems.cardio.mechanisms[1].modeFactor).toBe(1.3);
    expect(blast.systems.cardio.mechanisms[1].P_raw).toBeGreaterThan(bulk.systems.cardio.mechanisms[1].P_raw);
    expect(blast.systems.blood.mechanisms[1].modeFactor).toBe(getModeMultiplier('blast', 'hematologic', 1));
  });
});

describe('V7 integrity: веса органов', () => {
  it('V7_ORGAN_WEIGHTS суммируются в 1.00', () => {
    const sum = Object.values(V7_ORGAN_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(Object.keys(V7_ORGAN_WEIGHTS)).toHaveLength(12);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
    for (const w of Object.values(V7_ORGAN_WEIGHTS)) expect(w).toBeGreaterThan(0);
  });
});

describe('V7 integrity: organSummary без синтетических p5/p95', () => {
  it('детерминированный organSummary без p5S/p95S; у МК — реальные квантили', () => {
    const r = runV7Simulation(baseV7([course('test_enan', 500, 'mg/wk', 1)], { mcRuns: 16 }));

    for (const [key, summary] of Object.entries(r.organSummary)) {
      expect(key.length).toBeGreaterThan(0);
      expect('p5S' in summary, key).toBe(false);
      expect('p95S' in summary, key).toBe(false);
      expect((summary as unknown as Record<string, unknown>).p5S, key).toBeUndefined();
      expect((summary as unknown as Record<string, unknown>).p95S, key).toBeUndefined();
    }

    expect(r.mcResult).toBeTruthy();
    const mcHeart = r.mcResult.organSummary.heart;
    expect(typeof mcHeart.p5S).toBe('number');
    expect(typeof mcHeart.p95S).toBe('number');
    expect(Number.isFinite(mcHeart.p5S)).toBe(true);
    expect(Number.isFinite(mcHeart.p95S)).toBe(true);
    expect(mcHeart.p5S).toBeGreaterThanOrEqual(0);
    expect(mcHeart.p95S).toBeLessThanOrEqual(1);
    expect(mcHeart.p5S).toBeLessThanOrEqual(mcHeart.p95S);
    if (mcHeart.meanS > 0) {
      const sameAsSynthetic = mcHeart.p5S === mcHeart.meanS * 0.85 && mcHeart.p95S === mcHeart.meanS * 1.15;
      expect(sameAsSynthetic).toBe(false);
    }
  });
});

describe('V7 integrity: шум органной динамики', () => {
  it('runTimeSeriesSimulation(noiseCV>0) отличается от noiseCV=0 и остаётся конечным в [0,1]', () => {
    const input = blankOrganInput();
    const deterministic = runTimeSeriesSimulation(input, {}, 24, 1, 0);
    const noisy = runTimeSeriesSimulation(input, {}, 24, 1, 0.25);

    for (const states of Object.values(deterministic.organStates)) {
      for (const st of states) {
        expect(st.acute).toBe(0);
        expect(st.chronic).toBe(0);
        expect(st.composite).toBe(0);
      }
    }

    let differs = false;
    for (const [key, states] of Object.entries(noisy.organStates)) {
      const detStates = deterministic.organStates[key] ?? [];
      states.forEach((st, i) => {
        for (const v of [st.acute, st.chronic, st.fibrosis, st.composite, st.cumRisk, st.hazard, st.pEvent]) {
          expect(Number.isFinite(v)).toBe(true);
        }
        for (const v of [st.acute, st.chronic, st.fibrosis, st.composite]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        const det = detStates[i];
        if (det && (st.acute !== det.acute || st.chronic !== det.chronic)) differs = true;
      });
    }
    expect(differs).toBe(true);
  });

  it('runMonteCarlo: noiseCV=0 отключает шум (сценарии идентичны), noiseCV>0 — различаются', () => {
    const organInput: OrganInput = { ...blankOrganInput(), AR_eff: 0.8 };
    const base = { organInput, matrixInput: baseMatrix(), days: 14 };
    const zero = runMonteCarlo({ ...base, mcConfig: { nScenarios: 4, nDays: 14, dt: 1, noiseCV: 0 } });
    const zeroComposites = zero.map((s) => s.organStates.heart.composite.toFixed(12));
    expect(new Set(zeroComposites).size).toBe(1);

    const noisy = runMonteCarlo({ ...base, mcConfig: { nScenarios: 4, nDays: 14, dt: 1, noiseCV: 0.15 } });
    const noisyComposites = noisy.map((s) => s.organStates.heart.composite.toFixed(12));
    expect(new Set(noisyComposites).size).toBeGreaterThan(1);
  });

  it('runMonteCarlo: сценарии конечны, метрики в [0,1], органные состояния различаются', () => {
    const organInput: OrganInput = { ...blankOrganInput(), AR_eff: 0.8 };
    const scenarios = runMonteCarlo({
      organInput,
      matrixInput: baseMatrix(),
      days: 21,
      mcConfig: { nScenarios: 8, nDays: 21, dt: 1, noiseCV: 0.15 },
    });
    expect(scenarios).toHaveLength(8);
    const composites: string[] = [];
    for (const s of scenarios) {
      expect(Number.isFinite(s.globalRisk)).toBe(true);
      expect(s.globalRisk).toBeGreaterThanOrEqual(0);
      expect(s.globalRisk).toBeLessThanOrEqual(1);
      expect(Number.isFinite(s.pGlobal)).toBe(true);
      expect(s.pGlobal).toBeGreaterThanOrEqual(0);
      expect(s.pGlobal).toBeLessThanOrEqual(1);
      const heart = s.organStates.heart;
      for (const v of [heart.composite, heart.acute, heart.chronic, heart.fibrosis]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      composites.push(heart.composite.toFixed(12));
    }
    expect(new Set(composites).size).toBeGreaterThan(1);
  });
});
