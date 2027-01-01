/**
 * HealthOrgan3D.tsx — P1 «3D-организм» студии «Здоровье» (HS-1).
 *
 * Тот же анатомический пак, что у 3D-рисков (`public/organs/risk-anatomy-{male,female}.glb`,
 * CC BY 4.0, open-anatomy-3d), но данные — статусы 8 систем здоровья: цвет органа =
 * статус его системы (`health-3d-map.ts`, 6 статусов → 4 цвета + серый «нет данных»).
 * Three.js/GLTFLoader/MeshoptDecoder/OrbitControls грузятся динамически только при
 * показе сцены; в APK — по кнопке (как в TZ-модели), без WebGL/jsdom — фолбэк.
 * Клик по органу (raycast) или плитке системы выбирает систему; рендер по требованию.
 */
import React, { useEffect, useRef, useState } from 'react';
import { isNativeApp } from '../../../core/app-platform';
import {
  NEUTRAL_ORGAN_COLOR,
  ORGAN_COLORS,
  ORGAN_PACK_ATTRIBUTION,
  ORGAN_PACKS,
  organPackTransform,
  resolveOrganKey,
} from '../../../engines/risk-3d-anatomy';
import { healthSystemForOrgan, organStatusColor } from '../../../engines/studios/health-3d-map';
import type { HealthSystemId, HealthSystemRow } from '../../../engines/studios/health-system-status.engine';

export interface HealthOrgan3DProps {
  systems: HealthSystemRow[];
  sex?: 'male' | 'female';
  selected?: HealthSystemId | null;
  onSelect?: (system: HealthSystemId) => void;
}

const CANVAS_HEIGHT = 320;

function assetUrl(p: string): string {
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

/** Дешёвая проверка WebGL до загрузки three (jsdom/старые WebView → false). */
function probeWebGL(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false;
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    const ok = !!gl;
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      /* ignore */
    }
    return ok;
  } catch {
    return false;
  }
}

export const HealthOrgan3D: React.FC<HealthOrgan3DProps> = ({ systems, sex = 'male', selected, onSelect }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<{
    applyColors: (systems: HealthSystemRow[], selected?: HealthSystemId | null) => void;
    render: () => void;
  } | null>(null);
  const systemsRef = useRef(systems);
  const selectedRef = useRef<HealthSystemId | null | undefined>(selected);
  const onSelectRef = useRef(onSelect);
  systemsRef.current = systems;
  selectedRef.current = selected;
  onSelectRef.current = onSelect;

  const [wants3D, setWants3D] = useState<boolean>(() => {
    try {
      return !isNativeApp();
    } catch {
      return true;
    }
  });
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!wants3D) return;
    const container = containerRef.current;
    if (!container) return;
    if (!probeWebGL()) {
      setFailed(true);
      return;
    }
    let disposed = false;
    let cleanup: (() => void) | null = null;

    void (async () => {
      try {
        const THREE = await import('three');
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
        const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
        if (disposed) return;

        const width = Math.max(240, container.clientWidth || 340);
        const height = CANVAS_HEIGHT;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2));
        renderer.setSize(width, height);
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.touchAction = 'pan-y';
        renderer.domElement.setAttribute('data-health3d', 'canvas');
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
        camera.position.set(0, 0.1, 3.55);
        camera.lookAt(0, 0, 0);

        const hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 1.15);
        scene.add(hemi);
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
        keyLight.position.set(1.6, 2.2, 3);
        scene.add(keyLight);
        const rimLight = new THREE.DirectionalLight(0x8fb3ff, 0.65);
        rimLight.position.set(-2, 0.4, -2.2);
        scene.add(rimLight);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 0, 0);
        controls.enablePan = false;
        controls.enableDamping = false;
        controls.minDistance = 1.4;
        controls.maxDistance = 6.5;
        controls.rotateSpeed = 0.8;

        const render = () => {
          try {
            renderer.render(scene, camera);
          } catch {
            /* контекст потерян */
          }
        };

        type OrganEntry = {
          key: string;
          mat: InstanceType<typeof THREE.MeshStandardMaterial>;
        };
        const organEntries: OrganEntry[] = [];
        const organMeshes: Array<InstanceType<typeof THREE.Mesh>> = [];
        const staleMaterials: Array<{ dispose?: () => void }> = [];

        const bodyMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color('#8b93a7'),
          transparent: true,
          opacity: 0.1,
          depthWrite: false,
          roughness: 0.9,
          metalness: 0,
          side: THREE.DoubleSide,
        });

        const applyColors = (rows: HealthSystemRow[], sel?: HealthSystemId | null) => {
          const bySys: Partial<Record<HealthSystemId, HealthSystemRow['status']>> = {};
          for (const r of rows) bySys[r.id] = r.status;
          for (const e of organEntries) {
            const { color } = organStatusColor(e.key, bySys);
            const sys = healthSystemForOrgan(e.key);
            const isSelected = !!sel && sys === sel;
            if (color) {
              e.mat.color.set(color);
              e.mat.emissive.set(color);
              e.mat.emissiveIntensity = isSelected ? 0.6 : 0.26;
            } else {
              const base = ORGAN_COLORS[e.key] || NEUTRAL_ORGAN_COLOR;
              e.mat.color.set(base);
              e.mat.emissive.set(base);
              e.mat.emissiveIntensity = isSelected ? 0.4 : 0.1;
            }
          }
        };

        apiRef.current = { applyColors, render };

        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const pack = ORGAN_PACKS[sex] || ORGAN_PACKS.male;
        const t = organPackTransform(sex);
        loader.load(
          assetUrl(pack.url),
          (gltf) => {
            if (disposed) {
              gltf.scene.traverse((o) => {
                const mesh = o as InstanceType<typeof THREE.Mesh>;
                if (!mesh.isMesh) return;
                mesh.geometry?.dispose?.();
                const m = mesh.material;
                for (const x of Array.isArray(m) ? m : [m]) x?.dispose?.();
              });
              return;
            }
            const root = gltf.scene;
            root.scale.setScalar(t.scale);
            root.position.set(t.offsetX, t.offsetY, t.offsetZ);
            scene.add(root);
            root.updateMatrixWorld(true);

            root.traverse((obj) => {
              const mesh = obj as InstanceType<typeof THREE.Mesh>;
              if (!mesh.isMesh) return;
              let layer = '';
              let p: InstanceType<typeof THREE.Object3D> | null = mesh;
              while (p) {
                const n = p.name || '';
                if (n === 'skin' || n === 'skeleton' || n === 'muscles' || n === 'organs') {
                  layer = n;
                  break;
                }
                p = p.parent;
              }
              if (layer === 'skin') {
                const old = mesh.material;
                for (const m of Array.isArray(old) ? old : [old]) if (m) staleMaterials.push(m);
                mesh.material = bodyMat;
                mesh.renderOrder = 6;
                return;
              }
              if (layer === 'organs') {
                let key = resolveOrganKey(mesh.name);
                let p2: InstanceType<typeof THREE.Object3D> | null = mesh.parent;
                while (!key && p2) {
                  key = resolveOrganKey(p2.name);
                  p2 = p2.parent;
                }
                if (!key) {
                  mesh.visible = false;
                  return;
                }
                const baseHex = ORGAN_COLORS[key] || NEUTRAL_ORGAN_COLOR;
                const old = mesh.material;
                for (const m of Array.isArray(old) ? old : [old]) if (m) staleMaterials.push(m);
                const mat = new THREE.MeshStandardMaterial({
                  color: new THREE.Color(baseHex),
                  emissive: new THREE.Color(baseHex),
                  emissiveIntensity: 0.1,
                  roughness: 0.5,
                  metalness: 0.02,
                });
                mesh.material = mat;
                mesh.userData.organKey = key;
                mesh.renderOrder = 2;
                organMeshes.push(mesh);
                organEntries.push({ key, mat });
                return;
              }
              mesh.visible = false;
            });

            applyColors(systemsRef.current, selectedRef.current);
            setLoaded(true);
            render();
          },
          undefined,
          () => {
            if (!disposed) setFailed(true);
          },
        );

        const raycaster = new THREE.Raycaster();
        let downX = 0;
        let downY = 0;
        const onPointerDown = (e: PointerEvent) => {
          downX = e.clientX;
          downY = e.clientY;
        };
        const onPointerUp = (e: PointerEvent) => {
          if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
          if (organMeshes.length === 0) return;
          const rect = renderer.domElement.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const ndc = new THREE.Vector2(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          );
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(organMeshes, false);
          if (hits.length === 0) return;
          const key = (hits[0].object.userData as { organKey?: string }).organKey;
          if (!key) return;
          const sys = healthSystemForOrgan(key);
          if (sys) onSelectRef.current?.(sys);
        };
        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointerup', onPointerUp);
        controls.addEventListener('change', render);

        const onResize = () => {
          const w = Math.max(240, container.clientWidth || 340);
          renderer.setSize(w, height);
          camera.aspect = w / height;
          camera.updateProjectionMatrix();
          render();
        };
        window.addEventListener('resize', onResize);

        cleanup = () => {
          window.removeEventListener('resize', onResize);
          controls.removeEventListener('change', render);
          renderer.domElement.removeEventListener('pointerdown', onPointerDown);
          renderer.domElement.removeEventListener('pointerup', onPointerUp);
          try {
            controls.dispose();
          } catch {
            /* ignore */
          }
          scene.traverse((o) => {
            const mesh = o as InstanceType<typeof THREE.Mesh>;
            if (!mesh.isMesh) return;
            mesh.geometry?.dispose?.();
            const m = mesh.material;
            for (const x of Array.isArray(m) ? m : [m]) x?.dispose?.();
          });
          for (const m of staleMaterials) {
            try {
              m.dispose?.();
            } catch {
              /* ignore */
            }
          }
          bodyMat.dispose();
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
          apiRef.current = null;
        };
      } catch {
        if (!disposed) setFailed(true);
      }
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [wants3D, sex]);

  // Перекраска без пересоздания WebGL-сцены.
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.applyColors(systems, selected);
    api.render();
  }, [systems, selected, loaded]);

  const handleLoad3D = () => {
    if (!probeWebGL()) {
      setFailed(true);
      setWants3D(true);
      return;
    }
    setFailed(false);
    setWants3D(true);
  };

  return (
    <div className="health-3d" data-health3d="root">
      {!wants3D ? (
        <div className="health-3d-gate" data-health3d="gate">
          <p className="health-3d-gate-text">
            3D-организм включается по кнопке — чтобы WebView не грузил сцену, пока она не нужна. Статусы систем доступны
            плитками ниже.
          </p>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleLoad3D}>
            Загрузить 3D-организм
          </button>
        </div>
      ) : failed ? (
        <div className="health-3d-fallback" data-health3d="fallback">
          3D-сцена недоступна на этом устройстве — статусы систем показаны плитками ниже.
        </div>
      ) : (
        <div
          ref={containerRef}
          className="health-3d-canvas"
          style={{ height: CANVAS_HEIGHT }}
          role="img"
          aria-label="3D-организм: цвет органа — статус системы по анализам, не диагноз"
        />
      )}
      <p className="health-3d-note">{ORGAN_PACK_ATTRIBUTION}</p>
    </div>
  );
};

export default HealthOrgan3D;
