/**
 * full-body.ts — детерминированный слой полного тела для биомеханики:
 * таксономия 35 суставов в 8 регионах и 107 мышечных пучков (34 existing + 73 proposed),
 * 3D-кинематическое дерево от антропометрии, кривые углов, ЦМ, контактные точки,
 * нормированная модельная мышечная оценка «только тяга» (PULL) и валидатор FullBodyMotionSpec.
 *
 * Конвенция осей (СИ, метры): x — вперёд (anterior+), y — вверх (vertical+),
 * z — вправо (right+, left−). Углы — градусы; фаза — 0..100%.
 * tensionNorm/activationNorm — безразмерная нормированная модельная оценка 0..1:
 * это не Ньютоны, не дозировка и не физиологическая активация конкретного человека.
 * Мышечная тяга всегда неотрицательна (PULL): вектор в UI рисуется от insertion к origin.
 */
import jointsRaw from '../../data/biomechanics/full-body-joints.json';
import musclesRaw from '../../data/biomechanics/full-body-muscles.json';
import {
  GRAVITY,
  normalizeAnthropometry,
  normalizedBodyFractions,
  SEGMENT_LENGTH_RATIO,
  segmentInertiaKgM2,
  segmentMassKg,
} from './anthropometry';
import { forceLengthFactor, getBundleDef, momentArmAt, normalizedFiberLength } from './muscles';
import { muscleSourceForBundle, muscleSourceValues } from './muscle-source-registry';
import type { Anthropometry, JointKey, MuscleMode, Vec3 } from './types';

// ── Публичные типы каталога полного тела ─────────────────────────────────────

export type FullBodyRegion =
  'head_neck' | 'trunk' | 'pelvis' | 'shoulder_girdle' | 'upper_limb' | 'hand' | 'lower_limb' | 'foot';

export type FullBodyMuscleSource = 'existing' | 'proposed';

export interface FullBodyDofDef {
  id: string;
  plane: 'SAGITTAL' | 'FRONTAL' | 'TRANSVERSE' | 'MULTI';
  labelRu: string;
}

export interface FullBodyJointDef {
  id: string;
  region: FullBodyRegion;
  side: 'midline' | 'bilateral';
  parent: string | null;
  dof: FullBodyDofDef[];
  engine: {
    supported: boolean;
    requiresEngineExtension?: boolean;
    jointKey?: string;
    primaryDof?: string;
    note?: string;
  };
}

export interface FullBodyMuscleDef {
  bundleId: string;
  groupId: string;
  bodyRegion: FullBodyRegion;
  layer: 'SUPERFICIAL' | 'DEEP';
  joints: string[];
  engine: FullBodyMuscleSource;
  legacyRegion?: string;
}

interface RawFullBodyJointsFile {
  regions: string[];
  joints: Array<{
    id: string;
    region: string;
    side: string;
    parent: string | null;
    dof: Array<{ id: string; plane: string; labelRu: string }>;
    engine: {
      supported: boolean;
      requiresEngineExtension?: boolean;
      jointKey?: string;
      primaryDof?: string;
      note?: string;
    };
  }>;
}

interface RawFullBodyMusclesFile {
  regions: string[];
  muscles: Array<{
    bundleId: string;
    groupId: string;
    bodyRegion: string;
    layer: string;
    joints: string[];
    engine: string;
    legacyRegion?: string;
  }>;
}

const jointsFile = jointsRaw as unknown as RawFullBodyJointsFile;
const musclesFile = musclesRaw as unknown as RawFullBodyMusclesFile;

export const FULL_BODY_REGIONS: readonly FullBodyRegion[] = jointsFile.regions.map((r) => r as FullBodyRegion);

export const FULL_BODY_JOINTS: readonly FullBodyJointDef[] = jointsFile.joints.map((j) => ({
  id: j.id,
  region: j.region as FullBodyRegion,
  side: j.side === 'bilateral' ? 'bilateral' : 'midline',
  parent: j.parent ?? null,
  dof: j.dof.map((d) => ({
    id: d.id,
    plane: d.plane as FullBodyDofDef['plane'],
    labelRu: d.labelRu,
  })),
  engine: {
    supported: j.engine.supported === true,
    ...(j.engine.requiresEngineExtension !== undefined
      ? { requiresEngineExtension: j.engine.requiresEngineExtension === true }
      : {}),
    ...(j.engine.jointKey !== undefined ? { jointKey: j.engine.jointKey } : {}),
    ...(j.engine.primaryDof !== undefined ? { primaryDof: j.engine.primaryDof } : {}),
    ...(j.engine.note !== undefined ? { note: j.engine.note } : {}),
  },
}));

export const FULL_BODY_MUSCLES: readonly FullBodyMuscleDef[] = musclesFile.muscles.map((m) => ({
  bundleId: m.bundleId,
  groupId: m.groupId,
  bodyRegion: m.bodyRegion as FullBodyRegion,
  layer: m.layer === 'DEEP' ? 'DEEP' : 'SUPERFICIAL',
  joints: [...m.joints],
  engine: m.engine === 'existing' ? 'existing' : 'proposed',
  ...(m.legacyRegion !== undefined ? { legacyRegion: m.legacyRegion } : {}),
}));

export const FULL_BODY_JOINT_IDS: readonly string[] = FULL_BODY_JOINTS.map((j) => j.id);
export const FULL_BODY_MUSCLE_IDS: readonly string[] = FULL_BODY_MUSCLES.map((m) => m.bundleId);

const JOINT_BY_ID: ReadonlyMap<string, FullBodyJointDef> = new Map(FULL_BODY_JOINTS.map((j) => [j.id, j]));
const MUSCLE_BY_ID: ReadonlyMap<string, FullBodyMuscleDef> = new Map(FULL_BODY_MUSCLES.map((m) => [m.bundleId, m]));
const CHILDREN_BY_PARENT: ReadonlyMap<string, readonly string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const j of FULL_BODY_JOINTS) {
    if (!j.parent) continue;
    const list = map.get(j.parent);
    if (list) list.push(j.id);
    else map.set(j.parent, [j.id]);
  }
  return map;
})();

export function getFullBodyCatalogStats(): {
  joints: number;
  muscles: number;
  existing: number;
  proposed: number;
  regions: number;
} {
  let existing = 0;
  for (const m of FULL_BODY_MUSCLES) if (m.engine === 'existing') existing += 1;
  return {
    joints: FULL_BODY_JOINTS.length,
    muscles: FULL_BODY_MUSCLES.length,
    existing,
    proposed: FULL_BODY_MUSCLES.length - existing,
    regions: FULL_BODY_REGIONS.length,
  };
}

// ── Публичные типы спецификации движения полного тела ────────────────────────

export interface FullBodyCurveSpec {
  startDeg?: number;
  bottomDeg?: number;
  endDeg?: number;
  keys?: Array<{ phasePct: number; deg: number }>;
}

export interface FullBodyJointCurve {
  joint: string;
  dof: string;
  role?: string;
  minDeg?: number;
  maxDeg?: number;
  requiresEngineExtension?: boolean;
  /**
   * Необязательная сторона для парного сустава (`LEFT`/`RIGHT`): позволяет задать асимметричные
   * кривые (зашагивание, выпад, жим одной рукой). Без `side` кривая применяется к обеим сторонам;
   * side-кривая перекрывает общую кривую того же DOF только для своей стороны.
   */
  side?: 'LEFT' | 'RIGHT';
  curve: FullBodyCurveSpec;
}

export interface FullBodyMuscleSpec {
  bundleId: string;
  role: 'agonist' | 'antagonist' | 'synergist' | 'stabilizer';
  joints: string[];
  lineOfAction: 'PULL';
  tensionSign: 'NONNEGATIVE';
  requiresEngineExtension?: boolean;
  note?: string;
  expectedActivation?: number;
  forceN?: number;
  tensionN?: number;
}

export interface FullBodyMotionPhase {
  id?: string;
  labelRu: string;
  /** Необязательный английский перевод `labelRu` (UI EN; при отсутствии — честный RU-fallback). */
  labelEn?: string;
  phasePct: number;
}

export interface FullBodyMotionSpec {
  schemaVersion: 1;
  id: string;
  slug: string;
  titleRu: string;
  titleEn?: string;
  sourceText: string;
  /** Необязательный английский перевод `sourceText` (UI EN; при отсутствии — честный RU-fallback). */
  sourceTextEn?: string;
  modelScope?: string;
  bodyCoverage?: string[];
  discipline?: string;
  plane?: string;
  primaryPlane?: string;
  durationSec: number;
  pullOnly: true;
  phases: FullBodyMotionPhase[];
  timeline?: Record<string, unknown>;
  kineticChain?: string[];
  contacts?: Array<{ segment: string; type: string; side?: string }>;
  joints: FullBodyJointCurve[];
  muscles: FullBodyMuscleSpec[];
  engineExtensions?: { joints?: string[]; dofs?: string[]; muscleBundles?: string[]; notes?: string };
  assumptions?: string[];
  /** Необязательный английский перевод `assumptions` (по элементу; при отсутствии — RU-fallback). */
  assumptionsEn?: string[];
  limitations?: string[];
  /** Необязательный английский перевод `limitations` (по элементу; при отсутствии — RU-fallback). */
  limitationsEn?: string[];
  viewer?: Record<string, unknown>;
  [key: string]: unknown;
}

// ── Публичные типы кадров и кривой ───────────────────────────────────────────

export interface FullBodyJointFrame {
  joint: string;
  dof: string;
  side: 'LEFT' | 'RIGHT' | 'MIDLINE' | 'BILATERAL';
  region: FullBodyRegion;
  angleDeg: number;
  position: Vec3;
  extension: boolean;
  specified: boolean;
}

export interface FullBodyMuscleFrame {
  bundleId: string;
  groupId: string;
  bodyRegion: FullBodyRegion;
  role: FullBodyMuscleSpec['role'] | 'idle';
  source: FullBodyMuscleSource;
  joints: string[];
  tensionNorm: number;
  activationNorm: number;
  mode: 'CONCENTRIC' | 'ECCENTRIC' | 'ISOMETRIC';
  pullLine: { origin: Vec3; insertion: Vec3 } | null;
  note?: string;
}

export interface FullBodyContact {
  segment: string;
  type: string;
  side?: string;
  /** Мировая точка контакта (м): сустав по сегменту/стороне; для ground — проекция на пол y=0. */
  position?: Vec3;
}

export interface FullBodyFrame {
  phasePct: number;
  tSec: number;
  durationSec: number;
  phaseLabel: string;
  /** Английская подпись фазы (`labelEn ?? labelRu`); RU `phaseLabel` не меняется. */
  phaseLabelEn?: string;
  modelScope: string;
  bodyCoverage: string[];
  joints: FullBodyJointFrame[];
  muscles: FullBodyMuscleFrame[];
  centerOfMass: Vec3;
  contacts: FullBodyContact[];
  catalog: { joints: number; muscles: number; regions: number };
  engineSupport: { supportedJoints: number; extensionJoints: number };
  modelNote: string;
  /** Английская версия `modelNote` (EN-шаблон, без изменения RU-поля). */
  modelNoteEn?: string;
}

export interface FullBodyCurve {
  frames: FullBodyFrame[];
  peakJointAngleDeg: number;
  peakMuscleTensionNorm: number;
  jointCount: number;
  muscleCount: number;
}

// ── Векторная и матричная математика (детерминированная, без внешних библиотек) ──

const DEG2RAD = Math.PI / 180;
type Mat3 = [number, number, number, number, number, number, number, number, number];
const IDENTITY_MAT3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
type FrameSide = 'LEFT' | 'RIGHT' | 'MIDLINE';

function finiteNum(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteVec(v: Vec3): Vec3 {
  return { x: finiteNum(v.x), y: finiteNum(v.y), z: finiteNum(v.z) };
}

function addVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function subVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scaleVec(v: Vec3, k: number): Vec3 {
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

function normVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!(len > 1e-9) || !Number.isFinite(len)) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function matMul(a: Mat3, b: Mat3): Mat3 {
  const out: number[] = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out as Mat3;
}

function matVec(m: Mat3, v: Vec3): Vec3 {
  return {
    x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
    y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
    z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
  };
}

/** Матрица поворота вокруг оси (формула Родрига) на угол в радианах. */
function rotAxisAngle(axis: Vec3, rad: number): Mat3 {
  if (!Number.isFinite(rad) || Math.abs(rad) < 1e-12) return IDENTITY_MAT3;
  const len = Math.hypot(axis.x, axis.y, axis.z);
  if (!(len > 1e-9) || !Number.isFinite(len)) return IDENTITY_MAT3;
  const ux = axis.x / len;
  const uy = axis.y / len;
  const uz = axis.z / len;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const t = 1 - c;
  return [
    t * ux * ux + c,
    t * ux * uy - s * uz,
    t * ux * uz + s * uy,
    t * ux * uy + s * uz,
    t * uy * uy + c,
    t * uy * uz - s * ux,
    t * ux * uz - s * uy,
    t * uy * uz + s * ux,
    t * uz * uz + c,
  ];
}

// ── Кривые углов суставов ────────────────────────────────────────────────────

interface CurvePoint {
  t: number;
  deg: number;
}

/** Опорные точки кривой в фазе 0..100: keys приоритетнее start/bottom/end, сортировка детерминирована. */
function curveKeyPoints(curve: FullBodyCurveSpec | null | undefined): CurvePoint[] {
  if (!curve || typeof curve !== 'object') return [];
  if (Array.isArray(curve.keys)) {
    const keys = curve.keys
      .filter(
        (k): k is { phasePct: number; deg: number } =>
          !!k && typeof k === 'object' && Number.isFinite(k.phasePct) && Number.isFinite(k.deg),
      )
      .map((k) => ({ t: clampNum(k.phasePct, 0, 100), deg: k.deg }))
      .sort((a, b) => a.t - b.t);
    if (keys.length) return keys;
  }
  const hasStart = typeof curve.startDeg === 'number' && Number.isFinite(curve.startDeg);
  const hasBottom = typeof curve.bottomDeg === 'number' && Number.isFinite(curve.bottomDeg);
  const hasEnd = typeof curve.endDeg === 'number' && Number.isFinite(curve.endDeg);
  const pts: CurvePoint[] = [];
  if (hasStart) pts.push({ t: 0, deg: curve.startDeg as number });
  if (hasBottom) pts.push({ t: 50, deg: curve.bottomDeg as number });
  if (hasEnd) pts.push({ t: 100, deg: curve.endDeg as number });
  return pts;
}

function evaluateCurvePoints(points: readonly CurvePoint[], phasePct: number): number {
  if (!points.length) return 0;
  const p = Number.isFinite(phasePct) ? clampNum(phasePct, 0, 100) : 0;
  if (p <= points[0].t) return finiteNum(points[0].deg, 0);
  const last = points[points.length - 1];
  if (p >= last.t) return finiteNum(last.deg, 0);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (p <= b.t) {
      const span = b.t - a.t;
      if (span <= 1e-9) return finiteNum(b.deg, 0);
      const u = (p - a.t) / span;
      return finiteNum(a.deg + (b.deg - a.deg) * u, 0);
    }
  }
  return finiteNum(last.deg, 0);
}

/**
 * Значение кривой угла сустава в фазе 0..100 (clamp).
 * Поддерживает `{ startDeg, bottomDeg, endDeg }` (0/50/100%) и `{ keys: [{ phasePct, deg }] }`.
 */
export function evaluateFullBodyCurve(curve: FullBodyJointCurve['curve'], phasePct: number): number {
  return evaluateCurvePoints(curveKeyPoints(curve), phasePct);
}

function curveNeutralDeg(points: readonly CurvePoint[]): number {
  return points.length ? finiteNum(points[0].deg, 0) : 0;
}

function curveVelocityDegPerSec(points: readonly CurvePoint[], phasePct: number, durationSec: number): number {
  if (!points.length || !(durationSec > 0)) return 0;
  const epsPct = 0.5;
  const p0 = Math.max(0, phasePct - epsPct);
  const p1 = Math.min(100, phasePct + epsPct);
  if (p1 - p0 <= 1e-9) return 0;
  const dAngle = evaluateCurvePoints(points, p1) - evaluateCurvePoints(points, p0);
  return finiteNum((dAngle / (p1 - p0)) * (100 / durationSec), 0);
}

// ── Антропометрическая нейтральная стойка (модельные пропорции) ──────────────

/** Высота голеностопа от пола, доля роста (Drillis & Contini / Winter — модельная пропорция). */
const ANKLE_HEIGHT_RATIO = 0.039;
/** Длина кисти, доля роста (Drillis & Contini — модельная пропорция). */
const HAND_LENGTH_RATIO = 0.108;
/** Постановка стоп относительно ширины таза (модельная поза, не норматив). */
const MODEL_ANKLE_STANCE_RATIO = 0.8;

interface BodyFrameDims {
  H: number;
  torso: number;
  thigh: number;
  shank: number;
  upperArm: number;
  forearm: number;
  foot: number;
  shoulderHalf: number;
  hipHalf: number;
  handLen: number;
  ankleY: number;
  kneeY: number;
  hipY: number;
  ankleZ: number;
  kneeZ: number;
}

function bodyDims(a: Anthropometry): BodyFrameDims {
  const H = a.heightCm / 100;
  const torso = a.torsoCm / 100;
  const thigh = a.thighCm / 100;
  const shank = a.shankCm / 100;
  const upperArm = a.upperArmCm / 100;
  const forearm = a.forearmCm / 100;
  const foot = (a.footLengthCm ?? a.heightCm * SEGMENT_LENGTH_RATIO.foot) / 100;
  const shoulderHalf = (a.shoulderWidthCm ?? a.heightCm * SEGMENT_LENGTH_RATIO.shoulderWidth) / 200;
  const hipHalf = (a.hipWidthCm ?? a.heightCm * SEGMENT_LENGTH_RATIO.hipWidth) / 200;
  const ankleY = ANKLE_HEIGHT_RATIO * H;
  const kneeY = ankleY + shank;
  const hipY = kneeY + thigh;
  return {
    H,
    torso,
    thigh,
    shank,
    upperArm,
    forearm,
    foot,
    shoulderHalf,
    hipHalf,
    handLen: HAND_LENGTH_RATIO * H,
    ankleY,
    kneeY,
    hipY,
    ankleZ: hipHalf * MODEL_ANKLE_STANCE_RATIO,
    kneeZ: hipHalf * MODEL_ANKLE_STANCE_RATIO,
  };
}

/** Нейтральная позиция сустава (м): s = +1 правая сторона, −1 левая, 0 — середина. */
function restPosition(id: string, side: FrameSide, d: BodyFrameDims): Vec3 {
  const s = side === 'RIGHT' ? 1 : side === 'LEFT' ? -1 : 0;
  const shoulderY = d.hipY + d.torso * 0.94;
  const elbowY = shoulderY - d.upperArm;
  const wristY = elbowY - d.forearm;
  const armZ = d.shoulderHalf * 0.95;
  let p: Vec3;
  switch (id) {
    case 'TEMPOROMANDIBULAR':
      p = { x: d.H * 0.04, y: d.hipY + d.torso + d.H * 0.085, z: 0 };
      break;
    case 'CRANIO_CERVICAL':
      p = { x: 0, y: d.hipY + d.torso + d.H * 0.015, z: 0 };
      break;
    case 'ATLANTO_AXIAL':
      p = { x: 0, y: d.hipY + d.torso + d.H * 0.055, z: 0 };
      break;
    case 'CERVICAL_SPINE':
      p = { x: 0, y: d.hipY + d.torso * 0.98, z: 0 };
      break;
    case 'THORACIC_SPINE':
      p = { x: 0, y: d.hipY + d.torso * 0.62, z: 0 };
      break;
    case 'LUMBAR_SPINE':
      p = { x: 0, y: d.hipY + d.torso * 0.36, z: 0 };
      break;
    case 'LUMBAR_L4_L5':
      p = { x: 0, y: d.hipY + d.torso * 0.2, z: 0 };
      break;
    case 'COSTOVERTEBRAL':
      p = { x: 0, y: d.hipY + d.torso * 0.66, z: s * d.shoulderHalf * 0.55 };
      break;
    case 'SACROILIAC':
      p = { x: 0, y: d.hipY + d.torso * 0.06, z: 0 };
      break;
    case 'PUBIC_SYMPHYSIS':
      p = { x: 0.03, y: d.hipY - d.H * 0.02, z: 0 };
      break;
    case 'STERNOCLAVICULAR':
      p = { x: 0.03, y: d.hipY + d.torso * 0.93, z: s * d.shoulderHalf * 0.16 };
      break;
    case 'ACROMIOCLAVICULAR':
      p = { x: 0, y: d.hipY + d.torso * 0.97, z: s * d.shoulderHalf };
      break;
    case 'SCAPULOTHORACIC':
      p = { x: -0.03, y: d.hipY + d.torso * 0.82, z: s * d.shoulderHalf * 0.62 };
      break;
    case 'SHOULDER':
      p = { x: 0, y: shoulderY, z: s * armZ };
      break;
    case 'ELBOW':
      p = { x: 0, y: elbowY, z: s * armZ };
      break;
    case 'PROXIMAL_RADIOULNAR':
      p = { x: 0, y: elbowY - d.forearm * 0.08, z: s * armZ };
      break;
    case 'DISTAL_RADIOULNAR':
      p = { x: 0, y: elbowY - d.forearm * 0.88, z: s * armZ };
      break;
    case 'WRIST':
      p = { x: 0, y: wristY, z: s * armZ };
      break;
    case 'THUMB_CMC':
      p = { x: 0.02, y: wristY - d.handLen * 0.22, z: s * (armZ + 0.025) };
      break;
    case 'THUMB_MCP':
      p = { x: 0.035, y: wristY - d.handLen * 0.5, z: s * (armZ + 0.04) };
      break;
    case 'THUMB_IP':
      p = { x: 0.04, y: wristY - d.handLen * 0.66, z: s * (armZ + 0.045) };
      break;
    case 'FINGER_MCP':
      p = { x: 0, y: wristY - d.handLen * 0.48, z: s * armZ };
      break;
    case 'FINGER_PIP':
      p = { x: 0, y: wristY - d.handLen * 0.74, z: s * armZ };
      break;
    case 'FINGER_DIP':
      p = { x: 0, y: wristY - d.handLen * 0.96, z: s * armZ };
      break;
    case 'HIP':
      p = { x: 0, y: d.hipY, z: s * d.hipHalf };
      break;
    case 'KNEE':
      p = { x: 0, y: d.kneeY, z: s * d.kneeZ };
      break;
    case 'PATELLOFEMORAL':
      p = { x: 0.045, y: d.kneeY, z: s * d.kneeZ };
      break;
    case 'PROXIMAL_TIBIOFIBULAR':
      p = { x: -0.02, y: d.kneeY - d.shank * 0.08, z: s * (d.kneeZ + 0.025) };
      break;
    case 'DISTAL_TIBIOFIBULAR':
      p = { x: -0.01, y: d.ankleY + d.shank * 0.12, z: s * (d.ankleZ + 0.02) };
      break;
    case 'ANKLE':
      p = { x: 0, y: d.ankleY, z: s * d.ankleZ };
      break;
    case 'SUBTALAR':
      p = { x: -0.01, y: d.ankleY - 0.012, z: s * d.ankleZ };
      break;
    case 'MIDTARSAL':
      p = { x: d.foot * 0.2, y: Math.max(0.012, d.ankleY * 0.55), z: s * d.ankleZ };
      break;
    case 'TARSOMETATARSAL':
      p = { x: d.foot * 0.42, y: Math.max(0.008, d.ankleY * 0.25), z: s * d.ankleZ };
      break;
    case 'MTP':
      p = { x: d.foot * 0.66, y: 0.008, z: s * d.ankleZ };
      break;
    case 'TOE_IP':
      p = { x: d.foot * 0.86, y: 0.008, z: s * d.ankleZ };
      break;
    default:
      p = { x: 0, y: d.hipY, z: s * d.hipHalf };
  }
  return finiteVec(p);
}

// ── Кинематическое дерево: объявленные кривые → вращения → позиции 35 суставов ──

interface EvaluatedCurve {
  spec: FullBodyJointCurve;
  joint: FullBodyJointDef;
  dofId: string;
  side?: 'LEFT' | 'RIGHT';
  plane: FullBodyDofDef['plane'];
  points: CurvePoint[];
  phasePct: number;
  angleDeg: number;
  neutralDeg: number;
  velocityDegPerSec: number;
  rangeDeg: number;
}

interface JointTransform {
  position: Vec3;
  rot: Mat3;
}

/** Осевые регионы: для них сагиттальное сгибание наклоняет верхнюю часть вперёд (знак оси). */
const COLUMN_REGIONS: ReadonlySet<FullBodyRegion> = new Set<FullBodyRegion>([
  'head_neck',
  'trunk',
  'pelvis',
  'shoulder_girdle',
]);

function dofAxis(plane: FullBodyDofDef['plane'], joint: FullBodyJointDef, side: FrameSide): Vec3 {
  const mirror = side === 'LEFT' ? 1 : side === 'RIGHT' ? -1 : 1;
  switch (plane) {
    case 'FRONTAL':
      return { x: mirror, y: 0, z: 0 };
    case 'TRANSVERSE':
      return { x: 0, y: joint.side === 'bilateral' ? mirror : 1, z: 0 };
    case 'MULTI':
      return { x: 0.6 * mirror, y: 0.5, z: 1 };
    case 'SAGITTAL':
    default:
      return { x: 0, y: 0, z: COLUMN_REGIONS.has(joint.region) ? -1 : 1 };
  }
}

function resolveCurveDofId(c: FullBodyJointCurve, joint: FullBodyJointDef): string {
  if (typeof c.dof === 'string' && c.dof.trim()) return c.dof.trim();
  if (joint.dof.length === 1) return joint.dof[0].id;
  return joint.engine.primaryDof ?? joint.dof[0]?.id ?? 'primary';
}

function prepareEvaluatedCurves(spec: FullBodyMotionSpec, phasePct: number, durationSec: number): EvaluatedCurve[] {
  const out: EvaluatedCurve[] = [];
  const list = Array.isArray(spec.joints) ? spec.joints : [];
  for (const c of list) {
    if (!c || typeof c !== 'object' || typeof c.joint !== 'string') continue;
    const meta = JOINT_BY_ID.get(c.joint);
    if (!meta) continue;
    const dofId = resolveCurveDofId(c, meta);
    const dofDef = meta.dof.find((d) => d.id === dofId);
    const points = curveKeyPoints(c.curve);
    const angleDeg = finiteNum(evaluateCurvePoints(points, phasePct), 0);
    const neutralDeg = curveNeutralDeg(points);
    const velocityDegPerSec = curveVelocityDegPerSec(points, phasePct, durationSec);
    let minDeg = Infinity;
    let maxDeg = -Infinity;
    for (const p of points) {
      if (p.deg < minDeg) minDeg = p.deg;
      if (p.deg > maxDeg) maxDeg = p.deg;
    }
    const rangeDeg = points.length ? Math.max(1, maxDeg - minDeg) : 1;
    out.push({
      spec: c,
      joint: meta,
      dofId,
      ...(c.side === 'LEFT' || c.side === 'RIGHT' ? { side: c.side } : {}),
      plane: dofDef?.plane ?? meta.dof[0]?.plane ?? 'SAGITTAL',
      points,
      phasePct,
      angleDeg,
      neutralDeg,
      velocityDegPerSec,
      rangeDeg,
    });
  }
  return out;
}

/**
 * Кривые сустава, применимые к стороне: general-кривые (без side) действуют на обе стороны,
 * side-кривые перекрывают general того же DOF только для своей стороны.
 */
function applicableCurves(evals: readonly EvaluatedCurve[] | undefined, side: FrameSide): EvaluatedCurve[] {
  if (!evals || !evals.length) return [];
  const specific = evals.filter((e) => e.side === side);
  if (!specific.length) return evals.filter((e) => !e.side);
  const overridden = new Set(specific.map((e) => e.dofId));
  return [...evals.filter((e) => !e.side && !overridden.has(e.dofId)), ...specific];
}

function jointOwnRotation(list: readonly EvaluatedCurve[], side: FrameSide): Mat3 {
  let rot = IDENTITY_MAT3;
  for (const ev of list) {
    const deltaDeg = clampNum(finiteNum(ev.angleDeg - ev.neutralDeg, 0), -180, 180);
    if (Math.abs(deltaDeg) < 1e-9) continue;
    rot = matMul(rot, rotAxisAngle(dofAxis(ev.plane, ev.joint, side), deltaDeg * DEG2RAD));
  }
  return rot;
}

/**
 * Прямая кинематика: каждой паре (сустав, сторона) — позиция и накопленный поворот.
 * Нейтральная поза = стойка из антропометрии; объявленные кривые задают отклонение от
 * стартового угла кривой (нейтраль движения) и вращают сустав вместе с поддеревом.
 */
function resolveAllTransforms(
  evalsByJoint: ReadonlyMap<string, readonly EvaluatedCurve[]>,
  dims: BodyFrameDims,
): Map<string, Partial<Record<FrameSide, JointTransform>>> {
  const cache = new Map<string, Partial<Record<FrameSide, JointTransform>>>();
  const visiting = new Set<string>();
  const restOf = (id: string, side: FrameSide): Vec3 => restPosition(id, side, dims);

  function resolve(jointId: string, side: FrameSide): JointTransform {
    const meta = JOINT_BY_ID.get(jointId);
    if (!meta) return { position: { x: 0, y: 0, z: 0 }, rot: IDENTITY_MAT3 };
    const effSide: FrameSide = meta.side === 'midline' ? 'MIDLINE' : side === 'MIDLINE' ? 'RIGHT' : side;
    const cached = cache.get(jointId)?.[effSide];
    if (cached) return cached;
    const own = jointOwnRotation(applicableCurves(evalsByJoint.get(jointId), effSide), effSide);
    const cycleKey = `${jointId}:${effSide}`;
    if (visiting.has(cycleKey)) return { position: restOf(jointId, effSide), rot: own };
    visiting.add(cycleKey);
    let result: JointTransform;
    const parentMeta = meta.parent ? JOINT_BY_ID.get(meta.parent) : undefined;
    if (parentMeta) {
      const parentSide: FrameSide = parentMeta.side === 'midline' ? 'MIDLINE' : effSide;
      const parent = resolve(parentMeta.id, parentSide);
      const local = subVec(restOf(jointId, effSide), restOf(parentMeta.id, parentSide));
      result = {
        position: finiteVec(addVec(parent.position, matVec(parent.rot, local))),
        rot: matMul(parent.rot, own),
      };
    } else {
      result = { position: restOf(jointId, effSide), rot: own };
    }
    visiting.delete(cycleKey);
    const slot = cache.get(jointId) ?? {};
    slot[effSide] = result;
    cache.set(jointId, slot);
    return result;
  }

  for (const meta of FULL_BODY_JOINTS) {
    if (meta.side === 'midline') resolve(meta.id, 'MIDLINE');
    else {
      resolve(meta.id, 'LEFT');
      resolve(meta.id, 'RIGHT');
    }
  }
  return cache;
}

// ── Мышечная оценка (только тяга, нормированная модельная оценка 0..1) ────────

/** Модельные нормировки для безразмерной оценки; не физиологические пороги. */
const REF_EXCURSION_DEG = 30;
const REF_ANGULAR_SPEED_DEG_PER_SEC = 120;
const ISO_VELOCITY_DEG_PER_SEC = 3;
const PCSA_REF_CM2 = 40;
const MOMENT_ARM_REF_CM = 5;

const ROLE_WEIGHT: Record<FullBodyMuscleSpec['role'], number> = {
  agonist: 1,
  synergist: 0.8,
  antagonist: 0.6,
  stabilizer: 0.5,
};

interface MuscleMetrics {
  activationNorm: number;
  tensionNorm: number;
  mode: MuscleMode;
}

export interface FullBodyOpenSimWeight {
  /** Безразмерный коэффициент силы пучка (0.78..1.00 из OpenSim PCSA/Fmax или 0.90 для NOT_FOUND). */
  weight: number;
  sourced: boolean;
  pcsaCm2: number | null;
  fmaxN: number | null;
  sourceRef: string | null;
}

/**
 * Весовой коэффициент OpenSim (Rajagopal 2016 / Holzbaur 2005 / Ward 2009 / Christophy 2012 /
 * Vasavada 1998) для proposed-пучка по верифицированному реестру `muscle-source-registry.ts`.
 * Детерминированно: при наличии PCSA_CM2 и/или FMAX_N возвращает нормированный коэффициент
 * [0.78..1.00], при NOT_FOUND — честный модельный fallback 0.90.
 */
export function getFullBodyOpenSimWeight(bundleId: string): FullBodyOpenSimWeight {
  const pcsaList = muscleSourceValues(bundleId, 'PCSA_CM2');
  const fmaxList = muscleSourceValues(bundleId, 'FMAX_N');
  const rec = muscleSourceForBundle(bundleId);
  const pcsa = pcsaList.length ? pcsaList.reduce((sum, item) => sum + item.value, 0) / pcsaList.length : null;
  const fmax = fmaxList.length ? fmaxList.reduce((sum, item) => sum + item.value, 0) / fmaxList.length : null;
  if (pcsa === null && fmax === null) {
    return { weight: 0.9, sourced: false, pcsaCm2: null, fmaxN: null, sourceRef: null };
  }
  const pcsaNorm = pcsa !== null ? clampNum(pcsa / PCSA_REF_CM2, 0.2, 1) : null;
  const fmaxNorm = fmax !== null ? clampNum(fmax / 1200, 0.2, 1) : null;
  const combined =
    pcsaNorm !== null && fmaxNorm !== null ? 0.5 * pcsaNorm + 0.5 * fmaxNorm : (pcsaNorm ?? fmaxNorm ?? 0.6);
  const weight = Math.round((0.78 + 0.22 * combined) * 1000) / 1000;
  const sourceRef = rec?.values?.[0]?.sourceId ?? null;
  return {
    weight,
    sourced: true,
    pcsaCm2: pcsa !== null ? Math.round(pcsa * 100) / 100 : null,
    fmaxN: fmax !== null ? Math.round(fmax * 10) / 10 : null,
    sourceRef,
  };
}

/**
 * Нормированная модельная оценка пучка на фазе:
 * - existing: MUSCLE_CATALOG (PCSA / моментное плечо / сила–длина) как модельные коэффициенты;
 * - proposed: оценка по амплитуде/угловой скорости/роли/покрытию суставов + OpenSim PCSA/Fmax
 *   вес из `muscle-source-registry.ts` (без абсолютных Ньютонов).
 * tensionNorm ≥ 0 всегда: мышца только тянет (PULL), никаких «толкающих» отрицательных сил.
 */
function evaluateMuscleMetrics(
  sm: FullBodyMuscleSpec,
  evalsByJoint: ReadonlyMap<string, readonly EvaluatedCurve[]>,
  jointAnglesDeg: Partial<Record<JointKey, number>>,
  durationSec: number,
): MuscleMetrics {
  const matched: EvaluatedCurve[] = [];
  for (const jointId of sm.joints) {
    const list = evalsByJoint.get(jointId);
    if (list) for (const ev of list) matched.push(ev);
  }
  if (!matched.length) return { activationNorm: 0, tensionNorm: 0, mode: 'ISOMETRIC' };

  let ampSum = 0;
  let velSum = 0;
  let dAmpSum = 0;
  for (const ev of matched) {
    const deltaNow = Math.abs(ev.angleDeg - ev.neutralDeg);
    const p0 = Math.max(0, ev.phasePct - 0.5);
    const p1 = Math.min(100, ev.phasePct + 0.5);
    let dAmp = 0;
    if (p1 - p0 > 1e-9) {
      const d0 = Math.abs(evaluateCurvePoints(ev.points, p0) - ev.neutralDeg);
      const d1 = Math.abs(evaluateCurvePoints(ev.points, p1) - ev.neutralDeg);
      dAmp = ((d1 - d0) / (p1 - p0)) * (100 / Math.max(0.05, durationSec));
    }
    const relDisp = clampNum(deltaNow / Math.max(1, ev.rangeDeg), 0, 1);
    const absDisp = clampNum(deltaNow / REF_EXCURSION_DEG, 0, 1);
    ampSum += 0.5 * relDisp + 0.5 * absDisp;
    velSum += clampNum(Math.abs(ev.velocityDegPerSec) / REF_ANGULAR_SPEED_DEG_PER_SEC, 0, 1);
    dAmpSum += finiteNum(dAmp, 0);
  }

  const n = matched.length;
  const ampNorm = ampSum / n;
  const velNorm = velSum / n;
  const dAmpAvg = dAmpSum / n;
  const roleWeight = ROLE_WEIGHT[sm.role] ?? 0.5;
  const coverage = clampNum(matched.length / Math.max(1, sm.joints.length), 0, 1);
  const roleBase = clampNum(0.65 * ampNorm + 0.35 * velNorm, 0, 1);
  const meta = MUSCLE_BY_ID.get(sm.bundleId);
  const source: FullBodyMuscleSource = meta?.engine ?? 'proposed';

  let activation: number;
  let tensionScale = 0.9;
  if (source === 'existing') {
    const def = getBundleDef(sm.bundleId);
    if (def) {
      const primaryJointId = matched[0].spec.joint;
      const angleForArm = evalsByJoint.get(primaryJointId)?.[0]?.angleDeg ?? 90;
      const maCm = momentArmAt(undefined, def, angleForArm);
      const normLength = normalizedFiberLength(def, jointAnglesDeg, primaryJointId as JointKey);
      const fl = forceLengthFactor(undefined, def, normLength);
      const pcsaNorm = clampNum(def.pcsaCm2 / PCSA_REF_CM2, 0.2, 1);
      const maNorm = clampNum(maCm / MOMENT_ARM_REF_CM, 0.25, 1);
      const flNorm = clampNum(fl, 0.3, 1);
      const strengthCoef = (0.4 + 0.6 * pcsaNorm) * (0.5 + 0.5 * maNorm) * flNorm;
      activation = clampNum(roleBase * roleWeight * coverage * strengthCoef, 0, 1);
      tensionScale = 0.75 + 0.25 * flNorm;
    } else {
      activation = clampNum(roleBase * roleWeight * coverage * 0.85, 0, 1);
    }
  } else {
    // proposed-пучок вне MUSCLE_CATALOG: нормированная модельная оценка с OpenSim PCSA/Fmax весом.
    const openSim = getFullBodyOpenSimWeight(sm.bundleId);
    activation = clampNum(roleBase * roleWeight * coverage * openSim.weight, 0, 1);
  }

  const tensionNorm = clampNum(activation * tensionScale, 0, 1);
  const meanAbsVel = velNorm * REF_ANGULAR_SPEED_DEG_PER_SEC;
  let mode: MuscleMode = 'ISOMETRIC';
  if (meanAbsVel >= ISO_VELOCITY_DEG_PER_SEC && Math.abs(dAmpAvg) >= ISO_VELOCITY_DEG_PER_SEC) {
    if (sm.role === 'stabilizer') {
      mode = 'ISOMETRIC';
    } else if (sm.role === 'antagonist') {
      mode = dAmpAvg > 0 ? 'ECCENTRIC' : 'CONCENTRIC';
    } else {
      mode = dAmpAvg > 0 ? 'CONCENTRIC' : 'ECCENTRIC';
    }
  }
  return { activationNorm: activation, tensionNorm, mode };
}

function muscleNoteFor(def: FullBodyMuscleDef, sm: FullBodyMuscleSpec): string | undefined {
  if (def.engine === 'proposed') {
    const base = 'нормированная модельная оценка (proposed-пучок вне MUSCLE_CATALOG; не физиологическая сила)';
    return typeof sm.note === 'string' && sm.note.trim() ? `${sm.note.trim()} · ${base}` : base;
  }
  return typeof sm.note === 'string' && sm.note.trim() ? sm.note : undefined;
}

function isDescendantOf(jointId: string, ancestorId: string): boolean {
  let cur = JOINT_BY_ID.get(jointId)?.parent ?? null;
  let guard = 0;
  while (cur && guard < 64) {
    if (cur === ancestorId) return true;
    cur = JOINT_BY_ID.get(cur)?.parent ?? null;
    guard += 1;
  }
  return false;
}

function pickChildJoint(primaryId: string, jointIds: readonly string[]): string | null {
  for (const id of jointIds) {
    if (id !== primaryId && JOINT_BY_ID.has(id) && isDescendantOf(id, primaryId)) return id;
  }
  return CHILDREN_BY_PARENT.get(primaryId)?.[0] ?? null;
}

/**
 * Линия тяги пучка: origin — около родительского сустава, insertion — около дочернего сегмента;
 * для парных суставов берётся правая сторона (модельно, UI может зеркалить).
 */
function resolvePullLine(
  sm: FullBodyMuscleSpec,
  transforms: ReadonlyMap<string, Partial<Record<FrameSide, JointTransform>>>,
  dims: BodyFrameDims,
): { origin: Vec3; insertion: Vec3 } | null {
  if (!Array.isArray(sm.joints)) return null;
  const ids = sm.joints.filter((id) => JOINT_BY_ID.has(id));
  if (!ids.length) return null;
  const primaryId = ids[0];
  const primaryMeta = JOINT_BY_ID.get(primaryId);
  if (!primaryMeta) return null;
  const pos = (id: string, side: FrameSide): Vec3 =>
    transforms.get(id)?.[side]?.position ?? restPosition(id, side, dims);
  const sideFor = (meta: FullBodyJointDef, base: FrameSide): FrameSide =>
    meta.side === 'midline' ? 'MIDLINE' : base === 'MIDLINE' ? 'RIGHT' : base;

  const sideKey: FrameSide = primaryMeta.side === 'midline' ? 'MIDLINE' : 'RIGHT';
  const primaryPos = pos(primaryId, sideKey);
  const parentMeta = primaryMeta.parent ? JOINT_BY_ID.get(primaryMeta.parent) : undefined;
  const childId = pickChildJoint(primaryId, ids);
  const childMeta = childId ? JOINT_BY_ID.get(childId) : undefined;
  const childPos = childMeta ? pos(childMeta.id, sideFor(childMeta, sideKey)) : null;

  let origin: Vec3;
  if (parentMeta) {
    origin = pos(parentMeta.id, sideFor(parentMeta, sideKey));
  } else if (childPos) {
    const dir = normVec(subVec(childPos, primaryPos));
    origin = addVec(primaryPos, scaleVec(dir, -0.06));
  } else {
    origin = { x: primaryPos.x, y: primaryPos.y + 0.05, z: primaryPos.z };
  }

  let insertion: Vec3;
  if (childPos) {
    insertion = childPos;
  } else {
    const awayFromOrigin = normVec(subVec(primaryPos, origin));
    insertion = addVec(primaryPos, scaleVec(awayFromOrigin, 0.06));
  }
  return { origin: finiteVec(origin), insertion: finiteVec(insertion) };
}

// ── Центр масс и контакты ────────────────────────────────────────────────────

function computeBodyCenterOfMass(posOf: (id: string, side: FrameSide) => Vec3, a: Anthropometry): Vec3 {
  const fractions = normalizedBodyFractions(a.sex);
  let totalMass = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  const add = (
    segment: 'head' | 'trunk' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shank' | 'foot',
    proxId: string,
    distId: string,
    side: FrameSide,
  ): void => {
    const mass = segmentMassKg(a, segment);
    if (!(mass > 0)) return;
    const p = posOf(proxId, side);
    const d = posOf(distId, side);
    const ratio = fractions[segment]?.comRatio ?? 0.5;
    const x = p.x + (d.x - p.x) * ratio;
    const y = p.y + (d.y - p.y) * ratio;
    const z = p.z + (d.z - p.z) * ratio;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    totalMass += mass;
    sx += mass * x;
    sy += mass * y;
    sz += mass * z;
  };
  add('head', 'CRANIO_CERVICAL', 'ATLANTO_AXIAL', 'MIDLINE');
  add('trunk', 'SACROILIAC', 'CERVICAL_SPINE', 'MIDLINE');
  for (const side of ['LEFT', 'RIGHT'] as const) {
    add('upperArm', 'SHOULDER', 'ELBOW', side);
    add('forearm', 'ELBOW', 'WRIST', side);
    add('hand', 'WRIST', 'FINGER_DIP', side);
    add('thigh', 'HIP', 'KNEE', side);
    add('shank', 'KNEE', 'ANKLE', side);
    add('foot', 'ANKLE', 'MTP', side);
  }
  if (!(totalMass > 0)) return { x: 0, y: 0, z: 0 };
  return { x: sx / totalMass, y: sy / totalMass, z: sz / totalMass };
}

const CONTACT_HINTS: ReadonlyArray<{ re: RegExp; joint: string }> = [
  { re: /toe/, joint: 'TOE_IP' },
  { re: /foot|heel|ankle/, joint: 'ANKLE' },
  { re: /fist|knuckle|hand/, joint: 'FINGER_MCP' },
  { re: /wrist/, joint: 'WRIST' },
  { re: /forearm/, joint: 'DISTAL_RADIOULNAR' },
  { re: /elbow/, joint: 'ELBOW' },
  { re: /shoulder/, joint: 'SHOULDER' },
  { re: /scapula/, joint: 'SCAPULOTHORACIC' },
  { re: /chest|thorax|trunk|spine/, joint: 'THORACIC_SPINE' },
  { re: /knee/, joint: 'KNEE' },
  { re: /hip/, joint: 'HIP' },
  { re: /pelvis|sacrum/, joint: 'SACROILIAC' },
  { re: /head/, joint: 'ATLANTO_AXIAL' },
  { re: /neck/, joint: 'CERVICAL_SPINE' },
];

function resolveContacts(
  contacts: readonly FullBodyContact[] | undefined,
  posOf: (id: string, side: FrameSide) => Vec3,
  centerOfMass: Vec3,
): FullBodyContact[] {
  if (!Array.isArray(contacts)) return [];
  const out: FullBodyContact[] = [];
  for (const c of contacts) {
    if (!c || typeof c !== 'object') continue;
    const segment = typeof c.segment === 'string' ? c.segment : '';
    const type = typeof c.type === 'string' ? c.type : '';
    const lower = segment.toLowerCase();
    const hint = CONTACT_HINTS.find((h) => h.re.test(lower));
    const meta = hint ? JOINT_BY_ID.get(hint.joint) : undefined;
    let point: Vec3;
    if (!meta) {
      point = centerOfMass;
    } else if (meta.side === 'midline') {
      point = posOf(meta.id, 'MIDLINE');
    } else if (c.side === 'LEFT') {
      point = posOf(meta.id, 'LEFT');
    } else if (c.side === 'BILATERAL') {
      const l = posOf(meta.id, 'LEFT');
      const r = posOf(meta.id, 'RIGHT');
      point = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, z: (l.z + r.z) / 2 };
    } else {
      point = posOf(meta.id, 'RIGHT');
    }
    const finalPoint = type === 'ground' ? { x: point.x, y: 0, z: point.z } : point;
    out.push({
      segment,
      type,
      ...(typeof c.side === 'string' ? { side: c.side } : {}),
      position: finiteVec(finalPoint),
    });
  }
  return out;
}

// ── Сборка кадра ─────────────────────────────────────────────────────────────

function resolvePhaseLabel(phases: readonly { labelRu: string; phasePct: number }[], phasePct: number): string {
  if (!phases.length) return '';
  let label = phases[0].labelRu;
  for (const p of phases) {
    if (phasePct + 1e-9 >= p.phasePct) label = p.labelRu;
    else break;
  }
  return label;
}

/** EN-подпись фазы: `labelEn`, при отсутствии — честный RU-fallback `labelRu`. */
function resolvePhaseLabelEn(
  phases: readonly { labelRu: string; labelEn?: string; phasePct: number }[],
  phasePct: number,
): string {
  if (!phases.length) return '';
  const pick = (p: { labelRu: string; labelEn?: string }): string =>
    typeof p.labelEn === 'string' && p.labelEn.trim() ? p.labelEn : p.labelRu;
  let label = pick(phases[0]);
  for (const p of phases) {
    if (phasePct + 1e-9 >= p.phasePct) label = pick(p);
    else break;
  }
  return label;
}

function sidesOf(meta: FullBodyJointDef): FullBodyJointSide[] {
  return meta.side === 'midline' ? ['MIDLINE'] : ['LEFT', 'RIGHT'];
}

export type FullBodyJointSide = 'LEFT' | 'RIGHT' | 'MIDLINE';

function buildFullBodyFrame(
  spec: FullBodyMotionSpec,
  rawPhasePct: number,
  options: { durationSec?: number; anthropometry?: Anthropometry } = {},
): FullBodyFrame {
  const phasePct = clampNum(finiteNum(rawPhasePct, 0), 0, 100);
  const anthropometry = normalizeAnthropometry(options.anthropometry);
  const dims = bodyDims(anthropometry);
  const durationSec =
    typeof options.durationSec === 'number' && Number.isFinite(options.durationSec) && options.durationSec > 0
      ? options.durationSec
      : finiteNum(spec.durationSec, 1);

  const evals = prepareEvaluatedCurves(spec, phasePct, durationSec);
  const evalsByJoint = new Map<string, EvaluatedCurve[]>();
  for (const ev of evals) {
    const list = evalsByJoint.get(ev.joint.id);
    if (list) list.push(ev);
    else evalsByJoint.set(ev.joint.id, [ev]);
  }

  const transforms = resolveAllTransforms(evalsByJoint, dims);
  const posOf = (id: string, side: FrameSide): Vec3 =>
    transforms.get(id)?.[side]?.position ?? restPosition(id, side, dims);

  // 1. Суставы: по записи на каждую объявленную кривую (LEFT/RIGHT для парных, MIDLINE для срединных)
  //    + нулевые записи (specified:false) для всех остальных суставов/сторон каталога → 35 уникальных ID.
  //    Side-кривые (`side: LEFT|RIGHT`) дают паре разные углы; general-кривая — обеим сторонам.
  const frameJoints: FullBodyJointFrame[] = [];
  const declaredJointIds = new Set<string>();
  const declaredPairs = new Map<string, { joint: FullBodyJointDef; dofId: string; list: EvaluatedCurve[] }>();
  for (const ev of evals) {
    const pairKey = `${ev.joint.id}\u0000${ev.dofId}`;
    const pair = declaredPairs.get(pairKey);
    if (pair) pair.list.push(ev);
    else declaredPairs.set(pairKey, { joint: ev.joint, dofId: ev.dofId, list: [ev] });
  }
  for (const pair of declaredPairs.values()) {
    declaredJointIds.add(pair.joint.id);
    for (const side of sidesOf(pair.joint)) {
      const applicable = applicableCurves(pair.list, side);
      const primary = applicable[0];
      // Сторона без применимой кривой остаётся в кадре с specified:false и DOF объявленной пары.
      frameJoints.push({
        joint: pair.joint.id,
        dof: pair.dofId,
        side,
        region: pair.joint.region,
        angleDeg: primary ? primary.angleDeg : 0,
        position: finiteVec(posOf(pair.joint.id, side)),
        extension: primary ? primary.spec.requiresEngineExtension === true : false,
        specified: Boolean(primary),
      });
    }
  }
  for (const meta of FULL_BODY_JOINTS) {
    if (declaredJointIds.has(meta.id)) continue;
    const dofId = meta.engine.primaryDof ?? meta.dof[0]?.id ?? 'primary';
    for (const side of sidesOf(meta)) {
      frameJoints.push({
        joint: meta.id,
        dof: dofId,
        side,
        region: meta.region,
        angleDeg: 0,
        position: finiteVec(posOf(meta.id, side)),
        extension: false,
        specified: false,
      });
    }
  }

  // 2. Углы по суставам для мышечных коэффициентов (первая объявленная кривая сустава).
  const jointAnglesDeg: Partial<Record<JointKey, number>> = {};
  const seenAngleJoint = new Set<string>();
  for (const ev of evals) {
    if (seenAngleJoint.has(ev.joint.id)) continue;
    seenAngleJoint.add(ev.joint.id);
    jointAnglesDeg[ev.joint.id as JointKey] = ev.angleDeg;
  }

  // 3. Мышцы: все 107 пучков каталога; незаявленные — idle с нулевой тягой.
  const specMuscleById = new Map<string, FullBodyMuscleSpec>();
  if (Array.isArray(spec.muscles)) {
    for (const m of spec.muscles) {
      if (m && typeof m === 'object' && typeof m.bundleId === 'string') specMuscleById.set(m.bundleId, m);
    }
  }
  const frameMuscles: FullBodyMuscleFrame[] = [];
  for (const def of FULL_BODY_MUSCLES) {
    const sm = specMuscleById.get(def.bundleId);
    if (!sm || !Array.isArray(sm.joints) || sm.joints.length === 0) {
      frameMuscles.push({
        bundleId: def.bundleId,
        groupId: def.groupId,
        bodyRegion: def.bodyRegion,
        role: 'idle',
        source: def.engine,
        joints: [...def.joints],
        tensionNorm: 0,
        activationNorm: 0,
        mode: 'ISOMETRIC',
        pullLine: null,
      });
      continue;
    }
    const metrics = evaluateMuscleMetrics(sm, evalsByJoint, jointAnglesDeg, durationSec);
    const pullLine = resolvePullLine(sm, transforms, dims);
    const note = muscleNoteFor(def, sm);
    frameMuscles.push({
      bundleId: def.bundleId,
      groupId: def.groupId,
      bodyRegion: def.bodyRegion,
      role: sm.role,
      source: def.engine,
      joints: [...sm.joints],
      tensionNorm: metrics.tensionNorm,
      activationNorm: metrics.activationNorm,
      mode: metrics.mode,
      pullLine,
      ...(note !== undefined ? { note } : {}),
    });
  }

  // 4. ЦМ, контакты, покрытие тела, метаданные движка.
  const centerOfMass = finiteVec(computeBodyCenterOfMass(posOf, anthropometry));
  const rawContacts = Array.isArray(spec.contacts) ? spec.contacts : [];
  const contacts = resolveContacts(rawContacts, posOf, centerOfMass);
  const declaredRegions = new Set<FullBodyRegion>();
  for (const ev of evals) declaredRegions.add(ev.joint.region);
  const bodyCoverage =
    Array.isArray(spec.bodyCoverage) && spec.bodyCoverage.length > 0
      ? spec.bodyCoverage.filter((r): r is string => typeof r === 'string')
      : FULL_BODY_REGIONS.filter((r) => declaredRegions.has(r));

  let supportedJoints = 0;
  let extensionJoints = 0;
  for (const ev of evals) {
    if (ev.spec.requiresEngineExtension === true) extensionJoints += 1;
    else supportedJoints += 1;
  }

  const stats = getFullBodyCatalogStats();
  const modelNote =
    `Детерминированная 3D-модель полного тела: ${stats.joints} суставов, ${stats.muscles} пучков ` +
    `(${stats.existing} existing + ${stats.proposed} proposed), регионов ${stats.regions}. ` +
    `Углы — из кривых спецификации (фаза ${Math.round(phasePct)}%), позиции — из антропометрии (модельная стойка). ` +
    `tensionNorm/activationNorm — нормированная модельная оценка 0..1 (не Ньютоны и не медицинский факт); ` +
    `мышцы только тянут (PULL). Кривых объявлено: ${evals.length} (поддержано движком ${supportedJoints}, расширение ${extensionJoints}).`;
  const modelNoteEn =
    `Deterministic 3D full-body model: ${stats.joints} joints, ${stats.muscles} bundles ` +
    `(${stats.existing} existing + ${stats.proposed} proposed), ${stats.regions} regions. ` +
    `Angles come from the specification curves (phase ${Math.round(phasePct)}%), positions from anthropometry (model stance). ` +
    `tensionNorm/activationNorm are a normalized model estimate 0..1 (not Newtons and not a medical fact); ` +
    `muscles only pull (PULL). Declared curves: ${evals.length} (engine-supported ${supportedJoints}, extension ${extensionJoints}).`;

  return {
    phasePct,
    tSec: finiteNum((phasePct / 100) * durationSec, 0),
    durationSec,
    phaseLabel: resolvePhaseLabel(Array.isArray(spec.phases) ? spec.phases : [], phasePct),
    phaseLabelEn: resolvePhaseLabelEn(Array.isArray(spec.phases) ? spec.phases : [], phasePct),
    modelScope: typeof spec.modelScope === 'string' && spec.modelScope ? spec.modelScope : 'REGIONAL',
    bodyCoverage,
    joints: frameJoints,
    muscles: frameMuscles,
    centerOfMass,
    contacts,
    catalog: { joints: stats.joints, muscles: stats.muscles, regions: stats.regions },
    engineSupport: { supportedJoints, extensionJoints },
    modelNote,
    modelNoteEn,
  };
}

// ── Валидатор FullBodyMotionSpec ─────────────────────────────────────────────

const VALID_DISCIPLINES: ReadonlySet<string> = new Set(['GENERAL', 'BODYBUILDING', 'POWERLIFTING', 'WEIGHTLIFTING']);
const VALID_PLANES: ReadonlySet<string> = new Set([
  'SAGITTAL',
  'FRONTAL',
  'DIAGONAL',
  'TRANSVERSE',
  '3D_APPROX',
  'MULTI',
]);
const VALID_MODEL_SCOPES: ReadonlySet<string> = new Set(['FULL_BODY', 'REGIONAL', 'JOINT']);
const VALID_ROLES: ReadonlySet<string> = new Set(['agonist', 'antagonist', 'synergist', 'stabilizer']);
const VALID_CONTACT_SIDES: ReadonlySet<string> = new Set(['LEFT', 'RIGHT', 'BILATERAL', 'MIDLINE']);
const REGION_SET: ReadonlySet<string> = new Set(FULL_BODY_REGIONS);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateInto(spec: unknown, fail: (msg: string) => void): void {
  if (!isPlainObject(spec)) {
    fail('корень спецификации должен быть объектом');
    return;
  }
  const s = spec;

  if (s.schemaVersion !== 1) fail('schemaVersion должен быть 1');
  for (const key of ['id', 'slug', 'titleRu', 'sourceText', 'discipline', 'plane']) {
    if (!isNonEmptyString(s[key])) fail(`${key}: обязательная непустая строка`);
  }
  if (s.titleEn !== undefined && !isNonEmptyString(s.titleEn)) fail('titleEn: непустая строка, если указано');
  // EN-переводы (итерация 17): проверяем типы (пустая строка допустима — UI делает честный RU-fallback).
  if (s.sourceTextEn !== undefined && typeof s.sourceTextEn !== 'string') {
    fail('sourceTextEn: строка, если указано');
  }
  if (isNonEmptyString(s.slug) && !/^[a-z0-9][a-z0-9_-]*$/i.test(s.slug)) fail('slug: только [a-zA-Z0-9_-]');
  if (isNonEmptyString(s.discipline) && !VALID_DISCIPLINES.has(s.discipline)) {
    fail(`discipline: допустимо ${[...VALID_DISCIPLINES].join(' | ')}`);
  }
  if (isNonEmptyString(s.plane) && !VALID_PLANES.has(s.plane)) {
    fail(`plane: допустимо ${[...VALID_PLANES].join(' | ')}`);
  }
  if (s.primaryPlane !== undefined && (!isNonEmptyString(s.primaryPlane) || !VALID_PLANES.has(s.primaryPlane))) {
    fail(`primaryPlane: допустимо ${[...VALID_PLANES].join(' | ')}`);
  }
  if (!isFiniteNumber(s.durationSec) || s.durationSec <= 0 || s.durationSec > 20) {
    fail('durationSec: число (0, 20] c');
  }
  if (s.pullOnly !== true) fail('pullOnly должен быть true (мышцы только тянут)');
  if (s.modelScope !== undefined && (!isNonEmptyString(s.modelScope) || !VALID_MODEL_SCOPES.has(s.modelScope))) {
    fail('modelScope: FULL_BODY | REGIONAL | JOINT');
  }

  // bodyCoverage / полнота тела
  if (s.bodyCoverage !== undefined) {
    if (!Array.isArray(s.bodyCoverage) || s.bodyCoverage.length === 0) {
      fail('bodyCoverage: непустой массив регионов тела');
    } else {
      const seen = new Set<string>();
      for (const r of s.bodyCoverage) {
        if (!isNonEmptyString(r) || !REGION_SET.has(r)) {
          fail(`bodyCoverage: неизвестный регион ${String(r)} (допустимо: ${FULL_BODY_REGIONS.join(', ')})`);
          continue;
        }
        if (seen.has(r)) fail(`bodyCoverage: дубликат региона ${r}`);
        seen.add(r);
      }
    }
  }
  if (s.modelScope === 'FULL_BODY') {
    if (!Array.isArray(s.bodyCoverage)) {
      fail('modelScope=FULL_BODY требует bodyCoverage со всеми 8 регионами');
    } else {
      const missing = FULL_BODY_REGIONS.filter((r) => !(s.bodyCoverage as unknown[]).includes(r));
      if (missing.length) fail(`modelScope=FULL_BODY: в bodyCoverage не хватает регионов: ${missing.join(', ')}`);
    }
  }

  // phases
  if (!Array.isArray(s.phases) || s.phases.length < 2) {
    fail('phases: нужно минимум 2 фазы');
  } else {
    let prev = -Infinity;
    s.phases.forEach((p, i) => {
      if (!isPlainObject(p)) {
        fail(`phases[${i}]: объект`);
        return;
      }
      if (!isNonEmptyString(p.labelRu)) fail(`phases[${i}].labelRu: непустая строка`);
      if (p.labelEn !== undefined && typeof p.labelEn !== 'string') {
        fail(`phases[${i}].labelEn: строка, если указано`);
      }
      if (p.id !== undefined && typeof p.id !== 'string') fail(`phases[${i}].id: строка`);
      if (!isFiniteNumber(p.phasePct) || p.phasePct < 0 || p.phasePct > 100) {
        fail(`phases[${i}].phasePct: число 0..100`);
        return;
      }
      if (p.phasePct <= prev) fail(`phases[${i}].phasePct: должен строго возрастать`);
      prev = p.phasePct;
    });
    const first = s.phases[0];
    const last = s.phases[s.phases.length - 1];
    if (isPlainObject(first) && isFiniteNumber(first.phasePct) && first.phasePct !== 0) {
      fail('phases: первая фаза должна быть 0%');
    }
    if (isPlainObject(last) && isFiniteNumber(last.phasePct) && last.phasePct !== 100) {
      fail('phases: последняя фаза должна быть 100%');
    }
  }

  // timeline (обязателен — паритет с scripts/validate-motion-spec.mjs)
  if (!isPlainObject(s.timeline)) {
    fail('timeline: обязательный объект');
  } else {
    if (isFiniteNumber(s.durationSec) && s.timeline.durationSec !== s.durationSec) {
      fail('timeline.durationSec должен совпадать с durationSec');
    }
    for (const flag of ['playPause', 'scrub', 'jointAngleHud', 'phaseLabels']) {
      if (s.timeline[flag] !== true) fail(`timeline.${flag} должен быть true`);
    }
  }

  // kineticChain / contacts
  if (s.kineticChain !== undefined) {
    if (!Array.isArray(s.kineticChain) || s.kineticChain.some((x) => !isNonEmptyString(x))) {
      fail('kineticChain: массив непустых строк');
    }
  }
  if (s.contacts !== undefined) {
    if (!Array.isArray(s.contacts)) {
      fail('contacts: массив');
    } else {
      s.contacts.forEach((c, i) => {
        if (!isPlainObject(c)) {
          fail(`contacts[${i}]: объект`);
          return;
        }
        if (!isNonEmptyString(c.segment)) fail(`contacts[${i}].segment: непустая строка`);
        if (!isNonEmptyString(c.type)) fail(`contacts[${i}].type: непустая строка`);
        if (c.side !== undefined && (!isNonEmptyString(c.side) || !VALID_CONTACT_SIDES.has(c.side))) {
          fail(`contacts[${i}].side: LEFT|RIGHT|BILATERAL|MIDLINE`);
        }
      });
    }
  }

  // assumptions / limitations / viewer
  if (
    !Array.isArray(s.assumptions) ||
    s.assumptions.filter((x) => typeof x === 'string' && x.trim().length > 0).length < 1
  ) {
    fail('assumptions: минимум одно текстовое допущение');
  }
  if (
    s.limitations !== undefined &&
    (!Array.isArray(s.limitations) || s.limitations.some((x) => typeof x !== 'string'))
  ) {
    fail('limitations: массив строк');
  }
  // EN-переводы списков (итерация 17): массив строк + паритет длины с RU-полями (пустой элемент — RU-fallback).
  if (s.assumptionsEn !== undefined) {
    if (!Array.isArray(s.assumptionsEn) || s.assumptionsEn.some((x) => typeof x !== 'string')) {
      fail('assumptionsEn: массив строк, если указано');
    } else if (Array.isArray(s.assumptions) && s.assumptionsEn.length !== s.assumptions.length) {
      fail('assumptionsEn: длина должна совпадать с assumptions');
    }
  }
  if (s.limitationsEn !== undefined) {
    if (!Array.isArray(s.limitationsEn) || s.limitationsEn.some((x) => typeof x !== 'string')) {
      fail('limitationsEn: массив строк, если указано');
    } else if (Array.isArray(s.limitations) && s.limitationsEn.length !== s.limitations.length) {
      fail('limitationsEn: длина должна совпадать с limitations');
    }
  }
  if (s.viewer !== undefined && !isPlainObject(s.viewer)) fail('viewer: объект');

  // engineExtensions
  if (s.engineExtensions !== undefined && !isPlainObject(s.engineExtensions)) {
    fail('engineExtensions: объект');
  }
  const ext = isPlainObject(s.engineExtensions) ? s.engineExtensions : {};
  const extJointSet = new Set<string>();
  const extDofSet = new Set<string>();
  const extMuscleSet = new Set<string>();
  const extFields: ReadonlyArray<readonly [string, Set<string>]> = [
    ['joints', extJointSet],
    ['dofs', extDofSet],
    ['muscleBundles', extMuscleSet],
  ];
  for (const [field, set] of extFields) {
    const arr = ext[field];
    if (arr === undefined) continue;
    if (!Array.isArray(arr)) {
      fail(`engineExtensions.${field}: массив строк`);
      continue;
    }
    for (const x of arr) {
      if (!isNonEmptyString(x)) {
        fail(`engineExtensions.${field}: только непустые строки`);
        continue;
      }
      if (set.has(x)) fail(`engineExtensions.${field}: дубликат ${x}`);
      set.add(x);
    }
  }
  if (ext.notes !== undefined && typeof ext.notes !== 'string') fail('engineExtensions.notes: строка');

  // joints[]
  const declaredJoints = new Set<string>();
  const declaredKeys = new Set<string>();
  const coveredRegions = new Set<FullBodyRegion>();
  if (!Array.isArray(s.joints) || s.joints.length < 1) {
    fail('joints: нужен хотя бы один сустав');
  } else {
    s.joints.forEach((raw, i) => {
      if (!isPlainObject(raw)) {
        fail(`joints[${i}]: объект`);
        return;
      }
      if (!isNonEmptyString(raw.joint)) {
        fail(`joints[${i}].joint: непустая строка`);
        return;
      }
      const name = raw.joint;
      const meta = JOINT_BY_ID.get(name);
      if (!meta) {
        fail(`joints[${i}] ${name}: неизвестный сустав (нет в каталоге 35)`);
        return;
      }
      declaredJoints.add(name);
      coveredRegions.add(meta.region);

      let dofId = '';
      if (raw.dof !== undefined) {
        if (!isNonEmptyString(raw.dof)) fail(`joints[${i}] ${name}.dof: непустая строка`);
        else dofId = raw.dof;
      } else if (meta.dof.length === 1) {
        dofId = meta.dof[0].id;
      } else if (meta.engine.supported && meta.engine.primaryDof) {
        dofId = meta.engine.primaryDof;
      } else {
        fail(`joints[${i}] ${name}: укажи dof (варианты: ${meta.dof.map((d) => d.id).join(', ')})`);
      }
      const dofMeta = dofId ? meta.dof.find((d) => d.id === dofId) : undefined;
      if (dofId && !dofMeta) {
        fail(`joints[${i}] ${name}.dof=${dofId}: нет в каталоге (${meta.dof.map((d) => d.id).join(', ')})`);
        return;
      }
      let curveSide: 'LEFT' | 'RIGHT' | undefined;
      if (raw.side !== undefined) {
        if (raw.side !== 'LEFT' && raw.side !== 'RIGHT') {
          fail(`joints[${i}] ${name}.side: допустимо LEFT | RIGHT`);
        } else if (meta.side !== 'bilateral') {
          fail(`joints[${i}] ${name}.side: только для парных (bilateral) суставов`);
        } else {
          curveSide = raw.side;
        }
      }
      const key = `${name}.${dofId}${curveSide ? `.${curveSide}` : ''}`;
      if (declaredKeys.has(key)) fail(`joints: дубликат ${key}`);
      declaredKeys.add(key);

      if (raw.requiresEngineExtension !== undefined && typeof raw.requiresEngineExtension !== 'boolean') {
        fail(`joints[${i}] ${name}.requiresEngineExtension: boolean`);
      }
      const enginePrimary = meta.engine.supported === true && meta.engine.primaryDof === dofId;
      if (enginePrimary && raw.requiresEngineExtension === true) {
        fail(`joints[${i}] ${key}: основной поддерживаемый DOF — requiresEngineExtension должен быть false`);
      }
      if (!enginePrimary) {
        if (raw.requiresEngineExtension !== true) fail(`joints[${i}] ${key}: требует requiresEngineExtension: true`);
        if (meta.engine.supported === true) {
          // engineExtensions.dofs адресует DOF без стороны: `JOINT.dof`.
          if (!extDofSet.has(`${name}.${dofId}`))
            fail(`joints[${i}] ${key}: не-основной DOF не объявлен в engineExtensions.dofs`);
        } else if (!extJointSet.has(name)) {
          fail(`joints[${i}] ${key}: сустав не поддержан движком и не объявлен в engineExtensions.joints`);
        }
      }

      let minDeg: number | undefined;
      let maxDeg: number | undefined;
      if (raw.minDeg !== undefined) {
        if (!isFiniteNumber(raw.minDeg)) fail(`joints[${i}].minDeg: число`);
        else minDeg = raw.minDeg;
      }
      if (raw.maxDeg !== undefined) {
        if (!isFiniteNumber(raw.maxDeg)) fail(`joints[${i}].maxDeg: число`);
        else maxDeg = raw.maxDeg;
      }
      if (minDeg !== undefined && maxDeg !== undefined && !(minDeg < maxDeg)) {
        fail(`joints[${i}] ${name}: minDeg должен быть < maxDeg`);
      }
      const checkDeg = (label: string, deg: unknown): void => {
        if (!isFiniteNumber(deg)) {
          fail(`joints[${i}] ${name}.${label}: конечное число`);
          return;
        }
        if (Math.abs(deg) > 360) fail(`joints[${i}] ${name}.${label}: |deg| > 360`);
        if (minDeg !== undefined && deg < minDeg - 1e-6) {
          fail(`joints[${i}] ${name}.${label}=${deg} ниже minDeg=${minDeg}`);
        }
        if (maxDeg !== undefined && deg > maxDeg + 1e-6) {
          fail(`joints[${i}] ${name}.${label}=${deg} выше maxDeg=${maxDeg}`);
        }
      };

      if (!isPlainObject(raw.curve)) {
        fail(`joints[${i}] ${name}: нет curve`);
        return;
      }
      const curve = raw.curve;
      if (curve.keys !== undefined) {
        if (!Array.isArray(curve.keys) || curve.keys.length < 2) {
          fail(`joints[${i}] ${name}: curve.keys — массив минимум из 2 точек`);
        } else {
          let prevP = -Infinity;
          curve.keys.forEach((k, ki) => {
            if (!isPlainObject(k)) {
              fail(`joints[${i}].curve.keys[${ki}]: объект`);
              return;
            }
            if (!isFiniteNumber(k.phasePct) || k.phasePct < 0 || k.phasePct > 100) {
              fail(`joints[${i}].curve.keys[${ki}].phasePct: 0..100`);
            } else if (k.phasePct <= prevP) {
              fail(`joints[${i}].curve.keys: phasePct должен возрастать`);
            } else {
              prevP = k.phasePct;
            }
            checkDeg(`curve.keys[${ki}].deg`, k.deg);
          });
        }
      } else {
        checkDeg('curve.startDeg', curve.startDeg);
        checkDeg('curve.bottomDeg', curve.bottomDeg);
        checkDeg('curve.endDeg', curve.endDeg);
      }
    });
  }

  // FULL_BODY: все регионы из bodyCoverage должны иметь хотя бы один объявленный сустав (паритет с CLI-валидатором).
  if (s.modelScope === 'FULL_BODY' && Array.isArray(s.bodyCoverage)) {
    const missingByJoints: string[] = [];
    for (const r of s.bodyCoverage) {
      if (typeof r === 'string' && REGION_SET.has(r) && !coveredRegions.has(r as FullBodyRegion)) {
        missingByJoints.push(r);
      }
    }
    if (missingByJoints.length) {
      fail(`modelScope=FULL_BODY: не покрыты суставами регионы из bodyCoverage: ${missingByJoints.join(', ')}`);
    }
  }

  // muscles[]
  if (!Array.isArray(s.muscles) || s.muscles.length < 1) {
    fail('muscles: нужна хотя бы одна мышца');
  } else {
    s.muscles.forEach((raw, i) => {
      if (!isPlainObject(raw)) {
        fail(`muscles[${i}]: объект`);
        return;
      }
      if (!isNonEmptyString(raw.bundleId)) {
        fail(`muscles[${i}].bundleId: непустая строка`);
        return;
      }
      const id = raw.bundleId;
      const meta = MUSCLE_BY_ID.get(id);
      if (!meta) fail(`muscles[${i}] ${id}: нет в каталоге 107 пучков`);
      if (!isNonEmptyString(raw.role) || !VALID_ROLES.has(raw.role)) {
        fail(`muscles[${i}] ${id}: role должен быть agonist|antagonist|synergist|stabilizer`);
      }
      if (!Array.isArray(raw.joints) || raw.joints.length < 1) {
        fail(`muscles[${i}] ${id}: joints — непустой массив`);
      } else {
        const seenJ = new Set<string>();
        for (const j of raw.joints) {
          if (!isNonEmptyString(j)) {
            fail(`muscles[${i}] ${id}: joints — строки`);
            continue;
          }
          if (seenJ.has(j)) fail(`muscles[${i}] ${id}: дубликат сустава ${j}`);
          seenJ.add(j);
          if (!declaredJoints.has(j)) fail(`muscles[${i}] ${id}: сустав ${j} не объявлен в joints`);
        }
      }
      if (raw.lineOfAction !== 'PULL') fail(`muscles[${i}] ${id}: lineOfAction должен быть PULL`);
      if (raw.tensionSign !== 'NONNEGATIVE') fail(`muscles[${i}] ${id}: tensionSign должен быть NONNEGATIVE`);
      if (raw.requiresEngineExtension !== undefined && typeof raw.requiresEngineExtension !== 'boolean') {
        fail(`muscles[${i}] ${id}.requiresEngineExtension: boolean`);
      }
      if (meta?.engine === 'proposed') {
        if (raw.requiresEngineExtension !== true) {
          fail(`muscles[${i}] ${id}: proposed-пучок требует requiresEngineExtension: true`);
        }
        if (!extMuscleSet.has(id)) {
          fail(`muscles[${i}] ${id}: proposed-пучок не объявлен в engineExtensions.muscleBundles`);
        }
      }
      const activationVal = raw.expectedActivation;
      if (activationVal !== undefined && (!isFiniteNumber(activationVal) || activationVal < 0 || activationVal > 1)) {
        fail(`muscles[${i}] ${id}.expectedActivation: 0..1`);
      }
      for (const k of ['forceN', 'tensionN'] as const) {
        const forceVal = raw[k];
        if (forceVal !== undefined && (!isFiniteNumber(forceVal) || forceVal < 0)) {
          fail(`muscles[${i}] ${id}.${k}: неотрицательное конечное число`);
        }
      }
      if (raw.note !== undefined && typeof raw.note !== 'string') {
        fail(`muscles[${i}] ${id}.note: строка`);
      }
    });
  }
}

/**
 * Валидация FullBodyMotionSpec: схема, pullOnly, phases 0..100, FULL_BODY-покрытие 8 регионов,
 * каталог 35 суставов/DOF и 107 пучков, engineExtensions, PULL/NONNEGATIVE, конечность углов/сил.
 * Никогда не бросает: при ошибках возвращает { valid: false, errors }.
 */
export function validateFullBodyMotionSpec(spec: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const fail = (msg: string): void => {
    errors.push(msg);
  };
  try {
    validateInto(spec, fail);
  } catch (err) {
    errors.push(`внутренняя ошибка валидации: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { valid: errors.length === 0, errors };
}

// ── Публичная симуляция ──────────────────────────────────────────────────────

/**
 * Кадр полного тела в фазе 0..100. Бросает понятную ошибку на невалидной спецификации
 * (для мягкой проверки используй validateFullBodyMotionSpec).
 */
export function simulateFullBodyMotion(
  spec: FullBodyMotionSpec,
  phasePct: number,
  options: { durationSec?: number; anthropometry?: Anthropometry } = {},
): FullBodyFrame {
  const validation = validateFullBodyMotionSpec(spec);
  if (!validation.valid) {
    const tail = validation.errors.length > 5 ? `; всего ${validation.errors.length} ошибок` : '';
    throw new Error(`FullBodyMotionSpec невалидна: ${validation.errors.slice(0, 5).join('; ')}${tail}`);
  }
  return buildFullBodyFrame(spec, phasePct, options);
}

/** Кривая полного тела по фазам 0..100 (шаг stepPct, по умолчанию 5 → 21 кадр). */
export function simulateFullBodyCurve(
  spec: FullBodyMotionSpec,
  options: { stepPct?: number; durationSec?: number; anthropometry?: Anthropometry } = {},
): FullBodyCurve {
  const validation = validateFullBodyMotionSpec(spec);
  if (!validation.valid) {
    const tail = validation.errors.length > 5 ? `; всего ${validation.errors.length} ошибок` : '';
    throw new Error(`FullBodyMotionSpec невалидна: ${validation.errors.slice(0, 5).join('; ')}${tail}`);
  }
  const rawStep = options.stepPct;
  const stepPct = typeof rawStep === 'number' && Number.isFinite(rawStep) ? clampNum(rawStep, 0.5, 50) : 5;
  const phaseList: number[] = [];
  const count = Math.floor(100 / stepPct + 1e-9);
  for (let i = 0; i <= count; i++) {
    const p = i * stepPct;
    if (p <= 100 + 1e-9) phaseList.push(Math.min(100, Math.round(p * 1e6) / 1e6));
  }
  if (!phaseList.length || phaseList[phaseList.length - 1] < 100 - 1e-9) phaseList.push(100);

  const frames = phaseList.map((p) =>
    buildFullBodyFrame(spec, p, { durationSec: options.durationSec, anthropometry: options.anthropometry }),
  );
  let peakJointAngleDeg = 0;
  for (const f of frames) {
    for (const j of f.joints) {
      const a = Math.abs(finiteNum(j.angleDeg, 0));
      if (a > peakJointAngleDeg) peakJointAngleDeg = a;
    }
  }
  let peakMuscleTensionNorm = 0;
  for (const f of frames) {
    for (const m of f.muscles) {
      if (m.tensionNorm > peakMuscleTensionNorm) peakMuscleTensionNorm = m.tensionNorm;
    }
  }
  const jointCount = new Set(frames.flatMap((f) => f.joints.map((j) => j.joint))).size;
  const muscleCount = new Set(frames.flatMap((f) => f.muscles.map((m) => m.bundleId))).size;
  return {
    frames,
    peakJointAngleDeg: finiteNum(peakJointAngleDeg, 0),
    peakMuscleTensionNorm: clampNum(finiteNum(peakMuscleTensionNorm, 0), 0, 1),
    jointCount,
    muscleCount,
  };
}

// ── Сводка по 8 регионам (чистая функция; только модельные 0..1) ─────────────

export type FullBodySummaryRegion = FullBodyRegion | 'other';

export interface FullBodyRegionSummary {
  region: FullBodySummaryRegion;
  /** Всего пучков региона в кадре (включая idle). */
  muscleCount: number;
  /** Пучки с activationNorm > 0 или tensionNorm > 0. */
  activeCount: number;
  /** Средняя activationNorm по всем пучкам региона (idle = 0), 0..1, 3 знака. */
  meanActivationNorm: number;
  /** Максимальная activationNorm среди пучков региона, 0..1, 3 знака. */
  maxActivationNorm: number;
  /** Активный пучок с максимальной activationNorm (tie-break: tensionNorm, bundleId); null — нет активных. */
  topBundleId: string | null;
}

export interface FullBodyTopBundleSummary {
  bundleId: string;
  activationNorm: number;
  tensionNorm: number;
}

export type FullBodyRegionScores = Record<FullBodyRegion, number> & { other?: number };

export interface FullBodySummary {
  /** Все 8 регионов FULL_BODY_REGIONS в порядке каталога; 'other' — только если есть пучки без региона. */
  regions: FullBodyRegionSummary[];
  /** Топ-5 активных пучков кадра: activationNorm ↓, tensionNorm ↓, bundleId ↑ (0..1, 3 знака). */
  topBundles: FullBodyTopBundleSummary[];
  /** Всего активных пучков в кадре. */
  activeTotal: number;
  /** Средняя activationNorm по региону (0..1, 3 знака); ключи совпадают с regions[].region. */
  regionScores: FullBodyRegionScores;
  /** Всего пучков в кадре (сумма muscleCount по regions). */
  muscleTotal: number;
}

export interface FullBodySummaryInput {
  muscles?: ReadonlyArray<Partial<FullBodyMuscleFrame>> | null;
}

const SUMMARY_REGION_SET: ReadonlySet<string> = new Set<string>(FULL_BODY_REGIONS);

function isSummaryRegion(value: unknown): value is FullBodyRegion {
  return typeof value === 'string' && SUMMARY_REGION_SET.has(value);
}

function sanitizeNorm(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function roundNorm3(value: number): number {
  const rounded = Math.round(sanitizeNorm(value) * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

/** Регион пучка: явный bodyRegion кадра → bodyRegion каталога по bundleId → честно 'other'. */
function resolveSummaryRegion(muscle: Partial<FullBodyMuscleFrame>): FullBodySummaryRegion {
  if (isSummaryRegion(muscle.bodyRegion)) return muscle.bodyRegion;
  const bundleId = typeof muscle.bundleId === 'string' ? muscle.bundleId : '';
  const def = bundleId ? MUSCLE_BY_ID.get(bundleId) : undefined;
  if (def && isSummaryRegion(def.bodyRegion)) return def.bodyRegion;
  return 'other';
}

interface SummaryBucket {
  muscleCount: number;
  activeCount: number;
  activationSum: number;
  maxActivationNorm: number;
  topBundleId: string | null;
  topActivationNorm: number;
  topTensionNorm: number;
}

function emptySummaryBucket(): SummaryBucket {
  return {
    muscleCount: 0,
    activeCount: 0,
    activationSum: 0,
    maxActivationNorm: 0,
    topBundleId: null,
    topActivationNorm: 0,
    topTensionNorm: 0,
  };
}

/** Активный кандидат лучше текущего лидера: activation ↓, tension ↓, bundleId ↑ (без localeCompare). */
function isBetterTopCandidate(
  activationNorm: number,
  tensionNorm: number,
  bundleId: string,
  bucket: SummaryBucket,
): boolean {
  if (bucket.topBundleId === null) return true;
  if (activationNorm !== bucket.topActivationNorm) return activationNorm > bucket.topActivationNorm;
  if (tensionNorm !== bucket.topTensionNorm) return tensionNorm > bucket.topTensionNorm;
  return bundleId < bucket.topBundleId;
}

/**
 * Чистая детерминированная сводка полного тела по 8 регионам из кадра:
 * только значения frame.muscles (activationNorm/tensionNorm, 0..1), без Ньютонов,
 * физиологических норм и медицинских выводов. Пустой/частичный кадр не бросает:
 * отсутствующие/нечисловые значения трактуются как 0, регион ищется по каталогу,
 * иначе пучок попадает в честный регион 'other'. Без Date.now/Math.random.
 */
export function summarizeFullBodyFrame(frame?: FullBodySummaryInput | null): FullBodySummary {
  const buckets = new Map<FullBodySummaryRegion, SummaryBucket>();
  for (const region of FULL_BODY_REGIONS) buckets.set(region, emptySummaryBucket());

  const candidates: FullBodyTopBundleSummary[] = [];
  const rawMuscles = frame && Array.isArray(frame.muscles) ? frame.muscles : [];
  for (const raw of rawMuscles) {
    if (!raw || typeof raw !== 'object') continue;
    const region = resolveSummaryRegion(raw);
    let bucket = buckets.get(region);
    if (!bucket) {
      bucket = emptySummaryBucket();
      buckets.set(region, bucket);
    }
    const activationNorm = sanitizeNorm(raw.activationNorm);
    const tensionNorm = sanitizeNorm(raw.tensionNorm);
    bucket.muscleCount += 1;
    bucket.activationSum += activationNorm;
    if (activationNorm > bucket.maxActivationNorm) bucket.maxActivationNorm = activationNorm;
    if (activationNorm > 0 || tensionNorm > 0) {
      bucket.activeCount += 1;
      const bundleId = typeof raw.bundleId === 'string' ? raw.bundleId : '';
      if (bundleId) {
        candidates.push({ bundleId, activationNorm, tensionNorm });
        if (isBetterTopCandidate(activationNorm, tensionNorm, bundleId, bucket)) {
          bucket.topBundleId = bundleId;
          bucket.topActivationNorm = activationNorm;
          bucket.topTensionNorm = tensionNorm;
        }
      }
    }
  }

  const regionScores = {} as FullBodyRegionScores;
  const regions: FullBodyRegionSummary[] = [];
  const ordered: FullBodySummaryRegion[] = [...FULL_BODY_REGIONS];
  if (buckets.has('other')) ordered.push('other');
  let activeTotal = 0;
  let muscleTotal = 0;
  for (const region of ordered) {
    const bucket = buckets.get(region) as SummaryBucket;
    const mean = bucket.muscleCount > 0 ? bucket.activationSum / bucket.muscleCount : 0;
    const meanActivationNorm = roundNorm3(mean);
    if (region === 'other') regionScores.other = meanActivationNorm;
    else regionScores[region] = meanActivationNorm;
    activeTotal += bucket.activeCount;
    muscleTotal += bucket.muscleCount;
    regions.push({
      region,
      muscleCount: bucket.muscleCount,
      activeCount: bucket.activeCount,
      meanActivationNorm,
      maxActivationNorm: roundNorm3(bucket.maxActivationNorm),
      topBundleId: bucket.topBundleId,
    });
  }

  candidates.sort((a, b) => {
    if (a.activationNorm !== b.activationNorm) return b.activationNorm - a.activationNorm;
    if (a.tensionNorm !== b.tensionNorm) return b.tensionNorm - a.tensionNorm;
    return a.bundleId < b.bundleId ? -1 : a.bundleId > b.bundleId ? 1 : 0;
  });
  const topBundles: FullBodyTopBundleSummary[] = candidates.slice(0, 5).map((c) => ({
    bundleId: c.bundleId,
    activationNorm: roundNorm3(c.activationNorm),
    tensionNorm: roundNorm3(c.tensionNorm),
  }));

  return { regions, topBundles, activeTotal, regionScores, muscleTotal };
}

// ── Гравитационная нагрузка полного тела (чистая статическая сводка) ─────────

export type FullBodyGravityJointId = 'SHOULDER' | 'ELBOW' | 'WRIST' | 'HIP' | 'KNEE' | 'ANKLE' | 'CRANIO_CERVICAL';

export interface FullBodyJointGravityLoad {
  joint: FullBodyGravityJointId;
  side: FullBodyJointSide;
  /** Максимальный по модулю статический момент силы тяжести дистальных сегментов тела относительно сустава, Н·м (3 знака); сагиттальная проекция (ось z, плечо r_x; z-составляющая не учитывается). */
  maxAbsMomentNm: number;
  /** Фаза 0..100 кадра, на котором достигнут максимум (первый при равенстве); 0 — нет данных. */
  peakPhasePct: number;
  /** Плечо ЦМ дистальных сегментов относительно сустава по x на кадре пика (вперёд+, м, 3 знака); 0 — нет данных. */
  peakComOffsetXM: number;
  /** Суммарная масса дистальных сегментов тела, кг (3 знака). */
  distalMassKg: number;
}

export interface FullBodyGravitySummary {
  /** Длина траектории ЦМ по кадрам (3D-расстояние между соседними кадрами), м (3 знака). */
  comPathM: number;
  /** Вертикальный размах ЦМ (max y − min y), м (3 знака). */
  comVerticalRangeM: number;
  /** Наибольшее изменение потенциальной энергии ЦМ: m·g·range, Дж (3 знака). */
  potentialEnergyRangeJ: number;
  /** Фаза кадра с максимальной высотой ЦМ (0..100; первый при равенстве). */
  comPeakPhasePct: number;
  /** Масса тела из антропометрии, кг. */
  bodyMassKg: number;
  /**
   * Ровно 13 строк: 12 суставов конечностей ['SHOULDER','ELBOW','WRIST','HIP','KNEE','ANKLE'] × ['LEFT','RIGHT']
   * (joint-major, LEFT затем RIGHT) + срединная строка головы ['CRANIO_CERVICAL','MIDLINE'] (сегмент head, de Leva 1996).
   */
  joints: FullBodyJointGravityLoad[];
  /** Пояснение границ модели (RU). */
  noteRu: string;
  /** Пояснение границ модели (EN; тот же смысл, что noteRu). */
  noteEn: string;
}

type GravitySegmentKey = 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shank' | 'foot' | 'head';

interface GravitySegmentLink {
  segment: GravitySegmentKey;
  prox: string;
  dist: string;
}

interface GravityChain {
  links: readonly GravitySegmentLink[];
  required: ReadonlySet<string>;
  ratios: readonly number[];
  masses: readonly number[];
}

const GRAVITY_JOINT_ORDER: readonly FullBodyGravityJointId[] = [
  'SHOULDER',
  'ELBOW',
  'WRIST',
  'HIP',
  'KNEE',
  'ANKLE',
  'CRANIO_CERVICAL',
];

/** Порядок сторон для каждого сустава: парные конечности — LEFT, RIGHT; срединная голова — MIDLINE. */
const GRAVITY_JOINT_SIDES: Record<FullBodyGravityJointId, readonly FullBodyJointSide[]> = {
  SHOULDER: ['LEFT', 'RIGHT'],
  ELBOW: ['LEFT', 'RIGHT'],
  WRIST: ['LEFT', 'RIGHT'],
  HIP: ['LEFT', 'RIGHT'],
  KNEE: ['LEFT', 'RIGHT'],
  ANKLE: ['LEFT', 'RIGHT'],
  CRANIO_CERVICAL: ['MIDLINE'],
};

const GRAVITY_SEGMENT_CHAINS: Record<FullBodyGravityJointId, readonly GravitySegmentLink[]> = {
  SHOULDER: [
    { segment: 'upperArm', prox: 'SHOULDER', dist: 'ELBOW' },
    { segment: 'forearm', prox: 'ELBOW', dist: 'WRIST' },
    { segment: 'hand', prox: 'WRIST', dist: 'FINGER_DIP' },
  ],
  ELBOW: [
    { segment: 'forearm', prox: 'ELBOW', dist: 'WRIST' },
    { segment: 'hand', prox: 'WRIST', dist: 'FINGER_DIP' },
  ],
  WRIST: [{ segment: 'hand', prox: 'WRIST', dist: 'FINGER_DIP' }],
  HIP: [
    { segment: 'thigh', prox: 'HIP', dist: 'KNEE' },
    { segment: 'shank', prox: 'KNEE', dist: 'ANKLE' },
    { segment: 'foot', prox: 'ANKLE', dist: 'MTP' },
  ],
  KNEE: [
    { segment: 'shank', prox: 'KNEE', dist: 'ANKLE' },
    { segment: 'foot', prox: 'ANKLE', dist: 'MTP' },
  ],
  ANKLE: [{ segment: 'foot', prox: 'ANKLE', dist: 'MTP' }],
  CRANIO_CERVICAL: [{ segment: 'head', prox: 'CRANIO_CERVICAL', dist: 'ATLANTO_AXIAL' }],
};

const GRAVITY_NOTE_RU =
  'Статический момент силы тяжести дистальных сегментов тела относительно сустава ' +
  '(сагиттальная проекция, ось z, плечо r_x): M = Σ m·g·r_x (массы и ЦМ сегментов de Leva 1996; ' +
  'g = 9.80665 м/с²; z-составляющая не учитывается). 13 строк: 12 суставов конечностей ' +
  '(SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT) + срединная строка головы CRANIO_CERVICAL ' +
  '(MIDLINE, сегмент head, de Leva 1996; ЦМ головы — по landmark-прокси CRANIO_CERVICAL→ATLANTO_AXIAL ' +
  '0.04H, радиус инерции — de Leva при антропометрической длине 0.13H); остальные 28 суставов каталога ' +
  '(позвоночник/таз, лучелоктевые/кисть/стопа, ВНЧС, ключично-грудные, ...) в сводку не входят. ' +
  'Только сегменты тела, без инерции, внешнего отягощения и активных мышц; это не момент в суставе и не диагноз.';

const GRAVITY_NOTE_EN =
  'Static gravity moment of distal body segments about the joint (sagittal projection, z axis, lever r_x): ' +
  'M = Σ m·g·r_x (segment masses/COM from de Leva 1996; g = 9.80665 m/s²; z component ignored). 13 rows: ' +
  '12 limb joints (SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT) + midline head row CRANIO_CERVICAL ' +
  '(MIDLINE, head segment, de Leva 1996; head COM along the CRANIO_CERVICAL→ATLANTO_AXIAL landmark proxy ' +
  '0.04H, gyration radius from de Leva with 0.13H anthropometric length); the other 28 catalog joints ' +
  '(spine/pelvis, radioulnar/hand/foot, TMJ, sternoclavicular, ...) are not included. Body segments only, ' +
  'no inertia, external load or active muscles; this is not a joint moment and not a diagnosis.';

function roundGravity3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isFinite(rounded) && rounded !== 0 ? rounded : 0;
}

function readFiniteVec3(value: unknown): Vec3 | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { x?: unknown; y?: unknown; z?: unknown };
  if (
    typeof v.x !== 'number' ||
    !Number.isFinite(v.x) ||
    typeof v.y !== 'number' ||
    !Number.isFinite(v.y) ||
    typeof v.z !== 'number' ||
    !Number.isFinite(v.z)
  ) {
    return null;
  }
  return { x: v.x, y: v.y, z: v.z };
}

function collectGravityPositions(
  frame: unknown,
  side: FullBodyJointSide,
  required: ReadonlySet<string>,
): Map<string, Vec3> | null {
  if (!frame || typeof frame !== 'object') return null;
  const rawJoints = (frame as { joints?: unknown }).joints;
  if (!Array.isArray(rawJoints)) return null;
  const positions = new Map<string, Vec3>();
  for (const raw of rawJoints) {
    if (!raw || typeof raw !== 'object') continue;
    const j = raw as { joint?: unknown; side?: unknown; position?: unknown };
    if (j.side !== side || typeof j.joint !== 'string' || !required.has(j.joint)) continue;
    if (positions.has(j.joint)) continue;
    const pos = readFiniteVec3(j.position);
    if (pos) positions.set(j.joint, pos);
  }
  return positions;
}

function buildGravityChains(
  a: Anthropometry,
  frac: ReturnType<typeof normalizedBodyFractions>,
): Record<FullBodyGravityJointId, GravityChain> {
  const out = {} as Record<FullBodyGravityJointId, GravityChain>;
  for (const jointId of GRAVITY_JOINT_ORDER) {
    const links = GRAVITY_SEGMENT_CHAINS[jointId];
    const required = new Set<string>();
    for (const link of links) {
      required.add(link.prox);
      required.add(link.dist);
    }
    out[jointId] = {
      links,
      required,
      ratios: links.map((link) => {
        const ratio = frac[link.segment]?.comRatio;
        return typeof ratio === 'number' && Number.isFinite(ratio) ? ratio : 0;
      }),
      masses: links.map((link) => segmentMassKg(a, link.segment)),
    };
  }
  return out;
}

/**
 * Чистая детерминированная сводка гравитационной нагрузки полного тела по кадрам:
 * траектория/размах/потенциальная энергия ЦМ и статический момент силы тяжести
 * дистальных сегментов относительно 13 строк: 12 суставов конечностей (6 суставов × LEFT/RIGHT)
 * + срединная строка головы CRANIO_CERVICAL (MIDLINE, сегмент head).
 * Модель: массы и ЦМ сегментов de Leva 1996, g = 9.80665 м/с²; только сегменты тела,
 * без инерции, внешнего отягощения и активных мышц. Это не момент в суставе и не диагноз.
 * Никогда не бросает: битые/неполные кадры пропускаются (не считаются нулём), NaN/Infinity → 0.
 * Без Date.now/Math.random/localeCompare; входной массив не мутируется.
 */
export function summarizeFullBodyGravity(
  frames?: readonly FullBodyFrame[] | null,
  anthropometry?: Partial<Anthropometry> | null,
): FullBodyGravitySummary {
  const a = normalizeAnthropometry(anthropometry);
  const frac = normalizedBodyFractions(a.sex);
  const chains = buildGravityChains(a, frac);

  const rawFrames: readonly unknown[] = Array.isArray(frames) ? frames : [];
  const sortedFrames: Array<{ frame: FullBodyFrame; phase: number; order: number }> = [];
  for (let i = 0; i < rawFrames.length; i++) {
    const raw = rawFrames[i];
    if (!raw || typeof raw !== 'object') continue;
    const phaseRaw = (raw as { phasePct?: unknown }).phasePct;
    if (typeof phaseRaw !== 'number' || !Number.isFinite(phaseRaw)) continue;
    sortedFrames.push({
      frame: raw as FullBodyFrame,
      phase: clampNum(phaseRaw, 0, 100),
      order: i,
    });
  }
  sortedFrames.sort((x, y) => {
    if (x.phase !== y.phase) return x.phase - y.phase;
    return x.order - y.order;
  });

  // ЦМ: траектория, вертикальный размах, фаза максимума высоты и потенциальная энергия.
  let comPathRaw = 0;
  let prevCom: Vec3 | null = null;
  let hasCom = false;
  let minComY = 0;
  let maxComY = 0;
  let peakComPhase = 0;
  for (const entry of sortedFrames) {
    const com = readFiniteVec3((entry.frame as { centerOfMass?: unknown }).centerOfMass);
    if (!com) continue;
    if (prevCom) {
      const step = Math.hypot(com.x - prevCom.x, com.y - prevCom.y, com.z - prevCom.z);
      if (Number.isFinite(step)) comPathRaw += step;
    }
    prevCom = com;
    if (!hasCom) {
      hasCom = true;
      minComY = com.y;
      maxComY = com.y;
      peakComPhase = entry.phase;
    } else {
      if (com.y < minComY) minComY = com.y;
      if (com.y > maxComY) {
        maxComY = com.y;
        peakComPhase = entry.phase;
      }
    }
  }
  const comRangeRaw = hasCom ? maxComY - minComY : 0;
  const potentialRaw = a.bodyWeightKg * GRAVITY * comRangeRaw;

  // Сводка по суставам: joint-major (SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE × LEFT/RIGHT, затем CRANIO_CERVICAL MIDLINE).
  const joints: FullBodyJointGravityLoad[] = [];
  for (const jointId of GRAVITY_JOINT_ORDER) {
    const chain = chains[jointId];
    const distalMass = chain.masses.reduce((sum, m) => (Number.isFinite(m) ? sum + m : sum), 0);
    for (const side of GRAVITY_JOINT_SIDES[jointId]) {
      let hasValid = false;
      let bestAbsMoment = 0;
      let peakPhase = 0;
      let peakOffset = 0;

      for (const entry of sortedFrames) {
        const positions = collectGravityPositions(entry.frame, side, chain.required);
        if (!positions) continue;
        const jointPos = positions.get(jointId);
        if (!jointPos) continue;
        let momentSigned = 0;
        let offsetNumerator = 0;
        let massSum = 0;
        let valid = true;
        for (let i = 0; i < chain.links.length; i++) {
          const link = chain.links[i];
          const proxPos = positions.get(link.prox);
          const distPos = positions.get(link.dist);
          const mass = chain.masses[i];
          const ratio = chain.ratios[i];
          if (!proxPos || !distPos || !Number.isFinite(mass) || !Number.isFinite(ratio)) {
            valid = false;
            break;
          }
          // ЦМ сегмента: prox + (dist − prox) · comRatio (по x; момент — относительно оси z).
          const xCom = proxPos.x + (distPos.x - proxPos.x) * ratio;
          const dx = xCom - jointPos.x;
          if (!Number.isFinite(xCom) || !Number.isFinite(dx)) {
            valid = false;
            break;
          }
          momentSigned += mass * GRAVITY * dx;
          offsetNumerator += mass * dx;
          massSum += mass;
          if (!Number.isFinite(momentSigned) || !Number.isFinite(offsetNumerator) || !Number.isFinite(massSum)) {
            valid = false;
            break;
          }
        }
        if (!valid) continue;
        const absMoment = Math.abs(momentSigned);
        const offset = massSum > 0 ? offsetNumerator / massSum : 0;
        if (!Number.isFinite(absMoment) || !Number.isFinite(offset)) continue;
        if (!hasValid || absMoment > bestAbsMoment) {
          hasValid = true;
          bestAbsMoment = absMoment;
          peakPhase = entry.phase;
          peakOffset = offset;
        }
      }

      joints.push({
        joint: jointId,
        side,
        maxAbsMomentNm: hasValid ? roundGravity3(bestAbsMoment) : 0,
        peakPhasePct: hasValid ? roundGravity3(peakPhase) : 0,
        peakComOffsetXM: hasValid ? roundGravity3(peakOffset) : 0,
        distalMassKg: roundGravity3(distalMass),
      });
    }
  }

  return {
    comPathM: roundGravity3(comPathRaw),
    comVerticalRangeM: roundGravity3(comRangeRaw),
    potentialEnergyRangeJ: roundGravity3(potentialRaw),
    comPeakPhasePct: hasCom ? roundGravity3(peakComPhase) : 0,
    bodyMassKg: roundGravity3(a.bodyWeightKg),
    joints,
    noteRu: GRAVITY_NOTE_RU,
    noteEn: GRAVITY_NOTE_EN,
  };
}

// ── Обратная динамика полного тела (GRF/CoP и моменты 13 строк) ─────────────

export interface FullBodyDynamicJointLoad {
  joint: FullBodyGravityJointId;
  side: FullBodyJointSide;
  /** Максимальный по модулю модельный момент дистальной цепи относительно сустава, Н·м (3 знака); 0 — нет данных. */
  peakAbsMomentNm: number;
  /** Фаза 0..100 кадра пика |M| (первый при равенстве); 0 — нет данных. */
  peakPhasePct: number;
  /**
   * Вклад вращательной инерции Σ I·α в момент дистальной цепи, % (1 знак, 0..100).
   * Формула: 100 · mean|R| / (mean|G| + mean|T| + mean|R|), где по проанализированным кадрам
   * G = Σ m·g·(x_s − x_j) — гравитационная часть, T = Σ [(r_s − r_j) × m·a_s]_z — поступательно-инерционная,
   * R = Σ I_s·α_s — вращательно-инерционная (средние по модулю); 0 — нет кадров/нулевой знаменатель.
   */
  inertiaContributionPct: number;
  /** Суммарная масса дистальных сегментов цепи, кг (3 знака). */
  distalMassKg: number;
}

export interface FullBodyDynamicsFrame {
  /** Фаза кадра 0..100 (3 знака). */
  phasePct: number;
  /** Время кадра, с (tSec кадра или phasePct/100·durationSec; 3 знака). */
  tSec: number;
  /** Внешняя сила реакции опоры (GRF) по Ньютону: Σ m_s·(a_s − g), Н (3 знака). */
  grfN: Vec3;
  /**
   * Координата x центра давления из баланса момента импульса относительно начала координат
   * (сагиттальная ось z, GRF в точке (x_p, 0)): x_p = τ_z / grfN.y, м (3 знака);
   * null — |grfN.y| < 1e-6 (вертикальная составляющая отсутствует/не определена).
   */
  copXM: number | null;
}

export interface FullBodyDynamicsSummary {
  /** Число проанализированных полных кадров (после пропуска битых кадров и немонотонного/дублирующего времени). */
  framesAnalyzed: number;
  /** Длительность движения, с (из первого конечного durationSec в (0, 120] кадра, иначе 1; 3 знака). */
  durationSec: number;
  /** Пик модуля вектора GRF |grfN| по кадрам, Н (3 знака). */
  peakGrfN: number;
  /** Пик вертикальной составляющей GRF (знаковый max grfN.y по кадрам), Н (3 знака). */
  peakGrfVerticalN: number;
  /** Фаза 0..100 кадра пика |grfN| (первый при равенстве); 0 — нет данных. */
  peakGrfPhasePct: number;
  /** Пик модуля ускорения общего ЦМ |Σ m_s·a_s / M|, м/с² (3 знака). */
  comAccelPeakMps2: number;
  /** Размах x центра давления (max − min по кадрам с не-null copXM), м (3 знака); 0 — нет данных. */
  copXRangeM: number;
  /**
   * Ровно 13 строк: 12 суставов конечностей ['SHOULDER','ELBOW','WRIST','HIP','KNEE','ANKLE'] × ['LEFT','RIGHT']
   * (joint-major, LEFT затем RIGHT) + срединная строка головы ['CRANIO_CERVICAL','MIDLINE'] (сегмент head, de Leva 1996).
   */
  joints: FullBodyDynamicJointLoad[];
  /** По кадру на каждый проанализированный кадр (в порядке возрастания времени). */
  frames: FullBodyDynamicsFrame[];
  /** Пояснение границ модели (RU). */
  noteRu: string;
  /** Пояснение границ модели (EN; тот же смысл, что noteRu). */
  noteEn: string;
}

type DynamicsSegmentKey = 'head' | 'trunk' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shank' | 'foot';

interface DynamicsSegmentDef {
  segment: DynamicsSegmentKey;
  prox: string;
  dist: string;
  side: 'LEFT' | 'RIGHT' | 'MIDLINE';
}

const DYNAMICS_SEGMENTS: readonly DynamicsSegmentDef[] = [
  { segment: 'head', prox: 'CRANIO_CERVICAL', dist: 'ATLANTO_AXIAL', side: 'MIDLINE' },
  { segment: 'trunk', prox: 'SACROILIAC', dist: 'CERVICAL_SPINE', side: 'MIDLINE' },
  ...(['LEFT', 'RIGHT'] as const).flatMap((side): DynamicsSegmentDef[] => [
    { segment: 'upperArm', prox: 'SHOULDER', dist: 'ELBOW', side },
    { segment: 'forearm', prox: 'ELBOW', dist: 'WRIST', side },
    { segment: 'hand', prox: 'WRIST', dist: 'FINGER_DIP', side },
    { segment: 'thigh', prox: 'HIP', dist: 'KNEE', side },
    { segment: 'shank', prox: 'KNEE', dist: 'ANKLE', side },
    { segment: 'foot', prox: 'ANKLE', dist: 'MTP', side },
  ]),
];

const DYNAMICS_SEGMENT_INDEX: ReadonlyMap<string, number> = new Map(
  DYNAMICS_SEGMENTS.map((s, i) => [`${s.segment}\u0000${s.side}`, i]),
);

const DYNAMICS_NOTE_RU =
  'Модельная оценка обратной динамики по кинематике кривой: конечные разности по кадрам (2+ кадра; ' +
  'ускорения — с 3 кадров), сегментные массы/ЦМ/радиусы инерции de Leva 1996 (сагиттальная ось z, плоскость x–y), ' +
  'g = 9.80665 м/с². Это модельная оценка по кинематике кривой без силомера, внешнего отягощения и активных мышц ' +
  'и без 3D-тензора инерции; не момент в суставе и не диагноз. 13 строк: 12 суставов конечностей ' +
  '(SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT) + срединная строка головы CRANIO_CERVICAL ' +
  '(MIDLINE, сегмент head, de Leva 1996; ЦМ головы — по landmark-прокси CRANIO_CERVICAL→ATLANTO_AXIAL ' +
  '0.04H, радиус инерции — de Leva при антропометрической длине 0.13H); остальные 28 суставов каталога ' +
  '(позвоночник/таз, лучелоктевые/кисть/стопа, ВНЧС, ключично-грудные, ...) — без инерционных моментов.';

const DYNAMICS_NOTE_EN =
  'Model-based inverse-dynamics estimate from curve kinematics: finite differences across frames (2+ frames; ' +
  'accelerations from 3 frames), de Leva 1996 segment masses/COM/gyration radii (sagittal axis z, x–y plane), ' +
  'g = 9.80665 m/s². This is a model estimate from curve kinematics without a force plate, external load or ' +
  'active muscles and without a 3D inertia tensor; it is not a joint moment and not a diagnosis. 13 rows: ' +
  '12 limb joints (SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT) + midline head row CRANIO_CERVICAL ' +
  '(MIDLINE, head segment, de Leva 1996; head COM along the CRANIO_CERVICAL→ATLANTO_AXIAL landmark proxy ' +
  '0.04H, gyration radius from de Leva with 0.13H anthropometric length); the other 28 catalog joints ' +
  '(spine/pelvis, radioulnar/hand/foot, TMJ, sternoclavicular, ...) have no inertial moments.';

function roundDynamics1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10) / 10;
  return Number.isFinite(rounded) && rounded !== 0 ? rounded : 0;
}

/**
 * Вторая производная по времени на неравномерной сетке узлов times (строго возрастают):
 * внутренние узлы — центральная 3-точечная формула для неравномерного шага
 *   a_i = 2·[ f_{i−1}/(h1·(h1+h2)) − f_i/(h1·h2) + f_{i+1}/(h2·(h1+h2)) ], h1 = t_i−t_{i−1}, h2 = t_{i+1}−t_i;
 * крайние узлы — односторонняя 3-точечная формула (точная для квадратичной функции), например для t0:
 *   a_0 = 2·[ f_0/(h1·(h1+h2)) − f_1/(h1·h2) + f_2/(h2·(h1+h2)) ].
 * При n < 3 ускорение по двум точкам не оценивается — возвращаются нули (честная статика).
 */
function secondDerivativeSeries(values: readonly number[], times: readonly number[]): number[] {
  const n = values.length;
  const out: number[] = new Array<number>(n).fill(0);
  if (n < 3 || times.length !== n) return out;
  const h1 = times[1] - times[0];
  const h2 = times[2] - times[1];
  if (h1 > 0 && h2 > 0) {
    out[0] = 2 * (values[0] / (h1 * (h1 + h2)) - values[1] / (h1 * h2) + values[2] / (h2 * (h1 + h2)));
  }
  for (let i = 1; i < n - 1; i++) {
    const a = times[i] - times[i - 1];
    const b = times[i + 1] - times[i];
    if (!(a > 0 && b > 0)) continue;
    out[i] = 2 * (values[i - 1] / (a * (a + b)) - values[i] / (a * b) + values[i + 1] / (b * (a + b)));
  }
  const ha = times[n - 2] - times[n - 3];
  const hb = times[n - 1] - times[n - 2];
  if (ha > 0 && hb > 0) {
    out[n - 1] = 2 * (values[n - 1] / (hb * (hb + ha)) - values[n - 2] / (hb * ha) + values[n - 3] / (ha * (hb + ha)));
  }
  return out;
}

interface DynamicsFrameState {
  phasePct: number;
  tSec: number;
  positions: Map<string, Vec3>;
  com: Vec3[];
  thetaRaw: number[];
  inertia: number[];
}

interface DynamicsJointAccumulator {
  bestAbs: number;
  peakPhase: number;
  hasPeak: boolean;
  sumAbsG: number;
  sumAbsT: number;
  sumAbsR: number;
  count: number;
}

function collectDynamicsPositions(frame: unknown): Map<string, Vec3> | null {
  if (!frame || typeof frame !== 'object') return null;
  const rawJoints = (frame as { joints?: unknown }).joints;
  if (!Array.isArray(rawJoints)) return null;
  const positions = new Map<string, Vec3>();
  for (const raw of rawJoints) {
    if (!raw || typeof raw !== 'object') continue;
    const j = raw as { joint?: unknown; side?: unknown; position?: unknown };
    if (typeof j.joint !== 'string' || typeof j.side !== 'string') continue;
    const key = `${j.joint}\u0000${j.side}`;
    if (positions.has(key)) continue;
    const pos = readFiniteVec3(j.position);
    if (pos) positions.set(key, pos);
  }
  return positions;
}

/**
 * Точка сегмента из кадра: для срединных сегментов (голова/туловище) — сторона MIDLINE,
 * а если каталог хранит сустав как парный (SACROILIAC — bilateral с z=0 у обеих сторон,
 * как в computeBodyCenterOfMass/restPosition) — берём первую доступную сторону.
 */
function readDynamicsLandmark(
  positions: ReadonlyMap<string, Vec3>,
  joint: string,
  side: 'LEFT' | 'RIGHT' | 'MIDLINE',
): Vec3 | null {
  if (side !== 'MIDLINE') return positions.get(`${joint}\u0000${side}`) ?? null;
  return (
    positions.get(`${joint}\u0000MIDLINE`) ??
    positions.get(`${joint}\u0000LEFT`) ??
    positions.get(`${joint}\u0000RIGHT`) ??
    null
  );
}

function buildDynamicsJointRows(
  distalMasses: Readonly<Record<FullBodyGravityJointId, number>>,
  accMap: ReadonlyMap<string, DynamicsJointAccumulator>,
): FullBodyDynamicJointLoad[] {
  const rows: FullBodyDynamicJointLoad[] = [];
  for (const jointId of GRAVITY_JOINT_ORDER) {
    for (const side of GRAVITY_JOINT_SIDES[jointId]) {
      const acc = accMap.get(`${jointId}\u0000${side}`);
      const count = acc && acc.count > 0 ? acc.count : 0;
      const meanG = acc && count > 0 ? acc.sumAbsG / count : 0;
      const meanT = acc && count > 0 ? acc.sumAbsT / count : 0;
      const meanR = acc && count > 0 ? acc.sumAbsR / count : 0;
      const denom = meanG + meanT + meanR;
      let pct = denom > 0 ? (100 * meanR) / denom : 0;
      if (!Number.isFinite(pct)) pct = 0;
      pct = clampNum(pct, 0, 100);
      rows.push({
        joint: jointId,
        side,
        peakAbsMomentNm: acc && acc.hasPeak ? roundGravity3(acc.bestAbs) : 0,
        peakPhasePct: acc && acc.hasPeak ? roundGravity3(acc.peakPhase) : 0,
        inertiaContributionPct: count > 0 ? roundDynamics1(pct) : 0,
        distalMassKg: roundGravity3(distalMasses[jointId]),
      });
    }
  }
  return rows;
}

/**
 * Чистая детерминированная сводка полной обратной динамики полного тела по кадрам кривой:
 * 3D Ньютон–Эйлер на конечных разностях кинематики (сегментные массы/ЦМ/радиусы инерции de Leva 1996,
 * сагиттальная ось z), внешняя сила GRF = Σ m_s·(a_s − g), центр давления x_p = τ_z / GRF_y и моменты
 * 13 строк (12 суставов конечностей + срединная голова CRANIO_CERVICAL MIDLINE) методом дистальной цепи.
 * Модельная оценка по кинематике кривой: без силомера,
 * внешнего отягощения, активных мышц и 3D-тензора инерции; не момент в суставе и не диагноз.
 * Никогда не бросает: битые/неполные кадры (нет обязательной точки цепи или нечисловая координата)
 * пропускаются, а не считаются нулём; дубликаты/немонотонное время пропускаются; NaN/Infinity → 0/null.
 * Входной массив не мутируется; без Date.now/Math.random/localeCompare; округление до 3 знаков.
 */
export function summarizeFullBodyDynamics(
  frames?: readonly FullBodyFrame[] | null,
  anthropometry?: Partial<Anthropometry> | null,
): FullBodyDynamicsSummary {
  const a = normalizeAnthropometry(anthropometry);
  const frac = normalizedBodyFractions(a.sex);
  const chains = buildGravityChains(a, frac);
  const distalMasses = {} as Record<FullBodyGravityJointId, number>;
  for (const jointId of GRAVITY_JOINT_ORDER) {
    distalMasses[jointId] = chains[jointId].masses.reduce((sum, m) => (Number.isFinite(m) ? sum + m : sum), 0);
  }
  const segmentMasses = DYNAMICS_SEGMENTS.map((def) => {
    const m = segmentMassKg(a, def.segment);
    return Number.isFinite(m) && m > 0 ? m : 0;
  });
  const segmentComRatios = DYNAMICS_SEGMENTS.map((def) => {
    const r = frac[def.segment]?.comRatio;
    return typeof r === 'number' && Number.isFinite(r) ? r : 0.5;
  });
  // Моменты инерции относительно ЦМ — из de Leva 1996 с антропометрической длиной сегмента
  // (`segmentInertiaKgM2`: голова 0.13H, кисть 0.10H, стопа/конечности — свои сегменты), а не длина
  // между landmark-точками позы (у головы она в разы меньше анатомической).
  const segmentInertias = DYNAMICS_SEGMENTS.map((def) => {
    const v = segmentInertiaKgM2(a, def.segment);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const totalMass = segmentMasses.reduce((sum, m) => sum + m, 0);
  const emptyAccMap = new Map<string, DynamicsJointAccumulator>();
  const makeEmpty = (durationSec: number): FullBodyDynamicsSummary => ({
    framesAnalyzed: 0,
    durationSec: roundGravity3(durationSec),
    peakGrfN: 0,
    peakGrfVerticalN: 0,
    peakGrfPhasePct: 0,
    comAccelPeakMps2: 0,
    copXRangeM: 0,
    joints: buildDynamicsJointRows(distalMasses, emptyAccMap),
    frames: [],
    noteRu: DYNAMICS_NOTE_RU,
    noteEn: DYNAMICS_NOTE_EN,
  });

  try {
    const rawFrames: readonly unknown[] = Array.isArray(frames) ? frames : [];
    const candidates: Array<{ frame: FullBodyFrame; phase: number; order: number }> = [];
    for (let i = 0; i < rawFrames.length; i++) {
      const raw = rawFrames[i];
      if (!raw || typeof raw !== 'object') continue;
      const phaseRaw = (raw as { phasePct?: unknown }).phasePct;
      if (typeof phaseRaw !== 'number' || !Number.isFinite(phaseRaw)) continue;
      candidates.push({ frame: raw as FullBodyFrame, phase: clampNum(phaseRaw, 0, 100), order: i });
    }
    candidates.sort((x, y) => (x.phase !== y.phase ? x.phase - y.phase : x.order - y.order));

    // Длительность: первое конечное положительное durationSec среди кадров (в порядке фаз), иначе 1 с.
    let durationSecRaw = 1;
    for (const c of candidates) {
      const d = (c.frame as { durationSec?: unknown }).durationSec;
      // Защита от конечных, но абсурдно больших значений (иначе tSec*1000 переполняет округление).
      if (typeof d === 'number' && Number.isFinite(d) && d > 0 && d <= 120) {
        durationSecRaw = d;
        break;
      }
    }

    const states: DynamicsFrameState[] = [];
    let prevT = -Infinity;
    for (const c of candidates) {
      // Время кадра: tSec если конечное, иначе phase/100 · durationSec.
      const rawTSec = (c.frame as { tSec?: unknown }).tSec;
      const t = typeof rawTSec === 'number' && Number.isFinite(rawTSec) ? rawTSec : (c.phase / 100) * durationSecRaw;
      // Дубликаты/немонотонное время пропускаем (кадр не анализируется, не подменяется нулём).
      if (!Number.isFinite(t) || !(t > prevT + 1e-9)) continue;
      const positions = collectDynamicsPositions(c.frame);
      if (!positions) continue;
      const com: Vec3[] = [];
      const thetaRaw: number[] = [];
      const inertia: number[] = [];
      let valid = true;
      for (let s = 0; s < DYNAMICS_SEGMENTS.length; s++) {
        const def = DYNAMICS_SEGMENTS[s];
        const prox = readDynamicsLandmark(positions, def.prox, def.side);
        const dist = readDynamicsLandmark(positions, def.dist, def.side);
        if (!prox || !dist) {
          valid = false;
          break;
        }
        const dx = dist.x - prox.x;
        const dy = dist.y - prox.y;
        const dz = dist.z - prox.z;
        const length = Math.hypot(dx, dy, dz);
        if (!Number.isFinite(length) || !(length > 1e-9)) {
          valid = false;
          break;
        }
        const ratio = segmentComRatios[s];
        // ЦМ сегмента: prox + comRatio·(dist − prox); сагиттальная ориентация θ = atan2(Δy, Δx).
        const cx = prox.x + dx * ratio;
        const cy = prox.y + dy * ratio;
        const cz = prox.z + dz * ratio;
        const theta = Math.atan2(dy, dx);
        // Сагиттальный момент инерции относительно ЦМ: de Leva 1996, антропометрическая длина сегмента.
        const inertiaVal = segmentInertias[s];
        if (
          !Number.isFinite(cx) ||
          !Number.isFinite(cy) ||
          !Number.isFinite(cz) ||
          !Number.isFinite(theta) ||
          !Number.isFinite(inertiaVal)
        ) {
          valid = false;
          break;
        }
        com.push({ x: cx, y: cy, z: cz });
        thetaRaw.push(theta);
        inertia.push(inertiaVal);
      }
      if (!valid) continue;
      states.push({ phasePct: c.phase, tSec: t, positions, com, thetaRaw, inertia });
      prevT = t;
    }

    const n = states.length;
    if (n === 0) return makeEmpty(durationSecRaw);
    const times = states.map((s) => s.tSec);

    // Ускорения ЦМ сегментов (x/y/z) и угловые ускорения α (развёрнутый угол: минимальный шаг
    // atan2(sin Δ, cos Δ) между соседними кадрами — без скачков ±π).
    const accX: number[][] = [];
    const accY: number[][] = [];
    const accZ: number[][] = [];
    const alphaSeries: number[][] = [];
    for (let s = 0; s < DYNAMICS_SEGMENTS.length; s++) {
      const xs = states.map((f) => f.com[s].x);
      const ys = states.map((f) => f.com[s].y);
      const zs = states.map((f) => f.com[s].z);
      const thetaUnwrapped: number[] = [];
      let prev = 0;
      for (let i = 0; i < n; i++) {
        const raw = states[i].thetaRaw[s];
        prev = i === 0 ? raw : prev + Math.atan2(Math.sin(raw - prev), Math.cos(raw - prev));
        thetaUnwrapped.push(prev);
      }
      accX.push(secondDerivativeSeries(xs, times));
      accY.push(secondDerivativeSeries(ys, times));
      accZ.push(secondDerivativeSeries(zs, times));
      alphaSeries.push(secondDerivativeSeries(thetaUnwrapped, times));
    }

    const accMap = new Map<string, DynamicsJointAccumulator>();
    for (const jointId of GRAVITY_JOINT_ORDER) {
      for (const side of GRAVITY_JOINT_SIDES[jointId]) {
        accMap.set(`${jointId}\u0000${side}`, {
          bestAbs: 0,
          peakPhase: 0,
          hasPeak: false,
          sumAbsG: 0,
          sumAbsT: 0,
          sumAbsR: 0,
          count: 0,
        });
      }
    }

    const outFrames: FullBodyDynamicsFrame[] = [];
    let hasGrf = false;
    let peakGrfMagnitude = 0;
    let peakGrfVertical = 0;
    let peakGrfPhase = 0;
    let comAccelPeak = 0;
    let hasCop = false;
    let minCop = 0;
    let maxCop = 0;

    for (let i = 0; i < n; i++) {
      const state = states[i];
      let finite = true;
      for (let s = 0; s < DYNAMICS_SEGMENTS.length; s++) {
        if (
          !Number.isFinite(accX[s][i]) ||
          !Number.isFinite(accY[s][i]) ||
          !Number.isFinite(accZ[s][i]) ||
          !Number.isFinite(alphaSeries[s][i])
        ) {
          finite = false;
          break;
        }
      }
      if (!finite) continue;

      // GRF: F_ext = Σ m_s·(a_s − g_vec), g_vec = (0, −GRAVITY, 0) → F_y = Σ m_s·(a_y + g).
      const segFx = new Array<number>(DYNAMICS_SEGMENTS.length);
      const segFy = new Array<number>(DYNAMICS_SEGMENTS.length);
      let fx = 0;
      let fy = 0;
      let fz = 0;
      let sumAx = 0;
      let sumAy = 0;
      let sumAz = 0;
      for (let s = 0; s < DYNAMICS_SEGMENTS.length; s++) {
        const m = segmentMasses[s];
        const ax = accX[s][i];
        const ay = accY[s][i];
        const az = accZ[s][i];
        segFx[s] = m * ax;
        segFy[s] = m * (ay + GRAVITY);
        fx += segFx[s];
        fy += segFy[s];
        fz += m * az;
        sumAx += m * ax;
        sumAy += m * ay;
        sumAz += m * az;
      }
      if (!Number.isFinite(fx) || !Number.isFinite(fy) || !Number.isFinite(fz)) continue;
      const grfMag = Math.hypot(fx, fy, fz);
      if (!Number.isFinite(grfMag)) continue;

      // CoP: баланс момента импульса относительно начала координат, сагиттальная ось z:
      // τ_z = dH_z/dt = Σ [(r_s × m_s(a_s − g))_z + I_s·α_s], (r × F)_z = r_x·F_y − r_y·F_x;
      // момент GRF в точке (x_p, 0) равен x_p·F_y ⇒ x_p = τ_z / F_y.
      let tauZ = 0;
      for (let s = 0; s < DYNAMICS_SEGMENTS.length; s++) {
        const r = state.com[s];
        tauZ += r.x * segFy[s] - r.y * segFx[s] + state.inertia[s] * alphaSeries[s][i];
      }
      if (!Number.isFinite(tauZ)) continue;
      let copX: number | null = null;
      if (Math.abs(fy) >= 1e-6) {
        const candidate = tauZ / fy;
        if (Number.isFinite(candidate)) copX = candidate;
      }

      // Пик — строго больше с относительным допуском 1e-9: равные (в пределах float-шума) кадры
      // не перебивают первый, поэтому фаза пика детерминирована и не зависит от порядка округлений.
      if (!hasGrf) {
        hasGrf = true;
        peakGrfMagnitude = grfMag;
        peakGrfVertical = fy;
        peakGrfPhase = state.phasePct;
      } else {
        if (grfMag > peakGrfMagnitude + 1e-9 * Math.max(1, peakGrfMagnitude)) {
          peakGrfMagnitude = grfMag;
          peakGrfPhase = state.phasePct;
        }
        if (fy > peakGrfVertical + 1e-9 * Math.max(1, Math.abs(peakGrfVertical))) peakGrfVertical = fy;
      }
      if (totalMass > 0) {
        // a_com = Σ m_s·a_s / M (масса Σ m_s нормирована de Leva).
        const aMag = Math.hypot(sumAx / totalMass, sumAy / totalMass, sumAz / totalMass);
        if (Number.isFinite(aMag) && aMag > comAccelPeak) comAccelPeak = aMag;
      }
      if (copX !== null) {
        if (!hasCop) {
          hasCop = true;
          minCop = copX;
          maxCop = copX;
        } else {
          if (copX < minCop) minCop = copX;
          if (copX > maxCop) maxCop = copX;
        }
      }

      // Моменты 13 строк: дистальная цепь, сагиттальная ось z:
      // M_j = Σ_s [ ((r_s − r_j) × m_s·(a_s − g))_z + I_s·α_s ] = G_j + T_j + R_j,
      // где G_j = Σ m_s·g·(x_s − x_j), T_j = Σ [(r_s − r_j) × m_s·a_s]_z, R_j = Σ I_s·α_s.
      // В статике (a = 0, α = 0) |G_j| совпадает со статическим моментом summarizeFullBodyGravity.
      for (const jointId of GRAVITY_JOINT_ORDER) {
        const chain = chains[jointId];
        for (const side of GRAVITY_JOINT_SIDES[jointId]) {
          const acc = accMap.get(`${jointId}\u0000${side}`);
          if (!acc) continue;
          const jointPos = state.positions.get(`${jointId}\u0000${side}`);
          if (!jointPos) continue;
          let gPart = 0;
          let tPart = 0;
          let rPart = 0;
          let ok = true;
          for (const link of chain.links) {
            const idx = DYNAMICS_SEGMENT_INDEX.get(`${link.segment}\u0000${side}`);
            if (idx === undefined) {
              ok = false;
              break;
            }
            const m = segmentMasses[idx];
            const r = state.com[idx];
            const ax = accX[idx][i];
            const ay = accY[idx][i];
            const rx = r.x - jointPos.x;
            const ry = r.y - jointPos.y;
            gPart += rx * (m * GRAVITY);
            tPart += rx * (m * ay) - ry * (m * ax);
            rPart += state.inertia[idx] * alphaSeries[idx][i];
            if (!Number.isFinite(gPart) || !Number.isFinite(tPart) || !Number.isFinite(rPart)) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          const moment = gPart + tPart + rPart;
          if (!Number.isFinite(moment)) continue;
          const absMoment = Math.abs(moment);
          acc.count += 1;
          acc.sumAbsG += Math.abs(gPart);
          acc.sumAbsT += Math.abs(tPart);
          acc.sumAbsR += Math.abs(rPart);
          if (!acc.hasPeak || absMoment > acc.bestAbs + 1e-9 * Math.max(1, acc.bestAbs)) {
            acc.hasPeak = true;
            acc.bestAbs = absMoment;
            acc.peakPhase = state.phasePct;
          }
        }
      }

      outFrames.push({
        phasePct: roundGravity3(state.phasePct),
        tSec: roundGravity3(state.tSec),
        grfN: { x: roundGravity3(fx), y: roundGravity3(fy), z: roundGravity3(fz) },
        copXM: copX === null ? null : roundGravity3(copX),
      });
    }

    return {
      framesAnalyzed: outFrames.length,
      durationSec: roundGravity3(durationSecRaw),
      peakGrfN: hasGrf ? roundGravity3(peakGrfMagnitude) : 0,
      peakGrfVerticalN: hasGrf ? roundGravity3(peakGrfVertical) : 0,
      peakGrfPhasePct: hasGrf ? roundGravity3(peakGrfPhase) : 0,
      comAccelPeakMps2: roundGravity3(comAccelPeak),
      copXRangeM: hasCop ? roundGravity3(maxCop - minCop) : 0,
      joints: buildDynamicsJointRows(distalMasses, accMap),
      frames: outFrames,
      noteRu: DYNAMICS_NOTE_RU,
      noteEn: DYNAMICS_NOTE_EN,
    };
  } catch {
    return makeEmpty(1);
  }
}

// ── Описательные кинематические метрики по кривой (без норм и порогов) ───────

export interface FullBodyJointRangeSummary {
  joint: string;
  dof: string;
  /** Сторона как в кадре: 'LEFT' | 'RIGHT' | 'MIDLINE' | 'BILATERAL'. */
  side: string;
  /** Мин/макс угол по кадрам, где сустав specified:true, градусы (1 знак). */
  minDeg: number;
  maxDeg: number;
  /** Размах = maxDeg − minDeg, градусы (1 знак). */
  rangeDeg: number;
  /** Фаза 0..100 кадра с максимальным |отклонением от minDeg| (т.е. где maxDeg); первая при равенстве; 0 — нет данных. */
  peakPhasePct: number;
  /** Сколько кадров участвовало. */
  frameCount: number;
}

export interface FullBodySymmetrySummary {
  joint: string;
  dof: string;
  /** Число фаз, на которых есть и LEFT, и RIGHT (specified:true). */
  pairedFrames: number;
  /** Среднее |angleLeft − angleRight| по этим фазам, градусы (1 знак); 0 — нет пар. */
  meanAbsDiffDeg: number;
  /** Максимальное |angleLeft − angleRight| по этим фазам, градусы (1 знак); 0 — нет пар. */
  maxAbsDiffDeg: number;
}

export interface FullBodyKinematicsSummary {
  /** Все объявленные (specified:true) пары joint+dof+side: joint ↑ (порядок FULL_BODY_JOINT_IDS), dof ↑, side LEFT<RIGHT<MIDLINE<BILATERAL. */
  joints: FullBodyJointRangeSummary[];
  /** Для парных суставов (есть LEFT и RIGHT): симметрия по фазам; порядок joint ↑, dof ↑. */
  symmetry: FullBodySymmetrySummary[];
  /** Число уникальных суставов/DOF с данными (specified:true). */
  jointDofCount: number;
  /** Общее число кадров с конечным phasePct (после фильтрации). */
  frameCount: number;
  /** Пояснение границ (RU, фиксированная строка): описательные метрики, не нормы/не диагноз. */
  noteRu: string;
}

const KINEMATICS_NOTE_RU =
  'Описательные кинематические метрики по кривым спецификации (min/max/размах, L/R-разница) — не нормы, не оценка техники и не диагноз.';

/**
 * Верхняя граница модуля угла для кинематической сводки: 10 полных оборотов.
 * Значения за пределами — битые данные (как NaN/Infinity): иначе разница/размах переполняются в Infinity
 * и округление ложно показало бы 0.
 */
const KINEMATICS_MAX_ABS_DEG = 3600;

const KINEMATICS_SIDE_ORDER: Readonly<Record<string, number>> = {
  LEFT: 0,
  RIGHT: 1,
  MIDLINE: 2,
  BILATERAL: 3,
};
const KINEMATICS_SIDE_SET: ReadonlySet<string> = new Set(Object.keys(KINEMATICS_SIDE_ORDER));
const KINEMATICS_JOINT_ORDER: ReadonlyMap<string, number> = new Map(FULL_BODY_JOINT_IDS.map((id, i) => [id, i]));

function roundKinematics1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

/** Детерминированный порядок строк: joint по FULL_BODY_JOINT_IDS (неизвестные — после, по алфавиту), dof ↑, side. */
function compareKinematicsOrder(
  a: { joint: string; dof: string; side?: string },
  b: { joint: string; dof: string; side?: string },
): number {
  const ra = KINEMATICS_JOINT_ORDER.get(a.joint);
  const rb = KINEMATICS_JOINT_ORDER.get(b.joint);
  if (ra !== rb) {
    if (ra === undefined) return 1;
    if (rb === undefined) return -1;
    return ra - rb;
  }
  if (a.joint !== b.joint) return a.joint < b.joint ? -1 : 1;
  if (a.dof !== b.dof) return a.dof < b.dof ? -1 : 1;
  if (a.side !== undefined && b.side !== undefined) {
    const sa = KINEMATICS_SIDE_ORDER[a.side] ?? 4;
    const sb = KINEMATICS_SIDE_ORDER[b.side] ?? 4;
    if (sa !== sb) return sa - sb;
    if (a.side !== b.side) return a.side < b.side ? -1 : 1;
  }
  return 0;
}

interface KinematicsRangeBucket {
  joint: string;
  dof: string;
  side: string;
  minDeg: number;
  maxDeg: number;
  peakPhasePct: number;
  frameCount: number;
}

interface KinematicsSymmetryBucket {
  joint: string;
  dof: string;
  pairedFrames: number;
  diffSum: number;
  maxAbsDiffDeg: number;
}

function emptyKinematicsSummary(): FullBodyKinematicsSummary {
  return { joints: [], symmetry: [], jointDofCount: 0, frameCount: 0, noteRu: KINEMATICS_NOTE_RU };
}

/**
 * Чистая детерминированная сводка описательных кинематических метрик по кривой кадров:
 * min/max/размах/фаза пика для каждой объявленной (specified:true) пары joint+dof+side и
 * L/R-разница (средняя/максимальная) по фазам для парных суставов. Это только описательные
 * числа по кривым спецификации — без норм, порогов, оценки техники и диагноза.
 * Никогда не бросает: битые кадры/записи (NaN/Infinity/нечисловой angleDeg, |angleDeg| > 3600°,
 * specified !== true, пустые/битые массивы) пропускаются; значения округляются до 1 знака; −0 → 0;
 * входной массив не мутируется. Без Date.now/Math.random/localeCompare.
 */
export function summarizeFullBodyKinematics(frames?: readonly FullBodyFrame[] | null): FullBodyKinematicsSummary {
  try {
    const rawFrames: readonly unknown[] = Array.isArray(frames) ? frames : [];
    const sortedFrames: Array<{ joints: unknown; phase: number; order: number }> = [];
    for (let i = 0; i < rawFrames.length; i++) {
      const raw = rawFrames[i];
      if (!raw || typeof raw !== 'object') continue;
      const phaseRaw = (raw as { phasePct?: unknown }).phasePct;
      if (typeof phaseRaw !== 'number' || !Number.isFinite(phaseRaw)) continue;
      sortedFrames.push({
        joints: (raw as { joints?: unknown }).joints,
        phase: clampNum(phaseRaw, 0, 100),
        order: i,
      });
    }
    sortedFrames.sort((x, y) => (x.phase !== y.phase ? x.phase - y.phase : x.order - y.order));
    const frameCount = sortedFrames.length;

    const rangeByKey = new Map<string, KinematicsRangeBucket>();
    const symmetryByPair = new Map<string, KinematicsSymmetryBucket>();

    for (const entry of sortedFrames) {
      if (!Array.isArray(entry.joints)) continue;
      // В одном кадре берём первую валидную запись на (joint, dof, side); дубликаты не считаем дважды.
      const sidesByPair = new Map<string, { joint: string; dof: string; sides: Map<string, number> }>();
      for (const rawJoint of entry.joints) {
        if (!rawJoint || typeof rawJoint !== 'object') continue;
        const rec = rawJoint as {
          joint?: unknown;
          dof?: unknown;
          side?: unknown;
          angleDeg?: unknown;
          specified?: unknown;
        };
        if (rec.specified !== true) continue;
        if (typeof rec.joint !== 'string' || !rec.joint) continue;
        if (typeof rec.dof !== 'string' || !rec.dof) continue;
        if (typeof rec.side !== 'string' || !KINEMATICS_SIDE_SET.has(rec.side)) continue;
        if (
          typeof rec.angleDeg !== 'number' ||
          !Number.isFinite(rec.angleDeg) ||
          Math.abs(rec.angleDeg) > KINEMATICS_MAX_ABS_DEG
        )
          continue;
        const pairKey = `${rec.joint}\u0000${rec.dof}`;
        let pair = sidesByPair.get(pairKey);
        if (!pair) {
          pair = { joint: rec.joint, dof: rec.dof, sides: new Map<string, number>() };
          sidesByPair.set(pairKey, pair);
        }
        if (!pair.sides.has(rec.side)) pair.sides.set(rec.side, rec.angleDeg);
      }

      for (const [pairKey, pair] of sidesByPair) {
        for (const [side, angleDeg] of pair.sides) {
          const key = `${pairKey}\u0000${side}`;
          const bucket = rangeByKey.get(key);
          if (!bucket) {
            rangeByKey.set(key, {
              joint: pair.joint,
              dof: pair.dof,
              side,
              minDeg: angleDeg,
              maxDeg: angleDeg,
              peakPhasePct: entry.phase,
              frameCount: 1,
            });
            continue;
          }
          if (angleDeg < bucket.minDeg) bucket.minDeg = angleDeg;
          if (angleDeg > bucket.maxDeg) {
            bucket.maxDeg = angleDeg;
            bucket.peakPhasePct = entry.phase;
          }
          bucket.frameCount += 1;
        }
        const left = pair.sides.get('LEFT');
        const right = pair.sides.get('RIGHT');
        // Симметрия — только для пар LEFT+RIGHT в одном кадре; MIDLINE/BILATERAL не участвуют.
        if (left === undefined || right === undefined) continue;
        const diff = Math.abs(left - right);
        // Конечные углы ≤ 3600° дают конечную разницу ≤ 7200°, но проверяем явно: никакого Infinity в сводке.
        if (!Number.isFinite(diff)) continue;
        const sym = symmetryByPair.get(pairKey);
        if (!sym) {
          symmetryByPair.set(pairKey, {
            joint: pair.joint,
            dof: pair.dof,
            pairedFrames: 1,
            diffSum: diff,
            maxAbsDiffDeg: diff,
          });
        } else {
          sym.pairedFrames += 1;
          sym.diffSum += diff;
          if (diff > sym.maxAbsDiffDeg) sym.maxAbsDiffDeg = diff;
        }
      }
    }

    const joints: FullBodyJointRangeSummary[] = Array.from(rangeByKey.values())
      .sort(compareKinematicsOrder)
      .map((b) => {
        const minDeg = roundKinematics1(b.minDeg);
        const maxDeg = roundKinematics1(b.maxDeg);
        return {
          joint: b.joint,
          dof: b.dof,
          side: b.side,
          minDeg,
          maxDeg,
          rangeDeg: roundKinematics1(maxDeg - minDeg),
          peakPhasePct: roundKinematics1(b.peakPhasePct),
          frameCount: b.frameCount,
        };
      });

    const symmetry: FullBodySymmetrySummary[] = Array.from(symmetryByPair.values())
      .filter((s) => s.pairedFrames > 0)
      .sort(compareKinematicsOrder)
      .map((s) => ({
        joint: s.joint,
        dof: s.dof,
        pairedFrames: s.pairedFrames,
        meanAbsDiffDeg: s.pairedFrames > 0 ? roundKinematics1(s.diffSum / s.pairedFrames) : 0,
        maxAbsDiffDeg: s.pairedFrames > 0 ? roundKinematics1(s.maxAbsDiffDeg) : 0,
      }));

    const jointDofKeys = new Set<string>();
    for (const j of joints) jointDofKeys.add(`${j.joint}\u0000${j.dof}`);

    return {
      joints,
      symmetry,
      jointDofCount: jointDofKeys.size,
      frameCount,
      noteRu: KINEMATICS_NOTE_RU,
    };
  } catch {
    return emptyKinematicsSummary();
  }
}
