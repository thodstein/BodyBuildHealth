// build-biomechanics-assets.mjs — нативный генератор (Node.js, БЕЗ Python) анатомического
// риггированного .glb (glTF 2.0, skin + PBR + именованные sub-mesh пучков) и манифеста рига.
// Запуск: `node scripts/build-biomechanics-assets.mjs`.
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

// ── Номенклатура пучков (синхронно с src/engines/biomechanics/muscles.ts и full-body-muscles.json) ──
// 34 existing сохраняют legacyRegion исходного рельефа; 73 proposed получают уникальный регион
// `<bodyRegion>_<bundleId>` и параметрический loft из PROPOSED_SPECS.
const fullBodyMusclesPath = join(root, '.opencode/skills/biomechanics-motion-sim/references/full-body-muscles.json');
const FULL_BODY_MUSCLES = JSON.parse(readFileSync(fullBodyMusclesPath, 'utf8')).muscles;
const MUSCLES = FULL_BODY_MUSCLES.map((m) => [
  m.bundleId,
  m.groupId,
  m.layer,
  m.joints,
  m.legacyRegion || `${m.bodyRegion}_${m.bundleId}`,
]);

const GROUP_COLORS = {
  quadriceps: [0.72, 0.22, 0.2],
  glutes: [0.78, 0.3, 0.26],
  adductors: [0.65, 0.2, 0.24],
  hamstrings: [0.68, 0.24, 0.22],
  spinal_erectors: [0.62, 0.2, 0.18],
  lats: [0.66, 0.22, 0.2],
  traps: [0.6, 0.22, 0.2],
  chest: [0.75, 0.26, 0.22],
  deltoids: [0.7, 0.26, 0.22],
  biceps: [0.7, 0.24, 0.2],
  triceps: [0.66, 0.22, 0.2],
  calves: [0.68, 0.24, 0.22],
  neck: [0.7, 0.3, 0.26],
  mastication: [0.62, 0.24, 0.22],
  abdominals: [0.76, 0.3, 0.24],
  deep_spine: [0.58, 0.2, 0.2],
  thorax: [0.64, 0.26, 0.24],
  shoulder_girdle: [0.69, 0.27, 0.24],
  shoulder: [0.72, 0.28, 0.24],
  rotator_cuff: [0.6, 0.23, 0.24],
  forearm: [0.74, 0.3, 0.24],
  hand_intrinsic: [0.7, 0.27, 0.23],
  hip_flexors: [0.64, 0.22, 0.22],
  pelvic_floor: [0.56, 0.2, 0.22],
  deep_hip_rotators: [0.6, 0.22, 0.2],
  hip: [0.71, 0.25, 0.22],
  lower_leg: [0.66, 0.24, 0.22],
  foot_intrinsic: [0.62, 0.24, 0.22],
};

// ── Скелет Humanoid (23 кости) ──────────────────────────────────────────
const BONES = [
  { name: 'Hips', humanoid: 'Hips', parent: null, pos: [0, 0.98, 0], mpFrom: 23, mpTo: 24, restDir: [0, 1, 0] },
  { name: 'Spine', humanoid: 'Spine', parent: 'Hips', pos: [0, 1.1, 0], mpFrom: 23, mpTo: 11, restDir: [0, 1, 0] },
  { name: 'Chest', humanoid: 'Chest', parent: 'Spine', pos: [0, 1.32, 0], mpFrom: 11, mpTo: 12, restDir: [1, 0, 0] },
  { name: 'Neck', humanoid: 'Neck', parent: 'Chest', pos: [0, 1.5, 0], mpFrom: 0, mpTo: 11, restDir: [0, 1, 0] },
  { name: 'Head', humanoid: 'Head', parent: 'Neck', pos: [0, 1.6, 0], mpFrom: 0, mpTo: 0, restDir: [0, 1, 0] },
  {
    name: 'LeftUpperArm',
    humanoid: 'LeftArm',
    parent: 'Chest',
    pos: [-0.2, 1.43, 0],
    mpFrom: 11,
    mpTo: 13,
    restDir: [-1, 0, 0],
  },
  {
    name: 'LeftForearm',
    humanoid: 'LeftForeArm',
    parent: 'LeftUpperArm',
    pos: [-0.22, 1.16, 0],
    mpFrom: 13,
    mpTo: 15,
    restDir: [-1, 0, 0],
  },
  {
    name: 'LeftHand',
    humanoid: 'LeftHand',
    parent: 'LeftForearm',
    pos: [-0.24, 0.9, 0],
    mpFrom: 15,
    mpTo: 19,
    restDir: [-1, 0, 0],
  },
  {
    name: 'RightUpperArm',
    humanoid: 'RightArm',
    parent: 'Chest',
    pos: [0.2, 1.43, 0],
    mpFrom: 12,
    mpTo: 14,
    restDir: [1, 0, 0],
  },
  {
    name: 'RightForearm',
    humanoid: 'RightForeArm',
    parent: 'RightUpperArm',
    pos: [0.22, 1.16, 0],
    mpFrom: 14,
    mpTo: 16,
    restDir: [1, 0, 0],
  },
  {
    name: 'RightHand',
    humanoid: 'RightHand',
    parent: 'RightForearm',
    pos: [0.24, 0.9, 0],
    mpFrom: 16,
    mpTo: 20,
    restDir: [1, 0, 0],
  },
  {
    name: 'LeftUpperLeg',
    humanoid: 'LeftUpLeg',
    parent: 'Hips',
    pos: [-0.1, 0.94, 0],
    mpFrom: 23,
    mpTo: 25,
    restDir: [0, -1, 0],
  },
  {
    name: 'LeftLowerLeg',
    humanoid: 'LeftLeg',
    parent: 'LeftUpperLeg',
    pos: [-0.1, 0.52, 0],
    mpFrom: 25,
    mpTo: 27,
    restDir: [0, -1, 0],
  },
  {
    name: 'LeftFoot',
    humanoid: 'LeftFoot',
    parent: 'LeftLowerLeg',
    pos: [-0.1, 0.09, 0],
    mpFrom: 27,
    mpTo: 31,
    restDir: [0, 0, 1],
  },
  {
    name: 'RightUpperLeg',
    humanoid: 'RightUpLeg',
    parent: 'Hips',
    pos: [0.1, 0.94, 0],
    mpFrom: 24,
    mpTo: 26,
    restDir: [0, -1, 0],
  },
  {
    name: 'RightLowerLeg',
    humanoid: 'RightLeg',
    parent: 'RightUpperLeg',
    pos: [0.1, 0.52, 0],
    mpFrom: 26,
    mpTo: 28,
    restDir: [0, -1, 0],
  },
  {
    name: 'RightFoot',
    humanoid: 'RightFoot',
    parent: 'RightLowerLeg',
    pos: [0.1, 0.09, 0],
    mpFrom: 28,
    mpTo: 32,
    restDir: [0, 0, 1],
  },
  {
    name: 'Pelvis',
    humanoid: 'Pelvis',
    parent: 'Hips',
    pos: [0, 0.93, 0],
    mpFrom: 23,
    mpTo: 24,
    restDir: [0, 1, 0],
  },
  {
    name: 'Jaw',
    humanoid: 'Jaw',
    parent: 'Head',
    pos: [0, 1.57, 0.06],
    mpFrom: 9,
    mpTo: 10,
    restDir: [0, -1, 0],
  },
  {
    name: 'LeftClavicle',
    humanoid: 'LeftClavicle',
    parent: 'Chest',
    pos: [-0.06, 1.43, 0.03],
    mpFrom: 11,
    mpTo: 13,
    restDir: [-1, 0, 0],
  },
  {
    name: 'RightClavicle',
    humanoid: 'RightClavicle',
    parent: 'Chest',
    pos: [0.06, 1.43, 0.03],
    mpFrom: 12,
    mpTo: 14,
    restDir: [1, 0, 0],
  },
  {
    name: 'LeftScapula',
    humanoid: 'LeftScapula',
    parent: 'LeftClavicle',
    pos: [-0.12, 1.39, -0.07],
    mpFrom: 11,
    mpTo: 13,
    restDir: [-1, 0, 0],
  },
  {
    name: 'RightScapula',
    humanoid: 'RightScapula',
    parent: 'RightClavicle',
    pos: [0.12, 1.39, -0.07],
    mpFrom: 12,
    mpTo: 14,
    restDir: [1, 0, 0],
  },
  {
    name: 'LeftFootArch',
    humanoid: 'LeftFootArch',
    parent: 'LeftFoot',
    pos: [-0.1, 0.05, 0.03],
    mpFrom: 29,
    mpTo: 31,
    restDir: [0, 0, 1],
  },
  {
    name: 'RightFootArch',
    humanoid: 'RightFootArch',
    parent: 'RightFoot',
    pos: [0.1, 0.05, 0.03],
    mpFrom: 30,
    mpTo: 32,
    restDir: [0, 0, 1],
  },
  {
    name: 'LeftToe',
    humanoid: 'LeftToe',
    parent: 'LeftFoot',
    pos: [-0.1, 0.03, 0.17],
    mpFrom: 31,
    mpTo: 31,
    restDir: [0, 0, 1],
  },
  {
    name: 'RightToe',
    humanoid: 'RightToe',
    parent: 'RightFoot',
    pos: [0.1, 0.03, 0.17],
    mpFrom: 32,
    mpTo: 32,
    restDir: [0, 0, 1],
  },
  {
    name: 'LeftThumb1',
    humanoid: 'LeftThumb1',
    parent: 'LeftHand',
    pos: [-0.27, 0.86, 0.035],
    mpFrom: 21,
    mpTo: 21,
    restDir: [-0.3, -1, 0.2],
  },
  {
    name: 'RightThumb1',
    humanoid: 'RightThumb1',
    parent: 'RightHand',
    pos: [0.27, 0.86, 0.035],
    mpFrom: 22,
    mpTo: 22,
    restDir: [0.3, -1, 0.2],
  },
  {
    name: 'LeftThumb2',
    humanoid: 'LeftThumb2',
    parent: 'LeftThumb1',
    pos: [-0.292, 0.822, 0.05],
    mpFrom: 21,
    mpTo: 21,
    restDir: [-0.3, -1, 0.2],
  },
  {
    name: 'RightThumb2',
    humanoid: 'RightThumb2',
    parent: 'RightThumb1',
    pos: [0.292, 0.822, 0.05],
    mpFrom: 22,
    mpTo: 22,
    restDir: [0.3, -1, 0.2],
  },
  {
    name: 'LeftFingers1',
    humanoid: 'LeftFingers1',
    parent: 'LeftHand',
    pos: [-0.24, 0.84, 0.012],
    mpFrom: 19,
    mpTo: 17,
    restDir: [0, -1, 0],
  },
  {
    name: 'RightFingers1',
    humanoid: 'RightFingers1',
    parent: 'RightHand',
    pos: [0.24, 0.84, 0.012],
    mpFrom: 20,
    mpTo: 18,
    restDir: [0, -1, 0],
  },
  {
    name: 'LeftFingers2',
    humanoid: 'LeftFingers2',
    parent: 'LeftFingers1',
    pos: [-0.24, 0.795, 0.014],
    mpFrom: 19,
    mpTo: 17,
    restDir: [0, -1, 0],
  },
  {
    name: 'RightFingers2',
    humanoid: 'RightFingers2',
    parent: 'RightFingers1',
    pos: [0.24, 0.795, 0.014],
    mpFrom: 20,
    mpTo: 18,
    restDir: [0, -1, 0],
  },
];

// ── PNG-энкодер (без зависимостей) для PBR normal/roughness карт ────────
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
/** Собирает RGBA PNG из функции pixel(x,y)->[r,g,b,a]. */
function encodePng(width, height, pixelFn) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      const o = y * (width * 4 + 1) + 1 + x * 4;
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
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Тайловая normal-map (R,G,B = tangent-space нормаль) из функции высоты h(u,v).
 * Волокна мышц идут вдоль V (длина пучка), поперёк — микрорельеф.
 */
function normalMapPng(size, heightFn, strength = 1.0, name = 'normal') {
  const inv = 1 / size;
  return encodePng(size, size, (x, y) => {
    const u = x * inv;
    const v = y * inv;
    const e = 1 / size;
    const hx = (heightFn(u + e, v) - heightFn(u - e, v)) / (2 * e);
    const hy = (heightFn(u, v + e) - heightFn(u, v - e)) / (2 * e);
    let nx = -hx * strength;
    let ny = -hy * strength;
    let nz = 1;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    return [(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255, 255];
  });
}

function fiberNormalPng() {
  // Продольные борозды волокон вдоль V + лёгкая поперечная волнистость.
  return normalMapPng(
    128,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 14 + Math.sin(2 * Math.PI * v * 2) * 0.035)) * 0.55 +
      Math.sin(2 * Math.PI * (u * 31 + v * 0.5)) * 0.22 +
      Math.sin(2 * Math.PI * (v * 5)) * 0.05,
    0.055,
  );
}
function skinNormalPng() {
  return normalMapPng(
    96,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 9 + Math.sin(2 * Math.PI * v * 7) * 0.12)) * 0.3 +
      Math.sin(2 * Math.PI * (u * 23 + v * 19)) * 0.18 +
      Math.sin(2 * Math.PI * (v * 6 + u * 4)) * 0.2,
    0.03,
  );
}
function boneNormalPng() {
  return normalMapPng(
    96,
    (u, v) =>
      Math.sin(2 * Math.PI * (u * 6 + Math.sin(2 * Math.PI * v * 1.5) * 0.05)) * 0.5 +
      Math.sin(2 * Math.PI * (v * 11)) * 0.1,
    0.035,
  );
}

// ── Геометрический генератор органических лофт-поверхностей ────────────
function addVec(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function subVec(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scaleVec(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * Органическая лофт-поверхность вдоль оси Y: суперэллиптические сечения,
 * продольные борозды мышечных волокон, сужение к сухожилиям, изгиб оси.
 */
function loftGeometry(opts) {
  const {
    center = [0, 0, 0],
    y0 = -0.1,
    y1 = 0.1,
    radiusX = 0.04,
    radiusZ = 0.03,
    bulge = 0.25, // увеличение радиуса к середине
    taper = 0.55, // сужение на концах
    rings = 12,
    segments = 16,
    ridgeAmp = 0.06,
    ridgeFreq = 5,
    bend = [0, 0], // изгиб по X/Z к середине
    transform = null, // функция [x,y,z]->[x,y,z]
    bone = 'Hips',
  } = opts;
  const positions = [];
  const normals = [];
  const uvs = [];
  const joints = [];
  const weights = [];
  const indices = [];
  // Сечения.
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const y = y0 + (y1 - y0) * t;
    const mid = Math.sin(Math.PI * t);
    const profile = 1 - taper + taper * Math.pow(mid, 0.6) + bulge * mid;
    const cx = center[0] + bend[0] * mid;
    const cz = center[2] + bend[1] * mid;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const ridge = 1 + ridgeAmp * Math.sin(a * ridgeFreq + t * 6.0);
      // Суперэллипс (слегка уплощённая форма мышцы).
      const cs = Math.cos(a),
        sn = Math.sin(a);
      const ex = Math.sign(cs) * Math.pow(Math.abs(cs), 0.85);
      const ez = Math.sign(sn) * Math.pow(Math.abs(sn), 0.85);
      let px = cx + ex * radiusX * profile * ridge;
      let pz = cz + ez * radiusZ * profile * ridge;
      let py = center[1] + y;
      if (transform) [px, py, pz] = transform([px, py, pz]);
      positions.push(px, py, pz);
      // Приближённая нормаль (радиальная + градиент сужения), уточняется позже.
      let nx = ex * radiusX,
        ny = -((t - 0.5) * 0.25),
        nz = ez * radiusZ;
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / nl, ny / nl, nz / nl);
      uvs.push(s / segments, t);
      joints.push(bone);
      weights.push(1);
    }
  }
  const row = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * row + s,
        b = a + 1,
        c = a + row,
        d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // Точные вершины + нормали из градиента треугольников (сглаженные).
  return { positions, normals, uvs, joints, weights, indices, bone };
}

/** Объединяет несколько лофтов в один sub-mesh (с общим буфером). */
function mergeLofts(lofts) {
  const positions = [],
    normals = [],
    uvs = [],
    joints = [],
    weights = [],
    indices = [];
  for (const l of lofts) {
    const offset = positions.length / 3;
    positions.push(...l.positions);
    normals.push(...l.normals);
    uvs.push(...(l.uvs ?? []));
    joints.push(...l.joints);
    weights.push(...l.weights);
    for (const i of l.indices) indices.push(i + offset);
  }
  // Нормали по треугольникам.
  const nrm = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3,
      ib = indices[i + 1] * 3,
      ic = indices[i + 2] * 3;
    const a = [positions[ia], positions[ia + 1], positions[ia + 2]];
    const b = [positions[ib], positions[ib + 1], positions[ib + 2]];
    const c = [positions[ic], positions[ic + 1], positions[ic + 2]];
    const n = cross(subVec(b, a), subVec(c, a));
    for (const k of [ia, ib, ic]) {
      nrm[k] += n[0];
      nrm[k + 1] += n[1];
      nrm[k + 2] += n[2];
    }
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l;
    nrm[i + 1] /= l;
    nrm[i + 2] /= l;
  }
  return { positions: Array.from(positions), normals: Array.from(nrm), uvs, joints, weights, indices };
}

function swapBoneSide(name) {
  if (typeof name !== 'string') return name;
  if (name.startsWith('Left')) return `Right${name.slice(4)}`;
  if (name.startsWith('Right')) return `Left${name.slice(5)}`;
  return name;
}
function mirrorX(loft) {
  const pos = [];
  const nor = [];
  for (let i = 0; i < loft.positions.length; i += 3) {
    pos.push(-loft.positions[i], loft.positions[i + 1], loft.positions[i + 2]);
    nor.push(-loft.normals[i], loft.normals[i + 1], loft.normals[i + 2]);
  }
  // Меняем порядок обхода для зеркальной геометрии.
  const idx = [];
  for (let i = 0; i < loft.indices.length; i += 3) idx.push(loft.indices[i], loft.indices[i + 2], loft.indices[i + 1]);
  // Зеркальные половины должны следовать за костями своей стороны (Left* ↔ Right*).
  const joints = Array.isArray(loft.joints) ? loft.joints.map(swapBoneSide) : loft.joints;
  return { ...loft, positions: pos, normals: nor, indices: idx, joints };
}
function mirrorInto(loft) {
  return mergeLofts([loft, mirrorX(loft)]);
}

/** Добавляет в список парные (Left, Right) loft-части тела/скелета для новой области. */
function addPairLofts(parts, boneSuffix, opts) {
  for (const sx of [-1, 1]) {
    parts.push(
      loftGeometry({
        center: [sx * opts.x, 0, opts.z ?? 0],
        y0: opts.y0,
        y1: opts.y1,
        radiusX: opts.rx,
        radiusZ: opts.rz,
        bulge: opts.bulge ?? 0.1,
        ridgeAmp: opts.ridgeAmp ?? 0,
        ridgeFreq: opts.ridgeFreq ?? 1,
        rings: opts.rings ?? 8,
        segments: opts.segments ?? 12,
        bone: `${sx < 0 ? 'Left' : 'Right'}${boneSuffix}`,
      }),
    );
  }
}

// Параметрические loft-заготовки 73 proposed-пучков полного тела (full-body-muscles.json).
// Координаты правой стороны (sx=+1); mirrorInto/buildMuscleLoft зеркалит на левую сторону и
// меняет парные кости Left*↔Right*. Центральные кости (Neck/Head/Jaw/Chest/Spine/Pelvis) не меняются.
// bone: строка — центральная кость, либо суффикс парной кости (UpperArm, Forearm, Hand, Clavicle,
// Scapula, UpperLeg, LowerLeg, Foot, Fingers2, Thumb2).
const PROPOSED_SPECS = {
  // ── head_neck: шея и жевательные ──
  head_neck_sternocleidomastoid: {
    bone: 'Neck',
    x: 0.045,
    z: 0.03,
    y0: 1.43,
    y1: 1.56,
    rx: 0.022,
    rz: 0.022,
    bulge: 0.16,
    ridgeAmp: 0.04,
    ridgeFreq: 4,
    bendX: -0.018,
    bendZ: -0.012,
  },
  head_neck_scalenes: {
    bone: 'Neck',
    x: 0.052,
    z: 0,
    y0: 1.41,
    y1: 1.53,
    rx: 0.018,
    rz: 0.02,
    bulge: 0.14,
    ridgeAmp: 0.03,
    ridgeFreq: 3,
  },
  head_neck_splenius_capitis_cervicis: {
    bone: 'Neck',
    x: 0.038,
    z: -0.045,
    y0: 1.42,
    y1: 1.57,
    rx: 0.024,
    rz: 0.022,
    bulge: 0.16,
  },
  head_neck_longus_colli: { bone: 'Neck', x: 0.022, z: 0.032, y0: 1.4, y1: 1.52, rx: 0.016, rz: 0.016, bulge: 0.12 },
  head_neck_masseter: {
    bone: 'Jaw',
    x: 0.06,
    z: 0.035,
    y0: 1.5,
    y1: 1.6,
    rx: 0.022,
    rz: 0.024,
    bulge: 0.18,
    ridgeAmp: 0.06,
  },
  head_neck_temporalis: {
    bone: 'Head',
    x: 0.068,
    z: -0.005,
    y0: 1.57,
    y1: 1.68,
    rx: 0.026,
    rz: 0.04,
    bulge: 0.2,
    ridgeAmp: 0.06,
  },
  // ── trunk: живот, глубокие мышцы спины, грудная клетка, зубчатая ──
  trunk_rectus_abdominis: {
    bone: 'Spine',
    x: 0.036,
    z: 0.102,
    y0: 0.97,
    y1: 1.32,
    rx: 0.036,
    rz: 0.026,
    bulge: 0.22,
    ridgeAmp: 0.08,
    ridgeFreq: 6,
  },
  trunk_external_oblique: {
    bone: 'Spine',
    x: 0.118,
    z: 0.062,
    y0: 0.95,
    y1: 1.24,
    rx: 0.04,
    rz: 0.042,
    bulge: 0.2,
    ridgeAmp: 0.06,
    ridgeFreq: 5,
  },
  trunk_internal_oblique: {
    bone: 'Spine',
    x: 0.104,
    z: 0.055,
    y0: 0.94,
    y1: 1.2,
    rx: 0.034,
    rz: 0.036,
    bulge: 0.18,
    ridgeAmp: 0.05,
  },
  trunk_transversus_abdominis: {
    bone: 'Spine',
    x: 0.09,
    z: 0.068,
    y0: 0.96,
    y1: 1.19,
    rx: 0.028,
    rz: 0.03,
    bulge: 0.15,
    ridgeAmp: 0.04,
  },
  trunk_quadratus_lumborum: { bone: 'Spine', x: 0.072, z: -0.08, y0: 1.0, y1: 1.18, rx: 0.03, rz: 0.026, bulge: 0.16 },
  trunk_multifidus: {
    bone: 'Spine',
    x: 0.024,
    z: -0.092,
    y0: 1.02,
    y1: 1.4,
    rx: 0.026,
    rz: 0.024,
    bulge: 0.18,
    ridgeAmp: 0.05,
    ridgeFreq: 3,
  },
  trunk_rotatores: {
    bone: 'Chest',
    x: 0.018,
    z: -0.09,
    y0: 1.12,
    y1: 1.4,
    rx: 0.02,
    rz: 0.02,
    bulge: 0.15,
    ridgeAmp: 0.04,
    ridgeFreq: 3,
  },
  trunk_intercostales: {
    bone: 'Chest',
    x: 0.128,
    z: 0.02,
    y0: 1.14,
    y1: 1.36,
    rx: 0.03,
    rz: 0.052,
    bulge: 0.14,
    ridgeAmp: 0.1,
    ridgeFreq: 7,
  },
  trunk_diaphragm: {
    bone: 'Chest',
    x: 0.05,
    z: 0.01,
    y0: 1.1,
    y1: 1.22,
    rx: 0.062,
    rz: 0.055,
    bulge: 0.32,
    ridgeAmp: 0.03,
    ridgeFreq: 2,
  },
  trunk_iliocostalis_lumborum: {
    bone: 'Spine',
    x: 0.058,
    z: -0.094,
    y0: 1.02,
    y1: 1.26,
    rx: 0.03,
    rz: 0.028,
    bulge: 0.18,
  },
  trunk_longissimus_thoracis: {
    bone: 'Chest',
    x: 0.048,
    z: -0.092,
    y0: 1.17,
    y1: 1.43,
    rx: 0.032,
    rz: 0.028,
    bulge: 0.18,
  },
  trunk_serratus_anterior: {
    bone: 'Scapula',
    x: 0.145,
    z: 0.03,
    y0: 1.16,
    y1: 1.34,
    rx: 0.03,
    rz: 0.046,
    bulge: 0.18,
    ridgeAmp: 0.12,
    ridgeFreq: 7,
  },
  // ── shoulder_girdle: лопатка/ключица, ротаторная манжета ──
  shoulder_girdle_pectoralis_minor: {
    bone: 'Scapula',
    x: 0.075,
    z: 0.092,
    y0: 1.28,
    y1: 1.41,
    rx: 0.04,
    rz: 0.026,
    bulge: 0.16,
  },
  shoulder_girdle_rhomboid_major: {
    bone: 'Scapula',
    x: 0.052,
    z: -0.098,
    y0: 1.26,
    y1: 1.37,
    rx: 0.03,
    rz: 0.024,
    bulge: 0.16,
  },
  shoulder_girdle_rhomboid_minor: {
    bone: 'Scapula',
    x: 0.05,
    z: -0.1,
    y0: 1.33,
    y1: 1.41,
    rx: 0.026,
    rz: 0.022,
    bulge: 0.14,
  },
  shoulder_girdle_levator_scapulae: {
    bone: 'Scapula',
    x: 0.06,
    z: -0.068,
    y0: 1.36,
    y1: 1.5,
    rx: 0.03,
    rz: 0.028,
    bulge: 0.16,
    bendX: 0.012,
  },
  shoulder_girdle_subclavius: {
    bone: 'Clavicle',
    x: 0.072,
    z: 0.048,
    y0: 1.4,
    y1: 1.455,
    rx: 0.032,
    rz: 0.02,
    bulge: 0.12,
    ridgeAmp: 0.03,
  },
  shoulder_girdle_supraspinatus: {
    bone: 'Scapula',
    x: 0.185,
    z: -0.012,
    y0: 1.39,
    y1: 1.47,
    rx: 0.03,
    rz: 0.035,
    bulge: 0.18,
  },
  shoulder_girdle_infraspinatus: {
    bone: 'Scapula',
    x: 0.19,
    z: -0.045,
    y0: 1.34,
    y1: 1.44,
    rx: 0.032,
    rz: 0.03,
    bulge: 0.18,
  },
  shoulder_girdle_teres_minor: {
    bone: 'Scapula',
    x: 0.2,
    z: -0.05,
    y0: 1.31,
    y1: 1.39,
    rx: 0.025,
    rz: 0.026,
    bulge: 0.15,
  },
  shoulder_girdle_subscapularis: {
    bone: 'Scapula',
    x: 0.175,
    z: 0.015,
    y0: 1.35,
    y1: 1.44,
    rx: 0.032,
    rz: 0.032,
    bulge: 0.18,
  },
  shoulder_girdle_teres_major: {
    bone: 'UpperArm',
    x: 0.2,
    z: -0.04,
    y0: 1.29,
    y1: 1.38,
    rx: 0.03,
    rz: 0.03,
    bulge: 0.18,
  },
  // ── upper_limb: плечо и предплечье (16 пучков вокруг оси предплечья) ──
  upper_limb_coracobrachialis: {
    bone: 'UpperArm',
    x: 0.195,
    z: 0.025,
    y0: 1.18,
    y1: 1.37,
    rx: 0.022,
    rz: 0.024,
    bulge: 0.15,
  },
  upper_limb_brachioradialis: {
    bone: 'Forearm',
    x: 0.242,
    z: 0.035,
    y0: 1.03,
    y1: 1.17,
    rx: 0.024,
    rz: 0.02,
    bulge: 0.16,
  },
  upper_limb_pronator_teres: {
    bone: 'Forearm',
    x: 0.208,
    z: 0.032,
    y0: 1.07,
    y1: 1.15,
    rx: 0.02,
    rz: 0.018,
    bulge: 0.14,
  },
  upper_limb_pronator_quadratus: {
    bone: 'Forearm',
    x: 0.218,
    z: 0.018,
    y0: 0.94,
    y1: 1.01,
    rx: 0.018,
    rz: 0.014,
    bulge: 0.12,
  },
  upper_limb_supinator: { bone: 'Forearm', x: 0.236, z: 0.01, y0: 1.06, y1: 1.14, rx: 0.022, rz: 0.02, bulge: 0.14 },
  upper_limb_flexor_carpi_radialis: {
    bone: 'Forearm',
    x: 0.228,
    z: 0.038,
    y0: 1.0,
    y1: 1.12,
    rx: 0.018,
    rz: 0.016,
    bulge: 0.14,
  },
  upper_limb_flexor_carpi_ulnaris: {
    bone: 'Forearm',
    x: 0.2,
    z: 0.03,
    y0: 0.96,
    y1: 1.1,
    rx: 0.017,
    rz: 0.016,
    bulge: 0.14,
  },
  upper_limb_palmaris_longus: {
    bone: 'Forearm',
    x: 0.223,
    z: 0.042,
    y0: 0.99,
    y1: 1.11,
    rx: 0.014,
    rz: 0.014,
    bulge: 0.12,
  },
  upper_limb_flexor_digitorum_superficialis: {
    bone: 'Forearm',
    x: 0.216,
    z: 0.028,
    y0: 0.95,
    y1: 1.08,
    rx: 0.022,
    rz: 0.018,
    bulge: 0.15,
  },
  upper_limb_flexor_digitorum_profundus: {
    bone: 'Forearm',
    x: 0.218,
    z: 0.014,
    y0: 0.93,
    y1: 1.05,
    rx: 0.02,
    rz: 0.016,
    bulge: 0.14,
  },
  upper_limb_flexor_pollicis_longus: {
    bone: 'Forearm',
    x: 0.234,
    z: 0.018,
    y0: 0.93,
    y1: 1.04,
    rx: 0.017,
    rz: 0.015,
    bulge: 0.13,
  },
  upper_limb_extensor_carpi_radialis_longus: {
    bone: 'Forearm',
    x: 0.244,
    z: -0.035,
    y0: 1.0,
    y1: 1.14,
    rx: 0.02,
    rz: 0.018,
    bulge: 0.15,
  },
  upper_limb_extensor_carpi_radialis_brevis: {
    bone: 'Forearm',
    x: 0.242,
    z: -0.028,
    y0: 0.96,
    y1: 1.08,
    rx: 0.017,
    rz: 0.016,
    bulge: 0.13,
  },
  upper_limb_extensor_carpi_ulnaris: {
    bone: 'Forearm',
    x: 0.204,
    z: -0.034,
    y0: 0.95,
    y1: 1.09,
    rx: 0.018,
    rz: 0.016,
    bulge: 0.14,
  },
  upper_limb_extensor_digitorum: {
    bone: 'Forearm',
    x: 0.228,
    z: -0.04,
    y0: 0.94,
    y1: 1.1,
    rx: 0.022,
    rz: 0.018,
    bulge: 0.15,
  },
  upper_limb_extensor_pollicis_longus: {
    bone: 'Forearm',
    x: 0.238,
    z: -0.02,
    y0: 0.92,
    y1: 1.0,
    rx: 0.016,
    rz: 0.015,
    bulge: 0.12,
  },
  upper_limb_abductor_pollicis_longus: {
    bone: 'Forearm',
    x: 0.22,
    z: -0.022,
    y0: 0.92,
    y1: 1.0,
    rx: 0.017,
    rz: 0.015,
    bulge: 0.12,
  },
  // ── hand: собственные мышцы кисти ──
  hand_thenar_intrinsic: { bone: 'Hand', x: 0.262, z: 0.028, y0: 0.885, y1: 0.945, rx: 0.018, rz: 0.018, bulge: 0.15 },
  hand_hypothenar_intrinsic: {
    bone: 'Hand',
    x: 0.215,
    z: 0.005,
    y0: 0.875,
    y1: 0.945,
    rx: 0.016,
    rz: 0.024,
    bulge: 0.15,
  },
  hand_lumbricals_interossei: {
    bone: 'Hand',
    x: 0.24,
    z: 0.005,
    y0: 0.86,
    y1: 0.945,
    rx: 0.024,
    rz: 0.03,
    bulge: 0.15,
    ridgeAmp: 0.06,
    ridgeFreq: 4,
  },
  // ── pelvis: подвздошно-поясничная и тазовое дно ──
  pelvis_iliopsoas: { bone: 'Pelvis', x: 0.075, z: 0.04, y0: 0.94, y1: 1.08, rx: 0.035, rz: 0.035, bulge: 0.2 },
  pelvis_pelvic_floor: { bone: 'Pelvis', x: 0.04, z: 0.0, y0: 0.88, y1: 0.95, rx: 0.05, rz: 0.06, bulge: 0.14 },
  // ── lower_limb: глубокие ротаторы бедра, приводящие, голень ──
  lower_limb_piriformis: { bone: 'UpperLeg', x: 0.085, z: -0.06, y0: 0.92, y1: 1.0, rx: 0.03, rz: 0.025, bulge: 0.16 },
  lower_limb_obturator_internus: {
    bone: 'UpperLeg',
    x: 0.06,
    z: -0.045,
    y0: 0.88,
    y1: 0.96,
    rx: 0.025,
    rz: 0.024,
    bulge: 0.14,
  },
  lower_limb_obturator_externus: {
    bone: 'UpperLeg',
    x: 0.07,
    z: 0.015,
    y0: 0.87,
    y1: 0.95,
    rx: 0.026,
    rz: 0.024,
    bulge: 0.14,
  },
  lower_limb_gemelli: { bone: 'UpperLeg', x: 0.09, z: -0.05, y0: 0.89, y1: 0.96, rx: 0.02, rz: 0.02, bulge: 0.12 },
  lower_limb_quadratus_femoris: {
    bone: 'UpperLeg',
    x: 0.1,
    z: -0.05,
    y0: 0.86,
    y1: 0.95,
    rx: 0.03,
    rz: 0.028,
    bulge: 0.15,
  },
  lower_limb_gluteus_minimus: {
    bone: 'UpperLeg',
    x: 0.105,
    z: -0.075,
    y0: 0.92,
    y1: 1.0,
    rx: 0.045,
    rz: 0.035,
    bulge: 0.18,
  },
  lower_limb_tensor_fasciae_latae: {
    bone: 'UpperLeg',
    x: 0.14,
    z: 0.04,
    y0: 0.82,
    y1: 0.95,
    rx: 0.028,
    rz: 0.03,
    bulge: 0.18,
  },
  lower_limb_sartorius: {
    bone: 'UpperLeg',
    x: 0.1,
    z: 0.085,
    y0: 0.54,
    y1: 0.94,
    rx: 0.018,
    rz: 0.018,
    bulge: 0.12,
    bendX: -0.035,
    bendZ: -0.02,
  },
  lower_limb_pectineus: { bone: 'UpperLeg', x: 0.06, z: 0.05, y0: 0.86, y1: 0.93, rx: 0.024, rz: 0.024, bulge: 0.15 },
  lower_limb_gracilis: { bone: 'UpperLeg', x: 0.05, z: 0.01, y0: 0.52, y1: 0.92, rx: 0.02, rz: 0.022, bulge: 0.16 },
  lower_limb_adductor_longus: {
    bone: 'UpperLeg',
    x: 0.055,
    z: 0.025,
    y0: 0.76,
    y1: 0.93,
    rx: 0.028,
    rz: 0.028,
    bulge: 0.18,
  },
  lower_limb_adductor_brevis: {
    bone: 'UpperLeg',
    x: 0.06,
    z: 0.015,
    y0: 0.8,
    y1: 0.92,
    rx: 0.024,
    rz: 0.024,
    bulge: 0.16,
  },
  lower_limb_tibialis_posterior: {
    bone: 'LowerLeg',
    x: 0.085,
    z: -0.02,
    y0: 0.14,
    y1: 0.42,
    rx: 0.022,
    rz: 0.026,
    bulge: 0.18,
  },
  lower_limb_fibularis_longus: {
    bone: 'LowerLeg',
    x: 0.14,
    z: -0.005,
    y0: 0.16,
    y1: 0.46,
    rx: 0.022,
    rz: 0.028,
    bulge: 0.2,
  },
  lower_limb_fibularis_brevis: {
    bone: 'LowerLeg',
    x: 0.135,
    z: -0.005,
    y0: 0.13,
    y1: 0.3,
    rx: 0.02,
    rz: 0.024,
    bulge: 0.16,
  },
  lower_limb_fibularis_tertius: {
    bone: 'LowerLeg',
    x: 0.13,
    z: 0.025,
    y0: 0.14,
    y1: 0.3,
    rx: 0.016,
    rz: 0.018,
    bulge: 0.14,
  },
  lower_limb_extensor_digitorum_longus: {
    bone: 'LowerLeg',
    x: 0.11,
    z: 0.04,
    y0: 0.15,
    y1: 0.44,
    rx: 0.02,
    rz: 0.018,
    bulge: 0.16,
  },
  lower_limb_extensor_hallucis_longus: {
    bone: 'LowerLeg',
    x: 0.095,
    z: 0.045,
    y0: 0.16,
    y1: 0.42,
    rx: 0.018,
    rz: 0.016,
    bulge: 0.15,
  },
  lower_limb_flexor_hallucis_longus: {
    bone: 'LowerLeg',
    x: 0.115,
    z: -0.03,
    y0: 0.15,
    y1: 0.44,
    rx: 0.02,
    rz: 0.02,
    bulge: 0.16,
  },
  lower_limb_flexor_digitorum_longus: {
    bone: 'LowerLeg',
    x: 0.09,
    z: -0.035,
    y0: 0.15,
    y1: 0.43,
    rx: 0.02,
    rz: 0.02,
    bulge: 0.16,
  },
  lower_limb_popliteus: {
    bone: 'LowerLeg',
    x: 0.1,
    z: -0.05,
    y0: 0.46,
    y1: 0.53,
    rx: 0.03,
    rz: 0.025,
    bulge: 0.15,
    ridgeAmp: 0.03,
  },
  lower_limb_plantaris: { bone: 'LowerLeg', x: 0.105, z: -0.06, y0: 0.32, y1: 0.5, rx: 0.016, rz: 0.018, bulge: 0.14 },
  // ── foot: собственные мышцы стопы ──
  foot_intrinsic_foot: {
    bone: 'Foot',
    x: 0.1,
    z: 0.1,
    y0: 0.02,
    y1: 0.075,
    rx: 0.045,
    rz: 0.09,
    bulge: 0.12,
    ridgeAmp: 0.03,
    rings: 6,
    segments: 12,
  },
};

// Каталог регионов: одна лофт-заготовка для каждой группы/стороны.
function regionLoft(region, side) {
  const sx = side === 'L' ? -1 : side === 'R' ? 1 : 0;
  const m = (x, y, z) => [x, y, z];
  switch (region) {
    case 'thigh_front':
      return loftGeometry({
        center: [sx * 0.1, 0, 0.065],
        y0: 0.52,
        y1: 0.92,
        radiusX: 0.062,
        radiusZ: 0.05,
        bulge: 0.25,
        ridgeAmp: 0.05,
        ridgeFreq: 5,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'thigh_outer':
      return loftGeometry({
        center: [sx * 0.135, 0, 0.015],
        y0: 0.53,
        y1: 0.91,
        radiusX: 0.045,
        radiusZ: 0.055,
        bulge: 0.22,
        ridgeAmp: 0.07,
        ridgeFreq: 6,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'thigh_inner':
      return loftGeometry({
        center: [sx * 0.065, 0, 0.02],
        y0: 0.5,
        y1: 0.9,
        radiusX: 0.04,
        radiusZ: 0.048,
        bulge: 0.2,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'thigh_deep':
      return loftGeometry({
        center: [sx * 0.1, 0, 0.025],
        y0: 0.54,
        y1: 0.88,
        radiusX: 0.04,
        radiusZ: 0.038,
        bulge: 0.15,
        ridgeAmp: 0.03,
        ridgeFreq: 3,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'thigh_back_outer':
      return loftGeometry({
        center: [sx * 0.115, 0, -0.06],
        y0: 0.5,
        y1: 0.92,
        radiusX: 0.045,
        radiusZ: 0.045,
        bulge: 0.22,
        ridgeAmp: 0.06,
        ridgeFreq: 5,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'thigh_back_lower':
      return loftGeometry({
        center: [sx * 0.11, 0, -0.055],
        y0: 0.52,
        y1: 0.78,
        radiusX: 0.035,
        radiusZ: 0.035,
        bulge: 0.18,
        ridgeAmp: 0.04,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'thigh_back_inner':
      return loftGeometry({
        center: [sx * 0.085, 0, -0.065],
        y0: 0.5,
        y1: 0.9,
        radiusX: 0.042,
        radiusZ: 0.042,
        bulge: 0.22,
        ridgeAmp: 0.05,
        ridgeFreq: 5,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'hip_upper':
      return loftGeometry({
        center: [sx * 0.1, 0, -0.09],
        y0: 0.95,
        y1: 1.05,
        radiusX: 0.075,
        radiusZ: 0.06,
        bulge: 0.3,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'hip_lower':
      return loftGeometry({
        center: [sx * 0.105, 0, -0.085],
        y0: 0.86,
        y1: 0.96,
        radiusX: 0.065,
        radiusZ: 0.055,
        bulge: 0.28,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperLeg' : 'RightUpperLeg',
      });
    case 'hip_side':
      return loftGeometry({
        center: [sx * 0.155, 0, -0.01],
        y0: 0.9,
        y1: 1.03,
        radiusX: 0.04,
        radiusZ: 0.052,
        bulge: 0.22,
        ridgeAmp: 0.04,
        ridgeFreq: 4,
        bone: 'Hips',
      });
    case 'back_lumbar':
      return loftGeometry({
        center: [sx * 0.035, 0, -0.1],
        y0: 1.03,
        y1: 1.22,
        radiusX: 0.035,
        radiusZ: 0.032,
        bulge: 0.2,
        ridgeAmp: 0.06,
        ridgeFreq: 3,
        bone: 'Spine',
      });
    case 'back_thoracic':
      return loftGeometry({
        center: [sx * 0.04, 0, -0.105],
        y0: 1.2,
        y1: 1.45,
        radiusX: 0.038,
        radiusZ: 0.03,
        bulge: 0.18,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: 'Chest',
      });
    case 'back_upper':
      return loftGeometry({
        center: [sx * 0.105, 0, -0.11],
        y0: 1.2,
        y1: 1.44,
        radiusX: 0.06,
        radiusZ: 0.03,
        bulge: 0.24,
        ridgeAmp: 0.06,
        ridgeFreq: 5,
        bone: 'Chest',
        bend: [-sx * 0.02, 0],
      });
    case 'back_lower':
      return loftGeometry({
        center: [sx * 0.06, 0, -0.115],
        y0: 1.1,
        y1: 1.32,
        radiusX: 0.055,
        radiusZ: 0.028,
        bulge: 0.22,
        ridgeAmp: 0.05,
        ridgeFreq: 5,
        bone: 'Spine',
      });
    case 'neck_side':
      return loftGeometry({
        center: [sx * 0.05, 0, -0.04],
        y0: 1.42,
        y1: 1.54,
        radiusX: 0.035,
        radiusZ: 0.032,
        bulge: 0.18,
        ridgeAmp: 0.04,
        ridgeFreq: 3,
        bone: 'Neck',
      });
    case 'back_scapula':
      return loftGeometry({
        center: [sx * 0.075, 0, -0.105],
        y0: 1.33,
        y1: 1.45,
        radiusX: 0.05,
        radiusZ: 0.028,
        bulge: 0.22,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: 'Chest',
      });
    case 'back_mid':
      return loftGeometry({
        center: [sx * 0.04, 0, -0.1],
        y0: 1.22,
        y1: 1.4,
        radiusX: 0.04,
        radiusZ: 0.028,
        bulge: 0.2,
        ridgeAmp: 0.04,
        ridgeFreq: 4,
        bone: 'Chest',
      });
    case 'chest_upper':
      return loftGeometry({
        center: [sx * 0.085, 0, 0.085],
        y0: 1.34,
        y1: 1.44,
        radiusX: 0.065,
        radiusZ: 0.04,
        bulge: 0.22,
        ridgeAmp: 0.05,
        ridgeFreq: 5,
        bone: 'Chest',
      });
    case 'chest_mid':
      return loftGeometry({
        center: [sx * 0.085, 0, 0.095],
        y0: 1.24,
        y1: 1.38,
        radiusX: 0.07,
        radiusZ: 0.042,
        bulge: 0.24,
        ridgeAmp: 0.06,
        ridgeFreq: 5,
        bone: 'Chest',
      });
    case 'chest_lower':
      return loftGeometry({
        center: [sx * 0.06, 0, 0.085],
        y0: 1.18,
        y1: 1.3,
        radiusX: 0.06,
        radiusZ: 0.035,
        bulge: 0.2,
        ridgeAmp: 0.04,
        ridgeFreq: 4,
        bone: 'Chest',
      });
    case 'shoulder_front':
      return loftGeometry({
        center: [sx * 0.2, 0, 0.03],
        y0: 1.34,
        y1: 1.48,
        radiusX: 0.043,
        radiusZ: 0.042,
        bulge: 0.26,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'shoulder_side':
      return loftGeometry({
        center: [sx * 0.235, 0, 0],
        y0: 1.33,
        y1: 1.47,
        radiusX: 0.04,
        radiusZ: 0.05,
        bulge: 0.28,
        ridgeAmp: 0.06,
        ridgeFreq: 5,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'shoulder_back':
      return loftGeometry({
        center: [sx * 0.2, 0, -0.035],
        y0: 1.33,
        y1: 1.47,
        radiusX: 0.04,
        radiusZ: 0.04,
        bulge: 0.24,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'arm_front':
      return loftGeometry({
        center: [sx * 0.22, 0, 0.03],
        y0: 1.15,
        y1: 1.4,
        radiusX: 0.036,
        radiusZ: 0.035,
        bulge: 0.24,
        ridgeAmp: 0.06,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'arm_front_inner':
      return loftGeometry({
        center: [sx * 0.205, 0, 0.045],
        y0: 1.17,
        y1: 1.38,
        radiusX: 0.03,
        radiusZ: 0.03,
        bulge: 0.2,
        ridgeAmp: 0.04,
        ridgeFreq: 3,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'arm_front_lower':
      return loftGeometry({
        center: [sx * 0.225, 0, 0.02],
        y0: 1.02,
        y1: 1.22,
        radiusX: 0.03,
        radiusZ: 0.03,
        bulge: 0.18,
        ridgeAmp: 0.04,
        ridgeFreq: 3,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'arm_back_outer':
      return loftGeometry({
        center: [sx * 0.225, 0, -0.03],
        y0: 1.16,
        y1: 1.4,
        radiusX: 0.035,
        radiusZ: 0.035,
        bulge: 0.24,
        ridgeAmp: 0.06,
        ridgeFreq: 5,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'arm_back_lower':
      return loftGeometry({
        center: [sx * 0.23, 0, -0.02],
        y0: 1.02,
        y1: 1.22,
        radiusX: 0.03,
        radiusZ: 0.03,
        bulge: 0.2,
        ridgeAmp: 0.04,
        ridgeFreq: 3,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'arm_back_inner':
      return loftGeometry({
        center: [sx * 0.205, 0, -0.04],
        y0: 1.18,
        y1: 1.4,
        radiusX: 0.032,
        radiusZ: 0.032,
        bulge: 0.2,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftUpperArm' : 'RightUpperArm',
      });
    case 'calf_inner':
      return loftGeometry({
        center: [sx * 0.085, 0, -0.04],
        y0: 0.12,
        y1: 0.48,
        radiusX: 0.038,
        radiusZ: 0.042,
        bulge: 0.3,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftLowerLeg' : 'RightLowerLeg',
      });
    case 'calf_outer':
      return loftGeometry({
        center: [sx * 0.13, 0, -0.035],
        y0: 0.12,
        y1: 0.48,
        radiusX: 0.036,
        radiusZ: 0.04,
        bulge: 0.28,
        ridgeAmp: 0.05,
        ridgeFreq: 4,
        bone: side === 'L' ? 'LeftLowerLeg' : 'RightLowerLeg',
      });
    case 'calf_deep':
      return loftGeometry({
        center: [sx * 0.107, 0, -0.02],
        y0: 0.12,
        y1: 0.42,
        radiusX: 0.032,
        radiusZ: 0.032,
        bulge: 0.2,
        ridgeAmp: 0.03,
        ridgeFreq: 3,
        bone: side === 'L' ? 'LeftLowerLeg' : 'RightLowerLeg',
      });
    case 'shin_front':
      return loftGeometry({
        center: [sx * 0.1, 0, 0.045],
        y0: 0.12,
        y1: 0.47,
        radiusX: 0.028,
        radiusZ: 0.026,
        bulge: 0.16,
        ridgeAmp: 0.04,
        ridgeFreq: 3,
        bone: side === 'L' ? 'LeftLowerLeg' : 'RightLowerLeg',
      });
    default: {
      const spec = PROPOSED_SPECS[region];
      if (!spec)
        throw new Error(`Неизвестный регион пучка "${region}": добавьте case в regionLoft или запись в PROPOSED_SPECS`);
      const paired = !['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Jaw', 'Pelvis'].includes(spec.bone);
      const bone = paired ? `${side === 'L' ? 'Left' : 'Right'}${spec.bone}` : spec.bone;
      return loftGeometry({
        center: [sx * spec.x, 0, spec.z],
        y0: spec.y0,
        y1: spec.y1,
        radiusX: spec.rx,
        radiusZ: spec.rz,
        bulge: spec.bulge ?? 0.16,
        ridgeAmp: spec.ridgeAmp ?? 0.05,
        ridgeFreq: spec.ridgeFreq ?? 4,
        rings: spec.rings ?? 8,
        segments: spec.segments ?? 12,
        bend: [sx * (spec.bendX ?? 0), spec.bendZ ?? 0],
        bone,
      });
    }
  }
}

function buildMuscleLoft(region) {
  // Центральные/парные регионы: Chest, Spine-эректоры, traps — двусторонние; glutes — парные.
  let base = regionLoft(region, 'R');
  return mirrorInto(base);
}

// ── GLB-контейнер ───────────────────────────────────────────────────────
function pad4(n) {
  return (4 - (n % 4)) % 4;
}

class GlbBuilder {
  constructor() {
    this.json = {
      asset: { version: '2.0', generator: 'BodyBuildHealth biomechanics generator (Node.js, no Python)' },
      scene: 0,
      scenes: [{ name: 'AnatomyScene', nodes: [] }],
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
    this.bin = []; // Buffer chunks
    this.binLength = 0;
  }
  addBufferView(bytes, target) {
    const pad = pad4(this.binLength);
    if (pad) {
      this.bin.push(Buffer.alloc(pad));
      this.binLength += pad;
    }
    const offset = this.binLength;
    // ВАЖНО: Buffer.from(typedArray) копирует ПОЭЛЕМЕНТНО (Float32→1 байт!),
    // поэтому для TypedArray берём сырой срез его ArrayBuffer.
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
  /** Добавляет PNG-текстуру (embedded) с repeat-сэмплером; возвращает индекс texture. */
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
  addMaterial(name, color, roughness = 0.55, metallic = 0.0, opts = {}) {
    const idx = this.json.materials.length;
    this.json.materials.push({
      name,
      pbrMetallicRoughness: {
        baseColorFactor: [color[0], color[1], color[2], opts.alpha ?? 1],
        metallicFactor: metallic,
        roughnessFactor: roughness,
      },
      ...(opts.normalTexture != null
        ? { normalTexture: { index: opts.normalTexture, scale: opts.normalScale ?? 0.8 } }
        : {}),
      ...(opts.alpha != null && opts.alpha < 1 ? { alphaMode: 'BLEND' } : {}),
      doubleSided: true,
    });
    return idx;
  }
  addSkinnedMesh(name, geometry, materialIndex, jointNames) {
    const pos = new Float32Array(geometry.positions);
    const nrm = new Float32Array(geometry.normals);
    const idx = geometry.indices;
    let min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], pos[i + k]);
        max[k] = Math.max(max[k], pos[i + k]);
      }
    }
    const jointIndexByName = Object.fromEntries(jointNames.map((n, i) => [n, i]));
    const joints = new Uint8Array((pos.length / 3) * 4);
    const weights = new Float32Array((pos.length / 3) * 4);
    for (let v = 0; v < pos.length / 3; v++) {
      const bone = geometry.joints[v] || jointNames[0];
      const boneIdx = jointIndexByName[bone];
      if (boneIdx == null) throw new Error(`addSkinnedMesh(${name}): неизвестная кость "${bone}"`);
      joints[v * 4] = boneIdx;
      weights[v * 4] = 1;
    }
    const is16 = pos.length / 3 < 65535;
    const indices = is16 ? new Uint16Array(idx) : new Uint32Array(idx);
    const posAcc = this.addAccessor(pos, 'VEC3', 5126, { min, max, target: 34962 });
    const nrmAcc = this.addAccessor(nrm, 'VEC3', 5126, { target: 34962 });
    const uvArr = new Float32Array(
      geometry.uvs && geometry.uvs.length === (pos.length / 3) * 2
        ? geometry.uvs
        : new Float32Array((pos.length / 3) * 2),
    );
    const uvAcc = this.addAccessor(uvArr, 'VEC2', 5126, { target: 34962 });
    const jntAcc = this.addAccessor(joints, 'VEC4', 5121, { target: 34962 });
    const wgtAcc = this.addAccessor(weights, 'VEC4', 5126, { target: 34962 });
    const idxAcc = this.addAccessor(indices, 'SCALAR', is16 ? 5123 : 5125, { target: 34963 });
    this.json.meshes.push({
      name,
      primitives: [
        {
          attributes: {
            POSITION: posAcc,
            NORMAL: nrmAcc,
            TEXCOORD_0: uvAcc,
            JOINTS_0: jntAcc,
            WEIGHTS_0: wgtAcc,
          },
          indices: idxAcc,
          material: materialIndex,
        },
      ],
    });
    const meshIndex = this.json.meshes.length - 1;
    return meshIndex;
  }
  toGlb() {
    // BIN-буфер.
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

function buildAnatomyGlb() {
  const g = new GlbBuilder();
  const jointNames = BONES.map((b) => b.name);
  const boneIndex = Object.fromEntries(jointNames.map((n, i) => [n, i]));

  // 1. Ноды: корень сцены → AnatomyRig → кости (иерархия).
  const rigNodeIdx = 0;
  g.json.nodes.push({ name: 'AnatomyRig', children: [] });
  g.json.scenes[0].nodes.push(rigNodeIdx);
  const jointNodeIdx = {};
  const bonePosByName = Object.fromEntries(BONES.map((b) => [b.name, b.pos]));
  for (const bone of BONES) {
    const nodeIdx = g.json.nodes.length;
    jointNodeIdx[bone.name] = nodeIdx;
    // glTF node.translation ЛОКАЛЬНАЯ относительно родителя (bind-поза: абсолютные позиции
    // получаются суммированием по иерархии), иначе мир уезжает кумулятивно.
    const parentPos = bone.parent ? bonePosByName[bone.parent] : [0, 0, 0];
    const local = [bone.pos[0] - parentPos[0], bone.pos[1] - parentPos[1], bone.pos[2] - parentPos[2]];
    g.json.nodes.push({ name: bone.name, translation: local, children: [] });
  }
  // Родительские связи.
  for (const bone of BONES) {
    const parentNode = bone.parent ? jointNodeIdx[bone.parent] : rigNodeIdx;
    g.json.nodes[parentNode].children.push(jointNodeIdx[bone.name]);
  }
  // Инверсные bind-матрицы (translate -pos).
  const ibm = new Float32Array(BONES.length * 16);
  BONES.forEach((b, i) => {
    const m = new Float32Array(16);
    m[0] = 1;
    m[5] = 1;
    m[10] = 1;
    m[15] = 1;
    m[12] = -b.pos[0];
    m[13] = -b.pos[1];
    m[14] = -b.pos[2];
    ibm.set(m, i * 16);
  });
  const ibmAcc = g.addAccessor(ibm, 'MAT4', 5126, { count: BONES.length });
  g.json.skins.push({
    name: 'AnatomySkin',
    joints: BONES.map((b) => jointNodeIdx[b.name]),
    inverseBindMatrices: ibmAcc,
    skeleton: jointNodeIdx['Hips'],
  });

  const addMeshNode = (name, meshIdx, skin = true) => {
    const node = { name, mesh: meshIdx };
    if (skin) node.skin = 0;
    const idx = g.json.nodes.length;
    g.json.nodes.push(node);
    g.json.nodes[rigNodeIdx].children.push(idx);
  };

  // ── PBR normal maps (embedded PNG, tileable): волокна мышц, кожа, кость ──
  const fiberTex = g.addTexturePng('muscle_fiber_normal', fiberNormalPng());
  const skinTex = g.addTexturePng('skin_microrelief_normal', skinNormalPng());
  const boneTex = g.addTexturePng('bone_striation_normal', boneNormalPng());

  // 2. Тело (кожа, полупрозрачная в комбинированном режиме): органические поверхности.
  const skinMat = g.addMaterial('pbr_skin_athlete', [0.72, 0.52, 0.42], 0.62, 0.0, {
    normalTexture: skinTex,
    normalScale: 0.45,
  });
  const bodyParts = [
    loftGeometry({
      center: [0, 0, 0],
      y0: 0.92,
      y1: 1.46,
      radiusX: 0.155,
      radiusZ: 0.105,
      bulge: 0.12,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 14,
      segments: 20,
      bone: 'Chest',
    }),
    loftGeometry({
      center: [0, 0, 0.02],
      y0: 1.48,
      y1: 1.74,
      radiusX: 0.085,
      radiusZ: 0.095,
      bulge: 0.18,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 10,
      segments: 18,
      bone: 'Head',
    }),
    loftGeometry({
      center: [0.215, 0, 0],
      y0: 0.98,
      y1: 1.44,
      radiusX: 0.048,
      radiusZ: 0.05,
      bulge: 0.12,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 12,
      segments: 14,
      bone: 'RightUpperArm',
    }),
    loftGeometry({
      center: [-0.215, 0, 0],
      y0: 0.98,
      y1: 1.44,
      radiusX: 0.048,
      radiusZ: 0.05,
      bulge: 0.12,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 12,
      segments: 14,
      bone: 'LeftUpperArm',
    }),
    loftGeometry({
      center: [0.1, 0, 0],
      y0: 0.11,
      y1: 0.95,
      radiusX: 0.075,
      radiusZ: 0.08,
      bulge: 0.14,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 16,
      segments: 16,
      bone: 'RightUpperLeg',
    }),
    loftGeometry({
      center: [-0.1, 0, 0],
      y0: 0.11,
      y1: 0.95,
      radiusX: 0.075,
      radiusZ: 0.08,
      bulge: 0.14,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 16,
      segments: 16,
      bone: 'LeftUpperLeg',
    }),
    loftGeometry({
      center: [0.1, 0, 0.06],
      y0: 0.015,
      y1: 0.1,
      radiusX: 0.055,
      radiusZ: 0.13,
      bulge: 0.08,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 6,
      segments: 12,
      bone: 'RightFoot',
    }),
    loftGeometry({
      center: [-0.1, 0, 0.06],
      y0: 0.015,
      y1: 0.1,
      radiusX: 0.055,
      radiusZ: 0.13,
      bulge: 0.08,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 6,
      segments: 12,
      bone: 'LeftFoot',
    }),
    // Новые области полного тела: таз, шея/челюсть, ключицы/лопатки, предплечья/кисти/пальцы, стопы/пальцы.
    loftGeometry({
      center: [0, 0, 0],
      y0: 0.87,
      y1: 1.0,
      radiusX: 0.148,
      radiusZ: 0.098,
      bulge: 0.08,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 8,
      segments: 18,
      bone: 'Pelvis',
    }),
    loftGeometry({
      center: [0, 0, 0.005],
      y0: 1.43,
      y1: 1.53,
      radiusX: 0.054,
      radiusZ: 0.058,
      bulge: 0.08,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 8,
      segments: 14,
      bone: 'Neck',
    }),
    loftGeometry({
      center: [0, 0, 0.058],
      y0: 1.48,
      y1: 1.59,
      radiusX: 0.06,
      radiusZ: 0.056,
      bulge: 0.1,
      ridgeAmp: 0.0,
      ridgeFreq: 1,
      rings: 8,
      segments: 14,
      bone: 'Jaw',
    }),
  ];
  addPairLofts(bodyParts, 'Clavicle', {
    x: 0.078,
    z: 0.05,
    y0: 1.4,
    y1: 1.46,
    rx: 0.058,
    rz: 0.024,
    bulge: 0.08,
    rings: 6,
    segments: 10,
  });
  addPairLofts(bodyParts, 'Scapula', {
    x: 0.115,
    z: -0.09,
    y0: 1.27,
    y1: 1.44,
    rx: 0.05,
    rz: 0.026,
    bulge: 0.1,
    rings: 8,
    segments: 12,
  });
  addPairLofts(bodyParts, 'Forearm', {
    x: 0.232,
    z: 0,
    y0: 0.9,
    y1: 1.03,
    rx: 0.036,
    rz: 0.04,
    bulge: 0.1,
    rings: 8,
    segments: 12,
  });
  addPairLofts(bodyParts, 'Hand', {
    x: 0.24,
    z: 0.012,
    y0: 0.83,
    y1: 0.925,
    rx: 0.03,
    rz: 0.043,
    bulge: 0.1,
    rings: 8,
    segments: 12,
  });
  addPairLofts(bodyParts, 'Fingers2', {
    x: 0.24,
    z: 0.012,
    y0: 0.76,
    y1: 0.84,
    rx: 0.026,
    rz: 0.036,
    bulge: 0.06,
    rings: 6,
    segments: 10,
  });
  addPairLofts(bodyParts, 'Thumb2', {
    x: 0.274,
    z: 0.04,
    y0: 0.79,
    y1: 0.875,
    rx: 0.014,
    rz: 0.018,
    bulge: 0.08,
    rings: 6,
    segments: 8,
  });
  addPairLofts(bodyParts, 'FootArch', {
    x: 0.1,
    z: 0.025,
    y0: 0.02,
    y1: 0.075,
    rx: 0.04,
    rz: 0.055,
    bulge: 0.06,
    rings: 6,
    segments: 10,
  });
  addPairLofts(bodyParts, 'Toe', {
    x: 0.1,
    z: 0.2,
    y0: 0.012,
    y1: 0.058,
    rx: 0.05,
    rz: 0.055,
    bulge: 0.06,
    rings: 6,
    segments: 12,
  });
  const bodyGeo = mergeLofts(bodyParts);
  addMeshNode('body_skin_surface', g.addSkinnedMesh('body_skin_surface', bodyGeo, skinMat, jointNames));

  // 3. Скелет (условные анатомические контуры костей, PBR).
  const boneMat = g.addMaterial('pbr_skeleton_ivory', [0.86, 0.82, 0.72], 0.48, 0.05, {
    normalTexture: boneTex,
    normalScale: 0.5,
  });
  const boneParts = [
    loftGeometry({
      center: [0, 0, 0.0],
      y0: 1.0,
      y1: 1.46,
      radiusX: 0.032,
      radiusZ: 0.03,
      bulge: 0.1,
      ridgeAmp: 0.02,
      ridgeFreq: 4,
      rings: 12,
      segments: 8,
      bone: 'Spine',
    }),
    loftGeometry({
      center: [0.215, 0, 0],
      y0: 1.14,
      y1: 1.43,
      radiusX: 0.016,
      radiusZ: 0.016,
      bulge: 0.08,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 8,
      segments: 8,
      bone: 'RightUpperArm',
    }),
    loftGeometry({
      center: [-0.215, 0, 0],
      y0: 1.14,
      y1: 1.43,
      radiusX: 0.016,
      radiusZ: 0.016,
      bulge: 0.08,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 8,
      segments: 8,
      bone: 'LeftUpperArm',
    }),
    loftGeometry({
      center: [0.1, 0, 0],
      y0: 0.52,
      y1: 0.94,
      radiusX: 0.02,
      radiusZ: 0.02,
      bulge: 0.06,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 8,
      segments: 8,
      bone: 'RightUpperLeg',
    }),
    loftGeometry({
      center: [-0.1, 0, 0],
      y0: 0.52,
      y1: 0.94,
      radiusX: 0.02,
      radiusZ: 0.02,
      bulge: 0.06,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 8,
      segments: 8,
      bone: 'LeftUpperLeg',
    }),
    loftGeometry({
      center: [0.1, 0, 0],
      y0: 0.1,
      y1: 0.52,
      radiusX: 0.014,
      radiusZ: 0.014,
      bulge: 0.05,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 8,
      segments: 8,
      bone: 'RightLowerLeg',
    }),
    loftGeometry({
      center: [-0.1, 0, 0],
      y0: 0.1,
      y1: 0.52,
      radiusX: 0.014,
      radiusZ: 0.014,
      bulge: 0.05,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 8,
      segments: 8,
      bone: 'LeftLowerLeg',
    }),
    // Новые костные контуры полного тела.
    loftGeometry({
      center: [0, 0, 0.02],
      y0: 1.52,
      y1: 1.7,
      radiusX: 0.06,
      radiusZ: 0.07,
      bulge: 0.1,
      ridgeAmp: 0.02,
      ridgeFreq: 3,
      rings: 8,
      segments: 10,
      bone: 'Head',
    }),
    loftGeometry({
      center: [0, 0, 0.005],
      y0: 1.43,
      y1: 1.53,
      radiusX: 0.026,
      radiusZ: 0.028,
      bulge: 0.06,
      ridgeAmp: 0.02,
      ridgeFreq: 3,
      rings: 6,
      segments: 8,
      bone: 'Neck',
    }),
    loftGeometry({
      center: [0, 0, 0.06],
      y0: 1.49,
      y1: 1.58,
      radiusX: 0.04,
      radiusZ: 0.034,
      bulge: 0.08,
      ridgeAmp: 0.02,
      ridgeFreq: 2,
      rings: 6,
      segments: 8,
      bone: 'Jaw',
    }),
    loftGeometry({
      center: [0, 0, 0],
      y0: 0.89,
      y1: 1.0,
      radiusX: 0.11,
      radiusZ: 0.062,
      bulge: 0.08,
      ridgeAmp: 0.02,
      ridgeFreq: 3,
      rings: 8,
      segments: 12,
      bone: 'Pelvis',
    }),
  ];
  addPairLofts(boneParts, 'Clavicle', {
    x: 0.075,
    z: 0.045,
    y0: 1.415,
    y1: 1.445,
    rx: 0.045,
    rz: 0.012,
    bulge: 0.06,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 5,
    segments: 8,
  });
  addPairLofts(boneParts, 'Scapula', {
    x: 0.115,
    z: -0.085,
    y0: 1.29,
    y1: 1.43,
    rx: 0.036,
    rz: 0.014,
    bulge: 0.08,
    ridgeAmp: 0.02,
    ridgeFreq: 3,
    rings: 6,
    segments: 10,
  });
  addPairLofts(boneParts, 'Forearm', {
    x: 0.232,
    z: 0,
    y0: 0.92,
    y1: 1.12,
    rx: 0.016,
    rz: 0.016,
    bulge: 0.05,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 8,
    segments: 8,
  });
  addPairLofts(boneParts, 'Hand', {
    x: 0.24,
    z: 0.012,
    y0: 0.85,
    y1: 0.94,
    rx: 0.016,
    rz: 0.028,
    bulge: 0.05,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 6,
    segments: 8,
  });
  addPairLofts(boneParts, 'Fingers2', {
    x: 0.24,
    z: 0.012,
    y0: 0.77,
    y1: 0.85,
    rx: 0.012,
    rz: 0.02,
    bulge: 0.04,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 5,
    segments: 8,
  });
  addPairLofts(boneParts, 'Thumb2', {
    x: 0.274,
    z: 0.04,
    y0: 0.8,
    y1: 0.88,
    rx: 0.008,
    rz: 0.01,
    bulge: 0.04,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 4,
    segments: 6,
  });
  addPairLofts(boneParts, 'Foot', {
    x: 0.1,
    z: 0.07,
    y0: 0.03,
    y1: 0.08,
    rx: 0.025,
    rz: 0.1,
    bulge: 0.06,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 5,
    segments: 10,
  });
  addPairLofts(boneParts, 'FootArch', {
    x: 0.1,
    z: 0.025,
    y0: 0.03,
    y1: 0.07,
    rx: 0.02,
    rz: 0.04,
    bulge: 0.04,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 4,
    segments: 8,
  });
  addPairLofts(boneParts, 'Toe', {
    x: 0.1,
    z: 0.19,
    y0: 0.025,
    y1: 0.055,
    rx: 0.022,
    rz: 0.04,
    bulge: 0.04,
    ridgeAmp: 0.02,
    ridgeFreq: 2,
    rings: 4,
    segments: 8,
  });
  addMeshNode('skeleton_frame', g.addSkinnedMesh('skeleton_frame', mergeLofts(boneParts), boneMat, jointNames));

  // 4. Мышечные пучки: каждый — отдельный именованный sub-mesh + собственный PBR-материал.
  for (const [bundleId, group, , , region] of MUSCLES) {
    const geo = buildMuscleLoft(region);
    const color = GROUP_COLORS[group] ?? [0.7, 0.25, 0.22];
    const mat = g.addMaterial(`pbr_muscle_${bundleId}`, color, 0.5, 0.0, {
      normalTexture: fiberTex,
      normalScale: 0.95,
    });
    const meshIdx = g.addSkinnedMesh(`muscle_${bundleId}`, geo, mat, jointNames);
    addMeshNode(`muscle_${bundleId}`, meshIdx);
  }
  return g.toGlb();
}

function buildEquipmentGlb() {
  const g = new GlbBuilder();
  g.json.scenes[0].nodes.push(0);
  g.json.nodes.push({ name: 'EquipmentAtlas', children: [] });
  const addMesh = (name, lofts, color, rough = 0.4, metal = 0.6) => {
    const geo = mergeLofts(lofts);
    const mat = g.addMaterial(`pbr_${name}`, color, rough, metal);
    const pos = new Float32Array(geo.positions);
    const nrm = new Float32Array(geo.normals);
    let min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3)
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], pos[i + k]);
        max[k] = Math.max(max[k], pos[i + k]);
      }
    const posAcc = g.addAccessor(pos, 'VEC3', 5126, { min, max, target: 34962 });
    const nrmAcc = g.addAccessor(nrm, 'VEC3', 5126, { target: 34962 });
    const idx = new Uint16Array(geo.indices);
    const idxAcc = g.addAccessor(idx, 'SCALAR', 5123, { target: 34963 });
    g.json.meshes.push({
      name,
      primitives: [{ attributes: { POSITION: posAcc, NORMAL: nrmAcc }, indices: idxAcc, material: mat }],
    });
    const nodeIdx = g.json.nodes.length;
    g.json.nodes.push({ name, mesh: g.json.meshes.length - 1 });
    g.json.nodes[0].children.push(nodeIdx);
  };
  // Олимпийский гриф (Z = длина 2.2 м, органические насечки/втулки).
  addMesh(
    'equip_barbell',
    [
      loftGeometry({
        center: [0, 0, 0],
        y0: -1.1,
        y1: 1.1,
        radiusX: 0.014,
        radiusZ: 0.014,
        bulge: 0.05,
        ridgeAmp: 0.25,
        ridgeFreq: 18,
        rings: 16,
        segments: 10,
      }),
    ],
    [0.62, 0.65, 0.68],
    0.28,
    0.9,
  );
  addMesh(
    'equip_plate_450',
    [
      loftGeometry({
        center: [0, 0, 0],
        y0: -0.025,
        y1: 0.025,
        radiusX: 0.225,
        radiusZ: 0.225,
        bulge: 0.06,
        ridgeAmp: 0.0,
        ridgeFreq: 1,
        rings: 6,
        segments: 24,
      }),
    ],
    [0.18, 0.19, 0.22],
    0.42,
    0.5,
  );
  addMesh(
    'equip_dumbbell',
    [
      loftGeometry({
        center: [0, 0, 0],
        y0: -0.16,
        y1: 0.16,
        radiusX: 0.018,
        radiusZ: 0.018,
        bulge: 0.05,
        ridgeAmp: 0.2,
        ridgeFreq: 10,
        rings: 8,
        segments: 8,
      }),
      loftGeometry({
        center: [0, 0, -0.09],
        y0: -0.07,
        y1: 0.07,
        radiusX: 0.07,
        radiusZ: 0.07,
        bulge: 0.1,
        ridgeAmp: 0.0,
        ridgeFreq: 1,
        rings: 6,
        segments: 12,
      }),
      loftGeometry({
        center: [0, 0, 0.09],
        y0: -0.07,
        y1: 0.07,
        radiusX: 0.07,
        radiusZ: 0.07,
        bulge: 0.1,
        ridgeAmp: 0.0,
        ridgeFreq: 1,
        rings: 6,
        segments: 12,
      }),
    ],
    [0.22, 0.23, 0.25],
    0.45,
    0.6,
  );
  addMesh(
    'equip_bench_pad',
    [
      loftGeometry({
        center: [0, 0.42, 0],
        y0: -0.6,
        y1: 0.6,
        radiusX: 0.16,
        radiusZ: 0.055,
        bulge: 0.05,
        ridgeAmp: 0.01,
        ridgeFreq: 2,
        rings: 8,
        segments: 14,
      }),
    ],
    [0.08, 0.1, 0.14],
    0.62,
    0.05,
  );
  addMesh(
    'equip_cable_stack',
    [
      loftGeometry({
        center: [0, 0.75, 0],
        y0: -0.75,
        y1: 0.75,
        radiusX: 0.09,
        radiusZ: 0.12,
        bulge: 0.04,
        ridgeAmp: 0.1,
        ridgeFreq: 8,
        rings: 12,
        segments: 14,
      }),
    ],
    [0.2, 0.22, 0.26],
    0.5,
    0.45,
  );
  return g.toGlb();
}

function buildManifest() {
  return {
    schemaVersion: '1.0',
    asset: {
      model: 'models/anatomy_athlete.glb',
      equipmentModel: 'models/equipment_atlas.glb',
      upAxis: 'Y',
      units: 'meters',
      generator: 'scripts/build-biomechanics-assets.mjs (Node.js, no Python)',
      license:
        'Reference rig synthesized for BodyBuildHealth; anatomical nomenclature compatible with Z-Anatomy / BodyParts3D (CC-BY-SA 4.0 attribution preserved for any external HD replacement).',
      hdPack:
        'Optional HD pack: replace with Z-Anatomy/BodyParts3D mesh + Draco geometry compression + KTX2/Basis textures; keep bone names/sub-mesh names from this manifest.',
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
      Bench: ['equip_bench_pad'],
      CableStack: ['equip_cable_stack'],
    },
    budget: { maxModelBytes: 35 * 1024 * 1024, maxRuntimeMemMB: 400 },
  };
}

// ── Запись файлов ───────────────────────────────────────────────────────
const manifest = buildManifest();
const manifestJson = JSON.stringify(manifest, null, 2);
for (const rel of [
  'src/data/biomechanics/anatomy-rig-manifest.json',
  'public/biomechanics/anatomy_rig_manifest.json',
]) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, manifestJson, 'utf8');
}
const anatomy = buildAnatomyGlb();
const anatomyPath = join(root, 'public/models/anatomy_athlete.glb');
mkdirSync(dirname(anatomyPath), { recursive: true });
writeFileSync(anatomyPath, anatomy);
const equipment = buildEquipmentGlb();
const equipmentPath = join(root, 'public/models/equipment_atlas.glb');
writeFileSync(equipmentPath, equipment);
console.log(`[biomechanics] manifest: ${manifest.rig.bones.length} bones, ${manifest.muscleBundles.length} bundles`);
console.log(`[biomechanics] anatomy_athlete.glb: ${(statSync(anatomyPath).size / 1048576).toFixed(2)} MB`);
console.log(`[biomechanics] equipment_atlas.glb: ${(statSync(equipmentPath).size / 1048576).toFixed(2)} MB`);
