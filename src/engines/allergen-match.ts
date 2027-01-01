/**
 * allergen-match.ts — сопоставление аллергенов/следов Open Food Facts (ODbL)
 * с «моими аллергенами» из профиля.
 *
 * Чистые функции матчинга отделены от единственного чтения профиля
 * (`readMyAllergens`: UnifiedSettings → nutrition.foodAllergies, fallback legacy
 * `he_food_allergens`, только чтение) и от синхронизации сохранённых OFF-продуктов
 * (`syncAllergensForSavedProducts` — чистая; `runSavedOffAllergenSync` — запись в
 * `he_off_allergen_sync_v1`, исходные продукты лежат в `he_off_cache` движка OFF).
 *
 * Важно: отсутствие/мусор тегов — это 'unknown', а не «чисто»: UI не рисует ложный
 * зелёный бейдж. Данные OFF — маркировка упаковки, не медицинская оценка.
 */

import { getSettings } from './unified-profile';

/** 15 общих аллергенов: 14 из списка ЕС + гречка (популярна в РФ). */
export const COMMON_ALLERGENS = [
  'milk',
  'eggs',
  'fish',
  'shellfish',
  'tree_nuts',
  'peanuts',
  'wheat_gluten',
  'soy',
  'sesame',
  'celery',
  'mustard',
  'lupin',
  'sulphites',
  'molluscs',
  'buckwheat',
] as const;

export type CommonAllergen = (typeof COMMON_ALLERGENS)[number];

export const ALLERGEN_LABELS_RU: Record<string, string> = {
  milk: 'молоко',
  eggs: 'яйца',
  fish: 'рыба',
  shellfish: 'ракообразные',
  tree_nuts: 'орехи',
  peanuts: 'арахис',
  wheat_gluten: 'глютен',
  soy: 'соя',
  sesame: 'кунжут',
  celery: 'сельдерей',
  mustard: 'горчица',
  lupin: 'люпин',
  sulphites: 'сульфиты',
  molluscs: 'моллюски',
  buckwheat: 'гречка',
  // Небольшие распространённые пользовательские аллергены (вне 15 общих).
  kiwi: 'киви',
  strawberry: 'клубника',
  chocolate: 'шоколад',
  corn: 'кукуруза',
  garlic: 'чеснок',
  honey: 'мёд',
  cinnamon: 'корица',
  tomato: 'помидор',
};

/** Синонимы (EN/RU, бытовые и теги OFF) → канонические ключи. */
const ALLERGEN_ALIASES: Record<string, readonly string[]> = {
  milk: [
    'milk',
    'dairy',
    'lactose',
    'молоко',
    'молочка',
    'молочное',
    'молочные',
    'молочный',
    'молочных',
    'dairy products',
  ],
  eggs: ['eggs', 'egg', 'яйца', 'яйцо', 'яичные', 'яичный'],
  fish: ['fish', 'рыба', 'рыбные', 'рыбный'],
  shellfish: ['shellfish', 'crustaceans', 'crustacean', 'ракообразные', 'морепродукты', 'креветки', 'крабы', 'seafood'],
  molluscs: ['molluscs', 'mollusks', 'mollusc', 'моллюски', 'морепродукты', 'seafood'],
  tree_nuts: [
    'tree nuts',
    'nuts',
    'орехи',
    'орех',
    'almond',
    'almonds',
    'walnut',
    'walnuts',
    'cashew',
    'cashews',
    'hazelnut',
    'hazelnuts',
    'pistachio',
    'pistachios',
    'pecan',
    'pecans',
    'macadamia',
    'миндаль',
    'грецкий орех',
    'кешью',
    'фундук',
    'фисташки',
  ],
  peanuts: ['peanuts', 'peanut', 'groundnuts', 'арахис', 'земляной орех'],
  wheat_gluten: [
    'gluten',
    'wheat',
    'cereals containing gluten',
    'глютен',
    'пшеница',
    'злаки',
    'злаки содержащие глютен',
  ],
  soy: ['soy', 'soya', 'soybeans', 'soybean', 'soy beans', 'соя', 'соевые', 'соевый'],
  sesame: ['sesame', 'sesame seeds', 'кунжут', 'сезам'],
  celery: ['celery', 'сельдерей'],
  mustard: ['mustard', 'горчица'],
  lupin: ['lupin', 'lupins', 'люпин'],
  sulphites: [
    'sulphites',
    'sulfites',
    'sulphur dioxide',
    'sulfur dioxide',
    'sulphur dioxide and sulphites',
    'сульфиты',
    'диоксид серы',
  ],
  buckwheat: ['buckwheat', 'гречка', 'гречиха', 'гречневая'],
  kiwi: ['kiwi', 'киви'],
  strawberry: ['strawberry', 'strawberries', 'клубника', 'земляника'],
  chocolate: ['chocolate', 'шоколад'],
  corn: ['corn', 'maize', 'кукуруза'],
  garlic: ['garlic', 'чеснок'],
  honey: ['honey', 'мед'],
  cinnamon: ['cinnamon', 'корица'],
  tomato: ['tomato', 'помидор', 'томат'],
};

const PLACEHOLDER_TOKENS = new Set([
  'unknown',
  'none',
  'null',
  'undefined',
  'na',
  'n a',
  'other',
  'нет',
  'неизвестно',
  'без аллергенов',
]);

/** lower-case, ё→е, без языкового префикса `en:`, дефисы/подчёркивания → пробел. */
export function normalizeAllergenToken(raw: string): string {
  const lower = raw.toLowerCase().replace(/ё/g, 'е').trim();
  const withoutPrefix = lower.replace(/^[a-z]{2}:/, '');
  return withoutPrefix
    .replace(/[_\-/]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALIAS_TO_CANONICAL = new Map<string, string[]>();
for (const [canonical, aliases] of Object.entries(ALLERGEN_ALIASES)) {
  for (const alias of aliases) {
    const key = normalizeAllergenToken(alias);
    if (!key) continue;
    const prev = ALIAS_TO_CANONICAL.get(key);
    if (prev) {
      if (!prev.includes(canonical)) prev.push(canonical);
    } else {
      ALIAS_TO_CANONICAL.set(key, [canonical]);
    }
  }
}

/** Пригодное значение тега/аллергена: непустое, ≥2 символов, есть буквы, не заглушка. */
export function isUsableAllergenValue(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const norm = normalizeAllergenToken(raw);
  if (norm.length < 2) return false;
  if (!/\p{L}/u.test(norm)) return false;
  if (PLACEHOLDER_TOKENS.has(norm)) return false;
  return true;
}

/**
 * Канонические ключи значения: известный синоним → ключи из словаря
 * (например `молочка` → ['milk'], `морепродукты` → ['shellfish', 'molluscs']),
 * иначе — нормализованная строка для пользовательских аллергенов (`манго`).
 */
export function canonicalAllergenKeys(raw: unknown): string[] {
  if (!isUsableAllergenValue(raw)) return [];
  const norm = normalizeAllergenToken(raw);
  const mapped = ALIAS_TO_CANONICAL.get(norm);
  return mapped ? [...mapped] : [norm];
}

export function allergenDisplayName(key: string): string {
  return ALLERGEN_LABELS_RU[key] ?? key;
}

export type AllergenMatchStatus = 'match' | 'maybe_traces' | 'clear' | 'unknown';

export interface AllergenMatchResult {
  status: AllergenMatchStatus;
  /** Канонические ключи совпавших аллергенов (продукт), в порядке тегов. */
  matched: string[];
  /** Фраза-подсказка для UI/aria-label. */
  reason: string;
}

export interface AllergenSource {
  allergens?: readonly unknown[] | null;
  traces?: readonly unknown[] | null;
}

function collectKeys(rawTags: readonly unknown[] | null | undefined): string[] {
  if (!Array.isArray(rawTags)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawTags) {
    for (const key of canonicalAllergenKeys(raw)) {
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function collectUserKeys(myAllergens: readonly unknown[] | null | undefined): Set<string> {
  const keys = new Set<string>();
  if (!Array.isArray(myAllergens)) return keys;
  for (const raw of myAllergens) {
    for (const key of canonicalAllergenKeys(raw)) keys.add(key);
  }
  return keys;
}

/**
 * Пересечение allergens/traces паспорта OFF с «моими аллергенами».
 * Пустые/мусорные теги или пустой список пользователя → 'unknown' (не 'clear').
 * Прямое совпадение allergens важнее следов; следы → 'maybe_traces'.
 */
export function matchAllergens(
  product: AllergenSource | null | undefined,
  myAllergens: readonly unknown[] | null | undefined,
): AllergenMatchResult {
  const userKeys = collectUserKeys(myAllergens);
  if (userKeys.size === 0) {
    return {
      status: 'unknown',
      matched: [],
      reason: 'В профиле не указаны аллергены — проверьте состав на упаковке.',
    };
  }
  const allergenKeys = collectKeys(product?.allergens);
  const traceKeys = collectKeys(product?.traces);
  if (allergenKeys.length === 0 && traceKeys.length === 0) {
    return {
      status: 'unknown',
      matched: [],
      reason: 'В Open Food Facts нет аллергенов и следов — проверьте состав на упаковке.',
    };
  }
  const direct = allergenKeys.filter((key) => userKeys.has(key));
  if (direct.length > 0) {
    const labels = direct.map(allergenDisplayName).join(', ');
    return {
      status: 'match',
      matched: direct,
      reason: `Совпадение с вашими аллергенами: ${labels}. Проверьте упаковку.`,
    };
  }
  const traces = traceKeys.filter((key) => userKeys.has(key));
  if (traces.length > 0) {
    const labels = traces.map(allergenDisplayName).join(', ');
    return {
      status: 'maybe_traces',
      matched: traces,
      reason: `Возможные следы ваших аллергенов: ${labels}. Нужна проверка упаковки.`,
    };
  }
  return {
    status: 'clear',
    matched: [],
    reason: 'Среди ваших аллергенов совпадений не указано — при аллергии всё равно сверьтесь с упаковкой.',
  };
}

/** Legacy-ключ планировщика питания (в unified-profile мигрирует в nutrition.foodAllergies). */
export const LEGACY_ALLERGENS_KEY = 'he_food_allergens';

function cleanStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const value = item.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

/**
 * «Мои аллергены» из унифицированного профиля (`nutrition.foodAllergies`),
 * fallback — legacy `he_food_allergens`. Только чтение.
 */
export function readMyAllergens(): string[] {
  let fromProfile: string[] = [];
  try {
    const settings = getSettings();
    fromProfile = cleanStringList(settings?.nutrition?.foodAllergies);
  } catch {
    fromProfile = [];
  }
  if (fromProfile.length > 0) return fromProfile;
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LEGACY_ALLERGENS_KEY);
    if (!raw) return [];
    return cleanStringList(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** Ключ сохранённых/кэшированных продуктов OFF (`openfoodfacts.engine.ts`). */
export const OFF_CACHE_STORAGE_KEY = 'he_off_cache';
/** Результат «Sync Allergens» — отдельный безопасный ключ, кэш продуктов не мутируем. */
export const ALLERGEN_SYNC_STORAGE_KEY = 'he_off_allergen_sync_v1';

export interface AllergenSyncProduct extends AllergenSource {
  barcode?: string;
  id?: string;
}

export interface AllergenSyncEntry {
  status: AllergenMatchStatus;
  matched: string[];
}

export interface AllergenSyncState {
  version: 1;
  savedAt: number;
  allergens: string[];
  items: Record<string, AllergenSyncEntry>;
}

export interface AllergenSyncSummary {
  total: number;
  matched: number;
  maybeTraces: number;
  clear: number;
  unknown: number;
  savedAt: number;
}

/**
 * Чистая функция «Sync Allergens»: список сохранённых OFF-продуктов (с паспортами
 * allergens/traces) × мои аллергены → карта `barcode/id → { status, matched }`.
 */
export function syncAllergensForSavedProducts(
  products: readonly AllergenSyncProduct[] | null | undefined,
  myAllergens: readonly unknown[] | null | undefined,
): Record<string, AllergenSyncEntry> {
  const out: Record<string, AllergenSyncEntry> = {};
  if (!Array.isArray(products)) return out;
  for (const product of products) {
    if (!product || typeof product !== 'object') continue;
    const key = String(product.barcode || product.id || '').trim();
    if (!key) continue;
    const result = matchAllergens(product, myAllergens);
    out[key] = { status: result.status, matched: result.matched };
  }
  return out;
}

/** Сохранённые OFF-продукты из существующего ключа `he_off_cache` (только чтение). */
export function readSavedOffProducts(): AllergenSyncProduct[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(OFF_CACHE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const out: AllergenSyncProduct[] = [];
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const src = value as Record<string, unknown>;
      out.push({
        barcode: typeof src.barcode === 'string' && src.barcode ? src.barcode : key,
        id: typeof src.id === 'string' ? src.id : undefined,
        allergens: Array.isArray(src.allergens) ? (src.allergens as unknown[]) : undefined,
        traces: Array.isArray(src.traces) ? (src.traces as unknown[]) : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function readAllergenSyncState(): AllergenSyncState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ALLERGEN_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const src = parsed as Record<string, unknown>;
    const itemsRaw = src.items;
    if (!itemsRaw || typeof itemsRaw !== 'object' || Array.isArray(itemsRaw)) return null;
    const items: Record<string, AllergenSyncEntry> = {};
    for (const [key, value] of Object.entries(itemsRaw as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const v = value as Record<string, unknown>;
      const status = v.status;
      if (status !== 'match' && status !== 'maybe_traces' && status !== 'clear' && status !== 'unknown') continue;
      const matched = Array.isArray(v.matched) ? v.matched.filter((x): x is string => typeof x === 'string') : [];
      items[key] = { status, matched };
    }
    return {
      version: 1,
      savedAt: typeof src.savedAt === 'number' && Number.isFinite(src.savedAt) ? src.savedAt : 0,
      allergens: cleanStringList(src.allergens),
      items,
    };
  } catch {
    return null;
  }
}

/**
 * «Sync Allergens» по кнопке: читает сохранённые OFF-продукты из `he_off_cache`,
 * матчит с моими аллергенами и пишет результат в `he_off_allergen_sync_v1`.
 */
export function runSavedOffAllergenSync(myAllergens: readonly unknown[] | null | undefined): AllergenSyncSummary {
  const products = readSavedOffProducts();
  const items = syncAllergensForSavedProducts(products, myAllergens);
  const savedAt = Date.now();
  const state: AllergenSyncState = {
    version: 1,
    savedAt,
    allergens: cleanStringList(myAllergens),
    items,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ALLERGEN_SYNC_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    /* localStorage недоступен/переполнен — возвращаем посчитанную сводку */
  }
  let matched = 0;
  let maybeTraces = 0;
  let clear = 0;
  let unknown = 0;
  for (const entry of Object.values(items)) {
    if (entry.status === 'match') matched += 1;
    else if (entry.status === 'maybe_traces') maybeTraces += 1;
    else if (entry.status === 'clear') clear += 1;
    else unknown += 1;
  }
  return { total: Object.keys(items).length, matched, maybeTraces, clear, unknown, savedAt };
}
