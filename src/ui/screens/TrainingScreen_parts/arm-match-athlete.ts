/**
 * arm-match-athlete.ts — полноценные атлеты за столом для 3D-сцены «Борьба за столом».
 *
 * Источник фигур — локальный риггированный `public/models/anatomy_athlete.glb`
 * (35 костей, 107 мышечных пучков `muscle_*`, `body_skin_surface`), тот же, что в
 * «Биомеханика-лаборатории». Никаких процедурных примитивов тела: только загруженная модель.
 *
 * Что делает модуль:
 *  - `prepareArmAthlete` — собирает кости/меши/мышцы из загруженной сцены;
 *  - `ARM_KEY_TO_ATHLETE_MUSCLES` — карта 18 ARM-мышц (+ грудь) на конкретные пучки
 *    полного тела, включая КОРПУС: `back_pressure` → широчайшие/разгибатели спины/трапеция/
 *    ромбовидная, `core_anchor` → прямая/косые/поперечная живота + квадратная поясницы;
 *  - `armMatchAthleteDrive` — детерминированная поза корпуса (наклон/скрутка/боковой наклон)
 *    по прогрессу поединка и технике: корпус реально работает при борьбе;
 *  - `poseArmMatchAthlete` — сажает атлета (таз, бёдра, голени, стопы), ставит правое плечо
 *    в цель, решает 2-звенный IK правой (борющейся) руки на локоть-подушку и кисть-захват,
 *    левую руку — на упор в край стола; возвращает мировые позиции суставов (для тестов).
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ: это учебная кинематическая постановка (без физики тканей и без
 * измерения силы); подсветка мышц — эвристика по слабым точкам техники.
 */
import * as THREE from 'three';
import type { ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import type { ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import {
  armMatchInitialState,
  armMatchPhaseFor,
  stepArmMatch,
  type ArmMatchAngles,
  type ArmMatchLoad,
  type ArmMatchState,
} from '../../../engines/arm/arm-table-match.engine';

const DEG = Math.PI / 180;

/** Базовое имя мышечного меша полного тела (без префикса `muscle_`). */
export type ArmAthleteMuscleName = string;

/**
 * ARM-мышцы (18 ключей ARM_MUSCLES + `pectoralis` из weakMuscles) → пучки полного тела.
 * Имена — как в `anatomy_athlete.glb` (меш `muscle_<name>`), проверяется тестом.
 */
export const ARM_KEY_TO_ATHLETE_MUSCLES: Readonly<Record<string, readonly ArmAthleteMuscleName[]>> = {
  wrist_flexors: [
    'flexor_carpi_radialis',
    'flexor_carpi_ulnaris',
    'palmaris_longus',
    'flexor_digitorum_superficialis',
    'flexor_digitorum_profundus',
  ],
  wrist_extensors: [
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'extensor_carpi_ulnaris',
    'extensor_digitorum',
  ],
  pronators: ['pronator_teres', 'pronator_quadratus'],
  supinators: ['supinator', 'biceps_brachii_breve'],
  risers: ['flexor_carpi_radialis', 'brachioradialis', 'extensor_carpi_radialis_longus'],
  ulnar_deviators: ['flexor_carpi_ulnaris', 'extensor_carpi_ulnaris'],
  radial_deviators: [
    'flexor_carpi_radialis',
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'abductor_pollicis_longus',
  ],
  brachialis: ['brachialis'],
  biceps_long: ['biceps_brachii_longum', 'biceps_brachii_breve'],
  brachioradialis: ['brachioradialis'],
  // Корпус: спина/поясница/лопатка — тяга «к себе» (back pressure).
  back_pressure: [
    'latissimus_dorsi_superior',
    'latissimus_dorsi_inferior',
    'teres_major',
    'trapezius_lower',
    'rhomboid_major',
    'erector_spinae_lumbar',
    'erector_spinae_thoracicus',
    'longissimus_thoracis',
    'iliocostalis_lumborum',
    'infraspinatus',
    'subscapularis',
  ],
  // Боковое давление: дельта + вращательная манжета + зубчатая.
  side_pressure: [
    'deltoideus_anterior',
    'deltoideus_lateralis',
    'deltoideus_posterior',
    'supraspinatus',
    'serratus_anterior',
    'coracobrachialis',
    'pectoralis_major_clavicularis',
  ],
  grip_support: [
    'flexor_digitorum_superficialis',
    'flexor_digitorum_profundus',
    'palmaris_longus',
    'lumbricals_interossei',
  ],
  grip_pinch: ['flexor_pollicis_longus', 'thenar_intrinsic', 'abductor_pollicis_longus', 'lumbricals_interossei'],
  grip_crush: [
    'flexor_digitorum_profundus',
    'flexor_digitorum_superficialis',
    'thenar_intrinsic',
    'hypothenar_intrinsic',
    'lumbricals_interossei',
  ],
  thumb: ['flexor_pollicis_longus', 'thenar_intrinsic', 'abductor_pollicis_longus', 'hypothenar_intrinsic'],
  shoulder_stab: [
    'supraspinatus',
    'infraspinatus',
    'subscapularis',
    'teres_minor',
    'deltoideus_lateralis',
    'trapezius_middle',
    'trapezius_upper',
    'rhomboid_minor',
    'levator_scapulae',
  ],
  // Якорь корпуса: мышцы живота и поясницы, стабилизирующие таз/туловище на столе.
  core_anchor: [
    'rectus_abdominis',
    'external_oblique',
    'internal_oblique',
    'transversus_abdominis',
    'quadratus_lumborum',
    'iliopsoas',
  ],
  pectoralis: [
    'pectoralis_major_clavicularis',
    'pectoralis_major_sternocostalis',
    'pectoralis_major_abdominalis',
    'pectoralis_minor',
  ],
};

/** Ключи ARM-мышц, относящиеся к корпусу (спина/кор/грудь) — «корпус работает при борьбе». */
export const ARM_TRUNK_MUSCLE_KEYS: readonly string[] = [
  'back_pressure',
  'core_anchor',
  'side_pressure',
  'shoulder_stab',
  'pectoralis',
];

export interface ArmAthleteRig {
  root: THREE.Object3D;
  bones: Record<string, THREE.Bone>;
  /** Базовое имя мышцы (без `muscle_`) → меши (в модели один меш на пучок). */
  muscleMeshes: Map<string, THREE.Mesh[]>;
  skin: THREE.Mesh | null;
  allMeshes: THREE.Mesh[];
}

/** Разбор загруженной сцены атлета (gltf.scene или его клон). */
export function prepareArmAthlete(root: THREE.Object3D): ArmAthleteRig {
  const bones: Record<string, THREE.Bone> = {};
  const muscleMeshes = new Map<string, THREE.Mesh[]>();
  const allMeshes: THREE.Mesh[] = [];
  let skin: THREE.Mesh | null = null;
  root.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (bone.isBone) bones[bone.name] = bone;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    allMeshes.push(mesh);
    const name = mesh.name || '';
    if (name === 'body_skin_surface') skin = mesh;
    if (name.startsWith('muscle_')) {
      const base = name.slice('muscle_'.length);
      const arr = muscleMeshes.get(base) || [];
      arr.push(mesh);
      muscleMeshes.set(base, arr);
    }
  });
  return { root, bones, muscleMeshes, skin, allMeshes };
}

/** Музыкальные (пучковые) имена модели для ключа ARM-мышцы (пустой список — нет данных). */
export function armAthleteMusclesForKey(key: string): readonly string[] {
  return ARM_KEY_TO_ATHLETE_MUSCLES[key] || [];
}

/** Объединение пучков для набора ключей ARM-мышц (без дублей, порядок стабилен). */
export function armAthleteMusclesForKeys(keys: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const k of keys) {
    for (const m of armAthleteMusclesForKey(k)) {
      if (seen.has(m)) continue;
      seen.add(m);
      out.push(m);
    }
  }
  return out;
}

export interface ArmMatchAthleteDrive {
  /** Наклон корпуса вперёд, ° (плюс — к столу). */
  leanDeg: number;
  /** Боковой наклон к своей борющейся (правой) стороне, °. */
  sideBendDeg: number;
  /** Поворот корпуса к своей борющейся стороне, °. */
  twistDeg: number;
  /** Наклон головы вперёд (компенсация), °. */
  headDeg: number;
}

/**
 * Детерминированная поза корпуса по прогрессу партии (progress: +1 — прижали соперника,
 * −1 — прижали нас) и дрожанию борьбы. Атака: корпус идёт вперёд и вбок к рабочей руке,
 * скручивается к ней; защита/проигрыш: отклоняется назад и раскрывается.
 * `p` — прогресс с точки зрения ЭТОГО атлета (для соперника = −progress).
 */
export function armMatchAthleteDrive(p: number, wobbleDeg = 0): ArmMatchAthleteDrive {
  const c = Math.max(-1, Math.min(1, Number.isFinite(p) ? p : 0));
  const wob = Number.isFinite(wobbleDeg) ? wobbleDeg : 0;
  const attack = Math.max(0, c);
  const defend = Math.max(0, -c);
  return {
    leanDeg: Math.max(4, 16 + attack * 9 - defend * 8 + wob * 0.25),
    sideBendDeg: Math.max(-8, 9 + attack * 12 - defend * 10 + wob * 0.35),
    twistDeg: 7 + attack * 16 - defend * 12,
    headDeg: -4 + attack * 3 - defend * 2,
  };
}

export interface ArmAthletePoseInput {
  /** Поворот корпуса вокруг Y (рад): куда смотрит атлет. */
  yaw: number;
  /** Высота таза над полом (сиденье стула), м. */
  seatY?: number;
  drive: ArmMatchAthleteDrive;
  /** Куда поставить правое плечо (мировая точка). */
  shoulderTarget: THREE.Vector3;
  /** Локоть борющейся руки на подушке (мировая точка; также полюс IK). */
  elbowTarget: THREE.Vector3;
  /** Кисть в захвате (мировая точка). */
  handTarget: THREE.Vector3;
  /** Скрутка предплечья (пронация/супинация), °. */
  armTwistDeg?: number;
  /** Сгибание/разгибание кисти, °. */
  wristDeg?: number;
  /** Куда поставить левую (свободную) руку — упор в стол. */
  braceHandTarget: THREE.Vector3;
  /** Направление локтя левой руки (полюс 2-звенного IK, мировая точка). */
  bracePole?: THREE.Vector3;
}

export interface ArmAthletePoseResult {
  shoulder: [number, number, number];
  elbow: [number, number, number];
  hand: [number, number, number];
  braceShoulder: [number, number, number];
  braceElbow: [number, number, number];
  braceHand: [number, number, number];
  head: [number, number, number];
  hips: [number, number, number];
  footR: [number, number, number];
  footL: [number, number, number];
  /** Промах захвата правой кисти (|цель − фактическая кость|, м) — должен быть ≈ 0. */
  armReachDelta: number;
}

const round3 = (v: THREE.Vector3): [number, number, number] => [
  Math.round(v.x * 1000) / 1000,
  Math.round(v.y * 1000) / 1000,
  Math.round(v.z * 1000) / 1000,
];

function bone(name: string, rig: ArmAthleteRig): THREE.Bone | null {
  return rig.bones[name] || null;
}

function worldPos(obj: THREE.Object3D): THREE.Vector3 {
  return obj.getWorldPosition(new THREE.Vector3());
}

function worldQuat(obj: THREE.Object3D): THREE.Quaternion {
  return obj.getWorldQuaternion(new THREE.Quaternion());
}

/** Повернуть кость так, чтобы её дочерний сустав смотрел в мировом направлении `worldDir`. */
function aimBone(boneObj: THREE.Bone, child: THREE.Bone | null, worldDir: THREE.Vector3): void {
  const parent = boneObj.parent;
  const parentQ = parent ? worldQuat(parent) : new THREE.Quaternion();
  const localDir = worldDir.clone().normalize().applyQuaternion(parentQ.invert());
  const restDir =
    child && child.position.lengthSq() > 1e-10 ? child.position.clone().normalize() : new THREE.Vector3(0, -1, 0);
  boneObj.quaternion.setFromUnitVectors(restDir, localDir);
}

interface TwoBoneResult {
  elbow: THREE.Vector3;
  reachDelta: number;
}

/** Аналитический 2-звенный IK: плечо → цель, локоть в плоскости полюса. */
function solveTwoBone(
  upper: THREE.Bone,
  lower: THREE.Bone,
  hand: THREE.Bone | null,
  targetWorld: THREE.Vector3,
  poleWorld: THREE.Vector3,
): TwoBoneResult {
  upper.updateMatrixWorld(true);
  const s = worldPos(upper);
  const l1 = lower.position.length();
  const l2 = hand ? hand.position.length() : 0.26;
  const toT = targetWorld.clone().sub(s);
  const dist = toT.length();
  const maxD = l1 + l2 - 0.002;
  const minD = Math.abs(l1 - l2) + 0.002;
  const clamped = Math.max(minD, Math.min(maxD, dist));
  const dir = toT.clone().normalize();
  const pole = poleWorld.clone().sub(s);
  const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (perp.lengthSq() < 1e-8) perp.set(0, -1, 0);
  perp.normalize();
  const cosA = (l1 * l1 + clamped * clamped - l2 * l2) / (2 * l1 * clamped);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const elbow = s
    .clone()
    .add(dir.clone().multiplyScalar(cosA * l1))
    .add(perp.clone().multiplyScalar(sinA * l1));
  aimBone(upper, lower, elbow.clone().sub(s));
  upper.updateMatrixWorld(true);
  const wrist = s.clone().add(dir.clone().multiplyScalar(clamped));
  aimBone(lower, hand, wrist.sub(elbow).normalize());
  lower.updateMatrixWorld(true);
  return { elbow, reachDelta: dist - clamped };
}

/**
 * Посадить атлета и поставить руки. Мутирует кости рига (позиции/кватернионы) и root.
 * Детерминировано: никаких случайностей/часов.
 */
export function poseArmMatchAthlete(rig: ArmAthleteRig, input: ArmAthletePoseInput): ArmAthletePoseResult {
  const { root } = rig;
  const seatY = input.seatY ?? 0.55;
  const drive = input.drive;

  root.position.set(0, 0, 0);
  root.rotation.set(0, input.yaw, 0);
  for (const b of Object.values(rig.bones)) b.quaternion.identity();

  const hips = bone('Hips', rig);
  const spine = bone('Spine', rig);
  const chest = bone('Chest', rig);
  const neck = bone('Neck', rig);
  const head = bone('Head', rig);
  if (hips) {
    hips.position.set(0, seatY, 0);
    hips.rotation.set(0, 0, 0);
  }
  // Корпус: наклон вперёд + боковой наклон к рабочей руке + скрутка к ней.
  const lean = drive.leanDeg * DEG;
  const side = drive.sideBendDeg * DEG;
  const twist = drive.twistDeg * DEG;
  if (spine) spine.rotation.set(lean * 0.5, twist * 0.5, -side * 0.55);
  if (chest) chest.rotation.set(lean * 0.5, twist * 0.5, -side * 0.45);
  if (neck) neck.rotation.set(-lean * 0.3 - drive.headDeg * DEG, -twist * 0.35, side * 0.3);
  if (head) head.rotation.set(-lean * 0.1, 0, 0);

  // Ноги: сидя на стуле, бёдра вперёд, голени вниз, стопы на полу, колени слегка врозь.
  const thighDeg = -83;
  const shinDeg = 84;
  const spread = 8;
  for (const [sideName, sign] of [
    ['Right', 1],
    ['Left', -1],
  ] as const) {
    const upper = bone(`${sideName}UpperLeg`, rig);
    const lower = bone(`${sideName}LowerLeg`, rig);
    const foot = bone(`${sideName}Foot`, rig);
    if (upper) upper.rotation.set(thighDeg * DEG, 0, sign * spread * DEG);
    if (lower) lower.rotation.set(shinDeg * DEG, 0, 0);
    if (foot) foot.rotation.set(-6 * DEG, 0, 0);
  }
  root.updateMatrixWorld(true);

  // Ставим правое плечо в цель: XZ — сдвигом root, Y — высотой таза.
  const upperArmR = bone('RightUpperArm', rig);
  const forearmR = bone('RightForearm', rig);
  const handR = bone('RightHand', rig);
  const shoulderR0 = upperArmR ? worldPos(upperArmR) : new THREE.Vector3();
  const delta = input.shoulderTarget.clone().sub(shoulderR0);
  root.position.x += delta.x;
  root.position.z += delta.z;
  if (hips) hips.position.y += delta.y;
  root.updateMatrixWorld(true);

  // Правая (борющаяся) рука: 2-звенный IK — кисть в захвате, локоть тянется к подушке (полюс).
  let elbowR: THREE.Vector3 = new THREE.Vector3();
  let handRPos: THREE.Vector3 = new THREE.Vector3();
  let armReachDelta = 0;
  if (upperArmR && forearmR && handR) {
    const solved = solveTwoBone(upperArmR, forearmR, handR, input.handTarget, input.elbowTarget);
    armReachDelta = solved.reachDelta;
    const restDir = handR.position.clone().normalize();
    const twistQ = new THREE.Quaternion().setFromAxisAngle(restDir, (input.armTwistDeg ?? 0) * DEG * 1.5);
    forearmR.quaternion.multiply(twistQ);
    root.updateMatrixWorld(true);
    handR.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (input.wristDeg ?? 10) * DEG);
    const rf1 = bone('RightFingers1', rig);
    if (rf1) rf1.rotation.set(-1.15, 0, 0);
    const rf2 = bone('RightFingers2', rig);
    if (rf2) rf2.rotation.set(-1.25, 0, 0);
    const rt1 = bone('RightThumb1', rig);
    if (rt1) rt1.rotation.set(-0.4, -0.65, -0.45);
    const rt2 = bone('RightThumb2', rig);
    if (rt2) rt2.rotation.set(-0.7, 0, 0);
    root.updateMatrixWorld(true);
    elbowR = worldPos(forearmR);
    handRPos = worldPos(handR);
  }

  // Левая рука: упор в край стола (2-звенный IK, локоть вниз-наружу).
  const upperArmL = bone('LeftUpperArm', rig);
  const forearmL = bone('LeftForearm', rig);
  const handL = bone('LeftHand', rig);
  let braceElbow: THREE.Vector3 = new THREE.Vector3();
  let braceHand: THREE.Vector3 = new THREE.Vector3();
  if (upperArmL && forearmL && handL) {
    const pole = input.bracePole ?? input.braceHandTarget.clone().add(new THREE.Vector3(-0.4, -0.5, -0.3));
    const res = solveTwoBone(upperArmL, forearmL, handL, input.braceHandTarget, pole);
    braceElbow = res.elbow;
    root.updateMatrixWorld(true);
    handL.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0);
    const lf1 = bone('LeftFingers1', rig);
    if (lf1) lf1.rotation.set(-1.25, 0, 0);
    const lf2 = bone('LeftFingers2', rig);
    if (lf2) lf2.rotation.set(-1.3, 0, 0);
    const lt1 = bone('LeftThumb1', rig);
    if (lt1) lt1.rotation.set(-0.4, 0.65, 0.45);
    const lt2 = bone('LeftThumb2', rig);
    if (lt2) lt2.rotation.set(-0.7, 0, 0);
    root.updateMatrixWorld(true);
    braceHand = worldPos(handL);
  }

  const p = (b: THREE.Bone | null): [number, number, number] => (b ? round3(worldPos(b)) : [0, 0, 0]);
  return {
    shoulder: p(upperArmR),
    elbow: round3(elbowR),
    hand: round3(handRPos),
    braceShoulder: p(upperArmL),
    braceElbow: round3(braceElbow),
    braceHand: round3(braceHand),
    head: p(head),
    hips: p(hips),
    footR: p(bone('RightFoot', rig)),
    footL: p(bone('LeftFoot', rig)),
    armReachDelta: Math.round(Math.abs(armReachDelta) * 1000) / 1000,
  };
}

// ── 5 Pro Matchup Presets, Timeline Scrubber, Force Vectors, Humerus Safety & Torque HUD ──

export type ArmMatchPresetId =
  'hook_vs_toproll' | 'toproll_vs_hook' | 'open_toproll_kings' | 'shoulder_press' | 'flop_wrist_press';

export type ArmForceVectorKey = 'back_pressure' | 'side_pressure' | 'pronation' | 'cupping' | 'rising';

export type ArmTorqueGroupKey = 'back_pressure' | 'side_pressure' | 'pronators' | 'wrist_flexors' | 'core_anchor';

export interface ArmMatchPresetDef {
  id: ArmMatchPresetId;
  labelRu: string;
  labelEn: string;
  labelEs: string;
  summaryRu: string;
  summaryEn: string;
  summaryEs: string;
  techniqueId: ArmWrestlingTechniqueId;
  weakPointId: ArmWeakPoint;
  angles: ArmMatchAngles;
  /** Смещение сопротивления соперника (отрицательное — соперник слабее в центре, положительное — давит). */
  oppBaseBias: number;
  /** Амплитуда и частота волн соперника для реалистичной динамики пресета. */
  oppWaveAmp: number;
  oppWaveFreq: number;
  /** Дополнительный наклон/скрутка корпуса пресета (градусы). */
  driveBias: { leanDeg: number; sideBendDeg: number; twistDeg: number };
  /** Сдвиг позы соперника (градусы). */
  oppTwistBiasDeg: number;
  oppWristBiasDeg: number;
  /** Базовые веса 5 векторов силы (0..1) для данного стиля поединка. */
  forceWeights: Record<ArmForceVectorKey, number>;
}

export const ARM_MATCH_PRESETS: readonly ArmMatchPresetDef[] = [
  {
    id: 'hook_vs_toproll',
    labelRu: 'Крюк vs Топролл',
    labelEn: 'Hook vs Toproll',
    labelEs: 'Gancho vs Volteo',
    summaryRu:
      'Внутренний зацеп: супинация и плотный cup втягивают соперника в крюк, локоть идёт к бедру с тягой корпуса.',
    summaryEn:
      'Inside control: supination and tight cupping pull the opponent into a hook, elbow tight to the hip with torso drag.',
    summaryEs:
      'Control interno: supinación y flexión cerrada de muñeca arrastran al rival al gancho con empuje de tronco.',
    techniqueId: 'hook',
    weakPointId: 'sup_cup',
    angles: { wrist: 15, elbow: 98, forearm: 70 },
    oppBaseBias: -0.02,
    oppWaveAmp: 0.24,
    oppWaveFreq: 1.7,
    driveBias: { leanDeg: 4, sideBendDeg: 3, twistDeg: 6 },
    oppTwistBiasDeg: 22,
    oppWristBiasDeg: -6,
    forceWeights: {
      back_pressure: 0.85,
      side_pressure: 0.65,
      pronation: 0.25,
      cupping: 0.95,
      rising: 0.45,
    },
  },
  {
    id: 'toproll_vs_hook',
    labelRu: 'Топролл vs Крюк',
    labelEn: 'Toproll vs Hook',
    labelEs: 'Volteo vs Gancho',
    summaryRu: 'Наружный рычаг: пронация и подъём костяшек (rising) раскрывают пальцы соперника и уводят кисть выше.',
    summaryEn: 'Outside leverage: pronation and knuckle rising open the opponent’s fingers and elevate hand control.',
    summaryEs:
      'Palanca externa: pronación y elevación de nudillos (rising) abren los dedos del rival y dominan la mano.',
    techniqueId: 'toproll',
    weakPointId: 'pron_open',
    angles: { wrist: 4, elbow: 108, forearm: 112 },
    oppBaseBias: -0.03,
    oppWaveAmp: 0.22,
    oppWaveFreq: 1.85,
    driveBias: { leanDeg: -2, sideBendDeg: 2, twistDeg: 4 },
    oppTwistBiasDeg: -20,
    oppWristBiasDeg: 18,
    forceWeights: {
      back_pressure: 0.9,
      side_pressure: 0.4,
      pronation: 0.95,
      cupping: 0.55,
      rising: 0.92,
    },
  },
  {
    id: 'open_toproll_kings',
    labelRu: "Открытый топролл / King's Move",
    labelEn: "Open Toproll / King's Move",
    labelEs: "Volteo abierto / King's Move",
    summaryRu:
      'Глубокая защита на раскрытом угле локтя с удержанием замка пронации и тягой назад для истощения атаки соперника.',
    summaryEn:
      'Deep defensive open-elbow angle holding the pronation lock and back pressure to bleed the opponent’s attack.',
    summaryEs:
      'Defensa profunda con codo abierto manteniendo el bloqueo de pronación y presión atrás para agotar el ataque rival.',
    techniqueId: 'toproll',
    weakPointId: 'pron_lock',
    angles: { wrist: -6, elbow: 136, forearm: 138 },
    oppBaseBias: 0.14,
    oppWaveAmp: 0.2,
    oppWaveFreq: 1.4,
    driveBias: { leanDeg: -6, sideBendDeg: -4, twistDeg: -5 },
    oppTwistBiasDeg: 10,
    oppWristBiasDeg: 14,
    forceWeights: {
      back_pressure: 0.95,
      side_pressure: 0.25,
      pronation: 0.92,
      cupping: 0.35,
      rising: 0.78,
    },
  },
  {
    id: 'shoulder_press',
    labelRu: 'Плечевой пресс',
    labelEn: 'Shoulder Press',
    labelEs: 'Presión de hombro',
    summaryRu:
      'Плечо выходит строго за кисть и предплечье: мощный вектор вниз и вбок при сохранённой оси кисть–локоть–плечо.',
    summaryEn:
      'Shoulder commits directly behind hand and forearm: strong downward-lateral drive while preserving the wrist-elbow-shoulder axis.',
    summaryEs:
      'El hombro se coloca detrás de la mano y el antebrazo: empuje descendente y lateral preservando el eje muñeca-codo-hombro.',
    techniqueId: 'press',
    weakPointId: 'side_mid',
    angles: { wrist: 16, elbow: 92, forearm: 104 },
    oppBaseBias: -0.05,
    oppWaveAmp: 0.18,
    oppWaveFreq: 1.5,
    driveBias: { leanDeg: 8, sideBendDeg: 6, twistDeg: 8 },
    oppTwistBiasDeg: -10,
    oppWristBiasDeg: 6,
    forceWeights: {
      back_pressure: 0.4,
      side_pressure: 0.96,
      pronation: 0.55,
      cupping: 0.7,
      rising: 0.3,
    },
  },
  {
    id: 'flop_wrist_press',
    labelRu: 'Флоп-пресс (отданная кисть)',
    labelEn: 'Flop Wrist Press',
    labelEs: 'Presión con muñeca cedida (Flop)',
    summaryRu:
      'Кисть сознательно отдана назад, плечо и трицепс давят вдоль лучевой кости; высокий риск потери оси плеча при срыве.',
    summaryEn:
      'Wrist intentionally given back while shoulder and triceps drive behind the forearm; high humerus-axis risk if alignment breaks.',
    summaryEs:
      'Muñeca cedida intencionadamente mientras hombro y tríceps empujan detrás del antebrazo; alto riesgo de eje humeral si se pierde la alineación.',
    techniqueId: 'press',
    weakPointId: 'side_pin',
    angles: { wrist: -18, elbow: 86, forearm: 118 },
    oppBaseBias: 0.04,
    oppWaveAmp: 0.25,
    oppWaveFreq: 1.65,
    driveBias: { leanDeg: 10, sideBendDeg: 8, twistDeg: 10 },
    oppTwistBiasDeg: 18,
    oppWristBiasDeg: 22,
    forceWeights: {
      back_pressure: 0.32,
      side_pressure: 0.98,
      pronation: 0.62,
      cupping: 0.18,
      rising: 0.25,
    },
  },
];

export const ARM_MATCH_DURATION_SEC = 8;
export const ARM_MATCH_SPEEDS = [0.25, 0.5, 1] as const;
export type ArmMatchSpeed = (typeof ARM_MATCH_SPEEDS)[number];

export function armMatchPresetById(id: ArmMatchPresetId | null | undefined): ArmMatchPresetDef | null {
  if (!id) return null;
  return ARM_MATCH_PRESETS.find((p) => p.id === id) ?? null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

function clampUnit(v: number): number {
  return Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
}

/**
 * Детерминированный шаг с учётом пресета (при presetId == null — точный `stepArmMatch`).
 */
export function stepArmMatchWithPreset(
  state: ArmMatchState,
  dtSec: number,
  power: number,
  presetId?: ArmMatchPresetId | null,
): ArmMatchState {
  const preset = armMatchPresetById(presetId);
  if (!preset) return stepArmMatch(state, dtSec, power);
  const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));
  if (dt <= 0) return state;
  if (state.phase === 'pin_win' || state.phase === 'pin_loss') {
    return { t: state.t + dt, progress: state.progress, phase: state.phase };
  }
  const t = state.t + dt;
  const p = clamp01(power);
  const opponent = 0.5 + preset.oppBaseBias + preset.oppWaveAmp * Math.sin(t * preset.oppWaveFreq);
  const velocity = (p - opponent) * 0.58;
  const progress = clampUnit(state.progress + velocity * dt);
  return { t, progress, phase: armMatchPhaseFor(progress, t, true) };
}

/**
 * Детерминированная оценка состояния поединка в любой момент таймлайна `0..100%`
 * для интерактивного скраббера (интегрирует фиксированным шагом 0.05 с без случайности).
 */
export function armMatchStateAtTimelinePct(
  pct: number,
  power: number,
  presetId?: ArmMatchPresetId | null,
): ArmMatchState {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  if (clamped <= 0) return armMatchInitialState();
  const targetSec = (clamped / 100) * ARM_MATCH_DURATION_SEC;
  const fixedDt = 0.05;
  let state = armMatchInitialState();
  const steps = Math.max(1, Math.round(targetSec / fixedDt));
  for (let i = 0; i < steps; i++) {
    state = stepArmMatchWithPreset(state, fixedDt, power, presetId);
  }
  return state;
}

export interface ArmForceVectorSpec {
  key: ArmForceVectorKey;
  /** Нормированная величина вектора (0..1) — учебная биомеханическая оценка. */
  magnitude: number;
  colorHex: string;
  origin: [number, number, number];
  dir: [number, number, number];
  lengthM: number;
}

export const ARM_FORCE_VECTOR_COLORS: Readonly<Record<ArmForceVectorKey, string>> = {
  back_pressure: '#38bdf8',
  side_pressure: '#f97316',
  pronation: '#a855f7',
  cupping: '#22c55e',
  rising: '#eab308',
};

function normalizeTuple(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (len < 1e-6) return [0, 1, 0];
  return [
    Math.round((x / len) * 1000) / 1000,
    Math.round((y / len) * 1000) / 1000,
    Math.round((z / len) * 1000) / 1000,
  ];
}

/**
 * 5 3D-векторов сил (Back Pressure, Side Pressure, Pronation, Cupping, Rising),
 * привязанных к реальным мировым координатам кисти/локтя/плеча в позе атлета.
 */
export function computeArmForceVectors(input: {
  techniqueId: string;
  angles: ArmMatchAngles;
  progress: number;
  pose?: Pick<ArmAthletePoseResult, 'shoulder' | 'elbow' | 'hand'> | null;
  presetId?: ArmMatchPresetId | null;
}): ArmForceVectorSpec[] {
  const preset = armMatchPresetById(input.presetId);
  const p = clampUnit(input.progress);
  const a = input.angles;
  const hand: [number, number, number] = input.pose?.hand ?? [0, 0.96, 0];
  const shoulder: [number, number, number] = input.pose?.shoulder ?? [-0.35, 0.96, -0.26];
  const elbow: [number, number, number] = input.pose?.elbow ?? [-0.17, 0.785, -0.1];

  // Базовые веса по технике (если пресет не задан).
  const base: Record<ArmForceVectorKey, number> = preset
    ? { ...preset.forceWeights }
    : input.techniqueId === 'toproll'
      ? { back_pressure: 0.85, side_pressure: 0.42, pronation: 0.92, cupping: 0.55, rising: 0.88 }
      : input.techniqueId === 'press'
        ? { back_pressure: 0.38, side_pressure: 0.94, pronation: 0.55, cupping: 0.65, rising: 0.32 }
        : { back_pressure: 0.82, side_pressure: 0.64, pronation: 0.3, cupping: 0.92, rising: 0.45 };

  // Модуляция углами и прогрессом (детерминированно, 0.15..1.0).
  const wristCupFactor = clamp01((a.wrist + 25) / 60);
  const pronFactor = clamp01((a.forearm - 60) / 100);
  const tightElbowFactor = clamp01((140 - a.elbow) / 70);
  const attackBoost = 0.82 + 0.18 * Math.max(0, p);

  const mags: Record<ArmForceVectorKey, number> = {
    back_pressure: clamp01(base.back_pressure * (0.72 + 0.28 * tightElbowFactor) * (1 - 0.12 * Math.max(0, -p))),
    side_pressure: clamp01(base.side_pressure * attackBoost * (0.75 + 0.25 * tightElbowFactor)),
    pronation: clamp01(base.pronation * (0.55 + 0.45 * pronFactor)),
    cupping: clamp01(base.cupping * (0.45 + 0.55 * wristCupFactor)),
    rising: clamp01(base.rising * (0.65 + 0.35 * (1 - Math.abs(p) * 0.5))),
  };

  // Направления в мировых координатах стола (ось матча: +0.86 X, +0.51 Z; вбок к подушке прижатия: перпендикуляр).
  const backDir = normalizeTuple(shoulder[0] - hand[0], (shoulder[1] - hand[1]) * 0.25 + 0.04, shoulder[2] - hand[2]);
  // Боковое давление: перпендикулярно к предплечью, в сторону прижатия соперника.
  const sideDir = normalizeTuple(0.51, -0.18 - Math.max(0, p) * 0.2, -0.86);
  // Пронация: вращательный тангенциальный вектор на лучевой стороне кисти.
  const pronDir = normalizeTuple(-0.35, 0.45, -0.82);
  // Cupping: сгибание кисти к себе и к мизинцу (к локтю/корпусу).
  const cupDir = normalizeTuple(elbow[0] - hand[0] - 0.12, -0.22, elbow[2] - hand[2] + 0.18);
  // Rising: вверх по костяшкам (+Y с лёгкой тягой на себя).
  const riseDir = normalizeTuple(-0.18, 0.96, -0.12);

  const dirs: Record<ArmForceVectorKey, [number, number, number]> = {
    back_pressure: backDir,
    side_pressure: sideDir,
    pronation: pronDir,
    cupping: cupDir,
    rising: riseDir,
  };
  const origins: Record<ArmForceVectorKey, [number, number, number]> = {
    back_pressure: hand,
    side_pressure: [
      roundNum3((hand[0] + elbow[0]) * 0.5),
      roundNum3((hand[1] + elbow[1]) * 0.5 + 0.02),
      roundNum3((hand[2] + elbow[2]) * 0.5),
    ],
    pronation: [hand[0], roundNum3(hand[1] + 0.03), hand[2]],
    cupping: [hand[0], roundNum3(hand[1] - 0.015), hand[2]],
    rising: [hand[0], roundNum3(hand[1] + 0.04), hand[2]],
  };

  const keys: ArmForceVectorKey[] = ['back_pressure', 'side_pressure', 'pronation', 'cupping', 'rising'];
  return keys.map((key) => ({
    key,
    magnitude: Math.round(mags[key] * 100) / 100,
    colorHex: ARM_FORCE_VECTOR_COLORS[key],
    origin: origins[key],
    dir: dirs[key],
    lengthM: Math.round((0.12 + mags[key] * 0.22) * 1000) / 1000,
  }));
}

function roundNum3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export type HumerusSafetyLevel = 'safe' | 'caution' | 'danger';

export interface HumerusSafetyAssessment {
  level: HumerusSafetyLevel;
  /** 0..100 — учебная оценка риска спиральной нагрузки на плечевую кость (не диагноз). */
  riskScore: number;
  elbowAngleDeg: number;
  elbowOnPad: boolean;
  elbowPadDriftCm: number;
  reasonsRu: string[];
  reasonsEn: string[];
  reasonsEs: string[];
}

/**
 * Учебная биомеханическая эвристика безопасной зоны плечевой кости (break-arm plane).
 * Проверяет защитную позицию, острый угол локтя (<90°), провал кисти, боковое давление в защите
 * и смещение локтя относительно подушки. НЕ является медицинским диагнозом.
 */
export function assessArmMatchHumerusSafety(input: {
  angles: ArmMatchAngles;
  progress: number;
  techniqueId: string;
  pose?: Pick<ArmAthletePoseResult, 'shoulder' | 'elbow' | 'hand'> | null;
  presetId?: ArmMatchPresetId | null;
}): HumerusSafetyAssessment {
  const a = input.angles;
  const p = clampUnit(input.progress);
  let risk = 10;
  const reasonsRu: string[] = [];
  const reasonsEn: string[] = [];
  const reasonsEs: string[] = [];

  // 1. Защитная позиция + боковое давление / пресс.
  if (p < -0.25) {
    const defAdd = Math.round(Math.min(35, Math.abs(p) * 38));
    risk += defAdd;
    reasonsRu.push('Защитная позиция за центром: повышенный торсионный момент на плечевую кость');
    reasonsEn.push('Defensive position past center: elevated torsional moment on the humerus');
    reasonsEs.push('Posición defensiva detrás del centro: mayor momento torsional en el húmero');
  }

  // 2. Острый угол локтя (<90°) под нагрузкой или чрезмерно раскрытый угол (>135°).
  if (a.elbow < 90) {
    const acuteAdd = a.elbow < 80 ? 34 : 24;
    risk += acuteAdd;
    reasonsRu.push(`Острый угол локтя (${a.elbow}° < 90°): риск ухода в плоскость break-arm`);
    reasonsEn.push(`Acute elbow angle (${a.elbow}° < 90°): risk of entering the break-arm plane`);
    reasonsEs.push(`Ángulo agudo del codo (${a.elbow}° < 90°): riesgo de entrar en el plano break-arm`);
  } else if (a.elbow > 135 && p < -0.1) {
    risk += 18;
    reasonsRu.push(`Раскрытый локоть (${a.elbow}°) в защите: контролируйте связки локтя и ось плеча`);
    reasonsEn.push(`Open elbow (${a.elbow}°) in defense: monitor elbow ligaments and shoulder axis`);
    reasonsEs.push(`Codo abierto (${a.elbow}°) en defensa: controla los ligamentos del codo y el eje del hombro`);
  }

  // 3. Отданная/разогнутая кисть с боковым давлением или прессом.
  if (a.wrist < -10 && (input.techniqueId === 'press' || input.presetId === 'flop_wrist_press' || p < -0.15)) {
    risk += 24;
    reasonsRu.push(`Кисть разогнута (${a.wrist}°) при боковом векторе: следите, чтобы плечо оставалось за кистью`);
    reasonsEn.push(`Extended wrist (${a.wrist}°) with lateral drive: keep the shoulder strictly behind the hand`);
    reasonsEs.push(`Muñeca extendida (${a.wrist}°) con empuje lateral: mantén el hombro detrás de la mano`);
  }

  // 4. Пресс / боковое давление в защите (break-arm сценарий).
  if (input.techniqueId === 'press' && p < -0.15) {
    risk += 22;
    reasonsRu.push('Боковое давление в проигрышной позиции: сдайте угол или уйдите в защиту корпусом');
    reasonsEn.push('Side pressure in a losing position: reset the angle or bring the torso behind the arm');
    reasonsEs.push('Presión lateral en posición perdedora: corrige el ángulo o alinea el tronco detrás del brazo');
  }

  // 5. Смещение локтя относительно подушки (своя подушка: x=-0.17, y=0.785, z=-0.10).
  const elbowPadDriftCm = input.pose
    ? Math.round(
        Math.hypot(input.pose.elbow[0] - -0.17, input.pose.elbow[1] - 0.785, input.pose.elbow[2] - -0.1) * 1000,
      ) / 10
    : Math.round((Math.abs(p) * 8.5 + Math.max(0, 95 - a.elbow) * 0.12) * 10) / 10;
  const elbowOnPad = elbowPadDriftCm <= 14;
  if (!elbowOnPad) {
    risk += 16;
    reasonsRu.push(`Локоть сместился от центра подушки (${elbowPadDriftCm} см): верните опору`);
    reasonsEn.push(`Elbow drifted off pad center (${elbowPadDriftCm} cm): re-anchor on the pad`);
    reasonsEs.push(`El codo se desplazó del centro de la almohadilla (${elbowPadDriftCm} cm): reancla el apoyo`);
  }

  const riskScore = Math.max(0, Math.min(100, Math.round(risk)));
  const level: HumerusSafetyLevel = riskScore >= 65 ? 'danger' : riskScore >= 35 ? 'caution' : 'safe';

  if (reasonsRu.length === 0) {
    reasonsRu.push('Ось кисть–локоть–плечо в безопасной зоне: держите плечо в линии с кистью');
    reasonsEn.push('Wrist-elbow-shoulder axis is in the safe zone: keep the shoulder aligned with the hand');
    reasonsEs.push('Eje muñeca-codo-hombro en zona segura: mantén el hombro alineado con la mano');
  }

  return {
    level,
    riskScore,
    elbowAngleDeg: a.elbow,
    elbowOnPad,
    elbowPadDriftCm,
    reasonsRu,
    reasonsEn,
    reasonsEs,
  };
}

export interface ArmTorqueGroupLoad {
  key: ArmTorqueGroupKey;
  loadPct: number;
  level: 'ok' | 'warn' | 'danger';
}

export interface ArmTorqueSummary {
  groups: ArmTorqueGroupLoad[];
  elbowPadAligned: boolean;
  elbowPadDriftCm: number;
  /** Индекс рычага (0.50..1.50; выше 1.0 — выгодный рычаг). */
  leverageIndex: number;
}

/**
 * Сводка нагрузки 5 ключевых звеньев корпуса/руки и выравнивания локтя на подушке
 * для Biomechanics Torque & Leverage Summary HUD.
 */
export function computeArmTorqueSummary(input: {
  techniqueId: string;
  angles: ArmMatchAngles;
  progress: number;
  loads: readonly ArmMatchLoad[];
  pose?: Pick<ArmAthletePoseResult, 'shoulder' | 'elbow' | 'hand'> | null;
  presetId?: ArmMatchPresetId | null;
}): ArmTorqueSummary {
  const vectors = computeArmForceVectors(input);
  const vecMap = new Map(vectors.map((v) => [v.key, v.magnitude]));
  const safety = assessArmMatchHumerusSafety(input);
  const p = clampUnit(input.progress);
  const maxWeakLoad = input.loads.reduce((m, l) => Math.max(m, l.loadPct), 30);

  const levelFor = (pct: number): 'ok' | 'warn' | 'danger' => (pct >= 80 ? 'danger' : pct >= 58 ? 'warn' : 'ok');

  const bp = Math.round(clamp01((vecMap.get('back_pressure') ?? 0.5) * 0.85 + Math.abs(p) * 0.15) * 100);
  const sp = Math.round(
    clamp01((vecMap.get('side_pressure') ?? 0.5) * 0.82 + (safety.level === 'danger' ? 0.18 : 0.05)) * 100,
  );
  const pr = Math.round(clamp01((vecMap.get('pronation') ?? 0.5) * 0.88 + 0.08) * 100);
  const wf = Math.round(clamp01((vecMap.get('cupping') ?? 0.5) * 0.78 + (maxWeakLoad / 100) * 0.22) * 100);
  const ca = Math.round(clamp01(0.42 + Math.abs(p) * 0.36 + (input.techniqueId === 'press' ? 0.16 : 0.08)) * 100);

  const groups: ArmTorqueGroupLoad[] = [
    { key: 'back_pressure', loadPct: bp, level: levelFor(bp) },
    { key: 'side_pressure', loadPct: sp, level: levelFor(sp) },
    { key: 'pronators', loadPct: pr, level: levelFor(pr) },
    { key: 'wrist_flexors', loadPct: wf, level: levelFor(wf) },
    { key: 'core_anchor', loadPct: ca, level: levelFor(ca) },
  ];

  const wristBonus = clampUnit(input.angles.wrist / 35) * 0.18;
  const elbowBonus = input.angles.elbow >= 90 && input.angles.elbow <= 120 ? 0.14 : -0.1;
  const progressBonus = p * 0.22;
  const leverageIndex =
    Math.round(Math.max(0.5, Math.min(1.5, 1.0 + wristBonus + elbowBonus + progressBonus)) * 100) / 100;

  return {
    groups,
    elbowPadAligned: safety.elbowOnPad,
    elbowPadDriftCm: safety.elbowPadDriftCm,
    leverageIndex,
  };
}
