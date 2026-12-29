/**
 * simulator.ts — детерминированная кинематическая модель упражнения (0–100% фазы):
 * суставные углы из JSON-кривых → 2D-цепь сегментов (сагиттальная плоскость) →
 * численные производные по времени (центральные разности, шаг по фазе при заданной
 * длительности повторения) → Top-Down обратная динамика → активация пучков → Heatmap.
 *
 * Никаких случайных величин: всё выводится из геометрии, массы и кривых упражнения.
 */
import {
  GRAVITY,
  computeCenterOfMass,
  defaultAnthropometry,
  normalizeAnthropometry,
  normalizedBodyFractions,
  segmentInertiaKgM2,
  segmentLengthM,
  type ComSegment,
} from './anthropometry';
import { computeInverseDynamics, kneeAngleFromPoints } from './inverse-dynamics';
import {
  clamp,
  degToRad,
  radToDeg,
  reachableSquatFlexionDeg,
  solveTwoBoneIK,
  angleAt,
  type TwoBoneIKResult,
} from './kinematics';
import {
  computeMuscleActivations,
  computeRelativeSharePct,
  getBundleDef,
  heatmapColor,
  type ActivationResult,
  type MuscleLoadRankingRow,
} from './muscles';
import type {
  Anthropometry,
  DisciplineProfile,
  EquipmentConfig,
  ExerciseBiomechanicsConfig,
  FootCop6Point,
  InverseDynamicsResult,
  JointKey,
  MobilityLimits,
  MuscleMode,
  SegmentDynamicState,
  Vec2,
} from './types';

export interface SimulationParams {
  exercise: ExerciseBiomechanicsConfig;
  anthropometry: Anthropometry;
  /** Фаза 0..100 (0 — старт, 50 — нижняя точка/макс. флексия, 100 — финиш). */
  phasePct: number;
  loadKg?: number;
  discipline?: DisciplineProfile;
  equipment?: EquipmentConfig;
  mobility?: MobilityLimits;
  pulleyOriginCm?: Vec2;
  /** Длительность полного повторения (эксцентрика+концентрика) для производных, с. */
  cycleDurationSec?: number;
  targetBundleIds?: string[];
}

export interface PoseGeometry {
  points: {
    ankle: Vec2;
    knee: Vec2;
    hip: Vec2;
    shoulder: Vec2;
    elbow: Vec2;
    wrist: Vec2;
    head: Vec2;
    toe: Vec2;
    heel: Vec2;
    lumbar: Vec2;
    bar: Vec2;
    comBody: Vec2;
  };
  angles: {
    kneeDeg: number;
    hipDeg: number;
    ankleDeg: number;
    shoulderDeg: number;
    elbowDeg: number;
    trunkFromVerticalDeg: number;
    trunkToHorizontalDeg: number;
    lumbarDeg: number;
  };
  jointAngles: Partial<Record<JointKey, number>>;
  barHeightCm: number;
  barDriftCm: number;
  footSupport: { heelX: number; toeX: number };
  heelElevationCm: number;
}

export interface SimulationFrame {
  phasePct: number;
  tSec: number;
  pose: PoseGeometry;
  /** Точки в сантиметрах (для 3D-сцены и оверлея). */
  pointsCm: Record<string, { x: number; y: number }>;
  segments: SegmentDynamicState[];
  dynamics: InverseDynamicsResult;
  activations: ActivationResult;
  heatmap: Record<string, { activation: number; color: string; mode: MuscleMode }>;
  com: { x: number; y: number; bodyX: number; bodyY: number; totalMassKg: number; offsetFromFootMidCm: number };
  cop: {
    xCm: number;
    alongFootPct: number;
    heelLoadPct: number;
    toeLoadPct: number;
    sixPoint: FootCop6Point;
  };
  bar: {
    massKg: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    ax: number;
    ay: number;
    heightCm: number;
    driftCm: number;
    forceDirection: Vec2;
  };
  loadSourceType: string;
  meanConcentricVelocityMps?: number;
}

/** Значение кривой сустава в фазе 0..100 (плавная интерполяция start→bottom→end). */
export function curveValueAtPhase(
  curve: { startDeg: number; bottomDeg: number; endDeg: number } | undefined,
  phasePct: number,
): number {
  if (!curve) return 175;
  const u = clamp(phasePct, 0, 100);
  const ease = (t: number) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };
  if (u <= 50) return curve.startDeg + (curve.bottomDeg - curve.startDeg) * ease(u / 50);
  return curve.bottomDeg + (curve.endDeg - curve.bottomDeg) * ease((u - 50) / 50);
}

function curveFor(ex: ExerciseBiomechanicsConfig, joint: JointKey) {
  return ex.kinematic_model.jointCurves.find((c) => c.joint === joint);
}

function barValueAtPhase(start: number, bottom: number, end: number, phasePct: number): number {
  const u = clamp(phasePct, 0, 100);
  const ease = (t: number) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };
  return u <= 50 ? start + (bottom - start) * ease(u / 50) : bottom + (end - bottom) * ease((u - 50) / 50);
}

function rotate2(v: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

function avatarFootHeightM(a: Anthropometry): number {
  return 0.075 + a.heightCm * 0.00005;
}

function fxT(phasePct: number): number {
  const u = clamp(phasePct, 0, 100);
  const ease = (t: number) => t * t * (3 - 2 * t);
  return u <= 50 ? ease(u / 50) : ease((100 - u) / 50);
}

export function torsoLeanDeg(ex: ExerciseBiomechanicsConfig, t: number, heelCm: number, barPosition?: string): number {
  const slug = ex.slug;
  const pattern = ex.kinematic_model.pattern;
  if (pattern === 'squat') {
    const attach = ex.kinematic_model.barAttach;
    const pos =
      barPosition === 'HIGH_BAR' || barPosition === 'LOW_BAR' || barPosition === 'FRONT'
        ? barPosition
        : attach === 'CLAVICLES'
          ? 'FRONT'
          : attach === 'REAR_DELTS'
            ? 'LOW_BAR'
            : 'HIGH_BAR';
    // Явно выбранное положение грифа (What-If/UI) имеет приоритет; slug — только fallback.
    const base = pos === 'FRONT' ? 26 : pos === 'LOW_BAR' ? 48 : 38;
    return clamp(base * t - Math.min(10, heelCm * 3), 0, 75);
  }
  if (pattern === 'lunge') return 14 * t;
  if (pattern === 'hinge') {
    const bottom = slug.includes('sumo') ? 44 : slug.includes('romanian') ? 50 : slug.includes('deficit') ? 62 : 58;
    return 6 + bottom * t;
  }
  if (pattern === 'press') {
    if (/bench|board/.test(slug)) return /incline/.test(slug) ? 68 : 80;
    if (slug.includes('overhead') || slug.includes('push_press')) return 4 + 4 * t;
    if (slug.includes('dip')) return 16;
    return 16;
  }
  if (pattern === 'pull') {
    if (/row/.test(slug)) return 50 + 6 * t;
    if (/pull_up/.test(slug)) return 4 + 4 * t;
    if (/pulldown/.test(slug)) return 10 + 4 * t;
    return 12;
  }
  if (pattern === 'olympic') {
    if (/snatch|clean|pull/.test(slug)) return 8 + 30 * t;
    return 4 + 10 * t;
  }
  return 4 + 3 * t;
}

function isLyingBench(ex: ExerciseBiomechanicsConfig): boolean {
  return ex.kinematic_model.pattern === 'press' && /bench|board/.test(ex.slug);
}

/** Чистая геометрия позы в сагиттальной плоскости (метры, x вперёд, y вверх). */
export function buildPoseGeometry(params: {
  exercise: ExerciseBiomechanicsConfig;
  anthropometry: Anthropometry;
  phasePct: number;
  equipment?: EquipmentConfig;
  mobility?: MobilityLimits;
}): PoseGeometry {
  const ex = params.exercise;
  const a = normalizeAnthropometry(params.anthropometry);
  const phase = params.phasePct;
  const t = fxT(phase);
  const heelCm = clamp(params.equipment?.heelElevationCm ?? 0, 0, 3.5);
  const bodyWeight = a.bodyWeightKg;

  const kneeCurve = curveFor(ex, 'KNEE');
  const ankleCurve = curveFor(ex, 'ANKLE');
  const shoulderCurve = curveFor(ex, 'SHOULDER');
  const elbowCurve = curveFor(ex, 'ELBOW');
  const lumbarCurve = curveFor(ex, 'LUMBAR_L4_L5');

  let kneeDeg = kneeCurve ? curveValueAtPhase(kneeCurve, phase) : 175;
  // Мобильность (дорсифлексия голеностопа + каблук) ограничивает достижимую глубину
  // сгибания колена в приседе/выпаде/наклоне — слайдеры Mobility реально влияют на позу.
  if (params.mobility && /^(squat|lunge|hinge)$/.test(ex.kinematic_model.pattern)) {
    const maxFlex = reachableSquatFlexionDeg(a, params.mobility, heelCm);
    kneeDeg = Math.max(180 - maxFlex, kneeDeg);
  }
  const ankleAngle = ankleCurve ? curveValueAtPhase(ankleCurve, phase) : 110;
  const shoulderDegCurve = shoulderCurve ? curveValueAtPhase(shoulderCurve, phase) : 170;
  const elbowDegCurve = elbowCurve ? curveValueAtPhase(elbowCurve, phase) : 170;

  const Lsh = segmentLengthM(a, 'shank');
  const Lth = segmentLengthM(a, 'thigh');
  const Ltor = segmentLengthM(a, 'torso');
  const Lup = segmentLengthM(a, 'upperArm');
  const Lfore = segmentLengthM(a, 'forearm');
  const Lfoot = a.footLengthCm ? a.footLengthCm / 100 : a.heightCm * 0.00152;

  let ankle: Vec2;
  let knee: Vec2;
  let hip: Vec2;
  let shoulder: Vec2;
  let head: Vec2;
  let toe: Vec2;
  let heel: Vec2;
  let trunkLean: number;

  if (isLyingBench(ex)) {
    // Лежачая/наклонная скамья: таз на скамье, бёдра и голени согнуты, стопы на полу.
    const hipY = 0.47;
    hip = { x: 0, y: hipY };
    ankle = { x: 0.36, y: 0.075 };
    const kneeFlexDeg = Math.max(65, Math.min(120, kneeDeg));
    const kneeRad = degToRad(kneeFlexDeg);
    knee = { x: hip.x + 0.3, y: hip.y - 0.05 };
    // Уточняем колено пересечением окружностей (таз-колено Lth, колено-лодыжка Lsh).
    const d = Math.hypot(ankle.x - hip.x, ankle.y - hip.y);
    const dd = clamp(d, Math.abs(Lth - Lsh) + 1e-3, Lth + Lsh - 1e-3);
    const aAng = Math.acos(clamp((Lth * Lth + dd * dd - Lsh * Lsh) / (2 * Lth * dd), -1, 1));
    const baseAng = Math.atan2(ankle.y - hip.y, ankle.x - hip.x);
    knee = { x: hip.x + Lth * Math.cos(baseAng + aAng), y: hip.y + Lth * Math.sin(baseAng + aAng) };
    void kneeRad;
    const incline = ex.slug.includes('incline') ? degToRad(32) : 0;
    const inclineTilt = t * 0;
    shoulder = {
      x: hip.x - Ltor * Math.cos(incline + inclineTilt),
      y: hip.y + Ltor * Math.sin(incline + inclineTilt) + 0.02,
    };
    trunkLean = 82 - radToDeg(incline); // эффективный наклон от вертикали к горизонтали
    toe = { x: ankle.x + Lfoot, y: 0.03 };
    heel = { x: ankle.x - 0.04, y: 0.015 };
    head = { x: shoulder.x - 0.12, y: shoulder.y + 0.1 };
  } else {
    // Стоячая/динамическая цепь: голеностоп → колено → ТБС → плечо.
    const heelLiftGain = heelCm > 0 ? Math.asin(clamp(heelCm / 100 / Math.max(0.15, Lfoot), 0, 1)) : 0;
    const betaDeg = ankleCurve ? clamp((110 - ankleAngle) * 0.85, -10, 46) : 0;
    const beta = degToRad(betaDeg) + heelLiftGain;
    const footH = avatarFootHeightM(a) + (heelCm / 100) * 0.65;
    ankle = { x: -0.02 - (heelCm / 100) * 0.15, y: footH };
    knee = { x: ankle.x + Lsh * Math.sin(beta), y: ankle.y + Lsh * Math.cos(beta) };
    const kneeToAnkle = { x: ankle.x - knee.x, y: ankle.y - knee.y };
    const hipDir = rotate2(kneeToAnkle, -degToRad(kneeDeg));
    const hipLen = Math.hypot(hipDir.x, hipDir.y) || 1;
    hip = {
      x: knee.x + (hipDir.x / hipLen) * Lth,
      y: Math.max(0.06, knee.y + (hipDir.y / hipLen) * Lth),
    };
    const leanBottom = torsoLeanDeg(ex, 1, heelCm, params.equipment?.barPosition);
    trunkLean = torsoLeanDeg(ex, t, heelCm, params.equipment?.barPosition) * (t > 0 ? 1 : 1);
    if (
      ex.kinematic_model.pattern !== 'squat' &&
      ex.kinematic_model.pattern !== 'lunge' &&
      ex.kinematic_model.pattern !== 'hinge' &&
      ex.kinematic_model.pattern !== 'olympic'
    ) {
      // Для изоляции/жимов лёжа/стоя наклон туловища не масштабируется f(t) повторно.
      trunkLean = torsoLeanDeg(ex, 1, heelCm, params.equipment?.barPosition);
    }
    void leanBottom;
    const leanRad = degToRad(trunkLean);
    shoulder = {
      x: hip.x + Math.sin(leanRad) * Ltor,
      y: hip.y + Math.cos(leanRad) * Ltor,
    };
    head = {
      x: shoulder.x + Math.sin(leanRad) * 0.08,
      y: shoulder.y + Math.cos(leanRad) * 0.08 + 0.09,
    };
    toe = { x: ankle.x + Lfoot, y: 0.03 };
    heel = { x: ankle.x - 0.04, y: 0.015 };
  }

  // Гриф: высота из кривой упражнения + путь (траектория S-кривой), либо привязка к телу.
  const km = ex.kinematic_model;
  const baseBarHeight = barValueAtPhase(km.barStartHeightCm, km.barBottomHeightCm, km.barEndHeightCm, phase) / 100;
  let pathX = 0;
  let pathY = 0;
  if (km.barPath?.length) {
    const sorted = [...km.barPath].sort((p, q) => p.phasePct - q.phasePct);
    if (phase <= sorted[0].phasePct) {
      pathX = sorted[0].xCm;
      pathY = sorted[0].yCm;
    } else if (phase >= sorted[sorted.length - 1].phasePct) {
      pathX = sorted[sorted.length - 1].xCm;
      pathY = sorted[sorted.length - 1].yCm;
    } else {
      for (let i = 1; i < sorted.length; i++) {
        if (phase <= sorted[i].phasePct) {
          const p0 = sorted[i - 1];
          const p1 = sorted[i];
          const f = (phase - p0.phasePct) / Math.max(1e-9, p1.phasePct - p0.phasePct);
          pathX = p0.xCm + (p1.xCm - p0.xCm) * f;
          pathY = p0.yCm + (p1.yCm - p0.yCm) * f;
          break;
        }
      }
    }
  }
  let bar: Vec2;
  const attach = km.barAttach;
  if (attach === 'TRAPEZIUS_C7' || attach === 'REAR_DELTS' || attach === 'CLAVICLES') {
    const offsetX = attach === 'REAR_DELTS' ? -0.05 : attach === 'CLAVICLES' ? 0.1 : 0.0;
    const offsetY = attach === 'REAR_DELTS' ? Ltor * 0.72 : attach === 'CLAVICLES' ? Ltor * 0.88 : Ltor + 0.09;
    bar = {
      x:
        attach === 'CLAVICLES'
          ? shoulder.x + offsetX + pathX / 100
          : hip.x + Math.sin(degToRad(trunkLean)) * offsetY + pathX / 100 + offsetX,
      y: hip.y + Math.cos(degToRad(trunkLean)) * offsetY + pathY / 100,
    };
  } else if (attach === 'HANDS') {
    bar = { x: baseBarHeight * 0 + pathX / 100, y: baseBarHeight + pathY / 100 };
    // Точка хвата должна быть достижима руками; для жимов/ТА уточняем по плечу.
    if (ex.kinematic_model.pattern === 'press' || ex.kinematic_model.pattern === 'olympic') {
      const reach = (Lup + Lfore) * 0.98;
      const maxY = shoulder.y + reach;
      const minY = shoulder.y - reach;
      bar.y = clamp(bar.y, Math.max(0.15, minY), maxY);
    }
  } else if (attach === 'ANKLES') {
    bar = { x: ankle.x + 0.12, y: Math.max(0.12, ankle.y * 0.5) };
  } else if (attach === 'SHOULDERS') {
    bar = { x: shoulder.x, y: shoulder.y + 0.12 };
  } else if (attach === 'HIPS') {
    bar = { x: hip.x, y: hip.y + 0.05 };
  } else {
    bar = { x: pathX / 100, y: baseBarHeight + pathY / 100 };
  }

  // Руки: IK к грифу (если хват), иначе свободно вниз/вдоль корпуса.
  let elbow: Vec2;
  let wrist: Vec2;
  if (attach === 'HANDS' || attach === 'TRAPEZIUS_C7' || attach === 'REAR_DELTS' || attach === 'CLAVICLES') {
    const pole: Vec2 =
      ex.kinematic_model.pattern === 'press' && isLyingBench(ex)
        ? { x: 0, y: -1 }
        : ex.kinematic_model.pattern === 'squat' && attach === 'CLAVICLES'
          ? { x: 1, y: 0.2 }
          : ex.kinematic_model.pattern === 'squat'
            ? { x: -1, y: 0.3 }
            : { x: 0.4, y: -1 };
    const ik: TwoBoneIKResult = solveTwoBoneIK(
      { x: shoulder.x, y: shoulder.y, z: 0 },
      { x: bar.x, y: bar.y, z: 0 },
      Lup,
      Lfore,
      { x: pole.x, y: pole.y, z: 0 },
      { min: 15, max: 180 },
    );
    elbow = { x: ik.joint.x, y: ik.joint.y };
    wrist = { x: ik.end.x, y: ik.end.y };
    if (attach !== 'HANDS') {
      // Гриф на спине/плечах: кисти фиксируют гриф, локоть — анатомический IK.
      wrist = { x: bar.x, y: bar.y };
    }
  } else {
    const down = degToRad(trunkLean + 10);
    elbow = { x: shoulder.x + Math.sin(down) * Lup * 0.4, y: shoulder.y - Math.cos(down) * Lup };
    wrist = { x: elbow.x + Math.sin(down) * Lfore, y: elbow.y - Math.cos(down) * Lfore };
  }

  // Углы для модели активации: часть берём из кривых, часть — из фактической геометрии.
  const lumbarFromCurve = lumbarCurve ? curveValueAtPhase(lumbarCurve, phase) : 176;
  const lumbarDeg = clamp(lumbarFromCurve - Math.max(0, trunkLean - 35) * 0.18, 150, 180);
  const hipDeg = angleAt(shoulder, hip, knee);
  const shoulderDeg = angleAt(hip, shoulder, elbow);
  const elbowDeg = angleAt(shoulder, elbow, wrist);
  const ankleDeg = angleAt(knee, ankle, toe);
  const kneeGeomDeg = kneeAngleFromPoints(hip, knee, ankle);

  const lumbar: Vec2 = {
    x: hip.x + Math.sin(degToRad(trunkLean)) * Ltor * 0.58,
    y: hip.y + Math.cos(degToRad(trunkLean)) * Ltor * 0.58,
  };

  // ЦМ тела для точки отображения (без снаряда).
  const segs = buildBodyComSegments(a, { ankle, knee, hip, shoulder, elbow, wrist, head, toe, heel });
  let mSum = 0;
  let xSum = 0;
  let ySum = 0;
  for (const s of segs) {
    mSum += s.massKg;
    xSum += s.massKg * s.com.x;
    ySum += s.massKg * s.com.y;
  }
  const comBody = mSum > 0 ? { x: xSum / mSum, y: ySum / mSum } : { x: hip.x, y: hip.y };

  const barDriftCm = pathX;
  const footSupport = { heelX: Math.min(heel.x, ankle.x - 0.04), toeX: Math.max(toe.x, ankle.x + Lfoot) };

  return {
    points: { ankle, knee, hip, shoulder, elbow, wrist, head, toe, heel, lumbar, bar, comBody },
    angles: {
      kneeDeg: kneeGeomDeg,
      hipDeg,
      ankleDeg,
      shoulderDeg,
      elbowDeg,
      trunkFromVerticalDeg: trunkLean,
      trunkToHorizontalDeg: 90 - trunkLean,
      lumbarDeg,
    },
    jointAngles: {
      KNEE: kneeGeomDeg,
      HIP: hipDeg,
      ANKLE: ankleDeg,
      SHOULDER: shoulderDeg,
      ELBOW: elbowDeg,
      LUMBAR_L4_L5: lumbarDeg,
    },
    barHeightCm: bar.y * 100,
    barDriftCm,
    footSupport,
    heelElevationCm: heelCm,
  };
}

function buildBodyComSegments(
  a: Anthropometry,
  pts: {
    ankle: Vec2;
    knee: Vec2;
    hip: Vec2;
    shoulder: Vec2;
    elbow: Vec2;
    wrist: Vec2;
    head: Vec2;
    toe: Vec2;
    heel: Vec2;
  },
): ComSegment[] {
  const table = normalizedBodyFractions(a.sex);
  const w = a.bodyWeightKg;
  const lerp2 = (p: Vec2, q: Vec2, f: number): Vec2 => ({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f });
  const thighCom = lerp2(pts.hip, pts.knee, table.thigh.comRatio);
  const shankCom = lerp2(pts.knee, pts.ankle, table.shank.comRatio);
  const footCom = lerp2(pts.heel, pts.toe, 0.55);
  const upperCom = lerp2(pts.shoulder, pts.elbow, table.upperArm.comRatio);
  const foreCom = lerp2(pts.elbow, pts.wrist, table.forearm.comRatio);
  const handCom = lerp2(pts.elbow, pts.wrist, 1.02);
  const trunkCom = lerp2(pts.hip, pts.shoulder, table.trunk.comRatio);
  const headCom = pts.head;

  // Двусторонние сегменты (тело симметрично в сагиттальной проекции, массы удваиваем).
  return [
    { id: 'head', massKg: w * table.head.massFraction, com: headCom },
    { id: 'lower_trunk', massKg: w * table.trunk.massFraction * 0.4, com: lerp2(pts.hip, trunkCom, 0.55) },
    { id: 'upper_trunk', massKg: w * table.trunk.massFraction * 0.6, com: lerp2(trunkCom, pts.shoulder, 0.35) },
    { id: 'left_upper_arm', massKg: 2 * w * table.upperArm.massFraction, com: upperCom },
    { id: 'left_forearm', massKg: 2 * w * table.forearm.massFraction, com: foreCom },
    { id: 'left_hand', massKg: 2 * w * table.hand.massFraction, com: handCom },
    { id: 'left_thigh', massKg: 2 * w * table.thigh.massFraction, com: thighCom },
    { id: 'left_shank', massKg: 2 * w * table.shank.massFraction, com: shankCom },
    { id: 'left_foot', massKg: 2 * w * table.foot.massFraction, com: footCom },
  ];
}

function segMassesAndInertia(
  a: Anthropometry,
): Record<string, { massKg: number; inertiaKgM2: number; angleSource: string }> {
  const table = normalizedBodyFractions(a.sex);
  const w = a.bodyWeightKg;
  const I = (name: Parameters<typeof segmentInertiaKgM2>[1], mult = 2) => mult * segmentInertiaKgM2(a, name);
  return {
    head: { massKg: w * table.head.massFraction, inertiaKgM2: segmentInertiaKgM2(a, 'head'), angleSource: 'trunk' },
    upper_trunk: { massKg: w * table.trunk.massFraction * 0.6, inertiaKgM2: I('trunk', 0.6), angleSource: 'trunk' },
    lower_trunk: { massKg: w * table.trunk.massFraction * 0.4, inertiaKgM2: I('trunk', 0.4), angleSource: 'trunk' },
    left_upper_arm: {
      massKg: 2 * w * table.upperArm.massFraction,
      inertiaKgM2: I('upperArm'),
      angleSource: 'upperArm',
    },
    left_forearm: { massKg: 2 * w * table.forearm.massFraction, inertiaKgM2: I('forearm'), angleSource: 'forearm' },
    left_hand: { massKg: 2 * w * table.hand.massFraction, inertiaKgM2: 0.001, angleSource: 'forearm' },
    left_thigh: { massKg: 2 * w * table.thigh.massFraction, inertiaKgM2: I('thigh'), angleSource: 'thigh' },
    left_shank: { massKg: 2 * w * table.shank.massFraction, inertiaKgM2: I('shank'), angleSource: 'shank' },
    left_foot: { massKg: 2 * w * table.foot.massFraction, inertiaKgM2: I('foot'), angleSource: 'shank' },
  };
}

function segAngle(pose: PoseGeometry, source: string): number {
  const p = pose.points;
  switch (source) {
    case 'trunk':
      return degToRad(pose.angles.trunkFromVerticalDeg);
    case 'thigh':
      return Math.atan2(p.knee.x - p.hip.x, p.hip.y - p.knee.y);
    case 'shank':
      return Math.atan2(p.knee.x - p.ankle.x, p.ankle.y - p.knee.y);
    case 'upperArm':
      return Math.atan2(p.elbow.x - p.shoulder.x, p.shoulder.y - p.elbow.y);
    case 'forearm':
      return Math.atan2(p.wrist.x - p.elbow.x, p.elbow.y - p.wrist.y);
    default:
      return 0;
  }
}

/**
 * Главная функция симулятора: возвращает полный кадр биомеханики для фазы.
 */
export function simulateExercise(params: SimulationParams): SimulationFrame {
  const ex = params.exercise;
  const a = normalizeAnthropometry(params.anthropometry);
  const phase = clamp(params.phasePct, 0, 100);
  const eq: EquipmentConfig = { ...(params.equipment ?? {}) };
  if (params.anthropometry && !Number.isFinite(a.bodyWeightKg)) {
    // normalizeAnthropometry гарантирует > 0
  }
  const cycleSec = clamp(params.cycleDurationSec ?? 4.0, 0.5, 20);
  const deltaPhase = 0.5; // % фазы → шаг времени
  const dt = (deltaPhase / 100) * cycleSec;

  const poseM = buildPoseGeometry({
    exercise: ex,
    anthropometry: a,
    phasePct: phase - deltaPhase,
    equipment: eq,
    mobility: params.mobility,
  });
  const pose0 = buildPoseGeometry({
    exercise: ex,
    anthropometry: a,
    phasePct: phase,
    equipment: eq,
    mobility: params.mobility,
  });
  const poseP = buildPoseGeometry({
    exercise: ex,
    anthropometry: a,
    phasePct: phase + deltaPhase,
    equipment: eq,
    mobility: params.mobility,
  });

  const isBodyweight = ex.category === 'bodyweight';
  const massKg =
    typeof params.loadKg === 'number' && Number.isFinite(params.loadKg) && params.loadKg >= 0
      ? params.loadKg
      : isBodyweight
        ? a.bodyWeightKg
        : 100;

  // Производные положения и углов (центральные разности по времени).
  const vel = (m: Vec2, p: Vec2) => ({ x: (p.x - m.x) / (2 * dt), y: (p.y - m.y) / (2 * dt) });
  const acc = (m: Vec2, c: Vec2, p: Vec2) => ({
    x: (p.x - 2 * c.x + m.x) / (dt * dt),
    y: (p.y - 2 * c.y + m.y) / (dt * dt),
  });

  const segmentsBase = buildBodyComSegments(a, {
    ankle: pose0.points.ankle,
    knee: pose0.points.knee,
    hip: pose0.points.hip,
    shoulder: pose0.points.shoulder,
    elbow: pose0.points.elbow,
    wrist: pose0.points.wrist,
    head: pose0.points.head,
    toe: pose0.points.toe,
    heel: pose0.points.heel,
  });
  const minusSegs = buildBodyComSegments(a, {
    ankle: poseM.points.ankle,
    knee: poseM.points.knee,
    hip: poseM.points.hip,
    shoulder: poseM.points.shoulder,
    elbow: poseM.points.elbow,
    wrist: poseM.points.wrist,
    head: poseM.points.head,
    toe: poseM.points.toe,
    heel: poseM.points.heel,
  });
  const plusSegs = buildBodyComSegments(a, {
    ankle: poseP.points.ankle,
    knee: poseP.points.knee,
    hip: poseP.points.hip,
    shoulder: poseP.points.shoulder,
    elbow: poseP.points.elbow,
    wrist: poseP.points.wrist,
    head: poseP.points.head,
    toe: poseP.points.toe,
    heel: poseP.points.heel,
  });
  const masses = segMassesAndInertia(a);

  const segments: SegmentDynamicState[] = segmentsBase.map((s, i) => {
    const info = masses[s.id ?? 'upper_trunk'] ?? { massKg: s.massKg, inertiaKgM2: 0, angleSource: 'trunk' };
    const m = minusSegs[i] ?? s;
    const p = plusSegs[i] ?? s;
    const accel = acc(m.com, s.com, p.com);
    const angM = segAngle(poseM, info.angleSource);
    const ang0 = segAngle(pose0, info.angleSource);
    const angP = segAngle(poseP, info.angleSource);
    // unwrap ближайших углов
    const wrap = (v: number, ref: number) => {
      let x = v;
      while (x - ref > Math.PI) x -= 2 * Math.PI;
      while (x - ref < -Math.PI) x += 2 * Math.PI;
      return x;
    };
    const aM = wrap(angM, ang0);
    const aP = wrap(angP, ang0);
    const alpha = (aP - 2 * ang0 + aM) / (dt * dt);
    return {
      id: s.id ?? 'segment',
      massKg: info.massKg,
      comX: s.com.x,
      comY: s.com.y,
      accelX: accel.x,
      accelY: accel.y,
      angleRad: ang0,
      alphaRad: alpha,
      inertiaKgM2: info.inertiaKgM2,
      distalOf: null,
    };
  });

  // Снаряд и вектор силы (свободный вес / трос / рычаг).
  const barM = poseM.points.bar;
  const bar0 = pose0.points.bar;
  const barP = poseP.points.bar;
  const barV = vel(barM, barP);
  const barA = acc(barM, bar0, barP);
  const loadType = ex.load_source.type;
  let forceDirection: Vec2 = { x: 0, y: -1 };
  let accelAlong: number | undefined;
  const guideAngleDeg = ex.kinematic_model.guideAngleDeg;
  if (typeof guideAngleDeg === 'number' && Number.isFinite(guideAngleDeg)) {
    // Кастомный тренажёр с направляющими/рычагом под углом θ: тяга идёт вверх-вперёд
    // вдоль направляющей (атлет толкает вверх-вперёд, сопротивление — вниз-назад).
    const rad = (clamp(guideAngleDeg, 0, 90) * Math.PI) / 180;
    forceDirection = { x: Math.cos(rad), y: Math.sin(rad) };
    accelAlong = barA.x * forceDirection.x + barA.y * forceDirection.y;
  } else if (loadType === 'CABLE_PULLEY' || loadType === 'LEVER_MACHINE') {
    const originCm =
      params.pulleyOriginCm ??
      (ex.load_source.pulley_origin_cm
        ? { x: ex.load_source.pulley_origin_cm.x, y: ex.load_source.pulley_origin_cm.y }
        : { x: 0, y: 210 });
    const ox = originCm.x / 100;
    const oy = originCm.y / 100;
    const dx = ox - bar0.x;
    const dy = oy - bar0.y;
    const len = Math.hypot(dx, dy) || 1;
    forceDirection = { x: dx / len, y: dy / len };
    accelAlong = barA.x * forceDirection.x + barA.y * forceDirection.y;
  }

  const lumPos = pose0.points.lumbar;
  const dynamics = computeInverseDynamics({
    anthropometry: a,
    joints: {
      ANKLE: pose0.points.ankle,
      KNEE: pose0.points.knee,
      HIP: pose0.points.hip,
      LUMBAR_L4_L5: lumPos,
    },
    segments,
    bar: {
      massKg,
      x: bar0.x,
      y: bar0.y,
      accelX: barA.x,
      accelY: barA.y,
      forceDirection,
      accelAlong,
    },
    trunkAngleToHorizontalDeg: pose0.angles.trunkToHorizontalDeg,
    kneeFlexionDeg: 180 - pose0.angles.kneeDeg,
    equipment: eq,
  });

  const angularVel: Partial<Record<JointKey, number>> = {
    KNEE: radToDeg((poseP.angles.kneeDeg - poseM.angles.kneeDeg) / (2 * dt)),
    HIP: radToDeg((poseP.angles.hipDeg - poseM.angles.hipDeg) / (2 * dt)),
    ANKLE: radToDeg((poseP.angles.ankleDeg - poseM.angles.ankleDeg) / (2 * dt)),
    SHOULDER: radToDeg((poseP.angles.shoulderDeg - poseM.angles.shoulderDeg) / (2 * dt)),
    ELBOW: radToDeg((poseP.angles.elbowDeg - poseM.angles.elbowDeg) / (2 * dt)),
  };

  const jointMomentsNm: Partial<Record<JointKey, number>> = {
    KNEE: dynamics.joints.KNEE.momentNm,
    HIP: dynamics.joints.HIP.momentNm,
    ANKLE: dynamics.joints.ANKLE.momentNm,
    LUMBAR_L4_L5: dynamics.l4l5.momentNm,
    SHOULDER: 0,
    ELBOW: 0,
  };
  // Для жимов/тяг верхней части тела добавляем момент плеча/локтя от снаряда (упрощённо, но геометрически:
  // M = F_load × плечо от сустава до грифа; для HANDS-привязки).
  if (ex.kinematic_model.barAttach === 'HANDS') {
    const loadN = massKg * (GRAVITY + Math.abs(barA.y));
    const shoulderArm = Math.abs(bar0.x - pose0.points.shoulder.x);
    const elbowArm = Math.abs(bar0.x - pose0.points.elbow.x);
    jointMomentsNm.SHOULDER = loadN * shoulderArm;
    jointMomentsNm.ELBOW = loadN * elbowArm;
    // отражение в dynamics для UI
    dynamics.joints.ANKLE = dynamics.joints.ANKLE; // без изменений
  }

  const activations = computeMuscleActivations({
    config: ex,
    jointMomentsNm,
    jointAnglesDeg: {
      KNEE: pose0.angles.kneeDeg,
      HIP: pose0.angles.hipDeg,
      ANKLE: pose0.angles.ankleDeg,
      SHOULDER: pose0.angles.shoulderDeg,
      ELBOW: pose0.angles.elbowDeg,
      LUMBAR_L4_L5: pose0.angles.lumbarDeg,
    },
    geometry: {
      stanceWidth: eq.stanceWidth,
      footFlareDeg: eq.footFlareDeg,
      gripWidthCm: eq.gripWidthCm,
      benchInclineDeg: eq.benchInclineDeg,
      forearmRotation: eq.forearmRotation,
      barPosition: eq.barPosition,
      heelElevationCm: eq.heelElevationCm,
    },
    angularVelocitiesDegPerSec: angularVel,
    bundleFilter: params.targetBundleIds,
  });

  const heatmap: Record<string, { activation: number; color: string; mode: MuscleMode }> = {};
  for (const [id, b] of Object.entries(activations.bundles)) {
    heatmap[id] = { activation: b.activation, color: heatmapColor(b.activation), mode: b.mode };
  }

  const comSegments: ComSegment[] = segmentsBase.map((s) => ({ id: s.id, massKg: s.massKg, com: s.com }));
  const comBody = computeCenterOfMass(comSegments);
  const comTotal = computeCenterOfMass(comSegments, { massKg, x: bar0.x, y: bar0.y });
  const midFootX = (pose0.footSupport.heelX + pose0.footSupport.toeX) / 2;
  const footLen = Math.max(0.12, pose0.footSupport.toeX - pose0.footSupport.heelX);
  const copX = clamp(comTotal.x, pose0.footSupport.heelX, pose0.footSupport.toeX);
  const along = (copX - pose0.footSupport.heelX) / footLen;
  // Нагрузка на пятку/носок — линейное распределение по рычагу стопы.
  const heelLoad = clamp((1 - along) * 100, 0, 100);

  const pointsCm: Record<string, { x: number; y: number }> = {};
  for (const [k, v] of Object.entries(pose0.points)) pointsCm[k] = { x: v.x * 100, y: v.y * 100 };
  pointsCm.heel = { x: pose0.footSupport.heelX * 100, y: 0 };
  pointsCm.toe = { x: pose0.footSupport.toeX * 100, y: 0 };
  pointsCm.comTotal = { x: comTotal.x * 100, y: comTotal.y * 100 };
  pointsCm.cop = { x: copX * 100, y: 0 };

  const tSec = (phase / 100) * cycleSec;
  const stanceM = eq.stanceWidth === 'WIDE' ? 0.56 : eq.stanceWidth === 'NARROW' ? 0.24 : (a.hipWidthCm ?? 34) / 100;
  const sixPoint = computeSixPointFootCop({
    alongFoot01: along,
    leftLoadPct: 50,
    footFlareDeg: eq.footFlareDeg ?? 15,
    stanceWidthM: stanceM,
    heelLiftCm: eq.heelElevationCm ?? 0,
  });
  return {
    phasePct: phase,
    tSec,
    pose: pose0,
    pointsCm,
    segments,
    dynamics,
    activations,
    heatmap,
    com: {
      x: comTotal.x,
      y: comTotal.y,
      bodyX: comBody.x,
      bodyY: comBody.y,
      totalMassKg: comTotal.totalMassKg,
      offsetFromFootMidCm: (comTotal.x - midFootX) * 100,
    },
    cop: {
      xCm: copX * 100,
      alongFootPct: along * 100,
      heelLoadPct: heelLoad,
      toeLoadPct: 100 - heelLoad,
      sixPoint,
    },
    bar: {
      massKg,
      x: bar0.x,
      y: bar0.y,
      vx: barV.x,
      vy: barV.y,
      ax: barA.x,
      ay: barA.y,
      heightCm: bar0.y * 100,
      driftCm: pose0.barDriftCm,
      forceDirection,
    },
    loadSourceType: loadType,
  };
}

export interface MusclePeakSummary {
  bundleId: string;
  peakActivation: number;
  peakPhasePct: number;
  peakAngleDeg: number;
  modeAtPeak: MuscleMode;
  meanActivation: number;
  /** Средняя относительная доля вклада пучка за повторение (%, Σ = 100.0 ± 0.1; ТЗ §6.3). */
  relativeSharePct: number;
  /** Время работы выше порога (сек), Effective TUT. */
  effectiveTutSec: number;
  /** Доля времени в глубоком растяжении (нормированная длина > 1.15). */
  stretchTimeSec: number;
}

export interface BottomToTopRomZones {
  /** Нижняя треть амплитуды (0–33% от нижней точки, Σ = 100.0 ± 0.1). */
  bottom: Record<string, number>;
  /** Средняя треть амплитуды (34–66%, Σ = 100.0 ± 0.1). */
  mid: Record<string, number>;
  /** Верхняя треть амплитуды (67–100% у локаута, Σ = 100.0 ± 0.1). */
  top: Record<string, number>;
}

export interface BottomToTopCurvePoint {
  /** Позиция по амплитуде Bottom (0%) → Top (100%). */
  romPct: number;
  phasePct: number;
  sharesPct: Record<string, number>;
  activationsPct: Record<string, number>;
  resistanceNm: number;
  normLengthByBundle: Record<string, number>;
}

export interface BottomToTopProfile {
  zones: BottomToTopRomZones;
  romCurvePoints: BottomToTopCurvePoint[];
  rankedMuscles: MuscleLoadRankingRow[];
  totalSharePct: number;
}

export interface SimulationCurve {
  frames: SimulationFrame[];
  muscleSummaries: Record<string, MusclePeakSummary>;
  /** Итоговые относительные доли вклада пучков за повторение (%, Σ = 100.0 ± 0.1). */
  relativeSharesPct: Record<string, number>;
  /** Профиль нагрузки по зонам ROM Bottom → Mid → Top и ранжирование пучков (ТЗ §6.3). */
  bottomToTopProfile: BottomToTopProfile;
  peakKneeMomentNm: number;
  peakHipMomentNm: number;
  peakL4l5MomentNm: number;
  peakL4l5ShearN: number;
  peakCompressionN: number;
  peakPfjN: number;
  meanBarDriftCm: number;
  barDriftMaxCm: number;
  romCm: number;
  peakBarVelocityMps: number;
  eccentricDurationSec: number;
  concentricDurationSec: number;
  peakActivation: { bundleId: string; activation: number; phasePct: number; angleDeg: number } | null;
}

/**
 * Детерминированная 6-точечная модель центра давления стоп (ТЗ §6.2):
 * пятка + 1-я плюсневая (медиально) + 5-я плюсневая (латерально) для левой и правой стопы.
 * Сумма всех 6 долей = 100.0%.
 */
export function computeSixPointFootCop(opts: {
  alongFoot01: number;
  leftLoadPct?: number;
  kneeValgusDeg?: number;
  footFlareDeg?: number;
  stanceWidthM?: number;
  heelLiftCm?: number;
}): FootCop6Point {
  const along = clamp(Number.isFinite(opts.alongFoot01) ? opts.alongFoot01 : 0.5, 0, 1);
  const leftFrac = clamp(Number.isFinite(opts.leftLoadPct) ? (opts.leftLoadPct as number) / 100 : 0.5, 0.2, 0.8);
  const rightFrac = 1 - leftFrac;
  const valgus = Number.isFinite(opts.kneeValgusDeg) ? (opts.kneeValgusDeg as number) : 0;
  const heelLift = Math.max(0, Number.isFinite(opts.heelLiftCm) ? (opts.heelLiftCm as number) : 0);
  const flare = Number.isFinite(opts.footFlareDeg) ? (opts.footFlareDeg as number) : 15;
  const halfStance = clamp(Number.isFinite(opts.stanceWidthM) ? (opts.stanceWidthM as number) / 2 : 0.17, 0.1, 0.45);

  // Отрыв пятки переносит давление вперёд на плюсневые кости.
  const effAlong = clamp(along + Math.min(0.45, heelLift * 0.12), 0, 1);
  const heelShare = clamp(1 - effAlong, 0.02, 0.96);
  const forefootShare = 1 - heelShare;

  // Вальгус колена и широкий разворот носков смещают нагрузку медиально (на 1-ю плюсневую → пронация).
  const medialBias = clamp(0.55 + valgus * 0.025 + Math.max(0, flare - 25) * 0.003, 0.2, 0.88);
  const meta1Share = forefootShare * medialBias;
  const meta5Share = forefootShare * (1 - medialBias);

  const raw = {
    heelLeftPct: Math.round(leftFrac * heelShare * 1000) / 10,
    meta1LeftPct: Math.round(leftFrac * meta1Share * 1000) / 10,
    meta5LeftPct: Math.round(leftFrac * meta5Share * 1000) / 10,
    heelRightPct: Math.round(rightFrac * heelShare * 1000) / 10,
    meta1RightPct: Math.round(rightFrac * meta1Share * 1000) / 10,
    meta5RightPct: Math.round(rightFrac * meta5Share * 1000) / 10,
  };
  const sum =
    raw.heelLeftPct + raw.meta1LeftPct + raw.meta5LeftPct + raw.heelRightPct + raw.meta1RightPct + raw.meta5RightPct;
  const res = Math.round((100 - sum) * 10) / 10;
  if (Math.abs(res) >= 0.05) {
    raw.meta1LeftPct = Math.round((raw.meta1LeftPct + res) * 10) / 10;
  }

  const pronationIndex = Math.round(clamp((medialBias - 0.55) * 240, -100, 100));
  const anklePronationDeg = Math.round(Math.max(0, valgus * 0.75 + Math.max(0, medialBias - 0.55) * 18) * 10) / 10;
  let balanceStatus: FootCop6Point['balanceStatus'] = 'NEUTRAL';
  if (effAlong > 0.8) balanceStatus = 'TOE_DIVE';
  else if (effAlong < 0.22) balanceStatus = 'HEEL_HEAVY';
  else if (anklePronationDeg > 8 || pronationIndex > 25) balanceStatus = 'PRONATED';
  else if (pronationIndex < -25) balanceStatus = 'SUPINATED';

  return {
    ...raw,
    pronationIndex,
    anklePronationDeg,
    balanceStatus,
    weights01: {
      heelL: Math.round(raw.heelLeftPct * 10) / 1000,
      heelR: Math.round(raw.heelRightPct * 10) / 1000,
      meta1L: Math.round(raw.meta1LeftPct * 10) / 1000,
      meta1R: Math.round(raw.meta1RightPct * 10) / 1000,
      meta5L: Math.round(raw.meta5LeftPct * 10) / 1000,
      meta5R: Math.round(raw.meta5RightPct * 10) / 1000,
    },
    pointsM: {
      heelL: { x: round2(-halfStance), z: -0.06, loadPct: raw.heelLeftPct },
      meta1L: { x: round2(-halfStance + 0.035), z: 0.14, loadPct: raw.meta1LeftPct },
      meta5L: { x: round2(-halfStance - 0.04), z: 0.12, loadPct: raw.meta5LeftPct },
      heelR: { x: round2(halfStance), z: -0.06, loadPct: raw.heelRightPct },
      meta1R: { x: round2(halfStance - 0.035), z: 0.14, loadPct: raw.meta1RightPct },
      meta5R: { x: round2(halfStance + 0.04), z: 0.12, loadPct: raw.meta5RightPct },
    },
  };
}

function normalizeZoneSharesMap(sums: Map<string, number>, count: number): Record<string, number> {
  if (count <= 0 || sums.size === 0) return {};
  const avg: Array<[string, number]> = [];
  let total = 0;
  for (const [id, sum] of sums) {
    const v = sum / count;
    if (v > 0) {
      avg.push([id, v]);
      total += v;
    }
  }
  if (total <= 1e-9) return {};
  const out: Record<string, number> = {};
  let sumPct = 0;
  let topId = avg[0][0];
  let topVal = -1;
  for (const [id, v] of avg) {
    const pct = Math.round((v / total) * 1000) / 10;
    out[id] = pct;
    sumPct += pct;
    if (v > topVal || (v === topVal && id < topId)) {
      topVal = v;
      topId = id;
    }
  }
  const residual = Math.round((100 - sumPct) * 10) / 10;
  if (Math.abs(residual) >= 0.05 && topId in out) {
    out[topId] = Math.round((out[topId] + residual) * 10) / 10;
  }
  return out;
}

/** Прогон всей амплитуды упражнения (шаг по умолчанию 2%) с агрегатами для UI/оценки. */
export function simulateExerciseCurve(
  params: Omit<SimulationParams, 'phasePct'> & { stepPct?: number },
): SimulationCurve {
  const step = clamp(params.stepPct ?? 2, 0.5, 10);
  const frames: SimulationFrame[] = [];
  for (let p = 0; p <= 100 + 1e-9; p += step) {
    frames.push(simulateExercise({ ...params, phasePct: Math.min(100, p) }));
  }
  const cycleSec = clamp(params.cycleDurationSec ?? 4.0, 0.5, 20);
  const dtFrame = (step / 100) * cycleSec;

  const summaries: Record<string, MusclePeakSummary> = {};
  const meanContribById: Record<string, number> = {};
  const ids = new Set<string>();
  for (const f of frames) for (const id of Object.keys(f.activations.bundles)) ids.add(id);
  for (const id of ids) {
    let peak = 0;
    let peakPhase = 0;
    let peakAngle = 0;
    let peakMode: MuscleMode = 'ISOMETRIC';
    let sum = 0;
    let contribSum = 0;
    let count = 0;
    let tut = 0;
    let stretch = 0;
    for (const f of frames) {
      const b = f.activations.bundles[id];
      if (!b) continue;
      sum += b.activation;
      contribSum += b.contributionNm;
      count++;
      if (b.activation > 0.02) tut += dtFrame;
      // Глубокое растяжение: нормированная длина > 1.15 (порог ~70% по ТЗ интерпретируется через FL-кривую).
      if (b.normLength > 1.15) stretch += dtFrame;
      if (b.activation > peak) {
        peak = b.activation;
        peakPhase = f.phasePct;
        peakAngle = b.primaryAngleDeg;
        peakMode = b.mode;
      }
    }
    meanContribById[id] = count ? contribSum / count : 0;
    summaries[id] = {
      bundleId: id,
      peakActivation: peak,
      peakPhasePct: peakPhase,
      peakAngleDeg: peakAngle,
      modeAtPeak: peakMode,
      meanActivation: count ? sum / count : 0,
      relativeSharePct: 0,
      effectiveTutSec: tut,
      stretchTimeSec: stretch,
    };
  }

  // Итоговые относительные доли вклада пучков за повторение (Σ = 100.0% ± 0.1).
  const relativeSharesPct = computeRelativeSharePct(
    Object.fromEntries(
      Object.values(summaries).map((s) => [
        s.bundleId,
        { bundleId: s.bundleId, activation: s.meanActivation, contributionNm: meanContribById[s.bundleId] ?? 0 },
      ]),
    ),
  );
  for (const [id, s] of Object.entries(summaries)) {
    s.relativeSharePct = relativeSharesPct[id] ?? 0;
  }

  // Профиль Bottom (0–33%) / Mid (34–66%) / Top (67–100%) по глубине ROM от нижней точки (phase=50%).
  const zoneSums = {
    bottom: new Map<string, number>(),
    mid: new Map<string, number>(),
    top: new Map<string, number>(),
  };
  const zoneCounts = { bottom: 0, mid: 0, top: 0 };
  const romCurvePoints: BottomToTopCurvePoint[] = [];
  for (const f of frames) {
    const romPct = Math.round(clamp(Math.abs(f.phasePct - 50) * 2, 0, 100) * 10) / 10;
    const bucket: 'bottom' | 'mid' | 'top' = romPct <= 33 ? 'bottom' : romPct <= 66 ? 'mid' : 'top';
    zoneCounts[bucket] += 1;
    const sharesPct: Record<string, number> = {};
    const activationsPct: Record<string, number> = {};
    const normLengthByBundle: Record<string, number> = {};
    for (const [id, b] of Object.entries(f.activations.bundles)) {
      sharesPct[id] = b.relativeSharePct;
      activationsPct[id] = Math.round(b.activation * 1000) / 10;
      normLengthByBundle[id] = round2(b.normLength);
      zoneSums[bucket].set(id, (zoneSums[bucket].get(id) ?? 0) + b.relativeSharePct);
    }
    // Кривая Bottom → Top строится по концентрической ветке (phasePct 50..100).
    if (f.phasePct >= 50 - 1e-6) {
      const resistanceNm = Math.max(
        f.dynamics.joints.KNEE.momentNm,
        f.dynamics.joints.HIP.momentNm,
        f.dynamics.l4l5.momentNm,
        ...Object.values(f.activations.bundles).map((b) => b.contributionNm),
      );
      romCurvePoints.push({
        romPct,
        phasePct: f.phasePct,
        sharesPct,
        activationsPct,
        resistanceNm: Math.round(resistanceNm * 10) / 10,
        normLengthByBundle,
      });
    }
  }
  romCurvePoints.sort((a, b) => a.romPct - b.romPct);
  const zones: BottomToTopRomZones = {
    bottom: normalizeZoneSharesMap(zoneSums.bottom, zoneCounts.bottom),
    mid: normalizeZoneSharesMap(zoneSums.mid, zoneCounts.mid),
    top: normalizeZoneSharesMap(zoneSums.top, zoneCounts.top),
  };
  const rankedMuscles: MuscleLoadRankingRow[] = Object.values(summaries)
    .map((s) => {
      const def = getBundleDef(s.bundleId);
      return {
        bundleId: s.bundleId,
        nameRu: def?.nameRu ?? s.bundleId,
        nameLatin: def?.nameLatin ?? s.bundleId,
        groupId: def?.groupId ?? 'other',
        relativeSharePct: s.relativeSharePct,
        peakActivationPct: Math.round(s.peakActivation * 1000) / 10,
        meanActivationPct: Math.round(s.meanActivation * 1000) / 10,
        peakAngleDeg: Math.round(s.peakAngleDeg),
        peakPhasePct: Math.round(s.peakPhasePct),
        bottomSharePct: zones.bottom[s.bundleId] ?? 0,
        midSharePct: zones.mid[s.bundleId] ?? 0,
        topSharePct: zones.top[s.bundleId] ?? 0,
        contributionNm: Math.round((meanContribById[s.bundleId] ?? 0) * 10) / 10,
        color: heatmapColor(s.peakActivation),
      };
    })
    .sort(
      (a, b) =>
        b.relativeSharePct - a.relativeSharePct ||
        b.peakActivationPct - a.peakActivationPct ||
        (a.bundleId < b.bundleId ? -1 : 1),
    );
  const totalSharePct = Math.round(rankedMuscles.reduce((acc, r) => acc + r.relativeSharePct, 0) * 10) / 10;
  const bottomToTopProfile: BottomToTopProfile = {
    zones,
    romCurvePoints,
    rankedMuscles,
    totalSharePct,
  };

  let peakKnee = 0,
    peakHip = 0,
    peakL4 = 0,
    peakShear = 0,
    peakComp = 0,
    peakPfj = 0,
    maxDrift = 0,
    peakVel = 0;
  let driftSum = 0;
  let minBarY = Infinity,
    maxBarY = -Infinity;
  let peakActivation: SimulationCurve['peakActivation'] = null;
  for (const f of frames) {
    peakKnee = Math.max(peakKnee, f.dynamics.joints.KNEE.momentNm);
    peakHip = Math.max(peakHip, f.dynamics.joints.HIP.momentNm);
    peakL4 = Math.max(peakL4, f.dynamics.l4l5.momentNm);
    peakShear = Math.max(peakShear, f.dynamics.l4l5.shearN);
    peakComp = Math.max(peakComp, f.dynamics.l4l5.compressionN);
    peakPfj = Math.max(peakPfj, f.dynamics.knee.pfjN);
    maxDrift = Math.max(maxDrift, Math.abs(f.bar.driftCm));
    driftSum += Math.abs(f.bar.driftCm);
    peakVel = Math.max(peakVel, Math.abs(f.bar.vy));
    minBarY = Math.min(minBarY, f.bar.heightCm);
    maxBarY = Math.max(maxBarY, f.bar.heightCm);
    for (const b of Object.values(f.activations.bundles)) {
      if (!peakActivation || b.activation > peakActivation.activation) {
        peakActivation = {
          bundleId: b.bundleId,
          activation: b.activation,
          phasePct: f.phasePct,
          angleDeg: b.primaryAngleDeg,
        };
      }
    }
  }
  const half = cycleSec / 2;
  return {
    frames,
    muscleSummaries: summaries,
    relativeSharesPct,
    bottomToTopProfile,
    peakKneeMomentNm: peakKnee,
    peakHipMomentNm: peakHip,
    peakL4l5MomentNm: peakL4,
    peakL4l5ShearN: peakShear,
    peakCompressionN: peakComp,
    peakPfjN: peakPfj,
    meanBarDriftCm: driftSum / Math.max(1, frames.length),
    barDriftMaxCm: maxDrift,
    romCm: Number.isFinite(minBarY) ? maxBarY - minBarY : 0,
    peakBarVelocityMps: peakVel,
    eccentricDurationSec: half,
    concentricDurationSec: half,
    peakActivation: peakActivation ?? undefined,
  } as SimulationCurve;
}

/** Траектория грифа по всей амплитуде (см, относительно середины стопы) для «Траектории». */
export function barTrajectoryCm(
  params: Omit<SimulationParams, 'phasePct'> & { stepPct?: number },
): Array<{ xCm: number; yCm: number; driftCm: number; phasePct: number }> {
  const step = clamp(params.stepPct ?? 5, 1, 25);
  const out: Array<{ xCm: number; yCm: number; driftCm: number; phasePct: number }> = [];
  for (let p = 0; p <= 100 + 1e-9; p += step) {
    const pose = buildPoseGeometry({
      exercise: params.exercise,
      anthropometry: params.anthropometry,
      phasePct: Math.min(100, p),
      equipment: params.equipment,
      mobility: params.mobility,
    });
    out.push({
      xCm: round2(pose.points.bar.x * 100),
      yCm: round2(pose.points.bar.y * 100),
      driftCm: round2(pose.barDriftCm),
      phasePct: Math.min(100, p),
    });
  }
  return out;
}

/** Дефолтная антропометрия для симулятора, если профиль пуст. */
export function simulatorAnthropometry(partial?: Partial<Anthropometry> | null): Anthropometry {
  return partial ? normalizeAnthropometry(partial) : defaultAnthropometry({});
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
