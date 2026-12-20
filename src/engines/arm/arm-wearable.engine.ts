/**
 * arm-wearable.engine.ts — мост носимых устройств (Health Connect / Apple Health /
 * Garmin-импорт) в диагностику ARM: чтение дневных данных из существующего ключа
 * `he_wearable_daily` (bb-wearable.engine), слияние с готовностью ARM, свежесть
 * по локальной дате и человекочитаемая сводка.
 *
 * Новых ключей хранилища нет; записи здесь нет вообще (только существующие
 * читатели health-telemetry-bridge / bb-wearable). Пороги восстановления — из
 * bb-wearable.engine (`wearableRecoveryFactor`, 0.80..1.05), пороги готовности —
 * из arm-readiness.engine; своих медицинских порогов модуль не вводит.
 */
import { isIsoDate, localIsoDate } from '../../core/local-date';
import {
  parseWearableImportText,
  type WearableSource,
  type WearableTelemetryPayload,
} from '../../core/health-telemetry-bridge';
import {
  mergeWearableIntoRecovery,
  readWearableDaily,
  wearableRecoveryFactor,
  type WearableDaily,
} from '../bb/bb-wearable.engine';

/** Санитизированные дневные данные носимого (то, что реально пригодно для ARM). */
export interface ArmWearableDaily {
  morningHRV?: number;
  restingHR?: number;
  sleepHours?: number;
  hrvBaseline?: number;
  date?: string;
  source?: string;
  syncedAt?: string;
}

export type ArmWearableFreshness = 'fresh' | 'stale' | 'unknown';

export interface ArmWearableSummary {
  available: boolean;
  lines: string[];
  factor: number | null;
  freshness: ArmWearableFreshness;
  note: string;
}

export interface ArmWearableImportResult {
  ok: boolean;
  daily: WearableTelemetryPayload | null;
  importedDays: WearableTelemetryPayload[];
  error?: string;
}

/** Честная пометка для UI: носимое — эвристика, не диагноз, данные локальны. */
export const ARM_WEARABLE_NOTE =
  'Носимое влияет на оценку готовности/восстановления (эвристика BB-движка); данные локальны.';

/** Предупреждение для устаревших данных (в готовность не включаются). */
export const ARM_WEARABLE_STALE_NOTE = 'Данные носимого устарели — в готовность не включены.';

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  return s ? s : undefined;
}

function sanitizeWearable(raw: unknown): ArmWearableDaily {
  if (!raw || typeof raw !== 'object') return {};
  const w = raw as Record<string, unknown>;
  const out: ArmWearableDaily = {};
  const hrv = positiveNumber(w.morningHRV);
  if (hrv != null) out.morningHRV = hrv;
  const rhr = positiveNumber(w.restingHR);
  if (rhr != null) out.restingHR = rhr;
  const sleep = positiveNumber(w.sleepHours);
  if (sleep != null) out.sleepHours = sleep;
  const baseline = positiveNumber(w.hrvBaseline);
  if (baseline != null) out.hrvBaseline = baseline;
  const date = nonEmptyString(w.date);
  if (date != null) out.date = date;
  const source = nonEmptyString(w.source);
  if (source != null) out.source = source;
  const syncedAt = nonEmptyString(w.syncedAt);
  if (syncedAt != null) out.syncedAt = syncedAt;
  return out;
}

function toWearableDaily(w: WearableDaily | ArmWearableDaily): WearableDaily {
  const source: WearableSource | undefined =
    w.source === 'manual' ||
    w.source === 'health_connect' ||
    w.source === 'apple_health' ||
    w.source === 'garmin_import' ||
    w.source === 'huawei_health'
      ? w.source
      : undefined;
  return {
    morningHRV: w.morningHRV,
    restingHR: w.restingHR,
    sleepHours: w.sleepHours,
    hrvBaseline: w.hrvBaseline,
    date: w.date,
    ...(source ? { source } : {}),
    syncedAt: w.syncedAt,
  };
}

/**
 * Безопасно прочитать дневные данные носимого через bb-wearable (`he_wearable_daily`).
 * Оставляет только конечные положительные числа и непустые строки; пустой/битый
 * объект или сбой чтения → null. Согласие ARM проверяет вызывающий UI.
 */
export function readArmWearableDaily(): ArmWearableDaily | null {
  let raw: WearableDaily | null = null;
  try {
    raw = readWearableDaily();
  } catch {
    return null;
  }
  const clean = sanitizeWearable(raw);
  return Object.keys(clean).length > 0 ? clean : null;
}

/**
 * Слияние ручных полей готовности ARM с носимым (обёртка над `mergeWearableIntoRecovery`).
 * Носимое перекрывает только заполненные положительные значения; ничего не выдумывает.
 * `wearable === undefined` сохраняет семантику BB-движка (чтение из хранилища).
 */
export function mergeWearableIntoArmReadiness<
  T extends { sleepHours?: number; hrvMs?: number; stressLevel?: number; hrvBaseline?: number },
>(base: T, wearable?: WearableDaily | ArmWearableDaily | null): T {
  try {
    if (wearable === undefined || wearable === null) {
      return mergeWearableIntoRecovery(base, wearable);
    }
    return mergeWearableIntoRecovery(base, toWearableDaily(wearable));
  } catch {
    return base;
  }
}

/** Свежесть носимого: сравнение даты с локальным «сегодня» (или переданным todayIso). */
export function armWearableFreshness(wearable?: { date?: string } | null, todayIso?: string): ArmWearableFreshness {
  try {
    const rawDate = typeof wearable?.date === 'string' ? wearable.date.trim() : '';
    if (!rawDate) return 'unknown';
    const date = rawDate.length > 10 ? rawDate.slice(0, 10) : rawDate;
    if (!isIsoDate(date)) return 'unknown';
    let today: string;
    if (todayIso === undefined || todayIso === '') {
      today = localIsoDate();
    } else if (isIsoDate(todayIso)) {
      today = todayIso;
    } else {
      return 'unknown';
    }
    return date === today ? 'fresh' : 'stale';
  } catch {
    return 'unknown';
  }
}

/**
 * Сводка для UI: строка метрик, множитель восстановления BB-движка (0.80..1.05),
 * свежесть и честная пометка. Чистая функция: хранилище не читает, `wearable`
 * передаётся снаружи; при отсутствии метрик `available: false`, `factor: null`.
 */
export function armWearableSummary(
  wearable?: WearableDaily | ArmWearableDaily | null,
  todayIso?: string,
): ArmWearableSummary {
  const freshness = armWearableFreshness(wearable ?? null, todayIso);
  const clean = sanitizeWearable(wearable);
  const hasMetric = clean.morningHRV != null || clean.restingHR != null || clean.sleepHours != null;
  if (!hasMetric) {
    return { available: false, lines: [], factor: null, freshness, note: ARM_WEARABLE_NOTE };
  }

  const parts: string[] = [];
  if (clean.morningHRV != null) parts.push(`HRV ${clean.morningHRV} мс`);
  if (clean.restingHR != null) parts.push(`пульс покоя ${clean.restingHR}`);
  if (clean.sleepHours != null) parts.push(`сон ${clean.sleepHours} ч`);
  if (clean.date) parts.push(`дата ${clean.date}`);
  if (clean.source) parts.push(`источник ${clean.source}`);

  // 18.12.2026 (reviewer wave 10): фактор восстановления показываем только для
  // свежих (сегодняшних) данных — устаревшие в готовность не идут и фактор не
  // должен выглядеть актуальным (stale → null, только предупреждение).
  let factor: number | null = null;
  if (freshness === 'fresh') {
    try {
      const rawFactor = wearableRecoveryFactor(toWearableDaily(clean));
      if (Number.isFinite(rawFactor)) {
        factor = Math.max(0.8, Math.min(1.05, Math.round(rawFactor * 100) / 100));
      }
    } catch {
      factor = null;
    }
  }

  const lines: string[] = [parts.join(' · ')];
  if (factor != null) lines.push(`фактор восстановления ${factor.toFixed(2)}`);
  if (freshness === 'stale') lines.push(ARM_WEARABLE_STALE_NOTE);

  return { available: true, lines, factor, freshness, note: ARM_WEARABLE_NOTE };
}

/**
 * Тонкая обёртка над `parseWearableImportText` (CSV/JSON Garmin/Apple Health/Oura/Whoop).
 * Хранилище не пишет; возвращает честный `ok` и причину, если записи не распознаны.
 */
export function parseArmWearableImport(rawText: string): ArmWearableImportResult {
  const txt = typeof rawText === 'string' ? rawText.trim() : '';
  if (!txt) {
    return {
      ok: false,
      daily: null,
      importedDays: [],
      error: 'Пустой текст: вставьте CSV или JSON с полями date, hrv, rhr, sleep.',
    };
  }
  try {
    const parsed = parseWearableImportText(txt);
    const daily = parsed?.daily ?? null;
    const importedDays = Array.isArray(parsed?.importedDays) ? parsed.importedDays : [];
    if (!daily || importedDays.length === 0) {
      return {
        ok: false,
        daily: null,
        importedDays,
        error: 'Не удалось распознать метрики HRV / пульс покоя / сон — нужен CSV (date,hrv,rhr,sleep,steps) или JSON.',
      };
    }
    return { ok: true, daily, importedDays };
  } catch {
    return { ok: false, daily: null, importedDays: [], error: 'Ошибка разбора импорта носимого.' };
  }
}
