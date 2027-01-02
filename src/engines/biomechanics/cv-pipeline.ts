/**
 * cv-pipeline.ts — On-Device CV конвейер «Моё видео» (ТЗ 5):
 *  PTS/VFR → One Euro → Occlusion Handling (spline/segment reconstruction) → коррекция ракурса
 *  (проекция world_landmarks на сагиттальную плоскость) → калибровка px→см →
 *  гибридный трекер снаряда (или внешний трек) → Savitzky–Golay → VBT →
 *  углы/вальгус/пятка/Butt Wink → обратная динамика → активация пучков →
 *  дефекты/оценка/вердикт, CoP, асимметрия L/R, Smart Set Detector, Subject Lock ROI;
 *  описательные метрики полного тела по 2D MediaPipe-33 (наклоны/асимметрия, без порогов и вердикта).
 */
import {
  GRAVITY,
  computeCenterOfMass,
  normalizedBodyFractions,
  segmentInertiaKgM2,
  segmentLengthM,
  type ComSegment,
} from './anthropometry';
import {
  lucasKanadeTrackPoint,
  scaleFromDiscSamples,
  scaleFromHeight,
  scaleFromSegment,
  toGrayscale,
  trackBarHybrid,
  type BarSeed,
  type DiscCalibrationSamples,
  type HybridBarFrame,
  type ScaleCalibration,
} from './cv-bar-tracker';
import { computeInverseDynamics } from './inverse-dynamics';
import {
  computeAnglesFromSagittalPoints,
  computeJointAngles,
  projectToSagittalPlane,
  retargetWorldLandmarksToRig,
  solveSquatGeometryForDepth,
  type JointAngles,
  type Quat,
} from './kinematics';
import { computeMuscleActivations, type ActivationResult } from './muscles';
import { evaluateSafeZoneTelemetry, type SafeZoneEvaluation } from './safe-zone';
import {
  computeTechniqueScore,
  detectTechniqueDefects,
  type DetectedDefect,
  type TechniqueSample,
  type TechniqueScore,
} from './scoring';
import { computeSixPointFootCop, torsoLeanDeg } from './simulator';
import type {
  Anthropometry,
  DisciplineProfile,
  EquipmentConfig,
  ExerciseBiomechanicsConfig,
  FootCop6Point,
  InverseDynamicsResult,
  JointKey,
  Plane,
  PoseLandmark,
  RehabRestrictions,
  ScreenSide,
  SegmentDynamicState,
  Vec2,
} from './types';
import {
  analyzeVbt,
  estimateOneRmFromVelocity,
  minVelocityThresholdFor,
  type LvpPoint,
  type TrackQuality,
  type VbtRep,
  type VbtSummary,
} from './vbt';
import { analyzeReps, identifyVideoContext, type RepSetAnalysis, type VideoIdentification } from './cv-rep-analysis';

export interface CvFrameInput {
  /** Аппаратный PTS кадра, мс. */
  tMs: number;
  width: number;
  height: number;
  /** 33 точки MediaPipe (нормированные 0..1, x вправо, y вниз). */
  landmarks?: PoseLandmark[];
  worldLandmarks?: PoseLandmark[];
  /** Готовый пиксельный трек грифа (после внешнего трекинга / ручной разметки). */
  barPx?: { x: number; y: number; confidence?: number };
  /** Если заданы серые кадры — гибридный трекер запускается внутри пайплайна. */
  gray?: Float32Array;
  /** ROI детекций людей в кадре для Subject Lock [x,y,w,h] в пикселях. */
  candidateRois?: Array<{ x: number; y: number; w: number; h: number }>;
  /** Ручная правка: сдвиг точки сустава/грифа на этом кадре (px). */
  manual?: {
    barPx?: { x: number; y: number };
    /** Сдвиг точки грифа относительно автотрека (накапливается при повторных правках). */
    barDeltaPx?: { dx: number; dy: number };
    jointPx?: Partial<Record<number, { x: number; y: number }>>;
  };
}

export interface CvAnalysisOptions {
  exercise: ExerciseBiomechanicsConfig;
  anthropometry: Anthropometry;
  loadKg: number;
  discipline?: DisciplineProfile;
  plane?: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT';
  side?: ScreenSide;
  calibration?:
    | {
        mode: 'disc';
        /** Одиночный диаметр диска (обратная совместимость); для массива используйте `discDiametersPx`. */
        discDiameterPx?: number;
        /** V-01: диаметры диска по нескольким первым кадрам → медиана/IQR/диапазон (VBT-ТЗ). */
        discDiametersPx?: number[];
        discDiameterMm?: number;
        /** V-01: кросс-чек по рукаву грифа (по умолчанию 50 мм, расхождение ≤20 %). */
        sleeveDiameterPx?: number;
        sleeveDiameterMm?: number;
      }
    | { mode: 'height'; pixelHeight: number }
    | { mode: 'segment'; pixelLength: number; knownCm: number };
  barSeed?: BarSeed;
  /** Нижняя линия пола в пикселях (по умолчанию — по стопам). */
  floorLineYPx?: number;
  equipment?: EquipmentConfig;
  rehabActive?: boolean;
  rehabMaxShearN?: number;
  /** Зоны/лимиты реабилитации для Safe Zone по CV-телеметрии (вальгус, пятка, PFJ, сдвиг). */
  rehabRestrictions?: RehabRestrictions;
  lengthenedPartials?: boolean;
  /** Ограничение длины анализируемого сета, мс (по умолчанию 60 000). */
  maxDurationMs?: number;
  /** Угол камеры (если уже известен). */
  cameraAzimuthDeg?: number;
  /** Точки load–velocity разминочных подходов (LVP) для индивидуальной оценки 1ПМ. */
  lvpPoints?: LvpPoint[];
}

export type FrameSource = 'MEDIAPIPE' | 'SYNTHETIC' | 'MANUAL';

/**
 * Описательные геометрические метрики полного тела по 2D-точкам MediaPipe-33 на кадре.
 * Только измерения — без порогов, вердикта и диагноза; null = точки не видны/недостоверны
 * (visibility < 0.5 — существующее правило пайплайна) либо линия вырождена.
 *
 * Конвенция знака (landmark.x вправо, landmark.y вниз; градусы, округление до 2 знаков):
 *  - headTiltDeg — линия L-ухо(7) → R-ухо(8) к горизонтали, диапазон (−90°, 90°];
 *    shoulderTiltDeg — L-плечо(11) → R-плечо(12); pelvicTiltDeg — L-ТБС(23) → R-ТБС(24).
 *    Положительный знак = линия опускается вправо (правый ориентир ниже левого, когда правый правее левого).
 *  - trunkLateralLeanDeg — линия mid-shoulder(11,12) → mid-hip(23,24) к вертикали, диапазон (−90°, 90°];
 *    положительный = mid-hip правее mid-shoulder (таз смещён вправо, корпус наклонён влево в кадре).
 *  - kneeAsymmetryDeg / hipAsymmetryDeg — |L − R| уже посчитанных углов колена/ТБС кадра (>= 0).
 */
export interface CvFullBodyMetrics {
  headTiltDeg: number | null;
  shoulderTiltDeg: number | null;
  pelvicTiltDeg: number | null;
  trunkLateralLeanDeg: number | null;
  kneeAsymmetryDeg: number | null;
  hipAsymmetryDeg: number | null;
}

/** Среднее/максимум модуля |value| по каждому описательному показателю (null — нет конечных наблюдений). */
export interface CvFullBodyAbsMetrics {
  headTiltDeg: number | null;
  shoulderTiltDeg: number | null;
  pelvicTiltDeg: number | null;
  trunkLateralLeanDeg: number | null;
  kneeAsymmetryDeg: number | null;
  hipAsymmetryDeg: number | null;
}

/** Сводка описательных метрик полного тела по проанализированным кадрам (без порогов и вердикта). */
export interface CvFullBodySummary {
  /** Число проанализированных кадров, давших хотя бы одну конечную метрику. */
  frames: number;
  /** Среднее |value| по каждому показателю (null — не было конечных наблюдений). */
  meanAbs: CvFullBodyAbsMetrics;
  /** Максимум |value| по каждому показателю (null — не было конечных наблюдений). */
  maxAbs: CvFullBodyAbsMetrics;
  /** Честная поясняющая подпись (без порогов/вердикта). */
  noteRu: string;
}

export interface CvTelemetryFrame {
  tMs: number;
  dtMs: number;
  phasePct: number;
  /** Экранные/физические координаты грифа, см (относительно середины стопы и пола). */
  barXCm: number;
  barYCm: number;
  barVyMps: number;
  barAyMps2: number;
  angles: Partial<Record<JointKey, number>>;
  trunkFromVerticalDeg: number;
  kneeValgusDeg: number;
  heelLiftCm: number;
  lumbarDeltaDeg: number;
  /** Избыточный подъём плеч/лопаток (шраг) относительно базового положения, см. */
  scapularElevationCm?: number;
  dynamics: InverseDynamicsResult;
  activations: Record<string, number>;
  /** Нормированная длина волокна пучка (normLength: 1.0 = длина покоя) на кадре. */
  bundleNormLengths?: Record<string, number>;
  occluded: boolean;
  source: FrameSource;
  /** Ручная правка кадра тренером. */
  manualEdited?: boolean;
  /** Ретаргетинг world_landmarks → кватернионы костей Humanoid-рига (Split-Screen 3D). */
  retarget?: {
    quaternions: Record<string, Quat>;
    rootOffset: { x: number; y: number; z: number };
  };
  /** Описательные метрики полного тела по 2D-точкам MediaPipe на кадре (без порогов/вердикта). */
  fullBodyMetrics?: CvFullBodyMetrics;
  /** Середина таза (mid-hip) в см от середины стопы/пола — для смещения таза в чек-листе повторов (нет видимых ТБС → нет поля). */
  hipXCm?: number;
  hipYCm?: number;
}

export interface CvAnalysisResult {
  frames: CvTelemetryFrame[];
  vbt: VbtSummary;
  score: TechniqueScore;
  defects: DetectedDefect[];
  verdict: TechniqueScore['verdict'];
  calibration: ScaleCalibration;
  planeView: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT';
  validity: Record<string, 'VALID' | 'N/A' | 'LOW_PRECISION'>;
  cameraAzimuthDeg: number;
  detectedSide: ScreenSide;
  occlusion: { occludedFrames: number; totalFrames: number; massLoss: boolean; message: string };
  subjectLock: { locked: boolean; roi: { x: number; y: number; w: number; h: number } | null; mode: 'auto' | 'roi' };
  bilateral: {
    maxAsymmetryPct: number;
    meanAsymmetryPct: number;
    lateralShiftMaxCm: number;
    barTiltMaxDeg: number;
    loadSplit: { leftPct: number; rightPct: number };
  };
  cop: {
    alongFootPct: number;
    heelLoadPct: number;
    toeLoadPct: number;
    toeDiveWarning: boolean;
    sixPoint: FootCop6Point;
  };
  warnings: string[];
  telemetryRows: CvTelemetryRow[];
  frameTimestampsMode: 'PTS_VFR';
  durationMs: number;
  medianFrameDtMs: number;
  meanFps: number;
  oneRmEstimateKg: number;
  oneRmEstimateMethod?: 'LVP' | 'VELOCITY_SINGLE' | 'NONE';
  /** Оценка Safe Zone по видео-телеметрии (при включённом rehabActive). */
  safeZone?: SafeZoneEvaluation;
  /** Описательные метрики полного тела за сет (среднее/максимум модуля; без порогов и вердикта). */
  fullBodyMetrics: CvFullBodySummary;
  /** IDENTIFY-этап (docs/2): exercise_id, camera_angle, anchor_point (аддитивно; не влияет на прежние поля). */
  identification?: VideoIdentification;
  /** Повторы по 4-фазной модели (stretch/pull/squeeze/lower) + тайминги + чек-лист профиля (аддитивно). */
  repAnalysis?: RepSetAnalysis;
  /** V-01: quality-gate трекинга грифа и калибровки (детекция/окклюзия/уверенность/разброс/разрывы). */
  trackQuality: TrackQuality;
}

export interface CvTelemetryRow {
  pts_ms: number;
  bar_x_cm: number;
  bar_y_cm: number;
  knee_deg: number;
  hip_deg: number;
  ankle_deg: number;
  shelf: number;
  l4l5_moment_nm: number;
  hip_moment_nm: number;
  knee_moment_nm: number;
  l4l5_compression_n: number;
  l4l5_shear_n: number;
  pfj_n: number;
  bar_velocity_mps: number;
  bar_power_w: number;
  muscle_activation_json: string;
  /**
   * Описательные метрики полного тела по кадру (итерация 14): значения из
   * `CvTelemetryFrame.fullBodyMetrics` (уже округлены до 2 знаков в `computeCvFullBodyMetrics`).
   * `null` — нет данных/точки не видны/линия вырождена (никогда не NaN; в CSV — пустая ячейка).
   * Без порогов и вердикта; колонки CSV добавлены в конец после существующих.
   */
  fullbody_head_tilt_deg: number | null;
  fullbody_shoulder_tilt_deg: number | null;
  fullbody_pelvic_tilt_deg: number | null;
  fullbody_trunk_lateral_lean_deg: number | null;
  fullbody_knee_asymmetry_deg: number | null;
  fullbody_hip_asymmetry_deg: number | null;
}

/** Конечное число или null (NaN/±Infinity/отсутствие → null; без выдуманных нулей). */
function finiteNumberOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

// ── Утилиты времени и сплайнов ──────────────────────────────────────────

/** Catmull-Rom / кубическая интерполяция значений в произвольный момент времени. */
export function cubicSplineInterpolate(times: number[], values: number[], t: number): number {
  const n = times.length;
  if (!n) return 0;
  if (n === 1 || t <= times[0]) return values[0];
  if (t >= times[n - 1]) return values[n - 1];
  let i = 0;
  while (i < n - 2 && times[i + 1] < t) i++;
  const t0 = times[Math.max(0, i - 1)];
  const t1 = times[i];
  const t2 = times[i + 1];
  const t3 = times[Math.min(n - 1, i + 2)];
  const v0 = values[Math.max(0, i - 1)];
  const v1 = values[i];
  const v2 = values[i + 1];
  const v3 = values[Math.min(n - 1, i + 2)];
  // Нормализованный параметр внутри [t1, t2].
  const u = (t - t1) / Math.max(1e-9, t2 - t1);
  // Наклоны (конечные разности) с учётом шага времени.
  const m1 = ((v2 - v0) / Math.max(1e-9, t2 - t0)) * (t2 - t1);
  const m2 = ((v3 - v1) / Math.max(1e-9, t3 - t1)) * (t2 - t1);
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * v2 + (u3 - u2) * m2;
}

export function medianOf(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function interpolateMissing(times: number[], values: Array<number | null>): number[] {
  const knownT: number[] = [];
  const knownV: number[] = [];
  values.forEach((v, i) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      knownT.push(times[i]);
      knownV.push(v);
    }
  });
  return values.map((v, i) =>
    typeof v === 'number' && Number.isFinite(v)
      ? v
      : knownV.length
        ? cubicSplineInterpolate(knownT, knownV, times[i])
        : 0,
  );
}

// ── Subject Lock / ROI ──────────────────────────────────────────────────

export interface Roi {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function iou(a: Roi, b: Roi): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/** Subject Lock: выбирает целевой силуэт по IoU с прошлым ROI (или центральный). */
export function selectSubjectRoi(candidates: Roi[], prev: Roi | null, frameW: number): Roi | null {
  if (!candidates.length) return null;
  if (prev) {
    const best = candidates.reduce((a, b) => (iou(prev, b) > iou(prev, a) ? b : a), candidates[0]);
    return iou(prev, best) >= 0.2 ? best : null;
  }
  // Первый кадр: самый центральный и крупный силуэт.
  const centerX = frameW / 2;
  return [...candidates].sort((a, b) => {
    const ca = Math.abs(a.x + a.w / 2 - centerX) / frameW - a.w / frameW;
    const cb = Math.abs(b.x + b.w / 2 - centerX) / frameW - b.w / frameW;
    return ca - cb;
  })[0];
}

// ── Качество трека/калибровки (V-01) ────────────────────────────────────

interface BarTrackPointLike {
  x: number;
  y: number;
  confidence: number;
  source: string;
  occluded?: boolean;
}

/**
 * V-01: детекцией грифа/диска считаются HOUGH/TAP/LK/TEMPLATE/внешние seed-кадры и ручные правки;
 * KALMAN/WRIST/MISSING — не детекция. `+MANUAL`-кадр считается детекцией, только если базовый кадр
 * не был occluded (жёсткий `MANUAL`-оверрайд — всегда детекция).
 */
function isBarDetected(p: BarTrackPointLike): boolean {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !(p.confidence > 0)) return false;
  if (p.source === 'WRIST' || p.source === 'KALMAN' || p.source === 'MISSING') return false;
  if (p.source === 'MANUAL') return true;
  return !p.occluded;
}

/**
 * Сводка качества трека (V-01): detectionRate 0..1, occludedPct 0..100, meanConfidence 0..1,
 * sourceMix (доли source, сумма ≈ 1), gapCount — число серий пропусков длиной > 1 кадра.
 * Детерминирована; возвращает также массив `detected` по кадрам (для лимита пропусков VBT).
 */
function summarizeTrackQuality(
  track: BarTrackPointLike[],
  calibrationSpreadPct: number | null,
): { quality: TrackQuality; detected: boolean[] } {
  const n = track.length;
  const detected = track.map(isBarDetected);
  const detectedCount = detected.filter(Boolean).length;
  const occludedCount = track.filter((p) => p.occluded === true).length;
  let confSum = 0;
  const counts = new Map<string, number>();
  for (const p of track) {
    confSum += Number.isFinite(p.confidence) && p.confidence > 0 ? p.confidence : 0;
    counts.set(p.source, (counts.get(p.source) ?? 0) + 1);
  }
  const sourceMix: Record<string, number> = {};
  for (const [src, cnt] of counts) {
    sourceMix[src] = Math.round((cnt / Math.max(1, n)) * 1000) / 1000;
  }
  let gapCount = 0;
  let run = 0;
  for (let i = 0; i < n; i++) {
    if (!detected[i]) run++;
    else {
      if (run > 1) gapCount++;
      run = 0;
    }
  }
  if (run > 1) gapCount++;
  return {
    quality: {
      detectionRate: n ? Math.round((detectedCount / n) * 1000) / 1000 : 0,
      occludedPct: n ? Math.round((occludedCount / n) * 1000) / 10 : 0,
      meanConfidence: n ? Math.round((confSum / n) * 100) / 100 : 0,
      spreadPct: calibrationSpreadPct,
      sourceMix,
      gapCount,
    },
    detected,
  };
}

// ── Матрица валидности ракурсов ─────────────────────────────────────────

export const SAGITTAL_METRICS = [
  'squatDepth',
  'trunkLean',
  'leverArms',
  'jointMoments',
  'l4l5Moment',
  'hipMoment',
  'kneeMoment',
  'buttWink',
  'goodMorning',
  'heelLift',
  'benchPause',
  'barLoop',
  'catchDrop',
  'barDrift',
  'pfj',
] as const;
export const FRONTAL_METRICS = [
  'kneeValgus',
  'barTilt',
  'lateralPelvisShift',
  'stanceWidth',
  'gripWidth',
  'pressOut',
  'bilateralAsymmetry',
] as const;

export function planeValidityMatrix(
  plane: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT',
): Record<string, 'VALID' | 'N/A' | 'LOW_PRECISION'> {
  const out: Record<string, 'VALID' | 'N/A' | 'LOW_PRECISION'> = {};
  for (const m of SAGITTAL_METRICS) {
    out[m] =
      plane === 'SAGITTAL'
        ? 'VALID'
        : plane === 'DIAGONAL'
          ? 'LOW_PRECISION'
          : plane === 'SIDE_FRONT'
            ? 'VALID'
            : 'N/A';
  }
  for (const m of FRONTAL_METRICS) {
    out[m] =
      plane === 'FRONTAL' ? 'VALID' : plane === 'DIAGONAL' ? 'LOW_PRECISION' : plane === 'SIDE_FRONT' ? 'VALID' : 'N/A';
  }
  out.combined360 = plane === 'SIDE_FRONT' ? 'VALID' : 'N/A';
  return out;
}

// ── Smart Set Detector ───────────────────────────────────────────────────

export interface SmartSetSample {
  tMs: number;
  /** Центр масс/таз или гриф в нормализованных координатах кадра. */
  x: number;
  y: number;
}

export interface SmartSetRange {
  startMs: number;
  endMs: number;
  confidence: number;
  usedSamples: number;
  /** Индексы границ в отсортированном по PTS массиве (точное сохранение таймкодов кадров). */
  startFrameIndex?: number;
  endFrameIndex?: number;
}

/**
 * Автообрезка «мёртвого времени» (ТЗ 5.1): сверхбыстрый проход 1–2 FPS по позиции
 * атлета/снаряда находит рабочий подход (устойчивое движение), отсекая холостые подходы к камере.
 * При `snapToPts: true` границы привязываются к точным PTS исходных сэмплов (без смещения).
 */
export function smartSetDetector(
  samples: SmartSetSample[],
  opts?: { maxDurationMs?: number; trimMs?: number; snapToPts?: boolean },
): SmartSetRange {
  const sorted = [...samples].sort((a, b) => a.tMs - b.tMs);
  if (sorted.length < 2)
    return {
      startMs: sorted[0]?.tMs ?? 0,
      endMs: sorted[0]?.tMs ?? 0,
      confidence: 0,
      usedSamples: sorted.length,
      startFrameIndex: 0,
      endFrameIndex: Math.max(0, sorted.length - 1),
    };
  const maxDur = opts?.maxDurationMs ?? 60000;
  const trim = opts?.trimMs ?? 250;
  const snap = opts?.snapToPts === true;
  // Скорость движения между сэмплами (норм. ед./с).
  const rawMoving: boolean[] = [];
  const speeds: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const dt = Math.max(1e-3, (sorted[i].tMs - sorted[i - 1].tMs) / 1000);
    const dist = Math.hypot(sorted[i].x - sorted[i - 1].x, sorted[i].y - sorted[i - 1].y);
    const speed = dist / dt;
    speeds.push(speed);
    rawMoving.push(speed > 0.08);
  }
  // Морфологическое замыкание: короткие паузы в точке разворота (до 4 сэмплов ≈ 2 с)
  // не должны разрывать один рабочий подход.
  const moving = [...rawMoving];
  for (let i = 0; i < moving.length; i++) {
    if (moving[i]) continue;
    let left = i - 1;
    while (left >= 0 && !moving[left]) left--;
    let right = i + 1;
    while (right < moving.length && !moving[right]) right++;
    if (left >= 0 && right < moving.length && right - left - 1 <= 4) {
      for (let k = left + 1; k < right; k++) moving[k] = true;
    }
  }
  // Ищем длительнейший блок движения (допускаем паузы до 1 сэмпла).
  let bestStart = 0;
  let bestEnd = 0;
  let curStart = -1;
  let lastMove = -1;
  for (let i = 0; i < moving.length; i++) {
    if (moving[i]) {
      if (curStart < 0) curStart = i;
      lastMove = i;
    } else if (curStart >= 0 && lastMove >= 0 && i - lastMove > 1) {
      if (lastMove - curStart >= bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = lastMove;
      }
      curStart = -1;
      lastMove = -1;
    }
  }
  if (curStart >= 0 && lastMove >= 0 && lastMove - curStart >= bestEnd - bestStart) {
    bestStart = curStart;
    bestEnd = lastMove;
  }
  const hasAnyMove = moving.some(Boolean);
  if (!hasAnyMove || (bestEnd === bestStart && !moving[bestStart])) {
    // Движения почти нет — берём весь ролик с низкой уверенностью.
    const capEndMs = Math.min(sorted[sorted.length - 1].tMs, sorted[0].tMs + maxDur);
    let endIdx = sorted.length - 1;
    while (endIdx > 0 && sorted[endIdx].tMs > capEndMs) endIdx -= 1;
    return {
      startMs: sorted[0].tMs,
      endMs: snap ? sorted[endIdx].tMs : capEndMs,
      confidence: 0.2,
      usedSamples: sorted.length,
      startFrameIndex: 0,
      endFrameIndex: endIdx,
    };
  }
  const rawStartMs = snap ? sorted[bestStart].tMs : Math.max(sorted[0].tMs, sorted[bestStart].tMs - trim);
  let rawEndMs = snap
    ? sorted[Math.min(sorted.length - 1, bestEnd + 1)].tMs
    : Math.min(sorted[sorted.length - 1].tMs, sorted[Math.min(sorted.length - 1, bestEnd + 1)].tMs + trim);
  if (rawEndMs - rawStartMs > maxDur) rawEndMs = rawStartMs + maxDur;
  let startIdx = 0;
  while (startIdx < sorted.length - 1 && sorted[startIdx].tMs < rawStartMs) startIdx += 1;
  let endIdx = sorted.length - 1;
  while (endIdx > startIdx && sorted[endIdx].tMs > rawEndMs) endIdx -= 1;
  const startMs = snap ? sorted[startIdx].tMs : rawStartMs;
  const endMs = snap ? sorted[endIdx].tMs : rawEndMs;
  const moveRatio = moving.filter(Boolean).length / moving.length;
  return {
    startMs,
    endMs,
    confidence: Math.round(Math.min(0.98, 0.5 + moveRatio * 0.5) * 100) / 100,
    usedSamples: Math.max(2, endIdx - startIdx + 1),
    startFrameIndex: startIdx,
    endFrameIndex: endIdx,
  };
}

// ── Occlusion handling ──────────────────────────────────────────────────

/** Восстанавливает координаты узлов с visibility < 0.5 по сплайну/соседям; помечает кадры. */
export function reconstructOccludedPoses(
  frames: CvFrameInput[],
  smooth?: PoseLandmark[][],
): { landmarks: PoseLandmark[][]; occluded: boolean[] } {
  const n = frames.length;
  const times = frames.map((f) => f.tMs);
  const out: PoseLandmark[][] = [];
  const occluded: boolean[] = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    const src = smooth ? smooth[i] : frames[i].landmarks;
    const row: PoseLandmark[] = [];
    for (let j = 0; j < 33; j++) {
      const l = src?.[j];
      row.push(l ? { ...l } : { x: 0, y: 0, z: 0, visibility: 0 });
    }
    out.push(row);
  }
  // Ключевые узлы, важные для биомеханики.
  const keyJoints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
  for (const j of keyJoints) {
    const xs: Array<number | null> = frames.map((f, i) => {
      const l = (smooth ? smooth[i] : f.landmarks)?.[j];
      return l && (l.visibility ?? 1) >= 0.5 ? l.x : null;
    });
    const ys: Array<number | null> = frames.map((f, i) => {
      const l = (smooth ? smooth[i] : f.landmarks)?.[j];
      return l && (l.visibility ?? 1) >= 0.5 ? l.y : null;
    });
    const zs: Array<number | null> = frames.map((f, i) => {
      const l = (smooth ? smooth[i] : f.landmarks)?.[j];
      return l && (l.visibility ?? 1) >= 0.5 ? l.z : null;
    });
    const rx = interpolateMissing(times, xs);
    const ry = interpolateMissing(times, ys);
    const rz = interpolateMissing(times, zs);
    for (let i = 0; i < n; i++) {
      const l = (smooth ? smooth[i] : frames[i].landmarks)?.[j];
      if (!l || (l.visibility ?? 1) < 0.5) {
        out[i][j] = { x: rx[i], y: ry[i], z: rz[i], visibility: 0, presence: 0 };
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const lm = (smooth ? smooth[i] : frames[i].landmarks) ?? [];
    // Кадр считается окклюзионным, если ключевые для анализа узлы (колено/ТБС/плечо) скрыты.
    const keyHidden = [23, 24, 25, 26, 27, 28, 11, 12].some((j) => !lm[j] || (lm[j].visibility ?? 1) < 0.5);
    occluded[i] = keyHidden;
  }
  return { landmarks: out, occluded };
}

// ── One Euro фильтрация landmarks ───────────────────────────────────────

function smoothLandmarks(frames: CvFrameInput[]): PoseLandmark[][] {
  const n = frames.length;
  const tSec = frames.map((f) => f.tMs / 1000);
  const out: PoseLandmark[][] = [];
  // Простые константы фильтра, адаптированные под частоту кадров (minCutoff ~ 1.5 Гц, beta 0.02).
  const state = new Map<
    number,
    { x?: { prev: number; deriv: number; t: number }; y?: { prev: number; deriv: number; t: number } }
  >();
  for (let i = 0; i < n; i++) {
    const lm = frames[i].landmarks;
    if (!lm) {
      out.push([]);
      continue;
    }
    const row: PoseLandmark[] = [];
    for (let j = 0; j < 33; j++) {
      const l = lm[j] ?? { x: 0, y: 0, z: 0, visibility: 0 };
      if ((l.visibility ?? 1) < 0.5 || !state.has(j)) {
        if ((l.visibility ?? 1) >= 0.5)
          state.set(j, { x: { prev: l.x, deriv: 0, t: tSec[i] }, y: { prev: l.y, deriv: 0, t: tSec[i] } });
        row.push({ ...l });
        continue;
      }
      const st = state.get(j)!;
      const dt = Math.max(1e-4, tSec[i] - (st.x?.t ?? tSec[i]));
      const sx = st.x!;
      const rawDerivX = (l.x - sx.prev) / dt;
      const dx = 1 / (1 + 1 / (2 * Math.PI * 1.0) / dt);
      sx.deriv = dx * rawDerivX + (1 - dx) * sx.deriv;
      const cutoffX = 1.5 + 0.02 * Math.abs(sx.deriv);
      const ax = 1 / (1 + 1 / (2 * Math.PI * cutoffX) / dt);
      const fx = ax * l.x + (1 - ax) * sx.prev;
      const sy = st.y!;
      const rawDerivY = (l.y - sy.prev) / dt;
      sy.deriv = dx * rawDerivY + (1 - dx) * sy.deriv;
      const cutoffY = 1.5 + 0.02 * Math.abs(sy.deriv);
      const ay = 1 / (1 + 1 / (2 * Math.PI * cutoffY) / dt);
      const fy = ay * l.y + (1 - ay) * sy.prev;
      sx.prev = fx;
      sx.t = tSec[i];
      sy.prev = fy;
      sy.t = tSec[i];
      row.push({ ...l, x: fx, y: fy });
    }
    out.push(row);
  }
  return out;
}

// ── Описательные метрики полного тела (2D MediaPipe-33, без порогов/вердикта) ──

/** Честная подпись сводки: только измерения по 2D-точкам, без порогов и вердикта. */
export const CV_FULL_BODY_NOTE_RU =
  'Описательные измерения по 2D-точкам MediaPipe (33 точки): наклон головы, плеч и таза, боковой наклон корпуса, ' +
  'асимметрия коленей и ТБС. Без порогов и вердикта, не диагноз; null/н/д — точки не видны. ' +
  '2D-углы зависят от ракурса камеры.';

/** Существующий порог visibility пайплайна (reconstructOccludedPoses/smoothLandmarks) — не новый порог. */
const FULL_BODY_VIS_MIN = 0.5;

const FULL_BODY_METRIC_KEYS = [
  'headTiltDeg',
  'shoulderTiltDeg',
  'pelvicTiltDeg',
  'trunkLateralLeanDeg',
  'kneeAsymmetryDeg',
  'hipAsymmetryDeg',
] as const;

type CvFullBodyMetricKey = (typeof FULL_BODY_METRIC_KEYS)[number];

/** Углы кадра для асимметрии L/R (достаточно kneeDeg/hipDeg обеих сторон). */
export interface CvFullBodyAnglesInput {
  left?: Partial<Pick<JointAngles, 'kneeDeg' | 'hipDeg'>> | null;
  right?: Partial<Pick<JointAngles, 'kneeDeg' | 'hipDeg'>> | null;
}

/** Размер кадра для перевода нормированных координат в пиксельные пропорции (aspect-corrected углы). */
export interface CvFullBodyFrameSize {
  width?: number;
  height?: number;
}

/**
 * Чистая функция: описательные метрики полного тела по кадру (2D MediaPipe-33).
 * landmark.x вправо, landmark.y вниз (нормированные 0..1); точка с visibility < 0.5 (как в пайплайне),
 * отсутствующая или с нечисловыми координатами → null для затрагиваемых метрик. frameSize (если задан)
 * переводит нормированные координаты в пиксельные пропорции кадра (как computeJointAngles); без него —
 * плоскость нормированных координат 1:1. Асимметрии L/R (`kneeAsymmetryDeg`/`hipAsymmetryDeg`) считаются
 * только по 2D-углам обеих сторон (одна система координат — пайплайн передаёт сырые 2D-углы, не смешивая
 * их с world-проекцией) и только когда ориентиры сустава видимы (visibility ≥ 0.5), иначе null.
 * Никогда не бросает и не мутирует входы; детерминирована.
 */
export function computeCvFullBodyMetrics(
  landmarks: readonly (PoseLandmark | null | undefined)[] | null | undefined,
  angles?: CvFullBodyAnglesInput | null,
  frameSize?: CvFullBodyFrameSize | null,
): CvFullBodyMetrics {
  const arr = Array.isArray(landmarks) ? landmarks : [];
  const w =
    typeof frameSize?.width === 'number' && Number.isFinite(frameSize.width) && frameSize.width > 0
      ? frameSize.width
      : 1;
  const h =
    typeof frameSize?.height === 'number' && Number.isFinite(frameSize.height) && frameSize.height > 0
      ? frameSize.height
      : 1;
  const roundMetric = (v: number): number | null => {
    if (!Number.isFinite(v)) return null;
    const r = Math.round(v * 100) / 100;
    if (!Number.isFinite(r)) return null;
    return r === 0 ? 0 : r;
  };
  const pt = (idx: number): Vec2 | null => {
    const l = arr[idx];
    if (!l) return null;
    if (typeof l.x !== 'number' || typeof l.y !== 'number' || !Number.isFinite(l.x) || !Number.isFinite(l.y))
      return null;
    const vis = typeof l.visibility === 'number' ? l.visibility : 1;
    if (!(vis >= FULL_BODY_VIS_MIN)) return null;
    return { x: l.x * w, y: l.y * h };
  };
  /** Угол линии a→b к горизонтали, нормализованный к (−90°, 90°]; + = линия опускается вправо (y вниз). */
  const tiltDeg = (a: Vec2 | null, b: Vec2 | null): number | null => {
    if (!a || !b) return null;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
    if (Math.hypot(dx, dy) < 1e-9) return null;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg > 90) deg -= 180;
    else if (deg <= -90) deg += 180;
    return roundMetric(deg);
  };
  const mid = (a: Vec2 | null, b: Vec2 | null): Vec2 | null =>
    a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
  const asym = (a: unknown, b: unknown): number | null =>
    typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b)
      ? roundMetric(Math.abs(a - b))
      : null;
  /** Ориентир сустава видим (то же правило visibility ≥ 0.5, что у pt). */
  const visible = (idx: number): boolean => pt(idx) !== null;

  const leftShoulder = pt(11);
  const rightShoulder = pt(12);
  const leftHip = pt(23);
  const rightHip = pt(24);
  const midShoulder = mid(leftShoulder, rightShoulder);
  const midHip = mid(leftHip, rightHip);

  let trunkLateralLeanDeg: number | null = null;
  if (midShoulder && midHip) {
    const dx = midHip.x - midShoulder.x;
    const dy = midHip.y - midShoulder.y; // y вниз: > 0, когда таз ниже плеч
    if (Number.isFinite(dx) && Number.isFinite(dy) && Math.hypot(dx, dy) >= 1e-9) {
      let deg = (Math.atan2(dx, dy) * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      else if (deg <= -90) deg += 180;
      trunkLateralLeanDeg = roundMetric(deg);
    }
  }

  // Асимметрии L/R — только когда ориентиры сустава видимы (visibility ≥ 0.5):
  // колено (ТБС-колено-голеностоп 23/25/27 | 24/26/28), ТБС (плечо-ТБС-колено 11/23/25 | 12/24/26).
  const kneeLeft = visible(23) && visible(25) && visible(27) ? angles?.left?.kneeDeg : undefined;
  const kneeRight = visible(24) && visible(26) && visible(28) ? angles?.right?.kneeDeg : undefined;
  const hipLeft = visible(11) && visible(23) && visible(25) ? angles?.left?.hipDeg : undefined;
  const hipRight = visible(12) && visible(24) && visible(26) ? angles?.right?.hipDeg : undefined;

  return {
    headTiltDeg: tiltDeg(pt(7), pt(8)),
    shoulderTiltDeg: tiltDeg(leftShoulder, rightShoulder),
    pelvicTiltDeg: tiltDeg(leftHip, rightHip),
    trunkLateralLeanDeg,
    kneeAsymmetryDeg: asym(kneeLeft, kneeRight),
    hipAsymmetryDeg: asym(hipLeft, hipRight),
  };
}

/**
 * Агрегирует покадровые описательные метрики полного тела: meanAbs/maxAbs — среднее и максимум
 * модуля |value| по конечным наблюдениям (null — наблюдений не было); frames — число кадров,
 * давших хотя бы одну конечную метрику.
 */
export function summarizeCvFullBodyMetrics(
  frames: ReadonlyArray<CvFullBodyMetrics | null | undefined> | null | undefined,
): CvFullBodySummary {
  const sums: Record<CvFullBodyMetricKey, number> = {
    headTiltDeg: 0,
    shoulderTiltDeg: 0,
    pelvicTiltDeg: 0,
    trunkLateralLeanDeg: 0,
    kneeAsymmetryDeg: 0,
    hipAsymmetryDeg: 0,
  };
  const counts: Record<CvFullBodyMetricKey, number> = {
    headTiltDeg: 0,
    shoulderTiltDeg: 0,
    pelvicTiltDeg: 0,
    trunkLateralLeanDeg: 0,
    kneeAsymmetryDeg: 0,
    hipAsymmetryDeg: 0,
  };
  const maxs: Record<CvFullBodyMetricKey, number | null> = {
    headTiltDeg: null,
    shoulderTiltDeg: null,
    pelvicTiltDeg: null,
    trunkLateralLeanDeg: null,
    kneeAsymmetryDeg: null,
    hipAsymmetryDeg: null,
  };
  let contributing = 0;
  const list = Array.isArray(frames) ? frames : [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    let any = false;
    for (const k of FULL_BODY_METRIC_KEYS) {
      const v = m[k];
      if (typeof v === 'number' && Number.isFinite(v)) {
        const av = Math.abs(v);
        sums[k] += av;
        counts[k] += 1;
        const prevMax = maxs[k];
        maxs[k] = prevMax == null || av > prevMax ? av : prevMax;
        any = true;
      }
    }
    if (any) contributing += 1;
  }
  const meanAbs = {} as CvFullBodyAbsMetrics;
  const maxAbs = {} as CvFullBodyAbsMetrics;
  for (const k of FULL_BODY_METRIC_KEYS) {
    meanAbs[k] = counts[k] > 0 ? round2(sums[k] / counts[k]) : null;
    const mx = maxs[k];
    maxAbs[k] = mx != null ? round2(mx) : null;
  }
  return { frames: contributing, meanAbs, maxAbs, noteRu: CV_FULL_BODY_NOTE_RU };
}

// ── Главный конвейер ────────────────────────────────────────────────────

export function analyzeVideoSamples(framesRaw: CvFrameInput[], opts: CvAnalysisOptions): CvAnalysisResult {
  prevPointsCache = null;
  prevPVelCache = null;
  prevOmegaCache = {};
  vbtFrameAngularVelCache = [];
  barAccelCache = [];
  const exercise = opts.exercise;
  const a = opts.anthropometry;
  const warnings: string[] = [];
  const maxDur = opts.maxDurationMs ?? 60000;
  // 1. Сортировка по PTS и ограничение длины сета (до 60 с).
  let frames = [...framesRaw].sort((f, f2) => f.tMs - f2.tMs);
  if (frames.length >= 2 && frames[frames.length - 1].tMs - frames[0].tMs > maxDur) {
    frames = frames.filter((f) => f.tMs <= frames[0].tMs + maxDur);
    warnings.push(`Анализ ограничен первыми ${Math.round(maxDur / 1000)} с сета (обрезаны хвосты)`);
  }
  if (!frames.length) {
    throw new Error('Нет кадров для CV-анализа');
  }
  // 2. Проверка монотонности PTS / VFR.
  let nonMonotonic = 0;
  const dts: number[] = [];
  for (let i = 1; i < frames.length; i++) {
    const d = frames[i].tMs - frames[i - 1].tMs;
    if (d <= 0) nonMonotonic++;
    else dts.push(d);
  }
  const medianDt = medianOf(dts) || 33.3;
  if (nonMonotonic > 0)
    warnings.push(`PTS не монотонен на ${nonMonotonic} кадрах — использована сортировка по аппаратным меткам`);
  if (dts.length && Math.max(...dts) / Math.min(...dts) > 1.5) {
    warnings.push(
      `VFR: переменный шаг кадров (${Math.round(Math.min(...dts))}–${Math.round(Math.max(...dts))} мс) — dt берётся по PTS`,
    );
  }
  const times = frames.map((f) => f.tMs);
  const t0 = times[0];
  const tEnd = times[times.length - 1];
  const spanMs = Math.max(1, tEnd - t0);
  const width = frames[0].width;
  const height = frames[0].height;

  // 3. Ручные правки кадров (микрокоррекция тренера) применяются до фильтрации.
  const manualApplied: boolean[] = frames.map((f) => !!f.manual);
  const patchedFrames = frames.map((f) => {
    if (!f.manual) return f;
    const lm = (f.landmarks ?? []).map((l) => ({ ...l }));
    if (f.manual.jointPx) {
      for (const [idxStr, p] of Object.entries(f.manual.jointPx)) {
        const idx = Number(idxStr);
        if (lm[idx] && p) {
          lm[idx] = { ...lm[idx], x: p.x / f.width, y: p.y / f.height, visibility: 1 };
        }
      }
    }
    return {
      ...f,
      landmarks: lm.length ? lm : f.landmarks,
    };
  });

  // 4. Smoothing + occlusion handling.
  const hasPose = patchedFrames.some((f) => (f.landmarks?.length ?? 0) >= 33);
  const smoothed = hasPose ? smoothLandmarks(patchedFrames) : [];
  const { landmarks: resolvedLandmarks, occluded: occludedFrames } = hasPose
    ? reconstructOccludedPoses(patchedFrames, smoothed)
    : { landmarks: [], occluded: patchedFrames.map(() => false) };
  const occludedCount = occludedFrames.filter(Boolean).length;
  const massLoss = occludedCount / patchedFrames.length > 0.4;
  const occlusionMessage = massLoss
    ? `Критическая потеря узлов: visibility < 0.5 на ${Math.round((occludedCount / patchedFrames.length) * 100)}% кадров. Данные не штрафуются; переснимите ракурс/свет.`
    : occludedCount > 0
      ? `Окклюзия суставов на ${occludedCount} кадрах — координаты восстановлены сплайном без ложных штрафов.`
      : 'Окклюзий ключевых суставов не обнаружено.';
  if (massLoss) warnings.push(occlusionMessage);

  // 5. Проекция на сагиттальную плоскость / ракурс по world_landmarks.
  let cameraAzimuthDeg = opts.cameraAzimuthDeg ?? 0;
  let detectedSide: ScreenSide = opts.side ?? 'LEFT';
  let planeDetected = false;
  const sagittalWorld: Array<Record<string, Vec2> | null> = patchedFrames.map((f) => {
    if (!f.worldLandmarks || f.worldLandmarks.length < 33) return null;
    const proj = projectToSagittalPlane(f.worldLandmarks, { side: opts.side, cameraAzimuthDeg: opts.cameraAzimuthDeg });
    if (!planeDetected) {
      cameraAzimuthDeg = proj.azimuthDeg;
      detectedSide = proj.detectedSide;
      planeDetected = true;
    }
    return proj.points;
  });
  let planeView: CvAnalysisResult['planeView'];
  if (opts.plane) planeView = opts.plane;
  else if (cameraAzimuthDeg <= 25) planeView = 'SAGITTAL';
  else if (cameraAzimuthDeg < 65) planeView = 'DIAGONAL';
  else planeView = 'FRONTAL';
  const validity = planeValidityMatrix(planeView);

  // 6. Subject Lock ROI.
  let subjectRoi: Roi | null = null;
  let subjectLocked = true;
  for (const f of patchedFrames) {
    if (f.candidateRois?.length) {
      const picked = selectSubjectRoi(f.candidateRois, subjectRoi, f.width);
      if (picked) subjectRoi = picked;
      else subjectLocked = false;
    }
  }
  if (!subjectLocked) warnings.push('Целевой атлет потерян (Subject Lock): кадры без ROI исключены из метрик');

  // 7. Калибровка px→см (V-01: диск по массиву диаметров → медиана/IQR/диапазон/кросс-чек).
  let calibration: ScaleCalibration;
  let calibrationSpreadPct: number | null = null;
  const calibrationWarnings: string[] = [];
  let calibrationApproxFallback = false;
  if (opts.calibration) {
    if (opts.calibration.mode === 'disc') {
      const multiProvided =
        Array.isArray(opts.calibration.discDiametersPx) && opts.calibration.discDiametersPx.length > 0;
      const diameters =
        multiProvided && opts.calibration.discDiametersPx
          ? opts.calibration.discDiametersPx
          : opts.calibration.discDiameterPx != null
            ? [opts.calibration.discDiameterPx]
            : [];
      const ds = scaleFromDiscSamples(diameters, {
        discDiameterMm: opts.calibration.discDiameterMm ?? 450,
        sleeveDiameterPx: opts.calibration.sleeveDiameterPx,
        sleeveDiameterMm: opts.calibration.sleeveDiameterMm,
      });
      calibration =
        ds.cmPerPx > 0
          ? { cmPerPx: ds.cmPerPx, source: ds.source, note: ds.note }
          : { cmPerPx: 0, source: 'UNKNOWN', note: ds.note };
      calibrationSpreadPct = multiProvided && ds.samples > 0 ? Math.round(ds.spreadPct * 10) / 10 : null;
      if (ds.warning) calibrationWarnings.push(ds.warning);
    } else if (opts.calibration.mode === 'height') {
      calibration = scaleFromHeight(a.heightCm, opts.calibration.pixelHeight);
    } else {
      calibration = scaleFromSegment(opts.calibration.pixelLength, opts.calibration.knownCm);
    }
  } else if (opts.barSeed?.discDiameterMm && opts.barSeed.radius) {
    const ds = scaleFromDiscSamples([opts.barSeed.radius * 2], {
      discDiameterMm: opts.barSeed.discDiameterMm,
      sleeveDiameterPx: opts.barSeed.sleeveDiameterPx,
      sleeveDiameterMm: opts.barSeed.sleeveDiameterMm,
    });
    calibration =
      ds.cmPerPx > 0
        ? { cmPerPx: ds.cmPerPx, source: ds.source, note: ds.note }
        : { cmPerPx: 0, source: 'UNKNOWN', note: ds.note };
    if (ds.warning) calibrationWarnings.push(ds.warning);
  } else {
    // Приоритет 2: рост пользователя / высота силуэта в пикселях (по позе).
    let pixelHeight = 0;
    if (hasPose) {
      // Ищем кадр, где атлет стоит вертикально (макс. размах по y между носом и лодыжкой).
      for (let i = 0; i < patchedFrames.length; i++) {
        const lm = resolvedLandmarks[i];
        const nose = lm[0];
        const ank = lm[27]?.visibility !== 0 ? lm[27] : lm[28];
        if (nose && ank) pixelHeight = Math.max(pixelHeight, Math.abs(ank.y - nose.y) * patchedFrames[i].height * 1.06);
      }
    }
    calibration =
      pixelHeight > 20
        ? scaleFromHeight(a.heightCm, pixelHeight)
        : { cmPerPx: 0, source: 'UNKNOWN', note: 'Нет калибровки: задайте диск, рост или отрезок' };
  }
  if (!(calibration.cmPerPx > 0)) {
    // Последний допустимый fallback: считаем масштаб по антропометрии и высоте кадра (честно предупреждаем).
    calibration = {
      cmPerPx: a.heightCm / Math.max(1, height * 0.85),
      source: 'HEIGHT',
      note: 'Масштаб оценён по высоте кадра и росту (нет разметки)',
    };
    calibrationApproxFallback = true;
  }

  // 8. Трек грифа: внешний barPx / гибридный трекер / fallback запястий.
  let barPxTrack: Array<{ tMs: number; x: number; y: number; confidence: number; source: string; occluded?: boolean }> =
    [];
  let hybridCalibration: ScaleCalibration | undefined;
  let hybridCalibrationSamples: DiscCalibrationSamples | undefined;
  const hasBarPx = patchedFrames.some((f) => f.barPx);
  if (hasBarPx) {
    barPxTrack = patchedFrames.map((f, i) => {
      if (f.barPx)
        return {
          tMs: f.tMs,
          x: f.barPx.x,
          y: f.barPx.y,
          confidence: (f.barPx as { confidence?: number }).confidence ?? 0.9,
          source: 'MANUAL_SEED',
          occluded: false,
        };
      // Прорехи заполняем линейной интерполяцией позже.
      return { tMs: f.tMs, x: NaN, y: NaN, confidence: 0, source: 'MISSING', occluded: true };
    });
    const xs = interpolateMissing(
      barPxTrack.map((p) => p.tMs),
      barPxTrack.map((p) => (Number.isFinite(p.x) ? p.x : null)),
    );
    const ys = interpolateMissing(
      barPxTrack.map((p) => p.tMs),
      barPxTrack.map((p) => (Number.isFinite(p.y) ? p.y : null)),
    );
    barPxTrack = barPxTrack.map((p, i) => ({ ...p, x: xs[i], y: ys[i], confidence: p.confidence || 0.4 }));
  } else if (patchedFrames.some((f) => f.gray)) {
    const hf: HybridBarFrame[] = patchedFrames.map((f) => ({
      tMs: f.tMs,
      width: f.width,
      height: f.height,
      gray: f.gray,
      landmarks: f.landmarks,
    }));
    const tr = trackBarHybrid(hf, opts.barSeed ?? { mode: 'auto' });
    hybridCalibration = tr.calibration;
    hybridCalibrationSamples = tr.calibrationSamples;
    barPxTrack = tr.points.map((p) => ({
      tMs: p.tMs,
      x: p.x,
      y: p.y,
      confidence: p.confidence,
      source: p.source,
      occluded: p.occluded,
    }));
    if (tr.usedFallbackWrist) warnings.push('Диск не найден — трекер переключился на центр запястий (fallback)');
  } else {
    // Fallback: взвешенный центр запястий.
    barPxTrack = patchedFrames.map((f, i) => {
      const lm = resolvedLandmarks[i] ?? f.landmarks ?? [];
      const l = lm[15];
      const r = lm[16];
      const wl = l?.visibility ?? 0;
      const wr = r?.visibility ?? 0;
      const tot = wl + wr;
      const x = tot > 0 && l && r ? (l.x * wl + r.x * wr) / tot : (l?.x ?? 0.5);
      const y = tot > 0 && l && r ? (l.y * wl + r.y * wr) / tot : (l?.y ?? 0.5);
      return {
        tMs: f.tMs,
        x: x * f.width,
        y: y * f.height,
        confidence: tot > 0 ? 0.5 : 0.2,
        source: 'WRIST',
        occluded: false,
      };
    });
    warnings.push('Трек грифа: fallback на центр запястий (инициализируйте 1-Tap по диску для точности)');
  }
  // Ручная микрокоррекция тренера применяется как дельта/оверрайд к готовому автотреку,
  // не обнуляя остальные кадры (реальный файл без barPx сохраняет wrist/гибридный трек).
  barPxTrack = barPxTrack.map((p, i) => {
    const man = patchedFrames[i]?.manual;
    if (!man) return p;
    if (man.barDeltaPx) {
      return {
        ...p,
        x: p.x + man.barDeltaPx.dx,
        y: p.y + man.barDeltaPx.dy,
        confidence: 1,
        source: `${p.source}+MANUAL`,
      };
    }
    if (man.barPx) {
      return { ...p, x: man.barPx.x, y: man.barPx.y, confidence: 1, source: 'MANUAL' };
    }
    return p;
  });

  // V-01: при отсутствии явной калибровки гибридный трекер мог откалибровать диск по массиву
  // первых кадров (медиана/IQR) — приоритет 1 «диск» выше роста; приближённый fallback снимается.
  if (!opts.calibration && hybridCalibration && hybridCalibrationSamples && hybridCalibration.cmPerPx > 0) {
    calibration = hybridCalibration;
    calibrationSpreadPct =
      hybridCalibrationSamples.samples > 0 ? Math.round(hybridCalibrationSamples.spreadPct * 10) / 10 : null;
    if (hybridCalibrationSamples.warning) calibrationWarnings.push(hybridCalibrationSamples.warning);
    calibrationApproxFallback = false;
  }
  if (calibrationApproxFallback) {
    warnings.push('Калибровка приближённая: нет диска/измеренной высоты силуэта в кадре');
  }
  for (const w of calibrationWarnings) warnings.push(w);
  const cmPerPx = calibration.cmPerPx;

  // V-01: quality-gate трека/калибровки до VBT (detectionRate, occludedPct, meanConfidence, sourceMix, gapCount).
  const trackQ = summarizeTrackQuality(barPxTrack, calibrationSpreadPct);
  const trackQuality = trackQ.quality;
  if (trackQuality.detectionRate < 0.7) {
    warnings.push(
      `Качество трекинга низкое: обнаружено ${Math.round(trackQuality.detectionRate * 100)}% кадров (< 70%) — метрики могут быть ненадёжны`,
    );
  }

  // 9. Пол и середина стопы в пикселях / см.
  let floorYPx = opts.floorLineYPx ?? 0;
  let originXPx = width / 2;
  if (hasPose) {
    const ys: number[] = [];
    const xs: number[] = [];
    for (let i = 0; i < patchedFrames.length; i++) {
      const lm = resolvedLandmarks[i];
      const heelL = lm[29];
      const heelR = lm[30];
      const ankL = lm[27];
      const ankR = lm[28];
      const h = patchedFrames[i].height;
      const w0 = patchedFrames[i].width;
      if (heelL) ys.push(heelL.y * h);
      if (heelR) ys.push(heelR.y * h);
      if (ankL) {
        xs.push(ankL.x * w0);
        if (!heelL) ys.push(ankL.y * h);
      }
      if (ankR) {
        xs.push(ankR.x * w0);
        if (!heelR) ys.push(ankR.y * h);
      }
    }
    if (!opts.floorLineYPx && ys.length) floorYPx = Math.max(...ys) + 2;
    if (xs.length) originXPx = medianOf(xs);
  }
  if (!floorYPx) floorYPx = height;
  const barCm = barPxTrack.map((p) => ({
    tMs: p.tMs,
    xCm: (p.x - originXPx) * cmPerPx,
    yCm: (floorYPx - p.y) * cmPerPx,
    confidence: p.confidence,
    source: p.source,
  }));
  // 10. VBT по PTS (V-01: `detected` по кадрам → повторы с пропуском >5 кадров подряд помечаются unanalyzed).
  const vbt = analyzeVbt(
    barCm.map((b, i) => ({ tMs: b.tMs, xCm: b.xCm, yCm: b.yCm, detected: trackQ.detected[i] })),
    {
      loadKg: opts.loadKg,
      bodyWeightKg: a.bodyWeightKg,
      exerciseSlug: exercise.slug,
      lvpPoints: opts.lvpPoints,
      trackQuality,
    },
  );
  if (vbt.unanalyzedRepCount && vbt.unanalyzedRepCount > 0) {
    warnings.push(
      `Пропуски трека > 5 кадров подряд: ${vbt.unanalyzedRepCount} повтор(ов) помечены unanalyzed и исключены из VBT-метрик`,
    );
  }

  // 11. Покадровая кинематика, динамика, активация.
  const telemetry: CvTelemetryFrame[] = [];
  let prevRetargetQuats: Map<string, Quat> | undefined;
  let prevRootOffset: { x: number; y: number; z: number } | null = null;
  const vbtFrameByT = new Map<number, { vy: number; ay: number; power: number }>();
  for (const f of vbt.frames) vbtFrameByT.set(f.tMs, { vy: f.vyMps, ay: f.ayMps2, power: f.powerW });

  // Предрасчёт углов по всем кадрам.
  const computedAngles: Array<{
    left: JointAngles;
    right: JointAngles;
    left2d: JointAngles;
    right2d: JointAngles;
  } | null> = patchedFrames.map((f, i) => {
    const lm = resolvedLandmarks[i] ?? f.landmarks;
    if (!lm || lm.length < 33) return null;
    // Aspect-corrected 2D углы (пиксельные пропорции кадра).
    const left2d = computeJointAngles(lm, 'LEFT', { width: f.width, height: f.height });
    const right2d = computeJointAngles(lm, 'RIGHT', { width: f.width, height: f.height });
    let left = left2d;
    let right = right2d;
    // Коррекция ракурса и перспективы: для сагиттальной/диагональной съёмки берём
    // углы из проекции world_landmarks на истинную сагиттальную плоскость (метры).
    const worldPoints = sagittalWorld[i];
    // Окклюзионные/ручные кадры не перетираем сырыми world-данными: для них работают
    // 2D-ландмарки (после ручной правки) / восстановленная геометрия.
    if (
      worldPoints &&
      !occludedFrames[i] &&
      !patchedFrames[i].manual?.jointPx &&
      (planeView === 'SAGITTAL' || planeView === 'DIAGONAL')
    ) {
      const wa = computeAnglesFromSagittalPoints(worldPoints, detectedSide);
      if (detectedSide === 'LEFT') left = wa;
      else right = wa;
    }
    return { left, right, left2d, right2d };
  });

  const kneeFlexTargetDeg = (() => {
    const kneeCurve = exercise.kinematic_model.jointCurves.find((c) => c.joint === 'KNEE');
    return kneeCurve ? Math.max(0, 180 - kneeCurve.bottomDeg) : 100;
  })();

  for (let i = 0; i < patchedFrames.length; i++) {
    const f = patchedFrames[i];
    const lm = resolvedLandmarks[i] ?? f.landmarks;
    const ang = computedAngles[i];
    // Описательные метрики полного тела: 2D-точки MediaPipe кадра + сырые 2D-углы L/R
    // (одна система координат для асимметрии; world-проекция в асимметрию не подмешивается).
    const fullBodyFrameMetrics = computeCvFullBodyMetrics(lm, ang ? { left: ang.left2d, right: ang.right2d } : null, {
      width: f.width,
      height: f.height,
    });
    const side = detectedSide;
    const sideAngles = ang ? (side === 'LEFT' ? ang.left : ang.right) : null;
    const kneeDeg = sideAngles?.kneeDeg ?? NaN;
    const hipDeg = sideAngles?.hipDeg ?? NaN;
    const ankleDeg = sideAngles?.ankleDeg ?? NaN;
    const shoulderDeg = sideAngles?.shoulderDeg ?? NaN;
    const elbowDeg = sideAngles?.elbowDeg ?? NaN;
    const trunkDeg = sideAngles?.trunkFromVerticalDeg ?? NaN;

    // Позиции суставов в метрах (для обратной динамики) — из пикселей.
    const pm = (idx: number): Vec2 => {
      const l = lm?.[idx] ?? { x: 0.5, y: 0.5, z: 0, visibility: 0 };
      return {
        x: ((l.x * f.width - originXPx) * cmPerPx) / 100,
        y: ((floorYPx - l.y * f.height) * cmPerPx) / 100,
      };
    };
    const isL = side === 'LEFT';
    const hipIdx = isL ? 23 : 24;
    const kneeIdx = isL ? 25 : 26;
    const ankleIdx = isL ? 27 : 28;
    const shoulderIdx = isL ? 11 : 12;
    const elbowIdx = isL ? 13 : 14;
    const wristIdx = isL ? 15 : 16;
    const heelIdx = isL ? 29 : 30;
    const toeIdx = isL ? 31 : 32;
    const pAnkle = pm(ankleIdx);
    const pKnee = pm(kneeIdx);
    const pHip = pm(hipIdx);
    const pShoulder = pm(shoulderIdx);
    const pElbow = pm(elbowIdx);
    const pWrist = pm(wristIdx);
    const pHeel = pm(heelIdx);
    const pToe = pm(toeIdx);
    const midHip = { x: (pm(23).x + pm(24).x) / 2, y: (pm(23).y + pm(24).y) / 2 };
    const hipsVisible =
      !!lm &&
      lm.length >= 33 &&
      !occludedFrames[i] &&
      (lm[23]?.visibility ?? 0) >= 0.5 &&
      (lm[24]?.visibility ?? 0) >= 0.5;
    const midHipXCm = hipsVisible ? round1(midHip.x * 100) : undefined;
    const midHipYCm = hipsVisible ? round1(midHip.y * 100) : undefined;
    const midShoulder = { x: (pm(11).x + pm(12).x) / 2, y: (pm(11).y + pm(12).y) / 2 };
    const pLumbar = {
      x: midHip.x + (midShoulder.x - midHip.x) * 0.58,
      y: midHip.y + (midShoulder.y - midHip.y) * 0.58,
    };

    const leftAng = ang?.left;
    const rightAng = ang?.right;
    // Прокси поясничного сгибания: отклонение фактического включённого угла ТБС от
    // ожидаемого (замкнутая геометрия приседа/наклона) — Butt Wink.
    const kneeFlex = Number.isFinite(kneeDeg) ? Math.max(0, 180 - kneeDeg) : 0;
    let lumbarDeltaDeg = 0;
    if (exercise.kinematic_model.pattern === 'squat' && kneeFlex > 100 && Number.isFinite(hipDeg)) {
      const t = Math.min(1, kneeFlex / Math.max(1, kneeFlexTargetDeg));
      // Butt Wink: избыточный наклон корпуса сверх ожидаемого для данного сгибания колена
      // (постуральная компенсация крестца/поясницы — доступный по 2D-позе признак).
      const expectedTorsoLean = Math.min(
        60,
        torsoLeanDeg(exercise, t, opts.equipment?.heelElevationCm ?? 0, opts.equipment?.barPosition),
      );
      const actualTorsoLean = Number.isFinite(trunkDeg) ? trunkDeg : 0;
      lumbarDeltaDeg = Math.max(0, actualTorsoLean - expectedTorsoLean);
    }
    // Вальгус (фронтальная плоскость): медиальное отклонение колена от линии бедро-лодыжка.
    let kneeValgusDeg = 0;
    if (ang && (planeView === 'FRONTAL' || planeView === 'DIAGONAL' || planeView === 'SIDE_FRONT')) {
      const valgusDegFor = (hipI: number, kneeI: number, ankleI: number): number => {
        const h = pm2(lm?.[hipI], f.width, f.height, originXPx, floorYPx, cmPerPx);
        const k = pm2(lm?.[kneeI], f.width, f.height, originXPx, floorYPx, cmPerPx);
        const an = pm2(lm?.[ankleI], f.width, f.height, originXPx, floorYPx, cmPerPx);
        const len = Math.hypot(an.x - h.x, an.y - h.y) || 1;
        const dy = an.y - h.y;
        const tFrac = Math.abs(dy) > 1e-6 ? (k.y - h.y) / dy : 0.5;
        const xLineAtKnee = h.x + (an.x - h.x) * tFrac;
        const lateralOffset = k.x - xLineAtKnee;
        // Для левой ноги медиально = вправо (+x), для правой = влево (−x).
        const midX = (pm(23).x + pm(24).x) / 2;
        const towardMid =
          Math.abs(midX - xLineAtKnee) > 1e-6 ? Math.sign(midX - xLineAtKnee) * lateralOffset : lateralOffset;
        const medialCm = Math.max(0, towardMid) * 100;
        const limbCm = Math.hypot(an.x - h.x, an.y - h.y) * 100;
        return Math.atan2(medialCm, Math.max(1, limbCm)) * (180 / Math.PI);
      };
      kneeValgusDeg = Math.max(valgusDegFor(23, 25, 27), valgusDegFor(24, 26, 28));
    }

    // Отрыв пятки: относительно базовой линии пола (по самым низким кадрам).
    let heelLiftCm = 0;
    if (lm && lm[heelIdx] && (lm[heelIdx].visibility ?? 0) >= 0.5 && !occludedFrames[i]) {
      const heelYpx = lm[heelIdx].y * f.height;
      heelLiftCm = Math.max(0, (floorYPx - heelYpx) * cmPerPx * 0.0); // baseline floorYPx ниже пятки в опоре
      // Точная база: минимальная y (самая нижняя точка) пятки по треку.
    }
    // Базовая линия пяток считается по самому нижнему положению пятки в серии.
    const heelBasePx = (() => {
      const arr: number[] = [];
      for (let k = 0; k < patchedFrames.length; k++) {
        const l = resolvedLandmarks[k]?.[heelIdx];
        if (l && (l.visibility ?? 0) >= 0.5) arr.push(l.y * patchedFrames[k].height);
      }
      return arr.length ? Math.max(...arr) : floorYPx;
    })();
    if (lm && lm[heelIdx] && (lm[heelIdx].visibility ?? 0) >= 0.5 && !occludedFrames[i]) {
      heelLiftCm = Math.max(0, (heelBasePx - lm[heelIdx].y * f.height) * cmPerPx);
    }

    // Баровые координаты и производные из VBT.
    const bar = barCm[i] ?? { xCm: 0, yCm: 0, tMs: f.tMs, confidence: 0, source: 'WRIST' };
    const vf = vbtFrameByT.get(f.tMs) ?? { vy: 0, ay: 0, power: 0 };

    // Построение сегментов для обратной динамики из антропометрии и позиций.
    const frac = normalizedBodyFractions(a.sex);
    const w = a.bodyWeightKg;
    const lerp2 = (p: Vec2, q: Vec2, k: number): Vec2 => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    const dtPrev = i > 0 ? Math.max(1e-3, (f.tMs - patchedFrames[i - 1].tMs) / 1000) : 0.033;
    const prevPose = i > 0 ? prevPointsCache : null;
    const curPoints = {
      ankle: pAnkle,
      knee: pKnee,
      hip: pHip,
      shoulder: pShoulder,
      elbow: pElbow,
      wrist: pWrist,
      heel: pHeel,
      toe: pToe,
      head: pm(0),
    };
    const velEst = (cur: Vec2, prev: Vec2 | undefined): Vec2 =>
      prev ? { x: (cur.x - prev.x) / dtPrev, y: (cur.y - prev.y) / dtPrev } : { x: 0, y: 0 };
    const prevVel = i > 1 ? prevPVelCache : null;
    const accEst = (curV: Vec2, prevV: Vec2 | undefined): Vec2 =>
      prevV ? { x: (curV.x - prevV.x) / dtPrev, y: (curV.y - prevV.y) / dtPrev } : { x: 0, y: 0 };

    const mkSeg = (
      id: string,
      massKg: number,
      com: Vec2,
      prevCom: Vec2 | undefined,
      vel: Vec2 | undefined,
      inertia: number,
      prevAngle: number | undefined,
      curAngle: number,
    ): SegmentDynamicState => {
      const v = velEst(com, prevCom);
      const acc = accEst(v, vel);
      const omega = prevAngle != null ? (curAngle - prevAngle) / dtPrev : 0;
      const alpha = i > 1 && prevOmegaCache[id] != null ? (omega - prevOmegaCache[id]) / dtPrev : 0;
      nextOmegaCache[id] = omega;
      return {
        id,
        massKg,
        comX: com.x,
        comY: com.y,
        accelX: acc.x,
        accelY: acc.y,
        angleRad: curAngle,
        alphaRad: alpha,
        inertiaKgM2: inertia,
        distalOf: null,
      };
    };
    const nextOmegaCache: Record<string, number> = {};
    const trunkAngleRad = Math.atan2(pShoulder.x - midHip.x, Math.max(1e-6, pShoulder.y - midHip.y));
    const thighAngleRad = Math.atan2(pKnee.x - pHip.x, Math.max(1e-6, pHip.y - pKnee.y));
    const shankAngleRad = Math.atan2(pAnkle.x - pKnee.x, Math.max(1e-6, pKnee.y - pAnkle.y));

    const thighCom = lerp2(pHip, pKnee, frac.thigh.comRatio);
    const shankCom = lerp2(pKnee, pAnkle, frac.shank.comRatio);
    const footCom = lerp2(pHeel, pToe, 0.55);
    const upperCom = lerp2(pShoulder, pElbow, frac.upperArm.comRatio);
    const foreCom = lerp2(pElbow, pWrist, frac.forearm.comRatio);
    const handCom = lerp2(pElbow, pWrist, 1.02);
    const trunkCom = lerp2(midHip, midShoulder, frac.trunk.comRatio);
    const headCom = pm(0);
    const prev = prevPose;
    const pv = prevPVelCache;
    void pv;
    const legLen = segmentLengthM(a, 'thigh') + segmentLengthM(a, 'shank');
    const inertial = (name: Parameters<typeof segmentInertiaKgM2>[1], mult = 2) => mult * segmentInertiaKgM2(a, name);
    const segs: SegmentDynamicState[] = [
      mkSeg(
        'head',
        w * frac.head.massFraction,
        headCom,
        prev?.head,
        pv?.head,
        segmentInertiaKgM2(a, 'head'),
        prev?.angTrunk,
        trunkAngleRad,
      ),
      mkSeg(
        'lower_trunk',
        w * frac.trunk.massFraction * 0.4,
        lerp2(midHip, trunkCom, 0.55),
        prev?.lowerTrunk,
        pv?.lowerTrunk,
        inertial('trunk', 0.4),
        prev?.angTrunk,
        trunkAngleRad,
      ),
      mkSeg(
        'upper_trunk',
        w * frac.trunk.massFraction * 0.6,
        lerp2(trunkCom, midShoulder, 0.35),
        prev?.upperTrunk,
        pv?.upperTrunk,
        inertial('trunk', 0.6),
        prev?.angTrunk,
        trunkAngleRad,
      ),
      mkSeg(
        'left_upper_arm',
        2 * w * frac.upperArm.massFraction,
        upperCom,
        prev?.upper,
        pv?.upper,
        inertial('upperArm'),
        prev?.angUpper,
        Math.atan2(pElbow.x - pShoulder.x, pShoulder.y - pElbow.y),
      ),
      mkSeg(
        'left_forearm',
        2 * w * frac.forearm.massFraction,
        foreCom,
        prev?.fore,
        pv?.fore,
        inertial('forearm'),
        prev?.angFore,
        Math.atan2(pWrist.x - pElbow.x, pElbow.y - pWrist.y),
      ),
      mkSeg(
        'left_hand',
        2 * w * frac.hand.massFraction,
        handCom,
        prev?.hand,
        pv?.hand,
        0.001,
        prev?.angFore,
        Math.atan2(pWrist.x - pElbow.x, pElbow.y - pWrist.y),
      ),
      mkSeg(
        'left_thigh',
        2 * w * frac.thigh.massFraction,
        thighCom,
        prev?.thigh,
        pv?.thigh,
        inertial('thigh'),
        prev?.angThigh,
        thighAngleRad,
      ),
      mkSeg(
        'left_shank',
        2 * w * frac.shank.massFraction,
        shankCom,
        prev?.shank,
        pv?.shank,
        inertial('shank'),
        prev?.angShank,
        shankAngleRad,
      ),
      mkSeg(
        'left_foot',
        2 * w * frac.foot.massFraction,
        footCom,
        prev?.foot,
        pv?.foot,
        inertial('foot'),
        prev?.angShank,
        shankAngleRad,
      ),
    ];
    const barAccel = barAccFromVbt(vbt, f.tMs);
    const dynamics = computeInverseDynamics({
      anthropometry: a,
      joints: { ANKLE: pAnkle, KNEE: pKnee, HIP: pHip, LUMBAR_L4_L5: pLumbar },
      segments: segs,
      bar: {
        massKg: opts.loadKg,
        x: bar.xCm / 100,
        y: bar.yCm / 100,
        accelX: 0,
        accelY: barAccel,
        accelAlong: barAccel,
      },
      trunkAngleToHorizontalDeg: Number.isFinite(trunkDeg) ? 90 - trunkDeg : 45,
      kneeFlexionDeg: kneeFlex,
      equipment: opts.equipment,
    });
    // Для жимов/тяг верхней части тела — моменты плеча/локтя.
    if (exercise.kinematic_model.barAttach === 'HANDS') {
      const loadN = opts.loadKg * (GRAVITY + Math.abs(barAccel));
      dynamics.joints.ANKLE = dynamics.joints.ANKLE;
      void loadN;
    }
    const jointMoments: Partial<Record<JointKey, number>> = {
      KNEE: dynamics.joints.KNEE.momentNm,
      HIP: dynamics.joints.HIP.momentNm,
      ANKLE: dynamics.joints.ANKLE.momentNm,
      LUMBAR_L4_L5: dynamics.l4l5.momentNm,
      SHOULDER: exercise.kinematic_model.barAttach === 'HANDS' ? Math.abs(dynamics.joints.HIP.momentNm * 0.5) : 0,
      ELBOW: exercise.kinematic_model.barAttach === 'HANDS' ? Math.abs(dynamics.joints.KNEE.momentNm * 0.25) : 0,
    };
    const activations = computeMuscleActivations({
      config: exercise,
      jointMomentsNm: jointMoments,
      jointAnglesDeg: {
        KNEE: Number.isFinite(kneeDeg) ? kneeDeg : 170,
        HIP: Number.isFinite(hipDeg) ? hipDeg : 170,
        ANKLE: Number.isFinite(ankleDeg) ? ankleDeg : 110,
        SHOULDER: Number.isFinite(shoulderDeg) ? shoulderDeg : 160,
        ELBOW: Number.isFinite(elbowDeg) ? elbowDeg : 160,
        LUMBAR_L4_L5: 176 - lumbarDeltaDeg,
      },
      geometry: {
        stanceWidth: opts.equipment?.stanceWidth,
        footFlareDeg: opts.equipment?.footFlareDeg,
        gripWidthCm: opts.equipment?.gripWidthCm,
        benchInclineDeg: opts.equipment?.benchInclineDeg,
        forearmRotation: opts.equipment?.forearmRotation,
        barPosition: opts.equipment?.barPosition,
        heelElevationCm: opts.equipment?.heelElevationCm,
      },
      angularVelocitiesDegPerSec: vbtFrameAngularVelCache[i] ?? {},
    });
    const actMap: Record<string, number> = {};
    const normLenMap: Record<string, number> = {};
    for (const [id, b] of Object.entries(activations.bundles)) {
      actMap[id] = b.activation;
      normLenMap[id] = b.normLength;
    }
    const trunkFromVerticalDeg = Number.isFinite(trunkDeg)
      ? trunkDeg
      : Math.atan2(pShoulder.x - midHip.x, Math.max(1e-6, pShoulder.y - midHip.y)) * (180 / Math.PI);
    // Ретаргетинг 3D world_landmarks → кватернионы костей (Kalidokit swing-twist + ROM Clamping + SLERP) для Split-Screen 3D.
    let retarget: CvTelemetryFrame['retarget'];
    const wlmFrame = patchedFrames[i].worldLandmarks;
    if (wlmFrame && wlmFrame.length >= 33) {
      const rigRes = retargetWorldLandmarksToRig(wlmFrame, {
        previous: prevRetargetQuats,
        prevRootOffset,
        anthropometry: a,
        smooth: 0.35,
        romLimits: { KNEE: [20, 180], ELBOW: [0, 180] },
      });
      prevRetargetQuats = rigRes.quaternions;
      prevRootOffset = rigRes.rootOffset;
      retarget = { quaternions: rigRes.record, rootOffset: rigRes.rootOffset };
    }
    // Элевация лопаток (шраг, см): вертикальное сближение плеча и уха относительно старта серии.
    const earShoulderDistCm = (() => {
      const ear = lm?.[7]?.visibility && (lm[7].visibility ?? 0) >= 0.5 ? lm[7] : lm?.[8];
      const sh = lm?.[11]?.visibility && (lm[11].visibility ?? 0) >= 0.5 ? lm[11] : lm?.[12];
      if (!ear || !sh || (ear.visibility ?? 0) < 0.5 || (sh.visibility ?? 0) < 0.5) return null;
      return Math.max(0, (sh.y - ear.y) * f.height * cmPerPx);
    })();
    const baselineEarShoulderCm = (() => {
      const firstLm = resolvedLandmarks[0];
      const ear0 = firstLm?.[7]?.visibility && (firstLm[7].visibility ?? 0) >= 0.5 ? firstLm[7] : firstLm?.[8];
      const sh0 = firstLm?.[11]?.visibility && (firstLm[11].visibility ?? 0) >= 0.5 ? firstLm[11] : firstLm?.[12];
      if (!ear0 || !sh0 || (ear0.visibility ?? 0) < 0.5 || (sh0.visibility ?? 0) < 0.5) return null;
      return Math.max(0, (sh0.y - ear0.y) * patchedFrames[0].height * cmPerPx);
    })();
    const scapularElevationCm =
      earShoulderDistCm !== null && baselineEarShoulderCm !== null
        ? round2(Math.max(0, baselineEarShoulderCm - earShoulderDistCm))
        : 0;
    telemetry.push({
      tMs: f.tMs,
      dtMs: i > 0 ? f.tMs - patchedFrames[i - 1].tMs : medianDt,
      phasePct: ((f.tMs - t0) / spanMs) * 100,
      barXCm: bar.xCm,
      barYCm: bar.yCm,
      barVyMps: round2(vf.vy),
      barAyMps2: round2(vf.ay),
      angles: {
        KNEE: numOrNaN(kneeDeg),
        HIP: numOrNaN(hipDeg),
        ANKLE: numOrNaN(ankleDeg),
        SHOULDER: numOrNaN(shoulderDeg),
        ELBOW: numOrNaN(elbowDeg),
        LUMBAR_L4_L5: 176 - lumbarDeltaDeg,
      },
      trunkFromVerticalDeg: round2(trunkFromVerticalDeg),
      kneeValgusDeg: round2(kneeValgusDeg),
      heelLiftCm: round2(heelLiftCm),
      lumbarDeltaDeg: round2(lumbarDeltaDeg),
      scapularElevationCm,
      dynamics,
      activations: actMap,
      bundleNormLengths: normLenMap,
      occluded: occludedFrames[i],
      source: hasPose ? 'MEDIAPIPE' : 'SYNTHETIC',
      manualEdited: manualApplied[i],
      retarget,
      fullBodyMetrics: fullBodyFrameMetrics,
      ...(midHipXCm !== undefined && midHipYCm !== undefined ? { hipXCm: midHipXCm, hipYCm: midHipYCm } : {}),
    });
    // Сохраняем кэши предыдущих точек/скоростей/углов.
    prevPointsCache = {
      head: headCom,
      lowerTrunk: lerp2(midHip, trunkCom, 0.55),
      upperTrunk: lerp2(trunkCom, midShoulder, 0.35),
      upper: upperCom,
      fore: foreCom,
      hand: handCom,
      thigh: thighCom,
      shank: shankCom,
      foot: footCom,
      angTrunk: trunkAngleRad,
      angThigh: thighAngleRad,
      angShank: shankAngleRad,
      angUpper: Math.atan2(pElbow.x - pShoulder.x, pShoulder.y - pElbow.y),
      angFore: Math.atan2(pWrist.x - pElbow.x, pElbow.y - pWrist.y),
    };
    prevPVelCache = {
      head: velEst(headCom, prev?.head),
      lowerTrunk: velEst(lerp2(midHip, trunkCom, 0.55), prev?.lowerTrunk),
      upperTrunk: velEst(lerp2(trunkCom, midShoulder, 0.35), prev?.upperTrunk),
      upper: velEst(upperCom, prev?.upper),
      fore: velEst(foreCom, prev?.fore),
      hand: velEst(handCom, prev?.hand),
      thigh: velEst(thighCom, prev?.thigh),
      shank: velEst(shankCom, prev?.shank),
      foot: velEst(footCom, prev?.foot),
    };
    prevOmegaCache = nextOmegaCache;
    // Кэш угловых скоростей суставов (для определения режима мышц).
    if (i > 0 && computedAngles[i - 1]) {
      const prevA = side === 'LEFT' ? computedAngles[i - 1]!.left : computedAngles[i - 1]!.right;
      const curA = sideAngles;
      if (prevA && curA) {
        vbtFrameAngularVelCache[i] = {
          KNEE: (curA.kneeDeg - prevA.kneeDeg) / dtPrev,
          HIP: (curA.hipDeg - prevA.hipDeg) / dtPrev,
          ANKLE: (curA.ankleDeg - prevA.ankleDeg) / dtPrev,
          SHOULDER: (curA.shoulderDeg - prevA.shoulderDeg) / dtPrev,
          ELBOW: (curA.elbowDeg - prevA.elbowDeg) / dtPrev,
        };
      }
    }
    void legLen;
  }

  // 12. Покадровые TechniqueSample + дефекты + оценка.
  const samples: TechniqueSample[] = telemetry.map((fr, i) => {
    const ang = computedAngles[i];
    const sideAngles = ang ? (detectedSide === 'LEFT' ? ang.left : ang.right) : null;
    const rep = vbt.reps.find((r) => fr.tMs >= r.startMs && fr.tMs <= r.endMs);
    const phasePct = rep
      ? rep.startMs === rep.endMs
        ? 50
        : ((fr.tMs - rep.startMs) / Math.max(1, rep.endMs - rep.startMs)) * 100
      : ((fr.tMs - t0) / spanMs) * 100;
    let asymmetryPct: number | undefined;
    if (ang && Number.isFinite(ang.left.kneeDeg) && Number.isFinite(ang.right.kneeDeg)) {
      const avgK = (Math.abs(ang.left.kneeDeg) + Math.abs(ang.right.kneeDeg)) / 2;
      asymmetryPct = avgK > 1 ? (Math.abs(ang.left.kneeDeg - ang.right.kneeDeg) / avgK) * 100 : 0;
    }
    return {
      phasePct,
      timestampMs: fr.tMs - t0,
      barDriftCm: fr.barXCm - barCm[0].xCm,
      barVyMps: fr.barVyMps,
      barAyMps2: fr.barAyMps2,
      asymmetryPct,
      kneeDeg: numOrUndef(sideAngles?.kneeDeg),
      hipDeg: numOrUndef(sideAngles?.hipDeg),
      ankleDeg: numOrUndef(sideAngles?.ankleDeg),
      shoulderDeg: numOrUndef(sideAngles?.shoulderDeg),
      elbowDeg: numOrUndef(sideAngles?.elbowDeg),
      lumbarDeg: numOrUndef(fr.angles.LUMBAR_L4_L5),
      lumbarDeltaDeg: fr.lumbarDeltaDeg,
      kneeValgusDeg: fr.kneeValgusDeg,
      heelLiftCm: fr.heelLiftCm,
      shearN: fr.dynamics.l4l5.shearN,
      compressionN: fr.dynamics.l4l5.compressionN,
      hipMomentNm: fr.dynamics.joints.HIP.momentNm,
      kneeMomentNm: fr.dynamics.joints.KNEE.momentNm,
      shoulderMomentNm:
        exercise.kinematic_model.barAttach === 'HANDS' ? Math.abs(fr.dynamics.joints.HIP.momentNm * 0.5) : undefined,
      elbowMomentNm:
        exercise.kinematic_model.barAttach === 'HANDS' ? Math.abs(fr.dynamics.joints.KNEE.momentNm * 0.25) : undefined,
    };
  });

  // 13. Скорость/пауза/отбив для скоринга.
  const firstRep = vbt.reps[0];
  const turnaround = firstRep ? detectTurnaroundMetrics(vbt, firstRep) : null;
  const score = computeTechniqueScore(exercise, samples, {
    discipline: opts.discipline ?? 'BODYBUILDING',
    rehabActive: opts.rehabActive,
    rehabMaxShearN: opts.rehabMaxShearN,
    lengthenedPartials: opts.lengthenedPartials,
    planeView,
    tempo: firstRep
      ? {
          eccentricSec: firstRep.eccentricMs / 1000,
          concentricSec: firstRep.concentricMs / 1000,
          pauseSec: firstRep.pauseBottomMs / 1000,
          bounceAccelMps2: turnaround?.bounceAccelMps2,
        }
      : undefined,
  });
  const defects = score.defects;

  // 14. Bilateral asymmetry / bar tilt / lateral pelvis shift (фронтальная информация доступна в любом ракурсе, но валидна во фронтальном).
  let maxAsym = 0;
  let sumAsym = 0;
  let asymN = 0;
  let lateralShiftMax = 0;
  let lateralShiftSignedCm = 0;
  let barTiltMax = 0;
  for (let i = 0; i < patchedFrames.length; i++) {
    const ang = computedAngles[i];
    const lm = resolvedLandmarks[i];
    if (!ang || !lm) continue;
    if (Number.isFinite(ang.left.kneeDeg) && Number.isFinite(ang.right.kneeDeg)) {
      const avg = (Math.abs(ang.left.kneeDeg) + Math.abs(ang.right.kneeDeg)) / 2;
      const asym = avg > 1 ? (Math.abs(ang.left.kneeDeg - ang.right.kneeDeg) / avg) * 100 : 0;
      maxAsym = Math.max(maxAsym, asym);
      sumAsym += asym;
      asymN++;
    }
    const midHipX = ((lm[23].x + lm[24].x) / 2) * patchedFrames[i].width;
    const midAnkX = ((lm[27].x + lm[28].x) / 2) * patchedFrames[i].width;
    const shiftSigned = (midHipX - midAnkX) * cmPerPx;
    if (Math.abs(shiftSigned) > Math.abs(lateralShiftSignedCm)) lateralShiftSignedCm = shiftSigned;
    lateralShiftMax = Math.max(lateralShiftMax, Math.abs(shiftSigned));
    const tilt =
      Math.abs(
        Math.atan2(
          (lm[12].y - lm[11].y) * patchedFrames[i].height,
          Math.max(1, (lm[12].x - lm[11].x) * patchedFrames[i].width),
        ),
      ) *
      (180 / Math.PI);
    barTiltMax = Math.max(barTiltMax, tilt);
  }
  // Распределение нагрузки L/R имеет физический смысл только во фронтальной проекции;
  // знак сдвига таза задаёт сторону (вправо = +), в сагиттальной — нейтральные 50/50.
  const frontalPlane = planeView === 'FRONTAL' || planeView === 'SIDE_FRONT';
  const rightPct = frontalPlane
    ? Math.round(Math.max(25, Math.min(75, 50 + lateralShiftSignedCm * 2.1)) * 10) / 10
    : 50;
  const bilateral = {
    maxAsymmetryPct: round1(maxAsym),
    meanAsymmetryPct: round1(asymN ? sumAsym / asymN : 0),
    lateralShiftMaxCm: round1(lateralShiftMax),
    barTiltMaxDeg: round1(barTiltMax),
    loadSplit: { leftPct: Math.round((100 - rightPct) * 10) / 10, rightPct },
  };

  // 15. CoP Foot Balance: проекция ЦМ на стопу по кадрам (по антропометрии из pose).
  const copBalances: Array<{ along: number; heel: number }> = [];
  for (let i = 0; i < patchedFrames.length; i++) {
    const lm = resolvedLandmarks[i];
    if (!lm) continue;
    const isL = detectedSide === 'LEFT';
    const heel = lm[isL ? 29 : 30];
    const toe = lm[isL ? 31 : 32];
    if (!heel || !toe) continue;
    const footLenPx = Math.abs(toe.x - heel.x) * patchedFrames[i].width;
    if (footLenPx < 3) continue;
    // Проекция таза/ЦМ (mid-hip) на стопу.
    const midHipX = ((lm[23].x + lm[24].x) / 2) * patchedFrames[i].width;
    const heelX = Math.min(heel.x, toe.x) * patchedFrames[i].width;
    const toeX = Math.max(heel.x, toe.x) * patchedFrames[i].width;
    const along = Math.max(0, Math.min(1, (midHipX - heelX) / Math.max(1, toeX - heelX)));
    copBalances.push({ along, heel: (1 - along) * 100 });
  }
  const meanAlong = copBalances.length ? copBalances.reduce((s, c) => s + c.along, 0) / copBalances.length : 0.5;
  const maxAlong = copBalances.length ? Math.max(...copBalances.map((c) => c.along)) : 0.5;
  const maxValgusCop = telemetry.reduce((m, fr) => Math.max(m, fr.kneeValgusDeg ?? 0), 0);
  const maxHeelCop = telemetry.reduce((m, fr) => Math.max(m, fr.heelLiftCm ?? 0), 0);
  const sixPoint = computeSixPointFootCop({
    alongFoot01: meanAlong,
    leftLoadPct: bilateral.loadSplit.leftPct,
    kneeValgusDeg: maxValgusCop,
    heelLiftCm: maxHeelCop,
    stanceWidthM: (a.hipWidthCm ?? 34) / 100,
  });
  const cop = {
    alongFootPct: round1(meanAlong * 100),
    heelLoadPct: round1((1 - maxAlong) * 100),
    toeLoadPct: round1(maxAlong * 100),
    toeDiveWarning: maxAlong > 0.85,
    sixPoint,
  };

  // 16. Телеметрия CSV-строк.
  const telemetryRows: CvTelemetryRow[] = telemetry.map((fr, i) => {
    const sideAng = computedAngles[i]
      ? detectedSide === 'LEFT'
        ? computedAngles[i]!.left
        : computedAngles[i]!.right
      : null;
    const vf = vbtFrameByT.get(fr.tMs);
    const fb = fr.fullBodyMetrics;
    return {
      pts_ms: fr.tMs,
      bar_x_cm: round1(fr.barXCm),
      bar_y_cm: round1(fr.barYCm),
      knee_deg: round1(sideAng?.kneeDeg ?? 0),
      hip_deg: round1(sideAng?.hipDeg ?? 0),
      ankle_deg: round1(sideAng?.ankleDeg ?? 0),
      shelf: 0,
      l4l5_moment_nm: Math.round(fr.dynamics.l4l5.momentNm),
      hip_moment_nm: Math.round(fr.dynamics.joints.HIP.momentNm),
      knee_moment_nm: Math.round(fr.dynamics.joints.KNEE.momentNm),
      l4l5_compression_n: Math.round(fr.dynamics.l4l5.compressionN),
      l4l5_shear_n: Math.round(fr.dynamics.l4l5.shearN),
      pfj_n: Math.round(fr.dynamics.knee.pfjN),
      bar_velocity_mps: round2(fr.barVyMps),
      bar_power_w: Math.round(vf?.power ?? opts.loadKg * (GRAVITY + fr.barAyMps2) * fr.barVyMps),
      muscle_activation_json: JSON.stringify(
        Object.fromEntries(Object.entries(fr.activations).map(([k, v]) => [k, Math.round(v * 100)])),
      ),
      fullbody_head_tilt_deg: finiteNumberOrNull(fb?.headTiltDeg),
      fullbody_shoulder_tilt_deg: finiteNumberOrNull(fb?.shoulderTiltDeg),
      fullbody_pelvic_tilt_deg: finiteNumberOrNull(fb?.pelvicTiltDeg),
      fullbody_trunk_lateral_lean_deg: finiteNumberOrNull(fb?.trunkLateralLeanDeg),
      fullbody_knee_asymmetry_deg: finiteNumberOrNull(fb?.kneeAsymmetryDeg),
      fullbody_hip_asymmetry_deg: finiteNumberOrNull(fb?.hipAsymmetryDeg),
    };
  });

  const estimates = estimateOneRmFromVelocity(
    opts.loadKg,
    vbt.meanConcentricVelocityMps || 0.5,
    minVelocityThresholdFor(exercise.slug),
    {
      points: opts.lvpPoints?.length ? opts.lvpPoints : undefined,
      bodyWeightKg: a.bodyWeightKg,
      slug: exercise.slug,
    },
  );
  const meanFps = medianDt > 0 ? 1000 / medianDt : 0;

  if (vbt.reps.length === 0)
    warnings.push(
      'Повторы не распознаны: в кадре менее одного полного повторения или низкая видимость — переснимите подход',
    );
  if (cop.toeDiveWarning)
    warnings.push('CoP: опасный «клевок на носки» в нижней точке — держи давление на середине стопы');
  let safeZone: SafeZoneEvaluation | undefined;
  if (opts.rehabActive) {
    safeZone = evaluateSafeZoneTelemetry(exercise, telemetry, opts.rehabRestrictions ?? { zones: [], active: true });
    if (!safeZone.passed) {
      warnings.push(`Safe Zone (видео): ${safeZone.flags.length} опасных фаз — ${safeZone.worstPhase?.message ?? ''}`);
    }
  }

  // IDENTIFY + FIND THE REPS/SCORE/COACH (docs/2, адаптация): производные от итоговых VBT/кадров
  // (включая ручную правку кадра — applyManualCorrectionWithFrames пересчитывает весь анализ заново).
  const identification = identifyVideoContext({
    exerciseSlug: exercise.slug,
    planeView,
    cameraAzimuthDeg,
  });
  const repAnalysis = analyzeReps({
    vbt,
    frames: telemetry,
    profileId: exercise.slug,
    exerciseSlug: exercise.slug,
    planeView,
    cameraAzimuthDeg,
  });

  return {
    frames: telemetry,
    vbt,
    score,
    defects,
    verdict: score.verdict,
    calibration,
    planeView,
    validity,
    cameraAzimuthDeg: round1(cameraAzimuthDeg),
    detectedSide,
    occlusion: {
      occludedFrames: occludedCount,
      totalFrames: patchedFrames.length,
      massLoss,
      message: occlusionMessage,
    },
    subjectLock: {
      locked: subjectLocked,
      roi: subjectRoi,
      mode: patchedFrames.some((f) => f.candidateRois?.length) ? 'roi' : 'auto',
    },
    bilateral,
    cop,
    warnings,
    telemetryRows,
    frameTimestampsMode: 'PTS_VFR',
    durationMs: spanMs,
    medianFrameDtMs: Math.round(medianDt * 10) / 10,
    meanFps: Math.round(meanFps * 10) / 10,
    oneRmEstimateKg: estimates.oneRmKg,
    oneRmEstimateMethod: estimates.method,
    safeZone,
    fullBodyMetrics: summarizeCvFullBodyMetrics(telemetry.map((fr) => fr.fullBodyMetrics)),
    identification,
    repAnalysis,
    trackQuality,
  };
}

// Кэши внутри анализа (объявлены на уровне модуля, сбрасываются в начале вызова).
interface PrevPoseCache {
  head: Vec2;
  lowerTrunk: Vec2;
  upperTrunk: Vec2;
  upper: Vec2;
  fore: Vec2;
  hand: Vec2;
  thigh: Vec2;
  shank: Vec2;
  foot: Vec2;
  angTrunk: number;
  angThigh: number;
  angShank: number;
  angUpper: number;
  angFore: number;
}
let prevPointsCache: PrevPoseCache | null = null;
let prevPVelCache: Record<string, Vec2> | null = null;
let prevOmegaCache: Record<string, number> = {};
let vbtFrameAngularVelCache: Array<Partial<Record<JointKey, number>>> = [];
let barAccelCache: number[] = [];

function barAccFromVbt(vbt: VbtSummary, tMs: number): number {
  // Второе центральное различие по кадрам VBT (PTS уже учтён).
  const fr = vbt.frames;
  if (!fr.length) return 0;
  let idx = 0;
  let best = Infinity;
  for (let i = 0; i < fr.length; i++) {
    const d = Math.abs(fr[i].tMs - tMs);
    if (d < best) {
      best = d;
      idx = i;
    }
  }
  return fr[idx]?.ayMps2 ?? 0;
}

function detectTurnaroundMetrics(vbt: VbtSummary, rep: VbtRep): { bounceAccelMps2: number; pauseMs: number } {
  const frames = vbt.frames.filter((f) => f.tMs >= rep.startMs && f.tMs <= rep.endMs);
  let maxPos = 0;
  for (const f of frames) if (f.ayMps2 > maxPos) maxPos = f.ayMps2;
  return { bounceAccelMps2: round1(maxPos), pauseMs: rep.pauseBottomMs };
}

function pm2(
  l: PoseLandmark | undefined,
  w: number,
  h: number,
  originX: number,
  floorY: number,
  cmPerPx: number,
): Vec2 {
  const p = l ?? { x: 0.5, y: 0.5, z: 0, visibility: 0 };
  return { x: ((p.x * w - originX) * cmPerPx) / 100, y: ((floorY - p.y * h) * cmPerPx) / 100 };
}

function numOrNaN(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
}
function numOrUndef(v: number | undefined): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Ручная правка стоп-кадра тренером (ТЗ 5.5): изменяет баровую точку / узел и
 * пересчитывает весь анализ с нуля (моменты, Heatmap, вердикт).
 */
export type ManualCorrection = {
  tMs: number;
  toleranceMs?: number;
  barPx?: { x: number; y: number };
  barDeltaPx?: { dx: number; dy: number };
  jointPx?: Partial<Record<number, { x: number; y: number }>>;
  floorLineYPx?: number;
};

/** Мержит правку в копию кадров (кумулятивно; предыдущие правки сохраняются). */
export function markManualCorrection(frames: CvFrameInput[], correction: ManualCorrection): CvFrameInput[] {
  const tol = correction.toleranceMs ?? 17;
  const next = frames.map((f) => ({ ...f }));
  if (next.length === 0) return next;
  let idx = next.findIndex((f) => Math.abs(f.tMs - correction.tMs) <= tol);
  if (idx < 0) {
    let bestD = Infinity;
    next.forEach((f, i) => {
      const d = Math.abs(f.tMs - correction.tMs);
      if (d < bestD) {
        bestD = d;
        idx = i;
      }
    });
  }
  if (idx < 0) return next;
  const target = next[idx];
  const prev = target.manual ?? {};
  const hasEdit = !!(correction.barPx || correction.barDeltaPx || correction.jointPx);
  if (!hasEdit) return next;
  const manual: NonNullable<CvFrameInput['manual']> = { ...prev };
  if (correction.jointPx) manual.jointPx = { ...(prev.jointPx ?? {}), ...correction.jointPx };
  if (correction.barDeltaPx) {
    const base = prev.barDeltaPx ?? { dx: 0, dy: 0 };
    manual.barDeltaPx = { dx: base.dx + correction.barDeltaPx.dx, dy: base.dy + correction.barDeltaPx.dy };
    delete manual.barPx;
  } else if (correction.barPx) {
    manual.barPx = correction.barPx;
    delete manual.barDeltaPx;
  }
  next[idx] = { ...target, manual };
  return next;
}

/** Ручная правка с возвратом обновлённых кадров (для последовательных правок в UI). */
export function applyManualCorrectionWithFrames(
  frames: CvFrameInput[],
  opts: CvAnalysisOptions,
  correction: ManualCorrection,
): { result: CvAnalysisResult; frames: CvFrameInput[] } {
  const next = markManualCorrection(frames, correction);
  const nextOpts = correction.floorLineYPx != null ? { ...opts, floorLineYPx: correction.floorLineYPx } : opts;
  return { result: analyzeVideoSamples(next, nextOpts), frames: next };
}

export function applyManualCorrection(
  frames: CvFrameInput[],
  opts: CvAnalysisOptions,
  correction: ManualCorrection,
): CvAnalysisResult {
  return applyManualCorrectionWithFrames(frames, opts, correction).result;
}

/**
 * Заголовок CSV телеметрии (для отчёта/аналитики). Порядок существующих колонок не меняется;
 * 6 описательных метрик полного тела (`fullbody_*_deg`, итерация 14) добавлены в конец.
 */
export function telemetryCsvHeader(): string {
  return [
    'PTS_ms',
    'bar_x_cm',
    'bar_y_cm',
    'knee_deg',
    'hip_deg',
    'ankle_deg',
    'l4l5_moment_nm',
    'hip_moment_nm',
    'knee_moment_nm',
    'l4l5_compression_n',
    'l4l5_shear_n',
    'pfj_n',
    'bar_velocity_mps',
    'bar_power_w',
    'muscle_activation_pct_json',
    'fullbody_head_tilt_deg',
    'fullbody_shoulder_tilt_deg',
    'fullbody_pelvic_tilt_deg',
    'fullbody_trunk_lateral_lean_deg',
    'fullbody_knee_asymmetry_deg',
    'fullbody_hip_asymmetry_deg',
  ].join(',');
}

export function telemetryRowsToCsv(rows: CvTelemetryRow[]): string {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  /** null/нечисловое → пустая ячейка, конечное число — как есть (уже округлено в движке). */
  const numCell = (v: number | null | undefined): number | '' => finiteNumberOrNull(v) ?? '';
  return [
    telemetryCsvHeader(),
    ...rows.map((r) =>
      [
        r.pts_ms,
        r.bar_x_cm,
        r.bar_y_cm,
        r.knee_deg,
        r.hip_deg,
        r.ankle_deg,
        r.l4l5_moment_nm,
        r.hip_moment_nm,
        r.knee_moment_nm,
        r.l4l5_compression_n,
        r.l4l5_shear_n,
        r.pfj_n,
        r.bar_velocity_mps,
        r.bar_power_w,
        r.muscle_activation_json,
        numCell(r.fullbody_head_tilt_deg),
        numCell(r.fullbody_shoulder_tilt_deg),
        numCell(r.fullbody_pelvic_tilt_deg),
        numCell(r.fullbody_trunk_lateral_lean_deg),
        numCell(r.fullbody_knee_asymmetry_deg),
        numCell(r.fullbody_hip_asymmetry_deg),
      ]
        .map(esc)
        .join(','),
    ),
  ].join('\n');
}

/** Инициализация кэшей перед анализом (экспортируется для изоляции тестов). */
export function resetCvPipelineCaches(): void {
  prevPointsCache = null;
  prevPVelCache = null;
  prevOmegaCache = {};
  vbtFrameAngularVelCache = [];
  barAccelCache = [];
}
