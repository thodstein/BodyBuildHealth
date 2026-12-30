/**
 * BiomechanicsLiveAnatomy3D.tsx — «живой риг» анатомии human-muscle-rig v1.2.0 (CC BY 4.0).
 *
 * Three.js 0.160.1 WebGL2 PBR, локальные GLB `public/models/human-muscle-rig{,.female}.complete.meshopt.glb`
 * (2.17/2.19 МБ, glTF 2.0 + EXT_meshopt_compression + KHR_mesh_quantization):
 *  - 1 mesh / 4 примитива-слоя по материалам `muscles` / `bones` / `connective` / `shell` (порядок GLB);
 *    1 скин на 118 суставов (LBS-скиннинг, 4 веса на вершину); 8 встроенных клипов анимаций
 *    (crunch, side_bend, chin_up, push_up, handstand_push_up, jumping_jack, pike_push_up, squat);
 *  - встроенная палитра-текстура 2048×8 (512 ячеек по 4 px, 8 строк shade; shadeMin 0.42 → 1.0):
 *    читается из GLB и заменяется собственной DataTexture (flipY=false, sRGB), чтобы подсвечивать
 *    ячейки мышц без пересоздания сцены: Heatmap (`heatmapByGroup`, 0..1 → `heatmapColor`) и amber
 *    `#ffb020` для выбранной группы движка (28 групп, включая mastication/deep_hip_rotators/hip/shoulder);
 *  - raycast по видимым мышцам → UV.u → ячейка палитры (512) → `hmrStructureByCell` → структура HMR,
 *    группа и группы движка → `onPickStructure`;
 *  - орбита/зум/ракурсы (`view`/`zoom`/`fitNonce`), `clip` + `playing` + `clipTimePct` (пауза применяет
 *    позу), `clip=null` — rest-поза (сохранённые rest-TRS костей); при `prefers-reduced-motion` — rest;
 *  - модель ставится ступнями на y=0 (rest min y ≈ −0.073) и центрируется по x/z после загрузки;
 *  - один rAF с гейтом `active`/видимости/`document.hidden`, ResizeObserver, полный dispose
 *    (renderer, controls, geometry/materials, palette DataTexture, PMREM, mixer, rAF, наблюдатели);
 *    поздние колбэки GLTFLoader после unmount игнорируются; без WebGL/GLB — честный fallback без
 *    примитивов вместо анатомии.
 *
 * Детерминированно (без Math.random / Date.now), offline-first (только локальные ассеты через BASE_URL).
 * Анатомическая справка; не диагноз.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { heatmapColor } from '../../../engines/biomechanics/muscles';
import type { HmrExternalPose } from '../../../engines/biomechanics/hmr-retarget';
import {
  HMR_BUNDLE_CELLS,
  HMR_GROUP_TO_ENGINE_GROUPS,
  HMR_LAYER_IDS,
  HMR_MODEL_FILES,
  HMR_PALETTE,
  HMR_STRUCTURES,
  hmrCellsForBundle,
  hmrStructureByCell,
  type HmrLayerId,
  type HmrStructure,
} from '../../../data/biomechanics/human-muscle-rig-map';
import './BiomechanicsLiveAnatomy3D.css';

export type LiveAnatomyView = 'oblique' | 'side' | 'front';
export type LiveAnatomyLocale = 'ru' | 'en';
export type LiveAnatomyPoseSource = 'motion' | 'clip' | 'rest';

export interface LiveAnatomyPickInfo {
  cell: number;
  structureId: string;
  groupId: string;
  nameEn: string;
  engineGroupIds: string[];
}

export interface LiveAnatomyReadyInfo {
  clips: number;
  joints: number;
  triangles: number;
  layers: number;
}

export interface BiomechanicsLiveAnatomy3DProps {
  sex: 'male' | 'female';
  active?: boolean;
  className?: string;
  /** Выбранная группа движка (28 groupId из full-body-muscles.json) — amber-подсветка её мышц. */
  selectedGroupId?: string | null;
  /** Выбранный пучок движка (bundleId из 107) — amber-подсветка его ячеек палитры. */
  selectedBundleId?: string | null;
  /** Heatmap по группам движка (0..1): ячейки мышц группы окрашиваются `heatmapColor`. */
  heatmapByGroup?: Readonly<Record<string, number>> | null;
  /** Живая по-пучковая активация 0..1 (102/107 пучков через `HMR_BUNDLE_CELLS`) — динамически красит палитру 512 ячеек. */
  muscleActivations?: Readonly<Record<string, number>> | null;
  showMuscles?: boolean;
  showBones?: boolean;
  showConnective?: boolean;
  showShell?: boolean;
  /** Имя клипа из HMR_CLIPS; null/undefined — rest-поза. */
  clip?: string | null;
  playing?: boolean;
  /** Позиция клипа 0..100%, применяется и на паузе. */
  clipTimePct?: number;
  /**
   * Внешняя статическая поза от ретаргета FULL_BODY-кадра (`hmr-retarget.ts`): приоритет выше клипа
   * (mixer останавливается, rest сбрасывается, кватернионы/позиция pelvis применяются по именам костей).
   * `prefers-reduced-motion` статическую позу не блокирует; при снятии возвращается обычная логика клипа/rest.
   */
  externalPose?: HmrExternalPose | null;
  view?: LiveAnatomyView;
  /** Масштаб камеры 1..2.2. */
  zoom?: number;
  /** Увеличивается кнопкой Fit — сброс орбиты/дистанции к пресету ракурса. */
  fitNonce?: number;
  onPickStructure?: (info: LiveAnatomyPickInfo) => void;
  onReady?: (info: LiveAnatomyReadyInfo) => void;
  onUnavailable?: (reason: string) => void;
  /** Язык служебных строк сцены (fallback/бейдж/подсказки); по умолчанию 'ru'. */
  locale?: LiveAnatomyLocale;
}

function formatTris(tris: number, locale: LiveAnatomyLocale = 'ru'): string {
  if (!Number.isFinite(tris) || tris <= 0) return '—';
  if (tris >= 1_000_000) {
    return locale === 'en' ? `${(tris / 1_000_000).toFixed(2)}M` : `${(tris / 1_000_000).toFixed(2)} млн`;
  }
  return locale === 'en' ? `${Math.round(tris / 1000)}k` : `${Math.round(tris / 1000)} тыс.`;
}

/** Служебные строки сцены RU/EN (чистая таблица — тестируется без WebGL). */
export const LIVE_ANATOMY_CHROME_TEXT: Record<
  LiveAnatomyLocale,
  {
    aria: (sex: 'male' | 'female') => string;
    loading: string;
    ready: (clips: number, joints: number, tris: number) => string;
    hint: string;
    badge: string;
    fallbackKicker: string;
    /** Причина недоступности для fallback: RU — как есть, EN — перевод известных причин без кириллицы. */
    reason: (raw: string) => string;
    fallbackDefault: (reason: string) => string;
  }
> = {
  ru: {
    aria: (sex) =>
      `Живой риг анатомии (${sex === 'female' ? 'женская' : 'мужская'} модель): скелет, 4 слоя, 8 анимаций; анатомическая справка, не диагноз`,
    loading: 'Загрузка живого рига анатомии…',
    ready: (clips, joints, tris) => `${clips} клипов · ${joints} суставов · ${formatTris(tris, 'ru')} треуг.`,
    hint: 'Клик по мышце — выбор · перетаскивание — орбита · колесо — масштаб',
    badge: 'Live rig · LBS · 4 слоя · 8 клипов',
    fallbackKicker: 'LIVE РИГ НЕДОСТУПЕН',
    reason: (raw) => raw,
    fallbackDefault: (reason) =>
      `Живой риг human-muscle-rig не загружен: ${reason}. 3D-сцена отключена; модель не подменяется примитивами — доступны список групп движка и карточка (вкладка «Анатомия»).`,
  },
  en: {
    aria: (sex) =>
      `Live anatomy rig (${sex === 'female' ? 'female' : 'male'} model): skeleton, 4 layers, 8 animations; reference anatomy, not a diagnosis`,
    loading: 'Loading the live anatomy rig…',
    ready: (clips, joints, tris) => `${clips} clips · ${joints} joints · ${formatTris(tris, 'en')} tris`,
    hint: 'Click a muscle to select · drag to orbit · wheel to zoom',
    badge: 'Live rig · LBS · 4 layers · 8 clips',
    fallbackKicker: 'LIVE RIG UNAVAILABLE',
    reason: (raw) => {
      const known: Record<string, string> = {
        'WebGL недоступен в этой среде': 'WebGL is not available in this environment',
        'WebGL-контекст недоступен': 'WebGL context is unavailable',
        'не удалось загрузить локальную 3D-модель': 'could not load the local 3D model',
      };
      if (known[raw]) return known[raw];
      if (/[А-Яа-яЁё]/.test(raw)) return 'the 3D scene is unavailable';
      return raw;
    },
    fallbackDefault: (reason) =>
      `Live human-muscle-rig model was not loaded: ${reason}. The 3D scene is off; the model is not replaced by primitives — the engine group list and card are available (Anatomy tab).`,
  },
};

const MAX_DPR = 1.75;
const AMBER_HEX = '#ffb020';
/** shadeMin из метаданных палитры human-muscle-rig (строка 0 = base × 0.42, строка 7 = base). */
const SHADE_MIN = 0.42;

const FALLBACK_HEIGHT = 1.71;
const FALLBACK_TARGET_Y = 0.86;
const FALLBACK_DIST = 2.95;

/** Ракурсы полного роста: модель в метрах, Y-up, лицом к +Z, левая сторона в +X. */
const VIEW_PRESETS: Record<LiveAnatomyView, { dir: [number, number, number] }> = {
  oblique: { dir: [0.6, 0.14, 0.79] },
  side: { dir: [1, 0.05, 0] },
  front: { dir: [0, 0.04, 1] },
};

/** Базовые цвета слоёв (row 7 = полный цвет) — только для резервной палитры, если PNG GLB не прочитан. */
const LAYER_BASE_RGB: Record<HmrLayerId, readonly [number, number, number]> = {
  muscles: [150, 152, 158],
  bones: [232, 226, 205],
  connective: [214, 219, 228],
  shell: [150, 152, 158],
};

function clampNum(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : min;
  return Math.max(min, Math.min(max, n));
}

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

function parseHexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/**
 * Ячейка палитры из UV.u (glTF: u = (cell + 0.5) / cells): floor(u·cells), clamp 0..cells-1;
 * нечисловое/NaN → 0. Чистая функция (используется raycast-пиком и тестами).
 */
export function hmrCellFromUv(u: number): number {
  if (typeof u !== 'number' || !Number.isFinite(u)) return 0;
  return Math.min(HMR_PALETTE.cells - 1, Math.max(0, Math.floor(u * HMR_PALETTE.cells)));
}

/** Подъём модели по Y, чтобы ступни стояли на y=0 (rest min y ≈ −0.073 у GLB); −0 нормализуется в 0. */
export function groundOffsetForMinY(minY: number): number {
  if (typeof minY !== 'number' || !Number.isFinite(minY)) return 0;
  const offset = -minY;
  return offset === 0 ? 0 : offset;
}

/**
 * Цвет Hex для ячейки структуры слоя мышц: heatmap (максимум по engine-группам структуры,
 * clamp 0..1 → `heatmapColor`) имеет приоритет; иначе выбранная группа → amber; иначе null
 * (базовый цвет палитры). Чистая функция (покрыта тестами).
 */
export function paletteColorForStructure(
  structure: Pick<HmrStructure, 'layer' | 'group'>,
  selectedGroupId: string | null | undefined,
  heatmapByGroup: Readonly<Record<string, number>> | null | undefined,
): string | null {
  if (structure.layer !== 'muscles') return null;
  const groups = HMR_GROUP_TO_ENGINE_GROUPS[structure.group] ?? [];
  if (groups.length === 0) return null;
  const heat = heatmapByGroup && typeof heatmapByGroup === 'object' ? heatmapByGroup : null;
  const selected = typeof selectedGroupId === 'string' && selectedGroupId ? selectedGroupId : null;
  let colorHex: string | null = null;
  if (heat) {
    let best = Number.NaN;
    for (const gid of groups) {
      if (!Object.prototype.hasOwnProperty.call(heat, gid)) continue;
      const raw = heat[gid];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
      const v = Math.max(0, Math.min(1, raw));
      if (Number.isNaN(best) || v > best) best = v;
    }
    if (!Number.isNaN(best)) colorHex = heatmapColor(best);
  }
  if (!colorHex && selected && groups.some((g) => g === selected)) colorHex = AMBER_HEX;
  return colorHex;
}

/**
 * Агрегирует по-пучковые активации 0..1 (`muscleActivations`) в карту `cell → maxActivation` (0..1)
 * через `HMR_BUNDLE_CELLS` (102 из 107 пучков). Невалидные/NaN значения игнорируются.
 */
export function computeBundlePaletteCells(
  muscleActivations: Readonly<Record<string, number>> | null | undefined,
): Map<number, number> {
  const out = new Map<number, number>();
  if (!muscleActivations || typeof muscleActivations !== 'object') return out;
  for (const [bundleId, rawVal] of Object.entries(muscleActivations)) {
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
    if (!Object.prototype.hasOwnProperty.call(HMR_BUNDLE_CELLS, bundleId)) continue;
    const act = Math.max(0, Math.min(1, rawVal));
    if (act < 0.04) continue;
    const cells = HMR_BUNDLE_CELLS[bundleId];
    for (const cell of cells) {
      const prev = out.get(cell);
      if (prev === undefined || act > prev) out.set(cell, act);
    }
  }
  return out;
}

/** Заливает ячейку палитры (4 px × 8 строк shade) базовым цветом с линейным градиентом SHADE_MIN..1. */
export function paintCell(bytes: Uint8Array, cell: number, rgb: readonly [number, number, number]): void {
  if (!Number.isInteger(cell) || cell < 0 || cell >= HMR_PALETTE.cells) return;
  const { width, rows, cellPixels } = HMR_PALETTE;
  for (let row = 0; row < rows; row++) {
    const f = SHADE_MIN + (1 - SHADE_MIN) * (row / Math.max(1, rows - 1));
    const r = Math.max(0, Math.min(255, Math.round(rgb[0] * f)));
    const g = Math.max(0, Math.min(255, Math.round(rgb[1] * f)));
    const b = Math.max(0, Math.min(255, Math.round(rgb[2] * f)));
    const y = row * width;
    for (let px = 0; px < cellPixels; px++) {
      const i = (y + cell * cellPixels + px) * 4;
      bytes[i] = r;
      bytes[i + 1] = g;
      bytes[i + 2] = b;
      bytes[i + 3] = 255;
    }
  }
}

/** Резервная палитра из цветов слоёв (если встроенный PNG GLB недоступен для чтения). */
function buildFallbackPalette(): Uint8Array {
  const bytes = new Uint8Array(HMR_PALETTE.width * HMR_PALETTE.height * 4);
  for (const s of HMR_STRUCTURES) {
    paintCell(bytes, s.cell, LAYER_BASE_RGB[s.layer] ?? LAYER_BASE_RGB.muscles);
  }
  return bytes;
}

/** Копия оригинальной палитры 2048×8 из GLB (PNG → canvas → RGBA-байты); null при любой ошибке. */
function readPaletteBytes(image: unknown): Uint8Array | null {
  if (!image || typeof document === 'undefined') return null;
  const w = HMR_PALETTE.width;
  const h = HMR_PALETTE.height;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(image as CanvasImageSource, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    if (!img || !img.data || img.data.length !== w * h * 4) return null;
    const out = new Uint8Array(w * h * 4);
    out.set(img.data);
    return out;
  } catch {
    return null;
  }
}

export function disposeObject(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  const skels = new Set<{ dispose?: () => void }>();
  root.traverse((o) => {
    const anyO = o as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
      isSkinnedMesh?: boolean;
      skeleton?: { dispose?: () => void };
    };
    if (anyO.geometry) geos.add(anyO.geometry);
    if (Array.isArray(anyO.material)) {
      for (const m of anyO.material) if (m) mats.add(m);
    } else if (anyO.material) {
      mats.add(anyO.material);
    }
    // SkinnedMesh.skeleton держит boneTexture (GPU) — освобождаем вместе с геометрией/материалами.
    if (anyO.isSkinnedMesh && anyO.skeleton && typeof anyO.skeleton.dispose === 'function') {
      skels.add(anyO.skeleton);
    }
  });
  for (const m of mats) {
    const rec = m as unknown as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      const v = rec[key];
      if (v && (v as THREE.Texture).isTexture) texs.add(v as THREE.Texture);
    }
  }
  for (const s of skels) {
    try {
      s.dispose?.();
    } catch {
      /* ignore */
    }
  }
  for (const g of geos) {
    try {
      g.dispose();
    } catch {
      /* ignore */
    }
  }
  for (const t of texs) {
    try {
      t.dispose();
    } catch {
      /* ignore */
    }
  }
  for (const m of mats) {
    try {
      m.dispose();
    } catch {
      /* ignore */
    }
  }
}

interface RestBonePose {
  bone: THREE.Bone;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

interface ViewerController {
  setSex: (sex: 'male' | 'female') => void;
  applyVisuals: () => void;
  applyAnimation: () => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

/** `prefers-reduced-motion: reduce` на момент рендера (вне DOM/без matchMedia — false). */
function prefersReducedMotionNow(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

export const BiomechanicsLiveAnatomy3D: React.FC<BiomechanicsLiveAnatomy3DProps> = (props) => {
  const {
    sex,
    active,
    selectedGroupId,
    selectedBundleId,
    heatmapByGroup,
    muscleActivations,
    showMuscles,
    showBones,
    showConnective,
    showShell,
    clip,
    playing,
    clipTimePct,
    view,
    zoom,
    fitNonce,
  } = props;
  const uiLocale: LiveAnatomyLocale = props.locale === 'en' ? 'en' : 'ru';
  const uiText = LIVE_ANATOMY_CHROME_TEXT[uiLocale];

  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<ViewerController | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [modelInfo, setModelInfo] = useState<LiveAnatomyReadyInfo | null>(null);
  // Имена клипов загруженного GLB (null — модель ещё не загружена/fallback): нужны, чтобы
  // QA-атрибут `data-pose-source` не заявлял `clip`, когда клипа нет в actions или включён reduced-motion.
  const [clipNames, setClipNames] = useState<string[] | null>(null);

  // ── Один раз на монтирование: renderer, сцена, свет, GLB, палитра, анимации, rAF, raycast, dispose ──
  useEffect(() => {
    const stage = stageRef.current;
    const mount = mountRef.current;
    if (!stage || !mount) return undefined;

    let unavailableNotified = false;
    const notifyUnavailable = (reason: string) => {
      if (unavailableNotified) return;
      unavailableNotified = true;
      setUnavailable(reason);
      propsRef.current.onUnavailable?.(reason);
    };

    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      notifyUnavailable('WebGL недоступен в этой среде');
      return undefined;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      notifyUnavailable('WebGL-контекст недоступен');
      return undefined;
    }

    let disposed = false;
    let running = false;
    let rafId = 0;
    let needsRender = true;
    let activeProp = propsRef.current.active !== false;
    let visibleInViewport = true;
    let viewWidth = Math.max(1, stage.clientWidth || 480);
    let viewHeight = Math.max(1, stage.clientHeight || 420);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    renderer.setSize(viewWidth, viewHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor('#050b16', 1);
    const canvas = renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'live-anatomy-canvas');
    canvas.setAttribute('aria-hidden', 'true');
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b16');
    scene.fog = new THREE.Fog('#050b16', 6.5, 15);

    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT: THREE.WebGLRenderTarget | null = null;
    const envScene = new RoomEnvironment();
    try {
      envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
    } catch {
      envRT = null;
    } finally {
      // RoomEnvironment — временная сцена (геометрии/материалы); после запекания PMREM не нужна.
      disposeObject(envScene);
    }

    // Свет как в HQ-сцене: hemisphere + тёплый key + cyan fill + amber rim + мягкий задний.
    const hemi = new THREE.HemisphereLight('#e8f1ff', '#0b1220', 0.85);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#fff2df', 2.3);
    keyLight.position.set(2.6, 4.2, 3.4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.85);
    fillLight.position.set(-2.8, 1.8, 2.2);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#fbbf24', 0.85);
    rimLight.position.set(-0.6, 2.8, -3.4);
    scene.add(rimLight);
    const backLight = new THREE.DirectionalLight('#bfdbfe', 0.5);
    backLight.position.set(1.2, 2.0, -3.6);
    scene.add(backLight);

    // Blueprint-сетка пола (как в HQ).
    const gridGroup = new THREE.Group();
    const gridMajor = new THREE.GridHelper(6, 30, '#1c2f4d', '#0e1a2e');
    gridGroup.add(gridMajor);
    const gridMinor = new THREE.GridHelper(6, 60, '#0b1425', '#08101c');
    gridMinor.position.y = 0.001;
    const gridMinorMat = gridMinor.material as THREE.Material;
    gridMinorMat.transparent = true;
    gridMinorMat.opacity = 0.5;
    gridMinorMat.depthWrite = false;
    gridGroup.add(gridMinor);
    scene.add(gridGroup);

    // Студийная контактная тень под стопами.
    const hmrShadowCanvas = document.createElement('canvas');
    hmrShadowCanvas.width = 256;
    hmrShadowCanvas.height = 256;
    const hmrSCtx = hmrShadowCanvas.getContext('2d');
    if (hmrSCtx) {
      const grad = hmrSCtx.createRadialGradient(128, 128, 10, 128, 128, 122);
      grad.addColorStop(0, 'rgba(0,0,0,0.62)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      hmrSCtx.fillStyle = grad;
      hmrSCtx.fillRect(0, 0, 256, 256);
    }
    const hmrShadowTex = new THREE.CanvasTexture(hmrShadowCanvas);
    hmrShadowTex.colorSpace = THREE.SRGBColorSpace;
    const hmrShadowMat = new THREE.MeshBasicMaterial({
      map: hmrShadowTex,
      transparent: true,
      depthWrite: false,
    });
    const hmrShadowDisk = new THREE.Mesh(new THREE.CircleGeometry(0.68, 48), hmrShadowMat);
    hmrShadowDisk.rotation.x = -Math.PI / 2;
    hmrShadowDisk.position.y = 0.002;
    scene.add(hmrShadowDisk);

    const camera = new THREE.PerspectiveCamera(38, viewWidth / viewHeight, 0.05, 40);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 1.1;
    controls.maxDistance = 7.5;
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.target.set(0, FALLBACK_TARGET_Y, 0);

    let modelHeight = FALLBACK_HEIGHT;
    let targetY = FALLBACK_TARGET_Y;
    let baseDist = FALLBACK_DIST;
    let lastView: LiveAnatomyView | null = null;
    let lastFitNonce = -1;
    let lastZoom = 1;
    const targetVec = new THREE.Vector3(0, FALLBACK_TARGET_Y, 0);
    const presetDir = new THREE.Vector3();

    const applyCamera = () => {
      const p = propsRef.current;
      const viewMode: LiveAnatomyView = p.view ?? 'oblique';
      const z = clampNum(p.zoom ?? 1, 1, 2.2);
      const fit = typeof p.fitNonce === 'number' && Number.isFinite(p.fitNonce) ? p.fitNonce : 0;
      const preset = VIEW_PRESETS[viewMode] ?? VIEW_PRESETS.oblique;
      controls.minDistance = Math.max(0.35, baseDist * 0.35);
      controls.maxDistance = Math.max(2.2, baseDist * 2.6);
      targetVec.set(0, targetY, 0);
      const dist = Math.max(controls.minDistance, Math.min(controls.maxDistance, baseDist / z));
      const resetDir = viewMode !== lastView || fit !== lastFitNonce;
      if (resetDir) {
        // Орбиту к центру модели возвращаем только при смене ракурса/Fit/загрузке модели;
        // при обычных обновлениях (подсветка/heatmap/слои/зум) пользовательский pan сохраняется.
        controls.target.copy(targetVec);
        presetDir.set(preset.dir[0], preset.dir[1], preset.dir[2]);
        if (presetDir.lengthSq() < 1e-8) presetDir.set(0.6, 0.14, 0.79);
        presetDir.normalize();
        camera.position.copy(targetVec).addScaledVector(presetDir, dist);
      } else if (z !== lastZoom) {
        const offset = camera.position.clone().sub(controls.target);
        if (offset.lengthSq() < 1e-8) offset.copy(presetDir.set(preset.dir[0], preset.dir[1], preset.dir[2]));
        if (offset.lengthSq() < 1e-8) offset.set(0.6, 0.14, 0.79);
        offset.setLength(dist);
        camera.position.copy(controls.target).add(offset);
      }
      lastView = viewMode;
      lastFitNonce = fit;
      lastZoom = z;
      controls.update();
      needsRender = true;
    };
    applyCamera();

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── Состояние модели/палитры/анимаций (живёт между загрузками пола) ──
    let modelRoot: THREE.Group | null = null;
    let paletteBase: Uint8Array | null = null;
    let paletteData: Uint8Array<ArrayBuffer> | null = null;
    let paletteTex: THREE.DataTexture | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    let mixerRoot: THREE.Object3D | null = null;
    const actions = new Map<string, THREE.AnimationAction>();
    let currentClip: string | null = null;
    let currentAction: THREE.AnimationAction | null = null;
    let appliedPct = Number.NaN;
    let restPose: RestBonePose[] = [];
    const layerMeshes: Record<HmrLayerId, THREE.Mesh[]> = { muscles: [], bones: [], connective: [], shell: [] };
    let allModelMeshes: THREE.Mesh[] = [];
    let currentSex: 'male' | 'female' | null = null;
    let loadToken = 0;
    const clock = new THREE.Clock();

    const invalidateBounds = () => {
      for (const mesh of allModelMeshes) {
        const sm = mesh as unknown as {
          isSkinnedMesh?: boolean;
          boundingBox?: THREE.Box3 | null;
          boundingSphere?: THREE.Sphere | null;
        };
        if (sm.isSkinnedMesh) {
          sm.boundingBox = null;
          sm.boundingSphere = null;
        }
      }
    };

    const resetRestPose = () => {
      for (const r of restPose) {
        r.bone.position.copy(r.position);
        r.bone.quaternion.copy(r.quaternion);
        r.bone.scale.copy(r.scale);
      }
      invalidateBounds();
      if (modelRoot) modelRoot.updateMatrixWorld(true);
      needsRender = true;
    };

    const clearModel = () => {
      if (mixer) {
        try {
          mixer.stopAllAction();
          if (mixerRoot) mixer.uncacheRoot(mixerRoot);
        } catch {
          /* ignore */
        }
      }
      mixer = null;
      mixerRoot = null;
      actions.clear();
      currentClip = null;
      currentAction = null;
      appliedPct = Number.NaN;
      restPose = [];
      for (const id of HMR_LAYER_IDS) layerMeshes[id].length = 0;
      allModelMeshes = [];
      if (paletteTex) {
        try {
          paletteTex.dispose();
        } catch {
          /* ignore */
        }
      }
      paletteTex = null;
      paletteBase = null;
      paletteData = null;
      if (modelRoot) {
        scene.remove(modelRoot);
        disposeObject(modelRoot);
        modelRoot = null;
      }
    };

    /** Перекраска ячеек палитры (heatmapByGroup / muscleActivations 102/107 / amber) без пересоздания сцены. */
    const applyPalette = () => {
      if (!paletteData || !paletteBase || !paletteTex) return;
      paletteData.set(paletteBase);
      const p = propsRef.current;
      const heat = p.heatmapByGroup && typeof p.heatmapByGroup === 'object' ? p.heatmapByGroup : null;
      const selected = typeof p.selectedGroupId === 'string' && p.selectedGroupId ? p.selectedGroupId : null;
      if (heat || selected) {
        for (const s of HMR_STRUCTURES) {
          if (s.layer !== 'muscles') continue;
          const colorHex = paletteColorForStructure(s, selected, heat);
          if (!colorHex) continue;
          paintCell(paletteData, s.cell, parseHexRgb(colorHex));
        }
      }
      if (p.muscleActivations && typeof p.muscleActivations === 'object') {
        const byCell = computeBundlePaletteCells(p.muscleActivations);
        for (const [cell, act] of byCell) {
          paintCell(paletteData, cell, parseHexRgb(heatmapColor(act)));
        }
      }
      if (typeof p.selectedBundleId === 'string' && p.selectedBundleId) {
        const amberRgb = parseHexRgb(AMBER_HEX);
        for (const cell of hmrCellsForBundle(p.selectedBundleId)) {
          paintCell(paletteData, cell, amberRgb);
        }
      }
      paletteTex.needsUpdate = true;
    };

    /** Синхронизация выбранного клипа/паузы/времени; clip=null → rest-поза. */
    const applyAnimation = () => {
      if (disposed) return;
      const p = propsRef.current;
      const external = p.externalPose && typeof p.externalPose === 'object' ? p.externalPose : null;
      if (external) {
        // Приоритет: externalPose (ретаргет FULL_BODY-кадра) > clip > rest. Статическая поза
        // применяется и при prefers-reduced-motion; клипы не должны её перебивать.
        if (currentAction) {
          try {
            currentAction.stop();
          } catch {
            /* ignore */
          }
        }
        currentAction = null;
        currentClip = null;
        appliedPct = Number.NaN;
        if (mixer) mixer.stopAllAction();
        resetRestPose();
        const quats = external.quaternions && typeof external.quaternions === 'object' ? external.quaternions : null;
        if (quats) {
          for (const r of restPose) {
            const q = quats[r.bone.name];
            if (!Array.isArray(q) || q.length !== 4) continue;
            if (!q.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
            r.bone.quaternion.set(q[0], q[1], q[2], q[3]).normalize();
          }
        }
        const pelvisPos = external.pelvisPosition;
        const pelvisRot = (external as { pelvisRotation?: readonly [number, number, number, number] }).pelvisRotation;
        if (
          (Array.isArray(pelvisPos) &&
            pelvisPos.length === 3 &&
            pelvisPos.every((v) => typeof v === 'number' && Number.isFinite(v))) ||
          (Array.isArray(pelvisRot) &&
            pelvisRot.length === 4 &&
            pelvisRot.every((v) => typeof v === 'number' && Number.isFinite(v)))
        ) {
          for (const r of restPose) {
            if (r.bone.name === 'pelvis') {
              if (
                Array.isArray(pelvisPos) &&
                pelvisPos.length === 3 &&
                pelvisPos.every((v) => typeof v === 'number' && Number.isFinite(v))
              ) {
                r.bone.position.set(pelvisPos[0], pelvisPos[1], pelvisPos[2]);
              }
              if (
                Array.isArray(pelvisRot) &&
                pelvisRot.length === 4 &&
                pelvisRot.every((v) => typeof v === 'number' && Number.isFinite(v)) &&
                (!quats || !quats.pelvis)
              ) {
                r.bone.quaternion.set(pelvisRot[0], pelvisRot[1], pelvisRot[2], pelvisRot[3]).normalize();
              }
              break;
            }
          }
        }
        invalidateBounds();
        if (modelRoot) modelRoot.updateMatrixWorld(true);
        needsRender = true;
        return;
      }
      const wantClip = !reducedMotion && typeof p.clip === 'string' && actions.has(p.clip) ? p.clip : null;
      if (wantClip !== currentClip) {
        if (currentAction) {
          try {
            currentAction.stop();
          } catch {
            /* ignore */
          }
        }
        currentAction = null;
        currentClip = wantClip;
        appliedPct = Number.NaN;
        if (!wantClip) {
          mixer?.stopAllAction();
          resetRestPose();
        } else {
          const act = actions.get(wantClip) ?? null;
          if (act) {
            act.reset();
            act.enabled = true;
            act.setEffectiveTimeScale(1);
            act.setEffectiveWeight(1);
            act.play();
            currentAction = act;
            invalidateBounds();
          }
        }
      }
      if (!currentAction) {
        if (wantClip === null && restPose.length > 0) {
          resetRestPose();
        }
        needsRender = true;
        return;
      }
      const pct = clampNum(p.clipTimePct ?? 0, 0, 100);
      if (pct !== appliedPct) {
        const dur = currentAction.getClip().duration || 1;
        currentAction.time = Math.min(Math.max(0, dur - 1e-4), (pct / 100) * dur);
        mixer?.update(0);
        appliedPct = pct;
      }
      currentAction.paused = p.playing !== true;
      needsRender = true;
    };

    const applyVisuals = () => {
      if (disposed) return;
      const p = propsRef.current;
      const show: Record<HmrLayerId, boolean> = {
        muscles: p.showMuscles !== false,
        bones: p.showBones !== false,
        connective: p.showConnective === true,
        shell: p.showShell === true,
      };
      for (const id of HMR_LAYER_IDS) {
        for (const mesh of layerMeshes[id]) {
          mesh.visible = show[id];
          if (id === 'shell') {
            const shellMat = mesh.material as THREE.MeshStandardMaterial;
            const soloShell = show.shell && !show.muscles && !show.bones && !show.connective;
            shellMat.transparent = !soloShell;
            shellMat.opacity = soloShell ? 1 : 0.22;
            shellMat.depthWrite = soloShell;
            shellMat.needsUpdate = true;
          }
        }
      }
      applyPalette();
      applyCamera();
      needsRender = true;
    };

    let controller: ViewerController;

    /** Разбор загруженного GLB: 4 слоя-материала, палитра 2048×8, скин 118, 8 клипов, bbox → пол y=0. */
    const buildModel = (gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] }) => {
      const model = gltf.scene;

      // Оригинальная палитра-текстура (общая для 4 материалов) читается до замены map.
      let origImage: unknown = null;
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const map = (m as THREE.MeshStandardMaterial | undefined)?.map;
          if (!origImage && map && map.image) origImage = map.image;
        }
      });
      const origBytes = readPaletteBytes(origImage);
      const expectedLen = HMR_PALETTE.width * HMR_PALETTE.height * 4;
      paletteBase = origBytes && origBytes.length === expectedLen ? origBytes : buildFallbackPalette();
      // Слегка утепляем/насыщаем базовые приглушённые ячейки мышц, не трогая bones/connective/shell и Heatmap.
      for (const s of HMR_STRUCTURES) {
        if (s.layer !== 'muscles') continue;
        for (let row = 0; row < HMR_PALETTE.rows; row++) {
          for (let px = 0; px < HMR_PALETTE.cellPixels; px++) {
            const idx = (row * HMR_PALETTE.width + s.cell * HMR_PALETTE.cellPixels + px) * 4;
            const r = paletteBase[idx];
            const gr = paletteBase[idx + 1];
            const b = paletteBase[idx + 2];
            const maxC = Math.max(r, gr, b);
            const minC = Math.min(r, gr, b);
            if (maxC > 20 && maxC - minC < 45) {
              paletteBase[idx] = Math.min(255, Math.round(r * 1.18 + 14));
              paletteBase[idx + 1] = Math.max(0, Math.round(gr * 0.72));
              paletteBase[idx + 2] = Math.max(0, Math.round(b * 0.68));
            }
          }
        }
      }
      const paletteBuf = new ArrayBuffer(paletteBase.length);
      const paletteBytes = new Uint8Array(paletteBuf);
      paletteBytes.set(paletteBase);
      paletteData = paletteBytes;
      const tex = new THREE.DataTexture(
        paletteData,
        HMR_PALETTE.width,
        HMR_PALETTE.height,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      );
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      paletteTex = tex;

      const origTextures = new Set<THREE.Texture>();
      let meshOrder = 0;
      let triangles = 0;
      let joints = 0;
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const mat = rawMat as THREE.MeshStandardMaterial | undefined;
        const matName = String(mat?.name ?? '');
        const byName = HMR_LAYER_IDS.indexOf(matName as HmrLayerId);
        const layer: HmrLayerId | null = byName >= 0 ? HMR_LAYER_IDS[byName] : (HMR_LAYER_IDS[meshOrder] ?? null);
        meshOrder += 1;
        if (!layer || !mat) {
          mesh.visible = false;
          return;
        }
        mesh.frustumCulled = false;
        mesh.renderOrder = layer === 'shell' ? 2 : 1;
        const oldMap = mat.map;
        if (oldMap && oldMap !== tex) origTextures.add(oldMap);
        mat.map = tex;
        mat.color.set('#ffffff');
        mat.roughness = layer === 'bones' ? 0.52 : layer === 'connective' ? 0.42 : layer === 'shell' ? 0.48 : 0.46;
        mat.metalness = 0;
        mat.envMapIntensity = layer === 'bones' ? 1.05 : layer === 'connective' ? 1.2 : layer === 'shell' ? 1.0 : 1.2;
        mat.needsUpdate = true;
        layerMeshes[layer].push(mesh);
        allModelMeshes.push(mesh);
        const geometry = mesh.geometry;
        const posAttr = geometry?.getAttribute?.('position');
        const count = geometry?.index ? geometry.index.count : (posAttr?.count ?? 0);
        triangles += Math.floor((count || 0) / 3);
        const sm = mesh as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.skeleton && sm.skeleton.bones.length > joints) {
          joints = sm.skeleton.bones.length;
        }
      });
      for (const old of origTextures) {
        try {
          old.dispose();
        } catch {
          /* ignore */
        }
      }

      // Ступни на y=0: rest min y ≈ −0.073 (bbox GLB). X/Z центрируем родителем, а подъём по Y кладём
      // в корневую кость (root): клипы GLB сами задают root translation с опорой на пол (squat y=0.073
      // и т.д.), и сдвиг родителя поднял бы анимации на ~7 см над сеткой.
      modelRoot = new THREE.Group();
      modelRoot.add(model);
      scene.add(modelRoot);
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const topBone = (() => {
        const skinnedFirst = allModelMeshes.find((m) => (m as THREE.SkinnedMesh).isSkinnedMesh) as
          THREE.SkinnedMesh | undefined;
        const bones = skinnedFirst?.skeleton?.bones ?? [];
        return bones.find((b) => !(b.parent as THREE.Bone | null)?.isBone) ?? bones[0] ?? null;
      })();
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const groundOffset = groundOffsetForMinY(box.min.y);
        if (topBone) {
          topBone.position.y += groundOffset;
          model.position.x -= center.x;
          model.position.z -= center.z;
        } else {
          model.position.set(-center.x, groundOffset, -center.z);
        }
        model.updateMatrixWorld(true);
        modelHeight = Math.max(0.5, size.y);
        targetY = modelHeight / 2;
        baseDist = Math.max(2.2, modelHeight * 1.72);
      }
      invalidateBounds();

      // Rest-поза костей для возврата из клипа в покой.
      const skinned = allModelMeshes.find((m) => (m as THREE.SkinnedMesh).isSkinnedMesh) as
        THREE.SkinnedMesh | undefined;
      const bones = skinned?.skeleton?.bones ?? [];
      if (!joints) joints = bones.length;
      restPose = bones.map((bone) => ({
        bone,
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        scale: bone.scale.clone(),
      }));

      // 8 клипов GLB (имена совпадают с HMR_CLIPS) → AnimationMixer.
      mixerRoot = model;
      const mixerLocal = new THREE.AnimationMixer(model);
      mixer = mixerLocal;
      for (const clip of gltf.animations ?? []) {
        if (!clip || typeof clip.name !== 'string' || clip.name.length === 0) continue;
        const act = mixerLocal.clipAction(clip);
        act.setLoop(THREE.LoopRepeat, Infinity);
        actions.set(clip.name, act);
      }
      setClipNames(Array.from(actions.keys()));

      const info: LiveAnatomyReadyInfo = {
        clips: (gltf.animations ?? []).length,
        joints,
        triangles,
        layers: HMR_LAYER_IDS.filter((id) => layerMeshes[id].length > 0).length,
      };
      setModelInfo(info);
      setStatus('ready');
      // После загрузки — сброс орбиты к новому bbox/ракурсу.
      lastView = null;
      lastFitNonce = -1;
      applyVisuals();
      applyAnimation();
      propsRef.current.onReady?.(info);
    };

    const loadSex = (nextSex: 'male' | 'female') => {
      if (disposed) return;
      if (currentSex === nextSex) return;
      const token = ++loadToken;
      clearModel();
      currentSex = nextSex;
      setStatus('loading');
      setModelInfo(null);
      needsRender = true;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      loader.load(
        assetUrl(HMR_MODEL_FILES[nextSex === 'female' ? 'FEMALE' : 'MALE']),
        (gltf) => {
          if (disposed || token !== loadToken) {
            disposeObject(gltf.scene);
            return;
          }
          try {
            buildModel(gltf);
          } catch {
            if (disposed || token !== loadToken) return;
            clearModel();
            currentSex = null;
            controller.dispose();
            notifyUnavailable('не удалось загрузить локальную 3D-модель');
          }
        },
        undefined,
        () => {
          if (disposed || token !== loadToken) return;
          clearModel();
          currentSex = null;
          controller.dispose();
          notifyUnavailable('не удалось загрузить локальную 3D-модель');
        },
      );
    };

    // ── Raycast: клик по видимой мышце → UV.u → ячейка палитры → структура HMR ──
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downId = -1;

    const pickAt = (clientX: number, clientY: number): LiveAnatomyPickInfo | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      ndc.set(nx, ny);
      raycaster.setFromCamera(ndc, camera);
      const targets: THREE.Mesh[] = [];
      for (const mesh of layerMeshes.muscles) {
        if (mesh.visible) targets.push(mesh);
      }
      if (targets.length === 0) return null;
      const hits = raycaster.intersectObjects(targets, false);
      for (const hit of hits) {
        const uv = hit.uv;
        if (!uv) continue;
        const cell = hmrCellFromUv(uv.x);
        const structure = hmrStructureByCell(cell);
        if (!structure) continue;
        return {
          cell,
          structureId: structure.id,
          groupId: structure.group,
          nameEn: structure.nameEn,
          engineGroupIds: [...(HMR_GROUP_TO_ENGINE_GROUPS[structure.group] ?? [])],
        };
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downId = e.pointerId;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (downId !== -1 && downId !== e.pointerId) return;
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      downId = -1;
      if (dx * dx + dy * dy > 36) return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      const info = pickAt(e.clientX, e.clientY);
      if (info) propsRef.current.onPickStructure?.(info);
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    // ── Resize / видимость / rAF (пауза вне вьюпорта/секции; анимация — только при playing) ──
    const resize = () => {
      if (disposed) return;
      const w = Math.max(1, stage.clientWidth || 480);
      const h = Math.max(1, stage.clientHeight || 420);
      if (w === viewWidth && h === viewHeight) return;
      viewWidth = w;
      viewHeight = h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRender = true;
    };

    const onControlsChange = () => {
      needsRender = true;
    };
    controls.addEventListener('change', onControlsChange);

    const tick = () => {
      if (!running || disposed) return;
      controls.update();
      const dt = clock.getDelta();
      if (currentAction && propsRef.current.playing === true && !reducedMotion) {
        mixer?.update(Math.min(Math.max(dt, 0), 0.1));
        needsRender = true;
      }
      if (needsRender) {
        needsRender = false;
        renderer.render(scene, camera);
      }
      rafId = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      const should = !disposed && activeProp && visibleInViewport && !hidden;
      if (should && !running) {
        running = true;
        clock.getDelta();
        rafId = requestAnimationFrame(tick);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          visibleInViewport = entry ? entry.isIntersecting : true;
          syncLoop();
        },
        { threshold: 0.01 },
      );
      intersectionObserver.observe(stage);
    }

    const onVisibility = () => syncLoop();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);

    controller = {
      setSex: (nextSex: 'male' | 'female') => {
        if (disposed) return;
        loadSex(nextSex);
      },
      applyVisuals: () => {
        if (disposed) return;
        applyVisuals();
      },
      applyAnimation: () => {
        if (disposed) return;
        applyAnimation();
      },
      setActive: (nextActive: boolean) => {
        activeProp = nextActive;
        syncLoop();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        loadToken += 1;
        running = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        try {
          resizeObserver?.disconnect();
          intersectionObserver?.disconnect();
        } catch {
          /* ignore */
        }
        window.removeEventListener('resize', resize);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointerup', onPointerUp);
        controls.removeEventListener('change', onControlsChange);
        try {
          controls.dispose();
        } catch {
          /* ignore */
        }
        clearModel();
        hmrShadowDisk.geometry.dispose();
        hmrShadowMat.dispose();
        hmrShadowTex.dispose();
        scene.remove(hmrShadowDisk);
        disposeObject(gridGroup);
        scene.remove(gridGroup);
        scene.environment = null;
        try {
          envRT?.dispose();
        } catch {
          /* ignore */
        }
        try {
          pmrem.dispose();
        } catch {
          /* ignore */
        }
        try {
          renderer.dispose();
          renderer.forceContextLoss();
        } catch {
          /* ignore */
        }
        if (canvas.parentElement === mount) mount.removeChild(canvas);
        if (stateRef.current === controller) stateRef.current = null;
      },
    };
    stateRef.current = controller;

    resize();
    applyVisuals();
    applyAnimation();
    syncLoop();
    loadSex(propsRef.current.sex === 'female' ? 'female' : 'male');

    return () => {
      controller.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stateRef.current?.setSex(sex === 'female' ? 'female' : 'male');
  }, [sex]);

  useEffect(() => {
    stateRef.current?.applyVisuals();
  }, [
    selectedGroupId,
    selectedBundleId,
    heatmapByGroup,
    muscleActivations,
    showMuscles,
    showBones,
    showConnective,
    showShell,
    view,
    zoom,
    fitNonce,
  ]);

  useEffect(() => {
    stateRef.current?.applyAnimation();
  }, [clip, playing, clipTimePct, props.externalPose]);

  useEffect(() => {
    stateRef.current?.setActive(active !== false);
  }, [active]);

  const rootClass = props.className ? `hmr-viewer ${props.className}` : 'hmr-viewer';
  // Фактический источник позы для QA-атрибута: externalPose > clip (если клип есть в GLB и не reduced-motion) > rest.
  const reducedMotionNow = prefersReducedMotionNow();
  const clipAvailable = clipNames === null || (typeof props.clip === 'string' && clipNames.includes(props.clip));
  const resolvedPoseSource: LiveAnatomyPoseSource = props.externalPose
    ? 'motion'
    : props.clip && !reducedMotionNow && clipAvailable
      ? 'clip'
      : 'rest';

  return (
    <div
      ref={stageRef}
      className={rootClass}
      data-testid="live-anatomy-3d"
      data-sex={sex}
      data-status={unavailable ? 'unavailable' : status}
      data-clip={props.clip ?? 'rest'}
      data-pose-source={resolvedPoseSource}
      data-view={props.view ?? 'oblique'}
      data-anatomy-layer="live-rig"
      role={unavailable ? undefined : 'img'}
      aria-label={unavailable ? undefined : uiText.aria(sex === 'female' ? 'female' : 'male')}
    >
      {unavailable ? (
        <div className="hmr-fallback" data-testid="live-anatomy-fallback" role="status">
          <div className="hmr-fallback-kicker">{uiText.fallbackKicker}</div>
          <p className="hmr-fallback-text">{uiText.fallbackDefault(uiText.reason(unavailable))}</p>
        </div>
      ) : (
        <>
          <div ref={mountRef} className="hmr-canvas-host" />
          <div className="hmr-vignette" aria-hidden="true" />
          <span className="hmr-corner hmr-corner--tl" aria-hidden="true" />
          <span className="hmr-corner hmr-corner--tr" aria-hidden="true" />
          <span className="hmr-corner hmr-corner--bl" aria-hidden="true" />
          <span className="hmr-corner hmr-corner--br" aria-hidden="true" />
          <div className="hmr-badge" aria-hidden="true">
            {uiText.badge}
          </div>
          {status === 'loading' && (
            <div className="hmr-loading" data-testid="live-anatomy-loading" role="status">
              <span className="hmr-spinner" aria-hidden="true" /> {uiText.loading}
            </div>
          )}
          {status === 'ready' && modelInfo && (
            <div className="hmr-ready-pill" data-testid="live-anatomy-ready">
              {uiText.ready(modelInfo.clips, modelInfo.joints, modelInfo.triangles)}
            </div>
          )}
          {status === 'ready' && (
            <div className="hmr-hint" aria-hidden="true">
              {uiText.hint}
            </div>
          )}
        </>
      )}
    </div>
  );
};
