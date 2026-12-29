/**
 * ArmMuscles3D.tsx — детальная 3D-анатомия руки: индивидуальные мышцы плеча, предплечья, кисти
 * и плечевого пояса из локального `public/models/arm-muscles.glb` (атрибуция и лицензия —
 * в `public/models/ARM_MUSCLES_ATTRIBUTION.md`, в UI бренды не показываются).
 * GLB сжат EXT_meshopt_compression + KHR_mesh_quantization → офлайн-декодер MeshoptDecoder
 * из three examples (локальный модуль, без CDN).
 *
 * Техника hook / toproll / press подсвечивает конкретные мышцы (amber), остальные приглушаются;
 * кости руки — полупрозрачный контекст. По умолчанию показывается выбранная сторона.
 * Один WebGL-контекст, on-demand rAF (пауза вне вьюпорта / `active=false` / скрытая вкладка),
 * полный dispose геометрий/материалов/renderer + forceContextLoss, без примитивов-заменителей.
 * Модель статична; справочная анатомия, не диагноз.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ARM_MUSCLE_BADGE_EN,
  ARM_MUSCLE_BADGE_RU,
  ARM_MUSCLE_FALLBACK_EN,
  ARM_MUSCLE_FALLBACK_RU,
  ARM_MUSCLE_HINT_EN,
  ARM_MUSCLE_HINT_RU,
  ARM_MUSCLE_MESH_LABELS,
  armKeyMuscleMeshNames,
  armMuscleMeshLabel,
  armMuscleMeshName,
  armTechniqueMuscleMeshes,
  parseArmMuscleMeshName,
  type ArmMuscleLocale,
  type ArmMuscleSide,
} from '../../../data/biomechanics/arm-muscle-meshes';
import type { ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import { pickArmMuscleAt } from './arm-muscle-pick';
import armMusclesMeta from '../../../data/biomechanics/arm-muscles-meta.json';
import './ArmMuscles3D.css';

export type ArmMusclesUnavailableReason = 'webgl_missing' | 'webgl_context' | 'model_load';

export interface ArmMusclesPicked {
  meshName: string;
  base: string;
  label: string;
}

export interface ArmMuscles3DProps {
  side: ArmMuscleSide;
  techniqueId: ArmWrestlingTechniqueId;
  /** Опциональный список ключей ARM-мышц (или имён мешей) для подсветки вместо техники (напр. 17 снарядов армлифтинга). */
  highlightMuscleKeys?: readonly string[];
  locale?: ArmMuscleLocale;
  active?: boolean;
  className?: string;
  /** Шаблон fallback с `{reason}`; по умолчанию — ARM_MUSCLE_FALLBACK_RU/_EN. */
  fallbackText?: string;
  fallbackKicker?: string;
  badgeText?: string;
  hintText?: string;
  onPickMuscle?: (info: ArmMusclesPicked | null) => void;
}

/** Алиасы ключей армлифтинга/анатомии → меши `arm-muscles.glb` (без суффикса стороны). */
const EXTRA_ARM_KEY_TO_MESHES: Readonly<Record<string, readonly string[]>> = {
  finger_flexors: [
    'flexor_digitorum_profundus',
    'flexor_digitorum_superficialis_1',
    'flexor_digitorum_superficialis_2',
    'flexor_pollicis_longus',
  ],
  pronator_teres: ['pronator_teres_humeral', 'pronator_teres_ulnar'],
  thenar_intrinsic: [
    'abductor_pollicis_brevis',
    'flexor_pollicis_brevis',
    'flexor_pollicis_brevis_superficial',
    'opponens_pollicis',
    'adductor_pollicis_oblique',
    'adductor_pollicis_transverse',
  ],
  hypothenar_intrinsic: ['abductor_digiti_minimi', 'flexor_digiti_minimi_brevis', 'opponens_digiti_minimi'],
  lumbricals_interossei: ['lumbricals', 'dorsal_interossei', 'palmar_interossei'],
};

/** Резолвер списка ключей ARM-мышц / армлифтинга в имена мешей выбранной стороны. */
export function resolveArmMuscleMeshesForKeys(
  armKeys: readonly string[],
  side: ArmMuscleSide,
): { meshNames: string[]; mappedArmKeys: string[]; unmappedArmKeys: string[] } {
  const meshNames: string[] = [];
  const mappedArmKeys: string[] = [];
  const unmappedArmKeys: string[] = [];
  for (const key of armKeys) {
    let names = armKeyMuscleMeshNames(key, side);
    if (names.length === 0 && Object.prototype.hasOwnProperty.call(EXTRA_ARM_KEY_TO_MESHES, key)) {
      names = EXTRA_ARM_KEY_TO_MESHES[key].map((b) => armMuscleMeshName(b, side));
    }
    if (names.length === 0 && Object.prototype.hasOwnProperty.call(ARM_MUSCLE_MESH_LABELS, key)) {
      names = [armMuscleMeshName(key, side)];
    }
    if (names.length === 0) {
      if (!unmappedArmKeys.includes(key)) unmappedArmKeys.push(key);
      continue;
    }
    if (!mappedArmKeys.includes(key)) mappedArmKeys.push(key);
    for (const n of names) {
      if (!meshNames.includes(n)) meshNames.push(n);
    }
  }
  return { meshNames, mappedArmKeys, unmappedArmKeys };
}

/** Локализованные подписи мешей, подсвеченных для произвольного набора ключей (армлифтинг / хват). */
export function resolveArmMuscleLabelsForKeys(
  armKeys: readonly string[],
  side: ArmMuscleSide,
  locale: ArmMuscleLocale = 'ru',
): string[] {
  const { meshNames } = resolveArmMuscleMeshesForKeys(armKeys, side);
  const out: string[] = [];
  for (const name of meshNames) {
    const parsed = parseArmMuscleMeshName(name);
    const label = parsed ? armMuscleMeshLabel(parsed.base, locale) : name;
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

interface ArmMusclesMeta {
  meshCount: number;
  triangles: number;
  anchors: Record<string, [number, number, number]>;
}
const META = armMusclesMeta as unknown as ArmMusclesMeta;

const MAX_DPR = 1.75;
const MUSCLE_BASE_HEX = '#b4554a';
const MUSCLE_DIM_HEX = '#7a3a33';
const MUSCLE_HI_HEX = '#fbbf24';
const MUSCLE_EMISSIVE_HEX = '#f59e0b';
const BONE_BASE_HEX = '#d8c8a8';
const CAMERA_DISTANCE = 1.12;

const UI_RU = {
  aria: '3D-модель мышц руки (детальная): отдельные мышцы плеча, предплечья и кисти; справочная анатомия, не диагноз',
  loading: 'Загрузка детальной 3D-модели мышц руки…',
  ready: (meshes: number, tris: string) => `${meshes} мешей · ${tris} треуг.`,
  hint: ARM_MUSCLE_HINT_RU,
  badge: ARM_MUSCLE_BADGE_RU,
  kicker: '3D-МЫШЦЫ НЕДОСТУПНЫ',
  fallback: ARM_MUSCLE_FALLBACK_RU,
  reason: (raw: ArmMusclesUnavailableReason): string =>
    raw === 'webgl_missing'
      ? 'WebGL недоступен в этой среде'
      : raw === 'webgl_context'
        ? 'WebGL-контекст недоступен'
        : 'не удалось загрузить локальный файл модели',
  tris: (tris: number): string => {
    if (!Number.isFinite(tris) || tris <= 0) return '—';
    if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(2)} млн`;
    return `${Math.round(tris / 1000)} тыс.`;
  },
};

const UI_EN = {
  aria: 'Detailed 3D arm muscle model: individual muscles of the upper arm, forearm and hand; reference anatomy, not a diagnosis',
  loading: 'Loading the detailed arm muscle 3D model…',
  ready: (meshes: number, tris: string) => `${meshes} meshes · ${tris} tris`,
  hint: ARM_MUSCLE_HINT_EN,
  badge: ARM_MUSCLE_BADGE_EN,
  kicker: '3D MUSCLES UNAVAILABLE',
  fallback: ARM_MUSCLE_FALLBACK_EN,
  reason: (raw: ArmMusclesUnavailableReason): string =>
    raw === 'webgl_missing'
      ? 'WebGL is not available in this environment'
      : raw === 'webgl_context'
        ? 'WebGL context is unavailable'
        : 'could not load the local model file',
  tris: (tris: number): string => {
    if (!Number.isFinite(tris) || tris <= 0) return '—';
    if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(2)}M`;
    return `${Math.round(tris / 1000)}k`;
  },
};

/** Текстуры материала (карты — Texture-свойства): нужны, чтобы освободить их на unmount. */
function collectMaterialTextures(mat: THREE.Material | null | undefined, into: Set<THREE.Texture>): void {
  if (!mat) return;
  for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
    const tex = value as { isTexture?: boolean } | null | undefined;
    if (tex && tex.isTexture) into.add(tex as THREE.Texture);
  }
}

function assetUrl(rel: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/${rel.replace(/^\//, '')}`;
}

function anchorFor(side: ArmMuscleSide): { target: THREE.Vector3; dir: THREE.Vector3 } {
  const fallback: Record<string, [number, number, number]> = {
    shoulder_r: [-0.165, 0.23, 0],
    elbow_r: [-0.21, -0.04, 0],
    wrist_r: [-0.25, -0.27, 0.03],
    shoulder_l: [0.165, 0.23, 0],
    elbow_l: [0.21, -0.04, 0],
    wrist_l: [0.25, -0.27, 0.03],
  };
  const a = META.anchors || {};
  const sh = a[`shoulder_${side}`] || fallback[`shoulder_${side}`];
  const el = a[`elbow_${side}`] || fallback[`elbow_${side}`];
  const wr = a[`wrist_${side}`] || fallback[`wrist_${side}`];
  // Центр предплечья/кисти: чуть ниже середины shoulder–wrist, чтобы в кадр вошли пальцы.
  const target = new THREE.Vector3(
    (sh[0] + el[0] + wr[0]) / 3,
    (sh[1] + el[1] + wr[1]) / 3 - 0.04,
    (sh[2] + el[2] + wr[2]) / 3,
  );
  const sign = side === 'r' ? -1 : 1;
  const dir = new THREE.Vector3(0.48 * sign, 0.1, 0.9).normalize();
  return { target, dir };
}

interface ViewerController {
  applyHighlight: () => void;
  setActive: (active: boolean) => void;
}

export const ArmMuscles3D: React.FC<ArmMuscles3DProps> = (props) => {
  const {
    side,
    techniqueId,
    highlightMuscleKeys,
    locale = 'ru',
    active = true,
    className,
    fallbackText,
    fallbackKicker,
    badgeText,
    hintText,
  } = props;
  const highlightSig = highlightMuscleKeys ? highlightMuscleKeys.join('|') : '';
  const ui = locale === 'en' ? UI_EN : UI_RU;
  const propsRef = useRef(props);
  propsRef.current = props;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ViewerController | null>(null);
  const [unavailable, setUnavailable] = useState<ArmMusclesUnavailableReason | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const stage = stageRef.current;
    const mount = mountRef.current;
    if (!stage || !mount) return undefined;

    let disposed = false;
    const fail = (reason: ArmMusclesUnavailableReason) => {
      if (disposed) return;
      setUnavailable(reason);
      setStatus('error');
    };

    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      fail('webgl_missing');
      return undefined;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      fail('webgl_context');
      return undefined;
    }

    let viewWidth = Math.max(1, stage.clientWidth || 480);
    let viewHeight = Math.max(1, stage.clientHeight || 420);
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, MAX_DPR));
    renderer.setSize(viewWidth, viewHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor('#050b16', 1);

    const canvas = renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'arm-muscles-canvas');
    canvas.setAttribute('aria-hidden', 'true');
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b16');
    scene.fog = new THREE.Fog('#050b16', 2.4, 5.5);

    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT: THREE.WebGLRenderTarget | null = null;
    const envScene = new RoomEnvironment();
    try {
      envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
    } catch {
      envRT = null;
    } finally {
      envScene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mm of mats) mm?.dispose?.();
      });
    }

    const hemi = new THREE.HemisphereLight('#e8f1ff', '#0b1220', 0.85);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#fff2df', 2.2);
    keyLight.position.set(2.6, 4.2, 3.4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.8);
    fillLight.position.set(-2.8, 1.8, 2.2);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#fbbf24', 0.7);
    rimLight.position.set(-0.6, 2.8, -3.4);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(36, viewWidth / viewHeight, 0.02, 20);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.25;
    controls.maxDistance = 2.2;
    controls.maxPolarAngle = Math.PI * 0.98;

    let lastSide: ArmMuscleSide | null = null;
    const resetCamera = () => {
      const { target, dir } = anchorFor(propsRef.current.side);
      controls.target.copy(target);
      camera.position.copy(target).addScaledVector(dir, CAMERA_DISTANCE);
      controls.update();
    };

    let needsRender = true;
    let rafId = 0;
    let running = false;
    let activeProp = propsRef.current.active !== false;
    let visibleInViewport = true;

    const tick = () => {
      rafId = 0;
      if (disposed || !running) return;
      controls.update();
      if (needsRender) {
        renderer.render(scene, camera);
        needsRender = false;
      }
    };
    const schedule = () => {
      if (!rafId && running && !disposed) rafId = requestAnimationFrame(tick);
    };
    const invalidate = () => {
      needsRender = true;
      schedule();
    };
    const updateRunning = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      running = activeProp && visibleInViewport && !hidden;
      if (running) invalidate();
    };
    controls.addEventListener('change', invalidate);

    const meshByName = new Map<string, THREE.Mesh[]>();
    const materials: THREE.Material[] = [];
    const originalMaterials = new Set<THREE.Material>();
    const originalTextures = new Set<THREE.Texture>();
    const geometries: THREE.BufferGeometry[] = [];

    const disposeObjectTree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !geometries.includes(mesh.geometry)) {
          mesh.geometry.dispose();
          geometries.push(mesh.geometry);
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !materials.includes(m)) {
            m.dispose();
            materials.push(m);
          }
        }
      });
    };

    const applyHighlight = () => {
      const p = propsRef.current;
      const s: ArmMuscleSide = p.side === 'l' ? 'l' : 'r';
      const tech = p.highlightMuscleKeys
        ? resolveArmMuscleMeshesForKeys(p.highlightMuscleKeys, s)
        : armTechniqueMuscleMeshes(p.techniqueId, s);
      const hi = new Set(tech.meshNames);
      const anyHi = hi.size > 0;
      for (const [name, list] of meshByName) {
        const parsed = parseArmMuscleMeshName(name);
        const visible = parsed ? parsed.side === s : true;
        for (const mesh of list) {
          mesh.visible = visible;
          if (!parsed) continue;
          const mat = mesh.material as THREE.MeshStandardMaterial;
          mat.emissiveIntensity = 0;
          mat.emissive.set('#000000');
          if (parsed.group === 'bone') {
            mat.color.set(BONE_BASE_HEX);
            mat.opacity = anyHi ? 0.32 : 0.82;
            mat.transparent = mat.opacity < 1;
            mat.depthWrite = true;
          } else if (hi.has(name)) {
            mat.color.set(MUSCLE_HI_HEX);
            mat.emissive.set(MUSCLE_EMISSIVE_HEX);
            mat.emissiveIntensity = 0.45;
            mat.opacity = 1;
            mat.transparent = false;
            mat.depthWrite = true;
          } else if (anyHi) {
            mat.color.set(MUSCLE_DIM_HEX);
            mat.opacity = 0.5;
            mat.transparent = true;
            mat.depthWrite = true;
          } else {
            mat.color.set(MUSCLE_BASE_HEX);
            mat.opacity = 1;
            mat.transparent = false;
            mat.depthWrite = true;
          }
          mat.needsUpdate = true;
        }
      }
      if (lastSide !== s) {
        lastSide = s;
        resetCamera();
      }
      invalidate();
    };

    resetCamera();
    lastSide = propsRef.current.side;
    controllerRef.current = { applyHighlight, setActive: (v: boolean) => ((activeProp = v), updateRunning()) };

    // ── Загрузка локального GLB (EXT_meshopt_compression + KHR_mesh_quantization) ──
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      assetUrl('models/arm-muscles.glb'),
      (gltf) => {
        if (disposed) {
          disposeObjectTree(gltf.scene);
          gltf.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mm of mats) collectMaterialTextures(mm, originalTextures);
          });
          for (const t of originalTextures) t.dispose();
          originalTextures.clear();
          return;
        }
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const orig = mesh.material as THREE.MeshStandardMaterial;
          originalMaterials.add(orig);
          collectMaterialTextures(orig, originalTextures);
          const mat = orig.clone();
          mat.metalness = 0;
          mat.roughness = mat.name === 'bone' ? 0.52 : 0.42;
          mat.envMapIntensity = 1.15;
          mesh.material = mat;
          materials.push(mat);
          if (mesh.geometry) geometries.push(mesh.geometry);
          const arr = meshByName.get(mesh.name) || [];
          arr.push(mesh);
          meshByName.set(mesh.name, arr);
        });
        // Исходные материалы gltf заменены клонами: освобождаем их ресурсы (dispose не трогает общие текстуры).
        for (const orig of originalMaterials) orig.dispose();
        scene.add(gltf.scene);
        applyHighlight();
        if (!disposed) setStatus('ready');
      },
      undefined,
      () => fail('model_load'),
    );

    // ── Raycast: клик по мышце → подпись ───────────────────────────────────────
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downId = -1;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downId = e.pointerId;
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId === downId) downId = -1;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (downId === -1 || e.pointerId !== downId) return;
      downId = -1;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const candidates: THREE.Mesh[] = [];
      for (const list of meshByName.values()) {
        for (const m of list) candidates.push(m);
      }
      const cb = propsRef.current.onPickMuscle;
      if (!cb) return;
      const loc: ArmMuscleLocale = propsRef.current.locale === 'en' ? 'en' : 'ru';
      // Чистый выбор мышцы лучом (покрыт тестом arm-muscle-pick.test.ts без WebGL).
      cb(pickArmMuscleAt(raycaster, candidates, loc));
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);

    // ── Resize / видимость ─────────────────────────────────────────────────────
    const applySize = () => {
      const w = Math.max(1, stage.clientWidth || viewWidth);
      const h = Math.max(1, stage.clientHeight || viewHeight);
      if (w === viewWidth && h === viewHeight) return;
      viewWidth = w;
      viewHeight = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      invalidate();
    };
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(applySize);
      resizeObs.observe(stage);
    }
    window.addEventListener('resize', applySize);

    let intersects = true;
    let interObs: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      interObs = new IntersectionObserver(
        (entries) => {
          const e = entries[0];
          intersects = e ? e.isIntersecting : true;
          visibleInViewport = intersects;
          updateRunning();
        },
        { threshold: 0.01 },
      );
      interObs.observe(stage);
    }
    const onVisibility = () => updateRunning();
    document.addEventListener('visibilitychange', onVisibility);
    updateRunning();

    return () => {
      disposed = true;
      controllerRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      interObs?.disconnect();
      window.removeEventListener('resize', applySize);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      controls.removeEventListener('change', invalidate);
      controls.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !geometries.includes(mesh.geometry)) {
          mesh.geometry.dispose();
          geometries.push(mesh.geometry);
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !materials.includes(m)) {
            m.dispose();
            materials.push(m);
          }
        }
      });
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const orig of originalMaterials) orig.dispose();
      // Текстуры gltf общие для исходных материалов и клонов: освобождаем после всех материалов.
      for (const t of originalTextures) t.dispose();
      originalTextures.clear();
      meshByName.clear();
      scene.environment = null;
      try {
        envRT?.dispose();
        pmrem.dispose();
      } catch {
        /* ignore */
      }
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.applyHighlight();
  }, [side, techniqueId, highlightSig]);

  useEffect(() => {
    controllerRef.current?.setActive(active !== false);
  }, [active]);

  const fallbackMessage = unavailable ? (fallbackText ?? ui.fallback).replace('{reason}', ui.reason(unavailable)) : '';
  const rootClass = className ? `am-viewer ${className}` : 'am-viewer';
  const badge = badgeText ?? ui.badge;
  const hint = hintText ?? ui.hint;
  const kicker = fallbackKicker ?? ui.kicker;

  return (
    <div
      ref={stageRef}
      className={rootClass}
      data-testid="arm-muscles-3d"
      data-arm="arm-muscles-3d"
      data-model="arm-muscles"
      data-side={side}
      data-technique={techniqueId}
      data-status={unavailable ? 'unavailable' : status}
      role={unavailable ? undefined : 'img'}
      aria-label={unavailable ? undefined : ui.aria}
    >
      {unavailable ? (
        <div className="am-fallback" data-testid="arm-muscles-fallback" role="status">
          <div className="am-fallback-kicker">{kicker}</div>
          <p className="am-fallback-text">{fallbackMessage}</p>
        </div>
      ) : (
        <>
          <div ref={mountRef} className="am-canvas-host" />
          <div className="am-vignette" aria-hidden="true" />
          <span className="am-corner am-corner--tl" aria-hidden="true" />
          <span className="am-corner am-corner--tr" aria-hidden="true" />
          <span className="am-corner am-corner--bl" aria-hidden="true" />
          <span className="am-corner am-corner--br" aria-hidden="true" />
          <div className="am-badge" aria-hidden="true">
            {badge}
          </div>
          {status === 'loading' && (
            <div className="am-loading" data-testid="arm-muscles-loading" role="status">
              <span className="am-spinner" aria-hidden="true" /> {ui.loading}
            </div>
          )}
          {status === 'ready' && (
            <div className="am-ready-pill" data-testid="arm-muscles-ready">
              {ui.ready(META.meshCount, ui.tris(META.triangles))}
            </div>
          )}
          {status === 'ready' && (
            <div className="am-hint" aria-hidden="true">
              {hint}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ArmMuscles3D;
