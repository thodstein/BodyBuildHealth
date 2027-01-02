/**
 * cv-rep-analysis.ts — адаптация 7-этапной референс-спеки видеоанализа (docs/2) к нашему CV-пайплайну:
 *  IDENTIFY (exercise_id, camera_angle, anchor_point) + FIND THE REPS (4 фазы stretch → pull → squeeze → lower)
 *  + SCORE (rule-based чек-лист 6–8 правил на повтор, 0–100, средний балл подхода) + COACH (главная
 *  повторяющаяся ошибка и cue-шаблон «<Действие>: <факт>, aim for <цель>»).
 *
 * Чистый детерминированный слой без React/DOM/таймеров/случайных величин; вход не мутирует.
 * Пороги и правила берутся ТОЛЬКО из локального JSON-профиля `src/data/biomechanics/video-analysis-profiles.json`
 * (добавление упражнения — правка JSON без перекомпиляции). В коде нет «магических» порогов:
 * если правило/поле отсутствует или метрика не посчитана (нет данных), правило получает статус `na`
 * и не штрафует повтор. Пороги профиля T-Bar Row — иллюстративные значения референс-спеки (скрининговые
 * эвристики, не норматив и не медицинская рекомендация); это честно помечено в `noteRu`/`noteEn`.
 *
 * Частная шкала статусов (относительная, не норматив): 100 → green, ≥ 50 → yellow, < 50 → red;
 * у повтора без оценённых правил и у подхода без повторов — `na`.
 */
import rawProfiles from '../../data/biomechanics/video-analysis-profiles.json';

export type VideoCameraAngle = 'side_view' | 'front_view' | 'back_view' | 'unknown';

/** Фазы повтора как в спеке: растяжение внизу → подъём → фиксация вверху → опускание. */
export type RepPhaseName = 'stretch' | 'pull' | 'squeeze' | 'lower';

/** Хронологический порядок фаз внутри повтора (stretch — под-окно паузы в конце lower). */
export const REP_PHASE_ORDER: readonly RepPhaseName[] = ['lower', 'stretch', 'pull', 'squeeze'];

export type RepCheckStatus = 'pass' | 'fail' | 'na';
export type RepScoreStatus = 'green' | 'yellow' | 'red' | 'na';

export interface RepPhaseSpan {
  phase: RepPhaseName;
  startMs: number;
  endMs: number;
  durationMs: number;
}

export interface RepTimings {
  pullMs: number;
  squeezeMs: number;
  loweringMs: number;
  /** V-04: длительность паузы внизу (под-окно `stretch`, мс) — для правила жима «пауза ≥ 500 мс». */
  pauseMs: number;
  /**
   * V-04: максимальная по модулю вертикальная скорость грифа (|barVyMps|, м/с) на паузе внизу;
   * `null` — нет кадров с `barVyMps` (правило `na`, не штрафует).
   */
  pauseVelocityMps: number | null;
  avgSpeedUpMps: number;
  peakSpeedMps: number;
  peakSpeedVsRep1Pct: number | null;
  handleTravelCm: number;
  elbowBottomDeg: number | null;
  elbowTopDeg: number | null;
  torsoDeviationDeg: number | null;
  hipsDisplacementCm: number | null;
}

export interface RepCheckResult {
  ruleId: string;
  labelRu: string;
  labelEn: string;
  status: RepCheckStatus;
  actualTextRu: string;
  actualTextEn: string;
  targetTextRu: string;
  targetTextEn: string;
  actionRu?: string;
  actionEn?: string;
}

export interface RepAnalysis {
  repIndex: number;
  startMs: number;
  bottomMs: number;
  endMs: number;
  /** Фазы в хронологическом порядке: lower → stretch → pull → squeeze (stretch — пауза внизу внутри lower). */
  phases: RepPhaseSpan[];
  /**
   * V-04: компактный темп `lower-stretch-pull-squeeze` в секундах с одним знаком (напр. `1.6-0.3-0.8-0.4`),
   * где lower — эксцентрика, stretch — пауза внизу, pull — концентрика, squeeze — удержание вверху
   * (у последнего повтора 0.0 — граница следующего повтора неизвестна).
   */
  tempoLabel: string;
  timings: RepTimings;
  checks: RepCheckResult[];
  score: number | null;
  status: RepScoreStatus;
  cueRu?: string;
  cueEn?: string;
}

export interface RepMainError {
  ruleId: string;
  count: number;
  labelRu: string;
  labelEn: string;
  cueRu: string;
  cueEn: string;
}

export interface RepAnchorPoint {
  primary: string;
  reference: string;
  labelRu: string;
  labelEn: string;
}

export interface RepFatigueDriftPoint {
  repIndex: number;
  /** V-04: Velocity Loss по пиковой скорости относительно 1-го повтора, % (>= 0); алиас `vlByPeakPct`. */
  velocityLossPct: number;
  /** V-04: Velocity Loss по средней концентрической скорости (MCV) относительно 1-го повтора, % (>= 0); алиас `vlByMcvPct`. */
  avgVelocityLossPct: number;
  /** V-04: Velocity Loss по MCV (primary, каноническое VBT-определение), % (>= 0) — равно `avgVelocityLossPct`. */
  vlByMcvPct: number;
  /** V-04: Velocity Loss по пиковой скорости (отдельно от primary), % (>= 0) — равно `velocityLossPct`. */
  vlByPeakPct: number;
  /** Изменение глубины/амплитуды (romCm) относительно 1-го повтора, см (отрицательное = укорочение). */
  depthDriftCm: number;
  /** Изменение макс. наклона корпуса относительно 1-го повтора, ° (+ = сильнее раскачка/наклон). */
  torsoLeanDriftDeg: number | null;
  /** Изменение размаха дрейфа грифа (X) относительно 1-го повтора, см (+ = хуже контроль). */
  barDriftDeltaCm: number | null;
  /** Классификация утомления повтора. */
  level: 'fresh' | 'moderate' | 'high';
}

export interface RepFatigueSummary {
  repCount: number;
  maxVelocityLossPct: number;
  maxAvgVelocityLossPct: number;
  /** V-04: primary Velocity Loss по MCV (первый → последний повтор), % (>= 0). */
  vlByMcvPct: number;
  /** V-04: Velocity Loss по пиковой скорости (первый → последний повтор), % (>= 0). */
  vlByPeakPct: number;
  /** Наибольшее укорочение амплитуды/глубины (<= 0), см. */
  maxDepthDropCm: number;
  maxTorsoLeanDriftDeg: number | null;
  maxBarDriftDeltaCm: number | null;
  /** Есть ли заметная деградация скорости/техники к концу подхода. */
  degrading: boolean;
  noteRu: string;
  noteEn: string;
}

export interface RepSetAnalysis {
  profileId: string;
  titleRu: string;
  titleEn: string;
  anchorPoint: RepAnchorPoint;
  cameraAngle: VideoCameraAngle;
  reps: RepAnalysis[];
  averageScore: number | null;
  mainError: RepMainError | null;
  /** Алиас к `mainError` (docs/2: 1 главная повторяющаяся ошибка по подходу). */
  mainRecurringError: RepMainError | null;
  /** Покадровый/поповторный дрейф утомления относительно 1-го повтора. */
  fatigueDrift: RepFatigueDriftPoint[];
  fatigueSummary: RepFatigueSummary;
  overallStatus: RepScoreStatus;
  illustrativeThresholds: boolean;
  noteRu: string;
  noteEn: string;
}

export interface VideoIdentification {
  exerciseId: string;
  cameraAngle: VideoCameraAngle;
  anchorPoint: RepAnchorPoint;
}

export type RepMetric =
  | 'elbowBottomDeg'
  | 'elbowTopDeg'
  | 'handleTravelCm'
  | 'torsoDeviationDeg'
  | 'hipsDisplacementCm'
  | 'pullTimeMs'
  | 'squeezeMs'
  | 'loweringMs'
  | 'pauseMs'
  | 'pauseVelocityMps';

export type RepRuleOp = '>=' | '<=' | 'between';

export interface VideoAnalysisRule {
  id: string;
  labelRu: string;
  labelEn: string;
  metric: RepMetric | string;
  op: RepRuleOp | string;
  /** Порог для `>=` / `<=` в единицах метрики (deg — градусы, cm — см, ms — мс). */
  value?: number;
  /** Границы диапазона для `between` в единицах метрики (включительно). */
  min?: number;
  max?: number;
  unit?: string;
  weight?: number;
  actionRu: string;
  actionEn: string;
  /** Действие при выходе ниже `min` (для `between`); fallback — `actionRu/En`. */
  actionLowRu?: string;
  actionLowEn?: string;
  /** Действие при выходе выше `max` (для `between`); fallback — `actionRu/En`. */
  actionHighRu?: string;
  actionHighEn?: string;
}

export interface VideoAnalysisProfile {
  id: string;
  aliases?: string[];
  titleRu: string;
  titleEn: string;
  anchor: RepAnchorPoint;
  cameraViews?: string[];
  phaseMode?: string;
  illustrativeThresholds?: boolean;
  noteRu?: string;
  noteEn?: string;
  rules: VideoAnalysisRule[];
}

interface RawProfilesFile {
  schemaVersion: number;
  note: string;
  profiles: Record<string, VideoAnalysisProfile>;
}

const raw = rawProfiles as unknown as RawProfilesFile;

/** Справочная заметка файла профилей (RU, как в JSON). */
export const VIDEO_ANALYSIS_PROFILES_NOTE = raw.note ?? '';

/** Локальные профили видеоанализа (ключ — id профиля; меняются в JSON без перекомпиляции). */
export const VIDEO_ANALYSIS_PROFILES: Readonly<Record<string, Readonly<VideoAnalysisProfile>>> = Object.freeze(
  raw.profiles ?? {},
);

const DEFAULT_ANCHOR: RepAnchorPoint = Object.freeze({
  primary: 'unknown',
  reference: 'unknown',
  labelRu: 'не определены',
  labelEn: 'not identified',
});

const GENERIC_TITLE_RU = 'Без профиля повторов';
const GENERIC_TITLE_EN = 'No rep profile';

const GENERIC_NOTE_RU =
  'Профиль повторов для упражнения не задан — показаны только фазы и тайминги без чек-листа; пороги не выдумываются.';
const GENERIC_NOTE_EN =
  'No rep profile is set for this exercise — only phases and timings are shown without a checklist; thresholds are not invented.';

const NO_RULES_NOTE_RU =
  'В профиле упражнения нет правил чек-листа — показаны только фазы и тайминги; пороги не выдумываются.';
const NO_RULES_NOTE_EN =
  'The exercise profile has no checklist rules — only phases and timings are shown; thresholds are not invented.';

const ILLUSTRATIVE_NOTE_RU =
  'Пороги иллюстративные (референс-профиль): скрининговые эвристики, не норматив и не медицинская рекомендация.';
const ILLUSTRATIVE_NOTE_EN =
  'Thresholds are illustrative (reference profile): screening heuristics, not a standard and not medical advice.';

const PROFILE_NOTE_RU = 'Правила и пороги взяты из локального профиля упражнения.';
const PROFILE_NOTE_EN = 'Rules and thresholds come from the local exercise profile.';

type MetricKind = 'deg' | 'cm' | 'ms' | 'mps';

const METRIC_KIND: Record<RepMetric, MetricKind> = {
  elbowBottomDeg: 'deg',
  elbowTopDeg: 'deg',
  handleTravelCm: 'cm',
  torsoDeviationDeg: 'deg',
  hipsDisplacementCm: 'cm',
  pullTimeMs: 'ms',
  squeezeMs: 'ms',
  loweringMs: 'ms',
  pauseMs: 'ms',
  pauseVelocityMps: 'mps',
};

/** Минимальный структурный вход VBT (совместим с `VbtSummary`, без импорта vbt.ts). */
export interface RepVbtRepLike {
  repIndex?: number;
  startMs: number;
  bottomMs: number;
  endMs: number;
  eccentricMs?: number;
  pauseBottomMs?: number;
  concentricMs?: number;
  mcvMps?: number;
  pcvMps?: number;
  mpvMps?: number;
  romCm?: number;
}

export interface RepVbtSummaryLike {
  reps: ReadonlyArray<RepVbtRepLike>;
}

/** Минимальный структурный кадр телеметрии (совместим с `CvTelemetryFrame`, без циклического импорта). */
export interface RepAnalysisFrameLike {
  tMs: number;
  angles?: { readonly [joint: string]: number | null | undefined } | null;
  trunkFromVerticalDeg?: number | null;
  hipXCm?: number | null;
  hipYCm?: number | null;
  barXCm?: number | null;
  /** V-04: вертикальная скорость грифа на кадре (м/с, `CvTelemetryFrame.barVyMps`) — скорость на паузе. */
  barVyMps?: number | null;
}

export interface IdentifyVideoInput {
  exerciseSlug?: string | null;
  planeView?: string | null;
  cameraAzimuthDeg?: number | null;
}

export interface AnalyzeRepsInput {
  vbt: RepVbtSummaryLike;
  frames?: ReadonlyArray<RepAnalysisFrameLike> | null;
  profileId?: string | null;
  exerciseSlug?: string | null;
  planeView?: string | null;
  cameraAzimuthDeg?: number | null;
}

export interface RepAtTime {
  repIndex: number;
  rep: RepAnalysis;
  phase: RepPhaseName;
}

// ── Числовые/строковые помощники ────────────────────────────────────────────

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function safeMs(v: unknown): number {
  const n = finiteOrNull(v);
  if (n == null) return 0;
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, n));
}

/**
 * Округление до `digits` знаков. Нечисловой вход или переполнение при масштабировании
 * (огромное конечное значение) → `null`: в JSON-выхлопе не бывает `Infinity`/`NaN`.
 */
function roundTo(v: number, digits: number): number | null {
  if (!Number.isFinite(v)) return null;
  const k = 10 ** digits;
  const scaled = v * k;
  if (!Number.isFinite(scaled)) return null;
  return Math.round(scaled) / k;
}

function roundNonNegative(v: unknown, digits: number): number {
  const n = finiteOrNull(v);
  if (n == null) return 0;
  return roundTo(Math.max(0, n), digits) ?? 0;
}

function normalizeSlug(v: string | null | undefined): string {
  return String(v ?? '')
    .trim()
    .toLowerCase();
}

function fmtNumber(value: number, maxDigits: number, locale: 'ru' | 'en'): string {
  if (!Number.isFinite(value)) return locale === 'ru' ? 'нет данных' : 'no data';
  let s = value.toFixed(maxDigits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return locale === 'ru' ? s.replace('.', ',') : s;
}

function isRepMetric(metric: string): metric is RepMetric {
  return Object.prototype.hasOwnProperty.call(METRIC_KIND, metric);
}

function metricUnitSuffix(kind: MetricKind, locale: 'ru' | 'en'): string {
  if (kind === 'deg') return '°';
  if (kind === 'cm') return locale === 'ru' ? ' см' : ' cm';
  if (kind === 'mps') return locale === 'ru' ? ' м/с' : ' m/s';
  return locale === 'ru' ? ' с' : ' s';
}

function metricScaled(metric: RepMetric, v: number): number {
  return METRIC_KIND[metric] === 'ms' ? v / 1000 : v;
}

function metricDigits(metric: RepMetric): number {
  if (METRIC_KIND[metric] === 'ms') return 2;
  if (METRIC_KIND[metric] === 'mps') return 3;
  return 1;
}

function formatMetricValue(metric: RepMetric, v: number, locale: 'ru' | 'en'): string {
  const kind = METRIC_KIND[metric];
  const num = fmtNumber(metricScaled(metric, v), metricDigits(metric), locale);
  return `${num}${metricUnitSuffix(kind, locale)}`;
}

// ── Профили и IDENTIFY ───────────────────────────────────────────────────────

/**
 * Профиль по id/алиасу (без учёта регистра и пробелов); отсутствует → `null`.
 * Только собственные ключи словаря: `constructor`/`__proto__`/`toString` не считаются профилями.
 */
export function getVideoAnalysisProfile(id: string | null | undefined): Readonly<VideoAnalysisProfile> | null {
  const key = normalizeSlug(id);
  if (!key) return null;
  const direct = Object.prototype.hasOwnProperty.call(VIDEO_ANALYSIS_PROFILES, key)
    ? VIDEO_ANALYSIS_PROFILES[key]
    : undefined;
  if (direct) return direct;
  for (const profile of Object.values(VIDEO_ANALYSIS_PROFILES)) {
    if (normalizeSlug(profile.id) === key) return profile;
    const aliases = Array.isArray(profile.aliases) ? profile.aliases : [];
    if (aliases.some((a) => normalizeSlug(a) === key)) return profile;
  }
  return null;
}

/**
 * Ракурс камеры по плоскости кадра: SAGITTAL → side_view, FRONTAL → front_view.
 * DIAGONAL/SIDE_FRONT/неизвестная плоскость → `unknown` (честно: диагональ не равна чистой
 * боковой проекции, а фронт/спина по одной плоскости неразличимы; back_view профиль может
 * задать явно в `cameraViews`). Если `planeView` не передан — приближённо по азимуту:
 * ≤ 25° → side_view, ≥ 65° → front_view, иначе unknown (те же пороги, что в cv-pipeline.ts).
 */
export function cameraAngleFromPlaneView(
  planeView?: string | null,
  cameraAzimuthDeg?: number | null,
): VideoCameraAngle {
  const pv = String(planeView ?? '')
    .trim()
    .toUpperCase();
  if (pv === 'SAGITTAL') return 'side_view';
  if (pv === 'FRONTAL') return 'front_view';
  if (pv) return 'unknown';
  const az = finiteOrNull(cameraAzimuthDeg);
  if (az != null) {
    const abs = Math.abs(az);
    if (abs <= 25) return 'side_view';
    if (abs >= 65) return 'front_view';
  }
  return 'unknown';
}

/** IDENTIFY-этап: exercise_id, camera_angle, anchor_point (якорь — из профиля, если он есть). */
export function identifyVideoContext(input: IdentifyVideoInput = {}): VideoIdentification {
  const exerciseSlug = String(input.exerciseSlug ?? '').trim();
  const profile = getVideoAnalysisProfile(input.exerciseSlug);
  const anchor = profile ? profile.anchor : DEFAULT_ANCHOR;
  return {
    exerciseId: exerciseSlug || 'unknown',
    cameraAngle: cameraAngleFromPlaneView(input.planeView, input.cameraAzimuthDeg),
    anchorPoint: {
      primary: anchor.primary,
      reference: anchor.reference,
      labelRu: anchor.labelRu,
      labelEn: anchor.labelEn,
    },
  };
}

// ── Правила чек-листа ────────────────────────────────────────────────────────

function ruleWeight(rule: VideoAnalysisRule): number {
  const w = finiteOrNull(rule.weight);
  return w != null && w > 0 ? w : 1;
}

function ruleBounds(
  rule: VideoAnalysisRule,
): { kind: 'min'; value: number } | { kind: 'max'; value: number } | { kind: 'range'; lo: number; hi: number } | null {
  if (rule.op === '>=') {
    const v = finiteOrNull(rule.value);
    return v != null ? { kind: 'min', value: v } : null;
  }
  if (rule.op === '<=') {
    const v = finiteOrNull(rule.value);
    return v != null ? { kind: 'max', value: v } : null;
  }
  if (rule.op === 'between') {
    const a = finiteOrNull(rule.min);
    const b = finiteOrNull(rule.max);
    if (a == null || b == null) return null;
    return { kind: 'range', lo: Math.min(a, b), hi: Math.max(a, b) };
  }
  return null;
}

function formatRuleTarget(rule: VideoAnalysisRule): { ru: string; en: string } | null {
  if (!isRepMetric(String(rule.metric))) return null;
  const metric = rule.metric as RepMetric;
  const kind = METRIC_KIND[metric];
  const digits = metricDigits(metric);
  const bounds = ruleBounds(rule);
  if (!bounds) return null;
  const num = (v: number, locale: 'ru' | 'en') =>
    fmtNumber(metricScaled(metric, v), digits, locale) + metricUnitSuffix(kind, locale);
  if (bounds.kind === 'min') return { ru: `≥ ${num(bounds.value, 'ru')}`, en: `≥ ${num(bounds.value, 'en')}` };
  if (bounds.kind === 'max') return { ru: `≤ ${num(bounds.value, 'ru')}`, en: `≤ ${num(bounds.value, 'en')}` };
  return {
    ru: `${fmtNumber(metricScaled(metric, bounds.lo), digits, 'ru')}–${num(bounds.hi, 'ru')}`,
    en: `${fmtNumber(metricScaled(metric, bounds.lo), digits, 'en')} to ${num(bounds.hi, 'en')}`,
  };
}

function evaluateRuleValue(rule: VideoAnalysisRule, value: number): boolean {
  const bounds = ruleBounds(rule);
  if (!bounds) return false;
  if (bounds.kind === 'min') return value >= bounds.value;
  if (bounds.kind === 'max') return value <= bounds.value;
  return value >= bounds.lo && value <= bounds.hi;
}

function pickRuleAction(rule: VideoAnalysisRule, value: number): { ru: string; en: string } {
  const base = {
    ru: rule.actionRu || rule.id,
    en: rule.actionEn || rule.id,
  };
  const bounds = ruleBounds(rule);
  if (bounds && bounds.kind === 'range') {
    if (value < bounds.lo) {
      return { ru: rule.actionLowRu || base.ru, en: rule.actionLowEn || base.en };
    }
    if (value > bounds.hi) {
      return { ru: rule.actionHighRu || base.ru, en: rule.actionHighEn || base.en };
    }
  }
  return base;
}

function formatCueFact(metric: RepMetric, v: number, locale: 'ru' | 'en'): string {
  const ru = locale === 'ru';
  if (metric === 'elbowBottomDeg' || metric === 'elbowTopDeg') {
    return `${ru ? 'локоть' : 'elbow'} ${formatMetricValue(metric, v, locale)}`;
  }
  if (metric === 'torsoDeviationDeg') return `${ru ? 'корпус' : 'torso'} ${formatMetricValue(metric, v, locale)}`;
  if (metric === 'hipsDisplacementCm') return `${ru ? 'таз' : 'hips'} ${formatMetricValue(metric, v, locale)}`;
  if (metric === 'handleTravelCm') return `${ru ? 'рукоять' : 'handle'} ${formatMetricValue(metric, v, locale)}`;
  if (metric === 'pauseVelocityMps') {
    return ru
      ? `скорость грифа ${formatMetricValue(metric, v, locale)}`
      : `bar speed ${formatMetricValue(metric, v, locale)}`;
  }
  const sec = fmtNumber(v / 1000, 2, locale);
  if (metric === 'loweringMs') return `${sec}${ru ? ' с вниз' : ' s down'}`;
  if (metric === 'pullTimeMs') return `${sec}${ru ? ' с вверх' : ' s up'}`;
  if (metric === 'pauseMs') return ru ? `${sec} с пауза` : `${sec} s pause`;
  if (metric === 'squeezeMs') return ru ? `${sec} с` : `${sec} s hold`;
  return formatMetricValue(metric, v, locale);
}

function buildFailCue(
  rule: VideoAnalysisRule,
  metric: RepMetric,
  value: number,
  target: { ru: string; en: string },
): { ru: string; en: string } {
  const action = pickRuleAction(rule, value);
  return {
    ru: `${action.ru}: ${formatCueFact(metric, value, 'ru')}, цель — ${target.ru}`,
    en: `${action.en}: ${formatCueFact(metric, value, 'en')}, aim for ${target.en}`,
  };
}

interface RepCheckEvaluation {
  checks: RepCheckResult[];
  /** Cue только для fail-правил (ключ — ruleId). */
  cues: Map<string, { ru: string; en: string }>;
  firstCue: { ru: string; en: string } | null;
}

function timingValue(timings: RepTimings, metric: RepMetric): number | null {
  switch (metric) {
    case 'elbowBottomDeg':
      return finiteOrNull(timings.elbowBottomDeg);
    case 'elbowTopDeg':
      return finiteOrNull(timings.elbowTopDeg);
    case 'handleTravelCm':
      return finiteOrNull(timings.handleTravelCm);
    case 'torsoDeviationDeg':
      return finiteOrNull(timings.torsoDeviationDeg);
    case 'hipsDisplacementCm':
      return finiteOrNull(timings.hipsDisplacementCm);
    case 'pullTimeMs':
      return finiteOrNull(timings.pullMs);
    case 'squeezeMs':
      return finiteOrNull(timings.squeezeMs);
    case 'loweringMs':
      return finiteOrNull(timings.loweringMs);
    case 'pauseMs':
      return finiteOrNull(timings.pauseMs);
    case 'pauseVelocityMps':
      return finiteOrNull(timings.pauseVelocityMps);
    default:
      return null;
  }
}

function evaluateRepChecks(
  profile: Readonly<VideoAnalysisProfile> | null,
  timings: RepTimings,
  opts?: { squeezeMeasurable?: boolean },
): RepCheckEvaluation {
  const checks: RepCheckResult[] = [];
  const cues = new Map<string, { ru: string; en: string }>();
  let firstCue: { ru: string; en: string } | null = null;
  const rules = profile && Array.isArray(profile.rules) ? profile.rules : [];
  for (const rule of rules) {
    if (!rule || typeof rule.id !== 'string' || !rule.id) continue;
    const labelRu = rule.labelRu ?? rule.id;
    const labelEn = rule.labelEn ?? rule.id;
    const metricOk = isRepMetric(String(rule.metric));
    const target = metricOk ? formatRuleTarget(rule) : null;
    if (!metricOk || !target) {
      checks.push({
        ruleId: rule.id,
        labelRu,
        labelEn,
        status: 'na',
        actualTextRu: 'нет данных',
        actualTextEn: 'no data',
        targetTextRu: target ? target.ru : '—',
        targetTextEn: target ? target.en : '—',
      });
      continue;
    }
    const metric = rule.metric as RepMetric;
    // У последнего повтора нет границы «следующий повтор» — удержание вверху не измерено (честно `na`,
    // не штрафуем); у остальных повторов 0 мс означает реальное отсутствие фиксации.
    const measurable = !(metric === 'squeezeMs' && opts?.squeezeMeasurable === false);
    const value = measurable ? timingValue(timings, metric) : null;
    if (value == null) {
      checks.push({
        ruleId: rule.id,
        labelRu,
        labelEn,
        status: 'na',
        actualTextRu: 'нет данных',
        actualTextEn: 'no data',
        targetTextRu: target.ru,
        targetTextEn: target.en,
      });
      continue;
    }
    const passed = evaluateRuleValue(rule, value);
    const actualTextRu = formatMetricValue(metric, value, 'ru');
    const actualTextEn = formatMetricValue(metric, value, 'en');
    if (passed) {
      checks.push({
        ruleId: rule.id,
        labelRu,
        labelEn,
        status: 'pass',
        actualTextRu,
        actualTextEn,
        targetTextRu: target.ru,
        targetTextEn: target.en,
      });
      continue;
    }
    const action = pickRuleAction(rule, value);
    const cue = buildFailCue(rule, metric, value, target);
    cues.set(rule.id, cue);
    if (!firstCue) firstCue = cue;
    checks.push({
      ruleId: rule.id,
      labelRu,
      labelEn,
      status: 'fail',
      actualTextRu,
      actualTextEn,
      targetTextRu: target.ru,
      targetTextEn: target.en,
      actionRu: action.ru,
      actionEn: action.en,
    });
  }
  return { checks, cues, firstCue };
}

function scoreFromChecks(checks: RepCheckResult[], rulesById: Map<string, VideoAnalysisRule>): number | null {
  let passedWeight = 0;
  let totalWeight = 0;
  for (const check of checks) {
    if (check.status === 'na') continue;
    const rule = rulesById.get(check.ruleId);
    const weight = rule ? ruleWeight(rule) : 1;
    totalWeight += weight;
    if (check.status === 'pass') passedWeight += weight;
  }
  if (!(totalWeight > 0)) return null;
  return Math.round((100 * passedWeight) / totalWeight);
}

function statusFromScore(score: number | null): RepScoreStatus {
  if (score == null) return 'na';
  if (score === 100) return 'green';
  if (score >= 50) return 'yellow';
  return 'red';
}

// ── Метрики повтора из VBT и кадров телеметрии ──────────────────────────────

function sortedFrames(frames: ReadonlyArray<RepAnalysisFrameLike> | null | undefined): RepAnalysisFrameLike[] {
  if (!Array.isArray(frames)) return [];
  return frames
    .filter((f) => !!f && finiteOrNull(f.tMs) != null)
    .slice()
    .sort((a, b) => a.tMs - b.tMs);
}

function nearestFrame(frames: ReadonlyArray<RepAnalysisFrameLike>, tMs: number): RepAnalysisFrameLike | null {
  if (!frames.length) return null;
  let best = frames[0];
  let bestD = Math.abs(best.tMs - tMs);
  for (let i = 1; i < frames.length; i += 1) {
    const d = Math.abs(frames[i].tMs - tMs);
    if (d < bestD) {
      best = frames[i];
      bestD = d;
    }
  }
  return best;
}

/**
 * Угол локтя из кадра: только анатомически допустимый диапазон (0, 180]°. `0` у `kinematics.angleAt` —
 * вырожденный треугольник (совпавшие точки/окклюзия), это не данные → `null` (не ложный pass «≤ 85°»).
 */
function elbowOfFrame(frame: RepAnalysisFrameLike | null | undefined): number | null {
  if (!frame || !frame.angles || typeof frame.angles !== 'object') return null;
  const v = finiteOrNull(frame.angles.ELBOW);
  return v != null && v > 0 && v <= 180 ? v : null;
}

function framesInRange(
  frames: ReadonlyArray<RepAnalysisFrameLike>,
  fromMs: number,
  toMs: number,
): RepAnalysisFrameLike[] {
  const out: RepAnalysisFrameLike[] = [];
  for (const f of frames) {
    if (f.tMs >= fromMs && f.tMs <= toMs) out.push(f);
  }
  return out;
}

/**
 * Угол локтя в нижней точке: максимум (растяжение) в окне паузы `[bottomMs − stretchMs, bottomMs]`;
 * если в окне нет кадров с ELBOW — ближайший к bottomMs кадр повтора.
 */
function computeElbowBottomDeg(
  frames: ReadonlyArray<RepAnalysisFrameLike>,
  repFrames: ReadonlyArray<RepAnalysisFrameLike>,
  bottomMs: number,
  stretchMs: number,
): number | null {
  const window = framesInRange(frames, bottomMs - stretchMs, bottomMs);
  const vals = window.map(elbowOfFrame).filter((v): v is number => v != null);
  if (vals.length) return roundTo(Math.max(...vals), 1);
  const fallback = nearestFrame(repFrames.length ? repFrames : frames, bottomMs);
  const v = elbowOfFrame(fallback);
  return v != null ? roundTo(v, 1) : null;
}

/**
 * Угол локтя в верхней точке: минимум (сгибание) в окне удержания `[endMs, endMs + squeezeMs]`
 * (кадры следующего повтора не включаются); fallback — ближайший к endMs кадр повтора.
 */
function computeElbowTopDeg(
  frames: ReadonlyArray<RepAnalysisFrameLike>,
  repFrames: ReadonlyArray<RepAnalysisFrameLike>,
  endMs: number,
  squeezeMs: number,
  nextStartMs: number | null,
): number | null {
  const topEnd = endMs + Math.max(0, squeezeMs);
  const window = frames.filter(
    (f) => f.tMs >= endMs && f.tMs <= topEnd && (nextStartMs == null || f.tMs < nextStartMs),
  );
  const vals = window.map(elbowOfFrame).filter((v): v is number => v != null);
  if (vals.length) return roundTo(Math.min(...vals), 1);
  const fallback = nearestFrame(repFrames.length ? repFrames : frames, endMs);
  const v = elbowOfFrame(fallback);
  return v != null ? roundTo(v, 1) : null;
}

/** Максимальное отклонение угла корпуса от значения на старте повтора (градусы). */
function computeTorsoDeviationDeg(repFrames: ReadonlyArray<RepAnalysisFrameLike>): number | null {
  const trunks = repFrames.map((f) => finiteOrNull(f.trunkFromVerticalDeg)).filter((v): v is number => v != null);
  if (!trunks.length) return null;
  const baseline = trunks[0];
  let maxDev = 0;
  for (const v of trunks) maxDev = Math.max(maxDev, Math.abs(v - baseline));
  return roundTo(maxDev, 1);
}

/**
 * V-04: максимальная по модулю вертикальная скорость грифа (|barVyMps|, м/с) на паузе внизу
 * `[bottomMs − stretchMs, bottomMs]`. Правило профиля жима `max_pause_velocity_mps 0.02`
 * (docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md, pl_profile) — гриф должен быть неподвижен на паузе.
 * Нет кадров с `barVyMps` → `null` (правило `na`, не штрафует).
 */
function computePauseVelocityMps(
  frames: ReadonlyArray<RepAnalysisFrameLike>,
  fromMs: number,
  toMs: number,
): number | null {
  const window = framesInRange(frames, fromMs, toMs);
  let maxAbs = -Infinity;
  for (const f of window) {
    const v = finiteOrNull(f.barVyMps);
    if (v != null) maxAbs = Math.max(maxAbs, Math.abs(v));
  }
  return maxAbs >= 0 ? (roundTo(maxAbs, 3) ?? null) : null;
}

/**
 * V-04: строка темпа повтора из 4 фаз — `lower-stretch-pull-squeeze` в секундах с одним знаком
 * (`1.6-0.3-0.8-0.4`). Детерминированно, без локали; отсутствующая фаза = `0.0`.
 */
export function formatRepTempoLabel(phases: ReadonlyArray<Pick<RepPhaseSpan, 'phase' | 'durationMs'>>): string {
  const sec = (phase: RepPhaseName): string => {
    const span = phases.find((p) => p.phase === phase);
    const ms = span && Number.isFinite(span.durationMs) ? Math.max(0, span.durationMs) : 0;
    return (ms / 1000).toFixed(1);
  };
  return `${sec('lower')}-${sec('stretch')}-${sec('pull')}-${sec('squeeze')}`;
}

/** Максимальное евклидово смещение середины таза от старта повтора (см); без координат → null. */
function computeHipsDisplacementCm(repFrames: ReadonlyArray<RepAnalysisFrameLike>): number | null {
  const pts: Array<{ x: number; y: number }> = [];
  for (const f of repFrames) {
    const x = finiteOrNull(f.hipXCm);
    const y = finiteOrNull(f.hipYCm);
    if (x != null && y != null) pts.push({ x, y });
  }
  if (pts.length < 2) return null;
  const base = pts[0];
  let maxD = 0;
  for (const p of pts) {
    maxD = Math.max(maxD, Math.hypot(p.x - base.x, p.y - base.y));
  }
  return roundTo(maxD, 1);
}

function notesForProfile(profile: Readonly<VideoAnalysisProfile> | null): { ru: string; en: string } {
  if (!profile) return { ru: GENERIC_NOTE_RU, en: GENERIC_NOTE_EN };
  if (profile.noteRu && profile.noteEn) return { ru: profile.noteRu, en: profile.noteEn };
  if (!Array.isArray(profile.rules) || profile.rules.length === 0) {
    return { ru: NO_RULES_NOTE_RU, en: NO_RULES_NOTE_EN };
  }
  if (profile.illustrativeThresholds === true) {
    return { ru: ILLUSTRATIVE_NOTE_RU, en: ILLUSTRATIVE_NOTE_EN };
  }
  return { ru: PROFILE_NOTE_RU, en: PROFILE_NOTE_EN };
}

// ── Основной расчёт ──────────────────────────────────────────────────────────

/**
 * Анализ повторов: 4-фазная модель + тайминги + чек-лист профиля (если он задан) + cue + главная ошибка.
 *
 * Фазы повтора (хронологически: lower → stretch → pull → squeeze):
 *  - `lower`   = `[startMs, bottomMs]` (эксцентрика, длительность = loweringMs);
 *  - `stretch` = под-окно паузы внизу `[bottomMs − pauseBottomMs, bottomMs]` (пересекается с хвостом `lower`);
 *  - `pull`    = `[bottomMs, endMs]` (концентрика, длительность = pullMs);
 *  - `squeeze` = `[endMs, следующий startMs]` (удержание вверху; у последнего повтора — 0 мс).
 *
 * Если профиля нет (или `profileId` = 'generic'), возвращается `RepSetAnalysis` с `profileId: 'generic'`,
 * пустыми `checks`, `score: null`, `status: 'na'` — тайминги и фазы доступны всегда, пороги не выдумываются.
 */
export function analyzeReps(input: AnalyzeRepsInput): RepSetAnalysis {
  const profile = getVideoAnalysisProfile(input.profileId ?? input.exerciseSlug);
  const idSlug = input.exerciseSlug ?? input.profileId ?? null;
  const identification = identifyVideoContext({
    exerciseSlug: idSlug,
    planeView: input.planeView,
    cameraAzimuthDeg: input.cameraAzimuthDeg,
  });
  const notes = notesForProfile(profile);
  const rulesById = new Map<string, VideoAnalysisRule>();
  if (profile && Array.isArray(profile.rules)) {
    for (const r of profile.rules) {
      if (r && typeof r.id === 'string' && r.id && !rulesById.has(r.id)) rulesById.set(r.id, r);
    }
  }

  const repsIn: ReadonlyArray<RepVbtRepLike> = Array.isArray(input.vbt?.reps) ? input.vbt.reps : [];
  const frames = sortedFrames(input.frames);
  const firstPcv = finiteOrNull(repsIn[0]?.pcvMps);
  const firstPcvSafe = firstPcv != null && firstPcv > 0 ? firstPcv : null;

  const reps: RepAnalysis[] = [];
  const repMetricsForFatigue: Array<{
    peakMps: number;
    avgMps: number;
    romCm: number;
    maxTrunkDeg: number | null;
    barSpreadCm: number | null;
  }> = [];
  const failCounts = new Map<string, number>();
  const firstCueByRule = new Map<string, { ru: string; en: string }>();

  for (let i = 0; i < repsIn.length; i += 1) {
    const rawRep = repsIn[i];
    const startMs = safeMs(rawRep?.startMs);
    const bottomMs = Math.max(startMs, safeMs(rawRep?.bottomMs));
    const endMs = Math.max(bottomMs, safeMs(rawRep?.endMs));
    const pauseRaw = safeMs(rawRep?.pauseBottomMs);
    const stretchMs = Math.min(pauseRaw, Math.max(0, bottomMs - startMs));
    const nextStartRaw = repsIn[i + 1] != null ? safeMs(repsIn[i + 1]?.startMs) : null;
    const squeezeSpanMs = nextStartRaw != null ? Math.max(0, nextStartRaw - endMs) : 0;
    const loweringSpanMs = Math.max(0, bottomMs - startMs);
    const pullSpanMs = Math.max(0, endMs - bottomMs);
    const loweringMs = Math.round(loweringSpanMs);
    const pullMs = Math.round(pullSpanMs);
    const squeezeMs = Math.round(squeezeSpanMs);

    const phases: RepPhaseSpan[] = [
      { phase: 'lower', startMs, endMs: bottomMs, durationMs: loweringMs },
      { phase: 'stretch', startMs: bottomMs - stretchMs, endMs: bottomMs, durationMs: Math.round(stretchMs) },
      { phase: 'pull', startMs: bottomMs, endMs, durationMs: pullMs },
      { phase: 'squeeze', startMs: endMs, endMs: endMs + squeezeSpanMs, durationMs: squeezeMs },
    ];

    const repFrames = framesInRange(frames, startMs, endMs);
    const mcv = finiteOrNull(rawRep?.mcvMps);
    const pcv = finiteOrNull(rawRep?.pcvMps);
    const pcvSafe = pcv != null && pcv > 0 ? pcv : 0;
    const peakVsFirst =
      firstPcvSafe != null && Number.isFinite(pcvSafe) && pcvSafe > 0
        ? roundTo((pcvSafe / firstPcvSafe) * 100, 1)
        : null;

    const pauseMs = Math.round(stretchMs);
    const timings: RepTimings = {
      pullMs,
      squeezeMs,
      loweringMs,
      pauseMs,
      pauseVelocityMps: computePauseVelocityMps(frames, bottomMs - stretchMs, bottomMs),
      avgSpeedUpMps: roundNonNegative(mcv, 2),
      peakSpeedMps: roundNonNegative(pcv, 2),
      peakSpeedVsRep1Pct: peakVsFirst,
      handleTravelCm: roundNonNegative(rawRep?.romCm, 1),
      elbowBottomDeg: computeElbowBottomDeg(frames, repFrames, bottomMs, stretchMs),
      elbowTopDeg: computeElbowTopDeg(frames, repFrames, endMs, squeezeSpanMs, nextStartRaw),
      torsoDeviationDeg: computeTorsoDeviationDeg(repFrames),
      hipsDisplacementCm: computeHipsDisplacementCm(repFrames),
    };
    const tempoLabel = formatRepTempoLabel(phases);

    const evaluation = evaluateRepChecks(profile, timings, { squeezeMeasurable: nextStartRaw != null });
    const score = scoreFromChecks(evaluation.checks, rulesById);
    for (const check of evaluation.checks) {
      if (check.status !== 'fail') continue;
      failCounts.set(check.ruleId, (failCounts.get(check.ruleId) ?? 0) + 1);
      const cue = evaluation.cues.get(check.ruleId);
      if (cue && !firstCueByRule.has(check.ruleId)) firstCueByRule.set(check.ruleId, cue);
    }

    const rep: RepAnalysis = {
      repIndex: i,
      startMs,
      bottomMs,
      endMs,
      phases,
      tempoLabel,
      timings,
      checks: evaluation.checks,
      score,
      status: statusFromScore(score),
      ...(evaluation.firstCue ? { cueRu: evaluation.firstCue.ru, cueEn: evaluation.firstCue.en } : {}),
    };
    reps.push(rep);
    const trunkVals = repFrames.map((f) => finiteOrNull(f.trunkFromVerticalDeg)).filter((v): v is number => v != null);
    const barXs = repFrames.map((f) => finiteOrNull(f.barXCm)).filter((v): v is number => v != null);
    const maxTrunkRaw = trunkVals.length ? Math.max(...trunkVals.map((v) => Math.abs(v))) : null;
    const barSpreadRaw = barXs.length >= 2 ? Math.max(...barXs) - Math.min(...barXs) : null;
    repMetricsForFatigue.push({
      peakMps: timings.peakSpeedMps,
      avgMps: timings.avgSpeedUpMps,
      romCm: timings.handleTravelCm,
      maxTrunkDeg: maxTrunkRaw != null ? roundTo(maxTrunkRaw, 1) : null,
      barSpreadCm: barSpreadRaw != null ? roundTo(barSpreadRaw, 1) : null,
    });
  }

  // Дрейф утомления по повторам (относительно 1-го повтора подхода).
  const baseFatigue = repMetricsForFatigue[0] ?? null;
  const fatigueDrift: RepFatigueDriftPoint[] = repMetricsForFatigue.map((m, idx) => {
    const basePeak = baseFatigue && baseFatigue.peakMps > 0 ? baseFatigue.peakMps : 0;
    const baseAvg = baseFatigue && baseFatigue.avgMps > 0 ? baseFatigue.avgMps : 0;
    const velocityLossPct =
      idx === 0 || basePeak <= 0 || m.peakMps <= 0
        ? 0
        : (roundTo(Math.max(0, ((basePeak - m.peakMps) / basePeak) * 100), 1) ?? 0);
    const avgVelocityLossPct =
      idx === 0 || baseAvg <= 0 || m.avgMps <= 0
        ? 0
        : (roundTo(Math.max(0, ((baseAvg - m.avgMps) / baseAvg) * 100), 1) ?? 0);
    const depthDriftCm = idx === 0 || !baseFatigue ? 0 : (roundTo(m.romCm - baseFatigue.romCm, 1) ?? 0);
    const torsoLeanDriftDeg =
      m.maxTrunkDeg != null && baseFatigue?.maxTrunkDeg != null
        ? roundTo(m.maxTrunkDeg - baseFatigue.maxTrunkDeg, 1)
        : null;
    const barDriftDeltaCm =
      m.barSpreadCm != null && baseFatigue?.barSpreadCm != null
        ? roundTo(m.barSpreadCm - baseFatigue.barSpreadCm, 1)
        : null;
    const level: RepFatigueDriftPoint['level'] =
      velocityLossPct >= 20 || (torsoLeanDriftDeg != null && torsoLeanDriftDeg >= 6) || depthDriftCm <= -4
        ? 'high'
        : velocityLossPct >= 10 || (torsoLeanDriftDeg != null && torsoLeanDriftDeg >= 3) || depthDriftCm <= -2
          ? 'moderate'
          : 'fresh';
    return {
      repIndex: idx,
      velocityLossPct,
      avgVelocityLossPct,
      vlByMcvPct: avgVelocityLossPct,
      vlByPeakPct: velocityLossPct,
      depthDriftCm,
      torsoLeanDriftDeg,
      barDriftDeltaCm,
      level,
    };
  });

  let maxVelLoss = 0;
  let maxAvgVelLoss = 0;
  let maxDepthDrop = 0;
  let maxTorsoDrift: number | null = null;
  let maxBarDriftDelta: number | null = null;
  for (const pt of fatigueDrift) {
    if (pt.velocityLossPct > maxVelLoss) maxVelLoss = pt.velocityLossPct;
    if (pt.avgVelocityLossPct > maxAvgVelLoss) maxAvgVelLoss = pt.avgVelocityLossPct;
    if (pt.depthDriftCm < maxDepthDrop) maxDepthDrop = pt.depthDriftCm;
    if (pt.torsoLeanDriftDeg != null) {
      maxTorsoDrift =
        maxTorsoDrift == null || pt.torsoLeanDriftDeg > maxTorsoDrift ? pt.torsoLeanDriftDeg : maxTorsoDrift;
    }
    if (pt.barDriftDeltaCm != null) {
      maxBarDriftDelta =
        maxBarDriftDelta == null || pt.barDriftDeltaCm > maxBarDriftDelta ? pt.barDriftDeltaCm : maxBarDriftDelta;
    }
  }
  const degrading =
    reps.length >= 2 &&
    (maxVelLoss >= 15 ||
      maxAvgVelLoss >= 15 ||
      maxDepthDrop <= -3 ||
      (maxTorsoDrift != null && maxTorsoDrift >= 5) ||
      (maxBarDriftDelta != null && maxBarDriftDelta >= 3));
  // V-04: set-level Velocity Loss первого→последнего повтора раздельно по MCV (primary) и по пику.
  const lastRepMetrics = repMetricsForFatigue[repMetricsForFatigue.length - 1];
  const baseMcv = baseFatigue?.avgMps ?? 0;
  const basePeak = baseFatigue?.peakMps ?? 0;
  const vlByMcvPct =
    reps.length > 1 && baseMcv > 0 && lastRepMetrics && lastRepMetrics.avgMps > 0
      ? (roundTo(Math.max(0, ((baseMcv - lastRepMetrics.avgMps) / baseMcv) * 100), 1) ?? 0)
      : 0;
  const vlByPeakPct =
    reps.length > 1 && basePeak > 0 && lastRepMetrics && lastRepMetrics.peakMps > 0
      ? (roundTo(Math.max(0, ((basePeak - lastRepMetrics.peakMps) / basePeak) * 100), 1) ?? 0)
      : 0;
  const fatigueSummary: RepFatigueSummary = {
    repCount: reps.length,
    maxVelocityLossPct: roundNonNegative(maxVelLoss, 1),
    maxAvgVelocityLossPct: roundNonNegative(maxAvgVelLoss, 1),
    vlByMcvPct,
    vlByPeakPct,
    maxDepthDropCm: roundTo(maxDepthDrop, 1) ?? 0,
    maxTorsoLeanDriftDeg: maxTorsoDrift,
    maxBarDriftDeltaCm: maxBarDriftDelta,
    degrading,
    noteRu:
      reps.length < 2
        ? 'Нужно ≥2 повтора для оценки дрейфа утомления.'
        : degrading
          ? `Утомление по подходу: потеря пик. скорости ${roundNonNegative(maxVelLoss, 1)}%${maxTorsoDrift != null && maxTorsoDrift > 0 ? `, наклон корпуса +${maxTorsoDrift}°` : ''}${maxDepthDrop < 0 ? `, глубина ${maxDepthDrop} см` : ''}.`
          : `Стабильная техника по подходу: потеря пик. скорости ${roundNonNegative(maxVelLoss, 1)}%.`,
    noteEn:
      reps.length < 2
        ? 'At least 2 reps are required to evaluate fatigue drift.'
        : degrading
          ? `Set fatigue drift: peak speed loss ${roundNonNegative(maxVelLoss, 1)}%${maxTorsoDrift != null && maxTorsoDrift > 0 ? `, torso lean +${maxTorsoDrift}°` : ''}${maxDepthDrop < 0 ? `, ROM ${maxDepthDrop} cm` : ''}.`
          : `Consistent set pacing: peak speed loss ${roundNonNegative(maxVelLoss, 1)}%.`,
  };

  const scored = reps.map((r) => r.score).filter((s): s is number => s != null && Number.isFinite(s));
  const averageScore = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;

  // Главная повторяющаяся ошибка: максимум fail-повторов; tie → больший вес → порядок правил профиля.
  let mainError: RepMainError | null = null;
  let bestId: string | null = null;
  let bestCount = 0;
  let bestWeight = 0;
  const ruleOrder: string[] = [];
  if (profile && Array.isArray(profile.rules)) {
    for (const r of profile.rules) {
      if (r && typeof r.id === 'string' && r.id && !ruleOrder.includes(r.id)) ruleOrder.push(r.id);
    }
  }
  for (const id of ruleOrder) {
    const count = failCounts.get(id) ?? 0;
    if (count <= 0) continue;
    const rule = rulesById.get(id);
    const weight = rule ? ruleWeight(rule) : 1;
    if (count > bestCount || (count === bestCount && weight > bestWeight)) {
      bestId = id;
      bestCount = count;
      bestWeight = weight;
    }
  }
  if (bestId) {
    const rule = rulesById.get(bestId);
    const cue = firstCueByRule.get(bestId);
    if (rule && cue) {
      mainError = {
        ruleId: bestId,
        count: bestCount,
        labelRu: rule.labelRu ?? bestId,
        labelEn: rule.labelEn ?? bestId,
        cueRu: cue.ru,
        cueEn: cue.en,
      };
    }
  }

  const anchor = profile ? profile.anchor : DEFAULT_ANCHOR;
  return {
    profileId: profile ? profile.id : 'generic',
    titleRu: profile ? profile.titleRu : GENERIC_TITLE_RU,
    titleEn: profile ? profile.titleEn : GENERIC_TITLE_EN,
    anchorPoint: {
      primary: anchor.primary,
      reference: anchor.reference,
      labelRu: anchor.labelRu,
      labelEn: anchor.labelEn,
    },
    cameraAngle: identification.cameraAngle,
    reps,
    averageScore,
    mainError,
    mainRecurringError: mainError,
    fatigueDrift,
    fatigueSummary,
    overallStatus: statusFromScore(averageScore),
    illustrativeThresholds: profile ? profile.illustrativeThresholds === true : false,
    noteRu: notes.ru,
    noteEn: notes.en,
  };
}

/**
 * Активный повтор и фаза для кадра с временем `tMs` (для HUD-индикатора фазы повтора).
 * Интервал повтора — `[startMs, nextStartMs)` (последний — `[startMs, endMs + squeezeMs]`).
 * Вне повторов возвращает `null` (не выдумывает фазу).
 */
export function locateRepAtTime(analysis: RepSetAnalysis | null | undefined, tMs: number): RepAtTime | null {
  if (!analysis || !Array.isArray(analysis.reps) || !Number.isFinite(tMs)) return null;
  for (let i = 0; i < analysis.reps.length; i += 1) {
    const rep = analysis.reps[i];
    const lower = rep.phases.find((p) => p.phase === 'lower');
    const stretch = rep.phases.find((p) => p.phase === 'stretch');
    const pull = rep.phases.find((p) => p.phase === 'pull');
    const squeeze = rep.phases.find((p) => p.phase === 'squeeze');
    const startMs = lower ? lower.startMs : rep.startMs;
    const bottomMs = lower ? lower.endMs : rep.bottomMs;
    const endMs = pull ? pull.endMs : rep.endMs;
    const stretchStart = stretch ? stretch.startMs : bottomMs;
    const stretchDur = stretch ? stretch.durationMs : 0;
    const squeezeEnd = squeeze ? squeeze.endMs : endMs;
    const next = analysis.reps[i + 1];
    const nextStart = next ? (next.phases.find((p) => p.phase === 'lower')?.startMs ?? next.startMs) : null;
    const inRep = nextStart != null ? tMs >= startMs && tMs < nextStart : tMs >= startMs && tMs <= squeezeEnd;
    if (!inRep) continue;
    let phase: RepPhaseName;
    if (tMs < stretchStart) phase = 'lower';
    else if (stretchDur > 0 && tMs <= bottomMs) phase = 'stretch';
    else if (tMs <= endMs) phase = 'pull';
    else phase = 'squeeze';
    return { repIndex: rep.repIndex, rep, phase };
  }
  return null;
}
