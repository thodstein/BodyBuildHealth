/**
 * profile-settings-desktop.test.tsx — §4.4 «Windows · система»: карточки
 * Windows-версии (трей/автозапуск + блокировка входа) монтируются только на
 * desktop; web/TG/APK эту секцию не видят.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../../../core/native-bridge', () => ({
  haptics: vi.fn(),
  isBiometricAvailable: vi.fn(async () => false),
  authenticateWithBiometrics: vi.fn(async () => false),
  disableBiometrics: vi.fn(),
  setupNativeBackButton: vi.fn(async () => () => {}),
  initNativeChrome: vi.fn(async () => {}),
  notifyLocal: vi.fn(async () => true),
  pickPhoto: vi.fn(async () => null),
  shareText: vi.fn(async () => true),
  getDeviceInfo: vi.fn(async () => ({ appVersion: '3.0.54' })),
  scheduleDailyReminders: vi.fn(async () => 0),
  scheduleWeeklyReminders: vi.fn(async () => 0),
  cancelScheduledReminders: vi.fn(async () => {}),
  openRestAlarmSettings: vi.fn(async () => true),
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
}));

import { resetAppPlatformCache } from '../../../../core/app-platform';
import { setLocale } from '../../../../data/interactions-labels';
import { ProfileSettingsTab } from '../ProfileSettingsTab';

function installDesktopBridge() {
  (window as unknown as { heDesktop?: unknown }).heDesktop = {
    isDesktop: true,
    getDesktopSettings: vi.fn(async () => ({ closeToTray: true, startAtLogin: false })),
    setDesktopSettings: vi.fn(async (patch: Record<string, unknown>) => ({
      closeToTray: true,
      startAtLogin: false,
      ...patch,
    })),
    setWakeLock: vi.fn(async () => true),
    getUpdateState: vi.fn(async () => ({
      phase: 'up-to-date',
      currentVersion: '3.0.54',
      latestVersion: '',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      error: '',
      errorCode: '',
      releaseNotes: '',
      publishedAt: '',
      checkedAt: 1,
      readyAt: 0,
      installerName: '',
      checksumVerified: false,
      signatureStatus: '',
      canRestart: false,
      mandatory: true,
    })),
    checkUpdate: vi.fn(async () => null),
    installUpdate: vi.fn(async () => ({ ok: true })),
    onUpdateStatus: vi.fn(() => () => {}),
  };
}

function removeDesktopBridge() {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
}

describe('ProfileSettingsTab §4.4 Windows · система', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    removeDesktopBridge();
    resetAppPlatformCache();
  });

  afterEach(() => {
    cleanup();
    removeDesktopBridge();
    resetAppPlatformCache();
    try {
      localStorage.clear();
      setLocale('ru');
    } catch {
      /* ignore */
    }
  });

  it('web/TG: секции Windows нет, карточек трея и блокировки нет', () => {
    const { queryByText, queryByTestId } = render(<ProfileSettingsTab />);
    expect(queryByText(/Windows · система/)).toBeNull();
    expect(queryByTestId('desktop-windows-card')).toBeNull();
    expect(queryByTestId('desktop-update-card')).toBeNull();
    expect(document.querySelector('[data-desktop="security-card"]')).toBeNull();
  });

  it('desktop: секция Windows видна и содержит обе карточки', async () => {
    installDesktopBridge();
    resetAppPlatformCache();
    const { getByText, getByRole, getByTestId } = render(<ProfileSettingsTab />);
    expect(getByText(/Windows · система/)).not.toBeNull();
    fireEvent.click(getByRole('button', { name: /4\.4 Windows/ } as never));
    await waitFor(() => expect(getByTestId('desktop-windows-card')).not.toBeNull());
    await waitFor(() => expect(getByTestId('desktop-update-card')).not.toBeNull());
    await waitFor(() => expect(document.querySelector('[data-desktop="security-card"]')).not.toBeNull());
    await waitFor(() => expect(getByText(/Сворачивать в трей при закрытии/)).not.toBeNull());
  });
});
