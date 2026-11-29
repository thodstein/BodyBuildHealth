/**
 * food-basis.ts — единая база КБЖУ для строк FOOD_DB в дневнике.
 *
 * FIX button-audit: часть строк FOOD_DB с category 'fast_food' хранит КБЖУ
 * ПОРЦИИ (Big Mac — 540 ккал на 220 г), а дневник пересчитывает любую строку
 * как «на 100 г»: 220 г давали 1188 ккал. Помощник приводит такую строку к
 * per-100, а источники, которые уже хранят КБЖУ на 100 г (OFF, сети, свои
 * продукты), не трогает — у них id нет в FOOD_DB.
 */
import { FOOD_DB } from '../../../../core/nutrition-database';
import { parseServingSizeGrams } from '../../../../engines/kbju-food-match.engine';

export interface FoodBasisLike {
  id?: string | number;
  category?: string;
  servingSize?: string;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  fiber?: number;
  micros?: Record<string, number | undefined>;
}

/** id строк FOOD_DB: только у них КБЖУ исторически может быть «на порцию». */
const FOOD_DB_IDS = new Set((FOOD_DB as FoodBasisLike[]).map((f) => String(f.id ?? '')).filter(Boolean));

/** Метка нормализованной копии: повторный вызов не должен делить КБЖУ второй раз. */
const PER100_MARK = '__bbPer100';

/** FIX button-audit: «1 шт (220 г)» → 220; «100 г» / пусто → 100. */
export function per100Food<T extends FoodBasisLike | null | undefined>(food: T): T {
  if (!food) return food;
  if ((food as any)[PER100_MARK]) return food;
  if (food.category !== 'fast_food') return food;
  // Только строки каталога: у снимков OFF/сетей/своих продуктов id другой,
  // и их КБЖУ уже посчитано на 100 г.
  const id = String(food.id ?? '');
  if (!id || !FOOD_DB_IDS.has(id)) return food;
  const grams = parseServingSizeGrams(food.servingSize);
  if (!(grams > 0) || grams === 100) return food;
  const k = 100 / grams;
  const scale = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v * k : v);
  let micros: Record<string, number> | undefined;
  if (food.micros && typeof food.micros === 'object') {
    const scaled: Record<string, number> = {};
    for (const [key, v] of Object.entries(food.micros)) {
      if (typeof v === 'number' && Number.isFinite(v)) scaled[key] = v * k;
    }
    micros = scaled;
  }
  return {
    ...food,
    kcal: scale(food.kcal),
    protein: scale(food.protein),
    fat: scale(food.fat),
    carbs: scale(food.carbs),
    fiber: scale(food.fiber),
    micros,
    [PER100_MARK]: true,
  } as T;
}
