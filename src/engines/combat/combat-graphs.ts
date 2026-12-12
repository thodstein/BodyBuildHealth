/**
 * combat-graphs.ts — чистый слой данных для графиков лагеря (E6).
 *
 * Раньше всё показывалось чипами: сравнить две недели «на глаз» было
 * невозможно, а динамику нагрузки не видел никто. Здесь считаются ТОЛЬКО
 * ряды и разметка; рисует UI.
 */
import type { CombatPlan, CombatPhase } from './combat.types';

export interface CampWeekPoint {
  week: number;
  phase: CombatPhase;
  deload: boolean;
  taper: boolean;
  sets: number;
  tonnage: number;
  sessions: number;
  exercises: number;
  /**
   * ОТНОСИТЕЛЬНАЯ интенсивность недели, 0..1 — НЕ доля 1ПМ.
   * В плане нет эталона 1ПМ, поэтому считается как среднее
   * (вес сета / макс. вес своей мышечной группы за неделю), нормированное
   * на потолок 1.4. Годится для сравнения недель между собой и НЕ должна
   * подписываться процентом 1ПМ — иначе UI врёт про абсолютную нагрузку.
   */
  intensity: number;
  /** Доля недели от пиковой по объёму, 0..1. */
  volumeShare: number;
}

export interface CampSeries {
  points: CampWeekPoint[];
  maxSets: number;
  maxTonnage: number;
  /** Неделя с максимальным объёмом. */
  peakWeek: number;
  /** Средний объём по неделям. */
  avgSets: number;
  /** Сколько недель деload / taper. */
  deloadWeeks: number;
  taperWeeks: number;
  /** Размах объёма максимум/минимум. */
  volumeRange: number;
}

const num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function weekIntensity(plan: CombatPlan, wi: number): number {
  // Средняя интенсивность по подходам: для каждого сета вес / эталон 1ПМ.
  // Эталона 1ПМ в плане нет, поэтому берём отношение веса к максимуму
  // внутри своей группы упражнений — это честная относительная мера,
  // а не выдуманный процент 1ПМ.
  const w = plan.weeksData?.[wi];
  if (!w) return 0;
  const perMuscleMax = new Map<string, number>();
  for (const s of w.sessions || []) for (const e of s.exercises || []) {
    const m = perMuscleMax.get(e.group) ?? 0;
    if (num(e.weight) > m) perMuscleMax.set(e.group, num(e.weight));
  }
  let sum = 0, n = 0;
  for (const s of w.sessions || []) for (const e of s.exercises || []) {
    const mx = perMuscleMax.get(e.group) ?? 0;
    if (mx <= 0) continue;
    for (const set of e.workSets || []) {
      const v = num(set.weight) > 0 ? num(set.weight) : num(e.weight);
      if (v <= 0) continue;
      sum += Math.min(1.4, v / mx) / 1.4; n++;
    }
  }
  return n ? sum / n : 0;
}

export function buildCampSeries(plan: CombatPlan | null | undefined): CampSeries {
  const weeks = plan?.weeksData || [];
  const points: CampWeekPoint[] = weeks.map((w: any, i: number) => {
    const sets = num(w.totalSets);
    const sessions = (w.sessions || []).length;
    const exercises = (w.sessions || []).reduce((a: number, s: any) => a + (s.exercises?.length || 0), 0);
    // PRO-4 review: тоннаж недели — ФАКТ (w.totalTonnage считается по workSets),
    // а не оценка weight×sets×max(reps): оценка расходилась с totalTonnage и
    // завышала тоннаж. Оценка остаётся фолбэком для старых планов без поля.
    const tonnageEstimate = (w.sessions || []).reduce(
      (a: number, s: any) => a + (s.exercises || []).reduce((b: number, e: any) => {
        const setsN = Math.max(1, num(e.sets) || (e.workSets?.length ?? 1));
        const reps = String(e.reps || '').split('-').reduce((mx, tok) => {
          const n = parseInt(tok, 10);
          return Number.isFinite(n) ? Math.max(mx, n) : mx;
        }, 0) || 1;
        return b + num(e.weight) * setsN * reps;
      }, 0), 0);
    const tonnageFact = typeof w.totalTonnage === 'number' && Number.isFinite(w.totalTonnage) ? w.totalTonnage : null;
    const tonnage = tonnageFact ?? tonnageEstimate;
    return {
      week: num(w.week) || i + 1,
      phase: (w.phase || 'accumulation') as CombatPhase,
      deload: !!w.deload,
      taper: !!w.taper,
      sets: sets,
      tonnage: Math.round(tonnage),
      sessions,
      exercises,
      intensity: weekIntensity(plan!, i),
      volumeShare: 0,
    };
  });

  const maxSets = Math.max(0, ...points.map(p => p.sets));
  const maxTonnage = Math.max(0, ...points.map(p => p.tonnage));
  for (const p of points) p.volumeShare = maxSets > 0 ? p.sets / maxSets : 0;
  const peakWeek = points.reduce((b, p) => (p.sets > b.sets ? p : b), points[0] || ({ week: 0, sets: -1 } as CampWeekPoint)).week;
  const avgSets = points.length ? points.reduce((a, p) => a + p.sets, 0) / points.length : 0;
  const deloadWeeks = points.filter(p => p.deload).length;
  const taperWeeks = points.filter(p => p.taper).length;
  const minSets = points.length ? Math.min(...points.map(p => p.sets)) : 0;
  return {
    points, maxSets, maxTonnage, peakWeek, avgSets, deloadWeeks, taperWeeks,
    volumeRange: points.length > 1 ? maxSets - minSets : 0,
  };
}

/** Точки ломаной для SVG (x = 0..W, y = 0..H, y инвертирован — 0 сверху). */
export function polylinePoints(values: number[], max: number, w: number, h: number, pad = 2): { x: number; y: number }[] {
  const n = values.length;
  if (!n) return [];
  const stepX = n > 1 ? (w - pad * 2) / (n - 1) : 0;
  return values.map((v, i) => ({
    x: pad + i * stepX,
    y: pad + (1 - (max > 0 ? Math.max(0, Math.min(1, v / max)) : 0)) * (h - pad * 2),
  }));
}

// ─── E6.1 / E8.1: ACWR-тренд и траектория веса ─────────────────────────────
//
// Оба ряда — чистые функции: данные приходят аргументом, время не читается
// (никаких Date.now/localStorage внутри), поэтому тесты и UI видят одно и то же.

const DAY_MS = 86400000;

/**
 * Индекс календарного дня из YYYY-MM-DD (UTC-полночь, без DST-скачков).
 * Обратная сверка отсекает «2026-02-31»: Date молча переносит день в март.
 */
function dayIndex(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return null;
  const y = Number(m[1]),
    mo = Number(m[2]),
    d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(t / DAY_MS);
}

function dayIso(day: number): string {
  const d = new Date(day * DAY_MS);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/** Пороги проекта — те же, что в combatACWR (0.8 / 1.3 / 1.5). */
export type AcwrZone = 'undertrained' | 'optimal' | 'caution' | 'dangerous';

export interface AcwrPoint {
  date: string;
  ratio: number;
  zone: AcwrZone;
}

function acwrZone(ratio: number): AcwrZone {
  if (ratio < 0.8) return 'undertrained';
  if (ratio > 1.5) return 'dangerous';
  if (ratio > 1.3) return 'caution';
  return 'optimal';
}

/**
 * ACWR 7/28 по дневным AU (sRPE × минуты).
 *
 * Точка считается ТОЛЬКО там, где есть полные 28 календарных дней истории:
 * иначе хроническая «база» была бы средним по тому, что вспомнили, и ratio
 * врал бы. Пропущенный день внутри покрытия = 0 AU (реальный отдых).
 * ratio = (Σ 7д / 7) / (Σ 28д / 28) — как в combatACWRFromLoads.
 */
export function buildAcwrSeries(dailyLoads: { date: string; load: number }[]): AcwrPoint[] {
  const byDay = new Map<number, number>();
  for (const r of dailyLoads || []) {
    const d = dayIndex(r?.date);
    const load = Number(r?.load);
    if (d === null || !Number.isFinite(load) || load <= 0) continue;
    byDay.set(d, (byDay.get(d) ?? 0) + load);
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  if (!days.length) return [];
  const first = days[0],
    last = days[days.length - 1];
  if (last - first < 27) return []; // меньше 28 календарных дней — не выдумываем базу
  const out: AcwrPoint[] = [];
  let acute = 0,
    chronic = 0;
  for (let d = first; d <= last; d++) {
    const load = byDay.get(d) ?? 0;
    acute += load - (byDay.get(d - 7) ?? 0);
    chronic += load - (byDay.get(d - 28) ?? 0);
    if (d - first < 27) continue;
    if (chronic <= 0) continue; // нулевая база — ratio не существует
    const ratio = acute / 7 / (chronic / 28);
    out.push({ date: dayIso(d), ratio: Math.round(ratio * 100) / 100, zone: acwrZone(ratio) });
  }
  return out;
}

export interface WeightPoint {
  date: string;
  kg: number;
}

export interface WeightSeries {
  points: WeightPoint[];
  /** Средний темп последних 7 дней против предыдущих 7, кг/нед; null если данных мало. */
  trendKgPerWeek: number | null;
  /** Прогноз даты достижения targetKg при текущем темпе; null если темп не отрицательный/мало данных. */
  etaToTargetDays: number | null;
  note: string;
}

/**
 * Траектория веса и честный прогноз.
 *
 * Тренд — среднее последних 7 календарных дней против предыдущих 7; окна
 * привязаны к последнему замеру, а не к «сегодня», поэтому функция
 * детерминирована. ETA — линейный прогноз по последним замерам, а не гарантия:
 * вода/еда/сон двигают вес сильнее, чем жир.
 */
export function buildWeightSeries(
  weighins: WeightPoint[],
  opts?: { targetKg?: number | null; today?: string | null },
): WeightSeries {
  const byDay = new Map<number, WeightPoint>();
  for (const r of weighins || []) {
    const d = dayIndex(r?.date);
    const kg = Number(r?.kg);
    if (d === null || !Number.isFinite(kg) || kg <= 0) continue;
    byDay.set(d, { date: dayIso(d), kg });
  }
  const rows = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  const points = rows.map(([, p]) => p);
  const lastDay = rows.length ? rows[rows.length - 1][0] : null;

  let trendKgPerWeek: number | null = null;
  if (lastDay !== null) {
    const recent = rows.filter(([d]) => d > lastDay - 7).map(([, p]) => p.kg);
    const prev = rows.filter(([d]) => d > lastDay - 14 && d <= lastDay - 7).map(([, p]) => p.kg);
    if (recent.length >= 2 && prev.length >= 2) {
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      trendKgPerWeek = Math.round((mean(recent) - mean(prev)) * 100) / 100;
    }
  }

  const target = opts?.targetKg;
  const current = points.length ? points[points.length - 1].kg : null;
  let etaToTargetDays: number | null = null;
  if (
    typeof target === 'number' &&
    Number.isFinite(target) &&
    current !== null &&
    trendKgPerWeek !== null &&
    trendKgPerWeek < 0 &&
    points.length >= 3
  ) {
    const perDay = -trendKgPerWeek / 7;
    etaToTargetDays = Math.max(0, Math.min(180, Math.ceil((current - target) / perDay)));
  }

  let note: string;
  if (!points.length) note = 'Замеров веса нет — график появится после двух записей.';
  else if (trendKgPerWeek === null) note = 'Мало данных для тренда: нужно ≥2 замера в каждой из двух последних недель.';
  else if (etaToTargetDays === null)
    note = `Тренд ${trendKgPerWeek.toFixed(2)} кг/нед по последним замерам, не гарантия.`;
  else note = `Прогноз по последним замерам (${trendKgPerWeek.toFixed(2)} кг/нед), не гарантия.`;
  return { points, trendKgPerWeek, etaToTargetDays, note };
}
