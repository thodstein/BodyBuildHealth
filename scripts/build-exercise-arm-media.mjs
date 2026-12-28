#!/usr/bin/env node
/**
 * build-exercise-arm-media.mjs — медиа-карта 167 ARM-упражнений.
 *
 * Два источника демо (оба технически корректны для конкретного упражнения):
 *  - `licensed` — точное лицензированное демо из основного каталога (public/exercise-catalog-media);
 *    только для упражнений, где движение и снаряд реально совпадают (20 шт.);
 *  - `tech_animation` — локальная техническая анимация-схема (public/exercise-arm-media/tech/<id>.mp4
 *    + 2 постера <id>-0/-1.webp), рендерится scripts/render-arm-exercise-videos.mjs (147 шт.).
 * Никаких «похожих» роликов вместо другого упражнения: variant-маппинг удалён.
 *
 * Режимы:
 *   node scripts/build-exercise-arm-media.mjs            — записать manifest + TS
 *   node scripts/build-exercise-arm-media.mjs --check    — проверить без записи
 *   node scripts/build-exercise-arm-media.mjs --posters  — отрендерить постеры licensed-демо (ffmpeg)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT_MANIFEST = path.join(ROOT, 'assets-src', 'exercise-catalog-media', 'manifest.json');
const CAT_PUBLIC = path.join(ROOT, 'public', 'exercise-catalog-media');
const ARM_SRC_DIR = path.join(ROOT, 'assets-src', 'exercise-arm-media');
const MANIFEST = path.join(ARM_SRC_DIR, 'manifest.json');
const ARM_PUBLIC = path.join(ROOT, 'public', 'exercise-arm-media');
const POSTERS_DIR = path.join(ARM_PUBLIC, 'posters');
const TECH_DIR = path.join(ARM_PUBLIC, 'tech');
const TS_FILE = path.join(ROOT, 'src', 'data', 'exercise-arm-media.ts');
const TS_REL = 'src/data/exercise-arm-media.ts';

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const RENDER_POSTERS = args.includes('--posters');
const ffmpegArgIdx = args.indexOf('--ffmpeg');
const FFMPEG = (ffmpegArgIdx >= 0 ? args[ffmpegArgIdx + 1] : '') || process.env.FFMPEG_PATH || 'ffmpeg';

/** 20 упражнений, для которых лицензированное демо совпадает по движению и снаряду. */
const LICENSED_EXACT = {
  wrist_curl_bb: 'wrist_curl_v2',
  wrist_curl_db: 'wrist_curl_db',
  wrist_ext_bb: 'curl_wrist_reverse',
  wrist_ext_db: 'wrist_extension_db',
  preacher_hammer: 'curl_db_preacher',
  hammer_cross_body_db: 'pinwheel_curl',
  hammer_rope_cable: 'bb_brachialis',
  reverse_curl_cable: 'reverse_curl_cable',
  incline_curl_db: 'bb_biceps_long',
  concentration_curl_db: 'curl_concentration',
  biceps_curl_barbell: 'curl_bar',
  biceps_curl_cable: 'cable_curl',
  biceps_curl_band: 'band_curl',
  shoulder_er_cable_90: 'cable_external_rotation',
  shoulder_face_pull_band: 'band_facepull',
  hanging_knee_raise: 'knee_raise',
  pallof_press_cable: 'pallof_press_v2',
  bodyweight_dead_hang: 'tow_hang',
  legs_anchor_goblet_squat: 'goblet_squat',
  legs_anchor_deadlift_barbell: 'deadlift',
};

const TECH_NOTE_RU =
  'Техническая анимация-схема: показывает направление, фазу и рабочий сустав упражнения; это не видео-съёмка и не норматив.';
const TECH_NOTE_EN =
  'Technical animation (movement schematic): shows the direction, phase and working joint; it is not live footage and not a normative standard.';
const TECH_ATTRIBUTION = 'BodyBuildHealth — локальная техническая анимация (схема движения)';
const TECH_LICENSE = 'внутренний ассет проекта (генерируется scripts/render-arm-exercise-videos.mjs)';

/* ── парсинг ARM-каталога (без импорта TS) ─────────────────────────────── */
function parseObjects(src) {
  const out = [];
  let i = 0;
  while (true) {
    const start = src.indexOf('{', i);
    if (start < 0) break;
    let depth = 0;
    let end = -1;
    let q = null;
    for (let j = start; j < src.length; j++) {
      const ch = src[j];
      if (q) {
        if (ch === q && src[j - 1] !== '\\') q = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') q = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end < 0) break;
    const b = src.slice(start, end + 1);
    const id = /(?:^|[\s{])id:\s*'([^']+)'/.exec(b);
    const name = /(?:^|[\s{])name:\s*'([^']+)'/.exec(b);
    if (id && name) out.push({ id: id[1], name: name[1] });
    i = end + 1;
  }
  return out;
}

function loadArmExercises() {
  const base = fs.readFileSync(path.join(ROOT, 'src', 'core', 'exercise-catalog-arm.ts'), 'utf8');
  const exp = fs.readFileSync(path.join(ROOT, 'src', 'engines', 'arm', 'arm-exercise-expansion.ts'), 'utf8');
  const uniq = new Map();
  for (const ex of [...parseObjects(base), ...parseObjects(exp)]) if (!uniq.has(ex.id)) uniq.set(ex.id, ex);
  return [...uniq.values()];
}

function buildManifest(arm, catManifest) {
  const exercises = {};
  const usedSources = new Set();
  for (const ex of arm) {
    const cid = LICENSED_EXACT[ex.id];
    if (cid) {
      const src = catManifest.exercises[cid];
      if (!src || !src.video || src.kind === 'photos') {
        throw new Error(`ARM ${ex.id}: licensed источник ${cid} не найден или без видео`);
      }
      usedSources.add(cid);
      exercises[ex.id] = {
        sourceType: 'licensed',
        sourceCatalogId: cid,
        exact: true,
        variant: false,
      };
    } else {
      exercises[ex.id] = {
        sourceType: 'tech_animation',
        exact: true,
        variant: false,
        noteRu: TECH_NOTE_RU,
        noteEn: TECH_NOTE_EN,
      };
    }
  }
  const sources = {};
  for (const cid of [...usedSources].sort()) {
    const src = catManifest.exercises[cid];
    const asset = catManifest.assets[src.video] || {};
    sources[cid] = {
      catalogId: cid,
      kind: src.kind,
      ref: src.ref,
      video: src.video,
      license: asset.license || '',
      attribution: asset.attribution || '',
      sourceUrl: asset.sourceUrl || '',
    };
  }
  return {
    version: 2,
    generatedAt: '2026-12-27',
    armTotal: arm.length,
    licensedExact: Object.values(exercises).filter((e) => e.sourceType === 'licensed').length,
    techAnimations: Object.values(exercises).filter((e) => e.sourceType === 'tech_animation').length,
    sources,
    exercises,
  };
}

function buildTs(manifest) {
  const lines = [];
  lines.push('/**');
  lines.push(' * exercise-arm-media.ts — медиа-карта 167 ARM-упражнений: лицензированное демо (20 exact)');
  lines.push(' * или локальная техническая анимация-схема (147). Сгенерировано scripts/build-exercise-arm-media.mjs');
  lines.push(' * из assets-src/exercise-arm-media/manifest.json. Внешних URL здесь нет.');
  lines.push(' */');
  lines.push("export type ArmExerciseMediaKind = 'namnq' | 'talktofit' | 'brick' | 'clip' | 'tech';");
  lines.push("export type ArmExerciseMediaSourceType = 'licensed' | 'tech_animation';");
  lines.push('export interface ArmExerciseMediaRef {');
  lines.push('  sourceType: ArmExerciseMediaSourceType;');
  lines.push('  kind: ArmExerciseMediaKind;');
  lines.push('  ref: string;');
  lines.push(
    '  /** Видео: /exercise-catalog-media/... (licensed) или /exercise-arm-media/tech/<id>.mp4 (tech_animation). */',
  );
  lines.push('  video: string;');
  lines.push('  /** Фото-пара (2 WebP-кадра): постеры лицензированного демо или кадры анимации. */');
  lines.push('  photos: string[];');
  lines.push('  exact: boolean;');
  lines.push('  variant: boolean;');
  lines.push('  note?: string;');
  lines.push('  noteEn?: string;');
  lines.push('  attribution: string;');
  lines.push('  license: string;');
  lines.push('}');
  lines.push('/**');
  lines.push(' * Единый 3D-классификатор лицензированного демо: TalkToFit и Brick — 3D-анимация,');
  lines.push(' * namnq — видео-демонстрация. Используется и UI (плеер/библиотека), и движком');
  lines.push(' * (arm-exercise-guide), чтобы подпись «3D-анимация» не расходилась.');
  lines.push(' */');
  lines.push('export function isArm3dDemoKind(kind: string): boolean {');
  lines.push("  return kind === 'talktofit' || kind === 'brick';");
  lines.push('}');
  lines.push("export const ARM_EXERCISE_MEDIA_VIDEO_BASE = '/exercise-catalog-media';");
  lines.push("export const ARM_EXERCISE_MEDIA_ARM_BASE = '/exercise-arm-media';");
  lines.push(`export const ARM_EXERCISE_MEDIA_TOTAL = ${Object.keys(manifest.exercises).length};`);
  lines.push(`export const ARM_EXERCISE_MEDIA_LICENSED_COUNT = ${manifest.licensedExact};`);
  lines.push(`export const ARM_EXERCISE_MEDIA_TECH_COUNT = ${manifest.techAnimations};`);
  lines.push(
    'export const ARM_EXERCISE_MEDIA_SOURCES: Record<string, { kind: ArmExerciseMediaKind; ref: string; video: string; attribution: string; license: string }> = {',
  );
  for (const [cid, s] of Object.entries(manifest.sources)) {
    lines.push(
      `  ${JSON.stringify(cid)}: { kind: ${JSON.stringify(s.kind)}, ref: ${JSON.stringify(s.ref)}, video: ${JSON.stringify('/exercise-catalog-media/' + s.video)}, attribution: ${JSON.stringify(s.attribution)}, license: ${JSON.stringify(s.license)} },`,
    );
  }
  lines.push('};');
  lines.push('export const ARM_EXERCISE_MEDIA_MAP: Record<string, ArmExerciseMediaRef> = {');
  for (const [armId, e] of Object.entries(manifest.exercises)) {
    let ref;
    if (e.sourceType === 'licensed') {
      const s = manifest.sources[e.sourceCatalogId];
      ref = {
        sourceType: 'licensed',
        kind: s.kind,
        ref: s.ref,
        video: `/exercise-catalog-media/${s.video}`,
        photos: [
          `/exercise-arm-media/posters/${e.sourceCatalogId}-0.webp`,
          `/exercise-arm-media/posters/${e.sourceCatalogId}-1.webp`,
        ],
        exact: true,
        variant: false,
        attribution: s.attribution,
        license: s.license,
      };
    } else {
      ref = {
        sourceType: 'tech_animation',
        kind: 'tech',
        ref: armId,
        video: `/exercise-arm-media/tech/${armId}.mp4`,
        photos: [`/exercise-arm-media/tech/${armId}-0.webp`, `/exercise-arm-media/tech/${armId}-1.webp`],
        exact: true,
        variant: false,
        note: e.noteRu,
        noteEn: e.noteEn,
        attribution: TECH_ATTRIBUTION,
        license: TECH_LICENSE,
      };
    }
    lines.push(`  ${JSON.stringify(armId)}: ${JSON.stringify(ref)},`);
  }
  lines.push('};');
  lines.push('export function armExerciseMediaFor(id: string | null | undefined): ArmExerciseMediaRef | null {');
  lines.push('  if (!id) return null;');
  lines.push('  return ARM_EXERCISE_MEDIA_MAP[id] || null;');
  lines.push('}');
  return lines.join('\n') + '\n';
}

async function formatTs(ts) {
  try {
    return await prettier.format(ts, { parser: 'typescript', singleQuote: true, printWidth: 120 });
  } catch {
    return ts;
  }
}

function renderLicensedPosters(manifest) {
  fs.mkdirSync(POSTERS_DIR, { recursive: true });
  let rendered = 0;
  let skipped = 0;
  for (const [cid, s] of Object.entries(manifest.sources)) {
    const out0 = path.join(POSTERS_DIR, `${cid}-0.webp`);
    const out1 = path.join(POSTERS_DIR, `${cid}-1.webp`);
    if (fs.existsSync(out0) && fs.statSync(out0).size > 500 && fs.existsSync(out1) && fs.statSync(out1).size > 500) {
      skipped++;
      continue;
    }
    const input = path.join(CAT_PUBLIC, s.video);
    if (!fs.existsSync(input)) throw new Error(`Нет исходного видео: ${input}`);
    const run = (extra, out) => {
      const r = spawnSync(
        FFMPEG,
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          ...extra,
          '-i',
          input,
          '-frames:v',
          '1',
          '-vf',
          'scale=480:-2',
          '-c:v',
          'libwebp',
          '-quality',
          '72',
          out,
        ],
        { encoding: 'utf8' },
      );
      return r.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 0;
    };
    const ok0 = run(['-ss', '0.15'], out0) || run(['-ss', '0'], out0);
    const ok1 = run(['-sseof', '-0.35'], out1) || run(['-ss', '0.8'], out1);
    if (!ok0 || !ok1) throw new Error(`ffmpeg не отрендерил постеры для ${cid} (${FFMPEG})`);
    rendered++;
  }
  console.log(`[arm-media] licensed posters: rendered=${rendered} skipped=${skipped}`);
}

async function check(arm, manifest, expectedTs) {
  const errors = [];
  const catManifest = JSON.parse(fs.readFileSync(CAT_MANIFEST, 'utf8'));
  if (Object.keys(manifest.exercises).length !== arm.length)
    errors.push(`manifest exercises ${Object.keys(manifest.exercises).length} != ARM ${arm.length}`);
  if (manifest.licensedExact !== Object.keys(LICENSED_EXACT).length)
    errors.push(`licensedExact ${manifest.licensedExact} != ${Object.keys(LICENSED_EXACT).length}`);
  for (const ex of arm) {
    const e = manifest.exercises[ex.id];
    if (!e) {
      errors.push(`нет записи для ${ex.id}`);
      continue;
    }
    if (e.sourceType === 'licensed') {
      const src = catManifest.exercises[e.sourceCatalogId];
      if (!src || !src.video || src.kind === 'photos') {
        errors.push(`${ex.id}: licensed источник ${e.sourceCatalogId} не видео`);
        continue;
      }
      if (!fs.existsSync(path.join(CAT_PUBLIC, src.video))) errors.push(`${ex.id}: нет видео ${src.video}`);
      for (const n of [0, 1]) {
        const p = path.join(POSTERS_DIR, `${e.sourceCatalogId}-${n}.webp`);
        if (!fs.existsSync(p) || fs.statSync(p).size < 500) errors.push(`${ex.id}: нет постера ${path.basename(p)}`);
      }
    } else if (e.sourceType === 'tech_animation') {
      if (!e.noteRu || !e.noteEn) errors.push(`${ex.id}: tech_animation без noteRu/noteEn`);
      const mp4 = path.join(TECH_DIR, `${ex.id}.mp4`);
      if (!fs.existsSync(mp4) || fs.statSync(mp4).size < 2000) errors.push(`${ex.id}: нет tech-видео ${ex.id}.mp4`);
      for (const n of [0, 1]) {
        const p = path.join(TECH_DIR, `${ex.id}-${n}.webp`);
        if (!fs.existsSync(p) || fs.statSync(p).size < 500)
          errors.push(`${ex.id}: нет tech-постера ${ex.id}-${n}.webp`);
      }
    } else {
      errors.push(`${ex.id}: неизвестный sourceType ${String(e.sourceType)}`);
    }
  }
  if (!fs.existsSync(TS_FILE)) errors.push(`${TS_REL} отсутствует`);
  else {
    const actual = fs.readFileSync(TS_FILE, 'utf8');
    const norm = (s) => s.replace(/\r\n/g, '\n').trim();
    if (norm(actual) !== norm(expectedTs)) errors.push(`${TS_REL} не совпадает с manifest (перегенерируйте скрипт)`);
    if (/https?:\/\//i.test(actual)) errors.push(`${TS_REL} содержит внешние URL`);
  }
  return errors;
}

const catManifest = JSON.parse(fs.readFileSync(CAT_MANIFEST, 'utf8'));
const arm = loadArmExercises();
if (arm.length !== 167) console.warn(`[arm-media] внимание: ARM упражнений ${arm.length} (ожидается 167)`);
const manifest = buildManifest(arm, catManifest);
if (RENDER_POSTERS) renderLicensedPosters(manifest);
const expectedTs = await formatTs(buildTs(manifest));

if (CHECK) {
  const errors = await check(arm, manifest, expectedTs);
  if (errors.length) {
    console.error(`[arm-media] CHECK FAILED (${errors.length}):\n- ` + errors.slice(0, 30).join('\n- '));
    process.exit(1);
  }
  console.log(
    `[arm-media] CHECK OK: ARM=${arm.length}, licensed=${manifest.licensedExact}, tech=${manifest.techAnimations}, sources=${Object.keys(manifest.sources).length}`,
  );
  process.exit(0);
}

fs.mkdirSync(ARM_SRC_DIR, { recursive: true });
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(TS_FILE, expectedTs);
console.log(
  `[arm-media] written: ARM=${arm.length}, licensed=${manifest.licensedExact}, tech=${manifest.techAnimations}, sources=${Object.keys(manifest.sources).length}`,
);
