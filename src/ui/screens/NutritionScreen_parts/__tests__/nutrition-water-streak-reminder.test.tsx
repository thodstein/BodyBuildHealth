/**
 * nutrition-water-streak-reminder.test.tsx — карточка воды в «Обзоре»:
 * бейдж серии дней и настройка водяного напоминания (вкл/выкл, интервал, окно).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import type { UserProfile } from '../../../../core/types';
import { NutritionOverview } from '../NutritionOverview';

function makeProfile(): UserProfile {
  return {
    settings: {
      personal: { weight: 80, height: 180, age: 30, sex: 'male' },
      training: { primaryGoal: 'maintenance', daysPerWeek: 3, minutesPerSession: 60 },
      nutrition: {},
      system: { notificationsEnabled: true },
    },
  } as unknown as UserProfile;
}

function renderOverview() {
  return render(
    <NutritionOverview
      profile={makeProfile()}
      avgDailyKcal={2300}
      avgDailyProtein={160}
      avgDailyFat={70}
      avgDailyCarbs={250}
      todayKcal={1200}
      todayProtein={90}
      todayFat={40}
      todayCarbs={120}
    />,
  );
}

function readWaterPrefs(): {
  enabled: boolean;
  everyHours: number;
  windowStart: string;
  windowEnd: string;
} {
  const parsed = JSON.parse(localStorage.getItem('he_reminders_v1') || '{}') as {
    water?: { enabled?: boolean; everyHours?: number; windowStart?: string; windowEnd?: string };
  };
  return {
    enabled: parsed.water?.enabled === true,
    everyHours: Number(parsed.water?.everyHours),
    windowStart: String(parsed.water?.windowStart),
    windowEnd: String(parsed.water?.windowEnd),
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('NutritionOverview — водяная серия и напоминание', () => {
  it('бейдж «Серия: N дн.»: сегодняшний день не рвёт серию, а достижение цели продлевает', () => {
    const today = localIsoDate();
    const yesterday = shiftIsoDate(today, -1);
    const dayBefore = shiftIsoDate(today, -2);
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: dayBefore, amountMl: 9000 },
        { date: yesterday, amountMl: 9000 },
        { date: today, amountMl: 200 },
      ]),
    );

    renderOverview();
    expect(screen.getByText('Серия: 2 дн.')).toBeTruthy();

    // Цель сегодня достигнута — серия включает сегодняшний день.
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: dayBefore, amountMl: 9000 },
        { date: yesterday, amountMl: 9000 },
        { date: today, amountMl: 9000 },
      ]),
    );
    act(() => {
      window.dispatchEvent(new Event('he-water-updated'));
    });
    expect(screen.getByText('Серия: 3 дн.')).toBeTruthy();
  });

  it('пустой дневник воды → «Серия: 0 дн.»', () => {
    renderOverview();
    expect(screen.getByText('Серия: 0 дн.')).toBeTruthy();
  });

  it('настройка напоминания: вкл/выкл, интервал 1..6, окно, сохранение в he_reminders_v1', () => {
    renderOverview();
    const toggle = screen.getByRole('switch', { name: 'Напоминание пить воду' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.style.minHeight).toBe('44px');
    expect(screen.queryByText(/Следующее напоминание:/)).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(readWaterPrefs()).toEqual({
      enabled: true,
      everyHours: 2,
      windowStart: '09:00',
      windowEnd: '21:00',
    });
    expect(screen.getByText(/Следующее напоминание:/)).toBeTruthy();

    const plus = screen.getByRole('button', { name: 'Больше часов между напоминаниями о воде' });
    const minus = screen.getByRole('button', { name: 'Меньше часов между напоминаниями о воде' });
    fireEvent.click(plus);
    expect(readWaterPrefs().everyHours).toBe(3);
    expect(screen.getByText('3 ч')).toBeTruthy();
    fireEvent.click(plus);
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(readWaterPrefs().everyHours).toBe(6);
    expect((plus as HTMLButtonElement).disabled).toBe(true);
    for (let i = 0; i < 5; i++) fireEvent.click(minus);
    expect(readWaterPrefs().everyHours).toBe(1);
    expect((minus as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Начало окна напоминаний позже' }));
    fireEvent.click(screen.getByRole('button', { name: 'Конец окна напоминаний раньше' }));
    expect(readWaterPrefs()).toEqual({
      enabled: true,
      everyHours: 1,
      windowStart: '10:00',
      windowEnd: '20:00',
    });
    expect(screen.getByText(/Каждые 1 ч · окно 10:00–20:00/)).toBeTruthy();

    fireEvent.click(toggle);
    expect(readWaterPrefs().enabled).toBe(false);
    expect(screen.queryByText(/Следующее напоминание:/)).toBeNull();
  });

  it('ошибка сохранения не показывает ложный успех и прежние префы не теряются', () => {
    renderOverview();
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_reminders_v1') throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(screen.getByRole('switch', { name: 'Напоминание пить воду' }));
      expect(screen.getByText(/Не удалось сохранить настройку напоминания/)).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Напоминание пить воду' }).getAttribute('aria-checked')).toBe('false');
    } finally {
      spy.mockRestore();
    }
  });
});
