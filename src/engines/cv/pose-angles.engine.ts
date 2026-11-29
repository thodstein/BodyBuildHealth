/**
 * pose-angles.engine.ts — углы рук из BlazePose-ландмарков (аудит арм-планировщика,
 * §5 P2 «позы/углы из видео»). Чистая функция: принимает landmarks MediaPipe,
 * возвращает углы плеча/локтя/кисти; без DOM/видео — пригодна для Worker/тестов.
 *
 * Индексы MediaPipe Pose: 11/12 плечи, 13/14 локти, 15/16 запястья, 19/20
 * указательные пальцы, 23/24 таз. Угол = между двумя сегментами в суставе,
 * 180° — прямая линия. Низкая видимость (<0.3) → null, а не «0°».
 */

export interface PosePoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface ArmSideAngles {
  /** Плечо: таз–плечо–локоть, °. */
  shoulder: number | null;
  /** Локоть: плечо–локоть–запястье, °. */
  elbow: number | null;
  /** Кисть: локоть–запястье–указательный палец (отклонение), °. */
  wrist: number | null;
}

export interface ArmPoseAngles {
  left: ArmSideAngles;
  right: ArmSideAngles;
}

const IDX = {
  ls: 11,
  rs: 12,
  le: 13,
  re: 14,
  lw: 15,
  rw: 16,
  li: 19,
  ri: 20,
  lh: 23,
  rh: 24,
} as const;

const MIN_VISIBILITY = 0.3;

function point(landmarks: PosePoint[] | null | undefined, i: number): PosePoint | null {
  const p = landmarks?.[i];
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if (p.visibility != null && p.visibility < MIN_VISIBILITY) return null;
  return p;
}

export function poseJointAngle(a: PosePoint | null, b: PosePoint | null, c: PosePoint | null): number | null {
  if (!a || !b || !c) return null;
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (!(mag > 0)) return null;
  const cos = Math.max(-1, Math.min(1, (ab.x * cb.x + ab.y * cb.y) / mag));
  return Math.round(((Math.acos(cos) * 180) / Math.PI) * 10) / 10;
}

function sideAngles(
  landmarks: PosePoint[] | null | undefined,
  shoulderIdx: number,
  elbowIdx: number,
  wristIdx: number,
  fingerIdx: number,
  hipIdx: number,
): ArmSideAngles {
  const sh = point(landmarks, shoulderIdx);
  const el = point(landmarks, elbowIdx);
  const wr = point(landmarks, wristIdx);
  const fi = point(landmarks, fingerIdx);
  const hip = point(landmarks, hipIdx);
  return {
    shoulder: poseJointAngle(hip, sh, el),
    elbow: poseJointAngle(sh, el, wr),
    wrist: poseJointAngle(el, wr, fi),
  };
}

/** Углы обеих рук из ландмарков MediaPipe; отсутствующие точки → null. */
export function armPoseAnglesFromLandmarks(landmarks: PosePoint[] | null | undefined): ArmPoseAngles {
  return {
    left: sideAngles(landmarks, IDX.ls, IDX.le, IDX.lw, IDX.li, IDX.lh),
    right: sideAngles(landmarks, IDX.rs, IDX.re, IDX.rw, IDX.ri, IDX.rh),
  };
}

/** Есть ли хоть один валидный угол (для UI «углы распознаны»). */
export function hasArmPoseAngles(angles: ArmPoseAngles | null | undefined): boolean {
  if (!angles) return false;
  return [angles.left, angles.right].some((s) => s.elbow != null || s.shoulder != null || s.wrist != null);
}
