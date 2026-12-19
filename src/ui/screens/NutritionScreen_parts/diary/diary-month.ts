/**
 * diary-month.ts — календарная сетка месяца для heatmap дневника.
 *
 * Сетка строится с понедельника и покрывает весь месяц целиком, включая
 * ведущие/хвостовые дни соседних месяцев (inMonth=false). Даты собираются
 * строго локально (parseDateOnly/formatDate) — UTC-преобразование
 * уводило бы соседние дни в чужие месяцы в зонах западнее UTC.
 */
import { formatDate, parseDateOnly } from '../../../../core/utils/date-utils';

export interface MonthCell {
  date: string;
  kcal: number;
  pct: number | null;
  level: 0 | 1 | 2 | 3 | 4;
  inMonth: boolean;
}

interface DaySummary {
  kcal: number;
  hasData: boolean;
  pct: number | null;
}

function summarizeDay(date: string, diaryData: Record<string, any>, targetKcal: number): DaySummary {
  const meals = diaryData?.[date]?.meals;
  let kcal = 0;
  let hasData = false;
  if (meals && typeof meals === 'object') {
    for (const items of Object.values(meals)) {
      // Защитно: не-массивы в приёмах пропускаем, а не падаем.
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        hasData = true;
        kcal += Number(item?.kcal) || 0;
      }
    }
  }
  const pct = hasData && targetKcal > 0 ? (kcal / targetKcal) * 100 : null;
  return { kcal, hasData, pct };
}

function levelFor(summary: DaySummary): MonthCell['level'] {
  if (!summary.hasData || summary.pct === null) return 0;
  if (summary.pct < 50) return 1;
  if (summary.pct < 85) return 2;
  if (summary.pct <= 115) return 3;
  return 4;
}

export function buildMonthCells(
  year: number,
  month: number,
  diaryData: Record<string, any>,
  targetKcal: number,
): MonthCell[] {
  const first = new Date(year, month, 1);
  const y = first.getFullYear();
  const m = first.getMonth();
  // Сдвиг к понедельнику: Вс=0 → 6, Пн=1 → 0, …, Сб=6 → 5.
  const leading = (first.getDay() + 6) % 7;
  const start = new Date(y, m, 1 - leading);
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const total = Math.ceil((leading + daysInMonth) / 7) * 7;

  const cells: MonthCell[] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const date = formatDate(d);
    const summary = summarizeDay(date, diaryData || {}, targetKcal);
    cells.push({
      date,
      kcal: summary.kcal,
      pct: summary.pct,
      level: levelFor(summary),
      inMonth: d.getFullYear() === y && d.getMonth() === m,
    });
  }
  return cells;
}

/**
 * Подряд идущие дни «в цели» (85–115% дневной цели), считая назад от todayISO.
 * Если сегодня данных ещё нет — серия считается со вчера (день не сломан,
 * просто не записан). Если сегодня данные есть, но вне цели, — серия 0.
 */
export function calcGoalStreak(diaryData: Record<string, any>, targetKcal: number, todayISO: string): number {
  if (!targetKcal || targetKcal <= 0) return 0;
  const cursor = parseDateOnly(todayISO);
  const todaySummary = summarizeDay(formatDate(cursor), diaryData || {}, targetKcal);
  if (!todaySummary.hasData) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const summary = summarizeDay(formatDate(cursor), diaryData || {}, targetKcal);
    if (!summary.hasData || summary.pct === null || summary.pct < 85 || summary.pct > 115) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
