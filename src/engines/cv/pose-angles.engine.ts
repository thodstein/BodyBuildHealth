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
  // Кисть одна не делает замер «измеренным»: для планировщика важны локоть/плечо.
  return [angles.left, angles.right].some((s) => s.elbow != null || s.shoulder != null);
}

/** Сводка по одному суставу за видео: диапазон/медиана валидных кадров, °. */
export interface ArmPoseJointStats {
  /** Минимум по валидным кадрам; null — валидных значений не было. */
  min: number | null;
  max: number | null;
  /** Медиана (для чётного числа — среднее двух центральных). */
  median: number | null;
  /** Сколько кадров дали валидное значение этого сустава. */
  n: number;
}

export interface ArmPoseSideSummary {
  shoulder: ArmPoseJointStats;
  elbow: ArmPoseJointStats;
  wrist: ArmPoseJointStats;
}

export interface ArmPoseSummary {
  left: ArmPoseSideSummary;
  right: ArmPoseSideSummary;
  /** Сколько кадров пришло на вход (видео может дать кадры без позы). */
  frames: number;
  /** Сколько кадров дали хотя бы один валидный угол (для подписи «кадров: n»). */
  n: number;
}

function jointStats(values: number[]): ArmPoseJointStats {
  const vals = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const n = vals.length;
  if (!n) return { min: null, max: null, median: null, n: 0 };
  const mid = n >> 1;
  const median = n % 2 === 1 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
  return {
    min: vals[0],
    max: vals[n - 1],
    median: Math.round(median * 10) / 10,
    n,
  };
}

/**
 * Есть ли в сводке валидный локоть/плечо: видео, где видна только кисть,
 * не считается «измеренным» для скоринга (как hasArmPoseAngles).
 */
export function hasArmPoseSummaryCore(summary: ArmPoseSummary | null | undefined): boolean {
  if (!summary) return false;
  // Один валидный кадр из 10 — не «измерено»: требуем минимум 3 кадра позы
  // и 3 валидных значения локтя/плеча (аудит 2026-12).
  if (summary.n < 3) return false;
  return [summary.left, summary.right].some((s) => s.elbow.n >= 3 || s.shoulder.n >= 3);
}

/**
 * Сводка по пачке кадров (обычно 8–12 семплов из видео): по каждому суставу
 * min/max/median и число валидных кадров. Кадры без позы и null-углы
 * игнорируются — пустая пачка даёт все null и n=0, без NaN.
 */
export function summarizeArmPoseFrames(frames: PosePoint[][] | null | undefined): ArmPoseSummary {
  const list = Array.isArray(frames) ? frames : [];
  const acc = {
    left: { shoulder: [] as number[], elbow: [] as number[], wrist: [] as number[] },
    right: { shoulder: [] as number[], elbow: [] as number[], wrist: [] as number[] },
  };
  let posed = 0;
  for (const landmarks of list) {
    const a = armPoseAnglesFromLandmarks(landmarks);
    let any = false;
    for (const side of ['left', 'right'] as const) {
      for (const joint of ['shoulder', 'elbow', 'wrist'] as const) {
        const v = a[side][joint];
        if (v != null && Number.isFinite(v)) {
          acc[side][joint].push(v);
          any = true;
        }
      }
    }
    if (any) posed++;
  }
  return {
    left: {
      shoulder: jointStats(acc.left.shoulder),
      elbow: jointStats(acc.left.elbow),
      wrist: jointStats(acc.left.wrist),
    },
    right: {
      shoulder: jointStats(acc.right.shoulder),
      elbow: jointStats(acc.right.elbow),
      wrist: jointStats(acc.right.wrist),
    },
    frames: list.length,
    n: posed,
  };
}
