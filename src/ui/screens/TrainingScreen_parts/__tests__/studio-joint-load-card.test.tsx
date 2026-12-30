import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { StudioJointLoadCard } from '../StudioJointLoadCard';
import { localIsoDate, mondayOfIso, shiftIsoDate } from '../../../../core/local-date';

const SYMPTOM_KEY = 'he_joint_symptom_log_v1';
const WORKOUT_KEY = 'he_workout_log_v2';
const SLEEP_KEY = 'he_sleep_diary';
const CHECKIN_KEY = 'he_studio_checkin_v1';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

function lastDays(count: number): string[] {
  const today = localIsoDate();
  return Array.from({ length: count }, (_, i) => shiftIsoDate(today, -(count - 1 - i)));
}

function seedSymptoms(entries: Array<{ date: string; joint: string; pain: number }>): void {
  localStorage.setItem(SYMPTOM_KEY, JSON.stringify(entries));
}

function seedSleep(entries: Array<{ date: string; hours: number }>): void {
  localStorage.setItem(SLEEP_KEY, JSON.stringify(entries));
}

function getTable(name: string | RegExp): HTMLElement {
  return screen.getByRole('table', { name });
}

function rowByText(table: HTMLElement, text: string): HTMLElement {
  const cell = within(table).getByText(text);
  const row = cell.closest('tr');
  if (!row) throw new Error(`Не найдена строка таблицы для «${text}»`);
  return row;
}

describe('StudioJointLoadCard — JSI/нагрузка и корреляции', () => {
  it('пустой localStorage → EmptyState и дисклеймер, без таблиц', () => {
    const { container } = render(<StudioJointLoadCard />);
    expect(screen.getByText('JSI и корреляции')).toBeInTheDocument();
    expect(screen.getByText('Нет данных для корреляций')).toBeInTheDocument();
    expect(
      screen.getByText('Добавьте чек-ины боли и тренировки в дневник — карточка посчитает нагрузку и связи.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Пороги боли 7\/4 — из существующих модулей/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('сид: симптомы + 4 недели тренировок + сон → теплокарта, недели, корреляции, предупреждения', () => {
    const today = localIsoDate();
    const days = lastDays(6);
    const monday = mondayOfIso(today);
    if (!monday) throw new Error('Нет понедельника текущей недели');

    // Плечо: 4,4,4,4,4,7 → danger (7), рост +3, средняя 4.5 ≥ 4.
    const pains = [4, 4, 4, 4, 4, 7];
    seedSymptoms(days.map((date, i) => ({ date, joint: 'shoulder', pain: pains[i] })));
    seedSleep(days.map((date, i) => ({ date, hours: [8, 7.5, 7, 6.5, 6, 5.5][i] })));

    const prevDates = [shiftIsoDate(monday, -21), shiftIsoDate(monday, -14), shiftIsoDate(monday, -7)];
    const workouts = [
      ...prevDates.map((date) => ({
        date,
        exercises: [
          { exerciseName: 'Присед со штангой', sets: [{ weightKg: 100, reps: 5 }] },
          { exerciseName: 'Жим штанги лёжа', sets: [{ weightKg: 50, reps: 10 }] },
        ],
      })),
      {
        date: monday,
        exercises: [
          {
            exerciseName: 'Присед со штангой',
            sets: [
              { weightKg: 100, reps: 5 },
              { weightKg: 100, reps: 5 },
            ],
          },
          {
            exerciseName: 'Жим штанги лёжа',
            sets: [
              { weightKg: 50, reps: 10 },
              { weightKg: 50, reps: 10 },
            ],
          },
        ],
      },
    ];
    localStorage.setItem(WORKOUT_KEY, JSON.stringify(workouts));

    const { container } = render(<StudioJointLoadCard />);

    // Теплокарта.
    const heatTable = getTable('Теплокарта суставов за 7 дней');
    expect(within(heatTable).getAllByRole('row')).toHaveLength(9); // header + 8 суставов
    const shoulderRow = rowByText(heatTable, 'Плечо');
    expect(shoulderRow.textContent).toContain('7/10');
    expect(shoulderRow.textContent).toContain('4,5/10');
    expect(shoulderRow.textContent).toContain('1000');
    expect(shoulderRow.textContent).toContain('пик');
    const kneeRow = rowByText(heatTable, 'Колено');
    expect(kneeRow.textContent).toContain('1000');
    expect(kneeRow.textContent).toContain('2'); // сеты за 7 дней: 2 подхода приседа текущей недели
    const neckRow = rowByText(heatTable, 'Шея');
    expect(neckRow.textContent).toContain('нет');

    // Недельный BarChart и таблица 4 недель.
    expect(screen.getByRole('img', { name: /Недельная нагрузка за 4 недели/ })).toBeInTheDocument();
    const weekTable = getTable('Недельная нагрузка по неделям');
    expect(within(weekTable).getAllByRole('row')).toHaveLength(5); // header + 4 недели
    expect(within(weekTable).getByText('2000')).toBeInTheDocument();
    expect(within(weekTable).getAllByText('1000')).toHaveLength(3);

    // Корреляции: 3 строки, r/n/текст.
    const corrTable = getTable('Корреляции боль ↔ сон ↔ нагрузка');
    expect(within(corrTable).getAllByRole('row')).toHaveLength(4);
    const sleepRow = rowByText(corrTable, 'Боль ↔ сон');
    expect(sleepRow.textContent).toMatch(/-?\d\.\d{2}/);
    expect(sleepRow.textContent).toContain('корреляция ≠ причина');
    expect(rowByText(corrTable, 'Боль ↔ нагрузка').textContent).toContain('n = 6');
    expect(rowByText(corrTable, 'Боль ↔ сессии').textContent).toContain('n = 6');

    // Предупреждения.
    expect(screen.getByText(/Боль Плечо ≥7\/10: тренировку сустава остановить/)).toBeInTheDocument();
    expect(screen.getByText(/Боль Плечо растёт \(\+3 за 7 дн\.\)/)).toBeInTheDocument();
    expect(screen.getByText('Возможный перегруз Плечо: нагрузка +100% к среднему при боли 4.5/10')).toBeInTheDocument();

    expect(container.textContent).toBeTruthy();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('мало данных (n < 5): корреляции показывают «—» и честную причину, danger всё равно виден', () => {
    const days = lastDays(2);
    seedSymptoms([
      { date: days[0], joint: 'shoulder', pain: 5 },
      { date: days[1], joint: 'shoulder', pain: 7 },
    ]);
    seedSleep([
      { date: days[0], hours: 6 },
      { date: days[1], hours: 5 },
    ]);

    render(<StudioJointLoadCard />);
    const corrTable = getTable('Корреляции боль ↔ сон ↔ нагрузка');
    expect(within(corrTable).getAllByText('—')).toHaveLength(3); // r = — во всех трёх строках
    expect(within(corrTable).getAllByText('мало данных (n=2, нужно ≥5)')).toHaveLength(3);
    expect(screen.getByText(/Боль Плечо ≥7\/10/)).toBeInTheDocument();
  });

  it('проп joint отмечает текущий сустав в теплокарте (подпись + aria-current + data-active)', () => {
    seedSymptoms([{ date: localIsoDate(), joint: 'shoulder', pain: 3 }]);
    const { rerender } = render(<StudioJointLoadCard joint="shoulder" />);
    const heatTable = getTable('Теплокарта суставов за 7 дней');
    const shoulderRow = rowByText(heatTable, 'Плечо');
    expect(within(shoulderRow).getByText('текущий')).toBeInTheDocument();
    expect(shoulderRow.querySelector('[aria-current="true"]')).not.toBeNull();
    expect(shoulderRow.getAttribute('data-active')).toBe('true');
    expect(within(heatTable).getAllByText('текущий')).toHaveLength(1);

    rerender(<StudioJointLoadCard joint="knee" />);
    const kneeRow = rowByText(heatTable, 'Колено');
    expect(within(kneeRow).getByText('текущий')).toBeInTheDocument();
    expect(within(heatTable).getAllByText('текущий')).toHaveLength(1);
    expect(within(rowByText(heatTable, 'Плечо')).queryByText('текущий')).toBeNull();
  });

  it('фолбэк сна на he_studio_checkin_v1 (массив и одиночный объект)', () => {
    const days = lastDays(6);
    seedSymptoms(days.map((date, i) => ({ date, joint: 'shoulder', pain: i + 1 })));

    // Настоящий формат приложения — одиночный объект {date, rec, input}.
    localStorage.setItem(CHECKIN_KEY, JSON.stringify({ date: days[5], rec: {}, input: { sleepHours: 7 } }));
    const single = render(<StudioJointLoadCard />);
    const corrTableSingle = getTable('Корреляции боль ↔ сон ↔ нагрузка');
    // Сон только за один день → пара одна → мало данных.
    expect(within(corrTableSingle).getByText('мало данных (n=1, нужно ≥5)')).toBeInTheDocument();
    single.unmount();
    cleanup();

    // Массив чек-инов (как описано в контракте) — 6 дней сна.
    const checkins = days.map((date, i) => ({
      date,
      rec: {},
      input: { sleepHours: 8 - i },
    }));
    localStorage.setItem(CHECKIN_KEY, JSON.stringify(checkins));
    render(<StudioJointLoadCard />);
    const corrTable = getTable('Корреляции боль ↔ сон ↔ нагрузка');
    const sleepRow = rowByText(corrTable, 'Боль ↔ сон');
    expect(sleepRow.textContent).toContain('r = -1.00');
    expect(sleepRow.textContent).toContain('n = 6');
    expect(sleepRow.textContent).toContain('заметная');
  });

  it('битое хранилище не роняет карточку → EmptyState', () => {
    localStorage.setItem(SYMPTOM_KEY, '{bad json');
    localStorage.setItem(WORKOUT_KEY, '{bad json');
    localStorage.setItem(SLEEP_KEY, 'not json');
    localStorage.setItem(CHECKIN_KEY, '{bad json');
    const { container } = render(<StudioJointLoadCard />);
    expect(screen.getByText('Нет данных для корреляций')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('перечитывает данные по событию he-intel-updated (после сохранения симптома)', async () => {
    render(<StudioJointLoadCard />);
    expect(screen.getByText('Нет данных для корреляций')).toBeInTheDocument();

    seedSymptoms([{ date: localIsoDate(), joint: 'knee', pain: 4 }]);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-intel-updated'));
    });

    await waitFor(() => {
      expect(screen.queryByText('Нет данных для корреляций')).toBeNull();
    });
    const heatTable = getTable('Теплокарта суставов за 7 дней');
    expect(rowByText(heatTable, 'Колено').textContent).toContain('4/10');
  });
});
