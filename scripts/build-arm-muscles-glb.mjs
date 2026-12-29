// build-arm-muscles-glb.mjs — собирает public/models/arm-muscles.glb (индивидуальные мышцы руки
// и плечевого пояса) + src/data/biomechanics/arm-muscles-meta.json из BodyParts3D 4.0 (DBCLS, CC BY 4.0).
//
// Сжатие: EXT_meshopt_compression + KHR_mesh_quantization (meshoptimizer ^0.18.1 — devDependency в package.json).
// Позиции остаются float32 (без transform на узлах — потребители клонируют меши и сами задают
// node.position/scale), но кодируются EXPONENTIAL-фильтром (16 бит мантиссы → ошибка < 1e-5 м);
// нормали — OCTAHEDRAL int8 (4 байта/вершина, KHR_mesh_quantization); индексы — TRIANGLES uint16.
// Все буферы в buffer 0 (сжатые), buffer 1 — виртуальный fallback (fallback: true, без данных).
//
// Запуск: `node scripts/build-arm-muscles-glb.mjs` (скачает zip BodyParts3D во временную папку,
// распакует только нужные FJ-объекты чистым Node без внешних зависимостей; повторный запуск
// использует кэш в %TEMP%/opencode/bp3d). Аргументы: `--src <dir>` — готовая папка с FJ*.obj
// (плоская, имена без префикса), `--no-download` — не ходить в сеть.
import { mkdirSync, writeFileSync, existsSync, statSync, readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUT_GLB = join(ROOT, 'public/models/arm-muscles.glb');
const OUT_META = join(ROOT, 'src/data/biomechanics/arm-muscles-meta.json');
const BP3D_URL = 'https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip';
const CACHE_DIR = join(os.tmpdir(), 'opencode', 'bp3d');
const ZIP_PATH = join(CACHE_DIR, 'isa_BP3D_4.0_obj_99.zip');
const CACHE_OBJ = join(CACHE_DIR, 'obj');
const CACHE_BONES = join(CACHE_DIR, 'bones');

// name → FJ id (right side; left = тот же id с суффиксом M — проверено по именам right/left в
// isa_element_parts.txt для мышц). FJ-объекты без суффикса = правая сторона (x < 0).
const MUSCLES = [
  ['biceps_long', 'FJ1478'],
  ['biceps_short', 'FJ1512'],
  ['triceps_long', 'FJ1479'],
  ['triceps_lateral', 'FJ1477'],
  ['triceps_medial', 'FJ1480'],
  ['coracobrachialis', 'FJ1488'],
  ['brachialis', 'FJ1486'],
  ['brachioradialis', 'FJ1487'],
  ['anconeus', 'FJ1485'],
  ['deltoid_acromial', 'FJ1467'],
  ['deltoid_clavicular', 'FJ1468'],
  ['deltoid_spinal', 'FJ1513'],
  ['supraspinatus', 'FJ1506'],
  ['infraspinatus', 'FJ1500'],
  ['teres_minor', 'FJ1508'],
  ['teres_major', 'FJ1507'],
  ['subscapularis', 'FJ1504'],
  ['serratus_anterior', 'FJ1459'],
  ['trapezius_ascending', 'FJ1520'],
  ['trapezius_transverse', 'FJ1554'],
  ['trapezius_descending', 'FJ1521'],
  ['levator_scapulae', 'FJ1532'],
  ['pronator_teres_humeral', 'FJ1474'],
  ['pronator_teres_ulnar', 'FJ1516'],
  ['pronator_quadratus', 'FJ1503'],
  ['supinator', 'FJ1505'],
  ['flexor_carpi_radialis', 'FJ1496'],
  ['flexor_carpi_ulnaris_humeral', 'FJ1473'],
  ['flexor_carpi_ulnaris_ulnar', 'FJ1518'],
  ['palmaris_longus', 'FJ1502'],
  ['flexor_digitorum_superficialis_1', 'FJ1475'],
  ['flexor_digitorum_superficialis_2', 'FJ1499'],
  ['flexor_digitorum_profundus', 'FJ1497'],
  ['flexor_pollicis_longus', 'FJ1498'],
  ['extensor_carpi_radialis_longus', 'FJ1490'],
  ['extensor_carpi_radialis_brevis', 'FJ1489'],
  ['extensor_carpi_ulnaris_1', 'FJ1472'],
  ['extensor_carpi_ulnaris_2', 'FJ1517'],
  ['extensor_digitorum', 'FJ1492'],
  ['extensor_indicis', 'FJ1493'],
  ['extensor_pollicis_longus', 'FJ1495'],
  ['extensor_pollicis_brevis', 'FJ1494'],
  ['abductor_pollicis_longus', 'FJ1484'],
  ['abductor_pollicis_brevis', 'FJ1483'],
  ['flexor_pollicis_brevis', 'FJ1469'],
  ['flexor_pollicis_brevis_superficial', 'FJ1514'],
  ['opponens_pollicis', 'FJ1501'],
  ['adductor_pollicis_oblique', 'FJ1481'],
  ['adductor_pollicis_transverse', 'FJ1515'],
  ['abductor_digiti_minimi', 'FJ1466'],
  ['flexor_digiti_minimi_brevis', 'FJ1470'],
  ['opponens_digiti_minimi', 'FJ1482'],
  ['dorsal_interossei', 'FJ1509'],
  ['lumbricals', 'FJ1510'],
  ['palmar_interossei', 'FJ1511'],
];

// Кости руки/плечевого пояса (right, left — явные FJ id из isa_element_parts.txt).
const BONES = [
  ['humerus', 'FJ3368', 'FJ3262'],
  ['radius', 'FJ3349', 'FJ3277'],
  ['ulna', 'FJ3391', 'FJ3286'],
  ['scapula', 'FJ3384', 'FJ3279'],
  ['clavicle', 'FJ3362', 'FJ3237'],
];

function parseArgs() {
  const args = process.argv.slice(2);
  let src = '';
  let download = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--src') src = args[++i] || '';
    else if (args[i] === '--no-download') download = false;
  }
  return { src, download };
}

/* ── Минимальный zip-ридер (только то, что нужно для BodyParts3D zip) ───────── */
async function ensureZip(download) {
  if (existsSync(ZIP_PATH) && statSync(ZIP_PATH).size > 100_000_000) return true;
  if (!download) return false;
  mkdirSync(CACHE_DIR, { recursive: true });
  const res = await fetch(BP3D_URL, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`BodyParts3D download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(ZIP_PATH, buf);
  return true;
}

function readZipEntries(zipBuf) {
  // EOCD
  let eocd = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 22 - 65535); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP: EOCD not found');
  const count = zipBuf.readUInt16LE(eocd + 10);
  const cdOffset = zipBuf.readUInt32LE(eocd + 16);
  const entries = new Map();
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (zipBuf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP: bad central directory');
    const method = zipBuf.readUInt16LE(p + 10);
    const compSize = zipBuf.readUInt32LE(p + 20);
    const nameLen = zipBuf.readUInt16LE(p + 28);
    const extraLen = zipBuf.readUInt16LE(p + 30);
    const commentLen = zipBuf.readUInt16LE(p + 32);
    const localOffset = zipBuf.readUInt32LE(p + 42);
    const name = zipBuf.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, { method, compSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function extractZipEntry(zipBuf, entry) {
  const lo = entry.localOffset;
  if (zipBuf.readUInt32LE(lo) !== 0x04034b50) throw new Error('ZIP: bad local header');
  const nameLen = zipBuf.readUInt16LE(lo + 26);
  const extraLen = zipBuf.readUInt16LE(lo + 28);
  const start = lo + 30 + nameLen + extraLen;
  const data = zipBuf.subarray(start, start + entry.compSize);
  if (entry.method === 0) return data;
  if (entry.method === 8) return inflateRawSync(data);
  throw new Error('ZIP: unsupported compression method ' + entry.method);
}

async function loadSources({ src, download }) {
  const need = [];
  for (const [, fj] of MUSCLES) {
    need.push({ file: `${fj}.obj`, cache: CACHE_OBJ, zip: `isa_BP3D_4.0_obj_99/${fj}.obj` });
    need.push({ file: `${fj}M.obj`, cache: CACHE_OBJ, zip: `isa_BP3D_4.0_obj_99/${fj}M.obj` });
  }
  for (const [, fr, fl] of BONES) {
    need.push({ file: `${fr}.obj`, cache: CACHE_BONES, zip: `isa_BP3D_4.0_obj_99/${fr}.obj` });
    need.push({ file: `${fl}.obj`, cache: CACHE_BONES, zip: `isa_BP3D_4.0_obj_99/${fl}.obj` });
  }
  const sourceDir = src || '';
  const getText = (n) => {
    const candidates = [];
    if (sourceDir) candidates.push(join(sourceDir, n.file));
    candidates.push(join(n.cache, n.file));
    const hit = candidates.find((p) => existsSync(p));
    if (!hit) return null;
    return readText(hit);
  };
  const texts = new Map();
  const missing = [];
  for (const n of need) {
    const t = getText(n);
    if (t == null) missing.push(n);
    else texts.set(n.zip, t);
  }
  if (missing.length === 0) return texts;
  // Докачиваем и распаковываем недостающие объекты из zip.
  mkdirSync(CACHE_OBJ, { recursive: true });
  mkdirSync(CACHE_BONES, { recursive: true });
  const ok = await ensureZip(download);
  if (!ok) throw new Error(`BodyParts3D: нет файлов ${missing.map((m) => m.file).join(', ')} (нужен zip или --src)`);
  const zipBuf = readFileCompat(ZIP_PATH);
  const entries = readZipEntries(zipBuf);
  for (const n of missing) {
    const e = entries.get(n.zip);
    if (!e) throw new Error(`BodyParts3D: в zip нет ${n.zip}`);
    const buf = extractZipEntry(zipBuf, e);
    writeFileSync(join(n.cache, n.file), buf);
    texts.set(n.zip, buf.toString('utf8'));
  }
  return texts;
}

function readText(path) {
  return readFileCompat(path).toString('utf8');
}
function readFileCompat(path) {
  // динамический import не нужен: readFileSync из node:fs
  return readFileSync(path);
}

/* ── OBJ парсер ─────────────────────────────────────────────────────────────── */
function parseObj(text) {
  const pos = [];
  const nrm = [];
  const faces = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('v ')) {
      const p = raw.split(/\s+/);
      pos.push(+p[1], +p[2], +p[3]);
    } else if (raw.startsWith('vn ')) {
      const p = raw.split(/\s+/);
      nrm.push(+p[1], +p[2], +p[3]);
    } else if (raw.startsWith('f ')) {
      const parts = raw.trim().split(/\s+/).slice(1);
      const idx = [];
      for (const t of parts) {
        const [vi, , ni] = t.split('/');
        idx.push((parseInt(vi, 10) - 1) * 100000 + (ni ? parseInt(ni, 10) - 1 : -1));
      }
      for (let i = 1; i + 1 < idx.length; i++) faces.push(idx[0], idx[i], idx[i + 1]);
    }
  }
  return { pos, nrm, faces };
}

function parseObjIndexed(text) {
  const { pos, nrm, faces } = parseObj(text);
  const remap = new Map();
  const outPos = [];
  const outNrm = [];
  const outIdx = [];
  for (const key of faces) {
    let r = remap.get(key);
    if (r === undefined) {
      r = outPos.length / 3;
      remap.set(key, r);
      const vi = Math.floor(key / 100000);
      const ni = key % 100000;
      outPos.push(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
      if (ni >= 0 && ni * 3 + 2 < nrm.length) outNrm.push(nrm[ni * 3], nrm[ni * 3 + 1], nrm[ni * 3 + 2]);
      else outNrm.push(0, 0, 0);
    }
    outIdx.push(r);
  }
  return { pos: outPos, nrm: outNrm, idx: outIdx };
}

const fileTexts = await (async () => {
  const { src, download } = parseArgs();
  return loadSources({ src, download });
})();

const rawMeshes = [];
for (const [name, fj] of MUSCLES) {
  for (const [suffix, side] of [
    ['', 'r'],
    ['M', 'l'],
  ]) {
    const text = fileTexts.get(`isa_BP3D_4.0_obj_99/${fj}${suffix}.obj`);
    if (!text) throw new Error(`missing OBJ for ${name} ${side} (${fj}${suffix})`);
    rawMeshes.push({ name: `${name}_${side}`, group: 'muscle', raw: parseObjIndexed(text) });
  }
}
const rawBones = [];
for (const [name, fr, fl] of BONES) {
  rawBones.push({
    name: `${name}_r`,
    group: 'bone',
    raw: parseObjIndexed(fileTexts.get(`isa_BP3D_4.0_obj_99/${fr}.obj`) || ''),
  });
  rawBones.push({
    name: `${name}_l`,
    group: 'bone',
    raw: parseObjIndexed(fileTexts.get(`isa_BP3D_4.0_obj_99/${fl}.obj`) || ''),
  });
}
for (const b of rawBones) if (!b.raw.pos.length) throw new Error(`empty bone mesh ${b.name}`);

/* ── Трансформация mm Z-up → метры Y-up (как open-anatomy), центрируем мышцы ── */
let minX = Infinity,
  minY = Infinity,
  minZ = Infinity,
  maxX = -Infinity,
  maxY = -Infinity,
  maxZ = -Infinity;
for (const m of rawMeshes) {
  for (let i = 0; i < m.raw.pos.length; i += 3) {
    const x = m.raw.pos[i];
    const y = m.raw.pos[i + 1];
    const z = m.raw.pos[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
}
const cx = (minX + maxX) / 2;
const cy = (minY + maxY) / 2;
const cz = (minZ + maxZ) / 2;
const toThree = (x, y, z) => [(x - cx) * 0.001, (z - cz) * 0.001, -(y - cy) * 0.001];
const toThreeNormal = (x, y, z) => [x, z, -y];

function transformMesh(m) {
  const { pos, nrm, idx } = m.raw;
  const p = new Float32Array(pos.length);
  const n = new Float32Array(nrm.length);
  for (let i = 0; i < pos.length; i += 3) {
    const t = toThree(pos[i], pos[i + 1], pos[i + 2]);
    p[i] = t[0];
    p[i + 1] = t[1];
    p[i + 2] = t[2];
    const tn = toThreeNormal(nrm[i], nrm[i + 1], nrm[i + 2]);
    const len = Math.hypot(tn[0], tn[1], tn[2]) || 1;
    n[i] = tn[0] / len;
    n[i + 1] = tn[1] / len;
    n[i + 2] = tn[2] / len;
  }
  return { ...m, pos: p, nrm: n, idx: idx };
}

const meshes = [...rawMeshes, ...rawBones].map(transformMesh).sort((a, b) => a.name.localeCompare(b.name));

/* ── Якоря камеры: shoulder/elbow/wrist по концам костей ────────────────────── */
function boneMesh(name) {
  return rawBones.find((b) => b.name === name).raw;
}
function endCentroid(mesh, which, band) {
  const p = mesh.pos;
  let zmin = Infinity,
    zmax = -Infinity;
  for (let i = 2; i < p.length; i += 3) {
    if (p[i] < zmin) zmin = p[i];
    if (p[i] > zmax) zmax = p[i];
  }
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < p.length; i += 3) {
    const z = p[i + 2];
    if (which === 'top' ? z > zmax - band : z < zmin + band) {
      s[0] += p[i];
      s[1] += p[i + 1];
      s[2] += z;
      n++;
    }
  }
  return s.map((v) => v / (n || 1));
}
function combineEndCentroid(a, b, which, band) {
  const pa = a.pos,
    pb = b.pos;
  let zmin = Infinity,
    zmax = -Infinity;
  for (const p of [pa, pb])
    for (let i = 2; i < p.length; i += 3) {
      if (p[i] < zmin) zmin = p[i];
      if (p[i] > zmax) zmax = p[i];
    }
  const s = [0, 0, 0];
  let n = 0;
  for (const p of [pa, pb])
    for (let i = 0; i < p.length; i += 3) {
      const z = p[i + 2];
      if (which === 'top' ? z > zmax - band : z < zmin + band) {
        s[0] += p[i];
        s[1] += p[i + 1];
        s[2] += z;
        n++;
      }
    }
  return s.map((v) => v / (n || 1));
}
const round4 = (v) => +v.toFixed(4);
const anchors = {};
for (const side of ['r', 'l']) {
  const hum = boneMesh(`humerus_${side}`);
  const rad = boneMesh(`radius_${side}`);
  const uln = boneMesh(`ulna_${side}`);
  anchors[`shoulder_${side}`] = toThree(...endCentroid(hum, 'top', 30)).map(round4);
  anchors[`elbow_${side}`] = toThree(...endCentroid(hum, 'bottom', 30)).map(round4);
  anchors[`wrist_${side}`] = toThree(...combineEndCentroid(rad, uln, 'bottom', 22)).map(round4);
}

/* ── GLB writer: EXT_meshopt_compression + KHR_mesh_quantization ────────────── */
const EXT_MESHOPT = 'EXT_meshopt_compression';
const EXT_QUANT = 'KHR_mesh_quantization';
// Экспоненциальный фильтр позиций: общая экспонента на вершину + 16 бит мантиссы (ошибка ~7.6e-6 м).
const POSITION_EXP_BITS = 16;
// Октаэдрические нормали int8 (4 байта/вершина) с фильтром OCTAHEDRAL (KHR_mesh_quantization).
const NORMAL_OCT_BITS = 8;

async function buildGlb(meshList) {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  if (!MeshoptEncoder.supported || !MeshoptDecoder.supported) throw new Error('meshoptimizer WASM is unavailable');

  // buffer 0 — сжатые потоки (реальный BIN-чанк); buffer 1 — виртуальный fallback (fallback: true, без данных).
  const compChunks = [];
  let compLen = 0;
  const pushComp = (buf) => {
    const pad = (4 - (compLen % 4)) % 4;
    if (pad) {
      compChunks.push(Buffer.alloc(pad));
      compLen += pad;
    }
    const byteOffset = compLen;
    compChunks.push(buf);
    compLen += buf.length;
    return byteOffset;
  };
  let fallbackLen = 0;
  const reserveFallback = (byteLength) => {
    const pad = (4 - (fallbackLen % 4)) % 4;
    if (pad) fallbackLen += pad;
    const byteOffset = fallbackLen;
    fallbackLen += byteLength;
    return byteOffset;
  };
  const bufferViews = [];
  const accessors = [];
  const materials = [
    {
      name: 'muscle',
      pbrMetallicRoughness: { baseColorFactor: [0.62, 0.29, 0.25, 1], metallicFactor: 0, roughnessFactor: 0.62 },
    },
    {
      name: 'bone',
      pbrMetallicRoughness: { baseColorFactor: [0.82, 0.76, 0.63, 1], metallicFactor: 0, roughnessFactor: 0.72 },
    },
  ];
  const gltfMeshes = [];
  const nodes = [];
  const stats = [];
  const addCompressedView = (decodedLength, compressed, target, byteStride, count, mode, filter) => {
    const fallbackOffset = reserveFallback(decodedLength);
    const compOffset = pushComp(compressed);
    const ext = { buffer: 0, byteOffset: compOffset, byteLength: compressed.length, mode, byteStride, count };
    if (filter) ext.filter = filter;
    const view = {
      buffer: 1,
      byteOffset: fallbackOffset,
      byteLength: decodedLength,
      target,
      extensions: { [EXT_MESHOPT]: ext },
    };
    // Схема glTF не разрешает byteStride у индексных bufferView — он задаётся только в extension.
    if (target !== 34963) view.byteStride = byteStride;
    bufferViews.push(view);
    return bufferViews.length - 1;
  };
  for (const m of meshList) {
    const vCount = m.pos.length / 3;
    // 1) Порядок индексов/вершин под locality (треугольники не теряются, set вершин сохраняется).
    const idx32 = new Uint32Array(m.idx.length);
    for (let i = 0; i < m.idx.length; i++) idx32[i] = m.idx[i];
    const [remap, unique] = MeshoptEncoder.reorderMesh(idx32, true, true);
    const pos = new Float32Array(unique * 3);
    const nrm = new Float32Array(unique * 3);
    for (let i = 0; i < vCount; i++) {
      const j = remap[i];
      pos[j * 3] = m.pos[i * 3];
      pos[j * 3 + 1] = m.pos[i * 3 + 1];
      pos[j * 3 + 2] = m.pos[i * 3 + 2];
      nrm[j * 3] = m.nrm[i * 3];
      nrm[j * 3 + 1] = m.nrm[i * 3 + 1];
      nrm[j * 3 + 2] = m.nrm[i * 3 + 2];
    }

    // 2) Индексы: TRIANGLES (uint16; во всех мешах < 65536 вершин).
    const useShort = unique <= 65535;
    const idxArr = useShort ? Uint16Array.from(idx32) : idx32;
    const idxBytes = new Uint8Array(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);
    const idxComp = MeshoptEncoder.encodeGltfBuffer(idxBytes, idxArr.length, useShort ? 2 : 4, 'TRIANGLES');

    // 3) Позиции: EXPONENTIAL-фильтр (fallback — float32 VEC3), затем attribute-кодек.
    const posPacked = MeshoptEncoder.encodeFilterExp(pos, unique, 12, POSITION_EXP_BITS);
    const posComp = MeshoptEncoder.encodeVertexBuffer(posPacked, unique, 12);
    // Точные min/max для accessor — по декодированным значениям (фильтр слегка меняет float32).
    const posDecoded = new Uint8Array(unique * 12);
    MeshoptDecoder.decodeGltfBuffer(posDecoded, unique, 12, posComp, 'ATTRIBUTES', 'EXPONENTIAL');
    const posOut = new Float32Array(posDecoded.buffer);
    const mn = [Infinity, Infinity, Infinity];
    const mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < unique; i++) {
      for (let k = 0; k < 3; k++) {
        const v = posOut[i * 3 + k];
        if (!Number.isFinite(v)) throw new Error(`non-finite position in ${m.name}`);
        if (v < mn[k]) mn[k] = v;
        if (v > mx[k]) mx[k] = v;
      }
    }

    // 4) Нормали: OCTAHEDRAL int8 (oct xy + 1.0 + passthrough), fallback — BYTE normalized VEC3, stride 4.
    const n4 = new Float32Array(unique * 4);
    for (let i = 0; i < unique; i++) {
      n4[i * 4] = nrm[i * 3];
      n4[i * 4 + 1] = nrm[i * 3 + 1];
      n4[i * 4 + 2] = nrm[i * 3 + 2];
      n4[i * 4 + 3] = 1;
    }
    const nrmPacked = MeshoptEncoder.encodeFilterOct(n4, unique, 4, NORMAL_OCT_BITS);
    const nrmComp = MeshoptEncoder.encodeVertexBuffer(nrmPacked, unique, 4);

    // Узлы остаются identity (без translation/scale): потребители клонируют меши и сами
    // переписывают node.position/scale, поэтому квантование с node-transform им не подходит.
    const posView = addCompressedView(unique * 12, posComp, 34962, 12, unique, 'ATTRIBUTES', 'EXPONENTIAL');
    const nrmView = addCompressedView(unique * 4, nrmComp, 34962, 4, unique, 'ATTRIBUTES', 'OCTAHEDRAL');
    const idxView = addCompressedView(idxArr.byteLength, idxComp, 34963, useShort ? 2 : 4, idxArr.length, 'TRIANGLES');
    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: unique, type: 'VEC3', min: mn, max: mx });
    const nrmAcc = accessors.length;
    accessors.push({ bufferView: nrmView, componentType: 5120, count: unique, type: 'VEC3', normalized: true });
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: useShort ? 5123 : 5125,
      count: idxArr.length,
      type: 'SCALAR',
    });
    const meshIdx = gltfMeshes.length;
    gltfMeshes.push({
      name: m.name,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: nrmAcc },
          indices: idxAcc,
          material: m.group === 'bone' ? 1 : 0,
        },
      ],
    });
    nodes.push({ name: m.name, mesh: meshIdx });
    stats.push({ vertices: unique, triangles: idxArr.length / 3 });
  }
  const tailPad = (4 - (compLen % 4)) % 4;
  if (tailPad) {
    compChunks.push(Buffer.alloc(tailPad));
    compLen += tailPad;
  }
  const binBuf = Buffer.concat(compChunks);
  fallbackLen = (fallbackLen + 3) & ~3;
  const json = {
    asset: {
      version: '2.0',
      generator:
        'BodyBuildHealth scripts/build-arm-muscles-glb.mjs (BodyParts3D 4.0, CC BY 4.0; EXT_meshopt_compression + KHR_mesh_quantization)',
    },
    scene: 0,
    scenes: [{ name: 'arm-muscles', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes: gltfMeshes,
    materials,
    accessors,
    bufferViews,
    buffers: [
      { byteLength: binBuf.length },
      { byteLength: fallbackLen, extensions: { [EXT_MESHOPT]: { fallback: true } } },
    ],
    extensionsUsed: [EXT_MESHOPT, EXT_QUANT],
    extensionsRequired: [EXT_MESHOPT, EXT_QUANT],
  };
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  while (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' ')]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binBuf.length, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // BIN
  return { glb: Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]), stats };
}

const { glb, stats } = await buildGlb(meshes);
mkdirSync(dirname(OUT_GLB), { recursive: true });
mkdirSync(dirname(OUT_META), { recursive: true });
writeFileSync(OUT_GLB, glb);

let totalTris = 0;
let totalVerts = 0;
const metaMeshes = meshes.map((m, i) => {
  const tris = stats[i].triangles;
  const verts = stats[i].vertices;
  totalTris += tris;
  totalVerts += verts;
  return { name: m.name, group: m.group, triangles: tris, vertices: verts };
});
const meta = {
  generatedBy: 'scripts/build-arm-muscles-glb.mjs',
  source: 'BodyParts3D 4.0 (The Database Center for Life Science, CC BY 4.0)',
  unit: 'metres',
  upAxis: 'Y',
  fileBytes: glb.length,
  meshCount: metaMeshes.length,
  triangles: totalTris,
  vertices: totalVerts,
  compression: {
    extensions: [EXT_MESHOPT, EXT_QUANT],
    positions: `EXPONENTIAL ${POSITION_EXP_BITS}-bit mantissa (float32 fallback, identity nodes)`,
    normals: `OCTAHEDRAL ${NORMAL_OCT_BITS}-bit int8 normalized (KHR_mesh_quantization)`,
    indices: 'TRIANGLES uint16',
  },
  anchors,
  bounds: {
    min: [round4((minX - cx) * 0.001), round4((minZ - cz) * 0.001), round4(-(maxY - cy) * 0.001)],
    max: [round4((maxX - cx) * 0.001), round4((maxZ - cz) * 0.001), round4(-(minY - cy) * 0.001)],
  },
  meshes: metaMeshes,
};
writeFileSync(OUT_META, JSON.stringify(meta, null, 2) + '\n');
console.log(
  `arm-muscles.glb: ${(glb.length / 1e6).toFixed(2)} MB (${glb.length} B) · meshes ${metaMeshes.length} · tris ${totalTris} · verts ${totalVerts} · ${EXT_MESHOPT} + ${EXT_QUANT}`,
);
console.log('anchors', JSON.stringify(anchors));
