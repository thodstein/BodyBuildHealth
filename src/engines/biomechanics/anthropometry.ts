/**
 * anthropometry.ts — антропометрические регрессии Winter (2009) и de Leva (1996),
 * массы/центры масс/моменты инерции сегментов, общий центр масс системы «тело + снаряд».
 * Все таблицы детерминированы; доли масс нормируются на 1.0.
 */
import type { Anthropometry, Sex, Vec2 } from './types';

export const GRAVITY = 9.80665;

export interface SegmentInertiaSpec {
  /** Доля массы тела. */
  massFraction: number;
  /** Положение ЦМ вдоль сегмента от проксимального конца (доля длины). */
  comRatio: number;
  /** Радиус инерции относительно ЦМ (доля длины сегмента), сагиттальная ось. */
  gyrationRatio: number;
}

/**
 * de Leva (1996), Tables 1–2 (нормировано на 100% массы тела).
 * Мужчины: 6.94 + 43.46 + 2*(2.71+1.62+0.61) + 2*(14.16+4.33+1.37) = 100.00%.
 * Женщины: значения de Leva, нормированные на 100% (делитель 99.59 → 1.00412).
 */
export const DE_LEVA_BODY: Record<Sex, Record<string, SegmentInertiaSpec>> = {
  MALE: {
    head: { massFraction: 0.0694, comRatio: 0.5, gyrationRatio: 0.33 },
    trunk: { massFraction: 0.4346, comRatio: 0.44, gyrationRatio: 0.352 },
    upperArm: { massFraction: 0.0271, comRatio: 0.577, gyrationRatio: 0.285 },
    forearm: { massFraction: 0.0162, comRatio: 0.457, gyrationRatio: 0.276 },
    hand: { massFraction: 0.0061, comRatio: 0.506, gyrationRatio: 0.297 },
    thigh: { massFraction: 0.1416, comRatio: 0.409, gyrationRatio: 0.323 },
    shank: { massFraction: 0.0433, comRatio: 0.439, gyrationRatio: 0.302 },
    foot: { massFraction: 0.0137, comRatio: 0.442, gyrationRatio: 0.475 },
  },
  FEMALE: {
    head: { massFraction: 0.0668, comRatio: 0.5, gyrationRatio: 0.33 },
    trunk: { massFraction: 0.4257, comRatio: 0.44, gyrationRatio: 0.352 },
    upperArm: { massFraction: 0.0266, comRatio: 0.577, gyrationRatio: 0.285 },
    forearm: { massFraction: 0.0138, comRatio: 0.457, gyrationRatio: 0.276 },
    hand: { massFraction: 0.0049, comRatio: 0.506, gyrationRatio: 0.297 },
    thigh: { massFraction: 0.1474, comRatio: 0.409, gyrationRatio: 0.323 },
    shank: { massFraction: 0.0461, comRatio: 0.439, gyrationRatio: 0.302 },
    foot: { massFraction: 0.0129, comRatio: 0.442, gyrationRatio: 0.475 },
  },
};

export const MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30; // ~30 Н/см² (PCSA → максимальная изометрическая сила)

const BILATERAL_SEGMENTS = new Set(['upperArm', 'forearm', 'hand', 'thigh', 'shank', 'foot']);

/** Нормализует таблицу масс de Leva: парные конечности учитываются с двух сторон (сумма = 1.0). */
export function normalizedBodyFractions(sex: Sex): Record<string, SegmentInertiaSpec> {
  const table = DE_LEVA_BODY[sex] ?? DE_LEVA_BODY.MALE;
  const sum = Object.entries(table).reduce(
    (acc, [k, s]) => acc + s.massFraction * (BILATERAL_SEGMENTS.has(k) ? 2 : 1),
    0,
  );
  const out: Record<string, SegmentInertiaSpec> = {};
  for (const [k, v] of Object.entries(table)) out[k] = { ...v, massFraction: v.massFraction / sum };
  return out;
}

/** Длины сегментов по росту (Drillis & Contini / Winter, доли роста). */
export const SEGMENT_LENGTH_RATIO = {
  thigh: 0.245,
  shank: 0.246,
  torso: 0.288,
  upperArm: 0.186,
  forearm: 0.146,
  foot: 0.152,
  shoulderWidth: 0.229,
  hipWidth: 0.191,
} as const;

/** Строит антропометрию из роста/веса/пола; явно заданные длины сохраняются. */
export function defaultAnthropometry(input: {
  sex?: Sex;
  heightCm?: number;
  bodyWeightKg?: number;
  shankCm?: number;
  thighCm?: number;
  torsoCm?: number;
  upperArmCm?: number;
  forearmCm?: number;
  shoulderWidthCm?: number;
  hipWidthCm?: number;
  footLengthCm?: number;
  apeIndex?: number | null;
  source?: Anthropometry['source'];
  updatedAt?: number;
}): Anthropometry {
  const sex: Sex = input.sex === 'FEMALE' ? 'FEMALE' : 'MALE';
  const heightCm = clampNum(input.heightCm, 120, 230, 178);
  const bodyWeightKg = clampNum(input.bodyWeightKg, 35, 250, 80);
  const len = (v: number | undefined, fallback: number, lo: number, hi: number) =>
    round2(clampNum(v ?? fallback, lo, hi, fallback));
  return {
    sex,
    heightCm,
    bodyWeightKg,
    shankCm: len(input.shankCm, heightCm * SEGMENT_LENGTH_RATIO.shank, 20, 70),
    thighCm: len(input.thighCm, heightCm * SEGMENT_LENGTH_RATIO.thigh, 25, 70),
    torsoCm: len(input.torsoCm, heightCm * SEGMENT_LENGTH_RATIO.torso, 30, 80),
    upperArmCm: len(input.upperArmCm, heightCm * SEGMENT_LENGTH_RATIO.upperArm, 18, 50),
    forearmCm: len(input.forearmCm, heightCm * SEGMENT_LENGTH_RATIO.forearm, 15, 45),
    shoulderWidthCm: len(input.shoulderWidthCm, heightCm * SEGMENT_LENGTH_RATIO.shoulderWidth, 25, 65),
    hipWidthCm: len(input.hipWidthCm, heightCm * SEGMENT_LENGTH_RATIO.hipWidth, 20, 60),
    footLengthCm: len(input.footLengthCm, heightCm * SEGMENT_LENGTH_RATIO.foot, 18, 38),
    apeIndex: typeof input.apeIndex === 'number' && Number.isFinite(input.apeIndex) ? input.apeIndex : null,
    source: input.source === 'CV_CALIBRATED' ? 'CV_CALIBRATED' : 'MANUAL',
    updatedAt: input.updatedAt,
  };
}

/** Приводит произвольный частичный ввод к валидной антропометрии. */
export function normalizeAnthropometry(a: Partial<Anthropometry> | null | undefined): Anthropometry {
  const base = defaultAnthropometry({
    sex: a?.sex,
    heightCm: a?.heightCm,
    bodyWeightKg: a?.bodyWeightKg,
  });
  if (!a) return base;
  const num = (v: unknown, lo: number, hi: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
  return {
    ...base,
    sex: a.sex === 'FEMALE' ? 'FEMALE' : 'MALE',
    heightCm: num(a.heightCm, 120, 230, base.heightCm),
    bodyWeightKg: num(a.bodyWeightKg, 35, 250, base.bodyWeightKg),
    shankCm: num(a.shankCm, 20, 70, base.shankCm),
    thighCm: num(a.thighCm, 25, 70, base.thighCm),
    torsoCm: num(a.torsoCm, 30, 80, base.torsoCm),
    upperArmCm: num(a.upperArmCm, 18, 50, base.upperArmCm),
    forearmCm: num(a.forearmCm, 15, 45, base.forearmCm),
    shoulderWidthCm: num(a.shoulderWidthCm, 25, 65, base.shoulderWidthCm!),
    hipWidthCm: num(a.hipWidthCm, 20, 60, base.hipWidthCm!),
    footLengthCm: num(a.footLengthCm, 18, 38, base.footLengthCm!),
    apeIndex: typeof a.apeIndex === 'number' && Number.isFinite(a.apeIndex) ? a.apeIndex : null,
    source: a.source === 'CV_CALIBRATED' ? 'CV_CALIBRATED' : 'MANUAL',
    updatedAt: a.updatedAt,
  };
}

/** Длина сегмента в метрах. */
export function segmentLengthM(
  a: Anthropometry,
  segment: 'shank' | 'thigh' | 'torso' | 'upperArm' | 'forearm' | 'foot',
): number {
  switch (segment) {
    case 'shank':
      return a.shankCm / 100;
    case 'thigh':
      return a.thighCm / 100;
    case 'torso':
      return a.torsoCm / 100;
    case 'upperArm':
      return a.upperArmCm / 100;
    case 'forearm':
      return a.forearmCm / 100;
    case 'foot':
      return (a.footLengthCm ?? a.heightCm * SEGMENT_LENGTH_RATIO.foot) / 100;
  }
}

/** Масса сегмента, кг (de Leva, нормировано). */
export function segmentMassKg(a: Anthropometry, segment: keyof (typeof DE_LEVA_BODY)['MALE']): number {
  const table = normalizedBodyFractions(a.sex);
  return a.bodyWeightKg * (table[segment]?.massFraction ?? 0);
}

/** Момент инерции сегмента относительно ЦМ, кг·м². */
export function segmentInertiaKgM2(
  a: Anthropometry,
  segment: 'trunk' | 'thigh' | 'shank' | 'upperArm' | 'forearm' | 'head' | 'foot' | 'hand',
): number {
  const table = normalizedBodyFractions(a.sex);
  const spec = table[segment];
  if (!spec) return 0;
  // Длина сегмента для радиуса инерции: у головы и кисти — собственные пропорции, а не стопа.
  const lenM =
    segment === 'trunk'
      ? segmentLengthM(a, 'torso')
      : segment === 'shank'
        ? segmentLengthM(a, 'shank')
        : segment === 'thigh'
          ? segmentLengthM(a, 'thigh')
          : segment === 'upperArm'
            ? segmentLengthM(a, 'upperArm')
            : segment === 'forearm'
              ? segmentLengthM(a, 'forearm')
              : segment === 'head'
                ? (a.heightCm * 0.13) / 100
                : segment === 'hand'
                  ? (a.heightCm * 0.1) / 100
                  : segmentLengthM(a, 'foot');
  const m = a.bodyWeightKg * spec.massFraction;
  const k = spec.gyrationRatio * lenM;
  return m * k * k;
}

/** ЦМ сегмента между проксимальной и дистальной точками. */
export function segmentCom(proximal: Vec2, distal: Vec2, segment: keyof (typeof DE_LEVA_BODY)['MALE']): Vec2 {
  const spec = normalizedBodyFractions('MALE')[segment] ?? { comRatio: 0.5 };
  // comRatio не зависит от пола в de Leva (различия массовые), берём из таблицы напрямую.
  const ratio = DE_LEVA_BODY.MALE[segment]?.comRatio ?? spec.comRatio;
  return {
    x: proximal.x + (distal.x - proximal.x) * ratio,
    y: proximal.y + (distal.y - proximal.y) * ratio,
  };
}

export interface ComSegment {
  massKg: number;
  com: Vec2;
  id?: string;
}

export interface ComResult {
  x: number;
  y: number;
  totalMassKg: number;
  bodyMassKg: number;
  barMassKg: number;
  /** Доля веса тела в проекции ЦМ. */
  segments: Array<{ id?: string; massKg: number; com: Vec2 }>;
}

/** Общий ЦМ системы «тело атлета + внешний снаряд» по формуле из ТЗ 6.1. */
export function computeCenterOfMass(segments: ComSegment[], bar?: { massKg: number; x: number; y: number }): ComResult {
  let sumM = 0;
  let sumX = 0;
  let sumY = 0;
  let bodyMassKg = 0;
  for (const s of segments) {
    if (!(s.massKg > 0)) continue;
    bodyMassKg += s.massKg;
    sumM += s.massKg;
    sumX += s.massKg * s.com.x;
    sumY += s.massKg * s.com.y;
  }
  const barMass = bar && bar.massKg > 0 ? bar.massKg : 0;
  if (bar && barMass > 0) {
    sumM += barMass;
    sumX += barMass * bar.x;
    sumY += barMass * bar.y;
  }
  if (sumM <= 0) {
    return { x: 0, y: 0, totalMassKg: 0, bodyMassKg: 0, barMassKg: barMass, segments };
  }
  return {
    x: sumX / sumM,
    y: sumY / sumM,
    totalMassKg: sumM,
    bodyMassKg,
    barMassKg: barMass,
    segments,
  };
}

/** Проекция общего ЦМ на середину стопы (проверка баланса); положительное — вперёд носка. */
export function comBalanceOffsetCm(comX: number, footMidX: number): number {
  return (comX - footMidX) * 100;
}

/** Взвешенный центр масс по нескольким сегментам (низкоуровневый helper). */
export function weightedCom(points: Array<{ x: number; y: number; w: number }>): Vec2 {
  let w = 0;
  let x = 0;
  let y = 0;
  for (const p of points) {
    if (!(p.w > 0)) continue;
    w += p.w;
    x += p.x * p.w;
    y += p.y * p.w;
  }
  return w > 0 ? { x: x / w, y: y / w } : { x: 0, y: 0 };
}

function clampNum(v: unknown, lo: number, hi: number, fb: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
}
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
