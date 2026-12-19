/**
 * profile-habits-card.test.tsx — UI привычек в профиле (ProfileHabitsCard):
 * отметка на сегодня, стрики/статистика/7 точек, добавление своей привычки
 * с валидацией, удаление в два шага, все кнопки 44px и без нативных диалогов.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileHabitsCard } from '../ProfileHabitsCard';
import { HABITS_KEY, loadHabits } from '../../../../engines/periodization-designer.engine';

const rows = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('[data-habits="row"]'));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('ProfileHabitsCard', () => {
  it('рендерит привычки дня, считает сводку и переключает отметку с сохранением', () => {
    const { container } = render(<ProfileHabitsCard />);
    expect(container.querySelector('[data-habits="card"]')).not.toBeNull();
    expect(rows(container).length).toBe(8);
    expect(container.querySelector('[data-habits="summary"]')?.textContent).toContain('Сегодня 0 из 8');
    expect(container.querySelectorAll('[data-habits="week-dots"] span').length).toBe(8 * 7);

    const waterRow = container.querySelector('[data-habit-id="water"]') as HTMLElement;
    const btn = waterRow.querySelector('[data-habits="toggle"]') as HTMLButtonElement;
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(waterRow.getAttribute('data-done')).toBe('true');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-habits="summary"]')?.textContent).toContain('Сегодня 1 из 8');
    expect(container.querySelector('[data-habits="notice"]')?.textContent).toContain('отмечено на сегодня');
    const saved = loadHabits().find((h) => h.id === 'water')!;
    expect(saved.streak).toBe(1);
    expect(saved.completions.some((c) => c.done)).toBe(true);

    fireEvent.click(btn);
    expect(waterRow.getAttribute('data-done')).toBe('false');
    expect(container.querySelector('[data-habits="notice"]')?.textContent).toContain('отметка снята');
  });

  it('добавление своей привычки: валидация пустого имени/дубля, затем успех и сброс формы', () => {
    const { container } = render(<ProfileHabitsCard />);
    fireEvent.click(container.querySelector('[data-habits="add-toggle"]') as HTMLElement);
    const form = () => container.querySelector('[data-habits="add-form"]') as HTMLElement;
    expect(form()).not.toBeNull();
    const nameInput = () => container.querySelector('[data-habits="new-name"]') as HTMLInputElement;
    const targetInput = () => container.querySelector('[data-habits="new-target"]') as HTMLInputElement;
    const save = () => container.querySelector('[data-habits="add-save"]') as HTMLElement;

    fireEvent.click(save());
    expect(container.querySelector('[data-habits="notice"]')?.textContent).toContain('Название привычки пустое');

    fireEvent.change(nameInput(), { target: { value: 'Вода 3л+' } });
    fireEvent.click(save());
    expect(container.querySelector('[data-habits="notice"]')?.textContent).toContain('Такая привычка уже есть');

    fireEvent.change(nameInput(), { target: { value: 'Прогулка 20 минут' } });
    fireEvent.change(targetInput(), { target: { value: '20 минут' } });
    fireEvent.click(container.querySelector('[data-habits="category"][data-category="recovery"]') as HTMLElement);
    expect(
      container.querySelector('[data-habits="category"][data-category="recovery"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(save());
    expect(form()).toBeNull();
    expect(container.querySelector('[data-habits="notice"]')?.textContent).toContain('Привычка добавлена');
    expect(rows(container).length).toBe(9);
    expect(loadHabits().some((h) => h.name === 'Прогулка 20 минут' && h.category === 'recovery')).toBe(true);

    fireEvent.click(container.querySelector('[data-habits="add-toggle"]') as HTMLElement);
    expect(nameInput().value).toBe('');
    expect(targetInput().value).toBe('');
  });

  it('удаление в два шага: «✕» → «Удалить»/«Отмена», отмена не удаляет, подтверждение удаляет', () => {
    const { container } = render(<ProfileHabitsCard />);
    const findRow = (id: string) => container.querySelector(`[data-habit-id="${id}"]`) as HTMLElement;
    fireEvent.click(findRow('meditation').querySelector('[data-habits="delete"]') as HTMLElement);
    expect(findRow('meditation').querySelector('[data-habits="delete-confirm"]')).not.toBeNull();
    fireEvent.click(findRow('meditation').querySelector('[data-habits="delete-cancel"]') as HTMLElement);
    expect(rows(container).length).toBe(8);
    expect(findRow('meditation').querySelector('[data-habits="delete-confirm"]')).toBeNull();

    fireEvent.click(findRow('meditation').querySelector('[data-habits="delete"]') as HTMLElement);
    fireEvent.click(findRow('meditation').querySelector('[data-habits="delete-confirm"]') as HTMLElement);
    expect(rows(container).length).toBe(7);
    expect(container.querySelector('[data-habit-id="meditation"]')).toBeNull();
    expect(container.querySelector('[data-habits="notice"]')?.textContent).toContain('Привычка удалена');
    expect(loadHabits().some((h) => h.id === 'meditation')).toBe(false);
    expect(localStorage.getItem(HABITS_KEY)).toBeTruthy();
  });

  it('все кнопки карточки — тач-цели ≥44px, без нативных select/checkbox', () => {
    const { container } = render(<ProfileHabitsCard />);
    fireEvent.click(container.querySelector('[data-habits="add-toggle"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-habits="delete"]') as HTMLElement);
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(5);
    for (const b of buttons) {
      const s = (b as HTMLElement).style;
      expect(
        parseInt(s.minHeight || '0', 10),
        b.getAttribute('aria-label') || b.textContent || '',
      ).toBeGreaterThanOrEqual(44);
      expect(
        parseInt(s.minWidth || '0', 10),
        b.getAttribute('aria-label') || b.textContent || '',
      ).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('подтверждение удаления сбрасывается при переключении отметки', () => {
    const { container } = render(<ProfileHabitsCard />);
    fireEvent.click(container.querySelector('[data-habit-id="water"] [data-habits="delete"]') as HTMLElement);
    expect(container.querySelector('[data-habit-id="water"] [data-habits="delete-confirm"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-habit-id="sleep"] [data-habits="toggle"]') as HTMLElement);
    expect(container.querySelector('[data-habit-id="water"] [data-habits="delete-confirm"]')).toBeNull();
    expect(screen.getByText(/Привычки дня/)).toBeTruthy();
  });
});
