/**
 * open-anatomy-map.ts — чистый слой данных для качественной 3D-анатомии open-anatomy-3d
 * (BodyParts3D/HuBMAP/MakeHuman; каталог 147 структур, 41 группа мышц).
 *
 * Без DOM: русские подписи систем/мышц, маппинг anatomy-key ↔ groupId каталога движка
 * (`full-body-muscles.json`, 107 пучков), агрегация активации/натяжения по группам мышц
 * и выбор представителя-пучка для клика по 3D-мышце. Детерминированно, без выдуманных чисел:
 * если у группы движка нет отдельного меша в open-anatomy — маппинг пустой (не подменяем).
 */
import type { FullBodyFrame } from '../../engines/biomechanics/full-body';
import rawCatalog from './open-anatomy-catalog.json';
import rawMuscles from './full-body-muscles.json';

export type AnatomySystemKey = 'skin' | 'skeleton' | 'muscles' | 'organs' | 'vessels' | 'nerves' | 'joints';
export type AnatomySex = 'male' | 'female';
export type AnatomyActivationMode = 'activation' | 'tension';

export interface OpenAnatomyStructure {
  key: string;
  label: string;
  system: string;
  category: string;
  color: string;
  anchor?: [number, number, number];
  anchorFemale?: [number, number, number];
  sex?: AnatomySex;
}

/** Каталог open-anatomy-3d: 147 структур (128–133 мешей + 12 joint-якорей). */
export const OPEN_ANATOMY_CATALOG: readonly OpenAnatomyStructure[] = rawCatalog as unknown as OpenAnatomyStructure[];

/** Быстрый доступ к структуре по ключу (ключ = имя листа-меша в GLB). */
export const OPEN_ANATOMY_BY_KEY: Readonly<Record<string, OpenAnatomyStructure>> = (() => {
  const out: Record<string, OpenAnatomyStructure> = {};
  for (const s of OPEN_ANATOMY_CATALOG) out[s.key] = s;
  return out;
})();

/** Русские подписи систем (групп верхнего уровня GLB: skin/skeleton/muscles/organs/vessels/nerves). */
export const ANATOMY_SYSTEM_LABELS_RU: Record<string, string> = {
  skin: 'Кожа',
  skeleton: 'Скелет',
  muscles: 'Мышцы',
  organs: 'Органы',
  vessels: 'Сосуды',
  nerves: 'Нервы',
  joints: 'Суставы (якоря каталога)',
};

/** Английские подписи систем (групп верхнего уровня GLB: skin/skeleton/muscles/organs/vessels/nerves/joints). */
export const ANATOMY_SYSTEM_LABELS_EN: Readonly<Record<string, string>> = {
  skin: 'Skin',
  skeleton: 'Skeleton',
  muscles: 'Muscles',
  organs: 'Organs',
  vessels: 'Vessels',
  nerves: 'Nerves',
  joints: 'Joints (catalog anchors)',
};

/** Русские подписи категорий каталога (поле `category` структур open-anatomy). */
export const ANATOMY_CATEGORY_LABELS_RU: Readonly<Record<string, string>> = {
  Musculoskeletal: 'Опорно-двигательный аппарат',
  Cardiovascular: 'Сердечно-сосудистая система',
  Reproductive: 'Репродуктивная система',
  Respiratory: 'Дыхательная система',
  Digestive: 'Пищеварительная система',
  'Renal / Urinary': 'Мочевыделительная система',
  Neurological: 'Нервная система',
  Endocrine: 'Эндокринная система',
  'Oral / ENT': 'Полость рта и ЛОР-органы',
  'Eye / Sensory': 'Органы зрения и сенсорные системы',
  'Immune / Lymphatic': 'Иммунная и лимфатическая система',
  Skin: 'Кожа',
};

/** Английские подписи категорий каталога (поле `category` структур open-anatomy). */
export const ANATOMY_CATEGORY_LABELS_EN: Readonly<Record<string, string>> = {
  Musculoskeletal: 'Musculoskeletal',
  Cardiovascular: 'Cardiovascular',
  Reproductive: 'Reproductive',
  Respiratory: 'Respiratory',
  Digestive: 'Digestive',
  'Renal / Urinary': 'Renal / Urinary',
  Neurological: 'Neurological',
  Endocrine: 'Endocrine',
  'Oral / ENT': 'Oral / ENT',
  'Eye / Sensory': 'Eye / Sensory',
  'Immune / Lymphatic': 'Immune / Lymphatic',
  Skin: 'Skin',
};

/** Русские подписи 41 мышечной группы open-anatomy (L/R — сторона тела). */
export const ANATOMY_LABELS_RU: Readonly<Record<string, string>> = {
  abdominal_muscles: 'Мышцы живота',
  back_muscles_l: 'Мышцы спины (слева)',
  back_muscles_r: 'Мышцы спины (справа)',
  calf_l: 'Икроножные/камбаловидные (слева)',
  calf_r: 'Икроножные/камбаловидные (справа)',
  chest_muscles_l: 'Грудные мышцы (слева)',
  chest_muscles_r: 'Грудные мышцы (справа)',
  deltoid_l: 'Дельтовидные (слева)',
  deltoid_r: 'Дельтовидные (справа)',
  diaphragm: 'Диафрагма',
  foot_muscles_l: 'Мышцы стопы (слева)',
  foot_muscles_r: 'Мышцы стопы (справа)',
  forearm_muscles_l: 'Мышцы предплечья (слева)',
  forearm_muscles_r: 'Мышцы предплечья (справа)',
  gluteal_l: 'Ягодичные (слева)',
  gluteal_r: 'Ягодичные (справа)',
  hamstrings_l: 'Задняя поверхность бедра (слева)',
  hamstrings_r: 'Задняя поверхность бедра (справа)',
  hand_muscles_l: 'Мышцы кисти (слева)',
  hand_muscles_r: 'Мышцы кисти (справа)',
  iliopsoas_l: 'Подвздошно-поясничная (слева)',
  iliopsoas_r: 'Подвздошно-поясничная (справа)',
  adductors_l: 'Приводящие мышцы (слева)',
  adductors_r: 'Приводящие мышцы (справа)',
  intercostals_l: 'Межрёберные (слева)',
  intercostals_r: 'Межрёберные (справа)',
  neck_muscles_l: 'Мышцы шеи (слева)',
  neck_muscles_r: 'Мышцы шеи (справа)',
  pelvic_floor: 'Мышцы тазового дна',
  quadriceps_l: 'Квадрицепс (левый)',
  quadriceps_r: 'Квадрицепс (правый)',
  rotator_cuff_l: 'Ротаторная манжета (слева)',
  rotator_cuff_r: 'Ротаторная манжета (справа)',
  shin_muscles_l: 'Мышцы голени — передняя группа (слева)',
  shin_muscles_r: 'Мышцы голени — передняя группа (справа)',
  shoulder_muscles_l: 'Мышцы плечевого пояса (слева)',
  shoulder_muscles_r: 'Мышцы плечевого пояса (справа)',
  trapezius_l: 'Трапециевидные (слева)',
  trapezius_r: 'Трапециевидные (справа)',
  upper_arm_muscles_l: 'Мышцы плеча — бицепс/трицепс (слева)',
  upper_arm_muscles_r: 'Мышцы плеча — бицепс/трицепс (справа)',
};

/** Английские подписи 41 мышечной группы open-anatomy (английские метки каталога; L/R — сторона тела). */
export const ANATOMY_LABELS_EN: Readonly<Record<string, string>> = {
  abdominal_muscles: 'Abdominal Wall Muscles',
  back_muscles_l: 'Back Muscles (L)',
  back_muscles_r: 'Back Muscles (R)',
  calf_l: 'Calf Muscles (L)',
  calf_r: 'Calf Muscles (R)',
  chest_muscles_l: 'Chest (Pectoral) Muscle (L)',
  chest_muscles_r: 'Chest (Pectoral) Muscle (R)',
  deltoid_l: 'Deltoid (Shoulder) (L)',
  deltoid_r: 'Deltoid (Shoulder) (R)',
  diaphragm: 'Diaphragm',
  foot_muscles_l: 'Foot Muscles (L)',
  foot_muscles_r: 'Foot Muscles (R)',
  forearm_muscles_l: 'Forearm Muscles (L)',
  forearm_muscles_r: 'Forearm Muscles (R)',
  gluteal_l: 'Gluteal Muscles (L)',
  gluteal_r: 'Gluteal Muscles (R)',
  hamstrings_l: 'Hamstrings (Back Thigh) (L)',
  hamstrings_r: 'Hamstrings (Back Thigh) (R)',
  hand_muscles_l: 'Hand Muscles (L)',
  hand_muscles_r: 'Hand Muscles (R)',
  iliopsoas_l: 'Hip Flexor (Iliopsoas) (L)',
  iliopsoas_r: 'Hip Flexor (Iliopsoas) (R)',
  adductors_l: 'Inner Thigh (Adductors) (L)',
  adductors_r: 'Inner Thigh (Adductors) (R)',
  intercostals_l: 'Intercostal Muscles (L)',
  intercostals_r: 'Intercostal Muscles (R)',
  neck_muscles_l: 'Neck Muscles (L)',
  neck_muscles_r: 'Neck Muscles (R)',
  pelvic_floor: 'Pelvic Floor',
  quadriceps_l: 'Quadriceps (Front Thigh) (L)',
  quadriceps_r: 'Quadriceps (Front Thigh) (R)',
  rotator_cuff_l: 'Rotator Cuff (L)',
  rotator_cuff_r: 'Rotator Cuff (R)',
  shin_muscles_l: 'Shin Muscles (L)',
  shin_muscles_r: 'Shin Muscles (R)',
  shoulder_muscles_l: 'Shoulder Girdle Muscles (L)',
  shoulder_muscles_r: 'Shoulder Girdle Muscles (R)',
  trapezius_l: 'Trapezius (L)',
  trapezius_r: 'Trapezius (R)',
  upper_arm_muscles_l: 'Upper Arm Muscles (L)',
  upper_arm_muscles_r: 'Upper Arm Muscles (R)',
};

/** 41 ключ мышц каталога (порядок каталога: сначала срединные, затем парные). */
export const ANATOMY_MUSCLE_KEYS: readonly string[] = OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'muscles').map(
  (s) => s.key,
);

/**
 * groupId каталога движка (full-body-muscles.json) → ключи мышц open-anatomy.
 * Покрыто 24 из 28 групп; `shoulder` (teres_major/coracobrachialis — не дельты; дельты это
 * `deltoids`), `mastication`, `deep_hip_rotators`, `hip` не имеют отдельного меша в списке
 * 41 мышцы open-anatomy — маппинг пустой (не выдумываем соответствие и не подменяем дельты).
 */
export const ANATOMY_GROUP_TO_KEYS: Readonly<Record<string, readonly string[]>> = {
  quadriceps: ['quadriceps_l', 'quadriceps_r'],
  glutes: ['gluteal_l', 'gluteal_r'],
  adductors: ['adductors_l', 'adductors_r'],
  hamstrings: ['hamstrings_l', 'hamstrings_r'],
  spinal_erectors: ['back_muscles_l', 'back_muscles_r'],
  lats: ['back_muscles_l', 'back_muscles_r'],
  deep_spine: ['back_muscles_l', 'back_muscles_r'],
  traps: ['trapezius_l', 'trapezius_r'],
  chest: ['chest_muscles_l', 'chest_muscles_r'],
  deltoids: ['deltoid_l', 'deltoid_r'],
  shoulder: [],
  biceps: ['upper_arm_muscles_l', 'upper_arm_muscles_r'],
  triceps: ['upper_arm_muscles_l', 'upper_arm_muscles_r'],
  calves: ['calf_l', 'calf_r'],
  neck: ['neck_muscles_l', 'neck_muscles_r'],
  abdominals: ['abdominal_muscles'],
  thorax: ['intercostals_l', 'intercostals_r', 'diaphragm'],
  shoulder_girdle: ['shoulder_muscles_l', 'shoulder_muscles_r'],
  rotator_cuff: ['rotator_cuff_l', 'rotator_cuff_r'],
  forearm: ['forearm_muscles_l', 'forearm_muscles_r'],
  hand_intrinsic: ['hand_muscles_l', 'hand_muscles_r'],
  hip_flexors: ['iliopsoas_l', 'iliopsoas_r'],
  pelvic_floor: ['pelvic_floor'],
  lower_leg: ['shin_muscles_l', 'shin_muscles_r'],
  foot_intrinsic: ['foot_muscles_l', 'foot_muscles_r'],
};

/** Обратный маппинг: ключ мышцы open-anatomy → groupId каталога движка. */
export const ANATOMY_TO_GROUP_IDS: Readonly<Record<string, readonly string[]>> = (() => {
  const out: Record<string, string[]> = {};
  for (const key of ANATOMY_MUSCLE_KEYS) out[key] = [];
  for (const groupId of Object.keys(ANATOMY_GROUP_TO_KEYS)) {
    for (const key of ANATOMY_GROUP_TO_KEYS[groupId]) {
      if (out[key]) out[key].push(groupId);
    }
  }
  return out;
})();

interface RawFullBodyMuscle {
  bundleId?: string;
  groupId?: string;
}

const FULL_BODY_MUSCLES: readonly RawFullBodyMuscle[] = Array.isArray(
  (rawMuscles as { muscles?: RawFullBodyMuscle[] }).muscles,
)
  ? ((rawMuscles as { muscles?: RawFullBodyMuscle[] }).muscles as RawFullBodyMuscle[])
  : [];

/** Все 107 пучков каталога движка в порядке full-body-muscles.json. */
export const FULL_BODY_BUNDLE_IDS: readonly string[] = FULL_BODY_MUSCLES.map((m) => String(m.bundleId ?? '')).filter(
  Boolean,
);

const BUNDLE_TO_GROUP: Readonly<Record<string, string>> = (() => {
  const out: Record<string, string> = {};
  for (const m of FULL_BODY_MUSCLES) {
    if (typeof m.bundleId === 'string' && m.bundleId && typeof m.groupId === 'string' && m.groupId) {
      out[m.bundleId] = m.groupId;
    }
  }
  return out;
})();

/** Внутренняя карта groupId → bundleId[] в порядке full-body-muscles.json (без потери дублей групп). */
const BUNDLES_BY_GROUP: Readonly<Record<string, readonly string[]>> = (() => {
  const out: Record<string, string[]> = {};
  for (const m of FULL_BODY_MUSCLES) {
    if (typeof m.bundleId === 'string' && m.bundleId && typeof m.groupId === 'string' && m.groupId) {
      (out[m.groupId] ??= []).push(m.bundleId);
    }
  }
  return out;
})();

/** Нейтральная подпись 3D-модели для UI (без внешних URL и названий источников). */
export const OPEN_ANATOMY_ATTRIBUTION_RU = '3D-анатомическая модель (локальные ассеты, офлайн)';

/** Дисклеймер анатомической справки (не диагноз). */
export const OPEN_ANATOMY_DISCLAIMER_RU =
  'Анатомическая справка; не диагноз и не медицинская рекомендация. Модель для образования и визуализации.';

/** Нейтральная подпись 3D-модели для UI (EN; без внешних URL и названий источников). */
export const OPEN_ANATOMY_ATTRIBUTION_EN = '3D anatomical model (local assets, offline)';

/** Дисклеймер анатомической справки (EN; не диагноз). */
export const OPEN_ANATOMY_DISCLAIMER_EN =
  'Anatomical reference; not a diagnosis or medical recommendation. The model is for education and visualization.';

/** Статистика каталога (для подписей UI, без вычислений в рендере). */
export const OPEN_ANATOMY_STATS = {
  structures: OPEN_ANATOMY_CATALOG.length,
  muscles: ANATOMY_MUSCLE_KEYS.length,
  joints: OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'joints').length,
  skeleton: OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'skeleton').length,
  organs: OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'organs').length,
  vessels: OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'vessels').length,
  nerves: OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'nerves').length,
  skin: OPEN_ANATOMY_CATALOG.filter((s) => s.system === 'skin').length,
  mappedGroups: Object.values(ANATOMY_GROUP_TO_KEYS).filter((keys) => keys.length > 0).length,
  bundleCount: FULL_BODY_BUNDLE_IDS.length,
} as const;

/** Покрытие 107 пучков движка группами HQ-анатомии (41 ключ мышц / 147 структур каталога). */
export interface OpenAnatomyBundleCoverage {
  totalBundles: number;
  mappedBundles: number;
  unmappedBundles: number;
  totalGroups: number;
  mappedGroups: number;
  unmappedGroups: Array<{ groupId: string; bundleCount: number; bundleIds: string[] }>;
}

/**
 * Покрытие пучков движка (full-body-muscles.json, 107) группами open-anatomy (41 ключ мышц):
 * mapped-пучки относятся к группам с мешем, unmapped — к группам без отдельного меша
 * (deep_hip_rotators, hip, mastication, shoulder); считается из данных, не хардкод.
 */
export const OPEN_ANATOMY_BUNDLE_COVERAGE: OpenAnatomyBundleCoverage = (() => {
  const groupIds = Object.keys(BUNDLES_BY_GROUP).sort();
  const unmappedGroups = groupIds
    .filter((groupId) => anatomyKeysForGroupId(groupId).length === 0)
    .map((groupId) => {
      const bundleIds = [...BUNDLES_BY_GROUP[groupId]];
      return { groupId, bundleCount: bundleIds.length, bundleIds };
    });
  const totalBundles = FULL_BODY_BUNDLE_IDS.length;
  const unmappedBundles = unmappedGroups.reduce((sum, g) => sum + g.bundleCount, 0);
  return {
    totalBundles,
    mappedBundles: totalBundles - unmappedBundles,
    unmappedBundles,
    totalGroups: groupIds.length,
    mappedGroups: groupIds.length - unmappedGroups.length,
    unmappedGroups,
  };
})();

/** Структура каталога по ключу (или null). */
export function anatomyStructure(key: string | null | undefined): OpenAnatomyStructure | null {
  if (!key || !Object.prototype.hasOwnProperty.call(OPEN_ANATOMY_BY_KEY, key)) return null;
  return OPEN_ANATOMY_BY_KEY[key] ?? null;
}

/** Русская подпись мышцы/структуры; для неизвестного ключа — оригинальная метка каталога или сам ключ. */
export function anatomyLabelRu(key: string): string {
  const own = (obj: object, k: string) => Object.prototype.hasOwnProperty.call(obj, k);
  if (own(ANATOMY_LABELS_RU, key)) return ANATOMY_LABELS_RU[key];
  if (own(OPEN_ANATOMY_BY_KEY, key)) return OPEN_ANATOMY_BY_KEY[key]?.label ?? key;
  return key;
}

/** Русская подпись системы (skin/skeleton/muscles/organs/vessels/nerves/joints). */
export function anatomySystemRu(system: string): string {
  if (Object.prototype.hasOwnProperty.call(ANATOMY_SYSTEM_LABELS_RU, system)) return ANATOMY_SYSTEM_LABELS_RU[system];
  return system;
}

/** Русская подпись категории структуры; для неизвестной категории — оригинал каталога. */
export function anatomyCategoryRu(category: string): string {
  if (Object.prototype.hasOwnProperty.call(ANATOMY_CATEGORY_LABELS_RU, category)) {
    return ANATOMY_CATEGORY_LABELS_RU[category];
  }
  return category;
}

/** Английская подпись мышцы/структуры: словарь 41 группы → метка каталога → сам ключ. */
export function anatomyLabelEn(key: string): string {
  if (Object.prototype.hasOwnProperty.call(ANATOMY_LABELS_EN, key)) return ANATOMY_LABELS_EN[key];
  if (Object.prototype.hasOwnProperty.call(OPEN_ANATOMY_BY_KEY, key)) return OPEN_ANATOMY_BY_KEY[key]?.label ?? key;
  return key;
}

/** Английская подпись системы (skin/skeleton/muscles/organs/vessels/nerves/joints). */
export function anatomySystemEn(system: string): string {
  if (Object.prototype.hasOwnProperty.call(ANATOMY_SYSTEM_LABELS_EN, system)) return ANATOMY_SYSTEM_LABELS_EN[system];
  return system;
}

/** Английская подпись категории структуры; для неизвестной категории — оригинал каталога. */
export function anatomyCategoryEn(category: string): string {
  if (Object.prototype.hasOwnProperty.call(ANATOMY_CATEGORY_LABELS_EN, category)) {
    return ANATOMY_CATEGORY_LABELS_EN[category];
  }
  return category;
}

/**
 * Центр масс из системы FullBodyFrame (x вперёд, y вверх, z вправо; `z>0` — правая сторона)
 * в систему модели open-anatomy (x влево, y вверх, z вперёд, модель лицом к +Z; левая сторона = +X,
 * ср. `shoulder_l.anchor.x = +0.1669`): `open = (−z, y, x)`.
 * Нечисловые/неконечные координаты → null.
 */
export function comToOpenAnatomyPosition(
  com: { x: number; y: number; z: number } | null | undefined,
): { x: number; y: number; z: number } | null {
  if (!com) return null;
  const { x, y, z } = com;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return { x: z === 0 ? 0 : -z, y, z: x };
}

function ownKey<T>(obj: Readonly<Record<string, T>>, key: string | null | undefined): T | undefined {
  if (!key || !Object.prototype.hasOwnProperty.call(obj, key)) return undefined;
  return obj[key];
}

/** Цвет структуры из каталога (для органов/сосудов/нервов); null — если ключа нет. */
export function anatomyColor(key: string): string | null {
  return ownKey(OPEN_ANATOMY_BY_KEY, key)?.color ?? null;
}

/** Система структуры по ключу; null — если ключа нет. */
export function anatomySystemOf(key: string | null | undefined): string | null {
  return ownKey(OPEN_ANATOMY_BY_KEY, key)?.system ?? null;
}

/** groupId движка → ключи мышц open-anatomy (пустой массив, если группа не представлена мешем). */
export function anatomyKeysForGroupId(groupId: string | null | undefined): string[] {
  const keys = ownKey(ANATOMY_GROUP_TO_KEYS, groupId);
  return keys ? [...keys] : [];
}

/** Ключ мышцы open-anatomy → groupId движка. */
export function groupIdsForAnatomyKey(key: string): string[] {
  const groups = ownKey(ANATOMY_TO_GROUP_IDS, key);
  return groups ? [...groups] : [];
}

/** bundleId → groupId (из full-body-muscles.json); null, если пучок неизвестен. */
export function groupIdForBundleId(bundleId: string | null | undefined): string | null {
  return ownKey(BUNDLE_TO_GROUP, bundleId) ?? null;
}

/** Пучки движка группы (bundleId в порядке full-body-muscles.json); [] для неизвестной/пустой группы. */
export function bundleIdsForGroupId(groupId: string | null | undefined): string[] {
  const ids = ownKey(BUNDLES_BY_GROUP, groupId);
  return Array.isArray(ids) ? [...ids] : [];
}

/**
 * Все уникальные пучки движка для ключа мышцы open-anatomy (по группам ключа, в порядке
 * FULL_BODY_BUNDLE_IDS); [] для неизвестного ключа.
 */
export function bundleIdsForAnatomyKey(key: string | null | undefined): string[] {
  if (!key) return [];
  const groups = groupIdsForAnatomyKey(key);
  if (groups.length === 0) return [];
  const groupSet = new Set(groups);
  return FULL_BODY_BUNDLE_IDS.filter((bundleId) => {
    const groupId = BUNDLE_TO_GROUP[bundleId];
    return !!groupId && groupSet.has(groupId);
  });
}

/**
 * Активация по 41 мышечной группе open-anatomy из кадра полного тела (0..1):
 * для каждой группы движка берётся максимум по её пучкам (`activationNorm` или `tensionNorm`
 * с fallback на второе поле). Парные L/R-ключи получают одну и ту же группу; срединные
 * (`abdominal_muscles`, `pelvic_floor`, `diaphragm`) — соответствующие группы.
 * Незаявленные/idle пучки дают 0; неизвестные группы игнорируются.
 */
export function activationByAnatomyKey(
  frame: FullBodyFrame | null | undefined,
  mode: AnatomyActivationMode = 'activation',
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of ANATOMY_MUSCLE_KEYS) out[key] = 0;
  if (!frame || !Array.isArray(frame.muscles)) return out;

  const byGroup: Record<string, number> = {};
  for (const m of frame.muscles) {
    const groupId = typeof m.groupId === 'string' ? m.groupId : '';
    if (!groupId || !(groupId in ANATOMY_GROUP_TO_KEYS)) continue;
    const primary = mode === 'tension' ? m.tensionNorm : m.activationNorm;
    const fallback = mode === 'tension' ? m.activationNorm : m.tensionNorm;
    const raw = typeof primary === 'number' && Number.isFinite(primary) ? primary : fallback;
    const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
    if (!(groupId in byGroup) || value > byGroup[groupId]) byGroup[groupId] = value;
  }

  for (const key of ANATOMY_MUSCLE_KEYS) {
    let best = 0;
    const groups = ANATOMY_TO_GROUP_IDS[key] ?? [];
    for (const groupId of groups) {
      const value = byGroup[groupId] ?? 0;
      if (value > best) best = value;
    }
    out[key] = best;
  }
  return out;
}

/**
 * Представитель-пучок для клика по мышце open-anatomy:
 * 1) первый заявленный пучок (declaredBundleIds) с подходящим groupId;
 * 2) иначе первый пучок из FULL_BODY_BUNDLE_IDS с этим groupId;
 * 3) иначе null (у мышцы нет группы движка — ничего не подменяем).
 */
export function representativeBundleIdForAnatomyKey(
  key: string,
  declaredBundleIds?: readonly string[] | null,
): string | null {
  const groups = groupIdsForAnatomyKey(key);
  if (groups.length === 0) return null;
  const groupSet = new Set(groups);
  if (declaredBundleIds && declaredBundleIds.length > 0) {
    for (const bundleId of declaredBundleIds) {
      const groupId = BUNDLE_TO_GROUP[bundleId];
      if (groupId && groupSet.has(groupId)) return bundleId;
    }
  }
  for (const bundleId of FULL_BODY_BUNDLE_IDS) {
    const groupId = BUNDLE_TO_GROUP[bundleId];
    if (groupId && groupSet.has(groupId)) return bundleId;
  }
  return null;
}

export interface AnatomySelectionInput {
  /** Прямой выбор мышцы (вкладка «Анатомия»). */
  selectedAnatomyKey?: string | null;
  /** Выбранный пучок Motion Studio (bundleId) → его groupId → ключи мышц. */
  selectedBundleId?: string | null;
}

/**
 * Какие мышцы open-anatomy подсвечивать amber:
 * прямой ключ (если валиден) имеет приоритет; иначе bundleId → groupId → ключи группы.
 * Если у группы нет меша — пустой массив (подсветки нет, но данные пучка в UI остаются).
 */
export function isAnatomyMuscleKey(key: string | null | undefined): boolean {
  return !!key && ANATOMY_MUSCLE_KEYS.includes(key);
}

export function selectedAnatomyKeys(selection: AnatomySelectionInput): string[] {
  const direct = selection.selectedAnatomyKey;
  if (direct) {
    return isAnatomyMuscleKey(direct) ? [direct] : [];
  }
  const bundleId = selection.selectedBundleId;
  if (bundleId) {
    return anatomyKeysForGroupId(groupIdForBundleId(bundleId));
  }
  return [];
}
