/**
 * video-whatif.ts — Video What-If Studio (ТЗ §5.7, docs/1; итерация 11).
 *
 * Двухслойная модель кинематики:
 *  - OriginalTrack (фактические точки MediaPipe) НЕ изменяется — входные массивы не мутируются;
 *  - EditedTrackDelta (VideoWhatIfEdits) — отдельный слой правок (суставы/корпус/стопы/снаряд/параметры),
 *    синхронизированный по кадру/PTS; применяется детерминированным 2D-поворотом звеньев вокруг сустава
 *    (длины звеньев сохраняются), с ROM-клампингом анатомических углов.
 *
 * Возможности:
 *  - манипуляторы: локти (сгибание/разведение), плечи, предплечье (stack), кисть, ТБС, колени (сгибание/вальгус),
 *    голеностоп/пятка, наклон корпуса, таз (APT/PPT), L4–L5, T1–T12, C1–C7, сдвиг таза, ширина постановки, носки;
 *  - инвентарь/параметры: смещение грифа, сплайн траектории (3–5 узлов), вес на грифе, ширина хвата, скамья 0..75°,
 *    темп/пауза/ROM;
 *  - Gaussian Temporal Blending: w(t) = exp(-((t - t0)^2) / (2 * sigma^2)), sigma = 0.25 * T_phase по умолчанию;
 *    охват: кадр | фаза | весь подход;
 *  - нагрузка: статические моменты силы тяжести (снаряд + сегменты тела по de Leva 1996, M/F) относительно суставов,
 *    вклады пучков (MuscleDeltaList «Факт → Правка»: relativeSharePct Σ = 100%, Δ% и Δ Н·м) с geometry_modifiers;
 *  - ErrorDiff: снятые/новые ошибки по единым порогам WHATIF_ERROR_RULES (docs/1 §8.3 error_rules);
 *  - замкнутая цепь (closedChainIk): 2D Two-Bone IK после стандартных правок — кисти на грифе, стопы на полу,
 *    длины звеньев сохраняются; невязка = недостижимая цель (без 3D-динамики).
 *
 * Честные границы: модельная оценка по 2D-точкам, не измерение на человеке, не диагноз, не эталон техники;
 * для proposed-групп — приближение; без Date.now/Math.random, чистые функции, вход не мутируется.
 */
import { GRAVITY, defaultAnthropometry, normalizedBodyFractions } from './anthropometry';
import {
  MP,
  estimateRootOffsetModel,
  modelLandmarksFromWorld,
  retargetPoseToQuaternions,
  type Quat,
} from './kinematics';
import type { PoseLandmark, Sex } from './types';

// ── Константы и лимиты ──────────────────────────────────────────────────────

export const WHATIF_SCHEMA = 'biomechanics.whatif.v1';
export const WHATIF_NOTE_RU =
  'Модельная оценка по 2D-точкам MediaPipe и антропометрии de Leva (Winter): статические моменты силы тяжести на кадре; не измерение на человеке, не диагноз и не эталон техники. Вклад пучков — относительная доля (Σ = 100%) и модельный вклад момента, Н·м; для proposed-групп — приближение.';

export const WHATIF_SUPERSET_NOTE_RU =
  'Вальгус колена отображается и оценивается только во фронтальной/диагональной проекции; ширина постановки и разворот носков влияют на доли пучков через geometry_modifiers в любой проекции (визуально — во фронтальной).';

export const WHATIF_BAR_FALLBACK_NOTE_RU =
  'Точка грифа не трекалась на кадре — положение снаряда оценено по середине запястий (fallback, как в cv-pipeline); смещение/сплайн грифа и вес применяются к этой точке.';

export const WHATIF_CLOSED_CHAIN_NOTE_RU =
  'Замкнутая цепь (Two-Bone IK, 2D): аналитическое двухзвенное IK сохраняет длины звеньев и выбирает положение локтя/колена, ближайшее к текущему; кисти удерживаются на грифе (каждая — со своим смещением от точки грифа), стопы — на опоре. В 2D фиксированные таз и стопа задают сгибание колена: правки hipFlex/kneeFlex/ankleFlex/heelLift пересчитываются IK к опорной стопе и могут быть нейтрализованы (используйте stanceWidth/hipShift или выключите цепь). Не моделирует 3D-кинематику и реакции в суставах замкнутой кинетической цепи. Невязка — расстояние до недостижимой цели (упор в предел досягаемости), а не медицинский показатель.';

/** Единые пороги ошибок (docs/1 §8.3 error_rules) — один источник истины для ErrorDiff. */
export const WHATIF_ERROR_RULES = {
  butt_wink_delta_deg: 7.5,
  heel_lift_max_cm: 1.5,
  elbow_flare_max_deg: 75,
  forearm_stack_max_deg: 12,
  wrist_extension_max_deg: 25,
  knee_valgus_max_deg: 5,
  thoracic_kyphosis_max_delta_deg: 10,
  pelvic_tilt_max_delta_deg: 10,
  cervical_hyperextension_max_deg: 20,
} as const;

export const WHATIF_LIMITS = {
  elbowFlexDeg: [-90, 110],
  shoulderFlexDeg: [-90, 110],
  elbowFlareDeg: [-60, 60],
  forearmStackDeg: [-45, 45],
  wristExtDeg: [-45, 45],
  hipFlexDeg: [-60, 100],
  kneeFlexDeg: [-90, 110],
  ankleFlexDeg: [-40, 40],
  kneeValgusDeg: [-30, 30],
  heelLiftCm: [-3.5, 3.5],
  stanceWidthCm: [-20, 20],
  toeOutDeg: [-45, 45],
  torsoLeanDeg: [-45, 45],
  pelvicTiltDeg: [-20, 20],
  hipShiftCm: [-20, 20],
  lumbarDeltaDeg: [-30, 30],
  thoracicDeltaDeg: [-30, 30],
  cervicalDeltaDeg: [-30, 30],
  barOffsetXCm: [-30, 30],
  barOffsetYCm: [-30, 30],
  barWeightKg: [-200, 300],
  gripWidthRatio: [0.6, 1.4],
  benchAngleDeg: [0, 75],
  tempoSec: [0, 12],
  pauseSec: [0, 5],
  romPct: [50, 110],
  barNodeCm: [-30, 30],
  barNodePhasePct: 0,
} as const;

/**
 * Анатомические пределы включённого угла (ROM Clamping), градусы.
 * Внутренний угол A–B–C всегда 0..180°, поэтому max = 180 (гиперэкстензия за 180° клампится, а не перескакивает).
 */
export const WHATIF_JOINT_ROM_DEG = {
  ELBOW: { min: 5, max: 180 },
  SHOULDER: { min: 0, max: 180 },
  HIP: { min: 5, max: 180 },
  KNEE: { min: 5, max: 180 },
  ANKLE: { min: 40, max: 180 },
} as const;

export const WHATIF_DEFAULT_PHASE_DURATION_SEC = 2.4;

// ── Типы ────────────────────────────────────────────────────────────────────

export type WhatIfScope = 'frame' | 'phase' | 'set';

/** Источник точки снаряда на кадре: трек грифа, fallback по запястьям (как в cv-pipeline) или нет данных. */
export type WhatIfBarSource = 'tracked' | 'wrists' | 'none';

export interface WhatIfBarNode {
  /** Фаза повтора 0..100%, к которой привязан узел сплайна. */
  phasePct: number;
  /** Смещение грифа от факта, см: +dx вправо по кадру, +dy вверх. */
  dxCm: number;
  dyCm: number;
}

/** Слой правок (дельты относительно факта; абсолютные — gripWidthRatio, benchAngleDeg, romPct, barPathNodes). */
export interface VideoWhatIfEdits {
  /** + = сгибание (уменьшение угла), − = разгибание. */
  elbowFlexDeg: number;
  shoulderFlexDeg: number;
  /** + = развести локти (flare растёт), − = прижать к корпусу. */
  elbowFlareDeg: number;
  /** + = увеличить отклонение предплечья от вертикали (stack-ошибка). */
  forearmStackDeg: number;
  /** + = увеличить залом/отклонение кисти от оси предплечья. */
  wristExtDeg: number;
  hipFlexDeg: number;
  kneeFlexDeg: number;
  ankleFlexDeg: number;
  /** + = вальгус (колени внутрь), − = варус. */
  kneeValgusDeg: number;
  /** + = поднять пятки (виртуальный каблук), − = опустить. */
  heelLiftCm: number;
  /** + = шире постановка стоп. */
  stanceWidthCm: number;
  /** + = развернуть носки наружу (0..45° в модели). */
  toeOutDeg: number;
  /** + = наклон корпуса вперёд (к лицу на кадре). */
  torsoLeanDeg: number;
  /** + = передний наклон таза (APT), − = задний (PPT). */
  pelvicTiltDeg: number;
  /** + = сдвиг таза вперёд (к лицу на кадре). */
  hipShiftCm: number;
  /** + = сгибание L4–L5 вперёд. */
  lumbarDeltaDeg: number;
  /** + = сгибание T1–T12 вперёд. */
  thoracicDeltaDeg: number;
  /** + = сгибание C1–C7 вперёд. */
  cervicalDeltaDeg: number;
  barOffsetXCm: number;
  barOffsetYCm: number;
  /** Дельта веса на грифе, кг (к весу из контекста). */
  barWeightKg: number;
  /** 1 = как в видео; <1 узкий хват, >1 широкий. */
  gripWidthRatio: number;
  /** Абсолютный угол наклона скамьи 0..75°. */
  benchAngleDeg: number;
  /** Длительность повтора (темп), с; 0 = не задано. */
  tempoSec: number;
  /** Пауза в нижней точке, с. */
  pauseSec: number;
  /** Амплитуда, % от фактической (100 = факт). */
  romPct: number;
  /** Сплайн траектории грифа (3–5 узлов) или null. */
  barPathNodes: WhatIfBarNode[] | null;
  /** Замкнутая цепь: после правок 2D Two-Bone IK удерживает кисти на грифе, а стопы — на полу. */
  closedChainIk: boolean;
}

export interface WhatIfPosePoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface WhatIfFrameContext {
  frameIndex: number;
  totalFrames: number;
  tMs: number;
  phasePct?: number;
  width: number;
  height: number;
  /** Масштаб см/пиксель (калибровка кадра; по умолчанию 0.25). */
  cmPerPx?: number;
  barPx?: { x: number; y: number } | null;
  landmarks?: readonly WhatIfPosePoint[] | null;
}

export interface WhatIfContextInput {
  frame: WhatIfFrameContext;
  edits: VideoWhatIfEdits;
  scope?: WhatIfScope;
  anchorFrameIndex?: number;
  anchorTMs?: number;
  anchorPhasePct?: number;
  phaseDurationSec?: number;
  exerciseSlug?: string;
  sex?: Sex;
  bodyMassKg?: number;
  /** Вес снаряда на факте, кг (0 — тело/без снаряда). */
  loadKg?: number;
  plane?: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT';
}

export interface WhatIfJointAngles {
  elbowLeft: number | null;
  elbowRight: number | null;
  shoulderLeft: number | null;
  shoulderRight: number | null;
  hipLeft: number | null;
  hipRight: number | null;
  kneeLeft: number | null;
  kneeRight: number | null;
  ankleLeft: number | null;
  ankleRight: number | null;
  trunkFromVertical: number | null;
  elbowFlareLeft: number | null;
  elbowFlareRight: number | null;
  forearmStackLeft: number | null;
  forearmStackRight: number | null;
  wristDeviationLeft: number | null;
  wristDeviationRight: number | null;
}

export type WhatIfJointKey = 'ELBOW' | 'SHOULDER' | 'HIP' | 'KNEE' | 'ANKLE' | 'WRIST' | 'LUMBAR' | 'CERVICAL';

export interface WhatIfJointMoment {
  joint: WhatIfJointKey;
  side: 'LEFT' | 'RIGHT' | 'BILATERAL';
  momentFactNm: number | null;
  momentEditedNm: number | null;
  deltaNm: number | null;
  leverFactCm: number | null;
  leverEditedCm: number | null;
}

export interface WhatIfMuscleRow {
  bundleId: string;
  nameRu: string;
  groupId: string;
  groupRu: string;
  beforePct: number;
  afterPct: number;
  deltaPct: number;
  beforeNm: number;
  afterNm: number;
  deltaNm: number;
}

export type WhatIfErrorCode =
  | 'elbow_flare_impingement'
  | 'forearm_stack'
  | 'wrist_extension'
  | 'heel_lift'
  | 'butt_wink'
  | 'knee_valgus'
  | 'thoracic_kyphosis'
  | 'pelvic_tilt'
  | 'cervical_hyperextension';

export interface WhatIfErrorItem {
  code: WhatIfErrorCode;
  labelRu: string;
  factValue: number;
  editedValue: number;
  threshold: number;
  thresholdRu: string;
}

export interface WhatIfParameters {
  /** Итоговый вес на грифе, кг (max(0, loadKg + barWeightKg)). */
  barWeightKg: number;
  gripWidthRatio: number;
  benchAngleDeg: number;
  tempoSec: number;
  pauseSec: number;
  /** Оценка времени под нагрузкой: темп + пауза (с); 0, если параметры не заданы. */
  timeUnderTensionSec: number;
  romPct: number;
  barOffsetCm: { x: number; y: number };
  noteRu: string;
}

export interface WhatIfClosedChainInfo {
  enabled: boolean;
  armsSolved: number;
  legsSolved: number;
  /** Максимальная невязка (см) среди цепей, где цель вне досягаемости; 0 если все цели достижимы. */
  residualCm: number;
  /** true, если хотя бы одна цель пришлась клампить по пределу длины звеньев. */
  reachClamped: boolean;
}

export interface VideoWhatIfResult {
  schema: string;
  feasible: boolean;
  scope: WhatIfScope;
  weight: number;
  editCount: number;
  edited: boolean;
  factPose: WhatIfPosePoint[];
  editedPose: WhatIfPosePoint[];
  barFactPx: { x: number; y: number } | null;
  barEditedPx: { x: number; y: number } | null;
  /** Откуда взята точка снаряда: tracked (трек грифа) | wrists (fallback) | none. */
  barSource: WhatIfBarSource;
  angles: { fact: WhatIfJointAngles; edited: WhatIfJointAngles };
  joints: WhatIfJointMoment[];
  muscles: WhatIfMuscleRow[];
  topMuscles: WhatIfMuscleRow[];
  errors: {
    activeFact: WhatIfErrorCode[];
    activeEdited: WhatIfErrorCode[];
    resolved: WhatIfErrorItem[];
    introduced: WhatIfErrorItem[];
  };
  parameters: WhatIfParameters;
  summaryRu: string;
  noteRu: string;
  romClamped: string[];
  /** Итог замкнутой цепи (Two-Bone IK); при выключенном флаге/недостатке точек — нейтральные нули. */
  closedChain: WhatIfClosedChainInfo;
}

// ── Утилиты ─────────────────────────────────────────────────────────────────

interface P2 {
  x: number;
  y: number;
}

function round1(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const r = (Math.sign(v) * Math.round(Math.abs(v) * 10)) / 10;
  return r === 0 ? 0 : r;
}

function round2(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const r = (Math.sign(v) * Math.round(Math.abs(v) * 100)) / 100;
  return r === 0 ? 0 : r;
}

function clampRange(v: unknown, lo: number, hi: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : v > hi ? hi : v;
}

function isFinitePoint(p: WhatIfPosePoint | null | undefined): p is WhatIfPosePoint {
  if (!p || typeof p !== 'object') return false;
  if (typeof p.x !== 'number' || typeof p.y !== 'number') return false;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  if (typeof p.visibility === 'number' && (!Number.isFinite(p.visibility) || p.visibility < 0.15)) return false;
  return true;
}

function sub2(a: P2, b: P2): P2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function add2(a: P2, b: P2): P2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

function mid2(a: P2, b: P2): P2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function len2(v: P2): number {
  return Math.hypot(v.x, v.y);
}

function angleDegBetween(a: P2, b: P2): number {
  const na = len2(a);
  const nb = len2(b);
  if (na < 1e-9 || nb < 1e-9) return 0;
  const c = (a.x * b.x + a.y * b.y) / (na * nb);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

function angleAt2(a: P2, b: P2, c: P2): number {
  return angleDegBetween(sub2(a, b), sub2(c, b));
}

/** Поворот точки вокруг центра; положительный угол — по часовой стрелке на экране (y вниз). */
function rotatePoint(p: P2, c: P2, deg: number): P2 {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

const IK_REACH_EPS_PX = 1e-3;

export interface TwoBoneIk2DResult {
  /** Положение среднего сустава (локоть/колено), px. */
  mid: { x: number; y: number };
  /** Достигнутая концевая точка (запястье/голеностоп), px. */
  end: { x: number; y: number };
  /** Невязка |target − end| в px (0, если цель достижима). */
  residualPx: number;
  /** true, если цель вышла за [|l1−l2|+ε, l1+l2−ε] и притянута к пределу досягаемости. */
  reachClamped: boolean;
}

/**
 * Аналитическое Two-Bone IK в 2D (эквивалент FABRIK для двух звеньев): пересечение окружностей
 * root→mid (l1) и mid→end (l2); из двух решений выбирается ближайшее к currentMid. Длины звеньев
 * сохраняются точно, цель вне досягаемости клампится в [|l1−l2|+ε, l1+l2−ε] с невязкой residualPx.
 * Детерминированная чистая функция; null — на нечисловых/неположительных длинах.
 */
export function solveTwoBoneIk2D(
  root: { x: number; y: number },
  target: { x: number; y: number },
  l1: number,
  l2: number,
  currentMid: { x: number; y: number },
): TwoBoneIk2DResult | null {
  if (
    !root ||
    !target ||
    !currentMid ||
    !Number.isFinite(root.x) ||
    !Number.isFinite(root.y) ||
    !Number.isFinite(target.x) ||
    !Number.isFinite(target.y) ||
    !Number.isFinite(l1) ||
    !Number.isFinite(l2) ||
    l1 <= 0 ||
    l2 <= 0 ||
    !Number.isFinite(l1 + l2) ||
    l1 + l2 > 1e9
  ) {
    return null;
  }
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  if (!Number.isFinite(rawDist)) return null;
  const minReach = Math.abs(l1 - l2) + IK_REACH_EPS_PX;
  const maxReach = Math.max(minReach, l1 + l2 - IK_REACH_EPS_PX);
  const d = rawDist < minReach ? minReach : rawDist > maxReach ? maxReach : rawDist;
  const residualPx = Math.abs(rawDist - d);
  const reachClamped = residualPx > 1e-9;
  let ux: number;
  let uy: number;
  if (rawDist > 1e-9) {
    ux = dx / rawDist;
    uy = dy / rawDist;
  } else {
    const mx = Number.isFinite(currentMid.x) ? currentMid.x - root.x : 0;
    const my = Number.isFinite(currentMid.y) ? currentMid.y - root.y : 0;
    const ml = Math.hypot(mx, my);
    if (ml > 1e-9) {
      ux = mx / ml;
      uy = my / ml;
    } else {
      ux = 1;
      uy = 0;
    }
  }
  const end = { x: root.x + ux * d, y: root.y + uy * d };
  const aRaw = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const a = Math.max(-l1, Math.min(l1, aRaw));
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const baseX = root.x + ux * a;
  const baseY = root.y + uy * a;
  const perpX = -uy;
  const perpY = ux;
  const s1 = { x: baseX + perpX * h, y: baseY + perpY * h };
  const s2 = { x: baseX - perpX * h, y: baseY - perpY * h };
  let mid = s1;
  if (Number.isFinite(currentMid.x) && Number.isFinite(currentMid.y)) {
    const d1 = Math.hypot(s1.x - currentMid.x, s1.y - currentMid.y);
    const d2 = Math.hypot(s2.x - currentMid.x, s2.y - currentMid.y);
    if (d2 < d1) mid = s2;
  }
  if (
    !Number.isFinite(mid.x) ||
    !Number.isFinite(mid.y) ||
    !Number.isFinite(end.x) ||
    !Number.isFinite(end.y) ||
    !Number.isFinite(residualPx)
  ) {
    return null;
  }
  return { mid, end, residualPx, reachClamped };
}

/**
 * Переносит жёсткую дистальную цепочку (предплечье+кисть или голень+стопа) вслед за средним суставом:
 * сдвиг на newJoint−oldJoint и доворот вокруг newJoint на угол между старым и новым направлением звена.
 * Длина звена и форма кисти/стопы сохраняются, конец цепочки попадает в newEnd.
 */
function moveRigidLimb(
  work: Array<P2 | null>,
  indices: readonly number[],
  oldJoint: P2,
  newJoint: P2,
  oldEnd: P2,
  newEnd: P2,
): void {
  const oldVec = sub2(oldEnd, oldJoint);
  const newVec = sub2(newEnd, newJoint);
  const shift = sub2(newJoint, oldJoint);
  let deltaDeg = 0;
  if (len2(oldVec) > 1e-9 && len2(newVec) > 1e-9) {
    const cross = oldVec.x * newVec.y - oldVec.y * newVec.x;
    const dot = oldVec.x * newVec.x + oldVec.y * newVec.y;
    deltaDeg = (Math.atan2(cross, dot) * 180) / Math.PI;
  }
  for (const i of indices) {
    const pt = work[i];
    if (!pt) continue;
    const moved = add2(pt, shift);
    work[i] = deltaDeg !== 0 ? rotatePoint(moved, newJoint, deltaDeg) : moved;
  }
}

// ── Слой правок ─────────────────────────────────────────────────────────────

export function emptyVideoWhatIfEdits(): VideoWhatIfEdits {
  return {
    elbowFlexDeg: 0,
    shoulderFlexDeg: 0,
    elbowFlareDeg: 0,
    forearmStackDeg: 0,
    wristExtDeg: 0,
    hipFlexDeg: 0,
    kneeFlexDeg: 0,
    ankleFlexDeg: 0,
    kneeValgusDeg: 0,
    heelLiftCm: 0,
    stanceWidthCm: 0,
    toeOutDeg: 0,
    torsoLeanDeg: 0,
    pelvicTiltDeg: 0,
    hipShiftCm: 0,
    lumbarDeltaDeg: 0,
    thoracicDeltaDeg: 0,
    cervicalDeltaDeg: 0,
    barOffsetXCm: 0,
    barOffsetYCm: 0,
    barWeightKg: 0,
    gripWidthRatio: 1,
    benchAngleDeg: 0,
    tempoSec: 0,
    pauseSec: 0,
    romPct: 100,
    barPathNodes: null,
    closedChainIk: false,
  };
}

const DELTA_EDIT_KEYS = [
  'elbowFlexDeg',
  'shoulderFlexDeg',
  'elbowFlareDeg',
  'forearmStackDeg',
  'wristExtDeg',
  'hipFlexDeg',
  'kneeFlexDeg',
  'ankleFlexDeg',
  'kneeValgusDeg',
  'heelLiftCm',
  'stanceWidthCm',
  'toeOutDeg',
  'torsoLeanDeg',
  'pelvicTiltDeg',
  'hipShiftCm',
  'lumbarDeltaDeg',
  'thoracicDeltaDeg',
  'cervicalDeltaDeg',
  'barOffsetXCm',
  'barOffsetYCm',
  'barWeightKg',
  'tempoSec',
  'pauseSec',
] as const satisfies ReadonlyArray<keyof VideoWhatIfEdits>;

function clampBarNodes(raw: unknown): WhatIfBarNode[] | null {
  if (!Array.isArray(raw)) return null;
  const nodes: WhatIfBarNode[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { phasePct?: unknown; dxCm?: unknown; dyCm?: unknown };
    const phasePct = clampRange(rec.phasePct, 0, 100, Number.NaN);
    if (!Number.isFinite(phasePct)) continue;
    nodes.push({
      phasePct: round1(phasePct),
      dxCm: round1(clampRange(rec.dxCm, WHATIF_LIMITS.barNodeCm[0], WHATIF_LIMITS.barNodeCm[1], 0)),
      dyCm: round1(clampRange(rec.dyCm, WHATIF_LIMITS.barNodeCm[0], WHATIF_LIMITS.barNodeCm[1], 0)),
    });
    if (nodes.length >= 5) break;
  }
  if (nodes.length === 0) return null;
  nodes.sort((a, b) => (a.phasePct !== b.phasePct ? a.phasePct - b.phasePct : a.dxCm - b.dxCm || a.dyCm - b.dyCm));
  return nodes;
}

/** Клампит правки в допустимые пределы (ROM/инвентарь/параметры), убирает NaN и -0. */
export function clampVideoWhatIfEdits(raw: Partial<VideoWhatIfEdits> | null | undefined): VideoWhatIfEdits {
  const base = emptyVideoWhatIfEdits();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;
  for (const key of DELTA_EDIT_KEYS) {
    const lim = WHATIF_LIMITS[key];
    base[key] = round1(clampRange(src[key], lim[0], lim[1], 0));
  }
  base.gripWidthRatio = round2(
    clampRange(src.gripWidthRatio, WHATIF_LIMITS.gripWidthRatio[0], WHATIF_LIMITS.gripWidthRatio[1], 1),
  );
  base.benchAngleDeg = round1(
    clampRange(src.benchAngleDeg, WHATIF_LIMITS.benchAngleDeg[0], WHATIF_LIMITS.benchAngleDeg[1], 0),
  );
  base.romPct = round1(clampRange(src.romPct, WHATIF_LIMITS.romPct[0], WHATIF_LIMITS.romPct[1], 100));
  base.barPathNodes = clampBarNodes(src.barPathNodes);
  base.closedChainIk = src.closedChainIk === true;
  return base;
}

export function isWhatIfEdited(edits: VideoWhatIfEdits): boolean {
  return whatIfEditCount(edits) > 0;
}

/** Число ненулевых правок (для бейджей «правок: N» и сброса). */
export function whatIfEditCount(edits: VideoWhatIfEdits): number {
  const e = clampVideoWhatIfEdits(edits);
  const def = emptyVideoWhatIfEdits();
  let n = 0;
  for (const key of DELTA_EDIT_KEYS) {
    if (Math.abs(e[key] - (def[key] as number)) > 0.05) n += 1;
  }
  if (Math.abs(e.gripWidthRatio - 1) > 0.005) n += 1;
  if (Math.abs(e.benchAngleDeg) > 0.5) n += 1;
  if (Math.abs(e.romPct - 100) > 0.5) n += 1;
  if (e.barPathNodes && e.barPathNodes.some((node) => Math.abs(node.dxCm) > 0.05 || Math.abs(node.dyCm) > 0.05)) n += 1;
  if (e.closedChainIk) n += 1;
  return n;
}

// ── Gaussian Temporal Blending ──────────────────────────────────────────────

/** Вес правки на соседнем кадре: w(t) = exp(-((t - t0)^2) / (2 * sigma^2)). */
export function temporalWeight(deltaSec: number, sigmaSec: number): number {
  if (!Number.isFinite(deltaSec) || !Number.isFinite(sigmaSec) || sigmaSec <= 0) return 0;
  const w = Math.exp(-(deltaSec * deltaSec) / (2 * sigmaSec * sigmaSec));
  return w < 1e-4 ? 0 : w;
}

export interface WhatIfScopeOptions {
  scope: WhatIfScope;
  frameIndex: number;
  anchorFrameIndex?: number;
  tMs?: number;
  anchorTMs?: number;
  /** Длительность фазы/повтора для sigma (с); по умолчанию WHATIF_DEFAULT_PHASE_DURATION_SEC. */
  phaseDurationSec?: number;
}

/**
 * Эффективные правки на кадре: масштабируются весом Gaussian Blending.
 *  - frame: правка только на якорном кадре (w=1), на остальных 0;
 *  - phase: sigma = 0.25·T_phase (по умолчанию 2.4 с), плавное затухание к соседним кадрам;
 *  - set: вся правка целиком на всех кадрах (w=1).
 */
export function effectiveEditsAt(
  edits: VideoWhatIfEdits,
  opts: WhatIfScopeOptions,
): { weight: number; edits: VideoWhatIfEdits } {
  const clamped = clampVideoWhatIfEdits(edits);
  const scope = opts.scope;
  if (scope === 'set') return { weight: 1, edits: clamped };
  if (scope === 'frame') {
    const anchor = Number.isFinite(opts.anchorFrameIndex) ? (opts.anchorFrameIndex as number) : opts.frameIndex;
    return {
      weight: opts.frameIndex === anchor ? 1 : 0,
      edits: opts.frameIndex === anchor ? clamped : emptyVideoWhatIfEdits(),
    };
  }
  const phaseDur =
    typeof opts.phaseDurationSec === 'number' && Number.isFinite(opts.phaseDurationSec) && opts.phaseDurationSec > 0
      ? opts.phaseDurationSec
      : WHATIF_DEFAULT_PHASE_DURATION_SEC;
  const sigma = 0.25 * phaseDur;
  let deltaSec: number;
  if (
    typeof opts.tMs === 'number' &&
    Number.isFinite(opts.tMs) &&
    typeof opts.anchorTMs === 'number' &&
    Number.isFinite(opts.anchorTMs)
  ) {
    deltaSec = Math.abs(opts.tMs - opts.anchorTMs) / 1000;
  } else {
    const anchor = Number.isFinite(opts.anchorFrameIndex) ? (opts.anchorFrameIndex as number) : opts.frameIndex;
    deltaSec = (Math.abs(opts.frameIndex - anchor) * 1) / 30;
  }
  const w = temporalWeight(deltaSec, sigma);
  if (w <= 0) return { weight: 0, edits: emptyVideoWhatIfEdits() };
  if (w >= 0.9995) return { weight: 1, edits: clamped };
  return { weight: w, edits: scaleEdits(clamped, w) };
}

function scaleEdits(edits: VideoWhatIfEdits, w: number): VideoWhatIfEdits {
  const out = emptyVideoWhatIfEdits();
  for (const key of DELTA_EDIT_KEYS) out[key] = round1(edits[key] * w);
  out.gripWidthRatio = round2(1 + (edits.gripWidthRatio - 1) * w);
  out.benchAngleDeg = round1(edits.benchAngleDeg * w);
  out.romPct = round1(100 + (edits.romPct - 100) * w);
  out.barPathNodes = edits.barPathNodes
    ? edits.barPathNodes.map((n) => ({ phasePct: n.phasePct, dxCm: round1(n.dxCm * w), dyCm: round1(n.dyCm * w) }))
    : null;
  // Флаг режима — булев, весом не масштабируется; но в хвосте Gaussian (w≈0, все числовые правки
  // округлились в 0) он выключается вместе с ними, иначе IK прыгал бы при неизменных числах.
  const numericActive =
    DELTA_EDIT_KEYS.some((k) => Math.abs(out[k]) > 1e-9) ||
    Math.abs(out.gripWidthRatio - 1) > 1e-9 ||
    Math.abs(out.benchAngleDeg) > 1e-9 ||
    Math.abs(out.romPct - 100) > 1e-9 ||
    (Array.isArray(out.barPathNodes) &&
      out.barPathNodes.some((n) => Math.abs(n.dxCm) > 1e-9 || Math.abs(n.dyCm) > 1e-9));
  out.closedChainIk = edits.closedChainIk && numericActive;
  return out;
}

// ── Сплайн траектории грифа ─────────────────────────────────────────────────

/** Значение Catmull-Rom сегмента между p1 и p2 (t ∈ [0,1]) для одномерных значений. */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Сэмпл сплайна траектории грифа (3–5 узлов) на фазе phasePct (0..100). Узлы проходятся точно. */
export function sampleBarPathNodes(
  nodes: readonly WhatIfBarNode[] | null,
  phasePct: number,
): { dxCm: number; dyCm: number } {
  if (!nodes || nodes.length === 0) return { dxCm: 0, dyCm: 0 };
  const sorted = [...nodes].sort((a, b) =>
    a.phasePct !== b.phasePct ? a.phasePct - b.phasePct : a.dxCm - b.dxCm || a.dyCm - b.dyCm,
  );
  const phase = Number.isFinite(phasePct) ? Math.max(0, Math.min(100, phasePct)) : 0;
  if (sorted.length === 1) return { dxCm: sorted[0].dxCm, dyCm: sorted[0].dyCm };
  if (phase <= sorted[0].phasePct) return { dxCm: sorted[0].dxCm, dyCm: sorted[0].dyCm };
  const last = sorted[sorted.length - 1];
  if (phase >= last.phasePct) return { dxCm: last.dxCm, dyCm: last.dyCm };
  let i = 0;
  for (let k = 0; k < sorted.length - 1; k++) {
    if (phase >= sorted[k].phasePct && phase <= sorted[k + 1].phasePct) {
      i = k;
      break;
    }
  }
  const p1 = sorted[i];
  const p2 = sorted[i + 1];
  const span = p2.phasePct - p1.phasePct;
  if (span < 1e-6) return { dxCm: p2.dxCm, dyCm: p2.dyCm };
  const t = (phase - p1.phasePct) / span;
  const p0 = sorted[Math.max(0, i - 1)];
  const p3 = sorted[Math.min(sorted.length - 1, i + 2)];
  return {
    dxCm: round1(catmullRom(p0.dxCm, p1.dxCm, p2.dxCm, p3.dxCm, t)),
    dyCm: round1(catmullRom(p0.dyCm, p1.dyCm, p2.dyCm, p3.dyCm, t)),
  };
}

/** Базовые 3 узла сплайна (старт/середина/финиш) с нулевыми смещениями. */
export function defaultBarPathNodes(): WhatIfBarNode[] {
  return [
    { phasePct: 20, dxCm: 0, dyCm: 0 },
    { phasePct: 50, dxCm: 0, dyCm: 0 },
    { phasePct: 85, dxCm: 0, dyCm: 0 },
  ];
}

// ── Классификация упражнения ────────────────────────────────────────────────

export type WhatIfPattern = 'SQUAT' | 'HINGE' | 'PRESS' | 'PULL' | 'CURL' | 'OLYMPIC' | 'GENERAL';

export function classifyWhatIfExercise(slug?: string): WhatIfPattern {
  const s = (slug || '').toLowerCase();
  if (!s) return 'GENERAL';
  if (/(clean|snatch|jerk|power.?clean|hang.?clean|push.?press)/.test(s)) return 'OLYMPIC';
  // Сгибание ног (leg curl) — хамстринги (HINGE), а не приседание.
  if (/leg.?curl/.test(s)) return 'HINGE';
  if (/(squat|step.?up|lunge|leg.?press|leg.?extension|bulgarian)/.test(s)) return 'SQUAT';
  if (/(deadlift|rdl|romanian|hip.?thrust|glute|good.?morning|hyperextension|swing)/.test(s)) return 'HINGE';
  if (
    /(bench|dip|push.?up|chest.?press|fly|flye|ohp|overhead.?press|shoulder.?press|military|lateral.?raise|front.?raise|rear.?delt|delt.?raise)/.test(
      s,
    )
  )
    return 'PRESS';
  if (/(row|pulldown|pull.?up|pull.?down|chin.?up|face.?pull)/.test(s)) return 'PULL';
  if (/(curl)/.test(s)) return 'CURL';
  return 'GENERAL';
}

const PATTERN_EMPHASIS: Record<WhatIfPattern, Record<string, number>> = {
  SQUAT: {
    quadriceps: 1.4,
    glutes: 1.2,
    hamstrings: 0.7,
    adductors: 0.8,
    spinal_erectors: 0.9,
    calves: 0.6,
    core: 0.6,
    tibialis: 0.25,
    chest: 0.15,
    delts: 0.2,
    biceps: 0.1,
    triceps: 0.1,
    lats: 0.15,
    traps: 0.2,
    forearms: 0.2,
  },
  HINGE: {
    glutes: 1.4,
    hamstrings: 1.35,
    spinal_erectors: 1.2,
    quadriceps: 0.5,
    lats: 0.6,
    traps: 0.6,
    forearms: 0.8,
    calves: 0.4,
    core: 0.7,
    adductors: 0.3,
    chest: 0.15,
    delts: 0.25,
    biceps: 0.3,
    triceps: 0.1,
    tibialis: 0.15,
  },
  PRESS: {
    chest: 1.3,
    delts: 1.1,
    triceps: 1.2,
    forearms: 0.4,
    core: 0.4,
    lats: 0.3,
    traps: 0.3,
    biceps: 0.15,
    quadriceps: 0.15,
    glutes: 0.1,
    hamstrings: 0.1,
    adductors: 0.1,
    calves: 0.1,
    spinal_erectors: 0.25,
    tibialis: 0.05,
  },
  PULL: {
    lats: 1.4,
    traps: 1.1,
    biceps: 1.0,
    forearms: 1.2,
    delts: 0.9,
    spinal_erectors: 0.7,
    core: 0.5,
    chest: 0.3,
    triceps: 0.3,
    quadriceps: 0.1,
    glutes: 0.1,
    hamstrings: 0.15,
    adductors: 0.1,
    calves: 0.1,
    tibialis: 0.05,
  },
  CURL: {
    biceps: 1.4,
    forearms: 1.2,
    delts: 0.4,
    traps: 0.2,
    core: 0.25,
    chest: 0.1,
    triceps: 0.15,
    lats: 0.1,
    spinal_erectors: 0.15,
    quadriceps: 0.05,
    glutes: 0.05,
    hamstrings: 0.05,
    adductors: 0.05,
    calves: 0.05,
    tibialis: 0.05,
  },
  OLYMPIC: {
    quadriceps: 1.1,
    glutes: 1.1,
    hamstrings: 0.9,
    spinal_erectors: 1.1,
    traps: 1.2,
    delts: 0.8,
    calves: 0.7,
    core: 0.7,
    lats: 0.5,
    forearms: 0.9,
    triceps: 0.5,
    biceps: 0.3,
    chest: 0.3,
    adductors: 0.3,
    tibialis: 0.2,
  },
  GENERAL: {
    quadriceps: 0.8,
    glutes: 0.8,
    hamstrings: 0.7,
    adductors: 0.6,
    spinal_erectors: 0.8,
    calves: 0.6,
    chest: 0.8,
    delts: 0.8,
    biceps: 0.7,
    triceps: 0.7,
    lats: 0.8,
    traps: 0.7,
    forearms: 0.7,
    core: 0.7,
    tibialis: 0.4,
  },
};

// ── Модель пучков и групп ───────────────────────────────────────────────────

interface WhatIfMuscleDef {
  bundleId: string;
  nameRu: string;
  groupId: string;
  groupRu: string;
  /** Вес вклада моментов суставов в спрос пучка. */
  joints: Partial<Record<WhatIfJointKey, number>>;
}

const WHATIF_MUSCLES: readonly WhatIfMuscleDef[] = [
  {
    bundleId: 'rectus_femoris',
    nameRu: 'Прямая мышца бедра',
    groupId: 'quadriceps',
    groupRu: 'Квадрицепс',
    joints: { KNEE: 0.55, HIP: 0.4 },
  },
  {
    bundleId: 'vastus_lateralis',
    nameRu: 'Латеральная широкая',
    groupId: 'quadriceps',
    groupRu: 'Квадрицепс',
    joints: { KNEE: 0.7 },
  },
  {
    bundleId: 'vastus_medialis',
    nameRu: 'Медиальная широкая',
    groupId: 'quadriceps',
    groupRu: 'Квадрицепс',
    joints: { KNEE: 0.65 },
  },
  {
    bundleId: 'gluteus_maximus_superior',
    nameRu: 'Ягодичная большая (верх)',
    groupId: 'glutes',
    groupRu: 'Ягодичные',
    joints: { HIP: 0.75 },
  },
  {
    bundleId: 'gluteus_maximus_inferior',
    nameRu: 'Ягодичная большая (низ)',
    groupId: 'glutes',
    groupRu: 'Ягодичные',
    joints: { HIP: 0.7 },
  },
  {
    bundleId: 'gluteus_medius',
    nameRu: 'Ягодичная средняя',
    groupId: 'glutes',
    groupRu: 'Ягодичные',
    joints: { HIP: 0.45 },
  },
  {
    bundleId: 'adductor_magnus',
    nameRu: 'Приводящая большая',
    groupId: 'adductors',
    groupRu: 'Аддукторы',
    joints: { HIP: 0.45 },
  },
  {
    bundleId: 'biceps_femoris_longum',
    nameRu: 'Двуглавая бедра (длинная)',
    groupId: 'hamstrings',
    groupRu: 'Хамстринги',
    joints: { HIP: 0.45, KNEE: 0.35 },
  },
  {
    bundleId: 'semitendinosus_semimembranosus',
    nameRu: 'Полусухожильная/полуперепончатая',
    groupId: 'hamstrings',
    groupRu: 'Хамстринги',
    joints: { HIP: 0.4, KNEE: 0.3 },
  },
  {
    bundleId: 'erector_spinae_lumbar',
    nameRu: 'Разгибатели поясницы',
    groupId: 'spinal_erectors',
    groupRu: 'Разгибатели спины',
    joints: { LUMBAR: 0.85 },
  },
  {
    bundleId: 'erector_spinae_thoracicus',
    nameRu: 'Разгибатели грудного отдела',
    groupId: 'spinal_erectors',
    groupRu: 'Разгибатели спины',
    joints: { LUMBAR: 0.45, CERVICAL: 0.15 },
  },
  {
    bundleId: 'latissimus_dorsi_superior',
    nameRu: 'Широчайшая (верх)',
    groupId: 'lats',
    groupRu: 'Широчайшие',
    joints: { SHOULDER: 0.5, LUMBAR: 0.15 },
  },
  {
    bundleId: 'latissimus_dorsi_inferior',
    nameRu: 'Широчайшая (низ)',
    groupId: 'lats',
    groupRu: 'Широчайшие',
    joints: { SHOULDER: 0.45, LUMBAR: 0.1 },
  },
  {
    bundleId: 'trapezius_upper',
    nameRu: 'Трапециевидная (верх)',
    groupId: 'traps',
    groupRu: 'Трапеция',
    joints: { SHOULDER: 0.35, CERVICAL: 0.25 },
  },
  {
    bundleId: 'trapezius_middle',
    nameRu: 'Трапециевидная (середина)',
    groupId: 'traps',
    groupRu: 'Трапеция',
    joints: { SHOULDER: 0.35 },
  },
  {
    bundleId: 'pectoralis_major_clavicularis',
    nameRu: 'Грудная (ключичная)',
    groupId: 'chest',
    groupRu: 'Грудные',
    joints: { SHOULDER: 0.55 },
  },
  {
    bundleId: 'pectoralis_major_sternocostalis',
    nameRu: 'Грудная (грудинно-рёберная)',
    groupId: 'chest',
    groupRu: 'Грудные',
    joints: { SHOULDER: 0.6 },
  },
  {
    bundleId: 'deltoideus_anterior',
    nameRu: 'Дельтовидная передняя',
    groupId: 'delts',
    groupRu: 'Дельты',
    joints: { SHOULDER: 0.5 },
  },
  {
    bundleId: 'deltoideus_lateralis',
    nameRu: 'Дельтовидная средняя',
    groupId: 'delts',
    groupRu: 'Дельты',
    joints: { SHOULDER: 0.45 },
  },
  {
    bundleId: 'deltoideus_posterior',
    nameRu: 'Дельтовидная задняя',
    groupId: 'delts',
    groupRu: 'Дельты',
    joints: { SHOULDER: 0.35 },
  },
  {
    bundleId: 'biceps_brachii_longum',
    nameRu: 'Двуглавая плеча (длинная)',
    groupId: 'biceps',
    groupRu: 'Бицепсы',
    joints: { ELBOW: 0.55 },
  },
  {
    bundleId: 'brachioradialis',
    nameRu: 'Плечелучевая',
    groupId: 'forearms',
    groupRu: 'Предплечья',
    joints: { ELBOW: 0.35, WRIST: 0.2 },
  },
  {
    bundleId: 'triceps_brachii_longum',
    nameRu: 'Трёхглавая (длинная)',
    groupId: 'triceps',
    groupRu: 'Трицепсы',
    joints: { ELBOW: 0.6 },
  },
  {
    bundleId: 'triceps_brachii_lateralis',
    nameRu: 'Трёхглавая (латеральная)',
    groupId: 'triceps',
    groupRu: 'Трицепсы',
    joints: { ELBOW: 0.5 },
  },
  {
    bundleId: 'gastrocnemius_medialis',
    nameRu: 'Икроножная (медиальная)',
    groupId: 'calves',
    groupRu: 'Голени',
    joints: { ANKLE: 0.55, KNEE: 0.15 },
  },
  {
    bundleId: 'gastrocnemius_lateralis',
    nameRu: 'Икроножная (латеральная)',
    groupId: 'calves',
    groupRu: 'Голени',
    joints: { ANKLE: 0.5, KNEE: 0.12 },
  },
  { bundleId: 'soleus', nameRu: 'Камбаловидная', groupId: 'calves', groupRu: 'Голени', joints: { ANKLE: 0.6 } },
  {
    bundleId: 'tibialis_anterior',
    nameRu: 'Передняя большеберцовая',
    groupId: 'tibialis',
    groupRu: 'Передняя голень',
    joints: { ANKLE: 0.25 },
  },
  { bundleId: 'rectus_abdominis', nameRu: 'Прямая живота', groupId: 'core', groupRu: 'Кор', joints: { LUMBAR: 0.35 } },
  { bundleId: 'external_oblique', nameRu: 'Наружная косая', groupId: 'core', groupRu: 'Кор', joints: { LUMBAR: 0.32 } },
  {
    bundleId: 'flexor_carpi_radialis',
    nameRu: 'Сгибатель кисти',
    groupId: 'forearms',
    groupRu: 'Предплечья',
    joints: { WRIST: 0.3, ELBOW: 0.1 },
  },
  {
    bundleId: 'extensor_carpi_ulnaris',
    nameRu: 'Разгибатель кисти',
    groupId: 'forearms',
    groupRu: 'Предплечья',
    joints: { WRIST: 0.25, ELBOW: 0.1 },
  },
];

/** Geometry modifiers (docs/1 §6.3): множители спроса пучков от параметров инвентаря/постановки. */
function geometryModifiers(
  edits: VideoWhatIfEdits,
  pattern: WhatIfPattern,
  flareEdited: number | null,
): Record<string, number> {
  const mods: Record<string, number> = {};
  const mul = (id: string, f: number) => {
    mods[id] = (mods[id] ?? 1) * f;
  };
  // Нижняя часть тела: постановка стоп и разворот носков имеют смысл только для приседания/тяги/олимпийских.
  const lowerBody = pattern === 'SQUAT' || pattern === 'HINGE' || pattern === 'OLYMPIC';
  // Жим/тяга — хват; скамья — только жим (иначе присед получал бы +20% грудной в beforePct).
  const gripPattern = pattern === 'PRESS' || pattern === 'PULL' || pattern === 'OLYMPIC';
  // Постановка стоп
  if (lowerBody) {
    if (edits.stanceWidthCm > 5) mul('adductor_magnus', 1.25);
    else if (edits.stanceWidthCm < -5) mul('adductor_magnus', 0.85);
    // Разворот носков 0..45°: 0.9× при 0° → 1.15× при 30°+
    const toe = Math.max(0, Math.min(30, edits.toeOutDeg));
    mul('gluteus_maximus_inferior', 0.9 + 0.25 * (toe / 30));
  }
  // Хват (жим/тяга)
  if (gripPattern) {
    if (edits.gripWidthRatio < 0.9) {
      mul('triceps_brachii_longum', 1.2);
      mul('triceps_brachii_lateralis', 1.2);
    } else if (edits.gripWidthRatio > 1.1) {
      mul('pectoralis_major_clavicularis', 1.15);
      mul('pectoralis_major_sternocostalis', 1.15);
    }
  }
  // Скамья — только жим
  if (pattern === 'PRESS') {
    if (edits.benchAngleDeg >= 30) mul('pectoralis_major_clavicularis', 1.35);
    else if (edits.benchAngleDeg <= 10) mul('pectoralis_major_sternocostalis', 1.2);
  }
  // Отведение локтей
  if (flareEdited !== null) {
    if (pattern === 'PRESS') {
      if (flareEdited >= 60) mul('deltoideus_anterior', 1.25);
      else mul('pectoralis_major_sternocostalis', 1.2);
    } else if (pattern === 'PULL') {
      if (flareEdited >= 60) mul('deltoideus_posterior', 1.3);
      else mul('latissimus_dorsi_superior', 1.25);
    }
  }
  return mods;
}

// ── Метрики позы ────────────────────────────────────────────────────────────

interface RawAngles {
  elbowLeft: number | null;
  elbowRight: number | null;
  shoulderLeft: number | null;
  shoulderRight: number | null;
  hipLeft: number | null;
  hipRight: number | null;
  kneeLeft: number | null;
  kneeRight: number | null;
  ankleLeft: number | null;
  ankleRight: number | null;
  trunkFromVertical: number | null;
  elbowFlareLeft: number | null;
  elbowFlareRight: number | null;
  forearmStackLeft: number | null;
  forearmStackRight: number | null;
  wristDeviationLeft: number | null;
  wristDeviationRight: number | null;
}

function emptyRawAngles(): RawAngles {
  return {
    elbowLeft: null,
    elbowRight: null,
    shoulderLeft: null,
    shoulderRight: null,
    hipLeft: null,
    hipRight: null,
    kneeLeft: null,
    kneeRight: null,
    ankleLeft: null,
    ankleRight: null,
    trunkFromVertical: null,
    elbowFlareLeft: null,
    elbowFlareRight: null,
    forearmStackLeft: null,
    forearmStackRight: null,
    wristDeviationLeft: null,
    wristDeviationRight: null,
  };
}

const IDX = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_TOE: 31,
  RIGHT_TOE: 32,
} as const;

function verticalDeviationDeg(v: P2): number {
  const n = len2(v);
  if (n < 1e-9) return 0;
  return (Math.acos(Math.min(1, Math.abs(v.y) / n)) * 180) / Math.PI;
}

function measureAngles(work: ReadonlyArray<P2 | null>): RawAngles {
  const m = emptyRawAngles();
  const p = (i: number): P2 | null => work[i] ?? null;
  const shL = p(IDX.LEFT_SHOULDER);
  const shR = p(IDX.RIGHT_SHOULDER);
  const elL = p(IDX.LEFT_ELBOW);
  const elR = p(IDX.RIGHT_ELBOW);
  const wrL = p(IDX.LEFT_WRIST);
  const wrR = p(IDX.RIGHT_WRIST);
  const hipL = p(IDX.LEFT_HIP);
  const hipR = p(IDX.RIGHT_HIP);
  const knL = p(IDX.LEFT_KNEE);
  const knR = p(IDX.RIGHT_KNEE);
  const anL = p(IDX.LEFT_ANKLE);
  const anR = p(IDX.RIGHT_ANKLE);
  const toeL = p(IDX.LEFT_TOE);
  const toeR = p(IDX.RIGHT_TOE);
  const idxL = p(IDX.LEFT_INDEX);
  const idxR = p(IDX.RIGHT_INDEX);
  const shoulderMid = shL && shR ? mid2(shL, shR) : null;
  const hipMid = hipL && hipR ? mid2(hipL, hipR) : null;
  // Опорная точка плеча/корпуса — ипсилатеральный таз (как в applyPoseEdits: arm.hip/leg.sh),
  // fallback на середину/противоположный таз. Иначе в фронтальной проекции кламп и отчёт расходятся на 5–15°.
  const hipRefL = hipL ?? hipMid ?? hipR;
  const hipRefR = hipR ?? hipMid ?? hipL;
  const torsoL = shL && hipRefL ? sub2(shL, hipRefL) : null;
  const torsoR = shR && hipRefR ? sub2(shR, hipRefR) : null;

  if (shL && elL && wrL) m.elbowLeft = round1(angleAt2(shL, elL, wrL));
  if (shR && elR && wrR) m.elbowRight = round1(angleAt2(shR, elR, wrR));
  if (torsoL && shL && elL && hipRefL) {
    m.shoulderLeft = round1(angleAt2(hipRefL, shL, elL));
    m.elbowFlareLeft = round1(Math.max(0, 180 - angleDegBetween(torsoL, sub2(elL, shL))));
  }
  if (torsoR && shR && elR && hipRefR) {
    m.shoulderRight = round1(angleAt2(hipRefR, shR, elR));
    m.elbowFlareRight = round1(Math.max(0, 180 - angleDegBetween(torsoR, sub2(elR, shR))));
  }
  if (elL && wrL) m.forearmStackLeft = round1(verticalDeviationDeg(sub2(wrL, elL)));
  if (elR && wrR) m.forearmStackRight = round1(verticalDeviationDeg(sub2(wrR, elR)));
  if (elL && wrL && idxL) m.wristDeviationLeft = round1(angleDegBetween(sub2(wrL, elL), sub2(idxL, wrL)));
  if (elR && wrR && idxR) m.wristDeviationRight = round1(angleDegBetween(sub2(wrR, elR), sub2(idxR, wrR)));

  if (hipL && knL && shL) m.hipLeft = round1(angleAt2(shL, hipL, knL));
  if (hipR && knR && shR) m.hipRight = round1(angleAt2(shR, hipR, knR));
  if (knL && hipL && anL) m.kneeLeft = round1(angleAt2(hipL, knL, anL));
  if (knR && hipR && anR) m.kneeRight = round1(angleAt2(hipR, knR, anR));
  // Голеностоп — только при видимом носке (иначе угол 0° был бы выдумкой, а правка не применялась бы).
  if (knL && anL && toeL) m.ankleLeft = round1(angleAt2(knL, anL, toeL));
  if (knR && anR && toeR) m.ankleRight = round1(angleAt2(knR, anR, toeR));

  if (hipMid && shoulderMid) m.trunkFromVertical = round1(verticalDeviationDeg(sub2(shoulderMid, hipMid)));
  return m;
}

// ── Применение правок к позе ────────────────────────────────────────────────

interface RotateAngleResult {
  applied: boolean;
  clamped: boolean;
}

/**
 * Поворачивает точку C (и все downstream) вокруг B так, чтобы внутренний угол A–B–C
 * изменился на delta. Для большинства суставов положительный delta = сгибание (угол уменьшается);
 * для плеча (flexDecreasesAngle=false) сгибание УВЕЛИЧИВАЕТ угол hip–shoulder–elbow (рука вниз ≈ 0°).
 * Целевой угол клампится в ROM [min..max] (max ≤ 180°); длины звеньев B→C и C→downstream сохраняются.
 */
function rotateJointForFlex(
  work: Array<P2 | null>,
  idxA: number,
  idxB: number,
  idxC: number,
  downstream: readonly number[],
  deltaDeg: number,
  rom: { min: number; max: number },
  label: string,
  romClamped: string[],
  flexDecreasesAngle = true,
): RotateAngleResult {
  const a = work[idxA];
  const b = work[idxB];
  const c = work[idxC];
  if (!a || !b || !c || Math.abs(deltaDeg) < 1e-6) return { applied: false, clamped: false };
  const oldAngle = angleAt2(a, b, c);
  const targetDelta = flexDecreasesAngle ? -deltaDeg : deltaDeg;
  const rawTarget = oldAngle + targetDelta;
  const target = Math.min(rom.max, Math.max(rom.min, rawTarget));
  const clamped = Math.abs(target - rawTarget) > 0.05;
  if (clamped) romClamped.push(label);
  const step = target - oldAngle;
  if (Math.abs(step) < 1e-6) return { applied: false, clamped };
  // Выбираем направление поворота (+/−), при котором внутренний угол идёт к target.
  let bestSign = 1;
  let bestErr = Infinity;
  for (const sign of [1, -1]) {
    const nc = rotatePoint(c, b, sign * step);
    const nextAngle = angleAt2(a, b, nc);
    const err = Math.abs(nextAngle - target);
    if (err < bestErr) {
      bestErr = err;
      bestSign = sign;
    }
  }
  const deltaAngle = bestSign * step;
  const targets = new Set<number>([idxC, ...downstream]);
  for (const i of targets) {
    const pt = work[i];
    if (pt) work[i] = rotatePoint(pt, b, deltaAngle);
  }
  return { applied: true, clamped };
}

/**
 * Поворачивает точку C (и downstream) вокруг B так, чтобы измеряемая величина (угол/отклонение)
 * стала максимально близкой к targetDeg. Направление поворота (+/−) выбирается детерминированно.
 */
function rotateTowardAngle(
  work: Array<P2 | null>,
  idxB: number,
  idxC: number,
  downstream: readonly number[],
  measure: () => number | null,
  targetDeg: number,
): number | null {
  const b = work[idxB];
  const c = work[idxC];
  if (!b || !c || !Number.isFinite(targetDeg)) return null;
  const oldVal = measure();
  if (oldVal === null) return null;
  const diff = targetDeg - oldVal;
  if (Math.abs(diff) < 1e-6) return null;
  const step = Math.max(-179, Math.min(179, diff));
  let bestSign = 1;
  let bestErr = Infinity;
  for (const sign of [1, -1]) {
    const targets = Array.from(new Set<number>([idxC, ...downstream]));
    const saved = targets.map((i) => work[i]);
    for (const i of targets) {
      const pt = work[i];
      if (pt) work[i] = rotatePoint(pt, b, sign * step);
    }
    const v = measure();
    targets.forEach((i, k) => {
      work[i] = saved[k] ?? null;
    });
    if (v === null) continue;
    const err = Math.abs(v - targetDeg);
    if (err < bestErr) {
      bestErr = err;
      bestSign = sign;
    }
  }
  const applied = bestSign * step;
  for (const i of new Set<number>([idxC, ...downstream])) {
    const pt = work[i];
    if (pt) work[i] = rotatePoint(pt, b, applied);
  }
  return applied;
}

const ARM_DOWNSTREAM = {
  left: [IDX.LEFT_ELBOW, IDX.LEFT_WRIST, 17, 19, 21],
  right: [IDX.RIGHT_ELBOW, IDX.RIGHT_WRIST, 18, 20, 22],
};
const FOREARM_DOWNSTREAM = {
  left: [IDX.LEFT_WRIST, 17, 19, 21],
  right: [IDX.RIGHT_WRIST, 18, 20, 22],
};
const HAND_INDICES = {
  left: [17, 19, 21],
  right: [18, 20, 22],
};
const THIGH_DOWNSTREAM = {
  left: [IDX.LEFT_KNEE, IDX.LEFT_ANKLE, IDX.LEFT_HEEL, IDX.LEFT_TOE],
  right: [IDX.RIGHT_KNEE, IDX.RIGHT_ANKLE, IDX.RIGHT_HEEL, IDX.RIGHT_TOE],
};
const SHANK_DOWNSTREAM = {
  left: [IDX.LEFT_ANKLE, IDX.LEFT_HEEL, IDX.LEFT_TOE],
  right: [IDX.RIGHT_ANKLE, IDX.RIGHT_HEEL, IDX.RIGHT_TOE],
};
interface AppliedPose {
  work: Array<P2 | null>;
  romClamped: string[];
  editable: Array<P2 | null>;
  closedChain: WhatIfClosedChainInfo;
}

interface ClosedChainIkOptions {
  /**
   * Смещение точки грифа относительно факта, px (barEditedPx − barFactPx); каждая кисть получает
   * цель = своё фактовое запястье + это смещение (сохраняется постановка/хват, в т.ч. во фронтальной
   * проекции и без трека грифа). null — цель совпадает с фактовым запястьем (pinned grip).
   */
  barDeltaPx: P2 | null;
  /** Масштаб px→см для невязки. */
  cmPerPx: number;
}

function facingDirection(work: ReadonlyArray<P2 | null>): number {
  const nose = work[IDX.NOSE];
  const hipL = work[IDX.LEFT_HIP];
  const hipR = work[IDX.RIGHT_HIP];
  const hipMid = hipL && hipR ? mid2(hipL, hipR) : (hipL ?? hipR ?? null);
  if (nose && hipMid && Math.abs(nose.x - hipMid.x) > 1e-4) return nose.x >= hipMid.x ? 1 : -1;
  const shL = work[IDX.LEFT_SHOULDER];
  const shR = work[IDX.RIGHT_SHOULDER];
  const shMid = shL && shR ? mid2(shL, shR) : (shL ?? shR ?? null);
  if (shMid && hipMid && Math.abs(shMid.x - hipMid.x) > 1e-4) return shMid.x >= hipMid.x ? 1 : -1;
  return 1;
}

/**
 * Применяет правки к копии позы (px). Вход не мутируется.
 * Если передан closedChain (и edits.closedChainIk === true), после стандартных правок выполняется
 * детерминированный 2D Two-Bone IK post-pass: кисти — к цели грифа, стопы — к позиции после stance-width.
 */
function applyPoseEdits(
  fact: ReadonlyArray<P2 | null>,
  edits: VideoWhatIfEdits,
  pxPerCm: number,
  plane: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT',
  closedChain?: ClosedChainIkOptions | null,
): AppliedPose {
  const work: Array<P2 | null> = fact.map((p) => (p ? { x: p.x, y: p.y } : null));
  const romClamped: string[] = [];
  const e = edits;
  const facing = facingDirection(work);
  const hipL = work[IDX.LEFT_HIP];
  const hipR = work[IDX.RIGHT_HIP];
  const hipMid = hipL && hipR ? mid2(hipL, hipR) : (hipL ?? hipR ?? null);
  const shL = work[IDX.LEFT_SHOULDER];
  const shR = work[IDX.RIGHT_SHOULDER];
  const shoulderMid = shL && shR ? mid2(shL, shR) : (shL ?? shR ?? null);

  // 1. Корпус: наклон/поясница/таз/грудной — поворот верхней части тела вокруг середины таза.
  const torsoDeg = (e.torsoLeanDeg + e.lumbarDeltaDeg + 0.5 * e.pelvicTiltDeg + 0.6 * e.thoracicDeltaDeg) * facing;
  if (hipMid && Math.abs(torsoDeg) > 1e-6) {
    const upper = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
    for (const i of upper) {
      const pt = work[i];
      if (pt) work[i] = rotatePoint(pt, hipMid, torsoDeg);
    }
  }
  // 2. Шея/голова C1–C7 (центр плеч пересчитывается после наклона корпуса, иначе голова отрывается от шеи).
  const shLaNow = work[IDX.LEFT_SHOULDER];
  const shRaNow = work[IDX.RIGHT_SHOULDER];
  const shoulderMidNow = shLaNow && shRaNow ? mid2(shLaNow, shRaNow) : (shLaNow ?? shRaNow ?? null);
  if (shoulderMidNow && Math.abs(e.cervicalDeltaDeg) > 1e-6) {
    const head = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (const i of head) {
      const pt = work[i];
      if (pt) work[i] = rotatePoint(pt, shoulderMidNow, e.cervicalDeltaDeg * facing);
    }
  }
  // 3. Сдвиг таза/корпуса вперёд (к лицу на кадре): верх тела сдвигается, стопы/колени стоят.
  if (Math.abs(e.hipShiftCm) > 1e-6) {
    const shiftX = e.hipShiftCm * facing * pxPerCm;
    const upper = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
    for (const i of upper) {
      const pt = work[i];
      if (pt) work[i] = { x: pt.x + shiftX, y: pt.y };
    }
  }

  // 4. Руки.
  const armSides: Array<{
    side: 'left' | 'right';
    sh: number;
    el: number;
    wr: number;
    idx: number;
    downArm: readonly number[];
    downFore: readonly number[];
    hand: readonly number[];
    hip: number;
  }> = [
    {
      side: 'left',
      sh: IDX.LEFT_SHOULDER,
      el: IDX.LEFT_ELBOW,
      wr: IDX.LEFT_WRIST,
      idx: IDX.LEFT_INDEX,
      downArm: ARM_DOWNSTREAM.left,
      downFore: FOREARM_DOWNSTREAM.left,
      hand: HAND_INDICES.left,
      hip: IDX.LEFT_HIP,
    },
    {
      side: 'right',
      sh: IDX.RIGHT_SHOULDER,
      el: IDX.RIGHT_ELBOW,
      wr: IDX.RIGHT_WRIST,
      idx: IDX.RIGHT_INDEX,
      downArm: ARM_DOWNSTREAM.right,
      downFore: FOREARM_DOWNSTREAM.right,
      hand: HAND_INDICES.right,
      hip: IDX.RIGHT_HIP,
    },
  ];
  for (const arm of armSides) {
    // Плечо: сгибание/разгибание.
    if (Math.abs(e.shoulderFlexDeg) > 1e-6) {
      rotateJointForFlex(
        work,
        arm.hip,
        arm.sh,
        arm.el,
        arm.downArm,
        e.shoulderFlexDeg,
        WHATIF_JOINT_ROM_DEG.SHOULDER,
        `SHOULDER_${arm.side === 'left' ? 'LEFT' : 'RIGHT'}`,
        romClamped,
        false,
      );
    }
    // Разведение локтей (flare) — поворот плеча вокруг плечевого сустава.
    if (Math.abs(e.elbowFlareDeg) > 1e-6) {
      const measureFlare = (): number | null => {
        const e2 = work[arm.el];
        const s2 = work[arm.sh];
        const h2 = work[arm.hip];
        if (!e2 || !s2 || !h2) return null;
        return Math.max(0, 180 - angleDegBetween(sub2(s2, h2), sub2(e2, s2)));
      };
      const oldFlare = measureFlare();
      if (oldFlare !== null) {
        const applied = rotateTowardAngle(
          work,
          arm.sh,
          arm.el,
          arm.downArm,
          measureFlare,
          Math.max(0, oldFlare + e.elbowFlareDeg),
        );
        // Forearm Stack: после разворота плеча возвращаем предплечью исходное направление (кисть держит снаряд).
        if (applied !== null) {
          const newElbow = work[arm.el];
          if (newElbow) {
            for (const i of arm.downFore) {
              const pt = work[i];
              if (pt) work[i] = rotatePoint(pt, newElbow, -applied);
            }
          }
        }
      }
    }
    // Локоть: сгибание/разгибание.
    if (Math.abs(e.elbowFlexDeg) > 1e-6) {
      rotateJointForFlex(
        work,
        arm.sh,
        arm.el,
        arm.wr,
        arm.downFore,
        e.elbowFlexDeg,
        WHATIF_JOINT_ROM_DEG.ELBOW,
        `ELBOW_${arm.side === 'left' ? 'LEFT' : 'RIGHT'}`,
        romClamped,
      );
    }
    // Предплечье (stack): отклонение от вертикали (0..90°).
    if (Math.abs(e.forearmStackDeg) > 1e-6) {
      const measureStack = (): number | null => {
        const el2 = work[arm.el];
        const wr2 = work[arm.wr];
        if (!el2 || !wr2) return null;
        return verticalDeviationDeg(sub2(wr2, el2));
      };
      const oldStack = measureStack();
      if (oldStack !== null) {
        const target = Math.max(0, Math.min(90, oldStack + e.forearmStackDeg));
        rotateTowardAngle(work, arm.el, arm.wr, arm.downFore, measureStack, target);
      }
    }
    // Кисть: залом/отклонение от оси предплечья (0..180°).
    if (Math.abs(e.wristExtDeg) > 1e-6) {
      const measureWrist = (): number | null => {
        const el2 = work[arm.el];
        const wr2 = work[arm.wr];
        const ix2 = work[arm.idx];
        if (!el2 || !wr2 || !ix2) return null;
        return angleDegBetween(sub2(wr2, el2), sub2(ix2, wr2));
      };
      const oldWrist = measureWrist();
      if (oldWrist !== null) {
        const target = Math.max(0, Math.min(180, oldWrist + e.wristExtDeg));
        rotateTowardAngle(work, arm.wr, arm.idx, arm.hand, measureWrist, target);
      }
    }
  }

  // 5. Ноги.
  const legSides: Array<{
    side: 'left' | 'right';
    sh: number;
    hip: number;
    kn: number;
    an: number;
    heel: number;
    toe: number;
    downThigh: readonly number[];
    downShank: readonly number[];
  }> = [
    {
      side: 'left',
      sh: IDX.LEFT_SHOULDER,
      hip: IDX.LEFT_HIP,
      kn: IDX.LEFT_KNEE,
      an: IDX.LEFT_ANKLE,
      heel: IDX.LEFT_HEEL,
      toe: IDX.LEFT_TOE,
      downThigh: THIGH_DOWNSTREAM.left,
      downShank: SHANK_DOWNSTREAM.left,
    },
    {
      side: 'right',
      sh: IDX.RIGHT_SHOULDER,
      hip: IDX.RIGHT_HIP,
      kn: IDX.RIGHT_KNEE,
      an: IDX.RIGHT_ANKLE,
      heel: IDX.RIGHT_HEEL,
      toe: IDX.RIGHT_TOE,
      downThigh: THIGH_DOWNSTREAM.right,
      downShank: SHANK_DOWNSTREAM.right,
    },
  ];
  const frontal = plane === 'FRONTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';
  // Цели замкнутой цепи для стоп: позиция голеностопа сразу после stance-width и до hip/knee-поворотов.
  const plantedAnkles: { left: P2 | null; right: P2 | null } = { left: null, right: null };
  for (const leg of legSides) {
    // Ширина постановки (фронтальная плоскость): раздвигаем ногу от центра таза.
    if (Math.abs(e.stanceWidthCm) > 1e-6 && frontal) {
      const hipPt = work[leg.hip];
      const knPt = work[leg.kn];
      if (hipPt && knPt) {
        const centerX = hipMid ? hipMid.x : hipPt.x;
        const outDir = Math.abs(knPt.x - centerX) > 1e-4 ? Math.sign(knPt.x - centerX) : leg.side === 'left' ? -1 : 1;
        const dx = (outDir * (e.stanceWidthCm * pxPerCm)) / 2;
        for (const i of [leg.kn, leg.an, leg.heel, leg.toe]) {
          const pt = work[i];
          if (pt) work[i] = { x: pt.x + dx, y: pt.y };
        }
      }
    }
    if (closedChain) {
      const anNow = work[leg.an];
      if (anNow) plantedAnkles[leg.side] = { x: anNow.x, y: anNow.y };
    }
    // ТБС: сгибание/разгибание.
    if (Math.abs(e.hipFlexDeg) > 1e-6) {
      rotateJointForFlex(
        work,
        leg.sh,
        leg.hip,
        leg.kn,
        leg.downThigh,
        e.hipFlexDeg,
        WHATIF_JOINT_ROM_DEG.HIP,
        `HIP_${leg.side === 'left' ? 'LEFT' : 'RIGHT'}`,
        romClamped,
      );
    }
    // Колено: сгибание/разгибание.
    if (Math.abs(e.kneeFlexDeg) > 1e-6) {
      rotateJointForFlex(
        work,
        leg.hip,
        leg.kn,
        leg.an,
        leg.downShank,
        e.kneeFlexDeg,
        WHATIF_JOINT_ROM_DEG.KNEE,
        `KNEE_${leg.side === 'left' ? 'LEFT' : 'RIGHT'}`,
        romClamped,
      );
    }
    // Голеностоп: дорсифлексия/подошвенное сгибание.
    if (Math.abs(e.ankleFlexDeg) > 1e-6) {
      rotateJointForFlex(
        work,
        leg.kn,
        leg.an,
        leg.toe,
        [leg.heel, leg.toe],
        e.ankleFlexDeg,
        WHATIF_JOINT_ROM_DEG.ANKLE,
        `ANKLE_${leg.side === 'left' ? 'LEFT' : 'RIGHT'}`,
        romClamped,
      );
    }
    // Пятка: подъём/опускание (виртуальный каблук) со сдвигом голеностопа; длина голени сохраняется.
    if (Math.abs(e.heelLiftCm) > 1e-6) {
      const kn = work[leg.kn];
      const an = work[leg.an];
      const heel = work[leg.heel];
      if (kn && an) {
        const dy = -e.heelLiftCm * pxPerCm; // + вверх (y вниз)
        const target = { x: an.x, y: an.y + dy };
        const lShank = len2(sub2(an, kn));
        const dir = sub2(target, kn);
        const dLen = len2(dir);
        const newAn = dLen > 1e-6 ? add2(kn, { x: (dir.x / dLen) * lShank, y: (dir.y / dLen) * lShank }) : target;
        const shift = sub2(newAn, an);
        work[leg.an] = newAn;
        if (heel) work[leg.heel] = add2(heel, shift);
      }
    }
    // Колени: вальгус(+) / варус(−) — визуально во фронтальной/диагональной проекции.
    if (Math.abs(e.kneeValgusDeg) > 1e-6 && frontal) {
      const hipPt = work[leg.hip];
      const knPt = work[leg.kn];
      const anPt = work[leg.an];
      if (hipPt && knPt && anPt) {
        const centerX = hipMid ? hipMid.x : hipPt.x;
        const toward = centerX - knPt.x;
        const dir = Math.abs(toward) > 1e-4 ? Math.sign(toward) : leg.side === 'left' ? 1 : -1;
        // В экранных координатах (y вниз) положительный поворот бедра уводит колено НАРУЖУ,
        // поэтому для движения внутрь (вальгус) знак поворота противоположен направлению к центру.
        const valgus = -e.kneeValgusDeg * dir;
        // Поворачиваем бедро (квадрицепс) к центру и переносим голень/стопу, сохраняя длины.
        const thighVec = sub2(knPt, hipPt);
        const rotatedKnee = rotatePoint({ x: hipPt.x + thighVec.x, y: hipPt.y + thighVec.y }, hipPt, valgus);
        const kneeShift = sub2(rotatedKnee, knPt);
        work[leg.kn] = rotatedKnee;
        for (const i of [leg.an, leg.heel, leg.toe]) {
          const pt = work[i];
          if (pt) work[i] = add2(pt, kneeShift);
        }
      }
    }
  }

  // 6. Замкнутая цепь (Two-Bone IK, 2D): руки — кисти на грифе, ноги — стопы на опоре.
  let closedChainInfo: WhatIfClosedChainInfo = {
    enabled: false,
    armsSolved: 0,
    legsSolved: 0,
    residualCm: 0,
    reachClamped: false,
  };
  if (closedChain) {
    let armsSolved = 0;
    let legsSolved = 0;
    let maxResidualPx = 0;
    let reachClamped = false;
    for (const arm of armSides) {
      const sh = work[arm.sh];
      const el = work[arm.el];
      const wr = work[arm.wr];
      if (!sh || !el || !wr) continue;
      const factWrist = fact[arm.wr];
      if (!factWrist) continue;
      // Каждая кисть сохраняет своё смещение относительно грифа (фактовое запястье + сдвиг грифа),
      // поэтому хват не «схлопывается» в одну точку во фронтальной проекции и без трека.
      const delta = closedChain.barDeltaPx;
      const target = { x: factWrist.x + (delta?.x ?? 0), y: factWrist.y + (delta?.y ?? 0) };
      const l1 = len2(sub2(sh, el));
      const l2 = len2(sub2(el, wr));
      if (l1 <= 0 || l2 <= 0) continue;
      const sol = solveTwoBoneIk2D(sh, target, l1, l2, el);
      if (!sol) continue;
      const oldElbow = { x: el.x, y: el.y };
      const oldWrist = { x: wr.x, y: wr.y };
      moveRigidLimb(work, arm.downFore, oldElbow, sol.mid, oldWrist, sol.end);
      work[arm.el] = { x: sol.mid.x, y: sol.mid.y };
      armsSolved += 1;
      if (sol.reachClamped) reachClamped = true;
      if (sol.residualPx > maxResidualPx) maxResidualPx = sol.residualPx;
    }
    for (const leg of legSides) {
      const target = plantedAnkles[leg.side];
      if (!target) continue;
      const hip = work[leg.hip];
      const kn = work[leg.kn];
      const an = work[leg.an];
      if (!hip || !kn || !an) continue;
      const l1 = len2(sub2(hip, kn));
      const l2 = len2(sub2(kn, an));
      if (l1 <= 0 || l2 <= 0) continue;
      const sol = solveTwoBoneIk2D(hip, target, l1, l2, kn);
      if (!sol) continue;
      const oldKnee = { x: kn.x, y: kn.y };
      const oldAnkle = { x: an.x, y: an.y };
      moveRigidLimb(work, leg.downShank, oldKnee, sol.mid, oldAnkle, sol.end);
      work[leg.kn] = { x: sol.mid.x, y: sol.mid.y };
      legsSolved += 1;
      if (sol.reachClamped) reachClamped = true;
      if (sol.residualPx > maxResidualPx) maxResidualPx = sol.residualPx;
    }
    closedChainInfo = {
      enabled: true,
      armsSolved,
      legsSolved,
      residualCm: round1(maxResidualPx * closedChain.cmPerPx),
      reachClamped,
    };
  }

  return { work, romClamped, editable: work, closedChain: closedChainInfo };
}

// ── Моменты и распределение нагрузки ────────────────────────────────────────

interface Segment {
  id: string;
  massKg: number;
  xPx: number;
}

function buildSegments(work: ReadonlyArray<P2 | null>, bodyMassKg: number, sex: Sex): Segment[] {
  const frac = normalizedBodyFractions(sex);
  const mass = (seg: keyof typeof frac) => Math.max(0, bodyMassKg) * (frac[seg]?.massFraction ?? 0);
  const segs: Segment[] = [];
  const p = (i: number) => work[i] ?? null;
  const lerpX = (a: P2, b: P2, t: number): number => a.x + (b.x - a.x) * t;

  const shL = p(IDX.LEFT_SHOULDER);
  const shR = p(IDX.RIGHT_SHOULDER);
  const hipL = p(IDX.LEFT_HIP);
  const hipR = p(IDX.RIGHT_HIP);
  const nose = p(IDX.NOSE);
  const shMid = shL && shR ? mid2(shL, shR) : (shL ?? shR ?? null);
  const hipMid = hipL && hipR ? mid2(hipL, hipR) : (hipL ?? hipR ?? null);

  if (shMid && hipMid) {
    const trunkSpec = frac.trunk;
    segs.push({ id: 'trunk', massKg: mass('trunk'), xPx: lerpX(hipMid, shMid, trunkSpec?.comRatio ?? 0.44) });
  }
  if (shMid && nose) {
    segs.push({ id: 'head', massKg: mass('head'), xPx: lerpX(shMid, nose, frac.head?.comRatio ?? 0.5) });
  }
  const limbs: Array<{
    side: string;
    sh: P2 | null;
    el: P2 | null;
    wr: P2 | null;
    idx: P2 | null;
    hip: P2 | null;
    kn: P2 | null;
    an: P2 | null;
    toe: P2 | null;
  }> = [
    {
      side: 'L',
      sh: p(IDX.LEFT_SHOULDER),
      el: p(IDX.LEFT_ELBOW),
      wr: p(IDX.LEFT_WRIST),
      idx: p(IDX.LEFT_INDEX),
      hip: p(IDX.LEFT_HIP),
      kn: p(IDX.LEFT_KNEE),
      an: p(IDX.LEFT_ANKLE),
      toe: p(IDX.LEFT_TOE),
    },
    {
      side: 'R',
      sh: p(IDX.RIGHT_SHOULDER),
      el: p(IDX.RIGHT_ELBOW),
      wr: p(IDX.RIGHT_WRIST),
      idx: p(IDX.RIGHT_INDEX),
      hip: p(IDX.RIGHT_HIP),
      kn: p(IDX.RIGHT_KNEE),
      an: p(IDX.RIGHT_ANKLE),
      toe: p(IDX.RIGHT_TOE),
    },
  ];
  for (const l of limbs) {
    if (l.sh && l.el)
      segs.push({
        id: `upperArm${l.side}`,
        massKg: mass('upperArm'),
        xPx: lerpX(l.sh, l.el, frac.upperArm?.comRatio ?? 0.577),
      });
    if (l.el && l.wr)
      segs.push({
        id: `forearm${l.side}`,
        massKg: mass('forearm'),
        xPx: lerpX(l.el, l.wr, frac.forearm?.comRatio ?? 0.457),
      });
    if (l.wr && l.idx)
      segs.push({ id: `hand${l.side}`, massKg: mass('hand'), xPx: lerpX(l.wr, l.idx, frac.hand?.comRatio ?? 0.506) });
    if (l.hip && l.kn)
      segs.push({
        id: `thigh${l.side}`,
        massKg: mass('thigh'),
        xPx: lerpX(l.hip, l.kn, frac.thigh?.comRatio ?? 0.409),
      });
    if (l.kn && l.an)
      segs.push({ id: `shank${l.side}`, massKg: mass('shank'), xPx: lerpX(l.kn, l.an, frac.shank?.comRatio ?? 0.439) });
    if (l.an && l.toe)
      segs.push({ id: `foot${l.side}`, massKg: mass('foot'), xPx: lerpX(l.an, l.toe, frac.foot?.comRatio ?? 0.5) });
  }
  return segs.filter((s) => Number.isFinite(s.xPx) && s.massKg > 0);
}

function jointMomentNm(
  jointX: number,
  segmentIds: readonly string[],
  segById: ReadonlyMap<string, Segment>,
  barKg: number,
  barX: number | null,
  useBar: boolean,
  mPerPx: number,
): { momentNm: number; leverCm: number | null } {
  let moment = 0;
  let lever = 0;
  for (const id of segmentIds) {
    const s = segById.get(id);
    if (!s) continue;
    const dx = Math.abs(s.xPx - jointX);
    if (dx > lever) lever = dx;
    moment += s.massKg * GRAVITY * dx * mPerPx;
  }
  if (useBar && barX !== null && barKg > 0) {
    const dx = Math.abs(barX - jointX);
    if (dx > lever) lever = dx;
    moment += barKg * GRAVITY * dx * mPerPx;
  }
  return {
    momentNm: round1(moment),
    leverCm: lever > 0 ? round1(lever * mPerPx * 100) : 0,
  };
}

const ALL_UPPER_SEGMENTS = [
  'trunk',
  'head',
  'upperArmL',
  'forearmL',
  'handL',
  'upperArmR',
  'forearmR',
  'handR',
] as const;

function computeMoments(
  work: ReadonlyArray<P2 | null>,
  barPx: P2 | null,
  loadKg: number,
  bodyMassKg: number,
  sex: Sex,
  mPerPx: number,
): { joints: WhatIfJointMoment[]; byJoint: Partial<Record<WhatIfJointKey, number>> } {
  const p = (i: number) => work[i] ?? null;
  const segs = buildSegments(work, bodyMassKg, sex);
  const segById = new Map(segs.map((s) => [s.id, s] as const));
  const barKg = Math.max(0, loadKg);
  const barX = barPx ? barPx.x : null;
  const shL = p(IDX.LEFT_SHOULDER);
  const shR = p(IDX.RIGHT_SHOULDER);
  const elL = p(IDX.LEFT_ELBOW);
  const elR = p(IDX.RIGHT_ELBOW);
  const wrL = p(IDX.LEFT_WRIST);
  const wrR = p(IDX.RIGHT_WRIST);
  const hipL = p(IDX.LEFT_HIP);
  const hipR = p(IDX.RIGHT_HIP);
  const knL = p(IDX.LEFT_KNEE);
  const knR = p(IDX.RIGHT_KNEE);
  const anL = p(IDX.LEFT_ANKLE);
  const anR = p(IDX.RIGHT_ANKLE);
  const hipMid = hipL && hipR ? mid2(hipL, hipR) : (hipL ?? hipR ?? null);
  const shMid = shL && shR ? mid2(shL, shR) : (shL ?? shR ?? null);

  const out: WhatIfJointMoment[] = [];
  const byJoint: Partial<Record<WhatIfJointKey, number>> = {};

  const addSide = (
    joint: WhatIfJointKey,
    side: 'LEFT' | 'RIGHT' | 'BILATERAL',
    x: number | null,
    segIds: readonly string[],
    useBar = true,
  ) => {
    if (x === null) return;
    const r = jointMomentNm(x, segIds, segById, barKg, barX, useBar, mPerPx);
    out.push({
      joint,
      side,
      momentFactNm: r.momentNm,
      momentEditedNm: null,
      deltaNm: null,
      leverFactCm: r.leverCm,
      leverEditedCm: null,
    });
  };

  addSide('ELBOW', 'LEFT', elL?.x ?? null, ['forearmL', 'handL']);
  addSide('ELBOW', 'RIGHT', elR?.x ?? null, ['forearmR', 'handR']);
  addSide('SHOULDER', 'LEFT', shL?.x ?? null, ['upperArmL', 'forearmL', 'handL']);
  addSide('SHOULDER', 'RIGHT', shR?.x ?? null, ['upperArmR', 'forearmR', 'handR']);
  addSide('WRIST', 'LEFT', wrL?.x ?? null, ['handL']);
  addSide('WRIST', 'RIGHT', wrR?.x ?? null, ['handR']);
  // HIP: верх тела + снаряд (исключает бедро/голень/стопу — инвариант к нижним сегментам).
  addSide('HIP', 'LEFT', hipL?.x ?? null, ALL_UPPER_SEGMENTS);
  addSide('HIP', 'RIGHT', hipR?.x ?? null, ALL_UPPER_SEGMENTS);
  addSide('KNEE', 'LEFT', knL?.x ?? null, ['thighL', ...ALL_UPPER_SEGMENTS]);
  addSide('KNEE', 'RIGHT', knR?.x ?? null, ['thighR', ...ALL_UPPER_SEGMENTS]);
  addSide('ANKLE', 'LEFT', anL?.x ?? null, ['shankL', 'footL', 'thighL', ...ALL_UPPER_SEGMENTS]);
  addSide('ANKLE', 'RIGHT', anR?.x ?? null, ['shankR', 'footR', 'thighR', ...ALL_UPPER_SEGMENTS]);
  // LUMBAR L4–L5: только корпус/голова/руки/снаряд — нижние сегменты исключены (DoD-9).
  addSide('LUMBAR', 'BILATERAL', hipMid?.x ?? null, [
    'trunk',
    'head',
    'upperArmL',
    'forearmL',
    'handL',
    'upperArmR',
    'forearmR',
    'handR',
  ]);
  // CERVICAL: голова (снаряд не приложен к голове).
  addSide('CERVICAL', 'BILATERAL', shMid?.x ?? null, ['head'], false);

  // Средние значения моментов по доступным сторонам — для модели пучков.
  const avgFor = (joint: WhatIfJointKey): number | null => {
    const vals = out.filter((j) => j.joint === joint && j.momentFactNm !== null).map((j) => j.momentFactNm as number);
    if (vals.length === 0) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };
  const map: Array<[WhatIfJointKey, WhatIfJointKey]> = [
    ['ELBOW', 'ELBOW'],
    ['SHOULDER', 'SHOULDER'],
    ['WRIST', 'WRIST'],
    ['HIP', 'HIP'],
    ['KNEE', 'KNEE'],
    ['ANKLE', 'ANKLE'],
    ['LUMBAR', 'LUMBAR'],
    ['CERVICAL', 'CERVICAL'],
  ];
  for (const [k] of map) {
    const a = avgFor(k);
    if (a !== null) byJoint[k] = a;
  }
  return { joints: out, byJoint };
}

function computeMuscleLoads(
  moments: Partial<Record<WhatIfJointKey, number>>,
  pattern: WhatIfPattern,
  mods: Record<string, number>,
): { rawByBundle: Map<string, number>; shares: Map<string, number> } {
  const rawByBundle = new Map<string, number>();
  let total = 0;
  for (const def of WHATIF_MUSCLES) {
    let demand = 0;
    for (const [joint, w] of Object.entries(def.joints) as Array<[WhatIfJointKey, number]>) {
      const m = moments[joint];
      if (typeof m === 'number' && Number.isFinite(m)) demand += w * m;
    }
    const emphasis = PATTERN_EMPHASIS[pattern][def.groupId] ?? 0.5;
    const raw = demand * emphasis * (mods[def.bundleId] ?? 1);
    rawByBundle.set(def.bundleId, raw);
    total += raw;
  }
  const shares = new Map<string, number>();
  if (total <= 1e-9) {
    for (const id of rawByBundle.keys()) shares.set(id, 0);
    return { rawByBundle, shares };
  }
  // Доли в % с округлением до 0.1 и подгонкой суммы ровно к 100.0%.
  const rounded: Array<{ id: string; pct: number }> = [];
  let sum = 0;
  for (const [id, raw] of rawByBundle) {
    const pct = round1((raw / total) * 100);
    rounded.push({ id, pct });
    sum += pct;
  }
  const residual = round1(100 - sum);
  if (Math.abs(residual) >= 0.05) {
    const sortedByRaw = [...rawByBundle.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const topId = sortedByRaw[0]?.[0];
    if (topId) {
      const target = rounded.find((r) => r.id === topId);
      if (target) target.pct = round1(target.pct + residual);
    }
  }
  for (const r of rounded) shares.set(r.id, r.pct);
  return { rawByBundle, shares };
}

// ── ErrorDiff ───────────────────────────────────────────────────────────────

interface ErrorFacts {
  elbowFlareMax: number;
  forearmStackMax: number;
  wristMax: number;
  heelLiftCm: number;
  kneeFlexMax: number;
  lumbarEffective: number;
  thoracic: number;
  pelvicTilt: number;
  cervical: number;
  kneeValgusMax: number;
  pattern: WhatIfPattern;
}

const ERROR_META: Record<WhatIfErrorCode, { labelRu: string; thresholdRu: string }> = {
  elbow_flare_impingement: {
    labelRu: 'Избыточное отведение локтей (импинджмент плеча)',
    thresholdRu: `flare ≤ ${WHATIF_ERROR_RULES.elbow_flare_max_deg}°`,
  },
  forearm_stack: {
    labelRu: 'Предплечье не под нагрузкой (forearm stack)',
    thresholdRu: `отклонение от вертикали ≤ ${WHATIF_ERROR_RULES.forearm_stack_max_deg}°`,
  },
  wrist_extension: {
    labelRu: 'Залом кисти (wrist extension)',
    thresholdRu: `отклонение кисти ≤ ${WHATIF_ERROR_RULES.wrist_extension_max_deg}°`,
  },
  heel_lift: {
    labelRu: 'Отрыв пятки',
    thresholdRu: `≤ ${WHATIF_ERROR_RULES.heel_lift_max_cm} см`,
  },
  butt_wink: {
    labelRu: 'Butt Wink (сгибание L4–L5 в глубоком седе)',
    thresholdRu: `≤ ${WHATIF_ERROR_RULES.butt_wink_delta_deg}° при сгибании колена > 100°`,
  },
  knee_valgus: {
    labelRu: 'Вальгус колена',
    thresholdRu: `≤ ${WHATIF_ERROR_RULES.knee_valgus_max_deg}°`,
  },
  thoracic_kyphosis: {
    labelRu: 'Грудной кифоз (T1–T12)',
    thresholdRu: `≤ ${WHATIF_ERROR_RULES.thoracic_kyphosis_max_delta_deg}°`,
  },
  pelvic_tilt: {
    labelRu: 'Избыточный наклон таза (APT/PPT)',
    thresholdRu: `≤ ${WHATIF_ERROR_RULES.pelvic_tilt_max_delta_deg}°`,
  },
  cervical_hyperextension: {
    labelRu: 'Переразгибание шеи (C1–C7)',
    thresholdRu: `≤ ${WHATIF_ERROR_RULES.cervical_hyperextension_max_deg}°`,
  },
};

function errorValue(f: ErrorFacts, code: WhatIfErrorCode): number {
  switch (code) {
    case 'elbow_flare_impingement':
      return round1(f.elbowFlareMax);
    case 'forearm_stack':
      return round1(f.forearmStackMax);
    case 'wrist_extension':
      return round1(f.wristMax);
    case 'heel_lift':
      return round1(f.heelLiftCm);
    case 'butt_wink':
      return f.kneeFlexMax > 100 ? round1(f.lumbarEffective) : 0;
    case 'knee_valgus':
      return round1(f.kneeValgusMax);
    case 'thoracic_kyphosis':
      return round1(f.thoracic);
    case 'pelvic_tilt':
      return round1(f.pelvicTilt);
    case 'cervical_hyperextension':
      return round1(f.cervical);
  }
}

function isErrorActive(f: ErrorFacts, code: WhatIfErrorCode): boolean {
  switch (code) {
    case 'elbow_flare_impingement':
      return f.elbowFlareMax > WHATIF_ERROR_RULES.elbow_flare_max_deg;
    case 'forearm_stack':
      return f.forearmStackMax > WHATIF_ERROR_RULES.forearm_stack_max_deg;
    case 'wrist_extension':
      return f.wristMax > WHATIF_ERROR_RULES.wrist_extension_max_deg;
    case 'heel_lift':
      return f.heelLiftCm > WHATIF_ERROR_RULES.heel_lift_max_cm;
    case 'butt_wink':
      return f.kneeFlexMax > 100 && f.lumbarEffective > WHATIF_ERROR_RULES.butt_wink_delta_deg;
    case 'knee_valgus':
      return f.kneeValgusMax > WHATIF_ERROR_RULES.knee_valgus_max_deg;
    case 'thoracic_kyphosis':
      return Math.abs(f.thoracic) > WHATIF_ERROR_RULES.thoracic_kyphosis_max_delta_deg;
    case 'pelvic_tilt':
      return Math.abs(f.pelvicTilt) > WHATIF_ERROR_RULES.pelvic_tilt_max_delta_deg;
    case 'cervical_hyperextension':
      return Math.abs(f.cervical) > WHATIF_ERROR_RULES.cervical_hyperextension_max_deg;
  }
}

const ERROR_CODES: readonly WhatIfErrorCode[] = [
  'elbow_flare_impingement',
  'forearm_stack',
  'wrist_extension',
  'heel_lift',
  'butt_wink',
  'knee_valgus',
  'thoracic_kyphosis',
  'pelvic_tilt',
  'cervical_hyperextension',
];

function activeErrorCodes(f: ErrorFacts): WhatIfErrorCode[] {
  return ERROR_CODES.filter((c) => isErrorActive(f, c));
}

// ── Главный расчёт кадра ────────────────────────────────────────────────────

function maxNullable(...vals: Array<number | null>): number {
  let m = 0;
  for (const v of vals) if (typeof v === 'number' && Number.isFinite(v) && v > m) m = v;
  return m;
}

function poseAsOutput(
  points: ReadonlyArray<P2 | null>,
  fact: readonly WhatIfPosePoint[],
  width: number,
  height: number,
): WhatIfPosePoint[] {
  const out: WhatIfPosePoint[] = [];
  for (let i = 0; i < 33; i++) {
    const f = fact[i];
    const p = points[i];
    if (p) {
      out.push({
        x: roundPt(p.x / width),
        y: roundPt(p.y / height),
        ...(typeof f?.visibility === 'number' ? { visibility: f.visibility } : {}),
      });
    } else if (f) {
      out.push({ ...f });
    } else {
      out.push({ x: 0, y: 0, visibility: 0 });
    }
  }
  return out;
}

function roundPt(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function neutralAngles(): WhatIfJointAngles {
  return {
    elbowLeft: null,
    elbowRight: null,
    shoulderLeft: null,
    shoulderRight: null,
    hipLeft: null,
    hipRight: null,
    kneeLeft: null,
    kneeRight: null,
    ankleLeft: null,
    ankleRight: null,
    trunkFromVertical: null,
    elbowFlareLeft: null,
    elbowFlareRight: null,
    forearmStackLeft: null,
    forearmStackRight: null,
    wristDeviationLeft: null,
    wristDeviationRight: null,
  };
}

/**
 * Главный расчёт Video What-If Studio на кадре: применяет эффективные правки (с Gaussian Blending),
 * пересчитывает углы, моменты, вклады пучков («Факт → Правка»), ErrorDiff, параметры и сводку.
 * Никогда не бросает на битых данных; входные массивы не мутирует.
 */
export function computeVideoWhatIf(input: WhatIfContextInput): VideoWhatIfResult {
  const frame = input.frame;
  const scope: WhatIfScope = input.scope ?? 'frame';
  const width = Number.isFinite(frame.width) && frame.width > 0 ? frame.width : 1;
  const height = Number.isFinite(frame.height) && frame.height > 0 ? frame.height : 1;
  const cmPerPx = Number.isFinite(frame.cmPerPx) && (frame.cmPerPx as number) > 0 ? (frame.cmPerPx as number) : 0.25;
  const mPerPx = cmPerPx / 100;
  const pxPerCm = 1 / cmPerPx;
  const sex: Sex = input.sex === 'FEMALE' ? 'FEMALE' : 'MALE';
  const bodyMassKg =
    Number.isFinite(input.bodyMassKg) && (input.bodyMassKg as number) > 0 ? (input.bodyMassKg as number) : 80;
  const baseLoadKg = Number.isFinite(input.loadKg) && (input.loadKg as number) > 0 ? (input.loadKg as number) : 0;
  const plane = input.plane ?? 'SAGITTAL';
  const frontalPlane = plane === 'FRONTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';
  const pattern = classifyWhatIfExercise(input.exerciseSlug);

  const rawLandmarks = Array.isArray(frame.landmarks) ? frame.landmarks : [];
  const factNorm: WhatIfPosePoint[] = [];
  for (let i = 0; i < 33; i++) {
    const p = rawLandmarks[i];
    factNorm.push(
      isFinitePoint(p)
        ? { x: p.x, y: p.y, ...(typeof p.visibility === 'number' ? { visibility: p.visibility } : {}) }
        : { x: 0, y: 0, visibility: 0 },
    );
  }
  const factPx: Array<P2 | null> = factNorm.map((p) => (isFinitePoint(p) ? { x: p.x * width, y: p.y * height } : null));
  const validCount = factPx.reduce((n, p) => n + (p ? 1 : 0), 0);
  const feasible = validCount >= 20;

  const clampedEdits = clampVideoWhatIfEdits(input.edits);
  const editCount = whatIfEditCount(clampedEdits);
  const scoped = effectiveEditsAt(clampedEdits, {
    scope,
    frameIndex: frame.frameIndex,
    anchorFrameIndex: input.anchorFrameIndex ?? frame.frameIndex,
    tMs: frame.tMs,
    anchorTMs: input.anchorTMs,
    phaseDurationSec: input.phaseDurationSec,
  });
  const eff = scoped.edits;
  const weight = round2(scoped.weight);

  const phasePct = Number.isFinite(frame.phasePct) ? (frame.phasePct as number) : 0;
  const nodeShift = eff.barPathNodes ? sampleBarPathNodes(eff.barPathNodes, phasePct) : { dxCm: 0, dyCm: 0 };
  const totalBarDx = eff.barOffsetXCm + nodeShift.dxCm;
  const totalBarDy = eff.barOffsetYCm + nodeShift.dyCm;
  const barOffsetPx: P2 = { x: totalBarDx * pxPerCm, y: -totalBarDy * pxPerCm };
  // Точка снаряда: трек грифа; если его нет (реальный MP4 без barPx) — fallback по середине запястий,
  // как в cv-pipeline (fallback честно помечается barSource='wrists' и поясняется в noteRu).
  let barFactPx: P2 | null = null;
  let barSource: WhatIfBarSource = 'none';
  if (frame.barPx && Number.isFinite(frame.barPx.x) && Number.isFinite(frame.barPx.y)) {
    barFactPx = { x: frame.barPx.x, y: frame.barPx.y };
    barSource = 'tracked';
  } else {
    const wL = factPx[IDX.LEFT_WRIST];
    const wR = factPx[IDX.RIGHT_WRIST];
    if (wL && wR) {
      barFactPx = mid2(wL, wR);
      barSource = 'wrists';
    } else if (wL) {
      barFactPx = { x: wL.x, y: wL.y };
      barSource = 'wrists';
    } else if (wR) {
      barFactPx = { x: wR.x, y: wR.y };
      barSource = 'wrists';
    }
  }

  const editedLoadKg = Math.max(0, baseLoadKg + eff.barWeightKg);
  const editedBarPx = barFactPx ? { x: barFactPx.x + barOffsetPx.x, y: barFactPx.y + barOffsetPx.y } : null;

  const closedChainOpts =
    feasible && eff.closedChainIk ? { barDeltaPx: { x: barOffsetPx.x, y: barOffsetPx.y }, cmPerPx } : null;
  const applied = applyPoseEdits(factPx, eff, pxPerCm, plane, closedChainOpts);
  const closedChain = applied.closedChain;
  const editedPose = poseAsOutput(applied.work, factNorm, width, height);
  const factPose = factNorm.map((p) => ({ ...p }));

  const anglesFactRaw = measureAngles(factPx);
  const anglesEditedRaw = measureAngles(applied.work);
  const anglesFact: WhatIfJointAngles = { ...anglesFactRaw };
  const anglesEdited: WhatIfJointAngles = { ...anglesEditedRaw };

  // Моменты и пучки.
  const factMoments = computeMoments(factPx, barFactPx, baseLoadKg, bodyMassKg, sex, mPerPx);
  const editedMoments = computeMoments(applied.work, editedBarPx, editedLoadKg, bodyMassKg, sex, mPerPx);

  // Для пучков: моменты считаем с весом снаряда факта (before) и правленым весом (after).
  const flareFact = maxNullable(anglesFact.elbowFlareLeft, anglesFact.elbowFlareRight) || null;
  const flareEdited = (maxNullable(anglesEdited.elbowFlareLeft, anglesEdited.elbowFlareRight) || null) as number | null;
  const modsFact = geometryModifiers(clampVideoWhatIfEdits(emptyVideoWhatIfEdits()), pattern, flareFact);
  const modsEdited = geometryModifiers(eff, pattern, flareEdited);
  const loadsFact = computeMuscleLoads(factMoments.byJoint, pattern, modsFact);
  const loadsEdited = computeMuscleLoads(editedMoments.byJoint, pattern, modsEdited);

  const muscles: WhatIfMuscleRow[] = WHATIF_MUSCLES.map((def) => {
    const beforePct = round1(loadsFact.shares.get(def.bundleId) ?? 0);
    const afterPct = round1(loadsEdited.shares.get(def.bundleId) ?? 0);
    const beforeNm = round1(loadsFact.rawByBundle.get(def.bundleId) ?? 0);
    const afterNm = round1(loadsEdited.rawByBundle.get(def.bundleId) ?? 0);
    return {
      bundleId: def.bundleId,
      nameRu: def.nameRu,
      groupId: def.groupId,
      groupRu: def.groupRu,
      beforePct,
      afterPct,
      deltaPct: round1(afterPct - beforePct),
      beforeNm,
      afterNm,
      deltaNm: round1(afterNm - beforeNm),
    };
  })
    .filter((r) => r.beforePct > 0 || r.afterPct > 0)
    .sort((a, b) => {
      const da = Math.abs(b.deltaPct) - Math.abs(a.deltaPct);
      if (da !== 0) return da;
      const dn = Math.abs(b.deltaNm) - Math.abs(a.deltaNm);
      if (dn !== 0) return dn;
      return a.bundleId < b.bundleId ? -1 : a.bundleId > b.bundleId ? 1 : 0;
    });
  const topMuscles = muscles.slice(0, 4);

  // Моменты по суставам: факт и правка (сопоставление по joint+side).
  const joints: WhatIfJointMoment[] = factMoments.joints.map((fj, i) => {
    const ej = editedMoments.joints[i];
    const mf = fj.momentFactNm;
    const me = ej ? ej.momentFactNm : null;
    return {
      joint: fj.joint,
      side: fj.side,
      momentFactNm: mf,
      momentEditedNm: me,
      deltaNm: mf !== null && me !== null ? round1(me - mf) : null,
      leverFactCm: fj.leverFactCm,
      leverEditedCm: ej ? ej.leverFactCm : null,
    };
  });

  // ErrorDiff: факт (метрики исходной позы, без правок) vs правка (эффективные правки на кадре).
  const kneeFlexFactMax = maxNullable(
    anglesFact.kneeLeft !== null ? 180 - (anglesFact.kneeLeft as number) : null,
    anglesFact.kneeRight !== null ? 180 - (anglesFact.kneeRight as number) : null,
  );
  const kneeFlexEditedMax = maxNullable(
    anglesEdited.kneeLeft !== null ? 180 - (anglesEdited.kneeLeft as number) : null,
    anglesEdited.kneeRight !== null ? 180 - (anglesEdited.kneeRight as number) : null,
  );
  const lumbarEffectiveFact = 0;
  const lumbarEffectiveEdited = eff.lumbarDeltaDeg + 0.5 * eff.pelvicTiltDeg;
  const factsForFact: ErrorFacts = {
    elbowFlareMax: maxNullable(anglesFact.elbowFlareLeft, anglesFact.elbowFlareRight),
    forearmStackMax: maxNullable(anglesFact.forearmStackLeft, anglesFact.forearmStackRight),
    wristMax: maxNullable(anglesFact.wristDeviationLeft, anglesFact.wristDeviationRight),
    heelLiftCm: 0,
    kneeFlexMax: kneeFlexFactMax,
    lumbarEffective: lumbarEffectiveFact,
    thoracic: 0,
    pelvicTilt: 0,
    cervical: 0,
    kneeValgusMax: 0,
    pattern,
  };
  const factsForEdited: ErrorFacts = {
    elbowFlareMax: maxNullable(anglesEdited.elbowFlareLeft, anglesEdited.elbowFlareRight),
    forearmStackMax: maxNullable(anglesEdited.forearmStackLeft, anglesEdited.forearmStackRight),
    wristMax: maxNullable(anglesEdited.wristDeviationLeft, anglesEdited.wristDeviationRight),
    heelLiftCm: Math.max(0, eff.heelLiftCm),
    kneeFlexMax: kneeFlexEditedMax,
    lumbarEffective: lumbarEffectiveEdited,
    thoracic: eff.thoracicDeltaDeg,
    pelvicTilt: eff.pelvicTiltDeg,
    cervical: eff.cervicalDeltaDeg,
    // Вальгус оценивается только во фронтальной/диагональной проекции (в сагиттальной не измеряется).
    kneeValgusMax: frontalPlane ? Math.max(0, eff.kneeValgusDeg) : 0,
    pattern,
  };
  const activeFact = activeErrorCodes(factsForFact);
  const activeEdited = activeErrorCodes(factsForEdited);
  const resolvedCodes = activeFact.filter((c) => !activeEdited.includes(c));
  const introducedCodes = activeEdited.filter((c) => !activeFact.includes(c));
  const buildItem = (code: WhatIfErrorCode): WhatIfErrorItem => ({
    code,
    labelRu: ERROR_META[code].labelRu,
    factValue: errorValue(factsForFact, code),
    editedValue: errorValue(factsForEdited, code),
    threshold:
      code === 'elbow_flare_impingement'
        ? WHATIF_ERROR_RULES.elbow_flare_max_deg
        : code === 'forearm_stack'
          ? WHATIF_ERROR_RULES.forearm_stack_max_deg
          : code === 'wrist_extension'
            ? WHATIF_ERROR_RULES.wrist_extension_max_deg
            : code === 'heel_lift'
              ? WHATIF_ERROR_RULES.heel_lift_max_cm
              : code === 'butt_wink'
                ? WHATIF_ERROR_RULES.butt_wink_delta_deg
                : code === 'knee_valgus'
                  ? WHATIF_ERROR_RULES.knee_valgus_max_deg
                  : code === 'thoracic_kyphosis'
                    ? WHATIF_ERROR_RULES.thoracic_kyphosis_max_delta_deg
                    : code === 'pelvic_tilt'
                      ? WHATIF_ERROR_RULES.pelvic_tilt_max_delta_deg
                      : WHATIF_ERROR_RULES.cervical_hyperextension_max_deg,
    thresholdRu: ERROR_META[code].thresholdRu,
  });
  const resolved = resolvedCodes.map(buildItem);
  const introduced = introducedCodes.map(buildItem);

  const parameters: WhatIfParameters = {
    barWeightKg: round1(editedLoadKg),
    gripWidthRatio: eff.gripWidthRatio,
    benchAngleDeg: eff.benchAngleDeg,
    tempoSec: eff.tempoSec,
    pauseSec: eff.pauseSec,
    timeUnderTensionSec: round1(eff.tempoSec > 0 || eff.pauseSec > 0 ? eff.tempoSec + eff.pauseSec : 0),
    romPct: eff.romPct,
    barOffsetCm: { x: round1(totalBarDx), y: round1(totalBarDy) },
    noteRu:
      'Темп/пауза/ROM и вес грифа — параметры плана повтора; моменты на кадре пересчитаны с итоговым весом грифа (точка снаряда — трек грифа или fallback по запястьям). Вальгус колена отображается и оценивается только во фронтальной/диагональной проекции; ширина постановки и разворот носков влияют на доли пучков через geometry_modifiers в любой проекции (визуально — во фронтальной).',
  };

  const summaryRu = buildSummaryRu({
    feasible,
    edited: editCount > 0,
    weight,
    weightApplied: scoped.weight,
    scope,
    topMuscles,
    resolved,
    introduced,
    anglesFact,
    anglesEdited,
    jointMoments: joints,
    eff,
    pattern,
    closedChain,
  });

  let noteRu = feasible ? WHATIF_NOTE_RU : `${WHATIF_NOTE_RU} Недостаточно видимых точек позы для пересчёта нагрузки.`;
  if (feasible) {
    if (barSource === 'wrists') noteRu += ` ${WHATIF_BAR_FALLBACK_NOTE_RU}`;
    if (!frontalPlane && Math.abs(eff.kneeValgusDeg) > 0.05) noteRu += ` ${WHATIF_SUPERSET_NOTE_RU}`;
    if (closedChain.enabled) noteRu += ` ${WHATIF_CLOSED_CHAIN_NOTE_RU}`;
  }

  return {
    schema: WHATIF_SCHEMA,
    feasible,
    scope,
    weight,
    editCount,
    edited: editCount > 0,
    factPose,
    editedPose,
    barFactPx: barFactPx ? { x: roundPt(barFactPx.x), y: roundPt(barFactPx.y) } : null,
    barEditedPx: editedBarPx ? { x: roundPt(editedBarPx.x), y: roundPt(editedBarPx.y) } : null,
    barSource,
    angles: { fact: feasible ? anglesFact : neutralAngles(), edited: feasible ? anglesEdited : neutralAngles() },
    joints: feasible ? joints : [],
    muscles: feasible ? muscles : [],
    topMuscles: feasible ? topMuscles : [],
    errors: {
      activeFact: feasible ? activeFact : [],
      activeEdited: feasible ? activeEdited : [],
      resolved: feasible ? resolved : [],
      introduced: feasible ? introduced : [],
    },
    parameters: {
      ...parameters,
      barWeightKg: feasible ? parameters.barWeightKg : round1(baseLoadKg),
    },
    summaryRu,
    noteRu,
    romClamped: applied.romClamped,
    closedChain,
  };
}

function fmtSigned(v: number, digits = 1): string {
  const r = digits === 0 ? Math.round(v) : Math.round(v * 10) / 10;
  if (r === 0) return '0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
}

function buildSummaryRu(args: {
  feasible: boolean;
  edited: boolean;
  weight: number;
  weightApplied: number;
  scope: WhatIfScope;
  topMuscles: WhatIfMuscleRow[];
  resolved: WhatIfErrorItem[];
  introduced: WhatIfErrorItem[];
  anglesFact: WhatIfJointAngles;
  anglesEdited: WhatIfJointAngles;
  jointMoments: WhatIfJointMoment[];
  eff: VideoWhatIfEdits;
  pattern: WhatIfPattern;
  closedChain: WhatIfClosedChainInfo;
}): string {
  const {
    feasible,
    edited,
    weightApplied,
    scope,
    topMuscles,
    resolved,
    introduced,
    anglesFact,
    anglesEdited,
    jointMoments,
    eff,
    closedChain,
  } = args;
  if (!feasible) {
    return 'Недостаточно данных позы на кадре — правка не рассчитана (нужно ≥20 видимых точек MediaPipe).';
  }
  if (edited && weightApplied <= 0) {
    return scope === 'frame'
      ? 'На этом кадре правка не применяется (охват «только выбранный кадр»); значения совпадают с фактом.'
      : 'Правка вне области действия (Gaussian-вес < 1e-4); значения на кадре совпадают с фактом.';
  }
  if (!edited) {
    return `Правок нет: показаны фактические значения кадра. Углы: локоть ${anglesFact.elbowLeft ?? anglesFact.elbowRight ?? '—'}°, колено ${anglesFact.kneeLeft ?? anglesFact.kneeRight ?? '—'}°, тазобедренный ${anglesFact.hipLeft ?? anglesFact.hipRight ?? '—'}°.`;
  }
  const parts: string[] = [];
  if (scope !== 'set' && weightApplied < 0.999) {
    parts.push(`вес правки на кадре ${(Math.round(weightApplied * 100) / 100).toFixed(2)}`);
  }
  // Ключевые изменения углов.
  const angDeltas: string[] = [];
  const pushAngle = (label: string, f: number | null, e: number | null, unit = '°'): void => {
    if (f === null || e === null) return;
    const d = e - f;
    if (Math.abs(d) >= 0.5)
      angDeltas.push(`${label} ${Math.round(f)}${unit} → ${Math.round(e)}${unit} (${fmtSigned(d)}${unit})`);
  };
  pushAngle('локоть', anglesFact.elbowLeft ?? anglesFact.elbowRight, anglesEdited.elbowLeft ?? anglesEdited.elbowRight);
  pushAngle(
    'плечо',
    anglesFact.shoulderLeft ?? anglesFact.shoulderRight,
    anglesEdited.shoulderLeft ?? anglesEdited.shoulderRight,
  );
  pushAngle('ТБС', anglesFact.hipLeft ?? anglesFact.hipRight, anglesEdited.hipLeft ?? anglesEdited.hipRight);
  pushAngle('колено', anglesFact.kneeLeft ?? anglesFact.kneeRight, anglesEdited.kneeLeft ?? anglesEdited.kneeRight);
  pushAngle(
    'голеностоп',
    anglesFact.ankleLeft ?? anglesFact.ankleRight,
    anglesEdited.ankleLeft ?? anglesEdited.ankleRight,
  );
  if (angDeltas.length) parts.push(angDeltas.slice(0, 3).join('; '));

  // Топ пучков.
  if (topMuscles.length) {
    const topStr = topMuscles
      .slice(0, 3)
      .map(
        (m) =>
          `${m.groupRu}: ${m.beforePct.toFixed(1)}% → ${m.afterPct.toFixed(1)}% (${fmtSigned(m.deltaPct)} п.п., ${fmtSigned(m.deltaNm)} Н·м)`,
      )
      .join('; ');
    parts.push(`нагрузка — ${topStr}`);
  }
  // Моменты по ключевым суставам.
  const jd = jointMoments
    .filter((j) => j.deltaNm !== null && Math.abs(j.deltaNm) >= 0.05)
    .sort((a, b) => Math.abs(b.deltaNm as number) - Math.abs(a.deltaNm as number))
    .slice(0, 2)
    .map(
      (j) =>
        `${j.joint}${j.side === 'BILATERAL' ? '' : ' ' + j.side}: ${j.momentFactNm ?? '—'} → ${j.momentEditedNm ?? '—'} Н·м (${fmtSigned(j.deltaNm as number)} Н·м)`,
    );
  if (jd.length) parts.push(jd.join('; '));
  if (resolved.length) parts.push(`снято ошибок: ${resolved.map((r) => r.labelRu).join(', ')}`);
  if (introduced.length) parts.push(`новые ошибки: ${introduced.map((r) => r.labelRu).join(', ')}`);
  if (Math.abs(eff.barWeightKg) >= 0.5) parts.push(`вес грифа ${fmtSigned(eff.barWeightKg, 0)} кг`);
  if (Math.abs(eff.gripWidthRatio - 1) >= 0.01) parts.push(`хват ×${eff.gripWidthRatio.toFixed(2)}`);
  if (eff.benchAngleDeg >= 1) parts.push(`скамья ${Math.round(eff.benchAngleDeg)}°`);
  if (eff.romPct !== 100) parts.push(`амплитуда ${Math.round(eff.romPct)}%`);
  if (closedChain.enabled) {
    const clampNote = closedChain.reachClamped ? ' (упор в предел досягаемости)' : '';
    parts.push(
      `Замкнутая цепь (Two-Bone IK): руки ${closedChain.armsSolved}, ноги ${closedChain.legsSolved}, невязка ${closedChain.residualCm.toFixed(1)} см${clampNote}`,
    );
  }
  return parts.length
    ? `Факт → Правка: ${parts.join(' · ')}.`
    : 'Правка применена (изменения меньше порога отображения).';
}

// ── Пресеты ─────────────────────────────────────────────────────────────────

export interface WhatIfPreset {
  id: string;
  labelRu: string;
  descriptionRu: string;
  patch: Partial<VideoWhatIfEdits>;
}

export const WHATIF_PRESETS: readonly WhatIfPreset[] = [
  {
    id: 'elbows_tucked',
    labelRu: 'Локти к корпусу (−25°)',
    descriptionRu: 'Уменьшить отведение локтей на 25°: снижается импинджмент и нагрузка на передние дельты.',
    patch: { elbowFlareDeg: -25 },
  },
  {
    id: 'neutral_wrist',
    labelRu: 'Нейтральная кисть',
    descriptionRu: 'Убрать залом кисти (отклонение от оси предплечья −20°).',
    patch: { wristExtDeg: -20 },
  },
  {
    id: 'heels_down',
    labelRu: 'Пятки на полу',
    descriptionRu: 'Опустить пятки (виртуальный каблук −2.5 см).',
    patch: { heelLiftCm: -2.5 },
  },
  {
    id: 'neutral_spine',
    labelRu: 'Нейтральная поясница',
    descriptionRu: 'Убрать Butt Wink: разгибание L4–L5 −7.5°, таз без запрокидывания.',
    patch: { lumbarDeltaDeg: -7.5, pelvicTiltDeg: 0 },
  },
  {
    id: 'bar_vertical',
    labelRu: 'Гриф по вертикали',
    descriptionRu: 'Сбросить смещение грифа и выровнять сплайн траектории (dx = 0).',
    patch: {
      barOffsetXCm: 0,
      barPathNodes: [
        { phasePct: 20, dxCm: 0, dyCm: 0 },
        { phasePct: 50, dxCm: 0, dyCm: 0 },
        { phasePct: 85, dxCm: 0, dyCm: 0 },
      ],
    },
  },
  {
    id: 'deeper_squat',
    labelRu: 'Глубже сед (+8°)',
    descriptionRu: 'Увеличить сгибание ТБС/колена и дорсифлексию голеностопа.',
    patch: { kneeFlexDeg: 8, hipFlexDeg: 8, ankleFlexDeg: 4 },
  },
  {
    id: 'tempo_3_1',
    labelRu: 'Темп 3-1',
    descriptionRu: 'Контролируемый темп 3 с и пауза 1 с.',
    patch: { tempoSec: 3, pauseSec: 1 },
  },
  {
    id: 'bench_incline_30',
    labelRu: 'Скамья 30°',
    descriptionRu: 'Наклон скамьи 30° — акцент на ключичную часть грудной мышцы.',
    patch: { benchAngleDeg: 30 },
  },
  {
    id: 'grip_narrow',
    labelRu: 'Узкий хват',
    descriptionRu: 'Хват ×0.85 — больше нагрузки на трицепс.',
    patch: { gripWidthRatio: 0.85 },
  },
  {
    id: 'grip_wide',
    labelRu: 'Широкий хват',
    descriptionRu: 'Хват ×1.15 — больше нагрузки на грудные.',
    patch: { gripWidthRatio: 1.15 },
  },
  {
    id: 'load_plus_20',
    labelRu: '+20 кг на грифе',
    descriptionRu: 'Добавить 20 кг к весу снаряда — моменты и вклады пучков пересчитываются.',
    patch: { barWeightKg: 20 },
  },
];

export function whatIfPresets(): readonly WhatIfPreset[] {
  return WHATIF_PRESETS;
}

/** Применяет пресет к текущим правкам (мерж патча) и клампит результат. */
export function applyWhatIfPreset(edits: VideoWhatIfEdits, presetId: string): VideoWhatIfEdits {
  const preset = WHATIF_PRESETS.find((p) => p.id === presetId);
  if (!preset) return clampVideoWhatIfEdits(edits);
  const base = clampVideoWhatIfEdits(edits);
  return clampVideoWhatIfEdits({ ...base, ...preset.patch });
}

// ── Целевой ориентир (JSON) ─────────────────────────────────────────────────

export interface WhatIfTargetCue {
  schema: typeof WHATIF_SCHEMA;
  exerciseSlug: string | null;
  scope: WhatIfScope;
  anchorFrameIndex: number;
  anchorTMs: number;
  edits: VideoWhatIfEdits;
  derived: {
    editCount: number;
    topMuscles: Array<{ bundleId: string; beforePct: number; afterPct: number; deltaPct: number; deltaNm: number }>;
    resolved: string[];
    introduced: string[];
    summaryRu: string;
  };
  noteRu: string;
}

/** Сохраняет правку как целевой ориентир (JSON `biomechanics.whatif.v1`). */
export function buildWhatIfTargetCueJson(input: {
  edits: VideoWhatIfEdits;
  scope?: WhatIfScope;
  anchorFrameIndex?: number;
  anchorTMs?: number;
  exerciseSlug?: string;
  result?: VideoWhatIfResult | null;
}): string {
  const edits = clampVideoWhatIfEdits(input.edits);
  const res = input.result ?? null;
  const cue: WhatIfTargetCue = {
    schema: WHATIF_SCHEMA,
    exerciseSlug: typeof input.exerciseSlug === 'string' && input.exerciseSlug ? input.exerciseSlug : null,
    scope: input.scope ?? 'frame',
    anchorFrameIndex: Number.isFinite(input.anchorFrameIndex)
      ? Math.max(0, Math.round(input.anchorFrameIndex as number))
      : 0,
    anchorTMs: Number.isFinite(input.anchorTMs) ? Math.max(0, Math.round(input.anchorTMs as number)) : 0,
    edits,
    derived: {
      editCount: whatIfEditCount(edits),
      topMuscles: (res?.topMuscles ?? []).map((m) => ({
        bundleId: m.bundleId,
        beforePct: m.beforePct,
        afterPct: m.afterPct,
        deltaPct: m.deltaPct,
        deltaNm: m.deltaNm,
      })),
      resolved: (res?.errors.resolved ?? []).map((e) => e.code),
      introduced: (res?.errors.introduced ?? []).map((e) => e.code),
      summaryRu: res?.summaryRu ?? '',
    },
    noteRu: WHATIF_NOTE_RU,
  };
  return JSON.stringify(cue, null, 2);
}

/** Парсит и валидирует целевой ориентир (клампит правки; терпим к лишним полям). */
export function parseWhatIfTargetCueJson(
  text: string,
): { ok: true; value: WhatIfTargetCue } | { ok: false; error: string } {
  if (typeof text !== 'string' || text.length === 0 || text.length > 200000) {
    return { ok: false, error: 'Пустой или слишком большой JSON (лимит 200 КБ)' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Некорректный JSON' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Ожидался объект' };
  const rec = raw as Record<string, unknown>;
  if (rec.schema !== WHATIF_SCHEMA) return { ok: false, error: `Неизвестная схема (ожидается ${WHATIF_SCHEMA})` };
  if (!rec.edits || typeof rec.edits !== 'object' || Array.isArray(rec.edits)) {
    return { ok: false, error: 'Нет объекта edits' };
  }
  const scope: WhatIfScope = rec.scope === 'phase' || rec.scope === 'set' ? rec.scope : 'frame';
  const edits = clampVideoWhatIfEdits(rec.edits as Partial<VideoWhatIfEdits>);
  const derivedRaw = (rec.derived && typeof rec.derived === 'object' ? rec.derived : {}) as Record<string, unknown>;
  const topRaw = Array.isArray(derivedRaw.topMuscles) ? derivedRaw.topMuscles : [];
  const topMuscles: WhatIfTargetCue['derived']['topMuscles'] = [];
  for (const item of topRaw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const m = item as Record<string, unknown>;
    if (typeof m.bundleId !== 'string' || !m.bundleId) continue;
    topMuscles.push({
      bundleId: m.bundleId.slice(0, 80),
      beforePct: round1(clampRange(m.beforePct, 0, 100, 0)),
      afterPct: round1(clampRange(m.afterPct, 0, 100, 0)),
      deltaPct: round1(clampRange(m.deltaPct, -100, 100, 0)),
      deltaNm: round1(clampRange(m.deltaNm, -1e6, 1e6, 0)),
    });
  }
  const strArr = (v: unknown): string[] =>
    Array.isArray(v)
      ? v
          .filter((x): x is string => typeof x === 'string')
          .slice(0, 16)
          .map((x) => x.slice(0, 48))
      : [];
  const value: WhatIfTargetCue = {
    schema: WHATIF_SCHEMA,
    exerciseSlug: typeof rec.exerciseSlug === 'string' && rec.exerciseSlug ? rec.exerciseSlug.slice(0, 120) : null,
    scope,
    anchorFrameIndex: Math.max(0, Math.round(clampRange(rec.anchorFrameIndex, 0, 1e7, 0))),
    anchorTMs: Math.max(0, Math.round(clampRange(rec.anchorTMs, 0, 1e9, 0))),
    edits,
    derived: {
      editCount: whatIfEditCount(edits),
      topMuscles: topMuscles.slice(0, 16),
      resolved: strArr(derivedRaw.resolved),
      introduced: strArr(derivedRaw.introduced),
      summaryRu: typeof derivedRaw.summaryRu === 'string' ? derivedRaw.summaryRu.slice(0, 600) : '',
    },
    noteRu: WHATIF_NOTE_RU,
  };
  return { ok: true, value };
}

// ── Интерактивный прямой солвер перетаскивания суставов на видео ───────────

export type WhatIfDragJointKind = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'torso' | 'bar';

export type WhatIfDragSide = 'left' | 'right' | 'center' | 'L' | 'R';

export interface WhatIfFrameDims {
  width: number;
  height: number;
  /** Масштаб см/пиксель (по умолчанию 0.25). */
  cmPerPx?: number;
  /** Точка грифа факта (пиксели) — база для перетаскивания штанги. */
  barFactPx?: { x: number; y: number } | null;
  /** Плоскость съёмки (во фронтальной колено меняет вальгус, в сагиттальной — сгибание). */
  plane?: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT';
}

export interface WhatIfJointDragResult {
  edits: VideoWhatIfEdits;
  jointKind: WhatIfDragJointKind;
  side: 'left' | 'right' | 'center';
  /** Ключевой угол на факте, градусы. */
  beforeDeg: number;
  /** Ключевой угол после правки, градусы. */
  afterDeg: number;
  /** Изменение afterDeg - beforeDeg, градусы. */
  deltaDeg: number;
  /** Линейное смещение (для 'bar' и подъёма пятки в 'ankle'), см. */
  beforeCm?: number;
  afterCm?: number;
  deltaCm?: number;
  /** true, если значение упёрлось в анатомический предел ROM или WHATIF_LIMITS. */
  clamped: boolean;
  labelRu: string;
  labelEn: string;
}

const DRAG_LABELS: Record<WhatIfDragJointKind, { ru: string; en: string }> = {
  shoulder: { ru: 'Наклон корпуса (плечо)', en: 'Trunk lean (shoulder)' },
  elbow: { ru: 'Плечо / отведение локтя', en: 'Shoulder / elbow angle' },
  wrist: { ru: 'Сгибание локтя (кисть)', en: 'Elbow flexion (wrist)' },
  hip: { ru: 'Тазобедренный / сдвиг таза', en: 'Hip angle / shift' },
  knee: { ru: 'Колено / вальгус', en: 'Knee angle / valgus' },
  ankle: { ru: 'Голеностоп / пятка', en: 'Ankle / heel lift' },
  torso: { ru: 'Наклон корпуса', en: 'Torso lean' },
  bar: { ru: 'Положение грифа', en: 'Bar path offset' },
};

function normalizeDragSide(
  side: WhatIfDragSide,
  factNorm: ReadonlyArray<WhatIfPosePoint | null>,
  jointKind: WhatIfDragJointKind,
): 'left' | 'right' | 'center' {
  if (jointKind === 'torso' || jointKind === 'bar') return 'center';
  if (side === 'left' || side === 'L') return 'left';
  if (side === 'right' || side === 'R') return 'right';
  const lIdx =
    jointKind === 'shoulder'
      ? IDX.LEFT_SHOULDER
      : jointKind === 'elbow'
        ? IDX.LEFT_ELBOW
        : jointKind === 'wrist'
          ? IDX.LEFT_WRIST
          : jointKind === 'hip'
            ? IDX.LEFT_HIP
            : jointKind === 'knee'
              ? IDX.LEFT_KNEE
              : IDX.LEFT_ANKLE;
  const rIdx = lIdx + 1;
  const vl = factNorm[lIdx]?.visibility ?? 0;
  const vr = factNorm[rIdx]?.visibility ?? 0;
  return vl >= vr ? 'left' : 'right';
}

function signedTrunkTiltDeg(top: P2, bottom: P2, facing: number): number {
  const dx = (top.x - bottom.x) * facing;
  const dy = -(top.y - bottom.y);
  if (Math.hypot(dx, dy) < 1e-6) return 0;
  return (Math.atan2(dx, Math.max(1e-6, dy)) * 180) / Math.PI;
}

/**
 * Прямой детерминированный солвер перетаскивания сустава/корпуса/грифа поверх видео (< 0.2 мс).
 * Переводит целевую точку указателя (нормированные 0..1) в обновлённый `VideoWhatIfEdits`
 * и живое показание угла (`beforeDeg`, `afterDeg`, `deltaDeg`) без мутации входов.
 */
export function computeJointDragEdit(
  factPose: ReadonlyArray<WhatIfPosePoint> | null | undefined,
  currentEdits: Partial<VideoWhatIfEdits> | null | undefined,
  jointKind: WhatIfDragJointKind,
  side: WhatIfDragSide,
  targetNormX: number,
  targetNormY: number,
  frameDims: WhatIfFrameDims,
): WhatIfJointDragResult {
  const base = clampVideoWhatIfEdits(currentEdits);
  const label = DRAG_LABELS[jointKind] ?? { ru: jointKind, en: jointKind };
  const width = Number.isFinite(frameDims?.width) && frameDims.width > 0 ? frameDims.width : 1;
  const height = Number.isFinite(frameDims?.height) && frameDims.height > 0 ? frameDims.height : 1;
  const cmPerPx =
    Number.isFinite(frameDims?.cmPerPx) && (frameDims.cmPerPx as number) > 0 ? (frameDims.cmPerPx as number) : 0.25;
  const plane = frameDims?.plane ?? 'SAGITTAL';
  const frontal = plane === 'FRONTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';

  const arr = Array.isArray(factPose) ? factPose : [];
  const factNorm: Array<WhatIfPosePoint | null> = [];
  const factPx: Array<P2 | null> = [];
  for (let i = 0; i < 33; i++) {
    const p = arr[i];
    if (isFinitePoint(p)) {
      factNorm.push(p);
      factPx.push({ x: p.x * width, y: p.y * height });
    } else {
      factNorm.push(null);
      factPx.push(null);
    }
  }
  const resolvedSide = normalizeDragSide(side, factNorm, jointKind);
  const noop = (): WhatIfJointDragResult => ({
    edits: base,
    jointKind,
    side: resolvedSide,
    beforeDeg: 0,
    afterDeg: 0,
    deltaDeg: 0,
    clamped: false,
    labelRu: label.ru,
    labelEn: label.en,
  });
  if (!Number.isFinite(targetNormX) || !Number.isFinite(targetNormY)) return noop();

  const target: P2 = {
    x: Math.max(-0.5, Math.min(1.5, targetNormX)) * width,
    y: Math.max(-0.5, Math.min(1.5, targetNormY)) * height,
  };
  const facing = facingDirection(factPx);
  const isLeft = resolvedSide !== 'right';
  const shIdx = isLeft ? IDX.LEFT_SHOULDER : IDX.RIGHT_SHOULDER;
  const elIdx = isLeft ? IDX.LEFT_ELBOW : IDX.RIGHT_ELBOW;
  const wrIdx = isLeft ? IDX.LEFT_WRIST : IDX.RIGHT_WRIST;
  const hipIdx = isLeft ? IDX.LEFT_HIP : IDX.RIGHT_HIP;
  const knIdx = isLeft ? IDX.LEFT_KNEE : IDX.RIGHT_KNEE;
  const anIdx = isLeft ? IDX.LEFT_ANKLE : IDX.RIGHT_ANKLE;
  const toeIdx = isLeft ? IDX.LEFT_TOE : IDX.RIGHT_TOE;
  const hipL = factPx[IDX.LEFT_HIP];
  const hipR = factPx[IDX.RIGHT_HIP];
  const shL = factPx[IDX.LEFT_SHOULDER];
  const shR = factPx[IDX.RIGHT_SHOULDER];
  const hipMid = hipL && hipR ? mid2(hipL, hipR) : (hipL ?? hipR ?? null);
  const shMid = shL && shR ? mid2(shL, shR) : (shL ?? shR ?? null);

  const next: VideoWhatIfEdits = { ...base };
  let beforeDeg = 0;
  let afterDeg = 0;
  let beforeCm: number | undefined;
  let afterCm: number | undefined;
  let deltaCm: number | undefined;
  let clamped = false;

  if (jointKind === 'torso' || jointKind === 'shoulder') {
    if (!hipMid || !shMid) return noop();
    const factTilt = signedTrunkTiltDeg(shMid, hipMid, facing);
    const desiredTilt = signedTrunkTiltDeg(target, hipMid, facing);
    const otherTorso = base.lumbarDeltaDeg + 0.5 * base.pelvicTiltDeg + 0.6 * base.thoracicDeltaDeg;
    const rawDelta = desiredTilt - factTilt - otherTorso;
    const lim = WHATIF_LIMITS.torsoLeanDeg;
    const clampedDelta = Math.max(lim[0], Math.min(lim[1], rawDelta));
    clamped = Math.abs(clampedDelta - rawDelta) > 0.05;
    next.torsoLeanDeg = round1(clampedDelta);
    beforeDeg = round1(factTilt);
    afterDeg = round1(factTilt + next.torsoLeanDeg + otherTorso);
  } else if (jointKind === 'elbow') {
    const sh = factPx[shIdx];
    const el = factPx[elIdx];
    const hip = factPx[hipIdx] ?? hipMid;
    if (!sh || !el || !hip) return noop();
    const factShoulder = angleAt2(hip, sh, el);
    const rawTarget = angleAt2(hip, sh, target);
    const rom = WHATIF_JOINT_ROM_DEG.SHOULDER;
    const targetRom = Math.max(rom.min, Math.min(rom.max, rawTarget));
    const rawFlex = targetRom - factShoulder;
    const lim = WHATIF_LIMITS.shoulderFlexDeg;
    const clampedFlex = Math.max(lim[0], Math.min(lim[1], rawFlex));
    clamped = Math.abs(clampedFlex - rawFlex) > 0.05 || Math.abs(targetRom - rawTarget) > 0.05;
    next.shoulderFlexDeg = round1(clampedFlex);
    beforeDeg = round1(factShoulder);
    afterDeg = round1(Math.max(rom.min, Math.min(rom.max, factShoulder + next.shoulderFlexDeg)));
  } else if (jointKind === 'wrist') {
    const sh = factPx[shIdx];
    const el = factPx[elIdx];
    const wr = factPx[wrIdx];
    if (!sh || !el || !wr) return noop();
    const factElbow = angleAt2(sh, el, wr);
    const rawTarget = angleAt2(sh, el, target);
    const rom = WHATIF_JOINT_ROM_DEG.ELBOW;
    const targetRom = Math.max(rom.min, Math.min(rom.max, rawTarget));
    const rawFlex = factElbow - targetRom;
    const lim = WHATIF_LIMITS.elbowFlexDeg;
    const clampedFlex = Math.max(lim[0], Math.min(lim[1], rawFlex));
    clamped = Math.abs(clampedFlex - rawFlex) > 0.05 || Math.abs(targetRom - rawTarget) > 0.05;
    next.elbowFlexDeg = round1(clampedFlex);
    beforeDeg = round1(factElbow);
    afterDeg = round1(Math.max(rom.min, Math.min(rom.max, factElbow - next.elbowFlexDeg)));
  } else if (jointKind === 'hip') {
    const hip = factPx[hipIdx] ?? hipMid;
    const sh = factPx[shIdx] ?? shMid;
    const kn = factPx[knIdx];
    if (!hip || !sh || !kn) return noop();
    const factHipDeg = angleAt2(sh, hip, kn);
    const rawShiftCm = (target.x - hip.x) * facing * cmPerPx;
    const shiftLim = WHATIF_LIMITS.hipShiftCm;
    const clampedShift = Math.max(shiftLim[0], Math.min(shiftLim[1], rawShiftCm));
    const shiftClamped = Math.abs(clampedShift - rawShiftCm) > 0.05;
    next.hipShiftCm = round1(clampedShift);
    // Вертикальное смещение таза переводим в сгибание ТБС (вниз по экрану = глубже сгибание).
    const dyCm = (target.y - hip.y) * cmPerPx;
    const rawFlex = dyCm * 2.0;
    const flexLim = WHATIF_LIMITS.hipFlexDeg;
    const rom = WHATIF_JOINT_ROM_DEG.HIP;
    const clampedFlex = Math.max(flexLim[0], Math.min(flexLim[1], rawFlex));
    const targetHipAfterFlex = Math.max(rom.min, Math.min(rom.max, factHipDeg - clampedFlex));
    const finalFlex = factHipDeg - targetHipAfterFlex;
    next.hipFlexDeg = round1(Math.max(flexLim[0], Math.min(flexLim[1], finalFlex)));
    clamped =
      shiftClamped ||
      Math.abs(clampedFlex - rawFlex) > 0.05 ||
      Math.abs(targetHipAfterFlex - (factHipDeg - clampedFlex)) > 0.05;
    const shiftPx = (next.hipShiftCm * facing) / cmPerPx;
    const shiftedHip = { x: hip.x + shiftPx, y: hip.y };
    const shiftedSh = { x: sh.x + shiftPx, y: sh.y };
    const angleAfterShift = angleAt2(shiftedSh, shiftedHip, kn);
    beforeDeg = round1(factHipDeg);
    afterDeg = round1(Math.max(rom.min, Math.min(rom.max, angleAfterShift - next.hipFlexDeg)));
    beforeCm = 0;
    afterCm = next.hipShiftCm;
    deltaCm = next.hipShiftCm;
  } else if (jointKind === 'knee') {
    const hip = factPx[hipIdx];
    const kn = factPx[knIdx];
    const an = factPx[anIdx];
    if (!hip || !kn || !an) return noop();
    if (frontal) {
      const centerX = hipMid ? hipMid.x : hip.x;
      const sideSign = Math.abs(kn.x - centerX) > 1e-4 ? Math.sign(kn.x - centerX) : isLeft ? -1 : 1;
      const thighLen = Math.max(1e-3, len2(sub2(kn, hip)));
      const factOutDeg = (Math.atan2((kn.x - hip.x) * sideSign, Math.max(1e-3, kn.y - hip.y)) * 180) / Math.PI;
      const targetOutDeg =
        (Math.atan2((target.x - hip.x) * sideSign, Math.max(1e-3, Math.max(thighLen * 0.1, target.y - hip.y))) * 180) /
        Math.PI;
      const rawValgus = factOutDeg - targetOutDeg;
      const lim = WHATIF_LIMITS.kneeValgusDeg;
      const clampedValgus = Math.max(lim[0], Math.min(lim[1], rawValgus));
      clamped = Math.abs(clampedValgus - rawValgus) > 0.05;
      next.kneeValgusDeg = round1(clampedValgus);
      beforeDeg = round1(0);
      afterDeg = next.kneeValgusDeg;
    } else {
      const factKnee = angleAt2(hip, kn, an);
      const rawTarget = angleAt2(hip, target, an);
      const rom = WHATIF_JOINT_ROM_DEG.KNEE;
      const targetRom = Math.max(rom.min, Math.min(rom.max, rawTarget));
      const rawFlex = factKnee - targetRom;
      const lim = WHATIF_LIMITS.kneeFlexDeg;
      const clampedFlex = Math.max(lim[0], Math.min(lim[1], rawFlex));
      clamped = Math.abs(clampedFlex - rawFlex) > 0.05 || Math.abs(targetRom - rawTarget) > 0.05;
      next.kneeFlexDeg = round1(clampedFlex);
      beforeDeg = round1(factKnee);
      afterDeg = round1(Math.max(rom.min, Math.min(rom.max, factKnee - next.kneeFlexDeg)));
    }
  } else if (jointKind === 'ankle') {
    const kn = factPx[knIdx];
    const an = factPx[anIdx];
    const toe = factPx[toeIdx];
    if (!kn || !an) return noop();
    const rawLiftCm = (an.y - target.y) * cmPerPx;
    const liftLim = WHATIF_LIMITS.heelLiftCm;
    const clampedLift = Math.max(liftLim[0], Math.min(liftLim[1], rawLiftCm));
    next.heelLiftCm = round1(clampedLift);
    const factAnkle = toe ? angleAt2(kn, an, toe) : verticalDeviationDeg(sub2(an, kn));
    const targetAnkleRaw = toe ? angleAt2(kn, target, toe) : verticalDeviationDeg(sub2(target, kn));
    const rom = WHATIF_JOINT_ROM_DEG.ANKLE;
    const targetAnkleRom = Math.max(rom.min, Math.min(rom.max, targetAnkleRaw));
    const rawFlex = factAnkle - targetAnkleRom;
    const flexLim = WHATIF_LIMITS.ankleFlexDeg;
    const clampedFlex = Math.max(flexLim[0], Math.min(flexLim[1], rawFlex));
    next.ankleFlexDeg = round1(clampedFlex);
    clamped =
      Math.abs(clampedLift - rawLiftCm) > 0.05 ||
      Math.abs(clampedFlex - rawFlex) > 0.05 ||
      Math.abs(targetAnkleRom - targetAnkleRaw) > 0.05;
    beforeDeg = round1(factAnkle);
    afterDeg = round1(Math.max(rom.min, Math.min(rom.max, factAnkle - next.ankleFlexDeg)));
    beforeCm = 0;
    afterCm = next.heelLiftCm;
    deltaCm = next.heelLiftCm;
  } else if (jointKind === 'bar') {
    const wrL = factPx[IDX.LEFT_WRIST];
    const wrR = factPx[IDX.RIGHT_WRIST];
    const barRef =
      frameDims?.barFactPx && Number.isFinite(frameDims.barFactPx.x) && Number.isFinite(frameDims.barFactPx.y)
        ? frameDims.barFactPx
        : wrL && wrR
          ? mid2(wrL, wrR)
          : (wrL ?? wrR ?? shMid);
    if (!barRef) return noop();
    const rawDxCm = (target.x - barRef.x) * cmPerPx;
    const rawDyCm = (barRef.y - target.y) * cmPerPx;
    const limX = WHATIF_LIMITS.barOffsetXCm;
    const limY = WHATIF_LIMITS.barOffsetYCm;
    next.barOffsetXCm = round1(Math.max(limX[0], Math.min(limX[1], rawDxCm)));
    next.barOffsetYCm = round1(Math.max(limY[0], Math.min(limY[1], rawDyCm)));
    clamped = Math.abs(next.barOffsetXCm - rawDxCm) > 0.05 || Math.abs(next.barOffsetYCm - rawDyCm) > 0.05;
    const origin = hipMid ?? barRef;
    beforeDeg = round1(signedTrunkTiltDeg(barRef, origin, facing));
    const newBar = { x: barRef.x + next.barOffsetXCm / cmPerPx, y: barRef.y - next.barOffsetYCm / cmPerPx };
    afterDeg = round1(signedTrunkTiltDeg(newBar, origin, facing));
    beforeCm = 0;
    afterCm = round1(Math.hypot(next.barOffsetXCm, next.barOffsetYCm));
    deltaCm = afterCm;
  }

  const finalEdits = clampVideoWhatIfEdits(next);
  return {
    edits: finalEdits,
    jointKind,
    side: resolvedSide,
    beforeDeg,
    afterDeg,
    deltaDeg: round1(afterDeg - beforeDeg),
    ...(beforeCm !== undefined ? { beforeCm, afterCm, deltaCm } : {}),
    clamped,
    labelRu: label.ru,
    labelEn: label.en,
  };
}

// ── Live 3D Retarget для Split-Screen Ghost + Edited PBR Athlete ───────────

export interface WhatIfRetargetPose {
  quaternions: Record<string, Quat>;
  rootOffset: { x: number; y: number; z: number };
}

export interface WhatIfRetargetBundle {
  editedRetarget: WhatIfRetargetPose | null;
  ghostRetarget: WhatIfRetargetPose | null;
  muscleActivations: Record<string, number>;
}

const DEFAULT_RETARGET_ANTHRO = defaultAnthropometry({ sex: 'MALE', heightCm: 178, bodyWeightKg: 80 });

function synthesizeModelLandmarksFrom2d(
  pose: ReadonlyArray<WhatIfPosePoint>,
  facing: number,
  frontal: boolean,
): PoseLandmark[] {
  const get = (i: number): P2 => {
    const p = pose[i];
    return p && isFinitePoint(p) ? { x: p.x, y: p.y } : { x: 0.5, y: 0.5 };
  };
  const shL = get(IDX.LEFT_SHOULDER);
  const shR = get(IDX.RIGHT_SHOULDER);
  const hipL = get(IDX.LEFT_HIP);
  const hipR = get(IDX.RIGHT_HIP);
  const shMid = mid2(shL, shR);
  const hipMid = mid2(hipL, hipR);
  const torsoLen = Math.max(0.08, Math.hypot(shMid.x - hipMid.x, shMid.y - hipMid.y));
  const scale = 0.5 / torsoLen;

  const lateralDefaults: Partial<Record<number, number>> = {
    [MP.LEFT_SHOULDER]: -0.19,
    [MP.RIGHT_SHOULDER]: 0.19,
    [MP.LEFT_ELBOW]: -0.24,
    [MP.RIGHT_ELBOW]: 0.24,
    [MP.LEFT_WRIST]: -0.26,
    [MP.RIGHT_WRIST]: 0.26,
    [MP.LEFT_HIP]: -0.11,
    [MP.RIGHT_HIP]: 0.11,
    [MP.LEFT_KNEE]: -0.11,
    [MP.RIGHT_KNEE]: 0.11,
    [MP.LEFT_ANKLE]: -0.11,
    [MP.RIGHT_ANKLE]: 0.11,
    [MP.LEFT_HEEL]: -0.11,
    [MP.RIGHT_HEEL]: 0.11,
    [MP.LEFT_FOOT_INDEX]: -0.11,
    [MP.RIGHT_FOOT_INDEX]: 0.11,
  };

  const out: PoseLandmark[] = [];
  for (let i = 0; i < 33; i++) {
    const p = pose[i];
    const vis = p && typeof p.visibility === 'number' && Number.isFinite(p.visibility) ? p.visibility : 0.9;
    const dx = (p?.x ?? hipMid.x) - hipMid.x;
    const dy = hipMid.y - (p?.y ?? hipMid.y);
    if (frontal) {
      out.push({
        x: dx * scale,
        y: dy * scale,
        z: 0,
        visibility: vis,
        presence: vis,
      });
    } else {
      out.push({
        x: lateralDefaults[i] ?? 0,
        y: dy * scale,
        z: dx * facing * scale,
        visibility: vis,
        presence: vis,
      });
    }
  }
  return out;
}

function quatMapToRecord(map: Map<string, Quat>): Record<string, Quat> {
  const out: Record<string, Quat> = {};
  for (const [k, q] of map) {
    out[k] = {
      x: Math.round(q.x * 10000) / 10000,
      y: Math.round(q.y * 10000) / 10000,
      z: Math.round(q.z * 10000) / 10000,
      w: Math.round(q.w * 10000) / 10000,
    };
  }
  return out;
}

/**
 * Конвертирует `VideoWhatIfResult` (и опциональные реальные MediaPipe `worldLandmarks` кадра)
 * в пару кватернионных ретаргетов для `Biomechanics3DView` (`retarget` и `ghostRetarget`)
 * + карту активации мышц `0..1` для мгновенной синхронизации 3D Heatmap во время правки.
 */
export function buildWhatIfRetarget(
  result: VideoWhatIfResult | null | undefined,
  factWorldLandmarks?: ReadonlyArray<PoseLandmark> | null,
): WhatIfRetargetBundle {
  if (!result || !result.feasible || result.factPose.length < 29 || result.editedPose.length < 29) {
    return { editedRetarget: null, ghostRetarget: null, muscleActivations: {} };
  }

  const factPx: Array<P2 | null> = result.factPose.map((p) => (isFinitePoint(p) ? { x: p.x, y: p.y } : null));
  const facing = facingDirection(factPx);
  const shL = factPx[IDX.LEFT_SHOULDER];
  const shR = factPx[IDX.RIGHT_SHOULDER];
  const hipL = factPx[IDX.LEFT_HIP];
  const hipR = factPx[IDX.RIGHT_HIP];
  const shWidth = shL && shR ? Math.abs(shR.x - shL.x) : 0;
  const frontal = shWidth > 0.08;

  const hasWorld = Array.isArray(factWorldLandmarks) && factWorldLandmarks.length >= 29;
  const modelFact: PoseLandmark[] = hasWorld
    ? modelLandmarksFromWorld(factWorldLandmarks as PoseLandmark[])
    : synthesizeModelLandmarksFrom2d(result.factPose, facing, frontal);

  let modelEdited: PoseLandmark[];
  if (!result.edited || result.weight <= 0) {
    modelEdited = modelFact;
  } else if (hasWorld) {
    const shMid = shL && shR ? mid2(shL, shR) : null;
    const hipMid = hipL && hipR ? mid2(hipL, hipR) : null;
    const torsoLen = shMid && hipMid ? Math.max(0.08, Math.hypot(shMid.x - hipMid.x, shMid.y - hipMid.y)) : 0.25;
    const scale = 0.5 / torsoLen;
    modelEdited = modelFact.map((ml, i) => {
      const fp = result.factPose[i];
      const ep = result.editedPose[i];
      if (!fp || !ep || !isFinitePoint(fp) || !isFinitePoint(ep)) return { ...ml };
      const dx = (ep.x - fp.x) * scale;
      const dy = (fp.y - ep.y) * scale;
      return {
        ...ml,
        x: frontal ? ml.x + dx : ml.x,
        y: ml.y + dy,
        z: frontal ? ml.z : ml.z + dx * facing,
      };
    });
  } else {
    modelEdited = synthesizeModelLandmarksFrom2d(result.editedPose, facing, frontal);
  }

  const ghostQuats = retargetPoseToQuaternions(modelFact, { coords: 'MODEL' });
  const ghostRoot = estimateRootOffsetModel(modelFact, DEFAULT_RETARGET_ANTHRO);
  const editedQuats =
    modelEdited === modelFact ? ghostQuats : retargetPoseToQuaternions(modelEdited, { coords: 'MODEL' });
  const editedRoot =
    modelEdited === modelFact ? ghostRoot : estimateRootOffsetModel(modelEdited, DEFAULT_RETARGET_ANTHRO);

  const muscleActivations: Record<string, number> = {};
  let maxAfter = 0;
  for (const m of result.muscles) {
    if (Number.isFinite(m.afterPct) && m.afterPct > maxAfter) maxAfter = m.afterPct;
  }
  if (maxAfter > 0) {
    for (const m of result.muscles) {
      const v = Math.max(0, Math.min(1, m.afterPct / maxAfter));
      muscleActivations[m.bundleId] = Math.round(v * 1000) / 1000;
    }
  }

  return {
    editedRetarget: {
      quaternions: quatMapToRecord(editedQuats),
      rootOffset: {
        x: round2(editedRoot.x),
        y: round2(editedRoot.y),
        z: round2(editedRoot.z),
      },
    },
    ghostRetarget: {
      quaternions: quatMapToRecord(ghostQuats),
      rootOffset: {
        x: round2(ghostRoot.x),
        y: round2(ghostRoot.y),
        z: round2(ghostRoot.z),
      },
    },
    muscleActivations,
  };
}

// ── Bottom / Mid / Top ROM зоны и кривые по подходу (ТЗ §6.3) ───────────────

export interface WhatIfRomZones {
  /** Средние относительные доли пучков (%) в нижней трети ROM (0–33%). */
  bottom: Record<string, number>;
  /** Средние относительные доли пучков (%) в средней трети ROM (34–66%). */
  mid: Record<string, number>;
  /** Средние относительные доли пучков (%) в верхней трети ROM (67–100%). */
  top: Record<string, number>;
}

export interface WhatIfRomCurvePoint {
  phasePct: number;
  tMs: number;
  frameIndex: number;
  sharesAfterPct: Record<string, number>;
  sharesBeforePct: Record<string, number>;
  peakMomentNm: number;
  kneeDeg: number | null;
  hipDeg: number | null;
  elbowDeg: number | null;
}

export interface WhatIfSetProfile {
  schema: typeof WHATIF_SCHEMA;
  scope: WhatIfScope;
  framesUsed: number;
  romZones: WhatIfRomZones;
  romZonesFact: WhatIfRomZones;
  romCurvePoints: WhatIfRomCurvePoint[];
  peaks: Record<string, { peakPct: number; peakPhasePct: number; deltaFromBaselinePct: number }>;
  topBundles: Array<{
    bundleId: string;
    nameRu: string;
    groupRu: string;
    bottomPct: number;
    midPct: number;
    topPct: number;
    meanAfterPct: number;
    meanDeltaPct: number;
  }>;
  noteRu: string;
}

function normalizeZoneMap(sums: Map<string, number>, count: number): Record<string, number> {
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
  let roundedSum = 0;
  let topId = avg[0][0];
  let topVal = -1;
  for (const [id, v] of avg) {
    const pct = round1((v / total) * 100);
    out[id] = pct;
    roundedSum += pct;
    if (v > topVal) {
      topVal = v;
      topId = id;
    }
  }
  const residual = round1(100 - roundedSum);
  if (Math.abs(residual) >= 0.05 && topId in out) {
    out[topId] = round1(out[topId] + residual);
  }
  return out;
}

/**
 * Профиль подхода What-If по кадрам (ТЗ §6.3): разбивка долей пучков на зоны ROM
 * Bottom (0–33%) / Mid (34–66%) / Top (67–100%), кривая Bottom→Top и пиковые фазы.
 * При длинных роликах детерминированно берётся до 25 равномерных кадров.
 */
export function computeWhatIfSetProfile(
  frames: ReadonlyArray<WhatIfFrameContext>,
  edits: VideoWhatIfEdits,
  opts: Omit<WhatIfContextInput, 'frame' | 'edits'> = {},
): WhatIfSetProfile {
  const scope: WhatIfScope = opts.scope ?? 'set';
  const list = Array.isArray(frames) ? frames : [];
  const maxSamples = 25;
  const indices: number[] = [];
  if (list.length <= maxSamples) {
    for (let i = 0; i < list.length; i++) indices.push(i);
  } else {
    for (let s = 0; s < maxSamples; s++) {
      indices.push(Math.round((s * (list.length - 1)) / (maxSamples - 1)));
    }
  }

  const zonesAfter = {
    bottom: new Map<string, number>(),
    mid: new Map<string, number>(),
    top: new Map<string, number>(),
  };
  const zonesFact = {
    bottom: new Map<string, number>(),
    mid: new Map<string, number>(),
    top: new Map<string, number>(),
  };
  const zoneCounts = { bottom: 0, mid: 0, top: 0 };
  const totalAfter = new Map<string, number>();
  const totalFact = new Map<string, number>();
  const peakAfter = new Map<string, { pct: number; phasePct: number }>();
  const peakFact = new Map<string, number>();
  const romCurvePoints: WhatIfRomCurvePoint[] = [];

  let framesUsed = 0;
  for (const idx of indices) {
    const f = list[idx];
    if (!f) continue;
    const res = computeVideoWhatIf({ ...opts, scope, frame: f, edits });
    if (!res.feasible) continue;
    framesUsed += 1;

    const rawPhase = Number.isFinite(f.phasePct)
      ? (f.phasePct as number)
      : list.length > 1
        ? (idx / (list.length - 1)) * 100
        : 50;
    const phasePct = round1(Math.max(0, Math.min(100, rawPhase)));
    const bucket: 'bottom' | 'mid' | 'top' = phasePct <= 33 ? 'bottom' : phasePct <= 66 ? 'mid' : 'top';
    zoneCounts[bucket] += 1;

    const sharesAfterPct: Record<string, number> = {};
    const sharesBeforePct: Record<string, number> = {};
    for (const m of res.muscles) {
      sharesAfterPct[m.bundleId] = m.afterPct;
      sharesBeforePct[m.bundleId] = m.beforePct;
      zonesAfter[bucket].set(m.bundleId, (zonesAfter[bucket].get(m.bundleId) ?? 0) + m.afterPct);
      zonesFact[bucket].set(m.bundleId, (zonesFact[bucket].get(m.bundleId) ?? 0) + m.beforePct);
      totalAfter.set(m.bundleId, (totalAfter.get(m.bundleId) ?? 0) + m.afterPct);
      totalFact.set(m.bundleId, (totalFact.get(m.bundleId) ?? 0) + m.beforePct);
      const prevPeak = peakAfter.get(m.bundleId);
      if (!prevPeak || m.afterPct > prevPeak.pct) {
        peakAfter.set(m.bundleId, { pct: m.afterPct, phasePct });
      }
      const prevFact = peakFact.get(m.bundleId) ?? 0;
      if (m.beforePct > prevFact) peakFact.set(m.bundleId, m.beforePct);
    }

    let peakMomentNm = 0;
    for (const j of res.joints) {
      const m = j.momentEditedNm ?? j.momentFactNm ?? 0;
      if (m > peakMomentNm) peakMomentNm = m;
    }
    romCurvePoints.push({
      phasePct,
      tMs: f.tMs,
      frameIndex: f.frameIndex,
      sharesAfterPct,
      sharesBeforePct,
      peakMomentNm: round1(peakMomentNm),
      kneeDeg: res.angles.edited.kneeLeft ?? res.angles.edited.kneeRight,
      hipDeg: res.angles.edited.hipLeft ?? res.angles.edited.hipRight,
      elbowDeg: res.angles.edited.elbowLeft ?? res.angles.edited.elbowRight,
    });
  }

  romCurvePoints.sort((a, b) => (a.phasePct !== b.phasePct ? a.phasePct - b.phasePct : a.tMs - b.tMs));

  const romZones: WhatIfRomZones = {
    bottom: normalizeZoneMap(zonesAfter.bottom, zoneCounts.bottom),
    mid: normalizeZoneMap(zonesAfter.mid, zoneCounts.mid),
    top: normalizeZoneMap(zonesAfter.top, zoneCounts.top),
  };
  const romZonesFact: WhatIfRomZones = {
    bottom: normalizeZoneMap(zonesFact.bottom, zoneCounts.bottom),
    mid: normalizeZoneMap(zonesFact.mid, zoneCounts.mid),
    top: normalizeZoneMap(zonesFact.top, zoneCounts.top),
  };

  const peaks: WhatIfSetProfile['peaks'] = {};
  for (const [id, pk] of peakAfter) {
    peaks[id] = {
      peakPct: round1(pk.pct),
      peakPhasePct: pk.phasePct,
      deltaFromBaselinePct: round1(pk.pct - (peakFact.get(id) ?? 0)),
    };
  }

  const topBundles = WHATIF_MUSCLES.map((def) => {
    const meanAfterPct = framesUsed > 0 ? round1((totalAfter.get(def.bundleId) ?? 0) / framesUsed) : 0;
    const meanBeforePct = framesUsed > 0 ? round1((totalFact.get(def.bundleId) ?? 0) / framesUsed) : 0;
    return {
      bundleId: def.bundleId,
      nameRu: def.nameRu,
      groupRu: def.groupRu,
      bottomPct: romZones.bottom[def.bundleId] ?? 0,
      midPct: romZones.mid[def.bundleId] ?? 0,
      topPct: romZones.top[def.bundleId] ?? 0,
      meanAfterPct,
      meanDeltaPct: round1(meanAfterPct - meanBeforePct),
    };
  })
    .filter((b) => b.meanAfterPct > 0 || b.bottomPct > 0 || b.midPct > 0 || b.topPct > 0)
    .sort((a, b) => b.meanAfterPct - a.meanAfterPct || (a.bundleId < b.bundleId ? -1 : 1))
    .slice(0, 8);

  return {
    schema: WHATIF_SCHEMA,
    scope,
    framesUsed,
    romZones,
    romZonesFact,
    romCurvePoints,
    peaks,
    topBundles,
    noteRu: WHATIF_NOTE_RU,
  };
}
