/**
 * dashboard-v2-states.test.tsx — состояния ошибки и частичной недоступности
 * источников на экране «Сегодня» (волна 18 / UI-W2a). Модель подменяется
 * управляемой: полный сбой → role="alert" + «Повторить»; degraded → честный
 * баннер со списком источников, секции продолжают работать.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const mockState = vi.hoisted(() => ({ mode: 'throw' as 'throw' | 'degraded' }));

function makeData() {
  return {
    date: '2026-12-31',
    degraded: ['training', 'water'] as const,
    checkin: {
      hasData: false,
      savedToday: false,
      sleepHours: null,
      weightKg: null,
      steps: null,
      energy: null,
      stress: null,
      soreness: null,
    },
    training: {
      sessionsToday: 0,
      active: false,
      activeSetsDone: null,
      activeSetsPlanned: null,
      activeFocus: null,
      lastSessionDate: null,
    },
    nutrition: {
      hasIntake: false,
      kcal: null,
      proteinG: null,
      fatG: null,
      carbsG: null,
      mealsCount: 0,
      kcalTarget: null,
      proteinTargetG: null,
      waterMl: 0,
      waterTargetMl: 2800,
    },
    health: {
      activeSymptoms: 0,
      stable: 0,
      improving: 0,
      worsening: 0,
      resolved: 0,
      todayScore: null,
      adherence7d: null,
      prescriptions: 0,
      drugCount: 0,
      drugHigh: 0,
      warnings: [],
      hub: {
        labs: { value: 'Пока нет записей', hint: '', empty: true },
        risks: { value: 'Оценка не рассчитана', hint: '', empty: true },
        pharma: { value: 'Курс не заведён', hint: '', empty: true },
        support: { value: 'Стек не собран', hint: '', empty: true },
        labsBadge: '',
        supportBadge: '',
      },
    },
  };
}

vi.mock('../dashboard-today-model', () => ({
  DASHBOARD_TODAY_EVENTS: [],
  readDashboardToday: () => {
    if (mockState.mode === 'throw') throw new Error('storage unavailable');
    return makeData();
  },
}));

import { DashboardScreen } from '../screens/DashboardScreen';
import { resetAppPlatformCache } from '../../core/app-platform';

beforeEach(() => {
  mockState.mode = 'throw';
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  resetAppPlatformCache();
});

afterEach(() => {
  cleanup();
  resetAppPlatformCache();
});

describe('DashboardScreen v2 — состояния источников', () => {
  it('полный сбой чтения → role="alert" с кнопкой «Повторить»; после повтора данные появляются', () => {
    const { container } = render(<DashboardScreen onNavigate={() => {}} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Не удалось прочитать данные дня');
    expect(container.querySelector('[data-home-section]')).toBeNull();
    expect(container.querySelector('[data-lx-ruler]')).toBeNull();

    mockState.mode = 'degraded';
    fireEvent.click(screen.getByText('Повторить'));
    expect(screen.queryByRole('alert')).toBeNull();
    for (const id of ['checkin', 'training', 'nutrition', 'health']) {
      expect(container.querySelector(`[data-home-section="${id}"]`)).not.toBeNull();
    }
  });

  it('частичный сбой → баннер «Часть данных недоступна» со списком источников', () => {
    mockState.mode = 'degraded';
    const { container } = render(<DashboardScreen onNavigate={() => {}} />);
    const notice = container.querySelector('.lx-home-notice') as HTMLElement;
    expect(notice).not.toBeNull();
    expect(notice.textContent).toContain('Часть данных недоступна');
    expect(notice.textContent).toContain('тренировка');
    expect(notice.textContent).toContain('вода');
    // Секции при этом живут на доступных данных.
    expect(container.querySelector('[data-home-section="nutrition"]')).not.toBeNull();
  });
});
