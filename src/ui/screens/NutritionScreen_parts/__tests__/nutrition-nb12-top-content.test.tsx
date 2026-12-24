import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';

const { copyOrShareMock } = vi.hoisted(() => ({
  copyOrShareMock: vi.fn(async (_text: string) => 'copied' as const),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    copyOrShareText: copyOrShareMock,
  };
});

import { MealVisualizer } from '../MealVisualizer';
import { NutritionOverview } from '../NutritionOverview';
import { NutriAdvisor, NUTRI_ADVISOR_FAQ } from '../NutriAdvisor';
import { NUTRITION_RULES } from '../nutrition-reference-data';
import { NutritionScreen } from '../../NutritionScreen';

describe('Wave NB12 — Top-Tier Content Across Nutrition Tabs', () => {
  beforeEach(() => {
    localStorage.clear();
    copyOrShareMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. MealVisualizer renders Athlete Plate quadrants, switches visualization mode and preserves weight%', () => {
    render(
      <MealVisualizer
        items={[
          { id: 'chicken_breast', name: 'Куриная грудка', weightG: 200 },
          { id: 'rice_white', name: 'Рис белый', weightG: 200 },
          { id: 'broccoli', name: 'Брокколи', weightG: 100 },
        ]}
      />,
    );

    expect(screen.getByText(/Тарелка атлета \(состав по группам\)/i)).toBeTruthy();
    expect(screen.getAllByText(/200г \(40%\)/)).toHaveLength(2);
    expect(screen.getByText(/100г \(20%\)/)).toBeTruthy();

    const modeGroup = screen.getByRole('radiogroup', { name: 'Режим визуализации' });
    const proteinMode = within(modeGroup).getByRole('radio', { name: /По белку/i });
    fireEvent.click(proteinMode);
    expect(proteinMode.getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByText(/г Б \(/)).toHaveLength(3);
  });

  it('2. NutritionOverview dynamically scales meal templates to daily targets and copies day template via copyOrShareText', async () => {
    const profile: any = {
      settings: {
        personal: { weight: 95, height: 185, age: 30, sex: 'male' },
        training: { primaryGoal: 'bulk', daysPerWeek: 4, minutesPerSession: 60 },
      },
    };
    render(
      <NutritionOverview
        profile={profile}
        avgDailyKcal={3000}
        avgDailyProtein={220}
        avgDailyFat={80}
        avgDailyCarbs={350}
        targets={{ kcal: 3000, protein: 220, fats: 80, carbs: 350 }}
      />,
    );

    // Base bulk template is 3100 kcal / 210 g P; scaled to targets 3000 kcal / 220 g P
    expect(screen.getByText(/3000 ккал \| 220г белка \| 6 приёмов/)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Скопировать шаблон дня' }));
    });
    expect(copyOrShareMock).toHaveBeenCalledTimes(1);
    expect(copyOrShareMock.mock.calls[0][0]).toContain('3000 ккал');
  });

  it('3. NutriAdvisor includes 14 sports-nutrition FAQs and surfaces live IOC REDs EA & hydration insights', () => {
    expect(NUTRI_ADVISOR_FAQ.length).toBeGreaterThanOrEqual(14);
    expect(NUTRI_ADVISOR_FAQ.some((f) => /REDs/i.test(f.q))).toBe(true);
    expect(NUTRI_ADVISOR_FAQ.some((f) => /Reverse Diet|обратная диета/i.test(f.q))).toBe(true);

    const today = localIsoDate();
    localStorage.setItem(
      'he_profile_v1',
      JSON.stringify({
        settings: {
          personal: { weight: 65, height: 170, age: 27, sex: 'female', bodyFat: 18 },
          training: { primaryGoal: 'cut', daysPerWeek: 5, minutesPerSession: 60 },
        },
      }),
    );
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: {
          meals: { Обед: [{ name: 'Салат', kcal: 950, p: 25, f: 15, c: 90, qty: 300 }] },
        },
      }),
    );

    render(<NutriAdvisor />);
    expect(screen.getByText(/Низкая энергодоступность \(REDs риск\)/i)).toBeTruthy();
    expect(screen.getByText(/Вода за сегодня низкая/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Открыть обратную диету →' })).toBeTruthy();
  });

  it('4. nutrition-reference-data includes 5 new modern evidence-based guides with doses & sources', () => {
    const newTitles = [
      'Энергодоступность и синдром REDs (IOC 2023)',
      'Адаптивный TDEE и метаболическая адаптация',
      'Обратная диета (Reverse Diet) и выход из сушки',
      'Рефиды и перерывы в диете (Diet Breaks)',
      'Пиковая неделя в бодибилдинге: углеводы, вода и натрий',
    ];
    for (const title of newTitles) {
      const rule = NUTRITION_RULES.find((r) => r.title === title);
      expect(rule, title).toBeDefined();
      expect(rule!.dose, title).toBeTruthy();
      expect(rule!.source, title).toBeTruthy();
    }
  });

  it('5. NutritionScreen InfoTab adds 5th IOC REDs EA calculator and RestaurantTab adds fitness filters/sort without <select>', () => {
    const { container } = render(<NutritionScreen />);

    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'info' } }));
    });
    expect(screen.getByText(/Энергодоступность \(IOC REDs EA\)/i)).toBeTruthy();
    expect(screen.getByText(/ккал\/кг FFM/)).toBeTruthy();

    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'restaurant' } }));
    });
    expect(container.querySelectorAll('select')).toHaveLength(0);
    const protFilter = screen.getByRole('button', { name: /Белок ≥25г\/порц\./i });
    fireEvent.click(protFilter);
    expect(protFilter.getAttribute('aria-pressed')).toBe('true');

    const sortGroup = screen.getByRole('radiogroup', { name: 'Сортировка блюд' });
    const sortProt = within(sortGroup).getByRole('radio', { name: /Макс\. белок/i });
    fireEvent.click(sortProt);
    expect(sortProt.getAttribute('aria-checked')).toBe('true');
  });
});
