/**
 * strength-sport-builder.engine.ts — генератор плана Силовой экстрим / ТА.
 * Уровень ББ-авто: периодизация, RIR/drift, outside-load, recovery, PED, ACWR-делод.
 * Только силовая часть зала — техника вне зала декларируется, не тренируется здесь.
 */
import {
  computeOutsideMetrics,
  outsideVolumeMultiplier,
  outsideFrequencyPenalty,
  type OutsideLoad,
} from '../outside-load.engine';
import {
  getStrengthSportPattern,
  recommendStrengthSportPattern,
  type StrengthSportPattern,
} from './strength-sport-split-patterns';
import { SS_TAG_MUSCLES } from './strength-sport-day-types';
import {
  pmForWeek,
  rirForWeek,
  phaseForWeek,
  phaseForDate,
  buildPhaseDistribution,
} from './strength-sport-progression';
import { filterByTier, filterByInjury } from './strength-sport-selection';
import {
  selectExercisesForSlot,
  applySessionDurationCap,
  boundDecisionTrace,
} from './strength-sport-exercise-selection.engine';
import type {
  StrengthSportDecisionTraceSelection,
  StrengthSportDecisionTraceWeek,
} from './strength-sport-plan-explanations.engine';
import { volumeMultForExercise } from './strength-sport-specialization';
import { tempoForSS, restForSS, pctForSS, repsForSS } from './strength-sport-loading';
import {
  collectRawWeakPoints,
  computeSsWeeklyBudget,
  orderByMethodSS,
  sanitizeStrengthPedNames,
  trendForLift,
  vbtHistLossPctFor,
  vbtThresholdsFor,
  weakMultForExercise,
} from './strength-sport-shared-guards.engine';
import { filterByMobility, isAxialLoadExerciseSS } from './strength-sport-mobility';
import { lengthenedBonus } from './strength-sport-bonus';
import { warmupRampFor } from './strength-sport-warmup';
import { applyDUP } from './strength-sport-dup';
import { applyIntensity } from './strength-sport-intensity';
import {
  applyVolumeByLift,
  applyVolumePipeline,
  clampVolumeWaveAmp,
  volumeWaveFactor,
  type VolumePipelineResult,
  type VolumeScope,
  type VolumeWaveLimits,
} from './strength-sport-volume-wave.engine';
import { sessionLimitsFor } from './strength-sport-limits';
import {
  buildWeightCutProtocolSS,
  weightCutVolumeMultiplierSS,
  weightCutNutritionForWeekSS,
  weightCutRehydrationNotesSS,
  validateWeightCutProtocolSS,
  WEIGHT_CUT_DISCLAIMER,
} from './strength-sport-weight-cut.engine';
import { computeRecoveryMultiplier, computeNutritionMultiplier } from '../recovery-budget.engine';
import {
  EVENT_META,
  STRONG_FALLBACK_COEFF,
  isCarry as isCarryEvent,
  isVehicleWeightEvent,
} from './strength-sport-event-types';
import { buildMedleyPlan, buildStoneLadder } from './strength-sport-strongman-attempts.engine';
import { buildWLMeetPlan } from './strength-sport-attempts.engine';
import { buildMockMeet } from './strength-sport-ta-mock.engine';
import {
  buildTaperRationale,
  clampTaperWeeks,
  resolveTaperPlan,
  resolveSessionDateTaper,
  isAutoDeloadWeek,
  autoDeloadWeeks,
  OPENER_SINGLE_NOTE,
} from './strength-sport-taper.engine';
import { weeklyLoadVolatility } from './strength-sport-trends.engine';
import { buildConditioningRationale, conditioningForWeek } from './strength-sport-conditioning';
import {
  VBT_SS_THRESHOLDS,
  velocityWeightAdjustFactor,
  vbtEwma,
  diagnoseVelocityLossEwma,
  vbtHistoryForLift,
} from './strength-sport-vbt.engine';
import {
  POOL_BY_TAG,
  OLY_IDS,
  STRONG_IDS,
  isOly,
  isStrong,
  STRONG_FALLBACK,
  filterPool,
  hasSpecialtyEquipment,
  gentleFactor,
  basePmFor,
  usedPlaceholderKeysForPlan,
  getExerciseMeta,
  variantPmFactor,
  resolveStrengthSportWeight,
  applyStrongmanMedleyOverrides,
} from './strength-sport-pool.engine';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { buildStrongmanMock, isStrongmanMockEventId } from './strength-sport-sm-mock.engine';
import { hrvReport } from './strength-sport-hrv.engine';
import { buildDeterministicPlanId, buildPlanSource, hashInputSnapshot } from './strength-sport-plan-source.engine';
import { evaluateExerciseSafetyForProfile } from './strength-sport-program-gates.engine';
import {
  applyRpeCap,
  deadliftGripWarning,
  STONE_ARMS_CUE,
  VIKING_GATE_NOTE,
  isStoneId as isStoneProId,
  isDeadliftId as isDeadliftProId,
  weightClassFor,
  weightClassLine,
  OPENER_SINGLE_NOTE as PRO_OPENER_NOTE,
  checkinScoreNeedsDeloadSS,
  readinessSafetyWarningsSS,
} from './strength-sport-planner-pro.engine';
import { carryPhysics, dynamicCarryDistance } from './strength-sport-carry-physics.engine';
import { sessionDateFor, daysUntil } from './strength-sport-ta-dates.engine';
import { assessBeginnerReadiness } from './strength-sport-ta-readiness.engine';
import { checkLiftRatios } from './strength-sport-ta-ratios.engine';
import { auditVolumeAndIntensity } from './strength-sport-ta-volume-audit.engine';
import { auditInol } from './strength-sport-ta-inol.engine';
import { forecastPeak } from './strength-sport-ta-forecast.engine';
import { mastersInfo } from './strength-sport-ta-masters.engine';
import { femalePhasePlan, femaleScreen } from './strength-sport-ta-female.engine';
import { buildAutoregulation } from './strength-sport-ta-autoregulation.engine';
import { stoneMoment } from './strength-sport-stone-moment.engine';
import { recomputeAllWeekTotals, recomputeWeekTotals, refreshPctFromWeights } from './strength-sport-aggregates';
import { checkStrengthSportPlanLive, type LivePlanValidation } from './strength-sport-plan-validate.engine';
import type {
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportWeek,
  StrengthSportSession,
  StrengthSportExercise,
  StrengthSportSet,
} from './strength-sport.types';

// P0-6/TP-C-04: порядок методик, VBT-пороги, weak-point множитель, бюджет и
// дат-тейпер — в общем чистом модуле strength-sport-shared-guards.engine.ts.
function clampWeeks(w: number): number {
  return Math.max(2, Math.min(16, Math.round(Number(w) || 8)));
}
function clampDays(d: number): number {
  return Math.max(2, Math.min(6, Math.round(Number(d) || 3)));
}

// P0-6 pool delegated — см. strength-sport-pool.engine.ts (filterPool/gentleFactor/STRONG_FALLBACK)

// P0-2: единый источник — делегируем в strength-sport-loading.ts (Prilepin зоны)
function repsFor(tag: string, phase: string, goal: string, isPrimary: boolean): [number, number] {
  return repsForSS(tag, phase, goal, isPrimary);
}
function pctFor(phase: string, goal: string, tag?: string): number {
  return pctForSS(phase, goal, tag);
}

// basePmFor — единый источник: strength-sport-pool.engine.ts (здесь была копия).
// Модель нагрузки упражнения — метаданные каталога (Exercise.loadModel), см.
// strength-sport-load-model.ts: bodyweight → 0 кг / pct 0, отсутствие поля = внешний вес.
// bulgarian_split в каталоге внешний (equipment:'dumbbell'); в циклах флаг bodyweight:true
// задаётся явно в данных упражнения и сильнее каталога.
export { isBodyweightExerciseSS };
function weightForExercise(id: string, input: StrengthSportInput, pct: number, week: number): number {
  // Единый резолвер веса (variantPmFactor, pmForWeek, STRONG_FALLBACK_COEFF,
  // female-коэффициенты, gentleFactor травм, округление 2.5 кг) — тот же, что
  // использует замена упражнения, чтобы веса builder и replace сходились.
  return resolveStrengthSportWeight(id, input, pct, week);
}

function buildWarmup(weight: number, id?: string): StrengthSportSet[] {
  return warmupRampFor(weight, id).map((s) => ({ reps: s.reps, rir: s.rir, weight: s.weight }) as StrengthSportSet);
}

function buildExerciseSets(
  id: string,
  tag: string,
  phase: string,
  input: StrengthSportInput,
  isPrimary: boolean,
  week: number,
): { sets: number; reps: [number, number]; rir: number; weight: number; workSets: StrengthSportSet[] } {
  // D2: conjugate ротация — определяем заранее для reps/pct
  const preConjugate =
    (input as any).mode === 'strongman' && tag === 'event_day' && phase !== 'deload'
      ? week % 3 === 1
        ? 'max'
        : week % 3 === 2
          ? 'dynamic'
          : 'rep'
      : 'none';
  let reps = repsFor(tag, phase, input.goal, isPrimary);
  let pct = pctFor(phase, input.goal, tag);
  if (preConjugate === 'max') {
    pct = Math.min(0.95, pct + 0.05);
    // reps оставляем низкие для max
  } else if (preConjugate === 'dynamic') {
    pct = Math.max(0.6, pct - 0.15);
    reps = [1, 2] as [number, number];
  } else if (preConjugate === 'rep') {
    pct = Math.max(0.6, pct - 0.05);
    reps = [reps[0] + 1, reps[1] + 2] as [number, number];
  }
  const baseWeight = weightForExercise(id, input, pct, week);
  let sets = 3;
  if (isOly(id)) sets = phase === 'peaking' ? 5 : phase === 'deload' ? 3 : 5;
  else if (tag === 'event_day') {
    if (phase === 'deload') {
      // D3: tire_flip AMRAP → 1×60% в делоде, остальные carries 2
      if (id === 'tire_flip') sets = 1;
      else sets = 2;
    } else sets = 3;
  } else sets = phase === 'peaking' ? 4 : phase === 'deload' ? 2 : isPrimary ? 4 : 3;
  if (input.focus) {
    const f = volumeMultForExercise(id, input.focus);
    sets = Math.max(2, Math.min(6, Math.round(sets * f)));
  }
  // PRO/TP-C-04: weakPoints — спец-объём +1 на слабые лифты (WL + SM точечно)
  {
    const rawWeak = collectRawWeakPoints(input);
    if (rawWeak.length) {
      const weakMult = weakMultForExercise(id, rawWeak);
      if (weakMult !== 1) sets = Math.max(2, Math.min(6, Math.round(sets * weakMult)));
    }
  }
  // Полный объём: outside × ACWR × VBT — мультипликативно
  const outM = outsideVolumeMultiplier(input.outsideLoad as OutsideLoad) || 1;
  const acwr = (input as any).acwr as { ratio: number; zone: string } | null | undefined;
  const vLoss = (input as any).velocityLossPct as number | undefined;
  if (outM < 1 && sets > 2) sets = Math.max(2, Math.round(sets * outM));
  if (acwr?.zone === 'dangerous' && sets > 2) sets = Math.max(2, Math.round(sets * 0.65));
  else if (acwr?.zone === 'caution' && sets > 2) sets = Math.max(2, Math.round(sets * 0.85));
  else if (acwr?.zone === 'undertrained') sets = Math.min(6, sets + 1);
  // PRO VBT пороги: TA power 10%, pull 15% (PLOS 2026), carry 15% (Hindle)
  const th = vbtThresholdsFor(id);
  const vbtThresh = th.low;
  const histThreshLow = th.low;
  const histThreshHigh = th.high;
  if (typeof vLoss === 'number' && vLoss > vbtThresh && sets > 2) sets = Math.max(2, Math.round(sets * 0.9));
  // H1: VelocityHistory 3 точки → zone 20/30% (carry 15/25%)
  const vHist = (input as any).velocityHistory as Record<string, number[]> | undefined;
  const histLoss = vbtHistLossPctFor(id, vHist);
  if (histLoss > histThreshLow && sets > 2)
    sets = Math.max(2, Math.round(sets * (histLoss > histThreshHigh ? 0.8 : 0.9)));
  // P3 diary e1RM trend: -5% down → -15%, plateau <2% → +1 сет
  const trends: any[] = (input as any).diaryTrend || [];
  const myTrend = trendForLift(id, trends);
  if (myTrend) {
    if (myTrend.changePct < -5 && sets > 2) sets = Math.max(2, Math.round(sets * 0.85));
    else if (myTrend.changePct < 2 && myTrend.changePct >= -5) sets = Math.min(6, sets + 1);
  }
  const rir = rirForWeek(week, input.weeks, input.goal, isOly(id));
  let finalRir = rir;
  if (phase === 'deload') finalRir = 4;
  else {
    if (acwr?.zone === 'dangerous') finalRir = Math.min(4, finalRir + 2);
    else if (acwr?.zone === 'caution') finalRir = Math.min(4, finalRir + 1);
    if (typeof vLoss === 'number' && vLoss > vbtThresh) finalRir = Math.min(4, finalRir + 1);
    if (histLoss > histThreshLow) finalRir = Math.min(4, finalRir + 1);
    if (histLoss > histThreshHigh) finalRir = Math.min(4, finalRir + 1);
    if (myTrend && myTrend.changePct < -5) finalRir = Math.min(4, finalRir + 1);
    if (outM < 0.75) finalRir = Math.min(4, finalRir + 1);
    // D2 conjugate RIR
    if (preConjugate === 'max') finalRir = Math.max(0, finalRir - 1);
    else if (preConjugate === 'dynamic') finalRir = Math.min(4, finalRir + 1);
  }
  const gentle = gentleFactor(id, input.injuries as any);
  const isBodyweight = isBodyweightExerciseSS(id);
  let finalWeight = baseWeight;
  if (isBodyweight) finalWeight = 0;
  let finalReps = reps;
  if (gentle < 1) {
    // Вес уже снижен gentleFactor в resolveStrengthSportWeight (weightForExercise).
    finalRir = Math.min(4, finalRir + 1);
    // щадящий: +2 повтора, меньше отказ
    finalReps = [reps[0] + 1, reps[1] + 2] as [number, number];
  }
  // P0-2 closed-loop: VBT EWMA weight adjust (k×0.6 эквивалент) + HRV k×0.6
  {
    let ewmaLoss: number | null = null;
    try {
      const vHist2 = (input as any).velocityHistory as Record<string, number[]> | undefined;
      const hArr = vbtHistoryForLift(vHist2, id);
      if (Array.isArray(hArr) && hArr.length >= 2) {
        const diag = diagnoseVelocityLossEwma(hArr, histThreshLow as any);
        if (diag && diag.lossPct > 0) ewmaLoss = diag.lossPct;
      }
    } catch {}
    const effLoss = Math.max(histLoss || 0, ewmaLoss || 0, typeof vLoss === 'number' ? vLoss : 0);
    const wFactor = velocityWeightAdjustFactor(effLoss, id);
    if (wFactor < 1) {
      finalWeight = Math.round((finalWeight * wFactor) / 2.5) * 2.5;
    }
    // HRV — advisory (buildAutoregulation); вес не автоправляется.
  }
  let tempo = tempoForSS(id, isPrimary ? 'тяж' : 'памп', phase);
  if (preConjugate === 'dynamic') tempo = 'X-0-X-0';
  const rest = restForSS(isPrimary ? 'тяж' : 'памп', isPrimary, id, pct);
  // P0-6: для стронга 300-360с, для oly 180с — теперь rest уже учитывает id+pct
  const finalRest = gentle < 1 ? rest + 30 : rest;
  // Carry / loading — дистанция и timeCap из EVENT_META
  const evMeta = EVENT_META[id] as any;
  const rpe = 10 - finalRir; // RPE 6-8 для technique (RIR 4→RPE6)
  const workSets: StrengthSportSet[] = [];
  for (let i = 0; i < sets; i++) {
    const rep = Math.round((finalReps[0] + finalReps[1]) / 2);
    let wsTempo = tempo;
    if (histLoss > 20) wsTempo = tempo + ` VBT ${Math.round(histLoss)}%`;
    // Техника: добавляем RPE badge в tempo для ТА (RPE 6-8)
    if (isOly(id) && wsTempo && !wsTempo.includes('RPE')) wsTempo += ` · RPE ${rpe}`;
    const ws: StrengthSportSet = {
      reps: rep,
      rir: finalRir,
      weight: finalWeight,
      pct: isBodyweight ? 0 : Math.round(pct * 100),
      tempo: wsTempo,
      restSeconds: finalRest,
    } as StrengthSportSet;
    (ws as any).rpe = rpe;
    if (evMeta?.defaultDistanceM) (ws as any).distanceM = evMeta.defaultDistanceM;
    if (evMeta?.defaultTimeCapS) (ws as any).timeCapS = evMeta.defaultTimeCapS;
    if (isCarryEvent(id)) {
      ws.reps = 1;
      // Carry dynamic — только уменьшение при тяжёлом (не ломает matrix, totalDist cap 80 medley)
      try {
        const bwDyn = (input as any).bodyweight ?? 80;
        const typeDyn: any = id.includes('yoke')
          ? 'yoke'
          : id.includes('farmers')
            ? 'farmers'
            : id.includes('frame')
              ? 'frame'
              : 'other';
        const dyn = dynamicCarryDistance(finalWeight, bwDyn, typeDyn, (ws as any).timeCapS ?? 60);
        if (Number.isFinite(dyn) && dyn >= 10 && dyn < (ws as any).distanceM) (ws as any).distanceM = dyn;
      } catch {}
    }
    // P1: stone moment — аннотация в tempo если высокий момент (>250)
    if (
      [
        'atlas_stone_load',
        'atlas_stone_over_bar',
        'natural_stone_shoulder',
        'sandbag_load',
        'sandbag_over_bar',
      ].includes(id)
    ) {
      try {
        const sm = stoneMoment({ loadKg: finalWeight, diameterCm: 40, torsoAngleDeg: 45 });
        if (sm && sm.risk !== 'ok') wsTempo += ` · moment ${sm.momentNm}Н·м ${sm.risk}`;
      } catch {}
    }
    workSets.push(ws);
  }
  // H1: если VBT loss >30% — дополнительный VBT маркер на первый сет
  return { sets, reps: finalReps, rir: finalRir, weight: finalWeight, workSets };
}

function goalRir(goal: string): number {
  if (goal === 'strength') return 2;
  if (goal === 'hypertrophy') return 2;
  if (goal === 'peaking') return 1;
  if (goal === 'technique') return 4;
  return 2;
}

// ——— ИЗОЛИРОВАННЫЕ recovery/nutrition/budget — делегируем в единый движок (P1-1) ———
function computeRecMult(input: {
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
}): number {
  return computeRecoveryMultiplier(input);
}
function computeNutMult(input: { calorieSurplus?: number; proteinPerKg?: number; female?: boolean }): number {
  return computeNutritionMultiplier(input as any);
}
// P1.1: бюджет per level с recovery (Helms) — parity BB (lab×nut×recovery);
// P0-1 (PED-LAYER §4.3): ПЭД-контекст не меняет объём (mrvMult всегда 1),
// enhanced = advanced (уровень опыта, не «бонус за фармакологию»).
// TP-C-04: формула бюджета — в общем strength-sport-shared-guards.engine.ts.
function computeBudget(input: {
  level?: string;
  peds?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: string;
  calorieSurplus?: number;
  proteinPerKg?: number;
  labMrvMultiplier?: number;
  isWeightCut?: boolean;
  recoveryMult?: number;
}): number {
  return computeSsWeeklyBudget({
    level: input.level,
    peds: input.peds,
    pedDoses: input.pedDoses,
    courseIntensity: input.courseIntensity,
    isWeightCut: input.isWeightCut,
    labMrvMultiplier: input.labMrvMultiplier,
    calorieSurplus: input.calorieSurplus,
    proteinPerKg: input.proteinPerKg,
    recoveryMult: input.recoveryMult,
  });
}

// Доменные name/group/pattern/technique живут в pool (SS_EX_META/SS_TECHNIQUE):
// дубли здесь были мёртвым кодом и давали вторую, «тихую» карту для дрейфа.
export function buildStrengthSportPlan(input: StrengthSportInput): StrengthSportPlan {
  const weeks = clampWeeks(input.weeks);
  const daysPerWeek = clampDays(input.daysPerWeek);
  const level = (input.level as string) || 'intermediate';
  const mode = input.mode || 'weightlifting';
  const goal = input.goal || 'strength';
  // Единая семантика спецснарядов (pool + builder): 'other' и legacy-алиасы.
  const hasSpecEquip = hasSpecialtyEquipment(input.equipment);
  // PRO-гейты (Nov 2026): готовность новичка, masters, женский скрининг.
  const readiness =
    mode === 'weightlifting' && level === 'beginner'
      ? assessBeginnerReadiness((input as any).beginnerReadiness)
      : undefined;
  const masters = mastersInfo(input.age, input.sex);
  // Женский модуль работает и без заполненного чек-листа: общие подсказки
  // (фазы — индивидуально, ферритин, контрацепция) нужны каждой.
  const female = input.sex === 'female' ? femaleScreen(((input as any).femaleScreen as any) || ({} as any)) : null;
  // Фазовый режим — только по календарю пользователя и только при включении.
  const phasePlan = femalePhasePlan(input, (input as any).startDate, weeks);
  const phaseWeeks = new Set(phasePlan.weeks);

  // pattern — PRO: учитываем goal и equipment
  let pattern: StrengthSportPattern | undefined = input.patternId
    ? getStrengthSportPattern(input.patternId)
    : undefined;
  if (!pattern || pattern.sessionsPerRotation !== daysPerWeek || pattern.mode !== mode) {
    pattern = recommendStrengthSportPattern(mode, daysPerWeek, level, goal, input.equipment);
  }

  const outsideMetrics = computeOutsideMetrics(input.outsideLoad as OutsideLoad);
  let recoveryMult = computeRecMult({
    bodyFat: input.bodyFat,
    leanMass: input.leanMass,
    hrvMs: input.hrvMs,
    sleepHours: input.sleepHours,
    stressLevel: input.stressLevel,
  });
  // P1 / Волна 2A (TP-B-12): HRV EWMA — только из снимка входа `hrvHistory`
  // (builder не читает хранилище: worker = sync, hash входа детерминирован).
  let hrvHistoryNote: string | null = null;
  try {
    const rawHrv: unknown = input.hrvHistory;
    const vals = Array.isArray(rawHrv)
      ? rawHrv.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
      : [];
    if (vals.length >= 7) {
      const rep = hrvReport(vals);
      if (rep) {
        recoveryMult = Math.round(recoveryMult * rep.readinessMult * 100) / 100;
        hrvHistoryNote = `HRV-история (${vals.length} значений) → readiness ×${rep.readinessMult.toFixed(2)} (recovery ×${recoveryMult.toFixed(2)})`;
      }
    }
  } catch {}
  const nutritionMult = computeNutMult({ calorieSurplus: input.calorieSurplus, proteinPerKg: input.proteinPerKg });
  const outsideMult = outsideVolumeMultiplier(input.outsideLoad as OutsideLoad) || 1;
  // P0-4 весогонка (лайт): строим протокол если передан weightCutKg / weightCutProtocolSS
  const wcProtoInput: any = (input as any).weightCutProtocolSS || (input as any).weightCutProtocol || null;
  const wcLossKg: number | null = typeof (input as any).weightCutKg === 'number' ? (input as any).weightCutKg : null;
  const wcProto: any =
    wcProtoInput ||
    (wcLossKg
      ? buildWeightCutProtocolSS(wcLossKg, {
          startWeightKg: (input as any).bodyweight,
          discipline: mode,
        } as any)
      : null);
  const isWeightCut = !!wcProto;
  // P0 fix double count: weeklyBudget — базовый без ACWR/outside/VBT (сравниваем фактические сеты после редукции с базой)
  const acwrMult =
    input.acwr?.zone === 'dangerous'
      ? 0.6
      : input.acwr?.zone === 'caution'
        ? 0.85
        : input.acwr?.zone === 'undertrained'
          ? 1.1
          : 1;
  const vbtMult = (input as any).velocityLossPct > 20 ? 0.9 : 1;
  // Masters: объёмного множителя «% от молодых» в литературе нет, поэтому это
  // ПАРАМЕТР пользователя (0-20%); при 0 бюджет не меняется.
  const mastersVolPct = Math.max(0, Math.min(20, Math.round(Number((input as any).mastersVolumePct) || 0)));
  const weeklyBudget = Math.round(
    computeBudget({
      level,
      peds: input.peds,
      pedDoses: input.pedDoses as any,
      courseIntensity: input.courseIntensity as any,
      calorieSurplus: input.calorieSurplus,
      proteinPerKg: input.proteinPerKg,
      labMrvMultiplier: input.labMrvMultiplier,
      isWeightCut,
      recoveryMult,
    }),
  );
  // P0-5 frequencyPenalty — если outside high + 5× зал, форсим 3×
  // Rolling 3/1 даёт 6 сессий/нед при слайдере 3×, поэтому штраф считаем по
  // фактической частоте, а не по daysPerWeek.
  const actualWeeklySessions =
    pattern.rotationDays < 7 ? Math.ceil((pattern.sessionsPerRotation * 7) / pattern.rotationDays) : daysPerWeek;
  const frequencyPenaltyTriggered =
    outsideFrequencyPenalty(input.outsideLoad as OutsideLoad) === 1 && actualWeeklySessions >= 4;
  let effectiveDaysPerWeek = daysPerWeek;
  // Masters: часы/нед (6-10 для 35-59, 4-7 для 60+) ограничивают число сессий
  // при средней длительности ~2 ч. Частотный кап ниже всё равно приоритетнее.
  if (masters?.weeklyHoursRange) {
    const byHours = Math.max(2, Math.floor(masters.weeklyHoursRange[1] / 2));
    if (effectiveDaysPerWeek > byHours) effectiveDaysPerWeek = byHours;
  }
  if (frequencyPenaltyTriggered) {
    effectiveDaysPerWeek = 3;
  }
  let frequencyPenaltyApplied = false;
  // если форсим дни — пересобираем pattern с учётом WL low
  if (frequencyPenaltyTriggered) {
    // PRO: для WL outside low не форсим 3× (WL интерференция низкая) — только high
    const isWLLow = mode === 'weightlifting' && outsideMetrics?.interference === 'low';
    if (!isWLLow) {
      const forced = recommendStrengthSportPattern(mode, effectiveDaysPerWeek, level, goal, input.equipment);
      if (forced.sessionsPerRotation === effectiveDaysPerWeek) {
        pattern = forced;
        frequencyPenaltyApplied = effectiveDaysPerWeek < actualWeeklySessions || effectiveDaysPerWeek !== daysPerWeek;
      }
    } else {
      effectiveDaysPerWeek = daysPerWeek;
    }
  }
  // Masters: frequencyCap (IMWA/Huebner) — не только строка в rationale: план
  // не должен строиться на 6 днях, если ориентир 3. Ограничиваем частоту и берём
  // паттерн под неё; если паттерн всё же даст больше сессий — ниже честный warning.
  let mastersFrequencyNote: string | null = null;
  if (masters && effectiveDaysPerWeek > masters.frequencyCap) {
    const requested = effectiveDaysPerWeek;
    effectiveDaysPerWeek = masters.frequencyCap;
    const forced = recommendStrengthSportPattern(mode, effectiveDaysPerWeek, level, goal, input.equipment);
    if (forced.sessionsPerRotation === effectiveDaysPerWeek) pattern = forced;
    mastersFrequencyNote = `Masters ${masters.ageGroup}: частота ${requested}× → ${effectiveDaysPerWeek}× (cap ${masters.frequencyCap}/нед, IMWA/Huebner)`;
  }

  const weeksData: StrengthSportWeek[] = [];
  const rationale: string[] = [];
  let lastWeekDateTapered = false;
  const outerTaperWeeks = new Set<number>();
  if (mastersFrequencyNote) rationale.push(mastersFrequencyNote);
  rationale.push(`Режим: ${mode} · цель ${goal} · ${weeks} нед · ${pattern.name}`);
  if (outsideMetrics)
    rationale.push(
      `Вне зала: ${outsideMetrics.weeklyLoad} load → объём ×${outsideMetrics.volumeMultiplier} (интерференция ${outsideMetrics.interference})`,
    );
  rationale.push(
    `Recovery ×${recoveryMult.toFixed(2)} · Nutrition ×${nutritionMult.toFixed(2)} · Budget ${weeklyBudget} сетов/нед`,
  );
  if (hrvHistoryNote) rationale.push(hrvHistoryNote);
  if (Array.isArray((input as any).weakPoints) && (input as any).weakPoints.length)
    rationale.push(`Слабые лифты: ${(input as any).weakPoints.join(', ')} → объём ×1.15 на целевые`);
  const contestAny: any = (input as any).contest;
  if (contestAny?.events?.length) {
    rationale.push(
      `Контест: ${contestAny.events.map((e: any) => e.id).join(' + ')}${contestAny.name ? ` · ${contestAny.name}` : ''}`,
    );
    if (contestAny.events.some((e: any) => e.ladderWeights))
      rationale.push(`Лестница: веса по регламенту → прогрессия в плане`);
  }
  if (wcProto) {
    rationale.push(
      `Весогонка ТА: −${wcProto.targetLossKg}кг за ${wcProto.weeksOut}нед · вода ${wcProto.waterMode} · Na ${wcProto.sodiumMode} · угли ${wcProto.carbMode}`,
    );
    const nutW1 = weightCutNutritionForWeekSS(
      1,
      weeks,
      wcProto,
      (input as any).bodyweight || 80,
      (input as any).sex || 'male',
    );
    if (nutW1.kcal)
      rationale.push(
        `Питание W1: ${nutW1.kcal}ккал P${nutW1.proteinG}/C${nutW1.carbsG} · вода ${nutW1.waterMl}мл Na ${nutW1.sodiumMg}мг`,
      );
    rationale.push(weightCutRehydrationNotesSS(wcProto.targetLossKg)[0]);
    if (!rationale.some((r) => r.includes(WEIGHT_CUT_DISCLAIMER)))
      rationale.push(`⚠ Весогонка: ${WEIGHT_CUT_DISCLAIMER}`);
  }
  if (frequencyPenaltyApplied)
    rationale.push(
      `Частота скорректирована: внезальная высокая → зал ${actualWeeklySessions}× → ${effectiveDaysPerWeek}× (frequencyPenalty)`,
    );
  if (mode === 'strongman' || mode === 'weightlifting') {
    const cond0 = buildConditioningRationale(1, weeks, mode);
    if (cond0.length) rationale.push(`Кондиция: ${cond0.join(' | ')}`);
  }
  const checkinDeload = checkinScoreNeedsDeloadSS(input.checkinScore);
  const autoDeloadWeeksArr = (input as any).autoDeload === false ? [] : autoDeloadWeeks(weeks);
  // Строка про авто-разгрузку печатается ПОСЛЕ сборки недель — по фактическим
  // deload-неделям. Раньше печатался план 4/7/11, даже когда 7-я была пиком,
  // а 11-я — тейпером: rationale обещал разгрузку, которой в плане нет.
  // Planner PRO P1–P7: статические строки (математика ниже, по неделям)
  try {
    const proSex: any = (input as any).sex || 'male';
    const proBw: number = (input as any).bodyweight ?? 80;
    const proCls: string = (input as any).weightClass || weightClassFor(proBw, proSex);
    if (mode === 'strongman') rationale.push(weightClassLine(proBw, proCls, proSex));
    if ((input as any).rpeCap)
      rationale.push(`RPE-cap ${(input as any).rpeCap}: топ-сингл ≥cap → вес −2.5% (MyStrengthBook)`);
    if ((input as any).deadliftGrip === 'mixed')
      rationale.push('Хват становой: разнохват — на ≥85% см. предупреждение в технике (PMC8237209)');
    if ((input as any).blockModel === 'toro4')
      rationale.push('Block-модель Torokhtiy 4-фаз (3/3/3/1): тапер нед.10 ×0.65');
    else if ((input as any).blockModel === 'wave')
      rationale.push('Block-модель Wave/DUP: heavy/medium/light по неделям');
  } catch {
    /* rationale-only */
  }

  // auto-deload 4,7,11 для длительных циклов (StrongmanPlan) — кроме уже deload последней недели
  const autoDeloadSet = new Set(autoDeloadWeeksArr);
  // 2-дневный стронг (sm_2) не имеет event_day, а вся инъекция ивентов была
  // привязана к нему → план стронга без ивентов. Если в паттерне нет event_day,
  // ивенты ставим в deadlift_day (честная замена, а не «нет событий»).
  const patternHasEventDay = (pattern as StrengthSportPattern).schedule.some((s) => s.sessionTag === 'event_day');
  // TP-B-04 / TP-B-02: единый список слабых точек и исключений для selection/trace.
  const weakAll: string[] = [
    ...((Array.isArray((input as any).weakPoints) ? (input as any).weakPoints : []) as string[]),
    ...((Array.isArray((input as any).smWeakPoints) ? (input as any).smWeakPoints : []) as string[]),
    ...((Array.isArray((input as any).weakPointsSM) ? (input as any).weakPointsSM : []) as string[]),
  ].map((x) => String(x));
  const excludedSetLower = new Set(
    (input.excludedExercises || [])
      .map((s) =>
        String(s ?? '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean),
  );
  // P0 (ревью 2026-12-22): единый профиль-гейт builder — контест-инъекции и cond_day
  // не возвращают упражнения, запрещённые травмой/мобильностью/инвентарём/исключениями.
  const builderGateProfile = {
    excludedExercises: input.excludedExercises,
    injuries: input.injuries as any,
    mobilityRestrictions: input.mobilityRestrictions,
    equipment: input.equipment,
  };
  const isSafeForProfile = (id: string) => evaluateExerciseSafetyForProfile(id, builderGateProfile).allowed;
  // Для добивки/свипа сессий: equipment-фильтр пула осознанно ослабляется (волна 15), поэтому
  // жёсткий safety-свип проверяет исключения/травму/мобильность, а оборудование — для инъекций.
  const builderHardGateProfile = {
    excludedExercises: input.excludedExercises,
    injuries: input.injuries as any,
    mobilityRestrictions: input.mobilityRestrictions,
  };
  const isHardSafeForProfile = (id: string) => evaluateExerciseSafetyForProfile(id, builderHardGateProfile).allowed;
  const durationCapRaw = Number((input as any).sessionDurationCapMin);
  const durationCapMin = Number.isFinite(durationCapRaw) && durationCapRaw > 0 ? Math.round(durationCapRaw) : null;
  const capWarnings: string[] = [];
  const traceWeeks: StrengthSportDecisionTraceWeek[] = [];
  const traceSelections: StrengthSportDecisionTraceSelection[] = [];
  const recentByWeek: Record<number, string[]> = {};
  let previousSessionIds: string[] = [];
  // Planner PRO P7-opener: настоящий сингл 90% — только при явном openerSingles===true
  // (конструктор включает; движок без флага байт-в-байт, старые тесты целы).
  const openerOn = (input as any).openerSingles === true && mode === 'strongman' && !!(input as any).competitionDate;
  let openerDone = false;
  let openerExName = '';
  // Фаза недели считается одной функцией для текущей и следующей недели: нужно,
  // чтобы авто-разгрузка не вставала прямо перед штатной делод-неделей. Иначе
  // 8-недельный план заканчивался ДВУМЯ разгрузками подряд (нед 7 и 8).
  const phaseAt = (ww: number) =>
    (input.competitionDate && (input as any).startDate
      ? phaseForDate(ww, weeks, goal, input.competitionDate, (input as any).startDate, mode)
      : phaseForWeek(ww, weeks, goal, mode)) as any;
  // Волна объёма: амплитуда задаётся пользователем (volumeWavePct), а не «наукой».
  // Паттерн высокой/базовой/низкой недели: +A / 0 / −A (средний объём сохраняется).
  // Индекс недели сдвигается ТОЛЬКО при фактическом применении (см. конец недели):
  // неделя, ставшая дата-/Winwood-тейпером, не должна съедать шаг волны.
  const waveAmp = clampVolumeWaveAmp((input as any).volumeWavePct);
  const waveLimits: VolumeWaveLimits = {
    // P0-1: ПЭД-контекст не расширяет лимиты сессии (onCourse не передаётся).
    perExerciseCap: sessionLimitsFor(level, input.trainingYears).perExerciseCap,
    maxSetsPerSession: sessionLimitsFor(level, input.trainingYears).maxSets,
    maxWeekSets: weeklyBudget,
  };
  // Область волны: вся неделя / только классика / только аксессуары.
  const waveScope: VolumeScope =
    (input as any).volumeWaveScope === 'classics'
      ? 'classics'
      : (input as any).volumeWaveScope === 'accessories'
        ? 'accessories'
        : 'all';
  // По-лифтовая волна (если задана): у каждого семейства своя амплитуда.
  const byLiftCfg: Record<string, unknown> | null = (input as any).volumeWaveByLift || null;
  const hasByLift = !!byLiftCfg && ['snatch', 'cleanJerk', 'squat', 'pull'].some((k) => Number(byLiftCfg[k]) > 0);
  const byLiftReport: Array<{
    week: number;
    before: number;
    after: number;
    families: Array<{ family: string; factor: number; before: number; after: number }>;
  }> = [];
  let waveWeekIdx = 0;
  const volumeReport: Array<VolumePipelineResult & { week: number }> = [];
  const deepWeeks: number[] = [];
  for (let w = 1; w <= weeks; w++) {
    const rawPhase = phaseAt(w);
    const nextPhase = w < weeks ? phaseAt(w + 1) : rawPhase;
    const isAutoDeload =
      autoDeloadSet.has(w) && rawPhase !== 'deload' && rawPhase !== 'peaking' && nextPhase !== 'deload';
    // W1B: чек-ин ≤2 — самостоятельный безопасный делод 1-й недели, независимо от autoDeload
    // (раньше при autoDeload=true совпадал с обычным планом/контролем).
    const isCheckinDeload = checkinDeload && w === 1 && rawPhase !== 'deload' && rawPhase !== 'peaking';
    const phase = isAutoDeload || isCheckinDeload ? ('deload' as any) : rawPhase;
    const deload = phase === 'deload' || isAutoDeload || isCheckinDeload;
    // taperWeeks: UI предлагает 1/2; >2 считаем двухнедельным хвостом (без W-3).
    const taperWeeksOuter = clampTaperWeeks((input as any).taperWeeks ?? (goal === 'peaking' ? 1 : 0));
    const isTaperWeek =
      taperWeeksOuter > 0 &&
      w > weeks - taperWeeksOuter &&
      (goal === 'peaking' || phase === 'peaking' || phase === 'deload');
    const waveWorking = !deload && !isTaperWeek;
    previousSessionIds = [];
    recentByWeek[w] = [];
    let weekTaperTrace: { kind: string; preset?: string } | undefined;
    let weekVolumeTrace: StrengthSportDecisionTraceWeek['volume'] | undefined;
    const sessions: StrengthSportSession[] = [];
    let weekHadTaper = false;
    // PRO: поддержка rolling (rotationDays 4) → modulo, иначе 7
    for (let d = 0; d < 7; d++) {
      // Rolling 3/1: цикл считается от АБСОЛЮТНОГО дня плана, а не от дня недели,
      // иначе каждый понедельник цикл начинается заново и 3+1 превращается в 6 подряд.
      const rollingDay = (w - 1) * 7 + d;
      const slot = (pattern as StrengthSportPattern).schedule[
        rollingDay % (pattern as StrengthSportPattern).rotationDays
      ];
      if (!slot || slot.kind !== 'тренировка') continue;
      const tag = slot.sessionTag || 'strength_day';
      const character = slot.character as any;
      const poolIds = POOL_BY_TAG[tag] || POOL_BY_TAG.strength_day;
      let pool = filterPool(poolIds, input);
      // Если готовность оценена и полные движения ещё не готовы — классика не ставится,
      // остаются power/hang-варианты (IWF L1 Units 10-12).
      if (readiness && readiness.assessed && !readiness.unlocked) {
        pool = pool.filter((eid: string) => eid !== 'snatch' && eid !== 'clean_and_jerk');
      }
      const primaryCount = tag === 'event_day' ? 3 : tag === 'technique_day' ? 3 : 2;
      const accessoryCount = tag === 'event_day' ? 1 : 2;
      const total = primaryCount + accessoryCount;
      const contestForSelection: any = (input as any).contest;
      const contestIdsForSelection =
        mode === 'strongman' && Array.isArray(contestForSelection?.events)
          ? contestForSelection.events
              .map((e: any) => e?.id)
              .filter((id: unknown): id is string => typeof id === 'string')
          : undefined;
      const selRes = selectExercisesForSlot({
        pool,
        count: total,
        tag,
        week: w,
        day: d + 1,
        mode,
        level,
        focus: (input as any).focus ?? null,
        weakPoints: weakAll,
        favoriteExercises: input.favoriteExercises || [],
        excludedExercises: input.excludedExercises || [],
        contestEvents: contestIdsForSelection,
        recentIdsByWeek: recentByWeek,
        previousDayIds: previousSessionIds,
      });
      let chosen = selRes.chosen.slice();
      if (chosen.length < total) {
        for (const id of pool) {
          if (chosen.length >= total) break;
          if (!chosen.includes(id) && !excludedSetLower.has(id.toLowerCase())) chosen.push(id);
        }
      }
      // C2: strongman event_day — гарантируем medley 2+1 (2 carries + 1 stone) как требует PRO
      // Contest Packet PRO: приоритизируем ивенты из заявленного контеста поверх generic
      const contest: any = (input as any).contest;
      const isEventCapableDay =
        tag === 'event_day' || (mode === 'strongman' && !patternHasEventDay && tag === 'deadlift_day');
      if (isEventCapableDay && mode === 'strongman' && Array.isArray(contest?.events) && contest.events.length) {
        const contestIds = contest.events
          .map((e: any) => e.id)
          .filter((id: string) => typeof id === 'string' && isSafeForProfile(id));
        // вставляем контентовые carries приоритетно
        const isStoneContest = (id: string) =>
          [
            'atlas_stone_load',
            'atlas_stone_over_bar',
            'natural_stone_shoulder',
            'stone_lift',
            'sandbag_shoulder',
            'sandbag_load',
            'sandbag_over_bar',
            'keg_toss',
            'keg_over_bar',
            'keg_load',
            'circus_db_medley',
          ].includes(id);
        const missingCarryContest = contestIds.filter(
          (id: string) =>
            isCarryEvent(id) && !chosen.includes(id) && (pool.includes(id) || (hasSpecEquip && EVENT_META[id])),
        );
        for (const cid of missingCarryContest.slice(0, 2)) {
          // заменяем generic carry на contest carry если нужно
          const contestCarriesInChosen = chosen.filter((id) => contestIds.includes(id) && isCarryEvent(id)).length;
          if (contestCarriesInChosen >= 1 && missingCarryContest.length === 1) {
            // уже есть 1 contest carry, второй может быть generic — заменяем generic
            const genericCarryIdx = chosen.findIndex((id) => isCarryEvent(id) && !contestIds.includes(id));
            if (genericCarryIdx >= 0) {
              chosen[genericCarryIdx] = cid;
              continue;
            }
            if (chosen.filter(isCarryEvent).length >= 2) break;
          } else if (chosen.filter(isCarryEvent).length >= 2) {
            const genericIdx2 = chosen.findIndex((id) => isCarryEvent(id) && !contestIds.includes(id));
            if (genericIdx2 >= 0) {
              chosen[genericIdx2] = cid;
              continue;
            } else break;
          }
          const targetIdx = chosen.findIndex((id) => !isCarryEvent(id) && !isStoneContest(id));
          if (targetIdx >= 0 && pool.includes(cid)) chosen[targetIdx] = cid;
          else if (!chosen.includes(cid) && chosen.length < total) chosen.push(cid);
          else if (!chosen.includes(cid)) {
            const genIdx = chosen.findIndex((id) => isCarryEvent(id) && !contestIds.includes(id));
            if (genIdx >= 0) chosen[genIdx] = cid;
            else chosen[chosen.length - 1] = cid;
          }
        }
        const missingStoneContest = contestIds.filter(
          (id: string) => isStoneContest(id) && !chosen.includes(id) && (hasSpecEquip || pool.includes(id)),
        );
        for (const cid of missingStoneContest.slice(0, 1)) {
          const hasContestStone = chosen.some((id) => contestIds.includes(id) && isStoneContest(id));
          if (hasContestStone) break;
          if (
            chosen.some(isStoneContest) &&
            !contestIds.some((id: string) => isStoneContest(id) && chosen.includes(id))
          ) {
            const genericStoneIdx = chosen.findIndex((id) => isStoneContest(id) && !contestIds.includes(id));
            if (genericStoneIdx >= 0) {
              chosen[genericStoneIdx] = cid;
              continue;
            }
          } else if (chosen.some(isStoneContest)) break;
          if (!chosen.includes(cid) && (pool.includes(cid) || (hasSpecEquip && EVENT_META[cid]))) {
            const pushIdx = chosen.findIndex((id) =>
              [
                'tire_flip',
                'sled_push_sprint',
                'car_deadlift_18',
                'car_deadlift_side',
                'axle_press',
                'viking_press',
              ].includes(id),
            );
            if (pushIdx >= 0) chosen[pushIdx] = cid;
            else if (chosen.length < total) chosen.push(cid);
            else {
              const gIdx = chosen.findIndex((id) => isStoneContest(id) && !contestIds.includes(id));
              if (gIdx >= 0) chosen[gIdx] = cid;
              else chosen[chosen.length - 1] = cid;
            }
          }
        }
        // если контест содержит специфичный overhead/drag — дублируем на event_day как частоту
        const overheadContest = contestIds.filter(
          (id: string) =>
            ['log_press', 'axle_press', 'viking_press', 'circus_db_press', 'circus_db_medley'].includes(id) &&
            !chosen.includes(id),
        );
        if (overheadContest.length && chosen.length < total) {
          // оставляем как есть — overhead вынесется в overhead_day отдельно
        }
      }
      if (isEventCapableDay && mode === 'strongman' && (!contest || !contest.events?.length)) {
        const isStoneId = (id: string) =>
          [
            'atlas_stone_load',
            'atlas_stone_over_bar',
            'natural_stone_shoulder',
            'sandbag_load',
            'sandbag_over_bar',
            'stone_lift',
            'sandbag_shoulder',
            'keg_toss',
            'keg_over_bar',
          ].includes(id);
        const carriesInChosen = chosen.filter((id) => isCarryEvent(id));
        if (carriesInChosen.length < 2) {
          const carryPool = pool.filter((id) => isCarryEvent(id) && !chosen.includes(id));
          if (carryPool.length) {
            const replaceIdx = chosen.findIndex((id) => !isCarryEvent(id) && !isStoneId(id));
            if (replaceIdx >= 0) chosen[replaceIdx] = carryPool[0];
            else if (chosen.length < total) chosen.push(carryPool[0]);
            else chosen[chosen.length - 1] = carryPool[0];
          }
        }
        const stonesInChosen = chosen.filter((id) => isStoneId(id));
        if (stonesInChosen.length === 0) {
          const stonePool = pool.filter((id) => isStoneId(id) && !chosen.includes(id));
          if (stonePool.length) {
            const pushIdx = chosen.findIndex((id) =>
              [
                'tire_flip',
                'sled_push_sprint',
                'car_deadlift_18',
                'car_deadlift_side',
                'axle_press',
                'viking_press',
              ].includes(id),
            );
            if (pushIdx >= 0) chosen[pushIdx] = stonePool[0];
          }
        }
      }
      // overhead_day: инъекция контентового пресса
      if (tag === 'overhead_day' && mode === 'strongman' && Array.isArray(contest?.events)) {
        const pressContest = contest.events
          .map((e: any) => e.id)
          .filter((id: string) =>
            ['log_press', 'axle_press', 'viking_press', 'circus_db_press', 'circus_db_medley'].includes(id),
          );
        for (const pid of pressContest) {
          if (!chosen.includes(pid) && pool.includes(pid)) {
            const repIdx = chosen.findIndex(
              (id) =>
                !['log_press', 'axle_press', 'viking_press', 'circus_db_press', 'circus_db_medley'].includes(id) &&
                id !== pid,
            );
            if (repIdx >= 0) chosen[repIdx] = pid;
            else if (chosen.length < total) chosen.push(pid);
          }
        }
      }
      // deadlift_day: контестовый конэн/трак/дедлифт
      if (tag === 'deadlift_day' && mode === 'strongman' && Array.isArray(contest?.events)) {
        const dlContest = contest.events
          .map((e: any) => e.id)
          .filter(
            (id: string) =>
              [
                'deadlift',
                'deadlift_max',
                'axle_deadlift',
                'car_deadlift_18',
                'car_deadlift_side',
                'conan_wheel',
                'truck_pull',
                'shield_carry',
              ].includes(id) && isSafeForProfile(id),
          );
        for (const did of dlContest) {
          if (!chosen.includes(did) && (pool.includes(did) || (hasSpecEquip && EVENT_META[did]))) {
            const repIdx = chosen.findIndex(
              (id) =>
                ![
                  'deadlift',
                  'sumo_dl',
                  'axle_deadlift',
                  'car_deadlift_18',
                  'car_deadlift_side',
                  'deadlift_max',
                  'rdl',
                ].includes(id),
            );
            if (repIdx >= 0 && chosen.length >= total) chosen[repIdx] = did;
            else if (chosen.length < total) chosen.push(did);
          }
        }
      }
      // TP-B-02 / P0 (ревью): после всех инъекций (контест/medley/кондиция) в сессии
      // остаются только упражнения, разрешённые профилем по безопасности (исключения/
      // травма/мобильность). Оборудование инъекций уже проверено isSafeForProfile; для
      // добора из pool действует его штатный equipment-фолбэк (волна 15, непустые сессии).
      chosen = chosen.filter((id) => isHardSafeForProfile(id));
      if (chosen.length < total) {
        for (const id of pool) {
          if (chosen.length >= total) break;
          if (!chosen.includes(id) && isHardSafeForProfile(id)) chosen.push(id);
        }
      }
      // Дата сессии (если задан startDate) — для per-session тейпера, а не по началу недели.
      const startDateAny: string | undefined = (input as any).startDate;
      const compDateAny: string | undefined = (input as any).competitionDate;
      const sessionDate = sessionDateFor(startDateAny, w, d + 1);
      const sessionDaysOut = compDateAny && sessionDate ? daysUntil(compDateAny, sessionDate) : null;
      const exercises: StrengthSportExercise[] = [];
      for (let idx = 0; idx < chosen.length; idx++) {
        const id = chosen[idx];
        const meta = getExerciseMeta(id) || { name: id, group: 'legs', pattern: 'unknown', equipment: 'barbell' };
        const isPrimary = idx < primaryCount;
        const taperWeeks = clampTaperWeeks((input as any).taperWeeks ?? (goal === 'peaking' ? 1 : 0));
        const taper =
          taperWeeks > 0 && w > weeks - taperWeeks && (goal === 'peaking' || phase === 'peaking' || phase === 'deload');
        const built = buildExerciseSets(id, tag, phase, input, isPrimary, w);
        // P0-4 весогонка — режем объём в taper/fight_week
        if (wcProto) {
          const wcm = weightCutVolumeMultiplierSS(w, weeks, wcProto);
          if (wcm < 1) built.sets = Math.max(id === 'tire_flip' ? 1 : 2, Math.round(built.sets * wcm));
        }
        // P3 taper vs deload — taper Winwood precise, deload классика
        // Если контест указан — применяем per-event cessation: проверяем daysOut для этого ивента
        // compDateAny/startDateAny/sessionDaysOut — вычислены на день выше.
        let finalSets = built.sets;
        let finalWeight = built.weight;
        let finalRir = built.rir;
        const minSets = id === 'tire_flip' ? 1 : 2;
        // Winwood precise SM + Pritchard WL taper (10-14д, vol -40% int 88-92%)
        let winwoodTaper: any = null;
        // Датированный тейпер (cessation каждой сессии + Winwood) — приоритетнее
        // внешнего `taperWeeks`: он точнее (per-event дни до старта), а внешний
        // остаётся для планов БЕЗ competitionDate. Раньше результат дат-тейпера
        // затирался цепочкой `else if (taper …)` ниже — per-event cessation был
        // фактически мёртв (неделя старта получала внешний ×0.92 вместо ×0.50).
        let dateTapered = false;
        // Делод-неделя не получает дат-тейпер (как dateTaperForWeek в цикле):
        // на ней работает внешний taperWeeks-план (WL/Winwood/toro4), либо
        // обычный делод, если тейпера нет. Правила — в едином резолвере
        // resolveSessionDateTaper (общий с cycle-to-plan: пол +1 д, WL technique,
        // cessation до need, Winwood/WL_TAPER с toro4-last ×0.65/×0.65).
        const dateTaper = resolveSessionDateTaper({
          daysOut: sessionDaysOut,
          id,
          mode,
          sex: (input as any).sex,
          blockModel: (input as any).blockModel,
          phaseDeload: phase === 'deload',
        });
        // Дата-/Winwood-тейпер фиксируем в decisionTrace (фактический вид тейпера).
        if (dateTaper.kind !== 'none') {
          weekTaperTrace = { kind: dateTaper.kind };
        }
        if (dateTaper.kind === 'technique') {
          // 0-1 день до старта: только техника (модель приложения, не IWF-норма).
          finalSets = Math.max(1, Math.round(built.sets * (dateTaper.volumeMult ?? 1)));
          finalWeight = Math.round((built.weight * dateTaper.weightMult) / 2.5) * 2.5;
          finalRir = dateTaper.rir ?? 4;
          dateTapered = true;
        } else if (dateTaper.kind === 'cessation') {
          finalSets = Math.max(minSets, Math.round(built.sets * (dateTaper.volumeMult ?? 1)));
          finalWeight = Math.round((built.weight * dateTaper.weightMult) / 2.5) * 2.5;
          finalRir = dateTaper.rir ?? built.rir;
          dateTapered = true;
        } else if (dateTaper.kind === 'winwood') {
          winwoodTaper = dateTaper.plan;
        }
        if (dateTapered || winwoodTaper) {
          weekHadTaper = true;
          if (w === weeks) lastWeekDateTapered = true;
        }
        if (winwoodTaper) {
          finalSets = Math.max(minSets, Math.round(built.sets * winwoodTaper.volumeMult));
          finalWeight = Math.round((built.weight * winwoodTaper.intensityPctMult) / 2.5) * 2.5;
          finalRir = winwoodTaper.assistance === 'none' ? 3 : winwoodTaper.assistance === 'reduced' ? 2 : built.rir;
        } else if (dateTapered) {
          /* дат-тейпер уже применил свои значения — не затираем внешним */
        } else if (taper) {
          // Внешний тейпер (включая финальную делод+тейпер неделю) — те же
          // множители, что rationale/resolveTaperPlan:
          // ТА W-1 0.60/0.90, W-2 0.70/0.92; стронг W-1 0.45/0.50, W-2 0.55/0.75;
          // toro4 W-1 0.65/0.65.
          // В trace не дублируем: explanations восстанавливает WL_TAPER/Winwood формулу.
          const weekFromEnd = weeks - w + 1;
          const taperPlan = resolveTaperPlan(mode, weekFromEnd, (input as any).blockModel);
          outerTaperWeeks.add(w);
          finalSets = Math.max(minSets, Math.round(built.sets * taperPlan.volumeMult));
          finalWeight = Math.round((built.weight * taperPlan.intensityPctMult) / 2.5) * 2.5;
          finalRir = taperPlan.assistance === 'none' ? 3 : taperPlan.assistance === 'reduced' ? 2 : built.rir;
        } else if (deload) {
          finalSets = Math.max(minSets, Math.round(built.sets * 0.6));
          finalWeight = Math.round((built.weight * 0.6) / 2.5) * 2.5;
          finalRir = 4;
        }
        // Contest weight progression: если контест задал вес для этого ивента — подгоняем прогрессию к нему
        if (contest?.events?.length) {
          const ce = contest.events.find((e: any) => e.id === id);
          // Вес машины/снаряда (тяга грузовика 5000 кг, сани, покрышка) — не рабочий
          // вес атлета: раньше он подставлялся в план как назначение. Потолок 4×BW
          // (Winwood: йок 3-4×BW) страхует от абсурдной заявки, но не режет реальный
          // снаряд; цель рампы дополнительно ограничена 115% ПМ этого движения, чтобы
          // «прогрессия к заявке» не назначала вес выше максимума.
          if (ce?.weight && ce.weight > 0 && !isVehicleWeightEvent(id)) {
            const progress = weeks > 1 ? (w - 1) / (weeks - 1) : 1;
            const pmCap = basePmFor(id, input.workMax || {}) * variantPmFactor(id) * 1.15;
            const targetW = Math.min(ce.weight, ((input as any).bodyweight || 80) * 4, pmCap);
            const startW = Math.round((targetW * 0.85) / 2.5) * 2.5;
            const contestW = Math.round((startW + (targetW - startW) * progress) / 2.5) * 2.5;
            // Дат-тейпер/тейпер уже срезали вес — контест-рампа их не перебивает.
            if (!deload && !winwoodTaper && !dateTapered && !taper) {
              finalWeight = Math.min(contestW, Math.max(finalWeight, contestW * 0.85));
            }
            if (winwoodTaper && winwoodTaper.weekFromEnd === 1) finalWeight = Math.min(finalWeight, targetW * 0.55);
          }
          if (ce?.distanceM && isCarryEvent(id)) {
            // дистанция контеста фиксирует workSets дистанцию
          }
          if (
            ce?.ladderWeights &&
            ['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder'].includes(id)
          ) {
            // ladder веса зададут attempt engine отдельно, тут не трогаем
          }
        }
        const workSets: StrengthSportSet[] = built.workSets.slice(0, finalSets).map((s) => {
          const ns: any = { ...s, weight: finalWeight, rir: finalRir };
          // Planner PRO P2: RPE-cap — только топ-синглы primary (RIR≤1), submax не трогаем
          try {
            const cap = Number((input as any).rpeCap);
            const r = Number((ns as any).rpe ?? 10 - finalRir);
            if (Number.isFinite(cap) && cap > 0 && isPrimary && finalRir <= 1 && r >= cap) {
              const cut = applyRpeCap(ns.weight, r, cap);
              if (cut.cut) {
                ns.weight = cut.weight;
                (ns as any).rpeCapped = true;
              }
            }
          } catch {
            /* no-op */
          }
          // D3 deload: дистанция у carries ×0.5, камни ×0.7
          if (deload && isCarryEvent(id) && ns.distanceM) ns.distanceM = Math.max(10, Math.round(ns.distanceM * 0.5));
          if (
            deload &&
            [
              'atlas_stone_load',
              'atlas_stone_over_bar',
              'sandbag_load',
              'sandbag_over_bar',
              'stone_lift',
              'natural_stone_shoulder',
            ].includes(id)
          )
            ns.reps = Math.max(1, Math.round(ns.reps * 0.7));
          // Winwood cessated — дистанция тоже срезана
          if (winwoodTaper && winwoodTaper.weekFromEnd === 1 && isCarryEvent(id) && ns.distanceM)
            ns.distanceM = Math.max(10, Math.round(ns.distanceM * 0.6));
          return ns;
        });
        const gentle = gentleFactor(id, input.injuries as any);
        let techniqueNote: string | undefined = (meta as any).technique || undefined;
        // Planner PRO P3: cue камня + viking-гейт + mixed-предупреждение (строки, не математика)
        try {
          if (isStoneProId(id)) techniqueNote = techniqueNote ? `${techniqueNote} · ${STONE_ARMS_CUE}` : STONE_ARMS_CUE;
          if (id === 'viking_press')
            techniqueNote = techniqueNote ? `${techniqueNote} · ${VIKING_GATE_NOTE}` : VIKING_GATE_NOTE;
          if (isDeadliftProId(id) && (input as any).deadliftGrip) {
            const gw = deadliftGripWarning((input as any).deadliftGrip, pctFor(phase, goal));
            if (gw) techniqueNote = techniqueNote ? `${techniqueNote} · ⚠ ${gw}` : `⚠ ${gw}`;
          }
        } catch {
          /* no-op */
        }
        // Снаряд: вес покрышки/саней — отдельное поле. Если оно задано, вес в
        // плане — % от снаряда (модель прогрессии), а не масса снаряда; если нет —
        // это прокси сопротивления, и об этом честно сказано в заметке.
        const implementKg =
          id === 'tire_flip'
            ? Number((input.workMax as any)?.tire) || 0
            : id.startsWith('sled')
              ? Number((input.workMax as any)?.sled) || 0
              : 0;
        if (id === 'tire_flip' || id.startsWith('sled')) {
          const note = implementKg
            ? `снаряд ${implementKg} кг · вес ниже — % от снаряда (прогрессия), не масса`
            : id === 'tire_flip'
              ? 'вес — прокси сопротивления; укажите вес покрышки в ПМ'
              : 'вес — прокси сопротивления; укажите вес саней в ПМ';
          techniqueNote = techniqueNote ? `${techniqueNote} · ${note}` : note;
        }
        if (!hasSpecEquip && isStrong(id)) {
          const coeff = (STRONG_FALLBACK_COEFF as any)[id];
          if (coeff && coeff !== 1 && coeff < 0.86) {
            const fallbackNote = `(замена: вес ×${coeff} без снаряда)`;
            techniqueNote = techniqueNote ? `${techniqueNote} · ${fallbackNote}` : fallbackNote;
          }
        }
        // Strongman event distances: добавить в заметку дистанцию/время (и контестную если есть)
        if (isCarryEvent(id)) {
          const dm = (workSets[0] as any)?.distanceM;
          const tc = (workSets[0] as any)?.timeCapS;
          const ce2 = contest?.events?.find((e: any) => e.id === id);
          const dmContest = ce2?.distanceM;
          const tcContest = ce2?.timeCapS;
          const dmFinal = dmContest ?? dm;
          const tcFinal = tcContest ?? tc;
          if (dmFinal) {
            const carryNote = `${dmFinal}м${tcFinal ? ` cap ${tcFinal}с` : ''}${dmContest ? ' (контест)' : ''}`;
            techniqueNote = techniqueNote ? `${techniqueNote} · ${carryNote}` : carryNote;
          } else if (dm) {
            const carryNote = `${dm}м${tc ? ` cap ${tc}с` : ''}`;
            techniqueNote = techniqueNote ? `${techniqueNote} · ${carryNote}` : carryNote;
          }
          // синхронизируем workSets с контестной дистанцией/капом
          if (dmContest || tcContest)
            workSets.forEach((ws: any) => {
              if (dmContest) ws.distanceM = dmContest;
              if (tcContest) ws.timeCapS = tcContest;
            });
        }
        // Платформа для stones + разворот
        if (
          [
            'atlas_stone_load',
            'atlas_stone_over_bar',
            'sandbag_over_bar',
            'keg_over_bar',
            'natural_stone_shoulder',
            'sandbag_load',
            'keg_load',
          ].includes(id)
        ) {
          const ceStone = contest?.events?.find((e: any) => e.id === id);
          if (ceStone?.heightCm) {
            const hNote = `платформа ${ceStone.heightCm}см`;
            techniqueNote = techniqueNote ? `${techniqueNote} · ${hNote}` : hNote;
          }
          if (ceStone?.turn) {
            const tNote = `разворот 180°`;
            techniqueNote = techniqueNote ? `${techniqueNote} · ${tNote}` : tNote;
          }
        }
        if (isCarryEvent(id)) {
          const ceCarry = contest?.events?.find((e: any) => e.id === id);
          if (ceCarry?.turn) {
            const tNote = `разворот 180°`;
            if (!techniqueNote?.includes('разворот'))
              techniqueNote = techniqueNote ? `${techniqueNote} · ${tNote}` : tNote;
          }
        }
        // medley hint for event_day with multiple carries
        // Покрышка фиксированной массы: снаряд не «прогрессируется» процентами —
        // все подходы на массе покрышки, прогрессия идёт повторами/сетами.
        if (id === 'tire_flip' && (input as any).tireFixedMass && Number((input.workMax as any)?.tire) > 0) {
          finalWeight = Number((input.workMax as any).tire);
          // workSets уже собраны с прогрессией — переписываем веса на массу снаряда.
          for (const ws of workSets) ws.weight = finalWeight;
          techniqueNote = techniqueNote
            ? `${techniqueNote} · фиксированная масса снаряда ${finalWeight} кг`
            : `фиксированная масса снаряда ${finalWeight} кг`;
        }
        const ex: StrengthSportExercise = {
          id,
          name: meta.name,
          group: meta.group,
          pattern: meta.pattern,
          role: isPrimary ? 'primary' : 'accessory',
          character: deload ? 'лёг' : (character as any) || 'тяж',
          sets: finalSets,
          // P1-честность: у переносокок reps=lifts — «6-10» врало (реальные
          // подходы: 1 повтор × дистанция). Подпись теперь = факту.
          reps: isCarryEvent(id)
            ? `${finalSets}×${(workSets[0] as any)?.distanceM ?? 20}м`
            : `${built.reps[0]}-${built.reps[1]}`,
          rir: finalRir,
          weight: finalWeight,
          workSets,
          warmupSets: isPrimary && finalWeight > 0 ? buildWarmup(finalWeight, id) : [],
          tempo: tempoForSS(id, isPrimary ? 'тяж' : 'памп', phase),
          restSeconds: restForSS(isPrimary ? 'тяж' : 'памп', isPrimary, id, pctForSS(phase, goal)),
          comment: deload ? 'Делод — лёгкая неделя' : gentle < 1 ? 'Щадящий режим: снижен вес, +RIR' : techniqueNote,
          isCompetitionLift: isOly(id) || isStrong(id),
        };
        exercises.push(ex);
        // Planner PRO P7-opener: +1 сингл 90% к первому primary последней недели (sets/workSets в синке).
        // Первым сетом (не последним): срезы с конца и DUP-волны бьют по хвосту, opener-репетиция идёт первой.
        // Opener-репетиция 90% не ставится в делод/тейпер и в cessation-окно
        // (<5 дней до старта): раньше она перебивала дат-тейпер, и неделя,
        // ужатая до 50% за 2 дня до старта, получала сингл 90%.
        if (
          openerOn &&
          !openerDone &&
          w === weeks &&
          isPrimary &&
          tag !== 'cond_day' &&
          !dateTapered &&
          (sessionDaysOut == null || sessionDaysOut >= 5)
        ) {
          try {
            const openerW = Math.round((basePmFor(id, input.workMax || {}) * 0.9) / 2.5) * 2.5;
            if (openerW > 0) {
              const openerWs = {
                reps: 1,
                rir: 1,
                weight: openerW,
                pct: 90,
                tempo: 'X-0-X-0',
                restSeconds: 180,
                opener: true,
              } as any;
              ex.workSets.unshift(openerWs);
              ex.sets = ex.workSets.length;
              ex.comment = ex.comment ? `${ex.comment} · Opener 90% 1×1` : 'Opener 90% 1×1';
              openerDone = true;
              openerExName = ex.name;
            }
          } catch {
            /* no-op */
          }
        }
      }
      // C2 medley: strongman event_day с ≥2 carries → цепь 2+1 (90с переход cap 180с) PRO: contest medley variable 2-4
      if (isEventCapableDay && mode === 'strongman') {
        applyStrongmanMedleyOverrides(exercises, {
          medleyPreview: (input as any).medleyPreview,
          medleyEvents: (input as any).medleyEvents,
          contest: (input as any).contest,
        });
      }
      let ordered = orderByMethodSS(exercises, input.methodology);
      let durationMin = masters ? Math.min(120, ordered.length * 12 + 10) : ordered.length * 12 + 10;
      // TP-B-08: лимит длительности сессии — детерминированный кап объёма (аксессуары/сеты;
      // primary/соревновательные сохраняются; ниже минимума не режем — предупреждаем).
      if (durationCapMin != null) {
        const capRes = applySessionDurationCap(ordered, durationCapMin, { masters: !!masters });
        ordered = capRes.exercises;
        durationMin = capRes.durationMin;
        if (capRes.changed || capRes.minExceeded) {
          const baseMsg = capRes.changed
            ? `Сессия сокращена под лимит ${capRes.capMin} мин (движок)`
            : `Лимит сессии ${capRes.capMin} мин ниже минимума (${capRes.durationMin} мин) — ниже минимума не режем (движок)`;
          const msg = capRes.minExceeded
            ? `${baseMsg}: минимум ${capRes.durationMin} мин > лимита — primary сохранены`
            : baseMsg;
          if (!rationale.includes(msg)) rationale.push(msg);
          if (!capWarnings.includes(msg)) capWarnings.push(msg);
        }
      }
      // TP-B-04: трассировка фактического состава дня (после инъекций и капа).
      const finalChosen = ordered.map((e) => e.id);
      traceSelections.push({
        week: w,
        day: d + 1,
        tag,
        pool: poolIds.length,
        afterFilters: pool.length,
        chosen: finalChosen,
        focus: (input as any).focus ?? null,
        ...(weakAll.length ? { weakPoints: weakAll } : {}),
      });
      recentByWeek[w] = [...(recentByWeek[w] || []), ...finalChosen];
      previousSessionIds = finalChosen;
      const sess: StrengthSportSession = {
        day: d + 1,
        week: w,
        sessionTag: tag,
        date: sessionDate || undefined,
        time: (input as any).sessionTime,
        character: deload ? 'лёг' : (character as any) || 'тяж',
        focus: SS_TAG_MUSCLES[tag]?.join(', '),
        exercises: ordered,
        // Masters: сессия 1-2 ч (Huebner) — длиннее не планируем; кап — formula 12×n+10.
        durationMin,
      };
      sessions.push(sess);
    }
    // P1-5 conditioning day: strongman GPP без outside → отдельный день кондиции на чётных неделях накопления (только intermediate+ чтобы не ломать beginner matrix)
    // Planner PRO P5: opt-out через conditioningDay === false
    if (
      (input as any).conditioningDay !== false &&
      mode === 'strongman' &&
      !outsideMetrics &&
      phase === 'accumulation' &&
      sessions.length < 5 &&
      // Masters: не добавляем cond_day сверх частотного cap.
      !(masters && sessions.length >= masters.frequencyCap) &&
      w % 2 === 0 &&
      level !== 'beginner'
    ) {
      try {
        const condArr = conditioningForWeek(w, weeks, mode, !!outsideMetrics);
        if (condArr.length && (condArr[0].system !== 'aerobic' || w <= 4)) {
          const cond = condArr[0];
          // P1: aerobic-кондиция (Zone2 30′) не имеет смысла в подходе «1×покрышка/сани»
          // — это 30 минут непрерывной работы, а не сет. Раньше aerobic шёл в
          // cond_day как sled_push_sprint с весом 0 (раньше был «вес 0, reps 1,
          // отдых 0» — бессмысленная строка плана). Для aerobic кондиция остаётся
          // рекомендацией (rationale), а отдельный cond_day строится только для
          // alactic/lactic, где подходы реальны.
          if (cond.system === 'aerobic') {
            if (!rationale.includes(`Кондиция (рекомендация): ${cond.protocol}`)) {
              rationale.push(
                `Кондиция (рекомендация): ${cond.protocol} ${cond.durationMin}′ RPE${cond.rpe} — вне зала, отдельным днём`,
              );
            }
          } else {
            // Без спецснарядов (сани/покрышка) кондиция не подменяется ими молча:
            // bodyweight-прыжок из SS_EX_META; cond_day остаётся, чтобы finalize
            // не инжектил сани/покрышку в неделю.
            const condPreferred = !hasSpecEquip
              ? 'box_jump'
              : cond.system === 'alactic'
                ? 'sled_push_sprint'
                : 'tire_flip';
            const condExId =
              [condPreferred, 'box_jump', 'sled_push_sprint', 'tire_flip'].find(
                (cid) => !excludedSetLower.has(cid.toLowerCase()) && isSafeForProfile(cid),
              ) || '';
            if (condExId) {
              const condMeta = getExerciseMeta(condExId) || { name: cond.protocol, group: 'legs', pattern: 'carry' };
              const condComment = hasSpecEquip
                ? `Кондиция ${cond.system}: ${cond.protocol} ${cond.durationMin}′ RPE${cond.rpe} · ${cond.note}`
                : `Кондиция ${cond.system} без спецснаряда: ${cond.protocol} ${cond.durationMin}′ RPE${cond.rpe} · собственный вес (прыжки/спринт), не сани/покрышка`;
              const condSets = 3;
              const ws = {
                reps: cond.system === 'lactic' ? 1 : condSets,
                rir: 3,
                weight: 0,
                tempo: 'X-0-X-0',
                restSeconds: cond.restS || 60,
                timeCapS: cond.system === 'lactic' ? 60 : undefined,
              } as any;
              const condEx: StrengthSportExercise = {
                id: condExId,
                name: `${condMeta.name} · кондиция ${cond.system}`,
                group: condMeta.group,
                pattern: condMeta.pattern,
                role: 'accessory',
                character: 'лёг',
                sets: condSets,
                reps: cond.system === 'lactic' ? '60с' : `${condSets}×10с`,
                rir: 3,
                weight: 0,
                workSets: Array.from({ length: condSets }, () => ({ ...ws })),
                warmupSets: [],
                tempo: 'X-0-X-0',
                restSeconds: cond.restS || 60,
                comment: condComment,
              };
              sessions.push({
                day: 7,
                week: w,
                sessionTag: 'cond_day',
                character: 'лёг',
                focus: 'conditioning',
                exercises: [condEx],
                durationMin: cond.durationMin + 5,
              } as any);
            }
          }
        }
      } catch {}
    }
    // сортировка по дню
    sessions.sort((a, b) => a.day - b.day);
    // Волна объёма — на неделю целиком, после всех тейперов/делодов: их сеты
    // не трогаем (волна спорила бы с подводкой), а рабочие недели получают
    // база / −A / −2A от того объёма, который посчитала модель.
    // Высокая неделя добавляет сеты в пределах cap/бюджета, низкая — снимает;
    // соревновательные попытки и opener не трогаются. Индекс шага двигаем
    // здесь же — неделя, ставшая тейпером, шаг не съедает.
    // Единый проход объёма: волна × фаза × masters за ОДИН расчёт (без
    // перемножения округлений), с логом вклада и порогом суммарного снижения.
    if (waveWorking && !weekHadTaper) {
      let waveFactor = waveAmp > 0 ? volumeWaveFactor(waveWeekIdx, waveAmp) : 1;
      if (waveAmp > 0 || hasByLift) {
        if (hasByLift && byLiftCfg) {
          // По-лифтовая волна: один проход на семейство (наборы не пересекаются).
          // Каждое семейство идёт по тому же паттерну высок/база/низк,
          // но со своей амплитудой.
          const factors = {
            snatch: volumeWaveFactor(waveWeekIdx, clampVolumeWaveAmp(byLiftCfg.snatch)),
            cleanJerk: volumeWaveFactor(waveWeekIdx, clampVolumeWaveAmp(byLiftCfg.cleanJerk)),
            squat: volumeWaveFactor(waveWeekIdx, clampVolumeWaveAmp(byLiftCfg.squat)),
            pull: volumeWaveFactor(waveWeekIdx, clampVolumeWaveAmp(byLiftCfg.pull)),
          };
          const res = applyVolumeByLift(sessions, factors, waveLimits);
          if (res.families.length) byLiftReport.push({ week: w, ...res });
          waveFactor = 1; // общая волна не дублирует по-лифтовую
        }
        waveWeekIdx++;
      }
      const phasePct = phasePlan.pct > 0 && phaseWeeks.has(w) ? phasePlan.pct : 0;
      const mastersPct = masters && mastersVolPct > 0 ? mastersVolPct : 0;
      const pipeline = applyVolumePipeline(sessions, {
        waveFactor,
        phasePct,
        mastersPct,
        scope: waveScope,
        limits: waveLimits,
      });
      weekVolumeTrace = {
        before: pipeline.before,
        requested: pipeline.requested,
        target: pipeline.target,
        after: pipeline.after,
        sources: pipeline.sources.map((s) => ({ id: s.id, factor: s.factor })),
      };
      if (pipeline.sources.length) {
        volumeReport.push({ week: w, ...pipeline });
        if (pipeline.tooDeep) deepWeeks.push(w);
      }
    }
    const totalSets = sessions.reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);
    const totalTonnage = sessions.reduce(
      (s, sess) => s + sess.exercises.reduce((a, e) => a + e.workSets.reduce((x, ws) => x + ws.weight * ws.reps, 0), 0),
      0,
    );
    // Дата-/Winwood-тейпер не выставлял week.taper, и такие недели попадали в
    // базу среднего объёма финализатора → ложное «делод > 60%». Помечаем неделю.
    // Метка волны для UI (только если волна включена и неделя рабочая).
    const volumeTag: 'high' | 'base' | 'low' | undefined =
      waveAmp > 0 && waveWorking && !weekHadTaper
        ? volumeWaveFactor(waveWeekIdx - 1, waveAmp) > 1.001
          ? 'high'
          : volumeWaveFactor(waveWeekIdx - 1, waveAmp) < 0.999
            ? 'low'
            : 'base'
        : undefined;
    weeksData.push({
      week: w,
      phase,
      volumeTag,
      deload,
      taper: isTaperWeek || weekHadTaper,
      sessions,
      totalSets,
      totalTonnage,
    });
    const traceWeek: any = {
      week: w,
      phase,
      deload,
      phaseSource: input.competitionDate && (input as any).startDate ? 'phaseForDate' : 'phaseForWeek',
      ...(isAutoDeload ? { autoDeload: true } : {}),
      ...(weekTaperTrace ? { taper: weekTaperTrace } : {}),
      ...(weekVolumeTrace ? { volume: weekVolumeTrace } : {}),
    };
    traceWeeks.push(traceWeek as StrengthSportDecisionTraceWeek);
  }
  // Волна объёма — отчёт по факту: параметр может примениться частично
  // (минимум сетов), и об этом надо сказать, а не обещать амплитуду.
  if (byLiftReport.length) {
    const names: Record<string, string> = { snatch: 'рывок', cleanJerk: 'толчок', squat: 'присед', pull: 'тяги' };
    const last = byLiftReport[byLiftReport.length - 1];
    const amps = last.families.map((f) => `${names[f.family] || f.family} ${Math.round((f.factor - 1) * 100)}%`);
    rationale.push(
      `Волна по лифтам: ${amps.join(', ')} — факт по неделям ${byLiftReport.map((r) => `Н${r.week} ${r.before}→${r.after}`).join(', ')}`,
    );
  }
  const waveFlatWeeks: number[] = [];
  const waveWeeks = volumeReport.filter((r) => r.sources.some((x) => x.id === 'wave'));
  if (waveAmp > 0 && waveWeeks.length) {
    const pctOf = (r: { before: number; after: number }) =>
      r.before > 0 ? Math.round(((r.after - r.before) / r.before) * 100) : 0;
    // Классифицируем по ЗАПРОШЕННОЙ амплитуде, а не по цели после бюджета:
    // иначе «высокая» неделя, упёршаяся в бюджет, попадала бы в «низкие».
    const drops = waveWeeks.filter((r) => r.requested < r.before);
    const rises = waveWeeks.filter((r) => r.requested > r.before && r.after > r.before);
    const maxDrop = drops.length ? Math.min(...drops.map(pctOf)) : 0;
    const maxRise = rises.length ? Math.max(...rises.map(pctOf)) : 0;
    const parts: string[] = [];
    if (maxDrop < 0) parts.push(`низкие недели до ${maxDrop}%`);
    if (maxRise > 0) parts.push(`высокие недели до +${maxRise}%`);
    rationale.push(
      `Волна объёма: параметр ${Math.round(waveAmp * 100)}% → недели высок/база/низк, факт ${parts.join(', ') || 'без изменений'} (целые сеты, бюджет недели — предел; до финальных ограничителей)`,
    );
    waveFlatWeeks.push(...waveWeeks.filter((r) => r.requested < r.before && r.after >= r.before).map((r) => r.week));
  }
  // Masters/female: проверяемые ориентиры в rationale (не «на глаз» скорректированный объём).
  if (phasePlan.note) rationale.push(phasePlan.note);
  if (masters && mastersVolPct > 0) {
    rationale.push(
      `Masters ${masters.ageGroup}: объём −${mastersVolPct}% (ваш параметр; норм «% от молодых» в источниках нет)`,
    );
  }
  if (masters?.periodizationNote) rationale.push(`Masters ${masters.ageGroup}: ${masters.periodizationNote}`);
  if (female?.phasePolicy)
    rationale.push(`Женский модуль: фазы — индивидуально (McNulty 2020; D'Souza 2026), ферритин <40 — скрининг`);
  // Planner PRO P7-opener: строка только если сингл реально вшит (честно, не декларативно).
  if (openerDone) rationale.push(`${PRO_OPENER_NOTE}${openerExName ? ` — ${openerExName}` : ''}`);
  // Авто-разгрузка — только фактически разгруженные недели (см. комментарий у autoDeloadWeeksArr).
  const actualDeloadWeeks = weeksData.filter((w) => w.deload).map((w) => w.week);
  if (autoDeloadWeeksArr.length && actualDeloadWeeks.length) {
    rationale.push(`Авто-разгрузка: нед ${actualDeloadWeeks.join(', ')} (разгрузка 60% объёма)`);
  }
  if (checkinDeload) {
    rationale.push(
      `📋 Чек-ин ${Number(input.checkinScore)}/5 → делод (движок)${
        actualDeloadWeeks.length ? `: нед ${actualDeloadWeeks.join(', ')}` : ''
      }`,
    );
  }
  // Тейпер: дат-тейпер умеет только окно 0-14 дней до старта. Дата дальше —
  // обещать «тейпер к старту» нельзя (раньше строка печаталась всегда).
  // Если финальная неделя — делод, дат-тейпер не накладывался: rationale
  // описывает фактический внешний taper-план, а не дату.
  if (mode === 'strongman' || mode === 'weightlifting') {
    // Внешний taper применяется не на каждой неделе хвоста (условие phase/goal):
    // в rationale называем фактические taper-недели, а не запрошенные.
    const taperWeeksForText = outerTaperWeeks.size > 0 ? clampTaperWeeks(outerTaperWeeks.size) : 0;
    const lastWeekSessions = weeksData[weeksData.length - 1]?.sessions || [];
    const lastSessionDate = lastWeekSessions[lastWeekSessions.length - 1]?.date;
    const meetDaysOut =
      input.competitionDate && lastSessionDate ? daysUntil(input.competitionDate, lastSessionDate) : null;
    const dateTaperPlanned = meetDaysOut != null && meetDaysOut >= 0 && meetDaysOut <= 14;
    const useDateRationale = dateTaperPlanned && lastWeekDateTapered;
    if (input.competitionDate && !dateTaperPlanned) {
      rationale.push(
        `Старт ${input.competitionDate} вне окна дат-тейпера (последняя сессия ${lastSessionDate ?? '—'}): тейпер к этому старту не строится.`,
      );
    } else if (input.competitionDate && dateTaperPlanned && !lastWeekDateTapered) {
      rationale.push(
        outerTaperWeeks.has(weeks)
          ? `Старт ${input.competitionDate}: финальная неделя — делод, дат-тейпер не наложен (действует taperWeeks-план).`
          : `Старт ${input.competitionDate}: финальная неделя — делод, дат-тейпер не наложен (обычный делод: объём ×0.6, вес ×0.6, RIR 4).`,
      );
    }
    rationale.push(
      ...buildTaperRationale(
        weeks,
        useDateRationale ? input.competitionDate : undefined,
        mode,
        taperWeeksForText,
        useDateRationale,
        {
          volatilityWarning: weeklyLoadVolatility(weeksData).warning ?? undefined,
          sex: (input as any).sex,
          blockModel: (input as any).blockModel,
        },
      ),
    );
  }

  // Тейпер/делод/контест переписали вес в цикле недель — pct обязан следовать
  // за весом (иначе UI/печать/INOL показывают 90-92% на срезанном сете).
  // Делаем ДО DUP: волны DUP сами назначают pct-подпись, и пересчёт её ломал.
  refreshPctFromWeights(weeksData, (ex, wk) => {
    if (isBodyweightExerciseSS(ex.id)) return 0;
    const base = basePmFor(ex.id, input.workMax || {}) * variantPmFactor(ex.id);
    return pmForWeek(base, wk.week, input, ex.id);
  });
  // Opener-сингл задан в % от ПМ (90), а не от тренировочного максимума недели —
  // его подпись не пересчитываем.
  for (const wk of weeksData)
    for (const sess of wk.sessions)
      for (const ex of sess.exercises)
        ex.workSets = (ex.workSets || []).map((ws) => ((ws as any).opener ? { ...ws, pct: 90 } : ws));

  // DUP / intensity (изолированно, только зал)
  // Planner PRO P5: blockModel 'wave' включает DUP-wave без явного dupMode (дефолт strong5 → off, байт-в-байт)
  const effDupMode: any =
    input.dupMode && input.dupMode !== 'off' ? input.dupMode : (input as any).blockModel === 'wave' ? 'wave' : 'off';
  if (effDupMode && effDupMode !== 'off') {
    // mode ОБЯЗАТЕЛЕН: applyDUP определяет сильменовскую event_day-ротацию по
    // plan.mode. Без него isStrongman===false и ветка conjugate была мертвой
    // в проде (тесты были вакуумными — без dupMode во входе).
    const tmp: any = { weeksData, level, mode, rationale: [] };
    applyDUP(tmp as any, effDupMode as any);
  }
  if (input.intensityTech && input.intensityTech !== 'none') {
    const tmp: any = { weeksData, level, rationale: [] };
    applyIntensity(tmp as any, input.intensityTech as any);
  }
  // После DUP/интенсив-техники pct снова = вес/ПМ: раньше DUP оставлял свою
  // «подпись волны» (85/80/75), и сет 80% весил 74% — цифра в UI/печати врала.
  // Opener остаётся 90% от ПМ (это его собственный контракт).
  refreshPctFromWeights(weeksData, (ex, wk) => {
    if (isBodyweightExerciseSS(ex.id)) return 0;
    const base = basePmFor(ex.id, input.workMax || {}) * variantPmFactor(ex.id);
    return pmForWeek(base, wk.week, input, ex.id);
  });
  for (const wk of weeksData)
    for (const sess of wk.sessions)
      for (const ex of sess.exercises)
        ex.workSets = (ex.workSets || []).map((ws) => ((ws as any).opener ? { ...ws, pct: 90 } : ws));
  // После DUP/интенсив-техники недельные суммы — по фактическим workSets
  // (applyDUP синхронизирует ex.* и сам пересчитывает, но intensity мог поменять
  // RIR; держим единый инвариант в builder).
  recomputeAllWeekTotals(weeksData);

  // Валидация
  const warnings: string[] = [];
  const errors: string[] = [];
  for (const cw of capWarnings) warnings.push(cw);
  // TP-B-03: готовность/боль/флаги из build path — честные предупреждения (не блок).
  for (const sw of readinessSafetyWarningsSS((input as any).readinessSafety)) warnings.push(sw);
  // Волна объёма: недели, где снизить не удалось (все упражнения на минимуме).
  if (waveFlatWeeks.length) {
    warnings.push(`Волна объёма: нед ${waveFlatWeeks.join(', ')} не снижены — все упражнения уже на минимуме сетов`);
  }
  if (deepWeeks.length) {
    warnings.push(
      `Суммарное снижение объёма ограничено −30% в неделях ${deepWeeks.join(', ')} (волна + фаза + masters) — запрошено глубже, применён предел`,
    );
  }
  // P0-3 честность: плейсхолдер-фолбэк считается по фактически используемым в
  // плане упражнениям, а не «есть ли хоть один валидный ПМ»: частично
  // заполненный workMax раньше скрывал, что часть лифтов идёт от 60/80/100/120.
  const usedPlaceholder = usedPlaceholderKeysForPlan(weeksData, input.workMax || {});
  if (usedPlaceholder.length) {
    warnings.push(
      `ПМ не заданы/некорректны (${usedPlaceholder.join(', ')}) — веса считаются от placeholder-базы 60/80/100/120, а не от ваших максимумов; план не персональный.`,
    );
    rationale.push(
      `⚠ Демо-веса: ПМ не заданы/некорректны (${usedPlaceholder.join(', ')}) — placeholder-база 60/80/100/120, план не персональный.`,
    );
  }
  // Masters: паттерн/условия могли дать больше сессий, чем ориентир частоты, даже после cap.
  const maxSessionsPerWeek = Math.max(0, ...weeksData.map((w) => w.sessions.length));
  if (masters && maxSessionsPerWeek > masters.frequencyCap) {
    warnings.push(
      `Masters ${masters.ageGroup}: ${maxSessionsPerWeek} сессий/нед > ориентира ${masters.frequencyCap}/нед (IMWA/Huebner) — план превышает частотный ориентир.`,
    );
  }
  // outside высокая частота + 6× зала — предупреждение
  if (outsideMetrics && outsideMetrics.weeklyLoad > 1800 && pattern.sessionsPerRotation >= 5) {
    warnings.push(
      `Высокая внезальная нагрузка (${outsideMetrics.weeklyLoad}) + ${pattern.sessionsPerRotation}× зал — риск недовосстановления. Снизьте зал до 3×.`,
    );
  }
  // Недельный бюджет: если totalSets > budget → warning + enforce до budget (режем accessory)
  for (const wk of weeksData) {
    if ((wk.totalSets || 0) > weeklyBudget * 0.9) {
      warnings.push(`Нед ${wk.week}: ${wk.totalSets} сетов близко к бюджету ${weeklyBudget}.`);
    }
    if ((wk.totalSets || 0) > weeklyBudget) {
      let cur = wk.totalSets || 0;
      // режем accessory сеты по 1 до входа в бюджет
      for (const sess of [...wk.sessions].sort((a, b) => b.exercises.length - a.exercises.length)) {
        for (let i = sess.exercises.length - 1; i >= 0 && cur > weeklyBudget; i--) {
          const ex = sess.exercises[i];
          if ((ex as any).role === 'accessory' && ex.sets > 2) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            cur -= 1;
          }
        }
      }
      // если всё ещё > budget — режем любые с 3+ до 2 (opener-сингл не трогаем)
      for (const sess of wk.sessions)
        for (let i = sess.exercises.length - 1; i >= 0 && cur > weeklyBudget; i--) {
          const ex = sess.exercises[i];
          if ((ex.workSets as any[]).some((ws: any) => ws && ws.opener)) continue;
          if (ex.sets > 2) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            cur -= 1;
          }
        }
      recomputeWeekTotals(wk);
    }
  }
  // Scoring gate: critical diagnostic → объём ×0.85 RIR+1 (PRO)
  if ((input as any).diagnosticLevel === 'critical') {
    for (const wk of weeksData)
      if (!wk.deload) {
        for (const sess of wk.sessions)
          for (const ex of sess.exercises) {
            if (ex.sets > 2) {
              const keep = Math.max(2, Math.round(ex.sets * 0.85));
              if (keep < ex.sets) {
                ex.workSets = ex.workSets.slice(0, keep);
                ex.sets = keep;
                (ex.workSets as any[]).forEach((ws: any) => (ws.rir = Math.min(4, (ws.rir ?? 2) + 1)));
              }
            }
          }
        recomputeWeekTotals(wk);
      }
    warnings.push('CRITICAL diagnostic gate: объём ×0.85 RIR+1 (score≤49)');
  }

  // Спец-снаряды без оборудования (единая семантика с pool: 'other' + legacy-алиасы)
  if (!hasSpecEquip && mode !== 'weightlifting') {
    const hasStrongEx = weeksData.some((w) => w.sessions.some((s) => s.exercises.some((e) => isStrong(e.id))));
    if (hasStrongEx) warnings.push('Нет спец-снарядов (лог/йок/камни) — стронг-ивенты заменены на штангу/фермер.');
  }
  if (wcProto) {
    const errs = validateWeightCutProtocolSS(wcProto);
    for (const e of errs) warnings.push(e);
    if ((wcProto.targetLossKg || 0) > 5 && goal !== 'peaking')
      warnings.push(`Весогонка ${wcProto.targetLossKg}кг без цели peaking — объём снижен, но без тапера`);
  }

  // Частота паттерна != выбранных дней (rolling 3/1 даёт 6 сессий на 7 дней при
  // слайдере «3×»): раньше UI молчал, и план выглядел как ошибка выбора.
  {
    const actualPerWeek = weeksData[0]?.sessions.length ?? 0;
    if (effectiveDaysPerWeek === daysPerWeek && actualPerWeek !== daysPerWeek) {
      warnings.push(
        `Паттерн «${pattern.name}»: ${actualPerWeek} сессий/нед вместо выбранных ${daysPerWeek}× (rolling-ротация, неделя не равна календарной).`,
      );
    }
  }
  // PRO-аудит: соотношения, объём/интенсивность, прогноз пика, mock.
  const ratioWarnings = mode === 'weightlifting' ? checkLiftRatios(input.workMax || {}) : [];
  for (const rw of ratioWarnings) warnings.push(rw.text);
  const volumeAudit = auditVolumeAndIntensity({ weeksData, workMax: input.workMax || {}, level, mode } as any);
  const forecast =
    mode === 'weightlifting'
      ? forecastPeak(input.workMax || {}, {
          weeks,
          level,
          goal,
          sex: input.sex,
        })
      : null;
  if (readiness)
    rationale.push(
      `Готовность новичка: ${readiness.stage === 'full' ? 'полные движения' : 'power/hang-блок'} — ${readiness.note}`,
    );
  if (masters)
    rationale.push(
      `Masters ${masters.ageGroup}: частота в плане ${maxSessionsPerWeek}/нед (ориентир ≤${masters.frequencyCap}/нед) — ${masters.note}`,
    );
  if (female) for (const pr of female.prompts) rationale.push(`♀ ${pr}`);
  if (forecast) rationale.push(forecast.note);
  const autoregulation = buildAutoregulation({
    acwr: (input as any).acwr,
    hrv: (input as any).hrvZone ? { zone: (input as any).hrvZone } : null,
    velocityLossPct: (input as any).velocityLossPct,
    diaryTrend: (input as any).diaryTrend,
  });
  if (autoregulation) {
    rationale.push(`Авторегуляция: ${autoregulation.flags.join(' · ')} → ${autoregulation.level}`);
    for (const a of autoregulation.advice) rationale.push(`↳ ${a}`);
  }
  const attemptMax =
    (input as any).attemptsFromForecast === true && forecast ? forecast.projectedMax : input.workMax || {};
  if ((input as any).attemptsFromForecast === true && forecast)
    rationale.push('Заявки от прогноза пика (attemptsFromForecast) — не от текущего ПМ.');
  const snap: any = { ...input };
  if (Array.isArray((input as any).peds)) snap.peds = sanitizeStrengthPedNames((input as any).peds);
  if (wcProto) snap.weightCutProtocolSS = wcProto;
  // P2 (ревью): если рывок/толчок исключены пользователем, заявки/мок на них не показываем.
  const meetLiftsExcluded = excludedSetLower.has('snatch') || excludedSetLower.has('clean_and_jerk');
  // S-1: WL attempts 6 — если есть ПМ рывка и толчка
  let wlMeetPlan: any = null;
  if (
    !meetLiftsExcluded &&
    mode === 'weightlifting' &&
    (input.workMax as any)?.snatch &&
    (input.workMax as any)?.cleanJerk
  ) {
    try {
      wlMeetPlan = buildWLMeetPlan(
        (attemptMax as any).snatch,
        (attemptMax as any).cleanJerk,
        ((input as any).contestStrategy as any) || 'balanced',
        {
          bodyweight: input.bodyweight as any,
          sex: input.sex as any,
          age: input.age as any,
          entryTotalKg: (input as any).entryTotalKg,
          weighInHours: wcProto?.weighInType === 'same_day_2h' ? 2 : undefined,
        },
      );
    } catch {}
    if (wlMeetPlan) snap.wlMeetPlan = wlMeetPlan;
    if ((wlMeetPlan as any).rulesWarnings?.length) warnings.push(...(wlMeetPlan as any).rulesWarnings);
  }
  // Mock-старт: параметрический ТА-план с датой старта и целью peaking получает
  // plan-level симуляцию 3+3 (раньше mock был только у интернет-циклов с mockWeeks).
  let mockMeet: ReturnType<typeof buildMockMeet> = null;
  if (!meetLiftsExcluded && mode === 'weightlifting' && goal === 'peaking' && input.competitionDate) {
    try {
      mockMeet = buildMockMeet(
        attemptMax,
        ((input as any).contestStrategy as any) || 'balanced',
        (input as any).entryTotalKg,
      );
    } catch {
      mockMeet = null;
    }
    if (mockMeet) {
      rationale.push(
        `🏁 Mock-старт к ${input.competitionDate}: 3+3 (opener 90% / 2-й 96% / 3-й 101%, 1 кг, 20-кг правило); симуляция, не реальный старт`,
      );
    }
  }
  // Стронг-mock: параметрический пик к дате получает event-проекцию по ПМ.
  // В интернет-цикле есть mock-неделя с фактическими весами, здесь её нет —
  // поэтому это именно проекция, и она честно помечена (не IWF 3+3).
  let strongmanMock: ReturnType<typeof buildStrongmanMock> = null;
  if (mode === 'strongman' && goal === 'peaking' && input.competitionDate) {
    const eventIds = [
      ...new Set(
        weeksData
          .flatMap((w) => w.sessions)
          .filter(
            (x) => x.sessionTag === 'event_day' || x.sessionTag === 'overhead_day' || x.sessionTag === 'deadlift_day',
          )
          .flatMap((x) => x.exercises.map((e) => e.id))
          .filter(isStrongmanMockEventId),
      ),
    ];
    strongmanMock = buildStrongmanMock(
      attemptMax,
      eventIds,
      ((input as any).contestStrategy || 'balanced') as 'conservative' | 'balanced' | 'aggressive',
    );
    if (strongmanMock) {
      strongmanMock.note =
        'Проекция по ПМ для параметрического пика: mock-недели с фактическими весами в плане нет (не IWF 3+3)';
      rationale.push(
        `🏁 Mock-старт (стронг) к ${input.competitionDate}: ${strongmanMock.events.map((e) => e.label).join(', ')} — проекция по ПМ, не IWF 3+3`,
      );
    } else {
      warnings.push('Mock-старт (стронг): ПМ ивентов не заданы — проекция не построена');
    }
  }
  // Rolling: `snap.daysPerWeek` остаётся запрошенным (конструктор восстанавливает по нему
  // слайдер 3×), а фактический максимум сессий уходит в `sessionsPerWeekActual` —
  // его читает экспорт/fallback-даты, чтобы неделя не выглядела 3-дневной.
  const actualSessionsPerWeek = weeksData.reduce((a, w) => Math.max(a, w.sessions.length), 0);
  if (actualSessionsPerWeek > 0) snap.sessionsPerWeekActual = actualSessionsPerWeek;
  // Волна 2A (TP-C-01/TP-C-02): детерминированный id и происхождение из канонического
  // хэша входа (workMode/previousPlanId исключены; без времени/случайности/хранилища).
  const hashInput = Array.isArray((input as any).peds)
    ? { ...input, peds: sanitizeStrengthPedNames((input as any).peds) }
    : input;
  const inputHash = hashInputSnapshot(hashInput);
  const plan: StrengthSportPlan = {
    id: buildDeterministicPlanId({ path: 'builder', inputHash }),
    mode,
    goal,
    level: level as any,
    weeks,
    patternId: pattern.id,
    weeksData,
    workMax: input.workMax || {},
    outsideMetrics,
    validation: { ok: errors.length === 0, warnings, errors },
    // Волна 16 (P2-2): снимок предупреждений сборки — переживает живую валидацию
    // после refreshStrengthSportDerived и питает гейт прогрессии мезоцикла.
    buildWarnings: warnings.length ? [...warnings] : undefined,
    rationale,
    inputSnapshot: snap,
    wlMeetPlan: wlMeetPlan as any,
    mockMeet: mockMeet || undefined,
    strongmanMock: strongmanMock || undefined,
    ratioWarnings,
    volumeAudit,
    inolAudit: auditInol({ weeksData }),
    forecast: forecast || undefined,
    readiness,
    masters: masters || undefined,
    female: female || undefined,
    autoregulation: autoregulation || undefined,
    weeklyBudget,
    source: buildPlanSource({
      path: 'builder',
      origin: 'builder',
      inputHash,
      engineGenerated: ['warmup', 'rest', 'tempo'],
    }),
    attemptBasis: (input as any).attemptsFromForecast === true && forecast ? 'projected' : 'current',
    usedPlaceholderWorkMax: usedPlaceholder.length ? usedPlaceholder : undefined,
  } as any;
  if (wcProto) (plan as any).weightCutProtocol = wcProto;
  // Волна 21 (B-7): якорь проекционных mock-карточек (buildMockMeet/buildStrongmanMock
  // без недели-источника): после временного погасания при обнулённых ПМ derived
  // пересоберёт карточку, когда ПМ снова валидны. Явная mock-неделя — не проекция.
  if (mockMeet) (plan as any).mockMeetProjected = true;
  if (strongmanMock) (plan as any).strongmanMockProjected = true;
  // TP-B-04 / W3B: decisionTrace (ограничен ~24 КБ; не влияет на контент плана).
  (plan as any).decisionTrace = boundDecisionTrace({
    v: 1 as const,
    weeks: traceWeeks,
    selections: traceSelections,
  });
  return plan;
}

export function validateStrengthSportPlan(plan: StrengthSportPlan): LivePlanValidation {
  // Волна 15 (P1): живая проверка по текущему плану, а не снимок plan.validation
  // (снимок устаревает после ручных правок веса/сетов и пересборки остатка).
  return checkStrengthSportPlanLive(plan);
}
