/**
 * arm-measurements.store.ts — ARM-R15: локальное хранилище единого профиля замеров.
 * Ключ не входит в ARM_HEALTH_STORAGE_KEYS (это силовые метрики, не медицинские данные),
 * но очищается вместе с ARM-данными при явном запросе.
 */
import { mergeArmMeasurements, normalizeArmMeasurements, type ArmMeasurements } from './arm-measurements.engine';

export const ARM_MEASUREMENTS_KEY = 'he_arm_measurements_v1';

export function loadArmMeasurements(): ArmMeasurements {
  try {
    if (typeof localStorage === 'undefined') return normalizeArmMeasurements(null);
    const raw = localStorage.getItem(ARM_MEASUREMENTS_KEY);
    return normalizeArmMeasurements(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeArmMeasurements(null);
  }
}

export function saveArmMeasurements(next: ArmMeasurements): { ok: boolean; error?: string } {
  try {
    if (typeof localStorage === 'undefined') return { ok: false, error: 'storage-unavailable' };
    const clean = normalizeArmMeasurements(next);
    clean.updatedAt = clean.updatedAt || new Date().toISOString();
    localStorage.setItem(ARM_MEASUREMENTS_KEY, JSON.stringify(clean));
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

export function patchArmMeasurements(patch: Partial<ArmMeasurements>): ArmMeasurements {
  const merged = mergeArmMeasurements(loadArmMeasurements(), normalizeArmMeasurements(patch));
  saveArmMeasurements(merged);
  return merged;
}

export function clearArmMeasurements(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_MEASUREMENTS_KEY);
  } catch {
    /* ignore */
  }
}
