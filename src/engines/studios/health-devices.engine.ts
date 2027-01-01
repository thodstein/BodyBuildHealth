/**
 * health-devices.engine.ts — W1 «Центр устройств» студии «Здоровье» (HS-волна 2).
 *
 * Чистые сборщики снимка устройств и серий для спарклайнов + чтение локальных
 * хранилищ поверх существующих источников:
 *  - носимые: `he_wearable_daily` + `he_wearable_history_v1` (`health-telemetry-bridge`);
 *  - вес: `he_weight_log` (`getWeightLog` из profile-store);
 *  - давление: `he_bp_diary`;
 *  - сон: `he_sleep_diary` (фолбэк для карточки сна, если носимые не дали часов).
 *
 * Никаких выдуманных нулей и «норм»: нет поля/значения — `value: null`,
 * `status: 'nodata'`. Порог `watch` у HRV — только отклонение от личной базы
 * (`computePersonalHrvBaseline`), не диагноз. АД/SpO2/температура показываются
 * как факт без порогов и вердиктов.
 */
import {
  computePersonalHrvBaseline,
  getHealthBridgeAvailability,
  loadWearableHistory,
  WEARABLE_DAILY_KEY,
  wearableSourceLabel,
  type HealthBridgeAvailability,
  type WearableTelemetryPayload,
} from '../../core/health-telemetry-bridge';
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { cardioImportFormatLabel, type CardioImportResult } from '../cardio-import.engine';
import { readDiaryEntries } from '../diary-storage';
import { getWeightLog } from '../profile-store';
import type { SleepDiaryEntry } from '../sleep-facts.engine';

export const BP_DIARY_KEY = 'he_bp_diary';
export const SLEEP_DIARY_KEY = 'he_sleep_diary';
export const HRV_BASELINE_WATCH_DROP_PCT = 15;
export const DEVICE_SERIES_DEFAULT_DAYS = 14;

const NO_DATA_SOURCE = 'нет данных';

export type DeviceMetricId = 'sleep' | 'hrv' | 'rhr' | 'steps' | 'bp' | 'weight' | 'spo2' | 'temp';
export type DeviceSeriesMetric = 'sleep' | 'hrv' | 'rhr' | 'steps';
export type DeviceCardStatus = 'ok' | 'watch' | 'nodata';

export interface DeviceCard {
  id: DeviceMetricId;
  label: string;
  value: number | null;
  unit: string;
  date: string | null;
  source: string;
  baseline?: number | null;
  deltaPct?: number | null;
  status: DeviceCardStatus;
  /** Готовая строка значения, когда одной цифры мало (АД: «120/80»). */
  display?: string;
}

export interface DeviceBridgeInfo {
  healthConnect: boolean;
  appleHealth: boolean;
  platform: 'android' | 'ios' | 'web';
}

export interface DeviceSnapshot {
  bridge: DeviceBridgeInfo;
  source: string | null;
  lastSyncAt: string | null;
  cards: DeviceCard[];
}

export interface BpDiaryEntry {
  date?: string;
  systolic?: number;
  diastolic?: number;
  pulse?: number;
}

export interface WeightLogLike {
  date?: string;
  weight?: number;
}

export interface DeviceSnapshotInput {
  bridge?: Partial<DeviceBridgeInfo> | null;
  daily?: WearableTelemetryPayload | null;
  history?: WearableTelemetryPayload[] | null;
  weightLog?: WeightLogLike[] | null;
  bpLog?: BpDiaryEntry[] | null;
  sleepDiary?: SleepDiaryEntry[] | null;
}

export interface DeviceSeriesPoint {
  date: string;
  value: number;
}

export interface CardioImportSummary {
  format: string;
  formatLabel: string;
  workouts: number;
  totalMinutes: number;
  totalKcal: number;
  dateFrom: string | null;
  dateTo: string | null;
  warnings: string[];
}

interface WearablePoint {
  date: string | null;
  payload: WearableTelemetryPayload;
}

interface MetricSample {
  value: number;
  date: string | null;
  sourceLabel: string;
  display?: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function toFinite(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

function validHrv(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 15 && n <= 220 ? Math.round(n) : null;
}

function validRhr(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 20 && n <= 250 ? Math.round(n) : null;
}

function validSleepHours(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n > 0 && n <= 24 ? round1(n) : null;
}

function validSteps(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 0 && n <= 200000 ? Math.round(n) : null;
}

function validWeight(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 20 && n <= 400 ? round1(n) : null;
}

function validSystolic(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 50 && n <= 300 ? Math.round(n) : null;
}

function validDiastolic(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 30 && n <= 200 ? Math.round(n) : null;
}

function validSpo2(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 50 && n <= 100 ? Math.round(n) : null;
}

function validTemperature(v: unknown): number | null {
  const n = toFinite(v);
  return n != null && n >= 30 && n <= 45 ? round1(n) : null;
}

function asIsoOrNull(v: unknown): string | null {
  return typeof v === 'string' && isIsoDate(v) ? v : null;
}

/** Прочитать текущий дневной срез носимого (`he_wearable_daily`) безопасно. */
export function readWearableDaily(): WearableTelemetryPayload | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WEARABLE_DAILY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? (parsed as unknown as WearableTelemetryPayload) : null;
  } catch {
    return null;
  }
}

/** Доступность Health-моста → флаги платформ для снимка (без ложного «доступно»). */
export function bridgeFromAvailability(avail: HealthBridgeAvailability | null | undefined): DeviceBridgeInfo {
  const platform: DeviceBridgeInfo['platform'] =
    avail?.platform === 'android' || avail?.platform === 'ios' ? avail.platform : 'web';
  const available = Boolean(avail?.available);
  return {
    healthConnect: available && platform === 'android',
    appleHealth: available && platform === 'ios',
    platform,
  };
}

function buildWearablePoints(
  daily: WearableTelemetryPayload | null | undefined,
  history: WearableTelemetryPayload[] | null | undefined,
): WearablePoint[] {
  const byDate = new Map<string, WearableTelemetryPayload>();
  for (const row of Array.isArray(history) ? history : []) {
    if (!isRecord(row)) continue;
    const date = asIsoOrNull(row.date);
    if (!date) continue;
    byDate.set(date, { ...(byDate.get(date) || {}), ...row, date });
  }
  const undated: WearablePoint[] = [];
  if (isRecord(daily)) {
    const date = asIsoOrNull(daily.date);
    if (date) {
      byDate.set(date, { ...(byDate.get(date) || {}), ...daily, date });
    } else if (Object.keys(daily).length > 0) {
      undated.push({ date: null, payload: daily });
    }
  }
  const dated: WearablePoint[] = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, payload]) => ({ date, payload }));
  return [...dated, ...undated];
}

function sourceLabelOf(payload: WearableTelemetryPayload, fallback: string): string {
  const raw = typeof payload.source === 'string' ? payload.source.trim() : '';
  return raw ? wearableSourceLabel(raw) : fallback;
}

function latestFromPoints(
  points: WearablePoint[],
  pick: (payload: WearableTelemetryPayload, raw: Record<string, unknown>) => number | null,
): MetricSample | null {
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const point = points[i];
    const raw = point.payload as unknown as Record<string, unknown>;
    const value = pick(point.payload, raw);
    if (value != null) {
      return { value, date: point.date, sourceLabel: sourceLabelOf(point.payload, 'источник не указан') };
    }
  }
  return null;
}

/** Поздний по дате побеждает; при равных/неизвестных датах — приоритет у `a`. */
function pickLater<T extends { date: string | null }>(a: T | null, b: T | null): T | null {
  if (!a) return b;
  if (!b) return a;
  if (a.date && b.date) return b.date > a.date ? b : a;
  if (b.date && !a.date) return b;
  return a;
}

function latestSleepDiarySample(entries: SleepDiaryEntry[] | null | undefined): MetricSample | null {
  let best: MetricSample | null = null;
  for (const row of Array.isArray(entries) ? entries : []) {
    if (!isRecord(row)) continue;
    const hours = validSleepHours(row.hours);
    if (hours == null) continue;
    const date = asIsoOrNull(row.date);
    best = pickLater(best, { value: hours, date, sourceLabel: 'Дневник сна' });
  }
  return best;
}

function latestWeightSample(weightLog: WeightLogLike[] | null | undefined): MetricSample | null {
  let best: MetricSample | null = null;
  for (const row of Array.isArray(weightLog) ? weightLog : []) {
    if (!isRecord(row)) continue;
    const weight = validWeight(row.weight);
    if (weight == null) continue;
    const date = asIsoOrNull(row.date);
    best = pickLater(best, { value: weight, date, sourceLabel: 'Дневник веса' });
  }
  return best;
}

function bpSample(
  systolicRaw: unknown,
  diastolicRaw: unknown,
  date: string | null,
  sourceLabel: string,
): MetricSample | null {
  const systolic = validSystolic(systolicRaw);
  const diastolic = validDiastolic(diastolicRaw);
  if (systolic == null || diastolic == null) return null;
  return { value: systolic, date, sourceLabel, display: `${systolic}/${diastolic}` };
}

function latestBpDiarySample(bpLog: BpDiaryEntry[] | null | undefined): MetricSample | null {
  let best: MetricSample | null = null;
  for (const row of Array.isArray(bpLog) ? bpLog : []) {
    if (!isRecord(row)) continue;
    const date = asIsoOrNull(row.date);
    const sample = bpSample(row.systolic, row.diastolic, date, 'Дневник давления');
    if (sample) best = pickLater(best, sample);
  }
  return best;
}

function latestBpWearableSample(points: WearablePoint[]): MetricSample | null {
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const point = points[i];
    const raw = point.payload as unknown as Record<string, unknown>;
    const sample = bpSample(
      raw.systolic,
      raw.diastolic,
      point.date,
      sourceLabelOf(point.payload, 'носимое устройство'),
    );
    if (sample) return sample;
  }
  return null;
}

function latestSyncAt(points: WearablePoint[]): string | null {
  let latest: string | null = null;
  for (const point of points) {
    const stamp = point.payload.syncedAt;
    if (typeof stamp === 'string' && stamp.trim() && (!latest || stamp > latest)) latest = stamp;
  }
  return latest;
}

function nodataCard(
  id: DeviceMetricId,
  label: string,
  unit: string,
  extra?: Pick<DeviceCard, 'baseline' | 'deltaPct'>,
): DeviceCard {
  return {
    id,
    label,
    value: null,
    unit,
    date: null,
    source: NO_DATA_SOURCE,
    ...(extra || {}),
    status: 'nodata',
  };
}

/**
 * Чистая сборка снимка устройств из переданных источников (тестируемая).
 * Пустой вход → 6 базовых карточек (`nodata`, `value: null`), мост web/false.
 */
export function buildDeviceSnapshot(input?: DeviceSnapshotInput | null): DeviceSnapshot {
  const data: DeviceSnapshotInput = isRecord(input) ? input : {};
  const rawBridge: Partial<DeviceBridgeInfo> = isRecord(data.bridge) ? data.bridge : {};
  const platform: DeviceBridgeInfo['platform'] =
    rawBridge.platform === 'android' || rawBridge.platform === 'ios' ? rawBridge.platform : 'web';
  const bridge: DeviceBridgeInfo = {
    healthConnect: Boolean(rawBridge.healthConnect),
    appleHealth: Boolean(rawBridge.appleHealth),
    platform,
  };

  const history: WearableTelemetryPayload[] = Array.isArray(data.history) ? data.history : [];
  const daily: WearableTelemetryPayload | null = isRecord(data.daily) ? data.daily : null;
  const points = buildWearablePoints(daily, history);
  const mergedPayloads = points.map((p) => p.payload);

  const hrvSample = latestFromPoints(points, (p) => validHrv(p.morningHRV));
  const dailyBaseline = daily ? validHrv((daily as unknown as Record<string, unknown>).hrvBaseline) : null;
  const baseline = computePersonalHrvBaseline(mergedPayloads) ?? dailyBaseline ?? null;
  let hrvDeltaPct: number | null = null;
  if (hrvSample && baseline != null && baseline > 0) {
    hrvDeltaPct = round1(((hrvSample.value - baseline) / baseline) * 100);
  }
  const hrvCard: DeviceCard = hrvSample
    ? {
        id: 'hrv',
        label: 'HRV утром',
        value: hrvSample.value,
        unit: 'мс',
        date: hrvSample.date,
        source: hrvSample.sourceLabel,
        baseline,
        deltaPct: hrvDeltaPct,
        status: hrvDeltaPct != null && hrvDeltaPct < -HRV_BASELINE_WATCH_DROP_PCT ? 'watch' : 'ok',
      }
    : nodataCard('hrv', 'HRV утром', 'мс', { baseline, deltaPct: null });

  const wearableSleep = latestFromPoints(points, (p) => validSleepHours(p.sleepHours));
  const diarySleep = latestSleepDiarySample(data.sleepDiary);
  const sleepSample = pickLater(wearableSleep, diarySleep);
  const sleepCard: DeviceCard = sleepSample
    ? {
        id: 'sleep',
        label: 'Сон',
        value: sleepSample.value,
        unit: 'ч',
        date: sleepSample.date,
        source: sleepSample.sourceLabel,
        status: 'ok',
      }
    : nodataCard('sleep', 'Сон', 'ч');

  const rhrSample = latestFromPoints(points, (p) => validRhr(p.restingHR));
  const rhrCard: DeviceCard = rhrSample
    ? {
        id: 'rhr',
        label: 'Пульс покоя',
        value: rhrSample.value,
        unit: 'уд/мин',
        date: rhrSample.date,
        source: rhrSample.sourceLabel,
        status: 'ok',
      }
    : nodataCard('rhr', 'Пульс покоя', 'уд/мин');

  const stepsSample = latestFromPoints(points, (p) => validSteps(p.steps));
  const stepsCard: DeviceCard = stepsSample
    ? {
        id: 'steps',
        label: 'Шаги',
        value: stepsSample.value,
        unit: 'шагов',
        date: stepsSample.date,
        source: stepsSample.sourceLabel,
        status: 'ok',
      }
    : nodataCard('steps', 'Шаги', 'шагов');

  const bpSample = pickLater(latestBpWearableSample(points), latestBpDiarySample(data.bpLog)) ?? null;
  const bpCard: DeviceCard = bpSample
    ? {
        id: 'bp',
        label: 'Давление',
        value: bpSample.value,
        display: bpSample.display,
        unit: 'мм рт. ст.',
        date: bpSample.date,
        source: bpSample.sourceLabel,
        status: 'ok',
      }
    : nodataCard('bp', 'Давление', 'мм рт. ст.');

  const weightSample = latestWeightSample(data.weightLog);
  const weightCard: DeviceCard = weightSample
    ? {
        id: 'weight',
        label: 'Вес',
        value: weightSample.value,
        unit: 'кг',
        date: weightSample.date,
        source: weightSample.sourceLabel,
        status: 'ok',
      }
    : nodataCard('weight', 'Вес', 'кг');

  const cards: DeviceCard[] = [sleepCard, hrvCard, rhrCard, stepsCard, bpCard, weightCard];

  const spo2Sample = latestFromPoints(points, (_p, raw) => validSpo2(raw.spo2));
  if (spo2Sample) {
    cards.push({
      id: 'spo2',
      label: 'SpO₂',
      value: spo2Sample.value,
      unit: '%',
      date: spo2Sample.date,
      source: spo2Sample.sourceLabel,
      status: 'ok',
    });
  }
  const tempSample = latestFromPoints(points, (_p, raw) => validTemperature(raw.temperature));
  if (tempSample) {
    cards.push({
      id: 'temp',
      label: 'Температура',
      value: tempSample.value,
      unit: '°C',
      date: tempSample.date,
      source: tempSample.sourceLabel,
      status: 'ok',
    });
  }

  let source: string | null = null;
  for (let i = points.length - 1; i >= 0 && !source; i -= 1) {
    const raw = typeof points[i].payload.source === 'string' ? String(points[i].payload.source).trim() : '';
    if (raw) source = wearableSourceLabel(raw);
  }

  return { bridge, source, lastSyncAt: latestSyncAt(points), cards };
}

/** Снимок из реальных локальных хранилищ (web/APK, без сети). */
export function collectDeviceSnapshot(): DeviceSnapshot {
  let availability: HealthBridgeAvailability | null = null;
  try {
    availability = getHealthBridgeAvailability();
  } catch {
    availability = null;
  }
  let history: WearableTelemetryPayload[] = [];
  try {
    history = loadWearableHistory();
  } catch {
    history = [];
  }
  let weightLog: WeightLogLike[] = [];
  try {
    weightLog = getWeightLog();
  } catch {
    weightLog = [];
  }
  let bpLog: BpDiaryEntry[] = [];
  try {
    bpLog = readDiaryEntries<BpDiaryEntry>(BP_DIARY_KEY);
  } catch {
    bpLog = [];
  }
  let sleepDiary: SleepDiaryEntry[] = [];
  try {
    sleepDiary = readDiaryEntries<SleepDiaryEntry>(SLEEP_DIARY_KEY);
  } catch {
    sleepDiary = [];
  }
  return buildDeviceSnapshot({
    bridge: bridgeFromAvailability(availability),
    daily: readWearableDaily(),
    history,
    weightLog,
    bpLog,
    sleepDiary,
  });
}

function metricValueFromPayload(payload: WearableTelemetryPayload, metricId: DeviceSeriesMetric): number | null {
  switch (metricId) {
    case 'hrv':
      return validHrv(payload.morningHRV);
    case 'rhr':
      return validRhr(payload.restingHR);
    case 'sleep':
      return validSleepHours(payload.sleepHours);
    case 'steps':
      return validSteps(payload.steps);
    default:
      return null;
  }
}

/**
 * Дневная серия значения для мини-спарклайна (последние `days` календарных дней,
 * по умолчанию 14). Дубликаты по дате схлопываются (поздняя запись побеждает),
 * невалидные значения пропускаются, результат отсортирован по дате по возрастанию.
 */
export function buildDeviceSeries(
  history: WearableTelemetryPayload[] | null | undefined,
  metricId: DeviceSeriesMetric,
  days: number = DEVICE_SERIES_DEFAULT_DAYS,
  today: string = localIsoDate(),
): DeviceSeriesPoint[] {
  const points = buildWearablePoints(null, history);
  const rawDays = Number(days);
  const win = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, Math.trunc(rawDays))) : DEVICE_SERIES_DEFAULT_DAYS;
  const refDay = isIsoDate(today) ? today : localIsoDate();
  const cutoff = shiftIsoDate(refDay, -(win - 1));
  const out: DeviceSeriesPoint[] = [];
  for (const point of points) {
    if (!point.date || point.date < cutoff || point.date > refDay) continue;
    const value = metricValueFromPayload(point.payload, metricId);
    if (value == null) continue;
    out.push({ date: point.date, value });
  }
  return out;
}

/** Серия из реальных хранилищ: история + текущий дневной срез носимого. */
export function collectDeviceSeries(
  metricId: DeviceSeriesMetric,
  days: number = DEVICE_SERIES_DEFAULT_DAYS,
  today: string = localIsoDate(),
): DeviceSeriesPoint[] {
  let history: WearableTelemetryPayload[] = [];
  try {
    history = loadWearableHistory();
  } catch {
    history = [];
  }
  const daily = readWearableDaily();
  if (!daily) return buildDeviceSeries(history, metricId, days, today);
  const date = asIsoOrNull(daily.date);
  const merged = Array.isArray(history) ? [...history] : [];
  if (date) {
    const idx = merged.findIndex((h) => h && h.date === date);
    if (idx >= 0) merged[idx] = { ...merged[idx], ...daily, date };
    else merged.push(daily);
  } else {
    merged.push(daily);
  }
  return buildDeviceSeries(merged, metricId, days, today);
}

/** Итог разбора файла тренировок для карточки импорта (без выдуманных чисел). */
export function summarizeCardioImport(result: CardioImportResult | null | undefined): CardioImportSummary {
  const entries = Array.isArray(result?.entries) ? result.entries : [];
  const format = typeof result?.format === 'string' && result.format ? result.format : 'unknown';
  let totalMinutes = 0;
  let totalKcal = 0;
  let dateFrom: string | null = null;
  let dateTo: string | null = null;
  for (const entry of entries) {
    if (!entry) continue;
    const duration = toFinite(entry.durationMin);
    if (duration != null && duration > 0) totalMinutes += duration;
    const kcal = toFinite(entry.calories);
    if (kcal != null && kcal > 0) totalKcal += kcal;
    const date = asIsoOrNull(entry.date);
    if (date) {
      if (!dateFrom || date < dateFrom) dateFrom = date;
      if (!dateTo || date > dateTo) dateTo = date;
    }
  }
  return {
    format,
    formatLabel: cardioImportFormatLabel(format),
    workouts: entries.length,
    totalMinutes: Math.round(totalMinutes),
    totalKcal: Math.round(totalKcal),
    dateFrom,
    dateTo,
    warnings: Array.isArray(result?.warnings) ? [...result.warnings] : [],
  };
}
