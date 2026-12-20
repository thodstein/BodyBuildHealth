/**
 * food-offline-shard.ts — ленивый офлайн-шард популярных продуктов РФ.
 *
 * Вместо роста основного бандла и ручных TS-массивов шард генерируется
 * скриптом `scripts/build-food-shard.mjs` в `public/food/ru-top.json`
 * (имя, бренд, алиасы, КБЖУ на 100 г, порция, категория, источник).
 * Грузится по требованию (после первого открытия «Добавить»), кэшируется в
 * памяти и IndexedDB (legacy-ключ localStorage только читается для миграции)
 * и ищется тем же `searchLocalFoods`, что и основной каталог.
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
/** Legacy-ключ localStorage (до перехода на IndexedDB); читается только для миграции. */
const CACHE_KEY = 'he_food_shard_v1';
const IDB_NAME = 'he_food_shard_db';
const IDB_VERSION = 1;
const IDB_STORE = 'shard';
const IDB_RECORD_KEY = 'ru-top';
/** 2 — в шарде появились OFF-строки с лицензией/атрибуцией; старый кэш сбрасываем. */
const CACHE_VERSION = 2;
const MAX_CACHE_ITEMS = 3500;
/** Верхняя правдоподобная граница порции (г); большие значения (вес упаковки) отбрасываем. */
const MAX_DEFAULT_PORTION = 2000;

interface FoodShardRecord {
  key: typeof IDB_RECORD_KEY;
  v: number;
  items: FoodShardItem[];
}

let memoryCache: FoodShardItem[] | null = null;
let inflight: Promise<FoodShardItem[]> | null = null;
let pendingIdbClear: Promise<void> | null = null;

/**
 * Строгое конечное число >= 0: null/undefined, boolean, пустые/пробельные строки,
 * объекты, массивы и нечисловые значения дают null («неизвестно», не 0).
 */
function finiteNonNeg(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

function sanitize(raw: unknown): FoodShardItem[] {
  if (!Array.isArray(raw)) return [];
  const out: FoodShardItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const it = item as Record<string, unknown>;
    const name = String(it.name ?? '').trim();
    const kcal = finiteNonNeg(it.kcal);
    if (!name || kcal == null || kcal > 900) continue;
    // Б/Ж/У обязательны: отсутствующее значение нельзя молча превращать в 0.
    const protein = finiteNonNeg(it.protein);
    const fat = finiteNonNeg(it.fat);
    const carbs = finiteNonNeg(it.carbs);
    if (protein == null || fat == null || carbs == null) continue;
    const key = String(it.barcode || it.id || name.toLowerCase());
    if (seen.has(key)) continue;
    seen.add(key);
    const clamp = (n: number) => Math.max(0, Math.min(100, n));
    const fiber = finiteNonNeg(it.fiber);
    const portion = finiteNonNeg(it.defaultPortion);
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
      ...(fiber != null ? { fiber: clamp(fiber) } : {}),
      ...(it.category ? { category: String(it.category).slice(0, 24) } : {}),
      ...(it.servingSize ? { servingSize: String(it.servingSize).slice(0, 48) } : {}),
      ...(portion != null && portion > 0 && portion <= MAX_DEFAULT_PORTION
        ? { defaultPortion: Math.round(portion) }
        : {}),
      ...(it.foodState ? { foodState: String(it.foodState).slice(0, 16) } : {}),
      ...(it.barcode ? { barcode: String(it.barcode).replace(/\D/g, '').slice(0, 14) } : {}),
      ...(it.source ? { source: String(it.source).slice(0, 24) } : {}),
      ...(it.verified === true ? { verified: true } : {}),
      ...(it.license ? { license: String(it.license).slice(0, 24) } : {}),
    });
  }
  return out;
}

function hasIdb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && !!indexedDB && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

async function waitPendingIdbClear(): Promise<void> {
  const pending = pendingIdbClear;
  if (!pending) return;
  try {
    await pending;
  } catch {
    /* best-effort */
  }
}

function openShardDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(IDB_NAME, IDB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      try {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      } catch {
        /* при ошибке транзакция апгрейда прервётся и сработает onerror */
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('idb open failed'));
  });
}

/** Чтение кэша шарда из IndexedDB; `null` — кэша нет/версия устарела/IDB недоступен. */
export async function readIdbCache(): Promise<FoodShardItem[] | null> {
  if (!hasIdb()) return null;
  await waitPendingIdbClear();
  let db: IDBDatabase | null = null;
  try {
    db = await openShardDb();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db!.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_RECORD_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('idb read failed'));
    });
    if (!record || typeof record !== 'object') return null;
    const rec = record as Partial<FoodShardRecord>;
    if (rec.v !== CACHE_VERSION || !Array.isArray(rec.items)) return null;
    return sanitize(rec.items);
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      /* ignore */
    }
  }
}

/** Запись кэша шарда в IndexedDB; `false` — IDB недоступен или запись не удалась. */
export async function writeIdbCache(items: FoodShardItem[]): Promise<boolean> {
  if (!hasIdb()) return false;
  await waitPendingIdbClear();
  let db: IDBDatabase | null = null;
  try {
    db = await openShardDb();
    const record: FoodShardRecord = {
      key: IDB_RECORD_KEY,
      v: CACHE_VERSION,
      items: items.slice(0, MAX_CACHE_ITEMS),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('idb write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('idb write aborted'));
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {
      /* ignore */
    }
  }
}

/** Удаление записи кэша из IndexedDB; `false` — IDB недоступен или удаление не удалось. */
export async function deleteIdbCache(): Promise<boolean> {
  if (!hasIdb()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openShardDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('idb delete failed'));
      tx.onabort = () => reject(tx.error ?? new Error('idb delete aborted'));
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {
      /* ignore */
    }
  }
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

function removeLocalCache(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

/** Сброс кэша (для тестов/обновления шарда). */
export function clearFoodOfflineShard(): Promise<void> {
  memoryCache = null;
  inflight = null;
  removeLocalCache();
  if (!hasIdb()) return Promise.resolve();
  const task = deleteIdbCache().then(
    () => undefined,
    () => undefined,
  );
  pendingIdbClear = task;
  void task.then(() => {
    if (pendingIdbClear === task) pendingIdbClear = null;
  });
  return task;
}

export function getLoadedFoodShard(): FoodShardItem[] | null {
  return memoryCache;
}

/**
 * Загрузка шарда: память → IndexedDB → legacy localStorage (с миграцией) → сеть `/food/ru-top.json`.
 * Ошибка сети не бросает исключение: возвращается пустой массив, приложение
 * продолжает работать на локальных каталогах.
 */
export async function loadFoodOfflineShard(options: FoodOfflineLoadOptions = {}): Promise<FoodShardItem[]> {
  if (memoryCache && !options.force) return memoryCache;
  if (inflight && !options.force) return inflight;
  const fetcher = options.fetcher ?? (typeof fetch === 'function' ? fetch : null);
  const run = (async (): Promise<FoodShardItem[]> => {
    try {
      if (!options.force) {
        await waitPendingIdbClear();
        const fromIdb = await readIdbCache();
        if (fromIdb && fromIdb.length > 0) {
          memoryCache = fromIdb;
          return fromIdb;
        }
        const legacy = readLocalCache();
        if (legacy && legacy.length > 0) {
          memoryCache = legacy;
          const migrated = await writeIdbCache(legacy);
          if (migrated) removeLocalCache();
          return legacy;
        }
      }
      if (!fetcher) return [];
      const res = await fetcher(options.url || SHARD_URL, { headers: { Accept: 'application/json' } });
      if (!res || !res.ok) return [];
      const json = await res.json();
      const items = sanitize(json);
      if (items.length > 0) {
        memoryCache = items;
        const persisted = await writeIdbCache(items);
        if (persisted) removeLocalCache();
      }
      return items;
    } catch {
      return [];
    }
  })();
  inflight = run;
  const clear = () => {
    if (inflight === run) inflight = null;
  };
  void run.then(clear, clear);
  return run;
}

/** Поиск по загруженному шарду (если ещё не загружен — пустой результат). */
export function searchFoodOfflineShard(query: string, limit = 16): FoodShardItem[] {
  const items = memoryCache || [];
  if (!items.length || !query || query.trim().length < 2) return [];
  return searchLocalFoods(items as any[], query, limit).map((m) => m.item as unknown as FoodShardItem);
}
