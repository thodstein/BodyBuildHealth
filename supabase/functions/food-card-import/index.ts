const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TEXT_LENGTH = 8000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function toNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number.parseFloat(raw.replace(',', '.').replace(/\s+/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1] != null) return m[1];
  }
  return undefined;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * food-card-import — детерминированный разбор ТЕКСТА карточки Ozon/WB/сети
 * (или этикетки), который пользователь вставил/распознал сам. Сервер не
 * ходит на маркетплейсы и не обходит защиту: только извлечение КБЖУ из
 * переданного текста, конвертация «на порцию N г» → «на 100 г», проверки
 * диапазонов и Atwater. UI показывает черновик и просит подтверждение.
 */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const declaredLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'payload_too_large', warnings: [] }, 413);
  }
  const rawBody = await req.text().catch(() => '');
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'payload_too_large', warnings: [] }, 413);
  }
  let body: any = {};
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, error: 'bad_request', warnings: [] }, 400);
  }
  if (body.text !== undefined && body.text !== null && typeof body.text !== 'string') {
    return json({ ok: false, error: 'invalid_text', warnings: [] }, 400);
  }

  const text = String(body?.text ?? '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
  const source = (typeof body?.source === 'string' ? body.source.trim().slice(0, 24) : '') || 'card_text';
  if (!text) return json({ ok: false, error: 'empty_text', warnings: ['пустой текст'] }, 400);
  if (text.length > MAX_TEXT_LENGTH)
    return json({ ok: false, error: 'text_too_long', warnings: [`текст > ${MAX_TEXT_LENGTH} символов`] }, 400);

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const nutritionRe = /пищевая\s+ценност|энергетическ|калорийност|белк|жир|углевод/i;
  const nameLine = lines.find((l) => !nutritionRe.test(l) && !/состав|масса|вес|срок|хранен|изготов/i.test(l)) || '';
  let name =
    nameLine
      .replace(/^(название|товар|продукт)\s*[:\-]\s*/i, '')
      .trim()
      .slice(0, 120) || 'Товар с карточки';
  const brand = firstMatch(text, [/(?:бренд|марка|производитель|торговая\s+марка)\s*[:\-]\s*([^\n,;]{2,60})/i])?.trim();
  const packRaw = firstMatch(text, [
    /(?:масса\s+нетто|масса|вес|нетто)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(?:г|гр|g|кг|kg)/i,
  ]);
  let packG: number | undefined;
  if (packRaw) {
    const n = toNum(packRaw);
    const isKg = /(?:кг|kg)/i.test(text.match(/(?:масса\s+нетто|масса|вес|нетто)[^\n]{0,20}(?:кг|kg)/i)?.[0] || '');
    if (n != null) packG = Math.round(isKg ? n * 1000 : n);
  }
  const servingMatch =
    text.match(
      /(?:на\s+порцию|в\s+1\s*порции|1\s*порция|порция)\s*[^\d\n]{0,15}(\d+(?:[.,]\d+)?)\s*(?:г|гр|g|мл|ml)/i,
    ) || text.match(/\((\d+(?:[.,]\d+)?)\s*(?:г|гр|g|мл|ml)\)\s*[:,-]?\s*(?:белк|жир|углевод|ккал|энерг)/i);
  const servingRaw = servingMatch ? toNum(servingMatch[1]) : null;
  const servingG = servingRaw != null && servingRaw > 0 ? servingRaw : undefined;
  const has100 = /(?:на\s+100\s*(?:г|гр|g|мл|ml))|(?:100\s*г\s*[:,-])/i.test(text);
  const blockIdx = text.search(/пищевая\s+ценност|энергетическ[а-я]*\s+ценност|калорийност/i);
  const scope = blockIdx >= 0 ? text.slice(blockIdx, Math.min(text.length, blockIdx + 500)) : text;

  const kcalRaw = firstMatch(scope, [
    /(?:энергетическ[а-я]*\s+ценност[а-я]*|калорийност[а-я]*)[^\d]{0,40}(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal)/i,
  ]);
  const protein = toNum(firstMatch(scope, [/белк[а-я]*[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i]));
  const fat = toNum(
    firstMatch(scope, [/жиры[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i, /жир(?!ност)[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i]),
  );
  const carbs = toNum(firstMatch(scope, [/углевод[а-я]*[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i]));
  const fiber = toNum(firstMatch(scope, [/клетчатк[а-я]*[^\d]{0,20}(\d+(?:[.,]\d+)?)\s*г?/i]));
  const kcalRawNum = toNum(kcalRaw);
  const warnings: string[] = [];
  const basis = servingG && !has100 ? 'serving' : has100 ? '100g' : servingG ? 'serving' : 'unknown';
  const factor = basis === 'serving' && servingG ? 100 / servingG : 1;
  const per100: {
    kcal: number | null;
    protein: number | null;
    fat: number | null;
    carbs: number | null;
  } = {
    kcal: kcalRawNum == null ? null : Math.round(kcalRawNum * factor),
    protein: protein == null ? null : round1(protein * factor),
    fat: fat == null ? null : round1(fat * factor),
    carbs: carbs == null ? null : round1(carbs * factor),
  };
  if (basis === 'serving' && servingG) warnings.push(`Значения были на порцию ${servingG} г — пересчитано на 100 г`);
  // Калорийность не выдумываем из БЖУ: отсутствующая ккал = null и ok=false,
  // иначе неполная карточка выглядела бы проверенной (как в локальном парсере).
  if (per100.kcal == null) warnings.push('Калорийность не указана — значение не рассчитано по БЖУ');
  const found = [kcalRawNum, protein, fat, carbs].filter((v) => v != null).length;
  if (found === 0) warnings.push('Не найдено ни одного значения КБЖУ');
  const errors: string[] = [];
  if (per100.kcal != null && per100.kcal > 900) errors.push('kcal > 900');
  if (
    (per100.protein != null && per100.protein > 100) ||
    (per100.fat != null && per100.fat > 100) ||
    (per100.carbs != null && per100.carbs > 100)
  ) {
    errors.push('macro > 100');
  }
  if (per100.protein != null && per100.fat != null && per100.carbs != null) {
    if (per100.protein + per100.fat + per100.carbs > 105) {
      warnings.push('сумма Б+Ж+У > 105 г на 100 г — проверьте базис');
    }
  }
  const pKcal = per100.kcal;
  const pProtein = per100.protein;
  const pFat = per100.fat;
  const pCarbs = per100.carbs;
  const complete = pKcal !== null && pProtein !== null && pFat !== null && pCarbs !== null;
  if (pKcal !== null && pProtein !== null && pFat !== null && pCarbs !== null) {
    const atwater = 4 * pProtein + 9 * pFat + 4 * pCarbs;
    if (atwater > 20) {
      const delta = Math.round(((pKcal - atwater) / atwater) * 1000) / 10;
      if (Math.abs(delta) > 35) warnings.push(`Atwater: ${pKcal} ккал vs ${Math.round(atwater)} по БЖУ (${delta}%)`);
    }
  }
  const ok = complete && errors.length === 0;
  if (errors.length) warnings.push(...errors);
  if (!complete && found > 0) warnings.push('Найдены не все КБЖУ — черновик неполный');
  const filled = [pKcal, pProtein, pFat, pCarbs].filter((v) => v !== null).length;
  const confidence = Math.round(Math.max(0, Math.min(1, (filled / 4) * (errors.length ? 0.5 : 1))) * 100) / 100;
  return json({
    ok,
    name,
    brand: brand || undefined,
    packG,
    servingG,
    basis,
    per100,
    fiber: fiber == null ? undefined : round1(fiber * factor),
    warnings,
    confidence,
    source,
    note: 'Черновик из текста карточки; проверьте по этикетке перед сохранением в общую базу',
  });
});
