/**
 * StudioMovement3D.tsx — 3D-скелет по landmarks MediaPipe Pose (JT W10).
 *
 * Three.js (ленивый импорт), линии связей POSE_CONNECTIONS (read-only из CV-ядра) + точки
 * суставов; перемотка по кадрам, воспроизведение, пауза; DPR ≤ 1.75; отрисовка только
 * видимого канваса (IntersectionObserver); `prefers-reduced-motion` — без автозапуска;
 * dispose геометрий/материалов/рендерера; без WebGL — честный fallback текстом.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { POSE_CONNECTIONS } from '../../../engines/cv/video-overlay-renderer';
import type { MovementFrameInput } from '../../../engines/studios/movement-analysis.engine';
import { useTpI18n } from './trigger-points-i18n';

export interface StudioMovement3DProps {
  frames: MovementFrameInput[];
}

const MAX_DPR = 1.75;
const PLAY_STEP_MS = 90;
const FALLBACK_COLOR = 0x8ea0b5;
const FALLBACK_COLOR_2 = 0xd9e2ec;

function readCssColor(name: string, fallback: number): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) return parseInt(raw.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      return parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
    }
  } catch {
    /* нет DOM/стилей */
  }
  return fallback;
}

function toScene(p: { x: number; y: number; z?: number }): [number, number, number] {
  return [(p.x - 0.5) * 2, (0.5 - p.y) * 2, -(p.z || 0) * 2];
}

export const StudioMovement3D: React.FC<StudioMovement3DProps> = ({ frames }) => {
  const { t } = useTpI18n();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frameIdxRef = useRef(0);
  const frameCount = frames.length;

  const reducedMotion = useMemo(() => {
    try {
      return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    setFrameIdx(0);
    frameIdxRef.current = 0;
    setPlaying(false);
  }, [frames]);

  useEffect(() => {
    let ok = false;
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      ok = !!gl;
    } catch {
      ok = false;
    }
    setWebgl(ok);
  }, []);

  useEffect(() => {
    frameIdxRef.current = frameIdx;
  }, [frameIdx]);

  const applyFrameRef = useRef<(idx: number) => void>(() => {});

  const goTo = useCallback(
    (idx: number) => {
      if (frameCount <= 0) return;
      const clamped = Math.max(0, Math.min(frameCount - 1, Math.round(idx)));
      setFrameIdx(clamped);
      frameIdxRef.current = clamped;
      applyFrameRef.current(clamped);
    },
    [frameCount],
  );

  useEffect(() => {
    if (webgl !== true || frameCount === 0) return;
    let disposed = false;
    let renderer: WebGLRenderer | null = null;
    const sceneRef: { current: Scene | null } = { current: null };
    const cameraRef: { current: Camera | null } = { current: null };
    let visible = true;
    const renderNow = () => {
      if (!disposed && renderer && visible && sceneRef.current && cameraRef.current) {
        renderer.render(sceneRef.current, cameraRef.current);
      }
    };
    let geometry: { dispose: () => void } | null = null;
    let pointsGeometry: { dispose: () => void } | null = null;
    let lineMaterial: { dispose: () => void } | null = null;
    let pointsMaterial: { dispose: () => void } | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    const host = canvasHostRef.current;
    const wrap = wrapRef.current;

    (async () => {
      try {
        const THREE = await import('three');
        if (disposed || !host) return;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
        camera.position.set(0, 0.05, 2.6);
        camera.lookAt(0, 0, 0);
        sceneRef.current = scene;
        cameraRef.current = camera;
        const wr = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
        renderer = wr;
        wr.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
        const sizeTo = () => {
          if (!host) return;
          const w = Math.max(160, host.clientWidth || 240);
          const h = Math.max(200, host.clientHeight || 320);
          wr.setSize(w, h);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        sizeTo();
        wr.domElement.className = 'mv-3d-canvas';
        host.innerHTML = '';
        host.appendChild(wr.domElement);
        resizeObserver = new ResizeObserver(() => {
          sizeTo();
          renderNow();
        });
        resizeObserver.observe(host);

        scene.add(new THREE.AmbientLight(0xffffff, 1.1));
        const lineColor = readCssColor('--ts-signal', FALLBACK_COLOR);
        const jointColor = readCssColor('--ts-text', FALLBACK_COLOR_2);

        const linePos = new Float32Array(POSE_CONNECTIONS.length * 2 * 3);
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
        const lineMat = new THREE.LineBasicMaterial({ color: lineColor });
        const lines = new THREE.LineSegments(lineGeo, lineMat);
        scene.add(lines);
        geometry = lineGeo;
        lineMaterial = lineMat;

        const ptPos = new Float32Array(33 * 3);
        const ptGeo = new THREE.BufferGeometry();
        ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
        const ptMat = new THREE.PointsMaterial({ color: jointColor, size: 0.045, sizeAttenuation: true });
        const points = new THREE.Points(ptGeo, ptMat);
        scene.add(points);
        pointsGeometry = ptGeo;
        pointsMaterial = ptMat;

        const apply = (idx: number) => {
          if (disposed) return;
          const frame = frames[idx];
          if (!frame) return;
          const lms = frame.landmarks;
          for (let i = 0; i < 33; i += 1) {
            const p = lms[i];
            if (p) {
              const [x, y, z] = toScene(p);
              ptPos[i * 3] = x;
              ptPos[i * 3 + 1] = y;
              ptPos[i * 3 + 2] = z;
            } else {
              ptPos[i * 3] = 0;
              ptPos[i * 3 + 1] = 0;
              ptPos[i * 3 + 2] = 0;
            }
          }
          ptGeo.attributes.position.needsUpdate = true;
          let o = 0;
          for (const [a, b] of POSE_CONNECTIONS) {
            const pa = lms[a] || { x: 0.5, y: 0.5, z: 0 };
            const pb = lms[b] || { x: 0.5, y: 0.5, z: 0 };
            const [ax, ay, az] = toScene(pa);
            const [bx, by, bz] = toScene(pb);
            linePos[o] = ax;
            linePos[o + 1] = ay;
            linePos[o + 2] = az;
            linePos[o + 3] = bx;
            linePos[o + 4] = by;
            linePos[o + 5] = bz;
            o += 6;
          }
          lineGeo.attributes.position.needsUpdate = true;
          renderNow();
        };
        applyFrameRef.current = apply;
        apply(frameIdxRef.current);

        if (typeof IntersectionObserver !== 'undefined' && wrap) {
          io = new IntersectionObserver(
            (entries) => {
              const was = visible;
              visible = entries.some((e) => e.isIntersecting);
              if (visible && !was) renderNow();
            },
            { threshold: 0.05 },
          );
          io.observe(wrap);
        }
      } catch {
        if (!disposed) setWebgl(false);
      }
    })();

    return () => {
      disposed = true;
      if (resizeObserver) resizeObserver.disconnect();
      if (io) io.disconnect();
      geometry?.dispose();
      pointsGeometry?.dispose();
      lineMaterial?.dispose();
      pointsMaterial?.dispose();
      renderer?.dispose();
      if (host) host.innerHTML = '';
      applyFrameRef.current = () => {};
    };
  }, [webgl, frameCount, frames]);

  // Воспроизведение: интервал двигает кадр; при reduced-motion автозапуска нет (старт только по кнопке).
  useEffect(() => {
    if (!playing) return;
    if (frameCount <= 1) {
      setPlaying(false);
      return;
    }
    const id = window.setInterval(() => {
      setFrameIdx((cur) => {
        const next = (cur + 1) % frameCount;
        frameIdxRef.current = next;
        applyFrameRef.current(next);
        return next;
      });
    }, PLAY_STEP_MS);
    return () => window.clearInterval(id);
  }, [playing, frameCount]);

  if (webgl === false) {
    return (
      <div className="mv-3d-fallback" data-mv-3d="fallback">
        <p className="mv-tip">
          {t(
            '3D-скелет недоступен: WebGL выключен в этой среде. График углов и таблица повторов выше работают без 3D.',
            '3D skeleton unavailable: WebGL is disabled in this environment. The angle chart and rep table above work without 3D.',
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="mv-3d" data-mv-3d="viewer" ref={wrapRef}>
      <p className="mv-chart-title">{t('3D-скелет по кадрам', '3D skeleton by frame')}</p>
      <div className="mv-3d-host" ref={canvasHostRef} aria-label={t('3D-скелет', '3D skeleton')} role="img" />
      <div className="mv-3d-controls">
        <button
          type="button"
          className="tp-chip"
          onClick={() => goTo(frameIdx - 1)}
          aria-label={t('Предыдущий кадр', 'Previous frame')}
        >
          ◀
        </button>
        <button
          type="button"
          className="tp-chip"
          onClick={() => setPlaying((p) => !p)}
          aria-pressed={playing}
          title={
            reducedMotion
              ? t('Уменьшение движения включено: автозапуска нет', 'Reduced motion is on: no autoplay')
              : undefined
          }
        >
          {playing ? t('Пауза', 'Pause') : t('Играть', 'Play')}
        </button>
        <button
          type="button"
          className="tp-chip"
          onClick={() => goTo(frameIdx + 1)}
          aria-label={t('Следующий кадр', 'Next frame')}
        >
          ▶
        </button>
        <input
          className="mv-3d-slider"
          type="range"
          min={0}
          max={Math.max(0, frameCount - 1)}
          step={1}
          value={frameIdx}
          onChange={(e) => {
            setPlaying(false);
            goTo(Number(e.target.value));
          }}
          aria-label={t('Кадр', 'Frame')}
        />
        <span className="mv-3d-count" role="status">
          {t('Кадр', 'Frame')} {frameCount ? frameIdx + 1 : 0} / {frameCount}
        </span>
      </div>
    </div>
  );
};

export default StudioMovement3D;
