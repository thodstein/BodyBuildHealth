#!/usr/bin/env node
/**
 * sync-exercise-catalog-media.mjs — офлайн-медиа основного каталога тренировок
 * (Exercise Lab / BB-план): видео namnq (CC0) + фото-пары LibreFit +
 * 3D-клипы TalkToFit/Brick + клипы Rutube/Bilibili/OK + видео MuscleWiki/wger + GIF JEFIT + анимации OED.
 *
 * Источник правды: assets-src/exercise-catalog-media (manifest.json v1 + SHA256SUMS + файлы).
 * public/exercise-catalog-media — ГЕНЕРИРУЕТСЯ этим скриптом, руками не править.
 *
 * Команды:
 *   --from-repo     копирует bundle-ассеты в public/exercise-catalog-media и удаляет устаревшие;
 *   --check         проверяет манифест, SHA256SUMS, файлы/хэши/сигнатуры, сирот, внешние URL в TS-данных
 *                   и соответствие сгенерированных TS/SHA (build-exercise-catalog-media-data.mjs --check);
 *   --pull-upstream докачивает отсутствующие/битые ассеты с sourceUrl (видео/анимации — как есть; фото LibreFit —
 *                   скачивание + ресайз max-side 560 WebP q72; clip/talktofit и transcoded (локальный transcode
 *                   тяжёлых исходников, например wger 1080p → 720p) — локальные, не докачиваются) и сверяет sha256.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-catalog-media');
const PUB = path.join(ROOT, 'public', 'exercise-catalog-media');
const MANIFEST_PATH = path.join(SRC, 'manifest.json');
const SUMS_PATH = path.join(SRC, 'SHA256SUMS');
const GEN_SCRIPT = path.join(ROOT, 'scripts', 'build-exercise-catalog-media-data.mjs');
const UI_DATA_FILE = 'src/data/exercise-catalog-media.ts';
const ASSET_KINDS = new Set(['namnq', 'librefit', 'talktofit', 'brick', 'clip', 'musclewiki', 'jefit', 'wger', 'oed']);
const VIDEO_KINDS = new Set(['namnq', 'talktofit', 'brick', 'clip', 'musclewiki', 'wger']);
const IMAGE_KINDS = new Set(['jefit', 'oed']);
const EXERCISE_KINDS = new Set([...VIDEO_KINDS, ...IMAGE_KINDS, 'photos']);
const KIND_DIR = {
  namnq: 'namnq',
  librefit: 'photos',
  talktofit: 'talktofit',
  brick: 'brick',
  clip: 'clip',
  musclewiki: 'musclewiki',
  jefit: 'jefit',
  wger: 'wger',
  oed: 'oed',
};
const SAFE_REL = /^(namnq|photos|talktofit|brick|clip|musclewiki|jefit|wger|oed)\/[A-Za-z0-9._/-]+$/;
// wger-видео бывают ~14 MiB; фото/анимации/клипы укладываются в меньший лимит
const MAX_REMOTE_BYTES = 32 * 1024 * 1024;

const args = new Set(process.argv.slice(2));
const mode = args.has('--pull-upstream') ? 'pull-upstream' : args.has('--check') ? 'check' : 'from-repo';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const finitePositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

function isSafeRel(rel) {
  if (typeof rel !== 'string' || !SAFE_REL.test(rel) || rel.includes('..')) return false;
  return rel.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}
function isInside(base, target) {
  const b = path.resolve(base);
  const t = path.resolve(target);
  return t === b || t.startsWith(b + path.sep);
}
function assertNoSymlinkComponents(base, rel) {
  let cur = path.resolve(base);
  if (fs.existsSync(cur) && fs.lstatSync(cur).isSymbolicLink()) throw new Error(`симлинк запрещён: ${cur}`);
  for (const part of rel.split('/')) {
    cur = path.join(cur, part);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch {
      break;
    }
    if (st.isSymbolicLink()) throw new Error(`симлинк запрещён на пути: ${rel}`);
  }
}

function readManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) throw new Error(`нет ${MANIFEST_PATH}`);
  const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  if (!m || m.version !== 1 || typeof m.assets !== 'object' || typeof m.exercises !== 'object') {
    throw new Error('manifest.json: неверная структура (version 1, sources, assets, exercises)');
  }
  return m;
}

function checkGenerated() {
  if (!fs.existsSync(GEN_SCRIPT)) return ['нет scripts/build-exercise-catalog-media-data.mjs'];
  const r = spawnSync(process.execPath, [GEN_SCRIPT, '--check'], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
  if (r.status === 0) return [];
  const out = `${r.stdout || ''}\n${r.stderr || ''}`.trim().split(/\r?\n/).slice(-6).join(' | ');
  return [`сгенерированные TS/SHA256SUMS расходятся с manifest.json: ${out || `exit ${r.status}`}`];
}

function checkManifest(m) {
  const errors = [];
  const assets = m.assets || {};
  const exercises = m.exercises || {};
  const refs = new Set();
  for (const [id, ex] of Object.entries(exercises)) {
    if (!ex || !EXERCISE_KINDS.has(ex.kind)) {
      errors.push(`exercise ${id}: неверный kind`);
      continue;
    }
    if (VIDEO_KINDS.has(ex.kind)) {
      if (!isSafeRel(ex.video) || ex.video !== `${ex.kind}/${ex.ref}.mp4`)
        errors.push(`exercise ${id}: видео ${ex.video}`);
      if (!assets[ex.video]) errors.push(`exercise ${id}: нет ассета ${ex.video}`);
      else if (assets[ex.video].kind !== ex.kind) errors.push(`exercise ${id}: kind ассета ${ex.video}`);
      refs.add(ex.video);
    } else if (IMAGE_KINDS.has(ex.kind)) {
      const suffix = ex.kind === 'jefit' ? 'gif' : '(webp|gif)';
      const okImage =
        isSafeRel(ex.image) &&
        (ex.kind === 'jefit'
          ? ex.image === `jefit/${ex.ref}.gif`
          : ex.image === `oed/${ex.ref}.webp` || ex.image === `oed/${ex.ref}.gif`);
      if (!okImage) errors.push(`exercise ${id}: изображение ${ex.image} (ожидается ${ex.kind}/${ex.ref}.${suffix})`);
      if (!assets[ex.image]) errors.push(`exercise ${id}: нет ассета ${ex.image}`);
      else if (assets[ex.image].kind !== ex.kind) errors.push(`exercise ${id}: kind ассета ${ex.image}`);
      refs.add(ex.image);
    } else {
      if (!Array.isArray(ex.photos) || ex.photos.length < 1 || ex.photos.length > 2)
        errors.push(`exercise ${id}: photos 1..2`);
      for (const p of ex.photos || []) {
        if (!isSafeRel(p) || !p.startsWith(`photos/${id}/`)) errors.push(`exercise ${id}: путь фото ${p}`);
        if (!assets[p]) errors.push(`exercise ${id}: нет ассета ${p}`);
        refs.add(p);
      }
    }
    if ((ex.variant || ex.note || ex.noteEn) && (!ex.note || !ex.noteEn))
      errors.push(`exercise ${id}: variant/note без пары note+noteEn`);
  }
  const disk = [];
  const walk = (dir, base = '') => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = base ? `${base}/${name}` : name;
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        errors.push(`symlink в assets-src/exercise-catalog-media/${rel} запрещён`);
        continue;
      }
      if (st.isDirectory()) walk(full, rel);
      else if (rel !== 'manifest.json' && rel !== 'SHA256SUMS') disk.push(rel);
    }
  };
  walk(SRC);
  const diskSet = new Set(disk);
  for (const rel of disk) if (!assets[rel]) errors.push(`лишний файл ${rel} — нет в манифесте`);

  let bundleCount = 0;
  let bundleBytes = 0;
  let totalBytes = 0;
  for (const [rel, a] of Object.entries(assets)) {
    if (!isSafeRel(rel)) {
      errors.push(`asset ${rel}: небезопасный путь`);
      continue;
    }
    if (!ASSET_KINDS.has(a.kind)) errors.push(`asset ${rel}: kind ${a.kind}`);
    else if (!rel.startsWith(`${KIND_DIR[a.kind]}/`)) errors.push(`asset ${rel}: путь не соответствует kind ${a.kind}`);
    if (typeof a.bundle !== 'boolean') errors.push(`asset ${rel}: bundle не boolean`);
    if (a.transcoded !== undefined && a.transcoded !== true) errors.push(`asset ${rel}: transcoded должен быть true`);
    for (const k of ['bytes', 'sha256', 'sourceRef', 'license', 'attribution', 'sourceUrl']) {
      if (a[k] === undefined || a[k] === '') errors.push(`asset ${rel}: нет поля ${k}`);
    }
    if (!finitePositive(a.width) || !finitePositive(a.height)) errors.push(`asset ${rel}: width/height`);
    if (!diskSet.has(rel)) {
      errors.push(`asset ${rel}: файла нет`);
      continue;
    }
    const buf = fs.readFileSync(path.join(SRC, rel));
    if (buf.length !== a.bytes) errors.push(`asset ${rel}: bytes ${buf.length} != ${a.bytes}`);
    if (sha256(buf) !== a.sha256) errors.push(`asset ${rel}: sha256 не совпадает`);
    if (/\.mp4$/i.test(rel)) {
      if (buf.length < 12 || buf.toString('ascii', 4, 8) !== 'ftyp') errors.push(`asset ${rel}: нет MP4 ftyp`);
      if (!finitePositive(a.durationSec)) errors.push(`asset ${rel}: нет durationSec`);
      if (!VIDEO_KINDS.has(a.kind)) errors.push(`asset ${rel}: видео kind ${a.kind}`);
    } else if (/\.webp$/i.test(rel)) {
      if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP')
        errors.push(`asset ${rel}: нет WebP RIFF/WEBP`);
      if (a.kind !== 'librefit' && a.kind !== 'oed') errors.push(`asset ${rel}: WebP kind ${a.kind}`);
      if (!finitePositive(a.width) || !finitePositive(a.height)) errors.push(`asset ${rel}: width/height`);
    } else if (/\.gif$/i.test(rel)) {
      const sig = buf.toString('ascii', 0, 6);
      if (sig !== 'GIF87a' && sig !== 'GIF89a') errors.push(`asset ${rel}: нет GIF-сигнатуры`);
      if (a.kind !== 'jefit' && a.kind !== 'oed') errors.push(`asset ${rel}: GIF kind ${a.kind}`);
      if (!finitePositive(a.width) || !finitePositive(a.height)) errors.push(`asset ${rel}: width/height`);
      if (!finitePositive(a.durationSec)) errors.push(`asset ${rel}: нет durationSec`);
    } else {
      errors.push(`asset ${rel}: неподдерживаемый формат файла`);
    }
    if (a.bundle) {
      bundleCount++;
      bundleBytes += a.bytes;
      if (!refs.has(rel)) errors.push(`asset ${rel}: bundle=true, но не используется`);
    } else if (refs.has(rel)) {
      errors.push(`asset ${rel}: используется, но bundle=false`);
    }
    totalBytes += a.bytes;
  }
  if (!fs.existsSync(SUMS_PATH)) errors.push('нет SHA256SUMS');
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
        errors.push(`SHA256SUMS: невалидная строка «${l.slice(0, 50)}»`);
        continue;
      }
      if (map.has(m2[2])) errors.push(`SHA256SUMS: дубликат ${m2[2]}`);
      map.set(m2[2], m2[1]);
    }
    for (const [rel, a] of Object.entries(assets)) if (map.get(rel) !== a.sha256) errors.push(`SHA256SUMS: ${rel}`);
    if (map.size !== Object.keys(assets).length)
      errors.push(`SHA256SUMS: путей ${map.size} != ассетов ${Object.keys(assets).length}`);
  }
  const tsPath = path.join(ROOT, UI_DATA_FILE);
  if (!fs.existsSync(tsPath)) errors.push(`нет ${UI_DATA_FILE}`);
  else if (/https?:\/\//i.test(fs.readFileSync(tsPath, 'utf8'))) errors.push(`${UI_DATA_FILE}: внешние URL запрещены`);
  errors.push(...checkGenerated());
  return {
    errors,
    exerciseCount: Object.keys(exercises).length,
    assetCount: Object.keys(assets).length,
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
    const src = path.join(SRC, rel);
    const dst = path.join(PUB, rel);
    if (!isInside(SRC, src) || !isInside(PUB, dst)) throw new Error(`путь вне каталога: ${rel}`);
    if (!fs.existsSync(src)) throw new Error(`нет исходника assets-src/exercise-catalog-media/${rel}`);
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
    `[exercise-catalog-media] from-repo OK: бандл ${bundle.length} файлов, скопировано ${copied}, без изменений ${skipped}, удалено устаревших ${removed}, ${(bytes / 1048576).toFixed(2)} MiB → public/exercise-catalog-media`,
  );
}

async function pullUpstream(m) {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  let downloaded = 0,
    ok = 0,
    failed = 0;
  for (const [rel, a] of Object.entries(m.assets)) {
    if (!isSafeRel(rel)) {
      failed++;
      console.error(`[exercise-catalog-media] небезопасный путь: ${rel}`);
      continue;
    }
    const dest = path.join(SRC, rel);
    if (fs.existsSync(dest)) {
      const buf = fs.readFileSync(dest);
      if (buf.length === a.bytes && sha256(buf) === a.sha256) {
        ok++;
        continue;
      }
    }
    if (a.kind === 'talktofit' || a.kind === 'clip') {
      failed++;
      console.error(
        `[exercise-catalog-media] ${rel}: ${a.kind === 'talktofit' ? 'TalkToFit-клип рендерится локально (ttf-render)' : 'clip — локальный видеофрагмент (Rutube/Bilibili/OK/VK Video/IA)'} — положите файл в assets-src/exercise-catalog-media`,
      );
      continue;
    }
    if (a.transcoded === true) {
      failed++;
      console.error(
        `[exercise-catalog-media] ${rel}: локальный transcode (исходник с sourceUrl ужат локально, sha256 манифеста — от transcode-файла) — положите файл в assets-src/exercise-catalog-media`,
      );
      continue;
    }
    try {
      if (!isInside(SRC, dest)) throw new Error('путь вне assets-src/exercise-catalog-media');
      assertNoSymlinkComponents(SRC, rel);
      const res = await fetch(a.sourceUrl, {
        headers: { 'User-Agent': 'BodyBuildHealth-media-sync' },
        signal: AbortSignal.timeout(240000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cl = Number(res.headers.get('content-length') || 0);
      if (cl > MAX_REMOTE_BYTES) throw new Error(`слишком большой файл: ${cl} B`);
      const src = Buffer.from(await res.arrayBuffer());
      let out;
      if (['namnq', 'brick', 'musclewiki', 'jefit', 'wger', 'oed'].includes(a.kind)) out = src;
      else if (a.kind === 'talktofit') throw new Error('TalkToFit-клип рендерится локально — источник .bin, не MP4');
      else {
        const img = await loadImage(src);
        const scale = Math.min(1, 560 / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale),
          h = Math.round(img.height * scale);
        const canvas = createCanvas(w, h);
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        out = canvas.toBuffer('image/webp', 72);
      }
      if (out.length !== a.bytes || sha256(out) !== a.sha256) throw new Error('sha256/bytes не совпадают с манифестом');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, out);
      downloaded++;
    } catch (e) {
      failed++;
      console.error(`[exercise-catalog-media] ${rel}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`[exercise-catalog-media] pull-upstream: докачано ${downloaded}, уже на месте ${ok}, ошибок ${failed}`);
  if (failed) process.exitCode = 1;
}

async function main() {
  const m = readManifest();
  if (mode === 'pull-upstream') {
    await pullUpstream(m);
    const chk = checkManifest(m);
    if (chk.errors.length) {
      for (const e of chk.errors.slice(0, 20)) console.error('  -', e);
      throw new Error(`после pull-upstream проверка не пройдена (${chk.errors.length})`);
    }
    console.log(
      `[exercise-catalog-media] pull-upstream OK: ${chk.exerciseCount} упражнений, ${chk.assetCount} ассетов`,
    );
    return;
  }
  const chk = checkManifest(m);
  if (chk.errors.length) {
    for (const e of chk.errors.slice(0, 30)) console.error('  -', e);
    throw new Error(`exercise-catalog-media check FAILED (${chk.errors.length})`);
  }
  if (mode === 'from-repo') {
    fromRepo(m);
    return;
  }
  console.log(
    `[exercise-catalog-media] check OK: ${chk.exerciseCount} упражнений, бандл ${chk.bundleCount} файлов ${(chk.bundleBytes / 1048576).toFixed(2)} MiB, всего ${chk.assetCount} ассетов ${(chk.totalBytes / 1048576).toFixed(2)} MiB, внешних URL в UI-данных 0, TS/SHA синхронны`,
  );
}

main().catch((e) => {
  console.error(`[exercise-catalog-media] FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
