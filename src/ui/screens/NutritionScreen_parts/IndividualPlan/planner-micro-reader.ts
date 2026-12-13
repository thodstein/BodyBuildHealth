/**
 * planner-micro-reader.ts — ЕДИНЫЙ читатель микронутриентов продукта (P1-фикс «два
 * сумматора»). Раньше существовало две независимые реализации:
 *  - meal-plan-engine.getMicroFromFood: читает `micros` + v2-контейнеры
 *    (electrolytes/vitamins/trace/macro) + IU→мкг нормализацию (VitD ÷40);
 *  - planner-micro-coverage.sumMicros: читал ТОЛЬКО `food.micros`.
 * Следствие: отчёт «Микронутриенты» показывал 0/дефицит у продуктов, чьи значения
 * лежат v2-контейнерах (у лосося VitD только в vitamins_100g), при этом ноты движка
 * те же микро видели — отчёт и план противоречили друг другу на одном дне.
 *
 * Канон для всех читателей — эта функция. VitD IU→мкг (÷40) — §3F-честность FAO.
 */

import type { FoodItem } from '../../../../core/nutrition-database';

export function getMicroFromFood(food: FoodItem, field: string): number {
  const m = food.micros as Record<string, number> | undefined;
  const e = food.electrolytes_100g as Record<string, number> | undefined;
  const t = food.trace_elements_100g as Record<string, number> | undefined;
  const v = food.vitamins_100g as Record<string, number> | undefined;
  const mg = food.macro_100g as Record<string, number> | undefined;
  // Direct match in micros (primary source) — с нормализацией единиц (Omega3 г→мг)
  const direct = m?.[field];
  if (direct !== undefined) {
    if (field === 'Omega3' && direct < 100) return direct * 1000;
    return direct;
  }
  // Field-specific fallbacks for alternative naming
  const fieldMap: Record<string, string[]> = {
    Fe: ['iron_total_mg'],
    Mg: ['magnesium_mg'],
    Zn: ['zinc_mg'],
    K: ['potassium_mg'],
    Na: ['sodium_mg'],
    Ca: ['calcium_mg'],
    Se: ['selenium_mcg'],
    Cu: ['copper_mg'],
    Iodine: ['iodine_mcg'],
    Choline: ['choline_mg'],
    VitC: ['vitamin_c_mg'],
    VitD: ['vitamin_d_mcg'],
    VitB12: ['vitamin_b12_mcg'],
    VitB9: ['vitamin_b9_mcg'],
    VitB6: ['vitamin_b6_mg'],
    Omega3: ['omega_3_mg'],
  };
  const altKeys = fieldMap[field];
  if (altKeys) {
    for (const key of altKeys) {
      const val = e?.[key] ?? t?.[key] ?? v?.[key] ?? mg?.[key];
      if (val !== undefined) {
        // §3F-честность: дрейф единиц в FOOD_DB — vitamin_d_mcg 87/500 у яйца/лосося
        // физиологически невозможны в мкг (это IU). Нормализуем IU→мкг (÷40), иначе
        // «+500 мкг VitD» в ноте и ложные превышения UL 100.
        if (field === 'VitD' && key === 'vitamin_d_mcg' && val > 50) return Math.round((val / 40) * 10) / 10;
        return val;
      }
    }
  }
  return 0;
}

/**
 * FIX button-audit (#1): ОТЧЁТНЫЙ читатель витаминов A/E/K.
 *
 * `getMicroFromFood` — движковый канон подбора: в нём A/E/K читаются только из `micros`
 * (291/137/134 продукта), потому что расширение на `vitamins_100g` меняет prefer-пулы и
 * сдвигает канон (замер: руч/c1500/3/тр 2.70 % > 2 %, «не-еда» 10 → 12, дней с рыбой 12 → 11,
 * Ca < 70 % 0 → 1). Перекалибровка пулов и порогов — отдельная измерительная работа.
 *
 * Для ОТЧЁТОВ и карточек день обязан показывать фактическое содержание, а не «0 из базы».
 * Значения в `vitamins_100g`/`trace_elements_100g` уже в каноне мкг/мг: замер БД —
 * `micros ≡ v2` на 291/137/134 общих продуктах, IU-дрейфа нет (максимумы 9000 мкг A —
 * печень, 47 мг E — масла, 1640 мкг K — петрушка физиологичны). Никаких конверсий.
 */
const REPORT_MICRO_KEYS: Record<string, string> = {
  VitA: 'vitamin_a_mcg',
  VitE: 'vitamin_e_mg',
  VitK: 'vitamin_k_mcg',
};

export function getReportMicroFromFood(food: FoodItem, field: string): number {
  const base = getMicroFromFood(food, field);
  if (base > 0) return base;
  const key = REPORT_MICRO_KEYS[field];
  if (!key) return 0;
  const v = (food as any)?.vitamins_100g as Record<string, number> | undefined;
  const t = (food as any)?.trace_elements_100g as Record<string, number> | undefined;
  const val = Number(v?.[key] ?? t?.[key]);
  return Number.isFinite(val) && val > 0 ? val : 0;
}
