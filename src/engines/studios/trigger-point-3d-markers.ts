/**
 * trigger-point-3d-markers.ts — JT W13 (SX-17): 3D-маркеры триггерных точек.
 *
 * По плану координаты ТТ (aicuc/trigger-point-atlas, 44 точки) допускаются ТОЛЬКО после
 * калибровки под наши модели (HMR/Open Anatomy/myPhysione). Калибровка не проводилась →
 * маркеры выключены; UI показывает честную пометку и использует подсветку группы/структур.
 */
export const TP_3D_MARKER_CALIBRATION: null = null;

export function canShowTriggerPointMarkers(): boolean {
  return TP_3D_MARKER_CALIBRATION !== null;
}

export const TP_3D_MARKERS_NOTE_RU =
  '3D-маркеры триггерных точек выключены: координаты источника не откалиброваны под наши 3D-модели. Используется подсветка структур по названию мышцы (без выдуманных координат).';

export const TP_3D_MARKERS_NOTE_EN =
  '3D trigger-point markers are off: source coordinates are not calibrated to our 3D models. Structures are highlighted by muscle name instead (no invented coordinates).';
