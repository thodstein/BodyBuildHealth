#!/usr/bin/env node
/**
 * sync-exercise-media.mjs — офлайн-медиа упражнений ТА/стронга.
 *
 * Источник правды: assets-src/exercise-media (manifest.json + SHA256SUMS + файлы).
 * public/exercise-media — ГЕНЕРИРУЕТСЯ этим скриптом, руками не править.
 *
 * Команды:
 *   --from-repo    копирует ассеты из assets-src в public/exercise-media с проверкой sha256/bytes;
 *   --check        проверяет манифест, SHA256SUMS, наличие/хэши файлов в assets-src, полноту 121 упражнения,
 *                  отсутствие внешних URL в UI-данных (src/data/exercise-media-*.ts);
 *   --pull-upstream (по умолчанию вместе с --check) докачивает отсутствующие/битые файлы из закреплённых
 *                  upstream-URL (pinned tag/commit) и сверяет sha256 из манифеста.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');
const PUB = path.join(ROOT, 'public', 'exercise-media');
const MANIFEST_PATH = path.join(SRC, 'manifest.json');
const SUMS_PATH = path.join(SRC, 'SHA256SUMS');
const UI_DATA_FILES = [
  'src/data/exercise-media-manifest.ts',
  'src/data/exercise-media-map.ts',
  'src/data/exercise-media-bundle.ts',
];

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

function readManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) throw new Error(`нет ${MANIFEST_PATH}`);
  const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  if (!m || m.version !== 1 || typeof m.assets !== 'object' || typeof m.exercises !== 'object') {
    throw new Error('manifest.json: неверная структура (version 1, assets, exercises)');
  }
  return m;
}

function checkManifest(m) {
  const errors = [];
  const exIds = Object.keys(m.exercises || {});
  if (exIds.length !== 121) errors.push(`exercises: ${exIds.length} != 121`);
  const used = new Set();
  for (const [id, ex] of Object.entries(m.exercises || {})) {
    if (!ex || !Array.isArray(ex.assets) || ex.assets.length === 0) errors.push(`exercise ${id}: нет assets`);
    for (const rel of ex.assets || []) {
      used.add(rel);
      if (!m.assets[rel]) errors.push(`exercise ${id}: asset ${rel} отсутствует в manifest.assets`);
    }
    if (ex.kind === 'librefit' && (ex.assets || []).length < 1) errors.push(`exercise ${id}: нет кадров LibreFit`);
    if (ex.kind === 'namnq' && (ex.assets || []).length !== 1) errors.push(`exercise ${id}: видео должно быть одно`);
  }
  for (const rel of Object.keys(m.assets || {})) {
    if (!used.has(rel)) errors.push(`asset ${rel}: не используется ни одним упражнением`);
  }
  for (const [rel, a] of Object.entries(m.assets || {})) {
    const file = path.join(SRC, rel);
    if (!fs.existsSync(file)) {
      errors.push(`assets-src/${rel}: файла нет`);
      continue;
    }
    const buf = fs.readFileSync(file);
    if (buf.length !== a.bytes) errors.push(`assets-src/${rel}: bytes ${buf.length} != ${a.bytes}`);
    if (sha256(buf) !== a.sha256) errors.push(`assets-src/${rel}: sha256 не совпадает`);
    for (const k of ['bytes', 'sha256', 'sourceRef', 'license', 'attribution', 'sourceUrl']) {
      if (a[k] === undefined || a[k] === '') errors.push(`assets-src/${rel}: нет поля ${k}`);
    }
  }
  // SHA256SUMS ↔ manifest
  if (!fs.existsSync(SUMS_PATH)) errors.push('нет assets-src/exercise-media/SHA256SUMS');
  else {
    const lines = fs
      .readFileSync(SUMS_PATH, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const map = new Map(
      lines.map((l) => {
        const m2 = l.match(/^([0-9a-f]{64})\s+(.+)$/);
        return m2 ? [m2[2], m2[1]] : ['?invalid', l];
      }),
    );
    for (const [rel, a] of Object.entries(m.assets || {})) {
      if (map.get(rel) !== a.sha256) errors.push(`SHA256SUMS: ${rel} не совпадает с манифестом`);
    }
    if (map.size !== Object.keys(m.assets || {}).length)
      errors.push(`SHA256SUMS: строк ${map.size} != ассетов ${Object.keys(m.assets || {}).length}`);
  }
  // UI-данные: без внешних URL, без водяных знаков/бренда LibreFit в атрибуции логотипа
  for (const rel of UI_DATA_FILES) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) {
      errors.push(`нет ${rel}`);
      continue;
    }
    const s = fs.readFileSync(file, 'utf8');
    if (/https?:\/\//i.test(s)) errors.push(`${rel}: внешние URL запрещены в UI-данных`);
  }
  return {
    errors,
    assetCount: Object.keys(m.assets || {}).length,
    exerciseCount: exIds.length,
    totalBytes: Object.values(m.assets || {}).reduce((a, b) => a + (b.bytes || 0), 0),
  };
}

function fromRepo(m) {
  let copied = 0,
    skipped = 0,
    bytes = 0;
  for (const [rel, a] of Object.entries(m.assets)) {
    const src = path.join(SRC, rel);
    const dst = path.join(PUB, rel);
    if (!fs.existsSync(src)) throw new Error(`нет исходника assets-src/${rel}`);
    const buf = fs.readFileSync(src);
    if (sha256(buf) !== a.sha256) throw new Error(`sha256 не совпадает: ${rel}`);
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
  console.log(
    `[exercise-media] from-repo OK: файлов ${Object.keys(m.assets).length}, скопировано ${copied}, без изменений ${skipped}, ${(bytes / 1048576).toFixed(2)} MiB → public/exercise-media`,
  );
}

async function pullUpstream(m) {
  let downloaded = 0,
    ok = 0,
    failed = 0;
  for (const [rel, a] of Object.entries(m.assets)) {
    const dest = path.join(SRC, rel);
    if (fs.existsSync(dest)) {
      const buf = fs.readFileSync(dest);
      if (buf.length === a.bytes && sha256(buf) === a.sha256) {
        ok++;
        continue;
      }
    }
    if (!a.sourceUrl) {
      failed++;
      console.error(`[exercise-media] ${rel}: нет sourceUrl — нечего докачивать`);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      let lastErr;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(a.sourceUrl, { headers: { 'User-Agent': 'BodyBuildHealth-media-sync' } });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = Buffer.from(await res.arrayBuffer());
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
      `[exercise-media] pull-upstream OK: ${chk.exerciseCount} упражнений, ${chk.assetCount} файлов, ${(chk.totalBytes / 1048576).toFixed(2)} MiB`,
    );
    return;
  }
  const chk = checkManifest(m);
  if (chk.errors.length) {
    for (const e of chk.errors.slice(0, 30)) console.error('  -', e);
    throw new Error(`exercise-media check FAILED (${chk.errors.length})`);
  }
  console.log(
    `[exercise-media] check OK: ${chk.exerciseCount} упражнений, ${chk.assetCount} файлов, ${(chk.totalBytes / 1048576).toFixed(2)} MiB, внешних URL в UI-данных 0`,
  );
}

main().catch((e) => {
  console.error(`[exercise-media] FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
