/**
 * arm-anatomy-map.ts — чистый слой данных для «3D-анатомии руки» в ARM-контуре
 * (вкладка «Армрестлинг» → сегмент «3D-анатомия»).
 *
 * Мапит 18 ARM-мышц (+ legacy `biceps_short`) на группы локальной 3D-модели open-anatomy
 * (41 группа мышц + кости руки), агрегирует их по техникам hook/toproll/press и отдаёт
 * якоря камеры из каталога. Без DOM/сети: детерминированно, без выдуманных мышц —
 * если шаблон группы не найден в каталоге, ключ не возвращается.
 *
 * Честная гранулярность: 3D-модель различает группы (плечо, предплечье, кисть, плечевой
 * пояс), а не отдельные мышцы (бицепс/трицепс/брахиалис — одна группа `upper_arm_muscles`,
 * пронаторы/супинаторы/сгибатели/разгибатели — одна `forearm_muscles`). `core_anchor`
 * относится к торсу (мышцы живота) и в 3D-руке не подсвечивается — помечается текстом.
 */
import { ARM_WRESTLING_TECHNIQUES } from '../arm-biomechanics-wrestling';
import { anatomyLabelRu, anatomyStructure, type AnatomySex } from './open-anatomy-map';

export type ArmAnatomySide = 'l' | 'r';

export interface ArmMuscleAnatomyEntry {
  /** Шаблоны ключей мышц руки (суффикс `_l`/`_r` добавляет резолвер по стороне). */
  readonly arm: readonly string[];
  /** Шаблоны ключей вне руки (торс, срединные ключи без суффикса). */
  readonly torso?: readonly string[];
}

/**
 * ARM-мышца → группы 3D-модели (шаблоны без суффикса стороны).
 * Покрывает все 18 `ARM_MUSCLES` + legacy `biceps_short` (канонизируется в `biceps_long`).
 * Группы без отдельного меша в каталоге не выдумываются: `shoulder` → `deltoid`/`shoulder_muscles`/`rotator_cuff`.
 */
export const ARM_MUSCLE_TO_ANATOMY: Readonly<Record<string, ArmMuscleAnatomyEntry>> = {
  wrist_flexors: { arm: ['forearm_muscles'] },
  wrist_extensors: { arm: ['forearm_muscles'] },
  pronators: { arm: ['forearm_muscles'] },
  supinators: { arm: ['forearm_muscles'] },
  risers: { arm: ['forearm_muscles'] },
  ulnar_deviators: { arm: ['forearm_muscles'] },
  radial_deviators: { arm: ['forearm_muscles'] },
  brachioradialis: { arm: ['forearm_muscles'] },
  brachialis: { arm: ['upper_arm_muscles'] },
  biceps_long: { arm: ['upper_arm_muscles'] },
  biceps_short: { arm: ['upper_arm_muscles'] },
  grip_support: { arm: ['forearm_muscles', 'hand_muscles'] },
  grip_pinch: { arm: ['forearm_muscles', 'hand_muscles'] },
  grip_crush: { arm: ['forearm_muscles', 'hand_muscles'] },
  thumb: { arm: ['forearm_muscles', 'hand_muscles'] },
  back_pressure: { arm: ['back_muscles'] },
  side_pressure: { arm: ['deltoid', 'shoulder_muscles', 'rotator_cuff'] },
  shoulder_stab: { arm: ['rotator_cuff', 'shoulder_muscles', 'deltoid'] },
  core_anchor: { arm: [], torso: ['abdominal_muscles'] },
};

/** Базовые группы мышц руки (для выбранной стороны) в фиксированном порядке. */
export const ARM_ANATOMY_BASE_MUSCLE_TEMPLATES: readonly string[] = [
  'shoulder_muscles',
  'deltoid',
  'rotator_cuff',
  'upper_arm_muscles',
  'forearm_muscles',
  'hand_muscles',
  'trapezius',
];

/** Кости руки/плечевого пояса (для выбранной стороны) в фиксированном порядке. */
export const ARM_ANATOMY_BASE_BONE_TEMPLATES: readonly string[] = ['humerus', 'forearm', 'hand', 'scapula', 'clavicle'];

export interface ArmTechniqueAnatomy {
  /** Все мышцы техники (arm + torso), без дублей: порядок arm → torso. */
  anatomyKeys: string[];
  /** Только ключи руки (то, что реально подсвечивается в 3D-руке). */
  armKeys: string[];
  /** Ключи торса (вне руки; в 3D-руке не подсвечиваются). */
  torsoKeys: string[];
  /** ARM-мышцы техники без отображения в каталоге (честная пометка). */
  unmappedMuscles: string[];
}

export interface ArmAnatomyFocus {
  /** Центр руки в координатах модели open-anatomy (метры). */
  target: [number, number, number];
  /** Рекомендуемая дистанция камеры (метры). */
  distance: number;
}

/** Нейтральная подпись 3D-модели (без брендов/лицензий источников). */
export const ARM_ANATOMY_BADGE_RU = '3D-анатомическая модель (локальный ассет)';
export const ARM_ANATOMY_BADGE_EN = '3D anatomical model (local asset)';

/** Подсказка управления сценой. */
export const ARM_ANATOMY_HINT_RU = 'Клик по группе мышц — выбор · перетаскивание — орбита · колесо — масштаб';
export const ARM_ANATOMY_HINT_EN = 'Click a muscle group to select · drag to orbit · wheel to zoom';

/** Fallback без WebGL; `{reason}` подставляется причиной недоступности (RU). */
export const ARM_ANATOMY_FALLBACK_RU =
  '3D-анатомия руки недоступна: {reason}. 3D-сцена отключена; группы мышц и подписи остаются в списке ниже — модель не подменяется примитивами.';
export const ARM_ANATOMY_FALLBACK_EN =
  'Arm 3D anatomy is unavailable in this environment: {reason}. The 3D scene is off; muscle groups and labels stay in the list below — the model is not replaced with primitives.';

/** Честная гранулярность модели: группы, а не отдельные мышцы; справочная анатомия, не диагноз. */
export const ARM_ANATOMY_GRANULARITY_RU =
  '3D-модель различает группы: плечо (бицепс/трицепс/брахиалис вместе), предплечье (пронаторы/супинаторы/сгибатели/разгибатели вместе), кисть и плечевой пояс; отдельные мышцы вроде бицепса или пронатора не разделяются; это справочная анатомия, не диагноз.';
export const ARM_ANATOMY_GRANULARITY_EN =
  'The 3D model distinguishes groups: upper arm (biceps/triceps/brachialis together), forearm (pronators/supinators/flexors/extensors together), hand and shoulder girdle; individual muscles such as the biceps or pronator are not separated; this is reference anatomy, not a diagnosis.';

/** Пометка про `core_anchor` (торс) вне 3D-руки. */
export const ARM_ANATOMY_EMPTY_TORSO_RU =
  'Кор / якорь (core_anchor) относится к торсу (мышцы живота) и в 3D-руке не подсвечивается — честная граница модели.';
export const ARM_ANATOMY_EMPTY_TORSO_EN =
  'Core / anchor (core_anchor) belongs to the torso (abdominal muscles) and is not highlighted in the arm 3D view — an honest model boundary.';

function ownEntry(muscle: string): ArmMuscleAnatomyEntry | undefined {
  if (!muscle || !Object.prototype.hasOwnProperty.call(ARM_MUSCLE_TO_ANATOMY, muscle)) return undefined;
  return ARM_MUSCLE_TO_ANATOMY[muscle];
}

/** Шаблон → реальный ключ каталога: парный `_l`/`_r` для стороны, иначе срединный ключ. */
function resolveTemplate(template: string, side: ArmAnatomySide): string | null {
  if (!template) return null;
  const sided = `${template}_${side}`;
  if (anatomyStructure(sided)) return sided;
  if (anatomyStructure(template)) return template;
  return null;
}

/** Ключи open-anatomy для ARM-мышцы выбранной стороны (arm → torso, без дублей). */
export function armMuscleAnatomyKeys(muscle: string, side: ArmAnatomySide): string[] {
  const entry = ownEntry(muscle);
  if (!entry) return [];
  const out: string[] = [];
  for (const template of entry.arm) {
    const key = resolveTemplate(template, side);
    if (key && !out.includes(key)) out.push(key);
  }
  for (const template of entry.torso ?? []) {
    const key = resolveTemplate(template, side);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

/** Группы 3D-модели для техники армрестлинга (hook/toproll/press) на выбранной стороне. */
export function armTechniqueAnatomyKeys(techniqueId: string, side: ArmAnatomySide): ArmTechniqueAnatomy {
  const armKeys: string[] = [];
  const torsoKeys: string[] = [];
  const unmappedMuscles: string[] = [];
  const technique = ARM_WRESTLING_TECHNIQUES.find((t) => t.id === techniqueId);
  if (!technique) return { anatomyKeys: [], armKeys, torsoKeys, unmappedMuscles };
  for (const muscle of technique.muscles) {
    const entry = ownEntry(muscle);
    if (!entry) {
      if (!unmappedMuscles.includes(muscle)) unmappedMuscles.push(muscle);
      continue;
    }
    let mapped = 0;
    for (const template of entry.arm) {
      const key = resolveTemplate(template, side);
      if (!key) continue;
      mapped += 1;
      if (!armKeys.includes(key)) armKeys.push(key);
    }
    for (const template of entry.torso ?? []) {
      const key = resolveTemplate(template, side);
      if (!key) continue;
      mapped += 1;
      if (!torsoKeys.includes(key)) torsoKeys.push(key);
    }
    if (mapped === 0 && !unmappedMuscles.includes(muscle)) unmappedMuscles.push(muscle);
  }
  const anatomyKeys: string[] = [...armKeys];
  for (const key of torsoKeys) if (!anatomyKeys.includes(key)) anatomyKeys.push(key);
  return { anatomyKeys, armKeys, torsoKeys, unmappedMuscles };
}

/**
 * Ключи, видимые в 3D-руке: базовый набор мышц руки + кости выбранной стороны,
 * затем дополнительные highlightKeys (включая `back_muscles_*`, `chest_muscles_*`,
 * `abdominal_muscles`) без дублей в детерминированном порядке.
 */
export function armAnatomyVisibleKeys(side: ArmAnatomySide, highlightKeys?: readonly string[]): string[] {
  const out: string[] = [];
  for (const template of [...ARM_ANATOMY_BASE_MUSCLE_TEMPLATES, ...ARM_ANATOMY_BASE_BONE_TEMPLATES]) {
    const key = resolveTemplate(template, side);
    if (key && !out.includes(key)) out.push(key);
  }
  for (const key of highlightKeys ?? []) {
    if (typeof key === 'string' && key && !out.includes(key)) out.push(key);
  }
  return out;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function jointAnchor(key: string, sex: AnatomySex): [number, number, number] | null {
  const structure = anatomyStructure(key);
  if (!structure) return null;
  const anchor = sex === 'female' ? (structure.anchorFemale ?? structure.anchor) : structure.anchor;
  if (!anchor || anchor.length !== 3) return null;
  const [x, y, z] = anchor;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [x, y, z];
}

/**
 * Центр руки и дистанция камеры по якорям каталога (`shoulder_*`, `elbow_*`, `wrist_*`);
 * для female берётся `anchorFemale` (fallback на общий anchor). Дистанция — от длины
 * цепочки плечо–локоть–кисть (≈1.0–1.45 м): вертикальный FOV 38° и кадр 52vh должны
 * вмещать руку целиком от плеча до кисти с небольшим запасом (проверено визуальным QA).
 */
export function armAnatomyFocus(side: ArmAnatomySide, sex: AnatomySex): ArmAnatomyFocus {
  const shoulder = jointAnchor(`shoulder_${side}`, sex);
  const elbow = jointAnchor(`elbow_${side}`, sex);
  const wrist = jointAnchor(`wrist_${side}`, sex);
  if (!shoulder || !elbow || !wrist) {
    return { target: [0, 1.1, 0], distance: 1.2 };
  }
  const target: [number, number, number] = [
    round4((shoulder[0] + elbow[0] + wrist[0]) / 3),
    round4((shoulder[1] + elbow[1] + wrist[1]) / 3),
    round4((shoulder[2] + elbow[2] + wrist[2]) / 3),
  ];
  const upperArm = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1], elbow[2] - shoulder[2]);
  const forearm = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]);
  const distance = Math.max(1.0, Math.min(1.45, round4((upperArm + forearm) * 2.4)));
  return { target, distance };
}

/** Подпись группы open-anatomy: RU из словаря приложения, EN из метки каталога. */
export function armAnatomyGroupLabel(key: string, locale: 'ru' | 'en' = 'ru'): string {
  if (!key) return '';
  if (locale === 'en') {
    const structure = anatomyStructure(key);
    return structure?.label || key;
  }
  return anatomyLabelRu(key);
}
