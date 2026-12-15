/**
 * planner-weight-mode.ts — G1 (HIGH-VOLUME план, разд. 6): единый режим веса «сырое/готовое».
 *
 * Проблема: FOOD_DB держит обе меры рядом (oats варёный 71 ккал vs oats_dry 367 ккал,
 * rice_white варёный 130 ккал), а план смешивает их в одном дне и даже в одном рецепте
 * без подписи меры — пользователь взвешивает «как написано» с ошибкой ×2.5–3 по крупам.
 *
 * Решение (display-слой, математика per100 НЕ трогается):
 *  - WeightMode: 'cooked' (дефолт, «как на тарелке») | 'raw' («как взвешивать сухим»);
 *  - DRY_TO_COOKED: коэффициенты разваривания для пересчёта отображения;
 *  - displayAmount(): граммы + суффикс меры для бейджа порции;
 *  - toRawPurchaseAmount(): граммы для закупок (покупаем сырую крупу);
 *  - recipeMeasureLint(): ловит смесь сухой+готовой крупы в одном рецепте.
 *
 * Персист: localStorage 'he_planner_weight_mode'.
 */
import { FOOD_DB } from '../../../../core/nutrition-database';

export type WeightMode = 'cooked' | 'raw';
export const WEIGHT_MODE_KEY = 'he_planner_weight_mode';

/** Коэффициент «сырое → готовое» (вес готового = сухой × k). Кулинарные нормы развара. */
export const DRY_TO_COOKED: Record<string, number> = {
  rice: 2.8,
  buckwheat: 2.5,
  oats: 3.0,
  pasta: 2.4,
  bulgur: 2.6,
  lentils: 2.3,
  chickpeas: 2.4,
  beans: 2.4,
  millet: 2.7,
  barley: 2.7,
  quinoa: 2.8,
  couscous: 2.5,
};

const DRY_PATTERNS: Array<{ test: RegExp; key: string }> = [
  { test: /rice|рис/, key: 'rice' },
  { test: /buckwheat|греч/, key: 'buckwheat' },
  { test: /oats|овся|oat_|геркулес|хлопья/, key: 'oats' },
  { test: /pasta|macaroni|spaghetti|noodle|макарон|паста|лапша/, key: 'pasta' },
  { test: /bulgur|булгур/, key: 'bulgur' },
  { test: /lentil|чечевиц/, key: 'lentils' },
  { test: /chickpea|нут/, key: 'chickpeas' },
  { test: /bean|фасоль|beans/, key: 'beans' },
  { test: /millet|пшен/, key: 'millet' },
  { test: /barley|перлов|ячмен/, key: 'barley' },
  { test: /quinoa|киноа/, key: 'quinoa' },
  { test: /couscous|кус-кус|кускус/, key: 'couscous' },
];

function dryKeyFor(foodId: string): string | null {
  const id = (foodId || '').toLowerCase();
  // P1 (HV-рацион): хлебцы/хлопья едят сухими — конверсия ×2.8 им врёт.
  // (corn_flakes и так мимо паттернов; rice_cakes ловился бы /rice/.)
  if (/cake|crispbread|flake/i.test(id)) return null;
  for (const { test, key } of DRY_PATTERNS) {
    if (test.test(id)) return key;
  }
  return null;
}

export type FoodWeightState = 'dry' | 'cooked' | 'other';

/** Мера продукта в каталоге: сухая крупа vs готовое блюдо vs прочее. */
export function foodWeightState(foodId: string): FoodWeightState {
  try {
    const f: any = FOOD_DB.find(x => x.id === foodId);
    const st = f?.foodState as string | undefined;
    if (st === 'dry') return 'dry';
    if (st === 'cooked') return 'cooked';
    // Fallback по плотности для круп без флага: ≥300 ккал = сухая мера.
    if (f && (f.category === 'grain' || f.category === 'carb') && (f.kcal || 0) >= 300 && dryKeyFor(foodId)) {
      return 'dry';
    }
    if (f && dryKeyFor(foodId) && (f.category === 'grain' || f.category === 'carb')) return 'cooked';
    return 'other';
  } catch {
    return 'other';
  }
}

/** Коэффициент развара для продукта (1 = не крупа / неизвестно). */
export function cookFactorFor(foodId: string): number {
  const key = dryKeyFor(foodId);
  if (!key) return 1;
  return DRY_TO_COOKED[key] || 1;
}

/**
 * Отображаемая порция: граммы в выбранном режиме + суффикс меры.
 * Математика КБЖУ не меняется — конвертится только число на экране.
 */
export function displayAmount(foodId: string, amountG: number, mode: WeightMode): { grams: number; suffix: string } {
  const st = foodWeightState(foodId);
  const k = cookFactorFor(foodId);
  if (st === 'dry' && mode === 'cooked' && k > 1) {
    return { grams: Math.round(amountG * k), suffix: 'гот.' };
  }
  if (st === 'cooked' && mode === 'raw' && k > 1) {
    return { grams: Math.max(5, Math.round(amountG / k)), suffix: 'сух.' };
  }
  if (st === 'dry') return { grams: Math.round(amountG), suffix: 'сух.' };
  if (st === 'cooked' && (FOOD_DB.find(x => x.id === foodId) as any)?.category !== undefined) {
    // Суффикс «гот.» ставим только крупам/крахмалистым — мясо/овощи не шумят.
    if (k > 1) return { grams: Math.round(amountG), suffix: 'гот.' };
  }
  return { grams: Math.round(amountG), suffix: '' };
}

/**
 * Вес для закупок: покупаем сырую крупу. Готовая крупа → пересчёт в сухую,
 * сухая и всё остальное — как есть.
 */
export function toRawPurchaseAmount(foodId: string, amountG: number): number {
  const st = foodWeightState(foodId);
  const k = cookFactorFor(foodId);
  if (st === 'cooked' && k > 1) return Math.max(1, Math.round(amountG / k));
  return Math.round(amountG);
}

export function readWeightMode(): WeightMode {
  try {
    return localStorage.getItem(WEIGHT_MODE_KEY) === 'raw' ? 'raw' : 'cooked';
  } catch {
    return 'cooked';
  }
}

export function writeWeightMode(mode: WeightMode): void {
  try {
    localStorage.setItem(WEIGHT_MODE_KEY, mode);
  } catch {}
}

/**
 * Отображаемое имя продукта без технической пометки меры.
 * Проблема: FOOD_DB держит меру в имени («Овсяные хлопья (сухие)»),
 * поэтому в режиме «как на тарелке (гот.)» пользователь видел в скобках
 * «(сухой)» и думал что режим не применился — хотя граммы уже
 * пересчитаны в displayAmount. Бейдж «гот./сух.» рядом с весом и так
 * однозначно помечает меру, дубль в имени только шумит.
 * В режиме cooked режем dry-маркеры, в режиме raw — cooked-маркеры.
 */
export function displayFoodName(foodId: string, fallbackName: string, mode: WeightMode): string {
  const base = (() => {
    try {
      const f: any = FOOD_DB.find(x => x.id === foodId);
      return String(f?.name || fallbackName || '');
    } catch {
      return String(fallbackName || '');
    }
  })();
  if (!base) return String(fallbackName || '');
  try {
    if (mode === 'cooked') {
      // «(сухие)», «(сухой)», «(сухая)», «(dry)», хвост «сух.» — только в скобках/хвосте,
      // «сухофрукты» и прочие корни внутри слов не трогаем (требуем границу/скобку).
      const cleaned = base
        .replace(/\s*\([^)]*сух[^)]*\)/gi, '')
        .replace(/\s*\(dry\)/gi, '')
        .replace(/\s+сух\.\s*$/i, '')
        .trim();
      return cleaned || base;
    }
    // raw: симметрично режем пометки готового (в именах редки, но пусть честно).
    const cleaned = base
      .replace(/\s*\([^)]*гот[^)]*\)/gi, '')
      .replace(/\s*\(cooked\)/gi, '')
      .trim();
    return cleaned || base;
  } catch {
    return base;
  }
}

/**
 * Линт рецепта: ДВЕ КРУПЯНЫЕ ОСНОВЫ в разных мерах в одном блюде (напр. рис 150 гот. +
 * гречка 80 сух.) — пользователь не поймёт, что взвешивать сухим, а что готовым.
 * Мелкая сухая панировка/связка (<50 г: oats_dry 20 в фарш) — не нарушение: это не
 * основа, а ингредиент, суффикс «сух.» на бейдже её однозначно помечает.
 * portions опционален (без него — строгая проверка по одним id).
 */
export function recipeMeasureLint(ingredientIds: string[] | undefined, portions?: Record<string, number>): string[] {
  if (!ingredientIds || ingredientIds.length === 0) return [];
  const g = (id: string) => (portions ? portions[id] ?? 100 : 100);
  const dry = ingredientIds.filter(id => foodWeightState(id) === 'dry' && g(id) >= 50);
  const cooked = ingredientIds.filter(id => foodWeightState(id) === 'cooked' && cookFactorFor(id) > 1 && g(id) >= 100);
  if (dry.length > 0 && cooked.length > 0) {
    return [`смесь мер: сухое (${dry.join(', ')}) + готовое (${cooked.join(', ')})`];
  }
  return [];
}

/**
 * Кулинарный выход при термообработке белков и крахмалистых (сырой вес → готовый вес).
 * Используется для подсказок на кухне без вмешательства в per100-математику плана.
 */
export const RAW_TO_COOKED_PROTEIN: Record<string, number> = {
  chicken_breast: 0.72,
  chicken_thigh: 0.72,
  chicken_fillet: 0.72,
  turkey_breast: 0.74,
  beef_lean: 0.70,
  steak: 0.72,
  salmon: 0.80,
  cod: 0.75,
  tilapia: 0.75,
  shrimp: 0.75,
  potato: 0.85,
  sweet_potato: 0.85,
};

const RAW_PROTEIN_PATTERNS: Array<{ test: RegExp; factor: number }> = [
  { test: /sweet_potato|батат/, factor: 0.85 },
  { test: /potato|картоф/, factor: 0.85 },
  { test: /turkey|индейк/, factor: 0.74 },
  { test: /steak|стейк/, factor: 0.72 },
  { test: /chicken|куриц/, factor: 0.72 },
  { test: /beef|говядин|телят/, factor: 0.70 },
  { test: /salmon|лосос|форел|trout/, factor: 0.80 },
  { test: /cod|треск|tilapia|тилап|shrimp|кревет|pollock|минтай/, factor: 0.75 },
];

/**
 * Рассчитывает ориентировочный готовый вес после термообработки для мяса, птицы, рыбы и картофеля.
 * Для неподходящих продуктов возвращает исходный вес с factor = 1.
 */
export function cookedProteinYield(
  foodId: string,
  rawGrams: number,
): { cookedGrams: number; factor: number; label?: string } {
  const safeGrams = Number.isFinite(rawGrams) && rawGrams > 0 ? rawGrams : 0;
  const id = (foodId || '').toLowerCase().trim();
  if (!id || safeGrams <= 0) {
    return { cookedGrams: safeGrams, factor: 1 };
  }

  let factor = RAW_TO_COOKED_PROTEIN[id];
  if (!factor) {
    for (const rule of RAW_PROTEIN_PATTERNS) {
      if (rule.test.test(id)) {
        factor = rule.factor;
        break;
      }
    }
  }

  if (!factor || factor === 1) {
    return { cookedGrams: safeGrams, factor: 1 };
  }

  const cookedGrams = Math.round(safeGrams * factor);
  return {
    cookedGrams,
    factor,
    label: `~${cookedGrams} г гот. (${Math.round(factor * 100)}%)`,
  };
}

function formatQuarterOrHalf(value: number, step: 0.25 | 0.5): string {
  const rounded = Math.max(step, Math.round(value / step) * step);
  return Number.isInteger(rounded) ? String(rounded) : String(Number(rounded.toFixed(2)));
}

/**
 * Переводит граммы в бытовые кухонные меры (шт, ст.л., ч.л., скуп, ломтик, хлебец, стак.).
 * Возвращает null для продуктов без устойчивой бытовой единицы.
 */
export function formatHouseholdUnit(foodId: string, grams: number): string | null {
  if (!foodId || !Number.isFinite(grams) || grams <= 0) return null;
  const id = foodId.toLowerCase().trim();

  if (/egg_white|яичн.*бел|белок_яич/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 33, 0.5)} шт`;
  }
  if (/egg_whole|^egg$|egg_boiled|яйц/.test(id) && !/noodle|лапш|eggplant|баклаж/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 55, 0.5)} шт`;
  }
  if ((/olive_oil|^oil_|_oil$|flaxseed_oil|coconut_oil|sunflower_oil|avocado_oil|масл/.test(id)) && !/butter|сливоч|boiled|peanut|арахис/.test(id)) {
    if (grams < 10) {
      return `~${formatQuarterOrHalf(grams / 5, 0.5)} ч.л.`;
    }
    return `~${formatQuarterOrHalf(grams / 13.5, 0.5)} ст.л.`;
  }
  if (/whey|casein|isolate|protein_powder|протеин|изолят|казеин/.test(id) && !/bread|bar|батонч|хлеб/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 30, 0.5)} скуп`;
  }
  if (/banana|банан/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 120, 0.5)} шт`;
  }
  if (/apple|яблок/.test(id) && !/juice|сок|vinegar|уксус/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 160, 0.5)} шт`;
  }
  if (/rice_cake|хлебец|хлебц/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 10, 0.5)} хлебец`;
  }
  if (/bread|toast|хлеб|тост/.test(id) && !/breaded|паниров|хлебец/.test(id)) {
    return `~${formatQuarterOrHalf(grams / 30, 0.5)} ломтик`;
  }
  if (/oatmeal|^oats|rolled_oats|oat_flakes|овсян|геркулес/.test(id) && !/milk|молок|bran|отруб|cookie|печен/.test(id)) {
    const cups = grams >= 15
      ? formatQuarterOrHalf(grams / 80, 0.25)
      : String(Math.max(0.1, Math.round((grams / 80) * 10) / 10));
    return `~${cups} стак.`;
  }

  return null;
}
