/**
 * BiomechanicsVideoOverlay.ts — чистые функции чёткого оверлея для live-камеры (Live VBT),
 * записи burn-in и сцены видеоразбора:
 *  - скелет по 14 парам MediaPipe Pose (33 точки) в два слоя: тёмная подложка + яркая линия;
 *  - точки суставов (ключевые — янтарные, остальные — светлые) с тёмным контуром;
 *  - подписи углов (колено / ТБС / голеностоп / локоть / плечо) в тёмных капсулах со знаком °;
 *  - вертикальная ось, линия грифа, траектория, линия пола;
 *  - статусная плашка, чипы (повтор/скорость/дефекты/время) и метрики кадра;
 *  - честная заглушка «Поза не распознана — встаньте в кадр полностью» без выдуманных линий.
 *
 * Только CanvasRenderingContext2D и чистые вычисления: без DOM, таймеров, случайных величин и системных часов.
 */
import { angleAt } from '../../../engines/biomechanics/kinematics';
import { pick, type Locale } from '../../../data/interactions-labels';

export interface OverlayPoint {
  x: number;
  y: number;
}

export interface OverlayLandmark {
  x: number;
  y: number;
  visibility?: number;
  presence?: number;
  z?: number;
}

export type OverlayTone = 'info' | 'good' | 'warn' | 'danger';

export interface OverlayStatus {
  title: string;
  detail?: string;
  tone?: OverlayTone;
}

export interface OverlayChip {
  text: string;
  tone?: OverlayTone;
}

export interface OverlayMetric {
  label: string;
  value: string;
}

export interface OverlaySourceSize {
  width: number;
  height: number;
}

export interface PoseOverlayOptions {
  landmarks?: ReadonlyArray<OverlayLandmark | null | undefined> | null;
  width: number;
  height: number;
  /** Исходный кадр (px): координаты landmarks нормированы в его системе, на канвас вписываются contain-fit. */
  sourceSize?: OverlaySourceSize | null;
  /** Зеркалирование по X (фронтальная камера / зеркало). environment-камера не зеркалится. */
  mirrorX?: boolean;
  showSkeleton?: boolean;
  showAngles?: boolean;
  showJoints?: boolean;
  /** Доп. множитель размера линий/текста (по умолчанию авто по размеру кадра). */
  uiScale?: number;
  /** Вертикальная ось (нормированный x исходного кадра). */
  axisX?: number | null;
  /** Линия пола (нормированный y исходного кадра). */
  floorY?: number | null;
  /** Гриф: нормированная точка + полуширина линии в px канваса. */
  bar?: { x: number; y: number; halfWidthPx?: number } | null;
  /** Траектория грифа/запястий (нормированные точки). */
  trail?: ReadonlyArray<OverlayPoint> | null;
  status?: OverlayStatus | null;
  chips?: ReadonlyArray<OverlayChip> | null;
  metrics?: ReadonlyArray<OverlayMetric> | null;
  /** Заглушка, когда поза не распознана. */
  waitingText?: string;
  waitingHint?: string;
  /** Рисовать уголки-рамку по краям кадра. */
  showFrame?: boolean;
  /** Локаль подписей углов и заглушки; по умолчанию RU (прежний вывод байт-в-байт). */
  locale?: Locale;
  /**
   * Нумерованные узлы скелета MediaPipe (0, 11–16, 23–32) рядом с точками `showJoints`:
   * маленькие контрастные метки с номером узла. По умолчанию выключено — прежний вывод байт-в-байт.
   */
  showNumbers?: boolean;
  /** Рисовать цветные дуги углов на ключевых суставах (опционально, по умолчанию выключено). */
  showAngleArcs?: boolean;
  /** Слой «Факт → Правка» поверх канваса (live/burn-in, опционально). */
  whatIf?: PoseOverlayWhatIfOptions | null;
}

export interface PoseOverlayWhatIfOptions {
  /** Призрачная фактическая поза (OriginalTrack, нормированные координаты 0..1). */
  ghostPose?: ReadonlyArray<OverlayLandmark | null | undefined> | null;
  /** Правленая поза (EditedTrack, нормированные координаты 0..1). */
  editedPose?: ReadonlyArray<OverlayLandmark | null | undefined> | null;
  /** Сплайн траектории грифа (нормированные координаты 0..1). */
  barSpline?: ReadonlyArray<OverlayPoint> | null;
}

export interface AngleArcGeometry {
  startRad: number;
  endRad: number;
  midRad: number;
  sweepDeg: number;
  radius: number;
  /** SVG path только внешней дуги. */
  arcPath: string;
  /** SVG path замкнутого сектора (центр → дуга → центр). */
  wedgePath: string;
  /** Позиция для бейджа угла вдоль биссектрисы. */
  labelX: number;
  labelY: number;
}

export interface SparklinePoint {
  tMs: number;
  heightCm: number;
  velocityMps: number;
}

export type WlPhaseKey = 'first_pull' | 'transition' | 'second_pull' | 'turnover' | 'catch';

export interface WlPhaseSegment {
  name: WlPhaseKey;
  startFrameIdx: number;
  endFrameIdx: number;
}

export const WL_PHASE_COLORS: Readonly<Record<WlPhaseKey, string>> = {
  first_pull: '#38bdf8',
  transition: '#a78bfa',
  second_pull: '#f5b942',
  turnover: '#f472b6',
  catch: '#34d399',
};

export interface WlSegmentedPath {
  name: WlPhaseKey;
  color: string;
  path: string;
  pointCount: number;
}

/**
 * Разбивает траекторию грифа на 5 цветных фаз тяжёлой атлетики (S-кривая):
 * 1st Pull → Transition/Scoop → 2nd Pull → Turnover → Catch.
 * Если фазы не переданы явно, применяет детерминированную пропорциональную разбивку по индексам.
 */
export function segmentBarPathByWlPhases(
  points: ReadonlyArray<OverlayPoint | null | undefined>,
  phases?: ReadonlyArray<WlPhaseSegment> | null,
): WlSegmentedPath[] {
  const n = points.length;
  if (n < 2) return [];
  const defaultSpans: WlPhaseSegment[] = [
    { name: 'first_pull', startFrameIdx: 0, endFrameIdx: Math.max(1, Math.round((n - 1) * 0.25)) },
    {
      name: 'transition',
      startFrameIdx: Math.max(0, Math.round((n - 1) * 0.25)),
      endFrameIdx: Math.max(1, Math.round((n - 1) * 0.42)),
    },
    {
      name: 'second_pull',
      startFrameIdx: Math.max(0, Math.round((n - 1) * 0.42)),
      endFrameIdx: Math.max(1, Math.round((n - 1) * 0.65)),
    },
    {
      name: 'turnover',
      startFrameIdx: Math.max(0, Math.round((n - 1) * 0.65)),
      endFrameIdx: Math.max(1, Math.round((n - 1) * 0.82)),
    },
    { name: 'catch', startFrameIdx: Math.max(0, Math.round((n - 1) * 0.82)), endFrameIdx: n - 1 },
  ];
  const spans = phases && phases.length > 0 ? phases : defaultSpans;
  const out: WlSegmentedPath[] = [];
  for (const sp of spans) {
    const start = Math.max(0, Math.min(n - 1, Math.floor(sp.startFrameIdx)));
    const end = Math.max(start, Math.min(n - 1, Math.ceil(sp.endFrameIdx)));
    let d = '';
    let count = 0;
    for (let i = start; i <= end; i += 1) {
      const p = points[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      d += `${d ? ' L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      count += 1;
    }
    if (count >= 2) {
      out.push({
        name: sp.name,
        color: WL_PHASE_COLORS[sp.name] ?? '#38bdf8',
        path: d,
        pointCount: count,
      });
    }
  }
  return out;
}

export type CameraFramingStatusKind = 'ok' | 'too_close' | 'too_far' | 'off_center' | 'no_pose';

export interface CameraFramingStatus {
  status: CameraFramingStatusKind;
  heightRatio: number;
  centerOffsetPct: number;
}

/**
 * Оценивает кадрирование силуэта атлета для Smart Camera Level & Framing Guide (ТЗ §5.1).
 */
export function computeCameraFramingStatus(
  landmarks: ReadonlyArray<OverlayLandmark | null | undefined> | null | undefined,
): CameraFramingStatus {
  if (!Array.isArray(landmarks) || landmarks.length < 29) {
    return { status: 'no_pose', heightRatio: 0, centerOffsetPct: 0 };
  }
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let visible = 0;
  for (const idx of [0, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
    const p = validLandmarkAt(landmarks, idx);
    if (!p) continue;
    visible += 1;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }
  if (visible < 4 || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return { status: 'no_pose', heightRatio: 0, centerOffsetPct: 0 };
  }
  const heightRatio = Math.max(0, Math.min(1, maxY - minY));
  const midX = (minX + maxX) / 2;
  const centerOffsetPct = Math.round((midX - 0.5) * 100);
  if (heightRatio > 0.9 || minY < 0.04 || maxY > 0.97) {
    return { status: 'too_close', heightRatio, centerOffsetPct };
  }
  if (heightRatio < 0.42) {
    return { status: 'too_far', heightRatio, centerOffsetPct };
  }
  if (Math.abs(centerOffsetPct) > 22) {
    return { status: 'off_center', heightRatio, centerOffsetPct };
  }
  return { status: 'ok', heightRatio, centerOffsetPct };
}

/**
 * Отрисовка Smart Camera Level & Framing Guide на Canvas 2D (live/burn-in).
 */
export function drawCameraGuideOverlay(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    tiltDeg?: number;
    framing?: CameraFramingStatus;
    locale?: Locale;
    uiScale?: number;
  },
): void {
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 640;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 360;
  const ui =
    typeof opts.uiScale === 'number' && Number.isFinite(opts.uiScale) && opts.uiScale > 0
      ? opts.uiScale
      : Math.max(1, Math.min(1.6, Math.max(width, height) / 720));
  const tilt = typeof opts.tiltDeg === 'number' && Number.isFinite(opts.tiltDeg) ? clamp(opts.tiltDeg, -25, 25) : 0;
  const tone =
    Math.abs(tilt) <= 2 ? OVERLAY_COLORS.good : Math.abs(tilt) <= 5 ? OVERLAY_COLORS.warn : OVERLAY_COLORS.danger;
  const boxW = Math.round(width * 0.42);
  const boxH = Math.round(height * 0.82);
  const bx = Math.round((width - boxW) / 2);
  const by = Math.round((height - boxH) / 2);

  ctx.save();
  setDash(ctx, [Math.round(8 * ui), Math.round(6 * ui)]);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = Math.max(1.5, 1.8 * ui);
  roundRectPath(ctx, bx, by, boxW, boxH, Math.round(12 * ui));
  ctx.stroke();
  setDash(ctx, []);

  // Горизонтальный уровень инклинометра.
  const cx = width / 2;
  const cy = height / 2;
  const halfLen = Math.round(Math.min(width * 0.16, 86 * ui));
  const rad = (tilt * Math.PI) / 180;
  ctx.strokeStyle = tone;
  ctx.lineWidth = Math.max(2, 2.4 * ui);
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(rad) * halfLen, cy - Math.sin(rad) * halfLen);
  ctx.lineTo(cx + Math.cos(rad) * halfLen, cy + Math.sin(rad) * halfLen);
  ctx.stroke();
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(4, 4.5 * ui), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Геометрия сектора угла A–B–C (внутренний угол 0..180°): подходит и для SVG, и для Canvas.
 * Возвращает `null` при вырожденных лучах.
 */
export function computeAngleArcGeometry(
  a: OverlayPoint,
  b: OverlayPoint,
  c: OverlayPoint,
  radius = 22,
): AngleArcGeometry | null {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 < 1e-4 || n2 < 1e-4 || !Number.isFinite(radius) || radius <= 0) return null;
  const a1 = Math.atan2(v1y, v1x);
  const a2 = Math.atan2(v2y, v2x);
  let delta = a2 - a1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const startRad = a1;
  const endRad = a1 + delta;
  const midRad = a1 + delta / 2;
  const sweepDeg = Math.abs((delta * 180) / Math.PI);
  const r = Math.min(radius, Math.max(8, Math.min(n1, n2) * 0.65));
  const sx = b.x + Math.cos(startRad) * r;
  const sy = b.y + Math.sin(startRad) * r;
  const ex = b.x + Math.cos(endRad) * r;
  const ey = b.y + Math.sin(endRad) * r;
  const sweepFlag = delta >= 0 ? 1 : 0;
  const arcPath = `M${sx.toFixed(1)} ${sy.toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweepFlag} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  const wedgePath = `M${b.x.toFixed(1)} ${b.y.toFixed(1)} L${sx.toFixed(1)} ${sy.toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweepFlag} ${ex.toFixed(1)} ${ey.toFixed(1)} Z`;
  const labelR = r + 14;
  return {
    startRad,
    endRad,
    midRad,
    sweepDeg,
    radius: r,
    arcPath,
    wedgePath,
    labelX: b.x + Math.cos(midRad) * labelR,
    labelY: b.y + Math.sin(midRad) * labelR,
  };
}

/**
 * Сплайн Catmull-Rom через 2..N контрольных узлов (точно проходит через каждый узел).
 * Возвращает плотный массив точек и SVG `d` path.
 */
export function sampleSplinePoints2D(
  points: ReadonlyArray<OverlayPoint>,
  samplesPerSegment = 10,
): { points: OverlayPoint[]; path: string } {
  const clean = points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (clean.length === 0) return { points: [], path: '' };
  if (clean.length === 1) {
    return { points: [{ ...clean[0] }], path: `M${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)}` };
  }
  if (clean.length === 2) {
    return {
      points: [{ ...clean[0] }, { ...clean[1] }],
      path: `M${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)} L${clean[1].x.toFixed(1)} ${clean[1].y.toFixed(1)}`,
    };
  }
  const steps = Math.max(2, Math.min(24, Math.round(samplesPerSegment)));
  const out: OverlayPoint[] = [];
  for (let i = 0; i < clean.length - 1; i += 1) {
    const p0 = clean[Math.max(0, i - 1)];
    const p1 = clean[i];
    const p2 = clean[i + 1];
    const p3 = clean[Math.min(clean.length - 1, i + 2)];
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  const last = clean[clean.length - 1];
  out.push({ x: last.x, y: last.y });
  const path = out.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
  return { points: out, path };
}

/**
 * Вычисляет ряд «высота над минимумом (см) + скорость (м/с)» для компактных графиков docs/2.
 * Без случайных чисел и без внешних зависимостей.
 */
export function computeSparklineSeries(
  frames: ReadonlyArray<{ tMs?: number; barYCm?: number; barVyMps?: number }> | null | undefined,
): SparklinePoint[] {
  if (!Array.isArray(frames) || frames.length === 0) return [];
  let minY = Infinity;
  for (const f of frames) {
    if (typeof f?.barYCm === 'number' && Number.isFinite(f.barYCm)) {
      if (f.barYCm < minY) minY = f.barYCm;
    }
  }
  const baseY = Number.isFinite(minY) ? minY : 0;
  return frames.map((f, idx) => ({
    tMs: typeof f?.tMs === 'number' && Number.isFinite(f.tMs) ? f.tMs : idx,
    heightCm: typeof f?.barYCm === 'number' && Number.isFinite(f.barYCm) ? Math.max(0, f.barYCm - baseY) : 0,
    velocityMps: typeof f?.barVyMps === 'number' && Number.isFinite(f.barVyMps) ? f.barVyMps : 0,
  }));
}

/**
 * Отрисовка слоя «Факт → Правка» (призрачная фактическая поза + правленая поза + сплайн грифа)
 * на Canvas 2D для live/burn-in. Не изменяет входные данные.
 */
export function drawWhatIfOverlay(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    sourceSize?: OverlaySourceSize | null;
    mirrorX?: boolean;
    uiScale?: number;
    whatIf: PoseOverlayWhatIfOptions;
  },
): void {
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 640;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 360;
  const ui =
    typeof opts.uiScale === 'number' && Number.isFinite(opts.uiScale) && opts.uiScale > 0
      ? opts.uiScale
      : Math.max(1, Math.min(1.6, Math.max(width, height) / 720));
  const sourceW = opts.sourceSize && opts.sourceSize.width > 0 ? opts.sourceSize.width : width;
  const sourceH = opts.sourceSize && opts.sourceSize.height > 0 ? opts.sourceSize.height : height;
  const fit = containFitRect(width, height, sourceW, sourceH);
  const mirror = !!opts.mirrorX;
  const mapX = (nx: number) => fit.x + (mirror ? 1 - nx : nx) * fit.w;
  const mapY = (ny: number) => fit.y + ny * fit.h;

  const drawSkeleton = (
    pose: ReadonlyArray<OverlayLandmark | null | undefined> | null | undefined,
    stroke: string,
    lineW: number,
    dash: number[],
  ) => {
    if (!Array.isArray(pose) || pose.length < 29) return;
    ctx.save();
    setDash(ctx, dash);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [a, b] of POSE_OVERLAY_PAIRS) {
      const p1 = validLandmarkAt(pose, a);
      const p2 = validLandmarkAt(pose, b);
      if (!p1 || !p2) continue;
      ctx.moveTo(mapX(p1.x), mapY(p1.y));
      ctx.lineTo(mapX(p2.x), mapY(p2.y));
    }
    ctx.stroke();
    ctx.restore();
    setDash(ctx, []);
  };

  drawSkeleton(opts.whatIf.ghostPose, 'rgba(230, 240, 255, 0.5)', Math.max(2, 2.2 * ui), [5 * ui, 5 * ui]);
  drawSkeleton(opts.whatIf.editedPose, OVERLAY_COLORS.joint, Math.max(3, 3.2 * ui), []);

  const splineRaw = Array.isArray(opts.whatIf.barSpline)
    ? opts.whatIf.barSpline
        .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
        .map((p) => ({ x: mapX(p.x), y: mapY(p.y) }))
    : [];
  if (splineRaw.length >= 2) {
    const sampled = sampleSplinePoints2D(splineRaw, 10);
    ctx.save();
    ctx.strokeStyle = OVERLAY_COLORS.backdrop;
    ctx.lineWidth = Math.max(4.5, 5 * ui);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    sampled.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(2.2, 2.6 * ui);
    ctx.beginPath();
    sampled.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();
    ctx.restore();
  }
}

export interface OverlayAngleLabel {
  key: 'knee' | 'hip' | 'ankle' | 'elbow' | 'shoulder';
  side: 'LEFT' | 'RIGHT';
  valueDeg: number;
  label: string;
  jointIndex: number;
}

export interface PoseOverlayResult {
  hasPose: boolean;
  segments: number;
  joints: number;
  angles: OverlayAngleLabel[];
  lineWidth: number;
  scale: number;
  /** Сколько номеров узлов нарисовано (только при `showNumbers: true`). */
  numbersDrawn?: number;
}

/** 14 пар MediaPipe Pose (33 точки): плечи–локти–запястья, торс, ТБС–колени–лодыжки, голова–шея. */
export const POSE_OVERLAY_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [0, 11],
  [0, 12],
];

export const OVERLAY_WAITING_TEXT = 'Поза не распознана — встаньте в кадр полностью';
export const OVERLAY_WAITING_HINT = 'Виден весь силуэт, ровный свет, камера на 2.5–3 м';
/** EN-варианты заглушки (RU-дефолт — OVERLAY_WAITING_TEXT / OVERLAY_WAITING_HINT). */
export const OVERLAY_WAITING_TEXT_EN = 'Pose not recognized — stand fully in frame';
export const OVERLAY_WAITING_HINT_EN = 'Full silhouette visible, even light, camera at 2.5–3 m';

/** Палитра оверлея: тёмная подложка + яркие линии/текст (контраст на любом видео). */
export const OVERLAY_COLORS = {
  backdrop: 'rgba(2, 8, 20, 0.92)',
  plate: 'rgba(5, 11, 22, 0.88)',
  plateStrong: 'rgba(5, 11, 22, 0.92)',
  text: '#f8fafc',
  muted: '#cbd5e1',
  dim: '#94a3b8',
  skeleton: '#38bdf8',
  skeletonSoft: 'rgba(56, 189, 248, 0.55)',
  joint: '#f5b942',
  jointMinor: '#e6f0ff',
  cyan: '#38bdf8',
  good: '#34d399',
  warn: '#f5b942',
  danger: '#ef4444',
  trail: '#f5b942',
} as const;

const VIS_THRESHOLD = 0.5;

/** Ключевые суставы для акцентных маркеров. */
const KEY_JOINTS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]);

/** Узлы MediaPipe, которые нумеруются при `showNumbers: true`: голова, руки, таз, ноги, стопы. */
const NUMBERED_JOINTS = new Set([0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);

/** Contain-fit прямоугольник исходного кадра в канвасе назначения. */
export function containFitRect(
  width: number,
  height: number,
  srcWidth: number,
  srcHeight: number,
): { x: number; y: number; w: number; h: number; scale: number } {
  const w = Number.isFinite(width) && width > 0 ? width : 640;
  const h = Number.isFinite(height) && height > 0 ? height : 360;
  const sw = Number.isFinite(srcWidth) && srcWidth > 0 ? srcWidth : w;
  const sh = Number.isFinite(srcHeight) && srcHeight > 0 ? srcHeight : h;
  const scale = Math.min(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh, scale };
}

interface ValidLandmark {
  x: number;
  y: number;
  vis: number;
}

function validLandmarkAt(
  landmarks: ReadonlyArray<OverlayLandmark | null | undefined> | null | undefined,
  index: number,
): ValidLandmark | null {
  if (!Array.isArray(landmarks)) return null;
  const p = landmarks[index];
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  const vis = typeof p.visibility === 'number' && Number.isFinite(p.visibility) ? p.visibility : 1;
  if (vis < VIS_THRESHOLD) return null;
  return { x: p.x, y: p.y, vis };
}

/**
 * Углы для подписей на кадре. Формула та же, что в kinematics.angleAt /
 * computeJointAngles: aspect-corrected пиксельные координаты кадра (x·w, y·h).
 * Показываем одну (более видимую) сторону; прямые руки (локоть ≥150°) не подписываем.
 */
export function computeOverlayAngles(
  landmarks: ReadonlyArray<OverlayLandmark | null | undefined> | null | undefined,
  frameWidth: number,
  frameHeight: number,
  locale: Locale = 'ru',
): OverlayAngleLabel[] {
  const fw = Number.isFinite(frameWidth) && frameWidth > 0 ? frameWidth : 640;
  const fh = Number.isFinite(frameHeight) && frameHeight > 0 ? frameHeight : 360;
  const lmks = Array.isArray(landmarks) ? landmarks : [];
  const angleOf = (aIdx: number, bIdx: number, cIdx: number): number | null => {
    const a = validLandmarkAt(lmks, aIdx);
    const b = validLandmarkAt(lmks, bIdx);
    const c = validLandmarkAt(lmks, cIdx);
    if (!a || !b || !c) return null;
    const v = angleAt({ x: a.x * fw, y: a.y * fh }, { x: b.x * fw, y: b.y * fh }, { x: c.x * fw, y: c.y * fh });
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const sideScore = (side: 'LEFT' | 'RIGHT'): number => {
    const idx = side === 'LEFT' ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28];
    let sum = 0;
    for (const i of idx) {
      const p = validLandmarkAt(lmks, i);
      if (p) sum += p.vis;
    }
    return sum;
  };
  const sides: Array<'LEFT' | 'RIGHT'> =
    sideScore('LEFT') >= sideScore('RIGHT') ? ['LEFT', 'RIGHT'] : ['RIGHT', 'LEFT'];
  const out: OverlayAngleLabel[] = [];
  const push = (
    key: OverlayAngleLabel['key'],
    prefix: string,
    value: number,
    side: 'LEFT' | 'RIGHT',
    jointIndex: number,
  ) => {
    const rounded = Math.round(value);
    out.push({ key, side, valueDeg: rounded, label: `${prefix} ${rounded}°`, jointIndex });
  };
  const trySide = (
    key: OverlayAngleLabel['key'],
    prefix: string,
    jointIndexFor: (side: 'LEFT' | 'RIGHT') => number,
    triples: (side: 'LEFT' | 'RIGHT') => Array<[number, number, number]>,
    accept?: (deg: number) => boolean,
  ): { side: 'LEFT' | 'RIGHT'; deg: number } | null => {
    for (const side of sides) {
      for (const [a, b, c] of triples(side)) {
        const v = angleOf(a, b, c);
        if (v == null) continue;
        if (accept && !accept(v)) continue;
        push(key, prefix, v, side, jointIndexFor(side));
        return { side, deg: v };
      }
    }
    return null;
  };

  trySide(
    'knee',
    pick(locale, 'Колено', 'Knee'),
    (s) => (s === 'LEFT' ? 25 : 26),
    (s) => (s === 'LEFT' ? [[23, 25, 27]] : [[24, 26, 28]]),
  );
  trySide(
    'hip',
    pick(locale, 'ТБС', 'Hip'),
    (s) => (s === 'LEFT' ? 23 : 24),
    (s) => (s === 'LEFT' ? [[11, 23, 25]] : [[12, 24, 26]]),
  );
  trySide(
    'ankle',
    pick(locale, 'Голеностоп', 'Ankle'),
    (s) => (s === 'LEFT' ? 27 : 28),
    (s) =>
      s === 'LEFT'
        ? [
            [25, 27, 31],
            [25, 27, 29],
          ]
        : [
            [26, 28, 32],
            [26, 28, 30],
          ],
  );
  // Локоть/плечо подписываем только для согнутой руки в рабочем диапазоне (жим/тяга):
  // прямые руки (≥150°) и предельно острые углы (<40°, как правило, артефакт 2D-позы) не шумим в кадре.
  const armRange = (deg: number) => deg >= 40 && deg < 150;
  const elbow = trySide(
    'elbow',
    pick(locale, 'Локоть', 'Elbow'),
    (s) => (s === 'LEFT' ? 13 : 14),
    (s) => (s === 'LEFT' ? [[11, 13, 15]] : [[12, 14, 16]]),
    armRange,
  );
  if (elbow) {
    trySide(
      'shoulder',
      pick(locale, 'Плечо', 'Shoulder'),
      (s) => (s === 'LEFT' ? 11 : 12),
      (s) => (s === 'LEFT' ? [[23, 11, 13]] : [[24, 12, 14]]),
      armRange,
    );
  }
  return out;
}

interface OverlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface OverlayCanvasState {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  ui: number;
  fontFamily: string;
  margin: number;
  placed: OverlayRect[];
}

function measureText(ctx: CanvasRenderingContext2D, text: string): number {
  try {
    const m = typeof ctx.measureText === 'function' ? ctx.measureText(text) : null;
    const w = m && typeof m.width === 'number' && Number.isFinite(m.width) ? m.width : 0;
    return w > 0 ? w : Math.max(0, text.length * 7);
  } catch {
    return Math.max(0, text.length * 7);
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = String(text ?? '')
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && measureText(ctx, next) > maxWidth && lines.length < maxLines - 1) {
      lines.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

function setDash(ctx: CanvasRenderingContext2D, dash: number[]): void {
  const anyCtx = ctx as unknown as { setLineDash?: (segments: number[]) => void };
  if (typeof anyCtx.setLineDash === 'function') anyCtx.setLineDash(dash);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const rr = Math.max(0, Math.min(radius, w / 2, h / 2));
  const anyCtx = ctx as unknown as { arcTo?: CanvasRenderingContext2D['arcTo'] };
  ctx.beginPath();
  if (rr <= 0 || typeof anyCtx.arcTo !== 'function') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function fillPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
  border?: string,
  borderWidth = 1,
): void {
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = Math.max(1, borderWidth);
    ctx.stroke();
  }
}

function toneColor(tone?: OverlayTone): string {
  if (tone === 'good') return OVERLAY_COLORS.good;
  if (tone === 'warn') return OVERLAY_COLORS.warn;
  if (tone === 'danger') return OVERLAY_COLORS.danger;
  return OVERLAY_COLORS.cyan;
}

function rectsOverlap(a: OverlayRect, b: OverlayRect, pad = 2): boolean {
  return !(a.x + a.w + pad <= b.x || b.x + b.w + pad <= a.x || a.y + a.h + pad <= b.y || b.y + b.h + pad <= a.y);
}

function clamp(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo;
  return Math.min(hi, Math.max(lo, v));
}

/** Уголки-рамка по краям кадра (рисуются прямоугольниками, без path-линий). */
function drawFrameCorners(g: OverlayCanvasState, color: string): void {
  const { ctx, width, height, ui } = g;
  const inset = Math.max(6, Math.round(8 * ui));
  const len = Math.min(Math.round(42 * ui), width * 0.08, height * 0.12);
  const thick = Math.max(3, Math.round(3 * ui));
  ctx.save();
  ctx.fillStyle = color;
  // Левый верхний и правый верхний.
  ctx.fillRect(inset, inset, len, thick);
  ctx.fillRect(inset, inset, thick, len);
  ctx.fillRect(width - inset - len, inset, len, thick);
  ctx.fillRect(width - inset - thick, inset, thick, len);
  // Левый нижний и правый нижний.
  ctx.fillRect(inset, height - inset - thick, len, thick);
  ctx.fillRect(inset, height - inset - len, thick, len);
  ctx.fillRect(width - inset - len, height - inset - thick, len, thick);
  ctx.fillRect(width - inset - thick, height - inset - len, thick, len);
  ctx.restore();
}

function drawWaitingStub(
  g: OverlayCanvasState,
  text: string,
  hint: string,
  regionTop = 0,
  regionBottom = g.height,
): void {
  const { ctx, width, height, ui, fontFamily, margin } = g;
  const titlePx = Math.max(15, Math.round(16 * ui));
  const hintPx = Math.max(12, Math.round(12.5 * ui));
  const padX = Math.round(16 * ui);
  const padY = Math.round(14 * ui);
  const maxBoxW = Math.min(width - margin * 4, Math.round(640 * Math.min(1.4, ui)));
  const textMaxW = Math.max(120, maxBoxW - padX * 2);
  ctx.save();
  ctx.font = `800 ${titlePx}px ${fontFamily}`;
  const titleLines = wrapLines(ctx, text, textMaxW, 2);
  const titleW = Math.max(...titleLines.map((l) => measureText(ctx, l)), 0);
  ctx.font = `600 ${hintPx}px ${fontFamily}`;
  const hintLines = wrapLines(ctx, hint, textMaxW, 2);
  const hintW = Math.max(...hintLines.map((l) => measureText(ctx, l)), 0);
  const boxW = Math.min(width - margin * 2, Math.max(Math.round(180 * ui), titleW, hintW) + padX * 2);
  const titleLineH = Math.round(titlePx * 1.32);
  const hintLineH = Math.round(hintPx * 1.36);
  const gap = hintLines.length ? Math.round(6 * ui) : 0;
  const boxH = padY * 2 + titleLineH * titleLines.length + gap + hintLineH * hintLines.length;
  const bx = Math.round((width - boxW) / 2);
  // Центрируем в свободной области ниже HUD, чтобы заглушка не перекрывала статус/чипы на 390px.
  const top = Math.max(0, Math.min(regionTop, height));
  const bottom = Math.max(top, Math.min(regionBottom, height));
  const centered = Math.round(top + (bottom - top - boxH) / 2);
  const by = Math.max(top, Math.min(Math.max(top, bottom - boxH), centered));
  fillPanel(
    ctx,
    bx,
    by,
    boxW,
    boxH,
    Math.round(12 * ui),
    OVERLAY_COLORS.plateStrong,
    OVERLAY_COLORS.warn,
    Math.max(2, Math.round(2 * ui)),
  );
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = OVERLAY_COLORS.warn;
  ctx.font = `800 ${titlePx}px ${fontFamily}`;
  let y = by + padY + titleLineH / 2;
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, y);
    y += titleLineH;
  }
  if (hintLines.length) {
    let hy = y + gap + hintLineH / 2;
    ctx.fillStyle = OVERLAY_COLORS.text;
    ctx.font = `600 ${hintPx}px ${fontFamily}`;
    for (const line of hintLines) {
      ctx.fillText(line, width / 2, hy);
      hy += hintLineH;
    }
  }
  ctx.restore();
  g.placed.push({ x: bx, y: by, w: boxW, h: boxH });
}

function drawStatusPlate(
  g: OverlayCanvasState,
  status: OverlayStatus,
  topPoint: OverlayPoint | null,
  titlePx: number,
  detailPx: number,
  reserveW = 0,
): OverlayRect | null {
  const { ctx, width, height, ui, fontFamily, margin } = g;
  const title = String(status.title ?? '').trim();
  const detail = String(status.detail ?? '').trim();
  if (!title && !detail) return null;
  const tone = toneColor(status.tone);
  const padX = Math.round(11 * ui);
  const padY = Math.round(8 * ui);
  // Оставляем место под чипы на противоположной стороне, чтобы плашки не перекрывались.
  const availableW = Math.max(Math.round(160 * ui), width - margin * 2 - Math.max(0, reserveW));
  const maxTextW = Math.max(100, Math.min(availableW - padX * 2, width * 0.82));
  ctx.save();
  ctx.font = `800 ${titlePx}px ${fontFamily}`;
  const titleLines = title ? wrapLines(ctx, title, maxTextW, 2) : [];
  const titleW = Math.max(...titleLines.map((l) => measureText(ctx, l)), 0);
  ctx.font = `600 ${detailPx}px ${fontFamily}`;
  const detailLines = detail ? wrapLines(ctx, detail, maxTextW, 3) : [];
  const detailW = Math.max(...detailLines.map((l) => measureText(ctx, l)), 0);
  const boxW = Math.min(availableW, Math.ceil(Math.max(titleW, detailW)) + padX * 2);
  const titleLineH = Math.round(titlePx * 1.28);
  const detailLineH = Math.round(detailPx * 1.34);
  const gap = titleLines.length && detailLines.length ? Math.round(4 * ui) : 0;
  // Высота по фактическим строкам (перенос зависит от шрифта и ширины).
  const boxH = padY * 2 + titleLineH * titleLines.length + gap + detailLineH * detailLines.length;
  // Не перекрываем голову/плечи: если верх тела слева — плашка справа, иначе слева.
  const topOnLeft = !!topPoint && topPoint.x < width * 0.5 && topPoint.y < height * 0.5;
  const bx = topOnLeft ? Math.max(margin, width - margin - boxW) : margin;
  const by = margin;
  fillPanel(ctx, bx, by, boxW, boxH, Math.round(10 * ui), OVERLAY_COLORS.plate, tone, Math.max(2, Math.round(2 * ui)));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${titlePx}px ${fontFamily}`;
  ctx.fillStyle = tone;
  let y = by + padY + titleLineH / 2;
  for (const line of titleLines) {
    ctx.fillText(line, bx + padX, y);
    y += titleLineH;
  }
  if (detailLines.length) {
    y += gap;
    ctx.font = `600 ${detailPx}px ${fontFamily}`;
    ctx.fillStyle = OVERLAY_COLORS.text;
    for (const line of detailLines) {
      ctx.fillText(line, bx + padX, y + detailLineH / 2);
      y += detailLineH;
    }
  }
  ctx.restore();
  const rect = { x: bx, y: by, w: boxW, h: boxH };
  g.placed.push(rect);
  return rect;
}

function drawChips(
  g: OverlayCanvasState,
  chips: ReadonlyArray<OverlayChip>,
  preferRight: boolean,
  topY: number,
  chipPx: number,
): void {
  const { ctx, width, height, ui, fontFamily, margin } = g;
  if (!chips.length) return;
  const padX = Math.round(9 * ui);
  const padY = Math.round(5 * ui);
  const dotR = Math.max(2.5, 3 * ui);
  const dotGap = Math.round(9 * ui);
  const gapY = Math.round(5 * ui);
  ctx.save();
  ctx.font = `700 ${chipPx}px ${fontFamily}`;
  let y = topY;
  for (const chip of chips) {
    const text = String(chip.text ?? '').trim();
    if (!text) continue;
    const tw = measureText(ctx, text);
    const boxW = Math.min(width - margin * 2, Math.ceil(tw) + padX * 2 + dotGap);
    const boxH = Math.max(Math.round(chipPx + padY * 2), Math.round(24 * ui));
    if (y + boxH > height - margin) break;
    const bx = preferRight ? Math.max(margin, width - margin - boxW) : margin;
    const rect = { x: bx, y, w: boxW, h: boxH };
    const tone = toneColor(chip.tone);
    fillPanel(
      ctx,
      bx,
      y,
      boxW,
      boxH,
      Math.round(8 * ui),
      OVERLAY_COLORS.plate,
      tone,
      Math.max(1.5, Math.round(1.5 * ui)),
    );
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.arc(bx + padX + dotR, y + boxH / 2, dotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = OVERLAY_COLORS.text;
    ctx.font = `700 ${chipPx}px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + padX + dotGap + dotR * 0.4, y + boxH / 2);
    g.placed.push(rect);
    y += boxH + gapY;
  }
  ctx.restore();
}

function drawMetrics(
  g: OverlayCanvasState,
  metrics: ReadonlyArray<OverlayMetric>,
  labelPx: number,
  valuePx: number,
): void {
  const { ctx, width, height, ui, fontFamily, margin } = g;
  if (!metrics.length) return;
  const padX = Math.round(9 * ui);
  const padY = Math.round(5 * ui);
  const gapX = Math.round(6 * ui);
  const gapY = Math.round(5 * ui);
  const itemH = Math.max(Math.round(valuePx + padY * 2 + 2 * ui), Math.round(28 * ui));
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const rows: Array<Array<{ textW: number; label: string; value: string; labelW: number }>> = [];
  let row: Array<{ textW: number; label: string; value: string; labelW: number }> = [];
  let rowW = 0;
  const maxW = width - margin * 2;
  for (const m of metrics) {
    const label = String(m.label ?? '').trim();
    const value = String(m.value ?? '').trim();
    if (!label && !value) continue;
    ctx.font = `600 ${labelPx}px ${fontFamily}`;
    const labelW = label ? measureText(ctx, label) : 0;
    ctx.font = `800 ${valuePx}px ${fontFamily}`;
    const valueW = value ? measureText(ctx, value) : 0;
    const textW = labelW + (label && value ? Math.round(5 * ui) : 0) + valueW;
    const boxW = Math.ceil(textW) + padX * 2;
    if (row.length && rowW + gapX + boxW > maxW) {
      rows.push(row);
      row = [];
      rowW = 0;
    }
    row.push({ textW: boxW, label, value, labelW });
    rowW += (row.length > 1 ? gapX : 0) + boxW;
  }
  if (row.length) rows.push(row);
  let yBase = height - margin - rows.length * itemH - (rows.length - 1) * gapY;
  for (const r of rows) {
    let x = margin;
    for (const item of r) {
      const boxW = item.textW;
      fillPanel(
        ctx,
        x,
        yBase,
        boxW,
        itemH,
        Math.round(8 * ui),
        OVERLAY_COLORS.plate,
        OVERLAY_COLORS.skeletonSoft,
        Math.max(1.5, Math.round(1.5 * ui)),
      );
      let tx = x + padX;
      if (item.label) {
        ctx.font = `600 ${labelPx}px ${fontFamily}`;
        ctx.fillStyle = OVERLAY_COLORS.muted;
        ctx.fillText(item.label, tx, yBase + itemH / 2);
        tx += item.labelW + Math.round(5 * ui);
      }
      if (item.value) {
        ctx.font = `800 ${valuePx}px ${fontFamily}`;
        ctx.fillStyle = OVERLAY_COLORS.text;
        ctx.fillText(item.value, tx, yBase + itemH / 2);
      }
      g.placed.push({ x, y: yBase, w: boxW, h: itemH });
      x += boxW + gapX;
    }
    yBase += itemH + gapY;
  }
  ctx.restore();
}

function drawAngleLabels(
  g: OverlayCanvasState,
  angles: OverlayAngleLabel[],
  jointPoint: (index: number) => OverlayPoint | null,
  labelPx: number,
  bodyCenterX: number,
): void {
  const { ctx, width, height, ui, fontFamily, margin } = g;
  if (!angles.length) return;
  const padX = Math.round(7 * ui);
  const boxH = Math.max(Math.round(labelPx + 8 * ui), Math.round(22 * ui));
  const gap = Math.round(10 * ui);
  ctx.save();
  ctx.font = `800 ${labelPx}px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const a of angles) {
    const anchor = jointPoint(a.jointIndex);
    if (!anchor) continue;
    const text = a.label;
    const tw = measureText(ctx, text);
    const boxW = Math.ceil(tw) + padX * 2;
    const preferRight = anchor.x >= bodyCenterX;
    const cand: Array<{ x: number; y: number }> = preferRight
      ? [
          { x: anchor.x + gap, y: anchor.y - boxH - gap * 0.35 },
          { x: anchor.x - gap - boxW, y: anchor.y - boxH - gap * 0.35 },
          { x: anchor.x + gap, y: anchor.y + gap * 0.35 },
          { x: anchor.x - gap - boxW, y: anchor.y + gap * 0.35 },
          { x: anchor.x + gap, y: anchor.y - boxH / 2 },
          { x: anchor.x - gap - boxW, y: anchor.y - boxH / 2 },
        ]
      : [
          { x: anchor.x - gap - boxW, y: anchor.y - boxH - gap * 0.35 },
          { x: anchor.x + gap, y: anchor.y - boxH - gap * 0.35 },
          { x: anchor.x - gap - boxW, y: anchor.y + gap * 0.35 },
          { x: anchor.x + gap, y: anchor.y + gap * 0.35 },
          { x: anchor.x - gap - boxW, y: anchor.y - boxH / 2 },
          { x: anchor.x + gap, y: anchor.y - boxH / 2 },
        ];
    let chosen: OverlayRect | null = null;
    for (const c of cand) {
      const rect = {
        x: clamp(Math.round(c.x), margin, Math.max(margin, width - margin - boxW)),
        y: clamp(Math.round(c.y), margin, Math.max(margin, height - margin - boxH)),
        w: boxW,
        h: boxH,
      };
      if (!g.placed.some((p) => rectsOverlap(rect, p, 3))) {
        chosen = rect;
        break;
      }
    }
    if (!chosen) {
      const c = cand[0];
      chosen = {
        x: clamp(Math.round(c.x), margin, Math.max(margin, width - margin - boxW)),
        y: clamp(Math.round(c.y), margin, Math.max(margin, height - margin - boxH)),
        w: boxW,
        h: boxH,
      };
    }
    fillPanel(
      ctx,
      chosen.x,
      chosen.y,
      chosen.w,
      chosen.h,
      Math.round(7 * ui),
      OVERLAY_COLORS.plateStrong,
      OVERLAY_COLORS.cyan,
      Math.max(1.5, Math.round(1.5 * ui)),
    );
    ctx.fillStyle = OVERLAY_COLORS.text;
    ctx.font = `800 ${labelPx}px ${fontFamily}`;
    ctx.fillText(text, chosen.x + padX, chosen.y + chosen.h / 2);
    g.placed.push(chosen);
  }
  ctx.restore();
}

/** Маленькие контрастные метки с номерами узлов рядом с точками (не поверх подписей углов). */
function drawJointNumbers(
  g: OverlayCanvasState,
  joints: ReadonlyArray<{ index: number; x: number; y: number; key: boolean }>,
  fontPx: number,
): number {
  const { ctx, width, height, ui, fontFamily, margin } = g;
  const targets = joints.filter((j) => NUMBERED_JOINTS.has(j.index));
  if (!targets.length) return 0;
  const padX = Math.max(2, Math.round(2.4 * ui));
  const padY = Math.max(1, Math.round(1.1 * ui));
  const boxH = Math.max(fontPx + padY * 2, Math.round(12 * ui));
  const off = Math.max(8, Math.round(10 * ui));
  let drawn = 0;
  ctx.save();
  ctx.font = `700 ${fontPx}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const j of targets) {
    const text = String(j.index);
    const tw = Math.max(fontPx * 0.62, measureText(ctx, text));
    const boxW = Math.ceil(tw) + padX * 2;
    const candidates: Array<{ x: number; y: number }> = [
      { x: j.x + off, y: j.y - off - boxH / 2 },
      { x: j.x - off - boxW, y: j.y - off - boxH / 2 },
      { x: j.x + off, y: j.y + off - boxH / 2 },
      { x: j.x - off - boxW, y: j.y + off - boxH / 2 },
    ];
    let chosen: OverlayRect | null = null;
    for (const c of candidates) {
      const rect = {
        x: clamp(Math.round(c.x), margin, Math.max(margin, width - margin - boxW)),
        y: clamp(Math.round(c.y), margin, Math.max(margin, height - margin - boxH)),
        w: boxW,
        h: boxH,
      };
      if (!g.placed.some((p) => rectsOverlap(rect, p, 1))) {
        chosen = rect;
        break;
      }
    }
    if (!chosen) {
      const c = candidates[0];
      chosen = {
        x: clamp(Math.round(c.x), margin, Math.max(margin, width - margin - boxW)),
        y: clamp(Math.round(c.y), margin, Math.max(margin, height - margin - boxH)),
        w: boxW,
        h: boxH,
      };
    }
    fillPanel(
      ctx,
      chosen.x,
      chosen.y,
      chosen.w,
      chosen.h,
      Math.max(3, Math.round(3.5 * ui)),
      OVERLAY_COLORS.plateStrong,
      OVERLAY_COLORS.skeletonSoft,
      1,
    );
    ctx.fillStyle = OVERLAY_COLORS.text;
    ctx.font = `700 ${fontPx}px ${fontFamily}`;
    ctx.fillText(text, chosen.x + chosen.w / 2, chosen.y + chosen.h / 2);
    g.placed.push(chosen);
    drawn += 1;
  }
  ctx.restore();
  return drawn;
}

/**
 * Единый рендер оверлея позы/метрик поверх уже нарисованного кадра (live-камера, burn-in, сцена).
 * Возвращает сводку (есть ли поза, число сегментов/точек/подписей, толщина линий).
 */
export function drawPoseOverlay(ctx: CanvasRenderingContext2D, opts: PoseOverlayOptions): PoseOverlayResult {
  const locale: Locale = opts.locale ?? 'ru';
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 640;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 360;
  const ui =
    typeof opts.uiScale === 'number' && Number.isFinite(opts.uiScale) && opts.uiScale > 0
      ? opts.uiScale
      : Math.max(1, Math.min(1.6, Math.max(width, height) / 720));
  const fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const lineW = Math.max(3, Math.round(4 * ui));
  const underW = lineW + Math.max(3, Math.round(3 * ui));
  const jointKeyR = Math.max(4, 4.4 * ui);
  const jointMinorR = Math.max(2.4, 2.7 * ui);
  const labelPx = Math.max(12, Math.round(13 * ui));
  const titlePx = Math.max(14, Math.round(15 * ui));
  const detailPx = Math.max(12, Math.round(12.5 * ui));
  const chipPx = Math.max(11, Math.round(12 * ui));
  const metricLabelPx = Math.max(10, Math.round(10.5 * ui));
  const metricValuePx = Math.max(12, Math.round(12.5 * ui));
  const margin = Math.max(8, Math.round(10 * ui));

  const sourceW = opts.sourceSize && opts.sourceSize.width > 0 ? opts.sourceSize.width : width;
  const sourceH = opts.sourceSize && opts.sourceSize.height > 0 ? opts.sourceSize.height : height;
  const fit = containFitRect(width, height, sourceW, sourceH);
  const mirror = !!opts.mirrorX;
  const mapX = (nx: number) => fit.x + (mirror ? 1 - nx : nx) * fit.w;
  const mapY = (ny: number) => fit.y + ny * fit.h;

  const lmks = Array.isArray(opts.landmarks) ? opts.landmarks : [];
  const pointAt = (idx: number): OverlayPoint | null => {
    const p = validLandmarkAt(lmks, idx);
    return p ? { x: mapX(p.x), y: mapY(p.y) } : null;
  };

  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  if (opts.showSkeleton !== false) {
    for (const [a, b] of POSE_OVERLAY_PAIRS) {
      const p1 = pointAt(a);
      const p2 = pointAt(b);
      if (p1 && p2) segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
    }
  }
  const jointPoints: Array<{ index: number; x: number; y: number; key: boolean }> = [];
  if (opts.showJoints !== false) {
    const limit = Math.min(33, lmks.length);
    for (let i = 0; i < limit; i += 1) {
      const p = pointAt(i);
      if (p) jointPoints.push({ index: i, x: p.x, y: p.y, key: KEY_JOINTS.has(i) });
    }
  }
  const angles = opts.showAngles !== false ? computeOverlayAngles(lmks, sourceW, sourceH, locale) : [];
  const hasPose = segments.length > 0 || angles.length > 0;

  const g: OverlayCanvasState = {
    ctx,
    width,
    height,
    ui,
    fontFamily,
    margin,
    placed: [],
  };
  const chipList = opts.chips ?? [];
  // Ширина самой длинной чипы + запас: резервируем под неё место, чтобы статусная плашка не наезжала.
  let chipReserveW = 0;
  if (chipList.length) {
    ctx.save();
    ctx.font = `700 ${chipPx}px ${fontFamily}`;
    let maxChipText = 0;
    for (const chip of chipList) {
      const text = String(chip.text ?? '').trim();
      if (text) maxChipText = Math.max(maxChipText, measureText(ctx, text));
    }
    ctx.restore();
    const chipPadX = Math.round(9 * ui);
    const dotGap = Math.round(9 * ui);
    const widestChip = Math.ceil(maxChipText) + chipPadX * 2 + dotGap;
    chipReserveW = Math.min(widestChip + Math.round(8 * ui), Math.round(width * 0.38));
  }
  const stats: PoseOverlayResult = {
    hasPose,
    segments: segments.length,
    joints: jointPoints.length,
    angles,
    lineWidth: lineW,
    scale: ui,
  };
  if (opts.showNumbers === true) stats.numbersDrawn = 0;

  ctx.save();
  try {
    // Базовые настройки рисования.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;

    if (!hasPose) {
      // Честная заглушка: только рамка-уголки, плашка-текст и HUD; никаких фейковых линий скелета.
      drawFrameCorners(g, 'rgba(245, 185, 66, 0.9)');
      const topLeftAnchor: OverlayPoint | null = null;
      const statusRect = opts.status
        ? drawStatusPlate(g, opts.status, topLeftAnchor, titlePx, detailPx, chipReserveW)
        : null;
      const preferRight = !statusRect || statusRect.x <= margin + 1;
      drawChips(g, chipList, preferRight, margin, chipPx);
      drawMetrics(g, opts.metrics ?? [], metricLabelPx, metricValuePx);
      // Заглушку рисуем после HUD и центрируем в свободной области ниже плашек.
      let hudBottom = 0;
      for (const r of g.placed) hudBottom = Math.max(hudBottom, r.y + r.h);
      const regionTop = hudBottom > 0 ? Math.min(height * 0.6, hudBottom + Math.round(8 * ui)) : 0;
      const regionBottom = hudBottom > 0 ? height - margin : height;
      drawWaitingStub(
        g,
        String(opts.waitingText ?? pick(locale, OVERLAY_WAITING_TEXT, OVERLAY_WAITING_TEXT_EN)),
        String(opts.waitingHint ?? pick(locale, OVERLAY_WAITING_HINT, OVERLAY_WAITING_HINT_EN)),
        regionTop,
        regionBottom,
      );
      return stats;
    }

    if (opts.showFrame) drawFrameCorners(g, 'rgba(56, 189, 248, 0.75)');

    // Линия пола (нормированный y).
    if (typeof opts.floorY === 'number' && Number.isFinite(opts.floorY)) {
      const fy = clamp(mapY(opts.floorY), 0, height);
      const x1 = margin;
      const x2 = width - margin;
      ctx.save();
      setDash(ctx, [Math.round(10 * ui), Math.round(8 * ui)]);
      ctx.strokeStyle = OVERLAY_COLORS.backdrop;
      ctx.lineWidth = Math.max(4, Math.round(4 * ui));
      ctx.beginPath();
      ctx.moveTo(x1, fy);
      ctx.lineTo(x2, fy);
      ctx.stroke();
      ctx.strokeStyle = OVERLAY_COLORS.skeletonSoft;
      ctx.lineWidth = Math.max(1.5, Math.round(1.8 * ui));
      ctx.beginPath();
      ctx.moveTo(x1, fy);
      ctx.lineTo(x2, fy);
      ctx.stroke();
      ctx.restore();
      setDash(ctx, []);
    }

    // Вертикальная ось (нормированный x).
    if (typeof opts.axisX === 'number' && Number.isFinite(opts.axisX)) {
      const ax = clamp(mapX(opts.axisX), 0, width);
      ctx.save();
      setDash(ctx, [Math.round(9 * ui), Math.round(7 * ui)]);
      ctx.strokeStyle = OVERLAY_COLORS.backdrop;
      ctx.lineWidth = Math.max(4, Math.round(4 * ui));
      ctx.beginPath();
      ctx.moveTo(ax, margin);
      ctx.lineTo(ax, height - margin);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245, 185, 66, 0.95)';
      ctx.lineWidth = Math.max(2, Math.round(2.2 * ui));
      ctx.beginPath();
      ctx.moveTo(ax, margin);
      ctx.lineTo(ax, height - margin);
      ctx.stroke();
      ctx.restore();
      setDash(ctx, []);
    }

    // Траектория грифа / запястий.
    const trail = Array.isArray(opts.trail)
      ? opts.trail.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      : [];
    if (trail.length >= 2) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass === 0 ? OVERLAY_COLORS.backdrop : OVERLAY_COLORS.trail;
        ctx.lineWidth = pass === 0 ? Math.max(5, Math.round(5 * ui)) : Math.max(2.5, Math.round(2.8 * ui));
        ctx.beginPath();
        trail.forEach((p, i) => {
          const x = mapX(p.x);
          const y = mapY(p.y);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    // Скелет: тёмная подложка + яркая линия (два слоя, одна path на слой).
    if (segments.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = OVERLAY_COLORS.backdrop;
      ctx.lineWidth = underW;
      ctx.beginPath();
      for (const s of segments) {
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
      }
      ctx.stroke();
      ctx.strokeStyle = OVERLAY_COLORS.skeleton;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      for (const s of segments) {
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Точки суставов: тёмный контур + яркая заливка.
    if (jointPoints.length > 0) {
      ctx.save();
      for (const p of jointPoints) {
        const r = p.key ? jointKeyR : jointMinorR;
        ctx.fillStyle = OVERLAY_COLORS.backdrop;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + Math.max(2, Math.round(2.2 * ui)), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.key ? OVERLAY_COLORS.joint : OVERLAY_COLORS.jointMinor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Линия грифа + маркер (если передан bar).
    if (opts.bar && Number.isFinite(opts.bar.x) && Number.isFinite(opts.bar.y)) {
      const bx = mapX(opts.bar.x);
      const by = mapY(opts.bar.y);
      const halfW = Math.max(
        Math.round(36 * ui),
        typeof opts.bar.halfWidthPx === 'number' && Number.isFinite(opts.bar.halfWidthPx) && opts.bar.halfWidthPx > 0
          ? opts.bar.halfWidthPx
          : Math.round(width * 0.12),
      );
      const x1 = clamp(bx - halfW, margin, width - margin);
      const x2 = clamp(bx + halfW, margin, width - margin);
      const barStroke = Math.max(4, Math.round(5 * ui));
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = OVERLAY_COLORS.backdrop;
      ctx.lineWidth = barStroke + Math.max(4, Math.round(4 * ui));
      ctx.beginPath();
      ctx.moveTo(x1, by);
      ctx.lineTo(x2, by);
      ctx.stroke();
      ctx.strokeStyle = OVERLAY_COLORS.joint;
      ctx.lineWidth = barStroke;
      ctx.beginPath();
      ctx.moveTo(x1, by);
      ctx.lineTo(x2, by);
      ctx.stroke();
      // Концы и центр грифа.
      const endR = Math.max(6, 6.5 * ui);
      for (const ex of [x1, x2]) {
        ctx.fillStyle = OVERLAY_COLORS.backdrop;
        ctx.beginPath();
        ctx.arc(ex, by, endR + Math.max(2, 2 * ui), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = OVERLAY_COLORS.joint;
        ctx.beginPath();
        ctx.arc(ex, by, endR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = OVERLAY_COLORS.backdrop;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(5, 5 * ui), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = OVERLAY_COLORS.skeleton;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(3, 3 * ui), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Верхняя точка тела — чтобы статусная плашка не перекрывала голову.
    const head = pointAt(0) ?? pointAt(11) ?? pointAt(12);
    const statusRect = opts.status ? drawStatusPlate(g, opts.status, head, titlePx, detailPx, chipReserveW) : null;
    // Левая плашка (x = margin) → чипы справа; правая плашка → чипы слева.
    const preferChipsRight = !statusRect || statusRect.x <= margin + 1;
    drawChips(g, chipList, preferChipsRight, margin, chipPx);
    drawMetrics(g, opts.metrics ?? [], metricLabelPx, metricValuePx);

    // Нумерованные узлы (опционально) — до подписей углов, чтобы углы их объезжали.
    if (opts.showNumbers === true && jointPoints.length > 0) {
      stats.numbersDrawn = drawJointNumbers(g, jointPoints, Math.max(9, Math.round(9.5 * ui)));
    }

    // Подписи углов (после HUD, чтобы избегать пересечений с плашками).
    if (opts.showAngleArcs === true && angles.length > 0) {
      const tripleOf = (key: OverlayAngleLabel['key'], side: 'LEFT' | 'RIGHT'): [number, number, number] | null => {
        if (key === 'knee') return side === 'LEFT' ? [23, 25, 27] : [24, 26, 28];
        if (key === 'hip') return side === 'LEFT' ? [11, 23, 25] : [12, 24, 26];
        if (key === 'elbow') return side === 'LEFT' ? [11, 13, 15] : [12, 14, 16];
        if (key === 'shoulder') return side === 'LEFT' ? [23, 11, 13] : [24, 12, 14];
        if (key === 'ankle') return side === 'LEFT' ? [25, 27, 31] : [26, 28, 32];
        return null;
      };
      ctx.save();
      for (const a of angles) {
        const t = tripleOf(a.key, a.side);
        if (!t) continue;
        const pa = pointAt(t[0]);
        const pb = pointAt(t[1]);
        const pc = pointAt(t[2]);
        if (!pa || !pb || !pc) continue;
        const arc = computeAngleArcGeometry(pa, pb, pc, Math.round(22 * ui));
        if (!arc) continue;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
        ctx.beginPath();
        ctx.moveTo(pb.x, pb.y);
        ctx.arc(pb.x, pb.y, arc.radius, arc.startRad, arc.endRad, arc.endRad < arc.startRad);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = OVERLAY_COLORS.cyan;
        ctx.lineWidth = Math.max(1.5, 1.8 * ui);
        ctx.beginPath();
        ctx.arc(pb.x, pb.y, arc.radius, arc.startRad, arc.endRad, arc.endRad < arc.startRad);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (opts.whatIf) {
      drawWhatIfOverlay(ctx, {
        width,
        height,
        sourceSize: opts.sourceSize,
        mirrorX: opts.mirrorX,
        uiScale: ui,
        whatIf: opts.whatIf,
      });
    }

    if (angles.length > 0) {
      let cx = width / 2;
      const pts: number[] = [];
      for (const idx of [11, 12, 23, 24]) {
        const p = pointAt(idx);
        if (p) pts.push(p.x);
      }
      if (pts.length) cx = pts.reduce((s, v) => s + v, 0) / pts.length;
      drawAngleLabels(g, angles, pointAt, labelPx, cx);
    }

    return stats;
  } finally {
    ctx.restore();
  }
}

// ── Wave 3 Burn-In Discipline HUD & Side-by-Side Export Canvas Helpers ────────

export interface DisciplineHudOverlayOptions {
  width: number;
  height: number;
  sourceSize?: OverlaySourceSize | null;
  mirrorX?: boolean;
  uiScale?: number;
  locale?: Locale;
  /** Нормированная траектория грифа (0..1) для BB SMH-зоны / WL 5-фазной S-кривой. */
  barTrail?: ReadonlyArray<OverlayPoint | null | undefined> | null;
  bb?: {
    smhIndex?: number | null;
    turnaroundMode?: string | null;
    momentumPct?: number | null;
    effectiveTutSec?: number | null;
    sfr?: number | null;
  } | null;
  pl?: {
    lights: readonly [boolean, boolean, boolean];
    verdict?: string | null;
    violationRu?: string | null;
    violationEn?: string | null;
    parallelNormY?: number | null;
    belowParallel?: boolean | null;
  } | null;
  wl?: {
    phases?: ReadonlyArray<WlPhaseSegment> | null;
    barLoopCm?: number | null;
    peakHeightPct?: number | null;
    catchDropCm?: number | null;
    powerWPerKg?: number | null;
  } | null;
}

/**
 * Отрисовка про-оверлея дисциплины (3 огня IPF/WRPF, 5-фазная S-кривая ТА, SMH-зона ББ)
 * на Canvas 2D поверх кадра для burn-in экспорта. Чистая детерминированная функция.
 */
export function drawDisciplineHudOverlay(ctx: CanvasRenderingContext2D, opts: DisciplineHudOverlayOptions): void {
  const locale: Locale = opts.locale ?? 'ru';
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 640;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 360;
  const ui =
    typeof opts.uiScale === 'number' && Number.isFinite(opts.uiScale) && opts.uiScale > 0
      ? opts.uiScale
      : Math.max(1, Math.min(1.6, Math.max(width, height) / 720));
  const sourceW = opts.sourceSize && opts.sourceSize.width > 0 ? opts.sourceSize.width : width;
  const sourceH = opts.sourceSize && opts.sourceSize.height > 0 ? opts.sourceSize.height : height;
  const fit = containFitRect(width, height, sourceW, sourceH);
  const mirror = !!opts.mirrorX;
  const mapX = (nx: number) => fit.x + (mirror ? 1 - nx : nx) * fit.w;
  const mapY = (ny: number) => fit.y + ny * fit.h;
  const fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const margin = Math.max(8, Math.round(10 * ui));

  const trailPts: Array<OverlayPoint | null> = Array.isArray(opts.barTrail)
    ? opts.barTrail.map((p) =>
        p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: mapX(p.x), y: mapY(p.y) } : null,
      )
    : [];
  const validTrail = trailPts.filter((p): p is OverlayPoint => p !== null);

  ctx.save();
  try {
    // ── BB: SMH Stretch Zone & HUD pill ──
    if (opts.bb) {
      if (validTrail.length >= 2) {
        let minY = Infinity;
        let maxY = -Infinity;
        let bottomPt = validTrail[0];
        for (const pt of validTrail) {
          if (pt.y < minY) minY = pt.y;
          if (pt.y > maxY) {
            maxY = pt.y;
            bottomPt = pt;
          }
        }
        const span = Math.max(18 * ui, maxY - minY);
        const topY = clamp(maxY - span * 0.35, margin, height - margin - 18 * ui);
        const botY = clamp(maxY + 8 * ui, topY + 14 * ui, height - margin);
        fillPanel(
          ctx,
          margin,
          topY,
          width - margin * 2,
          botY - topY,
          Math.round(8 * ui),
          'rgba(52, 211, 153, 0.14)',
          'rgba(52, 211, 153, 0.55)',
          1.4,
        );
        ctx.fillStyle = opts.bb.turnaroundMode === 'BOUNCE' ? OVERLAY_COLORS.danger : OVERLAY_COLORS.good;
        ctx.beginPath();
        ctx.arc(bottomPt.x, bottomPt.y, Math.max(5, 6 * ui), 0, Math.PI * 2);
        ctx.fill();
      }
      const parts: string[] = [];
      if (typeof opts.bb.smhIndex === 'number' && Number.isFinite(opts.bb.smhIndex)) {
        parts.push(`SMH ${Math.round(opts.bb.smhIndex)}`);
      }
      if (opts.bb.turnaroundMode) {
        parts.push(
          opts.bb.turnaroundMode === 'BOUNCE'
            ? pick(locale, 'Отбив', 'Bounce')
            : opts.bb.turnaroundMode === 'PAUSE'
              ? pick(locale, 'Пауза', 'Pause')
              : pick(locale, 'Контроль', 'Controlled'),
        );
      }
      if (typeof opts.bb.momentumPct === 'number' && Number.isFinite(opts.bb.momentumPct)) {
        parts.push(`${pick(locale, 'Инерция', 'Momentum')} ${Math.round(opts.bb.momentumPct)}%`);
      }
      if (typeof opts.bb.sfr === 'number' && Number.isFinite(opts.bb.sfr)) {
        parts.push(`SFR ${opts.bb.sfr.toFixed(1)}`);
      }
      if (parts.length) {
        const text = parts.join(' · ');
        const fpx = Math.max(11, Math.round(12 * ui));
        ctx.font = `800 ${fpx}px ${fontFamily}`;
        const bw = Math.min(width - margin * 2, Math.ceil(measureText(ctx, text)) + Math.round(20 * ui));
        const bh = Math.round(26 * ui);
        const bx = Math.max(margin, width - margin - bw);
        const by = margin;
        fillPanel(ctx, bx, by, bw, bh, Math.round(8 * ui), OVERLAY_COLORS.plateStrong, OVERLAY_COLORS.good, 1.6);
        ctx.fillStyle = OVERLAY_COLORS.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + bw / 2, by + bh / 2);
      }
    }

    // ── PL: 3 IPF/WRPF Referee Lights + Parallel Line ──
    if (opts.pl) {
      if (typeof opts.pl.parallelNormY === 'number' && Number.isFinite(opts.pl.parallelNormY)) {
        const py = clamp(mapY(opts.pl.parallelNormY), margin, height - margin);
        const lineColor = opts.pl.belowParallel === false ? OVERLAY_COLORS.danger : OVERLAY_COLORS.good;
        ctx.save();
        setDash(ctx, [Math.round(8 * ui), Math.round(5 * ui)]);
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = Math.max(2, 2.4 * ui);
        ctx.beginPath();
        ctx.moveTo(margin, py);
        ctx.lineTo(width - margin, py);
        ctx.stroke();
        ctx.restore();
        setDash(ctx, []);
      }
      const whiteCount = opts.pl.lights.filter(Boolean).length;
      const good = whiteCount >= 2;
      const verdictText = good ? pick(locale, 'ЗАСЧИТАНО', 'GOOD LIFT') : pick(locale, 'НЕ ЗАСЧИТАНО', 'NO LIFT');
      const fpx = Math.max(11, Math.round(12 * ui));
      ctx.font = `800 ${fpx}px ${fontFamily}`;
      const orbR = Math.max(7, Math.round(8 * ui));
      const orbStep = orbR * 2 + Math.round(6 * ui);
      const lightsW = orbStep * 3 + Math.round(8 * ui);
      const verdictW = Math.ceil(measureText(ctx, verdictText));
      const bw = Math.min(width - margin * 2, lightsW + verdictW + Math.round(22 * ui));
      const bh = Math.round(32 * ui);
      const bx = Math.max(margin, width - margin - bw);
      const by = margin;
      fillPanel(
        ctx,
        bx,
        by,
        bw,
        bh,
        Math.round(10 * ui),
        OVERLAY_COLORS.plateStrong,
        good ? OVERLAY_COLORS.good : OVERLAY_COLORS.danger,
        1.8,
      );
      opts.pl.lights.forEach((isWhite, i) => {
        const ox = bx + Math.round(12 * ui) + orbR + i * orbStep;
        const oy = by + bh / 2;
        ctx.fillStyle = isWhite ? '#f8fafc' : '#ef4444';
        ctx.beginPath();
        ctx.arc(ox, oy, orbR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isWhite ? '#cbd5e1' : '#fca5a5';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
      ctx.fillStyle = good ? OVERLAY_COLORS.good : '#fca5a5';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(verdictText, bx + Math.round(14 * ui) + lightsW, by + bh / 2);
    }

    // ── WL: 5-Phase Colored S-Curve + Bar Loop + Power HUD ──
    if (opts.wl) {
      if (validTrail.length >= 2) {
        const plumbX = validTrail[0].x;
        ctx.save();
        setDash(ctx, [Math.round(6 * ui), Math.round(5 * ui)]);
        ctx.strokeStyle = 'rgba(230, 240, 255, 0.45)';
        ctx.lineWidth = Math.max(1.4, 1.6 * ui);
        ctx.beginPath();
        ctx.moveTo(plumbX, margin);
        ctx.lineTo(plumbX, height - margin);
        ctx.stroke();
        ctx.restore();
        setDash(ctx, []);

        const segs = segmentBarPathByWlPhases(trailPts, opts.wl.phases);
        const total = trailPts.length;
        const defaultSpans: WlPhaseSegment[] = [
          { name: 'first_pull', startFrameIdx: 0, endFrameIdx: Math.max(1, Math.round((total - 1) * 0.25)) },
          {
            name: 'transition',
            startFrameIdx: Math.max(0, Math.round((total - 1) * 0.25)),
            endFrameIdx: Math.max(1, Math.round((total - 1) * 0.42)),
          },
          {
            name: 'second_pull',
            startFrameIdx: Math.max(0, Math.round((total - 1) * 0.42)),
            endFrameIdx: Math.max(1, Math.round((total - 1) * 0.65)),
          },
          {
            name: 'turnover',
            startFrameIdx: Math.max(0, Math.round((total - 1) * 0.65)),
            endFrameIdx: Math.max(1, Math.round((total - 1) * 0.82)),
          },
          { name: 'catch', startFrameIdx: Math.max(0, Math.round((total - 1) * 0.82)), endFrameIdx: total - 1 },
        ];
        const spans = opts.wl.phases && opts.wl.phases.length > 0 ? opts.wl.phases : defaultSpans;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(3, 3.6 * ui);
        spans.forEach((sp, si) => {
          const s = Math.max(0, Math.min(total - 1, Math.floor(sp.startFrameIdx)));
          const e = Math.max(s, Math.min(total - 1, Math.ceil(sp.endFrameIdx)));
          ctx.strokeStyle = segs[si]?.color ?? WL_PHASE_COLORS[sp.name] ?? OVERLAY_COLORS.cyan;
          ctx.beginPath();
          let started = false;
          for (let i = s; i <= e; i += 1) {
            const p = trailPts[i];
            if (!p) continue;
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          }
          if (started) ctx.stroke();
        });
        ctx.restore();
      }
      const wlParts: string[] = [];
      if (typeof opts.wl.barLoopCm === 'number' && Number.isFinite(opts.wl.barLoopCm)) {
        wlParts.push(`Loop ${opts.wl.barLoopCm.toFixed(1)} ${pick(locale, 'см', 'cm')}`);
      }
      if (typeof opts.wl.peakHeightPct === 'number' && Number.isFinite(opts.wl.peakHeightPct)) {
        wlParts.push(`${pick(locale, 'Пик', 'Peak')} ${Math.round(opts.wl.peakHeightPct)}%`);
      }
      if (typeof opts.wl.catchDropCm === 'number' && Number.isFinite(opts.wl.catchDropCm)) {
        wlParts.push(`Drop ${opts.wl.catchDropCm.toFixed(1)} ${pick(locale, 'см', 'cm')}`);
      }
      if (typeof opts.wl.powerWPerKg === 'number' && Number.isFinite(opts.wl.powerWPerKg)) {
        wlParts.push(`${opts.wl.powerWPerKg.toFixed(1)} ${pick(locale, 'Вт/кг', 'W/kg')}`);
      }
      if (wlParts.length) {
        const text = wlParts.join(' · ');
        const fpx = Math.max(11, Math.round(12 * ui));
        ctx.font = `800 ${fpx}px ${fontFamily}`;
        const bw = Math.min(width - margin * 2, Math.ceil(measureText(ctx, text)) + Math.round(20 * ui));
        const bh = Math.round(26 * ui);
        const bx = Math.max(margin, width - margin - bw);
        const by = margin;
        fillPanel(ctx, bx, by, bw, bh, Math.round(8 * ui), OVERLAY_COLORS.plateStrong, '#f472b6', 1.6);
        ctx.fillStyle = OVERLAY_COLORS.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + bw / 2, by + bh / 2);
      }
    }
  } finally {
    ctx.restore();
  }
}

export interface SideBySidePaneOptions {
  label: string;
  landmarks?: ReadonlyArray<OverlayLandmark | null | undefined> | null;
  sourceSize?: OverlaySourceSize | null;
  bar?: { x: number; y: number } | null;
  trail?: ReadonlyArray<OverlayPoint> | null;
  whatIf?: PoseOverlayWhatIfOptions | null;
  chips?: ReadonlyArray<OverlayChip> | null;
  showAngleArcs?: boolean;
}

export interface SideBySideExportOptions {
  width: number;
  height: number;
  locale?: Locale;
  title?: string;
  deltaText?: string;
  left: SideBySidePaneOptions;
  right: SideBySidePaneOptions;
}

/**
 * Рендерит Side-by-Side кадр для экспорта (Факт vs What-If / Повтор 1 vs Повтор N)
 * на едином Canvas 2D без DOM/WebGL. Чистая детерминированная функция.
 */
export function drawSideBySideExportFrame(ctx: CanvasRenderingContext2D, opts: SideBySideExportOptions): void {
  const locale: Locale = opts.locale ?? 'ru';
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : 960;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : 540;
  const ui = Math.max(0.9, Math.min(1.5, Math.max(width, height) / 760));
  const fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const headerH = opts.title ? Math.round(34 * ui) : 0;
  const footerH = opts.deltaText ? Math.round(32 * ui) : 0;
  const paneY = headerH;
  const paneH = Math.max(60, height - headerH - footerH);
  const paneW = Math.max(60, Math.floor(width / 2));

  ctx.save();
  try {
    // Dark blueprint backdrop.
    ctx.fillStyle = '#050b16';
    ctx.fillRect(0, 0, width, height);

    if (opts.title) {
      ctx.fillStyle = '#0b1628';
      ctx.fillRect(0, 0, width, headerH);
      ctx.font = `800 ${Math.max(12, Math.round(13.5 * ui))}px ${fontFamily}`;
      ctx.fillStyle = OVERLAY_COLORS.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.title, width / 2, headerH / 2);
    }

    const renderPane = (pane: SideBySidePaneOptions, ox: number, pw: number) => {
      ctx.save();
      if (typeof ctx.translate === 'function') ctx.translate(ox, paneY);
      drawPoseOverlay(ctx, {
        landmarks: pane.landmarks,
        width: pw,
        height: paneH,
        sourceSize: pane.sourceSize,
        locale,
        uiScale: Math.max(0.85, ui * 0.9),
        bar: pane.bar,
        trail: pane.trail,
        whatIf: pane.whatIf,
        showAngleArcs: pane.showAngleArcs,
        status: { title: pane.label, tone: ox === 0 ? 'info' : 'warn' },
        chips: pane.chips,
        showFrame: true,
      });
      ctx.restore();
    };

    renderPane(opts.left, 0, paneW);
    renderPane(opts.right, paneW, width - paneW);

    // Center divider line.
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = Math.max(2, Math.round(2 * ui));
    ctx.beginPath();
    ctx.moveTo(paneW, paneY);
    ctx.lineTo(paneW, paneY + paneH);
    ctx.stroke();

    if (opts.deltaText) {
      ctx.fillStyle = '#0b1628';
      ctx.fillRect(0, height - footerH, width, footerH);
      ctx.font = `700 ${Math.max(11, Math.round(12 * ui))}px ${fontFamily}`;
      ctx.fillStyle = OVERLAY_COLORS.cyan;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.deltaText, width / 2, height - footerH / 2);
    }
  } finally {
    ctx.restore();
  }
}
