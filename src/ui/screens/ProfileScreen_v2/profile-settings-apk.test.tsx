/**
 * profile-settings-apk.test.tsx — §4.4 «Телефон · APK»: оформление + виджеты
 * + биометрия монтируются ТОЛЬКО в native. TG/web секцию не видят вообще.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';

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
    // v2 (A-05): светлая тема → фон --bg #f3f1ec + тёмные иконки баров.
    expect(calls[calls.length - 1]).toEqual(['#f3f1ec', 'light']);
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

  it('APK: светлая тема — только светлый AA-акцент, «Системный» и палитра скрыты (A-04)', () => {
    const { getByRole, queryByRole, getByText } = render(<ProfileSettingsTab />);
    openSection44(getByRole as never);
    // До переключения (тёмная) доступны все 6 вариантов, включая системный.
    expect(getByRole('radiogroup', { name: 'Акцент' }).querySelectorAll('[role="radio"]').length).toBe(6);
    fireEvent.click(getByRole('radio', { name: /Светлая/ }));
    const accentGroup = getByRole('radiogroup', { name: 'Акцент' });
    const radios = Array.from(accentGroup.querySelectorAll('[role="radio"]'));
    expect(radios.length).toBe(1);
    expect(radios[0].textContent).toContain('Зелёный');
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(queryByRole('radio', { name: /Системный/ })).toBeNull();
    expect(queryByRole('radio', { name: /Небо/ })).toBeNull();
    expect(getByText(/В светлой теме — контрастный зелёный/)).not.toBeNull();
    // Возврат в тёмную — снова полный набор.
    fireEvent.click(getByRole('radio', { name: /Тёмная/ }));
    expect(getByRole('radiogroup', { name: 'Акцент' }).querySelectorAll('[role="radio"]').length).toBe(6);
    expect(getByRole('radio', { name: /Системный/ })).not.toBeNull();
  });

  it('AppearanceSetupCard: без navy-подписей, inline-стилей, hex и эмодзи (A-21)', () => {
    const { container, getByTestId } = render(<AppearanceSetupCard />);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/navy/i);
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(container.querySelectorAll('[style]').length).toBe(0);
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // Превью — на реальных kit-классах v2 (surface-1/ink/accent), не navy-градиент.
    const preview = getByTestId('appearance-preview');
    expect(preview.className).toContain('lx-hub-card');
    expect(preview.querySelector('.lx-btn--primary')).not.toBeNull();
    expect(preview.querySelector('.lx-badge--accent')).not.toBeNull();
    // Исходник карточки: без inline style/hex/эмодзи.
    const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/native/AppearanceSetupCard.tsx'), 'utf8');
    expect(src).not.toMatch(/style=/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
