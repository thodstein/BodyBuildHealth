/**
 * pose-engine.ts — единое ядро MediaPipe PoseLandmarker + биомеханика траектории,
 * углов суставов, калибровки (диск 45 см / рост / ширина плеч) и сегментации повторов.
 *
 * Исправления (Волны 1–2):
 * - локальные ассеты через `mediapipe-assets.ts` (без `HEAD`, с `BASE_URL`, версия 1.0.1);
 * - fallback делегата `GPU` → `CPU` и сброс `landmarkerPromise = null` при ошибке;
 * - единый монотонный аллокатор `nextPoseTimestampMs()` для всех хабов;
 * - семплинг кадров через `video-frame-sampler.ts` с сохранением реального aspect ratio;
 * - поддержка бокового ракурса (выбор более видимой стороны вместо требования всех 6 точек рук);
 * - zero-phase сглаживание (5-pt symmetric moving average), `barXLoopCm = max(x) - min(x)`,
 *   реальная скорость в м/с через калиброванный масштаб, авто-сегментация повторов,
 *   поиск мёртвой точки строго внутри концентрической фазы (15–85% ROM);
 * - покадровый вывод `frames[]` + `reps[]` + мгновенный пересчёт `recomputePoseMetricsFromFrames`.
 */
import type { Lift } from '../lms/weakpoint-pl';
import { phaseForJointAngle, phaseForBenchElbowDeg } from '../pro/lift-diagnostics.engine';
import { resolveMediapipeAssets } from './mediapipe-assets';
import { sampleVideoFrames, waitForVideoMetadata } from './video-frame-sampler';

export interface PoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type LiftPhaseLabel = 'eccentric' | 'bottom' | 'concentric' | 'idle';

export interface AnalyzedVideoFrame {
  t: number;
  landmarks: PoseLandmark[];
  barNorm: { x: number; y: number } | null;
  barPx: { x: number; y: number } | null;
  /** Сглаженная позиция грифа (нормализованная 0..1). */
  barSmooth?: { x: number; y: number } | null;
  kneeDeg: number | null;
  hipDeg: number | null;
  trunkDeg: number | null;
  elbowDeg: number | null;
  ankleDeg: number | null;
  shoulderDeg?: number | null;
  velocityMs: number | null;
  /** Вертикальное ускорение грифа, м/с². */
  accelMs2?: number | null;
  /** Перекос грифа (угол линии запястий к горизонту), °. */
  barTiltDeg?: number | null;
  /** Перекос таза к горизонту (фронтальный ракурс), °. */
  hipTiltDeg?: number | null;
  /** Отношение ширины коленей к ширине голеностопов (< 0.82 = вальгус). */
  kneeValgusRatio?: number | null;
  /** 2D центр масс тела (Winter 2009) в нормализованных координатах 0..1. */
  comNorm?: { x: number; y: number } | null;
  phase: LiftPhaseLabel;
  /** Активная сторона в боковом ракурсе. */
  activeSide?: 'left' | 'right' | 'both';
}

export interface RepSummary {
  repIndex: number;
  startT: number;
  bottomT: number;
  endT: number;
  romCm: number;
  meanConcentricMs: number | null;
  peakConcentricMs: number | null;
  velocityLossPct: number | null;
  stickingT: number | null;
  stickingKneeDeg: number | null;
  stickingElbowDeg: number | null;
  stickingPhase: string | null;
  xLoopCm: number;
  eccentricSec?: number | null;
  pauseSec?: number | null;
  concentricSec?: number | null;
}

export type CalibrationSource = 'plate_45cm' | 'height' | 'shoulder';

export interface AnalyzeVideoOptions {
  shoulderWidthCm?: number;
  /** Калибровка из UI (например, по диску 45 см в координатах `videoSize`). */
  calibrationCmPerPx?: number | null;
  /** Рост атлета, см — антропометрический fallback вместо схлопывающегося в профиль `shoulderW`. */
  athleteHeightCm?: number | null;
  targetFps?: number;
  maxFrames?: number;
  startTime?: number;
  endTime?: number;
  signal?: AbortSignal;
}

export interface PoseMetrics {
  elbowAvgDeg: number | null;
  gripRatio: number | null;
  barVelocity: number | null;
  bridge: boolean | null;
  kneeAvgDeg?: number | null;
  kneeMinDeg?: number | null;
  hipMinDeg?: number | null;
  trunkMaxDeg?: number | null;
  ankleMinDeg?: number | null;
  barXLoopCm?: number | null;
  barXDriftCm?: number | null;
  stickingKneeDeg?: number | null;
  stickingElbowDeg?: number | null;
  stickingPhase?: string | null;
  meanConcentricMs?: number | null;
  velocityLossPct?: number | null;
  romCm?: number | null;
  maxBarTiltDeg?: number | null;
  minKneeValgusRatio?: number | null;
  peakAccelMs2?: number | null;
  frames?: AnalyzedVideoFrame[];
  reps?: RepSummary[];
  videoSize?: { w: number; h: number };
  cmPerPx?: number | null;
  calibrationSource?: CalibrationSource;
}

// ── Единый синглтон PoseLandmarker + монотонный timestamp ──

let landmarkerPromise: Promise<any | null> | null = null;
let lastPoseTsMs = 0;

/**
 * Возвращает строго возрастающую целую метку времени (мс) для общего `PoseLandmarker`.
 * Устраняет ошибку MediaPipe `Input timestamp must be monotonically increasing`
 * между `VideoCaptureCard`, `BbPoseCard` и `ArmPoseVideoCard`.
 */
export function nextPoseTimestampMs(preferredMs?: number): number {
  const now =
    typeof preferredMs === 'number' && Number.isFinite(preferredMs)
      ? Math.round(preferredMs)
      : Math.round(typeof performance !== 'undefined' ? performance.now() : Date.now());
  lastPoseTsMs = Math.max(lastPoseTsMs + 1, now);
  return lastPoseTsMs;
}

/** Сбрасывает кэшированный экземпляр модели (для тестов и ручного перезапуска). */
export function resetPoseLandmarkerForTest(): void {
  landmarkerPromise = null;
  lastPoseTsMs = 0;
}

/**
 * Один экземпляр PoseLandmarker на приложение (модель ~5.5 МБ + WASM).
 * При сбое сбрасывает `landmarkerPromise = null`, чтобы следующая попытка могла повторить загрузку.
 */
export async function getPoseLandmarker(): Promise<any | null> {
  if (landmarkerPromise) return landmarkerPromise;
  const current = (async () => {
    try {
      const vision: any = await import('@mediapipe/tasks-vision');
      const { PoseLandmarker, FilesetResolver } = vision;
      const assets = await resolveMediapipeAssets();
      const fileset = await FilesetResolver.forVisionTasks(assets.wasmPath);
      const baseOpts = {
        runningMode: 'VIDEO' as const,
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        return await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: assets.modelPath, delegate: 'GPU' },
          ...baseOpts,
        });
      } catch {
        return await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: assets.modelPath, delegate: 'CPU' },
          ...baseOpts,
        });
      }
    } catch (e) {
      console.warn('[pose-engine] wasm load failed', e);
      landmarkerPromise = null;
      return null;
    }
  })();
  landmarkerPromise = current;
  return current;
}

// ── Геометрия углов и сглаживание ──

export function jointAngleDeg(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): number {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (mag === 0) return 0;
  const cos = Math.max(-1, Math.min(1, dot / mag));
  return Math.round(((Math.acos(cos) * 180) / Math.PI) * 10) / 10;
}

/** Угол вектора плечо→таз относительно вертикали (0° = строго вертикально). */
export function trunkLeanDeg(
  shoulder: { x: number; y: number },
  hip: { x: number; y: number },
): number {
  const dx = Math.abs(shoulder.x - hip.x);
  const dy = Math.abs(hip.y - shoulder.y);
  if (dx === 0 && dy === 0) return 0;
  return Math.round(((Math.atan2(dx, dy) * 180) / Math.PI) * 10) / 10;
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function visOk(p: PoseLandmark | undefined, thr = 0.28): p is PoseLandmark {
  return Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= thr);
}

function median(vals: number[]): number {
  if (!vals.length) return 0;
  const s = vals.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Симметричное скользящее среднее без фазового сдвига (zero-phase smoothing). */
export function smoothSeriesZeroPhase(values: number[], halfWindow = 2): number[] {
  if (values.length <= 2 || halfWindow <= 0) return values.slice();
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let wSum = 0;
    for (let k = -halfWindow; k <= halfWindow; k++) {
      const idx = Math.max(0, Math.min(values.length - 1, i + k));
      // Треугольные веса — лучше подавляют высокочастотный шум и сохраняют пики.
      const weight = halfWindow + 1 - Math.abs(k);
      sum += values[idx] * weight;
      wSum += weight;
    }
    out[i] = sum / wSum;
  }
  return out;
}

const SIDE_VIEW_LIFTS: Set<string> = new Set([
  'squat',
  'deadlift',
  'sumo',
  'rdl',
  'front_squat',
  'ohp',
  'snatch',
  'clean',
  'jerk',
]);

const KNEE_DOMINANT_LIFTS: Set<string> = new Set([
  'squat',
  'deadlift',
  'sumo',
  'rdl',
  'front_squat',
  'snatch',
  'clean',
  'jerk',
]);

const PULL_FIRST_LIFTS: Set<string> = new Set([
  'deadlift',
  'sumo',
  'snatch',
  'clean',
]);

// ── HSV-уточнение оси грифа по тёмным блинам ──

function rgbToHsv(r: number, g: number, b: number): { s: number; v: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  return { s: max === 0 ? 0 : d / max, v: max };
}

function refinedBarPoint(
  imageData: ImageData,
  anchorX: number,
  anchorY: number,
  w: number,
  h: number,
  spreadPx: number,
): { x: number; y: number } | null {
  const cx = Math.round(anchorX * w);
  const cy = Math.round(anchorY * h);
  const x0 = Math.max(1, cx - spreadPx);
  const x1 = Math.min(w - 2, cx + spreadPx);
  const y0 = Math.max(1, cy - Math.round(spreadPx * 0.6));
  const y1 = Math.min(h - 2, cy + Math.round(spreadPx * 0.6));
  if (x1 - x0 < 8 || y1 - y0 < 6) return null;

  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  let cnt = 0;
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const idx = (y * w + x) * 4;
      const { s, v } = rgbToHsv(imageData.data[idx], imageData.data[idx + 1], imageData.data[idx + 2]);
      // Металл/чёрный диск: низкая яркость + невысокая насыщенность (отбрасываем цветную одежду).
      if (v > 0.03 && v < 0.35 && s < 0.42) {
        const distNorm = Math.hypot((x - cx) / spreadPx, (y - cy) / spreadPx);
        const weight = Math.max(0.1, (0.4 - v) * (1.2 - distNorm * 0.7));
        sumW += weight;
        sumX += x * weight;
        sumY += y * weight;
        cnt++;
      }
    }
  }
  if (cnt < 6 || sumW <= 0) return null;
  const rx = sumX / sumW / w;
  const ry = sumY / sumW / h;
  if (Math.hypot(rx - anchorX, ry - anchorY) > 0.08) return null;
  return { x: rx, y: ry };
}

// ── Извлечение углов и точки грифа из одного кадра ──

function extractFrameGeometry(
  t: number,
  lmks: PoseLandmark[],
  lift: Lift,
  w: number,
  h: number,
  imageData?: ImageData | null,
): { frame: AnalyzedVideoFrame; gripRatio: number | null; shoulderW: number; bridgeVote: boolean | null } {
  const lSh = lmks[11], rSh = lmks[12];
  const lEl = lmks[13], rEl = lmks[14];
  const lWr = lmks[15], rWr = lmks[16];
  const lHip = lmks[23], rHip = lmks[24];
  const lKnee = lmks[25], rKnee = lmks[26];
  const lAnkle = lmks[27], rAnkle = lmks[28];
  const lFoot = lmks[31], rFoot = lmks[32];

  const leftScore = [lSh, lEl, lWr, lHip, lKnee, lAnkle].reduce((s, p) => s + (p?.visibility ?? 0), 0);
  const rightScore = [rSh, rEl, rWr, rHip, rKnee, rAnkle].reduce((s, p) => s + (p?.visibility ?? 0), 0);
  const isSideLift = SIDE_VIEW_LIFTS.has(lift);
  const bothArmsVis = visOk(lSh) && visOk(rSh) && visOk(lEl) && visOk(rEl) && visOk(lWr) && visOk(rWr);
  const activeSide: 'left' | 'right' | 'both' =
    bothArmsVis && !isSideLift ? 'both' : leftScore >= rightScore ? 'left' : 'right';

  const scalePt = (p: PoseLandmark) => ({ x: p.x * w, y: p.y * h });

  // Углы суставов (в пиксельном пространстве, чтобы не было искажения aspect ratio).
  const kneeList: number[] = [];
  if (visOk(lHip) && visOk(lKnee) && visOk(lAnkle)) kneeList.push(jointAngleDeg(scalePt(lHip), scalePt(lKnee), scalePt(lAnkle)));
  if (visOk(rHip) && visOk(rKnee) && visOk(rAnkle)) kneeList.push(jointAngleDeg(scalePt(rHip), scalePt(rKnee), scalePt(rAnkle)));
  const kneeDeg = kneeList.length
    ? Math.round(
        (activeSide === 'left' && visOk(lHip) && visOk(lKnee) && visOk(lAnkle)
          ? jointAngleDeg(scalePt(lHip), scalePt(lKnee), scalePt(lAnkle))
          : activeSide === 'right' && visOk(rHip) && visOk(rKnee) && visOk(rAnkle)
            ? jointAngleDeg(scalePt(rHip), scalePt(rKnee), scalePt(rAnkle))
            : kneeList.reduce((a, b) => a + b, 0) / kneeList.length) * 10,
      ) / 10
    : null;

  const hipList: number[] = [];
  if (visOk(lSh) && visOk(lHip) && visOk(lKnee)) hipList.push(jointAngleDeg(scalePt(lSh), scalePt(lHip), scalePt(lKnee)));
  if (visOk(rSh) && visOk(rHip) && visOk(rKnee)) hipList.push(jointAngleDeg(scalePt(rSh), scalePt(rHip), scalePt(rKnee)));
  const hipDeg = hipList.length
    ? Math.round(
        (activeSide === 'left' && visOk(lSh) && visOk(lHip) && visOk(lKnee)
          ? jointAngleDeg(scalePt(lSh), scalePt(lHip), scalePt(lKnee))
          : activeSide === 'right' && visOk(rSh) && visOk(rHip) && visOk(rKnee)
            ? jointAngleDeg(scalePt(rSh), scalePt(rHip), scalePt(rKnee))
            : hipList.reduce((a, b) => a + b, 0) / hipList.length) * 10,
      ) / 10
    : null;

  let trunkDeg: number | null = null;
  if (activeSide === 'left' && visOk(lSh) && visOk(lHip)) trunkDeg = trunkLeanDeg(scalePt(lSh), scalePt(lHip));
  else if (activeSide === 'right' && visOk(rSh) && visOk(rHip)) trunkDeg = trunkLeanDeg(scalePt(rSh), scalePt(rHip));
  else if (visOk(lSh) && visOk(rSh) && visOk(lHip) && visOk(rHip)) {
    trunkDeg = trunkLeanDeg(
      scalePt({ x: (lSh.x + rSh.x) / 2, y: (lSh.y + rSh.y) / 2 }),
      scalePt({ x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 }),
    );
  }

  const elbowList: number[] = [];
  if (visOk(lSh) && visOk(lEl) && visOk(lWr)) elbowList.push(jointAngleDeg(scalePt(lSh), scalePt(lEl), scalePt(lWr)));
  if (visOk(rSh) && visOk(rEl) && visOk(rWr)) elbowList.push(jointAngleDeg(scalePt(rSh), scalePt(rEl), scalePt(rWr)));
  const rawElbow =
    activeSide === 'left' && visOk(lSh) && visOk(lEl) && visOk(lWr)
      ? jointAngleDeg(scalePt(lSh), scalePt(lEl), scalePt(lWr))
      : activeSide === 'right' && visOk(rSh) && visOk(rEl) && visOk(rWr)
        ? jointAngleDeg(scalePt(rSh), scalePt(rEl), scalePt(rWr))
        : elbowList.length
          ? elbowList.reduce((a, b) => a + b, 0) / elbowList.length
          : null;
  const elbowDeg = rawElbow != null && rawElbow > 10 && rawElbow < 180 ? Math.round(rawElbow * 10) / 10 : null;

  let ankleDeg: number | null = null;
  if (activeSide === 'left' && visOk(lKnee) && visOk(lAnkle) && visOk(lFoot)) {
    ankleDeg = jointAngleDeg(scalePt(lKnee), scalePt(lAnkle), scalePt(lFoot));
  } else if (activeSide === 'right' && visOk(rKnee) && visOk(rAnkle) && visOk(rFoot)) {
    ankleDeg = jointAngleDeg(scalePt(rKnee), scalePt(rAnkle), scalePt(rFoot));
  } else if (visOk(lKnee) && visOk(lAnkle) && visOk(lFoot)) {
    ankleDeg = jointAngleDeg(scalePt(lKnee), scalePt(lAnkle), scalePt(lFoot));
  } else if (visOk(rKnee) && visOk(rAnkle) && visOk(rFoot)) {
    ankleDeg = jointAngleDeg(scalePt(rKnee), scalePt(rAnkle), scalePt(rFoot));
  }

  let shoulderDeg: number | null = null;
  if (activeSide === 'left' && visOk(lHip) && visOk(lSh) && visOk(lEl)) {
    shoulderDeg = jointAngleDeg(scalePt(lHip), scalePt(lSh), scalePt(lEl));
  } else if (activeSide === 'right' && visOk(rHip) && visOk(rSh) && visOk(rEl)) {
    shoulderDeg = jointAngleDeg(scalePt(rHip), scalePt(rSh), scalePt(rEl));
  }

  const shoulderW = visOk(lSh) && visOk(rSh) ? dist(lSh, rSh) : 0;
  const gripRatio =
    bothArmsVis && shoulderW > 0.04 ? Math.round((dist(lWr, rWr) / shoulderW) * 100) / 100 : null;

  // Точка грифа:
  // - присед: на спине (трапеция/плечи) или запястье при боковом ракурсе;
  // - жим/тяга/ТА: запястье (или середина двух видимых запястий).
  let barAnchor: { x: number; y: number } | null = null;
  if (lift === 'squat' || (lift as string) === 'front_squat') {
    const shPt =
      activeSide === 'left' && visOk(lSh)
        ? lSh
        : activeSide === 'right' && visOk(rSh)
          ? rSh
          : visOk(lSh) && visOk(rSh)
            ? { x: (lSh.x + rSh.x) / 2, y: (lSh.y + rSh.y) / 2 }
            : null;
    if (shPt) barAnchor = { x: shPt.x, y: shPt.y };
  }
  if (!barAnchor) {
    if (visOk(lWr) && visOk(rWr)) barAnchor = { x: (lWr.x + rWr.x) / 2, y: (lWr.y + rWr.y) / 2 };
    else if (visOk(lWr)) barAnchor = { x: lWr.x, y: lWr.y };
    else if (visOk(rWr)) barAnchor = { x: rWr.x, y: rWr.y };
    else if (visOk(lSh) && activeSide === 'left') barAnchor = { x: lSh.x, y: lSh.y };
    else if (visOk(rSh) && activeSide === 'right') barAnchor = { x: rSh.x, y: rSh.y };
  }

  let barNorm = barAnchor ? { x: barAnchor.x, y: barAnchor.y } : null;
  if (barAnchor && imageData && !isSideLift) {
    const refined = refinedBarPoint(imageData, barAnchor.x, barAnchor.y, w, h, Math.max(14, Math.round(Math.min(w, h) * 0.04)));
    if (refined) {
      barNorm = {
        x: refined.x * 0.6 + barAnchor.x * 0.4,
        y: refined.y * 0.6 + barAnchor.y * 0.4,
      };
    }
  }
  const barPx = barNorm ? { x: barNorm.x * w, y: barNorm.y * h } : null;

function computeComNorm(lmks: PoseLandmark[]): { x: number; y: number } | null {
  const segMean = (ids: number[]) => {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const id of ids) {
      const p = lmks[id];
      if (visOk(p, 0.25)) {
        sx += p.x;
        sy += p.y;
        n++;
      }
    }
    return n ? { x: sx / n, y: sy / n } : null;
  };
  const parts: Array<{ pt: { x: number; y: number } | null; w: number }> = [
    { pt: segMean([11, 12, 23, 24]), w: 0.58 },
    { pt: segMean([23, 25, 24, 26]), w: 0.2 },
    { pt: segMean([25, 27, 26, 28]), w: 0.1 },
    { pt: segMean([11, 13, 15, 12, 14, 16]), w: 0.12 },
  ];
  let wSum = 0;
  let cx = 0;
  let cy = 0;
  let active = 0;
  for (const part of parts) {
    if (!part.pt) continue;
    cx += part.pt.x * part.w;
    cy += part.pt.y * part.w;
    wSum += part.w;
    active++;
  }
  if (active < 2 || wSum <= 0) return null;
  return { x: cx / wSum, y: cy / wSum };
}

function pairTiltDeg(a: PoseLandmark | undefined, b: PoseLandmark | undefined, w: number, h: number, minDx: number): number | null {
  if (!visOk(a) || !visOk(b) || Math.abs(b.x - a.x) <= minDx) return null;
  const dx = Math.abs(b.x - a.x) * w;
  const dy = (b.y - a.y) * h;
  return Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
}

  const barTiltDeg = pairTiltDeg(lWr, rWr, w, h, 0.08);
  const hipTiltDeg = pairTiltDeg(lHip, rHip, w, h, 0.06);
  const kneeValgusRatio =
    visOk(lKnee) && visOk(rKnee) && visOk(lAnkle) && visOk(rAnkle) && Math.abs(lAnkle.x - rAnkle.x) > 0.05
      ? Math.round((Math.abs(lKnee.x - rKnee.x) / Math.abs(lAnkle.x - rAnkle.x)) * 100) / 100
      : null;
  const comNorm = computeComNorm(lmks);

  let bridgeVote: boolean | null = null;
  if (visOk(lHip) && visOk(rHip) && visOk(lSh) && visOk(rSh)) {
    bridgeVote = (lHip.y + rHip.y) / 2 < (lSh.y + rSh.y) / 2 + 0.05;
  }

  return {
    frame: {
      t,
      landmarks: lmks,
      barNorm,
      barPx,
      kneeDeg,
      hipDeg,
      trunkDeg,
      elbowDeg,
      ankleDeg,
      shoulderDeg,
      velocityMs: null,
      accelMs2: null,
      barTiltDeg,
      hipTiltDeg,
      kneeValgusRatio,
      comNorm,
      phase: 'idle',
      activeSide,
    },
    gripRatio,
    shoulderW,
    bridgeVote,
  };
}

// ── Калибровка масштаба (см/пиксель) ──

export function resolveCalibrationCmPerPx(
  frames: AnalyzedVideoFrame[],
  videoSize: { w: number; h: number },
  opts?: AnalyzeVideoOptions,
): { cmPerPx: number; source: CalibrationSource } {
  if (opts?.calibrationCmPerPx && Number.isFinite(opts.calibrationCmPerPx) && opts.calibrationCmPerPx > 0) {
    return { cmPerPx: opts.calibrationCmPerPx, source: 'plate_45cm' };
  }

  const heightCm = opts?.athleteHeightCm && opts.athleteHeightCm > 100 ? opts.athleteHeightCm : 175;

  // Антропометрическая длина торса (плечо→таз ≈ 0.288 * рост) и ноги (плечо→голеностоп ≈ 0.53 * рост)
  const torsoPxSamples: number[] = [];
  const legStandingSamples: number[] = [];
  const shoulderWPxSamples: number[] = [];
  for (const f of frames) {
    const l = f.landmarks;
    const lSh = l[11], rSh = l[12], lHip = l[23], rHip = l[24], lAnk = l[27], rAnk = l[28];
    if (visOk(lSh) && visOk(rSh)) {
      shoulderWPxSamples.push(Math.hypot((lSh.x - rSh.x) * videoSize.w, (lSh.y - rSh.y) * videoSize.h));
    }
    const sh = f.activeSide === 'right' && visOk(rSh) ? rSh : visOk(lSh) ? lSh : visOk(rSh) ? rSh : null;
    const hp = f.activeSide === 'right' && visOk(rHip) ? rHip : visOk(lHip) ? lHip : visOk(rHip) ? rHip : null;
    const ak = f.activeSide === 'right' && visOk(rAnk) ? rAnk : visOk(lAnk) ? lAnk : visOk(rAnk) ? rAnk : null;
    if (sh && hp && f.trunkDeg != null && f.trunkDeg < 35) {
      torsoPxSamples.push(Math.hypot((sh.x - hp.x) * videoSize.w, (sh.y - hp.y) * videoSize.h));
    }
    if (hp && ak && f.kneeDeg != null && f.kneeDeg > 145) {
      legStandingSamples.push(Math.hypot((hp.x - ak.x) * videoSize.w, (hp.y - ak.y) * videoSize.h));
    }
  }

  const medianShW = median(shoulderWPxSamples);
  const shNorm = medianShW / Math.max(1, videoSize.w);
  // Ширина плеч надёжна ТОЛЬКО в анфас (когда она не схлопывается к 0).
  if (opts?.shoulderWidthCm && opts.shoulderWidthCm > 25 && shNorm >= 0.14) {
    return { cmPerPx: opts.shoulderWidthCm / medianShW, source: 'shoulder' };
  }

  if (legStandingSamples.length >= 2) {
    const legPx = median(legStandingSamples);
    if (legPx > videoSize.h * 0.15) {
      return { cmPerPx: (heightCm * 0.47) / legPx, source: 'height' };
    }
  }
  if (torsoPxSamples.length >= 2) {
    const torsoPx = median(torsoPxSamples);
    if (torsoPx > videoSize.h * 0.1) {
      return { cmPerPx: (heightCm * 0.288) / torsoPx, source: 'height' };
    }
  }
  if (shNorm >= 0.14) {
    return { cmPerPx: (opts?.shoulderWidthCm && opts.shoulderWidthCm > 25 ? opts.shoulderWidthCm : 40) / medianShW, source: 'shoulder' };
  }
  // Безопасный fallback: предполагаем, что человек занимает ~70% высоты кадра.
  return { cmPerPx: heightCm / Math.max(1, videoSize.h * 0.7), source: 'height' };
}

// ── Сегментация повторов, скорость и мёртвая точка ──

function segmentAndMeasure(
  rawFrames: AnalyzedVideoFrame[],
  lift: Lift,
  videoSize: { w: number; h: number },
  cmPerPx: number,
): {
  frames: AnalyzedVideoFrame[];
  reps: RepSummary[];
  barVelocity: number | null;
  meanConcentricMs: number | null;
  velocityLossPct: number | null;
  barXLoopCm: number | null;
  barXDriftCm: number | null;
  romCm: number | null;
  stickingKneeDeg: number | null;
  stickingElbowDeg: number | null;
  stickingPhase: string | null;
} {
  const validIdx: number[] = [];
  const rawXs: number[] = [];
  const rawYs: number[] = [];
  for (let i = 0; i < rawFrames.length; i++) {
    const bn = rawFrames[i].barNorm;
    if (bn) {
      validIdx.push(i);
      rawXs.push(bn.x);
      rawYs.push(bn.y);
    }
  }

  const frames = rawFrames.map((f) => ({ ...f }));
  if (validIdx.length < 4) {
    return {
      frames,
      reps: [],
      barVelocity: null,
      meanConcentricMs: null,
      velocityLossPct: null,
      barXLoopCm: null,
      barXDriftCm: null,
      romCm: null,
      stickingKneeDeg: null,
      stickingElbowDeg: null,
      stickingPhase: null,
    };
  }

  const smXs = smoothSeriesZeroPhase(rawXs, 2);
  const smYs = smoothSeriesZeroPhase(rawYs, 2);
  const vs = new Array<number>(validIdx.length).fill(0);

  for (let k = 0; k < validIdx.length; k++) {
    const fi = validIdx[k];
    frames[fi].barSmooth = { x: smXs[k], y: smYs[k] };
    frames[fi].barPx = { x: smXs[k] * videoSize.w, y: smYs[k] * videoSize.h };
  }

  // Центральная разность для вертикальной скорости (м/с, вверх > 0).
  for (let k = 0; k < validIdx.length; k++) {
    const k0 = Math.max(0, k - 1);
    const k1 = Math.min(validIdx.length - 1, k + 1);
    const dt = frames[validIdx[k1]].t - frames[validIdx[k0]].t;
    if (dt > 0) {
      const dyPx = (smYs[k0] - smYs[k1]) * videoSize.h; // экранный y вниз +, подъём > 0
      const vMs = (dyPx * cmPerPx) / 100 / dt;
      vs[k] = Math.round(vMs * 1000) / 1000;
      frames[validIdx[k]].velocityMs = Math.round(vMs * 100) / 100;
    }
  }

  // Вертикальное ускорение (м/с²) по сглаженной скорости.
  const smVs = smoothSeriesZeroPhase(vs, 1);
  for (let k = 0; k < validIdx.length; k++) {
    const k0 = Math.max(0, k - 1);
    const k1 = Math.min(validIdx.length - 1, k + 1);
    const dt = frames[validIdx[k1]].t - frames[validIdx[k0]].t;
    if (dt > 0) {
      const a = Math.max(-25, Math.min(25, (smVs[k1] - smVs[k0]) / dt));
      frames[validIdx[k]].accelMs2 = Math.round(a * 100) / 100;
    }
  }

  // Размах по горизонтали (ИСПРАВЛЕНО: max - min, а не сумма дрожания).
  const minX = Math.min(...smXs);
  const maxX = Math.max(...smXs);
  const barXLoopCm = Math.round((maxX - minX) * videoSize.w * cmPerPx * 10) / 10;
  const barXDriftCm = Math.round((smXs[smXs.length - 1] - smXs[0]) * videoSize.w * cmPerPx * 10) / 10;

  const minY = Math.min(...smYs);
  const maxY = Math.max(...smYs);
  const totalRomPx = (maxY - minY) * videoSize.h;
  const romCm = Math.round(totalRomPx * cmPerPx * 10) / 10;

  // Разметка фаз по скорости (порог 0.05 м/с отсекает статические паузы).
  const velThr = 0.05;
  for (let k = 0; k < validIdx.length; k++) {
    const v = vs[k];
    const fi = validIdx[k];
    if (v >= velThr) frames[fi].phase = 'concentric';
    else if (v <= -velThr) frames[fi].phase = 'eccentric';
    else {
      const yRel = totalRomPx > 0 ? ((smYs[k] - minY) * videoSize.h) / totalRomPx : 0;
      frames[fi].phase = yRel > 0.65 ? 'bottom' : 'idle';
    }
  }

  // Авто-сегментация повторов.
  const isPullFirst = PULL_FIRST_LIFTS.has(lift);
  const minRepRomPx = Math.max(12, totalRomPx * 0.35);
  const reps: RepSummary[] = [];

  if (totalRomPx > 12) {
    // Находим локальные максимумы Y (нижняя точка) и минимумы Y (верхняя точка).
    const findExtrema = (wantMax: boolean): number[] => {
      const res: number[] = [];
      for (let k = 1; k < smYs.length - 1; k++) {
        const prev = smYs[k - 1], cur = smYs[k], next = smYs[k + 1];
        if (wantMax ? cur >= prev && cur >= next && (cur > prev || cur > next) : cur <= prev && cur <= next && (cur < prev || cur < next)) {
          if (res.length === 0 || k - res[res.length - 1] >= 3) res.push(k);
          else if (wantMax ? cur > smYs[res[res.length - 1]] : cur < smYs[res[res.length - 1]]) res[res.length - 1] = k;
        }
      }
      return res;
    };

    const bottoms = findExtrema(true);
    const tops = findExtrema(false);

    if (isPullFirst) {
      // Тяга/рывок/взятие: старт внизу (max Y) → подъём к пику (min Y).
      const startList = [0, ...bottoms];
      const usedTops = new Set<number>();
      for (const sK of startList) {
        const topK = tops.find((tk) => tk > sK && !usedTops.has(tk) && (smYs[sK] - smYs[tk]) * videoSize.h >= minRepRomPx);
        if (topK == null) continue;
        usedTops.add(topK);
        reps.push(buildRep(reps.length + 1, sK, sK, topK, validIdx, frames, smXs, smYs, vs, videoSize, cmPerPx, lift));
      }
    } else {
      // Присед/жим: верх → низ (bottom) → верх (end).
      for (const bK of bottoms) {
        let startK = 0;
        for (let k = bK - 1; k >= 0; k--) {
          if (smYs[k] < smYs[startK]) startK = k;
          if (k > 0 && smYs[k] <= smYs[k - 1] && (smYs[bK] - smYs[k]) * videoSize.h >= minRepRomPx) {
            startK = k;
            break;
          }
        }
        let endK = smYs.length - 1;
        for (let k = bK + 1; k < smYs.length; k++) {
          if (smYs[k] < smYs[endK]) endK = k;
          if (k < smYs.length - 1 && smYs[k] <= smYs[k + 1] && (smYs[bK] - smYs[k]) * videoSize.h >= minRepRomPx) {
            endK = k;
            break;
          }
        }
        if ((smYs[bK] - smYs[endK]) * videoSize.h >= minRepRomPx) {
          reps.push(buildRep(reps.length + 1, startK, bK, endK, validIdx, frames, smXs, smYs, vs, videoSize, cmPerPx, lift));
        }
      }
    }
  }

  // Fallback: если повтор не отсегментировался (например, 1 неполный повтор), берём глобальный подъём.
  if (reps.length === 0 && validIdx.length >= 4 && totalRomPx > 12) {
    let bK = 0;
    for (let k = 1; k < smYs.length; k++) if (smYs[k] > smYs[bK]) bK = k;
    let eK = bK;
    for (let k = bK + 1; k < smYs.length; k++) if (smYs[k] < smYs[eK]) eK = k;
    if (eK > bK && (smYs[bK] - smYs[eK]) * videoSize.h >= totalRomPx * 0.3) {
      reps.push(buildRep(1, 0, bK, eK, validIdx, frames, smXs, smYs, vs, videoSize, cmPerPx, lift));
    }
  }

  // Потеря скорости по повторам (VBT velocity loss %).
  const firstMean = reps.length ? reps[0].meanConcentricMs : null;
  for (const r of reps) {
    if (firstMean && firstMean > 0.05 && r.meanConcentricMs != null) {
      r.velocityLossPct = Math.max(0, Math.round(((firstMean - r.meanConcentricMs) / firstMean) * 1000) / 10);
    }
  }

  const peakVs = reps.map((r) => r.peakConcentricMs).filter((v): v is number => v != null && v > 0);
  const meanVs = reps.map((r) => r.meanConcentricMs).filter((v): v is number => v != null && v > 0);
  const barVelocity = peakVs.length
    ? Math.round(Math.max(...peakVs) * 100) / 100
    : (() => {
        const up = vs.filter((v) => v > 0.08);
        return up.length ? Math.round(Math.max(...up) * 100) / 100 : null;
      })();
  const meanConcentricMs = meanVs.length
    ? Math.round((meanVs.reduce((a, b) => a + b, 0) / meanVs.length) * 100) / 100
    : null;
  const velocityLossPct =
    reps.length >= 2 && reps[0].meanConcentricMs && reps[reps.length - 1].meanConcentricMs
      ? reps[reps.length - 1].velocityLossPct
      : null;

  // Худшая (последняя или самая медленная) мёртвая точка из концентрической фазы.
  const repWithStick = reps.find((r) => r.stickingT != null);
  return {
    frames,
    reps,
    barVelocity: barVelocity != null && barVelocity >= 0.08 ? barVelocity : null,
    meanConcentricMs,
    velocityLossPct,
    barXLoopCm,
    barXDriftCm,
    romCm,
    stickingKneeDeg: repWithStick?.stickingKneeDeg ?? null,
    stickingElbowDeg: repWithStick?.stickingElbowDeg ?? null,
    stickingPhase: repWithStick?.stickingPhase ?? null,
  };
}

function buildRep(
  repIndex: number,
  startK: number,
  bottomK: number,
  endK: number,
  validIdx: number[],
  frames: AnalyzedVideoFrame[],
  smXs: number[],
  smYs: number[],
  vs: number[],
  videoSize: { w: number; h: number },
  cmPerPx: number,
  lift: Lift,
): RepSummary {
  const startT = frames[validIdx[startK]].t;
  const bottomT = frames[validIdx[bottomK]].t;
  const endT = frames[validIdx[endK]].t;
  const romPx = Math.max(0, (smYs[bottomK] - smYs[endK]) * videoSize.h);
  const romCm = Math.round(romPx * cmPerPx * 10) / 10;

  const repXs = smXs.slice(startK, endK + 1);
  const xLoopCm = repXs.length
    ? Math.round((Math.max(...repXs) - Math.min(...repXs)) * videoSize.w * cmPerPx * 10) / 10
    : 0;

  const concVs: number[] = [];
  let peakV = 0;
  let stickingK: number | null = null;
  let minStickV = Infinity;

  // Мёртвая точка — минимум восходящей скорости строго внутри 15%–85% концентрического ROM.
  const yBottom = smYs[bottomK];
  const yTop = smYs[endK];
  const spanY = yBottom - yTop;

  for (let k = bottomK; k <= endK; k++) {
    const v = vs[k];
    if (v > 0.03) {
      concVs.push(v);
      if (v > peakV) peakV = v;
    }
    if (spanY > 0.01 && k > bottomK && k < endK) {
      const progress = (yBottom - smYs[k]) / spanY;
      if (progress >= 0.15 && progress <= 0.85 && v > 0.02 && v < minStickV) {
        minStickV = v;
        stickingK = k;
      }
    }
  }

  const meanConcentricMs = concVs.length
    ? Math.round((concVs.reduce((a, b) => a + b, 0) / concVs.length) * 100) / 100
    : null;
  const peakConcentricMs = peakV > 0.03 ? Math.round(peakV * 100) / 100 : null;
  const stickFrame = stickingK != null ? frames[validIdx[stickingK]] : null;
  const stickingKneeDeg = stickFrame?.kneeDeg ?? null;
  const stickingElbowDeg = stickFrame?.elbowDeg ?? null;
  let stickingPhase: string | null = null;
  if (KNEE_DOMINANT_LIFTS.has(lift) && stickingKneeDeg != null) {
    stickingPhase = phaseForJointAngle(lift, stickingKneeDeg);
  } else if ((lift === 'bench' || lift === 'incline_press') && stickingElbowDeg != null) {
    stickingPhase = phaseForBenchElbowDeg(stickingElbowDeg);
  }

  // Темп повтора (эксцентрика / пауза внизу / концентрика) вокруг bottomK.
  let pStart = bottomK;
  while (pStart > startK && Math.abs(vs[pStart - 1]) < 0.05) pStart--;
  let pEnd = bottomK;
  while (pEnd < endK && Math.abs(vs[pEnd + 1]) < 0.05) pEnd++;
  const pauseSec = Math.round(Math.max(0, frames[validIdx[pEnd]].t - frames[validIdx[pStart]].t) * 100) / 100;
  const eccentricSec = Math.round(Math.max(0, frames[validIdx[pStart]].t - startT) * 100) / 100;
  const concentricSec = Math.round(Math.max(0, endT - frames[validIdx[pEnd]].t) * 100) / 100;

  return {
    repIndex,
    startT,
    bottomT,
    endT,
    romCm,
    meanConcentricMs,
    peakConcentricMs,
    velocityLossPct: null,
    stickingT: stickFrame?.t ?? null,
    stickingKneeDeg,
    stickingElbowDeg,
    stickingPhase,
    xLoopCm,
    eccentricSec,
    pauseSec,
    concentricSec,
  };
}

/** Оценка механической мощности (Вт) и VBT-зоны по весу и скорости концентрики. */
export function estimateRepPowerWatts(
  weightKg: number,
  meanConcentricMs: number | null | undefined,
  peakConcentricMs: number | null | undefined,
): { meanW: number | null; peakW: number | null; vbtZone: string | null } {
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return { meanW: null, peakW: null, vbtZone: null };
  }
  const meanW = meanConcentricMs && meanConcentricMs > 0 ? Math.round(weightKg * 9.81 * meanConcentricMs) : null;
  const peakW = peakConcentricMs && peakConcentricMs > 0 ? Math.round(weightKg * 9.81 * peakConcentricMs) : null;
  const refV = meanConcentricMs ?? peakConcentricMs ?? null;
  const vbtZone =
    refV == null
      ? null
      : refV >= 1.0
        ? 'Скорость-сила'
        : refV >= 0.75
          ? 'Сила-скорость'
          : refV >= 0.5
            ? 'Макс. сила'
            : 'Околопредел';
  return { meanW, peakW, vbtZone };
}

export interface VbtLoadEstimate {
  meanPowerW: number | null;
  peakPowerW: number | null;
  peakForceN: number | null;
  workJ: number | null;
  estPct1RM: number | null;
  est1RMKg: number | null;
  vbtZone: string | null;
}

const LVP_TABLE: Record<string, { v100: number; v50: number }> = {
  bench: { v100: 0.17, v50: 0.86 },
  incline_press: { v100: 0.17, v50: 0.86 },
  squat: { v100: 0.3, v50: 0.98 },
  front_squat: { v100: 0.3, v50: 0.98 },
  deadlift: { v100: 0.15, v50: 0.8 },
  sumo: { v100: 0.15, v50: 0.8 },
  ohp: { v100: 0.2, v50: 0.85 },
};

/** Комплексная VBT-оценка нагрузки: мощность, сила, работа, %1RM и расчётный 1RM. */
export function estimateVbtLoadMetrics(
  lift: Lift,
  weightKg: number,
  meanConcentricMs: number | null | undefined,
  peakConcentricMs: number | null | undefined,
  romCm?: number | null,
  peakAccelMs2?: number | null,
): VbtLoadEstimate {
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return { meanPowerW: null, peakPowerW: null, peakForceN: null, workJ: null, estPct1RM: null, est1RMKg: null, vbtZone: null };
  }
  const { meanW, peakW, vbtZone } = estimateRepPowerWatts(weightKg, meanConcentricMs, peakConcentricMs);
  const peakForceN = Math.round(weightKg * (9.81 + Math.max(0, Math.min(15, peakAccelMs2 ?? 0))));
  const workJ = romCm && romCm > 0 ? Math.round(weightKg * 9.81 * (romCm / 100)) : null;

  let estPct1RM: number | null = null;
  let est1RMKg: number | null = null;
  if (meanConcentricMs != null && meanConcentricMs >= 0.08 && meanConcentricMs <= 1.4) {
    const prof = LVP_TABLE[lift as string] ?? { v100: 0.25, v50: 0.9 };
    const rawPct = 100 - ((meanConcentricMs - prof.v100) / (prof.v50 - prof.v100)) * 50;
    const pct = Math.max(40, Math.min(102, rawPct));
    estPct1RM = Math.round(pct);
    est1RMKg = Math.round((weightKg / (pct / 100)) * 2) / 2;
  }

  return { meanPowerW: meanW, peakPowerW: peakW, peakForceN, workJ, estPct1RM, est1RMKg, vbtZone };
}

/**
 * Мгновенный пересчёт всех биомеханических метрик по уже распознанным кадрам
 * (например, когда пользователь сделал 2-точковую калибровку диска 45 см в плеере).
 */
export function recomputePoseMetricsFromFrames(
  rawFrames: AnalyzedVideoFrame[],
  lift: Lift,
  videoSize: { w: number; h: number },
  opts?: AnalyzeVideoOptions,
): PoseMetrics {
  const { cmPerPx, source } = resolveCalibrationCmPerPx(rawFrames, videoSize, opts);
  const seg = segmentAndMeasure(rawFrames, lift, videoSize, cmPerPx);

  const elbows = seg.frames.map((f) => f.elbowDeg).filter((v): v is number => v != null);
  const shoulders = seg.frames.map((f) => f.shoulderDeg).filter((v): v is number => v != null);
  const knees = seg.frames.map((f) => f.kneeDeg).filter((v): v is number => v != null);
  const hips = seg.frames.map((f) => f.hipDeg).filter((v): v is number => v != null);
  const trunks = seg.frames.map((f) => f.trunkDeg).filter((v): v is number => v != null);
  const ankles = seg.frames.map((f) => f.ankleDeg).filter((v): v is number => v != null);

  const gripRatios: number[] = [];
  let bridgeVotes = 0;
  let bridgeTotal = 0;
  for (const f of seg.frames) {
    const lSh = f.landmarks[11], rSh = f.landmarks[12], lWr = f.landmarks[15], rWr = f.landmarks[16];
    const lHip = f.landmarks[23], rHip = f.landmarks[24];
    if (visOk(lSh) && visOk(rSh) && visOk(lWr) && visOk(rWr)) {
      const sw = dist(lSh, rSh);
      if (sw > 0.04) gripRatios.push(dist(lWr, rWr) / sw);
    }
    if (visOk(lHip) && visOk(rHip) && visOk(lSh) && visOk(rSh)) {
      bridgeTotal++;
      if ((lHip.y + rHip.y) / 2 < (lSh.y + rSh.y) / 2 + 0.05) bridgeVotes++;
    }
  }

  // Для жима лёжа/наклонного жима угол отведения (разведения локтей) — угол таз-плечо-локоть (`shoulderDeg`).
  const isBenchLift = lift === 'bench' || lift === 'incline_press';
  const elbowSrc = isBenchLift && shoulders.length > 0 ? shoulders : elbows;
  const elbowAvgDeg = elbowSrc.length ? Math.round(elbowSrc.reduce((a, b) => a + b, 0) / elbowSrc.length) : null;
  const kneeAvgDeg = knees.length ? Math.round(knees.reduce((a, b) => a + b, 0) / knees.length) : null;
  const kneeMinDeg = knees.length ? Math.round(Math.min(...knees)) : null;
  const hipMinDeg = hips.length ? Math.round(Math.min(...hips)) : null;
  const trunkMaxDeg = trunks.length ? Math.round(Math.max(...trunks)) : null;
  const ankleMinDeg = ankles.length ? Math.round(Math.min(...ankles)) : null;
  const gripRatio = gripRatios.length
    ? Math.round((gripRatios.reduce((a, b) => a + b, 0) / gripRatios.length) * 100) / 100
    : null;
  const bridge = bridgeTotal > 0 ? bridgeVotes / bridgeTotal > 0.6 : null;

  const barTilts = seg.frames.map((f) => f.barTiltDeg).filter((v): v is number => v != null);
  const maxBarTiltDeg = barTilts.length
    ? Math.round(Math.max(...barTilts.map((v) => Math.abs(v))) * 10) / 10
    : null;
  const valgusVals = seg.frames.map((f) => f.kneeValgusRatio).filter((v): v is number => v != null);
  const minKneeValgusRatio = valgusVals.length ? Math.min(...valgusVals) : null;
  const accels = seg.frames.map((f) => f.accelMs2).filter((v): v is number => v != null);
  const peakAccelMs2 = accels.length ? Math.round(Math.max(...accels) * 100) / 100 : null;

  const isLowerLift = lift === 'squat' || lift === 'deadlift' || lift === 'sumo';
  return {
    elbowAvgDeg: isLowerLift ? null : elbowAvgDeg,
    gripRatio: isLowerLift ? null : gripRatio,
    barVelocity: seg.barVelocity,
    bridge,
    kneeAvgDeg,
    kneeMinDeg,
    hipMinDeg,
    trunkMaxDeg,
    ankleMinDeg,
    barXLoopCm: seg.barXLoopCm,
    barXDriftCm: seg.barXDriftCm,
    stickingKneeDeg: seg.stickingKneeDeg,
    stickingElbowDeg: seg.stickingElbowDeg,
    stickingPhase: seg.stickingPhase,
    meanConcentricMs: seg.meanConcentricMs,
    velocityLossPct: seg.velocityLossPct,
    romCm: seg.romCm,
    maxBarTiltDeg,
    minKneeValgusRatio,
    peakAccelMs2,
    frames: seg.frames,
    reps: seg.reps,
    videoSize,
    cmPerPx: Math.round(cmPerPx * 10000) / 10000,
    calibrationSource: source,
  };
}

// ── Анализ видео (main thread) ──

export async function analyzeVideoElement(
  video: HTMLVideoElement,
  lift: Lift,
  opts?: AnalyzeVideoOptions,
  onProgress?: (p: number) => void,
): Promise<PoseMetrics | null> {
  const lm = await getPoseLandmarker();
  if (!lm) return null;

  const ready = await waitForVideoMetadata(video);
  if (!ready) return null;

  const collected: AnalyzedVideoFrame[] = [];
  let videoSize = { w: 640, h: 480 };

  const summary = await sampleVideoFrames(
    video,
    ({ t, width, height, canvas, ctx }) => {
      videoSize = { w: width, h: height };
      const ts = nextPoseTimestampMs();
      const result = lm.detectForVideo(canvas, ts);
      const lmks = result?.landmarks?.[0] as PoseLandmark[] | undefined;
      if (!lmks || lmks.length < 33) return;
      let img: ImageData | null = null;
      if (!SIDE_VIEW_LIFTS.has(lift)) {
        try {
          img = ctx.getImageData(0, 0, width, height);
        } catch {
          img = null;
        }
      }
      const { frame } = extractFrameGeometry(t, lmks, lift, width, height, img);
      collected.push(frame);
    },
    {
      maxDim: 640,
      targetFps: opts?.targetFps,
      maxFrames: opts?.maxFrames ?? 120,
      startTime: opts?.startTime,
      endTime: opts?.endTime,
      onProgress,
      signal: opts?.signal,
    },
  );

  if (summary.sampled === 0 || collected.length < 3) return null;
  return recomputePoseMetricsFromFrames(collected, lift, videoSize, opts);
}

export function interpretMetrics(m: PoseMetrics | null, lift: Lift): { label: string; suggestion: string } | null {
  if (!m) return null;
  if (lift === 'bench' || lift === 'incline_press') {
    if (m.elbowAvgDeg != null) {
      if (m.elbowAvgDeg < 40) return { label: `Локти ${m.elbowAvgDeg}° — tucked`, suggestion: 'Умеренно разведите до 45–60° — предплечья вертикальны.' };
      if (m.elbowAvgDeg > 65) return { label: `Локти ${m.elbowAvgDeg}° — flared`, suggestion: 'Прижмите к 45–60° — бережёт плечо, включает трицепс.' };
    }
    if (m.gripRatio != null) {
      if (m.gripRatio < 1.3) return { label: `Хват ${m.gripRatio}× — узкий`, suggestion: 'Для груди — шире к 1.4–1.5× (до 81 см).' };
      if (m.gripRatio > 1.7) return { label: `Хват ${m.gripRatio}× — широкий`, suggestion: 'Для трицепса/плеча — уже к 1.3–1.4×.' };
    }
  }
  if ((lift === 'squat' || (lift as string) === 'front_squat') && m.kneeMinDeg != null) {
    if (m.kneeMinDeg > 105) return { label: `Недосед (колено ${m.kneeMinDeg}°)`, suggestion: 'Спускайтесь ниже параллели (<95°) или проверьте мобильность голеностопа.' };
    if (m.trunkMaxDeg != null && m.trunkMaxDeg > 50) return { label: `Наклон корпуса ${m.trunkMaxDeg}°`, suggestion: 'Контролируйте грудной отдел и положение штанги над серединой стопы.' };
  }
  if ((lift === 'deadlift' || lift === 'sumo') && m.barXLoopCm != null) {
    if (m.barXLoopCm > 6) return { label: `Петля грифа ${m.barXLoopCm} см`, suggestion: 'Держите гриф ближе к голеням и бедру — убирает рычаг на поясницу.' };
  }
  return null;
}

// ── Воркер-обёртка с безопасным fallback на главный поток ──

function canUseWorker(): boolean {
  try {
    return typeof Worker !== 'undefined';
  } catch {
    return false;
  }
}

export async function analyzeVideoWithWorker(
  video: HTMLVideoElement,
  lift: Lift,
  onProgress?: (p: number) => void,
  opts?: AnalyzeVideoOptions,
): Promise<PoseMetrics | null> {
  if (!canUseWorker()) return analyzeVideoElement(video, lift, opts, onProgress);
  const readyMeta = await waitForVideoMetadata(video);
  if (!readyMeta) return null;

  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./pose-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return analyzeVideoElement(video, lift, opts, onProgress);
  }

  const assets = await resolveMediapipeAssets();
  const initOk = await new Promise<boolean>((resolve) => {
    const to = setTimeout(() => resolve(false), 6000);
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'ready') {
        clearTimeout(to);
        worker!.removeEventListener('message', onMsg);
        resolve(true);
      } else if (e.data?.type === 'error') {
        clearTimeout(to);
        worker!.removeEventListener('message', onMsg);
        resolve(false);
      }
    };
    worker!.addEventListener('message', onMsg);
    worker!.postMessage({ type: 'init', wasmPath: assets.wasmPath, modelPath: assets.modelPath, source: assets.source });
  });

  if (!initOk) {
    worker.terminate();
    return analyzeVideoElement(video, lift, opts, onProgress);
  }

  // Потоковая передача кадров в воркер (без накопления 120 сырых ImageData в ОЗУ).
  const collected: AnalyzedVideoFrame[] = [];
  let videoSize = { w: 640, h: 480 };
  let frameSeq = 0;

  try {
    await sampleVideoFrames(
      video,
      async ({ t, width, height, ctx }) => {
        videoSize = { w: width, h: height };
        const imageData = ctx.getImageData(0, 0, width, height);
        const id = frameSeq++;
        const lmks: PoseLandmark[] | null = await new Promise((resolve) => {
          const to = setTimeout(() => {
            worker!.removeEventListener('message', handler);
            resolve(null);
          }, 2000);
          const handler = (e: MessageEvent) => {
            if (e.data?.type === 'result' && e.data.id === id) {
              clearTimeout(to);
              worker!.removeEventListener('message', handler);
              resolve(e.data.landmarks ?? null);
            }
          };
          worker!.addEventListener('message', handler);
          worker!.postMessage({ type: 'detect', id, imageData, timestamp: nextPoseTimestampMs() });
        });
        if (!lmks || lmks.length < 33) return;
        const { frame } = extractFrameGeometry(t, lmks, lift, width, height, !SIDE_VIEW_LIFTS.has(lift) ? imageData : null);
        collected.push(frame);
      },
      {
        maxDim: 640,
        targetFps: opts?.targetFps,
        maxFrames: opts?.maxFrames ?? 120,
        startTime: opts?.startTime,
        endTime: opts?.endTime,
        onProgress,
        signal: opts?.signal,
      },
    );
  } finally {
    worker.terminate();
  }

  if (collected.length < 3) {
    // Если воркер не распознал ни одного валидного кадра (например, сбой ImageData в WebView),
    // даём один честный шанс главному потоку.
    return analyzeVideoElement(video, lift, opts, onProgress);
  }
  return recomputePoseMetricsFromFrames(collected, lift, videoSize, opts);
}
