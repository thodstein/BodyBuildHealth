import { FOOD_DB, type FoodItem } from '../core/nutrition-database';
import { loadCustomFoods, type CustomFoodEntry } from './meal-custom-food';
import { getUsefulnessCatalogFoods } from './product-usefulness.engine';

export interface NutrientTarget {
  nutrient: string;
  label: string;
  target: number;
  unit: string;
  /** Which v2 field to read from FoodItem (dot-separated path) */
  field: string;
  /** Which v2 field to read per100g */
  field100: string;
}

export interface NutrientGap {
  nutrient: string;
  label: string;
  current: number;
  target: number;
  deficit: number;
  unit: string;
  percentCovered: number;
}

/** Максимальная разовая доза добавок (г) — зеркало из kbju-food-match.engine.ts */
const SUPP_DOSE: Record<string, number> = {
  creatine: 10, whey_isolate: 60, whey_protein: 60, whey_concentrate: 60,
  casein: 60, casein_micellar: 60, bcaa: 20, supp_eaas: 20,
  glutamine: 15, supp_hmb: 6, supp_beta_alanine: 6, supp_citrulline_dl_malate: 12,
  supp_agmatine_sulfate: 2, supp_l_carnitine_tartrate: 4, supp_alpha_gpc: 2,
  amylopectin: 80, dextrose: 80, coll_hydro: 20, supp_taurine: 5,
  supp_glycine: 5, supp_carnitine: 2, supp_collagen_peptides: 20,
  supp_beef_protein: 60, supp_egg_protein: 60, supp_soy_isolate: 60,
  supp_pea_protein: 60, supp_rice_protein: 60, supp_hemp_protein: 60,
  supp_pumpkin_protein: 60, supp_hydrolyzed_whey: 60, supp_mass_gainer: 100,
  mass_gainer: 100, protein_bar: 80, bar_protein: 80,
  // Р-2.3 (Aug 28): клетчаточные добавки — дозировки, не еда
  psyllium_husk: 15, glucomannan: 10, inulin: 20,
};

const DEFAULT_SUPP_GRAMS = 30;

export interface GapFillerSuggestion {
  foodId: string;
  name: string;
  category: FoodItem['category'];
  type: 'food' | 'supplement';
  nutrientPer100g: number;
  gramsToFill: number;
  kcalCost: number;
  efficiencyScore: number;
  proteinG: number;
}

export interface NutrientGapResult {
  gaps: NutrientGap[];
  suggestions: Record<string, GapFillerSuggestion[]>;
  summary: {
    totalNutrients: number;
    deficits: number;
    marginal: number;
    ok: number;
  };
}

const NUTRIENT_TARGETS: NutrientTarget[] = [
  { nutrient: 'potassium', label: 'Калий', target: 3500, unit: 'мг', field: 'electrolytes_100g.potassium_mg', field100: 'potassium_mg' },
  { nutrient: 'magnesium', label: 'Магний', target: 400, unit: 'мг', field: 'electrolytes_100g.magnesium_mg', field100: 'magnesium_mg' },
  { nutrient: 'calcium', label: 'Кальций', target: 1000, unit: 'мг', field: 'electrolytes_100g.calcium_mg', field100: 'calcium_mg' },
  // Натрий не включаем как «дефицит для восполнения» (ориентир — верхний лимит ≤2300 мг).
  { nutrient: 'phosphorus', label: 'Фосфор', target: 700, unit: 'мг', field: 'electrolytes_100g.phosphorus_mg', field100: 'phosphorus_mg' },
  { nutrient: 'zinc', label: 'Цинк', target: 15, unit: 'мг', field: 'trace_elements_100g.zinc_mg', field100: 'zinc_mg' },
  { nutrient: 'iron', label: 'Железо', target: 18, unit: 'мг', field: 'trace_elements_100g.iron_total_mg', field100: 'iron_total_mg' },
  { nutrient: 'selenium', label: 'Селен', target: 55, unit: 'мкг', field: 'trace_elements_100g.selenium_mcg', field100: 'selenium_mcg' },
  { nutrient: 'copper', label: 'Медь', target: 1.0, unit: 'мг', field: 'trace_elements_100g.copper_mg', field100: 'copper_mg' },
  { nutrient: 'manganese', label: 'Марганец', target: 2.3, unit: 'мг', field: 'trace_elements_100g.manganese_mg', field100: 'manganese_mg' },
  { nutrient: 'iodine', label: 'Йод', target: 150, unit: 'мкг', field: 'trace_elements_100g.iodine_mcg', field100: 'iodine_mcg' },
  { nutrient: 'chromium', label: 'Хром', target: 35, unit: 'мкг', field: 'trace_elements_100g.chromium_mcg', field100: 'chromium_mcg' },
  { nutrient: 'leucine', label: 'Лейцин', target: 3000, unit: 'мг', field: 'amino_acid_profile_100g.leucine_mg', field100: 'leucine_mg' },
  { nutrient: 'isoleucine', label: 'Изолейцин', target: 1500, unit: 'мг', field: 'amino_acid_profile_100g.isoleucine_mg', field100: 'isoleucine_mg' },
  { nutrient: 'valine', label: 'Валин', target: 1500, unit: 'мг', field: 'amino_acid_profile_100g.valine_mg', field100: 'valine_mg' },
  { nutrient: 'lysine', label: 'Лизин', target: 2000, unit: 'мг', field: 'amino_acid_profile_100g.lysine_mg', field100: 'lysine_mg' },
  { nutrient: 'methionine', label: 'Метионин', target: 1000, unit: 'мг', field: 'amino_acid_profile_100g.methionine_mg', field100: 'methionine_mg' },
  { nutrient: 'arginine', label: 'Аргинин', target: 2000, unit: 'мг', field: 'amino_acid_profile_100g.arginine_mg', field100: 'arginine_mg' },
  { nutrient: 'glutamine', label: 'Глутамин', target: 3000, unit: 'мг', field: 'amino_acid_profile_100g.glutamine_mg', field100: 'glutamine_mg' },
  { nutrient: 'tryptophan', label: 'Триптофан', target: 250, unit: 'мг', field: 'amino_acid_profile_100g.tryptophan_mg', field100: 'tryptophan_mg' },
  { nutrient: 'threonine', label: 'Треонин', target: 1000, unit: 'мг', field: 'amino_acid_profile_100g.threonine_mg', field100: 'threonine_mg' },
  { nutrient: 'cysteine', label: 'Цистеин', target: 500, unit: 'мг', field: 'amino_acid_profile_100g.cysteine_mg', field100: 'cysteine_mg' },
  { nutrient: 'omega3', label: 'Омега-3', target: 2000, unit: 'мг', field: 'macro_100g.omega_3_mg', field100: 'omega_3_mg' },
  { nutrient: 'vitamin_a', label: 'Витамин A', target: 900, unit: 'мкг', field: 'vitamins_100g.vitamin_a_mcg', field100: 'vitamin_a_mcg' },
  { nutrient: 'vitamin_c', label: 'Витамин C', target: 90, unit: 'мг', field: 'vitamins_100g.vitamin_c_mg', field100: 'vitamin_c_mg' },
  { nutrient: 'vitamin_d', label: 'Витамин D', target: 15, unit: 'мкг', field: 'vitamins_100g.vitamin_d_mcg', field100: 'vitamin_d_mcg' },
  { nutrient: 'vitamin_e', label: 'Витамин E', target: 15, unit: 'мг', field: 'vitamins_100g.vitamin_e_mg', field100: 'vitamin_e_mg' },
  { nutrient: 'vitamin_k', label: 'Витамин K', target: 120, unit: 'мкг', field: 'vitamins_100g.vitamin_k_mcg', field100: 'vitamin_k_mcg' },
  { nutrient: 'vitamin_b1', label: 'Витамин B1', target: 1.2, unit: 'мг', field: 'vitamins_100g.vitamin_b1_mg', field100: 'vitamin_b1_mg' },
  { nutrient: 'vitamin_b2', label: 'Витамин B2', target: 1.3, unit: 'мг', field: 'vitamins_100g.vitamin_b2_mg', field100: 'vitamin_b2_mg' },
  { nutrient: 'vitamin_b3', label: 'Витамин B3', target: 16, unit: 'мг', field: 'vitamins_100g.vitamin_b3_mg', field100: 'vitamin_b3_mg' },
  { nutrient: 'vitamin_b5', label: 'Витамин B5', target: 5, unit: 'мг', field: 'vitamins_100g.vitamin_b5_mg', field100: 'vitamin_b5_mg' },
  { nutrient: 'vitamin_b6', label: 'Витамин B6', target: 1.7, unit: 'мг', field: 'vitamins_100g.vitamin_b6_mg', field100: 'vitamin_b6_mg' },
  { nutrient: 'vitamin_b7', label: 'Витамин B7', target: 30, unit: 'мкг', field: 'vitamins_100g.vitamin_b7_mcg', field100: 'vitamin_b7_mcg' },
  { nutrient: 'vitamin_b9', label: 'Фолат (B9)', target: 400, unit: 'мкг', field: 'vitamins_100g.vitamin_b9_mcg', field100: 'vitamin_b9_mcg' },
  { nutrient: 'vitamin_b12', label: 'Витамин B12', target: 2.4, unit: 'мкг', field: 'vitamins_100g.vitamin_b12_mcg', field100: 'vitamin_b12_mcg' },
  { nutrient: 'fiber', label: 'Клетчатка', target: 30, unit: 'г', field: 'fiber', field100: 'fiber' },
  { nutrient: 'creatine', label: 'Креатин', target: 1000, unit: 'мг', field: 'bioactive_compounds_100g.creatine_mg', field100: 'creatine_mg' },
  { nutrient: 'taurine', label: 'Таурин', target: 500, unit: 'мг', field: 'bioactive_compounds_100g.taurine_mg', field100: 'taurine_mg' },
  { nutrient: 'coenzyme_q10', label: 'Коэнзим Q10', target: 30, unit: 'мг', field: 'specific_compounds_100g.coenzyme_q10_mg', field100: 'coenzyme_q10_mg' },
  { nutrient: 'polyphenols', label: 'Полифенолы', target: 500, unit: 'мг', field: 'specific_compounds_100g.polyphenols_mg', field100: 'polyphenols_mg' },
  { nutrient: 'flavonoids', label: 'Флавоноиды', target: 200, unit: 'мг', field: 'specific_compounds_100g.flavonoids_mg', field100: 'flavonoids_mg' },
];

const MICRO_FALLBACK_MAP: Readonly<Record<string, string>> = {
  potassium: 'K',
  magnesium: 'Mg',
  calcium: 'Ca',
  phosphorus: 'P',
  zinc: 'Zn',
  iron: 'Fe',
  selenium: 'Se',
  copper: 'Cu',
  manganese: 'Mn',
  iodine: 'I',
  chromium: 'Cr',
  vitamin_a: 'VitA',
  vitamin_c: 'VitC',
  vitamin_d: 'VitD',
  vitamin_e: 'VitE',
  vitamin_k: 'VitK',
  vitamin_b1: 'VitB1',
  vitamin_b2: 'VitB2',
  vitamin_b3: 'VitB3',
  vitamin_b5: 'VitB5',
  vitamin_b6: 'VitB6',
  vitamin_b9: 'VitB9',
  vitamin_b12: 'VitB12',
  omega3: 'Omega3',
};

function getNutrientValue(food: FoodItem, target: NutrientTarget): number {
  const path = target.field.split('.');
  let val: any = food;
  for (const key of path) {
    if (val == null) {
      val = undefined;
      break;
    }
    val = val[key];
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  const microKey = MICRO_FALLBACK_MAP[target.nutrient];
  if (microKey && food.micros) {
    const rawMicro = Number((food.micros as Record<string, unknown>)[microKey]);
    if (Number.isFinite(rawMicro) && rawMicro > 0) {
      // В micros.Omega3 хранятся граммы (или мг, если >=10 в карточке; в каталогах обычно г → мг *1000 если <10)
      if (microKey === 'Omega3' && rawMicro < 10) return rawMicro * 1000;
      return rawMicro;
    }
  }
  return 0;
}

function customFoodToFoodItem(entry: CustomFoodEntry): FoodItem {
  return {
    id: entry.id,
    name: entry.name,
    category: entry.category,
    kcal: entry.kcal,
    protein: entry.protein,
    fat: entry.fat,
    carbs: entry.carbs,
    fiber: entry.fiber,
    gi: 0,
    servingSize: entry.servingSize,
    tier: 'basic',
    electrolytes_100g: {
      potassium_mg: entry.potassium_mg,
      magnesium_mg: entry.magnesium_mg,
      calcium_mg: entry.calcium_mg,
      sodium_mg: entry.sodium_mg,
      phosphorus_mg: entry.phosphorus_mg,
    },
    trace_elements_100g: {
      zinc_mg: entry.zinc_mg,
      iron_total_mg: entry.iron_mg,
      selenium_mcg: entry.selenium_mcg,
      copper_mg: entry.copper_mg,
      manganese_mg: entry.manganese_mg,
      iodine_mcg: entry.iodine_mcg,
      chromium_mcg: entry.chromium_mcg,
    },
    amino_acid_profile_100g: {
      leucine_mg: entry.leucine_mg,
      isoleucine_mg: entry.isoleucine_mg,
      valine_mg: entry.valine_mg,
      lysine_mg: entry.lysine_mg,
      methionine_mg: entry.methionine_mg,
      arginine_mg: entry.arginine_mg,
      glutamine_mg: entry.glutamine_mg,
      tryptophan_mg: entry.tryptophan_mg,
      threonine_mg: entry.threonine_mg,
      cysteine_mg: entry.cysteine_mg,
    },
    vitamins_100g: {
      vitamin_a_mcg: entry.vitamin_a_mcg,
      vitamin_c_mg: entry.vitamin_c_mg,
      vitamin_d_mcg: entry.vitamin_d_mcg,
      vitamin_e_mg: entry.vitamin_e_mg,
      vitamin_k_mcg: entry.vitamin_k_mcg,
      vitamin_b1_mg: entry.vitamin_b1_mg,
      vitamin_b2_mg: entry.vitamin_b2_mg,
      vitamin_b3_mg: entry.vitamin_b3_mg,
      vitamin_b5_mg: entry.vitamin_b5_mg,
      vitamin_b6_mg: entry.vitamin_b6_mg,
      vitamin_b7_mcg: entry.vitamin_b7_mcg,
      vitamin_b9_mcg: entry.vitamin_b9_mcg,
      vitamin_b12_mcg: entry.vitamin_b12_mcg,
    },
    macro_100g: {
      omega_3_mg: entry.omega3_mg,
    },
    bioactive_compounds_100g: {
      creatine_mg: entry.creatine_mg,
      taurine_mg: entry.taurine_mg,
    },
    specific_compounds_100g: {
      coenzyme_q10_mg: entry.coenzyme_q10_mg,
      polyphenols_mg: entry.polyphenols_mg,
      flavonoids_mg: entry.flavonoids_mg,
    },
  };
}

export function analyzeNutrientGaps(
  products: { foodId: string; weightGrams: number }[],
  options?: { sex?: 'male' | 'female' },
): NutrientGapResult {
  const customFoods = loadCustomFoods().map(customFoodToFoodItem);
  const allFoods: FoodItem[] = [...FOOD_DB, ...customFoods];
  const foodById = new Map<string, FoodItem>();
  for (const f of getUsefulnessCatalogFoods()) {
    if (f.id && !foodById.has(f.id)) foodById.set(f.id, f);
  }
  for (const f of allFoods) {
    foodById.set(f.id, f);
  }

  const entries = products
    .map(p => {
      const food = foodById.get(p.foodId);
      return food ? { food, weightGrams: p.weightGrams } : null;
    })
    .filter((e): e is { food: FoodItem; weightGrams: number } => e !== null);

  const gaps: NutrientGap[] = [];
  const suggestions: Record<string, GapFillerSuggestion[]> = {};
  let deficits = 0;
  let marginal = 0;
  let ok = 0;

  for (const baseTarget of NUTRIENT_TARGETS) {
    const targetVal =
      options?.sex && baseTarget.nutrient === 'iron'
        ? options.sex === 'female' ? 18 : 8
        : options?.sex && baseTarget.nutrient === 'zinc'
          ? options.sex === 'female' ? 8 : 11
          : baseTarget.target;
    const target = targetVal === baseTarget.target ? baseTarget : { ...baseTarget, target: targetVal };
    let total = 0;
    for (const e of entries) {
      total += getNutrientValue(e.food, target) * e.weightGrams / 100;
    }

    const pct = target.target > 0 ? Math.round(total / target.target * 100) : 100;
    const deficit = Math.max(0, target.target - total);

    const gap: NutrientGap = {
      nutrient: target.nutrient,
      label: target.label,
      current: Math.round(total * 10) / 10,
      target: target.target,
      deficit: Math.round(deficit * 10) / 10,
      unit: target.unit,
      percentCovered: Math.min(100, pct),
    };

    gaps.push(gap);

    if (pct < 50) deficits++;
    else if (pct < 80) marginal++;
    else ok++;

    if (deficit <= 0) continue;

    const rawFillers: GapFillerSuggestion[] = [];
    for (const food of allFoods) {
      const isSupp = food.category === 'supplement';
      const per100 = getNutrientValue(food, target);
      if (per100 <= 0) continue;
      const kcal = food.kcal || 1;
      let gramsToFill = (deficit / per100) * 100;
      if (gramsToFill <= 0 || gramsToFill > 30000) continue;
      if (isSupp) {
        const cap = SUPP_DOSE[food.id] ?? DEFAULT_SUPP_GRAMS;
        gramsToFill = Math.min(cap, gramsToFill);
      }
      const kcalCost = Math.round(kcal * gramsToFill / 100);
      const efficiency = per100 / Math.max(1, kcal);
      const proteinG = Math.round((food.protein || 0) * gramsToFill / 1000) / 10;
      rawFillers.push({
        foodId: food.id,
        name: food.name,
        category: food.category,
        type: isSupp ? 'supplement' : 'food',
        nutrientPer100g: Math.round(per100 * 100) / 100,
        gramsToFill: Math.round(gramsToFill),
        kcalCost,
        efficiencyScore: Math.round(efficiency * 1000) / 10,
        proteinG,
      });
    }

    rawFillers.sort((a, b) => b.efficiencyScore - a.efficiencyScore);
    suggestions[target.nutrient] = rawFillers;
  }

  return {
    gaps,
    suggestions,
    summary: { totalNutrients: NUTRIENT_TARGETS.length, deficits, marginal, ok },
  };
}

export function getFoodNutrientProfile(foodId: string): { nutrient: string; label: string; value: number; unit: string; target: number; pct: number }[] {
  let food: FoodItem | undefined = FOOD_DB.find(f => f.id === foodId);
  if (!food) {
    const custom = loadCustomFoods().find(f => f.id === foodId);
    if (custom) food = customFoodToFoodItem(custom);
  }
  if (!food) return [];
  return NUTRIENT_TARGETS.map(t => {
    const val = getNutrientValue(food, t);
    const pct = t.target > 0 ? Math.round(val / t.target * 100) : 0;
    return { nutrient: t.nutrient, label: t.label, value: Math.round(val * 10) / 10, unit: t.unit, target: t.target, pct: Math.min(100, pct) };
  }).filter(r => r.value > 0).sort((a, b) => b.pct - a.pct);
}

export const NUTRIENT_CATEGORIES: Record<string, { label: string; nutrients: string[] }> = {
  electrolytes: { label: '⚡ Электролиты', nutrients: ['potassium', 'magnesium', 'calcium', 'sodium', 'phosphorus'] },
  trace: { label: '🔬 Микроэлементы', nutrients: ['zinc', 'iron', 'selenium', 'copper', 'manganese', 'iodine', 'chromium'] },
  amino_acids: { label: '🧬 Аминокислоты', nutrients: ['leucine', 'isoleucine', 'valine', 'lysine', 'methionine', 'arginine', 'glutamine', 'tryptophan', 'threonine', 'cysteine'] },
  vitamins: { label: '💊 Витамины', nutrients: ['vitamin_a', 'vitamin_c', 'vitamin_d', 'vitamin_e', 'vitamin_k', 'vitamin_b1', 'vitamin_b2', 'vitamin_b3', 'vitamin_b5', 'vitamin_b6', 'vitamin_b7', 'vitamin_b9', 'vitamin_b12'] },
  other: { label: '📦 Прочее', nutrients: ['omega3', 'fiber', 'creatine', 'taurine', 'coenzyme_q10', 'polyphenols', 'flavonoids'] },
};

export interface ComboItem {
  foodId: string;
  name: string;
  category: string;
  grams: number;
  kcal: number;
  coversNutrients: string[];
}

export interface NutrientCombo {
  items: ComboItem[];
  totalKcal: number;
  totalGrams: number;
  coveredNutrients: string[];
  allNutrientsCovered: boolean;
}

export function findBestCombo(
  products: { foodId: string; weightGrams: number }[],
  maxItems: number = 3,
): NutrientCombo[] {
  const gapResult = analyzeNutrientGaps(products);
  const deficits = gapResult.gaps.filter(g => g.deficit > 0 && g.percentCovered < 50);
  if (deficits.length === 0) return [];

  const targetByNutrient = new Map<string, NutrientTarget>(
    NUTRIENT_TARGETS.map((t) => [t.nutrient, t]),
  );

  const allFoods: { food: FoodItem; isCustom: boolean }[] = [
    ...FOOD_DB.map(f => ({ food: f, isCustom: false })),
    ...loadCustomFoods().map(e => ({ food: customFoodToFoodItem(e), isCustom: true })),
  ];

  // Предфильтрация топ-40 кандидатов по покрытию дефицитов в реалистичной порции (до 300 г / доза БАД)
  // убирает O(N^3) перебор 1,353^3 (~2.4 млрд итераций).
  const scoredCandidates = allFoods
    .map((entry) => {
      const capG = entry.food.category === 'supplement' ? (SUPP_DOSE[entry.food.id] ?? DEFAULT_SUPP_GRAMS) : 300;
      const covered: string[] = [];
      let totalFrac = 0;
      for (const gap of deficits) {
        const tgt = targetByNutrient.get(gap.nutrient);
        if (!tgt) continue;
        const per100 = getNutrientValue(entry.food, tgt);
        if (per100 <= 0) continue;
        const delivered = (per100 * capG) / 100;
        const frac = Math.min(1, gap.deficit > 0 ? delivered / gap.deficit : 0);
        if (frac >= 0.1) {
          covered.push(gap.nutrient);
          totalFrac += frac;
        }
      }
      return { entry, capG, covered, totalFrac };
    })
    .filter((c) => c.covered.length > 0)
    .sort((a, b) => b.totalFrac * 100 - b.entry.food.kcal * (b.capG / 100) - (a.totalFrac * 100 - a.entry.food.kcal * (a.capG / 100)));

  const topPool = scoredCandidates.slice(0, 35);
  const combos: NutrientCombo[] = [];

  for (const candA of topPool) {
    const foodA = candA.entry;
    const nutrientsA = candA.covered;
    // Порция: покрываем ключевой нутриент, но не более 300 г для еды и дозы для БАД
    const reqGramsA: number[] = [];
    for (const n of nutrientsA) {
      const gap = deficits.find((g) => g.nutrient === n)!;
      const tgt = targetByNutrient.get(n)!;
      const per100 = getNutrientValue(foodA.food, tgt);
      if (per100 > 0) reqGramsA.push(Math.min(candA.capG, (gap.deficit / per100) * 100));
    }
    const cappedA = Math.max(1, Math.min(candA.capG, reqGramsA.length > 0 ? Math.max(...reqGramsA) : 100));
    const kcalA = Math.round((foodA.food.kcal * cappedA) / 100);

    const combo1: NutrientCombo = {
      items: [{
        foodId: foodA.food.id,
        name: foodA.food.name,
        category: foodA.food.category,
        grams: Math.round(cappedA),
        kcal: kcalA,
        coversNutrients: nutrientsA,
      }],
      totalKcal: kcalA,
      totalGrams: Math.round(cappedA),
      coveredNutrients: nutrientsA,
      allNutrientsCovered: nutrientsA.length >= deficits.length,
    };
    combos.push(combo1);

    if (combo1.allNutrientsCovered || maxItems < 2) continue;
    const setA = new Set(nutrientsA);
    const remainingA = deficits.filter(g => !setA.has(g.nutrient));
    if (remainingA.length === 0) continue;

    for (const candB of topPool) {
      const foodB = candB.entry;
      if (foodB.food.id === foodA.food.id) continue;
      const nutrientsB = candB.covered.filter((n) => !setA.has(n));
      if (nutrientsB.length === 0) continue;

      const reqGramsB: number[] = [];
      for (const n of nutrientsB) {
        const gap = remainingA.find((g) => g.nutrient === n)!;
        const tgt = targetByNutrient.get(n)!;
        const per100 = getNutrientValue(foodB.food, tgt);
        if (per100 > 0) reqGramsB.push(Math.min(candB.capG, (gap.deficit / per100) * 100));
      }
      const gramsB = Math.max(1, Math.min(candB.capG, reqGramsB.length > 0 ? Math.max(...reqGramsB) : 100));
      const kcalB = Math.round((foodB.food.kcal * gramsB) / 100);
      const allCovered = [...new Set([...nutrientsA, ...nutrientsB])];

      const combo2: NutrientCombo = {
        items: [
          { foodId: foodA.food.id, name: foodA.food.name, category: foodA.food.category, grams: Math.round(cappedA), kcal: kcalA, coversNutrients: nutrientsA },
          { foodId: foodB.food.id, name: foodB.food.name, category: foodB.food.category, grams: Math.round(gramsB), kcal: kcalB, coversNutrients: nutrientsB },
        ],
        totalKcal: kcalA + kcalB,
        totalGrams: Math.round(cappedA + gramsB),
        coveredNutrients: allCovered,
        allNutrientsCovered: allCovered.length >= deficits.length,
      };
      combos.push(combo2);

      if (combo2.allNutrientsCovered || maxItems < 3) continue;
      const setAB = new Set(allCovered);
      const remainingB = remainingA.filter(g => !setAB.has(g.nutrient));
      if (remainingB.length === 0) continue;

      for (const candC of topPool) {
        const foodC = candC.entry;
        if (foodC.food.id === foodA.food.id || foodC.food.id === foodB.food.id) continue;
        const nutrientsC = candC.covered.filter((n) => !setAB.has(n));
        if (nutrientsC.length === 0) continue;

        const reqGramsC: number[] = [];
        for (const n of nutrientsC) {
          const gap = remainingB.find((g) => g.nutrient === n)!;
          const tgt = targetByNutrient.get(n)!;
          const per100 = getNutrientValue(foodC.food, tgt);
          if (per100 > 0) reqGramsC.push(Math.min(candC.capG, (gap.deficit / per100) * 100));
        }
        const gramsC = Math.max(1, Math.min(candC.capG, reqGramsC.length > 0 ? Math.max(...reqGramsC) : 100));
        const kcalC = Math.round((foodC.food.kcal * gramsC) / 100);
        const all3 = [...new Set([...allCovered, ...nutrientsC])];

        combos.push({
          items: [
            { foodId: foodA.food.id, name: foodA.food.name, category: foodA.food.category, grams: Math.round(cappedA), kcal: kcalA, coversNutrients: nutrientsA },
            { foodId: foodB.food.id, name: foodB.food.name, category: foodB.food.category, grams: Math.round(gramsB), kcal: kcalB, coversNutrients: nutrientsB },
            { foodId: foodC.food.id, name: foodC.food.name, category: foodC.food.category, grams: Math.round(gramsC), kcal: kcalC, coversNutrients: nutrientsC },
          ],
          totalKcal: kcalA + kcalB + kcalC,
          totalGrams: Math.round(cappedA + gramsB + gramsC),
          coveredNutrients: all3,
          allNutrientsCovered: all3.length >= deficits.length,
        });
      }
    }
  }

  combos.sort((a, b) => {
    const scoreA = a.coveredNutrients.length * 100 - a.totalKcal;
    const scoreB = b.coveredNutrients.length * 100 - b.totalKcal;
    return scoreB - scoreA;
  });

  const seen = new Set<string>();
  const unique: NutrientCombo[] = [];
  for (const c of combos) {
    const key = c.items.map(i => i.foodId).sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
  }

  return unique.slice(0, 10);
}
