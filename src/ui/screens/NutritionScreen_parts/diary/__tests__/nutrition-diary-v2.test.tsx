/**
 * nutrition-diary-v2.test.tsx — P0/P1/P2 дневника питания:
 *  - память порций в PortionSheet («Как в прошлый раз»);
 *  - «Обычный завтрак» одной операцией из реальной истории дневника;
 *  - импорт текста карточки Ozon/WB/сети (парсер + подтверждение + очередь);
 *  - очередь показывает остаток дня после сохранения.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NutritionDiary } from '../../NutritionDiary';
import { PortionSheet } from '../PortionSheet';
import { clearPortionMemory, getPortionSuggestions, rememberPortion } from '../portion-memory';
import { readDiaryV2, writeDiaryV2 } from '../../diary-storage-v2';
import { localIsoDate } from '../../../../../core/local-date';

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

const TARGETS = { kcal: 2000, protein: 150, fats: 60, carbs: 220 };

function renderDiary() {
  const utils = render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
  fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));
  return utils;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearPortionMemory();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  clearPortionMemory();
  vi.restoreAllMocks();
});

describe('дневник питания 2.0: порции, обычные приёмы, карточка магазина', () => {
  it('PortionSheet показывает «Как в прошлый раз» и «Обычная порция · Обед» из памяти', () => {
    const food = { id: 'f1', name: 'Творог 5%', kcal: 121, protein: 16, fat: 5, carbs: 3 };
    rememberPortion(food, 180, 'Обед');
    rememberPortion(food, 150); // последняя порция без приёма — обычная для обеда остаётся 180
    const onAddToQueue = vi.fn();
    render(
      <PortionSheet
        open
        food={food}
        mealType="Обед"
        onClose={vi.fn()}
        onAddToQueue={onAddToQueue}
        onAddDirect={vi.fn()}
        onAddToBase={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Как в прошлый раз: 150 г')).toBeTruthy();
    const mealHint = screen.getByLabelText('Обычная порция · Обед: 180 г');
    fireEvent.click(mealHint);
    const input = screen.getByLabelText('Порция в граммах') as HTMLInputElement;
    expect(input.value).toBe('180');
    fireEvent.click(screen.getByLabelText('Добавить в очередь'));
    expect(onAddToQueue).toHaveBeenCalledWith(food, 180);
    expect(getPortionSuggestions(food, 'Обед').last).toBe(180);
  });

  it('«Обычный завтрак» из AddFoodPanel добавляет весь приём одной транзакцией', async () => {
    const today = localIsoDate();
    const y1 = addDaysIso(today, -1);
    const y2 = addDaysIso(today, -2);
    const breakfast = [
      { name: 'Овсянка', kcal: 300, p: 12, f: 6, c: 50, qty: 250, foodId: 'oats' },
      { name: 'Кофе', kcal: 20, p: 1, f: 0, c: 2, qty: 200 },
    ];
    writeDiaryV2({
      [y1]: { meals: { Завтрак: breakfast } },
      [y2]: { meals: { Завтрак: breakfast } },
    } as any);

    renderDiary();
    const chip = await screen.findByRole('button', { name: /Добавить: Обычный завтрак/ });
    fireEvent.click(chip);
    await waitFor(() => {
      const saved = readDiaryV2()[today]?.meals?.['Завтрак'] as any[];
      expect(Array.isArray(saved)).toBe(true);
      expect(saved.map((i) => i.name)).toEqual(['Овсянка', 'Кофе']);
    });
  });

  it('импорт текста карточки Ozon/WB: разбор, подтверждение и очередь', async () => {
    renderDiary();
    fireEvent.click(screen.getByLabelText('Импорт карточки Ozon, Wildberries или сети'));
    fireEvent.change(screen.getByLabelText('Текст карточки товара'), {
      target: {
        value:
          'Творог Савушкин 5%\nМасса нетто: 200 г\nПищевая ценность на 100 г: белки 16 г, жиры 5 г, углеводы 3 г, 121 ккал',
      },
    });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));
    expect(document.body.textContent).toContain('На 100 г: 121 ккал');
    expect(document.body.textContent).toContain('Источник: карточка магазина');
    fireEvent.click(screen.getByLabelText('Добавить из карточки в очередь'));
    await waitFor(() => expect(screen.getByText(/На очереди \(1\)/)).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Сохранить'));
    await waitFor(() => {
      const saved = Object.values(readDiaryV2()[localIsoDate()]?.meals || {}).flat() as any[];
      expect(saved.some((it) => it.name === 'Творог Савушкин 5%' && it.source === 'card_text')).toBe(true);
    });
  });

  it('очередь показывает Б/Ж/У и остаток дня после сохранения', async () => {
    renderDiary();
    const input = screen.getByLabelText('Поиск продуктов');
    fireEvent.change(input, { target: { value: 'творог' } });
    await waitFor(() => expect(screen.getAllByLabelText('Указать порцию').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByLabelText('Указать порцию')[0]);
    fireEvent.click(screen.getByLabelText('Добавить в очередь'));
    await waitFor(() => expect(screen.getByText(/На очереди \(1\)/)).toBeTruthy());
    const remaining = document.querySelector('.nd-queue-remaining');
    expect(remaining?.textContent).toMatch(/После сохранения (останется|перебор)/);
    expect(document.querySelector('.nd-queue')?.textContent).toMatch(/Б\d/);
  });
});
