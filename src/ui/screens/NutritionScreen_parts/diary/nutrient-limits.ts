/**
 * nutrient-limits.ts — ориентиры «не больше» для натрия, сахара и насыщенных жиров.
 *
 * Зачем отдельный модуль:
 *  - в дневнике натрий рисовался как цель «добрать» (pct >= 80 → зелёный), а сахар
 *    и насыщенные жиры не показывались вовсе, хотя этикетки/OFF уже кладут
 *    `sugar_g`, `sat_fat_g`/`saturated_fat_g`, `sodium_mg` в micros записи;
 *  - у лимитов обратная семантика: превышение — плохо, а не «молодец, добрал»;
 *  - отсутствие данных нельзя превращать в 0: если по продукту нет сахара или
 *    насыщенных жиров, честнее показать «нет данных», чем рисовать нулевой сахар.
 *
 * Пороги (WHO, Healthy diet fact sheet, 26.01.2026 — https://www.who.int/news-room/fact-sheets/detail/healthy-diet):
 *  - свободные сахара — менее 10% суточной энергии (≈50 г при 2000 ккал);
 *  - насыщенные жиры — не более 10% суточной энергии;
 *  - натрий для взрослых — менее 2 г/сут; в приложении исторически закреплён
 *    верхний ориентир 2300 мг (как в microLabels и отчёте), его и сохраняем,
 *    чтобы дневник и остальные экраны не показывали разные числа.
 *
 * Модуль чистый (без React) — тестируется отдельно.
 */

import { findFoodById, findFoodByName, type FoodItem } from '../../../../core/nutrition-database';
import { getMicro, getSatFatGrams } from '../../../../core/nutrition-micros';

export type NutrientLimitId = 'sodium' | 'sugar' | 'satFat';

export type NutrientLimitStatus = 'ok' | 'over' | 'unknown';

export interface NutrientLimitRow {
  id: NutrientLimitId;
  label: string;
  unit: string;
  /** Сумма за день или null, если ни по одной позиции нет данных. */
  value: number | null;
  limit: number;
  /** round(value / limit * 100); null при отсутствии данных. */
  pct: number | null;
  status: NutrientLimitStatus;
  knownItems: number;
  totalItems: number;
  /** true — часть позиций без данных, сумма неполная (но не выдуманная). */
  partial: boolean;
  /** На сколько превышен лимит (в единицах нутриента); null если не превышен/неизвестно. */
  overBy: number | null;
  /** Короткое пояснение ориентира. */
  hint: string;
}

/** Верхний ориентир натрия, закреплённый в приложении (совпадает с microLabels). */
export const SODIUM_LIMIT_MG = 2300;
/** Свободные сахара: <10% суточной энергии (WHO). */
export const SUGAR_MAX_ENERGY_PCT = 0.1;
/** Насыщенные жиры: ≤10% суточной энергии (WHO). */
export const SAT_FAT_MAX_ENERGY_PCT = 0.1;

const DEFAULT_KCAL_TARGET = 2500;

/** Доля энергии → граммы (сахар 4 ккал/г, жир 9 ккал/г). */
export function sugarLimitGrams(kcalTarget?: number | null): number {
  const kcal = Number(kcalTarget);
  const base = Number.isFinite(kcal) && kcal > 0 ? kcal : DEFAULT_KCAL_TARGET;
  return Math.round(((base * SUGAR_MAX_ENERGY_PCT) / 4) * 10) / 10;
}

export function satFatLimitGrams(kcalTarget?: number | null): number {
  const kcal = Number(kcalTarget);
  const base = Number.isFinite(kcal) && kcal > 0 ? kcal : DEFAULT_KCAL_TARGET;
  return Math.round(((base * SAT_FAT_MAX_ENERGY_PCT) / 9) * 10) / 10;
}

/** Алиасы ключей micros: этикетка/OFF/FOOD_DB пишут одно и то же по-разному. */
const SUGAR_KEYS = ['sugar_g', 'sugars', 'sugars_g', 'sugar', 'Sugar'] as const;
const SAT_FAT_G_KEYS = ['sat_fat_g', 'saturated_fat_g', 'saturated_fat', 'fats_saturated', 'SatFat'] as const;
const SAT_FAT_MG_KEYS = ['saturated_fat_mg', 'sat_fat_mg'] as const;
const SODIUM_MG_KEYS = ['sodium_mg', 'Na', 'sodium', 'Sodium'] as const;
const SODIUM_G_KEYS = ['sodium_g', 'Na_g'] as const;

function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  if (typeof raw === 'string') {
    const n = Number(raw.trim().replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

function pickMetric(rec: Record<string, unknown> | null | undefined, keys: readonly string[]): number | undefined {
  if (!rec || typeof rec !== 'object') return undefined;
  for (const key of keys) {
    if (!(key in rec)) continue;
    const n = toNumber(rec[key]);
    if (n !== null) return n;
  }
  return undefined;
}

/** Количество порции в граммах; старые записи могли хранить «250 г». */
function itemGrams(item: any): number {
  const raw = item?.qty ?? item?.amount ?? item?.weightG ?? 100;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string') {
    const m = raw.replace(',', '.').match(/\d+(?:\.\d+)?/);
    const n = m ? Number(m[0]) : NaN;
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 100;
}

function resolveItemFood(item: any): FoodItem | undefined {
  const id = typeof item?.foodId === 'string' ? item.foodId : typeof item?.id === 'string' ? item.id : undefined;
  const byId = findFoodById(id);
  if (byId) return byId;
  const name = typeof item?.name === 'string' ? item.name.trim() : '';
  return name ? findFoodByName(name) : undefined;
}

interface ItemLimits {
  sodiumMg: number | null;
  sugarG: number | null;
  satFatG: number | null;
}

/**
 * Нутриенты одной позиции (значения уже на порцию).
 * Приоритет — сохранённые micros записи (этикетка/OFF/USDA), затем FOOD_DB:
 * натрий — getMicro('Na'), насыщенные жиры — getSatFatGrams (как в nutrition-quality),
 * сахар — только явные micros (macro_100g.carbs_sugar в FOOD_DB оценочный, его не берём).
 */
function extractItemLimits(item: any): ItemLimits {
  const micros =
    item?.micros && typeof item.micros === 'object' && !Array.isArray(item.micros)
      ? (item.micros as Record<string, unknown>)
      : null;
  let sugarG = pickMetric(micros, SUGAR_KEYS);
  let satFatG = pickMetric(micros, SAT_FAT_G_KEYS);
  if (satFatG === undefined) {
    const mg = pickMetric(micros, SAT_FAT_MG_KEYS);
    if (mg !== undefined) satFatG = mg / 1000;
  }
  let sodiumMg = pickMetric(micros, SODIUM_MG_KEYS);
  if (sodiumMg === undefined) {
    const g = pickMetric(micros, SODIUM_G_KEYS);
    if (g !== undefined) sodiumMg = g * 1000;
  }

  const food = resolveItemFood(item);
  if (food) {
    const factor = itemGrams(item) / 100;
    if (sugarG === undefined) {
      const foodMicros = food.micros as Record<string, unknown> | undefined;
      const fromFood = pickMetric(foodMicros, SUGAR_KEYS);
      if (fromFood !== undefined) sugarG = fromFood * factor;
    }
    if (satFatG === undefined) {
      const per100 = getSatFatGrams(food);
      if (per100 > 0) satFatG = per100 * factor;
    }
    if (sodiumMg === undefined) {
      const per100 = getMicro(food, 'Na');
      if (per100 > 0) sodiumMg = per100 * factor;
    }
  }

  return {
    sodiumMg: sodiumMg !== undefined ? sodiumMg : null,
    sugarG: sugarG !== undefined ? sugarG : null,
    satFatG: satFatG !== undefined ? satFatG : null,
  };
}

export function flattenMealItems(dayMeals: Record<string, any[]> | any[] | null | undefined): any[] {
  if (Array.isArray(dayMeals)) return dayMeals.filter((i) => i && typeof i === 'object');
  if (!dayMeals || typeof dayMeals !== 'object') return [];
  return Object.values(dayMeals)
    .filter(Array.isArray)
    .flat()
    .filter((i: any) => i && typeof i === 'object');
}

function roundValue(id: NutrientLimitId, value: number): number {
  if (id === 'sodium') return Math.round(value);
  return Math.round(value * 10) / 10;
}

function buildRow(
  id: NutrientLimitId,
  label: string,
  unit: string,
  hint: string,
  value: number | null,
  limit: number,
  knownItems: number,
  totalItems: number,
): NutrientLimitRow {
  const rounded = value === null ? null : roundValue(id, value);
  const partial = totalItems > 0 && knownItems < totalItems;
  if (rounded === null) {
    return {
      id,
      label,
      unit,
      value: null,
      limit,
      pct: null,
      status: 'unknown',
      knownItems,
      totalItems,
      partial,
      overBy: null,
      hint,
    };
  }
  const over = rounded > limit;
  return {
    id,
    label,
    unit,
    value: rounded,
    limit,
    pct: limit > 0 ? Math.round((rounded / limit) * 100) : 0,
    status: over ? 'over' : 'ok',
    knownItems,
    totalItems,
    partial,
    overBy: over ? roundValue(id, rounded - limit) : null,
    hint,
  };
}

/**
 * Оценка лимитов за день по позициям приёмов.
 * Значения микро берутся на порцию (как хранит дневник), отсутствие данных → null.
 */
export function evaluateNutrientLimits(
  dayMealsOrItems: Record<string, any[]> | any[] | null | undefined,
  opts: { kcalTarget?: number | null } = {},
): NutrientLimitRow[] {
  const items = flattenMealItems(dayMealsOrItems);
  const totalItems = items.length;
  let sodiumSum = 0;
  let sodiumKnown = 0;
  let sugarSum = 0;
  let sugarKnown = 0;
  let satFatSum = 0;
  let satFatKnown = 0;

  for (const item of items) {
    const lim = extractItemLimits(item);
    if (lim.sodiumMg !== null) {
      sodiumSum += lim.sodiumMg;
      sodiumKnown++;
    }
    if (lim.sugarG !== null) {
      sugarSum += lim.sugarG;
      sugarKnown++;
    }
    if (lim.satFatG !== null) {
      satFatSum += lim.satFatG;
      satFatKnown++;
    }
  }

  const sugarLimit = sugarLimitGrams(opts.kcalTarget);
  const satFatLimit = satFatLimitGrams(opts.kcalTarget);

  return [
    buildRow(
      'sodium',
      'Натрий',
      'мг',
      '≤ 2300 мг/сут (верхний ориентир; WHO — менее 2 г)',
      sodiumKnown > 0 ? sodiumSum : null,
      SODIUM_LIMIT_MG,
      sodiumKnown,
      totalItems,
    ),
    buildRow(
      'sugar',
      'Сахар',
      'г',
      `менее 10% энергии цели: ${sugarLimit} г при ${Math.round(Number(opts.kcalTarget) > 0 ? Number(opts.kcalTarget) : DEFAULT_KCAL_TARGET)} ккал (WHO)`,
      sugarKnown > 0 ? sugarSum : null,
      sugarLimit,
      sugarKnown,
      totalItems,
    ),
    buildRow(
      'satFat',
      'Насыщенные жиры',
      'г',
      `не более 10% энергии цели: ${satFatLimit} г (WHO)`,
      satFatKnown > 0 ? satFatSum : null,
      satFatLimit,
      satFatKnown,
      totalItems,
    ),
  ];
}

/** Текстовые предупреждения по превышениям (для тоста/печати/тестов). */
export function formatLimitWarnings(rows: readonly NutrientLimitRow[]): string[] {
  return rows
    .filter((r) => r.status === 'over')
    .map((r) => `${r.label}: ${r.value} ${r.unit} — выше ориентира ${r.limit} ${r.unit} на ${r.overBy} ${r.unit}`);
}
