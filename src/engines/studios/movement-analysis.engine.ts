/**
 * movement-analysis.engine.ts — JT W10: анализ движения по landmarks MediaPipe Pose.
 *
 * Чистый детерминированный движок (без React/сети/three):
 *  - углы по 2D-точкам Pose (33): колено, ТБС, голеностоп, наклон туловища, наклон таза,
 *    фронтальная проекция колена (вальгус-тренд — грубая эвристика);
 *  - сегментация повторов по кривой угла колена (эксцентрика → нижняя точка → концентрика),
 *    для ходьбы — шаги и кадэнс;
 *  - ROM, пиковый угол колена, асимметрия L/R, темп;
 *  - quality-gate: поза не найдена / низкая видимость / слишком мало кадров → «не удалось оценить»;
 *  - флаги — только эвристики приложения (помечены `heuristic: true`), не медицинские нормы.
 *
 * Одна камера ≠ OpenCap; кинетика/силы не считаются.
 */
import type { MovementModeProfile } from '../../data/studios/movement-profiles';
import { MOVEMENT_VIDEO_LIMITS } from '../../data/studios/movement-profiles';

/** Landmark в духе MediaPipe Pose (нормализованные координаты кадра). */
export interface MovementLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface MovementFrameInput {
  t: number;
  landmarks: MovementLandmark[];
}

// Индексы MediaPipe Pose (33 точки).
export const POSE_IDX = {
  lShoulder: 11,
  rShoulder: 12,
  lHip: 23,
  rHip: 24,
  lKnee: 25,
  rKnee: 26,
  lAnkle: 27,
  rAnkle: 28,
  lHeel: 29,
  rHeel: 30,
  lFoot: 31,
  rFoot: 32,
} as const;

const KEY_POINTS = [
  POSE_IDX.lShoulder,
  POSE_IDX.rShoulder,
  POSE_IDX.lHip,
  POSE_IDX.rHip,
  POSE_IDX.lKnee,
  POSE_IDX.rKnee,
  POSE_IDX.lAnkle,
  POSE_IDX.rAnkle,
];

export interface MovementFrameAngles {
  t: number;
  /** Углы в градусах: 180 — прямое звено. */
  kneeL: number | null;
  kneeR: number | null;
  hipL: number | null;
  hipR: number | null;
  ankleL: number | null;
  ankleR: number | null;
  /** Наклон туловища от вертикали, 0 — вертикально. */
  trunkLean: number | null;
  /** Наклон линии таза к горизонтали (фронтально), градусы. */
  pelvicTilt: number | null;
  /** Фронтальная проекция колена: >0 — внутрь (вальгус-направление), эвристика. */
  kneeInL: number | null;
  kneeInR: number | null;
  /** Средняя видимость ключевых точек 0..1. */
  visibility: number;
}

export interface MovementRep {
  index: number;
  startT: number;
  bottomT: number;
  endT: number;
  /** Минимальный/максимальный угол колена в повторе. */
  minAngle: number;
  maxAngle: number;
  romDeg: number;
  eccentricMs: number | null;
  concentricMs: number | null;
  /** Отношение концентрической фазы к эксцентрической. */
  tempo: number | null;
}

export interface MovementFlag {
  id: string;
  level: 'info' | 'attention';
  textRu: string;
  textEn: string;
  /** Всегда true: это эвристика приложения, не медицинская норма. */
  heuristic: true;
}

export interface MovementSymmetry {
  meanL: number | null;
  meanR: number | null;
  /** Средняя разница |L−R| по кадрам, где видны оба колена. */
  kneeDeltaDeg: number | null;
  framesBoth: number;
}

export type MovementQualityReason = 'no_pose' | 'too_few_frames' | 'low_visibility' | 'too_short';

export interface MovementAnalysis {
  mode: string;
  ok: boolean;
  reason?: MovementQualityReason;
  frames: MovementFrameAngles[];
  reps: MovementRep[];
  repCount: number;
  /** Для ходьбы — число шагов и кадэнс; иначе null. */
  stepCount: number | null;
  cadenceStepsPerMin: number | null;
  durationSec: number;
  /** Минимальный угол колена (нижняя точка), градусы (меньше = глубже сгибание). */
  kneeMinDeg: number | null;
  /** Максимальное сгибание колена = 180 − kneeMinDeg. */
  peakKneeFlexionDeg: number | null;
  kneeRomDeg: number | null;
  trunkLeanMaxDeg: number | null;
  hipMinDeg: number | null;
  ankleMinDeg: number | null;
  symmetry: MovementSymmetry;
  meanTempo: number | null;
  meanEccentricMs: number | null;
  meanConcentricMs: number | null;
  flags: MovementFlag[];
  meanVisibility: number;
}

// ── Геометрия ──────────────────────────────────────────────────────────────

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const rad2deg = (r: number) => (r * 180) / Math.PI;

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Угол ∠ABC (в градусах) по 2D-координатам точек A, B, C. */
export function angleDeg(a: MovementLandmark, b: MovementLandmark, c: MovementLandmark): number | null {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const ma = Math.hypot(bax, bay);
  const mc = Math.hypot(bcx, bcy);
  if (ma < 1e-6 || mc < 1e-6) return null;
  const cos = clamp((bax * bcx + bay * bcy) / (ma * mc), -1, 1);
  return rad2deg(Math.acos(cos));
}

/** Отклонение отрезка A→B от вертикали (0 — вертикально), градусы. */
export function leanFromVerticalDeg(a: MovementLandmark, b: MovementLandmark): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-6) return null;
  return Math.abs(rad2deg(Math.atan2(dx, Math.abs(dy))));
}

/** Наклон линии A→B к горизонтали, градусы (0 — горизонтально). */
export function tiltFromHorizontalDeg(a: MovementLandmark, b: MovementLandmark): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-6) return null;
  return Math.abs(rad2deg(Math.atan2(dy, Math.abs(dx))));
}

const mid = (a: MovementLandmark, b: MovementLandmark): MovementLandmark => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

function visibilityAt(lm: MovementLandmark | undefined): number {
  if (!lm) return 0;
  return isNum(lm.visibility) ? clamp(lm.visibility, 0, 1) : 1;
}

/**
 * Фронтальная проекция колена к линии бедро–стопа (градусы, >0 — внутрь).
 * Грубая эвристика для фронтального ракурса; при боковом ракурсе не интерпретируется.
 */
export function kneeInwardDeg(
  hip: MovementLandmark,
  knee: MovementLandmark,
  ankle: MovementLandmark,
  side: 'left' | 'right',
): number | null {
  const dy = ankle.y - hip.y;
  if (Math.abs(dy) < 1e-6) return null;
  if (Math.hypot(knee.x - hip.x, knee.y - hip.y) < 1e-6) return null;
  const k = (knee.y - hip.y) / dy;
  const xLine = hip.x + (ankle.x - hip.x) * k;
  const inwardPx = side === 'left' ? xLine - knee.x : knee.x - xLine;
  const legLen = Math.hypot(ankle.x - hip.x, dy);
  if (legLen < 1e-6) return null;
  return rad2deg(Math.atan2(inwardPx, legLen));
}

/** Углы одного кадра по 33 landmarks (недостающие точки → null). */
export function computeMovementFrameAngles(frame: MovementFrameInput): MovementFrameAngles {
  const lm = frame.landmarks || [];
  const get = (i: number): MovementLandmark | undefined => lm[i];
  const vis = KEY_POINTS.map((i) => visibilityAt(get(i)));
  const visibility = vis.length ? vis.reduce((s, v) => s + v, 0) / vis.length : 0;

  const lS = get(POSE_IDX.lShoulder);
  const rS = get(POSE_IDX.rShoulder);
  const lH = get(POSE_IDX.lHip);
  const rH = get(POSE_IDX.rHip);
  const lK = get(POSE_IDX.lKnee);
  const rK = get(POSE_IDX.rKnee);
  const lA = get(POSE_IDX.lAnkle);
  const rA = get(POSE_IDX.rAnkle);
  const lF = get(POSE_IDX.lFoot);
  const rF = get(POSE_IDX.rFoot);

  const kneeL = lH && lK && lA ? angleDeg(lH, lK, lA) : null;
  const kneeR = rH && rK && rA ? angleDeg(rH, rK, rA) : null;
  const hipL = lS && lH && lK ? angleDeg(lS, lH, lK) : null;
  const hipR = rS && rH && rK ? angleDeg(rS, rH, rK) : null;
  const ankleL = lK && lA && lF ? angleDeg(lK, lA, lF) : null;
  const ankleR = rK && rA && rF ? angleDeg(rK, rA, rF) : null;

  let trunkLean: number | null = null;
  if (lS && rS && lH && rH) {
    trunkLean = leanFromVerticalDeg(mid(lH, rH), mid(lS, rS));
  }
  const pelvicTilt = lH && rH ? tiltFromHorizontalDeg(lH, rH) : null;
  const kneeInL = lH && lK && lA ? kneeInwardDeg(lH, lK, lA, 'left') : null;
  const kneeInR = rH && rK && rA ? kneeInwardDeg(rH, rK, rA, 'right') : null;

  return {
    t: frame.t,
    kneeL,
    kneeR,
    hipL,
    hipR,
    ankleL,
    ankleR,
    trunkLean,
    pelvicTilt,
    kneeInL,
    kneeInR,
    visibility,
  };
}

// ── Сглаживание и сегментация ──────────────────────────────────────────────

/** Zero-phase скользящее среднее (окно 2*half+1), null-значения игнорируются. */
export function smoothAngleSeries(values: Array<number | null>, half = 2): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] == null) continue;
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(values.length - 1, i + half); k += 1) {
      const v = values[k];
      if (v != null) {
        sum += v;
        n += 1;
      }
    }
    out[i] = n ? sum / n : null;
  }
  return out;
}

export interface RepSegmentOptions {
  /** Минимальное падение от пика для начала опускания, градусы. */
  dropDeg?: number;
  /** Минимальный подъём от впадины для завершения повтора, градусы. */
  riseDeg?: number;
  /** Минимальная амплитуда повтора (max−min), градусы. */
  minRomDeg?: number;
}

/**
 * Сегментация повторов по кривой среднего угла колена.
 * Возвращает повторы с временами start/bottom/end и длительностями фаз.
 */
export function segmentReps(frames: MovementFrameAngles[], opts: RepSegmentOptions = {}): MovementRep[] {
  const dropDeg = opts.dropDeg ?? 8;
  const riseDeg = opts.riseDeg ?? 8;
  const minRomDeg = opts.minRomDeg ?? 20;
  const raw = frames.map((f) => {
    const vals = [f.kneeL, f.kneeR].filter((v): v is number => v != null);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  });
  const sm = smoothAngleSeries(raw, 2);
  const reps: MovementRep[] = [];
  let curPeak = -1;
  let phase: 'up' | 'down' = 'up';
  let troughIdx = -1;
  let troughVal = Infinity;
  let peakVal = -Infinity;

  for (let i = 0; i < frames.length; i += 1) {
    const a = sm[i];
    if (a == null) continue;
    if (curPeak < 0) {
      curPeak = i;
      peakVal = a;
      continue;
    }
    if (phase === 'up') {
      if (a > peakVal) {
        peakVal = a;
        curPeak = i;
      } else if (peakVal - a >= dropDeg) {
        phase = 'down';
        troughIdx = i;
        troughVal = a;
      }
    } else {
      if (a < troughVal) {
        troughVal = a;
        troughIdx = i;
      } else if (a - troughVal >= riseDeg) {
        const rom = peakVal - troughVal;
        if (rom >= minRomDeg && troughIdx > curPeak) {
          const startT = frames[curPeak].t;
          const bottomT = frames[troughIdx].t;
          const endT = frames[i].t;
          // Пик/впадина — по несглаженным значениям (сглаживание занижает вершины на границах).
          const rawPeak = raw[curPeak] != null ? (raw[curPeak] as number) : peakVal;
          const rawTrough = raw[troughIdx] != null ? (raw[troughIdx] as number) : troughVal;
          const rawRom = rawPeak - rawTrough;
          const ecc = bottomT > startT ? Math.round((bottomT - startT) * 1000) : null;
          const con = endT > bottomT ? Math.round((endT - bottomT) * 1000) : null;
          reps.push({
            index: reps.length,
            startT,
            bottomT,
            endT,
            minAngle: Math.round(rawTrough * 10) / 10,
            maxAngle: Math.round(rawPeak * 10) / 10,
            romDeg: Math.round(rawRom * 10) / 10,
            eccentricMs: ecc,
            concentricMs: con,
            tempo: ecc && con && ecc > 0 ? Math.round((con / ecc) * 100) / 100 : null,
          });
        }
        phase = 'up';
        curPeak = i;
        peakVal = a;
        troughIdx = -1;
        troughVal = Infinity;
      }
    }
  }
  // Конец повтора — начало следующего (истинный пик), а не момент подтверждения подъёма.
  for (let i = 0; i < reps.length - 1; i += 1) {
    const nextStart = reps[i + 1].startT;
    if (nextStart > reps[i].bottomT) {
      const con = Math.round((nextStart - reps[i].bottomT) * 1000);
      reps[i] = {
        ...reps[i],
        endT: nextStart,
        concentricMs: con,
        tempo:
          reps[i].eccentricMs && con && reps[i].eccentricMs! > 0
            ? Math.round((con / (reps[i].eccentricMs as number)) * 100) / 100
            : null,
      };
    }
  }
  return reps;
}

function meanOf(vals: Array<number | null>): number | null {
  const finite = vals.filter((v): v is number => v != null && Number.isFinite(v));
  if (!finite.length) return null;
  return Math.round((finite.reduce((s, v) => s + v, 0) / finite.length) * 10) / 10;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

// ── Сводка ─────────────────────────────────────────────────────────────────

export interface MovementSummaryOptions {
  /** Минимумы качества (по умолчанию из MOVEMENT_VIDEO_LIMITS). */
  minUsableFrames?: number;
  minVisibility?: number;
  minDurationSec?: number;
}

/** Полный анализ движения по кадрам landmarks и профилю режима. */
export function summarizeMovement(
  frames: MovementFrameInput[],
  profile: MovementModeProfile,
  opts: MovementSummaryOptions = {},
): MovementAnalysis {
  const minFrames = opts.minUsableFrames ?? MOVEMENT_VIDEO_LIMITS.minUsableFrames;
  const minVis = opts.minVisibility ?? MOVEMENT_VIDEO_LIMITS.minVisibility;
  const minDur = opts.minDurationSec ?? MOVEMENT_VIDEO_LIMITS.minDurationSec;

  const sorted = [...(frames || [])].filter((f) => f && Array.isArray(f.landmarks)).sort((a, b) => a.t - b.t);
  const angles = sorted.map(computeMovementFrameAngles);
  const meanVisibility = angles.length
    ? Math.round((angles.reduce((s, a) => s + a.visibility, 0) / angles.length) * 100) / 100
    : 0;
  const durationSec = angles.length >= 2 ? Math.round((angles[angles.length - 1].t - angles[0].t) * 1000) / 1000 : 0;

  const emptySym: MovementSymmetry = { meanL: null, meanR: null, kneeDeltaDeg: null, framesBoth: 0 };
  const base: MovementAnalysis = {
    mode: profile.id,
    ok: false,
    frames: angles,
    reps: [],
    repCount: 0,
    stepCount: null,
    cadenceStepsPerMin: null,
    durationSec,
    kneeMinDeg: null,
    peakKneeFlexionDeg: null,
    kneeRomDeg: null,
    trunkLeanMaxDeg: null,
    hipMinDeg: null,
    ankleMinDeg: null,
    symmetry: emptySym,
    meanTempo: null,
    meanEccentricMs: null,
    meanConcentricMs: null,
    flags: [],
    meanVisibility,
  };

  if (angles.length === 0) return { ...base, reason: 'no_pose' };
  if (angles.length < minFrames) return { ...base, reason: 'too_few_frames' };
  if (meanVisibility < minVis) return { ...base, reason: 'low_visibility' };
  if (durationSec < minDur) return { ...base, reason: 'too_short' };

  const kneeVals: Array<number | null> = angles.map((f) => {
    const vals = [f.kneeL, f.kneeR].filter((v): v is number => v != null);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  });
  const finiteKnee = kneeVals.filter((v): v is number => v != null);
  const kneeMinDeg = finiteKnee.length ? round1(Math.min(...finiteKnee)) : null;
  const kneeMaxDeg = finiteKnee.length ? round1(Math.max(...finiteKnee)) : null;
  const kneeRomDeg = kneeMinDeg != null && kneeMaxDeg != null ? round1(kneeMaxDeg - kneeMinDeg) : null;
  const peakKneeFlexionDeg = kneeMinDeg != null ? round1(180 - kneeMinDeg) : null;

  const trunkVals = angles.map((f) => f.trunkLean);
  const finiteTrunk = trunkVals.filter((v): v is number => v != null);
  const trunkLeanMaxDeg = finiteTrunk.length ? round1(Math.max(...finiteTrunk)) : null;

  const hipVals = angles.flatMap((f) => [f.hipL, f.hipR]).filter((v): v is number => v != null);
  const hipMinDeg = hipVals.length ? round1(Math.min(...hipVals)) : null;
  const ankleVals = angles.flatMap((f) => [f.ankleL, f.ankleR]).filter((v): v is number => v != null);
  const ankleMinDeg = ankleVals.length ? round1(Math.min(...ankleVals)) : null;

  // Симметрия L/R по коленям.
  const both = angles.filter((f) => f.kneeL != null && f.kneeR != null);
  const symmetry: MovementSymmetry = {
    meanL: meanOf(both.map((f) => f.kneeL)),
    meanR: meanOf(both.map((f) => f.kneeR)),
    kneeDeltaDeg: both.length
      ? round1(both.reduce((s, f) => s + Math.abs((f.kneeL as number) - (f.kneeR as number)), 0) / both.length)
      : null,
    framesBoth: both.length,
  };

  // Повторы / шаги.
  let reps: MovementRep[] = [];
  let stepCount: number | null = null;
  let cadenceStepsPerMin: number | null = null;
  if (profile.repBased) {
    reps = segmentReps(angles, { minRomDeg: 20 });
  } else if (profile.id === 'gait') {
    reps = segmentReps(angles, { dropDeg: 6, riseDeg: 6, minRomDeg: 12 });
    stepCount = reps.length;
    cadenceStepsPerMin = stepCount > 0 && durationSec > 1 ? Math.round((stepCount / durationSec) * 60) : null;
  }

  const tempos = reps.map((r) => r.tempo).filter((v): v is number => v != null);
  const eccs = reps.map((r) => r.eccentricMs).filter((v): v is number => v != null);
  const cons = reps.map((r) => r.concentricMs).filter((v): v is number => v != null);

  // Флаги-эвристики (только из профиля режима).
  const flags: MovementFlag[] = [];
  const hasHeur = (id: string) => profile.heuristics.some((h) => h.id === id);
  const heur = (id: string) => profile.heuristics.find((h) => h.id === id);
  if (hasHeur('deep_squat') && kneeMinDeg != null && kneeMinDeg <= 95) {
    const h = heur('deep_squat')!;
    flags.push({ id: 'deep_squat', level: 'info', textRu: h.ru, textEn: h.en, heuristic: true });
  }
  if (hasHeur('trunk_lean') && trunkLeanMaxDeg != null && trunkLeanMaxDeg > 45) {
    const h = heur('trunk_lean')!;
    flags.push({ id: 'trunk_lean', level: 'attention', textRu: h.ru, textEn: h.en, heuristic: true });
  }
  if (hasHeur('knee_symmetry') && symmetry.kneeDeltaDeg != null && symmetry.kneeDeltaDeg > 10) {
    const h = heur('knee_symmetry')!;
    flags.push({ id: 'knee_symmetry', level: 'attention', textRu: h.ru, textEn: h.en, heuristic: true });
  }
  if (hasHeur('knee_valgus')) {
    const inVals = angles.flatMap((f) => {
      const vals: number[] = [];
      if (f.kneeInL != null) vals.push(f.kneeInL);
      if (f.kneeInR != null) vals.push(f.kneeInR);
      return vals;
    });
    const meanIn = inVals.length ? inVals.reduce((s, v) => s + v, 0) / inVals.length : null;
    if (meanIn != null && meanIn > 5) {
      const h = heur('knee_valgus')!;
      flags.push({ id: 'knee_valgus', level: 'attention', textRu: h.ru, textEn: h.en, heuristic: true });
    }
  }

  return {
    ...base,
    ok: true,
    reps,
    repCount: profile.repBased ? reps.length : 0,
    stepCount,
    cadenceStepsPerMin,
    kneeMinDeg,
    peakKneeFlexionDeg,
    kneeRomDeg,
    trunkLeanMaxDeg,
    hipMinDeg,
    ankleMinDeg,
    symmetry,
    meanTempo: tempos.length ? Math.round((tempos.reduce((s, v) => s + v, 0) / tempos.length) * 100) / 100 : null,
    meanEccentricMs: eccs.length ? Math.round(eccs.reduce((s, v) => s + v, 0) / eccs.length) : null,
    meanConcentricMs: cons.length ? Math.round(cons.reduce((s, v) => s + v, 0) / cons.length) : null,
    flags,
  };
}

/** Человекочитаемая причина, почему не удалось оценить. */
export function movementQualityReasonRu(reason: MovementQualityReason | undefined): string {
  switch (reason) {
    case 'no_pose':
      return 'Поза не найдена: человек не в кадре или перекрыт.';
    case 'too_few_frames':
      return 'Слишком мало кадров с позой — не удалось оценить.';
    case 'low_visibility':
      return 'Низкая видимость ключевых точек (свет, ракурс, обрезка кадра) — не удалось оценить.';
    case 'too_short':
      return 'Слишком короткий ролик — не удалось оценить.';
    default:
      return 'Не удалось оценить движение.';
  }
}

export function movementQualityReasonEn(reason: MovementQualityReason | undefined): string {
  switch (reason) {
    case 'no_pose':
      return 'No pose found: the person is out of frame or occluded.';
    case 'too_few_frames':
      return 'Too few frames with a pose — could not evaluate.';
    case 'low_visibility':
      return 'Low visibility of key points (light, view, cropping) — could not evaluate.';
    case 'too_short':
      return 'The clip is too short — could not evaluate.';
    default:
      return 'Could not evaluate the movement.';
  }
}

export interface MovementResultJson {
  version: 1;
  kind: 'movement-analysis';
  createdAt: string;
  mode: MovementAnalysis['mode'];
  disclaimer: string;
  profileHeuristics: string[];
  summary: Omit<MovementAnalysis, 'frames'> & { frames: number };
  /** Кривые углов по кадрам (t, kneeL, kneeR, trunkLean). */
  curves: Array<{ t: number; kneeL: number | null; kneeR: number | null; trunkLean: number | null }>;
}

export const MOVEMENT_RESULT_DISCLAIMER =
  'Не диагноз и не медицинская норма: анализ по одной камере (MediaPipe Pose) — эвристика; кинетика/силы не рассчитываются.';

/** JSON-результат анализа (без полных landmarks; кривые углов). */
export function buildMovementResultJson(
  analysis: MovementAnalysis,
  profile: MovementModeProfile,
  nowIso?: string,
): string {
  const { frames, ...rest } = analysis;
  const payload: MovementResultJson = {
    version: 1,
    kind: 'movement-analysis',
    createdAt: nowIso ?? new Date().toISOString(),
    mode: analysis.mode,
    disclaimer: MOVEMENT_RESULT_DISCLAIMER,
    profileHeuristics: profile.heuristics.map((h) => h.ru),
    summary: { ...rest, frames: frames.length },
    curves: frames.map((f) => ({
      t: Math.round(f.t * 1000) / 1000,
      kneeL: f.kneeL != null ? round1(f.kneeL) : null,
      kneeR: f.kneeR != null ? round1(f.kneeR) : null,
      trunkLean: f.trunkLean != null ? round1(f.trunkLean) : null,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/** Короткое текстовое описание результата (для заметки в дневник/сводки). */
export function movementSummaryText(a: MovementAnalysis, profileTitle: string): string {
  if (!a.ok) return `Движение (${profileTitle}): не удалось оценить.`;
  const parts: string[] = [`Движение (${profileTitle})`];
  if (profileTitle && a.repCount > 0) parts.push(`повторов: ${a.repCount}`);
  if (a.stepCount != null)
    parts.push(`шагов: ${a.stepCount}${a.cadenceStepsPerMin ? `, каденс ${a.cadenceStepsPerMin}/мин` : ''}`);
  if (a.kneeMinDeg != null) parts.push(`мин. угол колена: ${a.kneeMinDeg}°`);
  if (a.kneeRomDeg != null) parts.push(`ROM колена: ${a.kneeRomDeg}°`);
  if (a.trunkLeanMaxDeg != null) parts.push(`наклон туловища макс.: ${a.trunkLeanMaxDeg}°`);
  if (a.symmetry.kneeDeltaDeg != null) parts.push(`асимметрия колен L/R: ${a.symmetry.kneeDeltaDeg}°`);
  if (a.meanTempo != null) parts.push(`темп (конц./эксц.): ${a.meanTempo}`);
  return parts.join(' · ');
}
