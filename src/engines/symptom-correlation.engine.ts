/**
 * symptom-correlation.engine.ts — честная статистика связей «симптом ↔ вещество»
 * для дневника поддержки (F-11).
 *
 * Что было не так в ComplaintsTab: упрощённая формула r, приблизительный
 * p-value без t-распределения, порог p<0.2 и отсутствие поправки на множество
 * сравнений — при десятках пар это давало ложные «ассоциации».
 *
 * Здесь:
 *  • point-biserial r = обычная корреляция Пирсона для бинарного x и y;
 *  • двусторонний p через t-распределение (t = r·sqrt((n−2)/(1−r²)), df=n−2);
 *  • поправка Holm на число проверенных пар;
 *  • дни без явной оценки симптома не считаются нулём (пропуск, не «нет симптома»);
 *  • минимальные n1/n0 (по умолчанию ≥3 в каждой группе).
 *
 * Это описательная ассоциация, а не причина и не диагноз.
 */
import { intakeDoseUnits } from '../core/support-diary-units';

export interface SymptomDiaryDayLike {
  date: string;
  entries: { symptomId: string; severity: number }[];
}

export interface SymptomLike {
  id: string;
  name: string;
}

export interface SupportDiaryLike {
  date?: string;
  substances?: Record<string, unknown>;
}

export interface CorrelationRow {
  substanceId: string;
  substanceName: string;
  symptomId: string;
  symptomName: string;
  /** point-biserial r (знак: + выше симптом в дни приёма, − ниже). */
  r: number;
  /** Двусторонний p до поправки. */
  p: number;
  /** p после поправки Holm на число проверенных пар. */
  pAdjusted: number;
  significant: boolean;
  n: number;
  countWith: number;
  countWithout: number;
  avgWith: number;
  avgWithout: number;
}

export interface CorrelationResult {
  rows: CorrelationRow[];
  testedPairs: number;
  minCount: number;
  alpha: number;
}

// ── Special functions (Lanczos lgamma + regularized incomplete beta) ──

const LANCZOS_COF = [
  76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2,
  -0.5395239384953e-5,
];

export function logGamma(x: number): number {
  let y = x;
  const tmp0 = x + 5.5;
  let tmp = tmp0;
  tmp -= (x + 0.5) * Math.log(tmp0);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += LANCZOS_COF[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}

/** Регуляризованная неполная бета-функция I_x(a, b). */
export function regularizedBeta(a: number, b: number, x: number): number {
  if (!(x > 0)) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Двусторонний p-value Стьюдента: P(|T_df| ≥ |t|). */
export function studentTTwoSidedP(t: number, df: number): number {
  if (!Number.isFinite(t) || !Number.isFinite(df) || df <= 0) return 1;
  const at = Math.abs(t);
  if (at === 0) return 1;
  if (!Number.isFinite(at)) return 0;
  const x = df / (df + at * at);
  const p = regularizedBeta(df / 2, 0.5, x);
  return Math.max(0, Math.min(1, p));
}

/** Точечно-биссериальная корреляция (эквивалент Пирсона для x∈{0,1}). */
export function pointBiserial(
  pairs: { x: 0 | 1; y: number }[],
): { r: number; n: number; n1: number; n0: number } | null {
  const n = pairs.length;
  if (n < 4) return null;
  let n1 = 0;
  let sumY = 0;
  let sumY2 = 0;
  let sumXY = 0;
  for (const p of pairs) {
    if (!Number.isFinite(p.y)) continue;
    if (p.x === 1) {
      n1++;
      sumXY += p.y;
    }
    sumY += p.y;
    sumY2 += p.y * p.y;
  }
  const n0 = n - n1;
  if (n1 < 1 || n0 < 1) return null;
  const sumX = n1;
  const sumX2 = n1;
  const numerator = sumXY - (sumX * sumY) / n;
  const varX = sumX2 - (sumX * sumX) / n;
  const varY = sumY2 - (sumY * sumY) / n;
  const denom = Math.sqrt(varX * varY);
  if (!(denom > 0)) return null;
  const r = Math.max(-1, Math.min(1, numerator / denom));
  return { r, n, n1, n0 };
}

/** Поправка Holm на множественные сравнения (порядок сохраняется). */
export function holmAdjust(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const indexed = pValues.map((p, i) => ({ p: Math.max(0, Math.min(1, p)), i }));
  indexed.sort((a, b) => a.p - b.p);
  const adjusted = new Array<number>(m);
  let runningMax = 0;
  for (let k = 0; k < m; k++) {
    const val = Math.min(1, Math.max(runningMax, indexed[k].p * (m - k)));
    runningMax = val;
    adjusted[indexed[k].i] = val;
  }
  return adjusted;
}

function substanceTakenOnDay(entry: SupportDiaryLike | undefined, substanceId: string): 0 | 1 {
  const intake = entry?.substances?.[substanceId];
  return intakeDoseUnits(intake).taken > 0 ? 1 : 0;
}

/**
 * Посчитать честные корреляции по всем парам (до 15 веществ × 15 симптомов).
 * Возвращает только значимые после Holm пары (pAdjusted < alpha и |r| ≥ minAbsR);
 * testedPairs — сколько пар реально проверено (для честного текста пустого состояния).
 */
export function computeSymptomSubstanceCorrelations(input: {
  supportEntries: SupportDiaryLike[];
  symptomDays: SymptomDiaryDayLike[];
  symptoms: SymptomLike[];
  resolveSubstanceName?: (id: string) => string;
  alpha?: number;
  minCount?: number;
  minAbsR?: number;
  maxSubstances?: number;
  maxSymptoms?: number;
}): CorrelationResult {
  const alpha = typeof input.alpha === 'number' && input.alpha > 0 && input.alpha < 1 ? input.alpha : 0.05;
  const minCount = typeof input.minCount === 'number' && input.minCount >= 2 ? Math.trunc(input.minCount) : 3;
  const minAbsR = typeof input.minAbsR === 'number' && input.minAbsR >= 0 ? input.minAbsR : 0.25;
  const maxSubs = Math.max(1, Math.trunc(input.maxSubstances ?? 15));
  const maxSyms = Math.max(1, Math.trunc(input.maxSymptoms ?? 15));
  const resolveName = input.resolveSubstanceName ?? ((id: string) => id);

  const supportByDate = new Map<string, SupportDiaryLike>();
  const subIds = new Set<string>();
  for (const e of input.supportEntries || []) {
    if (!e || typeof e !== 'object' || typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    supportByDate.set(e.date.slice(0, 10), e);
    const subs = e.substances;
    if (subs && typeof subs === 'object' && !Array.isArray(subs)) {
      for (const id of Object.keys(subs)) if (id) subIds.add(id);
    }
  }
  const substances = Array.from(subIds).sort().slice(0, maxSubs);
  const symptoms = (input.symptoms || []).filter((s) => s && s.id).slice(0, maxSyms);
  const days = (input.symptomDays || []).filter((d) => d && typeof d.date === 'string' && Array.isArray(d.entries));
  if (substances.length === 0 || symptoms.length === 0 || days.length === 0) {
    return { rows: [], testedPairs: 0, minCount, alpha };
  }

  interface TestedPair {
    subId: string;
    symptom: SymptomLike;
    pb: NonNullable<ReturnType<typeof pointBiserial>>;
    p: number;
    avgWith: number;
    avgWithout: number;
  }
  const tested: TestedPair[] = [];

  for (const subId of substances) {
    for (const symptom of symptoms) {
      const pairs: { x: 0 | 1; y: number }[] = [];
      for (const day of days) {
        const entry = day.entries.find((en) => en && en.symptomId === symptom.id);
        if (!entry) continue; // дня без явной оценки симптома нет в выборке (не считаем нулём)
        const severity = Number(entry.severity);
        if (!Number.isFinite(severity)) continue;
        pairs.push({ x: substanceTakenOnDay(supportByDate.get(day.date.slice(0, 10)), subId), y: severity });
      }
      const pb = pointBiserial(pairs);
      if (!pb || pb.n < 4) continue;
      if (pb.n1 < minCount || pb.n0 < minCount) continue;
      const t = pb.r * Math.sqrt((pb.n - 2) / Math.max(1e-12, 1 - pb.r * pb.r));
      const p = studentTTwoSidedP(t, pb.n - 2);
      const withVals = pairs.filter((x) => x.x === 1).map((x) => x.y);
      const withoutVals = pairs.filter((x) => x.x === 0).map((x) => x.y);
      const avgWith = withVals.reduce((a, b) => a + b, 0) / withVals.length;
      const avgWithout = withoutVals.reduce((a, b) => a + b, 0) / withoutVals.length;
      tested.push({ subId, symptom, pb, p, avgWith, avgWithout });
    }
  }

  // Holm на всё проверенное семейство пар (включая пары с |r| < minAbsR).
  const adjusted = holmAdjust(tested.map((x) => x.p));
  const rows: CorrelationRow[] = [];
  tested.forEach((t, i) => {
    if (Math.abs(t.pb.r) < minAbsR) return;
    const pAdj = adjusted[i];
    rows.push({
      substanceId: t.subId,
      substanceName: resolveName(t.subId),
      symptomId: t.symptom.id,
      symptomName: t.symptom.name,
      r: Math.round(t.pb.r * 1000) / 1000,
      p: Math.round(t.p * 10000) / 10000,
      pAdjusted: Math.round(pAdj * 10000) / 10000,
      significant: pAdj < alpha,
      n: t.pb.n,
      countWith: t.pb.n1,
      countWithout: t.pb.n0,
      avgWith: Math.round(t.avgWith * 10) / 10,
      avgWithout: Math.round(t.avgWithout * 10) / 10,
    });
  });
  rows.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  return { rows: rows.filter((r) => r.significant), testedPairs: tested.length, minCount, alpha };
}
