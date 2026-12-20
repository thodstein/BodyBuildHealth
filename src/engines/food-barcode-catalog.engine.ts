import type { OFFProduct } from './openfoodfacts.engine';
import { contributeFoodClaim, isFoodCatalogRemoteConfigured, searchFoodCatalogRemote } from './food-catalog-remote';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const TABLE = 'food_barcode_catalog';

/** Продукт общей базы: клетчатка необязательна — отсутствие не превращаем в 0. */
export type SharedBarcodeProduct = Omit<OFFProduct, 'fiber'> & { fiber?: number };

function cleanBarcode(raw: string): string {
  return (raw || '').replace(/\D/g, '').trim();
}

function finiteNonNeg(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function enabled(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON);
}

function headers(): HeadersInit {
  return { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}`, Accept: 'application/json' };
}

function mapRow(row: any): SharedBarcodeProduct | null {
  const barcode = cleanBarcode(String(row?.barcode || ''));
  const name = String(row?.name || '').trim();
  if (!barcode || !name) return null;
  const kcal = finiteNonNeg(row.kcal);
  const protein = finiteNonNeg(row.protein);
  const fat = finiteNonNeg(row.fat);
  const carbs = finiteNonNeg(row.carbs);
  // Пропуски/NaN/отрицательные значения не подменяем нулями.
  if (kcal == null || protein == null || fat == null || carbs == null) return null;
  const fiber = finiteNonNeg(row.fiber);
  return {
    id: barcode,
    barcode,
    name,
    brand: row.brand || undefined,
    kcal,
    protein,
    fat,
    carbs,
    ...(fiber != null ? { fiber } : {}),
    servingSize: row.serving_size || '100 г',
    category: row.category || 'other',
    cachedAt: Date.now(),
  };
}

export async function searchSharedBarcode(barcode: string): Promise<SharedBarcodeProduct | null> {
  const bc = cleanBarcode(barcode);
  if (!enabled() || !bc) return null;
  // Каталог 2.0: свежие вклады уходят в food-contribute и находятся через
  // food-search по точному штрихкоду. Legacy-таблица — только фолбэк.
  if (isFoodCatalogRemoteConfigured()) {
    try {
      const remote = await searchFoodCatalogRemote(bc);
      if (remote.ok && remote.items.length > 0) {
        const match = remote.items.find((item) => cleanBarcode(item.barcode || '') === bc);
        if (match) return match;
      }
    } catch {
      /* edge недоступен — падаем на legacy-таблицу ниже */
    }
  }
  try {
    const query = `${SUPABASE_URL}/rest/v1/${TABLE}?select=*&barcode=eq.${encodeURIComponent(bc)}&limit=1`;
    const res = await fetch(query, { headers: headers(), signal: AbortSignal.timeout?.(5000) });
    if (!res.ok) return null;
    const rows = await res.json();
    return mapRow(Array.isArray(rows) ? rows[0] : null);
  } catch {
    return null;
  }
}

export async function saveSharedBarcode(product: OFFProduct): Promise<boolean> {
  const barcode = cleanBarcode(product.barcode || product.id);
  if (!enabled() || !barcode || barcode.length < 8) return false;
  const name = String(product.name || '').trim();
  const kcal = finiteNonNeg(product.kcal);
  const protein = finiteNonNeg(product.protein);
  const fat = finiteNonNeg(product.fat);
  const carbs = finiteNonNeg(product.carbs);
  // Неполные КБЖУ не отправляем нулями — пусть UI сначала снимет этикетку.
  if (!name || kcal == null || protein == null || fat == null || carbs == null) return false;
  const fiber = finiteNonNeg(product.fiber);
  // Каталог 2.0: вклад идёт через валидируемую edge-функцию food-contribute
  // (EAN-контроль, диапазоны КБЖУ, Atwater, статус accepted/pending). Прямой
  // anon insert в food_barcode_catalog закрыт миграцией 20261220_food_catalog.sql.
  if (isFoodCatalogRemoteConfigured()) {
    try {
      const res = await contributeFoodClaim({
        barcode,
        name,
        brand: product.brand,
        kcal,
        protein,
        fat,
        carbs,
        ...(fiber != null ? { fiber } : {}),
        servingSize: product.servingSize || '100 г',
        category: product.category || 'other',
        source: 'label',
        sourceUrl: product.id ? `off:${product.id}` : undefined,
      });
      if (res.ok) return true;
      // Любой отказ edge (сеть/HTTP/!ok) — не теряем скан: до применения
      // миграции пишем в legacy-таблицу (после неё insert отзовётся RLS).
    } catch {
      /* edge недоступен — уходим в legacy-фолбэк ниже */
    }
  }
  // Без edge-бэкенда или при его отказе — legacy-таблица (до применения миграции).
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({
        barcode,
        name,
        brand: product.brand || null,
        kcal,
        protein,
        fat,
        carbs,
        ...(fiber != null ? { fiber } : {}),
        serving_size: product.servingSize || '100 г',
        category: product.category || 'other',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Поиск по общей базе сканирований и ручных карточек пользователей (по названию/бренду).
 * Помогает находить редкие товары из сетей РФ и маркетплейсов, добавленные другими пользователями.
 */
export async function searchSharedCatalogByName(query: string, limit = 12): Promise<SharedBarcodeProduct[]> {
  const clean = (query || '')
    .replace(/[,()*%\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!enabled() || clean.length < 3) return [];
  try {
    const pattern = `*${clean}*`;
    const orExpr = `(name.ilike.${pattern},brand.ilike.${pattern})`;
    const url = `${SUPABASE_URL}/rest/v1/${TABLE}?select=*&or=${encodeURIComponent(orExpr)}&limit=${Math.max(1, Math.min(30, limit))}`;
    const res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout?.(5000) });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map(mapRow).filter((p): p is SharedBarcodeProduct => p !== null && p.kcal > 0);
  } catch {
    return [];
  }
}
