/**
 * arm-muscles-glb.test.ts — контракт локального ассета `public/models/arm-muscles.glb`
 * после сжатия: EXT_meshopt_compression + KHR_mesh_quantization (позиции — EXPONENTIAL
 * float32 fallback, нормали — OCTAHEDRAL int8, индексы — TRIANGLES uint16), без transform
 * на узлах, 120 мешей, ≤ 4 МБ. Проверяет структуру GLB/буферов/accessor-bounds, декодирование
 * потоков настоящим MeshoptDecoder и загрузку THREE.GLTFLoader 0.160.1 с декодером.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import armMusclesMeta from '../../../data/biomechanics/arm-muscles-meta.json';
import { parseArmMuscleMeshName } from '../../../data/biomechanics/arm-muscle-meshes';

const meta = armMusclesMeta as unknown as {
  meshCount: number;
  triangles: number;
  vertices: number;
  fileBytes: number;
  anchors: Record<string, [number, number, number]>;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  meshes: Array<{ name: string; group: 'muscle' | 'bone'; triangles: number; vertices: number }>;
};

const GLB_PATH = resolve(process.cwd(), 'public/models/arm-muscles.glb');

interface GlbView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  target?: number;
  extensions?: {
    EXT_meshopt_compression?: {
      buffer: number;
      byteOffset?: number;
      byteLength: number;
      byteStride: number;
      count: number;
      mode: string;
      filter?: string;
    };
  };
}
interface GlbAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
}
interface GlbJson {
  asset: { version: string; generator?: string };
  nodes: Array<Record<string, unknown>>;
  meshes: Array<{ name: string; primitives: Array<{ attributes: Record<string, number>; indices: number }> }>;
  materials: Array<{ name: string }>;
  accessors: GlbAccessor[];
  bufferViews: GlbView[];
  buffers: Array<{ byteLength: number; uri?: string; extensions?: Record<string, { fallback?: boolean }> }>;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  images?: unknown[];
  textures?: unknown[];
}

interface ParsedGlb {
  buf: Buffer;
  json: GlbJson;
  jsonLen: number;
  binOffset: number;
  bin: Buffer;
}

function parseGlb(): ParsedGlb {
  const buf = readFileSync(GLB_PATH);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // glTF
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  const jsonLen = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // JSON
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as GlbJson;
  const binOffset = 20 + jsonLen;
  expect(buf.readUInt32LE(binOffset + 4)).toBe(0x004e4942); // BIN
  const binLen = buf.readUInt32LE(binOffset);
  expect(binOffset + 8 + binLen).toBe(buf.length);
  const bin = buf.subarray(binOffset + 8);
  return { buf, json, jsonLen, binOffset, bin };
}

const parsed = parseGlb();

describe('arm-muscles.glb: EXT_meshopt_compression + KHR_mesh_quantization', () => {
  it('файл ≤ 4 МБ, расширения объявлены, 120 мешей/узлов с identity-трансформом, meta согласована', () => {
    const { buf, json } = parsed;
    const size = statSync(GLB_PATH).size;
    expect(size).toBe(buf.length);
    expect(size).toBeGreaterThan(500_000);
    expect(size).toBeLessThanOrEqual(4 * 1024 * 1024); // цель — заметно меньше прежних 9.48 МБ
    expect(meta.fileBytes).toBe(size);

    expect(json.asset.version).toBe('2.0');
    expect(json.extensionsUsed).toEqual(expect.arrayContaining(['EXT_meshopt_compression', 'KHR_mesh_quantization']));
    expect(json.extensionsRequired).toEqual(
      expect.arrayContaining(['EXT_meshopt_compression', 'KHR_mesh_quantization']),
    );
    expect(json.images ?? []).toEqual([]);
    expect(json.textures ?? []).toEqual([]);
    expect(json.materials.map((m) => m.name)).toEqual(['muscle', 'bone']);

    // 120 мешей, имена и стороны парсятся как раньше, meta совпадает.
    expect(json.meshes).toHaveLength(120);
    expect(json.meshes).toHaveLength(meta.meshCount);
    expect(json.nodes).toHaveLength(120);
    expect(json.meshes.map((m) => m.name).sort()).toEqual(meta.meshes.map((m) => m.name).sort());
    for (let i = 0; i < json.meshes.length; i++) {
      const mesh = json.meshes[i];
      const node = json.nodes[i];
      expect(parseArmMuscleMeshName(mesh.name), mesh.name).not.toBeNull();
      expect(node.name).toBe(mesh.name);
      expect(node.mesh).toBe(i);
      // SDK-потребители клонируют меши и переписывают position/scale — узлы обязаны быть identity.
      for (const key of ['translation', 'rotation', 'scale', 'matrix']) {
        expect(node[key], `${mesh.name}.${key}`).toBeUndefined();
      }
    }
    // Якоря и границы meta — конечные числа, модель в метрах.
    for (const key of ['shoulder_r', 'elbow_r', 'wrist_r', 'shoulder_l', 'elbow_l', 'wrist_l']) {
      const a = meta.anchors[key];
      expect(a).toHaveLength(3);
      expect(
        a.every((v) => Number.isFinite(v)),
        key,
      ).toBe(true);
    }
    expect(meta.bounds.min.every((v) => Number.isFinite(v))).toBe(true);
    expect(meta.bounds.max.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('буферы/views/accessors валидны: 2 буфера (сжатый + fallback), точные bounds, режимы и фильтры', () => {
    const { json } = parsed;
    const ext = 'EXT_meshopt_compression';
    // buffer 0 — реальный BIN (сжатые потоки), buffer 1 — виртуальный fallback без данных и URI.
    expect(json.buffers).toHaveLength(2);
    expect(json.buffers[0].byteLength).toBeGreaterThan(0);
    expect(json.buffers[0].byteLength).toBe(parsed.bin.length);
    expect(json.buffers[0].uri).toBeUndefined();
    expect(json.buffers[1].byteLength).toBeGreaterThan(0);
    expect(json.buffers[1].uri).toBeUndefined();
    expect(json.buffers[1].extensions?.[ext]?.fallback).toBe(true);
    expect(json.buffers[0].extensions).toBeUndefined();

    expect(json.bufferViews).toHaveLength(120 * 3);
    expect(json.accessors).toHaveLength(120 * 3);
    const metaByName = new Map(meta.meshes.map((m) => [m.name, m]));
    let totalTris = 0;
    let totalVerts = 0;

    for (const mesh of json.meshes) {
      const m = metaByName.get(mesh.name);
      expect(m, mesh.name).toBeDefined();
      expect(mesh.primitives).toHaveLength(1);
      const prim = mesh.primitives[0];
      const pos = json.accessors[prim.attributes.POSITION];
      const nrm = json.accessors[prim.attributes.NORMAL];
      const idx = json.accessors[prim.indices];
      const posView = json.bufferViews[pos.bufferView!];
      const nrmView = json.bufferViews[nrm.bufferView!];
      const idxView = json.bufferViews[idx.bufferView!];

      // POSITION: float32 VEC3 (EXPONENTIAL-фильтр), min/max конечны и охватывают диапазон.
      expect(pos.componentType).toBe(5126);
      expect(pos.type).toBe('VEC3');
      expect(pos.normalized).toBeFalsy();
      expect(pos.count).toBe(m!.vertices);
      expect(pos.min).toHaveLength(3);
      expect(pos.max).toHaveLength(3);
      for (let k = 0; k < 3; k++) {
        expect(Number.isFinite(pos.min![k]), `${mesh.name} pos min`).toBe(true);
        expect(Number.isFinite(pos.max![k]), `${mesh.name} pos max`).toBe(true);
        expect(pos.min![k]).toBeLessThan(pos.max![k]);
        expect(pos.min![k]).toBeGreaterThanOrEqual(meta.bounds.min[k] - 1e-3);
        expect(pos.max![k]).toBeLessThanOrEqual(meta.bounds.max[k] + 1e-3);
      }
      const posExt = posView.extensions?.[ext];
      expect(posView.buffer).toBe(1);
      expect(posView.target).toBe(34962);
      expect(posView.byteStride).toBe(12);
      expect(posView.byteLength).toBe(12 * pos.count);
      expect(posExt).toMatchObject({
        buffer: 0,
        mode: 'ATTRIBUTES',
        byteStride: 12,
        count: pos.count,
        filter: 'EXPONENTIAL',
      });
      expect(posExt!.byteOffset! % 4).toBe(0);

      // NORMAL: KHR_mesh_quantization — BYTE normalized VEC3, stride 4, OCTAHEDRAL-фильтр.
      expect(nrm.componentType).toBe(5120);
      expect(nrm.type).toBe('VEC3');
      expect(nrm.normalized).toBe(true);
      expect(nrm.count).toBe(pos.count);
      const nrmExt = nrmView.extensions?.[ext];
      expect(nrmView.buffer).toBe(1);
      expect(nrmView.target).toBe(34962);
      expect(nrmView.byteStride).toBe(4);
      expect(nrmView.byteLength).toBe(4 * nrm.count);
      expect(nrmExt).toMatchObject({
        buffer: 0,
        mode: 'ATTRIBUTES',
        byteStride: 4,
        count: nrm.count,
        filter: 'OCTAHEDRAL',
      });
      expect(nrmExt!.byteOffset! % 4).toBe(0);

      // Индексы: uint16 SCALAR, TRIANGLES; byteStride только в extension (схема glTF).
      expect(idx.componentType).toBe(5123);
      expect(idx.type).toBe('SCALAR');
      expect(idx.count).toBe(m!.triangles * 3);
      expect(idxView.byteStride).toBeUndefined();
      const idxExt = idxView.extensions?.[ext];
      expect(idxView.buffer).toBe(1);
      expect(idxView.target).toBe(34963);
      expect(idxView.byteLength).toBe(2 * idx.count);
      expect(idxExt).toMatchObject({ buffer: 0, mode: 'TRIANGLES', byteStride: 2, count: idx.count });
      expect(idxExt!.filter).toBeUndefined();
      expect(idxExt!.byteOffset! % 4).toBe(0);

      // Сжатые диапазоны лежат в buffer 0 и не пересекают его границу.
      for (const view of [posView, nrmView, idxView]) {
        const e = view.extensions![ext]!;
        expect(e.buffer).toBe(0);
        expect(e.byteOffset! + e.byteLength).toBeLessThanOrEqual(json.buffers[0].byteLength);
        expect(e.byteLength).toBeGreaterThan(0);
      }
      // Fallback-диапазоны лежат в buffer 1 и не пересекают его границу.
      for (const view of [posView, nrmView, idxView]) {
        expect(view.byteOffset! + view.byteLength).toBeLessThanOrEqual(json.buffers[1].byteLength);
      }
      totalTris += idx.count / 3;
      totalVerts += pos.count;
    }
    expect(totalTris).toBe(meta.triangles);
    expect(totalVerts).toBe(meta.vertices);
  });

  it('MeshoptDecoder декодирует все потоки: без NaN, границы/индексы/нормали валидны', async () => {
    const { json } = parsed;
    const ext = 'EXT_meshopt_compression';
    await expect(MeshoptDecoder.ready).resolves.toBeUndefined();
    expect(MeshoptDecoder.supported).toBe(true);
    let checkedVerts = 0;
    let checkedTris = 0;
    for (const mesh of json.meshes) {
      const prim = mesh.primitives[0];
      const pos = json.accessors[prim.attributes.POSITION];
      const nrm = json.accessors[prim.attributes.NORMAL];
      const idx = json.accessors[prim.indices];
      const decode = (accessor: GlbAccessor, byteStride: number) => {
        const view = json.bufferViews[accessor.bufferView!];
        const e = view.extensions![ext]!;
        const source = parsed.bin.subarray(e.byteOffset! || 0, (e.byteOffset! || 0) + e.byteLength);
        const target = new Uint8Array(e.count * e.byteStride);
        MeshoptDecoder.decodeGltfBuffer(target, e.count, e.byteStride, source, e.mode, e.filter);
        expect(target.length).toBe(byteStride * accessor.count);
        return target;
      };

      // POSITION → float32 VEC3: все значения конечны, min/max совпадают с accessor.
      const posBytes = decode(pos, 12);
      const posF = new Float32Array(posBytes.buffer, posBytes.byteOffset, pos.count * 3);
      const mn = [Infinity, Infinity, Infinity];
      const mx = [-Infinity, -Infinity, -Infinity];
      let posNonFinite = 0;
      for (let i = 0; i < pos.count; i++) {
        for (let k = 0; k < 3; k++) {
          const v = posF[i * 3 + k];
          if (!Number.isFinite(v)) posNonFinite++;
          if (v < mn[k]) mn[k] = v;
          if (v > mx[k]) mx[k] = v;
        }
      }
      expect(posNonFinite, `${mesh.name} non-finite positions`).toBe(0);
      for (let k = 0; k < 3; k++) {
        expect(mn[k]).toBeCloseTo(pos.min![k], 5);
        expect(mx[k]).toBeCloseTo(pos.max![k], 5);
      }

      // NORMAL → 4 int8 (x,y,z,w=127): единичная длина в допуске квантования.
      const nrmBytes = decode(nrm, 4);
      const nrmI8 = new Int8Array(nrmBytes.buffer, nrmBytes.byteOffset, nrm.count * 4);
      let badW = 0;
      let badLen = 0;
      for (let i = 0; i < nrm.count; i++) {
        if (nrmI8[i * 4 + 3] !== 127) badW++;
        const x = nrmI8[i * 4] / 127;
        const y = nrmI8[i * 4 + 1] / 127;
        const z = nrmI8[i * 4 + 2] / 127;
        const len = Math.hypot(x, y, z);
        if (!(len > 0.98 && len < 1.02)) badLen++;
      }
      expect(badW, `${mesh.name} normal w`).toBe(0);
      expect(badLen, `${mesh.name} normal length`).toBe(0);

      // INDICES → uint16: все индексы в диапазоне вершин, число треугольников сохранено.
      const idxBytes = decode(idx, 2);
      const idxU16 = new Uint16Array(idxBytes.buffer, idxBytes.byteOffset, idx.count);
      let badIdx = 0;
      for (let i = 0; i < idxU16.length; i++) {
        if (idxU16[i] >= pos.count) badIdx++;
      }
      expect(badIdx, `${mesh.name} out-of-range indices`).toBe(0);
      expect(idxU16.length % 3).toBe(0);
      checkedVerts += pos.count;
      checkedTris += idxU16.length / 3;
    }
    expect(checkedVerts).toBe(meta.vertices);
    expect(checkedTris).toBe(meta.triangles);
  });

  it('THREE.GLTFLoader 0.160.1 + MeshoptDecoder загружает GLB: 120 мешей, имена, вершины/треугольники/bounds', async () => {
    const { buf } = parsed;
    // Копируем в ArrayBuffer текущего realm (в jsdom ArrayBuffer Buffer'а из Node — другой realm).
    const ab = new ArrayBuffer(buf.length);
    new Uint8Array(ab).set(buf);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(ab, '', (g: unknown) => resolve(g as { scene: THREE.Group }), reject);
    });
    const names: string[] = [];
    let meshes = 0;
    let verts = 0;
    let tris = 0;
    let nanCount = 0;
    const box = new THREE.Box3();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes++;
      names.push(mesh.name);
      expect(parseArmMuscleMeshName(mesh.name), mesh.name).not.toBeNull();
      expect(mesh.position.toArray()).toEqual([0, 0, 0]);
      expect(mesh.scale.toArray()).toEqual([1, 1, 1]);
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
      const index = geo.getIndex();
      expect(pos).toBeTruthy();
      expect(nrm).toBeTruthy();
      expect(index).toBeTruthy();
      expect(nrm.normalized).toBe(true);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) nanCount++;
        if (!Number.isFinite(nrm.getX(i)) || !Number.isFinite(nrm.getY(i)) || !Number.isFinite(nrm.getZ(i))) {
          nanCount++;
        }
      }
      verts += pos.count;
      tris += index!.count / 3;
      mesh.updateMatrixWorld(true);
      box.union(new THREE.Box3().setFromObject(mesh));
    });
    expect(nanCount).toBe(0);
    expect(meshes).toBe(120);
    expect(new Set(names).size).toBe(120);
    expect(names.sort()).toEqual(meta.meshes.map((m) => m.name).sort());
    expect(verts).toBe(meta.vertices);
    expect(tris).toBe(meta.triangles);
    // Глобальные bounds модели (метры, Y-up) совпадают с meta (допуск квантования ~1e-5 м).
    for (let k = 0; k < 3; k++) {
      expect(box.min.getComponent(k)).toBeCloseTo(meta.bounds.min[k], 3);
      expect(box.max.getComponent(k)).toBeCloseTo(meta.bounds.max[k], 3);
    }
  });
});
