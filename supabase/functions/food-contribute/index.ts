const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_BODY_BYTES = 16 * 1024;
const MAX_MICROS_KEYS = 40;
const MAX_ALIASES = 12;
const ALLOWED_SOURCES = new Set(['label', 'community', 'ozon_card', 'wb_card', 'card_text', 'manufacturer', 'partner']);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function cleanText(raw: unknown, max: number): { value: string | null; error?: 'invalid' | 'too_long' } {
  if (raw === undefined || raw === null) return { value: null };
  if (typeof raw !== 'string') return { value: null, error: 'invalid' };
  const text = raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length > max) return { value: null, error: 'too_long' };
  return { value: text || null };
}

function isValidEan(raw: string): boolean {
  if (![8, 12, 13, 14].includes(raw.length) || !/^\d+$/.test(raw)) return false;
  const digits = raw.split('').map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

/** Число из JSON: отсутствие → null, нечисловой тип/строка → invalid. */
function parseNumber(raw: unknown): { value: number | null; invalid?: boolean } {
  if (raw === null || raw === undefined) return { value: null };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { value: null, invalid: true };
    return { value: Math.round(raw * 10) / 10 };
  }
  if (typeof raw === 'string') {
    const text = raw.trim().replace(',', '.');
    if (!text) return { value: null };
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return { value: null, invalid: true };
    const n = Number(text);
    if (!Number.isFinite(n)) return { value: null, invalid: true };
    return { value: Math.round(n * 10) / 10 };
  }
  return { value: null, invalid: true };
}

function isSaneName(name: string): boolean {
  return name.length > 0 && name.length <= 120 && /[\p{L}\p{N}]/u.test(name);
}

function validateClaim(
  kcal: number | null,
  p: number | null,
  f: number | null,
  c: number | null,
  fiber: number | null,
) {
  const errors: string[] = [];
  if (kcal !== null && kcal < 0) errors.push('kcal_negative');
  if (kcal !== null && kcal > 900) errors.push('kcal_too_high');
  if (p !== null && p < 0) errors.push('protein_negative');
  if (p !== null && p > 100) errors.push('protein_too_high');
  if (f !== null && f < 0) errors.push('fat_negative');
  if (f !== null && f > 100) errors.push('fat_too_high');
  if (c !== null && c < 0) errors.push('carbs_negative');
  if (c !== null && c > 100) errors.push('carbs_too_high');
  if (fiber !== null && fiber < 0) errors.push('fiber_negative');
  if (fiber !== null && fiber > 100) errors.push('fiber_too_high');
  if (p !== null && f !== null && c !== null && p + f + c > 105) errors.push('macro_sum_too_high');
  const complete = kcal !== null && p !== null && f !== null && c !== null;
  const atwater = 4 * (p ?? 0) + 9 * (f ?? 0) + 4 * (c ?? 0);
  let deltaPct: number | null = null;
  let badAtwater = false;
  if (kcal !== null && p !== null && f !== null && c !== null) {
    if (atwater <= 20 && kcal <= 20) {
      deltaPct = null;
    } else if (atwater <= 0) {
      badAtwater = kcal > 20;
    } else {
      deltaPct = Math.round(((kcal - atwater) / atwater) * 1000) / 10;
      badAtwater = Math.abs(deltaPct) > 35;
    }
  }
  return { ok: errors.length === 0, errors, complete, atwater, deltaPct, badAtwater };
}

/**
 * food-contribute — валидируемый вклад КБЖУ (этикетка/сообщество/карточка).
 * Пишет через service role в food_products + food_claims; прямой anon insert
 * в food_barcode_catalog закрыт миграцией 20261220_food_catalog.sql.
 * Авто-принятие: валидный EAN + нормальное имя + все 4 макроса в диапазоне +
 * Atwater в пределах допуска; неполные/частичные данные всегда pending.
 * Антиабуз — best-effort: лимит размера тела и полей, whitelist source/per,
 * лимиты micros/aliases; source клиента не доверенный, verified всегда false.
 * Полноценные аутентификация и rate limit в этой функции не реализованы.
 */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const declaredLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ error: 'payload_too_large' }, 413);
  }
  const rawBody = await req.text().catch(() => '');
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json({ error: 'payload_too_large' }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (!isPlainObject(body)) return json({ error: 'bad_request' }, 400);

  const barcodeRaw = body.barcode;
  if (
    barcodeRaw !== undefined &&
    barcodeRaw !== null &&
    typeof barcodeRaw !== 'string' &&
    typeof barcodeRaw !== 'number'
  ) {
    return json({ error: 'invalid_barcode' }, 400);
  }
  if (typeof barcodeRaw === 'number' && (!Number.isSafeInteger(barcodeRaw) || barcodeRaw < 0)) {
    return json({ error: 'invalid_barcode' }, 400);
  }
  if (typeof barcodeRaw === 'string' && barcodeRaw.length > 32) {
    return json({ error: 'invalid_barcode' }, 400);
  }
  const barcodeDigits = String(barcodeRaw ?? '').replace(/\D/g, '');
  if (barcodeDigits.length > 14) return json({ error: 'invalid_barcode' }, 400);
  const barcode = barcodeDigits;
  if (barcode && !isValidEan(barcode)) return json({ error: 'invalid_barcode_checksum' }, 400);

  const nameParsed = cleanText(body.name, 120);
  if (nameParsed.error === 'invalid') return json({ error: 'invalid_name' }, 400);
  if (nameParsed.error === 'too_long') return json({ error: 'name_too_long' }, 400);
  const name = nameParsed.value;
  if (!name) return json({ error: 'name_required' }, 400);
  if (!isSaneName(name)) return json({ error: 'invalid_name' }, 400);

  const brandParsed = cleanText(body.brand, 60);
  if (brandParsed.error) return json({ error: 'invalid_brand' }, 400);
  const brand = brandParsed.value;

  const sourceParsed = cleanText(body.source, 24);
  if (sourceParsed.error) return json({ error: 'invalid_source' }, 400);
  const source = sourceParsed.value || 'community';
  if (!ALLOWED_SOURCES.has(source)) return json({ error: 'invalid_source' }, 400);

  const perRaw = body.per;
  if (perRaw !== undefined && perRaw !== null && typeof perRaw !== 'string') {
    return json({ error: 'invalid_per' }, 400);
  }
  const per = typeof perRaw === 'string' && perRaw.trim() ? perRaw.trim() : '100g';
  if (per !== '100g' && per !== '100ml') return json({ error: 'invalid_per' }, 400);

  let aliases: string[] = [];
  if (body.aliases !== undefined && body.aliases !== null) {
    if (!Array.isArray(body.aliases) || body.aliases.length > MAX_ALIASES) {
      return json({ error: 'invalid_aliases' }, 400);
    }
    for (const item of body.aliases) {
      if (typeof item !== 'string') return json({ error: 'invalid_aliases' }, 400);
      const parsed = cleanText(item, 36);
      if (parsed.error) return json({ error: 'invalid_aliases' }, 400);
      if (parsed.value) aliases.push(parsed.value);
    }
    aliases = Array.from(new Set(aliases));
  }

  const categoryParsed = cleanText(body.category, 24);
  if (categoryParsed.error) return json({ error: 'invalid_category' }, 400);
  const category = categoryParsed.value || 'other';

  const stateParsed = cleanText(body.state, 16);
  if (stateParsed.error) return json({ error: 'invalid_state' }, 400);
  const state = stateParsed.value;

  const servingLabelParsed = cleanText(body.servingSize, 48);
  if (servingLabelParsed.error) return json({ error: 'invalid_serving_size' }, 400);

  const sourceUrlParsed = cleanText(body.sourceUrl, 300);
  if (sourceUrlParsed.error) return json({ error: 'invalid_source_url' }, 400);
  const sourceUrl = sourceUrlParsed.value;

  const licenseParsed = cleanText(body.license, 32);
  if (licenseParsed.error) return json({ error: 'invalid_license' }, 400);
  const license = licenseParsed.value || 'own';

  const micros: Record<string, number> = {};
  if (body.micros !== undefined && body.micros !== null) {
    if (!isPlainObject(body.micros)) return json({ error: 'invalid_micros' }, 400);
    const entries = Object.entries(body.micros);
    if (entries.length > MAX_MICROS_KEYS) return json({ error: 'invalid_micros' }, 400);
    for (const [key, value] of entries) {
      if (!key || key.length > 48 || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return json({ error: 'invalid_micros' }, 400);
      }
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        return json({ error: 'invalid_micros' }, 400);
      }
      micros[key] = value;
    }
  }

  const kcalParsed = parseNumber(body.kcal);
  const proteinParsed = parseNumber(body.protein);
  const fatParsed = parseNumber(body.fat);
  const carbsParsed = parseNumber(body.carbs);
  const fiberParsed = parseNumber(body.fiber);
  const numberErrors: string[] = [];
  if (kcalParsed.invalid) numberErrors.push('kcal_invalid');
  if (proteinParsed.invalid) numberErrors.push('protein_invalid');
  if (fatParsed.invalid) numberErrors.push('fat_invalid');
  if (carbsParsed.invalid) numberErrors.push('carbs_invalid');
  if (fiberParsed.invalid) numberErrors.push('fiber_invalid');
  if (numberErrors.length) return json({ error: 'invalid_claim', details: numberErrors }, 400);

  const packParsed = parseNumber(body.packG);
  const servingParsed = parseNumber(body.servingG);
  if (packParsed.invalid || servingParsed.invalid) {
    return json({ error: 'invalid_claim', details: ['invalid_dimensions'] }, 400);
  }
  const packG = packParsed.value;
  const servingG = servingParsed.value;
  if ((packG !== null && packG < 0) || (servingG !== null && servingG < 0)) {
    return json({ error: 'invalid_claim', details: ['invalid_dimensions'] }, 400);
  }

  const kcal = kcalParsed.value;
  const protein = proteinParsed.value;
  const fat = fatParsed.value;
  const carbs = carbsParsed.value;
  const fiber = fiberParsed.value;
  const validation = validateClaim(kcal, protein, fat, carbs, fiber);
  if (!validation.ok) return json({ error: 'invalid_claim', details: validation.errors }, 400);

  const base = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!base || !serviceKey) return json({ error: 'backend_not_configured' }, 503);
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const baseSlug =
    name
      .toLowerCase()
      .replace(/[^a-zа-я0-9]+/gi, '-')
      .slice(0, 48) || 'item';
  let productId = barcode ? `p:${barcode}` : `p:n${baseSlug}`;
  const servingLabel = servingLabelParsed.value || (servingG != null && servingG > 0 ? `${servingG} г` : '100 г');
  const nameSane = isSaneName(name);
  const badAtwater = validation.badAtwater;
  const status = barcode && nameSane && validation.complete && !badAtwater ? 'accepted' : 'pending';
  const confidence = !barcode ? 50 : badAtwater || !validation.complete ? 45 : source === 'label' ? 75 : 60;

  try {
    if (barcode) {
      const existingRes = await fetch(
        `${base}/rest/v1/food_products?select=id&barcode=eq.${encodeURIComponent(barcode)}&limit=1`,
        { headers, signal: AbortSignal.timeout(6000) },
      );
      if (existingRes.ok) {
        const existing = await existingRes.json().catch(() => []);
        if (Array.isArray(existing) && typeof existing[0]?.id === 'string' && existing[0].id) {
          productId = existing[0].id;
        }
      } else {
        const txt = await existingRes.text().catch(() => '');
        console.error('[food-contribute] product lookup failed', existingRes.status, txt.slice(0, 300));
      }
    }

    const productUrl = barcode
      ? `${base}/rest/v1/food_products?on_conflict=barcode`
      : `${base}/rest/v1/food_products?on_conflict=id`;
    const productPrefer = barcode
      ? 'resolution=merge-duplicates,return=representation'
      : 'resolution=ignore-duplicates,return=representation';
    const prodRes = await fetch(productUrl, {
      method: 'POST',
      headers: { ...headers, Prefer: productPrefer },
      body: JSON.stringify([
        {
          id: productId,
          barcode: barcode || null,
          name,
          brand,
          category,
          pack_g: packG,
          serving_g: servingG,
          serving_label: servingLabel,
          state,
          aliases,
          default_portion_g: servingG,
        },
      ]),
      signal: AbortSignal.timeout(8000),
    });
    if (!prodRes.ok) {
      const txt = await prodRes.text().catch(() => '');
      console.error('[food-contribute] product write failed', prodRes.status, txt.slice(0, 300));
      return json({ error: 'product_write_failed' }, 502);
    }
    let productRow: any = null;
    try {
      const rows = await prodRes.json();
      productRow = Array.isArray(rows) ? rows[0] : rows;
    } catch {
      /* пустой ответ при ignore-duplicates — id уже известен */
    }
    if (!productRow?.id && barcode) {
      const findRes = await fetch(
        `${base}/rest/v1/food_products?select=id&barcode=eq.${encodeURIComponent(barcode)}&limit=1`,
        { headers, signal: AbortSignal.timeout(6000) },
      );
      if (findRes.ok) {
        const found = await findRes.json().catch(() => []);
        productRow = Array.isArray(found) ? found[0] : null;
      } else {
        const txt = await findRes.text().catch(() => '');
        console.error('[food-contribute] product re-read failed', findRes.status, txt.slice(0, 300));
      }
    }
    const resolvedProductId = typeof productRow?.id === 'string' && productRow.id ? productRow.id : productId;

    const claimRes = await fetch(`${base}/rest/v1/food_claims`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify([
        {
          product_id: resolvedProductId,
          per,
          kcal,
          protein,
          fat,
          carbs,
          fiber,
          micros,
          source,
          source_url: sourceUrl,
          license,
          status,
          confidence,
          verified: false,
        },
      ]),
      signal: AbortSignal.timeout(8000),
    });
    if (!claimRes.ok) {
      const txt = await claimRes.text().catch(() => '');
      console.error('[food-contribute] claim write failed', claimRes.status, txt.slice(0, 300));
      return json({ error: 'claim_write_failed' }, 502);
    }
    let claim: any = null;
    try {
      const claimRows = await claimRes.json();
      claim = Array.isArray(claimRows) ? claimRows[0] : claimRows;
    } catch {
      /* пустой ответ */
    }
    return json({
      ok: true,
      productId: resolvedProductId,
      claimId: claim?.id ?? null,
      status,
      verified: false,
      source,
      confidence,
      warnings: badAtwater ? ['atwater_mismatch'] : [],
    });
  } catch (e) {
    console.error('[food-contribute] unexpected error', e);
    return json({ error: 'upstream_unavailable' }, 502);
  }
});
