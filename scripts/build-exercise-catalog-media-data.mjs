#!/usr/bin/env node
/**
 * build-exercise-catalog-media-data.mjs — генератор TS-данных и SHA256SUMS из
 * assets-src/exercise-catalog-media/manifest.json (медиа основного каталога тренировок).
 *
 * Режимы: (без флагов) — перезаписать; --check — сверить без записи.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-catalog-media');
const MANIFEST = path.join(SRC, 'manifest.json');
const SUMS = path.join(SRC, 'SHA256SUMS');
const TS_FILE = 'src/data/exercise-catalog-media.ts';
const CHECK = process.argv.includes('--check');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function buildSums(m) {
  return (
    Object.keys(m.assets)
      .sort()
      .map((rel) => `${m.assets[rel].sha256}  ${rel}`)
      .join('\n') + '\n'
  );
}

function buildTs(m) {
  const lines = [];
  lines.push('/**');
  lines.push(' * exercise-catalog-media.ts — медиа-карта основного каталога тренировок (Exercise Lab / BB-план).');
  lines.push(
    ' * Сгенерировано scripts/build-exercise-catalog-media-data.mjs из assets-src/exercise-catalog-media/manifest.json.',
  );
  lines.push(' * Внешних URL здесь нет (sourceUrl остаётся только в manifest.json).');
  lines.push(' */');
  lines.push(
    "export type CatalogExerciseMediaKind = 'namnq' | 'talktofit' | 'brick' | 'clip' | 'photos' | 'musclewiki' | 'jefit' | 'wger' | 'oed';",
  );
  lines.push('export interface CatalogExerciseMediaRef {');
  lines.push('  kind: CatalogExerciseMediaKind;');
  lines.push('  ref: string;');
  lines.push('  video?: string;');
  lines.push('  image?: string;');
  lines.push('  photos?: string[];');
  lines.push('  variant?: boolean;');
  lines.push('  note?: string;');
  lines.push('  noteEn?: string;');
  lines.push('}');
  lines.push('export interface CatalogExerciseMediaAssetMetadata {');
  lines.push('  bytes: number;');
  lines.push('  sha256: string;');
  lines.push(
    "  kind: 'namnq' | 'librefit' | 'talktofit' | 'brick' | 'clip' | 'musclewiki' | 'jefit' | 'wger' | 'oed';",
  );
  lines.push('  width?: number;');
  lines.push('  height?: number;');
  lines.push('  durationSec?: number;');
  lines.push('  attribution: string;');
  lines.push('}');
  lines.push("export const EXERCISE_CATALOG_MEDIA_BASE = '/exercise-catalog-media';");
  lines.push(
    'export const EXERCISE_CATALOG_MEDIA_ASSET_METADATA: Record<string, CatalogExerciseMediaAssetMetadata> = {',
  );
  for (const rel of Object.keys(m.assets).sort()) {
    const a = m.assets[rel];
    const meta = {
      bytes: a.bytes,
      sha256: a.sha256,
      kind: a.kind,
      ...(a.width ? { width: a.width } : {}),
      ...(a.height ? { height: a.height } : {}),
      ...(a.durationSec ? { durationSec: a.durationSec } : {}),
      attribution: a.attribution,
    };
    lines.push(`  '${rel}': ${JSON.stringify(meta)},`);
  }
  lines.push('};');
  lines.push(`export const EXERCISE_CATALOG_MEDIA_TOTAL = ${Object.keys(m.exercises).length};`);
  lines.push('export const EXERCISE_CATALOG_MEDIA_MAP: Record<string, CatalogExerciseMediaRef> = {');
  for (const id of Object.keys(m.exercises)) {
    const e = m.exercises[id];
    let obj;
    if (e.kind === 'photos') {
      obj = { kind: e.kind, ref: e.ref, photos: e.photos };
    } else if (e.kind === 'jefit' || e.kind === 'oed') {
      obj = {
        kind: e.kind,
        ref: e.ref,
        image: e.image,
        ...(e.variant ? { variant: true } : {}),
        ...(e.note ? { note: e.note } : {}),
        ...(e.noteEn ? { noteEn: e.noteEn } : {}),
      };
    } else {
      obj = {
        kind: e.kind,
        ref: e.ref,
        video: e.video,
        ...(e.variant ? { variant: true } : {}),
        ...(e.note ? { note: e.note } : {}),
        ...(e.noteEn ? { noteEn: e.noteEn } : {}),
      };
    }
    lines.push(`  ${id}: ${JSON.stringify(obj)},`);
  }
  lines.push('};');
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

async function main() {
  const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  if (m.version !== 1) throw new Error(`manifest version ${m.version} != 1`);
  const expected = {
    sums: buildSums(m),
    [TS_FILE]: await formatTs(buildTs(m), TS_FILE),
  };
  if (CHECK) {
    const errors = [];
    for (const [key, want] of Object.entries(expected)) {
      const file = key === 'sums' ? SUMS : path.join(ROOT, key);
      if (!fs.existsSync(file)) {
        errors.push(`нет файла ${key}`);
        continue;
      }
      if (fs.readFileSync(file, 'utf8') !== want) errors.push(`${key}: расходится с manifest.json`);
    }
    if (errors.length) {
      for (const e of errors) console.error('  -', e);
      throw new Error(`build-exercise-catalog-media-data check FAILED (${errors.length})`);
    }
    console.log(
      `[build-exercise-catalog-media-data] check OK: SHA256SUMS + ${TS_FILE} соответствуют manifest.json (${Object.keys(m.assets).length} ассетов, ${Object.keys(m.exercises).length} упражнений)`,
    );
    return;
  }
  for (const [key, content] of Object.entries(expected)) {
    fs.writeFileSync(key === 'sums' ? SUMS : path.join(ROOT, key), content, 'utf8');
  }
  console.log(
    `[build-exercise-catalog-media-data] записано: SHA256SUMS + ${TS_FILE} (${Object.keys(m.assets).length} ассетов, ${Object.keys(m.exercises).length} упражнений)`,
  );
}

main().catch((e) => {
  console.error(`[build-exercise-catalog-media-data] FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
