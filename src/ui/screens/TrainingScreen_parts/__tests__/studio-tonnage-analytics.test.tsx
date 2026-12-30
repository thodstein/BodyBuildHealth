import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { StudioTonnageAnalyticsCard } from '../StudioTonnageAnalyticsCard';
import { VolumeHub } from '../VolumeHub';

const LOG_KEY = 'he_workout_log_v2';
const TODAY = '2026-12-30';

/** 2 недели, 2 упражнения с весом + подход без веса (unknown для зон/INOL). */
const DIARY = [
  {
    sessionId: 's-1',
    date: '2026-12-01',
    exercises: [
      {
        exerciseId: 'bench_bar',
        exerciseName: 'Жим лёжа',
        sets: [
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
        ],
      },
    ],
  },
  {
    sessionId: 's-2',
    date: '2026-12-15',
    exercises: [
      {
        exerciseId: 'squat',
        exerciseName: 'Присед',
        sets: [
          { weightKg: 140, reps: 5 },
          { weightKg: 140, reps: 5 },
        ],
      },
      {
        exerciseName: 'Подтягивания',
        sets: [{ reps: 8 }],
      },
    ],
  },
];

function norm(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function metricCell(label: string): HTMLElement {
  const metric = screen.getByText(label).closest('.tstudio-metric') as HTMLElement | null;
  expect(metric, `metric ${label}`).not.toBeNull();
  return metric as HTMLElement;
}

function rowByText(table: HTMLElement, text: string | RegExp): HTMLElement {
  const row = within(table).getByText(text).closest('tr');
  expect(row, `row ${String(text)}`).not.toBeNull();
  return row as HTMLElement;
}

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

describe('StudioTonnageAnalyticsCard — пустое состояние', () => {
  it('пустой localStorage → EmptyState «Нет данных дневника — добавьте тренировки», без таблиц', () => {
    const { container } = render(<StudioTonnageAnalyticsCard today={TODAY} />);
    expect(screen.getByText('Тоннаж-аналитика v2')).toBeTruthy();
    expect(screen.getByText('Нет данных дневника — добавьте тренировки')).toBeTruthy();
    expect(screen.queryAllByRole('table')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('битый JSON и не-массив в he_workout_log_v2 → пустое состояние, не падает', () => {
    localStorage.setItem(LOG_KEY, '{oops');
    const first = render(<StudioTonnageAnalyticsCard today={TODAY} />);
    expect(screen.getByText('Нет данных дневника — добавьте тренировки')).toBeTruthy();
    expect(first.container.textContent).not.toMatch(/NaN|undefined|Infinity/);
    cleanup();

    localStorage.setItem(LOG_KEY, '{"not":"array"}');
    render(<StudioTonnageAnalyticsCard today={TODAY} />);
    expect(screen.getByText('Нет данных дневника — добавьте тренировки')).toBeTruthy();
    cleanup();

    localStorage.setItem(LOG_KEY, JSON.stringify([null, 42, { date: 'bad' }, { date: '2026-12-01', exercises: 'x' }]));
    render(<StudioTonnageAnalyticsCard today={TODAY} />);
    expect(screen.getByText('Нет данных дневника — добавьте тренировки')).toBeTruthy();
  });
});

describe('StudioTonnageAnalyticsCard — аналитика по дневнику', () => {
  beforeEach(() => {
    localStorage.setItem(LOG_KEY, JSON.stringify(DIARY));
  });

  it('метрики за всё время: тоннаж, КПШ, подходы, сессии, период, УОИ, INOL', () => {
    const { container } = render(<StudioTonnageAnalyticsCard today={TODAY} />);

    expect(norm(metricCell('Тоннаж всего'))).toContain('2 900');
    expect(norm(metricCell('Тоннаж всего'))).toContain('кг');
    expect(norm(metricCell('КПШ (подъёмов)'))).toContain('33');
    expect(norm(metricCell('Подходов'))).toContain('6');
    expect(norm(metricCell('Сессий'))).toContain('2');
    expect(norm(metricCell('Период'))).toContain('01.12.2026 — 15.12.2026');
    expect(norm(metricCell('Период'))).toContain('средний вес 87,9 кг');
    expect(norm(metricCell('УОИ (ср. %1ПМ)'))).toContain('85,8%');
    expect(norm(metricCell('INOL всего'))).toContain('1,76');
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('недельный BarChart (role=img) + таблица недель: тоннаж, КПШ, INOL и вердикт', () => {
    render(<StudioTonnageAnalyticsCard today={TODAY} />);

    const chart = screen.getByRole('img', { name: /Недельный тоннаж, последние 12 нед\./ });
    const chartLabel = (chart.getAttribute('aria-label') || '').replace(/\s+/g, ' ');
    expect(chartLabel).toMatch(/30\.11: 1 500 кг/);
    expect(chartLabel).toMatch(/14\.12: 1 400 кг/);
    expect(norm(document.querySelector('[data-ta="weekly-caption"]'))).toContain('сумма 2 900 кг');

    const table = screen.getByRole('table', { name: 'Недели: тоннаж, КПШ, INOL, вердикт' });
    // последние 8 недель (новые сверху): 4 строки с данными/нулями в окне + проверка порядка
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(1 + 8);
    expect(norm(rows[0])).toContain('Неделя (Пн)');
    // самая свежая неделя — 28.12.2026 (нули, без вердикта)
    expect(norm(rows[1])).toContain('28.12.2026');
    expect(norm(rows[1])).not.toContain('недобор');

    const week1 = rowByText(table, '30.11.2026');
    expect(norm(week1)).toContain('1 500');
    expect(norm(week1)).toContain('15');
    expect(norm(week1)).toContain('1,05');
    expect(norm(week1)).toContain('недобор');

    const week2 = rowByText(table, '14.12.2026');
    expect(norm(week2)).toContain('1 400');
    expect(norm(week2)).toContain('18');
    expect(norm(week2)).toContain('недобор');

    const emptyWeek = rowByText(table, '21.12.2026');
    expect(norm(emptyWeek)).toContain('0');
    expect(norm(emptyWeek)).not.toContain('недобор');
  });

  it('неделя только с весом тела (без e1RM): INOL «—», тег «нет e1RM», без «недобор» и «0,00»', () => {
    const withBodyweightWeek = [
      ...DIARY,
      {
        sessionId: 's-3',
        date: '2026-12-22',
        exercises: [{ exerciseName: 'Подтягивания', sets: [{ reps: 10 }, { weightKg: 0, reps: 8 }] }],
      },
    ];
    localStorage.setItem(LOG_KEY, JSON.stringify(withBodyweightWeek));
    render(<StudioTonnageAnalyticsCard today={TODAY} />);

    const table = screen.getByRole('table', { name: 'Недели: тоннаж, КПШ, INOL, вердикт' });
    const bwWeek = rowByText(table, '21.12.2026');
    expect(norm(bwWeek)).toContain('18');
    expect(norm(bwWeek)).toContain('—');
    expect(norm(bwWeek)).toContain('нет e1RM');
    expect(norm(bwWeek)).not.toContain('недобор');
    expect(norm(bwWeek)).not.toContain('0,00');

    // Неделя с e1RM показывает прежний INOL и вердикт.
    const weightedWeek = rowByText(table, '30.11.2026');
    expect(norm(weightedWeek)).toContain('1,05');
    expect(norm(weightedWeek)).toContain('недобор');
  });

  it('месяцы: компактная таблица с декабрём и нулевыми месяцами окна', () => {
    render(<StudioTonnageAnalyticsCard today={TODAY} />);
    const table = screen.getByRole('table', { name: 'Месяцы: тоннаж, КПШ, подходы' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(1 + 6);
    const dec = rowByText(table, 'дек 2026');
    expect(norm(dec)).toContain('2 900');
    expect(norm(dec)).toContain('33');
    expect(norm(dec)).toContain('6');
    expect(norm(rowByText(table, 'ноя 2026'))).toContain('0');
  });

  it('зоны Прилепина: сеты/повторы/доля + честный unknownSets без e1RM', () => {
    render(<StudioTonnageAnalyticsCard today={TODAY} />);
    const table = screen.getByRole('table', { name: 'Зоны Прилепина: повторы, подходы, доля' });
    const strength = rowByText(table, /Сила · нейроадаптация/);
    expect(norm(strength)).toContain('25');
    expect(norm(strength)).toContain('5');
    expect(norm(strength)).toContain('83,3%');
    const tech = rowByText(table, /Техника · ОФП/);
    expect(norm(tech)).toContain('0%');
    expect(screen.getByText(/Без e1RM: 1 подх\. — вне зон Прилепина/)).toBeTruthy();
  });

  it('распределение по упражнениям: сортировка, доли, 1ПМ оценка; topN сворачивает в «Другое»', () => {
    const { container } = render(<StudioTonnageAnalyticsCard today={TODAY} />);
    const table = screen.getByRole('table', { name: 'Упражнения: тоннаж, КПШ, подходы, доля, 1ПМ' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(1 + 3);
    expect(norm(rows[1])).toContain('Жим лёжа');
    expect(norm(rows[1])).toContain('1 500');
    expect(norm(rows[1])).toContain('15');
    expect(norm(rows[1])).toContain('3');
    expect(norm(rows[1])).toContain('51,7%');
    expect(norm(rows[1])).toContain('116,6');

    expect(norm(rows[2])).toContain('Присед');
    expect(norm(rows[2])).toContain('1 400');
    expect(norm(rows[2])).toContain('48,3%');
    expect(norm(rows[2])).toContain('163,2');

    expect(norm(rows[3])).toContain('Подтягивания');
    expect(norm(rows[3])).toContain('0%');
    expect(norm(rows[3])).toContain('—');
    expect(norm(table)).not.toContain('Другое');

    const note = screen.getByText(/e1RM\/интенсивность\/INOL\/зоны — расчёт по дневнику/);
    expect(norm(note)).toContain(
      'e1RM/интенсивность/INOL/зоны — расчёт по дневнику; КПШ = число подъёмов; ориентир, не норматив. Подробные калькуляторы — на вкладке «Тоннаж».',
    );
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);

    cleanup();
    render(<StudioTonnageAnalyticsCard today={TODAY} topN={1} />);
    const top1 = screen.getByRole('table', { name: 'Упражнения: тоннаж, КПШ, подходы, доля, 1ПМ' });
    const top1Rows = within(top1).getAllByRole('row');
    expect(top1Rows).toHaveLength(1 + 2);
    expect(norm(top1Rows[2])).toContain('Другое (2 упр.)');
    expect(norm(top1Rows[2])).toContain('1 400');
    expect(norm(top1Rows[2])).toContain('48,3%');
  });

  it('перечитывает дневник по storage и he-diary-updated без перемонтирования', () => {
    render(<StudioTonnageAnalyticsCard today={TODAY} />);
    expect(norm(metricCell('Тоннаж всего'))).toContain('2 900');

    const more = [
      ...DIARY,
      {
        date: '2026-12-22',
        exercises: [{ exerciseName: 'Становая тяга', sets: [{ weightKg: 150, reps: 3 }] }],
      },
    ];
    localStorage.setItem(LOG_KEY, JSON.stringify(more));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: LOG_KEY }));
    });
    expect(norm(metricCell('Тоннаж всего'))).toContain('3 350');
    expect(norm(metricCell('Сессий'))).toContain('3');

    localStorage.removeItem(LOG_KEY);
    act(() => {
      window.dispatchEvent(new Event('he-diary-updated'));
    });
    expect(screen.getByText('Нет данных дневника — добавьте тренировки')).toBeTruthy();
  });
});

describe('VolumeHub — карточка «Тоннаж-аналитика v2» в студии', () => {
  it('видна в режимах volume и tonnage, скрыта в plates', () => {
    localStorage.setItem(LOG_KEY, JSON.stringify(DIARY));
    const volume = render(<VolumeHub initialMode="volume" />);
    expect(screen.getByText('Тоннаж-аналитика v2')).toBeTruthy();
    expect(screen.queryByText('Нет данных дневника — добавьте тренировки')).toBeNull();
    volume.unmount();
    cleanup();

    render(<VolumeHub initialMode="tonnage" />);
    expect(screen.getByText('Тоннаж-аналитика v2')).toBeTruthy();
    expect(screen.getAllByRole('table', { name: 'Упражнения: тоннаж, КПШ, подходы, доля, 1ПМ' })).toHaveLength(1);
    cleanup();

    render(<VolumeHub initialMode="plates" />);
    expect(screen.queryByText('Тоннаж-аналитика v2')).toBeNull();
  });
});
