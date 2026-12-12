/**
 * Легаси-id продуктов, которые были переименованы/слиты.
 * Единый источник для lookup (`findFoodById`) и миграции localStorage.
 */
export const LEGACY_FOOD_ID_ALIASES: Readonly<Record<string, string>> = {
  // Дубль «Сметана 10%»: базовая запись cream_sour_10 слита в канонический sour_cream_10.
  cream_sour_10: 'sour_cream_10',
};

/** Канонический id для легаси-значения; остальные id возвращаются как есть. */
export function canonicalFoodId(id: string): string {
  return LEGACY_FOOD_ID_ALIASES[id] ?? id;
}
