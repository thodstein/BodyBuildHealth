/**
 * BiomechanicsVideoStage.tsx — интерактивная Kinovea + Video What-If Studio сцена видеоразбора:
 *  - реальный ролик MP4/MOV (<video controls>) + SVG-оверлей скелета 33 точек, грифа и углов;
 *  - синтетическое демо: 4 базовых + 3 новых демо-трека (Deadlift, OHP, T-Bar Row);
 *  - прямое перетаскивание ВСЕХ ключевых суставов (shoulder/elbow/wrist/hip/knee/ankle L/R),
 *    корпуса, грифа и 3–5 узлов сплайна траектории грифа прямо поверх видео;
 *  - живые дуги углов (факт → правка, цветной сектор + дельта) при наведении/drag
 *    и круглая лупа 2× (SVG clipPath, без второго WebGL/CORS) во время перетаскивания;
 *  - Coach Tools Toolbar (≥44px тап-таргеты): Суставы (What-If) | Угломер (3 точки) |
 *    Линейка (см) | Линия пола | Факт (Ghost) | Сетка | Графики (Height & Velocity sparklines);
 *  - компактный docs/2 Pro HUD: название упражнения, фаза, балл, скорость, чек-лист повтора,
 *    числовая подсказка тренера и бейдж утечки кинетической цепи.
 *
 * Чистая UI-сцена: детерминированные расчёты, полностью офлайн.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CvAnalysisResult, CvFrameInput, CvTelemetryFrame } from '../../../engines/biomechanics/cv-pipeline';
import type { RepPhaseName } from '../../../engines/biomechanics/cv-rep-analysis';
import type { DetectedDefect } from '../../../engines/biomechanics/scoring';
import type { VideoWhatIfEdits, WhatIfPosePoint } from '../../../engines/biomechanics/video-whatif';
import {
  computeAngleArcGeometry,
  computeCameraFramingStatus,
  computeOverlayAngles,
  computeSparklineSeries,
  sampleSplinePoints2D,
  segmentBarPathByWlPhases,
  WL_PHASE_COLORS,
  type OverlayPoint,
  type SparklinePoint,
  type WlPhaseKey,
  type WlPhaseSegment,
} from './BiomechanicsVideoOverlay';
import { useBiomechT } from './BiomechanicsI18n';

export type VideoDemoVariant =
  | 'ideal'
  | 'butt_wink'
  | 'frontal'
  | 'bench_pause'
  | 'deadlift'
  | 'ohp'
  | 'row'
  | 'snatch'
  | 'cable_curl'
  | 'fatigue_set';

/** Суставы и элементы, доступные для drag-правки прямо на видео. */
export type WhatIfJointDragKind = 'elbow' | 'knee' | 'hip' | 'shoulder' | 'wrist' | 'ankle' | 'torso' | 'bar';

export type StageToolMode = 'whatif' | 'goniometer' | 'ruler' | 'floor' | 'bar_lock' | 'calibrate';

/** 5-осевые баллы техники для Performance Radar (MyGym / ТЗ §6.4; 0–100 по каждой оси). */
export interface BiomechanicsRadarScores {
  trajectory: number;
  safety: number;
  rom: number;
  loadDistribution: number;
  tempo: number;
}

export interface BiomechanicsRadarChartProps {
  scores: BiomechanicsRadarScores;
  /** Опциональный полигон сравнения (Эталон / What-If / прошлый подход). */
  compareScores?: BiomechanicsRadarScores | null;
  primaryLabel?: string;
  compareLabel?: string;
  title?: string;
  testId?: string;
  compact?: boolean;
}

export type StageCompareMode = 'rep_vs_rep' | 'fact_vs_ref' | 'fact_vs_whatif';

/** Про-оверлей бодибилдинга (SMH Stretch Zone, Bounce vs Pause, Momentum %). */
export interface StageBbOverlay {
  smhIndex?: number | null;
  stretchZonePhaseRange?: readonly [number, number] | null;
  turnaroundMode?: 'PAUSE' | 'BOUNCE' | 'CONTROLLED' | string | null;
  momentumPct?: number | null;
  effectiveTutSec?: number | null;
  sfr?: number | null;
  stimulatingReps?: number | null;
  lengthenedPartials?: boolean;
}

/** Про-оверлей пауэрлифтинга (3 судейских огня IPF/WRPF, линия параллели, мёртвая точка). */
export interface StagePlOverlay {
  lights: readonly [boolean, boolean, boolean];
  verdict?: 'GOOD_LIFT' | 'NO_LIFT' | string | null;
  violationRu?: string | null;
  violationEn?: string | null;
  belowParallel?: boolean | null;
  showParallelLine?: boolean;
  stickingPointFrameIdx?: number | null;
  stickingPointVelocityMps?: number | null;
  stickingPointPhasePct?: number | null;
}

/** Про-оверлей тяжёлой атлетики (5-фазная S-кривая, Bar Loop, Peak Height, Catch Drop, W/kg). */
export interface StageWlOverlay {
  phases?: ReadonlyArray<WlPhaseSegment> | null;
  barLoopCm?: number | null;
  barLoopFrameIdx?: number | null;
  peakHeightPct?: number | null;
  catchDropCm?: number | null;
  turnoverMs?: number | null;
  powerW?: number | null;
  powerWPerKg?: number | null;
  flags?: ReadonlyArray<{ code: string; labelRu: string; labelEn: string }> | null;
}

/** Эталонный кадр для Side-by-Side сравнения «Факт vs Эталон». */
export interface StageCompareReference {
  raw: CvFrameInput;
  telemetry?: CvTelemetryFrame | null;
  labelRu?: string;
  labelEn?: string;
}

export interface StageRepCheckItem {
  ruleId: string;
  labelRu: string;
  labelEn: string;
  actualTextRu: string;
  actualTextEn: string;
  targetTextRu: string;
  targetTextEn: string;
  status: 'pass' | 'fail' | 'na';
}

export interface StageKineticLeakItem {
  id: string;
  rootCauseRu: string;
  rootCauseEn: string;
  chainRu?: string;
  chainEn?: string;
  severity: 'warning' | 'danger' | 'info';
}

export interface VideoWhatIfStageProps {
  active: boolean;
  /** Правленая поза (нормированные 0..1 координаты MediaPipe 33 точки) из computeVideoWhatIf. */
  editedPose: WhatIfPosePoint[] | null;
  /** Призрак фактической позы (OriginalTrack) для сравнения «Факт → Правка». */
  ghostPose: WhatIfPosePoint[] | null;
  /**
   * Колбэк drag-хэндла: дельта сгибания в градусах, + = сгибание (угол сустава уменьшился),
   * − = разгибание. Обратно совместим со старой версией VideoPanel.
   */
  onJointDrag?: (joint: WhatIfJointDragKind, side: 'L' | 'R', deltaDeg: number) => void;
  /** Прямой drag-колбэк (targetNormX/Y → computeJointDragEdit в @video-engine). Опционально. */
  onJointPointerDrag?: (
    joint: WhatIfJointDragKind,
    side: 'L' | 'R',
    targetNormX: number,
    targetNormY: number,
    frameDims: { width: number; height: number },
  ) => void;
  /** Текущие правки (для отображения смещения грифа и 3–5 узлов сплайна). Опционально. */
  edits?: VideoWhatIfEdits | null;
  /** Drag узла сплайна траектории грифа (dxCm/dyCm — смещение от факта, +dx вправо, +dy вверх). */
  onBarNodeDrag?: (nodeIndex: number, dxCm: number, dyCm: number) => void;
  /** Прямое перетаскивание маркера грифа (смещение в см от факта). */
  onBarOffsetDrag?: (dxCm: number, dyCm: number) => void;
  /** Явные пары углов (если движок отдаёт уточнённые значения); иначе считаются по позам. */
  angleDeltas?: Partial<Record<WhatIfJointDragKind, { factDeg: number; editedDeg: number }>>;
  /** Флаг живой синхронизации с 3D PBR Ghost в Split-Screen. */
  live3dSynced?: boolean;
}

export interface BiomechanicsVideoStageProps {
  videoUrl: string | null;
  fileName: string;
  videoRef: React.RefObject<HTMLVideoElement>;
  result: CvAnalysisResult | null;
  rawFrames: CvFrameInput[];
  frameIdx: number;
  frame: CvTelemetryFrame | null;
  activeDefects: DetectedDefect[];
  validity: { valid: number; low: number; na: number; total: number };
  synthetic: boolean;
  busy: boolean;
  progress: number;
  nudgeX: number;
  nudgeY: number;
  onRunDemo: (variant: VideoDemoVariant) => void;
  /** Video What-If: призрак факта, правленая поза, хэндлы всех суставов/корпуса/грифа/сплайна. */
  whatIf?: VideoWhatIfStageProps;
  /** Название упражнения для верхней полосы Pro HUD (docs/2, опционально). */
  exerciseName?: string;
  /** HUD повтора (docs/2, опционально): фаза, балл, номер/число повторов и скорость. */
  repPhase?: RepPhaseName | null;
  repScore?: number | null;
  repIndex?: number | null;
  repCount?: number | null;
  speedMps?: number | null;
  /** Цвет статуса повтора (docs/2, опционально). */
  repStatus?: 'green' | 'yellow' | 'red' | 'na' | null;
  /** Чек-лист критериев текущего повтора (docs/2, опционально). */
  repChecks?: ReadonlyArray<StageRepCheckItem> | null;
  /** Короткая числовая подсказка тренера (docs/2, опционально). */
  repCue?: { ru?: string; en?: string } | null;
  /** Утечки кинетической цепи (ТЗ §6.2, опционально). */
  kineticChainLeaks?: ReadonlyArray<StageKineticLeakItem> | null;
  /** Готовый ряд высоты/скорости для спарклайнов; без него выводится из result.frames. */
  heightVelocitySeries?: ReadonlyArray<SparklinePoint> | null;
  /** Колбэк перетаскивания горизонтальной линии пола (в пикселях исходного кадра). */
  onFloorLineChange?: (floorLineYPx: number) => void;
  /** Показывать плавающую панель инструментов тренера (по умолчанию true при готовом result). */
  showCoachToolbar?: boolean;
  /** Наклон камеры в градусах для Smart Camera Level & Framing Guide (ТЗ §5.1, опционально). */
  cameraTiltDeg?: number | null;
  /** Про-оверлей ББ: SMH stretch zone, Bounce/Pause, Momentum %. Опционально. */
  bbOverlay?: StageBbOverlay | null;
  /** Про-оверлей ПЛ: 3 судейских огня IPF/WRPF, параллель, мёртвая точка. Опционально. */
  plOverlay?: StagePlOverlay | null;
  /** Про-оверлей ТА: 5-фазная S-кривая, Bar Loop, Peak Height / Catch Drop / W/kg. Опционально. */
  wlOverlay?: StageWlOverlay | null;
  /** Эталонный кадр для Side-by-Side сравнения «Факт vs Эталон». Опционально. */
  compareReferenceFrame?: StageCompareReference | null;
  /** Kinovea 1-Tap Barbell Lock: колбэк при клике/drag по блину или грифу (px исходного кадра). */
  onBarLockPoint?: (xPx: number, yPx: number) => void;
  /** Внешняя точка захвата снаряда (px исходного кадра), если задана из панели. */
  barLockPx?: { x: number; y: number } | null;
  /** Kinovea 2-Point Plate Calibration: колбэк при замере отрезка калибровки (по умолчанию 45 см). */
  onCalibrateScale?: (cmPerPx: number, distPx: number, refCm: number) => void;
  /** Эталонная длина калибровки в см (по умолчанию 45 см — олимпийский блин 450 мм). */
  calibrationRefCm?: number;
}

const SCENE_W = 640;
const SCENE_H = 360;

/** Пары MediaPipe Pose (33 точки) для скелета. */
const POSE_LINKS: Array<[number, number]> = [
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
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
  [27, 31],
  [28, 32],
  [15, 17],
  [15, 19],
  [15, 21],
  [16, 18],
  [16, 20],
  [16, 22],
];

/** Ключевые суставы — акцентные маркеры. */
const KEY_JOINTS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]);

const REP_PHASE_LABEL_RU: Record<RepPhaseName, string> = {
  stretch: 'растяжение',
  pull: 'тяга',
  squeeze: 'фиксация',
  lower: 'опускание',
};

/** 4 базовых демо (сохраняют точные testid biomech-video-empty-demo-* и тексты RU/EN). */
const EMPTY_DEMOS: Array<{ variant: VideoDemoVariant; suffix: string; label: string; labelEn: string }> = [
  { variant: 'ideal', suffix: 'ideal', label: 'Эталонный присед', labelEn: 'Reference squat' },
  { variant: 'butt_wink', suffix: 'wink', label: 'Butt Wink', labelEn: 'Butt Wink' },
  { variant: 'frontal', suffix: 'frontal', label: 'Фронтальный вальгус', labelEn: 'Frontal knee valgus' },
  { variant: 'bench_pause', suffix: 'bench', label: 'Жим с паузой', labelEn: 'Paused bench press' },
];

/** Дополнительные демо-треки (отдельный testid prefix, чтобы не ломать счётчик базовых 4). */
const EXTRA_DEMOS: Array<{ variant: VideoDemoVariant; suffix: string; label: string; labelEn: string }> = [
  { variant: 'deadlift', suffix: 'deadlift', label: 'Становая тяга', labelEn: 'Deadlift' },
  { variant: 'ohp', suffix: 'ohp', label: 'Жим стоя (OHP)', labelEn: 'Overhead press' },
  { variant: 'row', suffix: 'row', label: 'Тяга (T-Bar Row)', labelEn: 'Barbell / T-Bar row' },
  { variant: 'snatch', suffix: 'snatch', label: 'Рывок (ТА · S-кривая)', labelEn: 'Snatch (WL · S-curve)' },
  { variant: 'cable_curl', suffix: 'cable-curl', label: 'Сгибание на блоке (ББ)', labelEn: 'Cable curl (BB · SMH)' },
];

const WL_PHASE_LABELS: Readonly<Record<WlPhaseKey, { ru: string; en: string }>> = {
  first_pull: { ru: '1-я тяга', en: '1st Pull' },
  transition: { ru: 'Подрыв / Scoop', en: 'Scoop' },
  second_pull: { ru: '2-я тяга', en: '2nd Pull' },
  turnover: { ru: 'Уход', en: 'Turnover' },
  catch: { ru: 'Подсед', en: 'Catch' },
};

/** Строит мини-скелет для Side-by-Side сравнения из 33 точек MediaPipe (нормированных 0..1). */
function buildMiniPoseGeometry(
  landmarks: ReadonlyArray<WhatIfPosePoint | { x: number; y: number; visibility?: number }> | null | undefined,
  barPx: { x: number; y: number } | null | undefined,
  fw: number,
  fh: number,
  boxW = 320,
  boxH = 200,
): { links: Array<{ x1: number; y1: number; x2: number; y2: number }>; bar: OverlayPoint | null } {
  const safeW = fw > 0 ? fw : boxW;
  const safeH = fh > 0 ? fh : boxH;
  const scale = Math.min(boxW / safeW, boxH / safeH);
  const offX = (boxW - safeW * scale) / 2;
  const offY = (boxH - safeH * scale) / 2;
  const mapX = (nx: number) => offX + nx * safeW * scale;
  const mapY = (ny: number) => offY + ny * safeH * scale;
  const links: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  if (Array.isArray(landmarks) && landmarks.length >= 33) {
    for (const [a, b] of POSE_LINKS) {
      const p1 = landmarks[a];
      const p2 = landmarks[b];
      if (!p1 || !p2) continue;
      if (!Number.isFinite(p1.x) || !Number.isFinite(p1.y) || !Number.isFinite(p2.x) || !Number.isFinite(p2.y)) {
        continue;
      }
      if ((p1.visibility ?? 1) < 0.5 || (p2.visibility ?? 1) < 0.5) continue;
      links.push({ x1: mapX(p1.x), y1: mapY(p1.y), x2: mapX(p2.x), y2: mapY(p2.y) });
    }
  }
  const bar =
    barPx && Number.isFinite(barPx.x) && Number.isFinite(barPx.y) ? { x: mapX(barPx.x), y: mapY(barPx.y) } : null;
  return { links, bar };
}

interface JointHandleSpec {
  joint: WhatIfJointDragKind;
  side: 'L' | 'R';
  jointIdx: number;
  aIdx: number;
  cIdx: number;
  label: string;
  labelEn: string;
  legacyAria?: boolean;
}

/** 12 суставных хэндлов (сохраняют прежние aria/title/testid для elbow, knee, hip). */
const WHATIF_JOINT_HANDLES: ReadonlyArray<JointHandleSpec> = [
  {
    joint: 'elbow',
    side: 'L',
    jointIdx: 13,
    aIdx: 11,
    cIdx: 15,
    label: 'Локоть левый',
    labelEn: 'Left elbow',
    legacyAria: true,
  },
  {
    joint: 'elbow',
    side: 'R',
    jointIdx: 14,
    aIdx: 12,
    cIdx: 16,
    label: 'Локоть правый',
    labelEn: 'Right elbow',
    legacyAria: true,
  },
  {
    joint: 'knee',
    side: 'L',
    jointIdx: 25,
    aIdx: 23,
    cIdx: 27,
    label: 'Колено левое',
    labelEn: 'Left knee',
    legacyAria: true,
  },
  {
    joint: 'knee',
    side: 'R',
    jointIdx: 26,
    aIdx: 24,
    cIdx: 28,
    label: 'Колено правое',
    labelEn: 'Right knee',
    legacyAria: true,
  },
  {
    joint: 'hip',
    side: 'L',
    jointIdx: 23,
    aIdx: 11,
    cIdx: 25,
    label: 'ТБС левое',
    labelEn: 'Left hip',
    legacyAria: true,
  },
  {
    joint: 'hip',
    side: 'R',
    jointIdx: 24,
    aIdx: 12,
    cIdx: 26,
    label: 'ТБС правое',
    labelEn: 'Right hip',
    legacyAria: true,
  },
  { joint: 'shoulder', side: 'L', jointIdx: 11, aIdx: 23, cIdx: 13, label: 'Плечо левое', labelEn: 'Left shoulder' },
  { joint: 'shoulder', side: 'R', jointIdx: 12, aIdx: 24, cIdx: 14, label: 'Плечо правое', labelEn: 'Right shoulder' },
  { joint: 'wrist', side: 'L', jointIdx: 15, aIdx: 13, cIdx: 19, label: 'Кисть левая', labelEn: 'Left wrist' },
  { joint: 'wrist', side: 'R', jointIdx: 16, aIdx: 14, cIdx: 20, label: 'Кисть правая', labelEn: 'Right wrist' },
  { joint: 'ankle', side: 'L', jointIdx: 27, aIdx: 25, cIdx: 31, label: 'Голеностоп левый', labelEn: 'Left ankle' },
  { joint: 'ankle', side: 'R', jointIdx: 28, aIdx: 26, cIdx: 32, label: 'Голеностоп правый', labelEn: 'Right ankle' },
];

type ActiveDragState =
  | { kind: 'joint'; joint: WhatIfJointDragKind; side: 'L' | 'R'; pointerId?: number; label: string }
  | { kind: 'torso'; pointerId?: number; label: string }
  | {
      kind: 'bar';
      pointerId?: number;
      startClientX: number;
      startClientY: number;
      startDxCm: number;
      startDyCm: number;
      label: string;
    }
  | {
      kind: 'barNode';
      nodeIndex: number;
      pointerId?: number;
      startSceneX: number;
      startSceneY: number;
      startDxCm: number;
      startDyCm: number;
      label: string;
    }
  | { kind: 'goniometer'; index: number; pointerId?: number }
  | { kind: 'ruler'; index: number; pointerId?: number }
  | { kind: 'barLock'; pointerId?: number }
  | { kind: 'calibrate'; index: number; pointerId?: number }
  | { kind: 'floor'; pointerId?: number };

interface FitTransform {
  fw: number;
  fh: number;
  scale: number;
  offX: number;
  offY: number;
}

function scoreClass(total: number): string {
  if (total >= 80) return 'bv-score-pill--good';
  if (total >= 65) return 'bv-score-pill--mid';
  return 'bv-score-pill--low';
}

function degText(v: unknown): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v)}°` : '—';
}

function numText(v: unknown, digits = 2): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '—';
}

function signedDegText(v: number): string {
  if (!Number.isFinite(v)) return '0°';
  const r = Math.round(v);
  if (r === 0) return '0°';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}°`;
}

function signedCmText(v: number): string {
  if (!Number.isFinite(v)) return '0.0';
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0.0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}`;
}

const clampScene = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)));

function angleAtDeg(a: OverlayPoint, b: OverlayPoint, c: OverlayPoint): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 < 1e-9 || n2 < 1e-9) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function trunkLeanFromVerticalDeg(shoulderMid: OverlayPoint, hipMid: OverlayPoint): number {
  const dx = shoulderMid.x - hipMid.x;
  const dy = hipMid.y - shoulderMid.y; // y вверх
  if (Math.hypot(dx, dy) < 1e-5) return 0;
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

function whatIfFrameDims(raw: CvFrameInput | undefined): { fw: number; fh: number } {
  return {
    fw: raw && raw.width > 0 ? raw.width : 360,
    fh: raw && raw.height > 0 ? raw.height : 640,
  };
}

function makeFit(fw: number, fh: number): FitTransform {
  const safeW = fw > 0 ? fw : SCENE_W;
  const safeH = fh > 0 ? fh : SCENE_H;
  const scale = Math.min(SCENE_W / safeW, SCENE_H / safeH);
  return {
    fw: safeW,
    fh: safeH,
    scale,
    offX: (SCENE_W - safeW * scale) / 2,
    offY: (SCENE_H - safeH * scale) / 2,
  };
}

function normToScene(nx: number, ny: number, fit: FitTransform): OverlayPoint {
  return { x: fit.offX + nx * fit.fw * fit.scale, y: fit.offY + ny * fit.fh * fit.scale };
}

function sceneToNorm(sx: number, sy: number, fit: FitTransform): OverlayPoint {
  const denomX = fit.fw * fit.scale || 1;
  const denomY = fit.fh * fit.scale || 1;
  return {
    x: clampScene((sx - fit.offX) / denomX, 0, 1),
    y: clampScene((sy - fit.offY) / denomY, 0, 1),
  };
}

function whatIfPointToScene(
  pose: WhatIfPosePoint[] | null | undefined,
  idx: number,
  fit: FitTransform,
): OverlayPoint | null {
  const p = pose && pose.length >= 33 ? pose[idx] : undefined;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if ((p.visibility ?? 1) < 0.5) return null;
  return normToScene(p.x, p.y, fit);
}

function whatIfPointToPx(
  pose: WhatIfPosePoint[] | null | undefined,
  idx: number,
  fw: number,
  fh: number,
): OverlayPoint | null {
  const p = pose && pose.length >= 33 ? pose[idx] : undefined;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if ((p.visibility ?? 1) < 0.5) return null;
  return { x: p.x * fw, y: p.y * fh };
}

function midPoint(a: OverlayPoint | null, b: OverlayPoint | null): OverlayPoint | null {
  if (a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return a ?? b;
}

/** Координаты указателя (clientX/Y) → координаты viewBox SVG с учётом contain-fit. */
function clientToSceneCoords(svg: SVGSVGElement | null, clientX: number, clientY: number): OverlayPoint {
  let left = 0;
  let top = 0;
  let rw = 0;
  let rh = 0;
  try {
    const rect = svg?.getBoundingClientRect?.();
    if (rect) {
      left = rect.left;
      top = rect.top;
      rw = rect.width;
      rh = rect.height;
    }
  } catch (err) {
    void err;
  }
  const vw = rw > 0 ? rw : SCENE_W;
  const vh = rh > 0 ? rh : SCENE_H;
  const scale = Math.min(vw / SCENE_W, vh / SCENE_H) || 1;
  const offX = (vw - SCENE_W * scale) / 2;
  const offY = (vh - SCENE_H * scale) / 2;
  const cx = Number.isFinite(clientX) ? clientX : 0;
  const cy = Number.isFinite(clientY) ? clientY : 0;
  return { x: (cx - left - offX) / scale, y: (cy - top - offY) / scale };
}

interface SceneGeometry {
  links: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  dots: Array<{ i: number; x: number; y: number; key: boolean }>;
  angleLabels: Array<{ key: string; text: string; bx: number; by: number; bw: number }>;
  bar: OverlayPoint | null;
  barShift: OverlayPoint | null;
  trail: string;
  trailPoints: number;
  floorY: number | null;
}

interface WhatIfScenePt {
  x: number;
  y: number;
  vis: boolean;
}

interface HandleRenderItem {
  key: string;
  joint: WhatIfJointDragKind;
  side: 'L' | 'R';
  jointIdx: number;
  aIdx: number;
  cIdx: number;
  x: number;
  y: number;
  label: string;
  legacyAria?: boolean;
}

interface BarSplineNodeView {
  index: number;
  phasePct: number;
  dxCm: number;
  dyCm: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
}

interface WhatIfSceneGeometry {
  ghostLinks: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  editedLinks: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  handles: HandleRenderItem[];
  torsoHandle: { x: number; y: number; shoulderMid: OverlayPoint; hipMid: OverlayPoint } | null;
  barHandle: { x: number; y: number; factX: number; factY: number } | null;
  splineNodes: BarSplineNodeView[];
  splineBasePath: string;
  splineEditedPath: string;
}

/** Строит компактный SVG sparkline path (нормализация по min/max ряда). */
function buildSparkPath(
  values: ReadonlyArray<number>,
  w: number,
  h: number,
  pad = 4,
): { line: string; area: string; min: number; max: number; yOf: (v: number) => number } {
  if (values.length === 0) return { line: '', area: '', min: 0, max: 1, yOf: () => h / 2 };
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { line: '', area: '', min: 0, max: 1, yOf: () => h / 2 };
  const span = Math.max(0.01, max - min);
  const innerH = Math.max(4, h - pad * 2);
  const xOf = (i: number) => (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const yOf = (v: number) => pad + innerH - ((v - min) / span) * innerH;
  const pts = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`);
  const line = pts.join(' ');
  const area = `${line} L${w.toFixed(1)} ${h.toFixed(1)} L0 ${h.toFixed(1)} Z`;
  return { line, area, min, max, yOf };
}

function resolveHandleTitle(
  joint: WhatIfJointDragKind,
  label: string,
  legacyAria: boolean | undefined,
  L: (ru: string, en?: string) => string,
): { aria: string; title: string } {
  if (legacyAria) {
    return {
      aria: L(
        `${label}: потяните хэндл или нажмите ←/→ (±2°) либо Enter/Space (+2°), чтобы изменить угол (факт → правка)`,
        `${label}: drag the handle or press ←/→ (±2°) or Enter/Space (+2°) to change the angle (fact → edit)`,
      ),
      title: L(
        `${label}: потяните, чтобы изменить угол (факт → правка); клавиши ←/→ — ±2°, Enter/Space — +2°`,
        `${label}: drag to change the angle (fact → edit); keys ←/→ — ±2°, Enter/Space — +2°`,
      ),
    };
  }
  if (joint === 'torso') {
    return {
      aria: L('Корпус: потяните, чтобы изменить наклон; ←/→ (±2°)', 'Torso: drag to adjust lean angle; ←/→ (±2°)'),
      title: L('Корпус: наклон (←/→ ±2°)', 'Torso: lean (←/→ ±2°)'),
    };
  }
  if (joint === 'bar') {
    return {
      aria: L('Гриф: потяните, чтобы сместить траекторию X/Y (см)', 'Bar: drag to offset bar path X/Y (cm)'),
      title: L('Гриф: смещение X/Y (см)', 'Bar: offset X/Y (cm)'),
    };
  }
  return {
    aria: L(
      `${label}: потяните хэндл или нажмите ←/→ (±2°), чтобы изменить угол`,
      `${label}: drag the handle or press ←/→ (±2°) to change the angle`,
    ),
    title: L(`${label}: тяните для правки угла (←/→ ±2°)`, `${label}: drag to adjust angle (←/→ ±2°)`),
  };
}

export const BiomechanicsVideoStage: React.FC<BiomechanicsVideoStageProps> = ({
  videoUrl,
  fileName,
  videoRef,
  result,
  rawFrames,
  frameIdx,
  frame,
  activeDefects,
  validity,
  synthetic,
  busy,
  progress,
  nudgeX,
  nudgeY,
  onRunDemo,
  whatIf,
  exerciseName,
  repPhase = null,
  repScore = null,
  repIndex = null,
  repCount = null,
  speedMps = null,
  repStatus = null,
  repChecks = null,
  repCue = null,
  kineticChainLeaks = null,
  heightVelocitySeries = null,
  onFloorLineChange,
  showCoachToolbar = true,
  cameraTiltDeg = null,
  bbOverlay = null,
  plOverlay = null,
  wlOverlay = null,
  compareReferenceFrame = null,
  onBarLockPoint,
  barLockPx = null,
  onCalibrateScale,
  calibrationRefCm = 45,
}) => {
  const { locale, L } = useBiomechT();
  const clipId = `bv-loupe-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const raw = rawFrames[frameIdx];
  const landmarks = raw?.landmarks;
  const hasLandmarks = !!landmarks && landmarks.length >= 33 && landmarks.some((l) => (l.visibility ?? 0) >= 0.5);
  const showVideo = !!videoUrl && !synthetic;
  const showEmpty = !result && !videoUrl;
  const frameCount = result ? result.frames.length : 0;

  // ── Состояние инструментов тренера (Kinovea) ──
  const [toolMode, setToolMode] = useState<StageToolMode>('whatif');
  const [showGhost, setShowGhost] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [showCameraGuide, setShowCameraGuide] = useState(false);
  const [showSparklines, setShowSparklines] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [compareMode, setCompareMode] = useState<StageCompareMode>('rep_vs_rep');
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [gonioPts, setGonioPts] = useState<OverlayPoint[]>([]);
  const [rulerPts, setRulerPts] = useState<OverlayPoint[]>([]);
  const [barLockScenePt, setBarLockScenePt] = useState<OverlayPoint | null>(null);
  const [calibratePts, setCalibratePts] = useState<OverlayPoint[]>([]);
  const [customFloorNormY, setCustomFloorNormY] = useState<number | null>(null);
  const [pointerPreview, setPointerPreview] = useState<OverlayPoint | null>(null);

  const dragRef = useRef<ActiveDragState | null>(null);
  const [activeDragKey, setActiveDragKey] = useState<string | null>(null);
  const [loupeState, setLoupeState] = useState<{ x: number; y: number; readout: string; sub?: string } | null>(null);

  // Сброс локального пола при новом анализе.
  useEffect(() => {
    setCustomFloorNormY(null);
  }, [result]);

  // При активации What-If автоматически включаем режим «Суставы».
  const prevWhatIfActive = useRef<boolean>(false);
  useEffect(() => {
    const cur = !!whatIf?.active;
    if (cur && !prevWhatIfActive.current) {
      setToolMode('whatif');
      setShowGhost(true);
    }
    prevWhatIfActive.current = cur;
  }, [whatIf?.active]);

  const rawDims = useMemo(() => {
    const fw = raw && raw.width > 0 ? raw.width : SCENE_W;
    const fh = raw && raw.height > 0 ? raw.height : SCENE_H;
    return { fw, fh };
  }, [raw]);

  const rawFit = useMemo(() => makeFit(rawDims.fw, rawDims.fh), [rawDims.fw, rawDims.fh]);
  const wiDims = useMemo(() => whatIfFrameDims(raw), [raw]);
  const wiFit = useMemo(() => makeFit(wiDims.fw, wiDims.fh), [wiDims.fw, wiDims.fh]);

  const cmPerPx = useMemo(() => {
    const v = result?.calibration?.cmPerPx;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  }, [result?.calibration?.cmPerPx]);

  const scene: SceneGeometry | null = useMemo(() => {
    if (!raw) return null;
    const xOf = (x: number) => rawFit.offX + x * rawFit.fw * rawFit.scale;
    const yOf = (y: number) => rawFit.offY + y * rawFit.fh * rawFit.scale;

    const lms = raw.landmarks ?? [];
    const pts = lms.length >= 33 ? lms.map((p) => ({ x: xOf(p.x), y: yOf(p.y), vis: (p.visibility ?? 1) >= 0.5 })) : [];
    const links: SceneGeometry['links'] = [];
    if (pts.length >= 33) {
      for (const [a, b] of POSE_LINKS) {
        const p1 = pts[a];
        const p2 = pts[b];
        if (p1 && p2 && p1.vis && p2.vis) links.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
      }
    }
    const dots: SceneGeometry['dots'] = [];
    pts.forEach((p, i) => {
      if (p.vis) dots.push({ i, x: p.x, y: p.y, key: KEY_JOINTS.has(i) });
    });

    const angleLabels: SceneGeometry['angleLabels'] = [];
    if (pts.length >= 33 && raw.landmarks) {
      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
      for (const a of computeOverlayAngles(raw.landmarks, rawFit.fw, rawFit.fh, locale)) {
        const p = pts[a.jointIndex];
        if (!p || !p.vis) continue;
        const bw = Math.round(a.label.length * 6.8 + 14);
        const bh = 20;
        const preferLeft = p.x > SCENE_W * 0.55;
        const bx = clampScene(Math.round(p.x + (preferLeft ? -bw - 10 : 10)), 4, SCENE_W - bw - 4);
        let by = clampScene(Math.round(p.y - bh - 8), 4, SCENE_H - bh - 4);
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const hit = placed.some(
            (q) => !(bx + bw + 3 <= q.x || q.x + q.w + 3 <= bx || by + bh + 3 <= q.y || q.y + q.h + 3 <= by),
          );
          if (!hit) break;
          by = clampScene(by - bh - 4, 4, SCENE_H - bh - 4);
        }
        placed.push({ x: bx, y: by, w: bw, h: bh });
        angleLabels.push({ key: `${a.key}-${a.side}`, text: a.label, bx, by, bw });
      }
    }

    let bar: SceneGeometry['bar'] = null;
    let barShift: SceneGeometry['barShift'] = null;
    const barPx = raw.barPx;
    if (barPx && Number.isFinite(barPx.x) && Number.isFinite(barPx.y)) {
      bar = { x: xOf(barPx.x), y: yOf(barPx.y) };
      const sx = (nudgeX || 0) * rawFit.scale;
      const sy = (nudgeY || 0) * rawFit.scale;
      if (sx !== 0 || sy !== 0) barShift = { x: bar.x + sx, y: bar.y + sy };
    }

    let trail = '';
    let trailPoints = 0;
    for (let i = 0; i < rawFrames.length; i += 1) {
      const b = rawFrames[i]?.barPx;
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      trail += `${trail ? ' L' : 'M'}${xOf(b.x).toFixed(1)} ${yOf(b.y).toFixed(1)}`;
      trailPoints += 1;
    }

    let floorY: number | null = null;
    for (const idx of [27, 28, 29, 30, 31, 32]) {
      const p = pts[idx];
      if (p && p.vis) floorY = floorY == null ? p.y : Math.max(floorY, p.y);
    }
    if (floorY != null) floorY = Math.min(SCENE_H - 4, floorY + 5);

    return { links, dots, angleLabels, bar, barShift, trail, trailPoints, floorY };
  }, [raw, rawFit, rawFrames, nudgeX, nudgeY, locale]);

  const effectiveFloorY = useMemo(() => {
    if (customFloorNormY != null) {
      return clampScene(rawFit.offY + customFloorNormY * rawFit.fh * rawFit.scale, 12, SCENE_H - 6);
    }
    return scene?.floorY ?? null;
  }, [customFloorNormY, rawFit, scene?.floorY]);

  const floorPxReadout = useMemo(() => {
    if (effectiveFloorY == null) return 0;
    const norm = sceneToNorm(SCENE_W / 2, effectiveFloorY, rawFit);
    return Math.round(norm.y * rawFit.fh);
  }, [effectiveFloorY, rawFit]);

  const repPhaseLabel = repPhase ? L(REP_PHASE_LABEL_RU[repPhase], repPhase) : null;
  const repScoreValue = typeof repScore === 'number' && Number.isFinite(repScore) ? repScore : null;
  const speedValue = typeof speedMps === 'number' && Number.isFinite(speedMps) ? speedMps : null;
  const showRepHud = !!repPhaseLabel || repScoreValue != null || speedValue != null;
  const speedText =
    speedValue != null ? `${speedValue.toFixed(2).replace('.', locale === 'ru' ? ',' : '.')} ${L('м/с', 'm/s')}` : '';

  const hasScene = !!scene && (hasLandmarks || !!scene.bar);
  const svgReady = !!(result && frame && scene && hasScene);

  // ── Измерение ширины сцены (радиус зоны попадания ≥44 CSS px) ──
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [stageWidth, setStageWidth] = useState(0);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const measure = () => setStageWidth(el.clientWidth || 0);
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [svgReady]);
  const whatIfHitR = stageWidth > 0 ? Math.max(28, Math.min(46, Math.ceil((22 * SCENE_W) / stageWidth))) : 28;

  // Сброс drag при уходе с вкладки или отпускании указателя вне хэндла.
  useEffect(() => {
    const endDrag = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setActiveDragKey(null);
      setLoupeState(null);
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  // ── Геометрия What-If: призрак факта, правленая поза, 12 суставов + корпус + гриф + сплайн ──
  const whatIfGeom = useMemo<WhatIfSceneGeometry | null>(() => {
    if (!whatIf || !whatIf.active || !raw) return null;
    const mapPose = (pose: WhatIfPosePoint[] | null): WhatIfScenePt[] => {
      if (!pose || pose.length < 33) return [];
      const out: WhatIfScenePt[] = [];
      for (let i = 0; i < 33; i += 1) {
        const p = pose[i];
        const ok = !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= 0.5;
        if (ok && p) {
          const pt = normToScene(p.x, p.y, wiFit);
          out.push({ x: pt.x, y: pt.y, vis: true });
        } else {
          out.push({ x: 0, y: 0, vis: false });
        }
      }
      return out;
    };
    const linksOf = (pts: WhatIfScenePt[]): WhatIfSceneGeometry['ghostLinks'] => {
      const links: WhatIfSceneGeometry['ghostLinks'] = [];
      if (pts.length < 33) return links;
      for (const [a, b] of POSE_LINKS) {
        const p1 = pts[a];
        const p2 = pts[b];
        if (p1 && p2 && p1.vis && p2.vis) links.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
      }
      return links;
    };
    const editedPts = mapPose(whatIf.editedPose);
    const ghostPts = mapPose(whatIf.ghostPose);
    const handlePts = editedPts.some((p) => p.vis) ? editedPts : ghostPts;
    const handles: HandleRenderItem[] = [];
    if (handlePts.length >= 33) {
      for (const h of WHATIF_JOINT_HANDLES) {
        const p = handlePts[h.jointIdx];
        if (p && p.vis) {
          handles.push({
            key: `${h.joint}-${h.side}`,
            joint: h.joint,
            side: h.side,
            jointIdx: h.jointIdx,
            aIdx: h.aIdx,
            cIdx: h.cIdx,
            x: p.x,
            y: p.y,
            label: L(h.label, h.labelEn),
            legacyAria: h.legacyAria,
          });
        }
      }
    }

    // Торс-хэндл (середина между плечами и ТБС).
    let torsoHandle: WhatIfSceneGeometry['torsoHandle'] = null;
    if (handlePts.length >= 25) {
      const shM = midPoint(handlePts[11]?.vis ? handlePts[11] : null, handlePts[12]?.vis ? handlePts[12] : null);
      const hpM = midPoint(handlePts[23]?.vis ? handlePts[23] : null, handlePts[24]?.vis ? handlePts[24] : null);
      if (shM && hpM) {
        torsoHandle = {
          x: (shM.x + hpM.x) / 2,
          y: (shM.y + hpM.y) / 2,
          shoulderMid: shM,
          hipMid: hpM,
        };
      }
    }

    // Маркер грифа (факт + смещение из edits).
    const pxPerCm = cmPerPx > 0 ? wiFit.scale / cmPerPx : 4 * wiFit.scale;
    let barHandle: WhatIfSceneGeometry['barHandle'] = null;
    const baseBar =
      scene?.bar ?? (handlePts[15]?.vis && handlePts[16]?.vis ? midPoint(handlePts[15], handlePts[16]) : null);
    if (baseBar) {
      const dxCm = whatIf.edits?.barOffsetXCm ?? 0;
      const dyCm = whatIf.edits?.barOffsetYCm ?? 0;
      barHandle = {
        factX: baseBar.x,
        factY: baseBar.y,
        x: clampScene(baseBar.x + dxCm * pxPerCm, 12, SCENE_W - 12),
        y: clampScene(baseBar.y - dyCm * pxPerCm, 12, SCENE_H - 12),
      };
    }

    // Сплайн траектории грифа (3–5 контрольных узлов поверх реальной траектории).
    const splineNodes: BarSplineNodeView[] = [];
    const rawNodes =
      whatIf.edits?.barPathNodes && whatIf.edits.barPathNodes.length >= 2
        ? whatIf.edits.barPathNodes
        : whatIf.onBarNodeDrag && rawFrames.some((rf) => !!rf?.barPx)
          ? [
              { phasePct: 20, dxCm: 0, dyCm: 0 },
              { phasePct: 50, dxCm: 0, dyCm: 0 },
              { phasePct: 85, dxCm: 0, dyCm: 0 },
            ]
          : [];
    const barSamples: Array<{ x: number; y: number }> = [];
    for (const rf of rawFrames) {
      if (rf?.barPx && Number.isFinite(rf.barPx.x) && Number.isFinite(rf.barPx.y)) {
        barSamples.push(normToScene(rf.barPx.x, rf.barPx.y, rawFit));
      }
    }
    if (rawNodes.length >= 2 && barSamples.length >= 2) {
      rawNodes.slice(0, 5).forEach((node, index) => {
        const frac = clampScene(node.phasePct / 100, 0, 1);
        const si = Math.min(barSamples.length - 1, Math.round(frac * (barSamples.length - 1)));
        const basePt = barSamples[si];
        splineNodes.push({
          index,
          phasePct: node.phasePct,
          dxCm: node.dxCm,
          dyCm: node.dyCm,
          baseX: basePt.x,
          baseY: basePt.y,
          x: clampScene(basePt.x + node.dxCm * pxPerCm, 10, SCENE_W - 10),
          y: clampScene(basePt.y - node.dyCm * pxPerCm, 10, SCENE_H - 10),
        });
      });
    }
    const splineBasePath =
      splineNodes.length >= 2
        ? sampleSplinePoints2D(
            splineNodes.map((n) => ({ x: n.baseX, y: n.baseY })),
            10,
          ).path
        : '';
    const splineEditedPath =
      splineNodes.length >= 2
        ? sampleSplinePoints2D(
            splineNodes.map((n) => ({ x: n.x, y: n.y })),
            10,
          ).path
        : '';

    const ghostLinks = linksOf(ghostPts);
    const editedLinks = linksOf(editedPts);
    if (ghostLinks.length === 0 && editedLinks.length === 0 && handles.length === 0 && !torsoHandle && !barHandle) {
      return null;
    }
    return { ghostLinks, editedLinks, handles, torsoHandle, barHandle, splineNodes, splineBasePath, splineEditedPath };
  }, [whatIf, raw, wiFit, rawFit, cmPerPx, scene?.bar, rawFrames, L]);

  const activePosePoints = (): WhatIfPosePoint[] | null => {
    if (!whatIf?.active) return null;
    if (whatIf.editedPose && whatIf.editedPose.length >= 33) return whatIf.editedPose;
    if (whatIf.ghostPose && whatIf.ghostPose.length >= 33) return whatIf.ghostPose;
    return null;
  };

  // ── Живая дуга угла при наведении/drag любого сустава или корпуса ──
  const focusArc = useMemo(() => {
    const key = activeDragKey ?? hoverKey;
    if (!key || !whatIf?.active || !whatIfGeom || toolMode !== 'whatif') return null;
    const editedPose = whatIf.editedPose ?? whatIf.ghostPose;
    const ghostPose = whatIf.ghostPose;
    if (!editedPose || editedPose.length < 33) return null;

    if (key === 'torso' && whatIfGeom.torsoHandle) {
      const sh = whatIfGeom.torsoHandle.shoulderMid;
      const hp = whatIfGeom.torsoHandle.hipMid;
      const vert: OverlayPoint = { x: hp.x, y: Math.max(0, hp.y - 60) };
      const arc = computeAngleArcGeometry(vert, hp, sh, 30);
      if (!arc) return null;
      const editedDeg = trunkLeanFromVerticalDeg(sh, hp);
      const gSh = midPoint(whatIfPointToScene(ghostPose, 11, wiFit), whatIfPointToScene(ghostPose, 12, wiFit));
      const gHp = midPoint(whatIfPointToScene(ghostPose, 23, wiFit), whatIfPointToScene(ghostPose, 24, wiFit));
      const factDeg = gSh && gHp ? trunkLeanFromVerticalDeg(gSh, gHp) : editedDeg;
      const delta = editedDeg - factDeg;
      return {
        arc,
        ghostArc: gSh && gHp ? computeAngleArcGeometry({ x: gHp.x, y: Math.max(0, gHp.y - 60) }, gHp, gSh, 30) : null,
        factDeg,
        editedDeg,
        delta,
        vertex: hp,
        label: L('Корпус', 'Torso'),
      };
    }

    const spec = whatIfGeom.handles.find((h) => h.key === key);
    if (!spec) return null;
    const a = whatIfPointToScene(editedPose, spec.aIdx, wiFit);
    const b = whatIfPointToScene(editedPose, spec.jointIdx, wiFit);
    const c = whatIfPointToScene(editedPose, spec.cIdx, wiFit);
    if (!a || !b || !c) return null;
    const arc = computeAngleArcGeometry(a, b, c, 28);
    if (!arc) return null;
    const aPx = whatIfPointToPx(editedPose, spec.aIdx, wiDims.fw, wiDims.fh);
    const bPx = whatIfPointToPx(editedPose, spec.jointIdx, wiDims.fw, wiDims.fh);
    const cPx = whatIfPointToPx(editedPose, spec.cIdx, wiDims.fw, wiDims.fh);
    const editedDeg = aPx && bPx && cPx ? angleAtDeg(aPx, bPx, cPx) : arc.sweepDeg;

    const ga = whatIfPointToScene(ghostPose, spec.aIdx, wiFit);
    const gb = whatIfPointToScene(ghostPose, spec.jointIdx, wiFit);
    const gc = whatIfPointToScene(ghostPose, spec.cIdx, wiFit);
    const ghostArc = ga && gb && gc ? computeAngleArcGeometry(ga, gb, gc, 28) : null;
    const gaPx = whatIfPointToPx(ghostPose, spec.aIdx, wiDims.fw, wiDims.fh);
    const gbPx = whatIfPointToPx(ghostPose, spec.jointIdx, wiDims.fw, wiDims.fh);
    const gcPx = whatIfPointToPx(ghostPose, spec.cIdx, wiDims.fw, wiDims.fh);
    const explicit = whatIf.angleDeltas?.[spec.joint];
    const factDeg = explicit ? explicit.factDeg : gaPx && gbPx && gcPx ? angleAtDeg(gaPx, gbPx, gcPx) : editedDeg;
    const finalEdited = explicit ? explicit.editedDeg : editedDeg;
    return {
      arc,
      ghostArc,
      factDeg,
      editedDeg: finalEdited,
      delta: finalEdited - factDeg,
      vertex: b,
      label: spec.label,
    };
  }, [activeDragKey, hoverKey, whatIf, whatIfGeom, toolMode, wiFit, wiDims.fw, wiDims.fh, L]);

  // ── Измерения угломера (3 точки) и линейки (2 точки) ──
  const gonioResult = useMemo(() => {
    if (gonioPts.length < 3) return null;
    const [a, b, c] = gonioPts;
    const aNorm = sceneToNorm(a.x, a.y, rawFit);
    const bNorm = sceneToNorm(b.x, b.y, rawFit);
    const cNorm = sceneToNorm(c.x, c.y, rawFit);
    const deg = angleAtDeg(
      { x: aNorm.x * rawFit.fw, y: aNorm.y * rawFit.fh },
      { x: bNorm.x * rawFit.fw, y: bNorm.y * rawFit.fh },
      { x: cNorm.x * rawFit.fw, y: cNorm.y * rawFit.fh },
    );
    const arc = computeAngleArcGeometry(a, b, c, 32);
    return { deg, arc };
  }, [gonioPts, rawFit]);

  const rulerResult = useMemo(() => {
    if (rulerPts.length < 2) return null;
    const [p1, p2] = rulerPts;
    const n1 = sceneToNorm(p1.x, p1.y, rawFit);
    const n2 = sceneToNorm(p2.x, p2.y, rawFit);
    const dxPx = (n2.x - n1.x) * rawFit.fw;
    const dyPx = (n1.y - n2.y) * rawFit.fh; // + вверх
    const distPx = Math.hypot(dxPx, dyPx);
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    if (cmPerPx > 0) {
      return {
        label: `${(distPx * cmPerPx).toFixed(1)} ${L('см', 'cm')}`,
        sub: `dx ${(dxPx * cmPerPx).toFixed(1)} · dy ${(dyPx * cmPerPx).toFixed(1)}`,
        mx,
        my,
      };
    }
    return {
      label: `${Math.round(distPx)} px`,
      sub: L('нет калибровки', 'uncalibrated'),
      mx,
      my,
    };
  }, [rulerPts, rawFit, cmPerPx, L]);

  // ── Спарклайны высоты и скорости (docs/2) ──
  const sparkData = useMemo<SparklinePoint[]>(() => {
    if (Array.isArray(heightVelocitySeries) && heightVelocitySeries.length > 0) {
      return [...heightVelocitySeries];
    }
    return computeSparklineSeries(result?.frames);
  }, [heightVelocitySeries, result?.frames]);

  const heightSpark = useMemo(
    () =>
      buildSparkPath(
        sparkData.map((p) => p.heightCm),
        160,
        42,
        4,
      ),
    [sparkData],
  );
  const velSpark = useMemo(
    () =>
      buildSparkPath(
        sparkData.map((p) => p.velocityMps),
        160,
        42,
        4,
      ),
    [sparkData],
  );
  const sparkCursorX =
    sparkData.length > 1 ? (Math.min(sparkData.length - 1, Math.max(0, frameIdx)) / (sparkData.length - 1)) * 160 : 80;
  const sparkCurPoint = sparkData[Math.min(Math.max(0, frameIdx), Math.max(0, sparkData.length - 1))] ?? null;

  // ── Pointer handlers (общие для суставов, корпуса, грифа, узлов сплайна, угломера, линейки, пола) ──
  const capturePointer = (e: React.PointerEvent<SVGElement>) => {
    try {
      const target = e.currentTarget as SVGElement & { setPointerCapture?: (id: number) => void };
      if (typeof target.setPointerCapture === 'function' && typeof e.pointerId === 'number') {
        target.setPointerCapture(e.pointerId);
      }
    } catch (err) {
      void err;
    }
  };

  const releasePointer = (e: React.PointerEvent<SVGElement>) => {
    try {
      const target = e.currentTarget as SVGElement & { releasePointerCapture?: (id: number) => void };
      if (typeof target.releasePointerCapture === 'function' && typeof e.pointerId === 'number') {
        target.releasePointerCapture(e.pointerId);
      }
    } catch (err) {
      void err;
    }
  };

  const isPrimaryButton = (e: React.PointerEvent<SVGElement>) =>
    !(e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0);

  const onWhatIfHandleDown = (h: HandleRenderItem, e: React.PointerEvent<SVGElement>) => {
    if (!whatIf?.active || toolMode !== 'whatif' || !isPrimaryButton(e)) return;
    const pose = activePosePoints();
    if (!pose) return;
    const b = whatIfPointToScene(pose, h.jointIdx, wiFit);
    if (!b) return;
    dragRef.current = {
      kind: 'joint',
      joint: h.joint,
      side: h.side,
      pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
      label: h.label,
    };
    setActiveDragKey(h.key);
    setLoupeState({ x: b.x, y: b.y, readout: h.label });
    try {
      (e.currentTarget as SVGElement).focus?.();
    } catch (err) {
      void err;
    }
    capturePointer(e);
    e.preventDefault();
  };

  const onTorsoHandleDown = (e: React.PointerEvent<SVGElement>) => {
    if (!whatIf?.active || toolMode !== 'whatif' || !whatIfGeom?.torsoHandle || !isPrimaryButton(e)) return;
    dragRef.current = {
      kind: 'torso',
      pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
      label: L('Корпус', 'Torso'),
    };
    setActiveDragKey('torso');
    setLoupeState({ x: whatIfGeom.torsoHandle.x, y: whatIfGeom.torsoHandle.y, readout: L('Корпус', 'Torso') });
    capturePointer(e);
    e.preventDefault();
  };

  const onBarHandleDown = (e: React.PointerEvent<SVGElement>) => {
    if (!whatIf?.active || toolMode !== 'whatif' || !whatIfGeom?.barHandle || !isPrimaryButton(e)) return;
    dragRef.current = {
      kind: 'bar',
      pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startDxCm: whatIf.edits?.barOffsetXCm ?? 0,
      startDyCm: whatIf.edits?.barOffsetYCm ?? 0,
      label: L('Гриф', 'Bar'),
    };
    setActiveDragKey('bar');
    setLoupeState({
      x: whatIfGeom.barHandle.x,
      y: whatIfGeom.barHandle.y,
      readout: `dx ${signedCmText(whatIf.edits?.barOffsetXCm ?? 0)}`,
      sub: `dy ${signedCmText(whatIf.edits?.barOffsetYCm ?? 0)} ${L('см', 'cm')}`,
    });
    capturePointer(e);
    e.preventDefault();
  };

  const onSplineNodeDown = (node: BarSplineNodeView, e: React.PointerEvent<SVGElement>) => {
    if (!whatIf?.active || toolMode !== 'whatif' || !isPrimaryButton(e)) return;
    dragRef.current = {
      kind: 'barNode',
      nodeIndex: node.index,
      pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
      startSceneX: node.baseX,
      startSceneY: node.baseY,
      startDxCm: node.dxCm,
      startDyCm: node.dyCm,
      label: L(`Узел ${node.index + 1}`, `Node ${node.index + 1}`),
    };
    setActiveDragKey(`bar-node-${node.index}`);
    setLoupeState({
      x: node.x,
      y: node.y,
      readout: `${Math.round(node.phasePct)}%`,
      sub: `${signedCmText(node.dxCm)} / ${signedCmText(node.dyCm)} ${L('см', 'cm')}`,
    });
    capturePointer(e);
    e.preventDefault();
  };

  const onHandlePointerMove = (e: React.PointerEvent<SVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
      dragRef.current = null;
      setActiveDragKey(null);
      setLoupeState(null);
      return;
    }
    if (drag.pointerId !== undefined && typeof e.pointerId === 'number' && e.pointerId !== drag.pointerId) return;
    e.stopPropagation();
    const pt = clientToSceneCoords(svgRef.current, e.clientX, e.clientY);
    const pxPerCm = cmPerPx > 0 ? wiFit.scale / cmPerPx : 4 * wiFit.scale;

    if (drag.kind === 'joint' && whatIf?.active) {
      const pose = activePosePoints();
      const spec = WHATIF_JOINT_HANDLES.find((x) => x.joint === drag.joint && x.side === drag.side);
      if (!pose || !spec) return;
      const a = whatIfPointToScene(pose, spec.aIdx, wiFit);
      const b = whatIfPointToScene(pose, spec.jointIdx, wiFit);
      const c = whatIfPointToScene(pose, spec.cIdx, wiFit);
      if (!a || !b || !c) return;
      const currentAngle = angleAtDeg(a, b, c);
      const desiredAngle = angleAtDeg(a, pt, c);
      let delta = currentAngle - desiredAngle;
      if (!Number.isFinite(delta)) return;
      delta = Math.round(Math.max(-45, Math.min(45, delta)) * 10) / 10;
      setLoupeState({
        x: pt.x,
        y: pt.y,
        readout: `${Math.round(desiredAngle)}°`,
        sub: `Δ ${signedDegText(-delta)}`,
      });
      if (whatIf.onJointPointerDrag) {
        const n = sceneToNorm(pt.x, pt.y, wiFit);
        whatIf.onJointPointerDrag(drag.joint, drag.side, n.x, n.y, { width: wiDims.fw, height: wiDims.fh });
      } else if (whatIf.onJointDrag && Math.abs(delta) >= 0.2) {
        whatIf.onJointDrag(drag.joint, drag.side, delta);
      }
      e.preventDefault();
      return;
    }

    if (drag.kind === 'torso' && whatIf?.active && whatIfGeom?.torsoHandle) {
      const hp = whatIfGeom.torsoHandle.hipMid;
      const currentLean = trunkLeanFromVerticalDeg(whatIfGeom.torsoHandle.shoulderMid, hp);
      const desiredLean = trunkLeanFromVerticalDeg(pt, hp);
      const delta = Math.round(Math.max(-45, Math.min(45, desiredLean - currentLean)) * 10) / 10;
      setLoupeState({
        x: pt.x,
        y: pt.y,
        readout: `${Math.round(desiredLean)}°`,
        sub: `Δ ${signedDegText(delta)}`,
      });
      if (whatIf.onJointPointerDrag) {
        const n = sceneToNorm(pt.x, pt.y, wiFit);
        whatIf.onJointPointerDrag('torso', 'L', n.x, n.y, { width: wiDims.fw, height: wiDims.fh });
      } else if (whatIf.onJointDrag && Math.abs(delta) >= 0.2) {
        whatIf.onJointDrag('torso', 'L', delta);
      }
      e.preventDefault();
      return;
    }

    if (drag.kind === 'bar' && whatIf?.active) {
      const startPt = clientToSceneCoords(svgRef.current, drag.startClientX, drag.startClientY);
      const dxCm = clampScene(Math.round((drag.startDxCm + (pt.x - startPt.x) / (pxPerCm || 1)) * 10) / 10, -30, 30);
      const dyCm = clampScene(Math.round((drag.startDyCm + (startPt.y - pt.y) / (pxPerCm || 1)) * 10) / 10, -30, 30);
      setLoupeState({
        x: pt.x,
        y: pt.y,
        readout: `dx ${signedCmText(dxCm)}`,
        sub: `dy ${signedCmText(dyCm)} ${L('см', 'cm')}`,
      });
      if (whatIf.onBarOffsetDrag) {
        whatIf.onBarOffsetDrag(dxCm, dyCm);
      } else if (whatIf.onJointPointerDrag) {
        const n = sceneToNorm(pt.x, pt.y, wiFit);
        whatIf.onJointPointerDrag('bar', 'L', n.x, n.y, { width: wiDims.fw, height: wiDims.fh });
      }
      e.preventDefault();
      return;
    }

    if (drag.kind === 'barNode' && whatIf?.active) {
      const dxCm = clampScene(Math.round(((pt.x - drag.startSceneX) / (pxPerCm || 1)) * 10) / 10, -30, 30);
      const dyCm = clampScene(Math.round(((drag.startSceneY - pt.y) / (pxPerCm || 1)) * 10) / 10, -30, 30);
      setLoupeState({
        x: pt.x,
        y: pt.y,
        readout: `${signedCmText(dxCm)} / ${signedCmText(dyCm)}`,
        sub: L('см от факта', 'cm from fact'),
      });
      whatIf.onBarNodeDrag?.(drag.nodeIndex, dxCm, dyCm);
      e.preventDefault();
      return;
    }

    if (drag.kind === 'goniometer') {
      const clamped = { x: clampScene(pt.x, 8, SCENE_W - 8), y: clampScene(pt.y, 8, SCENE_H - 8) };
      setGonioPts((prev) => prev.map((p, idx) => (idx === drag.index ? clamped : p)));
      setLoupeState({ x: clamped.x, y: clamped.y, readout: ['A', 'B', 'C'][drag.index] ?? '' });
      e.preventDefault();
      return;
    }

    if (drag.kind === 'ruler') {
      const clamped = { x: clampScene(pt.x, 8, SCENE_W - 8), y: clampScene(pt.y, 8, SCENE_H - 8) };
      setRulerPts((prev) => prev.map((p, idx) => (idx === drag.index ? clamped : p)));
      setLoupeState({ x: clamped.x, y: clamped.y, readout: `P${drag.index + 1}` });
      e.preventDefault();
      return;
    }

    if (drag.kind === 'barLock') {
      const clamped = { x: clampScene(pt.x, 8, SCENE_W - 8), y: clampScene(pt.y, 8, SCENE_H - 8) };
      setBarLockScenePt(clamped);
      const n = sceneToNorm(clamped.x, clamped.y, rawFit);
      const xPx = Math.round(n.x * rawFit.fw);
      const yPx = Math.round(n.y * rawFit.fh);
      setLoupeState({ x: clamped.x, y: clamped.y, readout: `${xPx}, ${yPx} px` });
      onBarLockPoint?.(xPx, yPx);
      e.preventDefault();
      return;
    }

    if (drag.kind === 'calibrate') {
      const clamped = { x: clampScene(pt.x, 8, SCENE_W - 8), y: clampScene(pt.y, 8, SCENE_H - 8) };
      setCalibratePts((prev) => {
        const next = prev.map((p, idx) => (idx === drag.index ? clamped : p));
        if (next.length === 2) {
          const n1 = sceneToNorm(next[0].x, next[0].y, rawFit);
          const n2 = sceneToNorm(next[1].x, next[1].y, rawFit);
          const distPx = Math.hypot((n2.x - n1.x) * rawFit.fw, (n2.y - n1.y) * rawFit.fh);
          const safeRef = Number.isFinite(calibrationRefCm) && calibrationRefCm > 0 ? calibrationRefCm : 45;
          if (distPx >= 4) onCalibrateScale?.(safeRef / distPx, Math.round(distPx * 10) / 10, safeRef);
        }
        return next;
      });
      setLoupeState({ x: clamped.x, y: clamped.y, readout: `C${drag.index + 1}` });
      e.preventDefault();
      return;
    }

    if (drag.kind === 'floor') {
      const norm = sceneToNorm(SCENE_W / 2, clampScene(pt.y, 12, SCENE_H - 6), rawFit);
      setCustomFloorNormY(norm.y);
      const pxY = Math.round(norm.y * rawFit.fh);
      setLoupeState({
        x: clampScene(pt.x, 60, SCENE_W - 60),
        y: clampScene(pt.y, 12, SCENE_H - 6),
        readout: `y = ${pxY} px`,
      });
      onFloorLineChange?.(pxY);
      e.preventDefault();
    }
  };

  const onHandlePointerUp = (e: React.PointerEvent<SVGElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    setActiveDragKey(null);
    setLoupeState(null);
    releasePointer(e);
  };

  const onWhatIfHandleKey = (joint: WhatIfJointDragKind, side: 'L' | 'R', e: React.KeyboardEvent<SVGElement>) => {
    if (!whatIf?.active || !whatIf.onJointDrag) return;
    const step =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? -2
        : e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'
          ? 2
          : 0;
    if (step === 0) return;
    e.preventDefault();
    whatIf.onJointDrag(joint, side, step);
  };

  // Клик на пустом месте SVG в режимах Угломер / Линейка / Захват снаряда / Калибровка.
  const onSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isPrimaryButton(e)) return;
    const pt = clientToSceneCoords(svgRef.current, e.clientX, e.clientY);
    const clamped = { x: clampScene(pt.x, 8, SCENE_W - 8), y: clampScene(pt.y, 8, SCENE_H - 8) };
    if (toolMode === 'goniometer') {
      setGonioPts((prev) => (prev.length >= 3 ? [clamped] : [...prev, clamped]));
      e.preventDefault();
      return;
    }
    if (toolMode === 'ruler') {
      setRulerPts((prev) => (prev.length >= 2 ? [clamped] : [...prev, clamped]));
      e.preventDefault();
      return;
    }
    if (toolMode === 'bar_lock') {
      setBarLockScenePt(clamped);
      const n = sceneToNorm(clamped.x, clamped.y, rawFit);
      onBarLockPoint?.(Math.round(n.x * rawFit.fw), Math.round(n.y * rawFit.fh));
      e.preventDefault();
      return;
    }
    if (toolMode === 'calibrate') {
      setCalibratePts((prev) => {
        const next = prev.length >= 2 ? [clamped] : [...prev, clamped];
        if (next.length === 2) {
          const n1 = sceneToNorm(next[0].x, next[0].y, rawFit);
          const n2 = sceneToNorm(next[1].x, next[1].y, rawFit);
          const distPx = Math.hypot((n2.x - n1.x) * rawFit.fw, (n2.y - n1.y) * rawFit.fh);
          const safeRef = Number.isFinite(calibrationRefCm) && calibrationRefCm > 0 ? calibrationRefCm : 45;
          if (distPx >= 4) onCalibrateScale?.(safeRef / distPx, Math.round(distPx * 10) / 10, safeRef);
        }
        return next;
      });
      e.preventDefault();
    }
  };

  const onSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragRef.current) {
      onHandlePointerMove(e);
      return;
    }
    if (toolMode === 'goniometer' || toolMode === 'ruler' || toolMode === 'calibrate') {
      setPointerPreview(clientToSceneCoords(svgRef.current, e.clientX, e.clientY));
    }
  };

  // Координаты лупы: всегда в стороне от указателя, чтобы палец не перекрывал увеличение.
  const loupePos = useMemo(() => {
    if (!loupeState) return null;
    const r = 46;
    const lx =
      loupeState.x < SCENE_W * 0.5
        ? Math.min(SCENE_W - r - 12, loupeState.x + 88)
        : Math.max(r + 12, loupeState.x - 88);
    const ly =
      loupeState.y < SCENE_H * 0.45
        ? Math.min(SCENE_H - r - 28, loupeState.y + 72)
        : Math.max(r + 12, loupeState.y - 72);
    return { lx, ly, r, tx: loupeState.x, ty: loupeState.y };
  }, [loupeState]);

  // ── Smart Camera Level & Framing Guide (ТЗ §5.1) ──
  const cameraGuide = useMemo(() => {
    const tiltRaw =
      typeof cameraTiltDeg === 'number' && Number.isFinite(cameraTiltDeg)
        ? cameraTiltDeg
        : typeof result?.bilateral?.barTiltMaxDeg === 'number' && Number.isFinite(result.bilateral.barTiltMaxDeg)
          ? Math.min(15, result.bilateral.barTiltMaxDeg * 0.35)
          : 0;
    const tilt = clampScene(Math.round(tiltRaw * 10) / 10, -25, 25);
    const tiltTone: 'good' | 'warn' | 'danger' = Math.abs(tilt) <= 2 ? 'good' : Math.abs(tilt) <= 5 ? 'warn' : 'danger';
    const framing = computeCameraFramingStatus(raw?.landmarks);
    const framingText =
      framing.status === 'ok'
        ? L('Кадр ок', 'Frame OK')
        : framing.status === 'too_close'
          ? L('Отойдите дальше', 'Step back')
          : framing.status === 'too_far'
            ? L('Подойдите ближе', 'Move closer')
            : framing.status === 'off_center'
              ? L('Выровняйте по центру', 'Center athlete')
              : L('Встаньте в рамку', 'Step inside frame');
    return { tilt, tiltTone, framing, framingText };
  }, [cameraTiltDeg, result?.bilateral?.barTiltMaxDeg, raw?.landmarks, L]);

  // ── Про-оверлеи дисциплин поверх SVG (ББ / ПЛ / ТА) ──
  const disciplineSvg = useMemo(() => {
    const barPts: Array<OverlayPoint | null> = rawFrames.map((rf) => {
      const b = rf?.barPx;
      return b && Number.isFinite(b.x) && Number.isFinite(b.y) ? normToScene(b.x, b.y, rawFit) : null;
    });
    const validBars = barPts.filter((p): p is OverlayPoint => p !== null);

    // BB: нижняя stretch-зона SMH + точка разворота (Bounce vs Pause).
    let bbZone: { topY: number; bottomY: number; turnaround: OverlayPoint | null } | null = null;
    if (bbOverlay && validBars.length >= 2) {
      let minY = Infinity;
      let maxY = -Infinity;
      let bottomPt: OverlayPoint = validBars[0];
      for (const pt of validBars) {
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) {
          maxY = pt.y;
          bottomPt = pt;
        }
      }
      const span = Math.max(18, maxY - minY);
      const zoneTop = clampScene(maxY - span * 0.35, 16, SCENE_H - 26);
      const zoneBottom = clampScene(maxY + 8, zoneTop + 14, SCENE_H - 8);
      bbZone = { topY: zoneTop, bottomY: zoneBottom, turnaround: bottomPt };
    }

    // PL: линия параллели приседа (высота колена vs ТБС) + маркер мёртвой точки.
    let plParallel: { kneeY: number; hipPt: OverlayPoint; below: boolean } | null = null;
    if (plOverlay && plOverlay.showParallelLine !== false && raw?.landmarks && raw.landmarks.length >= 29) {
      const hipPt = midPoint(
        whatIfPointToScene(raw.landmarks, 23, rawFit),
        whatIfPointToScene(raw.landmarks, 24, rawFit),
      );
      const kneePt = midPoint(
        whatIfPointToScene(raw.landmarks, 25, rawFit),
        whatIfPointToScene(raw.landmarks, 26, rawFit),
      );
      if (hipPt && kneePt) {
        const below = plOverlay.belowParallel != null ? plOverlay.belowParallel : hipPt.y >= kneePt.y - 2;
        plParallel = { kneeY: kneePt.y, hipPt, below };
      }
    }
    let plSticking: { pt: OverlayPoint; velMps: number | null } | null = null;
    if (plOverlay && validBars.length > 0) {
      let sIdx: number | null =
        typeof plOverlay.stickingPointFrameIdx === 'number' && Number.isFinite(plOverlay.stickingPointFrameIdx)
          ? Math.max(0, Math.min(rawFrames.length - 1, Math.round(plOverlay.stickingPointFrameIdx)))
          : null;
      if (sIdx == null && typeof plOverlay.stickingPointPhasePct === 'number' && result?.frames?.length) {
        let best = Infinity;
        result.frames.forEach((fr, idx) => {
          const diff = Math.abs(fr.phasePct - (plOverlay.stickingPointPhasePct as number));
          if (diff < best) {
            best = diff;
            sIdx = idx;
          }
        });
      }
      const pt = sIdx != null ? (barPts[sIdx] ?? validBars[Math.floor(validBars.length / 2)]) : null;
      if (pt) {
        plSticking = {
          pt,
          velMps:
            typeof plOverlay.stickingPointVelocityMps === 'number' &&
            Number.isFinite(plOverlay.stickingPointVelocityMps)
              ? plOverlay.stickingPointVelocityMps
              : null,
        };
      }
    }

    // WL: 5-фазная цветная S-кривая + горизонтальная стрелка Bar Loop.
    let wlSCurve: {
      segments: ReturnType<typeof segmentBarPathByWlPhases>;
      startPlumbX: number;
      loopArrow: { x1: number; x2: number; y: number; cm: number | null } | null;
    } | null = null;
    if (wlOverlay && validBars.length >= 2) {
      const segments = segmentBarPathByWlPhases(barPts, wlOverlay.phases);
      const startPlumbX = validBars[0].x;
      let loopPt: OverlayPoint | null = null;
      if (typeof wlOverlay.barLoopFrameIdx === 'number' && Number.isFinite(wlOverlay.barLoopFrameIdx)) {
        const idx = Math.max(0, Math.min(barPts.length - 1, Math.round(wlOverlay.barLoopFrameIdx)));
        loopPt = barPts[idx] ?? null;
      }
      if (!loopPt) {
        let maxDx = 0;
        for (const p of validBars) {
          const dx = Math.abs(p.x - startPlumbX);
          if (dx > maxDx) {
            maxDx = dx;
            loopPt = p;
          }
        }
      }
      const loopArrow =
        loopPt && (Math.abs(loopPt.x - startPlumbX) >= 3 || (wlOverlay.barLoopCm ?? 0) > 0)
          ? {
              x1: startPlumbX,
              x2: Math.abs(loopPt.x - startPlumbX) >= 3 ? loopPt.x : startPlumbX + 22,
              y: loopPt.y,
              cm:
                typeof wlOverlay.barLoopCm === 'number' && Number.isFinite(wlOverlay.barLoopCm)
                  ? wlOverlay.barLoopCm
                  : null,
            }
          : null;
      wlSCurve = { segments, startPlumbX, loopArrow };
    }

    return { bbZone, plParallel, plSticking, wlSCurve };
  }, [rawFrames, rawFit, raw?.landmarks, bbOverlay, plOverlay, wlOverlay, result?.frames]);

  // ── Данные Side-by-Side сравнения (Rep 1 vs Rep N / Факт vs Эталон / Факт vs What-If) ──
  const compareModel = useMemo(() => {
    if (!showCompare || !result || !frame || !rawFrames.length) return null;
    const pickFrameAtMs = (targetMs: number): number => {
      let bestIdx = 0;
      let bestDiff = Infinity;
      result.frames.forEach((fr, idx) => {
        const diff = Math.abs(fr.tMs - targetMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = idx;
        }
      });
      return bestIdx;
    };
    const reps = result.vbt?.reps ?? [];
    if (compareMode === 'fact_vs_whatif') {
      const leftPose = whatIf?.ghostPose ?? raw?.landmarks ?? null;
      const rightPose = whatIf?.editedPose ?? raw?.landmarks ?? null;
      return {
        leftTitle: L('Факт (оригинал)', 'Fact (original)'),
        rightTitle: L('Правка (What-If)', 'Edited (What-If)'),
        leftGeo: buildMiniPoseGeometry(leftPose, raw?.barPx, wiDims.fw, wiDims.fh),
        rightGeo: buildMiniPoseGeometry(rightPose, raw?.barPx, wiDims.fw, wiDims.fh),
        leftTone: 'cyan' as const,
        rightTone: 'amber' as const,
        leftMeta: `${L('Колено', 'Knee')} ${degText(frame.angles.KNEE)} · ${L('ТБС', 'Hip')} ${degText(frame.angles.HIP)}`,
        rightMeta: whatIf?.active
          ? L('Живой слой правок активен', 'Live What-If edit layer active')
          : L('Откройте вкладку What-If для правок', 'Open What-If tab to edit angles'),
        deltaSummary: whatIf?.active
          ? L('Сравнение оригинальной и правленой позы на текущем кадре', 'Original vs edited pose on current frame')
          : L('Без активных правок — позы совпадают', 'No active edits — poses match'),
      };
    }

    if (compareMode === 'fact_vs_ref') {
      const refIdx = reps.length > 0 ? pickFrameAtMs(reps[0].bottomMs) : 0;
      const refRaw = compareReferenceFrame?.raw ?? rawFrames[refIdx] ?? raw;
      const refTel = compareReferenceFrame?.telemetry ?? result.frames[refIdx] ?? frame;
      const refLabel = compareReferenceFrame
        ? locale === 'en'
          ? (compareReferenceFrame.labelEn ?? 'Reference')
          : (compareReferenceFrame.labelRu ?? 'Эталон')
        : L('Эталон (повтор 1)', 'Reference (Rep 1)');
      const dKnee =
        typeof frame.angles.KNEE === 'number' && typeof refTel?.angles?.KNEE === 'number'
          ? frame.angles.KNEE - refTel.angles.KNEE
          : null;
      const dSpeed =
        typeof frame.barVyMps === 'number' && typeof refTel?.barVyMps === 'number'
          ? Math.abs(frame.barVyMps) - Math.abs(refTel.barVyMps)
          : null;
      return {
        leftTitle: L(`Текущий кадр #${frameIdx + 1}`, `Current frame #${frameIdx + 1}`),
        rightTitle: refLabel,
        leftGeo: buildMiniPoseGeometry(raw?.landmarks, raw?.barPx, rawDims.fw, rawDims.fh),
        rightGeo: buildMiniPoseGeometry(
          refRaw?.landmarks,
          refRaw?.barPx,
          refRaw?.width || rawDims.fw,
          refRaw?.height || rawDims.fh,
        ),
        leftTone: 'cyan' as const,
        rightTone: 'green' as const,
        leftMeta: `${L('Колено', 'Knee')} ${degText(frame.angles.KNEE)} · ${numText(Math.abs(frame.barVyMps))} ${L('м/с', 'm/s')}`,
        rightMeta: `${L('Колено', 'Knee')} ${degText(refTel?.angles?.KNEE)} · ${numText(Math.abs(refTel?.barVyMps ?? 0))} ${L('м/с', 'm/s')}`,
        deltaSummary: [
          dKnee != null ? `${L('Δ Колено', 'Δ Knee')} ${signedDegText(dKnee)}` : null,
          dSpeed != null
            ? `${L('Δ Скорость', 'Δ Speed')} ${dSpeed >= 0 ? '+' : '−'}${Math.abs(dSpeed).toFixed(2)} ${L('м/с', 'm/s')}`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
      };
    }

    // По умолчанию: Повтор 1 vs Повтор N (если повторов < 2 — старт vs нижняя точка).
    const idxA = reps.length >= 2 ? pickFrameAtMs(reps[0].bottomMs) : 0;
    const idxB = reps.length >= 2 ? pickFrameAtMs(reps[reps.length - 1].bottomMs) : Math.floor(rawFrames.length / 2);
    const rawA = rawFrames[idxA] ?? raw;
    const rawB = rawFrames[idxB] ?? raw;
    const telA = result.frames[idxA] ?? frame;
    const telB = result.frames[idxB] ?? frame;
    const dKnee =
      typeof telB?.angles?.KNEE === 'number' && typeof telA?.angles?.KNEE === 'number'
        ? telB.angles.KNEE - telA.angles.KNEE
        : null;
    const dTrunk =
      typeof telB?.trunkFromVerticalDeg === 'number' && typeof telA?.trunkFromVerticalDeg === 'number'
        ? telB.trunkFromVerticalDeg - telA.trunkFromVerticalDeg
        : null;
    return {
      leftTitle: reps.length >= 2 ? L('Повтор 1 (низ)', 'Rep 1 (bottom)') : L('Начало подхода', 'Set start'),
      rightTitle:
        reps.length >= 2 ? L(`Повтор ${reps.length} (низ)`, `Rep ${reps.length} (bottom)`) : L('Середина', 'Mid-set'),
      leftGeo: buildMiniPoseGeometry(
        rawA?.landmarks,
        rawA?.barPx,
        rawA?.width || rawDims.fw,
        rawA?.height || rawDims.fh,
      ),
      rightGeo: buildMiniPoseGeometry(
        rawB?.landmarks,
        rawB?.barPx,
        rawB?.width || rawDims.fw,
        rawB?.height || rawDims.fh,
      ),
      leftTone: 'cyan' as const,
      rightTone: 'amber' as const,
      leftMeta: `${L('Колено', 'Knee')} ${degText(telA?.angles?.KNEE)} · ${L('Корпус', 'Torso')} ${degText(telA?.trunkFromVerticalDeg)}`,
      rightMeta: `${L('Колено', 'Knee')} ${degText(telB?.angles?.KNEE)} · ${L('Корпус', 'Torso')} ${degText(telB?.trunkFromVerticalDeg)}`,
      deltaSummary: [
        dKnee != null ? `${L('Δ Колено', 'Δ Knee')} ${signedDegText(dKnee)}` : null,
        dTrunk != null ? `${L('Δ Корпус', 'Δ Torso')} ${signedDegText(dTrunk)}` : null,
        reps.length >= 2 && result.vbt ? `VL ${result.vbt.velocityLossPct}%` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }, [
    showCompare,
    result,
    frame,
    rawFrames,
    compareMode,
    whatIf,
    raw,
    wiDims.fw,
    wiDims.fh,
    compareReferenceFrame,
    locale,
    frameIdx,
    rawDims.fw,
    rawDims.fh,
    L,
  ]);

  // ── Точка 1-Tap Barbell Lock и расчёт 2-точечной калибровки (45 см) ──
  const resolvedBarLock = useMemo(() => {
    if (barLockScenePt) {
      const n = sceneToNorm(barLockScenePt.x, barLockScenePt.y, rawFit);
      return {
        x: barLockScenePt.x,
        y: barLockScenePt.y,
        xPx: Math.round(n.x * rawFit.fw),
        yPx: Math.round(n.y * rawFit.fh),
      };
    }
    if (barLockPx && Number.isFinite(barLockPx.x) && Number.isFinite(barLockPx.y) && rawFit.fw > 0 && rawFit.fh > 0) {
      const pt = normToScene(barLockPx.x / rawFit.fw, barLockPx.y / rawFit.fh, rawFit);
      return {
        x: clampScene(pt.x, 8, SCENE_W - 8),
        y: clampScene(pt.y, 8, SCENE_H - 8),
        xPx: Math.round(barLockPx.x),
        yPx: Math.round(barLockPx.y),
      };
    }
    return null;
  }, [barLockScenePt, barLockPx, rawFit]);

  const calibrateResult = useMemo(() => {
    if (calibratePts.length < 2) return null;
    const [p1, p2] = calibratePts;
    const n1 = sceneToNorm(p1.x, p1.y, rawFit);
    const n2 = sceneToNorm(p2.x, p2.y, rawFit);
    const distPx = Math.hypot((n2.x - n1.x) * rawFit.fw, (n2.y - n1.y) * rawFit.fh);
    const safeRef = Number.isFinite(calibrationRefCm) && calibrationRefCm > 0 ? calibrationRefCm : 45;
    const scale = distPx >= 4 ? safeRef / distPx : 0;
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const vx = p2.x - p1.x;
    const vy = p2.y - p1.y;
    const vlen = Math.hypot(vx, vy) || 1;
    const nx = (-vy / vlen) * 8;
    const ny = (vx / vlen) * 8;
    return {
      distPx,
      scale,
      refCm: safeRef,
      mx,
      my,
      jaw1a: { x: p1.x - nx, y: p1.y - ny },
      jaw1b: { x: p1.x + nx, y: p1.y + ny },
      jaw2a: { x: p2.x - nx, y: p2.y - ny },
      jaw2b: { x: p2.x + nx, y: p2.y + ny },
      label: `${safeRef.toFixed(0)} ${L('см', 'cm')} · ${Math.round(distPx)} px`,
      sub: scale > 0 ? `${scale.toFixed(3)} ${L('см/px', 'cm/px')}` : '—',
    };
  }, [calibratePts, rawFit, calibrationRefCm, L]);

  const showDisciplineHud = !!(result && frame && (bbOverlay || plOverlay || wlOverlay));

  const svgInteractiveCanvas =
    toolMode === 'goniometer' || toolMode === 'ruler' || toolMode === 'bar_lock' || toolMode === 'calibrate';
  const showToolsBar = !!(result && frame && showCoachToolbar);
  const showRepPanel = !!(
    result &&
    frame &&
    ((repChecks && repChecks.length > 0) ||
      repCue?.ru ||
      repCue?.en ||
      (kineticChainLeaks && kineticChainLeaks.length > 0))
  );
  const deltaTone = (delta: number) => (Math.abs(delta) < 1 ? 'neutral' : Math.abs(delta) >= 15 ? 'amber' : 'cyan');

  return (
    <div
      className="bv-stage"
      data-testid="biomech-video-stage"
      data-state={result ? 'ready' : 'idle'}
      data-synthetic={synthetic ? 'true' : 'false'}
      data-frame-index={frameIdx}
      data-pose={hasLandmarks ? 'true' : 'false'}
      data-tool={toolMode}
    >
      <div className="bv-stage-head">
        <div className="bv-stage-id">
          <div className="bv-kicker">
            {L('Сцена разбора', 'Analysis scene')} ·{' '}
            {synthetic
              ? L('синтетический трек', 'synthetic track')
              : showVideo
                ? L('видео MP4/MOV', 'MP4/MOV video')
                : videoUrl
                  ? L('видео загружено', 'video loaded')
                  : L('ожидание видео', 'awaiting video')}
          </div>
          <div className="bv-stage-sub">
            {result && frame
              ? L(
                  `${exerciseName ? `${exerciseName} · ` : ''}${result.planeView} · ${frameCount} кадров · ${result.meanFps} fps (PTS/VFR)`,
                  `${exerciseName ? `${exerciseName} · ` : ''}${result.planeView} · ${frameCount} ${frameCount === 1 ? 'frame' : 'frames'} · ${result.meanFps} fps (PTS/VFR)`,
                )
              : videoUrl
                ? L(
                    `${fileName || 'ролик'} · нажмите «Анализировать видео» (on-device)`,
                    `${fileName || 'clip'} · press “Analyze video” (on-device)`,
                  )
                : L(
                    'On-device CV · MediaPipe Pose 33 точки · без выгрузки видео',
                    'On-device CV · MediaPipe Pose 33 points · no video upload',
                  )}
          </div>
        </div>
        <div className="bv-stage-badges">
          {whatIf?.live3dSynced && (
            <span className="bv-chip bv-chip--green" data-testid="bv-stage-3d-sync">
              ● {L('3D Ghost синхр.', '3D Ghost synced')}
            </span>
          )}
          {result && (
            <span className={`bv-score-pill ${scoreClass(result.score.total)}`} data-testid="biomech-video-hud-score">
              {L(
                `Оценка ${Math.round(result.score.total)} · ${result.score.grade}`,
                `Score ${Math.round(result.score.total)} · ${result.score.grade}`,
              )}
            </span>
          )}
          {result && frame && (
            <span className="bv-chip bv-chip--cyan">
              {L(`Валидность ${validity.valid}/${validity.total}`, `Validity ${validity.valid}/${validity.total}`)}
            </span>
          )}
        </div>
      </div>

      {/* ── Плавающая панель инструментов тренера (Kinovea, ≥44px) ── */}
      {showToolsBar && (
        <div
          className="bv-coach-bar"
          role="toolbar"
          aria-label={L('Инструменты разметки видео', 'Video markup tools')}
          data-testid="bv-coach-toolbar"
        >
          <button
            type="button"
            className={toolMode === 'whatif' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
            aria-pressed={toolMode === 'whatif'}
            data-testid="bv-tool-whatif"
            onClick={() => setToolMode('whatif')}
          >
            {L('Суставы', 'Joints')}
          </button>
          <button
            type="button"
            className={toolMode === 'goniometer' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
            aria-pressed={toolMode === 'goniometer'}
            data-testid="bv-tool-goniometer"
            onClick={() => {
              setToolMode('goniometer');
              setPointerPreview(null);
            }}
          >
            {L('Угломер', 'Goniometer')}
          </button>
          <button
            type="button"
            className={toolMode === 'ruler' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
            aria-pressed={toolMode === 'ruler'}
            data-testid="bv-tool-ruler"
            onClick={() => {
              setToolMode('ruler');
              setPointerPreview(null);
            }}
          >
            {L('Линейка', 'Ruler')}
          </button>
          <button
            type="button"
            className={toolMode === 'floor' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
            aria-pressed={toolMode === 'floor'}
            data-testid="bv-tool-floor"
            onClick={() => setToolMode('floor')}
          >
            {L('Пол', 'Floor')}
          </button>
          <button
            type="button"
            className={toolMode === 'bar_lock' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
            aria-pressed={toolMode === 'bar_lock'}
            data-testid="bv-tool-bar-lock"
            onClick={() => {
              setToolMode('bar_lock');
              setPointerPreview(null);
            }}
          >
            {L('Захват снаряда', 'Bar lock')}
          </button>
          <button
            type="button"
            className={toolMode === 'calibrate' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
            aria-pressed={toolMode === 'calibrate'}
            data-testid="bv-tool-calibrate"
            onClick={() => {
              setToolMode('calibrate');
              setPointerPreview(null);
            }}
          >
            {L(`Калибровка ${Math.round(calibrationRefCm)} см`, `Calibrate ${Math.round(calibrationRefCm)} cm`)}
          </button>
          <button
            type="button"
            className={showGhost ? 'bv-coach-btn bv-coach-btn--ghost-on' : 'bv-coach-btn'}
            aria-pressed={showGhost}
            data-testid="bv-tool-ghost"
            onClick={() => setShowGhost((v) => !v)}
          >
            {L('Факт (Ghost)', 'Ghost')}
          </button>
          <button
            type="button"
            className={showGrid ? 'bv-coach-btn bv-coach-btn--ghost-on' : 'bv-coach-btn'}
            aria-pressed={showGrid}
            data-testid="bv-tool-grid"
            onClick={() => setShowGrid((v) => !v)}
          >
            {L('Сетка', 'Grid')}
          </button>
          <button
            type="button"
            className={showCameraGuide ? 'bv-coach-btn bv-coach-btn--ghost-on' : 'bv-coach-btn'}
            aria-pressed={showCameraGuide}
            data-testid="bv-tool-camera-guide"
            onClick={() => setShowCameraGuide((v) => !v)}
          >
            {L('Уровень / Рамка', 'Level / Frame')}
          </button>
          <button
            type="button"
            className={showSparklines ? 'bv-coach-btn bv-coach-btn--ghost-on' : 'bv-coach-btn'}
            aria-pressed={showSparklines}
            data-testid="bv-tool-sparklines"
            onClick={() => setShowSparklines((v) => !v)}
          >
            {L('Графики', 'Graphs')}
          </button>
          <button
            type="button"
            className={showCompare ? 'bv-coach-btn bv-coach-btn--ghost-on' : 'bv-coach-btn'}
            aria-pressed={showCompare}
            data-testid="bv-tool-compare"
            onClick={() => setShowCompare((v) => !v)}
          >
            {L('Сравнить', 'Compare')}
          </button>
          {(gonioPts.length > 0 ||
            rulerPts.length > 0 ||
            customFloorNormY != null ||
            barLockScenePt != null ||
            calibratePts.length > 0) && (
            <button
              type="button"
              className="bv-coach-btn bv-coach-btn--clear"
              data-testid="bv-tool-clear"
              onClick={() => {
                setGonioPts([]);
                setRulerPts([]);
                setBarLockScenePt(null);
                setCalibratePts([]);
                setCustomFloorNormY(null);
                setPointerPreview(null);
              }}
            >
              {L('Сбросить замеры', 'Clear marks')}
            </button>
          )}
          {toolMode === 'bar_lock' && (
            <span className="bv-coach-hint">
              {L('Нажмите на блин/втулку грифа для 1-Tap захвата', 'Tap the barbell plate/sleeve for 1-Tap lock')}
            </span>
          )}
          {toolMode === 'calibrate' && (
            <span className="bv-coach-hint">
              {L(
                `Отметьте 2 края блина (${Math.round(calibrationRefCm)} см) для калибровки масштаба`,
                `Mark 2 edges of the plate (${Math.round(calibrationRefCm)} cm) to calibrate scale`,
              )}
            </span>
          )}
          {toolMode === 'goniometer' && (
            <span className="bv-coach-hint">
              {L('Тапните 3 точки: A → вершина B → C', 'Tap 3 points: A → vertex B → C')}
            </span>
          )}
          {toolMode === 'ruler' && (
            <span className="bv-coach-hint">
              {cmPerPx > 0
                ? L('Тапните 2 точки для замера в см', 'Tap 2 points to measure in cm')
                : L('Нет калибровки — замер в px', 'No calibration — measuring in px')}
            </span>
          )}
          {toolMode === 'floor' && (
            <span className="bv-coach-hint">{L('Потяните линию пола вверх/вниз', 'Drag the floor line up/down')}</span>
          )}
        </div>
      )}

      <div
        className={showEmpty ? 'bv-viewport bv-viewport--empty' : 'bv-viewport'}
        data-testid="biomech-video-viewport"
      >
        <span className="bv-corner bv-corner--tl" aria-hidden="true" />
        <span className="bv-corner bv-corner--tr" aria-hidden="true" />
        <span className="bv-corner bv-corner--bl" aria-hidden="true" />
        <span className="bv-corner bv-corner--br" aria-hidden="true" />

        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            muted
            preload="metadata"
            className="bv-video"
            data-testid="biomech-video-element"
            hidden={!showVideo}
            aria-label={L(`Видео ${fileName || 'ролик'}`, `Video ${fileName || 'clip'}`)}
          />
        )}

        {svgReady && (
          <svg
            ref={svgRef}
            className={svgInteractiveCanvas ? 'bv-overlay bv-overlay--measure' : 'bv-overlay'}
            viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
            preserveAspectRatio="xMidYMid meet"
            role={whatIf?.active ? 'group' : 'img'}
            aria-label={L(
              `Сцена видеоразбора: кадр ${frameIdx + 1} из ${frameCount}, плоскость ${result.planeView}${
                whatIf?.active ? ', интерактивные хэндлы суставов' : ''
              }`,
              `Analysis scene: frame ${frameIdx + 1} of ${frameCount}, view ${result.planeView}${
                whatIf?.active ? ', interactive joint handles' : ''
              }`,
            )}
            data-testid="biomech-scene-svg"
            onPointerDown={onSvgPointerDown}
            onPointerMove={onSvgPointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
          >
            <defs>
              <clipPath id={clipId}>
                {loupePos && <circle cx={loupePos.lx.toFixed(1)} cy={loupePos.ly.toFixed(1)} r={loupePos.r} />}
              </clipPath>
            </defs>

            {/* ── Сетка / рамка камеры (rule-of-thirds + отвес) ── */}
            {showGrid && (
              <g className="bv-camera-grid" data-testid="bv-camera-grid" aria-hidden="true">
                <line x1={SCENE_W / 3} y1={0} x2={SCENE_W / 3} y2={SCENE_H} />
                <line x1={(SCENE_W * 2) / 3} y1={0} x2={(SCENE_W * 2) / 3} y2={SCENE_H} />
                <line x1={0} y1={SCENE_H / 3} x2={SCENE_W} y2={SCENE_H / 3} />
                <line x1={0} y1={(SCENE_H * 2) / 3} x2={SCENE_W} y2={(SCENE_H * 2) / 3} />
                <line className="bv-camera-plumb" x1={SCENE_W / 2} y1={0} x2={SCENE_W / 2} y2={SCENE_H} />
              </g>
            )}

            {/* ── Smart Camera Level & Framing Guide (ТЗ §5.1) ── */}
            {showCameraGuide && (
              <g className="bv-camera-guide" data-testid="bv-camera-guide" aria-hidden="true">
                <rect className="bv-cam-frame" x={192} y={24} width={256} height={312} rx={14} />
                <line className="bv-cam-ref" x1={212} y1={48} x2={428} y2={48} />
                <line className="bv-cam-ref" x1={212} y1={314} x2={428} y2={314} />
                <line className="bv-cam-horizon-ref" x1={220} y1={180} x2={420} y2={180} />
                <g transform={`rotate(${cameraGuide.tilt.toFixed(1)} 320 180)`}>
                  <line
                    className={`bv-cam-level bv-cam-level--${cameraGuide.tiltTone}`}
                    x1={250}
                    y1={180}
                    x2={390}
                    y2={180}
                  />
                  <circle className={`bv-cam-bubble bv-cam-bubble--${cameraGuide.tiltTone}`} cx={320} cy={180} r={5} />
                </g>
                <g transform="translate(392 14)">
                  <rect className="bv-cam-pill" width={234} height={22} rx={6} />
                  <text className="bv-cam-pill-text" x={117} y={14.5} textAnchor="middle">
                    {L(
                      `Уровень ${cameraGuide.tilt.toFixed(1)}° · ${cameraGuide.framingText}`,
                      `Level ${cameraGuide.tilt.toFixed(1)}° · ${cameraGuide.framingText}`,
                    )}
                  </text>
                </g>
                <g transform="translate(14 328)">
                  <rect className="bv-cam-pill" width={284} height={20} rx={6} />
                  <text className="bv-cam-pill-sub" x={142} y={13.5} textAnchor="middle">
                    {L('2.5–3.0 м · высота камеры ~100 см (пояс)', '2.5–3.0 m · camera height ~100 cm (hip)')}
                  </text>
                </g>
              </g>
            )}

            {/* ── BB: SMH Stretch Zone & Bounce/Pause turnaround marker ── */}
            {disciplineSvg.bbZone && (
              <g className="bv-bb-overlay" data-testid="bv-bb-smh-zone" aria-hidden="true">
                <rect
                  className="bv-bb-stretch-band"
                  x={24}
                  y={disciplineSvg.bbZone.topY.toFixed(1)}
                  width={SCENE_W - 48}
                  height={(disciplineSvg.bbZone.bottomY - disciplineSvg.bbZone.topY).toFixed(1)}
                  rx={6}
                />
                <rect
                  className="bv-bb-pill"
                  x={SCENE_W - 142}
                  y={(disciplineSvg.bbZone.topY + 4).toFixed(1)}
                  width={114}
                  height={20}
                  rx={6}
                />
                <text
                  className="bv-bb-pill-text"
                  x={SCENE_W - 85}
                  y={(disciplineSvg.bbZone.topY + 17.5).toFixed(1)}
                  textAnchor="middle"
                >
                  {L('Зона SMH', 'SMH Stretch Zone')}
                </text>
                {disciplineSvg.bbZone.turnaround && (
                  <g
                    transform={`translate(${disciplineSvg.bbZone.turnaround.x.toFixed(1)} ${disciplineSvg.bbZone.turnaround.y.toFixed(1)})`}
                  >
                    <rect
                      className={
                        bbOverlay?.turnaroundMode === 'BOUNCE'
                          ? 'bv-bb-turn bv-bb-turn--bounce'
                          : 'bv-bb-turn bv-bb-turn--pause'
                      }
                      x={-7}
                      y={-7}
                      width={14}
                      height={14}
                      rx={3}
                      transform="rotate(45)"
                    />
                  </g>
                )}
              </g>
            )}

            {/* ── PL: Squat parallel reference line & Sticking-point dip marker ── */}
            {disciplineSvg.plParallel && (
              <g className="bv-pl-parallel" data-testid="bv-pl-parallel-line" aria-hidden="true">
                <line
                  className={
                    disciplineSvg.plParallel.below ? 'bv-pl-line bv-pl-line--ok' : 'bv-pl-line bv-pl-line--high'
                  }
                  x1={24}
                  y1={disciplineSvg.plParallel.kneeY.toFixed(1)}
                  x2={SCENE_W - 24}
                  y2={disciplineSvg.plParallel.kneeY.toFixed(1)}
                />
                <circle
                  className={disciplineSvg.plParallel.below ? 'bv-pl-hip--ok' : 'bv-pl-hip--high'}
                  cx={disciplineSvg.plParallel.hipPt.x.toFixed(1)}
                  cy={disciplineSvg.plParallel.hipPt.y.toFixed(1)}
                  r={5.5}
                />
                <rect
                  className={
                    disciplineSvg.plParallel.below ? 'bv-pl-pill bv-pl-pill--ok' : 'bv-pl-pill bv-pl-pill--high'
                  }
                  x={SCENE_W - 156}
                  y={clampScene(disciplineSvg.plParallel.kneeY - 24, 6, SCENE_H - 28).toFixed(1)}
                  width={128}
                  height={20}
                  rx={6}
                />
                <text
                  className="bv-pl-pill-text"
                  x={SCENE_W - 92}
                  y={clampScene(disciplineSvg.plParallel.kneeY - 10.5, 20, SCENE_H - 14).toFixed(1)}
                  textAnchor="middle"
                >
                  {disciplineSvg.plParallel.below
                    ? L('Ниже параллели', 'Below parallel')
                    : L('Выше параллели', 'Above parallel')}
                </text>
              </g>
            )}
            {disciplineSvg.plSticking && (
              <g className="bv-pl-sticking" data-testid="bv-pl-sticking-point" aria-hidden="true">
                <circle
                  className="bv-pl-stick-ring"
                  cx={disciplineSvg.plSticking.pt.x.toFixed(1)}
                  cy={disciplineSvg.plSticking.pt.y.toFixed(1)}
                  r={12}
                />
                <circle
                  className="bv-pl-stick-dot"
                  cx={disciplineSvg.plSticking.pt.x.toFixed(1)}
                  cy={disciplineSvg.plSticking.pt.y.toFixed(1)}
                  r={4.2}
                />
                <g
                  transform={`translate(${clampScene(disciplineSvg.plSticking.pt.x + 14, 6, SCENE_W - 146).toFixed(1)} ${clampScene(disciplineSvg.plSticking.pt.y - 11, 6, SCENE_H - 26).toFixed(1)})`}
                >
                  <rect className="bv-pl-pill bv-pl-pill--high" width={136} height={22} rx={6} />
                  <text className="bv-pl-pill-text" x={68} y={14.5} textAnchor="middle">
                    {disciplineSvg.plSticking.velMps != null
                      ? L(
                          `Мёртв. точка · ${disciplineSvg.plSticking.velMps.toFixed(2)} м/с`,
                          `Sticking · ${disciplineSvg.plSticking.velMps.toFixed(2)} m/s`,
                        )
                      : L('Мёртвая точка', 'Sticking point')}
                  </text>
                </g>
              </g>
            )}

            {/* ── WL: 5-phase colored S-Curve Bar Path + Bar Loop deviation arrow ── */}
            {disciplineSvg.wlSCurve && (
              <g className="bv-wl-scurve" data-testid="bv-wl-scurve" aria-hidden="true">
                <line
                  className="bv-wl-plumb"
                  x1={disciplineSvg.wlSCurve.startPlumbX.toFixed(1)}
                  y1={20}
                  x2={disciplineSvg.wlSCurve.startPlumbX.toFixed(1)}
                  y2={SCENE_H - 16}
                />
                {disciplineSvg.wlSCurve.segments.map((seg) => (
                  <path key={seg.name} className="bv-wl-seg" d={seg.path} stroke={seg.color} data-wl-phase={seg.name} />
                ))}
                {disciplineSvg.wlSCurve.loopArrow && (
                  <g className="bv-wl-loop" data-testid="bv-wl-bar-loop">
                    <line
                      className="bv-wl-loop-line"
                      x1={disciplineSvg.wlSCurve.loopArrow.x1.toFixed(1)}
                      y1={disciplineSvg.wlSCurve.loopArrow.y.toFixed(1)}
                      x2={disciplineSvg.wlSCurve.loopArrow.x2.toFixed(1)}
                      y2={disciplineSvg.wlSCurve.loopArrow.y.toFixed(1)}
                    />
                    <circle
                      className="bv-wl-loop-dot"
                      cx={disciplineSvg.wlSCurve.loopArrow.x2.toFixed(1)}
                      cy={disciplineSvg.wlSCurve.loopArrow.y.toFixed(1)}
                      r={4}
                    />
                    <g
                      transform={`translate(${clampScene(Math.max(disciplineSvg.wlSCurve.loopArrow.x1, disciplineSvg.wlSCurve.loopArrow.x2) + 8, 6, SCENE_W - 112).toFixed(1)} ${clampScene(disciplineSvg.wlSCurve.loopArrow.y - 11, 6, SCENE_H - 26).toFixed(1)})`}
                    >
                      <rect className="bv-wl-pill" width={104} height={22} rx={6} />
                      <text className="bv-wl-pill-text" x={52} y={14.5} textAnchor="middle">
                        {disciplineSvg.wlSCurve.loopArrow.cm != null
                          ? `Loop ${disciplineSvg.wlSCurve.loopArrow.cm.toFixed(1)} ${L('см', 'cm')}`
                          : 'Bar Loop'}
                      </text>
                    </g>
                  </g>
                )}
              </g>
            )}

            {/* ── Линия пола (перетаскиваемая в режиме floor) ── */}
            {effectiveFloorY != null && (
              <g className="bv-floor-group">
                <line
                  className={toolMode === 'floor' ? 'bv-scene-ground bv-scene-ground--active' : 'bv-scene-ground'}
                  x1={24}
                  y1={effectiveFloorY}
                  x2={SCENE_W - 24}
                  y2={effectiveFloorY}
                />
                {toolMode === 'floor' && (
                  <g
                    role="slider"
                    aria-label={L('Линия пола', 'Floor line')}
                    aria-valuemin={0}
                    aria-valuemax={Math.round(rawFit.fh)}
                    aria-valuenow={floorPxReadout}
                    style={{ cursor: 'ns-resize', touchAction: 'none', pointerEvents: 'all' }}
                    data-testid="bv-floor-drag-handle"
                    onPointerDown={(e) => {
                      if (!isPrimaryButton(e)) return;
                      dragRef.current = {
                        kind: 'floor',
                        pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
                      };
                      setActiveDragKey('floor');
                      capturePointer(e);
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={onHandlePointerUp}
                  >
                    <rect x={24} y={effectiveFloorY - 16} width={SCENE_W - 48} height={32} fill="transparent" />
                    <rect
                      className="bv-floor-pill"
                      x={SCENE_W - 144}
                      y={Math.max(6, effectiveFloorY - 24)}
                      width={120}
                      height={20}
                      rx={6}
                    />
                    <text
                      className="bv-floor-pill-text"
                      x={SCENE_W - 84}
                      y={Math.max(20, effectiveFloorY - 10.5)}
                      textAnchor="middle"
                    >
                      {L(`Пол · y=${floorPxReadout}`, `Floor · y=${floorPxReadout}`)}
                    </text>
                  </g>
                )}
              </g>
            )}

            {scene.trailPoints >= 2 && <path className="bv-scene-trail" d={scene.trail} />}

            {/* ── Базовый скелет факта (2 слоя) ── */}
            {hasLandmarks && (
              <g data-testid="biomech-scene-skeleton" className="bv-scene-skeleton">
                {scene.links.map((l, i) => (
                  <line
                    key={`lu${i}`}
                    className="bv-scene-bone-under"
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {scene.links.map((l, i) => (
                  <line
                    key={`l${i}`}
                    className="bv-scene-bone"
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {scene.dots.map((p) => (
                  <circle
                    key={`ph${p.i}`}
                    className="bv-scene-joint-halo"
                    cx={p.x.toFixed(1)}
                    cy={p.y.toFixed(1)}
                    r={p.key ? 6.4 : 4.2}
                  />
                ))}
                {scene.dots.map((p) => (
                  <circle
                    key={`p${p.i}`}
                    className={p.key ? 'bv-scene-joint bv-scene-joint--key' : 'bv-scene-joint'}
                    cx={p.x.toFixed(1)}
                    cy={p.y.toFixed(1)}
                    r={p.key ? 4.1 : 2.7}
                  />
                ))}
              </g>
            )}

            {/* ── Подписи углов факта ── */}
            {hasLandmarks && scene.angleLabels.length > 0 && (
              <g data-testid="biomech-scene-angles" className="bv-scene-angles">
                {scene.angleLabels.map((a) => (
                  <g
                    key={a.key}
                    className="bv-scene-angle"
                    transform={`translate(${a.bx.toFixed(1)} ${a.by.toFixed(1)})`}
                  >
                    <rect className="bv-scene-angle-box" width={a.bw.toFixed(1)} height={20} rx={5} />
                    <text
                      className="bv-scene-angle-text"
                      x={(a.bw / 2).toFixed(1)}
                      y={13.6}
                      textAnchor="middle"
                      fontSize={11}
                    >
                      {a.text}
                    </text>
                  </g>
                ))}
              </g>
            )}

            {/* ── Маркер грифа факта ── */}
            {scene.bar && (
              <g data-testid="biomech-scene-bar" className="bv-scene-bar">
                <line
                  className="bv-scene-bar-line"
                  x1={(scene.bar.x - 52).toFixed(1)}
                  y1={scene.bar.y.toFixed(1)}
                  x2={(scene.bar.x + 52).toFixed(1)}
                  y2={scene.bar.y.toFixed(1)}
                />
                <circle className="bv-scene-bar-dot" cx={scene.bar.x.toFixed(1)} cy={scene.bar.y.toFixed(1)} r={7} />
                <circle className="bv-scene-bar-core" cx={scene.bar.x.toFixed(1)} cy={scene.bar.y.toFixed(1)} r={2.6} />
                {scene.barShift && (
                  <>
                    <line
                      className="bv-scene-bar-shift-line"
                      x1={scene.bar.x.toFixed(1)}
                      y1={scene.bar.y.toFixed(1)}
                      x2={scene.barShift.x.toFixed(1)}
                      y2={scene.barShift.y.toFixed(1)}
                    />
                    <circle
                      className="bv-scene-bar-shift"
                      cx={scene.barShift.x.toFixed(1)}
                      cy={scene.barShift.y.toFixed(1)}
                      r={6}
                    />
                  </>
                )}
              </g>
            )}

            {/* ── What-If слой: призрак факта + правленая поза + сплайн + все хэндлы ── */}
            {whatIfGeom && (
              <g className="bv-scene-whatif" data-testid="biomech-scene-whatif">
                {showGhost && whatIfGeom.ghostLinks.length > 0 && (
                  <g className="bv-scene-whatif-ghost" data-testid="whatif-ghost-pose" aria-hidden="true">
                    {whatIfGeom.ghostLinks.map((l, i) => (
                      <line
                        key={`wg${i}`}
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                  </g>
                )}
                {whatIfGeom.editedLinks.length > 0 && (
                  <g className="bv-scene-whatif-edited" data-testid="whatif-edited-pose">
                    {whatIfGeom.editedLinks.map((l, i) => (
                      <line
                        key={`we${i}`}
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                  </g>
                )}

                {/* Сплайн траектории грифа (3–5 контрольных узлов) */}
                {whatIfGeom.splineBasePath && (
                  <path className="bv-whatif-spline-base" d={whatIfGeom.splineBasePath} aria-hidden="true" />
                )}
                {whatIfGeom.splineEditedPath && (
                  <path
                    className="bv-whatif-spline-edited"
                    d={whatIfGeom.splineEditedPath}
                    data-testid="whatif-bar-spline"
                    aria-hidden="true"
                  />
                )}

                {/* Живая дуга угла при наведении/drag */}
                {focusArc && (
                  <g className="bv-whatif-arc" data-testid="whatif-angle-arc" aria-hidden="true">
                    {focusArc.ghostArc && Math.abs(focusArc.delta) >= 1 && (
                      <path className="bv-whatif-arc-ghost" d={focusArc.ghostArc.arcPath} />
                    )}
                    <path
                      className={`bv-whatif-arc-wedge bv-whatif-arc-wedge--${deltaTone(focusArc.delta)}`}
                      d={focusArc.arc.wedgePath}
                    />
                    <path
                      className={`bv-whatif-arc-line bv-whatif-arc-line--${deltaTone(focusArc.delta)}`}
                      d={focusArc.arc.arcPath}
                    />
                    <g
                      transform={`translate(${clampScene(focusArc.arc.labelX - 46, 6, SCENE_W - 102).toFixed(1)} ${clampScene(focusArc.arc.labelY - 12, 6, SCENE_H - 30).toFixed(1)})`}
                    >
                      <rect className="bv-whatif-arc-pill" width={96} height={24} rx={6} />
                      <text className="bv-whatif-arc-text" x={48} y={15.5} textAnchor="middle">
                        {Math.abs(focusArc.delta) >= 0.8
                          ? `${Math.round(focusArc.factDeg)}° → ${Math.round(focusArc.editedDeg)}°`
                          : `${Math.round(focusArc.editedDeg)}°`}
                      </text>
                    </g>
                  </g>
                )}

                {toolMode === 'whatif' && (
                  <g className="bv-scene-whatif-handles" data-testid="whatif-handles">
                    {/* 12 суставных хэндлов */}
                    {whatIfGeom.handles.map((h) => {
                      const copy = resolveHandleTitle(h.joint, h.label, h.legacyAria, L);
                      const activeHandle = activeDragKey === h.key || hoverKey === h.key;
                      return (
                        <g
                          key={h.key}
                          role="button"
                          tabIndex={0}
                          aria-label={copy.aria}
                          style={{ cursor: 'grab', touchAction: 'none', pointerEvents: 'all' }}
                          onPointerEnter={() => setHoverKey(h.key)}
                          onPointerLeave={() => setHoverKey((prev) => (prev === h.key ? null : prev))}
                          onPointerDown={(e) => onWhatIfHandleDown(h, e)}
                          onPointerMove={onHandlePointerMove}
                          onPointerUp={onHandlePointerUp}
                          onPointerCancel={onHandlePointerUp}
                          onKeyDown={(e) => onWhatIfHandleKey(h.joint, h.side, e)}
                        >
                          <title>{copy.title}</title>
                          <circle
                            className="bv-scene-whatif-handle-hit"
                            data-whatif-hit={h.key}
                            cx={h.x.toFixed(1)}
                            cy={h.y.toFixed(1)}
                            r={whatIfHitR}
                            fill="transparent"
                          />
                          <circle
                            className={
                              activeHandle
                                ? 'bv-scene-whatif-handle bv-scene-whatif-handle--drag'
                                : h.legacyAria
                                  ? 'bv-scene-whatif-handle'
                                  : 'bv-scene-whatif-handle bv-scene-whatif-handle--minor'
                            }
                            data-testid={`whatif-handle-${h.joint}-${h.side}`}
                            data-whatif-joint={h.joint}
                            data-whatif-side={h.side}
                            cx={h.x.toFixed(1)}
                            cy={h.y.toFixed(1)}
                            r={h.legacyAria ? 10 : 8}
                          />
                        </g>
                      );
                    })}

                    {/* Хэндл корпуса */}
                    {whatIfGeom.torsoHandle && (
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={resolveHandleTitle('torso', L('Корпус', 'Torso'), false, L).aria}
                        style={{ cursor: 'grab', touchAction: 'none', pointerEvents: 'all' }}
                        onPointerEnter={() => setHoverKey('torso')}
                        onPointerLeave={() => setHoverKey((prev) => (prev === 'torso' ? null : prev))}
                        onPointerDown={onTorsoHandleDown}
                        onPointerMove={onHandlePointerMove}
                        onPointerUp={onHandlePointerUp}
                        onPointerCancel={onHandlePointerUp}
                        onKeyDown={(e) => onWhatIfHandleKey('torso', 'L', e)}
                      >
                        <title>{resolveHandleTitle('torso', L('Корпус', 'Torso'), false, L).title}</title>
                        <circle
                          cx={whatIfGeom.torsoHandle.x.toFixed(1)}
                          cy={whatIfGeom.torsoHandle.y.toFixed(1)}
                          r={whatIfHitR * 0.85}
                          fill="transparent"
                        />
                        <rect
                          className={
                            activeDragKey === 'torso' || hoverKey === 'torso'
                              ? 'bv-whatif-torso-handle bv-whatif-torso-handle--drag'
                              : 'bv-whatif-torso-handle'
                          }
                          data-testid="whatif-handle-torso"
                          x={(whatIfGeom.torsoHandle.x - 8).toFixed(1)}
                          y={(whatIfGeom.torsoHandle.y - 8).toFixed(1)}
                          width={16}
                          height={16}
                          rx={4}
                          transform={`rotate(45 ${whatIfGeom.torsoHandle.x.toFixed(1)} ${whatIfGeom.torsoHandle.y.toFixed(1)})`}
                        />
                      </g>
                    )}

                    {/* Хэндл грифа */}
                    {whatIfGeom.barHandle && (
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={resolveHandleTitle('bar', L('Гриф', 'Bar'), false, L).aria}
                        style={{ cursor: 'move', touchAction: 'none', pointerEvents: 'all' }}
                        onPointerDown={onBarHandleDown}
                        onPointerMove={onHandlePointerMove}
                        onPointerUp={onHandlePointerUp}
                        onPointerCancel={onHandlePointerUp}
                      >
                        <title>{resolveHandleTitle('bar', L('Гриф', 'Bar'), false, L).title}</title>
                        <line
                          className="bv-whatif-bar-delta"
                          x1={whatIfGeom.barHandle.factX.toFixed(1)}
                          y1={whatIfGeom.barHandle.factY.toFixed(1)}
                          x2={whatIfGeom.barHandle.x.toFixed(1)}
                          y2={whatIfGeom.barHandle.y.toFixed(1)}
                        />
                        <circle
                          cx={whatIfGeom.barHandle.x.toFixed(1)}
                          cy={whatIfGeom.barHandle.y.toFixed(1)}
                          r={Math.min(28, whatIfHitR)}
                          fill="transparent"
                        />
                        <circle
                          className={
                            activeDragKey === 'bar'
                              ? 'bv-whatif-bar-handle bv-whatif-bar-handle--drag'
                              : 'bv-whatif-bar-handle'
                          }
                          data-testid="whatif-handle-bar"
                          cx={whatIfGeom.barHandle.x.toFixed(1)}
                          cy={whatIfGeom.barHandle.y.toFixed(1)}
                          r={11}
                        />
                        <circle
                          cx={whatIfGeom.barHandle.x.toFixed(1)}
                          cy={whatIfGeom.barHandle.y.toFixed(1)}
                          r={3}
                          fill="#050b16"
                          pointerEvents="none"
                        />
                      </g>
                    )}

                    {/* Узлы сплайна траектории грифа (3–5) */}
                    {whatIfGeom.splineNodes.map((node) => (
                      <g
                        key={`bsn-${node.index}`}
                        role="button"
                        tabIndex={0}
                        aria-label={L(
                          `Узел сплайна грифа ${node.index + 1} (${Math.round(node.phasePct)}%): перетащите для смещения`,
                          `Bar path spline node ${node.index + 1} (${Math.round(node.phasePct)}%): drag to offset`,
                        )}
                        style={{ cursor: 'move', touchAction: 'none', pointerEvents: 'all' }}
                        onPointerDown={(e) => onSplineNodeDown(node, e)}
                        onPointerMove={onHandlePointerMove}
                        onPointerUp={onHandlePointerUp}
                        onPointerCancel={onHandlePointerUp}
                      >
                        <circle cx={node.x.toFixed(1)} cy={node.y.toFixed(1)} r={20} fill="transparent" />
                        <circle
                          className={
                            activeDragKey === `bar-node-${node.index}`
                              ? 'bv-whatif-spline-node bv-whatif-spline-node--drag'
                              : 'bv-whatif-spline-node'
                          }
                          data-testid={`whatif-handle-bar-node-${node.index}`}
                          cx={node.x.toFixed(1)}
                          cy={node.y.toFixed(1)}
                          r={7}
                        />
                      </g>
                    ))}
                  </g>
                )}
              </g>
            )}

            {/* ── Интерактивный 3-точечный угломер ── */}
            {gonioPts.length > 0 && (
              <g className="bv-measure-gonio" data-testid="bv-goniometer-overlay">
                {gonioPts.length === 1 && pointerPreview && toolMode === 'goniometer' && (
                  <line
                    className="bv-measure-line-preview"
                    x1={gonioPts[0].x}
                    y1={gonioPts[0].y}
                    x2={pointerPreview.x}
                    y2={pointerPreview.y}
                  />
                )}
                {gonioPts.length >= 2 && (
                  <line
                    className="bv-measure-line"
                    x1={gonioPts[0].x}
                    y1={gonioPts[0].y}
                    x2={gonioPts[1].x}
                    y2={gonioPts[1].y}
                  />
                )}
                {gonioPts.length === 2 && pointerPreview && toolMode === 'goniometer' && (
                  <line
                    className="bv-measure-line-preview"
                    x1={gonioPts[1].x}
                    y1={gonioPts[1].y}
                    x2={pointerPreview.x}
                    y2={pointerPreview.y}
                  />
                )}
                {gonioPts.length === 3 && (
                  <>
                    <line
                      className="bv-measure-line"
                      x1={gonioPts[1].x}
                      y1={gonioPts[1].y}
                      x2={gonioPts[2].x}
                      y2={gonioPts[2].y}
                    />
                    {gonioResult?.arc && (
                      <>
                        <path className="bv-measure-wedge" d={gonioResult.arc.wedgePath} />
                        <path className="bv-measure-arc" d={gonioResult.arc.arcPath} />
                      </>
                    )}
                    {gonioResult && (
                      <g
                        transform={`translate(${clampScene((gonioResult.arc?.labelX ?? gonioPts[1].x) - 34, 6, SCENE_W - 74).toFixed(1)} ${clampScene((gonioResult.arc?.labelY ?? gonioPts[1].y) - 11, 6, SCENE_H - 28).toFixed(1)})`}
                      >
                        <rect className="bv-measure-pill" width={68} height={22} rx={6} />
                        <text
                          className="bv-measure-text"
                          x={34}
                          y={14.5}
                          textAnchor="middle"
                          data-testid="bv-goniometer-angle"
                        >
                          {gonioResult.deg.toFixed(1)}°
                        </text>
                      </g>
                    )}
                  </>
                )}
                {gonioPts.map((pt, idx) => (
                  <g
                    key={`gp-${idx}`}
                    style={{ cursor: 'move', touchAction: 'none', pointerEvents: 'all' }}
                    onPointerDown={(e) => {
                      if (!isPrimaryButton(e)) return;
                      dragRef.current = {
                        kind: 'goniometer',
                        index: idx,
                        pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
                      };
                      capturePointer(e);
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={onHandlePointerUp}
                  >
                    <circle cx={pt.x} cy={pt.y} r={18} fill="transparent" />
                    <circle className="bv-measure-pin" cx={pt.x} cy={pt.y} r={6} />
                  </g>
                ))}
              </g>
            )}

            {/* ── Интерактивная калиброванная линейка (см) ── */}
            {rulerPts.length > 0 && (
              <g className="bv-measure-ruler" data-testid="bv-ruler-overlay">
                {rulerPts.length === 1 && pointerPreview && toolMode === 'ruler' && (
                  <line
                    className="bv-measure-line-preview"
                    x1={rulerPts[0].x}
                    y1={rulerPts[0].y}
                    x2={pointerPreview.x}
                    y2={pointerPreview.y}
                  />
                )}
                {rulerPts.length === 2 && (
                  <>
                    <line
                      className="bv-measure-line bv-measure-line--ruler"
                      x1={rulerPts[0].x}
                      y1={rulerPts[0].y}
                      x2={rulerPts[1].x}
                      y2={rulerPts[1].y}
                    />
                    {rulerResult && (
                      <g
                        transform={`translate(${clampScene(rulerResult.mx - 54, 6, SCENE_W - 114).toFixed(1)} ${clampScene(rulerResult.my - 28, 6, SCENE_H - 36).toFixed(1)})`}
                      >
                        <rect className="bv-measure-pill bv-measure-pill--ruler" width={108} height={32} rx={7} />
                        <text
                          className="bv-measure-text"
                          x={54}
                          y={13.5}
                          textAnchor="middle"
                          data-testid="bv-ruler-value"
                        >
                          {rulerResult.label}
                        </text>
                        <text className="bv-measure-sub" x={54} y={26} textAnchor="middle">
                          {rulerResult.sub}
                        </text>
                      </g>
                    )}
                  </>
                )}
                {rulerPts.map((pt, idx) => (
                  <g
                    key={`rp-${idx}`}
                    style={{ cursor: 'move', touchAction: 'none', pointerEvents: 'all' }}
                    onPointerDown={(e) => {
                      if (!isPrimaryButton(e)) return;
                      dragRef.current = {
                        kind: 'ruler',
                        index: idx,
                        pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
                      };
                      capturePointer(e);
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={onHandlePointerUp}
                  >
                    <circle cx={pt.x} cy={pt.y} r={18} fill="transparent" />
                    <circle className="bv-measure-pin bv-measure-pin--ruler" cx={pt.x} cy={pt.y} r={6} />
                  </g>
                ))}
              </g>
            )}

            {/* ── Kinovea 1-Tap Barbell Lock target reticle ── */}
            {resolvedBarLock && (
              <g
                className="bv-bar-lock"
                data-testid="bv-bar-lock-reticle"
                style={{ cursor: 'move', touchAction: 'none', pointerEvents: 'all' }}
                onPointerDown={(e) => {
                  if (!isPrimaryButton(e)) return;
                  dragRef.current = {
                    kind: 'barLock',
                    pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
                  };
                  capturePointer(e);
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onPointerMove={onHandlePointerMove}
                onPointerUp={onHandlePointerUp}
              >
                <circle cx={resolvedBarLock.x} cy={resolvedBarLock.y} r={22} fill="transparent" />
                <circle className="bv-bar-lock-outer" cx={resolvedBarLock.x} cy={resolvedBarLock.y} r={16} />
                <circle className="bv-bar-lock-inner" cx={resolvedBarLock.x} cy={resolvedBarLock.y} r={5} />
                <line
                  className="bv-bar-lock-cross"
                  x1={resolvedBarLock.x - 22}
                  y1={resolvedBarLock.y}
                  x2={resolvedBarLock.x + 22}
                  y2={resolvedBarLock.y}
                />
                <line
                  className="bv-bar-lock-cross"
                  x1={resolvedBarLock.x}
                  y1={resolvedBarLock.y - 22}
                  x2={resolvedBarLock.x}
                  y2={resolvedBarLock.y + 22}
                />
                <g
                  transform={`translate(${clampScene(resolvedBarLock.x + 18, 6, SCENE_W - 134).toFixed(1)} ${clampScene(resolvedBarLock.y - 11, 6, SCENE_H - 26).toFixed(1)})`}
                >
                  <rect className="bv-bar-lock-pill" width={126} height={22} rx={6} />
                  <text className="bv-bar-lock-text" x={63} y={14.5} textAnchor="middle">
                    {L(
                      `Захват · ${resolvedBarLock.xPx},${resolvedBarLock.yPx}`,
                      `Lock · ${resolvedBarLock.xPx},${resolvedBarLock.yPx}`,
                    )}
                  </text>
                </g>
              </g>
            )}

            {/* ── Kinovea 2-Point Plate Caliper (калибровка 45 см) ── */}
            {calibratePts.length > 0 && (
              <g className="bv-calibrate" data-testid="bv-calibrate-caliper">
                {calibratePts.length === 1 && pointerPreview && toolMode === 'calibrate' && (
                  <line
                    className="bv-measure-line-preview"
                    x1={calibratePts[0].x}
                    y1={calibratePts[0].y}
                    x2={pointerPreview.x}
                    y2={pointerPreview.y}
                  />
                )}
                {calibratePts.length === 2 && calibrateResult && (
                  <>
                    <line
                      className="bv-calibrate-line"
                      x1={calibratePts[0].x}
                      y1={calibratePts[0].y}
                      x2={calibratePts[1].x}
                      y2={calibratePts[1].y}
                    />
                    <line
                      className="bv-calibrate-jaw"
                      x1={calibrateResult.jaw1a.x}
                      y1={calibrateResult.jaw1a.y}
                      x2={calibrateResult.jaw1b.x}
                      y2={calibrateResult.jaw1b.y}
                    />
                    <line
                      className="bv-calibrate-jaw"
                      x1={calibrateResult.jaw2a.x}
                      y1={calibrateResult.jaw2a.y}
                      x2={calibrateResult.jaw2b.x}
                      y2={calibrateResult.jaw2b.y}
                    />
                    <g
                      transform={`translate(${clampScene(calibrateResult.mx - 62, 6, SCENE_W - 130).toFixed(1)} ${clampScene(calibrateResult.my - 32, 6, SCENE_H - 38).toFixed(1)})`}
                    >
                      <rect className="bv-calibrate-pill" width={124} height={32} rx={7} />
                      <text
                        className="bv-measure-text"
                        x={62}
                        y={13.5}
                        textAnchor="middle"
                        data-testid="bv-calibrate-value"
                      >
                        {calibrateResult.label}
                      </text>
                      <text className="bv-measure-sub" x={62} y={26} textAnchor="middle">
                        {calibrateResult.sub}
                      </text>
                    </g>
                  </>
                )}
                {calibratePts.map((pt, idx) => (
                  <g
                    key={`cp-${idx}`}
                    style={{ cursor: 'move', touchAction: 'none', pointerEvents: 'all' }}
                    onPointerDown={(e) => {
                      if (!isPrimaryButton(e)) return;
                      dragRef.current = {
                        kind: 'calibrate',
                        index: idx,
                        pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
                      };
                      capturePointer(e);
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={onHandlePointerUp}
                  >
                    <circle cx={pt.x} cy={pt.y} r={18} fill="transparent" />
                    <circle className="bv-calibrate-pin" cx={pt.x} cy={pt.y} r={6} />
                  </g>
                ))}
              </g>
            )}

            {/* ── Круглая лупа 2× при перетаскивании ── */}
            {loupePos && loupeState && (
              <g className="bv-loupe" data-testid="bv-loupe-magnifier" aria-hidden="true">
                <circle
                  className="bv-loupe-bg"
                  cx={loupePos.lx.toFixed(1)}
                  cy={loupePos.ly.toFixed(1)}
                  r={loupePos.r}
                />
                <g clipPath={`url(#${clipId})`}>
                  <g
                    transform={`translate(${loupePos.lx.toFixed(1)} ${loupePos.ly.toFixed(1)}) scale(2) translate(${(-loupePos.tx).toFixed(1)} ${(-loupePos.ty).toFixed(1)})`}
                  >
                    {scene.links.map((l, i) => (
                      <line
                        key={`ml${i}`}
                        className="bv-scene-bone"
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                    {whatIfGeom?.ghostLinks.map((l, i) => (
                      <line
                        key={`mg${i}`}
                        className="bv-loupe-ghost"
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                    {whatIfGeom?.editedLinks.map((l, i) => (
                      <line
                        key={`me${i}`}
                        className="bv-loupe-edited"
                        x1={l.x1.toFixed(1)}
                        y1={l.y1.toFixed(1)}
                        x2={l.x2.toFixed(1)}
                        y2={l.y2.toFixed(1)}
                      />
                    ))}
                  </g>
                  <line
                    className="bv-loupe-cross"
                    x1={loupePos.lx - 14}
                    y1={loupePos.ly}
                    x2={loupePos.lx + 14}
                    y2={loupePos.ly}
                  />
                  <line
                    className="bv-loupe-cross"
                    x1={loupePos.lx}
                    y1={loupePos.ly - 14}
                    x2={loupePos.lx}
                    y2={loupePos.ly + 14}
                  />
                </g>
                <circle
                  className="bv-loupe-ring"
                  cx={loupePos.lx.toFixed(1)}
                  cy={loupePos.ly.toFixed(1)}
                  r={loupePos.r}
                />
                <rect
                  className="bv-loupe-badge"
                  x={(loupePos.lx - 48).toFixed(1)}
                  y={(loupePos.ly + loupePos.r - 4).toFixed(1)}
                  width={96}
                  height={loupeState.sub ? 26 : 18}
                  rx={6}
                />
                <text
                  className="bv-loupe-readout"
                  x={loupePos.lx.toFixed(1)}
                  y={(loupePos.ly + loupePos.r + 9).toFixed(1)}
                  textAnchor="middle"
                >
                  {loupeState.readout}
                </text>
                {loupeState.sub && (
                  <text
                    className="bv-loupe-sub"
                    x={loupePos.lx.toFixed(1)}
                    y={(loupePos.ly + loupePos.r + 19).toFixed(1)}
                    textAnchor="middle"
                  >
                    {loupeState.sub}
                  </text>
                )}
              </g>
            )}
          </svg>
        )}

        {result && frame && !hasScene && (
          <div className="bv-scene-honest" data-testid="biomech-scene-no-landmarks">
            <div className="bv-scene-honest-title">
              {L('Для кадра нет landmark-данных', 'No landmark data for this frame')}
            </div>
            <div className="bv-scene-honest-text">
              {L(
                'Скелет и гриф не рисуются, чтобы не подменять позу выдумкой. Числовые метрики кадра остаются в HUD и таймлайне.',
                'Skeleton and bar are not drawn so the pose is not replaced with an invention. Numeric frame metrics remain in the HUD and timeline.',
              )}
            </div>
          </div>
        )}

        {result && frame && (
          <div className="bv-hud" data-testid="biomech-video-hud">
            <div className="bv-hud-row">
              <span className="bv-hud-k">{L('Кадр', 'Frame')}</span>
              <span>
                {frameIdx + 1}/{frameCount} · PTS {frame.tMs} {L('мс', 'ms')}
              </span>
            </div>
            <div className="bv-hud-row">
              <span className="bv-hud-k">{L('Плоскость', 'Plane')}</span>
              <span>
                {result.planeView} · {L('валидность', 'validity')} {validity.valid}/{validity.total}
                {validity.low > 0 ? ` · low-precision ${validity.low}` : ''}
                {validity.na > 0 ? ` · N/A ${validity.na}` : ''}
              </span>
            </div>
            <div className="bv-hud-row">
              <span className="bv-hud-k">{L('Оценка', 'Score')}</span>
              <span>
                {Math.round(result.score.total)}/100 · {result.score.grade}
                {frame.occluded ? L(' · окклюзия', ' · occlusion') : ''}
                {frame.manualEdited ? L(' · ручная правка', ' · manual edit') : ''}
              </span>
            </div>
            {showRepHud && (
              <div className="bv-hud-row bv-rep-hud-row">
                {repPhaseLabel && (
                  <span className="bv-rep-hud-chip" data-testid="biomech-video-hud-rep-phase">
                    {L(`Фаза: ${repPhaseLabel}`, `Phase: ${repPhaseLabel}`)}
                  </span>
                )}
                {repScoreValue != null && (
                  <span
                    className={`bv-rep-hud-chip bv-rep-hud-chip--score${repStatus ? ` bv-rep-hud-chip--${repStatus}` : ''}`}
                    data-testid="biomech-video-hud-rep-score"
                  >
                    {repIndex != null && repCount != null
                      ? `${L(`Повтор ${repIndex}/${repCount}`, `Rep ${repIndex}/${repCount}`)} · `
                      : ''}
                    {Math.round(repScoreValue)}/100
                  </span>
                )}
                {speedValue != null && (
                  <span className="bv-rep-hud-chip" data-testid="biomech-video-hud-rep-speed">
                    {speedText}
                  </span>
                )}
              </div>
            )}
            <div className="bv-hud-defects">
              {activeDefects.length > 0 ? (
                activeDefects.map((d, i) => (
                  <span
                    key={`${d.code}-${i}`}
                    className={`bv-tag ${d.severity === 'danger' ? 'bv-tag--danger' : 'bv-tag--amber'}`}
                  >
                    {d.code}
                  </span>
                ))
              ) : (
                <span className="bv-tag bv-tag--ok">{L('дефектов на кадре нет', 'no defects on this frame')}</span>
              )}
            </div>
          </div>
        )}

        {synthetic && result && (
          <div className="bv-synth-badge" data-testid="biomech-video-synthetic-note">
            {L('Синтетическое демо (не реальное видео)', 'Synthetic demo (not a real video)')}
          </div>
        )}

        {videoUrl && !result && (
          <div className="bv-video-hint" data-testid="biomech-video-ready-hint">
            {L(
              `Видео загружено: ${fileName || 'ролик'} · нажмите «Анализировать видео» (on-device, офлайн)`,
              `Video loaded: ${fileName || 'clip'} · press “Analyze video” (on-device, offline)`,
            )}
          </div>
        )}

        {showEmpty && (
          <div className="bv-stage-empty" data-testid="biomech-video-stage-empty">
            <div className="bv-empty-icon" aria-hidden="true">
              ▶
            </div>
            <div className="bv-kicker">{L('Сцена ожидает видео', 'Scene awaits video')}</div>
            <div className="bv-empty-title">
              {L('Загрузите MP4/MOV или запустите демо', 'Load an MP4/MOV or run a demo')}
            </div>
            <div className="bv-empty-text">
              {L(
                'Анализ идёт on-device: MediaPipe Pose 33 точки, PTS/VFR, скелет, углы, моменты, дефекты и VBT. Видео не выгружается в сеть.',
                'Analysis runs on-device: MediaPipe Pose 33 points, PTS/VFR, skeleton, angles, moments, defects and VBT. Video is not uploaded to the network.',
              )}
            </div>
            <div className="bv-empty-demos" role="group" aria-label={L('Демо-треки разбора', 'Analysis demo tracks')}>
              {EMPTY_DEMOS.map((d) => (
                <button
                  key={d.variant}
                  type="button"
                  className="bv-btn bv-btn--ghost"
                  data-testid={`biomech-video-empty-demo-${d.suffix}`}
                  disabled={busy}
                  onClick={() => onRunDemo(d.variant)}
                >
                  {L(d.label, d.labelEn)}
                </button>
              ))}
              {EXTRA_DEMOS.map((d) => (
                <button
                  key={d.variant}
                  type="button"
                  className="bv-btn bv-btn--ghost bv-btn--demo-extra"
                  data-testid={`biomech-video-empty-extra-${d.suffix}`}
                  disabled={busy}
                  onClick={() => onRunDemo(d.variant)}
                >
                  {L(d.label, d.labelEn)}
                </button>
              ))}
            </div>
            <div className="bv-empty-note">
              {L(
                'Демо — синтетические треки (без внешних видео), честно помечаются в сцене.',
                'Demos are synthetic tracks (no external videos), honestly labeled in the scene.',
              )}
            </div>
          </div>
        )}

        {busy && (
          <div className="bv-stage-progress" role="status" aria-live="polite">
            <div className="bv-stage-progress-head">
              {L(`Анализ on-device… ${Math.round(progress)}%`, `On-device analysis… ${Math.round(progress)}%`)}
            </div>
            <div className="bv-progress">
              <div className="bv-progress-fill" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
            </div>
            <div className="bv-stage-progress-sub">Pose Landmarker GPU → CPU/XNNPACK fallback · PTS/VFR</div>
          </div>
        )}
      </div>

      {/* ── Про-панель дисциплины на сцене (ББ / ПЛ / ТА) ── */}
      {showDisciplineHud && (
        <div className="bv-stage-disc-hud" data-testid="bv-stage-discipline-hud">
          {plOverlay && (
            <div className="bv-pl-hud" data-testid="bv-stage-pl-lights">
              <div
                className="bv-pl-lights"
                role="status"
                aria-label={L('Судейские огни IPF/WRPF', 'IPF/WRPF referee lights')}
              >
                {plOverlay.lights.map((white, idx) => (
                  <span
                    key={idx}
                    className={white ? 'bv-pl-orb bv-pl-orb--white' : 'bv-pl-orb bv-pl-orb--red'}
                    data-light={white ? 'white' : 'red'}
                    title={
                      white ? L('Белый (засчитано)', 'White (good lift)') : L('Красный (нарушение)', 'Red (no lift)')
                    }
                  >
                    {['L', 'C', 'R'][idx]}
                  </span>
                ))}
              </div>
              <span
                className={
                  plOverlay.lights.filter(Boolean).length >= 2
                    ? 'bv-disc-pill bv-disc-pill--ok'
                    : 'bv-disc-pill bv-disc-pill--bad'
                }
              >
                {plOverlay.lights.filter(Boolean).length >= 2
                  ? L('ЗАСЧИТАНО', 'GOOD LIFT')
                  : L('НЕ ЗАСЧИТАНО', 'NO LIFT')}
              </span>
              {(plOverlay.violationRu || plOverlay.violationEn) && (
                <span className="bv-pl-violation">
                  {locale === 'en'
                    ? (plOverlay.violationEn ?? plOverlay.violationRu)
                    : (plOverlay.violationRu ?? plOverlay.violationEn)}
                </span>
              )}
            </div>
          )}

          {bbOverlay && (
            <div className="bv-bb-hud" data-testid="bv-stage-bb-hud">
              {typeof bbOverlay.smhIndex === 'number' && Number.isFinite(bbOverlay.smhIndex) && (
                <span className="bv-disc-pill bv-disc-pill--cyan">
                  SMH <b>{Math.round(bbOverlay.smhIndex)}</b>
                </span>
              )}
              {bbOverlay.turnaroundMode && (
                <span
                  className={
                    bbOverlay.turnaroundMode === 'BOUNCE'
                      ? 'bv-disc-pill bv-disc-pill--bad'
                      : 'bv-disc-pill bv-disc-pill--ok'
                  }
                >
                  {bbOverlay.turnaroundMode === 'BOUNCE'
                    ? L('Отбив (Bounce)', 'Bounce')
                    : bbOverlay.turnaroundMode === 'PAUSE'
                      ? L('Пауза (Pause)', 'Pause')
                      : L('Контроль', 'Controlled')}
                </span>
              )}
              {typeof bbOverlay.momentumPct === 'number' && Number.isFinite(bbOverlay.momentumPct) && (
                <span className="bv-disc-pill bv-disc-pill--amber">
                  {L('Инерция', 'Momentum')} <b>{Math.round(bbOverlay.momentumPct)}%</b>
                </span>
              )}
              {typeof bbOverlay.effectiveTutSec === 'number' && Number.isFinite(bbOverlay.effectiveTutSec) && (
                <span className="bv-disc-pill">
                  TUT{' '}
                  <b>
                    {bbOverlay.effectiveTutSec.toFixed(1)} {L('с', 's')}
                  </b>
                </span>
              )}
              {typeof bbOverlay.sfr === 'number' && Number.isFinite(bbOverlay.sfr) && (
                <span className="bv-disc-pill bv-disc-pill--ok">
                  SFR <b>{bbOverlay.sfr.toFixed(1)}</b>
                </span>
              )}
              {typeof bbOverlay.stimulatingReps === 'number' && Number.isFinite(bbOverlay.stimulatingReps) && (
                <span className="bv-disc-pill">
                  {L('Стим. повт.', 'Stim. reps')} <b>{Math.round(bbOverlay.stimulatingReps)}</b>
                </span>
              )}
              {bbOverlay.lengthenedPartials && (
                <span className="bv-disc-pill bv-disc-pill--cyan">
                  {L('Удлинённые частичные', 'Lengthened Partials')}
                </span>
              )}
            </div>
          )}

          {wlOverlay && (
            <div className="bv-wl-hud" data-testid="bv-stage-wl-hud">
              <div className="bv-wl-legend">
                {(Object.keys(WL_PHASE_COLORS) as WlPhaseKey[]).map((pk) => (
                  <span key={pk} className="bv-wl-leg-item">
                    <i style={{ background: WL_PHASE_COLORS[pk] }} aria-hidden="true" />
                    {locale === 'en' ? WL_PHASE_LABELS[pk].en : WL_PHASE_LABELS[pk].ru}
                  </span>
                ))}
              </div>
              <div className="bv-wl-metrics">
                {typeof wlOverlay.peakHeightPct === 'number' && Number.isFinite(wlOverlay.peakHeightPct) && (
                  <span className="bv-disc-pill bv-disc-pill--cyan">
                    {L('Пик высоты', 'Peak Height')} <b>{Math.round(wlOverlay.peakHeightPct)}%</b>
                  </span>
                )}
                {typeof wlOverlay.catchDropCm === 'number' && Number.isFinite(wlOverlay.catchDropCm) && (
                  <span className="bv-disc-pill bv-disc-pill--amber">
                    {L('Уход (Drop)', 'Catch Drop')}{' '}
                    <b>
                      {wlOverlay.catchDropCm.toFixed(1)} {L('см', 'cm')}
                    </b>
                  </span>
                )}
                {typeof wlOverlay.turnoverMs === 'number' && Number.isFinite(wlOverlay.turnoverMs) && (
                  <span className="bv-disc-pill">
                    {L('Подрыв', 'Turnover')}{' '}
                    <b>
                      {Math.round(wlOverlay.turnoverMs)} {L('мс', 'ms')}
                    </b>
                  </span>
                )}
                {typeof wlOverlay.powerWPerKg === 'number' && Number.isFinite(wlOverlay.powerWPerKg) && (
                  <span className="bv-disc-pill bv-disc-pill--ok">
                    <b>
                      {wlOverlay.powerWPerKg.toFixed(1)} {L('Вт/кг', 'W/kg')}
                    </b>
                    {typeof wlOverlay.powerW === 'number' && Number.isFinite(wlOverlay.powerW)
                      ? ` (${Math.round(wlOverlay.powerW)} ${L('Вт', 'W')})`
                      : ''}
                  </span>
                )}
                {wlOverlay.flags &&
                  wlOverlay.flags.slice(0, 3).map((fl) => (
                    <span key={fl.code} className="bv-disc-pill bv-disc-pill--bad">
                      ! {locale === 'en' ? fl.labelEn : fl.labelRu}
                    </span>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Side-by-Side Comparison View (Повтор 1 vs N / Факт vs Эталон / Факт vs What-If) ── */}
      {compareModel && (
        <div className="bv-compare-panel" data-testid="bv-stage-compare">
          <div className="bv-compare-bar" role="group" aria-label={L('Режим сравнения', 'Comparison mode')}>
            <button
              type="button"
              className={compareMode === 'rep_vs_rep' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
              aria-pressed={compareMode === 'rep_vs_rep'}
              data-testid="bv-compare-mode-rep"
              onClick={() => setCompareMode('rep_vs_rep')}
            >
              {L('Повтор 1 vs N', 'Rep 1 vs N')}
            </button>
            <button
              type="button"
              className={compareMode === 'fact_vs_ref' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
              aria-pressed={compareMode === 'fact_vs_ref'}
              data-testid="bv-compare-mode-ref"
              onClick={() => setCompareMode('fact_vs_ref')}
            >
              {L('Факт vs Эталон', 'Fact vs Reference')}
            </button>
            <button
              type="button"
              className={compareMode === 'fact_vs_whatif' ? 'bv-coach-btn bv-coach-btn--on' : 'bv-coach-btn'}
              aria-pressed={compareMode === 'fact_vs_whatif'}
              data-testid="bv-compare-mode-whatif"
              onClick={() => setCompareMode('fact_vs_whatif')}
            >
              {L('Факт vs What-If', 'Fact vs What-If')}
            </button>
          </div>
          <div className="bv-compare-grid">
            <div className="bv-compare-pane">
              <div className="bv-compare-pane-head">
                <b>{compareModel.leftTitle}</b>
                <span>{compareModel.leftMeta}</span>
              </div>
              <svg viewBox="0 0 320 200" className="bv-compare-svg" aria-hidden="true">
                {compareModel.leftGeo.links.map((l, i) => (
                  <line
                    key={`cl${i}`}
                    className={`bv-compare-bone bv-compare-bone--${compareModel.leftTone}`}
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {compareModel.leftGeo.bar && (
                  <circle
                    className="bv-compare-bar"
                    cx={compareModel.leftGeo.bar.x.toFixed(1)}
                    cy={compareModel.leftGeo.bar.y.toFixed(1)}
                    r={5}
                  />
                )}
              </svg>
            </div>
            <div className="bv-compare-pane">
              <div className="bv-compare-pane-head">
                <b>{compareModel.rightTitle}</b>
                <span>{compareModel.rightMeta}</span>
              </div>
              <svg viewBox="0 0 320 200" className="bv-compare-svg" aria-hidden="true">
                {compareModel.rightGeo.links.map((l, i) => (
                  <line
                    key={`cr${i}`}
                    className={`bv-compare-bone bv-compare-bone--${compareModel.rightTone}`}
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {compareModel.rightGeo.bar && (
                  <circle
                    className="bv-compare-bar"
                    cx={compareModel.rightGeo.bar.x.toFixed(1)}
                    cy={compareModel.rightGeo.bar.y.toFixed(1)}
                    r={5}
                  />
                )}
              </svg>
            </div>
          </div>
          {compareModel.deltaSummary && (
            <div className="bv-compare-delta" data-testid="bv-stage-compare-delta">
              {compareModel.deltaSummary}
            </div>
          )}
        </div>
      )}

      {/* ── Компактные спарклайны Высота / Скорость (docs/2, включаются кнопкой «Графики») ── */}
      {result && frame && showSparklines && sparkData.length > 0 && (
        <div className="bv-spark-strip" data-testid="bv-stage-sparklines">
          <div className="bv-spark-card">
            <div className="bv-spark-head">
              <span>{L('Высота над низом', 'Height above bottom')}</span>
              <b>
                {sparkCurPoint ? sparkCurPoint.heightCm.toFixed(1) : '0.0'} {L('см', 'cm')}
              </b>
            </div>
            <svg viewBox="0 0 160 42" className="bv-spark-svg" aria-hidden="true">
              <path className="bv-spark-area bv-spark-area--cyan" d={heightSpark.area} />
              <path className="bv-spark-line bv-spark-line--cyan" d={heightSpark.line} />
              <line className="bv-spark-cursor" x1={sparkCursorX} y1={0} x2={sparkCursorX} y2={42} />
              {sparkCurPoint && (
                <circle
                  className="bv-spark-dot bv-spark-dot--cyan"
                  cx={sparkCursorX}
                  cy={heightSpark.yOf(sparkCurPoint.heightCm)}
                  r={3.2}
                />
              )}
            </svg>
          </div>
          <div className="bv-spark-card">
            <div className="bv-spark-head">
              <span>{L('Скорость грифа', 'Bar velocity')}</span>
              <b>
                {sparkCurPoint ? sparkCurPoint.velocityMps.toFixed(2) : '0.00'} {L('м/с', 'm/s')}
              </b>
            </div>
            <svg viewBox="0 0 160 42" className="bv-spark-svg" aria-hidden="true">
              <path className="bv-spark-area bv-spark-area--amber" d={velSpark.area} />
              <path className="bv-spark-line bv-spark-line--amber" d={velSpark.line} />
              <line className="bv-spark-cursor" x1={sparkCursorX} y1={0} x2={sparkCursorX} y2={42} />
              {sparkCurPoint && (
                <circle
                  className="bv-spark-dot bv-spark-dot--amber"
                  cx={sparkCursorX}
                  cy={velSpark.yOf(sparkCurPoint.velocityMps)}
                  r={3.2}
                />
              )}
            </svg>
          </div>
        </div>
      )}

      {/* ── Компактная сводка docs/2 (чек-лист, cue, утечки кинетической цепи) ── */}
      {showRepPanel && (
        <div className="bv-stage-rephud" data-testid="bv-stage-rep-hud">
          {(repCue?.ru || repCue?.en) && (
            <div className="bv-stage-cue">
              <span className="bv-stage-cue-dot" aria-hidden="true">
                →
              </span>
              <span>{locale === 'en' ? (repCue.en ?? repCue.ru) : (repCue.ru ?? repCue.en)}</span>
            </div>
          )}
          {repChecks && repChecks.length > 0 && (
            <div className="bv-stage-checks">
              {repChecks.slice(0, 8).map((c) => (
                <span key={c.ruleId} className={`bv-stage-check bv-stage-check--${c.status}`}>
                  <i>{c.status === 'pass' ? '✓' : c.status === 'fail' ? '!' : '·'}</i>
                  <b>{locale === 'en' ? c.labelEn : c.labelRu}</b>
                  <em>{locale === 'en' ? c.actualTextEn : c.actualTextRu}</em>
                </span>
              ))}
            </div>
          )}
          {kineticChainLeaks && kineticChainLeaks.length > 0 && (
            <div className="bv-stage-leaks" data-testid="bv-stage-kinetic-leak">
              {kineticChainLeaks.slice(0, 2).map((lk) => (
                <div key={lk.id} className={`bv-stage-leak bv-stage-leak--${lk.severity}`}>
                  <b>{L('Утечка цепи:', 'Chain leak:')}</b> {locale === 'en' ? lk.rootCauseEn : lk.rootCauseRu}
                  {(locale === 'en' ? lk.chainEn : lk.chainRu) && (
                    <span> · {locale === 'en' ? lk.chainEn : lk.chainRu}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="bv-stage-foot">
        {result && frame ? (
          <>
            <div className="bv-foot-metrics">
              <span className="bv-foot-chip">
                {L('Колено', 'Knee')} <b>{degText(frame.angles.KNEE)}</b>
              </span>
              <span className="bv-foot-chip">
                {L('ТБС', 'Hip')} <b>{degText(frame.angles.HIP)}</b>
              </span>
              <span className="bv-foot-chip">
                {L('Голеностоп', 'Ankle')} <b>{degText(frame.angles.ANKLE)}</b>
              </span>
              <span className="bv-foot-chip">
                {L('Гриф', 'Bar')}{' '}
                <b>
                  {numText(frame.barVyMps)} {L('м/с', 'm/s')}
                </b>
              </span>
            </div>
            <div className="bv-stage-note">
              {synthetic
                ? L(
                    'Демо-трек: скелет и гриф построены по кадрам синтетики; перематывайте таймлайн или нажмите «Воспроизвести».',
                    'Demo track: skeleton and bar are built from synthetic frames; scrub the timeline or press “Play”.',
                  )
                : hasScene
                  ? L(
                      'Оверлей: скелет 33 точки и гриф по данным текущего кадра; перемотка синхронизирует видео.',
                      'Overlay: 33-point skeleton and bar from the current frame; scrubbing syncs the video.',
                    )
                  : L(
                      'Оверлей недоступен для кадра — показаны только числовые метрики.',
                      'Overlay is unavailable for this frame — only numeric metrics are shown.',
                    )}
            </div>
          </>
        ) : (
          <div className="bv-stage-note">
            {busy
              ? L('Идёт анализ видео на устройстве…', 'Analyzing video on device…')
              : videoUrl
                ? L(
                    'Видео загружено — нажмите «Анализировать видео» (on-device, офлайн).',
                    'Video loaded — press “Analyze video” (on-device, offline).',
                  )
                : L(
                    'Выберите файл или демо-трек — сцена покажет скелет, углы и дефекты текущего кадра.',
                    'Choose a file or demo track — the scene will show the skeleton, angles and defects of the current frame.',
                  )}
          </div>
        )}
      </div>
    </div>
  );
};

export const BiomechanicsRadarChart: React.FC<BiomechanicsRadarChartProps> = ({
  scores,
  compareScores = null,
  primaryLabel,
  compareLabel,
  title,
  testId = 'biomech-performance-radar',
  compact = false,
}) => {
  const { L } = useBiomechT();
  const axes: ReadonlyArray<{ key: keyof BiomechanicsRadarScores; label: string }> = [
    { key: 'trajectory', label: L('Траектория', 'Trajectory') },
    { key: 'safety', label: L('Безопасность', 'Safety') },
    { key: 'rom', label: L('Амплитуда', 'ROM') },
    { key: 'loadDistribution', label: L('Нагрузка', 'Load dist.') },
    { key: 'tempo', label: L('Темп', 'Tempo') },
  ];

  const cx = 140;
  const cy = 118;
  const maxR = compact ? 68 : 76;
  const clampVal = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
  const angleFor = (idx: number) => -Math.PI / 2 + (idx * Math.PI * 2) / axes.length;
  const pointAt = (idx: number, ratio: number) => {
    const a = angleFor(idx);
    return { x: cx + Math.cos(a) * maxR * ratio, y: cy + Math.sin(a) * maxR * ratio };
  };
  const polyFor = (src: BiomechanicsRadarScores) =>
    axes
      .map((ax, i) => {
        const pt = pointAt(i, clampVal(src[ax.key]) / 100);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');
  const ringFor = (ratio: number) =>
    axes
      .map((_, i) => {
        const pt = pointAt(i, ratio);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

  const primaryPoints = polyFor(scores);
  const comparePoints = compareScores ? polyFor(compareScores) : null;
  const ariaSummary = axes.map((ax) => `${ax.label}: ${Math.round(clampVal(scores[ax.key]))}`).join(', ');

  return (
    <div className={compact ? 'bv-radar bv-radar--compact' : 'bv-radar'} data-testid={testId}>
      {title && <div className="bv-radar-title">{title}</div>}
      <svg
        viewBox="0 0 280 236"
        className="bv-radar-svg"
        role="img"
        aria-label={`${title || L('5-осевой радар техники', '5-axis technique radar')}: ${ariaSummary}`}
      >
        {[0.25, 0.5, 0.75, 1].map((r) => (
          <polygon key={r} className="bv-radar-ring" points={ringFor(r)} />
        ))}
        {axes.map((ax, i) => {
          const end = pointAt(i, 1);
          const lbl = pointAt(i, 1.26);
          const val = Math.round(clampVal(scores[ax.key]));
          const anchor = Math.abs(lbl.x - cx) < 12 ? 'middle' : lbl.x > cx ? 'start' : 'end';
          return (
            <g key={ax.key}>
              <line className="bv-radar-axis" x1={cx} y1={cy} x2={end.x.toFixed(1)} y2={end.y.toFixed(1)} />
              <text
                className="bv-radar-label"
                x={clampScene(lbl.x, 12, 268).toFixed(1)}
                y={clampScene(lbl.y, 14, 224).toFixed(1)}
                textAnchor={anchor}
              >
                {ax.label}
              </text>
              <text
                className="bv-radar-val"
                x={clampScene(lbl.x, 12, 268).toFixed(1)}
                y={clampScene(lbl.y + 11, 24, 234).toFixed(1)}
                textAnchor={anchor}
              >
                {val}
              </text>
            </g>
          );
        })}
        {comparePoints && (
          <polygon
            className="bv-radar-poly bv-radar-poly--compare"
            points={comparePoints}
            data-testid={`${testId}-compare`}
          />
        )}
        <polygon className="bv-radar-poly bv-radar-poly--primary" points={primaryPoints} />
        {axes.map((ax, i) => {
          const pt = pointAt(i, clampVal(scores[ax.key]) / 100);
          return (
            <circle key={`d-${ax.key}`} className="bv-radar-dot" cx={pt.x.toFixed(1)} cy={pt.y.toFixed(1)} r={3.6} />
          );
        })}
      </svg>
      {(primaryLabel || compareScores) && (
        <div className="bv-radar-legend">
          <span className="bv-radar-leg bv-radar-leg--primary">
            <i aria-hidden="true" />
            {primaryLabel || L('Текущий подход', 'Current set')}
          </span>
          {compareScores && (
            <span className="bv-radar-leg bv-radar-leg--compare">
              <i aria-hidden="true" />
              {compareLabel || L('Эталон / Сравнение', 'Reference / Compare')}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default BiomechanicsVideoStage;
