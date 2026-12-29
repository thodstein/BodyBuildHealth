/**
 * studio-rep-range-prs.test.tsx — «История и рекорды» (StudioStrengthExtras):
 * таблица лучших подходов по диапазонам повторов из движка strength-history
 * (`repRangeBests`: strong-statistics / openGym-паттерн).
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrengthHistoryCard, type StrengthHistoryLike } from '../StudioStrengthExtras';

const baseHistory: StrengthHistoryLike = {
  exercises: [
    {
      exerciseId: 'squat',
      exerciseName: 'Присед',
      points: [{ date: '2026-12-01', e1rm: 180, bestSetWeight: 160, bestSetReps: 5, tonnage: 4500 }],
      bestE1rm: 180,
      bestDate: '2026-12-01',
      latestE1rm: 180,
      prDeltaKg: 0,
      lastDoneDate: '2026-12-01',
      daysSince: 1,
      totalTonnage: 4500,
      totalSets: 6,
      repRangeBests: [
        { rangeId: '1', label: '1 повт', weightKg: 200, reps: 1, e1rm: 205.3, date: '2026-11-20' },
        { rangeId: '4-5', label: '4–5 повт', weightKg: 160, reps: 5, e1rm: 180, date: '2026-12-01' },
      ],
    },
    {
      exerciseId: 'row',
      exerciseName: 'Тяга штанги',
      points: [{ date: '2026-11-15', e1rm: 100, bestSetWeight: 90, bestSetReps: 8, tonnage: 2160 }],
      bestE1rm: 100,
      bestDate: '2026-11-15',
      latestE1rm: 100,
      prDeltaKg: 0,
      lastDoneDate: '2026-11-15',
      daysSince: 17,
      totalTonnage: 2160,
      totalSets: 3,
    },
  ],
  prs: [],
  milestones: [],
  lifetimeTonnage: 6660,
  totalSets: 9,
};

afterEach(() => cleanup());

describe('StrengthHistoryCard — рекорды по диапазонам повторов', () => {
  it('рисует таблицу лучших подходов по диапазонам для выбранного упражнения', () => {
    const { container } = render(<StrengthHistoryCard history={baseHistory} />);
    const table = screen.getByRole('table', { name: 'Рекорды по диапазонам повторов: Присед' });
    const rows = within(table).getAllByRole('row');
    // header + 2 диапазона
    expect(rows.length).toBe(3);
    const text = table.textContent || '';
    expect(text).toContain('1 повт');
    expect(text).toContain('200×1');
    expect(text).toContain('205,3');
    expect(text).toContain('20.11.2026');
    expect(text).toContain('4–5 повт');
    expect(text).toContain('160×5');
    expect(text).toContain('180');
    expect(text).toContain('01.12.2026');
    expect(container.querySelector('.tstudio-strength-repranges')).toBeTruthy();
  });

  it('переключение упражнения меняет блок диапазонов: без данных — честное пустое состояние', () => {
    const { container } = render(<StrengthHistoryCard history={baseHistory} />);
    fireEvent.click(screen.getByRole('button', { name: 'Тяга штанги' }));
    expect(screen.queryByRole('table', { name: 'Рекорды по диапазонам повторов: Тяга штанги' })).toBeNull();
    expect(container.textContent || '').toContain('Нет данных по диапазонам');
    expect(screen.queryByRole('table', { name: 'Рекорды по диапазонам повторов: Присед' })).toBeNull();
  });

  it('без поля repRangeBests (старые данные) — честное пустое состояние, не падаем', () => {
    const { container } = render(<StrengthHistoryCard history={baseHistory} selectedExerciseId="row" />);
    expect(container.textContent || '').toContain('Нет данных по диапазонам');
    expect(screen.queryByRole('table', { name: 'Рекорды по диапазонам повторов: Тяга штанги' })).toBeNull();
  });
});
