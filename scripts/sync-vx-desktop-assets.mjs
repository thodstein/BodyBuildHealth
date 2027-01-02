#!/usr/bin/env node
/**
 * sync-vx-desktop-assets.mjs — VX-04 (волна 34): Windows/desktop-only тяжёлые паки SportsReflector Open.
 *
 * Три донорских репозитория (CC BY 4.0):
 *  - sportsreflector-open-pose-3d        (20 603 кадра 33-точечной 3D-позы, Parquet + web-pose-tracks JSON);
 *  - sportsreflector-open-anatomy        (800 техник, 12 936 активаций мышц, 800 постеров, rigged body.bin);
 *  - sportsreflector-open-gym-animations (полный набор 108 MP4 720×1280 + 108 постеров).
 *
 * Правила (docs/MASTER-PLAN-2026-12-30.md §8.7):
 *  - это НЕ APK/PWA-контент: полные паки — только Windows-версия; бюджет APK не затрагивается;
 *  - desktop/** не трогаем: --fetch пишет в --out (по умолчанию .tmp/vx-desktop-assets/) и отказывает
 *    для защищённых каталогов репозитория (desktop/, public/, src/, docs/, ...);
 *  - --list только читает метаданные GitHub API (размеры/файлы), ничего не скачивает;
 *  - --fetch скачивает все файлы выбранных репозиториев в <out>/<repo-id>/... + manifest.json +
 *    ATTRIBUTION.md; --max-mb — предохранитель общего объёма (отказ до загрузки файлов).
 *
 * Команды:
 *   node scripts/sync-vx-desktop-assets.mjs --list [--max-mb M]
 *   node scripts/sync-vx-desktop-assets.mjs --fetch [--out <dir>] [--max-mb M]
 *   node scripts/sync-vx-desktop-assets.mjs --help
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DESKTOP_ASSETS = [
  {
    id: 'sportsreflector-open-pose-3d',
    repo: 'benjaminpires/sportsreflector-open-pose-3d',
    title: '3D-поза (20 603 кадра, 33 точки) + golden ROM',
    description:
      '20,603 frames of 33-point 3D pose landmarks & joint-angle ROM across 108 gym exercises (Parquet, JSON, CSV)',
  },
  {
    id: 'sportsreflector-open-anatomy',
    repo: 'benjaminpires/sportsreflector-open-anatomy',
    title: '3D-анатомия (800 техник, 12 936 активаций, 800 постеров, body.bin)',
    description:
      'Open 3D muscle anatomy dataset: 800 sports & gym techniques across 32 categories, 12,936 muscle activations, 466 citations & rigged body.bin',
  },
  {
    id: 'sportsreflector-open-gym-animations',
    repo: 'benjaminpires/sportsreflector-open-gym-animations',
    title: '108 MP4 720×1280 + постеры (полный набор)',
    description: '108 free, open-source 3D gym & strength exercise animations (MP4 + posters + muscle metadata)',
  },
];

export const DEFAULT_OUT = '.tmp/vx-desktop-assets';
export const LICENSE_NAME = 'CC BY 4.0';
export const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const SOURCE_URL = 'https://sportsreflector.com/animations';
export const ATTRIBUTION_TEXT = `3D Exercise Animations by SportsReflector (${SOURCE_URL}) — ${LICENSE_NAME}`;

const USER_AGENT = 'BodyBuildHealth-vx-desktop-assets';
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const DOWNLOAD_CONCURRENCY = 6;
const PROTECTED_OUT_DIRS = ['desktop', 'public', 'src', 'docs', 'android', '.git', '.github', 'node_modules', 'dist'];

function formatMb(bytes) {
  return `${(bytes / 1048576).toFixed(2)} МБ`;
}

function formatKbAsMb(kb) {
  return `${(kb / 1024).toFixed(2)} МБ`;
}

function errMessage(e) {
  if (e instanceof Error) {
    const cause = typeof e.cause === 'object' && e.cause && 'code' in e.cause ? ` (${e.cause.code})` : '';
    return `${e.message}${cause}`;
  }
  return String(e);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function isInside(base, target) {
  const b = path.resolve(base);
  const t = path.resolve(target);
  return t === b || t.startsWith(b + path.sep);
}

function isSafeRelPath(rel) {
  if (typeof rel !== 'string' || rel.length === 0 || rel.length > 512) return false;
  if (rel.includes('\\') || rel.includes('..') || rel.startsWith('/')) return false;
  if (/^[A-Za-z]:/.test(rel)) return false;
  if (/[?#\u0000-\u001f\u007f]/.test(rel)) return false;
  return rel.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

function extOf(rel) {
  const base = rel.slice(rel.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '(none)';
  return base.slice(dot + 1).toLowerCase();
}

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

async function requestJson(url, label) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(45000),
      });
      if (!res.ok) {
        const hint =
          res.status === 403
            ? ' (возможно, лимит GitHub API или доступ ограничен)'
            : res.status === 404
              ? ' (репозиторий/ветка не найдены)'
              : res.status === 429
                ? ' (слишком много запросов)'
                : '';
        const err = new Error(`HTTP ${res.status}${hint}`);
        err.retryable = res.status === 429 || res.status >= 500;
        throw err;
      }
      return await res.json();
    } catch (e) {
      lastError = e;
      const retryable = e && typeof e === 'object' && 'retryable' in e ? e.retryable === true : true;
      if (!retryable) break;
      if (attempt < 3) await sleep(400 * attempt);
    }
  }
  throw new Error(`${label}: сеть недоступна или ошибка ответа — ${errMessage(lastError)}`);
}

async function readBodyLimited(res, maxBytes) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error(`файл больше лимита: ${total} Б > ${maxBytes} Б`);
        }
        chunks.push(Buffer.from(value));
      }
    }
    return Buffer.concat(chunks, total);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error(`файл больше лимита: ${buf.length} Б > ${maxBytes} Б`);
  return buf;
}

async function requestBuffer(url, label, maxBytes = MAX_FILE_BYTES) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(120000),
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.retryable = res.status === 429 || res.status >= 500;
        throw err;
      }
      const declared = Number(res.headers.get('content-length') || 0);
      if (Number.isFinite(declared) && declared > maxBytes) {
        throw new Error(`файл больше лимита: ${declared} Б > ${maxBytes} Б`);
      }
      return await readBodyLimited(res, maxBytes);
    } catch (e) {
      lastError = e;
      const msg = errMessage(e);
      if (msg.startsWith('файл больше лимита')) break;
      const retryable = e && typeof e === 'object' && 'retryable' in e ? e.retryable === true : true;
      if (!retryable) break;
      if (attempt < 3) await sleep(400 * attempt);
    }
  }
  throw new Error(`не удалось скачать ${label}: ${errMessage(lastError)}`);
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

function parseArgs(argv) {
  const opts = { mode: null, out: null, maxMb: null, help: false };
  const setMode = (mode) => {
    if (opts.mode && opts.mode !== mode) throw new Error(`нельзя совмещать --${opts.mode} и --${mode}`);
    if (opts.mode === mode) throw new Error(`флаг --${mode} указан дважды`);
    opts.mode = mode;
  };
  const readValue = (arg, i) => {
    const eq = arg.indexOf('=');
    if (eq >= 0) return { value: arg.slice(eq + 1), next: i };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`не указано значение для ${arg}`);
    return { value, next: i + 1 };
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--list' || arg === '--fetch') {
      setMode(arg.slice(2));
      continue;
    }
    if (arg === '--out' || arg.startsWith('--out=')) {
      const { value, next } = readValue(arg, i);
      if (value.trim() === '') throw new Error('--out ожидает путь к директории');
      opts.out = value.trim();
      i = next;
      continue;
    }
    if (arg === '--max-mb' || arg.startsWith('--max-mb=')) {
      const { value, next } = readValue(arg, i);
      const n = Number(value.replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0) throw new Error(`--max-mb ожидает положительное число, получено «${value}»`);
      opts.maxMb = n;
      i = next;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`неизвестный флаг: ${arg}`);
    throw new Error(`лишний аргумент: ${arg}`);
  }
  return opts;
}

function printHelp() {
  console.log(`VX-04: Windows/desktop-only паки SportsReflector Open (CC BY 4.0).

Использование:
  node scripts/sync-vx-desktop-assets.mjs --list [--max-mb M]
  node scripts/sync-vx-desktop-assets.mjs --fetch [--out <dir>] [--max-mb M]
  node scripts/sync-vx-desktop-assets.mjs --help

Команды:
  --list              перечислить 3 репозитория через GitHub API: ветка, размер репозитория (size),
                      число файлов, суммарный объём блобов дерева, разбивка по расширениям (сеть,
                      ничего не скачивает). С --max-mb — вердикт влезает/отказ для ориентира.
  --fetch             скачать все файлы трёх репозиториев в <out>/<repo-id>/... + manifest.json
                      (bytes/sha256) + ATTRIBUTION.md (сеть). По умолчанию out = ${DEFAULT_OUT}
                      (относительно корня репозитория). desktop/** и public/** не используются:
                      это отдельный desktop-only пак для Windows-версии, бюджет APK не затрагивается.
  --out <dir>         директория загрузки (только с --fetch); защищённые каталоги репозитория
                      (${PROTECTED_OUT_DIRS.join(', ')}) запрещены.
  --max-mb M          предохранитель общего объёма, МБ: при --fetch отказ до загрузки файлов,
                      если суммарный объём паков больше M.

Доноры (${LICENSE_NAME}):
${DESKTOP_ASSETS.map((r) => `  ${r.repo} — ${r.title}`).join('\n')}
Ссылка: ${SOURCE_URL}
Атрибуция: ${ATTRIBUTION_TEXT}`);
}

async function loadListings() {
  const listings = [];
  for (const spec of DESKTOP_ASSETS) {
    const repoInfo = await requestJson(`https://api.github.com/repos/${spec.repo}`, `репозиторий ${spec.repo}`);
    const branch = repoInfo && typeof repoInfo.default_branch === 'string' ? repoInfo.default_branch : '';
    if (!branch || !/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes('..')) {
      throw new Error(`не удалось определить default_branch репозитория ${spec.repo}`);
    }
    const treeUrl = `https://api.github.com/repos/${spec.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
    const treeInfo = await requestJson(treeUrl, `дерево ${spec.repo}@${branch}`);
    if (!treeInfo || !Array.isArray(treeInfo.tree)) {
      throw new Error(`ответ GitHub API без массива tree для ${spec.repo}@${branch}`);
    }
    if (treeInfo.truncated === true) {
      throw new Error(`дерево ${spec.repo}@${branch} усечено GitHub API — полный набор нельзя получить этим способом`);
    }
    const files = [];
    const ext = new Map();
    let totalBytes = 0;
    for (const node of treeInfo.tree) {
      if (!node || node.type !== 'blob' || typeof node.path !== 'string') continue;
      if (!isSafeRelPath(node.path)) throw new Error(`небезопасный путь в дереве ${spec.repo}: ${node.path}`);
      const bytes = typeof node.size === 'number' && Number.isFinite(node.size) && node.size >= 0 ? node.size : 0;
      files.push({ path: node.path, bytes });
      totalBytes += bytes;
      const e = extOf(node.path);
      const cur = ext.get(e) || { count: 0, bytes: 0 };
      cur.count += 1;
      cur.bytes += bytes;
      ext.set(e, cur);
    }
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const extBreakdown = Array.from(ext.entries())
      .map(([extension, value]) => ({ extension, count: value.count, bytes: value.bytes }))
      .sort((a, b) => b.bytes - a.bytes || (a.extension < b.extension ? -1 : 1));
    listings.push({
      spec,
      branch,
      repoSizeKB: typeof repoInfo.size === 'number' && Number.isFinite(repoInfo.size) ? repoInfo.size : 0,
      files,
      totalBytes,
      extBreakdown,
    });
  }
  return listings;
}

function printList(listings, maxMb) {
  console.log(
    'VX-04: desktop-only паки SportsReflector Open (CC BY 4.0) — Windows-версия, APK/PWA-бюджет не затрагивается',
  );
  console.log(`Донор: https://github.com/benjaminpires (${LICENSE_NAME}: ${LICENSE_URL}); ${SOURCE_URL}`);
  console.log('');
  console.log(
    [
      pad('repo', 40),
      pad('branch', 7),
      pad('repo.size', 11),
      pad('файлов', 7),
      pad('blobs', 11),
      'состав (Топ-4 расширения по объёму)',
    ].join(' | '),
  );
  console.log('-'.repeat(150));
  let totalFiles = 0;
  let totalBytes = 0;
  for (const item of listings) {
    totalFiles += item.files.length;
    totalBytes += item.totalBytes;
    const breakdown = item.extBreakdown
      .slice(0, 4)
      .map((e) => `${e.extension}:${e.count} (${formatMb(e.bytes)})`)
      .join(', ');
    console.log(
      [
        pad(item.spec.repo, 40),
        pad(item.branch, 7),
        pad(`≈${formatKbAsMb(item.repoSizeKB)}`, 11),
        pad(item.files.length, 7),
        pad(formatMb(item.totalBytes), 11),
        breakdown,
      ].join(' | '),
    );
  }
  console.log('-'.repeat(150));
  console.log(
    `Итого: ${listings.length} репозитория, ${totalFiles} файлов, суммарно по дереву ${formatMb(totalBytes)} (${totalBytes} Б)`,
  );
  console.log(
    'Примечание: repo.size — оценка GitHub (size в КиБ, сжатые объекты); «blobs» — фактическая сумма размеров файлов дерева.',
  );
  console.log('');
  for (const item of listings) {
    console.log(`  ${item.spec.id}: ${item.spec.title}`);
    console.log(`    ${item.spec.description}`);
  }
  if (typeof maxMb === 'number') {
    const limitBytes = Math.floor(maxMb * 1048576);
    console.log('');
    console.log(
      totalBytes <= limitBytes
        ? ` --max-mb ${maxMb}: влезает (${formatMb(totalBytes)} ≤ ${formatMb(limitBytes)})`
        : ` --max-mb ${maxMb}: отказ (${formatMb(totalBytes)} > ${formatMb(limitBytes)}) — --fetch откажет до загрузки файлов`,
    );
  }
  console.log('');
  console.log(
    `Загрузка: node scripts/sync-vx-desktop-assets.mjs --fetch [--out <dir>] (по умолчанию ${DEFAULT_OUT}; desktop/** не трогается)`,
  );
}

function resolveOutDir(outRaw) {
  const out = outRaw ? path.resolve(process.cwd(), outRaw) : path.join(ROOT, ...DEFAULT_OUT.split('/'));
  for (const forbidden of PROTECTED_OUT_DIRS) {
    const protectedDir = path.join(ROOT, forbidden);
    if (out === protectedDir || isInside(protectedDir, out)) {
      throw new Error(
        `отказ до сети: --out не может указывать внутрь ${forbidden}/ (защищённый каталог репозитория; desktop/** не трогаем); укажите ${DEFAULT_OUT} или папку вне репозитория`,
      );
    }
  }
  if (out === ROOT) throw new Error('отказ до сети: --out не может совпадать с корнем репозитория');
  if (fs.existsSync(out) && !fs.statSync(out).isDirectory()) {
    throw new Error(`отказ до сети: --out существует и не является директорией: ${out}`);
  }
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0 && !fs.existsSync(path.join(out, 'manifest.json'))) {
    throw new Error(
      `отказ до сети: ${out} уже существует и не пуста (нет manifest.json — не результат --fetch); не перезаписываю`,
    );
  }
  return out;
}

function directoryBytes(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const p = path.join(current, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile()) total += fs.statSync(p).size;
    }
  };
  walk(dir);
  return total;
}

function buildAttributionMarkdown(manifest) {
  return `# Атрибуция: SportsReflector Open — desktop-only ассеты (VX-04, Windows-версия)

- Ссылка: ${SOURCE_URL}
- Лицензия: ${LICENSE_NAME} — ${LICENSE_URL}
- Атрибуция: ${ATTRIBUTION_TEXT}
- Дата загрузки (UTC): ${manifest.generatedAt}
- Итого: ${manifest.repos.length} репозитория, ${manifest.totalFiles} файлов, ${formatMb(manifest.totalBytes)}

## Репозитории

${manifest.repos
  .map(
    (r) =>
      `- **${r.id}** — https://github.com/${r.repo} (ветка \`${r.branch}\`), лицензия ${r.license}, файлов: ${r.files.length}, объём: ${formatMb(r.totalBytes)}`,
  )
  .join('\n')}

## Назначение и ограничения

- Паки **desktop-only**: предназначены для Windows-версии приложения (отдельная дорожка владельца Windows);
  подключение к \`desktop/**\` в этой волне не выполнялось, файлы \`desktop/**\` не изменялись.
- В APK/PWA/TG эти паки не входят и бюджет §8.7 MASTER-PLAN-2026-12-30 не затрагивают.
- Содержимое — ориентир/справочный контент донора (3D-поза, анатомия, анимации), не диагноз и не
  автоматическая оценка техники; golden ROM и правила — эвристики донора.
- Получено через \`scripts/sync-vx-desktop-assets.mjs --fetch\`; \`manifest.json\` содержит bytes/sha256 каждого файла.
`;
}

async function fetchAll(opts) {
  const outDir = resolveOutDir(opts.out);
  const limitBytes = typeof opts.maxMb === 'number' ? Math.floor(opts.maxMb * 1048576) : null;
  console.log(`[vx-desktop] --fetch: ${DESKTOP_ASSETS.length} репозитория → ${outDir}`);
  const listings = await loadListings();
  const totalFiles = listings.reduce((sum, item) => sum + item.files.length, 0);
  const totalBytes = listings.reduce((sum, item) => sum + item.totalBytes, 0);
  console.log(
    `[vx-desktop] метаданные: ${listings.length} репо, ${totalFiles} файлов, ${formatMb(totalBytes)} (${totalBytes} Б)`,
  );
  if (limitBytes !== null && totalBytes > limitBytes) {
    throw new Error(
      `отказ до загрузки файлов: суммарный объём ${formatMb(totalBytes)} > --max-mb ${opts.maxMb} (${formatMb(limitBytes)}); снимите --max-mb или увеличьте лимит (это desktop-only набор, не APK-бюджет)`,
    );
  }
  for (const item of listings) {
    const huge = item.files.find((f) => f.bytes > MAX_FILE_BYTES);
    if (huge) {
      throw new Error(`отказ: файл ${item.spec.id}/${huge.path} больше ${MAX_FILE_BYTES} Б`);
    }
  }
  const parent = path.dirname(outDir);
  fs.mkdirSync(parent, { recursive: true });
  if (fs.existsSync(parent) && fs.lstatSync(parent).isSymbolicLink()) {
    throw new Error('родительская папка --out не должна быть симлинком');
  }
  const tempDir = path.join(parent, `.${path.basename(outDir)}.tmp-${process.pid}-${Date.now()}`);
  try {
    fs.mkdirSync(tempDir, { recursive: true });
    const manifestRepos = [];
    for (const item of listings) {
      const base = `https://raw.githubusercontent.com/${item.spec.repo}/${encodeURIComponent(item.branch)}/`;
      const repoDir = path.join(tempDir, item.spec.id);
      let done = 0;
      let repoBytes = 0;
      const files = await mapLimit(item.files, DOWNLOAD_CONCURRENCY, async (file) => {
        const url = `${base}${file.path.split('/').map(encodeURIComponent).join('/')}`;
        const buf = await requestBuffer(url, `${item.spec.id}/${file.path}`, MAX_FILE_BYTES);
        if (file.bytes > 0 && buf.length !== file.bytes) {
          throw new Error(
            `размер ${item.spec.id}/${file.path} (${buf.length} Б) не совпал с деревом (${file.bytes} Б)`,
          );
        }
        const dest = path.join(repoDir, ...file.path.split('/'));
        if (!isInside(repoDir, dest)) throw new Error(`путь вне папки репозитория: ${file.path}`);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        repoBytes += buf.length;
        done += 1;
        if (done % 50 === 0 || done === item.files.length) {
          console.log(`[vx-desktop]   ${item.spec.id}: ${done}/${item.files.length} файлов, ${formatMb(repoBytes)}`);
        }
        return { path: file.path, bytes: buf.length, sha256: sha256(buf) };
      });
      manifestRepos.push({
        id: item.spec.id,
        repo: item.spec.repo,
        repoUrl: `https://github.com/${item.spec.repo}`,
        branch: item.branch,
        license: LICENSE_NAME,
        licenseUrl: LICENSE_URL,
        sourceUrl: SOURCE_URL,
        repoSizeKB: item.repoSizeKB,
        totalBytes: repoBytes,
        files,
      });
    }
    const manifest = {
      version: 1,
      pack: 'sportsreflector-desktop-assets',
      generatedAt: new Date().toISOString(),
      license: LICENSE_NAME,
      licenseUrl: LICENSE_URL,
      attribution: ATTRIBUTION_TEXT,
      sourceUrl: SOURCE_URL,
      desktopOnly: true,
      totalFiles,
      totalBytes,
      repos: manifestRepos,
    };
    fs.writeFileSync(path.join(tempDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    fs.writeFileSync(path.join(tempDir, 'ATTRIBUTION.md'), buildAttributionMarkdown(manifest));
    if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true });
    fs.renameSync(tempDir, outDir);
    const dirBytes = directoryBytes(outDir);
    console.log(
      `[vx-desktop] --fetch готово: ${outDir} — ${manifestRepos.length} репо, ${totalFiles} файлов, ${formatMb(dirBytes)} (${dirBytes} Б; с manifest.json/ATTRIBUTION.md)`,
    );
    console.log(
      '[vx-desktop] Напоминание: это desktop-only контент для Windows-версии; desktop/** и APK/PWA-бюджет не затронуты.',
    );
  } finally {
    if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (!opts.mode) {
    printHelp();
    process.exitCode = 1;
    return;
  }
  if (opts.mode !== 'fetch' && opts.out) throw new Error('--out используется только с --fetch');
  if (opts.mode === 'list') {
    const listings = await loadListings();
    printList(listings, opts.maxMb);
    return;
  }
  await fetchAll(opts);
}

const isCli = (() => {
  try {
    const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
    const self = fileURLToPath(import.meta.url);
    return process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self;
  } catch {
    return false;
  }
})();

if (isCli) {
  main().catch((e) => {
    console.error(`[vx-desktop] FAILED: ${errMessage(e)}`);
    process.exit(1);
  });
}
