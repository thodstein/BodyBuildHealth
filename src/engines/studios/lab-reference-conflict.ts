/**
 * lab-reference-conflict.ts — L2 «Диапазоны без вранья» студии «Здоровье» (HS-1).
 *
 * Три диапазона маркера рядом: лаборатория (бланк: `LabPoint.refLow/refHigh`),
 * приложение (`getLabNorm` — та же норма, по которой считает interpretLabs) и
 * «на курсе» (`blood-stack-macro`: `onCycleRange`). Диапазоны НЕ усредняются:
 * расхождение показывается явно, у каждого — источник. Своих порогов модуль не
 * придумывает.
 */
import type { LabPoint } from '../../core/types';
import { getLabNorm } from '../lab-norms.engine';
import { getBloodMarkerByCode } from '../blood-stack-macro.engine';
import { ucumInfo } from '../../core/constants';

export type RangeOrigin = 'blank' | 'lab_preset' | 'app' | 'blood-stack';

export interface MarkerRange {
  low?: number;
  high?: number;
  text: string;
  origin: RangeOrigin;
}

export interface ReferenceTriple {
  code: string;
  label: string;
  /** Последнее значение маркера (для показа рядом). */
  value?: number;
  unit?: string;
  lab: MarkerRange | null;
  app: MarkerRange | null;
  onCycle: MarkerRange | null;
  conflicts: string[];
  hasConflict: boolean;
}

/** Коды `blood-stack-macro` → коды `labs_log`/UCUM (одно и то же в разных написаниях). */
const BLOOD_STACK_CODE_ALIAS: Record<string, string[]> = {
  ALT: ['ALT'],
  AST: ['AST'],
  GGT: ['GGT'],
  CREATININE: ['CREATININE', 'CREAT'],
  CYSTATIN_C: ['CYSTATIN_C', 'CYSTATIN'],
  HDL: ['HDL'],
  LDL: ['LDL'],
  TESTOSTERONE_TOTAL: ['TT', 'TESTOSTERONE', 'TESTOSTERONE_TOTAL', 'TOTAL_T'],
  ESTRADIOL: ['E2', 'ESTRADIOL'],
  PROLACTIN: ['PRL', 'PROLACTIN'],
  LH: ['LH'],
  FSH: ['FSH'],
  PSA: ['PSA'],
  TSH: ['TSH'],
  HEMATOCRIT: ['HCT', 'HEMATOCRIT'],
  HSCRP: ['HSCRP', 'HS_CRP', 'CRP_HS', 'CRP'],
};

/** Код маркера из `labs_log` → код маркера в `blood-stack-macro` (или null). */
export function bloodStackCodeFor(code: string): string | null {
  const c = String(code || '')
    .trim()
    .toUpperCase();
  if (!c) return null;
  for (const [stackCode, aliases] of Object.entries(BLOOD_STACK_CODE_ALIAS)) {
    if (aliases.includes(c)) return stackCode;
  }
  return null;
}

/** Разбор строки диапазона вида «10-35», «15–60», «<5», «>120», «0,5-1,5». */
export function parseRangeText(raw: string | null | undefined): { low?: number; high?: number } | null {
  const text = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/,/g, '.');
  if (!text) return null;
  const dash = /^(-?\d+(?:\.\d+)?)[-–—](-?\d+(?:\.\d+)?)$/.exec(text);
  if (dash) {
    const a = Number(dash[1]);
    const b = Number(dash[2]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return a <= b ? { low: a, high: b } : { low: b, high: a };
    }
    return null;
  }
  const lt = /^<(-?\d+(?:\.\d+)?)$/.exec(text);
  if (lt) {
    const v = Number(lt[1]);
    return Number.isFinite(v) ? { high: v } : null;
  }
  const gt = /^>(-?\d+(?:\.\d+)?)$/.exec(text);
  if (gt) {
    const v = Number(gt[1]);
    return Number.isFinite(v) ? { low: v } : null;
  }
  return null;
}

function fmtNum(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

export function formatRange(low?: number, high?: number): string {
  const hasLow = low != null && Number.isFinite(low);
  const hasHigh = high != null && Number.isFinite(high);
  if (hasLow && hasHigh) return `${fmtNum(low!)}–${fmtNum(high!)}`;
  if (hasHigh) return `<${fmtNum(high!)}`;
  if (hasLow) return `>${fmtNum(low!)}`;
  return '—';
}

function rangeFromPair(low: number | undefined, high: number | undefined, origin: RangeOrigin): MarkerRange | null {
  const okLow = low != null && Number.isFinite(low) && !(low === 0 && (high == null || high === 0));
  const okHigh = high != null && Number.isFinite(high) && !(high === 0 && (low == null || low === 0));
  if (!okLow && !okHigh) return null;
  const l = okLow ? low : undefined;
  const h = okHigh ? high : undefined;
  return { low: l, high: h, text: formatRange(l, h), origin };
}

/** Две границы считаются конфликтующими, если различаются больше 5% или 0.5. */
export function boundsConflict(a?: number, b?: number): boolean {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return false;
  const tol = Math.max(0.5, 0.05 * Math.max(Math.abs(a), Math.abs(b)));
  return Math.abs(a - b) > tol;
}

function pushBoundConflict(
  conflicts: string[],
  label: string,
  a: MarkerRange,
  b: MarkerRange,
  aName: string,
  bName: string,
) {
  if (boundsConflict(a.low, b.low)) {
    conflicts.push(`${label} низ: ${aName} ${a.low} ≠ ${bName} ${b.low}`);
  }
  if (boundsConflict(a.high, b.high)) {
    conflicts.push(`${label} верх: ${aName} ${a.high} ≠ ${bName} ${b.high}`);
  }
}

/**
 * Три диапазона для одного маркера: лаборатория / приложение / на курсе.
 * `point` — последнее измерение маркера (несёт референс бланка).
 */
export function buildReferenceTriple(
  code: string,
  point: Pick<LabPoint, 'refLow' | 'refHigh' | 'refSource' | 'value' | 'unit' | 'code'> | undefined,
  sex?: 'male' | 'female',
): ReferenceTriple | null {
  const upper = String(code || '')
    .trim()
    .toUpperCase();
  if (!upper) return null;
  const norm = getLabNorm(upper, sex);
  const app = norm ? rangeFromPair(norm.lln, norm.uln, 'app') : null;
  const labOrigin: RangeOrigin =
    point?.refSource === 'lab_preset' || point?.refSource === 'app' ? point.refSource : 'blank';
  const lab = point ? rangeFromPair(point.refLow, point.refHigh, labOrigin) : null;

  const stackCode = bloodStackCodeFor(upper);
  const deep = stackCode ? getBloodMarkerByCode(stackCode) : undefined;
  let onCycle: MarkerRange | null = null;
  if (deep?.onCycleRange) {
    const parsed = parseRangeText(deep.onCycleRange);
    if (parsed) {
      onCycle = {
        low: parsed.low,
        high: parsed.high,
        text: formatRange(parsed.low, parsed.high),
        origin: 'blood-stack',
      };
    }
  }

  if (!lab && !app && !onCycle) return null;

  const conflicts: string[] = [];
  if (lab && app) pushBoundConflict(conflicts, 'Приложение', lab, app, 'лаборатория', 'приложение');
  if (onCycle && app) pushBoundConflict(conflicts, 'На курсе', onCycle, app, 'на курсе', 'приложение');

  const info = ucumInfo(upper);
  return {
    code: upper,
    label: info?.name || upper,
    value: point && Number.isFinite(Number(point.value)) ? Number(point.value) : undefined,
    unit: point?.unit || info?.prefUnit || undefined,
    lab,
    app,
    onCycle,
    conflicts,
    hasConflict: conflicts.length > 0,
  };
}

/**
 * Тройки диапазонов по последним точкам `labs`: только маркеры, где есть хотя бы
 * один диапазон. Сортировка: конфликты → по названию.
 */
export function buildReferenceTriples(labs: LabPoint[] | null | undefined, sex?: 'male' | 'female'): ReferenceTriple[] {
  const latest = new Map<string, LabPoint>();
  for (const p of labs || []) {
    const code = String(p?.code || '')
      .trim()
      .toUpperCase();
    if (!code) continue;
    const prev = latest.get(code);
    if (!prev || String(p.date || '') >= String(prev.date || '')) latest.set(code, p);
  }
  const out: ReferenceTriple[] = [];
  for (const [code, point] of latest) {
    const triple = buildReferenceTriple(code, point, sex);
    if (triple) out.push(triple);
  }
  out.sort((a, b) => Number(b.hasConflict) - Number(a.hasConflict) || a.label.localeCompare(b.label, 'ru'));
  return out;
}

export const RANGE_ORIGIN_LABELS: Record<RangeOrigin, string> = {
  blank: 'бланк лаборатории',
  lab_preset: 'пресет лаборатории',
  app: 'приложение',
  'blood-stack': 'на курсе (blood-stack-macro)',
};
