// ============================================================
// Health Engine v7.0 — Full Time-Series Simulation with PK Integration
// Calibration: V7 results are scaled to be comparable with regular engine output
// V7_CALIBRATION_FACTOR = 1.0 - no calibration, raw V7 values
export const V7_CALIBRATION_FACTOR = 1.0;
// Runs organ simulation over T days with actual drug concentrations
// ============================================================

import {
  stepPK, stepAUC, hillActivation, stepSensitivity, effectiveActivation,
  stepSignaling, computeMTOR, computeSTAT, zScore, hillTox, hillEffect,
  stepOrganAcute, stepOrganChronic, stepFibrosis, compositeOrganState,
  hillHazard, pEventFromHazard, adaptiveRecovery, globalRiskSoft, globalPEventHard,
  sampleNormal, sampleParam, dataQualityFactor, stazhFactors, getModeMultiplier,
  V7_ORGAN_WEIGHTS, V7_ORGAN_CALIBRATION,
  type PKParams, type ReceptorParams, type SignalingParams, type OrganState, type ProtocolMode,
  type MCRunConfig, DEFAULT_MC_CONFIG,
} from './risk-engine-v7-core';
import {
  type OrganInput,
} from './risk-engine-v7-organs';
import {
  computeV7Matrix, normalizeV7Course, type MatrixInput, type MatrixResult, LAB_REFERENCES, RISK_SYSTEMS_V7, getLabReference,
} from './risk-engine-v7-matrix';
import {
  stazhChronicMultiplier, computeInterOrganDamage, lifestyleRecoveryFactors,
} from './risk-engine-v7-extensions';
import {
  simulatePK, simulateReceptorsAndSignaling, runMonteCarlo, aggregateMCResults,
  runTimeSeriesSimulation, type TimeSeriesResult,
  RECEPTOR_DEFAULTS, SIGNALING_DEFAULTS,
} from './risk-engine-v7-simulation';
import type { RiskResult, MechanismCell, LabPoint, CourseEntry } from '../core/types';
import { PHARMA_DB } from '../core/pharma-database';
import type { GeneticProfile } from './risk-engine-v7-matrix';
import { normalizeV7Labs } from './v7-lab-adapter';
import { weeklyDose } from './pharma-frequency';
import { resolvePedAlias } from '../data/ped-alias-map';

// ============================================================
// V7 Input
// ============================================================

export interface V7RiskInput {
  labs: LabPoint[];
  course: CourseEntry[];
  genetics: GeneticProfile;
  nutrition: {
    proteinPerKg: number;
    fiberG: number;
    omega3G: number;
    sodiumG: number;
    potassiumG: number;
  };
  training: {
    workoutsPerWeek: number;
    avgWorkoutMinutes: number;
    hasHIIT: boolean;
    volumeTonnes: number;
    lissMinutesPerWeek: number;
  };
  mode: ProtocolMode;
  stazhWeeks: number;
  continuousWeeks: number;
  sleepHours?: number;
  stressLevel?: number;
  activityLevel?: number;
  alcoholPerWeek?: number;
  smoke?: boolean;
  forceNoLabs?: boolean;
  noLabSystems?: string[];
  supportIds?: string[];
  mcRuns?: number;
  simulationDays?: number;  // T days for time-series simulation
  /** §6.2: пол для женских лабораторных референсов V7 (без sex — мужской путь байт-в-байт). */
  sex?: 'male' | 'female';
}

/** Детерминированная сводка органа без синтетических квантилей (реальные p5/p95 — только у МК в MCAggregateResult). */
export interface V7OrganSummary {
  meanS: number;
  meanCumRisk: number;
  meanPEvent: number;
  acute: number;
  chronic: number;
  fibrosis: number;
  mechanisms: any[];
}

export interface V7RiskResult {
  matrix: MatrixResult;
  organs: any;  // TimeSeriesResult (was AllOrgansResult)
  organSummary: Record<string, V7OrganSummary>;
  weeklyOrganData: Record<string, number[]>;  // week-indexed organ risk [0..11]
  weeklyGlobalData: { raw: number; net: number }[];  // per-week global risk
  dailyOrganStates?: Record<string, number[]>;
  globalRiskRaw: number;
  globalRiskNet: number;
  globalPEvent: number;
  legacyResult: RiskResult;
  dataQuality: number;
  mode: ProtocolMode;
  mcResult?: any;
  pkTimeSeries?: Record<string, number[]>;
  receptorTimeSeries?: Record<string, number[]>;
  /** Канонические id препаратов без порогов V7 (вклад не рассчитан; см. matrix.unmodeledDrugs). */
  unmodeledDrugs?: string[];
}

// ============================================================
// Build OrganInput from V7RiskInput
// ============================================================

function buildOrganInput(input: V7RiskInput): OrganInput {
  // Канонические коды склада (HCT/GLU/EGFR/TT/PRL/…) → внутренние имена и единицы V7.
  const labs = normalizeV7Labs(input.labs ?? []);
  const lastLab = (code: string): number | null => {
    let best: LabPoint | null = null;
    let bestT = -Infinity;
    for (const l of labs) {
      if (l.code !== code && l.name !== code) continue;
      const t = l.date ? new Date(l.date).getTime() : 0;
      const tt = Number.isFinite(t) ? t : 0;
      if (tt >= bestT) { bestT = tt; best = l; }
    }
    return best ? best.value : null;
  };
  const hasLab = (code: string): boolean => lastLab(code) !== null;
  const lastLabZ = (code: string): number => {
    const ref = getLabReference(code, input.sex);
    if (!ref) return 0;
    const val = lastLab(code);
    if (val === null) return 0; // нет анализа → нейтральный вклад, а не z от нуля
    return (val - ref.mean) / Math.max(0.01, ref.sd);
  };

  const SBPz = lastLabZ('SBP');
  const DBPz = lastLabZ('DBP');
  const BPz = SBPz + DBPz;
  const Hctz = lastLabZ('Hct');
  const Fibz = lastLabZ('Fibrinogen');
  const Viscz = 0.6 * Hctz + 0.4 * Fibz;
  const LVHz = hasLab('LVmass') ? lastLabZ('LVmass') : BPz * 0.3;
  const NaH2O = lastLabZ('Na') + lastLabZ('Weight_acute');
  const Athero = lastLabZ('LDL') - lastLabZ('HDL') + lastLabZ('TG');
  const IRz = lastLabZ('HOMA_IR');
  const TGz = lastLabZ('TG');
  const Inflamm_core = lastLabZ('CRP') + lastLabZ('IL6') + lastLabZ('TNF');
  const Oxid_core = lastLabZ('Homocysteine') + lastLabZ('OxidativeMarkers');
  const Coag_core = Fibz + lastLabZ('D_dimer');

  // Compute receptor activations from drugs using PK simulation
  let AR_eff = 0, ER_eff = 0, IGF1R_eff = 0, IR_eff = 0, C_GH = 0, GHSR_eff = 0;
  let C_AAS_oral = 0;
  for (const entry of input.course) {
    const sub = PHARMA_DB[resolvePedAlias(entry.substanceId)];
    if (!sub) continue;
    const pd = sub.pd as unknown as Record<string, number>;
    if (!pd) continue;
    const weekly = weeklyDose(entry.doseValue ?? 0, entry.doseUnit, entry.frequency);
    const doseRatio = weekly / (sub.ec50 ?? 400);
    AR_eff += (pd.AR_affinity ?? 0) * doseRatio;
    ER_eff += (pd.aromatization ?? 0) * doseRatio * 0.5;
    IGF1R_eff += (pd.lipid_impact ?? 0) * doseRatio * 0.1;
    IR_eff += (pd.hct_impact ?? 0) * doseRatio * 0.05;
    // GH/IGF-ось: тот же weeklyDose/ec50-масштаб, что у остальных осей V7.
    // Раньше C_GH был объявлен, но не заполнялся → GH/IGF-орган и STAT были 0.
    const ghIgfClass = sub.class === 'gh' || sub.class === 'peptide_ghrh'
      || sub.class === 'peptide_ghrp' || sub.class === 'igf1' || sub.class === 'mgf';
    if (ghIgfClass) C_GH += doseRatio;
    const ghActivityClass = sub.class === 'gh' || sub.class === 'peptide_ghrh' || sub.class === 'peptide_ghrp';
    if (ghActivityClass) GHSR_eff += doseRatio;
    // Oral AAS contribution to hepatotoxicity
    const oralSubs = ['oxandrolone', 'stanozolol', 'oxymetholone', 'methandienone'];
    if (oralSubs.includes(sub.id) || (sub.route && sub.route.includes('oral'))) {
      C_AAS_oral += weekly / 50;
    }
  }
  AR_eff = Math.min(3, AR_eff);
  ER_eff = Math.min(2, ER_eff);
  C_GH = Math.min(3, C_GH);
  GHSR_eff = Math.min(3, GHSR_eff);
  const mTOR = 0.4 * AR_eff + 0.4 * IGF1R_eff + 0.2 * C_GH;

  const PRLz = lastLabZ('Prolactin');
  const DA_z = PRLz;
  const Glu_z = lastLabZ('Homocysteine');
  const GABA_z = lastLabZ('Cortisol') * -0.3;
  const Serotonin_z = lastLabZ('Estradiol') * 0.2;
  const S100b_z = Inflamm_core * 0.3;

  const tOverT = input.continuousWeeks > 0 ? Math.min(1, input.continuousWeeks / 12) : 0;
  const StazhLife = input.stazhWeeks / 52;
  const StazhCont = input.continuousWeeks / 12;

  let Stim_core = 0, Dep_core = 0;
  if ((input.alcoholPerWeek ?? 0) > 7) Dep_core += ((input.alcoholPerWeek ?? 0) - 7) * 0.05;
  if (input.smoke) Stim_core += 0.2;

  const Psycho_core = (input.stressLevel ?? 5) / 5;

  const labValues: Record<string, number> = {};
  const labRefs: Record<string, { mean: number; sd: number }> = {};
  for (const l of labs) {
    labValues[l.code] = l.value;
    const ref = getLabReference(l.code, input.sex);
    if (ref) labRefs[l.code] = { mean: ref.mean, sd: ref.sd };
  }

  // Compute additional drug-derived indices
  let Neurotox_chem = 0;
  for (const entry of input.course) {
    const sub = PHARMA_DB[resolvePedAlias(entry.substanceId)];
    if (!sub) continue;
    const pd = sub.pd as unknown as Record<string, number>;
    if (!pd) continue;
    const weekly = weeklyDose(entry.doseValue ?? 0, entry.doseUnit, entry.frequency);
    const doseRatio = weekly / (sub.ec50 ?? 400);
    Neurotox_chem += (pd.neuro_toxicity ?? 0) * doseRatio;
  }
  Neurotox_chem = Math.min(3, Neurotox_chem);

  const STAT = 0.5 * C_GH;
  const Waist_z = lastLabZ('Waist');
  const HOMAIR_z = lastLabZ('HOMA_IR');
  const TSH_z = lastLabZ('TSH');
  const Cortisol_z = lastLabZ('Cortisol');
  const eGFRz_abs = lastLab('eGFR') ?? 0;
  const Creatz_abs = lastLab('Creatinine') ?? 0;
  const Proteinuria_z = lastLabZ('Proteinuria');
  const Lipid_met_val = TGz - lastLabZ('HDL') + Waist_z;
  // Proteinz — z-шкала белка относительно 2.0 г/кг (центр канонического
  // диапазона 1.6–2.4 г/кг; дефолт core/nutrition-v2-data). Плюс = белка
  // достаточно (защита ОДА: dm(-Proteinz)), минус = дефицит.
  const ppk = Number(input.nutrition?.proteinPerKg);
  const Proteinz = Number.isFinite(ppk) ? (ppk - 2.0) / 0.4 : 0;

  return {
    BPz, Hctz, Viscz, LVHz, NaH2O, Athero, IRz, TGz,
    HDLz: lastLabZ('HDL'), Proteinz,
    GHIGFcore: IGF1R_eff + C_GH, C_AAS_oral,
    Alcohol_core: (input.alcoholPerWeek ?? 0) * 0.05,
    ALTz: lastLabZ('ALT'), ASTz: lastLabZ('AST'),
    GGTz: lastLabZ('GGT'), ALPz: lastLabZ('ALP'), Bilirubinz: lastLabZ('Bilirubin'),
    eGFRz: lastLabZ('eGFR'), Creatininez: lastLabZ('Creatinine'),
    Proteinuria_z: Proteinuria_z,
    AR_eff, ER_eff, IGF1R_eff, GHSR_eff, IR_eff, mTOR, C_GH, STAT,
    Inflamm_core: Inflamm_core || 0, Oxid_core: Oxid_core || 0,
    Stim_core, Dep_core, Psycho_core: Psycho_core || 0,
    Smoke_core: input.smoke ? 0.5 : 0, Coag_core: Coag_core || 0,
    Hypo_core: Math.max(0, -lastLabZ('Glucose')),
    tOverT, Stazh_life: StazhLife, Stazh_cont: StazhCont,
    Sleepz: ((input.sleepHours ?? 7) - 7.5) / 1.0,
    Stressz: ((input.stressLevel ?? 5) - 3) / 2.5,
    Activityz: ((input.activityLevel ?? 5) - 5) / 2.5,
    Alcoholz: (input.alcoholPerWeek ?? 0) / 7,
    DA_z: DA_z, Glu_z: Glu_z, GABA_z: GABA_z,
    Serotonin_z, S100b_z, PRL_z: PRLz,
    LH_z: lastLabZ('LH'), FSH_z: lastLabZ('FSH'),
    Waist_z: Waist_z, HOMAIR_z: HOMAIR_z, TSH_z: TSH_z, Cortisol_z: Cortisol_z,
    eGFRz_abs: eGFRz_abs, Creatz_abs: Creatz_abs,
    labValues, labRefs, mode: input.mode, concentrations: {},
    Neurotox_chem: Neurotox_chem, Lipid_met: Lipid_met_val,
  };
}

// ============================================================
// Run PK time-series for all drugs in course
// ============================================================

function runPKForCourse(course: CourseEntry[], days: number): {
  pkResults: Record<string, { concentrations: number[]; cMax: number; totalAUC: number }>;
  finalAR: number;
  finalER: number;
  finalIR: number;
  pkParams: Record<string, PKParams>;
  dailyDoses: Record<string, number>;
} {
  const pkResults: Record<string, { concentrations: number[]; cMax: number; totalAUC: number }> = {};
  const pkParams: Record<string, PKParams> = {};
  const dailyDoses: Record<string, number> = {};
  let finalAR = 0, finalER = 0, finalIR = 0;

  // Дубли одного вещества суммируем в недельную дозу (раньше второй дубль
  // перезаписывал первый), затем — в суточную для PK.
  const weeklyBySub: Record<string, number> = {};
  const subById: Record<string, (typeof PHARMA_DB)[string]> = {};
  for (const entry of course) {
    const subId = resolvePedAlias(entry.substanceId);
    const sub = PHARMA_DB[subId];
    if (!sub) continue;
    const wd = weeklyDose(entry.doseValue ?? 0, entry.doseUnit, entry.frequency);
    weeklyBySub[subId] = (weeklyBySub[subId] ?? 0) + wd;
    subById[subId] = sub;
  }

  let seed = 0x9e3779b9;
  const rng = (): number => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (const [subId, sub] of Object.entries(subById)) {
    const weekly = weeklyBySub[subId] ?? 0;
    const pd = sub.pd as unknown as Record<string, number>;
    if (pd) {
      const doseRatio = weekly / (sub.ec50 ?? 400);
      finalAR += (pd.AR_affinity ?? 0) * doseRatio;
      finalER += (pd.aromatization ?? 0) * doseRatio;
      finalIR += (pd.hct_impact ?? 0) * doseRatio * 0.05;
    }
    if (!sub.pk) continue;
    const pk: PKParams = {
      ka: sub.pk.ka,
      k10: sub.pk.k10,
      k12: sub.pk.k12,
      k21: sub.pk.k21,
      Vd: sub.pk.Vd,
      bioavailability: sub.pk.bioavailability,
      halfLifeHours: sub.pk.halfLifeHours,
    };
    const dosePerDay = weekly / 7;
    // Детерминированный режим: без random-шума (фиксированный seed, noiseCV=0).
    const result = simulatePK(pk, dosePerDay, days, 0, rng);
    pkResults[subId] = {
      concentrations: result.concentrations,
      cMax: result.cMax,
      totalAUC: result.totalAUC,
    };
    pkParams[subId] = pk;
    dailyDoses[subId] = dosePerDay;
  }

  return { pkResults, finalAR: Math.min(3, finalAR), finalER: Math.min(2, finalER), finalIR, pkParams, dailyDoses };
}

// ============================================================
// Main V7 Simulation with time-series
// ============================================================

export function runV7Simulation(input: V7RiskInput): V7RiskResult {
  // Склеиваем разбитые/дублирующиеся строки курса до матрицы, PK и органов:
  // 250 мг/нед (нед. 1–8) + 250 мг/нед (нед. 9–16) = 250 мг/нед, а не 500.
  const normalizedInput: V7RiskInput = { ...input, course: normalizeV7Course(input.course) };
  const organInput = buildOrganInput(normalizedInput);
  const days = input.simulationDays ?? 84; // 12 weeks default

  // 1. Run PK for all drugs
  const pkResult = runPKForCourse(normalizedInput.course, days);

  // 2. Run time-series simulation (daily organ stepping with PK)
  // Детерминированный режим без random-шума (шум только в Монте-Карло).
  const timeSeries = runTimeSeriesSimulation(organInput, pkResult.pkResults as any, days, 1, 0);
  const organKeys = Object.keys(timeSeries.organStates);
  const w = 7; // days per week
  const numWeeks = Math.floor(days / w);
  const ORGAN_CALIBRATION = V7_ORGAN_CALIBRATION;
  const stazhMult = stazhChronicMultiplier(
    organInput.Stazh_life,
    organInput.Stazh_cont,
    organInput.Inflamm_core
  );

  // Compute weekly organ averages & daily organ risk
  const weeklyOrganData: Record<string, number[]> = {};
  const weeklyGlobalData: { raw: number; net: number }[] = [];
  const dailyOrgan: Record<string, number[]> = {};
  for (const key of organKeys) {
    weeklyOrganData[key] = [];
    dailyOrgan[key] = [];
  }
  for (let wk = 0; wk < numWeeks; wk++) {
    const startDay = wk * w;
    const endDay = Math.min(startDay + w, days);
    const weekAvg: Record<string, number> = {};
    for (const key of organKeys) weekAvg[key] = 0;
    let count = 0;
    for (let d = startDay; d < endDay; d++) {
      for (const key of organKeys) {
        if (timeSeries.organStates[key] && d < timeSeries.organStates[key].length) {
          const comp = timeSeries.organStates[key][d].composite;
          // Та же шкала, что organSummary/weeklyOrganData (stazh × калибровка).
          dailyOrgan[key].push(Math.min(1, Math.max(0, comp * stazhMult * ORGAN_CALIBRATION)));
          weekAvg[key] += comp;
        }
      }
      count++;
    }
    for (const key of organKeys) {
      const raw = count > 0 ? weekAvg[key] / count : 0;
      weeklyOrganData[key].push(Math.min(1, raw * stazhMult * ORGAN_CALIBRATION));
    }
    // Weekly global risk from cumulative risk at end of week
    const wkEnd = Math.min(endDay, days) - 1;
    const wkCumRisks: Record<string, number> = {};
    const wkPEvents: Record<string, number> = {};
    const wkWeights = V7_ORGAN_WEIGHTS;
    for (const key of organKeys) {
      const st = timeSeries.organStates[key]?.[wkEnd];
      wkCumRisks[key] = st?.cumRisk ?? 0;
      wkPEvents[key] = st?.pEvent ?? 0;
    }
    weeklyGlobalData.push({
      raw: globalRiskSoft(wkCumRisks, wkWeights),
      net: 0, // filled from matrix per-week below
    });
  }

  // 4. Compute matrix
  const matrixInput: MatrixInput = {
    labs: input.labs, course: normalizedInput.course, genetics: input.genetics,
    nutrition: input.nutrition, training: input.training,
    mode: input.mode, stazhWeeks: input.stazhWeeks, continuousWeeks: input.continuousWeeks,
    sex: input.sex,
  };
  const matrix = computeV7Matrix(matrixInput, input.supportIds ?? []);

  // 5. Compute organ summary from LAST 4 WEEKS average (steady-state)
  const organSummaryStartWeek = Math.max(0, numWeeks - 4);
  const organSummary: Record<string, V7OrganSummary> = {};
  for (const key of organKeys) {
    let sumS = 0, sumAcute = 0, sumChronic = 0, sumFibrosis = 0, sumCumRisk = 0, sumPEvent = 0;
    let nSteady = 0;
    // Use last 4 weeks per-organ from timeSeries
    const startDay = Math.max(0, days - 28);
    for (let d = startDay; d < days; d++) {
      const st = timeSeries.organStates[key]?.[d];
      if (st) {
        sumS += st.composite;
        sumAcute += st.acute;
        sumChronic += st.chronic;
        sumFibrosis += st.fibrosis;
        sumCumRisk += st.cumRisk;
        sumPEvent += st.pEvent;
        nSteady++;
      }
    }
    const meanS = nSteady > 0 ? sumS / nSteady : 0;
    const orgMean = Math.min(1, meanS * stazhMult * ORGAN_CALIBRATION);
    const orgAcute = nSteady > 0 ? Math.min(1, (sumAcute / nSteady) * ORGAN_CALIBRATION) : 0;
    const orgChronic = Math.min(1, (nSteady > 0 ? sumChronic / nSteady : 0) * stazhMult * ORGAN_CALIBRATION);
    const orgFibrosis = nSteady > 0 ? Math.min(1, (sumFibrosis / nSteady) * ORGAN_CALIBRATION) : 0;
    organSummary[key] = {
      meanS: orgMean,
      meanCumRisk: nSteady > 0 ? sumCumRisk / nSteady : 0,
      meanPEvent: nSteady > 0 ? sumPEvent / nSteady : 0,
      acute: orgAcute,
      chronic: orgChronic,
      fibrosis: orgFibrosis,
      mechanisms: [],
    };
  }

  // Fill per-week global net from matrix (repeated for each week)
  const matrixWeekNet = matrix.overallNet / 100;
  for (let wk = 0; wk < numWeeks; wk++) {
    weeklyGlobalData[wk].net = Math.min(100, matrixWeekNet * 100);
  }

  // Add mechanism details from matrix
  const organSystemMap: Record<string, string> = {
    heart: 'cardio', vessels: 'vessels', liver: 'hepatic', kidney: 'renal',
    blood: 'blood', endocrine: 'endocrine', metabolic: 'metabolic', ghigf: 'ghigf',
    ins_axis: 'ins_axis', musculoskeletal: 'musculoskeletal', neuro_toxicity: 'neuro_toxicity',
    reproductive: 'reproductive',
  };
  for (const key of organKeys) {
    const sysName = organSystemMap[key];
    if (sysName && matrix.systems[sysName]) {
      organSummary[key].mechanisms = Object.values(matrix.systems[sysName].mechanisms);
    }
  }

  // 6. Global risk: Raw/Net — обе оси из одной механизм-матрицы V7 (raw без
  // поддержки, net с поддержкой). Раньше raw был organ-сигмоидой, net — матрицей.
  const organPEvents: Record<string, number> = {};
  for (const key of organKeys) {
    const last = timeSeries.organStates[key]?.[days - 1];
    organPEvents[key] = Math.min(1, (last?.pEvent ?? 0) * ORGAN_CALIBRATION);
  }
  const globalRiskRaw = matrix.overallRaw / 100;
  const globalRiskNet = matrix.overallNet / 100;
  const globalPEvent = globalPEventHard(organPEvents);

  // 9. Penalty
  let penaltyMultiplier = 1.0;
  if (input.forceNoLabs) penaltyMultiplier = 1.5;
  else if (input.noLabSystems && input.noLabSystems.length > 0) penaltyMultiplier = 1.0 + 0.1 * input.noLabSystems.length;
  penaltyMultiplier = Math.min(2.0, penaltyMultiplier);

  // 10. Data quality — уникальные канонические коды, присутствующие в LAB_REFERENCES
  const requiredLabs = Object.keys(LAB_REFERENCES).length;
  const presentCodes = new Set(
    normalizeV7Labs(input.labs ?? [])
      .map(l => l.code)
      .filter(code => !!LAB_REFERENCES[code])
  );
  const dataQuality = requiredLabs > 0 ? Math.min(1, presentCodes.size / requiredLabs) : 0;

  // 11. Build legacy RiskResult (use organSummary meanS as proxy for totalDamage)
  const systemBreakdown: Record<string, { raw: number; net: number }> = {};
  // Источник истины — сама матрица: система попадает сюда только если модель её
  // описала. Перебор по статическому RISK_SYSTEMS_V7 после удаления неописанных
  // систем из матрицы давал бы undefined на неописанных ключах.
  for (const [sys, matrixSys] of Object.entries(matrix.systems)) {
    systemBreakdown[sys] = { raw: matrixSys.raw, net: matrixSys.net };
  }
  // Все системы — из матрицы (раньше neuro_toxicity/blood/musculoskeletal
  // перезаписывались organ-моделью, и разбивка переставала сходиться с механизмами).
  for (const key of Object.keys(systemBreakdown)) {
    systemBreakdown[key].raw = Math.min(100, systemBreakdown[key].raw * penaltyMultiplier * V7_CALIBRATION_FACTOR);
    systemBreakdown[key].net = Math.min(100, systemBreakdown[key].net * penaltyMultiplier * V7_CALIBRATION_FACTOR);
  }

  const mechanismBreakdown: Record<string, number> = {};
  const mechanismDetail: Record<string, MechanismCell> = {};
  const resultScale = penaltyMultiplier * V7_CALIBRATION_FACTOR;
  for (const [sys, matrixSys] of Object.entries(matrix.systems)) {
    for (const [mechIdx, mechData] of Object.entries(matrixSys.mechanisms)) {
      const key = sys + '_m' + mechIdx;
      const rawPct = Math.min(100, mechData.P_raw * 100 * resultScale);
      const netPct = Math.min(100, mechData.P_net * 100 * resultScale);
      mechanismBreakdown[key] = rawPct;
      mechanismDetail[key] = {
        raw: rawPct,
        net: netPct,
        coverage: 1 - mechData.supportFactor,
        contributors: [],
        mitigations: [],
      };
    }
  }

  const legacyResult: RiskResult = {
    overallRaw: Math.min(100, globalRiskRaw * 100 * penaltyMultiplier),
    overallNet: Math.min(100, globalRiskNet * 100 * penaltyMultiplier),
    systemBreakdown,
    mechanismBreakdown,
    mechanismDetail,
  };

  // 12. Run Monte Carlo if requested
  let mcResult = undefined;
  if ((input.mcRuns ?? 0) > 1) {
    const mcScenarios = runMonteCarlo({
      organInput,
      matrixInput,
      pkParams: pkResult.pkParams,
      dailyDoses: pkResult.dailyDoses,
      days,
      mcConfig: { ...DEFAULT_MC_CONFIG, nScenarios: input.mcRuns ?? 50, nDays: days, dt: 1, noiseCV: 0.15 },
    });
    mcResult = aggregateMCResults(mcScenarios);
  }

  // 13. Build PK time-series for display
  const pkTimeSeries: Record<string, number[]> = {};
  for (const [subId, result] of Object.entries(pkResult.pkResults)) {
    pkTimeSeries[subId] = result.concentrations;
  }

  return {
    matrix, organs: timeSeries as any, organSummary,
    weeklyOrganData, weeklyGlobalData,
    dailyOrganStates: dailyOrgan,
    globalRiskRaw: Math.min(100, globalRiskRaw * 100 * penaltyMultiplier),
    globalRiskNet: Math.min(100, globalRiskNet * 100 * penaltyMultiplier),
    globalPEvent, legacyResult, dataQuality, mode: input.mode,
    mcResult,
    pkTimeSeries,
    unmodeledDrugs: matrix.unmodeledDrugs,
  };
}

export function calculateV7Risk(input: V7RiskInput): RiskResult {
  return runV7Simulation(input).legacyResult;
}
