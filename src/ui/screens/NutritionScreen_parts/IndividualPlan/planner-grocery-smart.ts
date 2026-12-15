/**
 * planner-grocery-smart.ts — Умная корзина:
 * - Непересекающиеся отделы супермаркета (aisles)
 * - Реалистичная оценка стоимости по категориям/продуктам (₽/кг вместо плоского веса)
 * - Исключение отмеченных («уже есть дома» / кладовая) позиций при выгрузке в корзину
 * - Бытовые единицы рядом с граммовкой через formatHouseholdUnit
 */
import { formatHouseholdUnit } from './planner-weight-mode';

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

const AISLE_ORDER = [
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
  return String(s || '').toLowerCase().trim();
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
    /whey|isolate|casein|protein_powder|creatine|maltodextrin|dextrose|bcaa|eaa|протеин|изолят|казеин|креатин/.test(text)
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
    /chicken|turkey|beef|pork|salmon|cod|tuna|shrimp|tilapia|mackerel|liver|куриц|индейк|говяд|свинин|лосос|семг|треск|тунец|кревет|скумбр|печен|рыб|филе/.test(text)
  ) {
    return AISLE_LABELS_RU.meat_fish;
  }
  if (
    cat === 'fat' ||
    cat === 'oil' ||
    cat === 'nuts' ||
    role === 'fat' ||
    /oil|avocado|almond|walnut|cashew|peanut|hazelnut|pistachio|macadamia|chia|flax|sesame|butter|ghee|масл|авокад|миндал|орех|арахис|семен|паста/.test(text)
  ) {
    return AISLE_LABELS_RU.nuts_oils;
  }
  if (
    cat === 'fruit' ||
    cat === 'berries' ||
    role === 'fruit' ||
    /banana|apple|orange|berry|berries|strawberry|blueberry|kiwi|pear|peach|grape|mango|pineapple|банан|яблок|апельсин|ягод|клубник|черник|киви|груш|манго/.test(text)
  ) {
    return AISLE_LABELS_RU.fruit_berries;
  }
  if (
    cat === 'vegetable' ||
    cat === 'veg' ||
    cat === 'greens' ||
    role === 'veg' ||
    /broccoli|cucumber|tomato|spinach|carrot|cabbage|pepper|zucchini|lettuce|celery|onion|garlic|броккол|огур|томат|помидор|шпинат|морков|капуст|перец|кабач|салат/.test(text)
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
    /rice|oat|buckwheat|pasta|bread|potato|quinoa|bulgur|couscous|lentil|chickpea|bean|рис|овсян|греч|макарон|хлеб|картоф|киноа|булгур|чечевиц|нут|фасол|хлебц/.test(text)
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
