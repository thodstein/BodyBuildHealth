import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { ARM_WRESTLING_TECHNIQUES } from '../../../../data/arm-biomechanics-wrestling';
import { anatomyLabelEn, anatomyLabelRu, anatomyStructure } from '../../../../data/biomechanics/open-anatomy-map';
import {
  ARM_ANATOMY_BADGE_EN,
  ARM_ANATOMY_BADGE_RU,
  ARM_ANATOMY_EMPTY_TORSO_EN,
  ARM_ANATOMY_EMPTY_TORSO_RU,
  ARM_ANATOMY_FALLBACK_EN,
  ARM_ANATOMY_FALLBACK_RU,
  ARM_ANATOMY_GRANULARITY_EN,
  ARM_ANATOMY_GRANULARITY_RU,
  ARM_MUSCLE_TO_ANATOMY,
  armAnatomyFocus,
  armAnatomyGroupLabel,
  armAnatomyVisibleKeys,
  armMuscleAnatomyKeys,
  armTechniqueAnatomyKeys,
} from '../../../../data/biomechanics/arm-anatomy-map';
import { setLocale } from '../../../../data/interactions-labels';
import { BiomechanicsArmAnatomy3D } from '../BiomechanicsArmAnatomy3D';
import { BiomechanicsArmwrestlingPanel } from '../BiomechanicsArmwrestlingPanel';
import { OPEN_ANATOMY_CHROME_TEXT } from '../BiomechanicsOpenAnatomy3D';

// В jsdom нет WebGL: 3D-сцена обязана деградировать в честный fallback (как в biomechanics-open-anatomy.test.tsx).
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

const BRAND_RE = /Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY/i;
const CYRILLIC_RE = /[А-Яа-яЁё]/;
const RAW_ANATOMY_KEY_RE =
  /\b(?:shoulder_muscles|deltoid|rotator_cuff|upper_arm_muscles|forearm_muscles|hand_muscles|trapezius|back_muscles|chest_muscles|abdominal_muscles|humerus|forearm|hand|scapula|clavicle)_[lr]\b/;

const BASE_ARM_MUSCLE_KEYS = [
  'shoulder_muscles',
  'deltoid',
  'rotator_cuff',
  'upper_arm_muscles',
  'forearm_muscles',
  'hand_muscles',
  'trapezius',
];
const BASE_ARM_BONE_KEYS = ['humerus', 'forearm', 'hand', 'scapula', 'clavicle'];

function groupsText(container: HTMLElement): string {
  return container.querySelector('[data-arm="arm-anatomy-3d-groups"]')?.textContent ?? '';
}

async function mountPanel3D(container: HTMLElement): Promise<HTMLElement> {
  fireEvent.click(screen.getByTestId('biomech-armwrestling-mode-3d'));
  await waitFor(
    () => {
      expect(container.querySelector('[data-arm="arm-anatomy-3d"]')).not.toBeNull();
      // Дожидаемся и эффекта OpenAnatomy3D (fallback без WebGL), иначе под нагрузкой
      // проверка сразу после lazy-монтажа может опередить setState из useEffect.
      expect(container.querySelector('[data-testid="open-anatomy-fallback"]')).not.toBeNull();
    },
    { timeout: 10000 },
  );
  return container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
}

describe('arm-anatomy-map — маппинг ARM-мышц на группы open-anatomy', () => {
  it('покрывает все 18 ARM_MUSCLES (+ biceps_short), а все ключи шаблонов существуют в каталоге', () => {
    for (const muscle of ARM_MUSCLES) {
      expect(ARM_MUSCLE_TO_ANATOMY[muscle], muscle).toBeTruthy();
    }
    expect(ARM_MUSCLE_TO_ANATOMY.biceps_short).toBeTruthy();
    expect(Object.keys(ARM_MUSCLE_TO_ANATOMY).length).toBe(ARM_MUSCLES.length + 1);
    for (const muscle of Object.keys(ARM_MUSCLE_TO_ANATOMY)) {
      const entry = ARM_MUSCLE_TO_ANATOMY[muscle];
      for (const template of entry.arm) {
        expect(anatomyStructure(`${template}_l`), `${muscle}:${template}_l`).not.toBeNull();
        expect(anatomyStructure(`${template}_r`), `${muscle}:${template}_r`).not.toBeNull();
      }
      for (const template of entry.torso ?? []) {
        const existsPaired = Boolean(anatomyStructure(`${template}_l`) && anatomyStructure(`${template}_r`));
        expect(existsPaired || Boolean(anatomyStructure(template)), `${muscle}:${template}`).toBe(true);
      }
      // Каждый резолвленный ключ (обе стороны) — реальная структура каталога.
      for (const side of ['l', 'r'] as const) {
        const keys = armMuscleAnatomyKeys(muscle, side);
        expect(keys.length, `${muscle}:${side}`).toBeGreaterThan(0);
        for (const key of keys) expect(anatomyStructure(key), key).not.toBeNull();
      }
    }
  });

  it('мапит мышцы на ожидаемые группы: предплечье, плечо, хват, плечевой пояс, торс', () => {
    for (const muscle of [
      'wrist_flexors',
      'wrist_extensors',
      'pronators',
      'supinators',
      'risers',
      'ulnar_deviators',
      'radial_deviators',
      'brachioradialis',
    ]) {
      expect(armMuscleAnatomyKeys(muscle, 'r'), muscle).toEqual(['forearm_muscles_r']);
    }
    for (const muscle of ['brachialis', 'biceps_long', 'biceps_short']) {
      expect(armMuscleAnatomyKeys(muscle, 'r'), muscle).toEqual(['upper_arm_muscles_r']);
    }
    for (const muscle of ['grip_support', 'grip_pinch', 'grip_crush', 'thumb']) {
      expect(armMuscleAnatomyKeys(muscle, 'r'), muscle).toEqual(['forearm_muscles_r', 'hand_muscles_r']);
    }
    expect(armMuscleAnatomyKeys('back_pressure', 'r')).toEqual(['back_muscles_r']);
    expect(armMuscleAnatomyKeys('side_pressure', 'r')).toEqual(['deltoid_r', 'shoulder_muscles_r', 'rotator_cuff_r']);
    expect(armMuscleAnatomyKeys('shoulder_stab', 'r')).toEqual(['rotator_cuff_r', 'shoulder_muscles_r', 'deltoid_r']);
    expect(armMuscleAnatomyKeys('core_anchor', 'r')).toEqual(['abdominal_muscles']);
    expect(armMuscleAnatomyKeys('unknown_muscle', 'r')).toEqual([]);
    expect(armMuscleAnatomyKeys('', 'l')).toEqual([]);
    expect(armMuscleAnatomyKeys('toString', 'r')).toEqual([]);
    expect(armMuscleAnatomyKeys('constructor', 'l')).toEqual([]);
  });

  it('учитывает сторону l/r для парных групп и не дублирует срединный торс', () => {
    expect(armMuscleAnatomyKeys('pronators', 'l')).toEqual(['forearm_muscles_l']);
    expect(armMuscleAnatomyKeys('pronators', 'r')).toEqual(['forearm_muscles_r']);
    expect(armMuscleAnatomyKeys('biceps_long', 'l')).toEqual(['upper_arm_muscles_l']);
    expect(armMuscleAnatomyKeys('deltoid', 'l')).toEqual([]);
    expect(armMuscleAnatomyKeys('side_pressure', 'l')).toEqual(['deltoid_l', 'shoulder_muscles_l', 'rotator_cuff_l']);
    expect(armMuscleAnatomyKeys('core_anchor', 'l')).toEqual(['abdominal_muscles']);
    expect(armMuscleAnatomyKeys('core_anchor', 'r')).toEqual(['abdominal_muscles']);
  });

  it('техники hook/toproll/press дают ожидаемые группы; core_anchor уходит в torsoKeys, не в armKeys', () => {
    const hook = armTechniqueAnatomyKeys('hook', 'r');
    expect(hook.armKeys).toEqual(['forearm_muscles_r', 'upper_arm_muscles_r', 'back_muscles_r']);
    expect(hook.torsoKeys).toEqual([]);
    expect(hook.unmappedMuscles).toEqual([]);
    expect(hook.anatomyKeys).toEqual(hook.armKeys);
    expect(armTechniqueAnatomyKeys('hook', 'l').armKeys).toEqual([
      'forearm_muscles_l',
      'upper_arm_muscles_l',
      'back_muscles_l',
    ]);

    const toproll = armTechniqueAnatomyKeys('toproll', 'r');
    expect(toproll.armKeys).toEqual(['forearm_muscles_r', 'hand_muscles_r', 'back_muscles_r']);
    expect(toproll.torsoKeys).toEqual([]);
    expect(toproll.unmappedMuscles).toEqual([]);
    // toproll добавляет кисть, которой нет в hook.
    expect(toproll.armKeys).toContain('hand_muscles_r');
    expect(hook.armKeys).not.toContain('hand_muscles_r');

    const press = armTechniqueAnatomyKeys('press', 'r');
    expect(press.armKeys).toEqual(['deltoid_r', 'shoulder_muscles_r', 'rotator_cuff_r', 'forearm_muscles_r']);
    expect(press.torsoKeys).toEqual(['abdominal_muscles']);
    expect(press.armKeys).not.toContain('abdominal_muscles');
    expect(press.anatomyKeys).toEqual([...press.armKeys, 'abdominal_muscles']);
    expect(press.unmappedMuscles).toEqual([]);
    expect(press.armKeys).not.toContain('hand_muscles_r');

    for (const tech of ARM_WRESTLING_TECHNIQUES) {
      for (const side of ['l', 'r'] as const) {
        const res = armTechniqueAnatomyKeys(tech.id, side);
        expect(new Set(res.anatomyKeys).size, `${tech.id}:${side}`).toBe(res.anatomyKeys.length);
        expect(res.unmappedMuscles, `${tech.id}:${side}`).toEqual([]);
      }
    }
    const unknown = armTechniqueAnatomyKeys('unknown', 'r');
    expect(unknown).toEqual({ anatomyKeys: [], armKeys: [], torsoKeys: [], unmappedMuscles: [] });
  });

  it('armAnatomyVisibleKeys: базовые мышцы и кости стороны + highlightKeys, без дублей и детерминированно', () => {
    const baseR = armAnatomyVisibleKeys('r');
    const expectedR = [...BASE_ARM_MUSCLE_KEYS.map((k) => `${k}_r`), ...BASE_ARM_BONE_KEYS.map((k) => `${k}_r`)];
    expect(baseR).toEqual(expectedR);
    expect(new Set(baseR).size).toBe(baseR.length);
    expect(baseR.length).toBe(12);
    expect(baseR.some((k) => k.endsWith('_l'))).toBe(false);
    for (const key of baseR) expect(anatomyStructure(key), key).not.toBeNull();

    const baseL = armAnatomyVisibleKeys('l');
    expect(baseL).toEqual([...BASE_ARM_MUSCLE_KEYS.map((k) => `${k}_l`), ...BASE_ARM_BONE_KEYS.map((k) => `${k}_l`)]);

    const withHighlights = armAnatomyVisibleKeys('r', [
      'back_muscles_r',
      'chest_muscles_r',
      'abdominal_muscles',
      'deltoid_r',
      'back_muscles_r',
    ]);
    expect(withHighlights).toEqual([...baseR, 'back_muscles_r', 'chest_muscles_r', 'abdominal_muscles']);
    expect(new Set(withHighlights).size).toBe(withHighlights.length);
    expect(withHighlights).not.toContain('deltoid_l');
    expect(withHighlights).not.toContain('chest_muscles_l');
    // Повторный вызов даёт тот же порядок.
    expect(armAnatomyVisibleKeys('r', ['chest_muscles_r', 'back_muscles_r'])).toEqual(
      armAnatomyVisibleKeys('r', ['chest_muscles_r', 'back_muscles_r']),
    );
  });

  it('armAnatomyFocus: конечные координаты по якорям каталога, male/female и l/r различаются', () => {
    const sides = ['l', 'r'] as const;
    const sexes = ['male', 'female'] as const;
    for (const side of sides) {
      for (const sex of sexes) {
        const focus = armAnatomyFocus(side, sex);
        expect(focus.target.length).toBe(3);
        expect(focus.target.every((v) => typeof v === 'number' && Number.isFinite(v))).toBe(true);
        expect(Number.isFinite(focus.distance)).toBe(true);
        expect(focus.distance).toBeGreaterThanOrEqual(1.0);
        expect(focus.distance).toBeLessThanOrEqual(1.45);
        const anchors = [`shoulder_${side}`, `elbow_${side}`, `wrist_${side}`].map((key) => {
          const s = anatomyStructure(key);
          expect(s, key).not.toBeNull();
          const anchor = sex === 'female' ? (s!.anchorFemale ?? s!.anchor) : s!.anchor;
          expect(anchor, key).toBeTruthy();
          return anchor as [number, number, number];
        });
        for (let axis = 0; axis < 3; axis++) {
          const centroid = (anchors[0][axis] + anchors[1][axis] + anchors[2][axis]) / 3;
          expect(focus.target[axis]).toBeCloseTo(centroid, 3);
        }
        // Модель: left = +X, right = −X.
        if (side === 'l') expect(focus.target[0]).toBeGreaterThan(0);
        else expect(focus.target[0]).toBeLessThan(0);
      }
    }
    const maleR = armAnatomyFocus('r', 'male');
    const femaleR = armAnatomyFocus('r', 'female');
    expect(maleR.target).not.toEqual(femaleR.target);
    expect(maleR.distance).not.toBe(femaleR.distance);
    expect(armAnatomyFocus('l', 'male').target).not.toEqual(maleR.target);
    expect(armAnatomyFocus('l', 'female').target).not.toEqual(femaleR.target);
  });

  it('подписи групп RU/EN и честные тексты без брендов/сырых ключей', () => {
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'ru')).toBe(anatomyLabelRu('forearm_muscles_r'));
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'ru')).toMatch(/предплечья/i);
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'ru')).toMatch(CYRILLIC_RE);
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'en')).toBe(anatomyLabelEn('forearm_muscles_r'));
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'en')).toBe(anatomyStructure('forearm_muscles_r')!.label);
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'en')).toMatch(/Forearm/i);
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'en')).not.toMatch(CYRILLIC_RE);
    expect(armAnatomyGroupLabel('forearm_muscles_r', 'en')).not.toBe('forearm_muscles_r');
    expect(armAnatomyGroupLabel('abdominal_muscles', 'ru')).toBe('Мышцы живота');
    expect(armAnatomyGroupLabel('abdominal_muscles', 'en')).toBe(anatomyLabelEn('abdominal_muscles'));
    expect(armAnatomyGroupLabel('abdominal_muscles', 'en')).not.toMatch(CYRILLIC_RE);
    expect(armAnatomyGroupLabel('unknown_key', 'ru')).toBe('unknown_key');
    expect(armAnatomyGroupLabel('unknown_key', 'en')).toBe('unknown_key');
    expect(armAnatomyGroupLabel('toString', 'en')).toBe('toString');
    expect(armAnatomyGroupLabel('__proto__', 'ru')).toBe('__proto__');
    expect(armAnatomyGroupLabel('', 'ru')).toBe('');

    // Все ключи техник × стороны имеют локализованные подписи без брендов.
    for (const tech of ARM_WRESTLING_TECHNIQUES) {
      for (const side of ['l', 'r'] as const) {
        for (const key of armTechniqueAnatomyKeys(tech.id, side).anatomyKeys) {
          const ru = armAnatomyGroupLabel(key, 'ru');
          const en = armAnatomyGroupLabel(key, 'en');
          expect(ru).not.toBe(key);
          expect(ru).toMatch(CYRILLIC_RE);
          expect(en).not.toBe(key);
          expect(en).not.toMatch(CYRILLIC_RE);
          expect(ru).not.toMatch(BRAND_RE);
          expect(en).not.toMatch(BRAND_RE);
        }
      }
    }

    expect(ARM_ANATOMY_GRANULARITY_RU).toMatch(/не диагноз/);
    expect(ARM_ANATOMY_GRANULARITY_RU).toMatch(/группы/i);
    expect(ARM_ANATOMY_GRANULARITY_RU).toMatch(/не разделяются/);
    expect(ARM_ANATOMY_GRANULARITY_EN).toMatch(/not a diagnosis/);
    expect(ARM_ANATOMY_GRANULARITY_EN).not.toMatch(CYRILLIC_RE);
    expect(ARM_ANATOMY_EMPTY_TORSO_RU).toMatch(/core_anchor/);
    expect(ARM_ANATOMY_EMPTY_TORSO_RU).toMatch(/торс/i);
    expect(ARM_ANATOMY_EMPTY_TORSO_EN).toMatch(/core_anchor/);
    expect(ARM_ANATOMY_EMPTY_TORSO_EN).not.toMatch(CYRILLIC_RE);
    for (const text of [
      ARM_ANATOMY_BADGE_RU,
      ARM_ANATOMY_BADGE_EN,
      ARM_ANATOMY_FALLBACK_RU,
      ARM_ANATOMY_FALLBACK_EN,
      ARM_ANATOMY_EMPTY_TORSO_RU,
      ARM_ANATOMY_EMPTY_TORSO_EN,
      ARM_ANATOMY_GRANULARITY_RU,
      ARM_ANATOMY_GRANULARITY_EN,
    ]) {
      expect(text).not.toMatch(BRAND_RE);
      expect(text).not.toMatch(/https?:\/\//i);
    }
    expect(ARM_ANATOMY_BADGE_RU).toContain('локальный ассет');
    expect(ARM_ANATOMY_BADGE_EN).toContain('local asset');
    expect(ARM_ANATOMY_FALLBACK_RU).toContain('{reason}');
    expect(ARM_ANATOMY_FALLBACK_EN).toContain('{reason}');
    expect(ARM_ANATOMY_FALLBACK_EN).not.toMatch(CYRILLIC_RE);
  });
});

describe('BiomechanicsOpenAnatomy3D — служебные строки сцены RU/EN', () => {
  it('RU-дефолты дословно прежние, EN-строки без кириллицы и с причиной в fallback', () => {
    const ru = OPEN_ANATOMY_CHROME_TEXT.ru;
    expect(ru.aria('female')).toBe(
      '3D-анатомия (женская модель): скелет, 41 группа мышц, кожа, органы; анатомическая справка, не диагноз',
    );
    expect(ru.loading).toBe('Загрузка анатомической 3D-модели…');
    expect(ru.ready(128, 1_026_032)).toBe('128 мешей · 1.03 млн треуг.');
    expect(ru.ready(133, 12_500)).toBe('133 мешей · 13 тыс. треуг.');
    expect(ru.hint).toBe('Клик по мышце — выбор · перетаскивание — орбита · колесо — масштаб');
    expect(ru.badge).toBe('3D-анатомия · 147 структур / 41 группа мышц');
    expect(ru.fallbackKicker).toBe('3D-АНАТОМИЯ НЕДОСТУПНА');
    expect(ru.fallbackDefault('нет WebGL')).toContain('Качественная 3D-анатомия не загружена: нет WebGL');
    const en = OPEN_ANATOMY_CHROME_TEXT.en;
    expect(en.aria('male')).toContain('3D anatomy (male model)');
    expect(en.aria('female')).toContain('female model');
    expect(en.ready(128, 1_026_032)).toBe('128 meshes · 1.03M tris');
    expect(en.ready(133, 12_500)).toBe('133 meshes · 13k tris');
    expect(en.fallbackDefault('WebGL unavailable')).toContain('WebGL unavailable');
    expect(ru.reason('любая причина')).toBe('любая причина');
    expect(en.reason('WebGL-контекст недоступен')).toBe('WebGL context is unavailable');
    expect(en.reason('WebGL недоступен в этой среде')).toBe('WebGL is not available in this environment');
    expect(en.reason('не удалось загрузить локальную 3D-модель')).toBe('could not load the local 3D model');
    expect(en.reason('что-то русское')).not.toMatch(CYRILLIC_RE);
    // Prototype-ключи не возвращают функции с прототипа (own-key lookup в known).
    for (const bad of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(en.reason(bad), bad).toBe(bad);
      expect(ru.reason(bad), bad).toBe(bad);
    }
    for (const s of [
      en.aria('male'),
      en.aria('female'),
      en.loading,
      en.ready(128, 1_026_032),
      en.hint,
      en.badge,
      en.fallbackKicker,
      en.fallbackDefault('WebGL unavailable'),
    ]) {
      expect(s).not.toMatch(CYRILLIC_RE);
    }
  });
});

describe('BiomechanicsArmAnatomy3D — карточка 3D-анатомии руки (jsdom fallback)', () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale('ru');
  });
  afterEach(() => {
    setLocale('ru');
  });

  it('рендерит заголовок, сегменты техники/стороны/пола, fallback без WebGL и честную пометку', () => {
    const { container } = render(<BiomechanicsArmAnatomy3D />);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.tagName).toBe('SECTION');
    expect(root.textContent).toContain('3D-анатомия руки');
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    const fallback = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(fallback).toContain('3D-анатомия руки недоступна');
    expect(fallback).not.toContain('{reason}');
    expect(fallback).toContain('не подменяется примитивами');

    const techGroup = container.querySelector('[data-arm="arm-anatomy-3d-technique"]') as HTMLElement;
    const techButtons = Array.from(techGroup.querySelectorAll('button[data-technique]'));
    expect(techButtons.map((b) => b.getAttribute('data-technique'))).toEqual(['hook', 'toproll', 'press']);
    expect(techGroup.querySelector('[data-technique="hook"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(techGroup.querySelector('[data-technique="toproll"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(techGroup.querySelector('[data-technique="press"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(techGroup.textContent).toContain('Хук (inside)');
    expect(techGroup.textContent).toContain('Топролл (outside)');
    expect(techGroup.textContent).toContain('Пресс (press)');

    const sideGroup = container.querySelector('[data-arm="arm-anatomy-3d-side"]') as HTMLElement;
    expect(sideGroup.querySelectorAll('button[data-side]').length).toBe(2);
    expect(sideGroup.querySelector('[data-side="r"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(sideGroup.querySelector('[data-side="l"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(sideGroup.textContent).toContain('Правая');
    expect(sideGroup.textContent).toContain('Левая');

    const sexGroup = container.querySelector('[data-arm="arm-anatomy-3d-sex"]') as HTMLElement;
    expect(sexGroup.querySelectorAll('button[data-sex]').length).toBe(2);
    expect(sexGroup.querySelector('[data-sex="male"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(sexGroup.querySelector('[data-sex="female"]')?.getAttribute('aria-pressed')).toBe('false');

    const groups = groupsText(container);
    expect(groups).toContain('Подсвеченные группы');
    expect(groups).toContain('Мышцы предплечья (справа)');
    expect(groups).toContain('Мышцы плеча — бицепс/трицепс (справа)');
    expect(groups).toContain('Мышцы спины (справа)');
    expect(groups).not.toContain('Мышцы кисти');
    // core_anchor в hook отсутствует → пометки про торс нет.
    expect(container.querySelector('[data-arm="arm-anatomy-3d-torso"]')).toBeNull();

    const note = container.querySelector('[data-arm="arm-anatomy-3d-note"]')?.textContent ?? '';
    expect(note).toBe(ARM_ANATOMY_GRANULARITY_RU);
    const picked = container.querySelector('[data-arm="arm-anatomy-picked"]');
    expect(picked).not.toBeNull();
    expect(picked?.textContent).toContain('Клик по мышце в 3D');

    // Тап-таргеты ≥44px (inline), нет select/checkbox/внешних URL/брендов.
    for (const btn of Array.from(container.querySelectorAll('button'))) {
      expect(parseFloat((btn as HTMLElement).style.minHeight), btn.outerHTML.slice(0, 80)).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    expect(root.textContent ?? '').not.toMatch(BRAND_RE);
    expect(container.querySelector('[data-testid="open-anatomy-3d"]')?.getAttribute('data-sex')).toBe('male');
  });

  it('переключение техники меняет список подсвеченных групп; press показывает пометку про торс', () => {
    const { container } = render(<BiomechanicsArmAnatomy3D />);
    const techGroup = container.querySelector('[data-arm="arm-anatomy-3d-technique"]') as HTMLElement;
    const hookText = groupsText(container);
    expect(hookText).not.toContain('Мышцы кисти');

    fireEvent.click(techGroup.querySelector('[data-technique="toproll"]') as HTMLElement);
    expect(techGroup.querySelector('[data-technique="toproll"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(techGroup.querySelector('[data-technique="hook"]')?.getAttribute('aria-pressed')).toBe('false');
    const toprollText = groupsText(container);
    expect(toprollText).toContain('Мышцы кисти (справа)');
    expect(toprollText).toContain('Мышцы предплечья (справа)');
    expect(toprollText).not.toContain('Мышцы плеча');
    expect(toprollText).not.toBe(hookText);
    expect(container.querySelector('[data-arm="arm-anatomy-3d-torso"]')).toBeNull();

    fireEvent.click(techGroup.querySelector('[data-technique="press"]') as HTMLElement);
    const pressText = groupsText(container);
    expect(pressText).toContain('Дельтовидные (справа)');
    expect(pressText).toContain('Мышцы плечевого пояса (справа)');
    expect(pressText).toContain('Ротаторная манжета (справа)');
    expect(pressText).toContain('Мышцы предплечья (справа)');
    expect(pressText).not.toContain('Мышцы кисти');
    expect(pressText).not.toContain('Мышцы спины');

    const torso = container.querySelector('[data-arm="arm-anatomy-3d-torso"]');
    expect(torso).not.toBeNull();
    expect(torso?.textContent).toContain(ARM_ANATOMY_EMPTY_TORSO_RU);
    expect(torso?.textContent).toContain('Мышцы живота');
    // abdominal_muscles не попадает в список подсвеченных групп руки.
    const chips = Array.from(container.querySelectorAll('[data-arm="arm-anatomy-3d-groups"] [data-anatomy-key]')).map(
      (el) => el.getAttribute('data-anatomy-key'),
    );
    expect(chips).not.toContain('abdominal_muscles');
    expect(chips).toEqual(armTechniqueAnatomyKeys('press', 'r').armKeys);
  });

  it('переключение стороны и пола обновляет подписи/сцену (l → «слева», female → data-sex=female)', () => {
    const { container } = render(<BiomechanicsArmAnatomy3D />);
    const sideGroup = container.querySelector('[data-arm="arm-anatomy-3d-side"]') as HTMLElement;
    fireEvent.click(sideGroup.querySelector('[data-side="l"]') as HTMLElement);
    expect(sideGroup.querySelector('[data-side="l"]')?.getAttribute('aria-pressed')).toBe('true');
    const leftText = groupsText(container);
    expect(leftText).toContain('Мышцы предплечья (слева)');
    expect(leftText).not.toContain('(справа)');
    expect(leftText).toContain('Левая');

    const sexGroup = container.querySelector('[data-arm="arm-anatomy-3d-sex"]') as HTMLElement;
    fireEvent.click(sexGroup.querySelector('[data-sex="female"]') as HTMLElement);
    expect(sexGroup.querySelector('[data-sex="female"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(sexGroup.querySelector('[data-sex="male"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-testid="open-anatomy-3d"]')?.getAttribute('data-sex')).toBe('female');
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
  });

  it('уважает initialTechnique/side/sex пропсы (press на левой руке, женская модель)', () => {
    const { container } = render(<BiomechanicsArmAnatomy3D initialTechnique="press" side="l" sex="female" />);
    const techGroup = container.querySelector('[data-arm="arm-anatomy-3d-technique"]') as HTMLElement;
    expect(techGroup.querySelector('[data-technique="press"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(techGroup.querySelector('[data-technique="hook"]')?.getAttribute('aria-pressed')).toBe('false');
    const text = groupsText(container);
    expect(text).toContain('Дельтовидные (слева)');
    expect(text).toContain('Ротаторная манжета (слева)');
    expect(text).not.toContain('(справа)');
    expect(container.querySelector('[data-arm="arm-anatomy-3d-torso"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="open-anatomy-3d"]')?.getAttribute('data-sex')).toBe('female');
  });

  it('EN-локаль: все видимые подписи английские, без кириллицы, сырых ключей и брендов; RU возвращается', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsArmAnatomy3D initialTechnique="press" />);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    const text = root.textContent ?? '';
    expect(text).toContain('Arm 3D anatomy');
    expect(text).toContain('Hook');
    expect(text).toContain('Toproll');
    expect(text).toContain('Press');
    expect(text).toContain('Right');
    expect(text).toContain('Left');
    expect(text).toContain('Male');
    expect(text).toContain('Female');
    expect(text).toContain('Highlighted groups');
    expect(text).toContain('Deltoid (Shoulder) (R)');
    expect(text).toContain('Forearm Muscles (R)');
    expect(text).toContain('Abdominal Wall Muscles');
    expect(text).toContain('not a diagnosis');
    expect(text).toContain(ARM_ANATOMY_GRANULARITY_EN);
    expect(text).toContain(ARM_ANATOMY_EMPTY_TORSO_EN);
    expect(text).not.toMatch(CYRILLIC_RE);
    const fallback = screen.getByTestId('open-anatomy-fallback').textContent ?? '';
    expect(fallback).toContain('Arm 3D anatomy is unavailable');
    expect(fallback).toContain('3D ANATOMY UNAVAILABLE');
    expect(fallback).not.toContain('{reason}');
    expect(fallback).toMatch(/unavailable in this environment: .*WebGL/i);
    expect(fallback).not.toMatch(CYRILLIC_RE);
    expect(text).not.toMatch(BRAND_RE);
    expect(text).not.toMatch(RAW_ANATOMY_KEY_RE);
    expect(text).not.toMatch(/\bforearm_muscles_r\b|\bdeltoid_r\b|\bhand_muscles_r\b/);

    act(() => {
      setLocale('ru');
    });
    expect(root.textContent ?? '').toContain('3D-анатомия руки');
    expect(root.textContent ?? '').toContain('Хук (inside)');
    expect(root.textContent ?? '').not.toMatch(/\bforearm_muscles_r\b/);
    expect(container.querySelector('[data-arm="arm-anatomy-3d-torso"]')?.textContent).toContain('core_anchor');
  });
});

describe('BiomechanicsArmwrestlingPanel — переключатель «Справочник | 3D-анатомия»', () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale('ru');
  });
  afterEach(() => {
    setLocale('ru');
  });

  it('по умолчанию «Справочник»: прежний контент на месте, 3D не смонтирован', () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    const panel = screen.getByTestId('biomech-armwrestling-panel');
    expect(panel).toBeTruthy();
    const guideBtn = screen.getByTestId('biomech-armwrestling-mode-guide');
    const mode3dBtn = screen.getByTestId('biomech-armwrestling-mode-3d');
    expect(guideBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mode3dBtn.getAttribute('aria-pressed')).toBe('false');
    expect(guideBtn.textContent).toBe('Справочник');
    expect(mode3dBtn.textContent).toBe('3D-анатомия');
    expect(screen.getByTestId('armw-technique-card')).toBeTruthy();
    expect(screen.getByTestId('armw-vectors-card')).toBeTruthy();
    expect(screen.getByTestId('armw-disclaimer')).toBeTruthy();
    expect(container.querySelector('[data-arm="arm-anatomy-3d"]')).toBeNull();
    expect(container.querySelector('[data-testid="open-anatomy-3d"]')).toBeNull();
    expect(screen.queryByTestId('armw-3d-lazy-fallback')).toBeNull();
  });

  it('клик «3D-анатомия» монтирует lazy-карточку (Suspense → fallback без WebGL), guide-контент скрыт', async () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    const card = await mountPanel3D(container);
    const mode3dBtn = screen.getByTestId('biomech-armwrestling-mode-3d');
    const guideBtn = screen.getByTestId('biomech-armwrestling-mode-guide');
    expect(mode3dBtn.getAttribute('aria-pressed')).toBe('true');
    expect(guideBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-armwrestling-panel')).toBeTruthy();
    expect(card.textContent).toContain('3D-анатомия руки');
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    expect(screen.queryByTestId('armw-technique-card')).toBeNull();
    expect(screen.queryByTestId('armw-vectors-card')).toBeNull();
    expect(screen.queryByTestId('armw-disclaimer')).toBeNull();
    // Сцена/карточка доступна: canvas-контейнер отрисован, тест-ид сцены один.
    expect(container.querySelectorAll('[data-testid="open-anatomy-3d"]').length).toBe(1);
  });

  it('возврат на «Справочник» размонтирует 3D и возвращает прежний контент', async () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    await mountPanel3D(container);
    expect(container.querySelector('[data-arm="arm-anatomy-3d"]')).not.toBeNull();

    fireEvent.click(screen.getByTestId('biomech-armwrestling-mode-guide'));
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-armwrestling-mode-3d').getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-arm="arm-anatomy-3d"]')).toBeNull();
    expect(container.querySelector('[data-testid="open-anatomy-3d"]')).toBeNull();
    expect(screen.queryByTestId('open-anatomy-fallback')).toBeNull();
    expect(screen.getByTestId('armw-technique-card')).toBeTruthy();
    expect(screen.getByTestId('armw-vectors-card')).toBeTruthy();
    expect(screen.getByTestId('armw-disclaimer')).toBeTruthy();
  });

  it('передаёт выбранную в справочнике технику в 3D-карточку (toproll → toproll активен)', async () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    fireEvent.click(screen.getByTestId('armw-technique-toproll'));
    expect(screen.getByTestId('armw-technique-toproll').getAttribute('aria-pressed')).toBe('true');

    const card = await mountPanel3D(container);
    const techGroup = card.querySelector('[data-arm="arm-anatomy-3d-technique"]') as HTMLElement;
    expect(techGroup.querySelector('[data-technique="toproll"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(techGroup.querySelector('[data-technique="hook"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(groupsText(card)).toContain('Мышцы кисти (справа)');
  });

  it('в 3D-режиме нет select/checkbox/ссылок/внешних URL/брендов, а кнопки ≥44px', async () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    const card = await mountPanel3D(container);
    const panel = screen.getByTestId('biomech-armwrestling-panel');
    expect(panel.querySelector('select')).toBeNull();
    expect(panel.querySelector('input[type="checkbox"]')).toBeNull();
    expect(panel.querySelector('a')).toBeNull();
    expect(panel.innerHTML).not.toMatch(/https?:\/\//i);
    expect(panel.textContent ?? '').not.toMatch(BRAND_RE);
    for (const btn of Array.from(panel.querySelectorAll('button'))) {
      const minH = parseFloat((btn as HTMLElement).style.minHeight);
      // Кнопки ARM-панели/3D-карточки задают inline minHeight ≥44; прочие (если появятся) — проверяем только с inline-стилем.
      if (!Number.isNaN(minH)) expect(minH, btn.outerHTML.slice(0, 90)).toBeGreaterThanOrEqual(44);
    }
    expect(card.querySelectorAll('button').length).toBeGreaterThanOrEqual(7);
    const toggleButtons = [
      screen.getByTestId('biomech-armwrestling-mode-guide'),
      screen.getByTestId('biomech-armwrestling-mode-3d'),
    ];
    for (const btn of toggleButtons) {
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(btn.getAttribute('aria-pressed')).toMatch(/^(true|false)$/);
    }
  });
});
