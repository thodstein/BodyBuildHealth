/**
 * health-diary-bugs.test.tsx — регрессии дневника здоровья:
 * 1) 3D-карта получает зоны последней записи (mapZones не читает пустой rows[0]);
 * 2) таблица показывает русские подписи триггеров, а не raw id;
 * 3) сохранение пустой карты не затирает реальную боль без правки карты;
 * 4) модалка: подсказки симптомов — 44px чипы-листбокс без datalist, есть UI «Что облегчает».
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

vi.mock('../diaries/HealthDiary/PainZone3D', () => ({
  PainZone3D: ({ zones }: { zones: Record<string, number> }) => <div data-testid="pz3d">{JSON.stringify(zones)}</div>,
}));

import { HealthDiary } from '../diaries/HealthDiary/HealthDiary';
import { AddHealthModal } from '../health-diary-modal';
import { defaultGoals, todayIso } from '../diary-helpers';
import { resetUnifiedHealthDiary } from '../../../../engines/health-diary.engine';

const noop = () => {};

const seedEntry = (date: string, over: Record<string, unknown> = {}) => ({
  id: `id_${date}`,
  date,
  pain: null,
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  createdAt: '',
  updatedAt: '',
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetUnifiedHealthDiary();
});
afterEach(() => cleanup());

describe('HealthDiary — карта зон, триггеры, защита от затирания', () => {
  it('карта зон подхватывает боль последней записи', async () => {
    const today = todayIso();
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        seedEntry(today, {
          pain: { zones: { shoulders: 9 }, totalScore: 9 },
          symptoms: [],
          neuro: null,
          acne: null,
          hemato: null,
        }),
      ]),
    );
    const { container } = render(
      <HealthDiary open onClose={noop} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />,
    );
    fireEvent.click(screen.getByText(/Карта зон боли/));
    await waitFor(() => {
      expect(container.textContent).toContain('Σ 9/90');
    });
  });

  it('таблица показывает подписи триггеров вместо id', () => {
    const today = todayIso();
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        seedEntry(today, {
          pain: { zones: { shoulders: 2 }, totalScore: 2, triggers: ['stress', 'load'] },
        }),
      ]),
    );
    render(<HealthDiary open onClose={noop} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);
    expect(screen.getAllByText('Стресс, Физ. нагрузка').length).toBeGreaterThan(0);
    expect(screen.queryByText('stress, load')).toBeNull();
  });

  it('сохранение неотредактированной пустой карты не затирает боль за сегодня', async () => {
    const today = todayIso();
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        // Будущая запись без боли становится rows[0] → карта стартует пустой.
        seedEntry('2099-01-01', { notes: 'future' }),
        seedEntry(today, { pain: { zones: { shoulders: 9 }, totalScore: 9 } }),
      ]),
    );
    render(<HealthDiary open onClose={noop} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);
    fireEvent.click(screen.getByText(/Карта зон боли/));
    fireEvent.click(screen.getByText(/Сохранить в запись за сегодня/));
    await waitFor(() => {
      const rows = JSON.parse(localStorage.getItem('he_health_diary') || '[]');
      const todayRow = rows.find((r: any) => r.date === today);
      expect(todayRow.pain.totalScore).toBe(9);
    });
  });
});

describe('AddHealthModal — подсказки симптомов и «Что облегчает»', () => {
  it('подсказки — 44px чипы-листбокс с фильтром по вводу, без нативного datalist', () => {
    render(<AddHealthModal open onClose={noop} onSave={noop} />);
    // «Что облегчает» живёт на вкладке боли.
    expect(screen.getByRole('button', { name: /Отдых/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Симптомы/ }));
    const input = screen.getByPlaceholderText('Симптом…') as HTMLInputElement;
    expect(input.getAttribute('list')).toBeNull();
    expect(document.querySelector('datalist')).toBeNull();

    const list = screen.getByRole('listbox', { name: 'Подсказки симптомов' });
    expect(list).toBeTruthy();
    const headache = screen.getByRole('option', { name: 'Головная боль' });
    expect(headache.style.minHeight).toBe('44px');
    fireEvent.click(headache);
    expect(input.value).toBe('Головная боль');
    expect(headache.getAttribute('aria-selected')).toBe('true');

    fireEvent.change(input, { target: { value: 'тош' } });
    expect(screen.getByRole('option', { name: 'Тошнота' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Головная боль' })).toBeNull();
  });
});
