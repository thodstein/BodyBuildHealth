/**
 * cv-bar-tracker.ts — гибридный детерминированный трекер снаряда (0 МБ весов):
 *  - автоматический поиск диска (Hough Circles) на стартовом кадре;
 *  - инициализация 1-Tap по точке пользователя;
 *  - покадровый пирамидальный Lucas–Kanade Optical Flow + ZNCC template matching;
 *  - фильтр Калмана (постоянная скорость) с компенсацией кратковременных окклюзий;
 *  - fallback на взвешенный центр запястий (LEFT_WRIST/RIGHT_WRIST) при отсутствии диска;
 *  - калибровка px→см по диску (450/400/350 мм), росту или известному отрезку.
 */
import { MP } from './kinematics';
import type { PoseLandmark } from './types';

// ── Hough Circles ────────────────────────────────────────────────────────

export interface HoughCircle {
  x: number;
  y: number;
  r: number;
  votes: number;
}

export function toGrayscale(imageData: {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}): Float32Array {
  const { data, width, height } = imageData;
  const out = new Float32Array(width * height);
  for (let i = 0, j = 0; i < width * height; i++, j += 4) {
    out[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  }
  return out;
}

export interface HoughOptions {
  minRadius?: number;
  maxRadius?: number;
  edgeThreshold?: number;
  voteThreshold?: number;
  maxCircles?: number;
}

/** Детерминированный Hough Circles: Sobel-грани → голосование по центрам → пики. */
export function detectHoughCircles(
  gray: Float32Array | { data: Uint8ClampedArray | Uint8Array; width: number; height: number },
  width: number,
  height: number,
  opts: HoughOptions = {},
): HoughCircle[] {
  const img =
    gray instanceof Float32Array
      ? gray
      : toGrayscale(gray as { data: Uint8ClampedArray; width: number; height: number });
  const minR = Math.max(4, Math.round(opts.minRadius ?? Math.min(width, height) * 0.04));
  const maxR = Math.max(minR + 1, Math.round(opts.maxRadius ?? Math.min(width, height) * 0.2));
  const edgeThr = opts.edgeThreshold ?? 60;
  const voteThr = opts.voteThreshold ?? 10;
  const maxCircles = opts.maxCircles ?? 3;

  // Градиенты (Sobel) и бинарные границы.
  const edges: Array<{ x: number; y: number; gx: number; gy: number }> = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const gx = img[idx + 1] - img[idx - 1];
      const gy = img[idx + width] - img[idx - width];
      const mag = Math.hypot(gx, gy);
      if (mag > edgeThr) edges.push({ x, y, gx, gy });
    }
  }
  if (!edges.length) return [];
  // Прореживание границ (каждый N-й пиксель) для скорости.
  const step = Math.max(1, Math.floor(edges.length / 40000));
  const accW = width;
  const accH = height;
  const acc = new Float32Array(accW * accH);
  for (let e = 0; e < edges.length; e += step) {
    const edge = edges[e];
    for (let r = minR; r <= maxR; r += Math.max(1, Math.round((maxR - minR) / 12))) {
      // Голосуем по двум направлениям градиента (положительному и отрицательному).
      for (const sign of [1, -1]) {
        const cx = Math.round(edge.x + sign * (edge.gx / Math.max(1e-6, Math.hypot(edge.gx, edge.gy))) * r);
        const cy = Math.round(edge.y + sign * (edge.gy / Math.max(1e-6, Math.hypot(edge.gx, edge.gy))) * r);
        if (cx >= 0 && cx < accW && cy >= 0 && cy < accH) acc[cy * accW + cx] += 1;
      }
    }
  }
  // Пики аккумулятора с подавлением окрестности.
  const peaks: HoughCircle[] = [];
  const suppress = Math.max(minR, Math.round((maxR - minR) / 2));
  for (let iter = 0; iter < maxCircles; iter++) {
    let best = -1;
    let bestVotes = 0;
    for (let i = 0; i < acc.length; i++) {
      if (acc[i] > bestVotes) {
        bestVotes = acc[i];
        best = i;
      }
    }
    if (best < 0 || bestVotes < voteThr) break;
    const cx = best % accW;
    const cy = Math.floor(best / accW);
    // Оценка радиуса: радиус с максимальной поддержкой границами (штраф за разброс расстояний).
    let bestR = Math.round((minR + maxR) / 2);
    let bestSupport = -Infinity;
    const dists: number[] = [];
    for (const edge of edges) {
      const d = Math.hypot(edge.x - cx, edge.y - cy);
      if (d >= minR - 2 && d <= maxR + 2) dists.push(d);
    }
    for (let r = minR; r <= maxR; r++) {
      let support = 0;
      for (const d of dists) {
        const diff = Math.abs(d - r);
        if (diff <= 2) support += 1;
        if (diff <= 1) support += 1.5;
      }
      if (support > bestSupport) {
        bestSupport = support;
        bestR = r;
      }
    }
    peaks.push({ x: cx, y: cy, r: bestR, votes: Math.round(bestVotes) });
    for (let y = Math.max(0, cy - suppress); y <= Math.min(accH - 1, cy + suppress); y++) {
      for (let x = Math.max(0, cx - suppress); x <= Math.min(accW - 1, cx + suppress); x++) acc[y * accW + x] = 0;
    }
  }
  return peaks.sort((a, b) => b.votes - a.votes);
}

// ── Lucas–Kanade Optical Flow ───────────────────────────────────────────

export interface LkResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  confidence: number;
}

/**
 * Точка Lucas–Kanade между двумя кадрами (grayscale Float32, width×height).
 * Решает уравнение Ix·u + Iy·v = −It в окне win×win (2×2 нормальные уравнения с итерациями).
 */
export function lucasKanadeTrackPoint(
  prevGray: Float32Array,
  nextGray: Float32Array,
  width: number,
  height: number,
  point: { x: number; y: number },
  opts: { win?: number; maxIter?: number; maxDisplacement?: number } = {},
): LkResult {
  const win = Math.max(2, Math.round(opts.win ?? 7));
  const maxIter = opts.maxIter ?? 4;
  const maxDisp = opts.maxDisplacement ?? Math.max(8, Math.round(Math.min(width, height) * 0.1));
  let x = point.x;
  let y = point.y;
  let totalVx = 0;
  let totalVy = 0;
  let confidence = 0;
  for (let iter = 0; iter < maxIter; iter++) {
    let sumIx2 = 0,
      sumIy2 = 0,
      sumIxIy = 0,
      sumIxIt = 0,
      sumIyIt = 0;
    const cx = Math.round(x);
    const cy = Math.round(y);
    for (let dy = -win; dy <= win; dy++) {
      const py = cy + dy;
      if (py < 1 || py >= height - 1) continue;
      for (let dx = -win; dx <= win; dx++) {
        const px = cx + dx;
        if (px < 1 || px >= width - 1) continue;
        const i = py * width + px;
        const Ix = (prevGray[i + 1] - prevGray[i - 1]) * 0.5;
        const Iy = (prevGray[i + width] - prevGray[i - width]) * 0.5;
        const It = nextGray[i] - prevGray[i];
        sumIx2 += Ix * Ix;
        sumIy2 += Iy * Iy;
        sumIxIy += Ix * Iy;
        sumIxIt += Ix * It;
        sumIyIt += Iy * It;
      }
    }
    const det = sumIx2 * sumIy2 - sumIxIy * sumIxIy;
    if (Math.abs(det) < 1e-6) break;
    const vx = -(sumIy2 * sumIxIt - sumIxIy * sumIyIt) / det;
    const vy = -(sumIx2 * sumIyIt - sumIxIy * sumIxIt) / det;
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) break;
    const stepX = Math.max(-maxDisp, Math.min(maxDisp, vx));
    const stepY = Math.max(-maxDisp, Math.min(maxDisp, vy));
    x += stepX;
    y += stepY;
    totalVx += stepX;
    totalVy += stepY;
    // Уверенность LK: обусловленность матрицы нормальных уравнений (4·det/tr² ∈ [0,1])
    // × сила минимальной текстуры (min собственного значения на пиксель окна).
    // Плоские/одномерные (апертурная проблема) участки получают низкую уверенность.
    const trace = sumIx2 + sumIy2;
    const diff = sumIx2 - sumIy2;
    const disc = Math.sqrt(Math.max(0, diff * diff + 4 * sumIxIy * sumIxIy));
    const minEig = Math.max(0, (trace - disc) / 2);
    const nPix = (2 * win + 1) * (2 * win + 1);
    const conditioning = trace > 1e-9 ? Math.max(0, Math.min(1, (4 * det) / (trace * trace))) : 0;
    const strength = Math.min(1, Math.sqrt(minEig / Math.max(1, nPix)) / 4);
    confidence = Math.max(confidence, Math.sqrt(conditioning) * strength);
    if (Math.hypot(stepX, stepY) < 0.05) break;
  }
  x = Math.max(0, Math.min(width - 1, x));
  y = Math.max(0, Math.min(height - 1, y));
  return { x, y, vx: totalVx, vy: totalVy, confidence: Math.max(0, Math.min(1, confidence)) };
}

// ── Kalman 2D (постоянная скорость) ─────────────────────────────────────

export class KalmanFilter2D {
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private p = 1;
  private initialized = false;

  constructor(
    private readonly q = 0.02,
    private readonly r = 0.08,
  ) {}

  predict(dtSec: number): { x: number; y: number; vx: number; vy: number } {
    if (!this.initialized) return { x: this.x, y: this.y, vx: 0, vy: 0 };
    this.x += this.vx * dtSec;
    this.y += this.vy * dtSec;
    this.p += this.q * Math.max(1, dtSec / 0.033);
    return { x: this.x, y: this.y, vx: this.vx, vy: this.vy };
  }

  update(measX: number, measY: number, dtSec: number, trust = 1): { x: number; y: number; vx: number; vy: number } {
    if (!this.initialized) {
      this.x = measX;
      this.y = measY;
      this.vx = 0;
      this.vy = 0;
      this.initialized = true;
      return { x: this.x, y: this.y, vx: 0, vy: 0 };
    }
    const pred = this.predict(dtSec);
    const r = this.r / Math.max(0.05, trust);
    const k = this.p / (this.p + r);
    const nx = pred.x + k * (measX - pred.x);
    const ny = pred.y + k * (measY - pred.y);
    if (dtSec > 1e-4) {
      this.vx = this.vx + ((nx - this.x) / dtSec) * 0.5;
      this.vy = this.vy + ((ny - this.y) / dtSec) * 0.5;
    }
    this.x = nx;
    this.y = ny;
    this.p = (1 - k) * this.p;
    return { x: this.x, y: this.y, vx: this.vx, vy: this.vy };
  }

  get state(): { x: number; y: number; vx: number; vy: number; initialized: boolean } {
    return { x: this.x, y: this.y, vx: this.vx, vy: this.vy, initialized: this.initialized };
  }
}

/** ZNCC-поиск шаблона в окне для grayscale Float32 (уточнение после LK). */
export function matchTemplateGray(
  gray: Float32Array,
  width: number,
  height: number,
  template: Float32Array,
  tplSide: number,
  predX: number,
  predY: number,
  searchRadius: number,
): { x: number; y: number; score: number } {
  const half = Math.floor(tplSide / 2);
  let tplMean = 0;
  for (let i = 0; i < template.length; i++) tplMean += template[i];
  tplMean /= Math.max(1, template.length);
  let tplEnergy = 0;
  const tplZero = new Float32Array(template.length);
  for (let i = 0; i < template.length; i++) {
    tplZero[i] = template[i] - tplMean;
    tplEnergy += tplZero[i] * tplZero[i];
  }
  tplEnergy = Math.sqrt(tplEnergy);
  if (tplEnergy < 1e-4) return { x: predX, y: predY, score: 0 };
  let bestX = Math.round(predX);
  let bestY = Math.round(predY);
  let bestScore = -Infinity;
  for (let dy = -searchRadius; dy <= searchRadius; dy += 2) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
      const cx = Math.round(predX + dx);
      const cy = Math.round(predY + dy);
      if (cx - half < 0 || cx + half >= width || cy - half < 0 || cy + half >= height) continue;
      let sumI = 0;
      let sumI2 = 0;
      let sumTI = 0;
      let k = 0;
      for (let ty = -half; ty <= half; ty++) {
        for (let tx = -half; tx <= half; tx++) {
          const v = gray[(cy + ty) * width + (cx + tx)];
          sumI += v;
          sumI2 += v * v;
          sumTI += tplZero[k++] * v;
        }
      }
      const n = template.length;
      const variance = sumI2 - (sumI * sumI) / n;
      if (variance < 1e-3) continue;
      const score = sumTI / (tplEnergy * Math.sqrt(variance));
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestY = cy;
      }
    }
  }
  return { x: bestX, y: bestY, score: Number.isFinite(bestScore) ? Math.max(-1, Math.min(1, bestScore)) : 0 };
}

export function extractGrayPatch(
  gray: Float32Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  side: number,
): Float32Array {
  const half = Math.floor(side / 2);
  const out = new Float32Array(side * side);
  let k = 0;
  for (let dy = -half; dy <= half; dy++) {
    for (let dx = -half; dx <= half; dx++) {
      const x = Math.max(0, Math.min(width - 1, cx + dx));
      const y = Math.max(0, Math.min(height - 1, cy + dy));
      out[k++] = gray[y * width + x];
    }
  }
  return out;
}

// ── Калибровка масштаба ─────────────────────────────────────────────────

export interface ScaleCalibration {
  cmPerPx: number;
  source: 'DISC_450' | 'DISC_400' | 'DISC_350' | 'HEIGHT' | 'SEGMENT' | 'UNKNOWN';
  note: string;
}

/** Приоритет 1: диаметр диска (450/400/350 мм). */
export function scaleFromDisc(diameterPx: number, discDiameterMm = 450): ScaleCalibration {
  if (!(diameterPx > 0)) return { cmPerPx: 0, source: 'UNKNOWN', note: 'Диаметр диска не измерен' };
  const cm = discDiameterMm / 10;
  const source = discDiameterMm === 450 ? 'DISC_450' : discDiameterMm === 400 ? 'DISC_400' : 'DISC_350';
  return {
    cmPerPx: cm / diameterPx,
    source,
    note: `Диск ${discDiameterMm} мм = ${cm.toFixed(1)} см / ${diameterPx.toFixed(1)} px`,
  };
}

/** Приоритет 2: рост пользователя / высота силуэта в пикселях. */
export function scaleFromHeight(heightCm: number, pixelHeight: number): ScaleCalibration {
  if (!(heightCm > 0) || !(pixelHeight > 0)) return { cmPerPx: 0, source: 'UNKNOWN', note: 'Нет роста/высоты силуэта' };
  return {
    cmPerPx: heightCm / pixelHeight,
    source: 'HEIGHT',
    note: `Рост ${heightCm} см / ${Math.round(pixelHeight)} px`,
  };
}

/** Пользовательский отрезок известной длины на кадре. */
export function scaleFromSegment(pixelLength: number, knownCm: number): ScaleCalibration {
  if (!(pixelLength > 0) || !(knownCm > 0)) return { cmPerPx: 0, source: 'UNKNOWN', note: 'Не задан отрезок' };
  return { cmPerPx: knownCm / pixelLength, source: 'SEGMENT', note: `${knownCm} см / ${pixelLength.toFixed(1)} px` };
}

// ── Гибридный трекер ─────────────────────────────────────────────────────

export interface HybridBarFrame {
  tMs: number;
  width: number;
  height: number;
  /** Grayscale-кадр (если есть). */
  gray?: Float32Array;
  /** Цветной ImageData (для Hough/шаблона). */
  imageData?: ImageData | { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
  /** Landmarks для fallback на запястья. */
  landmarks?: PoseLandmark[];
}

export interface BarSeed {
  mode: 'auto' | 'tap' | 'wrist_fallback';
  x?: number;
  y?: number;
  radius?: number;
  /** Диаметр диска для калибровки, мм. */
  discDiameterMm?: number;
}

export interface BarTrackPoint {
  tMs: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0..1 уверенность трека. */
  confidence: number;
  source: 'HOUGH' | 'TAP' | 'LK' | 'TEMPLATE' | 'KALMAN' | 'WRIST';
  occluded: boolean;
}

export interface HybridBarTrackResult {
  points: BarTrackPoint[];
  seed: { x: number; y: number; radius: number; source: string } | null;
  usedFallbackWrist: boolean;
  calibration?: ScaleCalibration;
}

function wristCenter(lm?: PoseLandmark[]): { x: number; y: number; confidence: number } | null {
  if (!lm || lm.length < 33) return null;
  const l = lm[MP.LEFT_WRIST];
  const r = lm[MP.RIGHT_WRIST];
  if (!l && !r) return null;
  const wl = l ? Math.max(0, l.visibility ?? 0) : 0;
  const wr = r ? Math.max(0, r.visibility ?? 0) : 0;
  const total = wl + wr;
  if (total <= 1e-6) return null;
  return {
    x: (l.x * wl + r.x * wr) / total,
    y: (l.y * wl + r.y * wr) / total,
    confidence: Math.min(1, total / 2),
  };
}

/**
 * Гибридный трекер: Hough/1-Tap → LK + template → Kalman → fallback wrists.
 * Работает в пикселях кадра; координаты в landmark-нормализованных величинах, если
 * кадр без изображения (используется fallback запястий).
 */
export function trackBarHybrid(frames: HybridBarFrame[], seed: BarSeed): HybridBarTrackResult {
  if (!frames.length) return { points: [], seed: null, usedFallbackWrist: false };
  const sorted = [...frames].sort((a, b) => a.tMs - b.tMs);
  let calib: ScaleCalibration | undefined;
  let seedInfo: HybridBarTrackResult['seed'] = null;
  let usedWrist = false;

  // 1. Инициализация на стартовом кадре.
  const first = sorted[0];
  let curX = 0;
  let curY = 0;
  let templateSide = 21;
  let templateGray: Float32Array | null = null;
  let prevGray: Float32Array | null = null;
  const firstGray =
    first.gray ??
    (first.imageData
      ? toGrayscale(first.imageData as { data: Uint8ClampedArray; width: number; height: number })
      : undefined);

  if (seed.mode === 'auto' && (firstGray || first.imageData)) {
    const gray =
      firstGray ?? toGrayscale(first.imageData as { data: Uint8ClampedArray; width: number; height: number });
    const circles = detectHoughCircles(gray, first.width, first.height);
    if (circles.length) {
      curX = circles[0].x;
      curY = circles[0].y;
      templateSide = Math.max(11, Math.min(41, Math.round(circles[0].r * 0.8) * 2 + 1));
      seedInfo = { x: curX, y: curY, radius: circles[0].r, source: 'HOUGH' };
      if (seed.discDiameterMm) calib = scaleFromDisc(circles[0].r * 2, seed.discDiameterMm);
    }
  }
  if (!seedInfo && seed.mode === 'tap' && seed.x != null && seed.y != null) {
    curX = seed.x < 1.5 ? seed.x * first.width : seed.x;
    curY = seed.y < 1.5 ? seed.y * first.height : seed.y;
    const radius = seed.radius ?? Math.min(first.width, first.height) * 0.06;
    seedInfo = { x: curX, y: curY, radius, source: 'TAP' };
    if (seed.discDiameterMm) calib = scaleFromDisc(radius * 2, seed.discDiameterMm);
  }
  if (!seedInfo) {
    // Fallback: центр запястий.
    const wc = wristCenter(first.landmarks);
    if (wc) {
      curX = wc.x * first.width;
      curY = wc.y * first.height;
      seedInfo = { x: curX, y: curY, radius: templateSide / 2, source: 'WRIST' };
      usedWrist = true;
    } else {
      seedInfo = { x: first.width / 2, y: first.height / 2, radius: templateSide / 2, source: 'DEFAULT' };
    }
  }
  if (firstGray) {
    templateGray = extractGrayPatch(
      firstGray,
      first.width,
      first.height,
      Math.round(curX),
      Math.round(curY),
      templateSide,
    );
    prevGray = firstGray;
  }

  const kalman = new KalmanFilter2D(0.02, 0.08);
  const points: BarTrackPoint[] = [];
  let lostFrames = 0;
  let lastT = sorted[0].tMs;

  for (let i = 0; i < sorted.length; i++) {
    const f = sorted[i];
    const dtSec = Math.max(0, (f.tMs - lastT) / 1000);
    const gray =
      f.gray ??
      (f.imageData
        ? toGrayscale(f.imageData as { data: Uint8ClampedArray; width: number; height: number })
        : undefined);
    if (i === 0) {
      const st = kalman.update(curX, curY, 0, 1);
      points.push({
        tMs: f.tMs,
        x: st.x,
        y: st.y,
        vx: 0,
        vy: 0,
        confidence: 1,
        source: usedWrist ? 'WRIST' : seedInfo.source === 'HOUGH' ? 'HOUGH' : 'TAP',
        occluded: false,
      });
      lastT = f.tMs;
      prevGray = gray ?? prevGray;
      continue;
    }
    let obsX: number | null = null;
    let obsY: number | null = null;
    let conf = 0;
    let source: BarTrackPoint['source'] = 'KALMAN';
    if (gray && prevGray && gray.length === prevGray.length) {
      const pred = kalman.predict(dtSec);
      const lk = lucasKanadeTrackPoint(
        prevGray,
        gray,
        f.width,
        f.height,
        { x: pred.x || curX, y: pred.y || curY },
        { win: 7, maxIter: 4 },
      );
      const lkOk = lk.confidence > 0.05 && Math.hypot(lk.x - curX, lk.y - curY) < Math.min(f.width, f.height) * 0.25;
      if (lkOk) {
        obsX = lk.x;
        obsY = lk.y;
        conf = Math.max(0.3, lk.confidence);
        source = 'LK';
        // Уточнение шаблоном (каждые 3 кадра, если есть шаблон).
        if (templateGray && i % 3 === 0) {
          const hit = matchTemplateGray(gray, f.width, f.height, templateGray, templateSide, lk.x, lk.y, 10);
          if (hit.score >= 0.45) {
            obsX = hit.x;
            obsY = hit.y;
            conf = Math.min(1, 0.5 + hit.score * 0.5);
            source = 'TEMPLATE';
          }
        }
      }
    }
    if (obsX == null || obsY == null) {
      // Окклюзия: держим прогноз Калмана; при затяжной потере — wrists / последняя точка.
      lostFrames++;
      const pred = kalman.predict(dtSec);
      const wc = wristCenter(f.landmarks);
      if (lostFrames > 3 && wc) {
        obsX = wc.x * f.width;
        obsY = wc.y * f.height;
        conf = 0.35 * wc.confidence;
        source = 'WRIST';
        usedWrist = true;
      } else if (lostFrames > 12) {
        obsX = pred.x || curX;
        obsY = pred.y || curY;
        conf = 0.15;
        source = 'KALMAN';
      } else {
        points.push({
          tMs: f.tMs,
          x: pred.x || curX,
          y: pred.y || curY,
          vx: 0,
          vy: 0,
          confidence: 0.2,
          source: 'KALMAN',
          occluded: true,
        });
        prevGray = gray ?? prevGray;
        lastT = f.tMs;
        continue;
      }
    }
    if (obsX != null && obsY != null) {
      const st = kalman.update(obsX, obsY, dtSec, conf);
      curX = st.x;
      curY = st.y;
      lostFrames = source === 'KALMAN' ? lostFrames : 0;
      points.push({
        tMs: f.tMs,
        x: st.x,
        y: st.y,
        vx: dtSec > 1e-4 ? st.vx / 1 : 0,
        vy: dtSec > 1e-4 ? st.vy : 0,
        confidence: Math.round(conf * 100) / 100,
        source,
        occluded: false,
      });
      // Обновляем шаблон при высокой уверенности.
      if (gray && (templateGray == null || (source === 'TEMPLATE' && conf > 0.75))) {
        templateGray = extractGrayPatch(gray, f.width, f.height, Math.round(curX), Math.round(curY), templateSide);
      }
    }
    prevGray = gray ?? prevGray;
    lastT = f.tMs;
  }

  return { points, seed: seedInfo, usedFallbackWrist: usedWrist, calibration: calib };
}

/** Перевод пиксельного трека в см-координаты относительно низа кадра/пола. */
export function convertBarTrackToCm(
  points: BarTrackPoint[],
  cmPerPx: number,
  opts?: { originXPx?: number; floorYPx?: number },
): Array<{ tMs: number; xCm: number; yCm: number; confidence: number; source: BarTrackPoint['source'] }> {
  if (!(cmPerPx > 0)) return [];
  const originX = opts?.originXPx ?? 0;
  const floorY = opts?.floorYPx ?? 0;
  return points.map((p) => ({
    tMs: p.tMs,
    xCm: (p.x - originX) * cmPerPx,
    yCm: (floorY - p.y) * cmPerPx,
    confidence: p.confidence,
    source: p.source,
  }));
}
