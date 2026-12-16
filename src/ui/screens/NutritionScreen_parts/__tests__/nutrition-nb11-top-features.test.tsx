import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { analyzeDailyMpsDistribution, analyzeMealMps, leucineThresholdMg } from '../diary/leucine-mps';
import { buildReverseDietPlan } from '../../../../engines/reverse-diet.engine';
import { loadCustomTargets } from '../../../../engines/meal-custom-food';
import { NutritionOverview } from '../NutritionOverview';
import { ProgressTracker } from '../ProgressTracker';
import { NutritionWeeklyComparison } from '../NutritionWeeklyComparison';
import { MealCard } from '../diary/MealCard';
import { NutritionDiary } from '../NutritionDiary';
import { ReverseDietCard } from '../IndividualPlan/ReverseDietCard';

describe('Wave NB11 — Top-Tier Nutrition Features & Bug Fixes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. leucine-mps: hits mTOR on whey/chicken, flags low-protein snack shortfall, raises threshold at age >= 50, scores even spread highest', () => {
    expect(leucineThresholdMg(30)).toBe(2500);
    expect(leucineThresholdMg(55)).toBe(3000);

    const high = analyzeMealMps([{ name: 'Сывороточный протеин изолят', p: 32, qty: 35 }], { weightKg: 80, age: 30 });
    expect(high.hitMps).toBe(true);
    expect(high.proteinShortfallG).toBe(0);
    expect(high.status).toBe('optimal');

    const low = analyzeMealMps([{ name: 'Яблоко и хлеб', p: 5, qty: 150 }], { weightKg: 80, age: 30 });
    expect(low.hitMps).toBe(false);
    expect(low.proteinShortfallG).toBeGreaterThan(15);

    const evenMeals = {
      Завтрак: [{ name: 'Творог и яйца', p: 35, qty: 200 }],
      Обед: [{ name: 'Куриная грудка', p: 38, qty: 180 }],
      Перекус: [{ name: 'Сывороточный протеин', p: 30, qty: 32 }],
      Ужин: [{ name: 'Лосось', p: 36, qty: 180 }],
    };
    const skewedMeals = {
      Завтрак: [{ name: 'Кофе и тост', p: 6, qty: 60 }],
      Ужин: [{ name: 'Большой стейк', p: 130, qty: 600 }],
    };
    const evenDist = analyzeDailyMpsDistribution(evenMeals, { weightKg: 80, age: 30 });
    const skewedDist = analyzeDailyMpsDistribution(skewedMeals, { weightKg: 80, age: 30 });
    expect(evenDist.anabolicMeals).toBe(4);
    expect(evenDist.grade).toBe('A');
    expect(evenDist.evennessPct).toBeGreaterThan(skewedDist.evennessPct);
    expect(skewedDist.grade).toBe('C');
  });

  it('2. reverse-diet.engine: ramps to maintenance with valid 4P+9F+4C energy and triggers Week-1 REDs safety floor in recovery pace', () => {
    const modPlan = buildReverseDietPlan({
      currentKcal: 1700,
      targetMaintenanceKcal: 2300,
      weightKg: 75,
      bodyFatPct: 12,
      sex: 'male',
      pace: 'moderate',
    });
    expect(modPlan.totalWeeks).toBe(5);
    expect(modPlan.weeks[modPlan.weeks.length - 1].kcal).toBe(2300);
    for (const w of modPlan.weeks) {
      const macroKcal = w.proteinG * 4 + w.fatG * 9 + w.carbsG * 4;
      expect(Math.abs(macroKcal - w.kcal)).toBeLessThanOrEqual(25);
    }

    const redsPlan = buildReverseDietPlan({
      currentKcal: 1100,
      targetMaintenanceKcal: 2200,
      weightKg: 60,
      bodyFatPct: 18,
      sex: 'female',
      pace: 'recovery',
      trainDurationMin: 60,
      trainSessionsPerWeek: 5,
    });
    expect(redsPlan.redsRecoveryNeeded).toBe(true);
    // Экстренный скачок выше обычного шага +200 (1100+200=1300) к безопасному порогу REDs (~1401)
    expect(redsPlan.weeks[0].kcal).toBeGreaterThan(1300);
    expect(redsPlan.finalEa.ea).toBeGreaterThan(redsPlan.startingEa.ea);
  });

  it('3. NutritionOverview fixes card nesting (Meal Templates not trapped in V7 card) and shows live IOC REDs EA card', () => {
    const profile: any = {
      settings: {
        personal: { weight: 65, height: 170, age: 28, sex: 'female', bodyFat: 18 },
        training: { primaryGoal: 'cut', daysPerWeek: 5, minutesPerSession: 60 },
      },
    };
    const { container } = render(
      <NutritionOverview
        profile={profile}
        avgDailyKcal={1350}
        avgDailyProtein={125}
        avgDailyFat={40}
        avgDailyCarbs={120}
        todayKcal={1350}
        todayProtein={125}
        todayFat={40}
        todayCarbs={120}
      />,
    );

    const eaCard = container.querySelector('[data-ea-status]');
    expect(eaCard).toBeTruthy();
    expect(screen.getByText(/Энергодоступность \(IOC REDs 2023\)/i)).toBeTruthy();

    // Verify «Шаблоны приёмов пищи» is a top-level .card sibling, NOT nested inside the V7 card
    const root = container.querySelector('.nutrition-overview')!;
    const cards = Array.from(root.children).filter((el) => el.classList.contains('card'));
    const hasTemplatesTopCard = cards.some((el) => /Шаблоны приёмов пищи/.test(el.textContent || ''));
    expect(hasTemplatesTopCard).toBe(true);
  });

  it('4. ProgressTracker uses goal-aware coloring on bulk and renders live Adaptive TDEE & EWMA card', () => {
    localStorage.setItem(
      'he_profile_v1',
      JSON.stringify({
        settings: {
          personal: { weight: 80, height: 180, age: 29, sex: 'male' },
          training: { primaryGoal: 'bulk', daysPerWeek: 4, minutesPerSession: 60 },
        },
      }),
    );
    const d1 = shiftIsoDate(localIsoDate(), -7);
    const d2 = localIsoDate();
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: d1, weight: 80.0 },
        { date: d2, weight: 80.5 },
      ]),
    );

    render(<ProgressTracker />);
    expect(screen.getByText(/Адаптивный TDEE и EWMA-тренд/i)).toBeTruthy();
    const deltaNode = screen.getByText('+0.5 кг');
    // Positive gain during bulk is green, NOT red
    expect(deltaNode.style.color).toBe('rgb(34, 197, 94)');
  });

  it('5. NutritionWeeklyComparison renders protein increase in green rather than red', () => {
    const today = localIsoDate();
    const prevDate = shiftIsoDate(today, -7);
    const diaryData = {
      [prevDate]: { meals: { Обед: [{ name: 'Курица', kcal: 400, p: 40, f: 10, c: 30 }] } },
      [today]: { meals: { Обед: [{ name: 'Курица', kcal: 500, p: 60, f: 12, c: 35 }] } },
    };
    render(<NutritionWeeklyComparison diaryData={diaryData} selectedDate={today} targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 250 }} />);
    const proteinDelta = screen.getByText('↑50%');
    expect(proteinDelta.style.color).toBe('rgb(34, 197, 94)');
  });

  it('6. MealCard displays per-meal mTOR/leucine badge and NutritionDiary logs quick hydration to he_water_log', () => {
    render(
      <MealCard
        mealName="Завтрак"
        items={[{ name: 'Сывороточный протеин изолят', p: 32, f: 2, c: 4, kcal: 162, qty: 35 }]}
        onEditItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onCopyMeal={vi.fn()}
        onSavePreset={vi.fn()}
        userWeightKg={80}
        userAge={28}
      />,
    );
    expect(screen.getByText(/mTOR ✓/i)).toBeTruthy();
    cleanup();

    const onWater = vi.fn();
    window.addEventListener('he-water-updated', onWater);
    try {
      render(<NutritionDiary foodEntries={[]} />);
      fireEvent.click(screen.getByRole('button', { name: /Добавить 250 мл воды в дневник/i }));
      expect(onWater).toHaveBeenCalledTimes(1);
      const log = JSON.parse(localStorage.getItem('he_water_log') || '[]');
      expect(log[0].amountMl).toBe(250);
    } finally {
      window.removeEventListener('he-water-updated', onWater);
    }
  });

  it('7. ReverseDietCard switches pace without <select> and saves Week 1 targets to custom_targets_v1', () => {
    const { container } = render(
      <ReverseDietCard currentKcal={1700} maintenanceKcal={2300} weightKg={75} bodyFatPct={12} sex="male" />,
    );
    expect(container.querySelectorAll('select')).toHaveLength(0);

    const group = screen.getByRole('radiogroup', { name: 'Темп обратной диеты' });
    const conservativeBtn = within(group).getByRole('radio', { name: /\+75/ });
    fireEvent.click(conservativeBtn);
    expect(conservativeBtn.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('8 нед.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Применить Неделю 1 обратной диеты в цели/i }));
    const saved = loadCustomTargets();
    expect(saved?.kcal).toBe(1775);
  });
});
