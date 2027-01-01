/**
 * body-metrics-config.ts — конфигурируемые метрики тела (BodyTrack, волна 30 / D-17).
 *
 * Канонический список `BODY_METRICS` содержит только те показатели, что реально
 * хранятся в замерах тела (`he_body_comp` → `MeasurementEntry`) или считаются уже
 * существующими движками: ИМТ — `calcBMI` из `body-composition.engine.ts`,
 * жировая/тощая масса — те же формулы, что в `log-analytics-progression.engine.ts`
 * (вес × % жира / 100 и вес × (1 − % жира / 100), округление до 0,1 кг).
 * Никаких новых формул состава тела и медицинских норм здесь нет.
 *
 * Конфиг `{ order, hidden }`:
 *  • `order` — все известные метрики в порядке показа (по умолчанию — исходный);
 *  • `hidden` — подмножество `order`, скрытое пользователем;
 *  • минимум одна метрика остаётся видимой — скрыть последнюю нельзя.
 *
 * Хранение — localStorage `he_body_metrics_config_v1`; битый JSON, пустой конфиг
 * или конфиг без единой известной метрики трактуется как дефолт.
 */
import { calcBMI } from '../body-composition.engine';

export const BODY_METRICS_CONFIG_KEY = 'he_body_metrics_config_v1';

export type BodyMetricGroup = 'measures' | 'composition';

export type BodyMetricId =
  | 'weightKg'
  | 'waistCm'
  | 'hipsCm'
  | 'chestCm'
  | 'neckCm'
  | 'armCm'
  | 'thighCm'
  | 'calfCm'
  | 'bodyFatPct'
  | 'fatMassKg'
  | 'leanMassKg'
  | 'bmi';

export interface BodyMetricDef {
  id: BodyMetricId;
  label: string;
  unit: string;
  group: BodyMetricGroup;
}

export const BODY_METRICS: readonly BodyMetricDef[] = [
  { id: 'weightKg', label: 'Вес', unit: 'кг', group: 'measures' },
  { id: 'waistCm', label: 'Талия', unit: 'см', group: 'measures' },
  { id: 'hipsCm', label: 'Бёдра', unit: 'см', group: 'measures' },
  { id: 'chestCm', label: 'Грудь', unit: 'см', group: 'measures' },
  { id: 'neckCm', label: 'Шея', unit: 'см', group: 'measures' },
  { id: 'armCm', label: 'Рука', unit: 'см', group: 'measures' },
  { id: 'thighCm', label: 'Бедро', unit: 'см', group: 'measures' },
  { id: 'calfCm', label: 'Голень', unit: 'см', group: 'measures' },
  { id: 'bodyFatPct', label: '% жира', unit: '%', group: 'composition' },
  { id: 'fatMassKg', label: 'Жировая масса', unit: 'кг', group: 'composition' },
  { id: 'leanMassKg', label: 'Тощая масса', unit: 'кг', group: 'composition' },
  { id: 'bmi', label: 'ИМТ', unit: 'кг/м²', group: 'composition' },
];

export interface BodyMetricsConfig {
  /** Все известные id метрик в порядке показа. */
  order: string[];
  /** Скрытые пользователем id (подмножество order; видимой остаётся минимум одна). */
  hidden: string[];
}

const BY_ID = new Map<string, BodyMetricDef>(BODY_METRICS.map((metric) => [metric.id, metric]));

export function isBodyMetricId(value: unknown): value is BodyMetricId {
  return typeof value === 'string' && BY_ID.has(value);
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Все метрики видимы в исходном порядке (свежие массивы на каждый вызов). */
export function defaultBodyMetricsConfig(): BodyMetricsConfig {
  return { order: BODY_METRICS.map((metric) => metric.id), hidden: [] };
}

/**
 * Привести произвольный конфиг к инварианту: order содержит все известные id
 * без повторов (неизвестные отбрасываются), hidden — только известные id из order,
 * минимум одна метрика видима; иначе — дефолт.
 */
export function normalizeBodyMetricsConfig(raw: unknown): BodyMetricsConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultBodyMetricsConfig();
  const rec = raw as { order?: unknown; hidden?: unknown };
  if (!Array.isArray(rec.order)) return defaultBodyMetricsConfig();

  const order: string[] = [];
  const seen = new Set<string>();
  for (const item of rec.order) {
    if (!isBodyMetricId(item) || seen.has(item)) continue;
    seen.add(item);
    order.push(item);
  }
  if (order.length === 0) return defaultBodyMetricsConfig();

  // Метрики, появившиеся после сохранения конфига, добавляются видимыми в исходном порядке.
  for (const metric of BODY_METRICS) {
    if (!seen.has(metric.id)) {
      seen.add(metric.id);
      order.push(metric.id);
    }
  }

  const hiddenSet = new Set<string>();
  if (Array.isArray(rec.hidden)) {
    for (const item of rec.hidden) {
      if (isBodyMetricId(item)) hiddenSet.add(item);
    }
  }
  if (order.every((id) => hiddenSet.has(id))) return defaultBodyMetricsConfig();

  return {
    order,
    hidden: order.filter((id) => hiddenSet.has(id)),
  };
}

export function loadBodyMetricsConfig(): BodyMetricsConfig {
  const raw = storageGet(BODY_METRICS_CONFIG_KEY);
  if (!raw) return defaultBodyMetricsConfig();
  try {
    return normalizeBodyMetricsConfig(JSON.parse(raw) as unknown);
  } catch {
    return defaultBodyMetricsConfig();
  }
}

/** Сохранить нормализованный конфиг; возвращает то, что записано (или нормализовано при сбое записи). */
export function saveBodyMetricsConfig(config: BodyMetricsConfig): BodyMetricsConfig {
  const normalized = normalizeBodyMetricsConfig(config);
  storageSet(BODY_METRICS_CONFIG_KEY, JSON.stringify(normalized));
  return normalized;
}

export function visibleBodyMetrics(config: BodyMetricsConfig): BodyMetricDef[] {
  const cur = normalizeBodyMetricsConfig(config);
  const hidden = new Set(cur.hidden);
  const out: BodyMetricDef[] = [];
  for (const id of cur.order) {
    if (hidden.has(id)) continue;
    const def = BY_ID.get(id);
    if (def) out.push(def);
  }
  return out;
}

export function hiddenBodyMetrics(config: BodyMetricsConfig): BodyMetricDef[] {
  const cur = normalizeBodyMetricsConfig(config);
  const hidden = new Set(cur.hidden);
  const out: BodyMetricDef[] = [];
  for (const id of cur.order) {
    if (!hidden.has(id)) continue;
    const def = BY_ID.get(id);
    if (def) out.push(def);
  }
  return out;
}

/** Переставить метрику на шаг выше (-1) или ниже (+1) среди метрик с тем же статусом видимости. */
export function moveBodyMetric(config: BodyMetricsConfig, id: string, dir: -1 | 1): BodyMetricsConfig {
  const cur = normalizeBodyMetricsConfig(config);
  if (dir !== -1 && dir !== 1) return cur;
  const idx = cur.order.indexOf(id);
  if (idx < 0) return cur;
  const hidden = new Set(cur.hidden);
  const isHidden = hidden.has(id);
  let swapIdx = -1;
  for (let i = idx + dir; i >= 0 && i < cur.order.length; i += dir) {
    if (hidden.has(cur.order[i]) === isHidden) {
      swapIdx = i;
      break;
    }
  }
  if (swapIdx < 0) return cur;
  const order = [...cur.order];
  const a = order[idx];
  order[idx] = order[swapIdx];
  order[swapIdx] = a;
  return { order, hidden: order.filter((item) => hidden.has(item)) };
}

/**
 * Скрыть/показать метрику. Скрытие последней видимой игнорируется (возврат без изменений),
 * показанная метрика возвращается на своё место в `order`.
 */
export function toggleBodyMetric(config: BodyMetricsConfig, id: string): BodyMetricsConfig {
  const cur = normalizeBodyMetricsConfig(config);
  if (!isBodyMetricId(id)) return cur;
  const hidden = new Set(cur.hidden);
  if (hidden.has(id)) {
    hidden.delete(id);
  } else {
    const visibleCount = cur.order.length - hidden.size;
    if (visibleCount <= 1) return cur;
    hidden.add(id);
  }
  return { order: [...cur.order], hidden: cur.order.filter((item) => hidden.has(item)) };
}

/** Показать все метрики, сохранив текущий порядок. */
export function showAllBodyMetrics(config: BodyMetricsConfig): BodyMetricsConfig {
  const cur = normalizeBodyMetricsConfig(config);
  return { order: [...cur.order], hidden: [] };
}

/* ── Последние значения метрик из замеров ───────────────────────────────── */

export interface BodyMetricSource {
  date?: string;
  weightKg?: number;
  waistCm?: number;
  hipsCm?: number;
  chestCm?: number;
  neckCm?: number;
  armCm?: number;
  thighCm?: number;
  calfCm?: number;
  bfPercent?: number;
}

export interface BodyMetricReading {
  value: number;
  date: string | null;
}

export type BodyMetricReadings = Record<BodyMetricId, BodyMetricReading | null>;

const DIRECT_FIELDS: Partial<Record<BodyMetricId, keyof BodyMetricSource>> = {
  weightKg: 'weightKg',
  waistCm: 'waistCm',
  hipsCm: 'hipsCm',
  chestCm: 'chestCm',
  neckCm: 'neckCm',
  armCm: 'armCm',
  thighCm: 'thighCm',
  calfCm: 'calfCm',
};

function positiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function validBodyFat(value: unknown): value is number {
  return positiveNumber(value) && value < 100;
}

/**
 * Последние значения всех канонических метрик по замерам (сортировка по дате).
 * Прямые обхваты/вес/% жира берутся из последней записи, где поле заполнено;
 * жировая/тощая масса — из последней записи с весом и % жира; ИМТ — из
 * последней записи с весом, если передан рост.
 */
export function latestBodyMetricReadings(entries: readonly BodyMetricSource[], heightCm?: number): BodyMetricReadings {
  const readings: BodyMetricReadings = {
    weightKg: null,
    waistCm: null,
    hipsCm: null,
    chestCm: null,
    neckCm: null,
    armCm: null,
    thighCm: null,
    calfCm: null,
    bodyFatPct: null,
    fatMassKg: null,
    leanMassKg: null,
    bmi: null,
  };
  const sorted = (Array.isArray(entries) ? entries : [])
    .filter((entry): entry is BodyMetricSource => !!entry && typeof entry === 'object')
    .slice()
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  if (sorted.length === 0) return readings;

  for (const metric of BODY_METRICS) {
    if (metric.id === 'bodyFatPct') {
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        const entry = sorted[i];
        if (validBodyFat(entry.bfPercent)) {
          readings.bodyFatPct = { value: entry.bfPercent, date: entry.date ?? null };
          break;
        }
      }
      continue;
    }
    const field = DIRECT_FIELDS[metric.id];
    if (!field) continue;
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const entry = sorted[i];
      const value = entry[field];
      if (positiveNumber(value)) {
        readings[metric.id] = { value, date: entry.date ?? null };
        break;
      }
    }
  }

  // Формулы те же, что в log-analytics-progression.engine.ts (fatMass / lbm).
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const entry = sorted[i];
    if (!positiveNumber(entry.weightKg) || !validBodyFat(entry.bfPercent)) continue;
    const weight = entry.weightKg;
    const bf = entry.bfPercent;
    readings.fatMassKg = {
      value: Math.round(((weight * bf) / 100) * 10) / 10,
      date: entry.date ?? null,
    };
    readings.leanMassKg = {
      value: Math.round(weight * (1 - bf / 100) * 10) / 10,
      date: entry.date ?? null,
    };
    break;
  }

  if (positiveNumber(heightCm)) {
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const entry = sorted[i];
      if (!positiveNumber(entry.weightKg)) continue;
      const bmi = calcBMI(entry.weightKg, heightCm);
      if (Number.isFinite(bmi) && bmi > 0) {
        readings.bmi = { value: bmi, date: entry.date ?? null };
      }
      break;
    }
  }

  return readings;
}
