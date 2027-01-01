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
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import {
  EXERCISE_REGION_RU,
  EXERCISE_REGION_TO_REGIONS,
  MUSCLE_BUNDLES,
  MUSCLE_HMR,
  MUSCLE_RU,
  PLACE_TO_REGION,
  SECTION_TITLES_RU,
} from './myofascial-mapping.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://myofascialpain.com';
const PARSER_VERSION = 1;
const USER_AGENT = 'BodyBuildHealth-importer/1.0 (+https://github.com/thodstein/BodyBuildHealth)';
const DATA_DIR = path.join(ROOT, 'src', 'data', 'myofascial');
const PUBLIC_DIR = path.join(ROOT, 'public', 'myofascial');
const SAMPLE_DIR = path.join(ROOT, '_raw-samples');

const SAMPLE_PATHS = [
  '/sitemaps/en.xml',
  '/en/atlas/',
  '/en/locator/',
  '/en/learn/research/',
  '/en/diagnose/',
  '/en/treat/',
];

const args = process.argv.slice(2);
const NO_MEDIA = args.includes('--no-media');
const REUSE_MEDIA = args.includes('--reuse-media');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBuffer(url, opts = {}) {
  const { retries = 4, timeoutMs = 90000 } = opts;
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`);
        err.status = res.status;
        throw err;
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      if (e && e.status && e.status >= 400 && e.status < 500) break;
      if (attempt < retries) await sleep(400 * attempt);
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

// ═══════════════════════════════════════════════════════════════════════════
// DOM / text helpers
// ═══════════════════════════════════════════════════════════════════════════

const clean = (t) =>
  String(t == null ? '' : t)
    .replace(/\s+/g, ' ')
    .trim();
const domOf = (html) => new JSDOM(html).window.document;

function toRegion(placeId) {
  if (!placeId) return null;
  return PLACE_TO_REGION[placeId] || placeId.replace(/-/g, '_');
}

function ruTrpLabel(label) {
  let s = String(label || '');
  s = s.replace(/\bTrP\b/g, 'ТТ');
  s = s.replace(/Upper Fibers/gi, 'верхние пучки');
  s = s.replace(/Middle Fibers/gi, 'средние пучки');
  s = s.replace(/Lower Fibers/gi, 'нижние пучки');
  s = s.replace(/Fibers/gi, 'пучки');
  return s;
}

// ═══════════════════════════════════════════════════════════════════════════
// Media registry
// ═══════════════════════════════════════════════════════════════════════════

/** remote path → { kind, rel } */
const mediaReq = new Map();
const mediaStats = { files: 0, bytes: 0, byKind: {} };
const mediaErrors = [];

function mediaRel(urlPath, kind) {
  if (!urlPath) return null;
  let p = String(urlPath).trim();
  if (!p || p === '-' || p.endsWith('/-') || p.startsWith('data:')) return null;
  if (p.startsWith(BASE)) p = p.slice(BASE.length);
  if (!p.startsWith('/')) return null;
  p = p.split('?')[0].split('#')[0];
  const base = p.split('/').pop();
  if (!base || base === '-' || !/\.(jpg|jpeg|png|webp|avif|gif|mp4|webm|svg)$/i.test(base)) return null;
  const existing = mediaReq.get(p);
  if (existing) return existing.rel;
  const rel = `/myofascial/${kind}/${base}`;
  mediaReq.set(p, { kind, rel });
  return rel;
}

async function downloadAllMedia() {
  if (NO_MEDIA) return;
  const entries = [...mediaReq.entries()];
  await mapLimit(entries, 10, async ([remotePath, info]) => {
    const dest = path.join(PUBLIC_DIR, info.kind, path.basename(info.rel));
    if (REUSE_MEDIA && existsSync(dest)) {
      mediaStats.byKind[info.kind] = mediaStats.byKind[info.kind] || { files: 0, bytes: 0 };
      return;
    }
    try {
      const buf = await fetchBuffer(BASE + remotePath, { timeoutMs: 120000 });
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, buf);
      mediaStats.files += 1;
      mediaStats.bytes += buf.length;
      const k = mediaStats.byKind[info.kind] || { files: 0, bytes: 0 };
      k.files += 1;
      k.bytes += buf.length;
      mediaStats.byKind[info.kind] = k;
    } catch (e) {
      if (e && e.status === 404) mediaErrors.push({ path: remotePath, error: 'HTTP 404' });
      else mediaErrors.push({ path: remotePath, error: String(e).slice(0, 120) });
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Generic content → blocks
// ═══════════════════════════════════════════════════════════════════════════

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'SVG',
  'TEMPLATE',
  'NAV',
  'BUTTON',
  'FORM',
  'INPUT',
  'SELECT',
  'TEXTAREA',
]);
const SKIP_CLASS_RE = /mp-trail|mp-article-tools|mp-share|mp-m-secs|mp-m-jumps|mp-toc|mp-breadcrumb|mp-ui|mp-lib-rail/;

function pushBlocks(el, out, opts = {}) {
  const maxDepth = opts.maxDepth ?? 12;
  const depth = opts.depth ?? 0;
  if (!el || depth > maxDepth) return;
  for (const c of el.children) {
    if (SKIP_TAGS.has(c.tagName)) continue;
    const cls = String(c.className || '');
    if (SKIP_CLASS_RE.test(cls)) continue;
    if (c.hasAttribute('data-print-hide') || c.getAttribute('aria-hidden') === 'true') continue;
    const tag = c.tagName;
    if (/^H[1-6]$/.test(tag)) {
      const text = clean(c.textContent);
      if (text) out.push({ kind: 'h', text, level: Number(tag[1]) });
      continue;
    }
    if (tag === 'P') {
      const text = clean(c.textContent);
      if (text) out.push({ kind: 'p', text });
      continue;
    }
    if (tag === 'UL' || tag === 'OL') {
      const items = [...c.children]
        .filter((li) => li.tagName === 'LI')
        .map((li) => clean(li.textContent))
        .filter(Boolean);
      if (items.length) out.push({ kind: tag === 'OL' ? 'steps' : 'list', items });
      continue;
    }
    if (tag === 'FIGURE' || tag === 'PICTURE') {
      for (const img of c.querySelectorAll ? c.querySelectorAll('img') : []) {
        const rel = mediaRel(img.getAttribute('src'), 'figures');
        if (rel) out.push({ kind: 'img', src: rel, alt: clean(img.getAttribute('alt') || '') });
      }
      const cap = c.querySelector ? c.querySelector('figcaption') : null;
      const capText = clean(cap?.textContent);
      if (capText) out.push({ kind: 'p', text: capText });
      continue;
    }
    if (tag === 'IMG') {
      const rel = mediaRel(c.getAttribute('src'), 'figures');
      if (rel) out.push({ kind: 'img', src: rel, alt: clean(c.getAttribute('alt') || '') });
      continue;
    }
    if (tag === 'TABLE') {
      const rows = [...c.querySelectorAll('tr')].map((tr) =>
        [...tr.children].filter((x) => x.tagName === 'TH' || x.tagName === 'TD').map((x) => clean(x.textContent)),
      );
      if (rows.length) {
        const head = rows[0];
        out.push({ kind: 'table', head, rows: rows.slice(1) });
      }
      continue;
    }
    if (tag === 'DL') {
      for (const ch of c.children) {
        const t = clean(ch.textContent);
        if (!t) continue;
        if (ch.tagName === 'DT') out.push({ kind: 'h', text: t, level: 4 });
        else out.push({ kind: 'p', text: t });
      }
      continue;
    }
    if (tag === 'DETAILS') {
      const summary = clean(c.querySelector('summary')?.textContent);
      const body = [];
      for (const ch of c.children) if (ch.tagName !== 'SUMMARY') pushBlocks(ch, body, { ...opts, depth: depth + 1 });
      if (summary) out.push({ kind: 'h', text: summary, level: 4 });
      out.push(...body);
      continue;
    }
    if (tag === 'BLOCKQUOTE' || tag === 'ASIDE') {
      const text = clean(c.textContent);
      if (text) out.push({ kind: 'p', text });
      continue;
    }
    // container
    const hasBlockChildren = !!c.querySelector('p,ul,ol,h1,h2,h3,h4,figure,table,details,img');
    if (hasBlockChildren) {
      pushBlocks(c, out, { ...opts, depth: depth + 1 });
    } else {
      const text = clean(c.textContent);
      if (text) out.push({ kind: 'p', text });
    }
  }
  return out;
}

export function blocksOf(root, opts = {}) {
  const out = [];
  if (!root) return out;
  pushBlocks(root, out, opts);
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Samples mode (recon)
// ═══════════════════════════════════════════════════════════════════════════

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
  const dataPaths = [
    '/data/muscle-catalog/en.json',
    '/data/muscle-clinical-search/en.json',
    '/data/exercise-catalogue/en.json',
    '/data/exercises/en/active-cervical-rotation.json',
    '/data/muscles/en/trapezius.json',
    '/data/muscles/en/quadratus-lumborum.json',
    '/data/muscle-clinical/en/trapezius.json',
    '/data/worse-with/en.json',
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

// ═══════════════════════════════════════════════════════════════════════════
// Full import
// ═══════════════════════════════════════════════════════════════════════════

const report = {
  parserVersion: PARSER_VERSION,
  importedAt: new Date().toISOString(),
  counts: {},
  missing: [],
  errors: [],
  notes: [],
  media: { files: 0, bytes: 0, byKind: {} },
};

const errors = [];
const missing = [];
async function fetchJson(url, label) {
  try {
    const text = await fetchText(url);
    return JSON.parse(text);
  } catch (e) {
    if (e && e.status === 404) missing.push(`${label}: HTTP 404`);
    else errors.push({ url, error: String(e).slice(0, 160) });
    return null;
  }
}

async function fetchHtml(url, label) {
  try {
    return await fetchText(url);
  } catch (e) {
    if (e && e.status === 404) missing.push(`${label}: HTTP 404`);
    else errors.push({ url, error: String(e).slice(0, 160) });
    return null;
  }
}

async function runFull() {
  const startedAt = Date.now();
  await mkdir(path.join(DATA_DIR, 'guides'), { recursive: true });
  await rm(path.join(DATA_DIR, 'guides'), { recursive: true, force: true });
  await mkdir(path.join(DATA_DIR, 'guides'), { recursive: true });
  if (!NO_MEDIA) await rm(PUBLIC_DIR, { recursive: true, force: true });

  // ── 1. Sitemap ──────────────────────────────────────────────────────────
  const sitemapXml = await fetchText(`${BASE}/sitemaps/en.xml`);
  const locs = parseSitemapLocs(sitemapXml);
  const byKind = new Map();
  for (const loc of locs) {
    const c = classifyUrl(loc);
    if (!c) continue;
    if (!byKind.has(c.kind)) byKind.set(c.kind, []);
    byKind.get(c.kind).push({ loc, ...c });
  }
  report.notes.push(`sitemap urls: ${locs.length}`);

  // ── 2. Index pages ──────────────────────────────────────────────────────
  const [atlasHtml, locatorHtml, learnHtml, researchHtml, atlas3dHtml] = await Promise.all([
    fetchHtml(`${BASE}/en/atlas/`, 'atlas'),
    fetchHtml(`${BASE}/en/locator/`, 'locator'),
    fetchHtml(`${BASE}/en/learn/`, 'learn index'),
    fetchHtml(`${BASE}/en/learn/research/`, 'research index'),
    fetchHtml(`${BASE}/en/atlas-3d/`, 'atlas-3d'),
  ]);
  const diagnosePages = await mapLimit(byKind.get('diagnose') || [], 4, async (it) => ({
    ...it,
    html: await fetchHtml(it.loc, `diagnose/${it.slug}`),
  }));
  const treatPages = await mapLimit(byKind.get('treat') || [], 4, async (it) => ({
    ...it,
    html: await fetchHtml(it.loc, `treat/${it.slug}`),
  }));

  // ── 3. Data JSON ────────────────────────────────────────────────────────
  const [catalog, clinicalSearch, worseWith, exerciseCat] = await Promise.all([
    fetchJson(`${BASE}/data/muscle-catalog/en.json`, 'muscle-catalog'),
    fetchJson(`${BASE}/data/muscle-clinical-search/en.json`, 'muscle-clinical-search'),
    fetchJson(`${BASE}/data/worse-with/en.json`, 'worse-with'),
    fetchJson(`${BASE}/data/exercise-catalogue/en.json`, 'exercise-catalogue'),
  ]);
  if (!catalog) throw new Error('catalog is required');

  const muscleSlugs = catalog.map((m) => m.slug).sort();
  const muscleDataArr = await mapLimit(muscleSlugs, 8, async (slug) => ({
    slug,
    single: await fetchJson(`${BASE}/data/muscles/en/${slug}.json`, `muscles/${slug}`),
    clinical: await fetchJson(`${BASE}/data/muscle-clinical/en/${slug}.json`, `muscle-clinical/${slug}`),
  }));
  const muscleData = new Map(muscleDataArr.map((x) => [x.slug, x]));

  const exerciseList = (exerciseCat && exerciseCat.exercises) || [];
  const exerciseSlugs = exerciseList.map((e) => e.slug).sort();
  const exerciseDataArr = await mapLimit(exerciseSlugs, 8, async (slug) => ({
    slug,
    detail: await fetchJson(`${BASE}/data/exercises/en/${slug}.json`, `exercises/${slug}`),
  }));
  const exerciseData = new Map(exerciseDataArr.map((x) => [x.slug, x]));

  // ── 4. Referral index (из JS-чанка сайта) ───────────────────────────────
  const referralIndex = await fetchReferralIndex(atlasHtml);

  // ── 5. Muscle HTML (обложки, pain-map, контроль) ────────────────────────
  const atlasTiles = atlasHtml ? parseAtlas(atlasHtml) : { tiles: [], places: [] };
  const tileBySlug = new Map(atlasTiles.tiles.map((t) => [t.slug, t]));
  const htmlMuscleSlugs = [...new Set([...(byKind.get('muscle') || []).map((m) => m.slug), ...muscleSlugs])].sort();
  const muscleHtml = new Map();
  await mapLimit(htmlMuscleSlugs, 8, async (slug) => {
    const html = await fetchHtml(`${BASE}/en/muscle/${slug}/`, `muscle page ${slug}`);
    if (html) muscleHtml.set(slug, html);
  });

  // ── 6. Exercises HTML (медиа, целевые мышцы) — раньше гайдов, чтобы постеры
  //       упражнений регистрировались первыми в `exercises/` (единый путь для медиа).
  const knownMuscleSlugs = new Set(muscleSlugs);
  const exerciseOut = [];
  await mapLimit(exerciseSlugs, 8, async (slug) => {
    const cat = exerciseList.find((e) => e.slug === slug);
    const detail = exerciseData.get(slug)?.detail;
    const html = await fetchHtml(`${BASE}/en/learn/exercises/${slug}/`, `exercise ${slug}`);
    if (!html) return;
    const parsed = parseExercise(html, slug, cat, detail, knownMuscleSlugs);
    if (parsed) exerciseOut.push(parsed);
  });

  // ── 7. Guides HTML ──────────────────────────────────────────────────────
  const learnCategories = parseLearnCategories(learnHtml);
  const guideSlugs = (byKind.get('guide') || []).map((g) => g.slug).sort();
  const guidesOut = [];
  const guidesIndex = [];
  await mapLimit(guideSlugs, 8, async (slug) => {
    const html = await fetchHtml(`${BASE}/en/learn/${slug}/`, `guide ${slug}`);
    if (!html) return;
    const parsed = parseGuide(html, slug);
    if (!parsed) return;
    if (!parsed.category && learnCategories.has(slug)) parsed.category = learnCategories.get(slug);
    guidesOut.push(parsed);
    guidesIndex.push({
      id: parsed.id,
      slug: parsed.slug,
      title: parsed.title,
      category: parsed.category,
      summary: parsed.summary,
    });
  });

  // ── 8. Studies HTML (+ индекс: темы) ────────────────────────────────────
  const researchIndex = researchHtml ? parseResearchIndex(researchHtml) : { topics: [], cards: new Map() };
  let studySlugs = [...researchIndex.studySlugs];
  if (studySlugs.length === 0) {
    // fallback: research pages из sitemap, иначе ссылки со страниц мышц
    studySlugs = [...new Set((byKind.get('study') || []).map((s) => s.slug))];
  }
  const studiesOut = [];
  await mapLimit(studySlugs, 8, async (slug) => {
    const html = await fetchHtml(`${BASE}/en/learn/research/${slug}/`, `study ${slug}`);
    if (!html) return;
    const parsed = parseStudy(html, slug, researchIndex.cards.get(slug));
    if (parsed) studiesOut.push(parsed);
  });

  // ── 9. Diagnose / treat content ─────────────────────────────────────────
  const diagnoseOut = [];
  for (const p of diagnosePages) {
    if (!p.html) continue;
    const d = domOf(p.html);
    const title = clean(d.querySelector('h1')?.textContent);
    const summary = clean(d.querySelector('meta[name="description"]')?.getAttribute('content') || '');
    const root = d.querySelector('main div#page-content') || d.querySelector('main') || d.body;
    const blocks = sanitizeForGeneric(blocksOf(root));
    diagnoseOut.push({
      id: p.slug,
      slug: p.slug,
      title,
      summary,
      blocks,
      sourceUrl: `${BASE}/en/diagnose/${p.slug === 'index' ? '' : `${p.slug}/`}`,
    });
  }
  const treatOut = [];
  for (const p of treatPages) {
    if (!p.html) continue;
    const d = domOf(p.html);
    const title = clean(d.querySelector('h1')?.textContent);
    const summary = clean(d.querySelector('meta[name="description"]')?.getAttribute('content') || '');
    const root = d.querySelector('main div#page-content') || d.querySelector('main') || d.body;
    const blocks = sanitizeForGeneric(blocksOf(root));
    treatOut.push({
      id: p.slug,
      slug: p.slug,
      title,
      summary,
      blocks,
      sourceUrl: `${BASE}/en/treat/${p.slug === 'index' ? '' : `${p.slug}/`}`,
    });
  }

  // ── 10. Build muscles / trigger points ──────────────────────────────────
  const muscles = [];
  const triggerPoints = [];
  const exerciseByMuscle = new Map();
  for (const ex of exerciseOut) {
    for (const mid of ex.muscleIds) {
      if (!exerciseByMuscle.has(mid)) exerciseByMuscle.set(mid, []);
      exerciseByMuscle.get(mid).push({ name: ex.name, slug: ex.slug });
    }
  }

  const catalogByName = new Map();
  for (const c of catalog) catalogByName.set(clean(c.muscle).toLowerCase(), c.slug);

  for (const slug of muscleSlugs) {
    const cat = catalog.find((m) => m.slug === slug);
    const data = muscleData.get(slug);
    const single = data?.single;
    const clinical = data?.clinical;
    if (!cat || !single || !single.muscle) {
      missing.push(`muscle data: ${slug}`);
      continue;
    }
    const sm = single.muscle;
    const name = clean(sm.muscle || cat.muscle);
    const regionIds = [...new Set((cat.bodyRegions || []).map(toRegion).filter(Boolean))];
    const refMap = referralIndex[slug] || {};
    const referralRegionIds = [...new Set(Object.keys(refMap).map(toRegion).filter(Boolean))];
    const html = muscleHtml.get(slug);
    const htmlDoc = html ? domOf(html) : null;
    let painMapImages = null;
    if (htmlDoc) {
      const frontImg = [...htmlDoc.querySelectorAll('img')].find(
        (i) =>
          /\/images\/pain-maps\//.test(i.getAttribute('src') || '') && !/-side\./.test(i.getAttribute('src') || ''),
      );
      const sideImg = [...htmlDoc.querySelectorAll('img')].find((i) =>
        /\/images\/pain-maps\/.*-side\./.test(i.getAttribute('src') || ''),
      );
      const front = frontImg ? mediaRel(frontImg.getAttribute('src')?.replace(/\.avif$/, '.jpg'), 'pain-maps') : null;
      const side = sideImg ? mediaRel(sideImg.getAttribute('src')?.replace(/\.avif$/, '.jpg'), 'pain-maps') : null;
      if (front || side) painMapImages = { front: front || undefined, side: side || undefined };
      const coverImg = [...htmlDoc.querySelectorAll('img')].find((i) =>
        /\/images\/covers\//.test(i.getAttribute('src') || ''),
      );
      if (coverImg) {
        const rel = mediaRel(coverImg.getAttribute('src'), 'covers');
        if (rel) painMapImages = { ...(painMapImages || {}), tile: undefined, cover: rel };
      }
      if (!front) missing.push(`pain map: ${slug}`);
      // Проверка заголовка страницы
      const h1 = clean(htmlDoc.querySelector('h1')?.textContent);
      if (h1 && h1.toLowerCase() !== name.toLowerCase())
        report.notes.push(`title differs ${slug}: "${h1}" vs "${name}"`);
    }
    const tile = tileBySlug.get(slug);
    if (tile && tile.img) {
      const tileRel = mediaRel(tile.img, 'tiles');
      if (tileRel) painMapImages = { ...(painMapImages || {}), tile: tileRel };
    }

    const trpList = (sm.triggerPoints || []).map((tp, idx) => {
      const ov = (clinical && clinical.pointTextOverrides && clinical.pointTextOverrides[tp.id]) || {};
      const pattern = Array.isArray(ov.referredPainPattern)
        ? ov.referredPainPattern
        : Array.isArray(tp.referredPainPattern)
          ? tp.referredPainPattern
          : [];
      const places = Object.entries(refMap)
        .filter(([, ids]) => Array.isArray(ids) && ids.includes(tp.id))
        .map(([place]) => toRegion(place))
        .filter(Boolean);
      const worse = Array.isArray(ov.painWorseWith)
        ? ov.painWorseWith
        : Array.isArray(tp.painWorseWith)
          ? tp.painWorseWith
          : (worseWith && worseWith[tp.id]) || [];
      const reports = Array.isArray(ov.patientReports)
        ? ov.patientReports
        : Array.isArray(tp.patientReports)
          ? tp.patientReports
          : [];
      const label = clean(tp.label || `TrP${idx + 1}`);
      const trpNum = label.match(/TrP\s*\d+/i);
      const shortLabel = trpNum ? trpNum[0].replace(/\s+/g, '') : `TrP${idx + 1}`;
      const def = {
        id: tp.id,
        muscleId: slug,
        label,
        shortLabel,
        location: clean(tp.location || ''),
        referralText: clean(ov.painArea || tp.painArea || pattern.join(', ')),
        patternRegionIds: [...new Set(places)],
        pattern,
        feelsLike: clean(ov.painNarrative || tp.painNarrative || ''),
        patientsReport: reports.map(clean).filter(Boolean),
        worse: worse.map(clean).filter(Boolean),
        labelRu: ruTrpLabel(label),
      };
      triggerPoints.push(def);
      return def;
    });

    // Секции досье
    const sections = [];
    const addSection = (id, blocks) => {
      const cleanBlocks = blocks.filter(Boolean);
      if (!cleanBlocks.length) return;
      sections.push({ id, title: id, titleRu: SECTION_TITLES_RU[id] || id, blocks: cleanBlocks });
    };

    if (clinical) {
      const overview = [];
      if (clinical.summary) overview.push({ kind: 'p', text: clean(clinical.summary) });
      if (clinical.clinicalPearl) overview.push({ kind: 'p', text: clean(clinical.clinicalPearl) });
      if (clinical.patternCaveat) overview.push({ kind: 'p', text: clean(clinical.patternCaveat) });
      addSection('overview', overview);

      const anatomy = clinical.anatomy || {};
      const anatomyBlocks = [];
      if (anatomy.overview) anatomyBlocks.push({ kind: 'p', text: clean(anatomy.overview) });
      if (Array.isArray(anatomy.landmarks) && anatomy.landmarks.length)
        anatomyBlocks.push({ kind: 'list', items: anatomy.landmarks.map(clean).filter(Boolean) });
      if (anatomy.nearbyStructures) anatomyBlocks.push({ kind: 'p', text: clean(anatomy.nearbyStructures) });
      addSection('anatomy', anatomyBlocks);

      const pal = clinical.palpation || {};
      const palBlocks = [];
      if (pal.position) palBlocks.push({ kind: 'p', text: `Положение: ${clean(pal.position)}` });
      if (Array.isArray(pal.landmarks) && pal.landmarks.length)
        palBlocks.push({ kind: 'list', items: pal.landmarks.map(clean).filter(Boolean) });
      if (pal.method) palBlocks.push({ kind: 'p', text: clean(pal.method) });
      if (pal.findings) palBlocks.push({ kind: 'p', text: clean(pal.findings) });
      if (pal.cautions) palBlocks.push({ kind: 'p', text: clean(pal.cautions) });
      addSection('palpation', palBlocks);

      const tests = (clinical.tests || []).map((t) => ({
        title: clean(t.name),
        text: clean(t.purpose),
        meta: [
          t.position ? { k: 'Положение', v: clean(t.position) } : null,
          t.method ? { k: 'Как выполнять', v: clean(t.method) } : null,
          t.positive ? { k: 'Положительный признак', v: clean(t.positive) } : null,
          t.interpretation ? { k: 'Трактовка', v: clean(t.interpretation) } : null,
          t.limitations ? { k: 'Ограничения', v: clean(t.limitations) } : null,
        ].filter(Boolean),
      }));
      if (tests.length) addSection('tests', [{ kind: 'cards', items: tests }]);

      const diffs = (clinical.differentials || []).map((t) => ({
        title: clean(t.condition),
        text: clean(t.clues),
        meta: t.nextStep ? [{ k: 'Следующий шаг', v: clean(t.nextStep) }] : [],
      }));
      if (diffs.length) addSection('differentials', [{ kind: 'cards', items: diffs }]);

      const treats = (clinical.treatments || []).map((t) => ({
        title: clean(t.title),
        tag: clean(t.category || ''),
        text: clean(t.suitableFor),
        meta: [
          t.method ? { k: 'Метод', v: clean(t.method) } : null,
          t.dosage ? { k: 'Курс (из источника)', v: clean(t.dosage) } : null,
          t.progression ? { k: 'Прогрессия', v: clean(t.progression) } : null,
          t.stop ? { k: 'Когда остановиться', v: clean(t.stop) } : null,
          t.evidence ? { k: 'Доказательства', v: clean(t.evidence) } : null,
        ].filter(Boolean),
      }));
      if (treats.length) addSection('treatments', [{ kind: 'cards', items: treats }]);

      if (Array.isArray(clinical.reassessment) && clinical.reassessment.length)
        addSection('reassessment', [{ kind: 'list', items: clinical.reassessment.map(clean).filter(Boolean) }]);

      if (Array.isArray(clinical.seekCare) && clinical.seekCare.length)
        addSection('seek', [{ kind: 'list', items: clinical.seekCare.map(clean).filter(Boolean) }]);

      const syms = (clinical.symptoms || []).map((s) => ({ title: clean(s.text), text: clean(s.detail) }));
      if (syms.length) addSection('symptoms', [{ kind: 'cards', items: syms }]);
      const contribs = (clinical.contributors || []).map((s) => ({ title: clean(s.text), text: clean(s.detail) }));
      if (contribs.length) addSection('causes', [{ kind: 'cards', items: contribs }]);

      if (Array.isArray(clinical.sources) && clinical.sources.length) {
        addSection('sources', [
          {
            kind: 'cards',
            items: clinical.sources.map((s) => ({
              title: clean(s.title),
              href: s.url || undefined,
              text: clean(s.note || ''),
              meta: [
                s.kind ? { k: 'Тип', v: clean(s.kind) } : null,
                s.year ? { k: 'Год', v: String(s.year) } : null,
              ].filter(Boolean),
            })),
          },
        ]);
      }
    }

    const practice = single.practice || {};
    if (practice.check) {
      const ck = [];
      if (Array.isArray(practice.check.steps) && practice.check.steps.length)
        ck.push({ kind: 'steps', items: practice.check.steps.map(clean).filter(Boolean) });
      if (practice.check.read) ck.push({ kind: 'p', text: clean(practice.check.read) });
      addSection('home_test', ck);
    }
    if (Array.isArray(practice.release) && practice.release.length) {
      const rel = [];
      for (const r of practice.release) {
        if (r.title) rel.push({ kind: 'h', text: clean(r.title), level: 4 });
        if (Array.isArray(r.steps) && r.steps.length)
          rel.push({ kind: 'steps', items: r.steps.map(clean).filter(Boolean) });
      }
      addSection('release', rel);
    }
    if (Array.isArray(practice.tips) && practice.tips.length) {
      addSection('tips', [
        { kind: 'cards', items: practice.tips.map((t) => ({ title: clean(t.title), text: clean(t.text) })) },
      ]);
    }

    const selfCare = (sm.detailedCorrectiveActions || []).map((a) => ({
      title: clean(a.title),
      text: clean(a.howTo || ''),
      tag: clean(a.category || ''),
      duration: a.duration ? clean(a.duration) : undefined,
      frequency: a.frequency ? clean(a.frequency) : undefined,
      caution: a.caution ? clean(a.caution) : undefined,
      expect: a.expect ? clean(a.expect) : undefined,
    }));
    if (selfCare.length) {
      addSection('self_care', [
        {
          kind: 'cards',
          items: selfCare.map((s) => ({
            title: s.title,
            text: s.text,
            tag: s.tag,
            meta: [
              s.duration ? { k: 'Длительность', v: s.duration } : null,
              s.frequency ? { k: 'Частота', v: s.frequency } : null,
              s.caution ? { k: 'Осторожно', v: s.caution } : null,
            ].filter(Boolean),
          })),
        },
      ]);
    }

    const researchLinks = (single.researchLinks || []).map((r) => r.slug).filter(Boolean);
    if (researchLinks.length) {
      addSection('studies', [
        {
          kind: 'links',
          items: (single.researchLinks || []).map((r) => ({
            label: clean(r.title || r.slug),
            href: `study:${r.slug}`,
          })),
        },
      ]);
    }
    const relatedGuides = (single.relatedGuides || []).map((g) => ({
      label: clean(g.title),
      href: `guide:${
        String(g.path || '')
          .split('/')
          .filter(Boolean)
          .pop() || ''
      }`,
    }));
    const assocSlugs = (sm.associatedTriggerPoints || [])
      .map((n) => catalogByName.get(clean(n).toLowerCase()))
      .filter(Boolean);
    const partners = (single.partners || []).map(clean).filter(Boolean);
    const relatedIds = [...new Set([...assocSlugs, ...partners])].filter((id) => id !== slug);
    if (relatedIds.length || relatedGuides.length) {
      const relBlocks = [];
      if (relatedIds.length)
        relBlocks.push({
          kind: 'links',
          items: relatedIds.map((id) => ({
            label: clean(catalog.find((c) => c.slug === id)?.muscle || id),
            href: `muscle:${id}`,
          })),
        });
      if (relatedGuides.length) relBlocks.push({ kind: 'links', items: relatedGuides });
      addSection('related', relBlocks);
    }

    const searchTermsSet = new Set();
    const addTerm = (s) => {
      const t = clean(s).toLowerCase();
      if (t && t.length >= 2) searchTermsSet.add(t);
    };
    addTerm(name);
    addTerm(slug.replace(/-/g, ' '));
    addTerm(MUSCLE_RU[slug] || '');
    for (const tp of trpList) {
      addTerm(tp.label);
      addTerm(tp.referralText);
    }
    for (const tp of trpList) for (const p of tp.pattern) addTerm(p);
    for (const a of sm.associatedTriggerPoints || []) addTerm(a);
    for (const r of regionIds) addTerm(r.replace(/_/g, ' '));
    for (const r of referralRegionIds) addTerm(r.replace(/_/g, ' '));

    const complaintList = (clinical && clinical.symptoms ? clinical.symptoms : sm.symptoms || [])
      .map((s) => clean(s.text))
      .filter(Boolean);
    const aggravatorList = (clinical && clinical.contributors ? clinical.contributors : sm.commonCauses || [])
      .map((s) => clean(s.text))
      .filter(Boolean);

    const muscle = {
      id: slug,
      slug,
      name,
      nameRu: MUSCLE_RU[slug] || name,
      regionIds,
      referralRegionIds,
      bundleIds: MUSCLE_BUNDLES[slug] || [],
      hmrGroupIds: MUSCLE_HMR[slug] || [],
      triggerPoints: trpList,
      trpCount: trpList.length,
      painMapImages: painMapImages || undefined,
      sections,
      complaints: [...new Set(complaintList)],
      aggravators: [...new Set(aggravatorList)],
      selfCare,
      cautions: [
        ...new Set(
          [
            ...((clinical && clinical.palpation && clinical.palpation.cautions) || []),
            ...(practice.release || []).map((r) => r.caution).filter(Boolean),
          ]
            .map((x) => (typeof x === 'string' ? clean(x) : ''))
            .filter(Boolean),
        ),
      ],
      redFlags: ((clinical && clinical.seekCare) || []).map(clean).filter(Boolean),
      relatedMuscleIds: relatedIds,
      partnerMuscleIds: partners.filter((p) => p !== slug),
      studyIds: [...new Set(researchLinks)],
      exerciseRefs: exerciseByMuscle.get(slug) || [],
      searchTerms: [...searchTermsSet].slice(0, 80),
      sourceUrl: `${BASE}/en/muscle/${slug}/`,
    };
    muscles.push(muscle);
  }
  muscles.sort((a, b) => a.id.localeCompare(b.id));
  triggerPoints.sort((a, b) => a.muscleId.localeCompare(b.muscleId) || a.id.localeCompare(b.id));

  // ── 11. Locator ─────────────────────────────────────────────────────────
  const locator = buildLocator(locatorHtml, referralIndex, muscles);

  // ── 12. Studies ─────────────────────────────────────────────────────────
  // темы/категории из индекса
  for (const st of studiesOut) {
    const topics = researchIndex.topicsBySlug.get(st.slug);
    if (topics && topics.length) st.topics = topics.sort();
    const card = researchIndex.cards.get(st.slug);
    if (card) {
      if (!st.summary && card.summary) st.summary = card.summary;
      if (!st.studyType && card.type) st.studyType = card.type;
      if (!st.year && card.year) st.year = card.year;
    }
    if (st.topics.length) st.category = st.topics[0];
  }
  studiesOut.sort((a, b) => a.slug.localeCompare(b.slug));

  // ── 13. Sort outputs & write JSON ───────────────────────────────────────
  exerciseOut.sort((a, b) => a.slug.localeCompare(b.slug));
  guidesOut.sort((a, b) => a.slug.localeCompare(b.slug));
  guidesIndex.sort((a, b) => a.slug.localeCompare(b.slug));
  diagnoseOut.sort((a, b) => a.slug.localeCompare(b.slug));
  treatOut.sort((a, b) => a.slug.localeCompare(b.slug));

  const counts = {
    muscles: muscles.length,
    triggerPoints: triggerPoints.length,
    locatorAreas: locator.areas.length,
    exercises: exerciseOut.length,
    guides: guidesIndex.length,
    studies: studiesOut.length,
    diagnosePages: diagnoseOut.length,
    treatPages: treatOut.length,
  };

  const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
  await writeFile(path.join(DATA_DIR, 'muscles.json'), json(muscles), 'utf8');
  await writeFile(path.join(DATA_DIR, 'trigger-points.json'), json(triggerPoints), 'utf8');
  await writeFile(path.join(DATA_DIR, 'locator.json'), json(locator), 'utf8');
  await writeFile(path.join(DATA_DIR, 'studies.json'), json(studiesOut), 'utf8');
  await writeFile(path.join(DATA_DIR, 'exercises.json'), json(exerciseOut), 'utf8');
  await writeFile(path.join(DATA_DIR, 'guides-index.json'), json(guidesIndex), 'utf8');
  await writeFile(path.join(DATA_DIR, 'diagnose.json'), json({ pages: diagnoseOut }), 'utf8');
  await writeFile(path.join(DATA_DIR, 'treat.json'), json({ pages: treatOut }), 'utf8');
  for (const g of guidesOut) {
    await writeFile(path.join(DATA_DIR, 'guides', `${g.slug}.json`), json(g), 'utf8');
  }
  const meta = {
    source: 'MyofascialPain.com',
    sourceUrl: `${BASE}/en/`,
    attribution:
      'Источник: MyofascialPain.com (Marcus Yu Bin Pai) — тексты, данные и медиа воспроизведены с атрибуцией; ссылка на первоисточник — в каждом досье.',
    license: 'Копирование разрешено решением пользователя (личное приложение).',
    parserVersion: PARSER_VERSION,
    importedAt: new Date().toISOString(),
    counts,
  };
  await writeFile(path.join(DATA_DIR, '_meta.json'), json(meta), 'utf8');

  // ── 14. Media download ──────────────────────────────────────────────────
  await downloadAllMedia();
  for (const me of mediaErrors) missing.push(`media: ${me.path} (${me.error})`);

  // ── 15. Report ──────────────────────────────────────────────────────────
  report.counts = counts;
  report.missing = [...new Set(missing)].sort();
  report.errors = errors;
  report.media = NO_MEDIA
    ? { files: 0, bytes: 0, byKind: {}, skipped: true }
    : { files: mediaStats.files, bytes: mediaStats.bytes, byKind: mediaStats.byKind };
  report.durationMs = Date.now() - startedAt;
  await writeFile(path.join(DATA_DIR, 'import-report.json'), json(report), 'utf8');

  console.log('counts:', JSON.stringify(counts));
  console.log('media:', JSON.stringify(report.media));
  console.log('missing:', report.missing.length, report.missing.slice(0, 10).join(' | '));
  console.log('errors:', report.errors.length, JSON.stringify(report.errors.slice(0, 5)));
  console.log('duration:', Math.round((Date.now() - startedAt) / 1000) + 's');
}

/** Убирает из блоков интерактивные/дублирующие куски (кнопки-подписи, «mp-ui»). */
export function sanitizeForGeneric(blocks) {
  return blocks.filter((b) => {
    if (b.kind === 'p' && /^(front|back|play|pause|reset|start|stop)$/i.test(b.text)) return false;
    return true;
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Page parsers
// ═══════════════════════════════════════════════════════════════════════════

export function parseAtlas(html) {
  const d = domOf(html);
  const tiles = [];
  for (const li of d.querySelectorAll('.mp-wall li')) {
    const a = li.querySelector('a');
    const slug = a?.getAttribute('data-wall-tile');
    if (!slug || !/\/en\/muscle\//.test(a.getAttribute('href') || '')) continue;
    const text = clean(li.textContent);
    const img = li.querySelector('img')?.getAttribute('src') || null;
    const m = text.match(/(\d+)\s*TrP/);
    tiles.push({
      slug,
      name: clean(li.querySelector('b')?.textContent || text.split(/\d/)[0]),
      trpCount: m ? Number(m[1]) : null,
      img,
      large: li.classList.contains('mp-wall-large'),
    });
  }
  const places = [...d.querySelectorAll('.mp-wall-places .mp-choose')].map((b) => clean(b.textContent));
  const countsText = clean(d.querySelector('.mp-atlas-counts')?.textContent);
  return { tiles, places, countsText };
}

export function parseLocator(html) {
  const d = domOf(html);
  const places = [...d.querySelectorAll('.mp-loc-name')].map((b) => ({
    place: b.getAttribute('data-place'),
    label: clean(b.textContent),
  }));
  const body = {};
  for (const el of d.querySelectorAll('button.mp-body-place[data-place]')) {
    const place = el.getAttribute('data-place');
    const style = el.getAttribute('style') || '';
    const left = /left:\s*([\d.]+)%/.exec(style);
    const top = /top:\s*([\d.]+)%/.exec(style);
    const width = /width:\s*([\d.]+)%/.exec(style);
    const height = /height:\s*([\d.]+)%/.exec(style);
    if (left && top && width && height) {
      body[place] = {
        left: Number(left[1]),
        top: Number(top[1]),
        width: Number(width[1]),
        height: Number(height[1]),
      };
    }
  }
  return { places, body };
}

export function buildLocator(locatorHtml, referralIndex, muscles) {
  const parsed = locatorHtml ? parseLocator(locatorHtml) : { places: [], body: {} };
  const musclesById = new Map(muscles.map((m) => [m.id, m]));
  const order = Object.keys(referralIndex);
  const areas = [];
  for (const p of parsed.places) {
    const id = toRegion(p.place);
    const list = [];
    for (const slug of order) {
      const map = referralIndex[slug] || {};
      const pins = map[p.place];
      if (!Array.isArray(pins) || pins.length === 0) continue;
      const m = musclesById.get(slug);
      if (!m) continue;
      const pin = m.triggerPoints.find((t) => t.id === pins[0]);
      list.push({
        muscleId: slug,
        pattern: pin ? pin.referralText || pin.pattern.join(', ') : undefined,
        pinIds: pins,
      });
    }
    const body = parsed.body[p.place] ? { ...parsed.body[p.place], side: 'front' } : undefined;
    areas.push({ id, label: p.label, body, muscles: list });
  }
  // области, которых нет в HTML (на случай изменений), но есть в referral index
  const seen = new Set(areas.map((a) => a.id));
  for (const place of Object.keys(PLACE_TO_REGION)) {
    const id = PLACE_TO_REGION[place];
    if (seen.has(id)) continue;
    const has = order.some((slug) => Array.isArray((referralIndex[slug] || {})[place]));
    if (has) {
      const label = place.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      areas.push({ id, label, body: undefined, muscles: [] });
    }
  }
  return { areas };
}

export function parseGuide(html, slug) {
  const d = domOf(html);
  const title = clean(d.querySelector('h1')?.textContent);
  const summary = clean(
    d.querySelector('meta[name="description"]')?.getAttribute('content') ||
      d.querySelector('.mp-cover-deck')?.textContent ||
      '',
  );
  // обложка
  const coverImg = [...d.querySelectorAll('img')].find((i) => /\/images\/covers\//.test(i.getAttribute('src') || ''));
  if (coverImg) mediaRel(coverImg.getAttribute('src'), 'covers');
  const articleRoot = d.querySelector('article.mp-article-page .article-body') || d.querySelector('.article-body');
  let blocks = articleRoot ? blocksOf(articleRoot) : [];
  if (blocks.length === 0) {
    // Хабы/справочники (glossary, conditions, red-flags, faq…) собраны иначе — общий контент страницы.
    const fallbackRoot = d.querySelector('main div#page-content') || d.querySelector('main') || d.body;
    blocks = sanitizeForGeneric(blocksOf(fallbackRoot));
    // убираем первый h1 (он уже в заголовке карточки)
    if (blocks.length > 0 && blocks[0].kind === 'h' && blocks[0].level === 1) blocks = blocks.slice(1);
  }
  if (blocks.length === 0) return null;
  // категория из хлебных крошек или метки
  const crumb = [...d.querySelectorAll('.mp-trail a, nav.mp-trail a')].map((a) => clean(a.textContent));
  let category;
  const catEl = d.querySelector('[data-guide-category], .mp-article-tag, .mp-kicker');
  if (catEl) category = clean(catEl.textContent);
  if (!category && crumb.length >= 3) category = crumb[1];
  return {
    id: slug,
    slug,
    title: title || slug,
    category: category || undefined,
    summary: summary || undefined,
    blocks,
    sourceUrl: `${BASE}/en/learn/${slug}/`,
  };
}

/** Категории гайдов из хаба /en/learn/ (slug → заголовок группы). Эвристика, безопасно при смене вёрстки. */
export function parseLearnCategories(html) {
  const map = new Map();
  if (!html) return map;
  const d = domOf(html);
  for (const a of d.querySelectorAll('a[href^="/en/learn/"]')) {
    const href = a.getAttribute('href') || '';
    const m = href.match(/^\/en\/learn\/([a-z0-9-]+)\/$/);
    if (!m) continue;
    const slug = m[1];
    if (slug === 'exercises' || slug === 'research' || map.has(slug)) continue;
    const sec = a.closest('section, [class*="group"], [class*="hub"]') || d.body;
    const h = sec.querySelector('h2, h3');
    if (h) {
      const title = clean(h.textContent);
      if (title) map.set(slug, title);
    }
  }
  return map;
}

export function parseResearchIndex(html) {
  const d = domOf(html);
  const topics = [];
  const topicsBySlug = new Map();
  const cards = new Map();
  const rail = new Map();
  for (const a of d.querySelectorAll('.mp-lib-rail a[data-rail-key]')) {
    rail.set(a.getAttribute('data-rail-key'), {
      name: clean(a.querySelector('span')?.textContent),
      count: Number(clean(a.querySelectorAll('span')[1]?.textContent) || 0),
    });
  }
  const studySlugs = [];
  for (const sec of d.querySelectorAll('section.mp-lib-topic')) {
    const key = sec.getAttribute('data-topic');
    const category = sec.getAttribute('data-category') || '';
    const family = sec.getAttribute('data-family') || '';
    const name = rail.get(key)?.name || clean(sec.querySelector('h2, h3')?.textContent);
    topics.push({ key, name, category, family });
    const slugs = new Set();
    for (const art of sec.querySelectorAll('article.mp-lib-study[data-study]')) {
      const s = art.getAttribute('data-study');
      slugs.add(s);
      const yEl = art.querySelector('.mp-lib-study-y');
      const yText = clean(yEl?.textContent || '');
      const ym = yText.match(/^(\d{4})\s*(.*)$/);
      const cite = art.querySelector('.mp-lib-citation');
      const more = art.querySelector('.mp-lib-study-more a[href*="doi.org"]');
      if (!cards.has(s)) {
        cards.set(s, {
          year: ym ? Number(ym[1]) : undefined,
          type: ym ? clean(ym[2]) : yText,
          summary: clean(art.querySelector('.mp-lib-study-x')?.textContent || ''),
          citation: clean(cite?.textContent || ''),
          doi: more ? clean(more.getAttribute('href')).replace(/^https?:\/\/(dx\.)?doi\.org\//, '') : undefined,
        });
      }
    }
    const more = sec.querySelector(`ul[id^="topic-more-"]`);
    if (more) {
      for (const a of more.querySelectorAll('a[href*="/en/learn/research/"]')) {
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/en\/learn\/research\/([a-z0-9-]+)\//);
        if (m) slugs.add(m[1]);
      }
    }
    for (const s of slugs) {
      if (!topicsBySlug.has(s)) topicsBySlug.set(s, []);
      topicsBySlug.get(s).push(name);
      studySlugs.push(s);
    }
  }
  return { topics, topicsBySlug, cards, studySlugs: [...new Set(studySlugs)] };
}

/** Канонический тип дизайна исследования (единый словарь фильтров). */
export function normalizeStudyType(raw, cardType) {
  const src = clean(raw || '');
  const t = src.toLowerCase();
  if (!t) return cardType || undefined;
  if (/non[- ]?randomi[sz]ed/.test(t)) return 'Non-Randomized Study';
  if (/randomi[sz]ed|randomised|\brct\b/.test(t)) return 'RCT';
  if (/meta-?analys/.test(t)) return 'Meta-analysis';
  if (/systematic review/.test(t)) return 'Systematic Review';
  if (/scoping review/.test(t)) return 'Scoping Review';
  if (/narrative review/.test(t)) return 'Narrative Review';
  if (/case[- ]control/.test(t)) return 'Case-Control Study';
  if (/cross[- ]sectional/.test(t)) return 'Cross-Sectional Study';
  if (/cohort/.test(t)) return 'Cohort Study';
  if (/case (report|series)|case series/.test(t)) return 'Case Series';
  if (/pilot/.test(t)) return 'Pilot Study';
  if (/consensus|guideline|expert/.test(t)) return 'Expert Consensus';
  if (/laborator|in vitro|animal study/.test(t)) return 'Laboratory Study';
  return cardType || src;
}

export function parseStudy(html, slug, card) {
  const d = domOf(html);
  const title = clean(d.querySelector('h1')?.textContent) || slug;
  const metaDesc = clean(d.querySelector('meta[name="description"]')?.getAttribute('content') || '');
  let summary = '';
  let studyType = card?.type || '';
  let year = card?.year;
  for (const sec of d.querySelectorAll('section.mp-st')) {
    const h = clean(sec.querySelector('h2')?.textContent);
    if (/if you read nothing else/i.test(h)) {
      summary = clean(sec.querySelector('p')?.textContent || '');
    }
  }
  let kindText = clean(d.querySelector('.mp-sc-kind')?.textContent || '');
  if (!kindText) {
    const masthead = clean(d.querySelector('.mp-sc')?.textContent || '').slice(0, 500);
    const mm = masthead.match(
      /(Randomized Controlled Trial|Randomised Controlled Trial|Randomi[sz]ed[^,.]{0,30}trial|Systematic Review|Meta-analysis|Narrative Review|Scoping Review|Cohort Study|Cross-Sectional Study|Case[- ]Control Study|Case Report\/Series|Case Report|Case Series|Pilot Study|Expert Consensus|Laboratory Study|Non-Randomized Study)[^0-9]{0,10}(\d{4})/,
    );
    if (mm) kindText = `${mm[1]}, ${mm[2]}`;
  }
  const tm = kindText.match(/^(.*),\s*(\d{4})\s*$/);
  if (tm) {
    studyType = normalizeStudyType(tm[1], card?.type);
    year = Number(tm[2]);
  } else if (kindText) {
    studyType = normalizeStudyType(kindText, card?.type);
  } else if (card?.type) {
    studyType = normalizeStudyType(card.type, card.type);
  }
  if (!year) {
    const dp = html.match(/"datePublished":"(\d{4})/);
    if (dp) year = Number(dp[1]);
  }
  let authors = [];
  let journal;
  let doi = card?.doi;
  let pmid;
  let pmcid;
  const categories = [];
  for (const rec of d.querySelectorAll('.mp-st-record > div')) {
    const dt = clean(rec.querySelector('dt')?.textContent);
    const dd = rec.querySelector('dd');
    if (!dt || !dd) continue;
    if (/^authors$/i.test(dt)) {
      authors = clean(dd.textContent)
        .split(/,\s+/)
        .map((s) => clean(s))
        .filter(Boolean);
    } else if (/^journal$/i.test(dt)) {
      journal = clean(dd.textContent).replace(/,\s*\d{4}\s*$/, '');
    } else if (/^doi$/i.test(dt)) {
      doi = clean(dd.textContent) || doi;
    } else if (/^pmid$/i.test(dt)) {
      pmid = clean(dd.textContent);
    } else if (/^pmc$/i.test(dt)) {
      pmcid = clean(dd.textContent);
    } else if (/^research library$/i.test(dt)) {
      for (const li of dd.querySelectorAll('li')) {
        const t = clean(li.textContent);
        if (t) categories.push(t);
      }
    }
  }
  const muscleIds = [
    ...new Set(
      [...d.querySelectorAll('.mp-st-muscle a[href*="/en/muscle/"]')]
        .map((a) => {
          const m = (a.getAttribute('href') || '').match(/\/en\/muscle\/([a-z0-9-]+)\//);
          return m ? m[1] : null;
        })
        .filter(Boolean),
    ),
  ];
  return {
    id: slug,
    slug,
    title,
    authors,
    year,
    journal: journal || undefined,
    doi: doi || undefined,
    pmid: pmid || undefined,
    pmcid: pmcid || undefined,
    studyType: studyType || undefined,
    category: categories[0] || undefined,
    topics: categories,
    muscleIds,
    summary: summary || card?.summary || metaDesc || undefined,
    sourceUrl: `${BASE}/en/learn/research/${slug}/`,
  };
}

export function muscleKeyToSlug(key, knownSlugs) {
  if (!key) return null;
  if (knownSlugs.has(key)) return key;
  const stripped = key.replace(/^(upper|middle|lower|deep|superficial)-/, '');
  if (knownSlugs.has(stripped)) return stripped;
  return null;
}

export function parseExercise(html, slug, cat, detail, knownSlugs) {
  const d = domOf(html);
  const ex = detail?.exercise || {};
  const name = clean(d.querySelector('h1')?.textContent) || clean(cat?.name || ex.name || slug);
  const videoEl = d.querySelector('video');
  const posterSrc = videoEl?.getAttribute('poster') || null;
  const sourceEl = videoEl?.querySelector('source');
  const videoSrc = sourceEl?.getAttribute('src') || videoEl?.getAttribute('src') || null;
  const poster = posterSrc ? mediaRel(posterSrc, 'exercises') : null;
  const video = videoSrc ? mediaRel(videoSrc, 'videos') : null;
  for (const img of d.querySelectorAll('.mp-ex-body img')) {
    mediaRel(img.getAttribute('src'), 'figures');
  }
  const fromTurn = [...d.querySelectorAll('.mp-ex-turn a[href*="/en/muscle/"]')]
    .map((a) => {
      const m = (a.getAttribute('href') || '').match(/\/en\/muscle\/([a-z0-9-]+)\//);
      return m ? m[1] : null;
    })
    .filter(Boolean);
  const keys =
    Array.isArray(ex.muscles) && ex.muscles.length ? ex.muscles : Array.isArray(cat?.muscles) ? cat.muscles : [];
  const fromKeys = keys.map((k) => muscleKeyToSlug(String(k), knownSlugs)).filter(Boolean);
  const muscleIds = [...new Set([...fromTurn, ...fromKeys])];
  const regionsRaw = Array.isArray(cat?.regions) ? cat.regions : Array.isArray(ex.regions) ? ex.regions : [];
  const regions = [...new Set(regionsRaw.flatMap((r) => EXERCISE_REGION_TO_REGIONS[r] || []))];
  const steps = Array.isArray(ex.steps) ? ex.steps.map(clean).filter(Boolean) : [];
  const cautions = Array.isArray(ex.cautions) ? ex.cautions.map(clean).filter(Boolean) : [];
  return {
    id: slug,
    slug,
    name,
    nameRu: undefined,
    description: clean(ex.description || cat?.description || ''),
    steps,
    dose: ex.dosage ? clean(ex.dosage) : undefined,
    cautions,
    progression: ex.progression ? clean(ex.progression) : undefined,
    regression: ex.regression ? clean(ex.regression) : undefined,
    evidence: ex.evidence ? clean(ex.evidence) : undefined,
    muscleIds,
    regions,
    regionKeys: regionsRaw,
    regionLabel: EXERCISE_REGION_RU[regionsRaw[0]] || undefined,
    equipment: Array.isArray(cat?.equipment) ? cat.equipment : [],
    conditions: Array.isArray(cat?.conditions) ? cat.conditions : [],
    video: video || undefined,
    poster: poster || undefined,
    sourceUrl: `${BASE}/en/learn/exercises/${slug}/`,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Referral index (JS chunk of the site)
// ═══════════════════════════════════════════════════════════════════════════

async function fetchReferralIndex(atlasHtml) {
  if (!atlasHtml) {
    errors.push({ url: 'referral-index', error: 'no atlas html' });
    return {};
  }
  const jsRefs = new Set();
  for (const m of atlasHtml.matchAll(/(?:src|href)="(\/assets\/[A-Za-z0-9_.-]+\.js)"/g)) jsRefs.add(m[1]);
  const seen = new Set();
  let level = [...jsRefs];
  for (let hop = 0; hop < 4 && level.length; hop += 1) {
    const texts = [];
    await mapLimit(level, 8, async (ref) => {
      if (seen.has(ref)) return;
      seen.add(ref);
      try {
        const text = await fetchText(`${BASE}${ref}`);
        texts.push({ ref, text });
      } catch {
        /* пропускаем недоступный чанк */
      }
    });
    const names = new Set();
    for (const { text } of texts) {
      for (const m of text.matchAll(/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.js/g)) names.add(m[0]);
    }
    const target = [...names].find((n) => /^atlasReferralIndex-/.test(n));
    if (target) {
      const text = await fetchText(`${BASE}/assets/${target}`);
      const idx = text.indexOf("JSON.parse('");
      if (idx >= 0) {
        const end = text.indexOf("')", idx + 12);
        const raw = text.slice(idx + 12, end).replace(/\\'/g, "'");
        return JSON.parse(raw);
      }
      errors.push({ url: target, error: 'referral index JSON not found in chunk' });
      return {};
    }
    level = [...names].filter((n) => !seen.has(`/assets/${n}`)).map((n) => `/assets/${n}`);
    // ограничиваем: сначала чанки, похожие на нужные
    level.sort(
      (a, b) => Number(/atlas|shared|app-core|startApp/.test(b)) - Number(/atlas|shared|app-core|startApp/.test(a)),
    );
    level = level.slice(0, 60);
  }
  errors.push({ url: 'referral-index', error: 'chunk not discovered' });
  return {};
}

// ═══════════════════════════════════════════════════════════════════════════

async function main() {
  if (args.includes('--samples')) {
    await runSamples();
    return;
  }
  await runFull();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
