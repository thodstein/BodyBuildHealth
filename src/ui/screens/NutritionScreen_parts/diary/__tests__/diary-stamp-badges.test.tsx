import React from 'react';
import { render, screen } from '@testing-library/react';
import { MealCard } from '../MealCard';

const noop = () => {};

describe('MealCard: штамп записи (время/состояние/источник)', () => {
  it('показывает время позиции, бейдж «сухое» и источник, диапазон в шапке', () => {
    const { container } = render(
      <MealCard
        mealName="Обед"
        items={[
          {
            name: 'Рис сухой',
            qty: 80,
            kcal: 280,
            p: 6,
            f: 2,
            c: 62,
            time: '13:20',
            foodState: 'dry',
            source: 'label_photo',
          },
          { name: 'Курица', qty: 150, kcal: 165, p: 34, f: 4, c: 0, time: '13:25', source: 'db' },
        ]}
        onEditItem={noop}
        onDeleteItem={noop}
        onCopyMeal={noop}
        onSavePreset={noop}
      />,
    );
    expect(screen.getByText('🕐 13:20')).toBeTruthy();
    expect(screen.getByText('сухое')).toBeTruthy();
    expect(screen.getByText('🏷 этикетка')).toBeTruthy();
    expect(screen.getByText('📚 база')).toBeTruthy();
    // диапазон в шапке приёма
    expect(container.querySelector('.nd-mealtime')?.textContent).toContain('13:20–13:25');
    expect(container.querySelector('[data-food-state="dry"]')).toBeTruthy();
    expect(container.querySelector('[data-source="label_photo"]')).toBeTruthy();
  });

  it('без штампа рендерится как раньше (нет бейджей и времени)', () => {
    const { container } = render(
      <MealCard
        mealName="Завтрак"
        items={[{ name: 'Овсянка', qty: 100, kcal: 350, p: 12, f: 6, c: 60 }]}
        onEditItem={noop}
        onDeleteItem={noop}
        onCopyMeal={noop}
        onSavePreset={noop}
      />,
    );
    expect(container.querySelector('.nd-mealtime')).toBeNull();
    expect(container.querySelector('.nd-itemstate')).toBeNull();
    expect(container.querySelector('.nd-itemsource')).toBeNull();
    expect(screen.getByText('Овсянка')).toBeTruthy();
  });
});
