#!/usr/bin/env node
/**
 * sync-exercise-media-pack.mjs — D-22: загрузка ОПЦИОНАЛЬНЫХ внешних медиа-паков упражнений
 * (волна 31). Зеркалит каталог src/data/exercise-media-packs.ts (паритет проверяется тестом
 * src/engines/studios/__tests__/exercise-media-packs.test.ts).
 *
 * Правила (docs/MASTER-PLAN-2026-12-30.md §8.7):
 *  - APK/PWA-бюджет: выборочно 2–4 МБ (лимит по умолчанию 4 МБ, флаг --max-mb);
 *  - policy 'desktop-only' и паки больше лимита — отказ ДО сети (только Windows-версия/внешний пак);
 *  - по умолчанию паки НЕ подключены (status: metadata-only); --fetch запускается только явно;
 *  - загрузка идёт во временную папку и переносится в public/exercise-media/<id> только целиком;
 *  - public/exercise-media/** должен быть исключён из PWA precache (vite.config.ts globIgnores) —
 *    при отсутствии исключения --fetch печатает предупреждение.
 *
 * Команды:
 *   --list                        таблица паков (офлайн)
 *   --dry-run <packId>            план загрузки без сети (папка, лимит, URL манифеста GitHub, оценка)
 *   --fetch <packId> [--limit N] [--max-mb M]   скачать манифест/файлы донора (сеть!)
 *   --help                        справка
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_MEDIA_ROOT = path.join(ROOT, 'public', 'exercise-media');
const VITE_CONFIG = path.join(ROOT, 'vite.config.ts');

export const APK_MAX_MB = 4;
const MAX_INDEX_ITEMS = 20000;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const ALLOWED_EXT = new Set(['gif', 'png', 'jpg', 'webp', 'glb', 'json']);
const SKIP_BASENAMES = new Set(['package.json', 'package-lock.json', 'tsconfig.json', 'jsconfig.json']);
const SKIP_PATH_PARTS = ['node_modules/', '.git/', '.github/', 'dist/', 'build/', '.next/', 'coverage/'];
const USER_AGENT = 'BodyBuildHealth-exercise-media-pack';

/** Каталог паков: метаданные совпадают с src/data/exercise-media-packs.ts + реальные GitHub URL. */
const PACKS = [
  {
    id: 'exercisedb',
    name: 'ExerciseDB (exercisedb-api)',
    donorRepo: 'ExerciseDB/exercisedb-api',
    donorRepoUrl: 'https://github.com/ExerciseDB/exercisedb-api',
    license: 'AGPL-3.0',
    licenseNote:
      'Код API — AGPL-3.0 (docs/OPEN-SOURCE-DONORS-2026-12-30.md:48); 11 000+ упражнений (видео/GIF) — проверять условия данных перед загрузкой, часть доступа идёт через RapidAPI/подписку (docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:84). AGPL-код в приложение не копировать.',
    format: 'JSON метаданные + видео/GIF/изображения',
    approxSizeMb: 5500,
    approxSizeNote: 'оценка (не измерено): ~11 000 позиций × ~0,5 МБ средний видео/GIF-файл',
    itemsCount: 11000,
    itemsCountNote: 'по данным репозитория/доков: 11 000+ упражнений (видео/GIF)',
    attributionText: 'ExerciseDB — ExerciseDB/exercisedb-api (AGPL-3.0), https://github.com/ExerciseDB/exercisedb-api',
    policy: 'desktop-only',
    status: 'metadata-only',
    apiRepoUrl: 'https://api.github.com/repos/ExerciseDB/exercisedb-api',
    apiTreeUrlTemplate: 'https://api.github.com/repos/ExerciseDB/exercisedb-api/git/trees/{branch}?recursive=1',
    rawBaseUrlTemplate: 'https://raw.githubusercontent.com/ExerciseDB/exercisedb-api/{branch}/',
  },
  {
    id: 'hasaneyldrm',
    name: 'hasaneyldrm/exercises-dataset (GIF)',
    donorRepo: 'hasaneyldrm/exercises-dataset',
    donorRepoUrl: 'https://github.com/hasaneyldrm/exercises-dataset',
    license: 'NOASSERTION (данные/инструкции — MIT; медиа — © Gym visual)',
    licenseNote:
      'По анализу docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:78: данные/инструкции — MIT (вкл. RU), GIF — © Gym visual «with permission», нужна атрибуция и соблюдение их T&C. В docs/VISUAL-DONORS-2027-01-01.md:69 также указаны 3D MP4/WebP (849+) — состав сверить перед загрузкой.',
    format: 'GIF 180×180 (+ миниатюры) + JSON метаданные',
    approxSizeMb: 128,
    approxSizeNote: 'по данным анализа 25.12.2026: 1 324 GIF 180×180 + миниатюры ≈128 МБ (не перепроверялось)',
    itemsCount: 1324,
    itemsCountNote: 'по данным репозитория/доков: 1 324 упражнения (GIF)',
    attributionText:
      'hasaneyldrm/exercises-dataset — данные/инструкции MIT, GIF © Gym visual (https://gymvisual.com/), https://github.com/hasaneyldrm/exercises-dataset',
    policy: 'selective',
    status: 'metadata-only',
    apiRepoUrl: 'https://api.github.com/repos/hasaneyldrm/exercises-dataset',
    apiTreeUrlTemplate: 'https://api.github.com/repos/hasaneyldrm/exercises-dataset/git/trees/{branch}?recursive=1',
    rawBaseUrlTemplate: 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/{branch}/',
  },
  {
    id: 'repdb',
    name: 'RepDB/exercise-dataset',
    donorRepo: 'RepDB/exercise-dataset',
    donorRepoUrl: 'https://github.com/RepDB/exercise-dataset',
    license: 'NOASSERTION (free tier с атрибуцией)',
    licenseNote:
      'По анализу docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:81: free tier с атрибуцией, видео нет (анимации — платно, $499). Точные условия лицензии и атрибуции сверить перед загрузкой.',
    format: 'JSON (708 упражнений) + 512px изображения (старт/пик, WebP)',
    approxSizeMb: 55,
    approxSizeNote: 'оценка (не измерено): 708 JSON + ~2 изображения 512px на упражнение',
    itemsCount: 708,
    itemsCountNote: 'по данным репозитория/доков: 708 упражнений (JSON + 512px изображения)',
    attributionText:
      'RepDB/exercise-dataset — free tier с атрибуцией (условия уточнить), https://github.com/RepDB/exercise-dataset',
    policy: 'selective',
    status: 'metadata-only',
    apiRepoUrl: 'https://api.github.com/repos/RepDB/exercise-dataset',
    apiTreeUrlTemplate: 'https://api.github.com/repos/RepDB/exercise-dataset/git/trees/{branch}?recursive=1',
    rawBaseUrlTemplate: 'https://raw.githubusercontent.com/RepDB/exercise-dataset/{branch}/',
  },
  {
    id: 'workout-motions',
    name: 'Workout-Motions/3d-exercise-db (3D)',
    donorRepo: 'Workout-Motions/3d-exercise-db',
    donorRepoUrl: 'https://github.com/Workout-Motions/3d-exercise-db',
    license: 'NOASSERTION (коммерческие данные — от $49)',
    licenseNote:
      'По анализу docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md:83: 1 500+ 3D MP4 — коммерческая лицензия от $49; публичный репозиторий не даёт права на распространение — не скачивать без покупки и проверки условий.',
    format: '3D-анимации MP4',
    approxSizeMb: 1500,
    approxSizeNote: 'оценка (не измерено): 1 500+ 3D-анимаций × ~1 МБ',
    itemsCount: 1500,
    itemsCountNote: 'по данным репозитория/доков: 1 500+ 3D-анимаций упражнений',
    attributionText:
      'Workout-Motions/3d-exercise-db — коммерческая лицензия (от $49), https://github.com/Workout-Motions/3d-exercise-db',
    policy: 'desktop-only',
    status: 'metadata-only',
    apiRepoUrl: 'https://api.github.com/repos/Workout-Motions/3d-exercise-db',
    apiTreeUrlTemplate: 'https://api.github.com/repos/Workout-Motions/3d-exercise-db/git/trees/{branch}?recursive=1',
    rawBaseUrlTemplate: 'https://raw.githubusercontent.com/Workout-Motions/3d-exercise-db/{branch}/',
  },
  {
    id: 'workout-guide',
    name: 'bryllim/workout-guide (иллюстрации)',
    donorRepo: 'bryllim/workout-guide',
    donorRepoUrl: 'https://github.com/bryllim/workout-guide',
    license: 'MIT',
    licenseNote:
      'По docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md:183 — MIT; проверить лицензию каждого изображения (иллюстрации могут иметь отдельные условия) и бюджет APK перед подключением.',
    format: 'иллюстрации упражнений (изображения) + npm-пакет (Astro)',
    approxSizeMb: 18,
    approxSizeNote: 'оценка (не измерено): 302 иллюстрации × ~60 КБ',
    itemsCount: 302,
    itemsCountNote: 'по данным репозитория/доков: 302 открытые иллюстрации упражнений',
    attributionText: 'bryllim/workout-guide — MIT, https://github.com/bryllim/workout-guide',
    policy: 'selective',
    status: 'metadata-only',
    apiRepoUrl: 'https://api.github.com/repos/bryllim/workout-guide',
    apiTreeUrlTemplate: 'https://api.github.com/repos/bryllim/workout-guide/git/trees/{branch}?recursive=1',
    rawBaseUrlTemplate: 'https://raw.githubusercontent.com/bryllim/workout-guide/{branch}/',
  },
];

function formatMb(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '?';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Бюджет APK/PWA (§8.7) — та же логика и формулировки, что в exercise-media-packs.engine.ts. */
export function budgetReport(pack, limitMb = APK_MAX_MB) {
  const limit = typeof limitMb === 'number' && Number.isFinite(limitMb) && limitMb > 0 ? limitMb : APK_MAX_MB;
  const estimatedMb = pack.approxSizeMb;
  if (pack.policy === 'desktop-only') {
    return {
      allowed: false,
      estimatedMb,
      reason: `desktop-only: полный пак (≈${formatMb(estimatedMb)} МБ) не для APK/PWA — только Windows-версия (desktop) и внешняя загрузка (§8.7)`,
    };
  }
  if (estimatedMb > limit) {
    return {
      allowed: false,
      estimatedMb,
      reason: `не влезает в APK-бюджет: ≈${formatMb(estimatedMb)} МБ > лимит ${formatMb(limit)} МБ (§8.7: выборочно 2–4 МБ)`,
    };
  }
  return {
    allowed: true,
    estimatedMb,
    reason: `влезает в APK-бюджет: ≈${formatMb(estimatedMb)} МБ ≤ лимит ${formatMb(limit)} МБ (нужен явный opt-in, status: metadata-only)`,
  };
}

function packFolderRel(packId) {
  return `public/exercise-media/${packId}`;
}

function isPrecacheExcluded() {
  try {
    const cfg = fs.readFileSync(VITE_CONFIG, 'utf8');
    const match = /globIgnores\s*:\s*\[([^\]]*)\]/.exec(cfg);
    if (!match) return false;
    return /['"](?:\*\*\/)?exercise-media\/\*\*['"]/.test(match[1]);
  } catch {
    return false;
  }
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

function printHelp() {
  console.log(`Медиа-паки упражнений (D-22, волна 31) — опциональные внешние паки, по умолчанию НЕ подключены.

Использование:
  node scripts/sync-exercise-media-pack.mjs --list
  node scripts/sync-exercise-media-pack.mjs --dry-run <packId> [--max-mb M] [--limit N]
  node scripts/sync-exercise-media-pack.mjs --fetch <packId> [--limit N] [--max-mb M]
  node scripts/sync-exercise-media-pack.mjs --help

Команды:
  --list              таблица паков (офлайн): id, имя, лицензия, ≈размер, политика, бюджет APK
  --dry-run <packId>  план загрузки без сети: папка, лимит, URL манифеста GitHub, оценка
  --fetch <packId>    скачать манифест/файлы донора в public/exercise-media/<id> (сеть!)
                      --limit N   максимум файлов (<= ${MAX_INDEX_ITEMS})
                      --max-mb M  лимит объёма в МБ (по умолчанию ${APK_MAX_MB}; desktop-only отклоняются всегда)

Папка пака: public/exercise-media/<packId> (существующие brick/clip/namnq/posters/talktofit не затрагиваются).
Перед реальной загрузкой: проверить лицензию донора и что public/exercise-media/** исключён из precache
(vite.config.ts → VitePWA.workbox.globIgnores).`);
}

function parseArgs(argv) {
  const opts = { mode: null, packId: null, limit: null, maxMb: null, help: false };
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
    if (arg === '--list') {
      setMode('list');
      continue;
    }
    if (arg === '--dry-run' || arg === '--fetch') {
      setMode(arg === '--dry-run' ? 'dry-run' : 'fetch');
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--') || value.trim() === '') {
        throw new Error(`не указан id пака для ${arg}`);
      }
      opts.packId = value.trim();
      i += 1;
      continue;
    }
    if (arg === '--limit' || arg.startsWith('--limit=')) {
      const { value, next } = readValue(arg, i);
      if (!/^\d+$/.test(value)) throw new Error(`--limit ожидает целое число, получено «${value}»`);
      const n = Number(value);
      if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--limit должен быть >= 1, получено «${value}»`);
      if (n > MAX_INDEX_ITEMS) throw new Error(`--limit не может превышать ${MAX_INDEX_ITEMS} (лимит индекса)`);
      opts.limit = n;
      i = next;
      continue;
    }
    if (arg === '--max-mb' || arg.startsWith('--max-mb=')) {
      const { value, next } = readValue(arg, i);
      const normalized = value.replace(',', '.');
      const n = Number(normalized);
      if (!Number.isFinite(n) || n <= 0) throw new Error(`--max-mb ожидает положительное число, получено «${value}»`);
      opts.maxMb = n;
      i = next;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`неизвестный флаг: ${arg}`);
    throw new Error(`лишний аргумент: ${arg} (id пака передаётся после --dry-run/--fetch)`);
  }
  return opts;
}

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function printList(limitMb) {
  const limit = limitMb ?? APK_MAX_MB;
  console.log(`Медиа-паки упражнений (D-22, волна 31) — status: metadata-only, по умолчанию НЕ подключены`);
  console.log(`Лимит APK/PWA-бюджета: ${formatMb(limit)} МБ (§8.7 MASTER-PLAN-2026-12-30: выборочно 2–4 МБ)`);
  console.log('');
  const header = [
    pad('id', 16),
    pad('имя', 36),
    pad('лицензия', 62),
    pad('≈размер', 11),
    pad('политика', 13),
    'бюджет APK',
  ].join(' | ');
  console.log(header);
  console.log('-'.repeat(120));
  for (const pack of PACKS) {
    const budget = budgetReport(pack, limit);
    console.log(
      [
        pad(pack.id, 16),
        pad(pack.name, 36),
        pad(pack.license, 62),
        pad(`≈${formatMb(pack.approxSizeMb)} МБ`, 11),
        pad(pack.policy, 13),
        budget.allowed ? 'allowed' : 'denied',
      ].join(' | '),
    );
  }
  console.log('');
  console.log('Размеры — оценка/по данным репозитория (детали в approxSizeNote, src/data/exercise-media-packs.ts).');
  console.log('Причины решений бюджета:');
  for (const pack of PACKS) {
    const budget = budgetReport(pack, limit);
    console.log(`  ${pack.id}: ${budget.allowed ? 'allowed' : 'denied'} — ${budget.reason}`);
  }
  console.log('');
  console.log(
    isPrecacheExcluded()
      ? 'Precache: public/exercise-media/** исключён из PWA precache (vite.config.ts globIgnores).'
      : 'ВНИМАНИЕ: public/exercise-media/** НЕ исключён из PWA precache (vite.config.ts globIgnores).',
  );
}

function printDryRun(pack, opts) {
  const limitMb = opts.maxMb ?? APK_MAX_MB;
  const budget = budgetReport(pack, limitMb);
  console.log(`[exercise-media-pack] dry-run (без сети): ${pack.id}`);
  console.log(`  имя: ${pack.name}`);
  console.log(`  донор: ${pack.donorRepo} — ${pack.donorRepoUrl}`);
  console.log(`  лицензия: ${pack.license}`);
  console.log(`  лицензия (примечание): ${pack.licenseNote}`);
  console.log(`  формат: ${pack.format}`);
  console.log(`  политика: ${pack.policy}; статус: ${pack.status}`);
  console.log(`  папка назначения: ${packFolderRel(pack.id)}`);
  console.log(
    `  лимит: ${formatMb(limitMb)} МБ (APK/PWA-бюджет §8.7${opts.maxMb != null ? ', переопределён --max-mb' : ''})`,
  );
  console.log(`  бюджет: ${budget.allowed ? 'allowed' : 'denied'} — ${budget.reason}`);
  console.log(`  оценка объёма: ≈${formatMb(pack.approxSizeMb)} МБ — ${pack.approxSizeNote}`);
  console.log(`  единиц контента: ${pack.itemsCount} — ${pack.itemsCountNote}`);
  console.log('  что будет скачано (--fetch, только по явному запуску):');
  console.log(`    манифест репозитория (GitHub API): ${pack.apiRepoUrl}`);
  console.log(`    дерево файлов (GitHub API):        ${pack.apiTreeUrlTemplate}`);
  console.log(`    файлы (raw):                       ${pack.rawBaseUrlTemplate}<path>`);
  console.log(
    `    фильтр: расширения ${[...ALLOWED_EXT].join('/')}; исключаются ${SKIP_BASENAMES.size} служебных JSON и каталоги node_modules/.git/dist/build`,
  );
  console.log(
    `    лимит файлов: ${opts.limit ?? 'без --limit (но не более ' + MAX_INDEX_ITEMS + ' записей индекса)'}; объём: не более ${formatMb(limitMb)} МБ`,
  );
  console.log(
    '    запись: временная папка в public/exercise-media/ → проверка → перенос в целевую папку; index.json + ATTRIBUTION.md',
  );
  console.log(
    '    отказы до сети: policy desktop-only; оценка объёма больше лимита; существующая папка без index.json',
  );
  console.log('  атрибуция:');
  console.log(`    ${pack.attributionText}`);
  console.log(
    isPrecacheExcluded()
      ? '  precache: public/exercise-media/** исключён из PWA precache (vite.config.ts globIgnores).'
      : '  ВНИМАНИЕ: public/exercise-media/** НЕ исключён из PWA precache — добавьте "exercise-media/**" в vite.config.ts globIgnores до --fetch.',
  );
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
  const segments = rel.split('/');
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function extOf(rel) {
  const slash = rel.lastIndexOf('/');
  const base = slash >= 0 ? rel.slice(slash + 1) : rel;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

function nameOf(rel) {
  const slash = rel.lastIndexOf('/');
  const base = slash >= 0 ? rel.slice(slash + 1) : rel;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

/** Безопасный уникальный id записи индекса (<= 128 символов, [A-Za-z0-9._-]) — совместим с parseExerciseMediaPackIndex. */
function itemIdFor(relPath, usedIds) {
  const noExt = relPath.replace(/\.[^.]+$/, '');
  const base =
    noExt
      .split('/')
      .join('-')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '')
      .slice(0, 80) || 'item';
  let id = base;
  if (usedIds.has(id)) {
    const hash = crypto.createHash('sha1').update(relPath).digest('hex').slice(0, 8);
    id = `${base.slice(0, 80)}-${hash}`;
    let n = 2;
    while (usedIds.has(id)) id = `${base.slice(0, 70)}-${hash}-${n++}`;
  }
  usedIds.add(id);
  return id;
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
              ? ' (репозиторий/ветка не найдены или приватные)'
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

async function requestBuffer(url, label, maxBytes) {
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

function selectFiles(tree, limit) {
  const candidates = [];
  const seen = new Set();
  for (const node of tree) {
    if (!node || node.type !== 'blob' || typeof node.path !== 'string') continue;
    const rel = node.path;
    if (!isSafeRelPath(rel)) continue;
    if (SKIP_PATH_PARTS.some((part) => rel.startsWith(part) || rel.includes(`/${part}`))) continue;
    const base = rel.slice(rel.lastIndexOf('/') + 1).toLowerCase();
    if (SKIP_BASENAMES.has(base)) continue;
    const ext = extOf(rel);
    if (!ALLOWED_EXT.has(ext)) continue;
    if (seen.has(rel)) continue;
    seen.add(rel);
    const size = typeof node.size === 'number' && Number.isFinite(node.size) && node.size >= 0 ? node.size : null;
    candidates.push({ path: rel, size });
  }
  candidates.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const limited = limit && limit > 0 ? candidates.slice(0, limit) : candidates;
  if (limited.length > MAX_INDEX_ITEMS) {
    throw new Error(
      `в репозитории ${candidates.length} подходящих файлов > лимита индекса ${MAX_INDEX_ITEMS} — задайте --limit`,
    );
  }
  return { candidates, selected: limited };
}

function buildAttributionMarkdown(pack, meta) {
  return `# Атрибуция медиа-пака: ${pack.name}

- id: \`${pack.id}\`
- Донор: ${pack.donorRepo} — ${pack.donorRepoUrl}
- Лицензия: ${pack.license}
- Примечание по лицензии: ${pack.licenseNote}
- Формат: ${pack.format}
- Политика: ${pack.policy}; статус каталога: ${pack.status}
- Ветка: ${meta.branch}
- Дата загрузки (UTC): ${meta.fetchedAt}
- Файлов: ${meta.fileCount}; объём: ${(meta.bytes / 1048576).toFixed(2)} МБ (лимит ${formatMb(meta.limitMb)} МБ${meta.limit ? `, --limit ${meta.limit}` : ''})

## Атрибуция

${pack.attributionText}

## Условия использования

${pack.licenseNote}

Сгенерировано \`scripts/sync-exercise-media-pack.mjs --fetch\`; не редактировать вручную.
Перед подключением пака к приложению проверьте лицензию донора и исключение \`public/exercise-media/**\` из precache.
`;
}

async function fetchPack(pack, opts) {
  const limitMb = opts.maxMb ?? APK_MAX_MB;
  if (pack.policy === 'desktop-only') {
    throw new Error(
      `отказ: пак «${pack.id}» помечен desktop-only — только Windows-версия (desktop) и внешняя загрузка; скачивание в APK/PWA запрещено (лицензия/объём: ${pack.license})`,
    );
  }
  const budget = budgetReport(pack, limitMb);
  if (!budget.allowed) {
    throw new Error(
      `отказ: пак «${pack.id}» — ${budget.reason}. Уменьшите пак через --limit или осознанно поднимите --max-mb`,
    );
  }
  if (!isPrecacheExcluded()) {
    console.warn(
      '[exercise-media-pack] ВНИМАНИЕ: public/exercise-media/** не исключён из precache (vite.config.ts → VitePWA.workbox.globIgnores). Добавьте "exercise-media/**" до реальной загрузки, иначе PWA precache раздуется.',
    );
  }
  const maxBytes = Math.floor(limitMb * 1048576);
  const targetDir = path.join(PUBLIC_MEDIA_ROOT, pack.id);
  if (!isInside(PUBLIC_MEDIA_ROOT, targetDir)) throw new Error(`путь вне public/exercise-media: ${pack.id}`);
  if (fs.existsSync(targetDir) && !fs.existsSync(path.join(targetDir, 'index.json'))) {
    throw new Error(
      `отказ: ${packFolderRel(pack.id)} уже существует и не содержит index.json (не результат --fetch) — не перезаписываю`,
    );
  }

  console.log(`[exercise-media-pack] fetch: ${pack.id} (${pack.name}) — лимит ${formatMb(limitMb)} МБ`);
  console.log(`[exercise-media-pack] манифест: ${pack.apiRepoUrl}`);
  const repoInfo = await requestJson(pack.apiRepoUrl, `репозиторий ${pack.donorRepo}`);
  const branch = repoInfo && typeof repoInfo.default_branch === 'string' ? repoInfo.default_branch : '';
  if (!branch || !/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes('..')) {
    throw new Error(`не удалось определить default_branch репозитория ${pack.donorRepo}`);
  }
  const treeUrl = pack.apiTreeUrlTemplate.replace('{branch}', encodeURIComponent(branch));
  console.log(`[exercise-media-pack] дерево: ${treeUrl}`);
  const treeInfo = await requestJson(treeUrl, `дерево репозитория ${pack.donorRepo}@${branch}`);
  const tree = treeInfo && Array.isArray(treeInfo.tree) ? treeInfo.tree : null;
  if (!tree) throw new Error(`ответ GitHub API без массива tree для ${pack.donorRepo}@${branch}`);
  if (treeInfo.truncated === true) {
    console.warn(
      '[exercise-media-pack] ВНИМАНИЕ: GitHub API вернул усечённое дерево (truncated) — пак может быть неполным; задайте --limit или проверьте вручную',
    );
  }
  const { candidates, selected } = selectFiles(tree, opts.limit);
  if (selected.length === 0) {
    throw new Error(`в репозитории ${pack.donorRepo}@${branch} не найдено файлов gif/png/jpg/webp/glb/json`);
  }
  const knownBytes = selected.reduce((sum, file) => sum + (file.size ?? 0), 0);
  const hasUnknownSize = selected.some((file) => file.size === null);
  console.log(
    `[exercise-media-pack] подходящих файлов: ${candidates.length}; выбрано: ${selected.length}; известный объём: ${(knownBytes / 1048576).toFixed(2)} МБ${hasUnknownSize ? ' (часть размеров неизвестна)' : ''}`,
  );
  if (knownBytes > maxBytes) {
    throw new Error(
      `отказ: выбранные файлы (≈${(knownBytes / 1048576).toFixed(2)} МБ) не влезают в лимит ${formatMb(limitMb)} МБ — уменьшите --limit или поднимите --max-mb`,
    );
  }
  if (selected.some((file) => file.size !== null && file.size > MAX_FILE_BYTES)) {
    throw new Error(`отказ: среди выбранных есть файл больше ${MAX_FILE_BYTES} Б — уменьшите выборку через --limit`);
  }

  const rawBase = pack.rawBaseUrlTemplate.replace('{branch}', encodeURIComponent(branch));
  fs.mkdirSync(PUBLIC_MEDIA_ROOT, { recursive: true });
  if (fs.lstatSync(PUBLIC_MEDIA_ROOT).isSymbolicLink()) {
    throw new Error('public/exercise-media не должен быть симлинком');
  }
  const tempDir = path.join(PUBLIC_MEDIA_ROOT, `.${pack.id}.tmp-${process.pid}-${Date.now()}`);
  const items = [];
  const usedIds = new Set();
  let bytes = 0;
  try {
    fs.mkdirSync(tempDir, { recursive: true });
    for (let i = 0; i < selected.length; i++) {
      const file = selected[i];
      const remaining = maxBytes - bytes;
      if (remaining <= 0) {
        throw new Error(
          `превышен лимит ${formatMb(limitMb)} МБ перед файлом ${file.path} — загрузка остановлена, временная папка удалена`,
        );
      }
      if (file.size !== null && file.size > remaining) {
        throw new Error(
          `превышен лимит ${formatMb(limitMb)} МБ на файле ${file.path} (${file.size} Б > остаток ${remaining} Б) — загрузка остановлена, временная папка удалена`,
        );
      }
      const url = `${rawBase}${file.path.split('/').map(encodeURIComponent).join('/')}`;
      const buf = await requestBuffer(url, file.path, Math.min(remaining, MAX_FILE_BYTES));
      bytes += buf.length;
      if (bytes > maxBytes) {
        throw new Error(
          `превышен лимит ${formatMb(limitMb)} МБ на файле ${file.path} (${(bytes / 1048576).toFixed(2)} МБ) — загрузка остановлена, временная папка удалена`,
        );
      }
      const outPath = path.join(tempDir, ...file.path.split('/'));
      if (!isInside(tempDir, outPath)) throw new Error(`путь вне временной папки: ${file.path}`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, buf);
      if (file.size !== null && file.size !== buf.length) {
        console.warn(
          `[exercise-media-pack] ВНИМАНИЕ: размер ${file.path} (${buf.length} Б) не совпал с деревом GitHub (${file.size} Б)`,
        );
      }
      items.push({
        id: itemIdFor(file.path, usedIds),
        name: nameOf(file.path),
        file: file.path,
        kind: extOf(file.path),
        bytes: buf.length,
        sha256: sha256(buf),
      });
      if ((i + 1) % 25 === 0 || i === selected.length - 1) {
        console.log(
          `[exercise-media-pack] ${pack.id}: ${i + 1}/${selected.length} файлов, ${(bytes / 1048576).toFixed(2)} МБ`,
        );
      }
    }
    const fetchedAt = new Date().toISOString();
    const indexDoc = {
      version: 1,
      packId: pack.id,
      name: pack.name,
      donorRepo: pack.donorRepo,
      donorRepoUrl: pack.donorRepoUrl,
      license: pack.license,
      attribution: pack.attributionText,
      sourceUrl: pack.donorRepoUrl,
      branch,
      fetchedAt,
      limit: opts.limit ?? null,
      fileCount: items.length,
      bytes,
      items,
    };
    fs.writeFileSync(path.join(tempDir, 'index.json'), `${JSON.stringify(indexDoc, null, 2)}\n`);
    fs.writeFileSync(
      path.join(tempDir, 'ATTRIBUTION.md'),
      buildAttributionMarkdown(pack, {
        branch,
        fetchedAt,
        fileCount: items.length,
        bytes,
        limitMb,
        limit: opts.limit ?? null,
      }),
    );
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.renameSync(tempDir, targetDir);
    console.log(
      `[exercise-media-pack] Готово: ${packFolderRel(pack.id)} — ${items.length} файлов, ${(bytes / 1048576).toFixed(2)} МБ, index.json + ATTRIBUTION.md`,
    );
    console.log(
      '[exercise-media-pack] Напоминание: пак не подключён к приложению (status: metadata-only); перед подключением проверьте лицензию и precache.',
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
  if (opts.mode === 'list') {
    if (opts.packId) throw new Error('--list не принимает id пака');
    printList(opts.maxMb);
    return;
  }
  const pack = PACKS.find((p) => p.id === opts.packId);
  if (!pack) {
    throw new Error(`неизвестный пак «${opts.packId}»; доступны: ${PACKS.map((p) => p.id).join(', ')}`);
  }
  if (opts.mode === 'dry-run') {
    printDryRun(pack, opts);
    return;
  }
  await fetchPack(pack, opts);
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
    console.error(`[exercise-media-pack] FAILED: ${errMessage(e)}`);
    process.exit(1);
  });
}
