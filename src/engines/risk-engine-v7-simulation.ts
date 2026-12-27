// ============================================================
// Health Engine v7.0 — PK Simulation, Receptors, Monte Carlo, Time-Series
// Full daily loop: PK → Receptors → Signaling → Organs → Risk
// ============================================================

import {
  stepPK, stepAUC, hillActivation, stepSensitivity, effectiveActivation,
  stepSignaling, computeMTOR, computeSTAT, zScore, hillTox, hillEffect,
  stepOrganAcute, stepOrganChronic, stepFibrosis, compositeOrganState,
  hillHazard, pEventFromHazard, cumulativePEvent, sampleNormal, sampleParam,
  adaptiveRecovery, stazhFactors, globalRiskSoft, globalPEventHard,
  dataQualityFactor, getModeMultiplier, V7_ORGAN_WEIGHTS, V7_ORGAN_CALIBRATION,
  type PKParams, type ReceptorParams, type SignalingParams, type HillToxParams,
  type OrganParams, type OrganState, type MechanismDamage, type ProtocolMode,
  type MCRunConfig, DEFAULT_MC_CONFIG, sensitivityAnalysis,
} from './risk-engine-v7-core';
import {
  computeAllOrgans, type OrganInput, type AllOrgansResult, ORGAN_PARAMS,
} from './risk-engine-v7-organs';
import {
  computeV7Matrix, type MatrixInput, type MatrixResult, LAB_REFERENCES,
} from './risk-engine-v7-matrix';
import { stazhChronicMultiplier } from './risk-engine-v7-extensions';
import { PHARMA_DB } from '../core/pharma-database';
import { resolvePedAlias } from '../data/ped-alias-map';

// ============================================================
// Default Receptor Parameters
// ============================================================

export const RECEPTOR_DEFAULTS: Record<string, ReceptorParams> = {
  AR:      { Emax: 1.0, EC50: 15, n: 2.5, kDown: 0.02, kUp: 0.01 },
  ER:      { Emax: 1.0, EC50: 25, n: 2.0, kDown: 0.015, kUp: 0.008 },
  IR:      { Emax: 1.0, EC50: 10, n: 2.0, kDown: 0.01, kUp: 0.012 },
  IGF1R:  { Emax: 1.0, EC50: 20, n: 2.0, kDown: 0.012, kUp: 0.01 },
  GHSR:   { Emax: 1.0, EC50: 30, n: 1.8, kDown: 0.008, kUp: 0.015 },
  PR:      { Emax: 1.0, EC50: 18, n: 2.0, kDown: 0.01, kUp: 0.01 },
  GR:      { Emax: 1.0, EC50: 50, n: 1.8, kDown: 0.025, kUp: 0.005 },
};

export const SIGNALING_DEFAULTS: Record<string, SignalingParams> = {
  AKT:  { kOn: 0.15, kOff: 0.08 },
  MAPK: { kOn: 0.12, kOff: 0.06 },
  mTOR: { kOn: 0.10, kOff: 0.05 },
  STAT: { kOn: 0.08, kOff: 0.04 },
};

// ============================================================
// PK Simulation for a single substance
// ============================================================

export interface PKSimulationResult {
  concentrations: number[];
  auc: number[];
  finalConcentration: number;
  totalAUC: number;
  cMax: number;
  tMax: number;
}

export function simulatePK(
  pk: PKParams,
  dailyDoseMg: number,
  days: number,
  noiseCV: number = 0.1,
  seed?: () => number
): PKSimulationResult {
  const concentrations: number[] = [];
  const auc: number[] = [];
  let C_prev = 0;
  let aucPrev = 0;
  let cMax = 0;
  let tMax = 0;
  const rng = seed ?? Math.random;
  const randN = (): number => {
    // Box-Muller на переданном RNG (seed) — детерминированный режим воспроизводим.
    const u1 = Math.max(1e-10, rng());
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  for (let t = 0; t < days; t++) {
    // sampleParam(0, cv) раньше всегда давал 0 (0 * (1 + …)), т.е. шум PK был мёртв.
    C_prev = stepPK(C_prev, dailyDoseMg, pk, 0);
    if (noiseCV > 0 && C_prev > 0) {
      C_prev = Math.max(0, C_prev * (1 + noiseCV * 0.5 * randN()));
    }
    aucPrev = stepAUC(aucPrev, C_prev);
    concentrations.push(C_prev);
    auc.push(aucPrev);
    if (C_prev > cMax) { cMax = C_prev; tMax = t; }
  }

  return {
    concentrations, auc,
    finalConcentration: concentrations[concentrations.length - 1] ?? 0,
    totalAUC: auc[auc.length - 1] ?? 0, cMax, tMax,
  };
}

// ============================================================
// Receptor + Signaling Simulation
// ============================================================

export interface ReceptorSimulationResult {
  AR_eff: number[];  ER_eff: number[];  IR_eff: number[];
  IGF1R_eff: number[];  GHSR_eff: number[];
  AKT: number[];  MAPK: number[];  mTOR: number[];  STAT: number[];
}

export interface ReceptorExposures {
  AR: number[]; ER: number[]; IR: number[]; IGF1R: number[]; GHSR: number[];
}

export function simulateReceptorsAndSignaling(
  concentrations: number[],
  receptorParams: Record<string, ReceptorParams> = RECEPTOR_DEFAULTS,
  signalingParams: Record<string, SignalingParams> = SIGNALING_DEFAULTS
): ReceptorSimulationResult {
  // Совместимый вход «одна суммарная концентрация»: прежние фиксированные множители.
  // В runTimeSeriesSimulation используется PD-взвешивание по веществам
  // (simulateReceptorsFromExposures), чтобы нулевая аффинность не активировала рецептор.
  return simulateReceptorsFromExposures({
    AR: concentrations,
    ER: concentrations.map((c) => c * 0.3),
    IR: concentrations.map((c) => c * 0.05),
    IGF1R: concentrations.map((c) => c * 0.1),
    GHSR: concentrations.map((c) => c * 0.02),
  }, receptorParams, signalingParams);
}

export function simulateReceptorsFromExposures(
  exposures: ReceptorExposures,
  receptorParams: Record<string, ReceptorParams> = RECEPTOR_DEFAULTS,
  signalingParams: Record<string, SignalingParams> = SIGNALING_DEFAULTS
): ReceptorSimulationResult {
  const T = Math.max(
    exposures.AR.length, exposures.ER.length, exposures.IR.length,
    exposures.IGF1R.length, exposures.GHSR.length
  );
  const AR_eff: number[] = [], ER_eff: number[] = [], IR_eff: number[] = [];
  const IGF1R_eff: number[] = [], GHSR_eff: number[] = [];
  const AKT: number[] = [], MAPK: number[] = [], mTOR: number[] = [], STAT: number[] = [];

  let AR_sens = 1, ER_sens = 1, IR_sens = 1, IGF1R_sens = 1, GHSR_sens = 1;
  let aktVal = 0, mapkVal = 0, mtorVal = 0, statVal = 0;

  for (let t = 0; t < T; t++) {
    const AR_act = hillActivation(exposures.AR[t] ?? 0, receptorParams.AR);
    const ER_act = hillActivation(exposures.ER[t] ?? 0, receptorParams.ER);
    const IR_act = hillActivation(exposures.IR[t] ?? 0, receptorParams.IR);
    const IGF1R_act = hillActivation(exposures.IGF1R[t] ?? 0, receptorParams.IGF1R);
    const GHSR_act = hillActivation(exposures.GHSR[t] ?? 0, receptorParams.GHSR);

    AR_sens = stepSensitivity(AR_sens, AR_act, receptorParams.AR);
    ER_sens = stepSensitivity(ER_sens, ER_act, receptorParams.ER);
    IR_sens = stepSensitivity(IR_sens, IR_act, receptorParams.IR);
    IGF1R_sens = stepSensitivity(IGF1R_sens, IGF1R_act, receptorParams.IGF1R);
    GHSR_sens = stepSensitivity(GHSR_sens, GHSR_act, receptorParams.GHSR);

    const arEff = effectiveActivation(AR_act, AR_sens);
    const erEff = effectiveActivation(ER_act, ER_sens);
    const irEff = effectiveActivation(IR_act, IR_sens);
    const igf1rEff = effectiveActivation(IGF1R_act, IGF1R_sens);
    const ghsrEff = effectiveActivation(GHSR_act, GHSR_sens);

    aktVal = stepSignaling(aktVal, irEff, signalingParams.AKT);
    mapkVal = stepSignaling(mapkVal, arEff + erEff + igf1rEff, signalingParams.MAPK);
    mtorVal = computeMTOR(arEff, igf1rEff, ghsrEff, 0.4, 0.4, 0.2);
    statVal = computeSTAT(ghsrEff, 0.5);

    AR_eff.push(arEff); ER_eff.push(erEff); IR_eff.push(irEff);
    IGF1R_eff.push(igf1rEff); GHSR_eff.push(ghsrEff);
    AKT.push(aktVal); MAPK.push(mapkVal); mTOR.push(mtorVal); STAT.push(statVal);
  }

  return { AR_eff, ER_eff, IR_eff, IGF1R_eff, GHSR_eff, AKT, MAPK, mTOR, STAT };
}

interface ReceptorAffinity { AR: number; ER: number; IR: number; IGF1R: number; GHSR: number; }

/**
 * Аффинности рецепторов одного вещества из канонической PHARMA_DB/pd:
 * AR/ER — напрямую pd; IR — тот же pd.hct_impact*0.05, что в buildOrganInput;
 * IGF1R — прямой агонист класса igf1 либо положительная часть pd.lipid_impact*0.1;
 * GHSR — только GH-ось (gh/peptide_ghrh/peptide_ghrp), не любое вещество.
 */
function receptorAffinitiesFor(subId: string): ReceptorAffinity {
  const sub = PHARMA_DB[resolvePedAlias(subId)] ?? PHARMA_DB[subId];
  if (!sub) return { AR: 0, ER: 0, IR: 0, IGF1R: 0, GHSR: 0 };
  const pd = (sub.pd ?? {}) as unknown as Record<string, number>;
  const isGhAxis = sub.class === 'gh' || sub.class === 'peptide_ghrh' || sub.class === 'peptide_ghrp';
  return {
    AR: Math.max(0, pd.AR_affinity ?? 0),
    ER: Math.max(0, pd.aromatization ?? 0),
    IR: Math.max(0, (pd.hct_impact ?? 0) * 0.05),
    IGF1R: sub.class === 'igf1' ? 1 : Math.max(0, (pd.lipid_impact ?? 0) * 0.1),
    GHSR: isGhAxis ? 1 : 0,
  };
}

function buildReceptorExposures(
  pkResults: Record<string, PKSimulationResult>,
  days: number
): ReceptorExposures {
  const exposures: ReceptorExposures = { AR: [], ER: [], IR: [], IGF1R: [], GHSR: [] };
  const drugs = Object.entries(pkResults).map(([subId, result]) => ({
    result,
    aff: receptorAffinitiesFor(subId),
  }));
  for (let t = 0; t < days; t++) {
    let ar = 0, er = 0, ir = 0, igf = 0, ghsr = 0;
    for (const { result, aff } of drugs) {
      const c = result.concentrations[t] ?? 0;
      if (c <= 0) continue;
      ar += c * aff.AR;
      er += c * aff.ER;
      ir += c * aff.IR;
      igf += c * aff.IGF1R;
      ghsr += c * aff.GHSR;
    }
    exposures.AR.push(ar);
    exposures.ER.push(er);
    exposures.IR.push(ir);
    exposures.IGF1R.push(igf);
    exposures.GHSR.push(ghsr);
  }
  return exposures;
}

// ============================================================
// Full Time-Series Simulation: PK → Receptors → Organs → Risk
// ============================================================

export interface TimeSeriesResult {
  days: number;
  organStates: Record<string, OrganState[]>;  // organ -> daily states
  globalRiskDaily: number[];
  cumulativeRisk: Record<string, number>;  // organ -> final cumulative risk
  pEventFinal: Record<string, number>;     // organ -> final P(event)
  receptorTimeSeries: ReceptorSimulationResult | null;
  pkTimeSeries: Record<string, number[]>;
}

export function runTimeSeriesSimulation(
  organInput: OrganInput,
  pkResults: Record<string, PKSimulationResult>,
  days: number,
  dt: number = 1,
  noiseCV: number = 0.05
): TimeSeriesResult {
  const organKeys = Object.keys(ORGAN_PARAMS);
  const organStates: Record<string, OrganState[]> = {};
  for (const key of organKeys) organStates[key] = [];

  const globalRiskDaily: number[] = [];
  const cumulativeRisk: Record<string, number> = {};
  const pEventFinal: Record<string, number> = {};

  // Initial organ states
  let prevStates: Record<string, OrganState> = {};
  for (const key of organKeys) {
    prevStates[key] = { acute: 0, chronic: 0, fibrosis: 0, composite: 0, cumRisk: 0, hazard: 0, pEvent: 0 };
  }

  // PK time series
  const pkTimeSeries: Record<string, number[]> = {};
  for (const [subId, result] of Object.entries(pkResults)) {
    pkTimeSeries[subId] = result.concentrations;
  }

  // Receptor simulation: per-drug PK × PD-аффинности (PHARMA_DB), а не сумма
  // концентраций с фиксированными множителями — иначе анастрозол/HGH/оксандролон
  // действовали одинаково, а GHSR активировался не-GH веществами.
  let receptorTS: ReceptorSimulationResult | null = null;
  if (Object.keys(pkResults).length > 0) {
    // Только при реальных PK-данных: иначе массив нулей делал receptorTS
    // не-null и затирал organInput.AR_eff/ER_eff/… (фолбэк без PK не работал).
    const exposures = buildReceptorExposures(pkResults, days);
    receptorTS = simulateReceptorsFromExposures(exposures);
  }

  // Organ weights for global risk (единая таблица V7_ORGAN_WEIGHTS)
  const organWeights = V7_ORGAN_WEIGHTS;

  // Stazh multiplier
  const stazhMult = stazhChronicMultiplier(
    organInput.Stazh_life, organInput.Stazh_cont, organInput.Inflamm_core
  );

  // Daily loop
  for (let t = 0; t < days; t++) {
    // Update receptor activations for this day
    const arEff = receptorTS?.AR_eff[t] ?? organInput.AR_eff;
    const erEff = receptorTS?.ER_eff[t] ?? organInput.ER_eff;
    const irEff = receptorTS?.IR_eff[t] ?? organInput.IR_eff;
    const igf1rEff = receptorTS?.IGF1R_eff[t] ?? organInput.IGF1R_eff;
    const ghsrEff = receptorTS?.GHSR_eff[t] ?? organInput.GHSR_eff;
    const mTOR = receptorTS?.mTOR[t] ?? organInput.mTOR;
    const gh = organInput.C_GH;
    const stat = Math.max(receptorTS?.STAT[t] ?? 0, organInput.STAT);

    // Update drug concentrations
    const concsToday: Record<string, number> = {};
    for (const [subId, result] of Object.entries(pkResults)) {
      concsToday[subId] = result.concentrations[t] ?? 0;
    }

    // Build daily input
    const dailyInput: OrganInput = {
      ...organInput,
      AR_eff: arEff,
      ER_eff: erEff,
      IR_eff: irEff,
      IGF1R_eff: igf1rEff,
      GHSR_eff: ghsrEff,
      mTOR: mTOR,
      C_GH: gh,
      STAT: stat,
      concentrations: concsToday,
    };

    // Compute organ damage
    const organs = computeAllOrgans(dailyInput);

    // Step organ states forward with damage/recovery dynamics
    for (const key of organKeys) {
      const organResult = organs[key as keyof AllOrgansResult];
      if (!organResult) continue;

      const params = ORGAN_PARAMS[key as keyof typeof ORGAN_PARAMS];
      if (!params) continue;

      const prev = prevStates[key] ?? { acute: 0, chronic: 0, fibrosis: 0, composite: 0, cumRisk: 0, hazard: 0, pEvent: 0 };
      const dmg = {
        total: organResult.totalDamage,
        acute: organResult.acuteDamage,
        chronic: organResult.chronicDamage,
        fibrosis: organResult.fibrosisDamage,
      };

      // Step organ state with damage/recovery
      const newState = {
        // noiseCV — коэффициент вариации шума: амплитуда sigma·noiseCV (0 — без шума).
        acute: Math.max(0, Math.min(1,
          prev.acute + (dmg.acute - params.rBase * prev.acute) * dt +
          (noiseCV > 0 ? sampleNormal() * params.sigma * noiseCV * Math.sqrt(dt) : 0)
        )),
        // Хроническое восстановление пропорционально состоянию (rBase·S), а не (1−S).
        chronic: Math.max(0, Math.min(1,
          prev.chronic + (dmg.chronic - params.rBase * prev.chronic) * dt +
          (noiseCV > 0 ? sampleNormal() * params.sigma * noiseCV * 0.5 * Math.sqrt(dt) : 0)
        )),
        fibrosis: Math.max(0, prev.fibrosis + 0.05 * dmg.chronic * dt),
        composite: 0, cumRisk: 0, hazard: 0, pEvent: 0,
      };

      newState.composite = params.wAcute * newState.acute +
        params.wChronic * newState.chronic + params.wFibrosis * newState.fibrosis;
      newState.composite = Math.max(0, Math.min(1, newState.composite));

      newState.hazard = hillHazard(newState.composite, params.hMax, params.EC50h, params.nH);
      newState.pEvent = pEventFromHazard(newState.hazard * stazhMult, dt);
      newState.cumRisk = prev.cumRisk + newState.hazard * dt;

      prevStates[key] = newState;
      organStates[key].push({ ...newState });
    }

    // Global risk for this day
    const cumRisks: Record<string, number> = {};
    const pEvents: Record<string, number> = {};
    for (const key of organKeys) {
      cumRisks[key] = prevStates[key]?.cumRisk ?? 0;
      pEvents[key] = prevStates[key]?.pEvent ?? 0;
    }
    globalRiskDaily.push(globalRiskSoft(cumRisks, organWeights));
  }

  // Final cumulative risk and P(event)
  for (const key of organKeys) {
    cumulativeRisk[key] = prevStates[key]?.cumRisk ?? 0;
    pEventFinal[key] = prevStates[key]?.pEvent ?? 0;
  }

  return { days, organStates, globalRiskDaily, cumulativeRisk, pEventFinal, receptorTimeSeries: receptorTS, pkTimeSeries };
}

// ============================================================
// Monte Carlo Simulation
// ============================================================

export interface MCScenarioInput {
  organInput: OrganInput;
  matrixInput: MatrixInput;
  pkParams?: Record<string, PKParams>;
  dailyDoses?: Record<string, number>;
  days: number;
  mcConfig: MCRunConfig;
}

export interface MCScenarioResult {
  scenarioId: number;
  organStates: Record<string, OrganState>;
  globalRisk: number;
  pGlobal: number;
  concentrations: Record<string, number[]>;
  receptorActivation: Record<string, number[]>;
}

export function runMonteCarlo(input: MCScenarioInput): MCScenarioResult[] {
  const { organInput, pkParams, dailyDoses, days, mcConfig } = input;
  const scenarios: MCScenarioResult[] = [];
  const N = mcConfig.nScenarios;

  for (let s = 0; s < N; s++) {
    const perturbedInput: OrganInput = { ...organInput };
    const noiseScale = mcConfig.noiseCV ?? 0.15;

    perturbedInput.BPz = organInput.BPz + sampleNormal() * noiseScale;
    perturbedInput.Hctz = organInput.Hctz + sampleNormal() * noiseScale;
    perturbedInput.Inflamm_core = Math.max(0, organInput.Inflamm_core + sampleNormal() * noiseScale * 0.5);
    perturbedInput.Oxid_core = Math.max(0, organInput.Oxid_core + sampleNormal() * noiseScale * 0.5);
    perturbedInput.IRz = organInput.IRz + sampleNormal() * noiseScale;
    perturbedInput.AR_eff = Math.max(0, organInput.AR_eff + sampleNormal() * noiseScale);

    // Сценарий идёт через тот же time-series пайплайн, что и детерминированный
    // расчёт (раньше MC брал composite одного дня, другую калибровку и веса,
    // поэтому meanGlobalRisk был несопоставим с globalRiskRaw).
    const concentrations: Record<string, number[]> = {};
    const pkResults: Record<string, PKSimulationResult> = {};
    if (pkParams && dailyDoses) {
      for (const [subId, params] of Object.entries(pkParams)) {
        const dose = dailyDoses[subId] ?? 0;
        const pkResult = simulatePK(params, dose, days, noiseScale * 0.5);
        pkResults[subId] = pkResult;
        concentrations[subId] = pkResult.concentrations;
      }
    }
    // noiseCV>0 включает шум органной динамики (амплитуда sigma·noiseScale) в каждом сценарии:
    // неопределённость МК охватывает и органные траектории, не только входные z и PK.
    const ts = runTimeSeriesSimulation(perturbedInput, pkResults, days, 1, noiseScale);
    const stazhMult = stazhChronicMultiplier(organInput.Stazh_life, organInput.Stazh_cont, organInput.Inflamm_core);
    const organKeys = Object.keys(ts.organStates);
    const organCumRisks: Record<string, number> = {};
    const organPEvents: Record<string, number> = {};
    for (const key of organKeys) {
      organCumRisks[key] = (ts.cumulativeRisk[key] ?? 0) * V7_ORGAN_CALIBRATION;
      organPEvents[key] = Math.min(1, (ts.pEventFinal[key] ?? 0) * V7_ORGAN_CALIBRATION);
    }
    const globalRisk = globalRiskSoft(organCumRisks, V7_ORGAN_WEIGHTS);
    const pGlobal = globalPEventHard(organPEvents);

    const scenarioOrgans: Record<string, OrganState> = {};
    for (const key of organKeys) {
      const st = ts.organStates[key]?.[days - 1]
        ?? { acute: 0, chronic: 0, fibrosis: 0, composite: 0, cumRisk: 0, hazard: 0, pEvent: 0 };
      // Та же калибровка, что у детерминированного organSummary/weeklyOrganData,
      // иначе переключатель МК менял карточки органов в ~3 раза.
      scenarioOrgans[key] = {
        ...st,
        composite: Math.min(1, Math.max(0, st.composite * stazhMult * V7_ORGAN_CALIBRATION)),
        acute: Math.min(1, Math.max(0, st.acute * V7_ORGAN_CALIBRATION)),
        chronic: Math.min(1, Math.max(0, st.chronic * stazhMult * V7_ORGAN_CALIBRATION)),
        fibrosis: Math.min(1, Math.max(0, st.fibrosis * V7_ORGAN_CALIBRATION)),
      };
    }
    scenarios.push({
      scenarioId: s, organStates: scenarioOrgans,
      globalRisk, pGlobal, concentrations, receptorActivation: {},
    });
  }

  return scenarios;
}

// ============================================================
// Aggregate MC Results
// ============================================================

export interface MCAggregateResult {
  meanGlobalRisk: number;
  p5GlobalRisk: number;
  p95GlobalRisk: number;
  meanPEvent: number;
  organSummary: Record<string, {
    meanS: number; p5S: number; p95S: number;
    meanCumRisk: number; meanPEvent: number;
    acute: number; chronic: number; fibrosis: number;
  }>;
}

export function aggregateMCResults(scenarios: MCScenarioResult[]): MCAggregateResult {
  if (scenarios.length === 0) {
    return { meanGlobalRisk: 0, p5GlobalRisk: 0, p95GlobalRisk: 0, meanPEvent: 0, organSummary: {} };
  }

  const risks = scenarios.map(s => s.globalRisk).sort((a, b) => a - b);
  const pEvents = scenarios.map(s => s.pGlobal);

  const meanGlobalRisk = risks.reduce((a, b) => a + b, 0) / risks.length;
  const p5GlobalRisk = risks[Math.floor(risks.length * 0.05)] ?? risks[0];
  const p95GlobalRisk = risks[Math.floor(risks.length * 0.95)] ?? risks[risks.length - 1];
  const meanPEvent = pEvents.reduce((a, b) => a + b, 0) / pEvents.length;

  const organKeys = Object.keys(scenarios[0].organStates);
  const organSummary: MCAggregateResult['organSummary'] = {};

  for (const key of organKeys) {
    const composities = scenarios.map(s => s.organStates[key]?.composite ?? 0).sort((a, b) => a - b);
    const acuteValues = scenarios.map(s => s.organStates[key]?.acute ?? 0);
    const chronicValues = scenarios.map(s => s.organStates[key]?.chronic ?? 0);
    const fibrosisValues = scenarios.map(s => s.organStates[key]?.fibrosis ?? 0);
    const cumRisks = scenarios.map(s => s.organStates[key]?.cumRisk ?? 0);
    const pEventsOrg = scenarios.map(s => s.organStates[key]?.pEvent ?? 0);

    organSummary[key] = {
      meanS: composities.reduce((a, b) => a + b, 0) / composities.length,
      p5S: composities[Math.floor(composities.length * 0.05)] ?? composities[0],
      p95S: composities[Math.floor(composities.length * 0.95)] ?? composities[composities.length - 1],
      meanCumRisk: cumRisks.reduce((a, b) => a + b, 0) / cumRisks.length,
      meanPEvent: pEventsOrg.reduce((a, b) => a + b, 0) / pEventsOrg.length,
      acute: acuteValues.reduce((a, b) => a + b, 0) / acuteValues.length,
      chronic: chronicValues.reduce((a, b) => a + b, 0) / chronicValues.length,
      fibrosis: fibrosisValues.reduce((a, b) => a + b, 0) / fibrosisValues.length,
    };
  }

  return { meanGlobalRisk, p5GlobalRisk, p95GlobalRisk, meanPEvent, organSummary };
}