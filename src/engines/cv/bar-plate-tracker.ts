/**
 * bar-plate-tracker.ts — визуальный шаблонный трекер блина/грифа штанги (ZNCC + субпиксельная точность).
 *
 * Решает главную слабость чистого BlazePose-трекинга: в профиль при тяге/приседе/рыжке
 * запястья могут частично перекрываться корпусом или стойками. Пользователь ставит
 * одну точку на центр блина — трекер снимает локальный патч яркости и сопровождает его
 * вперёд И назад по всем кадрам через zero-mean Normalized Cross-Correlation (ZNCC)
 * с линейным прогнозом скорости, отбраковкой выбросов и zero-phase сглаживанием.
 */
import { smoothSeriesZeroPhase, type AnalyzedVideoFrame } from './pose-engine';

export interface PlateSeed {
  xNorm: number;
  yNorm: number;
  frameIndex?: number;
  radiusNorm?: number;
}

export interface PlateTrackPoint {
  t: number;
  xNorm: number;
  yNorm: number;
  /** Коэффициент корреляции ZNCC (−1..1); <0.35 считается потерей захвата. */
  score: number;
}

export interface TrackableImageFrame {
  t: number;
  imageData: ImageData;
  width: number;
  height: number;
}

/** Извлекает нормализованный (zero-mean) патч яркости квадратом `(2*halfSize+1)^2`. */
export function extractPatch(
  imageData: ImageData,
  cx: number,
  cy: number,
  halfSize: number,
): Float32Array {
  const side = halfSize * 2 + 1;
  const out = new Float32Array(side * side);
  const w = imageData.width;
  const h = imageData.height;
  const data = imageData.data;

  let sum = 0;
  let k = 0;
  for (let dy = -halfSize; dy <= halfSize; dy++) {
    const y = Math.max(0, Math.min(h - 1, Math.round(cy + dy)));
    for (let dx = -halfSize; dx <= halfSize; dx++) {
      const x = Math.max(0, Math.min(w - 1, Math.round(cx + dx)));
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      out[k++] = lum;
      sum += lum;
    }
  }
  const mean = sum / Math.max(1, out.length);
  for (let i = 0; i < out.length; i++) out[i] -= mean;
  return out;
}

function patchEnergy(patch: Float32Array): number {
  let e = 0;
  for (let i = 0; i < patch.length; i++) e += patch[i] * patch[i];
  return Math.sqrt(e);
}

function znccAt(
  imageData: ImageData,
  template: Float32Array,
  tplEnergy: number,
  halfSize: number,
  cx: number,
  cy: number,
): number {
  if (tplEnergy <= 1e-4) return 0;
  const w = imageData.width;
  const h = imageData.height;
  const data = imageData.data;
  const n = template.length;

  // Однопроходное вычисление zero-mean NCC: E[xy] - E[x]E[y] (template уже zero-mean,
  // поэтому достаточно sum(T*I) / (||T|| * sqrt(sum(I^2) - n * mean(I)^2))).
  let sumI = 0;
  let sumI2 = 0;
  let sumTI = 0;
  let k = 0;
  for (let dy = -halfSize; dy <= halfSize; dy++) {
    const y = Math.max(0, Math.min(h - 1, Math.round(cy + dy)));
    for (let dx = -halfSize; dx <= halfSize; dx++) {
      const x = Math.max(0, Math.min(w - 1, Math.round(cx + dx)));
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      sumI += lum;
      sumI2 += lum * lum;
      sumTI += template[k++] * lum;
    }
  }
  const variance = sumI2 - (sumI * sumI) / n;
  if (variance <= 1e-3) return 0;
  return sumTI / (tplEnergy * Math.sqrt(variance));
}

function parabolicOffset(left: number, center: number, right: number): number {
  const denom = left - 2 * center + right;
  if (Math.abs(denom) < 1e-6) return 0;
  return Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denom));
}

/**
 * Поиск лучшего совпадения шаблона в локальном окне вокруг `(predX, predY)`:
 * грубый шаг 2 px → точный шаг 1 px (±2 px) → субпиксельное параболическое уточнение.
 */
export function matchTemplateInWindow(
  imageData: ImageData,
  template: Float32Array,
  halfSize: number,
  predX: number,
  predY: number,
  searchRadius: number,
): { x: number; y: number; score: number } {
  const w = imageData.width;
  const h = imageData.height;
  const tplEnergy = patchEnergy(template);
  const minX = halfSize;
  const maxX = Math.max(halfSize, w - 1 - halfSize);
  const minY = halfSize;
  const maxY = Math.max(halfSize, h - 1 - halfSize);

  const clampedPredX = Math.max(minX, Math.min(maxX, Math.round(predX)));
  const clampedPredY = Math.max(minY, Math.min(maxY, Math.round(predY)));

  if (tplEnergy <= 1e-4) {
    return { x: clampedPredX, y: clampedPredY, score: 0 };
  }

  let bestX = clampedPredX;
  let bestY = clampedPredY;
  let bestScore = -Infinity;

  // Грубый проход (шаг 2 px).
  const x0 = Math.max(minX, clampedPredX - searchRadius);
  const x1 = Math.min(maxX, clampedPredX + searchRadius);
  const y0 = Math.max(minY, clampedPredY - searchRadius);
  const y1 = Math.min(maxY, clampedPredY + searchRadius);

  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const s = znccAt(imageData, template, tplEnergy, halfSize, x, y);
      if (s > bestScore) {
        bestScore = s;
        bestX = x;
        bestY = y;
      }
    }
  }

  // Точный проход (шаг 1 px) в окрестности ±2 px от грубого пика.
  let fineX = bestX;
  let fineY = bestY;
  const fx0 = Math.max(minX, bestX - 2);
  const fx1 = Math.min(maxX, bestX + 2);
  const fy0 = Math.max(minY, bestY - 2);
  const fy1 = Math.min(maxY, bestY + 2);

  for (let y = fy0; y <= fy1; y++) {
    for (let x = fx0; x <= fx1; x++) {
      const s = znccAt(imageData, template, tplEnergy, halfSize, x, y);
      if (s > bestScore) {
        bestScore = s;
        fineX = x;
        fineY = y;
      }
    }
  }

  // Субпиксельное параболическое уточнение по X и Y.
  let subX = fineX;
  let subY = fineY;
  if (fineX > minX && fineX < maxX) {
    const sl = znccAt(imageData, template, tplEnergy, halfSize, fineX - 1, fineY);
    const sr = znccAt(imageData, template, tplEnergy, halfSize, fineX + 1, fineY);
    subX = fineX + parabolicOffset(sl, bestScore, sr);
  }
  if (fineY > minY && fineY < maxY) {
    const su = znccAt(imageData, template, tplEnergy, halfSize, fineX, fineY - 1);
    const sd = znccAt(imageData, template, tplEnergy, halfSize, fineX, fineY + 1);
    subY = fineY + parabolicOffset(su, bestScore, sd);
  }

  return {
    x: Math.max(0, Math.min(w - 1, subX)),
    y: Math.max(0, Math.min(h - 1, subY)),
    score: Number.isFinite(bestScore) ? Math.max(-1, Math.min(1, bestScore)) : 0,
  };
}

/**
 * Сопровождает выбранный пользователем блин/втулку вперёд и назад по всем кадрам.
 * Отбрасывает слабые совпадения (score < 0.35), заменяя их прогнозом, и сглаживает серию.
 */
export function trackPlateOnFrames(
  capturedFrames: TrackableImageFrame[],
  seed: PlateSeed,
): PlateTrackPoint[] {
  if (!capturedFrames.length) return [];
  const seedIdx = Math.max(0, Math.min(capturedFrames.length - 1, seed.frameIndex ?? 0));
  const ref = capturedFrames[seedIdx];
  const minSide = Math.min(ref.width, ref.height);
  const halfSize = Math.max(
    6,
    Math.min(18, Math.round((seed.radiusNorm ?? 0.045) * minSide)),
  );
  const searchRadius = Math.max(14, Math.min(44, Math.round(minSide * 0.11)));

  const seedX = Math.max(0, Math.min(ref.width - 1, seed.xNorm * ref.width));
  const seedY = Math.max(0, Math.min(ref.height - 1, seed.yNorm * ref.height));
  const baseTemplate = extractPatch(ref.imageData, seedX, seedY, halfSize);

  const rawPoints = new Array<PlateTrackPoint>(capturedFrames.length);
  rawPoints[seedIdx] = {
    t: ref.t,
    xNorm: seedX / Math.max(1, ref.width),
    yNorm: seedY / Math.max(1, ref.height),
    score: 1,
  };

  const trackDirection = (dir: 1 | -1) => {
    let curX = seedX;
    let curY = seedY;
    let vx = 0;
    let vy = 0;
    const curTemplate = new Float32Array(baseTemplate);
    for (let i = seedIdx + dir; i >= 0 && i < capturedFrames.length; i += dir) {
      const f = capturedFrames[i];
      const predX = Math.max(0, Math.min(f.width - 1, curX + vx));
      const predY = Math.max(0, Math.min(f.height - 1, curY + vy));
      const hit = matchTemplateInWindow(f.imageData, curTemplate, halfSize, predX, predY, searchRadius);
      if (hit.score >= 0.35) {
        vx = (hit.x - curX) * 0.65 + vx * 0.35;
        vy = (hit.y - curY) * 0.65 + vy * 0.35;
        curX = hit.x;
        curY = hit.y;
        // Адаптивное обновление, заякоренное к базовому шаблону (без дрейфа).
        if (hit.score >= 0.78) {
          const fresh = extractPatch(f.imageData, hit.x, hit.y, halfSize);
          for (let j = 0; j < curTemplate.length; j++) {
            curTemplate[j] = baseTemplate[j] * 0.9 + fresh[j] * 0.1;
          }
        }
      } else {
        // При потере захвата удерживаем демпфированный прогноз, чтобы кривая не улетала на фон.
        vx *= 0.4;
        vy *= 0.4;
        curX = predX;
        curY = predY;
      }
      rawPoints[i] = {
        t: f.t,
        xNorm: Math.max(0, Math.min(1, curX / Math.max(1, f.width))),
        yNorm: Math.max(0, Math.min(1, curY / Math.max(1, f.height))),
        score: Math.round(hit.score * 100) / 100,
      };
    }
  };

  trackDirection(1);
  trackDirection(-1);

  const smX = smoothSeriesZeroPhase(rawPoints.map((p) => p.xNorm), 2);
  const smY = smoothSeriesZeroPhase(rawPoints.map((p) => p.yNorm), 2);
  return rawPoints.map((p, i) => ({
    ...p,
    xNorm: smX[i],
    yNorm: smY[i],
  }));
}

/** Оценивает качество сопровождения блина по средней корреляции и числу потерянных кадров. */
export function summarizePlateTrackQuality(track: PlateTrackPoint[]): {
  avgScore: number;
  lostCount: number;
  quality: 'high' | 'medium' | 'low';
} {
  if (!track.length) return { avgScore: 0, lostCount: 0, quality: 'low' };
  const sum = track.reduce((s, p) => s + p.score, 0);
  const avgScore = Math.round((sum / track.length) * 100) / 100;
  const lostCount = track.filter((p) => p.score < 0.35).length;
  const quality: 'high' | 'medium' | 'low' =
    avgScore >= 0.72 && lostCount <= Math.ceil(track.length * 0.1)
      ? 'high'
      : avgScore >= 0.48
        ? 'medium'
        : 'low';
  return { avgScore, lostCount, quality };
}

/**
 * Подменяет `barNorm` / `barPx` / `barSmooth` в кадрах BlazePose по ближайшему времени трека блина.
 * После этого `recomputePoseMetricsFromFrames` мгновенно пересчитает VBT, ROM, xLoop и срывы.
 */
export function applyPlateTrackToFrames(
  frames: AnalyzedVideoFrame[],
  track: PlateTrackPoint[],
  videoSize: { w: number; h: number },
): AnalyzedVideoFrame[] {
  if (!frames.length || !track.length) return frames;
  return frames.map((f) => {
    let best = track[0];
    let bestDiff = Math.abs(track[0].t - f.t);
    for (let i = 1; i < track.length; i++) {
      const diff = Math.abs(track[i].t - f.t);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = track[i];
      }
    }
    if (bestDiff > 0.25) return f;
    return {
      ...f,
      barNorm: { x: best.xNorm, y: best.yNorm },
      barSmooth: { x: best.xNorm, y: best.yNorm },
      barPx: { x: best.xNorm * videoSize.w, y: best.yNorm * videoSize.h },
    };
  });
}
