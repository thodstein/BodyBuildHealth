/**
 * off-passport.ts — «паспорт качества» продукта Open Food Facts (ODbL):
 * Nutri-Score (A–E), группа NOVA (1–4), nutrient_levels (жиры/насыщенные жиры/сахара/соль),
 * аллергены/следы/метки, состав, а также три-состояния vegan/vegetarian/palm-oil-free,
 * Eco-Score и добавки (ingredients_analysis_tags / additives_tags / additives_n / ecoscore_grade).
 *
 * Отдельный чистый модуль без импортов из `openfoodfacts.engine`: его можно звать из UI
 * (включая тесты, где сетевой движок замокан) и из самого движка при нормализации.
 * Данные — маркировка упаковки OFF, не медицинская оценка; отсутствие поля → null/[]/unknown.
 */

export type OffNutriScore = 'a' | 'b' | 'c' | 'd' | 'e';
export type OffNovaGroup = 1 | 2 | 3 | 4;
export type OffNutrientLevel = 'low' | 'medium' | 'high';
export type OffEcoScore = 'a' | 'b' | 'c' | 'd' | 'e';
export type OffEcoScoreValue = OffEcoScore | 'unknown';
/** Три-состояние метки OFF: true = да, false = нет, 'unknown' = нет данных/мусор. */
export type OffTriState = true | false | 'unknown';

export interface OffNutrientLevels {
  fat?: OffNutrientLevel;
  saturatedFat?: OffNutrientLevel;
  sugars?: OffNutrientLevel;
  salt?: OffNutrientLevel;
}

export interface OffAdditivesInfo {
  /** OFF `additives_n`; null — количество не указано. */
  count: number | null;
  /** Теги добавок без языкового префикса (`e330`, …). */
  tags: string[];
}

export interface OffPassport {
  nutriScore: OffNutriScore | null;
  novaGroup: OffNovaGroup | null;
  nutrientLevels: OffNutrientLevels | null;
  allergens: string[];
  traces: string[];
  labels: string[];
  ingredientsText: string | null;
  /** Новые поля опциональны: старые сохранённые паспорта читаются без них. */
  vegan?: OffTriState;
  vegetarian?: OffTriState;
  palmOilFree?: OffTriState;
  ecoScore?: OffEcoScoreValue;
  additives?: OffAdditivesInfo;
}

/** Поля продукта, из которых собирается паспорт (структурно совместимо с OFFProduct). */
export interface OffPassportSource {
  nutriscoreGrade?: OffNutriScore;
  novaGroup?: OffNovaGroup;
  nutrientLevels?: OffNutrientLevels;
  allergens?: string[];
  traces?: string[];
  labels?: string[];
  ingredientsText?: string;
  ingredientsAnalysisTags?: string[];
  additivesTags?: string[];
  additivesN?: number;
  ecoscoreGrade?: OffEcoScore;
}

const OFF_NUTRI_SCORES: readonly OffNutriScore[] = ['a', 'b', 'c', 'd', 'e'];
const OFF_NUTRIENT_LEVELS: readonly OffNutrientLevel[] = ['low', 'medium', 'high'];
const OFF_NUTRIENT_LEVELS_RU_ALIAS: Record<string, OffNutrientLevel> = {
  low: 'low',
  medium: 'medium',
  moderate: 'medium',
  high: 'high',
};
const OFF_ECO_SCORES: readonly OffEcoScore[] = ['a', 'b', 'c', 'd', 'e'];
const OFF_TAGS_LIMIT = 12;
const OFF_ANALYSIS_TAGS_LIMIT = 40;
const OFF_ADDITIVES_TAGS_LIMIT = 30;
const OFF_INGREDIENTS_TEXT_LIMIT = 600;

export function parseNutriScore(raw: unknown): OffNutriScore | undefined {
  if (typeof raw !== 'string') return undefined;
  const grade = raw.trim().toLowerCase() as OffNutriScore;
  return OFF_NUTRI_SCORES.includes(grade) ? grade : undefined;
}

export function parseEcoScore(raw: unknown): OffEcoScore | undefined {
  if (typeof raw !== 'string') return undefined;
  const grade = raw.trim().toLowerCase() as OffEcoScore;
  return OFF_ECO_SCORES.includes(grade) ? grade : undefined;
}

export function parseNovaGroup(raw: unknown): OffNovaGroup | undefined {
  let n: number;
  if (typeof raw === 'number') {
    n = raw;
  } else if (typeof raw === 'string' && /^[1-4]$/.test(raw.trim())) {
    n = Number(raw.trim());
  } else {
    return undefined;
  }
  return Number.isInteger(n) && n >= 1 && n <= 4 ? (n as OffNovaGroup) : undefined;
}

export function normalizeNutrientLevel(raw: unknown): OffNutrientLevel | undefined {
  if (typeof raw !== 'string') return undefined;
  const level = raw.trim().toLowerCase();
  // Живой OFF отдаёт `moderate` (а не `medium`) в nutrient_levels — нормализуем к нашему канону.
  const mapped = OFF_NUTRIENT_LEVELS_RU_ALIAS[level];
  if (mapped) return mapped;
  return OFF_NUTRIENT_LEVELS.includes(level as OffNutrientLevel) ? (level as OffNutrientLevel) : undefined;
}

/** OFF отдаёт `{ fat, 'saturated-fat', sugars, salt }`, у нас ключ `saturatedFat`. */
export function parseNutrientLevels(raw: unknown): OffNutrientLevels | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: OffNutrientLevels = {};
  const fat = normalizeNutrientLevel(src.fat);
  const saturatedFat = normalizeNutrientLevel(src.saturatedFat ?? src['saturated-fat']);
  const sugars = normalizeNutrientLevel(src.sugars);
  const salt = normalizeNutrientLevel(src.salt);
  if (fat) out.fat = fat;
  if (saturatedFat) out.saturatedFat = saturatedFat;
  if (sugars) out.sugars = sugars;
  if (salt) out.salt = salt;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** OFF-теги (`en:milk,en:gluten` или массив) → очищенные уникальные названия без `xx:`. */
export function parseOffTags(raw: unknown, limit = OFF_TAGS_LIMIT): string[] | undefined {
  const chunks: string[] = [];
  if (typeof raw === 'string') {
    chunks.push(...raw.split(','));
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') chunks.push(...item.split(','));
    }
  } else {
    return undefined;
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const chunk of chunks) {
    const tag = chunk
      .trim()
      .replace(/^[a-z]{2}:/i, '')
      .trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= limit) break;
  }
  return out.length > 0 ? out : undefined;
}

export function parseIngredientsText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > OFF_INGREDIENTS_TEXT_LIMIT ? text.slice(0, OFF_INGREDIENTS_TEXT_LIMIT) : text;
}

/** `additives_n`: целое ≥ 0 (число или строка цифр); мусор → undefined. */
export function parseAdditivesCount(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 && raw <= 999 ? raw : undefined;
  }
  if (typeof raw === 'string' && /^\d{1,3}$/.test(raw.trim())) {
    const n = Number(raw.trim());
    return n >= 0 ? n : undefined;
  }
  return undefined;
}

function normalizeAnalysisTag(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/^[a-z]{2}:/, '')
    .replace(/[_\s]+/g, '-');
}

/** Теги ingredients_analysis_tags → true/false/'unknown'; конфликт или мусор → 'unknown'. */
function parseAnalysisTriState(raw: unknown, yes: readonly string[], no: readonly string[]): OffTriState {
  const tags = parseOffTags(raw, OFF_ANALYSIS_TAGS_LIMIT);
  if (!tags || tags.length === 0) return 'unknown';
  let hasYes = false;
  let hasNo = false;
  for (const tag of tags) {
    const norm = normalizeAnalysisTag(tag);
    if (yes.includes(norm)) hasYes = true;
    else if (no.includes(norm)) hasNo = true;
  }
  if (hasYes && hasNo) return 'unknown';
  if (hasYes) return true;
  if (hasNo) return false;
  return 'unknown';
}

export function parseOffTriState(raw: unknown): OffTriState {
  return raw === true || raw === false ? raw : 'unknown';
}

export function parseOffEcoScoreValue(raw: unknown): OffEcoScoreValue {
  return parseEcoScore(raw) ?? 'unknown';
}

export function parseOffAdditives(raw: unknown): OffAdditivesInfo {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { count: null, tags: [] };
  const src = raw as Record<string, unknown>;
  return {
    count: parseAdditivesCount(src.count) ?? null,
    tags: [...(parseOffTags(src.tags, OFF_ADDITIVES_TAGS_LIMIT) ?? [])],
  };
}

/** Паспорт качества продукта из данных Open Food Facts (ODbL). Пустые поля → null/[]/unknown. */
export function offPassport(product: OffPassportSource | null | undefined): OffPassport {
  const src = (product && typeof product === 'object' ? product : {}) as OffPassportSource;
  const levels = parseNutrientLevels(src.nutrientLevels);
  const analysisTags = src.ingredientsAnalysisTags;
  const additivesTags = parseOffTags(src.additivesTags, OFF_ADDITIVES_TAGS_LIMIT) ?? [];
  const additivesCount = parseAdditivesCount(src.additivesN) ?? null;
  return {
    nutriScore: parseNutriScore(src.nutriscoreGrade) ?? null,
    novaGroup: parseNovaGroup(src.novaGroup) ?? null,
    nutrientLevels: levels ? { ...levels } : null,
    allergens: [...(parseOffTags(src.allergens) ?? [])],
    traces: [...(parseOffTags(src.traces) ?? [])],
    labels: [...(parseOffTags(src.labels) ?? [])],
    ingredientsText: parseIngredientsText(src.ingredientsText) ?? null,
    vegan: parseAnalysisTriState(analysisTags, ['vegan', 'vegan-friendly'], ['non-vegan', 'not-vegan']),
    vegetarian: parseAnalysisTriState(
      analysisTags,
      ['vegetarian', 'vegetarian-friendly'],
      ['non-vegetarian', 'not-vegetarian'],
    ),
    palmOilFree: parseAnalysisTriState(
      analysisTags,
      ['palm-oil-free', 'no-palm-oil'],
      ['palm-oil', 'contains-palm-oil', 'with-palm-oil'],
    ),
    ecoScore: parseOffEcoScoreValue(src.ecoscoreGrade),
    additives: { count: additivesCount, tags: [...additivesTags] },
  };
}
