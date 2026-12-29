/**
 * off-passport.ts — «паспорт качества» продукта Open Food Facts (ODbL):
 * Nutri-Score (A–E), группа NOVA (1–4), nutrient_levels (жиры/насыщенные жиры/сахара/соль),
 * аллергены/следы/метки и состав.
 *
 * Отдельный чистый модуль без импортов из `openfoodfacts.engine`: его можно звать из UI
 * (включая тесты, где сетевой движок замокан) и из самого движка при нормализации.
 * Данные — маркировка упаковки OFF, не медицинская оценка; отсутствие поля → null/[].
 */

export type OffNutriScore = 'a' | 'b' | 'c' | 'd' | 'e';
export type OffNovaGroup = 1 | 2 | 3 | 4;
export type OffNutrientLevel = 'low' | 'medium' | 'high';

export interface OffNutrientLevels {
  fat?: OffNutrientLevel;
  saturatedFat?: OffNutrientLevel;
  sugars?: OffNutrientLevel;
  salt?: OffNutrientLevel;
}

export interface OffPassport {
  nutriScore: OffNutriScore | null;
  novaGroup: OffNovaGroup | null;
  nutrientLevels: OffNutrientLevels | null;
  allergens: string[];
  traces: string[];
  labels: string[];
  ingredientsText: string | null;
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
}

const OFF_NUTRI_SCORES: readonly OffNutriScore[] = ['a', 'b', 'c', 'd', 'e'];
const OFF_NUTRIENT_LEVELS: readonly OffNutrientLevel[] = ['low', 'medium', 'high'];
const OFF_TAGS_LIMIT = 12;
const OFF_INGREDIENTS_TEXT_LIMIT = 600;

export function parseNutriScore(raw: unknown): OffNutriScore | undefined {
  if (typeof raw !== 'string') return undefined;
  const grade = raw.trim().toLowerCase() as OffNutriScore;
  return OFF_NUTRI_SCORES.includes(grade) ? grade : undefined;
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
  if (level === 'moderate') return 'medium';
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
export function parseOffTags(raw: unknown): string[] | undefined {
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
      .replace(/^[a-z]{2}:/, '')
      .trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= OFF_TAGS_LIMIT) break;
  }
  return out.length > 0 ? out : undefined;
}

export function parseIngredientsText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > OFF_INGREDIENTS_TEXT_LIMIT ? text.slice(0, OFF_INGREDIENTS_TEXT_LIMIT) : text;
}

/** Паспорт качества продукта из данных Open Food Facts (ODbL). Пустые поля → null/[] («нет данных»). */
export function offPassport(product: OffPassportSource | null | undefined): OffPassport {
  const src = (product && typeof product === 'object' ? product : {}) as OffPassportSource;
  const levels = parseNutrientLevels(src.nutrientLevels);
  return {
    nutriScore: parseNutriScore(src.nutriscoreGrade) ?? null,
    novaGroup: parseNovaGroup(src.novaGroup) ?? null,
    nutrientLevels: levels ? { ...levels } : null,
    allergens: [...(parseOffTags(src.allergens) ?? [])],
    traces: [...(parseOffTags(src.traces) ?? [])],
    labels: [...(parseOffTags(src.labels) ?? [])],
    ingredientsText: parseIngredientsText(src.ingredientsText) ?? null,
  };
}
