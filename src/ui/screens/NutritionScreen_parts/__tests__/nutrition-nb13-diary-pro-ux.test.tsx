import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';
import { readDiaryV2, writeDiaryV2 } from '../diary-storage-v2';
import { MacroSummary } from '../diary/MacroSummary';
import { MealCard } from '../diary/MealCard';
import { WeekView } from '../diary/WeekView';
import { NutritionDiary } from '../NutritionDiary';

describe('Wave NB13 — Pro Food Diary UX', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. MacroSummary displays remaining P/F/C grams and caloric macro split percentages', () => {
    const { container } = render(
      <MacroSummary
        dayTotals={{ kcal: 1200, p: 100, f: 40, c: 110 }}
        targets={{ kcal: 2400, protein: 180, fats: 70, carbs: 260 }}
        fiber={18}
      />,
    );

    const remainBox = container.querySelector('.nd-macro-remain');
    expect(remainBox).toBeTruthy();
    const text = remainBox?.textContent || '';
    expect(text).toContain('Осталось 1200 ккал');
    expect(text).toContain('Остаток БЖУ:');
    expect(text).toContain('Б 80г');
    expect(text).toContain('Ж 30г');
    expect(text).toContain('У 150г');
    // 100*4=400, 40*9=360, 110*4=440 -> total 1200 -> 33% / 30% / 37%
    expect(text).toContain('Энергия: Б 33% · Ж 30% · У 37%');
  });

  it('2. MealCard renders 1-tap Add button and NutritionDiary preselects that meal in Add sheet', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: 'Куриная грудка', kcal: 220, p: 42, f: 4, c: 0, qty: 200 }],
        },
      },
    });

    const onAddToMeal = vi.fn();
    render(
      <MealCard
        mealName="Обед"
        items={[{ name: 'Куриная грудка', kcal: 220, p: 42, f: 4, c: 0, qty: 200 }]}
        onEditItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onCopyMeal={vi.fn()}
        onSavePreset={vi.fn()}
        onAddToMeal={onAddToMeal}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Добавить в Обед' }));
    expect(onAddToMeal).toHaveBeenCalledWith('Обед');
    cleanup();

    const { container } = render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Добавить в Обед' }));
    // Вкладка Add открылась, чип «Обед» выбран активным (pressed)
    const addTab = container.querySelector('.nd-addsheet') as HTMLElement;
    expect(addTab).toBeTruthy();
    const lunchPill = within(addTab).getByRole('button', { name: /Обед/ });
    expect(lunchPill.getAttribute('aria-pressed')).toBe('true');
  });

  it('3. NutritionDiary Quick-Add Macros logs inline entry with auto-calculated kcal (4P+9F+4C)', () => {
    render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Быстрые КБЖУ' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ужин' }));
    fireEvent.change(screen.getByLabelText('Название для быстрых КБЖУ'), {
      target: { value: 'Бизнес-ланч в кафе' },
    });
    fireEvent.change(screen.getByLabelText('Белки (г)'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Жиры (г)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Углеводы (г)'), { target: { value: '40' } });

    const submitBtn = screen.getByRole('button', { name: 'Записать быстрые КБЖУ' });
    expect(submitBtn.textContent).toContain('370 ккал');
    fireEvent.click(submitBtn);

    expect(screen.getByText('Бизнес-ланч в кафе')).toBeTruthy();
    const today = localIsoDate();
    const saved = readDiaryV2();
    const dinner = saved[today]?.meals?.Ужин || [];
    expect(dinner).toHaveLength(1);
    expect(dinner[0]).toMatchObject({ name: 'Бизнес-ланч в кафе', kcal: 370, p: 30, f: 10, c: 40 });
  });

  it('4. NutritionDiary edit modal moves an item between meals and cleans empty source meal', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ name: 'Сырники домашние', kcal: 320, p: 24, f: 12, c: 28, qty: 180 }],
        },
      },
    });

    render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    const moveGroup = screen.getByRole('radiogroup', { name: 'Приём пищи для позиции' });
    expect(moveGroup).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Ужин' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));

    const saved = readDiaryV2();
    const meals = saved[today]?.meals || {};
    expect(meals.Завтрак).toBeUndefined();
    expect(meals.Ужин).toHaveLength(1);
    expect(meals.Ужин[0].name).toBe('Сырники домашние');
  });

  it('5. WeekView displays Weekly Calorie Banking, protein >=85% adherence, and weekly hydration average', () => {
    const wed = '2026-12-16';
    const tue = '2026-12-15';
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: wed, amountMl: 2500 },
        { date: tue, amountMl: 2000 },
      ]),
    );
    const diaryData = {
      [tue]: { meals: { Обед: [{ name: 'Боул', kcal: 2000, p: 150, f: 60, c: 210 }] } },
      [wed]: { meals: { Обед: [{ name: 'Омлет', kcal: 1500, p: 100, f: 50, c: 150 }] } },
    };
    const { container } = render(
      <WeekView
        diaryData={diaryData}
        targets={{ kcal: 2000, protein: 160, fats: 65, carbs: 220 }}
        selectedDate={wed}
      />,
    );

    const banking = container.querySelector('.nd-week-banking');
    expect(banking).toBeTruthy();
    const text = banking?.textContent || '';
    expect(text).toContain('Недельный бюджет');
    expect(text).toContain('Запас 10500 ккал');
    expect(text).toContain('Белок ≥85%1/2 дн');
    expect(text).toContain('Вода средн.2250 мл');
  });
});
