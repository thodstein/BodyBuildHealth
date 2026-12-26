/**
 * TZRisk3DModel.tsx — 3D-модель бодибилдера с объёмными органами и риском систем
 * (вкладка «Риски → Механизм-ориентированная → 3D модель»).
 *
 * Модель: public/organs/risk-anatomy-{sex}.glb — анатомическое экорше
 * (open-anatomy-3d, CC BY 4.0: BodyParts3D + HRA/HuBMAP + MakeHuman):
 * 41 группа мышц, полупрозрачная кожа-силуэт и все органы включая мозг.
 * Органы стоят в реальном анатомическом пространстве; пак масштабируется
 * по росту фигуры в локальные единицы сцены (см. engines/risk-3d-anatomy.ts).
 * PBR-материалы + RoomEnvironment (PMREM), студийный свет, рендер по требованию.
 *
 * Взаимодействие: вращение/зум (OrbitControls), клик по органу (raycast),
 * кнопки органов под сценой, «Все органы» — сводка риска по всем 6 системам.
 * Рендер по требованию (без непрерывного rAF) — экономит батарею в APK.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { TzSpecOrganResult, TzSpecResult } from '../../../engines/risk-engine-tz-spec';
import {
  NEUTRAL_ORGAN_COLOR,
  ORGAN_COLORS,
  ORGAN_PACKS,
  ORGAN_PACK_ATTRIBUTION,
  organPackTransform,
  organSystemOfKey,
  resolveOrganKey,
  riskSummaries,
  type RiskSystemId,
} from '../../../engines/risk-3d-anatomy';
import { getRiskColor as riskColor } from '../../../core/utils/risk-colors';
import { isNativeApp } from '../../../core/app-platform';

/** Активы с учётом платформы: в APK относительные пути, в web — от BASE_URL. */
export function assetUrl(p: string): string {
  const clean = p.replace(/^\/+/, '');
  try {
    if (isNativeApp()) return `./${clean}`;
  } catch {
    /* web */
  }
  try {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } })?.env?.BASE_URL || './';
    return base.endsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
  } catch {
    return `./${clean}`;
  }
}

/** Дешёвая проверка WebGL до создания renderer (jsdom/старые WebView — false). */
let webglProbe: boolean | null = null;
export function hasWebGL(): boolean {
  if (webglProbe !== null) return webglProbe;
  try {
    if (typeof document === 'undefined') return (webglProbe = false);
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return (webglProbe = false);
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    webglProbe = !!gl;
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      /* ignore */
    }
    return webglProbe;
  } catch {
    return (webglProbe = false);
  }
}

export const RENDER_LOOK = {
  alpha: false as const,
  background: 0x07111f,
  backgroundCss: '#07111f',
  exposureNative: 1.06,
  exposureWeb: 1.14,
  bodyOpacityXray: 0.2,
  bodyOpacitySolid: 0.98,
} as const;

type Selection = RiskSystemId | 'all' | null;

const SHORT_ORGAN_LABEL: Record<string, string> = {
  cardio: 'Сердце',
  hepatic: 'Печень',
  renal: 'Почки',
  cns: 'Мозг / ЦНС',
  hematologic: 'Селезёнка',
  reproductive: 'Репродуктивная',
};

/** Анатомический базовый цвет органа: риск-цвет проявляется свечением/подсветкой, а не «пластиком». */
const SYSTEM_BASE_COLOR: Record<string, string> = {
  cns: '#cf9f9a',
  cardio: '#9c3a32',
  hepatic: '#8a4a2e',
  renal: '#8a3f35',
  hematologic: '#7a3f4a',
  reproductive: '#c9858e',
};

/** Сторона выноски-кнопки органа, чтобы подписи не перекрывали тело и друг друга. */
const HOTSPOT_SIDE: Record<string, 'left' | 'right'> = {
  cns: 'left',
  hepatic: 'left',
  renal: 'left',
  cardio: 'right',
  hematologic: 'right',
  reproductive: 'right',
};

function shortLabel(id: string, sex: 'male' | 'female'): string {
  if (id === 'reproductive') return sex === 'female' ? 'Матка и яичники' : 'Простата и гонады';
  return SHORT_ORGAN_LABEL[id] || id;
}

function riskLabel(pct: number): string {
  if (pct < 25) return 'Низкий';
  if (pct < 50) return 'Умеренный';
  if (pct < 75) return 'Высокий';
  return 'Очень высокий';
}

interface SceneApi {
  render: () => void;
  applyColors: () => void;
  setXray: (on: boolean) => void;
  setOrganVisibility: (visible: boolean) => void;
}

interface Props {
  tzResult: TzSpecResult;
  sex?: 'male' | 'female';
}

export const TZRisk3DModel: React.FC<Props> = ({ tzResult, sex = 'male' }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const hotspotRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hotspotSvgRef = useRef<SVGSVGElement | null>(null);
  const sceneRef = useRef<SceneApi | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [hoveredSystem, setHoveredSystem] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState<boolean>(() => {
    try {
      return !isNativeApp() ? !hasWebGL() : false;
    } catch {
      return !hasWebGL();
    }
  });
  const [organsFailed, setOrgansFailed] = useState(false);
  const [showOrgans, setShowOrgans] = useState(true);
  const [wants3D, setWants3D] = useState<boolean>(() => {
    try {
      return !isNativeApp();
    } catch {
      return true;
    }
  });

  const organMap = useMemo(() => {
    const m: Record<string, TzSpecOrganResult> = {};
    for (const o of tzResult.organs) m[o.id] = o;
    return m;
  }, [tzResult]);
  const noData = tzResult.riskStatus === 'no_data';
  const summaries = useMemo(() => riskSummaries(tzResult), [tzResult]);
  const selectedSystem = selection && selection !== 'all' ? selection : null;
  const selectedOrgan = selectedSystem ? organMap[selectedSystem] : null;

  // Свежие значения для сцены без её пересоздания.
  const riskPctRef = useRef<(systemId: string) => number>(() => 0);
  riskPctRef.current = (systemId: string) => organMap[systemId]?.afterPercent ?? 0;
  const noDataRef = useRef(noData);
  noDataRef.current = noData;
  const selectionRef = useRef<Selection>(null);
  selectionRef.current = selection;
  const showOrgansRef = useRef(true);
  showOrgansRef.current = showOrgans;

  const selectSystem = useCallback((sys: RiskSystemId) => {
    setSelection((prev) => {
      const next: Selection = prev === sys ? null : sys;
      selectionRef.current = next;
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelection((prev) => {
      const next: Selection = prev === 'all' ? null : 'all';
      selectionRef.current = next;
      return next;
    });
  }, []);

  // ── Сцена: создаётся один раз на (wants3D, sex) ──
  useEffect(() => {
    if (!wants3D) return;
    if (!hasWebGL()) {
      setFailed(true);
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let teardown = () => {};
    setLoaded(false);
    setFailed(false);
    setOrgansFailed(false);

    let native = false;
    try {
      native = isNativeApp();
    } catch {
      native = false;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !native,
        alpha: RENDER_LOOK.alpha,
        powerPreference: native ? 'low-power' : 'high-performance',
        precision: native ? 'mediump' : 'highp',
      });
    } catch {
      setFailed(true);
      return;
    }
    const width = container.clientWidth || 320;
    const height = container.clientHeight || 420;
    renderer.setSize(width, height);
    renderer.setPixelRatio(
      native ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = native ? RENDER_LOOK.exposureNative : RENDER_LOOK.exposureWeb;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onContextLost = (event: Event) => {
      event.preventDefault();
      teardown();
      setFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(RENDER_LOOK.background);
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 30);
    camera.position.set(0, 0.12, 3.4);
    camera.lookAt(0, 0, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.enablePan = false;
    controls.minDistance = 1.35;
    controls.maxDistance = 5.8;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.target.set(0, 0, 0);
    controls.update();

    // PBR-окружение: мягкие студийные отражения на «мокрых» органах и мышцах.
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch {
      /* без env-карты сцена тоже работает */
    }

    // Студийный свет: тёплый ключ + холодный fill + янтарный rim + задний контровой.
    scene.add(new THREE.HemisphereLight('#e8f1ff', '#0b1220', 0.78));
    const keyLight = new THREE.DirectionalLight('#fff2df', 2.35);
    keyLight.position.set(2.6, 4.2, 3.4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.85);
    fillLight.position.set(-2.8, 1.8, 2.2);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#fbbf24', 0.9);
    rimLight.position.set(-0.6, 2.8, -3.4);
    scene.add(rimLight);
    const backLight = new THREE.DirectionalLight('#bfdbfe', 0.5);
    backLight.position.set(1.2, 2.0, -3.6);
    scene.add(backLight);

    // Подиум-подсветка под стопами (два тонких кольца).
    const ringGeo = new THREE.RingGeometry(0.5, 0.78, 72);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.995;
    ring.renderOrder = 0;
    scene.add(ring);
    const outerRingGeo = new THREE.RingGeometry(0.93, 0.96, 72);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = -0.996;
    scene.add(outerRing);

    const organSystemMaterials = new Map<string, { mat: THREE.MeshPhysicalMaterial; base: THREE.Color }>();
    const neutralMaterials: Array<{ mat: THREE.MeshStandardMaterial; base: THREE.Color }> = [];
    const skinMaterials: Array<{ mat: THREE.MeshStandardMaterial; base: THREE.Color }> = [];
    const muscleMaterials: Array<{ mat: THREE.MeshPhysicalMaterial; base: THREE.Color }> = [];
    const organMeshes: THREE.Mesh[] = [];
    const systemCenters: Record<string, THREE.Vector3> = {};

    const applyColors = () => {
      const sel = selectionRef.current;
      const nd = noDataRef.current;
      for (const [sysId, entry] of organSystemMaterials) {
        const pct = riskPctRef.current(sysId);
        const risk = new THREE.Color(nd ? '#64748b' : riskColor(pct));
        const col = entry.base.clone();
        if (nd) {
          col.multiplyScalar(0.62);
          entry.mat.emissive.copy(risk);
          entry.mat.emissiveIntensity = 0.08;
        } else if (sel === 'all') {
          col.lerp(risk, 0.62);
          entry.mat.emissive.copy(risk);
          entry.mat.emissiveIntensity = 0.85;
        } else if (sel === sysId) {
          col.lerp(risk, 0.78);
          entry.mat.emissive.copy(risk);
          entry.mat.emissiveIntensity = 1.25;
        } else if (sel) {
          col.multiplyScalar(0.42);
          entry.mat.emissive.copy(risk);
          entry.mat.emissiveIntensity = 0.04;
        } else {
          // В покое орган сохраняет анатомический цвет, риск виден мягким свечением.
          col.lerp(risk, 0.16);
          entry.mat.emissive.copy(risk);
          entry.mat.emissiveIntensity = 0.38;
        }
        entry.mat.color.copy(col);
        entry.mat.needsUpdate = true;
      }
      for (const entry of neutralMaterials) {
        const col = entry.base.clone();
        if (sel && sel !== 'all') col.multiplyScalar(0.55);
        else if (nd) col.multiplyScalar(0.72);
        entry.mat.color.copy(col);
        entry.mat.needsUpdate = true;
      }
    };

    const projectPoint = (p: THREE.Vector3): { x: number; y: number } | null => {
      const v = p.clone().project(camera);
      if (v.z < -1 || v.z > 1) return null;
      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
    };

    /**
     * Выноски-кнопки органов на сцене: каждая привязана к проекции центра своего
     * органа, разводится по левой/правой колонке без наложений и соединяется
     * линией-лидером. Позиции пишутся напрямую в DOM (без React-рендеров на кадр).
     */
    const updateHotspots = () => {
      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      const svg = hotspotSvgRef.current;
      if (svg) {
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        while (svg.firstChild) svg.removeChild(svg.firstChild);
      }
      const visible = showOrgansRef.current;
      const anchors: Record<string, { x: number; y: number }> = {};
      const sides: Record<'left' | 'right', Array<{ id: string; desired: number; y: number }>> = {
        left: [],
        right: [],
      };
      for (const s of summaries) {
        const btn = hotspotRefs.current[s.id];
        if (!btn) continue;
        const center = systemCenters[s.id];
        const pt = visible && center ? projectPoint(center) : null;
        if (!pt) {
          btn.style.opacity = '0';
          btn.style.pointerEvents = 'none';
          btn.style.visibility = 'hidden';
          btn.tabIndex = -1;
          continue;
        }
        anchors[s.id] = pt;
        const side = HOTSPOT_SIDE[s.id] || 'right';
        // Слева сверху — бейдж-подсказка «Вращайте · клик по органу»: не перекрываем её.
        const topPad = side === 'left' ? 46 : 10;
        sides[side].push({ id: s.id, desired: Math.max(topPad, Math.min(h - 50, pt.y - 22)), y: 0 });
      }
      const gap = 48;
      for (const side of ['left', 'right'] as const) {
        const list = sides[side].sort((a, b) => a.desired - b.desired);
        if (!list.length) continue;
        const topPad = side === 'left' ? 46 : 10;
        list[0].y = Math.max(topPad, list[0].desired);
        for (let i = 1; i < list.length; i++) list[i].y = Math.max(list[i].desired, list[i - 1].y + gap);
        const maxY = h - 50;
        if (list[list.length - 1].y > maxY) {
          list[list.length - 1].y = maxY;
          for (let i = list.length - 2; i >= 0; i--) list[i].y = Math.min(list[i].y, list[i + 1].y - gap);
          if (list[0].y < topPad) {
            const step = Math.min(gap, (maxY - topPad) / Math.max(1, list.length - 1));
            for (let i = 0; i < list.length; i++) list[i].y = topPad + i * step;
          }
        }
        for (const item of list) {
          const btn = hotspotRefs.current[item.id];
          if (!btn) continue;
          btn.style.top = `${Math.round(item.y)}px`;
          btn.style.left = side === 'left' ? '8px' : 'auto';
          btn.style.right = side === 'right' ? '8px' : 'auto';
          btn.style.opacity = '1';
          btn.style.pointerEvents = 'auto';
          btn.style.visibility = 'visible';
          btn.tabIndex = 0;
          if (svg) {
            const anchor = anchors[item.id];
            const nd = noDataRef.current;
            const stroke = nd ? '#64748b' : riskColor(riskPctRef.current(item.id));
            const bx = side === 'left' ? 8 + btn.offsetWidth : w - 8 - btn.offsetWidth;
            const by = item.y + btn.offsetHeight / 2;
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', anchor.x.toFixed(1));
            line.setAttribute('y1', anchor.y.toFixed(1));
            line.setAttribute('x2', bx.toFixed(1));
            line.setAttribute('y2', by.toFixed(1));
            line.setAttribute('stroke', stroke);
            line.setAttribute('stroke-opacity', '0.72');
            line.setAttribute('stroke-width', '1.4');
            svg.appendChild(line);
            const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            dot.setAttribute('cx', anchor.x.toFixed(1));
            dot.setAttribute('cy', anchor.y.toFixed(1));
            dot.setAttribute('r', '3.2');
            dot.setAttribute('fill', stroke);
            dot.setAttribute('stroke', 'rgba(255,255,255,0.9)');
            dot.setAttribute('stroke-width', '1');
            svg.appendChild(dot);
          }
        }
      }
    };

    const updateCallout = () => {
      const el = calloutRef.current;
      if (!el) return;
      const sel = selectionRef.current;
      if (!sel || sel === 'all') {
        el.style.opacity = '0';
        return;
      }
      const center = systemCenters[sel];
      if (!center) {
        el.style.opacity = '0';
        return;
      }
      const v = center.clone().project(camera);
      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      if (v.z < -1 || v.z > 1) {
        el.style.opacity = '0';
        return;
      }
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      el.style.opacity = '1';
      el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${(y - 12).toFixed(1)}px)`;
    };

    const render = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      updateHotspots();
      updateCallout();
    };

    const setOrgansXray = (organsOn: boolean) => {
      for (const entry of muscleMaterials) {
        const m = entry.mat;
        m.transparent = organsOn;
        m.opacity = organsOn ? RENDER_LOOK.bodyOpacityXray : RENDER_LOOK.bodyOpacitySolid;
        m.depthWrite = !organsOn;
        m.needsUpdate = true;
      }
      for (const entry of skinMaterials) {
        const m = entry.mat;
        m.transparent = true;
        m.opacity = organsOn ? 0.07 : 0.16;
        m.depthWrite = false;
        m.needsUpdate = true;
      }
      ringMat.opacity = organsOn ? 0.1 : 0.06;
    };

    const api: SceneApi = {
      render,
      applyColors,
      setXray: setOrgansXray,
      setOrganVisibility: (visible: boolean) => {
        for (const m of organMeshes) m.visible = visible;
        setOrgansXray(visible);
        render();
      },
    };
    sceneRef.current = api;
    controls.addEventListener('change', render);

    const onResize = () => {
      const cw = container.clientWidth || 320;
      const ch = container.clientHeight || 420;
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch);
      render();
    };
    window.addEventListener('resize', onResize);
    let resizeObs: ResizeObserver | null = null;
    try {
      if (typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(onResize);
        resizeObs.observe(container);
      }
    } catch {
      /* игнорируем */
    }

    // ── Рейкаст: клик/наведение по органам ──
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const pickSystem = (clientX: number, clientY: number): RiskSystemId | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(organMeshes, false);
      for (const hit of hits) {
        if ((hit.object as THREE.Mesh).visible === false) continue;
        const sys = (hit.object.userData as { systemId?: RiskSystemId }).systemId;
        if (sys) return sys;
      }
      return null;
    };
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return; // это вращение, не клик
      const sys = pickSystem(e.clientX, e.clientY);
      if (!sys) return;
      setSelection((prev) => {
        const next: Selection = prev === sys ? null : sys;
        selectionRef.current = next;
        return next;
      });
    };
    let lastHover = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons !== 0 || !showOrgansRef.current) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - lastHover < 80) return;
      lastHover = now;
      const sys = pickSystem(e.clientX, e.clientY);
      renderer.domElement.style.cursor = sys ? 'pointer' : 'grab';
      setHoveredSystem((prev) => (prev === sys ? prev : sys));
    };
    const onPointerLeave = () => {
      setHoveredSystem(null);
      renderer.domElement.style.cursor = 'grab';
    };
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const disposeScene = (rootObj: THREE.Object3D) => {
      rootObj.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          const mat = m as THREE.MeshPhysicalMaterial;
          mat.map?.dispose?.();
          mat.normalMap?.dispose?.();
          mat.dispose();
        }
      });
    };

    // ── Загрузка анатомического пака: кожа + 41 мышца + все органы ──
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const pack = ORGAN_PACKS[sex] || ORGAN_PACKS.male;
    const t = organPackTransform(sex);
    loader.load(
      assetUrl(pack.url),
      (gltf) => {
        if (disposed) {
          disposeScene(gltf.scene);
          return;
        }
        const root = gltf.scene;
        root.scale.setScalar(t.scale);
        root.position.set(t.offsetX, t.offsetY, t.offsetZ);
        scene.add(root);
        root.updateMatrixWorld(true);

        const musclePalette = ['#8f3f35', '#9a473c', '#7e352e', '#a35243'];
        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          let layer = '';
          let p: THREE.Object3D | null = obj;
          while (p) {
            const n = p.name || '';
            if (n === 'skin' || n === 'muscles' || n === 'organs') {
              layer = n;
              break;
            }
            p = p.parent;
          }
          if (layer === 'skin') {
            if (!skinMaterials.length) {
              const base = new THREE.Color('#d9a38f');
              const mat = new THREE.MeshStandardMaterial({
                color: base.clone(),
                roughness: 0.42,
                metalness: 0.02,
                transparent: true,
                opacity: 0.07,
                depthWrite: false,
                side: THREE.DoubleSide,
                emissive: new THREE.Color('#2a1712'),
                emissiveIntensity: 0.12,
                envMapIntensity: 1.1,
              });
              skinMaterials.push({ mat, base });
            }
            obj.material = skinMaterials[0].mat;
            obj.renderOrder = 6;
            return;
          }
          if (layer === 'muscles') {
            const key = obj.name || obj.parent?.name || 'muscle';
            let h = 0;
            for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
            const hex = musclePalette[h % musclePalette.length];
            let entry = muscleMaterials.find((e) => e.base.getHexString() === hex.slice(1));
            if (!entry) {
              const base = new THREE.Color(hex);
              const mat = new THREE.MeshPhysicalMaterial({
                color: base.clone(),
                roughness: 0.5,
                metalness: 0.02,
                clearcoat: 0.32,
                clearcoatRoughness: 0.48,
                envMapIntensity: 0.9,
                transparent: true,
                opacity: RENDER_LOOK.bodyOpacityXray,
                depthWrite: false,
                side: THREE.FrontSide,
              });
              entry = { mat, base };
              muscleMaterials.push(entry);
            }
            obj.material = entry.mat;
            obj.renderOrder = 4;
            return;
          }
          if (layer === 'organs') {
            let key = resolveOrganKey(obj.name);
            let p2: THREE.Object3D | null = obj.parent;
            while (!key && p2) {
              key = resolveOrganKey(p2.name);
              p2 = p2.parent;
            }
            if (!key) return;
            const sys = organSystemOfKey(key);
            let mat: THREE.Material;
            if (sys) {
              const existing = organSystemMaterials.get(sys);
              if (existing) mat = existing.mat;
              else {
                const base = new THREE.Color(SYSTEM_BASE_COLOR[sys] || '#b98d80');
                const risk = new THREE.Color(noDataRef.current ? '#64748b' : riskColor(riskPctRef.current(sys)));
                const m = new THREE.MeshPhysicalMaterial({
                  color: base.clone().lerp(risk, 0.16),
                  emissive: risk,
                  emissiveIntensity: 0.38,
                  roughness: 0.4,
                  metalness: 0.02,
                  clearcoat: 0.45,
                  clearcoatRoughness: 0.36,
                  envMapIntensity: 0.95,
                  side: THREE.FrontSide,
                });
                organSystemMaterials.set(sys, { mat: m, base });
                mat = m;
              }
              obj.userData.systemId = sys;
            } else {
              const hex = ORGAN_COLORS[key] || NEUTRAL_ORGAN_COLOR;
              const base = new THREE.Color(hex);
              const m = new THREE.MeshStandardMaterial({
                color: base.clone().multiplyScalar(0.88),
                emissive: new THREE.Color(hex),
                emissiveIntensity: 0.08,
                roughness: 0.5,
                metalness: 0.02,
                envMapIntensity: 0.8,
                side: THREE.FrontSide,
              });
              neutralMaterials.push({ mat: m, base });
              mat = m;
            }
            obj.material = mat;
            obj.renderOrder = 1;
            organMeshes.push(obj);
            obj.userData.organKey = key;
            return;
          }
          obj.visible = false;
        });

        if (organMeshes.length === 0) setOrgansFailed(true);
        root.updateMatrixWorld(true);
        for (const sys of new Set(organMeshes.map((m) => m.userData.systemId).filter(Boolean) as string[])) {
          const box = new THREE.Box3();
          for (const mesh of organMeshes) {
            if (mesh.userData.systemId === sys) box.expandByObject(mesh);
          }
          if (!box.isEmpty()) systemCenters[sys] = box.getCenter(new THREE.Vector3());
        }
        setOrgansXray(showOrgansRef.current);
        for (const m of organMeshes) m.visible = showOrgansRef.current;
        applyColors();
        setLoaded(true);
        render();
      },
      undefined,
      () => {
        if (disposed) return;
        teardown();
        setFailed(true);
      },
    );

    // Отложенный первый рендер (после того как контейнер получил размеры).
    render();

    teardown = () => {
      if (disposed) return;
      disposed = true;
      controls.removeEventListener('change', render);
      window.removeEventListener('resize', onResize);
      try {
        resizeObs?.disconnect();
      } catch {
        /* ignore */
      }
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      controls.dispose();
      disposeScene(scene);
      try {
        envRT?.dispose();
      } catch {
        /* ignore */
      }
      try {
        ringGeo.dispose();
        ringMat.dispose();
        outerRingGeo.dispose();
        outerRingMat.dispose();
      } catch {
        /* ignore */
      }
      try {
        renderer.forceContextLoss();
      } catch {
        /* ignore */
      }
      renderer.dispose();
      try {
        if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      } catch {
        /* ignore */
      }
      sceneRef.current = null;
    };
    return teardown;
  }, [wants3D, sex]);

  // Перекраска без пересоздания WebGL-сцены.
  useEffect(() => {
    const api = sceneRef.current;
    if (!api) return;
    api.applyColors();
    api.render();
  }, [tzResult, selection, loaded]);

  // Рентген/показ органов.
  useEffect(() => {
    const api = sceneRef.current;
    if (!api) return;
    api.setOrganVisibility(showOrgans);
  }, [showOrgans, loaded]);

  // Повторный рендер после обновления callout (позиция выноски зависит от selection).
  useEffect(() => {
    sceneRef.current?.render();
  }, [selection, hoveredSystem]);

  const handleLoad3D = () => {
    if (!hasWebGL()) {
      setFailed(true);
      setWants3D(true);
      return;
    }
    setWants3D(true);
  };

  return (
    <div data-risk3d="root">
      {!wants3D ? (
        <div
          style={{
            width: '100%',
            minHeight: 230,
            borderRadius: 16,
            overflow: 'hidden',
            background:
              'radial-gradient(600px 300px at 50% 0%, rgba(0,230,138,0.10), transparent 65%), var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            padding: 16,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
            🧊 3D-модель бодибилдера и органов
          </div>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5, marginBottom: 12 }}>
            На телефоне 3D включается по кнопке — так WebView не грузит сцену, пока она не нужна. Риск по органам уже
            доступен кнопками ниже.
          </div>
          <button
            onClick={handleLoad3D}
            style={{
              minHeight: 48,
              padding: '12px 24px',
              borderRadius: 999,
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
              background: 'var(--accent, #00e68a)',
              border: '1px solid var(--accent, #00e68a)',
              color: 'var(--accent-contrast, #06281c)',
            }}
          >
            🧊 Загрузить 3D-модель
          </button>
        </div>
      ) : failed ? (
        <div
          data-risk3d="fallback"
          style={{
            width: '100%',
            minHeight: 180,
            borderRadius: 16,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            textAlign: 'center',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            3D недоступно в этом окружении
          </div>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5, maxWidth: 320 }}>
            WebGL не поддерживается или контекст потерян. Риск по органам полностью доступен кнопками ниже.
          </div>
        </div>
      ) : (
        <div
          ref={containerRef}
          data-risk3d="stage"
          role="group"
          aria-label="3D-модель бодибилдера с органами и рисками по системам"
          style={{
            width: '100%',
            height: 'min(62vh, 470px)',
            minHeight: 340,
            borderRadius: 16,
            overflow: 'hidden',
            background: RENDER_LOOK.backgroundCss,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            position: 'relative',
            touchAction: 'none',
          }}
        >
          {!loaded && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 10,
                color: '#fff',
                fontSize: 13,
                fontWeight: 700,
                background: 'rgba(18,26,42,0.72)',
              }}
            >
              Загрузка 3D-модели…
            </div>
          )}
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 8,
              zIndex: 11,
              fontSize: 11,
              fontWeight: 700,
              color: 'rgba(248,250,252,0.88)',
              background: 'rgba(8,12,20,0.62)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 999,
              padding: '5px 10px',
              pointerEvents: 'none',
            }}
          >
            Вращайте · клик по органу
          </div>
          {organsFailed && (
            <div
              style={{
                position: 'absolute',
                bottom: 8,
                left: 8,
                right: 8,
                zIndex: 11,
                fontSize: 11,
                fontWeight: 700,
                color: '#fecaca',
                background: 'rgba(127,29,29,0.75)',
                border: '1px solid rgba(248,113,113,0.4)',
                borderRadius: 10,
                padding: '6px 10px',
                textAlign: 'center',
              }}
            >
              Органы не загрузились — риск доступен кнопками ниже
            </div>
          )}
          {/* Кнопки выбора прямо на органах (проекция 3D-якорей + лидер-линии) */}
          <div
            data-organ-hotspots
            style={{ position: 'absolute', inset: 0, zIndex: 12, pointerEvents: 'none', overflow: 'hidden' }}
          >
            <svg
              ref={hotspotSvgRef}
              aria-hidden="true"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            />
            {summaries.map((s) => {
              const active = selection === s.id;
              const color = noData ? '#e2e8f0' : riskColor(s.afterPercent);
              return (
                <button
                  key={s.id}
                  ref={(el) => {
                    hotspotRefs.current[s.id] = el;
                    if (el && el.dataset.hotspotInit !== '1') {
                      // Начальное состояние задаём один раз: React пересоздаёт callback-ref
                      // на каждом рендере, и повторный сброс стирал бы позицию/видимость,
                      // которые выставляет updateHotspots.
                      el.dataset.hotspotInit = '1';
                      el.style.opacity = '0';
                      el.style.pointerEvents = 'none';
                      el.style.visibility = 'hidden';
                      el.style.top = '0px';
                      el.style.left = '0px';
                      el.tabIndex = -1;
                    }
                  }}
                  type="button"
                  data-organ-hotspot={s.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectSystem(s.id as RiskSystemId);
                  }}
                  aria-pressed={active}
                  aria-label={`${shortLabel(s.id, sex)}: риск ${noData ? 'нет данных' : `${Math.round(s.afterPercent)}%`}`}
                  title={`${shortLabel(s.id, sex)} · ${noData ? 'нет данных' : `${Math.round(s.afterPercent)}% · ${riskLabel(s.afterPercent)}`}`}
                  style={{
                    position: 'absolute',
                    minHeight: 44,
                    padding: '8px 11px',
                    borderRadius: 999,
                    border: `1px solid ${active ? color : 'rgba(148,163,184,0.55)'}`,
                    background: active
                      ? noData
                        ? 'rgba(30,41,59,0.92)'
                        : `${riskColor(s.afterPercent)}33`
                      : 'rgba(8,12,20,0.78)',
                    color: '#f8fafc',
                    fontSize: 12,
                    fontWeight: 800,
                    lineHeight: 1,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    whiteSpace: 'nowrap',
                    touchAction: 'manipulation',
                    boxShadow: active
                      ? `0 0 0 2px ${color}55, 0 6px 16px rgba(0,0,0,0.35)`
                      : '0 4px 12px rgba(0,0,0,0.3)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: color,
                      boxShadow: `0 0 8px ${color}`,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ color }}>{noData ? '—' : `${Math.round(s.afterPercent)}%`}</span>
                </button>
              );
            })}
          </div>
          {selectedOrgan && (
            <div
              ref={calloutRef}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                zIndex: 14,
                pointerEvents: 'none',
                opacity: 0,
                transition: 'opacity 0.15s ease',
                background: 'rgba(8,12,20,0.88)',
                border: `1px solid ${noData ? 'rgba(255,255,255,0.25)' : riskColor(selectedOrgan.afterPercent)}`,
                borderRadius: 10,
                padding: '6px 10px',
                color: '#fff',
                fontSize: 12,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-block',
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  marginRight: 5,
                  verticalAlign: 'middle',
                  background: noData ? '#e2e8f0' : riskColor(selectedOrgan.afterPercent),
                  boxShadow: `0 0 8px ${noData ? '#e2e8f0' : riskColor(selectedOrgan.afterPercent)}`,
                }}
              />
              {shortLabel(selectedOrgan.id, sex)}{' '}
              <span style={{ color: noData ? '#fff' : riskColor(selectedOrgan.afterPercent) }}>
                {noData ? '—' : `${Math.round(selectedOrgan.afterPercent)}%`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── Кнопки управления ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        <button
          onClick={() => setShowOrgans((v) => !v)}
          aria-pressed={showOrgans}
          data-organ-toggle="xray"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '10px 14px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
            background: showOrgans ? 'rgba(0,230,138,0.16)' : 'var(--surface-2, #181d26)',
            border: `1px solid ${showOrgans ? 'var(--accent, #00e68a)' : 'var(--border-subtle, rgba(255,255,255,0.10))'}`,
            color: 'var(--text, #f8fafc)',
          }}
        >
          🫀 Органы · рентген {showOrgans ? 'вкл' : 'выкл'}
        </button>
        <button
          onClick={toggleAll}
          aria-pressed={selection === 'all'}
          data-organ-button="all"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '10px 14px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
            background: selection === 'all' ? 'rgba(0,230,138,0.16)' : 'var(--surface-2, #181d26)',
            border: `1px solid ${selection === 'all' ? 'var(--accent, #00e68a)' : 'var(--border-subtle, rgba(255,255,255,0.10))'}`,
            color: 'var(--text, #f8fafc)',
          }}
        >
          🌐 Все органы
        </button>
      </div>

      {/* ── Кнопки органов с риском ── */}
      <div
        data-organ-buttons="grid"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginTop: 8 }}
      >
        {summaries.map((s) => {
          const active = selection === s.id;
          const color = noData ? 'var(--text, #f8fafc)' : riskColor(s.afterPercent);
          return (
            <button
              key={s.id}
              onClick={() => selectSystem(s.id as RiskSystemId)}
              aria-pressed={active}
              aria-label={`${shortLabel(s.id, sex)}: риск ${noData ? 'нет данных' : `${Math.round(s.afterPercent)}%`}`}
              data-organ-button={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 48,
                padding: '10px 12px',
                borderRadius: 12,
                cursor: 'pointer',
                textAlign: 'left',
                background: active
                  ? noData
                    ? 'var(--surface-2, #181d26)'
                    : `${riskColor(s.afterPercent)}22`
                  : 'var(--surface-2, #181d26)',
                border: `1px solid ${active ? color : 'var(--border-subtle, rgba(255,255,255,0.10))'}`,
                color: 'var(--text, #f8fafc)',
              }}
            >
              <span style={{ fontSize: 18, flexShrink: 0 }}>{s.icon}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 800, lineHeight: 1.25 }}>
                {shortLabel(s.id, sex)}
              </span>
              <span style={{ fontSize: 14, fontWeight: 900, color, flexShrink: 0 }}>
                {noData ? '—' : `${Math.round(s.afterPercent)}%`}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Панель выбранного органа / всех органов / сводка ── */}
      {selection === 'all' ? (
        <div
          data-risk3d-panel="all"
          style={{
            marginTop: 10,
            padding: 12,
            borderRadius: 14,
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>
            🌐 Все органы — риск по системам
          </div>
          {noData && (
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.45 }}>
              Курс не смоделирован — вместо процентов «—», а не ложный ноль.
            </div>
          )}
          {summaries.map((s) => {
            const color = noData ? 'var(--text, #f8fafc)' : riskColor(s.afterPercent);
            return (
              <button
                key={s.id}
                onClick={() => selectSystem(s.id as RiskSystemId)}
                data-organ-row={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  width: '100%',
                  minHeight: 46,
                  padding: '8px 8px',
                  marginBottom: 6,
                  borderRadius: 10,
                  cursor: 'pointer',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 18 }}>{s.icon}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 800 }}>{s.name}</span>
                  <span
                    style={{
                      display: 'block',
                      marginTop: 4,
                      height: 5,
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.08)',
                      overflow: 'hidden',
                    }}
                  >
                    <span
                      style={{
                        display: 'block',
                        height: '100%',
                        width: `${noData ? 0 : Math.min(100, s.afterPercent)}%`,
                        background: color,
                        borderRadius: 999,
                      }}
                    />
                  </span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 900, color, minWidth: 48, textAlign: 'right' }}>
                  {noData ? '—' : `${Math.round(s.afterPercent)}%`}
                </span>
              </button>
            );
          })}
        </div>
      ) : selectedOrgan ? (
        <div
          data-risk3d-panel={selectedOrgan.id}
          style={{
            marginTop: 10,
            padding: 12,
            borderRadius: 14,
            background: 'var(--surface-1, #12161d)',
            border: `1px solid ${noData ? 'var(--border-subtle, rgba(255,255,255,0.10))' : `${riskColor(selectedOrgan.afterPercent)}55`}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 20 }}>{selectedOrgan.icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}>
                {shortLabel(selectedOrgan.id, sex)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.78 }}>{selectedOrgan.name}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  fontSize: 24,
                  fontWeight: 900,
                  color: noData ? 'var(--text, #f8fafc)' : riskColor(selectedOrgan.afterPercent),
                  lineHeight: 1,
                }}
              >
                {noData ? '—' : `${Math.round(selectedOrgan.afterPercent)}%`}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                {noData ? 'нет данных' : riskLabel(selectedOrgan.afterPercent)}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {[
              `raw ${noData ? '—' : `${Math.round(selectedOrgan.rawPercent)}%`}`,
              noData ? 'K_protect —' : `K_protect ${selectedOrgan.k_protect}%`,
              noData ? 'верификация —' : `верификация ${Math.round((selectedOrgan.verification ?? 0) * 100)}%`,
              `${selectedOrgan.mechanisms.length} мех.`,
            ].map((chip) => (
              <span
                key={chip}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--text, #f8fafc)',
                  padding: '4px 9px',
                  borderRadius: 999,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.05))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                {chip}
              </span>
            ))}
          </div>
          {selectedOrgan.floors && selectedOrgan.floors.length > 0 && (
            <div
              style={{
                marginBottom: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.24)',
              }}
            >
              {selectedOrgan.floors.map((f, i) => (
                <div key={i} style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  ⚓ {f.label}
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'grid', gap: 6 }}>
            {noData && (
              <div
                style={{
                  marginBottom: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--text, #f8fafc)',
                  lineHeight: 1.45,
                }}
              >
                Курс не смоделирован — значения механизмов не являются оценкой риска.
              </div>
            )}
            {selectedOrgan.mechanisms.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: m.k_used > 0 ? 'rgba(0,230,138,0.06)' : 'var(--surface-subtle, rgba(255,255,255,0.04))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.07))',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.35 }}>
                    {m.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.8, marginTop: 2 }}>
                    {noData
                      ? 'нет данных'
                      : `w=${m.weight} · m=${m.m_i} · E=${m.E_i.toFixed(2)}${m.k_used > 0 ? ` · защита ${m.k_used}% (Q=${m.q_label})` : ''}`}
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>
                  {noData ? '—' : `${m.rawPercent}% → ${m.afterPercent}%`}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          data-risk3d-panel="hint"
          style={{
            marginTop: 10,
            padding: 12,
            borderRadius: 14,
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
            Интегральный риск:{' '}
            <span style={{ color: noData ? 'var(--text, #f8fafc)' : riskColor(tzResult.overallAfter) }}>
              {noData ? '—' : `${Math.round(tzResult.overallAfter)}%`}
            </span>{' '}
            <span style={{ fontWeight: 600, opacity: 0.8 }}>
              (без поддержки {noData ? '—' : `${Math.round(tzResult.overallRaw)}%`}
              {noData ? '' : ` · ${riskLabel(tzResult.overallAfter)}`})
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
            Нажмите орган на 3D-модели или кнопку выше — покажем его риск по механизмам. Кнопка «Все органы» — сводка по
            всем 6 системам. Цвет органа = уровень риска системы.
          </div>
          {hoveredSystem && (
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
              Наведено: {organMap[hoveredSystem]?.name || hoveredSystem}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          fontSize: 11,
          color: 'var(--text, #f8fafc)',
          opacity: 0.72,
          textAlign: 'center',
          marginTop: 10,
          lineHeight: 1.45,
        }}
      >
        {ORGAN_PACK_ATTRIBUTION}
      </div>
    </div>
  );
};

export default TZRisk3DModel;
