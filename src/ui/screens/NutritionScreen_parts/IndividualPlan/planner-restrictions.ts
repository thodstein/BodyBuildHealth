/**
 * planner-restrictions.ts — резолвер аллергенов и диет-ограничений в конкретные foodId.
 *
 * До этого аллергены/ограничения работали ТОЛЬКО в классическом (legacy) пути генерации
 * и только по тегам FOOD_ALLERGEN_DIET; в pro-движке (buildDayPlan) они игнорировались
 * полностью (excludedIds собирался без них). Этот модуль — единый источник истины:
 * оба пути генерации добавляют результат в excludedIds.
 *
 * Чистые функции — тестируются без React/localStorage.
 */

import { FOOD_ALLERGEN_DIET } from "../../../../core/nutrition-database";
import type { FoodItem } from "../../../../core/nutrition-database";

// Маппинг ID аллергена из ALLERGEN_LIST → теги-значения, используемые
// в FOOD_ALLERGEN_DIET[].allergens и FoodItem.allergens.
export const USER_ALLERGEN_TO_TAGS: Record<string, string[]> = {
  'лактоза': ['dairy'],
  'молочные': ['dairy'],
  'глютен': ['gluten'],
  'орехи': ['nuts', 'tree_nuts'],
  'арахис': ['peanuts'],
  'яйца': ['eggs'],
  'соя': ['soy'],
  'рыба': ['fish'],
  'морепродукты': ['shellfish'],
  'кунжут': ['sesame'],
  'горчица': ['mustard'],
  'сельдерей': ['celery'],
  'сульфиты': ['sulfites'],
  'люпин': ['lupin'],
};

/**
 * Молочные белки (сывороточный/казеин). В БД это `isDairyFree: false` — dairy-продукты,
 * поэтому при аллергии на белок молока ('молочные') они обязаны исключаться.
 * При лактозной непереносимости ('лактоза') они допустимы: лактозы в изолятах почти нет.
 */
export function isMilkProteinId(foodId: string): boolean {
  if (foodId === 'whey_protein' || foodId === 'whey_isolate' || foodId === 'casein' || foodId === 'milk_powder') return true;
  const diet = FOOD_ALLERGEN_DIET[foodId];
  return !!diet && diet.isDairyFree === false && /whey|casein/.test(foodId);
}

/**
 * Канонический маппинг выборов пользователя → теги для tag-гейта движка.
 * 'лактоза' = непереносимость лактозы и НЕ включает dairy-тег, иначе whey/casein
 * (переносимые молочные белки) выпали бы из пула. 'молочные'/'no_dairy' → dairy.
 */
export function selectedAllergenTags(allergens: string[], dietPrefs: string[] = []): Set<string> {
  const result = new Set<string>();
  const list = Array.isArray(allergens) ? allergens : [];
  const prefs = Array.isArray(dietPrefs) ? dietPrefs : [];
  const milkAllergy = list.includes('молочные') || prefs.includes('no_dairy');
  for (const a of list) {
    if (typeof a !== 'string' || !a) continue;
    if (a === 'лактоза' && !milkAllergy) continue;
    for (const v of USER_ALLERGEN_TO_TAGS[a] || [a]) result.add(v);
  }
  for (const v of dietRestrictionTags(prefs)) result.add(v);
  return result;
}

/**
 * Текстовый фолбэк: продукт без тегов в FOOD_ALLERGEN_DIET определяем по имени.
 * ВАЖНО: 'белок' НЕ входит в паттерн яиц (ложные срабатывания: «Капуста белокочанная»,
 * «Сейтан (пшеничный белок)»). Реальные яичные продукты покрыты тегами eggs.
 */
export function allergenTextMatches(allergenId: string, foodName: string): boolean {
  const n = (foodName || '').toLowerCase();
  if (allergenId === 'лактоза' || allergenId === 'молочные') {
    // Фолбэк по имени только для продуктов без тегов. Разрешение молочных белков при
    // 'лактозе' vs их исключение при 'молочные' решает уровень тегов (isMilkProteinId).
    return /молок|сыр|творог|кефир|сливк|йогурт|сметан|морожен|лактоз/.test(n);
  }
  if (allergenId === 'глютен') {
    return /пшениц|мук|хлеб|макарон|пельмен|вареник|пицц|лаваш|булгур|кускус|манк|паниров|сухар|кляр|тест|блин|олад|круасс|багет|чиабат|лепёш|торт|пирож|пончик|печенье|крекер|вафл|глютен/.test(n);
  }
  if (allergenId === 'орехи') {
    return /миндаль|грецк|кешью|фундук|пекан|макадам|фисташк|орех|nut|almond|walnut|cashew|hazeln|pecan|pistach/.test(n);
  }
  if (allergenId === 'арахис') {
    return /арахис|peanut|groundnut|землян/.test(n);
  }
  if (allergenId === 'яйца') {
    return /яйц|яич|омлет|egg|майонез/.test(n);
  }
  if (allergenId === 'соя') {
    return /соя|соев|тофу|edamame|soy|мисо|miso|темпе|tamari/.test(n);
  }
  if (allergenId === 'рыба') {
    return /рыб|лосос|тунец|треск|палтус|скумбр|форель|сардин|сельдь|anchov|fish|salmon|tuna|cod|halibut/.test(n);
  }
  if (allergenId === 'морепродукты') {
    return /креветк|краб|лобстер|омар|мидии|кальмар|осьминог|shrimp|crab|lobster|mussel|squid|scallop|устриц|моллюск|ракушк|langoust/.test(n);
  }
  if (allergenId === 'кунжут') {
    return /кунжут|сезам|тахини|sesame|tahini/.test(n);
  }
  if (allergenId === 'горчица') {
    return /горчиц|mustard/.test(n);
  }
  if (allergenId === 'сельдерей') {
    return /сельдерей|celery/.test(n);
  }
  if (allergenId === 'сульфиты') {
    return /сульфит|sulfite|вино|пиво|сухофрукт/.test(n);
  }
  if (allergenId === 'люпин') {
    return /люпин|lupin/.test(n);
  }
  return false;
}

/**
 * Теги аллергенов продукта: ОБЪЕДИНЕНИЕ FOOD_ALLERGEN_DIET и поля FoodItem.allergens.
 *
 * P0-фикс безопасности: раньше при наличии записи в FOOD_ALLERGEN_DIET поле FoodItem.allergens
 * ИГНОРИРОВАЛОСЬ (return diet.allergens). Авто-генератор заполняет FOOD_ALLERGEN_DIET для всех
 * товаров, поэтому явные теги из литералов БД были мертвы: pollock/red_caviar (allergens:['fish'])
 * не исключались у рыбного аллергика, т.к. эвристика по id их не распознала. Теперь источники
 * складываются — тег считается активным, если он есть хотя бы в одном.
 */
export function getFoodAllergenTags(foodId: string, foods: FoodItem[]): string[] {
  const out = new Set<string>();
  const diet = FOOD_ALLERGEN_DIET[foodId];
  if (diet && Array.isArray(diet.allergens)) for (const t of diet.allergens) out.add(t);
  const food = foods.find(f => f.id === foodId);
  if (Array.isArray(food?.allergens)) for (const t of food!.allergens as string[]) out.add(t);
  return [...out];
}

/** Совпадает ли продукт с конкретным аллергеном пользователя (для предупреждений после генерации). */
export function matchesSelectedAllergen(food: FoodItem, allergenId: string, foods: FoodItem[]): boolean {
  const tags = getFoodAllergenTags(food.id, foods);
  const values = USER_ALLERGEN_TO_TAGS[allergenId] || [allergenId];
  if (values.some(v => tags.includes(v))) return true;
  return allergenTextMatches(allergenId, food.name);
}

/**
 * ID продуктов, исключаемых выбранными аллергенами.
 * Алгоритм: тег-совпадение (FOOD_ALLERGEN_DIET / FoodItem.allergens) + текстовый фолбэк
 * для продуктов без тегов. Одного совпадения достаточно.
 */
export function resolveAllergenFoodIds(foods: FoodItem[], allergens: string[]): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(allergens) || allergens.length === 0) return result;
  const list = allergens.filter(a => typeof a === 'string' && !!a);
  if (list.length === 0) return result;
  const milkAllergy = list.includes('молочные');
  const lactoseOnly = !milkAllergy && list.includes('лактоза');
  for (const food of foods) {
    if (lactoseOnly && isMilkProteinId(food.id)) continue;
    const tags = getFoodAllergenTags(food.id, foods);
    for (const a of list) {
      const values = USER_ALLERGEN_TO_TAGS[a] || [a];
      if (values.some(v => tags.includes(v))) { result.add(food.id); break; }
      if (allergenTextMatches(a, food.name)) { result.add(food.id); break; }
    }
  }
  return result;
}

// ─── Диет-ограничения (dietPrefs) ───

const MIN_PROCESSED_IDS = [
  'sausage', 'bacon', 'ham', 'kfc_wings', 'kfc_soup', 'kfc_bucket', 'mcd_big_mac', 'mcd_royale',
  'bk_whopper', 'vt_big_smoke', 'pizza_margherita', 'french_fries', 'chips', 'nuggets', 'mayonnaise',
  'ketchup', 'cream_sauce', 'marmalade', 'cookie', 'chocolate', 'ice_cream', 'condensed_milk',
  'cheese_processed', 'bouillon_cube', 'soda', 'coca_cola', 'juice_apple', 'juice_orange', 'bread_white',
];

/**
 * ID продуктов, исключаемых диет-ограничениями: no_dairy, no_gluten, min_sugar, min_processed.
 * no_dairy/no_gluten добавляют теги в общий резолвер аллергенов (в вызывающем коде), поэтому
 * здесь — только прямые ограничения min_sugar/min_processed.
 */
export function resolveDietRestrictionIds(foods: FoodItem[], dietPrefs: string[]): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(dietPrefs) || dietPrefs.length === 0) return result;
  const set = new Set(dietPrefs);
  if (set.has('min_sugar')) {
    foods.filter(f => (f.carbs || 0) > 15 && (f.gi || 0) > 60).forEach(f => result.add(f.id));
  }
  if (set.has('min_processed')) {
    // P1-фикс: раньше добавлялись «голые» строки (sausage/bacon/chips/soda/…), 16 из которых
    // НЕ существуют в FOOD_DB → ограничение почти ничего не исключало. Теперь: явный список
    // фильтруется по существующим id + вся категория fast_food (KFC/McD/BK/ВкусВилл — реальный
    // «мусор») + несколько обработанных продуктов.
    const existing = new Set(foods.map(f => f.id));
    for (const id of MIN_PROCESSED_IDS) if (existing.has(id)) result.add(id);
    for (const f of foods) if (f.category === 'fast_food') result.add(f.id);
  }
  return result;
}

/** Теги, которые активируют no_dairy/no_gluten — добавляются к тегам аллергенов. */
export function dietRestrictionTags(dietPrefs: string[]): string[] {
  const result: string[] = [];
  if (!Array.isArray(dietPrefs)) return result;
  if (dietPrefs.includes('no_dairy')) result.push('dairy');
  if (dietPrefs.includes('no_gluten')) result.push('gluten');
  return result;
}

/** Число продуктов FOOD_DB, исключённых именно аллергенами (для баннера в UI). */
export function countExcludedByAllergens(foods: FoodItem[], allergens: string[]): number {
  return resolveAllergenFoodIds(foods, allergens).size;
}

/** Единый резолвер: аллергены + dietPrefs → полный набор foodId для excludedIds. */
export function resolveAllExcludedFoodIds(foods: FoodItem[], allergens: string[], dietPrefs: string[]): Set<string> {
  const result = resolveAllergenFoodIds(foods, allergens);
  for (const id of resolveDietRestrictionIds(foods, dietPrefs)) result.add(id);
  // no_dairy/no_gluten: исключить по тегу через FOOD_ALLERGEN_DIET / FoodItem.allergens
  // + текстовый фолбэк для продуктов без тегов (лаваш, хлеб, сырники и т.п.)
  const extraTags = dietRestrictionTags(dietPrefs);
  if (extraTags.length > 0) {
    const tagToAllergen: Record<string, string> = { dairy: 'молочные', gluten: 'глютен' };
    for (const food of foods) {
      const diet = FOOD_ALLERGEN_DIET[food.id];
      // no_dairy diet excludes all non-dairyFree (including whey порошок) even if allergen "молочные" doesn't
      if (extraTags.includes('dairy') && diet && diet.isDairyFree === false) { result.add(food.id); continue; }
      const tags = getFoodAllergenTags(food.id, foods);
      if (extraTags.some(t => tags.includes(t))) { result.add(food.id); continue; }
      for (const t of extraTags) {
        const allergenId = tagToAllergen[t];
        if (allergenId && allergenTextMatches(allergenId, food.name)) { result.add(food.id); break; }
      }
    }
  }
  return result;
}

/**
 * FIX button-audit: профильные диеты «Веган», «Пескетарианец», «Халяль»,
 * «Без глютена», «Без лактозы/молочки», «Без орехов» — фильтр по канону
 * `FOOD_ALLERGEN_DIET[id]` + текстовым фоллбэкам, чтобы не было протечек.
 */
export function resolveDietTypeExclusions(
  foods: ReadonlyArray<{ id: string; category?: string; isVegetarian?: boolean; isVegan?: boolean }>,
  dietPrefs: readonly string[],
): string[] {
  const prefs = (dietPrefs || []).map((x) => String(x || '').toLowerCase());
  const vegan = prefs.includes('vegan') || prefs.includes('veganism');
  const vegetarian = prefs.includes('vegetarian');
  const pesc = prefs.includes('pescatarian') || prefs.includes('pescetarian');
  const glutenFree = prefs.includes('gluten_free') || prefs.includes('gluten-free') || prefs.includes('без глютена');
  const dairyFree =
    prefs.includes('dairy_free') ||
    prefs.includes('dairy-free') ||
    prefs.includes('lactose_free') ||
    prefs.includes('без молочных') ||
    prefs.includes('без лактозы');
  const nutFree = prefs.includes('nut_free') || prefs.includes('nut-free') || prefs.includes('без орехов');
  const halal = prefs.includes('halal') || prefs.includes('халяль');
  if (!vegan && !vegetarian && !pesc && !glutenFree && !dairyFree && !nutFree && !halal) return [];

  const FISH = /fish|salmon|tuna|cod|sardine|mackerel|herring|shrimp|prawn|squid|seafood|trout|hake|pollock|snapper|caviar|anchov|tilapia|halibut|sea_bass|dorado|carp|perch|catfish|pike|eel|crab|lobster|mussel|oyster|scallop|octopus|crawfish/i;
  const PORK_OR_NON_HALAL = /\bpork|bacon|ham\b|lard|sausage_pork|bratwurst|pepperoni|prosciutto|salami|pancetta|chorizo|blood_sausage|wine|beer|vodka|whiskey|rum|cognac|liqueur|brandy|champagne|cider|alcohol/i;
  const out: string[] = [];
  for (const f of foods || []) {
    const id = String(f?.id || '');
    if (!id) continue;
    const tags = FOOD_ALLERGEN_DIET[id];
    const allergens = tags?.allergens || [];
    const isAnimalFlesh = f?.isVegetarian === false || tags?.isVegetarian === false || String(f?.category || '') === 'protein';
    const isPlantMilk = /^(milk_|oat_milk|almond_milk|soy_milk|coconut_milk|drink_oat)/.test(id) && !id.startsWith('milk_powder');
    const isDairyOrEgg =
      allergens.includes('dairy') ||
      allergens.includes('eggs') ||
      tags?.isDairyFree === false ||
      String(f?.category || '') === 'dairy' ||
      (/egg|milk|cheese|yogurt|kefir|curd|casein|whey|ghee|ayran|ricotta|mozzarella|parmesan/i.test(id) &&
        !isPlantMilk &&
        !/eggplant/i.test(id));
    if (vegan) {
      if (
        (tags && !tags.isVegan) ||
        f?.isVegan === false ||
        isAnimalFlesh ||
        isDairyOrEgg ||
        allergens.includes('fish') ||
        allergens.includes('shellfish') ||
        /honey|gelatin|collagen|whey|casein|ghee|lard|tallow/i.test(id)
      ) {
        out.push(id);
        continue;
      }
    }
    if (vegetarian && !vegan) {
      if ((tags && !tags.isVegetarian) || isAnimalFlesh || allergens.includes('fish') || allergens.includes('shellfish')) {
        if (!isDairyOrEgg && !/tofu|tempeh|seitan|soy|pea_protein|protein_plant/i.test(id)) {
          out.push(id);
          continue;
        }
        if (tags && !tags.isVegetarian) {
          out.push(id);
          continue;
        }
      }
    }
    if (pesc) {
      const hasFishTag = allergens.includes('fish') || allergens.includes('shellfish') || FISH.test(id);
      if ((tags ? !tags.isVegetarian : isAnimalFlesh) && !hasFishTag && !isDairyOrEgg) {
        out.push(id);
        continue;
      }
    }
    if (glutenFree && ((tags && !tags.isGlutenFree) || allergens.includes('gluten'))) {
      out.push(id);
      continue;
    }
    if (dairyFree && ((tags && !tags.isDairyFree) || allergens.includes('dairy'))) {
      out.push(id);
      continue;
    }
    if (nutFree && (allergens.includes('tree_nuts') || allergens.includes('peanuts') || allergens.includes('nuts'))) {
      out.push(id);
      continue;
    }
    if (halal && (PORK_OR_NON_HALAL.test(id) || id.includes('pork') || id.includes('bacon') || id.includes('lard'))) {
      out.push(id);
      continue;
    }
  }
  return out;
}
