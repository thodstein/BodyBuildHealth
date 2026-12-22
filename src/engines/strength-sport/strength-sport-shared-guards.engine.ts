/**
 * strength-sport-shared-guards.engine.ts — общие чистые гарды builder ↔ cycle-to-plan
 * (TP-C-04 / P1-6): VBT-пороги и потеря скорости, матчинг тренда дневника, порядок
 * методик, weak-point множитель, недельный бюджет, обёртки дат-тейпера.
 *
 * Модуль без DOM/storage/времени/random — только детерминированные вычисления.
 * Формулы перенесены 1:1 из builder/cycle-to-plan (parity-тесты в
 * `__tests__/ss-w23-shared-guards.test.ts`); новые числа не вводятся.
 */
import type { StrengthSportExercise, StrengthSportInput } from './strength-sport.types';
import { adaptForPEDsSS } from './strength-sport-ped-adaptation';
import { computeNutritionMultiplier, computeRecoveryMultiplier } from '../recovery-budget.engine';
import { vbtHistoryForLift } from './strength-sport-vbt.engine';
import { hrvReport } from './strength-sport-hrv.engine';
import { WL_WEAKPOINT_CORRECTION } from './strength-sport-weakpoint';
import { SM_WEAKPOINT_CORRECTION } from './strength-sport-sm-biomechanics.engine';
import { addDaysIso, daysUntil } from './strength-sport-ta-dates.engine';
import { resolveSessionDateTaper } from './strength-sport-taper.engine';

/**
 * Названия ПЭД-веществ для снимка входа: только строки/имена, без доз.
 * Если на границу движка случайно пришли объекты профиля — берём name/id.
 */
export function sanitizeStrengthPedNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const label =
      typeof item === 'string' ? item.trim() : String((item as any)?.name || (item as any)?.id || '').trim();
    if (label && !out.includes(label)) out.push(label);
    if (out.length >= 20) break;
  }
  return out;
}

/** Базовые сеты/нед по уровню (как builder/cycle-to-plan; enhanced = advanced). */
export const SS_LEVEL_BASE_SETS: Record<string, number> = {
  beginner: 60,
  intermediate: 85,
  advanced: 110,
  enhanced: 110,
};

/** База бюджета по уровню; неизвестный/пустой уровень → intermediate (85). */
export function ssLevelBaseSets(level?: string): number {
  return SS_LEVEL_BASE_SETS[level || 'intermediate'] ?? 85;
}

/** Явный врачебный множитель MRV: только конечное положительное число, иначе 1. */
export function ssLabMrvMultiplier(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 1;
}

export interface SsRecoveryHrvInput {
  bodyFat?: number;
  leanMass?: number;
  sleepHours?: number;
  stressLevel?: number;
  hrvHistory?: unknown;
}

/**
 * Recovery-множитель с HRV-историей (parity builder ↔ cycle): EWMA readiness
 * только из снимка входа `hrvHistory` (≥7 конечных положительных чисел);
 * без/короткая история — ровно computeRecoveryMultiplier(bodyFat/leanMass/sleep/stress), note = null.
 *
 * Одиночный `hrvMs` намеренно НЕ передаётся в computeRecoveryMultiplier: без явной базы он
 * читал бы хранилище he_hrv_log через hrvSignalFromStore → недетерминизм worker/main.
 * HRV-сигнал в build path — только из `hrvHistory` (детерминированно).
 */
export function ssRecoveryMultWithHrv(input: SsRecoveryHrvInput): { recoveryMult: number; note: string | null } {
  let recoveryMult = computeRecoveryMultiplier({
    bodyFat: input.bodyFat,
    leanMass: input.leanMass,
    sleepHours: input.sleepHours,
    stressLevel: input.stressLevel,
  });
  let note: string | null = null;
  try {
    const rawHrv: unknown = input.hrvHistory;
    const vals = Array.isArray(rawHrv)
      ? rawHrv.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
      : [];
    if (vals.length >= 7) {
      const rep = hrvReport(vals);
      if (rep) {
        recoveryMult = Math.round(recoveryMult * rep.readinessMult * 100) / 100;
        note = `HRV-история (${vals.length} значений) → readiness ×${rep.readinessMult.toFixed(2)} (recovery ×${recoveryMult.toFixed(2)})`;
      }
    }
  } catch {}
  return { recoveryMult, note };
}

export interface SsWeeklyBudgetInput {
  level?: string;
  peds?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: string;
  isWeightCut?: boolean;
  labMrvMultiplier?: number;
  calorieSurplus?: number;
  proteinPerKg?: number;
  /** Уже посчитанные множители (builder передаёт recovery с HRV-историей). */
  nutritionMult?: number;
  recoveryMult?: number;
  recovery?: {
    bodyFat?: number;
    leanMass?: number;
    hrvMs?: number;
    sleepHours?: number;
    stressLevel?: number;
  };
}

/**
 * Недельный бюджет сетов: level × ПЭД (mrvMult = 1.00) × lab × nutrition × recovery.
 * P0-1 (PED-LAYER §4.3): ПЭД-контекст не меняет объём.
 */
export function computeSsWeeklyBudget(input: SsWeeklyBudgetInput): number {
  const baseSets = ssLevelBaseSets(input.level);
  let mrvMult = 1;
  try {
    mrvMult =
      adaptForPEDsSS(input.peds, input.pedDoses as any, input.courseIntensity, !!input.isWeightCut)?.mrvMult ?? 1;
  } catch {
    /* PED недоступны */
  }
  const base = Math.round(baseSets * mrvMult);
  const lab = ssLabMrvMultiplier(input.labMrvMultiplier);
  let nut = input.nutritionMult;
  if (typeof nut !== 'number' || !Number.isFinite(nut)) {
    try {
      nut = computeNutritionMultiplier({
        calorieSurplus: input.calorieSurplus,
        proteinPerKg: input.proteinPerKg,
      } as any);
    } catch {
      nut = 1;
    }
  }
  let rec = input.recoveryMult;
  if (typeof rec !== 'number' || !Number.isFinite(rec)) {
    rec = 1;
    if (input.recovery) {
      try {
        rec = computeRecoveryMultiplier(input.recovery);
      } catch {
        rec = 1;
      }
    }
  }
  return Math.round(base * lab * nut * rec);
}

export interface SsVbtThresholds {
  low: number;
  high: number;
  isTA: boolean;
}

/** Пороги потерь скорости по типу лифта — паритет builder ↔ cycle-to-plan (PLOS 2026). */
export function vbtThresholdsFor(id: string): SsVbtThresholds {
  const isCarryVBT = [
    'yoke_walk',
    'farmers_walk_heavy',
    'frame_carry',
    'husafell_carry',
    'conan_wheel',
    'shield_carry',
    'truck_pull',
    'arm_over_arm',
    'sandbag_carry',
    'sled_push',
    'sled_drag',
    'duck_walk',
  ].some((k) => id.includes(k.replace('_walk', '')) || id === k);
  const isTAPull = id.includes('pull') || id.includes('squat');
  const isTA = id.includes('snatch') || id.includes('clean') || id.includes('jerk');
  if (isTAPull) return { low: 15, high: 25, isTA };
  if (isTA) return { low: 10, high: 20, isTA };
  if (isCarryVBT) return { low: 15, high: 25, isTA };
  return { low: 20, high: 30, isTA };
}

/** Потеря скорости по истории (3 точки) для конкретного id; 0 при отсутствии данных. */
export function vbtHistLossPctFor(id: string, vHist: Record<string, number[]> | undefined): number {
  if (!vHist) return 0;
  const hist = vbtHistoryForLift(vHist, id);
  if (!Array.isArray(hist) || hist.length < 2) return 0;
  const best = Math.max(...hist);
  const last = hist[hist.length - 1];
  if (!(best > 0)) return 0;
  return ((best - last) / best) * 100;
}

export interface SsTrendEntry {
  lift: string;
  changePct: number;
}

/** Матчинг тренда дневника: exact id + алиасы snatch/clean/squat/deadlift. */
export function trendForLift(id: string, trends: SsTrendEntry[] | null | undefined): SsTrendEntry | null {
  if (!Array.isArray(trends) || !trends.length) return null;
  return (
    trends.find(
      (tr) =>
        tr.lift === id ||
        (id.includes('snatch') && tr.lift === 'snatch') ||
        (id.includes('clean') && tr.lift === 'clean') ||
        (id.includes('squat') && tr.lift === 'squat') ||
        (id.includes('deadlift') && tr.lift === 'deadlift'),
    ) || null
  );
}

/** Порядок методики по role (faithful-порядок не трогаем). */
export function orderByMethodSS(exs: StrengthSportExercise[], method?: string): StrengthSportExercise[] {
  if (method === 'pre_exhaust')
    return [...exs].sort((a, b) => (a.role === 'accessory' ? -1 : 1) - (b.role === 'accessory' ? -1 : 1));
  if (method === 'post_exhaust')
    return [...exs].sort((a, b) => (a.role === 'primary' ? -1 : 1) - (b.role === 'primary' ? -1 : 1));
  return exs; // compound_first default
}

/** Сырой список weak points из всех алиасов входа (builder и cycle). */
export function collectRawWeakPoints(input: StrengthSportInput): string[] {
  return [
    ...((Array.isArray((input as any).weakPoints) ? (input as any).weakPoints : []) as string[]),
    ...((Array.isArray((input as any).smWeakPoints) ? (input as any).smWeakPoints : []) as string[]),
    ...((Array.isArray((input as any).weakPointsSM) ? (input as any).weakPointsSM : []) as string[]),
  ];
}

/** Weak-point множитель объёма: 1.15 для целевых лифтов/ивентов, иначе 1. */
export function weakMultForExercise(id: string, rawWeak: string[]): number {
  if (!rawWeak.length) return 1;
  const wp = rawWeak.map((s: any) => String(s).toLowerCase());
  const isSn = id.includes('snatch');
  const isCj = id.includes('clean') || id.includes('jerk');
  const isSq = id.includes('squat');
  const isOh =
    id.includes('press') ||
    id.includes('ohp') ||
    id.includes('log') ||
    id === 'bench_bar' ||
    id.includes('axle') ||
    id.includes('viking') ||
    id.includes('circus');
  const isDl =
    id.includes('deadlift') ||
    id.includes('pull') ||
    id === 'rdl' ||
    id.includes('car_deadlift') ||
    id.includes('axle_deadlift');
  const isCarry =
    id.includes('farmers') ||
    id.includes('yoke') ||
    id.includes('carry') ||
    id.includes('sled') ||
    id.includes('frame') ||
    id.includes('husafell') ||
    id.includes('conan') ||
    id.includes('duck') ||
    id.includes('truck') ||
    id.includes('arm_over');
  const isStone = id.includes('stone') || id.includes('sandbag') || id.includes('tire') || id.includes('keg');
  const isGrip = id.includes('farmers') || id.includes('pinch') || id.includes('axle') || id.includes('grip');
  const isLogDip =
    wp.some((w) => w === 'log_dip' || w.includes('log_dip')) &&
    (id.includes('jerk_dip') || id.includes('front_squat') || id === 'pause_squat');
  const isWeakCorrectionWL = wp.some((w: string) => {
    const corr = (WL_WEAKPOINT_CORRECTION as any)[w];
    return Array.isArray(corr) && corr.includes(id);
  });
  const isWeakCorrectionSM = wp.some((w: string) => {
    const corr = (SM_WEAKPOINT_CORRECTION as any)[w];
    return Array.isArray(corr) && (corr.includes(id) || corr.some((c: string) => id.includes(c) || c.includes(id)));
  });
  if (isWeakCorrectionWL || isWeakCorrectionSM || isLogDip) return 1.15;
  if (wp.some((w) => ['log_dip', 'log_drive', 'log_lockout', 'log_clean'].includes(w)) && isOh) return 1.15;
  if (wp.some((w) => ['yoke_pickup', 'yoke_walk', 'yoke_turn'].includes(w)) && isCarry) return 1.15;
  if (wp.some((w) => ['farmers_pickup', 'farmers_carry', 'farmers_grip'].includes(w)) && (isCarry || isGrip))
    return 1.15;
  if (wp.some((w) => ['stone_off_floor', 'stone_lap', 'stone_load'].includes(w)) && isStone) return 1.15;
  if (wp.some((w) => ['grip_support', 'farmers_grip'].includes(w)) && isGrip) return 1.15;
  if (wp.some((w) => w === 'core_brace') && (isCarry || isStone || id.includes('plank') || id.includes('carry')))
    return 1.15;
  if (wp.some((w: string) => w.includes('snatch') && isSn)) return 1.15;
  if (wp.some((w: string) => (w.includes('clean') || w.includes('jerk')) && isCj)) return 1.15;
  if (wp.some((w: string) => w.includes('squat') && isSq)) return 1.15;
  if (
    wp.some(
      (w: string) =>
        (w.includes('overhead') ||
          w.includes('press') ||
          w.includes('жим') ||
          w.includes('log_dip') ||
          w.includes('log_drive')) &&
        isOh,
    )
  )
    return 1.15;
  if (wp.some((w: string) => (w.includes('deadlift') || w.includes('тяг') || w.includes('pull')) && isDl)) return 1.15;
  if (wp.some((w: string) => (w.includes('yoke') || w.includes('farmers') || w.includes('carry')) && isCarry))
    return 1.15;
  if (wp.some((w: string) => (w.includes('stone') || w.includes('кам') || w.includes('lap')) && isStone)) return 1.15;
  return 1;
}

export interface SsWeekDateTaper {
  setsMult: number;
  weightMult: number;
  rir: number;
  kind: 'technique' | 'cessation' | 'winwood';
  daysOut: number;
}

/**
 * Дата-тейпер недели (cycle-to-plan): приоритет — дата конкретной сессии,
 * иначе начало недели; единый resolveSessionDateTaper (пол +1 д, WL technique,
 * cessation, Winwood/WL_TAPER + toro4).
 */
export function resolveWeekDateTaper(args: {
  id: string;
  w: number;
  phase: string;
  ssMode: string;
  compDate: string | undefined;
  startDate: string | undefined;
  sessionDate?: string | null;
  blockModel?: string;
  sex?: string;
}): SsWeekDateTaper | null {
  const { id, w, phase, ssMode, compDate, startDate, sessionDate, blockModel, sex } = args;
  if (!compDate || !startDate) return null;
  try {
    const daysOut = sessionDate
      ? daysUntil(compDate, sessionDate)
      : (() => {
          const wkStartIso = addDaysIso(startDate, (w - 1) * 7);
          return wkStartIso ? daysUntil(compDate, wkStartIso) : null;
        })();
    if (daysOut == null) return null;
    const dt = resolveSessionDateTaper({
      daysOut,
      id,
      mode: ssMode,
      sex,
      blockModel,
      phaseDeload: phase === 'deload',
    });
    if (dt.kind === 'none') return null;
    return {
      setsMult: dt.volumeMult ?? 1,
      weightMult: dt.weightMult,
      rir: dt.rir ?? -1,
      kind: dt.kind,
      daysOut,
    };
  } catch {
    return null;
  }
}
