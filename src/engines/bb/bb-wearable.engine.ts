/**
 * bb-wearable.engine.ts — интеграция данных носимого устройства (Apple Health /
 * Health Connect / Garmin / Oura / Whoop) в расчёт восстановления и адаптации BB-плана.
 */

import {
  computePersonalHrvBaseline,
  loadWearableHistory,
  WEARABLE_DAILY_KEY,
  type WearableSource,
} from '../../core/health-telemetry-bridge';

export interface WearableDaily {
  morningHRV?: number; // мс (утренний RMSSD)
  restingHR?: number; // уд/мин
  sleepHours?: number; // часы
  steps?: number;
  date?: string; // ISO
  /** Персональный baseline HRV (мс) за скользящие 14-30 дней. */
  hrvBaseline?: number;
  /** Источник данных телеметрии. */
  source?: WearableSource;
  syncedAt?: string;
}

/** Безопасное чтение последних данных из localStorage (`he_wearable_daily`). */
export function readWearableDaily(): WearableDaily | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WEARABLE_DAILY_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && typeof p === 'object' ? (p as WearableDaily) : null;
  } catch {
    return null;
  }
}

/** Слияние ручных полей профиля с дневными данными носимого. Носимое перекрывает, если заполнено. */
export function mergeWearableIntoRecovery<
  T extends { hrvMs?: number; sleepHours?: number; stressLevel?: number; hrvBaseline?: number },
>(base: T, wearable?: WearableDaily | null): T {
  const w = wearable === undefined ? readWearableDaily() : wearable;
  if (!w) return base;
  return {
    ...base,
    hrvMs: Number.isFinite(w.morningHRV) && (w.morningHRV as number) > 0 ? w.morningHRV : base.hrvMs,
    sleepHours: Number.isFinite(w.sleepHours) && (w.sleepHours as number) > 0 ? w.sleepHours : base.sleepHours,
    ...(w.hrvBaseline != null && w.hrvBaseline >= 20 ? { hrvBaseline: w.hrvBaseline } : {}),
  };
}

/**
 * Коэффициент корректировки объёма/восстановления по дневным данным носимого устройства
 * (0.80..1.05). При наличии персонального `hrvBaseline` оценивает относительное
 * отклонение `morningHRV / baseline` (Plews et al. / Kiviniemi HRV-guided training);
 * без baseline сохраняет обратную совместимость с популяционными порогами.
 */
export function wearableRecoveryFactor(
  wearable?: WearableDaily | null,
  personalHrvBaseline?: number,
): number {
  const w = wearable === undefined ? readWearableDaily() : wearable;
  if (!w) return 1.0;

  let baseline =
    w.hrvBaseline != null && w.hrvBaseline >= 20
      ? w.hrvBaseline
      : personalHrvBaseline != null && personalHrvBaseline >= 20
        ? personalHrvBaseline
        : undefined;

  if (baseline == null && w.morningHRV != null) {
    baseline = computePersonalHrvBaseline(loadWearableHistory());
  }

  let f = 1.0;
  if (Number.isFinite(w.morningHRV) && (w.morningHRV as number) > 0) {
    const hrv = w.morningHRV as number;
    if (baseline != null && baseline >= 20) {
      const ratio = hrv / baseline;
      if (ratio < 0.8) f -= 0.12;
      else if (ratio < 0.9) f -= 0.05;
      else if (ratio >= 1.08) f += 0.03;
    } else {
      if (hrv < 45) f -= 0.07;
      else if (hrv < 60) f -= 0.03;
      else if (hrv > 75) f += 0.05;
    }
  }
  if (Number.isFinite(w.restingHR) && (w.restingHR as number) > 0) {
    const rhr = w.restingHR as number;
    if (rhr > 72) f -= 0.05;
    else if (rhr > 65) f -= 0.03;
    else if (rhr < 52) f += 0.02;
  }
  if (Number.isFinite(w.sleepHours) && (w.sleepHours as number) > 0) {
    const s = w.sleepHours as number;
    if (s < 6) f -= 0.05;
    else if (s < 7) f -= 0.03;
    else if (s >= 7.5) f += 0.03;
  }
  return Math.max(0.8, Math.min(1.05, Math.round(f * 100) / 100));
}
