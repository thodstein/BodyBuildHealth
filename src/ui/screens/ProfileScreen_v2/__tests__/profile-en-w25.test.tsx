/**
 * profile-en-w25.test.tsx — EN-локализация профиля (п.9, волна 25):
 * реактивный persisted locale-store, переключатель языка в §4.1 и живые
 * английские подписи ProfileHero / ProfileSettingsTab без перезагрузки.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';

vi.mock('../../../../core/native-bridge', () => ({
  haptics: vi.fn(),
  isBiometricAvailable: vi.fn(async () => true),
  authenticateWithBiometrics: vi.fn(async () => true),
  disableBiometrics: vi.fn(),
  setupNativeBackButton: vi.fn(async () => () => {}),
  initNativeChrome: vi.fn(async () => {}),
  notifyLocal: vi.fn(async () => true),
  pickPhoto: vi.fn(async () => null),
  shareText: vi.fn(async () => true),
  getDeviceInfo: vi.fn(async () => ({ appVersion: '3.0.4' })),
  scheduleDailyReminders: vi.fn(async () => 0),
  scheduleWeeklyReminders: vi.fn(async () => 0),
  cancelScheduledReminders: vi.fn(async () => {}),
  openRestAlarmSettings: vi.fn(async () => true),
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
  registerBackInterceptor: vi.fn(() => () => {}),
}));

import { ProfileHero } from '../ProfileHero';
import { ProfileSettingsTab } from '../ProfileSettingsTab';
import { getLocale, setLocale, subscribeLocale, pick } from '../../../../data/interactions-labels';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../../../core/app-platform');
  resetAppPlatformCache();
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
  await resetPlatform();
});

afterEach(async () => {
  cleanup();
  vi.unstubAllEnvs();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    setLocale('ru');
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
  await resetPlatform();
});

describe('locale store', () => {
  it('по умолчанию ru; setLocale(en) персистит, меняет <html lang>, уведомляет подписчиков и шлёт he-locale', () => {
    expect(getLocale()).toBe('ru');
    expect(document.documentElement.lang).not.toBe('en');

    const seen: string[] = [];
    const events: string[] = [];
    const unsub = subscribeLocale((loc) => seen.push(loc));
    const onEvent = (e: Event) => events.push(String((e as CustomEvent).detail));
    window.addEventListener('he-locale', onEvent);
    try {
      setLocale('en');
      expect(getLocale()).toBe('en');
      expect(localStorage.getItem('he_locale_v1')).toBe('en');
      expect(document.documentElement.lang).toBe('en');
      expect(document.documentElement.getAttribute('lang')).toBe('en');
      expect(seen).toContain('en');
      expect(events).toContain('en');
      expect(pick('en', 'лет', 'years')).toBe('years');

      setLocale('ru');
      expect(getLocale()).toBe('ru');
      expect(localStorage.getItem('he_locale_v1')).toBe('ru');
      expect(document.documentElement.lang).toBe('ru');
      expect(seen).toContain('ru');
      expect(events).toContain('ru');
    } finally {
      window.removeEventListener('he-locale', onEvent);
      unsub();
    }

    const before = seen.length;
    setLocale('en');
    expect(seen.length).toBe(before);
    setLocale('ru');
  });
});

describe('ProfileHero — EN-локаль', () => {
  it('переключает подписи на английский без перезагрузки и возвращает русский', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: '',
        role: 'user',
        settings: {
          personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
          training: { primaryGoal: 'bulk' },
          goals: { primaryGoal: 'bulk' },
        },
      }),
    );
    _resetProfileModuleStateForTests();
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);

    expect(container.textContent).toContain('30 лет');
    expect(container.textContent).toContain('Набор');
    expect(container.textContent).toContain('Пользователь');
    expect(container.querySelector('.pf-quick-link[data-quick="calendar"]')?.textContent).toContain('Календарь');
    expect(screen.getByRole('button', { name: 'Поиск по профилю' })).not.toBeNull();

    act(() => {
      setLocale('en');
    });

    expect(container.textContent).toContain('30 years');
    expect(container.textContent).toContain('Bulking');
    expect(container.textContent).toContain('User');
    expect(container.querySelector('.pf-quick-link[data-quick="calendar"]')?.textContent).toContain('Calendar');
    expect(container.querySelector('.pf-quick-link[data-quick="add-meal"]')?.getAttribute('aria-label')).toContain(
      'Log a meal',
    );
    expect(container.querySelector('.pf-quick-link[data-quick="coach"]')?.textContent).toContain('Coach mode');
    expect(screen.getByRole('button', { name: 'Search profile' })).not.toBeNull();
    expect(container.querySelector('.profile-hero-cta')?.textContent).toContain('Complete profile');
    expect(container.querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain('Auto-save');

    act(() => {
      setLocale('ru');
    });

    expect(container.textContent).toContain('30 лет');
    expect(container.textContent).toContain('Набор');
    expect(container.textContent).toContain('Календарь');
    expect(container.textContent).not.toContain('30 years');
  });
});

describe('ProfileSettingsTab §4.1 — выбор языка', () => {
  it('контрол data-settings="locale" переключает EN/RU на живых подписях без перезагрузки', () => {
    const { container } = render(<ProfileSettingsTab initialSection="system" />);
    expect(screen.getByText('4.1 Системные')).not.toBeNull();
    expect(screen.getByText('4.2 Экспорт / Импорт')).not.toBeNull();

    const localeBox = container.querySelector('[data-settings="locale"]') as HTMLElement | null;
    expect(localeBox).not.toBeNull();
    expect(within(localeBox as HTMLElement).getByText('Русский')).not.toBeNull();

    fireEvent.click(within(localeBox as HTMLElement).getByRole('button'));
    const dialogRu = screen.getByRole('dialog', { name: /Язык интерфейса профиля/ });
    fireEvent.click(within(dialogRu).getByRole('button', { name: /English/ }));

    expect(getLocale()).toBe('en');
    expect(localStorage.getItem('he_locale_v1')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByText('4.1 System')).not.toBeNull();
    expect(screen.getByText('4.2 Export / Import')).not.toBeNull();
    expect(screen.getByText('4.3 Reset')).not.toBeNull();
    expect(screen.getByText('4.5 Sync')).not.toBeNull();
    expect(screen.getByText('Notifications')).not.toBeNull();
    expect(screen.getByText('Units')).not.toBeNull();
    expect(screen.getByText('Profile language')).not.toBeNull();
    expect(screen.queryByText('4.1 Системные')).toBeNull();
    expect(screen.queryByText('4.2 Экспорт / Импорт')).toBeNull();

    fireEvent.click(within(localeBox as HTMLElement).getByRole('button'));
    const dialogEn = screen.getByRole('dialog', { name: /Profile language/ });
    fireEvent.click(within(dialogEn).getByRole('button', { name: /Русский/ }));

    expect(getLocale()).toBe('ru');
    expect(localStorage.getItem('he_locale_v1')).toBe('ru');
    expect(document.documentElement.lang).toBe('ru');
    expect(screen.getByText('4.1 Системные')).not.toBeNull();
    expect(screen.getByText('4.2 Экспорт / Импорт')).not.toBeNull();
    expect(screen.getByText('Единицы измерения')).not.toBeNull();
    expect(screen.queryByText('4.1 System')).toBeNull();
  });
});
