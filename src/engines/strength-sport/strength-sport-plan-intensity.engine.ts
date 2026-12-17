/**
 * strength-sport-plan-intensity.engine.ts — профиль интенсивности плана ТА/стронга:
 * распределение плановых workSets по %-зонам аналитики журнала и ср./max % ПМ по неделям.
 * Чистые функции без DOM/storage; пороги зон берутся из bandForPct (session-runner), не дублируются.
 */
import type { StrengthSportPlan } from './strength-sport.types';
import { bandForPct, type SessionAnalyticsBandId } from './strength-sport-session-runner.engine';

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
