/**
 * labs-compare.engine.ts — L4 «Сравнение до/после» раздела «Анализы» студии
 * «Здоровье» (Training Ledger v2, волна 23 / HS-2).
 *
 * Сравнивает два периода анализов: A («до», по умолчанию — всё раньше начала
 * периода B) и B (заданный диапазон дат включительно). Для каждого маркера
 * берётся ПОСЛЕДНЕЕ значение в периоде (вместе с датой): если в периоде
 * несколько бланков, сравниваем самые свежие точки, а не среднее — среднее
 * смешивало бы разные фазы/лаборатории и не давало бы дату-опору.
 *
 * Флаги («в норме / ниже / выше») — только из существующих контуров проекта:
 *  1) `interpretLabs([point], sex)` — REFERENCE_RANGES, алиасы кодов, пол,
 *     границы бланка (E7) и критические уровни;
 *  2) границы бланка `refLow/refHigh` (как E7: бланк главнее каталога);
 *  3) `getLabNorm(code, sex)` (UCUM_MAP + женский слой).
 * Своих порогов модуль не заводит; нет нормы — флаг `unknown`, направление
 * `flat` (данные есть, но судить «лучше/хуже» не по чему).
 *
 * Направление `direction`:
 *  - `nodata` — нет значения в одном из периодов (новый маркер / пропал);
 *  - `worse`  — норма → вне нормы;
 *  - `better` — вне нормы → норма;
 *  - обе стороны вне нормы и с одной стороны (обе низко/обе высоко):
 *    движение к границе нормы = `better`, от границы = `worse`, равно = `flat`;
 *  - переход «низко ↔ высоко» через норму — `flat` (какая сторона хуже,
 *    односложно не решить);
 *  - норма → норма, либо норма неизвестна — `flat`.
 *
 * Чистый модуль без React/localStorage.
 */
import type { LabPoint } from '../../core/types';
import { isIsoDate } from '../../core/local-date';
import { ucumInfo } from '../../core/constants';
import { interpretLabs } from '../lab-analysis.engine';
import { getLabNorm } from '../lab-norms.engine';

export type LabCompareFlag = 'low' | 'normal' | 'high' | 'unknown';
export type LabCompareDirection = 'better' | 'worse' | 'flat' | 'nodata';

/** Флаг точки по нормам проекта (критическое значение сворачивается в `high`). */
export type ResolvedLabFlag = 'low' | 'normal' | 'high' | 'critical_high' | 'unknown';

export interface LabComparePoint {
  value: number;
  /** ISO-дата YYYY-MM-DD последнего значения в периоде. */
  date: string;
  flag: LabCompareFlag;
}

export interface LabCompareMarker {
  code: string;
  name: string;
  unit: string;
  a: LabComparePoint | null;
  b: LabComparePoint | null;
  delta: number | null;
  deltaPct: number | null;
  direction: LabCompareDirection;
}

export interface LabCompareSummary {
  total: number;
  improved: number;
  worsened: number;
  same: number;
  newMarkers: number;
  missing: number;
}

export interface LabsCompareResult {
  markers: LabCompareMarker[];
  summary: LabCompareSummary;
}

export interface LabComparePeriodB {
  from: string;
  to: string;
}

export interface LabComparePeriodA {
  from?: string;
  to?: string;
}

/** Код маркера в едином виде (верхний регистр, без пробелов по краям). */
export function normalizeLabCode(code: unknown): string {
  return String(code ?? '')
    .trim()
    .toUpperCase();
}

/**
 * Последняя точка по каждому коду маркера: архивные записи и нечисловые
 * значения игнорируются; при равных датах побеждает более поздняя запись
 * в массиве (как в `clinical-risk-scores.ts`). Коды сводятся к верхнему регистру.
 */
export function latestLabPointMap(labs: LabPoint[] | null | undefined): Map<string, LabPoint> {
  const map = new Map<string, LabPoint>();
  for (const raw of labs || []) {
    if (!raw || raw.archived === true) continue;
    const code = normalizeLabCode(raw.code);
    if (!code) continue;
    if (!Number.isFinite(Number(raw.value))) continue;
    const date = String(raw.date ?? '').slice(0, 10);
    const prev = map.get(code);
    if (!prev || date >= String(prev.date ?? '').slice(0, 10)) map.set(code, raw);
  }
  return map;
}

function round(v: number, digits: number): number {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
}

/**
 * Флаг отклонения точки по существующим нормам проекта.
 * Никаких собственных порогов: только `interpretLabs` → бланк → `getLabNorm`.
 */
export function resolveLabFlag(
  point: Pick<
    LabPoint,
    'code' | 'value' | 'unit' | 'date' | 'phase' | 'name' | 'refLow' | 'refHigh' | 'bound' | 'refSource'
  >,
  sex?: 'male' | 'female',
): ResolvedLabFlag {
  const code = normalizeLabCode(point.code);
  const value = Number(point.value);
  if (!code || !Number.isFinite(value)) return 'unknown';

  // 1) Существующий разбор анализов (REFERENCE_RANGES + алиасы + пол + бланк + критические уровни).
  const lab = { ...point, code, value } as LabPoint;
  const parsed = interpretLabs([lab], sex);
  if (parsed.interpretations.length > 0) {
    return parsed.interpretations[0].status;
  }

  // Невыведенная граница («<5» при верхней 3) — стороны нет, вердикт не выдумываем.
  if (point.bound === '<' || point.bound === '>') return 'unknown';

  // 2) Границы бланка: та же единица, что у значения; бланк главнее каталога (E7).
  //    Одинокая нулевая граница (0 без второй) диапазоном не считается — как в
  //    `lab-reference-conflict.rangeFromPair`.
  const rlRaw = point.refLow;
  const rhRaw = point.refHigh;
  const rl = rlRaw != null && Number.isFinite(Number(rlRaw)) ? Number(rlRaw) : undefined;
  const rh = rhRaw != null && Number.isFinite(Number(rhRaw)) ? Number(rhRaw) : undefined;
  const hasLow = rl !== undefined && !(rl === 0 && rh === undefined);
  const hasHigh = rh !== undefined && !(rh === 0 && rl === undefined);
  if (hasLow || hasHigh) {
    const low = hasLow ? rl : undefined;
    const high = hasHigh ? rh : undefined;
    const validPair = low === undefined || high === undefined || low < high;
    if (validPair) {
      if (low !== undefined && value < low) return 'low';
      if (high !== undefined && value > high) return 'high';
      return 'normal';
    }
  }

  // 3) Норма приложения (UCUM_MAP + женский слой).
  const norm = getLabNorm(code, sex);
  if (norm) {
    if (value < norm.lln) return 'low';
    if (value > norm.uln) return 'high';
    return 'normal';
  }
  return 'unknown';
}

function toCompareFlag(flag: ResolvedLabFlag): LabCompareFlag {
  if (flag === 'low' || flag === 'normal' || flag === 'high') return flag;
  if (flag === 'critical_high') return 'high';
  return 'unknown';
}

function directionFor(a: LabComparePoint | null, b: LabComparePoint | null): LabCompareDirection {
  if (!a || !b) return 'nodata';
  if (a.flag === 'unknown' || b.flag === 'unknown') return 'flat';
  if (a.flag === 'normal' && b.flag === 'normal') return 'flat';
  if (a.flag === 'normal' && b.flag !== 'normal') return 'worse';
  if (a.flag !== 'normal' && b.flag === 'normal') return 'better';
  // Обе точки вне нормы.
  if (a.flag === b.flag) {
    if (a.flag === 'low') {
      if (b.value > a.value) return 'better';
      if (b.value < a.value) return 'worse';
      return 'flat';
    }
    if (a.flag === 'high') {
      if (b.value < a.value) return 'better';
      if (b.value > a.value) return 'worse';
      return 'flat';
    }
  }
  // Переход «низко ↔ высоко» через норму — направление неоднозначно.
  return 'flat';
}

function normalizePeriodB(periodB: LabComparePeriodB | null | undefined): { from: string; to: string } | null {
  const from = String(periodB?.from ?? '').slice(0, 10);
  const to = String(periodB?.to ?? '').slice(0, 10);
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  return from <= to ? { from, to } : { from: to, to: from };
}

const DIRECTION_RANK: Record<LabCompareDirection, number> = { worse: 0, better: 1, flat: 2, nodata: 3 };

/**
 * Сравнение «до / после»: последние значения маркеров в периоде A и периоде B.
 *
 * @param labs    Точки журнала анализов (`labs_log`); архивные и без валидной ISO-даты игнорируются.
 * @param periodB Период B (включительно); если `from > to`, границы меняются местами;
 *                невалидные даты → пустой результат (сравнивать нечего).
 * @param periodA Период A; по умолчанию — все даты строго раньше `periodB.from`.
 *                Явный `from` ограничивает снизу, явный `to` — сверху (вместо «до начала B»).
 * @param sex     Пол для женских границ норм (как в `getLabNorm`/`interpretLabs`).
 */
export function compareLabsBeforeAfter(
  labs: LabPoint[] | null | undefined,
  periodB: LabComparePeriodB,
  periodA?: LabComparePeriodA,
  sex?: 'male' | 'female',
): LabsCompareResult {
  const b = normalizePeriodB(periodB);
  if (!b) {
    return {
      markers: [],
      summary: { total: 0, improved: 0, worsened: 0, same: 0, newMarkers: 0, missing: 0 },
    };
  }
  const aFrom = isIsoDate(String(periodA?.from ?? '').slice(0, 10)) ? String(periodA!.from).slice(0, 10) : '';
  const aTo = isIsoDate(String(periodA?.to ?? '').slice(0, 10)) ? String(periodA!.to).slice(0, 10) : '';
  const inA = (date: string): boolean => {
    if (date < aFrom) return false;
    return aTo ? date <= aTo : date < b.from;
  };
  const inB = (date: string): boolean => date >= b.from && date <= b.to;

  const points: Array<{ code: string; point: LabPoint; date: string }> = [];
  for (const p of labs || []) {
    if (!p || p.archived === true) continue;
    const code = normalizeLabCode(p.code);
    if (!code) continue;
    if (!Number.isFinite(Number(p.value))) continue;
    const date = String(p.date ?? '').slice(0, 10);
    if (!isIsoDate(date)) continue;
    points.push({ code, point: p, date });
  }

  const latestIn = (pred: (date: string) => boolean): Map<string, { point: LabPoint; date: string }> => {
    const map = new Map<string, { point: LabPoint; date: string }>();
    for (const it of points) {
      if (!pred(it.date)) continue;
      const prev = map.get(it.code);
      if (!prev || it.date >= prev.date) map.set(it.code, { point: it.point, date: it.date });
    }
    return map;
  };

  const aMap = latestIn(inA);
  const bMap = latestIn(inB);
  const codes = new Set<string>([...aMap.keys(), ...bMap.keys()]);

  const markers: LabCompareMarker[] = [];
  let improved = 0;
  let worsened = 0;
  let same = 0;
  let newMarkers = 0;
  let missing = 0;

  for (const code of codes) {
    const aEntry = aMap.get(code);
    const bEntry = bMap.get(code);
    const a: LabComparePoint | null = aEntry
      ? {
          value: Number(aEntry.point.value),
          date: aEntry.date,
          flag: toCompareFlag(resolveLabFlag(aEntry.point, sex)),
        }
      : null;
    const b: LabComparePoint | null = bEntry
      ? {
          value: Number(bEntry.point.value),
          date: bEntry.date,
          flag: toCompareFlag(resolveLabFlag(bEntry.point, sex)),
        }
      : null;

    let delta: number | null = null;
    let deltaPct: number | null = null;
    if (a && b) {
      const diff = round(b.value - a.value, 4);
      delta = diff;
      deltaPct = a.value !== 0 ? round((diff / Math.abs(a.value)) * 100, 2) : null;
    }
    const direction = directionFor(a, b);

    const raw = bEntry?.point || aEntry?.point;
    const info = ucumInfo(code);
    const name = info?.name || String(raw?.name ?? '').trim() || code;
    const unit = String(bEntry?.point.unit || aEntry?.point.unit || '').trim() || info?.prefUnit || '';

    markers.push({ code, name, unit, a, b, delta, deltaPct, direction });

    if (direction === 'better') improved += 1;
    else if (direction === 'worse') worsened += 1;
    else if (direction === 'flat') same += 1;
    if (!a && b) newMarkers += 1;
    if (a && !b) missing += 1;
  }

  markers.sort(
    (x, y) =>
      DIRECTION_RANK[x.direction] - DIRECTION_RANK[y.direction] ||
      x.name.localeCompare(y.name, 'ru') ||
      x.code.localeCompare(y.code),
  );

  return {
    markers,
    summary: { total: markers.length, improved, worsened, same, newMarkers, missing },
  };
}
