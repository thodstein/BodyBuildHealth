/**
 * food-catalog-remote.ts — клиент edge-функций каталога продуктов 2.0:
 *  - food-search: поиск по food_products/food_claims (RPC food_search);
 *  - food-contribute: валидируемый вклад КБЖУ (этикетка/сообщество/карточка);
 *  - food-card-import: разбор текста карточки Ozon/WB/сети без скрейпинга.
 *
 * Все вызовы безопасны без Supabase/сети: возвращают { ok: false } и не
 * бросают наружу. Ключи — только публичный anon из VITE_* (как у остальных
 * edge-вызовов); service role используется только внутри самих функций.
 */
import type { OFFProduct } from './openfoodfacts.engine';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export function isFoodCatalogRemoteConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON);
}

function finiteNonNeg(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export type RemoteFoodProduct = Omit<OFFProduct, 'fiber'> & {
  /** Клетчатка необязательна: отсутствие не превращаем в 0. */
  fiber?: number;
  source?: string;
  sourceUrl?: string;
  verified?: boolean;
  license?: string;
  trust?: string;
  servingG?: number;
  defaultPortion?: number;
};

export interface RemoteFoodSearchResult {
  ok: boolean;
  items: RemoteFoodProduct[];
  sources: string[];
  error?: string;
}

async function postEdge(
  fn: string,
  body: unknown,
  timeoutMs = 6000,
): Promise<{ ok: boolean; status: number; data: any }> {
  if (!isFoodCatalogRemoteConfigured()) return { ok: false, status: 0, data: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON,
        Authorization: `Bearer ${SUPABASE_ANON}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body ?? {}),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function searchFoodCatalogRemote(query: string, limit = 12): Promise<RemoteFoodSearchResult> {
  const q = String(query ?? '').trim();
  if (q.length < 2 || !isFoodCatalogRemoteConfigured()) return { ok: false, items: [], sources: [] };
  const barcode = /^\d{8,14}$/.test(q) ? q : '';
  const r = await postEdge('food-search', { query: barcode ? '' : q, barcode: barcode || undefined, limit });
  if (!r.ok || !r.data || !Array.isArray(r.data.items)) {
    return {
      ok: false,
      items: [],
      sources: [],
      error: String(r.data?.error || (r.status ? `http_${r.status}` : 'network')),
    };
  }
  const items: RemoteFoodProduct[] = [];
  for (const raw of r.data.items as any[]) {
    if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
    const kcal = finiteNonNeg(raw.kcal);
    const protein = finiteNonNeg(raw.protein);
    const fat = finiteNonNeg(raw.fat);
    const carbs = finiteNonNeg(raw.carbs);
    // Неполные/битые КБЖУ не превращаем в нули — такой товар пропускаем.
    if (kcal == null || protein == null || fat == null || carbs == null) continue;
    const fiber = finiteNonNeg(raw.fiber);
    const servingG = finiteNonNeg(raw.servingG);
    const defaultPortion = finiteNonNeg(raw.defaultPortion);
    items.push({
      id: String(raw.id || raw.barcode || raw.name),
      barcode: raw.barcode ? String(raw.barcode) : '',
      name: String(raw.name).trim(),
      brand: raw.brand ? String(raw.brand) : undefined,
      category: raw.category ? String(raw.category) : 'other',
      kcal: Math.round(kcal),
      protein,
      fat,
      carbs,
      ...(fiber != null ? { fiber } : {}),
      servingSize: raw.servingSize ? String(raw.servingSize) : '100 г',
      cachedAt: Date.now(),
      source: raw.source ? String(raw.source) : undefined,
      sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : undefined,
      verified: raw.verified === true,
      license: raw.license ? String(raw.license) : undefined,
      trust: raw.trust ? String(raw.trust) : undefined,
      ...(servingG != null && servingG > 0 ? { servingG } : {}),
      ...(defaultPortion != null && defaultPortion > 0 ? { defaultPortion } : {}),
    });
  }
  return {
    ok: true,
    items,
    sources: Array.isArray(r.data.sources) ? r.data.sources.map(String) : [],
  };
}

export interface FoodContributionInput {
  barcode?: string;
  name: string;
  brand?: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber?: number;
  servingSize?: string;
  servingG?: number;
  packG?: number;
  category?: string;
  state?: string;
  per?: '100g' | '100ml';
  micros?: Record<string, number>;
  source?: string;
  sourceUrl?: string;
  license?: string;
  aliases?: string[];
}

export interface FoodContributionResult {
  ok: boolean;
  status?: 'accepted' | 'pending';
  verified?: boolean;
  productId?: string;
  claimId?: number | null;
  warnings?: string[];
  error?: string;
}

/** Вклад КБЖУ через food-contribute: сервер проверяет EAN/Atwater и решает accepted/pending. */
export async function contributeFoodClaim(input: FoodContributionInput): Promise<FoodContributionResult> {
  if (!isFoodCatalogRemoteConfigured()) return { ok: false, error: 'not_configured' };
  const r = await postEdge('food-contribute', input);
  if (!r.ok || !r.data?.ok) {
    return {
      ok: false,
      error: String(r.data?.error || r.data?.details?.join(',') || (r.status ? `http_${r.status}` : 'network')),
      status: r.data?.status,
    };
  }
  return {
    ok: true,
    status: r.data.status === 'pending' ? 'pending' : 'accepted',
    verified: r.data.verified === true,
    productId: r.data.productId ? String(r.data.productId) : undefined,
    claimId: r.data.claimId ?? null,
    warnings: Array.isArray(r.data.warnings) ? r.data.warnings.map(String) : [],
  };
}

export interface FoodCardImportRemoteResult {
  ok: boolean;
  name?: string;
  brand?: string;
  packG?: number;
  servingG?: number;
  basis?: string;
  per100?: { kcal: number; protein: number; fat: number; carbs: number };
  fiber?: number;
  warnings?: string[];
  confidence?: number;
  source?: string;
  note?: string;
  error?: string;
}

/** Разбор текста карточки Ozon/WB/сети на сервере (без запросов к маркетплейсам). */
export async function importFoodCardRemote(text: string, source = 'card_text'): Promise<FoodCardImportRemoteResult> {
  if (!isFoodCatalogRemoteConfigured()) return { ok: false, error: 'not_configured' };
  const r = await postEdge('food-card-import', { text, source });
  const data = r.data || {};
  let per100: FoodCardImportRemoteResult['per100'];
  let per100Incomplete = false;
  if (data.per100 && typeof data.per100 === 'object') {
    const kcal = finiteNonNeg(data.per100.kcal);
    const protein = finiteNonNeg(data.per100.protein);
    const fat = finiteNonNeg(data.per100.fat);
    const carbs = finiteNonNeg(data.per100.carbs);
    if (kcal != null && protein != null && fat != null && carbs != null) {
      per100 = { kcal, protein, fat, carbs };
    } else {
      per100Incomplete = true;
    }
  } else if (r.ok && data.ok === true) {
    per100Incomplete = true;
  }
  const packG = finiteNonNeg(data.packG);
  const servingG = finiteNonNeg(data.servingG);
  const fiber = finiteNonNeg(data.fiber);
  const confidence = finiteNonNeg(data.confidence);
  const ok = r.ok && data.ok === true && !per100Incomplete;
  const error = data.error
    ? String(data.error)
    : !r.ok
      ? r.status
        ? `http_${r.status}`
        : 'network'
      : data.ok === true && per100Incomplete
        ? 'incomplete_per100'
        : undefined;
  return {
    ok,
    name: data.name ? String(data.name) : undefined,
    brand: data.brand ? String(data.brand) : undefined,
    packG: packG != null && packG > 0 ? packG : undefined,
    servingG: servingG != null && servingG > 0 ? servingG : undefined,
    basis: data.basis ? String(data.basis) : undefined,
    per100,
    fiber: fiber != null ? fiber : undefined,
    warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : [],
    confidence: confidence != null ? confidence : undefined,
    source: data.source ? String(data.source) : source,
    note: data.note ? String(data.note) : undefined,
    error,
  };
}
