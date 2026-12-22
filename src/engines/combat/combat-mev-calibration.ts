/**
 * combat-mev-calibration.ts — C-P1-6: персональная калибровка ориентиров
 * объёма (MEV/MAV/MRV) по ПРОШЛЫМ планам атлета.
 *
 * Честная граница: это ПЛАНИРОВОЧНАЯ калибровка по тому, сколько объёма
 * реально было в прошлых планах, а НЕ медицинская/физиологическая норма и не
 * измерение переносимости. Базовые ориентиры — `COMBAT_LANDMARKS` (уровень),
 * коэффициент ограничен коридором 0.8–1.2, чтобы прошлый план не уводил
 * ориентиры далеко от базы движка.
 *
 * Область действия: калибровка меняет ТОЛЬКО суммарный недельный бюджет
 * (`volumeGoalBase` → сумма ориентиров по группам). Групповые проверки MEV/MRV
 * в финализаторе (шея/хват/кор/плио и др.) по-прежнему используют базовые
 * ориентиры уровня из `COMBAT_LANDMARKS`.
 *
 * Хранение — локальное (`he_combat_mev_calibration_v1`), безопасно к битому
 * JSON/отсутствию localStorage. Детерминированно: без Date.now/Math.random.
 */
import { COMBAT_LANDMARKS, normLevel } from './combat-volume';
import { COMBAT_MEV_CALIBRATION_MAX_SETS, calibrationSetValue } from './combat-volume-strategy';
import type { CombatMevCalibration, CombatPlan } from './combat.types';

export const COMBAT_MEV_CALIBRATION_KEY = 'he_combat_mev_calibration_v1';

/** Ре-экспорт единого технического предела [0, 40] из combat-volume-strategy. */
export { COMBAT_MEV_CALIBRATION_MAX_SETS };

const KNOWN_GROUPS = new Set(Object.keys(COMBAT_LANDMARKS.intermediate));

/** exercise.group → группа ориентиров объёма (канон combat-volume). */
const GROUP_TO_LANDMARK: Record<string, string> = {
  neck: 'neck',
  grip: 'grip',
  core: 'rotational',
  legs: 'legs',
  unilateral: 'unilateral',
  chest: 'push',
  shoulders: 'push',
  back: 'pull',
};

function landmarkGroupFor(ex: any): string | null {
  if (!ex || typeof ex !== 'object') return null;
  const pattern = String(ex.pattern || '').toLowerCase();
  if (pattern === 'plyo') return 'plyo';
  // Выпады (в т.ч. группа legs + pattern lunge) — ориентир unilateral, не legs.
  if (pattern === 'lunge') return 'unilateral';
  const group = String(ex.group || '').toLowerCase();
  return GROUP_TO_LANDMARK[group] || null;
}

function setsOfExercise(ex: any): number {
  if (Array.isArray(ex?.workSets) && ex.workSets.length > 0) return ex.workSets.length;
  const n = Number(ex?.sets);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function isWorkingWeek(wk: any): boolean {
  if (!wk || typeof wk !== 'object') return false;
  if (wk.deload === true || wk.taper === true) return false;
  if (wk.phase === 'deload' || wk.phase === 'taper') return false;
  // Неделя «в сезоне» намеренно снижена (≤40% бюджета) — не мерило прошлого объёма.
  if (wk.inSeason === true || wk.phase === 'in_season') return false;
  return true;
}

/**
 * Наблюдаемый максимум недельных сетов по группам ориентиров из прошлых
 * планов (рабочие недели; делод/тапер пропускаются). Возвращает калибровку
 * для всех групп с observed > 0 (включая factor = 1 — для прозрачности):
 * factor = clamp(observed / base.mav, 0.8, 1.2), ориентиры масштабируются и
 * округляются с инвариантом mev <= mav <= mrv.
 * Калибровка влияет только на суммарный недельный бюджет (`volumeGoalBase`);
 * групповые проверки MEV/MRV в финализаторе идут по базовым ориентирам уровня.
 */
export function calibrateCombatMevFromPlans(plans: CombatPlan[], level: string): CombatMevCalibration {
  const baseTable = COMBAT_LANDMARKS[normLevel(level)] || COMBAT_LANDMARKS.intermediate;
  const observed: Record<string, number> = {};
  for (const plan of Array.isArray(plans) ? plans : []) {
    for (const wk of plan?.weeksData || []) {
      if (!isWorkingWeek(wk)) continue;
      const weekTotals: Record<string, number> = {};
      for (const sess of wk.sessions || []) {
        for (const ex of sess?.exercises || []) {
          const group = landmarkGroupFor(ex);
          if (!group || !baseTable[group]) continue;
          const sets = setsOfExercise(ex);
          if (!(sets > 0)) continue;
          weekTotals[group] = (weekTotals[group] || 0) + sets;
        }
      }
      for (const [group, total] of Object.entries(weekTotals)) {
        if (!(observed[group] >= total)) observed[group] = total;
      }
    }
  }

  const out: CombatMevCalibration = {};
  for (const group of Object.keys(baseTable)) {
    const obs = observed[group];
    if (!(obs > 0)) continue;
    const base = baseTable[group];
    const factor = Math.max(0.8, Math.min(1.2, obs / base.mav));
    const mev = Math.max(1, Math.round(base.mev * factor));
    const mav = Math.max(mev, Math.round(base.mav * factor));
    const mrv = Math.max(mav, Math.round(base.mrv * factor));
    out[group] = { mev, mav, mrv };
  }
  return out;
}

/** Конечное неотрицательное целое в [0, 40] (технический гард, не норма); иначе null. */
function calibrationSets(v: unknown): number | null {
  return calibrationSetValue(v);
}

/**
 * Санитизация калибровки: только известные группы ориентиров, только
 * конечные неотрицательные числа (отрицательные/NaN/Infinity отбрасываются),
 * технический кламп каждого значения в [0, 40] сетов/нед (гард против мусора,
 * НЕ медицинская норма), инвариант mev <= mav <= mrv (подтягиваем mav/mrv
 * вверх, а не ломаем mev). Битые группы отбрасываются.
 * Влияние — только суммарный недельный бюджет; групповые проверки MEV/MRV в
 * финализаторе остаются по базовым ориентирам уровня.
 */
export function sanitizeCombatMevCalibration(raw: unknown): CombatMevCalibration {
  const out: CombatMevCalibration = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [group, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!KNOWN_GROUPS.has(group)) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const v = value as Record<string, unknown>;
    const mev = calibrationSets(v.mev);
    const mav = calibrationSets(v.mav);
    const mrv = calibrationSets(v.mrv);
    if (mev == null || mav == null || mrv == null) continue;
    const orderedMav = Math.max(mev, mav);
    const orderedMrv = Math.max(orderedMav, mrv);
    out[group] = { mev, mav: orderedMav, mrv: orderedMrv };
  }
  return out;
}

export function loadCombatMevCalibration(): CombatMevCalibration | null {
  try {
    const raw = localStorage.getItem(COMBAT_MEV_CALIBRATION_KEY);
    if (!raw) return null;
    const clean = sanitizeCombatMevCalibration(JSON.parse(raw));
    return Object.keys(clean).length ? clean : null;
  } catch {
    return null;
  }
}

export function saveCombatMevCalibration(cal: CombatMevCalibration): boolean {
  const clean = sanitizeCombatMevCalibration(cal);
  try {
    localStorage.setItem(COMBAT_MEV_CALIBRATION_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearCombatMevCalibration(): void {
  try {
    localStorage.removeItem(COMBAT_MEV_CALIBRATION_KEY);
  } catch {
    /* no-op */
  }
}
