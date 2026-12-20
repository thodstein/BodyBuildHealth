const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function cleanText(raw: unknown, max = 80): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Отсутствующее/нечисловое/отрицательное значение — null, не 0. */
function numOrNull(v: unknown): number | null {
  if (typeof v === 'number') {
    return Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null;
  }
  if (typeof v === 'string') {
    const text = v.trim();
    if (!text) return null;
    const n = Number(text);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
  }
  return null;
}

/**
 * food-search — единый поиск по каноническому каталогу (food_products +
 * принятые food_claims) через RPC food_search. Вызывается приложением/
 * виджетом лениво; при недоступности клиент падает на локальный каталог и
 * legacy-таблицу. Без секретов в ответе, CORS как у retail-search.
 */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* пустое тело → валидация ниже */
  }
  const query = cleanText(body?.query, 80);
  const barcode = String(body?.barcode ?? '')
    .replace(/\D/g, '')
    .slice(0, 14);
  const limit = Math.max(1, Math.min(30, Number(body?.limit) || 12));
  if (!query && barcode.length < 8) return json({ items: [], sources: [], error: 'empty_query' }, 400);

  const base = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!base || !key) return json({ items: [], sources: [], error: 'backend_not_configured' }, 503);

  try {
    const res = await fetch(`${base}/rest/v1/rpc/food_search`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ p_query: query, p_barcode: barcode || null, p_limit: limit }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      console.error('[food-search] RPC failed', res.status, txt.slice(0, 300));
      return json({ items: [], sources: [], error: 'upstream_error' }, 502);
    }
    const rows = await res.json().catch(() => []);
    const items = (Array.isArray(rows) ? rows : [])
      .filter((r: any) => r && r.id && r.name)
      .map((r: any) => ({
        id: String(r.id),
        barcode: r.barcode ? String(r.barcode) : undefined,
        name: String(r.name),
        brand: r.brand ? String(r.brand) : undefined,
        kcal: numOrNull(r.kcal),
        protein: numOrNull(r.protein),
        fat: numOrNull(r.fat),
        carbs: numOrNull(r.carbs),
        fiber: numOrNull(r.fiber),
        servingSize: r.serving_size ? String(r.serving_size) : '100 г',
        servingG: Number(r.serving_g) > 0 ? Number(r.serving_g) : undefined,
        defaultPortion: Number(r.default_portion_g) > 0 ? Number(r.default_portion_g) : undefined,
        category: r.category ? String(r.category) : undefined,
        state: r.state ? String(r.state) : undefined,
        source: r.source ? String(r.source) : 'off',
        sourceUrl: r.source_url ? String(r.source_url) : undefined,
        verified: r.verified === true,
        license: r.license ? String(r.license) : undefined,
        trust: r.trust ? String(r.trust) : 'open',
      }));
    const sources = Array.from(new Set(items.map((i: any) => i.source).filter(Boolean)));
    return json({ items, sources });
  } catch (e) {
    console.error('[food-search] request failed', e);
    return json({ items: [], sources: [], error: 'network_error' }, 502);
  }
});
