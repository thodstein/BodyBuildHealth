/**
 * BiomechanicsOpenAnatomy3D.tsx — качественная 3D-анатомия open-anatomy-3d (BodyParts3D / HuBMAP / MakeHuman).
 *
 * Three.js 0.160.1 WebGL2 PBR, локальные GLB `public/models/open-anatomy-{male,female}.glb`
 * (7.6/8.1 МБ, glTF 2.0 + EXT_meshopt_compression + KHR_mesh_quantization, ~1 млн треугольников):
 *  - 128–133 меша по ключам каталога (147 структур), 6 групп: skin / skeleton / muscles / organs / vessels / nerves;
 *    материалы создаются здесь: мышцы flesh + Heatmap по группам (`heatmapColor`), выбранная мышца amber,
 *    кости ivory, кожа тёплым полупрозрачным слоем, органы/сосуды/нервы — цвета каталога (по умолчанию скрыты);
 *  - Heatmap агрегируется по 41 группе мышц (`activationByAnatomyKey` из open-anatomy-map) из `FullBodyFrame`;
 *    выбранный пучок Motion Studio → groupId → ключи мышц → amber; нет меша у группы — подсветки нет;
 *  - raycast по видимым мышцам (клик без перетаскивания) → `onPickAnatomyKey`, hover-подсказка по-русски,
 *    HTML-подписи выбранных мышц через `project(camera)`;
 *  - орбита/зум/ракурсы (`view`/`zoom`/`fitNonce` из Motion Studio или вкладки «Анатомия»), сетка, ЦМ из кадра;
 *  - один rAF-цикл с on-demand рендером (при статичной позе GPU не нагружается вхолостую), пауза при
 *    `document.hidden` / вне вьюпорта / `active=false`, DPR ≤ 1.75; `dispose()` освобождает геометрии,
 *    материалы, PMREM, renderer, forceContextLoss и canvas; поздний колбэк GLTFLoader игнорируется.
 *
 * Детерминированно (без Math.random / Date.now), offline-first (только локальные ассеты через BASE_URL).
 * Анатомическая поза статична (не анимируется); Heatmap — модельная оценка, не диагноз.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { heatmapColor } from '../../../engines/biomechanics/muscles';
import type { FullBodyFrame } from '../../../engines/biomechanics/full-body';
import {
  activationByAnatomyKey,
  anatomyLabelEn,
  anatomyLabelRu,
  anatomyStructure,
  comToOpenAnatomyPosition,
  selectedAnatomyKeys,
  type AnatomySex,
  type OpenAnatomyStructure,
} from '../../../data/biomechanics/open-anatomy-map';
import './BiomechanicsOpenAnatomy3D.css';

export type OpenAnatomyView = 'oblique' | 'side' | 'front';

export interface OpenAnatomyReadyInfo {
  sex: AnatomySex;
  meshes: number;
  tris: number;
}

export interface BiomechanicsOpenAnatomy3DProps {
  sex: AnatomySex;
  frame?: FullBodyFrame | null;
  selectedBundleId?: string | null;
  selectedAnatomyKey?: string | null;
  showSkin?: boolean;
  showSkeleton?: boolean;
  showMuscles?: boolean;
  showOrgans?: boolean;
  showVessels?: boolean;
  showNerves?: boolean;
  showHeatmap?: boolean;
  showLabels?: boolean;
  showCom?: boolean;
  showGrid?: boolean;
  view?: OpenAnatomyView;
  /** Масштаб камеры 1..2.2 (кнопки +/− Motion Studio). */
  zoom?: number;
  /** Увеличивается кнопкой Fit — сброс орбиты/дистанции к пресету ракурса. */
  fitNonce?: number;
  active?: boolean;
  onPickAnatomyKey?: (key: string) => void;
  onUnavailable?: (reason: string) => void;
  onReady?: (info: OpenAnatomyReadyInfo) => void;
  className?: string;
  /**
   * Whitelist ключей каталога: если задан массив, все меши вне набора скрываются
   * (скелет/мышцы/прочее) и не участвуют в raycast. `null`/`undefined` — как раньше (все слои).
   */
  visibleKeys?: readonly string[] | null;
  /**
   * Дополнительные ключи для amber-подсветки (объединение с selectedAnatomyKey/selectedBundleId);
   * при наличии выбора остальные мышцы затемняются как раньше.
   */
  highlightedAnatomyKeys?: readonly string[] | null;
  /** Центр фокуса камеры (метры модели); `null`/`undefined` — прежняя цель (полный рост). */
  focusTarget?: readonly [number, number, number] | null;
  /** Дистанция камеры в focus-режиме (по умолчанию 0.9 м); лимиты орбиты 0.2..3 м. */
  focusDistance?: number | null;
  /** Override текста бейджа сцены (по умолчанию прежняя строка). */
  badgeTitle?: string;
  /** Override подсказки управления (по умолчанию прежняя строка). */
  hintText?: string;
  /** Override текста fallback без WebGL; `{reason}` подставляется причиной недоступности. */
  fallbackText?: string;
  /** Override kicker-строки fallback (по умолчанию «3D-АНАТОМИЯ НЕДОСТУПНА»). */
  fallbackKicker?: string;
  /**
   * Язык служебных строк сцены (aria-label, загрузка, ready-пилюля, подсказка, hover-подписи).
   * По умолчанию 'ru' — прежние строки без изменений.
   */
  locale?: OpenAnatomyLocale;
}

export type OpenAnatomyLocale = 'ru' | 'en';

/**
 * Служебные строки сцены для RU/EN (чистая таблица — покрывается юнит-тестами без WebGL).
 * Явные пропсы badgeTitle/hintText/fallbackText/fallbackKicker имеют приоритет.
 */
export const OPEN_ANATOMY_CHROME_TEXT: Record<
  OpenAnatomyLocale,
  {
    aria: (sex: AnatomySex) => string;
    loading: string;
    ready: (meshes: number, tris: number) => string;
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
      `3D-анатомия (${sex === 'female' ? 'женская' : 'мужская'} модель): скелет, 41 группа мышц, кожа, органы; анатомическая справка, не диагноз`,
    loading: 'Загрузка анатомической 3D-модели…',
    ready: (meshes, tris) => `${meshes} мешей · ${formatTris(tris, 'ru')} треуг.`,
    hint: 'Клик по мышце — выбор · перетаскивание — орбита · колесо — масштаб',
    badge: '3D-анатомия · 147 структур / 41 группа мышц',
    fallbackKicker: '3D-АНАТОМИЯ НЕДОСТУПНА',
    reason: (raw) => raw,
    fallbackDefault: (reason) =>
      `Качественная 3D-анатомия не загружена: ${reason}. 3D-сцена отключена; модель не подменяется примитивами — доступны список мышц и карточка (вкладка «Анатомия»).`,
  },
  en: {
    aria: (sex) =>
      `3D anatomy (${sex === 'female' ? 'female' : 'male'} model): skeleton, 41 muscle groups, skin, organs; reference anatomy, not a diagnosis`,
    loading: 'Loading the anatomy 3D model…',
    ready: (meshes, tris) => `${meshes} meshes · ${formatTris(tris, 'en')} tris`,
    hint: 'Click a muscle to select · drag to orbit · wheel to zoom',
    badge: '3D anatomy · 147 structures / 41 muscle groups',
    fallbackKicker: '3D ANATOMY UNAVAILABLE',
    reason: (raw) => {
      const known: Record<string, string> = {
        'WebGL недоступен в этой среде': 'WebGL is not available in this environment',
        'WebGL-контекст недоступен': 'WebGL context is unavailable',
        'не удалось загрузить локальную 3D-модель': 'could not load the local 3D model',
      };
      if (Object.prototype.hasOwnProperty.call(known, raw)) return known[raw];
      // Неизвестная причина с кириллицей не должна протекать в EN-fallback.
      if (/[А-Яа-яЁё]/.test(raw)) return 'the 3D scene is unavailable';
      return raw;
    },
    fallbackDefault: (reason) =>
      `Qualitative 3D anatomy was not loaded: ${reason}. The 3D scene is off; the model is not replaced by primitives — the muscle list and card are available (Anatomy tab).`,
  },
};

/** Подпись структуры для hover/лейблов: RU — anatomyLabelRu, EN — anatomyLabelEn (единый источник open-anatomy-map). */
function openAnatomyDisplayLabel(key: string, locale: OpenAnatomyLocale | undefined): string {
  if (locale === 'en') return anatomyLabelEn(key);
  return anatomyLabelRu(key);
}

const MAX_DPR = 1.75;
const FLESH_HEX = '#9b4a3f';
const SKIN_HEX = '#d9a38f';
const SKELETON_HEX = '#d8c8a8';
const AMBER_HEX = '#fbbf24';
const AMBER_EMISSIVE_HEX = '#f59e0b';
const COM_HEX = '#00e68a';
const SKIN_OPACITY = 0.1;

const TARGET_Y = 0.95;

interface ViewPreset {
  /** Направление от цели к камере (нормируется). */
  dir: [number, number, number];
  dist: number;
}

/** Ракурсы полного роста: модель в метрах, Y-up, лицом к +Z, левая сторона тела в +X. */
const VIEW_PRESETS: Record<OpenAnatomyView, ViewPreset> = {
  oblique: { dir: [0.6, 0.14, 0.79], dist: 3.15 },
  side: { dir: [1, 0.05, 0], dist: 3.2 },
  front: { dir: [0, 0.04, 1], dist: 3.15 },
};

const layerRenderOrder: Record<string, number> = {
  skeleton: 1,
  muscles: 2,
  organs: 2,
  vessels: 2,
  nerves: 2,
  skin: 4,
};

function clampNum(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : min;
  return Math.max(min, Math.min(max, n));
}

function clamp01(value: unknown): number {
  return clampNum(value, 0, 1);
}

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

/** Имя листа-меша → ключ каталога (GLTFLoader делает `skin_1` из-за дубля имени корня `skin`). */
function resolveAnatomyKey(rawName: string): string | null {
  const name = String(rawName || '');
  if (!name) return null;
  if (anatomyStructure(name)) return name;
  const m = /^(.+)_\d+$/.exec(name);
  if (m && anatomyStructure(m[1])) return m[1];
  return null;
}

function formatTris(tris: number, locale: OpenAnatomyLocale = 'ru'): string {
  if (!Number.isFinite(tris) || tris <= 0) return '—';
  if (tris >= 1_000_000) {
    return locale === 'en' ? `${(tris / 1_000_000).toFixed(2)}M` : `${(tris / 1_000_000).toFixed(2)} млн`;
  }
  return locale === 'en' ? `${Math.round(tris / 1000)}k` : `${Math.round(tris / 1000)} тыс.`;
}

/** Детерминированная micro-normal карта мышечных волокон 128×128 для Open Anatomy PBR. */
function buildMuscleMicroNormalTex(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const inv = 1 / size;
  const heightAt = (u: number, v: number) =>
    Math.sin(2 * Math.PI * (u * 14 + Math.sin(2 * Math.PI * v * 2) * 0.03)) * 0.5 +
    Math.sin(2 * Math.PI * (u * 31 + v * 0.5)) * 0.22 +
    Math.sin(2 * Math.PI * v * 6) * 0.06;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const v = y * inv;
      const hx = (heightAt(u + inv, v) - heightAt(u - inv, v)) / (2 * inv);
      const hy = (heightAt(u, v + inv) - heightAt(u, v - inv)) / (2 * inv);
      let nx = -hx * 0.032;
      let ny = -hy * 0.032;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const o = (y * size + x) * 4;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Быстрые цилиндрические UV для мешей мышц, у которых в GLB нет TEXCOORD_0. */
function ensureCylindricalUvs(geometry: THREE.BufferGeometry): void {
  if (geometry.getAttribute('uv')) return;
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count <= 0) return;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const cx = bb ? (bb.min.x + bb.max.x) * 0.5 : 0;
  const cy = bb ? bb.min.y : 0;
  const cz = bb ? (bb.min.z + bb.max.z) * 0.5 : 0;
  const spanY = Math.max(0.05, bb ? bb.max.y - bb.min.y : 1);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - cx;
    const y = pos.getY(i) - cy;
    const z = pos.getZ(i) - cz;
    uv[i * 2] = (Math.atan2(z, x) / (2 * Math.PI) + 0.5) * 2;
    uv[i * 2 + 1] = (y / spanY) * 2.5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function makeMaterialFor(
  structure: OpenAnatomyStructure,
  muscleNormalTex?: THREE.DataTexture | null,
): THREE.MeshStandardMaterial {
  const system = structure.system;
  const catalogColor = /^#[0-9a-fA-F]{6}$/.test(structure.color || '') ? structure.color : FLESH_HEX;
  let baseHex = catalogColor;
  const material: THREE.MeshStandardMaterial =
    system === 'muscles'
      ? new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(FLESH_HEX),
          roughness: 0.44,
          metalness: 0,
          sheen: 0.25,
          sheenColor: new THREE.Color('#ffd6cc'),
          sheenRoughness: 0.55,
          ...(muscleNormalTex ? { normalMap: muscleNormalTex, normalScale: new THREE.Vector2(0.45, 0.45) } : {}),
        })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color(baseHex),
          roughness: 0.6,
          metalness: 0,
        });
  if (system === 'skin') {
    baseHex = SKIN_HEX;
    material.transparent = true;
    material.opacity = SKIN_OPACITY;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.roughness = 0.42;
    material.metalness = 0;
    material.emissive = new THREE.Color('#2a1712');
    material.emissiveIntensity = 0.14;
    material.envMapIntensity = 1.1;
  } else if (system === 'skeleton') {
    baseHex = SKELETON_HEX;
    material.roughness = 0.52;
    material.emissive = new THREE.Color('#241c10');
    material.emissiveIntensity = 0.12;
    material.envMapIntensity = 1.05;
  } else if (system === 'muscles') {
    baseHex = FLESH_HEX;
    material.roughness = 0.44;
    material.emissive = new THREE.Color('#000000');
    material.emissiveIntensity = 0;
    material.envMapIntensity = 1.15;
  } else if (system === 'organs') {
    material.roughness = 0.66;
    material.emissive = new THREE.Color(baseHex);
    material.emissiveIntensity = 0.12;
    material.transparent = true;
    material.opacity = 0.94;
    material.envMapIntensity = 0.85;
  } else if (system === 'vessels') {
    material.roughness = 0.48;
    material.metalness = 0.08;
    material.emissive = new THREE.Color(baseHex);
    material.emissiveIntensity = 0.16;
  } else if (system === 'nerves') {
    material.roughness = 0.5;
    material.emissive = new THREE.Color(baseHex);
    material.emissiveIntensity = 0.24;
  }
  material.color.set(baseHex);
  if (system === 'organs') material.color.multiplyScalar(0.86);
  return material;
}

function disposeObject(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const anyO = o as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyO.geometry) geos.add(anyO.geometry);
    if (Array.isArray(anyO.material)) {
      for (const m of anyO.material) if (m) mats.add(m);
    } else if (anyO.material) {
      mats.add(anyO.material);
    }
  });
  for (const g of geos) {
    try {
      g.dispose();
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

const HEAT_COLOR_CACHE = new Map<number, THREE.Color>();

function heatColor(activation: number): THREE.Color {
  const a = clamp01(activation);
  const key = Math.round(a * 100);
  let color = HEAT_COLOR_CACHE.get(key);
  if (!color) {
    color = new THREE.Color(heatmapColor(key / 100));
    HEAT_COLOR_CACHE.set(key, color);
  }
  return color;
}

interface ModelEntry {
  key: string;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  system: string;
  isMuscle: boolean;
  baseColor: THREE.Color;
}

interface ViewerController {
  setSex: (sex: AnatomySex) => void;
  applyVisuals: () => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

export const BiomechanicsOpenAnatomy3D: React.FC<BiomechanicsOpenAnatomy3DProps> = (props) => {
  const {
    sex,
    frame,
    selectedBundleId,
    selectedAnatomyKey,
    showSkin,
    showSkeleton,
    showMuscles,
    showOrgans,
    showVessels,
    showNerves,
    showHeatmap,
    showLabels = true,
    showCom,
    showGrid,
    view,
    zoom,
    fitNonce,
    active,
    visibleKeys,
    highlightedAnatomyKeys,
    focusTarget,
    focusDistance,
    badgeTitle,
    hintText,
    fallbackText,
    fallbackKicker,
  } = props;
  const uiLocale: OpenAnatomyLocale = props.locale === 'en' ? 'en' : 'ru';
  const uiText = OPEN_ANATOMY_CHROME_TEXT[uiLocale];

  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<ViewerController | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const hoverRef = useRef<HTMLDivElement | null>(null);

  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [modelInfo, setModelInfo] = useState<{ meshes: number; tris: number } | null>(null);

  const selectedKeys = useMemo(
    () => selectedAnatomyKeys({ selectedAnatomyKey, selectedBundleId }),
    [selectedAnatomyKey, selectedBundleId],
  );
  const highlightedKeys = useMemo(
    () =>
      Array.isArray(highlightedAnatomyKeys)
        ? highlightedAnatomyKeys.filter((key): key is string => typeof key === 'string' && key.length > 0)
        : [],
    [highlightedAnatomyKeys],
  );
  const displayKeys = useMemo(() => {
    const out = [...selectedKeys];
    for (const key of highlightedKeys) if (!out.includes(key)) out.push(key);
    return out;
  }, [selectedKeys, highlightedKeys]);

  // ── Один раз на монтирование: renderer, сцена, свет, сетка, GLB, rAF, raycast, dispose ──
  useEffect(() => {
    const stage = stageRef.current;
    const mount = mountRef.current;
    if (!stage || !mount) return undefined;

    let unavailableNotified = false;
    const notifyUnavailable = (reason: string) => {
      if (unavailableNotified) return;
      unavailableNotified = true;
      setUnavailable(reason);
      setStatus('error');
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
    canvas.setAttribute('data-testid', 'open-anatomy-canvas');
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
      disposeObject(envScene);
    }
    const muscleNormalTex = buildMuscleMicroNormalTex();

    // Свет: hemisphere + тёплый key + cyan fill + amber rim + мягкий задний.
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

    // Blueprint-сетка пола: крупная (100 мм) и мелкая (50 мм).
    const gridGroup = new THREE.Group();
    const gridMajor = new THREE.GridHelper(6, 30, '#1c2f4d', '#0e1a2e');
    gridMajor.position.y = 0;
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
    const oaShadowCanvas = document.createElement('canvas');
    oaShadowCanvas.width = 256;
    oaShadowCanvas.height = 256;
    const oaSCtx = oaShadowCanvas.getContext('2d');
    if (oaSCtx) {
      const grad = oaSCtx.createRadialGradient(128, 128, 10, 128, 128, 122);
      grad.addColorStop(0, 'rgba(0,0,0,0.62)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      oaSCtx.fillStyle = grad;
      oaSCtx.fillRect(0, 0, 256, 256);
    }
    const oaShadowTex = new THREE.CanvasTexture(oaShadowCanvas);
    oaShadowTex.colorSpace = THREE.SRGBColorSpace;
    const oaShadowMat = new THREE.MeshBasicMaterial({
      map: oaShadowTex,
      transparent: true,
      depthWrite: false,
    });
    const oaShadowDisk = new THREE.Mesh(new THREE.CircleGeometry(0.68, 48), oaShadowMat);
    oaShadowDisk.rotation.x = -Math.PI / 2;
    oaShadowDisk.position.y = 0.002;
    scene.add(oaShadowDisk);

    const camera = new THREE.PerspectiveCamera(38, viewWidth / viewHeight, 0.05, 40);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 1.1;
    controls.maxDistance = 7.5;
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.target.set(0, TARGET_Y, 0);

    let lastView: OpenAnatomyView | null = null;
    let lastFitNonce = -1;
    let lastZoom = 1;
    let lastFocusSig: string | null = null;
    const targetVec = new THREE.Vector3(0, TARGET_Y, 0);
    const presetDir = new THREE.Vector3();

    interface FocusSpec {
      x: number;
      y: number;
      z: number;
      dist: number;
    }

    const readFocus = (p: BiomechanicsOpenAnatomy3DProps): FocusSpec | null => {
      const ft = p.focusTarget;
      if (!Array.isArray(ft) || ft.length !== 3) return null;
      const [x, y, z] = ft;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
      const rawDist = typeof p.focusDistance === 'number' && Number.isFinite(p.focusDistance) ? p.focusDistance : 0.9;
      return { x, y, z, dist: Math.max(0.2, Math.min(6, rawDist)) };
    };

    const applyCamera = () => {
      const p = propsRef.current;
      const viewMode: OpenAnatomyView = p.view ?? 'oblique';
      const z = clampNum(p.zoom ?? 1, 1, 2.2);
      const fit = typeof p.fitNonce === 'number' && Number.isFinite(p.fitNonce) ? p.fitNonce : 0;
      const preset = VIEW_PRESETS[viewMode] ?? VIEW_PRESETS.oblique;
      const focus = readFocus(p);
      const focusSig = focus ? `${focus.x},${focus.y},${focus.z},${focus.dist}` : null;
      const focusChanged = focusSig !== lastFocusSig;
      if (focus) {
        // Focus-режим (например, 3D-анатомия руки): цель — переданная точка, лимиты орбиты под масштаб части тела.
        controls.minDistance = 0.2;
        controls.maxDistance = 3;
        targetVec.set(focus.x, focus.y, focus.z);
      } else {
        // Полный рост (прежнее поведение): прежние цель и лимиты орбиты.
        controls.minDistance = 1.1;
        controls.maxDistance = 7.5;
        targetVec.set(0, TARGET_Y, 0);
      }
      const baseDist = focus ? focus.dist : preset.dist;
      const resetDir = viewMode !== lastView || fit !== lastFitNonce || focusChanged;
      const dist = Math.max(controls.minDistance, Math.min(controls.maxDistance, baseDist / z));
      if (resetDir) {
        // Орбиту к центру модели возвращаем только при смене ракурса/Fit/focus; при обычных обновлениях
        // (heatmap, выбор мышцы, слои, зум) пользовательский pan/центр орбиты сохраняется.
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
      lastFocusSig = focusSig;
      controls.update();
      needsRender = true;
    };
    applyCamera();

    // ЦМ из FullBodyFrame: кольцо + перекрестие (линии, не меши); модель статична в анатомической позе.
    const comGroup = new THREE.Group();
    comGroup.visible = false;
    const comMat = new THREE.LineBasicMaterial({
      color: COM_HEX,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09));
    }
    const comRing = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPts), comMat);
    comRing.renderOrder = 6;
    comGroup.add(comRing);
    const comCross = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.09, 0, 0),
        new THREE.Vector3(0.09, 0, 0),
        new THREE.Vector3(0, 0, -0.09),
        new THREE.Vector3(0, 0, 0.09),
        new THREE.Vector3(0, -0.11, 0),
        new THREE.Vector3(0, 0.22, 0),
      ]),
      comMat,
    );
    comCross.renderOrder = 6;
    comGroup.add(comCross);
    scene.add(comGroup);

    const modelRoot = new THREE.Group();
    scene.add(modelRoot);

    const entries = new Map<string, ModelEntry>();
    const muscleMeshes: THREE.Mesh[] = [];
    const centerCache = new Map<string, THREE.Vector3>();
    let currentSex: AnatomySex | null = null;
    let loadToken = 0;

    const clearModel = () => {
      for (const child of [...modelRoot.children]) {
        modelRoot.remove(child);
        disposeObject(child);
      }
      entries.clear();
      muscleMeshes.length = 0;
      centerCache.clear();
    };

    const getCenter = (key: string): THREE.Vector3 | null => {
      const cached = centerCache.get(key);
      if (cached) return cached;
      const entry = entries.get(key);
      if (!entry) return null;
      const box = new THREE.Box3().setFromObject(entry.mesh);
      if (box.isEmpty()) return null;
      const center = box.getCenter(new THREE.Vector3());
      centerCache.set(key, center);
      return center;
    };

    const applyVisuals = () => {
      if (disposed) return;
      const p = propsRef.current;
      const layers: Record<string, boolean> = {
        skin: p.showSkin !== false,
        skeleton: p.showSkeleton !== false,
        muscles: p.showMuscles !== false,
        organs: p.showOrgans === true,
        vessels: p.showVessels === true,
        nerves: p.showNerves === true,
      };
      const heatmapOn = p.showHeatmap !== false;
      const activation = heatmapOn && p.frame ? activationByAnatomyKey(p.frame, 'activation') : null;
      const selection = selectedAnatomyKeys({
        selectedAnatomyKey: p.selectedAnatomyKey,
        selectedBundleId: p.selectedBundleId,
      });
      const selectedSet = new Set(selection);
      if (Array.isArray(p.highlightedAnatomyKeys)) {
        for (const key of p.highlightedAnatomyKeys) {
          if (typeof key === 'string' && key) selectedSet.add(key);
        }
      }
      const hasSelection = selectedSet.size > 0;
      const visibleFilter = Array.isArray(p.visibleKeys) ? new Set(p.visibleKeys) : null;

      for (const entry of entries.values()) {
        const layerOn = layers[entry.system] ?? false;
        entry.mesh.visible = layerOn && (visibleFilter ? visibleFilter.has(entry.key) : true);
        if (!entry.isMuscle) continue;
        const material = entry.material;
        const act = activation ? clamp01(activation[entry.key] ?? 0) : 0;
        if (selectedSet.has(entry.key)) {
          const heat = heatColor(act);
          material.color.set(AMBER_HEX).lerp(heat, 0.25 * act);
          material.emissive.set(AMBER_EMISSIVE_HEX);
          material.emissiveIntensity = 0.95 + 0.85 * act;
          material.roughness = 0.36;
          material.metalness = 0.04;
        } else {
          const heat = heatColor(act);
          const mix = clamp01((act - 0.1) / 0.35);
          material.color.copy(entry.baseColor).lerp(heat, mix);
          material.emissive.copy(heat);
          material.emissiveIntensity = 0.08 + 0.72 * act;
          material.roughness = 0.44;
          material.metalness = 0;
          if (hasSelection) {
            material.color.multiplyScalar(0.8);
            material.emissiveIntensity *= 0.65;
          }
        }
      }

      gridGroup.visible = p.showGrid !== false;

      const com = comToOpenAnatomyPosition(p.frame?.centerOfMass);
      if (p.showCom && com) {
        // FullBodyFrame (x вперёд, y вверх, z вправо) → модель open-anatomy (x влево, y вверх, z вперёд).
        comGroup.position.set(com.x, com.y, com.z);
        comGroup.visible = true;
      } else {
        comGroup.visible = false;
      }

      applyCamera();
    };

    let controller: ViewerController;

    // ── Загрузка GLB активного пола (один активный GLB; при смене пола старый освобождается) ──
    const loadSex = (nextSex: AnatomySex) => {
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
        assetUrl(`models/open-anatomy-${nextSex}.glb`),
        (gltf) => {
          if (disposed || token !== loadToken) {
            disposeObject(gltf.scene);
            return;
          }
          const model = gltf.scene;
          let meshes = 0;
          let tris = 0;
          model.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const key = resolveAnatomyKey(mesh.name);
            const structure = key ? anatomyStructure(key) : null;
            if (!key || !structure) {
              mesh.visible = false;
              return;
            }
            // Заменяем дефолтный материал GLTFLoader (материалов в GLB нет) на наш PBR.
            const oldMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of oldMats) {
              if (m && typeof m.dispose === 'function') m.dispose();
            }
            const material = makeMaterialFor(structure, structure.system === 'muscles' ? muscleNormalTex : null);
            mesh.material = material;
            mesh.renderOrder = layerRenderOrder[structure.system] ?? 2;
            mesh.userData.anatomyKey = key;
            const geometry = mesh.geometry;
            if (geometry) {
              if (structure.system === 'muscles') ensureCylindricalUvs(geometry);
              const count = geometry.index ? geometry.index.count : geometry.getAttribute('position')?.count || 0;
              tris += Math.floor(count / 3);
            }
            meshes += 1;
            const entry: ModelEntry = {
              key,
              mesh,
              material,
              system: structure.system,
              isMuscle: structure.system === 'muscles',
              baseColor: material.color.clone(),
            };
            entries.set(key, entry);
            if (entry.isMuscle) muscleMeshes.push(mesh);
          });
          model.updateMatrixWorld(true);
          modelRoot.add(model);
          setModelInfo({ meshes, tris });
          setStatus('ready');
          needsRender = true;
          applyVisuals();
          propsRef.current.onReady?.({ sex: nextSex, meshes, tris });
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

    // ── Raycast: выбор мышцы кликом (без перетаскивания) и hover-подсказка ──
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downId = -1;
    let hoverTimer: ReturnType<typeof setTimeout> | null = null;

    const hideHover = () => {
      const el = hoverRef.current;
      if (el) el.hidden = true;
    };

    const pickAt = (clientX: number, clientY: number): string | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      ndc.set(nx, ny);
      raycaster.setFromCamera(ndc, camera);
      const targets: THREE.Mesh[] = [];
      for (const mesh of muscleMeshes) {
        if (mesh.visible) targets.push(mesh);
      }
      if (targets.length === 0) return null;
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length === 0) return null;
      const key = hits[0].object.userData.anatomyKey;
      return typeof key === 'string' && key ? key : null;
    };

    const scheduleHover = (clientX: number, clientY: number) => {
      if (hoverTimer) clearTimeout(hoverTimer);
      if (propsRef.current.showLabels === false) {
        hideHover();
        return;
      }
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        if (disposed) return;
        if (propsRef.current.showLabels === false) {
          hideHover();
          return;
        }
        const el = hoverRef.current;
        if (!el) return;
        const key = pickAt(clientX, clientY);
        if (!key) {
          el.hidden = true;
          return;
        }
        const rect = stage.getBoundingClientRect();
        el.textContent = openAnatomyDisplayLabel(key, propsRef.current.locale);
        el.hidden = false;
        const left = Math.max(4, Math.min(viewWidth - 170, clientX - rect.left + 12));
        const top = Math.max(4, Math.min(viewHeight - 34, clientY - rect.top - 30));
        el.style.left = `${Math.round(left)}px`;
        el.style.top = `${Math.round(top)}px`;
      }, 90);
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downId = e.pointerId;
      hideHover();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (downId !== -1 && downId !== e.pointerId) return;
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      downId = -1;
      if (dx * dx + dy * dy > 36) return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      const key = pickAt(e.clientX, e.clientY);
      if (key) propsRef.current.onPickAnatomyKey?.(key);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (downId !== -1) return;
      scheduleHover(e.clientX, e.clientY);
    };
    const onPointerLeave = () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      hideHover();
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    // ── Resize / видимость / rAF (on-demand рендер: статичная сцена не грузит GPU вхолостую) ──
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

    const scratch = new THREE.Vector3();
    const updateLabels = () => {
      const p = propsRef.current;
      const show = p.showLabels !== false;
      camera.updateMatrixWorld();
      let hasLeft = false;
      let hasRight = false;
      for (const key of labelElsRef.current.keys()) {
        if (key.endsWith('_l')) hasLeft = true;
        else if (key.endsWith('_r')) hasRight = true;
      }
      const pairShift = hasLeft && hasRight;
      for (const [key, el] of labelElsRef.current) {
        if (!show) {
          el.style.display = 'none';
          continue;
        }
        const center = getCenter(key);
        if (!center) {
          el.style.display = 'none';
          continue;
        }
        scratch.copy(center).project(camera);
        if (scratch.z < -1 || scratch.z > 1) {
          el.style.display = 'none';
          continue;
        }
        const sideShift = pairShift ? (key.endsWith('_l') ? 64 : key.endsWith('_r') ? -64 : 0) : 0;
        const mx = Math.min(76, viewWidth * 0.28);
        const x = Math.max(mx, Math.min(viewWidth - mx, (scratch.x * 0.5 + 0.5) * viewWidth + sideShift));
        const y = Math.max(22, Math.min(viewHeight - 12, (-scratch.y * 0.5 + 0.5) * viewHeight));
        el.style.display = 'block';
        el.style.transform = `translate(-50%, -140%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    };

    const tick = () => {
      if (!running || disposed) return;
      controls.update();
      updateLabels();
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
      setSex: (nextSex: AnatomySex) => {
        if (disposed) return;
        loadSex(nextSex);
      },
      applyVisuals: () => {
        if (disposed) return;
        applyVisuals();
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
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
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
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        controls.removeEventListener('change', onControlsChange);
        try {
          controls.dispose();
        } catch {
          /* ignore */
        }
        clearModel();
        muscleNormalTex.dispose();
        oaShadowDisk.geometry.dispose();
        oaShadowMat.dispose();
        oaShadowTex.dispose();
        scene.remove(oaShadowDisk);
        disposeObject(gridGroup);
        scene.remove(gridGroup);
        disposeObject(comGroup);
        scene.remove(comGroup);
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
    syncLoop();
    loadSex(propsRef.current.sex ?? 'male');

    return () => {
      controller.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stateRef.current?.setSex(sex);
  }, [sex]);

  useEffect(() => {
    stateRef.current?.applyVisuals();
  }, [
    frame,
    selectedBundleId,
    selectedAnatomyKey,
    showHeatmap,
    showSkin,
    showSkeleton,
    showMuscles,
    showOrgans,
    showVessels,
    showNerves,
    showLabels,
    showCom,
    showGrid,
    view,
    zoom,
    fitNonce,
    visibleKeys,
    highlightedAnatomyKeys,
    focusTarget,
    focusDistance,
  ]);

  useEffect(() => {
    stateRef.current?.setActive(active !== false);
  }, [active]);

  const rootClass = props.className ? `oa-viewer ${props.className}` : 'oa-viewer';
  const fallbackMessage = unavailable
    ? (() => {
        const reason = uiText.reason(unavailable);
        return fallbackText ? fallbackText.replace('{reason}', reason) : uiText.fallbackDefault(reason);
      })()
    : '';

  return (
    <div
      ref={stageRef}
      className={rootClass}
      data-testid="open-anatomy-3d"
      data-sex={sex}
      data-status={unavailable ? 'unavailable' : status}
      data-view={view ?? 'oblique'}
      data-anatomy-layer="open-anatomy-3d"
      role={unavailable ? undefined : 'img'}
      aria-label={unavailable ? undefined : uiText.aria(sex)}
    >
      {unavailable ? (
        <div className="oa-fallback" data-testid="open-anatomy-fallback" role="status">
          <div className="oa-fallback-kicker">{fallbackKicker ?? uiText.fallbackKicker}</div>
          <p className="oa-fallback-text">{fallbackMessage}</p>
        </div>
      ) : (
        <>
          <div ref={mountRef} className="oa-canvas-host" />
          <div className="oa-vignette" aria-hidden="true" />
          <span className="oa-corner oa-corner--tl" aria-hidden="true" />
          <span className="oa-corner oa-corner--tr" aria-hidden="true" />
          <span className="oa-corner oa-corner--bl" aria-hidden="true" />
          <span className="oa-corner oa-corner--br" aria-hidden="true" />
          <div className="oa-badge" aria-hidden="true">
            {badgeTitle ?? uiText.badge}
          </div>
          {status === 'loading' && (
            <div className="oa-loading" data-testid="open-anatomy-loading" role="status">
              <span className="oa-spinner" aria-hidden="true" /> {uiText.loading}
            </div>
          )}
          {status === 'ready' && modelInfo && (
            <div className="oa-ready-pill" data-testid="open-anatomy-ready">
              {uiText.ready(modelInfo.meshes, modelInfo.tris)}
            </div>
          )}
          {status === 'ready' && (
            <div className="oa-hint" aria-hidden="true">
              {hintText ?? uiText.hint}
            </div>
          )}
          <div ref={hoverRef} className="oa-hover" data-testid="open-anatomy-hover" hidden />
          {showLabels && status === 'ready' && displayKeys.length > 0 && (
            <div className="oa-labels" aria-hidden="true">
              {displayKeys.map((key) => (
                <div
                  key={key}
                  ref={(el) => {
                    if (el) labelElsRef.current.set(key, el);
                    else labelElsRef.current.delete(key);
                  }}
                  className="oa-label"
                  data-testid={`open-anatomy-label-${key}`}
                >
                  {openAnatomyDisplayLabel(key, uiLocale)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
