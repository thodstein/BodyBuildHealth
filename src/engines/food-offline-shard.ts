/**
 * food-offline-shard.ts — ленивый офлайн-шард популярных продуктов РФ.
 *
 * Вместо роста основного бандла и ручных TS-массивов шард генерируется
 * скриптом `scripts/build-food-shard.mjs` в `public/food/ru-top.json`
 * (имя, бренд, алиасы, КБЖУ на 100 г, порция, категория, источник).
 * Грузится по требованию (после первого открытия «Добавить»), кэшируется в
 * памяти/IndexedDB-совместимом localStorage (только компактный слепок) и
 * ищется тем же `searchLocalFoods`, что и основной каталог.
 */
import { searchLocalFoods } from './food-search.engine';

export interface FoodShardItem {
  id: string;
  name: string;
  brand?: string;
  aliases?: string[];
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber?: number;
  category?: string;
  servingSize?: string;
  defaultPortion?: number;
  foodState?: string;
  barcode?: string;
  source?: string;
  verified?: boolean;
  /** Лицензия источника (например, ODbL-1.0 для Open Food Facts). */
  license?: string;
}

export interface FoodOfflineLoadOptions {
  fetcher?: typeof fetch;
  url?: string;
  force?: boolean;
}

const SHARD_URL = '/food/ru-top.json';
const CACHE_KEY = 'he_food_shard_v1';
/** 2 — в шарде появились OFF-строки с лицензией/атрибуцией; старый кэш сбрасываем. */
const CACHE_VERSION = 2;

let memoryCache: FoodShardItem[] | null = null;
let inflight: Promise<FoodShardItem[]> | null = null;

function sanitize(raw: unknown): FoodShardItem[] {
  if (!Array.isArray(raw)) return [];
  const out: FoodShardItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const it = item as Record<string, unknown>;
    const name = String(it.name ?? '').trim();
    const kcal = Number(it.kcal);
    if (!name || !Number.isFinite(kcal) || kcal < 0 || kcal > 900) continue;
    // Б/Ж/У обязательны: отсутствующее значение нельзя молча превращать в 0.
    const protein = Number(it.protein);
    const fat = Number(it.fat);
    const carbs = Number(it.carbs);
    if (![protein, fat, carbs].every((n) => Number.isFinite(n) && n >= 0)) continue;
    const key = String(it.barcode || it.id || name.toLowerCase());
    if (seen.has(key)) continue;
    seen.add(key);
    const clamp = (n: number) => Math.max(0, Math.min(100, n));
    const fiber = Number(it.fiber);
    out.push({
      id: String(it.id || `shard:${key}`).slice(0, 80),
      name: name.slice(0, 120),
      ...(it.brand ? { brand: String(it.brand).slice(0, 60) } : {}),
      ...(Array.isArray(it.aliases)
        ? {
            aliases: it.aliases
              .filter((x): x is string => typeof x === 'string')
              .slice(0, 12)
              .map((x) => x.slice(0, 60)),
          }
        : {}),
      kcal: Math.round(kcal),
      protein: clamp(protein),
      fat: clamp(fat),
      carbs: clamp(carbs),
      ...(Number.isFinite(fiber) && fiber >= 0 ? { fiber: clamp(fiber) } : {}),
      ...(it.category ? { category: String(it.category).slice(0, 24) } : {}),
      ...(it.servingSize ? { servingSize: String(it.servingSize).slice(0, 48) } : {}),
      ...(Number(it.defaultPortion) > 0 ? { defaultPortion: Math.round(Number(it.defaultPortion)) } : {}),
      ...(it.foodState ? { foodState: String(it.foodState).slice(0, 16) } : {}),
      ...(it.barcode ? { barcode: String(it.barcode).replace(/\D/g, '').slice(0, 14) } : {}),
      ...(it.source ? { source: String(it.source).slice(0, 24) } : {}),
      ...(it.verified === true ? { verified: true } : {}),
      ...(it.license ? { license: String(it.license).slice(0, 24) } : {}),
    });
  }
  return out;
}

function readLocalCache(): FoodShardItem[] | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== CACHE_VERSION || !Array.isArray(parsed.items)) return null;
    return sanitize(parsed.items);
  } catch {
    return null;
  }
}

function writeLocalCache(items: FoodShardItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ v: CACHE_VERSION, items: items.slice(0, 3500) }));
  } catch {
    /* квота/приватный режим — память всё равно держит шард до перезагрузки */
  }
}

/** Сброс кэша (для тестов/обновления шарда). */
export function clearFoodOfflineShard(): void {
  memoryCache = null;
  inflight = null;
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

export function getLoadedFoodShard(): FoodShardItem[] | null {
  return memoryCache;
}

/**
 * Загрузка шарда: память → localStorage-кэш → сеть `/food/ru-top.json`.
 * Ошибка сети не бросает исключение: возвращается пустой массив, приложение
 * продолжает работать на локальных каталогах.
 */
export async function loadFoodOfflineShard(options: FoodOfflineLoadOptions = {}): Promise<FoodShardItem[]> {
  if (memoryCache && !options.force) return memoryCache;
  if (!options.force) {
    const cached = readLocalCache();
    if (cached && cached.length > 0) {
      memoryCache = cached;
      return cached;
    }
  }
  if (inflight && !options.force) return inflight;
  const fetcher = options.fetcher ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetcher) return [];
  const run = (async () => {
    try {
      const res = await fetcher(options.url || SHARD_URL, { headers: { Accept: 'application/json' } });
      if (!res || !res.ok) return [];
      const json = await res.json();
      const items = sanitize(json);
      if (items.length > 0) {
        memoryCache = items;
        writeLocalCache(items);
      }
      return items;
    } catch {
      return [];
    } finally {
      inflight = null;
    }
  })();
  inflight = run;
  return run;
}

/** Поиск по загруженному шарду (если ещё не загружен — пустой результат). */
export function searchFoodOfflineShard(query: string, limit = 16): FoodShardItem[] {
  const items = memoryCache || [];
  if (!items.length || !query || query.trim().length < 2) return [];
  return searchLocalFoods(items as any[], query, limit).map((m) => m.item as unknown as FoodShardItem);
}
