/**
 * arm-builder.engine.ts — ядро генерации арм-планов.
 * Зеркало bb-builder.engine.ts, упрощённая версия для арм-мышц.
 */
import type {
  ArmBuilderInput,
  ArmPlan,
  ArmWeek,
  ArmSession,
  ArmExercise,
  ArmSet,
  ArmWorkingAngle,
  ArmReturnToLoadApply,
} from './arm-types';
import { ruCount, ruAdjCount, RU_ADJ_UNILATERAL, RU_SETS } from '../ru-plural';
import {
  ARM_DISCIPLINE_LABEL,
  ARM_GOAL_LABEL,
  ARM_IMPLEMENT_LABEL,
  ARM_MUSCLES,
  ARM_MUSCLE_RU,
  ARM_TECHNIQUE_LABEL,
} from './arm-types';
import { TAG_MUSCLES_ARM, ARM_MUSCLE_SIBLINGS } from './arm-day-types';
import { ARM_SPLIT_PATTERNS, getArmPattern } from './arm-split-patterns';
import { getArmLandmarks, isTendonMuscle, TENDON_CAP, tendonWeeklyLimit } from './arm-volume-landmarks.engine';
import { armWeeklyVolumeFor } from './arm-volume.engine';
import { computeArmRecoveryMult, sessionLimitsForArm, perExerciseCap, computeNutritionMult } from './arm-volume.engine';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { localIsoDate, parseLocalIsoDate, isIsoDate } from '../../core/local-date';
import { classifyPed } from '../../data/ped-potency-table';
import {
  buildArmSchedule,
  normalizeArmMuscle,
  specializationMrvFactor,
  specForWeek,
} from './arm-specialization.engine';
import { adaptForPEDs } from '../bb/bb-ped-adaptation.engine';
import { tableWeekKind, tableTimeSummary } from './arm-table.engine';
import {
  applyArmPro,
  armCycleFitRu,
  armHandRu,
  armImplementRu,
  localizeArmCycleFitText,
  localizeArmHandsText,
  localizeContestSimText,
  localizeRfdText,
} from './arm-pro-integration.engine';
import { ensureRadialFingers, workMaxFromBenchmarks } from './arm-load-quant.engine';
import { profileOpponent, matchupVolumeFor } from './arm-matchup.engine';
import { buildRfdSession } from './arm-rfd.engine';
import { speedClosesFor } from './arm-rfd.engine';
import { planLrSplit } from './arm-lr-split.engine';
import { applyContestSimToPlan } from './arm-sim-apply.engine';
import { buildGripRpe } from './arm-grip-rpe.engine';
import { analyzeTableIq } from './arm-table-iq.engine';
import { nextImplement } from './arm-implement-ladder.engine';
import { injectTableCorrections } from './arm-table-inject.engine';
import { longevityTrackFor } from './arm-longevity.engine';
import { injectGripProtocol } from './arm-grip-protocol.engine';
import { cyclePhaseMap, fitCycleToWeeks, getArmCycle } from './arm-cycle-library.engine';
import { getMedley, medleyRotationForWeek } from './arm-medley.engine';
import { estimateArmSessionDuration } from './arm-duration.engine';
// ARM-R01/R02 (2026-12-22): контракт входа v2, авто-сплит, объём/прогрессия, нагрузка.
import { resolveArmInput } from './arm-input-contract';
import { resolveArmSchedule, trimArmPlanToSessionBudget } from './arm-schedule-solver';
import {
  computeArmVolumeAllocation,
  armAutoDeloadReason,
  armVolumeStatus,
  armDeloadMultiplier,
} from './arm-volume-allocation.engine';
import { applyArmSelectionConstraintsToPlan, scoreArmExerciseCandidate } from './arm-exercise-selector.engine';
import { applyArmLoadIncrementToPlan } from './arm-load-prescription';
import { buildArmPedContext, applyArmPedContext, armPedHonestyLine } from './arm-ped-context.engine';
import { attachArmExplanations } from './arm-rationale.engine';
// PRO-5: ядро-гигиена + safety + синглы + UX (всё gated, дефолт no-op)
import {
  taperStateFor,
  isCycleTaperActive,
  resolveProgressionRates,
  acwrMultFor,
  pedHonestyNote,
  weightHonestyMark,
  foreignPoolWarnings,
} from './arm-pro5-core.engine';
import { applyPro5Safety, checkHookCap } from './arm-pro5-safety.engine';
import { checkCocGates } from './arm-pro5-coc-gate.engine';
import { larrattSinglesFor, strengthLogRir, isSinglesCandidate } from './arm-pro5-singles.engine';
import { suggestSplitForCycle } from './arm-pro5-ux.engine';
import {
  armInjuryRepsCap,
  armInjuryVolumeFactor,
  armInjuryWeightFactor,
  mobilityBlockReason,
} from './arm-injury-guard.engine';
import {
  cycleBlocksFor,
  deriveArmBlocks,
  planArmPeaks,
  progressionForWeek,
  buildArmAnchorSession,
  buildArmWarmupSets,
  blockForWeek,
} from './arm-periodization.engine';
import { legsAnchorBlock, weeksUntilStart, planWeightCut } from './arm-competition-prep.engine';
import { armFactFeedback, factRateFor, armPerMuscleLoadAlerts } from './arm-plan-feedback.engine';
import { armCheckinTrend } from './arm-weekly-checkin.engine';
import { calibrateArmWorkMax } from './arm-calibration.engine';
import { injectArmTestWeek } from './arm-test-week.engine';
import { canonicalizeArmMuscle } from './arm-tendon-sets.engine';
import { armPainMonitor } from './arm-pain-monitor.engine';
import { buildArmAdaptiveTaper } from './arm-adaptive-taper.engine';
import type { ArmMevCalibrationResult } from './arm-mev-calibration.engine';

function distributeArmPhases(totalWeeks: number, goal: string, deloadEvery = 4): Record<number, string> {
  const map: Record<number, string> = {};
  if (totalWeeks <= 0) return map;
  if (goal === 'peaking') {
    for (let w = 1; w <= totalWeeks; w++) {
      if (w === totalWeeks) map[w] = 'peaking';
      else if (w === totalWeeks - 1) map[w] = 'deload';
      else if (w <= Math.ceil(totalWeeks * 0.5)) map[w] = 'accumulation';
      else map[w] = 'intensification';
    }
    return map;
  }
  for (let w = 1; w <= totalWeeks; w++) {
    if (w % deloadEvery === 0) map[w] = 'deload';
    else if (w <= Math.ceil(totalWeeks * 0.6)) map[w] = 'accumulation';
    else map[w] = 'intensification';
  }
  if (totalWeeks >= 4) map[totalWeeks] = goal === 'strength' ? 'peaking' : 'intensification';
  return map;
}

// ARM_ANGLE_CLASSES — строгие классы углов как в BB ANGLE_CLASSES
export const ARM_ANGLE_CLASSES: Record<
  string,
  {
    muscles: string[];
    elbow: Array<90 | 110 | 120>;
    direction: Array<'to_little' | 'to_middle' | 'to_thumb'>;
    forearm: Array<'pronated' | 'neutral' | 'supinated'>;
  }
> = {
  cup_pronated: {
    muscles: ['wrist_flexors'],
    elbow: [90, 110],
    direction: ['to_little', 'to_middle'],
    forearm: ['pronated'],
  },
  cup_supinated: {
    muscles: ['wrist_flexors', 'supinators'],
    elbow: [90, 110],
    direction: ['to_thumb', 'to_middle'],
    forearm: ['supinated'],
  },
  rising_iso: {
    muscles: ['risers', 'thumb'],
    elbow: [90, 110, 120],
    direction: ['to_little', 'to_middle'],
    forearm: ['neutral'],
  },
  pron_high: {
    muscles: ['pronators', 'brachioradialis'],
    elbow: [90, 110],
    direction: ['to_little'],
    forearm: ['pronated'],
  },
  pron_low: { muscles: ['pronators'], elbow: [110, 120], direction: ['to_little', 'to_middle'], forearm: ['pronated'] },
  sup_hook: {
    muscles: ['supinators', 'brachialis', 'biceps_long'],
    elbow: [90, 110],
    direction: ['to_middle', 'to_thumb'],
    forearm: ['supinated'],
  },
  sup_neutral: { muscles: ['supinators'], elbow: [90, 110, 120], direction: ['to_middle'], forearm: ['neutral'] },
  hammer_neutral: {
    muscles: ['brachialis', 'brachioradialis'],
    elbow: [90, 110, 120],
    direction: ['to_middle'],
    forearm: ['neutral'],
  },
  side_press_heavy: { muscles: ['side_pressure'], elbow: [110, 120], direction: ['to_thumb'], forearm: ['neutral'] },
  back_drag_heavy: {
    muscles: ['back_pressure'],
    elbow: [90, 110],
    direction: ['to_middle'],
    forearm: ['pronated', 'neutral'],
  },
  grip_support: {
    muscles: ['grip_support'],
    elbow: [90, 110],
    direction: ['to_little', 'to_middle'],
    forearm: ['neutral'],
  },
  grip_pinch: {
    muscles: ['grip_pinch', 'thumb'],
    elbow: [90, 110],
    direction: ['to_thumb', 'to_middle'],
    forearm: ['neutral'],
  },
  grip_crush: { muscles: ['grip_crush'], elbow: [90, 110], direction: ['to_middle'], forearm: ['neutral'] },
};

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Единый матчер «снаряд пользователя → упражнение» для билдера и финализатора. */
export function armEquipmentAllows(required: string, available: string[]): boolean {
  if (available.length === 0) return true;
  const tokens = available.map((x) =>
    String(x || '')
      .toLowerCase()
      .replace(/[\s-]+/g, '_'),
  );
  const has = (re: RegExp) => tokens.some((x) => re.test(x));
  const req = String(required || '').toLowerCase();
  if (req === 'bodyweight') return has(/bodyweight|body_weight|own|sv[oе]|без_оборудован/);
  if (req === 'barbell') return has(/barbell|штанга|гриф/);
  if (req === 'dumbbell') return has(/dumbbell|гантел/);
  if (req === 'kettlebell') return has(/kettlebell|гир/);
  if (req === 'cable') return has(/cable|блок|трос/);
  if (req === 'band') return has(/band|резин|лент/);
  if (req === 'machine') return has(/machine|тренаж/);
  if (req === 'grip_tool')
    return has(/grip|хват|hub|pinch|coc|axle|saxon|rolling|thumb|fatgripz|raptor|excalibur|block|silver|country/);
  return true;
}

function loadModeForExercise(e: {
  id?: string;
  equipment?: string;
  movementPattern?: string;
  substitutionGroup?: string;
}): ArmExercise['loadMode'] {
  // 26.10.2026 было→стало: `cup_iso` отдавал 'isometric' для ВСЕХ сгибаний
  // кисти (кабельные/штанговые тоже) — печать писала «изометрия» у силового
  // упражнения. Режим определяет снаряд; изометрия — только явные iso-виды.
  if (e.equipment === 'bodyweight') return 'bodyweight';
  if (e.equipment === 'band') return 'band';
  const mp = String(e.movementPattern || '').toLowerCase();
  if (
    String(e.id || '')
      .toLowerCase()
      .includes('iso') ||
    mp.includes('isometric')
  )
    return 'isometric';
  return 'tool';
}

/**
 * Вес в кг имеет смысл для внешнего отягощения/инструмента.
 * 28.11.2026 было→стало: изометрия на блоке/снаряде (например, side_hold_iso_pulley,
 * equipment cable) помечается loadMode='isometric', но MEV-floor/инъекции уже считают
 * её external и сохраняют кг. Билдер исключал isometric из внешней нагрузки и обнулял
 * вес — одинаковая нагрузка получала 0 кг в ядре и килограммы после добивки.
 * bodyweight/band по-прежнему без кг (loadModeForExercise ставит их ДО iso-проверки).
 */
function hasExternalLoad(mode: ArmExercise['loadMode']): boolean {
  return mode === 'tool' || mode === 'external' || mode === 'isometric' || mode == null;
}

/**
 * Публичный хелпер возврата к нагрузке для пост-инъекций (UI/хаб после
 * finalizeArmPlan): те же caps веса/RIR/холда, что у билдера, по workMax из
 * plan.inputSnapshot; метадата plan.returnToLoadApplied обновляется, rationale
 * не трогаем (билдер уже добавил строку один раз). Идемпотентен.
 */
export function applyArmReturnToLoadCapsToPlan(plan: ArmPlan, apply: ArmReturnToLoadApply): void {
  if (!plan || !Array.isArray(plan.weeks)) return;
  const snap: any = plan.inputSnapshot;
  const rawWorkMax = (snap?.workMax || {}) as Record<string, number>;
  // Волна 20 (review): caps считают итоговый максимум так же, как билдер/инъекции —
  // явный workMax снимка приоритетнее бенчей (bench в inputSnapshot), калибровка
  // добивает пустые ключи. Иначе bench-only профиль после пост-инъекций обходил потолок.
  let workMax: Record<string, number> = rawWorkMax;
  try {
    workMax = effectiveArmWorkMax({
      workMax: rawWorkMax,
      bench: snap?.bench,
      calibration: snap?.calibration,
    });
  } catch {
    workMax = rawWorkMax;
  }
  // Волна 20 (review): caps учитывают per-exercise максимумы (workMaxByExercise) —
  // иначе упражнение с profile-only max по exerciseId оставалось без потолка.
  const workMaxByExercise =
    snap?.workMaxByExercise && typeof snap.workMaxByExercise === 'object'
      ? (snap.workMaxByExercise as Record<string, number>)
      : undefined;
  applyArmReturnToLoadCaps(plan.weeks, workMax, apply, workMaxByExercise);
  plan.returnToLoadApplied = { ...apply, applied: true };
}

/** workMax мышцы по тем же правилам ключей, что weightForMuscle: точный ключ,
 *  затем legacy-алиасы (biceps_short/wrist/grip/pron/sup). Возвращает сырой максимум (кг). */
function armWorkMaxForMuscle(muscle: string, workMax: Record<string, number>): number {
  const low = String(muscle || '').toLowerCase();
  let max = workMax[low];
  if (max == null || Number(max) <= 0) {
    if (low === 'biceps_long' && workMax['biceps_short'] != null) max = workMax['biceps_short'];
    else if (workMax['wrist'] != null && low.includes('wrist')) max = workMax['wrist'];
    else if (workMax['grip'] != null && low.includes('grip')) max = workMax['grip'];
    else if (workMax['pron'] != null && low.includes('pron')) max = workMax['pron'];
    else if (workMax['sup'] != null && low.includes('sup')) max = workMax['sup'];
    else max = 0;
  }
  const value = Number(max);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Граница веса возврата к нагрузке: floor_to_0.5(workMax × %) — шаг весов 0.5 кг. */
function armReturnLoadCapKg(max: number, maxLoadPct: number): number {
  if (!(max > 0)) return 0;
  return Math.floor(((max * maxLoadPct) / 100) * 2 + 1e-9) / 2;
}

/** Максимум для упражнения: точный workMaxByExercise (exerciseId) приоритетнее мышцы. */
function armExerciseWorkMax(
  ex: any,
  workMax: Record<string, number>,
  workMaxByExercise?: Record<string, number>,
): number {
  const id = String(ex?.exerciseId ?? ex?.id ?? '');
  if (id && workMaxByExercise && typeof workMaxByExercise === 'object') {
    const byEx = Number(workMaxByExercise[id]);
    if (Number.isFinite(byEx) && byEx > 0) return byEx;
  }
  return armWorkMaxForMuscle(String(ex?.muscle || ''), workMax);
}

/**
 * Возврат к нагрузке (практика/эвристика, не медицинское назначение): верхние
 * границы веса/RIR/холда на ВСЕ недели (caps — потолок, делод/тейпер/пик тоже).
 * bodyweight/band и 0-веса не трогаем; hold_max=0 обнуляет холд/внешний вес.
 * Волна 20: `workMaxByExercise` (опционально) — точный максимум упражнения
 * приоритетнее мышцевого (иначе profile-only max оставался без потолка).
 */
export function applyArmReturnToLoadCaps(
  planWeeks: ArmWeek[],
  workMax: Record<string, number>,
  rt: ArmReturnToLoadApply,
  workMaxByExercise?: Record<string, number>,
): void {
  const pctRaw = Number(rt.maxLoadPct);
  const maxLoadPct = Number.isFinite(pctRaw) ? Math.max(0, Math.min(100, pctRaw)) : 100;
  const rirRaw = Number(rt.minRir);
  const minRir = Number.isFinite(rirRaw) ? Math.max(0, Math.min(5, rirRaw)) : 0;
  const holdRaw = Number(rt.maxHoldSeconds);
  const maxHold = Number.isFinite(holdRaw) ? Math.max(0, holdRaw) : Number.POSITIVE_INFINITY;
  for (const wk of planWeeks) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        // Вес: только внешняя нагрузка (bodyweight/band/0 кг пропускаем).
        const external = ex.loadMode !== 'bodyweight' && ex.loadMode !== 'band';
        if (external) {
          const baseMax = armExerciseWorkMax(ex, workMax, workMaxByExercise);
          const maxKg = armReturnLoadCapKg(baseMax, maxLoadPct);
          const canCap = baseMax > 0 || maxLoadPct <= 0;
          if (canCap) {
            for (const ws of ex.workSets || []) {
              const w = Number(ws.weight);
              if (Number.isFinite(w) && w > maxKg) ws.weight = maxKg;
            }
            for (const wu of ex.warmupSets || []) {
              const load = Number((wu as any).load);
              if (Number.isFinite(load) && load > maxKg) (wu as any).load = maxKg;
            }
          }
        }
        // RIR: не ниже minRir — только там, где значение задано числом.
        if (ex.rir != null && Number.isFinite(Number(ex.rir))) {
          ex.rir = Math.min(5, Math.max(Number(ex.rir), minRir));
        }
        for (const ws of ex.workSets || []) {
          if (ws.rir != null && Number.isFinite(Number(ws.rir))) {
            ws.rir = Math.min(5, Math.max(Number(ws.rir), minRir));
          }
        }
        // Холд: не дольше maxHoldSeconds (0 — без холда; статика остаётся статикой).
        if (Number.isFinite(maxHold)) {
          if (ex.holdSeconds != null && Number.isFinite(Number(ex.holdSeconds)) && Number(ex.holdSeconds) > maxHold) {
            ex.holdSeconds = maxHold;
          }
          for (const ws of ex.workSets || []) {
            if (ws.holdSeconds != null && Number.isFinite(Number(ws.holdSeconds)) && Number(ws.holdSeconds) > maxHold) {
              ws.holdSeconds = maxHold;
            }
          }
        }
      }
    }
  }
}

interface ArmYellowPracticeOutcome {
  applied: boolean;
  volumeMult: number;
  reason: 'applied' | 'blocked' | 'no_removable';
}

/**
 * Жёлтая готовность (opt-in readinessAutoApply): практика авторегуляции —
 * только неделя 1: агрегатный срез объёма до цели ×0.85 (снимаем round(total×0.15)
 * сетов, ≥1 сет на упражнение, sets===workSets.length, round-robin; замеры
 * тест-недели не трогаем) + RIR+1 (кап 5). Если снять нечего (все по 1 сету) —
 * applied:false, volumeMult 1. Числа — практика (arm-diary-autoreg: sRPE≥8 /
 * velocity loss 20–29 → ×0.85, RIR+1), не медицинская норма.
 */
function applyArmYellowReadinessPractice(planWeeks: ArmWeek[]): ArmYellowPracticeOutcome {
  const w1 = planWeeks[0];
  if (!w1) return { applied: false, volumeMult: 0.85, reason: 'blocked' };
  if (w1.deload || w1.taper || w1.phase === 'deload' || w1.phase === 'peaking') {
    return { applied: false, volumeMult: 0.85, reason: 'blocked' };
  }
  const eligible: ArmExercise[] = [];
  for (const sess of w1.sessions || []) {
    for (const ex of sess.exercises || []) {
      // Замеры тестовой недели не масштабируем (иначе калибровка врёт).
      if (ex.provenanceSource === 'arm-test-week') continue;
      eligible.push(ex);
    }
  }
  const total = eligible.reduce((sum, ex) => {
    const sets = Array.isArray(ex.workSets) ? ex.workSets.length : Math.max(0, Number(ex.sets) || 0);
    return sum + sets;
  }, 0);
  if (total < 2) return { applied: false, volumeMult: 1, reason: 'no_removable' };
  const targetRemove = Math.max(1, Math.round(total * 0.15));
  let removed = 0;
  // Round-robin: по одному сету с упражнений, где >1 сета; пол 1 сет на упражнение.
  let progressed = true;
  while (removed < targetRemove && progressed) {
    progressed = false;
    for (const ex of eligible) {
      if (removed >= targetRemove) break;
      if (Array.isArray(ex.workSets)) {
        if (ex.workSets.length <= 1) continue;
        ex.workSets = ex.workSets.slice(0, ex.workSets.length - 1);
        ex.sets = ex.workSets.length;
        removed++;
        progressed = true;
      } else if ((Number(ex.sets) || 0) > 1) {
        ex.sets = Number(ex.sets) - 1;
        removed++;
        progressed = true;
      }
    }
  }
  if (removed <= 0) {
    return { applied: false, volumeMult: 1, reason: 'no_removable' };
  }
  // RIR+1 (кап 5) — как раньше, для всех рабочих упражнений недели 1.
  for (const ex of eligible) {
    if (Array.isArray(ex.workSets)) ex.sets = ex.workSets.length;
    if (Number.isFinite(Number(ex.rir))) ex.rir = Math.min(5, Number(ex.rir) + 1);
    for (const ws of ex.workSets || []) {
      if (Number.isFinite(Number(ws.rir))) ws.rir = Math.min(5, Number(ws.rir) + 1);
    }
  }
  const actual = Math.round((Math.max(1, total - removed) / total) * 100) / 100;
  return { applied: true, volumeMult: actual, reason: 'applied' };
}

/** P2: снаряд платформы → приоритетные упражнения (gripImplement теперь влияет на план). */
const IMPLEMENT_BIAS_IDS: Record<string, string[]> = {
  rolling_thunder: ['rolling_thunder', 'wrist_wrench_60', 'napalm_handle_60', 'excalibur_handle'],
  apollon_axle: ['apollon_axle', 'fat_bar_deadlift'],
  saxon_bar: ['saxon_bar', 'country_crush_2', 'euro_pinch_2h'],
  hub: ['hub_pinch', 'anvil_hub', 'little_big_horn'],
  pinch_block: ['pinch_block_80', 'blockbuster_pinch', 'plate_pinch_hold'],
  ironmind_block: ['blockbuster_pinch', 'pinch_block_80', 'plate_pinch_hold'],
  coc_bullet: ['coc_gripper', 'coc_no1', 'coc_no1_5', 'coc_no2', 'silver_bullet_hold'],
  farmer_handles: ['farmer_walk_fat', 'kettlebell_hold', 'bodyweight_dead_hang'],
  fat_gripz: ['fat_gripz_curl', 'farmer_walk_fat'],
};

const ARM_DIFF_RANK: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 };

function pickExerciseForMuscle(
  muscle: string,
  role: 'primary' | 'accessory',
  equipment: string[],
  favorite: string[],
  excluded: string[],
  usedIds: Set<string>,
  technique?: string,
  mobilityRestrictions: string[] = [],
  injuries?: Array<{ muscle: string; volumePct?: number; exclude?: boolean }>,
  level: string = 'intermediate',
  week: number = 1,
  rotationOn: boolean = false,
  implementBias?: Set<string>,
  bicepsEmphasis: boolean = false,
  useV2Selection: boolean = false,
  avoidAxialLoad: boolean = false,
  fewerCompound: boolean = false,
): (typeof ARM_EXERCISES)[number] | null {
  const mLow = muscle.toLowerCase();
  if (armInjuryVolumeFactor(injuries, mLow) <= 0) return null;
  // Техника-специфичные приоритеты
  const techniqueBoost = (e: (typeof ARM_EXERCISES)[number]): number => {
    const sg = (e.substitutionGroup || '').toLowerCase();
    const mp = String(e.movementPattern || '').toLowerCase();
    if (!technique) return 0;
    const t = technique.toLowerCase();
    if (t === 'hook' && (sg === 'supination' || mp.includes('supination') || sg === 'hammer')) return 2;
    if (t === 'toproll' && (sg === 'pronation' || mp.includes('pronation') || sg === 'rising')) return 2;
    if (t === 'press' && (sg === 'side_press' || mp.includes('side_press'))) return 2;
    if (t === 'hook' && mLow === 'brachialis' && sg === 'hammer') return 1;
    if (t === 'toproll' && mLow === 'risers' && sg === 'rising') return 1;
    return 0;
  };
  const pool = ARM_EXERCISES.filter((e) => {
    const effMuscle = (e.targetMuscle || '').toLowerCase();
    const sg = (e.substitutionGroup || '').toLowerCase();
    const mp = ((e.movementPattern as any) || '').toString().toLowerCase();
    // Строгий матчинг: сначала точные маппинги, затем фолбэк
    const exactMap: Record<string, string[]> = {
      wrist_flexors: ['cup_iso'],
      wrist_extensors: ['wrist_ext'],
      pronators: ['pronation'],
      supinators: ['supination'],
      brachialis: ['hammer'],
      grip_support: ['grip_support'],
      grip_pinch: ['grip_pinch'],
      grip_crush: ['grip_crush'],
      risers: ['rising'],
      side_pressure: ['side_press'],
      back_pressure: ['back_drag'],
      thumb: ['grip_pinch', 'thumb_iso'],
      shoulder_stab: ['shoulder_int', 'shoulder_ext'],
      core_anchor: ['core_anti'],
      ulnar_deviators: ['ulnar_iso'],
      radial_deviators: ['radial_iso'],
      biceps_long: ['bicep_curl', 'hammer'],
      brachioradialis: ['hammer', 'reverse_curl'],
    };
    const allowedSg = exactMap[mLow];
    let matches = false;
    if (allowedSg) {
      matches = allowedSg.some((s) => sg === s || sg.includes(s));
      // также проверяем movementPattern для гранулярности
      if (!matches) {
        if (mLow === 'wrist_flexors' && mp.includes('cupping')) matches = true;
        if (mLow === 'pronators' && mp.includes('pronation')) matches = true;
        if (mLow === 'supinators' && mp.includes('supination')) matches = true;
        if (mLow === 'risers' && mp.includes('rising')) matches = true;
        if (mLow === 'back_pressure' && mp.includes('back_drag')) matches = true;
        if (mLow === 'thumb' && mp.includes('grip_pinch')) matches = true;
      }
    } else {
      // фолбэк по подстроке для неизвестных
      matches =
        effMuscle.includes(mLow.replace('_', ' ')) ||
        sg.includes(mLow.split('_')[0]) ||
        mp.includes(mLow.split('_')[0]);
    }
    if (!matches) return false;
    if (excluded.includes(e.id)) return false;
    if (usedIds.has(e.id)) return false;
    if (mobilityBlockReason(e, mobilityRestrictions)) return false;
    if (!armEquipmentAllows(String(e.equipment || ''), equipment)) return false;
    if (
      avoidAxialLoad &&
      /squat|deadlift|good_morning|rdl|leg_press|hip_thrust|back_ext|legs_core|anchor|yoke|carry|farmer/i.test(
        `${e.id} ${e.name} ${e.movementPattern || ''} ${e.substitutionGroup || ''}`,
      )
    )
      return false;
    return true;
  });
  if (pool.length === 0) return null;
  for (const fav of favorite) {
    const f = pool.find((p) => p.id === fav || p.name === fav);
    if (f) return f;
  }
  // PRO-PLAN: уровень-гейт сложности — новичок не получает advanced-упражнения
  // (kingsmove/high-torque/sledge), intermediate+ допускаются по каталогу
  // (difficulty = сложность техники, не медицинский запрет; риск закрыт
  // humerus-guard/tendon-cap). При пустом допустимом пуле — честный фолбэк.
  const maxDiff = String(level || '').toLowerCase() === 'beginner' ? 0 : 3;
  const withinLevel = pool.filter((e) => (ARM_DIFF_RANK[String(e.difficulty || 'intermediate')] ?? 1) <= maxDiff);
  const usable = withinLevel.length ? withinLevel : pool;
  // 26.10.2026: ротаторы плеча. У армрестлеров наружная ротация слабее
  // внутренней (ER/IR ≈ 0.57 при нормативе 0.64–0.66 — Gonzaga/Pascoa,
  // Acta Ortop Bras 2026, PMID 41696553), а пул shoulder_stab содержал обе
  // ротации с равным fatigueCost — стабильная сортировка ставила ПЕРВОЙ
  // внутреннюю, поэтому наружная не попадала в план вообще (8 недель подряд
  // только «внутренняя ротация на резине»). Наружная ротация — приоритет
  // пула: она защищает плечо, внутреннюю и так грузят жимы/боковое.
  const erBoost = (e: (typeof ARM_EXERCISES)[number]): number =>
    mLow === 'shoulder_stab' &&
    String(e.substitutionGroup || '')
      .toLowerCase()
      .includes('shoulder_ext')
      ? 3
      : 0;
  const selectorOpts = { style: technique || '', level, avoidAxialLoad, fewerCompound };
  usable.sort((a, b) => {
    // ARM-R02: селектор v2 (скоринг стиля/SFR/усталости) в режимах/новых флагах;
    // legacy-вызовы без mode/path/флагов сохраняют прежний порядок байт-в-байт.
    // Приоритеты плечевой наружной ротации и выбранного снаряда платформы
    // (erBoost/implementBias) остаются выше скоринга v2.
    if (useV2Selection) {
      const erA = erBoost(a);
      const erB = erBoost(b);
      if (erB !== erA) return erB - erA;
      const biasA = implementBias?.has(a.id) ? 1 : 0;
      const biasB = implementBias?.has(b.id) ? 1 : 0;
      if (biasB !== biasA) return biasB - biasA;
      const sa = scoreArmExerciseCandidate(a, selectorOpts);
      const sb = scoreArmExerciseCandidate(b, selectorOpts);
      if (sb !== sa) return sb - sa;
    }
    const boostA = techniqueBoost(a);
    const boostB = techniqueBoost(b);
    if (boostB !== boostA) return boostB - boostA;
    const erA = erBoost(a);
    const erB = erBoost(b);
    if (erB !== erA) return erB - erA;
    // P2: приоритет выбранного снаряда платформы (gripImplement).
    const biasA = implementBias?.has(a.id) ? 1 : 0;
    const biasB = implementBias?.has(b.id) ? 1 : 0;
    if (biasB !== biasA) return biasB - biasA;
    return role === 'primary' ? b.fatigueCost - a.fatigueCost : a.fatigueCost - b.fatigueCost;
  });
  // Акценты головок бицепса (опция): нечётные недели — длинная (наклон),
  // чётные — короткая (Скотт). Объём один, меняется вариант; эвристика, не норма.
  if (bicepsEmphasis && mLow === 'biceps_long') {
    const wantLong = Math.max(1, Math.round(Number(week) || 1)) % 2 === 1;
    const long = usable.find((e) => /incline|bicep_curl_long/i.test(`${e.id} ${e.substitutionGroup}`));
    const short = usable.find((e) => /preacher|bicep_curl_short/i.test(`${e.id} ${e.substitutionGroup}`));
    const pick = wantLong ? long : short;
    if (pick) return pick;
  }
  // P1-5: ротация по неделям внутри группы замены (до 5 вариантов, детерминированно).
  if (rotationOn && usable.length > 1) {
    const span = Math.min(week >= 5 ? 5 : 3, usable.length);
    return usable[(Math.max(1, Math.round(week)) - 1) % span];
  }
  return usable[0];
}

function workingAngleFor(
  muscle: string,
  week: number,
  sessionIdx: number,
  technique?: string,
  history?: Record<string, ArmWorkingAngle[]>,
): ArmWorkingAngle {
  // Техника-специфичные РУ (Kuznetsov I+II, TAWF Hook/Toproll/Press)
  if (technique === 'hook' && ['supinators', 'brachialis', 'biceps_long', 'wrist_flexors'].includes(muscle)) {
    const dirs: Array<'to_little' | 'to_middle' | 'to_thumb'> = ['to_middle', 'to_thumb', 'to_middle'];
    const elbows: Array<90 | 110 | 120> = [90, 90, 110];
    const forearms: Array<'pronated' | 'neutral' | 'supinated'> = ['supinated', 'supinated', 'neutral'];
    const idx = (week + sessionIdx) % 3;
    return { elbowDeg: elbows[idx], wrist: 'flexed' as const, forearm: forearms[idx], direction: dirs[idx] };
  }
  if (technique === 'toproll' && ['pronators', 'risers', 'brachioradialis', 'wrist_flexors'].includes(muscle)) {
    const dirs: Array<'to_little' | 'to_middle' | 'to_thumb'> = ['to_little', 'to_little', 'to_middle'];
    const elbows: Array<90 | 110 | 120> = [110, 110, 120];
    const forearms: Array<'pronated' | 'neutral' | 'supinated'> = ['pronated', 'pronated', 'neutral'];
    const idx = (week + sessionIdx) % 3;
    return { elbowDeg: elbows[idx], wrist: 'flexed' as const, forearm: forearms[idx], direction: dirs[idx] };
  }
  if (technique === 'press' && ['side_pressure', 'shoulder_stab', 'core_anchor'].includes(muscle)) {
    const dirs: Array<'to_little' | 'to_middle' | 'to_thumb'> = ['to_thumb', 'to_thumb', 'to_middle'];
    const elbows: Array<90 | 110 | 120> = [120, 110, 120];
    const forearms: Array<'pronated' | 'neutral' | 'supinated'> = ['neutral', 'neutral', 'neutral'];
    const idx = (week + sessionIdx) % 3;
    return { elbowDeg: elbows[idx], wrist: 'neutral' as const, forearm: forearms[idx], direction: dirs[idx] };
  }
  const dirs: Array<'to_little' | 'to_middle' | 'to_thumb'> = ['to_little', 'to_middle', 'to_thumb'];
  const wrists: Array<'flexed' | 'neutral' | 'extended'> = ['flexed', 'neutral', 'extended'];
  const forearms: Array<'pronated' | 'supinated' | 'neutral'> = ['pronated', 'neutral', 'supinated'];
  const elbows: Array<90 | 110 | 120> = [90, 110, 120];
  // Ротация с учётом истории чтобы не повторять 2 дня подряд
  let idx = (week + sessionIdx) % 3;
  if (history && history[muscle] && history[muscle].length > 0) {
    const last = history[muscle][history[muscle].length - 1];
    if (last.direction === dirs[idx]) idx = (idx + 1) % 3;
  }
  return {
    elbowDeg: elbows[idx % 3],
    wrist: wrists[idx % 3],
    forearm: forearms[idx % 3],
    direction: dirs[idx % 3],
  };
}

function setsFor(muscle: string, character: string, week: number, targetSets: number, freq: number): number {
  const perSession = Math.max(1, Math.round(targetSets / Math.max(1, freq)));
  if (character === 'тяж') return Math.min(perExerciseCap(muscle), Math.max(2, perSession));
  // 28.11.2026: 'техника' имела пол 2 сета на упражнение — пиковая неделя
  // (weekMult 0.45) не могла опуститься ниже ~50 сетов, и тейпер был фиктивным.
  if (character === 'техника') return Math.max(1, Math.min(3, perSession));
  if (character === 'памп') return Math.max(2, Math.min(4, perSession + 1));
  // Делод: недельный множитель (0.6) уже применён к target — дополнительный
  // ×0.6 внутри setsFor делал делод 36% базы вместо 60% (двойной срез).
  if (character === 'лёг') return Math.max(1, Math.min(3, perSession));
  return perSession;
}

function repsFor(muscle: string, character: string, phase: string): [number, number] {
  // Плечевые стабилизаторы — всегда high-rep 12–20, даже в «тяжёлую» сессию:
  // иначе checkShoulderGuard ругается на reps<12 у каждого тяжёлого упражнения
  // (аудит 2026-12: guard и билдер противоречили друг другу).
  if (muscle === 'shoulder_stab') return [12, 20];
  if (muscle === 'side_pressure') return phase === 'deload' ? [8, 12] : character === 'тяж' ? [3, 6] : [8, 12];
  if (['grip_support', 'grip_pinch', 'grip_crush'].includes(muscle)) {
    if (character === 'тяж') return [3, 6];
    return [8, 12];
  }
  if (['wrist_flexors', 'pronators', 'supinators', 'risers'].includes(muscle)) {
    if (phase === 'deload') return [12, 20];
    if (character === 'техника') return [10, 15];
    if (character === 'памп') return [12, 20];
    return [6, 10];
  }
  if (character === 'тяж') return [5, 8];
  if (character === 'техника') return [8, 12];
  return [10, 15];
}

function rirFor(character: string, phase: string, week: number, technique?: string): number {
  if (phase === 'deload') return 4;
  if (phase === 'peaking') return character === 'тяж' ? 2 : 3;
  // Drift по фазе: intensification −1 каждые 2 недели (как BB FOCUS_RIR_TABLE)
  let drift = 0;
  if (phase === 'intensification') drift = Math.floor(((week - 1) % 6) / 2); // 0,0,1,1,2,2 → но кап 1
  drift = Math.min(1, drift);
  // Рампа внутри 4-недельного блока: от большего запаса к меньшему (3,2,2,1 → 2,2,1,1)
  const wInBlock = (Math.max(1, week) - 1) % 4;
  const baseTяж = wInBlock === 0 ? 3 : wInBlock < 3 ? 2 : 1;
  if (character === 'тяж') return Math.max(1, Math.min(4, baseTяж + (phase === 'intensification' ? -drift : 0)));
  if (character === 'техника') return 3 - (phase === 'intensification' ? drift : 0);
  if (character === 'памп') return 2;
  return 3;
}

/**
 * Вес сета = workMax мышцы × % дня. Вес НЕ выдумывается: без явного workMax
 * своей мышцы (или алиаса wrist/grip/pron/sup) возвращается 0 — «вес по RIR»,
 * а не чужое число.
 *
 * 26.10.2026 было→стало: фолбэк `workMax['default']` подставлял массу тела
 * (UI писал `default = bodyWeightKg`) как максимум КАЖДОЙ мышцы — атлет 80 кг
 * получал пронацию-пульсы 15×65.5 кг и «внутреннюю ротацию на резине» 54.5 кг.
 * Теперь default игнорируется: неизвестный максимум честно помечается
 * «вес ориентир», а не превращается в опасное число.
 */
function weightForMuscle(muscle: string, workMax: Record<string, number>, pct: number): number {
  const low = muscle.toLowerCase();
  let max = workMax[low];
  if (max == null || Number(max) <= 0) {
    // Legacy-ключ biceps_short: планировщик работает на biceps_long
    // (canonicalizeArmMuscle), но профиль может хранить старый ключ (review 2026-12).
    if (low === 'biceps_long' && workMax['biceps_short'] != null) max = workMax['biceps_short'];
    else if (workMax['wrist'] != null && low.includes('wrist')) max = workMax['wrist'];
    else if (workMax['grip'] != null && low.includes('grip')) max = workMax['grip'];
    else if (workMax['pron'] != null && low.includes('pron')) max = workMax['pron'];
    else if (workMax['sup'] != null && low.includes('sup')) max = workMax['sup'];
    else max = 0;
  }
  const value = Number(max);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * pct * 2) / 2;
}

/**
 * Волна 20: единый итоговый workMax (ключи мышц/legacy) для сборки, инъекций и UI.
 * Порядок слияния 1-в-1 с `buildArmPlan` (`arm-builder.engine.ts` — «Бенчи → workMax»):
 *   1) бенчи (`workMaxFromBenchmarks(bench)`) — оценочная база;
 *   2) явный `workMax` пользователя — приоритетнее бенчей;
 *   3) калибровка (`calibrateArmWorkMax(calibration)`) — только там, где явного
 *      максимума ещё нет.
 * `workMaxByExercise` (вес по exerciseId) сюда НЕ входит: он применяется точечно
 * к весу конкретного упражнения в `buildArmPlan`.
 */
export function effectiveArmWorkMax(input: {
  workMax?: Record<string, number> | null;
  bench?: ArmBuilderInput['bench'];
  calibration?: ArmBuilderInput['calibration'];
}): Record<string, number> {
  const merged: Record<string, number> = {};
  try {
    if (input?.bench && typeof input.bench === 'object' && Object.keys(input.bench).length > 0) {
      const patch = workMaxFromBenchmarks(input.bench as any) || {};
      for (const [k, v] of Object.entries(patch)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) merged[k] = n;
      }
    }
  } catch {
    /* бенчи недоступны — пустая база */
  }
  if (input?.workMax && typeof input.workMax === 'object') {
    for (const [k, v] of Object.entries(input.workMax)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) merged[k] = n;
    }
  }
  try {
    if (Array.isArray(input?.calibration) && input.calibration.length) {
      const cal = calibrateArmWorkMax(input.calibration);
      for (const [k, v] of Object.entries(cal?.workMaxPatch || {})) {
        const n = Number(v);
        if (!(Number(merged[k]) > 0) && Number.isFinite(n) && n > 0) merged[k] = n;
      }
    }
  } catch {
    /* калибровка недоступна — веса без патча */
  }
  return merged;
}

/**
 * Волна 20: валидированная карта MEV-оверрайдов из калибровки MEV по факту
 * (`arm-mev-calibration`): конечный целый `mevSuggested` ≥ 0, ключ — каноническая
 * ARM-мышца, кламп [0; MRV лендмарксов уровня]. Битый/пустой вход → {}.
 * Один источник для билдера (volumeTargets) и финализатора (MEV-floor/диагностика).
 */
export function armMevCalibrationOverrides(
  calibration: ArmMevCalibrationResult | null | undefined,
  level: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const rows: unknown[] = Array.isArray(calibration?.perMuscle) ? calibration!.perMuscle : [];
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') continue;
      const row = raw as { muscle?: unknown; mevSuggested?: unknown };
      const muscle = canonicalizeArmMuscle(row.muscle);
      if (!muscle || !(ARM_MUSCLES as readonly string[]).includes(muscle)) continue;
      const suggested = row.mevSuggested;
      if (typeof suggested !== 'number' || !Number.isFinite(suggested) || !Number.isInteger(suggested) || suggested < 0)
        continue;
      const lm = getArmLandmarks(level, muscle);
      out[muscle] = Math.max(0, Math.min(Math.round(lm.mrv), suggested));
    }
  } catch {
    return {};
  }
  return out;
}

/** Волна 20: русские подписи вердикта боль-монитора для rationale (без машинных токенов). */
const ARM_PAIN_VERDICT_RU: Record<string, string> = {
  ok: 'норма',
  caution: 'осторожно',
  deload: 'разгрузка',
  stop: 'стоп-нагрузка',
  no_data: 'нет данных',
};

/** Волна 20: русские подписи режима адаптивного тейпера для rationale. */
const ARM_ADAPTIVE_TAPER_MODE_RU: Record<string, string> = {
  standard: 'стандартный',
  deload: 'разгрузочный',
  hold: 'удержание',
  extended: 'расширенный',
};

/** Русские подписи уровня для rationale (машинные level-коды не меняются). */
const ARM_BUILDER_LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'на курсе',
};

/** Русские подписи фаз в строке периодизации rationale. */
const ARM_BUILDER_PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  deload: 'делод',
  peaking: 'пик',
};

/** Таблица 3/2/1: машинные tableKind (moderate/heavy/stress) → русские подписи. */
const ARM_TABLE_KIND_RU: Record<string, string> = {
  moderate: 'умеренная',
  heavy: 'тяжёлая',
  stress: 'стресс',
};

export function buildArmPlan(input: ArmBuilderInput): ArmPlan {
  const resolved = resolveArmInput(input);
  const eff = resolved.input;
  const allocation = computeArmVolumeAllocation(eff);
  const autoDeloadReason = armAutoDeloadReason(eff);
  const weeks = Math.max(1, Math.min(52, Math.round(eff.weeks || 8)));
  const discipline = eff.discipline || 'armwrestling';
  const technique = eff.technique || 'balanced';
  const goal = eff.goal || 'strength';
  const level = eff.level || 'intermediate';
  const scheduleDecision = resolveArmSchedule(eff);
  const pattern = scheduleDecision.pattern;
  const equipment = resolved.effectiveEquipment;
  const favorite = eff.favoriteExercises || [];
  const excluded = eff.excludedExercises || [];
  const injuries = eff.injuries || [];
  const mobilityRestrictions = eff.mobilityRestrictions || [];
  const selectionWarnings: string[] = resolved.warnings.slice();
  const v2Rules: string[] = [...resolved.appliedRules, ...allocation.appliedRules];
  const v2Factors: string[] = [...allocation.factors];
  const useV2Selection = !!(eff.mode || eff.path || eff.fewerCompound || eff.avoidAxialLoad);
  if (useV2Selection) {
    v2Rules.push('selectorV2');
    v2Factors.push('выбор упражнений: скоринг v2 (стиль/уровень/SFR/усталость; эвристика)');
  }
  const pedContextLines: string[] = [];
  let armPedContext: any = null;
  let pedApply: ReturnType<typeof applyArmPedContext> | null = null;
  try {
    if (
      eff.pedContext &&
      typeof eff.pedContext === 'object' &&
      ('ageGatePassed' in eff.pedContext || 'medicalFlags' in eff.pedContext)
    ) {
      armPedContext = eff.pedContext;
    } else if (eff.pedContext || eff.pedStatus || eff.pharmaPhase || eff.linkedSubstances) {
      const rawPed: any = eff.pedContext && typeof eff.pedContext === 'object' ? eff.pedContext : {};
      armPedContext = buildArmPedContext({
        ...rawPed,
        ...(eff.pedStatus ? { status: eff.pedStatus } : {}),
        ...(eff.pharmaPhase ? { phase: eff.pharmaPhase } : {}),
        ...(eff.linkedSubstances ? { substances: eff.linkedSubstances } : {}),
        ...(eff.pedDoses ? { pedDoses: eff.pedDoses } : {}),
        ...(eff.courseIntensity ? { courseIntensity: eff.courseIntensity } : {}),
        ...(eff.ageYears != null ? { ageYears: eff.ageYears } : {}),
        ...(eff.sex ? { sex: eff.sex } : {}),
      });
    }
    if (armPedContext) {
      pedApply = applyArmPedContext(eff as any, armPedContext);
      for (const r of pedApply.appliedRules) if (!v2Rules.includes(r)) v2Rules.push(r);
      for (const w of pedApply.warnings) selectionWarnings.push(w);
      for (const e of pedApply.explanations) pedContextLines.push(e);
      pedContextLines.push(armPedHonestyLine(armPedContext));
      v2Rules.push(`pedPhase:${armPedContext.phase}`);
      v2Factors.push(
        `PED-контекст: фаза ${armPedContext.phase}, буст ${pedApply.effective.pedBoostAllowed ? 'разрешён (существующие эвристики)' : 'отключён'}`,
      );
    }
  } catch {
    armPedContext = null;
    pedApply = null;
    selectionWarnings.push('PED-контекст недоступен — план без ПЭД-допущений.');
  }
  if (scheduleDecision.auto) v2Rules.push('autoSplit');
  const selectionWarningKeys = new Set<string>();
  const addSelectionWarning = (key: string, text: string) => {
    if (selectionWarningKeys.has(key)) return;
    selectionWarningKeys.add(key);
    selectionWarnings.push(text);
  };
  // Нормализуем алиасы (cup_medial → wrist_flexors, пробелы/регистр), чтобы приоритет
  // weak/focus действовал и для legacy-ключей из диагностики/старых планов.
  const weakPoints = (input.weakPoints || []).map((s) => normalizeArmMuscle(String(s ?? ''))).filter(Boolean);
  const weakPointSet = new Set(weakPoints);
  // Сильные стороны: только канонические мышцы и не пересекаются со слабыми зонами
  // (слабая зона приоритетнее — безопасность важнее «поддержки»).
  const strongPoints = Array.from(
    new Set(
      (input.strongPoints || [])
        .map((s) => normalizeArmMuscle(String(s ?? '')))
        .filter((m) => (ARM_MUSCLES as readonly string[]).includes(m) && !weakPointSet.has(m)),
    ),
  );
  const focusGroup = input.focusGroup ? normalizeArmMuscle(String(input.focusGroup)) : undefined;
  // P2: выбранный снаряд платформы (gripImplement) — приоритет в пулах хвата (иначе undefined).
  const implementBias = (() => {
    try {
      const gi = String((input as any).gripImplement || '');
      return gi && IMPLEMENT_BIAS_IDS[gi] ? new Set(IMPLEMENT_BIAS_IDS[gi]) : undefined;
    } catch {
      return undefined;
    }
  })();

  // PRO A–J: оркестратор вызывается после расчёта фаз/тейпера (ниже) — чтобы передать
  // недельный контекст спарринг-гейту (P3 #19); без него поведение applyArmPro прежнее.
  // PRO-5 G1: честная деградация — каждая опциональная ветка пишет причину, а не молчит.
  const degraded: string[] = [];
  const markDegraded = (reason: string) => {
    degraded.push(reason);
  };
  // PRO-5 P1: safety-гейты (без входов — no-op, старые планы целы).
  let pro5safety = applyPro5Safety({});
  try {
    const toStart = ((): number | null => {
      const iso = String((input as any).competitionDateIso || (input as any).calStartIso || '');
      if (!iso) return null;
      // 28.11.2026: date-only парсился как UTC, а якорь — «сейчас», хотя авто-пик
      // считает от planStartWeek. Теперь оба идут от канона local-date.
      const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
      const parseDay = (s: string): Date | null => (DATE_ONLY.test(s) ? parseLocalIsoDate(s) : new Date(s));
      const target = parseDay(iso);
      if (!target || Number.isNaN(target.getTime())) return null;
      // Явный якорь planStartWeek; без него — сегодня (локальный канон), но
      // safety-gate «защита + старт ≤2 нед» НЕ пропускается. Для Worker/UI
      // детерминизма конструктор всегда передаёт planStartWeek явно.
      const isoStart = String((input as any).planStartWeek || '');
      const anchor = isIsoDate(isoStart) ? parseLocalIsoDate(isoStart) : parseLocalIsoDate(localIsoDate());
      if (!anchor || Number.isNaN(anchor.getTime())) return null;
      return Math.max(0, Math.round((target.getTime() - anchor.getTime()) / (7 * 86400000)));
    })();
    pro5safety = applyPro5Safety({
      axisCheck: (input as any).axisCheck,
      warmupDone: (input as any).warmupDone,
      elbowPain:
        (input as any).elbowPain ??
        (Array.isArray((input as any).diary)
          ? Math.max(0, ...((input as any).diary as any[]).map((d: any) => Number(d.elbowPain ?? 0)))
          : 0),
      hookCapSets: (input as any).hookCapSets,
      technique,
      level,
      weeksToStart: toStart,
    });
  } catch {
    markDegraded('PRO-5 safety недоступен — гейты пропущены');
  }
  // Бенчи → workMax: явный workMax пользователя приоритетнее.
  // Волна 20: единый хелпер `effectiveArmWorkMax` — тот же merge-порядок
  // (бенчи → явный workMax → калибровка только в пустые ключи), что в UI/хабе.
  // Карта до калибровки нужна для точного `calibrationLines.applied`.
  const preCalibrationWorkMax = effectiveArmWorkMax({ bench: input.bench, workMax: input.workMax });
  const mergedWorkMax: Record<string, number> = effectiveArmWorkMax({
    bench: input.bench,
    workMax: input.workMax,
    calibration: input.calibration,
  });
  // Аудит 2026-11 (P0-1): калибровка из теста — только там, где пользователь не задал
  // максимум явно. Значения оценочные/замеренные, confidence честно едет в rationale.
  let calibrationLines: string[] = [];
  if (Array.isArray(input.calibration) && input.calibration.length) {
    try {
      const cal = calibrateArmWorkMax(input.calibration);
      const applied: Record<string, number> = {};
      for (const k of Object.keys(cal.workMaxPatch)) {
        if (!(Number(preCalibrationWorkMax[k]) > 0) && Number(mergedWorkMax[k]) > 0) {
          applied[k] = mergedWorkMax[k];
        }
      }
      calibrationLines = [
        `🧪 Калибровка (${cal.confidence}): ${
          Object.entries(applied)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ') || 'применять нечего (явный workMax важнее)'
        }.`,
        ...cal.notes,
      ];
    } catch {
      markDegraded('калибровка недоступна — веса без патча');
    }
  }

  // TOP T1/T2a/T7a: матчап + RFD + L/R — всё gated на новых опциональных полях (старые входы дают factor 1)
  let matchupPlan: ReturnType<typeof profileOpponent> | null = null;
  try {
    if (input.oppStyle != null || input.oppHand != null || input.weightDeltaKg != null) {
      matchupPlan = profileOpponent({
        myTechnique: technique,
        oppStyle: input.oppStyle,
        oppHand: input.oppHand,
        weightDeltaKg: input.weightDeltaKg,
        strapExpected: input.strapExpected,
      });
    }
  } catch {
    matchupPlan = null;
    markDegraded('матчап недоступен — объём без поправки на оппонента');
  }
  let rfdNote: string | null = null;
  try {
    if (input.rfd === true || input.explosivePct != null || input.fastPct != null || input.slowIndex != null) {
      const rfd = buildRfdSession({
        explosivePct: input.explosivePct,
        fastPct: input.fastPct,
        slowIndex: input.slowIndex,
        level,
        phase: 'intensification',
      });
      rfdNote = rfd.allowed ? localizeRfdText(rfd.note) : null;
    }
  } catch {
    rfdNote = null;
    markDegraded('RFD-блок недоступен — скоростной протокол пропущен');
  }
  const rfdOn = rfdNote != null;
  let lrNote: string | null = null;
  let lrWeak: string | null = null;
  let lrPct: number | null = null;
  try {
    if (input.leftKg != null || input.rightKg != null) {
      const lr = planLrSplit({ leftKg: input.leftKg, rightKg: input.rightKg });
      if (lr.asymmetryPct != null && lr.asymmetryPct >= 7) {
        lrNote = `L/R сплит: ${localizeArmHandsText(lr.note)}`;
        lrWeak = lr.weakArm ? armHandRu(lr.weakArm) : null;
        lrPct = lr.asymmetryPct;
      }
    }
  } catch {
    lrNote = null;
    lrWeak = null;
    lrPct = null;
    markDegraded('L/R-сплит недоступен — добивка пропущена');
  }
  // TOP wave-5: Table-IQ рычаги в объём (только при журнале схваток)
  let iqPlan: ReturnType<typeof analyzeTableIq> | null = null;
  try {
    const bouts = (input as any).bouts;
    if (Array.isArray(bouts) && bouts.length) iqPlan = analyzeTableIq({ bouts });
  } catch {
    iqPlan = null;
    markDegraded('Table-IQ недоступен — рычаги фолов/срывов не применены');
  }

  // MRV multipliers — через adaptForPEDs с tendonCap 1.5×
  // ARM-R06: при переданном ArmPedContext используем только разрешённые контекстом
  // дозы/интенсивность (существующие эвристики; без новых доз/порогов).
  let pedMult = 1;
  let pedAdapt: any = null;
  const pedDosesForPlan: Record<string, number> | undefined = pedApply
    ? pedApply.effective.pedBoostAllowed
      ? pedApply.effective.pedDoses
      : undefined
    : input.pedDoses;
  const pedIntensityForPlan = pedApply ? pedApply.effective.courseIntensity : input.courseIntensity;
  if (pedDosesForPlan && Object.keys(pedDosesForPlan).length > 0) {
    const canonicalDoses: Record<string, number> = {};
    for (const [rawId, rawDose] of Object.entries(pedDosesForPlan)) {
      const cls = classifyPed(rawId);
      const type = cls.startsWith('aas_')
        ? 'AAS'
        : cls === 'insulin'
          ? 'insulin'
          : cls === 'mgf'
            ? 'MGF'
            : cls === 'igf'
              ? 'IGF1'
              : cls === 'gh'
                ? 'GH'
                : null;
      const dose = Number(rawDose);
      if (type && Number.isFinite(dose)) canonicalDoses[type] = (canonicalDoses[type] || 0) + dose;
    }
    let raw = 1;
    try {
      const activePeds = Object.keys(canonicalDoses) as Array<'AAS' | 'insulin' | 'MGF' | 'IGF1' | 'GH'>;
      const adapt = adaptForPEDs(activePeds, { default: 10 } as any, canonicalDoses, pedIntensityForPlan as any);
      raw = adapt.combinedMrvMultiplier || 1;
    } catch {
      markDegraded('PED-адаптация недоступна — MRV boost отключён');
    }
    const tendonCap = 1.5;
    pedMult = raw <= tendonCap ? raw : tendonCap + (raw - tendonCap) * 0.4;
    pedMult = Math.max(1, Math.min(1.7, pedMult));
    pedAdapt = { combinedMrvMultiplier: pedMult };
  }
  let pedNote: string | null = null;
  try {
    pedNote = pedHonestyNote(pedDosesForPlan as any);
  } catch {
    markDegraded('PED-пометка недоступна');
  }
  if (pedNote) {
    pedMult = 1;
    pedAdapt = null;
    markDegraded('неизвестный PED: MRV boost отключён');
  }
  let recoveryMult = computeArmRecoveryMult({
    bodyFat: input.bodyFat,
    leanMass: input.leanMass,
    hrvMs: eff.hrvMs,
    sleepHours: eff.sleepHours,
    stressLevel: eff.stressLevel,
  });
  // ARM-R02: явные HRV-baseline/болезненность/ручной множитель (только если заданы).
  if (eff.hrvMs != null && Number(eff.hrvBaselineMs) > 0) {
    const rel = Number(eff.hrvMs) / Number(eff.hrvBaselineMs);
    const f = Math.max(0.88, Math.min(1.12, 0.75 + rel * 0.25));
    recoveryMult *= f;
    v2Rules.push('hrvBaselineMs');
    v2Factors.push(`HRV ${eff.hrvMs} vs baseline ${eff.hrvBaselineMs}: recovery ×${f.toFixed(2)} (эвристика)`);
  }
  if (eff.hrvBaselineZ != null) {
    const f = Math.max(0.88, Math.min(1.12, 1 + Number(eff.hrvBaselineZ) * 0.03));
    recoveryMult *= f;
    v2Rules.push('hrvBaselineZ');
    v2Factors.push(`HRV z=${eff.hrvBaselineZ}: recovery ×${f.toFixed(2)} (эвристика)`);
  }
  if (eff.recoveryMultOverride != null) {
    recoveryMult = Math.max(0.6, Math.min(1.5, Number(eff.recoveryMultOverride)));
    v2Rules.push('recoveryMultOverride');
    v2Factors.push(`recoveryMultOverride=${recoveryMult} (PRO-оверрайд)`);
  }
  if (eff.trainingYears != null) {
    v2Rules.push(`trainingYears:${eff.trainingYears}`);
    v2Factors.push(`стаж ${eff.trainingYears} лет (интерпретация объёма/предупреждений)`);
  }
  const labMult = input.labMrvMultiplier ? Math.max(0.6, Math.min(1.4, input.labMrvMultiplier)) : 1;
  const nutritionMult = computeNutritionMult({
    calorieSurplus: input.calorieSurplus,
    proteinPerKg: input.proteinPerKg,
  });
  // Tendon: beginner 0.7 первые 4 недели, intermediate 0.85, иначе 1 — как GripStrength F1
  const tendonMultGlobal = level === 'beginner' ? 0.7 : level === 'intermediate' ? 0.85 : 1;
  // Seeded RNG для детерминизма (как BB planner-carb-periodization he_planner_gen_salt)
  const seedBase = hashString(
    `${discipline}|${technique}|${level}|${goal}|${pattern.id}|${weeks}|${(input.weakPoints || []).join(',')}|${focusGroup || ''}${
      strongPoints.length ? `|strong:${strongPoints.join(',')}` : ''
    }`,
  );
  const rng = seededRng(seedBase);
  // PRO-5 G3: распил correctionPct (legacy — фолбэк обоих новых полей).
  let progRates = { cyclePctPerWeek: 0, mesoRate: 1.025, migrated: false };
  try {
    progRates = resolveProgressionRates(input as any);
  } catch {
    markDegraded('прогрессия: ставки по умолчанию');
  }
  // PRO-5 G6: живой ACWR по sRPE-дневнику (без diary — ровно 1, старые планы целы).
  let acwrMult = 1;
  let acwrNote: string | null = null;
  let acwrZone: 'ok' | 'caution' | 'danger' | 'none' = 'none';
  try {
    const acwr = acwrMultFor({ diary: (input as any).diary });
    acwrMult = acwr.mult;
    acwrNote = acwr.note;
    acwrZone = acwr.zone;
  } catch {
    acwrMult = 1;
    acwrZone = 'none';
    markDegraded('ACWR недоступен — объём без поправки дневника');
  }
  // PRO-PLAN: стиль прогрессии (дефолт auto = историческое поведение).
  // ARM-R02: loadStrategy расширяет/переопределяет progressionStyle.
  const mappedLoadStrategy = ((): 'auto' | 'linear' | 'double' | 'wave' | null => {
    const ls = eff.loadStrategy;
    if (!ls || ls === 'auto') return null;
    if (ls === 'linear') return 'linear';
    if (ls === 'double' || ls === 'double_progression') return 'double';
    if (ls === 'wave' || ls === 'mixed_weekly') return 'wave';
    if (ls === 'rpe_based' || ls === 'top_set_backoff') return 'auto';
    return null;
  })();
  const progressionStyle = (mappedLoadStrategy || (input as any).progressionStyle || 'auto') as
    'auto' | 'linear' | 'double' | 'wave';
  if (eff.loadStrategy) {
    v2Rules.push(`loadStrategy:${eff.loadStrategy}`);
    v2Factors.push(`loadStrategy=${eff.loadStrategy} → progressionStyle=${progressionStyle} (эвристика)`);
  }
  // labWarnings уже учтены в labMult, но tendonWarnings отдельно

  // PRO-PLAN P0-1: обратная связь «план ↔ факт» — факт дневника важнее плановой
  // ставки: beat → ставка, on_track → 1.0, stalled → −2%, нет данных → ставка.
  // Без diarySessions/previousPlan — пусто и поведение байт-в-байт.
  let factFeedback: ReturnType<typeof armFactFeedback> = { muscles: [], summary: '', stalled: [], beats: [] };
  const feedbackWarnings: string[] = [];
  try {
    const fs = (input as any).diarySessions;
    if (Array.isArray(fs) && fs.length > 0 && input.previousPlan) {
      factFeedback = armFactFeedback(input.previousPlan as any, fs, { windowDays: 28 });
    }
  } catch {
    markDegraded('обратная связь по дневнику недоступна — кросс-мезо по плановой ставке');
  }

  // Cross-mesocycle continuity: если есть previousPlan — используем его финальные веса как базу для прогрессии (факт-ставка или +2.5%/мезоцикл)
  let crossMesoWorkMax: Record<string, number> | null = null;
  if (input.previousPlan && (input.previousPlan as any).weeks && Array.isArray((input.previousPlan as any).weeks)) {
    try {
      const prev = input.previousPlan as any;
      const lastWeek = prev.weeks[prev.weeks.length - 1];
      if (lastWeek && lastWeek.sessions) {
        crossMesoWorkMax = {};
        // 26.10.2026 было→стало: в базу клался РАБОЧИЙ вес прошлой недели
        // (~0.82 × максимум), и на него снова умножался pct — следующий мезоцикл
        // проседал на ~18%, а при заданном workMax условие baseFromPrev > curMax
        // не срабатывало вовсе (прогрессии не было). Теперь берём максимум
        // прошлого плана (inputSnapshot.workMax), иначе восстанавливаем из
        // рабочего веса по % дня.
        const prevMaxes: Record<string, number> = (prev.inputSnapshot && prev.inputSnapshot.workMax) || {};
        for (const sess of lastWeek.sessions) {
          for (const ex of sess.exercises || []) {
            const mus = (ex.muscle || '').toString().toLowerCase();
            const w = ex.workSets && ex.workSets[0] ? Number(ex.workSets[0].weight) : 0;
            if (!mus || !Number.isFinite(w) || w <= 0) continue;
            let impliedMax = Number(prevMaxes[mus]);
            if (!Number.isFinite(impliedMax) || impliedMax <= 0) impliedMax = 0;
            // 28.11.2026 (review): явный workMax прошлого плана — это максимум на
            // СТАРТЕ цикла; внутри цикла он вырос (correctionPct). Поэтому база =
            // max(входной максимум, рабочий вес последней недели ÷ % дня), иначе
            // следующий мезоцикл откатывался на ~18%.
            {
              const ch = String(ex.character || '');
              const pct = ch === 'тяж' ? 0.82 : ch === 'техника' ? 0.6 : ch === 'памп' ? 0.68 : 0.65;
              const impliedFromWeight = w / pct;
              if (impliedFromWeight > impliedMax) impliedMax = impliedFromWeight;
            }
            // Per-muscle ставка: факт дневника > общая кросс-мезо ставка.
            const rate = factRateFor(mus, factFeedback.muscles, progRates.mesoRate);
            const progressed = Math.round(impliedMax * rate * 2) / 2;
            if (!crossMesoWorkMax[mus] || progressed > crossMesoWorkMax[mus]) crossMesoWorkMax[mus] = progressed;
          }
        }
      }
    } catch {
      markDegraded('предыдущий план недоступен — кросс-мезо прогрессия пропущена');
    }
  }

  // Build specialization schedule
  const specSchedule = buildArmSchedule({
    focusGroup,
    weakPoints,
    specialization: !!input.specialization,
    totalWeeks: weeks,
    explicitBlocks: input.specializationSchedule,
  });

  // MRV per muscle — с tendonCap раздельно + техника-спец + humerus
  const mrvByMuscle: Record<string, number> = {};
  // Спец-фактор, запечённый в MRV. В баланс-неделях он снимается точечно (см. цикл недель).
  const planSpecFactor: Record<string, number> = {};
  const specTargetsAll = specSchedule.blocks.flatMap((b) => b.targets);
  // Сильные зоны получают поддерживающий объём ×0.9 (если не weak/focus/цель спец-блока):
  // восстановление уходит на слабые зоны. Вход необязательный — без strongPoints поведение прежнее.
  const strongSupportMuscles: string[] = [];
  for (const m of ARM_MUSCLES) {
    const base = getArmLandmarks(level, m).mrv;
    const specFactor = specializationMrvFactor(m, specTargetsAll, weakPoints, focusGroup);
    planSpecFactor[m] = specFactor;
    const isStrongSupport =
      strongPoints.includes(m) && !weakPoints.includes(m) && m !== focusGroup && !specTargetsAll.includes(m);
    const strongFactor = isStrongSupport ? 0.9 : 1;
    if (isStrongSupport) strongSupportMuscles.push(m);
    // Техника-спец ×1.3 (hook/toproll/press) — доминирующие мышцы получают +30%
    let techFactor = 1;
    const tLow = technique.toLowerCase();
    if (tLow === 'hook' && ['supinators', 'brachialis', 'wrist_flexors', 'back_pressure', 'biceps_long'].includes(m))
      techFactor = 1.3;
    else if (
      tLow === 'toproll' &&
      ['pronators', 'risers', 'brachioradialis', 'wrist_flexors', 'back_pressure'].includes(m)
    )
      techFactor = 1.3;
    else if (tLow === 'press' && ['side_pressure', 'shoulder_stab', 'core_anchor'].includes(m)) techFactor = 1.3;
    // Tendon-мульт: для сухожильных — отдельный tendonMultGlobal, для остальных 1
    const tendonFactor = isTendonMuscle(m) ? tendonMultGlobal : 1;
    const computeMrv = (strongMult: number): number => {
      let v =
        base *
        pedMult *
        recoveryMult *
        labMult *
        nutritionMult *
        tendonFactor *
        specFactor *
        techFactor *
        strongMult *
        acwrMult;
      // TendonCap 1.2× жёстко ограничивает pedMult для сухожилий
      if (isTendonMuscle(m)) {
        const tendonCapMrv = Math.round(
          base *
            TENDON_CAP *
            recoveryMult *
            labMult *
            nutritionMult *
            tendonFactor *
            specFactor *
            techFactor *
            strongMult,
        );
        v = Math.min(v, tendonCapMrv);
      }
      if (m === 'side_pressure' && input.enableHumerusGuard !== false) {
        v = Math.min(v, base * 1.2 * strongMult); // humerus cap
      }
      // Grip раздельно: support/pinch/crush не взаимозаменяемы — cap по gripFocus
      if (m.startsWith('grip_') && input.gripFocus) {
        const gf = (input.gripFocus as string).toLowerCase();
        if (gf === 'support' && m === 'grip_support') v = Math.round(v * 1.15);
        else if (gf === 'pinch' && m === 'grip_pinch') v = Math.round(v * 1.15);
        else if (gf === 'crush' && m === 'grip_crush') v = Math.round(v * 1.15);
        else if (gf !== 'support' && m === 'grip_support' && input.discipline !== 'hybrid') v = Math.round(v * 0.85);
      }
      return Math.max(3, Math.round(v));
    };
    const mrvFull = computeMrv(strongFactor);
    if (isStrongSupport) {
      // Поддерживающий объём ×0.9 не должен «съедаться» округлением при малых MRV (≤5):
      // гарантируем сильной зоне хотя бы на 1 подход меньше, но не ниже пола 3.
      const mrvPlain = computeMrv(1);
      mrvByMuscle[m] = Math.min(mrvFull, Math.max(3, mrvPlain - 1));
    } else {
      mrvByMuscle[m] = mrvFull;
    }
  }

  // Frequency per muscle (from pattern)
  const tagCounts: Record<string, number> = {};
  for (const d of pattern.schedule) {
    if (d.kind !== 'тренировка' || !d.sessionTag) continue;
    tagCounts[d.sessionTag] = (tagCounts[d.sessionTag] || 0) + 1;
  }
  const muscleFreq: Record<string, number> = {};
  for (const [tag, cnt] of Object.entries(tagCounts)) {
    const ms = TAG_MUSCLES_ARM[tag] || [tag];
    for (const m of ms) muscleFreq[m] = (muscleFreq[m] || 0) + (cnt * 7) / pattern.rotationDays;
  }

  // Volume targets
  // Волна 20: калибровка MEV по факту подходов (`arm-mev-calibration`) — нижний
  // клэмп цели и MEV-floor; битый/пустой вход → {} (поведение как раньше).
  const mevOverrides = armMevCalibrationOverrides(input.mevCalibration, level);
  const volumeTargets: Record<string, any> = {};
  for (const m of ARM_MUSCLES) {
    const lm = getArmLandmarks(level, m);
    const freq = muscleFreq[m] || 1;
    const mrv = mrvByMuscle[m] || lm.mrv;
    // Волна 20 (review): калиброванный MEV клампится эффективным MRV плана
    // (recovery/lab/спец/сухожилия), а не только лендмарком уровня — иначе
    // MEV мог превышать targetSets/MRV при сниженном MRV.
    const mevEff = Math.min(mevOverrides[m] ?? lm.mev, mrv);
    // target — базовая норма без спец-буста: буст/поддержка применяются по неделе
    // (баланс-недели не должны нести объём активного блока — аудит 2026-12).
    const targetBase = Math.min(
      mrv,
      Math.max(mevEff, Math.round(lm.mav * (goal === 'hypertrophy' ? 1 : goal === 'strength' ? 0.9 : 0.85))),
    );
    // ARM-R02: volumeGoal (MEV/MAV/MRV) меняет целевые сеты в пределах MEV..MRV.
    const target = allocation.goalSet(targetBase, mrv);
    volumeTargets[m] = {
      muscle: m,
      frequency: freq,
      mev: mevEff,
      mav: lm.mav,
      mrv,
      targetSets: target,
      minSetsPerSession: 2,
      maxSetsPerSession: perExerciseCap(m, level),
      rationale: `target ${target}${allocation.goal !== 'mav' ? ` (volumeGoal=${allocation.goal})` : ''}`,
    };
  }
  // 26.10.2026 (§8 п.1): ER:IR risk (Gonzaga/Pascoa 2026, PMID 41696553 — у армрестлеров
  // ER/IR 0.57–0.58 против норматива 0.64–0.66) → стабилизаторы плеча получают
  // +15% объёма (кап MRV).
  // Одна переменная за раз: только shoulder_stab, остальные мышцы не трогаем.
  if ((input as any).shoulderPriority && volumeTargets['shoulder_stab']) {
    const vt = volumeTargets['shoulder_stab'];
    const bumped = Math.min(vt.mrv, Math.round(vt.targetSets * 1.15));
    if (bumped > vt.targetSets) {
      selectionWarnings.push(
        `🩺 Баланс ротаторов плеча (ER:IR risk — диагностика): shoulder_stab ${vt.targetSets}→${ruCount(bumped, RU_SETS)}/нед (кап MRV ${vt.mrv}).`,
      );
      vt.targetSets = bumped;
    }
  }

  // TOP wave-13: masters 50+ — делоад каждая 3-я неделя (longevity Devon-трек).
  // Граница осознанная: 40–49 (master) хватает среза объёма ×0.9 из longevity;
  // ускоренный каденс только с 50 (grandmaster+), где сухожилия восстанавливаются
  // медленнее и цена пропущенного делоада выше.
  let mastersDeload = false;
  try {
    const track = longevityTrackFor(Number(input.ageYears ?? 30));
    mastersDeload = track === 'grandmaster' || track === 'supergrand';
  } catch {
    mastersDeload = false;
    markDegraded('masters-профиль недоступен — делод-каденс по умолчанию');
  }
  // Именной цикл (P0): фазовая карта библиотеки поверх generic — только при
  // cycleId + (exact либо согласие на extend/shrink). Без cycleId — байт-в-байт.
  let phaseMap = distributeArmPhases(weeks, goal, mastersDeload ? 3 : 4);
  let cycleNote: string | null = null;
  // Тейпер-пресет применённого цикла: non-classic кривую накладывает финализатор
  // (единственный тейпер-путь — двойной срез запрещён, см. weekMult ниже).
  let cycleTaperPreset: string | null = null;
  // PRO-PLAN: ставка прогрессии — явная (cyclePctPerWeek) или дефолт цикла
  // (correctionPctDefault). Без цикла/ставки — ровно 1.0 (обратная совместимость).
  let effectiveCyclePct = progRates.cyclePctPerWeek;
  let cycleProgFromLib = false;
  try {
    const cid = String((input as any).cycleId || '');
    if (cid) {
      const fit = fitCycleToWeeks(cid, weeks);
      const c = getArmCycle(cid);
      if (c && (fit.fit === 'exact' || (input as any).cycleConsent === true)) {
        const cm = cyclePhaseMap(cid, weeks);
        if (cm) {
          phaseMap = cm as Record<number, string>;
          cycleNote = `Цикл ${c.name} (${armCycleFitRu(fit.fit)}${(input as any).cycleConsent === true && fit.fit !== 'exact' ? ', по согласию' : ''}): ${c.rpe}.`;
          if (c.taperPreset && c.taperPreset !== 'classic' && c.taperPreset !== 'none') {
            cycleTaperPreset = c.taperPreset;
            cycleNote += ` Тейпер-пресет: ${c.taperPreset} (финализатор, делоад/пик не режутся заранее).`;
          }
          if (progressionStyle === 'auto' && effectiveCyclePct === 0 && c.correctionPctDefault > 0) {
            effectiveCyclePct = c.correctionPctDefault;
            cycleProgFromLib = true;
          }
        }
      } else if (c) {
        cycleNote = `Цикл ${c.name}: ${localizeArmCycleFitText(fit.note)} — без согласия построен базовый план (фазы по умолчанию).`;
      }
    }
  } catch {
    markDegraded('цикл недоступен — фазы по умолчанию');
  }
  // PRO-PLAN: авто-ставка по умолчанию. 26.10.2026 было→стало: без cycleId и без
  // явной ставки план НЕ прогрессировал вовсе (множитель 1.0 все недели), хотя
  // ArmBuilderInput.correctionPct объявляет «СРЦ-дефолт 0.5». Теперь auto даёт
  // +0.5%/нед от базы (консервативно; пользователь может задать свою ставку).
  let autoRateDefault = false;
  // Явный 0 (%/нед) — это «без прогрессии», а не «поле не задано»: авто-дефолт
  // включаем только когда ставка вообще не передана (review 2026-11).
  const explicitRate =
    (input as any).correctionPct != null ||
    (input as any).cyclePctPerWeek != null ||
    (input as any).mesoRatePct != null;
  if (progressionStyle === 'auto' && !explicitRate && !(effectiveCyclePct > 0)) {
    effectiveCyclePct = 0.5;
    autoRateDefault = true;
  }
  // PRO-PLAN P0-4: авто-пик из даты старта (когда старты не заданы вручную):
  // дата внутри окна плана → пик на соответствующей неделе с приоритетом календаря.
  let peaksInput = (input as any).peaks;
  let autoPeakNote: string | null = null;
  try {
    const arr = Array.isArray(peaksInput) ? peaksInput : [];
    const iso = String((input as any).competitionDateIso || (input as any).calStartIso || '');
    if (arr.length === 0 && iso && weeks >= 4) {
      // Якорь: дата начала плана (planStartWeek), иначе — сегодня. Пик = неделя старта
      // события внутри плана (wOut от начала), а не «конец минус wOut» (баг смещения).
      const isoStart = String((input as any).planStartWeek || '');
      const startOk = /^\d{4}-\d{2}-\d{2}$/.test(isoStart);
      const wOut = startOk ? weeksUntilStart(isoStart, iso) : weeksUntilStart(undefined, iso);
      // 26.10.2026 было→стало: weeksUntilStart больше не клампит прошлое к 1 (сегодня/прошлое → 0),
      // поэтому дата в прошлом не даёт «пик на неделе 1» — план не строит тейпер на первую
      // неделю, а ветка «вне окна плана» достижима для прошлого.
      const anchorMs = Date.parse(`${startOk ? isoStart : localIsoDate()}T00:00:00Z`);
      const startMs = Date.parse(`${iso}T00:00:00Z`);
      const rawWeeks =
        Number.isFinite(anchorMs) && Number.isFinite(startMs) && startMs >= anchorMs
          ? Math.ceil((startMs - anchorMs) / (7 * 86400000))
          : 0;
      if (rawWeeks >= 1 && rawWeeks <= weeks) {
        const peakWeek = Math.max(1, Math.min(weeks, Math.round(rawWeeks)));
        const raw = String((input as any).calPriority || 'A').toUpperCase();
        const prio = (raw === 'A' || raw === 'B' || raw === 'C' ? raw : 'A') as 'A' | 'B' | 'C';
        peaksInput = [{ week: peakWeek, priority: prio, name: 'Старт из даты' }];
        autoPeakNote = `🏁 Старт из даты ${iso}: авто-пик Н${peakWeek} (${prio}, ${rawWeeks} нед от ${startOk ? 'начала плана' : 'сегодня'}) — тейпер-окно и восстановление построены.`;
      } else if (Number.isFinite(wOut)) {
        autoPeakNote =
          rawWeeks === 0
            ? `🏁 Дата старта ${iso} уже прошла или сегодня — авто-пик не строится, только гейты готовности.`
            : `🏁 Дата старта ${iso} вне окна плана (${rawWeeks} нед) — авто-пик не строился, только гейты готовности.`;
      }
    }
  } catch {
    autoPeakNote = null;
  }
  // PRO-PLAN: мульти-старты внутри плана — тейпер-окна + восстановительные недели.
  let peaksRuntime: ReturnType<typeof planArmPeaks> = {
    windows: [],
    phaseOverrides: {},
    volumeOverrides: {},
    rirOverrides: {},
    taperWeeks: [],
    recoveryWeeks: [],
    markers: {},
    notes: [],
  };
  try {
    peaksRuntime = planArmPeaks(peaksInput, weeks, phaseMap as Record<number, string>);
    for (const [wStr, ph] of Object.entries(peaksRuntime.phaseOverrides)) {
      const w = Number(wStr);
      if (w >= 1 && w <= weeks) (phaseMap as Record<number, string>)[w] = ph;
    }
  } catch {
    markDegraded('мульти-старты недоступны — единый хвост тейпера');
  }
  // PRO-PLAN: дневниковая разгрузка первой недели (ACWR danger) — план реагирует
  // на реальную усталость, а не только множит MRV всего мезоцикла.
  let diaryDeload = false;
  if (acwrZone === 'danger' && weeks >= 3) {
    diaryDeload = true;
    if (String(phaseMap[1] || '') !== 'deload') (phaseMap as Record<number, string>)[1] = 'deload';
  }
  // P1-8: красная готовность (сон/HRV/боль/ACWR из UI PRO-7) → первая неделя разгрузочная.
  let readinessDeload = false;
  const readinessStatus = String((input as any).readinessStatus || '').toLowerCase();
  if (readinessStatus === 'red' && weeks >= 3) {
    readinessDeload = true;
    if (String(phaseMap[1] || '') !== 'deload') (phaseMap as Record<number, string>)[1] = 'deload';
  }
  // P1-10: недельный чек-ин — боль ≥4 две недели подряд → разгрузка первой недели;
  // тренд веса/энергии — честные строки (план не переписывается задним числом).
  let checkinTrend: ReturnType<typeof armCheckinTrend> | null = null;
  try {
    const ci = (input as any).checkins;
    if (Array.isArray(ci) && ci.length) {
      checkinTrend = armCheckinTrend(ci, { targetWeightKg: Number((input as any).targetWeightKg) || undefined });
    }
  } catch {
    markDegraded('чек-ин недели недоступен');
  }
  if (checkinTrend?.painWarn && weeks >= 3) {
    readinessDeload = true;
    if (String(phaseMap[1] || '') !== 'deload') (phaseMap as Record<number, string>)[1] = 'deload';
  }
  // Волна 20: боль-монитор 24/48ч (Silbernagel, как BB pain-monitor): движок
  // пересчитывает вердикт; stop/deload → первая неделя разгрузочная (как
  // readiness red/чек-ин-боль), caution/no_data — честная строка, ok — тихо.
  let painMonitorResult: ReturnType<typeof armPainMonitor> | null = null;
  if (input.painMonitor != null && typeof input.painMonitor === 'object') {
    try {
      painMonitorResult = armPainMonitor(input.painMonitor);
    } catch {
      painMonitorResult = null;
      markDegraded('боль-монитор недоступен — вердикт боли не применён');
    }
  }
  let painMonitorDeload = false;
  if (
    painMonitorResult &&
    (painMonitorResult.verdict === 'stop' || painMonitorResult.verdict === 'deload') &&
    weeks >= 3
  ) {
    painMonitorDeload = true;
    if (String(phaseMap[1] || '') !== 'deload') (phaseMap as Record<number, string>)[1] = 'deload';
  }
  // P1-7: локальная перегрузка мышцы по дневнику (сеты 7д vs среднее 28д ≥1.5) —
  // первые две недели целевой объём мышцы ×0.8 + честная строка.
  let muscleLoadAlerts: ReturnType<typeof armPerMuscleLoadAlerts> = [];
  try {
    const fs3 = (input as any).diarySessions;
    if (Array.isArray(fs3) && fs3.length) muscleLoadAlerts = armPerMuscleLoadAlerts(fs3);
  } catch {
    markDegraded('per-muscle нагрузка недоступна');
  }
  const overloadedMuscles = new Set(muscleLoadAlerts.map((a) => a.muscle));
  // Волна 20: per-muscle ACWR danger из хаба (канонические ARM-мышцы) — тот же
  // коэффициент ×0.8 на первые 2 недели, что diary-перегрузка (armPerMuscleLoadAlerts).
  const acwrDangerCanonical: string[] = [];
  if (Array.isArray(input.acwrDangerMuscles)) {
    for (const raw of input.acwrDangerMuscles) {
      const muscle = canonicalizeArmMuscle(raw);
      if (muscle && (ARM_MUSCLES as readonly string[]).includes(muscle) && !acwrDangerCanonical.includes(muscle)) {
        acwrDangerCanonical.push(muscle);
      }
    }
  }
  for (const muscle of acwrDangerCanonical) overloadedMuscles.add(muscle);
  // PRO-PLAN: мезо-блоки (явные цикловые или выведенные из фаз).
  let planBlocks: ReturnType<typeof deriveArmBlocks> = [];
  try {
    const cidB = String((input as any).cycleId || '');
    planBlocks = cidB
      ? cycleBlocksFor(cidB, phaseMap as Record<number, string>, weeks)
      : deriveArmBlocks(phaseMap as Record<number, string>, weeks);
  } catch {
    planBlocks = deriveArmBlocks(phaseMap as Record<number, string>, weeks);
  }
  // Недельные индексы внутри фазы (для double/wave прогрессии).
  const weekPhaseInfo: Record<number, { inPhase: number; instance: number }> = {};
  {
    let cur = '';
    let inPhase = 0;
    let instance = 0;
    for (let w = 1; w <= weeks; w++) {
      const ph = String((phaseMap as Record<number, string>)[w] || 'accumulation');
      if (ph !== cur) {
        cur = ph;
        inPhase = 1;
        if (ph === 'accumulation' || ph === 'intensification') instance++;
      } else inPhase++;
      weekPhaseInfo[w] = { inPhase, instance: ph === 'accumulation' || ph === 'intensification' ? instance : 0 };
    }
  }
  // PRO-PLAN: база-якорь (LegsCore: присед/тяга/фермер) — реальная сессия, не строка.
  const anchorProto =
    (input as any).legsAnchor === true
      ? (() => {
          try {
            return legsAnchorBlock(level);
          } catch {
            return null;
          }
        })()
      : null;
  // P2-14b: сгонка — недельные весовые цели в заметках недель (контроль; объём не меняется).
  const cutPlan = (() => {
    try {
      const isoC = String((input as any).competitionDateIso || '');
      const isoAnchorRaw = String((input as any).planStartWeek || '');
      // Детерминизм: при явной дате начала плана (UI передаёт её всегда,
      // сегодня как fallback) сгонка считается от неё, а не от часов.
      const anchorIso = isIsoDate(isoAnchorRaw) ? isoAnchorRaw : localIsoDate();
      const bw = Number((input as any).bodyWeightKg);
      const tw = Number((input as any).targetWeightKg);
      if (
        isoC &&
        isIsoDate(isoC) &&
        isoC > anchorIso &&
        Number.isFinite(bw) &&
        Number.isFinite(tw) &&
        bw > 0 &&
        tw > 0 &&
        bw > tw
      ) {
        return planWeightCut({
          startKg: bw,
          targetKg: tw,
          weeksOut: weeksUntilStart(anchorIso, isoC),
          sex: (input as any).sex,
          ...(input.ageYears != null && Number.isFinite(Number(input.ageYears))
            ? { ageYears: Number(input.ageYears) }
            : {}),
          ...(Array.isArray(input.weightCutMethods) ? { methods: input.weightCutMethods } : {}),
          ...(input.weightCutSupervised != null ? { supervisedByDoctor: !!input.weightCutSupervised } : {}),
          ...(input.weightCutGuardianConsent != null ? { guardianConsent: !!input.weightCutGuardianConsent } : {}),
        });
      }
    } catch {
      /* тихо */
    }
    return null;
  })();
  // Хвостовое окно тейпера: непрерывный run делоад/пик-недель с конца плана
  // (PRO-5 G4: явный стейт taperStateFor; поведение 1-в-1 со старым циклом).
  // Только оно идёт под кривую финализатора; срединные делоады (каждая 4-я)
  // режутся обычным weekMult 0.6 как раньше.
  // Ориентир: Winwood 2026 (PMID 42611173) — в weightlifting тейпер 5–9 дней,
  // объём −40–45% (самоотчёты атлетов); WAF-тейпер 3 нед — практика, не РКИ.
  let taperState = { tailStart: weeks + 1, hasTail: false, tailPhases: [] as string[] };
  try {
    taperState = taperStateFor(phaseMap as Record<number, string>, weeks);
  } catch {
    markDegraded('тейпер-стейт по умолчанию');
  }
  // Волна 20: адаптивный тейпер (`arm-adaptive-taper`) — множители объёма/интенсивности
  // к последним неделям хвостового окна taper/deload/peaking по готовности и ACWR;
  // практика/эвристика, не медицинская норма. Без `adaptiveTaper` — no-op.
  let adaptiveTaperResult: ReturnType<typeof buildArmAdaptiveTaper> | null = null;
  let adaptiveTaperFromWeek = weeks + 1;
  let adaptiveTaperLine: string | null = null;
  if (input.adaptiveTaper === true) {
    try {
      const tailLength = taperState.tailPhases.length;
      const baseWeeks = taperState.hasTail ? Math.max(1, Math.min(4, tailLength)) : 0;
      // weeksUntilMeet — только от явного якоря planStartWeek (без часов «сегодня»),
      // сырая разница недель ≥1 (как авто-пик); прошедшая/сегодняшняя дата не клампится.
      let weeksUntilMeet: number | undefined;
      try {
        const isoMeet = String((input as any).competitionDateIso || (input as any).calStartIso || '');
        const isoStart = String((input as any).planStartWeek || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(isoStart) && /^\d{4}-\d{2}-\d{2}$/.test(isoMeet)) {
          const anchorMs = Date.parse(`${isoStart}T00:00:00Z`);
          const meetMs = Date.parse(`${isoMeet}T00:00:00Z`);
          if (Number.isFinite(anchorMs) && Number.isFinite(meetMs) && meetMs >= anchorMs) {
            const rawWeeks = Math.ceil((meetMs - anchorMs) / (7 * 86400000));
            if (rawWeeks >= 1) weeksUntilMeet = rawWeeks;
          }
        }
      } catch {
        weeksUntilMeet = undefined;
      }
      const acwrRaw = Number(input.acwrRatio);
      const acwrRatio = Number.isFinite(acwrRaw) && acwrRaw > 0 ? acwrRaw : null;
      adaptiveTaperResult = buildArmAdaptiveTaper({
        readiness: { status: readinessStatus || 'unknown' } as any,
        acwr: acwrRatio,
        ...(weeksUntilMeet != null ? { weeksUntilMeet } : {}),
        baseWeeks: baseWeeks || 1,
      });
      const modeRu = ARM_ADAPTIVE_TAPER_MODE_RU[adaptiveTaperResult.mode] || 'стандартный';
      const modeMeta = `режим «${modeRu}», ${adaptiveTaperResult.weeks} нед, объём ×${adaptiveTaperResult.volumeMult}, интенсивность ×${adaptiveTaperResult.intensityMult}`;
      // Non-classic пресет цикла уже режет хвост своей кривой в финализаторе —
      // адаптивный объём к нему не примешиваем (иначе двойной срез).
      const cycleOwnsTaper = !!cycleTaperPreset && cycleTaperPreset !== 'classic' && cycleTaperPreset !== 'none';
      if (taperState.hasTail) {
        const applyWeeks = Math.min(adaptiveTaperResult.weeks, tailLength);
        if (applyWeeks > 0 && !cycleOwnsTaper) adaptiveTaperFromWeek = weeks - applyWeeks + 1;
        const spanStart = weeks - applyWeeks + 1;
        const span = applyWeeks <= 1 ? `Н${weeks}` : `Н${spanStart}–Н${weeks}`;
        const extNote =
          adaptiveTaperResult.mode === 'extended'
            ? ' Движок рекомендует +1 нед, но окно в плане не расширяется (множители 1/1).'
            : '';
        adaptiveTaperLine = cycleOwnsTaper
          ? `Адаптивный тейпер (практика/эвристика, не медицинская норма): ${modeMeta} — хвост управляется пресетом цикла, адаптивные множители не применялись (${applyWeeks} нед).`
          : `Адаптивный тейпер (практика/эвристика, не медицинская норма): ${modeMeta} — объём к цели и интенсивность к весу хвоста ${span} (${applyWeeks} нед, поверх фазового среза).${extNote}`;
      } else {
        adaptiveTaperLine = `Адаптивный тейпер (практика/эвристика, не медицинская норма): хвостового окна тейпера в конце плана нет — множители не применялись (${modeMeta}).`;
      }
    } catch {
      adaptiveTaperResult = null;
      adaptiveTaperFromWeek = weeks + 1;
      adaptiveTaperLine = null;
      markDegraded('адаптивный тейпер недоступен — хвостовое окно без адаптации');
    }
  }
  // PRO A–J: оркестратор (аддитивно, try/catch внутри — ядро не падает).
  // P3 #19: передаём недельный контекст (фаза 1-й недели + недели делода/пика/тейпера),
  // чтобы спарринг-гейт внутри applyArmPro знал план и не требовал отдельного warning.
  const planWeekContext = (() => {
    const deloadWeeks: number[] = [];
    const peakingWeeks: number[] = [];
    const taperWeeks: number[] = [];
    for (let pw = 1; pw <= weeks; pw++) {
      const ph = String((phaseMap as Record<number, string>)[pw] || '');
      if (ph === 'deload') deloadWeeks.push(pw);
      if (ph === 'peaking') peakingWeeks.push(pw);
      if (peaksRuntime.taperWeeks.includes(pw)) taperWeeks.push(pw);
    }
    return {
      week: 1,
      phase: String((phaseMap as Record<number, string>)[1] || 'accumulation'),
      deloadWeeks,
      peakingWeeks,
      taperWeeks,
    };
  })();
  let pro: {
    rationale: string[];
    warnings: string[];
    volumeMult: number;
    rirShift: number;
    replaceSideWithIso: boolean;
    replaceHeavyPronWithPulses: boolean;
    workMaxPatch: Record<string, number>;
  };
  try {
    pro = applyArmPro({ ...input, weekContext: planWeekContext });
  } catch {
    pro = {
      rationale: [],
      warnings: [],
      volumeMult: 1,
      rirShift: 0,
      replaceSideWithIso: false,
      replaceHeavyPronWithPulses: false,
      workMaxPatch: {},
    };
    markDegraded('PRO-оркестратор недоступен — базовый план');
  }
  if (pro.workMaxPatch && typeof pro.workMaxPatch === 'object') {
    for (const [k, v] of Object.entries(pro.workMaxPatch)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && !(Number(mergedWorkMax[k]) > 0)) {
        mergedWorkMax[k] = n;
      }
    }
  }
  const tableRatio = input.tableTimeRatio ?? (discipline === 'armlifting' ? 0.2 : 0.55);

  let planWeeks: ArmWeek[] = [];
  // Аудит 2026-11: база абсолютного шага для лёгких весов (<20 кг) — вес мышцы в прошлой неделе.
  const lastWeightByMuscle: Record<string, number> = {};
  const lastWeightWeek: Record<string, number> = {};
  const usedIdsGlobal = new Set<string>();
  const angleHistory: Record<string, ArmWorkingAngle[]> = {};
  let larrattWeeks = 0; // PRO-5 P4: недель с применёнными синглами
  let dropSetsApplied = 0; // P1-9: применённые drop-set мини-сеты

  for (let w = 1; w <= weeks; w++) {
    const phase = (w === 1 && autoDeloadReason ? 'deload' : phaseMap[w] || 'accumulation') as any;
    if (w === 1 && autoDeloadReason) v2Factors.push(`autoDeload week1: ${autoDeloadReason} (практика/эвристика)`);
    const isDeload = phase === 'deload';
    const isPeaking = phase === 'peaking';
    const weekSpecs = specForWeek(specSchedule, w);
    // PRO-5 S4: losing-gate — защита + близкий старт: стресс→heavy во всём плане
    // (раньше условие w > weeks-2 срабатывало на последних двух неделях, где
    // stress уже не ставился, и гейт был no-op — аудит 2026-12).
    let kind = tableWeekKind(w, weeks);
    if (pro5safety.forbidStressSingles && kind === 'stress') kind = 'heavy';
    // weekMult: moderate 1.0, heavy 0.85, stress 0.55 + deload 0.6 + peaking 0.45.
    // Делод 0.6 — практика ArmProgress (−⅓ объёма): делод 1×/нед по 2 сета в недели
    // 4 и 8 не ухудшил гипертрофию и 10RM у нетренированных (Pancar 2026, PMID 41730991).
    // Исключение: non-classic тейпер-пресет цикла — ХВОСТОВОЕ окно идёт полным,
    // режет только кривая финализатора (иначе двойной срез 0.45×0.6).
    const cycleTaperActive = isCycleTaperActive(taperState, phase, w, cycleTaperPreset);
    let weekMult: number;
    if (cycleTaperActive) weekMult = 1;
    else if (isDeload) weekMult = 0.6;
    else if (isPeaking) weekMult = 0.45;
    else if (kind === 'stress') weekMult = 0.55;
    else if (kind === 'heavy') weekMult = 0.85;
    else weekMult = w <= 3 ? 0.9 : 1;
    // ARM-R02: явный тип делоада (volume/neural/mini/full_rest) меняет глубину разгрузки.
    if (isDeload && input.deloadType && !cycleTaperActive) weekMult = armDeloadMultiplier(input.deloadType);
    // ARM-R02: volumeRamp/volumeWave/soreness010 (при явных новых полях; иначе no-op).
    try {
      if (!cycleTaperActive) {
        // Для делода тип уже применён выше; для остальных — ramp/wave/soreness.
        if (!isDeload) weekMult = allocation.weekMultiplier(w, phase, weekMult);
        else if (eff.soreness010 != null && eff.soreness010 >= 7 && w === 1) weekMult *= 0.9;
      }
    } catch {
      /* аллокация объёма недоступна — оставляем базовый множитель */
    }
    // ARM-R02: auto-делоад по ACWR/готовности/болезненности (только opt-in).
    if (eff.autoDeload && autoDeloadReason && w === 1 && weeks > 1) weekMult = Math.min(weekMult, 0.6);
    // tendon deload первые 4 недели для beginner — ещё ×0.85 сверху уже учтённого tendonMult, но тут дополнительно для объёма
    if (level === 'beginner' && w <= 4) weekMult *= 0.92;
    // PRO-PLAN: прогрессия недели — auto/linear (%/нед, включая дефолт цикла),
    // double (повторы в блоке + шаг веса между блоками), wave (волна в блоке).
    // Дефолт без ставки — ровно 1.0 (обратная совместимость).
    let weekLoadMult = 1;
    let repsShift = 0;
    try {
      const wpi = weekPhaseInfo[w] || { inPhase: 1, instance: 1 };
      const prog = progressionForWeek({
        style: progressionStyle,
        phase: String(phase),
        week: w,
        weekInPhase: wpi.inPhase,
        phaseInstance: wpi.instance,
        cyclePctPerWeek: effectiveCyclePct,
      });
      weekLoadMult = prog.weightMult;
      repsShift = prog.repsShift;
    } catch {
      weekLoadMult = 1;
      repsShift = 0;
    }
    // PRO-PLAN: тейпер-окна и RIR стартов внутри плана (не поверх кривой пресета).
    const peakVol = peaksRuntime.volumeOverrides[w];
    if (peakVol != null && !cycleTaperActive) weekMult = Math.min(weekMult, peakVol);
    // Волна 20 (review): адаптивный тейпер — множители только к последним неделям
    // хвоста; standard (1/1) оставляет числа байт-в-байт. Объём применяется
    // ОТДЕЛЬНЫМ множителем к цели (не в weekMult), чтобы годовая классическая
    // нормализация (÷weekMult) не отменяла адаптивный срез; на хвосте non-classic
    // пресета цикла адаптивные множители не применяются (кривая финализатора уже
    // режет хвост — без двойного среза).
    let adaptiveVolMult = 1;
    if (adaptiveTaperResult && w >= adaptiveTaperFromWeek && !cycleTaperActive) {
      adaptiveVolMult = adaptiveTaperResult.volumeMult;
      weekLoadMult *= adaptiveTaperResult.intensityMult;
    }
    const peakRir = peaksRuntime.rirOverrides[w] ?? 0;
    const taper = isPeaking || peaksRuntime.taperWeeks.includes(w);
    // TOP wave-5/12: Grip-RPE фаза недели (явная или авто-волна по неделям плана)
    let gripPhaseMult = 1;
    let gripRirAdd = 0;
    let gripPhaseName: string | null = null;
    try {
      if (input.gripWeek != null || input.gripPhase != null || (input as any).gripAuto === true) {
        const gripWeekForPhase = (input as any).gripAuto === true ? w : ((input.gripWeek ?? w) as number);
        const gp = buildGripRpe({
          week: gripWeekForPhase as number,
          phase: (input as any).gripAuto === true ? undefined : input.gripPhase,
        });
        gripPhaseName = gp.phase;
        if (gp.phase === 'deload') gripPhaseMult = 0.6;
        else if (gp.phase === 'peak') {
          gripPhaseMult = 0.7;
          gripRirAdd = 1;
        }
      }
    } catch {
      gripPhaseMult = 1;
      gripRirAdd = 0;
      gripPhaseName = null;
      markDegraded('Grip-RPE протокол недоступен — базовая нагрузка');
    }
    // TOP wave-9: один showcase-протокол хвата в неделю (peak → overcrush, intensification → negatives)
    let gripExecDone = gripPhaseName == null || (gripPhaseName !== 'peak' && gripPhaseName !== 'intensification');
    // PRO-5 P4: один Larratt-блок синглов на intensification-неделю (advanced+).
    let singlesDone = false;

    const sessions: ArmSession[] = [];
    let sessionIdx = 0;
    for (let d = 0; d < pattern.schedule.length; d++) {
      const sched = pattern.schedule[d];
      if (sched.kind !== 'тренировка') continue;
      let ch = (isDeload ? 'лёг' : isPeaking ? 'техника' : sched.character) as any;
      const tag = sched.sessionTag || 'FullArm';
      // PRO G: боль ≥4 — side только техника/изометрия (humerus/UCL)
      const isSideTag = tag === 'SidePress' || (TAG_MUSCLES_ARM[tag] || []).includes('side_pressure');
      if ((pro.replaceSideWithIso || pro5safety.forceSideTechnique) && isSideTag && ch === 'тяж') ch = 'техника';
      const muscles = TAG_MUSCLES_ARM[tag] || [tag];
      const exercises: ArmExercise[] = [];
      const usedInSession = new Set<string>();

      // Filter muscles — for armlifting, skip armwrestling-specific
      const baseFiltered = muscles.filter((m) => {
        if (discipline === 'armlifting' && ['pronators', 'supinators', 'side_pressure', 'back_pressure'].includes(m))
          return false;
        if (discipline === 'armwrestling' && ['grip_crush'].includes(m) && !weakPoints.includes('grip_crush'))
          return false;
        return ARM_MUSCLES.includes(m as any);
      });
      // PRO F: FullArm всегда содержит radial/fingers (Praxis топ-3 + containment)
      const filteredMuscles = tag === 'FullArm' ? ensureRadialFingers(baseFiltered) : baseFiltered;
      // TOP T2a: RFD-метка — первое speed-упражнение тяжёлой сессии в intensification (объём не меняется)
      let rfdDone = !rfdOn || phase !== 'intensification' || ch !== 'тяж';

      for (const mus of filteredMuscles) {
        const injuryFactor = armInjuryVolumeFactor(injuries, mus);
        if (injuryFactor <= 0) {
          addSelectionWarning(
            `exclude:${mus}`,
            `Н${w} ${mus}: упражнение исключено травмой; безопасная замена не найдена.`,
          );
          continue;
        }
        // PRO G: боль ≥4 — side/pron тяжёлая работа переводится в технику (безопасность сухожилий)
        const effCh =
          pro.replaceSideWithIso && mus === 'side_pressure' && ch === 'тяж'
            ? 'техника'
            : pro.replaceHeavyPronWithPulses && mus === 'pronators' && ch === 'тяж'
              ? 'техника'
              : ch;
        // spec filter: if specialization active and muscle not in targets + not core — accessory
        let role: 'primary' | 'accessory' = 'primary';
        if (
          specSchedule.active &&
          weekSpecs.length > 0 &&
          !weekSpecs.includes(mus) &&
          !['shoulder_stab', 'core_anchor'].includes(mus)
        ) {
          role = 'accessory';
        }
        const matchupMult = matchupPlan ? matchupVolumeFor(mus, matchupPlan) : 1;
        // Спец-фактор недели против запечённого в MRV/target: в баланс-неделях буст
        // цели (×1.3/1.1/1.2) и поддержка не-целей (×0.7) снимаются — иначе
        // «баланс» шёл с тем же объёмом (аудит 2026-12).
        const specWeek =
          specSchedule.active && weekSpecs.length > 0
            ? specializationMrvFactor(mus, weekSpecs, weakPoints, focusGroup)
            : specSchedule.active
              ? // Баланс-неделя = обычная норма: без буста цели и без weak-буста,
                // иначе focus⊂weakPoints оставлял ×1.2 (review 2026-12).
                specializationMrvFactor(mus, [], [], undefined)
              : 1;
        const specPlan = planSpecFactor[mus] || 1;
        const specAdj = specSchedule.active && specPlan > 0 ? specWeek / specPlan : 1;
        // TOP wave-5: grip-RPE фаза режет хват; Table-IQ: фолы режут side, срывы растят containment
        const gripMult = mus.startsWith('grip_') ? gripPhaseMult : 1;
        const iqSide = iqPlan && (iqPlan.foulRate ?? 0) >= 1 && mus === 'side_pressure' ? 0.8 : 1;
        const iqRise = iqPlan && (iqPlan.slipRate ?? 0) >= 40 && (mus === 'risers' || mus === 'thumb') ? 1.15 : 1;
        const targetRaw = volumeTargets[mus]
          ? Math.round(
              volumeTargets[mus].targetSets *
                weekMult *
                adaptiveVolMult *
                specWeek *
                (pro.volumeMult || 1) *
                matchupMult *
                gripMult *
                iqSide *
                iqRise,
            )
          : 6;
        const target = volumeTargets[mus]
          ? Math.min(Math.max(1, Math.round(volumeTargets[mus].mrv * specAdj)), Math.max(1, targetRaw))
          : 6;
        const freq = muscleFreq[mus] || 1;
        // P1-7: локальная перегрузка мышцы (дневник) — первые 2 недели сеты ×0.8
        // (после кап-функции: иначе per-exercise cap маскировал локальный делод).
        let setsBase = setsFor(mus, effCh, w, target, freq);
        if (w <= 2 && overloadedMuscles.has(mus)) setsBase = Math.max(1, Math.round(setsBase * 0.8));
        const repsBase = repsFor(mus, effCh, phase);
        const injuryRepsCap = armInjuryRepsCap(injuries, mus);
        // TOP wave-5: RFD — настоящий speed-протокол 5×3 RPE8 вместо метки (первое speed-упражнение тяжёлой intensification)
        const rfdSpeed =
          rfdOn &&
          phase === 'intensification' &&
          effCh === 'тяж' &&
          !rfdDone &&
          [
            'pronators',
            'supinators',
            'wrist_flexors',
            'risers',
            'grip_support',
            'grip_pinch',
            'brachioradialis',
          ].includes(mus);
        if (rfdSpeed) rfdDone = true;
        // PRO-5 P4: Larratt-синглы — первое тяжёлое pron/cup-движение intensification (advanced+).
        const wantSingles =
          (input as any).heavySingles === true &&
          (level === 'advanced' || level === 'enhanced') &&
          phase === 'intensification' &&
          effCh === 'тяж' &&
          !singlesDone &&
          !rfdSpeed &&
          isSinglesCandidate(mus);
        if (wantSingles) {
          singlesDone = true;
          larrattWeeks++;
        }
        const larratt = wantSingles ? larrattSinglesFor(Number((input as any).larrattStepKg) || 0.57) : null;
        // Число сетов RFD — по уровню (speedClosesFor: beginner 3 / intermediate 4 / advanced+ 5).
        const rfdSets = rfdSpeed
          ? Math.max(1, Math.min(speedClosesFor(level).sets, perExerciseCap(mus, level)))
          : setsBase;
        const protocolSets = wantSingles && larratt ? larratt.sets : rfdSets;
        // Травма применяется ОДИН раз — здесь, в дозе сета (и в весе ниже).
        // Финализатор добивает только свои добавленные упражнения (provenance
        // 'finalizer'), иначе получалось 0.5³ → 1/8 объёма.
        const sets = Math.max(
          1,
          Math.min(perExerciseCap(mus, level), Math.max(1, Math.round(protocolSets * injuryFactor))),
        );
        const protocolReps: [number, number] = wantSingles ? [1, 1] : rfdSpeed ? [3, 3] : repsBase;
        const reps: [number, number] =
          injuryRepsCap == null
            ? protocolReps
            : [Math.min(protocolReps[0], injuryRepsCap), Math.min(protocolReps[1], injuryRepsCap)];
        // PRO-PLAN double progression: повторы растут внутри блока (не в синглах/RFD).
        let repsFinal: [number, number] =
          repsShift > 0 && !wantSingles && !rfdSpeed
            ? [Math.min(15, reps[0] + repsShift), Math.min(15, reps[1] + repsShift)]
            : reps;
        const iqRir = (mus === 'side_pressure' && iqSide < 1 ? 1 : 0) + (mus.startsWith('grip_') ? gripRirAdd : 0);
        const hookShift = mus === 'supinators' || mus === 'wrist_flexors' ? pro5safety.hookRirShift || 0 : 0;
        // PRO-5 P4: RIR по карте StrengthLog (только явный rpeParity, делоад/пик — как было).
        const rirBase =
          (input as any).rpeParity === true && !isDeload && phase !== 'peaking'
            ? strengthLogRir(Math.min(8, Math.max(1, w)), effCh)
            : rirFor(effCh, phase, w, technique);
        const sorenessRir = w === 1 && Number(eff.soreness010) >= 7 ? 1 : 0;
        const rirRaw =
          wantSingles && larratt
            ? larratt.rir
            : Math.max(0, Math.min(5, rirBase + (pro.rirShift || 0) + iqRir + hookShift + peakRir + sorenessRir));
        // Плечевые стабилизаторы — high-rep RIR≥2 (checkShoulderGuard); иначе
        // тяжёлая сессия ставит RIR 1 и guard ругается (аудит 2026-12).
        const rir = mus === 'shoulder_stab' ? Math.max(2, rirRaw) : rirRaw;
        const exTpl = pickExerciseForMuscle(
          mus,
          role,
          equipment,
          favorite,
          excluded,
          usedInSession,
          technique,
          mobilityRestrictions,
          injuries,
          level,
          w,
          (input as any).rotationMode === true,
          implementBias,
          (input as any).bicepsEmphasis === true,
          useV2Selection,
          !!eff.avoidAxialLoad,
          !!eff.fewerCompound,
        );
        if (!exTpl) {
          // Соседняя мышца того же семейства (biceps_long/short) в этой сессии уже
          // закрыта одним упражнением — это не «нет безопасного упражнения», а
          // покрытие семейства. Не пугаем ложной тревогой.
          const siblings = ARM_MUSCLE_SIBLINGS[mus] || [];
          const coveredBySibling = siblings.some((sib) => exercises.some((e) => e.muscle === sib));
          if (!coveredBySibling) {
            addSelectionWarning(
              `missing:${mus}:${mobilityRestrictions.join('|')}`,
              `Н${w} ${mus}: нет безопасного упражнения для equipment/ограничений; произвольная замена не используется.`,
            );
          }
          continue;
        }
        usedInSession.add(exTpl.id);
        usedIdsGlobal.add(exTpl.id);
        const loadMode = loadModeForExercise(exTpl);
        // Статика (iso/hold в id/паттерне или явные поля каталога): билдер
        // обязан ставить тот же контракт, что MEV-floor/applyArmEdits, иначе
        // tendon-бюджет считает изометрию спортом, а печать/ICS обещают динамику.
        const exIdLow = String(exTpl.id || '').toLowerCase();
        const exMpLow = String(exTpl.movementPattern || '').toLowerCase();
        const isIsoExercise =
          /iso|hold/i.test(exIdLow) ||
          /iso|hold/i.test(exMpLow) ||
          !!(exTpl as any).isStatic ||
          Number((exTpl as any).holdSeconds) > 0;
        if (isIsoExercise) repsFinal = [1, 1];
        const isoHoldSeconds = isIsoExercise
          ? mus === 'grip_support' || mus === 'grip_pinch' || mus === 'grip_crush'
            ? effCh === 'техника'
              ? 15
              : 10
            : 10
          : undefined;

        const sgTpl = (exTpl.substitutionGroup || '').toString();
        // Аудит 2026-11: band ≠ стол. Стол — это спортивная специфика (пронация/
        // супинация/cup/rising/hook/lat_drag/table), а не материал снаряда: иначе
        // любая резина (наружная ротация плеча, разгибание кисти, kingsmove) делала
        // сессию «столом» и раздувала tableTime/tableSessionShare — headline-метрику
        // «специфика стола», а не буквальное время за столом.
        const isTable =
          sgTpl.includes('pronation') ||
          sgTpl.includes('supination') ||
          sgTpl === 'cup_iso' ||
          exTpl.id.includes('hook') ||
          exTpl.id.includes('lat_drag') ||
          sgTpl === 'rising' ||
          exTpl.id.includes('table');
        const angle = workingAngleFor(mus, w, sessionIdx, technique, angleHistory);
        if (!angleHistory[mus]) angleHistory[mus] = [];
        angleHistory[mus].push(angle);

        // Вес: теперь через workMax (PRO), а не 0; tempo зависит от kind
        const tempoForKind =
          mus === 'side_pressure'
            ? '3-1-1-0'
            : kind === 'stress'
              ? '2-0-1-0'
              : kind === 'heavy'
                ? '2-1-1-0'
                : '3-1-1-0';
        const workSets: ArmSet[] = [];
        // Вес упражнения одинаков для всех сетов: раньше шаг +0.5 кг считался
        // внутри цикла и обновлял lastWeightWeek на первом сете, из-за чего
        // второй сет получал базу (лесенка вниз: 8.5 → 8.0) — аудит 2026-12.
        const pct =
          wantSingles && larratt
            ? larratt.pctOfMax
            : effCh === 'тяж'
              ? 0.82
              : effCh === 'техника'
                ? 0.6
                : effCh === 'памп'
                  ? 0.68
                  : 0.65;
        // cross-meso: если есть предыдущий план — его финальный вес +2.5% как база
        let effectiveWorkMax: Record<string, number> = { ...mergedWorkMax };
        if (crossMesoWorkMax && crossMesoWorkMax[mus] != null) {
          const baseFromPrev = crossMesoWorkMax[mus];
          const curMax = weightForMuscle(mus, effectiveWorkMax, 1);
          // берём максимум из текущего workMax и предыдущего прогрессированного
          if (baseFromPrev > curMax) {
            effectiveWorkMax = { ...effectiveWorkMax, [mus]: baseFromPrev };
          }
        }
        // Волна 20: фактические веса по exerciseId профиля (`workMaxByExercise`)
        // перекрывают мышцевую базу ТОЛЬКО для этого упражнения; остальные факторы те же.
        const byExerciseRaw = input.workMaxByExercise ? input.workMaxByExercise[String(exTpl.id || '')] : undefined;
        const byExerciseMax = Number(byExerciseRaw);
        if (byExerciseRaw != null && Number.isFinite(byExerciseMax) && byExerciseMax > 0) {
          effectiveWorkMax = { ...effectiveWorkMax, [mus]: byExerciseMax };
        }
        const injuryWeightFactor = armInjuryWeightFactor(injuries, mus);
        // 26.10.2026: вес только для внешнего отягощения. Резина/свой вес не
        // измеряются килограммами на грифе — иначе «внутренняя ротация на резине»
        // печаталась как 54.5 кг (BW×0.68). Внешняя изометрия (блок/снаряд) кг сохраняет.
        const wgtBase = hasExternalLoad(loadMode)
          ? weightForMuscle(mus, effectiveWorkMax, pct) * injuryWeightFactor
          : 0;
        const wgtRaw = weekLoadMult === 1 || wgtBase === 0 ? wgtBase : wgtBase * weekLoadMult;
        let wgt = Math.round(wgtRaw * 2) / 2;
        const maxKg = hasExternalLoad(loadMode) ? weightForMuscle(mus, effectiveWorkMax, 1) : 0;
        // Аудит 2026-11 (P1-6): 0.5%/нед на 5 кг = 0.025 кг — округление до 0.5 кг
        // стирало прогрессию. Для лёгких ТЯЖЁЛЫХ весов (<20 кг) держим минимум +0.5 кг/нед,
        // но только если недельная цель не ниже прошлой (техника/памп/волна не выравниваются).
        const canBump =
          wgt > 0 &&
          wgt < 20 &&
          effCh === 'тяж' &&
          effectiveCyclePct > 0 &&
          !isDeload &&
          !isPeaking &&
          !peaksRuntime.taperWeeks.includes(w) &&
          (lastWeightWeek[mus] ?? 0) < w;
        if (canBump) {
          const prevW = lastWeightByMuscle[mus] || 0;
          if (prevW > 0 && wgtRaw >= prevW - 0.001 && wgt <= prevW && prevW + 0.5 <= maxKg) wgt = prevW + 0.5;
          // База шага — ПЕРВЫЙ тяжёлый вес мышцы в неделе (техника/памп её не сдвигают;
          // второй сеанс той же недели не толкает ещё +0.5).
          if (wgt > 0) {
            lastWeightByMuscle[mus] = wgt;
            lastWeightWeek[mus] = w;
          }
        } else if (wgt > 0 && effCh === 'тяж' && (lastWeightWeek[mus] ?? 0) === w) {
          // Второе тяжёлое упражнение той же мышцы в той же неделе получает тот же
          // недельный вес, а не снова базу.
          const weekW = lastWeightByMuscle[mus] || 0;
          if (weekW > 0 && wgt <= weekW && weekW <= maxKg) wgt = weekW;
        }
        for (let s = 0; s < sets; s++) {
          const repVal = isIsoExercise ? 1 : repsFinal[0] + Math.floor(rng() * (repsFinal[1] - repsFinal[0] + 1));
          workSets.push({
            reps: repVal,
            rir,
            weight: wgt,
            restSeconds: rfdSpeed
              ? 90
              : mus === 'side_pressure'
                ? 180
                : mus.includes('grip')
                  ? kind === 'stress'
                    ? 180
                    : 120
                  : effCh === 'тяж'
                    ? 120
                    : 90,
            tempo: tempoForKind,
            technique: isIsoExercise
              ? 'isometric'
              : mus === 'side_pressure' && effCh === 'тяж'
                ? 'none'
                : effCh === 'техника' && isIsoExercise
                  ? 'isometric'
                  : kind === 'stress'
                    ? 'stress_single'
                    : 'none',
            holdSeconds: isIsoExercise
              ? isoHoldSeconds
              : (exTpl.substitutionGroup === 'grip_support' ||
                    exTpl.substitutionGroup === 'grip_pinch' ||
                    exTpl.substitutionGroup === 'grip_crush') &&
                  /hold|iso|удержан|статик|hang|вис|silver_bullet/i.test(`${exTpl.id} ${exTpl.name}`)
                ? effCh === 'техника'
                  ? 15
                  : 10
                : undefined,
          });
        }

        // PRO-PLAN P0-2: разминочная рампа тяжёлого упражнения (BB-паттерн в арм-масштабе).
        let warmupSets: Array<{ load: number; reps: number }> | undefined;
        try {
          const topSetW = workSets.length ? Math.max(...workSets.map((x) => Number(x.weight) || 0)) : 0;
          if (effCh === 'тяж' && !wantSingles && topSetW > 0) warmupSets = buildArmWarmupSets(topSetW);
        } catch {
          warmupSets = undefined;
        }

        // TOP wave-9: showcase-протокол хвата — один в неделю (peak → overcrush, intensification → negatives)
        let gripShow: '' | 'over' | 'neg' = '';
        if (!gripExecDone && mus.startsWith('grip_')) {
          gripExecDone = true;
          if (gripPhaseName === 'peak') {
            gripShow = 'over';
            for (const ws of workSets) (ws as any).holdSeconds = 12;
          } else {
            gripShow = 'neg';
            for (const ws of workSets) (ws as any).tempo = '5-1-1-0';
          }
        }

        // P1-9: drop-set (opt-in: гипертрофия + памп-изоляция) — +1 сет, кап не превышаем.
        let dropSet = false;
        let finalSets = sets;
        try {
          if (
            (input as any).intensityTechniques === true &&
            goal === 'hypertrophy' &&
            effCh === 'памп' &&
            !isIsoExercise &&
            String(exTpl.type) === 'isolation' &&
            !isDeload &&
            sets >= 2 &&
            sets < perExerciseCap(mus, level)
          ) {
            const last = workSets[workSets.length - 1];
            const w0 = Number(last?.weight) || 0;
            if (w0 > 0) {
              workSets.push({
                ...last,
                weight: Math.max(0.5, Math.round(w0 * 0.7 * 2) / 2),
                reps: Math.min(30, (Number(last.reps) || 10) + 2),
                rir: 0,
                restSeconds: 0,
              });
              finalSets = workSets.length;
              dropSet = true;
              dropSetsApplied++;
            }
          }
        } catch {
          dropSet = false;
          finalSets = sets;
        }

        // PRO-5 G7: честная пометка веса-ориентира (workMax пуст — прогрессия не ведётся).
        let wEstimated = false;
        try {
          // Волна 20 (review): «ориентир» считается по effectiveWorkMax — он включает
          // per-exercise max (workMaxByExercise) и cross-meso базу этой мышцы; иначе
          // упражнение с реальным max по exerciseId ложно получало «вес ориентир».
          wEstimated = weightHonestyMark(mus, effectiveWorkMax) && !(crossMesoWorkMax && crossMesoWorkMax[mus] != null);
        } catch {
          wEstimated = true;
          markDegraded('проверка workMax недоступна — вес отмечен как ориентир');
        }
        // Нет килограммов у внешней нагрузки (workMax не задан) — пометка «вес ориентир».
        // Для резины/своего веса кг не предусмотрены: отдельная честная строка
        // «по RIR», иначе «задайте workMax» врёт про такой снаряд.
        const noKg = !hasExternalLoad(loadMode);
        if (!noKg && workSets.every((x) => !(Number(x.weight) > 0))) {
          wEstimated = !(crossMesoWorkMax && crossMesoWorkMax[mus] != null);
        }
        exercises.push({
          muscle: mus as any,
          name: exTpl.name,
          role,
          character: effCh,
          sets: finalSets,
          repsRange: repsFinal,
          rir,
          workSets,
          workingAngle: angle,
          isTable: !!isTable,
          isStatic: isIsoExercise,
          tempoSpec: workSets[0]?.tempo,
          restSeconds: workSets[0]?.restSeconds,
          movementPattern: exTpl.movementPattern,
          substitutionGroup: exTpl.substitutionGroup,
          exerciseId: exTpl.id,
          equipment: exTpl.equipment,
          loadMode: loadMode,
          provenance: 'catalog',
          provenanceSource: `exercise-catalog-arm:${exTpl.id}`,
          holdSeconds:
            gripShow === 'over'
              ? 12
              : isIsoExercise
                ? isoHoldSeconds
                : (mus === 'grip_support' || mus === 'grip_pinch' || mus === 'grip_crush') &&
                    /hold|iso|удержан|статик|hang|вис|silver_bullet/i.test(`${exTpl.id} ${exTpl.name}`)
                  ? effCh === 'техника'
                    ? 15
                    : 10
                  : undefined,
          ...(warmupSets && warmupSets.length ? { warmupSets } : {}),
          comment:
            (rfdSpeed
              ? `RFD-скорость ${rfdSets}×3 @RPE8: ускорение через весь диапазон, отдых 90с · ${exTpl.technique || ''}`
              : exTpl.technique || '') +
              (gripShow === 'over' ? ' · пережим 8–12с (дожим)' : gripShow === 'neg' ? ' · негативы 5с' : '') +
              (dropSet ? ' · 💧 drop-set: −30% вес, без отдыха' : '') +
              (wantSingles && larratt
                ? ` · ${String(larratt.comment || '').replace(/^Larratt-синглы/i, 'Синглы Ларратта')}`
                : '') +
              (noKg ? ' · нагрузка по RIR (кг для этого снаряда не задаются)' : '') +
              (wEstimated ? ' · вес ориентир — задайте workMax' : '') || undefined,
        });
      }

      const limits = sessionLimitsForArm({
        level,
        onCourse: !!pedAdapt,
        recoveryMult,
        discipline,
        sessionTag: tag,
      });
      if (exercises.length > limits.maxExercises) {
        // Удаляем accessory последними, primary не трогаем
        const priCount = exercises.filter((e) => e.role === 'primary').length;
        const toRemove = exercises.length - limits.maxExercises;
        // сортируем по приоритету удаления: accessory с конца
        let removed = 0;
        for (let i = exercises.length - 1; i >= 0 && removed < toRemove; i--) {
          if (
            exercises[i].role === 'accessory' ||
            priCount + (exercises.length - removed - priCount) > limits.maxExercises
          ) {
            // не удаляем единственный primary мышцы если есть
            const mus = exercises[i].muscle;
            const othersSameMus = exercises.filter((e, idx) => e.muscle === mus && idx !== i).length;
            if (exercises[i].role === 'primary' && othersSameMus === 0) continue;
            exercises.splice(i, 1);
            removed++;
          }
        }
        // fallback обрезка если не хватило: пишем, кого сняли (аудит 2026-12 —
        // раньше хвост сессии срезался молча, и инвариант FullArm ломался без следа).
        if (exercises.length > limits.maxExercises) {
          const dropped = Array.from(new Set(exercises.slice(limits.maxExercises).map((e) => e.muscle)));
          exercises.splice(limits.maxExercises);
          addSelectionWarning(
            `session-cap:${w}:${tag}`,
            `Н${w} ${tag}: канон ${limits.maxExercises} упражнений — сняты ${dropped.join(', ')} (все оставшиеся primary, переносить некуда).`,
          );
        }
      }

      const isTableSession = tag.toLowerCase().includes('table') || exercises.some((e) => e.isTable);
      const session: ArmSession = {
        day: d + 1,
        weekOffset: w - 1,
        character: ch,
        sessionTag: tag,
        tableTime: isTableSession,
        exercises,
      };
      if (exercises.length > 0) {
        try {
          if (!Number.isFinite(Number((session as any).durationMin)) || !(session as any).durationMin) {
            session.durationMin = estimateArmSessionDuration(session).durationMin;
          }
        } catch {
          /* оценка длительности опциональна */
        }
        sessions.push(session);
      }
      sessionIdx++;
    }

    // R7: ротация медли — фокус-снаряд недели в note (видно в UI и печати,
    // объём не трогаем: ротация — про снаряд, не про сеты).
    let weekNote: string | undefined;
    try {
      const mid = String((input as any).medleyId || '');
      if (mid && getMedley(mid)) {
        const impl = medleyRotationForWeek(mid, w);
        if (impl) weekNote = `🎯 Медли-фокус: ${armImplementRu(impl)}`;
      }
    } catch {
      weekNote = undefined;
      markDegraded('медли-фокус недоступен — ротация не добавлена');
    }
    if (cutPlan && cutPlan.lossKg > 0 && w <= cutPlan.weeksOut && (!cutPlan.guard || cutPlan.guard.allowed)) {
      const targetKg = Math.max(cutPlan.targetKg, Math.round((cutPlan.startKg - cutPlan.weeklyLossKg * w) * 10) / 10);
      weekNote = `${weekNote ? `${weekNote} ` : ''}⚖️ вес ≤ ${targetKg} кг`;
    }
    // PRO-PLAN: база-якорь (присед/тяга/фермер) — отдельная LegsCore-сессия 1×/нед.
    if (anchorProto && !isDeload && !isPeaking && !peaksRuntime.taperWeeks.includes(w)) {
      try {
        const anchor = buildArmAnchorSession(anchorProto as any, mergedWorkMax);
        if (anchor) {
          const weekTotals: Record<string, number> = {};
          for (const s of sessions)
            for (const e of s.exercises) weekTotals[e.muscle] = (weekTotals[e.muscle] || 0) + (e.sets || 0);
          const fits: any[] = [];
          for (const ex of anchor.exercises) {
            const mrv = mrvByMuscle[ex.muscle] ?? 99;
            if ((weekTotals[ex.muscle] || 0) + ex.sets <= mrv) {
              fits.push(ex);
              weekTotals[ex.muscle] = (weekTotals[ex.muscle] || 0) + ex.sets;
            }
          }
          if (fits.length) {
            const anchorSession: ArmSession = {
              // 26.10.2026 было→стало: `schedule.length + 1` давал день 8 при
              // неделе 1..7 — ICS ставил сессию на понедельник следующей недели,
              // годовой макрос давал коллизию (8-1)%7=0. Ставим последний день.
              day: Math.min(7, pattern.schedule.length),
              weekOffset: w - 1,
              character: 'тяж',
              sessionTag: 'LegsCore',
              tableTime: false,
              exercises: fits,
              note: anchor.note + (fits.length < anchor.exercises.length ? ' (часть снята MRV-капом)' : ''),
            };
            try {
              anchorSession.durationMin = estimateArmSessionDuration(anchorSession).durationMin;
            } catch {
              /* опционально */
            }
            sessions.push(anchorSession);
          }
        }
      } catch {
        markDegraded('база-якорь недоступна — сессия LegsCore пропущена');
      }
    }
    const weekBlock = blockForWeek(planBlocks, w);
    planWeeks.push({
      week: w,
      phase,
      deload: isDeload,
      taper,
      // Аудит 2026-10: множитель микро-цикла едет в план — гварды нормализуют им объём
      weekMult: Math.round(weekMult * 1000) / 1000,
      tableRatio: sessions.filter((s) => s.tableTime).length / Math.max(1, sessions.length),
      sessions,
      // Фактический вид недели после safety-замены stress→heavy (для rationale/печати).
      tableKind: kind,
      ...(weekNote ? { note: weekNote } : {}),
      ...(weekBlock ? { block: `${weekBlock.name} (${weekBlock.weekStart}–${weekBlock.weekEnd})` } : {}),
      ...(peaksRuntime.markers[w] ? { peak: peaksRuntime.markers[w] } : {}),
    });
  }

  // Аудит 2026-11 (P0-1): калибровочная неделя 1 — тестовый блок, пока workMax нет.
  if ((input as any).calibrationPending === true && planWeeks.length > 0) {
    try {
      const inj = injectArmTestWeek(
        { pattern, weeks: planWeeks, rotationMuscleVolume: {}, rationale: [], level, discipline, mrvByMuscle } as any,
        { targets: [1], level },
      );
      planWeeks = inj.plan.weeks;
      for (const line of inj.notes) calibrationLines.push(line);
      if (inj.applied > 0) {
        calibrationLines.push('🧪 Калибровочная неделя 1: тестовый блок вставлен — введите факт и пересоберите план.');
      }
    } catch {
      markDegraded('калибровочная неделя недоступна');
    }
  }

  // TOP wave-4: contestSim перестраивает последнюю неделю в генеральную репетицию (до подсчёта объёма)
  let simRationale: string[] = [];
  if ((input as any).contestSim === true && planWeeks.length >= 2) {
    try {
      const rtTarget = discipline === 'armlifting' ? Number((mergedWorkMax as any)['grip_support'] ?? NaN) : NaN;
      const applied = applyContestSimToPlan({ pattern, weeks: planWeeks, rationale: [] } as any, {
        level,
        discipline,
        strapExpected: !!(input as any).strapExpected,
        foulIds: (input as any).foulIds,
        targetKg: rtTarget,
        supermatch: !!(input as any).supermatch,
      });
      if (applied.applied) {
        for (let i = 0; i < planWeeks.length; i++) planWeeks[i] = applied.plan.weeks[i];
        simRationale = (applied.plan.rationale || [])
          .filter((l: string) => /Contest-sim|Симуляция старта/.test(l))
          .map((l: string) => localizeContestSimText(l));
        if (applied.warning) simRationale.push(localizeContestSimText(applied.warning));
      } else if (applied.warning) {
        simRationale = [localizeContestSimText(applied.warning)];
      }
    } catch {
      markDegraded('симуляция старта недоступна — финальная неделя без симуляции');
    }
  }

  // TOP wave-7: Table-IQ инъекция containment при срывах ≥40% (до подсчёта объёма)
  let tableInjectNotes: string[] = [];
  try {
    const boutsIn = (input as any).bouts;
    if (Array.isArray(boutsIn) && boutsIn.length) {
      const inj = injectTableCorrections({ pattern, weeks: planWeeks, rationale: [] } as any, boutsIn, {
        level,
        workMax: mergedWorkMax,
        mrvByMuscle,
      });
      for (let i = 0; i < planWeeks.length; i++) planWeeks[i] = inj.plan.weeks[i];
      tableInjectNotes = inj.notes;
    }
  } catch {
    markDegraded('Table-IQ инъекция недоступна — коррекции стола не добавлены');
  }

  // TOP wave-8: унилатеральные бонусные сеты слабой руки — пост-проход по готовым неделям.
  // Только здесь виден полный недельный объём (мид-билд гард слеп к будущим сессиям + sim/inject уже применены).
  // 1 сет при 7–12%, 2 при ≥12%; кламп в MRV и per-exercise cap; deload/taper/peaking пропускаются.
  let uniBonusSets = 0;
  if (lrWeak != null && (lrPct ?? 0) >= 7) {
    try {
      const want = (lrPct ?? 0) >= 12 ? 2 : 1;
      const UNI = new Set([
        'wrist_flexors',
        'wrist_extensors',
        'pronators',
        'supinators',
        'risers',
        'thumb',
        'brachialis',
        'biceps_long',
        'brachioradialis',
      ]);
      for (const wk of planWeeks) {
        if ((wk as any).deload || (wk as any).taper || wk.phase === 'peaking') continue;
        const totals: Record<string, number> = {};
        for (const s of wk.sessions || [])
          for (const e of s.exercises || []) totals[e.muscle] = (totals[e.muscle] || 0) + (e.sets || 0);
        for (const s of wk.sessions || []) {
          const ex = (s.exercises || []).find(
            (e: any) => UNI.has(e.muscle) && !/унилатерально/.test(String(e.comment || '')),
          );
          if (!ex) continue;
          const mrv = mrvByMuscle[ex.muscle] ?? 99;
          if ((totals[ex.muscle] || 0) + want > mrv || ex.sets + want > perExerciseCap(ex.muscle, level)) {
            ex.comment =
              `${ex.comment || ''} + слабой (${lrWeak}): без запаса до MRV — 2 подх. из этих унилатерально`.trim();
            continue;
          }
          const template: ArmSet = ex.workSets[ex.workSets.length - 1] || {
            reps: 10,
            rir: 2,
            weight: 0,
            restSeconds: 90,
          };
          for (let i = 0; i < want; i++) ex.workSets.push({ ...template });
          ex.sets += want;
          totals[ex.muscle] += want;
          uniBonusSets += want;
          ex.comment =
            `${ex.comment || ''} + унилатерально слабой (${lrWeak}): +${ruCount(want, RU_SETS)} сверху`.trim();
        }
      }
    } catch {
      markDegraded('L/R добивка недоступна — унилатеральные сеты не добавлены');
    }
  }

  // Готовность жёлтая (opt-in readinessAutoApply): практика авторегуляции — только неделя 1.
  // Красная готовность уже обработана выше (делод недели 1), поведение не меняется.
  let readinessAdjustment: ArmPlan['readinessAdjustment'];
  let readinessPracticeOutcome: ArmYellowPracticeOutcome | undefined;
  if ((input as any).readinessAutoApply === true && readinessStatus === 'yellow') {
    readinessPracticeOutcome = applyArmYellowReadinessPractice(planWeeks);
    readinessAdjustment = {
      status: 'yellow',
      volumeMult: readinessPracticeOutcome.volumeMult,
      rirShift: 1,
      applied: readinessPracticeOutcome.applied,
    };
  }
  // Возврат к нагрузке: верхние границы веса/RIR/холда на все недели (caps, не назначение).
  let returnToLoadApplied: ArmPlan['returnToLoadApplied'];
  const returnToLoadInput = (input as any).returnToLoad as ArmReturnToLoadApply | undefined;
  if (returnToLoadInput && typeof returnToLoadInput === 'object') {
    // Тот же публичный хелпер, что UI зовёт после пост-инъекций; workMax — уже
    // смерженный (калибровка/PRO-патч), rationale добавим ниже один раз.
    const capsCarrier = {
      weeks: planWeeks,
      inputSnapshot: {
        workMax: mergedWorkMax,
        ...(input.workMaxByExercise ? { workMaxByExercise: input.workMaxByExercise } : {}),
      },
    } as unknown as ArmPlan;
    applyArmReturnToLoadCapsToPlan(capsCarrier, returnToLoadInput);
    returnToLoadApplied = capsCarrier.returnToLoadApplied;
  }

  // Rationale — расширено table 3/2/1 и tendon
  const rationale: string[] = [];
  rationale.push(
    `Дисциплина: ${(ARM_DISCIPLINE_LABEL as Record<string, string>)[discipline] || discipline}, техника: ${
      (ARM_TECHNIQUE_LABEL as Record<string, string>)[technique] || technique
    }, цель: ${(ARM_GOAL_LABEL as Record<string, string>)[goal] || goal}, уровень: ${ARM_BUILDER_LEVEL_RU[level] || level}`,
  );
  rationale.push(`Сплит: ${pattern.name} (${pattern.sessionsPerRotation}x/${pattern.rotationDays}дн)`);
  if (strongSupportMuscles.length > 0) {
    rationale.push(
      `Сильные зоны (${strongSupportMuscles.map((m) => ARM_MUSCLE_RU[m] || m).join(', ')}) — поддерживающий объём ×0.9: приоритет слабым зонам.`,
    );
  }
  rationale.push(
    `Периодизация: ${Object.entries(phaseMap)
      .map(([wk, ph]) => `Н${wk}:${ARM_BUILDER_PHASE_RU[String(ph)] || String(ph)}`)
      .join(', ')}`,
  );
  if (cycleNote) rationale.push(cycleNote);
  // PRO-PLAN: мезо-блоки / стиль прогрессии / старты / дневниковая разгрузка / якорь.
  if (planBlocks.length)
    rationale.push(`Мезо-блоки: ${planBlocks.map((b) => `${b.name} (Н${b.weekStart}–${b.weekEnd})`).join(' → ')}.`);
  if (progressionStyle === 'double')
    rationale.push('Прогрессия double: повторы +1/нед в блоке (до +3), вес +2.5% между блоками; RIR держит цель.');
  else if (progressionStyle === 'wave')
    rationale.push('Прогрессия wave: тяжёлая/средняя/лёгкая недели внутри блока (+1.5% базы за блок).');
  for (const line of peaksRuntime.notes) rationale.push(line);
  if (autoPeakNote) rationale.push(autoPeakNote);
  if (adaptiveTaperLine) rationale.push(adaptiveTaperLine);
  if (implementBias)
    rationale.push(
      `🖐️ Снаряд платформы: приоритет «${
        ARM_IMPLEMENT_LABEL[String((input as any).gripImplement)] || String((input as any).gripImplement)
      }» в пулах хвата (ориентир — шкала платформы).`,
    );
  // P0-1: сводка «план ↔ факт» + честные последствия по плато/опережению.
  if (factFeedback.muscles.length && crossMesoWorkMax) {
    rationale.push(factFeedback.summary);
    const beats = factFeedback.muscles.filter((f) => f.status === 'beat');
    const stalled = factFeedback.muscles.filter((f) => f.status === 'stalled');
    if (beats.length)
      rationale.push(
        `Факт превысил план: ${beats
          .slice(0, 4)
          .map((f) => f.muscle)
          .join(', ')} — ставка ${progRates.mesoRate.toFixed(3)} на эти мышцы.`,
      );
    if (stalled.length) {
      rationale.push(
        `⛔ Плато по факту: ${stalled
          .slice(0, 4)
          .map((f) => f.muscle)
          .join(', ')} — вес −2%, проверьте сон/питание.`,
      );
      feedbackWarnings.push(`Плато факта (дневник): ${stalled.map((f) => f.muscle).join(', ')} — ставка мезо снижена.`);
    }
  }
  // P1-8 / P1-7 / P1-9 / P2-14: честные строки профессионального контура.
  if (readinessDeload)
    rationale.push('🩺 Готовность красная: первая неделя — разгрузка (60%, RIR+2) до восстановления.');
  if (readinessAdjustment?.applied) {
    rationale.push(
      `Готовность жёлтая: неделя 1 — объём ×${readinessAdjustment.volumeMult} (цель 0.85, округление по сетам), RIR+1 (практика авторегуляции, не мед. норма).`,
    );
  } else if (readinessAdjustment && !readinessAdjustment.applied) {
    if (readinessPracticeOutcome?.reason === 'no_removable') {
      rationale.push(
        'Готовность жёлтая: неделя 1 — все упражнения по 1 сету, объём не снизить; RIR+1 не применён (практика).',
      );
    } else {
      rationale.push('Готовность жёлтая: неделя 1 уже делод/тейпер/пик — авторегуляция не применена (практика).');
    }
  }
  // Волна 20: боль-монитор — честная строка по вердикту движка (stop/deload →
  // разгрузка недели 1; caution/no_data — только строка; ok — тихо).
  if (painMonitorResult) {
    const verdictRu = ARM_PAIN_VERDICT_RU[painMonitorResult.verdict] || 'нет данных';
    const reasons = Array.isArray(painMonitorResult.reasons) ? painMonitorResult.reasons.join('; ') : '';
    if (painMonitorResult.verdict === 'stop' || painMonitorResult.verdict === 'deload') {
      const deloadText = painMonitorDeload
        ? 'Неделя 1 — разгрузка (как при красной готовности).'
        : 'План короче 3 нед — разгрузка недели 1 не применялась.';
      rationale.push(
        `🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): вердикт «${verdictRu}»${
          reasons ? ` — ${reasons}` : ''
        }. ${deloadText}`,
      );
    } else if (painMonitorResult.verdict === 'caution') {
      const nextStep = String(painMonitorResult.nextStep || '').trim();
      rationale.push(
        `🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): вердикт «${verdictRu}»${
          reasons ? ` — ${reasons}` : ''
        }. Изменений в плане нет${nextStep ? `: ${nextStep}` : ''}`,
      );
    } else if (painMonitorResult.verdict === 'no_data') {
      rationale.push(
        `🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): нет данных — ${reasons || 'правило не применено'}.`,
      );
    }
  }
  if (returnToLoadApplied) {
    let rtLine = `Возврат к нагрузке (${returnToLoadApplied.phase}): вес ≤ ${returnToLoadApplied.maxLoadPct}% workMax, RIR ≥ ${returnToLoadApplied.minRir}, холд ≤ ${returnToLoadApplied.maxHoldSeconds}с (практика/эвристика)`;
    if (!returnToLoadApplied.allowed)
      rtLine += '; фаза hold: нагрузка ограничена 0% — не медицинское назначение, при острой боли стоп/врач';
    rationale.push(`${rtLine}.`);
  }
  // labWarnings уже учтены в labMrvMultiplier, но строки не должны теряться (дедуп).
  if (Array.isArray(input.labWarnings)) {
    const seenLab = new Set<string>();
    for (const raw of input.labWarnings) {
      const text = String(raw ?? '').trim();
      if (!text) continue;
      const line = `⚠ Лаб-коррекция: ${text}`;
      if (seenLab.has(line) || rationale.includes(line)) continue;
      seenLab.add(line);
      rationale.push(line);
    }
  }
  if (checkinTrend && checkinTrend.weeks > 0) {
    rationale.push(`🗓 Чек-ин недели: ${checkinTrend.notes.join(' ')}`);
    if (checkinTrend.painWarn)
      feedbackWarnings.push(
        `Чек-ин: боль локтя ${checkinTrend.painAvgLast2}/10 две недели — первая неделя разгрузочная.`,
      );
  }
  if (muscleLoadAlerts.length) {
    const txt = muscleLoadAlerts
      .slice(0, 4)
      .map((a) => `${a.muscle} (7д ${a.sets7} vs ср.${a.weeklyAvg}, ×${a.ratio})`)
      .join('; ');
    rationale.push(`⚖️ Локальная перегрузка дневника: ${txt} — первые 2 недели объём ×0.8, контроль восстановления.`);
    feedbackWarnings.push(`Локальная перегрузка дневника: ${txt}.`);
  }
  if (acwrDangerCanonical.length) {
    const txt = acwrDangerCanonical.map((m) => `${ARM_MUSCLE_RU[m] || m} [${m}]`).join(', ');
    rationale.push(
      `⚖️ ACWR danger (хаб): ${txt} — первые 2 недели объём ×0.8 (тот же коэффициент, что перегрузка дневника), контроль восстановления.`,
    );
    feedbackWarnings.push(`ACWR danger по мышцам: ${txt}.`);
  }
  if (dropSetsApplied > 0)
    rationale.push(`💧 Drop-set: +${dropSetsApplied} мини-сетов на памп-изоляции (гипертрофия, без отдыха).`);
  if (cutPlan) rationale.push(`⚖️ Сгонка к старту: ${cutPlan.note}`);
  if (cutPlan?.guard && !cutPlan.guard.allowed) {
    rationale.push(`⛔ Безопасность весогонки: ${cutPlan.guard.label}`);
    feedbackWarnings.push(`Весогонка заблокирована гейтом безопасности: ${cutPlan.guard.label}.`);
  } else if (cutPlan?.guard && cutPlan.guard.status === 'caution') {
    const cautionLine = cutPlan.guard.warnings[0] || cutPlan.guard.notes[0] || cutPlan.guard.label;
    if (cautionLine) feedbackWarnings.push(`Весогонка (осторожно): ${cautionLine}`);
  }
  if (diaryDeload)
    rationale.push(`🔄 Дневник: ACWR danger — первая неделя построена как разгрузка (60%, RIR+2) до восстановления.`);
  if (anchorProto)
    rationale.push('🏋️ База-якорь: LegsCore-сессия 1×/нед (присед/тяга/фермер) — side-цепь и общий тонус.');
  if (Number((input as any).daysPerWeek || 0) > 0) {
    const splitPerWeek = (pattern.sessionsPerRotation * 7) / Math.max(1, pattern.rotationDays);
    if (Math.abs(splitPerWeek - Number((input as any).daysPerWeek)) >= 1.5) {
      rationale.push(
        `PRO-PLAN: дней/нед ${(input as any).daysPerWeek} vs сплит ~${splitPerWeek.toFixed(1)} — выберите сплит под свою частоту.`,
      );
    }
  }
  try {
    if (effectiveCyclePct > 0 && progressionStyle !== 'double' && progressionStyle !== 'wave') {
      rationale.push(
        `Прогрессия весов +${effectiveCyclePct}%/нед${cycleProgFromLib ? ' (дефолт цикла)' : autoRateDefault ? ' (авто-дефолт)' : ''} + кросс-мезо ×${progRates.mesoRate.toFixed(3)}${progRates.migrated ? ' (раздельные поля PRO-5)' : ' (legacy correctionPct)'}.`,
      );
    }
  } catch {
    markDegraded('пояснение прогрессии недоступно');
  }
  if (mastersDeload) rationale.push('Masters 50+: делоад каждая 3-я неделя (longevity Devon-трек).');
  if (specSchedule.active) rationale.push(`Специализация: ${specSchedule.rationale}`);
  const tableKinds = planWeeks
    .map((wk) => {
      const rawKind = String((wk as any).tableKind || tableWeekKind(wk.week, weeks));
      return ARM_TABLE_KIND_RU[rawKind] || rawKind;
    })
    .join('/');
  rationale.push(
    `Стол 3/2/1: ${tableKinds} (умеренная 50-75% 1-3 мин / тяжёлая 75-100% 10с-1мин / стресс 100-125% 5-10с)`,
  );
  const tableSummary = tableTimeSummary(planWeeks, tableRatio);
  rationale.push(
    `Сессии за столом: цель ${(tableRatio * 100).toFixed(0)}%, факт ${(tableSummary.tableSessionShare * 100).toFixed(0)}%; минуты ${tableSummary.tableMinutesShare == null ? 'нет данных' : `${(tableSummary.tableMinutesShare * 100).toFixed(0)}%`}; цель применяется к доле сессий.`,
  );
  rationale.push(
    `Бюджет: recovery×${recoveryMult.toFixed(2)} lab×${labMult.toFixed(2)} nutrition×${nutritionMult.toFixed(2)} ped×${pedMult.toFixed(2)} tendon×${tendonMultGlobal.toFixed(2)} (кап сухожилий 1.2×)`,
  );
  if (isTendonMuscle('wrist_flexors'))
    rationale.push(
      `Лимит сухожилий ${ruCount(tendonWeeklyLimit(level), RU_SETS)}/нед для сгибателей кисти, пронаторов и супинаторов`,
    );
  if (crossMesoWorkMax)
    rationale.push(`Кросс-мезо: веса +2.5% от предыдущего мезоцикла (${Object.keys(crossMesoWorkMax).length} групп)`);
  // TOP wave-6: кросс-мезо лестницы — прогресс имплемента между мезоциклами
  try {
    const prevSnap = (input.previousPlan as any)?.inputSnapshot;
    if (prevSnap?.ladderFrom && input.ladderFrom && prevSnap.ladderFrom === input.ladderFrom) {
      const prev = Number(prevSnap.ladderValue);
      const cur = Number(input.ladderValue);
      if (Number.isFinite(prev) && prev > 0 && Number.isFinite(cur) && cur > 0) {
        const d = Math.round(((cur - prev) / prev) * 1000) / 10;
        const nx = nextImplement(input.ladderFrom, cur, (input.sex as string) || 'male');
        rationale.push(
          `Лестница ${armImplementRu(input.ladderFrom)}: ${d >= 0 ? '+' : ''}${d}% за мезоцикл — ${nx.ready && nx.next ? `готов к ${armImplementRu(nx.next)}` : 'держать базу'}.`,
        );
      }
    }
  } catch {
    markDegraded('медли/лестница прогрессии недоступна — переход пропущен');
  }
  // PRO A–J: строки оркестратора (аддитивно)
  for (const line of pro.rationale) rationale.push(line);
  for (const line of calibrationLines) rationale.push(line);
  for (const line of selectionWarnings) rationale.push(line);
  // TOP T1/T2a/T7a: матчап + RFD + L/R (только при заданных входах)
  if (matchupPlan) rationale.push(`Матчап: ${matchupPlan.note}`);
  if (rfdNote) rationale.push(`RFD: ${rfdNote}`);
  if (lrNote) rationale.push(lrNote);
  for (const line of simRationale) rationale.push(line);
  for (const line of tableInjectNotes) rationale.push(line);
  if (uniBonusSets > 0)
    rationale.push(
      `L/R добивка: +${ruAdjCount(uniBonusSets, RU_ADJ_UNILATERAL, RU_SETS)} слабой (${lrWeak}) в клампе MRV.`,
    );
  // PRO-5: честные строки (деградация/PED/ACWR/safety/синглы/RPE/сплит-подсказка).
  if (pedNote) rationale.push(pedNote);
  if (acwrNote) rationale.push(`PRO-5: ${acwrNote}`);
  for (const line of pro5safety.notes) rationale.push(line);
  if ((input as any).rpeParity === true)
    rationale.push('PRO-5: RIR по карте StrengthLog (W1–4 RPE7–8 → RIR2–3; W5–8 RPE8–9 → RIR1–2).');
  if (larrattWeeks > 0)
    rationale.push(
      `PRO-5: синглы Ларратта 5×1 @92% в ${larrattWeeks} нед. (полная лесенка 17–18 — практика, микрошаг ${Number((input as any).larrattStepKg) || 0.57} кг).`,
    );
  if (degraded.length > 0) rationale.push(`Честная деградация: ${degraded.join('; ')}.`);
  try {
    const cid = String((input as any).cycleId || '');
    const c = cid ? getArmCycle(cid) : undefined;
    if (c) {
      const splitPerWeek = (pattern.sessionsPerRotation * 7) / Math.max(1, pattern.rotationDays);
      if (Math.abs(splitPerWeek - c.daysPerWeek) >= 2) {
        const sug = suggestSplitForCycle(
          {
            id: c.id,
            name: c.name,
            daysPerWeek: c.daysPerWeek,
            tablePerWeek: c.tablePerWeek,
            discipline: c.discipline,
          },
          ARM_SPLIT_PATTERNS as any,
        );
        if (sug)
          rationale.push(
            `PRO-5: под цикл ${c.name} подходит сплит «${sug.name}» — переключите в 1 клик (сейчас ~${splitPerWeek.toFixed(1)}×/нед vs ${c.daysPerWeek}×/нед).`,
          );
      }
    }
  } catch {
    markDegraded('подбор сплита под цикл недоступен');
  }
  // TOP wave-13: отдельный peak-протокол хвата (только явная фаза, не авто)
  try {
    let gp = String(input.gripPhase || '').toLowerCase();
    // ARM-R02 fix: gripAuto теперь доходит до injectGripProtocol (фаза последней недели).
    if (!gp && (input as any).gripAuto === true) {
      try {
        gp = String(buildGripRpe({ week: weeks }).phase || '').toLowerCase();
      } catch {
        gp = '';
      }
    }
    if (gp === 'peak' || gp === 'intensification') {
      const gf = String((input as any).gripFocus || '').toLowerCase();
      const gmus = gf === 'pinch' || gf === 'hub' ? 'grip_pinch' : gf === 'crush' ? 'grip_crush' : 'grip_support';
      const holder = { pattern, weeks: planWeeks, rationale: [] as string[] };
      const inj = injectGripProtocol(holder as any, gp === 'peak' ? 'over' : 'neg', {
        muscle: gmus,
        workMax: mergedWorkMax,
        mrv: mrvByMuscle[gmus],
        level,
        equipment,
      });
      for (let i = 0; i < planWeeks.length; i++) planWeeks[i] = inj.plan.weeks[i];
      for (const line of inj.plan.rationale || []) rationale.push(line);
    }
  } catch {
    markDegraded('peak-протокол хвата недоступен — базовая методика');
  }
  const proWarnings = [...pro.warnings, ...feedbackWarnings];
  for (const line of pro5safety.warnings) proWarnings.push(line);
  for (const line of pro5safety.blocked) proWarnings.push(`⛔ ${line}`);
  // PRO-5: пост-проход честных гейтов (только warnings/строки, объёмы не трогаем).
  try {
    for (const line of foreignPoolWarnings(planWeeks as any)) proWarnings.push(line);
  } catch {
    markDegraded('пул-чек недоступен');
  }
  // PRO-5 S2: hook-кап — только hook-техника или явный hookCapSets
  // (у balanced/toproll супинация — норма, не hook-перегруз).
  try {
    if (technique === 'hook' || (input as any).hookCapSets != null) {
      const cap = Number((input as any).hookCapSets) || 12;
      for (const line of checkHookCap(planWeeks as any, cap)) proWarnings.push(line);
    }
  } catch {
    markDegraded('hook-кап недоступен');
  }
  try {
    for (const wk of planWeeks) for (const line of checkCocGates(wk as any, wk.week)) proWarnings.push(line);
  } catch {
    markDegraded('CoC-гейты недоступны');
  }
  // P3 #19: недельный контекст спарринга передан в applyArmPro (planWeekContext) —
  // предупреждение о 100% в делод/пик/тейпер неделях приходит из pro.warnings.
  // Contest-sim заметки/комментарии недель пришли из arm-sim-apply: нормализуем
  // отображаемые строки здесь (после внутренних проверок, которым нужен сырой маркер).
  if ((input as any).contestSim === true) {
    for (const wk of planWeeks) {
      if (wk.note) wk.note = localizeContestSimText(wk.note);
      for (const sess of wk.sessions || []) {
        for (const ex of sess.exercises || []) {
          if (ex.comment) ex.comment = localizeContestSimText(ex.comment);
        }
      }
    }
  }
  if (pro5safety.warmupRequired && planWeeks.length > 0) {
    const w1 = planWeeks[0];
    w1.note = `${w1.note || ''} 🧤 Блок разминки 10–15 мин обязателен (холод/без разминки).`.trim();
  }

  for (const wk of planWeeks) {
    for (const sess of wk.sessions) {
      sess.exercises = sess.exercises.filter((ex) => !mobilityBlockReason(ex, mobilityRestrictions));
    }
  }

  // Weekly volume (единый источник: прямой + косвенный объём — arm-volume)
  const weeklyVolume: Record<number, Record<string, any>> = {};
  for (const wk of planWeeks) weeklyVolume[wk.week] = armWeeklyVolumeFor([wk as any]);

  // ARM-R02: rationale новых входов и производных (честные эвристики/правила).
  if (v2Factors.length) rationale.push(`⚙️ Генерация v2: ${v2Factors.join('; ')}.`);
  if (scheduleDecision.auto) {
    rationale.push(`Расписание: ${scheduleDecision.reason} → сплит «${pattern.name}» (авто-подбор).`);
    for (const w of scheduleDecision.warnings) selectionWarnings.push(w);
  }
  if (resolved.derivedWeightClass) {
    rationale.push(`Класс (авто из веса/пола): ${resolved.derivedWeightClass} (WAF-сетка; нормативная справка).`);
  }
  if (eff.maxSessionMinutes) {
    rationale.push(`Лимит времени сессии: ${eff.maxSessionMinutes} мин (бюджет упражнений/сетов — эвристика).`);
  }
  if (eff.fewerCompound)
    rationale.push('Режим «меньше многосуставных»: приоритет изоляции/меньше усталости (эвристика).');
  if (eff.avoidAxialLoad)
    rationale.push('Ограничение осевой нагрузки: осевые упражнения исключаются (правило безопасности).');
  if (eff.autoDeload && autoDeloadReason)
    rationale.push(`Авто-делоад: триггер «${autoDeloadReason}» — первая неделя разгрузочная (практика).`);
  if (selectionWarnings.length) proWarnings.push(...selectionWarnings);
  if (pedContextLines.length) rationale.push(...pedContextLines);

  const plan: ArmPlan = {
    pattern,
    weeks: planWeeks,
    rotationMuscleVolume: Object.fromEntries(ARM_MUSCLES.map((m) => [m, volumeTargets[m]?.targetSets || 0])),
    rationale,
    level,
    discipline: discipline as any,
    technique: technique as any,
    goal: goal as any,
    volumeLandmarks: ARM_MUSCLES.map((m) => {
      const lm = getArmLandmarks(level, m);
      const nonDeload = planWeeks.filter((w: any) => w.phase !== 'deload' && !w.deload);
      const vals = nonDeload.map((w: any) => Number(weeklyVolume[w.week]?.[m]?.directSets || 0));
      const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
      return {
        group: m,
        label: m,
        muscle: m,
        sets: lm.mav,
        mev: lm.mev,
        mav: lm.mav,
        mrv: lm.mrv,
        // ARM-R02: реальный статус объёма вместо захардкоженного 'optimal'.
        status: (avg > 0 ? armVolumeStatus(avg, lm.mev, lm.mav, lm.mrv) : 'below_mev') as any,
      };
    }),
    muscleFrequency: muscleFreq,
    volumeTargets,
    weeklyVolume,
    mrvByMuscle,
    recoveryMult,
    specializationSchedule: specSchedule,
    inputSnapshot: input,
    safetyWarnings: proWarnings,
    blocks: planBlocks,
    progressionStyle,
    peakWindows: peaksRuntime.windows,
    generationMeta: {
      version: 2,
      mode: resolved.mode,
      path: resolved.path,
      factors: v2Factors,
      appliedRules: Array.from(new Set(v2Rules)),
      ...(scheduleDecision.auto ? { autoSplitReason: scheduleDecision.reason } : {}),
      ...(autoDeloadReason ? { autoDeloadReason } : {}),
      ...(resolved.derivedWeightClass ? { derivedWeightClass: resolved.derivedWeightClass } : {}),
    },
    ...(readinessAdjustment ? { readinessAdjustment } : {}),
    ...(returnToLoadApplied ? { returnToLoadApplied } : {}),
  };
  // ARM-R02: пост-применение ограничений выбора, шага нагрузки и лимита времени.
  try {
    applyArmSelectionConstraintsToPlan(plan, eff);
  } catch {
    plan.safetyWarnings = plan.safetyWarnings || [];
    plan.safetyWarnings.push('Ограничения выбора не применены — проверьте avoidAxialLoad/fewerCompound.');
  }
  try {
    applyArmLoadIncrementToPlan(plan, eff.loadIncrementKg);
  } catch {
    /* шаг округления не задан/недоступен */
  }
  if (eff.maxSessionMinutes) {
    try {
      trimArmPlanToSessionBudget(plan, eff.maxSessionMinutes);
    } catch {
      plan.safetyWarnings = plan.safetyWarnings || [];
      plan.safetyWarnings.push('Лимит времени сессии не применён — проверьте maxSessionMinutes.');
    }
  }
  // Убираем пустые сессии после фильтраций и пересчитываем длительность/объём.
  const recomputedWeekly: Record<number, Record<string, any>> = {};
  for (const wk of plan.weeks) {
    wk.sessions = (wk.sessions || []).filter((s) => Array.isArray(s.exercises) && s.exercises.length > 0);
    for (const s of wk.sessions) {
      try {
        s.durationMin = estimateArmSessionDuration(s).durationMin;
      } catch {
        /* опционально */
      }
    }
    const tableSess = wk.sessions.filter((s) => s.tableTime).length;
    (wk as any).tableRatio = wk.sessions.length ? Math.round((tableSess / wk.sessions.length) * 100) / 100 : 0;
    recomputedWeekly[wk.week] = armWeeklyVolumeFor([wk as any]);
  }
  plan.weeklyVolume = recomputedWeekly;
  // Preserve resolved equipment in inputSnapshot so finalizeArmPlan never drops gymProfileId!
  if (
    equipment.length > 0 &&
    (!Array.isArray((plan.inputSnapshot as any)?.equipment) || (plan.inputSnapshot as any).equipment.length === 0)
  ) {
    plan.inputSnapshot = { ...(plan.inputSnapshot as any), equipment };
  }
  // ARM-R05: структурированные объяснения подключаются в режимах/планировщике v2
  // (для legacy-вызовов без mode/path/explanationLevel не утяжеляем build).
  if (eff.mode || eff.path || eff.explanationLevel) {
    try {
      return attachArmExplanations(plan, eff);
    } catch {
      /* объяснения опциональны; план остаётся валидным */
    }
  }
  return plan;
}
