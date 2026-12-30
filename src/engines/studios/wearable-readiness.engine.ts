/**
 * wearable-readiness.engine.ts — L-P4: данные носимых → готовность (read-only).
 *
 * Чистое сопоставление телеметрии носимого (health-telemetry-bridge:
 * morningHRV, restingHR, sleepHours, source, date) с утренним чек-ином.
 * В чек-ин предлагается только сон (часы) — как предзаполнение по явному
 * нажатию кнопки в UI; пульс покоя и HRV показываются справочно и не
 * пересчитывают готовность/объём/RIR (никаких авто-решений по носимому).
 * Диапазоны проверки — грубая защита от мусора и границы поля чек-ина
 * (сон 0–14 ч), а не медицинская норма.
 */
import { wearableSourceLabel, type WearableTelemetryPayload } from '../../core/health-telemetry-bridge';
import { isIsoDate } from '../../core/local-date';

export type WearableReadinessTelemetry = Pick<
  WearableTelemetryPayload,
  'morningHRV' | 'restingHR' | 'sleepHours' | 'date' | 'source'
>;

export interface WearableCheckInPrefill {
  sleepHours: number;
}

export interface WearableReadinessMapping {
  hasData: boolean;
  sleepHours: number | null;
  restingHR: number | null;
  morningHRV: number | null;
  source: string | null;
  sourceLabel: string | null;
  date: string | null;
  prefill: WearableCheckInPrefill | null;
  /** «По данным носимых: сон 7.5 ч · пульс покоя 56 · HRV 64» (только реально переданные поля). */
  line: string;
  /** «источник: Health Connect · 2026-12-30» либо «источник не указан». */
  sourceNote: string;
}

const EMPTY_MAPPING: WearableReadinessMapping = {
  hasData: false,
  sleepHours: null,
  restingHR: null,
  morningHRV: null,
  source: null,
  sourceLabel: null,
  date: null,
  prefill: null,
  line: '',
  sourceNote: '',
};

const round1 = (v: number): number => Math.round(v * 10) / 10;

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Сон: валидная длительность > 0 и ≤ 24 ч; в поле чек-ина клампится в 0–14 ч. */
function mapSleepHours(v: unknown): number | null {
  const n = num(v);
  if (n == null || n <= 0 || n > 24) return null;
  return round1(Math.min(14, n));
}

function mapRoundedInRange(v: unknown, min: number, max: number): number | null {
  const n = num(v);
  if (n == null || n < min || n > max) return null;
  return Math.round(n);
}

function fmtNumber(v: number): string {
  return String(Math.round(v * 10) / 10);
}

/**
 * Телеметрия носимого → сводка для UI и предложение для чек-ина.
 * Без побочных эффектов и без расчёта готовности: пустой/мусорный вход → hasData=false.
 */
export function mapTelemetryToCheckIn(
  telemetry: WearableReadinessTelemetry | null | undefined,
): WearableReadinessMapping {
  if (!telemetry || typeof telemetry !== 'object') return { ...EMPTY_MAPPING };
  const raw = telemetry as {
    sleepHours?: unknown;
    restingHR?: unknown;
    morningHRV?: unknown;
    source?: unknown;
    date?: unknown;
  };

  const sleepHours = mapSleepHours(raw.sleepHours);
  const restingHR = mapRoundedInRange(raw.restingHR, 20, 250);
  const morningHRV = mapRoundedInRange(raw.morningHRV, 5, 400);
  if (sleepHours == null && restingHR == null && morningHRV == null) return { ...EMPTY_MAPPING };

  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : null;
  const sourceLabel = source ? wearableSourceLabel(source) : null;
  const dateCandidate = typeof raw.date === 'string' ? raw.date.slice(0, 10) : '';
  const date = isIsoDate(dateCandidate) ? dateCandidate : null;

  const parts: string[] = [];
  if (sleepHours != null) parts.push(`сон ${fmtNumber(sleepHours)} ч`);
  if (restingHR != null) parts.push(`пульс покоя ${restingHR}`);
  if (morningHRV != null) parts.push(`HRV ${morningHRV}`);

  return {
    hasData: true,
    sleepHours,
    restingHR,
    morningHRV,
    source,
    sourceLabel,
    date,
    prefill: sleepHours != null ? { sleepHours } : null,
    line: `По данным носимых: ${parts.join(' · ')}`,
    sourceNote: sourceLabel ? `источник: ${sourceLabel}${date ? ` · ${date}` : ''}` : 'источник не указан',
  };
}
