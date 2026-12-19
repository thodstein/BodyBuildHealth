/**
 * manual-landmarks.ts — единые объёмные ориентиры для ручных расчётов.
 *
 * Ручной ББ-контур (quality/экспорт/специализация/UI) читает landmarks через
 * этот helper: если в localStorage есть завершённая MEV-калибровка
 * (`he_bb_mev_calibration`, общая с ББ-авто), используется персональный
 * MEV/MAV/MRV (`calibratedLandmarksFor`), иначе — популяционная таблица.
 * PL/ARM/COMBAT остаются на популяционных ориентирах (`usesManualMevCalibration`).
 */
import type { MuscleVolumeLandmarks } from '../volume-landmarks.engine';
import { getVolumeLandmarks } from '../volume-landmarks.engine';
import {
  calibratedLandmarksFor,
  loadMEVCalibration,
  MEV_CALIBRATION_STORAGE_KEY,
  type MEVCalibration,
} from '../bb/bb-mev-calibration.engine';

/** Безопасная загрузка MEV-калибровки (localStorage может быть недоступен). */
export function loadManualMevCalibration(): MEVCalibration | null {
  try {
    return loadMEVCalibration();
  } catch {
    return null;
  }
}

/** Строгое чтение калибровки: ok=false только при ошибке storage (getItem бросил/недоступен);
 *  «ключа нет»/битый JSON/невалидная форма → ok=true, value=null (как loadMEVCalibration). */
export function readManualMevCalibrationStrict(): { ok: boolean; value: MEVCalibration | null } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(MEV_CALIBRATION_STORAGE_KEY);
  } catch {
    return { ok: false, value: null };
  }
  if (!raw) return { ok: true, value: null };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof (parsed as any).startSetsByMuscle !== 'object') {
      return { ok: true, value: null };
    }
    return { ok: true, value: parsed as MEVCalibration };
  } catch {
    return { ok: true, value: null };
  }
}

/**
 * Landmarks мышцы для ручных расчётов: персональный MEV/MAV/MRV из
 * завершённой MEV-калибровки, иначе популяционный `getVolumeLandmarks`.
 * `rotationDays` = 7 (недельный микроцикл ручного планировщика).
 */
export function manualLandmarksFor(
  level: string,
  muscle: string,
  cal?: MEVCalibration | null,
): MuscleVolumeLandmarks | null {
  try {
    const resolved = cal === undefined ? loadManualMevCalibration() : cal;
    const res = calibratedLandmarksFor(level, muscle, 7, resolved);
    return res ?? getVolumeLandmarks(level, muscle);
  } catch {
    return getVolumeLandmarks(level, muscle);
  }
}

/** Применять ли MEV-калибровку к программе: только ручной ББ/hybrid-контур. */
export function usesManualMevCalibration(program: { meta?: { direction?: string } } | null | undefined): boolean {
  const dir = program?.meta?.direction;
  return dir === 'bb' || dir === 'hybrid';
}
