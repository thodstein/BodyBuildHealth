/**
 * recipe-decompose.ts — чистый слой «рецепт → продукты» БЕЗ зависимости от
 * UI/планировщика. Выделен ИЗ `IndividualPlan/recipe-engine` (и `food-availability`)
 * специально, чтобы `recipe-db.ts` мог синхронизировать шапки рецептов при сборке
 * БД, не импортируя тяжёлый чанк планировщика.
 *
 * Причина выделения (APK-boot TDZ): `recipe-db` (чанк recipe-db) статически звал
 * `syncRecipeHeaderFromDecomposition` из чанка nutrition-plan (куда Vite кладёт всё
 * под `IndividualPlan/`). Получался цикл чанков nutrition-plan → recipe-db →
 * nutrition-plan, и на старте APK `recipe-db` исполнялся раньше инициализации
 * `CANNED_SUBSTITUTE` в nutrition-plan → `ReferenceError: Cannot access 'f_' before
 * initialization` (приложение не грузилось). Здесь — единый источник декомпозиции,
 * зависящий только от `core/nutrition-database`, поэтому цикл разорван: и recipe-db,
 * и recipe-engine, и food-availability импортируют ЭТОТ модуль (дублирования нет).
 */

import { FOOD_DB } from '../core/nutrition-database';
import type { FoodItem } from '../core/nutrition-database';
import type { Recipe } from '../engines/nutrition-periodization.engine';
import type { MealItem } from '../ui/screens/NutritionScreen_parts/IndividualPlan/meal-plan-engine';

/** Консервы (tuna_canned, canned_*, *_canned_*) — вне автогенерации полностью. */
export function isCannedFoodId(id: string): boolean {
  return /canned/i.test(id || '');
}

/**
 * Соусы/приправы (sauce_*, mayo*, ketchup*) — приправа, а не белковая/углеводная база.
 * Причина: категория 'other' у соусов раньше валилась в роль 'protein'
 * (recipe-engine.roleForFood) → applyRealisticFloors поднимал соевый соус 15 г до
 * 80 г «белкового пола». Имя-матч ограничен категорией 'other' и исключает готовые
 * блюда (префиксы ru-, int-, snack-, drink-), у которых «майонез» упомянут в описании.
 */
export function isSauceCondimentFood(f: { id?: string; name?: string; category?: string }): boolean {
  const id = (f.id || '').toLowerCase();
  if (/^(sauce_|mayo_|mayonnaise|ketchup)/.test(id)) return true;
  if (/^(ru_|int_|snack_|drink_)/.test(id)) return false;
  if (f.category !== 'other') return false;
  const name = (f.name || '').toLowerCase();
  return /соус|сальса|майонез|кетчуп|горчиц|терияк|срирач|кочхуджан|васаби|уксус|sauce|salsa|mayo|ketchup|mustard|vinegar|sriracha|wasabi/.test(
    name,
  );
}

/**
 * Замена консервов свежими 1-в-1 С СОХРАНЕНИЕМ ПОЗИЦИИ в пуле (не удаление!).
 * Простое выкидывание id сдвигает индексы seeded-пиков и ломает сходимость
 * несвязанных сценариев (доказано: D-24 −33% от бана). Дубль свежего id в пуле —
 * осознанно (вес ×2 на свежак вместо консервы, длина пула цела).
 */
export const CANNED_SUBSTITUTE: Record<string, string> = {
  tuna_canned: 'tuna_steak',
  cod_roe_canned: 'sardines',
  crab_meat_canned: 'seafood_shrimp_tiger',
  protein_squid_canned: 'pollock',
  protein_mussels_canned: 'seafood_shrimp_tiger',
  canned_green_peas: 'peas_green',
  canned_corn_sweet: 'corn',
  canned_tomatoes: 'tomato',
  canned_olives_green: 'avocado',
  milk_coconut_canned: 'coconut_urbec',
  veg_bamboo_shoots_canned: 'celery',
};

/**
 * DATA-06: текст `ingredients` — не только подпись, но и еда. Строки вида
 * «Семена чиа 15 г» не попадают в `ingredientIds`, поэтому их макросы выпадали
 * из декомпозиции. Здесь — только точные, подтверждённые по FOOD_DB синонимы
 * (после нормализации: lowercase, ё→е, без количества/единицы). Никакого
 * fuzz/поиска по подстроке: `findFoodByName` из планировщика ошибочно матчит
 * «яйца» → lamb_testicles, а «тыква» → pumpkin при уже учтённой squash_kabocha.
 * Каждый ключ — ровно та нормализованная строка, которую пишут рецепты.
 */
export const RECIPE_INGREDIENT_ALIASES: Record<string, string> = {
  'семена чиа': 'chia_seeds',
  чиа: 'chia_seeds',
  'цветная капуста': 'cauliflower',
  манго: 'fruit_mango',
  руккола: 'arugula',
  'кокосовая стружка': 'coconut_flakes',
  тахини: 'tahini',
  'тахини (кунжутная паста)': 'tahini',
  чернослив: 'prunes',
  'болгарский перец': 'pepper',
  'перец болгарский': 'pepper',
  'салат айсберг': 'lettuce_iceberg',
  маслины: 'olives_black',
  'томатная паста': 'tomato_paste',
  апельсин: 'orange',
  'миндальная мука': 'almond_flour',
  финики: 'dates',
  сельдерей: 'celery',
  // DATA-06: топ остаточных genuine-gap (специи/ароматика) — только явные граммы.
  чеснок: 'garlic',
  лук: 'onion',
  лимон: 'lemon',
  лайм: 'lime',
  мед: 'honey',
  'сметана 10%': 'sour_cream_10',
  'сметана 15%': 'sour_cream_15',
  'сливки 10%': 'cream_10',
  'сливки 20%': 'cream_20',
  'творог обезжиренный': 'cottage_cheese_0',
  рикотта: 'cheese_ricotta',
  моцарелла: 'cheese_mozzarella',
  'кефир 2.5%': 'drink_kefir',
  'куриное бедро': 'chicken_thigh',
  'лавровый лист': 'herb_bay_leaf_dried',
  'базилик свежий': 'herb_basil_fresh',
  'мята свежая': 'herb_mint_fresh',
  'шалфей свежий': 'herb_sage_fresh',
  'лук красный': 'veg_onion_red',
  'чеснок гранулированный': 'spice_garlic_powder',
  'уксус бальзамический': 'sauce_balsamic',
  'кунжутное масло': 'sesame_oil',
  мак: 'poppy_seeds',
  'оливковое масло': 'olive_oil',
  'апельсиновый сок': 'orange_juice',
  голубика: 'fruit_blueberry',
  черника: 'blueberries',
};

/**
 * Семьи id, которые означают один и тот же продукт в разных записях FOOD_DB
 * (сырой/варёный/новый дубль). Если в `ingredientIds` уже есть любой член
 * семьи, текстовый алиас не добавляется — иначе двойной учёт:
 * «Тыква» + squash_kabocha, «Креветки» + seafood_shrimp_tiger,
 * «Скир» + yogurt_skyr, «Цветная капуста» + veg_cauliflower и т.п.
 */
export const INGREDIENT_FAMILIES: Record<string, string> = {
  pumpkin: 'pumpkin_squash',
  squash_kabocha: 'pumpkin_squash',
  cheese_ricotta: 'hard_cheese',
  cheese_hard: 'hard_cheese',
  cheese_parmesan: 'hard_cheese',
  whey_protein: 'whey',
  whey_isolate: 'whey',
  oats: 'oats_family',
  oats_dry: 'oats_family',
  cod: 'cod_family',
  white_fish_cod: 'cod_family',
  // Куриные части — одна роль: не добавляем бедро, если грудка уже учтена.
  chicken_thigh: 'chicken_cut',
  chicken_breast: 'chicken_cut',
  cauliflower: 'cauliflower_family',
  veg_cauliflower: 'cauliflower_family',
  arugula: 'arugula_family',
  veg_arugula: 'arugula_family',
  lettuce_iceberg: 'iceberg_family',
  veg_lettuce_iceberg: 'iceberg_family',
  tahini: 'tahini_family',
  fat_tahini: 'tahini_family',
  prunes: 'prunes_family',
  fruit_prune: 'prunes_family',
  celery: 'celery_family',
  veg_celery_stalks: 'celery_family',
  veg_celerysticks: 'celery_family',
  pepper: 'bell_pepper_family',
  veg_bell_pepper_red: 'bell_pepper_family',
  veg_bell_pepper_green: 'bell_pepper_family',
  veg_bell_pepper_yellow: 'bell_pepper_family',
  shrimp: 'shrimp_family',
  seafood_shrimp_tiger: 'shrimp_family',
  seafood_shrimp_king: 'shrimp_family',
  seafood_shrimp_salad: 'shrimp_family',
  skyr: 'skyr_family',
  yogurt_skyr: 'skyr_family',
  blueberries: 'blueberry_family',
  fruit_blueberry: 'blueberry_family',
  fruit_bilberry: 'blueberry_family',
  // Сметана/сливки — одна сливочная составляющая блюда: если id уже учитывает
  // любой вариант (рецепты пишут «сметана 10%», а в portions стоит sour_cream_15),
  // текстовый алиас не добавляет второй молочный жир — иначе двойной учёт.
  cream_sour_10: 'cream_family',
  sour_cream_10: 'cream_family',
  sour_cream_15: 'cream_family',
  sour_cream_20: 'cream_family',
  sour_cream_30: 'cream_family',
  sour_cream_35: 'cream_family',
  cream_10: 'cream_family',
  cream_20: 'cream_family',
  cream_33: 'cream_family',
  cream_33_heavy: 'cream_family',
  cream_35: 'cream_family',
  dates: 'dates_family',
  dates_dried: 'dates_family',
  fruit_date_medjool: 'dates_family',
};

export function roleForFood(food: FoodItem): MealItem['role'] {
  const cat = food.category;
  // P0-2 (соусы ≠ белок): категория 'other' у соусов/приправ раньше валилась в
  // 'protein' → пол реалистичных порций поднимал соевый соус 15 г до 80 г.
  // Приправа семантически ближе к жиру (кап 10 г, без «белкового пола»).
  if (isSauceCondimentFood(food)) return 'fat';
  if (cat === 'supplement') return 'fast_protein';
  if (cat === 'dairy') return 'slow_protein';
  if (cat === 'grain' || cat === 'carb') return 'carb_slow';
  if (cat === 'fat') return 'fat';
  if (cat === 'veg_fruit') {
    const lid = (food.id || '').toLowerCase();
    if (
      ['spinach', 'broccoli', 'cabbage', 'kale', 'cucumber', 'tomato', 'pepper', 'carrot', 'onion', 'lettuce'].some(
        (k) => lid.includes(k),
      )
    )
      return 'veg';
    return 'fruit';
  }
  return 'protein';
}

export function makeMealItem(food: FoodItem, grams: number, role: MealItem['role']): MealItem {
  const cleanGrams = Math.max(5, Math.round(grams / 5) * 5);
  const r = cleanGrams / 100;
  const p = Math.round((food.protein || 0) * r * 10) / 10;
  const f = Math.round((food.fat || 0) * r * 10) / 10;
  const c = Math.round((food.carbs || 0) * r * 10) / 10;
  // KBЖУ-консистентность ≤3%: kcal из формулы (FOOD_DB-дрейф не наследуем)
  const kcal = Math.round(4 * p + 9 * f + 4 * c);
  // P1-агрегаты: лейцин больше не константа 0. Тот же канон, что в ручных операциях:
  // профиль аминокислот из БД, иначе консервативный фолбэк 75 мг/г белка.
  // Раньше recipe-путь писал 0 → суммы лейцина/дня и MPS-выводы были занижены.
  const leuPer100 =
    (food as any).amino_acid_profile_100g?.leucine_mg ??
    ((food.micros as any)?.Leucine != null ? (food.micros as any).Leucine : Math.round((food.protein || 0) * 75));
  return {
    id: food.id,
    name: food.name,
    amount: cleanGrams,
    role,
    kcal,
    p,
    f,
    c,
    fiber: Math.round((food.fiber || 0) * r * 10) / 10,
    leucine_mg: Math.round(leuPer100 * r),
  };
}

/**
 * Строка `ingredients` → нормализованное имя и явные граммы.
 * Берём ТОЛЬКО `N г/гр/мл` (1..500): «шт», «ст.л.», «ч.л.» и безразмерные
 * строки не дают граммовку — дефолт 100 г запрещён (иначе «оливковое масло»
 * без количества снова станет 100 г = 884 ккал).
 */
function parseResidualIngredient(line: string): { name: string; grams: number } | null {
  const normalized = (line || '').toLowerCase().replace(/ё/g, 'е').trim().replace(/\s+/g, ' ');
  if (!normalized) return null;
  const m = normalized.match(/^(.*?)(?:\s*[—–-]\s*|\s+)(\d+(?:[.,]\d+)?)\s*(г|гр|мл)\.?\s*$/);
  if (!m) return null;
  const name = m[1].trim();
  const grams = Number.parseFloat(m[2].replace(',', '.'));
  if (!name || !Number.isFinite(grams) || grams < 1 || grams > 500) return null;
  return { name, grams };
}

/** Любое молоко (milk/milk_almond/…) уже учтено — коровье не дублируем. */
function hasAnyMilkId(ids: Iterable<string>): boolean {
  for (const id of ids) if (/^milk(?:_|$)/.test(id)) return true;
  return false;
}

/** «Миндальное/соевое/… молоко» — не повод добавлять коровье. */
function textMentionsCowMilk(ingredients: string[] | undefined): boolean {
  return (ingredients || []).some((line) => {
    const t = String(line || '').toLowerCase();
    if (!/молок/.test(t)) return false;
    return !/(миндальн|соев|кокосов|овсян|рисов|кешью|фундук).*молок|молок.*(миндальн|соев|кокосов|овсян|рисов|кешью|фундук)/.test(
      t,
    );
  });
}

/**
 * «Сырая» декомпозиция ingredientIds × portions → FOOD_DB БЕЗ масштабирования под kcal шапки.
 * Это фактически съедаемые Б/Ж/У автора раскладки (до scaleToRecipeKcal). Единственный
 * источник — decomposeRecipe и syncRecipeHeaderFromDecomposition (нет дублирования логики).
 */
export function decomposeRecipeRaw(recipe: Recipe): MealItem[] {
  const items: MealItem[] = [];
  const used = new Set<string>();
  if (!recipe.ingredientIds || recipe.ingredientIds.length === 0) return items;
  for (const fid of recipe.ingredientIds) {
    // P2-фикс: дедуп по СУБСТИТУИРОВАННОМУ id. Раньше проверялся сырой fid, а в used
    // клался _fid → рецепт с двумя консервами, сходящимися в один свежий аналог, дублировал ингредиент.
    const _fid = isCannedFoodId(fid) ? (CANNED_SUBSTITUTE[fid] ?? fid) : fid;
    if (used.has(_fid)) continue;
    const food = FOOD_DB.find((f) => f.id === _fid);
    if (!food) continue;
    const grams = recipe.portions?.[fid] ?? 100;
    const item = makeMealItem(food, grams, roleForFood(food));
    items.push(item);
    used.add(_fid);
  }
  // DATA-06: остаточные текстовые ингредиенты, у которых есть явный FOOD_DB-синоним.
  // Только точный ключ после нормализации и только явные граммы (см. parseResidualIngredient).
  // Семейство уже учтённого id блокирует добавление, чтобы не удвоить тот же продукт.
  const usedFamilies = new Set<string>();
  for (const fid of used) usedFamilies.add(INGREDIENT_FAMILIES[fid] ?? fid);
  for (const line of recipe.ingredients || []) {
    const parsed = parseResidualIngredient(line);
    if (!parsed) continue;
    const aliasId = RECIPE_INGREDIENT_ALIASES[parsed.name];
    if (!aliasId) continue;
    const family = INGREDIENT_FAMILIES[aliasId] ?? aliasId;
    if (used.has(aliasId) || usedFamilies.has(family)) continue;
    const food = FOOD_DB.find((f) => f.id === aliasId);
    if (!food) continue;
    items.push(makeMealItem(food, parsed.grams, roleForFood(food)));
    used.add(aliasId);
    usedFamilies.add(family);
  }
  // Если порций мало и есть молоко (milk: true в завтраках) — добавим ТОЛЬКО если
  // пользователь явно указал молоко в ингредиентах (раньше 200 мл навязывались каждому
  // завтраку → искажение декомпозиции и КБЖУ).
  // FIX (DATA-06, ревью): «миндальное молоко» — не повод добавлять коровье.
  // Если в ids уже есть ЛЮБОЕ молоко (milk/milk_almond/…), тоже не дублируем.
  const _hasAnyMilkId = hasAnyMilkId(used);
  const _textMentionsCowMilk = textMentionsCowMilk(recipe.ingredients);
  if (
    items.length > 0 &&
    recipe.meal === 'breakfast' &&
    !_hasAnyMilkId &&
    ((recipe.portions && Object.prototype.hasOwnProperty.call(recipe.portions, 'milk')) || _textMentionsCowMilk)
  ) {
    const milk = FOOD_DB.find((f) => f.id === 'milk');
    if (milk) items.push(makeMealItem(milk, 200, 'liquid'));
  }
  return items;
}

/**
 * DATA-06b: материализует текстовые алиасы в `ingredientIds`/`portions` при сборке
 * RECIPE_DB. Раньше алиас жил только в decompose-слое: макросы и приёмы его видели,
 * а точечное исключение продукта и batch-план по `portions` — нет. Гард тот же, что
 * в `decomposeRecipeRaw` (`used` + `usedFamilies`), поэтому двойного учёта нет.
 * Вызывать ПОСЛЕ `sanitizeRecipePortions`: алиасные граммовки берутся из текста и,
 * как раньше при добавлении на чтении, не режутся `PORTION_CAPS`.
 */
export function materializeRecipeAliases(recipe: Recipe): Recipe {
  if (!recipe.ingredientIds || recipe.ingredientIds.length === 0) return recipe;
  const used = new Set<string>();
  const usedFamilies = new Set<string>();
  for (const fid of recipe.ingredientIds) {
    const _fid = isCannedFoodId(fid) ? (CANNED_SUBSTITUTE[fid] ?? fid) : fid;
    if (used.has(_fid)) continue;
    used.add(_fid);
    usedFamilies.add(INGREDIENT_FAMILIES[_fid] ?? _fid);
  }
  const additions: Array<{ id: string; grams: number }> = [];
  for (const line of recipe.ingredients) {
    const parsed = parseResidualIngredient(line);
    if (!parsed) continue;
    const aliasId = RECIPE_INGREDIENT_ALIASES[parsed.name];
    if (!aliasId) continue;
    const family = INGREDIENT_FAMILIES[aliasId] ?? aliasId;
    if (used.has(aliasId) || usedFamilies.has(family)) continue;
    if (!FOOD_DB.some((f) => f.id === aliasId)) continue;
    // Та же граммовка, что даёт makeMealItem: шаг 5 г, минимум 5 г.
    additions.push({ id: aliasId, grams: Math.max(5, Math.round(parsed.grams / 5) * 5) });
    used.add(aliasId);
    usedFamilies.add(family);
  }
  // DATA-06b: авто-молоко из decomposeRecipeRaw тоже материализуем, иначе ids остаются
  // неполным набором и аллерген/исключение по milk не срабатывает в жёстком гейте.
  if (
    recipe.meal === 'breakfast' &&
    !hasAnyMilkId(used) &&
    ((recipe.portions && Object.prototype.hasOwnProperty.call(recipe.portions, 'milk')) ||
      textMentionsCowMilk(recipe.ingredients)) &&
    FOOD_DB.some((f) => f.id === 'milk')
  ) {
    additions.push({ id: 'milk', grams: 200 });
    used.add('milk');
  }
  if (additions.length === 0) return recipe;
  const portions = { ...(recipe.portions || {}) };
  for (const add of additions) portions[add.id] = add.grams;
  return {
    ...recipe,
    ingredientIds: [...recipe.ingredientIds, ...additions.map((a) => a.id)],
    portions,
  };
}

/**
 * Синхронизация шапки рецепта с декомпозицией (план единого источника, остаток):
 * protein/fat/carbs пересчитываются из ФАКТИЧЕСКОЙ раскладки (ingredientIds × portions →
 * FOOD_DB, тот же путь, что decomposeRecipe), kcal = 4Б+4У+9Ж. Раньше шапка была авторской
 * заявкой и расходилась с раскладкой у 953/994 рецептов (жир ×2.9–3.9) — теперь «показано =
 * съедается»: приём в плане несёт те же макросы, что шапка рецепта. Легаси-рецепты без
 * ingredientIds не трогаются (декомпозиции нет).
 */
export function syncRecipeHeaderFromDecomposition(recipe: Recipe): Recipe {
  if (!recipe.ingredientIds || recipe.ingredientIds.length === 0) return recipe;
  const items = decomposeRecipeRaw(recipe);
  if (items.length === 0) return recipe;
  const p = Math.round(items.reduce((s, i) => s + i.p, 0));
  const f = Math.round(items.reduce((s, i) => s + i.f, 0));
  const c = Math.round(items.reduce((s, i) => s + i.c, 0));
  const kcal = Math.max(50, Math.round((4 * p + 9 * f + 4 * c) / 5) * 5);
  return { ...recipe, protein: p, fat: f, carbs: c, kcal };
}
