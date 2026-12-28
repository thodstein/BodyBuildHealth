/**
 * food-state-swap.ts — явная карта пар «сухое ↔ готовое» для переключения
 * состояния продукта при добавлении в дневник.
 *
 * Зачем: «овсянка 60 г» — это 71 ккал/100 г готовой на воде или 367 ккал/100 г
 * сухих хлопьев (разница в 5 раз). В PortionSheet раньше не было видно состояние,
 * а после добавления бейдж появлялся только в MealCard — ошибка в 2–5× попадала
 * в итог дня молча.
 *
 * Почему явная карта, а не автопересчёт граммов:
 *  - выход при варке зависит от продукта и воды (рис ~2.5×, овсянка ~4×), одной
 *    «универсальной» формулы нет, поэтому граммы НЕ умножаются — пользователь
 *    видит новый продукт с его КБЖУ на 100 г и сам решает, сколько взвесил;
 *  - пары только те, что реально есть в FOOD_DB и проверены тестом: овсянка
 *    (готовая `oats` ↔ сухие хлопья `oats_dry`) и соба (готовая `soba` ↔ сухая
 *    `pasta_soba_raw`). Остальные крупы в каталоге представлены одним состоянием —
 *    выдумывать им «пару» с линейным коэффициентом нельзя.
 */

import { findFoodById, type FoodItem } from '../../../../core/nutrition-database';
import { resolveFoodState } from './diary-item-stamp';

/** Симметричные пары id из FOOD_DB: [готовое, сухое/сырое]. */
export const FOOD_STATE_SWAP_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['oats', 'oats_dry'],
  ['soba', 'pasta_soba_raw'],
];

export const FOOD_STATE_SWAP_MAP: Readonly<Record<string, string>> = (() => {
  const map: Record<string, string> = {};
  for (const [a, b] of FOOD_STATE_SWAP_PAIRS) {
    map[a] = b;
    map[b] = a;
  }
  return map;
})();

export interface FoodStateSwappable {
  id?: string | number;
  foodId?: string;
  name?: string;
  foodState?: string;
}

/**
 * Парный продукт того же блюда в другом состоянии (или undefined, если пары нет).
 * Принимает как объект FOOD_DB (`id`), так и запись дневника (`foodId`).
 */
export function findFoodStateCounterpart(food: FoodStateSwappable | null | undefined): FoodItem | undefined {
  const id = String(food?.id ?? food?.foodId ?? '').trim();
  if (!id) return undefined;
  const otherId = FOOD_STATE_SWAP_MAP[id];
  if (!otherId) return undefined;
  const other = findFoodById(otherId);
  if (!other) return undefined;
  const currentState = resolveFoodState({
    foodId: id,
    name: food?.name,
    foodState: food?.foodState,
  });
  const otherState = resolveFoodState({ foodId: other.id, name: other.name, foodState: other.foodState });
  if (currentState && otherState && currentState === otherState) return undefined;
  return other;
}

/** Состояние FOOD_DB-продукта по id/имени/явному полю (для бейджа в поиске и порции). */
export function resolveFoodStateFor(food: FoodStateSwappable | null | undefined): string | undefined {
  if (!food) return undefined;
  return resolveFoodState({
    foodId: String(food.id ?? food.foodId ?? ''),
    name: food.name,
    foodState: food.foodState,
  });
}
