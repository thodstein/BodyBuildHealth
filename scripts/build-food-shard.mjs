#!/usr/bin/env node
/**
 * build-food-shard.mjs — генерирует компактный офлайн-шард популярных
 * продуктов РФ для ленивой загрузки в дневнике/виджете.
 *
 * Источники: FOOD_DB (базовые), RU_RETAIL_FOODS (266 SKU сетей/маркетплейсов),
 * RU_CAFE_FOODS (кафе/QSR), RU_DELI_FOODS (дели), FIBER_FOODS (клетчатка).
 * С флагом `--with-off` дополнительно подтягивает Open Food Facts (РФ,
 * nutrition-facts-completed, ODbL 1.0) — до 35 страниц по 50 товаров;
 * атрибуция обязательна: public/food/ATTRIBUTION.md.
 * Выход: public/food/ru-top.json (КБЖУ строго на 100 г/мл, как в каталоге).
 *
 * Запуск: node scripts/build-food-shard.mjs [--with-off]
 */
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const tmpEntry = path.join(tmpdir(), `he-food-shard-${process.pid}.mjs`);
const withOff = process.argv.includes('--with-off');
const SHARD_CAP = 3500;

function parseGrams(text, allowBareNumber = false) {
  const raw = String(text ?? '').trim();
  if (!raw) return undefined;
  const toGram = (n, unit) => {
    if (!Number.isFinite(n) || n <= 0) return undefined;
    const u = String(unit ?? '').toLowerCase();
    const grams = u === 'kg' || u === 'кг' || u === 'l' || u === 'л' ? n * 1000 : n;
    return grams >= 1 && grams <= 5000 ? Math.round(grams) : undefined;
  };
  // Единицу требуем явно: «1 шт»/«1 упаковка» — это штуки, а не 1 г.
  // Поддерживаем кг/г/мл/л; «1 л» и «0.5 l» — 1000/500 г (жидкости в шарде 1:1).
  const m = raw.match(/(\d+(?:[.,]\d+)?)\s*(kg|кг|g|г|ml|мл|l|л)(?![a-zа-яё])/i);
  if (m) return toGram(Number(m[1].replace(',', '.')), m[2]);
  // OFF v2 `serving_quantity` приходит числом без единицы — по контракту это граммы.
  if (allowBareNumber && /^\d+(?:[.,]\d+)?$/.test(raw)) {
    return toGram(Number(raw.replace(',', '.')), 'g');
  }
  return undefined;
}

function offRow(p) {
  const nut = p?.nutriments || {};
  const code = String(p?.code ?? '')
    .replace(/\D/g, '')
    .slice(0, 14);
  const nameRaw = String(p?.product_name_ru || p?.product_name || '').trim();
  const name = nameRaw.replace(/\s+/g, ' ').slice(0, 120);
  const brand =
    String(p?.brands || '')
      .split(',')[0]
      .trim()
      .slice(0, 60) || undefined;
  // OFF иногда кладёт в product_name штрихкод/мусор или англоязычную запись без
  // русского названия/бренда — такие строки не годятся для RU-поиска.
  if (!name || /^\d+$/.test(name) || !/[A-Za-zА-Яа-яЁё]/.test(name)) return null;
  if (!/[А-Яа-яЁё]/.test(`${name} ${brand || ''}`)) return null;
  const kcalRaw = Number(nut['energy-kcal_100g'] ?? nut['energy-kcal']);
  const protein = Number(nut.proteins_100g ?? nut.proteins);
  const fat = Number(nut.fat_100g ?? nut.fat);
  const carbs = Number(nut.carbohydrates_100g ?? nut.carbohydrates);
  const fiber = Number(nut.fiber_100g ?? nut.fiber);
  if (![kcalRaw, protein, fat, carbs].every((n) => Number.isFinite(n) && n >= 0)) return null;
  if (kcalRaw <= 0 || kcalRaw > 900 || protein > 100 || fat > 100 || carbs > 100) return null;
  if (protein + fat + carbs > 105) return null;
  // OFF `serving_quantity` — порция в граммах; правдоподобны только 1..2000 г.
  // `quantity` — вес упаковки, а не порция, поэтому его не используем.
  const servingParsed = parseGrams(p?.serving_quantity, true);
  const servingG = servingParsed != null && servingParsed >= 1 && servingParsed <= 2000 ? servingParsed : undefined;
  const lower = name.toLowerCase();
  const isLiquid = /молок|кефир|напит|сок|вода|йогурт пить|ряженка|смузи|лимонад|чай|кофе/.test(lower);
  return {
    id: `off:${
      code ||
      name
        .toLowerCase()
        .replace(/[^a-zа-я0-9]+/gi, '-')
        .slice(0, 60)
    }`,
    name,
    ...(brand ? { brand } : {}),
    aliases: [p?.product_name && p.product_name !== nameRaw ? String(p.product_name).slice(0, 60) : ''].filter(Boolean),
    kcal: Math.round(kcalRaw),
    protein: Math.round(protein * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    ...(Number.isFinite(fiber) && fiber >= 0 ? { fiber: Math.round(Math.min(100, fiber) * 10) / 10 } : {}),
    category: 'other',
    ...(servingG ? { servingSize: `${servingG} г`, defaultPortion: servingG } : {}),
    foodState: isLiquid ? 'liquid' : 'as_is',
    ...(code.length >= 8 ? { barcode: code } : {}),
    source: 'off',
    license: 'ODbL-1.0',
  };
}

async function fetchOffPage(page) {
  const url =
    `https://world.openfoodfacts.org/api/v2/search?countries_tags_en=russia` +
    `&states_tags_en=nutrition-facts-completed` +
    `&fields=code,product_name,product_name_ru,brands,nutriments,serving_quantity` +
    `&page_size=50&page=${page}`;
  const timeoutMs = Math.max(2000, Number(process.env.OFF_TIMEOUT_MS) || 20000);
  for (let attempt = 0; attempt < 2; attempt++) {
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), attempt === 0 ? timeoutMs : Math.round(timeoutMs * 1.5));
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'HealthEngine/1.0 (food-shard)' }, signal: c.signal });
      if (!r.ok) continue;
      const j = await r.json();
      if (Array.isArray(j?.products) && j.products.length > 0) return j.products;
    } catch {
      /* повтор ниже */
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

async function fetchOffRuPages(pages = 20, startPage = 1) {
  const results = [];
  const pageList = Array.from({ length: pages }, (_, i) => startPage + i);
  // OFF отдаёт страницы неравномерно (таймауты/лимиты) — умеренная параллельность
  // и повтор, чтобы не собирать шард из одной первой страницы.
  for (let i = 0; i < pageList.length; i += 2) {
    const batch = pageList.slice(i, i + 2);
    const settled = await Promise.allSettled(batch.map((page) => fetchOffPage(page)));
    for (const s of settled) if (s.status === 'fulfilled' && Array.isArray(s.value)) results.push(...s.value);
  }
  return results;
}

const entry = `
import { FOOD_DB } from ${JSON.stringify(path.join(root, 'src/core/nutrition-database.ts').replace(/\\/g, '/'))};
import { RU_RETAIL_FOODS } from ${JSON.stringify(path.join(root, 'src/data/ru-retail-foods.ts').replace(/\\/g, '/'))};
import { RU_CAFE_FOODS } from ${JSON.stringify(path.join(root, 'src/data/ru-cafe-foods.ts').replace(/\\/g, '/'))};
import { RU_DELI_FOODS } from ${JSON.stringify(path.join(root, 'src/data/ru-deli-foods.ts').replace(/\\/g, '/'))};
import { FIBER_FOODS } from ${JSON.stringify(path.join(root, 'src/data/fiber-foods.ts').replace(/\\/g, '/'))};
export const sources = { db: FOOD_DB, ruRetail: RU_RETAIL_FOODS, cafe: RU_CAFE_FOODS, deli: RU_DELI_FOODS, fiber: FIBER_FOODS };
`;

try {
  await build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: tmpEntry,
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(tmpEntry).href + `?t=${Date.now()}`);
  const { db = [], ruRetail = [], cafe = [], deli = [], fiber = [] } = mod.sources || {};
  const rows = [];
  const seen = new Set();
  const push = (food, source, priority) => {
    if (!food || typeof food.name !== 'string' || !food.name.trim()) return;
    const kcal = Number(food.kcal);
    if (!Number.isFinite(kcal) || kcal < 0 || kcal > 900) return;
    const num = (v, max = 100) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.min(max, n) : null;
    };
    const protein = num(food.protein);
    const fat = num(food.fat);
    const carbs = num(food.carbs);
    if (protein == null || fat == null || carbs == null) return;
    const barcode = String(food.barcode || '').replace(/\D/g, '');
    const key =
      barcode ||
      `${String(food.name).toLowerCase().replace(/ё/g, 'е').trim()}|${String(food.brand || '').toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const row = {
      id: String(food.id || `shard:${key}`).slice(0, 80),
      name: String(food.name).trim().slice(0, 120),
      ...(food.brand ? { brand: String(food.brand).slice(0, 60) } : {}),
      ...(Array.isArray(food.aliases) && food.aliases.length
        ? { aliases: food.aliases.filter((x) => typeof x === 'string').slice(0, 12) }
        : {}),
      kcal: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      ...(Number.isFinite(Number(food.fiber)) && Number(food.fiber) >= 0
        ? { fiber: Math.round(Number(food.fiber) * 10) / 10 }
        : {}),
      ...(food.category ? { category: String(food.category) } : {}),
      ...(food.servingSize ? { servingSize: String(food.servingSize).slice(0, 48) } : {}),
      ...(Number(food.defaultPortion) > 0 ? { defaultPortion: Math.round(Number(food.defaultPortion)) } : {}),
      ...(food.foodState ? { foodState: String(food.foodState) } : {}),
      ...(barcode ? { barcode } : {}),
      source,
      ...(source === 'db' ? { verified: true } : {}),
      ...(food.license || source === 'off' ? { license: String(food.license || 'ODbL-1.0').slice(0, 24) } : {}),
      _priority: priority,
    };
    rows.push(row);
  };
  // Приоритет: сети/маркетплейсы и кафе (брендовый РФ-слой), затем дели/клетчатка,
  // затем Open Food Facts РФ (если --with-off), затем базовая FOOD_DB.
  ruRetail.forEach((f) => push(f, 'ru_retail', 0));
  cafe.forEach((f) => push(f, 'ru_cafe', 1));
  deli.forEach((f) => push(f, 'ru_deli', 2));
  fiber.forEach((f) => push(f, 'ru_fiber', 3));
  let offCount = 0;
  let offFreshCount = 0;
  let offCarriedCount = 0;
  const outDirEarly = path.join(root, 'public', 'food');
  const outFileEarly = path.join(outDirEarly, 'ru-top.json');
  // Существующий OFF-слой (ODbL) читаем всегда: даже запуск без `--with-off`
  // (например, быстрая пересборка каталога) не должен молча удалять лицензированные
  // строки и ломать атрибуцию. Свежий запрос с `--with-off` имеет приоритет, а
  // старые OFF-строки добираются как fallback при таймаутах/503 API.
  let existingOff = [];
  try {
    if (existsSync(outFileEarly)) {
      const prev = JSON.parse(readFileSync(outFileEarly, 'utf8'));
      if (Array.isArray(prev)) existingOff = prev.filter((x) => x && x.source === 'off');
    }
  } catch {
    existingOff = [];
  }
  if (withOff) {
    const offPages = Math.max(1, Math.min(50, Number(process.env.OFF_PAGES) || 20));
    const offStart = Math.max(1, Number(process.env.OFF_START_PAGE) || 1);
    const offProducts = await fetchOffRuPages(offPages, offStart);
    for (const p of offProducts) {
      const row = offRow(p);
      if (!row) continue;
      const before = rows.length;
      push(row, 'off', 4);
      if (rows.length > before) offFreshCount += 1;
    }
    for (const old of existingOff) {
      const before = rows.length;
      push(old, 'off', 4);
      if (rows.length > before) offCarriedCount += 1;
    }
    offCount = offFreshCount + offCarriedCount;
    console.log(
      `[food-shard] OFF fetched=${offProducts.length} fresh=${offFreshCount} carried=${offCarriedCount} total=${offCount}`,
    );
  } else if (existingOff.length > 0) {
    for (const old of existingOff) {
      const before = rows.length;
      push(old, 'off', 4);
      if (rows.length > before) offCarriedCount += 1;
    }
    offCount = offCarriedCount;
    console.log(`[food-shard] OFF preserved=${offCount} (run with --with-off to refresh)`);
  }
  db.forEach((f) => push(f, 'db', 5));
  rows.sort((a, b) => a._priority - b._priority || a.name.localeCompare(b.name, 'ru'));
  const limited = rows.slice(0, SHARD_CAP).map(({ _priority, ...row }) => row);
  const outDir = path.join(root, 'public', 'food');
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'ru-top.json');
  writeFileSync(outFile, JSON.stringify(limited));
  const size = statSync(outFile).size;
  console.log(
    `[food-shard] written ${outFile}: ${limited.length} items, ${(size / 1024).toFixed(1)} KB ` +
      `(ru_retail=${ruRetail.length}, cafe=${cafe.length}, deli=${deli.length}, fiber=${fiber.length}, off=${offCount}, db=${db.length})` +
      ` cap=${SHARD_CAP}`,
  );
} finally {
  try {
    rmSync(tmpEntry, { force: true });
  } catch {
    /* ignore */
  }
}
