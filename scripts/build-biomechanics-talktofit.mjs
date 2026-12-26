#!/usr/bin/env node
/**
 * build-biomechanics-talktofit.mjs — собирает офлайн-ассеты 3D-анимации TalkToFit для биомеханики.
 *
 * Источник: assets-src/biomechanics/talktofit/ (отобранные клипы/риги/скины/оборудование из
 * https://github.com/cihataykas/talktofit-3d-exercises, MIT; gym-* меши — gym3d, MIT devteamdrew).
 * Выход:   public/biomechanics/talktofit/ (clips, rigs, skins, equipment, manifest.json, SHA256SUMS,
 *          LICENSE, PROVENANCE.md, FORMAT.md) и src/data/biomechanics/talktofit-map.json (карта
 *          slug упражнения биомеханики → клип TalkToFit + метаданные для UI).
 *
 * Детерминированно (без Date.now/Math.random), идемпотентно; не копирует лишние файлы;
 * проверяет TTF1-заголовки, SHA-256 ригов (rigHash), полноту и обязательность лицензий/документов;
 * сборка идёт во временный каталог и подменяет public/biomechanics/talktofit только целиком.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'assets-src', 'biomechanics', 'talktofit');
const OUT = path.join(ROOT, 'public', 'biomechanics', 'talktofit');
const TMP = `${OUT}.tmp`;
const MAP_TS = path.join(ROOT, 'src', 'data', 'biomechanics', 'talktofit-map.json');
const SEX = 'male';
const REQUIRED_DOCS = ['LICENSE', 'PROVENANCE.md', 'FORMAT.md'];
const GYM3D_LICENSE = 'equipment/gym3d-LICENSE.txt';

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Читает TTF1-заголовок клипа/рига (см. FORMAT.md): "TTF1", uint32 payloadStart, JSON до payloadStart. */
function readTtfHeader(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 16 || buf.toString('latin1', 0, 4) !== 'TTF1') throw new Error(`Not a TTF1 file: ${file}`);
  const start = buf.readUInt32LE(4);
  // payloadStart не может выходить за файл и оставлять пустой payload.
  if (start < 16 || start % 16 !== 0 || start >= buf.length) throw new Error(`Damaged TTF1 file: ${file}`);
  return JSON.parse(buf.toString('utf8', 8, start));
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function copyChecked(fromDir, rel) {
  const from = path.join(fromDir, rel);
  const to = path.join(TMP, rel);
  if (!fs.existsSync(from)) throw new Error(`MISS ${rel} in ${path.relative(ROOT, fromDir)}`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  const size = fs.statSync(to).size;
  if (size === 0) throw new Error(`empty file ${rel}`);
  return size;
}

function main() {
  const mapping = readJson(path.join(SRC, 'mapping.json'));
  const catalog = readJson(path.join(SRC, 'catalog-selected.json'));
  const catById = new Map(catalog.map((e) => [e.id, e]));
  const slugs = Object.keys(mapping.exercises || {});
  if (slugs.length === 0) throw new Error('mapping.json: exercises пуст');

  for (const doc of [...REQUIRED_DOCS, GYM3D_LICENSE]) {
    const file = path.join(SRC, doc);
    if (!fs.existsSync(file) || fs.statSync(file).size === 0)
      throw new Error(`MISS обязательный файл ${doc} в assets-src`);
  }

  const tfIds = new Map(); // tfId -> header
  const rigHashes = new Map(); // rig -> sha256(rigs/<rig>.bin)
  const rigs = new Set();
  const equipment = new Set();
  for (const slug of slugs) {
    const entry = mapping.exercises[slug];
    const tf = entry?.tf;
    if (!tf || !catById.has(tf)) throw new Error(`mapping: ${slug} → неизвестный клип TalkToFit "${tf}"`);
    if (!tfIds.has(tf)) {
      const clipFile = path.join(SRC, 'clips', `${tf}-${SEX}.bin`);
      const header = readTtfHeader(clipFile);
      tfIds.set(tf, header);
      rigs.add(header.rig);
      if (header.prop) equipment.add(header.prop);
      if (header.stationary) equipment.add(header.stationary);
      for (const piece of header.pieces || []) equipment.add(piece[0]);
      for (const rigid of header.rigid || []) equipment.add(rigid);
    }
  }
  for (const rig of [...rigs].sort()) {
    // Риг состоит из .json (layout/joints) и сырого .bin — проверяем layout, непустой .bin и rigHash клипов.
    const rigJson = readJson(path.join(SRC, 'rigs', `${rig}.json`));
    if (!rigJson || typeof rigJson !== 'object' || !rigJson.layout) throw new Error(`rig ${rig}: нет layout`);
    const bin = path.join(SRC, 'rigs', `${rig}.bin`);
    if (!fs.existsSync(bin) || fs.statSync(bin).size === 0) throw new Error(`rig ${rig}: пустой .bin`);
    rigHashes.set(rig, sha256(bin));
  }
  for (const [tf, header] of tfIds) {
    const expected = rigHashes.get(header.rig);
    if (!expected) throw new Error(`clip ${tf}: риг ${header.rig} не собран`);
    if (!header.rigHash || String(header.rigHash).toLowerCase() !== expected) {
      throw new Error(`clip ${tf}: rigHash ${header.rigHash} != sha256(rigs/${header.rig}.bin) ${expected}`);
    }
  }

  // Сборка во временный каталог: старый public не смешивается с новым при ошибке/повторе.
  fs.rmSync(TMP, { recursive: true, force: true });
  for (const dir of ['clips', 'rigs', 'skins', 'equipment']) fs.mkdirSync(path.join(TMP, dir), { recursive: true });

  const written = [];
  const track = (rel) => {
    const size = copyChecked(SRC, rel);
    written.push({ rel, bytes: size });
    return size;
  };
  let bytes = 0;
  for (const tf of [...tfIds.keys()].sort()) bytes += track(`clips/${tf}-${SEX}.bin`);
  for (const rig of [...rigs].sort()) {
    bytes += track(`rigs/${rig}.json`);
    bytes += track(`rigs/${rig}.bin`);
  }
  bytes += track(`skins/${SEX}.jpg`);
  for (const item of [...equipment].sort()) {
    bytes += track(`equipment/${item}.json`);
    bytes += track(`equipment/${item}.bin`);
  }
  bytes += track(GYM3D_LICENSE);
  for (const doc of REQUIRED_DOCS) bytes += track(doc);

  // SHA256SUMS по отсортированному списку файлов (без самого SHA256SUMS/manifest).
  written.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const sums = written.map(({ rel }) => `${sha256(path.join(TMP, rel))}  ${rel}`);
  fs.writeFileSync(path.join(TMP, 'SHA256SUMS'), sums.join('\n') + '\n', 'utf8');

  const exercises = {};
  for (const slug of slugs) {
    const entry = mapping.exercises[slug];
    const tf = entry.tf;
    const header = tfIds.get(tf);
    const cat = catById.get(tf);
    exercises[slug] = {
      clip: tf,
      match: entry.match === 'exact' ? 'exact' : 'close',
      name: String(cat.name || tf),
      frames: Number(cat.frames) || 0,
      fps: Number(cat.fps) || Number(header.fps) || 30,
      rig: String(header.rig),
      muscles: (cat.muscles || []).map((m) => ({ name: String(m.name || ''), share: Number(m.share) || 0 })),
      mistakes: (cat.mistakes || []).map((m) => ({
        id: String(m.id || ''),
        label: String(m.label || ''),
        region: String(m.region || ''),
      })),
    };
  }
  const manifest = {
    schemaVersion: 1,
    source: 'https://github.com/cihataykas/talktofit-3d-exercises',
    license: 'MIT (Mustafa Cihat Aykaş, 2026); gym-* equipment meshes: gym3d (devteamdrew), MIT',
    attributionRu:
      '3D-анимация: TalkToFit 3D Exercises (cihataykas), MIT; оборудование gym-*: gym3d (devteamdrew), MIT',
    sex: SEX,
    exercisesCount: Object.keys(exercises).length,
    clipsCount: tfIds.size,
    rigsCount: rigs.size,
    equipmentCount: equipment.size,
    files: written.length,
    bytes,
  };
  fs.writeFileSync(path.join(TMP, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // Подмена только целиком: старые файлы не остаются рядом с новыми.
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.renameSync(TMP, OUT);

  const map = {
    schemaVersion: 1,
    source: manifest.source,
    license: manifest.license,
    attributionRu: manifest.attributionRu,
    sex: SEX,
    dataDir: 'biomechanics/talktofit',
    exercises,
  };
  fs.mkdirSync(path.dirname(MAP_TS), { recursive: true });
  fs.writeFileSync(MAP_TS, JSON.stringify(map, null, 2) + '\n', 'utf8');

  const mib = (bytes / 1048576).toFixed(2);
  const exact = Object.values(exercises).filter((e) => e.match === 'exact').length;
  console.log(
    `[biomechanics-talktofit] OK: ${Object.keys(exercises).length} slug-маппингов (${exact} exact, ${Object.keys(exercises).length - exact} close) · ${tfIds.size} клипов · ${rigs.size} ригов · ${equipment.size} оборудования · ${written.length} файлов · ${mib} MiB`,
  );
}

try {
  main();
} catch (error) {
  // Упавшая сборка не оставляет public/biomechanics/talktofit.tmp (он в .gitignore).
  fs.rmSync(TMP, { recursive: true, force: true });
  throw error;
}
