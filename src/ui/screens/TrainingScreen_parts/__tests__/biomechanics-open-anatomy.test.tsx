import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { FullBodyFrame } from '../../../../engines/biomechanics/full-body';
import rawMuscles from '../../../../data/biomechanics/full-body-muscles.json';
import {
  ANATOMY_CATEGORY_LABELS_EN,
  ANATOMY_CATEGORY_LABELS_RU,
  ANATOMY_GROUP_TO_KEYS,
  ANATOMY_LABELS_EN,
  ANATOMY_LABELS_RU,
  ANATOMY_MUSCLE_KEYS,
  ANATOMY_SYSTEM_LABELS_EN,
  ANATOMY_SYSTEM_LABELS_RU,
  FULL_BODY_BUNDLE_IDS,
  OPEN_ANATOMY_ATTRIBUTION_EN,
  OPEN_ANATOMY_ATTRIBUTION_RU,
  OPEN_ANATOMY_BUNDLE_COVERAGE,
  OPEN_ANATOMY_BY_KEY,
  OPEN_ANATOMY_CATALOG,
  OPEN_ANATOMY_DISCLAIMER_EN,
  OPEN_ANATOMY_STATS,
  activationByAnatomyKey,
  anatomyCategoryEn,
  anatomyCategoryRu,
  anatomyColor,
  anatomyKeysForGroupId,
  anatomyLabelEn,
  anatomyLabelRu,
  anatomyStructure,
  anatomySystemEn,
  anatomySystemOf,
  anatomySystemRu,
  bundleIdsForAnatomyKey,
  bundleIdsForGroupId,
  comToOpenAnatomyPosition,
  groupIdForBundleId,
  groupIdsForAnatomyKey,
  representativeBundleIdForAnatomyKey,
  selectedAnatomyKeys,
} from '../../../../data/biomechanics/open-anatomy-map';
import { BiomechanicsOpenAnatomy3D } from '../BiomechanicsOpenAnatomy3D';
import { BiomechanicsAnatomyPanel } from '../BiomechanicsAnatomyPanel';
import { BiomechanicsLabHub } from '../BiomechanicsLabHub';
import { setLocale } from '../../../../data/interactions-labels';

const CYRILLIC_RE = /[А-Яа-яЁё]/;

// В jsdom нет WebGL: 3D-сцена open-anatomy обязана деградировать в честный fallback (без примитивов и внешних URL).
vi.mock('three', async () => {
  const actual = await vi.importActual<any>('three');
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        throw new Error('WebGL unavailable in jsdom');
      }
    },
  };
});

describe('open-anatomy-map — каталог, русские подписи и маппинг на 107 пучков', () => {
  it('держит 147 структур каталога, 41 мышечную группу и русские подписи без внешних URL', () => {
    expect(OPEN_ANATOMY_CATALOG.length).toBe(147);
    expect(OPEN_ANATOMY_STATS.structures).toBe(147);
    expect(ANATOMY_MUSCLE_KEYS.length).toBe(41);
    expect(OPEN_ANATOMY_STATS.muscles).toBe(41);
    expect(OPEN_ANATOMY_STATS.joints).toBe(12);
    // 24 группы с мешами (28 групп движка − mastication/deep_hip_rotators/hip − пустой shoulder).
    expect(OPEN_ANATOMY_STATS.mappedGroups).toBe(24);
    expect(OPEN_ANATOMY_STATS.bundleCount).toBe(107);
    expect(ANATOMY_SYSTEM_LABELS_RU.muscles).toBe('Мышцы');
    expect(ANATOMY_SYSTEM_LABELS_RU.skeleton).toBe('Скелет');
    expect(ANATOMY_SYSTEM_LABELS_RU.organs).toBe('Органы');
    expect(Object.keys(ANATOMY_SYSTEM_LABELS_RU).sort()).toEqual([
      'joints',
      'muscles',
      'nerves',
      'organs',
      'skeleton',
      'skin',
      'vessels',
    ]);
    // Русские подписи категорий: каждая категория каталога переведена (без английских хвостов).
    expect(ANATOMY_CATEGORY_LABELS_RU.Musculoskeletal).toBe('Опорно-двигательный аппарат');
    expect(anatomyCategoryRu('Musculoskeletal')).toBe('Опорно-двигательный аппарат');
    expect(anatomyCategoryRu('Respiratory')).toBe('Дыхательная система');
    expect(anatomyCategoryRu('Renal / Urinary')).toBe('Мочевыделительная система');
    expect(anatomyCategoryRu('Unknown category')).toBe('Unknown category');
    for (const s of OPEN_ANATOMY_CATALOG) {
      expect(anatomySystemRu(s.system)).not.toBe(s.system);
      expect(anatomySystemRu(s.system)).toMatch(/[А-Яа-яЁё]/);
      expect(anatomyCategoryRu(s.category)).not.toBe(s.category);
      expect(anatomyCategoryRu(s.category)).toMatch(/[А-Яа-яЁё]/);
    }

    for (const key of ANATOMY_MUSCLE_KEYS) {
      const label = anatomyLabelRu(key);
      expect(label).not.toBe(key);
      expect(ANATOMY_LABELS_RU[key]).toBe(label);
      expect(OPEN_ANATOMY_BY_KEY[key].system).toBe('muscles');
      expect(groupIdsForAnatomyKey(key).length).toBeGreaterThan(0);
    }

    expect(anatomyLabelRu('quadriceps_l')).toContain('Квадрицепс');
    expect(anatomyLabelRu('quadriceps_l')).toContain('левый');
    expect(anatomyLabelRu('quadriceps_r')).toContain('правый');
    expect(anatomyLabelRu('gluteal_l')).toContain('Ягодичные');
    expect(anatomyLabelRu('chest_muscles_l')).toContain('Грудные');
    expect(anatomyLabelRu('upper_arm_muscles_r')).toContain('бицепс');
    expect(anatomyLabelRu('abdominal_muscles')).toBe('Мышцы живота');
    expect(anatomyLabelRu('pelvic_floor')).toBe('Мышцы тазового дна');
    expect(anatomyLabelRu('diaphragm')).toBe('Диафрагма');
    expect(anatomySystemRu('skeleton')).toBe('Скелет');
    expect(anatomySystemRu('vessels')).toBe('Сосуды');

    expect(OPEN_ANATOMY_ATTRIBUTION_RU).toBe('3D-анатомическая модель (локальные ассеты, офлайн)');
    expect(OPEN_ANATOMY_ATTRIBUTION_RU).not.toMatch(/https?:\/\//);
    expect(OPEN_ANATOMY_ATTRIBUTION_RU).not.toMatch(
      /Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY/i,
    );
  });

  it('держит EN-словари и функции: 41 подпись, 7 систем, 12 категорий, prototype/unknown — безопасный fallback', () => {
    expect(Object.keys(ANATOMY_SYSTEM_LABELS_EN).sort()).toEqual([
      'joints',
      'muscles',
      'nerves',
      'organs',
      'skeleton',
      'skin',
      'vessels',
    ]);
    expect(ANATOMY_SYSTEM_LABELS_EN.muscles).toBe('Muscles');
    expect(ANATOMY_SYSTEM_LABELS_EN.joints).toBe('Joints (catalog anchors)');
    expect(anatomySystemEn('skeleton')).toBe('Skeleton');
    expect(anatomySystemEn('vessels')).toBe('Vessels');
    expect(anatomySystemEn('unknown_system')).toBe('unknown_system');
    expect(anatomySystemEn('toString')).toBe('toString');

    expect(Object.keys(ANATOMY_CATEGORY_LABELS_EN).length).toBe(12);
    for (const category of Object.keys(ANATOMY_CATEGORY_LABELS_EN)) {
      expect(ANATOMY_CATEGORY_LABELS_EN[category], category).not.toMatch(CYRILLIC_RE);
      expect(anatomyCategoryEn(category)).toBe(category);
    }
    expect(anatomyCategoryEn('Unknown category')).toBe('Unknown category');
    expect(anatomyCategoryEn('constructor')).toBe('constructor');

    expect(Object.keys(ANATOMY_LABELS_EN).length).toBe(41);
    for (const key of ANATOMY_MUSCLE_KEYS) {
      const label = anatomyLabelEn(key);
      expect(label, key).toBe(ANATOMY_LABELS_EN[key]);
      expect(label.trim().length, key).toBeGreaterThan(0);
      expect(label, key).not.toBe(key);
      expect(label, key).not.toMatch(CYRILLIC_RE);
    }
    expect(anatomyLabelEn('quadriceps_l')).toContain('Quadriceps');
    expect(anatomyLabelEn('abdominal_muscles')).toBe('Abdominal Wall Muscles');

    for (const s of OPEN_ANATOMY_CATALOG) {
      const systemEn = anatomySystemEn(s.system);
      expect(systemEn, s.system).not.toBe(s.system);
      expect(systemEn, s.system).not.toMatch(CYRILLIC_RE);
      expect(anatomyCategoryEn(s.category), s.category).not.toMatch(CYRILLIC_RE);
    }

    // Fallback: для структур вне 41 группы — метка каталога, для неизвестного/служебного ключа — сам ключ.
    expect(anatomyLabelEn('humerus_r')).toBe(OPEN_ANATOMY_BY_KEY.humerus_r.label);
    expect(anatomyLabelEn('unknown_key')).toBe('unknown_key');
    for (const bad of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(anatomyLabelEn(bad), bad).toBe(bad);
      expect(anatomySystemEn(bad), bad).toBe(bad);
      expect(anatomyCategoryEn(bad), bad).toBe(bad);
      expect(anatomyLabelRu(bad), bad).toBe(bad);
      expect(anatomySystemRu(bad), bad).toBe(bad);
      expect(anatomyCategoryRu(bad), bad).toBe(bad);
    }

    expect(OPEN_ANATOMY_ATTRIBUTION_EN).toBe('3D anatomical model (local assets, offline)');
    for (const text of [OPEN_ANATOMY_ATTRIBUTION_EN, OPEN_ANATOMY_DISCLAIMER_EN]) {
      expect(text).not.toMatch(CYRILLIC_RE);
      expect(text).not.toMatch(/https?:\/\//);
      expect(text).not.toMatch(/Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY/i);
    }
    expect(OPEN_ANATOMY_DISCLAIMER_EN).toMatch(/not a diagnosis/);
  });

  it('мапит groupId движка ↔ ключи open-anatomy и честно оставляет непокрытые группы пустыми', () => {
    expect(FULL_BODY_BUNDLE_IDS.length).toBe(107);
    expect(anatomyKeysForGroupId('quadriceps')).toEqual(['quadriceps_l', 'quadriceps_r']);
    expect(anatomyKeysForGroupId('glutes')).toEqual(['gluteal_l', 'gluteal_r']);
    expect(anatomyKeysForGroupId('chest')).toEqual(['chest_muscles_l', 'chest_muscles_r']);
    expect(anatomyKeysForGroupId('deltoids')).toEqual(['deltoid_l', 'deltoid_r']);
    // shoulder = teres_major/coracobrachialis (не дельты): отдельного меша в 41 группе нет → пусто.
    expect(anatomyKeysForGroupId('shoulder')).toEqual([]);
    expect(anatomyKeysForGroupId('biceps')).toEqual(['upper_arm_muscles_l', 'upper_arm_muscles_r']);
    expect(anatomyKeysForGroupId('triceps')).toEqual(['upper_arm_muscles_l', 'upper_arm_muscles_r']);
    expect(anatomyKeysForGroupId('shoulder_girdle')).toEqual(['shoulder_muscles_l', 'shoulder_muscles_r']);
    expect(anatomyKeysForGroupId('forearm')).toEqual(['forearm_muscles_l', 'forearm_muscles_r']);
    expect(anatomyKeysForGroupId('hand_intrinsic')).toEqual(['hand_muscles_l', 'hand_muscles_r']);
    expect(anatomyKeysForGroupId('thorax')).toEqual(['intercostals_l', 'intercostals_r', 'diaphragm']);
    expect(anatomyKeysForGroupId('abdominals')).toEqual(['abdominal_muscles']);
    expect(anatomyKeysForGroupId('hip_flexors')).toEqual(['iliopsoas_l', 'iliopsoas_r']);
    expect(anatomyKeysForGroupId('pelvic_floor')).toEqual(['pelvic_floor']);
    expect(anatomyKeysForGroupId('lower_leg')).toEqual(['shin_muscles_l', 'shin_muscles_r']);
    expect(anatomyKeysForGroupId('foot_intrinsic')).toEqual(['foot_muscles_l', 'foot_muscles_r']);

    // Группы без отдельного меша в списке 41 мышцы — пустой маппинг (не выдумываем).
    expect(anatomyKeysForGroupId('mastication')).toEqual([]);
    expect(anatomyKeysForGroupId('deep_hip_rotators')).toEqual([]);
    expect(anatomyKeysForGroupId('hip')).toEqual([]);
    expect(anatomyKeysForGroupId('unknown_group')).toEqual([]);
    expect(anatomyKeysForGroupId(null)).toEqual([]);

    expect(groupIdsForAnatomyKey('quadriceps_l')).toEqual(['quadriceps']);
    expect(groupIdsForAnatomyKey('back_muscles_l')).toEqual(['spinal_erectors', 'lats', 'deep_spine']);
    expect(groupIdsForAnatomyKey('diaphragm')).toEqual(['thorax']);
    expect(groupIdsForAnatomyKey('not_a_key')).toEqual([]);

    expect(groupIdForBundleId('rectus_femoris')).toBe('quadriceps');
    expect(groupIdForBundleId('masseter')).toBe('mastication');
    expect(groupIdForBundleId('unknown_bundle')).toBeNull();
    expect(groupIdForBundleId(null)).toBeNull();

    expect(Object.keys(ANATOMY_GROUP_TO_KEYS).length).toBe(25);

    // Дельты: ключи дельтовидных относятся только к группе deltoids (не к shoulder),
    // представитель-пучок — дельтовый, а не teres_major/coracobrachialis.
    expect(groupIdsForAnatomyKey('deltoid_l')).toEqual(['deltoids']);
    expect(groupIdsForAnatomyKey('deltoid_r')).toEqual(['deltoids']);
    expect(groupIdsForAnatomyKey('deltoid_l')).not.toContain('shoulder');
    const deltoidRep = representativeBundleIdForAnatomyKey('deltoid_l');
    expect(deltoidRep).toBe('deltoideus_anterior');
    expect(groupIdForBundleId(deltoidRep)).toBe('deltoids');
    expect(['teres_major', 'coracobrachialis']).not.toContain(deltoidRep);
    expect(representativeBundleIdForAnatomyKey('deltoid_r', ['teres_major', 'deltoideus_lateralis'])).toBe(
      'deltoideus_lateralis',
    );
    // У группы shoulder нет ключей open-anatomy: клик по дельте не выбирает пучок shoulder.
    expect(anatomyKeysForGroupId('shoulder')).toEqual([]);
    expect(OPEN_ANATOMY_STATS.mappedGroups).toBe(24);

    // Покрытие groupId: все ключи маппинга есть в full-body-muscles.json, значения — реальные мышцы каталога.
    const muscleGroups = new Set((rawMuscles as { muscles: Array<{ groupId: string }> }).muscles.map((m) => m.groupId));
    expect(muscleGroups.size).toBe(28);
    expect(ANATOMY_MUSCLE_KEYS.length).toBe(41);
    for (const [groupId, keys] of Object.entries(ANATOMY_GROUP_TO_KEYS)) {
      expect(muscleGroups.has(groupId)).toBe(true);
      for (const key of keys) expect(ANATOMY_MUSCLE_KEYS).toContain(key);
    }
    expect([...muscleGroups].filter((g) => !(g in ANATOMY_GROUP_TO_KEYS)).sort()).toEqual([
      'deep_hip_rotators',
      'hip',
      'mastication',
    ]);
  });

  it('считает покрытие 107 пучков по 41 группе open-anatomy: 92 mapped и 15 unmapped в 4 группах', () => {
    const coverage = OPEN_ANATOMY_BUNDLE_COVERAGE;
    expect(coverage.totalBundles).toBe(107);
    expect(coverage.mappedBundles).toBe(92);
    expect(coverage.unmappedBundles).toBe(15);
    expect(coverage.totalGroups).toBe(28);
    expect(coverage.mappedGroups).toBe(24);
    expect(coverage.mappedGroups).toBe(OPEN_ANATOMY_STATS.mappedGroups);
    expect(coverage.mappedBundles + coverage.unmappedBundles).toBe(coverage.totalBundles);
    expect(coverage.mappedGroups + coverage.unmappedGroups.length).toBe(coverage.totalGroups);
    expect(coverage.unmappedGroups.map((g) => g.groupId)).toEqual([
      'deep_hip_rotators',
      'hip',
      'mastication',
      'shoulder',
    ]);
    expect(coverage.unmappedGroups.map((g) => g.bundleCount)).toEqual([5, 6, 2, 2]);
    expect(coverage.unmappedGroups.reduce((sum, g) => sum + g.bundleCount, 0)).toBe(15);
    for (const g of coverage.unmappedGroups) {
      expect(g.bundleIds.length).toBe(g.bundleCount);
      expect(new Set(g.bundleIds).size).toBe(g.bundleCount);
      expect(anatomyKeysForGroupId(g.groupId)).toEqual([]);
      for (const bundleId of g.bundleIds) {
        expect(FULL_BODY_BUNDLE_IDS).toContain(bundleId);
        expect(groupIdForBundleId(bundleId)).toBe(g.groupId);
      }
    }
  });

  it('отдаёт пучки по groupId и anatomy-key в порядке каталога (все 41 ключ → 92 уникальных mapped-пучка)', () => {
    expect(bundleIdsForGroupId('quadriceps')).toEqual([
      'rectus_femoris',
      'vastus_lateralis',
      'vastus_medialis',
      'vastus_intermedius',
    ]);
    expect(bundleIdsForGroupId('shoulder')).toEqual(['teres_major', 'coracobrachialis']);
    expect(bundleIdsForGroupId('unknown')).toEqual([]);
    expect(bundleIdsForGroupId(null)).toEqual([]);
    expect(bundleIdsForGroupId(undefined)).toEqual([]);

    const quadriceps = bundleIdsForAnatomyKey('quadriceps_l');
    expect(quadriceps.length).toBe(4);
    expect(quadriceps).toContain('rectus_femoris');
    expect(quadriceps).toEqual(['rectus_femoris', 'vastus_lateralis', 'vastus_medialis', 'vastus_intermedius']);
    expect(bundleIdsForAnatomyKey('quadriceps_r')).toEqual(quadriceps);
    expect(bundleIdsForAnatomyKey('back_muscles_l').length).toBe(8);
    expect(bundleIdsForAnatomyKey('back_muscles_r')).toEqual(bundleIdsForAnatomyKey('back_muscles_l'));
    expect(bundleIdsForAnatomyKey('diaphragm')).toEqual(['intercostales', 'diaphragm']);
    expect(bundleIdsForAnatomyKey('diaphragm')).toContain('diaphragm');
    expect(bundleIdsForAnatomyKey('not_a_key')).toEqual([]);
    expect(bundleIdsForAnatomyKey(null)).toEqual([]);
    expect(bundleIdsForAnatomyKey(undefined)).toEqual([]);

    const mapped = new Set<string>();
    for (const key of ANATOMY_MUSCLE_KEYS) {
      const ids = bundleIdsForAnatomyKey(key);
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
      for (const bundleId of ids) {
        expect(FULL_BODY_BUNDLE_IDS).toContain(bundleId);
        mapped.add(bundleId);
      }
    }
    expect(mapped.size).toBe(92);
    expect(mapped.size).toBe(OPEN_ANATOMY_BUNDLE_COVERAGE.mappedBundles);
  });

  it('представитель-пучок каждого из 41 ключей входит в полный список пучков ключа', () => {
    for (const key of ANATOMY_MUSCLE_KEYS) {
      const rep = representativeBundleIdForAnatomyKey(key);
      expect(rep).toBeTruthy();
      expect(bundleIdsForAnatomyKey(key)).toContain(rep);
    }
    expect(representativeBundleIdForAnatomyKey('not_a_key')).toBeNull();
    expect(bundleIdsForAnatomyKey('not_a_key')).toEqual([]);
  });

  it('конвертирует ЦМ FullBodyFrame → open-anatomy без зеркалирования по X (правая сторона z>0 → x<0)', () => {
    // В каталоге open-anatomy левая сторона = +X (shoulder_l), правая = −X (shoulder_r), лицом к +Z.
    expect(OPEN_ANATOMY_BY_KEY.shoulder_l.anchor?.[0]).toBeGreaterThan(0);
    expect(OPEN_ANATOMY_BY_KEY.shoulder_r.anchor?.[0]).toBeLessThan(0);

    const rightCom = comToOpenAnatomyPosition({ x: 0.1, y: 1.02, z: 0.07 });
    expect(rightCom).toEqual({ x: -0.07, y: 1.02, z: 0.1 });
    expect(rightCom!.x).toBeLessThan(0); // асимметричный ЦМ вправо (z>0) → −X модели
    expect(rightCom!.z).toBe(0.1); // x вперёд → +Z модели
    expect(comToOpenAnatomyPosition({ x: 0, y: 1, z: -0.08 })!.x).toBeGreaterThan(0); // влево → +X модели
    // без -0 при z=0
    expect(Object.is(comToOpenAnatomyPosition({ x: 0.05, y: 1, z: 0 })!.x, 0)).toBe(true);
    expect(comToOpenAnatomyPosition(null)).toBeNull();
    expect(comToOpenAnatomyPosition(undefined)).toBeNull();
    expect(comToOpenAnatomyPosition({ x: Number.NaN, y: 1, z: 0 })).toBeNull();
    expect(comToOpenAnatomyPosition({ x: 0, y: Infinity, z: 0 })).toBeNull();
  });

  it('агрегирует активацию/натяжение по группам, выбирает представителя-пучок и ключи подсветки', () => {
    const frame = {
      muscles: [
        { bundleId: 'rectus_femoris', groupId: 'quadriceps', activationNorm: 0.4, tensionNorm: 0.3 },
        { bundleId: 'vastus_lateralis', groupId: 'quadriceps', activationNorm: 0.2, tensionNorm: 0.8 },
        { bundleId: 'rectus_abdominis', groupId: 'abdominals', activationNorm: 0.55, tensionNorm: 0.5 },
        { bundleId: 'masseter', groupId: 'mastication', activationNorm: 0.9, tensionNorm: 0.9 },
      ],
    } as unknown as FullBodyFrame;

    const activation = activationByAnatomyKey(frame, 'activation');
    expect(Object.keys(activation).length).toBe(41);
    expect(activation.quadriceps_l).toBeCloseTo(0.4, 5);
    expect(activation.quadriceps_r).toBeCloseTo(0.4, 5); // L/R-ключи получают одну группу
    expect(activation.abdominal_muscles).toBeCloseTo(0.55, 5);
    expect(activation.chest_muscles_l).toBe(0);
    expect(activation.diaphragm).toBe(0);

    const tension = activationByAnatomyKey(frame, 'tension');
    expect(tension.quadriceps_l).toBeCloseTo(0.8, 5);
    expect(tension.abdominal_muscles).toBeCloseTo(0.5, 5);

    const empty = activationByAnatomyKey(null);
    expect(Object.keys(empty).length).toBe(41);
    expect(Object.values(empty).every((v) => v === 0)).toBe(true);

    // Представитель: сначала заявленный пучок группы, иначе первый из 107, иначе null.
    expect(representativeBundleIdForAnatomyKey('quadriceps_l')).toBe('rectus_femoris');
    expect(
      representativeBundleIdForAnatomyKey('quadriceps_l', [
        'gluteus_maximus_superior',
        'vastus_medialis',
        'rectus_femoris',
      ]),
    ).toBe('vastus_medialis');
    expect(representativeBundleIdForAnatomyKey('abdominal_muscles')).toBe('rectus_abdominis');
    expect(representativeBundleIdForAnatomyKey('quadriceps_r', [])).toBe('rectus_femoris');
    expect(representativeBundleIdForAnatomyKey('not_a_muscle')).toBeNull();

    // Подсветка: bundleId → groupId → ключи; группа без меша → пусто; прямой ключ имеет приоритет.
    expect(selectedAnatomyKeys({ selectedBundleId: 'rectus_femoris' })).toEqual(['quadriceps_l', 'quadriceps_r']);
    expect(selectedAnatomyKeys({ selectedBundleId: 'masseter' })).toEqual([]);
    expect(selectedAnatomyKeys({ selectedBundleId: 'tensor_fasciae_latae' })).toEqual([]);
    // Дельтовые пучки подсвечивают deltoid_l/r; пучки группы shoulder (teres_major) — ничего не подсвечивают.
    expect(selectedAnatomyKeys({ selectedBundleId: 'deltoideus_anterior' })).toEqual(['deltoid_l', 'deltoid_r']);
    expect(selectedAnatomyKeys({ selectedBundleId: 'teres_major' })).toEqual([]);
    expect(selectedAnatomyKeys({ selectedBundleId: 'coracobrachialis' })).toEqual([]);
    expect(selectedAnatomyKeys({ selectedBundleId: 'rectus_femoris', selectedAnatomyKey: 'chest_muscles_l' })).toEqual([
      'chest_muscles_l',
    ]);
    expect(selectedAnatomyKeys({ selectedAnatomyKey: 'not_a_muscle' })).toEqual([]);
    expect(selectedAnatomyKeys({})).toEqual([]);
  });

  it('не смешивает группу shoulder (teres_major/coracobrachialis) с дельтовидными в Heatmap', () => {
    const shoulderOnly = {
      muscles: [
        { bundleId: 'teres_major', groupId: 'shoulder', activationNorm: 0.9, tensionNorm: 0.9 },
        { bundleId: 'coracobrachialis', groupId: 'shoulder', activationNorm: 0.7, tensionNorm: 0.7 },
      ],
    } as unknown as FullBodyFrame;
    const shoulderAct = activationByAnatomyKey(shoulderOnly, 'activation');
    expect(Object.keys(shoulderAct).length).toBe(41);
    expect(shoulderAct.deltoid_l).toBe(0);
    expect(shoulderAct.deltoid_r).toBe(0);

    const deltoidOnly = {
      muscles: [{ bundleId: 'deltoideus_lateralis', groupId: 'deltoids', activationNorm: 0.42, tensionNorm: 0.5 }],
    } as unknown as FullBodyFrame;
    const deltoidAct = activationByAnatomyKey(deltoidOnly, 'activation');
    expect(deltoidAct.deltoid_l).toBeCloseTo(0.42, 5);
    expect(deltoidAct.deltoid_r).toBeCloseTo(0.42, 5);
    expect(activationByAnatomyKey(deltoidOnly, 'tension').deltoid_l).toBeCloseTo(0.5, 5);
  });

  it('не возвращает prototype-свойства и не падает на служебных ключах (toString/constructor/__proto__)', () => {
    const badKeys = ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'];
    for (const bad of badKeys) {
      expect(anatomyKeysForGroupId(bad)).toEqual([]);
      expect(groupIdsForAnatomyKey(bad)).toEqual([]);
      expect(groupIdForBundleId(bad)).toBeNull();
      expect(bundleIdsForGroupId(bad)).toEqual([]);
      expect(bundleIdsForAnatomyKey(bad)).toEqual([]);
      expect(anatomyStructure(bad)).toBeNull();
      expect(anatomyColor(bad)).toBeNull();
      expect(anatomySystemOf(bad)).toBeNull();
      expect(anatomyLabelRu(bad)).toBe(bad);
    }
    expect(anatomyStructure(null)).toBeNull();
    expect(anatomyStructure('')).toBeNull();
    expect(anatomyColor('')).toBeNull();
    expect(anatomySystemOf(undefined)).toBeNull();
    expect(groupIdForBundleId(undefined)).toBeNull();
    expect(anatomyKeysForGroupId(null)).toEqual([]);
  });
});

describe('BiomechanicsOpenAnatomy3D — честный fallback без WebGL', () => {
  it('показывает fallback-блок, вызывает onUnavailable и не создаёт canvas/внешних URL', () => {
    const onUnavailable = vi.fn();
    const onPick = vi.fn();
    const { container, rerender } = render(
      <BiomechanicsOpenAnatomy3D sex="male" onUnavailable={onUnavailable} onPickAnatomyKey={onPick} showHeatmap />,
    );
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    expect(screen.getByTestId('open-anatomy-3d').getAttribute('data-status')).toBe('unavailable');
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(typeof onUnavailable.mock.calls[0][0]).toBe('string');
    const fallbackText = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(fallbackText).toContain('3D-АНАТОМИЯ НЕДОСТУПНА');
    expect(fallbackText).toMatch(/Качественная 3D-анатомия не загружена/);
    expect(fallbackText).not.toMatch(/Open Anatomy|BodyParts3D|HuBMAP|CC BY/i);
    expect(fallbackText).toMatch(/3D-сцена отключена/);
    expect(fallbackText).toMatch(/не подменяется примитивами/);
    expect(fallbackText).toMatch(/список мышц и карточка/);
    expect(fallbackText).not.toMatch(/упрощённый режим/);
    expect(container.querySelector('canvas')).toBeNull();
    expect(container.querySelector('[data-testid="open-anatomy-loading"]')).toBeNull();
    expect(container.querySelector('[data-testid="open-anatomy-ready"]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    expect(container.innerHTML).not.toMatch(/cylinder|capsule|огуречик/i);

    rerender(<BiomechanicsOpenAnatomy3D sex="female" onUnavailable={onUnavailable} />);
    expect(screen.getByTestId('open-anatomy-3d').getAttribute('data-sex')).toBe('female');
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it('обратная совместимость новых опциональных пропсов: fallbackText override и дефолты без пропсов прежние', () => {
    const { unmount } = render(
      <BiomechanicsOpenAnatomy3D
        sex="male"
        visibleKeys={['humerus_r', 'forearm_muscles_r']}
        highlightedAnatomyKeys={['forearm_muscles_r']}
        focusTarget={[0, 1, 0]}
        focusDistance={0.9}
        badgeTitle="Badge"
        hintText="Hint"
        fallbackText="3D-анатомия руки недоступна: {reason}"
      />,
    );
    const overridden = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(overridden).toContain('3D-анатомия руки недоступна:');
    expect(overridden).not.toContain('{reason}');
    expect(overridden).not.toContain('Качественная 3D-анатомия не загружена');
    expect(overridden).toContain('3D-АНАТОМИЯ НЕДОСТУПНА');
    unmount();

    render(<BiomechanicsOpenAnatomy3D sex="male" />);
    const defaults = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(defaults).toContain('Качественная 3D-анатомия не загружена');
    expect(defaults).toContain('3D-сцена отключена');
    expect(defaults).toContain('не подменяется примитивами');
  });
});

describe('BiomechanicsAnatomyPanel — вкладка «Анатомия · 3D»', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('рендерит пол/слои, 41 русскую мышцу, карточку, дисклеймер и атрибуцию; без select/checkbox/URL', () => {
    const { container } = render(<BiomechanicsAnatomyPanel />);
    expect(screen.getByTestId('biomech-anatomy-panel')).toBeTruthy();
    expect(screen.getByText(/АНАТОМИЯ · 3D/)).toBeTruthy();
    expect(screen.getByText('3D-анатомия')).toBeTruthy();
    // Модель статична: чип «статичная поза» (не «статистика позы»).
    expect(screen.getByText('статичная поза')).toBeTruthy();
    expect(screen.queryByText('статистика позы')).toBeNull();

    const muscleButtons = container.querySelectorAll('[data-testid^="anatomy-muscle-"]');
    expect(muscleButtons.length).toBe(41);
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toMatch(/Квадрицепс \(левый\)/);
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toMatch(/quadriceps_l/);
    expect(screen.getByTestId('anatomy-muscle-abdominal_muscles').textContent).toMatch(/Мышцы живота/);
    expect(screen.getByTestId('anatomy-muscle-diaphragm').textContent).toMatch(/Диафрагма/);
    expect(screen.getByTestId('anatomy-muscle-calf_r').textContent).toMatch(/Икроножные/);

    // Пол: по умолчанию мужская; переключение на женскую.
    const male = screen.getByTestId('anatomy-sex-male');
    const female = screen.getByTestId('anatomy-sex-female');
    expect(male.getAttribute('aria-pressed')).toBe('true');
    expect(female.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(female);
    expect(female.getAttribute('aria-pressed')).toBe('true');
    expect(male.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('open-anatomy-3d').getAttribute('data-sex')).toBe('female');
    // Смена пола сбрасывает stale-статус и пересоздаёт сцену: в jsdom снова честная «недоступна», не «загружается…».
    expect(screen.getByTestId('anatomy-model-info').textContent).toMatch(/3D-модель недоступна/);
    expect(screen.getByTestId('anatomy-model-info').textContent).not.toMatch(/загружается/);

    // Слои: кожа/скелет/мышцы включены; органы/сосуды/нервы выключены по умолчанию.
    const defaults: Array<[string, boolean]> = [
      ['skin', true],
      ['skeleton', true],
      ['muscles', true],
      ['organs', false],
      ['vessels', false],
      ['nerves', false],
    ];
    for (const [layer, on] of defaults) {
      expect(screen.getByTestId(`anatomy-layer-${layer}`).getAttribute('aria-pressed')).toBe(String(on));
    }
    fireEvent.click(screen.getByTestId('anatomy-layer-organs'));
    expect(screen.getByTestId('anatomy-layer-organs').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('anatomy-layer-vessels'));
    expect(screen.getByTestId('anatomy-layer-vessels').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('anatomy-layer-muscles'));
    expect(screen.getByTestId('anatomy-layer-muscles').getAttribute('aria-pressed')).toBe('false');

    // Ракурсы/зум/сброс не падают и синхронизируют aria-pressed/вид.
    const side = screen.getByTestId('anatomy-view-side');
    fireEvent.click(side);
    expect(side.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('open-anatomy-3d').getAttribute('data-view')).toBe('side');
    fireEvent.click(screen.getByTestId('anatomy-zoom-in'));
    fireEvent.click(screen.getByTestId('anatomy-view-reset'));
    expect(screen.getByTestId('anatomy-view-oblique').getAttribute('aria-pressed')).toBe('true');

    // Выбор мышцы из списка → карточка (русское название, система, key, группы, представитель).
    fireEvent.click(screen.getByTestId('anatomy-muscle-quadriceps_l'));
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').getAttribute('aria-pressed')).toBe('true');
    const card = screen.getByTestId('anatomy-selected-card').textContent ?? '';
    expect(card).toContain('Квадрицепс (левый)');
    expect(card).toContain('quadriceps_l');
    expect(card).toContain('Мышцы');
    expect(card).toContain('Опорно-двигательный аппарат');
    expect(card).not.toContain('Musculoskeletal');
    expect(card).toContain('quadriceps');
    expect(card).toContain('rectus_femoris');
    expect(card).toMatch(/не диагноз/);

    fireEvent.click(screen.getByTestId('anatomy-muscle-diaphragm'));
    const card2 = screen.getByTestId('anatomy-selected-card').textContent ?? '';
    expect(card2).toContain('Диафрагма');
    expect(card2).toContain('diaphragm');
    expect(card2).toContain('Дыхательная система');
    expect(card2).not.toContain('Respiratory');
    expect(card2).toContain('thorax');
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByTestId('anatomy-clear-selection'));
    expect(screen.getByTestId('anatomy-selected-card').textContent).toMatch(/Выберите мышцу/);

    // jsdom: WebGL недоступен → честный fallback внутри панели (без примитивов вместо анатомии).
    const panelFallback = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(panelFallback).toMatch(/3D-сцена отключена/);
    expect(panelFallback).toMatch(/список мышц и карточка/);
    expect(panelFallback).not.toMatch(/упрощённый режим/);
    expect(screen.getByTestId('anatomy-model-info').textContent).toMatch(/3D-модель недоступна/);
    expect(screen.getAllByText(/не подменяется примитивами/i).length).toBeGreaterThan(0);

    // Нейтральная подпись и дисклеймер — текстом, без внешних URL, названий источников и нативных контролов.
    const attr = screen.getByTestId('anatomy-attribution').textContent ?? '';
    expect(attr).toContain('3D-анатомическая модель (локальные ассеты, офлайн)');
    expect(attr).toMatch(/не диагноз/);
    expect(container.textContent ?? '').not.toMatch(
      /Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY 4\.0/i,
    );
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    expect(container.innerHTML).not.toMatch(/cylinder|capsule|огуречик/i);
  });

  it('показывает пучки движка в карточке мышцы и покрытие 92/107 без нового интерактива и URL', () => {
    const { container } = render(<BiomechanicsAnatomyPanel />);
    // До выбора мышцы блока пучков в карточке нет; покрытие видно сразу в футере.
    expect(screen.queryByTestId('anatomy-selected-bundles')).toBeNull();
    const coverage = screen.getByTestId('anatomy-bundle-coverage');
    expect(coverage.tagName).toBe('P');
    expect(coverage.className).toBe('an-attr');
    const coverageText = coverage.textContent ?? '';
    expect(coverageText).toContain('92 из 107');
    expect(coverageText).toContain('15 пучков');
    expect(coverageText).toContain('4 группах');
    for (const groupId of ['deep_hip_rotators', 'hip', 'mastication', 'shoulder']) {
      expect(coverageText).toContain(groupId);
    }
    expect(coverage.closest('button, a, [role="button"]')).toBeNull();
    expect(coverage.getAttribute('onclick')).toBeNull();

    fireEvent.click(screen.getByTestId('anatomy-muscle-quadriceps_l'));
    const card = screen.getByTestId('anatomy-selected-card');
    expect(card.textContent).toContain('Пучки движка (4)');
    const bundles = screen.getByTestId('anatomy-selected-bundles');
    expect(bundles.tagName).toBe('SPAN');
    for (const bundleId of ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis', 'vastus_intermedius']) {
      expect(bundles.textContent).toContain(bundleId);
    }
    expect(bundles.textContent).toBe('rectus_femoris, vastus_lateralis, vastus_medialis, vastus_intermedius');
    // Новые элементы — только текст/спан: кнопок и обработчиков в карточке нет.
    expect(card.querySelectorAll('button').length).toBe(0);
    expect(bundles.closest('button, a, [role="button"]')).toBeNull();

    fireEvent.click(screen.getByTestId('anatomy-muscle-diaphragm'));
    expect(screen.getByTestId('anatomy-selected-card').textContent).toContain('Пучки движка (2)');
    const bundles2 = screen.getByTestId('anatomy-selected-bundles');
    expect(bundles2.textContent).toContain('diaphragm');
    expect(bundles2.textContent).toContain('intercostales');

    // Никаких нативных контролов/внешних URL; новые блоки не добавляют интерактивных элементов <44px.
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
    expect(container.querySelector('textarea')).toBeNull();
    expect(container.querySelector('[role="button"]')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
  });
});

describe('BiomechanicsAnatomyPanel — EN HQ через единый open-anatomy-map', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      setLocale('ru');
    });
  });
  afterEach(() => {
    act(() => {
      setLocale('ru');
    });
  });

  it('EN: 41 кнопка, карточка system/category, атрибуция/дисклеймер и fallback без кириллицы; RU возвращается', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsAnatomyPanel />);
    expect(screen.getByText('3D anatomy')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid^="anatomy-muscle-"]').length).toBe(41);
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toContain('Quadriceps (Front Thigh) (L)');
    expect(screen.getByTestId('anatomy-muscle-abdominal_muscles').textContent).toContain('Abdominal Wall Muscles');

    fireEvent.click(screen.getByTestId('anatomy-muscle-quadriceps_l'));
    const card = screen.getByTestId('anatomy-selected-card').textContent ?? '';
    expect(card).toContain('Quadriceps (Front Thigh) (L)');
    expect(card).toContain('Muscles');
    expect(card).toContain('Musculoskeletal');
    expect(card).toContain('not a diagnosis');
    expect(card).not.toMatch(CYRILLIC_RE);

    const attr = screen.getByTestId('anatomy-attribution').textContent ?? '';
    expect(attr).toContain(OPEN_ANATOMY_ATTRIBUTION_EN);
    expect(attr).toContain(OPEN_ANATOMY_DISCLAIMER_EN);
    expect(attr).not.toMatch(CYRILLIC_RE);

    const fallback = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(fallback).toContain('3D ANATOMY UNAVAILABLE');
    expect(fallback).toMatch(/WebGL is not available in this environment/);
    expect(fallback).not.toMatch(CYRILLIC_RE);

    fireEvent.click(screen.getByTestId('anatomy-muscle-diaphragm'));
    const card2 = screen.getByTestId('anatomy-selected-card').textContent ?? '';
    expect(card2).toContain('Diaphragm');
    expect(card2).toContain('Respiratory');
    expect(card2).toContain('thorax');
    expect(card2).not.toMatch(CYRILLIC_RE);
    expect(container.textContent ?? '').not.toMatch(CYRILLIC_RE);

    act(() => {
      setLocale('ru');
    });
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toContain('Квадрицепс (левый)');
    expect(screen.getByTestId('anatomy-selected-card').textContent).toContain('Дыхательная система');
    expect(screen.getByTestId('anatomy-selected-card').textContent).toContain('Диафрагма');
    expect(screen.getByTestId('anatomy-attribution').textContent).toContain(
      '3D-анатомическая модель (локальные ассеты, офлайн)',
    );
    expect(screen.getByTestId('anatomy-attribution').textContent).toContain('не диагноз');
    expect(screen.getByTestId('open-anatomy-fallback').textContent).toContain('3D-АНАТОМИЯ НЕДОСТУПНА');
    expect(screen.getByTestId('anatomy-bundle-coverage').textContent).toContain('92 из 107');
  });
});

describe('BiomechanicsLabHub — вкладка «Анатомия» (секция 7 из 9)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('открывает Anatomy panel и взаимоисключающе размонтирует Motion Studio (один WebGL-контекст)', () => {
    const { container } = render(<BiomechanicsLabHub />);
    // 9 прежних секций + новая «3D-ролик» (редактор клипа) = 10.
    expect(container.querySelectorAll('[data-biomech-section]').length).toBe(10);
    expect(container.querySelector('[data-biomech-section="anatomy"]')?.textContent).toMatch(/Анатомия/);
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-biomech-section="anatomy"]')!);
    expect(screen.getByTestId('biomech-anatomy-panel')).toBeTruthy();
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    expect(container.querySelectorAll('[data-testid^="anatomy-muscle-"]').length).toBe(41);
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toMatch(/Квадрицепс/);
    expect(screen.getByTestId('anatomy-attribution').textContent).toContain(
      '3D-анатомическая модель (локальные ассеты, офлайн)',
    );
    expect(container.textContent ?? '').not.toMatch(
      /Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY 4\.0/i,
    );

    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    expect(screen.queryByTestId('biomech-anatomy-panel')).toBeNull();
  });
});

describe('HQ Open Anatomy — ассеты и каталог (файлы репо)', () => {
  const root = process.cwd();
  const readGlb = (rel: string) => {
    const p = resolve(root, rel);
    expect(existsSync(p)).toBe(true);
    const buf = readFileSync(p);
    expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
    expect(buf.readUInt32LE(4)).toBe(2);
    expect(buf.length).toBeLessThanOrEqual(35 * 1024 * 1024);
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      meshes: unknown[];
      extensionsUsed?: string[];
    };
    return { buf, json };
  };

  it('open-anatomy-male/female.glb: glTF 2.0 + Meshopt/quantization, 128/133 меша, ≤35 МБ', () => {
    const male = readGlb('public/models/open-anatomy-male.glb');
    const female = readGlb('public/models/open-anatomy-female.glb');
    expect(male.json.meshes.length).toBe(128);
    expect(female.json.meshes.length).toBe(133);
    expect(male.buf.length).toBe(7_614_076);
    expect(female.buf.length).toBe(8_134_732);
    for (const g of [male, female]) {
      expect(g.json.extensionsUsed).toEqual(
        expect.arrayContaining(['EXT_meshopt_compression', 'KHR_mesh_quantization']),
      );
      expect(g.json.meshes.length).toBeGreaterThanOrEqual(120);
    }
  });

  it('каталог 147 структур / 41 группа мышц, ключи уникальны; атрибуция CC BY 4.0 на месте', () => {
    const catalog = JSON.parse(
      readFileSync(resolve(root, 'src/data/biomechanics/open-anatomy-catalog.json'), 'utf8'),
    ) as Array<{ key: string; system: string }>;
    expect(Array.isArray(catalog)).toBe(true);
    expect(catalog.length).toBe(147);
    expect(catalog.filter((e) => e.system === 'muscles').length).toBe(41);
    const keys = catalog.map((e) => e.key);
    expect(keys.every((k) => typeof k === 'string' && k.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    const attr = readFileSync(resolve(root, 'public/models/OPEN_ANATOMY_ATTRIBUTION.md'), 'utf8');
    expect(attr).toContain('CC BY 4.0');
    expect(attr).toContain('BodyParts3D');
    expect(attr).toContain('MakeHuman');
  });
});
