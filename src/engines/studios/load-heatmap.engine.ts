/**
 * load-heatmap.engine.ts — L-P5: календарь нагрузки и heatmap активности.
 *
 * Окно — последовательные локальные календарные дни (YYYY-MM-DD), заканчивающиеся
 * `today` (по умолчанию — локальная сегодняшняя дата), без UTC-сдвига. Нагрузка
 * сессии: явный `load`, иначе `sessionLoad(sRPE, durationMin)` из training-load.engine
 * (session RPE × длительность, AU); сессии без нагрузки/сRPE/длительности не считаются
 * активностью. Уровни 1..4 — доли от максимальной дневной нагрузки окна (≤25/50/75/>75%),
 * это визуальная эвристика, а не медицинская шкала. Недели — календарные (с понедельника),
 * крайние недели окна могут быть неполными; при разворачивании weeks === days.
 */
import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';
import { sessionLoad } from '../pro/training-load.engine';

export interface HeatmapSessionLike {
  date: string;
  sRPE?: number;
  durationMin?: number;
  load?: number;
}

export interface HeatmapDay {
  date: string;
  load: number;
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface LoadHeatmapResult {
  days: HeatmapDay[];
  weeks: HeatmapDay[][];
  maxLoad: number;
  activeDays: number;
  totalLoad: number;
  streakDays: number;
}

/** Окно по умолчанию — 26 недель (182 дня). */
export const HEATMAP_DEFAULT_DAYS = 182;
const HEATMAP_MAX_DAYS = 3660;

const round1 = (v: number): number => Math.round(v * 10) / 10;

function resolveLoad(s: HeatmapSessionLike): number {
  if (typeof s.load === 'number' && Number.isFinite(s.load)) return Math.max(0, s.load);
  if (
    typeof s.sRPE === 'number' &&
    Number.isFinite(s.sRPE) &&
    typeof s.durationMin === 'number' &&
    Number.isFinite(s.durationMin)
  ) {
    return sessionLoad(s.sRPE, s.durationMin);
  }
  return 0;
}

function levelFor(load: number, maxLoad: number): HeatmapDay['level'] {
  if (!(load > 0) || !(maxLoad > 0)) return 0;
  if (load <= maxLoad * 0.25) return 1;
  if (load <= maxLoad * 0.5) return 2;
  if (load <= maxLoad * 0.75) return 3;
  return 4;
}

/**
 * Строит heatmap нагрузки за `opts.days` дней (по умолчанию 182, клампится в [1, 3660]),
 * заканчиваясь на `opts.today` (невалидная/отсутствующая → локальная сегодняшняя дата).
 */
export function buildLoadHeatmap(
  sessions: HeatmapSessionLike[],
  opts: { today?: string; days?: number } = {},
): LoadHeatmapResult {
  const rawDays =
    typeof opts.days === 'number' && Number.isFinite(opts.days) ? Math.floor(opts.days) : HEATMAP_DEFAULT_DAYS;
  const dayCount = Math.max(1, Math.min(HEATMAP_MAX_DAYS, rawDays));
  const today = typeof opts.today === 'string' && isIsoDate(opts.today) ? opts.today : localIsoDate();
  const start = shiftIsoDate(today, -(dayCount - 1));

  // Агрегация по датам внутри окна; невалидные/внеоконные даты и нулевая нагрузка игнорируются.
  const totals = new Map<string, { load: number; sessions: number }>();
  const list = Array.isArray(sessions) ? sessions : [];
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    if (typeof s.date !== 'string' || !isIsoDate(s.date)) continue;
    if (s.date < start || s.date > today) continue;
    const load = resolveLoad(s);
    if (!(load > 0)) continue;
    const cur = totals.get(s.date) ?? { load: 0, sessions: 0 };
    cur.load += load;
    cur.sessions += 1;
    totals.set(s.date, cur);
  }

  let maxLoadRaw = 0;
  for (const v of totals.values()) if (v.load > maxLoadRaw) maxLoadRaw = v.load;
  const maxLoad = round1(maxLoadRaw);

  const days: HeatmapDay[] = [];
  let activeDays = 0;
  let totalLoadRaw = 0;
  for (let i = 0; i < dayCount; i++) {
    const date = shiftIsoDate(start, i);
    const agg = totals.get(date);
    const load = agg ? round1(agg.load) : 0;
    if (load > 0) {
      activeDays += 1;
      totalLoadRaw += load;
    }
    days.push({
      date,
      load,
      sessions: agg && load > 0 ? agg.sessions : 0,
      level: levelFor(load, maxLoad),
    });
  }

  // Недели — календарные (понедельник–воскресенье); первая/последняя могут быть неполными.
  const weeks: HeatmapDay[][] = [];
  let currentWeekKey: string | null = null;
  for (const day of days) {
    const weekKey = mondayOfIso(day.date) ?? day.date;
    if (currentWeekKey === null || weekKey !== currentWeekKey) {
      weeks.push([day]);
      currentWeekKey = weekKey;
    } else {
      weeks[weeks.length - 1].push(day);
    }
  }

  // Серия активных дней подряд, заканчивающаяся сегодня (0, если сегодня нагрузки нет).
  let streakDays = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].load > 0) streakDays += 1;
    else break;
  }

  return {
    days,
    weeks,
    maxLoad,
    activeDays,
    totalLoad: round1(totalLoadRaw),
    streakDays,
  };
}
