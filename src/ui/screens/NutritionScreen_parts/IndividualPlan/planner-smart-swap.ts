/**
 * planner-smart-swap.ts — умная порционная замена продукта + авто-доводка дня.
 *
 * При замене продукта в приёме:
 *  1) Выбирает основную макро-ось заменяемой позиции (Б / У / Ж / ккал)
 *     и пересчитывает граммовку нового продукта так, чтобы сохранить
 *     целевой вклад позиции по этой оси (шаг 5 г, разумные порционные рамки).
 *  2) Пересчитывает КБЖУ, клетчатку, лейцин и натрий позиции и тоталы приёмов.
 *  3) Вызывает `polishDayBilateral`, чтобы весь день остался сбалансированным
 *     вокруг дневных целей.
 */

import { FOOD_DB, type FoodItem } from '../../../../core/nutrition-database';
import { isProteinPowderId } from './food-availability';
import {
  polishDayBilateral,
  deviationPct,
  type CorrectorItem,
  type CorrectorMeal,
  type DayTargets,
} from './day-target-corrector';
import { itemSodiumMg } from './planner-meal-sodium';

export interface SmartSwapFood {
  id: string;
  name: string;
  category?: string;
  foodState?: string;
  protein?: number;
  fat?: number;
  carbs?: number;
  kcal?: number;
  fiber?: number;
  protein_100g?: number;
  fat_100g?: number;
  carbs_100g?: number;
  kcal_100g?: number;
  fiber_100g?: number;
  role?: string;
  na?: number;
  gi?: number;
  servingSize?: string;
  micros?: Record<string, number | undefined>;
  amino_acid_profile_100g?: { leucine_mg?: number };
}

export interface SmartSwapOldItem {
  id?: string;
  name?: string;
  amount?: number;
  kcal?: number;
  p?: number;
  f?: number;
  c?: number;
  fiber?: number;
  leucine_mg?: number;
  na?: number;
  role?: string;
  _fixedGrams?: number;
  _cocktail?: { kind: string; name: string; group: string };
}

export interface SmartSwapPolishOpts {
  tolPct?: number;
  weightKg?: number;
  budget?: string;
  fiberCapG?: number;
  nutCapG?: number;
  allowCoreScale?: boolean;
  singleDenseStarch?: boolean;
}

export interface SmartSwapResult {
  meals: CorrectorMeal[];
  totals: DayTargets & { fiber: number; leucine_mg?: number; na?: number };
  deviationPct: number;
  deltaFromTarget: DayTargets;
  swappedGrams: number;
  polishApplied: boolean;
}

type SwapAxis = 'protein' | 'carb' | 'fat' | 'kcal';

function cloneDeep<T>(value: T): T {
  if (value === undefined || value === null) return value;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // fallback below
    }
  }
  return JSON.parse(JSON.stringify(value));
}

function foodPer100(food: SmartSwapFood) {
  const p = Number(food.protein_100g ?? food.protein ?? 0) || 0;
  const f = Number(food.fat_100g ?? food.fat ?? 0) || 0;
  const c = Number(food.carbs_100g ?? food.carbs ?? 0) || 0;
  const rawKcal = Number(food.kcal_100g ?? food.kcal ?? 0) || 0;
  const kcal = rawKcal > 0 ? rawKcal : Math.round(4 * p + 9 * f + 4 * c);
  const fiber = Number(food.fiber_100g ?? food.fiber ?? 0) || 0;
  return { p, f, c, kcal, fiber };
}

function isProteinPowderFood(food: SmartSwapFood, per100P: number): boolean {
  const id = String(food.id || '');
  if (isProteinPowderId(id)) return true;
  if (food.foodState === 'powder') return true;
  if (food.category === 'supplement' && per100P >= 40) return true;
  return /whey|casein|protein_powder|isolate|hydrolysate/i.test(id);
}

function isSpiceOrOtherFood(food: SmartSwapFood): boolean {
  const id = String(food.id || '');
  return food.category === 'other' || id.startsWith('spice_');
}

function resolvePrimaryAxis(oldItem: SmartSwapOldItem): SwapAxis {
  const role = String(oldItem.role || '');
  if (role === 'protein' || role === 'fast_protein' || role === 'slow_protein') return 'protein';
  if (role === 'carb_slow' || role === 'carb_fast') return 'carb';
  if (role === 'fat') return 'fat';
  if (role === 'veg' || role === 'fruit') return 'kcal';

  if (oldItem.id) {
    if (isProteinPowderId(oldItem.id)) return 'protein';
    const oldDb: FoodItem | undefined = FOOD_DB.find((x) => x.id === oldItem.id);
    if (oldDb) {
      if (oldDb.category === 'protein') return 'protein';
      if (oldDb.category === 'dairy') {
        if (oldDb.protein >= oldDb.fat && oldDb.protein >= oldDb.carbs) return 'protein';
        if (oldDb.fat > oldDb.protein && oldDb.fat >= oldDb.carbs) return 'fat';
        return 'carb';
      }
      if (oldDb.category === 'grain' || oldDb.category === 'carb') return 'carb';
      if (oldDb.category === 'fat') return 'fat';
      if (oldDb.category === 'veg_fruit') return 'kcal';
    }
  }

  const pK = 4 * (Number(oldItem.p) || 0);
  const cK = 4 * (Number(oldItem.c) || 0);
  const fK = 9 * (Number(oldItem.f) || 0);
  const tot = pK + cK + fK;
  if (tot > 0) {
    if (pK >= cK && pK >= fK && pK / tot >= 0.45) return 'protein';
    if (cK >= pK && cK >= fK && cK / tot >= 0.45) return 'carb';
    if (fK >= pK && fK >= cK && fK / tot >= 0.5) return 'fat';
  }
  return 'kcal';
}

function resolvePortionBounds(oldItem: SmartSwapOldItem, newFood: SmartSwapFood, axis: SwapAxis, per100P: number): [number, number] {
  if (isProteinPowderFood(newFood, per100P)) return [15, 60];
  if (isSpiceOrOtherFood(newFood)) return [5, 10];
  if (newFood.category === 'fat' || (axis === 'fat' && !newFood.category)) return [5, 80];
  if (newFood.category === 'veg_fruit' || oldItem.role === 'veg' || oldItem.role === 'fruit') return [40, 350];
  if (
    axis === 'protein' ||
    axis === 'carb' ||
    newFood.category === 'protein' ||
    newFood.category === 'carb' ||
    newFood.category === 'grain' ||
    newFood.category === 'dairy'
  ) {
    return [30, 450];
  }
  return [5, 450];
}

function inferReplacementRole(oldItem: SmartSwapOldItem, newFood: SmartSwapFood, per100: { p: number; f: number; c: number }): string | undefined {
  if (newFood.role) return newFood.role;
  if (isProteinPowderFood(newFood, per100.p)) return 'protein';
  if (newFood.category === 'protein') return 'protein';
  if (newFood.category === 'dairy') {
    if (per100.p >= per100.f && per100.p >= per100.c) return 'protein';
    return per100.f > per100.p ? 'fat' : 'carb_slow';
  }
  if (newFood.category === 'grain' || newFood.category === 'carb') return 'carb_slow';
  if (newFood.category === 'fat') return 'fat';
  if (newFood.category === 'veg_fruit') {
    return per100.c >= 8 && (newFood.gi ?? 0) >= 35 ? 'fruit' : 'veg';
  }
  return oldItem.role;
}

/**
 * Вычисляет умную граммовку нового продукта на замену `oldItem`,
 * сохраняя основной макрос позиции с шагом 5 г и безопасными границами порции.
 */
export function computeSmartSwapGrams(oldItem: SmartSwapOldItem, newFood: SmartSwapFood): number {
  const n100 = foodPer100(newFood);
  const axis = resolvePrimaryAxis(oldItem);
  const [minG, maxG] = resolvePortionBounds(oldItem, newFood, axis, n100.p);

  const oldP = Number(oldItem.p) || 0;
  const oldC = Number(oldItem.c) || 0;
  const oldF = Number(oldItem.f) || 0;
  const oldKcal = Number(oldItem.kcal) || Math.round(4 * oldP + 9 * oldF + 4 * oldC);

  let rawGrams: number | null = null;
  if (axis === 'protein' && oldP > 0 && n100.p >= 0.5) {
    rawGrams = oldP / (n100.p / 100);
  } else if (axis === 'carb' && oldC > 0 && n100.c >= 0.5) {
    rawGrams = oldC / (n100.c / 100);
  } else if (axis === 'fat' && oldF > 0 && n100.f >= 0.5) {
    rawGrams = oldF / (n100.f / 100);
  }

  if ((rawGrams === null || !Number.isFinite(rawGrams) || rawGrams <= 0) && oldKcal > 0 && n100.kcal >= 1) {
    rawGrams = oldKcal / (n100.kcal / 100);
  }

  if (rawGrams === null || !Number.isFinite(rawGrams) || rawGrams <= 0) {
    rawGrams = Number(oldItem.amount) > 0 ? Number(oldItem.amount) : 100;
  }

  const rounded = Math.round(rawGrams / 5) * 5;
  const safeMin = Math.max(5, minG);
  return Math.max(safeMin, Math.min(maxG, rounded));
}

/**
 * Пересчитывает тоталы приёмов из позиций (с сохранением известного натрия).
 */
export function recalcSwapMealsTotals(meals: CorrectorMeal[]): void {
  for (const m of meals) {
    let kcal = 0;
    let p = 0;
    let f = 0;
    let c = 0;
    let fiber = 0;
    let leucine = 0;
    for (const it of m.items || []) {
      kcal += Number(it.kcal) || 0;
      p += Number(it.p) || 0;
      f += Number(it.f) || 0;
      c += Number(it.c) || 0;
      fiber += Number(it.fiber) || 0;
      leucine += Number(it.leucine_mg) || 0;
    }
    const naSum = Math.round((m.items || []).reduce((s, it) => s + itemSodiumMg(it), 0));
    const nextTotals: any = {
      kcal: Math.round(kcal),
      p: Math.round(p * 10) / 10,
      f: Math.round(f * 10) / 10,
      c: Math.round(c * 10) / 10,
      fiber: Math.round(fiber * 10) / 10,
      leucine_mg: Math.round(leucine),
    };
    if (naSum > 0) nextTotals.na = naSum;
    m.totals = nextTotals;
  }
}

function sumSwapDayTotals(meals: CorrectorMeal[]): DayTargets & { fiber: number; leucine_mg: number; na?: number } {
  let kcal = 0;
  let p = 0;
  let f = 0;
  let c = 0;
  let fiber = 0;
  let leucine = 0;
  let naSum = 0;
  let hasNa = false;
  for (const m of meals) {
    const t: any = m.totals || {};
    kcal += Number(t.kcal) || 0;
    p += Number(t.p) || 0;
    f += Number(t.f) || 0;
    c += Number(t.c) || 0;
    fiber += Number(t.fiber) || 0;
    leucine += Number(t.leucine_mg) || 0;
    if (typeof t.na === 'number') {
      hasNa = true;
      naSum += t.na;
    }
  }
  const out: DayTargets & { fiber: number; leucine_mg: number; na?: number } = {
    kcal: Math.round(kcal),
    p: Math.round(p * 10) / 10,
    f: Math.round(f * 10) / 10,
    c: Math.round(c * 10) / 10,
    fiber: Math.round(fiber * 10) / 10,
    leucine_mg: Math.round(leucine),
  };
  if (hasNa && Math.round(naSum) > 0) out.na = Math.round(naSum);
  return out;
}

/**
 * Клонирует приёмы дня, заменяет `meals[mealIdx].items[itemIdx]` на `newFood` с умной граммовкой,
 * пересчитывает тоталы приёмов и прогоняет `polishDayBilateral` для сохранения дневного баланса.
 */
export function applySmartSwapAndRebalance(
  meals: CorrectorMeal[],
  mealIdx: number,
  itemIdx: number,
  newFood: SmartSwapFood,
  targets: DayTargets,
  opts?: SmartSwapPolishOpts,
): SmartSwapResult {
  const nextMeals: CorrectorMeal[] = Array.isArray(meals) ? cloneDeep(meals) : [];
  const safeTargets: DayTargets = {
    kcal: Number.isFinite(targets?.kcal) && targets.kcal > 0 ? targets.kcal : 0,
    p: Number.isFinite(targets?.p) && targets.p > 0 ? targets.p : 0,
    f: Number.isFinite(targets?.f) && targets.f > 0 ? targets.f : 0,
    c: Number.isFinite(targets?.c) && targets.c > 0 ? targets.c : 0,
  };

  let swappedGrams = 0;
  const targetMeal = nextMeals[mealIdx];
  const oldItem = targetMeal?.items?.[itemIdx];
  if (targetMeal && oldItem && newFood && typeof newFood === 'object' && newFood.name) {
    swappedGrams = computeSmartSwapGrams(oldItem, newFood);
    const ratio = swappedGrams / 100;
    const n100 = foodPer100(newFood);
    const leuPer100 =
      newFood.amino_acid_profile_100g?.leucine_mg ??
      (newFood.micros?.Leucine != null ? Number(newFood.micros.Leucine) : Math.round(n100.p * 75));
    const p = Math.round(n100.p * ratio * 10) / 10;
    const f = Math.round(n100.f * ratio * 10) / 10;
    const c = Math.round(n100.c * ratio * 10) / 10;
    const kcal = Math.round(4 * p + 9 * f + 4 * c);
    const fiber = Math.round(n100.fiber * ratio * 10) / 10;
    const leucine_mg = Math.round(leuPer100 * ratio);
    const nextRole = inferReplacementRole(oldItem, newFood, n100);

    const replacement: CorrectorItem = {
      ...oldItem,
      name: newFood.name,
      id: newFood.id,
      amount: swappedGrams,
      kcal,
      p,
      f,
      c,
      fiber,
      leucine_mg,
      ...(nextRole ? { role: nextRole } : {}),
    };
    delete (replacement as any)._fixedGrams;
    if (!isProteinPowderFood(newFood, n100.p) && (replacement as any)._cocktail?.kind === 'protein') {
      delete (replacement as any)._cocktail;
    }
    const replNa = itemSodiumMg({ id: newFood.id, amount: swappedGrams, na: newFood.na } as any);
    if (replNa > 0) replacement.na = replNa;
    else delete replacement.na;

    targetMeal.items[itemIdx] = replacement;
    // Смена состава приёма сбрасывает provenance прежнего рецепта
    if (targetMeal.recipeApplied || targetMeal.recipeAppliedData || targetMeal.recipeApplied2 || targetMeal.recipeAppliedData2) {
      delete targetMeal.recipeApplied;
      delete targetMeal.recipeAppliedData;
      delete targetMeal.recipeApplied2;
      delete targetMeal.recipeAppliedData2;
    }
  }

  recalcSwapMealsTotals(nextMeals);

  const hasTargets = safeTargets.kcal > 0 || safeTargets.p > 0 || safeTargets.f > 0 || safeTargets.c > 0;
  let polishApplied = false;
  if (hasTargets && nextMeals.length > 0) {
    const pol = polishDayBilateral(nextMeals, safeTargets, opts);
    polishApplied = pol.applied;
    recalcSwapMealsTotals(nextMeals);
  }

  const totals = sumSwapDayTotals(nextMeals);
  const devPct = hasTargets ? deviationPct(totals, safeTargets) : 0;
  const deltaFromTarget: DayTargets = {
    kcal: Math.round(totals.kcal - safeTargets.kcal),
    p: Math.round((totals.p - safeTargets.p) * 10) / 10,
    f: Math.round((totals.f - safeTargets.f) * 10) / 10,
    c: Math.round((totals.c - safeTargets.c) * 10) / 10,
  };

  return {
    meals: nextMeals,
    totals,
    deviationPct: devPct,
    deltaFromTarget,
    swappedGrams,
    polishApplied,
  };
}
