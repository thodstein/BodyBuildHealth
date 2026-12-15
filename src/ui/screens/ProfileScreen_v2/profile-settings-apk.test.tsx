/**
 * profile-settings-apk.test.tsx — §4.4 «Телефон · APK»: оформление + виджеты
 * + биометрия монтируются ТОЛЬКО в native. TG/web секцию не видят вообще.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';

// native-bridge тянет TG/Web-цепочку с CSS — мокаем целиком.
vi.mock('../../../core/native-bridge', () => ({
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
}));

import { resetAppPlatformCache } from '../../../core/app-platform';
import { initNativeChrome } from '../../../core/native-bridge';
import { setLocale } from '../../../data/interactions-labels';
import { AppearanceSetupCard } from '../../../ui/native/AppearanceSetupCard';
import { WidgetsSetupCard } from '../../../ui/native/WidgetsSetupCard';
import { BiometrySetupCard } from '../../../ui/native/BiometrySetupCard';
import { NativeFeaturesCard } from '../../../ui/native/NativeFeaturesCard';
import { ProfileSettingsTab } from './ProfileSettingsTab';

describe('ProfileSettingsTab §4.4 (APK)', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
    try {
      (window as any).Capacitor = { isNativePlatform: () => true };
      resetAppPlatformCache();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      delete (window as any).Capacitor;
      resetAppPlatformCache();
      localStorage.clear();
      setLocale('ru');
    } catch {}
  });

  it('web/TG: секции 4.4 нет, «Уведомления» есть', async () => {
    try {
      delete (window as any).Capacitor;
      resetAppPlatformCache();
    } catch {}
    const { queryByText, getByText } = render(<ProfileSettingsTab />);
    expect(queryByText(/Телефон · APK/)).toBeNull();
    expect(queryByText(/Оформление/)).toBeNull();
    expect(getByText('Уведомления')).not.toBeNull();
    cleanup();
    try {
      (window as any).Capacitor = { isNativePlatform: () => true };
      resetAppPlatformCache();
    } catch {}
  });

  /** Раскрыть свёрнутый по умолчанию аккордеон 4.4. */
  function openSection44(getByRole: (role: string, opts?: object) => HTMLElement) {
    fireEvent.click(getByRole('button', { name: /4\.4 Телефон/ } as never));
  }

  it('APK: секция 4.4 с карточкой оформления, тема персистится', () => {
    const { getByText, getByRole } = render(<ProfileSettingsTab />);
    expect(getByText(/Телефон · APK/)).not.toBeNull();
    openSection44(getByRole as never);
    expect(getByText('Оформление')).not.toBeNull();
    expect(getByRole('radiogroup', { name: 'Тема' })).not.toBeNull();
    expect(getByRole('radiogroup', { name: 'Акцент' })).not.toBeNull();
    fireEvent.click(getByRole('radio', { name: /AMOLED/ }));
    expect(localStorage.getItem('he_apk_theme_v1')).toBe('amoled');
    fireEvent.click(getByRole('radio', { name: /Светлая/ }));
    expect(localStorage.getItem('he_apk_theme_v1')).toBe('light');
    // Статус-бар следует за темой: светлой — бумага + тёмные иконки.
    expect(initNativeChrome as unknown as { mock: { calls: unknown[][] } }).not.toBeNull();
    const calls = (initNativeChrome as unknown as { mock: { calls: [string, string][] } }).mock.calls;
    expect(calls[calls.length - 1]).toEqual(['#eef2f6', 'light']);
    fireEvent.click(getByRole('radio', { name: /Тёмная/ }));
    expect(localStorage.getItem('he_apk_theme_v1')).toBeNull();
  });

  it('APK: карточка оформления по-английски при EN-локали', () => {
    setLocale('en');
    try {
      const { getByRole } = render(<AppearanceSetupCard />);
      expect(getByRole('radiogroup', { name: 'Theme' })).not.toBeNull();
      expect(getByRole('radio', { name: /Dark/ })).not.toBeNull();
      expect(getByRole('radio', { name: /System/ })).not.toBeNull();
    } finally {
      setLocale('ru');
    }
  });

  it('APK: карточки §4.4 по-английски при EN-локали', () => {
    setLocale('en');
    try {
      const w = render(<WidgetsSetupCard />);
      expect(w.getByText('Home screen widgets')).not.toBeNull();
      expect(w.getByText('How to add manually')).not.toBeNull();
      w.unmount();
      const b = render(<BiometrySetupCard />);
      // enable недоступен в jsdom без WebAuthn — видна подсказка как включить.
      expect(b.getByText('Biometrics')).not.toBeNull();
      b.unmount();
      const f = render(<NativeFeaturesCard />);
      expect(f.getByText('APK features')).not.toBeNull();
      expect(f.getAllByText('Check').length).toBe(3);
      f.unmount();
    } finally {
      setLocale('ru');
    }
  });

  it('APK: выбор акцента персистится мгновенно', () => {
    const { getByRole } = render(<ProfileSettingsTab />);
    openSection44(getByRole as never);
    fireEvent.click(getByRole('radio', { name: /Небо/ }));
    expect(localStorage.getItem('he_apk_accent_v1')).toBe('sky');
    fireEvent.click(getByRole('radio', { name: /Лайм/ }));
    expect(localStorage.getItem('he_apk_accent_v1')).toBeNull();
  });
});
