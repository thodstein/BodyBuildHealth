import type { OFFProduct } from './openfoodfacts.engine';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const TABLE = 'food_barcode_catalog';

/**
 * Кэш и дедупликация обращений к общей базе — только в памяти сессии (не localStorage):
 * повторные одинаковые поиски/сканы не должны каждый раз ходить в Supabase.
 */
export const BARCODE_CACHE_TTL_MS = 10 * 60 * 1000;
export const BARCODE_MISS_CACHE_TTL_MS = 60 * 1000;
export const BARCODE_CACHE_MAX_ENTRIES = 200;
export const QUERY_CACHE_TTL_MS = 2 * 60 * 1000;
export const QUERY_CACHE_MAX_ENTRIES = 40;
export const SAVE_DEDUPE_WINDOW_MS = 30 * 60 * 1000;
export const SAVED_SIG_MAX_ENTRIES = 200;

const barcodeCache = new Map<string, { at: number; value: OFFProduct | null }>();
const queryCache = new Map<string, { at: number; value: OFFProduct[] }>();
const barcodeInflight = new Map<string, Promise<OFFProduct | null>>();
const queryInflight = new Map<string, Promise<OFFProduct[]>>();
const saveInflight = new Map<string, Promise<boolean>>();
const savedSig = new Map<string, { sig: string; at: number }>();

/** Сброс модульных кэшей/дедупликации — только для тестов. */
export function _resetFoodBarcodeCatalogCacheForTests(): void {
  barcodeCache.clear();
  queryCache.clear();
  barcodeInflight.clear();
  queryInflight.clear();
  saveInflight.clear();
  savedSig.clear();
}

/** Вытесняет самые старые записи Map (порядок вставки), пока размер не уложится в лимит. */
function pruneOldest<K, V>(map: Map<K, V>, maxEntries: number): void {
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * Свежесть записи кэша. Отрицательный возраст (часы откатились назад) — не свежая:
 * после отката часов кэш не должен «залипать» до возврата времени вперёд.
 */
function isFresh(at: number, ttl: number): boolean {
  const age = Date.now() - at;
  return age >= 0 && age < ttl;
}

function putBarcodeCache(key: string, entry: { at: number; value: OFFProduct | null }): void {
  if (barcodeCache.has(key)) barcodeCache.delete(key);
  barcodeCache.set(key, entry);
  pruneOldest(barcodeCache, BARCODE_CACHE_MAX_ENTRIES);
}

function cleanBarcode(raw: string): string {
  return (raw || '').replace(/\D/g, '').trim();
}

function enabled(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON);
}

function headers(): HeadersInit {
  return { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}`, Accept: 'application/json' };
}

function mapRow(row: any): OFFProduct | null {
  const barcode = cleanBarcode(String(row?.barcode || ''));
  const name = String(row?.name || '').trim();
  if (!barcode || !name) return null;
  return {
    id: barcode,
    barcode,
    name,
    brand: row.brand || undefined,
    kcal: Number(row.kcal) || 0,
    protein: Number(row.protein) || 0,
    fat: Number(row.fat) || 0,
    carbs: Number(row.carbs) || 0,
    fiber: Number(row.fiber) || 0,
    servingSize: row.serving_size || '100 г',
    category: row.category || 'other',
    cachedAt: Date.now(),
  };
}

export async function searchSharedBarcode(barcode: string): Promise<OFFProduct | null> {
  const bc = cleanBarcode(barcode);
  if (!enabled() || !bc) return null;

  const cached = barcodeCache.get(bc);
  if (cached) {
    const ttl = cached.value ? BARCODE_CACHE_TTL_MS : BARCODE_MISS_CACHE_TTL_MS;
    if (isFresh(cached.at, ttl)) {
      // Освежаем позицию в Map, чтобы вытеснялись действительно старые записи.
      barcodeCache.delete(bc);
      barcodeCache.set(bc, cached);
      return cached.value ? { ...cached.value } : null;
    }
    barcodeCache.delete(bc);
  }

  const pending = barcodeInflight.get(bc);
  if (pending) return pending;

  const task = (async (): Promise<OFFProduct | null> => {
    try {
      const query = `${SUPABASE_URL}/rest/v1/${TABLE}?select=*&barcode=eq.${encodeURIComponent(bc)}&limit=1`;
      const res = await fetch(query, { headers: headers(), signal: AbortSignal.timeout?.(5000) });
      if (!res.ok) return null;
      const rows = await res.json();
      const value = mapRow(Array.isArray(rows) ? rows[0] : null);
      putBarcodeCache(bc, { at: Date.now(), value });
      return value ? { ...value } : null;
    } catch {
      return null;
    }
  })();

  barcodeInflight.set(bc, task);
  try {
    return await task;
  } finally {
    barcodeInflight.delete(bc);
  }
}

export async function saveSharedBarcode(product: OFFProduct): Promise<boolean> {
  const barcode = cleanBarcode(product.barcode || product.id);
  if (!enabled() || !barcode || barcode.length < 8) return false;

  let body: string;
  try {
    body = JSON.stringify({
      barcode,
      name: product.name.trim(),
      brand: product.brand || null,
      kcal: Math.max(0, Number(product.kcal) || 0),
      protein: Math.max(0, Number(product.protein) || 0),
      fat: Math.max(0, Number(product.fat) || 0),
      carbs: Math.max(0, Number(product.carbs) || 0),
      fiber: Math.max(0, Number(product.fiber) || 0),
      serving_size: product.servingSize || '100 г',
      category: product.category || 'other',
    });
  } catch {
    return false;
  }

  const last = savedSig.get(barcode);
  if (last && last.sig === body && isFresh(last.at, SAVE_DEDUPE_WINDOW_MS)) {
    // Освежаем позицию в Map, чтобы вытеснялись действительно старые записи.
    savedSig.delete(barcode);
    savedSig.set(barcode, last);
    return true;
  }

  const inflightKey = `${barcode}\u0000${body}`;
  const pending = saveInflight.get(inflightKey);
  if (pending) return pending;

  const task = (async (): Promise<boolean> => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}`, {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates' },
        body,
        signal: AbortSignal.timeout?.(5000),
      });
      if (res.ok) {
        savedSig.delete(barcode);
        savedSig.set(barcode, { sig: body, at: Date.now() });
        pruneOldest(savedSig, SAVED_SIG_MAX_ENTRIES);
        // Товар только что сохранён: старый негативный кэш штрихкода и кэш поисков
        // больше не должны скрывать его от пользователя.
        barcodeCache.delete(barcode);
        queryCache.clear();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  })();

  saveInflight.set(inflightKey, task);
  try {
    return await task;
  } finally {
    saveInflight.delete(inflightKey);
  }
}

function putQueryCache(key: string, entry: { at: number; value: OFFProduct[] }): void {
  if (queryCache.has(key)) queryCache.delete(key);
  queryCache.set(key, entry);
  pruneOldest(queryCache, QUERY_CACHE_MAX_ENTRIES);
}

/**
 * Поиск по общей базе сканирований и ручных карточек пользователей (по названию/бренду).
 * Помогает находить редкие товары из сетей РФ и маркетплейсов, добавленные другими пользователями.
 */
export async function searchSharedCatalogByName(query: string, limit = 12): Promise<OFFProduct[]> {
  const clean = (query || '')
    .replace(/[,()*%\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!enabled() || clean.length < 3) return [];

  const clampedLimit = Math.max(1, Math.min(30, limit));
  const cacheKey = `${clean}\u0000${clampedLimit}`;
  const cached = queryCache.get(cacheKey);
  if (cached) {
    if (isFresh(cached.at, QUERY_CACHE_TTL_MS)) {
      // Освежаем позицию в Map, чтобы вытеснялись действительно старые записи.
      queryCache.delete(cacheKey);
      queryCache.set(cacheKey, cached);
      return cached.value.map((p) => ({ ...p }));
    }
    queryCache.delete(cacheKey);
  }

  const pending = queryInflight.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<OFFProduct[]> => {
    try {
      const pattern = `*${clean}*`;
      const orExpr = `(name.ilike.${pattern},brand.ilike.${pattern})`;
      const url = `${SUPABASE_URL}/rest/v1/${TABLE}?select=*&or=${encodeURIComponent(orExpr)}&limit=${clampedLimit}`;
      const res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout?.(5000) });
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows)) return [];
      const value = rows.map(mapRow).filter((p): p is OFFProduct => p !== null && p.kcal > 0);
      putQueryCache(cacheKey, { at: Date.now(), value });
      return value.map((p) => ({ ...p }));
    } catch {
      return [];
    }
  })();

  queryInflight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    queryInflight.delete(cacheKey);
  }
}
