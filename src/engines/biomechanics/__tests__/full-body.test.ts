import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  defaultAnthropometry,
  GRAVITY,
  normalizedBodyFractions,
  segmentInertiaKgM2,
  segmentMassKg,
} from '../anthropometry';
import {
  FULL_BODY_JOINTS,
  FULL_BODY_JOINT_IDS,
  FULL_BODY_MUSCLES,
  FULL_BODY_MUSCLE_IDS,
  FULL_BODY_REGIONS,
  evaluateFullBodyCurve,
  getFullBodyCatalogStats,
  getFullBodyOpenSimWeight,
  simulateFullBodyCurve,
  simulateFullBodyMotion,
  summarizeFullBodyDynamics,
  summarizeFullBodyFrame,
  summarizeFullBodyGravity,
  summarizeFullBodyKinematics,
  validateFullBodyMotionSpec,
} from '../full-body';
import type {
  FullBodyDynamicJointLoad,
  FullBodyDynamicsSummary,
  FullBodyFrame,
  FullBodyGravityJointId,
  FullBodyGravitySummary,
  FullBodyJointGravityLoad,
  FullBodyJointSide,
  FullBodyMotionSpec,
  FullBodyMuscleFrame,
} from '../full-body';
import type { FullBodyJointKey, LegacyJointKey } from '../types';
import { LEGACY_JOINT_KEYS } from '../types';
import { MUSCLE_CATALOG } from '../muscles';
import type { JointKey } from '../types';

const ALL_REGIONS = ['head_neck', 'trunk', 'pelvis', 'shoulder_girdle', 'upper_limb', 'hand', 'lower_limb', 'foot'];

function buildSpec(): FullBodyMotionSpec {
  return {
    schemaVersion: 1,
    id: 'motion_full_body_test_001',
    slug: 'full_body_test_drive',
    titleRu: 'Тестовое движение полного тела',
    titleEn: 'Full-body test drive',
    sourceText: 'Тестовое описание движения: толчок ногой, разворот корпуса, вынос руки и фиксация кисти.',
    modelScope: 'FULL_BODY',
    bodyCoverage: [...ALL_REGIONS],
    discipline: 'GENERAL',
    plane: '3D_APPROX',
    primaryPlane: 'SAGITTAL',
    durationSec: 1.2,
    pullOnly: true,
    phases: [
      { id: 'stance', labelRu: 'Стойка', phasePct: 0 },
      { id: 'drive', labelRu: 'Разгон', phasePct: 25 },
      { id: 'peak', labelRu: 'Пик', phasePct: 50 },
      { id: 'return', labelRu: 'Возврат', phasePct: 100 },
    ],
    timeline: { durationSec: 1.2, playPause: true, scrub: true, jointAngleHud: true, phaseLabels: true },
    kineticChain: ['rear_foot', 'pelvis', 'trunk', 'shoulder', 'fist'],
    contacts: [
      { segment: 'rear_foot', type: 'ground', side: 'RIGHT' },
      { segment: 'fist', type: 'target', side: 'RIGHT' },
      { segment: 'pelvis', type: 'support' },
    ],
    joints: [
      {
        joint: 'ANKLE',
        dof: 'dorsiflexion_plantarflexion',
        role: 'rear_leg_drive',
        minDeg: 70,
        maxDeg: 130,
        requiresEngineExtension: false,
        curve: { startDeg: 105, bottomDeg: 95, endDeg: 105 },
      },
      {
        joint: 'KNEE',
        dof: 'flexion_extension',
        minDeg: 90,
        maxDeg: 180,
        requiresEngineExtension: false,
        curve: { startDeg: 170, bottomDeg: 110, endDeg: 170 },
      },
      {
        joint: 'HIP',
        dof: 'flexion_extension',
        minDeg: 60,
        maxDeg: 185,
        requiresEngineExtension: false,
        curve: { startDeg: 175, bottomDeg: 120, endDeg: 175 },
      },
      {
        joint: 'HIP',
        dof: 'internal_external_rotation',
        role: 'hip_rotation_drive',
        minDeg: -20,
        maxDeg: 40,
        requiresEngineExtension: true,
        curve: {
          keys: [
            { phasePct: 0, deg: 0 },
            { phasePct: 25, deg: 15 },
            { phasePct: 50, deg: 25 },
            { phasePct: 75, deg: 15 },
            { phasePct: 100, deg: 0 },
          ],
        },
      },
      {
        joint: 'LUMBAR_L4_L5',
        dof: 'flexion_extension',
        minDeg: 150,
        maxDeg: 185,
        requiresEngineExtension: false,
        curve: { startDeg: 178, bottomDeg: 165, endDeg: 178 },
      },
      {
        joint: 'THORACIC_SPINE',
        dof: 'axial_rotation',
        role: 'trunk_rotation',
        minDeg: -25,
        maxDeg: 45,
        requiresEngineExtension: true,
        curve: {
          keys: [
            { phasePct: 0, deg: 0 },
            { phasePct: 25, deg: 12 },
            { phasePct: 50, deg: 30 },
            { phasePct: 75, deg: 12 },
            { phasePct: 100, deg: 0 },
          ],
        },
      },
      {
        joint: 'SHOULDER',
        dof: 'flexion_extension',
        minDeg: 20,
        maxDeg: 140,
        requiresEngineExtension: false,
        curve: { startDeg: 45, bottomDeg: 95, endDeg: 45 },
      },
      {
        joint: 'SHOULDER',
        dof: 'horizontal_adduction',
        minDeg: -10,
        maxDeg: 100,
        requiresEngineExtension: true,
        curve: {
          keys: [
            { phasePct: 0, deg: 10 },
            { phasePct: 25, deg: 35 },
            { phasePct: 50, deg: 70 },
            { phasePct: 75, deg: 35 },
            { phasePct: 100, deg: 10 },
          ],
        },
      },
      {
        joint: 'ELBOW',
        dof: 'flexion_extension',
        minDeg: 0,
        maxDeg: 150,
        requiresEngineExtension: false,
        curve: { startDeg: 120, bottomDeg: 15, endDeg: 120 },
      },
      {
        joint: 'WRIST',
        dof: 'flexion_extension',
        minDeg: -20,
        maxDeg: 20,
        requiresEngineExtension: false,
        curve: { startDeg: 5, bottomDeg: -5, endDeg: 5 },
      },
      {
        joint: 'SCAPULOTHORACIC',
        dof: 'protraction_retraction',
        minDeg: -10,
        maxDeg: 35,
        requiresEngineExtension: true,
        curve: {
          keys: [
            { phasePct: 0, deg: 0 },
            { phasePct: 25, deg: 8 },
            { phasePct: 50, deg: 18 },
            { phasePct: 75, deg: 8 },
            { phasePct: 100, deg: 0 },
          ],
        },
      },
      {
        joint: 'SUBTALAR',
        dof: 'inversion_eversion',
        minDeg: -20,
        maxDeg: 20,
        requiresEngineExtension: true,
        curve: {
          keys: [
            { phasePct: 0, deg: 0 },
            { phasePct: 25, deg: 4 },
            { phasePct: 50, deg: 8 },
            { phasePct: 75, deg: 4 },
            { phasePct: 100, deg: 0 },
          ],
        },
      },
      {
        joint: 'MTP',
        dof: 'flexion_extension',
        minDeg: -20,
        maxDeg: 70,
        requiresEngineExtension: true,
        curve: {
          keys: [
            { phasePct: 0, deg: 0 },
            { phasePct: 25, deg: 10 },
            { phasePct: 50, deg: 25 },
            { phasePct: 75, deg: 10 },
            { phasePct: 100, deg: 0 },
          ],
        },
      },
      {
        joint: 'CRANIO_CERVICAL',
        dof: 'flexion_extension',
        minDeg: -10,
        maxDeg: 20,
        requiresEngineExtension: true,
        curve: { startDeg: 0, bottomDeg: 6, endDeg: 0 },
      },
      {
        joint: 'SACROILIAC',
        dof: 'nutation_counternutation',
        minDeg: -5,
        maxDeg: 5,
        requiresEngineExtension: true,
        curve: { startDeg: 0, bottomDeg: 2, endDeg: 0 },
      },
      {
        joint: 'FINGER_MCP',
        dof: 'flexion_extension',
        minDeg: 40,
        maxDeg: 100,
        requiresEngineExtension: true,
        curve: { startDeg: 85, bottomDeg: 90, endDeg: 85 },
      },
    ],
    engineExtensions: {
      joints: ['THORACIC_SPINE', 'SCAPULOTHORACIC', 'SUBTALAR', 'MTP', 'FINGER_MCP', 'CRANIO_CERVICAL', 'SACROILIAC'],
      dofs: ['HIP.internal_external_rotation', 'SHOULDER.horizontal_adduction'],
      muscleBundles: ['external_oblique', 'piriformis', 'flexor_digitorum_superficialis'],
      notes: 'Тестовые расширения: proposed-пучки и DOF вне 7 основных кривых.',
    },
    muscles: [
      {
        bundleId: 'gluteus_maximus_superior',
        role: 'agonist',
        joints: ['HIP'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
        note: 'разгибание бедра',
      },
      {
        bundleId: 'soleus',
        role: 'agonist',
        joints: ['ANKLE'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
      },
      {
        bundleId: 'triceps_brachii_lateralis',
        role: 'agonist',
        joints: ['ELBOW'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
      },
      {
        bundleId: 'biceps_brachii_longum',
        role: 'antagonist',
        joints: ['ELBOW', 'SHOULDER'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
      },
      {
        bundleId: 'erector_spinae_lumbar',
        role: 'stabilizer',
        joints: ['LUMBAR_L4_L5'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
      },
      {
        bundleId: 'tibialis_anterior',
        role: 'antagonist',
        joints: ['ANKLE'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
      },
      {
        bundleId: 'external_oblique',
        role: 'agonist',
        joints: ['THORACIC_SPINE'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
        requiresEngineExtension: true,
        note: 'ротация корпуса',
      },
      {
        bundleId: 'piriformis',
        role: 'synergist',
        joints: ['HIP'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
        requiresEngineExtension: true,
      },
      {
        bundleId: 'flexor_digitorum_superficialis',
        role: 'stabilizer',
        joints: ['WRIST', 'FINGER_MCP'],
        lineOfAction: 'PULL',
        tensionSign: 'NONNEGATIVE',
        requiresEngineExtension: true,
      },
    ],
    assumptions: ['Иллюстративная модельная спецификация только для теста движка.'],
    limitations: ['Числа углов условны и не являются медицинским нормативом.'],
    viewer: { heatmap: true, pullVectors: true },
  };
}

function collectNumbers(v: unknown, out: number[] = []): number[] {
  if (typeof v === 'number') out.push(v);
  else if (Array.isArray(v)) for (const x of v) collectNumbers(x, out);
  else if (v && typeof v === 'object')
    for (const x of Object.values(v as Record<string, unknown>)) collectNumbers(x, out);
  return out;
}

const spec = buildSpec();

describe('full-body каталог (35 суставов / 8 регионов / 107 пучков)', () => {
  it('загружает таксономию из JSON: счётчики, уникальность, регионы', () => {
    expect(getFullBodyCatalogStats()).toEqual({ joints: 35, muscles: 107, existing: 34, proposed: 73, regions: 8 });
    expect(FULL_BODY_REGIONS).toEqual(ALL_REGIONS);
    expect(FULL_BODY_JOINTS).toHaveLength(35);
    expect(FULL_BODY_JOINT_IDS).toHaveLength(35);
    expect(new Set(FULL_BODY_JOINT_IDS).size).toBe(35);
    expect(FULL_BODY_MUSCLES).toHaveLength(107);
    expect(FULL_BODY_MUSCLE_IDS).toHaveLength(107);
    expect(new Set(FULL_BODY_MUSCLE_IDS).size).toBe(107);
    // 35 суставов, 65 DOF в каталоге (по JSON-таксономии); все DOF имеют плоскость и подпись.
    const dofCount = FULL_BODY_JOINTS.reduce((sum, j) => sum + j.dof.length, 0);
    expect(dofCount).toBe(65);
    for (const j of FULL_BODY_JOINTS) {
      expect(j.dof.length).toBeGreaterThan(0);
      for (const d of j.dof) {
        expect(['SAGITTAL', 'FRONTAL', 'TRANSVERSE', 'MULTI']).toContain(d.plane);
        expect(d.labelRu.length).toBeGreaterThan(0);
      }
      if (j.parent !== null) expect(FULL_BODY_JOINT_IDS).toContain(j.parent);
    }
    // 7 поддержанных primary DOF и 28 суставов/не-основных DOF с requiresEngineExtension.
    const supported = FULL_BODY_JOINTS.filter((j) => j.engine.supported);
    expect(supported.map((j) => j.id).sort()).toEqual(
      ['ANKLE', 'ELBOW', 'HIP', 'KNEE', 'LUMBAR_L4_L5', 'SHOULDER', 'WRIST'].sort(),
    );
    for (const j of FULL_BODY_JOINTS) {
      if (!j.engine.supported) expect(j.engine.requiresEngineExtension).toBe(true);
    }
  });

  it('existing-пучки синхронны с MUSCLE_CATALOG (34), proposed — 73, суставы пучков из каталога', () => {
    const existing = FULL_BODY_MUSCLES.filter((m) => m.engine === 'existing');
    const proposed = FULL_BODY_MUSCLES.filter((m) => m.engine === 'proposed');
    expect(existing).toHaveLength(34);
    expect(proposed).toHaveLength(73);
    expect(MUSCLE_CATALOG).toHaveLength(34);
    expect(existing.map((m) => m.bundleId).sort()).toEqual(MUSCLE_CATALOG.map((m) => m.id).sort());
    const jointSet = new Set(FULL_BODY_JOINT_IDS);
    for (const m of FULL_BODY_MUSCLES) {
      expect(m.joints.length).toBeGreaterThan(0);
      for (const j of m.joints) expect(jointSet.has(j)).toBe(true);
      expect(['SUPERFICIAL', 'DEEP']).toContain(m.layer);
    }
    // Каждый пучок каталога сопоставлен группе/региону.
    for (const m of FULL_BODY_MUSCLES) {
      expect(m.groupId.length).toBeGreaterThan(0);
      expect(FULL_BODY_REGIONS).toContain(m.bodyRegion);
    }
    // Копии в src/data должны совпадать с эталонными каталогами навыка (если они доступны в репозитории).
    const skillDir = join(process.cwd(), '.opencode/skills/biomechanics-motion-sim/references');
    if (existsSync(join(skillDir, 'full-body-muscles.json'))) {
      const skillMuscles = JSON.parse(readFileSync(join(skillDir, 'full-body-muscles.json'), 'utf8')) as {
        muscles: Array<{
          bundleId: string;
          groupId: string;
          bodyRegion: string;
          layer: string;
          joints: string[];
          engine: string;
        }>;
      };
      expect(skillMuscles.muscles.map((m) => [m.bundleId, m.engine, m.layer, m.bodyRegion])).toEqual(
        FULL_BODY_MUSCLES.map((m) => [m.bundleId, m.engine, m.layer, m.bodyRegion]),
      );
    }
    if (existsSync(join(skillDir, 'full-body-joints.json'))) {
      const skillJoints = JSON.parse(readFileSync(join(skillDir, 'full-body-joints.json'), 'utf8')) as {
        joints: Array<{ id: string; region: string; parent: string | null }>;
      };
      expect(skillJoints.joints.map((j) => [j.id, j.region, j.parent])).toEqual(
        FULL_BODY_JOINTS.map((j) => [j.id, j.region, j.parent]),
      );
    }
  });

  it('JointKey расширен до 35 суставов, LegacyJointKey сохраняет 7 исходных', () => {
    const legacy: readonly LegacyJointKey[] = LEGACY_JOINT_KEYS;
    expect(legacy).toEqual(['ANKLE', 'KNEE', 'HIP', 'LUMBAR_L4_L5', 'SHOULDER', 'ELBOW', 'WRIST']);
    for (const k of legacy) expect(FULL_BODY_JOINT_IDS).toContain(k);
    const all: readonly FullBodyJointKey[] = FULL_BODY_JOINT_IDS as readonly FullBodyJointKey[];
    const alias: readonly JointKey[] = all;
    expect(alias).toHaveLength(35);
  });
});

describe('evaluateFullBodyCurve', () => {
  it('интерполирует start/bottom/end и clamp 0..100', () => {
    const curve = { startDeg: 10, bottomDeg: 30, endDeg: 0 };
    expect(evaluateFullBodyCurve(curve, 0)).toBe(10);
    expect(evaluateFullBodyCurve(curve, 25)).toBeCloseTo(20, 9);
    expect(evaluateFullBodyCurve(curve, 50)).toBe(30);
    expect(evaluateFullBodyCurve(curve, 75)).toBeCloseTo(15, 9);
    expect(evaluateFullBodyCurve(curve, 100)).toBe(0);
    expect(evaluateFullBodyCurve(curve, -20)).toBe(10);
    expect(evaluateFullBodyCurve(curve, 250)).toBe(0);
    expect(Number.isFinite(evaluateFullBodyCurve(curve, Number.NaN))).toBe(true);
  });

  it('поддерживает keys: сортировка, интерполяция, clamp и пустые данные', () => {
    const keysCurve = {
      keys: [
        { phasePct: 0, deg: 10 },
        { phasePct: 40, deg: 30 },
        { phasePct: 100, deg: 0 },
      ],
    };
    expect(evaluateFullBodyCurve(keysCurve, 0)).toBe(10);
    expect(evaluateFullBodyCurve(keysCurve, 20)).toBeCloseTo(20, 9);
    expect(evaluateFullBodyCurve(keysCurve, 40)).toBe(30);
    expect(evaluateFullBodyCurve(keysCurve, 70)).toBeCloseTo(15, 9);
    expect(evaluateFullBodyCurve(keysCurve, 100)).toBe(0);
    expect(evaluateFullBodyCurve(keysCurve, -5)).toBe(10);
    expect(evaluateFullBodyCurve(keysCurve, 200)).toBe(0);
    // Одна точка / отсутствие данных — конечное число.
    expect(evaluateFullBodyCurve({ keys: [{ phasePct: 20, deg: 15 }] }, 50)).toBe(15);
    expect(evaluateFullBodyCurve({}, 50)).toBe(0);
  });
});

describe('validateFullBodyMotionSpec', () => {
  it('принимает валидную FULL_BODY-спеку без ошибок', () => {
    const res = validateFullBodyMotionSpec(spec);
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
  });

  it('не бросает на мусорных входах и возвращает errors[]', () => {
    for (const bad of [null, undefined, 42, 'spec', [], true]) {
      let res: { valid: boolean; errors: string[] } = { valid: true, errors: [] };
      let threw = false;
      try {
        res = validateFullBodyMotionSpec(bad);
      } catch (err) {
        threw = true;
        void err;
      }
      expect(threw).toBe(false);
      expect(res.valid).toBe(false);
      expect(res.errors.length).toBeGreaterThan(0);
    }
  });

  it('ловит pullOnly, duration, phases, FULL_BODY-покрытие и дубли регионов', () => {
    const bad = (patch: Record<string, unknown>): FullBodyMotionSpec =>
      ({ ...spec, ...patch }) as unknown as FullBodyMotionSpec;
    expect(validateFullBodyMotionSpec(bad({ pullOnly: false })).errors.join(' ')).toMatch(/pullOnly/);
    expect(validateFullBodyMotionSpec(bad({ durationSec: 0 })).errors.join(' ')).toMatch(/durationSec/);
    expect(validateFullBodyMotionSpec(bad({ durationSec: 25 })).errors.join(' ')).toMatch(/durationSec/);
    expect(validateFullBodyMotionSpec(bad({ discipline: 'CURL' })).errors.join(' ')).toMatch(/discipline/);
    expect(validateFullBodyMotionSpec(bad({ plane: 'CIRCULAR' })).errors.join(' ')).toMatch(/plane/);
    expect(validateFullBodyMotionSpec(bad({ modelScope: 'HALF_BODY' })).errors.join(' ')).toMatch(/modelScope/);
    expect(validateFullBodyMotionSpec(bad({ bodyCoverage: [...ALL_REGIONS.slice(0, 7)] })).errors.join(' ')).toMatch(
      /FULL_BODY|foot/,
    );
    expect(validateFullBodyMotionSpec(bad({ bodyCoverage: [...ALL_REGIONS, 'trunk'] })).errors.join(' ')).toMatch(
      /дубликат/,
    );
    expect(
      validateFullBodyMotionSpec(
        bad({ bodyCoverage: ALL_REGIONS.map((r) => (r === 'hand' ? 'tail' : r)) }),
      ).errors.join(' '),
    ).toMatch(/неизвестный регион/);
    expect(
      validateFullBodyMotionSpec(
        bad({
          phases: [
            { labelRu: 'A', phasePct: 10 },
            { labelRu: 'B', phasePct: 100 },
          ],
        }),
      ).errors.join(' '),
    ).toMatch(/0%/);
    expect(
      validateFullBodyMotionSpec(
        bad({
          phases: [
            { labelRu: 'A', phasePct: 0 },
            { labelRu: 'B', phasePct: 60 },
            { labelRu: 'C', phasePct: 50 },
            { labelRu: 'D', phasePct: 100 },
          ],
        }),
      ).errors.join(' '),
    ).toMatch(/возрастать/);
    expect(
      validateFullBodyMotionSpec(
        bad({
          phases: [
            { labelRu: 'A', phasePct: 0 },
            { labelRu: '', phasePct: 50 },
            { labelRu: 'C', phasePct: 100 },
          ],
        }),
      ).errors.join(' '),
    ).toMatch(/labelRu/);
  });

  it('ловит неизвестный сустав/DOF, дубликат пары, primary с extension и необъявленные extensions', () => {
    const bad = (patch: Record<string, unknown>): FullBodyMotionSpec =>
      ({ ...spec, ...patch }) as unknown as FullBodyMotionSpec;
    const unknownJoint = [
      ...spec.joints,
      { joint: 'TAILBONE', dof: 'flexion_extension', curve: { startDeg: 0, bottomDeg: 0, endDeg: 0 } },
    ];
    expect(validateFullBodyMotionSpec(bad({ joints: unknownJoint })).errors.join(' ')).toMatch(/TAILBONE/);

    const unknownDof = spec.joints.map((j, i) => (i === 0 ? { ...j, dof: 'abduction_adduction' } : j));
    expect(validateFullBodyMotionSpec(bad({ joints: unknownDof })).errors.join(' ')).toMatch(/dof=abduction_adduction/);

    const duplicate = [...spec.joints, { ...spec.joints[0] }];
    expect(validateFullBodyMotionSpec(bad({ joints: duplicate })).errors.join(' ')).toMatch(/дубликат ANKLE/);

    const primaryExt = spec.joints.map((j, i) => (i === 0 ? { ...j, requiresEngineExtension: true } : j));
    expect(validateFullBodyMotionSpec(bad({ joints: primaryExt })).errors.join(' ')).toMatch(
      /основной поддерживаемый DOF/,
    );

    const ext = { ...(spec.engineExtensions ?? {}) };
    expect(
      validateFullBodyMotionSpec(
        bad({ engineExtensions: { ...ext, dofs: ['HIP.internal_external_rotation'] } }),
      ).errors.join(' '),
    ).toMatch(/SHOULDER\.horizontal_adduction/);
    expect(
      validateFullBodyMotionSpec(
        bad({ engineExtensions: { ...ext, joints: ext.joints?.filter((j) => j !== 'SUBTALAR') } }),
      ).errors.join(' '),
    ).toMatch(/SUBTALAR/);
    expect(
      validateFullBodyMotionSpec(
        bad({
          engineExtensions: { ...ext, dofs: ['HIP.internal_external_rotation', 'HIP.internal_external_rotation'] },
        }),
      ).errors.join(' '),
    ).toMatch(/дубликат/);

    // У мульти-DOF не-движкового сустава (THORACIC_SPINE) без dof нельзя выбрать DOF однозначно.
    const multiDofNoDof = spec.joints.map((j) => {
      if (j.joint === 'THORACIC_SPINE' && j.dof === 'axial_rotation') {
        const { dof: _dof, ...rest } = j;
        void _dof;
        return rest as typeof j;
      }
      return j;
    });
    expect(validateFullBodyMotionSpec(bad({ joints: multiDofNoDof })).errors.join(' ')).toMatch(/укажи dof/);
  });

  it('ловит плохие кривые: нет curve, не возрастают keys, NaN, вне min/max, |deg|>360', () => {
    const bad = (patch: Record<string, unknown>): FullBodyMotionSpec =>
      ({ ...spec, ...patch }) as unknown as FullBodyMotionSpec;
    const noCurve = spec.joints.map((j, i) => {
      if (i !== 0) return j;
      const { curve: _curve, ...rest } = j;
      void _curve;
      return rest;
    });
    expect(validateFullBodyMotionSpec(bad({ joints: noCurve })).errors.join(' ')).toMatch(/нет curve/);

    const badKeys = spec.joints.map((j, i) =>
      i === 0
        ? {
            ...j,
            curve: {
              keys: [
                { phasePct: 0, deg: 100 },
                { phasePct: 30, deg: 95 },
                { phasePct: 30, deg: 105 },
                { phasePct: 100, deg: 100 },
              ],
            },
          }
        : j,
    );
    expect(validateFullBodyMotionSpec(bad({ joints: badKeys })).errors.join(' ')).toMatch(/возрастать/);

    const nanDeg = spec.joints.map((j, i) =>
      i === 0 ? { ...j, curve: { startDeg: 100, bottomDeg: Number.NaN, endDeg: 100 } } : j,
    );
    expect(validateFullBodyMotionSpec(bad({ joints: nanDeg })).errors.join(' ')).toMatch(/конечное число/);

    const outOfRange = spec.joints.map((j, i) =>
      i === 0 ? { ...j, curve: { startDeg: 105, bottomDeg: 140, endDeg: 105 } } : j,
    );
    expect(validateFullBodyMotionSpec(bad({ joints: outOfRange })).errors.join(' ')).toMatch(/выше maxDeg/);

    const huge = spec.joints.map((j, i) =>
      i === 0 ? { ...j, curve: { startDeg: 105, bottomDeg: -400, endDeg: 105 } } : j,
    );
    expect(validateFullBodyMotionSpec(bad({ joints: huge })).errors.join(' ')).toMatch(/\|deg\| > 360/);

    const minGtMax = spec.joints.map((j, i) => (i === 0 ? { ...j, minDeg: 130, maxDeg: 70 } : j));
    expect(validateFullBodyMotionSpec(bad({ joints: minGtMax })).errors.join(' ')).toMatch(/minDeg/);

    const singleKey = spec.joints.map((j, i) => (i === 0 ? { ...j, curve: { keys: [{ phasePct: 0, deg: 100 }] } } : j));
    expect(validateFullBodyMotionSpec(bad({ joints: singleKey })).errors.join(' ')).toMatch(/минимум из 2/);
  });

  it('ловит мышцы: неизвестный пучок, сустав не объявлен, PUSH/отрицательная тяга, proposed без extension', () => {
    const bad = (patch: Record<string, unknown>): FullBodyMotionSpec =>
      ({ ...spec, ...patch }) as unknown as FullBodyMotionSpec;
    const baseMuscle = {
      bundleId: 'soleus',
      role: 'agonist',
      joints: ['ANKLE'],
      lineOfAction: 'PULL',
      tensionSign: 'NONNEGATIVE',
    };
    expect(
      validateFullBodyMotionSpec(
        bad({ muscles: [...spec.muscles, { ...baseMuscle, bundleId: 'not_a_muscle' }] }),
      ).errors.join(' '),
    ).toMatch(/not_a_muscle/);
    expect(
      validateFullBodyMotionSpec(
        bad({ muscles: [...spec.muscles, { ...baseMuscle, bundleId: 'soleus', joints: ['MIDTARSAL'] }] }),
      ).errors.join(' '),
    ).toMatch(/MIDTARSAL/);
    expect(
      validateFullBodyMotionSpec(
        bad({ muscles: [...spec.muscles, { ...baseMuscle, lineOfAction: 'PUSH' }] }),
      ).errors.join(' '),
    ).toMatch(/PULL/);
    expect(
      validateFullBodyMotionSpec(
        bad({ muscles: [...spec.muscles, { ...baseMuscle, tensionSign: 'NEGATIVE' }] }),
      ).errors.join(' '),
    ).toMatch(/NONNEGATIVE/);
    expect(
      validateFullBodyMotionSpec(
        bad({
          muscles: [...spec.muscles, { ...baseMuscle, expectedActivation: 1.5, forceN: -10, tensionN: Number.NaN }],
        }),
      ).errors.join(' '),
    ).toMatch(/expectedActivation/);
    expect(
      validateFullBodyMotionSpec(
        bad({
          muscles: [...spec.muscles, { ...baseMuscle, expectedActivation: 0.5, forceN: -1, tensionN: Number.NaN }],
        }),
      ).errors.join(' '),
    ).toMatch(/forceN|tensionN/);
    // proposed без requiresEngineExtension и без engineExtensions.muscleBundles
    expect(
      validateFullBodyMotionSpec(
        bad({
          muscles: [
            ...spec.muscles,
            {
              bundleId: 'masseter',
              role: 'agonist',
              joints: ['HIP'],
              lineOfAction: 'PULL',
              tensionSign: 'NONNEGATIVE',
            },
          ],
        }),
      ).errors.join(' '),
    ).toMatch(/masseter/);
    expect(
      validateFullBodyMotionSpec(bad({ muscles: [...spec.muscles, { ...baseMuscle, role: 'boss' }] })).errors.join(' '),
    ).toMatch(/role/);
    expect(validateFullBodyMotionSpec(bad({ muscles: [] })).errors.join(' ')).toMatch(/muscles/);
  });

  it('ловит timeline, assumptions, EN-поля и FULL_BODY-покрытие суставами (паритет с validate-motion-spec.mjs)', () => {
    const bad = (patch: Record<string, unknown>): FullBodyMotionSpec =>
      ({ ...spec, ...patch }) as unknown as FullBodyMotionSpec;
    const source = spec as unknown as Record<string, unknown>;
    const withoutTimeline = { ...source };
    delete withoutTimeline.timeline;
    expect(validateFullBodyMotionSpec(withoutTimeline).errors.join(' ')).toMatch(/timeline/);
    expect(
      validateFullBodyMotionSpec(
        bad({ timeline: { ...(spec.timeline as Record<string, unknown>), playPause: false } }),
      ).errors.join(' '),
    ).toMatch(/playPause/);
    expect(
      validateFullBodyMotionSpec(
        bad({ timeline: { ...(spec.timeline as Record<string, unknown>), durationSec: 2 } }),
      ).errors.join(' '),
    ).toMatch(/timeline\.durationSec/);
    expect(validateFullBodyMotionSpec(bad({ assumptions: [] })).errors.join(' ')).toMatch(/assumptions/);
    // EN-переводы (итерация 17): нестроковые типы и расхождение длины с RU-полями ловятся валидатором
    // (пустая строка допустима — UI делает честный RU-fallback; это проверяет тест EN-полей ниже).
    expect(validateFullBodyMotionSpec(bad({ sourceTextEn: 42 })).errors.join(' ')).toMatch(/sourceTextEn/);
    expect(validateFullBodyMotionSpec(bad({ sourceTextEn: '' })).valid).toBe(true);
    expect(
      validateFullBodyMotionSpec(
        bad({ phases: spec.phases.map((p, i) => (i === 0 ? { ...p, labelEn: 42 } : p)) }),
      ).errors.join(' '),
    ).toMatch(/labelEn/);
    expect(validateFullBodyMotionSpec(bad({ assumptionsEn: [] })).errors.join(' ')).toMatch(/assumptionsEn/);
    expect(
      validateFullBodyMotionSpec(
        bad({ assumptionsEn: [spec.assumptions?.[0] ?? 'x', ...(spec.assumptions ?? []), 'x'] }),
      ).errors.join(' '),
    ).toMatch(/assumptionsEn/);
    expect(validateFullBodyMotionSpec(bad({ assumptionsEn: [42] })).errors.join(' ')).toMatch(/assumptionsEn/);
    expect(
      validateFullBodyMotionSpec(bad({ limitations: ['a', 'b'], limitationsEn: ['only one'] })).errors.join(' '),
    ).toMatch(/limitationsEn/);
    expect(validateFullBodyMotionSpec(bad({ limitations: ['a'], limitationsEn: [42] })).errors.join(' ')).toMatch(
      /limitationsEn/,
    );
    const withoutHeadPelvis = spec.joints.filter((j) => j.joint !== 'CRANIO_CERVICAL' && j.joint !== 'SACROILIAC');
    expect(validateFullBodyMotionSpec(bad({ joints: withoutHeadPelvis })).errors.join(' ')).toMatch(
      /не покрыты суставами.*(head_neck|pelvis)/,
    );
  });
});

describe('simulateFullBodyMotion: полный кадр тела', () => {
  it('возвращает все 35 суставов (уникальных) и все 107 пучков на фазах 0/50/100', () => {
    for (const phase of [0, 50, 100]) {
      const frame = simulateFullBodyMotion(spec, phase);
      expect(new Set(frame.joints.map((j) => j.joint)).size).toBe(35);
      expect(frame.muscles).toHaveLength(107);
      expect(new Set(frame.muscles.map((m) => m.bundleId)).size).toBe(107);
      expect(frame.catalog).toEqual({ joints: 35, muscles: 107, regions: 8 });
      for (const d of FULL_BODY_JOINT_IDS) {
        expect(frame.joints.some((j) => j.joint === d)).toBe(true);
      }
      for (const id of FULL_BODY_MUSCLE_IDS) {
        expect(frame.muscles.some((m) => m.bundleId === id)).toBe(true);
      }
      expect(frame.bodyCoverage).toEqual(ALL_REGIONS);
      expect(frame.modelScope).toBe('FULL_BODY');
    }
  });

  it('объявленные кривые дают specified:true с углом фазы и extension по requiresEngineExtension', () => {
    const f50 = simulateFullBodyMotion(spec, 50);
    const knee = f50.joints.filter((j) => j.joint === 'KNEE');
    expect(knee).toHaveLength(2);
    expect(knee.every((j) => j.specified && j.dof === 'flexion_extension' && !j.extension)).toBe(true);
    for (const j of knee) expect(j.angleDeg).toBeCloseTo(110, 6);
    expect(knee.map((j) => j.side).sort()).toEqual(['LEFT', 'RIGHT']);

    const thoracic = f50.joints.filter((j) => j.joint === 'THORACIC_SPINE');
    expect(thoracic).toHaveLength(1);
    expect(thoracic[0].side).toBe('MIDLINE');
    expect(thoracic[0].angleDeg).toBeCloseTo(30, 6);
    expect(thoracic[0].extension).toBe(true);
    expect(thoracic[0].specified).toBe(true);

    const f0 = simulateFullBodyMotion(spec, 0);
    expect(f0.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')?.angleDeg).toBeCloseTo(170, 6);
    expect(f0.joints.find((j) => j.joint === 'ELBOW' && j.side === 'LEFT')?.angleDeg).toBeCloseTo(120, 6);
    const f100 = simulateFullBodyMotion(spec, 100);
    expect(f100.joints.find((j) => j.joint === 'ELBOW' && j.side === 'RIGHT')?.angleDeg).toBeCloseTo(120, 6);

    // Все 7 support / 9 extension кривых из спеки (включая head_neck и pelvis для покрытия 8/8 регионов).
    expect(f50.engineSupport).toEqual({ supportedJoints: 7, extensionJoints: 9 });
  });

  it('незаявленные суставы каталога — нулевые записи specified:false, позиции зеркальны для LEFT/RIGHT', () => {
    const frame = simulateFullBodyMotion(spec, 25);
    const undeclared = frame.joints.filter((j) => !j.specified);
    expect(undeclared.length).toBeGreaterThan(0);
    for (const j of undeclared) {
      expect(j.angleDeg).toBe(0);
      expect(j.extension).toBe(false);
    }
    // Например, CERVICAL_SPINE и TOE_IP не объявлены — присутствуют с нулём.
    expect(frame.joints.find((j) => j.joint === 'CERVICAL_SPINE')?.specified).toBe(false);
    expect(frame.joints.find((j) => j.joint === 'TOE_IP')?.angleDeg).toBe(0);
    // Парные суставы: LEFT/RIGHT позиции по разные стороны от середины (z).
    const shR = frame.joints.find((j) => j.joint === 'SHOULDER' && j.side === 'RIGHT');
    const shL = frame.joints.find((j) => j.joint === 'SHOULDER' && j.side === 'LEFT');
    expect(shR && shL).toBeTruthy();
    if (shR && shL) {
      expect(shR.position.z).toBeGreaterThan(0);
      expect(shL.position.z).toBeLessThan(0);
      expect(shR.angleDeg).toBeCloseTo(shL.angleDeg ?? Number.NaN, 9);
    }
  });

  it('детерминизм: одинаковый phasePct → одинаковый кадр (включая антропометрию)', () => {
    const a = simulateFullBodyMotion(spec, 37.5);
    const b = simulateFullBodyMotion(spec, 37.5);
    expect(a).toEqual(b);
    const a2 = simulateFullBodyMotion(spec, 62.5, { durationSec: 2.4 });
    const b2 = simulateFullBodyMotion(spec, 62.5, { durationSec: 2.4 });
    expect(a2).toEqual(b2);
    // Нет NaN/Infinity ни в одном числе кадра.
    for (const frame of [a, a2]) {
      const nums = collectNumbers(frame);
      expect(nums.length).toBeGreaterThan(400);
      expect(nums.every((n) => Number.isFinite(n))).toBe(true);
    }
  });

  it('tSec, phaseLabel, clamp фазы и переопределение durationSec/антропометрии', () => {
    const f50 = simulateFullBodyMotion(spec, 50);
    expect(f50.tSec).toBeCloseTo(0.6, 9);
    expect(f50.durationSec).toBe(1.2);
    expect(f50.phaseLabel).toBe('Пик');
    expect(simulateFullBodyMotion(spec, 0).phaseLabel).toBe('Стойка');
    expect(simulateFullBodyMotion(spec, 24.9).phaseLabel).toBe('Стойка');
    expect(simulateFullBodyMotion(spec, 25).phaseLabel).toBe('Разгон');
    expect(simulateFullBodyMotion(spec, 99).phaseLabel).toBe('Пик');
    expect(simulateFullBodyMotion(spec, 100).phaseLabel).toBe('Возврат');
    // Клэмп фазы и конечность при NaN.
    expect(simulateFullBodyMotion(spec, -20).phasePct).toBe(0);
    expect(simulateFullBodyMotion(spec, 180).phasePct).toBe(100);
    expect(simulateFullBodyMotion(spec, Number.NaN).phasePct).toBe(0);
    const fSlow = simulateFullBodyMotion(spec, 50, { durationSec: 2 });
    expect(fSlow.durationSec).toBe(2);
    expect(fSlow.tSec).toBeCloseTo(1, 9);
    // Другая антропометрия сдвигает ЦМ вверх и остаётся конечной.
    const tall = simulateFullBodyMotion(spec, 50, {
      anthropometry: defaultAnthropometry({ heightCm: 195, bodyWeightKg: 95, sex: 'FEMALE' }),
    });
    expect(tall.centerOfMass.y).toBeGreaterThan(f50.centerOfMass.y);
    expect(collectNumbers(tall).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('мышцы: только тяга (PULL), tension/activation в [0,1], idle=0, режимы по движению', () => {
    for (const phase of [0, 25, 50, 75, 100]) {
      const frame = simulateFullBodyMotion(spec, phase);
      for (const m of frame.muscles) {
        expect(Number.isFinite(m.tensionNorm)).toBe(true);
        expect(Number.isFinite(m.activationNorm)).toBe(true);
        expect(m.tensionNorm).toBeGreaterThanOrEqual(0);
        expect(m.tensionNorm).toBeLessThanOrEqual(1);
        expect(m.activationNorm).toBeGreaterThanOrEqual(0);
        expect(m.activationNorm).toBeLessThanOrEqual(1);
        expect(m.tensionNorm).toBeGreaterThanOrEqual(0);
        expect(['CONCENTRIC', 'ECCENTRIC', 'ISOMETRIC']).toContain(m.mode);
        expect(['existing', 'proposed']).toContain(m.source);
        if (m.role === 'idle') {
          expect(m.tensionNorm).toBe(0);
          expect(m.activationNorm).toBe(0);
          expect(m.mode).toBe('ISOMETRIC');
          expect(m.pullLine).toBeNull();
        } else {
          expect(m.pullLine).not.toBeNull();
          if (m.pullLine) {
            expect(collectNumbers(m.pullLine).every((n) => Number.isFinite(n))).toBe(true);
          }
        }
      }
    }
    const f25 = simulateFullBodyMotion(spec, 25);
    const f75 = simulateFullBodyMotion(spec, 75);
    const f50 = simulateFullBodyMotion(spec, 50);
    const glute25 = f25.muscles.find((m) => m.bundleId === 'gluteus_maximus_superior');
    const glute75 = f75.muscles.find((m) => m.bundleId === 'gluteus_maximus_superior');
    expect(glute25?.role).toBe('agonist');
    expect(glute25?.source).toBe('existing');
    expect(glute25?.tensionNorm).toBeGreaterThan(0);
    expect(glute25?.mode).toBe('CONCENTRIC');
    expect(glute75?.mode).toBe('ECCENTRIC');
    // Антагонист: при удалении от старта — эксцентрика, на возврате — концентрика.
    expect(f25.muscles.find((m) => m.bundleId === 'biceps_brachii_longum')?.mode).toBe('ECCENTRIC');
    expect(f75.muscles.find((m) => m.bundleId === 'biceps_brachii_longum')?.mode).toBe('CONCENTRIC');
    // Стабилизатор — изометрический.
    expect(f25.muscles.find((m) => m.bundleId === 'erector_spinae_lumbar')?.mode).toBe('ISOMETRIC');
    // proposed-пучок: нормированная модельная оценка, активен на пике и помечен в note.
    const oblique = f50.muscles.find((m) => m.bundleId === 'external_oblique');
    expect(oblique?.source).toBe('proposed');
    expect(oblique?.role).toBe('agonist');
    expect(oblique?.activationNorm).toBeGreaterThan(0);
    expect(oblique?.tensionNorm).toBeLessThanOrEqual(oblique?.activationNorm ?? 0);
    expect(oblique?.note ?? '').toMatch(/нормированная модельная оценка/);
    // Незаявленные пучки — idle.
    const idle = f50.muscles.find((m) => m.bundleId === 'rectus_femoris');
    expect(idle?.role).toBe('idle');
    expect(idle?.source).toBe('existing');
    expect(idle?.joints).toEqual(['KNEE', 'HIP']);
  });

  it('ЦМ, контакты и модельная пометка (не Ньютоны)', () => {
    const frame = simulateFullBodyMotion(spec, 50);
    expect(frame.centerOfMass.y).toBeGreaterThan(0.3);
    expect(frame.centerOfMass.y).toBeLessThan(2.2);
    expect(frame.modelNote).toMatch(/нормированная модельная оценка/);
    expect(frame.modelNote).toMatch(/PULL/);

    expect(frame.contacts).toHaveLength(3);
    const ground = frame.contacts.find((c) => c.segment === 'rear_foot');
    const fist = frame.contacts.find((c) => c.segment === 'fist');
    const pelvis = frame.contacts.find((c) => c.segment === 'pelvis');
    expect(ground?.side).toBe('RIGHT');
    expect(ground?.position?.y).toBe(0);
    expect(Number.isFinite(ground?.position?.x)).toBe(true);
    const fingerMcpR = frame.joints.find((j) => j.joint === 'FINGER_MCP' && j.side === 'RIGHT');
    expect(fist?.position).toEqual(fingerMcpR?.position);
    const siPos = frame.joints.find((j) => j.joint === 'SACROILIAC')?.position;
    expect(pelvis?.position).toEqual(siPos);
    expect(collectNumbers(frame.contacts).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('бросает понятную ошибку на невалидной спецификации', () => {
    const invalid = { ...spec, pullOnly: false } as unknown as FullBodyMotionSpec;
    expect(() => simulateFullBodyMotion(invalid, 0)).toThrow(/невалидна/);
    expect(() => simulateFullBodyMotion(invalid, 0)).toThrow(/pullOnly/);
    expect(() => simulateFullBodyCurve(invalid)).toThrow(/невалидна/);
  });
});

describe('simulateFullBodyCurve', () => {
  it('stepPct 5 → 21 кадр, пики конечны, счётчики 35/107, детерминизм', () => {
    const curve = simulateFullBodyCurve(spec, { stepPct: 5 });
    expect(curve.frames).toHaveLength(21);
    expect(curve.frames.map((f) => Math.round(f.phasePct))).toEqual(Array.from({ length: 21 }, (_, i) => i * 5));
    expect(curve.peakJointAngleDeg).toBeGreaterThan(0);
    expect(Number.isFinite(curve.peakJointAngleDeg)).toBe(true);
    expect(Number.isFinite(curve.peakMuscleTensionNorm)).toBe(true);
    expect(curve.peakMuscleTensionNorm).toBeGreaterThan(0);
    expect(curve.peakMuscleTensionNorm).toBeLessThanOrEqual(1);
    expect(curve.jointCount).toBe(35);
    expect(curve.muscleCount).toBe(107);
    for (const f of curve.frames) {
      expect(collectNumbers(f).every((n) => Number.isFinite(n))).toBe(true);
    }
    const again = simulateFullBodyCurve(spec, { stepPct: 5 });
    expect(again.frames[10]).toEqual(curve.frames[10]);
    expect(again.peakJointAngleDeg).toBe(curve.peakJointAngleDeg);
    expect(again.peakMuscleTensionNorm).toBe(curve.peakMuscleTensionNorm);
    // Неровный шаг: последний кадр всегда ровно 100%.
    const coarse = simulateFullBodyCurve(spec, { stepPct: 30 });
    expect(coarse.frames.map((f) => Math.round(f.phasePct))).toEqual([0, 30, 60, 90, 100]);
  });
});

describe('пример straight-punch.spec.json (если доступен в репозитории)', () => {
  const examplePath = join(process.cwd(), '.opencode/skills/biomechanics-motion-sim/examples/straight-punch.spec.json');
  it('валидируется и симулируется как полное тело', () => {
    if (!existsSync(examplePath)) return;
    const example = JSON.parse(readFileSync(examplePath, 'utf8')) as FullBodyMotionSpec;
    const res = validateFullBodyMotionSpec(example);
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
    const frame = simulateFullBodyMotion(example, 75);
    expect(new Set(frame.joints.map((j) => j.joint)).size).toBe(35);
    expect(frame.muscles).toHaveLength(107);
    expect(frame.engineSupport).toEqual({ supportedJoints: 7, extensionJoints: 13 });
    expect(collectNumbers(frame).every((n) => Number.isFinite(n))).toBe(true);
    // Контакты: rear_foot (RIGHT) на полу, fist (RIGHT) — конечная точка.
    const ground = frame.contacts.find((c) => c.segment === 'rear_foot');
    expect(ground?.position?.y).toBe(0);
    const fist = frame.contacts.find((c) => c.segment === 'fist');
    expect(fist?.position && collectNumbers(fist.position).every((n) => Number.isFinite(n))).toBeTruthy();
    // Все заявленные пучки активны/помечены, proposed имеют нормированную модельную пометку.
    for (const sm of example.muscles) {
      const m = frame.muscles.find((x) => x.bundleId === sm.bundleId);
      expect(m).toBeTruthy();
      expect(m?.role).toBe(sm.role);
      expect(m?.tensionNorm).toBeGreaterThanOrEqual(0);
      expect(m?.tensionNorm).toBeLessThanOrEqual(1);
    }
    const curve = simulateFullBodyCurve(example, { stepPct: 10 });
    expect(curve.frames).toHaveLength(11);
    expect(curve.peakMuscleTensionNorm).toBeGreaterThan(0);
    expect(Number.isFinite(curve.peakJointAngleDeg)).toBe(true);
  });
});

describe('summarizeFullBodyFrame — сводка по 8 регионам (модельная оценка 0..1)', () => {
  const round3 = (v: number) => Math.round(v * 1000) / 1000;

  it('суммы по регионам сходятся с кадром, значения 0..1/3 знака, top-5 отсортирован и детерминирован', () => {
    const frame = simulateFullBodyMotion(spec, 50);
    const summary = summarizeFullBodyFrame(frame);

    // 8 регионов каталога в порядке FULL_BODY_REGIONS; 'other' нет — у всех пучков региона из каталога.
    expect(summary.regions.map((r) => r.region)).toEqual([...FULL_BODY_REGIONS]);
    expect(summary.regions).toHaveLength(8);
    expect(Object.keys(summary.regionScores).sort()).toEqual([...FULL_BODY_REGIONS].sort());

    // Суммы сходятся с frame.muscles (107 пучков, включая idle).
    expect(summary.muscleTotal).toBe(frame.muscles.length);
    expect(summary.muscleTotal).toBe(107);
    expect(summary.regions.reduce((s, r) => s + r.muscleCount, 0)).toBe(frame.muscles.length);
    const expectedActive = frame.muscles.filter((m) => m.activationNorm > 0 || m.tensionNorm > 0);
    expect(summary.activeTotal).toBe(expectedActive.length);
    expect(summary.activeTotal).toBeGreaterThan(0);
    expect(summary.regions.reduce((s, r) => s + r.activeCount, 0)).toBe(summary.activeTotal);

    for (const r of summary.regions) {
      const inRegion = frame.muscles.filter((m) => m.bodyRegion === r.region);
      expect(r.muscleCount).toBe(inRegion.length);
      expect(r.activeCount).toBe(inRegion.filter((m) => m.activationNorm > 0 || m.tensionNorm > 0).length);

      const activations = inRegion.map((m) => m.activationNorm);
      const expectedMean = inRegion.length ? round3(activations.reduce((s, v) => s + v, 0) / inRegion.length) : 0;
      const expectedMax = inRegion.length ? round3(Math.max(...activations)) : 0;
      expect(r.meanActivationNorm).toBe(expectedMean);
      expect(r.maxActivationNorm).toBe(expectedMax);
      expect(summary.regionScores[r.region]).toBe(r.meanActivationNorm);

      // Диапазон 0..1 и не более 3 знаков после запятой.
      for (const v of [r.meanActivationNorm, r.maxActivationNorm]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        expect(round3(v)).toBe(v);
      }
      expect(r.meanActivationNorm).toBeLessThanOrEqual(r.maxActivationNorm);

      // topBundleId — реальный активный пучок региона с максимальной activationNorm (или null).
      if (r.activeCount === 0) {
        expect(r.topBundleId).toBeNull();
      } else {
        const activeInRegion = inRegion.filter((m) => m.activationNorm > 0 || m.tensionNorm > 0);
        const top = activeInRegion
          .slice()
          .sort(
            (a, b) =>
              b.activationNorm - a.activationNorm ||
              b.tensionNorm - a.tensionNorm ||
              (a.bundleId < b.bundleId ? -1 : a.bundleId > b.bundleId ? 1 : 0),
          )[0];
        expect(r.topBundleId).toBe(top.bundleId);
        expect(round3(top.activationNorm)).toBe(r.maxActivationNorm);
      }
    }

    // topBundles: ≤5, только активные, по убыванию activationNorm, затем tensionNorm, затем bundleId.
    expect(summary.topBundles.length).toBe(5);
    const expectedTop = expectedActive
      .slice()
      .sort(
        (a, b) =>
          b.activationNorm - a.activationNorm ||
          b.tensionNorm - a.tensionNorm ||
          (a.bundleId < b.bundleId ? -1 : a.bundleId > b.bundleId ? 1 : 0),
      )
      .slice(0, 5)
      .map((m) => ({
        bundleId: m.bundleId,
        activationNorm: round3(m.activationNorm),
        tensionNorm: round3(m.tensionNorm),
      }));
    expect(summary.topBundles).toEqual(expectedTop);
    for (let i = 1; i < summary.topBundles.length; i++) {
      const prev = summary.topBundles[i - 1];
      const cur = summary.topBundles[i];
      expect(prev.activationNorm).toBeGreaterThanOrEqual(cur.activationNorm);
      if (prev.activationNorm === cur.activationNorm) {
        expect(prev.tensionNorm).toBeGreaterThanOrEqual(cur.tensionNorm);
      }
    }
    for (const b of summary.topBundles) {
      expect(b.activationNorm).toBeGreaterThan(0);
      expect(b.activationNorm).toBeLessThanOrEqual(1);
      expect(b.tensionNorm).toBeGreaterThanOrEqual(0);
      expect(b.tensionNorm).toBeLessThanOrEqual(1);
      expect(round3(b.activationNorm)).toBe(b.activationNorm);
      expect(round3(b.tensionNorm)).toBe(b.tensionNorm);
    }

    // Детерминизм и зависимость от фазы.
    expect(summarizeFullBodyFrame(frame)).toEqual(summary);
    expect(JSON.stringify(summarizeFullBodyFrame(frame))).toBe(JSON.stringify(summary));
    const summary0 = summarizeFullBodyFrame(simulateFullBodyMotion(spec, 0));
    expect(summary0).not.toEqual(summary);
    expect(summary0.regions).toHaveLength(8);
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
    expect(collectNumbers(summary0).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('пустой/частичный кадр не падает: 8 нулевых регионов, каталог/other, clamp 0..1 и NaN/Infinity → 0', () => {
    for (const input of [undefined, null, {}, { muscles: [] }, { muscles: null }]) {
      const empty = summarizeFullBodyFrame(input);
      expect(empty.regions.map((r) => r.region)).toEqual([...FULL_BODY_REGIONS]);
      expect(empty.regions.every((r) => r.muscleCount === 0 && r.activeCount === 0)).toBe(true);
      expect(
        empty.regions.every((r) => r.meanActivationNorm === 0 && r.maxActivationNorm === 0 && r.topBundleId === null),
      ).toBe(true);
      expect(empty.topBundles).toEqual([]);
      expect(empty.activeTotal).toBe(0);
      expect(empty.muscleTotal).toBe(0);
      expect('other' in empty.regionScores).toBe(false);
      for (const region of FULL_BODY_REGIONS) expect(empty.regionScores[region]).toBe(0);
    }

    const muscles: Array<Partial<FullBodyMuscleFrame> | null> = [
      // bodyRegion отсутствует → регион из каталога по bundleId (lower_limb)
      { bundleId: 'gluteus_maximus_superior', activationNorm: 0.5, tensionNorm: 0.4 },
      // явный регион кадра
      { bundleId: 'external_oblique', bodyRegion: 'trunk', activationNorm: 0.7, tensionNorm: 0.6 },
      // неизвестный bundleId и регион → честный 'other'
      {
        bundleId: 'unknown_bundle_xyz',
        bodyRegion: 'not_a_region',
        activationNorm: 0.2,
        tensionNorm: 0.1,
      } as unknown as Partial<FullBodyMuscleFrame>,
      // значения вне 0..1 клампятся к границам
      { bundleId: 'masseter', bodyRegion: 'head_neck', activationNorm: 2, tensionNorm: -1 },
      // нулевой/без чисел пучок — считан, но не активен
      { bundleId: 'no_numbers_here', bodyRegion: 'foot' },
      // NaN/Infinity → 0, не ломают сводку
      { bundleId: 'bad_numbers', bodyRegion: 'trunk', activationNorm: Number.NaN, tensionNorm: Infinity },
      null,
    ];
    const partial = summarizeFullBodyFrame({ muscles: muscles as unknown as Array<Partial<FullBodyMuscleFrame>> });

    // 8 регионов каталога + 'other' (только потому, что встретился неизвестный пучок).
    expect(partial.regions.map((r) => r.region)).toEqual([...FULL_BODY_REGIONS, 'other']);
    const byRegion = new Map(partial.regions.map((r) => [r.region, r]));
    expect(byRegion.get('lower_limb')).toEqual({
      region: 'lower_limb',
      muscleCount: 1,
      activeCount: 1,
      meanActivationNorm: 0.5,
      maxActivationNorm: 0.5,
      topBundleId: 'gluteus_maximus_superior',
    });
    expect(byRegion.get('trunk')).toEqual({
      region: 'trunk',
      muscleCount: 2, // external_oblique + bad_numbers
      activeCount: 1,
      meanActivationNorm: 0.35,
      maxActivationNorm: 0.7,
      topBundleId: 'external_oblique',
    });
    expect(byRegion.get('head_neck')).toEqual({
      region: 'head_neck',
      muscleCount: 1,
      activeCount: 1,
      meanActivationNorm: 1,
      maxActivationNorm: 1,
      topBundleId: 'masseter',
    });
    expect(byRegion.get('foot')).toEqual({
      region: 'foot',
      muscleCount: 1,
      activeCount: 0,
      meanActivationNorm: 0,
      maxActivationNorm: 0,
      topBundleId: null,
    });
    expect(byRegion.get('other')).toEqual({
      region: 'other',
      muscleCount: 1,
      activeCount: 1,
      meanActivationNorm: 0.2,
      maxActivationNorm: 0.2,
      topBundleId: 'unknown_bundle_xyz',
    });
    for (const region of ['pelvis', 'shoulder_girdle', 'upper_limb', 'hand'] as const) {
      expect(byRegion.get(region)).toEqual({
        region,
        muscleCount: 0,
        activeCount: 0,
        meanActivationNorm: 0,
        maxActivationNorm: 0,
        topBundleId: null,
      });
    }

    expect(partial.regionScores.other).toBe(0.2);
    expect(partial.regionScores.trunk).toBe(0.35);
    expect(partial.regionScores.foot).toBe(0);
    expect(partial.muscleTotal).toBe(6);
    expect(partial.activeTotal).toBe(4);
    expect(partial.topBundles).toEqual([
      { bundleId: 'masseter', activationNorm: 1, tensionNorm: 0 },
      { bundleId: 'external_oblique', activationNorm: 0.7, tensionNorm: 0.6 },
      { bundleId: 'gluteus_maximus_superior', activationNorm: 0.5, tensionNorm: 0.4 },
      { bundleId: 'unknown_bundle_xyz', activationNorm: 0.2, tensionNorm: 0.1 },
    ]);
    expect(collectNumbers(partial).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('top-5: tie-break по tensionNorm и bundleId, срез 5 и независимость от порядка входа', () => {
    const entries: Array<Partial<FullBodyMuscleFrame>> = [
      { bundleId: 'b_two', bodyRegion: 'trunk', activationNorm: 0.5, tensionNorm: 0.5 },
      { bundleId: 'a_one', bodyRegion: 'trunk', activationNorm: 0.5, tensionNorm: 0.5 },
      { bundleId: 'c_three', bodyRegion: 'trunk', activationNorm: 0.5, tensionNorm: 0.6 },
      { bundleId: 'd_four', bodyRegion: 'trunk', activationNorm: 0.7034567, tensionNorm: 0.2 },
      { bundleId: 'e_five', bodyRegion: 'trunk', activationNorm: 0.4, tensionNorm: 0.9 },
      { bundleId: 'f_six', bodyRegion: 'trunk', activationNorm: 0.3, tensionNorm: 0.3 },
      { bundleId: 'g_seven', bodyRegion: 'trunk', activationNorm: 0.2, tensionNorm: 0.2 },
      { bundleId: 'h_eight', bodyRegion: 'trunk', activationNorm: 0.1, tensionNorm: 0.1 },
    ];
    const forward = summarizeFullBodyFrame({ muscles: entries });
    const reversed = summarizeFullBodyFrame({ muscles: entries.slice().reverse() });

    expect(reversed).toEqual(forward);
    expect(forward.topBundles.map((b) => b.bundleId)).toEqual(['d_four', 'c_three', 'a_one', 'b_two', 'e_five']);
    expect(forward.topBundles[0].activationNorm).toBe(0.703);
    expect(forward.topBundles.every((b) => round3(b.activationNorm) === b.activationNorm)).toBe(true);
    expect(forward.topBundles.every((b) => round3(b.tensionNorm) === b.tensionNorm)).toBe(true);

    expect(forward.muscleTotal).toBe(8);
    expect(forward.activeTotal).toBe(8);
    const trunk = forward.regions.find((r) => r.region === 'trunk');
    expect(trunk?.muscleCount).toBe(8);
    expect(trunk?.topBundleId).toBe('d_four');
    expect(trunk?.maxActivationNorm).toBe(0.703);
    expect(trunk?.meanActivationNorm).toBe(
      round3(entries.reduce((s, e) => s + (e.activationNorm ?? 0), 0) / entries.length),
    );
    // input-порядок не влияет на результат (детерминизм).
    expect(summarizeFullBodyFrame({ muscles: entries })).toEqual(forward);
  });
});

describe('summarizeFullBodyGravity — гравитационная нагрузка полного тела (de Leva 1996)', () => {
  const GRAVITY_JOINT_ORDER: FullBodyGravityJointId[] = [
    'SHOULDER',
    'ELBOW',
    'WRIST',
    'HIP',
    'KNEE',
    'ANKLE',
    'CRANIO_CERVICAL',
  ];
  // 13 строк: 6 суставов конечностей × LEFT/RIGHT + срединная голова CRANIO_CERVICAL MIDLINE.
  const GRAVITY_ORDER: Array<[FullBodyGravityJointId, FullBodyJointSide]> = [
    ...GRAVITY_JOINT_ORDER.slice(0, 6).flatMap((joint) => [
      [joint, 'LEFT'] as [FullBodyGravityJointId, FullBodyJointSide],
      [joint, 'RIGHT'] as [FullBodyGravityJointId, FullBodyJointSide],
    ]),
    ['CRANIO_CERVICAL', 'MIDLINE'],
  ];
  const punchSpecPath = join(process.cwd(), 'src/data/biomechanics/motion-sim/straight-punch.spec.json');

  const expectClose = (actual: number, expected: number, tol = 1e-3): void => {
    expect(Number.isFinite(actual)).toBe(true);
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol + 1e-12);
  };

  const findLoad = (
    summary: FullBodyGravitySummary,
    joint: FullBodyGravityJointId,
    side: FullBodyJointSide,
  ): FullBodyJointGravityLoad => {
    const load = summary.joints.find((j) => j.joint === joint && j.side === side);
    expect(load).toBeTruthy();
    return load as FullBodyJointGravityLoad;
  };

  const loadPunchSpec = (): FullBodyMotionSpec => JSON.parse(readFileSync(punchSpecPath, 'utf8')) as FullBodyMotionSpec;

  it('пустые/null/undefined кадры: 13 строк (12 суставов конечностей + CRANIO_CERVICAL MIDLINE), нули, массы de Leva, noteRu', () => {
    const inputs: Array<readonly FullBodyFrame[] | null | undefined> = [undefined, null, []];
    for (const input of inputs) {
      const summary = summarizeFullBodyGravity(input);
      expect(summary.joints.map((j) => [j.joint, j.side])).toEqual(GRAVITY_ORDER);
      expect(summary.joints).toHaveLength(13);
      expect(summary.joints.filter((j) => j.side === 'MIDLINE')).toEqual([
        expect.objectContaining({ joint: 'CRANIO_CERVICAL', side: 'MIDLINE' }),
      ]);
      for (const load of summary.joints) {
        expect(load.maxAbsMomentNm).toBe(0);
        expect(load.peakPhasePct).toBe(0);
        expect(load.peakComOffsetXM).toBe(0);
      }
      expect(summary.comPathM).toBe(0);
      expect(summary.comVerticalRangeM).toBe(0);
      expect(summary.potentialEnergyRangeJ).toBe(0);
      expect(summary.comPeakPhasePct).toBe(0);
      expect(summary.bodyMassKg).toBe(80);
      expect(summary.noteRu).toContain('de Leva 1996');
      expect(summary.noteRu).toContain('не диагноз');
      expect(summary.noteRu).toContain('9.80665');
      expect(summary.noteRu).toContain('13 строк');
      expect(summary.noteRu).toContain('12 суставов конечностей');
      expect(summary.noteRu).toContain('CRANIO_CERVICAL');
      expect(summary.noteRu).toContain('MIDLINE');
      expect(summary.noteRu).toContain('28 суставов');
      expect(summary.noteRu).toContain('лучелоктевые/кисть/стопа');
      expect(summary.noteRu).not.toContain('лучезапястные');
      // EN-заметка (noteEn): тот же смысл, без кириллицы; WRIST входит в 13 строк, исключены лучелоктевые/кисть/стопа.
      expect(summary.noteEn).toContain('13 rows');
      expect(summary.noteEn).toContain('de Leva 1996');
      expect(summary.noteEn).toContain('9.80665');
      expect(summary.noteEn).toContain('not a diagnosis');
      expect(summary.noteEn).toContain('CRANIO_CERVICAL');
      expect(summary.noteEn).toContain('28 catalog joints');
      expect(summary.noteEn).not.toMatch(/[А-Яа-яЁё]/);
      // Массы дистальных сегментов de Leva (MALE, 80 кг) считаются всегда, даже без кадров.
      expectClose(findLoad(summary, 'HIP', 'LEFT').distalMassKg, 80 * (0.1416 + 0.0433 + 0.0137));
      expectClose(findLoad(summary, 'HIP', 'LEFT').distalMassKg, 15.888);
      expectClose(findLoad(summary, 'HIP', 'RIGHT').distalMassKg, 15.888);
      expectClose(findLoad(summary, 'SHOULDER', 'LEFT').distalMassKg, 80 * (0.0271 + 0.0162 + 0.0061));
      expectClose(findLoad(summary, 'ELBOW', 'LEFT').distalMassKg, 80 * (0.0162 + 0.0061));
      expectClose(findLoad(summary, 'WRIST', 'LEFT').distalMassKg, 80 * 0.0061);
      expectClose(findLoad(summary, 'KNEE', 'LEFT').distalMassKg, 80 * (0.0433 + 0.0137));
      expectClose(findLoad(summary, 'ANKLE', 'LEFT').distalMassKg, 80 * 0.0137);
      // Срединная строка головы: distalMassKg = масса головы de Leva (MALE 6.94%).
      expectClose(findLoad(summary, 'CRANIO_CERVICAL', 'MIDLINE').distalMassKg, 80 * 0.0694);
      expectClose(findLoad(summary, 'CRANIO_CERVICAL', 'MIDLINE').distalMassKg, 5.552);
      expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
    }
  });

  it('straight-punch (stepPct 1): ЦМ-траектория/размах/энергия, 13 строк, детерминизм', () => {
    expect(existsSync(punchSpecPath)).toBe(true);
    const punchSpec = loadPunchSpec();
    expect(validateFullBodyMotionSpec(punchSpec).valid).toBe(true);
    const curve = simulateFullBodyCurve(punchSpec, { stepPct: 1 });
    expect(curve.frames).toHaveLength(101);

    const summary = summarizeFullBodyGravity(curve.frames);
    expect(summary.bodyMassKg).toBe(80);
    expect(summary.comPathM).toBeGreaterThan(0);
    expect(summary.comVerticalRangeM).toBeGreaterThan(0);
    expect(summary.potentialEnergyRangeJ).toBeGreaterThan(0);
    expect(summary.comPeakPhasePct).toBeGreaterThanOrEqual(0);
    expect(summary.comPeakPhasePct).toBeLessThanOrEqual(100);

    // Энергия считается из сырого размаха ЦМ (до округления comVerticalRangeM), затем округляется.
    const comYs = curve.frames.map((f) => f.centerOfMass.y);
    const rawVerticalRange = Math.max(...comYs) - Math.min(...comYs);
    expect(Math.abs(summary.potentialEnergyRangeJ - 80 * GRAVITY * rawVerticalRange)).toBeLessThanOrEqual(0.02);
    // Сравнение с округлённым comVerticalRangeM ограничено шагом 0.001 м × m·g ≈ 0.785 Дж.
    expect(Math.abs(summary.potentialEnergyRangeJ - 80 * GRAVITY * summary.comVerticalRangeM)).toBeLessThanOrEqual(
      80 * GRAVITY * 0.0005 + 0.001,
    );

    expect(summary.joints).toHaveLength(13);
    expect(summary.joints.map((j) => [j.joint, j.side])).toEqual(GRAVITY_ORDER);
    for (const load of summary.joints) {
      expect(Number.isFinite(load.maxAbsMomentNm)).toBe(true);
      expect(Number.isFinite(load.peakPhasePct)).toBe(true);
      expect(Number.isFinite(load.peakComOffsetXM)).toBe(true);
      expect(Number.isFinite(load.distalMassKg)).toBe(true);
      expect(load.maxAbsMomentNm).toBeGreaterThanOrEqual(0);
      expect(load.peakPhasePct).toBeGreaterThanOrEqual(0);
      expect(load.peakPhasePct).toBeLessThanOrEqual(100);
      expect(load.distalMassKg).toBeGreaterThan(0);
    }
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);

    const again = summarizeFullBodyGravity(curve.frames);
    expect(again).toEqual(summary);
    expect(JSON.stringify(again)).toBe(JSON.stringify(summary));
  });

  it('формула момента на реальном кадре: ANKLE LEFT по кривой straight-punch (de Leva, foot)', () => {
    expect(existsSync(punchSpecPath)).toBe(true);
    const curve = simulateFullBodyCurve(loadPunchSpec(), { stepPct: 1 });
    const summary = summarizeFullBodyGravity(curve.frames);

    const anthrop = defaultAnthropometry({});
    const frac = normalizedBodyFractions(anthrop.sex);
    const mFoot = segmentMassKg(anthrop, 'foot');
    const comRatio = frac.foot.comRatio;
    expect(mFoot).toBeGreaterThan(0);

    let hasPeak = false;
    let peakAbs = 0;
    let peakPhase = 0;
    let peakOffset = 0;
    let validFrames = 0;
    for (const frame of curve.frames) {
      const ankle = frame.joints.find((j) => j.joint === 'ANKLE' && j.side === 'LEFT');
      const mtp = frame.joints.find((j) => j.joint === 'MTP' && j.side === 'LEFT');
      if (!ankle || !mtp) continue;
      const nums = [
        ankle.position.x,
        ankle.position.y,
        ankle.position.z,
        mtp.position.x,
        mtp.position.y,
        mtp.position.z,
      ];
      if (!nums.every((n) => Number.isFinite(n))) continue;
      validFrames += 1;
      const xCom = ankle.position.x + (mtp.position.x - ankle.position.x) * comRatio;
      const offset = xCom - ankle.position.x;
      const absMoment = Math.abs(mFoot * GRAVITY * offset);
      if (!hasPeak || absMoment > peakAbs) {
        hasPeak = true;
        peakAbs = absMoment;
        peakPhase = frame.phasePct;
        peakOffset = offset;
      }
    }
    expect(validFrames).toBeGreaterThan(0);

    const ankleLeft = findLoad(summary, 'ANKLE', 'LEFT');
    expect(ankleLeft.maxAbsMomentNm).toBeGreaterThan(0);
    expectClose(ankleLeft.maxAbsMomentNm, peakAbs, 1e-3);
    expectClose(ankleLeft.distalMassKg, mFoot, 1e-3);
    expectClose(ankleLeft.peakComOffsetXM, peakOffset, 1e-3);
    expect(ankleLeft.peakPhasePct).toBeCloseTo(peakPhase, 6);
  });

  it('линейность по массе: 80 → 120 кг масштабирует моменты, distalMass и энергию в 1.5 раза', () => {
    expect(existsSync(punchSpecPath)).toBe(true);
    const curve = simulateFullBodyCurve(loadPunchSpec(), { stepPct: 5 });
    const s80 = summarizeFullBodyGravity(curve.frames, { heightCm: 178, sex: 'MALE', bodyWeightKg: 80 });
    const s120 = summarizeFullBodyGravity(curve.frames, { heightCm: 178, sex: 'MALE', bodyWeightKg: 120 });

    expect(s80.bodyMassKg).toBe(80);
    expect(s120.bodyMassKg).toBe(120);
    expect(s80.potentialEnergyRangeJ).toBeGreaterThan(0);
    expect(Math.abs(s120.potentialEnergyRangeJ - s80.potentialEnergyRangeJ * 1.5)).toBeLessThanOrEqual(0.02);

    expect(s80.joints).toHaveLength(13);
    expect(s120.joints).toHaveLength(13);
    for (let i = 0; i < s80.joints.length; i++) {
      const a = s80.joints[i];
      const b = s120.joints[i];
      expect(b.joint).toBe(a.joint);
      expect(b.side).toBe(a.side);
      expect(Math.abs(b.maxAbsMomentNm - a.maxAbsMomentNm * 1.5)).toBeLessThanOrEqual(0.02);
      expect(Math.abs(b.distalMassKg - a.distalMassKg * 1.5)).toBeLessThanOrEqual(0.02);
      expect(b.peakPhasePct).toBe(a.peakPhasePct);
      expectClose(b.peakComOffsetXM, a.peakComOffsetXM, 1e-3);
    }
    expect(s80.joints.some((j) => j.maxAbsMomentNm > 0)).toBe(true);
  });

  it('устойчивость к битым данным: NaN/Infinity, пустые/отсутствующие суставы, не-массив frames, частичный кадр', () => {
    const brokenFrames: unknown[] = [
      null,
      42,
      'frame',
      { phasePct: Number.NaN, joints: [], centerOfMass: { x: 0, y: 0, z: 0 } },
      {
        phasePct: 10,
        joints: [{ joint: 'ANKLE', side: 'LEFT', position: { x: Number.NaN, y: 0, z: 0 } }],
        centerOfMass: { x: Number.NaN, y: Infinity, z: 0 },
      },
      {
        phasePct: 20,
        joints: [{ joint: 'MTP', side: 'LEFT', position: { x: Infinity, y: 0, z: 0 } }],
        centerOfMass: { x: 0, y: Infinity, z: 0 },
      },
      { phasePct: 30, joints: [], centerOfMass: { x: 0, y: 1, z: 0 } },
      { phasePct: 40 },
      { phasePct: 50, joints: 'not-an-array', centerOfMass: 'not-a-vector' },
      {},
    ];
    const brokenInput = brokenFrames as unknown as readonly FullBodyFrame[];
    expect(() => summarizeFullBodyGravity(brokenInput)).not.toThrow();
    const broken = summarizeFullBodyGravity(brokenInput);
    expect(broken.joints).toHaveLength(13);
    expect(broken.joints.map((j) => [j.joint, j.side])).toEqual(GRAVITY_ORDER);
    for (const load of broken.joints) {
      expect(Number.isFinite(load.maxAbsMomentNm)).toBe(true);
      expect(Number.isFinite(load.peakPhasePct)).toBe(true);
      expect(Number.isFinite(load.peakComOffsetXM)).toBe(true);
      expect(Number.isFinite(load.distalMassKg)).toBe(true);
      expect(load.maxAbsMomentNm).toBe(0);
      expect(load.peakPhasePct).toBe(0);
      expect(load.peakComOffsetXM).toBe(0);
      expect(load.distalMassKg).toBeGreaterThan(0);
    }
    expect(broken.comPathM).toBe(0);
    expect(broken.comVerticalRangeM).toBe(0);
    expect(broken.potentialEnergyRangeJ).toBe(0);
    expect(broken.comPeakPhasePct).toBe(30); // единственный валидный ЦМ (phasePct=30), путь/размах нулевые
    expect(collectNumbers(broken).every((n) => Number.isFinite(n))).toBe(true);

    // Не-массив frames (приведение типа) — не бросает, возвращает пустую сводку с 13 строками и массами.
    for (const badFrames of [42, 'frames', true, { frames: [] }, { 0: { phasePct: 0 } }]) {
      expect(() => summarizeFullBodyGravity(badFrames as unknown as readonly FullBodyFrame[])).not.toThrow();
      const res = summarizeFullBodyGravity(badFrames as unknown as readonly FullBodyFrame[]);
      expect(res.joints).toHaveLength(13);
      expect(res.joints.every((j) => j.maxAbsMomentNm === 0 && j.peakPhasePct === 0 && j.peakComOffsetXM === 0)).toBe(
        true,
      );
      expect(res.joints.every((j) => Number.isFinite(j.distalMassKg) && j.distalMassKg > 0)).toBe(true);
      expect(res.comPathM).toBe(0);
      expect(res.comVerticalRangeM).toBe(0);
      expect(res.potentialEnergyRangeJ).toBe(0);
      expect(res.bodyMassKg).toBe(80);
      expect(collectNumbers(res).every((n) => Number.isFinite(n))).toBe(true);
    }

    // Частичный кадр: только ANKLE/MTP LEFT → ненулевой момент только у ANKLE LEFT.
    const partialFrame = {
      phasePct: 30,
      joints: [
        { joint: 'ANKLE', side: 'LEFT', position: { x: 0, y: 0.05, z: -0.1 } },
        { joint: 'MTP', side: 'LEFT', position: { x: 0.2, y: 0.01, z: -0.1 } },
      ],
      centerOfMass: { x: 0.1, y: 0.9, z: 0 },
    } as unknown as FullBodyFrame;
    const partialInput = [partialFrame] as readonly FullBodyFrame[];
    const partial = summarizeFullBodyGravity(partialInput);
    expect(partial.joints).toHaveLength(13);
    const ankleLeft = findLoad(partial, 'ANKLE', 'LEFT');
    expect(ankleLeft.maxAbsMomentNm).toBeGreaterThan(0);
    expect(ankleLeft.peakPhasePct).toBe(30);
    expect(ankleLeft.peakComOffsetXM).toBeGreaterThan(0);
    expect(ankleLeft.distalMassKg).toBeGreaterThan(0);
    for (const load of partial.joints) {
      expect(Number.isFinite(load.maxAbsMomentNm)).toBe(true);
      expect(Number.isFinite(load.peakPhasePct)).toBe(true);
      expect(Number.isFinite(load.peakComOffsetXM)).toBe(true);
      expect(load.maxAbsMomentNm).toBeGreaterThanOrEqual(0);
      if (load.joint === 'ANKLE' && load.side === 'LEFT') continue;
      expect(load.maxAbsMomentNm).toBe(0);
      expect(load.peakPhasePct).toBe(0);
      expect(load.peakComOffsetXM).toBe(0);
    }
    // Один валидный кадр ЦМ: путь/размах/энергия нулевые, фаза пика — его фаза.
    expect(partial.comPathM).toBe(0);
    expect(partial.comVerticalRangeM).toBe(0);
    expect(partial.potentialEnergyRangeJ).toBe(0);
    expect(partial.comPeakPhasePct).toBe(30);
    expect(collectNumbers(partial).every((n) => Number.isFinite(n))).toBe(true);
    // Входной массив не мутируется.
    expect(partialFrame.phasePct).toBe(30);
  });

  it('покой/стойка (все углы 0 на фазе 0): моменты конечны и ≥ 0, ЦМ без размаха', () => {
    const restFrame = simulateFullBodyMotion(spec, 0);
    const summary = summarizeFullBodyGravity([restFrame]);
    expect(summary.joints).toHaveLength(13);
    expect(summary.bodyMassKg).toBe(80);
    expect(summary.comPathM).toBe(0);
    expect(summary.comVerticalRangeM).toBe(0);
    expect(summary.potentialEnergyRangeJ).toBe(0);
    expect(summary.comPeakPhasePct).toBe(0);
    for (const load of summary.joints) {
      expect(Number.isFinite(load.maxAbsMomentNm)).toBe(true);
      expect(load.maxAbsMomentNm).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(load.peakComOffsetXM)).toBe(true);
      expect(load.peakPhasePct).toBe(0);
      expect(load.distalMassKg).toBeGreaterThan(0);
    }
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('многосегментная цепь HIP (thigh+shank+foot), FEMALE-доли и порядок кадров: ручной расчёт', () => {
    const anthrop = defaultAnthropometry({ sex: 'FEMALE', bodyWeightKg: 65, heightCm: 165 });
    const frac = normalizedBodyFractions('FEMALE');
    const mThigh = segmentMassKg(anthrop, 'thigh');
    const mShank = segmentMassKg(anthrop, 'shank');
    const mFoot = segmentMassKg(anthrop, 'foot');

    const makeFrame = (phasePct: number, hipX: number, kneeDx: number, ankleDx: number, mtpDx: number) =>
      ({
        phasePct,
        centerOfMass: { x: hipX, y: 0.9, z: 0 },
        joints: [
          { joint: 'HIP', side: 'RIGHT', position: { x: hipX, y: 0.9, z: 0.1 } },
          { joint: 'KNEE', side: 'RIGHT', position: { x: hipX + kneeDx, y: 0.5, z: 0.1 } },
          { joint: 'ANKLE', side: 'RIGHT', position: { x: hipX + ankleDx, y: 0.1, z: 0.1 } },
          { joint: 'MTP', side: 'RIGHT', position: { x: hipX + mtpDx, y: 0.05, z: 0.1 } },
        ],
      }) as unknown as FullBodyFrame;

    // Кадры намеренно в обратном порядке: сортировка по phasePct обязательна.
    const later = makeFrame(70, 0.02, 0.1, 0.2, 0.34);
    const earlier = makeFrame(20, 0.0, -0.05, 0.12, 0.3);
    const expectedAt = (f: FullBodyFrame) => {
      const pos = (id: string) => f.joints.find((j) => j.joint === id && j.side === 'RIGHT')!.position;
      const hip = pos('HIP');
      const knee = pos('KNEE');
      const ankle = pos('ANKLE');
      const mtp = pos('MTP');
      const xThigh = hip.x + (knee.x - hip.x) * frac.thigh.comRatio;
      const xShank = knee.x + (ankle.x - knee.x) * frac.shank.comRatio;
      const xFoot = ankle.x + (mtp.x - ankle.x) * frac.foot.comRatio;
      const moment =
        mThigh * GRAVITY * (xThigh - hip.x) + mShank * GRAVITY * (xShank - hip.x) + mFoot * GRAVITY * (xFoot - hip.x);
      const offset =
        (mThigh * (xThigh - hip.x) + mShank * (xShank - hip.x) + mFoot * (xFoot - hip.x)) / (mThigh + mShank + mFoot);
      return { moment, offset };
    };
    const eEarlier = expectedAt(earlier);
    const eLater = expectedAt(later);
    const peak =
      Math.abs(eLater.moment) > Math.abs(eEarlier.moment) ? { phase: 70, e: eLater } : { phase: 20, e: eEarlier };

    const summary = summarizeFullBodyGravity([later, earlier], anthrop);
    const hipRight = findLoad(summary, 'HIP', 'RIGHT');
    expect(hipRight.distalMassKg).toBeCloseTo(mThigh + mShank + mFoot, 2);
    expect(hipRight.maxAbsMomentNm).toBeCloseTo(Math.abs(peak.e.moment), 2);
    expect(hipRight.peakPhasePct).toBe(peak.phase);
    expect(hipRight.peakComOffsetXM).toBeCloseTo(peak.e.offset, 3);
    // LEFT-сторона и остальные суставы без данных = 0, не подставляем соседние суставы.
    expect(findLoad(summary, 'HIP', 'LEFT').maxAbsMomentNm).toBe(0);
    expect(findLoad(summary, 'SHOULDER', 'RIGHT').maxAbsMomentNm).toBe(0);
    // FEMALE-доли de Leva Table 4 (сумма долей 0.9999): масса бедра+голени+стопы = 65·sum/0.9999.
    expect(mThigh + mShank + mFoot).toBeCloseTo((65 * (0.1478 + 0.0481 + 0.0129)) / 0.9999, 3);
    // Обратный порядок кадров не меняет результат (детерминированная сортировка по фазе).
    expect(summarizeFullBodyGravity([earlier, later], anthrop)).toEqual(summary);
  });

  it('срединная строка головы CRANIO_CERVICAL MIDLINE: distalMassKg = масса головы de Leva, момент по формуле, детерминизм', () => {
    expect(existsSync(punchSpecPath)).toBe(true);
    const curve = simulateFullBodyCurve(loadPunchSpec(), { stepPct: 1 });
    const summary = summarizeFullBodyGravity(curve.frames);
    const head = findLoad(summary, 'CRANIO_CERVICAL', 'MIDLINE');
    // В сводке ровно одна MIDLINE-строка — голова; остальные 12 — конечности LEFT/RIGHT.
    expect(summary.joints.filter((j) => j.side === 'MIDLINE')).toHaveLength(1);
    expect(summary.joints.filter((j) => j.side === 'MIDLINE')[0].joint).toBe('CRANIO_CERVICAL');
    expectClose(head.distalMassKg, 80 * 0.0694);
    expect(Number.isFinite(head.maxAbsMomentNm)).toBe(true);
    expect(Number.isFinite(head.peakPhasePct)).toBe(true);
    expect(Number.isFinite(head.peakComOffsetXM)).toBe(true);
    expect(head.maxAbsMomentNm).toBeGreaterThan(0);
    expect(head.peakPhasePct).toBeGreaterThanOrEqual(0);
    expect(head.peakPhasePct).toBeLessThanOrEqual(100);
    // Ручная формула по кадрам: M = m_head·g·(x_com − x_cc), x_com = cc.x + (aa.x − cc.x)·comRatio (0.5002).
    const anthrop = defaultAnthropometry({});
    const frac = normalizedBodyFractions('MALE');
    const mHead = segmentMassKg(anthrop, 'head');
    expectClose(mHead, 80 * 0.0694);
    let bestAbs = 0;
    for (const frame of curve.frames) {
      const cc = frame.joints.find((j) => j.joint === 'CRANIO_CERVICAL' && j.side === 'MIDLINE');
      const aa = frame.joints.find((j) => j.joint === 'ATLANTO_AXIAL' && j.side === 'MIDLINE');
      if (!cc || !aa) continue;
      const xCom = cc.position.x + (aa.position.x - cc.position.x) * frac.head.comRatio;
      const absMoment = Math.abs(mHead * GRAVITY * (xCom - cc.position.x));
      if (absMoment > bestAbs) bestAbs = absMoment;
    }
    expectClose(head.maxAbsMomentNm, bestAbs, 1e-3);
    // Детерминизм.
    expect(summarizeFullBodyGravity(curve.frames)).toEqual(summary);
  });
});

describe('summarizeFullBodyDynamics — обратная динамика полного тела (GRF, CoP, моменты 13 строк)', () => {
  const JOINT_ORDER: FullBodyGravityJointId[] = [
    'SHOULDER',
    'ELBOW',
    'WRIST',
    'HIP',
    'KNEE',
    'ANKLE',
    'CRANIO_CERVICAL',
  ];
  // 13 строк: 6 суставов конечностей × LEFT/RIGHT + срединная голова CRANIO_CERVICAL MIDLINE.
  const ORDER: Array<[FullBodyGravityJointId, FullBodyJointSide]> = [
    ...JOINT_ORDER.slice(0, 6).flatMap((joint) => [
      [joint, 'LEFT'] as [FullBodyGravityJointId, FullBodyJointSide],
      [joint, 'RIGHT'] as [FullBodyGravityJointId, FullBodyJointSide],
    ]),
    ['CRANIO_CERVICAL', 'MIDLINE'],
  ];
  const round3 = (v: number): number => {
    const r = Math.round(v * 1000) / 1000;
    return r === 0 ? 0 : r;
  };
  const expectClose = (actual: number, expected: number, tol = 1e-3): void => {
    expect(Number.isFinite(actual)).toBe(true);
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol + 1e-12);
  };
  const findDyn = (
    summary: FullBodyDynamicsSummary,
    joint: FullBodyGravityJointId,
    side: FullBodyJointSide,
  ): FullBodyDynamicJointLoad => {
    const load = summary.joints.find((j) => j.joint === joint && j.side === side);
    expect(load).toBeTruthy();
    return load as FullBodyDynamicJointLoad;
  };
  const restFrame = (): FullBodyFrame => simulateFullBodyMotion(spec, 0);
  const posOf = (frame: FullBodyFrame, joint: string, side: string) => {
    const rec = frame.joints.find((j) => j.joint === joint && j.side === side);
    if (!rec) throw new Error(`нет точки ${joint} ${side} в кадре`);
    return rec.position;
  };
  const cloneFrame = (
    base: FullBodyFrame,
    phasePct: number,
    tSec: number,
    overrides: Array<{ joint: string; side: string; x: number; y: number; z: number }> = [],
  ): FullBodyFrame => ({
    ...base,
    phasePct,
    tSec,
    joints: base.joints.map((j) => {
      const o = overrides.find((x) => x.joint === j.joint && x.side === j.side);
      return o ? { ...j, position: { x: o.x, y: o.y, z: o.z } } : j;
    }),
  });
  const translateY = (base: FullBodyFrame, dy: number, phasePct: number, tSec: number): FullBodyFrame =>
    cloneFrame(
      base,
      phasePct,
      tSec,
      base.joints.map((j) => ({
        joint: j.joint,
        side: j.side,
        x: j.position.x,
        y: j.position.y + dy,
        z: j.position.z,
      })),
    );

  it('пустые/null/битые кадры: 13 строк, нулевые пики, массы de Leva, noteRu, не бросает', () => {
    const inputs: Array<readonly FullBodyFrame[] | null | undefined> = [undefined, null, []];
    for (const input of inputs) {
      const s = summarizeFullBodyDynamics(input);
      expect(s.framesAnalyzed).toBe(0);
      expect(s.durationSec).toBe(1);
      expect(s.frames).toEqual([]);
      expect(s.peakGrfN).toBe(0);
      expect(s.peakGrfVerticalN).toBe(0);
      expect(s.peakGrfPhasePct).toBe(0);
      expect(s.comAccelPeakMps2).toBe(0);
      expect(s.copXRangeM).toBe(0);
      expect(s.joints.map((j) => [j.joint, j.side])).toEqual(ORDER);
      expect(s.joints).toHaveLength(13);
      for (const j of s.joints) {
        expect(j.peakAbsMomentNm).toBe(0);
        expect(j.peakPhasePct).toBe(0);
        expect(j.inertiaContributionPct).toBe(0);
      }
      expectClose(findDyn(s, 'HIP', 'LEFT').distalMassKg, 80 * 0.1986, 1e-3);
      expectClose(findDyn(s, 'SHOULDER', 'RIGHT').distalMassKg, 80 * (0.0271 + 0.0162 + 0.0061), 1e-3);
      expectClose(findDyn(s, 'CRANIO_CERVICAL', 'MIDLINE').distalMassKg, 80 * 0.0694, 1e-3);
      expect(s.noteRu).toContain('de Leva 1996');
      expect(s.noteRu).toContain('9.80665');
      expect(s.noteRu).toContain('не диагноз');
      expect(s.noteRu).toContain('не момент в суставе');
      expect(s.noteRu).toContain('2+ кадра');
      expect(s.noteRu).toContain('13 строк');
      expect(s.noteRu).toContain('12 суставов конечностей');
      expect(s.noteRu).toContain('CRANIO_CERVICAL');
      expect(s.noteRu).toContain('MIDLINE');
      expect(s.noteRu).toContain('силомер');
      expect(s.noteRu).toContain('28 суставов');
      expect(s.noteRu).toContain('без инерционных моментов');
      expect(s.noteRu).toContain('лучелоктевые/кисть/стопа');
      expect(s.noteRu).not.toContain('лучезапястные');
      expect(s.noteRu).toContain('CRANIO_CERVICAL→ATLANTO_AXIAL');
      expect(s.noteRu).toContain('0.13H');
      expect(s.noteEn).toContain('13 rows');
      expect(s.noteEn).toContain('12 limb joints');
      expect(s.noteEn).toContain('not a joint moment and not a diagnosis');
      expect(s.noteEn).toContain('28 catalog joints');
      expect(s.noteEn).toContain('no inertial moments');
      expect(s.noteEn).not.toMatch(/[А-Яа-яЁё]/);
      expect(collectNumbers(s).every((n) => Number.isFinite(n))).toBe(true);
    }

    // Битые кадры (NaN/Infinity/неполные/нет массива joints) пропускаются, не нулятся и не бросают.
    const broken: unknown[] = [
      null,
      42,
      'frame',
      { phasePct: Number.NaN, joints: [] },
      { phasePct: 10, joints: [{ joint: 'ANKLE', side: 'LEFT', position: { x: Number.NaN, y: 0, z: 0 } }] },
      { phasePct: 20, joints: 'not-an-array' },
      { phasePct: 30 },
      {},
    ];
    const rb = summarizeFullBodyDynamics(broken as unknown as readonly FullBodyFrame[]);
    expect(rb.framesAnalyzed).toBe(0);
    expect(rb.frames).toEqual([]);
    expect(rb.joints).toHaveLength(13);
    expect(rb.joints.map((j) => [j.joint, j.side])).toEqual(ORDER);
    expect(
      rb.joints.every((j) => j.peakAbsMomentNm === 0 && j.peakPhasePct === 0 && j.inertiaContributionPct === 0),
    ).toBe(true);
    expect(rb.joints.every((j) => j.distalMassKg > 0)).toBe(true);
    expect(collectNumbers(rb).every((n) => Number.isFinite(n))).toBe(true);

    // Не-массив frames (приведение типа) — не бросает, нейтральная сводка.
    for (const bad of [42, 'frames', true, { frames: [] }]) {
      expect(() => summarizeFullBodyDynamics(bad as unknown as readonly FullBodyFrame[])).not.toThrow();
      const r = summarizeFullBodyDynamics(bad as unknown as readonly FullBodyFrame[]);
      expect(r.framesAnalyzed).toBe(0);
      expect(r.joints).toHaveLength(13);
      expect(r.joints.every((j) => j.peakAbsMomentNm === 0 && j.distalMassKg > 0)).toBe(true);
      expect(collectNumbers(r).every((n) => Number.isFinite(n))).toBe(true);
    }
  });

  it('статика (идентичные кадры, a=0, α=0): GRF = (0, M·g, 0), CoP = x ЦМ, моменты = гравитационной сводке', () => {
    const base = restFrame();
    const restFrames = [0, 50, 100].map((p, i) => cloneFrame(base, p, i * 0.5));
    const s = summarizeFullBodyDynamics(restFrames);
    const g = summarizeFullBodyGravity(restFrames);
    expect(s.framesAnalyzed).toBe(3);
    expect(s.frames).toHaveLength(3);
    expect(s.durationSec).toBe(1.2);
    expect(s.frames.map((f) => f.phasePct)).toEqual([0, 50, 100]);
    expect(s.frames.map((f) => f.tSec)).toEqual([0, 0.5, 1]);
    const expectedGrfY = round3(80 * GRAVITY);
    for (const f of s.frames) {
      expect(f.grfN.x).toBe(0);
      expect(f.grfN.y).toBe(expectedGrfY);
      expect(f.grfN.z).toBe(0);
      expect(f.copXM).not.toBeNull();
      // CoP статики = x ЦМ (округление до 3 знаков: допуск 0.0005 + float-хвост).
      expectClose(f.copXM as number, base.centerOfMass.x, 5e-4 + 1e-9);
    }
    expect(s.peakGrfN).toBe(expectedGrfY);
    expect(s.peakGrfVerticalN).toBe(expectedGrfY);
    expect(s.peakGrfPhasePct).toBe(0);
    expect(s.comAccelPeakMps2).toBe(0);
    expect(s.copXRangeM).toBe(0);
    expect(s.joints.map((j) => [j.joint, j.side])).toEqual(ORDER);
    // Моменты равны статическим гравитационным из summarizeFullBodyGravity (оба округлены до 3 знаков).
    for (let i = 0; i < s.joints.length; i++) {
      const d = s.joints[i];
      const gr = g.joints[i];
      expect(d.joint).toBe(gr.joint);
      expect(d.side).toBe(gr.side);
      expect(Math.abs(d.peakAbsMomentNm - gr.maxAbsMomentNm)).toBeLessThanOrEqual(1e-3 + 1e-9);
      expect(d.inertiaContributionPct).toBe(0);
      expectClose(d.distalMassKg, gr.distalMassKg, 1e-3);
      expect(d.peakAbsMomentNm).toBeGreaterThanOrEqual(0);
      expect(d.peakPhasePct).toBe(0);
    }
    expect(s.joints.some((j) => j.peakAbsMomentNm > 0)).toBe(true);
    expect(collectNumbers(s).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('вертикальное ускорение ЦМ вверх увеличивает вертикальную GRF: F_y = M·(g + a_y), a_com = 2 м/с²', () => {
    const base = restFrame();
    const times = [0, 0.1, 0.2, 0.3, 0.4];
    const aY = 2;
    // Жёсткий перенос всего тела вверх: y(t) = y0 + 0.5·a_y·t² (вторая разность точна для квадратичной функции).
    const frames = times.map((t, i) => translateY(base, 0.5 * aY * t * t, i * 25, t));
    const s = summarizeFullBodyDynamics(frames);
    const staticSummary = summarizeFullBodyDynamics([translateY(base, 0, 0, 0)]);
    expect(s.framesAnalyzed).toBe(5);
    const expectedGrfY = round3(80 * (GRAVITY + aY));
    for (const f of s.frames) {
      expect(f.grfN.x).toBe(0);
      expect(f.grfN.z).toBe(0);
      expect(f.grfN.y).toBe(expectedGrfY);
      expect(f.copXM).not.toBeNull();
      expectClose(f.copXM as number, base.centerOfMass.x, 5e-4 + 1e-9);
    }
    expect(s.peakGrfN).toBe(expectedGrfY);
    expect(s.peakGrfVerticalN).toBe(expectedGrfY);
    expect(s.comAccelPeakMps2).toBe(aY);
    expect(s.peakGrfPhasePct).toBe(0);
    expect(s.copXRangeM).toBe(0);
    expect(s.peakGrfVerticalN).toBeGreaterThan(staticSummary.peakGrfVerticalN);
    expectClose(s.peakGrfVerticalN - staticSummary.peakGrfVerticalN, 80 * aY, 1e-2);
  });

  it('свободное падение (a_y = −g): GRF ≈ 0, CoP = null при |GRF_y| < 1e-6', () => {
    const base = restFrame();
    const times = [0, 0.1, 0.2];
    const frames = times.map((t, i) => translateY(base, -0.5 * GRAVITY * t * t, i * 50, t));
    const s = summarizeFullBodyDynamics(frames);
    expect(s.framesAnalyzed).toBe(3);
    for (const f of s.frames) {
      expect(f.grfN).toEqual({ x: 0, y: 0, z: 0 });
      expect(f.copXM).toBeNull();
    }
    expect(s.peakGrfN).toBe(0);
    expect(s.peakGrfVerticalN).toBe(0);
    expect(s.copXRangeM).toBe(0);
    expectClose(s.comAccelPeakMps2, GRAVITY, 1e-2);
    expect(s.joints).toHaveLength(13);
    expect(s.joints.every((j) => Number.isFinite(j.peakAbsMomentNm) && j.peakAbsMomentNm >= 0)).toBe(true);
    expect(collectNumbers(s).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('угловое ускорение стопы (α = const): момент ANKLE LEFT = G + T + I·α, вклад инерции только в левой цепи ноги', () => {
    const base = restFrame();
    const anthrop = defaultAnthropometry({});
    const frac = normalizedBodyFractions('MALE');
    const P = posOf(base, 'ANKLE', 'LEFT');
    const D0 = posOf(base, 'MTP', 'LEFT');
    const rx = D0.x - P.x;
    const ry = D0.y - P.y;
    const dz = D0.z - P.z;
    const rxy = Math.hypot(rx, ry);
    const theta0 = Math.atan2(ry, rx);
    const mFoot = segmentMassKg(anthrop, 'foot');
    const ratio = frac.foot.comRatio;
    // Момент инерции — de Leva 1996 по антропометрической длине сегмента (как в summarizeFullBodyDynamics).
    const IFoot = segmentInertiaKgM2(anthrop, 'foot');
    const phi = 0.2;
    const h = 0.1;
    const alpha = (2 * phi) / (h * h); // θ: θ0+φ → θ0 → θ0+φ (симметрично; вторая разность = 2φ/h²)
    const mtpAt = (theta: number) => ({
      joint: 'MTP',
      side: 'LEFT',
      x: P.x + rxy * Math.cos(theta),
      y: P.y + rxy * Math.sin(theta),
      z: P.z + dz,
    });
    const thetas = [theta0 + phi, theta0, theta0 + phi];
    const frames = thetas.map((theta, i) => cloneFrame(base, i * 50, i * h, [mtpAt(theta)]));
    const s = summarizeFullBodyDynamics(frames);

    const comAt = (theta: number) => ({
      x: P.x + ratio * rxy * Math.cos(theta),
      y: P.y + ratio * rxy * Math.sin(theta),
    });
    const c0 = comAt(theta0);
    const c1 = comAt(theta0 + phi);
    const aFoot = { x: (2 * (c1.x - c0.x)) / (h * h), y: (2 * (c1.y - c0.y)) / (h * h) };
    const g0 = mFoot * GRAVITY * (c0.x - P.x);
    const g1 = mFoot * GRAVITY * (c1.x - P.x);
    const tPart = (c0.x - P.x) * mFoot * aFoot.y - (c0.y - P.y) * mFoot * aFoot.x;
    const rPart = IFoot * alpha;
    const mMid = g0 + tPart + rPart;
    const mEnd = g1 + tPart + rPart;
    const expectedPeak = Math.max(Math.abs(mMid), Math.abs(mEnd));
    const expectedPhase = Math.abs(mEnd) >= Math.abs(mMid) ? 0 : 50;
    const expectedPct =
      (100 * Math.abs(rPart)) / ((2 * Math.abs(g1) + Math.abs(g0)) / 3 + Math.abs(tPart) + Math.abs(rPart));

    const ankleLeft = findDyn(s, 'ANKLE', 'LEFT');
    expectClose(ankleLeft.peakAbsMomentNm, expectedPeak, 2e-3);
    expect(ankleLeft.peakPhasePct).toBe(expectedPhase);
    expect(ankleLeft.inertiaContributionPct).toBeGreaterThan(0);
    expectClose(ankleLeft.inertiaContributionPct, expectedPct, 0.11);
    // Стопа входит и в цепи KNEE/HIP LEFT → вклад инерции есть и там; правая нога и руки неподвижны → 0.
    expect(findDyn(s, 'KNEE', 'LEFT').inertiaContributionPct).toBeGreaterThan(0);
    expect(findDyn(s, 'HIP', 'LEFT').inertiaContributionPct).toBeGreaterThan(0);
    for (const j of s.joints) {
      if (j.side === 'LEFT' && (j.joint === 'ANKLE' || j.joint === 'KNEE' || j.joint === 'HIP')) continue;
      expect(j.inertiaContributionPct).toBe(0);
    }
    // GRF: ускоряется только стопа → F = (m_f·a_x, M·g + m_f·a_y, 0); вращательная инерция в GRF не входит.
    const f0 = s.frames[0];
    expectClose(f0.grfN.x, mFoot * aFoot.x, 2e-3);
    expectClose(f0.grfN.y, 80 * GRAVITY + mFoot * aFoot.y, 2e-3);
    expect(f0.grfN.z).toBe(0);
  });

  it('вращение головы вокруг середины (α ≠ 0): вклад I·α в CoP x, GRF по a_com головы (comRatio 0.5002), инерция только у CRANIO_CERVICAL MIDLINE', () => {
    const base = restFrame();
    const anthrop = defaultAnthropometry({});
    const frac = normalizedBodyFractions('MALE');
    const cc = posOf(base, 'CRANIO_CERVICAL', 'MIDLINE');
    const aa = posOf(base, 'ATLANTO_AXIAL', 'MIDLINE');
    const mid = { x: (cc.x + aa.x) / 2, y: (cc.y + aa.y) / 2, z: (cc.z + aa.z) / 2 };
    // Момент инерции головы — de Leva 1996 (Transverse r = 0.315) по антропометрической длине (0.13·рост).
    const IHead = segmentInertiaKgM2(anthrop, 'head');
    const mHead = segmentMassKg(anthrop, 'head');
    // Table 4 VERT→CERV: CM 50.02% → comRatio = 0.5002 (ЦМ не точно середина отрезка).
    const ratio = frac.head.comRatio;
    expect(ratio).toBeCloseTo(0.5002, 12);
    const phi = 0.1;
    const h = 0.02;
    const alpha = (2 * phi) / (h * h);
    const rotateAboutMid = (p: typeof cc, beta: number) => {
      const rx = p.x - mid.x;
      const ry = p.y - mid.y;
      const c = Math.cos(beta);
      const sn = Math.sin(beta);
      return { x: mid.x + rx * c - ry * sn, y: mid.y + rx * sn + ry * c, z: p.z };
    };
    const betas = [phi, 0, phi];
    const pairs = betas.map((beta) => ({
      cc: rotateAboutMid(cc, beta),
      aa: rotateAboutMid(aa, beta),
    }));
    const comAt = (p: { cc: typeof cc; aa: typeof cc }) => ({
      x: p.cc.x + (p.aa.x - p.cc.x) * ratio,
      y: p.cc.y + (p.aa.y - p.cc.y) * ratio,
    });
    const coms = pairs.map(comAt);
    // Вторая разность на равномерной сетке h для [v(φ), v(0), v(φ)] = 2·(v(φ) − v(0))/h² на всех трёх кадрах.
    const aHead = {
      x: (2 * (coms[0].x - coms[1].x)) / (h * h),
      y: (2 * (coms[0].y - coms[1].y)) / (h * h),
    };
    const frames = betas.map((beta, i) => {
      const p1 = pairs[i].cc;
      const p2 = pairs[i].aa;
      return cloneFrame(base, i * 50, i * h, [
        { joint: 'CRANIO_CERVICAL', side: 'MIDLINE', x: p1.x, y: p1.y, z: p1.z },
        { joint: 'ATLANTO_AXIAL', side: 'MIDLINE', x: p2.x, y: p2.y, z: p2.z },
      ]);
    });
    const s = summarizeFullBodyDynamics(frames);
    expect(s.framesAnalyzed).toBe(3);
    // Ускоряется только ЦМ головы (comRatio ≠ 0.5 даёт малый a_com); остальные сегменты неподвижны.
    const expectedFx = mHead * aHead.x;
    const expectedFy = 80 * GRAVITY + mHead * aHead.y;
    for (let i = 0; i < 3; i++) {
      const f = s.frames[i];
      expectClose(f.grfN.x, expectedFx, 1e-3);
      expectClose(f.grfN.y, expectedFy, 1e-3);
      expect(f.grfN.z).toBe(0);
      // τ_z = M·g·x_CoM + r_com.x·m_h·a_y − r_com.y·m_h·a_x + I·α; x_p = τ_z / F_y.
      const r = coms[i];
      const tau = 80 * GRAVITY * base.centerOfMass.x + r.x * mHead * aHead.y - r.y * mHead * aHead.x + IHead * alpha;
      const expectedCop = tau / expectedFy;
      expect(Math.abs(expectedCop - base.centerOfMass.x)).toBeGreaterThan(0.005); // сдвиг заметно больше округления
      expect(f.copXM).not.toBeNull();
      expectClose(f.copXM as number, expectedCop, 1e-3 + 1e-9);
    }
    const cps = s.frames.map((f) => f.copXM as number);
    expect(s.copXRangeM).toBeCloseTo(round3(Math.max(...cps) - Math.min(...cps)), 9);
    // Срединная строка головы CRANIO_CERVICAL MIDLINE входит в динамику: I·α только у неё, остальные строки без инерции.
    const headRow = findDyn(s, 'CRANIO_CERVICAL', 'MIDLINE');
    expect(headRow.inertiaContributionPct).toBeGreaterThan(0);
    expect(headRow.peakAbsMomentNm).toBeGreaterThan(0);
    expectClose(headRow.distalMassKg, mHead, 1e-3);
    expectClose(mHead, 80 * 0.0694, 1e-9);
    for (const j of s.joints) {
      if (j.joint === 'CRANIO_CERVICAL' && j.side === 'MIDLINE') continue;
      expect(j.inertiaContributionPct).toBe(0);
    }
    expect(collectNumbers(s).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('битые кадры пропускаются (не нулятся): выброс с отсутствующей точкой не создаёт ускорения, дубли времени игнорируются', () => {
    const base = restFrame();
    const clean = [0, 100].map((p, i) => cloneFrame(base, p, i * 1.2));
    // В середину вставлен битый кадр: все точки сдвинуты на 10 м, но у KNEE LEFT позиция NaN → кадр неполный.
    const brokenMiddle = cloneFrame(base, 50, 0.6);
    brokenMiddle.joints = brokenMiddle.joints.map((j) => {
      if (j.joint === 'KNEE' && j.side === 'LEFT') return { ...j, position: { x: Number.NaN, y: Number.NaN, z: 0 } };
      return { ...j, position: { x: j.position.x, y: j.position.y + 10, z: j.position.z } };
    });
    const s = summarizeFullBodyDynamics([clean[0], brokenMiddle, clean[1]]);
    expect(s.framesAnalyzed).toBe(2);
    expect(s.frames.map((f) => f.phasePct)).toEqual([0, 100]);
    expect(s.frames.map((f) => f.tSec)).toEqual([0, 1.2]);
    // Битый кадр не превращён в нулевой: два идентичных валидных кадра → статический GRF, а не 0 и не выброс.
    for (const f of s.frames) {
      expect(f.grfN.y).toBe(round3(80 * GRAVITY));
      expect(f.grfN.x).toBe(0);
    }
    expect(s.peakGrfN).toBe(round3(80 * GRAVITY));
    expect(s.comAccelPeakMps2).toBe(0);
    expect(s.copXRangeM).toBe(0);

    // Дубликат времени (та же фаза t=0) пропускается: без деления на dt=0, два кадра идентичны → статика.
    const dup = summarizeFullBodyDynamics([clean[0], cloneFrame(base, 0, 0), clean[1]]);
    expect(dup.framesAnalyzed).toBe(2);
    expect(dup.frames.map((f) => f.phasePct)).toEqual([0, 100]);
    expect(dup.frames.every((f) => Number.isFinite(f.grfN.y) && f.grfN.y === round3(80 * GRAVITY))).toBe(true);
    expect(collectNumbers(dup).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('кривая модели: 13 строк в каноническом порядке, конечные значения, детерминизм, без мутации, линейность 120 кг', () => {
    const curve = simulateFullBodyCurve(spec, { stepPct: 5 });
    expect(curve.frames).toHaveLength(21);
    const snapshot = JSON.stringify(curve.frames);
    const s = summarizeFullBodyDynamics(curve.frames);
    expect(JSON.stringify(curve.frames)).toBe(snapshot); // входной массив не мутируется
    expect(s.framesAnalyzed).toBe(21);
    expect(s.frames).toHaveLength(21);
    expect(s.durationSec).toBe(1.2);
    expect(s.frames.map((f) => f.phasePct)).toEqual(curve.frames.map((f) => round3(f.phasePct)));
    expect(s.joints.map((j) => [j.joint, j.side])).toEqual(ORDER);
    expect(s.peakGrfN).toBeGreaterThan(0);
    expect(s.peakGrfVerticalN).toBeGreaterThan(0);
    expect(s.peakGrfVerticalN).toBeLessThanOrEqual(s.peakGrfN + 1e-9);
    expect(s.peakGrfPhasePct).toBeGreaterThanOrEqual(0);
    expect(s.peakGrfPhasePct).toBeLessThanOrEqual(100);
    expect(s.comAccelPeakMps2).toBeGreaterThan(0);
    expect(s.copXRangeM).toBeGreaterThan(0);
    for (const j of s.joints) {
      expect(j.peakAbsMomentNm).toBeGreaterThanOrEqual(0);
      expect(j.peakPhasePct).toBeGreaterThanOrEqual(0);
      expect(j.peakPhasePct).toBeLessThanOrEqual(100);
      expect(j.inertiaContributionPct).toBeGreaterThanOrEqual(0);
      expect(j.inertiaContributionPct).toBeLessThanOrEqual(100);
      expect(j.distalMassKg).toBeGreaterThan(0);
    }
    expect(s.joints.some((j) => j.inertiaContributionPct > 0)).toBe(true);
    for (const f of s.frames) {
      expect(Number.isFinite(f.tSec)).toBe(true);
      expect(Number.isFinite(f.grfN.x) && Number.isFinite(f.grfN.y) && Number.isFinite(f.grfN.z)).toBe(true);
      expect(f.copXM === null || Number.isFinite(f.copXM)).toBe(true);
    }
    expect(collectNumbers(s).every((n) => Number.isFinite(n))).toBe(true);

    // Детерминизм и независимость от порядка входных кадров.
    const again = summarizeFullBodyDynamics(curve.frames);
    expect(again).toEqual(s);
    expect(JSON.stringify(again)).toBe(JSON.stringify(s));
    const reversed = summarizeFullBodyDynamics([...curve.frames].reverse());
    expect(reversed).toEqual(s);
    expect(JSON.stringify(reversed)).toBe(JSON.stringify(s));

    // Линейность по массе: та же геометрия кадров, 120 кг → GRF и моменты ×1.5.
    const s120 = summarizeFullBodyDynamics(curve.frames, { heightCm: 178, sex: 'MALE', bodyWeightKg: 120 });
    expectClose(s120.peakGrfN, s.peakGrfN * 1.5, 1e-2);
    for (let i = 0; i < s.joints.length; i++) {
      expectClose(s120.joints[i].peakAbsMomentNm, s.joints[i].peakAbsMomentNm * 1.5, 2e-2);
      expectClose(s120.joints[i].distalMassKg, s.joints[i].distalMassKg * 1.5, 2e-3);
    }
    for (let i = 0; i < s.frames.length; i++) {
      expectClose(s120.frames[i].grfN.y, s.frames[i].grfN.y * 1.5, 1e-2);
    }
  });
});

describe('summarizeFullBodyKinematics — описательные метрики по кривой (без норм и порогов)', () => {
  const punchSpecPath = join(process.cwd(), 'src/data/biomechanics/motion-sim/straight-punch.spec.json');
  const round1 = (v: number): number => {
    const r = Math.round(v * 10) / 10;
    return r === 0 ? 0 : r;
  };
  const jointRec = (
    joint: string,
    dof: string,
    side: 'LEFT' | 'RIGHT' | 'MIDLINE' | 'BILATERAL',
    angleDeg: number,
    specified = true,
  ) => ({ joint, dof, side, angleDeg, specified });
  const frameAt = (phasePct: number, joints: unknown[]): FullBodyFrame =>
    ({ phasePct, joints }) as unknown as FullBodyFrame;

  it('пустые/null/битые кадры: пустые joints/symmetry, нулевые счётчики, noteRu без норм и диагноза', () => {
    const inputs: unknown[] = [
      undefined,
      null,
      [],
      42,
      'frames',
      true,
      { frames: [] },
      [
        null,
        undefined,
        42,
        'frame',
        true,
        {},
        { phasePct: Number.NaN, joints: [] },
        { phasePct: Infinity, joints: [] },
        { phasePct: '50', joints: [] },
      ],
    ];
    for (const input of inputs) {
      const summary = summarizeFullBodyKinematics(input as readonly FullBodyFrame[] | null | undefined);
      expect(summary.joints).toEqual([]);
      expect(summary.symmetry).toEqual([]);
      expect(summary.jointDofCount).toBe(0);
      expect(summary.frameCount).toBe(0);
      expect(summary.noteRu).toMatch(/не нормы/);
      expect(summary.noteRu).toMatch(/не диагноз/);
      expect(summary.noteRu).toMatch(/не оценка техники/);
      expect(summary.noteRu).not.toMatch(/норматив/);
      expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
    }
  });

  it('straight-punch (stepPct 1): только specified:true, rangeDeg = maxDeg − minDeg, порядок и детерминизм', () => {
    expect(existsSync(punchSpecPath)).toBe(true);
    const punchSpec = JSON.parse(readFileSync(punchSpecPath, 'utf8')) as FullBodyMotionSpec;
    expect(validateFullBodyMotionSpec(punchSpec).valid).toBe(true);
    const curve = simulateFullBodyCurve(punchSpec, { stepPct: 1 });
    expect(curve.frames).toHaveLength(101);

    const summary = summarizeFullBodyKinematics(curve.frames);
    expect(summary.frameCount).toBe(101);
    expect(summary.joints.length).toBeGreaterThan(20);
    expect(summary.symmetry.length).toBeGreaterThan(0);
    expect(summary.noteRu).toMatch(/не нормы/);
    expect(summary.noteRu).toMatch(/не диагноз/);
    expect(summary.noteRu).toMatch(/не оценка техники/);

    // Независимый пересчёт по кадрам: только specified:true с конечным angleDeg (первая валидная запись на кадр).
    type Triple = { min: number; max: number; count: number; peakPhase: number };
    const expected = new Map<string, Triple>();
    const jointDofs = new Set<string>();
    for (const frame of curve.frames) {
      const seen = new Set<string>();
      for (const j of frame.joints) {
        if (j.specified !== true || !Number.isFinite(j.angleDeg)) continue;
        const key = `${j.joint}|${j.dof}|${j.side}`;
        jointDofs.add(`${j.joint}|${j.dof}`);
        if (seen.has(key)) continue;
        seen.add(key);
        const cur = expected.get(key);
        if (!cur) {
          expected.set(key, { min: j.angleDeg, max: j.angleDeg, count: 1, peakPhase: frame.phasePct });
        } else {
          if (j.angleDeg < cur.min) cur.min = j.angleDeg;
          if (j.angleDeg > cur.max) {
            cur.max = j.angleDeg;
            cur.peakPhase = frame.phasePct;
          }
          cur.count += 1;
        }
      }
    }
    expect(summary.joints.length).toBe(expected.size);
    expect(summary.jointDofCount).toBe(jointDofs.size);
    expect(summary.jointDofCount).toBe(new Set(summary.joints.map((j) => `${j.joint}|${j.dof}`)).size);

    for (const row of summary.joints) {
      const exp = expected.get(`${row.joint}|${row.dof}|${row.side}`);
      expect(exp).toBeTruthy();
      if (!exp) continue;
      const minDeg = round1(exp.min);
      const maxDeg = round1(exp.max);
      expect(row.minDeg).toBe(minDeg);
      expect(row.maxDeg).toBe(maxDeg);
      expect(row.rangeDeg).toBe(round1(maxDeg - minDeg));
      expect(row.rangeDeg).toBeCloseTo(row.maxDeg - row.minDeg, 6);
      expect(row.minDeg).toBeLessThanOrEqual(row.maxDeg);
      expect(row.peakPhasePct).toBeGreaterThanOrEqual(0);
      expect(row.peakPhasePct).toBeLessThanOrEqual(100);
      expect(row.peakPhasePct).toBe(round1(exp.peakPhase));
      expect(row.frameCount).toBe(exp.count);
    }

    // Порядок: joint по FULL_BODY_JOINT_IDS, затем dof ↑, затем side LEFT<RIGHT<MIDLINE<BILATERAL.
    const sideRank: Record<string, number> = { LEFT: 0, RIGHT: 1, MIDLINE: 2, BILATERAL: 3 };
    for (let i = 1; i < summary.joints.length; i++) {
      const a = summary.joints[i - 1];
      const b = summary.joints[i];
      const ja = FULL_BODY_JOINT_IDS.indexOf(a.joint);
      const jb = FULL_BODY_JOINT_IDS.indexOf(b.joint);
      expect(ja).toBeGreaterThanOrEqual(0);
      expect(jb).toBeGreaterThanOrEqual(0);
      expect(ja).toBeLessThanOrEqual(jb);
      if (ja === jb) {
        expect(a.dof <= b.dof).toBe(true);
        if (a.dof === b.dof) expect(sideRank[a.side]).toBeLessThan(sideRank[b.side]);
      }
    }

    // Симметрия: только пары с LEFT и RIGHT; порядок joint ↑, dof ↑; MIDLINE/BILATERAL не участвуют.
    for (const s of summary.symmetry) {
      expect(s.pairedFrames).toBeGreaterThan(0);
      expect(s.pairedFrames).toBeLessThanOrEqual(101);
      expect(s.meanAbsDiffDeg).toBeGreaterThanOrEqual(0);
      expect(s.meanAbsDiffDeg).toBeLessThanOrEqual(s.maxAbsDiffDeg);
      const sides = summary.joints.filter((j) => j.joint === s.joint && j.dof === s.dof).map((j) => j.side);
      expect(sides).toContain('LEFT');
      expect(sides).toContain('RIGHT');
    }
    for (let i = 1; i < summary.symmetry.length; i++) {
      const a = summary.symmetry[i - 1];
      const b = summary.symmetry[i];
      const ja = FULL_BODY_JOINT_IDS.indexOf(a.joint);
      const jb = FULL_BODY_JOINT_IDS.indexOf(b.joint);
      expect(ja).toBeLessThanOrEqual(jb);
      if (ja === jb) expect(a.dof <= b.dof).toBe(true);
    }
    // Модель задаёт парным суставам одинаковый угол LEFT/RIGHT → |Δ| = 0 по построению.
    expect(summary.symmetry.every((s) => s.meanAbsDiffDeg === 0 && s.maxAbsDiffDeg === 0)).toBe(true);

    // Детерминизм: два вызова deepEqual; вход не мутируется.
    const snapshot = JSON.stringify(curve.frames);
    const again = summarizeFullBodyKinematics(curve.frames);
    expect(again).toEqual(summary);
    expect(JSON.stringify(again)).toBe(JSON.stringify(summary));
    expect(JSON.stringify(curve.frames)).toBe(snapshot);
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('синтетические кадры LEFT/RIGHT: min/max/range/peakPhase и симметрия (pairedFrames/mean/max)', () => {
    const dof = 'flexion_extension';
    const frames: FullBodyFrame[] = [
      // Намеренно не по порядку фаз: сортировка по phasePct обязательна.
      frameAt(100, [
        // дубликат LEFT: в кадре берётся первая валидная запись (10), а не 555
        jointRec('KNEE', dof, 'LEFT', 10),
        jointRec('KNEE', dof, 'LEFT', 555),
        jointRec('KNEE', dof, 'RIGHT', 20),
      ]),
      frameAt(70, [jointRec('KNEE', dof, 'LEFT', 100), jointRec('KNEE', dof, 'RIGHT', 80)]),
      frameAt(50, [jointRec('KNEE', dof, 'LEFT', 100), jointRec('KNEE', dof, 'RIGHT', 90)]),
      frameAt(0, [
        // первая запись LEFT невалидна (NaN) — берётся первая валидная (10)
        jointRec('KNEE', dof, 'LEFT', Number.NaN),
        jointRec('KNEE', dof, 'LEFT', 10),
        jointRec('KNEE', dof, 'RIGHT', 20),
        // specified:false — игнорируется
        jointRec('KNEE', dof, 'RIGHT', 999, false),
        // MIDLINE — только размах, без симметрии
        jointRec('LUMBAR_L4_L5', dof, 'MIDLINE', 175),
        // только LEFT у парного сустава — строка размаха без симметрии
        jointRec('HIP', dof, 'LEFT', 160),
      ]),
    ];

    const summary = summarizeFullBodyKinematics(frames);
    expect(summary.frameCount).toBe(4);
    expect(summary.jointDofCount).toBe(3);
    expect(summary.joints.map((j) => `${j.joint}.${j.dof}.${j.side}`)).toEqual([
      'LUMBAR_L4_L5.flexion_extension.MIDLINE',
      'HIP.flexion_extension.LEFT',
      'KNEE.flexion_extension.LEFT',
      'KNEE.flexion_extension.RIGHT',
    ]);

    const kneeL = summary.joints.find((j) => j.joint === 'KNEE' && j.side === 'LEFT')!;
    expect(kneeL).toEqual({
      joint: 'KNEE',
      dof,
      side: 'LEFT',
      minDeg: 10,
      maxDeg: 100,
      rangeDeg: 90,
      peakPhasePct: 50,
      frameCount: 4,
    });
    const kneeR = summary.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')!;
    expect(kneeR).toEqual({
      joint: 'KNEE',
      dof,
      side: 'RIGHT',
      minDeg: 20,
      maxDeg: 90,
      rangeDeg: 70,
      peakPhasePct: 50,
      frameCount: 4,
    });
    const lumbar = summary.joints.find((j) => j.joint === 'LUMBAR_L4_L5')!;
    expect(lumbar).toEqual({
      joint: 'LUMBAR_L4_L5',
      dof,
      side: 'MIDLINE',
      minDeg: 175,
      maxDeg: 175,
      rangeDeg: 0,
      peakPhasePct: 0,
      frameCount: 1,
    });
    const hipL = summary.joints.find((j) => j.joint === 'HIP')!;
    expect(hipL).toEqual({
      joint: 'HIP',
      dof,
      side: 'LEFT',
      minDeg: 160,
      maxDeg: 160,
      rangeDeg: 0,
      peakPhasePct: 0,
      frameCount: 1,
    });

    // Симметрия: только KNEE (есть и LEFT, и RIGHT на одних фазах); MIDLINE и LEFT-only не дают строк.
    // |Δ| по фазам: 0→10, 50→10, 70→20, 100→10 ⇒ среднее 12.5, максимум 20.
    expect(summary.symmetry).toEqual([
      { joint: 'KNEE', dof, pairedFrames: 4, meanAbsDiffDeg: 12.5, maxAbsDiffDeg: 20 },
    ]);
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('битые записи/нечисловые angleDeg не бросают: округление до 1 знака, −0→0, вход не мутируется', () => {
    const dof = 'flexion_extension';
    const frames = [
      { phasePct: 100, joints: 'not-an-array' },
      {
        phasePct: 50,
        joints: [
          null,
          42,
          'joint',
          jointRec('KNEE', dof, 'LEFT', 40.06),
          jointRec('KNEE', dof, 'RIGHT', 10.04),
          jointRec('KNEE', dof, 'RIGHT', 999),
        ],
      },
      { phasePct: Number.NaN, joints: [jointRec('KNEE', dof, 'LEFT', 1000)] },
      {
        phasePct: 0,
        joints: [
          { joint: 'KNEE', dof, side: 'LEFT', angleDeg: Number.NaN, specified: true },
          { joint: 'KNEE', dof, side: 'LEFT', angleDeg: Infinity, specified: true },
          { joint: 'KNEE', dof, side: 'LEFT', angleDeg: '30', specified: true },
          { joint: 'KNEE', dof, side: 'LEFT', angleDeg: 30.04, specified: false },
          { joint: 'KNEE', dof, side: 'LEFT', angleDeg: 30.04 },
          { joint: 'KNEE', dof, side: 'LEFT', angleDeg: 30.04, specified: true },
          { joint: '', dof, side: 'LEFT', angleDeg: 20, specified: true },
          { joint: 'KNEE', dof: '', side: 'LEFT', angleDeg: 20, specified: true },
          { joint: 'KNEE', dof, side: 'UP', angleDeg: 20, specified: true },
        ],
      },
      {
        phasePct: 75,
        joints: [{ joint: 'KNEE', dof, side: 'RIGHT', angleDeg: -0.04, specified: true }],
      },
    ] as unknown as FullBodyFrame[];
    const snapshot = JSON.stringify(frames);

    const summary = summarizeFullBodyKinematics(frames);
    expect(summary.frameCount).toBe(4); // фазы 0, 50, 75, 100 (кадр с NaN-фазой отброшен)
    expect(summary.jointDofCount).toBe(1);
    expect(summary.joints.map((j) => [j.joint, j.dof, j.side])).toEqual([
      ['KNEE', dof, 'LEFT'],
      ['KNEE', dof, 'RIGHT'],
    ]);
    expect(summary.joints[0]).toEqual({
      joint: 'KNEE',
      dof,
      side: 'LEFT',
      minDeg: 30,
      maxDeg: 40.1,
      rangeDeg: 10.1,
      peakPhasePct: 50,
      frameCount: 2,
    });
    const right = summary.joints[1];
    expect(right.minDeg).toBe(0);
    expect(Object.is(right.minDeg, 0)).toBe(true);
    expect(right.maxDeg).toBe(10);
    expect(right.rangeDeg).toBe(10);
    expect(right.peakPhasePct).toBe(50);
    expect(right.frameCount).toBe(2);
    expect(summary.symmetry).toEqual([{ joint: 'KNEE', dof, pairedFrames: 1, meanAbsDiffDeg: 30, maxAbsDiffDeg: 30 }]);
    expect(
      summary.joints.every((j) => !Object.is(j.minDeg, -0) && !Object.is(j.maxDeg, -0) && !Object.is(j.rangeDeg, -0)),
    ).toBe(true);
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
    // Входной массив не мутируется.
    expect(JSON.stringify(frames)).toBe(snapshot);

    // Не-массив и мусор на верхнем уровне не бросают.
    for (const bad of [undefined, null, 42, 'frames', true, { frames: [] }]) {
      const res = summarizeFullBodyKinematics(bad as unknown as readonly FullBodyFrame[]);
      expect(res.joints).toEqual([]);
      expect(res.symmetry).toEqual([]);
      expect(res.jointDofCount).toBe(0);
      expect(res.frameCount).toBe(0);
      expect(res.noteRu).toMatch(/не диагноз/);
      expect(collectNumbers(res).every((n) => Number.isFinite(n))).toBe(true);
    }
  });

  it('экстремальные углы (|angle| > 3600°) — битые данные: нет Infinity и ложного 0 в размахе/симметрии', () => {
    const dof = 'flexion_extension';
    const frames = [
      { phasePct: 0, joints: [jointRec('KNEE', dof, 'LEFT', 1e308), jointRec('KNEE', dof, 'RIGHT', -1e308)] },
      { phasePct: 50, joints: [jointRec('KNEE', dof, 'LEFT', 3600), jointRec('KNEE', dof, 'RIGHT', -3600)] },
      {
        phasePct: 100,
        joints: [jointRec('KNEE', dof, 'LEFT', 3600.1), jointRec('KNEE', dof, 'RIGHT', -3600.1)],
      },
    ] as unknown as FullBodyFrame[];

    const summary = summarizeFullBodyKinematics(frames);
    expect(summary.frameCount).toBe(3);
    // Валидна только фаза 50: ±3600° — предел; 1e308 и 3600.1° отброшены как битые.
    expect(summary.joints.map((j) => [j.side, j.minDeg, j.maxDeg, j.rangeDeg, j.frameCount])).toEqual([
      ['LEFT', 3600, 3600, 0, 1],
      ['RIGHT', -3600, -3600, 0, 1],
    ]);
    expect(summary.symmetry).toEqual([
      { joint: 'KNEE', dof, pairedFrames: 1, meanAbsDiffDeg: 7200, maxAbsDiffDeg: 7200 },
    ]);
    expect(collectNumbers(summary).every((n) => Number.isFinite(n))).toBe(true);
  });
});

describe('side-кривые (асимметричные LEFT/RIGHT) в FullBodyMotionSpec', () => {
  function asymmetricSpec(): FullBodyMotionSpec {
    const spec = buildSpec();
    spec.joints = spec.joints.filter((j) => j.joint !== 'KNEE');
    spec.joints.push(
      {
        joint: 'KNEE',
        dof: 'flexion_extension',
        minDeg: 40,
        maxDeg: 180,
        requiresEngineExtension: false,
        side: 'LEFT',
        curve: { startDeg: 170, bottomDeg: 120, endDeg: 170 },
      },
      {
        joint: 'KNEE',
        dof: 'flexion_extension',
        minDeg: 40,
        maxDeg: 180,
        requiresEngineExtension: false,
        side: 'RIGHT',
        curve: { startDeg: 170, bottomDeg: 70, endDeg: 170 },
      },
    );
    return spec;
  }

  it('валидатор принимает side-кривые парных суставов, симуляция даёт разные углы LEFT/RIGHT', () => {
    const spec = asymmetricSpec();
    const v = validateFullBodyMotionSpec(spec);
    expect(v.errors).toEqual([]);
    expect(v.valid).toBe(true);

    const frame = simulateFullBodyMotion(spec, 50);
    const kneeL = frame.joints.find((j) => j.joint === 'KNEE' && j.side === 'LEFT');
    const kneeR = frame.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT');
    expect(kneeL?.specified).toBe(true);
    expect(kneeR?.specified).toBe(true);
    expect(kneeL?.angleDeg).toBe(120);
    expect(kneeR?.angleDeg).toBe(70);
    // Разная ротация колена → разные позиции голеностопа LEFT/RIGHT; все 35 суставов в кадре.
    const ankleL = frame.joints.find((j) => j.joint === 'ANKLE' && j.side === 'LEFT')!;
    const ankleR = frame.joints.find((j) => j.joint === 'ANKLE' && j.side === 'RIGHT')!;
    const posDiff = Math.hypot(
      ankleL.position.x - ankleR.position.x,
      ankleL.position.y - ankleR.position.y,
      ankleL.position.z - ankleR.position.z,
    );
    expect(posDiff).toBeGreaterThan(0.01);
    expect(new Set(frame.joints.map((j) => j.joint)).size).toBe(35);
    expect(collectNumbers(frame).every((n) => Number.isFinite(n))).toBe(true);
  });

  it('side-кривая перекрывает general только для своей стороны', () => {
    const spec = buildSpec(); // general KNEE: 170 → 110 → 170
    spec.joints.push({
      joint: 'KNEE',
      dof: 'flexion_extension',
      minDeg: 40,
      maxDeg: 180,
      requiresEngineExtension: false,
      side: 'RIGHT',
      curve: { startDeg: 170, bottomDeg: 60, endDeg: 170 },
    });
    const v = validateFullBodyMotionSpec(spec);
    expect(v.errors).toEqual([]);
    const frame = simulateFullBodyMotion(spec, 50);
    const kneeL = frame.joints.find((j) => j.joint === 'KNEE' && j.side === 'LEFT')!;
    const kneeR = frame.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')!;
    expect(kneeL.angleDeg).toBe(110);
    expect(kneeR.angleDeg).toBe(60);
    // На старте обе стороны совпадают с general (170).
    const start = simulateFullBodyMotion(spec, 0);
    expect(start.joints.find((j) => j.joint === 'KNEE' && j.side === 'LEFT')?.angleDeg).toBe(170);
    expect(start.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')?.angleDeg).toBe(170);
  });

  it('side только для LEFT: RIGHT остаётся specified:false, 35 уникальных суставов сохранены', () => {
    const spec = buildSpec();
    spec.joints = spec.joints.filter((j) => j.joint !== 'KNEE');
    spec.joints.push({
      joint: 'KNEE',
      dof: 'flexion_extension',
      minDeg: 40,
      maxDeg: 180,
      requiresEngineExtension: false,
      side: 'LEFT',
      curve: { startDeg: 170, bottomDeg: 95, endDeg: 170 },
    });
    expect(validateFullBodyMotionSpec(spec).valid).toBe(true);
    const frame = simulateFullBodyMotion(spec, 50);
    const kneeL = frame.joints.find((j) => j.joint === 'KNEE' && j.side === 'LEFT')!;
    const kneeR = frame.joints.find((j) => j.joint === 'KNEE' && j.side === 'RIGHT')!;
    expect(kneeL.specified).toBe(true);
    expect(kneeL.angleDeg).toBe(95);
    expect(kneeR.specified).toBe(false);
    expect(kneeR.angleDeg).toBe(0);
    expect(new Set(frame.joints.map((j) => j.joint)).size).toBe(35);
  });

  it('side-кривая на не-основном DOF: отсутствующая сторона получает specified:false с тем же DOF', () => {
    const spec = buildSpec();
    spec.engineExtensions = {
      ...(spec.engineExtensions ?? {}),
      dofs: [...(spec.engineExtensions?.dofs ?? []), 'WRIST.radial_ulnar_deviation'],
    };
    spec.joints.push({
      joint: 'WRIST',
      dof: 'radial_ulnar_deviation',
      side: 'LEFT',
      minDeg: -30,
      maxDeg: 30,
      requiresEngineExtension: true,
      curve: {
        keys: [
          { phasePct: 0, deg: 0 },
          { phasePct: 50, deg: 20 },
          { phasePct: 100, deg: 0 },
        ],
      },
    });
    expect(validateFullBodyMotionSpec(spec).errors).toEqual([]);
    const frame = simulateFullBodyMotion(spec, 50);
    const devL = frame.joints.find(
      (j) => j.joint === 'WRIST' && j.side === 'LEFT' && j.dof === 'radial_ulnar_deviation',
    );
    const devR = frame.joints.find(
      (j) => j.joint === 'WRIST' && j.side === 'RIGHT' && j.dof === 'radial_ulnar_deviation',
    );
    expect(devL?.specified).toBe(true);
    expect(devL?.angleDeg).toBe(20);
    expect(devR?.specified).toBe(false);
    expect(devR?.angleDeg).toBe(0);
    // general-кривая flexion_extension остаётся указанной для обеих сторон.
    expect(
      frame.joints.find((j) => j.joint === 'WRIST' && j.side === 'LEFT' && j.dof === 'flexion_extension')?.specified,
    ).toBe(true);
    expect(
      frame.joints.find((j) => j.joint === 'WRIST' && j.side === 'RIGHT' && j.dof === 'flexion_extension')?.specified,
    ).toBe(true);
    expect(new Set(frame.joints.map((j) => j.joint)).size).toBe(35);
  });

  it('валидатор ловит неверное значение side и side у срединного сустава', () => {
    const bad = buildSpec() as unknown as { joints: Array<Record<string, unknown>> };
    bad.joints.push({
      joint: 'ELBOW',
      dof: 'flexion_extension',
      side: 'MIDDLE',
      requiresEngineExtension: false,
      curve: { startDeg: 120, bottomDeg: 90, endDeg: 120 },
    });
    bad.joints.push({
      joint: 'THORACIC_SPINE',
      dof: 'axial_rotation',
      side: 'LEFT',
      requiresEngineExtension: true,
      curve: {
        keys: [
          { phasePct: 0, deg: 0 },
          { phasePct: 100, deg: 22 },
        ],
      },
    });
    const res = validateFullBodyMotionSpec(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('ELBOW.side'))).toBe(true);
    expect(res.errors.some((e) => e.includes('THORACIC_SPINE.side'))).toBe(true);
  });
});

describe('EN-поля кадра и спецификации (labelEn / sourceTextEn / assumptionsEn / limitationsEn)', () => {
  it('без EN-полей: phaseLabelEn падает на labelRu, modelNoteEn — EN-шаблон без кириллицы; RU-поля не меняются', () => {
    const frame = simulateFullBodyMotion(spec, 50);
    expect(frame.phaseLabel).toBe('Пик');
    expect(frame.phaseLabelEn).toBe('Пик');
    expect(frame.modelNote).toMatch(/нормированная модельная оценка/);
    expect(frame.modelNote).toMatch(/PULL/);
    expect(frame.modelNoteEn).toMatch(/normalized model estimate/);
    expect(frame.modelNoteEn).toMatch(/PULL/);
    expect(frame.modelNoteEn).not.toMatch(/[А-Яа-яЁё]/);
    expect(spec.sourceTextEn).toBeUndefined();
    expect(spec.assumptionsEn).toBeUndefined();
    expect(spec.limitationsEn).toBeUndefined();
  });

  it('labelEn фаз выбирается по фазе с точностью до границ; RU phaseLabel остаётся labelRu', () => {
    const enLabels: Record<string, string> = {
      Стойка: 'Stance',
      Разгон: 'Drive',
      Пик: 'Peak',
      Возврат: 'Return',
    };
    const enSpec: FullBodyMotionSpec = {
      ...spec,
      phases: spec.phases.map((p) => ({ ...p, labelEn: enLabels[p.labelRu] ?? p.labelRu })),
    };
    expect(simulateFullBodyMotion(enSpec, 0).phaseLabelEn).toBe('Stance');
    expect(simulateFullBodyMotion(enSpec, 24.9).phaseLabelEn).toBe('Stance');
    expect(simulateFullBodyMotion(enSpec, 25).phaseLabelEn).toBe('Drive');
    expect(simulateFullBodyMotion(enSpec, 50).phaseLabelEn).toBe('Peak');
    expect(simulateFullBodyMotion(enSpec, 99).phaseLabelEn).toBe('Peak');
    expect(simulateFullBodyMotion(enSpec, 100).phaseLabelEn).toBe('Return');
    // RU-подпись кадра не зависит от labelEn.
    expect(simulateFullBodyMotion(enSpec, 50).phaseLabel).toBe('Пик');
    // Пустой labelEn → честный RU-fallback.
    const emptyEnSpec: FullBodyMotionSpec = {
      ...spec,
      phases: spec.phases.map((p, i) => (i === 2 ? { ...p, labelEn: '   ' } : p)),
    };
    expect(simulateFullBodyMotion(emptyEnSpec, 50).phaseLabelEn).toBe('Пик');
  });

  it('все спеки motion-sim: labelEn у каждой фазы, sourceTextEn/assumptionsEn/limitationsEn той же длины без кириллицы', () => {
    const dir = join(process.cwd(), 'src/data/biomechanics/motion-sim');
    const files = readdirSync(dir).filter((name) => name.endsWith('.spec.json'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const file of files) {
      const s = JSON.parse(readFileSync(join(dir, file), 'utf8')) as FullBodyMotionSpec;
      expect(Array.isArray(s.phases) && s.phases.length >= 2, `${file}: phases`).toBe(true);
      for (const p of s.phases) {
        const labelEn = p.labelEn ?? '';
        expect(typeof p.labelEn, `${file} ${p.id ?? p.labelRu}: labelEn строка`).toBe('string');
        expect(labelEn.trim().length, `${file} ${p.id ?? p.labelRu}: labelEn непустой`).toBeGreaterThan(0);
        expect(labelEn, `${file} ${p.id ?? p.labelRu}: labelEn без кириллицы`).not.toMatch(/[А-Яа-яЁё]/);
        expect(p.labelRu.trim().length, `${file} ${p.id ?? p.labelRu}: labelRu на месте`).toBeGreaterThan(0);
      }
      const sourceTextEn = s.sourceTextEn ?? '';
      expect(typeof s.sourceTextEn, `${file}: sourceTextEn строка`).toBe('string');
      expect(sourceTextEn.trim().length, `${file}: sourceTextEn непустой`).toBeGreaterThan(0);
      expect(sourceTextEn, `${file}: sourceTextEn без кириллицы`).not.toMatch(/[А-Яа-яЁё]/);

      const ruAssumptions = s.assumptions ?? [];
      const enAssumptions = s.assumptionsEn ?? [];
      expect(ruAssumptions.length, `${file}: assumptions`).toBeGreaterThan(0);
      expect(Array.isArray(s.assumptionsEn), `${file}: assumptionsEn массив`).toBe(true);
      expect(enAssumptions.length, `${file}: assumptionsEn длина = assumptions`).toBe(ruAssumptions.length);
      enAssumptions.forEach((line, i) => {
        expect(typeof line, `${file}: assumptionsEn[${i}] строка`).toBe('string');
        expect(line.trim().length, `${file}: assumptionsEn[${i}] непустой`).toBeGreaterThan(0);
        expect(line, `${file}: assumptionsEn[${i}] без кириллицы`).not.toMatch(/[А-Яа-яЁё]/);
      });

      const ruLimitations = s.limitations ?? [];
      const enLimitations = s.limitationsEn ?? [];
      expect(ruLimitations.length, `${file}: limitations`).toBeGreaterThan(0);
      expect(Array.isArray(s.limitationsEn), `${file}: limitationsEn массив`).toBe(true);
      expect(enLimitations.length, `${file}: limitationsEn длина = limitations`).toBe(ruLimitations.length);
      enLimitations.forEach((line, i) => {
        expect(typeof line, `${file}: limitationsEn[${i}] строка`).toBe('string');
        expect(line.trim().length, `${file}: limitationsEn[${i}] непустой`).toBeGreaterThan(0);
        expect(line, `${file}: limitationsEn[${i}] без кириллицы`).not.toMatch(/[А-Яа-яЁё]/);
      });
    }
  });

  it('Wave 3: getFullBodyOpenSimWeight подмешивает верифицированные PCSA/Fmax OpenSim в proposed-пучки', () => {
    const oblique = getFullBodyOpenSimWeight('external_oblique');
    expect(oblique.sourced).toBe(true);
    expect(oblique.weight).toBeGreaterThanOrEqual(0.78);
    expect(oblique.weight).toBeLessThanOrEqual(1.0);
    expect(oblique.pcsaCm2 !== null || oblique.fmaxN !== null).toBe(true);
    expect(oblique.sourceRef).toBeTruthy();

    const missing = getFullBodyOpenSimWeight('definitely_unknown_bundle');
    expect(missing).toEqual({ weight: 0.9, sourced: false, pcsaCm2: null, fmaxN: null, sourceRef: null });

    // Детерминизм и корректный диапазон [0..1] на полном кадре.
    const frame = simulateFullBodyMotion(spec, 50);
    const obFrame = frame.muscles.find((m) => m.bundleId === 'external_oblique');
    expect(obFrame?.activationNorm).toBeGreaterThan(0);
    expect(obFrame?.activationNorm).toBeLessThanOrEqual(1);
    expect(obFrame?.tensionNorm).toBeGreaterThanOrEqual(0);
    expect(obFrame?.tensionNorm).toBeLessThanOrEqual(obFrame?.activationNorm ?? 0);
  });
});
