/**
 * food-basis.ts — совместимость: КБЖУ fast-food в FOOD_DB теперь ХРАНИТСЯ НА 100 г.
 *
 * FIX button-audit: раньше 33 строки `fast_food` лежали «на порцию» (Big Mac 540 ккал на 220 г),
 * а поиск/порция/планировщик умножали их как per-100 → 220 г давали 1188 ккал. Данные
 * нормализованы в `nutrition-database.ts` (540/2.2 = 245 ккал на 100 г), поэтому пересчёт в UI
 * больше не нужен и оставлен как прозрачный passthrough для обратной совместимости вызовов.
 */
export interface FoodBasisLike {
  id?: string;
  category?: string;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  fiber?: number;
  servingSize?: string;
  micros?: Record<string, number>;
}

export function per100Food<T extends object | null | undefined>(food: T): T {
  return food;
}
