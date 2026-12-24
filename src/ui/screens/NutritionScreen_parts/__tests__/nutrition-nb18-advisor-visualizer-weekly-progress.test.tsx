import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';
import { writeDiaryV2, type DiaryData } from '../diary-storage-v2';
import { saveCustomTargets } from '../../../../engines/meal-custom-food';
import { analyzeNutrientGaps } from '../../../../engines/nutrient-gap-filler.engine';
import { RU_RETAIL_FOODS } from '../../../../data/ru-retail-foods';
import { MealVisualizer } from '../MealVisualizer';
import { NutriAdvisor } from '../NutriAdvisor';
import { NutritionWeeklyComparison } from '../NutritionWeeklyComparison';
import { ProgressTracker } from '../ProgressTracker';

describe('Wave NB18 — GapFiller RF Catalog, MealVisualizer Exact Macros, Live NutriAdvisor, Weekly Fiber/Water & Progress History', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. analyzeNutrientGaps scores RF fiber & deli items via unified catalog + micros fallback', () => {
    const res = analyzeNutrientGaps([
      { foodId: 'psyllium_husk_powder', weightGrams: 10 },
      { foodId: 'ham_boiled_ru', weightGrams: 150 },
    ]);

    const fiberGap = res.gaps.find((g) => g.nutrient === 'fiber');
    const ironGap = res.gaps.find((g) => g.nutrient === 'iron');
    const zincGap = res.gaps.find((g) => g.nutrient === 'zinc');
    const potassiumGap = res.gaps.find((g) => g.nutrient === 'potassium');

    // 10g psyllium (75g/100g = 7.5g) + 150g ham (0g) = 7.5g fiber
    expect(fiberGap?.current).toBe(7.5);
    // 10g psyllium (18mg/100g = 1.8mg) + 150g ham (1.02*1.5 = 1.53mg) = 3.3mg iron
    expect(ironGap?.current).toBeCloseTo(3.3, 1);
    // 150g ham zinc 1.35 * 1.5 = 2.0mg, potassium 287 * 1.5 = 430.5mg
    expect(zincGap?.current).toBeCloseTo(2.0, 1);
    expect(potassiumGap?.current).toBeCloseTo(430.5, 1);
  });

  it('2. MealVisualizer resolves RF retail foods and preserves exact passed macros + fiber', () => {
    const retailSample = RU_RETAIL_FOODS[0];
    render(
      <MealVisualizer
        items={[
          {
            id: retailSample.id,
            name: retailSample.name,
            weightG: 200,
          },
          {
            id: 'custom_dish_1',
            name: 'Авторский боул',
            weightG: 300,
            kcal: 420,
            p: 36,
            f: 12,
            c: 42,
            fiber: 8,
            category: 'protein',
          },
        ]}
      />,
    );

    const expectedKcal = Math.round(retailSample.kcal * 2) + 420;
    expect(screen.getByText(String(expectedKcal))).toBeTruthy();
    expect(screen.getByText(/Клетчатка:/)).toBeTruthy();
    expect(screen.getByText(retailSample.name)).toBeTruthy();
    expect(screen.getByText('Авторский боул')).toBeTruthy();
  });

  it('3. NutriAdvisor uses custom targets, resolves RF/fiber diary foods and refreshes live on he-diary-updated', () => {
    const today = localIsoDate();
    saveCustomTargets({ kcal: 2100, protein: 120, fat: 65, carbs: 250, fiber: 28, water: 2200 });
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ foodId: 'psyllium_husk_powder', name: 'Псиллиум', kcal: 15, p: 40, f: 0, c: 4, qty: 4 }],
        },
      },
    });

    render(<NutriAdvisor />);
    expect(screen.getByText(/Недобор белка: 40\/120 г\/сут/)).toBeTruthy();

    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ foodId: 'psyllium_husk_powder', name: 'Псиллиум', kcal: 15, p: 40, f: 0, c: 4, qty: 4 }],
          Обед: [{ name: 'Куриная грудка', kcal: 600, p: 90, f: 10, c: 20, fiber: 26, qty: 400 }],
        },
      },
    } as unknown as DiaryData);
    act(() => {
      window.dispatchEvent(new Event('he-diary-updated'));
    });

    expect(screen.getByText(/Белок в норме: 130 г\/сут/)).toBeTruthy();
  });

  it('4. NutritionWeeklyComparison renders fiber, water and .nut-weekcomp-adherence summary', () => {
    const dToday = '2026-10-08';
    const dPrev = '2026-10-01';
    const diaryData = {
      [dPrev]: {
        meals: { Обед: [{ name: 'Рис и курица', kcal: 2000, p: 130, f: 50, c: 240, fiber: 15, qty: 100 }] },
      },
      [dToday]: {
        meals: { Обед: [{ name: 'Лосось и овощи', kcal: 2250, p: 165, f: 70, c: 220, fiber: 29, qty: 100 }] },
      },
    };
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: dPrev, amountMl: 1800 },
        { date: dToday, amountMl: 2700 },
      ]),
    );

    const { container } = render(
      <NutritionWeeklyComparison
        diaryData={diaryData}
        selectedDate={dToday}
        targets={{ kcal: 2300, protein: 160, fats: 70, carbs: 240 }}
      />,
    );

    expect(screen.getByText('Клетчатка')).toBeTruthy();
    expect(screen.getByText('Вода')).toBeTruthy();
    expect(screen.getByText('2700мл')).toBeTruthy();
    const adh = container.querySelector('.nut-weekcomp-adherence');
    expect(adh).not.toBeNull();
    expect(adh?.textContent).toContain('В цели (±15% ккал): 1/1 дн');
    expect(adh?.textContent).toContain('Белок ≥85%: 1/1');
  });

  it('5. ProgressTracker logs backdated weigh-in and deletes entries from state and he_weight_log', () => {
    render(<ProgressTracker />);

    fireEvent.change(screen.getByLabelText('Дата измерения веса'), { target: { value: '2026-10-05' } });
    fireEvent.change(screen.getByLabelText('Вес в кг'), { target: { value: '82.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить измерение веса' }));

    expect(screen.getByText('2026-10-05')).toBeTruthy();
    expect(screen.getAllByText(/82.4 кг/).length).toBeGreaterThan(0);
    const storedAfterAdd = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
    expect(storedAfterAdd).toHaveLength(1);
    expect(storedAfterAdd[0]).toMatchObject({ date: '2026-10-05', weight: 82.4 });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить замер 2026-10-05' }));
    expect(screen.queryByText('2026-10-05')).toBeNull();
    const storedAfterDelete = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
    expect(storedAfterDelete).toHaveLength(0);
  });
});
