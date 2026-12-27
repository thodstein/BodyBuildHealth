/**
 * clip-edit.ts — параметрический редактор 3D-роликов биомеханики (Motion Clip Editor).
 *
 * Превращает базовую спецификацию движения полного тела (`FullBodyMotionSpec`) в редактируемый
 * клип: пользователь меняет высоту тумбы (зашагивание), углы суставов (локоть, плечо, туловище,
 * ТБС, колено, голеностоп), темп/паузу на пике и траекторию таза — и получает готовый
 * детерминированный кадр/кривую для 3D-сцены и экспорта видео.
 *
 * Инварианты:
 *  - offline-first, без сети и без `Math.random`/`Date.now` в пути кадра;
 *  - мышцы только тянут (PULL) — слой клипа не меняет мышечную модель и не выдумывает числа;
 *  - физиология не выдумывается: геометрия высоты тумбы — явно помеченная модельная оценка
 *    (2-звенный рычаг бедро/голень из антропометрии), углы — иллюстративные значения спецификации;
 *  - результат детерминирован: одинаковый `ClipEditState` даёт одинаковые кадры и JSON.
 */
import stepUpRaw from '../../data/biomechanics/motion-sim/step-up.spec.json';
import punchRaw from '../../data/biomechanics/motion-sim/straight-punch.spec.json';
import { normalizeAnthropometry, SEGMENT_LENGTH_RATIO } from './anthropometry';
import type { Anthropometry } from './types';
import {
  simulateFullBodyCurve,
  simulateFullBodyMotion,
  validateFullBodyMotionSpec,
  type FullBodyCurveSpec,
  type FullBodyFrame,
  type FullBodyJointCurve,
  type FullBodyMotionSpec,
} from './full-body';

// ── Типы редактора клипа ─────────────────────────────────────────────────────

export type ClipTemplateId = 'step_up' | 'straight_punch';

export interface ClipEquipmentSpec {
  kind: 'box';
  /** Высота тумбы, см (модель: 20..90). */
  heightCm: number;
  /** Глубина тумбы, см (30..80). */
  depthCm: number;
  /** Ширина тумбы, см (40..100). */
  widthCm: number;
}

export interface ClipJointEdit {
  joint: string;
  dof?: string;
  /** Смещение угла в пике кривой, градусы (−60..+60; «+» увеличивает угол). */
  peakDeltaDeg: number;
  /** Масштаб амплитуды отклонения от стартового угла (0.4..1.5; 1 — без изменений). */
  amplitudeScale: number;
}

export interface ClipDynamicsEdit {
  /** Длительность клипа, с (1.5..8). */
  durationSec: number;
  /** Пауза на пиковой фазе клипа, с (0..2). */
  holdPeakSec: number;
}

export interface ClipTrajectoryEdit {
  /** Перенос таза вперёд в пике, см (0..90); для зашагивания также центр тумбы. */
  forwardCm: number;
  /** Доля высоты тумбы, на которую таз поднимается в пике (0..1.2; только зашагивание). */
  riseFactor: number;
}

export interface ClipEditState {
  templateId: ClipTemplateId;
  equipment: ClipEquipmentSpec;
  joints: ClipJointEdit[];
  dynamics: ClipDynamicsEdit;
  trajectory: ClipTrajectoryEdit;
}

export interface ClipCurveKey {
  phasePct: number;
  deg: number;
}

export interface ClipRootPoint {
  phasePct: number;
  xCm: number;
  yCm: number;
}

export interface ClipEditableJointDef {
  joint: string;
  dof: string;
  labelRu: string;
}

export interface ClipHudDef {
  key: string;
  labelRu: string;
  joint: string;
  dof: string;
  pick: 'mean' | 'LEFT' | 'RIGHT' | 'MIDLINE';
}

export interface ClipTemplateDef {
  id: ClipTemplateId;
  slug: string;
  titleRu: string;
  descriptionRu: string;
  /** Есть ли тумба (оборудование) — для зашагивания. */
  hasBox: boolean;
  /** Пиковая фаза клипа (для траектории таза и паузы), 0..100. */
  peakPhasePct: number;
  holdPhasePct: number;
  editableJoints: readonly ClipEditableJointDef[];
  hud: readonly ClipHudDef[];
}

export interface ClipPresetDef {
  id: string;
  labelRu: string;
  templateId: ClipTemplateId;
}

export interface StepUpGeometry {
  boxHeightCm: number;
  hipFlexionDeg: number;
  kneeFlexionDeg: number;
  reachable: boolean;
  noteRu: string;
}

export interface ResolvedClip {
  edit: ClipEditState;
  template: ClipTemplateDef;
  spec: FullBodyMotionSpec;
  rootPath: ClipRootPoint[];
  holdPct: number;
  /** Тумба в метрах и координатах модели (x — в стороны, y — вверх, z — вперёд); null без инвентаря. */
  box: { heightCm: number; depthCm: number; widthCm: number; forwardCm: number } | null;
  warnings: string[];
}

export interface ClipSample {
  phasePct: number;
  frame: FullBodyFrame;
  rootOffsetCm: { xCm: number; yCm: number };
}

export interface ClipCurveResult {
  resolved: ResolvedClip;
  samples: ClipSample[];
  stepPct: number;
}

export interface ClipJointRange {
  joint: string;
  dof: string;
  labelRu: string;
  minDeg: number;
  maxDeg: number;
  romDeg: number;
  peakPhasePct: number;
  sideSpreadMaxDeg: number | null;
}

export interface ClipSummary {
  templateId: ClipTemplateId;
  titleRu: string;
  durationSec: number;
  holdPeakSec: number;
  boxHeightCm: number | null;
  trajectoryForwardCm: number;
  trajectoryRiseCm: number;
  trajectoryPathLengthCm: number;
  peakPhasePct: number;
  jointRanges: ClipJointRange[];
  modelNoteRu: string;
}

export interface ClipJointAngleView {
  joint: string;
  dof: string | null;
  meanDeg: number | null;
  leftDeg: number | null;
  rightDeg: number | null;
  midlineDeg: number | null;
  spreadDeg: number | null;
}

export interface ClipHudRow {
  key: string;
  labelRu: string;
  valueRu: string;
}

export const CLIP_PROJECT_SCHEMA = 'biomechanics.clip.v1';

export const CLIP_LIMITS = {
  boxHeightCm: { min: 20, max: 90 },
  boxDepthCm: { min: 30, max: 80 },
  boxWidthCm: { min: 40, max: 100 },
  durationSec: { min: 1.5, max: 8 },
  holdPeakSec: { min: 0, max: 2 },
  peakDeltaDeg: { min: -60, max: 60 },
  amplitudeScale: { min: 0.4, max: 1.5 },
  trajectoryForwardCm: { min: 0, max: 90 },
  riseFactor: { min: 0, max: 1.2 },
} as const;

/** Базовая высота, для которой заданы кривые `step-up.spec.json`. */
export const STEP_UP_BASE_BOX_CM = 40;

const STEP_UP_JOINTS: readonly ClipEditableJointDef[] = [
  { joint: 'ELBOW', dof: 'flexion_extension', labelRu: 'Локоть' },
  { joint: 'SHOULDER', dof: 'flexion_extension', labelRu: 'Плечо' },
  { joint: 'THORACIC_SPINE', dof: 'flexion_extension', labelRu: 'Туловище · наклон' },
  { joint: 'HIP', dof: 'flexion_extension', labelRu: 'ТБС · бедро' },
  { joint: 'KNEE', dof: 'flexion_extension', labelRu: 'Колено' },
  { joint: 'ANKLE', dof: 'dorsiflexion_plantarflexion', labelRu: 'Голеностоп' },
];

const PUNCH_JOINTS: readonly ClipEditableJointDef[] = [
  { joint: 'ELBOW', dof: 'flexion_extension', labelRu: 'Локоть' },
  { joint: 'SHOULDER', dof: 'flexion_extension', labelRu: 'Плечо · сгибание' },
  { joint: 'SHOULDER', dof: 'horizontal_adduction', labelRu: 'Плечо · приведение' },
  { joint: 'THORACIC_SPINE', dof: 'axial_rotation', labelRu: 'Туловище · ротация' },
  { joint: 'HIP', dof: 'flexion_extension', labelRu: 'ТБС · бедро' },
  { joint: 'KNEE', dof: 'flexion_extension', labelRu: 'Колено' },
  { joint: 'ANKLE', dof: 'dorsiflexion_plantarflexion', labelRu: 'Голеностоп' },
];

const STEP_UP_HUD: readonly ClipHudDef[] = [
  { key: 'elbow', labelRu: 'Локоть', joint: 'ELBOW', dof: 'flexion_extension', pick: 'mean' },
  { key: 'torso', labelRu: 'Туловище', joint: 'THORACIC_SPINE', dof: 'flexion_extension', pick: 'MIDLINE' },
  { key: 'hip', labelRu: 'ТБС (вед. нога)', joint: 'HIP', dof: 'flexion_extension', pick: 'RIGHT' },
  { key: 'knee', labelRu: 'Колено (вед. нога)', joint: 'KNEE', dof: 'flexion_extension', pick: 'RIGHT' },
  {
    key: 'ankle',
    labelRu: 'Голеностоп (вед. нога)',
    joint: 'ANKLE',
    dof: 'dorsiflexion_plantarflexion',
    pick: 'RIGHT',
  },
];

const PUNCH_HUD: readonly ClipHudDef[] = [
  { key: 'elbow', labelRu: 'Локоть (удар)', joint: 'ELBOW', dof: 'flexion_extension', pick: 'RIGHT' },
  { key: 'shoulder', labelRu: 'Плечо (удар)', joint: 'SHOULDER', dof: 'flexion_extension', pick: 'RIGHT' },
  { key: 'torso', labelRu: 'Туловище', joint: 'THORACIC_SPINE', dof: 'axial_rotation', pick: 'MIDLINE' },
  { key: 'hip', labelRu: 'ТБС', joint: 'HIP', dof: 'flexion_extension', pick: 'mean' },
  { key: 'knee', labelRu: 'Колено', joint: 'KNEE', dof: 'flexion_extension', pick: 'mean' },
];

export const CLIP_TEMPLATES: readonly ClipTemplateDef[] = [
  {
    id: 'step_up',
    slug: 'step_up_right',
    titleRu: 'Зашагивание на тумбу',
    descriptionRu:
      'Правая нога ставится на тумбу, подъём разгибанием опорной ноги с наклоном корпуса, верхняя точка и сход. Меняйте высоту тумбы, углы (локоть, туловище, ТБС, колено, голеностоп), темп/паузу и траекторию таза.',
    hasBox: true,
    peakPhasePct: 75,
    holdPhasePct: 75,
    editableJoints: STEP_UP_JOINTS,
    hud: STEP_UP_HUD,
  },
  {
    id: 'straight_punch',
    slug: 'straight_punch_right',
    titleRu: 'Прямой удар правой',
    descriptionRu:
      'Прямой удар правой рукой из стойки: кинематическая цепь «стопа → таз → корпус → плечо → локоть → кисть». Без инвентаря; редактируются углы, темп/пауза и перенос таза.',
    hasBox: false,
    peakPhasePct: 75,
    holdPhasePct: 75,
    editableJoints: PUNCH_JOINTS,
    hud: PUNCH_HUD,
  },
];

export const CLIP_PRESETS: readonly ClipPresetDef[] = [
  { id: 'standard', labelRu: 'Стандарт', templateId: 'step_up' },
  { id: 'high_box', labelRu: 'Высокая тумба 60 см', templateId: 'step_up' },
  { id: 'deep', labelRu: 'Глубже амплитуда', templateId: 'step_up' },
  { id: 'slow_hold', labelRu: 'Медленно · пауза', templateId: 'step_up' },
  { id: 'punch_standard', labelRu: 'Стандарт', templateId: 'straight_punch' },
  { id: 'punch_amplitude', labelRu: 'Амплитуда +', templateId: 'straight_punch' },
  { id: 'punch_slow', labelRu: 'Медленно · пауза', templateId: 'straight_punch' },
];

const STEP_UP_BASE = stepUpRaw as unknown as FullBodyMotionSpec;
const PUNCH_BASE = punchRaw as unknown as FullBodyMotionSpec;

// ── Мелкие числовые/детерминированные помощники ──────────────────────────────

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function cloneSpec(spec: FullBodyMotionSpec): FullBodyMotionSpec {
  return JSON.parse(JSON.stringify(spec)) as FullBodyMotionSpec;
}

export function getClipTemplate(id: string | null | undefined): ClipTemplateDef {
  return CLIP_TEMPLATES.find((t) => t.id === id) ?? CLIP_TEMPLATES[0];
}

// ── Кривые: нормализация, интерполяция, правка ──────────────────────────────

/** Кривая (`start/bottom/end` или `keys`) → отсортированные ключевые точки. */
export function clipCurveToKeys(curve: FullBodyCurveSpec | null | undefined): ClipCurveKey[] {
  if (!curve || typeof curve !== 'object')
    return [
      { phasePct: 0, deg: 0 },
      { phasePct: 100, deg: 0 },
    ];
  if (Array.isArray(curve.keys) && curve.keys.length >= 2) {
    return curve.keys
      .filter((k) => k && Number.isFinite(k.phasePct) && Number.isFinite(k.deg))
      .map((k) => ({ phasePct: clamp(k.phasePct, 0, 100), deg: k.deg }))
      .sort((a, b) => a.phasePct - b.phasePct || a.deg - b.deg);
  }
  return [
    { phasePct: 0, deg: finiteOr(curve.startDeg, 0) },
    { phasePct: 50, deg: finiteOr(curve.bottomDeg, 0) },
    { phasePct: 100, deg: finiteOr(curve.endDeg, 0) },
  ];
}

function evalKeys(keys: readonly ClipCurveKey[], phasePct: number): number {
  if (!keys.length) return 0;
  const p = clamp(phasePct, 0, 100);
  const first = keys[0];
  if (p <= first.phasePct) return first.deg;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (p <= b.phasePct) {
      const span = b.phasePct - a.phasePct;
      if (span <= 1e-9) return b.deg;
      return a.deg + ((b.deg - a.deg) * (p - a.phasePct)) / span;
    }
  }
  return keys[keys.length - 1].deg;
}

function boundDeg(value: number, minDeg?: number, maxDeg?: number): number {
  const lo = typeof minDeg === 'number' ? minDeg : -360;
  const hi = typeof maxDeg === 'number' ? maxDeg : 360;
  const rounded = round1(clamp(value, lo, hi));
  if (rounded < lo) return lo;
  if (rounded > hi) return hi;
  return rounded;
}

function normalizeKeysOut(keys: readonly ClipCurveKey[], minDeg?: number, maxDeg?: number): ClipCurveKey[] {
  const sorted = [...keys]
    .map((k) => ({
      phasePct: round2(clamp(k.phasePct, 0, 100)),
      deg: boundDeg(k.deg, minDeg, maxDeg),
    }))
    .sort((a, b) => a.phasePct - b.phasePct || a.deg - b.deg);
  const out: ClipCurveKey[] = [];
  for (const k of sorted) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.phasePct - k.phasePct) < 1e-6) {
      prev.deg = k.deg;
    } else {
      out.push(k);
    }
  }
  if (out.length < 2) {
    const start = out[0]?.deg ?? 0;
    return [
      { phasePct: 0, deg: start },
      { phasePct: 100, deg: start },
    ];
  }
  if (out[0].phasePct > 0) out.unshift({ phasePct: 0, deg: out[0].deg });
  if (out[out.length - 1].phasePct < 100) out.push({ phasePct: 100, deg: out[out.length - 1].deg });
  return out;
}

/** Пауза на фазе `holdPhasePct`: вставляет плато длиной `holdPct` процентов таймлайна. */
function warpKeysForHold(keys: readonly ClipCurveKey[], holdPhasePct: number, holdPct: number): ClipCurveKey[] {
  if (holdPct <= 1e-6) return [...keys];
  const h0 = clamp(holdPhasePct, 1, 94);
  const hold = Math.min(holdPct, 96 - h0);
  if (hold <= 1e-6) return [...keys];
  const tail = 100 - h0 - hold;
  const warpAfter = (p: number) => h0 + hold + ((p - h0) * tail) / (100 - h0);
  const vHold = evalKeys(keys, h0);
  const out: ClipCurveKey[] = [];
  for (const k of keys) if (k.phasePct < h0 - 1e-6) out.push({ phasePct: k.phasePct, deg: k.deg });
  out.push({ phasePct: h0, deg: vHold });
  out.push({ phasePct: h0 + hold, deg: vHold });
  for (const k of keys) if (k.phasePct > h0 + 1e-6) out.push({ phasePct: warpAfter(k.phasePct), deg: k.deg });
  return normalizeKeysOut(out);
}

function warpRootPointsForHold(
  points: readonly ClipRootPoint[],
  holdPhasePct: number,
  holdPct: number,
): ClipRootPoint[] {
  if (holdPct <= 1e-6) return points.map((p) => ({ ...p }));
  const h0 = clamp(holdPhasePct, 1, 94);
  const hold = Math.min(holdPct, 96 - h0);
  const tail = 100 - h0 - hold;
  const warpAfter = (p: number) => h0 + hold + ((p - h0) * tail) / (100 - h0);
  const evalAt = (phasePct: number): { xCm: number; yCm: number } => {
    if (!points.length) return { xCm: 0, yCm: 0 };
    if (phasePct <= points[0].phasePct) return { xCm: points[0].xCm, yCm: points[0].yCm };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (phasePct <= b.phasePct) {
        const span = b.phasePct - a.phasePct;
        if (span <= 1e-9) return { xCm: b.xCm, yCm: b.yCm };
        const w = (phasePct - a.phasePct) / span;
        return { xCm: a.xCm + (b.xCm - a.xCm) * w, yCm: a.yCm + (b.yCm - a.yCm) * w };
      }
    }
    const last = points[points.length - 1];
    return { xCm: last.xCm, yCm: last.yCm };
  };
  const holdPoint = evalAt(h0);
  const out: ClipRootPoint[] = [];
  for (const p of points) if (p.phasePct < h0 - 1e-6) out.push({ ...p, phasePct: round2(p.phasePct) });
  out.push({ phasePct: round2(h0), xCm: holdPoint.xCm, yCm: holdPoint.yCm });
  out.push({ phasePct: round2(h0 + hold), xCm: holdPoint.xCm, yCm: holdPoint.yCm });
  for (const p of points) {
    if (p.phasePct > h0 + 1e-6) out.push({ ...p, phasePct: round2(warpAfter(p.phasePct)) });
  }
  out.sort((a, b) => a.phasePct - b.phasePct);
  return out;
}

/** Сдвигает маркеры фаз после пика так же, как кривые/траектория (плато паузы остаётся «пиком»). */
function warpPhaseMarkersForHold<T extends { phasePct: number }>(
  phases: readonly T[],
  holdPhasePct: number,
  holdPct: number,
): T[] {
  if (holdPct <= 1e-6) return phases.map((p) => ({ ...p }));
  const h0 = clamp(holdPhasePct, 1, 94);
  const hold = Math.min(holdPct, 96 - h0);
  const tail = 100 - h0 - hold;
  return phases.map((p) =>
    p.phasePct <= h0 + 1e-6
      ? { ...p }
      : { ...p, phasePct: round2(h0 + hold + ((p.phasePct - h0) * tail) / (100 - h0)) },
  );
}

// ── Геометрия тумбы (модельная оценка) ────────────────────────────────────────

/**
 * Ориентир сгибания ТБС/колена, чтобы поднять стопу на высоту тумбы: 2-звенный рычаг
 * (бедро/голень из антропометрии). Это модельная геометрия для редактора, не норма ROM.
 */
export function stepUpGeometryForHeight(
  boxHeightCm: number,
  anthropometry?: Partial<Anthropometry> | null,
): StepUpGeometry {
  const box = clamp(
    finiteOr(boxHeightCm, STEP_UP_BASE_BOX_CM),
    CLIP_LIMITS.boxHeightCm.min,
    CLIP_LIMITS.boxHeightCm.max,
  );
  const a = normalizeAnthropometry(anthropometry ?? undefined);
  const lt = a.thighCm / 100;
  const ls = a.shankCm / 100;
  const h = box / 100;
  const deg = Math.PI / 180;
  let hip = clamp(35 + 0.35 * box, 35, 120);
  let knee = Number.NaN;
  let reachable = false;
  for (let i = 0; i < 60; i++) {
    const alpha = hip * deg;
    const c = 1 - (h - lt * (1 - Math.cos(alpha))) / ls;
    if (c >= -1 && c <= 1) {
      const beta = hip + Math.acos(c) / deg;
      if (beta >= 20 && beta <= 145) {
        knee = beta;
        reachable = true;
        break;
      }
    }
    if (hip >= 130) break;
    hip += 2;
  }
  if (!Number.isFinite(knee)) {
    // Выше предела 2-звенной модели — предельный монотонный ориентир (не уменьшается с ростом высоты).
    hip = 130;
    knee = 145;
    reachable = false;
  }
  return {
    boxHeightCm: box,
    hipFlexionDeg: round1(hip),
    kneeFlexionDeg: round1(knee),
    reachable,
    noteRu: reachable
      ? 'Модельная геометрия 2-звенного рычага (бедро/голень из антропометрии): ориентир сгибания для подъёма стопы на высоту тумбы; не норматив техники и не клиническая норма ROM.'
      : 'Высота тумбы выше предела упрощённой 2-звенной модели без переноса таза — показан предельный монотонный ориентир (иллюстративно).',
  };
}

function scaleCurveForBox(entry: FullBodyJointCurve, factor: number): boolean {
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 1e-4) return false;
  const keys = clipCurveToKeys(entry.curve);
  const ref = keys[0]?.deg ?? 0;
  let clamped = false;
  const next = keys.map((k) => {
    const raw = ref + (k.deg - ref) * factor;
    const lo = typeof entry.minDeg === 'number' ? entry.minDeg : -360;
    const hi = typeof entry.maxDeg === 'number' ? entry.maxDeg : 360;
    const deg = clamp(raw, lo, hi);
    if (Math.abs(deg - raw) > 0.05) clamped = true;
    return { phasePct: k.phasePct, deg };
  });
  entry.curve = { keys: normalizeKeysOut(next, entry.minDeg, entry.maxDeg) };
  return clamped;
}

function applyJointEditToCurve(entry: FullBodyJointCurve, edit: ClipJointEdit): boolean {
  const keys = clipCurveToKeys(entry.curve);
  const startDeg = keys[0]?.deg ?? 0;
  let maxDev = 0;
  for (const k of keys) {
    const dev = Math.abs(k.deg - startDeg);
    if (dev > maxDev) maxDev = dev;
  }
  let clamped = false;
  const next = keys.map((k) => {
    const weight = maxDev > 1e-6 ? Math.abs(k.deg - startDeg) / maxDev : 0;
    const raw = startDeg + (k.deg - startDeg) * edit.amplitudeScale + edit.peakDeltaDeg * weight;
    const lo = typeof entry.minDeg === 'number' ? entry.minDeg : -360;
    const hi = typeof entry.maxDeg === 'number' ? entry.maxDeg : 360;
    const deg = clamp(raw, lo, hi);
    if (Math.abs(deg - raw) > 0.05) clamped = true;
    return { phasePct: k.phasePct, deg };
  });
  entry.curve = { keys: normalizeKeysOut(next, entry.minDeg, entry.maxDeg) };
  return clamped;
}

// ── Состояние редактирования: дефолты, нормализация, пресеты ────────────────

function defaultEquipment(): ClipEquipmentSpec {
  return { kind: 'box', heightCm: STEP_UP_BASE_BOX_CM, depthCm: 45, widthCm: 60 };
}

export function defaultClipEdit(templateId: ClipTemplateId): ClipEditState {
  if (templateId === 'straight_punch') {
    return {
      templateId: 'straight_punch',
      equipment: defaultEquipment(),
      joints: [],
      dynamics: { durationSec: 1.6, holdPeakSec: 0 },
      trajectory: { forwardCm: 14, riseFactor: 0 },
    };
  }
  return {
    templateId: 'step_up',
    equipment: defaultEquipment(),
    joints: [],
    dynamics: { durationSec: 3.2, holdPeakSec: 0 },
    // 50 см ≥ модельный минимум по длине стопы для глубины 45 см (стопа не входит в тумбу).
    trajectory: { forwardCm: 50, riseFactor: 1 },
  };
}

/** Максимальная пауза на пике (с) с учётом длительности и доли таймлайна до пика (не более 96−holdPhasePct %). */
export function clipMaxHoldSec(durationSec: number, templateId: ClipTemplateId): number {
  const template = getClipTemplate(templateId);
  const dur = clamp(finiteOr(durationSec, 3), CLIP_LIMITS.durationSec.min, CLIP_LIMITS.durationSec.max);
  const maxPct = Math.max(0, 96 - template.holdPhasePct);
  const raw = Math.floor((dur * maxPct) / 100 / 0.05 + 1e-9) * 0.05;
  return round2(Math.min(CLIP_LIMITS.holdPeakSec.max, raw));
}

/**
 * Модельный минимум переноса таза вперёд (см) для зашагивания: центр тумбы ставится так, чтобы её
 * передняя грань была дальше носка стопы (0.86·длина стопы) + зазор 3 см. Не физиологический норматив.
 */
export function minStepUpForwardCm(depthCm: number, anthropometry?: Partial<Anthropometry> | null): number {
  const a = normalizeAnthropometry(anthropometry ?? undefined);
  const depth = clamp(finiteOr(depthCm, 45), CLIP_LIMITS.boxDepthCm.min, CLIP_LIMITS.boxDepthCm.max);
  const footCm = a.footLengthCm ?? a.heightCm * SEGMENT_LENGTH_RATIO.foot;
  return round1(0.86 * footCm + depth / 2 + 3);
}

/** Приводит произвольный ввод к валидному `ClipEditState`: диапазоны, конечные числа, дубликаты. */
export function clampClipEdit(raw: Partial<ClipEditState> | null | undefined): ClipEditState {
  const template = getClipTemplate(raw?.templateId);
  const def = defaultClipEdit(template.id);
  const eqRaw = (raw?.equipment ?? {}) as Partial<ClipEquipmentSpec>;
  const equipment: ClipEquipmentSpec = {
    kind: 'box',
    heightCm: round1(
      clamp(finiteOr(eqRaw.heightCm, def.equipment.heightCm), CLIP_LIMITS.boxHeightCm.min, CLIP_LIMITS.boxHeightCm.max),
    ),
    depthCm: round1(
      clamp(finiteOr(eqRaw.depthCm, def.equipment.depthCm), CLIP_LIMITS.boxDepthCm.min, CLIP_LIMITS.boxDepthCm.max),
    ),
    widthCm: round1(
      clamp(finiteOr(eqRaw.widthCm, def.equipment.widthCm), CLIP_LIMITS.boxWidthCm.min, CLIP_LIMITS.boxWidthCm.max),
    ),
  };
  const dynRaw = (raw?.dynamics ?? {}) as Partial<ClipDynamicsEdit>;
  const durationSec = round1(
    clamp(
      finiteOr(dynRaw.durationSec, def.dynamics.durationSec),
      CLIP_LIMITS.durationSec.min,
      CLIP_LIMITS.durationSec.max,
    ),
  );
  const holdRaw = clamp(
    finiteOr(dynRaw.holdPeakSec, def.dynamics.holdPeakSec),
    CLIP_LIMITS.holdPeakSec.min,
    CLIP_LIMITS.holdPeakSec.max,
  );
  const maxHold = clipMaxHoldSec(durationSec, template.id);
  const holdPeakSec = round2(Math.min(Math.round(holdRaw / 0.05) * 0.05, maxHold));
  const trRaw = (raw?.trajectory ?? {}) as Partial<ClipTrajectoryEdit>;
  const trajectory: ClipTrajectoryEdit = {
    forwardCm: round1(
      clamp(
        finiteOr(trRaw.forwardCm, def.trajectory.forwardCm),
        CLIP_LIMITS.trajectoryForwardCm.min,
        CLIP_LIMITS.trajectoryForwardCm.max,
      ),
    ),
    riseFactor: template.hasBox
      ? round2(
          clamp(
            finiteOr(trRaw.riseFactor, def.trajectory.riseFactor),
            CLIP_LIMITS.riseFactor.min,
            CLIP_LIMITS.riseFactor.max,
          ),
        )
      : 0,
  };
  const allowed = new Map<string, ClipEditableJointDef>();
  for (const d of template.editableJoints) allowed.set(`${d.joint}|${d.dof}`, d);
  const byKey = new Map<string, ClipJointEdit>();
  const rawJoints = Array.isArray(raw?.joints) ? raw.joints : [];
  for (const item of rawJoints) {
    if (!item || typeof item !== 'object') continue;
    const joint = typeof item.joint === 'string' ? item.joint : '';
    const dofRaw = typeof item.dof === 'string' ? item.dof : '';
    const defJoint =
      allowed.get(`${joint}|${dofRaw}`) ??
      template.editableJoints.find((d) => d.joint === joint && (dofRaw ? d.dof === dofRaw : true));
    if (!defJoint) continue;
    const peakDeltaDeg = round1(
      clamp(finiteOr(item.peakDeltaDeg, 0), CLIP_LIMITS.peakDeltaDeg.min, CLIP_LIMITS.peakDeltaDeg.max),
    );
    const amplitudeScale = round2(
      clamp(finiteOr(item.amplitudeScale, 1), CLIP_LIMITS.amplitudeScale.min, CLIP_LIMITS.amplitudeScale.max),
    );
    if (Math.abs(peakDeltaDeg) < 0.05 && Math.abs(amplitudeScale - 1) < 0.005) continue;
    byKey.set(`${defJoint.joint}|${defJoint.dof}`, {
      joint: defJoint.joint,
      dof: defJoint.dof,
      peakDeltaDeg,
      amplitudeScale,
    });
  }
  const joints = template.editableJoints
    .map((d) => byKey.get(`${d.joint}|${d.dof}`))
    .filter((x): x is ClipJointEdit => Boolean(x));
  return { templateId: template.id, equipment, joints, dynamics: { durationSec, holdPeakSec }, trajectory };
}

export function applyClipPreset(
  templateId: ClipTemplateId,
  presetId: string,
  base?: ClipEditState | null,
): ClipEditState {
  const start = base && base.templateId === templateId ? clampClipEdit(base) : defaultClipEdit(templateId);
  if (templateId === 'step_up') {
    if (presetId === 'high_box') {
      return clampClipEdit({ ...defaultClipEdit('step_up'), equipment: { ...defaultEquipment(), heightCm: 60 } });
    }
    if (presetId === 'deep') {
      return clampClipEdit({
        ...start,
        joints: [
          ...start.joints.filter((j) => j.joint !== 'KNEE' && j.joint !== 'HIP' && j.joint !== 'THORACIC_SPINE'),
          { joint: 'KNEE', dof: 'flexion_extension', peakDeltaDeg: -12, amplitudeScale: 1 },
          { joint: 'HIP', dof: 'flexion_extension', peakDeltaDeg: -8, amplitudeScale: 1 },
          { joint: 'THORACIC_SPINE', dof: 'flexion_extension', peakDeltaDeg: 6, amplitudeScale: 1 },
        ],
      });
    }
    if (presetId === 'slow_hold') {
      return clampClipEdit({
        ...start,
        dynamics: { durationSec: 4.6, holdPeakSec: 0.7 },
      });
    }
    return defaultClipEdit('step_up');
  }
  if (presetId === 'punch_amplitude') {
    return clampClipEdit({
      ...start,
      joints: [
        ...start.joints.filter((j) => j.joint !== 'ELBOW' && j.joint !== 'SHOULDER' && j.joint !== 'THORACIC_SPINE'),
        { joint: 'ELBOW', dof: 'flexion_extension', peakDeltaDeg: 12, amplitudeScale: 1 },
        { joint: 'SHOULDER', dof: 'horizontal_adduction', peakDeltaDeg: 10, amplitudeScale: 1 },
        { joint: 'THORACIC_SPINE', dof: 'axial_rotation', peakDeltaDeg: 8, amplitudeScale: 1 },
      ],
    });
  }
  if (presetId === 'punch_slow') {
    return clampClipEdit({ ...start, dynamics: { durationSec: 2.6, holdPeakSec: 0.4 } });
  }
  return defaultClipEdit('straight_punch');
}

// ── Разрешение клипа: спецификация + траектория таза + тумба ──────────────────

const STEP_UP_ROOT_SHAPE: ReadonlyArray<{ phasePct: number; fx: number; fy: number }> = [
  { phasePct: 0, fx: 0, fy: 0 },
  { phasePct: 14, fx: 0.04, fy: 0.03 },
  { phasePct: 28, fx: 0.15, fy: 0.1 },
  { phasePct: 55, fx: 0.62, fy: 0.6 },
  { phasePct: 75, fx: 1, fy: 1 },
  { phasePct: 88, fx: 0.45, fy: 0.4 },
  { phasePct: 100, fx: 0, fy: 0 },
];

const PUNCH_ROOT_SHAPE: ReadonlyArray<{ phasePct: number; fx: number }> = [
  { phasePct: 0, fx: 0 },
  { phasePct: 15, fx: 0.1 },
  { phasePct: 35, fx: 0.35 },
  { phasePct: 55, fx: 0.7 },
  { phasePct: 75, fx: 1 },
  { phasePct: 100, fx: 0 },
];

export function resolveClip(
  rawEdit: ClipEditState | null | undefined,
  anthropometry?: Partial<Anthropometry> | null,
): ResolvedClip {
  const edit = clampClipEdit(rawEdit);
  const template = getClipTemplate(edit.templateId);
  const spec = cloneSpec(template.id === 'step_up' ? STEP_UP_BASE : PUNCH_BASE);
  const warnings: string[] = [];
  const anth = anthropometry ?? undefined;

  // 1) Высота тумбы → масштаб сгибания ТБС/колена/голеностопа (модельная геометрия 2-звенного рычага).
  if (template.hasBox) {
    const base = stepUpGeometryForHeight(STEP_UP_BASE_BOX_CM, anth);
    const target = stepUpGeometryForHeight(edit.equipment.heightCm, anth);
    if (!target.reachable) {
      warnings.push(
        'Высота тумбы выше предела упрощённой 2-звенной модели: сгибание показано по предельному ориентиру (модельно).',
      );
    }
    const hipFactor = clamp(target.hipFlexionDeg / Math.max(1, base.hipFlexionDeg), 0.55, 1.7);
    const kneeFactor = clamp(target.kneeFlexionDeg / Math.max(1, base.kneeFlexionDeg), 0.55, 1.7);
    const ankleFactor = clamp(1 + 0.5 * (kneeFactor - 1), 0.6, 1.5);
    let boxClamped = false;
    for (const entry of spec.joints) {
      if (entry.joint === 'KNEE') boxClamped = scaleCurveForBox(entry, kneeFactor) || boxClamped;
      else if (entry.joint === 'HIP') boxClamped = scaleCurveForBox(entry, hipFactor) || boxClamped;
      else if (entry.joint === 'ANKLE') boxClamped = scaleCurveForBox(entry, ankleFactor) || boxClamped;
    }
    if (boxClamped) warnings.push('Часть углов тумбы ограничена границами модели (minDeg…maxDeg).');
  }

  // 2) Правки суставов (смещение пика/амплитуда) — ко всем кривым выбранного сустава/DOF.
  for (const editJoint of edit.joints) {
    let matched = 0;
    let clamped = false;
    for (const entry of spec.joints) {
      if (entry.joint !== editJoint.joint) continue;
      if (editJoint.dof && entry.dof !== editJoint.dof) continue;
      matched += 1;
      clamped = applyJointEditToCurve(entry, editJoint) || clamped;
    }
    if (!matched)
      warnings.push(`Сустав ${editJoint.joint}${editJoint.dof ? `.${editJoint.dof}` : ''} не найден в клипе.`);
    if (clamped) {
      warnings.push(`${editJoint.joint}: часть кривой ограничена границами модели (minDeg…maxDeg).`);
    }
  }

  // 3) Длительность и пауза на пиковой фазе.
  const durationSec = edit.dynamics.durationSec;
  spec.durationSec = durationSec;
  if (spec.timeline && typeof spec.timeline === 'object') {
    spec.timeline = { ...spec.timeline, durationSec };
  }
  const rawHoldPct = durationSec > 0 ? (edit.dynamics.holdPeakSec / durationSec) * 100 : 0;
  const holdPct = round2(clamp(rawHoldPct, 0, Math.max(0, 96 - template.holdPhasePct)));
  if (holdPct > 1e-6) {
    for (const entry of spec.joints) {
      entry.curve = { keys: warpKeysForHold(clipCurveToKeys(entry.curve), template.holdPhasePct, holdPct) };
    }
    if (Array.isArray(spec.phases)) {
      spec.phases = warpPhaseMarkersForHold(spec.phases, template.holdPhasePct, holdPct);
    }
  }

  // 4) Траектория таза (модель): форма × перенос вперёд × подъём; пауза применяется к ней так же.
  //    Для зашагивания перенос не меньше модельного минимума по длине стопы (стопа не входит в тумбу).
  let forwardCm = edit.trajectory.forwardCm;
  if (template.hasBox) {
    const minForward = minStepUpForwardCm(edit.equipment.depthCm, anth);
    if (forwardCm < minForward - 1e-6) {
      warnings.push(
        `Перенос таза вперёд увеличен до ${minForward} см: модельный минимум по длине стопы, чтобы стопа не входила в тумбу.`,
      );
      forwardCm = minForward;
    }
  }
  let rootPath: ClipRootPoint[];
  if (template.hasBox) {
    const riseCm = edit.equipment.heightCm * edit.trajectory.riseFactor;
    rootPath = STEP_UP_ROOT_SHAPE.map((s) => ({
      phasePct: s.phasePct,
      xCm: round1(s.fx * forwardCm),
      yCm: round1(s.fy * riseCm),
    }));
  } else {
    rootPath = PUNCH_ROOT_SHAPE.map((s) => ({
      phasePct: s.phasePct,
      xCm: round1(s.fx * forwardCm),
      yCm: 0,
    }));
  }
  if (holdPct > 1e-6) rootPath = warpRootPointsForHold(rootPath, template.holdPhasePct, holdPct);

  // 5) Контрольная валидация получившейся спецификации (не должна падать; ошибки — в warnings).
  const validation = validateFullBodyMotionSpec(spec);
  if (!validation.valid) {
    for (const err of validation.errors.slice(0, 5)) warnings.push(`Валидация: ${err}`);
  }

  const box = template.hasBox
    ? {
        heightCm: edit.equipment.heightCm,
        depthCm: edit.equipment.depthCm,
        widthCm: edit.equipment.widthCm,
        forwardCm: forwardCm,
      }
    : null;

  return { edit, template, spec, rootPath, holdPct, box, warnings };
}

/** Смещение таза (см) в фазе: x — вперёд, y — вверх (система координат FullBodyFrame). */
export function sampleClipRootOffsetCm(resolved: ResolvedClip, phasePct: number): { xCm: number; yCm: number } {
  const pts = resolved.rootPath;
  if (!pts.length) return { xCm: 0, yCm: 0 };
  const p = clamp(phasePct, 0, 100);
  if (p <= pts[0].phasePct) return { xCm: pts[0].xCm, yCm: pts[0].yCm };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (p <= b.phasePct) {
      const span = b.phasePct - a.phasePct;
      if (span <= 1e-9) return { xCm: b.xCm, yCm: b.yCm };
      const w = (p - a.phasePct) / span;
      return { xCm: round1(a.xCm + (b.xCm - a.xCm) * w), yCm: round1(a.yCm + (b.yCm - a.yCm) * w) };
    }
  }
  const last = pts[pts.length - 1];
  return { xCm: last.xCm, yCm: last.yCm };
}

/** Тумба в координатах 3D-модели (x — в стороны, y — вверх, z — вперёд), метры. */
export function clipEquipmentBoxModel(resolved: ResolvedClip): {
  heightM: number;
  widthM: number;
  depthM: number;
  center: [number, number, number];
  topY: number;
} | null {
  if (!resolved.box) return null;
  const heightM = resolved.box.heightCm / 100;
  const widthM = resolved.box.widthCm / 100;
  const depthM = resolved.box.depthCm / 100;
  const forwardM = resolved.box.forwardCm / 100;
  return { heightM, widthM, depthM, center: [0, heightM / 2, forwardM], topY: heightM };
}

// ── Симуляция и кадры ─────────────────────────────────────────────────────────

export function simulateClipCurve(
  edit: ClipEditState,
  options: { stepPct?: number; anthropometry?: Partial<Anthropometry> | null } = {},
): ClipCurveResult {
  const resolved = resolveClip(edit, options.anthropometry);
  const stepPct = clamp(finiteOr(options.stepPct, 5), 0.5, 25);
  const anth = normalizeAnthropometry(options.anthropometry ?? undefined);
  const curve = simulateFullBodyCurve(resolved.spec, {
    stepPct,
    durationSec: resolved.edit.dynamics.durationSec,
    anthropometry: anth,
  });
  const samples: ClipSample[] = curve.frames.map((frame) => ({
    phasePct: frame.phasePct,
    frame,
    rootOffsetCm: sampleClipRootOffsetCm(resolved, frame.phasePct),
  }));
  return { resolved, samples, stepPct };
}

export function simulateClipFrame(
  resolved: ResolvedClip,
  phasePct: number,
  anthropometry?: Partial<Anthropometry> | null,
): ClipSample {
  const p = clamp(finiteOr(phasePct, 0), 0, 100);
  const anth = normalizeAnthropometry(anthropometry ?? undefined);
  const frame = simulateFullBodyMotion(resolved.spec, p, {
    anthropometry: anth,
    durationSec: resolved.edit.dynamics.durationSec,
  });
  return { phasePct: p, frame, rootOffsetCm: sampleClipRootOffsetCm(resolved, p) };
}

// ── Углы/сводка/HUD ───────────────────────────────────────────────────────────

export function clipJointAngle(frame: FullBodyFrame, joint: string, dof?: string): ClipJointAngleView {
  let leftDeg: number | null = null;
  let rightDeg: number | null = null;
  let midlineDeg: number | null = null;
  for (const j of frame.joints ?? []) {
    if (!j || j.joint !== joint || j.specified !== true || !Number.isFinite(j.angleDeg)) continue;
    if (dof && j.dof !== dof) continue;
    if (j.side === 'LEFT') leftDeg = j.angleDeg;
    else if (j.side === 'RIGHT') rightDeg = j.angleDeg;
    else if (j.side === 'MIDLINE') midlineDeg = j.angleDeg;
  }
  const values: number[] = [];
  if (leftDeg !== null) values.push(leftDeg);
  if (rightDeg !== null) values.push(rightDeg);
  if (midlineDeg !== null) values.push(midlineDeg);
  const meanDeg = values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;
  const spreadDeg = leftDeg !== null && rightDeg !== null ? round1(Math.abs(leftDeg - rightDeg)) : null;
  return { joint, dof: dof ?? null, meanDeg, leftDeg, rightDeg, midlineDeg, spreadDeg };
}

export function clipHudValues(resolved: ResolvedClip, frame: FullBodyFrame): ClipHudRow[] {
  const rows: ClipHudRow[] = [];
  for (const hud of resolved.template.hud) {
    const a = clipJointAngle(frame, hud.joint, hud.dof);
    const deg =
      hud.pick === 'RIGHT'
        ? (a.rightDeg ?? a.meanDeg)
        : hud.pick === 'LEFT'
          ? (a.leftDeg ?? a.meanDeg)
          : hud.pick === 'MIDLINE'
            ? (a.midlineDeg ?? a.meanDeg)
            : a.meanDeg;
    rows.push({ key: hud.key, labelRu: hud.labelRu, valueRu: deg === null ? '—' : `${round1(deg)}°` });
  }
  if (resolved.box) {
    rows.push({ key: 'box', labelRu: 'Тумба', valueRu: `${round1(resolved.box.heightCm)} см` });
  }
  const root = sampleClipRootOffsetCm(resolved, frame.phasePct);
  rows.push({
    key: 'root',
    labelRu: 'Таз',
    valueRu: `вперёд ${round1(root.xCm)} см · вверх ${round1(root.yCm)} см`,
  });
  return rows;
}

export function clipRootPathLengthCm(points: readonly ClipRootPoint[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].xCm - points[i - 1].xCm, points[i].yCm - points[i - 1].yCm);
  }
  return round1(len);
}

export function summarizeClip(result: ClipCurveResult): ClipSummary {
  const { resolved, samples } = result;
  const template = resolved.template;
  const jointRanges: ClipJointRange[] = [];
  for (const def of template.editableJoints) {
    let minDeg = Number.POSITIVE_INFINITY;
    let maxDeg = Number.NEGATIVE_INFINITY;
    let peakPhasePct = 0;
    let peakDev = -1;
    let spreadMax: number | null = null;
    let startMean: number | null = null;
    for (const sample of samples) {
      const view = clipJointAngle(sample.frame, def.joint, def.dof);
      const vals: number[] = [];
      if (view.leftDeg !== null) vals.push(view.leftDeg);
      if (view.rightDeg !== null) vals.push(view.rightDeg);
      if (view.midlineDeg !== null) vals.push(view.midlineDeg);
      if (!vals.length) continue;
      for (const v of vals) {
        if (v < minDeg) minDeg = v;
        if (v > maxDeg) maxDeg = v;
      }
      if (startMean === null) startMean = view.meanDeg ?? vals[0];
      if (view.spreadDeg !== null && (spreadMax === null || view.spreadDeg > spreadMax)) spreadMax = view.spreadDeg;
      const mean = view.meanDeg ?? vals[0];
      const dev = Math.abs(mean - startMean);
      if (dev > peakDev) {
        peakDev = dev;
        peakPhasePct = sample.phasePct;
      }
    }
    if (!Number.isFinite(minDeg) || !Number.isFinite(maxDeg)) continue;
    jointRanges.push({
      joint: def.joint,
      dof: def.dof,
      labelRu: def.labelRu,
      minDeg: round1(minDeg),
      maxDeg: round1(maxDeg),
      romDeg: round1(maxDeg - minDeg),
      peakPhasePct: round1(peakPhasePct),
      sideSpreadMaxDeg: spreadMax === null ? null : round1(spreadMax),
    });
  }
  let maxForward = 0;
  let maxRise = 0;
  for (const p of resolved.rootPath) {
    if (p.xCm > maxForward) maxForward = p.xCm;
    if (p.yCm > maxRise) maxRise = p.yCm;
  }
  return {
    templateId: template.id,
    titleRu: template.titleRu,
    durationSec: resolved.edit.dynamics.durationSec,
    holdPeakSec: resolved.edit.dynamics.holdPeakSec,
    boxHeightCm: resolved.box ? resolved.box.heightCm : null,
    trajectoryForwardCm: round1(maxForward),
    trajectoryRiseCm: round1(maxRise),
    trajectoryPathLengthCm: clipRootPathLengthCm(resolved.rootPath),
    peakPhasePct: template.peakPhasePct,
    jointRanges,
    modelNoteRu:
      'Модельная иллюстративная анимация для редактора 3D-роликов: углы, высота тумбы и траектория таза — модельные оценки, не норматив техники, не медицинская диагностика и не назначение.',
  };
}

// ── Экспорт/импорт проекта клипа (JSON) ───────────────────────────────────────

export function buildClipProjectJson(rawEdit: ClipEditState, anthropometry?: Partial<Anthropometry> | null): string {
  const resolved = resolveClip(rawEdit, anthropometry);
  const edit = resolved.edit;
  const peak = resolved.template.peakPhasePct;
  const peakOffset = sampleClipRootOffsetCm(resolved, peak);
  return JSON.stringify(
    {
      schema: CLIP_PROJECT_SCHEMA,
      generatedBy: 'BodyBuildHealth · biomechanics clip editor',
      templateId: edit.templateId,
      titleRu: resolved.template.titleRu,
      equipment: { ...edit.equipment },
      dynamics: { ...edit.dynamics },
      trajectory: { ...edit.trajectory },
      joints: edit.joints.map((j) => ({ ...j })),
      derived: {
        box: resolved.box ? { ...resolved.box } : null,
        rootPath: resolved.rootPath.map((p) => ({ ...p })),
        peakPhasePct: peak,
        peakRootOffsetCm: { xCm: peakOffset.xCm, yCm: peakOffset.yCm },
        holdPct: resolved.holdPct,
        effectiveHoldSec: round2((resolved.holdPct / 100) * resolved.edit.dynamics.durationSec),
      },
    },
    null,
    2,
  );
}

export function parseClipProjectJson(text: string): ClipEditState | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  if (obj.schema !== CLIP_PROJECT_SCHEMA) return null;
  if (obj.templateId !== 'step_up' && obj.templateId !== 'straight_punch') return null;
  return clampClipEdit({
    templateId: obj.templateId,
    equipment: obj.equipment as ClipEquipmentSpec | undefined,
    dynamics: obj.dynamics as ClipDynamicsEdit | undefined,
    trajectory: obj.trajectory as ClipTrajectoryEdit | undefined,
    joints: (Array.isArray(obj.joints) ? obj.joints : []) as ClipJointEdit[],
  });
}

export function clipProjectFileName(edit: ClipEditState): string {
  return `biomech-clip-${getClipTemplate(edit.templateId).slug}.json`;
}
