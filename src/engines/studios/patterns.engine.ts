/**
 * patterns.engine.ts — R-02: простые инсайты по дневнику питания и весу за 8 недель.
 *
 * Чистый детерминированный расчёт без wall-clock и RNG: окно 8 недель отсчитывается
 * от `today` (если задан и валиден) или от самой свежей даты в сериях.
 * Инсайты выдаются только при достатке данных (минимумы по дням/точкам указаны в evidence),
 * иначе возвращается пустой массив — без морализаторства и выдуманных выводов.
 */
import { isIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';

export interface PatternInput {
  weightSeries: { date: string; weightKg: number }[];
  intakeSeries: { date: string; kcal: number; proteinG?: number; mealsCount?: number; weekend?: boolean }[];
  targetKcal?: number | null;
  proteinTargetG?: number | null;
  today?: string;
}

export interface PatternInsight {
  id: string;
  text: string;
  tone: 'info' | 'warn' | 'ok';
  evidence: string;
}

interface WeightPoint {
  date: string;
  kg: number;
}

interface IntakeDay {
  date: string;
  kcal: number;
  proteinG?: number;
  weekend?: boolean;
}

const LOOKBACK_DAYS = 56; // 8 недель
const MAX_DAY_KCAL = 20000;
const WEEKEND_OVERSHOOT_RATIO = 1.15;
const WEIGHT_PLATEAU_WINDOW_DAYS = 14;
const WEIGHT_PLATEAU_RANGE_KG = 0.3;
const TOP_DAY_RATIO = 1.4;

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round2 = (v: number): number => Math.round(v * 100) / 100;

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function normalizeWeights(series: PatternInput['weightSeries'] | undefined): WeightPoint[] {
  if (!Array.isArray(series)) return [];
  const byDate = new Map<string, number>();
  for (const raw of series) {
    if (!raw || typeof raw !== 'object') continue;
    const date = raw.date;
    const kg = raw.weightKg;
    if (typeof date !== 'string' || !isIsoDate(date)) continue;
    if (!isFiniteNumber(kg) || kg <= 0) continue;
    byDate.set(date, kg);
  }
  return [...byDate.entries()].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeIntake(series: PatternInput['intakeSeries'] | undefined): IntakeDay[] {
  if (!Array.isArray(series)) return [];
  const byDate = new Map<string, IntakeDay>();
  for (const raw of series) {
    if (!raw || typeof raw !== 'object') continue;
    const date = raw.date;
    const kcal = raw.kcal;
    if (typeof date !== 'string' || !isIsoDate(date)) continue;
    if (!isFiniteNumber(kcal) || kcal <= 0 || kcal >= MAX_DAY_KCAL) continue;
    const proteinG = isFiniteNumber(raw.proteinG) && raw.proteinG >= 0 ? raw.proteinG : undefined;
    const weekend = typeof raw.weekend === 'boolean' ? raw.weekend : undefined;
    byDate.set(date, { date, kcal, proteinG, weekend });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function resolveAnchor(today: string | undefined, weights: WeightPoint[], intake: IntakeDay[]): string | null {
  if (typeof today === 'string' && isIsoDate(today)) return today;
  let latest: string | null = null;
  for (const w of weights) if (latest === null || w.date > latest) latest = w.date;
  for (const d of intake) if (latest === null || d.date > latest) latest = d.date;
  return latest;
}

function isWeekendDay(day: IntakeDay): boolean {
  if (day.weekend === true) return true;
  if (day.weekend === false) return false;
  const parsed = parseLocalIsoDate(day.date);
  if (!parsed) return false;
  const dow = parsed.getDay();
  return dow === 0 || dow === 6;
}

export function analyzeNutritionPatterns(input: PatternInput): PatternInsight[] {
  const weights = normalizeWeights(input?.weightSeries);
  const intake = normalizeIntake(input?.intakeSeries);
  if (weights.length === 0 && intake.length === 0) return [];

  const anchor = resolveAnchor(input?.today, weights, intake);
  if (anchor === null) return [];

  const start = shiftIsoDate(anchor, -(LOOKBACK_DAYS - 1));
  const weightsWindow = weights.filter((w) => w.date >= start && w.date <= anchor);
  const intakeWindow = intake.filter((d) => d.date >= start && d.date <= anchor);
  if (weightsWindow.length === 0 && intakeWindow.length === 0) return [];

  const insights: PatternInsight[] = [];

  // 1. Выходные дороже будней: средние по выходным выше средних по будням более чем на 15%.
  const weekendDays = intakeWindow.filter((d) => isWeekendDay(d));
  const weekdayDays = intakeWindow.filter((d) => !isWeekendDay(d));
  if (weekendDays.length >= 2 && weekdayDays.length >= 3) {
    const weekendAvg = mean(weekendDays.map((d) => d.kcal));
    const weekdayAvg = mean(weekdayDays.map((d) => d.kcal));
    if (
      weekendAvg !== null &&
      weekdayAvg !== null &&
      weekdayAvg > 0 &&
      weekendAvg > weekdayAvg * WEEKEND_OVERSHOOT_RATIO
    ) {
      const pct = Math.round(((weekendAvg - weekdayAvg) / weekdayAvg) * 100);
      insights.push({
        id: 'weekend_overshoot',
        tone: 'warn',
        text: `Выходные «дороже» будней: в среднем ${Math.round(weekendAvg)} ккал против ${Math.round(weekdayAvg)} ккал (+${pct}%).`,
        evidence: `Выходные: ${weekendDays.length} дн., среднее ${Math.round(weekendAvg)} ккал; будни: ${weekdayDays.length} дн., среднее ${Math.round(weekdayAvg)} ккал; порог +15%.`,
      });
    }
  }

  // 2. Белок ниже явно заданной цели (среднее и/или число дней ниже цели).
  const proteinTarget = isFiniteNumber(input?.proteinTargetG) && input.proteinTargetG > 0 ? input.proteinTargetG : null;
  if (proteinTarget !== null) {
    const proteinDays = intakeWindow.filter((d) => isFiniteNumber(d.proteinG));
    const avgProtein = mean(proteinDays.map((d) => d.proteinG as number));
    if (avgProtein !== null) {
      const lowDays = proteinDays.filter((d) => (d.proteinG as number) < proteinTarget).length;
      if (avgProtein < proteinTarget) {
        insights.push({
          id: 'protein_low',
          tone: 'warn',
          text: `Белок ниже цели: в среднем ${Math.round(avgProtein)} г/сут при цели ${proteinTarget} г (ниже цели в ${lowDays} из ${proteinDays.length} дн.).`,
          evidence: `Дней с белком: ${proteinDays.length}; среднее ${Math.round(avgProtein)} г; цель ${proteinTarget} г; дней ниже цели: ${lowDays}.`,
        });
      } else if (lowDays > 0) {
        insights.push({
          id: 'protein_low_days',
          tone: 'info',
          text: `В ${lowDays} из ${proteinDays.length} дн. белок был ниже цели ${proteinTarget} г (среднее ${Math.round(avgProtein)} г/сут).`,
          evidence: `Дней с белком: ${proteinDays.length}; среднее ${Math.round(avgProtein)} г; цель ${proteinTarget} г; дней ниже цели: ${lowDays}.`,
        });
      }
    }
  }

  // 3. Плато веса: за последние 14 дней >=3 взвешиваний и разброс ≤0,3 кг.
  const plateauStart = shiftIsoDate(anchor, -(WEIGHT_PLATEAU_WINDOW_DAYS - 1));
  const recentWeights = weightsWindow.filter((w) => w.date >= plateauStart && w.date <= anchor);
  if (recentWeights.length >= 3) {
    const kgs = recentWeights.map((w) => w.kg);
    const minKg = Math.min(...kgs);
    const maxKg = Math.max(...kgs);
    const range = round2(maxKg - minKg);
    if (range <= WEIGHT_PLATEAU_RANGE_KG) {
      insights.push({
        id: 'weight_plateau',
        tone: 'info',
        text: `Вес стабилен на протяжении 2 недель: разброс ${range} кг за 14 дней (≤0,3 кг).`,
        evidence: `Точек: ${recentWeights.length}; мин ${round2(minKg)} кг, макс ${round2(maxKg)} кг, разброс ${range} кг за 14 дн.`,
      });
    }
  }

  // 4. Просадка дневника: дней с питанием за последние 7 < предыдущих 7 (при базе ≥3).
  const last7Start = shiftIsoDate(anchor, -6);
  const prev7Start = shiftIsoDate(anchor, -13);
  const last7 = intakeWindow.filter((d) => d.date >= last7Start && d.date <= anchor);
  const prev7 = intakeWindow.filter((d) => d.date >= prev7Start && d.date < last7Start);
  if (prev7.length >= 3 && last7.length < prev7.length) {
    insights.push({
      id: 'adherence_drop',
      tone: 'warn',
      text: `Записей стало меньше: ${last7.length} дн. с питанием за последнюю неделю против ${prev7.length} дн. за предыдущую.`,
      evidence: `Последние 7 дн.: ${last7.length} дн. с записями; предыдущие 7 дн.: ${prev7.length} дн.; условие: предыдущая ≥3 и текущая меньше.`,
    });
  }

  // 5. Самый калорийный день: максимум выше среднего более чем на 40%.
  if (intakeWindow.length >= 3) {
    const avgKcal = mean(intakeWindow.map((d) => d.kcal));
    if (avgKcal !== null && avgKcal > 0) {
      let top = intakeWindow[0];
      for (const d of intakeWindow) {
        if (d.kcal > top.kcal) top = d;
      }
      if (top.kcal > avgKcal * TOP_DAY_RATIO) {
        const pct = Math.round(((top.kcal - avgKcal) / avgKcal) * 100);
        insights.push({
          id: 'high_calorie_day',
          tone: 'info',
          text: `Самый калорийный день: ${top.date} — ${Math.round(top.kcal)} ккал против среднего ${Math.round(avgKcal)} ккал (+${pct}%).`,
          evidence: `Дней с питанием: ${intakeWindow.length}; среднее ${Math.round(avgKcal)} ккал; максимум ${Math.round(top.kcal)} ккал (${top.date}); порог +40%.`,
        });
      }
    }
  }

  return insights;
}
