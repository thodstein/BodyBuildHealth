/**
 * StudioTriggerPoints3D.tsx — 3D-атлас myPhysione (JT W8b): 8 регионов × 7 слоёв = 56 GLB,
 * 2 883 структуры (каталог `src/data/msk3d/catalog.json`).
 *
 * - выбор региона и слоя (bone/connective/muscle/artery/vein/nerve/attach);
 * - клик по структуре → название, Latin, тип (raycast по именам узлов = ключи каталога);
 * - подсветка по нашей мышце (`highlightSlug` — сопоставление по имени структуры; без
 *   выдуманных координат ТТ);
 * - «взрыв-вид» (exploded), поворот модели, воспроизведение? — сцену можно вращать мышью/пальцем;
 * - «Проверь себя»: вопрос «где структура X?» → выбор из 4 вариантов с разбором;
 * - без WebGL — честный fallback текстом (список файлов региона и структур слоя);
 * - dispose геометрий/материалов/текстур/рендерера, DPR ≤ 1.75, IntersectionObserver,
 *   prefers-reduced-motion (без автоанимации), атрибуция источника.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WebGLRenderer } from 'three';
import { useTpI18n } from './trigger-points-i18n';
import {
  TP_3D_MARKERS_NOTE_EN,
  TP_3D_MARKERS_NOTE_RU,
  canShowTriggerPointMarkers,
} from '../../../engines/studios/trigger-point-3d-markers';

export interface Msk3dFile {
  uri: string;
  layer: string;
  n: number;
  tris: number;
  path: string;
}

export interface Msk3dRegion {
  id: string;
  label: string;
  view?: { c?: number[]; r?: number };
  files: Msk3dFile[];
}

export interface Msk3dStructure {
  label: string;
  la?: string;
  type: string;
}

export interface Msk3dCatalog {
  source: string;
  base: string;
  version: number;
  attribution: string;
  licenseUrl: string;
  notes: string;
  regions: Msk3dRegion[];
  structures: Record<string, Msk3dStructure>;
}

export interface StudioTriggerPoints3DProps {
  /** Наша мышца (slug) для подсветки подходящих структур в загруженном слое. */
  highlightSlug?: string | null;
  onClose?: () => void;
}

const LAYER_RU: Record<string, string> = {
  muscle: 'Мышцы',
  connective: 'Связки и фасции',
  bone: 'Кости',
  artery: 'Артерии',
  vein: 'Вены',
  nerve: 'Нервы',
  attach: 'Прикрепления',
};

const LAYER_EN: Record<string, string> = {
  muscle: 'Muscles',
  connective: 'Connective tissue',
  bone: 'Bones',
  artery: 'Arteries',
  vein: 'Veins',
  nerve: 'Nerves',
  attach: 'Attachments',
};

const LAYERS = ['muscle', 'connective', 'bone', 'artery', 'vein', 'nerve', 'attach'];

const REGION_RU: Record<string, string> = {
  'head-neck': 'Голова и шея',
  shoulder: 'Плечо',
  'elbow-forearm': 'Локоть и предплечье',
  'wrist-hand': 'Кисть и запястье',
  'spine-trunk': 'Позвоночник и туловище',
  'hip-pelvis': 'Таз и бедро',
  knee: 'Колено',
  'ankle-foot': 'Стопа и голеностоп',
};

const MAX_DPR = 1.75;

/** Типы структур, относящиеся к слою (для quiz/fallback-списка). */
function structureTypesForLayer(layer: string): string[] {
  switch (layer) {
    case 'muscle':
      return ['muscle'];
    case 'bone':
      return ['bone', 'cartilage'];
    case 'connective':
      return ['ligament'];
    case 'artery':
      return ['artery', 'heart'];
    case 'vein':
      return ['vein'];
    case 'nerve':
      return ['nerve'];
    case 'attach':
      return ['origin', 'insertion'];
    default:
      return [];
  }
}

function slugTokens(slug: string): string[] {
  return slug
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4);
}

/** Ключ структуры соответствует мышце (по токенам slug в имени структуры). */
export function structureMatchesMuscle(structureKey: string, slug: string): boolean {
  const tokens = slugTokens(slug);
  if (!tokens.length) return false;
  const key = structureKey.toLowerCase();
  return tokens.every((t) => key.includes(t));
}

/** Выбор региона для нашей мышцы по её областям (приблизительно, без выдуманных координат). */
export function regionForMuscleRegions(regionIds: string[]): string {
  const has = (r: string) => regionIds.includes(r);
  if (has('head') || has('neck')) return 'head-neck';
  if (has('shoulder')) return 'shoulder';
  if (has('upper_arm')) return 'shoulder';
  if (has('forearm') || has('hand')) return 'elbow-forearm';
  if (has('chest') || has('upper_back') || has('mid_back') || has('abdomen')) return 'spine-trunk';
  if (has('lower_back') || has('hip')) return 'hip-pelvis';
  if (has('thigh')) return 'hip-pelvis';
  if (has('knee')) return 'knee';
  return 'ankle-foot';
}

function readCssColor(name: string, fallback: number): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) return parseInt(raw.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      const out = parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
      return out;
    }
  } catch {
    /* нет DOM */
  }
  return fallback;
}

export const StudioTriggerPoints3D: React.FC<StudioTriggerPoints3DProps> = ({ highlightSlug, onClose }) => {
  const { t, locale } = useTpI18n();
  const [catalog, setCatalog] = useState<Msk3dCatalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [regionId, setRegionId] = useState('shoulder');
  const [layer, setLayer] = useState('muscle');
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [status, setStatus] = useState('');
  const [modelBusy, setModelBusy] = useState(false);
  const [explode, setExplode] = useState(0);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [selected, setSelected] = useState<{ key: string; label: string; la?: string; type?: string } | null>(null);
  const [highlightCount, setHighlightCount] = useState<number | null>(null);
  const [quiz, setQuiz] = useState<{
    key: string;
    answer: string;
    options: string[];
    chosen: string | null;
    correctLabel: string;
    correctLa?: string;
  } | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<{
    loadFile: (path: string) => Promise<void>;
    setExplode: (v: number) => void;
    setRotate: (deg: number) => void;
    highlight: (slug: string | null) => number;
    dispose: () => void;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    import('../../../data/msk3d/catalog.json')
      .then((m) => {
        if (!alive) return;
        const cat = ((m as { default?: Msk3dCatalog }).default ?? m) as Msk3dCatalog;
        setCatalog(cat);
        const regionIds = new Set(cat.regions.map((r) => r.id));
        if (regionIds.size && !regionIds.has(regionId)) setRegionId(cat.regions[0].id);
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let ok = false;
    try {
      const c = document.createElement('canvas');
      ok = !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      ok = false;
    }
    setWebgl(ok);
  }, []);

  // Если открыто из досье мышцы — выбираем ближайший регион (по областям мышцы).
  const highlightSlugRef = useRef<string | null>(highlightSlug || null);
  highlightSlugRef.current = highlightSlug || null;

  const region = useMemo(
    () => catalog?.regions.find((r) => r.id === regionId) || catalog?.regions[0],
    [catalog, regionId],
  );
  const file = useMemo(() => region?.files.find((f) => f.layer === layer) || region?.files[0], [region, layer]);

  const layerStructures = useMemo(() => {
    if (!catalog) return [] as Array<{ key: string; label: string; la?: string; type: string }>;
    const types = new Set(structureTypesForLayer(layer));
    return Object.keys(catalog.structures)
      .filter((k) => types.has(catalog.structures[k].type))
      .map((k) => ({ key: k, ...catalog.structures[k] }));
  }, [catalog, layer]);

  // ── Three.js сцена (создаётся один раз при webgl=true и каталоге) ────────
  useEffect(() => {
    if (webgl !== true || !catalog || !hostRef.current) return;
    let disposed = false;
    let raf = 0;
    let renderer: WebGLRenderer | null = null;
    const cleanups: Array<() => void> = [];
    const host = hostRef.current;
    const wrap = wrapRef.current;

    (async () => {
      try {
        const THREE = await import('three');
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        if (disposed || !host) return;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
        const wr = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
        renderer = wr;
        wr.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
        wr.setSize(320, 360);
        wr.domElement.className = 'tp-3d-canvas';
        host.innerHTML = '';
        host.appendChild(wr.domElement);

        scene.add(new THREE.AmbientLight(0xffffff, 1.2));
        const dir = new THREE.DirectionalLight(0xffffff, 1.6);
        dir.position.set(2, 3, 4);
        scene.add(dir);
        const dir2 = new THREE.DirectionalLight(0xffffff, 0.6);
        dir2.position.set(-3, -2, -2);
        scene.add(dir2);

        const root = new THREE.Group();
        scene.add(root);

        const highlightColor = readCssColor('--ts-signal', 0x44c47a);
        let currentModel: {
          scene: { traverse: (fn: (o: unknown) => void) => void };
          dispose?: () => void;
        } | null = null;
        interface MeshRec {
          obj: {
            name: string;
            position: { copy: (v: unknown) => void; addScaledVector: (v: unknown, k: number) => void };
            material: unknown;
            geometry?: { dispose: () => void };
            parent?: unknown;
          };
          base: unknown;
          dir: unknown;
          highlightable: boolean;
        }
        let meshes: MeshRec[] = [];
        let center = new THREE.Vector3();
        let highlightSlugActive: string | null = null;
        let explodeVal = 0;

        const fitCamera = () => {
          const box = new THREE.Box3().setFromObject(root);
          if (box.isEmpty()) return;
          const size = box.getSize(new THREE.Vector3());
          center = box.getCenter(new THREE.Vector3());
          const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;
          const fov = (camera.fov * Math.PI) / 180;
          const dist = (radius / Math.sin(fov / 2)) * 1.25;
          camera.position.set(center.x, center.y + radius * 0.1, center.z + dist);
          camera.near = Math.max(0.001, dist / 100);
          camera.far = dist * 20;
          camera.updateProjectionMatrix();
          camera.lookAt(center);
          // направление «взрыва» для каждой меш-части: от центра модели
          for (const rec of meshes) {
            const wp = new THREE.Vector3();
            const pos = rec.base as { x: number; y: number; z: number };
            wp.set(pos.x, pos.y, pos.z).sub(center);
            if (wp.lengthSq() < 1e-8) wp.set(0, 0.001, 0);
            rec.dir = wp.normalize();
          }
        };

        // Рендер по требованию (без постоянного rAF-цикла): экономим CPU/батарею.
        let rafPending = false;
        let lastRenderAt = 0;
        let renderQueuedAt = 0;
        const renderNow = () => {
          if (disposed || !renderer) return;
          renderer.render(scene, camera);
          lastRenderAt = Date.now();
        };
        const requestRender = () => {
          if (disposed || !renderer) return;
          const now = Date.now();
          if (rafPending) return;
          // троттлинг до ~33 мс (≈30 fps) при частых событиях
          if (now - renderQueuedAt < 33) {
            rafPending = true;
            raf = window.setTimeout(() => {
              rafPending = false;
              renderQueuedAt = Date.now();
              if (visible) renderNow();
            }, 33) as unknown as number;
            return;
          }
          renderQueuedAt = now;
          rafPending = true;
          raf = requestAnimationFrame(() => {
            rafPending = false;
            if (visible) renderNow();
          });
        };
        const stopRender = () => {
          if (raf) {
            try {
              cancelAnimationFrame(raf);
              clearTimeout(raf as unknown as number);
            } catch {
              /* ignore */
            }
          }
          rafPending = false;
        };
        void lastRenderAt;

        const applyExplode = (val: number) => {
          explodeVal = val;
          for (const rec of meshes) {
            rec.obj.position.copy(rec.base);
            if (val > 0) rec.obj.position.addScaledVector(rec.dir, val * 0.35);
          }
          requestRender();
        };

        const applyHighlight = (slug: string | null): number => {
          highlightSlugActive = slug;
          let count = 0;
          for (const rec of meshes) {
            if (!rec.highlightable) continue;
            const m = rec.obj.material as
              | {
                  emissive?: { setHex: (h: number) => void };
                  emissiveIntensity?: number;
                  color?: { setHex: (h: number) => void };
                }
              | undefined;
            if (!m || !m.emissive) continue;
            if (slug && structureMatchesMuscle(rec.obj.name, slug)) {
              m.emissive.setHex(highlightColor);
              if ('emissiveIntensity' in m) m.emissiveIntensity = 0.6;
              count += 1;
            } else {
              m.emissive.setHex(0x000000);
              if ('emissiveIntensity' in m) m.emissiveIntensity = 0;
            }
          }
          requestRender();
          return count;
        };

        const loader = new GLTFLoader();
        const loadFile = async (path: string) => {
          setModelBusy(true);
          try {
            const gltf: { scene: { traverse: (fn: (o: unknown) => void) => void } } = await new Promise(
              (resolve, reject) => {
                loader.load(path, resolve, undefined, (err: unknown) => reject(err));
              },
            );
            if (disposed) return;
            // Удаляем старую модель и освобождаем ресурсы
            root.traverse((o: unknown) => {
              const mesh = o as { geometry?: { dispose: () => void }; material?: unknown };
              if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
              const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
              for (const mt of mats) {
                const m2 = mt as { map?: { dispose: () => void }; dispose?: () => void };
                if (m2.map && typeof m2.map.dispose === 'function') m2.map.dispose();
                if (typeof m2.dispose === 'function') m2.dispose();
              }
            });
            root.clear();
            currentModel = gltf;
            meshes = [];
            gltf.scene.traverse((o: unknown) => {
              const obj = o as {
                isMesh?: boolean;
                name?: string;
                position?: { x: number; y: number; z: number };
                material?: unknown;
              };
              if (!obj.isMesh || !obj.name) return;
              const mat = obj.material as { emissive?: unknown } | undefined;
              const rec: MeshRec = {
                obj: obj as unknown as MeshRec['obj'],
                base: { x: obj.position?.x || 0, y: obj.position?.y || 0, z: obj.position?.z || 0 },
                dir: new THREE.Vector3(),
                highlightable: !!(mat && mat.emissive),
              };
              meshes.push(rec);
            });
            root.add(gltf.scene as never);
            fitCamera();
            applyExplode(explodeVal);
            const count = applyHighlight(highlightSlugActive);
            setHighlightCount(highlightSlugRef.current ? count : null);
            setStatus(`${meshes.length} ${t('структур загружено', 'structures loaded')}`);
          } catch (e) {
            if (!disposed) {
              setStatus('');
              setLoadError(
                t('Не удалось загрузить GLB: ', 'Could not load GLB: ') + (e instanceof Error ? e.message : String(e)),
              );
            }
          } finally {
            if (!disposed) setModelBusy(false);
          }
        };

        // Вращение мышью/пальцем
        const el = renderer.domElement;
        let dragging = false;
        let lastX = 0;
        let lastY = 0;
        let moved = 0;
        const onDown = (e: PointerEvent) => {
          dragging = true;
          moved = 0;
          lastX = e.clientX;
          lastY = e.clientY;
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        };
        const onMove = (e: PointerEvent) => {
          if (!dragging) return;
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          moved += Math.abs(dx) + Math.abs(dy);
          root.rotation.y += dx * 0.01;
          root.rotation.x = Math.max(-0.9, Math.min(0.9, root.rotation.x + dy * 0.01));
          setRotateDeg(Math.round((root.rotation.y * 180) / Math.PI) % 360);
          requestRender();
        };
        const onUp = (e: PointerEvent) => {
          if (!dragging) return;
          dragging = false;
          if (moved < 6) {
            // клик: raycast по структурам
            const rect = el.getBoundingClientRect();
            const ndc = new THREE.Vector2(
              ((e.clientX - rect.left) / rect.width) * 2 - 1,
              -((e.clientY - rect.top) / rect.height) * 2 + 1,
            );
            const ray = new THREE.Raycaster();
            ray.setFromCamera(ndc, camera);
            const hits = ray.intersectObjects(root.children, true) as Array<{
              object: { name?: string; parent?: { name?: string } };
            }>;
            const hit = hits.find((h) => h.object && (h.object.name || h.object.parent?.name));
            const key = hit ? hit.object.name || hit.object.parent?.name || '' : '';
            const st = key && catalog.structures[key] ? catalog.structures[key] : null;
            if (key && st) setSelected({ key, label: st.label, la: st.la, type: st.type });
            else if (key) setSelected({ key, label: key, type: undefined });
            else setSelected(null);
          }
        };
        const onCancel = () => {
          dragging = false;
        };
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onCancel);
        cleanups.push(() => {
          el.removeEventListener('pointerdown', onDown);
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp);
          el.removeEventListener('pointercancel', onCancel);
        });

        // Размер и видимость
        const resize = () => {
          if (!renderer || !host) return;
          const w = Math.max(200, host.clientWidth || 320);
          const h = Math.max(220, host.clientHeight || 360);
          renderer.setSize(w, h);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          requestRender();
        };
        let ro: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(resize);
          ro.observe(host);
          cleanups.push(() => ro?.disconnect());
        }
        resize();

        let visible = true;
        let io: IntersectionObserver | null = null;
        if (typeof IntersectionObserver !== 'undefined' && wrap) {
          io = new IntersectionObserver(
            (entries) => {
              const was = visible;
              visible = entries.some((x) => x.isIntersecting);
              if (visible && !was) requestRender();
            },
            { threshold: 0.05 },
          );
          io.observe(wrap);
          cleanups.push(() => io?.disconnect());
        }
        requestRender();

        apiRef.current = {
          loadFile,
          setExplode: applyExplode,
          setRotate: (deg: number) => {
            root.rotation.y = (deg * Math.PI) / 180;
            requestRender();
          },
          highlight: (slug: string | null) => {
            const count = applyHighlight(slug);
            setHighlightCount(slug ? count : null);
            return count;
          },
          dispose: () => {
            disposed = true;
            stopRender();
            for (const c of cleanups) c();
            root.traverse((o: unknown) => {
              const mesh = o as { geometry?: { dispose: () => void }; material?: unknown };
              if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
              const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
              for (const mt of mats) {
                const m2 = mt as { map?: { dispose: () => void }; dispose?: () => void };
                if (m2.map && typeof m2.map.dispose === 'function') m2.map.dispose();
                if (typeof m2.dispose === 'function') m2.dispose();
              }
            });
            renderer?.dispose();
            if (host) host.innerHTML = '';
            currentModel = null;
            apiRef.current = null;
          },
        };
      } catch (e) {
        if (!disposed) {
          setWebgl(false);
          setLoadError(e instanceof Error ? e.message : String(e));
        }
      }
    })();

    return () => {
      disposed = true;
      if (apiRef.current) apiRef.current.dispose();
      else {
        if (raf) cancelAnimationFrame(raf);
        for (const c of cleanups) c();
        try {
          renderer?.dispose();
        } catch {
          /* ignore */
        }
        if (host) host.innerHTML = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webgl, catalog]);

  // Загрузка файла при смене региона/слоя
  useEffect(() => {
    if (webgl !== true || !file || !apiRef.current) return;
    let alive = true;
    setSelected(null);
    setLoadError(null);
    setStatus(t('Загрузка модели…', 'Loading model…'));
    apiRef.current.loadFile(file.path).then(() => {
      if (!alive) return;
      apiRef.current?.setExplode(explode);
      apiRef.current?.setRotate(rotateDeg);
      apiRef.current?.highlight(highlightSlugRef.current);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.path, webgl, catalog]);

  // Подсветка при смене highlightSlug
  useEffect(() => {
    if (webgl !== true || !apiRef.current) return;
    apiRef.current.highlight(highlightSlug || null);
  }, [highlightSlug, webgl]);

  const onExplode = useCallback((v: number) => {
    setExplode(v);
    apiRef.current?.setExplode(v / 100);
  }, []);

  const onRotate = useCallback((deg: number) => {
    setRotateDeg(deg);
    apiRef.current?.setRotate(deg);
  }, []);

  const startQuiz = () => {
    if (!layerStructures.length) return;
    // детерминированный подбор: следующий вопрос по порядку списка (без random)
    const n = layerStructures.length;
    const seed = quiz ? (layerStructures.findIndex((s) => s.key === quiz.key) + 1) % n : 0;
    const target = layerStructures[seed];
    const opts = new Set<string>([target.label]);
    let k = 1;
    while (opts.size < 4 && k <= n) {
      opts.add(layerStructures[(seed + k) % n].label);
      k += 1;
    }
    const options = [...opts];
    // детерминированное перемешивание (без random): реверс при нечётном seed
    if (seed % 2 === 1) options.reverse();
    setQuiz({
      key: target.key,
      answer: target.label,
      options,
      chosen: null,
      correctLabel: target.label,
      correctLa: target.la,
    });
  };

  const pickQuizOption = (opt: string) => {
    if (!quiz || quiz.chosen) return;
    setQuiz({ ...quiz, chosen: opt });
  };

  const layerLabel = (l: string) => (locale === 'en' ? LAYER_EN[l] || l : LAYER_RU[l] || l);
  const regionLabel = (r: Msk3dRegion) => (locale === 'en' ? r.label : REGION_RU[r.id] || r.label);

  if (loadError && !catalog) {
    return (
      <div className="tp-3d tp-3d-fallback" data-tp-3d="error">
        <p className="tp-3d-note">
          {t('Не удалось загрузить каталог 3D-атласа: ', 'Could not load the 3D atlas catalog: ')}
          {loadError}
        </p>
      </div>
    );
  }
  if (!catalog) {
    return (
      <div className="tp-3d" data-tp-3d="loading">
        <p className="tp-3d-note">{t('Загрузка 3D-атласа…', 'Loading 3D atlas…')}</p>
      </div>
    );
  }

  const layerFallbackList = layerStructures.slice(0, 60);

  return (
    <div className="tp-3d" data-tp-3d="viewer" ref={wrapRef}>
      <div className="tp-3d-head">
        <p className="tp-3d-title">{t('3D-атлас myPhysione', 'myPhysione 3D atlas')}</p>
        {onClose ? (
          <button type="button" className="tp-linkbtn" onClick={onClose}>
            {t('Закрыть 3D', 'Close 3D')}
          </button>
        ) : null}
      </div>
      <p className="tp-3d-note">
        {t(
          '8 регионов × 7 слоёв; клик по структуре — название и Latin; подсветка — по вашей мышце (сопоставление по имени, без выдуманных координат).',
          '8 regions × 7 layers; click a structure for its name and Latin; highlighting follows your muscle (name matching, no invented coordinates).',
        )}
      </p>
      {!canShowTriggerPointMarkers() ? (
        <p className="tp-3d-note" data-tp-3d-markers="off">
          {t(TP_3D_MARKERS_NOTE_RU, TP_3D_MARKERS_NOTE_EN)}
        </p>
      ) : null}

      <div className="tp-chiprow" role="group" aria-label={t('Регион 3D-атласа', '3D atlas region')}>
        {catalog.regions.map((r) => (
          <button
            key={r.id}
            type="button"
            className="tp-chip"
            data-tp-3d-region={r.id}
            aria-pressed={region?.id === r.id}
            onClick={() => setRegionId(r.id)}
          >
            {regionLabel(r)}
          </button>
        ))}
      </div>
      <div className="tp-chiprow" role="group" aria-label={t('Слой 3D-атласа', '3D atlas layer')}>
        {LAYERS.map((l) => (
          <button
            key={l}
            type="button"
            className="tp-chip"
            data-tp-3d-layer={l}
            aria-pressed={layer === l}
            onClick={() => setLayer(l)}
          >
            {layerLabel(l)}
          </button>
        ))}
      </div>

      {webgl === false ? (
        <div className="tp-3d-fallback" data-tp-3d="fallback">
          <p className="tp-3d-note">
            {t(
              '3D-просмотр недоступен: WebGL выключен в этой среде. Ниже — файлы региона и структуры выбранного слоя списком.',
              '3D view unavailable: WebGL is disabled in this environment. Below are the region files and the selected layer structures as a list.',
            )}
          </p>
          <p className="tp-3d-note">
            {regionLabel(region as Msk3dRegion)}: {(region?.files || []).map((f) => `${f.uri} (${f.n})`).join(', ')}
          </p>
          <ul className="tp-3d-list">
            {layerFallbackList.map((s) => (
              <li key={s.key}>
                <b>{s.label}</b>
                {s.la ? ` — ${s.la}` : ''}
              </li>
            ))}
          </ul>
          {layerStructures.length > layerFallbackList.length ? (
            <p className="tp-3d-note">
              {t(
                `…и ещё ${layerStructures.length - layerFallbackList.length}`,
                `…and ${layerStructures.length - layerFallbackList.length} more`,
              )}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <div className="tp-3d-stage">
            <div
              className="tp-3d-host"
              ref={hostRef}
              role="img"
              aria-label={t('3D-модель региона', '3D model of the region')}
            />
          </div>
          <div className="tp-3d-controls">
            <label className="tp-3d-ctl">
              <span>{t('Взрыв-вид', 'Explode')}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={explode}
                onChange={(e) => onExplode(Number(e.target.value))}
                aria-label={t('Взрыв-вид', 'Explode view')}
              />
            </label>
            <label className="tp-3d-ctl">
              <span>{t('Поворот', 'Rotate')}</span>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={((rotateDeg % 360) + 360) % 360}
                onChange={(e) => onRotate(Number(e.target.value))}
                aria-label={t('Поворот модели', 'Model rotation')}
              />
            </label>
          </div>
          <p className="tp-3d-status" role="status" aria-live="polite">
            {modelBusy ? t('Загрузка модели…', 'Loading model…') : status}
            {highlightSlug && highlightCount != null
              ? ` · ${t('подсвечено структур', 'highlighted structures')}: ${highlightCount}`
              : ''}
          </p>
          {loadError ? (
            <p className="tp-3d-error" role="alert">
              {loadError}
            </p>
          ) : null}

          {selected ? (
            <div className="tp-3d-selected" role="status" data-tp-3d-selected={selected.key}>
              <strong>{selected.label}</strong>
              {selected.la ? <span className="tp-dim"> — {selected.la}</span> : null}
              {selected.type ? <span className="tp-tag">{selected.type}</span> : null}
              <button type="button" className="tp-linkbtn" onClick={() => setSelected(null)}>
                {t('Скрыть', 'Hide')}
              </button>
            </div>
          ) : (
            <p className="tp-3d-note">
              {t(
                'Кликните по структуре в модели — появится название и Latin.',
                'Click a structure in the model to see its name and Latin.',
              )}
            </p>
          )}

          <div className="tp-3d-quiz">
            <p className="tp-3d-sub">{t('Проверь себя', 'Test yourself')}</p>
            {!quiz ? (
              <button type="button" className="tp-btn" onClick={startQuiz} disabled={layerStructures.length < 4}>
                {t('Новый вопрос', 'New question')}
              </button>
            ) : (
              <div data-tp-3d-quiz="1">
                <p className="tp-3d-q">
                  {t('Где находится структура: ', 'Where is the structure: ')}
                  <b>{quiz.answer}</b>?
                </p>
                <div className="tp-chiprow">
                  {quiz.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className="tp-chip"
                      aria-pressed={quiz.chosen === opt}
                      onClick={() => pickQuizOption(opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {quiz.chosen ? (
                  <p className="tp-3d-note" role="status">
                    {quiz.chosen === quiz.correctLabel
                      ? t('Верно! ', 'Correct! ')
                      : t(
                          `Неверно. Правильный ответ: ${quiz.correctLabel}. `,
                          `Wrong. Correct answer: ${quiz.correctLabel}. `,
                        )}
                    {quiz.correctLa ? `(${quiz.correctLa})` : ''}{' '}
                    <button type="button" className="tp-linkbtn" onClick={startQuiz}>
                      {t('Следующий вопрос', 'Next question')}
                    </button>
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </>
      )}

      <p className="tp-source">
        {t('Атрибуция: ', 'Attribution: ')}
        <a href={catalog.source} target="_blank" rel="noopener noreferrer">
          myPhysione
        </a>{' '}
        — {catalog.attribution}.{' '}
        {t(
          'Пометка источника: preview / license audit pending / no anatomical review; конечности показаны справа.',
          'Source note: preview / license audit pending / no anatomical review; limbs show the right side.',
        )}
      </p>
    </div>
  );
};

export default StudioTriggerPoints3D;
