/**
 * arm-measurements-bridge.ts — ARM-R15: мост между legacy-полями хабов
 * (ArmDiagnosticsHub, ArmliftingDiagnosticsHub, ArmGripCard) и единым профилем
 * замеров (`arm-measurements.store`, ключ `he_arm_measurements_v1`).
 *
 * Только числовые поля с одинаковым смыслом и единицей (кг/сек/уровень CoC):
 *  - seed: пустые поля хаба заполняются значениями из единого профиля;
 *  - sync: непустые числовые поля хаба перекрывают значения профиля (в пределах
 *    диапазонов `arm-measurements.engine`, мусор игнорируется).
 * Профиль `he_arm_measurements_v1` — силовые метрики (не health-ключ по
 * классификации `arm-consent`), store не гейтит consent; вызывающие экраны
 * (хабы/карточка хвата) вызывают seed/sync только в своих consent-гейтах.
 */
import { loadArmMeasurements, saveArmMeasurements } from './arm-measurements.store';
import { normalizeArmMeasurements, type ArmMeasurementKey, type ArmMeasurements } from './arm-measurements.engine';

/** Алиасы legacy-полей хабов → ключ единого профиля. */
const HUB_FIELD_TO_KEY: Record<string, ArmMeasurementKey> = {
  rtKg: 'rtKg',
  rt: 'rtKg',
  axleKg: 'axleKg',
  pinchKg: 'pinchKg',
  hubKg: 'hubKg',
  blockKg: 'blockKg',
  saxonKg: 'saxonKg',
  silverBulletSec: 'silverBulletSec',
  silverSec: 'silverBulletSec',
  excaliburKg: 'excaliburKg',
  excalKg: 'excaliburKg',
  fatGripzKg: 'fatGripzKg',
  countryCrushKg: 'countryCrushKg',
  wristCurlLb: 'wristCurlLb',
  pronHoldSec: 'pronHoldSec',
  cupHoldSec: 'cupHoldSec',
  cocLevel: 'cocLevel',
  sideKg: 'sideKg',
  side: 'sideKg',
  backKg: 'backKg',
  back: 'backKg',
};

export function armMeasurementKeyForHubField(field: string): ArmMeasurementKey | null {
  return HUB_FIELD_TO_KEY[field] || null;
}

/**
 * Заполняет пустые legacy-поля значениями из единого профиля (возвращает копию).
 * Поля, уже заполненные в хабе, не трогаются.
 */
export function seedArmFieldsFromMeasurements<T extends Record<string, any>>(fields: T): T {
  const out: Record<string, any> = { ...fields };
  let unified: ArmMeasurements;
  try {
    unified = loadArmMeasurements();
  } catch {
    return out as unknown as T;
  }
  const values = unified?.values || {};
  for (const [field, key] of Object.entries(HUB_FIELD_TO_KEY)) {
    if (!(field in out)) continue;
    const current = out[field];
    if (current !== '' && current !== null && current !== undefined) continue;
    const v = values[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[field] = String(v);
  }
  return out as unknown as T;
}

/**
 * Синхронизирует непустые числовые поля хаба в единый профиль замеров.
 * Если передан `previous` (предыдущее сохранённое состояние хаба), то поля,
 * которые были непустыми и стали пустыми (пользователь очистил), удаляются из
 * профиля — очищенный замер не «воскресает» при следующем seed.
 * Возвращает true, если профиль изменился (или был записан).
 */
export function syncHubFieldsToArmMeasurements(
  fields: Record<string, any>,
  opts: { previous?: Record<string, any> | null } = {},
): boolean {
  try {
    const current = loadArmMeasurements();
    const nextValues: Partial<Record<ArmMeasurementKey, number>> = { ...(current?.values || {}) };
    const previous = opts.previous || null;
    let changed = false;
    const nonEmptyKeys = new Set<ArmMeasurementKey>();
    for (const [field, key] of Object.entries(HUB_FIELD_TO_KEY)) {
      if (!(field in fields)) continue;
      const raw = fields[field];
      if (raw === '' || raw === null || raw === undefined) continue;
      const n = Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n)) continue;
      nonEmptyKeys.add(key);
    }
    for (const [field, key] of Object.entries(HUB_FIELD_TO_KEY)) {
      if (!(field in fields)) continue;
      const raw = fields[field];
      if (raw === '' || raw === null || raw === undefined) {
        if (!previous || !(field in previous)) continue;
        const prevRaw = previous[field];
        if (prevRaw === '' || prevRaw === null || prevRaw === undefined) continue;
        const prevNum = Number(String(prevRaw).replace(',', '.'));
        if (!Number.isFinite(prevNum)) continue;
        if (nonEmptyKeys.has(key)) continue;
        if (key in nextValues) {
          delete nextValues[key];
          changed = true;
        }
        continue;
      }
      const n = Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n)) continue;
      const normalized = normalizeArmMeasurements({ values: { [key]: n } }).values[key];
      if (normalized === undefined) continue;
      if (nextValues[key] !== normalized) {
        nextValues[key] = normalized;
        changed = true;
      }
    }
    if (!changed) return false;
    const res = saveArmMeasurements({ ...current, version: 1, values: nextValues });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Явная очистка значения в едином профиле (для полей, очищенных пользователем
 * в legacy-карточке): удаляет только указанные ключи, остальные сохраняет.
 */
export function clearArmMeasurementKeys(keys: ArmMeasurementKey[]): boolean {
  if (!keys.length) return false;
  try {
    const current = loadArmMeasurements();
    const nextValues = { ...(current?.values || {}) };
    let changed = false;
    for (const k of keys) {
      if (k in nextValues) {
        delete nextValues[k];
        changed = true;
      }
    }
    if (!changed) return false;
    saveArmMeasurements({ ...current, version: 1, values: nextValues });
    return true;
  } catch {
    return false;
  }
}
