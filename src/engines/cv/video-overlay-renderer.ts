/**
 * video-overlay-renderer.ts — чистый Canvas 2D движок отрисовки разбора техники поверх видео.
 *
 * Рисует:
 * - точный `object-fit: contain` прямоугольник видео (без сдвигов на 9:16 и 16:9);
 * - скелет BlazePose (33 точки) с цветовой шкалой уверенности и подсветкой проблемных суставов;
 * - дуги углов суставов с контрастными бейджами (колено, таз, наклон корпуса, локоть, плечо, голеностоп);
 * - опорные линии: вертикальный отвес (середина стопы / старт грифа), горизонты плеч и таза;
 * - траекторию грифа с цветовой кодировкой скорости (зелёный / янтарный / красный),
 *   пунктиром на эксцентрике, маркером мёртвой точки и сравнением Rep 1 vs Rep N;
 * - линейку 2-точковой калибровки (диск 45 см) с зум-лупой под палец;
 * - компактный HUD с телеметрией и подсказками;
 * - 4-панельную PNG-карточку ключевых фаз (Старт / Низ / Мёртвая точка / Финиш).
 */
import { jointAngleDeg, type AnalyzedVideoFrame, type PoseLandmark, type RepSummary } from './pose-engine';
import { seekVideoTo } from './video-frame-sampler';
import { preferredVideoMime } from '../pro/trajectory-overlay.engine';

/** Пользовательская тренерская разметка (стиль OnForm) в нормализованных координатах видео 0..1. */
export type CoachMarkup =
  | { kind: 'line'; p1: { x: number; y: number }; p2: { x: number; y: number }; color?: string }
  | { kind: 'arrow'; p1: { x: number; y: number }; p2: { x: number; y: number }; color?: string }
  | { kind: 'circle'; center: { x: number; y: number }; radiusNorm: number; color?: string }
  | { kind: 'plumb'; x: number; color?: string }
  | { kind: 'horizon'; y: number; color?: string }
  | { kind: 'angle'; a: { x: number; y: number }; b: { x: number; y: number }; c: { x: number; y: number }; color?: string }
  | { kind: 'pen'; points: Array<{ x: number; y: number }>; color?: string };

export interface ContainRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OverlayLayerFlags {
  skeleton: boolean;
  angles: boolean;
  plumb: boolean;
  barPath: boolean;
  compareReps: boolean;
  hud: boolean;
  grid?: boolean;
  depthLine?: boolean;
  ghostSession?: boolean;
  comBalance?: boolean;
  velocityVector?: boolean;
}

export const DEFAULT_OVERLAY_LAYERS: OverlayLayerFlags = {
  skeleton: true,
  angles: true,
  plumb: true,
  barPath: true,
  compareReps: false,
  hud: true,
  grid: false,
  depthLine: true,
  ghostSession: false,
  comBalance: false,
  velocityVector: true,
};

/** Основные анатомические связи MediaPipe BlazePose (33 точки). */
export const POSE_CONNECTIONS: ReadonlyArray<[number, number]> = [
  // Плечевой и тазовый пояса
  [11, 12],
  [23, 24],
  // Торс
  [11, 23],
  [12, 24],
  // Левая рука
  [11, 13],
  [13, 15],
  [15, 19],
  // Правая рука
  [12, 14],
  [14, 16],
  [16, 20],
  // Левая нога
  [23, 25],
  [25, 27],
  [27, 29],
  [27, 31],
  [29, 31],
  // Правая нога
  [24, 26],
  [26, 28],
  [28, 30],
  [28, 32],
  [30, 32],
];

const C_OK = '#22c55e';
const C_MID = '#f59e0b';
const C_SLOW = '#ef4444';
const C_CYAN = '#38bdf8';
const C_PLUMB = 'rgba(248, 250, 252, 0.55)';
const C_DARK_BG = 'rgba(10, 14, 20, 0.82)';

/** Вычисляет прямоугольник видео внутри canvas с сохранением `object-fit: contain`. */
export function computeContainRect(
  canvasW: number,
  canvasH: number,
  videoW: number,
  videoH: number,
): ContainRect {
  if (canvasW <= 0 || canvasH <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  if (videoW <= 0 || videoH <= 0) return { x: 0, y: 0, w: canvasW, h: canvasH };
  const videoAspect = videoW / videoH;
  const canvasAspect = canvasW / canvasH;
  if (videoAspect > canvasAspect) {
    const h = canvasW / videoAspect;
    return { x: 0, y: (canvasH - h) / 2, w: canvasW, h };
  }
  const w = canvasH * videoAspect;
  return { x: (canvasW - w) / 2, y: 0, w, h: canvasH };
}

/** Быстрый поиск ближайшего распознанного кадра по времени `t`. */
export function findFrameAtTime(frames: AnalyzedVideoFrame[], t: number): AnalyzedVideoFrame | null {
  if (!frames.length) return null;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(frames[lo - 1].t - t) < Math.abs(frames[lo].t - t)) {
    return frames[lo - 1];
  }
  return frames[lo];
}

function toPx(rect: ContainRect, p: { x: number; y: number }): { x: number; y: number } {
  return { x: rect.x + p.x * rect.w, y: rect.y + p.y * rect.h };
}

function visOk(p: PoseLandmark | undefined, thr = 0.28): p is PoseLandmark {
  return Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= thr);
}

/** Цвет сегмента скорости относительно пиковой скорости повтора/подхода. */
export function velocityColor(vMs: number | null | undefined, peakMs: number): string {
  if (vMs == null || !Number.isFinite(vMs)) return C_CYAN;
  const absV = Math.abs(vMs);
  if (vMs < -0.05) return 'rgba(148, 163, 184, 0.72)'; // эксцентрика (серо-голубой пунктир)
  const denom = Math.max(0.25, peakMs);
  const ratio = absV / denom;
  if (ratio >= 0.7) return C_OK;
  if (ratio >= 0.4) return C_MID;
  return C_SLOW;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  fontSize = 11,
): void {
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const m = ctx.measureText(text);
  const padX = 6;
  const h = fontSize + 6;
  const w = m.width + padX * 2;
  const rx = x - w / 2;
  const ry = y - h / 2;
  ctx.fillStyle = C_DARK_BG;
  ctx.beginPath();
  roundRectPath(ctx, rx, ry, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** 1. Отрисовка скелета BlazePose (33 точки). */
export function drawSkeletonOverlay(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  landmarks: PoseLandmark[],
  opts?: { highlightJoints?: number[]; lineWidth?: number },
): void {
  if (!landmarks || landmarks.length < 29) return;
  const lw = opts?.lineWidth ?? 2.6;
  const hiSet = new Set(opts?.highlightJoints ?? []);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const [aIdx, bIdx] of POSE_CONNECTIONS) {
    const a = landmarks[aIdx];
    const b = landmarks[bIdx];
    if (!visOk(a, 0.25) || !visOk(b, 0.25)) continue;
    const pa = toPx(rect, a);
    const pb = toPx(rect, b);
    const minVis = Math.min(a.visibility ?? 1, b.visibility ?? 1);
    const isFaultBone = hiSet.has(aIdx) || hiSet.has(bIdx);

    ctx.strokeStyle = isFaultBone
      ? 'rgba(239, 68, 68, 0.92)'
      : minVis >= 0.65
        ? 'rgba(56, 189, 248, 0.9)'
        : 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = isFaultBone ? lw + 1 : lw;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  // Суставы
  const major = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
  for (const idx of major) {
    const p = landmarks[idx];
    if (!visOk(p, 0.25)) continue;
    const pt = toPx(rect, p);
    const isHi = hiSet.has(idx);
    ctx.fillStyle = isHi ? C_SLOW : '#0b0f14';
    ctx.strokeStyle = isHi ? '#fecaca' : '#38bdf8';
    ctx.lineWidth = isHi ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isHi ? 5.5 : 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** 2. Отрисовка дуг углов и бейджей °. */
function drawSingleArc(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  a: PoseLandmark | undefined,
  b: PoseLandmark | undefined,
  c: PoseLandmark | undefined,
  deg: number | null | undefined,
  color: string,
  labelOffsetX = 0,
): void {
  if (deg == null || !visOk(a) || !visOk(b) || !visOk(c)) return;
  const pa = toPx(rect, a);
  const pb = toPx(rect, b);
  const pc = toPx(rect, c);
  const ang1 = Math.atan2(pa.y - pb.y, pa.x - pb.x);
  const ang2 = Math.atan2(pc.y - pb.y, pc.x - pb.x);
  let delta = ang2 - ang1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;

  const r = Math.max(14, Math.min(26, Math.min(rect.w, rect.h) * 0.055));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pb.x, pb.y);
  ctx.arc(pb.x, pb.y, r, ang1, ang1 + delta, delta < 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(pb.x, pb.y, r, ang1, ang1 + delta, delta < 0);
  ctx.stroke();

  const midAng = ang1 + delta / 2;
  const lx = pb.x + Math.cos(midAng) * (r + 16) + labelOffsetX;
  const ly = pb.y + Math.sin(midAng) * (r + 14);
  drawPill(ctx, `${Math.round(deg)}°`, lx, ly, color, 10.5);
  ctx.restore();
}

export function drawAngleArcs(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  landmarks: PoseLandmark[],
  frame: Pick<AnalyzedVideoFrame, 'kneeDeg' | 'hipDeg' | 'trunkDeg' | 'elbowDeg' | 'ankleDeg' | 'activeSide'>,
): void {
  if (!landmarks || landmarks.length < 33) return;
  const right = frame.activeSide === 'right';
  const sh = landmarks[right ? 12 : 11];
  const el = landmarks[right ? 14 : 13];
  const wr = landmarks[right ? 16 : 15];
  const hp = landmarks[right ? 24 : 23];
  const kn = landmarks[right ? 26 : 25];
  const ak = landmarks[right ? 28 : 27];
  const ft = landmarks[right ? 32 : 31];

  const kneeCol = frame.kneeDeg != null && frame.kneeDeg <= 100 ? C_OK : C_CYAN;
  drawSingleArc(ctx, rect, hp, kn, ak, frame.kneeDeg, kneeCol);
  drawSingleArc(ctx, rect, sh, hp, kn, frame.hipDeg, C_MID);
  drawSingleArc(ctx, rect, sh, el, wr, frame.elbowDeg, C_CYAN);
  drawSingleArc(ctx, rect, kn, ak, ft, frame.ankleDeg, C_OK, 8);

  if (frame.trunkDeg != null && visOk(sh) && visOk(hp)) {
    const pHp = toPx(rect, hp);
    const trunkCol = frame.trunkDeg > 50 ? C_SLOW : frame.trunkDeg > 35 ? C_MID : C_OK;
    drawPill(ctx, `корп ${Math.round(frame.trunkDeg)}°`, pHp.x + (right ? -44 : 44), pHp.y - 22, trunkCol, 10);
  }
}

/** 3. Опорные линии: вертикальный отвес (midfoot / bar start) и уровни плеч/таза. */
export function drawReferenceLines(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  landmarks: PoseLandmark[],
  opts?: { plumbXNorm?: number | null },
): void {
  ctx.save();
  // Вертикальный отвес
  let plumbNorm: number | null = opts?.plumbXNorm ?? null;
  if (plumbNorm == null && landmarks?.length >= 33) {
    const la = landmarks[27], ra = landmarks[28], lt = landmarks[31], rt = landmarks[32];
    const pts: PoseLandmark[] = [];
    if (visOk(la)) pts.push(la);
    if (visOk(ra)) pts.push(ra);
    if (visOk(lt)) pts.push(lt);
    if (visOk(rt)) pts.push(rt);
    if (pts.length) plumbNorm = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  }
  if (plumbNorm != null) {
    const px = rect.x + plumbNorm * rect.w;
    ctx.strokeStyle = C_PLUMB;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(px, rect.y + 8);
    ctx.lineTo(px, rect.y + rect.h - 8);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ОТВЕС', px, rect.y + rect.h - 14);
  }

  // Горизонтальный уровень таза / плеч (фронтально виден перекос)
  if (landmarks?.length >= 25) {
    const drawLevel = (aIdx: number, bIdx: number, col: string) => {
      const a = landmarks[aIdx], b = landmarks[bIdx];
      if (!visOk(a) || !visOk(b)) return;
      const dx = Math.abs(a.x - b.x);
      if (dx < 0.08) return; // в профиль плечи/таз совпадают — уровень не информативен
      const pa = toPx(rect, a);
      const pb = toPx(rect, b);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(Math.min(pa.x, pb.x) - 10, (pa.y + pb.y) / 2);
      ctx.lineTo(Math.max(pa.x, pb.x) + 10, (pa.y + pb.y) / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    drawLevel(11, 12, 'rgba(56, 189, 248, 0.45)');
    drawLevel(23, 24, 'rgba(245, 158, 11, 0.45)');
  }
  ctx.restore();
}

/** 4. Траектория штанги/кисти с цветовой шкалой скорости и сравнением Rep 1 vs Rep N. */
export function drawBarPathOverlay(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  frames: AnalyzedVideoFrame[],
  currentTime: number,
  opts?: { reps?: RepSummary[]; compareReps?: boolean; drawFullPath?: boolean },
): void {
  const valid = frames.filter((f) => f.barSmooth || f.barNorm);
  if (valid.length < 2) return;

  const peakMs = Math.max(
    0.35,
    ...valid.map((f) => (f.velocityMs != null && f.velocityMs > 0 ? f.velocityMs : 0)),
  );
  const ptOf = (f: AnalyzedVideoFrame) => toPx(rect, (f.barSmooth || f.barNorm)!);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // При сравнении повторов — призрачная линия 1-го повтора (пунктир)
  if (opts?.compareReps && opts.reps && opts.reps.length >= 2) {
    const r1 = opts.reps[0];
    const r1Frames = valid.filter((f) => f.t >= r1.startT && f.t <= r1.endT);
    if (r1Frames.length >= 2) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      r1Frames.forEach((f, i) => {
        const p = ptOf(f);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Полный «призрачный» контур (бледный) + яркий пройденный хвост до currentTime
  const drawRange = opts?.drawFullPath ? valid : valid.filter((f) => f.t <= currentTime + 0.04);
  if (drawRange.length >= 2) {
    for (let i = 1; i < drawRange.length; i++) {
      const prev = drawRange[i - 1];
      const cur = drawRange[i];
      const p0 = ptOf(prev);
      const p1 = ptOf(cur);
      ctx.strokeStyle = velocityColor(cur.velocityMs, peakMs);
      ctx.lineWidth = cur.velocityMs != null && cur.velocityMs < -0.05 ? 2 : 3.4;
      if (cur.velocityMs != null && cur.velocityMs < -0.05) ctx.setLineDash([4, 4]);
      else ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Маркеры мёртвых точек (sticking points)
  if (opts?.reps?.length) {
    for (const rep of opts.reps) {
      if (rep.stickingT == null) continue;
      const sf = findFrameAtTime(valid, rep.stickingT);
      if (!sf) continue;
      const sp = ptOf(sf);
      ctx.save();
      ctx.fillStyle = C_SLOW;
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - 7);
      ctx.lineTo(sp.x + 7, sp.y);
      ctx.lineTo(sp.x, sp.y + 7);
      ctx.lineTo(sp.x - 7, sp.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawPill(ctx, `Срыв #${rep.repIndex}`, sp.x + 36, sp.y - 10, C_SLOW, 9.5);
    }
  }

  // Текущий бегунок грифа
  const cur = findFrameAtTime(valid, currentTime);
  if (cur) {
    const cp = ptOf(cur);
    const col = velocityColor(cur.velocityMs, peakMs);
    ctx.fillStyle = col;
    ctx.strokeStyle = '#0b0f14';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cp.x, cp.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** 5. Линейка 2-точковой калибровки (например, диск 45 см) + опциональная лупа. */
export function drawCalibrationRuler(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  p1Norm: { x: number; y: number } | null,
  p2Norm: { x: number; y: number } | null,
  knownCm = 45,
  sourceCanvas?: HTMLVideoElement | HTMLCanvasElement | null,
): void {
  if (!p1Norm && !p2Norm) return;
  ctx.save();
  if (p1Norm) {
    const a = toPx(rect, p1Norm);
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#0b0f14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (p1Norm && p2Norm) {
    const a = toPx(rect, p1Norm);
    const b = toPx(rect, p2Norm);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawPill(ctx, `${knownCm} см`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 16, '#fbbf24', 11);
  }
  // Зум-лупа в верхнем левом углу для точного попадания в край блина пальцем
  const focus = p2Norm || p1Norm;
  if (focus && sourceCanvas) {
    const r = 38;
    const lx = rect.x + r + 12;
    const ly = rect.y + r + 12;
    const sw =
      sourceCanvas instanceof HTMLVideoElement
        ? sourceCanvas.videoWidth || rect.w
        : sourceCanvas.width || rect.w;
    const sh =
      sourceCanvas instanceof HTMLVideoElement
        ? sourceCanvas.videoHeight || rect.h
        : sourceCanvas.height || rect.h;
    const cropR = Math.max(18, Math.min(sw, sh) * 0.08);
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.fillRect(lx - r, ly - r, r * 2, r * 2);
    try {
      ctx.drawImage(
        sourceCanvas,
        focus.x * sw - cropR,
        focus.y * sh - cropR,
        cropR * 2,
        cropR * 2,
        lx - r,
        ly - r,
        r * 2,
        r * 2,
      );
    } catch { /* ignore */ }
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(lx - 10, ly);
    ctx.lineTo(lx + 10, ly);
    ctx.moveTo(lx, ly - 10);
    ctx.lineTo(lx, ly + 10);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

const PHASE_RU: Record<string, string> = {
  concentric: 'ПОДЪЁМ',
  eccentric: 'ОПУСКАНИЕ',
  bottom: 'НИЗ',
  idle: 'ПАУЗА',
};

/** 6. Компактный телеметрический HUD поверх кадра. */
export function drawHudOverlay(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  frame: AnalyzedVideoFrame | null,
  opts?: { cue?: string | null; title?: string },
): void {
  if (!frame) return;
  ctx.save();
  const phaseLabel = PHASE_RU[frame.phase] || '';
  const velText =
    frame.velocityMs != null ? `${frame.velocityMs >= 0 ? '+' : ''}${frame.velocityMs.toFixed(2)} м/с` : '—';
  const angParts: string[] = [];
  if (frame.kneeDeg != null) angParts.push(`кол ${Math.round(frame.kneeDeg)}°`);
  if (frame.trunkDeg != null) angParts.push(`корп ${Math.round(frame.trunkDeg)}°`);
  if (frame.elbowDeg != null) angParts.push(`лок ${Math.round(frame.elbowDeg)}°`);

  const topText = [opts?.title, phaseLabel, velText].filter(Boolean).join(' · ');
  drawPill(ctx, topText, rect.x + rect.w / 2, rect.y + 18, frame.phase === 'concentric' ? C_OK : C_CYAN, 11);

  if (angParts.length) {
    drawPill(ctx, angParts.join(' · '), rect.x + rect.w / 2, rect.y + 42, 'rgba(148,163,184,0.8)', 10);
  }
  if (opts?.cue) {
    drawPill(ctx, opts.cue, rect.x + rect.w / 2, rect.y + rect.h - 26, C_MID, 10.5);
  }
  ctx.restore();
}

/** 6b. Сетка выравнивания камеры (6×6 + центральное перекрестие). */
export function drawReferenceGrid(ctx: CanvasRenderingContext2D, rect: ContainRect): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
  ctx.lineWidth = 1;
  const cols = 6;
  const rows = 6;
  for (let i = 1; i < cols; i++) {
    const x = rect.x + (rect.w * i) / cols;
    ctx.beginPath();
    ctx.moveTo(x, rect.y);
    ctx.lineTo(x, rect.y + rect.h);
    ctx.stroke();
  }
  for (let j = 1; j < rows; j++) {
    const y = rect.y + (rect.h * j) / rows;
    ctx.beginPath();
    ctx.moveTo(rect.x, y);
    ctx.lineTo(rect.x + rect.w, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.setLineDash([4, 4]);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  ctx.beginPath();
  ctx.moveTo(cx, rect.y);
  ctx.lineTo(cx, rect.y + rect.h);
  ctx.moveTo(rect.x, cy);
  ctx.lineTo(rect.x + rect.w, cy);
  ctx.stroke();
  ctx.restore();
}

/** 6c. Линия параллели приседа (уровень колена vs тазобедренная складка). */
export function drawSquatDepthLine(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  landmarks: PoseLandmark[],
  activeSide?: 'left' | 'right' | 'both',
): boolean {
  if (!landmarks || landmarks.length < 27) return false;
  const right = activeSide === 'right';
  const hp = landmarks[right ? 24 : 23];
  const kn = landmarks[right ? 26 : 25];
  if (!visOk(hp, 0.25) || !visOk(kn, 0.25)) return false;
  const pHip = toPx(rect, hp);
  const pKnee = toPx(rect, kn);
  const below = hp.y >= kn.y - 0.012;
  const col = below ? C_OK : C_MID;

  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(Math.max(rect.x + 8, pKnee.x - rect.w * 0.28), pKnee.y);
  ctx.lineTo(Math.min(rect.x + rect.w - 8, pKnee.x + rect.w * 0.28), pKnee.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = col;
  ctx.strokeStyle = '#0b0f14';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(pHip.x, pHip.y, 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (below) {
    drawPill(ctx, 'ПАРАЛЛЕЛЬ ✓', pKnee.x, pKnee.y + 18, C_OK, 9.5);
  }
  ctx.restore();
  return below;
}

/** 6d. Призрачная траектория прошлой/PR-сессии для визуального сравнения прогресса. */
export function drawGhostSessionPath(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  ghostTrail: Array<{ x: number; y: number }>,
): void {
  if (!ghostTrail || ghostTrail.length < 2) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([6, 5]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ghostTrail.forEach((pt, idx) => {
    const p = toPx(rect, pt);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  const first = toPx(rect, ghostTrail[0]);
  drawPill(ctx, 'PR / пред.', first.x + 34, first.y - 12, '#c084fc', 9.5);
  ctx.restore();
}

/** 6e. HUD для живой камеры (REC-таймер + живой угол + индикатор глубины). */
export function drawLiveCameraHud(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  landmarks: PoseLandmark[] | null,
  opts?: { recording?: boolean; elapsedSec?: number; activeSide?: 'left' | 'right' | 'both'; liveKneeDeg?: number | null },
): void {
  ctx.save();
  if (opts?.recording) {
    const s = Math.max(0, Math.floor(opts.elapsedSec ?? 0));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    drawPill(ctx, `● REC ${mm}:${ss}`, rect.x + 62, rect.y + 20, C_SLOW, 11);
  }
  if (landmarks && landmarks.length >= 29) {
    const below = drawSquatDepthLine(ctx, rect, landmarks, opts?.activeSide);
    if (opts?.liveKneeDeg != null) {
      drawPill(
        ctx,
        `Колено ${Math.round(opts.liveKneeDeg)}°${below ? ' ✓' : ''}`,
        rect.x + rect.w - 64,
        rect.y + 20,
        below ? C_OK : C_CYAN,
        11,
      );
    }
  }
  ctx.restore();
}

/** 6f. Отрисовка пользовательской тренерской разметки (линии, стрелки, круги, отвесы, горизонты, угломер). */
export function drawCoachMarkups(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  markups: CoachMarkup[],
  draftPts?: Array<{ x: number; y: number }>,
): void {
  if (!markups?.length && !draftPts?.length) return;
  const DEFAULT_MARK = '#facc15';
  const DEFAULT_ANGLE = '#e879f9';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const m of markups || []) {
    if (m.kind === 'line' || m.kind === 'arrow') {
      const col = m.color || DEFAULT_MARK;
      const a = toPx(rect, m.p1);
      const b = toPx(rect, m.p2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (m.kind === 'arrow') {
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const headLen = 12;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - headLen * Math.cos(ang - Math.PI / 6), b.y - headLen * Math.sin(ang - Math.PI / 6));
        ctx.lineTo(b.x - headLen * Math.cos(ang + Math.PI / 6), b.y - headLen * Math.sin(ang + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else {
        for (const pt of [a, b]) {
          ctx.fillStyle = col;
          ctx.strokeStyle = '#0b0f14';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (m.kind === 'circle') {
      const col = m.color || DEFAULT_MARK;
      const c = toPx(rect, m.center);
      const r = Math.max(8, m.radiusNorm * Math.min(rect.w, rect.h));
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.kind === 'plumb') {
      const col = m.color || DEFAULT_MARK;
      const px = rect.x + m.x * rect.w;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(px, rect.y + 6);
      ctx.lineTo(px, rect.y + rect.h - 6);
      ctx.stroke();
      ctx.setLineDash([]);
      drawPill(ctx, 'ВЕРТ.', px, rect.y + rect.h - 32, col, 9.5);
    } else if (m.kind === 'horizon') {
      const col = m.color || DEFAULT_MARK;
      const py = rect.y + m.y * rect.h;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(rect.x + 6, py);
      ctx.lineTo(rect.x + rect.w - 6, py);
      ctx.stroke();
      ctx.setLineDash([]);
      drawPill(ctx, 'ГОРИЗ.', rect.x + 36, py - 12, col, 9.5);
    } else if (m.kind === 'pen' && m.points.length >= 2) {
      const col = m.color || DEFAULT_MARK;
      const pts = m.points.map((p) => toPx(rect, p));
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    } else if (m.kind === 'angle') {
      const col = m.color || DEFAULT_ANGLE;
      const pa = toPx(rect, m.a);
      const pb = toPx(rect, m.b);
      const pc = toPx(rect, m.c);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.lineTo(pc.x, pc.y);
      ctx.stroke();
      const deg = jointAngleDeg(pa, pb, pc);
      const ang1 = Math.atan2(pa.y - pb.y, pa.x - pb.x);
      const ang2 = Math.atan2(pc.y - pb.y, pc.x - pb.x);
      let delta = ang2 - ang1;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const r = 22;
      ctx.beginPath();
      ctx.arc(pb.x, pb.y, r, ang1, ang1 + delta, delta < 0);
      ctx.stroke();
      const mid = ang1 + delta / 2;
      drawPill(ctx, `${deg.toFixed(0)}°`, pb.x + Math.cos(mid) * (r + 18), pb.y + Math.sin(mid) * (r + 16), col, 11);
      for (const pt of [pa, pb, pc]) {
        ctx.fillStyle = col;
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // Черновые точки, пока пользователь кликает 2-ю/3-ю точку разметки.
  if (draftPts && draftPts.length > 0) {
    const pxPts = draftPts.map((p) => toPx(rect, p));
    if (pxPts.length >= 2) {
      ctx.strokeStyle = DEFAULT_ANGLE;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pxPts[0].x, pxPts[0].y);
      for (let i = 1; i < pxPts.length; i++) ctx.lineTo(pxPts[i].x, pxPts[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const pt of pxPts) {
      ctx.fillStyle = DEFAULT_MARK;
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 6g. 2D Центр масс тела (Winter 2009) и проекция на середину стопы. */
export function drawComBalanceOverlay(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  frame: Pick<AnalyzedVideoFrame, 'comNorm' | 'landmarks'>,
): boolean {
  if (!frame.comNorm) return false;
  const com = toPx(rect, frame.comNorm);
  let footY = rect.y + rect.h - 14;
  let midfootXNorm: number | null = null;
  if (frame.landmarks?.length >= 33) {
    const la = frame.landmarks[27], ra = frame.landmarks[28], lt = frame.landmarks[31], rt = frame.landmarks[32];
    const pts = [la, ra, lt, rt].filter((p) => visOk(p, 0.25));
    if (pts.length) {
      footY = rect.y + Math.max(...pts.map((p) => p.y)) * rect.h;
      midfootXNorm = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    }
  }
  const balanced = midfootXNorm != null ? Math.abs(frame.comNorm.x - midfootXNorm) <= 0.045 : true;
  const col = balanced ? '#10b981' : '#f59e0b';

  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(com.x, com.y);
  ctx.lineTo(com.x, footY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Классический чёрно-белый/цветной маркер ЦМ.
  ctx.fillStyle = col;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(com.x, com.y, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0b0f14';
  ctx.beginPath();
  ctx.moveTo(com.x, com.y);
  ctx.arc(com.x, com.y, 6.5, 0, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(com.x, com.y);
  ctx.arc(com.x, com.y, 6.5, Math.PI, Math.PI * 1.5);
  ctx.closePath();
  ctx.fill();

  drawPill(ctx, balanced ? 'ЦМ ✓' : 'ЦМ →', com.x, footY - 10, col, 9.5);
  ctx.restore();
  return balanced;
}

/** 6h. Вектор мгновенной скорости грифа и линия перекоса (симметрия L/R). */
export function drawVelocityVectorAndTilt(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  frame: Pick<AnalyzedVideoFrame, 'barSmooth' | 'barNorm' | 'velocityMs' | 'barTiltDeg' | 'landmarks'>,
): void {
  ctx.save();
  const anchor = frame.barSmooth || frame.barNorm;
  if (anchor && frame.velocityMs != null && Math.abs(frame.velocityMs) >= 0.12) {
    const p0 = toPx(rect, anchor);
    const lenPx = Math.max(16, Math.min(72, Math.abs(frame.velocityMs) * 58));
    const dir = frame.velocityMs > 0 ? -1 : 1; // вверх = экранный Y минус
    const p1 = { x: p0.x, y: p0.y + dir * lenPx };
    const col = frame.velocityMs > 0 ? (frame.velocityMs >= 0.6 ? C_OK : C_MID) : 'rgba(148,163,184,0.85)';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p1.x - 6, p1.y - dir * 10);
    ctx.lineTo(p1.x + 6, p1.y - dir * 10);
    ctx.closePath();
    ctx.fill();
  }
  if (frame.barTiltDeg != null && Math.abs(frame.barTiltDeg) >= 2.5 && frame.landmarks?.length >= 17) {
    const lw = frame.landmarks[15];
    const rw = frame.landmarks[16];
    if (visOk(lw, 0.25) && visOk(rw, 0.25)) {
      const a = toPx(rect, lw);
      const b = toPx(rect, rw);
      const col = Math.abs(frame.barTiltDeg) >= 6 ? C_SLOW : C_MID;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      drawPill(ctx, `Перекос ${Math.abs(frame.barTiltDeg).toFixed(1)}°`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 16, col, 9.5);
    }
  }
  ctx.restore();
}

/** 6i. Круглая зум-лупа для точной калибровки диска и захвата центра блина. */
export function drawTouchLoupe(
  ctx: CanvasRenderingContext2D,
  rect: ContainRect,
  focusNorm: { x: number; y: number },
  sourceEl: HTMLVideoElement | HTMLCanvasElement,
  label?: string,
): void {
  const r = 40;
  const lx = rect.x + r + 12;
  const ly = rect.y + r + 12;
  const sw = sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth || rect.w : sourceEl.width || rect.w;
  const sh = sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight || rect.h : sourceEl.height || rect.h;
  const cropR = Math.max(18, Math.min(sw, sh) * 0.08);
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(lx - r, ly - r, r * 2, r * 2);
  try {
    ctx.drawImage(sourceEl, focusNorm.x * sw - cropR, focusNorm.y * sh - cropR, cropR * 2, cropR * 2, lx - r, ly - r, r * 2, r * 2);
  } catch { /* ignore */ }
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(lx - 10, ly);
  ctx.lineTo(lx + 10, ly);
  ctx.moveTo(lx, ly - 10);
  ctx.lineTo(lx, ly + 10);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(lx, ly, r, 0, Math.PI * 2);
  ctx.stroke();
  if (label) drawPill(ctx, label, lx, ly + r + 12, '#fbbf24', 9.5);
  ctx.restore();
}

function mirrorFrameX(f: AnalyzedVideoFrame): AnalyzedVideoFrame {
  return {
    ...f,
    landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })),
    barNorm: f.barNorm ? { x: 1 - f.barNorm.x, y: f.barNorm.y } : null,
    barSmooth: f.barSmooth ? { x: 1 - f.barSmooth.x, y: f.barSmooth.y } : f.barSmooth,
    comNorm: f.comNorm ? { x: 1 - f.comNorm.x, y: f.comNorm.y } : f.comNorm,
    barTiltDeg: f.barTiltDeg != null ? -f.barTiltDeg : f.barTiltDeg,
    hipTiltDeg: f.hipTiltDeg != null ? -f.hipTiltDeg : f.hipTiltDeg,
  };
}

function mirrorMarkupX(m: CoachMarkup): CoachMarkup {
  if (m.kind === 'line' || m.kind === 'arrow') {
    return { ...m, p1: { x: 1 - m.p1.x, y: m.p1.y }, p2: { x: 1 - m.p2.x, y: m.p2.y } };
  }
  if (m.kind === 'circle') {
    return { ...m, center: { x: 1 - m.center.x, y: m.center.y } };
  }
  if (m.kind === 'plumb') {
    return { ...m, x: 1 - m.x };
  }
  if (m.kind === 'angle') {
    return {
      ...m,
      a: { x: 1 - m.a.x, y: m.a.y },
      b: { x: 1 - m.b.x, y: m.b.y },
      c: { x: 1 - m.c.x, y: m.c.y },
    };
  }
  if (m.kind === 'pen') {
    return { ...m, points: m.points.map((p) => ({ x: 1 - p.x, y: p.y })) };
  }
  return m;
}

/** Единый вызов отрисовки всех активных слоёв на canvas. */
export function renderAnalysisOverlay(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  videoW: number,
  videoH: number,
  frames: AnalyzedVideoFrame[],
  currentTime: number,
  layers: OverlayLayerFlags,
  opts?: {
    reps?: RepSummary[];
    title?: string;
    cue?: string | null;
    highlightJoints?: number[];
    calibP1?: { x: number; y: number } | null;
    calibP2?: { x: number; y: number } | null;
    calibCm?: number;
    sourceEl?: HTMLVideoElement | HTMLCanvasElement | null;
    drawFullPath?: boolean;
    markups?: CoachMarkup[];
    draftMarkupPts?: Array<{ x: number; y: number }>;
    ghostTrail?: Array<{ x: number; y: number }>;
    /** Отражает координаты скелета, траектории и разметки по X (текст остаётся читаемым). */
    mirror?: boolean;
    /** Текущая позиция указателя (0..1) для живой зум-лупы в режимах калибровки / трека блина. */
    hoverNorm?: { x: number; y: number } | null;
    /** Если true — не очищает canvas (нужно при прожиге поверх кадра видео). */
    skipClear?: boolean;
  },
): ContainRect {
  if (!opts?.skipClear) ctx.clearRect(0, 0, canvasW, canvasH);
  const rect = computeContainRect(canvasW, canvasH, videoW, videoH);
  const mir = Boolean(opts?.mirror);
  const useFrames = mir ? frames.map(mirrorFrameX) : frames;
  const frame = findFrameAtTime(useFrames, currentTime);
  const useGhost = mir && opts?.ghostTrail ? opts.ghostTrail.map((p) => ({ x: 1 - p.x, y: p.y })) : opts?.ghostTrail;
  const useMarkups = mir && opts?.markups ? opts.markups.map(mirrorMarkupX) : opts?.markups;
  const useDraftPts =
    mir && opts?.draftMarkupPts ? opts.draftMarkupPts.map((p) => ({ x: 1 - p.x, y: p.y })) : opts?.draftMarkupPts;
  const useCalibP1 = mir && opts?.calibP1 ? { x: 1 - opts.calibP1.x, y: opts.calibP1.y } : opts?.calibP1 ?? null;
  const useCalibP2 = mir && opts?.calibP2 ? { x: 1 - opts.calibP2.x, y: opts.calibP2.y } : opts?.calibP2 ?? null;

  if (layers.grid) {
    drawReferenceGrid(ctx, rect);
  }
  if (layers.plumb) {
    const startBar = useFrames.find((f) => f.barSmooth || f.barNorm);
    drawReferenceLines(ctx, rect, frame?.landmarks ?? [], {
      plumbXNorm: startBar ? (startBar.barSmooth || startBar.barNorm)!.x : null,
    });
  }
  if (layers.depthLine && frame?.landmarks?.length) {
    drawSquatDepthLine(ctx, rect, frame.landmarks, frame.activeSide);
  }
  if (layers.ghostSession && useGhost?.length) {
    drawGhostSessionPath(ctx, rect, useGhost);
  }
  if (layers.barPath && useFrames.length >= 2) {
    drawBarPathOverlay(ctx, rect, useFrames, currentTime, {
      reps: opts?.reps,
      compareReps: layers.compareReps,
      drawFullPath: opts?.drawFullPath,
    });
  }
  if (layers.velocityVector && frame) {
    drawVelocityVectorAndTilt(ctx, rect, frame);
  }
  if (layers.comBalance && frame) {
    drawComBalanceOverlay(ctx, rect, frame);
  }
  if (layers.skeleton && frame?.landmarks?.length) {
    drawSkeletonOverlay(ctx, rect, frame.landmarks, { highlightJoints: opts?.highlightJoints });
  }
  if (layers.angles && frame?.landmarks?.length) {
    drawAngleArcs(ctx, rect, frame.landmarks, frame);
  }
  if (useMarkups?.length || useDraftPts?.length) {
    drawCoachMarkups(ctx, rect, useMarkups ?? [], useDraftPts);
  }
  if (layers.hud && frame) {
    drawHudOverlay(ctx, rect, frame, { title: opts?.title, cue: opts?.cue });
  }
  if (useCalibP1 || useCalibP2) {
    drawCalibrationRuler(ctx, rect, useCalibP1, useCalibP2, opts?.calibCm ?? 45, opts?.sourceEl);
  } else if (opts?.hoverNorm && opts?.sourceEl) {
    const focus = mir ? { x: 1 - opts.hoverNorm.x, y: opts.hoverNorm.y } : opts.hoverNorm;
    drawTouchLoupe(ctx, rect, focus, opts.sourceEl);
  }
  return rect;
}

/** 7b. Экспорт одного текущего стоп-кадра с полным оверлеем (PNG высокого разрешения). */
export async function renderCurrentFramePng(
  video: HTMLVideoElement,
  frames: AnalyzedVideoFrame[],
  reps: RepSummary[],
  layers: OverlayLayerFlags,
  currentTime: number,
  opts?: {
    title?: string;
    cue?: string | null;
    markups?: CoachMarkup[];
    highlightJoints?: number[];
    ghostTrail?: Array<{ x: number; y: number }>;
    mirror?: boolean;
    maxDim?: number;
  },
): Promise<Blob | null> {
  if (!video || typeof document === 'undefined') return null;
  const vw = video.videoWidth || 360;
  const vh = video.videoHeight || 640;
  const maxDim = opts?.maxDim ?? 1080;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const w = Math.max(2, Math.round(vw * scale));
  const h = Math.max(2, Math.round(vh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    if (opts?.mirror) {
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, w, h);
    }
  } catch {
    ctx.fillStyle = '#0b0f14';
    ctx.fillRect(0, 0, w, h);
  }
  renderAnalysisOverlay(ctx, w, h, w, h, frames, currentTime, layers, {
    reps,
    title: opts?.title,
    cue: opts?.cue,
    markups: opts?.markups,
    highlightJoints: opts?.highlightJoints,
    ghostTrail: opts?.ghostTrail,
    mirror: opts?.mirror,
    skipClear: true,
  });
  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/**
 * 7. Генерирует 4-панельную PNG-карточку ключевых фаз (Старт / Низ / Срыв / Финиш)
 * со скелетом, дугами углов, траекторией и метриками для сохранения/отправки.
 */
export async function renderKeyframesSummaryPng(
  video: HTMLVideoElement,
  frames: AnalyzedVideoFrame[],
  reps: RepSummary[],
  opts?: { title?: string; footer?: string; markups?: CoachMarkup[]; scoreText?: string; ghostTrail?: Array<{ x: number; y: number }> },
): Promise<Blob | null> {
  if (!frames.length || !Number.isFinite(video.duration) || video.duration <= 0) return null;
  const r0 = reps[0];
  const keyframes: Array<{ label: string; t: number }> = r0
    ? [
        { label: 'Старт', t: r0.startT },
        { label: 'Низ', t: r0.bottomT },
        { label: 'Мёртвая точка', t: r0.stickingT ?? (r0.bottomT + r0.endT) / 2 },
        { label: 'Финиш', t: r0.endT },
      ]
    : [
        { label: 'Кадр 1', t: frames[0].t },
        { label: 'Кадр 2', t: frames[Math.floor(frames.length * 0.33)].t },
        { label: 'Кадр 3', t: frames[Math.floor(frames.length * 0.66)].t },
        { label: 'Финиш', t: frames[frames.length - 1].t },
      ];

  const tileW = 360;
  const tileH = 420;
  const headerH = 52;
  const footerH = 44;
  const gap = 8;
  const outW = tileW * 2 + gap * 3;
  const outH = headerH + tileH * 2 + gap * 3 + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0b0f14';
  ctx.fillRect(0, 0, outW, outH);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText(opts?.title || 'Видео-разбор техники', gap + 4, 34);
  if (opts?.scoreText) {
    drawPill(ctx, opts.scoreText, outW - 96, 26, C_OK, 13);
  }

  const prevTime = video.currentTime;
  const vw = video.videoWidth || 360;
  const vh = video.videoHeight || 640;

  for (let i = 0; i < keyframes.length; i++) {
    const kf = keyframes[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const tx = gap + col * (tileW + gap);
    const ty = headerH + gap + row * (tileH + gap);

    // eslint-disable-next-line no-await-in-loop
    await seekVideoTo(video, kf.t, 600);
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, tx, ty, tileW, tileH, 10);
    ctx.clip();
    ctx.fillStyle = '#111827';
    ctx.fillRect(tx, ty, tileW, tileH);

    const rect = computeContainRect(tileW, tileH, vw, vh);
    const shiftedRect = { x: tx + rect.x, y: ty + rect.y, w: rect.w, h: rect.h };
    try {
      ctx.drawImage(video, shiftedRect.x, shiftedRect.y, shiftedRect.w, shiftedRect.h);
    } catch { /* ignore */ }

    const frame = findFrameAtTime(frames, kf.t);
    drawReferenceLines(ctx, shiftedRect, frame?.landmarks ?? []);
    if (opts?.ghostTrail?.length) drawGhostSessionPath(ctx, shiftedRect, opts.ghostTrail);
    drawBarPathOverlay(ctx, shiftedRect, frames, kf.t, { reps, drawFullPath: i === 3 });
    if (frame?.landmarks?.length) {
      drawSkeletonOverlay(ctx, shiftedRect, frame.landmarks);
      drawAngleArcs(ctx, shiftedRect, frame.landmarks, frame);
    }
    if (opts?.markups?.length) {
      drawCoachMarkups(ctx, shiftedRect, opts.markups);
    }
    drawPill(ctx, `${kf.label} · ${kf.t.toFixed(2)}с`, tx + tileW / 2, ty + 20, C_CYAN, 12);
    ctx.restore();
  }

  try { video.currentTime = prevTime; } catch { /* ignore */ }
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(opts?.footer || 'Разбор сгенерирован локально · 2D-оценка (не LPT)', gap + 4, outH - 16);

  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/**
 * 8. Экспортирует аннотированное видео (MP4/WebM) с ПОЛНЫМ наложением поверх кадров:
 * скелет BlazePose, дуги углов, вертикальный отвес, цветная траектория скорости,
 * маркеры срыва, пользовательская тренерская разметка и HUD-телеметрия.
 */
export async function exportAnnotatedVideo(
  file: Blob | string,
  frames: AnalyzedVideoFrame[],
  reps: RepSummary[],
  layers: OverlayLayerFlags,
  opts?: {
    title?: string;
    cue?: string | null;
    markups?: CoachMarkup[];
    highlightJoints?: number[];
    ghostTrail?: Array<{ x: number; y: number }>;
    trimStart?: number;
    trimEnd?: number;
    mirror?: boolean;
    maxDim?: number;
    onProgress?: (pct: number) => void;
  },
): Promise<{ blob: Blob; mime: string } | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (!frames.length || !file) return null;
  if (typeof file !== 'string' && (typeof file.size !== 'number' || file.size === 0)) return null;
  const MR = (window as unknown as { MediaRecorder?: new (s: MediaStream, o?: { mimeType?: string }) => MediaRecorder }).MediaRecorder;
  if (typeof MR !== 'function') return null;
  const URLRef = (globalThis as unknown as { URL?: typeof URL }).URL;
  if (!URLRef) return null;

  const container = preferredVideoMime();
  const ownsUrl = typeof file !== 'string';
  if (ownsUrl && typeof URLRef.createObjectURL !== 'function') return null;
  const url = ownsUrl ? URLRef.createObjectURL(file) : file;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  let stream: MediaStream | null = null;
  let rec: MediaRecorder | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const ok = () => { if (!settled) { settled = true; resolve(); } };
      const fail = () => { if (!settled) { settled = true; reject(new Error('video-decode')); } };
      video.onloadedmetadata = ok;
      video.onloadeddata = ok;
      video.onerror = fail;
      setTimeout(fail, 8000);
    });
    if (!(video.videoWidth > 0) || !(video.videoHeight > 0)) return null;

    const maxDim = opts?.maxDim ?? 720;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(2, Math.round((video.videoWidth * scale) / 2) * 2);
    const h = Math.max(2, Math.round((video.videoHeight * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (typeof (canvas as any).captureStream !== 'function') return null;

    stream = (canvas as unknown as { captureStream: (fps?: number) => MediaStream }).captureStream(30);
    try {
      rec = new MR(stream, { mimeType: container.mime });
    } catch {
      try {
        rec = new MR(stream);
      } catch {
        return null;
      }
    }

    const recActive = rec;
    const chunks: Blob[] = [];
    recActive.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const done = new Promise<Blob | null>((resolve) => {
      recActive.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: recActive.mimeType || container.mime }) : null);
      recActive.onerror = () => resolve(null);
    });

    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const tStart = opts?.trimStart != null && opts.trimStart > 0 && opts.trimStart < dur ? opts.trimStart : 0;
    const tEnd = opts?.trimEnd != null && opts.trimEnd > tStart + 0.05 ? Math.min(dur, opts.trimEnd) : dur;
    const span = Math.max(0.1, tEnd - tStart);

    if (tStart > 0) {
      await seekVideoTo(video, tStart, 600);
    }

    const drawTick = () => {
      try {
        if (opts?.mirror) {
          ctx.save();
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(video, 0, 0, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(video, 0, 0, w, h);
        }
      } catch {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
      }
      renderAnalysisOverlay(ctx, w, h, w, h, frames, video.currentTime || 0, layers, {
        reps,
        title: opts?.title,
        cue: opts?.cue,
        markups: opts?.markups,
        highlightJoints: opts?.highlightJoints,
        ghostTrail: opts?.ghostTrail,
        mirror: opts?.mirror,
        skipClear: true,
      });
      const pct = Math.min(99, Math.max(0, Math.round((((video.currentTime || 0) - tStart) / span) * 100)));
      opts?.onProgress?.(pct);
    };

    recActive.start();
    await video.play();
    await new Promise<void>((resolve) => {
      const tick = () => {
        const curT = video.currentTime || 0;
        if (video.ended || video.paused || (opts?.trimEnd != null && curT >= tEnd)) {
          drawTick();
          try { video.pause(); } catch { /* ignore */ }
          resolve();
          return;
        }
        drawTick();
        if (typeof (video as any).requestVideoFrameCallback === 'function') {
          (video as any).requestVideoFrameCallback(() => tick());
        } else {
          setTimeout(tick, 33);
        }
      };
      tick();
    });
    recActive.stop();
    const blob = await done;
    opts?.onProgress?.(100);
    if (!blob) return null;
    return { blob, mime: blob.type || container.mime };
  } catch {
    try {
      if (rec && rec.state !== 'inactive') rec.stop();
    } catch {}
    return null;
  } finally {
    try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
    try { video.pause(); } catch {}
    try { video.removeAttribute('src'); video.load(); } catch {}
    if (ownsUrl) {
      try { URLRef.revokeObjectURL(url); } catch {}
    }
  }
}
