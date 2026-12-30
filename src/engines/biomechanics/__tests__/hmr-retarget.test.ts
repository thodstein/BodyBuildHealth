/**
 * hmr-retarget.test.ts — приближённый aim-ретаргет FULL_BODY-кадров (35 суставов) на LBS-риг
 * human-muscle-rig v1.2.0 (HMR, 118 костей): rest-константы/зеркало сторон, unit/finite кватернионы,
 * 48 aim-костей (ось/конечности + пояс верхней конечности girdle/acromion/scapula + пальцы *_01/*_02),
 * 24 поддержанных / 11 неподдержанных суставов, детерминизм, 5 библиотечных спек на фазах 0/50/100,
 * нейтральный кадр, симметрия L/R, пропуск битой кости, кламп/масштаб pelvisPosition, пометки RU/EN.
 * Без WebGL/браузера — чистый движок.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeAnthropometry } from '../anthropometry';
import { FULL_BODY_JOINTS, simulateFullBodyCurve, simulateFullBodyMotion } from '../full-body';
import type { FullBodyFrame, FullBodyMotionSpec } from '../full-body';
import {
  HMR_HEIGHT_M,
  HMR_PELVIS_CLAMP_M,
  HMR_REST_PELVIS,
  HMR_REST_POSITIONS,
  HMR_RETARGET_BONES,
  HMR_RETARGET_NOTE_EN,
  HMR_RETARGET_NOTE_RU,
  HMR_RETARGET_PARENT,
  HMR_SUPPORTED_JOINTS,
  HMR_UNSUPPORTED_JOINTS,
  quatAngleDeg,
  retargetFullBodyFrameToHmr,
  retargetHmrForMotionSpec,
  smoothHmrPose,
  type HmrExternalPose,
  type HmrQuat,
} from '../hmr-retarget';
import { HMR_JOINT_NAMES } from '../../../data/biomechanics/human-muscle-rig-map';

const SPEC_DIR = join(process.cwd(), 'src/data/biomechanics/motion-sim');

function loadLibrarySpecs(): FullBodyMotionSpec[] {
  return readdirSync(SPEC_DIR)
    .filter((name) => name.endsWith('.spec.json'))
    .sort()
    .map((filename) => JSON.parse(readFileSync(join(SPEC_DIR, filename), 'utf8')) as FullBodyMotionSpec);
}

/**
 * Минимальная валидная FULL_BODY-спека покоя: кривые KNEE/HIP = 0° на всех фазах.
 * Кадр из неё даёт все 35 суставов в rest-позициях модели (антропометрия по умолчанию).
 */
function makeNeutralSpec(): FullBodyMotionSpec {
  return {
    schemaVersion: 1,
    id: 'test_hmr_neutral_001',
    slug: 'test_hmr_neutral',
    titleRu: 'Нейтральная стойка (тест ретаргета)',
    titleEn: 'Neutral stance (retarget test)',
    sourceText: 'Тестовый кадр покоя для ретаргета HMR.',
    discipline: 'GENERAL',
    plane: 'SAGITTAL',
    durationSec: 1,
    pullOnly: true,
    phases: [
      { id: 'start', labelRu: 'Старт', phasePct: 0 },
      { id: 'end', labelRu: 'Финиш', phasePct: 100 },
    ],
    timeline: { durationSec: 1, playPause: true, scrub: true, jointAngleHud: true, phaseLabels: true },
    assumptions: ['тестовый кадр покоя: все углы 0°'],
    joints: [
      { joint: 'KNEE', dof: 'flexion_extension', curve: { startDeg: 0, bottomDeg: 0, endDeg: 0 } },
      { joint: 'HIP', dof: 'flexion_extension', curve: { startDeg: 0, bottomDeg: 0, endDeg: 0 } },
    ],
    muscles: [
      {
        bundleId: 'rectus_femoris',
        role: 'agonist',
        joints: ['KNEE', 'HIP'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
      },
    ],
  };
}

function neutralFrame(): FullBodyFrame {
  return simulateFullBodyMotion(makeNeutralSpec(), 0, { anthropometry: normalizeAnthropometry(null) });
}

function cloneFrame(frame: FullBodyFrame): FullBodyFrame {
  return JSON.parse(JSON.stringify(frame)) as FullBodyFrame;
}

function expectUnitPose(pose: HmrExternalPose | null, minQuats = 1): HmrExternalPose {
  expect(pose).not.toBeNull();
  const p = pose as HmrExternalPose;
  const entries = Object.entries(p.quaternions);
  expect(entries.length).toBeGreaterThanOrEqual(minQuats);
  for (const [bone, q] of entries) {
    expect(q.length, bone).toBe(4);
    for (const v of q) expect(Number.isFinite(v), `${bone} component`).toBe(true);
    expect(Math.abs(Math.hypot(q[0], q[1], q[2], q[3]) - 1), `${bone} unit length`).toBeLessThan(1e-6);
  }
  if (p.pelvisPosition !== undefined) {
    expect(p.pelvisPosition.length).toBe(3);
    for (const v of p.pelvisPosition) expect(Number.isFinite(v), 'pelvisPosition component').toBe(true);
  }
  return p;
}

/** Произведение кватернионов (порядок как в движке: a * b — сначала b, затем a). */
function mulQuat(a: HmrQuat, b: HmrQuat): HmrQuat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Мировой кватернион кости из локальных кватернионов позы (по HMR_RETARGET_PARENT; чужие узлы — identity). */
function hmrWorldQuat(pose: HmrExternalPose, bone: string): HmrQuat {
  const chain: HmrQuat[] = [];
  let cur: string | undefined = bone;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const q = pose.quaternions[cur];
    if (q) chain.push(q);
    cur = HMR_RETARGET_PARENT[cur];
  }
  let world: HmrQuat = [0, 0, 0, 1];
  for (let i = chain.length - 1; i >= 0; i--) world = mulQuat(world, chain[i]);
  return world;
}

/** Зеркало X для поворота: (x, y, z, w) → (x, −y, −z, w) (с точностью до знака кватерниона). */
function mirrorQuatX(q: HmrQuat): HmrQuat {
  return [q[0], -q[1], -q[2], q[3]];
}

/** Угол относительного поворота между двумя кватернионами (градусы): 2·acos(|dot|). */
function quatAngleBetween(a: HmrQuat | undefined, b: HmrQuat | undefined): number {
  if (!a || !b) return Number.NaN;
  const dot = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
  return (2 * Math.acos(dot) * 180) / Math.PI;
}

describe('hmr-retarget — rest-константы HMR v1.2.0 и состав ретаргета', () => {
  it('rest-позиции: pelvis ≈ (0, 0.855019, 0.037071); правая сторона в −X, левая — зеркало в +X', () => {
    expect(HMR_REST_POSITIONS.pelvis[0]).toBe(0);
    expect(HMR_REST_POSITIONS.pelvis[1]).toBeCloseTo(0.855019, 6);
    expect(HMR_REST_POSITIONS.pelvis[2]).toBeCloseTo(0.037071, 6);
    expect(HMR_REST_PELVIS).toBe(HMR_REST_POSITIONS.pelvis);

    const rightSideBones = [
      'girdle_r',
      'acromion_r',
      'scapula_r',
      'upper_arm_r',
      'forearm_r',
      'hand_r',
      'index_01_r',
      'index_02_r',
      'index_03_r',
      'middle_01_r',
      'middle_02_r',
      'middle_03_r',
      'ring_01_r',
      'ring_02_r',
      'ring_03_r',
      'little_01_r',
      'little_02_r',
      'little_03_r',
      'thumb_01_r',
      'thumb_02_r',
      'thumb_03_r',
      'thigh_r',
      'shin_r',
      'foot_r',
      'toes_r',
    ];
    for (const boneR of rightSideBones) {
      const boneL = boneR.replace(/_r$/, '_l');
      const r = HMR_REST_POSITIONS[boneR];
      const l = HMR_REST_POSITIONS[boneL];
      expect(r, boneR).toBeDefined();
      expect(l, boneL).toBeDefined();
      expect(r[0], `${boneR} X < 0`).toBeLessThan(0);
      expect(l[0], `${boneL} X > 0`).toBeGreaterThan(0);
      expect(l[0], `${boneL} mirror X`).toBeCloseTo(-r[0], 9);
      expect(l[1]).toBe(r[1]);
      expect(l[2]).toBe(r[2]);
    }
    // Срединные кости без зеркала по X.
    for (const name of ['pelvis', 'spine_01', 'spine_05', 'neck_01', 'head']) {
      expect(HMR_REST_POSITIONS[name][0], name).toBe(0);
    }
    expect(HMR_REST_POSITIONS.upper_arm_r[1]).toBeCloseTo(1.315096, 6);
    expect(HMR_REST_POSITIONS.hand_r[1]).toBeCloseTo(0.809943, 6);
    expect(HMR_REST_POSITIONS.toes_r[2]).toBeCloseTo(0.175462, 6);
    // Новые rest-позиции из human-muscle-rig.json v1.2.0 (пояс верхней конечности и фаланги).
    expect(HMR_REST_POSITIONS.girdle_r[1]).toBeCloseTo(1.315187, 6);
    expect(HMR_REST_POSITIONS.acromion_r[0]).toBeCloseTo(-0.14349, 6);
    expect(HMR_REST_POSITIONS.scapula_r[2]).toBeCloseTo(0.096801, 6);
    expect(HMR_REST_POSITIONS.index_02_r[1]).toBeCloseTo(0.688409, 6);
    expect(HMR_REST_POSITIONS.ring_02_r[2]).toBeCloseTo(0.160537, 6);
    expect(HMR_REST_POSITIONS.little_03_r[0]).toBeCloseTo(-0.222772, 6);
    expect(HMR_REST_POSITIONS.thumb_02_r[2]).toBeCloseTo(0.148665, 6);
  });

  it('48 aim-костей HMR: ось/конечности + пояс верхней конечности (girdle/acromion/scapula) + пальцы *_01/*_02', () => {
    expect(HMR_RETARGET_BONES.length).toBe(48);
    expect(new Set(HMR_RETARGET_BONES).size).toBe(48);
    for (const bone of [
      'spine_01',
      'spine_02',
      'spine_03',
      'spine_04',
      'spine_05',
      'neck_01',
      'neck_02',
      'head',
      'girdle_l',
      'girdle_r',
      'acromion_l',
      'acromion_r',
      'scapula_l',
      'scapula_r',
      'upper_arm_l',
      'upper_arm_r',
      'forearm_l',
      'forearm_r',
      'hand_l',
      'hand_r',
      'index_01_l',
      'index_01_r',
      'index_02_l',
      'index_02_r',
      'middle_01_l',
      'middle_01_r',
      'middle_02_l',
      'middle_02_r',
      'ring_01_l',
      'ring_01_r',
      'ring_02_l',
      'ring_02_r',
      'little_01_l',
      'little_01_r',
      'little_02_l',
      'little_02_r',
      'thumb_01_l',
      'thumb_01_r',
      'thumb_02_l',
      'thumb_02_r',
      'thigh_l',
      'thigh_r',
      'shin_l',
      'shin_r',
      'foot_l',
      'foot_r',
      'toes_l',
      'toes_r',
    ]) {
      expect(HMR_RETARGET_BONES, bone).toContain(bone);
    }
    // Третьи фаланги *_03 не аимим — они наследуют *_02 (identity относительно родителя).
    expect(HMR_RETARGET_BONES.some((bone) => /_0[3]_/.test(bone))).toBe(false);
  });

  it('имена костей ретаргета/иерархии/rest-позиций существуют в HMR_JOINT_NAMES (118 костей GLB)', () => {
    const jointNames = new Set<string>(HMR_JOINT_NAMES);
    expect(jointNames.size).toBe(118);
    for (const bone of HMR_RETARGET_BONES) expect(jointNames.has(bone), `aim ${bone}`).toBe(true);
    for (const bone of Object.keys(HMR_REST_POSITIONS)) expect(jointNames.has(bone), `rest ${bone}`).toBe(true);
    for (const [bone, parent] of Object.entries(HMR_RETARGET_PARENT)) {
      expect(jointNames.has(bone), `parent key ${bone}`).toBe(true);
      expect(jointNames.has(parent), `parent of ${bone} = ${parent}`).toBe(true);
    }
    // Иерархия цепочек HMR: hand → {index,middle,ring,little,thumb}_01 → _02 → _03; spine_05 → girdle.
    for (const suffix of ['l', 'r']) {
      expect(HMR_RETARGET_PARENT[`girdle_${suffix}`]).toBe('spine_05');
      expect(HMR_RETARGET_PARENT[`acromion_${suffix}`]).toBe(`shoulder_${suffix}`);
      expect(HMR_RETARGET_PARENT[`scapula_${suffix}`]).toBe(`acromion_${suffix}`);
      expect(HMR_RETARGET_PARENT[`upper_arm_${suffix}`]).toBe(`scapula_${suffix}`);
      for (const finger of ['index', 'middle', 'ring', 'little', 'thumb']) {
        expect(HMR_RETARGET_PARENT[`${finger}_01_${suffix}`]).toBe(`hand_${suffix}`);
        expect(HMR_RETARGET_PARENT[`${finger}_02_${suffix}`]).toBe(`${finger}_01_${suffix}`);
        expect(HMR_RETARGET_PARENT[`${finger}_03_${suffix}`]).toBe(`${finger}_02_${suffix}`);
      }
    }
  });

  it('противоположные направления (180°): ветка quatFromUnitVectors даёт unit-кватернион 180° без NaN', () => {
    const ua = HMR_REST_POSITIONS.upper_arm_r;
    const fa = HMR_REST_POSITIONS.forearm_r;
    const restDir = [fa[0] - ua[0], fa[1] - ua[1], fa[2] - ua[2]];
    const len = Math.hypot(restDir[0], restDir[1], restDir[2]);
    expect(len).toBeGreaterThan(0.1);
    // Целевое направление = точно противоположное rest-направлению предплечья (HMR upper_arm_r → forearm_r).
    const targetHmr = [-restDir[0] / len, -restDir[1] / len, -restDir[2] / len];
    // Обратная конвертация HMR→frame: frame.x = Z, frame.y = Y, frame.z = −X (прямая: hmr = (−z, y, x)).
    const targetFrame = { x: targetHmr[2], y: targetHmr[1], z: -targetHmr[0] };
    const origin = { x: 0, y: 1, z: 0 };
    const elbow = {
      x: origin.x + targetFrame.x * 0.3,
      y: origin.y + targetFrame.y * 0.3,
      z: origin.z + targetFrame.z * 0.3,
    };
    const frame = {
      joints: [
        { joint: 'SHOULDER', side: 'RIGHT', dof: 'flexion_extension', angleDeg: 0, specified: true, position: origin },
        { joint: 'ELBOW', side: 'RIGHT', dof: 'flexion_extension', angleDeg: 0, specified: true, position: elbow },
      ],
    } as unknown as FullBodyFrame;
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(frame), 1);
    const q = pose.quaternions.upper_arm_r;
    expect(q).toBeDefined();
    expect(Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2]) && Number.isFinite(q[3])).toBe(true);
    expect(quatAngleDeg(q)).toBeCloseTo(180, 2);
  });

  it('поддержанные (24) + неподдержанные (11) суставы каталога 35: разбиение без пересечений и пропусков', () => {
    const catalog = FULL_BODY_JOINTS.map((j) => j.id);
    expect(catalog.length).toBe(35);
    expect(HMR_SUPPORTED_JOINTS.length).toBe(24);
    expect(HMR_UNSUPPORTED_JOINTS.length).toBe(11);
    expect(new Set([...HMR_SUPPORTED_JOINTS, ...HMR_UNSUPPORTED_JOINTS]).size).toBe(35);
    for (const id of catalog) {
      const inSupported = HMR_SUPPORTED_JOINTS.includes(id);
      const inUnsupported = HMR_UNSUPPORTED_JOINTS.includes(id);
      expect(inSupported !== inUnsupported, id).toBe(true);
    }
    const expectedSupported = [
      'SACROILIAC',
      'LUMBAR_L4_L5',
      'LUMBAR_SPINE',
      'THORACIC_SPINE',
      'CERVICAL_SPINE',
      'CRANIO_CERVICAL',
      'ATLANTO_AXIAL',
      'STERNOCLAVICULAR',
      'ACROMIOCLAVICULAR',
      'SCAPULOTHORACIC',
      'SHOULDER',
      'ELBOW',
      'WRIST',
      'THUMB_CMC',
      'THUMB_MCP',
      'THUMB_IP',
      'FINGER_MCP',
      'FINGER_PIP',
      'FINGER_DIP',
      'HIP',
      'KNEE',
      'ANKLE',
      'MTP',
      'TOE_IP',
    ];
    const expectedUnsupported = [
      'TEMPOROMANDIBULAR',
      'COSTOVERTEBRAL',
      'PUBIC_SYMPHYSIS',
      'PROXIMAL_RADIOULNAR',
      'DISTAL_RADIOULNAR',
      'PATELLOFEMORAL',
      'PROXIMAL_TIBIOFIBULAR',
      'DISTAL_TIBIOFIBULAR',
      'SUBTALAR',
      'MIDTARSAL',
      'TARSOMETATARSAL',
    ];
    expect([...HMR_SUPPORTED_JOINTS].sort()).toEqual([...expectedSupported].sort());
    expect([...HMR_UNSUPPORTED_JOINTS].sort()).toEqual([...expectedUnsupported].sort());
    for (const id of expectedSupported) {
      expect(HMR_SUPPORTED_JOINTS, id).toContain(id);
    }
    for (const id of expectedUnsupported) {
      expect(HMR_UNSUPPORTED_JOINTS, id).toContain(id);
    }
  });

  it('честные пометки RU/EN: перечисляют поддержанные/неподдержанные суставы; EN без кириллицы', () => {
    expect(HMR_RETARGET_NOTE_RU).toContain('Ретаргет приблизительный');
    expect(HMR_RETARGET_NOTE_RU).toContain('48 aim-костей');
    expect(HMR_RETARGET_NOTE_RU).toContain('24 из 35');
    expect(HMR_RETARGET_NOTE_RU).toContain('11 из 35');
    expect(HMR_RETARGET_NOTE_RU).toContain('не суставная точность');
    expect(HMR_RETARGET_NOTE_RU).toContain('не диагноз');
    for (const id of [...HMR_SUPPORTED_JOINTS, ...HMR_UNSUPPORTED_JOINTS]) {
      expect(HMR_RETARGET_NOTE_RU, `RU note: ${id}`).toContain(id);
    }
    expect(HMR_RETARGET_NOTE_EN).not.toMatch(/[А-Яа-яЁё]/);
    expect(HMR_RETARGET_NOTE_EN).toContain('Retarget is approximate');
    expect(HMR_RETARGET_NOTE_EN).toContain('48 HMR aim bones');
    expect(HMR_RETARGET_NOTE_EN).toContain('24 of the 35');
    expect(HMR_RETARGET_NOTE_EN).toContain('11 of the 35');
    expect(HMR_RETARGET_NOTE_EN).toContain('not joint-level accuracy');
    expect(HMR_RETARGET_NOTE_EN).toContain('not a diagnosis');
    for (const id of [...HMR_SUPPORTED_JOINTS, ...HMR_UNSUPPORTED_JOINTS]) {
      expect(HMR_RETARGET_NOTE_EN, `EN note: ${id}`).toContain(id);
    }
  });
});

describe('hmr-retarget — нейтральный кадр, детерминизм, ошибки', () => {
  it('нейтральный кадр (все углы 0°): 48 unit/finite кватернионов; голова ≈ identity; таз в rest', () => {
    const frame = neutralFrame();
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(frame), 48);
    expect(Object.keys(pose.quaternions).sort()).toEqual([...HMR_RETARGET_BONES].sort());

    // Допуск нейтрального кадра: HMR rest отличается от rest-стойки модели — руки в HMR слегка разведены
    // (~10°), позвоночник HMR изогнут (~19° на сегмент), стопа наклонена (~7°). Мировой aim-поворот
    // верхней руки/бедра — в пределах 30°/10°; локальный upper_arm дополнительно компенсирует aim лопатки
    // (Δ_scapula ≈ 33° в нейтральном кадре), поэтому его локальный угол больше, а мировой — тот же.
    const upperArmR = pose.quaternions.upper_arm_r;
    const upperArmL = pose.quaternions.upper_arm_l;
    const thighR = pose.quaternions.thigh_r;
    const thighL = pose.quaternions.thigh_l;
    expect(quatAngleDeg(hmrWorldQuat(pose, 'upper_arm_r'))).toBeLessThan(30);
    expect(quatAngleDeg(hmrWorldQuat(pose, 'upper_arm_l'))).toBeLessThan(30);
    expect(quatAngleDeg(upperArmR)).toBeLessThan(50);
    expect(quatAngleDeg(upperArmL)).toBeLessThan(50);
    expect(quatAngleDeg(thighR)).toBeLessThan(10);
    expect(quatAngleDeg(thighL)).toBeLessThan(10);
    // Голова наследует neck_02: локальный кватернион ≈ identity.
    expect(quatAngleDeg(pose.quaternions.head)).toBeLessThan(1e-4);
    // Симметрия нейтральной стойки: |w| левой/правой руки и ноги совпадают.
    expect(Math.abs(upperArmL[3])).toBeCloseTo(Math.abs(upperArmR[3]), 6);
    expect(Math.abs(thighL[3])).toBeCloseTo(Math.abs(thighR[3]), 6);

    // Нейтральный HIP модели (x=0, z=0, y=hipY) → дельта 0 → pelvis остаётся в rest HMR.
    expect(pose.pelvisPosition).toBeDefined();
    const pp = pose.pelvisPosition as [number, number, number];
    expect(pp[0]).toBeCloseTo(HMR_REST_PELVIS[0], 6);
    expect(pp[1]).toBeCloseTo(HMR_REST_PELVIS[1], 6);
    expect(pp[2]).toBeCloseTo(HMR_REST_PELVIS[2], 6);
  });

  it('нейтральный кадр: aim-кости пояса верхней конечности и пальцев (*_01/*_02) присутствуют, *_03 отсутствуют', () => {
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(neutralFrame()), 48);
    for (const bone of [
      'girdle_r',
      'girdle_l',
      'acromion_l',
      'acromion_r',
      'scapula_r',
      'scapula_l',
      'index_01_r',
      'index_02_l',
      'middle_01_r',
      'middle_02_l',
      'ring_01_r',
      'ring_02_l',
      'little_02_r',
      'little_02_l',
      'thumb_01_r',
      'thumb_02_l',
    ]) {
      const q = pose.quaternions[bone];
      expect(q, bone).toBeDefined();
      if (!q) continue;
      for (const v of q) expect(Number.isFinite(v), `${bone} finite`).toBe(true);
      expect(Math.abs(Math.hypot(q[0], q[1], q[2], q[3]) - 1), `${bone} unit`).toBeLessThan(1e-6);
    }
    // Третьи фаланги не аимим: их нет в выходе (следуют за *_02 в риге).
    for (const bone of Object.keys(pose.quaternions)) {
      expect(/_0[3]_/.test(bone), `${bone} не должен быть aim-костью`).toBe(false);
    }
  });

  it('симметрия L/R: локальные кватернионы парных aim-костей — зеркало X (x, −y, −z, w)', () => {
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(neutralFrame()), 48);
    const lateral = HMR_RETARGET_BONES.filter((bone) => bone.endsWith('_l') || bone.endsWith('_r'));
    expect(lateral.length).toBe(40);
    const stems = [
      'girdle',
      'acromion',
      'scapula',
      'upper_arm',
      'forearm',
      'hand',
      'index_01',
      'index_02',
      'middle_01',
      'middle_02',
      'ring_01',
      'ring_02',
      'little_01',
      'little_02',
      'thumb_01',
      'thumb_02',
      'thigh',
      'shin',
      'foot',
      'toes',
    ];
    for (const stem of stems) {
      const qR = pose.quaternions[`${stem}_r`];
      const qL = pose.quaternions[`${stem}_l`];
      expect(qR, `${stem}_r`).toBeDefined();
      expect(qL, `${stem}_l`).toBeDefined();
      if (!qR || !qL) continue;
      const m = mirrorQuatX(qR);
      // Кватернионы q и −q задают один поворот → сравниваем |dot| с зеркалом правой кости.
      const dot = Math.abs(qL[0] * m[0] + qL[1] * m[1] + qL[2] * m[2] + qL[3] * m[3]);
      expect(dot, `${stem} mirror dot`).toBeCloseTo(1, 6);
    }
  });

  it('детерминизм: повторные вызовы deep-equal и одинаковый JSON; входной кадр не мутируется', () => {
    const frame = neutralFrame();
    const snapshot = JSON.stringify(frame);
    const first = retargetFullBodyFrameToHmr(frame);
    const second = retargetFullBodyFrameToHmr(frame);
    expect(first).not.toBeNull();
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(JSON.stringify(frame)).toBe(snapshot);

    // quatAngleDeg — чистая функция.
    expect(quatAngleDeg([0, 0, 0, 1])).toBeCloseTo(0, 10);
    expect(quatAngleDeg([0, 0, 0, -1])).toBeCloseTo(0, 10);
    expect(quatAngleDeg([0, 1, 0, 0])).toBeCloseTo(180, 10);
  });

  it('невалидный/пустой кадр → null; нулевая длина одной цели пропускает только её кость', () => {
    expect(retargetFullBodyFrameToHmr(null as unknown as FullBodyFrame)).toBeNull();
    expect(retargetFullBodyFrameToHmr({} as FullBodyFrame)).toBeNull();
    expect(retargetFullBodyFrameToHmr({ joints: [] } as unknown as FullBodyFrame)).toBeNull();
    expect(
      retargetFullBodyFrameToHmr({
        joints: [{ joint: 'HIP', side: 'LEFT', position: { x: Number.NaN, y: 0, z: 0 }, specified: true }],
      } as unknown as FullBodyFrame),
    ).toBeNull();
    // Одна валидная позиция HIP без остальных целей → aim-костей нет → null.
    expect(
      retargetFullBodyFrameToHmr({
        joints: [{ joint: 'HIP', side: 'LEFT', position: { x: 0, y: 1, z: 0.1 }, specified: true }],
      } as unknown as FullBodyFrame),
    ).toBeNull();
    expect(retargetHmrForMotionSpec({} as FullBodyMotionSpec, 50)).toBeNull();

    // ELBOW LEFT совпал с SHOULDER LEFT → upper_arm_l пропущен, остальные кости целы.
    const broken = cloneFrame(neutralFrame());
    const shoulder = broken.joints.find((j) => j.joint === 'SHOULDER' && j.side === 'LEFT');
    const elbow = broken.joints.find((j) => j.joint === 'ELBOW' && j.side === 'LEFT');
    expect(shoulder && elbow).toBeTruthy();
    if (shoulder && elbow) elbow.position = { ...shoulder.position };
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(broken), 40);
    expect(pose.quaternions.upper_arm_l).toBeUndefined();
    expect(pose.quaternions.upper_arm_r).toBeDefined();
    expect(pose.quaternions.forearm_r).toBeDefined();
    expect(pose.quaternions.thigh_l).toBeDefined();
    expect(pose.quaternions.thigh_r).toBeDefined();
    expect(Object.keys(pose.quaternions).length).toBeLessThan(HMR_RETARGET_BONES.length);
  });

  it('pelvisPosition: масштаб по росту HMR/модели и кламп ±0.4 м по каждой оси на экстремальном кадре', () => {
    const a = normalizeAnthropometry(null);
    const scale = HMR_HEIGHT_M / (a.heightCm / 100);

    // Умеренное смещение HIP в кадре: x (вперёд) +0.1 м, y (вверх) −0.2 м, z без изменений.
    const moved = cloneFrame(neutralFrame());
    for (const row of moved.joints) {
      if (row.joint === 'HIP' && (row.side === 'LEFT' || row.side === 'RIGHT')) {
        row.position = { x: row.position.x + 0.1, y: row.position.y - 0.2, z: row.position.z };
      }
    }
    const movedPose = expectUnitPose(retargetFullBodyFrameToHmr(moved, a), 40);
    const mp = movedPose.pelvisPosition as [number, number, number];
    // x кадра → Z HMR; y кадра → Y HMR; z кадра (таз по центру) → X HMR без дельты.
    expect(mp[0]).toBeCloseTo(HMR_REST_PELVIS[0], 6);
    expect(mp[1]).toBeCloseTo(HMR_REST_PELVIS[1] - 0.2 * scale, 6);
    expect(mp[2]).toBeCloseTo(HMR_REST_PELVIS[2] + 0.1 * scale, 6);

    // Экстремальный кадр: HIP уводим далеко → каждая ось клампится к rest ± 0.4 м.
    const extreme = cloneFrame(neutralFrame());
    for (const row of extreme.joints) {
      if (row.joint === 'HIP' && (row.side === 'LEFT' || row.side === 'RIGHT')) {
        row.position = { x: 20, y: 50, z: -10 };
      }
    }
    const extremePose = expectUnitPose(retargetFullBodyFrameToHmr(extreme, a), 40);
    const ep = extremePose.pelvisPosition as [number, number, number];
    expect(ep[0]).toBeCloseTo(HMR_REST_PELVIS[0] + HMR_PELVIS_CLAMP_M, 6);
    expect(ep[1]).toBeCloseTo(HMR_REST_PELVIS[1] + HMR_PELVIS_CLAMP_M, 6);
    expect(ep[2]).toBeCloseTo(HMR_REST_PELVIS[2] + HMR_PELVIS_CLAMP_M, 6);
    for (let axis = 0; axis < 3; axis++) {
      expect(Math.abs(ep[axis] - HMR_REST_PELVIS[axis])).toBeLessThanOrEqual(HMR_PELVIS_CLAMP_M + 1e-9);
    }
  });
});

describe('hmr-retarget — 5 FULL_BODY-спек на фазах 0/50/100', () => {
  const specs = loadLibrarySpecs();

  it('библиотека: ≥ 5 спек (straight-punch, step-up, присед, жим, тяга)', () => {
    expect(specs.length).toBeGreaterThanOrEqual(5);
    const slugs = specs.map((s) => s.slug);
    for (const slug of [
      'straight_punch_right',
      'step_up_right',
      'barbell_back_squat_high_bar',
      'barbell_bench_press_flat',
      'barbell_deadlift_conventional',
    ]) {
      expect(slugs, slug).toContain(slug);
    }
  });

  it('для каждой спеки на 0/50/100%: 48 unit/finite кватернионов, pelvisPosition finite, позы меняются, спека не мутирует', () => {
    for (const spec of specs) {
      const before = JSON.stringify(spec);
      const serialized: string[] = [];
      for (const phase of [0, 50, 100]) {
        const pose = expectUnitPose(retargetHmrForMotionSpec(spec, phase), 48);
        expect(pose.pelvisPosition, `${spec.slug} @${phase}%`).toBeDefined();
        const pp = pose.pelvisPosition as [number, number, number];
        for (const v of pp) expect(Number.isFinite(v), `${spec.slug} @${phase}% pelvis`).toBe(true);
        for (let axis = 0; axis < 3; axis++) {
          expect(Math.abs(pp[axis] - HMR_REST_PELVIS[axis]), `${spec.slug} @${phase}% clamp`).toBeLessThanOrEqual(
            HMR_PELVIS_CLAMP_M + 1e-9,
          );
        }
        // Все кости — из известного набора HMR_RETARGET_BONES.
        for (const bone of Object.keys(pose.quaternions)) {
          expect(HMR_RETARGET_BONES, `${spec.slug} ${bone}`).toContain(bone);
        }
        serialized.push(JSON.stringify(pose));
      }
      expect(JSON.stringify(spec), `${spec.slug}: spec не мутирована`).toBe(before);
      // Фаза 50% (пик/середина) отличается от 0% и 100% — ретаргет реально реагирует на движение.
      expect(serialized[1], `${spec.slug}: 50% vs 0%`).not.toBe(serialized[0]);
      expect(serialized[1], `${spec.slug}: 50% vs 100%`).not.toBe(serialized[2]);
    }
  });

  it('детерминизм на спеке, округление/кламп фазы и независимость от антропометрии', () => {
    const spec = specs[0];
    const twice = [retargetHmrForMotionSpec(spec, 50), retargetHmrForMotionSpec(spec, 50)];
    expect(twice[1]).toEqual(twice[0]);
    expect(JSON.stringify(twice[1])).toBe(JSON.stringify(twice[0]));

    // Фаза округляется/клампится, как индекс кадра кривой (stepPct 1): тот же результат, что
    // retargetFullBodyFrameToHmr(simulateFullBodyCurve(spec, { stepPct: 1 }).frames[33]).
    expect(retargetHmrForMotionSpec(spec, 33.4)).toEqual(retargetHmrForMotionSpec(spec, 33));
    const curveFrame33 = simulateFullBodyCurve(spec, { stepPct: 1 }).frames[33];
    expect(retargetHmrForMotionSpec(spec, 33)).toEqual(retargetFullBodyFrameToHmr(curveFrame33));
    expect(retargetHmrForMotionSpec(spec, -25)).toEqual(retargetHmrForMotionSpec(spec, 0));
    expect(retargetHmrForMotionSpec(spec, 250)).toEqual(retargetHmrForMotionSpec(spec, 100));
    expect(retargetHmrForMotionSpec(spec, Number.NaN)).toEqual(retargetHmrForMotionSpec(spec, 0));

    // Другая антропометрия (рост 200 см, длинные сегменты) не ломает ретаргет.
    const custom = expectUnitPose(
      retargetHmrForMotionSpec(spec, 50, { heightCm: 200, thighCm: 50, shankCm: 50, torsoCm: 60 }),
      48,
    );
    expect(custom.pelvisPosition).toBeDefined();
  });

  it('пик приседа (42%) даёт иные кватернионы бёдер/коленей/голеностопов, чем старт (0%)', () => {
    const squat = specs.find((s) => s.slug === 'barbell_back_squat_high_bar');
    expect(squat).toBeTruthy();
    if (!squat) return;
    const start = expectUnitPose(retargetHmrForMotionSpec(squat, 0), 48);
    const bottom = expectUnitPose(retargetHmrForMotionSpec(squat, 42), 48);
    const diffAngle = (bone: string): number => {
      const a = start.quaternions[bone] as HmrQuat | undefined;
      const b = bottom.quaternions[bone] as HmrQuat | undefined;
      expect(a, bone).toBeDefined();
      expect(b, bone).toBeDefined();
      if (!a || !b) return 0;
      // Угол относительного поворота между кватернионами: 2·acos(|dot|).
      const dot = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
      return (2 * Math.acos(dot) * 180) / Math.PI;
    };
    expect(diffAngle('thigh_r')).toBeGreaterThan(5);
    expect(diffAngle('thigh_l')).toBeGreaterThan(5);
    expect(diffAngle('shin_r')).toBeGreaterThan(5);
    expect(diffAngle('foot_r')).toBeGreaterThan(1);
  });

  it('straight-punch: фазы 0 vs 50 меняют girdle/acromion/scapula, upper_arm/forearm остаются unit/finite', () => {
    const punch = specs.find((s) => s.slug === 'straight_punch_right');
    expect(punch).toBeTruthy();
    if (!punch) return;
    const start = expectUnitPose(retargetHmrForMotionSpec(punch, 0), 48);
    const mid = expectUnitPose(retargetHmrForMotionSpec(punch, 50), 48);
    // Кривые STERNOCLAVICULAR/ACROMIOCLAVICULAR/SCAPULOTHORACIC в спеке не нулевые на 50% → aim пояса реагирует.
    for (const bone of ['girdle_r', 'girdle_l', 'acromion_r', 'acromion_l', 'scapula_r', 'scapula_l']) {
      expect(start.quaternions[bone], `${bone} @0`).toBeDefined();
      expect(mid.quaternions[bone], `${bone} @50`).toBeDefined();
      expect(quatAngleBetween(start.quaternions[bone], mid.quaternions[bone]), bone).toBeGreaterThan(0.5);
    }
    // Цепь руки остаётся unit/finite (проверено expectUnitPose) и присутствует по обе стороны.
    for (const bone of ['upper_arm_r', 'upper_arm_l', 'forearm_r', 'forearm_l', 'hand_r', 'hand_l']) {
      const q = mid.quaternions[bone];
      expect(q, bone).toBeDefined();
      if (!q) continue;
      expect(Math.abs(Math.hypot(q[0], q[1], q[2], q[3]) - 1), `${bone} unit`).toBeLessThan(1e-6);
    }
  });

  it('присед: фазы 0 vs 50 меняют middle_01_*/middle_02_* (кривые FINGER_MCP/FINGER_PIP); *_03 нет; thumb_01_* есть', () => {
    const squat = specs.find((s) => s.slug === 'barbell_back_squat_high_bar');
    expect(squat).toBeTruthy();
    if (!squat) return;
    const start = expectUnitPose(retargetHmrForMotionSpec(squat, 0), 48);
    const mid = expectUnitPose(retargetHmrForMotionSpec(squat, 50), 48);
    for (const bone of ['middle_01_r', 'middle_01_l', 'middle_02_r', 'middle_02_l']) {
      expect(start.quaternions[bone], `${bone} @0`).toBeDefined();
      expect(mid.quaternions[bone], `${bone} @50`).toBeDefined();
      expect(quatAngleBetween(start.quaternions[bone], mid.quaternions[bone]), bone).toBeGreaterThan(0.5);
    }
    // Третьи фаланги не аимим (identity относительно *_02) — их нет в выходе ни на одной фазе.
    for (const pose of [start, mid]) {
      for (const bone of Object.keys(pose.quaternions)) {
        expect(/_0[3]_/.test(bone), bone).toBe(false);
      }
    }
    // Большой палец (THUMB_CMC/MCP в спеке не заданы явно, но позиции есть) — aim-кость присутствует.
    const thumbProx = mid.quaternions.thumb_01_r;
    expect(thumbProx, 'thumb_01_r').toBeDefined();
    expect(mid.quaternions.thumb_01_l, 'thumb_01_l').toBeDefined();
    if (thumbProx) {
      expect(Math.abs(Math.hypot(thumbProx[0], thumbProx[1], thumbProx[2], thumbProx[3]) - 1)).toBeLessThan(1e-6);
    }
  });

  it('Wave 3: forearm pronation/supination twist, scapulothoracic 2:1 coupling, pelvic rotation & smoothHmrPose', () => {
    const base = neutralFrame();
    const basePose = expectUnitPose(retargetFullBodyFrameToHmr(base), 48);
    expect(basePose.pelvisRotation).toBeUndefined();

    // 1. Forearm pronation/supination twist (PROXIMAL_RADIOULNAR) + ±85° anatomical clamp.
    const pronated = cloneFrame(base);
    pronated.joints = pronated.joints.map((j) =>
      j.joint === 'PROXIMAL_RADIOULNAR' && j.side === 'RIGHT' ? { ...j, specified: true, angleDeg: 60 } : j,
    );
    const overPronated = cloneFrame(base);
    overPronated.joints = overPronated.joints.map((j) =>
      j.joint === 'PROXIMAL_RADIOULNAR' && j.side === 'RIGHT' ? { ...j, specified: true, angleDeg: 150 } : j,
    );
    const clampedMax = cloneFrame(base);
    clampedMax.joints = clampedMax.joints.map((j) =>
      j.joint === 'PROXIMAL_RADIOULNAR' && j.side === 'RIGHT' ? { ...j, specified: true, angleDeg: 85 } : j,
    );
    const p60 = expectUnitPose(retargetFullBodyFrameToHmr(pronated), 48);
    const p150 = expectUnitPose(retargetFullBodyFrameToHmr(overPronated), 48);
    const p85 = expectUnitPose(retargetFullBodyFrameToHmr(clampedMax), 48);
    expect(quatAngleBetween(basePose.quaternions.forearm_r, p60.quaternions.forearm_r)).toBeCloseTo(60, 1);
    expect(quatAngleBetween(p150.quaternions.forearm_r, p85.quaternions.forearm_r)).toBeLessThan(1e-3);

    // 2. Scapulothoracic 2:1 coupling when SHOULDER is elevated > 30° without explicit SCAPULOTHORACIC.
    const raised = cloneFrame(base);
    raised.joints = raised.joints.map((j) =>
      j.joint === 'SHOULDER' && j.side === 'RIGHT'
        ? { ...j, specified: true, dof: 'abduction_adduction', angleDeg: 120 }
        : j,
    );
    const pRaised = expectUnitPose(retargetFullBodyFrameToHmr(raised), 48);
    expect(quatAngleBetween(basePose.quaternions.scapula_r, pRaised.quaternions.scapula_r)).toBeGreaterThan(10);
    expect(quatAngleBetween(basePose.quaternions.girdle_r, pRaised.quaternions.girdle_r)).toBeGreaterThan(5);

    // 3. Pelvic tilt/rotation on non-neutral SACROILIAC & smoothHmrPose SLERP.
    const tilted = cloneFrame(base);
    tilted.joints = tilted.joints.map((j) => (j.joint === 'SACROILIAC' ? { ...j, specified: true, angleDeg: 12 } : j));
    const pTilted = expectUnitPose(retargetFullBodyFrameToHmr(tilted), 48);
    expect(pTilted.pelvisRotation).toBeDefined();
    expect(quatAngleDeg(pTilted.pelvisRotation as HmrQuat)).toBeCloseTo(12, 1);

    const blended = smoothHmrPose(basePose, p60, 0.5);
    expect(quatAngleBetween(basePose.quaternions.forearm_r, blended.quaternions.forearm_r)).toBeCloseTo(30, 1);
  });
});
