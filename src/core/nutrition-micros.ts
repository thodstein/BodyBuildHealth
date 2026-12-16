/**
 * nutrition-micros.ts — Единый хелпер извлечения нутриентов из FoodItem.
 *
 * FOOD_DB хранит нутриенты в РАЗНЫх полях: большинство (723 продукта) в `micros`
 * (Ca/Fe/Mg/Zn/Se/K/Na/Vit*), а ~17-30 продуктов дополнительно в `electrolytes_100g`,
 * `trace_elements_100g`, `vitamins_100g`, `macro_100g`. Раньше разные движки читали
 * то одно, то другое → системные недорепорты (баг #4). Этот хелпер — единый
 * канонический источник: micros → alt-поля.
 */
import type { FoodItem } from './nutrition-database';
import { NUTRIENT_LIMITS_V2 } from '../engines/support-limits';

type AnyRec = Record<string, number> | undefined;

/** Карта канонический-ключ → альтернативные имена полей в electrolytes/trace/vitamins/macro. */
const ALT_KEYS: Record<string, string[]> = {
  Ca: ['calcium_mg', 'Ca'],
  Fe: ['iron_total_mg', 'iron_mg', 'Fe'],
  Mg: ['magnesium_mg', 'Mg'],
  Zn: ['zinc_mg', 'Zn'],
  Se: ['selenium_mcg', 'Se'],
  K: ['potassium_mg', 'K'],
  Na: ['sodium_mg', 'Na'],
  P: ['phosphorus_mg', 'Phosphorus', 'P'],
  Cu: ['copper_mg', 'Copper', 'Cu'],
  Mn: ['manganese_mg', 'Manganese', 'Mn'],
  Cr: ['chromium_mcg', 'Chromium', 'Cr'],
  VitC: ['vitamin_c_mg', 'VitC', 'vitC'],
  VitD: ['vitamin_d_mcg', 'VitD', 'vitD'],
  VitB1: ['vitamin_b1_mg', 'Thiamin', 'VitB1'],
  VitB2: ['vitamin_b2_mg', 'VitB2', 'Riboflavin'],
  VitB3: ['vitamin_b3_mg', 'VitB3', 'Niacin'],
  VitB5: ['vitamin_b5_mg', 'PantothenicAcid', 'VitB5'],
  VitB6: ['vitamin_b6_mg', 'VitB6'],
  VitB7: ['vitamin_b7_mcg', 'Biotin', 'VitB7'],
  VitB9: ['vitamin_b9_mcg', 'folate_mcg', 'VitB9', 'Folate'],
  VitB12: ['vitamin_b12_mcg', 'VitB12'],
  VitA: ['vitamin_a_mcg', 'VitA'],
  VitE: ['vitamin_e_mg', 'VitE'],
  VitK: ['vitamin_k_mcg', 'VitK'],
  Iodine: ['iodine_mcg', 'I', 'Iodine'],
  Omega3: ['omega_3_mg', 'Omega3'],
  SatFat: ['fats_saturated', 'saturated_fat_g', 'SatFat'],
  Cholesterol: ['cholesterol_mg', 'Cholesterol'],
  Fiber: ['fiber_g', 'Fiber'],
};

const OMEGA3_GRAM_LITERAL_IDS = new Set([
  'salmon',
  'nuts_mix',
  'seeds',
  'supp_hemp_protein',
  'fastfood_maki_salmon',
  'fastfood_poke',
]);

/** Насыщенные жиры (г / 100 г): единая нормализация без смешивания г и мг. */
export function getSatFatGrams(food: FoodItem): number {
  const m = food.micros as AnyRec;
  const mg = food.macro_100g as AnyRec;
  const satG = mg?.fats_saturated ?? m?.saturated_fat_g ?? m?.SatFat;
  if (typeof satG === 'number' && Number.isFinite(satG) && satG > 0) return satG;
  const satMg = mg?.saturated_fat_mg ?? m?.saturated_fat_mg;
  if (typeof satMg === 'number' && Number.isFinite(satMg) && satMg > 0) return satMg / 1000;
  return 0;
}

/** Омега-3 (г / 100 г): приводит FOOD_DB мг и 6 позиций с граммами к единой шкале (г). */
export function getOmega3Grams(food: FoodItem): number {
  const m = food.micros as AnyRec;
  const mg = food.macro_100g as AnyRec;
  const raw = m?.Omega3 ?? mg?.omega_3_mg ?? m?.omega_3_mg;
  if (!(typeof raw === 'number' && Number.isFinite(raw) && raw > 0)) return 0;
  if (OMEGA3_GRAM_LITERAL_IDS.has(food.id) && raw <= 25) return raw;
  return raw / 1000;
}

/** Дневная норма (RDA) с учётом пола (напр., железо: М 8 мг, Ж 18 мг). */
export function getMicroRda(key: string, sex: 'male' | 'female' | 'other' = 'male'): number | undefined {
  if (key === 'Fe') return sex === 'female' ? 18 : 8;
  const BASE_RDA: Record<string, number> = {
    Ca: 1000,
    Mg: sex === 'female' ? 320 : 400,
    Zn: sex === 'female' ? 8 : 11,
    Se: 55,
    K: 3500,
    P: 700,
    VitC: 90,
    VitD: 15,
    VitE: 15,
    VitA: sex === 'female' ? 700 : 900,
    VitK: sex === 'female' ? 90 : 120,
    VitB1: 1.2,
    VitB2: 1.3,
    VitB3: 16,
    VitB5: 5,
    VitB6: 1.3,
    VitB9: 400,
    VitB12: 2.4,
    Iodine: 150,
    Omega3: 1.6,
    Fiber: sex === 'female' ? 25 : 35,
  };
  return BASE_RDA[key];
}

/** Верхний предел / Safe Level из единого реестра NUTRIENT_LIMITS_V2 (если применимо). */
export function getMicroUpperLimit(key: string): number | undefined {
  const LIMIT_KEY_MAP: Record<string, string> = {
    VitA: 'vitamin_a',
    VitC: 'vitamin_c',
    VitE: 'vitamin_e',
    VitB6: 'vitamin_b6',
    Zn: 'zinc',
    Se: 'selenium',
    Ca: 'calcium',
    Fe: 'iron',
    Iodine: 'iodine',
  };
  if (key === 'Na' || key === 'Sodium') return 2300;
  if (key === 'Cholesterol') return 300;
  if (key === 'VitD') return 100; // 4000 IU = 100 mcg
  const mapped = LIMIT_KEY_MAP[key];
  return mapped && NUTRIENT_LIMITS_V2[mapped] ? NUTRIENT_LIMITS_V2[mapped].value : undefined;
}

/**
 * Канонический ключ микронутриента по любому алиасу (`iron_mg` → `Fe`,
 * `vitamin_a_mcg` → `VitA`, `fiber_g` → `Fiber`). Нужен агрегаторам дневника:
 * записи сканера/OCR хранят «длинные» ключи, а UI читает короткие.
 */
export function canonicalMicroKey(key: string): string {
  const k = String(key || '');
  for (const [canon, aliases] of Object.entries(ALT_KEYS)) {
    if (canon === k || aliases.includes(k)) return canon;
  }
  return k;
}

/**
 * Извлечь нутриент по каноническому ключу. Приоритет: food.micros[key] →
 * alt-поля (electrolytes_100g/trace_elements_100g/vitamins_100g/macro_100g).
 * Возвращает 0 если нет данных. БЕЗ фейковых fallback'ов (?? 200/100).
 */
export function getMicro(food: FoodItem, key: string): number {
  const m = food.micros as AnyRec;
  const direct = m?.[key];
  if (direct !== undefined && direct > 0) return direct;
  const alts = ALT_KEYS[key];
  if (alts) {
    const e = food.electrolytes_100g as AnyRec;
    const t = food.trace_elements_100g as AnyRec;
    const v = food.vitamins_100g as AnyRec;
    const mg = food.macro_100g as AnyRec;
    for (const k of alts) {
      const val = e?.[k] ?? t?.[k] ?? v?.[k] ?? mg?.[k];
      if (val !== undefined && val > 0) return val;
    }
  }
  return 0;
}

/** Сумма нутриента по списку продуктов с учётом граммовки. */
export function sumMicro(items: { food: FoodItem; grams: number }[], key: string): number {
  let s = 0;
  for (const it of items) s += (getMicro(it.food, key) * (it.grams || 0)) / 100;
  return s;
}

/**
 * Клетчатка на 100 г продукта.
 *
 * В `FOOD_DB` клетчатка лежит в верхнеуровневом `fiber` (395 позиций с >0),
 * в записях OFF/USDA — тоже в `fiber`, а распознанная этикетка/фото кладёт её
 * в канон `micros.fiber_g`. Приоритет: верхнеуровневое `fiber` → `micros.fiber_g`.
 * Нет данных — 0 (никаких «типичных 5 г»).
 */
export function fiberPer100(food: { fiber?: number; micros?: Record<string, number> } | null | undefined): number {
  if (!food) return 0;
  const top = Number(food.fiber);
  if (Number.isFinite(top) && top > 0) return top;
  const m = food.micros;
  const canon = Number(m?.fiber_g ?? m?.Fiber);
  return Number.isFinite(canon) && canon > 0 ? canon : 0;
}

/** Клетчатка порции в граммах, округлённая до 0.1 г. Нет данных — 0. */
export function fiberPortionG(per100: number, grams: number): number {
  if (!(per100 > 0) || !(grams > 0)) return 0;
  return Math.round(((per100 * grams) / 100) * 10) / 10;
}

/**
 * Добавить `fiber_g` в микросы ПОРЦИИ. Существующее значение не перетираем:
 * этикетка/фото могли дать точную клетчатку, а каталог — среднюю по продукту.
 * Пустой результат (ни микросов, ни клетчатки) → undefined, чтобы не плодить `{}`.
 */
export function addFiberMicros(
  micros: Record<string, number> | undefined,
  food: { fiber?: number; micros?: Record<string, number> } | null | undefined,
  grams: number,
): Record<string, number> | undefined {
  const base: Record<string, number> = micros ? { ...micros } : {};
  // `Fiber` — второй ключ того же нутриента (есть у ~7 позиций FOOD_DB). Дневные
  // итоги суммируют ЛЮБЫЕ ключи, а UI читает только `fiber_g`, поэтому переносим
  // значение в канон и убираем дубль: иначе клетчатка терялась (у `Fiber` нет
  // подписи в UI) или считалась дважды (оба ключа в одной записи).
  if (Number(base.Fiber) > 0) {
    if (!(Number(base.fiber_g) > 0)) base.fiber_g = Number(base.Fiber);
    delete base.Fiber;
  }
  const add = fiberPortionG(fiberPer100(food), grams);
  if (add > 0 && !(Number(base.fiber_g) > 0)) base.fiber_g = add;
  return Object.keys(base).length > 0 ? base : undefined;
}
