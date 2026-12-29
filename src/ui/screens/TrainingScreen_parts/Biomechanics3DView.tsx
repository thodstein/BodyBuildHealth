/**
 * Biomechanics3DView.tsx — production-grade 3D-вьюпорт «Dark Blueprint» на Three.js (WebGL2):
 * реальный риггированный .glb (PBR, skin), динамическая Heatmap по именованным
 * sub-mesh пучков, слои кожа/поверхностные/глубокие/скелет, 3D Raycasting выбора пучка,
 * векторы сил/GRF/плечи, траектория, Ghost Overlay и пресеты камеры.
 * Никаких процедурных примитивов для тела человека: только загруженный anatomy_athlete.glb.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { degToRad } from '../../../engines/biomechanics/kinematics';
import { heatmapColor } from '../../../engines/biomechanics/muscles';
import type { SimulationFrame } from '../../../engines/biomechanics/simulator';
import type { EquipmentConfig, MuscleMode } from '../../../engines/biomechanics/types';
import { useBiomechT } from './BiomechanicsI18n';

export type RenderMode3D = 'MUSCLES_3D_PBR' | 'COMBINED_3D_FORCES' | 'SKELETON_3D' | 'CAD_SCHEMATIC';
export type CameraPreset3D = 'SAGITTAL_LEFT' | 'SAGITTAL_RIGHT' | 'FRONTAL' | 'THREE_QUARTER' | 'POSTERIOR';

/**
 * Минимальная форма кадра полного тела (FullBodyFrame из full-body.ts) для подсветки пучков рига:
 * в anatomy_athlete.glb 107 `muscle_*` мешей (34 existing + 73 proposed), поэтому активность
 * применяется по совпадению bundleId (без совпадения — прежний Heatmap/нейтральный цвет).
 */
export interface FullBodyActivityInput {
  muscles: Array<{
    bundleId: string;
    activationNorm?: number;
    tensionNorm?: number;
    role?: string;
  }>;
}

export interface Biomechanics3DViewProps {
  simulation: SimulationFrame;
  equipment?: EquipmentConfig;
  renderMode: RenderMode3D;
  layerDepth: 0 | 1 | 2 | 3;
  skinAlpha?: number;
  showForces: boolean;
  showTrajectory: boolean;
  showGhost: boolean;
  ghostSimulation?: SimulationFrame | null;
  cameraPreset?: CameraPreset3D;
  trajectory?: Array<{ xCm: number; yCm: number }>;
  /** Кватернионы ретаргетинга world_landmarks (модельные координаты) + смещение таза. */
  retarget?: {
    quaternions: Record<string, { x: number; y: number; z: number; w: number }>;
    rootOffset?: { x: number; y: number; z: number };
  } | null;
  /** Кватернионы оригинальной «факт»-позы для живого полупрозрачного Ghost в режиме What-If на видео. */
  ghostRetarget?: {
    quaternions: Record<string, { x: number; y: number; z: number; w: number }>;
    rootOffset?: { x: number; y: number; z: number };
  } | null;
  /** Переопределение Heatmap мышц (0..1 по bundleId) при живом редактировании What-If на видео. */
  whatIfMuscleOverrides?: Record<string, number> | null;
  /** Идентификатор упражнения из каталога 32 (для точной 3D-позы и тренажёра/инвентаря). */
  exerciseSlug?: string;
  /** Тип движения (squat/hinge/press/pull/lunge/isolation/olympic) как fallback без exerciseSlug. */
  exercisePattern?: string;
  /** Ширина постановки стоп (NARROW/SHOULDER_WIDTH/WIDE); по умолчанию из equipment.stanceWidth. */
  stanceWidth?: string;
  /** Тип нагрузки (FREE_WEIGHT/CABLE_PULLEY/LEVER_MACHINE); по умолчанию из simulation.loadSourceType. */
  loadSourceType?: string;
  /** Точка ролика тросового блока (см, сагиттальная плоскость). */
  pulleyOriginCm?: { x: number; y: number };
  /** Угол наклона скамьи (градусы); по умолчанию из equipment.benchInclineDeg. */
  benchInclineDeg?: number;
  onSelectBundle?: (bundleId: string) => void;
  /** Выбранный пучок (bundleId из рига `muscle_<id>`) — подсветка в HUD сцены; null/undefined — подсказка. */
  selectedBundleId?: string | null;
  height?: number;
  /** Секция сцены активна: скрытая вкладка не крутит rAF/рендер (экономия GPU/батареи в APK). */
  active?: boolean;
  /**
   * Опционально: активность полного тела (кадр 107 пучков). Для существующих `muscle_*` мешей рига
   * Heatmap берётся из `activationNorm`/`tensionNorm` этого кадра; без пропа — прежний `simulation.heatmap`.
   */
  fullBodyFrame?: FullBodyActivityInput | null;
}

interface EquipEntry {
  obj: THREE.Object3D;
  size: THREE.Vector3;
  min: THREE.Vector3;
  max: THREE.Vector3;
  center: THREE.Vector3;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
}

interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  root: THREE.Group;
  muscles: Map<string, THREE.Mesh>;
  bodyMesh: THREE.Mesh | null;
  skeletonMeshes: THREE.Mesh[];
  ghostRoot: THREE.Group | null;
  forceGroup: THREE.Group;
  cableGroup: THREE.Group;
  trajectoryLine: THREE.Line | null;
  equipmentRoot: THREE.Group | null;
  equipNodes: Map<string, EquipEntry>;
  barbell: THREE.Object3D | null;
  barbellAxis: 'x' | 'y' | 'z';
  barbellHasPlates: boolean;
  barbellPlatesGroup: THREE.Group | null;
  dumbbellLeft: THREE.Object3D | null;
  dumbbellRight: THREE.Object3D | null;
  dumbbellAxis: 'x' | 'y' | 'z';
  restHipsY: number;
  envRT: THREE.WebGLRenderTarget | null;
  pmrem: THREE.PMREMGenerator | null;
  raf: number;
  pause: () => void;
  resume: () => void;
}

function disposeMaterial(mat: THREE.Material | THREE.Material[] | null | undefined): void {
  if (!mat) return;
  const list = Array.isArray(mat) ? mat : [mat];
  for (const m of list) {
    const anyM = m as unknown as Record<string, unknown>;
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
      const tex = anyM[key] as THREE.Texture | undefined;
      if (tex && typeof tex.dispose === 'function') tex.dispose();
    }
    if (typeof m.dispose === 'function') m.dispose();
  }
}

function disposeChildren(group: THREE.Object3D): void {
  for (const child of [...group.children]) {
    child.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) disposeMaterial(mesh.material as THREE.Material | THREE.Material[]);
    });
    group.remove(child);
  }
}

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

const CAMERA_PRESETS: Record<CameraPreset3D, { pos: [number, number, number]; target: [number, number, number] }> = {
  SAGITTAL_LEFT: { pos: [-3.2, 1.05, 0], target: [0, 0.98, 0] },
  SAGITTAL_RIGHT: { pos: [3.2, 1.05, 0], target: [0, 0.98, 0] },
  FRONTAL: { pos: [0, 1.1, 3.2], target: [0, 0.98, 0] },
  THREE_QUARTER: { pos: [2.2, 1.5, 2.4], target: [0, 0.98, 0] },
  POSTERIOR: { pos: [0, 1.15, -3.2], target: [0, 0.98, 0] },
};

const RENDER_MODE_LABEL_RU: Record<RenderMode3D, string> = {
  MUSCLES_3D_PBR: 'мышцы',
  COMBINED_3D_FORCES: 'силы',
  SKELETON_3D: 'скелет',
  CAD_SCHEMATIC: 'CAD',
};

const LAYER_DEPTH_LABEL_RU: Record<0 | 1 | 2 | 3, string> = {
  0: 'кожа',
  1: 'поверхностные',
  2: 'глубокие',
  3: 'скелет',
};

const MUSCLE_MODE_LABEL_RU: Record<MuscleMode, string> = {
  ECCENTRIC: 'эксцентрический',
  CONCENTRIC: 'концентрический',
  ISOMETRIC: 'изометрический',
};

const RENDER_MODE_LABEL_EN: Record<RenderMode3D, string> = {
  MUSCLES_3D_PBR: 'muscles',
  COMBINED_3D_FORCES: 'forces',
  SKELETON_3D: 'skeleton',
  CAD_SCHEMATIC: 'CAD',
};

const LAYER_DEPTH_LABEL_EN: Record<0 | 1 | 2 | 3, string> = {
  0: 'skin',
  1: 'superficial',
  2: 'deep',
  3: 'skeleton',
};

const MUSCLE_MODE_LABEL_EN: Record<MuscleMode, string> = {
  ECCENTRIC: 'eccentric',
  CONCENTRIC: 'concentric',
  ISOMETRIC: 'isometric',
};

// Каталог рига anatomy_athlete.glb (anatomy-rig-manifest.json): 107 `muscle_*` пучков и 109 sub-mesh.
// 107/109 — константы, чтобы не тянуть манифест в рантайм вьюера; число костей считается по RIG_PARENTS.
const RIG_MUSCLE_BUNDLE_COUNT = 107;
const RIG_SUBMESH_COUNT = 109;

// Оверлеи всегда поверх тёмной 3D-сцены (#050b16) в любой теме приложения — поэтому палитра фиксированная.
const HUD_PANEL: React.CSSProperties = {
  position: 'absolute',
  zIndex: 3,
  pointerEvents: 'none',
  background: 'rgba(5,11,22,0.78)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
  border: '1px solid rgba(96,165,250,0.22)',
  borderRadius: 10,
  color: '#e6f0ff',
  fontSize: 11,
  lineHeight: 1.35,
  fontVariantNumeric: 'tabular-nums',
  boxSizing: 'border-box',
};

const CORNER_BASE: React.CSSProperties = {
  position: 'absolute',
  width: 14,
  height: 14,
  zIndex: 2,
  pointerEvents: 'none',
};

const CORNER_STYLES: React.CSSProperties[] = [
  {
    ...CORNER_BASE,
    top: 4,
    left: 4,
    borderTop: '2px solid rgba(96,165,250,0.55)',
    borderLeft: '2px solid rgba(96,165,250,0.55)',
    borderTopLeftRadius: 3,
  },
  {
    ...CORNER_BASE,
    top: 4,
    right: 4,
    borderTop: '2px solid rgba(96,165,250,0.55)',
    borderRight: '2px solid rgba(96,165,250,0.55)',
    borderTopRightRadius: 3,
  },
  {
    ...CORNER_BASE,
    bottom: 4,
    left: 4,
    borderBottom: '2px solid rgba(96,165,250,0.55)',
    borderLeft: '2px solid rgba(96,165,250,0.55)',
    borderBottomLeftRadius: 3,
  },
  {
    ...CORNER_BASE,
    bottom: 4,
    right: 4,
    borderBottom: '2px solid rgba(96,165,250,0.55)',
    borderRight: '2px solid rgba(96,165,250,0.55)',
    borderBottomRightRadius: 3,
  },
];

/** Активация пучка из кадра полного тела (0..1) с той же семантикой, что и Heatmap сцены; null — пучка нет. */
function fullBodyActivationFor(frame: FullBodyActivityInput | null | undefined, bundleId: string): number | null {
  if (!frame || !Array.isArray(frame.muscles)) return null;
  let found: number | null = null;
  for (const m of frame.muscles) {
    if (!m || m.bundleId !== bundleId) continue;
    const raw = Number.isFinite(m.activationNorm)
      ? Number(m.activationNorm)
      : Number.isFinite(m.tensionNorm)
        ? Number(m.tensionNorm)
        : 0;
    found = Math.max(0, Math.min(1, raw));
  }
  return found;
}

type Q4 = { x: number; y: number; z: number; w: number };

function normQ(q: Q4): Q4 {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}
function invQ(q: Q4): Q4 {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}
function mulQ(a: Q4, b: Q4): Q4 {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

// 35 костей синтезированного рига anatomy_athlete.glb (Humanoid-совместимые имена; родители — из
// anatomy-rig-manifest.json). Базовые 17 костей сохранены без изменений, добавлены кости полного тела
// (Pelvis, Jaw, Clavicle/Scapula, FootArch/Toe, Thumb/Fingers). Кватернионы, которых нет в retarget
// (CV world_landmarks), дают мировую идентичность относительно родителя — как и раньше для Hand/Head.
const RIG_PARENTS: Record<string, string | null> = {
  Hips: null,
  Spine: 'Hips',
  Chest: 'Spine',
  Neck: 'Chest',
  Head: 'Neck',
  LeftUpperArm: 'Chest',
  LeftForearm: 'LeftUpperArm',
  LeftHand: 'LeftForearm',
  RightUpperArm: 'Chest',
  RightForearm: 'RightUpperArm',
  RightHand: 'RightForearm',
  LeftUpperLeg: 'Hips',
  LeftLowerLeg: 'LeftUpperLeg',
  LeftFoot: 'LeftLowerLeg',
  RightUpperLeg: 'Hips',
  RightLowerLeg: 'RightUpperLeg',
  RightFoot: 'RightLowerLeg',
  Pelvis: 'Hips',
  Jaw: 'Head',
  LeftClavicle: 'Chest',
  RightClavicle: 'Chest',
  LeftScapula: 'LeftClavicle',
  RightScapula: 'RightClavicle',
  LeftFootArch: 'LeftFoot',
  RightFootArch: 'RightFoot',
  LeftToe: 'LeftFoot',
  RightToe: 'RightFoot',
  LeftThumb1: 'LeftHand',
  RightThumb1: 'RightHand',
  LeftThumb2: 'LeftThumb1',
  RightThumb2: 'RightThumb1',
  LeftFingers1: 'LeftHand',
  RightFingers1: 'RightHand',
  LeftFingers2: 'LeftFingers1',
  RightFingers2: 'RightFingers1',
};

const RIG_BONE_COUNT = Object.keys(RIG_PARENTS).length;

const IDENTITY_Q: Q4 = { x: 0, y: 0, z: 0, w: 1 };

/** Применяет мировые кватернионы ретаргетинга к костям .glb (локальные = inv(parentWorld) * world). */
function applyRetarget(
  root: THREE.Object3D,
  retarget: NonNullable<Biomechanics3DViewProps['retarget']>,
  restHipsY = 0.955,
): void {
  const bones: Record<string, THREE.Object3D> = {};
  root.traverse((o) => {
    if (o.name) bones[o.name] = o;
  });
  const qOf = (name: string): Q4 => (retarget.quaternions[name] ? normQ(retarget.quaternions[name]) : IDENTITY_Q);
  for (const [name, parent] of Object.entries(RIG_PARENTS)) {
    const bone = bones[name];
    if (!bone) continue;
    const qw = qOf(name);
    const pw = parent ? qOf(parent) : IDENTITY_Q;
    const local = mulQ(invQ(pw), qw);
    bone.quaternion.set(local.x, local.y, local.z, local.w);
  }
  const hips = bones['Hips'];
  if (hips && retarget.rootOffset) {
    hips.position.set(retarget.rootOffset.x ?? 0, restHipsY + (retarget.rootOffset.y ?? 0), retarget.rootOffset.z ?? 0);
  }
}

function aimBoneToward(bone: THREE.Object3D, localChildPos: THREE.Vector3, targetWorldDir: THREE.Vector3): void {
  if (localChildPos.lengthSq() < 1e-8 || targetWorldDir.lengthSq() < 1e-8) return;
  const parentQ = new THREE.Quaternion();
  if (bone.parent) bone.parent.getWorldQuaternion(parentQ);
  const localDir = targetWorldDir.clone().normalize().applyQuaternion(parentQ.clone().invert()).normalize();
  const restDir = localChildPos.clone().normalize();
  const dot = restDir.dot(localDir);
  if (dot < -0.9999) {
    // Антипараллельный случай: детерминированная ось поворота 180°.
    const axis = Math.abs(restDir.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    axis.addScaledVector(restDir, -axis.dot(restDir)).normalize();
    bone.quaternion.setFromAxisAngle(axis, Math.PI);
  } else {
    bone.quaternion.setFromUnitVectors(restDir, localDir);
  }
  bone.updateMatrixWorld(true);
}

function solveTwoBoneIKWorld(
  rootW: THREE.Vector3,
  targetW: THREE.Vector3,
  L1: number,
  L2: number,
  poleDir: THREE.Vector3,
): THREE.Vector3 {
  const toTarget = targetW.clone().sub(rootW);
  const maxD = Math.max(0.05, L1 + L2 - 0.004);
  const minD = Math.abs(L1 - L2) + 0.015;
  const d = Math.max(minD, Math.min(maxD, toTarget.length()));
  const dir = toTarget.lengthSq() > 1e-6 ? toTarget.clone().normalize() : new THREE.Vector3(0, -1, 0);
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).addScaledVector(dir, -dir.z);
  if (bend.lengthSq() < 1e-6) bend.set(1, 0, 0);
  bend.normalize();
  return rootW
    .clone()
    .addScaledVector(dir, L1 * cosA)
    .addScaledVector(bend, L1 * sinA);
}

type GripStyle = 'barbell' | 'supinated' | 'pronated' | 'dumbbell' | 'neutral' | 'open';

function curlFist(
  bones: Record<string, THREE.Object3D>,
  side: 'Left' | 'Right',
  sideSign: number,
  style: GripStyle,
): void {
  const hand = bones[`${side}Hand`];
  const f1 = bones[`${side}Fingers1`];
  const f2 = bones[`${side}Fingers2`];
  const t1 = bones[`${side}Thumb1`];
  const t2 = bones[`${side}Thumb2`];
  if (style === 'open') {
    if (hand) hand.rotation.set(0, 0, 0);
    if (f1) f1.rotation.set(-0.2, 0, 0);
    if (f2) f2.rotation.set(-0.2, 0, 0);
    return;
  }
  if (style === 'supinated') {
    if (hand) hand.rotation.set(-0.25, sideSign * 0.15, 0);
  } else if (style === 'dumbbell') {
    if (hand) hand.rotation.set(-0.15, 0, sideSign * 0.08);
  } else if (style === 'neutral') {
    if (hand) hand.rotation.set(-0.18, sideSign * 0.35, 0);
  } else if (style === 'pronated') {
    if (hand) hand.rotation.set(-0.32, 0, 0);
  } else {
    if (hand) hand.rotation.set(-0.35, 0, 0);
  }
  if (f1) f1.rotation.set(-1.32, 0, 0);
  if (f2) f2.rotation.set(-1.35, 0, 0);
  if (t1) t1.rotation.set(-0.45, sideSign * -0.68, sideSign * -0.45);
  if (t2) t2.rotation.set(-0.78, 0, 0);
}

function solveArmIK(
  bones: Record<string, THREE.Object3D>,
  side: 'Left' | 'Right',
  sideSign: number,
  targetW: THREE.Vector3,
  poleDir: THREE.Vector3,
  grip: GripStyle,
): THREE.Vector3 | null {
  const upperArm = bones[`${side}UpperArm`];
  const forearm = bones[`${side}Forearm`];
  const hand = bones[`${side}Hand`];
  if (!upperArm || !forearm || !hand) return null;
  const L1 = forearm.position.length();
  const L2 = hand.position.length();
  if (L1 <= 0.05 || L2 <= 0.05) return null;
  const shoulderW = new THREE.Vector3();
  upperArm.getWorldPosition(shoulderW);
  const elbowW = solveTwoBoneIKWorld(shoulderW, targetW, L1, L2, poleDir);
  aimBoneToward(upperArm, forearm.position, elbowW.clone().sub(shoulderW));
  aimBoneToward(forearm, hand.position, targetW.clone().sub(elbowW));
  curlFist(bones, side, sideSign, grip);
  const wristW = new THREE.Vector3();
  hand.getWorldPosition(wristW);
  return wristW;
}

function solveLegIK(
  bones: Record<string, THREE.Object3D>,
  side: 'Left' | 'Right',
  ankleTargetW: THREE.Vector3,
  poleDir: THREE.Vector3,
  footWorldPitchRad = 0,
  footYawRad = 0,
): void {
  const upperLeg = bones[`${side}UpperLeg`];
  const lowerLeg = bones[`${side}LowerLeg`];
  const foot = bones[`${side}Foot`];
  if (!upperLeg || !lowerLeg || !foot) return;
  const L1 = lowerLeg.position.length();
  const L2 = foot.position.length();
  if (L1 <= 0.05 || L2 <= 0.05) return;
  const hipW = new THREE.Vector3();
  upperLeg.getWorldPosition(hipW);
  const kneeW = solveTwoBoneIKWorld(hipW, ankleTargetW, L1, L2, poleDir);
  aimBoneToward(upperLeg, lowerLeg.position, kneeW.clone().sub(hipW));
  aimBoneToward(lowerLeg, foot.position, ankleTargetW.clone().sub(kneeW));
  // Ориентация стопы в мировом пространстве (плоско на полу / на носке).
  const parentQ = new THREE.Quaternion();
  lowerLeg.getWorldQuaternion(parentQ);
  const targetFootQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(footWorldPitchRad, footYawRad, 0, 'YXZ'));
  foot.quaternion.copy(parentQ.invert().multiply(targetFootQ));
  foot.updateMatrixWorld(true);
}

export interface PoseContext {
  exerciseSlug?: string;
  exercisePattern?: string;
  stanceWidth?: string;
  loadSourceType?: string;
  pulleyOriginCm?: { x: number; y: number };
  benchInclineDeg?: number;
  gripWidthCm?: number;
  heelElevationCm?: number;
  footFlareDeg?: number;
}

interface PoseEquipmentTargets {
  kind: 'barbell' | 'dumbbell' | 'cable' | 'machine' | 'pullup' | 'dip' | 'none';
  barPos: [number, number, number] | null;
  benchKind: 'flat' | 'board' | 'incline' | 'rear_elevated' | null;
  benchInclineRad: number;
  benchOffsetZ: number;
  boardPos: [number, number, number] | null;
  plateUnderFeet: boolean;
  deficitHeightM: number;
  blocksUnderBar: boolean;
  blockHeightM: number;
  machineNode: string | null;
  showDumbbells: boolean;
  dumbbellRotMode: 'barbell' | 'lateral' | 'hang';
  cableLines: Array<{ from: [number, number, number]; to: [number, number, number] }>;
  showCableStack: boolean;
  cableStackPos: [number, number, number];
  cableStackRotY: number;
  pullBarPos: [number, number, number] | null;
  dipBarsPos: [number, number, number] | null;
  barbellAttachmentOnPulley?: boolean;
  latBarPos?: [number, number, number] | null;
}

function defaultEquipTargets(): PoseEquipmentTargets {
  return {
    kind: 'barbell',
    barPos: null,
    benchKind: null,
    benchInclineRad: 0,
    benchOffsetZ: -0.18,
    boardPos: null,
    plateUnderFeet: false,
    deficitHeightM: 0.09,
    blocksUnderBar: false,
    blockHeightM: 0.22,
    machineNode: null,
    showDumbbells: false,
    dumbbellRotMode: 'hang',
    cableLines: [],
    showCableStack: false,
    cableStackPos: [0, 0, 1.05],
    cableStackRotY: 0,
    pullBarPos: null,
    dipBarsPos: null,
    latBarPos: null,
  };
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothT(u01: number): number {
  const x = clampNum(u01, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Возвращает 0..1 прогресс «усилия» по фазе: 0%→0, 50%→1, 100%→0. */
function phaseBell(phasePct: number): number {
  const u = clampNum(phasePct, 0, 100);
  return u <= 50 ? smoothT(u / 50) : smoothT((100 - u) / 50);
}

function stanceFootHalfX(stanceWidth?: string, fallback = 0.14): number {
  if (stanceWidth === 'NARROW') return 0.1;
  if (stanceWidth === 'WIDE') return 0.28;
  if (stanceWidth === 'SHOULDER_WIDTH') return 0.18;
  return fallback;
}

function inferExerciseSlug(frame: SimulationFrame, ctx: PoseContext): string {
  if (ctx.exerciseSlug && ctx.exerciseSlug.trim()) return ctx.exerciseSlug.trim().toLowerCase();
  const pat = (ctx.exercisePattern || '').toLowerCase();
  const load = (ctx.loadSourceType || frame.loadSourceType || '').toUpperCase();
  const p = frame.pose.points;
  const trunk = frame.pose.angles.trunkFromVerticalDeg;
  if (trunk > 58 && p.hip.y < 0.6) return 'barbell_bench_press_flat';
  if (load === 'CABLE_PULLEY') {
    if (pat === 'pull') return 'lat_pulldown_chest';
    if (p.bar.y > 0.8 && frame.pose.angles.shoulderDeg < 50) return 'triceps_pushdown_cable';
    return 'cable_lateral_raise_lower_wrist';
  }
  if (pat === 'lunge') return 'bulgarian_split_squat_dumbbell';
  if (pat === 'hinge') return 'conventional_deadlift';
  if (pat === 'pull') return 'barbell_row_bent_over';
  if (pat === 'olympic') return 'clean';
  if (pat === 'press') return 'overhead_press_standing';
  return 'barbell_back_squat_high_bar';
}

function applyPose(
  root: THREE.Object3D,
  frame: SimulationFrame,
  restHipsY = 0.955,
  ctx: PoseContext = {},
): PoseEquipmentTargets {
  const bones: Record<string, THREE.Object3D> = {};
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone || o.name) bones[o.name] = o;
  });
  const p = frame.pose.points;
  const out = defaultEquipTargets();
  const phase = clampNum(frame.phasePct, 0, 100);
  const bell = phaseBell(phase); // 0 -> 1 (50%) -> 0
  const slug = inferExerciseSlug(frame, ctx);
  const stanceX = stanceFootHalfX(ctx.stanceWidth, 0.14);
  const flareRad = degToRad(clampNum(ctx.footFlareDeg ?? 10, 0, 45));
  const heelM = clampNum(ctx.heelElevationCm ?? frame.pose.heelElevationCm ?? 0, 0, 4) / 100;
  const gripHalf = clampNum((ctx.gripWidthCm ?? 0) / 200, 0, 0.52);

  // Сброс всех костей перед сборкой позы.
  for (const bone of Object.values(bones)) {
    if ((bone as THREE.Bone).isBone) {
      bone.quaternion.set(0, 0, 0, 1);
      if (bone.name !== 'Hips') bone.rotation.set(0, 0, 0);
    }
  }

  const hips = bones['Hips'];
  const spine = bones['Spine'];
  const chest = bones['Chest'];
  const neck = bones['Neck'];
  const head = bones['Head'];
  void head;

  const worldPos = (name: string): THREE.Vector3 => {
    const v = new THREE.Vector3();
    bones[name]?.getWorldPosition(v);
    return v;
  };
  const midShoulders = (): THREE.Vector3 => worldPos('LeftUpperArm').add(worldPos('RightUpperArm')).multiplyScalar(0.5);

  const gripFor = (fallback: number) => (gripHalf >= 0.16 ? gripHalf : fallback);

  // ── 1) Жим лёжа / соревновательный / с доски / наклонный 30°–45° ──
  if (
    slug.includes('bench_press') ||
    slug === 'board_press' ||
    (ctx.exercisePattern === 'press' && frame.pose.angles.trunkFromVerticalDeg > 52)
  ) {
    const isIncline = slug.includes('incline') || (ctx.benchInclineDeg ?? 0) > 10;
    const isBoard = slug === 'board_press';
    const rawInclineDeg =
      typeof ctx.benchInclineDeg === 'number' && Number.isFinite(ctx.benchInclineDeg)
        ? ctx.benchInclineDeg
        : isIncline
          ? 35
          : 0;
    const inclineDeg = clampNum(rawInclineDeg, 0, 60);
    const inclineRad = degToRad(inclineDeg);
    // Угол наклона спины от вертикали: 90° (плоская) → (90 - incline)°
    const backTiltFromVert = -(Math.PI / 2 - inclineRad);
    const hipY = isIncline ? 0.5 : 0.48;
    const hipZ = isIncline ? 0.14 : 0.12;
    if (hips) {
      hips.position.set(0, hipY, hipZ);
      hips.rotation.set(backTiltFromVert, 0, 0);
    }
    if (spine) spine.rotation.set(isIncline ? -0.04 : -0.1, 0, 0); // лёгкий прогиб поясницы
    if (chest) chest.rotation.set(isIncline ? 0.02 : 0.08, 0, 0); // сведение лопаток на скамье
    if (neck) neck.rotation.set(isIncline ? 0.18 : 0.42, 0, 0); // взгляд вверх на гриф
    root.updateMatrixWorld(true);

    // Стопы жёстко стоят на полу по бокам скамьи (2-bone Leg IK).
    const footZ = isIncline ? 0.56 : 0.54;
    const footX = 0.24;
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * footX, 0.068, footZ),
        new THREE.Vector3(s * 0.25, 0.85, 0.45),
        0,
        s * 0.22,
      );
    }

    const ms = midShoulders();
    const minPress = isBoard ? 0.26 : isIncline ? 0.16 : 0.15;
    const maxPress = 0.48;
    const ext = 1 - bell; // 0% = lockout (1), 50% = chest touch (0), 100% = lockout (1)
    const reachDist = minPress + (maxPress - minPress) * ext;
    // Для плоского жима гриф движется почти вертикально над грудью; при наклоне — вертикально над ключицами.
    const barY = ms.y + reachDist;
    const barZ = ms.z + (isIncline ? 0.14 - 0.04 * ext : 0.1 - 0.06 * ext);
    const barGripX = gripFor(0.38);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * barGripX, barY - 0.035, barZ),
        new THREE.Vector3(s * 0.72, -0.45, 0.52),
        'barbell',
      );
    }
    out.kind = 'barbell';
    out.barPos = [0, barY, barZ];
    out.benchKind = isBoard ? 'board' : isIncline ? 'incline' : 'flat';
    out.benchInclineRad = inclineRad;
    out.benchOffsetZ = 0;
    if (isBoard) out.boardPos = [0, ms.y + 0.13, ms.z + 0.08];
    return out;
  }

  // ── 2) Подтягивания (pull_up_pronated) — хват на турнике, тело поднимается к перекладине ──
  if (slug === 'pull_up_pronated') {
    const pullBarY = 2.3;
    const pullBarZ = 0.0;
    const gripX = gripFor(0.36);
    const startHipsY = 1.32;
    const topHipsY = 1.71;
    const hipsY = startHipsY + (topHipsY - startHipsY) * bell;
    if (hips) {
      hips.position.set(0, hipsY, -0.04 - 0.04 * bell);
      hips.rotation.set(-0.08 - 0.12 * bell, 0, 0);
    }
    if (spine) spine.rotation.set(-0.06 * bell, 0, 0);
    if (chest) chest.rotation.set(-0.08 * bell, 0, 0);
    if (neck) neck.rotation.set(-0.18 - 0.15 * bell, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, pullBarY - 0.035, pullBarZ),
        new THREE.Vector3(s * 0.72, -0.35, -0.6),
        'pronated',
      );
      const kneeBend = 0.25 + 0.35 * bell;
      const hipW = worldPos(`${side}UpperLeg`);
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * 0.09, Math.max(0.28, hipW.y - 0.76 + 0.12 * kneeBend), -0.18 - 0.14 * kneeBend),
        new THREE.Vector3(s * 0.1, 0.2, 0.96),
        0.55,
        s * 0.08,
      );
    }
    out.kind = 'pullup';
    out.pullBarPos = [0, pullBarY, pullBarZ];
    return out;
  }

  // ── 3) Отжимания на брусьях (parallel_bar_dip) — кисти на брусьях, тело опускается ──
  if (slug === 'parallel_bar_dip') {
    const dipBarY = 1.2;
    const dipBarX = 0.298;
    const topHipsY = 1.2;
    const bottomHipsY = 0.92;
    const hipsY = topHipsY + (bottomHipsY - topHipsY) * bell;
    const leanRad = degToRad(16 + 8 * bell);
    if (hips) {
      hips.position.set(0, hipsY, 0.14);
      hips.rotation.set(leanRad * 0.4, 0, 0);
    }
    if (spine) spine.rotation.set(leanRad * 0.35, 0, 0);
    if (chest) chest.rotation.set(leanRad * 0.25, 0, 0);
    if (neck) neck.rotation.set(-leanRad * 0.45, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * dipBarX, dipBarY + 0.015, 0.18),
        new THREE.Vector3(s * 0.32, 0.25, -0.92),
        'neutral',
      );
      const hipW = worldPos(`${side}UpperLeg`);
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * 0.09, Math.max(0.24, hipW.y - 0.65), -0.18),
        new THREE.Vector3(s * 0.08, 0.15, 0.98),
        0.75,
        s * 0.05,
      );
    }
    out.kind = 'dip';
    out.dipBarsPos = [0, dipBarY, 0];
    return out;
  }

  // ── 4) Тяга верхнего блока (lat_pulldown_chest) — сидя, трос к перекладине ──
  if (slug === 'lat_pulldown_chest') {
    const hipY = 0.5;
    const lean = degToRad(10 + 8 * bell);
    // Машина развёрнута на Math.PI: сиденье z≈-0.53, башня и ролик впереди (+Z).
    if (hips) {
      hips.position.set(0, hipY, -0.52);
      hips.rotation.set(-lean * 0.45, 0, 0);
    }
    if (spine) spine.rotation.set(-lean * 0.35, 0, 0);
    if (chest) chest.rotation.set(-lean * 0.2, 0, 0);
    if (neck) neck.rotation.set(lean * 0.55, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * 0.15, 0.068, -0.06),
        new THREE.Vector3(s * 0.1, 0.45, 0.88),
        0,
        s * 0.1,
      );
    }
    const ms = midShoulders();
    const barY = ms.y + 0.52 - 0.36 * bell;
    const barZ = ms.z + 0.1 + 0.08 * (1 - bell);
    const gripX = gripFor(0.42);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, barY - 0.025, barZ),
        new THREE.Vector3(s * 0.72, -0.45, -0.35),
        'pronated',
      );
    }
    const pulleyY = 2.18;
    const pulleyZ = -0.57;
    out.kind = 'machine';
    out.machineNode = 'equip_lat_pulldown';
    out.latBarPos = [0, barY, barZ];
    out.cableLines = [{ from: [0, pulleyY, pulleyZ], to: [0, barY, barZ] }];
    return out;
  }

  // ── 5) Разгибание ног в тренажёре (leg_extension_machine) — сидя ──
  if (slug === 'leg_extension_machine') {
    if (hips) {
      hips.position.set(0, 0.58, -0.22);
      hips.rotation.set(-0.12, 0, 0);
    }
    if (spine) spine.rotation.set(-0.04, 0, 0);
    if (chest) chest.rotation.set(-0.02, 0, 0);
    if (neck) neck.rotation.set(0.14, 0, 0);
    root.updateMatrixWorld(true);
    const extRad = degToRad(88 + 84 * bell); // 88° согнуты → 172° выпрямлены
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      const hipW = worldPos(`${side}UpperLeg`);
      const kneeW = new THREE.Vector3(s * 0.13, hipW.y + 0.01, hipW.z + 0.4);
      const shinLen = 0.41;
      const angleFromHoriz = Math.PI - extRad; // 0 = горизонтально вперёд, ~92° = вниз
      const ankleW = new THREE.Vector3(
        kneeW.x,
        kneeW.y - Math.sin(angleFromHoriz) * shinLen,
        kneeW.z + Math.cos(angleFromHoriz) * shinLen,
      );
      solveLegIK(bones, side, ankleW, new THREE.Vector3(s * 0.05, 0.85, 0.52), -0.35 + 0.35 * bell, s * 0.04);
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * 0.28, 0.52, -0.08),
        new THREE.Vector3(s * 0.7, -0.5, -0.4),
        'neutral',
      );
    }
    out.kind = 'machine';
    out.machineNode = 'equip_leg_extension';
    return out;
  }

  // ── 6) Сгибание ног сидя (leg_curl_seated) ──
  if (slug === 'leg_curl_seated') {
    if (hips) {
      hips.position.set(0, 0.55, -0.2);
      hips.rotation.set(-0.08, 0, 0);
    }
    if (spine) spine.rotation.set(-0.02, 0, 0);
    if (neck) neck.rotation.set(0.1, 0, 0);
    root.updateMatrixWorld(true);
    const kneeFlex = degToRad(168 - 95 * bell); // 168° выпрямлены → 73° согнуты под себя
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      const hipW = worldPos(`${side}UpperLeg`);
      const kneeW = new THREE.Vector3(s * 0.13, hipW.y + 0.01, hipW.z + 0.42);
      const shinLen = 0.41;
      const downAng = Math.PI - kneeFlex;
      const ankleW = new THREE.Vector3(
        kneeW.x,
        kneeW.y - Math.sin(downAng) * shinLen,
        kneeW.z + Math.cos(downAng) * shinLen,
      );
      solveLegIK(bones, side, ankleW, new THREE.Vector3(s * 0.05, 0.9, 0.4), 0.15, s * 0.04);
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * 0.26, 0.62, 0.16),
        new THREE.Vector3(s * 0.65, -0.55, -0.45),
        'neutral',
      );
    }
    out.kind = 'machine';
    out.machineNode = 'equip_seated_leg_curl';
    return out;
  }

  // ── 7) Сгибание ног лёжа на животе (leg_curl_lying) — пронированное положение, голова -Z ──
  if (slug === 'leg_curl_lying') {
    if (hips) {
      // prone pad: z -0.56..0.434, y 0.427..0.647, head -Z; roller pad y 0.406..0.530, z 0.704..0.828
      hips.position.set(0, 0.65, 0.02);
      hips.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.1, Math.PI, 0, 'YXZ'));
    }
    if (spine) spine.rotation.set(0.08, 0, 0);
    if (neck) neck.rotation.set(0.24, 0, 0);
    root.updateMatrixWorld(true);
    const curlRad = degToRad(168 - 106 * bell); // 168° почти прямые → 62° пятки к ягодицам
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      const hipW = worldPos(`${side}UpperLeg`);
      const kneeW = new THREE.Vector3(s * 0.13, hipW.y - 0.05, hipW.z + 0.42);
      const shinLen = 0.41;
      const lift = Math.PI - curlRad;
      const ankleW = new THREE.Vector3(kneeW.x, kneeW.y + Math.sin(lift) * shinLen, kneeW.z + Math.cos(lift) * shinLen);
      solveLegIK(bones, side, ankleW, new THREE.Vector3(s * 0.04, -0.95, -0.18), -Math.PI * 0.5, s * 0.03);
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * 0.28, 0.5, -0.58),
        new THREE.Vector3(s * 0.72, -0.45, 0.2),
        'neutral',
      );
    }
    out.kind = 'machine';
    out.machineNode = 'equip_lying_leg_curl';
    return out;
  }

  // ── 8) Болгарский сплит-присед с гантелями (bulgarian_split_squat_dumbbell) ──
  if (slug === 'bulgarian_split_squat_dumbbell') {
    const hipDrop = 0.28 * bell;
    const leanRad = degToRad(10 + 12 * bell);
    if (hips) {
      hips.position.set(0, restHipsY - 0.04 - hipDrop, 0.08 * bell);
      hips.rotation.set(leanRad * 0.25, 0, 0);
    }
    if (spine) spine.rotation.set(leanRad * 0.4, 0, 0);
    if (chest) chest.rotation.set(leanRad * 0.35, 0, 0);
    if (neck) neck.rotation.set(-leanRad * 0.65, 0, 0);
    root.updateMatrixWorld(true);
    // Левая (передняя) нога опорная впереди; правая на подставке equip_split_squat_stand (y=0.427, z≈-0.426).
    solveLegIK(
      bones,
      'Left',
      new THREE.Vector3(-0.12, 0.068 + heelM, 0.34),
      new THREE.Vector3(-0.08, 0.18, 0.98),
      0,
      -0.08,
    );
    solveLegIK(bones, 'Right', new THREE.Vector3(0.14, 0.49, -0.43), new THREE.Vector3(0.06, -0.45, 0.89), 0.75, 0.06);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      const shW = worldPos(`${side}UpperArm`);
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * 0.25, shW.y - 0.48, shW.z + 0.08),
        new THREE.Vector3(s * 0.55, -0.35, -0.75),
        'dumbbell',
      );
    }
    out.kind = 'dumbbell';
    out.showDumbbells = true;
    out.dumbbellRotMode = 'hang';
    out.benchKind = 'rear_elevated';
    out.benchOffsetZ = 0;
    return out;
  }

  // ── 9) Разводка гантелей в стороны (dumbbell_lateral_raise) — фронтальная абдукция ──
  if (slug === 'dumbbell_lateral_raise') {
    const raise = smoothT(phase / 100); // 0% внизу -> 100% вверху на уровне плеч
    const abRad = degToRad(12 + 76 * raise);
    if (hips) hips.position.set(0, restHipsY, 0);
    if (spine) spine.rotation.set(0.04, 0, 0);
    if (chest) chest.rotation.set(0.03, 0, 0);
    if (neck) neck.rotation.set(-0.04, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * stanceX, 0.068, 0.02),
        new THREE.Vector3(s * 0.1, 0.1, 0.99),
        0,
        s * flareRad,
      );
      const shW = worldPos(`${side}UpperArm`);
      const reach = 0.5;
      const target = new THREE.Vector3(
        shW.x + s * Math.sin(abRad) * reach,
        shW.y - Math.cos(abRad) * reach,
        shW.z + 0.08 * raise,
      );
      solveArmIK(bones, side, s, target, new THREE.Vector3(0, -0.45, -0.88), 'dumbbell');
    }
    out.kind = 'dumbbell';
    out.showDumbbells = true;
    out.dumbbellRotMode = 'lateral';
    return out;
  }

  // ── 10) Отведение руки в кроссовере (cable_lateral_raise_lower_wrist) ──
  if (slug === 'cable_lateral_raise_lower_wrist') {
    const raise = smoothT(phase / 100);
    const abRad = degToRad(12 + 78 * raise);
    if (hips) hips.position.set(0, restHipsY, 0);
    if (spine) spine.rotation.set(0.03, 0, -0.05 * raise);
    if (neck) neck.rotation.set(-0.03, 0, 0.05 * raise);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * stanceX, 0.068, 0.02),
        new THREE.Vector3(s * 0.1, 0.1, 0.99),
        0,
        s * flareRad,
      );
    }
    // Левая рука на поясе/опоре, правая отводится вбок с тросом от нижнего ролика слева.
    const lSh = worldPos('LeftUpperArm');
    solveArmIK(
      bones,
      'Left',
      -1,
      new THREE.Vector3(lSh.x - 0.14, lSh.y - 0.44, lSh.z + 0.08),
      new THREE.Vector3(-0.7, -0.35, -0.6),
      'open',
    );
    const rSh = worldPos('RightUpperArm');
    const targetR = new THREE.Vector3(
      rSh.x + Math.sin(abRad) * 0.5,
      rSh.y - Math.cos(abRad) * 0.5,
      rSh.z + 0.06 * raise,
    );
    const rightWrist = solveArmIK(bones, 'Right', 1, targetR, new THREE.Vector3(0, -0.45, -0.88), 'neutral');
    const pulleyX = ctx.pulleyOriginCm ? clampNum(ctx.pulleyOriginCm.x / 100, -1.25, -0.55) : -0.82;
    const pulleyY = ctx.pulleyOriginCm ? clampNum(ctx.pulleyOriginCm.y / 100, 0.12, 0.85) : 0.28;
    const anchor: [number, number, number] = [pulleyX, pulleyY, 0.08];
    const handEnd: [number, number, number] = rightWrist
      ? [rightWrist.x, rightWrist.y, rightWrist.z]
      : [targetR.x, targetR.y, targetR.z];
    out.kind = 'cable';
    out.showCableStack = true;
    // rotY=+PI/2 смещает лицевую грань ролика (local z=+0.339) на +X=+0.339 от центра колонны.
    out.cableStackPos = [pulleyX - 0.34, 0, 0.08];
    out.cableStackRotY = Math.PI / 2;
    out.cableLines = [{ from: anchor, to: handEnd }];
    return out;
  }

  // ── 11) Разгибание на трицепс в блоке (triceps_pushdown_cable) ──
  if (slug === 'triceps_pushdown_cable') {
    const push = smoothT(phase / 100); // 0% согнуты 95° -> 100% выпрямлены ~170°
    const elbowFlex = degToRad(95 + 75 * push);
    if (hips) {
      hips.position.set(0, restHipsY, 0);
      hips.rotation.set(0.08, 0, 0);
    }
    if (spine) spine.rotation.set(0.06, 0, 0);
    if (chest) chest.rotation.set(0.04, 0, 0);
    if (neck) neck.rotation.set(-0.14, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * stanceX, 0.068, side === 'Left' ? -0.04 : 0.08),
        new THREE.Vector3(s * 0.08, 0.1, 0.99),
        0,
        s * flareRad,
      );
      const shW = worldPos(`${side}UpperArm`);
      const elbowW = new THREE.Vector3(shW.x + s * 0.02, shW.y - 0.27, shW.z + 0.06);
      const foreLen = 0.25;
      const targetW = new THREE.Vector3(
        s * 0.13,
        elbowW.y + Math.cos(elbowFlex) * foreLen,
        elbowW.z + Math.sin(elbowFlex) * foreLen,
      );
      solveArmIK(bones, side, s, targetW, new THREE.Vector3(s * 0.35, -0.35, -0.86), 'pronated');
    }
    const lh = worldPos('LeftHand');
    const rh = worldPos('RightHand');
    const midGrip: [number, number, number] = [(lh.x + rh.x) * 0.5, (lh.y + rh.y) * 0.5, (lh.z + rh.z) * 0.5];
    // rotY=PI переводит корпус верхнего ролика (local z=+0.339, y≈2.25) в z = 1.20 - 0.339 ≈ 0.86.
    const stackZ = 1.2;
    const pulleyZ = 0.86;
    const pulleyY = 2.25;
    out.kind = 'cable';
    out.showCableStack = true;
    out.cableStackPos = [0, 0, stackZ];
    out.cableStackRotY = Math.PI;
    out.cableLines = [{ from: [0, pulleyY, pulleyZ], to: midGrip }];
    return out;
  }

  // ── 12) Подъём штанги на бицепс стоя (barbell_curl_standing) ──
  if (slug === 'barbell_curl_standing') {
    const curl = smoothT(phase / 100); // 0% внизу -> 100% вверху
    const elbowFlexRad = degToRad(168 - 122 * curl); // 168° вниз -> 46° пик
    if (hips) hips.position.set(0, restHipsY, 0);
    if (spine) spine.rotation.set(0.02 - 0.04 * curl, 0, 0);
    if (neck) neck.rotation.set(-0.02, 0, 0);
    root.updateMatrixWorld(true);
    const gripX = gripFor(0.28);
    let midY = 0.9;
    let midZ = 0.12;
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * stanceX, 0.068, 0.02),
        new THREE.Vector3(s * 0.08, 0.1, 0.99),
        0,
        s * flareRad,
      );
      const shW = worldPos(`${side}UpperArm`);
      const elbowW = new THREE.Vector3(shW.x + s * 0.015, shW.y - 0.27, shW.z + 0.04 + 0.05 * curl);
      const foreLen = 0.25;
      const fromDown = Math.PI - elbowFlexRad;
      const targetW = new THREE.Vector3(
        s * gripX,
        elbowW.y - Math.cos(fromDown) * foreLen,
        elbowW.z + Math.sin(fromDown) * foreLen,
      );
      solveArmIK(bones, side, s, targetW, new THREE.Vector3(s * 0.18, -0.35, -0.92), 'supinated');
      midY = targetW.y;
      midZ = targetW.z;
    }
    out.kind = 'barbell';
    out.barPos = [0, midY, midZ + 0.015];
    return out;
  }

  // ── 13) Тяга штанги в наклоне (barbell_row_bent_over) ──
  if (slug === 'barbell_row_bent_over') {
    const leanRad = degToRad(52 + 5 * bell);
    if (hips) {
      hips.position.set(0, restHipsY - 0.09, -0.08);
      hips.rotation.set(leanRad * 0.22, 0, 0);
    }
    if (spine) spine.rotation.set(leanRad * 0.42, 0, 0);
    if (chest) chest.rotation.set(leanRad * 0.36, 0, 0);
    if (neck) neck.rotation.set(-leanRad * 0.72, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * stanceX, 0.068, 0.02),
        new THREE.Vector3(s * 0.1, 0.15, 0.98),
        0,
        s * flareRad,
      );
    }
    const ms = midShoulders();
    const barY = ms.y - 0.48 + 0.3 * bell;
    const barZ = ms.z + 0.05 - 0.12 * bell;
    const gripX = gripFor(0.36);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, barY, barZ),
        new THREE.Vector3(s * 0.42, 0.55, -0.72),
        'pronated',
      );
    }
    out.kind = 'barbell';
    out.barPos = [0, barY - 0.015, barZ];
    return out;
  }

  // ── 14) Жим стоя / швунг жимовой (overhead_press_standing, push_press) ──
  if (slug === 'overhead_press_standing' || slug === 'push_press') {
    const isPushPress = slug === 'push_press';
    // 0% = rack, 25% = dip (для push_press), 60–100% = overhead lockout!
    const dip = isPushPress ? Math.sin(clampNum(phase / 42, 0, 1) * Math.PI) * 0.12 : 0;
    const pressT = isPushPress
      ? smoothT((phase - 28) / 52)
      : phase <= 50
        ? smoothT(phase / 50)
        : 1 - smoothT((phase - 50) / 50) * 0.0;
    const lean = degToRad(isPushPress ? 6 * (1 - pressT) : 4 + 4 * pressT);
    const hipY = restHipsY - dip;
    if (hips) {
      hips.position.set(0, hipY, -0.02 * dip);
      hips.rotation.set(lean * 0.15, 0, 0);
    }
    if (spine) spine.rotation.set(lean * 0.35 - 0.04 * pressT, 0, 0);
    if (chest) chest.rotation.set(lean * 0.25 - 0.05 * pressT, 0, 0);
    if (neck) neck.rotation.set(-0.08 * (1 - pressT), 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * stanceX, 0.068 + heelM, 0.02),
        new THREE.Vector3(s * 0.12, 0.15, 0.98),
        0,
        s * flareRad,
      );
    }
    const ms = midShoulders();
    const rackY = ms.y + 0.05;
    const lockY = ms.y + 0.49;
    const barY = rackY + (lockY - rackY) * pressT;
    const barZ = ms.z + 0.12 * (1 - pressT) + 0.015 * pressT;
    const gripX = gripFor(0.32);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, barY - 0.02, barZ),
        new THREE.Vector3(s * 0.36, -0.42, 0.84 * (1 - pressT) + 0.25 * pressT),
        'barbell',
      );
    }
    out.kind = 'barbell';
    out.barPos = [0, barY, barZ];
    return out;
  }

  // ── 15) Разножка — толчок (split_jerk) ──
  if (slug === 'split_jerk') {
    const dip = phase <= 30 ? smoothT(phase / 25) * 0.14 : 0;
    const splitT =
      phase <= 30 ? 0 : phase <= 62 ? smoothT((phase - 30) / 28) : phase <= 85 ? 1 : 1 - smoothT((phase - 85) / 15);
    const pressT = phase <= 25 ? 0 : smoothT((phase - 25) / 32);
    const hipY = restHipsY - dip - 0.16 * splitT;
    if (hips) {
      hips.position.set(0, hipY, 0.02 * splitT);
      hips.rotation.set(0.05 * (1 - pressT), 0, 0);
    }
    if (spine) spine.rotation.set(0.02, 0, 0);
    if (neck) neck.rotation.set(-0.04, 0, 0);
    root.updateMatrixWorld(true);
    // Ножницы: левая стопа вперёд (+0.38м), правая назад (-0.40м, пятка приподнята).
    solveLegIK(
      bones,
      'Left',
      new THREE.Vector3(-0.12, 0.068 + heelM, 0.02 + 0.36 * splitT),
      new THREE.Vector3(-0.06, 0.14, 0.99),
      0,
      -0.06,
    );
    solveLegIK(
      bones,
      'Right',
      new THREE.Vector3(0.12, 0.068 + 0.08 * splitT, 0.02 - 0.42 * splitT),
      new THREE.Vector3(0.06, 0.12, 0.99),
      0.55 * splitT,
      0.06,
    );
    const ms = midShoulders();
    const barY = ms.y + 0.04 + 0.45 * pressT;
    const barZ = ms.z + 0.1 * (1 - pressT) - 0.02 * pressT;
    const gripX = gripFor(0.36);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, barY - 0.02, barZ),
        new THREE.Vector3(s * 0.25, -0.35, 0.9 * (1 - pressT) - 0.2 * pressT),
        'barbell',
      );
    }
    out.kind = 'barbell';
    out.barPos = [0, barY, barZ];
    return out;
  }

  // ── 16) Тяжёлая атлетика: рывок / взятие / тяги рывковая и толчковая ──
  if (slug === 'snatch' || slug === 'clean' || slug === 'snatch_pull' || slug === 'clean_pull') {
    const isSnatch = slug === 'snatch' || slug === 'snatch_pull';
    const isPullOnly = slug.endsWith('_pull');
    const gripX = gripFor(isSnatch ? 0.44 : 0.3);
    const footX = isSnatch ? 0.2 : 0.17;
    // Этапы: 0% старт с пола → 42% подрыв → 72% подсед/подхват → 100% локаут.
    const pullT = clampNum(phase / 45, 0, 1);
    const catchT = isPullOnly ? 0 : smoothT((phase - 45) / 26);
    const standT = isPullOnly ? 0 : smoothT((phase - 72) / 28);
    let hipsY: number;
    let trunkLeanDeg: number;
    let barY: number;
    let barZ: number;
    if (phase <= 45) {
      hipsY = 0.54 + 0.42 * smoothT(pullT);
      trunkLeanDeg = 58 - 54 * smoothT(pullT);
      barY = 0.23 + (isSnatch ? 0.72 : 0.68) * smoothT(pullT);
      barZ = 0.22 - 0.06 * smoothT(pullT);
    } else if (isPullOnly) {
      const peak = smoothT((phase - 45) / 30);
      const relax = smoothT((phase - 75) / 25);
      hipsY = 0.96 + 0.04 * (peak - relax);
      trunkLeanDeg = 4 - 10 * peak + 10 * relax;
      barY = (isSnatch ? 0.95 : 0.91) + 0.38 * (peak - relax);
      barZ = 0.16;
    } else if (phase <= 72) {
      hipsY = 0.96 - 0.44 * catchT;
      trunkLeanDeg = 4 + (isSnatch ? 18 : 20) * catchT;
      barY = isSnatch ? 0.95 + 0.48 * catchT : 0.91 + 0.04 * catchT;
      barZ = isSnatch ? 0.16 - 0.14 * catchT : 0.16 + 0.02 * catchT;
    } else {
      hipsY = 0.52 + 0.43 * standT;
      trunkLeanDeg = (isSnatch ? 22 : 24) * (1 - standT) + 4 * standT;
      barY = isSnatch ? 1.43 + 0.49 * standT : 0.95 + 0.52 * standT;
      barZ = isSnatch ? 0.02 : 0.14;
    }
    const leanRad = degToRad(trunkLeanDeg);
    if (hips) {
      hips.position.set(0, hipsY, -0.08 * (1 - smoothT(pullT)));
      hips.rotation.set(leanRad * 0.18, 0, 0);
    }
    if (spine) spine.rotation.set(leanRad * 0.44, 0, 0);
    if (chest) chest.rotation.set(leanRad * 0.38, 0, 0);
    if (neck) neck.rotation.set(-leanRad * 0.72, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * footX, 0.068 + heelM, 0.03),
        new THREE.Vector3(s * 0.24, 0.2, 0.96),
        0,
        s * 0.28,
      );
    }
    const ms = midShoulders();
    const clampedBarY =
      phase > 45 && !isPullOnly && isSnatch
        ? Math.min(barY, ms.y + 0.49)
        : phase > 45 && !isPullOnly
          ? Math.min(barY, ms.y + 0.06)
          : Math.max(0.22, Math.min(barY, ms.y + 0.45));
    const poleDir = (sideSign: number) =>
      phase > 45 && !isPullOnly && !isSnatch
        ? new THREE.Vector3(sideSign * 0.15, -0.25, 0.95)
        : isPullOnly
          ? new THREE.Vector3(sideSign * 0.65, 0.55, -0.5)
          : new THREE.Vector3(sideSign * 0.45, -0.35, -0.78);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(bones, side, s, new THREE.Vector3(s * gripX, clampedBarY - 0.015, barZ), poleDir(s), 'barbell');
    }
    out.kind = 'barbell';
    out.barPos = [0, clampedBarY, barZ];
    return out;
  }

  // ── 17) Становая тяга (conventional, sumo, RDL, deficit, block pull) ──
  if (
    slug === 'conventional_deadlift' ||
    slug === 'sumo_deadlift' ||
    slug === 'romanian_deadlift' ||
    slug === 'deficit_deadlift' ||
    slug === 'block_pull_deadlift' ||
    ctx.exercisePattern === 'hinge'
  ) {
    const isSumo = slug === 'sumo_deadlift';
    const isDeficit = slug === 'deficit_deadlift';
    const isBlock = slug === 'block_pull_deadlift';
    const isRdl = slug === 'romanian_deadlift';
    const elevY = isDeficit ? 0.07 : 0;
    const trunkLean = degToRad(frame.pose.angles.trunkFromVerticalDeg);
    const footX = isSumo ? 0.36 : stanceX;
    const footFlare = isSumo ? degToRad(36) : flareRad;
    if (hips) {
      hips.position.set(0, restHipsY + (p.hip.y - 0.95) + elevY, p.hip.x);
      hips.rotation.set(trunkLean * 0.16, 0, 0);
    }
    if (spine) spine.rotation.set(trunkLean * 0.44, 0, 0);
    if (chest) chest.rotation.set(trunkLean * 0.4, 0, 0);
    if (neck) neck.rotation.set(-trunkLean * 0.65, 0, 0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      const pole = isSumo ? new THREE.Vector3(s * 0.68, 0.22, 0.7) : new THREE.Vector3(s * 0.16, 0.18, 0.97);
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * footX, 0.068 + elevY + heelM, p.ankle.x + 0.02),
        pole,
        0,
        s * footFlare,
      );
    }
    const ms = midShoulders();
    const bottomBarY = isBlock ? 0.425 : isRdl ? 0.46 : 0.225;
    const barY = Math.max(bottomBarY, Math.min(ms.y - 0.48, p.bar.y));
    const barZ = ms.z + 0.06;
    const gripX = isSumo ? gripFor(0.22) : gripFor(0.29);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, barY, barZ),
        new THREE.Vector3(s * 0.2, 0.1, -0.97),
        'barbell',
      );
    }
    out.kind = 'barbell';
    out.barPos = [0, barY - 0.015, barZ];
    out.plateUnderFeet = isDeficit;
    out.deficitHeightM = 0.07;
    out.blocksUnderBar = isBlock;
    out.blockHeightM = 0.2;
    return out;
  }

  // ── 18) Приседания (high-bar, low-bar, paused, front squat) и общий fallback ──
  const trunkLean = degToRad(frame.pose.angles.trunkFromVerticalDeg);
  const hipY = p.hip.y;
  if (hips) {
    hips.position.set(0, restHipsY + (hipY - 0.95), p.hip.x);
    hips.rotation.set(trunkLean * 0.15, 0, 0);
  }
  if (spine) spine.rotation.set(trunkLean * 0.45, 0, 0);
  if (chest) chest.rotation.set(trunkLean * 0.4, 0, 0);
  if (neck) neck.rotation.set(-trunkLean * 0.55, 0, 0);
  root.updateMatrixWorld(true);

  const footX = stanceFootHalfX(ctx.stanceWidth, 0.16);
  const thighAngle = Math.atan2(p.knee.x - p.hip.x, p.hip.y - p.knee.y);
  const shankAngle = Math.atan2(p.ankle.x - p.knee.x, p.knee.y - p.ankle.y);
  for (const side of ['Left', 'Right'] as const) {
    const s = side === 'Left' ? -1 : 1;
    if (ctx.stanceWidth || ctx.footFlareDeg !== undefined || heelM > 0) {
      solveLegIK(
        bones,
        side,
        new THREE.Vector3(s * footX, 0.068 + heelM, p.ankle.x + 0.02),
        new THREE.Vector3(s * 0.34, 0.18, 0.92),
        0,
        s * flareRad,
      );
    } else {
      const upperLeg = bones[`${side}UpperLeg`];
      if (upperLeg) upperLeg.rotation.x = -thighAngle - trunkLean * 0.15;
      const lowerLeg = bones[`${side}LowerLeg`];
      if (lowerLeg) lowerLeg.rotation.x = thighAngle - shankAngle;
      const foot = bones[`${side}Foot`];
      if (foot) foot.rotation.x = shankAngle;
    }
  }

  const isRackHold = Math.hypot(p.bar.x - p.shoulder.x, p.bar.y - p.shoulder.y) < 0.28;
  const isFrontRack = slug === 'front_squat';
  const isLowBar = slug === 'barbell_back_squat_low_bar';
  const perpForward = (p.bar.x - p.shoulder.x) * Math.cos(trunkLean) - (p.bar.y - p.shoulder.y) * Math.sin(trunkLean);
  const frontFlag = isFrontRack || (!isLowBar && perpForward > 0.05);
  if (isRackHold || slug.includes('squat')) {
    const ms = midShoulders();
    const barPos: [number, number, number] = frontFlag
      ? [0, ms.y + 0.02, ms.z + 0.095]
      : isLowBar
        ? [0, ms.y + 0.005, ms.z - 0.11]
        : [0, ms.y + 0.045, ms.z - 0.085];
    const gripX = gripFor(frontFlag ? 0.3 : isLowBar ? 0.42 : 0.36);
    for (const side of ['Left', 'Right'] as const) {
      const s = side === 'Left' ? -1 : 1;
      const pole = frontFlag
        ? new THREE.Vector3(s * 0.12, -0.3, 0.94).normalize()
        : new THREE.Vector3(s * 0.32, -0.84, -0.44).normalize();
      solveArmIK(
        bones,
        side,
        s,
        new THREE.Vector3(s * gripX, barPos[1] - 0.045, barPos[2] + (frontFlag ? 0.015 : -0.02)),
        pole,
        'barbell',
      );
    }
    out.kind = 'barbell';
    out.barPos = barPos;
    return out;
  }

  for (const side of ['Left', 'Right'] as const) {
    const armAngle = Math.atan2(p.elbow.x - p.shoulder.x, p.shoulder.y - p.elbow.y);
    const forearmAngle = Math.atan2(p.wrist.x - p.elbow.x, p.elbow.y - p.wrist.y);
    const upperArm = bones[`${side}UpperArm`];
    const forearm = bones[`${side}Forearm`];
    if (upperArm) upperArm.rotation.x = -armAngle - trunkLean;
    if (forearm) forearm.rotation.x = armAngle - forearmAngle;
  }
  out.kind = 'barbell';
  out.barPos = [0, p.bar.y, p.bar.x];
  return out;
}

const KNOWN_EQUIPMENT_NODES = [
  'equip_barbell',
  'equip_plate_450',
  'equip_dumbbell',
  'equip_bench_pad',
  'equip_incline_bench',
  'equip_cable_stack',
  'equip_plyo_platform',
  'equip_lat_pulldown',
  'equip_leg_extension',
  'equip_seated_leg_curl',
  'equip_lying_leg_curl',
  'equip_pullup_rig',
  'equip_dip_station',
  'equip_pull_blocks',
  'equip_board_press_pad',
  'equip_deficit_platform',
  'equip_split_squat_stand',
] as const;

function longestAxis(size: THREE.Vector3): 'x' | 'y' | 'z' {
  if (size.x >= size.y && size.x >= size.z) return 'x';
  if (size.y >= size.x && size.y >= size.z) return 'y';
  return 'z';
}

function measureObjectLocal(obj: THREE.Object3D): {
  size: THREE.Vector3;
  min: THREE.Vector3;
  max: THREE.Vector3;
  center: THREE.Vector3;
} {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }
  return { size, min: box.min.clone(), max: box.max.clone(), center };
}

function addCableLine3D(group: THREE.Group, from: [number, number, number], to: [number, number, number]): void {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const geom = new THREE.BufferGeometry().setFromPoints([a, b]);
  const steelMat = new THREE.LineBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.96 });
  const line = new THREE.Line(geom, steelMat);
  group.add(line);
  // Лёгкая подсветка-маркер троса для читаемости на тёмном blueprint-фоне.
  const glowGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(from[0] + 0.004, from[1], from[2]),
    new THREE.Vector3(to[0] + 0.004, to[1], to[2]),
  ]);
  const glowMat = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45 });
  group.add(new THREE.Line(glowGeom, glowMat));
  // Ролик/точка крепления троса.
  const dot = new THREE.Mesh(
    new THREE.RingGeometry(0.012, 0.022, 16),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide }),
  );
  dot.position.set(from[0], from[1], from[2]);
  dot.rotation.y = Math.PI / 2;
  group.add(dot);
}

function mountEquipmentForTargets(
  state: SceneRefs,
  root: THREE.Object3D,
  targets: PoseEquipmentTargets,
  renderMode: RenderMode3D,
): void {
  const showEq = renderMode === 'MUSCLES_3D_PBR' || renderMode === 'COMBINED_3D_FORCES';
  disposeChildren(state.cableGroup);
  if (state.equipmentRoot) state.equipmentRoot.visible = showEq;
  if (!showEq) {
    if (state.dumbbellLeft) state.dumbbellLeft.visible = false;
    if (state.dumbbellRight) state.dumbbellRight.visible = false;
    return;
  }
  // Сначала скрываем все узлы атласа.
  for (const entry of state.equipNodes.values()) {
    entry.obj.traverse((o) => {
      o.visible = false;
    });
  }
  if (state.barbellPlatesGroup) state.barbellPlatesGroup.visible = false;
  if (state.dumbbellLeft) state.dumbbellLeft.visible = false;
  if (state.dumbbellRight) state.dumbbellRight.visible = false;

  const showNode = (name: string, x: number, groundY: number, z: number, rotY = 0, scaleY = 1): EquipEntry | null => {
    const entry = state.equipNodes.get(name);
    if (!entry) return null;
    entry.obj.traverse((o) => {
      o.visible = true;
    });
    entry.obj.rotation.set(entry.baseRot.x, rotY, entry.baseRot.z);
    entry.obj.scale.set(1, scaleY, 1);
    const scaledMinY = entry.min.y * scaleY;
    // Узлы equipment_atlas.glb выровнены по X=0 (центр сиденья/подушки/стойки) и y=0: не смещаем по bbox.center.x!
    entry.obj.position.set(x, groundY - scaledMinY, z);
    return entry;
  };

  // Штанга + диски (если в bar еще нет запечённых дисков).
  if (targets.barPos && state.barbell) {
    const bar = state.barbell;
    bar.traverse((o) => {
      o.visible = true;
    });
    bar.scale.set(1, 1, 1);
    bar.position.set(targets.barPos[0], targets.barPos[1], targets.barPos[2]);
    if (state.barbellAxis === 'y') bar.rotation.set(0, 0, Math.PI / 2);
    else if (state.barbellAxis === 'z') bar.rotation.set(0, Math.PI / 2, 0);
    else bar.rotation.set(0, 0, 0);
    if (state.barbellPlatesGroup) {
      state.barbellPlatesGroup.position.set(targets.barPos[0], targets.barPos[1], targets.barPos[2]);
      state.barbellPlatesGroup.visible = !state.barbellHasPlates;
    }
  }

  // Скамья (горизонтальная / наклонная / с доски / подставка задней ноги для болгарских приседов).
  if (targets.benchKind === 'incline' && state.equipNodes.has('equip_incline_bench')) {
    showNode('equip_incline_bench', 0, 0, targets.benchOffsetZ, 0, 1);
  } else if (targets.benchKind === 'rear_elevated' && state.equipNodes.has('equip_split_squat_stand')) {
    showNode('equip_split_squat_stand', 0, 0, targets.benchOffsetZ, 0, 1);
  } else if (targets.benchKind === 'flat' || targets.benchKind === 'board' || targets.benchKind === 'rear_elevated') {
    showNode('equip_bench_pad', 0, 0, targets.benchOffsetZ, 0, 1);
  } else if (targets.benchKind === 'incline') {
    showNode('equip_bench_pad', 0, 0, targets.benchOffsetZ, 0, 1);
  }
  if (targets.boardPos && state.equipNodes.has('equip_board_press_pad')) {
    const board = state.equipNodes.get('equip_board_press_pad')!;
    board.obj.traverse((o) => {
      o.visible = true;
    });
    board.obj.position.set(targets.boardPos[0], targets.boardPos[1] - board.min.y, targets.boardPos[2]);
  }

  // Платформа для дефицитной тяги (7 см коврик) / блоки для тяги с плинтов (20 см).
  if (targets.plateUnderFeet) {
    if (state.equipNodes.has('equip_deficit_platform')) {
      showNode('equip_deficit_platform', 0, 0, 0.02, 0, 1);
    } else {
      const plat = state.equipNodes.get('equip_plyo_platform');
      if (plat) {
        const targetH = Math.max(0.06, targets.deficitHeightM);
        const sy = plat.size.y > 0.01 ? targetH / plat.size.y : 1;
        showNode('equip_plyo_platform', 0, 0, 0.02, 0, sy);
      }
    }
  }
  if (targets.blocksUnderBar) {
    const blk = state.equipNodes.get('equip_pull_blocks');
    if (blk) showNode('equip_pull_blocks', 0, 0, targets.barPos ? targets.barPos[2] : 0.16, 0, 1);
  }

  // Парные гантели прямо в кистях (LeftHand / RightHand).
  if (targets.showDumbbells) {
    root.updateMatrixWorld(true);
    for (const [side, db] of [
      ['Left', state.dumbbellLeft],
      ['Right', state.dumbbellRight],
    ] as const) {
      if (!db) continue;
      const handObj = root.getObjectByName(`${side}Hand`);
      const fingerObj = root.getObjectByName(`${side}Fingers1`);
      if (!handObj) continue;
      const hp = new THREE.Vector3();
      handObj.getWorldPosition(hp);
      if (fingerObj) {
        const fp = new THREE.Vector3();
        fingerObj.getWorldPosition(fp);
        hp.lerp(fp, 0.55);
      }
      db.traverse((o) => {
        o.visible = true;
      });
      db.position.copy(hp);
      if (state.dumbbellAxis === 'x') db.rotation.set(0, Math.PI / 2, 0);
      else if (state.dumbbellAxis === 'y') db.rotation.set(Math.PI / 2, 0, 0);
      else db.rotation.set(0, 0, 0);
    }
  }

  // Блочная стойка + динамический стальной трос.
  if (targets.showCableStack) {
    showNode(
      'equip_cable_stack',
      targets.cableStackPos[0],
      targets.cableStackPos[1],
      targets.cableStackPos[2],
      targets.cableStackRotY,
      1,
    );
  }
  for (const cl of targets.cableLines) {
    addCableLine3D(state.cableGroup, cl.from, cl.to);
  }

  // Тренажёры (тяга верхнего блока, разгибание ног, сгибания ног сидя/лёжа).
  if (targets.machineNode) {
    const rotY = targets.machineNode === 'equip_lat_pulldown' ? Math.PI : 0;
    const entry = showNode(targets.machineNode, 0, 0, 0, rotY, 1);
    if (!entry && targets.machineNode === 'equip_lat_pulldown') {
      showNode('equip_cable_stack', 0, 0, 0.65, Math.PI, 1);
    }
  }
  if (targets.latBarPos && state.barbell) {
    state.barbell.traverse((o) => {
      o.visible = true;
    });
    state.barbell.position.set(targets.latBarPos[0], targets.latBarPos[1], targets.latBarPos[2]);
    if (state.barbellAxis === 'y') state.barbell.rotation.set(0, 0, Math.PI / 2);
    else state.barbell.rotation.set(0, 0, 0);
    state.barbell.scale.set(0.62, 0.62, 0.62);
  } else if (state.barbell) {
    state.barbell.scale.set(1, 1, 1);
  }

  // Турник / брусья.
  if (targets.pullBarPos) {
    showNode('equip_pullup_rig', targets.pullBarPos[0], 0, targets.pullBarPos[2], 0, 1);
  }
  if (targets.dipBarsPos) {
    showNode('equip_dip_station', targets.dipBarsPos[0], 0, targets.dipBarsPos[2], 0, 1);
  }
}

export const Biomechanics3DView: React.FC<Biomechanics3DViewProps> = ({
  simulation,
  equipment,
  renderMode,
  layerDepth,
  skinAlpha = 0.18,
  showForces,
  showTrajectory,
  showGhost,
  ghostSimulation,
  cameraPreset,
  trajectory,
  retarget,
  ghostRetarget = null,
  whatIfMuscleOverrides = null,
  exerciseSlug,
  exercisePattern,
  stanceWidth,
  loadSourceType,
  pulleyOriginCm,
  benchInclineDeg,
  onSelectBundle,
  selectedBundleId = null,
  height = 380,
  active = true,
  fullBodyFrame = null,
}) => {
  const { L } = useBiomechT();
  const containerRef = useRef<HTMLDivElement>(null);
  const refs = useRef<SceneRefs | null>(null);
  const [failed, setFailed] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [equipReady, setEquipReady] = useState(false);
  const [fps, setFps] = useState(0);
  const onSelectRef = useRef(onSelectBundle);
  onSelectRef.current = onSelectBundle;
  const frameRef = useRef(simulation);
  frameRef.current = simulation;
  const ghostFrameRef = useRef(ghostSimulation ?? null);
  ghostFrameRef.current = ghostSimulation ?? null;
  const poseCtxRef = useRef<PoseContext>({});
  poseCtxRef.current = {
    exerciseSlug,
    exercisePattern,
    stanceWidth: stanceWidth ?? equipment?.stanceWidth,
    loadSourceType: loadSourceType ?? simulation.loadSourceType,
    pulleyOriginCm,
    benchInclineDeg: benchInclineDeg ?? equipment?.benchInclineDeg,
    gripWidthCm: equipment?.gripWidthCm,
    heelElevationCm: equipment?.heelElevationCm,
    footFlareDeg: equipment?.footFlareDeg,
  };

  // ── Инициализация сцены (один раз) ──
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      setFailed(true);
      return;
    }
    let renderer: THREE.WebGLRenderer;
    let disposed = false;
    let cleanup = (): void => undefined;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      setFailed(true);
      return;
    }
    const w = container.clientWidth || 360;
    const h = container.clientHeight || height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    renderer.domElement.style.display = 'block';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b16');
    scene.fog = new THREE.Fog('#050b16', 6, 14);
    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
    } catch {
      /* IBL недоступен — останутся прямые источники */
    }
    const hemi = new THREE.HemisphereLight('#9db4d6', '#050b16', 0.65);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#ffffff', 1.4);
    key.position.set(2.5, 4, 3.5);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#38bdf8', 0.55);
    fill.position.set(-2.5, 1.5, 1.5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#f59e0b', 0.35);
    rim.position.set(0, 2, -3);
    scene.add(rim);

    // Координатная сетка пола: 100 мм (крупная) и 50 мм (тонкая) в см; холоднее и темнее под blueprint-фон.
    const gridMajor = new THREE.GridHelper(6, 30, '#1b2a44', '#0d1729');
    gridMajor.position.y = 0;
    scene.add(gridMajor);
    const gridMinor = new THREE.GridHelper(6, 60, '#0a1220', '#08101c');
    gridMinor.position.y = 0.001;
    (gridMinor.material as THREE.Material).transparent = true;
    (gridMinor.material as THREE.Material).opacity = 0.5;
    scene.add(gridMinor);
    const axes = new THREE.AxesHelper(0.24);
    axes.position.set(-1.2, 0.005, 1.2);
    scene.add(axes);

    const camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 40);
    camera.position.set(-3.2, 1.05, 0.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.98, 0);
    controls.minDistance = 0.9;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.update();

    const root = new THREE.Group();
    scene.add(root);
    const forceGroup = new THREE.Group();
    scene.add(forceGroup);
    const cableGroup = new THREE.Group();
    scene.add(cableGroup);

    const state: SceneRefs = {
      renderer,
      scene,
      camera,
      controls,
      root,
      muscles: new Map(),
      bodyMesh: null,
      skeletonMeshes: [],
      ghostRoot: null,
      forceGroup,
      cableGroup,
      trajectoryLine: null,
      equipmentRoot: null,
      equipNodes: new Map(),
      barbell: null,
      barbellAxis: 'y',
      barbellHasPlates: false,
      barbellPlatesGroup: null,
      dumbbellLeft: null,
      dumbbellRight: null,
      dumbbellAxis: 'x',
      restHipsY: 0.955,
      envRT,
      pmrem,
      raf: 0,
      pause: () => undefined,
      resume: () => undefined,
    };
    refs.current = state;

    // Загрузка риггированной анатомии (.glb) — единственного источника геометрии тела.
    const loader = new GLTFLoader();
    loader.load(
      assetUrl('models/anatomy_athlete.glb'),
      (gltf) => {
        if (disposed) {
          disposeChildren(gltf.scene);
          return;
        }
        const model = gltf.scene;
        model.traverse((o) => {
          if (o.name === 'Hips' && Number.isFinite(o.position.y) && o.position.y > 0.5) {
            state.restHipsY = o.position.y;
          }
          if (!(o as THREE.Mesh).isMesh) return;
          const mesh = o as THREE.Mesh;
          mesh.frustumCulled = false;
          const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          if (mat && 'emissive' in mat) {
            mesh.material = (mat as THREE.MeshStandardMaterial).clone();
          }
          if (mesh.name.startsWith('muscle_')) {
            const id = mesh.name.slice('muscle_'.length);
            mesh.userData.bundleId = id;
            state.muscles.set(id, mesh);
          } else if (mesh.name === 'body_skin_surface') {
            state.bodyMesh = mesh;
          } else if (mesh.name === 'skeleton_frame') {
            state.skeletonMeshes.push(mesh);
          }
        });
        root.add(model);
        // Призрак позы (Ghost Overlay).
        try {
          const ghost = skeletonClone(model) as THREE.Group;
          const ghostMat = new THREE.MeshBasicMaterial({
            color: '#38bdf8',
            wireframe: true,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
          });
          ghost.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              const m = o as THREE.Mesh;
              m.frustumCulled = false;
              m.material = ghostMat;
              m.userData.isGhost = true;
            }
          });
          ghost.visible = false;
          scene.add(ghost);
          state.ghostRoot = ghost;
        } catch {
          state.ghostRoot = null;
        }
        setModelReady(true);
        // Первичное применение текущего кадра.
        applyPose(root, frameRef.current, state.restHipsY, poseCtxRef.current);
      },
      undefined,
      () => {
        if (disposed) return;
        // GLB не загрузился — не подменяем процедурными примитивами, показываем диагностику.
        cleanup();
        setFailed(true);
      },
    );

    // Сцена-инвентарь (гриф/диски/гантели/скамьи/блоки/тренажёры/турник/брусья) — отдельный .glb.
    loader.load(
      assetUrl('models/equipment_atlas.glb'),
      (gltf) => {
        if (disposed) {
          disposeChildren(gltf.scene);
          return;
        }
        try {
          const eq = gltf.scene;
          const eqNamesSet = new Set<string>(KNOWN_EQUIPMENT_NODES);
          eq.traverse((o) => {
            if (eqNamesSet.has(o.name)) {
              const info = measureObjectLocal(o);
              state.equipNodes.set(o.name, {
                obj: o,
                size: info.size,
                min: info.min,
                max: info.max,
                center: info.center,
                basePos: o.position.clone(),
                baseRot: o.rotation.clone(),
              });
            }
          });
          // Скрываем весь атлас; активные узлы включает mountEquipmentForTargets.
          eq.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) o.visible = false;
          });
          const barEntry = state.equipNodes.get('equip_barbell');
          if (barEntry) {
            state.barbell = barEntry.obj;
            state.barbellAxis = longestAxis(barEntry.size);
            const radial =
              state.barbellAxis === 'y'
                ? Math.max(barEntry.size.x, barEntry.size.z)
                : Math.max(barEntry.size.y, barEntry.size.z);
            state.barbellHasPlates = radial > 0.16;
            const plateEntry = state.equipNodes.get('equip_plate_450');
            if (plateEntry && !state.barbellHasPlates) {
              const platesGroup = new THREE.Group();
              const thinAxis =
                plateEntry.size.y <= plateEntry.size.x && plateEntry.size.y <= plateEntry.size.z
                  ? 'y'
                  : plateEntry.size.x <= plateEntry.size.z
                    ? 'x'
                    : 'z';
              for (const sx of [-0.82, 0.82]) {
                const clone = plateEntry.obj.clone(true);
                clone.traverse((c) => {
                  c.visible = true;
                  const m = c as THREE.Mesh;
                  if (m.isMesh && m.material) {
                    const srcMat = Array.isArray(m.material) ? m.material[0] : m.material;
                    if (srcMat) m.material = srcMat.clone();
                  }
                });
                clone.position.set(sx, 0, 0);
                if (thinAxis === 'y') clone.rotation.set(0, 0, Math.PI / 2);
                else if (thinAxis === 'z') clone.rotation.set(0, Math.PI / 2, 0);
                else clone.rotation.set(0, 0, 0);
                platesGroup.add(clone);
              }
              platesGroup.visible = false;
              scene.add(platesGroup);
              state.barbellPlatesGroup = platesGroup;
            }
          }
          const dbEntry = state.equipNodes.get('equip_dumbbell');
          if (dbEntry) {
            state.dumbbellAxis = longestAxis(dbEntry.size);
            const makeDb = () => {
              const clone = dbEntry.obj.clone(true);
              clone.traverse((c) => {
                c.visible = true;
                const m = c as THREE.Mesh;
                if (m.isMesh && m.material) {
                  const srcMat = Array.isArray(m.material) ? m.material[0] : m.material;
                  if (srcMat) m.material = srcMat.clone();
                }
              });
              clone.visible = false;
              scene.add(clone);
              return clone;
            };
            state.dumbbellLeft = makeDb();
            state.dumbbellRight = makeDb();
          }
          eq.visible = true;
          scene.add(eq);
          state.equipmentRoot = eq;
          setEquipReady(true);
        } catch {
          /* инвентарь опционален */
        }
      },
      undefined,
      () => {
        /* инвентарь опционален: без него сцена остаётся рабочей */
      },
    );

    // Raycasting выбора пучка касанием/кликом.
    const raycaster = new THREE.Raycaster();
    const onPointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const visible: THREE.Mesh[] = [];
      for (const m of state.muscles.values()) {
        let vis = true;
        let p: THREE.Object3D | null = m;
        while (p) {
          if (!p.visible) vis = false;
          p = p.parent;
        }
        if (vis) visible.push(m);
      }
      const hits = raycaster.intersectObjects(visible, false);
      if (hits.length > 0) {
        const id = (hits[0].object as THREE.Mesh).userData.bundleId as string | undefined;
        if (id) onSelectRef.current?.(id);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointer);

    const resize = () => {
      if (!container) return;
      const cw = container.clientWidth || w;
      const ch = container.clientHeight || h;
      renderer.setSize(cw, ch);
      camera.aspect = cw / Math.max(1, ch);
      camera.updateProjectionMatrix();
    };
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(resize);
      ro.observe(container);
    } else {
      window.addEventListener('resize', resize);
    }

    let fpsFrames = 0;
    let fpsWindowStart = typeof performance !== 'undefined' ? performance.now() : 0;
    let running = false;
    const tick = () => {
      if (!running || disposed) return;
      state.raf = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
      fpsFrames++;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
      if (nowMs > fpsWindowStart && nowMs - fpsWindowStart >= 500) {
        const measured = Math.round((fpsFrames * 1000) / Math.max(1, nowMs - fpsWindowStart));
        fpsFrames = 0;
        fpsWindowStart = nowMs;
        setFps(measured);
      }
    };
    state.resume = () => {
      if (!running && !disposed) {
        running = true;
        state.raf = requestAnimationFrame(tick);
      }
    };
    state.pause = () => {
      running = false;
      cancelAnimationFrame(state.raf);
    };
    state.resume();

    cleanup = () => {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(state.raf);
      try {
        renderer.domElement.removeEventListener('pointerdown', onPointer);
      } catch {
        /* ignore */
      }
      ro?.disconnect();
      try {
        window.removeEventListener('resize', resize);
      } catch {
        /* ignore */
      }
      controls.dispose();
      // Освобождение GPU-ресурсов (release()): геометрии, материалы, текстуры, env/PMREM.
      disposeChildren(forceGroup);
      disposeChildren(cableGroup);
      if (state.barbellPlatesGroup) disposeChildren(state.barbellPlatesGroup);
      if (state.dumbbellLeft) {
        state.dumbbellLeft.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) disposeMaterial(m.material as THREE.Material | THREE.Material[]);
        });
      }
      if (state.dumbbellRight) {
        state.dumbbellRight.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) disposeMaterial(m.material as THREE.Material | THREE.Material[]);
        });
      }
      state.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) disposeMaterial(mesh.material as THREE.Material | THREE.Material[]);
      });
      if (state.trajectoryLine) {
        state.trajectoryLine.geometry.dispose();
        disposeMaterial(state.trajectoryLine.material as THREE.Material);
      }
      try {
        envRT?.dispose();
        pmrem.dispose();
      } catch {
        /* ignore */
      }
      if (scene.environment) scene.environment = null;
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        /* ignore */
      }
      if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement);
      refs.current = null;
    };

    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Пауза/возобновление рендера для скрытых секций (экономия GPU и батареи в APK).
  useEffect(() => {
    const s = refs.current;
    if (!s) return;
    if (active) s.resume();
    else s.pause();
  }, [active, modelReady, failed]);

  // ── Обновление позы, Heatmap, слоёв, сил, траектории, призрака при изменении кадра/режимов ──
  useEffect(() => {
    const s = refs.current;
    if (!s || failed) return;
    const frame = simulation;
    const poseTargets = applyPose(s.root, frame, s.restHipsY, poseCtxRef.current);
    const hasEditedRetarget = !!(retarget && retarget.quaternions && Object.keys(retarget.quaternions).length > 0);
    if (hasEditedRetarget && retarget) {
      applyRetarget(s.root, retarget, s.restHipsY);
    }
    const hasGhostRetarget = !!(
      ghostRetarget &&
      ghostRetarget.quaternions &&
      Object.keys(ghostRetarget.quaternions).length > 0
    );
    if (s.ghostRoot) {
      const ghostVisible = !!showGhost && (hasGhostRetarget || !!ghostFrameRef.current);
      s.ghostRoot.visible = ghostVisible;
      if (ghostVisible) {
        if (hasGhostRetarget && ghostRetarget) {
          applyRetarget(s.ghostRoot, ghostRetarget, s.restHipsY);
        } else if (ghostFrameRef.current) {
          applyPose(s.ghostRoot, ghostFrameRef.current, s.restHipsY, poseCtxRef.current);
        }
      }
    }
    const musclesVisible = renderMode === 'MUSCLES_3D_PBR' || renderMode === 'COMBINED_3D_FORCES';
    const depth = layerDepth;
    // Полное тело (опционально): активность 107 пучков переопределяет Heatmap для совпадающих мешей рига.
    const fullBodyActivation = new Map<string, number>();
    if (fullBodyFrame && Array.isArray(fullBodyFrame.muscles)) {
      for (const m of fullBodyFrame.muscles) {
        if (!m || typeof m.bundleId !== 'string') continue;
        const raw = Number.isFinite(m.activationNorm)
          ? Number(m.activationNorm)
          : Number.isFinite(m.tensionNorm)
            ? Number(m.tensionNorm)
            : 0;
        fullBodyActivation.set(m.bundleId, Math.max(0, Math.min(1, raw)));
      }
    }
    const fleshBase = new THREE.Color('#9a4138');
    for (const [id, mesh] of s.muscles) {
      const entry = frame.heatmap[id];
      const overrideVal =
        whatIfMuscleOverrides && Object.prototype.hasOwnProperty.call(whatIfMuscleOverrides, id)
          ? whatIfMuscleOverrides[id]
          : undefined;
      const fullAct = fullBodyActivation.get(id);
      const act =
        typeof overrideVal === 'number' && Number.isFinite(overrideVal)
          ? Math.max(0, Math.min(1, overrideVal))
          : fullAct !== undefined
            ? fullAct
            : (entry?.activation ?? 0);
      const heatCol = new THREE.Color(heatmapColor(act));
      const mix = Math.max(0, Math.min(1, (act - 0.08) / 0.35));
      const color = fleshBase.clone().lerp(heatCol, mix);
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat) {
        mat.color.copy(color);
        mat.emissive.copy(heatCol);
        mat.emissiveIntensity = 0.04 + act * 0.65;
        mat.roughness = 0.44;
        mat.metalness = 0.02;
        mat.envMapIntensity = 1.15;
      }
      // Слои: 0 — кожа; 1 — поверхностные; 2 — поверхностные+глубокие; 3 — скелет.
      let visible = musclesVisible && depth !== 0 && depth !== 3;
      if (depth === 1) {
        // Оставляем только поверхностные пучки (определяется по имени/группе через manifest-независимый список).
        visible = visible && !DEEP_BUNDLES.has(id);
      }
      if (renderMode === 'SKELETON_3D' || renderMode === 'CAD_SCHEMATIC') visible = false;
      mesh.visible = visible;
    }
    // Body & skeleton материалы.
    if (s.bodyMesh) {
      const mat = s.bodyMesh.material as THREE.MeshStandardMaterial;
      if (mat) {
        mat.transparent = true;
        mat.opacity =
          renderMode === 'SKELETON_3D' ? 0.1 : renderMode === 'CAD_SCHEMATIC' ? 0.16 : depth === 0 ? 0.55 : skinAlpha;
        mat.wireframe = renderMode === 'CAD_SCHEMATIC';
        mat.depthWrite = renderMode !== 'COMBINED_3D_FORCES' || mat.opacity > 0.3;
        mat.roughness = 0.5;
      }
      s.bodyMesh.visible = renderMode !== 'SKELETON_3D' || depth !== 3;
    }
    for (const sk of s.skeletonMeshes) {
      sk.visible = renderMode === 'SKELETON_3D' || renderMode === 'CAD_SCHEMATIC' || depth >= 1;
      const mat = sk.material as THREE.MeshStandardMaterial;
      if (mat) {
        mat.color.set('#ddd1b8');
        mat.roughness = 0.52;
        mat.emissive = new THREE.Color(renderMode === 'CAD_SCHEMATIC' ? '#0ea5e9' : '#000000');
        mat.emissiveIntensity = renderMode === 'CAD_SCHEMATIC' ? 0.4 : 0;
      }
    }
    // Силы / GRF / плечи / ЦМ.
    const fg = s.forceGroup;
    disposeChildren(fg);
    if (
      (showForces || renderMode === 'COMBINED_3D_FORCES') &&
      (renderMode === 'COMBINED_3D_FORCES' || renderMode === 'MUSCLES_3D_PBR')
    ) {
      const p = frame.pose.points;
      const comX = frame.com.x;
      const comY = frame.com.y;
      const zModel = (x: number) => x; // сагиттальная ось X симулятора → +Z модели
      const addLine = (a: [number, number, number], b: [number, number, number], color: string, dashed = false) => {
        const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
        const mat = dashed
          ? new THREE.LineDashedMaterial({ color, dashSize: 0.06, gapSize: 0.04, transparent: true, opacity: 0.9 })
          : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
        const line = new THREE.Line(geom, mat);
        if (dashed) line.computeLineDistances();
        fg.add(line);
      };
      // Проекция ЦМ (Line of Gravity), GRF и плечи сил в реальных мировых координатах позы рига.
      s.root.updateMatrixWorld(true);
      const boneWorld = (name: string): THREE.Vector3 | null => {
        const obj = s.root.getObjectByName(name);
        if (!obj) return null;
        const v = new THREE.Vector3();
        obj.getWorldPosition(v);
        return v;
      };
      const hipsW = boneWorld('Hips');
      const spineW = boneWorld('Spine');
      const lKneeW = boneWorld('LeftLowerLeg');
      const rKneeW = boneWorld('RightLowerLeg');
      const lFootW = boneWorld('LeftFoot');
      const rFootW = boneWorld('RightFoot');
      const lToeW = boneWorld('LeftToe');
      const rToeW = boneWorld('RightToe');
      const comPosX = hipsW ? hipsW.x : 0;
      const comPosY = hipsW ? hipsW.y + 0.04 : comY;
      const comPosZ = hipsW ? hipsW.z : zModel(comX);
      addLine([comPosX, comPosY, comPosZ], [comPosX, 0.002, comPosZ], '#f8fafc', true);
      const footSamples = [lFootW, rFootW, lToeW, rToeW].filter((v): v is THREE.Vector3 => v !== null);
      if (footSamples.length > 0) {
        const minFootY = Math.min(...footSamples.map((v) => v.y));
        // Стрелка GRF пола рисуется только когда стопы реально стоят на полу/платформе.
        if (minFootY < 0.22) {
          const midFootX = footSamples.reduce((acc, v) => acc + v.x, 0) / footSamples.length;
          const midFootZ = footSamples.reduce((acc, v) => acc + v.z, 0) / footSamples.length;
          addLine([midFootX, 0.01, midFootZ], [midFootX, 0.72, midFootZ], '#22c55e');
        }
      }
      // Вектор силы тяжести грифа (от реальной позиции бара).
      const barVec: [number, number, number] = poseTargets.barPos ?? [0, p.bar.y, zModel(p.bar.x)];
      if (poseTargets.kind === 'barbell') {
        addLine([barVec[0], barVec[1], barVec[2]], [barVec[0], Math.max(0.05, barVec[1] - 0.45), barVec[2]], '#ef4444');
      }
      // Плечи сил: колено, ТБС, L4–L5.
      const kneeMidZ = lKneeW && rKneeW ? (lKneeW.z + rKneeW.z) * 0.5 : zModel(p.knee.x);
      const kneeMidY = lKneeW && rKneeW ? (lKneeW.y + rKneeW.y) * 0.5 : p.knee.y;
      const joints3: Array<{ name: string; y: number; z: number; armCm: number; refZ: number }> = [
        { name: 'KNEE', y: kneeMidY, z: kneeMidZ, armCm: frame.dynamics.joints.KNEE.leverArmCm, refZ: barVec[2] },
        {
          name: 'HIP',
          y: hipsW ? hipsW.y : p.hip.y,
          z: comPosZ,
          armCm: frame.dynamics.joints.HIP.leverArmCm,
          refZ: barVec[2],
        },
        {
          name: 'L4L5',
          y: spineW ? spineW.y : p.lumbar.y,
          z: spineW ? spineW.z : zModel(p.lumbar.x),
          armCm: frame.dynamics.l4l5.leverArmCm,
          refZ: barVec[2],
        },
      ];
      for (const jj of joints3) {
        const col = jj.armCm < 15 ? '#22c55e' : jj.armCm <= 30 ? '#eab308' : '#fb7185';
        addLine([comPosX, jj.y, jj.z], [comPosX, jj.y, jj.refZ], col);
      }
      // Маркер ЦМ (концентрическая мишень — разрешённый маркер сил, не геометрия тела).
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.024, 0.036, 24),
        new THREE.MeshBasicMaterial({ color: '#00e68a', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      );
      ring.position.set(comPosX + 0.05, comPosY, comPosZ);
      ring.rotation.y = Math.PI / 2;
      fg.add(ring);
    }
    // Траектория грифа.
    if (s.trajectoryLine) {
      s.scene.remove(s.trajectoryLine);
      s.trajectoryLine.geometry.dispose();
      (s.trajectoryLine.material as THREE.Material).dispose();
      s.trajectoryLine = null;
    }
    if (showTrajectory && trajectory && trajectory.length > 1) {
      const pts = trajectory.map((p) => new THREE.Vector3(0.035, p.yCm / 100, p.xCm / 100));
      const geom = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        geom,
        new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9 }),
      );
      s.scene.add(line);
      s.trajectoryLine = line;
    }
    // Инвентарь: реальные .glb тренажёры/гриф/диски/гантели/скамьи/турник/брусья/тросы.
    mountEquipmentForTargets(s, s.root, poseTargets, renderMode);
  }, [
    simulation,
    equipment,
    renderMode,
    layerDepth,
    skinAlpha,
    showForces,
    showTrajectory,
    showGhost,
    ghostSimulation,
    trajectory,
    retarget,
    ghostRetarget,
    whatIfMuscleOverrides,
    exerciseSlug,
    exercisePattern,
    stanceWidth,
    loadSourceType,
    pulleyOriginCm,
    benchInclineDeg,
    fullBodyFrame,
    modelReady,
    equipReady,
    failed,
  ]);

  // ── Пресеты камеры (с авто-кадрированием высоких упражнений и обходом башен тренажёров на -X) ──
  useEffect(() => {
    const s = refs.current;
    if (!s) return;
    const activePreset: CameraPreset3D = cameraPreset ?? 'SAGITTAL_LEFT';
    const base = CAMERA_PRESETS[activePreset];
    if (!base) return;
    const slug = (exerciseSlug ?? '').toLowerCase();
    let pos: [number, number, number] = [...base.pos];
    let target: [number, number, number] = [...base.target];
    const scaleDist = (dist: number) => {
      const dx = pos[0] - target[0];
      const dy = pos[1] - target[1];
      const dz = pos[2] - target[2];
      const cur = Math.hypot(dx, dy, dz) || 1;
      const k = dist / cur;
      pos = [target[0] + dx * k, target[1] + dy * k, target[2] + dz * k];
    };
    if (slug === 'pull_up_pronated') {
      target = [0, 1.26, 0];
      scaleDist(4.5);
    } else if (slug === 'triceps_pushdown_cable') {
      target = [0, 1.18, 0.36];
      scaleDist(4.4);
    } else if (slug === 'lat_pulldown_chest') {
      target = [0, 1.16, -0.15];
      scaleDist(4.35);
    } else if (slug === 'cable_lateral_raise_lower_wrist') {
      target = [-0.45, 1.16, 0.08];
      scaleDist(4.6);
    } else if (
      slug === 'overhead_press_standing' ||
      slug === 'push_press' ||
      slug === 'snatch' ||
      slug === 'split_jerk'
    ) {
      target = [0, 1.14, 0];
      scaleDist(3.9);
    } else if (
      (slug === 'leg_extension_machine' || slug === 'leg_curl_seated' || slug === 'leg_curl_lying') &&
      activePreset === 'SAGITTAL_LEFT'
    ) {
      // Весовой стек тренажёра расположен на -X и перекрывает левый вид — смотрим с чистой правой стороны 3/4.
      target = [0, 0.78, 0.14];
      pos = [2.75, 1.25, 1.85];
    }
    s.camera.position.set(...pos);
    s.controls.target.set(...target);
    s.controls.update();
  }, [cameraPreset, exerciseSlug]);

  const modeLabel = L(RENDER_MODE_LABEL_RU[renderMode] ?? 'мышцы', RENDER_MODE_LABEL_EN[renderMode] ?? 'muscles');
  const layerLabel = L(LAYER_DEPTH_LABEL_RU[layerDepth] ?? 'глубокие', LAYER_DEPTH_LABEL_EN[layerDepth] ?? 'deep');
  const fpsColor = fps <= 0 ? '#93c5fd' : fps >= 50 ? '#4ade80' : fps >= 30 ? '#facc15' : '#fb923c';
  const selectedId = selectedBundleId || null;
  const selectedEntry = selectedId ? simulation.heatmap[selectedId] : undefined;
  const selectedOverride =
    selectedId &&
    whatIfMuscleOverrides &&
    Object.prototype.hasOwnProperty.call(whatIfMuscleOverrides, selectedId) &&
    Number.isFinite(whatIfMuscleOverrides[selectedId])
      ? Math.max(0, Math.min(1, whatIfMuscleOverrides[selectedId]))
      : null;
  const selectedFullBodyAct = selectedId ? fullBodyActivationFor(fullBodyFrame, selectedId) : null;
  const selectedHasActivation = selectedOverride !== null || !!selectedEntry || selectedFullBodyAct !== null;
  const selectedRawAct =
    selectedOverride !== null
      ? selectedOverride
      : selectedFullBodyAct !== null
        ? selectedFullBodyAct
        : (selectedEntry?.activation ?? 0);
  const selectedActivation = Math.max(0, Math.min(1, Number.isFinite(selectedRawAct) ? selectedRawAct : 0));
  const selectedColor =
    selectedOverride !== null || selectedFullBodyAct !== null
      ? heatmapColor(selectedActivation)
      : (selectedEntry?.color ?? heatmapColor(selectedActivation));
  const selectedModeLabel = selectedEntry?.mode
    ? L(MUSCLE_MODE_LABEL_RU[selectedEntry.mode], MUSCLE_MODE_LABEL_EN[selectedEntry.mode])
    : null;

  if (failed) {
    return (
      <div
        data-testid="biomech-3d-fallback"
        style={{
          position: 'relative',
          height,
          width: '100%',
          boxSizing: 'border-box',
          borderRadius: 14,
          overflow: 'hidden',
          border: '1px solid rgba(96,165,250,0.22)',
          background:
            'linear-gradient(rgba(96,165,250,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(96,165,250,0.05) 1px, transparent 1px), linear-gradient(160deg, #050b16 0%, #0a1220 55%, #050b16 100%)',
          backgroundSize: '24px 24px, 24px 24px, 100% 100%',
          color: '#cbd5e1',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          padding: 16,
          textAlign: 'center',
        }}
      >
        {CORNER_STYLES.map((style, i) => (
          <div key={i} aria-hidden="true" style={style} />
        ))}
        <div
          aria-hidden="true"
          style={{
            width: 32,
            height: 32,
            borderRadius: 9,
            border: '1px solid rgba(96,165,250,0.5)',
            background: 'rgba(96,165,250,0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#7dd3fc',
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.04em',
            fontVariantNumeric: 'tabular-nums',
            boxShadow: '0 0 18px rgba(96,165,250,0.18)',
          }}
        >
          3D
        </div>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', color: '#7dd3fc' }}>
          {L('3D-СЦЕНА НЕДОСТУПНА', '3D SCENE UNAVAILABLE')}
        </div>
        <div style={{ fontSize: 12, lineHeight: 1.5, color: '#cbd5e1', maxWidth: 340 }}>
          {L(
            '3D-сцена недоступна в этом окружении (WebGL/GLB). Откройте инструмент на устройстве с аппаратным GPU — анатомическая модель не подменяется примитивами.',
            '3D scene is unavailable in this environment (WebGL/GLB). Open the tool on a device with a hardware GPU — the anatomical model is not replaced with primitives.',
          )}
        </div>
        <div style={{ fontSize: 11, color: '#93a4bd' }}>anatomy_athlete.glb · WebGL2 PBR</div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="biomech-3d-view"
      style={{
        height,
        width: '100%',
        borderRadius: 14,
        overflow: 'hidden',
        position: 'relative',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
        background: '#050b16',
        touchAction: 'none',
      }}
    >
      {/* Виньетка для глубины сцены и 4 угловые скобки blueprint-рамки (декор, не мешают OrbitControls/raycast). */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 1,
          pointerEvents: 'none',
          background: 'radial-gradient(ellipse at 50% 46%, rgba(5,11,22,0) 48%, rgba(2,6,14,0.5) 100%)',
        }}
      />
      {CORNER_STYLES.map((style, i) => (
        <div key={i} aria-hidden="true" style={style} />
      ))}

      {/* Верх-лево: каталог рига, режим рендера и слой. */}
      <div
        data-testid="biomech-3d-hud"
        style={{
          ...HUD_PANEL,
          top: 8,
          left: 8,
          maxWidth: 'calc(100% - 128px)',
          padding: '6px 9px',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 800, letterSpacing: '0.06em', color: '#7dd3fc' }}>
            {L('3D-АНАТОМИЯ · PBR', '3D ANATOMY · PBR')}
          </span>
          <span
            style={{
              fontWeight: 700,
              color: '#93c5fd',
              border: '1px solid rgba(96,165,250,0.35)',
              borderRadius: 999,
              padding: '0 5px',
              background: 'rgba(96,165,250,0.12)',
            }}
          >
            WebGL2
          </span>
        </div>
        <div style={{ color: '#e6f0ff' }}>
          {L(
            `${RIG_BONE_COUNT} костей · ${RIG_MUSCLE_BUNDLE_COUNT} пучков · ${RIG_SUBMESH_COUNT} sub-mesh`,
            `${RIG_BONE_COUNT} bones · ${RIG_MUSCLE_BUNDLE_COUNT} bundles · ${RIG_SUBMESH_COUNT} sub-mesh`,
          )}
        </div>
        <div style={{ color: '#93a4bd' }}>
          {L(`режим: ${modeLabel} · слой: ${layerLabel}`, `mode: ${modeLabel} · layer: ${layerLabel}`)}
        </div>
      </div>

      {/* Верх-право: FPS и режим. */}
      <div
        data-testid="biomech-fps"
        style={{
          ...HUD_PANEL,
          top: 8,
          right: 8,
          maxWidth: 116,
          padding: '6px 9px',
          textAlign: 'right',
          fontWeight: 700,
          color: fpsColor,
        }}
      >
        {fps > 0 ? `${fps} FPS · ${modeLabel} · WebGL2` : `WebGL2 PBR · ${modeLabel}`}
      </div>

      {/* Низ-лево: выбранный в 3D-сцене пучок или подсказка управления камерой. */}
      {selectedId ? (
        <div
          data-testid="biomech-3d-selected"
          style={{
            ...HUD_PANEL,
            left: 8,
            bottom: 8,
            maxWidth: 'calc(100% - 16px)',
            padding: '7px 9px',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              aria-hidden="true"
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: selectedColor,
                boxShadow: `0 0 8px ${selectedColor}`,
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 12, fontWeight: 800, color: '#f8fafc', overflowWrap: 'anywhere' }}>
              {selectedId}
            </span>
          </div>
          <div style={{ color: '#dbeafe' }}>
            {L('слой:', 'layer:')}{' '}
            {DEEP_BUNDLES.has(selectedId) ? L('глубокий', 'deep') : L('поверхностный', 'superficial')} ·{' '}
            {selectedHasActivation
              ? L(
                  `активация ${Math.round(selectedActivation * 100)}%`,
                  `activation ${Math.round(selectedActivation * 100)}%`,
                )
              : L('активация: нет данных', 'activation: no data')}
            {selectedModeLabel ? L(` · режим: ${selectedModeLabel}`, ` · mode: ${selectedModeLabel}`) : ''}
          </div>
          <div style={{ color: '#93a4bd' }}>
            {L('выбран в 3D-сцене · модельная оценка', 'selected in the 3D scene · model estimate')}
          </div>
        </div>
      ) : (
        <div
          data-testid="biomech-3d-hint"
          style={{
            ...HUD_PANEL,
            left: 8,
            bottom: 8,
            maxWidth: 'calc(100% - 16px)',
            padding: '5px 9px',
            background: 'rgba(5,11,22,0.62)',
            border: '1px solid rgba(96,165,250,0.16)',
            borderRadius: 8,
            color: '#b6c6dc',
            fontWeight: 500,
          }}
        >
          {L(
            'Клик по мышце — выбрать пучок · перетаскивание — орбита · колесо — масштаб',
            'Click a muscle to select a bundle · drag to orbit · wheel to zoom',
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Глубокие пучки (слой 1 «Поверхностные мышцы» скрывает их): 60 DEEP-пучков из каталога 107
 * (`full-body-muscles.json`, layer === 'DEEP'); все они есть в `anatomy_athlete.glb` как `muscle_*`.
 */
const DEEP_BUNDLES = new Set([
  'vastus_intermedius',
  'adductor_magnus',
  'biceps_femoris_breve',
  'erector_spinae_lumbar',
  'erector_spinae_thoracicus',
  'trapezius_lower',
  'pectoralis_major_abdominalis',
  'biceps_brachii_breve',
  'brachialis',
  'triceps_brachii_medialis',
  'soleus',
  'scalenes',
  'longus_colli',
  'transversus_abdominis',
  'quadratus_lumborum',
  'multifidus',
  'rotatores',
  'intercostales',
  'diaphragm',
  'iliocostalis_lumborum',
  'longissimus_thoracis',
  'pectoralis_minor',
  'rhomboid_major',
  'rhomboid_minor',
  'levator_scapulae',
  'subclavius',
  'supraspinatus',
  'infraspinatus',
  'teres_minor',
  'subscapularis',
  'teres_major',
  'coracobrachialis',
  'pronator_quadratus',
  'supinator',
  'flexor_digitorum_profundus',
  'flexor_pollicis_longus',
  'extensor_carpi_radialis_brevis',
  'extensor_pollicis_longus',
  'abductor_pollicis_longus',
  'thenar_intrinsic',
  'hypothenar_intrinsic',
  'lumbricals_interossei',
  'iliopsoas',
  'pelvic_floor',
  'piriformis',
  'obturator_internus',
  'obturator_externus',
  'gemelli',
  'quadratus_femoris',
  'gluteus_minimus',
  'pectineus',
  'adductor_brevis',
  'tibialis_posterior',
  'fibularis_tertius',
  'extensor_hallucis_longus',
  'flexor_hallucis_longus',
  'flexor_digitorum_longus',
  'popliteus',
  'plantaris',
  'intrinsic_foot',
]);
