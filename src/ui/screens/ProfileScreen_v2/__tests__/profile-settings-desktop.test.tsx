/**
 * profile-settings-desktop.test.tsx — §4.4 «Windows · система»: карточки
 * Windows-версии (трей/автозапуск + блокировка входа) монтируются только на
 * desktop; web/TG/APK эту секцию не видят. Плюс «Восстановить всё из файла» на
 * desktop чистит IndexedDB видео подходов (`he_pl_set_video_db`) перед
 * перезапуском, а на web/APK поведение прежнее.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, within } from '@testing-library/react';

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
  registerBackInterceptor: vi.fn(() => () => {}),
}));

const storeMock = vi.hoisted(() => ({
  clearAllSetVideoBlobs: vi.fn(async () => 2),
}));

const OK_IMPORT_RESULT = {
  ok: true,
  keysWritten: 1,
  keysRemoved: 0,
  failedKeys: [] as string[],
  failedRemovals: [] as string[],
  photosWritten: 0,
  failedPhotos: [] as string[],
  spacesRemoved: 0,
  noteMediaWritten: 0,
  noteMediaFailed: 0,
  errors: [] as string[],
};

const backupMock = vi.hoisted(() => ({
  parseBackup: vi.fn((raw: string) => JSON.parse(raw)),
  describeBackup: vi.fn(() => ({
    createdAt: '2026-12-29T00:00:00.000Z',
    spaces: 1,
    records: 1,
    keys: 1,
    photos: 0,
    noteMedia: 0,
    photosOmitted: false,
    noteMediaOmitted: false,
  })),
  importBackup: vi.fn(async () => OK_IMPORT_RESULT),
  backupFile: vi.fn(async () => ({ name: 'backup.json', text: '{}' })),
}));

const notifyMock = vi.hoisted(() => ({
  cancelAllUserNotifications: vi.fn(async () => true),
  rescheduleStoredReminderAlarms: vi.fn(async () => ({ params: 0, pharma: 0, strengthSport: false })),
}));

vi.mock('../../../../core/pl-set-video-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/pl-set-video-store')>();
  return { ...actual, clearAllSetVideoBlobs: storeMock.clearAllSetVideoBlobs };
});

vi.mock('../../../../core/data-backup', () => ({
  parseBackup: (raw: string) => backupMock.parseBackup(raw),
  describeBackup: (b: unknown) => backupMock.describeBackup(b),
  importBackup: (b: unknown) => backupMock.importBackup(b),
  backupFile: () => backupMock.backupFile(),
}));

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    cancelAllUserNotifications: (...args: unknown[]) => notifyMock.cancelAllUserNotifications(...args),
    rescheduleStoredReminderAlarms: () => notifyMock.rescheduleStoredReminderAlarms(),
  };
});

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

/** Пройти путь «Восстановить всё из файла» → подтвердить → дождаться reload. */
async function restoreEverythingFromFile(): Promise<ReturnType<typeof vi.fn>> {
  const inputs: HTMLInputElement[] = [];
  const originalCreate = document.createElement.bind(document);
  const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string, ...rest: unknown[]) => {
    const el = (originalCreate as unknown as (t: string, ...r: unknown[]) => HTMLElement)(tag, ...rest);
    if (tag === 'input') inputs.push(el as HTMLInputElement);
    return el;
  }) as unknown as typeof document.createElement);
  const originalLocation = window.location;
  const reload = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  try {
    const { getByRole, findByRole } = render(<ProfileSettingsTab />);
    fireEvent.click(getByRole('button', { name: /4\.2 Экспорт/ }));
    fireEvent.click(getByRole('button', { name: /Восстановить всё из файла/ }));
    const input = inputs[inputs.length - 1];
    expect(input).toBeTruthy();
    const file = new File(['{}'], 'backup.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    const dialog = await findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Восстановить' }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    return reload;
  } finally {
    createSpy.mockRestore();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  }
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
    storeMock.clearAllSetVideoBlobs.mockClear();
    backupMock.importBackup.mockReset();
    backupMock.importBackup.mockResolvedValue(OK_IMPORT_RESULT);
    backupMock.parseBackup.mockClear();
    backupMock.describeBackup.mockClear();
    notifyMock.cancelAllUserNotifications.mockClear();
    notifyMock.rescheduleStoredReminderAlarms.mockClear();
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

  it('D-25: desktop initialSection="apk" открывает «4.4 Windows · система», а не пустоту', async () => {
    installDesktopBridge();
    resetAppPlatformCache();
    const { container } = render(<ProfileSettingsTab initialSection="apk" />);
    const windows = container.querySelector('#profile-settings-windows');
    expect(windows).not.toBeNull();
    expect(windows?.getAttribute('data-open')).toBe('true');
    expect(container.querySelector('#profile-settings-apk')).toBeNull();
    await waitFor(() =>
      expect(container.querySelector('#profile-settings-windows [data-testid="desktop-windows-card"]')).not.toBeNull(),
    );
  });

  it('D-25: desktop initialSection="settings-apk" (subTab) тоже ведёт в Windows-секцию', () => {
    installDesktopBridge();
    resetAppPlatformCache();
    const { container } = render(<ProfileSettingsTab initialSection="settings-apk" />);
    expect(container.querySelector('#profile-settings-windows')?.getAttribute('data-open')).toBe('true');
  });

  it('D-29: desktop — вместо WebPushCard честное пояснение про Планировщик, контрола web push нет', () => {
    installDesktopBridge();
    resetAppPlatformCache();
    const { container } = render(<ProfileSettingsTab initialSection="notifications" />);
    expect(container.querySelector('[data-settings="web-push-card"]')).toBeNull();
    const note = container.querySelector('[data-settings="web-push-desktop-note"]');
    expect(note).not.toBeNull();
    expect(note?.textContent || '').toMatch(/Веб-пуш недоступен в Windows-версии/);
    expect(note?.textContent || '').toMatch(/Планировщик/);
  });

  it('D-29: web/TG — WebPushCard на месте, desktop-пояснения нет', () => {
    const { container } = render(<ProfileSettingsTab initialSection="notifications" />);
    expect(container.querySelector('[data-settings="web-push-card"]')).not.toBeNull();
    expect(container.querySelector('[data-settings="web-push-desktop-note"]')).toBeNull();
  });

  it('desktop: «Восстановить всё из файла» восстанавливает видео подходов внутри importBackup (без очистки после)', async () => {
    installDesktopBridge();
    resetAppPlatformCache();
    await restoreEverythingFromFile();
    expect(backupMock.importBackup).toHaveBeenCalledTimes(1);
    expect(storeMock.clearAllSetVideoBlobs).not.toHaveBeenCalled();
  });

  it('web/TG: «Восстановить всё из файла» не трогает IndexedDB видео', async () => {
    await restoreEverythingFromFile();
    expect(backupMock.importBackup).toHaveBeenCalledTimes(1);
    expect(storeMock.clearAllSetVideoBlobs).not.toHaveBeenCalled();
  });
});
