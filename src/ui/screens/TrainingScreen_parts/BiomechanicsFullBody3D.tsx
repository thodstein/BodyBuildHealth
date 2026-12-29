/**
 * BiomechanicsFullBody3D.tsx — кинематический 3D-риг полного тела для Motion Studio.
 *
 * Опциональный режим «Кинематика» Motion Studio (основной визуал — HQ Open Anatomy 3D в
 * `BiomechanicsOpenAnatomy3D`; одновременно монтируется только одна WebGL-сцена).
 *  - грузит реальный риггированный `public/models/anatomy_athlete.glb` (35 костей, 107 `muscle_*`,
 *    109 sub-mesh) через BASE_URL/assetUrl, без CDN и без процедурных примитивов вместо тела;
 *  - поза каждого кадра строится из `FullBodyFrame` (35 суставов, LEFT/RIGHT): модель = (x = frame.z,
 *    y = frame.y, z = frame.x); кость получает мировой поворот `Q_world` из rest-направления
 *    (манифест рига `anatomy_rig_manifest.json`) к целевому направлению дочернего сустава,
 *    локальный кватернион = inv(parentWorldQ) * Q_world; `Hips` — корень в точке таза;
 *  - мышцы — главный слой: тёплый flesh-тон для неактивных, Heatmap по `activationNorm`
 *    (`heatmapColor` из muscles.ts), выбранный пучок — яркий amber с усилением, остальные приглушены;
 *  - скин — полупрозрачное «стекло» (alpha 0.13), скелет едва заметен, фон `#050b16`, туман,
 *    крупная/мелкая сетка GridHelper, hemisphere + 3 directional (key / cyan fill / amber rim),
 *    PMREM RoomEnvironment + ACESFilmic;
 *  - оверлеи: линии тяги PULL insertion → origin (порог tensionNorm), выбранный пучок — amber-лента
 *    со стрелкой и точками, ЦМ — кольцо/перекрестие, HTML-подписи суставов/пучка через `project(camera)`;
 *  - выбор пучка кликом (raycast по видимым мышцам) синхронизируется с Motion Studio;
 *  - один rAF-цикл; пауза при `document.hidden`, `IntersectionObserver` вне экрана и `active=false`;
 *    `dispose()` освобождает геометрии, материалы, текстуры, PMREM, renderer, forceContextLoss и canvas.
 *
 * Детерминированно (без Math.random / Date.now в пути кадра), offline-first.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { heatmapColor } from '../../../engines/biomechanics/muscles';
import type { FullBodyFrame, FullBodyMuscleFrame } from '../../../engines/biomechanics/full-body';
import rigManifest from '../../../data/biomechanics/anatomy-rig-manifest.json';
import { useBiomechT } from './BiomechanicsI18n';

export type FullBodyViewMode = 'oblique' | 'side' | 'front';

/** HTML-подпись поверх 3D-сцены (сустав с углом или выбранный мышечный пучок). */
export interface FullBody3DLabel {
  id: string;
  kind: 'joint' | 'muscle';
  text: string;
  joint?: string;
  bundleId?: string;
  tone: 'key' | 'selected';
  /** Сторона выноски в оверлее (как колонки плашек в 2D-схеме); center — над точкой. */
  anchor?: 'left' | 'right' | 'center';
}

export interface FullBody3DEquipmentBox {
  /** Высота тумбы (оборудование, не анатомия), см. */
  heightCm: number;
  widthCm?: number;
  depthCm?: number;
  /** Центр тумбы по оси «вперёд» (frame.x → model z), см. */
  forwardCm?: number;
}

/** Императивный API сцены для покадрового экспорта (видео/PNG) без React-перерисовок. */
export interface FullBody3DSceneApi {
  isReady(): boolean;
  /**
   * Синхронно ставит позу и сдвиг корня (координаты модели, метры) и рисует кадр.
   * `exportSize` временно задаёт размер рендера (например 1280×720) — после экспорта вызвать `resetViewport()`.
   */
  renderFrame(
    frame: FullBodyFrame,
    rootOffset?: [number, number, number] | null,
    exportSize?: { width: number; height: number } | null,
  ): void;
  /** Возвращает размер/аспект сцены к контейнеру после экспортного рендера. */
  resetViewport(): void;
  getCanvas(): HTMLCanvasElement | null;
}

export interface BiomechanicsFullBody3DProps {
  frame: FullBodyFrame;
  view: FullBodyViewMode;
  /** Масштаб камеры 1..2.2 (зум + / − / Fit в Motion Studio). */
  zoom: number;
  /** Увеличивается кнопкой Fit — сбрасывает орбиту и дистанцию к пресету ракурса. */
  fitNonce: number;
  selectedBundleId?: string | null;
  selectedJoint?: { joint: string; dof: string | null } | null;
  labels: FullBody3DLabel[];
  showLabels: boolean;
  showPull: boolean;
  showCom: boolean;
  showGrid: boolean;
  /** Порог tensionNorm 0..0.5 для линий тяги; выбранный пучок виден всегда. */
  threshold: number;
  active?: boolean;
  onSelectBundle?: (bundleId: string) => void;
  /** WebGL/GLB недоступны: Motion Studio обязан показать честный 2D-фолбэк. */
  onUnavailable?: () => void;
  /** Тумба/платформа как оборудование сцены (не анатомия): высота/ширина/глубина/перенос, см. */
  equipmentBox?: FullBody3DEquipmentBox | null;
  /** Сдвиг модели в метрах в координатах модели (x — в стороны, y — вверх, z — вперёд). */
  rootOffset?: [number, number, number] | null;
  /** preserveDrawingBuffer для экспорта кадров из canvas (видео/PNG). */
  capture?: boolean;
  /** Императивный API сцены (renderFrame/getCanvas) для экспорта; null при dispose. */
  onSceneReady?: (api: FullBody3DSceneApi | null) => void;
  /** Текст бейджа сцены (по умолчанию — анатомия Motion Studio). */
  badgeText?: string;
  /** Текст подсказки сцены (по умолчанию — подсказка Motion Studio). */
  hintText?: string;
  /** Идентификатор спецификации движения (slug) для отображения реального инвентаря из equipment_atlas.glb. */
  equipmentSlug?: string | null;
}

// ── Риг: rest-позиции и родители из манифеста (public/biomechanics/anatomy_rig_manifest.json) ──

type Vec3Tuple = [number, number, number];

export interface RigRestBone {
  parent: string | null;
  pos: Vec3Tuple;
  restDir: Vec3Tuple;
}

interface ManifestBoneRaw {
  name?: string;
  parent?: string | null;
  pos?: number[];
  restDir?: number[];
}

interface ManifestShape {
  rig?: { bones?: ManifestBoneRaw[] };
}

function tuple3(value: number[] | undefined, fallback: Vec3Tuple): Vec3Tuple {
  const x = Array.isArray(value) && Number.isFinite(value[0]) ? Number(value[0]) : fallback[0];
  const y = Array.isArray(value) && Number.isFinite(value[1]) ? Number(value[1]) : fallback[1];
  const z = Array.isArray(value) && Number.isFinite(value[2]) ? Number(value[2]) : fallback[2];
  return [x, y, z];
}

/** 35 костей рига: имя → parent/pos/restDir из манифеста (используется для rest-направлений). */
export const FULLBODY_RIG_BONES: Readonly<Record<string, RigRestBone>> = (() => {
  const raw = ((rigManifest as unknown as ManifestShape).rig?.bones ?? []) as ManifestBoneRaw[];
  const out: Record<string, RigRestBone> = {};
  for (const bone of raw) {
    if (!bone || typeof bone.name !== 'string' || !bone.name) continue;
    out[bone.name] = {
      parent: typeof bone.parent === 'string' && bone.parent ? bone.parent : null,
      pos: tuple3(bone.pos, [0, 0, 0]),
      restDir: tuple3(bone.restDir, [0, 1, 0]),
    };
  }
  return out;
})();

// ── Поза из FullBodyFrame: чистая детерминированная функция (проверяется тестами) ──

export interface FullBodyBonePose {
  quaternion: [number, number, number, number];
  /** Только для корня Hips (целевой таз); остальные кости сохраняют rest-смещение. */
  position?: Vec3Tuple;
}

export type FullBodyPose = Record<string, FullBodyBonePose>;

type SideKey = 'LEFT' | 'RIGHT' | 'MIDLINE' | 'ANY';

interface JointIndex {
  byJoint: Map<string, Map<string, THREE.Vector3>>;
}

interface BoneRule {
  name: string;
  parent: string | null;
  /** Дочерняя кость манифеста, задающая rest-направление (pos_child − pos_bone). */
  restChild?: string;
  /** Явное rest-направление, если дочерняя кость не анатомична (ключица, пальцы, стопа). */
  restFixed?: Vec3Tuple;
  /** Целевое направление: сустав «от» → сустав «к» (или PELVIS — середина HIP). */
  from?: string;
  fromSide?: SideKey;
  to?: string;
  toSide?: SideKey;
  /** Ось скручивания для корпуса: right − left (плечи) ортогонализуется к направлению «вверх». */
  twist?: { left: string; right: string };
  inherit?: boolean;
  root?: boolean;
}

const POSE_RULES: readonly BoneRule[] = [
  { name: 'Hips', parent: null, root: true },
  { name: 'Spine', parent: 'Hips', restChild: 'Chest', from: 'PELVIS', to: 'LUMBAR_L4_L5', toSide: 'MIDLINE' },
  {
    name: 'Chest',
    parent: 'Spine',
    restChild: 'Neck',
    from: 'LUMBAR_L4_L5',
    fromSide: 'MIDLINE',
    to: 'THORACIC_SPINE',
    toSide: 'MIDLINE',
    twist: { left: 'SHOULDER', right: 'SHOULDER' },
  },
  {
    name: 'Neck',
    parent: 'Chest',
    restChild: 'Head',
    from: 'THORACIC_SPINE',
    fromSide: 'MIDLINE',
    to: 'CERVICAL_SPINE',
    toSide: 'MIDLINE',
  },
  {
    name: 'Head',
    parent: 'Neck',
    from: 'CERVICAL_SPINE',
    fromSide: 'MIDLINE',
    to: 'ATLANTO_AXIAL',
    toSide: 'MIDLINE',
  },
  { name: 'Jaw', parent: 'Head', inherit: true },
  {
    name: 'LeftClavicle',
    parent: 'Chest',
    restFixed: [-1, 0, 0],
    from: 'STERNOCLAVICULAR',
    fromSide: 'LEFT',
    to: 'ACROMIOCLAVICULAR',
    toSide: 'LEFT',
  },
  {
    name: 'RightClavicle',
    parent: 'Chest',
    restFixed: [1, 0, 0],
    from: 'STERNOCLAVICULAR',
    fromSide: 'RIGHT',
    to: 'ACROMIOCLAVICULAR',
    toSide: 'RIGHT',
  },
  { name: 'LeftScapula', parent: 'LeftClavicle', inherit: true },
  { name: 'RightScapula', parent: 'RightClavicle', inherit: true },
  {
    name: 'LeftUpperArm',
    parent: 'Chest',
    restChild: 'LeftForearm',
    from: 'SHOULDER',
    fromSide: 'LEFT',
    to: 'ELBOW',
    toSide: 'LEFT',
  },
  {
    name: 'LeftForearm',
    parent: 'LeftUpperArm',
    restChild: 'LeftHand',
    from: 'ELBOW',
    fromSide: 'LEFT',
    to: 'WRIST',
    toSide: 'LEFT',
  },
  {
    name: 'LeftHand',
    parent: 'LeftForearm',
    restChild: 'LeftFingers1',
    from: 'WRIST',
    fromSide: 'LEFT',
    to: 'FINGER_MCP',
    toSide: 'LEFT',
  },
  {
    name: 'LeftThumb1',
    parent: 'LeftHand',
    restChild: 'LeftThumb2',
    from: 'THUMB_CMC',
    fromSide: 'LEFT',
    to: 'THUMB_MCP',
    toSide: 'LEFT',
  },
  {
    name: 'LeftThumb2',
    parent: 'LeftThumb1',
    restFixed: [-0.3, -1, 0.2],
    from: 'THUMB_MCP',
    fromSide: 'LEFT',
    to: 'THUMB_IP',
    toSide: 'LEFT',
  },
  {
    name: 'LeftFingers1',
    parent: 'LeftHand',
    restChild: 'LeftFingers2',
    from: 'FINGER_MCP',
    fromSide: 'LEFT',
    to: 'FINGER_PIP',
    toSide: 'LEFT',
  },
  {
    name: 'LeftFingers2',
    parent: 'LeftFingers1',
    restFixed: [0, -1, 0],
    from: 'FINGER_PIP',
    fromSide: 'LEFT',
    to: 'FINGER_DIP',
    toSide: 'LEFT',
  },
  {
    name: 'RightUpperArm',
    parent: 'Chest',
    restChild: 'RightForearm',
    from: 'SHOULDER',
    fromSide: 'RIGHT',
    to: 'ELBOW',
    toSide: 'RIGHT',
  },
  {
    name: 'RightForearm',
    parent: 'RightUpperArm',
    restChild: 'RightHand',
    from: 'ELBOW',
    fromSide: 'RIGHT',
    to: 'WRIST',
    toSide: 'RIGHT',
  },
  {
    name: 'RightHand',
    parent: 'RightForearm',
    restChild: 'RightFingers1',
    from: 'WRIST',
    fromSide: 'RIGHT',
    to: 'FINGER_MCP',
    toSide: 'RIGHT',
  },
  {
    name: 'RightThumb1',
    parent: 'RightHand',
    restChild: 'RightThumb2',
    from: 'THUMB_CMC',
    fromSide: 'RIGHT',
    to: 'THUMB_MCP',
    toSide: 'RIGHT',
  },
  {
    name: 'RightThumb2',
    parent: 'RightThumb1',
    restFixed: [0.3, -1, 0.2],
    from: 'THUMB_MCP',
    fromSide: 'RIGHT',
    to: 'THUMB_IP',
    toSide: 'RIGHT',
  },
  {
    name: 'RightFingers1',
    parent: 'RightHand',
    restChild: 'RightFingers2',
    from: 'FINGER_MCP',
    fromSide: 'RIGHT',
    to: 'FINGER_PIP',
    toSide: 'RIGHT',
  },
  {
    name: 'RightFingers2',
    parent: 'RightFingers1',
    restFixed: [0, -1, 0],
    from: 'FINGER_PIP',
    fromSide: 'RIGHT',
    to: 'FINGER_DIP',
    toSide: 'RIGHT',
  },
  {
    name: 'LeftUpperLeg',
    parent: 'Hips',
    restChild: 'LeftLowerLeg',
    from: 'HIP',
    fromSide: 'LEFT',
    to: 'KNEE',
    toSide: 'LEFT',
  },
  {
    name: 'LeftLowerLeg',
    parent: 'LeftUpperLeg',
    restChild: 'LeftFoot',
    from: 'KNEE',
    fromSide: 'LEFT',
    to: 'ANKLE',
    toSide: 'LEFT',
  },
  {
    name: 'LeftFoot',
    parent: 'LeftLowerLeg',
    restChild: 'LeftToe',
    from: 'ANKLE',
    fromSide: 'LEFT',
    to: 'MTP',
    toSide: 'LEFT',
  },
  { name: 'LeftFootArch', parent: 'LeftFoot', inherit: true },
  {
    name: 'LeftToe',
    parent: 'LeftFoot',
    restFixed: [0, 0, 1],
    from: 'MTP',
    fromSide: 'LEFT',
    to: 'TOE_IP',
    toSide: 'LEFT',
  },
  {
    name: 'RightUpperLeg',
    parent: 'Hips',
    restChild: 'RightLowerLeg',
    from: 'HIP',
    fromSide: 'RIGHT',
    to: 'KNEE',
    toSide: 'RIGHT',
  },
  {
    name: 'RightLowerLeg',
    parent: 'RightUpperLeg',
    restChild: 'RightFoot',
    from: 'KNEE',
    fromSide: 'RIGHT',
    to: 'ANKLE',
    toSide: 'RIGHT',
  },
  {
    name: 'RightFoot',
    parent: 'RightLowerLeg',
    restChild: 'RightToe',
    from: 'ANKLE',
    fromSide: 'RIGHT',
    to: 'MTP',
    toSide: 'RIGHT',
  },
  { name: 'RightFootArch', parent: 'RightFoot', inherit: true },
  {
    name: 'RightToe',
    parent: 'RightFoot',
    restFixed: [0, 0, 1],
    from: 'MTP',
    fromSide: 'RIGHT',
    to: 'TOE_IP',
    toSide: 'RIGHT',
  },
  { name: 'Pelvis', parent: 'Hips', inherit: true },
];

/**
 * Перевод позиции из системы FullBodyFrame (x вперёд, y вверх, z вправо) в систему модели рига
 * (x вправо, y вверх, z вперёд): `model = (x = frame.z, y = frame.y, z = frame.x)`.
 */
export function toModelVector(p: { x: number; y: number; z: number } | null | undefined): THREE.Vector3 | null {
  if (!p) return null;
  const { x, y, z } = p;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return new THREE.Vector3(z, y, x);
}

function buildJointIndex(frame: FullBodyFrame): JointIndex {
  const sums = new Map<string, Map<string, { value: THREE.Vector3; count: number }>>();
  for (const joint of frame.joints ?? []) {
    if (!joint || typeof joint.joint !== 'string' || !joint.joint) continue;
    const p = toModelVector(joint.position);
    if (!p) continue;
    const side = String(joint.side || 'MIDLINE');
    let bySide = sums.get(joint.joint);
    if (!bySide) {
      bySide = new Map();
      sums.set(joint.joint, bySide);
    }
    const cur = bySide.get(side);
    if (cur) {
      cur.value.add(p);
      cur.count += 1;
    } else {
      bySide.set(side, { value: p, count: 1 });
    }
  }
  const byJoint = new Map<string, Map<string, THREE.Vector3>>();
  for (const [joint, bySide] of sums) {
    const map = new Map<string, THREE.Vector3>();
    for (const [side, acc] of bySide) map.set(side, acc.value.multiplyScalar(1 / Math.max(1, acc.count)));
    byJoint.set(joint, map);
  }
  return { byJoint };
}

function averageJointVectors(list: THREE.Vector3[]): THREE.Vector3 | null {
  if (!list.length) return null;
  const acc = new THREE.Vector3();
  for (const v of list) acc.add(v);
  return acc.multiplyScalar(1 / list.length);
}

function getJointPosition(index: JointIndex, joint: string, side: SideKey): THREE.Vector3 | null {
  const bySide = index.byJoint.get(joint);
  if (!bySide || bySide.size === 0) return null;
  if (side === 'ANY') return averageJointVectors(Array.from(bySide.values()));
  const direct = bySide.get(side);
  if (direct) return direct.clone();
  if (side === 'MIDLINE') return averageJointVectors(Array.from(bySide.values()));
  const opposite = bySide.get(side === 'LEFT' ? 'RIGHT' : 'LEFT');
  if (opposite) return opposite.clone();
  return averageJointVectors(Array.from(bySide.values()));
}

function isFiniteQuat(q: THREE.Quaternion): boolean {
  return Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z) && Number.isFinite(q.w);
}

function safeQuat(q: THREE.Quaternion): THREE.Quaternion {
  return isFiniteQuat(q) ? q.normalize() : new THREE.Quaternion();
}

function restDirForRule(rule: BoneRule): THREE.Vector3 {
  if (rule.restChild) {
    const own = FULLBODY_RIG_BONES[rule.name]?.pos;
    const child = FULLBODY_RIG_BONES[rule.restChild]?.pos;
    if (own && child) {
      const dir = new THREE.Vector3(child[0] - own[0], child[1] - own[1], child[2] - own[2]);
      if (dir.lengthSq() > 1e-10) return dir.normalize();
    }
  }
  if (rule.restFixed) {
    const fixed = new THREE.Vector3(rule.restFixed[0], rule.restFixed[1], rule.restFixed[2]);
    if (fixed.lengthSq() > 1e-10) return fixed.normalize();
  }
  const manifestDir = FULLBODY_RIG_BONES[rule.name]?.restDir ?? [0, 1, 0];
  const dir = new THREE.Vector3(manifestDir[0], manifestDir[1], manifestDir[2]);
  if (dir.lengthSq() > 1e-10) return dir.normalize();
  return new THREE.Vector3(0, 1, 0);
}

function targetDirectionForRule(rule: BoneRule, index: JointIndex, pelvis: THREE.Vector3): THREE.Vector3 | null {
  if (!rule.from || !rule.to) return null;
  const from = rule.from === 'PELVIS' ? pelvis.clone() : getJointPosition(index, rule.from, rule.fromSide ?? 'ANY');
  const to = getJointPosition(index, rule.to, rule.toSide ?? 'ANY');
  if (!from || !to) return null;
  const dir = to.sub(from);
  if (!Number.isFinite(dir.x) || !Number.isFinite(dir.y) || !Number.isFinite(dir.z)) return null;
  if (dir.lengthSq() < 1e-10) return null;
  return dir;
}

function alignQuaternion(restDir: THREE.Vector3, targetDir: THREE.Vector3): THREE.Quaternion | null {
  const a = restDir.clone();
  const b = targetDir.clone();
  if (a.lengthSq() < 1e-10 || b.lengthSq() < 1e-10) return null;
  a.normalize();
  b.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(a, b);
  return isFiniteQuat(q) ? q.normalize() : null;
}

function twistQuaternion(
  upTarget: THREE.Vector3,
  index: JointIndex,
  twist: { left: string; right: string },
): THREE.Quaternion | null {
  const up = upTarget.clone();
  if (up.lengthSq() < 1e-10) return null;
  up.normalize();
  const left = getJointPosition(index, twist.left, 'LEFT');
  const right = getJointPosition(index, twist.right, 'RIGHT');
  if (!left || !right) return null;
  const rightAxis = right.sub(left);
  rightAxis.addScaledVector(up, -rightAxis.dot(up));
  if (rightAxis.lengthSq() < 1e-8) return null;
  rightAxis.normalize();
  const forwardAxis = new THREE.Vector3().crossVectors(rightAxis, up);
  if (forwardAxis.lengthSq() < 1e-8) return null;
  forwardAxis.normalize();
  const basis = new THREE.Matrix4().makeBasis(rightAxis, up, forwardAxis);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  return isFiniteQuat(q) ? q.normalize() : null;
}

/**
 * Поза 35 костей рига из кадра полного тела:
 *  - модель = (x = frame.z, y = frame.y, z = frame.x);
 *  - `Hips` — корень в целевом тазу (середина HIP LEFT/RIGHT, y ≈ hipY);
 *  - `Q_world` = кватернион из rest-направления к целевому; для Chest — ещё и скручивание по линии плеч;
 *  - `bone.quaternion = inv(parentWorldQ) * Q_world`; ветви с наследованием (Jaw/Pelvis/Scapula/FootArch)
 *    получают локальную identity;
 *  - нулевой/невалидный вектор → identity относительно родителя (без NaN и «взрывов»).
 */
export function computeFullBodyPose(frame: FullBodyFrame): FullBodyPose {
  const index = buildJointIndex(frame);
  const hipLeft = getJointPosition(index, 'HIP', 'LEFT');
  const hipRight = getJointPosition(index, 'HIP', 'RIGHT');
  let pelvis: THREE.Vector3 | null = hipLeft && hipRight ? hipLeft.add(hipRight).multiplyScalar(0.5) : null;
  if (!pelvis) pelvis = getJointPosition(index, 'SACROILIAC', 'ANY');
  if (!pelvis) pelvis = getJointPosition(index, 'LUMBAR_L4_L5', 'MIDLINE');
  if (!pelvis) {
    const restHips = FULLBODY_RIG_BONES.Hips?.pos ?? [0, 0.98, 0];
    pelvis = new THREE.Vector3(restHips[0], restHips[1], restHips[2]);
  }

  const worldQ = new Map<string, THREE.Quaternion>();
  const pose: FullBodyPose = {};
  const identity = new THREE.Quaternion();

  for (const rule of POSE_RULES) {
    const parentWorld = (rule.parent ? worldQ.get(rule.parent) : null) ?? identity;
    if (rule.root) {
      const q = new THREE.Quaternion();
      worldQ.set(rule.name, q);
      pose[rule.name] = { quaternion: [0, 0, 0, 1], position: [pelvis.x, pelvis.y, pelvis.z] };
      continue;
    }
    if (rule.inherit || !rule.from || !rule.to) {
      worldQ.set(rule.name, parentWorld.clone());
      pose[rule.name] = { quaternion: [0, 0, 0, 1] };
      continue;
    }
    const targetDir = targetDirectionForRule(rule, index, pelvis);
    let qWorld: THREE.Quaternion | null = null;
    if (targetDir) {
      if (rule.twist) qWorld = twistQuaternion(targetDir, index, rule.twist);
      if (!qWorld) qWorld = alignQuaternion(restDirForRule(rule), targetDir);
    }
    if (!qWorld) qWorld = parentWorld.clone();
    worldQ.set(rule.name, qWorld);
    const local = safeQuat(parentWorld.clone().invert().multiply(qWorld));
    pose[rule.name] = { quaternion: [local.x, local.y, local.z, local.w] };
  }
  return pose;
}

// ── Камера, материалы и палитра 3D-сцены (тёмный blueprint-стиль Motion Studio) ──

const FULLBODY_CAMERA_PRESETS: Record<FullBodyViewMode, { pos: Vec3Tuple; target: Vec3Tuple }> = {
  // 3/4: общий план всего тела (рост ~1.7 м), target y≈1.0, дистанция ~3.2–3.8
  oblique: { pos: [2.2, 1.4, 2.35], target: [0, 1.0, 0.02] },
  // Сбоку: камера слева от модели (вперёд +z — вправо на экране, как u=x в 2D-фолбэке)
  side: { pos: [-3.2, 1.06, 0], target: [0, 1.0, 0.02] },
  // Спереди: камера перед моделью (+z — лицо), правое плечо справа на экране (u=z)
  front: { pos: [0, 1.08, 3.2], target: [0, 1.0, 0.02] },
};

const CAMERA_MIN_DISTANCE = 0.9;
const CAMERA_MAX_DISTANCE = 8;
const SKIN_ALPHA = 0.14;
const FLESH_HEX = '#a14238';
const FLESH_COLOR = new THREE.Color(FLESH_HEX);
const SELECTED_AMBER_HEX = '#fbbf24';
const SELECTED_AMBER = new THREE.Color(SELECTED_AMBER_HEX);
const SELECTED_EMISSIVE = new THREE.Color('#f59e0b');
const COM_COLOR_HEX = '#00e68a';

const HEAT_COLOR_CACHE = new Map<number, THREE.Color>();

function heatColorFor(activation: number): THREE.Color {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(activation) ? activation : 0));
  const key = Math.round(clamped * 1000) / 1000;
  let color = HEAT_COLOR_CACHE.get(key);
  if (!color) {
    color = new THREE.Color(heatmapColor(key));
    HEAT_COLOR_CACHE.set(key, color);
  }
  return color;
}

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

function presetDistance(view: FullBodyViewMode): number {
  const preset = FULLBODY_CAMERA_PRESETS[view] ?? FULLBODY_CAMERA_PRESETS.oblique;
  const dx = preset.pos[0] - preset.target[0];
  const dy = preset.pos[1] - preset.target[1];
  const dz = preset.pos[2] - preset.target[2];
  return Math.max(1, Math.hypot(dx, dy, dz));
}

function clampZoom(zoom: number): number {
  const n = Number.isFinite(zoom) ? zoom : 1;
  return Math.max(0.6, Math.min(2.4, n));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function disposeMaterialSet(
  material: THREE.Material | THREE.Material[],
  seenMats: Set<THREE.Material>,
  seenTextures: Set<THREE.Texture>,
): void {
  const list = Array.isArray(material) ? material : [material];
  for (const mat of list) {
    if (!mat || seenMats.has(mat)) continue;
    seenMats.add(mat);
    const record = mat as unknown as Record<string, unknown>;
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
      const tex = record[key] as THREE.Texture | undefined;
      if (tex && typeof tex.dispose === 'function' && !seenTextures.has(tex)) {
        seenTextures.add(tex);
        tex.dispose();
      }
    }
    mat.dispose();
  }
}

function disposeObjectTree(root: THREE.Object3D): void {
  const seenMats = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) disposeMaterialSet(mesh.material, seenMats, seenTextures);
  });
}

interface MuscleEntry {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
}

interface PullLineEntry {
  line: THREE.Line;
  geom: THREE.BufferGeometry;
  mat: THREE.LineBasicMaterial;
}

interface FullBodyEquipEntry {
  obj: THREE.Object3D;
  size: THREE.Vector3;
  min: THREE.Vector3;
  baseRot: THREE.Euler;
}

const FULLBODY_EQUIP_NODES = [
  'equip_barbell',
  'equip_dumbbell',
  'equip_bench_pad',
  'equip_incline_bench',
  'equip_cable_stack',
  'equip_pullup_rig',
  'equip_dip_station',
  'equip_plyo_platform',
  'equip_split_squat_stand',
  'equip_leg_press',
  'equip_pec_deck',
  'equip_arm_implement',
] as const;

function longestAxisFB(size: THREE.Vector3): 'x' | 'y' | 'z' {
  if (size.x >= size.y && size.x >= size.z) return 'x';
  if (size.y >= size.x && size.y >= size.z) return 'y';
  return 'z';
}

function measureEquipFB(obj: THREE.Object3D): { size: THREE.Vector3; min: THREE.Vector3 } {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) box.getSize(size);
  return { size, min: box.min.clone() };
}

interface SceneController {
  applyVisuals: (overrideFrame?: FullBodyFrame, overrideRoot?: [number, number, number] | null) => void;
  applyCamera: (view: FullBodyViewMode, zoom: number, fitNonce: number) => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

const CORNER_CLASSES = ['bm-3d-corner--tl', 'bm-3d-corner--tr', 'bm-3d-corner--bl', 'bm-3d-corner--br'] as const;

function computeLabelPoints(frame: FullBodyFrame, labels: readonly FullBody3DLabel[]): Map<string, THREE.Vector3> {
  const index = buildJointIndex(frame);
  const musclesById = new Map<string, FullBodyMuscleFrame>();
  for (const m of frame.muscles ?? []) {
    if (m && typeof m.bundleId === 'string') musclesById.set(m.bundleId, m);
  }
  const out = new Map<string, THREE.Vector3>();
  for (const label of labels) {
    if (label.kind === 'joint' && label.joint) {
      const p = getJointPosition(index, label.joint, 'ANY');
      if (p) out.set(label.id, p);
    } else if (label.kind === 'muscle' && label.bundleId) {
      const muscle = musclesById.get(label.bundleId);
      const origin = toModelVector(muscle?.pullLine?.origin);
      const insertion = toModelVector(muscle?.pullLine?.insertion);
      if (origin && insertion) out.set(label.id, origin.add(insertion).multiplyScalar(0.5));
    }
  }
  return out;
}

function visibleInHierarchy(object: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = object;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

export const BiomechanicsFullBody3D: React.FC<BiomechanicsFullBody3DProps> = (props) => {
  const { L } = useBiomechT();
  const stageRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<SceneController | null>(null);
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const propsRef = useRef(props);
  propsRef.current = props;
  const [modelReady, setModelReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  // Один раз на монтирование: renderer, сцена, свет, сетка, загрузка GLB, rAF, raycast, dispose.
  useEffect(() => {
    const stage = stageRef.current;
    const mount = mountRef.current;
    if (!stage || !mount) return undefined;

    const notifyUnavailable = () => {
      setUnavailable(true);
      propsRef.current.onUnavailable?.();
    };

    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      notifyUnavailable();
      return undefined;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: propsRef.current.capture === true,
      });
    } catch {
      notifyUnavailable();
      return undefined;
    }

    let disposed = false;
    let running = false;
    let activeProp = propsRef.current.active !== false;
    let visibleInViewport = true;
    let viewWidth = Math.max(1, stage.clientWidth || 360);
    let viewHeight = Math.max(1, stage.clientHeight || 360);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(viewWidth, viewHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor('#050b16', 1);
    const canvas = renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'motion-3d-canvas');
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b16');
    scene.fog = new THREE.Fog('#050b16', 6, 15);

    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      const envScene = new RoomEnvironment();
      envRT = pmrem.fromScene(envScene, 0.04);
      // PMREM уже отрендерен в render target — геометрии/материалы окружения освобождаем сразу.
      disposeObjectTree(envScene);
      scene.environment = envRT.texture;
    } catch {
      envRT = null;
    }

    // Свет: hemisphere + key (тёплый) / cyan fill / amber rim.
    const hemi = new THREE.HemisphereLight('#d9e6f5', '#0a1020', 0.75);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#fff1e0', 1.55);
    keyLight.position.set(2.6, 4.2, 3.6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.65);
    fillLight.position.set(-2.6, 1.6, 1.8);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#f59e0b', 0.5);
    rimLight.position.set(0.4, 2.2, -3.2);
    scene.add(rimLight);

    // Blueprint-сетка пола: крупная (100 мм) и мелкая (50 мм), обе скрываются тумблером «Сетка».
    const gridGroup = new THREE.Group();
    const gridMajor = new THREE.GridHelper(6, 30, '#1b2a44', '#0d1729');
    gridMajor.position.y = 0;
    gridGroup.add(gridMajor);
    const gridMinor = new THREE.GridHelper(6, 60, '#0a1220', '#08101c');
    gridMinor.position.y = 0.001;
    const gridMinorMat = gridMinor.material as THREE.Material;
    gridMinorMat.transparent = true;
    gridMinorMat.opacity = 0.5;
    gridMinorMat.depthWrite = false;
    gridGroup.add(gridMinor);
    scene.add(gridGroup);

    const camera = new THREE.PerspectiveCamera(38, viewWidth / viewHeight, 0.05, 40);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = CAMERA_MIN_DISTANCE;
    controls.maxDistance = CAMERA_MAX_DISTANCE;
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.target.set(...FULLBODY_CAMERA_PRESETS.oblique.target);
    camera.position.set(...FULLBODY_CAMERA_PRESETS.oblique.pos);
    controls.enabled = propsRef.current.active !== false;
    controls.update();

    const root = new THREE.Group();
    scene.add(root);

    // Плиометрическая платформа (оборудование сцены, не анатомия): матовый корпус,
    // резиновый верхний настил, угловые опоры и тонкий cyan-кант безопасности.
    const equipmentBoxGroup = new THREE.Group();
    equipmentBoxGroup.visible = false;
    scene.add(equipmentBoxGroup);
    const boxUnitGeom = new THREE.BoxGeometry(1, 1, 1);
    const boxBodyMat = new THREE.MeshStandardMaterial({
      color: '#1b2434',
      roughness: 0.7,
      metalness: 0.18,
      emissive: '#07111e',
      emissiveIntensity: 0.2,
    });
    const boxPadMat = new THREE.MeshStandardMaterial({
      color: '#0d131d',
      roughness: 0.88,
      metalness: 0.04,
    });
    const boxTrimMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      roughness: 0.34,
      metalness: 0.42,
      emissive: '#0c4a6e',
      emissiveIntensity: 0.45,
    });
    const boxBodyMesh = new THREE.Mesh(boxUnitGeom, boxBodyMat);
    const boxTopMesh = new THREE.Mesh(boxUnitGeom, boxPadMat);
    const boxTrimMesh = new THREE.Mesh(boxUnitGeom, boxTrimMat);
    const boxFeet = [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => {
        const foot = new THREE.Mesh(boxUnitGeom, boxPadMat);
        foot.userData.footSign = [sx, sz];
        return foot;
      }),
    );
    equipmentBoxGroup.add(boxBodyMesh, boxTopMesh, boxTrimMesh, ...boxFeet);

    const applyEquipmentBox = (box: FullBody3DEquipmentBox | null | undefined) => {
      const heightCm = Number.isFinite(box?.heightCm) ? Number(box?.heightCm) : 0;
      if (!box || heightCm <= 0) {
        equipmentBoxGroup.visible = false;
        return;
      }
      const heightM = Math.max(0.05, Math.min(2.2, heightCm / 100));
      const widthCm = Number.isFinite(box.widthCm) ? Number(box.widthCm) : 60;
      const depthCm = Number.isFinite(box.depthCm) ? Number(box.depthCm) : 45;
      const forwardCm = Number.isFinite(box.forwardCm) ? Number(box.forwardCm) : 0;
      const widthM = Math.max(0.2, Math.min(2, widthCm / 100));
      const depthM = Math.max(0.2, Math.min(2, depthCm / 100));
      const forwardM = Math.max(-2, Math.min(2, forwardCm / 100));
      const footH = Math.min(0.02, heightM * 0.12);
      const padH = Math.min(0.022, heightM * 0.14);
      const trimH = Math.min(0.012, heightM * 0.08);
      const bodyH = Math.max(0.01, heightM - footH - padH);
      boxBodyMesh.scale.set(widthM * 0.96, bodyH, depthM * 0.96);
      boxBodyMesh.position.set(0, footH + bodyH * 0.5, forwardM);
      boxTrimMesh.scale.set(widthM, trimH, depthM);
      boxTrimMesh.position.set(0, heightM - padH - trimH * 0.25, forwardM);
      boxTopMesh.scale.set(widthM * 0.99, padH, depthM * 0.99);
      boxTopMesh.position.set(0, heightM - padH * 0.5, forwardM);
      for (const foot of boxFeet) {
        const [sx, sz] = foot.userData.footSign as [number, number];
        const fw = Math.min(0.09, widthM * 0.22);
        const fd = Math.min(0.09, depthM * 0.22);
        foot.scale.set(fw, footH, fd);
        foot.position.set(sx * (widthM * 0.48 - fw * 0.5), footH * 0.5, forwardM + sz * (depthM * 0.48 - fd * 0.5));
      }
      equipmentBoxGroup.visible = true;
    };

    const pullGroup = new THREE.Group();
    pullGroup.renderOrder = 3;
    scene.add(pullGroup);

    // Выбранный пучок: amber-лента + стрелка (кастомная геометрия, не примитив) + точки origin/insertion.
    const ribbonGeom = new THREE.BufferGeometry();
    ribbonGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3));
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: SELECTED_AMBER_HEX,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeom, ribbonMat);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.renderOrder = 5;
    ribbonMesh.visible = false;
    scene.add(ribbonMesh);

    const endpointsGeom = new THREE.BufferGeometry();
    endpointsGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
    const endpointsMat = new THREE.PointsMaterial({
      color: '#fde68a',
      size: 8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const endpointsPoints = new THREE.Points(endpointsGeom, endpointsMat);
    endpointsPoints.frustumCulled = false;
    endpointsPoints.renderOrder = 6;
    endpointsPoints.visible = false;
    scene.add(endpointsPoints);

    // ЦМ: кольцо в горизонтальной плоскости + перекрестие (линии, не меши).
    const comGroup = new THREE.Group();
    const comMat = new THREE.LineBasicMaterial({
      color: COM_COLOR_HEX,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055));
    }
    const comRing = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPts), comMat);
    comRing.renderOrder = 6;
    comGroup.add(comRing);
    const comCross = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.055, 0, 0),
        new THREE.Vector3(0.055, 0, 0),
        new THREE.Vector3(0, 0, -0.055),
        new THREE.Vector3(0, 0, 0.055),
        new THREE.Vector3(0, -0.07, 0),
        new THREE.Vector3(0, 0.14, 0),
      ]),
      comMat,
    );
    comCross.renderOrder = 6;
    comGroup.add(comCross);
    comGroup.visible = false;
    scene.add(comGroup);

    // Маркер выбранного сустава (точка, не меш).
    const jointMarkerGeom = new THREE.BufferGeometry();
    jointMarkerGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const jointMarkerMat = new THREE.PointsMaterial({
      color: '#38bdf8',
      size: 9,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const jointMarker = new THREE.Points(jointMarkerGeom, jointMarkerMat);
    jointMarker.frustumCulled = false;
    jointMarker.renderOrder = 6;
    jointMarker.visible = false;
    scene.add(jointMarker);

    const muscles = new Map<string, MuscleEntry>();
    const skinMeshes: THREE.Mesh[] = [];
    const skeletonMeshes: THREE.Mesh[] = [];
    const bones = new Map<string, THREE.Object3D>();
    const pullLines = new Map<string, PullLineEntry>();
    const equipNodes = new Map<string, FullBodyEquipEntry>();
    let equipmentRoot: THREE.Group | null = null;
    let equipBarbell: THREE.Object3D | null = null;
    let equipBarbellAxis: 'x' | 'y' | 'z' = 'y';
    let equipDumbbellLeft: THREE.Object3D | null = null;
    let equipDumbbellRight: THREE.Object3D | null = null;
    let equipDumbbellAxis: 'x' | 'y' | 'z' = 'x';
    let modelReadyFlag = false;
    let equipReadyFlag = false;

    // Буферы для rAF (без аллокаций в кадре).
    const scratchVec = new THREE.Vector3();
    const scratchDir = new THREE.Vector3();
    const scratchMid = new THREE.Vector3();
    const scratchView = new THREE.Vector3();
    const scratchSide = new THREE.Vector3();
    const scratchCorner = new THREE.Vector3();
    const labelPoints = new Map<string, THREE.Vector3>();
    let selectedSegment: { from: THREE.Vector3; to: THREE.Vector3 } | null = null;

    let lastView: FullBodyViewMode | null = null;
    let lastFitNonce = -1;

    // Сдвиг корня (траектория таза) применяется и к оверлеям (ЦМ, линии тяги, маркер, подписи),
    // и к камере — иначе маркеры «отстают» от тела, а высокий подъём выходит из кадра.
    const appliedRootShift = new THREE.Vector3(0, 0, 0);
    const rootShiftVec = new THREE.Vector3(0, 0, 0);
    const shiftCameraByRoot = (next: THREE.Vector3) => {
      const dx = next.x - appliedRootShift.x;
      const dy = next.y - appliedRootShift.y;
      const dz = next.z - appliedRootShift.z;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-5) return;
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
      controls.target.x += dx;
      controls.target.y += dy;
      controls.target.z += dz;
      controls.update();
      camera.updateMatrixWorld();
      appliedRootShift.copy(next);
    };

    type LabelLayoutItem = { el: HTMLDivElement; px: number; py: number; anchor: string; width: number };
    const labelLayout: LabelLayoutItem[] = [];

    const updateLabels = () => {
      if (!propsRef.current.showLabels) return;
      labelLayout.length = 0;
      for (const [id, el] of labelElsRef.current) {
        const point = labelPoints.get(id);
        if (!point) {
          el.style.visibility = 'hidden';
          continue;
        }
        scratchVec.copy(point).project(camera);
        if (
          !Number.isFinite(scratchVec.x) ||
          !Number.isFinite(scratchVec.y) ||
          !Number.isFinite(scratchVec.z) ||
          scratchVec.z > 1 ||
          scratchVec.z < -1
        ) {
          el.style.visibility = 'hidden';
          continue;
        }
        const px = (scratchVec.x * 0.5 + 0.5) * viewWidth;
        const py = (-scratchVec.y * 0.5 + 0.5) * viewHeight;
        const text = el.textContent ?? '';
        const estWidth = Math.min(viewWidth - 16, Math.max(34, text.length * 6.4 + 16));
        const rawAnchor = el.getAttribute('data-motion-3d-anchor') ?? 'center';
        // Центральные подписи (выбранный пучок / сустав вне боковых колонок) уводим в ближайшую колонку,
        // чтобы длинный bundleId не перекрывал подписи суставов.
        const anchor = rawAnchor === 'center' ? (px >= viewWidth / 2 ? 'right' : 'left') : rawAnchor;
        labelLayout.push({ el, px, py, anchor, width: estWidth });
      }
      // Боковые подписи (как колонки плашек в SVG): якорь слева/справа от сустава + разведение по вертикали.
      for (const side of ['left', 'right'] as const) {
        const group = labelLayout.filter((it) => it.anchor === side).sort((a, b) => a.py - b.py);
        if (group.length === 0) continue;
        const gap = 24;
        const minY = 16;
        const maxY = Math.max(minY, viewHeight - 16);
        const ys = group.map((it) => Math.max(minY, Math.min(maxY, it.py)));
        for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
        for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap);
        if (ys[0] < minY) {
          const shift = minY - ys[0];
          for (let i = 0; i < ys.length; i++) ys[i] += shift;
        }
        for (let i = 0; i < ys.length; i++) ys[i] = Math.min(ys[i], maxY);
        group.forEach((it, i) => {
          let x = side === 'left' ? it.px - 10 : it.px + 10;
          x = side === 'left' ? Math.max(x, it.width + 8) : Math.min(x, viewWidth - it.width - 8);
          x = Math.max(6, Math.min(viewWidth - 6, x));
          it.el.style.visibility = 'visible';
          it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${ys[i].toFixed(1)}px, 0) translate(${
            side === 'left' ? '-100%' : '0'
          }, -50%)`;
        });
      }
      // Центральные подписи (выбранный пучок / сустав вне боковых колонок) — над точкой.
      for (const it of labelLayout) {
        if (it.anchor === 'left' || it.anchor === 'right') continue;
        const x = Math.max(it.width / 2 + 6, Math.min(viewWidth - it.width / 2 - 6, it.px));
        const y = Math.max(14, Math.min(viewHeight - 10, it.py));
        it.el.style.visibility = 'visible';
        it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -135%)`;
      }
    };

    const updateRibbon = () => {
      if (!ribbonMesh.visible || !selectedSegment) return;
      const from = selectedSegment.from;
      const to = selectedSegment.to;
      scratchDir.subVectors(to, from);
      const len = scratchDir.length();
      if (!(len > 1e-5)) {
        ribbonMesh.visible = false;
        endpointsPoints.visible = false;
        return;
      }
      scratchDir.divideScalar(len);
      scratchMid.addVectors(from, to).multiplyScalar(0.5);
      scratchView.subVectors(scratchMid, camera.position).normalize();
      scratchSide.crossVectors(scratchDir, scratchView);
      if (scratchSide.lengthSq() < 1e-8) scratchSide.set(1, 0, 0);
      else scratchSide.normalize();
      const halfW = 0.024;
      const attr = ribbonGeom.getAttribute('position') as THREE.BufferAttribute;
      const push = (index: number, base: THREE.Vector3, along: number, lateral: number, tipDir = 0) => {
        scratchCorner
          .copy(base)
          .addScaledVector(scratchDir, along + tipDir)
          .addScaledVector(scratchSide, lateral);
        attr.setXYZ(index, scratchCorner.x, scratchCorner.y, scratchCorner.z);
      };
      // Квад: from → to (2 треугольника).
      push(0, from, 0, -halfW);
      push(1, from, 0, halfW);
      push(2, to, 0, halfW);
      push(3, from, 0, -halfW);
      push(4, to, 0, halfW);
      push(5, to, 0, -halfW);
      // Наконечник-стрелка на конце origin (направление insertion → origin).
      push(6, to, 0.03, 0, 0);
      push(7, to, -0.075, -0.07, 0);
      push(8, to, -0.075, 0.07, 0);
      attr.needsUpdate = true;

      const epAttr = endpointsGeom.getAttribute('position') as THREE.BufferAttribute;
      epAttr.setXYZ(0, from.x, from.y, from.z);
      epAttr.setXYZ(1, to.x, to.y, to.z);
      epAttr.needsUpdate = true;
    };

    const tick = () => {
      if (!running || disposed) return;
      state.rafId = requestAnimationFrame(tick);
      controls.update();
      camera.updateMatrixWorld();
      updateLabels();
      updateRibbon();
      renderer.render(scene, camera);
    };

    const shouldRun = (): boolean =>
      !disposed && activeProp && visibleInViewport && typeof document !== 'undefined' && !document.hidden;

    const syncLoop = () => {
      if (shouldRun()) {
        if (!running) {
          running = true;
          state.rafId = requestAnimationFrame(tick);
        }
      } else if (running) {
        running = false;
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
    };

    const ensurePullLine = (bundleId: string): PullLineEntry => {
      const existing = pullLines.get(bundleId);
      if (existing) return existing;
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.8,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geom, mat);
      line.frustumCulled = false;
      line.renderOrder = 3;
      pullGroup.add(line);
      const entry: PullLineEntry = { line, geom, mat };
      pullLines.set(bundleId, entry);
      return entry;
    };

    const applyVisuals = (overrideFrame?: FullBodyFrame, overrideRoot?: [number, number, number] | null) => {
      const current = propsRef.current;
      const frame = overrideFrame ?? current.frame;

      // 0) Корневой сдвиг модели (траектория таза клипа) и тумба-оборудование.
      const rawRoot = overrideRoot !== undefined ? overrideRoot : current.rootOffset;
      if (rawRoot && rawRoot.length === 3 && rawRoot.every((v) => Number.isFinite(v))) {
        root.position.set(rawRoot[0], rawRoot[1], rawRoot[2]);
        rootShiftVec.set(rawRoot[0], rawRoot[1], rawRoot[2]);
      } else {
        root.position.set(0, 0, 0);
        rootShiftVec.set(0, 0, 0);
      }
      shiftCameraByRoot(rootShiftVec);
      applyEquipmentBox(current.equipmentBox);

      // 0b) Реальный инвентарь из equipment_atlas.glb по spec slug (только когда не перекрыт тумбой ClipEditor).
      if (equipReadyFlag && equipmentRoot) {
        const slug = String(current.equipmentSlug ?? '').toLowerCase();
        for (const entry of equipNodes.values()) {
          entry.obj.traverse((o) => {
            o.visible = false;
          });
        }
        if (equipDumbbellLeft) equipDumbbellLeft.visible = false;
        if (equipDumbbellRight) equipDumbbellRight.visible = false;
        const showEquipNode = (name: string, x: number, groundY: number, z: number, rotY = 0, scaleY = 1) => {
          const entry = equipNodes.get(name);
          if (!entry) return;
          entry.obj.traverse((o) => {
            o.visible = true;
          });
          entry.obj.rotation.set(entry.baseRot.x, rotY, entry.baseRot.z);
          entry.obj.scale.set(1, scaleY, 1);
          entry.obj.position.set(x, groundY - entry.min.y * scaleY, z);
        };
        const hasBoxOverride =
          Number.isFinite(current.equipmentBox?.heightCm) && Number(current.equipmentBox?.heightCm) > 0;
        const jointIdx = buildJointIndex(frame);
        const lWr = getJointPosition(jointIdx, 'WRIST', 'LEFT');
        const rWr = getJointPosition(jointIdx, 'WRIST', 'RIGHT');
        const lSh = getJointPosition(jointIdx, 'SHOULDER', 'LEFT');
        const rSh = getJointPosition(jointIdx, 'SHOULDER', 'RIGHT');
        const midPos = (a: THREE.Vector3 | null, b: THREE.Vector3 | null): THREE.Vector3 | null =>
          a && b
            ? a.clone().add(b).multiplyScalar(0.5).add(rootShiftVec)
            : a
              ? a.clone().add(rootShiftVec)
              : b
                ? b.clone().add(rootShiftVec)
                : null;
        const isDumbbell = slug.includes('dumbbell') || slug.includes('lateral_raise') || slug.includes('bulgarian');
        const isPullUp = slug.includes('pull_up') || slug.includes('pullup');
        const isDip = slug.includes('dip');
        const isBench = slug.includes('bench');
        const isHipThrust = slug.includes('hip_thrust');
        const isLegPress = slug.includes('leg_press');
        const isCable = slug.includes('cable') || slug.includes('pushdown');
        const isStepUp = slug.includes('step_up');
        // Note: FullBodyFrame models supine/reclined specs in an upright kinematic frame, so bench/leg-press
        // racks that would clip an upright pelvis are omitted here (full supine/reclined IK renders in Biomechanics3DView).
        const isBarbell =
          !isDumbbell &&
          !isPullUp &&
          !isDip &&
          !isBench &&
          !isHipThrust &&
          !isLegPress &&
          !isCable &&
          (slug.includes('barbell') ||
            slug.includes('squat') ||
            slug.includes('deadlift') ||
            slug.includes('overhead') ||
            slug.includes('press') ||
            slug.includes('row') ||
            slug.includes('curl') ||
            slug.includes('snatch') ||
            slug.includes('clean'));
        if (isStepUp && !hasBoxOverride) {
          const plat = equipNodes.get('equip_plyo_platform');
          const sy = plat && plat.size.y > 0.01 ? 0.4 / plat.size.y : 1;
          showEquipNode('equip_plyo_platform', 0, 0, 0.52, 0, sy);
        }
        if (isCable && equipNodes.has('equip_cable_stack')) {
          showEquipNode(
            'equip_cable_stack',
            0,
            0,
            slug.includes('fly') ? -1.1 : 1.15,
            slug.includes('fly') ? 0 : Math.PI,
            1,
          );
        }
        if (slug.includes('bulgarian')) {
          showEquipNode('equip_split_squat_stand', 0, 0, 0, 0, 1);
        }
        if (isPullUp) {
          showEquipNode('equip_pullup_rig', 0, 0, 0, 0, 1);
        }
        if (isDip) {
          showEquipNode('equip_dip_station', 0, 0, 0, 0, 1);
        }
        if (isBarbell && equipBarbell) {
          let barPt: THREE.Vector3 | null = null;
          if (slug.includes('back_squat')) {
            const ms = midPos(lSh, rSh);
            if (ms) barPt = new THREE.Vector3(ms.x, ms.y + 0.05, ms.z - 0.08);
          } else if (slug.includes('front_squat')) {
            const ms = midPos(lSh, rSh);
            if (ms) barPt = new THREE.Vector3(ms.x, ms.y + 0.03, ms.z + 0.09);
          } else {
            barPt = midPos(lWr, rWr) ?? midPos(lSh, rSh);
          }
          if (barPt) {
            equipBarbell.traverse((o) => {
              o.visible = true;
            });
            if (equipBarbellAxis === 'y') equipBarbell.rotation.set(0, 0, Math.PI / 2);
            else if (equipBarbellAxis === 'z') equipBarbell.rotation.set(0, Math.PI / 2, 0);
            else equipBarbell.rotation.set(0, 0, 0);
            equipBarbell.position.copy(barPt);
          }
        }
        if (isDumbbell) {
          for (const [wr, db] of [
            [lWr, equipDumbbellLeft],
            [rWr, equipDumbbellRight],
          ] as const) {
            if (!wr || !db) continue;
            db.traverse((o) => {
              o.visible = true;
            });
            db.position.copy(wr).add(rootShiftVec);
            if (equipDumbbellAxis === 'x') db.rotation.set(0, Math.PI / 2, 0);
            else if (equipDumbbellAxis === 'y') db.rotation.set(Math.PI / 2, 0, 0);
            else db.rotation.set(0, 0, 0);
          }
        }
      }

      // 1) Поза 35 костей из кадра.
      if (modelReadyFlag) {
        const pose = computeFullBodyPose(frame);
        for (const [name, bonePose] of Object.entries(pose)) {
          const bone = bones.get(name);
          if (!bone) continue;
          if (bonePose.position) {
            bone.position.set(bonePose.position[0], bonePose.position[1], bonePose.position[2]);
          }
          const q = bonePose.quaternion;
          bone.quaternion.set(q[0], q[1], q[2], q[3]);
        }
      }

      // 2) Мышцы: тёплый flesh → Heatmap по activationNorm; выбранный — amber + усиление, остальные приглушены.
      const activationByBundle = new Map<string, number>();
      for (const m of frame.muscles ?? []) {
        if (!m || typeof m.bundleId !== 'string') continue;
        const raw = Number.isFinite(m.activationNorm)
          ? Number(m.activationNorm)
          : Number.isFinite(m.tensionNorm)
            ? Number(m.tensionNorm)
            : 0;
        activationByBundle.set(m.bundleId, clamp01(raw));
      }
      const selectedId = current.selectedBundleId ?? null;
      for (const [id, entry] of muscles) {
        const act = activationByBundle.get(id) ?? 0;
        const heat = heatColorFor(act);
        const material = entry.material;
        if (selectedId && id === selectedId) {
          material.color.copy(SELECTED_AMBER).lerp(heat, 0.25 * act);
          material.emissive.copy(SELECTED_EMISSIVE);
          material.emissiveIntensity = 0.95 + 0.85 * act;
          material.roughness = 0.36;
          material.metalness = 0.04;
        } else {
          // Тёплый flesh-тон для неактивных мышц, плавный переход в палитру Heatmap с ростом активации.
          const mix = clamp01((act - 0.1) / 0.35);
          const color = material.color as THREE.Color;
          color.copy(FLESH_COLOR).lerp(heat, mix);
          material.emissive.copy(heat);
          material.emissiveIntensity = 0.08 + 0.72 * act;
          if (selectedId) {
            color.multiplyScalar(0.64);
            material.emissiveIntensity *= 0.6;
          }
          material.roughness = 0.44;
          material.metalness = 0.02;
          material.envMapIntensity = 1.15;
        }
      }

      // 3) Линии тяги PULL: insertion → origin; порог tensionNorm; выбранный пучок виден всегда.
      const threshold = Math.max(0, Math.min(0.5, Number.isFinite(current.threshold) ? current.threshold : 0));
      const seenPullIds = new Set<string>();
      selectedSegment = null;
      for (const m of frame.muscles ?? []) {
        if (!m || typeof m.bundleId !== 'string' || !m.pullLine) continue;
        const origin = toModelVector(m.pullLine.origin);
        const insertion = toModelVector(m.pullLine.insertion);
        if (!origin || !insertion) continue;
        const id = m.bundleId;
        seenPullIds.add(id);
        const entry = ensurePullLine(id);
        const tension = clamp01(m.tensionNorm);
        const isSelected = selectedId === id;
        const visible = current.showPull && (isSelected || tension >= threshold);
        entry.line.visible = visible;
        const posAttr = entry.geom.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, insertion.x + rootShiftVec.x, insertion.y + rootShiftVec.y, insertion.z + rootShiftVec.z);
        posAttr.setXYZ(1, origin.x + rootShiftVec.x, origin.y + rootShiftVec.y, origin.z + rootShiftVec.z);
        posAttr.needsUpdate = true;
        if (isSelected) {
          entry.mat.color.set(SELECTED_AMBER_HEX);
          entry.mat.opacity = 1;
          entry.mat.blending = THREE.NormalBlending;
          if (visible) {
            selectedSegment = {
              from: insertion.clone().add(rootShiftVec),
              to: origin.clone().add(rootShiftVec),
            };
          }
        } else {
          entry.mat.color.set(heatmapColor(clamp01(m.activationNorm)));
          entry.mat.opacity = 0.28 + 0.55 * tension;
          entry.mat.blending = THREE.AdditiveBlending;
        }
      }
      for (const [id, entry] of pullLines) {
        if (!seenPullIds.has(id)) entry.line.visible = false;
      }
      const ribbonVisible = !!current.showPull && !!selectedSegment;
      ribbonMesh.visible = ribbonVisible;
      endpointsPoints.visible = ribbonVisible;

      // 4) ЦМ.
      const com = toModelVector(frame.centerOfMass);
      if (com) {
        comGroup.position.set(com.x + rootShiftVec.x, com.y + rootShiftVec.y, com.z + rootShiftVec.z);
        comGroup.visible = current.showCom;
      } else {
        comGroup.visible = false;
      }

      // 5) Маркер выбранного сустава.
      const selectedJointName = current.selectedJoint?.joint;
      if (selectedJointName) {
        const index = buildJointIndex(frame);
        const jointPos = getJointPosition(index, selectedJointName, 'ANY');
        if (jointPos) {
          const attr = jointMarkerGeom.getAttribute('position') as THREE.BufferAttribute;
          attr.setXYZ(0, jointPos.x + rootShiftVec.x, jointPos.y + rootShiftVec.y, jointPos.z + rootShiftVec.z);
          attr.needsUpdate = true;
          jointMarker.visible = true;
        } else {
          jointMarker.visible = false;
        }
      } else {
        jointMarker.visible = false;
      }

      // 6) Сетка.
      gridGroup.visible = current.showGrid;

      // 7) Точки HTML-подписей (проецируются в rAF).
      labelPoints.clear();
      const computed = computeLabelPoints(frame, current.labels ?? []);
      for (const [id, p] of computed) labelPoints.set(id, p.add(rootShiftVec));
      updateLabels();
      updateRibbon();
    };

    const applyCamera = (view: FullBodyViewMode, zoom: number, fitNonce: number) => {
      const preset = FULLBODY_CAMERA_PRESETS[view] ?? FULLBODY_CAMERA_PRESETS.oblique;
      const reset = view !== lastView || fitNonce !== lastFitNonce;
      lastView = view;
      lastFitNonce = fitNonce;
      if (reset) {
        camera.position.set(
          preset.pos[0] + appliedRootShift.x,
          preset.pos[1] + appliedRootShift.y,
          preset.pos[2] + appliedRootShift.z,
        );
        controls.target.set(
          preset.target[0] + appliedRootShift.x,
          preset.target[1] + appliedRootShift.y,
          preset.target[2] + appliedRootShift.z,
        );
      }
      const offset = camera.position.clone().sub(controls.target);
      if (offset.lengthSq() < 1e-8) {
        offset.set(
          preset.pos[0] - preset.target[0],
          preset.pos[1] - preset.target[1],
          preset.pos[2] - preset.target[2],
        );
      }
      const z = clampZoom(zoom);
      const distance = presetDistance(view) / z;
      offset.setLength(Math.max(CAMERA_MIN_DISTANCE, Math.min(CAMERA_MAX_DISTANCE, distance)));
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };

    const state: SceneController & { rafId: number } = {
      rafId: 0,
      applyVisuals,
      applyCamera,
      setActive: (active: boolean) => {
        activeProp = active;
        // Пауза/экспорт также выключает орбиту, чтобы камера не уехала в записываемом кадре.
        controls.enabled = active;
        syncLoop();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        running = false;
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
        try {
          window.removeEventListener('resize', resize);
        } catch {
          /* окно могло быть уже закрыто */
        }
        try {
          resizeObserver?.disconnect();
        } catch {
          /* ignore */
        }
        try {
          intersectionObserver?.disconnect();
        } catch {
          /* ignore */
        }
        controls.dispose();
        disposeObjectTree(scene);
        for (const entry of pullLines.values()) {
          entry.geom.dispose();
          entry.mat.dispose();
        }
        pullLines.clear();
        ribbonGeom.dispose();
        ribbonMat.dispose();
        endpointsGeom.dispose();
        endpointsMat.dispose();
        jointMarkerGeom.dispose();
        jointMarkerMat.dispose();
        try {
          envRT?.dispose();
          pmrem.dispose();
        } catch {
          /* ignore */
        }
        scene.environment = null;
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          /* ignore */
        }
        if (canvas.parentElement === mount) mount.removeChild(canvas);
        if (stateRef.current === controllerRef) stateRef.current = null;
        propsRef.current.onSceneReady?.(null);
      },
    };
    const controllerRef: SceneController = state;
    stateRef.current = state;

    // Императивный API для покадрового экспорта (видео/PNG): поза + сдвиг корня + немедленный рендер.
    const sceneApi: FullBody3DSceneApi = {
      isReady: () => modelReadyFlag && !disposed,
      renderFrame: (frameArg, rootArg, exportSize) => {
        if (disposed) return;
        if (exportSize && exportSize.width > 0 && exportSize.height > 0) {
          renderer.setSize(exportSize.width, exportSize.height, false);
          camera.aspect = exportSize.width / exportSize.height;
          camera.updateProjectionMatrix();
        }
        applyVisuals(frameArg, rootArg ?? null);
        renderer.render(scene, camera);
      },
      resetViewport: () => {
        if (!disposed) resize();
      },
      getCanvas: () => (disposed ? null : canvas),
    };
    propsRef.current.onSceneReady?.(sceneApi);

    const resize = () => {
      if (disposed) return;
      viewWidth = Math.max(1, stage.clientWidth || 360);
      viewHeight = Math.max(1, stage.clientHeight || 360);
      renderer.setSize(viewWidth, viewHeight, false);
      camera.aspect = viewWidth / viewHeight;
      camera.updateProjectionMatrix();
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          visibleInViewport = entry ? entry.isIntersecting : true;
          syncLoop();
        },
        { threshold: 0.01 },
      );
      intersectionObserver.observe(stage);
    }

    const onVisibility = () => syncLoop();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);

    // Raycast выбора мышцы по клику (не по перетаскиванию орбиты).
    const raycaster = new THREE.Raycaster();
    const pointerDown = { x: 0, y: 0, id: -1 };
    const onPointerDown = (ev: PointerEvent) => {
      pointerDown.x = ev.clientX;
      pointerDown.y = ev.clientY;
      pointerDown.id = ev.pointerId;
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (pointerDown.id !== -1 && ev.pointerId !== pointerDown.id) return;
      const dx = ev.clientX - pointerDown.x;
      const dy = ev.clientY - pointerDown.y;
      pointerDown.id = -1;
      if (dx * dx + dy * dy > 36) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const targets: THREE.Mesh[] = [];
      for (const entry of muscles.values()) {
        if (visibleInHierarchy(entry.mesh)) targets.push(entry.mesh);
      }
      if (!targets.length) return;
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.bundleId as string | undefined;
        if (id) propsRef.current.onSelectBundle?.(id);
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    // Загрузка риггированной анатомии (.glb) — единственного источника геометрии тела.
    const loader = new GLTFLoader();
    loader.load(
      assetUrl('models/anatomy_athlete.glb'),
      (gltf) => {
        if (disposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        model.traverse((o) => {
          if ((o as THREE.Bone).isBone && o.name) {
            bones.set(o.name, o);
          }
        });
        model.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          const mesh = o as THREE.Mesh;
          mesh.frustumCulled = false;
          const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const mat = rawMat as THREE.MeshStandardMaterial | undefined;
          if (!mat) return;
          if (mesh.name.startsWith('muscle_')) {
            const bundleId = mesh.name.slice('muscle_'.length);
            mesh.userData.bundleId = bundleId;
            if ('emissive' in mat) {
              mat.emissive = mat.emissive ?? new THREE.Color('#000000');
              muscles.set(bundleId, { mesh, material: mat });
            }
          } else if (mesh.name === 'body_skin_surface') {
            mesh.renderOrder = 2;
            mat.transparent = true;
            mat.opacity = SKIN_ALPHA;
            mat.depthWrite = false;
            mat.color.set('#b8cde4');
            mat.roughness = 0.46;
            mat.metalness = 0.0;
            mat.envMapIntensity = 1.25;
            if ('emissive' in mat) {
              mat.emissive.set('#0b1a2e');
              mat.emissiveIntensity = 0.14;
            }
            skinMeshes.push(mesh);
          } else if (mesh.name === 'skeleton_frame') {
            mesh.renderOrder = 1;
            mat.transparent = false;
            mat.opacity = 1;
            mat.depthWrite = true;
            mat.color.set('#dfd3ba');
            mat.roughness = 0.52;
            mat.envMapIntensity = 1.05;
            if ('emissive' in mat) {
              mat.emissive.set('#1e1912');
              mat.emissiveIntensity = 0.04;
            }
            skeletonMeshes.push(mesh);
          }
        });
        root.add(model);
        modelReadyFlag = true;
        resize();
        applyVisuals();
        setModelReady(true);
      },
      undefined,
      () => {
        if (disposed) return;
        state.dispose();
        notifyUnavailable();
      },
    );

    // Опциональный инвентарь (штанга/гантели/скамьи/турник/брусья/платформа) из equipment_atlas.glb.
    loader.load(
      assetUrl('models/equipment_atlas.glb'),
      (gltf) => {
        if (disposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        try {
          const eq = gltf.scene;
          const allow = new Set<string>(FULLBODY_EQUIP_NODES);
          eq.traverse((o) => {
            if (allow.has(o.name)) {
              const info = measureEquipFB(o);
              equipNodes.set(o.name, {
                obj: o,
                size: info.size,
                min: info.min,
                baseRot: o.rotation.clone(),
              });
            }
          });
          eq.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) o.visible = false;
          });
          const bar = equipNodes.get('equip_barbell');
          if (bar) {
            equipBarbell = bar.obj;
            equipBarbellAxis = longestAxisFB(bar.size);
          }
          const db = equipNodes.get('equip_dumbbell');
          if (db) {
            equipDumbbellAxis = longestAxisFB(db.size);
            const cloneDb = () => {
              const c = db.obj.clone(true);
              c.traverse((node) => {
                node.visible = true;
                const mesh = node as THREE.Mesh;
                if (mesh.isMesh && mesh.material) {
                  const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
                  if (m) mesh.material = m.clone();
                }
              });
              c.visible = false;
              scene.add(c);
              return c;
            };
            equipDumbbellLeft = cloneDb();
            equipDumbbellRight = cloneDb();
          }
          equipmentRoot = eq;
          scene.add(eq);
          equipReadyFlag = true;
          applyVisuals();
        } catch {
          equipmentRoot = null;
        }
      },
      undefined,
      () => {
        equipmentRoot = null;
      },
    );

    // Первичная отрисовка и камера (пока GLB грузится — сетка/линии/ЦМ; после загрузки — модель).
    applyCamera(propsRef.current.view, propsRef.current.zoom, propsRef.current.fitNonce);
    applyVisuals();
    syncLoop();

    return () => {
      state.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Поза/Heatmap/линии тяги/ЦМ/сетка/подписи обновляются при смене кадра и настроек.
  useEffect(() => {
    stateRef.current?.applyVisuals();
  }, [
    props.frame,
    props.selectedBundleId,
    props.selectedJoint,
    props.showLabels,
    props.showPull,
    props.showCom,
    props.showGrid,
    props.threshold,
    props.labels,
    props.equipmentBox,
    props.equipmentSlug,
    props.rootOffset,
    modelReady,
  ]);

  // Ракурсы 3/4 | Сбоку | Спереди, зум + / − и Fit.
  useEffect(() => {
    stateRef.current?.applyCamera(props.view, props.zoom, props.fitNonce);
  }, [props.view, props.zoom, props.fitNonce]);

  useEffect(() => {
    stateRef.current?.setActive(props.active !== false);
  }, [props.active]);

  if (unavailable) return null;

  return (
    <div
      ref={stageRef}
      className="bm-3d-stage"
      data-testid="motion-3d-stage"
      data-model-ready={modelReady ? 'true' : 'false'}
      role="img"
      aria-label={L(
        '3D-анатомия полного тела: риггированный скелет и 107 мышечных пучков, поза по фазе движения, линии тяги PULL и центр масс; модельная оценка, не медицинская диагностика',
        'Full-body 3D anatomy: rigged skeleton and 107 muscle bundles, pose by movement phase, PULL pull lines and center of mass; model estimate, not a medical diagnosis',
      )}
    >
      <div ref={mountRef} className="bm-3d-mount" />
      <div className="bm-3d-vignette" aria-hidden="true" />
      {CORNER_CLASSES.map((cls) => (
        <span key={cls} className={`bm-3d-corner ${cls}`} aria-hidden="true" />
      ))}
      <div className="bm-3d-badge" aria-hidden="true">
        <span className="bm-3d-badge-dot" />
        {props.badgeText ??
          L('3D-анатомия · WebGL2 PBR · 35 костей / 107 пучков', '3D anatomy · WebGL2 PBR · 35 bones / 107 bundles')}
      </div>
      <div className="bm-3d-hint" aria-hidden="true">
        {props.hintText ??
          L(
            'Клик по мышце — выбрать пучок · перетаскивание — орбита · колесо — масштаб',
            'Click a muscle to select a bundle · drag to orbit · wheel to zoom',
          )}
      </div>
      {!modelReady && (
        <div className="bm-3d-loading" data-testid="motion-3d-loading">
          {L('Загрузка 3D-анатомии…', 'Loading 3D anatomy…')}
        </div>
      )}
      {props.showLabels && (
        <div className="bm-3d-labels" data-testid="motion-3d-labels" aria-hidden="true">
          {props.labels.map((label) => (
            <div
              key={label.id}
              ref={(el) => {
                if (el) labelElsRef.current.set(label.id, el);
                else labelElsRef.current.delete(label.id);
              }}
              className={label.tone === 'selected' ? 'bm-3d-label bm-3d-label--selected' : 'bm-3d-label'}
              data-motion-3d-label={label.id}
              data-motion-3d-anchor={label.anchor ?? 'center'}
            >
              {label.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
