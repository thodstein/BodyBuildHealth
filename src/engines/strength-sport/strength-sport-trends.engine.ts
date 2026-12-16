/**
 * strength-sport-trends.engine.ts — тренды восстановления/сна/SRSS для ТА/стронга (P1-12).
 *
 * Только НАБЛЮДАТЕЛЬНЫЕ подсказки (advisory): вес/объём плана автоматически не меняются.
 * В соревновательной ТА РКИ по этим сигналам нет; уровни — низкий/эвристика.
 * Источники (локальные ключи):
 *  - `he_ss_checkin_v1` — недельный чек-ин (planner-pro: 5 шкал 1–5, дефолт «норма» 3);
 *  - `he_sleep_diary`   — дневник сна {date, hours, quality?};
 *  - `he_hrv_log`       — HRV (strength-sport-hrv.engine: HRVSample[] | number[]);
 *  - `he_srpe_sessions` / `he_training_log` — sRPE-сессии {date, sRPE (RPE 1–10), durationMin}
 *    или старые {date?, load}: нагрузка = sRPE × durationMin (load приоритетом).
 *
 * ACWR для sRPE — существующая эвристика приложения `acwrEwmaSS` (α=0.25, acute 7 / chronic 28):
 * зоны 0.8–1.3 / 1.3–1.5 / >1.5 — не норма из РКИ ТА; ориентир по наблюдению сводки нагрузки 21 д
 * (PMID 33276325, элита ТА; в доке §4/§9.3 — низкий уровень).
 *
 * Волатильность объёма до тейпера (P1-12): эвристика по недельным totalTonnage/totalSets плана —
 * перепад ≥35% между соседними рабочими неделями за последние ~3 недели до финальной недели.
 */
import { acwrEwmaSS } from './strength-sport-diary.engine';
import { hrvReport } from './strength-sport-hrv.engine';
import { scoreCheckin } from './strength-sport-planner-pro.engine';
import { isIsoDate, shiftIsoDate } from '../../core/local-date';
import type { StrengthSportPlan, StrengthSportWeek } from './strength-sport.types';

export const TRENDS_NOTE =
  'Наблюдательные тренды (сон/чек-ин/HRV/SRSS): в соревновательной ТА РКИ нет, это ориентир для разговора с тренером; вес и объём автоматически не меняются.';

export interface SleepTrendPoint {
  date: string | null;
  hours: number | null;
  quality: number | null;
}

export interface CheckinTrendPoint {
  date: string | null;
  score: number;
  suggestDeload: boolean;
  sleep: number;
  eventFatigue: number;
}

export interface SrpeTrendPoint {
  date: string | null;
  load: number;
}

export interface RecoveryTrends {
  sleep: {
    points: SleepTrendPoint[];
    avgHours: number | null;
    deltaHours: number | null;
  };
  checkins: {
    points: CheckinTrendPoint[];
    avgScore: number | null;
    deltaScore: number | null;
    suggestDeloadCount: number;
  };
  hrv: {
    mean: number | null;
    last: number | null;
    zone: string | null;
  };
  srpe: {
    points: SrpeTrendPoint[];
    acwr: { acute: number; chronic: number; ratio: number; zone: string } | null;
  };
  warnings: string[];
  note: string;
  source: string;
}

export interface TrendsInput {
  checkins?: any[];
  sleep?: any[];
  hrv?: any[];
  srpe?: any[];
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function sortedByDate<T extends { date: string | null }>(arr: T[]): T[] {
  return [...arr].sort((a, b) => {
    if (a.date && b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    if (a.date && !b.date) return 1;
    if (!a.date && b.date) return -1;
    return 0;
  });
}

/** Валидный календарный день YYYY-MM-DD из строки даты/ISO-даты. */
function isoDayOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const day = v.trim().slice(0, 10);
  return isIsoDate(day) ? day : null;
}

/**
 * Нагрузка sRPE-сессии: `load` (>0) приоритетом (старые записи/дневник),
 * иначе RPE 1–10 (`sRPE`/`rpe`/`RPE`) × длительность (`durationMin`/`duration`).
 * Один только RPE без длительности — не нагрузка (пропуск).
 */
function srpeSessionLoad(s: any): number | null {
  if (!s || typeof s !== 'object') return null;
  const load = num(s.load);
  if (load != null && load > 0) return load;
  const rpe = num(s.sRPE ?? s.srpe ?? s.rpe ?? s.RPE);
  const dur = num(s.durationMin ?? s.duration);
  if (rpe != null && rpe >= 1 && rpe <= 10 && dur != null && dur > 0) return rpe * dur;
  return null;
}

/**
 * ACWR sRPE: дневные суммы по календарным дням в окне maxDate-27..maxDate
 * (пропущенные дни = 0). Без валидных дат — fallback на последние 28 записей.
 * Меньше 7 валидных дневных точек — null (данных для ACWR недостаточно).
 */
function srpeAcwrFor(allPts: SrpeTrendPoint[], last28: SrpeTrendPoint[]): RecoveryTrends['srpe']['acwr'] {
  const validDated: Array<{ day: string; load: number }> = [];
  for (const p of allPts) {
    const day = isoDayOf(p.date);
    if (day) validDated.push({ day, load: p.load });
  }
  if (validDated.length === 0) {
    if (last28.length < 7) return null;
    return acwrEwmaSS(last28.map((p) => p.load));
  }
  const maxDay = validDated.reduce((m, p) => (p.day > m ? p.day : m), validDated[0].day);
  const windowStart = shiftIsoDate(maxDay, -27);
  const sums = new Map<string, number>();
  for (const p of validDated) {
    if (p.day < windowStart || p.day > maxDay) continue;
    sums.set(p.day, (sums.get(p.day) || 0) + p.load);
  }
  if (sums.size < 7) return null;
  const dailyLoads: number[] = [];
  for (let i = 27; i >= 0; i--) dailyLoads.push(sums.get(shiftIsoDate(maxDay, -i)) || 0);
  return acwrEwmaSS(dailyLoads);
}

function deltaLastFirst(values: number[]): number | null {
  if (values.length < 2) return null;
  // Сравниваем среднее последних двух точек с средним первых двух (устойчивее к одному выбросу).
  const first = values.length >= 2 ? (values[0] + values[1]) / 2 : values[0];
  const last =
    values.length >= 4
      ? (values[values.length - 1] + values[values.length - 2]) / 2
      : values.length >= 2
        ? (values[values.length - 1] + values[values.length - 2]) / 2
        : values[values.length - 1];
  return round1(last - first);
}

export function buildRecoveryTrends(input: TrendsInput): RecoveryTrends {
  const warnings: string[] = [];

  // --- Сон ---
  const sleepPts = sortedByDate(
    (Array.isArray(input.sleep) ? input.sleep : [])
      .map((s) => ({
        date: typeof s?.date === 'string' ? s.date : null,
        hours: num(s?.hours ?? s?.sleepHours),
        quality: num(s?.quality),
      }))
      .filter((s) => s.hours != null && s.hours > 0),
  ).slice(-14);
  const sleepVals = sleepPts.map((p) => p.hours as number);
  const sleepAvg = sleepVals.length ? round1(sleepVals.reduce((a, b) => a + b, 0) / sleepVals.length) : null;
  const sleepDelta = deltaLastFirst(sleepVals);
  if (sleepAvg != null && sleepVals.some((h) => h < 6)) {
    warnings.push('Есть дни со сном <6 ч — восстановление может страдать (наблюдение; не диагноз).');
  }

  // --- Чек-ин ---
  const checkinPts = sortedByDate(
    (Array.isArray(input.checkins) ? input.checkins : [])
      .filter((c) => c && typeof c === 'object')
      .map((c) => {
        const sc = scoreCheckin({
          eventFatigue: num(c.eventFatigue) ?? 3,
          grip: num(c.grip) ?? 3,
          back: num(c.back) ?? 3,
          sleep: num(c.sleep) ?? 3,
          appetite: num(c.appetite) ?? 3,
        });
        return {
          date: typeof c.date === 'string' ? c.date : null,
          score: sc.score,
          suggestDeload: sc.suggestDeload,
          sleep: num(c.sleep) ?? 3,
          eventFatigue: num(c.eventFatigue) ?? 3,
        };
      }),
  ).slice(-12);
  const scoreVals = checkinPts.map((p) => p.score);
  const checkinAvg = scoreVals.length ? round1(scoreVals.reduce((a, b) => a + b, 0) / scoreVals.length) : null;
  const checkinDelta = deltaLastFirst(scoreVals);
  const suggestDeloadCount = checkinPts.filter((p) => p.suggestDeload).length;
  if (checkinPts.length && checkinPts[checkinPts.length - 1].suggestDeload) {
    warnings.push('Последний чек-ин в зоне «предложить делод» (5 шкал, эвристика приложения) — обсудите с тренером.');
  }

  // --- HRV ---
  let hrvMean: number | null = null;
  let hrvLast: number | null = null;
  let hrvZone: string | null = null;
  if (Array.isArray(input.hrv) && input.hrv.length) {
    const samples = input.hrv
      .map((h) => (typeof h === 'number' ? h : num(h?.hrvMs)))
      .filter((v): v is number => v != null && v > 0);
    const rep = hrvReport(samples);
    if (rep) {
      hrvMean = round1(rep.mean);
      hrvLast = round1(rep.last);
      hrvZone = rep.zone;
      if (rep.zone === 'dangerous') {
        warnings.push('HRV в зоне «dangerous» относительно личной базы (advisory, малые выборки; не автоправка веса).');
      } else if (rep.zone === 'caution') {
        warnings.push('HRV в зоне «caution» относительно личной базы (advisory).');
      }
    }
  }

  // --- SRSS / sRPE ---
  const srpeAll: SrpeTrendPoint[] = sortedByDate(
    (Array.isArray(input.srpe) ? input.srpe : [])
      .map((s): SrpeTrendPoint | null => {
        const load = srpeSessionLoad(s);
        if (load == null || load <= 0) return null;
        const date = typeof s?.date === 'string' ? s.date : typeof s?.dateISO === 'string' ? s.dateISO : null;
        return { date, load };
      })
      .filter((s): s is SrpeTrendPoint => s != null),
  );
  const srpePts = srpeAll.slice(-28);
  let srpeAcwr: RecoveryTrends['srpe']['acwr'] = null;
  const acwr = srpeAcwrFor(srpeAll, srpePts);
  if (acwr) {
    srpeAcwr = acwr;
    if (acwr.zone === 'dangerous') {
      warnings.push(
        'sRPE-нагрузка: зона dangerous (эвристика приложения, ориентир — наблюдение элиты ТА, PMID 33276325; не РКИ).',
      );
    } else if (acwr.zone === 'caution') {
      warnings.push('sRPE-нагрузка: зона caution (эвристика приложения; не РКИ).');
    }
  }

  return {
    sleep: { points: sleepPts, avgHours: sleepAvg, deltaHours: sleepDelta },
    checkins: { points: checkinPts, avgScore: checkinAvg, deltaScore: checkinDelta, suggestDeloadCount },
    hrv: { mean: hrvMean, last: hrvLast, zone: hrvZone },
    srpe: { points: srpePts, acwr: srpeAcwr },
    warnings,
    note: TRENDS_NOTE,
    source:
      'Локальные дневники (he_sleep_diary, he_ss_checkin_v1, he_hrv_log, he_srpe_sessions/he_training_log); ACWR EWMA — эвристика acwrEwmaSS (α=0.25); PMID 33276325 — наблюдение, элита ТА (низкий).',
  };
}

/** Собрать входы трендов из localStorage (try/catch; отсутствие ключей = пустые массивы). */
export function loadTrendsInputs(): Required<TrendsInput> {
  const read = (key: string): any[] => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  };
  const srpeRaw = read('he_srpe_sessions');
  return {
    checkins: read('he_ss_checkin_v1'),
    sleep: read('he_sleep_diary'),
    hrv: read('he_hrv_log'),
    srpe: srpeRaw.length ? srpeRaw : read('he_training_log'),
  };
}

export function buildRecoveryTrendsFromStorage(): RecoveryTrends {
  return buildRecoveryTrends(loadTrendsInputs());
}

/** Текст для копирования (короткая сводка трендов). */
export function buildTrendsText(r: RecoveryTrends): string {
  const lines: string[] = ['Тренды восстановления (наблюдательные, не автоправка веса)'];
  lines.push(
    `Сон: ${r.sleep.avgHours != null ? `${r.sleep.avgHours} ч` : 'нет данных'}${r.sleep.deltaHours != null ? ` (динамика ${r.sleep.deltaHours > 0 ? '+' : ''}${r.sleep.deltaHours} ч)` : ''}`,
  );
  lines.push(
    `Чек-ин: ${r.checkins.avgScore != null ? `${r.checkins.avgScore}/5` : 'нет данных'}${r.checkins.deltaScore != null ? ` (динамика ${r.checkins.deltaScore > 0 ? '+' : ''}${r.checkins.deltaScore})` : ''}`,
  );
  lines.push(`HRV: ${r.hrv.mean != null ? `среднее ${r.hrv.mean} мс, зона ${r.hrv.zone}` : 'нет данных'}`);
  lines.push(
    `sRPE ACWR: ${r.srpe.acwr ? `ratio ${r.srpe.acwr.ratio} (${r.srpe.acwr.zone})` : 'недостаточно данных (нужно ≥7 записей)'}`,
  );
  for (const w of r.warnings) lines.push(`! ${w}`);
  lines.push(r.note);
  return lines.join('\n');
}

/**
 * Волатильность недельной нагрузки в рабочие недели перед финальной (тейпером/пиком):
 * оценка по totalTonnage (если 0 — по сумме сетов). Возвращает максимальный перепад между
 * соседними рабочими неделями в последних ~3 неделях перед финальной неделей.
 * Эвристика приложения: порог ≥35% — повод выровнять объём, не медицинская норма.
 */
export interface LoadVolatility {
  maxJumpPct: number | null;
  high: boolean;
  fromWeek: number | null;
  toWeek: number | null;
  warning: string | null;
}

export const TAPER_VOLATILITY_HEURISTIC_PCT = 35;

function weekLoad(wk: StrengthSportWeek): number {
  const tonnage = Number(wk.totalTonnage);
  if (Number.isFinite(tonnage) && tonnage > 0) return tonnage;
  try {
    const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
    let sum = 0;
    for (const s of sessions) {
      for (const e of s.exercises || []) {
        for (const ws of e.workSets || []) sum += (Number(ws.weight) || 0) * (Number(ws.reps) || 0);
      }
    }
    if (sum > 0) return sum;
    return sessions.reduce((a, s) => a + (s.exercises || []).reduce((x, e) => x + (Number(e.sets) || 0), 0), 0);
  } catch {
    return 0;
  }
}

export function weeklyLoadVolatility(weeksData: StrengthSportWeek[] | undefined | null): LoadVolatility {
  const empty: LoadVolatility = { maxJumpPct: null, high: false, fromWeek: null, toWeek: null, warning: null };
  const weeks = (Array.isArray(weeksData) ? weeksData : []).filter((w) => w && Number.isFinite(Number(w.week)));
  if (weeks.length < 3) return empty;
  // Финальная неделя (пик/тейпер) исключается; берём рабочие недели перед ней (не deload/taper), последние 4.
  const working = weeks
    .slice(0, -1)
    .filter((w) => !w.taper && !w.deload)
    .slice(-4);
  if (working.length < 2) return empty;
  const loads = working.map(weekLoad);
  let maxJump = 0;
  let fromWeek: number | null = null;
  let toWeek: number | null = null;
  for (let i = 1; i < loads.length; i++) {
    const prev = loads[i - 1];
    const cur = loads[i];
    if (!(prev > 0)) continue;
    const jump = (Math.abs(cur - prev) / prev) * 100;
    if (jump > maxJump) {
      maxJump = jump;
      fromWeek = Number(working[i - 1].week);
      toWeek = Number(working[i].week);
    }
  }
  const maxJumpPct = round1(maxJump);
  const high = maxJumpPct >= TAPER_VOLATILITY_HEURISTIC_PCT;
  const warning = high
    ? `Волатильность объёма до тейпера: перепад ${maxJumpPct}% между неделями ${fromWeek}→${toWeek} (≥${TAPER_VOLATILITY_HEURISTIC_PCT}% — эвристика приложения, РКИ в ТА нет). Выровняйте нагрузку за 3 недели (21 д) до старта; вес не меняется автоматически.`
    : null;
  return { maxJumpPct, high, fromWeek, toWeek, warning };
}
