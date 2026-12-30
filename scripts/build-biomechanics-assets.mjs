// build-biomechanics-assets.mjs — нативный генератор (Node.js, БЕЗ Python) анатомического
// риггированного .glb (glTF 2.0, smooth 4-bone LBS skin + PBR normal maps + 107 sub-mesh пучков),
// атласа тренажёров equipment_atlas.glb (MIT gym3d) и соревновательного стола armwrestling_table.glb.
//
// Источники геометрии (локально, офлайн, без сети):
//   - public/models/human-muscle-rig.complete.meshopt.glb (BodyParts3D 4.0 © DBCLS / robin38n, CC BY 4.0):
//     скульптированные мышцы (169k треуг., 298 ячеек), скелет (56k треуг.), сухожилия/связки (22k треуг.),
//     реальные позиции суставов и гладкие веса скиннинга. Исходный файл НЕ изменяется.
//   - public/models/open-anatomy-male.glb (BodyParts3D 4.0 / open-anatomy-3d, CC BY 4.0):
//     скульптированная кожа (40k треуг.) и диафрагма (6.8k треуг.). Исходный файл НЕ изменяется.
//   - public/biomechanics/talktofit/equipment/*.{json,bin} (TalkToFit / gym3d, MIT):
//     олимпийская штанга с блинами и замками, гантель, плоская/наклонная скамьи, блочная рама.
//
// Запуск: `node scripts/build-biomechanics-assets.mjs` (или `npm run build:biomechanics-assets`).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;

const fullBodyMusclesPath = join(root, '.opencode/skills/biomechanics-motion-sim/references/full-body-muscles.json');
const FULL_BODY_MUSCLES = JSON.parse(readFileSync(fullBodyMusclesPath, 'utf8')).muscles;
const MUSCLES = FULL_BODY_MUSCLES.map((m) => [
  m.bundleId,
  m.groupId,
  m.layer,
  m.joints,
  m.legacyRegion || `${m.bodyRegion}_${m.bundleId}`,
]);

// Естественная анатомическая палитра по мышечным группам (терракота / кармин).
const GROUP_COLORS = {
  quadriceps: [0.68, 0.23, 0.2],
  glutes: [0.7, 0.25, 0.22],
  adductors: [0.61, 0.2, 0.2],
  hamstrings: [0.64, 0.22, 0.19],
  spinal_erectors: [0.59, 0.2, 0.18],
  lats: [0.63, 0.21, 0.19],
  traps: [0.62, 0.22, 0.2],
  chest: [0.72, 0.25, 0.21],
  deltoids: [0.68, 0.24, 0.2],
  biceps: [0.69, 0.24, 0.2],
  triceps: [0.64, 0.22, 0.19],
  calves: [0.65, 0.23, 0.2],
  neck: [0.64, 0.24, 0.21],
  mastication: [0.6, 0.23, 0.2],
  abdominals: [0.71, 0.27, 0.22],
  deep_spine: [0.56, 0.19, 0.18],
  thorax: [0.61, 0.23, 0.21],
  shoulder_girdle: [0.66, 0.24, 0.21],
  shoulder: [0.67, 0.24, 0.21],
  rotator_cuff: [0.58, 0.21, 0.2],
  forearm: [0.69, 0.26, 0.22],
  hand_intrinsic: [0.66, 0.25, 0.21],
  hip_flexors: [0.6, 0.21, 0.2],
  pelvic_floor: [0.55, 0.19, 0.2],
  deep_hip_rotators: [0.57, 0.21, 0.19],
  hip: [0.66, 0.23, 0.2],
  lower_leg: [0.63, 0.22, 0.2],
  foot_intrinsic: [0.6, 0.22, 0.2],
};

// Масштаб HMR → манифест (рост ~1.75 м, стопы ровно на y = 0).
const ATHLETE_SCALE = 1.03;

// ── Математические утилиты ─────────────────────────────────────────────
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function normalizeVec3(x, y, z) {
  const l = Math.hypot(x, y, z);
  if (!(l > 1e-12)) return [0, 1, 0];
  return [x / l, y / l, z / l];
}
function pad4(n) {
  return (4 - (n % 4)) % 4;
}

// ── PNG-энкодер (чистый Node.js) для PBR normal maps ──────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}
function encodePng(width, height, pixelFn) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      const o = rowOff + 1 + x * 4;
      raw[o] = Math.max(0, Math.min(255, Math.round(r)));
      raw[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[o + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function normalMapPng(size, heightFn, strength = 1.0) {
  const inv = 1 / size;
  return encodePng(size, size, (x, y) => {
    const u = x * inv;
    const v = y * inv;
    const hx = (heightFn(u + inv, v) - heightFn(u - inv, v)) / (2 * inv);
    const hy = (heightFn(u, v + inv) - heightFn(u, v - inv)) / (2 * inv);
    const [nx, ny, nz] = normalizeVec3(-hx * strength, -hy * strength, 1);
    return [(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255, 255];
  });
}
function fiberNormalPng() {
  // Детальные продольные мышечные пучки (fascicles) вдоль V с волнистостью и перегородками.
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 12 + Math.sin(2 * Math.PI * v * 2) * 0.03)) * 0.45 +
      Math.sin(2 * Math.PI * (u * 29 + Math.sin(2 * Math.PI * v * 4) * 0.015)) * 0.28 +
      Math.sin(2 * Math.PI * (u * 57 + v * 0.5)) * 0.14 +
      Math.sin(2 * Math.PI * (v * 6 + u * 3)) * 0.06 +
      Math.pow(Math.abs(Math.sin(2 * Math.PI * u * 6)), 0.4) * 0.18,
    0.042,
  );
}
function skinNormalPng() {
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 13 + Math.sin(2 * Math.PI * v * 11) * 0.08)) * 0.25 +
      Math.sin(2 * Math.PI * (u * 31 + v * 23)) * 0.16 +
      Math.sin(2 * Math.PI * (u * 47 - v * 37)) * 0.1 +
      Math.sin(2 * Math.PI * (v * 9 + u * 7)) * 0.2,
    0.018,
  );
}
function boneNormalPng() {
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 8 + Math.sin(2 * Math.PI * v * 2) * 0.04)) * 0.42 +
      Math.sin(2 * Math.PI * (u * 21 + v * 5)) * 0.22 +
      Math.sin(2 * Math.PI * (v * 14 + Math.cos(2 * Math.PI * u * 6) * 0.05)) * 0.14,
    0.025,
  );
}
function brushedSteelNormalPng() {
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * v * 48) * 0.24 +
      Math.sin(2 * Math.PI * (v * 96 + u * 2)) * 0.14 +
      Math.sin(2 * Math.PI * (v * 23 - u)) * 0.1,
    0.012,
  );
}
function rubberNormalPng() {
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * u * 32) * Math.sin(2 * Math.PI * v * 32) * 0.35 +
      Math.sin(2 * Math.PI * (u * 64 + v * 48)) * 0.18 +
      Math.cos(2 * Math.PI * (u * 48 - v * 64)) * 0.18,
    0.016,
  );
}
function leatherNormalPng() {
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 22 + Math.sin(2 * Math.PI * v * 17) * 0.14)) * 0.3 +
      Math.cos(2 * Math.PI * (v * 24 + Math.sin(2 * Math.PI * u * 19) * 0.14)) * 0.3 +
      Math.sin(2 * Math.PI * (u * 41 + v * 43)) * 0.14,
    0.02,
  );
}
function concreteNormalPng() {
  return normalMapPng(
    256,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 17 + Math.sin(2 * Math.PI * v * 13) * 0.22)) * 0.32 +
      Math.cos(2 * Math.PI * (v * 29 - Math.cos(2 * Math.PI * u * 19) * 0.2)) * 0.28 +
      Math.sin(2 * Math.PI * (u * 53 + v * 47)) * 0.18 +
      Math.cos(2 * Math.PI * (u * 71 - v * 61)) * 0.14,
    0.028,
  );
}

// ── Декодер GLB с поддержкой EXT_meshopt_compression ──────────────────
function parseGlb(relPath) {
  const fullPath = join(root, relPath);
  const buf = readFileSync(fullPath);
  if (buf.subarray(0, 4).toString('ascii') !== 'glTF' || buf.readUInt32LE(4) !== 2) {
    throw new Error(`${relPath}: невалидный glTF 2.0`);
  }
  const jLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jLen).toString('utf8'));
  const binStart = 20 + jLen + 8;
  const bin = buf.subarray(binStart);
  const bvCache = new Map();

  function decodeBufferView(bvIdx) {
    if (bvCache.has(bvIdx)) return bvCache.get(bvIdx);
    const bv = json.bufferViews[bvIdx];
    const ext = bv.extensions?.EXT_meshopt_compression;
    let raw;
    if (ext) {
      const src = bin.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength);
      raw = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(raw, ext.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE');
    } else {
      raw = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    }
    const stride = ext?.byteStride || bv.byteStride || 0;
    const entry = { raw, stride };
    bvCache.set(bvIdx, entry);
    return entry;
  }

  function readAccessor(accIdx) {
    const acc = json.accessors[accIdx];
    const { raw, stride: bvStride } = decodeBufferView(acc.bufferView);
    const compSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const typeComps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
    const comps = typeComps[acc.type];
    const bpe = compSizes[acc.componentType];
    const stride = bvStride || comps * bpe;
    const baseOff = acc.byteOffset || 0;
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const norm = Boolean(acc.normalized);
    const out = new Float32Array(acc.count * comps);
    const readOne = (off) => {
      switch (acc.componentType) {
        case 5120: {
          const v = dv.getInt8(off);
          return norm ? Math.max(-1, v / 127) : v;
        }
        case 5121: {
          const v = dv.getUint8(off);
          return norm ? v / 255 : v;
        }
        case 5122: {
          const v = dv.getInt16(off, true);
          return norm ? Math.max(-1, v / 32767) : v;
        }
        case 5123: {
          const v = dv.getUint16(off, true);
          return norm ? v / 65535 : v;
        }
        case 5125:
          return dv.getUint32(off, true);
        case 5126:
          return dv.getFloat32(off, true);
        default:
          throw new Error(`Неизвестный componentType ${acc.componentType}`);
      }
    };
    for (let i = 0; i < acc.count; i++) {
      const row = baseOff + i * stride;
      for (let c = 0; c < comps; c++) out[i * comps + c] = readOne(row + c * bpe);
    }
    return { data: out, count: acc.count, comps };
  }

  return { json, readAccessor };
}

// ── Чтение RAW_BUNDLE_CELLS из human-muscle-rig-map.ts (единый источник правды) ──
function loadHmrBundleCells() {
  const txt = readFileSync(join(root, 'src/data/biomechanics/human-muscle-rig-map.ts'), 'utf8');
  const m = txt.match(/const RAW_BUNDLE_CELLS[\s\S]*?=\s*\{([\s\S]*?)\};/);
  if (!m) throw new Error('Не найден RAW_BUNDLE_CELLS в human-muscle-rig-map.ts');
  const out = {};
  for (const line of m[1].split('\n')) {
    const lm = line.match(/^\s*([a-z0-9_]+):\s*\[([^\]]+)\]/);
    if (lm) {
      out[lm[1]] = lm[2]
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n));
    }
  }
  return out;
}

// ── GLB-контейнер (стандартный glTF 2.0 без обязательных расширений) ──
class GlbBuilder {
  constructor(sceneName = 'AnatomyScene') {
    this.json = {
      asset: { version: '2.0', generator: 'BodyBuildHealth biomechanics generator (Node.js, no Python)' },
      scene: 0,
      scenes: [{ name: sceneName, nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      skins: [],
      accessors: [],
      bufferViews: [],
      buffers: [],
      textures: [],
      images: [],
      samplers: [],
    };
    this.bin = [];
    this.binLength = 0;
  }
  addBufferView(bytes, target) {
    const pad = pad4(this.binLength);
    if (pad) {
      this.bin.push(Buffer.alloc(pad));
      this.binLength += pad;
    }
    const offset = this.binLength;
    const raw = ArrayBuffer.isView(bytes)
      ? Buffer.from(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength))
      : Buffer.from(bytes);
    this.bin.push(raw);
    this.binLength += raw.length;
    const bv = { buffer: 0, byteOffset: offset, byteLength: raw.length };
    if (target) bv.target = target;
    this.json.bufferViews.push(bv);
    return this.json.bufferViews.length - 1;
  }
  addAccessor(data, type, componentType, opts = {}) {
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const elemBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[componentType];
    const count = opts.count ?? data.length / comps;
    if (!(count > 0) || data.byteLength !== count * comps * elemBytes) {
      throw new Error(
        `addAccessor: несоответствие размера ${type}/${componentType}: bytes=${data.byteLength}, count=${count}`,
      );
    }
    const bv = this.addBufferView(data, opts.target);
    const acc = { bufferView: bv, componentType, count, type };
    if (opts.min) acc.min = opts.min;
    if (opts.max) acc.max = opts.max;
    if (opts.normalized) acc.normalized = true;
    this.json.accessors.push(acc);
    return this.json.accessors.length - 1;
  }
  addTexturePng(name, pngBuffer) {
    const bv = this.addBufferView(pngBuffer);
    const imageIdx = this.json.images.length;
    this.json.images.push({ name, bufferView: bv, mimeType: 'image/png' });
    let samplerIdx = this.json.samplers.findIndex((s) => s.wrapS === 10497 && s.wrapT === 10497);
    if (samplerIdx < 0) {
      samplerIdx = this.json.samplers.length;
      this.json.samplers.push({ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 });
    }
    const texIdx = this.json.textures.length;
    this.json.textures.push({ name, sampler: samplerIdx, source: imageIdx });
    return texIdx;
  }
  addMaterial(name, color, roughness = 0.5, metallic = 0.0, opts = {}) {
    const idx = this.json.materials.length;
    const mat = {
      name,
      pbrMetallicRoughness: {
        baseColorFactor: [color[0], color[1], color[2], opts.alpha ?? 1],
        metallicFactor: metallic,
        roughnessFactor: roughness,
      },
      doubleSided: opts.doubleSided ?? true,
    };
    if (opts.normalTexture != null) {
      mat.normalTexture = { index: opts.normalTexture, scale: opts.normalScale ?? 0.8 };
    }
    if (opts.emissiveFactor) {
      mat.emissiveFactor = opts.emissiveFactor;
    }
    if (opts.alpha != null && opts.alpha < 1) {
      mat.alphaMode = 'BLEND';
    }
    this.json.materials.push(mat);
    return idx;
  }
  addSkinnedMesh(name, geo, materialIndex) {
    const pos = geo.positions instanceof Float32Array ? geo.positions : new Float32Array(geo.positions);
    const nrm = geo.normals instanceof Float32Array ? geo.normals : new Float32Array(geo.normals);
    const uvs =
      geo.uvs instanceof Float32Array
        ? geo.uvs
        : new Float32Array(geo.uvs && geo.uvs.length === (pos.length / 3) * 2 ? geo.uvs : (pos.length / 3) * 2);
    const joints = geo.joints instanceof Uint8Array ? geo.joints : new Uint8Array(geo.joints);
    const weights = geo.weights instanceof Float32Array ? geo.weights : new Float32Array(geo.weights);
    const vCount = pos.length / 3;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (pos[i + k] < min[k]) min[k] = pos[i + k];
        if (pos[i + k] > max[k]) max[k] = pos[i + k];
      }
    }
    const is16 = vCount < 65535;
    const idx = is16 ? new Uint16Array(geo.indices) : new Uint32Array(geo.indices);
    const posAcc = this.addAccessor(pos, 'VEC3', 5126, { min, max, target: 34962 });
    const nrmAcc = this.addAccessor(nrm, 'VEC3', 5126, { target: 34962 });
    const uvAcc = this.addAccessor(uvs, 'VEC2', 5126, { target: 34962 });
    const jntAcc = this.addAccessor(joints, 'VEC4', 5121, { target: 34962 });
    const wgtAcc = this.addAccessor(weights, 'VEC4', 5126, { target: 34962 });
    const idxAcc = this.addAccessor(idx, 'SCALAR', is16 ? 5123 : 5125, { target: 34963 });
    this.json.meshes.push({
      name,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc, JOINTS_0: jntAcc, WEIGHTS_0: wgtAcc },
          indices: idxAcc,
          material: materialIndex,
        },
      ],
    });
    return this.json.meshes.length - 1;
  }
  addStaticMultiPrimMesh(name, primitives) {
    const gltfPrims = primitives.map((prim) => {
      const pos = prim.positions instanceof Float32Array ? prim.positions : new Float32Array(prim.positions);
      const nrm = prim.normals instanceof Float32Array ? prim.normals : new Float32Array(prim.normals);
      const uvs = prim.uvs instanceof Float32Array ? prim.uvs : computeTriplanarUvs(pos, nrm, prim.uvScale ?? 2.5);
      const vCount = pos.length / 3;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          if (pos[i + k] < min[k]) min[k] = pos[i + k];
          if (pos[i + k] > max[k]) max[k] = pos[i + k];
        }
      }
      const is16 = vCount < 65535;
      const idx = is16 ? new Uint16Array(prim.indices) : new Uint32Array(prim.indices);
      const posAcc = this.addAccessor(pos, 'VEC3', 5126, { min, max, target: 34962 });
      const nrmAcc = this.addAccessor(nrm, 'VEC3', 5126, { target: 34962 });
      const uvAcc = this.addAccessor(uvs, 'VEC2', 5126, { target: 34962 });
      const idxAcc = this.addAccessor(idx, 'SCALAR', is16 ? 5123 : 5125, { target: 34963 });
      return {
        attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc },
        indices: idxAcc,
        material: prim.material,
      };
    });
    this.json.meshes.push({ name, primitives: gltfPrims });
    return this.json.meshes.length - 1;
  }
  toGlb() {
    const binBuf = Buffer.concat(this.bin);
    const binPad = pad4(binBuf.length);
    const paddedBin = binPad ? Buffer.concat([binBuf, Buffer.alloc(binPad)]) : binBuf;
    this.json.buffers = [{ byteLength: paddedBin.length }];
    let jsonStr = JSON.stringify(this.json);
    while (Buffer.byteLength(jsonStr) % 4 !== 0) jsonStr += ' ';
    const jsonBuf = Buffer.from(jsonStr, 'utf8');
    const total = 12 + 8 + jsonBuf.length + 8 + paddedBin.length;
    const out = Buffer.alloc(total);
    let o = 0;
    out.writeUInt32LE(0x46546c67, o);
    o += 4;
    out.writeUInt32LE(2, o);
    o += 4;
    out.writeUInt32LE(total, o);
    o += 4;
    out.writeUInt32LE(jsonBuf.length, o);
    o += 4;
    out.writeUInt32LE(0x4e4f534a, o);
    o += 4;
    jsonBuf.copy(out, o);
    o += jsonBuf.length;
    out.writeUInt32LE(paddedBin.length, o);
    o += 4;
    out.writeUInt32LE(0x004e4942, o);
    o += 4;
    paddedBin.copy(out, o);
    return out;
  }
}

// ── Геометрические хелперы (компактификация, упрощение, нормали, UV) ──
function recomputeSmoothNormals(positions, indices) {
  const nrm = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;
    const ax = positions[ia],
      ay = positions[ia + 1],
      az = positions[ia + 2];
    const abx = positions[ib] - ax,
      aby = positions[ib + 1] - ay,
      abz = positions[ib + 2] - az;
    const acx = positions[ic] - ax,
      acy = positions[ic + 1] - ay,
      acz = positions[ic + 2] - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    nrm[ia] += nx;
    nrm[ia + 1] += ny;
    nrm[ia + 2] += nz;
    nrm[ib] += nx;
    nrm[ib + 1] += ny;
    nrm[ib + 2] += nz;
    nrm[ic] += nx;
    nrm[ic + 1] += ny;
    nrm[ic + 2] += nz;
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const [nx, ny, nz] = normalizeVec3(nrm[i], nrm[i + 1], nrm[i + 2]);
    nrm[i] = nx;
    nrm[i + 1] = ny;
    nrm[i + 2] = nz;
  }
  return nrm;
}

function compactMesh(positions, normals, joints, weights, indices) {
  const remap = new Int32Array(positions.length / 3);
  remap.fill(-1);
  const newIndices = new Uint32Array(indices.length);
  let nextV = 0;
  for (let i = 0; i < indices.length; i++) {
    const ov = indices[i];
    let nv = remap[ov];
    if (nv < 0) {
      nv = nextV++;
      remap[ov] = nv;
    }
    newIndices[i] = nv;
  }
  const newPos = new Float32Array(nextV * 3);
  const newNrm = normals ? new Float32Array(nextV * 3) : null;
  const newJnt = joints ? new Uint8Array(nextV * 4) : null;
  const newWgt = weights ? new Float32Array(nextV * 4) : null;
  for (let ov = 0; ov < remap.length; ov++) {
    const nv = remap[ov];
    if (nv < 0) continue;
    newPos[nv * 3] = positions[ov * 3];
    newPos[nv * 3 + 1] = positions[ov * 3 + 1];
    newPos[nv * 3 + 2] = positions[ov * 3 + 2];
    if (newNrm && normals) {
      newNrm[nv * 3] = normals[ov * 3];
      newNrm[nv * 3 + 1] = normals[ov * 3 + 1];
      newNrm[nv * 3 + 2] = normals[ov * 3 + 2];
    }
    if (newJnt && joints) {
      for (let k = 0; k < 4; k++) newJnt[nv * 4 + k] = joints[ov * 4 + k];
    }
    if (newWgt && weights) {
      for (let k = 0; k < 4; k++) newWgt[nv * 4 + k] = weights[ov * 4 + k];
    }
  }
  return { positions: newPos, normals: newNrm, joints: newJnt, weights: newWgt, indices: newIndices };
}

function simplifySkinnedGeo(geo, targetTris, targetError = 0.015) {
  const curTris = geo.indices.length / 3;
  if (curTris <= targetTris) {
    return {
      ...geo,
      normals: geo.normals ?? recomputeSmoothNormals(geo.positions, geo.indices),
    };
  }
  const targetIdx = Math.max(3, Math.floor(targetTris) * 3);
  const idx32 = geo.indices instanceof Uint32Array ? geo.indices : new Uint32Array(geo.indices);
  const [simplified] = MeshoptSimplifier.simplify(idx32, geo.positions, 3, targetIdx, targetError);
  if (simplified.length < 3) {
    return {
      ...geo,
      normals: geo.normals ?? recomputeSmoothNormals(geo.positions, geo.indices),
    };
  }
  const compacted = compactMesh(geo.positions, null, geo.joints, geo.weights, simplified);
  compacted.normals = recomputeSmoothNormals(compacted.positions, compacted.indices);
  return compacted;
}

function simplifyStaticGeo(positions, indices, targetTris, targetError = 0.01) {
  const idx32 = indices instanceof Uint32Array ? indices : new Uint32Array(indices);
  let workIdx = idx32;
  if (idx32.length / 3 > targetTris) {
    const [simp] = MeshoptSimplifier.simplify(
      idx32,
      positions,
      3,
      Math.max(3, Math.floor(targetTris) * 3),
      targetError,
    );
    if (simp.length >= 3) workIdx = simp;
  }
  const c = compactMesh(positions, null, null, null, workIdx);
  return { positions: c.positions, normals: recomputeSmoothNormals(c.positions, c.indices), indices: c.indices };
}

function computeTriplanarUvs(positions, normals, scale = 4.0) {
  const vCount = positions.length / 3;
  const uvs = new Float32Array(vCount * 2);
  for (let v = 0; v < vCount; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    const ax = Math.abs(normals[v * 3]);
    const ay = Math.abs(normals[v * 3 + 1]);
    const az = Math.abs(normals[v * 3 + 2]);
    if (ay >= ax && ay >= az) {
      uvs[v * 2] = x * scale;
      uvs[v * 2 + 1] = z * scale;
    } else if (ax >= az) {
      uvs[v * 2] = z * scale;
      uvs[v * 2 + 1] = y * scale;
    } else {
      uvs[v * 2] = x * scale;
      uvs[v * 2 + 1] = y * scale;
    }
  }
  return uvs;
}

/**
 * Анатомические UV для мышцы: для каждой стороны (x < 0 / x >= 0) определяем главную ось
 * вытянутости пучка (dx, dy, dz) и кладём V вдоль длины волокон, U — по окружности брюшка.
 */
function computeMuscleFiberUvs(positions) {
  const vCount = positions.length / 3;
  const uvs = new Float32Array(vCount * 2);
  const sides = [[], []];
  for (let v = 0; v < vCount; v++) {
    sides[positions[v * 3] < 0 ? 0 : 1].push(v);
  }
  for (const list of sides) {
    if (list.length === 0) continue;
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;
    for (const v of list) {
      const x = positions[v * 3],
        y = positions[v * 3 + 1],
        z = positions[v * 3 + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const dx = maxX - minX,
      dy = maxY - minY,
      dz = maxZ - minZ;
    // Выбираем доминантную ось волокон.
    let axis = 1;
    if (dx > dy && dx >= dz) axis = 0;
    else if (dz > dy && dz > dx) axis = 2;
    const len = Math.max(0.02, axis === 0 ? dx : axis === 1 ? dy : dz);
    for (const v of list) {
      const lx = positions[v * 3] - cx;
      const ly = positions[v * 3 + 1] - cy;
      const lz = positions[v * 3 + 2] - cz;
      let a = lx,
        b = lz,
        along = ly;
      if (axis === 0) {
        along = lx;
        a = ly;
        b = lz;
      } else if (axis === 2) {
        along = lz;
        a = lx;
        b = ly;
      }
      const angle = Math.atan2(b, a) / (2 * Math.PI) + 0.5;
      uvs[v * 2] = angle * 1.5;
      uvs[v * 2 + 1] = (along / len + 0.5) * Math.max(1, len * 8);
    }
  }
  return uvs;
}

function mergeSkinnedGeos(parts) {
  let totalV = 0;
  let totalI = 0;
  for (const p of parts) {
    totalV += p.positions.length / 3;
    totalI += p.indices.length;
  }
  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const joints = new Uint8Array(totalV * 4);
  const weights = new Float32Array(totalV * 4);
  const indices = new Uint32Array(totalI);
  let vo = 0;
  let io = 0;
  for (const p of parts) {
    positions.set(p.positions, vo * 3);
    normals.set(p.normals, vo * 3);
    joints.set(p.joints, vo * 4);
    weights.set(p.weights, vo * 4);
    for (let i = 0; i < p.indices.length; i++) indices[io + i] = p.indices[i] + vo;
    vo += p.positions.length / 3;
    io += p.indices.length;
  }
  return { positions, normals, joints, weights, indices };
}

// ── Маппинг 118 суставов HMR → 35 костей манифеста ────────────────────
function hmrJointToManifestBone(name) {
  if (name === 'root' || name === 'pelvis') return 'Hips';
  if (name === 'spine_01' || name === 'spine_02' || name === 'spine_03') return 'Spine';
  if (
    name === 'spine_04' ||
    name === 'spine_05' ||
    name.startsWith('pectoral_inner_') ||
    name.startsWith('pectoral_upper_') ||
    name.startsWith('pectoral_middle_') ||
    name.startsWith('pectoral_lower_')
  ) {
    return 'Chest';
  }
  if (name === 'neck_01' || name === 'neck_02') return 'Neck';
  if (name === 'head') return 'Head';

  const side = name.endsWith('_l') ? 'Left' : name.endsWith('_r') ? 'Right' : null;
  if (!side) return 'Spine';
  const base = name.slice(0, -2);
  if (base === 'girdle' || base === 'clavicle' || base === 'acromion' || base === 'trapezius_clavicle') {
    return `${side}Clavicle`;
  }
  if (
    base === 'scapula' ||
    base.startsWith('blade_') ||
    base === 'coracoid' ||
    base === 'trapezius_middle' ||
    base === 'trapezius_outer'
  ) {
    return `${side}Scapula`;
  }
  if (
    base === 'shoulder' ||
    base.startsWith('upper_arm') ||
    base === 'pectoral_outer' ||
    base === 'latissimus_arm' ||
    base === 'teres_major_arm' ||
    base === 'coracobrachialis_arm' ||
    base === 'biceps_arm' ||
    base.startsWith('triceps_')
  ) {
    return `${side}UpperArm`;
  }
  if (base.startsWith('forearm') || base.startsWith('radius')) return `${side}Forearm`;
  if (base === 'hand') return `${side}Hand`;
  if (base === 'thumb_01') return `${side}Thumb1`;
  if (base === 'thumb_02' || base === 'thumb_03') return `${side}Thumb2`;
  if (base === 'index_01' || base === 'middle_01' || base === 'ring_01' || base === 'little_01') {
    return `${side}Fingers1`;
  }
  if (
    base.startsWith('index_') ||
    base.startsWith('middle_') ||
    base.startsWith('ring_') ||
    base.startsWith('little_')
  ) {
    return `${side}Fingers2`;
  }
  if (base.startsWith('thigh')) return `${side}UpperLeg`;
  if (base.startsWith('shin')) return `${side}LowerLeg`;
  if (base === 'foot') return `${side}Foot`;
  if (base === 'toes') return `${side}Toe`;
  return 'Hips';
}

// ── Пространственный хэш для переноса весов скиннинга на кожу Open Anatomy ──
function buildWeightTransferGrid(refPositions, refJoints, refWeights, cellSize = 0.06) {
  const invCell = 1 / cellSize;
  const grid = new Map();
  const count = refPositions.length / 3;
  for (let i = 0; i < count; i++) {
    const x = refPositions[i * 3];
    const y = refPositions[i * 3 + 1];
    const z = refPositions[i * 3 + 2];
    const k = `${Math.floor(x * invCell)},${Math.floor(y * invCell)},${Math.floor(z * invCell)}`;
    let bucket = grid.get(k);
    if (!bucket) {
      bucket = [];
      grid.set(k, bucket);
    }
    bucket.push(i);
  }
  return function sampleWeights(px, py, pz, jointNames) {
    const cx = Math.floor(px * invCell);
    const cy = Math.floor(py * invCell);
    const cz = Math.floor(pz * invCell);
    const wantSide = px < -0.025 ? 'Left' : px > 0.025 ? 'Right' : null;
    const candidates = [];
    for (let radius = 0; radius <= 3; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dz = -radius; dz <= radius; dz++) {
            if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== radius) continue;
            const bucket = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!bucket) continue;
            for (const vi of bucket) {
              const rx = refPositions[vi * 3];
              // Исключаем пересечение весов между бёдрами/руками через срединную плоскость.
              if (wantSide === 'Left' && rx > 0.015) continue;
              if (wantSide === 'Right' && rx < -0.015) continue;
              const ddx = rx - px;
              const ddy = refPositions[vi * 3 + 1] - py;
              const ddz = refPositions[vi * 3 + 2] - pz;
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
              candidates.push([d2, vi]);
            }
          }
        }
      }
      if (candidates.length >= 6) break;
    }
    if (candidates.length === 0) {
      // Резервный поиск без ограничения стороны.
      for (let dx = -4; dx <= 4; dx++) {
        for (let dy = -4; dy <= 4; dy++) {
          for (let dz = -4; dz <= 4; dz++) {
            const bucket = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!bucket) continue;
            for (const vi of bucket) {
              const ddx = refPositions[vi * 3] - px;
              const ddy = refPositions[vi * 3 + 1] - py;
              const ddz = refPositions[vi * 3 + 2] - pz;
              candidates.push([ddx * ddx + ddy * ddy + ddz * ddz, vi]);
            }
          }
        }
      }
    }
    candidates.sort((a, b) => a[0] - b[0]);
    const topK = candidates.slice(0, 4);
    const accum = new Map();
    for (const [d2, vi] of topK) {
      const invD = 1 / Math.max(0.0004, Math.sqrt(d2));
      for (let k = 0; k < 4; k++) {
        const w = refWeights[vi * 4 + k];
        if (w <= 0) continue;
        const j = refJoints[vi * 4 + k];
        const bName = jointNames[j] || '';
        if (wantSide === 'Left' && bName.startsWith('Right')) continue;
        if (wantSide === 'Right' && bName.startsWith('Left')) continue;
        accum.set(j, (accum.get(j) ?? 0) + w * invD);
      }
    }
    const sorted = [...accum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = sorted.reduce((s, [, w]) => s + w, 0);
    if (!(sum > 0)) {
      return { j: [0, 0, 0, 0], w: [1, 0, 0, 0] };
    }
    const j = [0, 0, 0, 0];
    const w = [0, 0, 0, 0];
    for (let k = 0; k < sorted.length; k++) {
      j[k] = sorted[k][0];
      w[k] = sorted[k][1] / sum;
    }
    return { j, w };
  };
}

// ── Малый органический лофт-лента (только для 4 глубоких внутренних мышц, отсутствующих в HMR) ──
function createTaperedStrip(pts, rX, rZ, boneIdxLeft, boneIdxRight) {
  const rings = 7;
  const segs = 10;
  const positions = [];
  const indices = [];
  const joints = [];
  const weights = [];
  const sideParts = [];
  for (const sx of [-1, 1]) {
    const startIdx = positions.length / 3;
    const boneIdx = sx < 0 ? boneIdxLeft : boneIdxRight;
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const mid = Math.sin(Math.PI * t);
      const profile = 0.35 + 0.65 * Math.pow(mid, 0.7);
      const p0 = pts[0];
      const p1 = pts[1];
      const cx = sx * (p0[0] + (p1[0] - p0[0]) * t);
      const cy = p0[1] + (p1[1] - p0[1]) * t;
      const cz = p0[2] + (p1[2] - p0[2]) * t;
      const d = normalizeVec3(sx * (p1[0] - p0[0]), p1[1] - p0[1], p1[2] - p0[2]);
      const upRef = Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      const uVec = normalizeVec3(...cross3(upRef, d));
      const vVec = normalizeVec3(...cross3(d, uVec));
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ca = Math.cos(a) * rX * profile;
        const sa = Math.sin(a) * rZ * profile;
        positions.push(
          cx + uVec[0] * ca + vVec[0] * sa,
          cy + uVec[1] * ca + vVec[1] * sa,
          cz + uVec[2] * ca + vVec[2] * sa,
        );
        joints.push(boneIdx, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
    }
    const row = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = startIdx + r * row + s;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (sx < 0) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  }
  sideParts.push({
    positions: new Float32Array(positions),
    joints: new Uint8Array(joints),
    weights: new Float32Array(weights),
    indices: new Uint32Array(indices),
  });
  const merged = sideParts[0];
  merged.normals = recomputeSmoothNormals(merged.positions, merged.indices);
  return merged;
}

// ── Примитивы для качественного твёрдотельного оборудования (скошенные фаски, профили) ──
function createBeveledRectMesh(w, h, d, bevel = 0.012, center = [0, 0, 0], segs = 3) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;
  const b = Math.min(bevel, hw * 0.4, hh * 0.4, hd * 0.4);
  const positions = [];
  const indices = [];
  // Профильные кольца по Y со скошенными кромками снизу и сверху.
  const ringProfile = [];
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI * 0.5 + (i / segs) * (Math.PI * 0.5);
    ringProfile.push([-hh + b + Math.sin(a) * b, Math.cos(a) * b]);
  }
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * (Math.PI * 0.5);
    ringProfile.push([hh - b + Math.sin(a) * b, Math.cos(a) * b]);
  }
  const perimPts = (inset) => {
    const iw = Math.max(0.001, hw - b + inset);
    const id = Math.max(0.001, hd - b + inset);
    const rad = Math.max(0.0005, inset);
    const pts = [];
    const corners = [
      [hw - b, hd - b, 0],
      [-(hw - b), hd - b, Math.PI * 0.5],
      [-(hw - b), -(hd - b), Math.PI],
      [hw - b, -(hd - b), Math.PI * 1.5],
    ];
    for (const [cx, cz, a0] of corners) {
      for (let s = 0; s <= segs; s++) {
        const a = a0 + (s / segs) * (Math.PI * 0.5);
        pts.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]);
      }
    }
    void iw;
    void id;
    return pts;
  };
  const ringLen = 4 * (segs + 1);
  for (const [ry, inset] of ringProfile) {
    const pts = perimPts(inset);
    for (const [px, pz] of pts) {
      positions.push(center[0] + px, center[1] + ry, center[2] + pz);
    }
  }
  for (let r = 0; r < ringProfile.length - 1; r++) {
    for (let s = 0; s < ringLen; s++) {
      const sn = (s + 1) % ringLen;
      const a = r * ringLen + s;
      const bIdx = r * ringLen + sn;
      const c = (r + 1) * ringLen + s;
      const dIdx = (r + 1) * ringLen + sn;
      indices.push(a, c, bIdx, bIdx, c, dIdx);
    }
  }
  // Нижняя крышка.
  const botCenter = positions.length / 3;
  positions.push(center[0], center[1] - hh, center[2]);
  for (let s = 0; s < ringLen; s++) {
    indices.push(botCenter, s, (s + 1) % ringLen);
  }
  // Верхняя крышка.
  const topRingStart = (ringProfile.length - 1) * ringLen;
  const topCenter = positions.length / 3;
  positions.push(center[0], center[1] + hh, center[2]);
  for (let s = 0; s < ringLen; s++) {
    indices.push(topCenter, topRingStart + ((s + 1) % ringLen), topRingStart + s);
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return { positions: posArr, normals: recomputeSmoothNormals(posArr, idxArr), indices: idxArr };
}

function createLatheMesh(profileRZ, segs = 32, axis = 'y', center = [0, 0, 0]) {
  const positions = [];
  const indices = [];
  for (let r = 0; r < profileRZ.length; r++) {
    const [rad, h] = profileRZ[r];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const cs = Math.cos(a) * rad;
      const sn = Math.sin(a) * rad;
      if (axis === 'y') positions.push(center[0] + cs, center[1] + h, center[2] + sn);
      else if (axis === 'x') positions.push(center[0] + h, center[1] + cs, center[2] + sn);
      else positions.push(center[0] + cs, center[1] + sn, center[2] + h);
    }
  }
  const row = segs + 1;
  for (let r = 0; r < profileRZ.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * row + s;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return { positions: posArr, normals: recomputeSmoothNormals(posArr, idxArr), indices: idxArr };
}

function createTorusMesh(majorR, minorR, segsU = 32, segsV = 12, center = [0, 0, 0]) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segsU; i++) {
    const u = (i / segsU) * Math.PI * 2;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let j = 0; j <= segsV; j++) {
      const v = (j / segsV) * Math.PI * 2;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const rr = majorR + minorR * cv;
      positions.push(center[0] + rr * cu, center[1] + minorR * sv, center[2] + rr * su);
    }
  }
  const row = segsV + 1;
  for (let i = 0; i < segsU; i++) {
    for (let j = 0; j < segsV; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return { positions: posArr, normals: recomputeSmoothNormals(posArr, idxArr), indices: idxArr };
}

function createTubeBetween(p0, p1, radius, segs = 14) {
  const dir = normalizeVec3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  const upRef = Math.abs(dir[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const uVec = normalizeVec3(...cross3(upRef, dir));
  const vVec = normalizeVec3(...cross3(dir, uVec));
  const positions = [];
  const indices = [];
  for (const end of [p0, p1]) {
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a) * radius;
      const sa = Math.sin(a) * radius;
      positions.push(
        end[0] + uVec[0] * ca + vVec[0] * sa,
        end[1] + uVec[1] * ca + vVec[1] * sa,
        end[2] + uVec[2] * ca + vVec[2] * sa,
      );
    }
  }
  const row = segs + 1;
  for (let s = 0; s < segs; s++) {
    const a = s;
    const b = s + 1;
    const c = s + row;
    const d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return { positions: posArr, normals: recomputeSmoothNormals(posArr, idxArr), indices: idxArr };
}

function createSweepTube(pts, radius, segs = 16, capEnds = true) {
  const positions = [];
  const indices = [];
  const n = pts.length;
  let prevU = null;
  for (let i = 0; i < n; i++) {
    const pPrev = pts[Math.max(0, i - 1)];
    const pNext = pts[Math.min(n - 1, i + 1)];
    const dir = normalizeVec3(pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]);
    let uVec;
    if (!prevU) {
      const ref = Math.abs(dir[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      uVec = normalizeVec3(...cross3(ref, dir));
    } else {
      const proj = prevU[0] * dir[0] + prevU[1] * dir[1] + prevU[2] * dir[2];
      uVec = normalizeVec3(prevU[0] - dir[0] * proj, prevU[1] - dir[1] * proj, prevU[2] - dir[2] * proj);
    }
    prevU = uVec;
    const vVec = normalizeVec3(...cross3(dir, uVec));
    const r = Array.isArray(radius) ? radius[i] : radius;
    const p = pts[i];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r;
      positions.push(
        p[0] + uVec[0] * ca + vVec[0] * sa,
        p[1] + uVec[1] * ca + vVec[1] * sa,
        p[2] + uVec[2] * ca + vVec[2] * sa,
      );
    }
  }
  const row = segs + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < segs; s++) {
      const a = i * row + s;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  if (capEnds) {
    const startCenter = positions.length / 3;
    positions.push(pts[0][0], pts[0][1], pts[0][2]);
    for (let s = 0; s < segs; s++) indices.push(startCenter, s + 1, s);
    const endCenter = positions.length / 3;
    const lastRow = (n - 1) * row;
    positions.push(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2]);
    for (let s = 0; s < segs; s++) indices.push(endCenter, lastRow + s, lastRow + s + 1);
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return { positions: posArr, normals: recomputeSmoothNormals(posArr, idxArr), indices: idxArr };
}

function rotateGeoX(geo, angleRad, pivot = [0, 0, 0]) {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const positions = new Float32Array(geo.positions.length);
  const normals = new Float32Array(geo.normals.length);
  for (let i = 0; i < geo.positions.length; i += 3) {
    const x = geo.positions[i] - pivot[0];
    const y = geo.positions[i + 1] - pivot[1];
    const z = geo.positions[i + 2] - pivot[2];
    positions[i] = x + pivot[0];
    positions[i + 1] = y * c - z * s + pivot[1];
    positions[i + 2] = y * s + z * c + pivot[2];
    const nx = geo.normals[i];
    const ny = geo.normals[i + 1];
    const nz = geo.normals[i + 2];
    normals[i] = nx;
    normals[i + 1] = ny * c - nz * s;
    normals[i + 2] = ny * s + nz * c;
  }
  return { positions, normals, indices: geo.indices };
}

function translateGeo(geo, dx, dy, dz) {
  const positions = new Float32Array(geo.positions.length);
  for (let i = 0; i < geo.positions.length; i += 3) {
    positions[i] = geo.positions[i] + dx;
    positions[i + 1] = geo.positions[i + 1] + dy;
    positions[i + 2] = geo.positions[i + 2] + dz;
  }
  return { positions, normals: new Float32Array(geo.normals), indices: geo.indices };
}

function mergeStaticParts(parts) {
  let totalV = 0;
  let totalI = 0;
  for (const p of parts) {
    totalV += p.positions.length / 3;
    totalI += p.indices.length;
  }
  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const indices = new Uint32Array(totalI);
  let vo = 0;
  let io = 0;
  for (const p of parts) {
    positions.set(p.positions, vo * 3);
    normals.set(p.normals, vo * 3);
    for (let i = 0; i < p.indices.length; i++) indices[io + i] = p.indices[i] + vo;
    vo += p.positions.length / 3;
    io += p.indices.length;
  }
  return { positions, normals, indices };
}

// ── Построение anatomy_athlete.glb и манифеста ─────────────────────────
function buildAnatomyAndManifest() {
  const hmr = parseGlb('public/models/human-muscle-rig.complete.meshopt.glb');
  const oa = parseGlb('public/models/open-anatomy-male.glb');
  const bundleCells = loadHmrBundleCells();

  // 1. Позиции 118 суставов HMR в мировых координатах (+X left, +Y up, +Z front).
  const parentOf = new Map();
  hmr.json.nodes.forEach((n, i) => (n.children || []).forEach((c) => parentOf.set(c, i)));
  const hmrJointPos = {};
  const skinJoints = hmr.json.skins[0].joints;
  const hmrJointNames = skinJoints.map((idx) => String(hmr.json.nodes[idx]?.name ?? ''));
  const worldPosNode = (ni) => {
    const t = hmr.json.nodes[ni].translation || [0, 0, 0];
    const p = parentOf.get(ni);
    if (p == null) return [t[0], t[1], t[2]];
    const pp = worldPosNode(p);
    return [pp[0] + t[0], pp[1] + t[1], pp[2] + t[2]];
  };
  for (const idx of skinJoints) {
    const n = hmr.json.nodes[idx];
    if (n?.name) hmrJointPos[n.name] = worldPosNode(idx);
  }

  // 2. IBM[0] переводит квантованные координаты примитивов HMR в мировые метры.
  const ibmAll = hmr.readAccessor(hmr.json.skins[0].inverseBindMatrices).data;
  const m0 = ibmAll.subarray(0, 16);
  const transformHmrRaw = (rawPos) => {
    const out = new Float32Array(rawPos.length);
    for (let i = 0; i < rawPos.length; i += 3) {
      const x = rawPos[i];
      const y = rawPos[i + 1];
      const z = rawPos[i + 2];
      out[i] = m0[0] * x + m0[4] * y + m0[8] * z + m0[12];
      out[i + 1] = m0[1] * x + m0[5] * y + m0[9] * z + m0[13];
      out[i + 2] = m0[2] * x + m0[6] * y + m0[10] * z + m0[14];
    }
    return out;
  };

  // Декодируем примитивы HMR 0 (muscles), 1 (bones), 2 (connective).
  const prims = [0, 1, 2].map((pi) => {
    const p = hmr.json.meshes[0].primitives[pi];
    return {
      rawPos: transformHmrRaw(hmr.readAccessor(p.attributes.POSITION).data),
      rawNrm: hmr.readAccessor(p.attributes.NORMAL).data,
      uv: hmr.readAccessor(p.attributes.TEXCOORD_0).data,
      jnt: hmr.readAccessor(p.attributes.JOINTS_0).data,
      wgt: hmr.readAccessor(p.attributes.WEIGHTS_0).data,
      idx: hmr.readAccessor(p.indices).data,
    };
  });

  // Вычисляем точные minY (по костям + мышцам) и centerZ.
  let minY = Infinity;
  let maxY = -Infinity;
  let sumMinZ = Infinity;
  let sumMaxZ = -Infinity;
  for (const pr of [prims[0], prims[1]]) {
    for (let i = 0; i < pr.rawPos.length; i += 3) {
      if (pr.rawPos[i + 1] < minY) minY = pr.rawPos[i + 1];
      if (pr.rawPos[i + 1] > maxY) maxY = pr.rawPos[i + 1];
      if (pr.rawPos[i + 2] < sumMinZ) sumMinZ = pr.rawPos[i + 2];
      if (pr.rawPos[i + 2] > sumMaxZ) sumMaxZ = pr.rawPos[i + 2];
    }
  }
  const centerZ = hmrJointPos.pelvis[2];
  const toManifest = (wx, wy, wz) => [-wx * ATHLETE_SCALE, (wy - minY) * ATHLETE_SCALE, (wz - centerZ) * ATHLETE_SCALE];
  const round6 = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6, Math.round(p[2] * 1e6) / 1e6];
  const avg = (a, b) => [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

  // 3. 35 костей манифеста в точных координатах HMR (Left = -X, Right = +X, стопы y = 0).
  const BONES = [
    {
      name: 'Hips',
      humanoid: 'Hips',
      parent: null,
      pos: round6(toManifest(...hmrJointPos.pelvis)),
      mpFrom: 23,
      mpTo: 24,
      restDir: [0, 1, 0],
    },
    {
      name: 'Spine',
      humanoid: 'Spine',
      parent: 'Hips',
      pos: round6(toManifest(...hmrJointPos.spine_02)),
      mpFrom: 23,
      mpTo: 11,
      restDir: [0, 1, 0],
    },
    {
      name: 'Chest',
      humanoid: 'Chest',
      parent: 'Spine',
      pos: round6(toManifest(...hmrJointPos.spine_05)),
      mpFrom: 11,
      mpTo: 12,
      restDir: [1, 0, 0],
    },
    {
      name: 'Neck',
      humanoid: 'Neck',
      parent: 'Chest',
      pos: round6(toManifest(...hmrJointPos.neck_01)),
      mpFrom: 0,
      mpTo: 11,
      restDir: [0, 1, 0],
    },
    {
      name: 'Head',
      humanoid: 'Head',
      parent: 'Neck',
      pos: round6(toManifest(...hmrJointPos.head)),
      mpFrom: 0,
      mpTo: 0,
      restDir: [0, 1, 0],
    },
    {
      name: 'LeftUpperArm',
      humanoid: 'LeftArm',
      parent: 'Chest',
      pos: round6(toManifest(...hmrJointPos.upper_arm_l)),
      mpFrom: 11,
      mpTo: 13,
      restDir: [-1, 0, 0],
    },
    {
      name: 'LeftForearm',
      humanoid: 'LeftForeArm',
      parent: 'LeftUpperArm',
      pos: round6(toManifest(...hmrJointPos.forearm_l)),
      mpFrom: 13,
      mpTo: 15,
      restDir: [-1, 0, 0],
    },
    {
      name: 'LeftHand',
      humanoid: 'LeftHand',
      parent: 'LeftForearm',
      pos: round6(toManifest(...hmrJointPos.hand_l)),
      mpFrom: 15,
      mpTo: 19,
      restDir: [-1, 0, 0],
    },
    {
      name: 'RightUpperArm',
      humanoid: 'RightArm',
      parent: 'Chest',
      pos: round6(toManifest(...hmrJointPos.upper_arm_r)),
      mpFrom: 12,
      mpTo: 14,
      restDir: [1, 0, 0],
    },
    {
      name: 'RightForearm',
      humanoid: 'RightForeArm',
      parent: 'RightUpperArm',
      pos: round6(toManifest(...hmrJointPos.forearm_r)),
      mpFrom: 14,
      mpTo: 16,
      restDir: [1, 0, 0],
    },
    {
      name: 'RightHand',
      humanoid: 'RightHand',
      parent: 'RightForearm',
      pos: round6(toManifest(...hmrJointPos.hand_r)),
      mpFrom: 16,
      mpTo: 20,
      restDir: [1, 0, 0],
    },
    {
      name: 'LeftUpperLeg',
      humanoid: 'LeftUpLeg',
      parent: 'Hips',
      pos: round6(toManifest(...hmrJointPos.thigh_l)),
      mpFrom: 23,
      mpTo: 25,
      restDir: [0, -1, 0],
    },
    {
      name: 'LeftLowerLeg',
      humanoid: 'LeftLeg',
      parent: 'LeftUpperLeg',
      pos: round6(toManifest(...hmrJointPos.shin_l)),
      mpFrom: 25,
      mpTo: 27,
      restDir: [0, -1, 0],
    },
    {
      name: 'LeftFoot',
      humanoid: 'LeftFoot',
      parent: 'LeftLowerLeg',
      pos: round6(toManifest(...hmrJointPos.foot_l)),
      mpFrom: 27,
      mpTo: 31,
      restDir: [0, 0, 1],
    },
    {
      name: 'RightUpperLeg',
      humanoid: 'RightUpLeg',
      parent: 'Hips',
      pos: round6(toManifest(...hmrJointPos.thigh_r)),
      mpFrom: 24,
      mpTo: 26,
      restDir: [0, -1, 0],
    },
    {
      name: 'RightLowerLeg',
      humanoid: 'RightLeg',
      parent: 'RightUpperLeg',
      pos: round6(toManifest(...hmrJointPos.shin_r)),
      mpFrom: 26,
      mpTo: 28,
      restDir: [0, -1, 0],
    },
    {
      name: 'RightFoot',
      humanoid: 'RightFoot',
      parent: 'RightLowerLeg',
      pos: round6(toManifest(...hmrJointPos.foot_r)),
      mpFrom: 28,
      mpTo: 32,
      restDir: [0, 0, 1],
    },
    {
      name: 'Pelvis',
      humanoid: 'Pelvis',
      parent: 'Hips',
      pos: round6(toManifest(...add(hmrJointPos.pelvis, [0, -0.035, 0]))),
      mpFrom: 23,
      mpTo: 24,
      restDir: [0, 1, 0],
    },
    {
      name: 'Jaw',
      humanoid: 'Jaw',
      parent: 'Head',
      pos: round6(toManifest(...add(hmrJointPos.head, [0, -0.055, 0.065]))),
      mpFrom: 9,
      mpTo: 10,
      restDir: [0, -1, 0],
    },
    {
      name: 'LeftClavicle',
      humanoid: 'LeftClavicle',
      parent: 'Chest',
      pos: round6(toManifest(...hmrJointPos.clavicle_l)),
      mpFrom: 11,
      mpTo: 13,
      restDir: [-1, 0, 0],
    },
    {
      name: 'RightClavicle',
      humanoid: 'RightClavicle',
      parent: 'Chest',
      pos: round6(toManifest(...hmrJointPos.clavicle_r)),
      mpFrom: 12,
      mpTo: 14,
      restDir: [1, 0, 0],
    },
    {
      name: 'LeftScapula',
      humanoid: 'LeftScapula',
      parent: 'LeftClavicle',
      pos: round6(toManifest(...hmrJointPos.scapula_l)),
      mpFrom: 11,
      mpTo: 13,
      restDir: [-1, 0, 0],
    },
    {
      name: 'RightScapula',
      humanoid: 'RightScapula',
      parent: 'RightClavicle',
      pos: round6(toManifest(...hmrJointPos.scapula_r)),
      mpFrom: 12,
      mpTo: 14,
      restDir: [1, 0, 0],
    },
    {
      name: 'LeftFootArch',
      humanoid: 'LeftFootArch',
      parent: 'LeftFoot',
      pos: round6(toManifest(...avg(hmrJointPos.foot_l, hmrJointPos.toes_l))),
      mpFrom: 29,
      mpTo: 31,
      restDir: [0, 0, 1],
    },
    {
      name: 'RightFootArch',
      humanoid: 'RightFootArch',
      parent: 'RightFoot',
      pos: round6(toManifest(...avg(hmrJointPos.foot_r, hmrJointPos.toes_r))),
      mpFrom: 30,
      mpTo: 32,
      restDir: [0, 0, 1],
    },
    {
      name: 'LeftToe',
      humanoid: 'LeftToe',
      parent: 'LeftFoot',
      pos: round6(toManifest(...hmrJointPos.toes_l)),
      mpFrom: 31,
      mpTo: 31,
      restDir: [0, 0, 1],
    },
    {
      name: 'RightToe',
      humanoid: 'RightToe',
      parent: 'RightFoot',
      pos: round6(toManifest(...hmrJointPos.toes_r)),
      mpFrom: 32,
      mpTo: 32,
      restDir: [0, 0, 1],
    },
    {
      name: 'LeftThumb1',
      humanoid: 'LeftThumb1',
      parent: 'LeftHand',
      pos: round6(toManifest(...hmrJointPos.thumb_01_l)),
      mpFrom: 21,
      mpTo: 21,
      restDir: [-0.3, -1, 0.2],
    },
    {
      name: 'RightThumb1',
      humanoid: 'RightThumb1',
      parent: 'RightHand',
      pos: round6(toManifest(...hmrJointPos.thumb_01_r)),
      mpFrom: 22,
      mpTo: 22,
      restDir: [0.3, -1, 0.2],
    },
    {
      name: 'LeftThumb2',
      humanoid: 'LeftThumb2',
      parent: 'LeftThumb1',
      pos: round6(toManifest(...hmrJointPos.thumb_02_l)),
      mpFrom: 21,
      mpTo: 21,
      restDir: [-0.3, -1, 0.2],
    },
    {
      name: 'RightThumb2',
      humanoid: 'RightThumb2',
      parent: 'RightThumb1',
      pos: round6(toManifest(...hmrJointPos.thumb_02_r)),
      mpFrom: 22,
      mpTo: 22,
      restDir: [0.3, -1, 0.2],
    },
    {
      name: 'LeftFingers1',
      humanoid: 'LeftFingers1',
      parent: 'LeftHand',
      pos: round6(toManifest(...hmrJointPos.middle_01_l)),
      mpFrom: 19,
      mpTo: 17,
      restDir: [0, -1, 0],
    },
    {
      name: 'RightFingers1',
      humanoid: 'RightFingers1',
      parent: 'RightHand',
      pos: round6(toManifest(...hmrJointPos.middle_01_r)),
      mpFrom: 20,
      mpTo: 18,
      restDir: [0, -1, 0],
    },
    {
      name: 'LeftFingers2',
      humanoid: 'LeftFingers2',
      parent: 'LeftFingers1',
      pos: round6(toManifest(...hmrJointPos.middle_02_l)),
      mpFrom: 19,
      mpTo: 17,
      restDir: [0, -1, 0],
    },
    {
      name: 'RightFingers2',
      humanoid: 'RightFingers2',
      parent: 'RightFingers1',
      pos: round6(toManifest(...hmrJointPos.middle_02_r)),
      mpFrom: 20,
      mpTo: 18,
      restDir: [0, -1, 0],
    },
  ];

  const jointNames = BONES.map((b) => b.name);
  const boneIndex = Object.fromEntries(jointNames.map((n, i) => [n, i]));
  const hmrToManifestIdx = hmrJointNames.map((n) => boneIndex[hmrJointToManifestBone(n)] ?? 0);

  // Преобразуем примитивы HMR: зеркалим X, переворачиваем обход треугольников (i0, i2, i1), пересчитываем веса.
  const converted = prims.map((pr) => {
    const vCount = pr.rawPos.length / 3;
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const joints = new Uint8Array(vCount * 4);
    const weights = new Float32Array(vCount * 4);
    const cells = new Uint16Array(vCount);
    for (let v = 0; v < vCount; v++) {
      const [px, py, pz] = toManifest(pr.rawPos[v * 3], pr.rawPos[v * 3 + 1], pr.rawPos[v * 3 + 2]);
      positions[v * 3] = px;
      positions[v * 3 + 1] = py;
      positions[v * 3 + 2] = pz;
      const [nx, ny, nz] = normalizeVec3(-pr.rawNrm[v * 3], pr.rawNrm[v * 3 + 1], pr.rawNrm[v * 3 + 2]);
      normals[v * 3] = nx;
      normals[v * 3 + 1] = ny;
      normals[v * 3 + 2] = nz;
      cells[v] = Math.min(511, Math.max(0, Math.floor(pr.uv[v * 2] * 512)));
      const accum = new Map();
      for (let k = 0; k < 4; k++) {
        const w = pr.wgt[v * 4 + k];
        if (!(w > 0)) continue;
        const mi = hmrToManifestIdx[Math.round(pr.jnt[v * 4 + k])] ?? 0;
        accum.set(mi, (accum.get(mi) ?? 0) + w);
      }
      const sorted = [...accum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = sorted.reduce((s, [, w]) => s + w, 0);
      if (sum > 0) {
        for (let k = 0; k < sorted.length; k++) {
          joints[v * 4 + k] = sorted[k][0];
          weights[v * 4 + k] = sorted[k][1] / sum;
        }
      } else {
        joints[v * 4] = 0;
        weights[v * 4] = 1;
      }
    }
    const indices = new Uint32Array(pr.idx.length);
    for (let i = 0; i < pr.idx.length; i += 3) {
      indices[i] = Math.round(pr.idx[i]);
      indices[i + 1] = Math.round(pr.idx[i + 2]);
      indices[i + 2] = Math.round(pr.idx[i + 1]);
    }
    return { positions, normals, joints, weights, indices, cells };
  });

  const [musclesSrc, bonesSrc, connectiveSrc] = converted;

  // 4. Разбиваем треугольники мышц HMR по ячейкам палитры (cell вершины 0).
  const trisByCell = new Map();
  for (let i = 0; i < musclesSrc.indices.length; i += 3) {
    const a = musclesSrc.indices[i];
    const b = musclesSrc.indices[i + 1];
    const c = musclesSrc.indices[i + 2];
    const cell = musclesSrc.cells[a];
    let list = trisByCell.get(cell);
    if (!list) {
      list = [];
      trisByCell.set(cell, list);
    }
    list.push([a, b, c]);
  }

  const triCentroid = (tri) => {
    const [a, b, c] = tri;
    const p = musclesSrc.positions;
    return [
      (p[a * 3] + p[b * 3] + p[c * 3]) / 3,
      (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3,
      (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3,
    ];
  };

  function collectTrisForCells(cells) {
    const out = [];
    for (const c of cells) {
      const list = trisByCell.get(c);
      if (list) for (const t of list) out.push(t);
    }
    return out;
  }

  function splitBySide(tris) {
    const left = [];
    const right = [];
    for (const t of tris) {
      if (triCentroid(t)[0] < 0) left.push(t);
      else right.push(t);
    }
    return [left, right];
  }

  function quantileY(tris, q) {
    if (tris.length === 0) return 0;
    const ys = tris.map((t) => triCentroid(t)[1]).sort((a, b) => a - b);
    return ys[Math.min(ys.length - 1, Math.max(0, Math.floor(ys.length * q)))];
  }
  function quantileAbsX(tris, q) {
    if (tris.length === 0) return 0;
    const xs = tris.map((t) => Math.abs(triCentroid(t)[0])).sort((a, b) => a - b);
    return xs[Math.min(xs.length - 1, Math.max(0, Math.floor(xs.length * q)))];
  }

  // Точно делим 7 групп общих ячеек без перекрытий.
  const bundleTris = new Map();
  const SHARED_SPLITS = {
    gluteus_maximus_superior: [240, 241],
    gluteus_maximus_inferior: [240, 241],
    latissimus_dorsi_superior: [138, 139],
    latissimus_dorsi_inferior: [138, 139],
    erector_spinae_lumbar: [158, 159],
    erector_spinae_thoracicus: [158, 159],
    iliocostalis_lumborum: [158, 159],
    longissimus_thoracis: [158, 159],
    multifidus: [160, 161],
    rotatores: [160, 161],
    rhomboid_major: [154, 155],
    rhomboid_minor: [154, 155],
    extensor_pollicis_longus: [238, 239],
    abductor_pollicis_longus: [238, 239],
    obturator_internus: [250, 251],
    obturator_externus: [250, 251],
    gemelli: [250, 251],
    quadratus_femoris: [250, 251],
  };

  for (const [lo, hi, upperId, lowerId, frac = 0.5] of [
    [240, 241, 'gluteus_maximus_superior', 'gluteus_maximus_inferior', 0.5],
    [138, 139, 'latissimus_dorsi_superior', 'latissimus_dorsi_inferior', 0.5],
    [160, 161, 'rotatores', 'multifidus', 0.5],
    [154, 155, 'rhomboid_minor', 'rhomboid_major', 0.7],
    [238, 239, 'abductor_pollicis_longus', 'extensor_pollicis_longus', 0.5],
  ]) {
    const up = [];
    const dn = [];
    for (const side of splitBySide(collectTrisForCells([lo, hi]))) {
      const yCut = quantileY(side, frac);
      for (const t of side) (triCentroid(t)[1] >= yCut ? up : dn).push(t);
    }
    bundleTris.set(upperId, up);
    bundleTris.set(lowerId, dn);
  }
  {
    // erector spinae: Y-медиана (ниж/верх) × |x|-медиана (медиально/латерально)
    const lum = [];
    const ilio = [];
    const thor = [];
    const longi = [];
    for (const side of splitBySide(collectTrisForCells([158, 159]))) {
      const yCut = quantileY(side, 0.5);
      const low = side.filter((t) => triCentroid(t)[1] < yCut);
      const high = side.filter((t) => triCentroid(t)[1] >= yCut);
      const xLow = quantileAbsX(low, 0.5);
      const xHigh = quantileAbsX(high, 0.5);
      for (const t of low) (Math.abs(triCentroid(t)[0]) < xLow ? lum : ilio).push(t);
      for (const t of high) (Math.abs(triCentroid(t)[0]) < xHigh ? thor : longi).push(t);
    }
    bundleTris.set('erector_spinae_lumbar', lum);
    bundleTris.set('iliocostalis_lumborum', ilio);
    bundleTris.set('erector_spinae_thoracicus', thor);
    bundleTris.set('longissimus_thoracis', longi);
  }
  {
    // deep hip rotators: 4 равных квартиля по Y на каждую сторону
    const gem = [];
    const obi = [];
    const obe = [];
    const qf = [];
    for (const side of splitBySide(collectTrisForCells([250, 251]))) {
      const y1 = quantileY(side, 0.25);
      const y2 = quantileY(side, 0.5);
      const y3 = quantileY(side, 0.75);
      for (const t of side) {
        const y = triCentroid(t)[1];
        if (y >= y3) gem.push(t);
        else if (y >= y2) obi.push(t);
        else if (y >= y1) obe.push(t);
        else qf.push(t);
      }
    }
    bundleTris.set('gemelli', gem);
    bundleTris.set('obturator_internus', obi);
    bundleTris.set('obturator_externus', obe);
    bundleTris.set('quadratus_femoris', qf);
  }

  for (const [bundleId] of MUSCLES) {
    if (SHARED_SPLITS[bundleId]) continue;
    const cells = bundleCells[bundleId];
    if (cells && cells.length > 0) {
      bundleTris.set(bundleId, collectTrisForCells(cells));
    }
  }

  // Декодируем вспомогательные реальные меши из open-anatomy-male.glb (diaphragm + skin).
  function decodeOaMesh(meshName, targetMaxY, alignCenterZ) {
    const node = oa.json.nodes.find((n) => n.name === meshName && n.mesh != null);
    if (!node) throw new Error(`open-anatomy-male.glb: не найден mesh node "${meshName}"`);
    const mesh = oa.json.meshes[node.mesh];
    const prim = mesh.primitives[0];
    const rawPos = oa.readAccessor(prim.attributes.POSITION).data;
    const rawIdx = oa.readAccessor(prim.indices).data;
    const tr = node.translation || [0, 0, 0];
    const sc = node.scale || [1, 1, 1];
    const vCount = rawPos.length / 3;
    const positions = new Float32Array(vCount * 3);
    let oaMinY = Infinity;
    let oaMaxY = -Infinity;
    for (let v = 0; v < vCount; v++) {
      const wx = rawPos[v * 3] * sc[0] + tr[0];
      const wy = rawPos[v * 3 + 1] * sc[1] + tr[1];
      const wz = rawPos[v * 3 + 2] * sc[2] + tr[2];
      // open-anatomy: +X left, +Y up, +Z front (та же система, что у HMR) → зеркалим X в манифест.
      positions[v * 3] = -wx;
      positions[v * 3 + 1] = wy;
      positions[v * 3 + 2] = wz;
      if (wy < oaMinY) oaMinY = wy;
      if (wy > oaMaxY) oaMaxY = wy;
    }
    const indices = new Uint32Array(rawIdx.length);
    for (let i = 0; i < rawIdx.length; i += 3) {
      indices[i] = Math.round(rawIdx[i]);
      indices[i + 1] = Math.round(rawIdx[i + 2]);
      indices[i + 2] = Math.round(rawIdx[i + 1]);
    }
    return { positions, indices, oaMinY, oaMaxY, targetMaxY, alignCenterZ };
  }

  const hmrHeight = (maxY - minY) * ATHLETE_SCALE;
  const rawSkinOa = decodeOaMesh('skin', hmrHeight, 0);
  const skinScale = hmrHeight / Math.max(0.5, rawSkinOa.oaMaxY - rawSkinOa.oaMinY);
  // Совмещаем верх/низ кожи open-anatomy с костями/мышцами HMR.
  const alignOaPoint = (positions, shiftZ = 0) => {
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] *= skinScale;
      positions[i + 1] = (positions[i + 1] - rawSkinOa.oaMinY) * skinScale;
      positions[i + 2] = positions[i + 2] * skinScale + shiftZ;
    }
  };
  alignOaPoint(rawSkinOa.positions, 0);
  const skinCenterZ = (() => {
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < rawSkinOa.positions.length; i += 3) {
      const z = rawSkinOa.positions[i + 2];
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return (minZ + maxZ) * 0.5;
  })();
  // Центрируем кожу относительно таза/центра стоп скелета HMR.
  let skMinZ = Infinity;
  let skMaxZ = -Infinity;
  for (let i = 0; i < bonesSrc.positions.length; i += 3) {
    const z = bonesSrc.positions[i + 2];
    if (z < skMinZ) skMinZ = z;
    if (z > skMaxZ) skMaxZ = z;
  }
  const skinShiftZ = (skMinZ + skMaxZ) * 0.5 - skinCenterZ;
  for (let i = 0; i < rawSkinOa.positions.length; i += 3) rawSkinOa.positions[i + 2] += skinShiftZ;

  // Строим сетку переноса весов по всем реальным вершинам HMR (мышцы + кости + связки).
  const allRefGeo = mergeSkinnedGeos([musclesSrc, bonesSrc, connectiveSrc]);
  const sampleWeights = buildWeightTransferGrid(allRefGeo.positions, allRefGeo.joints, allRefGeo.weights, 0.06);

  // Реальная диафрагма из open-anatomy-male.glb (упрощённая до ~1000 треуг.).
  const rawDia = decodeOaMesh('diaphragm', hmrHeight, skinShiftZ);
  alignOaPoint(rawDia.positions, skinShiftZ);
  const diaSimp = simplifyStaticGeo(rawDia.positions, rawDia.indices, 1000, 0.015);
  const diaJ = new Uint8Array((diaSimp.positions.length / 3) * 4);
  const diaW = new Float32Array((diaSimp.positions.length / 3) * 4);
  for (let v = 0; v < diaSimp.positions.length / 3; v++) {
    diaJ[v * 4] = boneIndex.Chest;
    diaJ[v * 4 + 1] = boneIndex.Spine;
    diaW[v * 4] = 0.7;
    diaW[v * 4 + 1] = 0.3;
  }
  const diaphragmGeo = {
    positions: diaSimp.positions,
    normals: diaSimp.normals,
    joints: diaJ,
    weights: diaW,
    indices: diaSimp.indices,
  };

  // Упрощённая кожа с гладким 4-костным LBS-скиннингом (14 000 треуг.).
  const skinSimp = simplifyStaticGeo(rawSkinOa.positions, rawSkinOa.indices, 14000, 0.008);
  const skinVCount = skinSimp.positions.length / 3;
  const skinJ = new Uint8Array(skinVCount * 4);
  const skinW = new Float32Array(skinVCount * 4);
  for (let v = 0; v < skinVCount; v++) {
    const { j, w } = sampleWeights(
      skinSimp.positions[v * 3],
      skinSimp.positions[v * 3 + 1],
      skinSimp.positions[v * 3 + 2],
      jointNames,
    );
    for (let k = 0; k < 4; k++) {
      skinJ[v * 4 + k] = j[k];
      skinW[v * 4 + k] = w[k];
    }
  }
  const skinGeo = {
    positions: skinSimp.positions,
    normals: skinSimp.normals,
    uvs: computeTriplanarUvs(skinSimp.positions, skinSimp.normals, 2.5),
    joints: skinJ,
    weights: skinW,
    indices: skinSimp.indices,
  };

  // Скелет + сухожилия/связки из реальных мешей HMR (~28 000 треуг.).
  const skeletonMerged = mergeSkinnedGeos([bonesSrc, connectiveSrc]);
  const skeletonSimp = simplifySkinnedGeo(skeletonMerged, 28000, 0.015);
  skeletonSimp.uvs = computeTriplanarUvs(skeletonSimp.positions, skeletonSimp.normals, 4.5);

  // Собираем GLB.
  const g = new GlbBuilder('AnatomyScene');
  const rigNodeIdx = 0;
  g.json.nodes.push({ name: 'AnatomyRig', children: [] });
  g.json.scenes[0].nodes.push(rigNodeIdx);
  const jointNodeIdx = {};
  const bonePosByName = Object.fromEntries(BONES.map((b) => [b.name, b.pos]));
  for (const bone of BONES) {
    const nodeIdx = g.json.nodes.length;
    jointNodeIdx[bone.name] = nodeIdx;
    const parentPos = bone.parent ? bonePosByName[bone.parent] : [0, 0, 0];
    const local = [bone.pos[0] - parentPos[0], bone.pos[1] - parentPos[1], bone.pos[2] - parentPos[2]];
    g.json.nodes.push({ name: bone.name, translation: local, children: [] });
  }
  for (const bone of BONES) {
    const parentNode = bone.parent ? jointNodeIdx[bone.parent] : rigNodeIdx;
    g.json.nodes[parentNode].children.push(jointNodeIdx[bone.name]);
  }
  const ibm = new Float32Array(BONES.length * 16);
  BONES.forEach((b, i) => {
    const base = i * 16;
    ibm[base] = 1;
    ibm[base + 5] = 1;
    ibm[base + 10] = 1;
    ibm[base + 15] = 1;
    ibm[base + 12] = -b.pos[0];
    ibm[base + 13] = -b.pos[1];
    ibm[base + 14] = -b.pos[2];
  });
  const ibmAcc = g.addAccessor(ibm, 'MAT4', 5126, { count: BONES.length });
  g.json.skins.push({
    name: 'AnatomySkin',
    joints: BONES.map((b) => jointNodeIdx[b.name]),
    inverseBindMatrices: ibmAcc,
    skeleton: jointNodeIdx.Hips,
  });

  const addMeshNode = (name, meshIdx) => {
    const idx = g.json.nodes.length;
    g.json.nodes.push({ name, mesh: meshIdx, skin: 0 });
    g.json.nodes[rigNodeIdx].children.push(idx);
  };

  const fiberTex = g.addTexturePng('muscle_fiber_normal', fiberNormalPng());
  const skinTex = g.addTexturePng('skin_microrelief_normal', skinNormalPng());
  const boneTex = g.addTexturePng('bone_striation_normal', boneNormalPng());

  const skinMat = g.addMaterial('pbr_skin_athlete', [0.78, 0.6, 0.5], 0.5, 0.0, {
    normalTexture: skinTex,
    normalScale: 0.35,
  });
  addMeshNode('body_skin_surface', g.addSkinnedMesh('body_skin_surface', skinGeo, skinMat));

  const boneMat = g.addMaterial('pbr_skeleton_ivory', [0.87, 0.83, 0.74], 0.52, 0.02, {
    normalTexture: boneTex,
    normalScale: 0.55,
  });
  addMeshNode('skeleton_frame', g.addSkinnedMesh('skeleton_frame', skeletonSimp, boneMat));

  // Инвариант парных мышц: для rectus_femoris (и парных пучков бедра/голени/руки) в слоте JOINTS_0[0]
  // при |x| >= 0.02 должна стоять кость соответствующей стороны (Left* для x < 0, Right* для x > 0).
  const enforceSideSlot0 = (geo, fallbackSuffix) => {
    const vCount = geo.positions.length / 3;
    for (let v = 0; v < vCount; v++) {
      const x = geo.positions[v * 3];
      if (Math.abs(x) < 0.02) continue;
      const wantPrefix = x < 0 ? 'Left' : 'Right';
      const firstName = jointNames[geo.joints[v * 4]] || '';
      if (firstName.startsWith(wantPrefix)) continue;
      let swapSlot = -1;
      for (let k = 1; k < 4; k++) {
        if (geo.weights[v * 4 + k] > 0 && (jointNames[geo.joints[v * 4 + k]] || '').startsWith(wantPrefix)) {
          swapSlot = k;
          break;
        }
      }
      if (swapSlot > 0) {
        const tj = geo.joints[v * 4];
        const tw = geo.weights[v * 4];
        geo.joints[v * 4] = geo.joints[v * 4 + swapSlot];
        geo.weights[v * 4] = geo.weights[v * 4 + swapSlot];
        geo.joints[v * 4 + swapSlot] = tj;
        geo.weights[v * 4 + swapSlot] = tw;
      } else {
        const fb = boneIndex[`${wantPrefix}${fallbackSuffix}`];
        if (fb != null) {
          geo.joints[v * 4] = fb;
        }
      }
    }
  };

  // Глубокие внутренние ленты для 4 мелких мышц, отсутствующих в HMR.
  const neckPos = bonePosByName.Neck;
  const clavR = bonePosByName.RightClavicle;
  const uaR = bonePosByName.RightUpperArm;
  const kneeR = bonePosByName.RightLowerLeg;
  const footR = bonePosByName.RightFoot;
  const toeR = bonePosByName.RightToe;
  const internalExtras = {
    longus_colli: () =>
      createTaperedStrip(
        [
          [0.014, neckPos[1] - 0.01, neckPos[2] + 0.018],
          [0.012, neckPos[1] + 0.1, neckPos[2] + 0.022],
        ],
        0.009,
        0.007,
        boneIndex.Neck,
        boneIndex.Neck,
      ),
    subclavius: () =>
      createTaperedStrip(
        [
          [Math.max(0.03, clavR[0] + 0.015), clavR[1] - 0.012, clavR[2] - 0.005],
          [Math.max(0.09, uaR[0] - 0.025), clavR[1] + 0.01, uaR[2] + 0.005],
        ],
        0.008,
        0.007,
        boneIndex.LeftClavicle,
        boneIndex.RightClavicle,
      ),
    fibularis_tertius: () =>
      createTaperedStrip(
        [
          [kneeR[0] + 0.028, (kneeR[1] + footR[1]) * 0.48, kneeR[2] + 0.012],
          [toeR[0] + 0.02, footR[1] - 0.02, (footR[2] + toeR[2]) * 0.52],
        ],
        0.009,
        0.007,
        boneIndex.LeftLowerLeg,
        boneIndex.RightLowerLeg,
      ),
    plantaris: () =>
      createTaperedStrip(
        [
          [kneeR[0] + 0.01, kneeR[1] + 0.02, kneeR[2] - 0.026],
          [footR[0] + 0.005, footR[1] + 0.04, footR[2] - 0.042],
        ],
        0.008,
        0.006,
        boneIndex.LeftLowerLeg,
        boneIndex.RightLowerLeg,
      ),
  };

  let totalMuscleTris = 0;
  let totalMuscleVerts = 0;
  for (const [bundleId, group] of MUSCLES) {
    let geo;
    if (bundleId === 'diaphragm') {
      geo = diaphragmGeo;
    } else if (internalExtras[bundleId]) {
      geo = internalExtras[bundleId]();
    } else {
      const tris = bundleTris.get(bundleId) || [];
      if (tris.length === 0) {
        throw new Error(`Пустой набор треугольников для мышечного пучка "${bundleId}"`);
      }
      const flat = new Uint32Array(tris.length * 3);
      for (let i = 0; i < tris.length; i++) {
        flat[i * 3] = tris[i][0];
        flat[i * 3 + 1] = tris[i][1];
        flat[i * 3 + 2] = tris[i][2];
      }
      const compacted = compactMesh(
        musclesSrc.positions,
        musclesSrc.normals,
        musclesSrc.joints,
        musclesSrc.weights,
        flat,
      );
      const triCount = compacted.indices.length / 3;
      const targetTris = triCount > 600 ? Math.max(600, Math.round(triCount * 0.55)) : triCount;
      geo = simplifySkinnedGeo(compacted, targetTris, 0.015);
    }
    if (bundleId === 'rectus_femoris') {
      enforceSideSlot0(geo, 'UpperLeg');
    }
    geo.uvs = computeMuscleFiberUvs(geo.positions);
    totalMuscleTris += geo.indices.length / 3;
    totalMuscleVerts += geo.positions.length / 3;

    const color = GROUP_COLORS[group] ?? [0.66, 0.23, 0.2];
    const mat = g.addMaterial(`pbr_muscle_${bundleId}`, color, 0.44, 0.0, {
      normalTexture: fiberTex,
      normalScale: 1.15,
    });
    addMeshNode(`muscle_${bundleId}`, g.addSkinnedMesh(`muscle_${bundleId}`, geo, mat));
  }

  console.log(
    `[biomechanics] anatomy stats: muscles=${totalMuscleTris} tris / ${totalMuscleVerts} verts, skeleton=${skeletonSimp.indices.length / 3} tris, skin=${skinSimp.indices.length / 3} tris`,
  );

  const manifest = {
    schemaVersion: '1.0',
    asset: {
      model: 'models/anatomy_athlete.glb',
      equipmentModel: 'models/equipment_atlas.glb',
      upAxis: 'Y',
      units: 'meters',
      generator: 'scripts/build-biomechanics-assets.mjs (Node.js, no Python)',
      license:
        'Adapted from BodyParts3D © DBCLS (CC BY 4.0), human-muscle-rig © 2026 Robin Neubauer (CC BY 4.0), and open-anatomy-3d (CC BY 4.0); see public/models/OPEN_ANATOMY_ATTRIBUTION.md and public/models/human-muscle-rig.NOTICE.md.',
      hdPack:
        'Real sculpted anatomical rig built from BodyParts3D 4.0 (107 muscle bundles, bone+tendon skeleton, sculpted body skin, smooth 4-bone LBS skinning).',
    },
    mediapipeMapping: Object.fromEntries(
      [
        'nose',
        'left_eye_inner',
        'left_eye',
        'left_eye_outer',
        'right_eye_inner',
        'right_eye',
        'right_eye_outer',
        'left_ear',
        'right_ear',
        'mouth_left',
        'mouth_right',
        'left_shoulder',
        'right_shoulder',
        'left_elbow',
        'right_elbow',
        'left_wrist',
        'right_wrist',
        'left_pinky',
        'right_pinky',
        'left_index',
        'right_index',
        'left_thumb',
        'right_thumb',
        'left_hip',
        'right_hip',
        'left_knee',
        'right_knee',
        'left_ankle',
        'right_ankle',
        'left_heel',
        'right_heel',
        'left_foot_index',
        'right_foot_index',
      ].map((n, i) => [String(i), n]),
    ),
    rig: {
      root: 'Hips',
      bones: BONES.map((b) => ({
        name: b.name,
        humanoid: b.humanoid,
        parent: b.parent,
        pos: b.pos,
        mpFrom: b.mpFrom,
        mpTo: b.mpTo,
        restDir: b.restDir,
      })),
    },
    muscleBundles: MUSCLES.map(([bundleId, groupId, layer, joints, region]) => ({
      bundleId,
      mesh: `muscle_${bundleId}`,
      layer,
      groupId,
      joints,
      region,
    })),
    equipment: {
      Barbell: ['equip_barbell', 'equip_plate_450'],
      Dumbbell: ['equip_dumbbell'],
      Bench: ['equip_bench_pad', 'equip_incline_bench'],
      CableStack: ['equip_cable_stack'],
      PlyoPlatform: ['equip_plyo_platform'],
    },
    budget: { maxModelBytes: 35 * 1024 * 1024, maxRuntimeMemMB: 400 },
  };

  return { glb: g.toGlb(), manifest };
}

// ── Загрузчик MIT gym3d оборудования из public/biomechanics/talktofit/equipment/ ──
function loadGym3dPrims(
  name,
  { rotateZNeg90 = false, offset = [0, 0, 0], simplifyFactor = 1.0, steelTex, rubberTex, glb },
) {
  const dir = join(root, 'public/biomechanics/talktofit/equipment');
  const metaPath = join(dir, `${name}.json`);
  const binPath = join(dir, `${name}.bin`);
  if (!existsSync(metaPath) || !existsSync(binPath)) {
    throw new Error(`gym3d asset missing: ${name}`);
  }
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  const bin = readFileSync(binPath);
  const [pOff, pLen] = meta.layout.positions;
  const [nOff, nLen] = meta.layout.normals;
  const [iOff, iLen] = meta.layout.indices;
  const rawPos = new Float32Array(bin.buffer.slice(bin.byteOffset + pOff, bin.byteOffset + pOff + pLen));
  const rawNrm = new Float32Array(bin.buffer.slice(bin.byteOffset + nOff, bin.byteOffset + nOff + nLen));
  const rawIdx =
    iLen / meta.counts.reduce((a, b) => a + b, 0) === 4
      ? new Uint32Array(bin.buffer.slice(bin.byteOffset + iOff, bin.byteOffset + iOff + iLen))
      : new Uint16Array(bin.buffer.slice(bin.byteOffset + iOff, bin.byteOffset + iOff + iLen));

  if (rotateZNeg90) {
    for (let i = 0; i < rawPos.length; i += 3) {
      const x = rawPos[i];
      const y = rawPos[i + 1];
      rawPos[i] = y;
      rawPos[i + 1] = -x;
      const nx = rawNrm[i];
      const ny = rawNrm[i + 1];
      rawNrm[i] = ny;
      rawNrm[i + 1] = -nx;
    }
  }

  if (offset[0] !== 0 || offset[1] !== 0 || offset[2] !== 0) {
    for (let i = 0; i < rawPos.length; i += 3) {
      rawPos[i] += offset[0];
      rawPos[i + 1] += offset[1];
      rawPos[i + 2] += offset[2];
    }
  }

  const prims = [];
  let cursor = 0;
  meta.counts.forEach((cnt, idx) => {
    const colorInt = meta.colors[idx] ?? 0x2b3036;
    const r = ((colorInt >> 16) & 255) / 255;
    const gCol = ((colorInt >> 8) & 255) / 255;
    const b = (colorInt & 255) / 255;
    const lum = 0.2126 * r + 0.7152 * gCol + 0.0722 * b;
    let mat;
    if (lum > 0.7) {
      // Хром / шлифованная сталь.
      mat = glb.addMaterial(`${name}_steel_${idx}`, [r, gCol, b], 0.22, 0.9, {
        normalTexture: steelTex,
        normalScale: 0.35,
        doubleSided: false,
      });
    } else if (lum < 0.24) {
      // Матовая резина / порошковая сталь.
      mat = glb.addMaterial(`${name}_matte_${idx}`, [r, gCol, b], 0.62, 0.08, {
        normalTexture: rubberTex,
        normalScale: 0.4,
        doubleSided: false,
      });
    } else {
      // Сатиновый графитовый металл.
      mat = glb.addMaterial(`${name}_gunmetal_${idx}`, [r, gCol, b], 0.36, 0.65, {
        normalTexture: steelTex,
        normalScale: 0.3,
        doubleSided: false,
      });
    }

    const slice = new Uint32Array(cnt);
    for (let i = 0; i < cnt; i++) slice[i] = rawIdx[cursor + i];
    cursor += cnt;
    // Исправляем инвертированный обход треугольников по согласованию с исходными нормалями
    // (в ряде set-* мешей TalkToFit часть зеркальных/фасочных граней имеет обратный порядок вершин).
    for (let i = 0; i < slice.length; i += 3) {
      const ia = slice[i] * 3;
      const ib = slice[i + 1] * 3;
      const ic = slice[i + 2] * 3;
      const e1x = rawPos[ib] - rawPos[ia];
      const e1y = rawPos[ib + 1] - rawPos[ia + 1];
      const e1z = rawPos[ib + 2] - rawPos[ia + 2];
      const e2x = rawPos[ic] - rawPos[ia];
      const e2y = rawPos[ic + 1] - rawPos[ia + 1];
      const e2z = rawPos[ic + 2] - rawPos[ia + 2];
      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;
      const nx = rawNrm[ia] + rawNrm[ib] + rawNrm[ic];
      const ny = rawNrm[ia + 1] + rawNrm[ib + 1] + rawNrm[ic + 1];
      const nz = rawNrm[ia + 2] + rawNrm[ib + 2] + rawNrm[ic + 2];
      if (cx * nx + cy * ny + cz * nz < 0) {
        const tmp = slice[i + 1];
        slice[i + 1] = slice[i + 2];
        slice[i + 2] = tmp;
      }
    }
    const compacted = compactMesh(rawPos, rawNrm, null, null, slice);
    let finalGeo = compacted;
    const triCount = compacted.indices.length / 3;
    if (simplifyFactor < 0.99 && triCount > 600) {
      finalGeo = simplifyStaticGeo(
        compacted.positions,
        compacted.indices,
        Math.max(400, Math.round(triCount * simplifyFactor)),
        0.008,
      );
    }
    prims.push({
      positions: finalGeo.positions,
      normals: finalGeo.normals ?? recomputeSmoothNormals(finalGeo.positions, finalGeo.indices),
      indices: finalGeo.indices,
      material: mat,
      uvScale: 3.5,
    });
  });
  return prims;
}

// ── Построение equipment_atlas.glb (MIT gym3d + калиброванный диск + плинт) ──
function buildEquipmentGlb() {
  const g = new GlbBuilder('EquipmentScene');
  g.json.scenes[0].nodes.push(0);
  g.json.nodes.push({ name: 'EquipmentAtlas', children: [] });

  const steelTex = g.addTexturePng('steel_brushed_normal', brushedSteelNormalPng());
  const rubberTex = g.addTexturePng('rubber_grip_normal', rubberNormalPng());
  const leatherTex = g.addTexturePng('upholstery_leather_normal', leatherNormalPng());
  const concreteTex = g.addTexturePng('pitted_concrete_normal', concreteNormalPng());

  const addNode = (name, meshIdx) => {
    const nodeIdx = g.json.nodes.length;
    g.json.nodes.push({ name, mesh: meshIdx });
    g.json.nodes[0].children.push(nodeIdx);
  };

  // Олимпийская штанга (повёрнута вдоль Y, чтобы Biomechanics3DView rotation.z=PI/2 поставил её по X).
  addNode(
    'equip_barbell',
    g.addStaticMultiPrimMesh(
      'equip_barbell',
      loadGym3dPrims('bar-heavy', { rotateZNeg90: true, simplifyFactor: 0.78, steelTex, rubberTex, glb: g }),
    ),
  );

  // Калиброванный 450 мм олимпийский блин с утопленной ступицей и стальной втулкой.
  {
    const rubberMat = g.addMaterial('plate_rubber', [0.16, 0.17, 0.2], 0.56, 0.08, {
      normalTexture: rubberTex,
      normalScale: 0.45,
      doubleSided: true,
    });
    const bushMat = g.addMaterial('plate_bushing', [0.76, 0.79, 0.82], 0.24, 0.88, {
      normalTexture: steelTex,
      normalScale: 0.3,
      doubleSided: true,
    });
    const lipProfile = [
      [0.026, -0.013],
      [0.075, -0.013],
      [0.08, -0.018],
      [0.165, -0.018],
      [0.172, -0.027],
      [0.22, -0.027],
      [0.225, -0.022],
      [0.225, 0.022],
      [0.22, 0.027],
      [0.172, 0.027],
      [0.165, 0.018],
      [0.08, 0.018],
      [0.075, 0.013],
      [0.026, 0.013],
    ];
    const plateMain = createLatheMesh(lipProfile, 36, 'y');
    const bushing = createLatheMesh(
      [
        [0.025, -0.026],
        [0.044, -0.026],
        [0.044, 0.026],
        [0.025, 0.026],
      ],
      28,
      'y',
    );
    addNode(
      'equip_plate_450',
      g.addStaticMultiPrimMesh('equip_plate_450', [
        { ...plateMain, material: rubberMat, uvScale: 4.0 },
        { ...bushing, material: bushMat, uvScale: 6.0 },
      ]),
    );
  }

  // Гантель (хромированная ручка + литые обрезиненные головы).
  addNode(
    'equip_dumbbell',
    g.addStaticMultiPrimMesh(
      'equip_dumbbell',
      loadGym3dPrims('dumbbell', { simplifyFactor: 1.0, steelTex, rubberTex, glb: g }),
    ),
  );

  // Олимпийская горизонтальная скамья (опоры на y = 0).
  addNode(
    'equip_bench_pad',
    g.addStaticMultiPrimMesh(
      'equip_bench_pad',
      loadGym3dPrims('gym-olympic-flat-bench', { simplifyFactor: 0.65, steelTex, rubberTex, glb: g }),
    ),
  );

  // Блочная рама (опоры на y = 0).
  addNode(
    'equip_cable_stack',
    g.addStaticMultiPrimMesh(
      'equip_cable_stack',
      loadGym3dPrims('gym-cable-column', { simplifyFactor: 0.48, steelTex, rubberTex, glb: g }),
    ),
  );

  // Олимпийская наклонная скамья.
  addNode(
    'equip_incline_bench',
    g.addStaticMultiPrimMesh(
      'equip_incline_bench',
      loadGym3dPrims('gym-olympic-incline-bench', { simplifyFactor: 0.56, steelTex, rubberTex, glb: g }),
    ),
  );

  // Соревновательная плиометрическая платформа (единичный размер 1×1×1 м, основание на y = 0).
  {
    const frameMat = g.addMaterial('plyo_frame', [0.11, 0.14, 0.2], 0.68, 0.15, {
      normalTexture: rubberTex,
      normalScale: 0.35,
      doubleSided: false,
    });
    const padMat = g.addMaterial('plyo_top_pad', [0.06, 0.08, 0.12], 0.82, 0.02, {
      normalTexture: rubberTex,
      normalScale: 0.6,
      doubleSided: false,
    });
    const trimMat = g.addMaterial('plyo_trim', [0.22, 0.74, 0.97], 0.32, 0.4, {
      normalTexture: steelTex,
      normalScale: 0.2,
      emissiveFactor: [0.05, 0.18, 0.28],
      doubleSided: false,
    });
    const body = createBeveledRectMesh(0.96, 0.92, 0.96, 0.025, [0, 0.48, 0], 2);
    const feet = mergeStaticParts([
      createBeveledRectMesh(0.18, 0.03, 0.18, 0.008, [-0.36, 0.015, -0.36], 1),
      createBeveledRectMesh(0.18, 0.03, 0.18, 0.008, [0.36, 0.015, -0.36], 1),
      createBeveledRectMesh(0.18, 0.03, 0.18, 0.008, [-0.36, 0.015, 0.36], 1),
      createBeveledRectMesh(0.18, 0.03, 0.18, 0.008, [0.36, 0.015, 0.36], 1),
    ]);
    const topDeck = createBeveledRectMesh(0.99, 0.06, 0.99, 0.015, [0, 0.97, 0], 2);
    const trimBand = createBeveledRectMesh(1.0, 0.022, 1.0, 0.006, [0, 0.93, 0], 1);
    addNode(
      'equip_plyo_platform',
      g.addStaticMultiPrimMesh('equip_plyo_platform', [
        { ...mergeStaticParts([body, feet]), material: frameMat, uvScale: 2.5 },
        { ...topDeck, material: padMat, uvScale: 5.0 },
        { ...trimBand, material: trimMat, uvScale: 3.0 },
      ]),
    );
  }

  // Тренажёр вертикальной тяги (MIT gym3d: рама + встроенный стек + рукоять тяги, сиденье по X = 0, лицом +Z).
  addNode(
    'equip_lat_pulldown',
    g.addStaticMultiPrimMesh('equip_lat_pulldown', [
      ...loadGym3dPrims('gym-lat-pulldown', {
        offset: [0, 0, 0.1],
        simplifyFactor: 0.42,
        steelTex,
        rubberTex,
        glb: g,
      }),
      ...loadGym3dPrims('gym-lat-pulldown-2', {
        offset: [0, 0, 0.1],
        simplifyFactor: 0.72,
        steelTex,
        rubberTex,
        glb: g,
      }),
    ]),
  );

  // Тренажёр разгибания ног сидя (MIT gym3d: рама + валик голени, сиденье по X = 0, лицом +Z).
  addNode(
    'equip_leg_extension',
    g.addStaticMultiPrimMesh('equip_leg_extension', [
      ...loadGym3dPrims('gym-leg-extension', {
        offset: [-0.26, 0, -0.18],
        simplifyFactor: 0.42,
        steelTex,
        rubberTex,
        glb: g,
      }),
      ...loadGym3dPrims('gym-leg-extension-2', {
        offset: [-0.26, 0, -0.18],
        simplifyFactor: 0.56,
        steelTex,
        rubberTex,
        glb: g,
      }),
    ]),
  );

  // Тренажёр сгибания ног сидя (MIT gym3d: рама + валик голени, сиденье по X = 0, лицом +Z).
  addNode(
    'equip_seated_leg_curl',
    g.addStaticMultiPrimMesh('equip_seated_leg_curl', [
      ...loadGym3dPrims('gym-seated-leg-curl', {
        offset: [-0.27, 0, -0.09],
        simplifyFactor: 0.42,
        steelTex,
        rubberTex,
        glb: g,
      }),
      ...loadGym3dPrims('gym-seated-leg-curl-2', {
        offset: [-0.27, 0, -0.09],
        simplifyFactor: 0.56,
        steelTex,
        rubberTex,
        glb: g,
      }),
    ]),
  );

  // Тренажёр сгибания ног лёжа (MIT gym3d: рама + валик голени, скамья по X = 0, голова к -Z, стопы к +Z).
  addNode(
    'equip_lying_leg_curl',
    g.addStaticMultiPrimMesh('equip_lying_leg_curl', [
      ...loadGym3dPrims('gym-lying-leg-curl', {
        offset: [-0.22, 0, 0.08],
        simplifyFactor: 0.42,
        steelTex,
        rubberTex,
        glb: g,
      }),
      ...loadGym3dPrims('gym-lying-leg-curl-2', {
        offset: [-0.22, 0, 0.08],
        simplifyFactor: 0.56,
        steelTex,
        rubberTex,
        glb: g,
      }),
    ]),
  );

  // Турник / рама для подтягиваний (MIT gym3d set-f331f18d1313 + резиновые опорные башмаки и хватные накладки).
  {
    const gripMat = g.addMaterial('pullup_grip_rubber', [0.09, 0.1, 0.13], 0.78, 0.05, {
      normalTexture: rubberTex,
      normalScale: 0.65,
      doubleSided: false,
    });
    const footCaps = mergeStaticParts([
      createBeveledRectMesh(0.11, 0.026, 0.14, 0.008, [-0.82, 0.013, -0.45], 2),
      createBeveledRectMesh(0.11, 0.026, 0.14, 0.008, [-0.82, 0.013, 0.45], 2),
      createBeveledRectMesh(0.11, 0.026, 0.14, 0.008, [0.82, 0.013, -0.45], 2),
      createBeveledRectMesh(0.11, 0.026, 0.14, 0.008, [0.82, 0.013, 0.45], 2),
    ]);
    const gripSleeves = mergeStaticParts([
      createTubeBetween([-0.54, 2.3, 0], [-0.2, 2.3, 0], 0.019, 18),
      createTubeBetween([0.2, 2.3, 0], [0.54, 2.3, 0], 0.019, 18),
    ]);
    addNode(
      'equip_pullup_rig',
      g.addStaticMultiPrimMesh('equip_pullup_rig', [
        ...loadGym3dPrims('set-f331f18d1313', { simplifyFactor: 1.0, steelTex, rubberTex, glb: g }),
        { ...mergeStaticParts([footCaps, gripSleeves]), material: gripMat, uvScale: 5.0 },
      ]),
    );
  }

  // Брусья для отжиманий (MIT gym3d set-bbde0495e11c + опорные башмаки и накладки рукоятей).
  {
    const gripMat = g.addMaterial('dip_grip_rubber', [0.09, 0.1, 0.13], 0.78, 0.05, {
      normalTexture: rubberTex,
      normalScale: 0.65,
      doubleSided: false,
    });
    const footCaps = mergeStaticParts([
      createBeveledRectMesh(0.085, 0.024, 0.12, 0.007, [-0.305, 0.012, -0.22], 2),
      createBeveledRectMesh(0.085, 0.024, 0.12, 0.007, [0.305, 0.012, -0.22], 2),
      createBeveledRectMesh(0.085, 0.024, 0.12, 0.007, [-0.305, 0.012, 0.63], 2),
      createBeveledRectMesh(0.085, 0.024, 0.12, 0.007, [0.305, 0.012, 0.63], 2),
    ]);
    const handleSleeves = mergeStaticParts([
      createTubeBetween([-0.298, 1.2, -0.08], [-0.298, 1.2, 0.44], 0.023, 18),
      createTubeBetween([0.298, 1.2, -0.08], [0.298, 1.2, 0.44], 0.023, 18),
    ]);
    addNode(
      'equip_dip_station',
      g.addStaticMultiPrimMesh('equip_dip_station', [
        ...loadGym3dPrims('set-bbde0495e11c', { simplifyFactor: 1.0, steelTex, rubberTex, glb: g }),
        { ...mergeStaticParts([footCaps, handleSleeves]), material: gripMat, uvScale: 5.0 },
      ]),
    );
  }

  // Плинты для тяги с блоков (пара фанерных тумб под блины штанги при x = ±0.68 м, высота 0.20 м).
  {
    const plyWoodMat = g.addMaterial('pull_block_hardwood', [0.64, 0.47, 0.3], 0.66, 0.02, {
      normalTexture: rubberTex,
      normalScale: 0.28,
      doubleSided: false,
    });
    const topRubberMat = g.addMaterial('pull_block_rubber_deck', [0.09, 0.1, 0.13], 0.84, 0.04, {
      normalTexture: rubberTex,
      normalScale: 0.62,
      doubleSided: false,
    });
    const rimSteelMat = g.addMaterial('pull_block_collar_steel', [0.58, 0.62, 0.68], 0.34, 0.78, {
      normalTexture: steelTex,
      normalScale: 0.32,
      doubleSided: false,
    });
    const woodParts = [];
    const topParts = [];
    const steelParts = [];
    for (const sx of [-1, 1]) {
      const cx = sx * 0.68;
      woodParts.push(createBeveledRectMesh(0.42, 0.172, 0.56, 0.014, [cx, 0.086, 0], 2));
      topParts.push(createBeveledRectMesh(0.43, 0.028, 0.57, 0.008, [cx, 0.186, 0], 2));
      // Боковые упоры для блина, чтобы гриф не скатывался.
      topParts.push(createBeveledRectMesh(0.42, 0.024, 0.045, 0.008, [cx, 0.21, -0.255], 1));
      topParts.push(createBeveledRectMesh(0.42, 0.024, 0.045, 0.008, [cx, 0.21, 0.255], 1));
      // Стальные уголки и скобы-ручки.
      steelParts.push(createBeveledRectMesh(0.44, 0.014, 0.58, 0.004, [cx, 0.17, 0], 1));
      steelParts.push(createTubeBetween([cx + sx * 0.215, 0.09, -0.09], [cx + sx * 0.215, 0.09, 0.09], 0.01, 12));
    }
    addNode(
      'equip_pull_blocks',
      g.addStaticMultiPrimMesh('equip_pull_blocks', [
        { ...mergeStaticParts(woodParts), material: plyWoodMat, uvScale: 2.8 },
        { ...mergeStaticParts(topParts), material: topRubberMat, uvScale: 4.5 },
        { ...mergeStaticParts(steelParts), material: rimSteelMat, uvScale: 4.0 },
      ]),
    );
  }

  // Брусок / накладка для жима с доски (board press pad, низ на y = 0, верх на y = 0.095 м).
  {
    const hardwoodMat = g.addMaterial('board_press_hardwood', [0.68, 0.5, 0.32], 0.62, 0.02, {
      normalTexture: rubberTex,
      normalScale: 0.24,
      doubleSided: false,
    });
    const foamMat = g.addMaterial('board_press_foam', [0.12, 0.15, 0.22], 0.78, 0.04, {
      normalTexture: rubberTex,
      normalScale: 0.55,
      doubleSided: false,
    });
    const strapMat = g.addMaterial('board_press_strap', [0.76, 0.24, 0.2], 0.68, 0.06, {
      normalTexture: rubberTex,
      normalScale: 0.4,
      doubleSided: false,
    });
    const baseDeck = createBeveledRectMesh(0.44, 0.04, 0.19, 0.012, [0, 0.02, 0], 3);
    const upperDeck = createBeveledRectMesh(0.42, 0.032, 0.175, 0.01, [0, 0.079, 0], 2);
    const foamCore = createBeveledRectMesh(0.43, 0.027, 0.184, 0.008, [0, 0.052, 0], 2);
    const straps = mergeStaticParts([
      createBeveledRectMesh(0.038, 0.096, 0.198, 0.006, [-0.14, 0.048, 0], 1),
      createBeveledRectMesh(0.038, 0.096, 0.198, 0.006, [0.14, 0.048, 0], 1),
    ]);
    addNode(
      'equip_board_press_pad',
      g.addStaticMultiPrimMesh('equip_board_press_pad', [
        { ...mergeStaticParts([baseDeck, upperDeck]), material: hardwoodMat, uvScale: 3.5 },
        { ...foamCore, material: foamMat, uvScale: 5.0 },
        { ...straps, material: strapMat, uvScale: 4.5 },
      ]),
    );
  }

  // Платформа для тяги с дефицита (MIT gym3d set-80fe917c8cc7, высота 0.07 м).
  addNode(
    'equip_deficit_platform',
    g.addStaticMultiPrimMesh(
      'equip_deficit_platform',
      loadGym3dPrims('set-80fe917c8cc7', { simplifyFactor: 1.0, steelTex, rubberTex, glb: g }),
    ),
  );

  // Опорная тумба для болгарских сплит-приседаний (MIT gym3d set-f3863c4833b2, верх 0.427 м).
  addNode(
    'equip_split_squat_stand',
    g.addStaticMultiPrimMesh(
      'equip_split_squat_stand',
      loadGym3dPrims('set-f3863c4833b2', { simplifyFactor: 1.0, steelTex, rubberTex, glb: g }),
    ),
  );

  // Общие PBR-материалы для 11 новых силовых / ББ / ТА / стронгмен / арм-тренажёров.
  const matGraphite = g.addMaterial('apparatus_frame_graphite', [0.14, 0.16, 0.21], 0.42, 0.68, {
    normalTexture: steelTex,
    normalScale: 0.34,
    doubleSided: false,
  });
  const matChrome = g.addMaterial('apparatus_chrome_steel', [0.82, 0.85, 0.89], 0.2, 0.92, {
    normalTexture: steelTex,
    normalScale: 0.28,
    doubleSided: false,
  });
  const matLeather = g.addMaterial('apparatus_pad_leather', [0.1, 0.12, 0.16], 0.64, 0.04, {
    normalTexture: leatherTex,
    normalScale: 0.52,
    doubleSided: false,
  });
  const matRubber = g.addMaterial('apparatus_matte_rubber', [0.08, 0.09, 0.11], 0.8, 0.05, {
    normalTexture: rubberTex,
    normalScale: 0.58,
    doubleSided: false,
  });
  const matAccent = g.addMaterial('apparatus_accent_cyan', [0.18, 0.68, 0.92], 0.34, 0.42, {
    normalTexture: steelTex,
    normalScale: 0.22,
    emissiveFactor: [0.03, 0.12, 0.18],
    doubleSided: false,
  });
  const matCastIron = g.addMaterial('apparatus_cast_iron', [0.12, 0.13, 0.16], 0.54, 0.72, {
    normalTexture: rubberTex,
    normalScale: 0.36,
    doubleSided: false,
  });
  const matConcrete = g.addMaterial('atlas_stone_concrete', [0.56, 0.55, 0.52], 0.88, 0.02, {
    normalTexture: concreteTex,
    normalScale: 0.75,
    doubleSided: false,
  });

  // 18. Жим ногами под 45° (equip_leg_press: опора y = 0, сиденье X = 0, лицом +Z, каретка под 45°).
  {
    const frame = [
      createBeveledRectMesh(0.08, 0.08, 1.92, 0.012, [-0.52, 0.06, 0.04], 2),
      createBeveledRectMesh(0.08, 0.08, 1.92, 0.012, [0.52, 0.06, 0.04], 2),
      createBeveledRectMesh(1.12, 0.08, 0.1, 0.012, [0, 0.06, -0.88], 2),
      createBeveledRectMesh(1.12, 0.08, 0.1, 0.012, [0, 0.06, 0.96], 2),
      // Опорные стойки под направляющие.
      createTubeBetween([-0.5, 0.08, 0.92], [-0.46, 1.54, 0.92], 0.038, 14),
      createTubeBetween([0.5, 0.08, 0.92], [0.46, 1.54, 0.92], 0.038, 14),
      createTubeBetween([-0.5, 0.08, -0.34], [-0.46, 0.44, -0.18], 0.034, 14),
      createTubeBetween([0.5, 0.08, -0.34], [0.46, 0.44, -0.18], 0.034, 14),
      // Поддержка спинки и сиденья.
      createBeveledRectMesh(0.36, 0.06, 0.88, 0.01, [0, 0.28, -0.44], 2),
      createTubeBetween([0, 0.08, -0.8], [0, 0.68, -0.76], 0.036, 14),
      // Металлическая рама каретки.
      rotateGeoX(createBeveledRectMesh(0.76, 0.06, 0.58, 0.012, [0, 1.08, 0.62], 2), Math.PI * 0.25, [0, 1.08, 0.62]),
    ];
    const chrome = [
      // Две 45° направляющие.
      createTubeBetween([-0.34, 0.34, -0.14], [-0.34, 1.56, 1.08], 0.024, 16),
      createTubeBetween([0.34, 0.34, -0.14], [0.34, 1.56, 1.08], 0.024, 16),
      createTubeBetween([-0.46, 1.54, 0.96], [0.46, 1.54, 0.96], 0.022, 14),
      // Втулки для блинов на каретке.
      createTubeBetween([-0.68, 1.06, 0.66], [-0.34, 1.06, 0.66], 0.025, 16),
      createTubeBetween([0.34, 1.06, 0.66], [0.68, 1.06, 0.66], 0.025, 16),
      // Боковые рукояти у сиденья.
      createTubeBetween([-0.34, 0.42, -0.18], [-0.34, 0.48, 0.16], 0.016, 12),
      createTubeBetween([0.34, 0.42, -0.18], [0.34, 0.48, 0.16], 0.016, 12),
    ];
    const leather = [
      // Спинка (наклон ~38° от горизонтали) + сиденье + подголовник.
      rotateGeoX(createBeveledRectMesh(0.42, 0.075, 0.72, 0.018, [0, 0.56, -0.46], 3), -0.66, [0, 0.56, -0.46]),
      createBeveledRectMesh(0.42, 0.075, 0.34, 0.018, [0, 0.35, 0.02], 3),
    ];
    const rubber = [
      // Опорные башмаки + рифлёная платформа под стопы + пара блинов на втулках.
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [-0.52, 0.012, -0.88], 1),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [0.52, 0.012, -0.88], 1),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [-0.52, 0.012, 0.96], 1),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [0.52, 0.012, 0.96], 1),
      rotateGeoX(createBeveledRectMesh(0.7, 0.024, 0.52, 0.008, [0, 1.055, 0.595], 2), Math.PI * 0.25, [0, 1.08, 0.62]),
      createLatheMesh(
        [
          [0.026, -0.024],
          [0.195, -0.024],
          [0.2, -0.018],
          [0.2, 0.018],
          [0.195, 0.024],
          [0.026, 0.024],
        ],
        28,
        'x',
        [-0.5, 1.06, 0.66],
      ),
      createLatheMesh(
        [
          [0.026, -0.024],
          [0.195, -0.024],
          [0.2, -0.018],
          [0.2, 0.018],
          [0.195, 0.024],
          [0.026, 0.024],
        ],
        28,
        'x',
        [0.5, 1.06, 0.66],
      ),
    ];
    addNode(
      'equip_leg_press',
      g.addStaticMultiPrimMesh('equip_leg_press', [
        { ...mergeStaticParts(frame), material: matGraphite, uvScale: 2.4 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 4.5 },
        { ...mergeStaticParts(leather), material: matLeather, uvScale: 4.0 },
        { ...mergeStaticParts(rubber), material: matRubber, uvScale: 4.0 },
      ]),
    );
  }

  // 19. Гакк-присед / наклонная силовая рама (equip_smith_hack: y = 0, лицом +Z, наклонная платформа и плечевые подушки).
  {
    const frame = [
      createBeveledRectMesh(0.08, 0.08, 1.66, 0.012, [-0.56, 0.06, -0.04], 2),
      createBeveledRectMesh(0.08, 0.08, 1.66, 0.012, [0.56, 0.06, -0.04], 2),
      createBeveledRectMesh(1.2, 0.08, 0.1, 0.012, [0, 0.06, -0.82], 2),
      createBeveledRectMesh(1.2, 0.08, 0.1, 0.012, [0, 0.06, 0.74], 2),
      // Задние опорные стойки + верхняя перемычка.
      createTubeBetween([-0.54, 0.08, -0.78], [-0.46, 2.02, 0.34], 0.036, 14),
      createTubeBetween([0.54, 0.08, -0.78], [0.46, 2.02, 0.34], 0.036, 14),
      createTubeBetween([-0.54, 0.08, 0.34], [-0.46, 2.02, 0.34], 0.032, 14),
      createTubeBetween([0.54, 0.08, 0.34], [0.46, 2.02, 0.34], 0.032, 14),
      createBeveledRectMesh(1.04, 0.08, 0.09, 0.012, [0, 2.04, 0.34], 2),
      // Каретка спины.
      rotateGeoX(createBeveledRectMesh(0.56, 0.84, 0.06, 0.01, [0, 1.04, -0.22], 2), -0.48, [0, 1.04, -0.22]),
    ];
    const chrome = [
      // Две направляющие штанги.
      createTubeBetween([-0.38, 0.14, -0.68], [-0.38, 2.0, 0.28], 0.024, 16),
      createTubeBetween([0.38, 0.14, -0.68], [0.38, 2.0, 0.28], 0.024, 16),
      // Втулки под диски.
      createTubeBetween([-0.74, 0.92, -0.28], [-0.4, 0.92, -0.28], 0.025, 16),
      createTubeBetween([0.4, 0.92, -0.28], [0.74, 0.92, -0.28], 0.025, 16),
      // Ручки фиксации и упора.
      createTubeBetween([-0.3, 1.38, -0.02], [-0.3, 1.38, 0.22], 0.016, 12),
      createTubeBetween([0.3, 1.38, -0.02], [0.3, 1.38, 0.22], 0.016, 12),
    ];
    const leather = [
      // Спинка каретки + два плечевых валика.
      rotateGeoX(createBeveledRectMesh(0.42, 0.78, 0.075, 0.018, [0, 1.08, -0.16], 3), -0.48, [0, 1.08, -0.16]),
      createBeveledRectMesh(0.11, 0.095, 0.26, 0.024, [-0.16, 1.44, 0.04], 3),
      createBeveledRectMesh(0.11, 0.095, 0.26, 0.024, [0.16, 1.44, 0.04], 3),
    ];
    const rubber = [
      // Наклонная платформа для стоп + башмаки.
      rotateGeoX(createBeveledRectMesh(0.76, 0.05, 0.54, 0.012, [0, 0.2, 0.44], 2), 0.36, [0, 0.2, 0.44]),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [-0.56, 0.012, -0.82], 1),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [0.56, 0.012, -0.82], 1),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [-0.56, 0.012, 0.74], 1),
      createBeveledRectMesh(0.12, 0.024, 0.14, 0.006, [0.56, 0.012, 0.74], 1),
    ];
    addNode(
      'equip_smith_hack',
      g.addStaticMultiPrimMesh('equip_smith_hack', [
        { ...mergeStaticParts(frame), material: matGraphite, uvScale: 2.4 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 4.5 },
        { ...mergeStaticParts(leather), material: matLeather, uvScale: 4.0 },
        { ...mergeStaticParts(rubber), material: matRubber, uvScale: 4.0 },
      ]),
    );
  }

  // 20. Скамья Скотта (equip_preacher_bench: y = 0, сиденье X = 0, пюпитр 45° впереди на +Z).
  {
    const frame = [
      createBeveledRectMesh(0.78, 0.06, 0.08, 0.01, [0, 0.05, -0.44], 2),
      createBeveledRectMesh(0.78, 0.06, 0.08, 0.01, [0, 0.05, 0.44], 2),
      createBeveledRectMesh(0.08, 0.06, 0.92, 0.01, [0, 0.05, 0], 2),
      // Стойка сиденья и стойка пюпитра.
      createTubeBetween([0, 0.08, -0.26], [0, 0.46, -0.26], 0.036, 14),
      createTubeBetween([-0.24, 0.08, 0.24], [-0.24, 0.88, 0.18], 0.03, 14),
      createTubeBetween([0.24, 0.08, 0.24], [0.24, 0.88, 0.18], 0.03, 14),
      createTubeBetween([-0.24, 0.4, 0.21], [0.24, 0.4, 0.21], 0.022, 12),
    ];
    const chrome = [
      // Крюки под штангу/EZ-гриф + упор для стоп.
      createSweepTube(
        [
          [-0.25, 0.64, 0.24],
          [-0.25, 0.64, 0.42],
          [-0.25, 0.72, 0.45],
        ],
        0.016,
        12,
      ),
      createSweepTube(
        [
          [0.25, 0.64, 0.24],
          [0.25, 0.64, 0.42],
          [0.25, 0.72, 0.45],
        ],
        0.016,
        12,
      ),
      createTubeBetween([-0.34, 0.14, 0.36], [0.34, 0.14, 0.36], 0.018, 12),
    ];
    const leather = [
      createBeveledRectMesh(0.36, 0.07, 0.28, 0.018, [0, 0.49, -0.26], 3),
      rotateGeoX(createBeveledRectMesh(0.62, 0.075, 0.38, 0.022, [0, 0.9, 0.2], 3), 0.78, [0, 0.9, 0.2]),
    ];
    const rubber = [
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [-0.36, 0.011, -0.44], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [0.36, 0.011, -0.44], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [-0.36, 0.011, 0.44], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [0.36, 0.011, 0.44], 1),
    ];
    addNode(
      'equip_preacher_bench',
      g.addStaticMultiPrimMesh('equip_preacher_bench', [
        { ...mergeStaticParts(frame), material: matGraphite, uvScale: 2.8 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 5.0 },
        { ...mergeStaticParts(leather), material: matLeather, uvScale: 4.2 },
        { ...mergeStaticParts(rubber), material: matRubber, uvScale: 4.0 },
      ]),
    );
  }

  // 21. Изогнутый EZ-гриф (equip_ez_bar: центр [0,0,0], ось X [-0.62..0.62], с компактными 10 кг дисками).
  {
    const ezPts = [
      [-0.42, 0, 0],
      [-0.34, 0, 0],
      [-0.25, 0, 0.044],
      [-0.14, 0, 0.044],
      [-0.06, 0, -0.026],
      [0.06, 0, -0.026],
      [0.14, 0, 0.044],
      [0.25, 0, 0.044],
      [0.34, 0, 0],
      [0.42, 0, 0],
    ];
    const shaft = createSweepTube(ezPts, 0.0145, 16, true);
    const sleeveL = createLatheMesh(
      [
        [0.015, -0.42],
        [0.036, -0.42],
        [0.036, -0.445],
        [0.025, -0.445],
        [0.025, -0.62],
        [0, -0.62],
      ],
      22,
      'x',
    );
    const sleeveR = createLatheMesh(
      [
        [0, 0.62],
        [0.025, 0.62],
        [0.025, 0.445],
        [0.036, 0.445],
        [0.036, 0.42],
        [0.015, 0.42],
      ],
      22,
      'x',
    );
    const discProfile = [
      [0.026, -0.022],
      [0.145, -0.022],
      [0.15, -0.016],
      [0.15, 0.016],
      [0.145, 0.022],
      [0.026, 0.022],
    ];
    const discs = mergeStaticParts([
      createLatheMesh(discProfile, 30, 'x', [-0.48, 0, 0]),
      createLatheMesh(discProfile, 30, 'x', [0.48, 0, 0]),
    ]);
    addNode(
      'equip_ez_bar',
      g.addStaticMultiPrimMesh('equip_ez_bar', [
        { ...mergeStaticParts([shaft, sleeveL, sleeveR]), material: matChrome, uvScale: 6.0 },
        { ...discs, material: matRubber, uvScale: 4.5 },
      ]),
    );
  }

  // 22. Соревновательная гиря (equip_kettlebell: плоское дно y = 0, ручка наверху по X, высота 0.295 м).
  {
    const kbBody = createLatheMesh(
      [
        [0, 0],
        [0.068, 0],
        [0.074, 0.008],
        [0.095, 0.042],
        [0.105, 0.088],
        [0.104, 0.132],
        [0.092, 0.168],
        [0.072, 0.19],
        [0, 0.194],
      ],
      30,
      'y',
    );
    const handlePts = [
      [-0.068, 0.168, 0],
      [-0.082, 0.215, 0],
      [-0.084, 0.262, 0],
      [-0.056, 0.28, 0],
      [0, 0.284, 0],
      [0.056, 0.28, 0],
      [0.084, 0.262, 0],
      [0.082, 0.215, 0],
      [0.068, 0.168, 0],
    ];
    const kbHandle = createSweepTube(handlePts, 0.017, 16, true);
    const kbRing = createLatheMesh(
      [
        [0.074, 0.184],
        [0.08, 0.184],
        [0.08, 0.194],
        [0.074, 0.194],
      ],
      24,
      'y',
    );
    addNode(
      'equip_kettlebell',
      g.addStaticMultiPrimMesh('equip_kettlebell', [
        { ...kbBody, material: matCastIron, uvScale: 4.5 },
        { ...kbHandle, material: matChrome, uvScale: 6.0 },
        { ...kbRing, material: matAccent, uvScale: 5.0 },
      ]),
    );
  }

  // 23. Тренажёр «Баттерфляй / Пек-Дек» (equip_pec_deck: y = 0, сиденье X = 0, лицом +Z, стек сзади -Z).
  {
    const frame = [
      createBeveledRectMesh(0.86, 0.07, 0.09, 0.01, [0, 0.055, -0.66], 2),
      createBeveledRectMesh(0.86, 0.07, 0.09, 0.01, [0, 0.055, 0.42], 2),
      createBeveledRectMesh(0.09, 0.07, 1.12, 0.01, [0, 0.055, -0.12], 2),
      // Вертикальная колонна весового стека.
      createBeveledRectMesh(0.07, 1.94, 0.07, 0.01, [-0.26, 1.02, -0.62], 2),
      createBeveledRectMesh(0.07, 1.94, 0.07, 0.01, [0.26, 1.02, -0.62], 2),
      createBeveledRectMesh(0.62, 0.08, 0.24, 0.012, [0, 1.98, -0.58], 2),
      // Верхняя консоль к оси рычагов.
      createBeveledRectMesh(0.32, 0.08, 0.72, 0.012, [0, 1.96, -0.24], 2),
      // Стойка сиденья и спинки.
      createTubeBetween([0, 0.08, -0.12], [0, 1.24, -0.12], 0.036, 14),
      createTubeBetween([0, 0.08, 0.14], [0, 0.44, 0.14], 0.034, 14),
    ];
    const chrome = [
      // Направляющие стека + два поворотных верхних рычага.
      createTubeBetween([-0.14, 0.12, -0.58], [-0.14, 1.92, -0.58], 0.014, 12),
      createTubeBetween([0.14, 0.12, -0.58], [0.14, 1.92, -0.58], 0.014, 12),
      createSweepTube(
        [
          [-0.12, 1.92, 0.04],
          [-0.56, 1.9, 0.2],
          [-0.56, 1.38, 0.36],
        ],
        0.02,
        14,
      ),
      createSweepTube(
        [
          [0.12, 1.92, 0.04],
          [0.56, 1.9, 0.2],
          [0.56, 1.38, 0.36],
        ],
        0.02,
        14,
      ),
    ];
    const leather = [
      createBeveledRectMesh(0.38, 0.075, 0.36, 0.018, [0, 0.47, 0.14], 3),
      createBeveledRectMesh(0.3, 0.72, 0.075, 0.018, [0, 0.94, -0.06], 3),
    ];
    const rubber = [
      // Весовой стек (блок плит) + вертикальные рукояти.
      createBeveledRectMesh(0.36, 0.76, 0.14, 0.012, [0, 0.56, -0.58], 2),
      createTubeBetween([-0.56, 0.96, 0.36], [-0.56, 1.38, 0.36], 0.024, 14),
      createTubeBetween([0.56, 0.96, 0.36], [0.56, 1.38, 0.36], 0.024, 14),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [-0.38, 0.011, -0.66], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [0.38, 0.011, -0.66], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [-0.38, 0.011, 0.42], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [0.38, 0.011, 0.42], 1),
    ];
    addNode(
      'equip_pec_deck',
      g.addStaticMultiPrimMesh('equip_pec_deck', [
        { ...mergeStaticParts(frame), material: matGraphite, uvScale: 2.5 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 4.5 },
        { ...mergeStaticParts(leather), material: matLeather, uvScale: 4.0 },
        { ...mergeStaticParts(rubber), material: matRubber, uvScale: 4.0 },
      ]),
    );
  }

  // 24. Римский стул / гиперэкстензия 45° (equip_hyperextension: y = 0, лицом +Z, опора стоп на -Z, подушки бёдер на +Z).
  {
    const frame = [
      createBeveledRectMesh(0.76, 0.06, 0.08, 0.01, [0, 0.05, -0.58], 2),
      createBeveledRectMesh(0.76, 0.06, 0.08, 0.01, [0, 0.05, 0.52], 2),
      createBeveledRectMesh(0.08, 0.06, 1.12, 0.01, [0, 0.05, -0.03], 2),
      // Наклонная балка 45° + передняя стойка.
      createTubeBetween([0, 0.08, -0.5], [0, 0.86, 0.28], 0.038, 14),
      createTubeBetween([0, 0.08, 0.46], [0, 0.72, 0.16], 0.032, 14),
      createTubeBetween([-0.24, 0.78, 0.22], [0.24, 0.78, 0.22], 0.022, 12),
    ];
    const chrome = [
      // Боковые рукояти-упоры + ось валиков голени.
      createSweepTube(
        [
          [-0.22, 0.7, 0.16],
          [-0.36, 0.7, 0.16],
          [-0.36, 0.82, 0.26],
        ],
        0.016,
        12,
      ),
      createSweepTube(
        [
          [0.22, 0.7, 0.16],
          [0.36, 0.7, 0.16],
          [0.36, 0.82, 0.26],
        ],
        0.016,
        12,
      ),
      createTubeBetween([-0.26, 0.3, -0.34], [0.26, 0.3, -0.34], 0.016, 12),
    ];
    const leather = [
      // Парные раздельные подушки под бёдра + валики над ахиллом.
      rotateGeoX(createBeveledRectMesh(0.2, 0.08, 0.28, 0.022, [-0.14, 0.86, 0.26], 3), 0.72, [-0.14, 0.86, 0.26]),
      rotateGeoX(createBeveledRectMesh(0.2, 0.08, 0.28, 0.022, [0.14, 0.86, 0.26], 3), 0.72, [0.14, 0.86, 0.26]),
      createLatheMesh(
        [
          [0, -0.11],
          [0.052, -0.11],
          [0.056, -0.09],
          [0.056, 0.09],
          [0.052, 0.11],
          [0, 0.11],
        ],
        20,
        'x',
        [-0.15, 0.3, -0.34],
      ),
      createLatheMesh(
        [
          [0, -0.11],
          [0.052, -0.11],
          [0.056, -0.09],
          [0.056, 0.09],
          [0.052, 0.11],
          [0, 0.11],
        ],
        20,
        'x',
        [0.15, 0.3, -0.34],
      ),
    ];
    const rubber = [
      // Упорная площадка под стопы + опорные башмаки.
      rotateGeoX(createBeveledRectMesh(0.48, 0.04, 0.24, 0.008, [0, 0.18, -0.46], 2), -0.68, [0, 0.18, -0.46]),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [-0.34, 0.011, -0.58], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [0.34, 0.011, -0.58], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [-0.34, 0.011, 0.52], 1),
      createBeveledRectMesh(0.11, 0.022, 0.12, 0.006, [0.34, 0.011, 0.52], 1),
    ];
    addNode(
      'equip_hyperextension',
      g.addStaticMultiPrimMesh('equip_hyperextension', [
        { ...mergeStaticParts(frame), material: matGraphite, uvScale: 2.8 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 4.5 },
        { ...mergeStaticParts(leather), material: matLeather, uvScale: 4.2 },
        { ...mergeStaticParts(rubber), material: matRubber, uvScale: 4.0 },
      ]),
    );
  }

  // 25. Подставка для подъёмов на носки (equip_calf_block: y = 0, верх 0.115 м, ширина 0.62 м, глубина 0.24 м).
  {
    const baseBody = createBeveledRectMesh(0.6, 0.082, 0.23, 0.012, [0, 0.055, 0], 2);
    const feet = mergeStaticParts([
      createBeveledRectMesh(0.12, 0.018, 0.22, 0.005, [-0.23, 0.009, 0], 1),
      createBeveledRectMesh(0.12, 0.018, 0.22, 0.005, [0.23, 0.009, 0], 1),
    ]);
    const deck = createBeveledRectMesh(0.62, 0.024, 0.24, 0.008, [0, 0.103, 0], 2);
    const accent = createBeveledRectMesh(0.61, 0.012, 0.02, 0.004, [0, 0.092, 0.115], 1);
    addNode(
      'equip_calf_block',
      g.addStaticMultiPrimMesh('equip_calf_block', [
        { ...baseBody, material: matGraphite, uvScale: 3.0 },
        { ...mergeStaticParts([feet, deck]), material: matRubber, uvScale: 5.0 },
        { ...accent, material: matAccent, uvScale: 4.0 },
      ]),
    );
  }

  // 26. Снаряд армлифтинга / Rolling Thunder 60 мм (equip_arm_implement: ось вращающейся ручки по X в [0,0,0], пин + 3 калиброванных блина свисают до y = -0.44 м).
  {
    const gripSleeve = createLatheMesh(
      [
        [0.016, -0.078],
        [0.028, -0.078],
        [0.03, -0.072],
        [0.03, 0.072],
        [0.028, 0.078],
        [0.016, 0.078],
      ],
      32,
      'x',
    );
    const gripRings = mergeStaticParts([
      createLatheMesh(
        [
          [0.029, -0.078],
          [0.032, -0.078],
          [0.032, -0.07],
          [0.029, -0.07],
        ],
        28,
        'x',
      ),
      createLatheMesh(
        [
          [0.029, 0.07],
          [0.032, 0.07],
          [0.032, 0.078],
          [0.029, 0.078],
        ],
        28,
        'x',
      ),
    ]);
    const stirrup = createSweepTube(
      [
        [-0.094, 0, 0],
        [-0.1, -0.056, 0],
        [-0.056, -0.104, 0],
        [0, -0.118, 0],
        [0.056, -0.104, 0],
        [0.1, -0.056, 0],
        [0.094, 0, 0],
      ],
      0.01,
      14,
      true,
    );
    const axle = createTubeBetween([-0.102, 0, 0], [0.102, 0, 0], 0.013, 16);
    const carabiner = translateGeo(rotateGeoX(createTorusMesh(0.028, 0.0075, 22, 10), Math.PI * 0.5), 0, -0.15, 0);
    const pinCollar = createLatheMesh(
      [
        [0.025, -0.292],
        [0.044, -0.292],
        [0.044, -0.264],
        [0.025, -0.264],
      ],
      24,
      'y',
    );
    const loadPin = createLatheMesh(
      [
        [0, -0.44],
        [0.086, -0.44],
        [0.086, -0.426],
        [0.025, -0.426],
        [0.025, -0.178],
        [0, -0.178],
      ],
      24,
      'y',
    );
    const plateRims = mergeStaticParts([
      createLatheMesh(
        [
          [0.168, -0.424],
          [0.178, -0.424],
          [0.178, -0.382],
          [0.168, -0.382],
        ],
        32,
        'y',
      ),
      createLatheMesh(
        [
          [0.148, -0.378],
          [0.158, -0.378],
          [0.158, -0.34],
          [0.148, -0.34],
        ],
        32,
        'y',
      ),
      createLatheMesh(
        [
          [0.128, -0.336],
          [0.138, -0.336],
          [0.138, -0.3],
          [0.128, -0.3],
        ],
        32,
        'y',
      ),
    ]);
    const plates = mergeStaticParts([
      createLatheMesh(
        [
          [0.026, -0.424],
          [0.17, -0.424],
          [0.174, -0.418],
          [0.174, -0.388],
          [0.17, -0.382],
          [0.026, -0.382],
        ],
        32,
        'y',
      ),
      createLatheMesh(
        [
          [0.026, -0.378],
          [0.15, -0.378],
          [0.154, -0.372],
          [0.154, -0.346],
          [0.15, -0.34],
          [0.026, -0.34],
        ],
        32,
        'y',
      ),
      createLatheMesh(
        [
          [0.026, -0.336],
          [0.13, -0.336],
          [0.134, -0.33],
          [0.134, -0.306],
          [0.13, -0.3],
          [0.026, -0.3],
        ],
        32,
        'y',
      ),
    ]);
    addNode(
      'equip_arm_implement',
      g.addStaticMultiPrimMesh('equip_arm_implement', [
        { ...gripSleeve, material: matRubber, uvScale: 6.0 },
        {
          ...mergeStaticParts([stirrup, axle, carabiner, pinCollar, loadPin, plateRims]),
          material: matChrome,
          uvScale: 5.5,
        },
        { ...plates, material: matCastIron, uvScale: 4.0 },
        { ...gripRings, material: matAccent, uvScale: 5.0 },
      ]),
    );
  }

  // 27. Бревно стронгмена (equip_strongman_log: центр [0,0,0], ось X [-0.96..0.96], Ø 0.30 м, параллельные рукояти при x = ±0.30 м).
  {
    const logShell = mergeStaticParts([
      // Центральная секция + две боковые секции (между ними вырезы под нейтральные рукояти).
      createLatheMesh(
        [
          [0, -0.22],
          [0.146, -0.22],
          [0.15, -0.205],
          [0.15, 0.205],
          [0.146, 0.22],
          [0, 0.22],
        ],
        32,
        'x',
      ),
      createLatheMesh(
        [
          [0, -0.62],
          [0.144, -0.62],
          [0.15, -0.602],
          [0.15, -0.38],
          [0.146, -0.365],
          [0, -0.365],
        ],
        32,
        'x',
      ),
      createLatheMesh(
        [
          [0, 0.365],
          [0.146, 0.365],
          [0.15, 0.38],
          [0.15, 0.602],
          [0.144, 0.62],
          [0, 0.62],
        ],
        32,
        'x',
      ),
      // Продольные рёбра вокруг вырезов.
      createBeveledRectMesh(0.18, 0.045, 0.045, 0.008, [-0.295, 0.125, 0], 1),
      createBeveledRectMesh(0.18, 0.045, 0.045, 0.008, [-0.295, -0.125, 0], 1),
      createBeveledRectMesh(0.18, 0.045, 0.045, 0.008, [0.295, 0.125, 0], 1),
      createBeveledRectMesh(0.18, 0.045, 0.045, 0.008, [0.295, -0.125, 0], 1),
    ]);
    const chrome = [
      // Две параллельные нейтральные рукояти вдоль Z + олимпийские втулки по краям.
      createTubeBetween([-0.295, 0, -0.11], [-0.295, 0, 0.11], 0.0175, 16),
      createTubeBetween([0.295, 0, -0.11], [0.295, 0, 0.11], 0.0175, 16),
      createLatheMesh(
        [
          [0.025, -0.62],
          [0.025, -0.96],
          [0, -0.96],
        ],
        20,
        'x',
      ),
      createLatheMesh(
        [
          [0, 0.96],
          [0.025, 0.96],
          [0.025, 0.62],
        ],
        20,
        'x',
      ),
    ];
    const logPlates = mergeStaticParts([
      createLatheMesh(
        [
          [0.026, -0.028],
          [0.205, -0.028],
          [0.21, -0.02],
          [0.21, 0.02],
          [0.205, 0.028],
          [0.026, 0.028],
        ],
        30,
        'x',
        [-0.74, 0, 0],
      ),
      createLatheMesh(
        [
          [0.026, -0.028],
          [0.205, -0.028],
          [0.21, -0.02],
          [0.21, 0.02],
          [0.205, 0.028],
          [0.026, 0.028],
        ],
        30,
        'x',
        [0.74, 0, 0],
      ),
    ]);
    addNode(
      'equip_strongman_log',
      g.addStaticMultiPrimMesh('equip_strongman_log', [
        { ...logShell, material: matCastIron, uvScale: 2.8 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 5.5 },
        { ...logPlates, material: matRubber, uvScale: 4.0 },
      ]),
    );
  }

  // 28. Камень Атласа (equip_atlas_stone: центр [0,0,0], Ø 0.44 м, фактурный бетон с normal-картой).
  {
    const stoneProfile = [];
    const latSegs = 24;
    const rad = 0.22;
    for (let i = 0; i <= latSegs; i++) {
      const phi = -Math.PI * 0.5 + (i / latSegs) * Math.PI;
      const micro = 1 + 0.008 * Math.sin(phi * 5);
      const r = i === 0 || i === latSegs ? 0 : Math.cos(phi) * rad * micro;
      const y = Math.sin(phi) * rad;
      stoneProfile.push([r, y]);
    }
    const stoneMesh = createLatheMesh(stoneProfile, 32, 'y');
    addNode(
      'equip_atlas_stone',
      g.addStaticMultiPrimMesh('equip_atlas_stone', [{ ...stoneMesh, material: matConcrete, uvScale: 3.5 }]),
    );
  }

  // 29. Низкопрофильная горизонтальная скамья без стоек (equip_flat_utility_bench: опора y = 0, верх подушки y = 0.44 м, ширина 0.32 м, длина 1.22 м, центр X = 0).
  {
    const frame = [
      // Центральная сварная балка и подложка под подушку.
      createBeveledRectMesh(0.08, 0.08, 0.96, 0.012, [0, 0.315, 0], 2),
      createBeveledRectMesh(0.27, 0.018, 1.14, 0.005, [0, 0.364, 0], 1),
      // Задняя Т-образная опора и передняя опора.
      createBeveledRectMesh(0.075, 0.28, 0.075, 0.01, [0, 0.165, -0.44], 2),
      createBeveledRectMesh(0.46, 0.06, 0.075, 0.01, [0, 0.052, -0.44], 2),
      createBeveledRectMesh(0.075, 0.28, 0.075, 0.01, [0, 0.165, 0.44], 2),
      createBeveledRectMesh(0.32, 0.06, 0.075, 0.01, [0, 0.052, 0.44], 2),
      // Косынки усиления.
      createTubeBetween([0, 0.2, -0.42], [0, 0.31, -0.26], 0.022, 12),
      createTubeBetween([0, 0.2, 0.42], [0, 0.31, 0.26], 0.022, 12),
    ];
    const chrome = [
      // Передняя транспортная рукоять и ось задних роликов.
      createSweepTube(
        [
          [-0.08, 0.29, 0.47],
          [-0.08, 0.29, 0.56],
          [0.08, 0.29, 0.56],
          [0.08, 0.29, 0.47],
        ],
        0.012,
        12,
        true,
      ),
      createTubeBetween([-0.24, 0.045, -0.5], [0.24, 0.045, -0.5], 0.01, 12),
    ];
    const leather = [
      // Плотная прошитая подушка: ширина 0.32 м, толщина 0.068 м, длина 1.22 м, верх ровно y = 0.44 м.
      createBeveledRectMesh(0.32, 0.068, 1.22, 0.018, [0, 0.406, 0], 3),
    ];
    const rubber = [
      // Резиновые опоры на пол (y = 0) + два задних транспортных ролика.
      createBeveledRectMesh(0.11, 0.024, 0.1, 0.006, [-0.19, 0.012, -0.44], 1),
      createBeveledRectMesh(0.11, 0.024, 0.1, 0.006, [0.19, 0.012, -0.44], 1),
      createBeveledRectMesh(0.11, 0.024, 0.1, 0.006, [-0.12, 0.012, 0.44], 1),
      createBeveledRectMesh(0.11, 0.024, 0.1, 0.006, [0.12, 0.012, 0.44], 1),
      createLatheMesh(
        [
          [0.01, -0.014],
          [0.042, -0.014],
          [0.045, -0.008],
          [0.045, 0.008],
          [0.042, 0.014],
          [0.01, 0.014],
        ],
        20,
        'x',
        [-0.21, 0.045, -0.5],
      ),
      createLatheMesh(
        [
          [0.01, -0.014],
          [0.042, -0.014],
          [0.045, -0.008],
          [0.045, 0.008],
          [0.042, 0.014],
          [0.01, 0.014],
        ],
        20,
        'x',
        [0.21, 0.045, -0.5],
      ),
    ];
    addNode(
      'equip_flat_utility_bench',
      g.addStaticMultiPrimMesh('equip_flat_utility_bench', [
        { ...mergeStaticParts(frame), material: matGraphite, uvScale: 2.8 },
        { ...mergeStaticParts(chrome), material: matChrome, uvScale: 5.5 },
        { ...mergeStaticParts(leather), material: matLeather, uvScale: 4.0 },
        { ...mergeStaticParts(rubber), material: matRubber, uvScale: 4.5 },
      ]),
    );
  }

  return g.toGlb();
}

// ── Построение armwrestling_table.glb (соревновательный стол WAF + 2 табурета) ──
function buildArmwrestlingTableGlb() {
  const TABLE_W = 0.92;
  const TABLE_D = 0.72;
  const TABLE_Y = 0.74;
  const TABLE_THICK = 0.05;
  const PAD_THICK = 0.03;
  const OWN_PAD = { x: -0.17, z: -0.1 };
  const OPP_PAD = { x: 0.17, z: 0.1 };
  const SEAT_Y = 0.57;

  const g = new GlbBuilder('ArmwrestlingTableScene');
  g.json.scenes[0].nodes.push(0);
  g.json.nodes.push({ name: 'ArmwrestlingArena', children: [] });

  const steelTex = g.addTexturePng('waf_steel_normal', brushedSteelNormalPng());
  const leatherTex = g.addTexturePng('waf_leather_normal', leatherNormalPng());
  const rubberTex = g.addTexturePng('waf_rubber_normal', rubberNormalPng());

  const matTop = g.addMaterial('waf_tabletop', [0.045, 0.06, 0.09], 0.78, 0.05, {
    normalTexture: leatherTex,
    normalScale: 0.45,
    doubleSided: false,
  });
  const matBumper = g.addMaterial('waf_bumper', [0.025, 0.032, 0.048], 0.76, 0.04, {
    normalTexture: rubberTex,
    normalScale: 0.4,
    doubleSided: false,
  });
  const matSteelFrame = g.addMaterial('waf_frame_steel', [0.12, 0.15, 0.21], 0.42, 0.65, {
    normalTexture: steelTex,
    normalScale: 0.35,
    doubleSided: false,
  });
  const matChrome = g.addMaterial('waf_chrome', [0.82, 0.85, 0.89], 0.18, 0.94, {
    normalTexture: steelTex,
    normalScale: 0.28,
    doubleSided: false,
  });
  const matOwnPad = g.addMaterial('waf_pad_green', [0.09, 0.37, 0.2], 0.58, 0.02, {
    normalTexture: leatherTex,
    normalScale: 0.65,
    doubleSided: false,
  });
  const matOppPad = g.addMaterial('waf_pad_crimson', [0.54, 0.12, 0.14], 0.58, 0.02, {
    normalTexture: leatherTex,
    normalScale: 0.65,
    doubleSided: false,
  });
  const matTouchPad = g.addMaterial('waf_touch_pad', [0.16, 0.2, 0.28], 0.6, 0.02, {
    normalTexture: leatherTex,
    normalScale: 0.55,
    doubleSided: false,
  });
  const matCenterGlow = g.addMaterial('waf_center_line', [0.22, 0.74, 0.97], 0.3, 0.2, {
    normalTexture: rubberTex,
    normalScale: 0.15,
    emissiveFactor: [0.08, 0.32, 0.46],
    doubleSided: false,
  });

  const addNode = (name, meshIdx) => {
    const idx = g.json.nodes.length;
    g.json.nodes.push({ name, mesh: meshIdx });
    g.json.nodes[0].children.push(idx);
  };

  // Столешница + защитный резиновый бампер + светящаяся центральная линия.
  const tabletop = createBeveledRectMesh(TABLE_W, TABLE_THICK, TABLE_D, 0.014, [0, TABLE_Y - TABLE_THICK * 0.5, 0], 3);
  const bumper = createBeveledRectMesh(
    TABLE_W + 0.018,
    0.026,
    TABLE_D + 0.018,
    0.01,
    [0, TABLE_Y - TABLE_THICK + 0.016, 0],
    2,
  );
  const centerLine = createBeveledRectMesh(0.01, 0.005, TABLE_D * 0.88, 0.0015, [0, TABLE_Y + 0.002, 0], 1);

  // Трубчатая стальная рама + нижние перемычки + опоры на пол.
  const frameParts = [];
  const apron = createBeveledRectMesh(
    TABLE_W * 0.82,
    0.048,
    TABLE_D * 0.76,
    0.008,
    [0, TABLE_Y - TABLE_THICK - 0.024, 0],
    2,
  );
  frameParts.push(apron);
  const legXs = [-(TABLE_W * 0.5 - 0.07), TABLE_W * 0.5 - 0.07];
  const legZs = [-(TABLE_D * 0.5 - 0.07), TABLE_D * 0.5 - 0.07];
  const rubberFeet = [];
  for (const lx of legXs) {
    for (const lz of legZs) {
      frameParts.push(createTubeBetween([lx, 0.02, lz], [lx, TABLE_Y - TABLE_THICK, lz], 0.026, 16));
      frameParts.push(createBeveledRectMesh(0.07, 0.016, 0.07, 0.004, [lx, TABLE_Y - TABLE_THICK - 0.01, lz], 1));
      rubberFeet.push(
        createLatheMesh(
          [
            [0.036, 0],
            [0.036, 0.016],
            [0.028, 0.028],
          ],
          18,
          'y',
          [lx, 0, lz],
        ),
      );
    }
  }
  // Нижняя Н-образная стяжка.
  frameParts.push(createTubeBetween([legXs[0], 0.16, legZs[0]], [legXs[0], 0.16, legZs[1]], 0.018, 12));
  frameParts.push(createTubeBetween([legXs[1], 0.16, legZs[0]], [legXs[1], 0.16, legZs[1]], 0.018, 12));
  frameParts.push(createTubeBetween([legXs[0], 0.16, 0], [legXs[1], 0.16, 0], 0.02, 12));

  // Подушки под локоть + простроченная база + угловые контактные подушки.
  const ownPadTop = createBeveledRectMesh(
    0.165,
    PAD_THICK,
    0.2,
    0.011,
    [OWN_PAD.x, TABLE_Y + PAD_THICK * 0.5, OWN_PAD.z],
    3,
  );
  const ownPadCollar = createBeveledRectMesh(0.175, 0.012, 0.21, 0.004, [OWN_PAD.x, TABLE_Y + 0.006, OWN_PAD.z], 1);
  const oppPadTop = createBeveledRectMesh(
    0.165,
    PAD_THICK,
    0.2,
    0.011,
    [OPP_PAD.x, TABLE_Y + PAD_THICK * 0.5, OPP_PAD.z],
    3,
  );
  const oppPadCollar = createBeveledRectMesh(0.175, 0.012, 0.21, 0.004, [OPP_PAD.x, TABLE_Y + 0.006, OPP_PAD.z], 1);
  const touchPads = mergeStaticParts([
    createBeveledRectMesh(0.22, 0.026, 0.065, 0.009, [-0.26, TABLE_Y + 0.013, 0.25], 2),
    createBeveledRectMesh(0.22, 0.026, 0.065, 0.009, [0.26, TABLE_Y + 0.013, -0.25], 2),
  ]);

  // Хромированные ручки-упоры с фланцами.
  const pegProfile = [
    [0.032, 0],
    [0.032, 0.012],
    [0.017, 0.016],
    [0.016, 0.032],
    [0.019, 0.04],
    [0.019, 0.145],
    [0.017, 0.156],
    [0.008, 0.162],
    [0, 0.163],
  ];
  const chromeParts = [
    createLatheMesh(pegProfile, 22, 'y', [-(TABLE_W * 0.5 - 0.055), TABLE_Y, 0.06]),
    createLatheMesh(pegProfile, 22, 'y', [TABLE_W * 0.5 - 0.055, TABLE_Y, -0.06]),
  ];

  // Два табурета с мягким сиденьем, кольцевой подставкой для ног и расходящимися ножками.
  const STOOL_TOP_Y = 0.505;
  const stoolCushions = [];
  const stoolFrames = [];
  for (const [cx, cz] of [
    [-0.5, -0.13],
    [0.5, 0.13],
  ]) {
    stoolCushions.push(
      createLatheMesh(
        [
          [0, STOOL_TOP_Y - 0.052],
          [0.16, STOOL_TOP_Y - 0.052],
          [0.175, STOOL_TOP_Y - 0.041],
          [0.178, STOOL_TOP_Y - 0.012],
          [0.166, STOOL_TOP_Y],
          [0, STOOL_TOP_Y],
        ],
        28,
        'y',
        [cx, 0, cz],
      ),
    );
    stoolFrames.push(createTorusMesh(0.145, 0.009, 28, 10, [cx, 0.17, cz]));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const topR = 0.11;
      const botR = 0.17;
      stoolFrames.push(
        createTubeBetween(
          [cx + Math.cos(a) * botR, 0.014, cz + Math.sin(a) * botR],
          [cx + Math.cos(a) * topR, STOOL_TOP_Y - 0.05, cz + Math.sin(a) * topR],
          0.013,
          12,
        ),
      );
      rubberFeet.push(
        createLatheMesh(
          [
            [0.018, 0],
            [0.018, 0.016],
            [0.013, 0.022],
          ],
          12,
          'y',
          [cx + Math.cos(a) * botR, 0, cz + Math.sin(a) * botR],
        ),
      );
    }
  }

  addNode(
    'waf_table_assembly',
    g.addStaticMultiPrimMesh('waf_table_assembly', [
      { ...tabletop, material: matTop, uvScale: 3.0 },
      { ...mergeStaticParts([bumper, ownPadCollar, oppPadCollar, ...rubberFeet]), material: matBumper, uvScale: 4.0 },
      { ...mergeStaticParts([...frameParts, ...stoolFrames]), material: matSteelFrame, uvScale: 3.5 },
      { ...mergeStaticParts(chromeParts), material: matChrome, uvScale: 6.0 },
      { ...ownPadTop, material: matOwnPad, uvScale: 5.0 },
      { ...oppPadTop, material: matOppPad, uvScale: 5.0 },
      { ...touchPads, material: matTouchPad, uvScale: 5.0 },
      { ...centerLine, material: matCenterGlow, uvScale: 4.0 },
      { ...mergeStaticParts(stoolCushions), material: matTop, uvScale: 4.0 },
    ]),
  );

  return g.toGlb();
}

// ── Запись всех артефактов ──────────────────────────────────────────────
const { glb: anatomyGlb, manifest } = buildAnatomyAndManifest();
const manifestJson = JSON.stringify(manifest, null, 2);
for (const rel of [
  'src/data/biomechanics/anatomy-rig-manifest.json',
  'public/biomechanics/anatomy_rig_manifest.json',
]) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, manifestJson, 'utf8');
}

const anatomyPath = join(root, 'public/models/anatomy_athlete.glb');
mkdirSync(dirname(anatomyPath), { recursive: true });
writeFileSync(anatomyPath, anatomyGlb);

const equipmentGlb = buildEquipmentGlb();
const equipmentPath = join(root, 'public/models/equipment_atlas.glb');
writeFileSync(equipmentPath, equipmentGlb);

const tableGlb = buildArmwrestlingTableGlb();
const tablePath = join(root, 'public/models/armwrestling_table.glb');
writeFileSync(tablePath, tableGlb);

console.log(`[biomechanics] manifest: ${manifest.rig.bones.length} bones, ${manifest.muscleBundles.length} bundles`);
console.log(`[biomechanics] anatomy_athlete.glb: ${(statSync(anatomyPath).size / 1048576).toFixed(2)} MB`);
console.log(`[biomechanics] equipment_atlas.glb: ${(statSync(equipmentPath).size / 1048576).toFixed(2)} MB`);
console.log(`[biomechanics] armwrestling_table.glb: ${(statSync(tablePath).size / 1048576).toFixed(2)} MB`);
