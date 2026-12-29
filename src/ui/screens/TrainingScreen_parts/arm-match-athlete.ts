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
