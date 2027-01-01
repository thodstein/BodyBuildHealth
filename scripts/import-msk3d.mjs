#!/usr/bin/env node
/**
 * import-msk3d.mjs — импорт 3D-атласа myPhysione (JT W8b).
 *
 * Источник: https://myphysione.com/anatomy — каталог `window.AV.cat` v2 (8 регионов × 7 слоёв = 56 GLB,
 * структуры с названиями/Latin/типом) и файлы `/assets/models3d/<uri>`.
 * Атрибуция: Z-Anatomy (CC BY-SA 4.0) / BodyParts3D (CC BY 4.0); пометка источника — preview /
 * licence audit pending / no anatomical review; конечности показаны справа.
 *
 * Запуск: node scripts/import-msk3d.mjs [--reuse]
 * Результат: `src/data/msk3d/catalog.json`, `public/models/msk3d/*.glb`, `ATTRIBUTION.md`.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_URL = 'https://myphysione.com/anatomy';
const BASE_URL = 'https://myphysione.com';
const DATA_DIR = path.join(ROOT, 'src', 'data', 'msk3d');
const OUT_DIR = path.join(ROOT, 'public', 'models', 'msk3d');
const REUSE = process.argv.includes('--reuse');
const USER_AGENT = 'BodyBuildHealth-importer/1.0 (+https://github.com/thodstein/BodyBuildHealth)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBuffer(url, { retries = 4, timeoutMs = 120000 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await sleep(500 * attempt);
    }
  }
  throw lastErr;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) || 1 }, async () => {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

function extractAv(html) {
  const i = html.indexOf('window.AV=');
  if (i < 0) throw new Error('window.AV not found in anatomy page');
  const end = html.indexOf('</script>', i);
  const raw = html
    .slice(i + 'window.AV='.length, end)
    .trim()
    .replace(/;$/, '');
  // JS object literal → JSON (без eval в рантайме браузера; скрипт локальный)
  return new Function(`return (${raw});`)();
}

async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  await mkdir(OUT_DIR, { recursive: true });

  const html = (await fetchBuffer(SRC_URL)).toString('utf8');
  const av = extractAv(html);
  const cat = av.cat;
  if (!cat || !Array.isArray(cat.regions)) throw new Error('AV.cat.regions not found');
  const base = av.base || '/assets/models3d/';

  // Каталог: добавляем локальные пути и сортируем структуры по ключу.
  const structures = Object.fromEntries(
    Object.keys(cat.structures || {})
      .sort()
      .map((k) => [k, cat.structures[k]]),
  );
  const regions = cat.regions.map((r) => ({
    id: r.id,
    label: r.label,
    view: r.view,
    files: r.files.map((f) => ({
      uri: f.uri,
      layer: f.layer,
      n: f.n,
      tris: f.tris,
      path: `/models/msk3d/${f.uri}`,
    })),
  }));

  const files = regions.flatMap((r) => r.files.map((f) => ({ region: r.id, ...f })));
  let downloaded = 0;
  let bytes = 0;
  let reused = 0;
  const errors = [];
  await mapLimit(files, 5, async (f) => {
    const dest = path.join(OUT_DIR, path.basename(f.uri));
    if (REUSE && existsSync(dest)) {
      reused += 1;
      return;
    }
    try {
      const buf = await fetchBuffer(`${BASE_URL}${base}${f.uri}`);
      await writeFile(dest, buf);
      downloaded += 1;
      bytes += buf.length;
    } catch (e) {
      errors.push({ uri: f.uri, error: String(e).slice(0, 120) });
    }
  });

  const catalog = {
    source: SRC_URL,
    base: '/models/msk3d/',
    version: cat.version || 2,
    attribution: cat.attribution || '',
    licenseUrl: cat.license_url || '',
    notes: cat.notes || '',
    importedAt: new Date().toISOString(),
    regions,
    structures,
  };
  await writeFile(path.join(DATA_DIR, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

  const attributionMd = `# myPhysione 3D — атрибуция

${cat.attribution || ''}

- Лицензия: ${cat.license_url || 'https://creativecommons.org/licenses/by-sa/4.0/'}
- Источник каталога и моделей: ${SRC_URL}
- Данные: release 1.2.0 (Svitylo 3D Anatomy Atlas; Z-Anatomy models, Terminologia Anatomica 2).

${cat.notes || ''}

Файлы импортированы скриптом \`scripts/import-msk3d.mjs\` без пережатия; 8 регионов × 7 слоёв = ${files.length} GLB.
`;
  await writeFile(path.join(OUT_DIR, 'ATTRIBUTION.md'), attributionMd, 'utf8');

  const totalTris = files.reduce((n, f) => n + (f.tris || 0), 0);
  const totalN = files.reduce((n, f) => n + (f.n || 0), 0);
  console.log(
    `msk3d: regions=${regions.length} files=${files.length} structures=${Object.keys(structures).length} instances=${totalN} tris=${totalTris}`,
  );
  console.log(`downloaded=${downloaded} reused=${reused} bytes=${bytes} errors=${errors.length}`);
  if (errors.length) {
    console.log(errors.slice(0, 10));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
