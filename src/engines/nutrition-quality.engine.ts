import { FOOD_DB } from '../core/nutrition-database';
import { getMicro, getSatFatGrams, getOmega3Grams, getMicroRda } from '../core/nutrition-micros';

interface MealItem {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  category?: string;
  id?: string;
  /** FIX (аудит NUT-18): дневник хранит продукт в `foodId`, а не `id`. */
  foodId?: string;
  amount?: number;
  qty?: number;
  /** Микро на ПОРЦИЮ (как их пишет дневник); нужны для сканов/кастомных блюд. */
  micros?: Record<string, number>;
  fiber?: number;
}

export interface QualityScore {
  total: number;
  breakdown: {
    microDensity: number; // 0-30
    macroBalance: number; // 0-20
    fiber: number; // 0-15
    fatQuality: number; // 0-15
    wholeFoods: number; // 0-20
  };
  microDeficiencies: { nutrient: string; current: number; target: number; unit: string }[];
  glycemicLoad: number;
}

const MICRO_TARGETS: Record<string, { target: number; unit: string; label: string }> = {
  Fe: { target: 18, unit: 'мг', label: 'Железо' },
  Mg: { target: 400, unit: 'мг', label: 'Магний' },
  Zn: { target: 15, unit: 'мг', label: 'Цинк' },
  Ca: { target: 1000, unit: 'мг', label: 'Кальций' },
  VitC: { target: 90, unit: 'мг', label: 'Витамин C' },
  VitD: { target: 15, unit: 'мкг', label: 'Витамин D' },
  VitB12: { target: 2.4, unit: 'мкг', label: 'B12' },
  K: { target: 3500, unit: 'мг', label: 'Калий' },
};

export function calcMealQuality(items: MealItem[]): QualityScore {
  const foodDBCache = new Map<string, (typeof FOOD_DB)[0]>();
  FOOD_DB.forEach((f) => foodDBCache.set(f.id, f));
  FOOD_DB.forEach((f) => foodDBCache.set(f.name.toLowerCase(), f));

  // Aggregate macro totals
  let totalKcal = 0,
    totalP = 0,
    totalF = 0,
    totalC = 0,
    totalFiber = 0;
  let totalSatFat = 0,
    totalOmega3 = 0;
  let wholeFoodKcal = 0,
    processedKcal = 0;
  const microTotals: Record<string, number> = {};

  for (const item of items) {
    totalKcal += item.kcal;
    totalP += item.p;
    totalF += item.f;
    totalC += item.c;

    // Bug 3: scale by portion (amount ?? qty ?? 100).
    const _rawAmt = item.amount ?? item.qty ?? 100;
    const _amtNum = typeof _rawAmt === 'string' ? parseFloat(_rawAmt) || 100 : (_rawAmt as number);
    const factor = _amtNum / 100;
    // FIX (аудит NUT-18): дневник хранит продукт в `foodId`, а не в `id`.
    const _foodId = typeof item.foodId === 'string' ? item.foodId.trim() : '';
    const food =
      (_foodId ? foodDBCache.get(_foodId) : undefined) ||
      (item.id ? foodDBCache.get(item.id) : undefined) ||
      foodDBCache.get((item.name || '').toLowerCase());
    if (food) {
      totalFiber += (food.fiber || 0) * factor;
      // P0-fix: используем getMicro для всех нутриентов — иначе K/Na/Mg/Zn из electrolytes/trace терялись
      // (раньше читали только food.micros). Это занижало microDensity и ломало PRAL/Na-K в отчётах.
      for (const tgtKey of Object.keys(MICRO_TARGETS)) {
        const v = getMicro(food, tgtKey);
        if (v > 0) microTotals[tgtKey] = (microTotals[tgtKey] || 0) + v * factor;
      }
      // Bug 6: only fast_food is 'processed'; sports supplements (whey/casein/creatine) are NOT junk.
      if (food.category === 'fast_food') {
        processedKcal += item.kcal;
      } else {
        wholeFoodKcal += item.kcal;
      }
      // P0-fix: нормализуем насыщенные жиры (г) и омега-3 (г) из getSatFatGrams/getOmega3Grams
      totalSatFat += getSatFatGrams(food) * factor;
      totalOmega3 += getOmega3Grams(food) * factor;
    } else {
      // FIX (аудит NUT-18): скан/кастом/рецепт вне FOOD_DB — берём СОХРАНЁННЫЕ микро
      // (они уже на порцию), иначе качество реального дня падало до нуля.
      const stored = item.micros || {};
      const storedFiber = Number(stored['fiber_g']);
      if (Number.isFinite(storedFiber) && storedFiber > 0) totalFiber += storedFiber;
      else if (Number(item.fiber) > 0) totalFiber += (Number(item.fiber) * _amtNum) / 100;
      for (const tgtKey of Object.keys(MICRO_TARGETS)) {
        const v = Number(stored[tgtKey]);
        if (Number.isFinite(v) && v > 0) microTotals[tgtKey] = (microTotals[tgtKey] || 0) + v;
      }
      totalSatFat += Number(stored['SatFat'] ?? stored['saturated_fat_g']) || 0;
      const storedO3 = Number(stored['Omega3'] ?? stored['omega_3_mg']) || 0;
      totalOmega3 += stored['omega_3_mg'] && !stored['Omega3'] ? storedO3 / 1000 : storedO3;
      if (item.category === 'fast_food') processedKcal += item.kcal;
      else wholeFoodKcal += item.kcal;
    }
  }

  // Breakdown scoring: %RDA-взвешенное покрытие по целевым микронутриентам (макс 30)
  const targetEntries = Object.entries(MICRO_TARGETS);
  const rdaCoverageSum = targetEntries.reduce((sum, [k, tgt]) => {
    const rda = getMicroRda(k, 'male') || tgt.target;
    const actual = microTotals[k] || 0;
    return sum + Math.min(1, rda > 0 ? actual / rda : 0);
  }, 0);
  const microDensity = Math.min(30, Math.round((rdaCoverageSum / targetEntries.length) * 30));

  const pPct = totalKcal > 0 ? ((totalP * 4) / totalKcal) * 100 : 0;
  const fPct = totalKcal > 0 ? ((totalF * 9) / totalKcal) * 100 : 0;
  const cPct = totalKcal > 0 ? ((totalC * 4) / totalKcal) * 100 : 0;
  let macroBalance = 20;
  if (pPct < 15 || pPct > 35) macroBalance -= 5;
  if (fPct < 15 || fPct > 40) macroBalance -= 5;
  if (cPct < 30 || cPct > 60) macroBalance -= 5;
  macroBalance = Math.max(0, macroBalance);

  const fiber = Math.min(15, Math.round((totalFiber / 30) * 15));
  const totalSatFatG = totalSatFat;
  const fatQuality =
    totalOmega3 >= 1.6
      ? 15
      : totalOmega3 >= 0.8
        ? Math.min(15, 10 + Math.round((1 - Math.min(1, totalSatFatG / Math.max(1, totalF))) * 5))
        : Math.min(15, Math.round((1 - Math.min(1, totalSatFatG / Math.max(1, totalF))) * 15));
  const wholeFoodPct = totalKcal > 0 ? wholeFoodKcal / totalKcal : 0.5;
  const wholeFoods = Math.min(20, Math.round(wholeFoodPct * 20));

  // Micro deficiencies
  const microDeficiencies: QualityScore['microDeficiencies'] = [];
  for (const [key, tgt] of targetEntries) {
    const rda = getMicroRda(key, 'male') || tgt.target;
    const current = microTotals[key] || 0;
    if (current < rda * 0.7) {
      microDeficiencies.push({ nutrient: tgt.label, current: Math.round(current), target: rda, unit: tgt.unit });
    }
  }

  // Real GI-based Glycemic Load across items using net carbs
  let computedGL = 0;
  for (const item of items) {
    const _rawAmt = item.amount ?? item.qty ?? 100;
    const _amtNum = typeof _rawAmt === 'string' ? parseFloat(_rawAmt) || 100 : (_rawAmt as number);
    const _foodId = typeof item.foodId === 'string' ? item.foodId.trim() : '';
    const food =
      (_foodId ? foodDBCache.get(_foodId) : undefined) ||
      (item.id ? foodDBCache.get(item.id) : undefined) ||
      foodDBCache.get((item.name || '').toLowerCase());
    const netC = Math.max(0, (item.c || 0) - ((food?.fiber || 0) * _amtNum) / 100);
    const gi = food?.gi ?? (item.category === 'veg_fruit' ? 35 : item.category === 'dairy' ? 30 : 45);
    computedGL += (gi * netC) / 100;
  }
  const glycemicLoad = Math.round(computedGL);

  const total = microDensity + macroBalance + fiber + fatQuality + wholeFoods;

  // P2-fix: removed saveNutritionV2Data side effect — calcMealQuality is a pure
  // scoring function and should not write to localStorage. Callers that want to
  // persist the quality score should do so explicitly. This was causing test
  // runs to mutate shared localStorage state and made the function non-idempotent.
  return {
    total,
    breakdown: { microDensity, macroBalance, fiber, fatQuality, wholeFoods },
    microDeficiencies,
    glycemicLoad,
  };
}

export function getQualityLabel(score: number): { label: string; color: string; emoji: string } {
  if (score >= 85) return { label: 'Отлично', color: '#22c55e', emoji: '🌟' };
  if (score >= 70) return { label: 'Хорошо', color: '#00e68a', emoji: '👍' };
  if (score >= 55) return { label: 'Средне', color: '#f59e0b', emoji: '📊' };
  if (score >= 40) return { label: 'Ниже среднего', color: '#f97316', emoji: '⚠️' };
  return { label: 'Плохо', color: '#ef4444', emoji: '🔴' };
}
