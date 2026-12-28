/**
 * talktofit-player-core.test.ts — ядро офлайн-плеера TalkToFit (MIT) без WebGL:
 *  - asset.ts: readClip TTF1/Asset/Library (реальные клипы public/biomechanics/talktofit + мок fetch);
 *  - paint.ts: paintMuscles/paintSpot (синтетическая геометрия и реальный Skin);
 *  - skin.ts: Skin на реальных клипах/ригах и минимальных синтетических TTF1 (timings/offsets/overheadSwitch/ошибки);
 *  - index.ts: ExercisePlayer на реальных клипах с заглушками WebGLRenderer/OrbitControls/TextureLoader.
 *
 * Реальные клипы/риги читаются из public/biomechanics/talktofit (собирается
 * scripts/build-biomechanics-talktofit.mjs; тест сам собирает, если каталога нет).
 * Ассеты/лицензия/атрибуция TalkToFit (MIT) не меняются.
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Color, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import {
  Asset,
  Library,
  readClip,
  type ClipHeader,
  type Framing,
  type Header,
  type RigHeader,
} from '../talktofit-player/asset';
import { paintMuscles, paintSpot } from '../talktofit-player/paint';
import { Skin, type Weights } from '../talktofit-player/skin';
import {
  ExercisePlayer,
  Library as PlayerLibrary,
  Skin as PlayerSkin,
  readClip as playerReadClip,
  type PlayerOptions,
} from '../talktofit-player';

// --- заглушки WebGL/OrbitControls/TextureLoader для ExercisePlayer в jsdom (без GPU) ---

const hoisted = vi.hoisted(() => ({
  renderers: [] as any[],
  controls: [] as any[],
  textureLoads: [] as Array<{ url: string; texture?: any; disposed: number }>,
  textureRequests: [] as string[],
  failTextureUrl: null as string | null,
  textureHook: null as ((url: string) => Promise<any>) | null,
}));

vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');
  class FakeWebGLRenderer {
    parameters: any;
    pixelRatios: number[] = [];
    sizes: Array<[number, number, boolean | undefined]> = [];
    renderCalls: Array<{ scene: any; camera: any }> = [];
    disposeCalls = 0;
    constructor(parameters: any) {
      this.parameters = parameters;
      hoisted.renderers.push(this);
    }
    setPixelRatio(value: number) {
      this.pixelRatios.push(value);
    }
    setSize(width: number, height: number, updateStyle?: boolean) {
      this.sizes.push([width, height, updateStyle]);
    }
    render(scene: any, camera: any) {
      scene.updateMatrixWorld?.(true);
      camera.updateMatrixWorld?.();
      this.renderCalls.push({ scene, camera });
    }
    dispose() {
      this.disposeCalls += 1;
    }
  }
  class FakeTextureLoader {
    async loadAsync(url: string) {
      hoisted.textureRequests.push(url);
      if (hoisted.textureHook) return hoisted.textureHook(url);
      if (hoisted.failTextureUrl && url.includes(hoisted.failTextureUrl)) {
        throw new Error(`failed texture ${url}`);
      }
      const texture = new actual.Texture();
      const entry = { url, texture, disposed: 0 };
      texture.addEventListener('dispose', () => {
        entry.disposed += 1;
      });
      hoisted.textureLoads.push(entry);
      return texture;
    }
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer, TextureLoader: FakeTextureLoader };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');
  class FakeOrbitControls {
    target = new actual.Vector3();
    enablePan = true;
    autoRotate = false;
    autoRotateSpeed = 0;
    listeners: Record<string, Array<() => void>> = {};
    updates: Array<number | undefined> = [];
    disposeCalls = 0;
    constructor(
      public camera: any,
      public domElement: any,
    ) {
      hoisted.controls.push(this);
    }
    addEventListener(type: string, listener: () => void) {
      (this.listeners[type] ||= []).push(listener);
    }
    update(dt?: number) {
      this.updates.push(dt);
    }
    dispose() {
      this.disposeCalls += 1;
    }
    trigger(type: string) {
      for (const listener of this.listeners[type] ?? []) listener();
    }
  }
  return { OrbitControls: FakeOrbitControls };
});

// --- общие хелперы ---

const ROOT = process.cwd();
const PUB = path.join(ROOT, 'public', 'biomechanics', 'talktofit');

type ArrayInput = Float32Array | Uint16Array | Uint8Array;

function readPublic(rel: string): ArrayBuffer {
  const data = fs.readFileSync(path.join(PUB, rel));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function makePublicRig(name: string): Asset<RigHeader> {
  const header = JSON.parse(fs.readFileSync(path.join(PUB, 'rigs', `${name}.json`), 'utf8')) as RigHeader;
  return new Asset<RigHeader>(header, readPublic(`rigs/${name}.bin`));
}

/** Кладёт массивы в один бинарник с 4-байтовым выравниванием и layout-описанием. */
function packBinary(entries: Record<string, ArrayInput>): {
  layout: Record<string, [number, number]>;
  buffer: ArrayBuffer;
} {
  const layout: Record<string, [number, number]> = {};
  let size = 0;
  for (const [key, data] of Object.entries(entries)) {
    size = Math.ceil(size / 4) * 4;
    layout[key] = [size, data.byteLength];
    size += data.byteLength;
  }
  const buffer = new ArrayBuffer(size);
  const bytes = new Uint8Array(buffer);
  for (const [key, data] of Object.entries(entries)) {
    const [offset] = layout[key];
    bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset);
  }
  return { layout, buffer };
}

/** Собирает TTF1: "TTF1", uint32 start (LE, кратен 16), JSON-заголовок с пробелами до start, payload. */
function encodeTtf(header: Record<string, unknown>, payload: ArrayBuffer): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const start = Math.max(16, Math.ceil((8 + json.byteLength) / 16) * 16);
  const buffer = new ArrayBuffer(start + payload.byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, 0x54544631);
  view.setUint32(4, start, true);
  new Uint8Array(buffer, 8, json.byteLength).set(json);
  new Uint8Array(buffer, 8 + json.byteLength, start - 8 - json.byteLength).fill(0x20);
  new Uint8Array(buffer, start).set(new Uint8Array(payload));
  return buffer;
}

function matrix(tx = 0, ty = 0, tz = 0, rotZ = 0): number[] {
  const c = Math.cos(rotZ);
  const s = Math.sin(rotZ);
  return [c, -s, 0, tx, s, c, 0, ty, 0, 0, 1, tz];
}

function pathSamples(keys: number[][]): Float32Array {
  const flat: number[] = [];
  for (const key of keys) flat.push(...key);
  return new Float32Array(flat);
}

/** keys × n единичных матриц с одинаковым сдвигом (или массивом сдвигов по ключам). */
function identityKeys(n: number, keys = 2, translations?: Array<[number, number, number] | undefined>): Float32Array {
  const out: number[] = [];
  for (let k = 0; k < keys; k++) {
    const t = translations?.[k] ?? [0, 0, 0];
    for (let j = 0; j < n; j++) out.push(...matrix(t[0], t[1], t[2]));
  }
  return new Float32Array(out);
}

interface SynthClipInput {
  rig: string;
  depth: number[];
  paths: Record<string, Float32Array | number[]>;
  extras?: Record<string, ArrayInput>;
  faces?: number[];
  counts?: number[];
  extra?: Partial<ClipHeader>;
}

function makeSynthClip(input: SynthClipInput): { asset: Asset<ClipHeader>; buffer: ArrayBuffer } {
  const counts = input.counts ?? [0, 0];
  const arrays: Record<string, ArrayInput> = {
    depth: new Float32Array(input.depth),
    faces: new Uint16Array(input.faces ?? []),
  };
  for (const [key, value] of Object.entries(input.paths)) {
    arrays[key] = value instanceof Float32Array ? value : new Float32Array(value);
  }
  Object.assign(arrays, input.extras ?? {});
  const { layout, buffer: payload } = packBinary(arrays);
  const header: ClipHeader = {
    rig: input.rig,
    rigHash: '',
    fps: 30,
    steps: [[0]],
    paths: Object.fromEntries(Object.keys(input.paths).map((key) => [key, key])),
    counts,
    colors: counts.map(() => 0xffffff),
    camera: { center: [0, 0, 0], from: [0, 0, 1], height: 2, width: 2 },
    ...input.extra,
    layout,
  };
  const buffer = encodeTtf(header as unknown as Record<string, unknown>, payload);
  return { asset: readClip(buffer), buffer };
}

interface SynthRigInput {
  joints: string[];
  vertices: Array<[number, number, number]>;
  faces?: number[];
  boneJoints?: number[];
  spans?: number[];
  bones?: number[];
  bind?: number[];
}

function makeSynthRig(input: SynthRigInput): { asset: Asset<RigHeader>; buffer: ArrayBuffer } {
  const faces = input.faces ?? [0, 1, 2];
  const count = input.vertices.length;
  const weld = new Uint16Array(count);
  const uv = new Uint16Array(count * 2);
  for (let i = 0; i < count; i++) {
    weld[i] = i;
    uv[2 * i] = count > 1 ? Math.round((i / (count - 1)) * 65535) : 0;
  }
  const spans = new Uint8Array(input.spans ?? new Array(count).fill(1));
  const entryCount = spans.reduce((sum, value) => sum + value, 0);
  const bones = new Uint8Array(input.bones ?? input.boneJoints ?? new Array(entryCount).fill(0));
  let bind: Float32Array;
  if (input.bind) {
    bind = new Float32Array(input.bind);
  } else {
    bind = new Float32Array(entryCount * 4);
    input.vertices.forEach(([x, y, z], i) => bind.set([x, y, z, 1], 4 * i));
  }
  const indices = new Uint16Array(faces);
  const { layout, buffer } = packBinary({ weld, uv, indices, spans, bones, bind });
  const header: RigHeader = { layout, joints: input.joints };
  return { asset: new Asset<RigHeader>(header, buffer), buffer };
}

function makeSynthSkin(
  options: {
    rigName?: string;
    joints?: string[];
    vertices?: Array<[number, number, number]>;
    boneJoints?: number[];
    spans?: number[];
    rigBones?: number[];
    bind?: number[];
    rigFaces?: number[];
    depth?: number[];
    paths?: Record<string, Float32Array | number[]>;
    extras?: Record<string, ArrayInput>;
    faces?: number[];
    counts?: number[];
    extra?: Partial<ClipHeader>;
  } = {},
) {
  const joints = options.joints ?? ['pelvis'];
  const rig = makeSynthRig({
    joints,
    vertices: options.vertices ?? [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ],
    faces: options.rigFaces ?? [0, 1, 2],
    boneJoints: options.boneJoints,
    spans: options.spans,
    bones: options.rigBones,
    bind: options.bind,
  });
  const clip = makeSynthClip({
    rig: options.rigName ?? 'test-rig',
    depth: options.depth ?? [0, 0.5, 1],
    paths: options.paths ?? {
      good: identityKeys(1, 2, [
        [0, 0, 0],
        [10, 20, 30],
      ]),
    },
    extras: options.extras,
    faces: options.faces ?? [0],
    counts: options.counts ?? [0, 3],
    extra: options.extra,
  });
  return {
    skin: new Skin(clip.asset, rig.asset),
    clip: clip.asset,
    buffer: clip.buffer,
    rig: rig.asset,
    rigBuffer: rig.buffer,
  };
}

function makeFakeSkin(
  points: number[],
  triangles: number[],
  counts: number[],
  regions: Record<string, number[]> = {},
): Skin {
  const regionArrays: Record<string, ArrayInput> = {};
  for (const [key, list] of Object.entries(regions)) regionArrays[key] = new Uint16Array(list);
  const { layout, buffer } = packBinary(regionArrays);
  const clip = new Asset<ClipHeader>(
    {
      layout,
      counts,
      colors: counts.map(() => 0),
      rig: 'fake',
      rigHash: '',
      fps: 30,
      steps: [],
      paths: {},
      camera: { center: [0, 0, 0], from: [0, 0, 1], height: 1, width: 1 },
    },
    buffer,
  );
  return { points: new Float32Array(points), triangles: new Uint16Array(triangles), clip } as unknown as Skin;
}

function arraysEqual(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function finiteStats(values: ArrayLike<number>): { bad: number; min: number; max: number } {
  let bad = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (!Number.isFinite(value)) bad += 1;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { bad, min, max };
}

function unitRangeStats(values: Float32Array): { bad: number; min: number; max: number } {
  let bad = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value) || value < 0 || value > 1) bad += 1;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { bad, min, max };
}

function normalLengthStats(normals: Float32Array): { bad: number; min: number; max: number } {
  let bad = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (!Number.isFinite(length)) bad += 1;
    if (length < min) min = length;
    if (length > max) max = length;
  }
  return { bad, min, max };
}

// --- моки окружения для ExercisePlayer ---

const ORIGINAL_GET_CONTEXT = HTMLCanvasElement.prototype.getContext;
const ORIGINAL_MATCH_MEDIA = window.matchMedia;
const ORIGINAL_RESIZE_OBSERVER = (globalThis as any).ResizeObserver;

function setReducedMotion(reduced: boolean) {
  const matchMedia = (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  (window as any).matchMedia = matchMedia;
  vi.stubGlobal('matchMedia', matchMedia);
}

function makeCanvas(width = 300, height = 300): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(canvas, 'clientHeight', { value: height, configurable: true });
  const rect = { left: 0, top: 0, x: 0, y: 0, width, height, right: width, bottom: height, toJSON: () => ({}) };
  canvas.getBoundingClientRect = () => rect as DOMRect;
  return canvas;
}

function dispatchPointer(canvas: HTMLCanvasElement, type: string, x: number, y: number) {
  canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
}

function makeRaf() {
  let nextId = 1;
  const pending = new Map<number, (time: number) => void>();
  const cancelled: number[] = [];
  const request = vi.fn((callback: (time: number) => void) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  const cancel = vi.fn((id: number) => {
    cancelled.push(id);
    pending.delete(id);
  });
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  return {
    pending,
    cancelled,
    request,
    cancel,
    step(time: number): number {
      const entries = [...pending.entries()];
      pending.clear();
      for (const [, callback] of entries) callback(time);
      return entries.length;
    },
    peek(): ((time: number) => void) | undefined {
      return [...pending.values()][0];
    },
  };
}

function installPublicFetch(
  overrides?: (url: string, init?: RequestInit) => Response | Promise<Response> | null | undefined,
) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (init?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    if (overrides) {
      const custom = overrides(url, init);
      if (custom) return custom;
    }
    const marker = '/biomechanics/talktofit/';
    const index = url.indexOf(marker);
    if (index >= 0) {
      const rel = url.slice(index + marker.length);
      const file = path.join(PUB, rel);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        const data = fs.readFileSync(file);
        return new Response(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), { status: 200 });
      }
      return new Response('missing', { status: 404 });
    }
    return new Response(`unexpected ${url}`, { status: 404 });
  });
  vi.stubGlobal('fetch', impl);
  return { calls, impl };
}

function createPlayer(
  overrides: Partial<Omit<PlayerOptions, 'data'>> & { data?: string; canvas?: HTMLCanvasElement } = {},
) {
  const { canvas = makeCanvas(), data = 'http://tf.test/biomechanics/talktofit/', ...rest } = overrides;
  const player = new ExercisePlayer(canvas, { data, ...rest });
  const renderer = hoisted.renderers[hoisted.renderers.length - 1];
  const controls = hoisted.controls[hoisted.controls.length - 1];
  return { player, canvas, renderer, controls };
}

function currentScene(renderer: any) {
  const call = renderer.renderCalls[renderer.renderCalls.length - 1];
  if (!call) throw new Error('renderer.render() не вызывался');
  return call.scene;
}

function currentGroup(renderer: any) {
  const group = currentScene(renderer).children.find((child: any) => child.type === 'Group');
  if (!group) throw new Error('группа сцены не найдена');
  return group;
}

function bodyMesh(renderer: any) {
  const mesh = currentGroup(renderer).children.find(
    (child: any) => child.isMesh && child.geometry?.getAttribute('paint'),
  );
  if (!mesh) throw new Error('меш тела не найден');
  return mesh;
}

function bodyPositionDiff(renderer: any, skin: Skin, frame: number, weights: Weights = { good: 1 }): number {
  const attr = bodyMesh(renderer).geometry.getAttribute('position').array as Float32Array;
  skin.pose(frame, weights);
  let diff = 0;
  for (let i = 0; i < skin.weld.length; i++) {
    const k = 3 * skin.weld[i];
    if (
      Math.abs(attr[3 * i] - skin.points[k]) > 1e-5 ||
      Math.abs(attr[3 * i + 1] - skin.points[k + 1]) > 1e-5 ||
      Math.abs(attr[3 * i + 2] - skin.points[k + 2]) > 1e-5
    )
      diff += 1;
  }
  return diff;
}

function paintDiff(renderer: any, skin: Skin, expected: ArrayLike<number>): number {
  const attr = bodyMesh(renderer).geometry.getAttribute('paint').array as Float32Array;
  let diff = 0;
  for (let i = 0; i < skin.weld.length; i++) {
    if (Math.abs(attr[i] - expected[skin.weld[i]]) > 1e-6) diff += 1;
  }
  return diff;
}

beforeAll(() => {
  if (!fs.existsSync(path.join(PUB, 'manifest.json'))) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-biomechanics-talktofit.mjs')], {
      cwd: ROOT,
      stdio: 'pipe',
    });
  }
}, 60000);

// =====================================================================================
// asset.ts
// =====================================================================================

describe('asset.ts — TTF1, Asset, Library', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('readClip читает реальный клип barbell-squat: заголовок, layout, depth/faces', () => {
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    expect(clip.header.rig).toBe('body-grip-male');
    expect(clip.header.rigHash).toMatch(/^[0-9a-f]{64}$/);
    const rigSha = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(PUB, 'rigs', 'body-grip-male.bin')))
      .digest('hex');
    expect(clip.header.rigHash).toBe(rigSha);
    expect(clip.header.fps).toBe(30);
    expect(clip.header.steps).toEqual([[0]]);
    expect(Object.keys(clip.header.paths)).toEqual(['good', 'knees', 'lean', 'half']);
    expect(clip.header.prop).toBe('bar-heavy');
    expect(clip.header.camera.center[0]).toBeCloseTo(0, 6);
    expect(clip.header.camera.center[1]).toBeCloseTo(0.901, 6);
    expect(clip.header.camera.center[2]).toBeCloseTo(0, 6);
    expect(clip.header.camera.height).toBeGreaterThan(2);
    expect(clip.header.camera.width).toBeGreaterThan(2);
    expect(Object.keys(clip.header.guides ?? {})).toEqual(['knees', 'lean', 'half']);
    expect(clip.header.counts).toHaveLength(6);
    expect(clip.header.colors).toHaveLength(6);
    expect(clip.has('depth')).toBe(true);
    expect(clip.has('faces')).toBe(true);
    expect(clip.has('nope')).toBe(false);
    const depth = clip.floats('depth');
    expect(depth).toBeInstanceOf(Float32Array);
    expect(depth).toHaveLength(120);
    expect(depth[0]).toBe(0);
    expect(depth[depth.length - 1]).toBeCloseTo(119 / 120, 5);
    let monotonic = true;
    for (let i = 1; i < depth.length; i++) if (!Number.isFinite(depth[i]) || depth[i] < depth[i - 1]) monotonic = false;
    expect(monotonic).toBe(true);
    const depthViaArray = clip.array('depth', Float32Array);
    expect(depthViaArray).toHaveLength(depth.length);
    expect(depthViaArray[depth.length - 1]).toBe(depth[depth.length - 1]);
    const faces = clip.array('faces', Uint16Array);
    expect(faces).toBeInstanceOf(Uint16Array);
    expect(faces.length).toBeGreaterThan(0);
  });

  it('readClip: ошибки «Not a TTF1 clip» / «Damaged TTF1 clip» и валидный синтетический файл', () => {
    expect(() => readClip(new ArrayBuffer(8))).toThrow('Not a TTF1 clip');
    expect(() => readClip(new ArrayBuffer(32))).toThrow('Not a TTF1 clip');
    const make = (start: number, total = 48) => {
      const buffer = new ArrayBuffer(total);
      const view = new DataView(buffer);
      view.setUint32(0, 0x54544631);
      view.setUint32(4, start, true);
      return buffer;
    };
    expect(() => readClip(make(0))).toThrow('Damaged TTF1 clip');
    expect(() => readClip(make(17))).toThrow('Damaged TTF1 clip');
    expect(() => readClip(make(48, 48))).toThrow('Damaged TTF1 clip');
    expect(() => readClip(make(16, 16))).toThrow('Damaged TTF1 clip');

    const payload = new Float32Array([1.5, -2.25]);
    const header = {
      layout: { values: [0, 8] },
      counts: [],
      colors: [],
      rig: 'test',
      rigHash: '',
      fps: 30,
      steps: [[0]],
      paths: { good: 'values' },
      camera: { center: [0, 0, 0], from: [0, 0, 1], height: 1, width: 1 },
    };
    const ttf = encodeTtf(header, payload.buffer);
    const parsed = readClip(ttf);
    expect(Array.from(parsed.floats('values'))).toEqual([1.5, -2.25]);
    expect(parsed.header.rig).toBe('test');
  });

  it('Asset: has/array/floats, start, ошибки Missing section / Damaged section', () => {
    const bytes = new ArrayBuffer(32);
    new Uint8Array(bytes).set([1, 2, 3, 4, 5, 6, 7, 8]);
    const header: Header = {
      layout: {
        ok: [0, 8],
        odd: [0, 3],
        negative: [-4, 4],
        far: [24, 16],
      },
      counts: [],
      colors: [],
    };
    const asset = new Asset(header, bytes, 0);
    expect(asset.has('ok')).toBe(true);
    expect(asset.has('missing')).toBe(false);
    expect(asset.floats('ok')).toHaveLength(2);
    expect(asset.array('ok', Uint8Array)).toHaveLength(8);
    expect(() => asset.array('missing', Float32Array)).toThrow('Missing section "missing"');
    expect(() => asset.floats('missing')).toThrow('Missing section "missing"');
    expect(() => asset.array('odd', Float32Array)).toThrow('Damaged section "odd"');
    expect(() => asset.array('negative', Float32Array)).toThrow('Damaged section "negative"');
    expect(() => asset.array('far', Float32Array)).toThrow('Damaged section "far"');

    const shifted = new Asset({ layout: { ok: [0, 8], far: [24, 8] }, counts: [], colors: [] }, bytes, 8);
    expect(shifted.array('ok', Uint16Array)).toHaveLength(4);
    expect(() => shifted.array('far', Float32Array)).toThrow('Damaged section "far"');
  });

  it('Library: clip/rig/equipment/skin, signal, кэш pair, повтор после ошибки', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let failRigJson = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes('/rigs/retry-rig.json') && failRigJson) {
        return new Response('missing', { status: 404 });
      }
      let rel = url.replace('https://tf.test/base/', '');
      if (rel === 'rigs/retry-rig.json') rel = 'rigs/body-grip-male.json';
      if (rel === 'rigs/retry-rig.bin') rel = 'rigs/body-grip-male.bin';
      const file = path.join(PUB, rel);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        const data = fs.readFileSync(file);
        return new Response(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), { status: 200 });
      }
      return new Response('missing', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const library = new Library('https://tf.test/base');
    expect(library.base).toBe('https://tf.test/base');
    expect(library.skin('male')).toBe('https://tf.test/base/skins/male.jpg');
    expect(library.skin('female')).toBe('https://tf.test/base/skins/female.jpg');

    const controller = new AbortController();
    const clip = await library.clip('barbell-squat', 'male', controller.signal);
    expect(clip.header.fps).toBe(30);
    expect(clip.floats('depth')).toHaveLength(120);
    expect(calls[0].url).toBe('https://tf.test/base/clips/barbell-squat-male.bin');
    expect(calls[0].init?.signal).toBe(controller.signal);

    await expect(library.clip('nope', 'female')).rejects.toThrow('404 for https://tf.test/base/clips/nope-female.bin');
    expect(calls[calls.length - 1].init).toEqual({ signal: undefined });

    const rigPromise1 = library.rig('body-grip-male');
    const rigPromise2 = library.rig('body-grip-male');
    expect(rigPromise1).toBe(rigPromise2);
    const rig = await rigPromise1;
    expect(await rigPromise2).toBe(rig);
    expect(rig.header.joints).toHaveLength(19);
    expect(rig.header.joints).toContain('gripL');
    expect(rig.array('spans', Uint8Array)).toHaveLength(21804);
    const rigCalls = calls.filter((call) => call.url.includes('/rigs/body-grip-male'));
    expect(rigCalls.map((call) => call.url).sort()).toEqual([
      'https://tf.test/base/rigs/body-grip-male.bin',
      'https://tf.test/base/rigs/body-grip-male.json',
    ]);
    expect(rigCalls.every((call) => call.init?.signal === undefined)).toBe(true);

    const equipment = await library.equipment('bar-heavy');
    expect(equipment.header.colors).toHaveLength(3);
    expect(equipment.floats('positions').length).toBeGreaterThan(0);
    const equipmentCallsBefore = calls.filter((call) => call.url.includes('/equipment/bar-heavy')).length;
    expect(await library.equipment('bar-heavy')).toBe(equipment);
    expect(calls.filter((call) => call.url.includes('/equipment/bar-heavy'))).toHaveLength(equipmentCallsBefore);

    await expect(library.rig('retry-rig')).rejects.toThrow('404 for https://tf.test/base/rigs/retry-rig.json');
    await Promise.resolve();
    failRigJson = false;
    const retried = await library.rig('retry-rig');
    expect(retried.header.joints).toHaveLength(19);
    expect(calls.filter((call) => call.url.endsWith('/rigs/retry-rig.json'))).toHaveLength(2);
  });
});

// =====================================================================================
// paint.ts
// =====================================================================================

describe('paint.ts — paintMuscles и paintSpot', () => {
  it('paintMuscles: уровни по opacity/selected, rest-группа не красится, clamp и нулевые веса', () => {
    const skin = makeFakeSkin(
      Array.from({ length: 9 * 3 }, (_, i) => i),
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
      [3, 3, 3],
    );
    const weights = paintMuscles(skin, [0.8, 0.4]);
    expect(weights).toBeInstanceOf(Float32Array);
    expect(weights).toHaveLength(9);
    for (let i = 0; i < 3; i++) expect(weights[i]).toBe(0);
    for (let i = 3; i < 6; i++) expect(weights[i]).toBeCloseTo(1, 6);
    for (let i = 6; i < 9; i++) expect(weights[i]).toBeCloseTo(0.5, 6);

    const clamped = paintMuscles(skin, [5, -1]);
    expect(clamped[3]).toBeCloseTo(1, 6);
    expect(clamped[6]).toBe(0);

    const partial = paintMuscles(skin, [0.4]);
    expect(partial[3]).toBeCloseTo(0.5, 6);
    expect(partial[5]).toBeCloseTo(0.5, 6);
    expect(partial[6]).toBe(0);

    const onlySecond = paintMuscles(skin, [0.8, 0.4], 2);
    expect(onlySecond[3]).toBe(0);
    expect(onlySecond[6]).toBeCloseTo(0.5, 6);
    const onlyFirst = paintMuscles(skin, [0.8, 0.4], 1);
    expect(onlyFirst[3]).toBeCloseTo(1, 6);
    expect(onlyFirst[6]).toBe(0);
    expect(Array.from(paintMuscles(skin, [0.8, 0.4], 99))).toEqual(Array(9).fill(0));
    expect(Array.from(paintMuscles(skin, [0, 0]))).toEqual(Array(9).fill(0));
  });

  it('paintMuscles: общие вершины групп усредняются и сглаживаются по треугольникам', () => {
    const skin = makeFakeSkin([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], [0, 1, 2, 1, 2, 3], [0, 3, 3]);
    const weights = paintMuscles(skin, [0.8, 0.4]);
    expect(weights).toHaveLength(4);
    const stats = unitRangeStats(weights);
    expect(stats.bad).toBe(0);
    expect(weights[0]).toBeGreaterThan(weights[3]);
    expect(weights[1]).toBeCloseTo(weights[2], 6);
    expect(weights[0]).toBeGreaterThan(0);
  });

  it('paintMuscles: пустые/нулевые counts дают нулевые веса', () => {
    const noGroups = makeFakeSkin([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2], []);
    expect(Array.from(paintMuscles(noGroups, [1, 1]))).toEqual([0, 0, 0]);
    const onlyRest = makeFakeSkin([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2], [3]);
    expect(Array.from(paintMuscles(onlyRest, [1]))).toEqual([0, 0, 0]);
  });

  it('paintMuscles на реальном Skin (barbell-squat): 0..1, выбор мышцы меняет карту', () => {
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));
    const opacity = [1, 0.9, 0.5, 0.4, 0.35];
    const all = paintMuscles(skin, opacity);
    expect(all).toHaveLength(skin.points.length / 3);
    const stats = unitRangeStats(all);
    expect(stats.bad).toBe(0);
    expect(stats.max).toBeGreaterThan(0.5);
    expect(Array.from(paintMuscles(skin, []))).toEqual(Array(all.length).fill(0));
    const selected = paintMuscles(skin, opacity, 2);
    expect(selected).toHaveLength(all.length);
    let diff = 0;
    for (let i = 0; i < all.length; i++) if (Math.abs(all[i] - selected[i]) > 1e-4) diff += 1;
    expect(diff).toBeGreaterThan(0);
  });

  it('paintSpot: регион L/R, затухание по расстоянию, радиус, отсутствующий регион → null', () => {
    const lineSkin = makeFakeSkin([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0], [0, 1, 2, 1, 2, 3], [6], {
      kneesL: [0],
    });
    const radius4 = paintSpot(lineSkin, 'knees', 4);
    expect(radius4).toBeInstanceOf(Float32Array);
    expect(Array.from(radius4!).map((v) => Math.round(v * 100) / 100)).toEqual([1, 0.75, 0.5, 0.25]);
    const radius2 = paintSpot(lineSkin, 'knees', 2);
    expect(Array.from(radius2!).map((v) => Math.round(v * 100) / 100)).toEqual([1, 0.5, 0, 0]);
    const tiny = paintSpot(lineSkin, 'knees', 0.5);
    expect(Array.from(tiny!)).toEqual([1, 0, 0, 0]);
    expect(paintSpot(lineSkin, 'missing', 4)).toBeNull();

    const bothSides = makeFakeSkin([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0], [0, 1, 2, 1, 2, 3], [6], {
      elbowL: [0],
      elbowR: [3],
    });
    const both = paintSpot(bothSides, 'elbow', 4);
    // направленные рёбра треугольников: 0→1→2→3 и 1→2→3→1; из 3 достижима только 1 (d=2)
    expect(Array.from(both!).map((v) => Math.round(v * 100) / 100)).toEqual([1, 0.75, 0.5, 1]);
  });

  it('paintSpot на реальном клипе: knees даёт градиент, вершины региона = 1, неизвестный → null', () => {
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));
    skin.pose(0);
    const spot = paintSpot(skin, 'knees', 0.1);
    expect(spot).not.toBeNull();
    expect(spot).toHaveLength(skin.points.length / 3);
    const stats = unitRangeStats(spot!);
    expect(stats.bad).toBe(0);
    expect(stats.min).toBe(0);
    expect(stats.max).toBe(1);
    let middle = 0;
    for (const value of spot!) if (value > 0 && value < 1) middle += 1;
    expect(middle).toBeGreaterThan(0);
    let regionViolations = 0;
    for (const region of ['kneesL', 'kneesR']) {
      for (const index of clip.array(region, Uint16Array)) if (spot![index] !== 1) regionViolations += 1;
    }
    expect(regionViolations).toBe(0);
    expect(paintSpot(skin, 'nose', 0.1)).toBeNull();
  });
});

// =====================================================================================
// skin.ts
// =====================================================================================

describe('skin.ts — Skin (реальные клипы/риги и синтетика)', () => {
  it('Skin на реальном barbell-squat: frames, modes, pose good/mistake/blend, детерминизм, normals, bar', () => {
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const rig = makePublicRig('body-grip-male');
    const skin = new Skin(clip, rig);
    expect(skin.frames).toBe(120);
    expect(skin.points).toHaveLength(rig.array('spans', Uint8Array).length * 3);
    expect(skin.normals).toHaveLength(skin.points.length);
    expect(skin.weld).toHaveLength(40485);
    expect(skin.indices).toHaveLength(130551);
    expect(skin.triangles).toHaveLength(130551);
    expect(skin.ends).toHaveLength(0);
    expect(skin.places).toHaveLength(0);
    expect(skin.propJoints).toEqual([]);
    expect(skin.modes).toEqual(['knees', 'lean', 'half']);
    expect(skin.rushes).toBe(false);

    skin.pose(0);
    const good0 = skin.points.slice();
    expect(finiteStats(good0).bad).toBe(0);
    expect(finiteStats(good0).min).toBeGreaterThan(-1);
    expect(finiteStats(good0).max).toBeLessThan(3);
    const normals0 = normalLengthStats(skin.normals);
    expect(normals0.bad).toBe(0);
    expect(normals0.min).toBeGreaterThan(0.99);
    expect(normals0.max).toBeLessThan(1.01);
    const bar0 = skin.bar.clone();

    skin.pose(60, { good: 1 });
    expect(arraysEqual(skin.points, good0)).toBe(false);
    const good60 = skin.points.slice();
    expect(normalLengthStats(skin.normals).bad).toBe(0);
    expect(skin.bar.distanceTo(bar0)).toBeGreaterThan(0.01);
    const goodBar60 = skin.bar.clone();

    skin.pose(0);
    skin.pose(60, { good: 1 });
    expect(arraysEqual(skin.points, good60)).toBe(true);
    expect(skin.bar.distanceTo(goodBar60)).toBe(0);

    skin.pose(60, { good: 1, knees: 0 });
    expect(arraysEqual(skin.points, good60)).toBe(true);
    skin.pose(60, { good: 1, lean: -0.5 });
    expect(arraysEqual(skin.points, good60)).toBe(true);

    skin.pose(60, { knees: 1 });
    const knees60 = skin.points.slice();
    expect(arraysEqual(knees60, good60)).toBe(false);
    expect(finiteStats(skin.points).bad).toBe(0);
    skin.pose(60, { good: 0.5, knees: 0.5 });
    expect(finiteStats(skin.points).bad).toBe(0);
    expect(arraysEqual(skin.points, good60)).toBe(false);
    expect(arraysEqual(skin.points, knees60)).toBe(false);
    skin.pose(60, { unknown: 1 } as Weights);
    expect(arraysEqual(skin.points, good60)).toBe(true);
  });

  it('Skin: propJoints (dumbbell) + hold, machine parts/rigid (cable), bench pieces, overhead rig', () => {
    const gripRig = makePublicRig('body-grip-male');
    const dumbbellClip = readClip(readPublic('clips/dumbbell-lateral-raise-male.bin'));
    const dumbbell = new Skin(dumbbellClip, gripRig);
    // gripL → индекс 10, gripR → 18 в списке joints рига
    expect(dumbbell.propJoints).toEqual([10, 18]);
    expect(dumbbell.modes).toEqual(['swing', 'high', 'bent']);
    expect(dumbbell.rushes).toBe(false);
    const position = new Vector3();
    const turn = new Quaternion();
    dumbbell.pose(24, { good: 1 });
    expect(dumbbell.hold(10, position, turn)).toBeUndefined();
    expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
    expect(turn.length()).toBeCloseTo(1, 5);
    const held24 = position.clone();
    dumbbell.pose(0, { good: 1 });
    dumbbell.hold(10, position, turn);
    expect(position.distanceTo(held24)).toBeGreaterThan(0.001);
    expect(dumbbell.bar.length()).toBe(0);
    dumbbell.hold(0, position, turn);
    expect(Number.isFinite(position.x + turn.w)).toBe(true);

    const cableClip = readClip(readPublic('clips/cable-bar-pushdown-male.bin'));
    const cable = new Skin(cableClip, gripRig);
    expect(cable.modes).toEqual(['drift', 'lean', 'half']);
    expect(cable.rushes).toBe(false);
    const moving = cableClip.header.parts!.filter((part) => part.length === 4).length;
    expect(moving).toBe(8);
    expect(cable.ends).toHaveLength(moving * 6);
    expect(cable.places).toHaveLength((cableClip.header.rigid ?? []).length * 7);
    cable.pose(30, { good: 1 });
    expect(finiteStats(cable.ends).bad).toBe(0);
    expect(finiteStats(cable.places).bad).toBe(0);
    expect(finiteStats(cable.points).bad).toBe(0);
    const goodEnds = cable.ends.slice();
    cable.pose(30, { drift: 1 });
    expect(finiteStats(cable.ends).bad).toBe(0);
    expect(arraysEqual(cable.ends, goodEnds)).toBe(false);

    const benchClip = readClip(readPublic('clips/barbell-bench-press-male.bin'));
    const bench = new Skin(benchClip, gripRig);
    expect(bench.modes).toEqual(['flare', 'half', 'hips']);
    bench.pose(30, { good: 1 });
    expect(bench.bar.length()).toBeGreaterThan(0.1);

    const lyingClip = readClip(readPublic('clips/lying-leg-curl-male.bin'));
    const lying = new Skin(lyingClip, gripRig);
    expect(lying.rushes).toBe(true);
    expect(lying.modes).toEqual(['half', 'lift', 'tempo']);
    expect(lying.ends).toHaveLength(15 * 6);
    lying.pose(30, { good: 1 });
    expect(finiteStats(lying.ends).bad).toBe(0);

    const overheadClip = readClip(readPublic('clips/barbell-overhead-press-male.bin'));
    const overhead = new Skin(overheadClip, makePublicRig('body-overhead-male'));
    expect(overhead.modes).toEqual(['arch', 'half', 'front']);
    overhead.pose(30, { good: 1 });
    expect(finiteStats(overhead.points).bad).toBe(0);
    expect(overhead.bar.length()).toBeGreaterThan(0.1);
  });

  it('Skin: ошибки конструктора — неизвестный propJoints и повреждённый path', () => {
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const rig = makePublicRig('body-grip-male');
    const badJoints = new Asset<ClipHeader>({ ...clip.header, propJoints: ['missingHand'] }, new ArrayBuffer(0));
    expect(() => new Skin(badJoints, rig)).toThrow('Unknown joint "missingHand"');

    const tinyRig = makeSynthRig({
      joints: ['pelvis'],
      vertices: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
    });
    const damaged = makeSynthClip({ rig: 'test-rig', depth: [0], paths: { good: new Float32Array(10) } });
    expect(() => new Skin(damaged.asset, tinyRig.asset)).toThrow('Damaged path "good"');
    const singleKey = makeSynthClip({ rig: 'test-rig', depth: [0], paths: { good: new Float32Array(12) } });
    expect(() => new Skin(singleKey.asset, tinyRig.asset)).toThrow('Damaged path "good"');
  });

  it('Skin: offsets + Ramp накапливает смещение, без Ramp — только конец', () => {
    const withRamp = makeSynthSkin({
      extra: { offsets: ['lean'] },
      extras: {
        lean: new Float32Array(matrix(4, 0, 0)),
        leanRamp: new Float32Array([...matrix(1, 0, 0), ...matrix(2, 0, 0)]),
      },
    });
    expect(withRamp.skin.modes).toEqual(['lean']);
    const position = new Vector3();
    const quaternion = new Quaternion();
    withRamp.skin.pose(0, { lean: 1 });
    withRamp.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(4, 5);
    // ramp = [end(4), middle 1, middle 2, end(4)]; weight 0.5 → progress 1.5 → между middle 1 и middle 2
    withRamp.skin.pose(0, { lean: 0.5 });
    withRamp.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(1.5, 5);

    const withoutRamp = makeSynthSkin({
      extra: { offsets: ['lean'] },
      extras: { lean: new Float32Array(matrix(4, 0, 0)) },
    });
    expect(withoutRamp.skin.modes).toEqual(['lean']);
    withoutRamp.skin.pose(0, { lean: 1 });
    withoutRamp.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(4, 5);
  });

  it('Skin: timings заменяют depth, rushes=true только для tempo-пути без timings', () => {
    const basePaths = {
      good: identityKeys(1, 2, [
        [0, 0, 0],
        [10, 0, 0],
      ]),
      tempo: identityKeys(1, 2, [
        [0, 0, 0],
        [20, 0, 0],
      ]),
    };
    const timed = makeSynthSkin({
      paths: basePaths,
      extras: { tempoDepth: new Float32Array([1, 0.5, 0]) },
      extra: { timings: { tempo: 'tempoDepth' } },
    });
    expect(timed.skin.modes).toEqual(['tempo']);
    expect(timed.skin.rushes).toBe(false);
    const position = new Vector3();
    const quaternion = new Quaternion();
    timed.skin.pose(0, { tempo: 1 });
    timed.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(20, 4);
    timed.skin.pose(1, { tempo: 1 });
    timed.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(10, 4);
    timed.skin.pose(2, { tempo: 1 });
    timed.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(0, 4);
    timed.skin.pose(0, { good: 1 });
    timed.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(0, 4);

    const rushed = makeSynthSkin({ paths: basePaths });
    expect(rushed.skin.modes).toEqual(['tempo']);
    expect(rushed.skin.rushes).toBe(true);
    rushed.skin.pose(2, { tempo: 1 });
    rushed.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(20, 4);
  });

  it('Skin: overheadSwitch гасит глубину на промежуточном весе (smoothstep) и не трогает при 0/1', () => {
    const { skin } = makeSynthSkin({ extra: { overheadSwitch: 'front' } });
    const position = new Vector3();
    const quaternion = new Quaternion();
    skin.pose(1, { good: 1, front: 0 });
    skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(5, 4);
    skin.pose(1, { good: 1, front: 0.145 });
    skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(2.8625, 4);
    skin.pose(1, { good: 1, front: 1 });
    skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(10, 4);
  });

  it('Skin: hold возвращает позицию/кватернион; blend вокруг pivot (t=0/0.5/1)', () => {
    const plain = makeSynthSkin({
      paths: { good: pathSamples([matrix(0, 0, 0), matrix(10, 20, 30, Math.PI / 2)]) },
      depth: [0, 0.5, 1],
    });
    const position = new Vector3();
    const quaternion = new Quaternion();
    plain.skin.pose(2, { good: 1 });
    plain.skin.hold(0, position, quaternion);
    expect(position.x).toBeCloseTo(10, 4);
    expect(position.y).toBeCloseTo(20, 4);
    expect(position.z).toBeCloseTo(30, 4);
    expect(Math.abs(quaternion.z)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(Math.abs(quaternion.w)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(quaternion.length()).toBeCloseTo(1, 5);

    const { skin } = makeSynthSkin({
      joints: ['upperL'],
      boneJoints: [0, 0, 0],
      paths: { good: pathSamples([matrix(0, 0, 0), matrix(0, 0, 0, Math.PI / 2)]) },
      depth: [0, 0.5, 1],
    });
    skin.pose(0, { good: 1 });
    skin.hold(0, position, quaternion);
    expect(Math.abs(quaternion.z)).toBeCloseTo(0, 5);
    expect(Math.abs(quaternion.w)).toBeCloseTo(1, 5);
    skin.pose(1, { good: 1 });
    skin.hold(0, position, quaternion);
    expect(Math.abs(quaternion.z)).toBeCloseTo(Math.sin(Math.PI / 8), 4);
    expect(Math.abs(quaternion.w)).toBeCloseTo(Math.cos(Math.PI / 8), 4);
    expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
    skin.pose(2, { good: 1 });
    skin.hold(0, position, quaternion);
    expect(Math.abs(quaternion.z)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(Math.abs(quaternion.w)).toBeCloseTo(Math.SQRT1_2, 4);
  });

  it('Skin: риг body-palm-female — ветки female/palm-open и torso-суставов', () => {
    const joints = ['pelvis', 'spine', 'upperL', 'fore0L', 'gripL'];
    const { skin } = makeSynthSkin({
      rigName: 'body-palm-female',
      joints,
      vertices: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
      boneJoints: [0, 2, 4],
      paths: { good: identityKeys(joints.length, 2) },
    });
    expect(skin.frames).toBe(3);
    skin.pose(1, { good: 1 });
    expect(finiteStats(skin.points).bad).toBe(0);
    const position = new Vector3();
    const turn = new Quaternion();
    for (const joint of [0, 1, 2, 3, 4]) {
      skin.hold(joint, position, turn);
      expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
      expect(turn.length()).toBeCloseTo(1, 5);
    }

    // female без -palm-: ветка female ? 0.43 : 0.35 в makeJoint('gripL')
    const gripFemale = makeSynthSkin({
      rigName: 'body-grip-female',
      joints: ['gripL'],
      paths: { good: identityKeys(1, 2) },
    });
    gripFemale.skin.pose(1, { good: 1 });
    gripFemale.skin.hold(0, position, turn);
    expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
    expect(turn.length()).toBeCloseTo(1, 5);
  });

  it('Skin: вырожденные слагаемые — нулевой dual quaternion и нулевая нормаль треугольника', () => {
    const { skin } = makeSynthSkin({
      joints: ['upperL'],
      vertices: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
      spans: [2, 1, 1],
      rigBones: [0, 0, 0, 0],
      // веса 1 и -1 у одного сустава взаимно гасят dual quaternion; первый w>0 включает arm-ветку
      bind: [0, 0, 0, 1, 0, 0, 0, -1, 1, 0, 0, 1, 0, 1, 0, 1],
      paths: { good: identityKeys(1, 2) },
    });
    // нулевые веса → все матрицы нулевые: arm-ветка dual quaternion получает нулевую длину (|| 1),
    // а вырожденный треугольник — нулевую нормаль (|| 1); без NaN.
    skin.pose(0, { good: 0 });
    expect(finiteStats(skin.points).bad).toBe(0);
    expect(finiteStats(skin.normals).bad).toBe(0);
  });
});

// =====================================================================================
// index.ts — ExercisePlayer (без WebGL: заглушки renderer/controls/texture, реальные данные)
// =====================================================================================

describe('index.ts — ExercisePlayer без WebGL', () => {
  let raf: ReturnType<typeof makeRaf>;
  let net: ReturnType<typeof installPublicFetch>;
  let ctx2d: { fillStyle: unknown; createRadialGradient: any; fillRect: any };
  let getContextMock: any;

  beforeEach(() => {
    hoisted.renderers.length = 0;
    hoisted.controls.length = 0;
    hoisted.textureLoads.length = 0;
    hoisted.textureRequests.length = 0;
    hoisted.failTextureUrl = null;
    hoisted.textureHook = null;
    vi.stubGlobal('devicePixelRatio', 1.5);
    (globalThis as any).ResizeObserver = undefined;
    raf = makeRaf();
    net = installPublicFetch();
    setReducedMotion(false);
    ctx2d = {
      fillStyle: '',
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillRect: vi.fn(),
    };
    getContextMock = vi.fn((type: string) => (type === '2d' ? ctx2d : null));
    HTMLCanvasElement.prototype.getContext = getContextMock as any;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    HTMLCanvasElement.prototype.getContext = ORIGINAL_GET_CONTEXT;
    (window as any).matchMedia = ORIGINAL_MATCH_MEDIA;
    (globalThis as any).matchMedia = ORIGINAL_MATCH_MEDIA;
    if (ORIGINAL_RESIZE_OBSERVER === undefined) delete (globalThis as any).ResizeObserver;
    else (globalThis as any).ResizeObserver = ORIGINAL_RESIZE_OBSERVER;
    hoisted.renderers.length = 0;
    hoisted.controls.length = 0;
    hoisted.textureLoads.length = 0;
    hoisted.textureRequests.length = 0;
    hoisted.failTextureUrl = null;
    hoisted.textureHook = null;
  });

  it('конструктор: renderer/controls/слушатели/пиксельный ratio, playing/frame/frames/fps, rAF без загрузки', () => {
    const canvas = makeCanvas();
    const addCanvas = vi.spyOn(canvas, 'addEventListener');
    const addWindow = vi.spyOn(window, 'addEventListener');
    const { player, renderer, controls } = createPlayer({
      canvas,
      data: 'http://tf.test/biomechanics/talktofit/',
    });
    expect(PlayerLibrary).toBe(Library);
    expect(PlayerSkin).toBe(Skin);
    expect(playerReadClip).toBe(readClip);
    expect(player.library).toBeInstanceOf(Library);
    expect(player.library.base).toBe('http://tf.test/biomechanics/talktofit');
    expect(renderer.parameters.canvas).toBe(canvas);
    expect(renderer.parameters).toMatchObject({ antialias: true, alpha: true });
    expect(renderer.pixelRatios).toEqual([1.5]);
    expect(controls.enablePan).toBe(false);
    expect(controls.autoRotateSpeed).toBe(1);
    expect(controls.listeners.start).toHaveLength(1);
    expect(controls.listeners.change).toHaveLength(1);
    expect(addCanvas.mock.calls.map((call) => call[0])).toEqual(['pointerdown', 'pointerup']);
    expect(addWindow.mock.calls.some((call) => call[0] === 'resize')).toBe(true);

    expect(player.playing).toBe(true);
    expect(player.speed).toBe(1);
    expect(player.frame).toBe(0);
    expect(player.frames).toBe(0);
    expect(player.fps).toBe(30);
    expect(raf.pending.size).toBe(1);
    expect(raf.step(100)).toBe(1);
    expect(renderer.renderCalls).toHaveLength(1);
    expect(raf.pending.size).toBe(0);

    controls.trigger('start');
    expect(controls.autoRotate).toBe(false);
    controls.trigger('change');
    expect(raf.pending.size).toBe(1);
    controls.trigger('change');
    expect(raf.pending.size).toBe(1);
    player.pause();
    expect(player.playing).toBe(false);
    player.play();
    expect(player.playing).toBe(true);

    vi.stubGlobal('devicePixelRatio', 3);
    const capped = createPlayer();
    expect(capped.renderer.pixelRatios).toEqual([2]);
    capped.player.dispose();
  });

  it('resize: window.resize, ResizeObserver, нулевые размеры, home/guide после загрузки', async () => {
    const canvas = makeCanvas(320, 240);
    const addWindow = vi.spyOn(window, 'addEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const { player, renderer, controls } = createPlayer({ canvas });
    const resizeCall = addWindow.mock.calls.find((call) => call[0] === 'resize');
    expect(resizeCall).toBeDefined();
    const resizeListener = resizeCall![1] as () => void;
    window.dispatchEvent(new Event('resize'));
    expect(renderer.sizes).toEqual([[320, 240, false]]);
    raf.step(10);
    const renderedCamera = renderer.renderCalls[renderer.renderCalls.length - 1].camera;
    expect(renderedCamera.aspect).toBeCloseTo(320 / 240, 6);
    // запуск после resize переиспользовал уже запланированный rAF; следующий resize планирует новый
    expect(raf.pending.size).toBe(0);
    window.dispatchEvent(new Event('resize'));
    expect(raf.pending.size).toBe(1);
    player.dispose();
    expect(removeWindow).toHaveBeenCalledWith('resize', resizeListener);

    const zeroCanvas = makeCanvas(0, 0);
    const zero = createPlayer({ canvas: zeroCanvas });
    window.dispatchEvent(new Event('resize'));
    expect(zero.renderer.sizes).toEqual([]);
    zero.player.dispose();

    const observers: Array<{ observed: Element[]; disconnected: number; callback: () => void }> = [];
    class FakeResizeObserver {
      observed: Element[] = [];
      disconnected = 0;
      constructor(private readonly callback: () => void) {
        observers.push(this);
      }
      observe(target: Element) {
        this.observed.push(target);
      }
      unobserve() {}
      disconnect() {
        this.disconnected += 1;
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const addWindowBefore = addWindow.mock.calls.length;
    const roCanvas = makeCanvas(400, 200);
    const roPlayer = createPlayer({ canvas: roCanvas });
    expect(observers).toHaveLength(1);
    expect(observers[0].observed).toEqual([roCanvas]);
    expect(addWindow.mock.calls.slice(addWindowBefore).some((call) => call[0] === 'resize')).toBe(false);
    observers[0].callback();
    expect(roPlayer.renderer.sizes).toEqual([[400, 200, false]]);
    roPlayer.player.dispose();
    expect(observers[0].disconnected).toBe(1);

    (globalThis as any).ResizeObserver = undefined;
    const loadedCanvas = makeCanvas(320, 240);
    const loaded = createPlayer({ canvas: loadedCanvas });
    loaded.player.pause();
    await loaded.player.load('barbell-squat', 'male');
    loaded.player.compare({ id: 'knees', region: 'knees' }, true);
    window.dispatchEvent(new Event('resize'));
    raf.step(1000);
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const guide = clip.header.guides!.knees;
    expect(loaded.controls.target.x).toBeCloseTo(guide.center[0], 6);
    expect(loaded.controls.target.y).toBeCloseTo(guide.center[1], 6);
    expect(loaded.controls.target.z).toBeCloseTo(guide.center[2], 6);
    loaded.player.compare(null);
    window.dispatchEvent(new Event('resize'));
    raf.step(2000);
    expect(loaded.controls.target.x).toBeCloseTo(clip.header.camera.center[0], 6);
    expect(loaded.controls.target.y).toBeCloseTo(clip.header.camera.center[1], 6);
    expect(loaded.controls.target.z).toBeCloseTo(clip.header.camera.center[2], 6);
    expect(loaded.renderer.sizes.length).toBeGreaterThanOrEqual(2);
  });

  it('load: реальные клипы (squat/dumbbell/cable), сцена, paint/position == Skin, повторная загрузка чистит старую', async () => {
    const onFrame = vi.fn();
    const { player, renderer, controls } = createPlayer({ onFrame });
    player.pause();
    const shares = [1, 0.9, 0.5, 0.4, 0.35];
    await expect(player.load('barbell-squat', 'male', shares)).resolves.toBe(true);
    expect(player.frames).toBe(120);
    expect(player.fps).toBe(30);
    expect(player.frame).toBe(0);
    expect(onFrame).toHaveBeenCalledWith(0);
    expect(controls.autoRotate).toBe(true);
    const clipCalls = net.calls.filter((call) => call.url.includes('/clips/barbell-squat-male.bin'));
    expect(clipCalls).toHaveLength(1);
    expect(clipCalls[0].url).toBe('http://tf.test/biomechanics/talktofit/clips/barbell-squat-male.bin');
    expect(clipCalls[0].init?.signal).toBeInstanceOf(AbortSignal);
    expect(
      net.calls
        .filter((call) => call.url.includes('/rigs/body-grip-male'))
        .map((call) => call.url)
        .sort(),
    ).toEqual([
      'http://tf.test/biomechanics/talktofit/rigs/body-grip-male.bin',
      'http://tf.test/biomechanics/talktofit/rigs/body-grip-male.json',
    ]);
    expect(
      net.calls.filter((call) => call.url.includes('/rigs/')).every((call) => call.init?.signal === undefined),
    ).toBe(true);
    expect(net.calls.some((call) => call.url.endsWith('/equipment/bar-heavy.json'))).toBe(true);
    expect(net.calls.some((call) => call.url.endsWith('/equipment/bar-heavy.bin'))).toBe(true);
    expect(hoisted.textureRequests).toEqual(['http://tf.test/biomechanics/talktofit/skins/male.jpg']);
    expect(hoisted.textureLoads).toHaveLength(1);

    raf.step(1000);
    expect(renderer.renderCalls).toHaveLength(1);
    const scene = renderer.renderCalls[0].scene;
    expect(renderer.renderCalls[0].camera.aspect).toBe(1);
    const group = currentGroup(renderer);
    const body = bodyMesh(renderer);
    const geom = body.geometry;
    expect(geom.getAttribute('position').count).toBe(40485);
    expect(geom.getAttribute('paint').count).toBe(40485);
    expect(geom.getAttribute('uv').count).toBe(40485);
    expect(geom.getIndex().count).toBe(130551);
    expect(body.material).toBeInstanceOf(MeshStandardMaterial);
    expect(body.material.side).toBe(2);
    const floorMesh = group.children.find((child: any) => child.material instanceof MeshBasicMaterial);
    expect(floorMesh).toBeDefined();
    expect(floorMesh.material.map).toBeDefined();
    expect(floorMesh.material.transparent).toBe(true);
    expect(floorMesh.rotation.x).toBeCloseTo(-Math.PI / 2, 6);
    expect(ctx2d.createRadialGradient).toHaveBeenCalledTimes(11);
    expect(ctx2d.fillRect).toHaveBeenCalledTimes(11);

    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));
    expect(
      paintDiff(
        renderer,
        skin,
        paintMuscles(
          skin,
          shares.map((value) => 0.8 * value),
          0,
        ),
      ),
    ).toBe(0);
    expect(bodyPositionDiff(renderer, skin, 0, { good: 1 })).toBe(0);

    const shader: any = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>',
    };
    body.material.onBeforeCompile(shader, {});
    expect(shader.uniforms.paint_tint.value).toBeInstanceOf(Color);
    expect(shader.uniforms.paint_tint.value.getHex()).toBe(0xff5a4e);
    expect(shader.uniforms.paint_most.value).toBeCloseTo(0.8, 6);
    expect(shader.uniforms.paint_gain.value).toBeCloseTo(1, 6);
    expect(shader.uniforms.paint_bias.value).toBe(0);
    expect(shader.vertexShader).toContain('vPaint');
    expect(shader.fragmentShader).toContain('paint_tint');

    const oldGeometryDispose = vi.spyOn(body.geometry, 'dispose');
    const oldMaterialDispose = vi.spyOn(body.material, 'dispose');
    const oldFloorMapDispose = vi.spyOn(floorMesh.material.map, 'dispose');
    onFrame.mockClear();

    await expect(player.load('dumbbell-lateral-raise', 'male')).resolves.toBe(true);
    expect(oldGeometryDispose).toHaveBeenCalledTimes(1);
    expect(oldMaterialDispose).toHaveBeenCalledTimes(1);
    expect(oldFloorMapDispose).toHaveBeenCalledTimes(1);
    expect(player.frames).toBe(96);
    expect(hoisted.textureRequests).toHaveLength(1);
    expect(net.calls.some((call) => call.url.endsWith('/equipment/dumbbell.json'))).toBe(true);
    expect(onFrame).toHaveBeenCalledWith(0);
    raf.step(1100);
    const scene2 = currentScene(renderer);
    expect(scene2).toBe(scene);
    const group2 = currentGroup(renderer);
    // body + 2 пропа (dumbbell на gripL/gripR) + floor (shadows клипа)
    expect(group2.children).toHaveLength(4);
    expect(group2.children[1]).not.toBe(group2.children[2]);
    expect(group2.children[1].geometry).toBe(group2.children[2].geometry);
    expect(group2.children[3].material).toBeInstanceOf(MeshBasicMaterial);

    await expect(player.load('cable-low-single-arm-lateral-raise', 'male')).resolves.toBe(true);
    expect(player.frames).toBe(96);
    for (const name of [
      'set-bbcb2bc4f31f',
      'gym-cable-column',
      'gym-cable-column-3',
      'gym-cable-column-1',
      'gym-cable-column-2',
    ]) {
      expect(net.calls.some((call) => call.url.endsWith(`/${name}.json`))).toBe(true);
      expect(net.calls.some((call) => call.url.endsWith(`/${name}.bin`))).toBe(true);
    }
    raf.step(1200);
    const group3 = currentGroup(renderer);
    // body + stationary + 10 parts + 2 pieces + 2 rigid + floor (shadows клипа)
    expect(group3.children).toHaveLength(1 + 1 + 10 + 4 + 1);
    const equipmentMeshes = group3.children.filter((child: any) => Array.isArray(child.material));
    expect(equipmentMeshes).toHaveLength(5);
    expect(equipmentMeshes.every((mesh: any) => mesh.geometry.groups.length >= 1)).toBe(true);
    const geometryTypes = group3.children.map((child: any) => child.geometry?.type);
    expect(geometryTypes.filter((name: string) => name === 'CylinderGeometry')).toHaveLength(8);
    expect(geometryTypes.filter((name: string) => name === 'BoxGeometry')).toHaveLength(2);
  });

  it('load: ошибки fetch/текстуры, повтор после ошибки и отмена предыдущей загрузки → false', async () => {
    const { player } = createPlayer();
    await expect(player.load('does-not-exist', 'male')).rejects.toThrow(
      '404 for http://tf.test/biomechanics/talktofit/clips/does-not-exist-male.bin',
    );
    expect(player.frames).toBe(0);

    net = installPublicFetch((url) => {
      if (url.endsWith('/rigs/body-grip-male.json')) return new Response('boom', { status: 500 });
      return null;
    });
    const second = createPlayer();
    await expect(second.player.load('barbell-squat', 'male')).rejects.toThrow(/500 for .*rigs\/body-grip-male\.json/);
    expect(second.player.frames).toBe(0);

    net = installPublicFetch();
    hoisted.textureRequests.length = 0;
    hoisted.failTextureUrl = 'skins/male.jpg';
    const third = createPlayer();
    await expect(third.player.load('barbell-squat', 'male')).rejects.toThrow('failed texture');
    expect(third.player.frames).toBe(0);
    hoisted.failTextureUrl = null;
    await expect(third.player.load('barbell-squat', 'male')).resolves.toBe(true);
    expect(third.player.frames).toBe(120);
    expect(hoisted.textureRequests.filter((url) => url.endsWith('/skins/male.jpg'))).toHaveLength(2);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    net = installPublicFetch((url) => {
      if (url.endsWith('/clips/barbell-squat-male.bin')) {
        return gate.then(() => {
          const data = fs.readFileSync(path.join(PUB, 'clips', 'barbell-squat-male.bin'));
          return new Response(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), { status: 200 });
        });
      }
      return null;
    });
    const fourth = createPlayer();
    const firstLoad = fourth.player.load('barbell-squat', 'male');
    const secondLoad = fourth.player.load('dumbbell-lateral-raise', 'male');
    await expect(secondLoad).resolves.toBe(true);
    expect(fourth.player.frames).toBe(96);
    const gatedCall = net.calls.find((call) => call.url.endsWith('/clips/barbell-squat-male.bin'))!;
    expect(gatedCall.init?.signal?.aborted).toBe(true);
    release();
    await expect(firstLoad).resolves.toBe(false);
    expect(fourth.player.frames).toBe(96);
  });

  it('play/pause/seek/tick: no-op на том же кадре, wrap, пауза, скорость, clamp dt, rushes', async () => {
    const onFrame = vi.fn();
    const fresh = createPlayer();
    fresh.player.seek(10);
    expect(fresh.player.frame).toBe(0);
    fresh.player.dispose();
    raf = makeRaf();

    const { player, renderer, controls } = createPlayer({ onFrame });
    await player.load('barbell-squat', 'male');
    player.pause();
    raf.step(1000);
    expect(raf.pending.size).toBe(0);
    onFrame.mockClear();
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));

    player.seek(30);
    expect(player.frame).toBe(30);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenLastCalledWith(30);
    expect(bodyPositionDiff(renderer, skin, 30, { good: 1 })).toBe(0);
    player.seek(30);
    player.seek(30.2);
    expect(onFrame).toHaveBeenCalledTimes(1);
    player.seek(30.6);
    expect(player.frame).toBe(31);
    expect(onFrame).toHaveBeenCalledTimes(2);
    player.seek(-1);
    expect(player.frame).toBe(119);
    expect(bodyPositionDiff(renderer, skin, 119, { good: 1 })).toBe(0);
    player.seek(120);
    expect(player.frame).toBe(0);
    player.seek(121);
    expect(player.frame).toBe(1);
    expect(bodyPositionDiff(renderer, skin, 1, { good: 1 })).toBe(0);

    player.seek(10);
    onFrame.mockClear();
    raf.step(2000);
    expect(renderer.renderCalls.length).toBeGreaterThan(1);
    expect(onFrame).not.toHaveBeenCalled();
    expect(player.frame).toBe(10);
    expect(raf.pending.size).toBe(0);

    player.play();
    expect(raf.pending.size).toBe(1);
    player.speed = 2;
    raf.step(3000);
    expect(player.frame).toBe(10);
    raf.step(3100);
    expect(player.frame).toBe(15);
    expect(onFrame).toHaveBeenLastCalledWith(15);
    raf.step(11000);
    expect(player.frame).toBe(20);
    expect(controls.updates.length).toBeGreaterThan(0);
    expect(controls.updates[controls.updates.length - 1]).toBeCloseTo(1 / 12, 6);
    expect(player.playing).toBe(true);
    player.pause();
    expect(raf.pending.size).toBe(1);

    // rushes: tempo-клип без timings ускоряет воспроизведение вдвое
    player.dispose();
    raf = makeRaf();
    const rushed = createPlayer({ onFrame });
    await rushed.player.load('seated-leg-curl', 'male');
    rushed.player.pause();
    raf.step(4000);
    onFrame.mockClear();
    rushed.player.play();
    raf.step(5000);
    raf.step(5100);
    expect(rushed.player.frame).toBe(2); // tempo ещё нет в weights → множитель 1
    rushed.player.pause();
    rushed.player.compare({ id: 'tempo', region: 'torso' }, true);
    let time = 6000;
    for (let i = 0; i < 10; i++) {
      raf.step(time);
      time += 100;
    }
    rushed.player.play();
    raf.step(8000);
    raf.step(8100);
    expect(rushed.player.frame).toBe(7); // 2.5 + 1/12*30*1*(1+1) = 7.5 → 7
    rushed.player.dispose();
  });

  it('select и setColors: карта мышц по выбору, акцент/фон и uniform-шейдер', async () => {
    const { player, renderer } = createPlayer({ accent: 0x03d173, background: 0x0b1120 });
    expect(() => player.select(2)).not.toThrow();
    expect(() => player.setColors(0x112233, null)).not.toThrow();
    raf.step(0);
    expect(renderer.renderCalls).toHaveLength(1);
    expect(renderer.renderCalls[0].scene.background).toBeNull();
    player.setColors(0x03d173, 0x0b1120);

    const shares = [1, 0.9, 0.5, 0.4, 0.35];
    await player.load('barbell-squat', 'male', shares);
    raf.step(100);
    const scene = currentScene(renderer);
    expect(scene.background).toBeInstanceOf(Color);
    expect((scene.background as Color).getHex()).toBe(0x0b1120);
    const material = bodyMesh(renderer).material as MeshStandardMaterial;
    const uniforms = () => {
      const value: any = {
        uniforms: {},
        vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>',
      };
      material.onBeforeCompile(value, {} as any);
      return value.uniforms;
    };
    expect(uniforms().paint_tint.value.getHex()).toBe(0x03d173);

    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));
    const scaled = shares.map((value) => 0.8 * value);
    expect(paintDiff(renderer, skin, paintMuscles(skin, scaled, 0))).toBe(0);
    player.select(1);
    expect(paintDiff(renderer, skin, paintMuscles(skin, scaled, 1))).toBe(0);
    player.select(2);
    expect(paintDiff(renderer, skin, paintMuscles(skin, scaled, 2))).toBe(0);
    player.select(0);
    expect(paintDiff(renderer, skin, paintMuscles(skin, scaled, 0))).toBe(0);

    player.setColors(0x112233, 0x223344);
    expect(uniforms().paint_tint.value.getHex()).toBe(0x112233);
    expect((scene.background as Color).getHex()).toBe(0x223344);
    player.setColors(0xaabbcc, null);
    expect(uniforms().paint_tint.value.getHex()).toBe(0xaabbcc);
    expect(scene.background).toBeNull();
  });

  it('compare: mistake/good, spot paint, guide-камера и плавный переход весов', async () => {
    const onFrame = vi.fn();
    const { player, renderer, controls } = createPlayer({ onFrame });
    expect(() => player.compare({ id: 'knees', region: 'knees' }, true)).not.toThrow();
    await player.load('barbell-squat', 'male', [1, 0.9, 0.5, 0.4, 0.35]);
    player.pause();
    raf.step(1000);
    expect(raf.pending.size).toBe(0);
    onFrame.mockClear();
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));
    const material = bodyMesh(renderer).material as MeshStandardMaterial;
    const uniforms = () => {
      const value: any = {
        uniforms: {},
        vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>',
      };
      material.onBeforeCompile(value, {} as any);
      return value.uniforms;
    };
    expect(bodyPositionDiff(renderer, skin, 0, { good: 1 })).toBe(0);

    let time = 2000;
    const tick = (advance = 100) => {
      raf.step(time);
      time += advance;
    };

    player.compare({ id: 'knees', region: 'knees' }, true);
    const spot = paintSpot(skin, 'knees', 0.1)!;
    expect(spot).not.toBeNull();
    expect(paintDiff(renderer, skin, spot)).toBe(0);
    expect(uniforms().paint_tint.value.getHex()).toBe(0xff2417);
    expect(uniforms().paint_most.value).toBeCloseTo(0.9, 6);
    expect(uniforms().paint_gain.value).toBeCloseTo(1.2, 6);
    expect(uniforms().paint_bias.value).toBe(0);

    const homeTarget = controls.target.clone();
    tick();
    tick();
    skin.pose(0, { good: 1 });
    const goodPose = skin.points.slice();
    skin.pose(0, { knees: 1 });
    const kneesPose = skin.points.slice();
    expect(arraysEqual(goodPose, kneesPose)).toBe(false);
    const midAttr = bodyMesh(renderer).geometry.getAttribute('position').array as Float32Array;
    let differsGood = 0;
    let differsKnees = 0;
    for (let i = 0; i < skin.weld.length; i++) {
      const k = 3 * skin.weld[i];
      if (
        Math.abs(midAttr[3 * i] - goodPose[k]) > 1e-4 ||
        Math.abs(midAttr[3 * i + 1] - goodPose[k + 1]) > 1e-4 ||
        Math.abs(midAttr[3 * i + 2] - goodPose[k + 2]) > 1e-4
      )
        differsGood += 1;
      if (
        Math.abs(midAttr[3 * i] - kneesPose[k]) > 1e-4 ||
        Math.abs(midAttr[3 * i + 1] - kneesPose[k + 1]) > 1e-4 ||
        Math.abs(midAttr[3 * i + 2] - kneesPose[k + 2]) > 1e-4
      )
        differsKnees += 1;
    }
    expect(differsGood).toBeGreaterThan(0);
    expect(differsKnees).toBeGreaterThan(0);
    expect(controls.target.distanceTo(homeTarget)).toBeGreaterThan(0);
    expect(controls.updates).toEqual([]);

    let guard = 0;
    while (raf.pending.size > 0 && guard++ < 20) tick();
    expect(guard).toBeLessThan(20);
    expect(bodyPositionDiff(renderer, skin, 0, { knees: 1 })).toBe(0);
    const guide = clip.header.guides!.knees;
    const camera = renderer.renderCalls[renderer.renderCalls.length - 1].camera;
    expect(controls.target.distanceTo(new Vector3(...guide.center))).toBeLessThan(1e-5);
    const fovRad = (6 * Math.PI) / 180;
    const tall = Math.max(guide.height, guide.width / camera.aspect);
    const expectedDistance = tall / (2 * Math.tan(fovRad / 2));
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(expectedDistance, 3);
    const direction = camera.position.clone().sub(controls.target).normalize();
    expect(direction.dot(new Vector3(...guide.from).normalize())).toBeCloseTo(1, 5);

    // повторный compare того же mistake: weights[id] === 1 → change=null, place=false
    player.compare({ id: 'knees', region: 'knees' }, true);
    expect(raf.pending.size).toBe(1);
    tick();
    expect(raf.pending.size).toBe(0);
    expect(controls.target.distanceTo(new Vector3(...guide.center))).toBeLessThan(1e-5);

    // wrong=false → good-форма, но подсветка остаётся точечной (зелёный tint), place=false.
    // repaint() считает paintSpot по текущей позе скина (после перехода к knees), а затем draw() меняет позу.
    skin.pose(0, { knees: 1 });
    const spotOnKnees = paintSpot(skin, 'knees', 0.1)!;
    player.compare({ id: 'knees', region: 'knees' }, false);
    expect(uniforms().paint_tint.value.getHex()).toBe(0x03d173);
    expect(controls.target.distanceTo(new Vector3(...guide.center))).toBeLessThan(1e-5);
    expect(paintDiff(renderer, skin, spotOnKnees)).toBe(0);
    let guard2 = 0;
    while (raf.pending.size > 0 && guard2++ < 20) tick();
    expect(guard2).toBeLessThan(20);
    expect(bodyPositionDiff(renderer, skin, 0, { good: 1 })).toBe(0);
    expect(onFrame.mock.calls.length).toBeGreaterThan(0);

    // from содержит good и knees, to=good → ветка weights[to] ?? 0 с существующим ключом
    player.compare({ id: 'knees', region: 'knees' }, true);
    tick();
    tick();
    player.compare({ id: 'knees', region: 'knees' }, false);
    let guard3 = 0;
    while (raf.pending.size > 0 && guard3++ < 20) tick();
    expect(guard3).toBeLessThan(20);
    expect(bodyPositionDiff(renderer, skin, 0, { good: 1 })).toBe(0);

    // compare(null): мышцы вместо spot, возврат к home-камере
    const musclePaint = paintMuscles(skin, [0.8, 0.72, 0.4, 0.32, 0.28], 0);
    player.compare(null);
    expect(uniforms().paint_tint.value.getHex()).toBe(0xff5a4e);
    expect(uniforms().paint_most.value).toBeCloseTo(0.8, 6);
    expect(paintDiff(renderer, skin, musclePaint)).toBe(0);
    let guard4 = 0;
    while (raf.pending.size > 0 && guard4++ < 20) tick();
    expect(guard4).toBeLessThan(20);
    expect(controls.target.distanceTo(new Vector3(...clip.header.camera.center))).toBeLessThan(1e-5);

    // неизвестный mistake без guide → home-камера, без radius → мышцы
    player.compare({ id: 'ghost', region: 'knees' }, true);
    expect(uniforms().paint_tint.value.getHex()).toBe(0xff5a4e);
    expect(paintDiff(renderer, skin, musclePaint)).toBe(0);
    let guard5 = 0;
    while (raf.pending.size > 0 && guard5++ < 20) tick();
    expect(guard5).toBeLessThan(20);
    expect(controls.target.distanceTo(new Vector3(...clip.header.camera.center))).toBeLessThan(1e-5);

    // известный guide с неизвестным регионом → paintSpot=null → фолбэк на мышцы
    player.compare({ id: 'knees', region: 'no-such-region' }, true);
    expect(uniforms().paint_tint.value.getHex()).toBe(0xff5a4e);
    expect(paintDiff(renderer, skin, musclePaint)).toBe(0);
    player.dispose();
  });

  it('compare в prefers-reduced-motion: мгновенные веса/поза/камера, autoRotate=false', async () => {
    setReducedMotion(true);
    const { player, renderer, controls } = createPlayer();
    await player.load('barbell-squat', 'male', [1, 0.9, 0.5, 0.4, 0.35]);
    expect(controls.autoRotate).toBe(false);
    player.pause();
    raf.step(1000);
    const clip = readClip(readPublic('clips/barbell-squat-male.bin'));
    const skin = new Skin(clip, makePublicRig('body-grip-male'));
    const guide = clip.header.guides!.knees;
    player.compare({ id: 'knees', region: 'knees' }, true);
    expect(bodyPositionDiff(renderer, skin, 0, { knees: 1 })).toBe(0);
    expect(controls.target.x).toBeCloseTo(guide.center[0], 6);
    expect(controls.target.y).toBeCloseTo(guide.center[1], 6);
    expect(controls.target.z).toBeCloseTo(guide.center[2], 6);
    expect(raf.pending.size).toBe(1);
    player.compare(null);
    expect(bodyPositionDiff(renderer, skin, 0, { good: 1 })).toBe(0);
    expect(controls.target.x).toBeCloseTo(clip.header.camera.center[0], 6);
    expect(controls.target.y).toBeCloseTo(clip.header.camera.center[1], 6);
    expect(controls.target.z).toBeCloseTo(clip.header.camera.center[2], 6);
    player.dispose();
  });

  it('tick: при mistake/move controls.update не вызывается даже при playing', async () => {
    const { player, controls } = createPlayer();
    await player.load('barbell-squat', 'male');
    player.pause();
    raf.step(1000);
    expect(controls.updates).toEqual([]);
    player.play();
    player.compare({ id: 'knees', region: 'knees' }, true);
    for (let i = 0; i < 10; i++) raf.step(1100 + i * 100);
    expect(controls.updates).toEqual([]);
    player.compare(null);
    let time = 2200;
    for (let i = 0; i < 12; i++) {
      raf.step(time);
      time += 100;
    }
    expect(controls.updates.length).toBeGreaterThan(0);
    player.dispose();
  });

  it('dispose: идемпотентно, снимает слушатели, освобождает геометрию/материалы/текстуры/renderer, гасит rAF', async () => {
    const canvas = makeCanvas();
    const removeCanvas = vi.spyOn(canvas, 'removeEventListener');
    const addWindow = vi.spyOn(window, 'addEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const { player, renderer, controls } = createPlayer({ canvas });
    const windowResize = addWindow.mock.calls.find((call) => call[0] === 'resize')![1];
    await player.load('barbell-squat', 'male', [1, 0.9, 0.5, 0.4, 0.35]);
    raf.step(1000);
    const scene = currentScene(renderer);
    const group = currentGroup(renderer);
    const body = bodyMesh(renderer);
    const floor = group.children.find((child: any) => child.material instanceof MeshBasicMaterial);
    const bodyGeometryDispose = vi.spyOn(body.geometry, 'dispose');
    const bodyMaterialDispose = vi.spyOn(body.material, 'dispose');
    const floorGeometryDispose = vi.spyOn(floor.geometry, 'dispose');
    const floorMaterialDispose = vi.spyOn(floor.material, 'dispose');
    const floorMapDispose = vi.spyOn(floor.material.map, 'dispose');
    const rendererDispose = vi.spyOn(renderer, 'dispose');
    const controlsDispose = vi.spyOn(controls, 'dispose');
    const pendingTick = raf.peek();
    expect(pendingTick).toBeDefined();
    const pendingId = [...raf.pending.keys()][0];
    const textureLoad = hoisted.textureLoads[0];

    player.dispose();
    expect(controlsDispose).toHaveBeenCalledTimes(1);
    expect(rendererDispose).toHaveBeenCalledTimes(1);
    expect(bodyGeometryDispose).toHaveBeenCalledTimes(1);
    expect(bodyMaterialDispose).toHaveBeenCalledTimes(1);
    expect(floorGeometryDispose).toHaveBeenCalledTimes(1);
    expect(floorMaterialDispose).toHaveBeenCalledTimes(1);
    expect(floorMapDispose).toHaveBeenCalledTimes(1);
    expect(removeCanvas.mock.calls.map((call) => call[0])).toEqual(['pointerdown', 'pointerup']);
    expect(removeWindow).toHaveBeenCalledWith('resize', windowResize);
    expect(raf.cancelled).toContain(pendingId);
    expect(raf.pending.size).toBe(0);
    expect(scene.children.includes(group)).toBe(false);
    await Promise.resolve();
    expect(textureLoad.disposed).toBe(1);

    player.dispose();
    expect(rendererDispose).toHaveBeenCalledTimes(1);
    expect(controlsDispose).toHaveBeenCalledTimes(1);
    expect(bodyGeometryDispose).toHaveBeenCalledTimes(1);

    player.play();
    player.select(1);
    controls.trigger('change');
    expect(raf.pending.size).toBe(0);
    const rendersBefore = renderer.renderCalls.length;
    pendingTick!(2000);
    expect(renderer.renderCalls.length).toBe(rendersBefore);
  });

  it('dispose до загрузки и отмена pending load; отклонённая текстура после dispose без unhandled rejection', async () => {
    const canvas = makeCanvas();
    const addWindow = vi.spyOn(window, 'addEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const { player, renderer, controls } = createPlayer({ canvas });
    const windowResize = addWindow.mock.calls.find((call) => call[0] === 'resize')![1];
    player.dispose();
    expect(controls.disposeCalls).toBe(1);
    expect(renderer.disposeCalls).toBe(1);
    expect(removeWindow).toHaveBeenCalledWith('resize', windowResize);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    net = installPublicFetch((url) => {
      if (url.endsWith('/clips/barbell-squat-male.bin')) {
        return gate.then(() => {
          const data = fs.readFileSync(path.join(PUB, 'clips', 'barbell-squat-male.bin'));
          return new Response(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), { status: 200 });
        });
      }
      return null;
    });
    const pending = createPlayer();
    const loading = pending.player.load('barbell-squat', 'male');
    pending.player.dispose();
    const clipCall = net.calls.find((call) => call.url.endsWith('/clips/barbell-squat-male.bin'))!;
    expect(clipCall.init?.signal?.aborted).toBe(true);
    release();
    await expect(loading).resolves.toBe(false);
    expect(pending.player.frames).toBe(0);

    let rejectTexture!: (error: Error) => void;
    let textureStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      textureStarted = resolve;
    });
    hoisted.textureHook = () => {
      textureStarted();
      return new Promise((_resolve, reject) => {
        rejectTexture = reject;
      });
    };
    const late = createPlayer();
    const lateLoad = late.player.load('barbell-squat', 'male');
    await started;
    late.player.dispose();
    rejectTexture(new Error('texture rejected after dispose'));
    await expect(lateLoad).rejects.toThrow('texture rejected after dispose');
  });

  it('синтетический клип: water/shadow, примитивы всех форм, fixed/moving parts, pick → onMuscle(1)/0', async () => {
    const rig = makeSynthRig({
      joints: ['pelvis'],
      vertices: [
        [-0.2, 0.8, 0],
        [0.2, 0.8, 0],
        [0, 1.2, 0],
      ],
      faces: [0, 1, 2],
      boneJoints: [0, 0, 0],
    });
    const clip = makeSynthClip({
      rig: 'pick-rig',
      depth: [0.5],
      paths: { good: identityKeys(1, 2) },
      faces: [0],
      counts: [0, 3],
      extras: { goodParts: new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 2, 0]) },
      extra: {
        water: 1.25,
        shadows: [[0, 0, 0.1, 0.1]],
        parts: [
          [2, 0.1, 0.1, 0xd4dcde],
          [1, 0.1, 0.2, 0x884422, 0, 0, 0, 0, 1, 0],
          [0, 0.05, 0.05, 0x223344, 1, 1, 1, 1, 1, 1],
        ],
        camera: { center: [0, 1, 0], from: [0, 0, 1], height: 2, width: 3 } as Framing,
      },
    });
    net = installPublicFetch((url) => {
      if (url.endsWith('/clips/pick-clip-male.bin')) return new Response(clip.buffer.slice(0), { status: 200 });
      if (url.endsWith('/rigs/pick-rig.json')) {
        return new Response(JSON.stringify(rig.asset.header), { status: 200 });
      }
      if (url.endsWith('/rigs/pick-rig.bin')) return new Response(rig.buffer.slice(0), { status: 200 });
      return null;
    });
    const onMuscle = vi.fn();
    const { player, canvas, renderer } = createPlayer({ onMuscle });
    player.pause();
    dispatchPointer(canvas, 'pointerdown', 150, 150);
    dispatchPointer(canvas, 'pointerup', 150, 150);
    expect(onMuscle).not.toHaveBeenCalled();

    await expect(player.load('pick-clip', 'male')).resolves.toBe(true);
    expect(player.frames).toBe(1);
    expect(player.fps).toBe(30);
    raf.step(1000);
    const group = currentGroup(renderer);
    expect(group.children).toHaveLength(5); // body + sphere + fixed box + fixed cylinder + water
    const sphere = group.children.find((child: any) => child.geometry?.type === 'SphereGeometry');
    const box = group.children.find((child: any) => child.geometry?.type === 'BoxGeometry');
    const hidden = group.children.find((child: any) => child.geometry?.type === 'CylinderGeometry');
    const water = group.children.find((child: any) => child.material?.opacity === 0.32);
    expect(sphere).toBeDefined();
    expect(box).toBeDefined();
    expect(hidden).toBeDefined();
    expect(water).toBeDefined();
    expect(sphere.scale.y).toBeCloseTo(1.5, 5);
    expect(sphere.position.y).toBeCloseTo(0.75, 5);
    expect(sphere.material.roughness).toBeCloseTo(0.35, 6); // STEEL цвет
    expect(box.position.y).toBeCloseTo(0.5, 5);
    expect(box.scale.y).toBeCloseTo(1, 5);
    expect(box.visible).toBe(true);
    expect(box.material.roughness).toBeCloseTo(0.72, 6);
    expect(hidden.visible).toBe(false); // нулевая длина → stretch скрывает меш
    expect(water.material.transparent).toBe(true);
    expect(water.material.depthWrite).toBe(false);
    expect(water.position.y).toBeCloseTo(1.25, 6);
    expect(water.rotation.x).toBeCloseTo(-Math.PI / 2, 6);
    expect(water.renderOrder).toBe(5);
    expect(ctx2d.createRadialGradient).not.toHaveBeenCalled();

    dispatchPointer(canvas, 'pointerdown', 150, 150);
    expect(onMuscle).not.toHaveBeenCalled();
    dispatchPointer(canvas, 'pointerup', 150, 150);
    expect(onMuscle).toHaveBeenCalledTimes(1);
    expect(onMuscle).toHaveBeenLastCalledWith(1);
    dispatchPointer(canvas, 'pointerdown', 5, 5);
    dispatchPointer(canvas, 'pointerup', 5, 5);
    expect(onMuscle).toHaveBeenLastCalledWith(0);
    onMuscle.mockClear();
    dispatchPointer(canvas, 'pointerdown', 150, 150);
    dispatchPointer(canvas, 'pointerup', 160, 150);
    expect(onMuscle).not.toHaveBeenCalled();

    const plain = createPlayer();
    await plain.player.load('pick-clip', 'male');
    dispatchPointer(plain.canvas, 'pointerdown', 150, 150);
    dispatchPointer(plain.canvas, 'pointerup', 150, 150);
    plain.player.dispose();
    player.dispose();
  });
});
