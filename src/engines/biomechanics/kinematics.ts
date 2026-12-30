/**
 * kinematics.ts — кинематика человека по 33 точкам MediaPipe, проекция на сагиттальную
 * плоскость, аналитический Two-Bone IK (с pole vectors и ROM Clamping), SLERP-сглаживание
 * кватернионов, аналитический солвер мобильности (высота каблука для целевой глубины).
 */
import type { Anthropometry, MobilityLimits, PoseFrame, PoseLandmark, ScreenSide, Vec2, Vec3 } from './types';
import { segmentLengthM } from './anthropometry';

export const MP = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export const MP_LANDMARK_COUNT = 33;

export const v2 = (x: number, y: number): Vec2 => ({ x, y });
export function dist2(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
export function cross3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
export function scale3(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
export function norm3(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}
export function normalize3(a: Vec3): Vec3 {
  const n = norm3(a) || 1;
  return { x: a.x / n, y: a.y / n, z: a.z / n };
}

export function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}
export function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}
export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}
export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Угол ABC (в точке B) по трём 2D/3D точкам, градусы 0..180. */
export function angleAt(a: Vec2, b: Vec2, c: Vec2): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const n1 = Math.hypot(bax, bay);
  const n2 = Math.hypot(bcx, bcy);
  if (n1 < 1e-9 || n2 < 1e-9) return 0;
  const cos = clamp((bax * bcx + bay * bcy) / (n1 * n2), -1, 1);
  return radToDeg(Math.acos(cos));
}

export function pointFromLandmark(l: PoseLandmark): Vec2 {
  return { x: l.x, y: l.y };
}

export interface JointAngles {
  kneeDeg: number;
  hipDeg: number;
  ankleDeg: number;
  shoulderDeg: number;
  elbowDeg: number;
  wristDeg: number;
  /** Наклон туловища от вертикали (0 — строго вертикально), градусы. */
  trunkFromVerticalDeg: number;
  /** Наклон туловища к горизонтали, градусы (90 — вертикально). */
  trunkToHorizontalDeg: number;
  /** Наклон голени вперёд от вертикали (для дорсифлексии), градусы. */
  shinForwardLeanDeg: number;
  /** Угол плечи–таз–колени (для контроля вальгуса/сгибания ТБС). */
  hipFlexionDeg: number;
  side: ScreenSide;
}

export function getLandmark(landmarks: PoseLandmark[], index: number): PoseLandmark | null {
  const l = landmarks?.[index];
  if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return null;
  return l;
}

/** Углы суставов одной стороны кадра (пиксельные/нормированные координаты MediaPipe; y вниз). */
export function computeJointAngles(
  landmarks: PoseLandmark[],
  side: ScreenSide = 'LEFT',
  pixelSize?: { width: number; height: number },
): JointAngles {
  // Нормализованные landmarks MediaPipe независимы по осям x (ширина) и y (высота):
  // для неквадратного видео углы считаем в пиксельных пропорциях (aspect-corrected).
  if (pixelSize && pixelSize.width > 0 && pixelSize.height > 0) {
    const scaled = landmarks.map((l) => ({
      ...l,
      x: l.x * pixelSize.width,
      y: l.y * pixelSize.height,
    }));
    return computeJointAnglesRaw(scaled, side);
  }
  return computeJointAnglesRaw(landmarks, side);
}

function computeJointAnglesRaw(landmarks: PoseLandmark[], side: ScreenSide = 'LEFT'): JointAngles {
  const L = (i: number) => {
    const p = getLandmark(landmarks, i);
    return p ? pointFromLandmark(p) : null;
  };
  const isL = side === 'LEFT';
  const shoulder = L(isL ? MP.LEFT_SHOULDER : MP.RIGHT_SHOULDER);
  const elbow = L(isL ? MP.LEFT_ELBOW : MP.RIGHT_ELBOW);
  const wrist = L(isL ? MP.LEFT_WRIST : MP.RIGHT_WRIST);
  const hip = L(isL ? MP.LEFT_HIP : MP.RIGHT_HIP);
  const knee = L(isL ? MP.LEFT_KNEE : MP.RIGHT_KNEE);
  const ankle = L(isL ? MP.LEFT_ANKLE : MP.RIGHT_ANKLE);
  const footIndex = L(isL ? MP.LEFT_FOOT_INDEX : MP.RIGHT_FOOT_INDEX);
  const lShoulder = L(MP.LEFT_SHOULDER);
  const rShoulder = L(MP.RIGHT_SHOULDER);
  const lHip = L(MP.LEFT_HIP);
  const rHip = L(MP.RIGHT_HIP);

  const kneeDeg = hip && knee && ankle ? angleAt(hip, knee, ankle) : NaN;
  const hipDeg = shoulder && hip && knee ? angleAt(shoulder, hip, knee) : NaN;
  const hipFlexionDeg = shoulder && hip && knee ? 180 - hipDeg : NaN;
  const ankleDeg = knee && ankle && footIndex ? angleAt(knee, ankle, footIndex) : NaN;
  const shoulderDeg = hip && shoulder && elbow ? angleAt(hip, shoulder, elbow) : NaN;
  const elbowDeg = shoulder && elbow && wrist ? angleAt(shoulder, elbow, wrist) : NaN;
  let wristDeg = NaN;
  if (wrist) {
    const idx = L(isL ? MP.LEFT_INDEX : MP.RIGHT_INDEX) ?? L(isL ? MP.LEFT_PINKY : MP.RIGHT_PINKY);
    if (elbow && idx) wristDeg = angleAt(elbow, wrist, idx);
  }

  let trunkFromVerticalDeg = NaN;
  let trunkToHorizontalDeg = NaN;
  if (lShoulder && rShoulder && lHip && rHip) {
    const midS = { x: (lShoulder.x + rShoulder.x) / 2, y: (lShoulder.y + rShoulder.y) / 2 };
    const midH = { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 };
    // В изображении y вниз, поэтому "вверх" = (0, -1).
    const dx = midS.x - midH.x;
    const dy = midS.y - midH.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      const cos = clamp(dy / len, -1, 1); // проекция на "вверх" (0,-1): cos = -dy/len → угол к вертикали
      const upCos = clamp(-dy / len, -1, 1);
      trunkFromVerticalDeg = radToDeg(Math.acos(upCos));
      trunkToHorizontalDeg = radToDeg(Math.acos(cos));
      // Уточнение знака: угол к горизонтали = 90 - наклон от вертикали.
      trunkToHorizontalDeg = 90 - trunkFromVerticalDeg;
    }
  }

  let shinForwardLeanDeg = NaN;
  if (hip && knee && ankle) {
    // Наклон голени (knee→ankle) к вертикали вверх, в пикселях y вниз: вперёд = к носку (x увеличивается для левой ноги при виде сбоку).
    const dx = ankle.x - knee.x;
    const dy = knee.y - ankle.y; // вниз->вверх
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) shinForwardLeanDeg = radToDeg(Math.acos(clamp(dy / len, -1, 1)));
  }

  return {
    kneeDeg,
    hipDeg,
    ankleDeg,
    shoulderDeg,
    elbowDeg,
    wristDeg,
    trunkFromVerticalDeg,
    trunkToHorizontalDeg,
    shinForwardLeanDeg,
    hipFlexionDeg,
    side,
  };
}

/** Углы суставов по спроецированным на сагиттальную плоскость 3D-точкам (метры, y вверх). */
export function computeAnglesFromSagittalPoints(points: Record<string, Vec2>, side: ScreenSide = 'LEFT'): JointAngles {
  const s = side === 'LEFT' ? 'left' : 'right';
  const shoulder = points[`${s}_shoulder`];
  const elbow = points[`${s}_elbow`];
  const wrist = points[`${s}_wrist`];
  const hip = points[`${s}_hip`];
  const knee = points[`${s}_knee`];
  const ankle = points[`${s}_ankle`];
  const foot = points[`${s}_foot_index`];
  const sw = points[`${s === 'left' ? 'right' : 'left'}_shoulder`];
  const hw = points[`${s === 'left' ? 'right' : 'left'}_hip`];
  const ang = (a?: Vec2, b?: Vec2, c?: Vec2) => (a && b && c ? angleAt(a, b, c) : NaN);
  let trunkFromVerticalDeg = NaN;
  if (shoulder && sw && hip && hw) {
    const midS = { x: (shoulder.x + sw.x) / 2, y: (shoulder.y + sw.y) / 2 };
    const midH = { x: (hip.x + hw.x) / 2, y: (hip.y + hw.y) / 2 };
    const dx = midS.x - midH.x;
    const dy = midS.y - midH.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) trunkFromVerticalDeg = radToDeg(Math.acos(clamp(dy / len, -1, 1)));
  }
  const kneeDeg = ang(hip, knee, ankle);
  const hipDeg = ang(shoulder, hip, knee);
  let shinForwardLeanDeg = NaN;
  if (knee && ankle) {
    const dx = ankle.x - knee.x;
    const dy = knee.y - ankle.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) shinForwardLeanDeg = radToDeg(Math.acos(clamp(dy / len, -1, 1)));
  }
  const hipFlexionDeg = Number.isFinite(hipDeg) ? 180 - hipDeg : NaN;
  return {
    kneeDeg,
    hipDeg,
    ankleDeg: ang(knee, ankle, foot),
    shoulderDeg: ang(hip, shoulder, elbow),
    elbowDeg: ang(shoulder, elbow, wrist),
    wristDeg: NaN,
    trunkFromVerticalDeg,
    trunkToHorizontalDeg: Number.isFinite(trunkFromVerticalDeg) ? 90 - trunkFromVerticalDeg : NaN,
    shinForwardLeanDeg,
    hipFlexionDeg,
    side,
  };
}

/** Углы суставов по world_landmarks (метры, 3D, y вниз у MediaPipe — угол инвариантен к отражению). */
export function computeWorldJointAngles(worldLandmarks: PoseLandmark[], side: ScreenSide = 'LEFT'): JointAngles {
  const isL = side === 'LEFT';
  const idx = {
    shoulder: isL ? MP.LEFT_SHOULDER : MP.RIGHT_SHOULDER,
    elbow: isL ? MP.LEFT_ELBOW : MP.RIGHT_ELBOW,
    wrist: isL ? MP.LEFT_WRIST : MP.RIGHT_WRIST,
    hip: isL ? MP.LEFT_HIP : MP.RIGHT_HIP,
    knee: isL ? MP.LEFT_KNEE : MP.RIGHT_KNEE,
    ankle: isL ? MP.LEFT_ANKLE : MP.RIGHT_ANKLE,
    foot: isL ? MP.LEFT_FOOT_INDEX : MP.RIGHT_FOOT_INDEX,
  };
  const p3 = (i: number): Vec3 | null => {
    const l = worldLandmarks?.[i];
    return l ? { x: l.x, y: l.y, z: l.z } : null;
  };
  const angle3 = (a: Vec3, b: Vec3, c: Vec3): number => {
    const bax = a.x - b.x,
      bay = a.y - b.y,
      baz = a.z - b.z;
    const bcx = c.x - b.x,
      bcy = c.y - b.y,
      bcz = c.z - b.z;
    const n1 = Math.hypot(bax, bay, baz);
    const n2 = Math.hypot(bcx, bcy, bcz);
    if (n1 < 1e-9 || n2 < 1e-9) return NaN;
    return radToDeg(Math.acos(clamp((bax * bcx + bay * bcy + baz * bcz) / (n1 * n2), -1, 1)));
  };
  const sh = p3(idx.shoulder),
    el = p3(idx.elbow),
    wr = p3(idx.wrist),
    hi = p3(idx.hip),
    kn = p3(idx.knee),
    an = p3(idx.ankle),
    ft = p3(idx.foot);
  const angles: JointAngles = {
    kneeDeg: hi && kn && an ? angle3(hi, kn, an) : NaN,
    hipDeg: sh && hi && kn ? angle3(sh, hi, kn) : NaN,
    ankleDeg: kn && an && ft ? angle3(kn, an, ft) : NaN,
    shoulderDeg: hi && sh && el ? angle3(hi, sh, el) : NaN,
    elbowDeg: sh && el && wr ? angle3(sh, el, wr) : NaN,
    wristDeg: NaN,
    trunkFromVerticalDeg: NaN,
    trunkToHorizontalDeg: NaN,
    shinForwardLeanDeg: NaN,
    hipFlexionDeg: NaN,
    side,
  };
  if (!Number.isNaN(angles.hipDeg)) angles.hipFlexionDeg = 180 - angles.hipDeg;
  const ls = p3(MP.LEFT_SHOULDER),
    rs = p3(MP.RIGHT_SHOULDER),
    lh = p3(MP.LEFT_HIP),
    rh = p3(MP.RIGHT_HIP);
  if (ls && rs && lh && rh) {
    const midS = scale3(add3(ls, rs), 0.5);
    const midH = scale3(add3(lh, rh), 0.5);
    const up = normalize3(sub3(midH, midS)); // world y в MediaPipe направлен вниз, поэтому вверх = hip - shoulder
    const yUp = { x: 0, y: -1, z: 0 };
    const c = clamp(dot3(up, yUp), -1, 1);
    angles.trunkFromVerticalDeg = radToDeg(Math.acos(c));
    angles.trunkToHorizontalDeg = 90 - angles.trunkFromVerticalDeg;
  }
  return angles;
}

export interface SagittalProjection {
  points: Record<string, Vec2>;
  /** Угол между нормалью плоскости тела и осью камеры/сагиттальной осью, градусы. */
  azimuthDeg: number;
  /** Автоматически определённая рабочая сторона профиля. */
  detectedSide: ScreenSide;
  planeNormal: Vec3;
  forwardAxis: Vec3;
  upAxis: Vec3;
}

/**
 * Проецирует 3D world_landmarks MediaPipe на истинную сагиттальную плоскость атлета
 * (ТЗ 5.2 п.5): нормаль плоскости тела по плечам и тазу, поворот, выбор стороны.
 * Возвращает точки в метрах: x — вперёд, y — вверх, начало — середина таза.
 */
export function projectToSagittalPlane(
  worldLandmarks: PoseLandmark[],
  opts?: { cameraAzimuthDeg?: number; side?: ScreenSide },
): SagittalProjection {
  const p = (i: number): Vec3 => {
    const l = worldLandmarks?.[i] ?? { x: 0, y: 0, z: 0, visibility: 0 };
    return { x: l.x, y: l.y, z: l.z };
  };
  const ls = p(MP.LEFT_SHOULDER),
    rs = p(MP.RIGHT_SHOULDER),
    lh = p(MP.LEFT_HIP),
    rh = p(MP.RIGHT_HIP);
  const midHip = scale3(add3(lh, rh), 0.5);
  // MediaPipe world: y вниз. Переводим в математическую систему y вверх: (x, -y, z).
  const flip = (v: Vec3): Vec3 => ({ x: v.x, y: -v.y, z: v.z });
  // Глобальная вертикаль (не ось туловища!): иначе trunkFromVerticalDeg в проекции
  // всегда был бы ~0 и терялся наклон корпуса (Butt Wink / Good Morning).
  const upRaw = normalize3({ x: 0, y: 1, z: 0 });
  const lateral = normalize3(sub3(flip(rs), flip(ls)));
  // Ортогонализуем боковую ось к вертикали.
  const lateralOrtho = normalize3(sub3(lateral, scale3(upRaw, dot3(lateral, upRaw))));
  // Вектор "вперёд" — из вертикали и боковой оси; ориентируем по направлению стоп (носок впереди).
  let forward = normalize3(cross3(lateralOrtho, upRaw));
  if (norm3(forward) < 1e-6) forward = { x: 0, y: 0, z: 1 };
  const footDir = sub3(flip(p(MP.LEFT_FOOT_INDEX)), flip(p(MP.LEFT_ANKLE)));
  const footDirR = sub3(flip(p(MP.RIGHT_FOOT_INDEX)), flip(p(MP.RIGHT_ANKLE)));
  const avgFoot = scale3(add3(footDir, footDirR), 0.5);
  if (dot3(forward, avgFoot) < 0) forward = scale3(forward, -1);

  const origin = flip(midHip);
  const names: Record<string, number> = {
    nose: MP.NOSE,
    left_shoulder: MP.LEFT_SHOULDER,
    right_shoulder: MP.RIGHT_SHOULDER,
    left_elbow: MP.LEFT_ELBOW,
    right_elbow: MP.RIGHT_ELBOW,
    left_wrist: MP.LEFT_WRIST,
    right_wrist: MP.RIGHT_WRIST,
    left_hip: MP.LEFT_HIP,
    right_hip: MP.RIGHT_HIP,
    left_knee: MP.LEFT_KNEE,
    right_knee: MP.RIGHT_KNEE,
    left_ankle: MP.LEFT_ANKLE,
    right_ankle: MP.RIGHT_ANKLE,
    left_heel: MP.LEFT_HEEL,
    right_heel: MP.RIGHT_HEEL,
    left_foot_index: MP.LEFT_FOOT_INDEX,
    right_foot_index: MP.RIGHT_FOOT_INDEX,
  };
  const points: Record<string, Vec2> = {};
  for (const [name, idx] of Object.entries(names)) {
    const v = flip(p(idx));
    const rel = sub3(v, origin);
    points[name] = { x: dot3(rel, forward), y: dot3(rel, upRaw) };
  }
  // Азимут камеры относительно сагиттальной плоскости: 0° — строго сбоку
  // (плечевая ось направлена в глубину кадра, z), 90° — строго спереди (плечи по x).
  const azimuthDeg =
    opts?.cameraAzimuthDeg ??
    radToDeg(Math.atan2(Math.hypot(lateralOrtho.x, lateralOrtho.y), Math.max(1e-6, Math.abs(lateralOrtho.z))));
  // Если пользователь задал сторону — фиксируем; иначе выбираем по видимости.
  let detectedSide: ScreenSide = opts?.side ?? 'LEFT';
  if (!opts?.side) {
    const visL = (worldLandmarks?.[MP.LEFT_HIP]?.visibility ?? 0) + (worldLandmarks?.[MP.LEFT_KNEE]?.visibility ?? 0);
    const visR = (worldLandmarks?.[MP.RIGHT_HIP]?.visibility ?? 0) + (worldLandmarks?.[MP.RIGHT_KNEE]?.visibility ?? 0);
    detectedSide = visL >= visR ? 'LEFT' : 'RIGHT';
  }
  return { points, azimuthDeg, detectedSide, planeNormal: lateralOrtho, forwardAxis: forward, upAxis: upRaw };
}

// ── Двухзвенная IK с pole vector и ROM Clamping ────────────────────────

export interface TwoBoneIKResult {
  joint: Vec3;
  end: Vec3;
  reachable: boolean;
  /** Фактический угол в среднем суставе (включённый), градусы. */
  jointAngleDeg: number;
  clampedAngleDeg: number;
}

/** Аналитический Two-Bone IK в 3D (закон косинусов + плоскость pole vector). */
export function solveTwoBoneIK(
  root: Vec3,
  target: Vec3,
  l1: number,
  l2: number,
  pole: Vec3,
  angleLimitsDeg?: { min: number; max: number },
): TwoBoneIKResult {
  const toTarget = sub3(target, root);
  const rawD = norm3(toTarget);
  const minD = Math.max(1e-4, Math.abs(l1 - l2) + 1e-4);
  const maxD = Math.max(minD, l1 + l2 - 1e-4);
  const d = clamp(rawD, minD, maxD);
  const reachable = rawD <= l1 + l2 + 1e-3;
  const dir = rawD > 1e-9 ? scale3(toTarget, 1 / rawD) : { x: 0, y: 0, z: 1 };
  const end = add3(root, scale3(dir, d));
  // Косинус угла при root между l1 и dir.
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const a = Math.acos(cosA);
  // Ортогональная к dir составляющая pole vector.
  let poleDir = sub3(pole, scale3(dir, dot3(pole, dir)));
  if (norm3(poleDir) < 1e-6) {
    const fallback = Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    poleDir = sub3(fallback, scale3(dir, dot3(fallback, dir)));
  }
  poleDir = normalize3(poleDir);
  const joint = add3(root, add3(scale3(dir, l1 * Math.cos(a)), scale3(poleDir, l1 * Math.sin(a))));
  // Включённый угол в среднем суставе.
  const v1 = sub3(root, joint);
  const v2 = sub3(end, joint);
  const cosJ = clamp(dot3(v1, v2) / (Math.max(1e-9, norm3(v1)) * Math.max(1e-9, norm3(v2))), -1, 1);
  const jointAngleDeg = radToDeg(Math.acos(cosJ));
  const clampedAngleDeg = angleLimitsDeg ? clamp(jointAngleDeg, angleLimitsDeg.min, angleLimitsDeg.max) : jointAngleDeg;
  return { joint, end, reachable, jointAngleDeg, clampedAngleDeg };
}

/** ROM Clamping: ограничивает угол анатомическим диапазоном (без переразгибания). */
export function clampJointAngle(angleDeg: number, minDeg: number, maxDeg: number): number {
  if (!Number.isFinite(angleDeg)) return minDeg;
  return clamp(angleDeg, Math.min(minDeg, maxDeg), Math.max(minDeg, maxDeg));
}

/** Проверка анатомической допустимости угла (не вывернут ли сустав). */
export function isAnatomicalAngle(joint: 'KNEE' | 'ELBOW' | 'HIP' | 'ANKLE' | 'SHOULDER', angleDeg: number): boolean {
  const limits: Record<string, [number, number]> = {
    KNEE: [20, 180],
    ELBOW: [0, 180],
    HIP: [20, 180],
    ANKLE: [45, 180],
    SHOULDER: [0, 200],
  };
  const [lo, hi] = limits[joint] ?? [0, 180];
  return Number.isFinite(angleDeg) && angleDeg >= lo && angleDeg <= hi;
}

// ── Кватернионы ─────────────────────────────────────────────────────────

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

export function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const n = normalize3(axis);
  const half = angleRad / 2;
  const s = Math.sin(half);
  return { x: n.x * s, y: n.y * s, z: n.z * s, w: Math.cos(half) };
}

export function normalizeQuat(q: Quat): Quat {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

/** Умножение кватернионов a * b (сначала b, затем a). */
export function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

/** Сопряжённый (обратный для единичного) кватернион. */
export function conjugateQuat(q: Quat): Quat {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

/**
 * Разложение кватерниона на Swing и Twist относительно продольной оси кости `twistAxis`
 * (алгоритм Dobrowolski / Kalidokit): q = swing * twist.
 * Позволяет ограничивать скручивание (пронация/супинация, аксиальная ротация) независимо от взмаха.
 */
export function decomposeSwingTwist(
  q: Quat,
  twistAxis: Vec3,
): { swing: Quat; twist: Quat; twistAngleDeg: number; swingAngleDeg: number } {
  const qn = normalizeQuat(q);
  const qCanon: Quat = qn.w < 0 ? { x: -qn.x, y: -qn.y, z: -qn.z, w: -qn.w } : qn;
  const axis = normalize3(twistAxis);
  const proj = qCanon.x * axis.x + qCanon.y * axis.y + qCanon.z * axis.z;
  const twistRaw: Quat = { x: axis.x * proj, y: axis.y * proj, z: axis.z * proj, w: qCanon.w };
  const twistNorm = Math.hypot(twistRaw.x, twistRaw.y, twistRaw.z, twistRaw.w);
  const twist: Quat =
    twistNorm > 1e-8
      ? {
          x: twistRaw.x / twistNorm,
          y: twistRaw.y / twistNorm,
          z: twistRaw.z / twistNorm,
          w: twistRaw.w / twistNorm,
        }
      : { ...IDENTITY_QUAT };
  const swing = normalizeQuat(multiplyQuat(qCanon, conjugateQuat(twist)));
  const twistSign = twist.x * axis.x + twist.y * axis.y + twist.z * axis.z >= 0 ? 1 : -1;
  const twistSin = Math.hypot(twist.x, twist.y, twist.z);
  const twistAngleDeg = twistSign * radToDeg(2 * Math.atan2(twistSin, Math.abs(twist.w)));
  const swingSin = Math.hypot(swing.x, swing.y, swing.z);
  const swingAngleDeg = radToDeg(2 * Math.atan2(swingSin, Math.abs(swing.w)));
  return { swing, twist, twistAngleDeg, swingAngleDeg };
}

/** Ограничивает скручивание (twist) вокруг `twistAxis` диапазоном [minDeg, maxDeg]. */
export function clampTwistAngle(q: Quat, twistAxis: Vec3, minDeg: number, maxDeg: number): Quat {
  const lo = Math.min(minDeg, maxDeg);
  const hi = Math.max(minDeg, maxDeg);
  const { swing, twistAngleDeg } = decomposeSwingTwist(q, twistAxis);
  if (twistAngleDeg >= lo && twistAngleDeg <= hi) return normalizeQuat(q);
  const clamped = clamp(twistAngleDeg, lo, hi);
  const clampedTwist = quatFromAxisAngle(twistAxis, degToRad(clamped));
  return normalizeQuat(multiplyQuat(swing, clampedTwist));
}

/** Ограничивает угол взмаха (swing) кости до `maxSwingDeg` с сохранением допустимого twist. */
export function clampSwingAngle(q: Quat, twistAxis: Vec3, maxSwingDeg: number): Quat {
  const limit = clamp(maxSwingDeg, 0, 180);
  const { swing, twist, swingAngleDeg } = decomposeSwingTwist(q, twistAxis);
  if (swingAngleDeg <= limit || swingAngleDeg < 1e-6) return normalizeQuat(q);
  const clampedSwing = slerp(IDENTITY_QUAT, swing, limit / swingAngleDeg);
  return normalizeQuat(multiplyQuat(clampedSwing, twist));
}

/** SLERP между кватернионами (кратчайшая дуга). */
export function slerp(qa: Quat, qb: Quat, t: number): Quat {
  const a = normalizeQuat(qa);
  let b = normalizeQuat(qb);
  let cos = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  if (cos < 0) {
    b = { x: -b.x, y: -b.y, z: -b.z, w: -b.w };
    cos = -cos;
  }
  if (cos > 0.9995) {
    return normalizeQuat({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      w: a.w + (b.w - a.w) * t,
    });
  }
  const theta = Math.acos(clamp(cos, -1, 1));
  const sinT = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / sinT;
  const wb = Math.sin(t * theta) / sinT;
  return {
    x: a.x * wa + b.x * wb,
    y: a.y * wa + b.y * wb,
    z: a.z * wa + b.z * wb,
    w: a.w * wa + b.w * wb,
  };
}

/** Кватернион поворота, переводящий единичный вектор `from` в `to`. */
export function quatFromVectors(from: Vec3, to: Vec3): Quat {
  const f = normalize3(from);
  const t = normalize3(to);
  const d = clamp(dot3(f, t), -1, 1);
  if (d > 0.999999) return { ...IDENTITY_QUAT };
  if (d < -0.999999) {
    const ortho = Math.abs(f.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const axis = normalize3(cross3(f, ortho));
    return quatFromAxisAngle(axis, Math.PI);
  }
  const axis = cross3(f, t);
  const q = { x: axis.x, y: axis.y, z: axis.z, w: 1 + d };
  return normalizeQuat(q);
}

/** Поворачивает вектор кватернионом. */
export function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const qv = { x: q.x, y: q.y, z: q.z };
  const uvv = cross3(qv, v);
  const uuvv = cross3(qv, uvv);
  const t = scale3(uvv, 2);
  return {
    x: v.x + q.w * t.x + uuvv.x * 2,
    y: v.y + q.w * t.y + uuvv.y * 2,
    z: v.z + q.w * t.z + uuvv.z * 2,
  };
}

// ── Retargeting: 33 world_landmarks → кватернионы костей рига ───────────

export interface RetargetBone {
  name: string;
  parent: string | null;
  /** Индексы MediaPipe для направления «от → к». */
  from: number;
  to: number;
  /** Ограничения ROM включённого угла (градусы). */
  rom?: [number, number];
  /** Ось rest-направления в модели. */
  restDir?: Vec3;
}

export const HUMANOID_BONES: RetargetBone[] = [
  { name: 'Hips', parent: null, from: MP.LEFT_HIP, to: MP.RIGHT_HIP, restDir: { x: 1, y: 0, z: 0 } },
  { name: 'Spine', parent: 'Hips', from: MP.LEFT_HIP, to: MP.LEFT_SHOULDER, restDir: { x: 0, y: 1, z: 0 } },
  { name: 'Chest', parent: 'Spine', from: MP.LEFT_SHOULDER, to: MP.RIGHT_SHOULDER, restDir: { x: 1, y: 0, z: 0 } },
  { name: 'Neck', parent: 'Chest', from: MP.NOSE, to: MP.LEFT_SHOULDER, restDir: { x: 0, y: -1, z: 0 } },
  {
    name: 'LeftUpperArm',
    parent: 'Chest',
    from: MP.LEFT_SHOULDER,
    to: MP.LEFT_ELBOW,
    restDir: { x: 0, y: -1, z: 0 },
  },
  {
    name: 'LeftForearm',
    parent: 'LeftUpperArm',
    from: MP.LEFT_ELBOW,
    to: MP.LEFT_WRIST,
    restDir: { x: 0, y: -1, z: 0 },
  },
  {
    name: 'RightUpperArm',
    parent: 'Chest',
    from: MP.RIGHT_SHOULDER,
    to: MP.RIGHT_ELBOW,
    restDir: { x: 0, y: -1, z: 0 },
  },
  {
    name: 'RightForearm',
    parent: 'RightUpperArm',
    from: MP.RIGHT_ELBOW,
    to: MP.RIGHT_WRIST,
    restDir: { x: 0, y: -1, z: 0 },
  },
  { name: 'LeftUpperLeg', parent: 'Hips', from: MP.LEFT_HIP, to: MP.LEFT_KNEE, restDir: { x: 0, y: -1, z: 0 } },
  {
    name: 'LeftLowerLeg',
    parent: 'LeftUpperLeg',
    from: MP.LEFT_KNEE,
    to: MP.LEFT_ANKLE,
    restDir: { x: 0, y: -1, z: 0 },
  },
  {
    name: 'LeftFoot',
    parent: 'LeftLowerLeg',
    from: MP.LEFT_ANKLE,
    to: MP.LEFT_FOOT_INDEX,
    restDir: { x: 0, y: 0, z: 1 },
  },
  { name: 'RightUpperLeg', parent: 'Hips', from: MP.RIGHT_HIP, to: MP.RIGHT_KNEE, restDir: { x: 0, y: -1, z: 0 } },
  {
    name: 'RightLowerLeg',
    parent: 'RightUpperLeg',
    from: MP.RIGHT_KNEE,
    to: MP.RIGHT_ANKLE,
    restDir: { x: 0, y: -1, z: 0 },
  },
  {
    name: 'RightFoot',
    parent: 'RightLowerLeg',
    from: MP.RIGHT_ANKLE,
    to: MP.RIGHT_FOOT_INDEX,
    restDir: { x: 0, y: 0, z: 1 },
  },
];

export interface RetargetOptions {
  /** Предыдущие кватернионы для SLERP-сглаживания (0..1 — коэффициент сглаживания). */
  previous?: Map<string, Quat>;
  smooth?: number;
  romLimits?: Partial<Record<string, [number, number]>>;
  /** Система входных координат: MEDIAPIPE_WORLD (y вниз) или MODEL (y вверх, x латераль, z вперёд). */
  coords?: 'MEDIAPIPE_WORLD' | 'MODEL';
}

/**
 * Переводит world_landmarks MediaPipe (x вправо/вперёд, y вниз, z глубина) в
 * систему 3D-модели (x — латераль, y — вверх, z — вперёд) для ретаргетинга на риг.
 */
export function modelLandmarksFromWorld(worldLandmarks: PoseLandmark[]): PoseLandmark[] {
  const flip = (i: number): Vec3 => {
    const l = worldLandmarks?.[i];
    return { x: l?.x ?? 0, y: -(l?.y ?? 0), z: l?.z ?? 0 };
  };
  const lh = flip(MP.LEFT_HIP);
  const rh = flip(MP.RIGHT_HIP);
  const midHip = scale3(add3(lh, rh), 0.5);
  // Базис тела из самих world_landmarks (как в projectToSagittalPlane): не зависит от
  // ракурса камеры — фронтальное/диагональное видео не даёт поворот модели на 90°.
  const up: Vec3 = { x: 0, y: 1, z: 0 };
  const latRaw = sub3(rh, lh);
  const latProj = sub3(latRaw, scale3(up, dot3(latRaw, up)));
  const lateral = norm3(latProj) > 1e-6 ? normalize3(latProj) : { x: 1, y: 0, z: 0 };
  let forward = cross3(lateral, up);
  forward = norm3(forward) > 1e-6 ? normalize3(forward) : { x: 0, y: 0, z: 1 };
  const footL = flip(MP.LEFT_FOOT_INDEX);
  const footR = flip(MP.RIGHT_FOOT_INDEX);
  const ankL = flip(MP.LEFT_ANKLE);
  const ankR = flip(MP.RIGHT_ANKLE);
  const footDir = sub3(scale3(add3(footL, footR), 0.5), scale3(add3(ankL, ankR), 0.5));
  if (norm3(footDir) > 1e-6 && dot3(forward, footDir) < 0) forward = scale3(forward, -1);
  const out: PoseLandmark[] = [];
  for (let i = 0; i < 33; i++) {
    const l = worldLandmarks?.[i];
    if (!l) {
      out.push({ x: 0, y: 0, z: 0, visibility: 0, presence: 0 });
      continue;
    }
    const v = flip(i);
    const rel = sub3(v, midHip);
    out.push({
      x: dot3(rel, lateral),
      y: dot3(rel, up),
      z: dot3(rel, forward),
      visibility: l.visibility ?? 1,
      presence: l.presence ?? l.visibility ?? 1,
    });
  }
  return out;
}

/** Смещение корня рига (таз) в координатах модели по реальным world_landmarks (ступни на полу). */
export function estimateRootOffsetModel(
  modelLandmarks: PoseLandmark[],
  anthropometry: Anthropometry,
  prev?: Vec3 | null,
  smooth = 0.35,
): Vec3 {
  const al = modelLandmarks?.[MP.LEFT_ANKLE];
  const ar = modelLandmarks?.[MP.RIGHT_ANKLE];
  if (!al || !ar || !Number.isFinite(al.x) || !Number.isFinite(ar.x)) return prev ?? { x: 0, y: 0, z: 0 };
  const avgX = (al.x + ar.x) / 2;
  const avgY = (al.y + ar.y) / 2;
  const avgZ = (al.z + ar.z) / 2;
  // Рест: таз модели на 0.98 м, лодыжки на 0.075 м над полом.
  const restHipY = 0.98;
  const ankleFloor = 0.075;
  const raw: Vec3 = {
    x: clamp(-avgX, -0.6, 0.6),
    y: clamp(ankleFloor - restHipY - avgY, -0.9, 0.5),
    z: clamp(-avgZ, -0.9, 0.9),
  };
  if (!prev) return raw;
  return {
    x: lerp(prev.x, raw.x, smooth),
    y: lerp(prev.y, raw.y, smooth),
    z: lerp(prev.z, raw.z, smooth),
  };
}

export interface JointRomClampRule {
  maxSwingDeg: number;
  twistMinDeg: number;
  twistMaxDeg: number;
  twistAxis: Vec3;
}

/**
 * Анатомические пределы swing/twist для всех костей Humanoid-рига (Kalidokit-класс):
 * предотвращают противоестественное выворачивание/перекручивание костей на шумном видео.
 */
export const ANATOMICAL_BONE_ROM_LIMITS: Readonly<Record<string, JointRomClampRule>> = {
  Hips: { maxSwingDeg: 65, twistMinDeg: -45, twistMaxDeg: 45, twistAxis: { x: 0, y: 1, z: 0 } },
  Spine: { maxSwingDeg: 85, twistMinDeg: -40, twistMaxDeg: 40, twistAxis: { x: 0, y: 1, z: 0 } },
  Chest: { maxSwingDeg: 60, twistMinDeg: -45, twistMaxDeg: 45, twistAxis: { x: 0, y: 1, z: 0 } },
  Neck: { maxSwingDeg: 65, twistMinDeg: -70, twistMaxDeg: 70, twistAxis: { x: 0, y: 1, z: 0 } },
  LeftUpperArm: { maxSwingDeg: 175, twistMinDeg: -85, twistMaxDeg: 95, twistAxis: { x: 0, y: -1, z: 0 } },
  RightUpperArm: { maxSwingDeg: 175, twistMinDeg: -95, twistMaxDeg: 85, twistAxis: { x: 0, y: -1, z: 0 } },
  LeftForearm: { maxSwingDeg: 165, twistMinDeg: -85, twistMaxDeg: 85, twistAxis: { x: 0, y: -1, z: 0 } },
  RightForearm: { maxSwingDeg: 165, twistMinDeg: -85, twistMaxDeg: 85, twistAxis: { x: 0, y: -1, z: 0 } },
  LeftUpperLeg: { maxSwingDeg: 145, twistMinDeg: -45, twistMaxDeg: 50, twistAxis: { x: 0, y: -1, z: 0 } },
  RightUpperLeg: { maxSwingDeg: 145, twistMinDeg: -50, twistMaxDeg: 45, twistAxis: { x: 0, y: -1, z: 0 } },
  LeftLowerLeg: { maxSwingDeg: 160, twistMinDeg: -25, twistMaxDeg: 25, twistAxis: { x: 0, y: -1, z: 0 } },
  RightLowerLeg: { maxSwingDeg: 160, twistMinDeg: -25, twistMaxDeg: 25, twistAxis: { x: 0, y: -1, z: 0 } },
  LeftFoot: { maxSwingDeg: 85, twistMinDeg: -30, twistMaxDeg: 30, twistAxis: { x: 0, y: 0, z: 1 } },
  RightFoot: { maxSwingDeg: 85, twistMinDeg: -30, twistMaxDeg: 30, twistAxis: { x: 0, y: 0, z: 1 } },
};

/** SLERP-сглаживание набора кватернионов суставов (Map). */
export function smoothJointQuaternions(
  prev: Map<string, Quat> | undefined,
  next: Map<string, Quat>,
  alpha = 0.35,
): Map<string, Quat> {
  if (!prev) return new Map(next);
  const t = clamp(alpha, 0, 1);
  const out = new Map<string, Quat>();
  for (const [name, q] of next) {
    const p = prev.get(name);
    out.set(name, p ? slerp(p, q, t) : normalizeQuat(q));
  }
  return out;
}

/**
 * Универсальное SLERP-сглаживание ретаргета для `Map<string, Quat>` ИЛИ `Record<string, Quat>`.
 * Безопасно для 30/60/120 FPS потоков: кратчайшая дуга, гарантированные unit-кватернионы.
 */
export function smoothRetargetQuaternions(
  prev: Map<string, Quat> | null | undefined,
  next: Map<string, Quat>,
  alpha?: number,
): Map<string, Quat>;
export function smoothRetargetQuaternions(
  prev: Record<string, Quat> | null | undefined,
  next: Record<string, Quat>,
  alpha?: number,
): Record<string, Quat>;
export function smoothRetargetQuaternions(
  prev: Map<string, Quat> | Record<string, Quat> | null | undefined,
  next: Map<string, Quat> | Record<string, Quat>,
  alpha = 0.35,
): Map<string, Quat> | Record<string, Quat> {
  const t = clamp(alpha, 0, 1);
  if (next instanceof Map) {
    const prevMap = prev instanceof Map ? prev : prev ? new Map<string, Quat>(Object.entries(prev)) : undefined;
    return smoothJointQuaternions(prevMap, next, t);
  }
  const out: Record<string, Quat> = {};
  for (const [name, q] of Object.entries(next)) {
    const p = prev instanceof Map ? prev.get(name) : prev?.[name];
    out[name] = p ? slerp(p, q, t) : normalizeQuat(q);
  }
  return out;
}

export interface WorldRigRetargetResult {
  quaternions: Map<string, Quat>;
  record: Record<string, Quat>;
  rootOffset: Vec3;
  clampedBones: string[];
  forearmTwistDeg: { left: number; right: number };
}

/**
 * Kalidokit-класс 3D ретаргетинга world_landmarks → Humanoid/GLB риг:
 *  - автоматическое приведение MediaPipe world_landmarks к локальному базису модели (если coords !== 'MODEL');
 *  - swing-twist декомпозиция + строгий анатомический ROM clamping на КАЖДОЙ кости (`ANATOMICAL_BONE_ROM_LIMITS`);
 *  - пронация/супинация предплечья по треугольнику wrist–index–pinky (при видимости кисти);
 *  - опциональное SLERP-сглаживание с предыдущим кадром и оценка смещения таза над полом.
 */
export function retargetWorldLandmarksToRig(
  worldLandmarks: PoseLandmark[],
  opts: RetargetOptions & {
    anthropometry?: Anthropometry;
    prevRootOffset?: Vec3 | null;
    clampAllJoints?: boolean;
  } = {},
): WorldRigRetargetResult {
  const modelLandmarks = opts.coords === 'MODEL' ? worldLandmarks : modelLandmarksFromWorld(worldLandmarks);
  const base = retargetPoseToQuaternions(modelLandmarks, {
    ...opts,
    coords: 'MODEL',
    previous: undefined,
  });

  // Вычисляем пронацию/супинацию предплечья по нормали кисти (wrist→index × wrist→pinky), если кисть видна.
  const computeForearmTwist = (
    elbowIdx: number,
    wristIdx: number,
    indexIdx: number,
    pinkyIdx: number,
    sideSign: number,
  ): number => {
    const elbow = modelLandmarks?.[elbowIdx];
    const wrist = modelLandmarks?.[wristIdx];
    const idx = modelLandmarks?.[indexIdx];
    const pinky = modelLandmarks?.[pinkyIdx];
    if (!elbow || !wrist || !idx || !pinky) return 0;
    if ((idx.visibility ?? 1) < 0.35 || (pinky.visibility ?? 1) < 0.35) return 0;
    const armAxis = sub3(wrist, elbow);
    const vIdx = sub3(idx, wrist);
    const vPnk = sub3(pinky, wrist);
    if (norm3(armAxis) < 1e-4 || norm3(vIdx) < 1e-4 || norm3(vPnk) < 1e-4) return 0;
    const axisN = normalize3(armAxis);
    const palmNormal = cross3(vIdx, vPnk);
    if (norm3(palmNormal) < 1e-5) return 0;
    // Проецируем вектор от мизинца к указательному на плоскость, перпендикулярную предплечью.
    const across = sub3(idx, pinky);
    const acrossProj = sub3(across, scale3(axisN, dot3(across, axisN)));
    if (norm3(acrossProj) < 1e-5) return 0;
    const acrossN = normalize3(acrossProj);
    const refForward: Vec3 = { x: 0, y: 0, z: 1 };
    const refProj = sub3(refForward, scale3(axisN, dot3(refForward, axisN)));
    const refN = norm3(refProj) > 1e-5 ? normalize3(refProj) : { x: 1, y: 0, z: 0 };
    const sinVal = dot3(cross3(refN, acrossN), axisN);
    const cosVal = clamp(dot3(refN, acrossN), -1, 1);
    return clamp(sideSign * radToDeg(Math.atan2(sinVal, cosVal)), -85, 85);
  };

  const leftTwist = computeForearmTwist(MP.LEFT_ELBOW, MP.LEFT_WRIST, MP.LEFT_INDEX, MP.LEFT_PINKY, 1);
  const rightTwist = computeForearmTwist(MP.RIGHT_ELBOW, MP.RIGHT_WRIST, MP.RIGHT_INDEX, MP.RIGHT_PINKY, -1);

  if (Math.abs(leftTwist) > 1 && base.has('LeftForearm')) {
    const q = base.get('LeftForearm') as Quat;
    base.set(
      'LeftForearm',
      normalizeQuat(multiplyQuat(q, quatFromAxisAngle({ x: 0, y: -1, z: 0 }, degToRad(leftTwist)))),
    );
  }
  if (Math.abs(rightTwist) > 1 && base.has('RightForearm')) {
    const q = base.get('RightForearm') as Quat;
    base.set(
      'RightForearm',
      normalizeQuat(multiplyQuat(q, quatFromAxisAngle({ x: 0, y: -1, z: 0 }, degToRad(rightTwist)))),
    );
  }

  // Swing-twist ROM clamping на каждой кости рига.
  const clampedBones: string[] = [];
  if (opts.clampAllJoints !== false) {
    for (const [name, q] of base) {
      const rule = ANATOMICAL_BONE_ROM_LIMITS[name];
      if (!rule) continue;
      const before = decomposeSwingTwist(q, rule.twistAxis);
      const needsClamp =
        before.swingAngleDeg > rule.maxSwingDeg + 0.25 ||
        before.twistAngleDeg < rule.twistMinDeg - 0.25 ||
        before.twistAngleDeg > rule.twistMaxDeg + 0.25;
      if (needsClamp) {
        const swingFixed = clampSwingAngle(q, rule.twistAxis, rule.maxSwingDeg);
        const bothFixed = clampTwistAngle(swingFixed, rule.twistAxis, rule.twistMinDeg, rule.twistMaxDeg);
        base.set(name, bothFixed);
        clampedBones.push(name);
      }
    }
  }

  const smoothed = opts.previous ? smoothRetargetQuaternions(opts.previous, base, opts.smooth ?? 0.35) : base;
  const record: Record<string, Quat> = {};
  for (const [k, v] of smoothed) record[k] = v;

  const fallbackAnthro: Anthropometry = opts.anthropometry ?? {
    heightCm: 178,
    bodyWeightKg: 80,
    sex: 'MALE',
    thighCm: 44,
    shankCm: 43,
    torsoCm: 52,
    upperArmCm: 33,
    forearmCm: 27,
    footLengthCm: 27,
  };
  const rootOffset = estimateRootOffsetModel(
    modelLandmarks,
    fallbackAnthro,
    opts.prevRootOffset ?? null,
    opts.smooth ?? 0.35,
  );

  return {
    quaternions: smoothed,
    record,
    rootOffset,
    clampedBones,
    forearmTwistDeg: { left: round2(leftTwist), right: round2(rightTwist) },
  };
}

/**
 * Ретаргетинг world_landmarks → кватернионы костей Humanoid-рига (ТЗ 4.2).
 * ROM Clamping ограничивает переразгибание коленей/локтей и ротацию;
 * предыдущие кватернионы сглаживаются SLERP.
 */
export function retargetPoseToQuaternions(
  worldLandmarks: PoseLandmark[],
  opts: RetargetOptions = {},
): Map<string, Quat> {
  const raw = new Map<string, Quat>();
  const modelCoords = opts.coords === 'MODEL';
  const p = (i: number): Vec3 | null => {
    const l = worldLandmarks?.[i];
    if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return null;
    return { x: l.x, y: modelCoords ? l.y : -l.y, z: l.z };
  };
  for (const bone of HUMANOID_BONES) {
    const a = p(bone.from);
    const b = p(bone.to);
    if (!a || !b) continue;
    const dir = sub3(b, a);
    if (norm3(dir) < 1e-6) continue;
    const rest = bone.restDir ?? { x: 0, y: -1, z: 0 };
    let q = quatFromVectors(rest, dir);
    raw.set(bone.name, q);
  }
  // ROM Clamping для коленей/локтей: корректируем включённый угол (first–mid–end)
  // поворотом нижнего звена; знак поворота выбирается по минимуму ошибки к clamped.
  const clampLimb = (lower: string, firstIdx: number, midIdx: number, endIdx: number, rom?: [number, number]) => {
    const first = p(firstIdx);
    const mid = p(midIdx);
    const end = p(endIdx);
    if (!first || !mid || !end) return;
    const v1 = normalize3(sub3(first, mid));
    const v2 = normalize3(sub3(end, mid));
    const angle = radToDeg(Math.acos(clamp(dot3(v1, v2), -1, 1)));
    const [lo, hi] = rom ?? [20, 180];
    if (angle >= lo && angle <= hi) return;
    const clamped = clamp(angle, lo, hi);
    const axisRaw = cross3(v1, v2);
    const axis =
      norm3(axisRaw) > 1e-6
        ? normalize3(axisRaw)
        : normalize3(cross3(v1, Math.abs(v1.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }));
    const delta = degToRad(clamped - angle);
    const dirFor = (d: number) => normalize3(rotateVecByQuat(v2, quatFromAxisAngle(axis, d)));
    const angleOf = (d: Vec3) => radToDeg(Math.acos(clamp(dot3(v1, d), -1, 1)));
    const plus = dirFor(delta);
    const minus = dirFor(-delta);
    const chosen = Math.abs(angleOf(plus) - clamped) <= Math.abs(angleOf(minus) - clamped) ? plus : minus;
    const lowerRest = HUMANOID_BONES.find((b) => b.name === lower)?.restDir ?? { x: 0, y: -1, z: 0 };
    raw.set(lower, quatFromVectors(lowerRest, chosen));
  };
  clampLimb('LeftLowerLeg', MP.LEFT_HIP, MP.LEFT_KNEE, MP.LEFT_ANKLE, opts.romLimits?.KNEE ?? [20, 180]);
  clampLimb('RightLowerLeg', MP.RIGHT_HIP, MP.RIGHT_KNEE, MP.RIGHT_ANKLE, opts.romLimits?.KNEE ?? [20, 180]);
  clampLimb('LeftForearm', MP.LEFT_SHOULDER, MP.LEFT_ELBOW, MP.LEFT_WRIST, opts.romLimits?.ELBOW ?? [0, 180]);
  clampLimb('RightForearm', MP.RIGHT_SHOULDER, MP.RIGHT_ELBOW, MP.RIGHT_WRIST, opts.romLimits?.ELBOW ?? [0, 180]);
  return opts.previous ? smoothJointQuaternions(opts.previous, raw, opts.smooth ?? 0.35) : raw;
}

// ── Аналитический IK мобильности: высота каблука для целевой глубины ─────

export interface SquatGeometrySolution {
  thighAngleFromVerticalDeg: number;
  shinForwardLeanDeg: number;
  hipHeightDropCm: number;
  requiredDorsiflexionDeg: number;
  availableDorsiflexionDeg: number;
  minHeelElevationCm: number;
  compensatedKneeFlexionDeg: number;
  torsoLeanCompensationDeg: number;
}

/**
 * Замкнутая геометрия приседа (сагиттальная плоскость):
 * α + β = flex (сгибание колена), L_thigh·sin α = L_shank·sin β (таз над серединой стопы).
 * Решает аналитически (бисекция детерминированная) и вычисляет минимальную высоту каблука.
 */
export function solveSquatGeometryForDepth(
  a: Anthropometry,
  kneeFlexionDeg: number,
  mobility?: Partial<MobilityLimits>,
): SquatGeometrySolution {
  const Lth = a.thighCm;
  const Lsh = a.shankCm;
  const Lfoot = a.footLengthCm ?? a.heightCm * 0.152;
  const targetFlex = clamp(kneeFlexionDeg, 0, 150);
  // Биомеханически корректная замкнутая модель приседа: наклон голени β определяется
  // глубиной (норматив ~28% сгибания колена, 12–38°), наклон бедра α = flex − β;
  // баланс ЦМ над стопой обеспечивается наклоном корпуса, а не равенством проекций.
  const normShinDeg = clamp(targetFlex * 0.28, 12, 38);
  const alphaRad = (Math.max(0, targetFlex - normShinDeg) * Math.PI) / 180;
  const betaRad = (normShinDeg * Math.PI) / 180;
  const thighDeg = radToDeg(alphaRad);
  const shinDeg = radToDeg(betaRad);
  const hipDrop = Lth * (1 - Math.cos(alphaRad)) + Lsh * (1 - Math.cos(betaRad));
  const ankleLimit = clamp(mobility?.ankleDorsiflexionDeg ?? 30, 0, 55);
  const available = ankleLimit;
  let heelCm = 0;
  if (shinDeg > ankleLimit) {
    // Подъём пятки на h наклоняет стопу на asin(h / L_foot) и снижает требуемую дорсифлексию.
    const extraRad = degToRad(shinDeg - ankleLimit);
    heelCm = Math.max(0, Lfoot * Math.sin(extraRad));
    heelCm = Math.min(3.5, heelCm);
  }
  const gainedDeg = radToDeg(Math.asin(clamp(heelCm / Math.max(1, Lfoot), 0, 1)));
  const hipLimit = mobility?.hipFlexionMaxDeg ?? 130;
  // Если требуемое сгибание ТБС больше лимита — компенсируем наклоном корпуса вперёд.
  const requiredHipFlex = clamp(90 + thighDeg * 0.55, 0, 180); // приближение: бедро выше горизонта при глубоком приседе
  const torsoComp = Math.max(0, requiredHipFlex - hipLimit);
  return {
    thighAngleFromVerticalDeg: round2(thighDeg),
    shinForwardLeanDeg: round2(shinDeg),
    hipHeightDropCm: round2(hipDrop),
    requiredDorsiflexionDeg: round2(shinDeg),
    availableDorsiflexionDeg: round2(available + gainedDeg),
    minHeelElevationCm: round2(heelCm),
    compensatedKneeFlexionDeg: round2(targetFlex),
    torsoLeanCompensationDeg: round2(torsoComp),
  };
}

/** Минимально необходимая высота подпятника (см) для безопасной нормативной глубины. */
export function computeMinHeelElevationCm(
  a: Anthropometry,
  targetKneeFlexionDeg: number,
  mobility?: Partial<MobilityLimits>,
): number {
  return solveSquatGeometryForDepth(a, targetKneeFlexionDeg, mobility).minHeelElevationCm;
}

/** Обратная задача: достижимая глубина сгибания колена при заданной мобильности и каблуке. */
export function reachableSquatFlexionDeg(
  a: Anthropometry,
  mobility?: Partial<MobilityLimits>,
  heelElevationCm = 0,
): number {
  const Lfoot = a.footLengthCm ?? a.heightCm * 0.152;
  const ankleLimit = clamp(mobility?.ankleDorsiflexionDeg ?? 30, 0, 55);
  const gained = radToDeg(Math.asin(clamp(heelElevationCm / Math.max(1, Lfoot), 0, 1)));
  const maxShin = ankleLimit + gained;
  // При ограниченной дорсифлексии глубина ограничена досягаемым сгибанием (бедро до ~90°
  // к вертикали + доступный наклон голени), в пределах 40..145°.
  return round2(clamp(Math.min(145, alphaLimitCompatible(a) + maxShin), 40, 145));
}

/** Максимальный наклон бедра к вертикали в глубоком седе (≈88°, пропорционально длинам). */
function alphaLimitCompatible(a: Anthropometry): number {
  const ratio = clamp(a.shankCm / Math.max(1, a.thighCm), 0.7, 1.3);
  return clamp(88 - (ratio - 1) * 15, 78, 95);
}

/** Определение фазы/скорости изменения угла (эксцентрика/изометрия/концентрика). */
export function muscleModeFromAngularVelocity(
  angularVelocityDegPerSec: number,
  threshold = 5,
): 'ECCENTRIC' | 'ISOMETRIC' | 'CONCENTRIC' {
  if (Math.abs(angularVelocityDegPerSec) < threshold) return 'ISOMETRIC';
  // Для мышцы-разгибателя (например, квадрицепс): увеличение угла колена = концентрика,
  // уменьшение = эксцентрика. Знак задаёт вызывающий код (для флексоров инвертируется).
  return angularVelocityDegPerSec > 0 ? 'CONCENTRIC' : 'ECCENTRIC';
}

/** Извлекает 33 точки кадра в порядке MediaPipe (или дополняет нулями). */
export function ensurePoseLandmarks(frame: Partial<PoseFrame>): PoseLandmark[] {
  const out: PoseLandmark[] = [];
  for (let i = 0; i < MP_LANDMARK_COUNT; i++) {
    const l = frame.landmarks?.[i];
    out.push(l ? { ...l } : { x: 0, y: 0, z: 0, visibility: 0 });
  }
  return out;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
