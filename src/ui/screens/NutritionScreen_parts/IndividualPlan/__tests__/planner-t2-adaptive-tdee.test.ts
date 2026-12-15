/**
 * planner-t2-adaptive-tdee.test.ts — Wave T2-A: непрерывный адаптивный TDEE
 * (EWMA, демпфирование водных скачков, фильтр неполных дней, байесовский бленд,
 * чек-ин дельта и интеграция с WeeklyReview / WeeklyReviewCard).
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import {
  computeEwmaWeightTrend,
  estimateAdaptiveTdee,
  targetWeeklyRatePct,
  type AdaptiveIntakeDay,
  type AdaptiveWeightPoint,
} from '../planner-adaptive-tdee.engine';
import { buildWeeklyReview } from '../planner-weekly-review.engine';
import { WeeklyReviewCard } from '../WeeklyReviewCard';

const addDays = (startIso: string, offset: number): string => {
  const d = new Date(`${startIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

const makeIntakeSeries = (startIso: string, kcals: number[]): AdaptiveIntakeDay[] =>
  kcals.map((kcal, i) => ({ date: addDays(startIso, i), kcal }));

const makeWeightSeries = (startIso: string, weights: number[]): AdaptiveWeightPoint[] =>
  weights.map((weightKg, i) => ({ date: addDays(startIso, i), weightKg }));

describe('Wave T2-A: planner-adaptive-tdee.engine', () => {
  it('time-weighted EWMA корректно учитывает пропуски дней (alpha = 1 - exp(-dt/7))', () => {
    const pts: AdaptiveWeightPoint[] = [
      { date: '2026-03-01', weightKg: 80.0 },
      { date: '2026-03-02', weightKg: 79.5 }, // dt = 1
      { date: '2026-03-09', weightKg: 79.0 }, // dt = 7 (пропуск 6 дней)
    ];
    const ewma = computeEwmaWeightTrend(pts);
    expect(ewma).toHaveLength(3);
    expect(ewma[0].trendKg).toBe(80.0);

    const alpha1 = 1 - Math.exp(-1 / 7);
    const expected1 = 80.0 + alpha1 * (79.5 - 80.0);
    expect(ewma[1].dtDays).toBe(1);
    expect(ewma[1].trendKg).toBeCloseTo(expected1, 6);

    const alpha7 = 1 - Math.exp(-7 / 7);
    const expected2 = expected1 + alpha7 * (79.0 - expected1);
    expect(ewma[2].dtDays).toBe(7);
    expect(ewma[2].trendKg).toBeCloseTo(expected2, 6);
    expect(ewma[2].isDampened).toBe(false);
  });

  it('демпфирует разовый скачок воды (>1.5% или флаг рефид/лютеин) с 0.25 * alpha', () => {
    // 1) Скачок >1.5% (+2.0 кг при 80.0 = +2.5%)
    const spikeSeries: AdaptiveWeightPoint[] = [
      { date: '2026-03-01', weightKg: 80.0 },
      { date: '2026-03-02', weightKg: 82.0 },
      { date: '2026-03-03', weightKg: 79.9 },
    ];
    const ewmaSpike = computeEwmaWeightTrend(spikeSeries);
    const alpha1 = 1 - Math.exp(-1 / 7);
    const expectedDampened = 80.0 + 0.25 * alpha1 * (82.0 - 80.0);
    expect(ewmaSpike[1].isDampened).toBe(true);
    expect(ewmaSpike[1].trendKg).toBeCloseTo(expectedDampened, 6);
    // Без демпфирования было бы 80 + 0.1331 * 2 = 80.266; с демпфированием ~80.067
    expect(ewmaSpike[1].trendKg).toBeLessThan(80.1);

    // 2) Флаг рефида/лютеиновой фазы демпфирует даже умеренный сдвиг (<1.5%)
    const flaggedSeries: AdaptiveWeightPoint[] = [
      { date: '2026-03-01', weightKg: 80.0 },
      { date: '2026-03-02', weightKg: 80.8, isRefeed: true },
      { date: '2026-03-03', weightKg: 80.6, isLuteal: true },
    ];
    const ewmaFlagged = computeEwmaWeightTrend(flaggedSeries);
    expect(ewmaFlagged[1].isDampened).toBe(true);
    expect(ewmaFlagged[2].isDampened).toBe(true);
    expect(ewmaFlagged[1].trendKg).toBeCloseTo(80.0 + 0.25 * alpha1 * 0.8, 6);
  });

  it('фильтр неполных дней (50 ккал кофе) и импутация пропусков только при validLogDays >= 4', () => {
    const start = '2026-03-01';
    const weightLog = makeWeightSeries(start, Array.from({ length: 10 }, () => 80.0));
    // 8 полных дней по 2400 ккал + 1 день «кофе 50 ккал» + 1 пропущенный день (нет записи в дневнике)
    const intakeDays: AdaptiveIntakeDay[] = [
      ...makeIntakeSeries(start, [2400, 2400, 2400, 50, 2400, 2400, 2400, 2400, 2400]),
    ];
    const res = estimateAdaptiveTdee({
      weightLog,
      intakeDays,
      expectedTargetKcal: 2400, // порог = max(400, 2400 * 0.35) = 840 ккал
      formulaPriorTdee: 2400,
      goal: 'maintenance',
      windowDays: 10,
    });
    expect(res.validLogDays).toBe(8);
    expect(res.excludedPartialDays).toBe(1);
    expect(res.imputedDays).toBe(2); // 10-дневное окно - 8 полных дней = 2 импутированных
    expect(res.smoothedIntakeKcal).toBe(2400); // кофе 50 ккал НЕ уронил средний приём

    // Если validLogDays < 4 — импутация не применяется, hasEnoughData = false, allowAutoApply = false
    const tooFew = estimateAdaptiveTdee({
      weightLog,
      intakeDays: makeIntakeSeries(start, [2400, 50, 2400, 2400, 300]),
      expectedTargetKcal: 2400,
      formulaPriorTdee: 2500,
      goal: 'maintenance',
      windowDays: 10,
    });
    expect(tooFew.validLogDays).toBe(3);
    expect(tooFew.imputedDays).toBe(0);
    expect(tooFew.hasEnoughData).toBe(false);
    expect(tooFew.allowAutoApply).toBe(false);
    expect(tooFew.estimatedTdee).toBe(2500);
  });

  it('эмпирический TDEE без двойного вычета адаптивного термогенеза и байесовский бленд по confidence', () => {
    const start = '2026-03-01';
    const weightLog: AdaptiveWeightPoint[] = [
      { date: start, weightKg: 80.0 },
      { date: addDays(start, 7), weightKg: 79.5 },
      { date: addDays(start, 8), weightKg: 79.42 },
      { date: addDays(start, 9), weightKg: 79.35 },
      { date: addDays(start, 10), weightKg: 79.28 },
      { date: addDays(start, 11), weightKg: 79.2 },
      { date: addDays(start, 12), weightKg: 79.12 },
      { date: addDays(start, 13), weightKg: 78.95 },
    ];
    // 14 полных дней приёма (day 0..13) по 2200 ккал, 8 замеров веса → confidence = min(0.85, (14/14)*(8/7)) = 0.85
    const intakeDays = makeIntakeSeries(start, Array.from({ length: 14 }, () => 2200));
    const res = estimateAdaptiveTdee({
      weightLog,
      intakeDays,
      expectedTargetKcal: 2200,
      formulaPriorTdee: 2500,
      goal: 'cut',
      windowDays: 14,
    });

    expect(res.hasEnoughData).toBe(true);
    expect(res.confidence).toBe(0.85);
    expect(res.allowAutoApply).toBe(true);

    // Проверяем точную формулу empiricalTdee = smoothedIntakeKcal - (weeklyDeltaKg * 7700) / 7 (без лишнего вычета)
    const ewma = computeEwmaWeightTrend(weightLog);
    const rawWeeklyDelta = ((ewma[ewma.length - 1].trendKg - ewma[0].trendKg) / 13) * 7;
    const expectedEmpirical = Math.round(2200 - (rawWeeklyDelta * 7700) / 7);
    const expectedBlend = Math.round(2500 * (1 - 0.85) + (2200 - (rawWeeklyDelta * 7700) / 7) * 0.85);

    expect(res.empiricalTdee).toBe(expectedEmpirical);
    expect(res.estimatedTdee).toBe(expectedBlend);
    // При потере веса empiricalTdee > smoothedIntakeKcal (никаких «штрафов» сверх факта)
    expect(res.empiricalTdee).toBeGreaterThan(2200);
  });

  it('масштабирование confidence и порог allowAutoApply (confidence >= 0.45 && validLogDays >= 5)', () => {
    const start = '2026-03-01';
    const weightLog = makeWeightSeries(start, Array.from({ length: 8 }, () => 80.0)); // 8 замеров за 7 дней (span=7)

    // 4 полных дня → confidence = (4/14)*(8/7) = 0.3265 < 0.45 и validLogDays < 5 → allowAutoApply = false
    const lowConf = estimateAdaptiveTdee({
      weightLog,
      intakeDays: makeIntakeSeries(start, [2500, 2500, 2500, 2500]),
      expectedTargetKcal: 2500,
      formulaPriorTdee: 2800,
      goal: 'cut',
      windowDays: 8,
    });
    expect(lowConf.confidence).toBeCloseTo((4 / 14) * (8 / 7), 4);
    expect(lowConf.allowAutoApply).toBe(false);

    // 6 полных дней + 8 замеров → confidence = (6/14)*(8/7) = 0.4898 >= 0.45 и validLogDays >= 5 → allowAutoApply = true
    const highConf = estimateAdaptiveTdee({
      weightLog,
      intakeDays: makeIntakeSeries(start, [2500, 2500, 2500, 2500, 2500, 2500]),
      expectedTargetKcal: 2500,
      formulaPriorTdee: 2800,
      goal: 'cut',
      windowDays: 8,
    });
    expect(highConf.confidence).toBeCloseTo((6 / 14) * (8 / 7), 4);
    expect(highConf.allowAutoApply).toBe(true);
  });

  it('чек-ин дельта (шаг 25, кап ±250), цели и человекочитаемый русский rationale', () => {
    expect(targetWeeklyRatePct('cut')).toBe(-0.5);
    expect(targetWeeklyRatePct('deficit')).toBe(-0.5);
    expect(targetWeeklyRatePct('fat_loss')).toBe(-0.5);
    expect(targetWeeklyRatePct('mini_cut')).toBe(-0.8);
    expect(targetWeeklyRatePct('mass')).toBe(0.25);
    expect(targetWeeklyRatePct('bulk')).toBe(0.25);
    expect(targetWeeklyRatePct('maintenance')).toBe(0);
    expect(targetWeeklyRatePct('recomp')).toBe(0);
    expect(targetWeeklyRatePct('cut', -0.65)).toBe(-0.65);

    const start = '2026-03-01';
    const flatWeights = makeWeightSeries(start, Array.from({ length: 14 }, () => 80.0));
    const intake14 = makeIntakeSeries(start, Array.from({ length: 14 }, () => 2500));

    // На сушке вес стоит 14 дней при 2500 ккал → дельта отрицательная, кратная 25 и ограничена -250
    const cutStall = estimateAdaptiveTdee({
      weightLog: flatWeights,
      intakeDays: intake14,
      expectedTargetKcal: 2500,
      formulaPriorTdee: 2940,
      goal: 'cut',
      windowDays: 14,
    });
    expect(cutStall.recommendedDeltaKcal).toBeLessThan(0);
    expect(cutStall.recommendedDeltaKcal).toBeGreaterThanOrEqual(-250);
    expect(Math.abs(cutStall.recommendedDeltaKcal % 25)).toBe(0);
    expect(cutStall.rationale).toMatch(/Тренд веса/);
    expect(cutStall.rationale).toMatch(/ккал/);

    // На наборе вес стоит 14 дней → дельта положительная (+25..+250, шаг 25)
    const bulkStall = estimateAdaptiveTdee({
      weightLog: flatWeights,
      intakeDays: makeIntakeSeries(start, Array.from({ length: 14 }, () => 2800)),
      expectedTargetKcal: 2800,
      formulaPriorTdee: 2580,
      goal: 'bulk',
      windowDays: 14,
    });
    expect(bulkStall.recommendedDeltaKcal).toBeGreaterThan(0);
    expect(bulkStall.recommendedDeltaKcal).toBeLessThanOrEqual(250);
    expect(bulkStall.recommendedDeltaKcal % 25).toBe(0);
  });

  it('интеграция с buildWeeklyReview (≥7 дней окно) и WeeklyReviewCard (метрики + low-confidence подсказка)', () => {
    const start = '2026-03-01';
    const days = Array.from({ length: 14 }, (_, i) => ({
      date: addDays(start, i),
      kcal: i === 5 ? 50 : 2500, // 1 неполный день кофе 50 ккал
      proteinG: 180,
    }));
    const weightLog = Array.from({ length: 14 }, (_, i) => ({
      date: addDays(start, i),
      // На день 10 разовый скачок воды +2.5 кг, который должен быть сглажен EWMA
      weightKg: i === 10 ? 82.5 : 80.0,
    }));

    const review = buildWeeklyReview({
      days,
      targetKcal: 2500,
      targetProteinG: 180,
      weightLog,
      goal: 'cutting',
      windowDays: 14,
      formulaPriorTdee: 2940,
    });
    expect(review.adaptiveTdee).toBeDefined();
    expect(review.adaptiveTdee!.excludedPartialDays).toBe(1);
    expect(review.adaptiveTdee!.dampenedSpikeCount).toBeGreaterThanOrEqual(1);
    expect(review.adaptiveTdee!.allowAutoApply).toBe(true);
    expect(review.verdict).toBe('too_slow');
    expect(review.kcalAdjust).toBe(-250);

    // Проверяем WeeklyReviewCard при высокой уверенности
    const spyHigh = vi.fn();
    const { container } = render(
      React.createElement(WeeklyReviewCard, {
        days,
        targetKcal: 2500,
        targetProteinG: 180,
        weightLog,
        goal: 'cutting',
        windowDays: 14,
        formulaPriorTdee: 2940,
        onApplyKcalAdjust: spyHigh,
      }),
    );
    expect(container.querySelector('[data-wr-adaptive="1"]')).toBeTruthy();
    expect(container.querySelector('[data-wr-tdee]')!.textContent).toMatch(/ккал/);
    expect(container.querySelector('[data-wr-trend]')!.textContent).toMatch(/кг/);
    expect(container.querySelector('[data-wr-confidence]')!.textContent).toMatch(/полных дн/);
    expect(container.querySelector('[data-wr-rationale]')!.textContent).toMatch(/Тренд веса/);
    expect(container.querySelector('[data-wr-low-confidence]')).toBeNull();
    fireEvent.click(container.querySelector('[data-wr-apply]')!);
    expect(spyHigh).toHaveBeenCalledWith(-250);

    // При низкой уверенности (<7 дней) показывается предупреждение, но ручное применение доступно
    const spyLow = vi.fn();
    const shortDays = days.slice(0, 7).map((d) => ({ ...d, kcal: 2500 }));
    const shortWeights = [
      { date: addDays(start, 0), weightKg: 80 },
      { date: addDays(start, 6), weightKg: 80 },
    ];
    const { container: lowContainer } = render(
      React.createElement(WeeklyReviewCard, {
        days: shortDays,
        targetKcal: 2500,
        targetProteinG: 180,
        weightLog: shortWeights,
        goal: 'cutting',
        onApplyKcalAdjust: spyLow,
      }),
    );
    expect(lowContainer.querySelector('[data-wr-low-confidence]')).toBeTruthy();
    fireEvent.click(lowContainer.querySelector('[data-wr-apply]')!);
    expect(spyLow).toHaveBeenCalledWith(-150);
  });
});
