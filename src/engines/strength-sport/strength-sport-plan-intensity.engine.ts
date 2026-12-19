/**
 * strength-sport-plan-intensity.engine.ts — профиль интенсивности плана ТА/стронга:
 * распределение плановых workSets по %-зонам аналитики журнала и ср./max % ПМ по неделям.
 * Чистые функции без DOM/storage; пороги зон берутся из bandForPct (session-runner), не дублируются.
 */
import type { StrengthSportPlan } from './strength-sport.types';
import { canonicalPlanLogs, isSkippedLog } from './strength-sport-plan-history.engine';
import {
  bandForPct,
  plannedPctForLogEntry,
  type SessionAnalyticsBandId,
  type SSessionSetLog,
} from './strength-sport-session-runner.engine';

export interface PlanIntensityWeek {
  week: number;
  phase: string;
  deload: boolean;
  taper: boolean;
  sets: number;
  setsWithPct: number;
  avgPct: number | null;
  maxPct: number | null;
  byBand: Record<SessionAnalyticsBandId, number>;
}

export interface PlanIntensityTotals {
  sets: number;
  setsWithPct: number;
  avgPct: number | null;
  maxPct: number | null;
  byBand: Record<SessionAnalyticsBandId, number>;
}

export interface PlanIntensityReport {
  weeks: PlanIntensityWeek[];
  totals: PlanIntensityTotals;
  note: string;
}

export const PLAN_INTENSITY_NOTE =
  'Плановые % ПМ (workSets[].pct) по зонам аналитики журнала (<70/70–80/80–90/≥90; workSets без pct — unknown). Ориентир методики, не норматив.';

const PLAN_INTENSITY_FACT_NOTE =
  'Факт — из локального журнала сессий: попытки по запланированному % ПМ сета (workSets[setIndex].pct), зона как в аналитике журнала; эвристика приложения, не норматив.';

const BAND_IDS: SessionAnalyticsBandId[] = ['<70', '70-80', '80-90', '>=90', 'unknown'];
const BAND_TEXT: Record<SessionAnalyticsBandId, string> = {
  '<70': '<70',
  '70-80': '70–80',
  '80-90': '80–90',
  '>=90': '≥90',
  unknown: 'unknown',
};

function emptyBands(): Record<SessionAnalyticsBandId, number> {
  return { '<70': 0, '70-80': 0, '80-90': 0, '>=90': 0, unknown: 0 };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/**
 * Профиль интенсивности плана: проход weeksData → sessions → exercises → workSets.
 * Валидный pct — конечное число > 0; иначе сет попадает в unknown (сумма byBand === sets).
 * Вход не мутируется.
 */
export function buildPlanIntensity(plan: StrengthSportPlan | null | undefined): PlanIntensityReport | null {
  if (plan == null || typeof plan !== 'object') return null;

  const totalsBands = emptyBands();
  let totalSets = 0;
  let totalWithPct = 0;
  let totalSumPct = 0;
  let totalMaxPct: number | null = null;

  const rawWeeks = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const weeks: PlanIntensityWeek[] = [];

  for (const wk of rawWeeks) {
    if (!wk || typeof wk !== 'object') continue;

    const weekBands = emptyBands();
    let weekSets = 0;
    let weekWithPct = 0;
    let weekSumPct = 0;
    let weekMaxPct: number | null = null;

    const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
    for (const sess of sessions) {
      if (!sess || typeof sess !== 'object') continue;
      const exercises = Array.isArray(sess.exercises) ? sess.exercises : [];
      for (const ex of exercises) {
        if (!ex || typeof ex !== 'object') continue;
        const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
        for (const ws of workSets) {
          weekSets += 1;
          const pct = Number(ws?.pct);
          if (Number.isFinite(pct) && pct > 0) {
            weekWithPct += 1;
            weekSumPct += pct;
            weekMaxPct = weekMaxPct == null ? pct : Math.max(weekMaxPct, pct);
            weekBands[bandForPct(pct)] += 1;
          } else {
            weekBands[bandForPct(null)] += 1;
          }
        }
      }
    }

    const maxPct = weekWithPct > 0 ? weekMaxPct : null;
    const avgPct = weekWithPct > 0 ? round1(weekSumPct / weekWithPct) : null;

    weeks.push({
      week: Number(wk.week),
      phase: String(wk.phase ?? ''),
      deload: !!wk.deload,
      taper: !!(wk as any).taper,
      sets: weekSets,
      setsWithPct: weekWithPct,
      avgPct,
      maxPct,
      byBand: weekBands,
    });

    totalSets += weekSets;
    totalWithPct += weekWithPct;
    totalSumPct += weekSumPct;
    if (maxPct != null) totalMaxPct = totalMaxPct == null ? maxPct : Math.max(totalMaxPct, maxPct);
    for (const b of BAND_IDS) totalsBands[b] += weekBands[b];
  }

  return {
    weeks,
    totals: {
      sets: totalSets,
      setsWithPct: totalWithPct,
      avgPct: totalWithPct > 0 ? round1(totalSumPct / totalWithPct) : null,
      maxPct: totalWithPct > 0 ? totalMaxPct : null,
      byBand: totalsBands,
    },
    note: PLAN_INTENSITY_NOTE,
  };
}

function bandTextLine(byBand: Record<SessionAnalyticsBandId, number>): string {
  const parts: string[] = [];
  for (const b of ['<70', '70-80', '80-90', '>=90'] as SessionAnalyticsBandId[]) {
    parts.push(`${BAND_TEXT[b]} ${byBand[b] ?? 0}`);
  }
  if ((byBand.unknown ?? 0) > 0) parts.push(`${BAND_TEXT.unknown} ${byBand.unknown}`);
  return parts.join(' · ');
}

export function formatPlanIntensityText(report: PlanIntensityReport | null | undefined): string {
  if (!report) return 'Профиль интенсивности недоступен — нет плана.';
  const lines: string[] = ['Профиль интенсивности плана'];
  for (const w of report.weeks) {
    const meta = [w.phase || '—'];
    if (w.deload) meta.push('разгрузка');
    if (w.taper) meta.push('тапер');
    const avgText = w.avgPct == null ? 'нет данных' : String(w.avgPct);
    const maxText = w.maxPct == null ? '—' : `${w.maxPct}%`;
    lines.push(
      `Нед ${w.week} (${meta.join(', ')}): ${w.sets} сетов · ср. % ${avgText} · max ${maxText} · ${bandTextLine(w.byBand)}`,
    );
  }
  const t = report.totals;
  const totalAvgText = t.avgPct == null ? 'нет данных' : String(t.avgPct);
  const totalMaxText = t.maxPct == null ? '—' : `${t.maxPct}%`;
  lines.push(
    `Итого: ${t.sets} сетов (с pct ${t.setsWithPct}) · ср. % ${totalAvgText} · max ${totalMaxText} · ${bandTextLine(t.byBand)}`,
  );
  lines.push(report.note);
  return lines.join('\n');
}

export interface PlanIntensityFactBand {
  attempts: number;
  made: number;
  makePct: number | null;
}

export interface PlanIntensityFactWeek {
  week: number;
  attempts: number;
  made: number;
  makePct: number | null;
  byBand: Record<SessionAnalyticsBandId, PlanIntensityFactBand>;
}

export interface PlanIntensityFact {
  hasLogs: boolean;
  attempts: number;
  made: number;
  makePct: number | null;
  byBand: Record<SessionAnalyticsBandId, PlanIntensityFactBand>;
  weeks: PlanIntensityFactWeek[];
  note: string;
}

function makePctOf(made: number, attempts: number): number | null {
  if (!(attempts > 0)) return null;
  return Math.round((made / attempts) * 1000) / 10;
}

function emptyFactBands(): Record<SessionAnalyticsBandId, PlanIntensityFactBand> {
  return {
    '<70': { attempts: 0, made: 0, makePct: null },
    '70-80': { attempts: 0, made: 0, makePct: null },
    '80-90': { attempts: 0, made: 0, makePct: null },
    '>=90': { attempts: 0, made: 0, makePct: null },
    unknown: { attempts: 0, made: 0, makePct: null },
  };
}

function finalizeFactBands(bands: Record<SessionAnalyticsBandId, PlanIntensityFactBand>): void {
  for (const b of BAND_IDS) {
    bands[b].makePct = makePctOf(bands[b].made, bands[b].attempts);
  }
}

/**
 * Факт по журналу сессий относительно плана: попытки/засчитано/make% по %-зонам
 * аналитики (та же связка plannedPctForLogEntry + bandForPct, что в sessionLogAnalytics)
 * и по неделям плана. Канонические записи журнала (canonicalPlanLogs: фильтр planId +
 * дедуп слота/id, как в sessionLogAnalytics/cycleReport): дубли одного слота с разными
 * id/ts/невалидной нагрузкой не завышают факт; итог byBand совпадает с
 * sessionLogAnalytics(plan, logs).byBand для того же плана/логов. Записи с неделями вне
 * плана входят в totals, но не в weeks. Вход не мутируется.
 */
export function buildPlanIntensityFact(
  plan: StrengthSportPlan | null | undefined,
  logs?: Array<Partial<SSessionSetLog>> | null,
): PlanIntensityFact | null {
  if (plan == null || typeof plan !== 'object') return null;

  const rawWeeks = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const weeks: PlanIntensityFactWeek[] = [];
  const weekIndexByNo = new Map<number, number>();
  const weekRowByRawIndex = new Map<number, number>();
  for (let rawIdx = 0; rawIdx < rawWeeks.length; rawIdx++) {
    const wk = rawWeeks[rawIdx];
    if (!wk || typeof wk !== 'object') continue;
    const weekNo = Number(wk.week);
    weekRowByRawIndex.set(rawIdx, weeks.length);
    if (Number.isFinite(weekNo) && !weekIndexByNo.has(weekNo)) weekIndexByNo.set(weekNo, weeks.length);
    weeks.push({
      week: weekNo,
      attempts: 0,
      made: 0,
      makePct: null,
      byBand: emptyFactBands(),
    });
  }

  const totalBands = emptyFactBands();
  let attempts = 0;
  let made = 0;

  // Канонические записи (canonicalPlanLogs): при plan.id — фильтр planId + дедуп ключа сета/id,
  // при пустом plan.id — все записи (как в sessionLogAnalytics). Дубли не завышают факт.
  const entries = canonicalPlanLogs(plan, Array.isArray(logs) ? logs : []);
  for (const entry of entries) {
    // Волна 20 (B-3): skipped-запись закрывает слот, но не является попыткой —
    // в факт по %-зонам не входит (согласовано с sessionLogAnalytics.byBand).
    if (isSkippedLog(entry as { skipped?: unknown })) continue;
    const band = bandForPct(plannedPctForLogEntry(plan, entry as SSessionSetLog));
    const isMade = entry.made === true;
    attempts += 1;
    if (isMade) made += 1;
    totalBands[band].attempts += 1;
    if (isMade) totalBands[band].made += 1;

    // Та же нормализация недели, что в plannedPctForLogEntry/findWeek: Math.trunc и
    // точное совпадение номера, иначе fallback по индексу (trunc − 1).
    let wkIdx: number | undefined;
    const rawWeekNo = Number(entry.week);
    if (Number.isFinite(rawWeekNo)) {
      const truncWeek = Math.trunc(rawWeekNo);
      wkIdx = weekIndexByNo.get(truncWeek);
      if (wkIdx === undefined) {
        const idx = truncWeek - 1;
        if (idx >= 0 && idx < rawWeeks.length) wkIdx = weekRowByRawIndex.get(idx);
      }
    }
    if (wkIdx !== undefined) {
      const w = weeks[wkIdx];
      w.attempts += 1;
      if (isMade) w.made += 1;
      w.byBand[band].attempts += 1;
      if (isMade) w.byBand[band].made += 1;
    }
  }

  finalizeFactBands(totalBands);
  for (const w of weeks) {
    w.makePct = makePctOf(w.made, w.attempts);
    finalizeFactBands(w.byBand);
  }

  return {
    hasLogs: attempts > 0,
    attempts,
    made,
    makePct: makePctOf(made, attempts),
    byBand: totalBands,
    weeks,
    note: PLAN_INTENSITY_FACT_NOTE,
  };
}

function factMakePctText(p: number | null): string {
  return p == null ? '—' : `${p}%`;
}

export function formatPlanIntensityFactText(fact: PlanIntensityFact | null | undefined): string {
  if (!fact) return 'Факт по журналу недоступен — нет плана.';
  const lines: string[] = [];
  if (!fact.hasLogs) {
    lines.push('Факт по журналу: нет записей в журнале');
  } else {
    const parts: string[] = [];
    for (const b of ['<70', '70-80', '80-90', '>=90'] as SessionAnalyticsBandId[]) {
      parts.push(`${BAND_TEXT[b]} ${fact.byBand[b].made}/${fact.byBand[b].attempts}`);
    }
    if (fact.byBand.unknown.attempts > 0) {
      parts.push(`${BAND_TEXT.unknown} ${fact.byBand.unknown.made}/${fact.byBand.unknown.attempts}`);
    }
    lines.push(
      `Факт по журналу: ${fact.made}/${fact.attempts} сетов · make ${factMakePctText(fact.makePct)} · ${parts.join(' · ')}`,
    );
  }
  for (const w of fact.weeks) {
    if (w.attempts === 0) {
      lines.push(`Нед ${w.week}: нет записей`);
      continue;
    }
    const bandParts: string[] = [];
    for (const b of BAND_IDS) {
      if (w.byBand[b].attempts > 0) bandParts.push(`${BAND_TEXT[b]} ${w.byBand[b].made}/${w.byBand[b].attempts}`);
    }
    const tail = bandParts.length ? ` · ${bandParts.join(' · ')}` : '';
    lines.push(`Нед ${w.week}: ${w.made}/${w.attempts} · make ${factMakePctText(w.makePct)}${tail}`);
  }
  lines.push(fact.note);
  return lines.join('\n');
}
