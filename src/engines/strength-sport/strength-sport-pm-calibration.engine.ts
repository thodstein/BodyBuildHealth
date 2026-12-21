/**
 * strength-sport-pm-calibration.engine.ts — калибровка ПМ (workMax) по журналу сессий ТА/стронга (волна 15).
 *
 * Чистый advisory-движок (без DOM/storage/Date/random): вход не мутируется, изменения
 * автоматически НЕ применяются — только предложения, применять явно.
 * Коэффициент = лучший факт e1RM (Эпли, made === true, фактический вес/повторы > 0) /
 * текущий ПМ, кламп ×0.85..×1.15 (та же эвристика приложения, что в replan,
 * strength-sport-replan.engine.ts:63-64), округление до 0.5 кг (эвристика приложения,
 * не медицинская норма). Если изменение меньше 0.5 кг — не предлагаем (без ложных изменений).
 * Веса недель не пересчитываются: это ответственность replan остатка / ручной правки.
 */

import type { StrengthSportPlan, StrengthSportWorkMax } from './strength-sport.types';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';
import { estimateE1RM } from './strength-sport-session-runner.engine';
import { canonicalPlanLogs, isSkippedLog } from './strength-sport-plan-history.engine';
import { isEventUnitLog } from './strength-sport-event-units.engine';

export interface CalibrationBasisSS {
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number;
  week: number;
  e1rmKg: number;
}

export interface CalibrationSuggestionSS {
  key: string;
  currentMaxKg: number;
  suggestedMaxKg: number;
  factor: number;
  clamped: boolean;
  basis: CalibrationBasisSS[];
}

export interface CalibrationOptionsSS {
  clampMin?: number;
  clampMax?: number;
}

export interface CalibrationReportSS {
  suggestions: CalibrationSuggestionSS[];
  warnings: string[];
  note: string;
}

/** Эвристика приложения (не норма; паритет с replan): предел коэффициента калибровки ПМ. */
const CALIBRATION_FACTOR_MIN = 0.85;
const CALIBRATION_FACTOR_MAX = 1.15;
/** Шаг округления предлагаемого ПМ, кг — эвристика приложения (не норма). */
const CALIBRATION_STEP_KG = 0.5;
/** Минимальное изменение ПМ, кг: меньше — не предлагаем (избегаем ложных изменений). */
const CALIBRATION_MIN_DELTA_KG = 0.5;
const CALIBRATION_NOTE =
  'Калибровка ПМ по журналу: эвристика приложения, не норма; применить явно (автоматически не применяется). ' +
  'Коэффициент = лучший факт e1RM (Эпли) / текущий ПМ, кламп ×0.85..×1.15, шаг 0.5 кг; ' +
  'веса недель не пересчитываются (replan или ручная правка).';

/**
 * exerciseId → ключ workMax. Алиасы повторяют существующие ветки resolveBasePm
 * (strength-sport-pool.engine.ts), строгую карту EVENT_WM_KEY/workMaxKeyForEvent
 * (strength-sport-contest-simulator.engine.ts) и sm-маппинг (basePmForSM):
 *  - ТА: snatch/hang_snatch/…/snatch_pull → snatch; clean_and_jerk/hang_clean/…/push_jerk → cleanJerk;
 *    back_squat/squat/pause_squat/… → backSquat; front_squat/front_squat_clean_grip → frontSquat;
 *    deadlift/sumo_dl/rdl/deficit_pull/pause_pull/deadlift_max → deadlift; clean_pull → cleanJerk;
 *    overhead_squat_v2 → snatch (resolveBasePm: snatch, иначе 0.7×backSquat);
 *  - жимы: bench_bar → bench; log_press → logPress; axle_press/viking_press → axlePress;
 *    circus_db_press/circus_db_medley → circusDbPress; ohp/ohp_seated/push_press/db_press/pin_press/press → overheadPress;
 *  - стронг-ивенты: yoke_walk → yokeWalk; farmers_walk_heavy → farmersWalk; frame_carry → frameCarry;
 *    husafell_carry → husafellCarry; atlas_stone_* / natural_stone_shoulder / stone_lift → atlasStone;
 *    sandbag_load/over_bar/shoulder → sandbagLoad; keg_toss/keg_over_bar/keg_load/sandbag_toss → kegToss;
 *    axle_deadlift → axleDeadlift; car_deadlift_18/side → carDeadlift; tire_flip → tire; sled_* → sled.
 * Прямой ключ workMax матчится без алиаса (plan.workMax / inputSnapshot.workMax).
 * Упражнения без своего поля workMax (изоляция/аксессуары, переноски без ключа — conan_wheel,
 * shield_carry, duck_walk, zercher_carry, sandbag_carry, truck_pull, arm_over_arm) не маппятся:
 * честный warning, а не подмена чужого ПМ.
 */
const EXERCISE_TO_WORK_MAX_KEY: Record<string, keyof StrengthSportWorkMax> = {
  // Рывок (resolveBasePm: ветка snatch / id.includes('snatch'))
  snatch: 'snatch',
  hang_snatch: 'snatch',
  power_snatch: 'snatch',
  high_hang_snatch: 'snatch',
  muscle_snatch: 'snatch',
  deficit_snatch: 'snatch',
  block_snatch: 'snatch',
  pause_snatch: 'snatch',
  snatch_balance: 'snatch',
  snatch_pull: 'snatch',
  overhead_squat_v2: 'snatch',
  // Толчок (resolveBasePm: ветка cleanJerk / includes('clean') / includes('jerk'))
  clean_and_jerk: 'cleanJerk',
  hang_clean: 'cleanJerk',
  power_clean: 'cleanJerk',
  muscle_clean: 'cleanJerk',
  deficit_clean: 'cleanJerk',
  block_clean: 'cleanJerk',
  low_block_clean: 'cleanJerk',
  pause_clean: 'cleanJerk',
  clean_pull: 'cleanJerk',
  power_jerk: 'cleanJerk',
  push_jerk: 'cleanJerk',
  split_jerk: 'cleanJerk',
  pause_jerk: 'cleanJerk',
  behind_neck_jerk: 'cleanJerk',
  jerk_dip: 'cleanJerk',
  jerk_recovery: 'cleanJerk',
  // Приседы
  back_squat: 'backSquat',
  squat: 'backSquat',
  hack_squat: 'backSquat',
  pause_squat: 'backSquat',
  tempo_squat: 'backSquat',
  front_squat: 'frontSquat',
  front_squat_clean_grip: 'frontSquat',
  // Тяги (event-specific ключи — раньше общей deadlift, как в resolveBasePm/EVENT_WM_KEY)
  deadlift: 'deadlift',
  sumo_dl: 'deadlift',
  rdl: 'deadlift',
  deficit_pull: 'deadlift',
  pause_pull: 'deadlift',
  deadlift_max: 'deadlift',
  axle_deadlift: 'axleDeadlift',
  car_deadlift_18: 'carDeadlift',
  car_deadlift_side: 'carDeadlift',
  // Жимы
  bench_bar: 'bench',
  ohp: 'overheadPress',
  press: 'overheadPress',
  ohp_seated: 'overheadPress',
  push_press: 'overheadPress',
  db_press: 'overheadPress',
  pin_press: 'overheadPress',
  log_press: 'logPress',
  axle_press: 'axlePress',
  viking_press: 'axlePress',
  circus_db_press: 'circusDbPress',
  circus_db_medley: 'circusDbPress',
  // Стронгмен: переноски
  yoke_walk: 'yokeWalk',
  farmers_walk_heavy: 'farmersWalk',
  frame_carry: 'frameCarry',
  husafell_carry: 'husafellCarry',
  // Стронгмен: камни / мешки / бочки
  atlas_stone_load: 'atlasStone',
  atlas_stone_over_bar: 'atlasStone',
  natural_stone_shoulder: 'atlasStone',
  stone_lift: 'atlasStone',
  sandbag_load: 'sandbagLoad',
  sandbag_over_bar: 'sandbagLoad',
  sandbag_shoulder: 'sandbagLoad',
  keg_toss: 'kegToss',
  keg_over_bar: 'kegToss',
  keg_load: 'kegToss',
  sandbag_toss: 'kegToss',
  // Снаряд (масса покрышки/саней — реальные поля StrengthSportWorkMax, EVENT_WM_KEY)
  tire_flip: 'tire',
  sled_push_sprint: 'sled',
  sled_drag: 'sled',
  sled_push: 'sled',
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isObj(x: unknown): x is Record<string, any> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clonePlan(plan: StrengthSportPlan): StrengthSportPlan {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(plan);
    } catch {
      // План — сериализуемые данные; ниже JSON-фолбэк.
    }
  }
  return JSON.parse(JSON.stringify(plan)) as StrengthSportPlan;
}

function workMaxKeyForExercise(exerciseId: string, plan: StrengthSportPlan): string | null {
  if (!exerciseId) return null;
  const alias = Object.prototype.hasOwnProperty.call(EXERCISE_TO_WORK_MAX_KEY, exerciseId)
    ? EXERCISE_TO_WORK_MAX_KEY[exerciseId]
    : undefined;
  if (alias) return alias;
  const wm = isObj(plan?.workMax) ? plan.workMax : null;
  if (wm && Object.prototype.hasOwnProperty.call(wm, exerciseId)) return exerciseId;
  const snapWm = plan?.inputSnapshot && isObj(plan.inputSnapshot.workMax) ? plan.inputSnapshot.workMax : null;
  if (snapWm && Object.prototype.hasOwnProperty.call(snapWm, exerciseId)) return exerciseId;
  return null;
}

/** Текущий ПМ ключа: plan.workMax[key], иначе inputSnapshot.workMax[key]; null — нет >0. */
function currentMaxFor(plan: StrengthSportPlan, key: string): number | null {
  const candidates: unknown[] = [];
  if (isObj(plan?.workMax)) candidates.push((plan.workMax as any)[key]);
  if (plan?.inputSnapshot && isObj(plan.inputSnapshot.workMax)) {
    candidates.push((plan.inputSnapshot.workMax as any)[key]);
  }
  for (const raw of candidates) {
    const n = finiteNum(raw);
    if (n !== null && n > 0) return n;
  }
  return null;
}

function resolveClampRange(opts?: CalibrationOptionsSS): { min: number; max: number } {
  const rawMin = finiteNum(opts?.clampMin);
  const rawMax = finiteNum(opts?.clampMax);
  const min = rawMin !== null && rawMin > 0 ? rawMin : CALIBRATION_FACTOR_MIN;
  const max = rawMax !== null && rawMax > 0 ? rawMax : CALIBRATION_FACTOR_MAX;
  if (min > max) return { min: CALIBRATION_FACTOR_MIN, max: CALIBRATION_FACTOR_MAX };
  return { min, max };
}

interface CalibrationCandidate {
  key: string;
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number;
  week: number;
  e1rmKg: number;
  rawE1rm: number;
}

function compareCandidates(a: CalibrationCandidate, b: CalibrationCandidate): number {
  return (
    b.rawE1rm - a.rawE1rm ||
    b.weightKg - a.weightKg ||
    b.reps - a.reps ||
    b.week - a.week ||
    compareIds(a.exerciseId, b.exerciseId) ||
    compareIds(a.exerciseName, b.exerciseName)
  );
}

/**
 * Предложения калибровки ПМ по журналу (advisory, без автоприменения).
 * Журнал приводится к каноническому виду canonicalPlanLogs (фильтр planId + дедуп слота,
 * включая occurrence; skipped не перебивает реальную запись слота), учитываются только
 * made === true с конечными actualWeightKg > 0 и actualReps > 0. Пропуски (skipped: true) —
 * не попытки: в кандидаты/предложения не входят. Порядок suggestions — по ключам workMax
 * по алфавиту; вход не мутируется.
 */
export function calibrateWorkMaxFromLogs(
  plan: StrengthSportPlan,
  logs: Array<Partial<SSessionSetLog>>,
  opts?: CalibrationOptionsSS,
): CalibrationReportSS {
  if (!plan || typeof plan !== 'object') {
    return {
      suggestions: [],
      warnings: ['план не задан — калибровка ПМ недоступна'],
      note: CALIBRATION_NOTE,
    };
  }

  // Единая каноническая политика (canonicalPlanLogs): дедуп слотов/дублей до расчётов.
  const entries = canonicalPlanLogs(plan, Array.isArray(logs) ? logs : []);
  const candidates: CalibrationCandidate[] = [];
  const unknownIds = new Set<string>();

  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    if (isSkippedLog(raw as { skipped?: unknown })) continue;
    // F-5: event-unit записи (дистанция/время) — попытки, но НЕ силовой e1RM.
    if (isEventUnitLog(raw as any)) continue;
    if (raw.made !== true) continue;
    const w = finiteNum(raw.actualWeightKg);
    const r = finiteNum(raw.actualReps);
    if (w === null || r === null || !(w > 0) || !(r > 0)) continue;
    const e1 = estimateE1RM(w, r);
    if (!Number.isFinite(e1) || !(e1 > 0)) continue;
    const exerciseId = String(raw.exerciseId ?? '');
    if (!exerciseId) continue;
    const key = workMaxKeyForExercise(exerciseId, plan);
    if (!key) {
      unknownIds.add(exerciseId);
      continue;
    }
    const weekRaw = finiteNum(raw.week);
    const week = weekRaw !== null ? Math.trunc(weekRaw) : 0;
    const exerciseName = String(raw.exerciseName ?? '').trim() || exerciseId;
    candidates.push({
      key,
      exerciseId,
      exerciseName,
      weightKg: w,
      reps: r,
      week,
      e1rmKg: round1(e1),
      rawE1rm: e1,
    });
  }

  const warnings: string[] = [];
  if (entries.length === 0) {
    warnings.push('журнал сессий пуст — калибровка ПМ недоступна');
  } else if (candidates.length === 0) {
    warnings.push('нет засчитанных подходов (made=true, вес/повторы > 0) — калибровка ПМ недоступна');
  }
  for (const id of Array.from(unknownIds).sort(compareIds)) {
    warnings.push(`упражнение «${id}» не сопоставлено с ключом workMax — пропущено`);
  }

  const byKey = new Map<string, CalibrationCandidate[]>();
  for (const c of candidates) {
    const arr = byKey.get(c.key);
    if (arr) arr.push(c);
    else byKey.set(c.key, [c]);
  }

  const { min: clampMin, max: clampMax } = resolveClampRange(opts);
  const suggestions: CalibrationSuggestionSS[] = [];
  for (const key of Array.from(byKey.keys()).sort(compareIds)) {
    const currentMaxKg = currentMaxFor(plan, key);
    if (currentMaxKg === null || !(currentMaxKg > 0)) {
      warnings.push(`ключ workMax «${key}»: текущий ПМ не задан (> 0) — пропущено`);
      continue;
    }
    const sorted = (byKey.get(key) ?? []).slice().sort(compareCandidates);
    if (!sorted.length) continue;
    const best = sorted[0];
    // Нормализуем шум плавающей точки (как в replan) до клампа/порогов/округлений.
    const rawFactor = Math.round((best.rawE1rm / currentMaxKg) * 1e6) / 1e6;
    const clamped = rawFactor < clampMin || rawFactor > clampMax;
    const factor = clamped ? Math.min(clampMax, Math.max(clampMin, rawFactor)) : rawFactor;
    // Шаг 0.5 кг — эвристика приложения (не норма).
    const suggestedMaxKg = Math.round(currentMaxKg * factor * 2) / 2;
    if (!(suggestedMaxKg > 0)) continue;
    if (Math.abs(suggestedMaxKg - currentMaxKg) < CALIBRATION_MIN_DELTA_KG) continue;
    const basis: CalibrationBasisSS[] = sorted.slice(0, 2).map((c) => ({
      exerciseId: c.exerciseId,
      exerciseName: c.exerciseName,
      weightKg: c.weightKg,
      reps: c.reps,
      week: c.week,
      e1rmKg: c.e1rmKg,
    }));
    suggestions.push({
      key,
      currentMaxKg,
      suggestedMaxKg,
      factor,
      clamped,
      basis,
    });
  }

  return { suggestions, warnings, note: CALIBRATION_NOTE };
}

/**
 * TP-B-05: удобная advisory-подсказка ПМ «из журнала» для UI (синоним
 * calibrateWorkMaxFromLogs; ничего не мутирует и не применяет изменения —
 * только предложения; применение — явным applyWorkMaxSuggestions).
 */
export function workMaxHintFromLogs(
  plan: StrengthSportPlan,
  logs: Array<Partial<SSessionSetLog>>,
  opts?: CalibrationOptionsSS,
): CalibrationReportSS {
  return calibrateWorkMaxFromLogs(plan, logs, opts);
}

/**
 * Явное применение предложений калибровки к клону плана:
 * plan.workMax[key], plan.inputSnapshot.workMax[key], дедуп-добавление key в
 * plan.inputSnapshot.userWorkMaxKeys. Невалидные предложения пропускаются.
 * Веса недель НЕ пересчитываются (replan/ручная правка). Вход не мутируется;
 * пустой список → клон без изменений.
 */
export function applyWorkMaxSuggestions(
  plan: StrengthSportPlan,
  suggestions: CalibrationSuggestionSS[],
): StrengthSportPlan {
  if (!plan || typeof plan !== 'object') return plan;
  const copy = clonePlan(plan);
  const list = Array.isArray(suggestions) ? suggestions : [];
  const appliedKeys: string[] = [];

  for (const raw of list) {
    if (!isObj(raw)) continue;
    const key = typeof raw.key === 'string' ? raw.key : '';
    if (!key || key !== key.trim() || FORBIDDEN_KEYS.has(key)) continue;
    const value = finiteNum(raw.suggestedMaxKg);
    if (value === null || !(value > 0)) continue;

    if (!isObj(copy.workMax)) copy.workMax = {} as StrengthSportWorkMax;
    (copy.workMax as any)[key] = value;

    let snap: any = copy.inputSnapshot;
    if (!isObj(snap)) {
      snap = {};
      copy.inputSnapshot = snap as NonNullable<StrengthSportPlan['inputSnapshot']>;
    }
    if (!isObj(snap.workMax)) snap.workMax = {};
    snap.workMax[key] = value;
    if (!appliedKeys.includes(key)) appliedKeys.push(key);
  }

  if (appliedKeys.length > 0) {
    let snap: any = copy.inputSnapshot;
    if (!isObj(snap)) {
      snap = {};
      copy.inputSnapshot = snap as NonNullable<StrengthSportPlan['inputSnapshot']>;
    }
    const existing = Array.isArray(snap.userWorkMaxKeys) ? snap.userWorkMaxKeys : [];
    const seen = new Set<string>();
    const nextKeys: string[] = [];
    for (const k of existing) {
      if (typeof k === 'string' && !seen.has(k)) {
        seen.add(k);
        nextKeys.push(k);
      }
    }
    for (const k of appliedKeys) {
      if (!seen.has(k)) {
        seen.add(k);
        nextKeys.push(k);
      }
    }
    snap.userWorkMaxKeys = nextKeys;
    // Волна 21 (B-8): ПМ изменены вручную — снимок buildWarnings устарел; пустой список не помечает.
    copy.buildWarningsStale = true;
  }

  return copy;
}
