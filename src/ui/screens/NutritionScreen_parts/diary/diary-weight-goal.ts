/**
 * diary-weight-goal.ts — подсказка «вес стоит, а цель соблюдается — можно
 * скорректировать ккал».
 *
 * Срабатывает только при честной статистике: последние 14 календарных дней,
 * не меньше 10 дней с позициями в дневнике, среднее выполнение цели ≥90% и
 * вес по записям внутри окна фактически плоский (±0,3 кг по средним первых и
 * последних трёх записей). Цель автоматически НЕ меняется — это лишь текст
 * подсказки для пользователя.
 */
import { formatDate, parseDateOnly } from '../../../../core/utils/date-utils';

export interface WeightGoalSuggestion {
  direction: 'up' | 'down';
  deltaKcal: number;
  text: string;
  avgAdherencePct: number;
  weightDeltaKg: number;
  daysUsed: number;
}

function round1(value: number): number {
  const r = Math.round(value * 10) / 10;
  return r === 0 ? 0 : r;
}

function mean(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function summarizeDay(date: string, diaryData: Record<string, any>): { kcal: number; hasData: boolean } {
  const meals = diaryData?.[date]?.meals;
  let kcal = 0;
  let hasData = false;
  if (meals && typeof meals === 'object') {
    for (const items of Object.values(meals)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        hasData = true;
        kcal += Number(item?.kcal) || 0;
      }
    }
  }
  return { kcal, hasData };
}

export function suggestKcalAdjustment(input: {
  diaryData: Record<string, any>;
  weightEntries: Array<{ date: string; weight: number }>;
  targetKcal: number;
  goal?: string;
  todayISO: string;
}): WeightGoalSuggestion | null {
  const { diaryData, weightEntries, targetKcal, goal, todayISO } = input;
  if (!targetKcal || targetKcal <= 0) return null;

  const g = (goal || '').toLowerCase();
  const isMass = /mass|bulk|gain|muscle|набор|масс/.test(g);
  const isCut = /cut|loss|deficit|lean|похуд|сушк|дефицит/.test(g);
  if (!isMass && !isCut) return null;

  // Окно — последние 14 календарных дней, заканчивая сегодня включительно.
  const end = parseDateOnly(todayISO);
  const start = new Date(end);
  start.setDate(start.getDate() - 13);
  const startISO = formatDate(start);
  const endISO = formatDate(end);

  const loggedKcals: number[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const summary = summarizeDay(formatDate(d), diaryData || {});
    if (summary.hasData) loggedKcals.push(summary.kcal);
  }
  if (loggedKcals.length < 10) return null;

  const avgAdherencePct = Math.round((mean(loggedKcals) / targetKcal) * 100);
  if (avgAdherencePct < 90) return null;

  const entries = (weightEntries || [])
    .filter(
      (e) =>
        e && typeof e.date === 'string' && e.date >= startISO && e.date <= endISO && Number.isFinite(Number(e.weight)),
    )
    .map((e) => ({ date: e.date, weight: Number(e.weight) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (entries.length < 4) return null;

  const spanDays = Math.round(
    (parseDateOnly(entries[entries.length - 1].date).getTime() - parseDateOnly(entries[0].date).getTime()) / 86400000,
  );
  if (spanDays < 7) return null;

  const firstMean = mean(entries.slice(0, 3).map((e) => e.weight));
  const lastMean = mean(entries.slice(-3).map((e) => e.weight));
  const weightDeltaKg = round1(round1(lastMean) - round1(firstMean));
  if (Math.abs(weightDeltaKg) > 0.3) return null;

  const fmt = weightDeltaKg > 0 ? `+${weightDeltaKg.toFixed(1)}` : weightDeltaKg.toFixed(1);
  const base = {
    avgAdherencePct,
    weightDeltaKg,
    daysUsed: loggedKcals.length,
  };
  if (isMass) {
    return {
      ...base,
      direction: 'up',
      deltaKcal: 150,
      text: `Вес почти не меняется (${fmt} кг за 2 недели) при соблюдении цели на ${avgAdherencePct}% — для набора можно добавить +150 ккал/день. Цель автоматически не меняется.`,
    };
  }
  return {
    ...base,
    direction: 'down',
    deltaKcal: -150,
    text: `Вес почти не меняется (${fmt} кг за 2 недели) при соблюдении цели на ${avgAdherencePct}% — можно углубить дефицит на 150 ккал/день. Цель автоматически не меняется.`,
  };
}
