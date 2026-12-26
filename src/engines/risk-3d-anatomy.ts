/**
 * risk-3d-anatomy.ts — анатомические данные для 3D-вкладки «Риски → 3D модель».
 *
 * Чистые данные и функции (без three/WebGL): тестируются в jsdom/node.
 *
 * Источники и лицензии:
 *  - public/organs/risk-anatomy-{male,female}.glb — компактные паки из
 *    open-anatomy-3d (MervinR07, CC BY 4.0): BodyParts3D (DBCLS, CC BY 4.0),
 *    HRA/HuBMAP 3D Reference Organs (CC BY 4.0), тело female — MakeHuman (CC0).
 *    Слои: кожа (полупрозрачный силуэт), 41 группа мышц (экорше-атлет),
 *    все органы (34/39, включая мозг) в реальном анатомическом пространстве
 *    (метры, Y вверх, +Z — перед, +X — левая сторона тела). Собрано скриптом
 *    scripts/build-risk-organs.mjs.
 *
 * Модель масштабируется по росту эталонной фигуры в локальные единицы сцены
 * высотой 2 (y ∈ [−1, +1]):
 *   local = metric × (2 / referenceHeightM) − 1
 * при этом x/z остаются в метрах × тот же масштаб (центр по оси X/Z уже 0).
 */
import type { TzSpecOrganResult } from './risk-engine-tz-spec';

export type RiskSystemId = 'cardio' | 'hepatic' | 'renal' | 'cns' | 'reproductive' | 'hematologic';

export const RISK_SYSTEM_IDS: readonly RiskSystemId[] = [
  'cardio',
  'hepatic',
  'renal',
  'cns',
  'reproductive',
  'hematologic',
] as const;

export interface OrganPackSpec {
  sex: 'male' | 'female';
  /** путь от public/ (в коде резолвится через assetUrl) */
  url: string;
  /** измеренный рост эталонной фигуры open-anatomy-3d (метры) */
  referenceHeightM: number;
  /** число органов в упаке (страж целостности) */
  organCount: number;
  /** число групп мышц (экорше) в упаке */
  muscleCount: number;
  /** число костей скелета в упаке */
  skeletonCount: number;
}

/** Высота модели в локальных единицах сцены (y от −1 до +1). */
export const BODYBUILDER_HEIGHT_UNITS = 2;

export const ORGAN_PACKS: Record<'male' | 'female', OrganPackSpec> = {
  male: {
    sex: 'male',
    url: '/organs/risk-anatomy-male.glb',
    referenceHeightM: 1.719,
    organCount: 34,
    muscleCount: 41,
    skeletonCount: 28,
  },
  female: {
    sex: 'female',
    url: '/organs/risk-anatomy-female.glb',
    referenceHeightM: 1.62,
    organCount: 39,
    muscleCount: 41,
    skeletonCount: 28,
  },
};

export interface OrganPackTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

/** Преобразование метрического пространства open-anatomy-3d в локальное пространство тела. */
export function organPackTransform(sex: 'male' | 'female'): OrganPackTransform {
  const pack = ORGAN_PACKS[sex] || ORGAN_PACKS.male;
  const scale = BODYBUILDER_HEIGHT_UNITS / pack.referenceHeightM;
  return { scale, offsetX: 0, offsetY: -1, offsetZ: 0 };
}

/** Точка из метрического пространства пака → локальные координаты тела. */
export function mapOrganPackPoint(
  sex: 'male' | 'female',
  p: readonly [number, number, number],
): [number, number, number] {
  const t = organPackTransform(sex);
  return [p[0] * t.scale + t.offsetX, p[1] * t.scale + t.offsetY, p[2] * t.scale + t.offsetZ];
}

/**
 * Система ТЗ для органа из пака. Ключи — имена узлов (органов) в GLB
 * open-anatomy-3d; органы вне таблицы рисуются нейтральным анатомическим цветом.
 */
export const ORGAN_SYSTEM: Record<string, RiskSystemId> = {
  // ЦНС
  brain: 'cns',
  cerebellum: 'cns',
  brainstem: 'cns',
  pituitary: 'cns',
  // Сердечно-сосудистая
  heart: 'cardio',
  // Печень / желчевыводящие
  liver: 'hepatic',
  gallbladder: 'hepatic',
  // Почки и мочевыделение + надпочечники (нейроэндокринный/водно-солевой контур)
  kidney_l: 'renal',
  kidney_r: 'renal',
  ureter_l: 'renal',
  ureter_r: 'renal',
  bladder: 'renal',
  adrenal_l: 'renal',
  adrenal_r: 'renal',
  // Гематология / иммунитет (селезёнка)
  spleen: 'hematologic',
  // Репродуктивная / HPG-ось
  reproductive: 'reproductive',
  prostate: 'reproductive',
  uterus: 'reproductive',
  ovary_l: 'reproductive',
  ovary_r: 'reproductive',
  fallopian_tubes: 'reproductive',
  vagina: 'reproductive',
};

export const SYSTEM_ORGAN_KEYS: Record<RiskSystemId, readonly string[]> = {
  cns: ['brain', 'cerebellum', 'brainstem', 'pituitary'],
  cardio: ['heart'],
  hepatic: ['liver', 'gallbladder'],
  renal: ['kidney_l', 'kidney_r', 'ureter_l', 'ureter_r', 'bladder', 'adrenal_l', 'adrenal_r'],
  hematologic: ['spleen'],
  reproductive: ['reproductive', 'prostate', 'uterus', 'ovary_l', 'ovary_r', 'fallopian_tubes', 'vagina'],
};

/**
 * Орган-якорь для выноски системы: линия ведёт к конкретному органу, а не к
 * центру ограничивающей коробки всей системы (у почек туда попадали бы уретеры
 * и мочевой пузырь). Первый существующий ключ из списка выигрывает.
 */
export const SYSTEM_ANCHOR_KEYS: Record<RiskSystemId, readonly string[]> = {
  cns: ['brain', 'cerebellum', 'brainstem', 'pituitary'],
  cardio: ['heart'],
  hepatic: ['liver', 'gallbladder'],
  renal: ['kidney_l', 'kidney_r', 'adrenal_l', 'adrenal_r'],
  hematologic: ['spleen'],
  reproductive: ['reproductive', 'prostate', 'uterus', 'ovary_l', 'ovary_r', 'fallopian_tubes'],
};

/** Короткая подпись выноски на 3D-сцене (компактная — влезает в пилюлю на 390px). */
export function systemHotspotLabel(system: RiskSystemId, sex: 'male' | 'female'): string {
  switch (system) {
    case 'cns':
      return 'Мозг';
    case 'cardio':
      return 'Сердце';
    case 'hepatic':
      return 'Печень';
    case 'renal':
      return 'Почки';
    case 'hematologic':
      return 'Кровь';
    case 'reproductive':
      return sex === 'female' ? 'Яичники' : 'Простата';
    default:
      return system;
  }
}

/** Анатомические цвета органов (из каталога open-anatomy-3d), чтобы тело не было «пластиком». */
export const ORGAN_COLORS: Record<string, string> = {
  brain: '#e4aaa6',
  cerebellum: '#d99a9a',
  brainstem: '#cf8f8f',
  pituitary: '#e0a050',
  eye_l: '#f4f1ea',
  eye_r: '#f4f1ea',
  heart: '#b8352c',
  liver: '#8a4a2e',
  gallbladder: '#6b8e5a',
  lung_l: '#e8a5a0',
  lung_r: '#e8a5a0',
  bronchi: '#e3b7ad',
  trachea: '#d7a9a0',
  larynx: '#d8b8a6',
  pharynx: '#c98a7a',
  esophagus: '#c98a7a',
  stomach: '#d49383',
  small_intestine: '#d99a88',
  colon: '#c07a64',
  appendix: '#c9847a',
  pancreas: '#e2c08d',
  spleen: '#7a3f4a',
  kidney_l: '#8a3f35',
  kidney_r: '#8a3f35',
  ureter_l: '#b07a70',
  ureter_r: '#b07a70',
  bladder: '#d9a36a',
  adrenal_l: '#e0c068',
  adrenal_r: '#e0c068',
  thymus: '#e8c3b5',
  tongue: '#cf7d7d',
  salivary_glands: '#e3c7a0',
  reproductive: '#d6a08c',
  prostate: '#c98f86',
  uterus: '#d9737a',
  ovary_l: '#e8b36a',
  ovary_r: '#e8b36a',
  fallopian_tubes: '#d98a8f',
  vagina: '#cf8a86',
  breast_l: '#f0a8a0',
  breast_r: '#f0a8a0',
};

export const NEUTRAL_ORGAN_COLOR = '#d6a898';

/**
 * Измеренные центры ключевых органов open-anatomy-3d (метры, Y вверх, +Z перед,
 * +X — левая сторона тела). Используются в тестах как якоря анатомии: после
 * преобразования органы обязаны сохранять порядок по высоте и стороне.
 */
export const REFERENCE_ORGAN_CENTERS: Record<'male' | 'female', Record<string, [number, number, number]>> = {
  male: {
    brain: [0.001, 1.65, -0.021],
    heart: [0.022, 1.305, 0.023],
    liver: [-0.01, 1.184, 0.022],
    spleen: [0.086, 1.165, -0.007],
    kidney_l: [0.062, 1.116, -0.021],
    kidney_r: [-0.058, 1.097, -0.013],
    reproductive: [0.01, 0.853, 0.026],
  },
  female: {
    brain: [0.0, 1.563, -0.01],
    heart: [0.022, 1.207, 0.012],
    liver: [-0.011, 1.119, 0.018],
    spleen: [0.065, 1.104, -0.007],
    kidney_l: [0.046, 1.069, -0.016],
    kidney_r: [-0.044, 1.056, -0.016],
    uterus: [-0.005, 0.863, -0.023],
  },
};

export const ORGAN_PACK_ATTRIBUTION =
  'Анатомия: open-anatomy-3d (CC BY 4.0) — BodyParts3D (DBCLS, CC BY 4.0), HRA/HuBMAP 3D Reference Organs (CC BY 4.0), тело female — MakeHuman (CC0).';

/** Все ключи органов, которые вообще есть в паках (для распознавания мешей). */
export function isKnownOrganKey(key: string): boolean {
  return key in ORGAN_COLORS || key in ORGAN_SYSTEM;
}

/**
 * Ключ органа по имени объекта three.js: имя меша/родителя может быть
 * `brain`, `organ_brain` или содержать суффикс; ищем точное совпадение по
 * известным ключам (самый длинный — первым).
 */
const KNOWN_KEYS_LONGEST_FIRST = Array.from(new Set([...Object.keys(ORGAN_COLORS), ...Object.keys(ORGAN_SYSTEM)])).sort(
  (a, b) => b.length - a.length,
);

export function resolveOrganKey(name: string | null | undefined): string | null {
  if (!name) return null;
  const raw = String(name).trim();
  if (!raw) return null;
  if (isKnownOrganKey(raw)) return raw;
  const lower = raw.toLowerCase();
  for (const key of KNOWN_KEYS_LONGEST_FIRST) {
    if (lower === key || lower.endsWith(`_${key}`) || lower.startsWith(`${key}_`) || lower.includes(`_${key}_`)) {
      return key;
    }
  }
  return null;
}

/** Система для ключа органа (или null для нейтральных органов). */
export function organSystemOfKey(key: string | null | undefined): RiskSystemId | null {
  if (!key) return null;
  return ORGAN_SYSTEM[key] || null;
}

export interface SystemRiskSummary {
  id: RiskSystemId;
  name: string;
  icon: string;
  afterPercent: number;
  rawPercent: number;
  k_protect: number;
  verification: number;
  category: string;
  mechanismsCount: number;
}

/** Сводка риска по 6 системам из результата движка; порядок — порядок движка. */
export function riskSummaries(result: { organs: TzSpecOrganResult[] } | null | undefined): SystemRiskSummary[] {
  if (!result) return [];
  return result.organs.map((o) => ({
    id: o.id as RiskSystemId,
    name: o.name,
    icon: o.icon,
    rawPercent: o.rawPercent,
    afterPercent: o.afterPercent,
    k_protect: o.k_protect,
    verification: o.verification,
    category: o.category,
    mechanismsCount: o.mechanisms.length,
  }));
}
