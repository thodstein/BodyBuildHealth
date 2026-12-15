/**
 * planner-weekly-review.engine.ts — недельный разбор (PRO-контур «план → факт → коррекция»).
 *
 * Профессиональный диетолог раз в неделю смотрит: сколько реально съедено против цели
 * (приверженность), как меняется вес, и корректирует ОДНУ переменную (калории ±150) —
 * Helms 2022 (не более 0.5–1%/нед), Trexler (recomp), Garthe (набор). Чистая функция.
 */

export interface WeeklyReviewDay {
  date: string;
  kcal: number;
  proteinG: number;
}

export interface WeeklyReviewWeightEntry {
  date: string;
  weightKg: number;
  isWaterSpikeFlagged?: boolean;
  isRefeed?: boolean;
  isLuteal?: boolean;
}

export interface WeeklyReviewInput {
  days: WeeklyReviewDay[];
  targetKcal: number;
  targetProteinG: number;
  weightLog: WeeklyReviewWeightEntry[];
  goal: string;
  windowDays?: number;
  formulaPriorTdee?: number;
  customTargetRatePctPerWeek?: number;
  flaggedDates?: string[];
}

export type WeeklyVerdict = 'on_track' | 'too_slow' | 'too_fast' | 'plateau' | 'no_data';

export interface WeeklyReview {
  windowDays: number;
  loggedDays: number;
  avgKcal: number;
  avgProteinG: number;
  adherencePct: number;
  weightStartKg: number | null;
  weightEndKg: number | null;
  weightDeltaKg: number | null;
  weightRatePctPerWeek: number | null;
  /** Долгосрочный тренд (28 дней) — против случайного шума недели. */
  longWeightRatePctPerWeek: number | null;
  /** Плато: недельный И 28-дневный тренд ~0 в дефиците → пора рефид/диет-брейк. */
  plateau: boolean;
  targetRatePctPerWeek: number;
  verdict: WeeklyVerdict;
  /** Рекомендуемая правка калорий (±250 при адаптивном окне ≥7 дн., ±150 на малом окне; 0 — держать). */
  kcalAdjust: number;
  recommendation: string;
  /** Непрерывная адаптивная оценка TDEE и EWMA-тренда веса. */
  adaptiveTdee?: AdaptiveTdeeEstimate;
}

export type WeeklyReviewResult = WeeklyReview;

import { shiftIsoDate } from '../../../../core/local-date';
import {
  estimateAdaptiveTdee,
  targetWeeklyRatePct,
  type AdaptiveTdeeEstimate,
} from './planner-adaptive-tdee.engine';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Целевой темп веса (%/нед) по цели атлета. */
export function targetRatePctPerWeek(goal: string, customTargetRatePctPerWeek?: number): number {
  return targetWeeklyRatePct(goal, customTargetRatePctPerWeek);
}

const _daysBetween = (a: string, b: string): number => {
  const da = new Date(a + 'T00:00:00').getTime();
  const db = new Date(b + 'T00:00:00').getTime();
  return Math.round((db - da) / 86400000);
};

/** Недельный разбор: приверженность + тренд веса + одна рекомендация. */
export function buildWeeklyReview(input: WeeklyReviewInput): WeeklyReview {
  const allNonNegDays = (Array.isArray(input.days) ? input.days : []).filter(
    (d) => d && typeof d.date === 'string' && Number.isFinite(d.kcal) && d.kcal >= 0,
  );
  const allPositiveDays = allNonNegDays.filter((d) => d.kcal > 0);
  const windowDays =
    input.windowDays != null
      ? clamp(Math.round(input.windowDays), 3, 28)
      : clamp(Math.max(7, allPositiveDays.length), 7, 28);
  const targetKcal = Math.max(1, Number(input.targetKcal) || 0);
  const targetProteinG = Math.max(1, Number(input.targetProteinG) || 0);
  const targetRate = targetRatePctPerWeek(input.goal, input.customTargetRatePctPerWeek);

  const days = allPositiveDays.slice(-windowDays);
  const loggedDays = days.length;

  let avgKcal = loggedDays > 0 ? Math.round(days.reduce((s, d) => s + d.kcal, 0) / loggedDays) : 0;
  const avgProteinG = loggedDays > 0 ? Math.round(days.reduce((s, d) => s + (d.proteinG || 0), 0) / loggedDays) : 0;
  const adhered = days.filter((d) => Math.abs(d.kcal - targetKcal) / targetKcal <= 0.05).length;
  const adherencePct = loggedDays > 0 ? Math.round((adhered / loggedDays) * 100) : 0;

  // Тренд веса в окне.
  const dates = days.map((d) => d.date).sort();
  const from = dates[0] || '';
  const to = dates[dates.length - 1] || '';
  const daysSpan = from && to ? Math.max(0, _daysBetween(from, to)) : 0;

  const hasAnyWeight = Array.isArray(input.weightLog) && input.weightLog.length > 0;
  const adaptiveTdee =
    allNonNegDays.length > 0 || hasAnyWeight
      ? estimateAdaptiveTdee({
          weightLog: input.weightLog,
          intakeDays: allNonNegDays,
          expectedTargetKcal: targetKcal,
          formulaPriorTdee: input.formulaPriorTdee,
          goal: input.goal,
          customTargetRatePctPerWeek: input.customTargetRatePctPerWeek,
          windowDays: Math.max(windowDays, 14),
          windowEndDate: to || undefined,
          flaggedDates: input.flaggedDates,
        })
      : undefined;

  const useAdaptiveTrend = Boolean(
    adaptiveTdee &&
      adaptiveTdee.hasEnoughData &&
      adaptiveTdee.startTrendKg != null &&
      adaptiveTdee.trendWeightKg != null &&
      adaptiveTdee.actualRatePctPerWeek != null &&
      (daysSpan >= 7 || windowDays >= 8),
  );

  if (useAdaptiveTrend && adaptiveTdee && adaptiveTdee.excludedPartialDays > 0) {
    avgKcal = adaptiveTdee.smoothedIntakeKcal;
  }

  const wlog = (Array.isArray(input.weightLog) ? input.weightLog : [])
    .filter((w) => w && typeof w.date === 'string' && Number.isFinite(w.weightKg) && w.weightKg > 0 && (!from || w.date >= from) && (!to || w.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date));
  let weightStartKg: number | null = null;
  let weightEndKg: number | null = null;
  let weightDeltaKg: number | null = null;
  let weightRatePctPerWeek: number | null = null;
  if (useAdaptiveTrend && adaptiveTdee) {
    weightStartKg = round1(adaptiveTdee.startTrendKg!);
    weightEndKg = round1(adaptiveTdee.trendWeightKg!);
    weightDeltaKg = round1(adaptiveTdee.trendWeightKg! - adaptiveTdee.startTrendKg!);
    weightRatePctPerWeek = round1(adaptiveTdee.actualRatePctPerWeek!);
  } else if (wlog.length >= 2) {
    const _rawStart = wlog[0].weightKg;
    const _rawEnd = wlog[wlog.length - 1].weightKg;
    weightStartKg = round1(_rawStart);
    weightEndKg = round1(_rawEnd);
    weightDeltaKg = round1(_rawEnd - _rawStart);
    const span = Math.max(1, _daysBetween(wlog[0].date, wlog[wlog.length - 1].date));
    // Темп считаем от СЫРОЙ дельты (округление до 0.1 кг искажало −0.34 → −0.3 → темп −0.4%).
    weightRatePctPerWeek = round1(((_rawEnd - _rawStart) / _rawStart) * (7 / span) * 100);
  }
  // 28-дневный тренд — против случайного шума одной недели (плато/адаптация).
  let longWeightRatePctPerWeek: number | null = null;
  let _longSpan = 0;
  const _today = dates.length > 0 ? dates[dates.length - 1] : '';
  if (_today) {
    const _longFrom = shiftIsoDate(_today, -27);
    const _llog = (Array.isArray(input.weightLog) ? input.weightLog : [])
      .filter((w) => w && typeof w.date === 'string' && Number.isFinite(w.weightKg) && w.weightKg > 0 && w.date >= _longFrom && w.date <= _today)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (_llog.length >= 2) {
      _longSpan = Math.max(1, _daysBetween(_llog[0].date, _llog[_llog.length - 1].date));
      longWeightRatePctPerWeek = round1(((_llog[_llog.length - 1].weightKg - _llog[0].weightKg) / _llog[0].weightKg) * (7 / _longSpan) * 100);
    }
  }
  // Плато — только при НАСТОЯЩЕМ 28-дневном окне (≥14 дней данных): иначе 1 неделя
  // плоского веса = «слишком медленно» (коррекция ккал), а не «адаптация» (рефид/брейк).
  const plateau = targetRate < 0 && weightRatePctPerWeek != null && longWeightRatePctPerWeek != null
    && _longSpan >= 14 && Math.abs(weightRatePctPerWeek) < 0.1 && Math.abs(longWeightRatePctPerWeek) < 0.15;

  let verdict: WeeklyVerdict = 'no_data';
  let kcalAdjust = 0;
  let recommendation = '📭 Мало данных: записывайте рацион и вес ≥4 дней в неделю — тогда разбор станет точным.';

  const effectiveLoggedDays = useAdaptiveTrend && adaptiveTdee ? adaptiveTdee.validLogDays : loggedDays;

  if (effectiveLoggedDays >= 4) {
    if (weightRatePctPerWeek == null) {
      recommendation = `Приверженность ${adherencePct}%. Взвешивайтесь утром 3–4 раза/нед (натощак, после туалета) — без тренда веса коррекцию не делаем.`;
    } else {
      const diff = weightRatePctPerWeek - targetRate;
      if (targetRate < 0) {
        // Сушка.
        if (plateau) { verdict = 'plateau'; kcalAdjust = 0; recommendation = `Плато: недельный ${weightRatePctPerWeek}%/нед и 28-дневный ${longWeightRatePctPerWeek}%/нед — метаболическая адаптация (не «мало еды»). Запланируйте РЕФИД (1 день, углеводы ×2) или ДИЕТ-БРЕЙК (1 неделя на поддержании), затем продолжите дефицит — «сломайте» плато восстановлением, а не ещё большим дефицитом.`; }
        else if (diff > 0.25) {
          verdict = 'too_slow';
          kcalAdjust = useAdaptiveTrend && adaptiveTdee ? adaptiveTdee.recommendedDeltaKcal : -150;
          const stepAbs = Math.abs(kcalAdjust);
          recommendation = stepAbs > 0
            ? `Темп ${weightRatePctPerWeek}%/нед — медленнее цели ${targetRate}%/нед. Уберите ~${stepAbs} ккал (жиры/углеводы) ИЛИ добавьте кардио — одна переменная.`
            : `Темп ${weightRatePctPerWeek}%/нед — медленнее цели ${targetRate}%/нед, но расчётный TDEE (~${adaptiveTdee?.estimatedTdee} ккал) соответствует цели — выровняйте соблюдение плана.`;
        }
        else if (diff < -0.25) {
          verdict = 'too_fast';
          kcalAdjust = useAdaptiveTrend && adaptiveTdee ? adaptiveTdee.recommendedDeltaKcal : 150;
          const stepAbs = Math.abs(kcalAdjust);
          recommendation = stepAbs > 0
            ? `Темп ${weightRatePctPerWeek}%/нед — быстрее цели (риск мышц/гормонов). Добавьте ~${stepAbs} ккал, белок не режьте.`
            : `Темп ${weightRatePctPerWeek}%/нед — быстрее цели, но по приёму/TDEE (~${adaptiveTdee?.estimatedTdee} ккал) цель сохраняем без резких сдвигов.`;
        }
        else { verdict = 'on_track'; recommendation = `✅ На курсе: темп ${weightRatePctPerWeek}%/нед в цели. Ничего не меняем.`; }
      } else if (targetRate > 0) {
        // Набор/сила.
        if (diff < -0.1) {
          verdict = 'too_slow';
          kcalAdjust = useAdaptiveTrend && adaptiveTdee ? adaptiveTdee.recommendedDeltaKcal : 150;
          const stepAbs = Math.abs(kcalAdjust);
          recommendation = stepAbs > 0
            ? `Темп ${weightRatePctPerWeek}%/нед — набор медленнее цели ${targetRate}%/нед. Добавьте ~${stepAbs} ккал (углеводы).`
            : `Темп ${weightRatePctPerWeek}%/нед — медленнее цели, но расчётный TDEE (~${adaptiveTdee?.estimatedTdee} ккал) соответствует текущей цели.`;
        }
        else if (diff > 0.3) {
          verdict = 'too_fast';
          kcalAdjust = useAdaptiveTrend && adaptiveTdee ? adaptiveTdee.recommendedDeltaKcal : -150;
          const stepAbs = Math.abs(kcalAdjust);
          recommendation = stepAbs > 0
            ? `Темп ${weightRatePctPerWeek}%/нед — быстрый набор (лишний жир). Уберите ~${stepAbs} ккал.`
            : `Темп ${weightRatePctPerWeek}%/нед — быстрый набор, проверьте соблюдение плана при расчётном TDEE ~${adaptiveTdee?.estimatedTdee} ккал.`;
        }
        else { verdict = 'on_track'; recommendation = `✅ Набор идёт: ${weightRatePctPerWeek}%/нед. Держим.`; }
      } else {
        // Рекомпозиция/поддержание.
        if (Math.abs(weightRatePctPerWeek) > 0.35) {
          verdict = 'too_fast';
          kcalAdjust = useAdaptiveTrend && adaptiveTdee ? adaptiveTdee.recommendedDeltaKcal : (weightRatePctPerWeek > 0 ? -150 : 150);
          const stepAbs = Math.abs(kcalAdjust) || 150;
          recommendation = `Поддержание/рекомп: вес плывёт ${weightRatePctPerWeek}%/нед — скорректируйте ~${stepAbs} ккал к стабильности.`;
        }
        else { verdict = 'on_track'; recommendation = `✅ Вес стабилен (${weightRatePctPerWeek}%/нед) — для рекомпа/поддержания норма.`; }
      }
    }
  }
  if (effectiveLoggedDays >= 4 && adherencePct < 70 && verdict !== 'no_data') {
    recommendation += ` ⚠ Приверженность ${adherencePct}% — сначала выровняйте выполнение, потом меняйте ккал.`;
  }
  return {
    windowDays,
    loggedDays,
    avgKcal,
    avgProteinG,
    adherencePct,
    weightStartKg,
    weightEndKg,
    weightDeltaKg,
    weightRatePctPerWeek,
    longWeightRatePctPerWeek,
    plateau,
    targetRatePctPerWeek: targetRate,
    verdict,
    kcalAdjust,
    recommendation,
    adaptiveTdee,
  };
}
