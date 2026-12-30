/**
 * volume-hub-compare.test.tsx — L-Q3: живое сравнение двух сохранённых программ
 * (`ProgramCompare`) внутри VolumeHub: реальные данные из he_user_programs.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { VolumeHub } from '../VolumeHub';

function makeBbProgram(id: string, title: string, sessions: number) {
  return {
    meta: {
      id,
      title,
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: sessions,
      weeks: 1,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: Array.from({ length: sessions }, (_, s) => ({
            id: `${id}-w1-s${s}`,
            name: `День ${s + 1}`,
            focus: 'Upper',
            blocks: [
              {
                id: `${id}-w1-s${s}-b0`,
                type: 'compound',
                exerciseName: 'Жим лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [
                  { reps: 8, rir: 2 },
                  { reps: 8, rir: 2 },
                ],
              },
            ],
          })),
        },
      ],
    },
  };
}

const TWO_PROGRAMS = [makeBbProgram('p-alpha', 'Альфа', 2), makeBbProgram('p-beta', 'Бета', 3)];

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('VolumeHub — сравнение программ A/B (L-Q3)', () => {
  it('показывает обе сохранённые программы в таблице и меняет A/B местами', () => {
    localStorage.setItem('he_user_programs', JSON.stringify(TWO_PROGRAMS));
    render(<VolumeHub initialMode="volume" />);

    expect(screen.getByRole('heading', { level: 2, name: 'Сравнение программ' })).toBeTruthy();
    let table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Альфа' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Бета' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Поменять A/B' }));
    table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Бета' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Альфа' })).toBeTruthy();
  });

  it('пикер «Программа B»: выбор программы из A меняет стороны местами, а не дублирует', () => {
    localStorage.setItem('he_user_programs', JSON.stringify(TWO_PROGRAMS));
    render(<VolumeHub initialMode="volume" />);

    fireEvent.click(screen.getByRole('button', { name: /Программа B/ }));
    const dialog = screen.getByRole('dialog');
    // выбираем «Альфа», которая сейчас в A → авто-своп: B = Альфа, A = прежняя B (Бета)
    fireEvent.click(within(dialog).getByRole('button', { name: /Альфа/ }));

    const table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Бета' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Альфа' })).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: 'A · Альфа' })).toBeNull();
    expect(within(table).queryByRole('columnheader', { name: 'B · Бета' })).toBeNull();
  });

  it('третья программа выбирается без свопа; выбор программы из другой стороны — своп в обе стороны', () => {
    const three = [...TWO_PROGRAMS, makeBbProgram('p-gamma', 'Гамма', 4)];
    localStorage.setItem('he_user_programs', JSON.stringify(three));
    render(<VolumeHub initialMode="volume" />);

    // A: Альфа, B: Бета → выбираем в B третью (Гамма) — A не меняется
    fireEvent.click(screen.getByRole('button', { name: /Программа B/ }));
    let dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Гамма/ }));
    let table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Альфа' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Гамма' })).toBeTruthy();

    // выбираем в A программу, которая сейчас в B (Гамма) → своп: A = Гамма, B = прежняя A (Альфа)
    fireEvent.click(screen.getByRole('button', { name: /Программа A/ }));
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Гамма/ }));
    table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Гамма' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Альфа' })).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: 'B · Гамма' })).toBeNull();
  });

  it('меньше двух программ: EmptyState «Нужно минимум две программы», таблицы нет', () => {
    const { rerender } = render(<VolumeHub initialMode="volume" />);
    expect(screen.getByText('Нужно минимум две программы')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Сравнение программ A и B' })).toBeNull();

    localStorage.setItem('he_user_programs', JSON.stringify([TWO_PROGRAMS[0]]));
    rerender(<VolumeHub initialMode="volume" />);
    expect(screen.getByText('Нужно минимум две программы')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Сравнение программ A и B' })).toBeNull();
  });

  it('перечитывает программы по сигналу обновления (he-intel-updated)', () => {
    render(<VolumeHub initialMode="volume" />);
    expect(screen.getByText('Нужно минимум две программы')).toBeTruthy();

    localStorage.setItem('he_user_programs', JSON.stringify(TWO_PROGRAMS));
    act(() => {
      window.dispatchEvent(new Event('he-intel-updated'));
    });

    const table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Альфа' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Бета' })).toBeTruthy();
  });
});
