import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { readDiaryV2, writeDiaryV2, type DiaryData } from '../diary-storage-v2';
import { saveCustomTargets } from '../../../../engines/meal-custom-food';
import { addFavorite } from '../diary/food-favorites';
import { NutritionDiary } from '../NutritionDiary';
import { DailyQuests } from '../DailyQuests';
import { NutritionCustomFood } from '../NutritionCustomFood';
import { NutritionScreen } from '../../NutritionScreen';

describe('Wave NB16 — Diary History Search, Item Clone, Dynamic Quests, CustomFood Pro & Favorites Meal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. NutritionDiary history search finds past items across dates and 1-tap re-logs to selected day', () => {
    const today = localIsoDate();
    const past = shiftIsoDate(today, -4);
    writeDiaryV2({
      [past]: {
        meals: {
          Ужин: [{ name: 'Лосось запечённый в травах', kcal: 290, p: 28, f: 18, c: 2, qty: 150 }],
        },
      },
    });

    render(<NutritionDiary foodEntries={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Поиск по истории дневника' }));
    fireEvent.change(screen.getByLabelText('Поиск по истории дневника (строка)'), {
      target: { value: 'лосось' },
    });

    expect(screen.getByText(/Найдено записей:/).textContent).toContain('1');
    expect(screen.getByText('Лосось запечённый в травах')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить Лосось запечённый в травах на выбранный день' }));
    const saved = readDiaryV2();
    expect(saved[today]?.meals?.Ужин || []).toHaveLength(1);
    expect(saved[today]?.meals?.Ужин?.[0].name).toBe('Лосось запечённый в травах');
  });

  it('2. NutritionDiary edit modal duplicates an item to another meal without deleting the original', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ name: 'Протеиновый коктейль Bombbar', kcal: 120, p: 21, f: 2, c: 4, qty: 100 }],
        },
      },
    });

    render(<NutritionDiary foodEntries={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ужин' }));
    fireEvent.click(screen.getByRole('button', { name: 'Дублировать позицию в выбранный приём' }));

    const saved = readDiaryV2();
    expect(saved[today]?.meals?.Завтрак || []).toHaveLength(1);
    expect(saved[today]?.meals?.Ужин || []).toHaveLength(1);
    expect(saved[today]?.meals?.Ужин?.[0].name).toBe('Протеиновый коктейль Bombbar');
  });

  it('3. DailyQuests computes dynamic targets (kcal/protein/fiber/water) and tracks avoid_athero live', () => {
    const today = localIsoDate();
    saveCustomTargets({ kcal: 2000, protein: 140, fat: 60, carbs: 225, fiber: 28, water: 2450 });
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: 'Индейка с рисом', kcal: 1850, p: 145, f: 40, c: 220, fiber: 29, qty: 500 }],
        },
      },
    } as unknown as DiaryData);
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 2500 }]));

    render(<DailyQuests />);
    expect(screen.getAllByText(/145\/140 г/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/29\/28 г/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2500\/2450 мл/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1850\/2000 ккал/).length).toBeGreaterThan(0);
  });

  it('4. NutritionCustomFood auto-calculates calories from P/F/C when kcal is blank and 1-tap adds to diary', () => {
    const { container } = render(<NutritionCustomFood />);
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    fireEvent.change(screen.getByPlaceholderText('Мой продукт'), {
      target: { value: 'Домашняя запеканка' },
    });
    // Порядок numeric полей внутри карточки создания (0=ккал, 1=белки, 2=жиры, 3=углеводы)
    const numInputs = Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    fireEvent.change(numInputs[1], { target: { value: '30' } });
    fireEvent.change(numInputs[2], { target: { value: '10' } });
    fireEvent.change(numInputs[3], { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: /＋ Добавить продукт в базу/ }));

    // 30*4 + 10*9 + 20*4 = 120 + 90 + 80 = 290 ккал
    expect(screen.getByText('Домашняя запеканка')).toBeTruthy();
    expect(screen.getByText(/290 ккал/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить в дневник Домашняя запеканка' }));
    const today = localIsoDate();
    const diary = readDiaryV2();
    const allItems = Object.values(diary[today]?.meals || {}).flat() as any[];
    expect(allItems.some((it) => it.name === 'Домашняя запеканка' && it.kcal === 290)).toBe(true);
  });

  it('5. FavoritesTab lets user pick target meal (Ужин) and logs favorite food under Ужин instead of hardcoded Обед', () => {
    addFavorite({
      id: 'fav_custom_1',
      name: 'Сырник домашний',
      kcal: 210,
      protein: 18,
      fat: 8,
      carbs: 16,
      category: 'dairy',
      servingSize: '100 г',
    });

    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'favorites' } }));
    });

    const mealGroup = screen.getByRole('radiogroup', { name: 'Приём пищи для избранных продуктов' });
    fireEvent.click(within(mealGroup).getByRole('radio', { name: 'Ужин' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить Сырник домашний в дневник' }));

    const today = localIsoDate();
    const diary = readDiaryV2();
    const dinner = diary[today]?.meals?.Ужин || [];
    expect(dinner).toHaveLength(1);
    expect(dinner[0].name).toBe('Сырник домашний');
  });
});
