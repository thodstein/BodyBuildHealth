/**
 * arm-muscles-3d.test.tsx — детальная 3D-анатомия руки (arm-muscles.glb):
 * маппинг ARM-мышц на индивидуальные меши, целостность локального GLB и meta,
 * компонент ArmMuscles3D (честный fallback в jsdom без WebGL), переключатель
 * «Группы | Мышцы (детально)» в BiomechanicsArmAnatomy3D и RU/EN-подписи.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import {
  ARM_KEY_TO_MUSCLE_MESHES,
  ARM_MUSCLES_OUTSIDE_MESH_ASSET,
  ARM_MUSCLE_BADGE_EN,
  ARM_MUSCLE_BADGE_RU,
  ARM_MUSCLE_FALLBACK_EN,
  ARM_MUSCLE_FALLBACK_RU,
  ARM_MUSCLE_GRANULARITY_EN,
  ARM_MUSCLE_GRANULARITY_RU,
  ARM_MUSCLE_HINT_EN,
  ARM_MUSCLE_HINT_RU,
  ARM_MUSCLE_MESH_BONES,
  ARM_MUSCLE_MESH_LABELS,
  armKeyMuscleMeshNames,
  armMuscleMeshLabel,
  armMuscleMeshName,
  armMuscleVisibleMeshNames,
  armTechniqueMuscleLabels,
  armTechniqueMuscleMeshes,
  parseArmMuscleMeshName,
} from '../../../../data/biomechanics/arm-muscle-meshes';
import armMusclesMeta from '../../../../data/biomechanics/arm-muscles-meta.json';
import { setLocale } from '../../../../data/interactions-labels';
import { BiomechanicsArmAnatomy3D } from '../BiomechanicsArmAnatomy3D';
import { ArmMuscles3D, resolveArmMuscleLabelsForKeys, resolveArmMuscleMeshesForKeys } from '../ArmMuscles3D';

// В jsdom нет WebGL: сцена обязана деградировать в честный fallback (как в biomechanics-open-anatomy.test.tsx).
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

const CYRILLIC_RE = /[А-Яа-яЁё]/;
const BRAND_RE = /Open Anatomy|BodyParts3D|DBCLS|CC BY|MakeHuman|TalkToFit|namnq/i;

const meta = armMusclesMeta as unknown as {
  meshCount: number;
  triangles: number;
  vertices: number;
  anchors: Record<string, [number, number, number]>;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  meshes: Array<{ name: string; group: 'muscle' | 'bone'; triangles: number; vertices: number }>;
};

describe('arm-muscle-meshes: маппинг ARM-мышц на индивидуальные меши', () => {
  it('все 18 ARM_MUSCLES покрыты, ключи маппинга ведут к известным мешам', () => {
    for (const muscle of ARM_MUSCLES) {
      expect(ARM_KEY_TO_MUSCLE_MESHES[muscle], muscle).toBeDefined();
    }
    for (const [armKey, bases] of Object.entries(ARM_KEY_TO_MUSCLE_MESHES)) {
      for (const base of bases) {
        expect(ARM_MUSCLE_MESH_LABELS[base], `${armKey} → ${base}`).toBeDefined();
      }
      if (ARM_MUSCLES_OUTSIDE_MESH_ASSET.includes(armKey)) expect(bases.length).toBe(0);
      else if (armKey !== 'core_anchor') expect(bases.length).toBeGreaterThan(0);
    }
    expect([...ARM_MUSCLES_OUTSIDE_MESH_ASSET].sort()).toEqual(['back_pressure', 'core_anchor']);
  });

  it('armMuscleMeshName / parseArmMuscleMeshName: сторона и группа (мышца/кость), неизвестное → null', () => {
    expect(armMuscleMeshName('biceps_long', 'r')).toBe('biceps_long_r');
    expect(parseArmMuscleMeshName('biceps_long_r')).toEqual({ base: 'biceps_long', side: 'r', group: 'muscle' });
    expect(parseArmMuscleMeshName('humerus_l')).toEqual({ base: 'humerus', side: 'l', group: 'bone' });
    expect(parseArmMuscleMeshName('unknown_r')).toBeNull();
    expect(parseArmMuscleMeshName('biceps_long')).toBeNull();
    expect(parseArmMuscleMeshName('')).toBeNull();
    expect(armMuscleMeshLabel('biceps_long', 'ru')).toContain('Двуглавая');
    expect(armMuscleMeshLabel('biceps_long', 'en')).toContain('Biceps brachii');
    expect(armMuscleMeshLabel('humerus', 'en')).toBe('Humerus');
    expect(armMuscleMeshLabel('no_such_muscle', 'en')).toBe('no_such_muscle');
  });

  it('armTechniqueMuscleMeshes: hook / toproll / press → корректные стороны и честные unmapped-ключи', () => {
    const hook = armTechniqueMuscleMeshes('hook', 'r');
    expect(hook.meshNames.length).toBeGreaterThan(5);
    expect(hook.meshNames.every((n) => n.endsWith('_r'))).toBe(true);
    expect(hook.meshNames).toContain('biceps_long_r');
    expect(hook.meshNames).toContain('biceps_short_r');
    expect(hook.meshNames).toContain('brachialis_r');
    expect(hook.meshNames).toContain('supinator_r');
    expect(hook.meshNames).toContain('flexor_carpi_radialis_r');
    expect(hook.meshNames).toContain('flexor_digitorum_profundus_r');
    expect(hook.unmappedArmKeys).toEqual(['back_pressure']);
    expect(hook.mappedArmKeys).not.toContain('back_pressure');

    const top = armTechniqueMuscleMeshes('toproll', 'l');
    expect(top.meshNames.every((n) => n.endsWith('_l'))).toBe(true);
    expect(top.meshNames).toContain('pronator_teres_humeral_l');
    expect(top.meshNames).toContain('pronator_teres_ulnar_l');
    expect(top.meshNames).toContain('pronator_quadratus_l');
    expect(top.meshNames).toContain('brachioradialis_l');
    expect(top.meshNames).toContain('extensor_carpi_radialis_longus_l');
    expect(top.meshNames).toContain('extensor_carpi_ulnaris_1_l');
    expect(top.meshNames).toContain('abductor_pollicis_brevis_l');
    expect(top.meshNames).toContain('flexor_carpi_radialis_l');
    expect(top.unmappedArmKeys).toEqual(['back_pressure']);

    const press = armTechniqueMuscleMeshes('press', 'r');
    expect(press.meshNames).toContain('deltoid_acromial_r');
    expect(press.meshNames).toContain('deltoid_clavicular_r');
    expect(press.meshNames).toContain('supraspinatus_r');
    expect(press.meshNames).toContain('triceps_long_r');
    expect(press.meshNames).toContain('anconeus_r');
    expect(press.meshNames).toContain('trapezius_ascending_r');
    expect(press.unmappedArmKeys).toEqual(['core_anchor']);

    // Неизвестная техника → пусто, без исключений.
    expect(armTechniqueMuscleMeshes('unknown_tech', 'r')).toEqual({
      meshNames: [],
      mappedArmKeys: [],
      unmappedArmKeys: [],
    });
    // Уникальность и стабильность порядка.
    expect(new Set(hook.meshNames).size).toBe(hook.meshNames.length);
    expect(armTechniqueMuscleMeshes('hook', 'r')).toEqual(hook);
    // Кости в подсветку не попадают.
    for (const n of [...hook.meshNames, ...top.meshNames, ...press.meshNames]) {
      expect(parseArmMuscleMeshName(n)?.group).toBe('muscle');
    }
  });

  it('armKeyMuscleMeshNames / armMuscleVisibleMeshNames / armTechniqueMuscleLabels: RU/EN без брендов', () => {
    expect(armKeyMuscleMeshNames('core_anchor', 'r')).toEqual([]);
    expect(armKeyMuscleMeshNames('no_such_key', 'r')).toEqual([]);
    expect(armKeyMuscleMeshNames('biceps_long', 'l')).toEqual(['biceps_long_l', 'biceps_short_l']);
    const visible = armMuscleVisibleMeshNames('r');
    const expectCount = (Object.keys(ARM_MUSCLE_MESH_LABELS).length + Object.keys(ARM_MUSCLE_MESH_BONES).length) * 1;
    expect(visible.length).toBe(expectCount);
    expect(visible.every((n) => n.endsWith('_r'))).toBe(true);
    expect(visible).toContain('humerus_r');
    expect(visible).toContain('radius_r');
    const ruLabels = armTechniqueMuscleLabels('hook', 'r', 'ru');
    const enLabels = armTechniqueMuscleLabels('hook', 'r', 'en');
    expect(ruLabels.length).toBe(enLabels.length);
    expect(ruLabels.some((l) => /Двуглавая/.test(l))).toBe(true);
    expect(enLabels.some((l) => /Biceps brachii/.test(l))).toBe(true);
    for (const s of enLabels) expect(s).not.toMatch(CYRILLIC_RE);
    for (const s of [...ruLabels, ...enLabels]) expect(s).not.toMatch(BRAND_RE);

    for (const text of [
      ARM_MUSCLE_BADGE_RU,
      ARM_MUSCLE_BADGE_EN,
      ARM_MUSCLE_HINT_RU,
      ARM_MUSCLE_HINT_EN,
      ARM_MUSCLE_FALLBACK_RU,
      ARM_MUSCLE_FALLBACK_EN,
      ARM_MUSCLE_GRANULARITY_RU,
      ARM_MUSCLE_GRANULARITY_EN,
    ]) {
      expect(text).not.toMatch(BRAND_RE);
      expect(text).not.toMatch(/https?:\/\//i);
    }
    expect(ARM_MUSCLE_FALLBACK_RU).toContain('{reason}');
    expect(ARM_MUSCLE_FALLBACK_EN).toContain('{reason}');
    expect(ARM_MUSCLE_FALLBACK_EN).not.toMatch(CYRILLIC_RE);
    expect(ARM_MUSCLE_GRANULARITY_EN).not.toMatch(CYRILLIC_RE);
  });
});

describe('arm-muscles.glb + arm-muscles-meta.json: целостность локального ассета', () => {
  const glbPath = resolve(process.cwd(), 'public/models/arm-muscles.glb');
  const attributionPath = resolve(process.cwd(), 'public/models/ARM_MUSCLES_ATTRIBUTION.md');

  it('GLB существует, ≤35 МБ, magic/version корректны, JSON-чанк содержит все меши meta', () => {
    expect(existsSync(glbPath)).toBe(true);
    const size = statSync(glbPath).size;
    expect(size).toBeGreaterThan(100_000);
    expect(size).toBeLessThanOrEqual(35 * 1024 * 1024);
    const buf = readFileSync(glbPath);
    expect(buf.readUInt32LE(0)).toBe(0x46546c67); // glTF
    expect(buf.readUInt32LE(4)).toBe(2);
    expect(buf.readUInt32LE(8)).toBe(buf.length);
    const jsonLen = buf.readUInt32LE(12);
    expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // JSON
    const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
    expect(json.asset.version).toBe('2.0');
    expect(json.meshes.length).toBe(meta.meshCount);
    expect(json.meshes.map((m: any) => m.name).sort()).toEqual(meta.meshes.map((m) => m.name).sort());
    expect(json.nodes.length).toBe(meta.meshCount);
    // Нет встроенных текстур/картинок (только PBR-цвета) и нет внешних URI.
    expect(json.images ?? []).toEqual([]);
    expect(json.textures ?? []).toEqual([]);
    for (const m of json.meshes) {
      expect(m.primitives).toHaveLength(1);
      expect(m.primitives[0].attributes.POSITION).toBeTypeOf('number');
      expect(m.primitives[0].attributes.NORMAL).toBeTypeOf('number');
      expect(m.primitives[0].indices).toBeTypeOf('number');
    }
    expect(existsSync(attributionPath)).toBe(true);
    const attr = readFileSync(attributionPath, 'utf8');
    expect(attr).toMatch(/BodyParts3D/);
    expect(attr).toMatch(/CC BY 4\.0/);
  });

  it('meta: количество мешей/треугольников, обе стороны каждой мышцы и кости, конечные якоря', () => {
    const muscleCount = Object.keys(ARM_MUSCLE_MESH_LABELS).length;
    const boneCount = Object.keys(ARM_MUSCLE_MESH_BONES).length;
    expect(meta.meshCount).toBe((muscleCount + boneCount) * 2);
    expect(meta.meshes.length).toBe(meta.meshCount);
    expect(meta.triangles).toBeGreaterThan(200_000);
    expect(meta.vertices).toBeGreaterThan(100_000);
    expect(meta.triangles).toBe(meta.meshes.reduce((s, m) => s + m.triangles, 0));
    const names = new Set(meta.meshes.map((m) => m.name));
    for (const base of [...Object.keys(ARM_MUSCLE_MESH_LABELS), ...Object.keys(ARM_MUSCLE_MESH_BONES)]) {
      expect(names.has(`${base}_r`), `${base}_r`).toBe(true);
      expect(names.has(`${base}_l`), `${base}_l`).toBe(true);
    }
    for (const m of meta.meshes) {
      expect(parseArmMuscleMeshName(m.name), m.name).not.toBeNull();
      expect(m.triangles).toBeGreaterThan(0);
      expect(m.vertices).toBeGreaterThan(0);
      const expectedGroup = Object.prototype.hasOwnProperty.call(ARM_MUSCLE_MESH_BONES, m.name.replace(/_[rl]$/, ''))
        ? 'bone'
        : 'muscle';
      expect(m.group, m.name).toBe(expectedGroup);
    }
    for (const key of ['shoulder_r', 'elbow_r', 'wrist_r', 'shoulder_l', 'elbow_l', 'wrist_l']) {
      const a = meta.anchors[key];
      expect(Array.isArray(a), key).toBe(true);
      expect(
        a.every((v) => Number.isFinite(v)),
        key,
      ).toBe(true);
    }
    // Правая рука в x < 0, левая в x > 0 (модель симметрична относительно центра).
    expect(meta.anchors.shoulder_r[0]).toBeLessThan(0);
    expect(meta.anchors.shoulder_l[0]).toBeGreaterThan(0);
    // Плечо выше локтя, локоть выше запястья (Y-up, метры).
    expect(meta.anchors.shoulder_r[1]).toBeGreaterThan(meta.anchors.elbow_r[1]);
    expect(meta.anchors.elbow_r[1]).toBeGreaterThan(meta.anchors.wrist_r[1]);
    // Масштаб модели — метры (размах руки ~0.5 м, не миллиметры).
    const span = meta.anchors.shoulder_r[1] - meta.anchors.wrist_r[1];
    expect(span).toBeGreaterThan(0.35);
    expect(span).toBeLessThan(0.7);
    expect(meta.bounds.min.every((v) => Number.isFinite(v))).toBe(true);
    expect(meta.bounds.max.every((v) => Number.isFinite(v))).toBe(true);
  });
});

describe('ArmMuscles3D — компонент (jsdom fallback, RU/EN)', () => {
  beforeEach(() => {
    setLocale('ru');
  });
  afterEach(() => {
    setLocale('ru');
  });

  it('без WebGL показывает честный fallback с причиной (без примитивов и плейсхолдера)', () => {
    const { container } = render(<ArmMuscles3D side="r" techniqueId="hook" />);
    const root = container.querySelector('[data-arm="arm-muscles-3d"]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.getAttribute('data-model')).toBe('arm-muscles');
    expect(root.getAttribute('data-side')).toBe('r');
    expect(root.getAttribute('data-status')).toBe('unavailable');
    const fb = screen.getByTestId('arm-muscles-fallback');
    expect(fb.textContent).toContain('3D-МЫШЦЫ НЕДОСТУПНЫ');
    expect(fb.textContent).toContain('Детальная 3D-модель мышц руки недоступна');
    expect(fb.textContent).not.toContain('{reason}');
    expect(fb.textContent).toMatch(/WebGL/i);
    expect(container.querySelector('canvas')).toBeNull();
    expect(fb.textContent).not.toMatch(BRAND_RE);
  });

  it('EN-локаль: fallback и aria без кириллицы; fallbackText/badge/hint override работают', () => {
    const { container } = render(
      <ArmMuscles3D
        side="l"
        techniqueId="toproll"
        locale="en"
        fallbackText="Custom: {reason}"
        fallbackKicker="CUSTOM KICKER"
        badgeText="Custom badge"
        hintText="Custom hint"
      />,
    );
    const fb = screen.getByTestId('arm-muscles-fallback');
    expect(fb.textContent).toContain('CUSTOM KICKER');
    expect(fb.textContent).toMatch(/Custom: .*WebGL/i);
    expect(fb.textContent).not.toContain('{reason}');
    expect(fb.textContent).not.toMatch(CYRILLIC_RE);
    expect(container.querySelector('[data-arm="arm-muscles-3d"]')?.getAttribute('data-side')).toBe('l');
    // EN без override.
    const { container: c2 } = render(<ArmMuscles3D side="r" techniqueId="press" locale="en" />);
    expect(c2.textContent).not.toMatch(CYRILLIC_RE);
    expect(c2.textContent).toContain('3D MUSCLES UNAVAILABLE');
  });
});

describe('BiomechanicsArmAnatomy3D: переключатель «Группы | Мышцы (детально)»', () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale('ru');
  });
  afterEach(() => {
    setLocale('ru');
  });

  it('по умолчанию — групповой режим open-anatomy; переключение на мышцы и обратно', () => {
    const { container } = render(<BiomechanicsArmAnatomy3D />);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    expect(root).not.toBeNull();
    // По умолчанию — группы (прежнее поведение).
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    expect(container.querySelector('[data-arm="arm-anatomy-3d-groups"]')).not.toBeNull();
    expect(container.querySelector('[data-arm="arm-anatomy-3d-sex"]')).not.toBeNull();

    const modeGroup = container.querySelector('[data-arm="arm-anatomy-3d-mode"]') as HTMLElement;
    expect(modeGroup).not.toBeNull();
    const groupsBtn = modeGroup.querySelector('button[data-mode="groups"]') as HTMLButtonElement;
    const musclesBtn = modeGroup.querySelector('button[data-mode="muscles"]') as HTMLButtonElement;
    expect(groupsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(musclesBtn.textContent).toContain('Мышцы (детально)');

    fireEvent.click(musclesBtn);
    expect(musclesBtn.getAttribute('aria-pressed')).toBe('true');
    expect(groupsBtn.getAttribute('aria-pressed')).toBe('false');
    // Мышцы: fallback детального ассета, список мышц, нет группового open-anatomy/пола.
    expect(screen.getByTestId('arm-muscles-fallback')).toBeTruthy();
    expect(container.querySelector('[data-testid="open-anatomy-fallback"]')).toBeNull();
    expect(container.querySelector('[data-arm="arm-anatomy-3d-sex"]')).toBeNull();
    expect(container.querySelector('[data-arm="arm-anatomy-3d-groups"]')).toBeNull();
    const muscles = container.querySelector('[data-arm="arm-anatomy-3d-muscles"]') as HTMLElement;
    expect(muscles).not.toBeNull();
    expect(muscles.textContent).toContain('Двуглавая плеча — длинная головка');
    expect(muscles.textContent).toContain('Плечевая мышца');
    expect(muscles.textContent).toContain('Супинатор');
    // hook: back_pressure вне мышечного ассета → честная пометка.
    const outside = container.querySelector('[data-arm="arm-anatomy-3d-muscles-outside"]') as HTMLElement;
    expect(outside).not.toBeNull();
    expect(outside.textContent).toContain('Вне мышечного ассета');
    expect(outside.textContent).toContain('Тяга на себя');
    expect(outside.textContent).not.toContain('back_pressure');
    expect(container.querySelector('[data-arm="arm-anatomy-3d-note"]')?.textContent).toBe(ARM_MUSCLE_GRANULARITY_RU);

    // toproll → пронаторы/разгибатели в списке.
    fireEvent.click(container.querySelector('[data-arm="arm-anatomy-3d-technique"] [data-technique="toproll"]')!);
    const top = container.querySelector('[data-arm="arm-anatomy-3d-muscles"]')!.textContent ?? '';
    expect(top).toContain('Круглый пронатор — плечевая головка');
    expect(top).toContain('Плечелучевая');
    expect(top).toContain('Короткая мышца, отводящая большой палец');
    expect(top).not.toContain('Двуглавая плеча — длинная головка');

    // press → дельтовидная + честная пометка про корпус (torso note).
    fireEvent.click(container.querySelector('[data-arm="arm-anatomy-3d-technique"] [data-technique="press"]')!);
    const press = container.querySelector('[data-arm="arm-anatomy-3d-muscles"]')!.textContent ?? '';
    expect(press).toContain('Дельтовидная — акромиальная часть');
    expect(press).toContain('Трёхглавая плеча — длинная головка');
    expect(container.querySelector('[data-arm="arm-anatomy-3d-torso"]')).not.toBeNull();
    const outsidePress = container.querySelector('[data-arm="arm-anatomy-3d-muscles-outside"]')?.textContent ?? '';
    expect(outsidePress).toContain('Вне мышечного ассета');
    expect(outsidePress).not.toContain('core_anchor');
    expect(outsidePress).toMatch(/Кор|якор/i);

    // Обратно в группы — прежний вид.
    fireEvent.click(groupsBtn);
    expect(screen.getByTestId('open-anatomy-fallback')).toBeTruthy();
    expect(container.querySelector('[data-arm="arm-anatomy-3d-groups"]')).not.toBeNull();
    expect(container.querySelector('[data-arm="arm-anatomy-3d-note"]')?.textContent).not.toBe(
      ARM_MUSCLE_GRANULARITY_RU,
    );
    expect(root.getAttribute('data-arm')).toBe('arm-anatomy-3d');
  });

  it('EN-локаль в детальном режиме: без кириллицы, подписи мышц английские, сторона влияет на сцену', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsArmAnatomy3D />);
    fireEvent.click(container.querySelector('[data-arm="arm-anatomy-3d-mode"] button[data-mode="muscles"]')!);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    expect(root.textContent).not.toMatch(CYRILLIC_RE);
    const muscles = container.querySelector('[data-arm="arm-anatomy-3d-muscles"]')!.textContent ?? '';
    expect(muscles).toContain('Highlighted muscles');
    expect(muscles).toContain('Biceps brachii — long head');
    expect(muscles).toContain('Brachialis');
    expect(root.textContent).toContain(ARM_MUSCLE_GRANULARITY_EN);
    const fb = screen.getByTestId('arm-muscles-fallback');
    expect(fb.textContent).toContain('3D MUSCLES UNAVAILABLE');
    expect(fb.textContent).not.toMatch(CYRILLIC_RE);
    expect(container.querySelector('[data-arm="arm-muscles-3d"]')?.getAttribute('data-side')).toBe('r');
    fireEvent.click(container.querySelector('[data-arm="arm-anatomy-3d-side"] [data-side="l"]')!);
    expect(container.querySelector('[data-arm="arm-muscles-3d"]')?.getAttribute('data-side')).toBe('l');
    expect(root.textContent).not.toMatch(CYRILLIC_RE);
    expect(root.textContent).not.toMatch(/biceps_long_[rl]|pronator_teres/);
    expect(root.textContent).not.toMatch(BRAND_RE);

    act(() => {
      setLocale('ru');
    });
    expect(container.querySelector('[data-arm="arm-anatomy-3d"]')?.textContent).toContain('Двуглавая плеча');
  });

  it('resolveArmMuscleMeshesForKeys и кастомный режим для снарядов армлифтинга', () => {
    const resolved = resolveArmMuscleMeshesForKeys(
      ['grip_support', 'finger_flexors', 'brachioradialis', 'pronators', 'thenar_intrinsic'],
      'r',
    );
    expect(resolved.meshNames).toContain('flexor_digitorum_profundus_r');
    expect(resolved.meshNames).toContain('brachioradialis_r');
    expect(resolved.meshNames).toContain('pronator_teres_humeral_r');
    expect(resolved.meshNames).toContain('abductor_pollicis_brevis_r');
    expect(resolved.unmappedArmKeys).toEqual([]);

    const enLabels = resolveArmMuscleLabelsForKeys(['finger_flexors', 'brachioradialis'], 'l', 'en');
    expect(enLabels).toContain('Flexor digitorum profundus');
    expect(enLabels).toContain('Brachioradialis');
    for (const s of enLabels) expect(s).not.toMatch(CYRILLIC_RE);

    setLocale('en');
    const { container } = render(
      <BiomechanicsArmAnatomy3D
        initialViewMode="muscles"
        customMuscleKeys={['grip_support', 'finger_flexors', 'brachioradialis', 'pronators']}
        customLabel="Rolling Thunder (60 mm)"
        customKicker="ARMLIFTING · 3D GRIP"
      />,
    );
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    expect(root.textContent).toContain('ARMLIFTING · 3D GRIP');
    expect(root.textContent).toContain('Rolling Thunder (60 mm)');
    expect(root.textContent).toContain('Flexor digitorum profundus');
    expect(root.textContent).toContain('Brachioradialis');
    expect(root.textContent).toContain('Pronator teres — humeral head');
    expect(root.textContent).not.toMatch(CYRILLIC_RE);
  });
});
