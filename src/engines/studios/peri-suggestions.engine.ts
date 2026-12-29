/**
 * peri-suggestions.engine.ts — R-06: подсказки еды до/после тренировки,
 * электролиты и кофеин. Только локальные данные (FOOD_DB и существующие
 * движки), без сети.
 *
 * Подбор блюд — детерминированная эвристика представления (плотность
 * углеводов/белка, низкий жир/клетчатка), а не медицинская рекомендация.
 * Жидкость/электролиты считает nutrition-periworkout.engine; дозы кофеина —
 * ISSN 2021 (3–6 мг/кг, кап 400 мг/сут EFSA) из mix-evidence-doses.
 */
import { FOOD_DB, type FoodItem } from '../../core/nutrition-database';
import { computePeriWorkoutNutrition } from '../nutrition-periworkout.engine';
import { evidenceFor } from '../mix-evidence-doses.engine';

export interface PeriTargets {
  preCarbG: number;
  postCarbG: number;
  postProteinG: number;
  intraCarbG?: number;
}

export interface FoodSuggestion {
  id: string;
  name: string;
  grams: number;
  kcal: number;
  carbsG: number;
  proteinG: number;
  reason: string;
}

/** ISSN 2021 (Guest et al.): кофеин 3–6 мг/кг; в EVIDENCE_DOSES.caffeine то же. */
const CAFFEINE_MIN_MG_PER_KG = 3;
const CAFFEINE_MAX_MG_PER_KG = 6;

const round1 = (v: number): number => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const per100 = (value: number, grams: number): number => round1((value * grams) / 100);

function resolveLimit(limit?: number): number {
  if (limit === undefined) return 3;
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return 3;
  const n = Math.floor(limit);
  if (n <= 0) return 0;
  return Math.min(n, 20);
}

function excludedSet(excludeIds?: string[]): Set<string> {
  const set = new Set<string>();
  if (!Array.isArray(excludeIds)) return set;
  for (const id of excludeIds) {
    if (typeof id === 'string' && id.trim()) set.add(id.trim().toLowerCase());
  }
  return set;
}

function toPortionGrams(rawGrams: number): number {
  return clamp(Math.round(rawGrams / 5) * 5, 20, 400);
}

const PRE_CATEGORIES: ReadonlySet<FoodItem['category']> = new Set(['grain', 'carb', 'veg_fruit']);

/** До тренировки: больше углеводов на 100 г, минимум жира/белка/клетчатки. */
function preScore(f: FoodItem): number | null {
  if (
    !Number.isFinite(f.carbs) ||
    !Number.isFinite(f.fat) ||
    !Number.isFinite(f.protein) ||
    !Number.isFinite(f.fiber)
  ) {
    return null;
  }
  if (!PRE_CATEGORIES.has(f.category)) return null;
  if (f.carbs < 10 || f.fat > 5 || f.protein > 12 || f.fiber > 6) return null;
  return f.carbs - f.fat * 2 - f.protein * 0.5 - f.fiber * 0.3;
}

const POST_PROTEIN_CATEGORIES: ReadonlySet<FoodItem['category']> = new Set(['protein', 'dairy', 'supplement']);

/** После тренировки: белковые источники с умеренным жиром (порошки — быстрый белок). */
function postProteinScore(f: FoodItem): number | null {
  if (!Number.isFinite(f.protein) || !Number.isFinite(f.fat) || !Number.isFinite(f.carbs)) return null;
  if (!POST_PROTEIN_CATEGORIES.has(f.category)) return null;
  if (f.category === 'supplement' && f.foodState !== 'powder') return null;
  if (f.protein < 12 || f.fat > 15) return null;
  return f.protein * 2 - f.fat * 0.5 - f.carbs * 0.1;
}

function rankedFoods(scoreFn: (f: FoodItem) => number | null, excluded: Set<string>): FoodItem[] {
  const scored: Array<{ food: FoodItem; score: number }> = [];
  for (const food of FOOD_DB) {
    if (!food || typeof food.id !== 'string' || !food.id) continue;
    if (excluded.has(food.id.toLowerCase())) continue;
    const score = scoreFn(food);
    if (score == null || !Number.isFinite(score)) continue;
    scored.push({ food, score });
  }
  // Детерминированно: скор по убыванию, затем id по возрастанию.
  scored.sort((a, b) => b.score - a.score || a.food.id.localeCompare(b.food.id));
  return scored.map((x) => x.food);
}

function makeSuggestion(food: FoodItem, grams: number, reason: string): FoodSuggestion {
  return {
    id: food.id,
    name: food.name,
    grams,
    kcal: Math.round((food.kcal * grams) / 100),
    carbsG: per100(food.carbs, grams),
    proteinG: per100(food.protein, grams),
    reason,
  };
}

/**
 * Варианты еды до тренировки: каждый вариант — самостоятельная порция под
 * цель по углеводам (граммы округлены до 5 г и ограничены 20–400 г).
 */
export function suggestPreWorkoutFoods(
  targetCarbG: number,
  opts?: { limit?: number; excludeIds?: string[] },
): FoodSuggestion[] {
  if (typeof targetCarbG !== 'number' || !Number.isFinite(targetCarbG) || targetCarbG <= 0) return [];
  const limit = resolveLimit(opts?.limit);
  if (limit === 0) return [];
  const foods = rankedFoods(preScore, excludedSet(opts?.excludeIds)).slice(0, limit);
  return foods.map((food) => {
    const rawGrams = (targetCarbG / food.carbs) * 100;
    const grams = toPortionGrams(rawGrams);
    const carbsG = per100(food.carbs, grams);
    const clampNote = rawGrams < 20 || rawGrams > 400 ? ' (порция ограничена 20–400 г)' : '';
    const reason = `До тренировки: ${grams} г дают ~${carbsG} г углеводов (цель ${round1(targetCarbG)} г); низкий жир и белок, легко усваивается${clampNote}.`;
    return makeSuggestion(food, grams, reason);
  });
}

/**
 * Варианты еды после тренировки: до limit позиций; сначала белковый источник
 * под цель по белку, затем углеводный под цель по углеводам. Каждая позиция
 * масштабируется под свою цель (граммы 20–400 г, шаг 5 г).
 */
export function suggestPostWorkoutFoods(
  targetCarbG: number,
  targetProteinG: number,
  opts?: { limit?: number; excludeIds?: string[] },
): FoodSuggestion[] {
  const carbOk = typeof targetCarbG === 'number' && Number.isFinite(targetCarbG) && targetCarbG > 0;
  const proteinOk = typeof targetProteinG === 'number' && Number.isFinite(targetProteinG) && targetProteinG > 0;
  if (!carbOk && !proteinOk) return [];
  const limit = resolveLimit(opts?.limit);
  if (limit === 0) return [];
  const excluded = excludedSet(opts?.excludeIds);
  const out: FoodSuggestion[] = [];

  if (proteinOk && out.length < limit) {
    const pick = rankedFoods(postProteinScore, excluded)[0];
    if (pick) {
      const rawGrams = (targetProteinG / pick.protein) * 100;
      const grams = toPortionGrams(rawGrams);
      const proteinG = per100(pick.protein, grams);
      const clampNote = rawGrams < 20 || rawGrams > 400 ? ' (порция ограничена 20–400 г)' : '';
      out.push(
        makeSuggestion(
          pick,
          grams,
          `После тренировки: ${grams} г дают ~${proteinG} г белка (цель ${round1(targetProteinG)} г); источник белка${clampNote}.`,
        ),
      );
    }
  }

  if (carbOk && out.length < limit) {
    const pick = rankedFoods(preScore, excluded)[0];
    if (pick) {
      const rawGrams = (targetCarbG / pick.carbs) * 100;
      const grams = toPortionGrams(rawGrams);
      const carbsG = per100(pick.carbs, grams);
      const clampNote = rawGrams < 20 || rawGrams > 400 ? ' (порция ограничена 20–400 г)' : '';
      out.push(
        makeSuggestion(
          pick,
          grams,
          `После тренировки: ${grams} г дают ~${carbsG} г углеводов (цель ${round1(targetCarbG)} г); источник углеводов${clampNote}.`,
        ),
      );
    }
  }

  return out;
}

/**
 * Заметка по электролитам для длительных/потных сессий (≥60 мин и известна
 * скорость пота). Жидкость — из computePeriWorkoutNutrition; числовую дозу
 * натрия не назначаем. Иначе null (нет данных — нет совета).
 */
export function periElectrolyteNote(input: {
  sweatRateLPerHr?: number;
  durationMin?: number;
  bodyWeightKg?: number;
}): { text: string; tone: 'info' | 'warn'; source: string } | null {
  const duration = input.durationMin;
  const sweat = input.sweatRateLPerHr;
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 60) return null;
  if (typeof sweat !== 'number' || !Number.isFinite(sweat) || sweat <= 0) return null;
  const bw =
    typeof input.bodyWeightKg === 'number' && Number.isFinite(input.bodyWeightKg) && input.bodyWeightKg > 0
      ? input.bodyWeightKg
      : 80;
  const plan = computePeriWorkoutNutrition({
    sessionVolume: 0,
    durationMin: duration,
    bodyWeight: bw,
    sweatRateLPerHr: sweat,
  });
  const fluid = plan.intra.fluidMlPerH;
  const text = `Длительная/потная сессия (${Math.round(duration)} мин, пот ~${round1(sweat)} л/ч): ориентир жидкости из расчёта движка — ~${fluid} мл/ч; восполняйте по жажде и потере веса. Электролиты (натрий) — по переносимости и рекомендациям, без назначения дозы; это не медицинская норма.`;
  return { text, tone: 'info', source: 'ACSM/ISSN position stands (общий ориентир)' };
}

/**
 * Заметка по кофеину: диапазон мг по весу (ISSN 2021: 3–6 мг/кг, кап EFSA
 * 400 мг/сут из EVIDENCE_DOSES.caffeine.capMg); без веса — диапазон мг/кг.
 */
export function periCaffeineNote(input: { bodyWeightKg?: number; timingHoursBefore?: number }): {
  text: string;
  source: string;
  rangeMg: [number, number] | null;
} {
  const ev = evidenceFor('caffeine');
  const cap = ev?.capMg ?? 400;
  const bw =
    typeof input.bodyWeightKg === 'number' && Number.isFinite(input.bodyWeightKg) && input.bodyWeightKg > 0
      ? input.bodyWeightKg
      : null;
  let rangeMg: [number, number] | null = null;
  let text: string;
  if (bw != null) {
    const lo = Math.min(cap, Math.round(CAFFEINE_MIN_MG_PER_KG * bw));
    const hi = Math.min(cap, Math.round(CAFFEINE_MAX_MG_PER_KG * bw));
    rangeMg = [Math.min(lo, hi), Math.max(lo, hi)];
    text = `Кофеин: ${rangeMg[0]}–${rangeMg[1]} мг/сут (3–6 мг/кг при весе ${round1(bw)} кг; кап ${cap} мг/сут). Приём — за 30–60 мин до тренировки, не позднее 8 ч до сна.`;
  } else {
    text = `Кофеин: 3–6 мг/кг за 30–60 мин до тренировки (вес не указан — диапазон в мг не рассчитан); кап ${cap} мг/сут. Не позднее 8 ч до сна.`;
  }
  const hours = input.timingHoursBefore;
  if (typeof hours === 'number' && Number.isFinite(hours) && hours >= 0) {
    text += ` Указанный тайминг: за ${round1(hours)} ч до нагрузки; оптимум по ISSN — 30–60 мин.`;
  }
  return { text, source: 'ISSN position stand 2021 (caffeine)', rangeMg };
}
