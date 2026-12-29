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
  trajectoryLine: THREE.Line | null;
  equipmentRoot: THREE.Group | null;
  barbell: THREE.Object3D | null;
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
  const parentQ = new THREE.Quaternion();
  if (bone.parent) bone.parent.getWorldQuaternion(parentQ);
  const localDir = targetWorldDir.clone().normalize().applyQuaternion(parentQ.clone().invert());
  const restDir = localChildPos.clone().normalize();
  bone.quaternion.setFromUnitVectors(restDir, localDir);
  bone.updateMatrixWorld(true);
}

function solveTwoBoneElbowWorld(
  shoulderW: THREE.Vector3,
  targetW: THREE.Vector3,
  L1: number,
  L2: number,
  poleDir: THREE.Vector3,
): THREE.Vector3 {
  const toTarget = targetW.clone().sub(shoulderW);
  const maxD = Math.max(0.05, L1 + L2 - 0.005);
  const minD = Math.abs(L1 - L2) + 0.02;
  const d = Math.max(minD, Math.min(maxD, toTarget.length()));
  const dir = toTarget.lengthSq() > 1e-6 ? toTarget.clone().normalize() : new THREE.Vector3(0, -1, 0);
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, -1, 0);
  bend.normalize();
  return shoulderW
    .clone()
    .addScaledVector(dir, L1 * cosA)
    .addScaledVector(bend, L1 * sinA);
}

function applyPose(
  root: THREE.Object3D,
  frame: SimulationFrame,
  restHipsY = 0.955,
): { barY: number; barZ: number } | null {
  const bones: Record<string, THREE.Object3D> = {};
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone || o.name) bones[o.name] = o;
  });
  const p = frame.pose.points;
  // Сброс предыдущих поз (в т.ч. после кватернионного ретаргетинга) перед симуляционной позой.
  for (const bone of Object.values(bones)) {
    if ((bone as THREE.Bone).isBone) {
      bone.quaternion.set(0, 0, 0, 1);
      if (bone.name !== 'Hips') bone.rotation.set(0, 0, 0);
    }
  }
  const thighAngle = Math.atan2(p.knee.x - p.hip.x, p.hip.y - p.knee.y);
  const shankAngle = Math.atan2(p.ankle.x - p.knee.x, p.knee.y - p.ankle.y);
  const trunkLean = degToRad(frame.pose.angles.trunkFromVerticalDeg);
  const hipY = p.hip.y;
  const hips = bones['Hips'];
  if (hips) {
    hips.position.set(0, restHipsY + (hipY - 0.95), p.hip.x);
    hips.rotation.x = trunkLean * 0.15;
  }
  const spine = bones['Spine'];
  if (spine) spine.rotation.x = trunkLean * 0.45;
  const chest = bones['Chest'];
  if (chest) chest.rotation.x = trunkLean * 0.4;
  const neck = bones['Neck'];
  if (neck) neck.rotation.x = -trunkLean * 0.55;
  const isRackHold = Math.hypot(p.bar.x - p.shoulder.x, p.bar.y - p.shoulder.y) < 0.28;
  const perpForward = (p.bar.x - p.shoulder.x) * Math.cos(trunkLean) - (p.bar.y - p.shoulder.y) * Math.sin(trunkLean);
  const isFrontRack = perpForward > 0.05;
  let rackBar: { barY: number; barZ: number } | null = null;
  if (isRackHold) {
    root.updateMatrixWorld(true);
    const leftUA = bones['LeftUpperArm'];
    const rightUA = bones['RightUpperArm'];
    if (leftUA && rightUA) {
      const ls = new THREE.Vector3();
      const rs = new THREE.Vector3();
      leftUA.getWorldPosition(ls);
      rightUA.getWorldPosition(rs);
      const midShoulderW = ls.add(rs).multiplyScalar(0.5);
      rackBar = isFrontRack
        ? { barY: midShoulderW.y + 0.02, barZ: midShoulderW.z + 0.095 }
        : { barY: midShoulderW.y + 0.045, barZ: midShoulderW.z - 0.085 };
    }
  }
  for (const side of ['Left', 'Right']) {
    const upperLeg = bones[`${side}UpperLeg`];
    if (upperLeg) upperLeg.rotation.x = -thighAngle - trunkLean * 0.15;
    const lowerLeg = bones[`${side}LowerLeg`];
    if (lowerLeg) lowerLeg.rotation.x = thighAngle - shankAngle;
    const foot = bones[`${side}Foot`];
    if (foot) foot.rotation.x = shankAngle;
    const upperArm = bones[`${side}UpperArm`];
    const forearm = bones[`${side}Forearm`];
    const hand = bones[`${side}Hand`];
    if (isRackHold && rackBar && upperArm && forearm && hand) {
      const L1 = forearm.position.length();
      const L2 = hand.position.length();
      if (L1 > 0.05 && L2 > 0.05) {
        const sideSign = side === 'Left' ? -1 : 1;
        const shoulderW = new THREE.Vector3();
        upperArm.getWorldPosition(shoulderW);
        const barGripW = new THREE.Vector3(
          sideSign * 0.36,
          rackBar.barY - 0.045,
          rackBar.barZ + (isFrontRack ? 0.015 : -0.02),
        );
        const pole = isFrontRack
          ? new THREE.Vector3(sideSign * 0.12, -0.3, 0.94).normalize()
          : new THREE.Vector3(sideSign * 0.32, -0.84, -0.44).normalize();
        const elbowW = solveTwoBoneElbowWorld(shoulderW, barGripW, L1, L2, pole);
        aimBoneToward(upperArm, forearm.position, elbowW.clone().sub(shoulderW));
        aimBoneToward(forearm, hand.position, barGripW.clone().sub(elbowW));
        hand.rotation.set(-0.35, 0, 0);
        const f1 = bones[`${side}Fingers1`];
        if (f1) f1.rotation.set(-1.25, 0, 0);
        const f2 = bones[`${side}Fingers2`];
        if (f2) f2.rotation.set(-1.25, 0, 0);
        const t1 = bones[`${side}Thumb1`];
        if (t1) t1.rotation.set(-0.4, sideSign * -0.65, sideSign * -0.45);
        const t2 = bones[`${side}Thumb2`];
        if (t2) t2.rotation.set(-0.7, 0, 0);
        continue;
      }
    }
    const armAngle = Math.atan2(p.elbow.x - p.shoulder.x, p.shoulder.y - p.elbow.y);
    const forearmAngle = Math.atan2(p.wrist.x - p.elbow.x, p.elbow.y - p.wrist.y);
    if (upperArm) upperArm.rotation.x = -armAngle - trunkLean;
    if (forearm) forearm.rotation.x = armAngle - forearmAngle;
  }
  return rackBar;
}

export const Biomechanics3DView: React.FC<Biomechanics3DViewProps> = ({
  simulation,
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
  const [fps, setFps] = useState(0);
  const onSelectRef = useRef(onSelectBundle);
  onSelectRef.current = onSelectBundle;
  const frameRef = useRef(simulation);
  frameRef.current = simulation;
  const ghostFrameRef = useRef(ghostSimulation ?? null);
  ghostFrameRef.current = ghostSimulation ?? null;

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
    const axes = new THREE.AxesHelper(0.55);
    axes.position.set(-0.6, 0.005, 0.6);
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
      trajectoryLine: null,
      equipmentRoot: null,
      barbell: null,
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
        applyPose(root, frameRef.current, state.restHipsY);
      },
      undefined,
      () => {
        if (disposed) return;
        // GLB не загрузился — не подменяем процедурными примитивами, показываем диагностику.
        cleanup();
        setFailed(true);
      },
    );

    // Сцена-инвентарь (гриф/диски/скамья/блок) — отдельный .glb; гриф следует за снарядом.
    loader.load(
      assetUrl('models/equipment_atlas.glb'),
      (gltf) => {
        if (disposed) {
          disposeChildren(gltf.scene);
          return;
        }
        try {
          const eq = gltf.scene;
          let barbell: THREE.Object3D | null = null;
          eq.traverse((o) => {
            if (o.name === 'equip_barbell') barbell = o;
          });
          // Скрываем весь атлас и включаем выбранный снаряд вместе со всеми его дочерними примитивами.
          eq.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) o.visible = false;
          });
          if (barbell) {
            const barObj = barbell as THREE.Object3D;
            barObj.traverse((o) => {
              o.visible = true;
            });
            barObj.rotation.z = Math.PI / 2;
            state.barbell = barObj;
          }
          eq.visible = true;
          scene.add(eq);
          state.equipmentRoot = eq;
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
    let fpsWindowStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let running = false;
    const tick = () => {
      if (!running || disposed) return;
      state.raf = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
      fpsFrames++;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - fpsWindowStart >= 500) {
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
      state.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) disposeMaterial(mesh.material as THREE.Material | THREE.Material[]);
      });
      disposeChildren(forceGroup);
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
    const rackBar = applyPose(s.root, frame, s.restHipsY);
    if (retarget && retarget.quaternions && Object.keys(retarget.quaternions).length > 0) {
      applyRetarget(s.root, retarget, s.restHipsY);
    }
    if (s.ghostRoot) {
      s.ghostRoot.visible = !!showGhost && !!ghostFrameRef.current;
      if (ghostFrameRef.current) applyPose(s.ghostRoot, ghostFrameRef.current, s.restHipsY);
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
      const fullAct = fullBodyActivation.get(id);
      const act = fullAct !== undefined ? fullAct : (entry?.activation ?? 0);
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
      // Проекция ЦМ (Line of Gravity) и GRF.
      addLine([0, comY, zModel(comX)], [0, 0.002, zModel(comX)], '#f8fafc', true);
      addLine([0, 0.01, zModel(p.ankle.x + 0.02)], [0, 0.75, zModel(p.ankle.x + 0.02)], '#22c55e');
      // Вектор силы тяжести грифа.
      addLine([0, p.bar.y, zModel(p.bar.x)], [0, Math.max(0.05, p.bar.y - 0.45), zModel(p.bar.x)], '#ef4444');
      // Плечи сил: колено, ТБС, L4–L5.
      const joints3: Array<{ name: string; j: { x: number; y: number }; armCm: number; refX: number }> = [
        { name: 'KNEE', j: p.knee, armCm: frame.dynamics.joints.KNEE.leverArmCm, refX: p.bar.x },
        { name: 'HIP', j: p.hip, armCm: frame.dynamics.joints.HIP.leverArmCm, refX: p.bar.x },
        { name: 'L4L5', j: p.lumbar, armCm: frame.dynamics.l4l5.leverArmCm, refX: p.bar.x },
      ];
      for (const jj of joints3) {
        const col = jj.armCm < 15 ? '#22c55e' : jj.armCm <= 30 ? '#eab308' : '#fb7185';
        addLine([0, jj.j.y, zModel(jj.j.x)], [0, jj.j.y, zModel(jj.refX)], col);
      }
      // Маркер ЦМ (концентрическая мишень — разрешённый маркер сил, не геометрия тела).
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.024, 0.036, 24),
        new THREE.MeshBasicMaterial({ color: '#00e68a', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      );
      ring.position.set(0.05, comY, zModel(comX));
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
    // Инвентарь: реальный .glb-гриф следует за снарядом (позиция бара в метрах модели).
    if (s.equipmentRoot) {
      s.equipmentRoot.visible = renderMode !== 'SKELETON_3D' && renderMode !== 'CAD_SCHEMATIC';
    }
    if (s.barbell) {
      s.barbell.position.set(
        0,
        rackBar ? rackBar.barY : frame.pose.points.bar.y,
        rackBar ? rackBar.barZ : frame.pose.points.bar.x,
      );
      s.barbell.visible = renderMode === 'MUSCLES_3D_PBR' || renderMode === 'COMBINED_3D_FORCES';
    }
  }, [
    simulation,
    renderMode,
    layerDepth,
    skinAlpha,
    showForces,
    showTrajectory,
    showGhost,
    ghostSimulation,
    trajectory,
    retarget,
    fullBodyFrame,
    modelReady,
    failed,
  ]);

  // ── Пресеты камеры ──
  useEffect(() => {
    const s = refs.current;
    if (!s || !cameraPreset) return;
    const preset = CAMERA_PRESETS[cameraPreset];
    if (!preset) return;
    s.camera.position.set(...preset.pos);
    s.controls.target.set(...preset.target);
    s.controls.update();
  }, [cameraPreset]);

  const modeLabel = L(RENDER_MODE_LABEL_RU[renderMode] ?? 'мышцы', RENDER_MODE_LABEL_EN[renderMode] ?? 'muscles');
  const layerLabel = L(LAYER_DEPTH_LABEL_RU[layerDepth] ?? 'глубокие', LAYER_DEPTH_LABEL_EN[layerDepth] ?? 'deep');
  const fpsColor = fps <= 0 ? '#93c5fd' : fps >= 50 ? '#4ade80' : fps >= 30 ? '#facc15' : '#fb923c';
  const selectedId = selectedBundleId || null;
  const selectedEntry = selectedId ? simulation.heatmap[selectedId] : undefined;
  const selectedFullBodyAct = selectedId ? fullBodyActivationFor(fullBodyFrame, selectedId) : null;
  const selectedHasActivation = !!selectedEntry || selectedFullBodyAct !== null;
  const selectedRawAct = selectedFullBodyAct !== null ? selectedFullBodyAct : (selectedEntry?.activation ?? 0);
  const selectedActivation = Math.max(0, Math.min(1, Number.isFinite(selectedRawAct) ? selectedRawAct : 0));
  const selectedColor =
    selectedFullBodyAct !== null
      ? heatmapColor(selectedFullBodyAct)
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
