#!/usr/bin/env node
/**
 * sync-exercise-media.mjs — офлайн-медиа упражнений ТА/стронга (все 121 упражнение).
 *
 * Источник правды: assets-src/exercise-media (manifest.json v2 + SHA256SUMS + файлы).
 * public/exercise-media — ГЕНЕРИРУЕТСЯ этим скриптом, руками не править.
 *
 * Состав бандла (bundle=true):
 *   - основное видео на упражнение: namnq/<slug>.mp4 (CC0), brick/<name>.mp4 (3D Brick 720×720, без watermark),
 *     talktofit/<slug>.mp4 (3D TalkToFit, MIT, 720×720) или clip/<key>.mp4 (реальный видеофрагмент
 *     Rutube/VK Video/Internet Archive);
 *   - постер: posters/<id>.webp (namnq), brick/<name>.webp, talktofit/<slug>.webp или clip/<key>.webp.
 *
 * Команды:
 *   --from-repo     копирует bundle-ассеты из assets-src в public/exercise-media с проверкой sha256/bytes
 *                   и удаляет устаревшие файлы из public/exercise-media;
 *   --check         проверяет манифест, SHA256SUMS, наличие/хэши/сигнатуры файлов, полноту 121 упражнения,
 *                   отсутствие сирот, внешних URL в UI-данных и соответствие сгенерированных TS-файлов
 *                   манифесту (scripts/build-exercise-media-data.mjs --check);
 *   --pull-upstream докачивает отсутствующие/битые файлы с http sourceUrl (namnq) и сверяет sha256;
 *                   brick/talktofit/clip/постеры — перекачать/пересобрать вручную (sourceUrl в манифесте)
 *                   и обновить хэши: node scripts/build-exercise-media-data.mjs --refresh.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');
const PUB = path.join(ROOT, 'public', 'exercise-media');
const MANIFEST_PATH = path.join(SRC, 'manifest.json');
const SUMS_PATH = path.join(SRC, 'SHA256SUMS');
const GEN_SCRIPT = path.join(ROOT, 'scripts', 'build-exercise-media-data.mjs');
const UI_DATA_FILES = [
  'src/data/exercise-media-manifest.ts',
  'src/data/exercise-media-map.ts',
  'src/data/exercise-media-bundle.ts',
];
const EXERCISE_COUNT = 121;
const EXPECTED_KIND_COUNTS = { namnq: 28, brick: 61, talktofit: 19, clip: 13 };
const KINDS = new Set(Object.keys(EXPECTED_KIND_COUNTS));
const ASSET_KINDS = new Set(['namnq', 'brick', 'talktofit', 'clip', 'poster']);
const SAFE_REL = /^(namnq|brick|talktofit|clip|posters)\/[A-Za-z0-9._/-]+$/;
const VIDEO_KINDS = new Set(['namnq', 'brick', 'talktofit', 'clip']);
const MAX_REMOTE_BYTES = 8 * 1024 * 1024;
const CLIP_PLATFORMS = [
  [/^https?:\/\/(?:www\.)?rutube\.ru\//i, 'Rutube:'],
  [/^https?:\/\/(?:www\.|m\.)?(?:vk\.com|vkvideo\.ru)\//i, 'VK Video:'],
  [/^https?:\/\/(?:www\.)?archive\.org\//i, 'Internet Archive:'],
];

/** Проверяет, что clip-ассет (и его постер) честно указывает платформу/статус/атрибуцию. */
function checkClipMeta(rel, a, errors) {
  const platform = CLIP_PLATFORMS.find(([re]) => re.test(a.sourceUrl || ''));
  if (!platform) {
    errors.push(`asset ${rel}: неизвестная платформа clip (${a.sourceUrl || 'нет sourceUrl'})`);
  } else if (!String(a.attribution || '').startsWith(platform[1])) {
    errors.push(`asset ${rel}: attribution должен начинаться с «${platform[1]}» (платформа из sourceUrl)`);
  }
  if (!/личное использование/i.test(a.license || '')) {
    errors.push(`asset ${rel}: clip license должен содержать «личное использование»`);
  }
  if (!/реальный фрагмент/i.test(a.attribution || '')) {
    errors.push(`asset ${rel}: clip attribution без «реальный фрагмент»`);
  }
  if (!/без звука/i.test(a.attribution || '')) {
    errors.push(`asset ${rel}: clip attribution без «без звука»`);
  }
}

const args = new Set(process.argv.slice(2));
const mode = args.has('--from-repo')
  ? 'from-repo'
  : args.has('--check') && !args.has('--pull-upstream')
    ? 'check'
    : args.has('--pull-upstream')
      ? 'pull-upstream'
      : 'from-repo';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function isSafeRel(rel) {
  if (typeof rel !== 'string' || !SAFE_REL.test(rel) || rel.includes('..')) return false;
  return rel.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

function isInside(base, target) {
  const b = path.resolve(base);
  const t = path.resolve(target);
  return t === b || t.startsWith(b + path.sep);
}

/** Запрещает симлинки в base и во всех существующих компонентах rel (защита от записи вне каталога). */
function assertNoSymlinkComponents(base, rel) {
  const basePath = path.resolve(base);
  if (fs.lstatSync(basePath).isSymbolicLink()) throw new Error(`симлинк запрещён: ${basePath}`);
  const parts = rel.split('/');
  let cur = basePath;
  for (const part of parts) {
    cur = path.join(cur, part);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch {
      break; // оставшихся компонентов ещё нет
    }
    if (st.isSymbolicLink()) throw new Error(`симлинк запрещён на пути: ${rel}`);
  }
}

function finitePositive(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function readManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) throw new Error(`нет ${MANIFEST_PATH}`);
  const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  if (
    !m ||
    m.version !== 2 ||
    typeof m.assets !== 'object' ||
    typeof m.exercises !== 'object' ||
    typeof m.sources !== 'object'
  ) {
    throw new Error('manifest.json: неверная структура (version 2, sources, assets, exercises)');
  }
  return m;
}

function checkGenerated() {
  if (!fs.existsSync(GEN_SCRIPT)) return ['нет scripts/build-exercise-media-data.mjs'];
  const r = spawnSync(process.execPath, [GEN_SCRIPT, '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120000,
  });
  if (r.status === 0) return [];
  const out = `${r.stdout || ''}\n${r.stderr || ''}`.trim().split(/\r?\n/).slice(-6).join(' | ');
  return [`сгенерированные TS/SHA256SUMS расходятся с manifest.json: ${out || `exit ${r.status}`}`];
}

/** Структурная проверка манифеста без обращения к диску (перед сетевыми/записывающими операциями). */
function validateManifestShape(m) {
  const errors = [];
  if (Object.keys(m.exercises || {}).length !== EXERCISE_COUNT) errors.push(`exercises != ${EXERCISE_COUNT}`);
  const kindCounts = {};
  for (const [id, ex] of Object.entries(m.exercises || {})) {
    if (!ex || !KINDS.has(ex.kind)) {
      errors.push(`exercise ${id}: неверный kind`);
      continue;
    }
    kindCounts[ex.kind] = (kindCounts[ex.kind] || 0) + 1;
    if (!isSafeRel(ex.video) || !isSafeRel(ex.poster)) errors.push(`exercise ${id}: небезопасные пути`);
    if (ex.kind === 'brick') {
      if (ex.video !== `brick/${ex.ref}.mp4` || ex.poster !== `brick/${ex.ref}.webp`) {
        errors.push(`exercise ${id}: неверные пути brick`);
      }
    } else if (ex.kind === 'talktofit') {
      if (ex.video !== `talktofit/${ex.ref}.mp4` || ex.poster !== `talktofit/${ex.ref}.webp`) {
        errors.push(`exercise ${id}: неверные пути talktofit`);
      }
    } else if (ex.kind === 'clip') {
      if (ex.video !== `clip/${ex.ref}.mp4` || ex.poster !== `clip/${ex.ref}.webp`) {
        errors.push(`exercise ${id}: неверные пути clip`);
      }
    }
  }
  for (const [k, want] of Object.entries(EXPECTED_KIND_COUNTS)) {
    if ((kindCounts[k] || 0) !== want) errors.push(`kind ${k}: ${kindCounts[k] || 0} != ${want}`);
  }
  for (const [rel, a] of Object.entries(m.assets || {})) {
    if (!isSafeRel(rel)) errors.push(`asset ${rel}: небезопасный путь`);
    if (!a || typeof a !== 'object') {
      errors.push(`asset ${rel}: нет записи`);
      continue;
    }
    if (!Number.isInteger(a.bytes) || a.bytes <= 0) errors.push(`asset ${rel}: bytes`);
    if (!/^[0-9a-f]{64}$/.test(a.sha256 || '')) errors.push(`asset ${rel}: sha256`);
    if (!ASSET_KINDS.has(a.kind)) errors.push(`asset ${rel}: kind`);
    if (typeof a.bundle !== 'boolean') errors.push(`asset ${rel}: bundle`);
    if (!a.sourceUrl || !a.license || !a.attribution) errors.push(`asset ${rel}: sourceUrl/license/attribution`);
    if (a.kind === 'clip' || (a.kind === 'poster' && rel.startsWith('clip/'))) {
      checkClipMeta(rel, a, errors);
    }
  }
  return errors;
}

function checkManifest(m) {
  const errors = [];
  const assets = m.assets || {};
  const exercises = m.exercises || {};
  const exIds = Object.keys(exercises);
  if (exIds.length !== EXERCISE_COUNT) errors.push(`exercises: ${exIds.length} != ${EXERCISE_COUNT}`);

  const videoRefs = new Set();
  const posterRefs = new Set();
  const kindCounts = {};
  for (const [id, ex] of Object.entries(exercises)) {
    if (!ex || !KINDS.has(ex.kind)) {
      errors.push(`exercise ${id}: неверный kind ${ex && ex.kind}`);
      continue;
    }
    kindCounts[ex.kind] = (kindCounts[ex.kind] || 0) + 1;
    if (!ex.ref) errors.push(`exercise ${id}: нет ref`);
    if (!isSafeRel(ex.video)) errors.push(`exercise ${id}: небезопасный путь видео ${ex.video}`);
    if (!isSafeRel(ex.poster)) errors.push(`exercise ${id}: небезопасный путь постера ${ex.poster}`);
    if (!ex.video || !assets[ex.video]) errors.push(`exercise ${id}: нет видео-ассета ${ex.video}`);
    if (!ex.poster || !assets[ex.poster]) errors.push(`exercise ${id}: нет постера ${ex.poster}`);
    if (!Array.isArray(ex.assets) || !ex.assets.includes(ex.video) || !ex.assets.includes(ex.poster)) {
      errors.push(`exercise ${id}: assets должен содержать video и poster`);
    }
    if (ex.variant && (!ex.note || !ex.noteEn)) errors.push(`exercise ${id}: variant без note/noteEn`);
    if (ex.kind === 'namnq') {
      if (ex.video !== `namnq/${ex.ref}.mp4`)
        errors.push(`exercise ${id}: namnq видео должно быть namnq/${ex.ref}.mp4`);
      if (ex.poster !== `posters/${id}.webp`)
        errors.push(`exercise ${id}: namnq постер должен быть posters/${id}.webp`);
    } else if (ex.kind === 'brick') {
      if (ex.video !== `brick/${ex.ref}.mp4`)
        errors.push(`exercise ${id}: brick видео должно быть brick/${ex.ref}.mp4`);
      if (ex.poster !== `brick/${ex.ref}.webp`)
        errors.push(`exercise ${id}: brick постер должен быть brick/${ex.ref}.webp`);
    } else if (ex.kind === 'talktofit') {
      if (ex.video !== `talktofit/${ex.ref}.mp4`)
        errors.push(`exercise ${id}: talktofit видео должно быть talktofit/${ex.ref}.mp4`);
      if (ex.poster !== `talktofit/${ex.ref}.webp`)
        errors.push(`exercise ${id}: talktofit постер должен быть talktofit/${ex.ref}.webp`);
    } else if (ex.kind === 'clip') {
      if (ex.video !== `clip/${ex.ref}.mp4`) errors.push(`exercise ${id}: clip видео должно быть clip/${ex.ref}.mp4`);
      if (ex.poster !== `clip/${ex.ref}.webp`)
        errors.push(`exercise ${id}: clip постер должен быть clip/${ex.ref}.webp`);
    }
    if (ex.video) videoRefs.add(ex.video);
    if (ex.poster) posterRefs.add(ex.poster);
  }
  for (const [k, want] of Object.entries(EXPECTED_KIND_COUNTS)) {
    if ((kindCounts[k] || 0) !== want) {
      errors.push(
        `exercises kind ${k}: ${kindCounts[k] || 0} != ${want} (обновите ожидания в sync-exercise-media.mjs при изменении состава)`,
      );
    }
  }

  const disk = [];
  const walk = (dir, base = '') => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = base ? `${base}/${name}` : name;
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        errors.push(`symlink в assets-src/exercise-media/${rel} запрещён`);
        continue;
      }
      if (st.isDirectory()) walk(full, rel);
      else if (rel !== 'manifest.json' && rel !== 'SHA256SUMS') disk.push(rel);
    }
  };
  walk(SRC);
  const diskSet = new Set(disk);
  for (const rel of disk) {
    if (!assets[rel]) errors.push(`лишний файл assets-src/exercise-media/${rel} — нет в манифесте`);
  }

  let bundleCount = 0;
  let bundleBytes = 0;
  let totalBytes = 0;
  for (const [rel, a] of Object.entries(assets)) {
    if (!a || typeof a !== 'object') {
      errors.push(`asset ${rel}: пустая запись`);
      continue;
    }
    if (!isSafeRel(rel)) errors.push(`asset ${rel}: небезопасный путь в манифесте`);
    if (!ASSET_KINDS.has(a.kind)) errors.push(`asset ${rel}: kind ${a.kind}`);
    if (typeof a.bundle !== 'boolean') errors.push(`asset ${rel}: bundle не boolean`);
    for (const k of ['bytes', 'sha256', 'sourceRef', 'license', 'attribution', 'sourceUrl']) {
      if (a[k] === undefined || a[k] === '') errors.push(`asset ${rel}: нет поля ${k}`);
    }
    if (
      !finitePositive(a.width) ||
      !finitePositive(a.height) ||
      !Number.isInteger(a.width) ||
      !Number.isInteger(a.height)
    ) {
      errors.push(`asset ${rel}: width/height должны быть целыми > 0`);
    }
    if (!diskSet.has(rel)) {
      errors.push(`asset ${rel}: файла нет в assets-src/exercise-media`);
      continue;
    }
    if (!isInside(SRC, path.join(SRC, rel))) {
      errors.push(`asset ${rel}: путь вне assets-src/exercise-media`);
      continue;
    }
    const buf = fs.readFileSync(path.join(SRC, rel));
    if (buf.length !== a.bytes) errors.push(`asset ${rel}: bytes ${buf.length} != ${a.bytes}`);
    if (sha256(buf) !== a.sha256) errors.push(`asset ${rel}: sha256 не совпадает`);
    if (/\.mp4$/i.test(rel)) {
      if (buf.length < 12 || buf.toString('ascii', 4, 8) !== 'ftyp')
        errors.push(`asset ${rel}: нет MP4-сигнатуры ftyp`);
      if (!finitePositive(a.durationSec)) errors.push(`asset ${rel}: нет durationSec > 0`);
      if (!VIDEO_KINDS.has(a.kind)) errors.push(`asset ${rel}: видео kind ${a.kind}`);
      const dir = rel.split('/')[0];
      if (a.kind !== dir) errors.push(`asset ${rel}: видео kind ${a.kind} != каталогу ${dir}`);
    } else if (/\.webp$/i.test(rel)) {
      if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
        errors.push(`asset ${rel}: нет WebP-сигнатуры RIFF/WEBP`);
      }
      if (a.kind !== 'poster') errors.push(`asset ${rel}: webp kind ${a.kind} != poster`);
      if (rel.startsWith('clip/')) checkClipMeta(rel, a, errors);
    }
    if (a.bundle) {
      bundleCount++;
      bundleBytes += a.bytes;
      if (!videoRefs.has(rel) && !posterRefs.has(rel)) {
        errors.push(`asset ${rel}: bundle=true, но не используется ни одним упражнением (video/poster)`);
      }
    } else {
      errors.push(`asset ${rel}: вне бандла файлов быть не должно (kind ${a.kind})`);
    }
    totalBytes += a.bytes;
  }
  for (const v of videoRefs) {
    if (!assets[v]) errors.push(`видео ${v} нет в assets`);
    else if (assets[v].bundle !== true) errors.push(`видео ${v} должно быть bundle=true`);
  }
  for (const p of posterRefs) {
    if (!assets[p]) errors.push(`постер ${p} нет в assets`);
    else if (assets[p].bundle !== true) errors.push(`постер ${p} должно быть bundle=true`);
  }

  if (!fs.existsSync(SUMS_PATH)) errors.push('нет assets-src/exercise-media/SHA256SUMS');
  else {
    const lines = fs
      .readFileSync(SUMS_PATH, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const map = new Map();
    for (const l of lines) {
      const m2 = l.match(/^([0-9a-f]{64})  (.+)$/);
      if (!m2) {
        errors.push(`SHA256SUMS: невалидная строка «${l.slice(0, 60)}»`);
        continue;
      }
      if (map.has(m2[2])) errors.push(`SHA256SUMS: дубликат пути ${m2[2]}`);
      map.set(m2[2], m2[1]);
    }
    for (const [rel, a] of Object.entries(assets)) {
      if (map.get(rel) !== a.sha256) errors.push(`SHA256SUMS: ${rel} не совпадает с манифестом`);
    }
    if (map.size !== Object.keys(assets).length) {
      errors.push(`SHA256SUMS: путей ${map.size} != ассетов ${Object.keys(assets).length}`);
    }
  }

  for (const rel of UI_DATA_FILES) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) {
      errors.push(`нет ${rel}`);
      continue;
    }
    const s = fs.readFileSync(file, 'utf8');
    if (/https?:\/\//i.test(s)) errors.push(`${rel}: внешние URL запрещены в UI-данных`);
  }
  errors.push(...checkGenerated());

  return {
    errors,
    exerciseCount: exIds.length,
    exerciseKinds: kindCounts,
    assetCount: Object.keys(assets).length,
    uniqueVideos: videoRefs.size,
    bundleCount,
    bundleBytes,
    totalBytes,
  };
}

function fromRepo(m) {
  const bundle = Object.entries(m.assets).filter(([, a]) => a.bundle === true);
  let copied = 0,
    skipped = 0,
    bytes = 0;
  fs.mkdirSync(PUB, { recursive: true });
  for (const [rel, a] of bundle) {
    if (!isSafeRel(rel)) throw new Error(`небезопасный путь ассета: ${rel}`);
    const src = path.join(SRC, rel);
    const dst = path.join(PUB, rel);
    if (!isInside(SRC, src) || !isInside(PUB, dst)) throw new Error(`путь вне каталога: ${rel}`);
    if (!fs.existsSync(src)) throw new Error(`нет исходника assets-src/${rel}`);
    const buf = fs.readFileSync(src);
    if (sha256(buf) !== a.sha256) throw new Error(`sha256 не совпадает: ${rel}`);
    assertNoSymlinkComponents(PUB, rel);
    if (fs.existsSync(dst)) {
      const old = fs.readFileSync(dst);
      if (old.length === buf.length && sha256(old) === a.sha256) {
        skipped++;
        bytes += buf.length;
        continue;
      }
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (!isInside(PUB, path.dirname(dst))) throw new Error(`каталог вне public/exercise-media: ${rel}`);
    fs.writeFileSync(dst, buf);
    copied++;
    bytes += buf.length;
  }
  const bundleSet = new Set(bundle.map(([rel]) => rel));
  let removed = 0;
  const clean = (dir, base = '') => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = base ? `${base}/${name}` : name;
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        fs.unlinkSync(full);
        removed++;
      } else if (st.isDirectory()) {
        // Папки sportsreflector/ (108 эталонных MP4 + постеров, CC BY 4.0) и booca/ управляются
        // отдельными скриптами и НЕ должны удаляться при sync:exercise-media.
        if (rel === 'sportsreflector' || rel === 'booca') continue;
        clean(full, rel);
        if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
      } else if (!bundleSet.has(rel)) {
        fs.unlinkSync(full);
        removed++;
      }
    }
  };
  clean(PUB);
  console.log(
    `[exercise-media] from-repo OK: бандл ${bundle.length} файлов, скопировано ${copied}, без изменений ${skipped}, удалено устаревших ${removed}, ${(bytes / 1048576).toFixed(2)} MiB → public/exercise-media`,
  );
}

async function pullUpstream(m) {
  const shapeErrors = validateManifestShape(m);
  if (shapeErrors.length) {
    throw new Error(
      `манифест не прошёл структурную проверку перед pull-upstream (${shapeErrors.length}): ${shapeErrors[0]}`,
    );
  }
  let downloaded = 0,
    ok = 0,
    failed = 0;
  for (const [rel, a] of Object.entries(m.assets)) {
    if (!isSafeRel(rel)) {
      failed++;
      console.error(`[exercise-media] небезопасный путь ассета в манифесте: ${rel}`);
      continue;
    }
    const dest = path.join(SRC, rel);
    if (fs.existsSync(dest) && !fs.lstatSync(dest).isSymbolicLink()) {
      const buf = fs.readFileSync(dest);
      if (buf.length === a.bytes && sha256(buf) === a.sha256) {
        ok++;
        continue;
      }
    }
    const pullable = a.kind === 'namnq' && /^https?:\/\//.test(a.sourceUrl || '');
    if (!pullable) {
      failed++;
      console.error(
        `[exercise-media] ${rel}: ассет (${a.kind}) не докачивается автоматически — перекачайте/пересоберите вручную (sourceUrl в manifest.json), затем node scripts/build-exercise-media-data.mjs --refresh`,
      );
      continue;
    }
    try {
      if (!isInside(SRC, dest)) throw new Error('путь вне assets-src/exercise-media');
      assertNoSymlinkComponents(SRC, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      let lastErr;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(a.sourceUrl, {
            headers: { 'User-Agent': 'BodyBuildHealth-media-sync' },
            signal: AbortSignal.timeout(60000),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const cl = Number(res.headers.get('content-length') || 0);
          if (cl > MAX_REMOTE_BYTES) throw new Error(`слишком большой файл: ${cl} B`);
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > MAX_REMOTE_BYTES) throw new Error(`слишком большой файл: ${buf.length} B`);
          if (buf.length !== a.bytes) throw new Error(`bytes ${buf.length} != ${a.bytes}`);
          if (sha256(buf) !== a.sha256) throw new Error('sha256 не совпадает с манифестом');
          fs.writeFileSync(dest, buf);
          downloaded++;
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        }
      }
      if (lastErr) throw lastErr;
    } catch (e) {
      failed++;
      console.error(`[exercise-media] ${rel}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`[exercise-media] pull-upstream: докачано ${downloaded}, уже на месте ${ok}, ошибок ${failed}`);
  if (failed) process.exitCode = 1;
}

async function main() {
  const m = readManifest();
  if (mode === 'from-repo') {
    const chk = checkManifest(m);
    if (chk.errors.length) {
      for (const e of chk.errors.slice(0, 20)) console.error('  -', e);
      throw new Error(`манифест/ассеты не прошли проверку (${chk.errors.length})`);
    }
    fromRepo(m);
    return;
  }
  if (mode === 'pull-upstream') {
    await pullUpstream(m);
    const chk = checkManifest(m);
    if (chk.errors.length) {
      for (const e of chk.errors.slice(0, 20)) console.error('  -', e);
      throw new Error(`после pull-upstream проверка не пройдена (${chk.errors.length})`);
    }
    console.log(
      `[exercise-media] pull-upstream OK: ${chk.exerciseCount} упражнений, ${chk.assetCount} ассетов, ${(chk.totalBytes / 1048576).toFixed(2)} MiB`,
    );
    return;
  }
  const chk = checkManifest(m);
  if (chk.errors.length) {
    for (const e of chk.errors.slice(0, 30)) console.error('  -', e);
    throw new Error(`exercise-media check FAILED (${chk.errors.length})`);
  }
  const kinds = Object.entries(chk.exerciseKinds)
    .map(([k, v]) => `${k} ${v}`)
    .join(' / ');
  console.log(
    `[exercise-media] check OK: ${chk.exerciseCount} упражнений (${kinds}), видео ${chk.uniqueVideos} уник., бандл ${chk.bundleCount} файлов ${(chk.bundleBytes / 1048576).toFixed(2)} MiB, всего ${chk.assetCount} ассетов ${(chk.totalBytes / 1048576).toFixed(2)} MiB, внешних URL в UI-данных 0, TS/SHA синхронны`,
  );
}

main().catch((e) => {
  console.error(`[exercise-media] FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
