/**
 * health-telemetry-bridge.ts — Кросс-платформенный мост телеметрии восстановления
 * (Health Connect Android / Apple Health iOS в Capacitor + ручной/CSV-JSON импорт в Web/TG).
 *
 * Не использует статических импортов нативных npm-пакетов, чтобы Vite/Web/Windows-сборка
 * и Vitest оставались полностью независимыми от нативного SDK.
 */

import { isCapacitorNative } from './app-platform';
import { isIsoDate, localIsoDate, parseLocalIsoDate } from './local-date';

export const WEARABLE_DAILY_KEY = 'he_wearable_daily';
export const WEARABLE_HISTORY_KEY = 'he_wearable_history_v1';
export const WEARABLE_UPDATED_EVENT = 'he-wearable-updated';

/** Сегменты стадий сна хранятся не дольше последних 14 ночей (SRI считает окно 8 дней). */
export const WEARABLE_SLEEP_STAGES_MAX_NIGHTS = 14;
/** Жёсткий кап числа сегментов (≈420 × ~80 байт ≈ 34 КБ) — localStorage не раздувается. */
export const WEARABLE_SLEEP_STAGES_MAX_SEGMENTS = 420;
/** Окно хранения тренировок в истории носимого, дней. */
export const WEARABLE_WORKOUTS_MAX_DAYS = 30;
/** Жёсткий кап числа тренировок в одной записи/истории. */
export const WEARABLE_WORKOUTS_MAX_COUNT = 90;

export type WearableSource = 'manual' | 'health_connect' | 'apple_health' | 'garmin_import' | 'huawei_health';

/** Стадия сна в словаре SRI (слоты 12:00–12:00): wake | light | deep | rem. */
export type WearableSleepStage = 'wake' | 'light' | 'deep' | 'rem';

/** Нормализованный сегмент стадии сна (локальное время; поле `sleepStages`). */
export interface WearableSleepStageSegment {
  /** Локальное ISO-время начала `YYYY-MM-DDTHH:MM:SS`. */
  start: string;
  /** Локальное ISO-время конца `YYYY-MM-DDTHH:MM:SS`. */
  end: string;
  stage: WearableSleepStage;
}

/** Тренировка из Health Connect / Apple Health / экспорта (поле `workouts`). */
export interface WearableWorkout {
  type: string;
  /** Момент начала (ISO 8601 UTC). */
  start: string;
  /** Момент окончания (ISO 8601 UTC). */
  end: string;
  durationMin: number;
  activeKcal?: number;
  avgHr?: number;
  maxHr?: number;
}

/** Человекочитаемая подпись источника носимого для UI. */
export function wearableSourceLabel(source?: string | null): string {
  const raw = typeof source === 'string' ? source.trim() : '';
  if (!raw) return '—';
  switch (raw) {
    case 'manual':
      return 'Ручной ввод';
    case 'health_connect':
      return 'Health Connect';
    case 'apple_health':
      return 'Apple Health';
    case 'garmin_import':
      return 'Garmin / импорт';
    case 'huawei_health':
      return 'Huawei Health';
    default:
      return raw;
  }
}

export interface WearableTelemetryPayload {
  morningHRV?: number;
  restingHR?: number;
  /** Максимальный пульс за день/тренировку, уд/мин (опционально, вход TRIMP). */
  maxHR?: number;
  sleepHours?: number;
  steps?: number;
  date?: string;
  hrvBaseline?: number;
  source?: WearableSource;
  syncedAt?: string;
  /**
   * Сегменты стадий сна за последние ≤14 ночей (опционально).
   * Старые записи без этого поля читаются как раньше; поле необязательное.
   */
  sleepStages?: WearableSleepStageSegment[];
  /** Тренировки за последние ≤30 дней (опционально, вход TRIMP). */
  workouts?: WearableWorkout[];
}

export interface HealthBridgeAvailability {
  native: boolean;
  available: boolean;
  platform: 'android' | 'ios' | 'web';
  pluginName: string | null;
  reason?: string;
}

const KNOWN_PLUGINS = ['HealthConnect', 'CapacitorHealthkit', 'Health', 'HealthPlugin'] as const;

function getCapacitorObject(): any {
  try {
    if (typeof window === 'undefined') return null;
    return (window as unknown as { Capacitor?: any }).Capacitor ?? null;
  } catch {
    return null;
  }
}

/** Определить доступность нативного Health-плагина в текущей среде. */
export function getHealthBridgeAvailability(): HealthBridgeAvailability {
  const native = isCapacitorNative();
  const cap = getCapacitorObject();
  const rawPlatform =
    typeof cap?.getPlatform === 'function' ? String(cap.getPlatform()) : String(cap?.platform || 'web');
  const platform: 'android' | 'ios' | 'web' =
    rawPlatform === 'android' ? 'android' : rawPlatform === 'ios' ? 'ios' : 'web';

  const plugins = cap?.Plugins as Record<string, any> | undefined;
  const hasIsPluginAvailable = typeof cap?.isPluginAvailable === 'function';
  if (native && (plugins || hasIsPluginAvailable)) {
    for (const name of KNOWN_PLUGINS) {
      if (plugins?.[name] || (hasIsPluginAvailable && cap.isPluginAvailable(name))) {
        return { native: true, available: true, platform, pluginName: name };
      }
    }
  }

  return {
    native,
    available: false,
    platform,
    pluginName: null,
    reason: native
      ? 'Нативный Health-плагин не подключён в этой сборке APK — используйте ручной ввод или CSV/JSON импорт.'
      : 'Веб/Telegram режим — синхронизация через импорт экспорта Garmin/Oura/Apple Health или ручной ввод.',
  };
}

/**
 * Максимум дней скользящей истории носимого устройства.
 * Было 30 дней — мало для 90-дневных корреляций и устойчивого HRV-baseline;
 * 180 дней (~30–40 КБ localStorage при одном замере в день) покрывает окно 90+.
 */
export const WEARABLE_HISTORY_MAX_DAYS = 180;

/** Прочитать скользящую историю носимого устройства (до WEARABLE_HISTORY_MAX_DAYS дней). */
export function loadWearableHistory(): WearableTelemetryPayload[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(WEARABLE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed.filter((x) => x && typeof x === 'object') as WearableTelemetryPayload[])
      : [];
  } catch {
    return [];
  }
}

/** Вычислить персональный baseline утреннего HRV (мс) по истории (>= 2 замеров). */
export function computePersonalHrvBaseline(history: WearableTelemetryPayload[]): number | undefined {
  const vals = (Array.isArray(history) ? history : [])
    .map((h) => Number(h?.morningHRV))
    .filter((v) => Number.isFinite(v) && v >= 15 && v <= 220)
    .sort((a, b) => a - b);
  if (vals.length < 2) return undefined;
  // Усечённое среднее (отбрасываем крайние выбросы при N >= 5)
  const slice = vals.length >= 5 ? vals.slice(1, -1) : vals;
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  return Math.round(mean);
}

/** Сообщить UI-подписчикам об обновлении данных носимого устройства. */
export function notifyWearableUpdated(): void {
  try {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(WEARABLE_UPDATED_EVENT));
  } catch {
    /* SSR/test noop */
  }
}

/* ── Стадии сна и тренировки Health Connect / Apple Health ───────────────── */

const SLEEP_STAGE_NUMERIC: Record<string, WearableSleepStage> = {
  '1': 'wake',
  '2': 'light',
  '3': 'wake',
  '4': 'light',
  '5': 'deep',
  '6': 'rem',
};

const SLEEP_MINUTES_PER_DAY = 1440;
const NOON_MS = 12 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const MAX_WORKOUT_DURATION_MIN = 24 * 60;

/**
 * Нормализовать стадию сна к словарю SRI (`wake | light | deep | rem`).
 * Числовые коды Health Connect SleepStage: 1 awake, 2 sleeping, 3 out_of_bed,
 * 4 light, 5 deep, 6 rem; 0 unknown — пропуск (как в `evening-sleep.engine.ts`).
 */
export function normalizeWearableSleepStage(raw: unknown): WearableSleepStage | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return SLEEP_STAGE_NUMERIC[String(Math.trunc(raw))] ?? null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return SLEEP_STAGE_NUMERIC[String(Number(trimmed))] ?? null;
  const compact = trimmed.replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
  if (/^rem\b|rapid eye movement|быстр/.test(compact)) return 'rem';
  if (/\bdeep\b|\bsws\b|slow wave|\bn3\b|глубок/.test(compact)) return 'deep';
  if (/\blight\b|\bcore\b|\bn1\b|\bn2\b|sleeping|\bsleep\b|лёгк|легк/.test(compact)) return 'light';
  if (/\bawake\b|\bwake\b|wakefulness|out of bed|бодрств/.test(compact)) return 'wake';
  return null;
}

function finiteNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toEpochMs(raw: unknown): number | null {
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return null;
    if (/^\d{10,16}$/.test(s)) {
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Локальное `YYYY-MM-DDTHH:MM:SS` без зоны (Date.parse трактует его как локальное время). */
function formatLocalDateTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(
    d.getMinutes(),
  )}:${pad2(d.getSeconds())}`;
}

/**
 * Дата «ночи» для окна 12:00–12:00: полдень, следующий за концом сегмента.
 * `endMs - 1` относит сегмент, заканчивающийся ровно в 12:00, к той же ночи.
 */
function sleepStageNightDate(endMs: number): string {
  return localIsoDate(new Date(endMs - 1 + NOON_MS));
}

interface RawSleepSegment {
  startMs: number;
  endMs: number;
  stage: WearableSleepStage;
}

function readSleepSegmentRecord(item: unknown): RawSleepSegment | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  const startMs = toEpochMs(rec.start ?? rec.startTime ?? rec.startDate);
  const endMs = toEpochMs(rec.end ?? rec.endTime ?? rec.endDate);
  const stage = normalizeWearableSleepStage(rec.stage ?? rec.sleepStage ?? rec.stageType ?? rec.kind);
  if (startMs === null || endMs === null || stage === null) return null;
  if (!(endMs > startMs) || endMs - startMs > DAY_MS) return null;
  return { startMs, endMs, stage };
}

/** Готовый минутный массив 12:00–12:00 (`SriNight.minutes`) → сегменты стадий. */
function sleepSegmentsFromMinutes(dateRaw: unknown, minutes: readonly unknown[]): RawSleepSegment[] {
  const date = typeof dateRaw === 'string' ? dateRaw.trim().slice(0, 10) : '';
  if (!isIsoDate(date)) return [];
  const base = parseLocalIsoDate(date);
  if (!base) return [];
  const baseMs = base.getTime() - NOON_MS;
  const limit = Math.min(minutes.length, SLEEP_MINUTES_PER_DAY);
  const out: RawSleepSegment[] = [];
  let runStage: WearableSleepStage | null = null;
  let runStart = 0;
  const flush = (endIndex: number): void => {
    if (runStage !== null && endIndex > runStart) {
      out.push({
        startMs: baseMs + runStart * 60000,
        endMs: baseMs + endIndex * 60000,
        stage: runStage,
      });
    }
    runStage = null;
  };
  for (let i = 0; i < limit; i += 1) {
    const stage = normalizeWearableSleepStage(minutes[i]);
    if (stage === null) {
      flush(i);
      continue;
    }
    if (runStage === null) {
      runStage = stage;
      runStart = i;
    } else if (stage !== runStage) {
      flush(i);
      runStage = stage;
      runStart = i;
    }
  }
  flush(limit);
  return out;
}

function collectRawSleepSegments(input: unknown, out: RawSleepSegment[], depth = 0): void {
  if (depth > 3 || !input || typeof input !== 'object') return;
  if (Array.isArray(input)) {
    for (const item of input) collectRawSleepSegments(item, out, depth);
    return;
  }
  const rec = input as Record<string, unknown>;
  if (Array.isArray(rec.stages)) {
    for (const st of rec.stages) {
      const seg = readSleepSegmentRecord(st);
      if (seg) out.push(seg);
    }
    return;
  }
  if (Array.isArray(rec.sleepStages)) {
    collectRawSleepSegments(rec.sleepStages, out, depth + 1);
    return;
  }
  if (Array.isArray(rec.minutes)) {
    out.push(...sleepSegmentsFromMinutes(rec.date ?? rec.day, rec.minutes));
    return;
  }
  const seg = readSleepSegmentRecord(rec);
  if (seg) out.push(seg);
}

/**
 * Ограничить сегменты стадий: только последние `maxNights` (14) ночей и не больше
 * `maxSegments` (420) сегментов. Валидирует и нормализует время к локальному ISO.
 */
export function capSleepStageSegments(
  segments: readonly WearableSleepStageSegment[] | null | undefined,
  opts?: { maxNights?: number; maxSegments?: number },
): WearableSleepStageSegment[] {
  if (!Array.isArray(segments)) return [];
  const maxNightsRaw = opts?.maxNights;
  const maxNights =
    typeof maxNightsRaw === 'number' && Number.isFinite(maxNightsRaw) && maxNightsRaw > 0
      ? Math.max(1, Math.floor(maxNightsRaw))
      : WEARABLE_SLEEP_STAGES_MAX_NIGHTS;
  const maxSegmentsRaw = opts?.maxSegments;
  const maxSegments =
    typeof maxSegmentsRaw === 'number' && Number.isFinite(maxSegmentsRaw) && maxSegmentsRaw > 0
      ? Math.max(1, Math.floor(maxSegmentsRaw))
      : WEARABLE_SLEEP_STAGES_MAX_SEGMENTS;

  const seen = new Set<string>();
  const list: Array<{ startMs: number; endMs: number; night: string; seg: WearableSleepStageSegment }> = [];
  for (const raw of segments) {
    if (!raw || typeof raw !== 'object') continue;
    const stage = normalizeWearableSleepStage(raw.stage);
    const startMs = toEpochMs(raw.start);
    const endMs = toEpochMs(raw.end);
    if (stage === null || startMs === null || endMs === null) continue;
    if (!(endMs > startMs) || endMs - startMs > DAY_MS) continue;
    const startSec = Math.floor(startMs / 1000) * 1000;
    const endSec = Math.ceil(endMs / 1000) * 1000;
    const seg: WearableSleepStageSegment = {
      start: formatLocalDateTime(startSec),
      end: formatLocalDateTime(endSec),
      stage,
    };
    const key = `${seg.start}|${seg.end}|${seg.stage}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ startMs: startSec, endMs: endSec, night: sleepStageNightDate(endMs), seg });
  }
  if (list.length === 0) return [];
  list.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const nights = [...new Set(list.map((x) => x.night))].sort((a, b) => a.localeCompare(b));
  const keepNights = new Set(nights.slice(-maxNights));
  let kept = list.filter((x) => keepNights.has(x.night));
  if (kept.length > maxSegments) kept = kept.slice(-maxSegments);
  return kept.map((x) => x.seg);
}

/**
 * Разобрать сессии Health Connect со стадиями (`stages: [{start|startTime, end|endTime, stage}]`),
 * плоские сегменты `{start, end, stage}` и готовые минутные массивы `{date, minutes}` (12:00–12:00).
 * Невалидные записи пропускаются; результат ограничен 14 ночами и капом сегментов.
 */
export function parseWearableSleepStages(
  input: unknown,
  opts?: { maxNights?: number; maxSegments?: number },
): WearableSleepStageSegment[] {
  const raw: RawSleepSegment[] = [];
  collectRawSleepSegments(input, raw);
  if (raw.length === 0) return [];
  const segments: WearableSleepStageSegment[] = [];
  for (const seg of raw) {
    const startSec = Math.floor(seg.startMs / 1000) * 1000;
    const endSec = Math.ceil(seg.endMs / 1000) * 1000;
    if (!(endSec > startSec)) continue;
    segments.push({
      start: formatLocalDateTime(startSec),
      end: formatLocalDateTime(endSec),
      stage: seg.stage,
    });
  }
  return capSleepStageSegments(segments, opts);
}

function normalizeWorkoutHr(raw: unknown): number | undefined {
  const n = finiteNumber(raw);
  if (n === null || n < 30 || n > 250) return undefined;
  return Math.round(n);
}

interface ParsedWorkout {
  startMs: number;
  endMs: number;
  workout: WearableWorkout;
}

function readWorkoutRecord(raw: unknown): ParsedWorkout | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const startMs = toEpochMs(rec.start ?? rec.startTime ?? rec.startDate ?? rec.beginDate);
  if (startMs === null) return null;
  const endRaw = toEpochMs(rec.end ?? rec.endTime ?? rec.endDate);
  const durationRaw = finiteNumber(rec.durationMin ?? rec.durationMinutes ?? rec.activeDurationMin);
  let endMs: number | null = endRaw !== null && endRaw > startMs ? endRaw : null;
  let durationMin: number | null =
    durationRaw !== null && durationRaw > 0 && durationRaw <= MAX_WORKOUT_DURATION_MIN ? durationRaw : null;
  if (endMs === null && durationMin !== null) endMs = startMs + Math.round(durationMin * 60000);
  if (durationMin === null && endMs !== null) {
    const diffMin = (endMs - startMs) / 60000;
    if (diffMin > 0 && diffMin <= MAX_WORKOUT_DURATION_MIN) durationMin = diffMin;
  }
  if (endMs === null || durationMin === null) return null;
  if (!(endMs > startMs) || endMs - startMs > MAX_WORKOUT_DURATION_MIN * 60000) return null;
  durationMin = Math.round(durationMin * 10) / 10;
  if (!(durationMin > 0)) return null;

  const rawType = rec.type ?? rec.exerciseType ?? rec.activityType ?? rec.workoutType ?? rec.title ?? rec.name;
  let type = 'workout';
  if (typeof rawType === 'string' && rawType.trim()) type = rawType.trim().slice(0, 80);
  else if (typeof rawType === 'number' && Number.isFinite(rawType)) type = String(Math.trunc(rawType));

  const workout: WearableWorkout = {
    type,
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
    durationMin,
  };
  const nestedHr =
    rec.heartRate && typeof rec.heartRate === 'object' && !Array.isArray(rec.heartRate)
      ? (rec.heartRate as Record<string, unknown>)
      : null;
  const avgHr = normalizeWorkoutHr(
    rec.avgHr ??
      rec.averageHeartRate ??
      rec.avgHeartRate ??
      rec.meanHeartRate ??
      rec.heartRateAvg ??
      nestedHr?.avg ??
      nestedHr?.average ??
      nestedHr?.mean,
  );
  if (avgHr !== undefined) workout.avgHr = avgHr;
  const maxHr = normalizeWorkoutHr(rec.maxHr ?? rec.maxHeartRate ?? rec.heartRateMax ?? nestedHr?.max);
  if (maxHr !== undefined) workout.maxHr = maxHr;
  const kcal = finiteNumber(
    rec.activeKcal ?? rec.activeCalories ?? rec.calories ?? rec.totalCalories ?? rec.energyKcal,
  );
  if (kcal !== null && kcal >= 0 && kcal <= 20000) workout.activeKcal = Math.round(kcal);
  return { startMs, endMs, workout };
}

/**
 * Ограничить тренировки: только последние `maxDays` (30) дней относительно `now`
 * и не больше `maxCount` (90). Валидирует поля и сортирует по началу.
 */
export function capWearableWorkouts(
  workouts: readonly WearableWorkout[] | null | undefined,
  opts?: { now?: Date | number | string | null; maxDays?: number; maxCount?: number },
): WearableWorkout[] {
  if (!Array.isArray(workouts)) return [];
  const maxDaysRaw = opts?.maxDays;
  const maxDays =
    typeof maxDaysRaw === 'number' && Number.isFinite(maxDaysRaw) && maxDaysRaw > 0
      ? Math.max(1, Math.floor(maxDaysRaw))
      : WEARABLE_WORKOUTS_MAX_DAYS;
  const maxCountRaw = opts?.maxCount;
  const maxCount =
    typeof maxCountRaw === 'number' && Number.isFinite(maxCountRaw) && maxCountRaw > 0
      ? Math.max(1, Math.floor(maxCountRaw))
      : WEARABLE_WORKOUTS_MAX_COUNT;
  const nowRaw = opts?.now;
  const nowMs = nowRaw == null ? null : toEpochMs(nowRaw);
  const referenceMs = nowMs ?? Date.now();
  const cutoffMs = referenceMs - maxDays * DAY_MS;

  const seen = new Set<string>();
  const list: Array<{ startMs: number; workout: WearableWorkout }> = [];
  for (const raw of workouts) {
    if (!raw || typeof raw !== 'object') continue;
    const startMs = toEpochMs(raw.start);
    const endMs = toEpochMs(raw.end);
    if (startMs === null || endMs === null || !(endMs > startMs)) continue;
    if (endMs - startMs > MAX_WORKOUT_DURATION_MIN * 60000) continue;
    if (startMs < cutoffMs) continue;
    const durationRaw = finiteNumber(raw.durationMin);
    const durationMin =
      durationRaw !== null && durationRaw > 0 && durationRaw <= MAX_WORKOUT_DURATION_MIN
        ? Math.round(durationRaw * 10) / 10
        : Math.round(((endMs - startMs) / 60000) * 10) / 10;
    if (!(durationMin > 0)) continue;
    const type = typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim().slice(0, 80) : 'workout';
    const workout: WearableWorkout = {
      type,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      durationMin,
    };
    const avgHr = normalizeWorkoutHr(raw.avgHr);
    if (avgHr !== undefined) workout.avgHr = avgHr;
    const maxHr = normalizeWorkoutHr(raw.maxHr);
    if (maxHr !== undefined) workout.maxHr = maxHr;
    const kcal = finiteNumber(raw.activeKcal);
    if (kcal !== null && kcal >= 0 && kcal <= 20000) workout.activeKcal = Math.round(kcal);
    const key = `${workout.start}|${workout.end}|${workout.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ startMs, workout });
  }
  list.sort((a, b) => a.startMs - b.startMs);
  return list.slice(-maxCount).map((x) => x.workout);
}

/**
 * Разобрать тренировки `{ type, start, end, durationMin, activeKcal?, avgHr?, maxHr? }`
 * (Health Connect ExerciseSession, Apple Health workout, JSON-импорт / `{ workouts: [...] }`).
 * Невалидные записи пропускаются; результат ограничен последними 30 днями.
 */
export function parseWearableWorkouts(
  input: unknown,
  opts?: { now?: Date | number | string | null; maxDays?: number; maxCount?: number },
): WearableWorkout[] {
  const collected: WearableWorkout[] = [];
  const visit = (value: unknown, depth: number): void => {
    if (depth > 3 || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    const rec = value as Record<string, unknown>;
    if (Array.isArray(rec.workouts)) {
      visit(rec.workouts, depth + 1);
      return;
    }
    const parsed = readWorkoutRecord(rec);
    if (parsed) collected.push(parsed.workout);
  };
  visit(input, 0);
  if (collected.length === 0) return [];
  return capWearableWorkouts(collected, opts);
}

/** Санитизация опциональных полей payload перед записью (капы сна/тренировок, maxHR). */
function sanitizeWearablePayload(data: WearableTelemetryPayload, referenceDate: string): WearableTelemetryPayload {
  const out: WearableTelemetryPayload = { ...data };
  if ('sleepStages' in out) {
    const stages = Array.isArray(out.sleepStages) ? capSleepStageSegments(out.sleepStages) : [];
    if (stages.length > 0) out.sleepStages = stages;
    else delete out.sleepStages;
  }
  if ('workouts' in out) {
    const refDate = isIsoDate(referenceDate) ? referenceDate : localIsoDate();
    const parsedRef = parseLocalIsoDate(refDate);
    const refMs = parsedRef ? parsedRef.getTime() + NOON_MS : Date.now();
    const workouts = Array.isArray(out.workouts) ? capWearableWorkouts(out.workouts, { now: refMs }) : [];
    if (workouts.length > 0) out.workouts = workouts;
    else delete out.workouts;
  }
  if ('maxHR' in out) {
    if (typeof out.maxHR !== 'number' || !Number.isFinite(out.maxHR) || out.maxHR < 30 || out.maxHR > 250) {
      delete out.maxHR;
    } else {
      out.maxHR = Math.round(out.maxHR);
    }
  }
  return out;
}

/**
 * Оставить сегменты стадий сна только за последние 14 ночей и не больше капа
 * сегментов во всей истории; у старых записей поле `sleepStages` удаляется,
 * остальные поля не трогаются.
 */
function pruneSleepStagesInHistory(history: WearableTelemetryPayload[]): void {
  const perEntry: Array<Array<{ seg: WearableSleepStageSegment; night: string }>> = [];
  const nightCounts = new Map<string, number>();
  let total = 0;
  for (const entry of history) {
    const list: Array<{ seg: WearableSleepStageSegment; night: string }> = [];
    const rawStages = entry && typeof entry === 'object' ? entry.sleepStages : undefined;
    if (Array.isArray(rawStages)) {
      for (const seg of rawStages) {
        if (!seg || typeof seg !== 'object') continue;
        const stage = normalizeWearableSleepStage(seg.stage);
        const startMs = toEpochMs(seg.start);
        const endMs = toEpochMs(seg.end);
        if (stage === null || startMs === null || endMs === null) continue;
        if (!(endMs > startMs) || endMs - startMs > DAY_MS) continue;
        const night = sleepStageNightDate(endMs);
        list.push({ seg: { start: seg.start, end: seg.end, stage }, night });
        nightCounts.set(night, (nightCounts.get(night) ?? 0) + 1);
      }
    }
    perEntry.push(list);
    total += list.length;
  }
  if (total === 0) {
    for (const entry of history) {
      if (entry && 'sleepStages' in entry) delete entry.sleepStages;
    }
    return;
  }
  const nights = [...nightCounts.keys()].sort((a, b) => a.localeCompare(b));
  const keepNights = new Set(nights.slice(-WEARABLE_SLEEP_STAGES_MAX_NIGHTS));
  let keptTotal = 0;
  for (const n of keepNights) keptTotal += nightCounts.get(n) ?? 0;
  for (const n of nights) {
    if (keptTotal <= WEARABLE_SLEEP_STAGES_MAX_SEGMENTS) break;
    if (!keepNights.has(n)) continue;
    keepNights.delete(n);
    keptTotal -= nightCounts.get(n) ?? 0;
  }
  history.forEach((entry, idx) => {
    if (!entry || !('sleepStages' in entry)) return;
    const kept = perEntry[idx].filter((x) => keepNights.has(x.night)).map((x) => x.seg);
    if (kept.length > 0) entry.sleepStages = kept;
    else delete entry.sleepStages;
  });
}

/** Сохранить дневные данные носимого устройства, обновить историю и baseline HRV. */
export function saveWearableDaily(
  data: WearableTelemetryPayload | null,
  opts?: { appendHistory?: boolean },
): WearableTelemetryPayload | null {
  try {
    if (typeof localStorage === 'undefined') return data;
    if (!data || Object.keys(data).length === 0) {
      localStorage.removeItem(WEARABLE_DAILY_KEY);
      notifyWearableUpdated();
      return null;
    }

    const iso = data.date || localIsoDate();
    const prepared = sanitizeWearablePayload(data, iso);
    let history = loadWearableHistory();
    if (opts?.appendHistory !== false) {
      const idx = history.findIndex((h) => h.date === iso);
      const entry: WearableTelemetryPayload = { ...prepared, date: iso };
      if (idx >= 0) history[idx] = { ...history[idx], ...entry };
      else history.push(entry);
      history = history
        .slice()
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
        .slice(-WEARABLE_HISTORY_MAX_DAYS);
      pruneSleepStagesInHistory(history);
      localStorage.setItem(WEARABLE_HISTORY_KEY, JSON.stringify(history));
    }

    const computedBaseline = computePersonalHrvBaseline(history);
    const enriched: WearableTelemetryPayload = {
      ...prepared,
      date: iso,
      ...(prepared.hrvBaseline != null
        ? { hrvBaseline: prepared.hrvBaseline }
        : computedBaseline != null
          ? { hrvBaseline: computedBaseline }
          : {}),
      syncedAt: prepared.syncedAt || new Date().toISOString(),
    };

    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify(enriched));
    notifyWearableUpdated();
    return enriched;
  } catch {
    return data;
  }
}

/**
 * Разобрать экспортированный JSON или CSV (Garmin / Apple Health / Huawei Health / Oura / Whoop)
 * с колонками `date,hrv,rhr,sleep,steps` в массив записей и последний актуальный замер.
 * Источник по умолчанию — `garmin_import` (обратная совместимость импорта).
 */
export function parseWearableImportText(
  rawText: string,
  opts?: { source?: WearableSource },
): {
  daily: WearableTelemetryPayload | null;
  importedDays: WearableTelemetryPayload[];
} {
  const txt = String(rawText || '').trim();
  if (!txt) return { daily: null, importedDays: [] };
  const importSource: WearableSource = opts?.source ?? 'garmin_import';

  const normalizeRow = (obj: Record<string, any>): WearableTelemetryPayload | null => {
    const rec = obj as Record<string, unknown>;
    const hrv = Number(obj.morningHRV ?? obj.hrv ?? obj.hrvMs ?? obj.rmssd);
    const rhr = Number(obj.restingHR ?? obj.rhr ?? obj.restingHeartRate);
    const sleep = Number(obj.sleepHours ?? obj.sleep ?? obj.sleepDurationHours);
    const steps = Number(obj.steps ?? obj.stepCount);
    const dateRaw = obj.date ?? obj.day ?? obj.calendarDate;
    const rawDate = typeof dateRaw === 'string' && dateRaw.length >= 10 ? dateRaw.slice(0, 10) : null;
    const refParsed = rawDate && isIsoDate(rawDate) ? parseLocalIsoDate(rawDate) : null;
    const refNow = refParsed ? refParsed.getTime() + NOON_MS : null;
    const stagesInput = Array.isArray(rec.sleepStages)
      ? rec.sleepStages
      : Array.isArray(rec.sleepSessions)
        ? rec.sleepSessions
        : Array.isArray(rec.stages)
          ? [rec]
          : Array.isArray(rec.minutes)
            ? [rec]
            : null;
    const sleepStages = stagesInput ? parseWearableSleepStages(stagesInput) : [];
    const workouts = parseWearableWorkouts(rec.workouts, { now: refNow });
    let dateIso = rawDate;
    if (!dateIso) {
      const lastStage = sleepStages[sleepStages.length - 1];
      const stageEndMs = lastStage ? toEpochMs(lastStage.end) : null;
      const lastWorkout = workouts[workouts.length - 1];
      const workoutStartMs = lastWorkout ? toEpochMs(lastWorkout.start) : null;
      if (stageEndMs !== null) dateIso = localIsoDate(new Date(stageEndMs));
      else if (workoutStartMs !== null) dateIso = localIsoDate(new Date(workoutStartMs));
      else dateIso = localIsoDate();
    }
    const out: WearableTelemetryPayload = { date: dateIso, source: importSource };
    if (Number.isFinite(hrv) && hrv >= 10 && hrv <= 240) out.morningHRV = Math.round(hrv);
    if (Number.isFinite(rhr) && rhr >= 30 && rhr <= 140) out.restingHR = Math.round(rhr);
    if (Number.isFinite(sleep) && sleep > 0 && sleep <= 20) out.sleepHours = Math.round(sleep * 10) / 10;
    if (Number.isFinite(steps) && steps >= 0) out.steps = Math.round(steps);
    const maxHr = finiteNumber(rec.maxHR ?? rec.hrMax ?? rec.maxHeartRate);
    if (maxHr !== null && maxHr >= 30 && maxHr <= 250) out.maxHR = Math.round(maxHr);
    if (sleepStages.length > 0) out.sleepStages = sleepStages;
    if (workouts.length > 0) out.workouts = workouts;
    if (
      out.morningHRV == null &&
      out.restingHR == null &&
      out.sleepHours == null &&
      out.steps == null &&
      out.maxHR == null &&
      !out.sleepStages &&
      !out.workouts
    ) {
      return null;
    }
    return out;
  };

  if (txt.startsWith('{') || txt.startsWith('[')) {
    try {
      const parsed = JSON.parse(txt);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const rows = arr.map(normalizeRow).filter(Boolean) as WearableTelemetryPayload[];
      const sorted = rows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      return { daily: sorted[sorted.length - 1] ?? null, importedDays: sorted };
    } catch {
      return { daily: null, importedDays: [] };
    }
  }

  // CSV parse
  const lines = txt
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { daily: null, importedDays: [] };
  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  const importedDays: WearableTelemetryPayload[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim());
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] ?? '';
    });
    const norm = normalizeRow({
      date: rec.date ?? rec.day ?? rec['дата'],
      morningHRV: rec.morninghrv ?? rec.hrv ?? rec.rmssd ?? rec.hrv_ms,
      restingHR: rec.restinghr ?? rec.rhr ?? rec.resting_hr ?? rec['пульс'],
      sleepHours: rec.sleephours ?? rec.sleep ?? rec.sleep_hours ?? rec['сон'],
      steps: rec.steps ?? rec['шаги'],
      maxHR: rec.maxhr ?? rec.hrmax ?? rec.max_hr ?? rec.maxheartrate ?? rec['пульс макс'],
    });
    if (norm) importedDays.push(norm);
  }
  const sorted = importedDays.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { daily: sorted[sorted.length - 1] ?? null, importedDays: sorted };
}

export interface HealthWeightExportResult {
  ok: boolean;
  saved: number;
  failed: number;
  total: number;
  message: string;
}

/**
 * Записать замеры веса (кг) в Health Connect / Apple Health через
 * `@capgo/capacitor-health` (`requestAuthorization({write:['weight']})` +
 * `saveSample({dataType:'weight', unit:'kilogram'})`). Только по явному
 * действию пользователя; при отсутствии плагина/права/API — честный отказ,
 * без имитации. Запись самих тренировок плагин не экспонирует (только
 * чтение workouts) — она не имитируется.
 */
const WEIGHT_EXPORTED_KEY = 'he_health_weight_exported_v1';

/** Уже успешно выгруженные в Health замеры (`дата|кг`) — чтобы повторный тап не дублировал записи. */
function readWeightExported(): Record<string, 1> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(WEIGHT_EXPORTED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, 1> = {};
    for (const k of Object.keys(parsed).slice(-4000)) out[k] = 1;
    return out;
  } catch {
    return {};
  }
}

function writeWeightExported(map: Record<string, 1>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const keys = Object.keys(map).slice(-4000);
    const out: Record<string, 1> = {};
    for (const k of keys) out[k] = 1;
    localStorage.setItem(WEIGHT_EXPORTED_KEY, JSON.stringify(out));
  } catch {
    /* маркер необязателен: при квоте просто не запомним */
  }
}

export async function exportWeightToHealth(
  entries: Array<{ date: string; weight: number }>,
  opts?: { max?: number },
): Promise<HealthWeightExportResult> {
  const avail = getHealthBridgeAvailability();
  const list = (Array.isArray(entries) ? entries : [])
    .map((e) => ({
      date: String(e?.date ?? '').slice(0, 10),
      weight: Math.round((Number(e?.weight) || 0) * 10) / 10,
    }))
    // Настоящая календарная дата (2026-02-31 не должен уехать в 3 марта).
    .filter((e) => isIsoDate(e.date) && e.weight > 0 && e.weight < 500)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-Math.max(1, Math.min(730, Math.round(Number(opts?.max) || 365))));
  if (list.length === 0) {
    return { ok: false, saved: 0, failed: 0, total: 0, message: 'Нет валидных замеров веса для выгрузки.' };
  }
  if (!avail.available || !avail.pluginName) {
    return {
      ok: false,
      saved: 0,
      failed: 0,
      total: list.length,
      message: avail.reason || 'Health-плагин недоступен — выгрузка веса возможна только в APK.',
    };
  }
  try {
    const cap = getCapacitorObject();
    let plugin = cap?.Plugins?.[avail.pluginName];
    if (!plugin && avail.pluginName === 'Health') {
      try {
        const mod = await import('@capgo/capacitor-health');
        plugin = mod?.Health;
      } catch {
        plugin = null;
      }
    }
    if (!plugin || typeof plugin.saveSample !== 'function') {
      return {
        ok: false,
        saved: 0,
        failed: 0,
        total: list.length,
        message: `Плагин ${avail.pluginName} не экспортирует запись sample — выгрузка веса недоступна.`,
      };
    }
    if (typeof plugin.requestAuthorization === 'function') {
      const auth = await plugin.requestAuthorization({ read: [], write: ['weight'] });
      const denied = Array.isArray(auth?.writeDenied) && auth.writeDenied.includes('weight');
      if (denied) {
        return {
          ok: false,
          saved: 0,
          failed: 0,
          total: list.length,
          message: 'Нет разрешения на запись веса в Health — разрешите в настройках здоровья.',
        };
      }
    }
    // Повторный тап не дублирует уже выгруженные замеры (у saveSample нет
    // clientRecordId — дедуп держим на своей стороне по «дата|кг»).
    const exported = readWeightExported();
    const pending = list.filter((e) => !exported[`${e.date}|${e.weight}`]);
    if (pending.length === 0) {
      return {
        ok: true,
        saved: 0,
        failed: 0,
        total: 0,
        message: `Все замеры веса уже выгружены в Health ранее (${list.length}) — повторно не записываю.`,
      };
    }
    let saved = 0;
    let failed = 0;
    for (const e of pending) {
      try {
        const iso = new Date(`${e.date}T12:00:00`).toISOString();
        await plugin.saveSample({
          dataType: 'weight',
          value: e.weight,
          unit: 'kilogram',
          startDate: iso,
          endDate: iso,
        });
        saved += 1;
        exported[`${e.date}|${e.weight}`] = 1;
      } catch {
        failed += 1;
      }
    }
    if (saved > 0) writeWeightExported(exported);
    const skipped = list.length - pending.length;
    return {
      ok: saved > 0,
      saved,
      failed,
      total: pending.length,
      message:
        saved > 0
          ? `Выгружено в Health: ${saved} из ${pending.length} замеров веса${failed > 0 ? `, не удалось ${failed}` : ''}${
              skipped > 0 ? ` (${skipped} уже были выгружены ранее)` : ''
            }.`
          : `Не удалось выгрузить вес в Health (${pending.length} замеров).`,
    };
  } catch (err) {
    return {
      ok: false,
      saved: 0,
      failed: 0,
      total: list.length,
      message: `Ошибка выгрузки веса в Health: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

const HUAWEI_PACKAGE_FIELDS = ['sourceId', 'packageName', 'origin'] as const;
const HUAWEI_SOFT_FIELDS = ['sourceName', 'source', 'appName', 'deviceName', 'manufacturer'] as const;

/**
 * Пакет-источник записи (`sourceId`/`packageName`/`origin` или `metadata.dataOrigin`)
 * авторитетнее `sourceName`: плагин подставляет в `sourceName` производителя+модель
 * устройства, поэтому на телефоне Huawei данные другого приложения (Garmin и т.п.)
 * выглядели бы как «HUAWEI …». Возвращает true/false или null, если пакета нет.
 */
function packageHuaweiVerdict(obj: Record<string, unknown> | null | undefined): boolean | null {
  if (!obj || typeof obj !== 'object') return null;
  for (const field of HUAWEI_PACKAGE_FIELDS) {
    const value = obj[field];
    if (typeof value === 'string' && value.trim()) {
      return value.toLowerCase().includes('huawei');
    }
  }
  const nested = obj.dataOrigin;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    return packageHuaweiVerdict(nested as Record<string, unknown>);
  }
  return null;
}

function objectSoftMentionsHuawei(obj: Record<string, unknown> | null | undefined): boolean {
  if (!obj || typeof obj !== 'object') return false;
  for (const field of HUAWEI_SOFT_FIELDS) {
    const value = obj[field];
    if (typeof value === 'string' && value.toLowerCase().includes('huawei')) return true;
  }
  return false;
}

/**
 * Проверить, указывает ли запись/сэмпл Health Connect на источник Huawei
 * (Huawei Health / HUAWEI WATCH / com.huawei.health), включая вложенный `metadata`.
 * Если пакет-источник есть и он не Huawei — запись не считается Huawei-источником
 * (Huawei-телефон с чужим приложением не должен красить день как Huawei Health).
 * `deviceType` намеренно не учитывается: часы/браслет могут быть любого бренда.
 */
function isHuaweiHealthRecord(record: unknown): boolean {
  if (!record || typeof record !== 'object') return false;
  const rec = record as Record<string, unknown>;
  const metadata =
    rec.metadata && typeof rec.metadata === 'object' && !Array.isArray(rec.metadata)
      ? (rec.metadata as Record<string, unknown>)
      : null;
  const pkgVerdict = packageHuaweiVerdict(rec) ?? (metadata ? packageHuaweiVerdict(metadata) : null);
  if (pkgVerdict !== null) return pkgVerdict;
  if (objectSoftMentionsHuawei(rec)) return true;
  return metadata ? objectSoftMentionsHuawei(metadata) : false;
}

function recordsHaveHuaweiOrigin(records: unknown[]): boolean {
  return (Array.isArray(records) ? records : []).some((r) => isHuaweiHealthRecord(r));
}

/**
 * Попытаться синхронизировать телеметрию через нативный Capacitor Health-плагин.
 * При недоступности плагина возвращает понятный статус без выброса исключений.
 */
export async function syncNativeHealthTelemetry(): Promise<{
  ok: boolean;
  source: WearableSource | 'none';
  data?: WearableTelemetryPayload | null;
  message: string;
}> {
  const avail = getHealthBridgeAvailability();
  if (!avail.available || !avail.pluginName) {
    return {
      ok: false,
      source: 'none',
      message: avail.reason || 'Нативная синхронизация недоступна на текущей платформе.',
    };
  }

  try {
    const cap = getCapacitorObject();
    let plugin = cap?.Plugins?.[avail.pluginName];
    if (!plugin && avail.pluginName === 'Health') {
      try {
        const mod = await import('@capgo/capacitor-health');
        plugin = mod?.Health;
      } catch {
        plugin = null;
      }
    }
    if (!plugin) {
      return { ok: false, source: 'none', message: `Плагин ${avail.pluginName} не найден в Capacitor.Plugins.` };
    }

    const end = new Date();
    const start = new Date(end.getTime() - 24 * 3600 * 1000);
    let huaweiDetected = false;
    const collected: Partial<WearableTelemetryPayload> = {};

    // 1. Android Health Connect (`readRecords({ type, timeRangeFilter })`)
    if (typeof plugin.readRecords === 'function') {
      const tr = { type: 'between', startTime: start.toISOString(), endTime: end.toISOString() };
      const safeRecords = async (type: string): Promise<any[]> => {
        try {
          const out = await plugin.readRecords({ type, timeRangeFilter: tr });
          return Array.isArray(out?.records) ? out.records : Array.isArray(out) ? out : [];
        } catch {
          return [];
        }
      };
      const [hrvRecs, rhrRecs, sleepRecs, stepRecs, hrRecs, workoutRecs] = await Promise.all([
        safeRecords('HeartRateVariabilityRmssd'),
        safeRecords('RestingHeartRate'),
        safeRecords('SleepSession'),
        safeRecords('Steps'),
        safeRecords('HeartRate'),
        safeRecords('ExerciseSession'),
      ]);
      if (
        recordsHaveHuaweiOrigin(hrvRecs) ||
        recordsHaveHuaweiOrigin(rhrRecs) ||
        recordsHaveHuaweiOrigin(sleepRecs) ||
        recordsHaveHuaweiOrigin(stepRecs) ||
        recordsHaveHuaweiOrigin(hrRecs) ||
        recordsHaveHuaweiOrigin(workoutRecs)
      ) {
        huaweiDetected = true;
      }
      const lastHrv = hrvRecs[hrvRecs.length - 1];
      const hrvVal = Number(lastHrv?.heartRateVariabilityMillis ?? lastHrv?.rmssd ?? lastHrv?.value);
      if (Number.isFinite(hrvVal) && hrvVal > 0) collected.morningHRV = Math.round(hrvVal);
      const lastRhr = rhrRecs[rhrRecs.length - 1];
      const rhrVal = Number(lastRhr?.beatsPerMinute ?? lastRhr?.bpm ?? lastRhr?.value);
      if (Number.isFinite(rhrVal) && rhrVal > 0) collected.restingHR = Math.round(rhrVal);
      if (sleepRecs.length > 0) {
        const ms = sleepRecs.reduce((sum, r) => {
          const sMs = Date.parse(String(r?.startTime || ''));
          const eMs = Date.parse(String(r?.endTime || ''));
          return Number.isFinite(sMs) && Number.isFinite(eMs) && eMs > sMs ? sum + (eMs - sMs) : sum;
        }, 0);
        if (ms > 0) collected.sleepHours = Math.round((ms / 3600000) * 10) / 10;
      }
      const sleepStages = parseWearableSleepStages(sleepRecs);
      if (sleepStages.length > 0) collected.sleepStages = sleepStages;
      const workouts = parseWearableWorkouts(workoutRecs, { now: end });
      if (workouts.length > 0) collected.workouts = workouts;
      const maxHrVal = hrRecs.reduce((max, r) => {
        const v = Number(r?.beatsPerMinute ?? r?.bpm ?? r?.value);
        return Number.isFinite(v) && v >= 30 && v <= 250 && v > max ? v : max;
      }, 0);
      if (maxHrVal > 0) collected.maxHR = Math.round(maxHrVal);
      if (stepRecs.length > 0) {
        const stSum = stepRecs.reduce((sum, r) => sum + (Number(r?.count ?? r?.steps ?? 0) || 0), 0);
        if (stSum > 0) collected.steps = Math.round(stSum);
      }
    } else if (typeof plugin.queryHKitSampleType === 'function') {
      // 2. Apple HealthKit (`CapacitorHealthkit`: `queryHKitSampleType`)
      const safeHKit = async (sampleName: string): Promise<any[]> => {
        try {
          const out = await plugin.queryHKitSampleType({
            sampleName,
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            limit: 50,
          });
          return Array.isArray(out?.resultData) ? out.resultData : Array.isArray(out) ? out : [];
        } catch {
          return [];
        }
      };
      const [hrvList, rhrList, sleepList, stepList, workoutList, hrList] = await Promise.all([
        safeHKit('heartRateVariabilitySDNN'),
        safeHKit('restingHeartRate'),
        safeHKit('sleepAnalysis'),
        safeHKit('stepCount'),
        safeHKit('workout'),
        safeHKit('heartRate'),
      ]);
      const hrvVal = Number(hrvList[hrvList.length - 1]?.quantity ?? hrvList[hrvList.length - 1]?.value);
      if (Number.isFinite(hrvVal) && hrvVal > 0) collected.morningHRV = Math.round(hrvVal);
      const rhrVal = Number(rhrList[rhrList.length - 1]?.quantity ?? rhrList[rhrList.length - 1]?.value);
      if (Number.isFinite(rhrVal) && rhrVal > 0) collected.restingHR = Math.round(rhrVal);
      if (sleepList.length > 0) {
        const hrs = sleepList.reduce((acc, s) => acc + (Number(s?.duration ?? 0) || 0), 0);
        if (hrs > 0) collected.sleepHours = Math.round(hrs * 10) / 10;
      }
      const sleepStages = parseWearableSleepStages(sleepList);
      if (sleepStages.length > 0) collected.sleepStages = sleepStages;
      const workouts = parseWearableWorkouts(workoutList, { now: end });
      if (workouts.length > 0) collected.workouts = workouts;
      const maxHrVal = hrList.reduce((max, s) => {
        const v = Number(s?.quantity ?? s?.value);
        return Number.isFinite(v) && v >= 30 && v <= 250 && v > max ? v : max;
      }, 0);
      if (maxHrVal > 0) collected.maxHR = Math.round(maxHrVal);
      if (stepList.length > 0) {
        const stepsSum = stepList.reduce((acc, s) => acc + (Number(s?.quantity ?? s?.value ?? 0) || 0), 0);
        if (stepsSum > 0) collected.steps = Math.round(stepsSum);
      }
    } else if (typeof plugin.readSamples === 'function') {
      // 3. Единый `@capgo/capacitor-health` (`requestAuthorization` + `readSamples`)
      if (typeof plugin.requestAuthorization === 'function') {
        try {
          await plugin.requestAuthorization({
            read: ['heartRateVariability', 'restingHeartRate', 'sleep', 'steps'],
          });
        } catch {
          /* non-fatal: attempt reading authorized scopes anyway */
        }
      }
      const safeCapgo = async (dataType: string): Promise<any[]> => {
        try {
          const out = await plugin.readSamples({
            dataType,
            startDate: start.toISOString(),
            endDate: end.toISOString(),
          });
          return Array.isArray(out?.samples) ? out.samples : Array.isArray(out) ? out : [];
        } catch {
          return [];
        }
      };
      const [hrvList, rhrList, sleepList, stepList, hrList, workoutList] = await Promise.all([
        safeCapgo('heartRateVariability'),
        safeCapgo('restingHeartRate'),
        safeCapgo('sleep'),
        safeCapgo('steps'),
        safeCapgo('heartRate'),
        safeCapgo('workout'),
      ]);
      const capgoLists: unknown[][] = [hrvList, rhrList, sleepList, stepList, hrList, workoutList];
      const hrvVal = Number(hrvList[hrvList.length - 1]?.value);
      if (Number.isFinite(hrvVal) && hrvVal > 0) collected.morningHRV = Math.round(hrvVal);
      let rhrVal = Number(rhrList[rhrList.length - 1]?.value);
      if (!Number.isFinite(rhrVal) || rhrVal <= 0) {
        rhrVal = Number(hrList[hrList.length - 1]?.value);
      }
      if (Number.isFinite(rhrVal) && rhrVal > 0) collected.restingHR = Math.round(rhrVal);
      if (capgoLists.some((list) => recordsHaveHuaweiOrigin(list))) huaweiDetected = true;
      if (stepList.length > 0) {
        collected.steps = Math.round(stepList.reduce((a, s) => a + (Number(s?.value ?? 0) || 0), 0));
      }
      if (sleepList.length > 0) {
        const hrs = sleepList.reduce((a, s) => a + (Number(s?.value ?? 0) || 0), 0) / 60;
        if (hrs > 0) collected.sleepHours = Math.round(hrs * 10) / 10;
      }
      const sleepStages = parseWearableSleepStages(sleepList);
      if (sleepStages.length > 0) collected.sleepStages = sleepStages;
      const workouts = parseWearableWorkouts(workoutList, { now: end });
      if (workouts.length > 0) collected.workouts = workouts;
      const maxHrVal = hrList.reduce((max, s) => {
        const v = Number(s?.value ?? s?.bpm ?? s?.beatsPerMinute);
        return Number.isFinite(v) && v >= 30 && v <= 250 && v > max ? v : max;
      }, 0);
      if (maxHrVal > 0) collected.maxHR = Math.round(maxHrVal);
    } else {
      // 4. Универсальный summary-метод (`getDailySummary` / `queryAggregated` / `queryHrv`)
      const reader = plugin.getDailySummary || plugin.queryAggregated || plugin.queryHrv;
      if (typeof reader !== 'function') {
        return {
          ok: false,
          source: 'none',
          message: `Плагин ${avail.pluginName} не экспортирует поддерживаемый метод чтения метрик.`,
        };
      }
      const res = await reader.call(plugin, {
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      });
      if (Number.isFinite(Number(res?.morningHRV ?? res?.hrv))) {
        collected.morningHRV = Math.round(Number(res.morningHRV ?? res.hrv));
      }
      if (Number.isFinite(Number(res?.restingHR ?? res?.rhr))) {
        collected.restingHR = Math.round(Number(res.restingHR ?? res.rhr));
      }
      if (Number.isFinite(Number(res?.sleepHours ?? res?.sleep))) {
        collected.sleepHours = Number(res.sleepHours ?? res.sleep);
      }
      if (Number.isFinite(Number(res?.steps))) {
        collected.steps = Math.round(Number(res.steps));
      }
      const summaryStages = parseWearableSleepStages(
        res?.sleepStages ?? res?.sleepSessions ?? (Array.isArray(res?.sleep) ? res.sleep : res?.stages),
      );
      if (summaryStages.length > 0) collected.sleepStages = summaryStages;
      const summaryWorkouts = parseWearableWorkouts(res?.workouts, { now: end });
      if (summaryWorkouts.length > 0) collected.workouts = summaryWorkouts;
      const summaryMaxHr = finiteNumber(res?.maxHR ?? res?.hrMax);
      if (summaryMaxHr !== null && summaryMaxHr >= 30 && summaryMaxHr <= 250) {
        collected.maxHR = Math.round(summaryMaxHr);
      }
    }

    const source: WearableSource =
      avail.platform === 'ios' ? 'apple_health' : huaweiDetected ? 'huawei_health' : 'health_connect';

    const rawDaily: WearableTelemetryPayload = {
      date: localIsoDate(),
      source,
      ...collected,
    };

    const saved = saveWearableDaily(rawDaily, { appendHistory: true });
    return {
      ok: true,
      source,
      data: saved,
      message: `Синхронизировано через ${avail.pluginName} (${wearableSourceLabel(source)}).`,
    };
  } catch (err) {
    return {
      ok: false,
      source: 'none',
      message: `Ошибка чтения Health-датчиков: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
