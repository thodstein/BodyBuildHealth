#!/usr/bin/env node
/**
 * import-sportsreflector.mjs — VX-02/VX-03: импорт данных и медиа SportsReflector Open
 * (волна 34; донор benjaminpires/sportsreflector-open-biomechanics +
 * benjaminpires/sportsreflector-open-gym-animations, лицензия CC BY 4.0).
 *
 * Правила (по уточнению пользователя 2027-01-02: бюджет видео не ограничен 4 МБ — качество важнее):
 *  - --media по умолчанию скачивает ВЕСЬ набор 108 оригинальных MP4 720×1280 + 108 постеров
 *    (≈30 МБ, файлы как есть, без пережатия) в public/exercise-media/sportsreflector/ (videos/,
 *    posters/, index.json, ATTRIBUTION.md) и снимок src/data/sportsreflector/media-index.json;
 *  - --max-mb M — опциональный лимит: если передан явно, включает выборочный режим (приоритетные
 *    базовые движения + самые маленькие клипы с постерами суммарно ≤ M МБ);
 *  - public/exercise-media/** вне PWA precache (vite.config.ts globIgnores: exercise-media/**),
 *    поэтому полный набор не раздувает precache; вес dist/APK растёт осознанно (≈30 МБ);
 *  - --data кладёт 108 упражнений (form-faults + substitutions) в src/data/sportsreflector/
 *    и CREDIT.md/LICENSE/README.md донора в docs/sportsreflector/;
 *  - --all --out <dir> — полная копия 108 MP4 + постеров + манифест/CREDIT/LICENSE в отдельную
 *    папку (Windows-версия; desktop/** не затрагивается; по умолчанию не запускается);
 *  - --list работает офлайн (по локальным данным) и показывает 108 упражнений + медиа-флаги;
 *  - --help — справка.
 *
 * Команды:
 *   node scripts/import-sportsreflector.mjs --data
 *   node scripts/import-sportsreflector.mjs --media [--max-mb M]
 *   node scripts/import-sportsreflector.mjs --all --out <dir> [--max-mb M]
 *   node scripts/import-sportsreflector.mjs --list
 *   node scripts/import-sportsreflector.mjs --help
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DATA_REPO = 'benjaminpires/sportsreflector-open-biomechanics';
export const MEDIA_REPO = 'benjaminpires/sportsreflector-open-gym-animations';
export const SOURCE_URL = 'https://sportsreflector.com/animations';
export const LICENSE_NAME = 'CC BY 4.0';
export const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const ATTRIBUTION_TEXT = `3D Exercise Animations by SportsReflector (${SOURCE_URL}) — ${LICENSE_NAME}`;
/** Опциональный выборочный режим: рекомендуемый ориентир для --max-mb (не предел по умолчанию). */
export const SELECTIVE_MEDIA_BUDGET_MB = 4;

const DATA_DIR = path.join(ROOT, 'src', 'data', 'sportsreflector');
const DOCS_DIR = path.join(ROOT, 'docs', 'sportsreflector');
const PUBLIC_MEDIA_DIR = path.join(ROOT, 'public', 'exercise-media', 'sportsreflector');
const SNAPSHOT_INDEX_PATH = path.join(DATA_DIR, 'media-index.json');

/** Приоритетные базовые движения для опционального выборочного режима (--max-mb). */
const PRIORITY_SLUGS = [
  'barbell-squat',
  'barbell-bench',
  'barbell-deadlift',
  'barbell-ohp',
  'barbell-row',
  'bw-pullup',
  'db-goblet-squat',
  'bw-pushup',
];

/** Резерв под index.json + ATTRIBUTION.md + src-снимок (фактически ~10–20 КБ). */
const METADATA_RESERVE_BYTES = 32 * 1024;
const USER_AGENT = 'BodyBuildHealth-sportsreflector-import';
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const DOWNLOAD_CONCURRENCY = 6;

const FORBIDDEN_OUT_DIRS = ['desktop', 'public', 'src', 'docs', '.git', 'node_modules', 'android', '.github'];

function formatMb(bytes) {
  return `${(bytes / 1048576).toFixed(2)} МБ`;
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
  if (typeof rel !== 'string' || rel.length === 0 || rel.length > 256) return false;
  if (rel.includes('\\') || rel.includes('..') || rel.startsWith('/')) return false;
  if (/^[A-Za-z]:/.test(rel)) return false;
  if (/[?#\u0000-\u001f\u007f]/.test(rel)) return false;
  return rel.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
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
              ? ' (репозиторий/ветка/файл не найдены)'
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

async function getDefaultBranch(repo) {
  const info = await requestJson(`https://api.github.com/repos/${repo}`, `репозиторий ${repo}`);
  const branch = info && typeof info.default_branch === 'string' ? info.default_branch : '';
  if (!branch || !/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes('..')) {
    throw new Error(`не удалось определить default_branch репозитория ${repo}`);
  }
  return branch;
}

async function getTree(repo, branch) {
  const url = `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const info = await requestJson(url, `дерево ${repo}@${branch}`);
  const tree = info && Array.isArray(info.tree) ? info.tree : null;
  if (!tree) throw new Error(`ответ GitHub API без массива tree для ${repo}@${branch}`);
  if (info.truncated === true) {
    console.warn(`[sportsreflector] ВНИМАНИЕ: дерево ${repo}@${branch} усечено (truncated)`);
  }
  return tree;
}

function rawBase(repo, branch) {
  return `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/`;
}

function rawUrl(base, rel) {
  return `${base}${rel.split('/').map(encodeURIComponent).join('/')}`;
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

/**
 * JSON в стиле Prettier (printWidth 120, 2 пробела, object — многострочно, массив —
 * в строку, если влезает): без зависимости от prettier; результат проходит `prettier --check`.
 */
function formatJsonPrettier(value, indent = 0, col = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const inline = `[${value.map((v) => formatJsonPrettier(v, 0, 0)).join(', ')}]`;
    if (!inline.includes('\n') && col + inline.length <= 120) return inline;
    const parts = value.map((v) => formatJsonPrettier(v, indent + 2, 0));
    const body = parts.map((p, i) => `${' '.repeat(indent + 2)}${p}${i < parts.length - 1 ? ',' : ''}`).join('\n');
    return `[\n${body}\n${pad}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 0) return '{}';
    const body = keys
      .map((k, i) => {
        const prefix = `${' '.repeat(indent + 2)}${JSON.stringify(k)}: `;
        const v = formatJsonPrettier(value[k], indent + 2, prefix.length);
        return `${prefix}${v}${i < keys.length - 1 ? ',' : ''}`;
      })
      .join('\n');
    return `{\n${body}\n${pad}}`;
  }
  return JSON.stringify(value);
}

function writeJsonFile(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${formatJsonPrettier(value)}\n`);
}

function buildAttributionMarkdown(doc, extra) {
  const lines = [
    `# Атрибуция: ${doc.name}`,
    '',
    `- Донор медиа: ${MEDIA_REPO} — https://github.com/${MEDIA_REPO}`,
    `- Донор данных: ${DATA_REPO} — https://github.com/${DATA_REPO}`,
    `- Ссылка: ${SOURCE_URL}`,
    `- Лицензия: ${LICENSE_NAME} — ${LICENSE_URL}`,
    `- Ветка: ${doc.branch}`,
    `- Дата загрузки (UTC): ${doc.fetchedAt}`,
    `- Клипов: ${doc.fileCount}; видео: ${formatMb(doc.videoBytes)}; постеры: ${formatMb(doc.posterBytes)}`,
    `- Runtime-папка: \`public/exercise-media/sportsreflector\` (вне PWA precache: \`exercise-media/**\`)`,
  ];
  if (extra) lines.push(`- Режим: ${extra}`);
  lines.push(
    '',
    '## Обязательная атрибуция (CC BY 4.0)',
    '',
    `> ${ATTRIBUTION_TEXT}`,
    '',
    '## Ограничение использования в приложении',
    '',
    'Справочник и медиа — **ориентир** для тренера/каталога: не диагноз, не медицинское заключение и не',
    'автоматическая оценка техники пользователя. Golden ROM и правила ошибок — эвристики донора (углы',
    'MediaPipe), а не физиологическая норма. Медиа — оригиналы донора без пережатия; папка',
    '`public/exercise-media/sportsreflector/` исключена из PWA precache (`exercise-media/**`), но входит',
    'в `dist/`/APK-ассеты (качество важнее бюджета — решение пользователя 2027-01-02). Для копии в',
    'отдельную Windows-папку: `node scripts/import-sportsreflector.mjs --all --out <dir>`.',
    '',
    'Сгенерировано `scripts/import-sportsreflector.mjs`; не редактировать вручную.',
    '',
  );
  return lines.join('\n');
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
    if (arg === '--data' || arg === '--media' || arg === '--all' || arg === '--list') {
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
  console.log(`SportsReflector Open (VX-02/VX-03, волна 34) — данные 108 упражнений + полный набор медиа (качество важнее).

Использование:
  node scripts/import-sportsreflector.mjs --data
  node scripts/import-sportsreflector.mjs --media [--max-mb M]
  node scripts/import-sportsreflector.mjs --all --out <dir> [--max-mb M]
  node scripts/import-sportsreflector.mjs --list
  node scripts/import-sportsreflector.mjs --help

Команды:
  --data              скачать form-faults-108.json + exercise-substitutions-108.json (108 упражнений,
                      304 правила ошибок, 648 замен) в src/data/sportsreflector/; CREDIT.md/LICENSE/README.md
                      донора — в docs/sportsreflector/ (сеть)
  --media             скачать ВЕСЬ набор: 108 оригинальных MP4 720×1280 + 108 постеров (файлы как есть,
                      без пережатия; ≈30 МБ) в public/exercise-media/sportsreflector/ (videos/, posters/,
                      index.json, ATTRIBUTION.md) + снимок src/data/sportsreflector/media-index.json (сеть).
                      По умолчанию лимита объёма НЕТ (бюджет видео не ограничен 4 МБ — качество важнее).
                      С --max-mb M — опциональный выборочный режим: приоритетные базовые движения +
                      самые маленькие клипы с постерами суммарно ≤ M МБ.
  --all --out <dir>   полная копия 108 MP4 + 108 постеров + исходные манифест/CREDIT/LICENSE в указанную
                      папку вне защищённых каталогов (Windows-версия; public/exercise-media и desktop/**
                      не трогаются). По умолчанию не запускается: ≈30.5 МБ (сеть).
  --list              офлайн-таблица 108 упражнений из локальных данных: группа, паттерн, faults,
                      substitutions, наличие локального медиа + размер текущей папки
  --max-mb M          опциональный лимит объёма медиа в МБ: для --media включает выборочный режим
                      (0 < M; по умолчанию без лимита), для --all — предохранитель
  --help              эта справка

Доноры (CC BY 4.0):
  данные: ${DATA_REPO}
  медиа:  ${MEDIA_REPO}
  ссылка: ${SOURCE_URL}
  атрибуция: ${ATTRIBUTION_TEXT}`);
}

async function importData() {
  const branch = await getDefaultBranch(DATA_REPO);
  const base = rawBase(DATA_REPO, branch);
  console.log(`[sportsreflector] --data: ${DATA_REPO}@${branch}`);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(DOCS_DIR, { recursive: true });

  const jsonFiles = [
    {
      remote: 'form-faults-108.json',
      local: path.join(DATA_DIR, 'form-faults.json'),
      validate: (parsed) => {
        if (!Array.isArray(parsed) || parsed.length !== 108) {
          throw new Error(
            `ожидается массив из 108 упражнений, получено ${Array.isArray(parsed) ? parsed.length : typeof parsed}`,
          );
        }
        let faults = 0;
        for (const item of parsed) {
          if (!item || typeof item.slug !== 'string' || !Array.isArray(item.faults)) {
            throw new Error('запись form-faults без slug/faults');
          }
          faults += item.faults.length;
        }
        return { exercises: parsed.length, faults };
      },
    },
    {
      remote: 'exercise-substitutions-108.json',
      local: path.join(DATA_DIR, 'exercise-substitutions.json'),
      validate: (parsed) => {
        if (!Array.isArray(parsed) || parsed.length !== 108) {
          throw new Error(
            `ожидается массив из 108 упражнений, получено ${Array.isArray(parsed) ? parsed.length : typeof parsed}`,
          );
        }
        let substitutes = 0;
        for (const item of parsed) {
          if (!item || typeof item.slug !== 'string' || !Array.isArray(item.substitutes)) {
            throw new Error('запись exercise-substitutions без slug/substitutes');
          }
          substitutes += item.substitutes.length;
        }
        return { exercises: parsed.length, substitutes };
      },
    },
  ];

  for (const spec of jsonFiles) {
    const url = rawUrl(base, spec.remote);
    const buf = await requestBuffer(url, `${spec.remote}`, 8 * 1024 * 1024);
    const text = buf.toString('utf8');
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      throw new Error(`${spec.remote}: невалидный JSON — ${errMessage(e)}`);
    }
    const stats = spec.validate(parsed);
    const formatted = `${formatJsonPrettier(parsed)}\n`;
    fs.writeFileSync(spec.local, formatted);
    console.log(
      `[sportsreflector]   ${spec.remote} → ${path.relative(ROOT, spec.local).replace(/\\/g, '/')} (${Buffer.byteLength(formatted)} Б, sha256 исходника ${sha256(buf).slice(0, 12)}…; ${Object.entries(
        stats,
      )
        .map(([k, v]) => `${k}=${v}`)
        .join(', ')})`,
    );
  }

  const textFiles = [
    { remote: 'CREDIT.md', local: path.join(DOCS_DIR, 'CREDIT.md') },
    { remote: 'LICENSE', local: path.join(DOCS_DIR, 'LICENSE') },
    { remote: 'README.md', local: path.join(DOCS_DIR, 'README.md') },
  ];
  for (const spec of textFiles) {
    const buf = await requestBuffer(rawUrl(base, spec.remote), spec.remote, 512 * 1024);
    fs.writeFileSync(spec.local, buf);
    console.log(
      `[sportsreflector]   ${spec.remote} → ${path.relative(ROOT, spec.local).replace(/\\/g, '/')} (${buf.length} Б)`,
    );
  }
  console.log(
    `[sportsreflector] --data готово: 108 упражнений, 304 правила ошибок, 648 замен; атрибуция CC BY 4.0 сохранена`,
  );
}

/** --max-mb опционален: null → без лимита (полный набор); число → выборочный режим ≤ M МБ. */
function resolveMediaLimitBytes(maxMb) {
  if (maxMb === null || maxMb === undefined) return null;
  if (typeof maxMb !== 'number' || !Number.isFinite(maxMb) || maxMb <= 0) {
    throw new Error(`--max-mb ожидает положительное число, получено «${maxMb}»`);
  }
  return Math.floor(maxMb * 1048576);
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

function mediaItemFromEntry(entry) {
  return {
    slug: entry.slug,
    exercise: entry.exercise,
    category: entry.category,
    equipment: entry.equipment,
    group: entry.group,
    camera: entry.camera,
    primaryHighlight: entry.primaryHighlight,
    secondaryHighlight: entry.secondaryHighlight,
    video: `videos/${entry.slug}.mp4`,
    poster: `posters/${entry.slug}.jpg`,
    videoUrl: `/exercise-media/sportsreflector/videos/${entry.slug}.mp4`,
    posterUrl: `/exercise-media/sportsreflector/posters/${entry.slug}.jpg`,
    videoBytes: entry.videoBytes,
    posterBytes: entry.posterBytes,
    pageUrl: entry.pageUrl,
    license: LICENSE_NAME,
    attribution: ATTRIBUTION_TEXT,
  };
}

function buildMediaDoc(entries, meta) {
  const videoBytes = entries.reduce((sum, e) => sum + e.videoBytes, 0);
  const posterBytes = entries.reduce((sum, e) => sum + e.posterBytes, 0);
  return {
    version: 1,
    pack: 'sportsreflector',
    name: 'SportsReflector Open 3D Gym Animations',
    donorRepo: MEDIA_REPO,
    dataRepo: DATA_REPO,
    sourceUrl: SOURCE_URL,
    license: LICENSE_NAME,
    licenseUrl: LICENSE_URL,
    attribution: ATTRIBUTION_TEXT,
    branch: meta.branch,
    fetchedAt: meta.fetchedAt,
    mode: meta.mode,
    budgetMb: meta.budgetMb,
    availableClips: meta.availableClips,
    selection: meta.selection,
    fileCount: entries.length,
    videoBytes,
    posterBytes,
    mediaBytes: videoBytes + posterBytes,
    items: entries.map(mediaItemFromEntry),
  };
}

async function importMedia(opts) {
  const limitBytes = resolveMediaLimitBytes(opts.maxMb);
  const selective = limitBytes !== null;
  const maxMb = selective ? opts.maxMb : null;
  if (dataIsMissingForList()) {
    console.warn(
      '[sportsreflector] ВНИМАНИЕ: src/data/sportsreflector/*.json ещё не импортированы (--data); движок увидит медиа только после --data.',
    );
  }
  const branch = await getDefaultBranch(MEDIA_REPO);
  console.log(
    selective
      ? `[sportsreflector] --media: ${MEDIA_REPO}@${branch}, опциональный лимит --max-mb ${maxMb} МБ (выборочный режим)`
      : `[sportsreflector] --media: ${MEDIA_REPO}@${branch}, полный набор 108 MP4 + 108 постеров без лимита (оригиналы как есть)`,
  );
  const tree = await getTree(MEDIA_REPO, branch);
  const treeSizes = new Map();
  for (const node of tree) {
    if (node && node.type === 'blob' && typeof node.path === 'string' && typeof node.size === 'number') {
      treeSizes.set(node.path, node.size);
    }
  }
  const base = rawBase(MEDIA_REPO, branch);
  const manifest = await requestJson(
    rawUrl(base, 'animations-manifest-latest.json'),
    'animations-manifest-latest.json',
  );
  if (!Array.isArray(manifest) || manifest.length !== 108) {
    throw new Error(
      `ожидается манифест из 108 анимаций, получено ${Array.isArray(manifest) ? manifest.length : typeof manifest}`,
    );
  }

  const entries = manifest.map((m) => {
    const slug = typeof m.slug === 'string' ? m.slug.trim() : '';
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`небезопасный slug в манифесте: «${slug}»`);
    const videoPath = `videos/${slug}.mp4`;
    const posterPath = `posters/${slug}.jpg`;
    const videoBytes = treeSizes.get(videoPath);
    const posterBytes = treeSizes.get(posterPath);
    if (typeof videoBytes !== 'number' || typeof posterBytes !== 'number') {
      throw new Error(`в дереве нет видео/постера для ${slug}`);
    }
    return {
      slug,
      exercise: String(m.exercise || slug),
      category: String(m.category || ''),
      equipment: String(m.equipment || ''),
      group: String(m.group || ''),
      camera: String(m.camera || ''),
      primaryHighlight: String(m.primary_highlight || ''),
      secondaryHighlight: String(m.secondary_highlight || ''),
      pageUrl: String(m.pageUrl || `${SOURCE_URL}/${slug}`),
      videoPath,
      posterPath,
      videoBytes,
      posterBytes,
      totalBytes: videoBytes + posterBytes,
    };
  });
  if (new Set(entries.map((e) => e.slug)).size !== entries.length) {
    throw new Error('дубликаты slug в манифесте анимаций');
  }
  const totalAvailableBytes = entries.reduce((sum, e) => sum + e.totalBytes, 0);
  let selected;
  let priorityCount;
  if (selective) {
    console.log(
      `[sportsreflector] доступно: 108 клипов + 108 постеров = ${formatMb(totalAvailableBytes)}; выбираю приоритетные + самые маленькие ≤ ${formatMb(limitBytes - METADATA_RESERVE_BYTES)} (резерв метаданных ${formatMb(METADATA_RESERVE_BYTES)})`,
    );
    const bySlug = new Map(entries.map((e) => [e.slug, e]));
    selected = [];
    const selectedSet = new Set();
    let selectedBytes = 0;
    const limitForMedia = limitBytes - METADATA_RESERVE_BYTES;
    const tryAdd = (entry) => {
      if (!entry || selectedSet.has(entry.slug)) return false;
      if (selectedBytes + entry.totalBytes > limitForMedia) return false;
      selected.push(entry);
      selectedSet.add(entry.slug);
      selectedBytes += entry.totalBytes;
      return true;
    };
    for (const slug of PRIORITY_SLUGS) {
      const entry = bySlug.get(slug);
      if (!entry) throw new Error(`приоритетный slug отсутствует в манифесте: ${slug}`);
      tryAdd(entry);
    }
    priorityCount = selected.length;
    const smallestFirst = [...entries].sort(
      (a, b) => a.totalBytes - b.totalBytes || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
    );
    for (const entry of smallestFirst) tryAdd(entry);
    if (selected.length === 0) throw new Error('ни один клип не помещается в лимит --max-mb');
    console.log(
      `[sportsreflector] выбрано ${selected.length} клипов (приоритетных ${priorityCount}, добивка малыми): медиа ${formatMb(selectedBytes)}`,
    );
  } else {
    selected = [...entries];
    priorityCount = entries.length;
    console.log(
      `[sportsreflector] доступно: 108 клипов + 108 постеров = ${formatMb(totalAvailableBytes)}; беру ВЕСЬ набор (качество важнее, файлы как есть, без пережатия)`,
    );
  }

  const parent = path.dirname(PUBLIC_MEDIA_DIR);
  if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true });
  if (fs.lstatSync(parent).isSymbolicLink()) throw new Error('public/exercise-media не должен быть симлинком');
  if (fs.existsSync(PUBLIC_MEDIA_DIR) && fs.lstatSync(PUBLIC_MEDIA_DIR).isSymbolicLink()) {
    throw new Error('public/exercise-media/sportsreflector не должен быть симлинком');
  }
  const tempDir = path.join(parent, `.sportsreflector.tmp-${process.pid}-${Date.now()}`);
  let dirBytes = 0;
  try {
    fs.mkdirSync(tempDir, { recursive: true });
    let completed = 0;
    let downloadedBytes = 0;
    const downloaded = await mapLimit(selected, DOWNLOAD_CONCURRENCY, async (entry) => {
      const videoBuf = await requestBuffer(rawUrl(base, entry.videoPath), entry.videoPath);
      const posterBuf = await requestBuffer(rawUrl(base, entry.posterPath), entry.posterPath);
      if (videoBuf.length !== entry.videoBytes) {
        throw new Error(`размер ${entry.videoPath} (${videoBuf.length} Б) не совпал с деревом (${entry.videoBytes} Б)`);
      }
      if (posterBuf.length !== entry.posterBytes) {
        throw new Error(
          `размер ${entry.posterPath} (${posterBuf.length} Б) не совпал с деревом (${entry.posterBytes} Б)`,
        );
      }
      if (videoBuf.length === 0 || videoBuf.length < 8 || videoBuf.subarray(4, 8).toString('ascii') !== 'ftyp') {
        throw new Error(`невалидный MP4 ${entry.videoPath}: нет сигнатуры ftyp (${videoBuf.length} Б)`);
      }
      if (posterBuf.length < 2 || posterBuf[0] !== 0xff || posterBuf[1] !== 0xd8) {
        throw new Error(`невалидный JPEG-постер ${entry.posterPath}: нет сигнатуры FFD8 (${posterBuf.length} Б)`);
      }
      completed += 1;
      downloadedBytes += videoBuf.length + posterBuf.length;
      if (completed % 18 === 0 || completed === selected.length) {
        console.log(
          `[sportsreflector]   загружено ${completed}/${selected.length} клипов, ${formatMb(downloadedBytes)}`,
        );
      }
      return { entry, videoBuf, posterBuf };
    });

    const writeSelection = (entriesToWrite) => {
      for (const item of entriesToWrite) {
        const videoOut = path.join(tempDir, 'videos', `${item.entry.slug}.mp4`);
        const posterOut = path.join(tempDir, 'posters', `${item.entry.slug}.jpg`);
        fs.mkdirSync(path.dirname(videoOut), { recursive: true });
        fs.mkdirSync(path.dirname(posterOut), { recursive: true });
        fs.writeFileSync(videoOut, item.videoBuf);
        fs.writeFileSync(posterOut, item.posterBuf);
      }
      return entriesToWrite.map((item) => item.entry);
    };

    const active = [...downloaded];
    let writtenEntries = writeSelection(active);
    const docBase = {
      branch,
      fetchedAt: new Date().toISOString(),
      mode: selective ? 'selective-limit' : 'full',
      budgetMb: selective ? maxMb : null,
      availableClips: entries.length,
      selection: selective
        ? 'priority core lifts + smallest clips (greedy by video+poster bytes)'
        : 'all 108 clips + 108 posters (originals as-is, no re-encode)',
    };
    let doc = buildMediaDoc(writtenEntries, docBase);
    const writeMeta = (d) => {
      writeJsonFile(path.join(tempDir, 'index.json'), d);
      fs.writeFileSync(
        path.join(tempDir, 'ATTRIBUTION.md'),
        buildAttributionMarkdown(
          d,
          selective
            ? `выборочно ≤ ${maxMb} МБ (--max-mb; опциональный режим)`
            : 'полный набор 108 MP4 + 108 постеров (оригиналы как есть, без пережатия; качество важнее)',
        ),
      );
    };
    writeMeta(doc);
    dirBytes = directoryBytes(tempDir);
    // Страховка только для выборочного режима: если метаданные/файлы всё же вышли за лимит — отбрасываем хвост.
    if (selective) {
      while (dirBytes > limitBytes && active.length > priorityCount) {
        const dropped = active.pop();
        fs.rmSync(path.join(tempDir, 'videos', `${dropped.entry.slug}.mp4`), { force: true });
        fs.rmSync(path.join(tempDir, 'posters', `${dropped.entry.slug}.jpg`), { force: true });
        writtenEntries = writeSelection(active);
        doc = buildMediaDoc(writtenEntries, docBase);
        writeMeta(doc);
        dirBytes = directoryBytes(tempDir);
        console.warn(`[sportsreflector]   - ${dropped.entry.slug}: не влез в лимит с метаданными, исключён`);
      }
      if (dirBytes > limitBytes) {
        throw new Error(`итоговая папка ${formatMb(dirBytes)} превышает --max-mb ${maxMb} МБ`);
      }
    }

    fs.rmSync(PUBLIC_MEDIA_DIR, { recursive: true, force: true });
    fs.renameSync(tempDir, PUBLIC_MEDIA_DIR);
    writeJsonFile(SNAPSHOT_INDEX_PATH, doc);

    console.log(
      `[sportsreflector] --media готово: ${doc.fileCount} клипов + ${doc.fileCount} постеров (slug сматчилось ${doc.fileCount}/108); видео ${formatMb(doc.videoBytes)} (${doc.videoBytes} Б), постеры ${formatMb(doc.posterBytes)} (${doc.posterBytes} Б), папка с index/ATTRIBUTION ${formatMb(dirBytes)} (${dirBytes} Б)${selective ? ` ≤ ${maxMb} МБ` : ' — без лимита (полный набор, оригиналы)'}`,
    );
    console.log(
      `[sportsreflector]   public/exercise-media/sportsreflector/{videos,posters,index.json,ATTRIBUTION.md} + src/data/sportsreflector/media-index.json`,
    );
    console.log(
      `[sportsreflector]   проверено: у всех ${doc.fileCount} файлов MP4 сигнатура ftyp, у постеров JPEG FFD8; размеры совпали с деревом GitHub`,
    );
  } finally {
    if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function resolveAllOut(outRaw) {
  if (!outRaw) throw new Error('--all требует --out <dir> (полный набор ≈30.5 МБ; Windows-версия)');
  const out = path.resolve(process.cwd(), outRaw);
  for (const forbidden of FORBIDDEN_OUT_DIRS) {
    const protectedDir = path.join(ROOT, forbidden);
    if (out === protectedDir || isInside(protectedDir, out)) {
      throw new Error(
        `отказ до сети: --out не может указывать внутрь ${forbidden}/ (защищённый каталог репозитория); укажите папку вне protected-директорий, например .tmp/vx-full или D:\\BodyBuildHealth-media`,
      );
    }
  }
  if (out === ROOT) throw new Error('отказ до сети: --out не может совпадать с корнем репозитория');
  if (fs.existsSync(out) && !fs.statSync(out).isDirectory()) {
    throw new Error(`отказ до сети: --out существует и не является директорией: ${out}`);
  }
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0 && !fs.existsSync(path.join(out, 'index.json'))) {
    throw new Error(
      `отказ до сети: ${out} уже существует и не пуста (нет index.json — не результат --all); не перезаписываю`,
    );
  }
  return out;
}

async function importAll(opts) {
  const outDir = resolveAllOut(opts.out);
  const limitBytes = typeof opts.maxMb === 'number' ? Math.floor(opts.maxMb * 1048576) : null;
  const branch = await getDefaultBranch(MEDIA_REPO);
  console.log(`[sportsreflector] --all: ${MEDIA_REPO}@${branch} → ${outDir}`);
  const tree = await getTree(MEDIA_REPO, branch);
  const treeSizes = new Map();
  for (const node of tree) {
    if (node && node.type === 'blob' && typeof node.path === 'string' && typeof node.size === 'number') {
      treeSizes.set(node.path, node.size);
    }
  }
  const base = rawBase(MEDIA_REPO, branch);
  const manifest = await requestJson(
    rawUrl(base, 'animations-manifest-latest.json'),
    'animations-manifest-latest.json',
  );
  if (!Array.isArray(manifest) || manifest.length !== 108) {
    throw new Error(
      `ожидается манифест из 108 анимаций, получено ${Array.isArray(manifest) ? manifest.length : typeof manifest}`,
    );
  }
  const entries = manifest.map((m) => {
    const slug = typeof m.slug === 'string' ? m.slug.trim() : '';
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`небезопасный slug в манифесте: «${slug}»`);
    const videoPath = `videos/${slug}.mp4`;
    const posterPath = `posters/${slug}.jpg`;
    const videoBytes = treeSizes.get(videoPath);
    const posterBytes = treeSizes.get(posterPath);
    if (typeof videoBytes !== 'number' || typeof posterBytes !== 'number') {
      throw new Error(`в дереве нет видео/постера для ${slug}`);
    }
    return {
      slug,
      exercise: String(m.exercise || slug),
      category: String(m.category || ''),
      equipment: String(m.equipment || ''),
      group: String(m.group || ''),
      camera: String(m.camera || ''),
      primaryHighlight: String(m.primary_highlight || ''),
      secondaryHighlight: String(m.secondary_highlight || ''),
      pageUrl: String(m.pageUrl || `${SOURCE_URL}/${slug}`),
      videoPath,
      posterPath,
      videoBytes,
      posterBytes,
      totalBytes: videoBytes + posterBytes,
    };
  });
  const mediaBytes = entries.reduce((sum, e) => sum + e.totalBytes, 0);
  const metaPaths = ['animations-manifest-latest.json', 'CREDIT.md', 'LICENSE', 'README.md'];
  let metaBytes = 0;
  for (const p of metaPaths) {
    const size = treeSizes.get(p);
    if (typeof size !== 'number') throw new Error(`в дереве нет ${p}`);
    metaBytes += size;
  }
  const totalBytes = mediaBytes + metaBytes;
  console.log(
    `[sportsreflector] полный набор: 108 видео + 108 постеров = ${formatMb(mediaBytes)}; метаданные ${metaBytes} Б; всего ≈ ${formatMb(totalBytes)} (${totalBytes} Б)`,
  );
  if (limitBytes !== null && totalBytes > limitBytes) {
    throw new Error(
      `отказ: полный набор ${formatMb(totalBytes)} превышает --max-mb ${opts.maxMb}; для выборочного режима используйте --media --max-mb ${SELECTIVE_MEDIA_BUDGET_MB} (или снимите --max-mb)`,
    );
  }
  const parent = path.dirname(outDir);
  fs.mkdirSync(parent, { recursive: true });
  if (fs.existsSync(parent) && fs.lstatSync(parent).isSymbolicLink()) {
    throw new Error('родительская папка --out не должна быть симлинком');
  }
  const tempDir = path.join(parent, `.${path.basename(outDir)}.tmp-${process.pid}-${Date.now()}`);
  try {
    fs.mkdirSync(tempDir, { recursive: true });
    for (const rel of metaPaths) {
      const buf = await requestBuffer(rawUrl(base, rel), rel);
      const dest = path.join(tempDir, ...rel.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
    }
    const jobs = [];
    for (const entry of entries) {
      jobs.push({ rel: entry.videoPath, kind: 'video', entry });
      jobs.push({ rel: entry.posterPath, kind: 'poster', entry });
    }
    let done = 0;
    let downloadedBytes = 0;
    await mapLimit(jobs, DOWNLOAD_CONCURRENCY, async (job) => {
      const buf = await requestBuffer(rawUrl(base, job.rel), job.rel);
      const expected = job.kind === 'video' ? job.entry.videoBytes : job.entry.posterBytes;
      if (buf.length !== expected) {
        throw new Error(`размер ${job.rel} (${buf.length} Б) не совпал с деревом (${expected} Б)`);
      }
      const dest = path.join(tempDir, ...job.rel.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      downloadedBytes += buf.length;
      done += 1;
      if (done % 36 === 0 || done === jobs.length) {
        console.log(`[sportsreflector]   ${done}/${jobs.length} файлов, ${formatMb(downloadedBytes)}`);
      }
    });
    const doc = buildMediaDoc(entries, {
      branch,
      fetchedAt: new Date().toISOString(),
      mode: 'full-desktop',
      budgetMb: null,
      availableClips: entries.length,
      selection: 'all 108 clips + posters (Windows/desktop-only bundle)',
    });
    doc.extraFiles = metaPaths;
    writeJsonFile(path.join(tempDir, 'index.json'), doc);
    fs.writeFileSync(
      path.join(tempDir, 'ATTRIBUTION.md'),
      buildAttributionMarkdown(
        doc,
        'полный набор 108 клипов (копия для Windows-версии; public-набор не затрагивается)',
      ),
    );
    const dirBytes = directoryBytes(tempDir);
    if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true });
    fs.renameSync(tempDir, outDir);
    console.log(
      `[sportsreflector] --all готово: ${outDir} — ${doc.fileCount} MP4 + ${doc.fileCount} постеров + index.json/ATTRIBUTION.md/исходные манифест и CREDIT/LICENSE; всего ${formatMb(dirBytes)} (${dirBytes} Б)`,
    );
  } finally {
    if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function dataIsMissingForList() {
  return (
    !fs.existsSync(path.join(DATA_DIR, 'form-faults.json')) ||
    !fs.existsSync(path.join(DATA_DIR, 'exercise-substitutions.json'))
  );
}

function listLocal() {
  const faultsPath = path.join(DATA_DIR, 'form-faults.json');
  const subsPath = path.join(DATA_DIR, 'exercise-substitutions.json');
  if (!fs.existsSync(faultsPath) || !fs.existsSync(subsPath)) {
    throw new Error(
      'локальные данные не найдены (src/data/sportsreflector/form-faults.json, exercise-substitutions.json); сначала выполните: node scripts/import-sportsreflector.mjs --data',
    );
  }
  const faults = JSON.parse(fs.readFileSync(faultsPath, 'utf8'));
  const subs = JSON.parse(fs.readFileSync(subsPath, 'utf8'));
  const subsBySlug = new Map(subs.map((s) => [s.slug, s]));
  const mediaDoc = fs.existsSync(SNAPSHOT_INDEX_PATH) ? JSON.parse(fs.readFileSync(SNAPSHOT_INDEX_PATH, 'utf8')) : null;
  const mediaBySlug = new Map((mediaDoc?.items || []).map((m) => [m.slug, m]));

  const patterns = new Set(faults.map((f) => f.movement_pattern));
  const totalFaults = faults.reduce((sum, f) => sum + (f.faults || []).length, 0);
  const totalSubs = subs.reduce((sum, s) => sum + (s.substitutes || []).length, 0);
  console.log('SportsReflector Open — локальные данные VX-03 (108 упражнений, CC BY 4.0)');
  console.log(`  донор данных: ${DATA_REPO}; донор медиа: ${MEDIA_REPO}`);
  console.log(`  ссылка: ${SOURCE_URL}; лицензия: ${LICENSE_NAME} (${LICENSE_URL})`);
  console.log(
    `  упражнений: ${faults.length}; faults: ${totalFaults}; substitutions: ${totalSubs}; паттернов: ${patterns.size}`,
  );
  const publicBytes = directoryBytes(PUBLIC_MEDIA_DIR);
  console.log(
    `  локальное медиа: ${mediaDoc ? `${mediaDoc.fileCount} клипов + ${mediaDoc.fileCount} постеров, медиа ${formatMb((mediaDoc.videoBytes || 0) + (mediaDoc.posterBytes || 0))}, папка ${formatMb(publicBytes)}` : 'не загружено (--media)'} (оригиналы как есть; вне PWA precache; --max-mb опционален)`,
  );
  console.log('');
  console.log(
    [
      pad('slug', 32),
      pad('exercise', 34),
      pad('group', 22),
      pad('pattern', 22),
      pad('faults', 6),
      pad('subs', 5),
      'media',
    ].join(' | '),
  );
  console.log('-'.repeat(140));
  for (const f of faults) {
    const s = subsBySlug.get(f.slug);
    console.log(
      [
        pad(f.slug, 32),
        pad(f.exercise, 34),
        pad(f.group, 22),
        pad(f.movement_pattern, 22),
        pad((f.faults || []).length, 6),
        pad(s ? (s.substitutes || []).length : 0, 5),
        mediaBySlug.has(f.slug) ? 'yes' : '—',
      ].join(' | '),
    );
  }
  console.log('');
  console.log(
    'Медиа: public/exercise-media/sportsreflector/ (оригиналы донора, без пережатия; вне PWA precache — exercise-media/**).',
  );
  console.log(
    'Опциональный выборочный режим: node scripts/import-sportsreflector.mjs --media --max-mb 4; копия для Windows: --all --out <dir>',
  );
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
  if (opts.mode !== 'all' && opts.out) throw new Error('--out используется только с --all');
  if (opts.mode !== 'media' && opts.mode !== 'all' && opts.maxMb !== null) {
    throw new Error('--max-mb используется только с --media или --all');
  }
  if (opts.mode === 'data') {
    await importData();
    return;
  }
  if (opts.mode === 'media') {
    await importMedia(opts);
    return;
  }
  if (opts.mode === 'all') {
    await importAll(opts);
    return;
  }
  listLocal();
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
    console.error(`[sportsreflector] FAILED: ${errMessage(e)}`);
    process.exit(1);
  });
}
