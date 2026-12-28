/**
 * hmr-retarget.test.ts — приближённый ретаргет FULL_BODY-кадров (35 суставов) на LBS-риг
 * human-muscle-rig v1.2.0 (HMR, 118 костей): rest-константы/зеркало сторон, unit/finite кватернионы,
 * детерминизм, 5 библиотечных спек на фазах 0/50/100, нейтральный кадр, пропуск битой кости,
 * кламп/масштаб pelvisPosition, честные списки поддержанных/неподдержанных суставов и пометки RU/EN.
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

describe('hmr-retarget — rest-константы HMR v1.2.0 и состав ретаргета', () => {
  it('rest-позиции: pelvis ≈ (0, 0.855019, 0.037071); правая сторона в −X, левая — зеркало в +X', () => {
    expect(HMR_REST_POSITIONS.pelvis[0]).toBe(0);
    expect(HMR_REST_POSITIONS.pelvis[1]).toBeCloseTo(0.855019, 6);
    expect(HMR_REST_POSITIONS.pelvis[2]).toBeCloseTo(0.037071, 6);
    expect(HMR_REST_PELVIS).toBe(HMR_REST_POSITIONS.pelvis);

    const rightSideBones = ['upper_arm_r', 'forearm_r', 'hand_r', 'thigh_r', 'shin_r', 'foot_r', 'toes_r'];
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
  });

  it('22 aim-кости HMR: позвоночник 5 сегментов + neck/head + по 2 руки/ноги/кисти/стопы/пальцы', () => {
    expect(HMR_RETARGET_BONES.length).toBe(22);
    expect(new Set(HMR_RETARGET_BONES).size).toBe(22);
    for (const bone of [
      'spine_01',
      'spine_02',
      'spine_03',
      'spine_04',
      'spine_05',
      'neck_01',
      'neck_02',
      'head',
      'upper_arm_l',
      'upper_arm_r',
      'forearm_l',
      'forearm_r',
      'hand_l',
      'hand_r',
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

  it('поддержанные (16) + неподдержанные (19) суставы каталога 35: разбиение без пересечений и пропусков', () => {
    const catalog = FULL_BODY_JOINTS.map((j) => j.id);
    expect(catalog.length).toBe(35);
    expect(HMR_SUPPORTED_JOINTS.length).toBe(16);
    expect(HMR_UNSUPPORTED_JOINTS.length).toBe(19);
    expect(new Set([...HMR_SUPPORTED_JOINTS, ...HMR_UNSUPPORTED_JOINTS]).size).toBe(35);
    for (const id of catalog) {
      const inSupported = HMR_SUPPORTED_JOINTS.includes(id);
      const inUnsupported = HMR_UNSUPPORTED_JOINTS.includes(id);
      expect(inSupported !== inUnsupported, id).toBe(true);
    }
    for (const id of [
      'SACROILIAC',
      'CRANIO_CERVICAL',
      'SHOULDER',
      'ELBOW',
      'WRIST',
      'FINGER_MCP',
      'HIP',
      'KNEE',
      'ANKLE',
      'MTP',
      'TOE_IP',
    ]) {
      expect(HMR_SUPPORTED_JOINTS, id).toContain(id);
    }
    for (const id of [
      'TEMPOROMANDIBULAR',
      'COSTOVERTEBRAL',
      'PUBIC_SYMPHYSIS',
      'SCAPULOTHORACIC',
      'THUMB_CMC',
      'FINGER_DIP',
      'PATELLOFEMORAL',
      'SUBTALAR',
      'TARSOMETATARSAL',
    ]) {
      expect(HMR_UNSUPPORTED_JOINTS, id).toContain(id);
    }
  });

  it('честные пометки RU/EN: перечисляют поддержанные/неподдержанные суставы; EN без кириллицы', () => {
    expect(HMR_RETARGET_NOTE_RU).toContain('Ретаргет приблизительный');
    expect(HMR_RETARGET_NOTE_RU).toContain('22 aim-костей');
    expect(HMR_RETARGET_NOTE_RU).toContain('16 из 35');
    expect(HMR_RETARGET_NOTE_RU).toContain('19 из 35 суставов');
    expect(HMR_RETARGET_NOTE_RU).toContain('не суставная точность');
    expect(HMR_RETARGET_NOTE_RU).toContain('не диагноз');
    for (const id of [...HMR_SUPPORTED_JOINTS, ...HMR_UNSUPPORTED_JOINTS]) {
      expect(HMR_RETARGET_NOTE_RU, `RU note: ${id}`).toContain(id);
    }
    expect(HMR_RETARGET_NOTE_EN).not.toMatch(/[А-Яа-яЁё]/);
    expect(HMR_RETARGET_NOTE_EN).toContain('Retarget is approximate');
    expect(HMR_RETARGET_NOTE_EN).toContain('16 of the 35');
    expect(HMR_RETARGET_NOTE_EN).toContain('19 of the 35 joints');
    expect(HMR_RETARGET_NOTE_EN).toContain('not joint-level accuracy');
    expect(HMR_RETARGET_NOTE_EN).toContain('not a diagnosis');
    for (const id of [...HMR_SUPPORTED_JOINTS, ...HMR_UNSUPPORTED_JOINTS]) {
      expect(HMR_RETARGET_NOTE_EN, `EN note: ${id}`).toContain(id);
    }
  });
});

describe('hmr-retarget — нейтральный кадр, детерминизм, ошибки', () => {
  it('нейтральный кадр (все углы 0°): 22 unit/finite кватерниона; голова ≈ identity; таз в rest', () => {
    const frame = neutralFrame();
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(frame), 22);
    expect(Object.keys(pose.quaternions).sort()).toEqual([...HMR_RETARGET_BONES].sort());

    // Допуск нейтрального кадра: HMR rest отличается от rest-стойки модели — руки в HMR слегка разведены
    // (~10°), позвоночник HMR изогнут (~19° на сегмент), стопа наклонена (~7°). Поэтому aim-кватернионы
    // нейтрального кадра малы, но не строго identity; верх рук/бёдер — в пределах 30°/10°.
    const upperArmR = pose.quaternions.upper_arm_r;
    const upperArmL = pose.quaternions.upper_arm_l;
    const thighR = pose.quaternions.thigh_r;
    const thighL = pose.quaternions.thigh_l;
    expect(quatAngleDeg(upperArmR)).toBeLessThan(30);
    expect(quatAngleDeg(upperArmL)).toBeLessThan(30);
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
    const pose = expectUnitPose(retargetFullBodyFrameToHmr(broken), 15);
    expect(pose.quaternions.upper_arm_l).toBeUndefined();
    expect(pose.quaternions.upper_arm_r).toBeDefined();
    expect(pose.quaternions.forearm_r).toBeDefined();
    expect(pose.quaternions.thigh_l).toBeDefined();
    expect(pose.quaternions.thigh_r).toBeDefined();
    expect(Object.keys(pose.quaternions).length).toBeLessThan(22);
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
    const movedPose = expectUnitPose(retargetFullBodyFrameToHmr(moved, a), 15);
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
    const extremePose = expectUnitPose(retargetFullBodyFrameToHmr(extreme, a), 15);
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

  it('для каждой спеки на 0/50/100%: ≥ 15 unit/finite кватернионов, pelvisPosition finite, позы меняются, спека не мутирует', () => {
    for (const spec of specs) {
      const before = JSON.stringify(spec);
      const serialized: string[] = [];
      for (const phase of [0, 50, 100]) {
        const pose = expectUnitPose(retargetHmrForMotionSpec(spec, phase), 15);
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
      15,
    );
    expect(custom.pelvisPosition).toBeDefined();
  });

  it('пик приседа (42%) даёт иные кватернионы бёдер/коленей/голеностопов, чем старт (0%)', () => {
    const squat = specs.find((s) => s.slug === 'barbell_back_squat_high_bar');
    expect(squat).toBeTruthy();
    if (!squat) return;
    const start = expectUnitPose(retargetHmrForMotionSpec(squat, 0), 15);
    const bottom = expectUnitPose(retargetHmrForMotionSpec(squat, 42), 15);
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
});
