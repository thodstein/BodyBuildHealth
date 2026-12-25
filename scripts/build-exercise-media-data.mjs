#!/usr/bin/env node
/**
 * build-exercise-media-data.mjs — генератор производных данных из assets-src/exercise-media/manifest.json.
 *
 * Пишет (детерминированно, с форматированием по .prettierrc):
 *   - assets-src/exercise-media/SHA256SUMS (все ассеты манифеста, сортировка по пути);
 *   - src/data/exercise-media-manifest.ts (метаданные ассетов, без внешних URL);
 *   - src/data/exercise-media-map.ts (121 упражнение: kind/ref/video/poster/frames/variant/note/noteEn);
 *   - src/data/exercise-media-bundle.ts (bundle=true пути, счётчики видео/постеров).
 *
 * Режимы:
 *   (без флагов)  перезаписать SHA256SUMS и TS-файлы из manifest.json;
 *   --check       проверить, что SHA256SUMS и TS-файлы в точности соответствуют manifest.json (exit 1 при расхождении);
 *   --refresh     пересчитать в manifest.json bytes/sha256/width/height/durationSec по файлам на диске
 *                 (нужен ffprobe: --ffprobe <path> | env FFPROBE_PATH | рядом с FFMPEG_PATH | ffprobe из PATH),
 *                 затем перезаписать SHA256SUMS и TS-файлы.
 *
 * Скрипт не скачивает файлы и не меняет состав упражнений/маппинг — только производные данные.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');
const MANIFEST = path.join(SRC, 'manifest.json');
const SUMS = path.join(SRC, 'SHA256SUMS');
const TS_FILES = {
  manifest: 'src/data/exercise-media-manifest.ts',
  map: 'src/data/exercise-media-map.ts',
  bundle: 'src/data/exercise-media-bundle.ts',
};
const TAG = '[build-exercise-media-data]';

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const MODE = has('--check') ? 'check' : has('--refresh') ? 'refresh' : 'write';
const KNOWN_FLAGS = new Set(['--check', '--refresh', '--ffprobe']);
for (const a of argv) {
  if (a.startsWith('--') && !KNOWN_FLAGS.has(a)) throw new Error(`неизвестный флаг: ${a}`);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function sortKeys(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

function omit(obj, keys) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (!keys.includes(k) && v !== undefined) out[k] = v;
  return out;
}

function buildSums(m) {
  return (
    Object.keys(m.assets)
      .sort()
      .map((rel) => `${m.assets[rel].sha256}  ${rel}`)
      .join('\n') + '\n'
  );
}

function buildManifestTs(m) {
  const lines = [];
  lines.push('/**');
  lines.push(' * exercise-media-manifest.ts — метаданные ассетов из assets-src/exercise-media/manifest.json.');
  lines.push(
    ' * Сгенерировано scripts/build-exercise-media-data.mjs; проверка — scripts/sync-exercise-media.mjs --check.',
  );
  lines.push(' * Внешних URL здесь нет (sourceUrl остаётся только в manifest.json).');
  lines.push(' */');
  lines.push("export type ExerciseMediaKind = 'namnq' | 'movekit' | 'gymvisual' | 'motion' | 'librefit' | 'poster';");
  lines.push('export interface ExerciseMediaAssetMetadata {');
  lines.push('  bytes: number;');
  lines.push('  sha256: string;');
  lines.push('  kind: ExerciseMediaKind;');
  lines.push('  bundle: boolean;');
  lines.push('  attribution: string;');
  lines.push('  license: string;');
  lines.push('  width?: number;');
  lines.push('  height?: number;');
  lines.push('  durationSec?: number;');
  lines.push('  frames?: number;');
  lines.push('}');
  lines.push("export const EXERCISE_MEDIA_PUBLIC_BASE = '/exercise-media';");
  lines.push('export const EXERCISE_MEDIA_ASSET_METADATA: Record<string, ExerciseMediaAssetMetadata> = {');
  for (const rel of Object.keys(m.assets).sort()) {
    const meta = omit(m.assets[rel], ['sourceUrl', 'sourceFile', 'sourceRef', 'posterFor']);
    lines.push(`  '${rel}': ${JSON.stringify(meta)},`);
  }
  lines.push('};');
  return lines.join('\n') + '\n';
}

function buildMapTs(m) {
  const lines = [];
  lines.push('/**');
  lines.push(' * exercise-media-map.ts — покрытие 121 упражнения ТА/стронга (strength-sport) медиа-ассетами.');
  lines.push(
    ' * kind: namnq (реальное CC0-видео) | movekit (3D-анимация MoveKit, watermark) | gymvisual (© Gym visual) | motion (видео-анимация по 2 кадрам LibreFit, не съёмка выполнения).',
  );
  lines.push(
    ' * variant=true — базовая/вариантная демонстрация, а не точная копия упражнения (note/noteEn показываются в подписи).',
  );
  lines.push(' * Сгенерировано scripts/build-exercise-media-data.mjs из manifest.json.');
  lines.push(' */');
  lines.push("export type StrengthExerciseMediaKind = 'namnq' | 'movekit' | 'gymvisual' | 'motion';");
  lines.push('export interface StrengthExerciseMediaRef {');
  lines.push('  kind: StrengthExerciseMediaKind;');
  lines.push('  ref: string;');
  lines.push('  video: string;');
  lines.push('  poster: string;');
  lines.push('  frames?: number;');
  lines.push('  variant?: boolean;');
  lines.push('  note?: string;');
  lines.push('  noteEn?: string;');
  lines.push('}');
  lines.push(`export const STRENGTH_EXERCISE_MEDIA_TOTAL = ${Object.keys(m.exercises).length};`);
  lines.push('export const STRENGTH_EXERCISE_MEDIA_MAP: Record<string, StrengthExerciseMediaRef> = {');
  for (const id of Object.keys(m.exercises)) {
    const e = m.exercises[id];
    const obj = { kind: e.kind, ref: e.ref, video: e.video, poster: e.poster };
    if (e.frames) obj.frames = e.frames;
    if (e.variant) obj.variant = true;
    if (e.note) obj.note = e.note;
    if (e.noteEn) obj.noteEn = e.noteEn;
    lines.push(`  ${id}: ${JSON.stringify(obj)},`);
  }
  lines.push('};');
  return lines.join('\n') + '\n';
}

function buildBundleTs(m) {
  const bundle = Object.keys(m.assets)
    .filter((r) => m.assets[r].bundle === true)
    .sort();
  const videos = bundle.filter((r) => /\.mp4$/i.test(r));
  const posters = bundle.filter((r) => !/\.mp4$/i.test(r));
  const lines = [];
  lines.push('/**');
  lines.push(
    ' * exercise-media-bundle.ts — файлы, копируемые в public/exercise-media (APK/WebView core) для всех 121 упражнений.',
  );
  lines.push(
    ' * Сгенерировано scripts/build-exercise-media-data.mjs из manifest.json; public/exercise-media создаёт scripts/sync-exercise-media.mjs.',
  );
  lines.push(' */');
  lines.push('export const EXERCISE_MEDIA_BUNDLE_PATHS: readonly string[] = [');
  for (const rel of bundle) lines.push(`  '${rel}',`);
  lines.push('];');
  lines.push(`export const EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT = ${videos.length};`);
  lines.push(`export const EXERCISE_MEDIA_BUNDLE_POSTER_COUNT = ${posters.length};`);
  return lines.join('\n') + '\n';
}

async function formatTs(source, rel) {
  const file = path.join(ROOT, rel);
  try {
    const cfg = (await prettier.resolveConfig(file)) || {};
    return await prettier.format(source, { ...cfg, filepath: file, parser: 'typescript' });
  } catch {
    return source;
  }
}

async function buildExpected(m) {
  const outputs = { sums: buildSums(m) };
  outputs[TS_FILES.manifest] = await formatTs(buildManifestTs(m), TS_FILES.manifest);
  outputs[TS_FILES.map] = await formatTs(buildMapTs(m), TS_FILES.map);
  outputs[TS_FILES.bundle] = await formatTs(buildBundleTs(m), TS_FILES.bundle);
  return outputs;
}

function filePath(rel) {
  return rel === 'sums' ? SUMS : path.join(ROOT, rel);
}

function resolveFfprobe() {
  const explicit = opt('--ffprobe');
  const cands = [explicit, process.env.FFPROBE_PATH];
  const ff = process.env.FFMPEG_PATH;
  if (ff) cands.push(ff.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'));
  cands.push('ffprobe');
  for (const bin of cands.filter(Boolean)) {
    try {
      const r = execFileSync(bin, ['-version'], { encoding: 'utf8', timeout: 15000 });
      if (/ffprobe version/i.test(r)) return bin;
    } catch {
      /* next */
    }
  }
  return null;
}

function probe(ffprobe, file) {
  const out = execFileSync(
    ffprobe,
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-show_entries',
      'format=duration',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  );
  const j = JSON.parse(out);
  const s = j.streams?.[0] || {};
  const dur = j.format?.duration ? parseFloat(j.format.duration) : undefined;
  return {
    width: Number(s.width) || undefined,
    height: Number(s.height) || undefined,
    durationSec: dur && Number.isFinite(dur) ? Math.round(dur * 100) / 100 : undefined,
  };
}

function refreshManifest(m) {
  const ffprobe = resolveFfprobe();
  if (!ffprobe) throw new Error('для --refresh нужен ffprobe (--ffprobe <path> | FFPROBE_PATH | ffprobe в PATH)');
  let updated = 0;
  for (const [rel, a] of Object.entries(m.assets)) {
    const file = path.join(SRC, rel);
    if (!fs.existsSync(file)) throw new Error(`нет файла assets-src/exercise-media/${rel}`);
    const buf = fs.readFileSync(file);
    const next = { ...a, bytes: buf.length, sha256: sha256(buf) };
    if (/\.(mp4|webp)$/i.test(rel)) {
      const p = probe(ffprobe, file);
      if (p.width && p.height) {
        next.width = p.width;
        next.height = p.height;
      }
      if (/\.mp4$/i.test(rel) && p.durationSec) next.durationSec = p.durationSec;
    }
    if (JSON.stringify(next) !== JSON.stringify(a)) updated++;
    m.assets[rel] = next;
  }
  m.assets = sortKeys(m.assets);
  fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 1) + '\n', 'utf8');
  console.log(`${TAG} refresh: обновлено записей ${updated} из ${Object.keys(m.assets).length}`);
}

async function main() {
  const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  if (m.version !== 2) throw new Error(`manifest version ${m.version} != 2`);
  if (MODE === 'refresh') refreshManifest(m);
  const expected = await buildExpected(m);
  if (MODE === 'check') {
    const errors = [];
    for (const [key, want] of Object.entries(expected)) {
      const file = filePath(key);
      if (!fs.existsSync(file)) {
        errors.push(`нет файла ${key === 'sums' ? 'assets-src/exercise-media/SHA256SUMS' : key}`);
        continue;
      }
      const have = fs.readFileSync(file, 'utf8');
      if (have !== want) {
        errors.push(
          `${key === 'sums' ? 'SHA256SUMS' : key}: расходится с manifest.json (пересоберите: node scripts/build-exercise-media-data.mjs)`,
        );
      }
    }
    if (errors.length) {
      for (const e of errors) console.error('  -', e);
      throw new Error(`build-exercise-media-data check FAILED (${errors.length})`);
    }
    console.log(
      `${TAG} check OK: SHA256SUMS + 3 TS-файла соответствуют manifest.json (${Object.keys(m.assets).length} ассетов, ${Object.keys(m.exercises).length} упражнений)`,
    );
    return;
  }
  for (const [key, content] of Object.entries(expected)) {
    fs.writeFileSync(filePath(key), content, 'utf8');
  }
  console.log(
    `${TAG} записано: SHA256SUMS + 3 TS-файла (${Object.keys(m.assets).length} ассетов, ${Object.keys(m.exercises).length} упражнений)`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`${TAG} FAILED: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
