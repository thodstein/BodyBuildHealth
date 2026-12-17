/**
 * strength-sport-log-progress.engine.ts — прогресс по журналу сессий ТА/стронга (волна 8).
 *
 * Чистый движок (без DOM/storage): переиспользует существующие sessionLogAnalytics,
 * cycleReport, sessionSummary и estimateE1RM (формула Эпли). Никаких новых порогов,
 * формул и PMID: advisories/PR/объёмы — ровно из существующих движков.
 * Данные только из локального журнала he_ss_session_log_v1; e1RM — ориентир, не результат.
 */

import type { StrengthSportPlan } from './strength-sport.types';
import { buildWeekProgress, uniquePlanLogsByWeek, type SSWeekProgress } from './strength-sport-plan-history.engine';
import {
  cycleReport,
  estimateE1RM,
  sessionLogAnalytics,
  sessionSummary,
  type CycleReport,
  type SSessionSetLog,
  type SessionAnalyticsBand,
  type SessionAnalyticsExercise,
  type SessionLogAnalytics,
} from './strength-sport-session-runner.engine';

export interface LogLiftProgress extends SessionAnalyticsExercise {
  /** Максимальный e1RM по логам плана (оценка Эпли; 0 — нет валидных данных). */
  bestE1rmKg: number;
  /** Максимальный фактический вес, кг (0 — нет данных). */
  bestWeightKg: number;
}

export interface LogWeekProgress extends SSWeekProgress {
  /** Максимальный e1RM по логам плана этой недели (оценка Эпли; 0 — нет валидных данных). */
  bestE1rmKg: number;
  /** Максимальный фактический вес по логам плана этой недели, кг (0 — нет данных). */
  bestWeightKg: number;
}

export interface LogProgressTotals {
  plannedSets: number;
  doneSets: number;
  madeSets: number;
  donePct: number;
  madePct: number;
  tonnagePlannedKg: number;
  tonnageDoneKg: number;
}

export interface LogSessionProgress {
  week: number;
  day: number;
  date: string;
  sessionTag: string;
  plannedSets: number;
  loggedSets: number;
  madeSets: number;
  missedSets: number;
  madePct: number | null;
  completionPct: number;
  volumeKg: number;
}

export interface LogProgressReport {
  planId: string;
  hasLogs: boolean;
  analytics: SessionLogAnalytics;
  cycle: CycleReport;
  lifts: LogLiftProgress[];
  bands: SessionAnalyticsBand[];
  sessions: LogSessionProgress[];
  weeks: LogWeekProgress[];
  totals: LogProgressTotals;
  totalPrs: number;
  warnings: string[];
  note: string;
}

export interface LogProgressOptions {
  nowMs?: number;
  sessionLimit?: number;
}

const DEFAULT_SESSION_LIMIT = 8;

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function isObj(x: unknown): x is Record<string, any> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Сводка прогресса по журналу плана. plan == null → null.
 * Логи фильтруются по planId внутри существующих движков; вход не мутируется.
 */
export function buildLogProgress(
  plan: StrengthSportPlan | null | undefined,
  logs?: SSessionSetLog[] | null,
  opts: LogProgressOptions = {},
): LogProgressReport | null {
  if (!plan || !isObj(plan)) return null;
  const list = Array.isArray(logs) ? logs.filter((l) => isObj(l)) : [];
  const analytics = sessionLogAnalytics(plan, list, { nowMs: opts.nowMs });
  const cycle = cycleReport(plan, list);
  const planLogs = list.filter((l) => l && l.planId === plan.id);
  // Дедуп как в buildWeekProgress (ключ сета/id): дубли не завышают e1RM/лучший вес.
  const uniqByWeek = uniquePlanLogsByWeek(plan, list);
  const dedupedLogs = Array.from(uniqByWeek.values()).flat();

  // e1RM/лучший вес по лифтам — та же формула estimateE1RM, что в sessionSummary.
  const bestByEx = new Map<string, { e1rm: number; weight: number }>();
  for (const l of dedupedLogs) {
    const exId = String(l.exerciseId ?? '');
    if (!exId) continue;
    const w = num(l.actualWeightKg);
    const r = num(l.actualReps);
    const e1 = estimateE1RM(w, r);
    const cur = bestByEx.get(exId) ?? { e1rm: 0, weight: 0 };
    if (Number.isFinite(e1) && e1 > cur.e1rm) cur.e1rm = e1;
    if (w > cur.weight) cur.weight = w;
    bestByEx.set(exId, cur);
  }
  const lifts: LogLiftProgress[] = analytics.byExercise.map((ex) => {
    const best = bestByEx.get(ex.exerciseId);
    return {
      ...ex,
      bestE1rmKg: round1(best?.e1rm ?? 0),
      bestWeightKg: round1(best?.weight ?? 0),
    };
  });

  // Сессии: группируем по week+day, метрики — через существующий sessionSummary.
  const groups = new Map<string, { week: number; day: number; date: string; ts: number; sessionTag: string }>();
  for (const l of planLogs) {
    const week = Math.trunc(num(l.week));
    const day = Math.trunc(num(l.day));
    if (!Number.isFinite(week) || !Number.isFinite(day)) continue;
    const key = `${week}:${day}`;
    const ts = num(l.ts);
    const date = String(l.date ?? '');
    const cur = groups.get(key);
    if (!cur) {
      groups.set(key, {
        week,
        day,
        date,
        ts,
        sessionTag: String(l.sessionTag ?? ''),
      });
    } else {
      if (ts > cur.ts) cur.ts = ts;
      if (date && (!cur.date || date > cur.date)) cur.date = date;
      if (!cur.sessionTag && l.sessionTag) cur.sessionTag = String(l.sessionTag);
    }
  }
  const rawLimit = Number(opts.sessionLimit);
  const sessionLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : DEFAULT_SESSION_LIMIT;
  const sessions: LogSessionProgress[] = Array.from(groups.values())
    .sort((a, b) => b.ts - a.ts || b.week - a.week || b.day - a.day)
    .slice(0, sessionLimit)
    .map((g) => {
      const s = sessionSummary(plan, list, { week: g.week, day: g.day });
      const madePct = s.loggedSets > 0 ? round1((s.madeSets / s.loggedSets) * 100) : null;
      return {
        week: g.week,
        day: g.day,
        date: g.date,
        sessionTag: g.sessionTag,
        plannedSets: s.plannedSets,
        loggedSets: s.loggedSets,
        madeSets: s.madeSets,
        missedSets: s.missedSets,
        madePct,
        completionPct: s.completionPct,
        volumeKg: s.volumeKg,
      };
    });

  // Недельная динамика: база — существующий buildWeekProgress (дедуп/фильтр planId там же),
  // сверху — лучший e1RM/вес по тем же уникальным сетам недели (та же формула estimateE1RM).
  const weeks: LogWeekProgress[] = buildWeekProgress(plan, list).map((w) => {
    const weekNo = Number(w.week);
    let bestE1rm = 0;
    let bestWeight = 0;
    for (const l of uniqByWeek.get(weekNo) ?? []) {
      const weight = num(l.actualWeightKg);
      const reps = num(l.actualReps);
      const e1 = estimateE1RM(weight, reps);
      if (Number.isFinite(e1) && e1 > bestE1rm) bestE1rm = e1;
      if (weight > bestWeight) bestWeight = weight;
    }
    return {
      ...w,
      bestE1rmKg: round1(bestE1rm),
      bestWeightKg: round1(bestWeight),
    };
  });

  const totals: LogProgressTotals = (() => {
    let plannedSets = 0;
    let doneSets = 0;
    let madeSets = 0;
    let tonnagePlannedKg = 0;
    let tonnageDoneKg = 0;
    for (const w of weeks) {
      plannedSets += w.plannedSets;
      doneSets += w.doneSets;
      madeSets += w.madeSets;
      tonnagePlannedKg += w.tonnagePlannedKg;
      tonnageDoneKg += w.tonnageDoneKg;
    }
    return {
      plannedSets,
      doneSets,
      madeSets,
      donePct: plannedSets > 0 ? Math.min(100, Math.round((doneSets / plannedSets) * 100)) : 0,
      madePct: doneSets > 0 ? Math.min(100, Math.round((madeSets / doneSets) * 100)) : 0,
      tonnagePlannedKg: round1(tonnagePlannedKg),
      tonnageDoneKg: round1(tonnageDoneKg),
    };
  })();

  const totalPrs = cycle.weeks.reduce((a, w) => a + (Number.isFinite(Number(w.prs)) ? Number(w.prs) : 0), 0);
  const warnings = analytics.advisories.map((a) => a.text).filter(Boolean);
  const note = `${analytics.note} e1RM — оценка Эпли (ориентир, не результат); данные только на устройстве; не медицинская рекомендация.`;

  return {
    planId: plan.id,
    hasLogs: analytics.totalSets > 0,
    analytics,
    cycle,
    lifts,
    bands: analytics.byBand,
    sessions,
    weeks,
    totals,
    totalPrs,
    warnings,
    note,
  };
}

/** Текстовая версия отчёта (копирование/печать). null → честное пустое сообщение. */
export function formatLogProgressText(report: LogProgressReport | null | undefined): string {
  if (!report) return 'Журнал сессий пуст — данные появятся после отметки подходов в «Тренировке».';
  const a = report.analytics;
  const lines: string[] = [];
  lines.push(`Прогресс по журналу (план ${report.planId})`);
  if (!report.hasLogs) {
    lines.push('Журнал сессий пуст — данные появятся после отметки подходов в «Тренировке».');
    lines.push(report.note);
    return lines.join('\n');
  }
  lines.push(`Сетов: ${a.madeSets}/${a.totalSets} · make ${a.makePct != null ? `${a.makePct}%` : '—'}`);
  lines.push(
    `План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%)` +
      ` · тоннаж ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} кг` +
      ` · сделано ${report.totals.madeSets} (${report.totals.madePct}%)`,
  );
  lines.push(
    `Объём 7д: ${a.recent7dVolumeKg} кг · ранее: ${a.prev7dVolumeKg} кг` +
      (a.volumeDeltaPct != null ? ` · Δ ${a.volumeDeltaPct}%` : ' · нет данных за прошлые 7д'),
  );
  const bands = report.bands.filter((b) => b.attempts > 0);
  if (bands.length > 0) {
    lines.push(
      'Зоны: ' +
        bands
          .map((b) => `${b.band}: ${b.made}/${b.attempts}${b.makePct != null ? ` (${b.makePct}%)` : ''}`)
          .join(' · '),
    );
  }
  for (const l of report.lifts) {
    lines.push(
      `- ${l.exerciseName}: ${l.made}/${l.attempts}${l.makePct != null ? ` (${l.makePct}%)` : ''}; лучший e1RM ${l.bestE1rmKg} кг (Эпли); лучший вес ${l.bestWeightKg} кг`,
    );
  }
  for (const w of report.weeks) {
    if (w.doneSets === 0) {
      lines.push(`- нед ${w.week}: 0/${w.plannedSets} сетов · нет записей в журнале`);
    } else {
      lines.push(
        `- нед ${w.week}: ${w.doneSets}/${w.plannedSets} сетов (${w.donePct}%) · тоннаж ${w.tonnageDoneKg}/${w.tonnagePlannedKg} кг · лучший e1RM ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг (Эпли)` : '—'}`,
      );
    }
  }
  lines.push(`PR по неделям (cycleReport): ${report.totalPrs}`);
  if (report.sessions.length > 0) {
    lines.push('Последние сессии:');
    for (const s of report.sessions) {
      lines.push(
        `- нед ${s.week} · день ${s.day}${s.date ? ` (${s.date})` : ''}: ${s.loggedSets}/${s.plannedSets} сетов` +
          ` (${s.completionPct}%), сделано ${s.madeSets}, тоннаж ${s.volumeKg} кг`,
      );
    }
  }
  for (const w of report.warnings) lines.push(`⚠ ${w}`);
  lines.push(report.note);
  return lines.join('\n');
}
