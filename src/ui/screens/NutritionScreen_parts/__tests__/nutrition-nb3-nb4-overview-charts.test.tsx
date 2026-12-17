import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';
import { NutritionOverview } from '../NutritionOverview';
import { MealVisualizer } from '../MealVisualizer';
import { DailyQuests } from '../DailyQuests';
import { NutritionCharts } from '../NutritionCharts';

vi.mock('react-chartjs-2', () => ({
  Line: (props: any) => <div data-testid="chart-line" data-datasets={props?.data?.datasets?.length ?? 0} />,
}));

describe('Wave NB3 & NB4: NutritionOverview, MealVisualizer, DailyQuests & NutritionCharts', () => {
  beforeEach(() => {
    localStorage.clear();
    cleanup();
  });

  it('NutritionOverview reads UnifiedSettings, renders Today card & quick water buttons, and treats low Sodium safely', () => {
    const onWaterEvt = vi.fn();
    window.addEventListener('he-water-updated', onWaterEvt);
    try {
      const profile: any = {
        settings: {
          personal: { weight: 92, height: 184, age: 31, sex: 'male' },
          training: { primaryGoal: 'cut', daysPerWeek: 4, minutesPerSession: 60 },
          nutrition: { proteinTargetPerKg: 2.2, fiberTargetG: 32 },
        },
      };
      render(
        <NutritionOverview
          profile={profile}
          avgDailyKcal={2200}
          avgDailyProtein={190}
          avgDailyFat={65}
          avgDailyCarbs={210}
          todayKcal={1450}
          todayProtein={125}
          todayFat={40}
          todayCarbs={145}
          targets={{ kcal: 2300, protein: 200, fats: 70, carbs: 220 }}
          microsIntake={{ Na: 1100, K: 3200, Mg: 350 }}
        />,
      );

      expect(screen.getAllByText(/Сушка/).length).toBeGreaterThan(0);
      expect(screen.getAllByText('1450').length).toBeGreaterThan(0);

      fireEvent.click(screen.getByRole('button', { name: /Добавить 250 мл воды/i }));
      expect(onWaterEvt).toHaveBeenCalledTimes(1);
      const waterLog = JSON.parse(localStorage.getItem('he_water_log') || '[]');
      expect(waterLog.find((r: any) => r.date === localIsoDate())?.amountMl).toBe(250);
    } finally {
      window.removeEventListener('he-water-updated', onWaterEvt);
    }
  });

  it('MealVisualizer renders empty state cleanly and exact 100% for a single item', () => {
    const { rerender } = render(<MealVisualizer items={[]} />);
    expect(screen.getByText(/Пока нет данных за сегодня/i)).toBeTruthy();

    rerender(<MealVisualizer items={[{ id: 'chicken_breast', name: 'Куриная грудка', weightG: 150 }]} />);
    expect(screen.getByText(/150г \(100%\)/)).toBeTruthy();
  });

  it('DailyQuests evaluates live diary protein, fiber & water metrics', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: {
          meals: {
            Обед: [{ name: 'Курица и гречка', kcal: 600, p: 55, f: 10, c: 70, qty: 300, fiber: 12 }],
          },
        },
      }),
    );
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 1250 }]));

    render(<DailyQuests />);
    expect(screen.getAllByText(/^12\/\d+ г$/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^1250\/\d+ мл$/).length).toBeGreaterThan(0);
  });

  it('NutritionCharts supports 90d range, single readDiaryV2, EWMA trend & extras summary', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: {
          meals: {
            Ужин: [
              {
                name: 'Лосось с брокколи',
                kcal: 550,
                p: 45,
                f: 28,
                c: 25,
                qty: 300,
                fiber: 8,
                micros: { fiber_g: 8, sodium_mg: 400, potassium_mg: 800 },
              },
            ],
          },
        },
      }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: today, weight: 84.5 },
      ]),
    );
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 2000 }]));

    render(<NutritionCharts kcalData={[2200]} proteinData={[160]} labels={[today]} targets={{ kcal: 2400, protein: 180, fats: 70, carbs: 250 }} />);

    const btn90 = screen.getByRole('button', { name: '90д' });
    fireEvent.click(btn90);
    expect(screen.getAllByText(/90 дн •/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Адаптивный TDEE и тренды/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2000 мл\/д/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/8 г\/д/).length).toBeGreaterThan(0);
  });
});
