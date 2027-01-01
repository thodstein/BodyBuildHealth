#!/usr/bin/env node
/**
 * import-myofascialpain.mjs — импорт данных MyofascialPain.com в наши файлы (JT W1).
 *
 * Запуск:
 *   node scripts/import-myofascialpain.mjs                 # полный импорт (JSON + медиа)
 *   node scripts/import-myofascialpain.mjs --samples       # сэмплы сырого HTML для разведки парсера (в _raw-samples/)
 *   node scripts/import-myofascialpain.mjs --no-media      # только JSON (без скачивания картинок/видео)
 *
 * Сеть нужна только на импорте; результат коммитится. Повторный запуск даёт те же
 * файлы (кроме даты в _meta.json и import-report.json). Источник: https://myofascialpain.com
 * (копирование разрешено, атрибуция в _meta и подвале).
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://myofascialpain.com';
const PARSER_VERSION = 1;
const USER_AGENT = 'BodyBuildHealth-importer/1.0 (+https://github.com/thodstein/BodyBuildHealth)';

const SAMPLE_DIR = path.join(ROOT, '_raw-samples');

/** Разведочные страницы для --samples (сырой HTML без парсинга). */
const SAMPLE_PATHS = [
  '/sitemaps/en.xml',
  '/en/atlas/',
  '/en/locator/',
  '/en/learn/research/',
  '/en/diagnose/',
  '/en/treat/',
  '/en/muscle/trapezius/',
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url, opts = {}) {
  const { retries = 4, timeoutMs = 60000 } = opts;
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await sleep(400 * attempt);
    }
  }
  throw lastErr;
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
  const save = async (url, rel) => {
    const text = await fetchText(url);
    const file = path.join(SAMPLE_DIR, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text, 'utf8');
    fetched.push({ url, rel, bytes: Buffer.byteLength(text) });
    return text;
  };

  const sitemap = await save(`${BASE}/sitemaps/en.xml`, 'sitemaps-en.xml');
  for (const p of SAMPLE_PATHS) {
    if (p === '/sitemaps/en.xml') continue;
    const rel = p === '/en/atlas/' ? 'atlas.html' : `${p.replace(/^\/en\//, '').replace(/\/$/, '')}.html`;
    await save(`${BASE}${p}`, rel);
  }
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

  // По одному примеру каждой категории (кроме уже скачанных).
  const pick = [
    ['muscle', (byKind.get('muscle') || []).find((x) => x.slug !== 'trapezius')],
    ['exercise', (byKind.get('exercise') || [])[0]],
    ['guide', (byKind.get('guide') || [])[0]],
    ['study', (byKind.get('study') || [])[0]],
    ['diagnose', (byKind.get('diagnose') || []).find((x) => x.slug !== 'index')],
    ['treat', (byKind.get('treat') || []).find((x) => x.slug !== 'index')],
    ['other', (byKind.get('other') || [])[0]],
  ];
  for (const [kind, item] of pick) {
    if (!item) continue;
    const rel = `${kind}/${item.slug}.html`;
    await save(item.loc, rel);
  }
  await writeFile(path.join(SAMPLE_DIR, 'fetched.json'), JSON.stringify(fetched, null, 2), 'utf8');
  console.log(`samples: ${fetched.length} files, sitemap urls: ${locs.length}`);
  console.log('kinds:', JSON.stringify(counts));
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
