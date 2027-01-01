/**
 * shopping-list.engine.ts — движок списков покупок (уровень TickTick/AnyList/Bring).
 *
 * Хранилище: localStorage `he_shopping_lists_v1` (version 1) в одном сторе:
 *   • несколько списков (до 30) с позициями (до 200 на список);
 *   • пользовательские шаблоны (до 30) + встроенные шаблоны;
 *   • история архиваций (до 50 снимков: очистка купленного / завершение списка).
 *
 * Безопасность чтения/записи как в coach-notes/periodization-habits:
 *   • терпимый parse: битые записи отбрасываются, лимиты применяются;
 *   • read-back: запись честно возвращает false, если хранилище не приняло
 *     данные (квота/приватный режим/молчаливый игнор setItem);
 *   • повреждённый сырой JSON не затирается молча — копируется в
 *     `he_shopping_lists_v1_damaged` (если копию не положить — запись отменяется).
 *
 * Движок чистый (без DOM/React), детерминированные id от `now`.
 * Медицинских утверждений/доз здесь нет: это бытовой список товаров.
 */

/* ------------------------------------------------------------------ */
/* Константы                                                           */
/* ------------------------------------------------------------------ */

export const SHOPPING_LISTS_KEY = 'he_shopping_lists_v1';
export const SHOPPING_LISTS_DAMAGED_KEY = 'he_shopping_lists_v1_damaged';
export const SHOPPING_LISTS_VERSION = 1 as const;

export const SHOPPING_LISTS_MAX = 30;
export const SHOPPING_ITEMS_MAX = 200;
export const SHOPPING_TEMPLATES_MAX = 30;
export const SHOPPING_HISTORY_MAX = 50;
export const SHOPPING_LIST_NAME_MAX = 40;
export const SHOPPING_ITEM_NAME_MAX = 80;
export const SHOPPING_ITEM_NOTE_MAX = 120;
export const SHOPPING_TEMPLATE_NAME_MAX = 40;
export const SHOPPING_IMPORT_LINES_MAX = 200;
export const SHOPPING_QTY_MAX = 1_000_000;
export const SHOPPING_PRICE_MAX = 1_000_000;

export const SHOPPING_UNITS = ['шт', 'кг', 'г', 'л', 'мл', 'уп', 'пач', 'бут', 'банка'] as const;
export type ShoppingUnit = (typeof SHOPPING_UNITS)[number];

export const SHOPPING_CATEGORIES = [
  'produce',
  'meat_fish',
  'dairy',
  'grains',
  'bakery',
  'frozen',
  'drinks',
  'household',
  'pharmacy',
  'other',
] as const;
export type ShoppingCategory = (typeof SHOPPING_CATEGORIES)[number];

export const SHOPPING_CATEGORY_LABELS: Record<ShoppingCategory, string> = {
  produce: 'Овощи/Фрукты',
  meat_fish: 'Мясо/Рыба',
  dairy: 'Молочное',
  grains: 'Бакалея/Крупы',
  bakery: 'Хлеб/Выпечка',
  frozen: 'Заморозка',
  drinks: 'Напитки',
  household: 'Бытовая химия/Дом',
  pharmacy: 'Аптека/БАДы',
  other: 'Другое',
};

export const SHOPPING_CATEGORY_LABELS_EN: Record<ShoppingCategory, string> = {
  produce: 'Vegetables/Fruit',
  meat_fish: 'Meat/Fish',
  dairy: 'Dairy',
  grains: 'Grains/Pantry',
  bakery: 'Bread/Bakery',
  frozen: 'Frozen',
  drinks: 'Drinks',
  household: 'Household',
  pharmacy: 'Pharmacy/Supplements',
  other: 'Other',
};

export const SHOPPING_CATEGORY_ICONS: Record<ShoppingCategory, string> = {
  produce: '🥬',
  meat_fish: '🥩',
  dairy: '🥛',
  grains: '🌾',
  bakery: '🍞',
  frozen: '❄️',
  drinks: '🥤',
  household: '🧴',
  pharmacy: '💊',
  other: '📦',
};

/* ------------------------------------------------------------------ */
/* Типы                                                                */
/* ------------------------------------------------------------------ */

export interface ShoppingItem {
  id: string;
  name: string;
  /** Количество в выбранных единицах; undefined — «сколько нужно». */
  qty?: number;
  unit: ShoppingUnit;
  category: ShoppingCategory;
  checked: boolean;
  important?: boolean;
  note?: string;
  /** Цена за единицу (₽). */
  price?: number;
  createdAt: string;
  updatedAt: string;
  checkedAt?: string;
  order?: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  color?: string;
  icon?: string;
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
  items: ShoppingItem[];
}

export interface ShoppingTemplateItem {
  name: string;
  qty?: number;
  unit: ShoppingUnit;
  category: ShoppingCategory;
  important?: boolean;
  note?: string;
  price?: number;
}

export interface ShoppingTemplate {
  id: string;
  name: string;
  items: ShoppingTemplateItem[];
  builtin?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShoppingHistoryItem {
  name: string;
  qty?: number;
  unit: ShoppingUnit;
  category: ShoppingCategory;
  checked: boolean;
  important?: boolean;
  note?: string;
  price?: number;
}

export interface ShoppingHistoryEntry {
  id: string;
  date: string;
  listId: string;
  listName: string;
  items: ShoppingHistoryItem[];
  total: number;
  checkedCount: number;
  totalCount: number;
  reason: 'clear_checked' | 'complete';
}

export interface ShoppingListStore {
  version: 1;
  lists: ShoppingList[];
  activeListId: string;
  templates: ShoppingTemplate[];
  history: ShoppingHistoryEntry[];
  updatedAt: string;
}

export type ShoppingListError =
  | 'name'
  | 'duplicate'
  | 'limit'
  | 'not_found'
  | 'quota'
  | 'qty'
  | 'price'
  | 'note'
  | 'empty'
  | 'builtin'
  | 'same_list'
  | 'invalid';

export interface ShoppingMutationResult {
  ok: boolean;
  store: ShoppingListStore;
  error?: ShoppingListError;
  listId?: string;
  itemId?: string;
  templateId?: string;
  historyId?: string;
  merged?: boolean;
  added?: number;
  mergedCount?: number;
  skipped?: number;
  removed?: number;
}

export interface ShoppingItemInput {
  name: string;
  qty?: number;
  unit?: ShoppingUnit;
  category?: ShoppingCategory;
  important?: boolean;
  note?: string;
  price?: number;
}

export interface ShoppingItemPatch {
  name?: string;
  qty?: number | null;
  unit?: ShoppingUnit;
  category?: ShoppingCategory;
  checked?: boolean;
  important?: boolean;
  note?: string | null;
  price?: number | null;
}

export interface ParsedShoppingItem {
  name: string;
  qty?: number;
  unit: ShoppingUnit;
  category: ShoppingCategory;
  checked?: boolean;
  important?: boolean;
  note?: string;
  price?: number;
}

export interface ShoppingImportParseResult {
  items: ParsedShoppingItem[];
  skipped: number;
}

export interface ShoppingSummary {
  totalCount: number;
  checkedCount: number;
  openCount: number;
  importantCount: number;
  progressPct: number;
  totalCost: number;
  pricedCount: number;
  itemsWithQty: number;
  weightKg: number;
  volumeL: number;
  pieceCount: number;
  qtyByUnit: Partial<Record<ShoppingUnit, number>>;
}

export type ShoppingSort = 'manual' | 'name' | 'created';
export type ShoppingFilter = 'all' | 'open' | 'important' | 'checked';

export interface ShoppingGroupOptions {
  search?: string;
  filter?: ShoppingFilter;
  hideChecked?: boolean;
  sort?: ShoppingSort;
}

export interface ShoppingCategoryGroup {
  category: ShoppingCategory;
  label: string;
  icon: string;
  items: ShoppingItem[];
  totalCount: number;
  checkedCount: number;
  openCount: number;
  totalCost: number;
}

export interface ShoppingExportOptions {
  includeChecked?: boolean;
  locale?: 'ru' | 'en';
}

export interface ShoppingStoreReadResult {
  store: ShoppingListStore;
  persisted: boolean;
  damaged: boolean;
}

/* ------------------------------------------------------------------ */
/* Мелкие утилиты                                                      */
/* ------------------------------------------------------------------ */

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value.trim().replace(/\s+/g, ' ');
  return text.length > max ? text.slice(0, max).trim() : text;
}

/** Строгая проверка имени (для операций пользователя): пусто/длинно → null. */
function strictName(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text.length > max) return null;
  return text;
}

/** Нормализованный ключ сравнения (регистр, ё→е, пунктуация → пробел). */
export function normalizeShoppingKey(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^0-9a-zа-я]+/g, ' ')
    .trim();
}

function roundQty(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundWeight(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function nowIso(now?: number): string {
  const ms = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  return new Date(ms).toISOString();
}

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function makeId(prefix: string, nowMs: number, used: Set<string>): string {
  const base = `${prefix}_${nowMs.toString(36)}`;
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

function normalizeQtyStored(raw: unknown): number | undefined {
  let value: number;
  if (typeof raw === 'number') value = raw;
  else if (typeof raw === 'string' && raw.trim()) value = Number(raw.replace(',', '.'));
  else return undefined;
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return roundQty(Math.min(value, SHOPPING_QTY_MAX));
}

function normalizePriceStored(raw: unknown): number | undefined {
  let value: number;
  if (typeof raw === 'number') value = raw;
  else if (typeof raw === 'string' && raw.trim()) value = Number(raw.replace(',', '.'));
  else return undefined;
  if (!Number.isFinite(value) || value < 0) return undefined;
  return roundMoney(Math.min(value, SHOPPING_PRICE_MAX));
}

function validateQtyInput(value: unknown): { ok: boolean; value?: number } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > SHOPPING_QTY_MAX) {
    return { ok: false };
  }
  return { ok: true, value: roundQty(value) };
}

function validatePriceInput(value: unknown): { ok: boolean; value?: number } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > SHOPPING_PRICE_MAX) {
    return { ok: false };
  }
  return { ok: true, value: roundMoney(value) };
}

function validateNoteInput(value: unknown): { ok: boolean; value?: string } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== 'string') return { ok: false };
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text) return { ok: true };
  if (text.length > SHOPPING_ITEM_NOTE_MAX) return { ok: false };
  return { ok: true, value: text };
}

export function isShoppingUnit(value: unknown): value is ShoppingUnit {
  return typeof value === 'string' && (SHOPPING_UNITS as readonly string[]).includes(value);
}

export function isShoppingCategory(value: unknown): value is ShoppingCategory {
  return typeof value === 'string' && (SHOPPING_CATEGORIES as readonly string[]).includes(value);
}

const UNIT_ALIASES: Record<string, ShoppingUnit> = {
  шт: 'шт',
  штук: 'шт',
  штука: 'шт',
  штуки: 'шт',
  штучек: 'шт',
  pcs: 'шт',
  pc: 'шт',
  piece: 'шт',
  pieces: 'шт',
  кг: 'кг',
  kg: 'кг',
  килограмм: 'кг',
  килограмма: 'кг',
  килограммов: 'кг',
  г: 'г',
  гр: 'г',
  g: 'г',
  грамм: 'г',
  грамма: 'г',
  граммов: 'г',
  gram: 'г',
  grams: 'г',
  л: 'л',
  l: 'л',
  литр: 'л',
  литра: 'л',
  литров: 'л',
  liter: 'л',
  litre: 'л',
  liters: 'л',
  litres: 'л',
  мл: 'мл',
  ml: 'мл',
  миллилитр: 'мл',
  миллилитра: 'мл',
  миллилитров: 'мл',
  уп: 'уп',
  упак: 'уп',
  упаковка: 'уп',
  упаковки: 'уп',
  упаковок: 'уп',
  pack: 'уп',
  packs: 'уп',
  package: 'уп',
  пач: 'пач',
  пачка: 'пач',
  пачки: 'пач',
  пачек: 'пач',
  бут: 'бут',
  бутылка: 'бут',
  бутылки: 'бут',
  бутылок: 'бут',
  bottle: 'бут',
  bottles: 'бут',
  банка: 'банка',
  банки: 'банка',
  банок: 'банка',
  бан: 'банка',
  can: 'банка',
  cans: 'банка',
  jar: 'банка',
  jars: 'банка',
};

export function normalizeShoppingUnitToken(token: string): ShoppingUnit | null {
  const key = String(token ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\.+$/, '')
    .trim();
  if (!key) return null;
  return UNIT_ALIASES[key] ?? null;
}

export function normalizeShoppingUnit(value: unknown, fallback: ShoppingUnit = 'шт'): ShoppingUnit {
  if (isShoppingUnit(value)) return value;
  if (typeof value === 'string') return normalizeShoppingUnitToken(value) ?? fallback;
  return fallback;
}

/** Шаг степпера количества для единицы измерения. */
export function qtyStepForUnit(unit: ShoppingUnit): number {
  if (unit === 'кг' || unit === 'л') return 0.5;
  if (unit === 'г' || unit === 'мл') return 100;
  return 1;
}

/** Семейство совместимых единиц: масса (г/кг), объём (мл/л), остальные — сами по себе. */
export function shoppingUnitFamily(unit: ShoppingUnit): string {
  if (unit === 'г' || unit === 'кг') return 'mass';
  if (unit === 'мл' || unit === 'л') return 'volume';
  return unit;
}

/** Совместимы ли единицы для суммирования (г↔кг, мл↔л, одинаковые). */
export function areShoppingUnitsCompatible(a: ShoppingUnit, b: ShoppingUnit): boolean {
  return a === b || shoppingUnitFamily(a) === shoppingUnitFamily(b);
}

/** Перевод количества между совместимыми единицами; null — единицы несовместимы. */
export function convertShoppingQty(qty: number, from: ShoppingUnit, to: ShoppingUnit): number | null {
  if (!Number.isFinite(qty) || qty < 0) return null;
  if (from === to) return roundQty(qty);
  if (from === 'кг' && to === 'г') return roundQty(qty * 1000);
  if (from === 'г' && to === 'кг') return roundQty(qty / 1000);
  if (from === 'л' && to === 'мл') return roundQty(qty * 1000);
  if (from === 'мл' && to === 'л') return roundQty(qty / 1000);
  return null;
}

/* ------------------------------------------------------------------ */
/* Авто-категоризация (RU/EN словарь)                                  */
/* ------------------------------------------------------------------ */

interface CategoryKeywordEntry {
  category: ShoppingCategory;
  words: string[];
  phrases: string[];
}

const CATEGORY_KEYWORDS: CategoryKeywordEntry[] = [
  {
    category: 'frozen',
    words: [
      'заморож',
      'заморозк',
      'мороженое',
      'морожено',
      'пельмен',
      'вареник',
      'хинкали',
      'манты',
      'frozen',
      'dumpling',
      'pelmeni',
      'vareniki',
      'icecream',
    ],
    phrases: ['ice cream', 'замороженные овощи', 'замороженная ягода'],
  },
  {
    category: 'pharmacy',
    words: [
      'витамин',
      'поливитамин',
      'омега',
      'магний',
      'цинк',
      'креатин',
      'протеин',
      'бцаа',
      'bcaa',
      'аминокислот',
      'коллаген',
      'мелатонин',
      'пробиотик',
      'пребиотик',
      'таблетк',
      'капсул',
      'сироп',
      'мазь',
      'пластыр',
      'бинт',
      'вата',
      'йод',
      'зеленк',
      'перекис',
      'аспирин',
      'парацетамол',
      'ибупрофен',
      'лекарств',
      'бад',
      'supplement',
      'vitamin',
      'omega',
      'magnesium',
      'zinc',
      'creatine',
      'protein',
      'amino',
      'collagen',
      'melatonin',
      'probiotic',
      'tablet',
      'pill',
      'bandage',
      'plaster',
      'iodine',
      'medicine',
      'pharmacy',
    ],
    phrases: ['рыбий жир', 'fish oil', 'витамин d', 'витамин д'],
  },
  {
    category: 'grains',
    words: [
      'гречк',
      'рис',
      'овсянк',
      'хлопь',
      'мука',
      'сахар',
      'соль',
      'макарон',
      'спагетти',
      'вермишел',
      'пшено',
      'перловк',
      'булгур',
      'кускус',
      'манк',
      'киноа',
      'чечевиц',
      'горох',
      'фасол',
      'нут',
      'крупа',
      'уксус',
      'кетчуп',
      'майонез',
      'мед',
      'орех',
      'миндал',
      'грецк',
      'кешью',
      'семечк',
      'семен',
      'чиа',
      'специ',
      'приправ',
      'rice',
      'buckwheat',
      'oats',
      'oatmeal',
      'flour',
      'sugar',
      'salt',
      'pasta',
      'spaghetti',
      'noodle',
      'cereal',
      'lentil',
      'bean',
      'peas',
      'vinegar',
      'ketchup',
      'mayo',
      'honey',
      'nut',
      'almond',
      'walnut',
      'cashew',
      'seed',
      'chia',
      'spice',
      'seasoning',
    ],
    phrases: [
      'масло растительн',
      'масло оливков',
      'масло подсолнечн',
      'растительное масло',
      'оливковое масло',
      'подсолнечное масло',
      'томатная паста',
      'перец черн',
      'перец молот',
      'olive oil',
      'vegetable oil',
      'sunflower oil',
      'tomato paste',
      'black pepper',
    ],
  },
  {
    category: 'produce',
    words: [
      'картоф',
      'морков',
      'помидор',
      'томат',
      'огурец',
      'огурц',
      'лук',
      'чеснок',
      'капуст',
      'свекл',
      'перец',
      'баклажан',
      'кабач',
      'тыкв',
      'редис',
      'салат',
      'шпинат',
      'брокколи',
      'зелень',
      'укроп',
      'петрушк',
      'авокадо',
      'банан',
      'яблок',
      'груш',
      'апельсин',
      'мандарин',
      'лимон',
      'лайм',
      'виноград',
      'клубник',
      'малин',
      'черник',
      'смородин',
      'персик',
      'абрикос',
      'слив',
      'киви',
      'гранат',
      'дын',
      'арбуз',
      'ананас',
      'fruit',
      'apple',
      'banana',
      'orange',
      'lemon',
      'grape',
      'berry',
      'strawberr',
      'potato',
      'tomato',
      'cucumber',
      'onion',
      'garlic',
      'carrot',
      'cabbage',
      'pepper',
      'avocado',
      'broccoli',
      'spinach',
      'salad',
      'greens',
      'vegetable',
      'veggie',
      'produce',
      'mango',
      'peach',
      'pear',
      'kiwi',
      'watermelon',
      'melon',
    ],
    phrases: ['сладкий перец', 'болгарский перец', 'sweet pepper'],
  },
  {
    category: 'meat_fish',
    words: [
      'куриц',
      'курин',
      'курица',
      'индейк',
      'говядин',
      'свинин',
      'баранин',
      'телятин',
      'фарш',
      'колбас',
      'сосиск',
      'ветчин',
      'бекон',
      'сардельк',
      'грудк',
      'окороч',
      'рыба',
      'рыбн',
      'лосос',
      'семг',
      'тунец',
      'треск',
      'минтай',
      'сельд',
      'скумбри',
      'креветк',
      'кальмар',
      'мидии',
      'морепродукт',
      'chicken',
      'turkey',
      'beef',
      'pork',
      'lamb',
      'mince',
      'sausage',
      'bacon',
      'ham',
      'fish',
      'salmon',
      'tuna',
      'cod',
      'shrimp',
      'seafood',
      'prawn',
      'steak',
    ],
    phrases: ['куриная грудка', 'куриное филе', 'chicken breast'],
  },
  {
    category: 'dairy',
    words: [
      'молок',
      'кефир',
      'йогурт',
      'творог',
      'сметан',
      'сливк',
      'сыр',
      'брынз',
      'ряженк',
      'простокваш',
      'айран',
      'яйц',
      'яйцо',
      'яиц',
      'milk',
      'kefir',
      'yogurt',
      'yoghurt',
      'cottage',
      'cheese',
      'butter',
      'cream',
      'egg',
    ],
    phrases: ['масло сливочн', 'сливочное масло', 'sour cream'],
  },
  {
    category: 'bakery',
    words: [
      'хлеб',
      'батон',
      'булка',
      'выпечк',
      'печень',
      'пирог',
      'торт',
      'круассан',
      'лаваш',
      'пита',
      'багет',
      'вафл',
      'пряник',
      'сушк',
      'сухар',
      'бублик',
      'bread',
      'bun',
      'baguette',
      'pastry',
      'cookie',
      'biscuit',
      'cake',
      'croissant',
      'pita',
      'lavash',
      'waffle',
      'cracker',
    ],
    phrases: ['хлеб белый', 'хлеб черный'],
  },
  {
    category: 'drinks',
    words: [
      'вода',
      'сок',
      'нектар',
      'морс',
      'компот',
      'чай',
      'кофе',
      'какао',
      'лимонад',
      'газировк',
      'кола',
      'энергетик',
      'напиток',
      'квас',
      'вино',
      'пиво',
      'водка',
      'сидр',
      'water',
      'juice',
      'tea',
      'coffee',
      'soda',
      'cola',
      'lemonade',
      'drink',
      'energy',
      'wine',
      'beer',
    ],
    phrases: ['минеральная вода', 'питьевая вода'],
  },
  {
    category: 'household',
    words: [
      'мыло',
      'шампун',
      'гель',
      'зубн',
      'щетк',
      'туалетн',
      'бумаг',
      'порошок',
      'стиральн',
      'кондиционер',
      'средство',
      'чистящ',
      'моющ',
      'губк',
      'тряпк',
      'мешк',
      'пакет',
      'салфетк',
      'полотенц',
      'бритв',
      'дезодорант',
      'прокладк',
      'тампон',
      'подгузник',
      'корм',
      'батарейк',
      'лампочк',
      'свечк',
      'спичк',
      'фольг',
      'пленк',
      'перчатк',
      'soap',
      'shampoo',
      'toothpaste',
      'toothbrush',
      'toilet',
      'paper',
      'detergent',
      'cleaner',
      'sponge',
      'trash',
      'bag',
      'napkin',
      'towel',
      'razor',
      'deodorant',
      'battery',
      'candle',
      'foil',
      'glove',
    ],
    phrases: ['туалетная бумага', 'зубная паста', 'стиральный порошок', 'средство для посуды', 'жидкое мыло'],
  },
];

const COMPILED_KEYWORDS = CATEGORY_KEYWORDS.map((entry) => ({
  category: entry.category,
  words: entry.words.map((w) => normalizeShoppingKey(w)).filter(Boolean),
  phrases: entry.phrases.map((p) => normalizeShoppingKey(p)).filter(Boolean),
}));

/** Авто-категория товара по RU/EN названию; неизвестное → `other`. */
export function autoCategorizeShoppingItem(name: string): ShoppingCategory {
  const norm = normalizeShoppingKey(name);
  if (!norm) return 'other';
  const tokens = norm.split(' ').filter(Boolean);
  for (const entry of COMPILED_KEYWORDS) {
    for (const phrase of entry.phrases) {
      if (phrase && norm.includes(phrase)) return entry.category;
    }
    for (const word of entry.words) {
      for (const token of tokens) {
        if (token === word || token.startsWith(word)) return entry.category;
      }
    }
  }
  return 'other';
}

/* ------------------------------------------------------------------ */
/* Разбор строки / импорт текста                                       */
/* ------------------------------------------------------------------ */

function parseQtyToken(raw: string): number | null {
  const value = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0 || value > SHOPPING_QTY_MAX) return null;
  return roundQty(value);
}

/**
 * Разбор строки товара: `2 кг курица`, `молоко 1 л`, `500г творог`, `3 шт яйца`,
 * `2 курица`, `- [ ] хлеб`, `1. сахар 1 кг`. Категория — авто по названию.
 */
export function parseShoppingLine(line: string): ParsedShoppingItem | null {
  let text = String(line ?? '').trim();
  if (!text) return null;
  text = text.replace(/^(?:[-*•·–—]\s+)+/, '');
  text = text.replace(/^(?:\[[ xX✓✔]?\]|☐|☑|✓|✔)\s*/, '');
  text = text.replace(/^\d+[.)]\s+/, '');
  text = text.replace(/\s+/g, ' ').trim();
  // строка-разделитель («---», «—», «•») — не товар
  if (!text || /^[\s\-–—•*·]+$/.test(text)) return null;

  const num = '(\\d+(?:[.,]\\d+)?)';
  let qty: number | undefined;
  let unit: ShoppingUnit | undefined;
  let name = '';

  // 1) Ведущее «2 кг курица» / «2 курица» / «2кг курица»
  let m = new RegExp(`^${num}\\s*([a-zа-яё]+)?\\.?\\s+(.+)$`, 'i').exec(text);
  if (m) {
    const n = parseQtyToken(m[1]);
    if (n !== null) {
      const alias = m[2] ? normalizeShoppingUnitToken(m[2]) : null;
      if (m[2] && alias) {
        qty = n;
        unit = alias;
        name = m[3];
      } else if (m[2]) {
        qty = n;
        unit = 'шт';
        name = `${m[2]} ${m[3]}`;
      } else if (normalizeShoppingUnitToken(m[3])) {
        // строка из одного «2 кг» — неполный товар
        return null;
      } else {
        qty = n;
        unit = 'шт';
        name = m[3];
      }
    }
  }

  // 2) Хвостовое «молоко 1 л» / «курица 2кг»
  if (!name) {
    m = new RegExp(`^(.+?)\\s+${num}\\s*([a-zа-яё]+)\\.?$`, 'i').exec(text);
    if (m) {
      const n = parseQtyToken(m[2]);
      const alias = normalizeShoppingUnitToken(m[3]);
      if (n !== null && alias) {
        qty = n;
        unit = alias;
        name = m[1];
      }
    }
  }

  // 3) Ведущее число без единицы («2 курица») — на случай нестандартных слов
  if (!name) {
    m = new RegExp(`^${num}\\s+(.+)$`, 'i').exec(text);
    if (m) {
      const n = parseQtyToken(m[1]);
      if (n !== null) {
        qty = n;
        unit = 'шт';
        name = m[2];
      }
    }
  }

  // 4) Просто название
  if (!name) name = text;

  name = name.trim().replace(/\s+/g, ' ');
  if (!name) return null;
  if (name.length > SHOPPING_ITEM_NAME_MAX) name = name.slice(0, SHOPPING_ITEM_NAME_MAX).trim();
  if (!name) return null;

  const finalUnit: ShoppingUnit = unit ?? 'шт';
  const category = autoCategorizeShoppingItem(name);
  return {
    name,
    ...(qty === undefined ? {} : { qty }),
    unit: finalUnit,
    category,
  };
}

/** Разбор многострочного текста в позиции (для preview импорта). */
export function parseShoppingImport(text: string): ShoppingImportParseResult {
  const lines = String(text ?? '').split(/\r?\n/);
  const items: ParsedShoppingItem[] = [];
  let skipped = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (items.length >= SHOPPING_IMPORT_LINES_MAX) {
      skipped += 1;
      continue;
    }
    const parsed = parseShoppingLine(line);
    if (!parsed) {
      skipped += 1;
      continue;
    }
    items.push(parsed);
  }
  return { items, skipped };
}

/* ------------------------------------------------------------------ */
/* Встроенные шаблоны                                                  */
/* ------------------------------------------------------------------ */

function tplItem(
  name: string,
  qty: number | undefined,
  unit: ShoppingUnit,
  category: ShoppingCategory,
  extra: Partial<ShoppingTemplateItem> = {},
): ShoppingTemplateItem {
  return { name, ...(qty === undefined ? {} : { qty }), unit, category, ...extra };
}

export const SHOPPING_BUILTIN_TEMPLATES: ShoppingTemplate[] = [
  {
    id: 'builtin_weekly',
    name: 'Недельные продукты',
    builtin: true,
    items: [
      tplItem('Курица', 2, 'кг', 'meat_fish'),
      tplItem('Яйца', 20, 'шт', 'dairy'),
      tplItem('Молоко', 2, 'л', 'dairy'),
      tplItem('Творог', 500, 'г', 'dairy'),
      tplItem('Сыр', 300, 'г', 'dairy'),
      tplItem('Овсяные хлопья', 1, 'кг', 'grains'),
      tplItem('Рис', 1, 'кг', 'grains'),
      tplItem('Гречка', 1, 'кг', 'grains'),
      tplItem('Макароны', 1, 'уп', 'grains'),
      tplItem('Картофель', 3, 'кг', 'produce'),
      tplItem('Помидоры', 1, 'кг', 'produce'),
      tplItem('Огурцы', 1, 'кг', 'produce'),
      tplItem('Яблоки', 1, 'кг', 'produce'),
      tplItem('Бананы', 1, 'кг', 'produce'),
      tplItem('Хлеб', 1, 'шт', 'bakery'),
      tplItem('Замороженные овощи', 1, 'уп', 'frozen'),
      tplItem('Растительное масло', 1, 'л', 'grains'),
    ],
  },
  {
    id: 'builtin_protein',
    name: 'Протеиновые продукты',
    builtin: true,
    items: [
      tplItem('Куриная грудка', 2, 'кг', 'meat_fish'),
      tplItem('Индейка', 1, 'кг', 'meat_fish'),
      tplItem('Говядина', 1, 'кг', 'meat_fish'),
      tplItem('Минтай', 1, 'кг', 'meat_fish'),
      tplItem('Яйца', 30, 'шт', 'dairy'),
      tplItem('Творог', 1, 'кг', 'dairy'),
      tplItem('Греческий йогурт', 1, 'кг', 'dairy'),
      tplItem('Молоко', 2, 'л', 'dairy'),
      tplItem('Сыр', 300, 'г', 'dairy'),
      tplItem('Протеин сывороточный', 1, 'уп', 'pharmacy'),
    ],
  },
  {
    id: 'builtin_household',
    name: 'Бытовая химия',
    builtin: true,
    items: [
      tplItem('Стиральный порошок', 1, 'уп', 'household'),
      tplItem('Средство для посуды', 1, 'шт', 'household'),
      tplItem('Чистящее средство', 1, 'шт', 'household'),
      tplItem('Губки для посуды', 1, 'уп', 'household'),
      tplItem('Пакеты для мусора', 1, 'уп', 'household'),
      tplItem('Туалетная бумага', 4, 'шт', 'household'),
      tplItem('Жидкое мыло', 1, 'шт', 'household'),
      tplItem('Зубная паста', 1, 'шт', 'household'),
      tplItem('Шампунь', 1, 'шт', 'household'),
    ],
  },
  {
    id: 'builtin_pharmacy',
    name: 'Аптека/БАДы',
    builtin: true,
    items: [
      tplItem('Витамин D3', 1, 'уп', 'pharmacy'),
      tplItem('Омега-3', 1, 'уп', 'pharmacy'),
      tplItem('Магний', 1, 'уп', 'pharmacy'),
      tplItem('Цинк', 1, 'уп', 'pharmacy'),
      tplItem('Креатин моногидрат', 1, 'уп', 'pharmacy'),
      tplItem('Поливитамины', 1, 'уп', 'pharmacy'),
      tplItem('Пластырь', 1, 'уп', 'pharmacy'),
      tplItem('Бинт эластичный', 1, 'шт', 'pharmacy'),
    ],
  },
];

export function getBuiltInShoppingTemplates(): ShoppingTemplate[] {
  return SHOPPING_BUILTIN_TEMPLATES.map((t) => ({
    ...t,
    items: t.items.map((item) => ({ ...item })),
  }));
}

const BUILTIN_TEMPLATE_IDS = new Set(SHOPPING_BUILTIN_TEMPLATES.map((t) => t.id));

/* ------------------------------------------------------------------ */
/* Нормализация и чтение стора                                         */
/* ------------------------------------------------------------------ */

export function createDefaultShoppingList(iso: string = nowIso()): ShoppingList {
  return {
    id: 'list_default',
    name: 'Мои покупки',
    icon: '🛒',
    createdAt: iso,
    updatedAt: iso,
    items: [],
  };
}

export function emptyShoppingStore(now: number = Date.now()): ShoppingListStore {
  const iso = nowIso(now);
  return {
    version: SHOPPING_LISTS_VERSION,
    lists: [createDefaultShoppingList(iso)],
    activeListId: 'list_default',
    templates: [],
    history: [],
    updatedAt: iso,
  };
}

function normalizeItem(raw: unknown, index: number, usedIds: Set<string>, fallbackIso: string): ShoppingItem | null {
  if (!isObject(raw)) return null;
  const name = cleanText(raw.name, SHOPPING_ITEM_NAME_MAX);
  if (!name) return null;
  const unit = isShoppingUnit(raw.unit) ? raw.unit : normalizeShoppingUnit(raw.unit);
  const category = isShoppingCategory(raw.category) ? raw.category : autoCategorizeShoppingItem(name);
  const qty = normalizeQtyStored(raw.qty);
  const price = normalizePriceStored(raw.price);
  const note = typeof raw.note === 'string' ? cleanText(raw.note, SHOPPING_ITEM_NOTE_MAX) : '';
  const checked = raw.checked === true;
  let id = cleanText(raw.id, 80) || `item_${index + 1}`;
  if (usedIds.has(id)) {
    const base = id;
    let n = 2;
    while (usedIds.has(`${base}_${n}`)) n += 1;
    id = `${base}_${n}`;
  }
  usedIds.add(id);
  const createdAt = cleanText(raw.createdAt, 40) || fallbackIso;
  const updatedAt = cleanText(raw.updatedAt, 40) || createdAt;
  const checkedAt =
    checked && typeof raw.checkedAt === 'string' && raw.checkedAt.trim()
      ? raw.checkedAt.trim().slice(0, 40)
      : undefined;
  const order =
    typeof raw.order === 'number' && Number.isFinite(raw.order) ? Math.max(0, Math.floor(raw.order)) : index;
  return {
    id,
    name,
    ...(qty === undefined ? {} : { qty }),
    unit,
    category,
    checked,
    ...(raw.important === true ? { important: true } : {}),
    ...(note ? { note } : {}),
    ...(price === undefined ? {} : { price }),
    createdAt,
    updatedAt,
    ...(checkedAt ? { checkedAt } : {}),
    order,
  };
}

function normalizeList(
  raw: unknown,
  index: number,
  usedListIds: Set<string>,
  fallbackIso: string,
): ShoppingList | null {
  if (!isObject(raw)) return null;
  const name = cleanText(raw.name, SHOPPING_LIST_NAME_MAX);
  if (!name) return null;
  let id = cleanText(raw.id, 80) || `list_${index + 1}`;
  if (usedListIds.has(id)) {
    const base = id;
    let n = 2;
    while (usedListIds.has(`${base}_${n}`)) n += 1;
    id = `${base}_${n}`;
  }
  usedListIds.add(id);

  const usedItemIds = new Set<string>();
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: ShoppingItem[] = [];
  for (const r of rawItems) {
    if (items.length >= SHOPPING_ITEMS_MAX) break;
    const item = normalizeItem(r, items.length, usedItemIds, fallbackIso);
    if (item) items.push(item);
  }
  items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  items.forEach((item, i) => {
    item.order = i;
  });

  const color = typeof raw.color === 'string' ? raw.color.trim().slice(0, 24) : '';
  const icon = typeof raw.icon === 'string' ? raw.icon.trim().slice(0, 16) : '';
  const createdAt = cleanText(raw.createdAt, 40) || fallbackIso;
  const updatedAt = cleanText(raw.updatedAt, 40) || createdAt;
  return {
    id,
    name,
    ...(color ? { color } : {}),
    ...(icon ? { icon } : {}),
    createdAt,
    updatedAt,
    ...(raw.archived === true ? { archived: true } : {}),
    items,
  };
}

function normalizeTemplateItem(raw: unknown): ShoppingTemplateItem | null {
  if (!isObject(raw)) return null;
  const name = cleanText(raw.name, SHOPPING_ITEM_NAME_MAX);
  if (!name) return null;
  const qty = normalizeQtyStored(raw.qty);
  const price = normalizePriceStored(raw.price);
  const note = typeof raw.note === 'string' ? cleanText(raw.note, SHOPPING_ITEM_NOTE_MAX) : '';
  return {
    name,
    ...(qty === undefined ? {} : { qty }),
    unit: isShoppingUnit(raw.unit) ? raw.unit : normalizeShoppingUnit(raw.unit),
    category: isShoppingCategory(raw.category) ? raw.category : autoCategorizeShoppingItem(name),
    ...(raw.important === true ? { important: true } : {}),
    ...(note ? { note } : {}),
    ...(price === undefined ? {} : { price }),
  };
}

function normalizeTemplates(raw: unknown, fallbackIso: string): ShoppingTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: ShoppingTemplate[] = [];
  const usedIds = new Set<string>(BUILTIN_TEMPLATE_IDS);
  const usedNames = new Set<string>(SHOPPING_BUILTIN_TEMPLATES.map((t) => normalizeShoppingKey(t.name)));
  for (const row of raw) {
    if (out.length >= SHOPPING_TEMPLATES_MAX) break;
    if (!isObject(row)) continue;
    const name = cleanText(row.name, SHOPPING_TEMPLATE_NAME_MAX);
    if (!name) continue;
    const nameKey = normalizeShoppingKey(name);
    if (usedNames.has(nameKey)) continue;
    let id = cleanText(row.id, 80) || `tpl_${out.length + 1}`;
    if (usedIds.has(id)) {
      const base = id;
      let n = 2;
      while (usedIds.has(`${base}_${n}`)) n += 1;
      id = `${base}_${n}`;
    }
    const items: ShoppingTemplateItem[] = [];
    const rawItems = Array.isArray(row.items) ? row.items : [];
    for (const r of rawItems) {
      if (items.length >= SHOPPING_ITEMS_MAX) break;
      const item = normalizeTemplateItem(r);
      if (item) items.push(item);
    }
    if (items.length === 0) continue;
    usedIds.add(id);
    usedNames.add(nameKey);
    const createdAt = cleanText(row.createdAt, 40) || fallbackIso;
    const updatedAt = cleanText(row.updatedAt, 40) || createdAt;
    out.push({ id, name, items, createdAt, updatedAt });
  }
  return out;
}

function normalizeHistory(raw: unknown): ShoppingHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ShoppingHistoryEntry[] = [];
  const usedIds = new Set<string>();
  for (const row of raw) {
    if (out.length >= SHOPPING_HISTORY_MAX) break;
    if (!isObject(row)) continue;
    const rawItems = Array.isArray(row.items) ? row.items : [];
    const items: ShoppingHistoryItem[] = [];
    for (const r of rawItems) {
      if (items.length >= SHOPPING_ITEMS_MAX) break;
      if (!isObject(r)) continue;
      const name = cleanText(r.name, SHOPPING_ITEM_NAME_MAX);
      if (!name) continue;
      const qty = normalizeQtyStored(r.qty);
      const price = normalizePriceStored(r.price);
      const note = typeof r.note === 'string' ? cleanText(r.note, SHOPPING_ITEM_NOTE_MAX) : '';
      items.push({
        name,
        ...(qty === undefined ? {} : { qty }),
        unit: isShoppingUnit(r.unit) ? r.unit : normalizeShoppingUnit(r.unit),
        category: isShoppingCategory(r.category) ? r.category : autoCategorizeShoppingItem(name),
        checked: r.checked === true,
        ...(r.important === true ? { important: true } : {}),
        ...(note ? { note } : {}),
        ...(price === undefined ? {} : { price }),
      });
    }
    if (items.length === 0) continue;
    let id = cleanText(row.id, 80) || `hist_${out.length + 1}`;
    if (usedIds.has(id)) {
      const base = id;
      let n = 2;
      while (usedIds.has(`${base}_${n}`)) n += 1;
      id = `${base}_${n}`;
    }
    usedIds.add(id);
    const date = cleanText(row.date, 40) || new Date(0).toISOString();
    const totalRaw = Number(row.total);
    const total = Number.isFinite(totalRaw) && totalRaw >= 0 ? roundMoney(totalRaw) : 0;
    const reason = row.reason === 'complete' ? 'complete' : 'clear_checked';
    out.push({
      id,
      date,
      listId: cleanText(row.listId, 80) || 'list_default',
      listName: cleanText(row.listName, SHOPPING_LIST_NAME_MAX) || 'Мои покупки',
      items,
      total,
      checkedCount: items.filter((i) => i.checked).length,
      totalCount: items.length,
      reason,
    });
  }
  return out;
}

/** Терпимый разбор стора (JSON-строка или объект); невалидное → пустой стор. */
export function parseShoppingStore(raw: unknown): ShoppingListStore {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return emptyShoppingStore();
    }
  }
  if (!isObject(parsed) || parsed.version !== SHOPPING_LISTS_VERSION) return emptyShoppingStore();

  const fallbackIso = nowIso();
  const rawLists = Array.isArray(parsed.lists) ? parsed.lists : [];
  const usedListIds = new Set<string>();
  const lists: ShoppingList[] = [];
  for (const row of rawLists) {
    if (lists.length >= SHOPPING_LISTS_MAX) break;
    const list = normalizeList(row, lists.length, usedListIds, fallbackIso);
    if (list) lists.push(list);
  }
  if (lists.length === 0) lists.push(createDefaultShoppingList(fallbackIso));

  const templates = normalizeTemplates(parsed.templates, fallbackIso);
  const history = normalizeHistory(parsed.history);

  const activeRaw = typeof parsed.activeListId === 'string' ? parsed.activeListId : '';
  const activeListId = lists.some((l) => l.id === activeRaw)
    ? activeRaw
    : (lists.find((l) => !l.archived)?.id ?? lists[0].id);
  const updatedAt = cleanText(parsed.updatedAt, 40) || fallbackIso;

  return {
    version: SHOPPING_LISTS_VERSION,
    lists,
    activeListId,
    templates,
    history,
    updatedAt,
  };
}

function inspectRawStore(raw: string): { store: ShoppingListStore; damaged: boolean } {
  if (!raw.trim()) return { store: emptyShoppingStore(), damaged: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { store: emptyShoppingStore(), damaged: true };
  }
  if (!isObject(parsed) || parsed.version !== SHOPPING_LISTS_VERSION || !Array.isArray(parsed.lists)) {
    return { store: emptyShoppingStore(), damaged: true };
  }
  const store = parseShoppingStore(parsed);
  const hadRawLists = parsed.lists.length > 0;
  const hasValidList =
    hadRawLists && parsed.lists.some((row) => isObject(row) && cleanText(row.name, SHOPPING_LIST_NAME_MAX) !== '');
  return { store, damaged: hadRawLists && !hasValidList };
}

export function readShoppingStoreResult(storage?: Storage | null): ShoppingStoreReadResult {
  const st = resolveStorage(storage);
  if (!st) return { store: emptyShoppingStore(), persisted: false, damaged: false };
  let raw: string | null = null;
  try {
    raw = st.getItem(SHOPPING_LISTS_KEY);
  } catch {
    return { store: emptyShoppingStore(), persisted: false, damaged: false };
  }
  if (raw == null) return { store: emptyShoppingStore(), persisted: false, damaged: false };
  if (!raw.trim()) return { store: emptyShoppingStore(), persisted: true, damaged: false };
  const inspected = inspectRawStore(raw);
  return { store: inspected.store, persisted: true, damaged: inspected.damaged };
}

export function readShoppingStore(storage?: Storage | null): ShoppingListStore {
  return readShoppingStoreResult(storage).store;
}

export function serializeShoppingStore(store: ShoppingListStore): string {
  return JSON.stringify(parseShoppingStore({ ...store, version: SHOPPING_LISTS_VERSION }));
}

/** Последнее записанное нами значение: повторно его не разбираем. */
let lastHealthyRaw: string | null = null;

/**
 * Запись с read-back и защитой повреждённых данных: `false` — хранилище не
 * приняло данные (квота/приватный режим/молчаливый игнор), вызывающий обязан
 * сообщить об этом и не делать вид, что сохранилось.
 */
export function writeShoppingStoreChecked(store: ShoppingListStore, storage?: Storage | null): boolean {
  const st = resolveStorage(storage);
  if (!st || typeof st.setItem !== 'function') return false;
  try {
    if (typeof st.getItem === 'function') {
      const raw = st.getItem(SHOPPING_LISTS_KEY);
      if (raw && raw.trim() && raw !== lastHealthyRaw && inspectRawStore(raw).damaged) {
        try {
          st.setItem(SHOPPING_LISTS_DAMAGED_KEY, raw);
        } catch {
          return false;
        }
      }
    }
    const payload = serializeShoppingStore(store);
    st.setItem(SHOPPING_LISTS_KEY, payload);
    if (typeof st.getItem === 'function' && st.getItem(SHOPPING_LISTS_KEY) !== payload) return false;
    lastHealthyRaw = payload;
    return true;
  } catch {
    return false;
  }
}

export function writeShoppingStore(store: ShoppingListStore, storage?: Storage | null): ShoppingListStore {
  writeShoppingStoreChecked(store, storage);
  return store;
}

/* ------------------------------------------------------------------ */
/* Внутренние помощники мутаций                                        */
/* ------------------------------------------------------------------ */

function findList(store: ShoppingListStore, listId: string): ShoppingList | null {
  return store.lists.find((l) => l.id === listId) ?? null;
}

export function getActiveShoppingList(store: ShoppingListStore): ShoppingList {
  return store.lists.find((l) => l.id === store.activeListId) ?? store.lists[0];
}

function fail(
  store: ShoppingListStore,
  error: ShoppingListError,
  extra: Partial<ShoppingMutationResult> = {},
): ShoppingMutationResult {
  return { ok: false, store, error, ...extra };
}

function replaceList(store: ShoppingListStore, nextList: ShoppingList): ShoppingListStore {
  return { ...store, lists: store.lists.map((l) => (l.id === nextList.id ? nextList : l)) };
}

function mergeQty(a?: number, b?: number): number | undefined {
  if (a === undefined && b === undefined) return undefined;
  if (a === undefined) return b === undefined ? undefined : roundQty(b);
  if (b === undefined) return roundQty(a);
  return roundQty(Math.min(a + b, SHOPPING_QTY_MAX));
}

function effectiveQty(item: { qty?: number }): number {
  return typeof item.qty === 'number' && Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
}

function itemsCost(items: Array<{ qty?: number; price?: number }>): number {
  let total = 0;
  for (const item of items) {
    if (typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0) {
      total += effectiveQty(item) * item.price;
    }
  }
  return roundMoney(total);
}

function nextOrder(items: ShoppingItem[]): number {
  let max = -1;
  for (const item of items) {
    if (typeof item.order === 'number' && Number.isFinite(item.order) && item.order > max) {
      max = Math.floor(item.order);
    }
  }
  return max + 1;
}

function itemNameUnitKey(name: string, unit: ShoppingUnit): string {
  return `${normalizeShoppingKey(name)}|${unit}`;
}

interface CompatibleMergeTarget {
  item: ShoppingItem;
  qty?: number;
}

/**
 * Ищет строку для объединения: сначала точное совпадение имени+единицы,
 * затем та же нормализованная имя с совместимой единицей (г↔кг, мл↔л) —
 * количество переводится в единицу существующей строки.
 */
function findCompatibleMergeTarget(
  items: ShoppingItem[],
  name: string,
  unit: ShoppingUnit,
  qty?: number,
): CompatibleMergeTarget | null {
  const key = normalizeShoppingKey(name);
  const exact = items.find((it) => itemNameUnitKey(it.name, it.unit) === itemNameUnitKey(name, unit));
  if (exact) return { item: exact, qty };
  for (const it of items) {
    if (normalizeShoppingKey(it.name) !== key) continue;
    if (!areShoppingUnitsCompatible(it.unit, unit)) continue;
    const converted = qty === undefined ? undefined : convertShoppingQty(qty, unit, it.unit);
    if (converted === null) continue;
    return { item: it, qty: converted };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Списки: CRUD                                                        */
/* ------------------------------------------------------------------ */

export interface ShoppingListOptions {
  storage?: Storage | null;
  now?: number;
  id?: string;
  color?: string;
  icon?: string;
}

export function addShoppingList(name: string, opts: ShoppingListOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const clean = strictName(name, SHOPPING_LIST_NAME_MAX);
  if (!clean) return fail(current, 'name');
  const key = normalizeShoppingKey(clean);
  if (current.lists.some((l) => normalizeShoppingKey(l.name) === key)) return fail(current, 'duplicate');
  if (current.lists.length >= SHOPPING_LISTS_MAX) return fail(current, 'limit');
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const usedIds = new Set(current.lists.map((l) => l.id));
  let id: string;
  if (opts.id !== undefined) {
    const cleanId = cleanText(opts.id, 80);
    if (!cleanId) return fail(current, 'invalid');
    if (usedIds.has(cleanId)) return fail(current, 'duplicate');
    id = cleanId;
  } else {
    id = makeId('list', nowMs, usedIds);
  }
  const color = typeof opts.color === 'string' ? opts.color.trim().slice(0, 24) : '';
  const icon = typeof opts.icon === 'string' ? opts.icon.trim().slice(0, 16) : '';
  const list: ShoppingList = {
    id,
    name: clean,
    ...(color ? { color } : {}),
    ...(icon ? { icon } : {}),
    createdAt: iso,
    updatedAt: iso,
    items: [],
  };
  const next: ShoppingListStore = {
    ...current,
    lists: [...current.lists, list],
    activeListId: id,
    updatedAt: iso,
  };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId: id };
}

export function renameShoppingList(
  listId: string,
  name: string,
  opts: ShoppingListOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const clean = strictName(name, SHOPPING_LIST_NAME_MAX);
  if (!clean) return fail(current, 'name');
  const key = normalizeShoppingKey(clean);
  if (current.lists.some((l) => l.id !== listId && normalizeShoppingKey(l.name) === key)) {
    return fail(current, 'duplicate');
  }
  const iso = nowIso(opts.now);
  const nextList: ShoppingList = { ...list, name: clean, updatedAt: iso };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId };
}

function freshDefaultListFor(store: ShoppingListStore, iso: string): ShoppingList {
  const used = new Set(store.lists.map((l) => l.id));
  const base = createDefaultShoppingList(iso);
  if (!used.has(base.id)) return base;
  let id = 'list_default';
  let n = 2;
  while (used.has(`${id}_${n}`)) n += 1;
  id = `${id}_${n}`;
  return { ...base, id };
}

export function deleteShoppingList(listId: string, opts: ShoppingListOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (!findList(current, listId)) return fail(current, 'not_found');
  const iso = nowIso(opts.now);
  const remaining = current.lists.filter((l) => l.id !== listId);
  let lists: ShoppingList[];
  let activeListId: string;
  if (remaining.length === 0) {
    const fresh = freshDefaultListFor(current, iso);
    lists = [fresh];
    activeListId = fresh.id;
  } else {
    lists = remaining;
    activeListId =
      current.activeListId !== listId && remaining.some((l) => l.id === current.activeListId)
        ? current.activeListId
        : (remaining.find((l) => !l.archived)?.id ?? remaining[0].id);
  }
  const next: ShoppingListStore = { ...current, lists, activeListId, updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId };
}

export function setShoppingListArchived(
  listId: string,
  archived: boolean,
  opts: ShoppingListOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const iso = nowIso(opts.now);
  const nextList: ShoppingList = { ...list, updatedAt: iso };
  if (archived) nextList.archived = true;
  else delete nextList.archived;
  let activeListId = current.activeListId;
  if (archived && activeListId === listId) {
    const other = current.lists.find((l) => l.id !== listId && !l.archived);
    if (other) activeListId = other.id;
  }
  const next: ShoppingListStore = {
    ...replaceList(current, nextList),
    activeListId,
    updatedAt: iso,
  };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId };
}

export function clearShoppingList(listId: string, opts: ShoppingListOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  if (list.items.length === 0) return { ok: true, store: current, listId, removed: 0 };
  const iso = nowIso(opts.now);
  const removed = list.items.length;
  const nextList: ShoppingList = { ...list, items: [], updatedAt: iso };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId, removed };
}

export function setActiveShoppingList(listId: string, opts: ShoppingListOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (!findList(current, listId)) return fail(current, 'not_found');
  if (current.activeListId === listId) return { ok: true, store: current, listId };
  const iso = nowIso(opts.now);
  const next: ShoppingListStore = { ...current, activeListId: listId, updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId };
}

/* ------------------------------------------------------------------ */
/* Позиции: CRUD / чек / количество / порядок                          */
/* ------------------------------------------------------------------ */

export interface ShoppingItemOptions {
  storage?: Storage | null;
  now?: number;
  id?: string;
  mergeDuplicate?: boolean;
}

export function addShoppingItem(
  listId: string,
  input: ShoppingItemInput,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const name = strictName(input?.name, SHOPPING_ITEM_NAME_MAX);
  if (!name) return fail(current, 'name');

  let unit: ShoppingUnit = 'шт';
  if (input.unit !== undefined) {
    if (!isShoppingUnit(input.unit)) return fail(current, 'invalid');
    unit = input.unit;
  }
  const qtyRes = validateQtyInput(input.qty);
  if (!qtyRes.ok) return fail(current, 'qty');
  const priceRes = validatePriceInput(input.price);
  if (!priceRes.ok) return fail(current, 'price');
  const noteRes = validateNoteInput(input.note);
  if (!noteRes.ok) return fail(current, 'note');

  let category: ShoppingCategory;
  if (input.category !== undefined) {
    if (!isShoppingCategory(input.category)) return fail(current, 'invalid');
    category = input.category;
  } else {
    category = autoCategorizeShoppingItem(name);
  }

  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const qty = qtyRes.value;
  const price = priceRes.value;
  const note = noteRes.value;
  const important = input.important === true;

  // Точное имя+единица или совместимая единица (г↔кг, мл↔л): количество
  // переводится в единицу существующей строки; несовместимые — отдельной строкой.
  const mergeTarget = findCompatibleMergeTarget(list.items, name, unit, qty);
  const duplicate = mergeTarget?.item;
  if (duplicate) {
    if (opts.mergeDuplicate === false) return fail(current, 'duplicate');
    const mergedQty = mergeQty(duplicate.qty, mergeTarget.qty);
    const mergedItem: ShoppingItem = {
      ...duplicate,
      ...(mergedQty === undefined ? {} : { qty: mergedQty }),
      ...(price === undefined ? {} : { price }),
      ...(note === undefined ? {} : { note }),
      ...(input.category === undefined ? {} : { category }),
      ...(important || duplicate.important ? { important: true } : {}),
      checked: false,
      updatedAt: iso,
    };
    delete mergedItem.checkedAt;
    if (mergedItem.qty === undefined) delete mergedItem.qty;
    const nextList: ShoppingList = {
      ...list,
      items: list.items.map((it) => (it.id === duplicate.id ? mergedItem : it)),
      updatedAt: iso,
    };
    const next = { ...replaceList(current, nextList), updatedAt: iso };
    if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
    return { ok: true, store: next, listId, itemId: duplicate.id, merged: true };
  }

  if (list.items.length >= SHOPPING_ITEMS_MAX) return fail(current, 'limit');
  const usedIds = new Set(list.items.map((it) => it.id));
  let id: string;
  if (opts.id !== undefined) {
    const cleanId = cleanText(opts.id, 80);
    if (!cleanId) return fail(current, 'invalid');
    if (usedIds.has(cleanId)) return fail(current, 'duplicate');
    id = cleanId;
  } else {
    id = makeId('item', nowMs, usedIds);
  }
  const item: ShoppingItem = {
    id,
    name,
    ...(qty === undefined ? {} : { qty }),
    unit,
    category,
    checked: false,
    ...(important ? { important: true } : {}),
    ...(note ? { note } : {}),
    ...(price === undefined ? {} : { price }),
    createdAt: iso,
    updatedAt: iso,
    order: nextOrder(list.items),
  };
  const nextList: ShoppingList = { ...list, items: [...list.items, item], updatedAt: iso };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, listId, itemId: id, merged: false };
}

export function updateShoppingItem(
  listId: string,
  itemId: string,
  patch: ShoppingItemPatch,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return fail(current, 'not_found', { listId });

  const nextItem: ShoppingItem = { ...item };
  if (patch.name !== undefined) {
    const name = strictName(patch.name, SHOPPING_ITEM_NAME_MAX);
    if (!name) return fail(current, 'name', { listId, itemId });
    nextItem.name = name;
  }
  if (patch.unit !== undefined) {
    if (!isShoppingUnit(patch.unit)) return fail(current, 'invalid', { listId, itemId });
    nextItem.unit = patch.unit;
  }
  if (patch.qty !== undefined) {
    if (patch.qty === null) {
      delete nextItem.qty;
    } else {
      const qtyRes = validateQtyInput(patch.qty);
      if (!qtyRes.ok || qtyRes.value === undefined) return fail(current, 'qty', { listId, itemId });
      nextItem.qty = qtyRes.value;
    }
  }
  if (patch.price !== undefined) {
    if (patch.price === null) {
      delete nextItem.price;
    } else {
      const priceRes = validatePriceInput(patch.price);
      if (!priceRes.ok || priceRes.value === undefined) return fail(current, 'price', { listId, itemId });
      nextItem.price = priceRes.value;
    }
  }
  if (patch.note !== undefined) {
    const noteRes = validateNoteInput(patch.note);
    if (!noteRes.ok) return fail(current, 'note', { listId, itemId });
    if (noteRes.value) nextItem.note = noteRes.value;
    else delete nextItem.note;
  }
  if (patch.category !== undefined) {
    if (!isShoppingCategory(patch.category)) return fail(current, 'invalid', { listId, itemId });
    nextItem.category = patch.category;
  }
  if (patch.important !== undefined) {
    if (patch.important) nextItem.important = true;
    else delete nextItem.important;
  }

  const iso = nowIso(opts.now);
  if (patch.checked !== undefined) {
    if (patch.checked) {
      if (!item.checked) nextItem.checkedAt = iso;
      nextItem.checked = true;
    } else {
      nextItem.checked = false;
      delete nextItem.checkedAt;
    }
  }

  const duplicate = findCompatibleMergeTarget(
    list.items.filter((it) => it.id !== itemId),
    nextItem.name,
    nextItem.unit,
    nextItem.qty,
  );
  if (duplicate) return fail(current, 'duplicate', { listId, itemId });

  nextItem.updatedAt = iso;
  const nextList: ShoppingList = {
    ...list,
    items: list.items.map((it) => (it.id === itemId ? nextItem : it)),
    updatedAt: iso,
  };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId, itemId });
  return { ok: true, store: next, listId, itemId };
}

export function setShoppingItemChecked(
  listId: string,
  itemId: string,
  checked: boolean,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return fail(current, 'not_found', { listId });
  if (item.checked === checked) return { ok: true, store: current, listId, itemId };
  const iso = nowIso(opts.now);
  const nextItem: ShoppingItem = { ...item, checked, updatedAt: iso };
  if (checked) nextItem.checkedAt = iso;
  else delete nextItem.checkedAt;
  const nextList: ShoppingList = {
    ...list,
    items: list.items.map((it) => (it.id === itemId ? nextItem : it)),
    updatedAt: iso,
  };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId, itemId });
  return { ok: true, store: next, listId, itemId };
}

export function toggleShoppingItem(
  listId: string,
  itemId: string,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return fail(current, 'not_found', { listId });
  return setShoppingItemChecked(listId, itemId, !item.checked, opts);
}

export function stepShoppingItemQty(
  listId: string,
  itemId: string,
  direction: 1 | -1,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return fail(current, 'not_found', { listId });
  if (direction !== 1 && direction !== -1) return fail(current, 'qty', { listId, itemId });
  const step = qtyStepForUnit(item.unit);
  if (item.qty === undefined && direction === -1) return { ok: true, store: current, listId, itemId };
  const rawNext = roundQty((item.qty ?? 0) + direction * step);
  const nextQty = Math.max(step, rawNext);
  if (item.qty !== undefined && nextQty === item.qty) return { ok: true, store: current, listId, itemId };
  const iso = nowIso(opts.now);
  const nextItem: ShoppingItem = { ...item, qty: nextQty, updatedAt: iso };
  const nextList: ShoppingList = {
    ...list,
    items: list.items.map((it) => (it.id === itemId ? nextItem : it)),
    updatedAt: iso,
  };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId, itemId });
  return { ok: true, store: next, listId, itemId };
}

export function deleteShoppingItem(
  listId: string,
  itemId: string,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  if (!list.items.some((it) => it.id === itemId)) return fail(current, 'not_found', { listId });
  const iso = nowIso(opts.now);
  const nextList: ShoppingList = {
    ...list,
    items: list.items.filter((it) => it.id !== itemId),
    updatedAt: iso,
  };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId, itemId });
  return { ok: true, store: next, listId, itemId, removed: 1 };
}

export function checkAllShoppingItems(
  listId: string,
  checked: boolean,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  if (list.items.length === 0) return { ok: true, store: current, listId };
  const iso = nowIso(opts.now);
  let changed = 0;
  const items = list.items.map((item) => {
    if (item.checked === checked) return item;
    changed += 1;
    const nextItem: ShoppingItem = { ...item, checked, updatedAt: iso };
    if (checked) nextItem.checkedAt = iso;
    else delete nextItem.checkedAt;
    return nextItem;
  });
  if (changed === 0) return { ok: true, store: current, listId };
  const nextList: ShoppingList = { ...list, items, updatedAt: iso };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
  return { ok: true, store: next, listId };
}

export function moveShoppingItem(
  listId: string,
  itemId: string,
  direction: 'up' | 'down',
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const target = list.items.find((it) => it.id === itemId);
  if (!target) return fail(current, 'not_found', { listId });
  const sorted = [...list.items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const idx = sorted.findIndex((it) => it.id === itemId);
  let swapIdx = -1;
  if (direction === 'up') {
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (sorted[i].category === target.category) {
        swapIdx = i;
        break;
      }
    }
  } else {
    for (let i = idx + 1; i < sorted.length; i += 1) {
      if (sorted[i].category === target.category) {
        swapIdx = i;
        break;
      }
    }
  }
  if (swapIdx < 0) return { ok: true, store: current, listId, itemId };
  const reordered = [...sorted];
  const tmp = reordered[idx];
  reordered[idx] = reordered[swapIdx];
  reordered[swapIdx] = tmp;
  const iso = nowIso(opts.now);
  const items = reordered.map((it, i) => ({ ...it, order: i }));
  const nextList: ShoppingList = { ...list, items, updatedAt: iso };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId, itemId });
  return { ok: true, store: next, listId, itemId };
}

export function moveShoppingItemToCategory(
  listId: string,
  itemId: string,
  category: ShoppingCategory,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  if (!isShoppingCategory(category)) return fail(readShoppingStore(opts.storage), 'invalid');
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return fail(current, 'not_found', { listId });
  if (item.category === category) return { ok: true, store: current, listId, itemId };
  const iso = nowIso(opts.now);
  const nextItem: ShoppingItem = { ...item, category, updatedAt: iso, order: nextOrder(list.items) };
  const nextList: ShoppingList = {
    ...list,
    items: list.items.map((it) => (it.id === itemId ? nextItem : it)),
    updatedAt: iso,
  };
  const next = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId, itemId });
  return { ok: true, store: next, listId, itemId };
}

export function moveShoppingItemToList(
  fromListId: string,
  itemId: string,
  toListId: string,
  opts: ShoppingItemOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (fromListId === toListId) return fail(current, 'same_list', { listId: fromListId, itemId });
  const fromList = findList(current, fromListId);
  const toList = findList(current, toListId);
  if (!fromList || !toList) return fail(current, 'not_found');
  const item = fromList.items.find((it) => it.id === itemId);
  if (!item) return fail(current, 'not_found', { listId: fromListId });

  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const duplicate = toList.items.find(
    (it) => itemNameUnitKey(it.name, it.unit) === itemNameUnitKey(item.name, it.unit),
  );
  let merged = false;
  let targetItems: ShoppingItem[];
  let movedId: string;
  if (duplicate) {
    merged = true;
    movedId = duplicate.id;
    const mergedItem: ShoppingItem = {
      ...duplicate,
      ...(mergeQty(duplicate.qty, item.qty) === undefined ? {} : { qty: mergeQty(duplicate.qty, item.qty) }),
      ...(duplicate.price === undefined && item.price !== undefined ? { price: item.price } : {}),
      ...(duplicate.note === undefined && item.note !== undefined ? { note: item.note } : {}),
      ...(duplicate.important || item.important ? { important: true } : {}),
      checked: duplicate.checked && item.checked,
      updatedAt: iso,
    };
    if (!mergedItem.checked) delete mergedItem.checkedAt;
    if (mergedItem.qty === undefined) delete mergedItem.qty;
    targetItems = toList.items.map((it) => (it.id === duplicate.id ? mergedItem : it));
  } else {
    if (toList.items.length >= SHOPPING_ITEMS_MAX) return fail(current, 'limit', { listId: toListId });
    const usedIds = new Set(toList.items.map((it) => it.id));
    movedId = item.id;
    if (usedIds.has(movedId)) movedId = makeId('item', nowMs, usedIds);
    const moved: ShoppingItem = {
      ...item,
      id: movedId,
      updatedAt: iso,
      order: nextOrder(toList.items),
    };
    targetItems = [...toList.items, moved];
    if (moved.checked && !moved.checkedAt) moved.checkedAt = iso;
  }
  const sourceItems = fromList.items.filter((it) => it.id !== itemId);
  const nextFrom: ShoppingList = { ...fromList, items: sourceItems, updatedAt: iso };
  const nextTo: ShoppingList = { ...toList, items: targetItems, updatedAt: iso };
  const lists = current.lists.map((l) => (l.id === fromListId ? nextFrom : l.id === toListId ? nextTo : l));
  const next: ShoppingListStore = { ...current, lists, updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId: fromListId, itemId });
  return { ok: true, store: next, listId: toListId, itemId: movedId, merged };
}

/**
 * Объединяет одинаковые позиции списка, в т.ч. с совместимыми единицами
 * (г/кг, мл/л): количество переводится в единицу первой строки, имя
 * нормализуется по регистру/пробелам/ё. Несовместимые единицы остаются
 * отдельными строками. Позиция checked только если куплены все строки.
 */
export function mergeCompatibleShoppingItems(listId: string, opts: ShoppingItemOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const sorted = sortShoppingItems(list.items, 'manual');
  const merged: ShoppingItem[] = [];
  let mergedCount = 0;
  for (const item of sorted) {
    const key = normalizeShoppingKey(item.name);
    const target = merged.find(
      (it) => normalizeShoppingKey(it.name) === key && areShoppingUnitsCompatible(it.unit, item.unit),
    );
    if (!target) {
      merged.push({ ...item });
      continue;
    }
    const converted = item.qty === undefined ? undefined : convertShoppingQty(item.qty, item.unit, target.unit);
    const qty = mergeQty(target.qty, converted === null ? undefined : converted);
    if (qty === undefined) delete target.qty;
    else target.qty = qty;
    if (target.price === undefined && item.price !== undefined) target.price = item.price;
    if (!target.note && item.note) target.note = item.note;
    if (item.important) target.important = true;
    if (!item.checked && target.checked) {
      target.checked = false;
      delete target.checkedAt;
    }
    target.updatedAt = iso;
    mergedCount += 1;
  }
  if (mergedCount === 0) return { ok: true, store: current, listId, removed: 0 };
  const items = merged.map((it, i) => ({ ...it, order: i }));
  const nextList: ShoppingList = { ...list, items, updatedAt: iso };
  const next: ShoppingListStore = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
  return { ok: true, store: next, listId, removed: mergedCount };
}

/* ------------------------------------------------------------------ */
/* Сводка / фильтры / группировка                                      */
/* ------------------------------------------------------------------ */

export function shoppingListSummary(list: ShoppingList | null | undefined): ShoppingSummary {
  const items = list?.items ?? [];
  let checkedCount = 0;
  let importantCount = 0;
  let pricedCount = 0;
  let totalCost = 0;
  let itemsWithQty = 0;
  const qtyByUnit: Partial<Record<ShoppingUnit, number>> = {};
  for (const item of items) {
    if (item.checked) checkedCount += 1;
    if (item.important) importantCount += 1;
    if (item.price !== undefined) {
      pricedCount += 1;
      totalCost += effectiveQty(item) * item.price;
    }
    if (item.qty !== undefined) itemsWithQty += 1;
    qtyByUnit[item.unit] = roundQty((qtyByUnit[item.unit] ?? 0) + effectiveQty(item));
  }
  const totalCount = items.length;
  const openCount = totalCount - checkedCount;
  const weightKg = roundWeight((qtyByUnit['кг'] ?? 0) + (qtyByUnit['г'] ?? 0) / 1000);
  const volumeL = roundWeight((qtyByUnit['л'] ?? 0) + (qtyByUnit['мл'] ?? 0) / 1000);
  const pieceCount = roundQty(
    (qtyByUnit['шт'] ?? 0) +
      (qtyByUnit['уп'] ?? 0) +
      (qtyByUnit['пач'] ?? 0) +
      (qtyByUnit['бут'] ?? 0) +
      (qtyByUnit['банка'] ?? 0),
  );
  return {
    totalCount,
    checkedCount,
    openCount,
    importantCount,
    progressPct: totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0,
    totalCost: roundMoney(totalCost),
    pricedCount,
    itemsWithQty,
    weightKg,
    volumeL,
    pieceCount,
    qtyByUnit,
  };
}

export function filterShoppingItems(
  items: ShoppingItem[],
  opts: { search?: string; filter?: ShoppingFilter; hideChecked?: boolean } = {},
): ShoppingItem[] {
  const query = normalizeShoppingKey(opts.search ?? '');
  const filter: ShoppingFilter = opts.filter ?? 'all';
  const hideChecked = opts.hideChecked === true;
  return items.filter((item) => {
    if (filter === 'open' && item.checked) return false;
    if (filter === 'checked' && !item.checked) return false;
    if (filter === 'important' && !item.important) return false;
    if (hideChecked && item.checked) return false;
    if (query) {
      const hay = normalizeShoppingKey(`${item.name} ${item.note ?? ''}`);
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function sortShoppingItems(items: ShoppingItem[], sort: ShoppingSort = 'manual'): ShoppingItem[] {
  const arr = [...items];
  if (sort === 'name') {
    arr.sort((a, b) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' }));
  } else if (sort === 'created') {
    arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || (a.order ?? 0) - (b.order ?? 0));
  } else {
    arr.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  return arr;
}

export function groupShoppingItems(
  list: ShoppingList | null | undefined,
  opts: ShoppingGroupOptions = {},
): ShoppingCategoryGroup[] {
  const filtered = filterShoppingItems(list?.items ?? [], opts);
  const sorted = sortShoppingItems(filtered, opts.sort ?? 'manual');
  const groups: ShoppingCategoryGroup[] = [];
  for (const category of SHOPPING_CATEGORIES) {
    const items = sorted.filter((it) => it.category === category);
    if (items.length === 0) continue;
    groups.push({
      category,
      label: SHOPPING_CATEGORY_LABELS[category],
      icon: SHOPPING_CATEGORY_ICONS[category],
      items,
      totalCount: items.length,
      checkedCount: items.filter((i) => i.checked).length,
      openCount: items.filter((i) => !i.checked).length,
      totalCost: itemsCost(items),
    });
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Шаблоны                                                             */
/* ------------------------------------------------------------------ */

export function getShoppingTemplates(store?: ShoppingListStore | null): ShoppingTemplate[] {
  const source = store ?? readShoppingStore();
  return [
    ...getBuiltInShoppingTemplates(),
    ...source.templates.map((t) => ({ ...t, items: t.items.map((i) => ({ ...i })) })),
  ];
}

export interface ShoppingTemplateOptions {
  storage?: Storage | null;
  now?: number;
  id?: string;
  uncheckedOnly?: boolean;
}

export function saveShoppingTemplateFromList(
  listId: string,
  name: string,
  opts: ShoppingTemplateOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const clean = strictName(name, SHOPPING_TEMPLATE_NAME_MAX);
  if (!clean) return fail(current, 'name');
  const key = normalizeShoppingKey(clean);
  const nameTaken =
    SHOPPING_BUILTIN_TEMPLATES.some((t) => normalizeShoppingKey(t.name) === key) ||
    current.templates.some((t) => normalizeShoppingKey(t.name) === key);
  if (nameTaken) return fail(current, 'duplicate');
  if (current.templates.length >= SHOPPING_TEMPLATES_MAX) return fail(current, 'limit');

  const source = opts.uncheckedOnly === false ? list.items : list.items.filter((it) => !it.checked);
  if (source.length === 0) return fail(current, 'empty');
  const items: ShoppingTemplateItem[] = source.slice(0, SHOPPING_ITEMS_MAX).map((it) => ({
    name: it.name,
    ...(it.qty === undefined ? {} : { qty: it.qty }),
    unit: it.unit,
    category: it.category,
    ...(it.important ? { important: true } : {}),
    ...(it.note ? { note: it.note } : {}),
    ...(it.price === undefined ? {} : { price: it.price }),
  }));

  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const usedIds = new Set<string>([...BUILTIN_TEMPLATE_IDS, ...current.templates.map((t) => t.id)]);
  let id: string;
  if (opts.id !== undefined) {
    const cleanId = cleanText(opts.id, 80);
    if (!cleanId) return fail(current, 'invalid');
    if (usedIds.has(cleanId)) return fail(current, 'duplicate');
    id = cleanId;
  } else {
    id = makeId('tpl', nowMs, usedIds);
  }
  const template: ShoppingTemplate = { id, name: clean, items, createdAt: iso, updatedAt: iso };
  const next: ShoppingListStore = {
    ...current,
    templates: [...current.templates, template],
    updatedAt: iso,
  };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, templateId: id };
}

export function renameShoppingTemplate(
  templateId: string,
  name: string,
  opts: ShoppingTemplateOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (BUILTIN_TEMPLATE_IDS.has(templateId)) return fail(current, 'builtin');
  const template = current.templates.find((t) => t.id === templateId);
  if (!template) return fail(current, 'not_found');
  const clean = strictName(name, SHOPPING_TEMPLATE_NAME_MAX);
  if (!clean) return fail(current, 'name');
  const key = normalizeShoppingKey(clean);
  const taken =
    SHOPPING_BUILTIN_TEMPLATES.some((t) => normalizeShoppingKey(t.name) === key) ||
    current.templates.some((t) => t.id !== templateId && normalizeShoppingKey(t.name) === key);
  if (taken) return fail(current, 'duplicate');
  const iso = nowIso(opts.now);
  const nextTemplate: ShoppingTemplate = { ...template, name: clean, updatedAt: iso };
  const next: ShoppingListStore = {
    ...current,
    templates: current.templates.map((t) => (t.id === templateId ? nextTemplate : t)),
    updatedAt: iso,
  };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, templateId };
}

export function deleteShoppingTemplate(templateId: string, opts: ShoppingTemplateOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (BUILTIN_TEMPLATE_IDS.has(templateId)) return fail(current, 'builtin');
  if (!current.templates.some((t) => t.id === templateId)) return fail(current, 'not_found');
  const iso = nowIso(opts.now);
  const next: ShoppingListStore = {
    ...current,
    templates: current.templates.filter((t) => t.id !== templateId),
    updatedAt: iso,
  };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, templateId };
}

export interface ApplyTemplateOptions {
  storage?: Storage | null;
  now?: number;
  mode?: 'merge' | 'replace';
  mergeQty?: boolean;
}

export function applyShoppingTemplate(
  listId: string,
  templateId: string,
  opts: ApplyTemplateOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const template =
    SHOPPING_BUILTIN_TEMPLATES.find((t) => t.id === templateId) ?? current.templates.find((t) => t.id === templateId);
  if (!template) return fail(current, 'not_found', { listId });

  const mode = opts.mode ?? 'merge';
  const mergeQtyFlag = opts.mergeQty !== false;
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const removed = mode === 'replace' ? list.items.length : 0;
  const working: ShoppingItem[] = mode === 'replace' ? [] : list.items.map((it) => ({ ...it }));
  const usedIds = new Set(working.map((it) => it.id));
  let orderCursor = nextOrder(working);
  let added = 0;
  let mergedCount = 0;
  let skipped = 0;

  for (const tpl of template.items) {
    const name = strictName(tpl.name, SHOPPING_ITEM_NAME_MAX);
    if (!name) {
      skipped += 1;
      continue;
    }
    const unit = isShoppingUnit(tpl.unit) ? tpl.unit : 'шт';
    const category = isShoppingCategory(tpl.category) ? tpl.category : autoCategorizeShoppingItem(name);
    const dup = working.find((it) => itemNameUnitKey(it.name, it.unit) === itemNameUnitKey(name, unit));
    if (dup) {
      if (!mergeQtyFlag) {
        skipped += 1;
        continue;
      }
      const nextQty = mergeQty(dup.qty, tpl.qty);
      if (nextQty === undefined) delete dup.qty;
      else dup.qty = nextQty;
      if (tpl.price !== undefined) dup.price = tpl.price;
      if (tpl.note && !dup.note) dup.note = tpl.note;
      if (tpl.important) dup.important = true;
      dup.checked = false;
      delete dup.checkedAt;
      dup.updatedAt = iso;
      mergedCount += 1;
      continue;
    }
    if (working.length >= SHOPPING_ITEMS_MAX) {
      skipped += 1;
      continue;
    }
    const id = makeId('item', nowMs + added, usedIds);
    usedIds.add(id);
    working.push({
      id,
      name,
      ...(tpl.qty === undefined ? {} : { qty: tpl.qty }),
      unit,
      category,
      checked: false,
      ...(tpl.important ? { important: true } : {}),
      ...(tpl.note ? { note: tpl.note } : {}),
      ...(tpl.price === undefined ? {} : { price: tpl.price }),
      createdAt: iso,
      updatedAt: iso,
      order: orderCursor,
    });
    orderCursor += 1;
    added += 1;
  }

  const nextList: ShoppingList = { ...list, items: working, updatedAt: iso };
  const next: ShoppingListStore = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
  return { ok: true, store: next, listId, templateId, added, mergedCount, skipped, removed };
}

/* ------------------------------------------------------------------ */
/* История: архивация и восстановление                                 */
/* ------------------------------------------------------------------ */

function snapshotItem(item: ShoppingItem): ShoppingHistoryItem {
  return {
    name: item.name,
    ...(item.qty === undefined ? {} : { qty: item.qty }),
    unit: item.unit,
    category: item.category,
    checked: item.checked,
    ...(item.important ? { important: true } : {}),
    ...(item.note ? { note: item.note } : {}),
    ...(item.price === undefined ? {} : { price: item.price }),
  };
}

function makeHistoryEntry(
  store: ShoppingListStore,
  list: ShoppingList,
  items: ShoppingItem[],
  reason: ShoppingHistoryEntry['reason'],
  iso: string,
  nowMs: number,
): ShoppingHistoryEntry {
  const usedIds = new Set(store.history.map((h) => h.id));
  return {
    id: makeId('hist', nowMs, usedIds),
    date: iso,
    listId: list.id,
    listName: list.name,
    items: items.map(snapshotItem),
    total: itemsCost(items),
    checkedCount: items.filter((i) => i.checked).length,
    totalCount: items.length,
    reason,
  };
}

/** Убрать купленные позиции и сохранить их снимок в историю. */
export function clearCheckedShoppingItems(listId: string, opts: ShoppingItemOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  const checked = list.items.filter((it) => it.checked);
  if (checked.length === 0) return fail(current, 'empty', { listId });
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const entry = makeHistoryEntry(current, list, checked, 'clear_checked', iso, nowMs);
  const history = [entry, ...current.history].slice(0, SHOPPING_HISTORY_MAX);
  const nextList: ShoppingList = {
    ...list,
    items: list.items.filter((it) => !it.checked),
    updatedAt: iso,
  };
  const next: ShoppingListStore = { ...replaceList(current, nextList), history, updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
  return {
    ok: true,
    store: next,
    listId,
    historyId: entry.id,
    removed: checked.length,
  };
}

/** Завершить список: снимок всех позиций в историю, список очищается. */
export function completeShoppingList(listId: string, opts: ShoppingItemOptions = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  if (list.items.length === 0) return fail(current, 'empty', { listId });
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const entry = makeHistoryEntry(current, list, list.items, 'complete', iso, nowMs);
  const history = [entry, ...current.history].slice(0, SHOPPING_HISTORY_MAX);
  const nextList: ShoppingList = { ...list, items: [], updatedAt: iso };
  const next: ShoppingListStore = { ...replaceList(current, nextList), history, updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
  return {
    ok: true,
    store: next,
    listId,
    historyId: entry.id,
    removed: entry.totalCount,
  };
}

export function clearShoppingHistory(opts: { storage?: Storage | null; now?: number } = {}): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (current.history.length === 0) return { ok: true, store: current };
  const iso = nowIso(opts.now);
  const next: ShoppingListStore = { ...current, history: [], updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, removed: current.history.length };
}

export function deleteShoppingHistoryEntry(
  historyId: string,
  opts: { storage?: Storage | null; now?: number } = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  if (!current.history.some((h) => h.id === historyId)) return fail(current, 'not_found');
  const iso = nowIso(opts.now);
  const next: ShoppingListStore = {
    ...current,
    history: current.history.filter((h) => h.id !== historyId),
    updatedAt: iso,
  };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, store: next, historyId };
}

export interface RestoreHistoryOptions {
  storage?: Storage | null;
  now?: number;
  targetListId?: string;
  mode?: 'replace' | 'merge';
  mergeQty?: boolean;
}

/** Восстановить список из снимка истории (позиции возвращаются неотмеченными). */
export function restoreShoppingHistoryEntry(
  historyId: string,
  opts: RestoreHistoryOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const entry = current.history.find((h) => h.id === historyId);
  if (!entry) return fail(current, 'not_found');
  const target = opts.targetListId ? findList(current, opts.targetListId) : getActiveShoppingList(current);
  if (!target) return fail(current, 'not_found');
  const mode = opts.mode ?? 'replace';
  const mergeQtyFlag = opts.mergeQty !== false;
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const removed = mode === 'replace' ? target.items.length : 0;
  const working: ShoppingItem[] = mode === 'replace' ? [] : target.items.map((it) => ({ ...it }));
  const usedIds = new Set(working.map((it) => it.id));
  let orderCursor = nextOrder(working);
  let added = 0;
  let mergedCount = 0;
  let skipped = 0;

  for (const snap of entry.items) {
    const name = strictName(snap.name, SHOPPING_ITEM_NAME_MAX);
    if (!name) {
      skipped += 1;
      continue;
    }
    const unit = isShoppingUnit(snap.unit) ? snap.unit : 'шт';
    const category = isShoppingCategory(snap.category) ? snap.category : autoCategorizeShoppingItem(name);
    const dup = working.find((it) => itemNameUnitKey(it.name, it.unit) === itemNameUnitKey(name, unit));
    if (dup) {
      if (!mergeQtyFlag) {
        skipped += 1;
        continue;
      }
      const nextQty = mergeQty(dup.qty, snap.qty);
      if (nextQty === undefined) delete dup.qty;
      else dup.qty = nextQty;
      if (snap.price !== undefined && dup.price === undefined) dup.price = snap.price;
      if (snap.note && !dup.note) dup.note = snap.note;
      if (snap.important) dup.important = true;
      dup.checked = false;
      delete dup.checkedAt;
      dup.updatedAt = iso;
      mergedCount += 1;
      continue;
    }
    if (working.length >= SHOPPING_ITEMS_MAX) {
      skipped += 1;
      continue;
    }
    const id = makeId('item', nowMs + added, usedIds);
    usedIds.add(id);
    working.push({
      id,
      name,
      ...(snap.qty === undefined ? {} : { qty: snap.qty }),
      unit,
      category,
      checked: false,
      ...(snap.important ? { important: true } : {}),
      ...(snap.note ? { note: snap.note } : {}),
      ...(snap.price === undefined ? {} : { price: snap.price }),
      createdAt: iso,
      updatedAt: iso,
      order: orderCursor,
    });
    orderCursor += 1;
    added += 1;
  }

  const nextList: ShoppingList = { ...target, items: working, updatedAt: iso };
  const next: ShoppingListStore = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId: target.id });
  return {
    ok: true,
    store: next,
    listId: target.id,
    historyId,
    added,
    mergedCount,
    skipped,
    removed,
  };
}

/* ------------------------------------------------------------------ */
/* Экспорт: текст / Markdown / CSV                                     */
/* ------------------------------------------------------------------ */

export function formatShoppingQty(qty: number): string {
  const rounded = roundQty(qty);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
}

export function formatShoppingMoney(value: number): string {
  const rounded = roundMoney(value);
  const num = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace('.', ',');
  return `${num} ₽`;
}

function itemQtyLabel(item: { qty?: number; unit: string }): string {
  return item.qty === undefined ? '' : `${formatShoppingQty(item.qty)} ${item.unit}`;
}

function itemLineTotal(item: { qty?: number; price?: number }): number | undefined {
  if (item.price === undefined) return undefined;
  return roundMoney(effectiveQty(item) * item.price);
}

interface ExportGroup {
  category: ShoppingCategory;
  items: ShoppingItem[];
}

function groupsForExport(list: ShoppingList | null | undefined, includeChecked: boolean): ExportGroup[] {
  const items = (list?.items ?? []).filter((it) => includeChecked || !it.checked);
  const groups: ExportGroup[] = [];
  for (const category of SHOPPING_CATEGORIES) {
    const categoryItems = sortShoppingItems(
      items.filter((it) => it.category === category),
      'manual',
    );
    if (categoryItems.length > 0) groups.push({ category, items: categoryItems });
  }
  return groups;
}

function exportFooterLine(
  flat: Array<{ qty?: number; checked: boolean; price?: number }>,
  locale: 'ru' | 'en',
): string {
  const total = itemsCost(flat);
  const priced = flat.filter((i) => i.price !== undefined).length;
  const checked = flat.filter((i) => i.checked).length;
  const label = locale === 'en' ? 'Total' : 'Итого';
  const checkedLabel = locale === 'en' ? 'Checked' : 'Куплено';
  const priceText = priced > 0 ? formatShoppingMoney(total) : locale === 'en' ? 'no prices' : 'цены не указаны';
  return `${label}: ${priceText} · ${checkedLabel} ${checked}/${flat.length}`;
}

export function exportShoppingListText(list: ShoppingList, opts: ShoppingExportOptions = {}): string {
  const locale = opts.locale ?? 'ru';
  const includeChecked = opts.includeChecked !== false;
  const groups = groupsForExport(list, includeChecked);
  const lines: string[] = [`🛒 ${list.name}`];
  if (groups.length === 0) {
    lines.push('', locale === 'en' ? 'The list is empty.' : 'Список пуст.');
    return lines.join('\n');
  }
  for (const group of groups) {
    const label =
      locale === 'en' ? SHOPPING_CATEGORY_LABELS_EN[group.category] : SHOPPING_CATEGORY_LABELS[group.category];
    lines.push('', `${SHOPPING_CATEGORY_ICONS[group.category]} ${label}`);
    for (const item of group.items) {
      const parts: string[] = [];
      const qtyLabel = itemQtyLabel(item);
      if (qtyLabel) parts.push(`— ${qtyLabel}`);
      const total = itemLineTotal(item);
      if (total !== undefined) parts.push(`· ${formatShoppingMoney(total)}`);
      if (item.note) parts.push(`· ${item.note}`);
      if (item.important) parts.push(locale === 'en' ? '· important' : '· важно');
      lines.push(`${item.checked ? '[x]' : '[ ]'} ${item.name}${parts.length ? ' ' + parts.join(' ') : ''}`);
    }
  }
  lines.push(
    '',
    exportFooterLine(
      groups.flatMap((g) => g.items),
      locale,
    ),
  );
  return lines.join('\n');
}

function escapeMarkdown(value: string): string {
  return value.replace(/([\\`*_\[\]])/g, '\\$1');
}

export function exportShoppingListMarkdown(list: ShoppingList, opts: ShoppingExportOptions = {}): string {
  const locale = opts.locale ?? 'ru';
  const includeChecked = opts.includeChecked !== false;
  const groups = groupsForExport(list, includeChecked);
  const lines: string[] = [`# 🛒 ${escapeMarkdown(list.name)}`];
  if (groups.length === 0) {
    lines.push('', locale === 'en' ? '_The list is empty._' : '_Список пуст._');
    return lines.join('\n');
  }
  for (const group of groups) {
    const label =
      locale === 'en' ? SHOPPING_CATEGORY_LABELS_EN[group.category] : SHOPPING_CATEGORY_LABELS[group.category];
    lines.push('', `## ${SHOPPING_CATEGORY_ICONS[group.category]} ${label}`);
    for (const item of group.items) {
      const parts: string[] = [`**${escapeMarkdown(item.name)}**`];
      const qtyLabel = itemQtyLabel(item);
      if (qtyLabel) parts.push(`— ${qtyLabel}`);
      const total = itemLineTotal(item);
      if (total !== undefined) parts.push(`· ${formatShoppingMoney(total)}`);
      if (item.note) parts.push(`· ${escapeMarkdown(item.note)}`);
      if (item.important) parts.push('· ⭐');
      lines.push(`- [${item.checked ? 'x' : ' '}] ${parts.join(' ')}`);
    }
  }
  lines.push(
    '',
    '---',
    '',
    `**${exportFooterLine(
      groups.flatMap((g) => g.items),
      locale,
    )}**`,
  );
  return lines.join('\n');
}

/** RFC 4180 escape + нейтрализация формульной инъекции (= + - @ tab CR LF → префикс «'»). */
export function csvShoppingField(value: unknown): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const guarded = /^[=+\-@\t\r\n]/.test(raw) ? `'${raw}` : raw;
  const needsQuotes =
    guarded.includes(',') || guarded.includes('"') || guarded.includes('\n') || guarded.includes('\r');
  return needsQuotes ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export function exportShoppingListCsv(list: ShoppingList, opts: ShoppingExportOptions = {}): string {
  const includeChecked = opts.includeChecked !== false;
  const groups = groupsForExport(list, includeChecked);
  const header = ['Категория', 'Название', 'Количество', 'Единица', 'Куплено', 'Важно', 'Цена', 'Заметка'];
  const rows: string[] = [header.map(csvShoppingField).join(',')];
  for (const group of groups) {
    for (const item of group.items) {
      rows.push(
        [
          SHOPPING_CATEGORY_LABELS[group.category],
          item.name,
          item.qty ?? '',
          item.unit,
          item.checked ? '1' : '0',
          item.important ? '1' : '0',
          item.price ?? '',
          item.note ?? '',
        ]
          .map(csvShoppingField)
          .join(','),
      );
    }
  }
  return rows.join('\r\n');
}

/* ------------------------------------------------------------------ */
/* JSON-экспорт/импорт списка (round-trip)                             */
/* ------------------------------------------------------------------ */

export const SHOPPING_LIST_JSON_VERSION = 1 as const;

export interface ShoppingListJsonItem {
  name: string;
  qty?: number;
  unit: ShoppingUnit;
  category: ShoppingCategory;
  checked: boolean;
  important?: boolean;
  note?: string;
  price?: number;
}

export interface ShoppingListJson {
  version: 1;
  exportedAt: string;
  list: {
    name: string;
    items: ShoppingListJsonItem[];
  };
}

export interface ParsedShoppingListJson {
  name: string;
  items: ParsedShoppingItem[];
  skipped: number;
}

export type ShoppingListJsonParseResult = { ok: true; list: ParsedShoppingListJson } | { ok: false; error: 'invalid' };

export interface ShoppingJsonExportOptions {
  includeChecked?: boolean;
  exportedAt?: string;
}

/** Экспорт списка в JSON (позиции, количество, единицы, категории, флаги). */
export function exportShoppingListJson(list: ShoppingList, opts: ShoppingJsonExportOptions = {}): string {
  const includeChecked = opts.includeChecked !== false;
  const items = sortShoppingItems(list?.items ?? [], 'manual')
    .filter((it) => includeChecked || !it.checked)
    .map<ShoppingListJsonItem>((it) => ({
      name: it.name,
      ...(it.qty === undefined ? {} : { qty: it.qty }),
      unit: it.unit,
      category: it.category,
      checked: it.checked === true,
      ...(it.important ? { important: true } : {}),
      ...(it.note ? { note: it.note } : {}),
      ...(it.price === undefined ? {} : { price: it.price }),
    }));
  const payload: ShoppingListJson = {
    version: SHOPPING_LIST_JSON_VERSION,
    exportedAt: typeof opts.exportedAt === 'string' && opts.exportedAt.trim() ? opts.exportedAt : nowIso(),
    list: { name: list?.name ?? 'Мои покупки', items },
  };
  return JSON.stringify(payload, null, 2);
}

/** Терпимый разбор JSON списка: битые позиции пропускаются со счётчиком skipped. */
export function parseShoppingListJson(raw: string): ShoppingListJsonParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(raw ?? '').trim());
  } catch {
    return { ok: false, error: 'invalid' };
  }
  if (!isObject(parsed) || parsed.version !== SHOPPING_LIST_JSON_VERSION) return { ok: false, error: 'invalid' };
  const rawList = parsed.list;
  if (!isObject(rawList) || !Array.isArray(rawList.items)) return { ok: false, error: 'invalid' };
  const name = cleanText(rawList.name, SHOPPING_LIST_NAME_MAX) || 'Импортированный список';
  const items: ParsedShoppingItem[] = [];
  let skipped = 0;
  for (const row of rawList.items) {
    if (items.length >= SHOPPING_ITEMS_MAX) {
      skipped += 1;
      continue;
    }
    if (!isObject(row)) {
      skipped += 1;
      continue;
    }
    const itemName = strictName(row.name, SHOPPING_ITEM_NAME_MAX);
    if (!itemName) {
      skipped += 1;
      continue;
    }
    const qty = normalizeQtyStored(row.qty);
    const unit = isShoppingUnit(row.unit) ? row.unit : normalizeShoppingUnit(row.unit);
    const category = isShoppingCategory(row.category) ? row.category : autoCategorizeShoppingItem(itemName);
    const price = normalizePriceStored(row.price);
    const note = typeof row.note === 'string' ? cleanText(row.note, SHOPPING_ITEM_NOTE_MAX) : '';
    items.push({
      name: itemName,
      ...(qty === undefined ? {} : { qty }),
      unit,
      category,
      ...(row.checked === true ? { checked: true } : {}),
      ...(row.important === true ? { important: true } : {}),
      ...(note ? { note } : {}),
      ...(price === undefined ? {} : { price }),
    });
  }
  return { ok: true, list: { name, items, skipped } };
}

export interface ImportShoppingJsonOptions extends ImportShoppingOptions {
  /** Переименовать целевой список в имя из JSON (если имя не занято). По умолчанию true. */
  applyName?: boolean;
}

/** Импорт JSON-списка: позиции + (опционально) имя; round-trip с exportShoppingListJson. */
export function importShoppingListJson(
  listId: string,
  raw: string,
  opts: ImportShoppingJsonOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const parsed = parseShoppingListJson(raw);
  if (!parsed.ok) return fail(current, 'invalid', { listId });
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found', { listId });
  const mode = opts.mode ?? 'replace';
  let result: ShoppingMutationResult;
  if (parsed.list.items.length === 0) {
    if (mode !== 'replace') return fail(current, 'empty', { listId, skipped: parsed.list.skipped });
    const nowMs = opts.now ?? Date.now();
    const iso = nowIso(nowMs);
    const removed = list.items.length;
    const nextList: ShoppingList = { ...list, items: [], updatedAt: iso };
    const next: ShoppingListStore = { ...replaceList(current, nextList), updatedAt: iso };
    if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
    result = { ok: true, store: next, listId, added: 0, mergedCount: 0, skipped: 0, removed };
  } else {
    result = importShoppingItems(listId, parsed.list.items, { ...opts, mode });
    if (!result.ok) return { ...result, skipped: (result.skipped ?? 0) + parsed.list.skipped };
  }
  const totalSkipped = (result.skipped ?? 0) + parsed.list.skipped;
  if (opts.applyName !== false) {
    const target = result.store.lists.find((l) => l.id === listId);
    const name = parsed.list.name;
    if (target && name && target.name !== name) {
      const key = normalizeShoppingKey(name);
      const taken = result.store.lists.some((l) => l.id !== listId && normalizeShoppingKey(l.name) === key);
      if (!taken) {
        const nowMs = opts.now ?? Date.now();
        const iso = nowIso(nowMs);
        const renamed: ShoppingList = { ...target, name, updatedAt: iso };
        const next: ShoppingListStore = { ...replaceList(result.store, renamed), updatedAt: iso };
        if (writeShoppingStoreChecked(next, opts.storage)) result = { ...result, store: next };
      }
    }
  }
  return { ...result, skipped: totalSkipped };
}

/* ------------------------------------------------------------------ */
/* Импорт позиций в список                                             */
/* ------------------------------------------------------------------ */

export interface ImportShoppingOptions {
  storage?: Storage | null;
  now?: number;
  mode?: 'merge' | 'replace';
  mergeDuplicate?: boolean;
}

export function importShoppingItems(
  listId: string,
  items: ParsedShoppingItem[],
  opts: ImportShoppingOptions = {},
): ShoppingMutationResult {
  const current = readShoppingStore(opts.storage);
  const list = findList(current, listId);
  if (!list) return fail(current, 'not_found');
  if (!Array.isArray(items) || items.length === 0) return fail(current, 'empty', { listId });

  const mode = opts.mode ?? 'merge';
  const mergeDuplicate = opts.mergeDuplicate !== false;
  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const removed = mode === 'replace' ? list.items.length : 0;
  const working: ShoppingItem[] = mode === 'replace' ? [] : list.items.map((it) => ({ ...it }));
  const usedIds = new Set(working.map((it) => it.id));
  let orderCursor = nextOrder(working);
  let added = 0;
  let mergedCount = 0;
  let skipped = 0;

  for (const raw of items.slice(0, SHOPPING_IMPORT_LINES_MAX)) {
    const name = strictName(raw?.name, SHOPPING_ITEM_NAME_MAX);
    if (!name) {
      skipped += 1;
      continue;
    }
    const unit = isShoppingUnit(raw.unit) ? raw.unit : normalizeShoppingUnit(raw.unit);
    const category = isShoppingCategory(raw.category) ? raw.category : autoCategorizeShoppingItem(name);
    const qty = normalizeQtyStored(raw.qty);
    const price = normalizePriceStored(raw.price);
    const note = typeof raw.note === 'string' ? cleanText(raw.note, SHOPPING_ITEM_NOTE_MAX) : '';
    const mergeTarget = findCompatibleMergeTarget(working, name, unit, qty);
    const dup = mergeTarget?.item;
    if (dup) {
      if (mergeDuplicate) {
        const nextQty = mergeQty(dup.qty, mergeTarget.qty);
        if (nextQty === undefined) delete dup.qty;
        else dup.qty = nextQty;
        if (price !== undefined && dup.price === undefined) dup.price = price;
        if (note && !dup.note) dup.note = note;
        if (raw.important === true) dup.important = true;
        dup.checked = false;
        delete dup.checkedAt;
        dup.updatedAt = iso;
        mergedCount += 1;
      } else {
        skipped += 1;
      }
      continue;
    }
    if (working.length >= SHOPPING_ITEMS_MAX) {
      skipped += 1;
      continue;
    }
    const id = makeId('item', nowMs + added, usedIds);
    usedIds.add(id);
    const checked = raw.checked === true;
    working.push({
      id,
      name,
      ...(qty === undefined ? {} : { qty }),
      unit,
      category,
      checked,
      ...(checked ? { checkedAt: iso } : {}),
      ...(raw.important === true ? { important: true } : {}),
      ...(note ? { note } : {}),
      ...(price === undefined ? {} : { price }),
      createdAt: iso,
      updatedAt: iso,
      order: orderCursor,
    });
    orderCursor += 1;
    added += 1;
  }

  const changed = added > 0 || mergedCount > 0 || mode === 'replace';
  if (!changed) {
    return { ok: true, store: current, listId, added: 0, mergedCount: 0, skipped };
  }
  const nextList: ShoppingList = { ...list, items: working, updatedAt: iso };
  const next: ShoppingListStore = { ...replaceList(current, nextList), updatedAt: iso };
  if (!writeShoppingStoreChecked(next, opts.storage)) return fail(current, 'quota', { listId });
  return { ok: true, store: next, listId, added, mergedCount, skipped, removed };
}

export function importShoppingItemsText(
  listId: string,
  text: string,
  opts: ImportShoppingOptions = {},
): ShoppingMutationResult {
  const parsed = parseShoppingImport(text);
  const current = readShoppingStore(opts.storage);
  if (parsed.items.length === 0) {
    return fail(current, 'empty', { listId, skipped: parsed.skipped });
  }
  const result = importShoppingItems(listId, parsed.items, opts);
  return { ...result, skipped: (result.skipped ?? 0) + parsed.skipped };
}
