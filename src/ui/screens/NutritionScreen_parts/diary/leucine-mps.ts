import { findFoodById, FOOD_DB } from '../../../../core/nutrition-database';

export interface MpsContext {
  weightKg?: number;
  age?: number;
}

export interface MealMpsAnalysis {
  proteinG: number;
  leucineMg: number;
  leucineTargetMg: number;
  proteinTargetG: number;
  hitMps: boolean;
  proteinShortfallG: number;
  status: 'optimal' | 'partial' | 'low';
}

export interface DailyMpsSummary {
  totalMeals: number;
  anabolicMeals: number;
  targetAnabolicMeals: number;
  totalProteinG: number;
  totalLeucineMg: number;
  evennessPct: number;
  grade: 'A' | 'B' | 'C';
  tip: string;
}

function parseItemGrams(qty: unknown): number {
  if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) return qty;
  const s = String(qty ?? '').trim();
  const m = s.match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return 100;
  const v = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : 100;
}

function leucinePerGProteinFallback(name: string, category?: string): number {
  const n = name.toLowerCase();
  const cat = String(category || '').toLowerCase();
  if (/whey|изолят|сыворот|гидролизат|казеин|протеин|protein_shake|bcaa/.test(n) || cat === 'supplement') {
    return 108;
  }
  if (/творог|сыр|йогурт|кефир|молок|ряжен|яйц|яич|омлет|белок яич/.test(n) || cat === 'dairy') {
    return 88;
  }
  if (
    /куриц|курин|индей|говяд|телят|свин|утк|крол|рыб|лосос|семг|форел|тунец|треск|минтай|кревет|кальмар|мяс/.test(
      n,
    ) ||
    cat === 'protein'
  ) {
    return 80;
  }
  if (/соя|соев|тофу|чечевиц|нут|фасол|горох|боб|эдамаме/.test(n)) {
    return 74;
  }
  return 68;
}

/**
 * Порог лейцина на приём для стимуляции mTORC1/MPS (Schoenfeld & Aragon 2018 JISSN; Moore et al.):
 * 2500 мг для взрослых <50 лет, 3000 мг при возрастной анаболической резистентности (>=50).
 */
export function leucineThresholdMg(age?: number): number {
  return age != null && Number.isFinite(age) && age >= 50 ? 3000 : 2500;
}

/** Ориентир белка на приём (~0.4 г/кг, диапазон 20–55 г). */
export function mealProteinTargetG(weightKg?: number): number {
  const w = Number(weightKg);
  const safeW = Number.isFinite(w) && w > 30 ? w : 80;
  return Math.max(20, Math.min(55, Math.round(safeW * 0.4)));
}

/** Оценка лейцина (мг) для одной записи дневника. */
export function estimateItemLeucineMg(item: {
  name?: string;
  foodId?: string;
  qty?: number | string;
  p?: number;
  protein?: number;
  category?: string;
  micros?: Record<string, any>;
}): number {
  const grams = parseItemGrams(item?.qty);
  const nameLower = String(item?.name || '')
    .trim()
    .toLowerCase();
  const food =
    (item?.foodId ? findFoodById(item.foodId) : undefined) ||
    (nameLower ? FOOD_DB.find((f) => f.name.toLowerCase() === nameLower) : undefined);

  const dbLeuPer100 = (food as any)?.amino_acid_profile_100g?.leucine_mg ?? (food?.micros as any)?.Leucine;
  if (typeof dbLeuPer100 === 'number' && Number.isFinite(dbLeuPer100) && dbLeuPer100 > 0) {
    return Math.round((dbLeuPer100 * grams) / 100);
  }

  const itemLeu = item?.micros?.Leucine ?? item?.micros?.leucine_mg;
  if (typeof itemLeu === 'number' && Number.isFinite(itemLeu) && itemLeu > 0) {
    return Math.round(itemLeu);
  }

  const proteinG = Math.max(0, Number(item?.p ?? item?.protein) || 0);
  if (proteinG <= 0) return 0;
  return Math.round(proteinG * leucinePerGProteinFallback(String(item?.name || ''), item?.category ?? food?.category));
}

/** Анализ одного приёма пищи на достижение лейцинового/MPS-порога. */
export function analyzeMealMps(items: any[], ctx?: MpsContext): MealMpsAnalysis {
  const list = Array.isArray(items) ? items : [];
  let proteinG = 0;
  let leucineMg = 0;
  for (const it of list) {
    proteinG += Math.max(0, Number(it?.p ?? it?.protein) || 0);
    leucineMg += estimateItemLeucineMg(it);
  }
  proteinG = Math.round(proteinG * 10) / 10;
  leucineMg = Math.round(leucineMg);
  const leucineTargetMg = leucineThresholdMg(ctx?.age);
  const proteinTargetG = mealProteinTargetG(ctx?.weightKg);
  const hitMps = leucineMg >= leucineTargetMg || proteinG >= proteinTargetG;
  const deficitMg = Math.max(0, leucineTargetMg - leucineMg);
  const proteinShortfallG = hitMps ? 0 : Math.max(1, Math.ceil(deficitMg / 80));
  const status: MealMpsAnalysis['status'] = hitMps ? 'optimal' : leucineMg >= leucineTargetMg * 0.6 ? 'partial' : 'low';
  return {
    proteinG,
    leucineMg,
    leucineTargetMg,
    proteinTargetG,
    hitMps,
    proteinShortfallG,
    status,
  };
}

/** Сводка суточного распределения белка по приёмам (анаболические «волны» MPS). */
export function analyzeDailyMpsDistribution(dayMeals: Record<string, any[]>, ctx?: MpsContext): DailyMpsSummary {
  const entries = Object.values(dayMeals || {}).filter((items) => Array.isArray(items) && items.length > 0);
  if (entries.length === 0) {
    return {
      totalMeals: 0,
      anabolicMeals: 0,
      targetAnabolicMeals: 4,
      totalProteinG: 0,
      totalLeucineMg: 0,
      evennessPct: 0,
      grade: 'C',
      tip: 'Добавьте белковые приёмы пищи в течение дня (~0.4 г/кг за приём).',
    };
  }

  const analyses = entries.map((items) => analyzeMealMps(items, ctx));
  const totalMeals = analyses.length;
  const anabolicMeals = analyses.filter((a) => a.hitMps).length;
  const totalProteinG = Math.round(analyses.reduce((s, a) => s + a.proteinG, 0) * 10) / 10;
  const totalLeucineMg = analyses.reduce((s, a) => s + a.leucineMg, 0);
  const targetAnabolicMeals = totalProteinG < 100 ? 3 : 4;

  // Равномерность распределения белка: 1 - нормированный разброс, плюс штраф за >60% белка в 1 приёме
  const proteins = analyses.map((a) => a.proteinG);
  const meanP = totalProteinG / totalMeals;
  let evennessPct = 100;
  if (totalProteinG <= 0) {
    evennessPct = 0;
  } else if (totalMeals === 1) {
    evennessPct = 35;
  } else {
    const variance = proteins.reduce((s, p) => s + (p - meanP) ** 2, 0) / totalMeals;
    const cv = meanP > 0 ? Math.sqrt(variance) / meanP : 1;
    const maxShare = Math.max(...proteins) / totalProteinG;
    const sharePenalty = maxShare > 0.6 ? Math.round((maxShare - 0.6) * 80) : 0;
    evennessPct = Math.max(15, Math.min(100, Math.round(100 - cv * 48 - sharePenalty)));
  }

  const grade: DailyMpsSummary['grade'] =
    anabolicMeals >= Math.min(3, targetAnabolicMeals) && evennessPct >= 70
      ? 'A'
      : anabolicMeals >= 2 && evennessPct >= 50
        ? 'B'
        : 'C';

  let tip = 'Отличное распределение: стабильные mTOR-импульсы в течение дня.';
  if (totalMeals < 3) {
    tip = `Разбейте белок на 3–4 приёма с шагом 3–5 ч для повторной стимуляции синтеза белка.`;
  } else if (anabolicMeals < Math.min(totalMeals, targetAnabolicMeals)) {
    const targetLeucineG = ((analyses[0]?.leucineTargetMg || 2500) / 1000).toFixed(1);
    tip = `Не все приёмы добирают порог лейцина (~${targetLeucineG} г) — выровняйте порции белка.`;
  } else if (evennessPct < 65) {
    tip = 'Большая часть белка смещена в один приём — перенесите 10–15 г белка в более лёгкий приём.';
  }

  return {
    totalMeals,
    anabolicMeals,
    targetAnabolicMeals,
    totalProteinG,
    totalLeucineMg,
    evennessPct,
    grade,
    tip,
  };
}
