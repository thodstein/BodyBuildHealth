/**
 * health-system-status.engine.ts — P1 «Статусы систем» студии «Здоровье» (HS-волна 1).
 *
 * 8 систем организма → 6 статусов (unknown → optimal → normal → watch → elevated → high).
 * Источник — уже посчитанный разбор анализов (`LabCompositeResult` из interpretLabs) и
 * дневник здоровья (боль): своих порогов анализ не придумывает, только переводит
 * индексы/интерпретации в ступень и тон для UI.
 */
import type { LabCompositeResult } from '../lab-analysis.engine';
import type { UnifiedHealthEntry } from '../health-diary.engine';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';

export type HealthSystemId =
  'cardio' | 'hepatic' | 'renal' | 'endocrine' | 'metabolic' | 'hematologic' | 'inflammation' | 'musculoskeletal';

export type HealthSystemStatus = 'unknown' | 'optimal' | 'normal' | 'watch' | 'elevated' | 'high';

export type HealthSystemTone = 'muted' | 'ok' | 'warn' | 'danger';

export interface HealthSystemRow {
  id: HealthSystemId;
  label: string;
  status: HealthSystemStatus;
  tone: HealthSystemTone;
  /** Короткая строка-основание: индекс, число отклонений или «нет данных». */
  detail: string;
  /** Числовая основа (индекс 0–100 или средняя боль), если есть. */
  value: number | null;
  source: 'labs' | 'diary' | 'none';
}

export interface SystemStatusInput {
  labAnalysis: LabCompositeResult | null;
  entries?: UnifiedHealthEntry[];
  now?: Date;
}

export const HEALTH_SYSTEM_LABELS: Record<HealthSystemId, string> = {
  cardio: 'Сердце и сосуды',
  hepatic: 'Печень',
  renal: 'Почки',
  endocrine: 'Гормоны и эндокрины',
  metabolic: 'Метаболизм',
  hematologic: 'Кровь',
  inflammation: 'Воспаление',
  musculoskeletal: 'Опора и боль',
};

export const HEALTH_SYSTEM_STATUS_LABELS: Record<HealthSystemStatus, string> = {
  unknown: 'Нет данных',
  optimal: 'Оптимально',
  normal: 'В норме',
  watch: 'Наблюдать',
  elevated: 'Повышено',
  high: 'Высоко',
};

/** Тон для UI: 3 цвета + muted (6 статусов сводятся к 4 тонам). */
export function systemStatusTone(status: HealthSystemStatus): HealthSystemTone {
  if (status === 'unknown') return 'muted';
  if (status === 'optimal' || status === 'normal') return 'ok';
  if (status === 'watch') return 'warn';
  return 'danger';
}

/** Индекс тяжести 0–100 (liverStress/cardioRisk/…) → статус. */
export function severityIndexToStatus(value: number | null | undefined): HealthSystemStatus {
  if (value == null || !Number.isFinite(Number(value))) return 'unknown';
  const v = Number(value);
  if (v < 15) return 'optimal';
  if (v < 35) return 'normal';
  if (v < 55) return 'watch';
  if (v < 75) return 'elevated';
  return 'high';
}

/** HOMA-IR → статус метаболизма (пороги общепринятые: 1.5 / 2.5 / 3.5 / 5.0). */
export function homaIrToStatus(homa: number | null | undefined): HealthSystemStatus {
  if (homa == null || !Number.isFinite(Number(homa))) return 'unknown';
  const v = Number(homa);
  if (v < 1.5) return 'optimal';
  if (v < 2.5) return 'normal';
  if (v < 3.5) return 'watch';
  if (v < 5) return 'elevated';
  return 'high';
}

const HEMATO_CODE_RE = /^(HGB|HB|HCT|HEMATOCRIT|RBC|PLT|WBC|MCV|MCH|MCHC|FERRITIN|FERR|IRON|TRANSFERRIN|TSAT)$/i;

function countDaysSet(entries: UnifiedHealthEntry[], fromIso: string, toIso: string): UnifiedHealthEntry[] {
  return entries.filter((e) => {
    const d = String(e?.date || '');
    return d >= fromIso && d <= toIso;
  });
}

function buildMusculoskeletal(entries: UnifiedHealthEntry[], now: Date): HealthSystemRow {
  const base: Omit<HealthSystemRow, 'status' | 'tone' | 'detail' | 'value' | 'source'> = {
    id: 'musculoskeletal',
    label: HEALTH_SYSTEM_LABELS.musculoskeletal,
  };
  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -6);
  const week = countDaysSet(entries, from, today);
  const painEntries = week.filter((e) => e?.pain && Number.isFinite(Number(e.pain.totalScore)));
  if (painEntries.length === 0) {
    return {
      ...base,
      status: 'unknown',
      tone: 'muted',
      detail: 'Нет записей боли за 7 дней',
      value: null,
      source: 'none',
    };
  }
  const avg = painEntries.reduce((s, e) => s + Number(e.pain?.totalScore || 0), 0) / painEntries.length;
  const rounded = Math.round(avg * 10) / 10;
  let status: HealthSystemStatus = 'normal';
  if (rounded >= 6) status = 'high';
  else if (rounded >= 3) status = 'elevated';
  else if (rounded >= 1) status = 'watch';
  else status = 'optimal';
  const zones = new Set<string>();
  for (const e of painEntries) for (const z of Object.keys(e.pain?.zones || {})) zones.add(z);
  return {
    ...base,
    status,
    tone: systemStatusTone(status),
    detail: `Средняя боль 7д: ${rounded}/10 · зон: ${zones.size}`,
    value: rounded,
    source: 'diary',
  };
}

/**
 * Статусы 8 систем. Порядок фиксирован: сердце → печень → почки → гормоны →
 * метаболизм → кровь → воспаление → опора/боль.
 */
export function computeSystemStatuses(input: SystemStatusInput): HealthSystemRow[] {
  const lab = input.labAnalysis;
  const entries = input.entries || [];
  const now = input.now || new Date();

  const indexRow = (id: HealthSystemId, value: number | null | undefined, extra?: string): HealthSystemRow => {
    const status = severityIndexToStatus(value);
    const has = status !== 'unknown';
    return {
      id,
      label: HEALTH_SYSTEM_LABELS[id],
      status,
      tone: systemStatusTone(status),
      detail: has ? `${extra ? extra + ' · ' : ''}индекс ${Math.round(Number(value))}/100` : 'Нет данных анализа',
      value: has ? Number(value) : null,
      source: has ? 'labs' : 'none',
    };
  };

  const hematoI = (lab?.interpretations || []).filter((x) => HEMATO_CODE_RE.test(String(x.code || '')));
  const hematoAbnormal = hematoI.filter((x) => x.status !== 'normal');
  let hematoStatus: HealthSystemStatus = 'unknown';
  if (hematoI.length > 0) {
    if (hematoAbnormal.some((x) => x.status === 'critical_high')) hematoStatus = 'high';
    else if (hematoAbnormal.length >= 3) hematoStatus = 'elevated';
    else if (hematoAbnormal.length >= 1) hematoStatus = 'watch';
    else hematoStatus = 'normal';
  }
  const hematoRow: HealthSystemRow = {
    id: 'hematologic',
    label: HEALTH_SYSTEM_LABELS.hematologic,
    status: hematoStatus,
    tone: systemStatusTone(hematoStatus),
    detail:
      hematoStatus === 'unknown'
        ? 'Нет данных анализа крови'
        : `Маркеров: ${hematoI.length} · вне нормы: ${hematoAbnormal.length}`,
    value: hematoStatus === 'unknown' ? null : hematoAbnormal.length,
    source: hematoStatus === 'unknown' ? 'none' : 'labs',
  };

  const metabolicStatus = homaIrToStatus(lab?.homaIR);
  const metabolicRow: HealthSystemRow = {
    id: 'metabolic',
    label: HEALTH_SYSTEM_LABELS.metabolic,
    status: metabolicStatus,
    tone: systemStatusTone(metabolicStatus),
    detail:
      lab?.homaIR != null && Number.isFinite(Number(lab.homaIR))
        ? `HOMA-IR ${Number(lab.homaIR).toFixed(1)}`
        : 'Нет данных HOMA-IR (нужны глюкоза и инсулин)',
    value: lab?.homaIR != null && Number.isFinite(Number(lab.homaIR)) ? Number(lab.homaIR) : null,
    source: metabolicStatus === 'unknown' ? 'none' : 'labs',
  };

  return [
    indexRow('cardio', lab?.cardioRisk),
    indexRow('hepatic', lab?.liverStress),
    indexRow('renal', lab?.kidneyStress),
    indexRow('endocrine', lab?.hormoneScore),
    metabolicRow,
    hematoRow,
    indexRow('inflammation', lab?.inflammation),
    buildMusculoskeletal(entries, now),
  ];
}

/** Сколько систем в норме/оптимально и сколько требуют внимания. */
export function summarizeSystemStatuses(rows: HealthSystemRow[]): {
  ok: number;
  attention: number;
  unknown: number;
  total: number;
} {
  let ok = 0;
  let attention = 0;
  let unknown = 0;
  for (const r of rows) {
    if (r.status === 'unknown') unknown += 1;
    else if (r.tone === 'ok') ok += 1;
    else attention += 1;
  }
  return { ok, attention, unknown, total: rows.length };
}
