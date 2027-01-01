/**
 * planner-grocery-smart.ts — Умная корзина:
 * - Непересекающиеся отделы супермаркета (aisles)
 * - Реалистичная оценка стоимости по категориям/продуктам (₽/кг вместо плоского веса)
 * - Исключение отмеченных («уже есть дома» / кладовая) позиций при выгрузке в корзину
 * - Бытовые единицы рядом с граммовкой через formatHouseholdUnit
 */
import { formatHouseholdUnit } from './planner-weight-mode';
import { getRecipeScale } from './planner-day-reconciler';
import { normalizeShoppingKey } from '../../../../engines/shopping-list.engine';

export interface SmartShoppingItem {
  id?: string;
  name: string;
  grams: number;
  category: string;
  checked?: boolean;
  role?: string;
  unitPriceRubPerKg?: number;
}

export interface SmartGroceryItemView extends SmartShoppingItem {
  aisle: string;
  estPriceRub: number;
  unitHint: string | null;
}

export interface SmartGrocerySummary {
  items: SmartGroceryItemView[];
  totalCostRub: number;
  toBuyCount: number;
  inPantryCount: number;
  groupedByAisle: Record<string, SmartGroceryItemView[]>;
}

export const AISLE_LABELS_RU: Record<string, string> = {
  meat_fish: '🥩 Мясо, птица и рыба',
  dairy_eggs: '🥛 Яйца и молочные',
  grains_bakery: '🌾 Крупы, хлеб и паста',
  veg_greens: '🥦 Овощи и зелень',
  fruit_berries: '🍎 Фрукты и ягоды',
  nuts_oils: '🥑 Орехи, масла и пасты',
  supps_drinks: '🥤 Спортпит и напитки',
  other: '📦 Прочее',
};

export const AISLE_ORDER = [
  'meat_fish',
  'dairy_eggs',
  'grains_bakery',
  'veg_greens',
  'fruit_berries',
  'nuts_oils',
  'supps_drinks',
  'other',
];

function norm(s: string | undefined): string {
  return String(s || '')
    .toLowerCase()
    .trim();
}

export function mapFoodAisle(item: Pick<SmartShoppingItem, 'id' | 'name' | 'category' | 'role'>): string {
  const id = norm(item.id);
  const name = norm(item.name);
  const cat = norm(item.category);
  const role = norm(item.role);
  const text = `${id} ${name}`;

  if (
    role === 'supplement' ||
    cat === 'supplement' ||
    /whey|isolate|casein|protein_powder|creatine|maltodextrin|dextrose|bcaa|eaa|протеин|изолят|казеин|креатин/.test(
      text,
    )
  ) {
    return AISLE_LABELS_RU.supps_drinks;
  }
  if (
    cat === 'dairy' ||
    cat === 'egg' ||
    cat === 'eggs' ||
    /egg|milk|kefir|yogurt|cottage|cheese|tvorog|яйц|молок|кефир|йогурт|творог|сыр/.test(text)
  ) {
    return AISLE_LABELS_RU.dairy_eggs;
  }
  if (
    cat === 'meat' ||
    cat === 'poultry' ||
    cat === 'fish' ||
    cat === 'seafood' ||
    cat === 'protein' ||
    /chicken|turkey|beef|pork|salmon|cod|tuna|shrimp|tilapia|mackerel|liver|куриц|индейк|говяд|свинин|лосос|семг|треск|тунец|кревет|скумбр|печен|рыб|филе/.test(
      text,
    )
  ) {
    return AISLE_LABELS_RU.meat_fish;
  }
  if (
    cat === 'fat' ||
    cat === 'oil' ||
    cat === 'nuts' ||
    role === 'fat' ||
    /oil|avocado|almond|walnut|cashew|peanut|hazelnut|pistachio|macadamia|chia|flax|sesame|butter|ghee|масл|авокад|миндал|орех|арахис|семен|паста/.test(
      text,
    )
  ) {
    return AISLE_LABELS_RU.nuts_oils;
  }
  if (
    cat === 'fruit' ||
    cat === 'berries' ||
    role === 'fruit' ||
    /banana|apple|orange|berry|berries|strawberry|blueberry|kiwi|pear|peach|grape|mango|pineapple|банан|яблок|апельсин|ягод|клубник|черник|киви|груш|манго/.test(
      text,
    )
  ) {
    return AISLE_LABELS_RU.fruit_berries;
  }
  if (
    cat === 'vegetable' ||
    cat === 'veg' ||
    cat === 'greens' ||
    role === 'veg' ||
    /broccoli|cucumber|tomato|spinach|carrot|cabbage|pepper|zucchini|lettuce|celery|onion|garlic|броккол|огур|томат|помидор|шпинат|морков|капуст|перец|кабач|салат/.test(
      text,
    )
  ) {
    return AISLE_LABELS_RU.veg_greens;
  }
  if (
    cat === 'grain' ||
    cat === 'carb' ||
    cat === 'legume' ||
    cat === 'bakery' ||
    role === 'carb_slow' ||
    role === 'carb_fast' ||
    /rice|oat|buckwheat|pasta|bread|potato|quinoa|bulgur|couscous|lentil|chickpea|bean|рис|овсян|греч|макарон|хлеб|картоф|киноа|булгур|чечевиц|нут|фасол|хлебц/.test(
      text,
    )
  ) {
    return AISLE_LABELS_RU.grains_bakery;
  }
  return AISLE_LABELS_RU.other;
}

export function estimateItemPriceRub(
  item: Pick<SmartShoppingItem, 'id' | 'name' | 'grams' | 'category' | 'role' | 'unitPriceRubPerKg'>,
): number {
  const grams = Math.max(0, Number(item.grams) || 0);
  if (grams === 0) return 0;
  if (typeof item.unitPriceRubPerKg === 'number' && item.unitPriceRubPerKg > 0) {
    return Math.round((grams / 1000) * item.unitPriceRubPerKg);
  }

  const text = `${norm(item.id)} ${norm(item.name)}`;
  const cat = norm(item.category);

  let rubPerKg = 300;
  if (/whey|isolate|casein|protein_powder|протеин|изолят|казеин/.test(text)) {
    rubPerKg = 2600;
  } else if (/salmon|trout|shrimp|tuna|лосос|семг|форел|кревет|тунец/.test(text)) {
    rubPerKg = 1450;
  } else if (/macadamia|pine_nut|pistachio|кедров|макадам|фисташ/.test(text)) {
    rubPerKg = 1900;
  } else if (/almond|walnut|cashew|hazelnut|chia|миндал|грецк|кешью|фундук|чиа/.test(text)) {
    rubPerKg = 1150;
  } else if (/olive_oil|avocado|оливков|авокад/.test(text)) {
    rubPerKg = 850;
  } else if (/beef|steak|veal|lamb|говяд|стейк|телят/.test(text)) {
    rubPerKg = 850;
  } else if (/turkey|cod|mackerel|индейк|треск|скумбр/.test(text)) {
    rubPerKg = 580;
  } else if (/chicken|куриц|филе/.test(text)) {
    rubPerKg = 420;
  } else if (/cheese|сыр/.test(text)) {
    rubPerKg = 780;
  } else if (/cottage|tvorog|творог/.test(text)) {
    rubPerKg = 420;
  } else if (/egg|яйц/.test(text)) {
    rubPerKg = 240;
  } else if (/milk|kefir|yogurt|молок|кефир|йогурт/.test(text)) {
    rubPerKg = 140;
  } else if (/berry|berries|blueberry|strawberry|черник|голубик|малин|клубник/.test(text)) {
    rubPerKg = 680;
  } else if (/quinoa|киноа/.test(text)) {
    rubPerKg = 450;
  } else if (/rice|buckwheat|oat|pasta|bulgur|рис|греч|овсян|макарон|булгур/.test(text)) {
    rubPerKg = 150;
  } else if (/potato|carrot|cabbage|onion|beet|картоф|морков|капуст|лук|свекл/.test(text)) {
    rubPerKg = 75;
  } else if (/banana|apple|orange|банан|яблок|апельсин/.test(text)) {
    rubPerKg = 160;
  } else if (/cucumber|tomato|broccoli|pepper|zucchini|огур|томат|помидор|броккол|перец|кабач/.test(text)) {
    rubPerKg = 240;
  } else if (cat === 'meat' || cat === 'fish' || cat === 'protein') {
    rubPerKg = 550;
  } else if (cat === 'fat' || cat === 'nuts' || cat === 'oil') {
    rubPerKg = 750;
  } else if (cat === 'dairy') {
    rubPerKg = 260;
  } else if (cat === 'grain' || cat === 'carb') {
    rubPerKg = 160;
  } else if (cat === 'vegetable' || cat === 'veg' || cat === 'fruit') {
    rubPerKg = 200;
  }

  return Math.max(1, Math.round((grams / 1000) * rubPerKg));
}

function toCheckedSet(checkedNames?: Set<string> | string[]): Set<string> {
  if (!checkedNames) return new Set();
  if (checkedNames instanceof Set) {
    return new Set(Array.from(checkedNames).map((s) => norm(s)));
  }
  return new Set(checkedNames.map((s) => norm(s)));
}

export function filterCartExportItems<T extends { name: string }>(
  items: T[],
  checkedNames?: Set<string> | string[],
): T[] {
  const checked = toCheckedSet(checkedNames);
  return items.filter((it) => !checked.has(norm(it.name)));
}

export function summarizeSmartGrocery(
  items: SmartShoppingItem[],
  checkedNames?: Set<string> | string[],
): SmartGrocerySummary {
  const checked = toCheckedSet(checkedNames);
  const views: SmartGroceryItemView[] = items.map((it) => {
    const isChecked = Boolean(it.checked) || checked.has(norm(it.name));
    const aisle = mapFoodAisle(it);
    const estPriceRub = estimateItemPriceRub(it);
    const unitHint = formatHouseholdUnit(it.id || it.name, it.grams);
    return {
      ...it,
      checked: isChecked,
      aisle,
      estPriceRub,
      unitHint,
    };
  });

  const groupedByAisle: Record<string, SmartGroceryItemView[]> = {};
  for (const key of AISLE_ORDER) {
    const label = AISLE_LABELS_RU[key];
    const bucket = views.filter((v) => v.aisle === label);
    if (bucket.length > 0) {
      groupedByAisle[label] = bucket;
    }
  }
  for (const v of views) {
    if (!groupedByAisle[v.aisle]) groupedByAisle[v.aisle] = [];
    if (!groupedByAisle[v.aisle].includes(v)) groupedByAisle[v.aisle].push(v);
  }

  let totalCostRub = 0;
  let toBuyCount = 0;
  let inPantryCount = 0;
  for (const v of views) {
    if (v.checked) {
      inPantryCount++;
    } else {
      toBuyCount++;
      totalCostRub += v.estPriceRub;
    }
  }

  return {
    items: views,
    totalCostRub,
    toBuyCount,
    inPantryCount,
    groupedByAisle,
  };
}

/* ------------------------------------------------------------------ */
/* Объединение ингредиентов из приёмов/рецептов (D-09)                 */
/* ------------------------------------------------------------------ */

export type GroceryUnit = 'г' | 'кг' | 'мл' | 'л' | 'шт' | 'уп' | 'пач' | 'бут' | 'банка';

export interface GroceryIngredientInput {
  name: string;
  /** Базовое количество на 1× рецепта/порции (граммы, если unit не задан). */
  amount?: number;
  /** Альтернативное имя количества. */
  qty?: number;
  unit?: string;
  /** Множитель масштаба рецепта/порции (по умолчанию 1); алиас — `scale`. */
  recipe_scale?: number;
  scale?: number;
  id?: string;
  category?: string;
  role?: string;
  checked?: boolean;
  /** Источник (приём/рецепт) — склеивается в `sources`. */
  meal?: string;
  recipe?: string;
  unitPriceRubPerKg?: number;
}

/** Объединённая строка списка покупок (одно имя + совместимая единица). */
export interface MergedGroceryLine extends SmartShoppingItem {
  /** Ключ объединения: нормализованное имя + семейство единиц. */
  key: string;
  /** Нормализованное имя (регистр/пробелы/ё). */
  normalizedName: string;
  /** Количество в единице `unit`. */
  qty: number;
  unit: GroceryUnit;
  /** Отдел супермаркета (лейбл из AISLE_LABELS_RU). */
  aisle: string;
  /** Приёмы/рецепты, из которых пришёл ингредиент. */
  sources: string[];
  /** Оценка стоимости строки (заполняется summarizeMergedGrocery). */
  estPriceRub?: number;
}

export interface GrocerySection {
  key: string;
  label: string;
  items: MergedGroceryLine[];
}

export interface MergedGrocerySummary {
  lines: MergedGroceryLine[];
  sections: GrocerySection[];
  totalCostRub: number;
  toBuyCount: number;
  inPantryCount: number;
}

const GROCERY_UNIT_ALIASES: Record<string, GroceryUnit> = {
  г: 'г',
  гр: 'г',
  g: 'г',
  грамм: 'г',
  грамма: 'г',
  граммов: 'г',
  gram: 'г',
  grams: 'г',
  кг: 'кг',
  kg: 'кг',
  килограмм: 'кг',
  килограмма: 'кг',
  килограммов: 'кг',
  мл: 'мл',
  ml: 'мл',
  миллилитр: 'мл',
  миллилитров: 'мл',
  л: 'л',
  l: 'л',
  литр: 'л',
  литра: 'л',
  литров: 'л',
  шт: 'шт',
  штук: 'шт',
  штука: 'шт',
  штуки: 'шт',
  pcs: 'шт',
  pc: 'шт',
  уп: 'уп',
  упак: 'уп',
  упаковка: 'уп',
  упаковки: 'уп',
  pack: 'уп',
  пач: 'пач',
  пачка: 'пач',
  пачки: 'пач',
  пачек: 'пач',
  packet: 'пач',
  бут: 'бут',
  бутылка: 'бут',
  бутылки: 'бут',
  bottle: 'бут',
  банка: 'банка',
  банки: 'банка',
  банок: 'банка',
  can: 'банка',
  cans: 'банка',
  jar: 'банка',
};

function normalizeGroceryUnit(raw: unknown): GroceryUnit {
  if (typeof raw !== 'string') return 'г';
  const token = raw.toLowerCase().replace(/ё/g, 'е').replace(/\.+$/, '').trim();
  if (!token) return 'г';
  return GROCERY_UNIT_ALIASES[token] ?? 'г';
}

function groceryUnitGroup(unit: GroceryUnit): 'mass' | 'volume' | GroceryUnit {
  if (unit === 'г' || unit === 'кг') return 'mass';
  if (unit === 'мл' || unit === 'л') return 'volume';
  return unit;
}

function groceryBaseAmount(amount: number, unit: GroceryUnit): number {
  if (unit === 'кг') return amount * 1000;
  if (unit === 'л') return amount * 1000;
  return amount;
}

function roundGrocery3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function groceryDisplayName(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function ingredientSourceLabel(entry: GroceryIngredientInput): string | null {
  const recipe = typeof entry.recipe === 'string' ? entry.recipe.trim() : '';
  if (recipe) return recipe;
  const meal = typeof entry.meal === 'string' ? entry.meal.trim() : '';
  return meal || null;
}

interface GroceryAccumulator {
  line: MergedGroceryLine;
  baseTotal: number;
  group: 'mass' | 'volume' | GroceryUnit;
}

/**
 * Склеивает одинаковые ингредиенты из разных приёмов/рецептов:
 *  - имя нормализуется (регистр, ё→е, пробелы/пунктуация);
 *  - совместимые единицы суммируются (г↔кг → граммы/кг, мл↔л → мл/л);
 *  - несовместимые единицы (например, г и шт) остаются отдельными строками;
 *  - количество умножается на масштаб `recipe_scale` (по умолчанию 1).
 */
export function mergeGroceryIngredients(entries: GroceryIngredientInput[]): MergedGroceryLine[] {
  const accumulators = new Map<string, GroceryAccumulator>();
  for (const entry of entries ?? []) {
    if (!entry || typeof entry !== 'object') continue;
    const name = groceryDisplayName(entry.name);
    const normalizedName = normalizeShoppingKey(name);
    if (!name || !normalizedName) continue;
    const rawAmount = entry.amount !== undefined ? entry.amount : entry.qty;
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const unit = normalizeGroceryUnit(entry.unit);
    const scale = getRecipeScale({
      recipe_scale: typeof entry.recipe_scale === 'number' ? entry.recipe_scale : undefined,
      scale: typeof entry.scale === 'number' ? entry.scale : undefined,
    });
    const effective = amount * scale;
    const group = groceryUnitGroup(unit);
    const key = `${normalizedName}|${group}`;
    let acc = accumulators.get(key);
    if (!acc) {
      const line: MergedGroceryLine = {
        key,
        normalizedName,
        name,
        qty: 0,
        unit,
        grams: 0,
        category: typeof entry.category === 'string' ? entry.category : '',
        checked: entry.checked === true,
        aisle: '',
        sources: [],
      };
      if (typeof entry.id === 'string' && entry.id.trim()) line.id = entry.id.trim();
      if (typeof entry.role === 'string' && entry.role.trim()) line.role = entry.role.trim();
      if (typeof entry.unitPriceRubPerKg === 'number' && Number.isFinite(entry.unitPriceRubPerKg)) {
        line.unitPriceRubPerKg = entry.unitPriceRubPerKg;
      }
      acc = { line, baseTotal: 0, group };
      accumulators.set(key, acc);
    }
    acc.baseTotal += groceryBaseAmount(effective, unit);
    const src = ingredientSourceLabel(entry);
    if (src && !acc.line.sources.includes(src)) acc.line.sources.push(src);
    if (entry.checked !== true) acc.line.checked = false;
    if (!acc.line.id && typeof entry.id === 'string' && entry.id.trim()) acc.line.id = entry.id.trim();
    if (!acc.line.role && typeof entry.role === 'string' && entry.role.trim()) acc.line.role = entry.role.trim();
    if (!acc.line.category && typeof entry.category === 'string' && entry.category) acc.line.category = entry.category;
    if (
      acc.line.unitPriceRubPerKg === undefined &&
      typeof entry.unitPriceRubPerKg === 'number' &&
      Number.isFinite(entry.unitPriceRubPerKg)
    ) {
      acc.line.unitPriceRubPerKg = entry.unitPriceRubPerKg;
    }
  }

  const lines: MergedGroceryLine[] = [];
  for (const acc of accumulators.values()) {
    const line = acc.line;
    if (acc.group === 'mass') {
      if (acc.baseTotal >= 1000) {
        line.qty = roundGrocery3(acc.baseTotal / 1000);
        line.unit = 'кг';
      } else {
        line.qty = roundGrocery3(acc.baseTotal);
        line.unit = 'г';
      }
      line.grams = roundGrocery3(acc.baseTotal);
    } else if (acc.group === 'volume') {
      if (acc.baseTotal >= 1000) {
        line.qty = roundGrocery3(acc.baseTotal / 1000);
        line.unit = 'л';
      } else {
        line.qty = roundGrocery3(acc.baseTotal);
        line.unit = 'мл';
      }
      // Для оценки стоимости объём принимаем 1 мл ≈ 1 г.
      line.grams = roundGrocery3(acc.baseTotal);
    } else {
      line.qty = roundGrocery3(acc.baseTotal);
      line.grams = 0;
    }
    line.aisle = mapFoodAisle({
      id: line.id,
      name: line.name,
      category: line.category,
      role: line.role,
    });
    lines.push(line);
  }
  return lines;
}

/** Ключ секции по лейблу отдела (обратная карта AISLE_LABELS_RU). */
export function grocerySectionKeyForAisle(aisleLabel: string): string {
  for (const key of AISLE_ORDER) {
    if (AISLE_LABELS_RU[key] === aisleLabel) return key;
  }
  return 'other';
}

/** Группирует объединённые строки по отделам в порядке AISLE_ORDER. */
export function groupGroceryBySection(lines: MergedGroceryLine[]): GrocerySection[] {
  const buckets = new Map<string, MergedGroceryLine[]>();
  for (const line of lines ?? []) {
    const key = grocerySectionKeyForAisle(line.aisle);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(line);
    else buckets.set(key, [line]);
  }
  const sections: GrocerySection[] = [];
  for (const key of AISLE_ORDER) {
    const items = buckets.get(key);
    if (items && items.length > 0) sections.push({ key, label: AISLE_LABELS_RU[key], items });
  }
  return sections;
}

/**
 * Полная сводка для объединённых ингредиентов: строки, секции-отделы,
 * стоимость и счётчики «купить/уже есть» (checkedNames — как pantry).
 */
export function summarizeMergedGrocery(
  entries: GroceryIngredientInput[],
  checkedNames?: Set<string> | string[],
): MergedGrocerySummary {
  const lines = mergeGroceryIngredients(entries);
  const checked = new Set<string>();
  if (checkedNames) {
    const list = checkedNames instanceof Set ? Array.from(checkedNames) : checkedNames;
    for (const n of list) checked.add(normalizeShoppingKey(n));
  }
  let totalCostRub = 0;
  let toBuyCount = 0;
  let inPantryCount = 0;
  for (const line of lines) {
    if (checked.has(line.normalizedName)) line.checked = true;
    if (line.checked) {
      inPantryCount += 1;
    } else {
      toBuyCount += 1;
      const est = estimateItemPriceRub({
        id: line.id,
        name: line.name,
        grams: line.grams,
        category: line.category,
        role: line.role,
        unitPriceRubPerKg: line.unitPriceRubPerKg,
      });
      line.estPriceRub = est;
      totalCostRub += est;
    }
  }
  const sections = groupGroceryBySection(lines);
  return { lines, sections, totalCostRub, toBuyCount, inPantryCount };
}
