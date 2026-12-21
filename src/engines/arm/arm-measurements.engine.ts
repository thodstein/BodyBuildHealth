/**
 * arm-measurements.engine.ts — ARM-R15: единый профиль замеров ARM.
 * Один источник RT/Axle/Pinch/Hub/Block/Saxon/CoC/Silver Bullet/Side/Back и т.д.
 * для конструктора, хабов, rulebook и ready-программ. Без сети и без скрытых записей.
 */
export type ArmMeasurementKey =
  | 'rtKg'
  | 'axleKg'
  | 'pinchKg'
  | 'hubKg'
  | 'blockKg'
  | 'saxonKg'
  | 'silverBulletSec'
  | 'excaliburKg'
  | 'fatGripzKg'
  | 'countryCrushKg'
  | 'wristCurlLb'
  | 'pronHoldSec'
  | 'cupHoldSec'
  | 'cocLevel'
  | 'sideKg'
  | 'backKg';

export interface ArmMeasurements {
  version: 1;
  updatedAt?: string;
  values: Partial<Record<ArmMeasurementKey, number>>;
  notes?: Partial<Record<ArmMeasurementKey, string>>;
}

export const ARM_MEASUREMENT_KEYS: ArmMeasurementKey[] = [
  'rtKg',
  'axleKg',
  'pinchKg',
  'hubKg',
  'blockKg',
  'saxonKg',
  'silverBulletSec',
  'excaliburKg',
  'fatGripzKg',
  'countryCrushKg',
  'wristCurlLb',
  'pronHoldSec',
  'cupHoldSec',
  'cocLevel',
  'sideKg',
  'backKg',
];

export const ARM_MEASUREMENT_LABEL: Record<ArmMeasurementKey, string> = {
  rtKg: 'Rolling Thunder, кг',
  axleKg: "Apollon's Axle, кг",
  pinchKg: 'Pinch block, кг',
  hubKg: 'IronMind Hub, кг',
  blockKg: 'IronMind Block, кг',
  saxonKg: 'Saxon bar, кг',
  silverBulletSec: 'Silver Bullet, сек',
  excaliburKg: 'Excalibur, кг',
  fatGripzKg: 'Fat Gripz, кг',
  countryCrushKg: 'Country Crush, кг',
  wristCurlLb: 'Wrist curl, lb',
  pronHoldSec: 'Pronation hold, сек',
  cupHoldSec: 'Cup hold, сек',
  cocLevel: 'CoC уровень (0–4)',
  sideKg: 'Side pressure, кг',
  backKg: 'Back pressure, кг',
};

export const ARM_MEASUREMENT_UNIT: Record<ArmMeasurementKey, string> = {
  rtKg: 'кг',
  axleKg: 'кг',
  pinchKg: 'кг',
  hubKg: 'кг',
  blockKg: 'кг',
  saxonKg: 'кг',
  silverBulletSec: 'с',
  excaliburKg: 'кг',
  fatGripzKg: 'кг',
  countryCrushKg: 'кг',
  wristCurlLb: 'lb',
  pronHoldSec: 'с',
  cupHoldSec: 'с',
  cocLevel: 'ур.',
  sideKg: 'кг',
  backKg: 'кг',
};

const RANGES: Record<ArmMeasurementKey, [number, number]> = {
  rtKg: [0, 250],
  axleKg: [0, 400],
  pinchKg: [0, 200],
  hubKg: [0, 120],
  blockKg: [0, 120],
  saxonKg: [0, 250],
  silverBulletSec: [0, 300],
  excaliburKg: [0, 250],
  fatGripzKg: [0, 300],
  countryCrushKg: [0, 350],
  wristCurlLb: [0, 500],
  pronHoldSec: [0, 300],
  cupHoldSec: [0, 300],
  cocLevel: [0, 4],
  sideKg: [0, 200],
  backKg: [0, 250],
};

export function emptyArmMeasurements(): ArmMeasurements {
  return { version: 1, values: {} };
}

/** Нормализует и валидирует значения; игнорирует NaN/вне диапазона, не бросает. */
export function normalizeArmMeasurements(raw: any): ArmMeasurements {
  const out: ArmMeasurements = { version: 1, values: {}, notes: {} };
  if (!raw || typeof raw !== 'object') return out;
  const src = raw.values && typeof raw.values === 'object' ? raw.values : raw;
  for (const k of ARM_MEASUREMENT_KEYS) {
    const n = Number((src as any)[k]);
    if (!Number.isFinite(n)) continue;
    const [min, max] = RANGES[k];
    if (n < min || n > max) continue;
    out.values[k] = k === 'cocLevel' ? Math.round(n) : Math.round(n * 10) / 10;
  }
  if (raw.updatedAt) out.updatedAt = String(raw.updatedAt);
  if (raw.notes && typeof raw.notes === 'object') out.notes = { ...raw.notes };
  return out;
}

/** Слияние: новые непустые значения перекрывают старые (без удаления остальных). */
export function mergeArmMeasurements(
  a: ArmMeasurements | null | undefined,
  b: ArmMeasurements | null | undefined,
): ArmMeasurements {
  const base = normalizeArmMeasurements(a);
  const patch = normalizeArmMeasurements(b);
  return {
    version: 1,
    updatedAt: patch.updatedAt || base.updatedAt,
    values: { ...base.values, ...patch.values },
    notes: { ...(base.notes || {}), ...(patch.notes || {}) },
  };
}

/** Преобразование в legacy-поля bench конструктора (обратная совместимость). */
export function measurementsToArmBench(m: ArmMeasurements | null | undefined): Record<string, number> {
  const v = normalizeArmMeasurements(m).values;
  const out: Record<string, number> = {};
  if (v.rtKg != null) out.rtKg = v.rtKg;
  if (v.axleKg != null) out.axleKg = v.axleKg;
  if (v.pinchKg != null) out.pinchKg = v.pinchKg;
  if (v.hubKg != null) out.hubKg = v.hubKg;
  if (v.cocLevel != null) out.cocLevel = v.cocLevel;
  if (v.wristCurlLb != null) out.wristCurlLb = v.wristCurlLb;
  if (v.pronHoldSec != null) out.pronHoldSec = v.pronHoldSec;
  if (v.cupHoldSec != null) out.cupHoldSec = v.cupHoldSec;
  if (v.sideKg != null) out.sideKg = v.sideKg;
  return out;
}

/** Извлечение из bench (и наоборот), чтобы один ввод питал все экраны. */
export function armBenchToMeasurements(bench: any): ArmMeasurements {
  const vals: Partial<Record<ArmMeasurementKey, number>> = {};
  if (bench && typeof bench === 'object') {
    for (const k of [
      'rtKg',
      'axleKg',
      'pinchKg',
      'hubKg',
      'cocLevel',
      'wristCurlLb',
      'pronHoldSec',
      'cupHoldSec',
      'sideKg',
    ] as ArmMeasurementKey[]) {
      const n = Number((bench as any)[k]);
      if (Number.isFinite(n)) vals[k] = n;
    }
  }
  return normalizeArmMeasurements({ values: vals });
}
