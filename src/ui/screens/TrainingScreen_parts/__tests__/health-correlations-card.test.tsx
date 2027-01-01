/**
 * health-correlations-card.test.tsx — W2 «Корреляции» студии «Здоровье» (HS-3).
 * Проверяет: дисклеймер и «это не диагноз и не прогноз», EmptyState без данных,
 * таблицу пар (r/n/лаг/связь), scatter-мини-график выбранной строки (чистый SVG
 * с role="img" и aria-label), переключение окна 14/30/90, честное «недостаточно
 * данных (n=X из 6)», чтение he_wearable_daily + he_health_diary, события
 * he-wearable-updated и storage, className на корне .health-corr.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StudioHealthCorrelationsCard } from '../StudioHealthCorrelationsCard';
import { CORRELATION_DISCLAIMER, CORRELATION_MIN_N } from '../../../../engines/studios/health-correlations.engine';
import { WEARABLE_UPDATED_EVENT } from '../../../../core/health-telemetry-bridge';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

const HISTORY_KEY = 'he_wearable_history_v1';
const DAILY_KEY = 'he_wearable_daily';
const HEALTH_DIARY_KEY = 'he_health_diary';
const WEIGHT_KEY = 'he_weight_log';
const FOOD_KEY = 'he_food_log';

function daysEndingToday(count: number): string[] {
  const today = localIsoDate();
  return Array.from({ length: count }, (_, i) => shiftIsoDate(today, -(count - 1 - i)));
}

function seedWearableHistory(
  records: Array<{
    date: string;
    morningHRV?: number;
    restingHR?: number;
    sleepHours?: number;
    steps?: number;
  }>,
): void {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(records));
}

function seedHealthPain(entries: Array<{ date: string; totalScore: number }>): void {
  localStorage.setItem(
    HEALTH_DIARY_KEY,
    JSON.stringify(
      entries.map((entry) => ({
        id: `h-${entry.date}`,
        date: entry.date,
        pain: { zones: {}, totalScore: entry.totalScore },
        symptoms: [],
        neuro: null,
        acne: null,
        hemato: null,
        createdAt: `${entry.date}T10:00:00.000Z`,
        updatedAt: `${entry.date}T10:00:00.000Z`,
      })),
    ),
  );
}

function pairRow(table: HTMLElement, label: string): HTMLElement {
  const rows = Array.from(table.querySelectorAll('tbody tr'));
  const row = rows.find((tr) => tr.querySelector('.health-corr-pair-name')?.textContent === label);
  if (!row) throw new Error(`Не найдена строка пары «${label}»`);
  return row as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('StudioHealthCorrelationsCard — пусто и дисклеймер', () => {
  it('без данных: дисклеймер, «не диагноз», EmptyState, вкладки 14/30/90, без таблицы и графика', () => {
    const { container } = render(<StudioHealthCorrelationsCard className="my-corr" />);
    expect(container.querySelector('.health-corr.my-corr')).toBeTruthy();

    expect(screen.getByRole('heading', { name: 'Корреляции' })).toBeInTheDocument();

    // Дисклеймер «корреляция ≠ причина» дословно и предупреждающий тон.
    expect(screen.getByText(CORRELATION_DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(CORRELATION_DISCLAIMER);
    expect(screen.getByText(/Это не диагноз и не прогноз/)).toBeInTheDocument();

    // Окно 14/30/90, по умолчанию 30 дней.
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['14 дней', '30 дней', '90 дней']);
    expect(screen.getByRole('tab', { name: '30 дней' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '14 дней' })).toHaveAttribute('aria-selected', 'false');

    // Пустое состояние.
    expect(screen.getByText('Нет данных для корреляций')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('StudioHealthCorrelationsCard — данные, таблица и scatter', () => {
  it('6 дней сна и HRV (r=1): строка в таблице, scatter с точками и aria-label, клик меняет пару', () => {
    const days = daysEndingToday(6);
    const sleep = [5, 6, 7, 8, 9, 10];
    seedWearableHistory(days.map((date, i) => ({ date, sleepHours: sleep[i], morningHRV: sleep[i] * 10 })));
    seedHealthPain(days.map((date, i) => ({ date, totalScore: i + 1 })));
    localStorage.setItem(WEIGHT_KEY, JSON.stringify(days.map((date, i) => ({ date, weight: 80 + i }))));
    localStorage.setItem(FOOD_KEY, JSON.stringify(days.map((date, i) => ({ date, kcal: 2000 + i * 100 }))));

    const { container } = render(<StudioHealthCorrelationsCard />);

    const table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    // header + 8 пар
    expect(within(table).getAllByRole('row')).toHaveLength(9);

    const sleepHrv = pairRow(table, 'Сон ↔ HRV');
    expect(within(sleepHrv).getByText('1.00')).toBeInTheDocument();
    expect(within(sleepHrv).getByText('6')).toBeInTheDocument();
    expect(within(sleepHrv).getByText('0 дн')).toBeInTheDocument();
    expect(within(sleepHrv).getByText('сильная, положительная')).toBeInTheDocument();
    expect(sleepHrv.getAttribute('data-active')).toBe('true');

    // Первая достаточная пара выбрана автоматически → scatter уже нарисован.
    const svg = screen.getByRole('img', {
      name: 'Диаграмма рассеяния: Сон ↔ HRV, r=1.00, n=6, лаг 0 дн',
    });
    expect(svg).toBeInTheDocument();
    expect(svg.getAttribute('data-pair')).toBe('sleep_hrv');
    expect(svg.getAttribute('data-points')).toBe('6');
    expect(svg.querySelectorAll('.health-corr-dot')).toHaveLength(6);
    expect(screen.getByText('r=1.00, n=6, лаг 0 дн')).toBeInTheDocument();

    // Переключение строки (клик + клавиатура) обновляет диаграмму.
    const weightKcal = pairRow(table, 'Вес ↔ Калории');
    expect(within(weightKcal).getByText('1.00')).toBeInTheDocument();
    fireEvent.click(weightKcal);
    const weightSvg = screen.getByRole('img', {
      name: 'Диаграмма рассеяния: Вес ↔ Калории, r=1.00, n=6, лаг 0 дн',
    });
    expect(weightSvg.getAttribute('data-pair')).toBe('weight_kcal');
    expect(weightSvg.querySelectorAll('.health-corr-dot')).toHaveLength(6);
    expect(weightKcal.getAttribute('data-active')).toBe('true');

    // Клавиатура: Enter на строке выбирает её (LedgerTable onRowClick).
    const sleepPain = pairRow(table, 'Сон ↔ Боль');
    fireEvent.keyDown(sleepPain, { key: 'Enter' });
    const painSvg = screen.getByRole('img', {
      name: 'Диаграмма рассеяния: Сон ↔ Боль, r=1.00, n=6, лаг 0 дн',
    });
    expect(painSvg.getAttribute('data-pair')).toBe('sleep_pain');

    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('окно 14/30/90 пересчитывает число пар (n) по дням', () => {
    const days = daysEndingToday(20);
    const cycle = [5, 8, 6, 9, 7, 10, 6, 9, 7, 8];
    seedWearableHistory(
      days.map((date, i) => {
        const value = cycle[i % cycle.length];
        return { date, sleepHours: value, morningHRV: value * 10 };
      }),
    );
    render(<StudioHealthCorrelationsCard />);

    // По умолчанию окно 30 дней → все 20 дней.
    let table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('20')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '14 дней' }));
    expect(screen.getByRole('tab', { name: '14 дней' })).toHaveAttribute('aria-selected', 'true');
    table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('14')).toBeInTheDocument();
    expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('1.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '90 дней' }));
    table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('20')).toBeInTheDocument();
  });
});

describe('StudioHealthCorrelationsCard — честные «недостаточно данных» и daily', () => {
  it('3 дня сна и HRV: r «—», лаг «—», тег «мало данных», note и нет SVG', () => {
    const days = daysEndingToday(3);
    seedWearableHistory(days.map((date, i) => ({ date, sleepHours: 6 + i, morningHRV: 50 + i * 5 })));
    render(<StudioHealthCorrelationsCard />);

    const table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    const row = pairRow(table, 'Сон ↔ HRV');
    // r и лаг — прочерки, n=3, тег «мало данных»
    expect(within(row).getAllByText('—')).toHaveLength(2);
    expect(within(row).getByText('3')).toBeInTheDocument();
    expect(within(row).getByText('мало данных')).toBeInTheDocument();
    // note о нехватке данных виден в строке и в блоке выбранной пары
    expect(screen.getAllByText('недостаточно данных (n=3 из 6)').length).toBeGreaterThanOrEqual(2);

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText(`r=—, n=3, лаг 0 дн`)).toBeInTheDocument();
  });

  it('один день из he_wearable_daily + боль из he_health_diary → n=1, недостаточно данных', () => {
    const today = localIsoDate();
    localStorage.setItem(
      DAILY_KEY,
      JSON.stringify({ date: today, morningHRV: 65, restingHR: 58, sleepHours: 7.5, steps: 8200 }),
    );
    seedHealthPain([{ date: today, totalScore: 4 }]);
    render(<StudioHealthCorrelationsCard />);

    const table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    const stepsPain = pairRow(table, 'Шаги ↔ Боль');
    expect(within(stepsPain).getByText('1')).toBeInTheDocument();
    expect(within(stepsPain).getByText('мало данных')).toBeInTheDocument();
    expect(within(stepsPain).getByText('недостаточно данных (n=1 из 6)')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(CORRELATION_MIN_N).toBe(6);
  });
});

describe('StudioHealthCorrelationsCard — события обновления', () => {
  it('he-wearable-updated и storage перечитывают данные и обновляют n', async () => {
    const days = daysEndingToday(6);
    const sleep = [5, 8, 6, 9, 7, 10];
    seedWearableHistory(days.map((date, i) => ({ date, sleepHours: sleep[i], morningHRV: sleep[i] * 10 })));
    render(<StudioHealthCorrelationsCard />);

    let table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
    expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('6')).toBeInTheDocument();

    // Добавили 7-й день (вчера-6) и сообщили событием носимого.
    const extraDay = shiftIsoDate(localIsoDate(), -6);
    const nextSleep = [...sleep, 8];
    const nextDays = [extraDay, ...days];
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(nextDays.map((date, i) => ({ date, sleepHours: nextSleep[i], morningHRV: nextSleep[i] * 10 }))),
    );
    fireEvent(window, new Event(WEARABLE_UPDATED_EVENT));
    await waitFor(() => {
      table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
      expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('7')).toBeInTheDocument();
    });

    // Ещё один день через storage-событие (ключ истории).
    const extraDay2 = shiftIsoDate(localIsoDate(), -7);
    const nextDays2 = [extraDay2, ...nextDays];
    const nextSleep2 = [7, ...nextSleep];
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(nextDays2.map((date, i) => ({ date, sleepHours: nextSleep2[i], morningHRV: nextSleep2[i] * 10 }))),
    );
    fireEvent(window, new StorageEvent('storage', { key: HISTORY_KEY }));
    await waitFor(() => {
      table = screen.getByRole('table', { name: /Корреляции пар метрик/ });
      expect(within(pairRow(table, 'Сон ↔ HRV')).getByText('8')).toBeInTheDocument();
    });

    // storage по чужому ключу не должен ломать карточку.
    fireEvent(window, new StorageEvent('storage', { key: 'some-unrelated-key' }));
    expect(screen.getByRole('table', { name: /Корреляции пар метрик/ })).toBeInTheDocument();
  });
});
