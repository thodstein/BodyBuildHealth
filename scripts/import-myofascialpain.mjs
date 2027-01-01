#!/usr/bin/env node
/**
 * import-myofascialpain.mjs — импорт данных MyofascialPain.com в наши файлы (JT W1).
 *
 * Запуск:
 *   node scripts/import-myofascialpain.mjs                 # полный импорт (JSON + медиа)
 *   node scripts/import-myofascialpain.mjs --no-media      # только JSON (без картинок/видео)
 *   node scripts/import-myofascialpain.mjs --reuse-media   # не перекачивать уже скачанные медиа
 *   node scripts/import-myofascialpain.mjs --samples       # сырые HTML/JS-сэмплы для разведки парсера
 *
 * Сеть нужна только на импорте; результат коммитится. Повторный запуск даёт те же
 * файлы (кроме дат в _meta.json / import-report.json). Источник: https://myofascialpain.com
 * (копирование разрешено решением пользователя, атрибуция в _meta и подвале).
 */
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://myofascialpain.com';
const PARSER_VERSION = 1;
const USER_AGENT = 'BodyBuildHealth-importer/1.0 (+https://github.com/thodstein/BodyBuildHealth)';
const DATA_DIR = path.join(ROOT, 'src', 'data', 'myofascial');
const PUBLIC_DIR = path.join(ROOT, 'public', 'myofascial');
const SAMPLE_DIR = path.join(ROOT, '_raw-samples');

/** Разведочные страницы для --samples (сырой HTML без парсинга). */
const SAMPLE_PATHS = [
  '/sitemaps/en.xml',
  '/en/atlas/',
  '/en/locator/',
  '/en/learn/research/',
  '/en/diagnose/',
  '/en/treat/',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBuffer(url, opts = {}) {
  const { retries = 4, timeoutMs = 60000 } = opts;
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await sleep(350 * attempt);
    }
  }
  throw lastErr;
}

const fetchText = (url, opts) => fetchBuffer(url, opts).then((b) => b.toString('utf8'));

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

/** Разбор XML-карты сайта: только <loc> (без xhtml:link alternate). */
export function parseSitemapLocs(xml) {
  const out = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
  let m;
  while ((m = re.exec(xml))) out.push(m[1].trim());
  return out;
}

function classifyUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!u.hostname.endsWith('myofascialpain.com')) return null;
  let p = u.pathname;
  if (!p.endsWith('/')) p += '/';
  if (!p.startsWith('/en/')) return null;
  const slugOf = (prefix) => {
    if (!p.startsWith(prefix)) return null;
    const rest = p.slice(prefix.length).replace(/\/$/, '');
    return rest && !rest.includes('/') ? rest : null;
  };
  const muscle = slugOf('/en/muscle/');
  if (muscle) return { kind: 'muscle', slug: muscle };
  const exercise = slugOf('/en/learn/exercises/');
  if (exercise) return { kind: 'exercise', slug: exercise };
  const research = slugOf('/en/learn/research/');
  if (research) return { kind: 'study', slug: research };
  if (p === '/en/learn/') return { kind: 'learn_index', slug: 'learn' };
  const guide = slugOf('/en/learn/');
  if (guide) return { kind: 'guide', slug: guide };
  if (p === '/en/atlas/') return { kind: 'atlas', slug: 'atlas' };
  if (p === '/en/locator/') return { kind: 'locator', slug: 'locator' };
  if (p.startsWith('/en/diagnose/'))
    return { kind: 'diagnose', slug: p.slice('/en/diagnose/'.length).replace(/\/$/, '') || 'index' };
  if (p.startsWith('/en/treat/'))
    return { kind: 'treat', slug: p.slice('/en/treat/'.length).replace(/\/$/, '') || 'index' };
  return { kind: 'other', slug: p.slice('/en/'.length).replace(/\/$/, '') };
}

async function runSamples() {
  await mkdir(SAMPLE_DIR, { recursive: true });
  const fetched = [];
  const htmlFiles = [];
  const saveText = async (url, rel) => {
    const text = await fetchText(url);
    const file = path.join(SAMPLE_DIR, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text, 'utf8');
    fetched.push({ url, rel, bytes: Buffer.byteLength(text) });
    if (rel.endsWith('.html')) htmlFiles.push({ rel, text });
    return text;
  };

  const sitemap = await saveText(`${BASE}/sitemaps/en.xml`, 'sitemaps-en.xml');
  const locs = parseSitemapLocs(sitemap);
  const byKind = new Map();
  for (const loc of locs) {
    const c = classifyUrl(loc);
    if (!c) continue;
    if (!byKind.has(c.kind)) byKind.set(c.kind, []);
    byKind.get(c.kind).push({ loc, ...c });
  }
  const counts = {};
  for (const [k, v] of byKind) counts[k] = v.length;
  await writeFile(
    path.join(SAMPLE_DIR, 'sitemap-index.json'),
    JSON.stringify({ counts, sample: Object.fromEntries([...byKind].map(([k, v]) => [k, v.slice(0, 3)])) }, null, 2),
    'utf8',
  );

  for (const p of SAMPLE_PATHS) {
    if (p === '/sitemaps/en.xml') continue;
    const rel = p === '/en/atlas/' ? 'atlas.html' : `${p.replace(/^\/en\//, '').replace(/\/$/, '')}.html`;
    await saveText(`${BASE}${p}`, rel);
  }
  for (const item of [...(byKind.get('diagnose') || []), ...(byKind.get('treat') || [])]) {
    if (item.slug === 'index') continue;
    await saveText(item.loc, `${item.kind}/${item.slug}.html`);
  }
  const pick = [
    ['muscle', (byKind.get('muscle') || []).find((x) => x.slug !== 'trapezius')],
    ['exercise', (byKind.get('exercise') || [])[0]],
    ['guide', (byKind.get('guide') || [])[0]],
    ['other', (byKind.get('other') || [])[0]],
  ];
  for (const [kind, item] of pick) {
    if (item) await saveText(item.loc, `${kind}/${item.slug}.html`);
  }
  const researchHtml = await readFile(path.join(SAMPLE_DIR, 'learn/research.html'), 'utf8').catch(() => '');
  const studyHrefs = [
    ...new Set([...researchHtml.matchAll(/href="(\/en\/learn\/research\/[a-z0-9-]+\/)"/g)].map((m) => m[1])),
  ]
    .filter((h) => h !== '/en/learn/research/')
    .slice(0, 2);
  for (const href of studyHrefs) {
    const slug = href.replace('/en/learn/research/', '').replace(/\/$/, '');
    await saveText(`${BASE}${href}`, `study/${slug}.html`);
  }
  // JS-чанки, на которые ссылаются страницы (для поиска клиентских данных локатора и фильтров).
  const assetRefs = new Set();
  for (const { text } of htmlFiles) {
    for (const m of text.matchAll(/(?:src|href)="(\/assets\/[A-Za-z0-9_.-]+\.js)"/g)) assetRefs.add(m[1]);
  }
  const assetList = [...assetRefs].slice(0, 120);
  const assetTexts = new Map();
  await mapLimit(assetList, 8, async (ref) => {
    const name = ref.replace('/assets/', '');
    const text = await saveText(`${BASE}${ref}`, `assets/${name}`);
    assetTexts.set(name, text);
  });
  // Динамические чанки: имена находятся внутри уже скачанных JS.
  const chunkNames = new Set();
  for (const text of assetTexts.values()) {
    for (const m of text.matchAll(/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.js/g)) chunkNames.add(m[0]);
  }
  for (const name of assetTexts.keys()) chunkNames.delete(name);
  const chunkList = [...chunkNames].slice(0, 600);
  await mapLimit(chunkList, 10, async (name) => {
    if (existsSync(path.join(SAMPLE_DIR, 'assets', name))) return;
    try {
      await saveText(`${BASE}/assets/${name}`, `assets/${name}`);
    } catch (e) {
      console.log('chunk failed:', name, String(e).slice(0, 80));
    }
  });
  console.log('dynamic chunks:', chunkList.length);
  assetList.push(...chunkList.map((n) => `/assets/${n}`));
  // Известные JSON-эндпоинты данных сайта (проверяем и кладём в data/).
  const dataPaths = [
    '/data/muscle-catalog/en.json',
    '/data/muscle-clinical-search/en.json',
    '/data/exercise-catalogue/en.json',
    '/data/exercises/en/active-cervical-rotation.json',
    '/data/muscles/en/trapezius.json',
    '/data/muscles/en/quadratus-lumborum.json',
    '/data/muscle-clinical/en/trapezius.json',
    '/data/worse-with/en.json',
    '/data/worse-with/trapezius.json',
  ];
  for (const p of dataPaths) {
    try {
      const text = await fetchText(`${BASE}${p}`);
      const rel = path.join('data', p.replace(/^\/data\//, ''));
      await mkdir(path.dirname(path.join(SAMPLE_DIR, rel)), { recursive: true });
      await writeFile(path.join(SAMPLE_DIR, rel), text, 'utf8');
      fetched.push({ url: `${BASE}${p}`, rel, bytes: Buffer.byteLength(text) });
      console.log('data ok:', p, text.length);
    } catch (e) {
      console.log('data miss:', p, String(e).slice(0, 60));
    }
  }

  await writeFile(path.join(SAMPLE_DIR, 'fetched.json'), JSON.stringify(fetched, null, 2), 'utf8');
  console.log(`samples: ${fetched.length} files, sitemap urls: ${locs.length}, js assets: ${assetList.length}`);
  console.log('kinds:', JSON.stringify(counts));
  console.log('studies:', studyHrefs.join(' '));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--samples')) {
    await runSamples();
    return;
  }
  console.log('Full import is implemented in the next step of JT W1.');
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
