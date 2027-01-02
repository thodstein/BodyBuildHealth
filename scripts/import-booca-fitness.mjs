#!/usr/bin/env node
/**
 * import-booca-fitness.mjs — VX-01 (волна 34): выборочный импорт fitness-части донора
 * Booca All Sports (github.com/marcohildebrandmh-ops/booca-all-sports, ветка main;
 * код — Apache-2.0, данные — CC BY 4.0, атрибуция — Booca / booca.org).
 *
 * Берём ТОЛЬКО лёгкий слой-«ориентир» (§8.7 MASTER-PLAN-2026-12-30, docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md):
 *  - gallery/fitness*.md (индекс + 8 групп: 375 движений, метки 🟢 Verified / 🟡 Partly backed / ⚪ Calculated);
 *  - app/a/pakete/index.json — соответствие «движение → пак/смещение/длина» (без выдумывания имён);
 *  - 8 полных fitness_*.bin (~20.8 МиБ) скачиваются в память (в репозиторий/public НЕ пишутся; лимит 32 МиБ/пак):
 *    каждый блок движения по [pack, offset, length] начинается с 4-байтового LE uint32 = длина JSON-заголовка,
 *    далее UTF-8 JSON с n/fps/frei/fest/ding/phasen/kreis/kontakt; бинарные кадры НЕ парсим и НЕ сохраняем;
 *  - на каждое движение пишутся его СОБСТВЕННЫЕ frames/fps/durationSec/phases/equipment/contactSec из
 *    заголовка его блока (у пака остаётся шапка первого блока — offset 0 — для обратной совместимости);
 *  - постеры gallery/img/*.webp: по умолчанию ВСЕ постеры галереи (оригинальные webp как есть, без пережатия;
 *    приоритет Verified → Partly → Calculated; мягкий предел по умолчанию 60 МБ — если суммарно больше,
 *    берётся приоритетная часть; явный лимит — --posters-max-mb M, 0 — без постеров).
 *    Уточнение пользователя 02.01.2027: «бюджет не обязательно 4 МБ, главное качество» — лимит 2.5 МБ снят.
 *
 * Результат:
 *  - src/data/booca/fitness-motions.json (детерминированный; generatedAt — фиксированная строка/аргумент, НЕ Date.now);
 *  - public/exercise-media/booca/img/*.webp, ATTRIBUTION.md, index.json (при --posters-max-mb > 0; по умолчанию все постеры).
 * public/exercise-media/** исключён из PWA precache (vite.config.ts → VitePWA.workbox.globIgnores) — проверяем.
 *
 * Команды:
 *   --list                               сводка по уже импортированным данным (офлайн)
 *   --dry-run                            план импорта без сети (офлайн)
 *   --fetch [--posters-max-mb M]         скачать и записать (сеть!); дефолт — все постеры (мягкий предел 60 МБ)
 *         [--generated-at YYYY-MM-DD]    фиксированная дата генерации (дефолт 2027-01-02)
 *   --help                               справка
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'src', 'data', 'booca');
const DATA_FILE = path.join(DATA_DIR, 'fitness-motions.json');
const PUBLIC_MEDIA_ROOT = path.join(ROOT, 'public', 'exercise-media');
const POSTER_DIR = path.join(PUBLIC_MEDIA_ROOT, 'booca');
const VITE_CONFIG = path.join(ROOT, 'vite.config.ts');

export const REPO = 'marcohildebrandmh-ops/booca-all-sports';
export const BRANCH = 'main';
export const REPO_URL = `https://github.com/${REPO}`;
export const SITE_URL = 'https://www.booca.org/';
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;
const USER_AGENT = 'BodyBuildHealth-booca-fitness-import';
const DEFAULT_GENERATED_AT = '2027-01-02';
/** Верхняя граница размера JSON-заголовка блока .bin (фактический максимум донора ~61 КБ). */
const BIN_JSON_MAX_BYTES = 16 * 1024 * 1024;
/** Предел размера одного полного пака .bin, скачиваемого в память (фактический максимум донора ~4.4 МБ). */
export const PACK_MAX_BYTES = 32 * 1024 * 1024;
/** Мягкий предел постеров по умолчанию: все постеры галереи; если суммарно > 60 МБ — приоритет Verified → Partly → Calculated. */
export const DEFAULT_POSTERS_MAX_MB = 60;
const POSTER_FETCH_BATCH = 8;

/**
 * 8 групп fitness-галереи (порядок как в gallery/fitness.md) и их паки.
 * Соответствие «группа → пак» проверяется по index.json при --fetch (пак каждого движения
 * должен совпадать с ожидаемым; иначе импорт падает — ничего не выдумываем).
 */
export const GROUPS = [
  { id: 'legs', file: 'gallery/fitness-legs.md', pack: 'fitness_beine', label: 'Ноги', labelEn: 'Legs' },
  { id: 'glutes', file: 'gallery/fitness-glutes.md', pack: 'fitness_gesaess', label: 'Ягодицы', labelEn: 'Glutes' },
  { id: 'chest', file: 'gallery/fitness-chest.md', pack: 'fitness_brust', label: 'Грудь', labelEn: 'Chest' },
  { id: 'back', file: 'gallery/fitness-back.md', pack: 'fitness_ruecken', label: 'Спина', labelEn: 'Back' },
  {
    id: 'shoulders',
    file: 'gallery/fitness-shoulders.md',
    pack: 'fitness_schultern',
    label: 'Плечи',
    labelEn: 'Shoulders',
  },
  { id: 'arms', file: 'gallery/fitness-arms.md', pack: 'fitness_arme', label: 'Руки', labelEn: 'Arms' },
  { id: 'abs', file: 'gallery/fitness-abs.md', pack: 'fitness_bauch', label: 'Пресс', labelEn: 'Abs' },
  {
    id: 'full-body',
    file: 'gallery/fitness-full-body.md',
    pack: 'fitness_ganzkoerper',
    label: 'Всё тело',
    labelEn: 'Full Body',
  },
];

export const TIER_BY_EMOJI = Object.freeze({ '🟢': 'verified', '🟡': 'partly', '⚪': 'calculated' });
const TIER_PRIORITY = { verified: 0, partly: 1, calculated: 2 };

export const SOURCE_PROVENANCE = Object.freeze({
  name: 'Booca All Sports',
  repo: REPO,
  branch: BRANCH,
  repoUrl: REPO_URL,
  siteUrl: SITE_URL,
  codeLicense: 'Apache-2.0',
  dataLicense: 'CC BY 4.0',
  attribution: 'Booca (booca.org)',
  role: 'reference',
  roleNote:
    'ориентир Booca All Sports: метки доказательности из галереи донора; Calculated — расчётная оценка модели, не измерение и не медицинская рекомендация',
});

function round3(value) {
  return Math.round(value * 1000) / 1000;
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

/**
 * Атомарная запись файла: временный файл рядом с целевым + rename с повторами на EPERM/EBUSY/EACCES.
 * На Windows rename файла поверх существующего работает, а переименование/удаление каталога с открытыми
 * watcher-хендлами (Vite/антивирус) может падать EPERM — поэтому постеры пишем пофайлово, без свопа папки.
 */
async function writeFileAtomicWithRetry(filePath, data, attempts = 6) {
  const tmp = path.join(path.dirname(filePath), `.${path.basename(filePath)}.tmp-${process.pid}`);
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      fs.writeFileSync(tmp, data);
      fs.renameSync(tmp, filePath);
      return;
    } catch (e) {
      lastError = e;
      if (fs.existsSync(tmp)) {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {
          // временный файл удалится следующей попыткой или при повторном запуске
        }
      }
      const code = e && typeof e === 'object' && 'code' in e ? e.code : '';
      const retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
      if (!retryable || attempt === attempts) break;
      await sleep(150 * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Детерминированный JSON в стиле Prettier (printWidth 120): `JSON.stringify(…, null, 2)`,
 * но короткие фазовые объекты `{label,startSec,endSec}`, массивы из одного такого объекта
 * и короткие массивы строк/чисел (например `equipment`) сворачиваются в одну строку —
 * иначе `prettier --check src/data/booca/fitness-motions.json` ругался бы на формат
 * и файл данных раздувался бы на ~80 КБ.
 */
function prettyJson(value) {
  let text = JSON.stringify(value, null, 2).replace(
    /\{\n\s+"label": ("(?:[^"\\]|\\.)*"),\n\s+"startSec": (-?(?:0|[1-9]\d*)(?:\.\d+)?),\n\s+"endSec": (-?(?:0|[1-9]\d*)(?:\.\d+)?)\n\s+\}/g,
    (match, label, startSec, endSec) => {
      const single = `{ "label": ${label}, "startSec": ${startSec}, "endSec": ${endSec} }`;
      return single.length <= 80 ? single : match;
    },
  );
  text = text.replace(/\[\n\s+(\{ "label": [^\n]+\})\n\s+\]/g, (match, phase) =>
    `[${phase}]`.length <= 90 ? `[${phase}]` : match,
  );
  const collapsed = text.replace(/\[\n\s+((?:(?:"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)(?:,\n\s+)?)+)\n\s+\]/g, (match) => {
    const single = match.replace(/\n\s+/g, ' ').replace('[ ', '[').replace(' ]', ']');
    return single.length <= 80 ? single : match;
  });
  return `${collapsed}\n`;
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

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** ─────────────────────────── парсеры (чистые, экспортируются для тестов) ─────────────────────────── */

/** Эмодзи тира → 'verified' | 'partly' | 'calculated' | null. */
export function tierFromEmoji(emoji) {
  return TIER_BY_EMOJI[emoji] ?? null;
}

/** Число движений из шапки markdown: «· 375 motions» / «25 motions». */
export function parseGalleryCount(markdown) {
  const m =
    /·\s*(\d+)\s+motions?\b/i.exec(String(markdown ?? '')) || /(\d+)\s+motions?\b/i.exec(String(markdown ?? ''));
  return m ? Number(m[1]) : null;
}

/**
 * Разбор gallery/fitness-<group>.md: ячейки `<td ...><img src="img/<slug>.webp" ... alt="Name"><br>🟡 Name</td>`.
 * Возвращает { title, declaredCount, motions: [{ slug, name, tier }] }.
 * alt и текст после эмодзи обязаны совпадать (иначе ошибка — не угадываем).
 */
export function parseGalleryMarkdown(markdown) {
  const text = String(markdown ?? '');
  const titleMatch = /^#\s+(.+)$/m.exec(text);
  const title = titleMatch ? titleMatch[1].trim() : '';
  const motions = [];
  const seen = new Set();
  const cellRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  let cell;
  while ((cell = cellRe.exec(text))) {
    const inner = cell[1];
    const img = /<img\b[^>]*\bsrc="img\/([^"]+?)\.webp"[^>]*>/i.exec(inner);
    if (!img) continue;
    const slug = img[1].trim();
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) {
      throw new Error(`недопустимый slug постера в галерее: «${slug}»`);
    }
    if (seen.has(slug)) throw new Error(`дубликат движения в галерее: «${slug}»`);
    const altMatch = /\balt="([^"]*)"/i.exec(img[0]);
    const alt = altMatch ? decodeEntities(altMatch[1]).trim() : '';
    const afterBr = /<br\s*\/?>([\s\S]*)$/i.exec(inner);
    const rawLabel = decodeEntities((afterBr ? afterBr[1] : inner).replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    const tierMatch = /^(🟢|🟡|⚪)\uFE0F?\s*/u.exec(rawLabel);
    if (!tierMatch) throw new Error(`не найден тир-эмодзи у движения «${slug}»: «${rawLabel}»`);
    const tier = tierFromEmoji(tierMatch[1]);
    if (!tier) throw new Error(`неизвестный тир-эмодзи у движения «${slug}»`);
    const name = rawLabel.slice(tierMatch[0].length).trim();
    if (!name) throw new Error(`пустое имя движения «${slug}»`);
    if (alt && alt !== name) {
      throw new Error(`имя после тира не совпадает с alt для «${slug}»: «${name}» ≠ «${alt}»`);
    }
    seen.add(slug);
    motions.push({ slug, name, tier });
  }
  return { title, declaredCount: parseGalleryCount(text), motions };
}

/**
 * Разбор app/a/pakete/index.json: ключ (slug движения) → [pack, offset, length].
 * Оставляем только паки из allowedPacks (fitness_*). Возвращает Map slug → { pack, offset, bytes }.
 */
export function parseFitnessIndex(rawIndex, allowedPacks) {
  if (!rawIndex || typeof rawIndex !== 'object' || Array.isArray(rawIndex)) {
    throw new Error('index.json: ожидается объект «slug → [pack, offset, length]»');
  }
  const allowed = new Set(allowedPacks);
  const out = new Map();
  for (const [slug, value] of Object.entries(rawIndex)) {
    if (!Array.isArray(value) || value.length < 3) continue;
    const [pack, offset, bytes] = value;
    if (typeof pack !== 'string' || !allowed.has(pack)) continue;
    if (typeof offset !== 'number' || !Number.isFinite(offset) || offset < 0) {
      throw new Error(`index.json[${slug}]: некорректный offset`);
    }
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
      throw new Error(`index.json[${slug}]: некорректная длина`);
    }
    out.set(slug, { pack, offset, bytes });
  }
  return out;
}

/**
 * Разбор шапки .bin: 4-байтовый little-endian uint32 = длина JSON-блока, далее UTF-8 JSON.
 * Если блок не помещается в буфер — { complete: false, jsonLength }, иначе { complete: true, jsonLength, header }.
 */
export function parseBinHeader(buf) {
  if (!Buffer.isBuffer(buf)) throw new Error('parseBinHeader: ожидается Buffer');
  if (buf.length < 4) return { complete: false, jsonLength: null, header: null };
  const jsonLength = buf.readUInt32LE(0);
  if (!Number.isFinite(jsonLength) || jsonLength <= 0 || jsonLength > BIN_JSON_MAX_BYTES) {
    throw new Error(`некорректная длина JSON-блока в шапке .bin: ${jsonLength}`);
  }
  if (buf.length < 4 + jsonLength) return { complete: false, jsonLength, header: null };
  const jsonText = buf
    .subarray(4, 4 + jsonLength)
    .toString('utf8')
    .replace(/^\uFEFF/, '');
  let header;
  try {
    header = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(`JSON-блок шапки .bin не разобран: ${errMessage(e)}`);
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new Error('JSON-блок шапки .bin должен быть объектом');
  }
  return { complete: true, jsonLength, header };
}

/**
 * Разбор заголовка блока движения внутри полного .bin пака.
 * Формат блока по index.json [pack, offset, length]: в диапазоне [offset, offset + length)
 *  4 байта LE uint32 = jsonLen (сигнатура/длина JSON-заголовка), затем UTF-8 JSON (jsonLen байт),
 *  затем бинарные кадры. Проверяем границы блока, 4 < jsonLen ≤ length - 4 и разумный лимит jsonLen.
 */
export function parseMotionBlockHeader(packBuf, offset, length, label = 'motion') {
  if (!Buffer.isBuffer(packBuf)) throw new Error(`${label}: ожидается Buffer пака`);
  if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length <= 0) {
    throw new Error(`${label}: некорректные offset/length блока (${offset}, ${length})`);
  }
  if (offset + length > packBuf.length) {
    throw new Error(`${label}: блок [${offset}, ${offset + length}) выходит за размер пака ${packBuf.length} Б`);
  }
  if (length <= 4) throw new Error(`${label}: длина блока ${length} Б должна быть > 4`);
  const jsonLength = packBuf.readUInt32LE(offset);
  if (jsonLength <= 4 || jsonLength > length - 4) {
    throw new Error(
      `${label}: некорректная длина JSON-заголовка блока ${jsonLength} при длине блока ${length} Б (нужно 4 < jsonLen ≤ ${length - 4})`,
    );
  }
  if (jsonLength > BIN_JSON_MAX_BYTES) {
    throw new Error(`${label}: JSON-заголовок блока ${jsonLength} Б превышает лимит ${BIN_JSON_MAX_BYTES} Б`);
  }
  const jsonText = packBuf
    .subarray(offset + 4, offset + 4 + jsonLength)
    .toString('utf8')
    .replace(/^\uFEFF/, '');
  let header;
  try {
    header = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(`${label}: JSON-заголовок блока не разобран: ${errMessage(e)}`);
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new Error(`${label}: JSON-заголовок блока должен быть объектом`);
  }
  return { jsonLength, header };
}

/**
 * Общая нормализация JSON-заголовка блока (первого блока пака или блока движения):
 * frames (n), fps, durationSec = frames/fps, phases [{ label, startSec, endSec }],
 * equipment (уникальные ding[].art), framesFree/framesFixed (длины frei/fest; это 66-индексные
 * наборы свободных/фиксированных суставов, не кадры — см. docs/VX-01-BOOCA-2027-01-02.md), contactSec (kontakt).
 */
function normalizeHeaderCore(header, label) {
  if (!header || typeof header !== 'object') throw new Error(`${label}: шапка не объект`);
  const frames = Number(header.n);
  const fps = Number(header.fps);
  if (!Number.isFinite(frames) || frames <= 0) throw new Error(`${label}: n (frames) должно быть > 0`);
  if (!Number.isFinite(fps) || fps <= 0) throw new Error(`${label}: fps должно быть > 0`);
  if (!Array.isArray(header.phasen) || header.phasen.length === 0)
    throw new Error(`${label}: phasen — непустой массив`);
  const phases = header.phasen.map((entry, i) => {
    if (!Array.isArray(entry) || entry.length < 3) {
      throw new Error(`${label}: phasen[${i}] — [label, startSec, endSec]`);
    }
    const [phaseLabel, startSec, endSec] = entry;
    if (typeof phaseLabel !== 'string' || !phaseLabel.trim()) throw new Error(`${label}: phasen[${i}].label — строка`);
    if (typeof startSec !== 'number' || !Number.isFinite(startSec) || startSec < 0) {
      throw new Error(`${label}: phasen[${i}].startSec — неотрицательное число`);
    }
    if (typeof endSec !== 'number' || !Number.isFinite(endSec) || endSec <= startSec) {
      throw new Error(`${label}: phasen[${i}].endSec должен быть > startSec`);
    }
    return { label: phaseLabel.trim(), startSec: round3(startSec), endSec: round3(endSec) };
  });
  const ding = Array.isArray(header.ding) ? header.ding : [];
  const equipment = [];
  const seenEq = new Set();
  for (const item of ding) {
    if (!item || typeof item !== 'object') continue;
    const art = typeof item.art === 'string' ? item.art.trim() : '';
    if (art && !seenEq.has(art)) {
      seenEq.add(art);
      equipment.push(art);
    }
  }
  const frei = Array.isArray(header.frei) ? header.frei : [];
  const fest = Array.isArray(header.fest) ? header.fest : [];
  const core = {
    frames,
    fps,
    durationSec: round3(frames / fps),
    phases,
    equipment,
    framesFree: frei.length,
    framesFixed: fest.length,
  };
  const kontakt = Number(header.kontakt);
  if (Number.isFinite(kontakt) && kontakt >= 0) core.contactSec = round3(kontakt);
  return core;
}

/** Поля пака: шапка первого блока (offset 0) + framesFree/framesFixed/id/file. */
export function normalizePackHeader(header, packId, file) {
  const core = normalizeHeaderCore(header, packId);
  const pack = {
    id: packId,
    file,
    frames: core.frames,
    fps: core.fps,
    durationSec: core.durationSec,
    phases: core.phases,
    equipment: core.equipment,
    framesFree: core.framesFree,
    framesFixed: core.framesFixed,
  };
  if (core.contactSec !== undefined) pack.contactSec = core.contactSec;
  return pack;
}

/** Поля движения: собственные frames/fps/durationSec/phases/equipment[/contactSec] из его блока. */
export function normalizeMotionHeader(header, label) {
  const core = normalizeHeaderCore(header, label);
  const motion = {
    frames: core.frames,
    fps: core.fps,
    durationSec: core.durationSec,
    phases: core.phases,
    equipment: core.equipment,
  };
  if (core.contactSec !== undefined) motion.contactSec = core.contactSec;
  return motion;
}

/** Кандидаты на постеры: приоритет Verified → Partly → Calculated, затем порядок групп и галереи. */
export function selectPosterCandidates(groups) {
  const out = [];
  groups.forEach((group, groupIdx) => {
    group.motions.forEach((motion, motionIdx) => {
      out.push({
        slug: motion.slug,
        name: motion.name,
        tier: motion.tier,
        group: group.id,
        order: [TIER_PRIORITY[motion.tier] ?? 3, groupIdx, motionIdx],
      });
    });
  });
  out.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2]);
  return out;
}

/** ─────────────────────────── сеть ─────────────────────────── */

async function requestText(url, label) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.retryable = res.status === 429 || res.status >= 500;
        throw err;
      }
      return await res.text();
    } catch (e) {
      lastError = e;
      const retryable = e && typeof e === 'object' && 'retryable' in e ? e.retryable === true : true;
      if (!retryable) break;
      if (attempt < 3) await sleep(400 * attempt);
    }
  }
  throw new Error(`не удалось скачать ${label}: ${errMessage(lastError)}`);
}

async function requestBuffer(url, label, timeoutMs = 120000) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.retryable = res.status === 429 || res.status >= 500;
        throw err;
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastError = e;
      const retryable = e && typeof e === 'object' && 'retryable' in e ? e.retryable === true : true;
      if (!retryable) break;
      if (attempt < 3) await sleep(400 * attempt);
    }
  }
  throw new Error(`не удалось скачать ${label}: ${errMessage(lastError)}`);
}

function fetchFailure(message, retryable) {
  const err = new Error(message);
  err.retryable = retryable;
  return err;
}

/**
 * Полный .bin пака в память с жёстким лимитом размера (PACK_MAX_BYTES): Content-Length проверяется до чтения,
 * тело читается потоково и обрывается при превышении лимита. В репозиторий/public файл не пишется.
 */
async function fetchPackBuffer(packId, label) {
  const url = `${RAW_BASE}app/a/pakete/${packId}.bin`;
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(180000),
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.retryable = res.status === 429 || res.status >= 500;
        throw err;
      }
      const contentLength = Number(res.headers.get('content-length'));
      if (Number.isFinite(contentLength) && contentLength > PACK_MAX_BYTES) {
        throw fetchFailure(`${label}: Content-Length ${contentLength} Б превышает лимит ${PACK_MAX_BYTES} Б`, false);
      }
      const chunks = [];
      let total = 0;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          total += value.byteLength;
          if (total > PACK_MAX_BYTES) {
            try {
              await reader.cancel();
            } catch {
              // отмена потока после превышения лимита не должна маскировать исходную ошибку
            }
            throw fetchFailure(`${label}: пак превысил лимит ${PACK_MAX_BYTES} Б`, false);
          }
          chunks.push(Buffer.from(value));
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        total = buf.length;
        if (total > PACK_MAX_BYTES) {
          throw fetchFailure(`${label}: пак превысил лимит ${PACK_MAX_BYTES} Б`, false);
        }
        chunks.push(buf);
      }
      const buffer = Buffer.concat(chunks, total);
      if (buffer.length <= 4) {
        throw fetchFailure(`${label}: файл пака слишком мал для заголовка блока (${buffer.length} Б)`, false);
      }
      if (buffer.length > PACK_MAX_BYTES) {
        throw fetchFailure(`${label}: пак ${buffer.length} Б превышает лимит ${PACK_MAX_BYTES} Б`, false);
      }
      return buffer;
    } catch (e) {
      lastError = e;
      const retryable = e && typeof e === 'object' && 'retryable' in e ? e.retryable === true : true;
      if (!retryable) break;
      if (attempt < 3) await sleep(400 * attempt);
    }
  }
  throw new Error(`не удалось скачать ${label}: ${errMessage(lastError)}`);
}

/** ─────────────────────────── сборка данных ─────────────────────────── */

function buildAttributionMarkdown(meta) {
  return `# Атрибуция: Booca All Sports — fitness-пак (VX-01)

- Донор: Booca All Sports — ${REPO_URL} (ветка \`${BRANCH}\`)
- Сайт: ${SITE_URL}
- Лицензия кода: Apache-2.0
- Лицензия данных: CC BY 4.0 (\`LICENSE-DATA\`, Attribution 4.0 International)
- Атрибуция: Booca (booca.org)
- Дата генерации: ${meta.generatedAt}
- Постеров: ${meta.fileCount}${meta.galleryMotions ? ` из ${meta.galleryMotions}` : ''}; объём: ${(meta.bytes / 1048576).toFixed(2)} МБ (мягкий предел ${meta.limitMb} МБ${meta.downloadedAll ? '; скачаны все постеры галереи' : ''})
- Использование: «ориентир» в ExerciseLab (вкладка «Техника»); Calculated — расчётная оценка модели, не измерение.

Файлы: \`img/*.webp\` — постеры движений из \`gallery/img/\` (Booca All Sports). Сгенерировано
\`scripts/import-booca-fitness.mjs --fetch\`; не редактировать вручную.
`;
}

function readExistingData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function readExistingPosterIndex() {
  try {
    return JSON.parse(fs.readFileSync(path.join(POSTER_DIR, 'index.json'), 'utf8'));
  } catch {
    return null;
  }
}

function printHelp() {
  console.log(`Booca All Sports — выборочный fitness-импорт (VX-01, волна 34).

Использование:
  node scripts/import-booca-fitness.mjs --list
  node scripts/import-booca-fitness.mjs --dry-run [--posters-max-mb M]
  node scripts/import-booca-fitness.mjs --fetch [--posters-max-mb M] [--generated-at YYYY-MM-DD]
  node scripts/import-booca-fitness.mjs --help

Команды:
  --list        сводка по уже импортированным данным src/data/booca/fitness-motions.json (офлайн)
  --dry-run     план импорта без сети: что и откуда будет скачано, куда записано, лимит постеров
  --fetch       скачать gallery/fitness*.md + app/a/pakete/index.json + 8 полных fitness_*.bin в память
                (≈20.8 МиБ суммарно; лимит ${PACK_MAX_BYTES / 1048576} МиБ/пак; в репозиторий НЕ пишутся) и разобрать
                JSON-заголовки ВСЕХ 375 блоков движений; записать src/data/booca/fitness-motions.json
                (у каждого движения — собственные фазы/кадры/fps/оборудование/contactSec); постеры webp
                (по умолчанию ВСЕ, оригинальные, без пережатия; приоритет Verified → Partly → Calculated)
                в public/exercise-media/booca/img/ + ATTRIBUTION.md + index.json

Флаги:
  --posters-max-mb M     мягкий предел постеров в МБ (дефолт ${DEFAULT_POSTERS_MAX_MB} — все постеры; 0 — без постеров;
                         если суммарно > M — берётся приоритетная часть Verified → Partly → Calculated)
  --generated-at DATE    фиксированная дата генерации (дефолт ${DEFAULT_GENERATED_AT}; не Date.now — детерминизм)

Донор: ${REPO_URL} (Apache-2.0 код, CC BY 4.0 данные, атрибуция Booca / booca.org).
Полные 8 fitness_*.bin (~20.8 МиБ) скачиваются только в память (лимит ${PACK_MAX_BYTES / 1048576} МиБ/пак, в репозиторий/public не пишутся):
по index.json [pack, offset, length] разбираются JSON-заголовки ВСЕХ 375 блоков (n, fps, phasen, ding, frei, fest)
— индивидуальные фазы/кадры/fps/оборудование каждого движения. Бинарные кадры НЕ парсятся и НЕ сохраняются.`);
}

function parseArgs(argv) {
  const opts = { mode: null, postersMaxMb: DEFAULT_POSTERS_MAX_MB, generatedAt: DEFAULT_GENERATED_AT, help: false };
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
    if (arg === '--list' || arg === '--dry-run' || arg === '--fetch') {
      setMode(arg.slice(2));
      continue;
    }
    if (arg === '--posters-max-mb' || arg.startsWith('--posters-max-mb=')) {
      const { value, next } = readValue(arg, i);
      const n = Number(value.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) throw new Error(`--posters-max-mb ожидает число ≥ 0, получено «${value}»`);
      opts.postersMaxMb = n;
      i = next;
      continue;
    }
    if (arg === '--generated-at' || arg.startsWith('--generated-at=')) {
      const { value, next } = readValue(arg, i);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error(`--generated-at ожидает YYYY-MM-DD, получено «${value}»`);
      }
      opts.generatedAt = value;
      i = next;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`неизвестный флаг: ${arg}`);
    throw new Error(`лишний аргумент: ${arg}`);
  }
  return opts;
}

function printList() {
  console.log('Booca All Sports — fitness-пак (VX-01): сохранённые данные');
  console.log(`Донор: ${REPO_URL} · код Apache-2.0 · данные CC BY 4.0 · атрибуция Booca (booca.org)`);
  const data = readExistingData();
  if (!data || !Array.isArray(data.groups)) {
    console.log('Данные ещё не импортированы (src/data/booca/fitness-motions.json отсутствует).');
    console.log('Запустите: node scripts/import-booca-fitness.mjs --dry-run  (план)');
    console.log('           node scripts/import-booca-fitness.mjs --fetch  (все постеры по умолчанию)');
    console.log(`Precache: ${precacheStatusText()}`);
    return;
  }
  const allMotions = data.groups.flatMap((g) => (Array.isArray(g.motions) ? g.motions : []));
  const byTier = { verified: 0, partly: 0, calculated: 0 };
  for (const m of allMotions) if (byTier[m.tier] !== undefined) byTier[m.tier] += 1;
  const withImage = allMotions.filter((m) => typeof m.image === 'string' && m.image).length;
  const withOwnPhases = allMotions.filter((m) => Array.isArray(m.phases) && m.phases.length > 0).length;
  console.log(`Дата генерации: ${data.generatedAt ?? '?'}`);
  console.log(
    `Движений: ${allMotions.length}; групп: ${data.groups.length}; тиры: verified ${byTier.verified}, partly ${byTier.partly}, calculated ${byTier.calculated}; с постером: ${withImage}; с индивидуальными фазами: ${withOwnPhases}`,
  );
  console.log('');
  for (const g of data.groups) {
    const motions = Array.isArray(g.motions) ? g.motions : [];
    const v = motions.filter((m) => m.tier === 'verified').length;
    const p = motions.filter((m) => m.tier === 'partly').length;
    const c = motions.filter((m) => m.tier === 'calculated').length;
    console.log(
      `  ${String(g.id).padEnd(10)} ${String(g.label ?? '').padEnd(12)} ${String(motions.length).padStart(3)} движений (verified ${v}, partly ${p}, calculated ${c})`,
    );
  }
  console.log('');
  const packs = Array.isArray(data.packs) ? data.packs : [];
  console.log(
    `Паки (${packs.length}) — шапка первого блока (offset 0) .bin; индивидуальные фазы движений: ${withOwnPhases}/${allMotions.length} (бинарные кадры не хранятся):`,
  );
  for (const p of packs) {
    const phases = (Array.isArray(p.phases) ? p.phases : [])
      .map((ph) => `${ph.label}: ${ph.startSec}–${ph.endSec} с`)
      .join(', ');
    const packMotions = allMotions.filter((m) => m.pack === p.id);
    const packWithPhases = packMotions.filter((m) => Array.isArray(m.phases) && m.phases.length > 0).length;
    console.log(
      `  ${String(p.id).padEnd(20)} [первый блок] ${p.frames} кадров @ ${p.fps} fps (${p.durationSec} с); оборуд.: ${(p.equipment || []).join(', ') || '—'}; фазы: ${phases}; с инд. фазами: ${packWithPhases}/${packMotions.length}`,
    );
  }
  const posterIndex = readExistingPosterIndex();
  if (posterIndex) {
    console.log('');
    const ofGallery =
      typeof posterIndex.galleryMotions === 'number'
        ? ` из ${posterIndex.galleryMotions}${posterIndex.downloadedAll ? ' (все постеры галереи)' : ''}`
        : '';
    console.log(
      `Постеры: ${posterIndex.fileCount} шт.${ofGallery}, ${(posterIndex.bytes / 1048576).toFixed(2)} МБ (мягкий предел ${posterIndex.limitMb} МБ) → public/exercise-media/booca`,
    );
  } else {
    console.log('');
    console.log('Постеры: не скачаны (public/exercise-media/booca/index.json отсутствует).');
  }
  console.log(`Precache: ${precacheStatusText()}`);
}

function precacheStatusText() {
  return isPrecacheExcluded()
    ? 'public/exercise-media/** исключён из PWA precache (vite.config.ts globIgnores)'
    : 'ВНИМАНИЕ: public/exercise-media/** НЕ исключён из PWA precache (vite.config.ts globIgnores)';
}

function printDryRun(opts) {
  const limitMb = opts.postersMaxMb;
  console.log('[booca-fitness] dry-run (без сети)');
  console.log(`  донор: ${REPO_URL} (ветка ${BRANCH}) — код Apache-2.0, данные CC BY 4.0, атрибуция Booca (booca.org)`);
  console.log('  что будет скачано при --fetch:');
  console.log(`    gallery/fitness.md (индекс: 375 движений, 8 групп) — ${RAW_BASE}gallery/fitness.md`);
  for (const g of GROUPS) {
    console.log(`    ${g.file} → группа ${g.id} («${g.label}», пак ${g.pack})`);
  }
  console.log(
    `    app/a/pakete/index.json (соответствие «движение → пак/offset/длина») — ${RAW_BASE}app/a/pakete/index.json`,
  );
  console.log(
    `    8 полных fitness_*.bin в память (≈20.8 МиБ суммарно; лимит ${PACK_MAX_BYTES / 1048576} МиБ/пак; в репозиторий/public НЕ пишутся) → разбор JSON-заголовков 375 блоков движений по index.json [pack, offset, length]; бинарные кадры НЕ парсятся и НЕ сохраняются`,
  );
  for (const g of GROUPS) {
    console.log(
      `      app/a/pakete/${g.pack}.bin → индивидуальные фазы/кадры/fps/оборудование каждого движения (группа ${g.id})`,
    );
  }
  console.log('  результаты:');
  console.log(
    `    ${path.relative(ROOT, DATA_FILE)} (детерминированный JSON, generatedAt=${opts.generatedAt}; у каждого движения свои frames/fps/durationSec/phases/equipment/contactSec; у пака — шапка первого блока offset 0)`,
  );
  console.log(
    `    постеры: ${
      limitMb > 0
        ? `ВСЕ постеры галереи (оригинальные webp, без пережатия; приоритет Verified → Partly → Calculated; мягкий предел ${limitMb} МБ = ${Math.floor(limitMb * 1048576)} Б — берётся приоритетная часть, только если суммарно больше) → public/exercise-media/booca/img/*.webp + ATTRIBUTION.md + index.json`
        : '--posters-max-mb 0 → постеры не скачиваются'
    }`,
  );
  console.log(
    '  сопоставление: index.json[slug] = [pack, offset, length]; пак каждого движения обязан совпадать с группой (иначе ошибка, без выдумывания)',
  );
  console.log(
    '  провенанс: source { name, repo, branch, repoUrl, siteUrl, codeLicense, dataLicense, attribution, role: reference }',
  );
  console.log(`  precache: ${precacheStatusText()}`);
}

/** ─────────────────────────── --fetch ─────────────────────────── */

async function fetchAll(opts) {
  if (!isPrecacheExcluded()) {
    console.warn(
      '[booca-fitness] ВНИМАНИЕ: public/exercise-media/** не исключён из precache (vite.config.ts → VitePWA.workbox.globIgnores).',
    );
  }
  console.log(`[booca-fitness] fetch: ${REPO_URL}@${BRANCH} — generatedAt=${opts.generatedAt}`);
  const [rootMd, ...groupMds] = await Promise.all([
    requestText(`${RAW_BASE}gallery/fitness.md`, 'gallery/fitness.md'),
    ...GROUPS.map((g) => requestText(`${RAW_BASE}${g.file}`, g.file)),
  ]);
  const declaredTotal = parseGalleryCount(rootMd);
  const parsedGroups = GROUPS.map((meta, idx) => {
    const parsed = parseGalleryMarkdown(groupMds[idx]);
    if (parsed.motions.length === 0) throw new Error(`${meta.file}: не найдено ни одного движения`);
    if (parsed.declaredCount !== null && parsed.declaredCount !== parsed.motions.length) {
      throw new Error(
        `${meta.file}: заявлено ${parsed.declaredCount} движений, разобрано ${parsed.motions.length} — прерываю`,
      );
    }
    return { meta, motions: parsed.motions };
  });
  const totalMotions = parsedGroups.reduce((s, g) => s + g.motions.length, 0);
  if (declaredTotal !== null && declaredTotal !== totalMotions) {
    throw new Error(`gallery/fitness.md: заявлено ${declaredTotal} движений, разобрано ${totalMotions} — прерываю`);
  }
  console.log(`[booca-fitness] галерея: ${totalMotions} движений в ${GROUPS.length} группах`);

  const rawIndex = JSON.parse(
    (await requestText(`${RAW_BASE}app/a/pakete/index.json`, 'app/a/pakete/index.json')).replace(/^\uFEFF/, ''),
  );
  const index = parseFitnessIndex(
    rawIndex,
    GROUPS.map((g) => g.pack),
  );
  if (index.size !== totalMotions) {
    throw new Error(`index.json: fitness-записей ${index.size}, а в галерее ${totalMotions} — сопоставление неполное`);
  }

  const packMeta = new Map();
  for (const g of GROUPS) packMeta.set(g.pack, { group: g.id, maxEnd: 0, count: 0 });
  const allSlugs = new Set();
  for (const g of parsedGroups) {
    for (const motion of g.motions) {
      allSlugs.add(motion.slug);
      const entry = index.get(motion.slug);
      if (!entry) throw new Error(`index.json: нет записи для движения «${motion.slug}» (${g.meta.id})`);
      if (entry.pack !== g.meta.pack) {
        throw new Error(
          `index.json: движение «${motion.slug}» лежит в паке ${entry.pack}, ожидался ${g.meta.pack} (${g.meta.id}) — сопоставление неоднозначно`,
        );
      }
      const pm = packMeta.get(entry.pack);
      pm.maxEnd = Math.max(pm.maxEnd, entry.offset + entry.bytes);
      pm.count += 1;
    }
  }
  for (const slug of index.keys()) {
    if (!allSlugs.has(slug)) throw new Error(`index.json: fitness-движение «${slug}» отсутствует в галерее`);
  }

  // Полные .bin в память (в репозиторий/public не пишутся): нужны только JSON-заголовки блоков движений.
  console.log(
    `[booca-fitness] полные паки .bin в память (лимит ${PACK_MAX_BYTES / 1048576} МиБ/пак; бинарные кадры не сохраняются):`,
  );
  const fetchedPacks = await Promise.all(
    GROUPS.map(async (g) => {
      const packId = g.pack;
      const buffer = await fetchPackBuffer(packId, `app/a/pakete/${packId}.bin`);
      return { packId, buffer };
    }),
  );
  const packBuffers = new Map();
  let packsTotalBytes = 0;
  for (const { packId, buffer } of fetchedPacks) {
    packBuffers.set(packId, buffer);
    packsTotalBytes += buffer.length;
    console.log(`  ${packId}: ${buffer.length} Б (${(buffer.length / 1048576).toFixed(2)} МБ)`);
  }
  console.log(`  всего скачано в память: ${packsTotalBytes} Б (${(packsTotalBytes / 1048576).toFixed(2)} МБ)`);

  // JSON-заголовок КАЖДОГО блока движения по index.json [pack, offset, length]:
  // границы блока, 4 < jsonLen <= length - 4, JSON-объект, нормализация и обязательные непустые phasen.
  console.log('[booca-fitness] заголовки блоков движений (offset/length из index.json):');
  const motionMetaBySlug = new Map();
  let motionsWithPhases = 0;
  let blocksBytes = 0;
  for (const g of parsedGroups) {
    for (const motion of g.motions) {
      const entry = index.get(motion.slug);
      if (!entry) throw new Error(`index.json: нет записи для движения «${motion.slug}»`);
      const packBuf = packBuffers.get(entry.pack);
      if (!packBuf) throw new Error(`${entry.pack}: буфер пака не скачан`);
      const where = `${entry.pack}:${motion.slug}`;
      const { header } = parseMotionBlockHeader(packBuf, entry.offset, entry.bytes, where);
      const fields = normalizeMotionHeader(header, where);
      if (!Array.isArray(fields.phases) || fields.phases.length === 0) {
        throw new Error(`${where}: у движения нет индивидуальных фаз (phasen)`);
      }
      motionsWithPhases += 1;
      blocksBytes += entry.bytes;
      motionMetaBySlug.set(motion.slug, fields);
    }
  }
  if (motionsWithPhases !== totalMotions || motionMetaBySlug.size !== totalMotions) {
    throw new Error(
      `заголовки движений: с индивидуальными фазами ${motionsWithPhases} из ${totalMotions} — неполный разбор`,
    );
  }
  console.log(
    `  блоков разобрано: ${motionMetaBySlug.size}/${totalMotions}; с индивидуальными фазами: ${motionsWithPhases}/${totalMotions}; суммарный размер блоков: ${blocksBytes} Б`,
  );

  // Поля пака (обратная совместимость) — шапка ПЕРВОГО блока (offset 0), как и прежний Range с байта 0.
  console.log('[booca-fitness] паки: шапка первого блока (offset 0):');
  const packs = [];
  for (const g of GROUPS) {
    const packId = g.pack;
    const buf = packBuffers.get(packId);
    const parsed = parseBinHeader(buf);
    if (!parsed.complete) throw new Error(`${packId}: JSON-блок шапки первого блока (offset 0) не разобран`);
    const pack = normalizePackHeader(parsed.header, packId, `app/a/pakete/${packId}.bin`);
    const pm = packMeta.get(packId);
    packs.push({
      ...pack,
      group: g.id,
      motionCount: pm.count,
      bytes: pm.maxEnd,
      headerJsonBytes: parsed.jsonLength,
    });
    console.log(
      `  ${packId}: ${buf.length} Б, JSON первого блока ${parsed.jsonLength} Б → ${pack.frames} кадров @ ${pack.fps} fps, ${pack.phases.length} фаз, оборуд.: ${pack.equipment.join(', ') || '—'}`,
    );
  }
  packBuffers.clear();

  // Постеры: по умолчанию ВСЕ (оригинальные webp как есть, без пережатия), порядок Verified → Partly → Calculated.
  // Мягкий предел (дефолт 60 МБ) применяется только если суммарно больше: берём приоритетный префикс.
  // Скачиваем пачками по 8 в память, в репозиторий пишем после успешного прохода (temp-папка → rename).
  const maxBytes = Math.floor(opts.postersMaxMb * 1048576);
  let posterItems = [];
  let posterBytes = 0;
  let posterCandidatesCount = 0;
  const posterBuffers = new Map();
  if (maxBytes > 0) {
    const candidates = selectPosterCandidates(
      parsedGroups.map((g) => ({
        id: g.meta.id,
        motions: g.motions.map((m) => ({ slug: m.slug, name: m.name, tier: m.tier })),
      })),
    );
    posterCandidatesCount = candidates.length;
    console.log(
      `[booca-fitness] постеры: все постеры галереи, кандидатов ${candidates.length} (приоритет Verified → Partly → Calculated), мягкий предел ${opts.postersMaxMb} МБ (${maxBytes} Б)`,
    );
    let prefetched = 0;
    let stopped = false;
    while (prefetched < candidates.length && !stopped) {
      const batch = candidates.slice(prefetched, prefetched + POSTER_FETCH_BATCH);
      prefetched += batch.length;
      const fetched = await Promise.all(
        batch.map(async (cand) => {
          const url = `${RAW_BASE}gallery/img/${cand.slug}.webp`;
          const buf = await requestBuffer(url, `gallery/img/${cand.slug}.webp`, 60000);
          if (
            buf.length < 12 ||
            buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
            buf.subarray(8, 12).toString('ascii') !== 'WEBP'
          ) {
            throw new Error(`gallery/img/${cand.slug}.webp: ответ не похож на WebP (${buf.length} Б)`);
          }
          return { cand, buf };
        }),
      );
      for (const { cand, buf } of fetched) {
        if (posterBytes + buf.length > maxBytes) {
          stopped = true;
          break;
        }
        posterBytes += buf.length;
        posterBuffers.set(cand.slug, buf);
        posterItems.push({
          slug: cand.slug,
          name: cand.name,
          tier: cand.tier,
          group: cand.group,
          file: `img/${cand.slug}.webp`,
          bytes: buf.length,
          sha256: sha256(buf),
        });
        if (posterItems.length % 50 === 0) {
          console.log(
            `[booca-fitness] постеры: ${posterItems.length}/${candidates.length} шт., ${(posterBytes / 1048576).toFixed(2)} МБ`,
          );
        }
      }
    }
    const skipped = candidates.length - posterItems.length;
    console.log(
      `[booca-fitness] постеры выбраны: ${posterItems.length} из ${candidates.length} шт., ${posterBytes} Б (${(posterBytes / 1048576).toFixed(2)} МБ)${skipped > 0 ? `, не вошло по мягкому пределу: ${skipped}` : ' — все постеры галереи'}`,
    );
  } else {
    console.log('[booca-fitness] постеры: не скачиваются (--posters-max-mb 0)');
  }

  const imageBySlug = new Map(posterItems.map((it) => [it.slug, it.file]));
  const groups = parsedGroups.map((g) => ({
    id: g.meta.id,
    label: g.meta.label,
    labelEn: g.meta.labelEn,
    motions: g.motions.map((m) => {
      const entry = index.get(m.slug);
      const fields = motionMetaBySlug.get(m.slug);
      if (!fields) throw new Error(`нет JSON-заголовка блока для движения «${m.slug}»`);
      const out = { name: m.name, slug: m.slug, tier: m.tier, pack: entry ? entry.pack : g.meta.pack };
      const image = imageBySlug.get(m.slug);
      if (image) out.image = image;
      out.frames = fields.frames;
      out.fps = fields.fps;
      out.durationSec = fields.durationSec;
      out.phases = fields.phases;
      out.equipment = fields.equipment;
      if (fields.contactSec !== undefined) out.contactSec = fields.contactSec;
      return out;
    }),
  }));
  const data = {
    source: { ...SOURCE_PROVENANCE },
    generatedAt: opts.generatedAt,
    groups,
    packs,
  };

  // Запись: сначала медиа (пофайлово, temp → rename), затем данные (temp → rename).
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DATA_DIR) && fs.lstatSync(DATA_DIR).isSymbolicLink()) {
    throw new Error('src/data/booca не должен быть симлинком');
  }
  if (maxBytes > 0) {
    fs.mkdirSync(PUBLIC_MEDIA_ROOT, { recursive: true });
    if (fs.lstatSync(PUBLIC_MEDIA_ROOT).isSymbolicLink()) {
      throw new Error('public/exercise-media не должен быть симлинком');
    }
    const posterImgDir = path.join(POSTER_DIR, 'img');
    fs.mkdirSync(posterImgDir, { recursive: true });
    for (const item of posterItems) {
      await writeFileAtomicWithRetry(path.join(posterImgDir, `${item.slug}.webp`), posterBuffers.get(item.slug));
    }
    const indexDoc = {
      version: 1,
      pack: 'booca',
      source: { ...SOURCE_PROVENANCE },
      generatedAt: opts.generatedAt,
      limitMb: opts.postersMaxMb,
      galleryMotions: totalMotions,
      downloadedAll: posterItems.length === totalMotions,
      bytes: posterBytes,
      fileCount: posterItems.length,
      items: posterItems,
    };
    await writeFileAtomicWithRetry(path.join(POSTER_DIR, 'index.json'), prettyJson(indexDoc));
    await writeFileAtomicWithRetry(
      path.join(POSTER_DIR, 'ATTRIBUTION.md'),
      buildAttributionMarkdown({
        generatedAt: opts.generatedAt,
        fileCount: posterItems.length,
        bytes: posterBytes,
        limitMb: opts.postersMaxMb,
        galleryMotions: totalMotions,
        downloadedAll: posterItems.length === totalMotions,
      }),
    );
    // Убираем устаревшие постеры, которых нет в текущем наборе (например, после --posters-max-mb).
    const expectedPosterFiles = new Set(posterItems.map((item) => `${item.slug}.webp`));
    for (const name of fs.readdirSync(posterImgDir)) {
      if (!expectedPosterFiles.has(name)) fs.rmSync(path.join(posterImgDir, name), { force: true });
    }
  }
  await writeFileAtomicWithRetry(DATA_FILE, prettyJson(data));

  const tierCounts = { verified: 0, partly: 0, calculated: 0 };
  for (const g of groups) for (const m of g.motions) tierCounts[m.tier] += 1;
  console.log(
    `[booca-fitness] Готово: ${path.relative(ROOT, DATA_FILE)} — ${totalMotions} движений, ${groups.length} групп (verified ${tierCounts.verified}, partly ${tierCounts.partly}, calculated ${tierCounts.calculated}), ${packs.length} паков; индивидуальные фазы: ${motionsWithPhases}/${totalMotions}`,
  );
  if (maxBytes > 0) {
    console.log(
      `[booca-fitness] Готово: public/exercise-media/booca — ${posterItems.length} постеров, ${(posterBytes / 1048576).toFixed(2)} МБ, index.json + ATTRIBUTION.md`,
    );
  }
  console.log(`[booca-fitness] Precache: ${precacheStatusText()}`);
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
    printList();
    return;
  }
  if (opts.mode === 'dry-run') {
    printDryRun(opts);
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
    console.error(`[booca-fitness] FAILED: ${errMessage(e)}`);
    process.exit(1);
  });
}
