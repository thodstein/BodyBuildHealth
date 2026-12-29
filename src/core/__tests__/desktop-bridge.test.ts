/**
 * desktop-bridge.test.ts — обёртка над window.heDesktop (Windows-версия).
 * Гарантии: без моста все функции безопасно возвращают null/false; с мостом
 * аргументы доходят как есть, ошибки IPC не вылетают наружу.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  desktopCancelNotifications,
  desktopCheckUpdate,
  desktopConsumeDeepLink,
  desktopGetIdleSeconds,
  desktopGetInfo,
  desktopGetReminderTaskStatus,
  desktopGetSettings,
  desktopGetSpeechCapabilities,
  desktopGetUpdateHistory,
  desktopGetUpdateRollback,
  desktopGetUpdateState,
  desktopInfoSync,
  desktopInstallRollback,
  desktopInstallUpdate,
  desktopNotify,
  desktopOnDeepLink,
  desktopOnLockNow,
  desktopOnSystemLock,
  desktopOnToggleNav,
  desktopOnUpdateStatus,
  desktopOnWindowVisibility,
  desktopPrintHtml,
  desktopRecognizeSpeech,
  desktopSaveBinaryFile,
  desktopSaveTextFile,
  desktopScheduleNotification,
  desktopScheduleRecurringNotification,
  desktopSetSettings,
  desktopSetWakeLock,
  desktopSyncReminderTasks,
  getDesktopApi,
  hasDesktopApi,
  isDesktopShell,
} from '../desktop-bridge';

function updateStatus(overrides: Record<string, unknown> = {}) {
  return {
    phase: 'ready',
    currentVersion: '3.0.54',
    latestVersion: '3.0.55',
    percent: 1,
    receivedBytes: 100,
    totalBytes: 100,
    error: '',
    errorCode: '',
    releaseNotes: '',
    publishedAt: '',
    checkedAt: 1,
    readyAt: 2,
    installerName: 'HealthEngine-Setup-3.0.55-windows-x64.exe',
    checksumVerified: true,
    signatureStatus: 'unsigned',
    canRestart: true,
    mandatory: true,
    ...overrides,
  };
}

function clearDesktopApi() {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
}

function installDesktopApi(overrides: Record<string, unknown> = {}) {
  const api = {
    isDesktop: true,
    platform: 'win32',
    arch: 'x64',
    version: '3.0.54',
    versions: { electron: '45.8.2', chrome: '142.0.0.0' },
    getInfo: vi.fn(async () => ({
      version: '3.0.54',
      name: 'Health Engine',
      platform: 'win32',
      arch: 'x64',
      osVersion: '10.0.19045',
      electron: '45.8.2',
      chrome: '142.0.0.0',
      isPackaged: true,
      userData: 'C:/data',
    })),
    saveTextFile: vi.fn(async () => ({ saved: true, path: 'C:/out/a.txt' })),
    saveBinaryFile: vi.fn(async () => ({ saved: true, path: 'C:/out/a.png' })),
    writeAppDataFile: vi.fn(async () => true),
    readAppDataFile: vi.fn(async () => '{"ok":true}'),
    notify: vi.fn(async () => true),
    scheduleNotification: vi.fn(async () => true),
    scheduleRecurringNotification: vi.fn(async () => true),
    cancelNotifications: vi.fn(async () => true),
    printHtml: vi.fn(async () => ({ printed: true })),
    openExternal: vi.fn(async () => true),
    openDataFolder: vi.fn(async () => true),
    getUpdateState: vi.fn(async () => updateStatus()),
    checkUpdate: vi.fn(async () => updateStatus()),
    installUpdate: vi.fn(async () => ({ ok: true })),
    getUpdateRollback: vi.fn(async () => ({ rollback: null, heldVersion: '' })),
    installRollback: vi.fn(async () => ({ ok: true })),
    onUpdateStatus: vi.fn(() => vi.fn()),
    onToggleNav: vi.fn(() => vi.fn()),
    getDesktopSettings: vi.fn(async () => ({ closeToTray: true, startAtLogin: false })),
    setDesktopSettings: vi.fn(async (patch: Record<string, unknown>) => ({
      closeToTray: true,
      startAtLogin: false,
      ...patch,
    })),
    setWakeLock: vi.fn(async (active: boolean) => active === true),
    onWindowVisibility: vi.fn(() => vi.fn()),
    getIdleSeconds: vi.fn(async () => 42),
    onSystemLock: vi.fn(() => vi.fn()),
    onLockNow: vi.fn(() => vi.fn()),
    getReminderTaskStatus: vi.fn(async () => ({
      enabled: true,
      status: { lastSyncAt: 1, ok: true, skipped: false, expected: 0, registered: 0, missing: 0, error: '' },
    })),
    syncReminderTasks: vi.fn(async () => ({
      enabled: true,
      status: { lastSyncAt: 2, ok: true, skipped: false, expected: 1, registered: 1, missing: 0, error: '' },
    })),
    ...overrides,
  };
  (window as unknown as { heDesktop?: unknown }).heDesktop = api;
  return api;
}

describe('desktop-bridge без моста (web/APK/iOS)', () => {
  beforeEach(clearDesktopApi);
  afterEach(clearDesktopApi);

  it('1. мост не определяется, функции безопасно возвращают пустые значения', async () => {
    expect(hasDesktopApi()).toBe(false);
    expect(isDesktopShell()).toBe(false);
    expect(getDesktopApi()).toBeNull();
    expect(desktopInfoSync()).toBeNull();
    expect(await desktopGetInfo()).toBeNull();
    expect(await desktopNotify('t', 'b')).toBe(false);
    expect(await desktopScheduleNotification(1, 't', 'b', Date.now() + 1000)).toBe(false);
    expect(
      await desktopScheduleRecurringNotification({ id: 1, title: 't', body: 'b', repeat: 'daily', hour: 9, minute: 0 }),
    ).toBe(false);
    expect(await desktopCancelNotifications([1])).toBe(false);
    expect(await desktopSaveTextFile('a.txt', 'x')).toEqual({ saved: false, error: 'desktop-bridge-unavailable' });
    expect(await desktopSaveBinaryFile('a.png', 'AA==')).toEqual({ saved: false, error: 'desktop-bridge-unavailable' });
    expect(await desktopPrintHtml('<p>x</p>')).toEqual({ printed: false, error: 'desktop-bridge-unavailable' });
    expect(await desktopGetUpdateState()).toBeNull();
    expect(await desktopCheckUpdate()).toBeNull();
    expect(await desktopInstallUpdate()).toEqual({ ok: false, error: 'desktop-bridge-unavailable' });
    expect(desktopOnUpdateStatus(() => {})()).toBeUndefined();
    expect(desktopOnToggleNav(() => {})()).toBeUndefined();
    expect(desktopOnWindowVisibility(() => {})()).toBeUndefined();
    expect(await desktopGetSettings()).toBeNull();
    expect(await desktopSetSettings({ closeToTray: false })).toBeNull();
    expect(await desktopSetWakeLock(true)).toBe(false);
    expect(await desktopGetIdleSeconds()).toBeNull();
    expect(desktopOnSystemLock(() => {})()).toBeUndefined();
    expect(desktopOnLockNow(() => {})()).toBeUndefined();
  });
});

describe('desktop-bridge с мостом', () => {
  beforeEach(clearDesktopApi);
  afterEach(clearDesktopApi);

  it('2. info синхронно/асинхронно', async () => {
    installDesktopApi();
    expect(hasDesktopApi()).toBe(true);
    expect(isDesktopShell()).toBe(true);
    expect(desktopInfoSync()).toEqual({
      version: '3.0.54',
      platform: 'win32',
      arch: 'x64',
      electron: '45.8.2',
      chrome: '142.0.0.0',
    });
    const info = await desktopGetInfo();
    expect(info?.version).toBe('3.0.54');
    expect(info?.osVersion).toBe('10.0.19045');
  });

  it('3. файлы/уведомления/печать прокидывают аргументы', async () => {
    const api = installDesktopApi();
    expect(await desktopSaveTextFile('отчёт.csv', 'a;b')).toEqual({ saved: true, path: 'C:/out/a.txt' });
    expect(api.saveTextFile).toHaveBeenCalledWith('отчёт.csv', 'a;b');
    expect(await desktopSaveBinaryFile('chart.png', 'AQID')).toEqual({ saved: true, path: 'C:/out/a.png' });
    expect(api.saveBinaryFile).toHaveBeenCalledWith('chart.png', 'AQID');
    expect(await desktopNotify('Заголовок', 'Текст')).toBe(true);
    expect(api.notify).toHaveBeenCalledWith('Заголовок', 'Текст');
    expect(await desktopPrintHtml('<b>report</b>')).toEqual({ printed: true });
    expect(api.printHtml).toHaveBeenCalledWith('<b>report</b>');
  });

  it('4. планировщик: разовые, повторяющиеся и отмена', async () => {
    const api = installDesktopApi();
    expect(await desktopScheduleNotification(7, 't', 'b', 123456)).toBe(true);
    expect(api.scheduleNotification).toHaveBeenCalledWith(7, 't', 'b', 123456);
    const spec = { id: 8, title: 't', body: 'b', repeat: 'weekly' as const, hour: 9, minute: 30, weekday: 2 };
    expect(await desktopScheduleRecurringNotification(spec)).toBe(true);
    expect(api.scheduleRecurringNotification).toHaveBeenCalledWith(spec);
    expect(await desktopCancelNotifications([7, 8])).toBe(true);
    expect(api.cancelNotifications).toHaveBeenCalledWith([7, 8]);
  });

  it('5. ошибки/отказы IPC превращаются в безопасный результат', async () => {
    installDesktopApi({
      notify: vi.fn(async () => {
        throw new Error('ipc failed');
      }),
      saveTextFile: vi.fn(async () => {
        throw new Error('disk full');
      }),
      scheduleNotification: vi.fn(async () => {
        throw new Error('bad');
      }),
    });
    expect(await desktopNotify('t', 'b')).toBe(false);
    expect(await desktopSaveTextFile('a.txt', 'x')).toEqual({ saved: false, error: 'disk full' });
    expect(await desktopScheduleNotification(1, 't', 'b', 2)).toBe(false);
  });

  it('6. обновления: состояние/проверка/установка и подписки возвращают unsubscribe', async () => {
    const offStatus = vi.fn();
    const offNav = vi.fn();
    const status = updateStatus();
    const api = installDesktopApi({
      getUpdateState: vi.fn(async () => status),
      checkUpdate: vi.fn(async () => updateStatus({ phase: 'checking', canRestart: false })),
      installUpdate: vi.fn(async () => ({ ok: true, dryRun: true })),
      onUpdateStatus: vi.fn(() => offStatus),
      onToggleNav: vi.fn(() => offNav),
    });
    expect(await desktopGetUpdateState()).toEqual(status);
    expect((await desktopCheckUpdate())?.phase).toBe('checking');
    expect(await desktopInstallUpdate()).toEqual({ ok: true, dryRun: true });
    const statusCb = vi.fn();
    const navCb = vi.fn();
    const off1 = desktopOnUpdateStatus(statusCb);
    const off2 = desktopOnToggleNav(navCb);
    expect(api.onUpdateStatus).toHaveBeenCalledWith(statusCb);
    expect(api.onToggleNav).toHaveBeenCalledWith(navCb);
    off1();
    off2();
    expect(offStatus).toHaveBeenCalledTimes(1);
    expect(offNav).toHaveBeenCalledTimes(1);
  });

  it('6a. ошибки IPC обновлений не вылетают наружу', async () => {
    installDesktopApi({
      getUpdateState: vi.fn(async () => {
        throw new Error('no');
      }),
      checkUpdate: vi.fn(async () => {
        throw new Error('no');
      }),
      installUpdate: vi.fn(async () => {
        throw new Error('cannot spawn');
      }),
    });
    expect(await desktopGetUpdateState()).toBeNull();
    expect(await desktopCheckUpdate()).toBeNull();
    expect(await desktopInstallUpdate()).toEqual({ ok: false, error: 'cannot spawn' });
  });

  it('7. настройки/трей, wake lock и события видимости окна', async () => {
    const offVisibility = vi.fn();
    const api = installDesktopApi({
      onWindowVisibility: vi.fn(() => offVisibility),
    });
    expect(await desktopGetSettings()).toEqual({ closeToTray: true, startAtLogin: false });
    expect(await desktopSetSettings({ closeToTray: false })).toEqual({ closeToTray: false, startAtLogin: false });
    expect(api.setDesktopSettings).toHaveBeenCalledWith({ closeToTray: false });
    expect(await desktopSetWakeLock(true)).toBe(true);
    expect(await desktopSetWakeLock(false)).toBe(false);
    expect(api.setWakeLock).toHaveBeenNthCalledWith(1, true);
    expect(api.setWakeLock).toHaveBeenNthCalledWith(2, false);
    const states: string[] = [];
    const off = desktopOnWindowVisibility((state) => states.push(state));
    expect(api.onWindowVisibility).toHaveBeenCalledTimes(1);
    const handler = (api.onWindowVisibility as unknown as { mock: { calls: [(s: string) => void][] } }).mock
      .calls[0][0];
    handler('hidden');
    handler('visible');
    expect(states).toEqual(['hidden', 'visible']);
    off();
    expect(offVisibility).toHaveBeenCalledTimes(1);
  });

  it('8. бездействие Windows и системная блокировка/замок по трею', async () => {
    const offSystem = vi.fn();
    const offLock = vi.fn();
    const api = installDesktopApi({
      getIdleSeconds: vi.fn(async () => 125),
      onSystemLock: vi.fn(() => offSystem),
      onLockNow: vi.fn(() => offLock),
    });
    expect(await desktopGetIdleSeconds()).toBe(125);
    const systemCb = vi.fn();
    const lockCb = vi.fn();
    const off1 = desktopOnSystemLock(systemCb);
    const off2 = desktopOnLockNow(lockCb);
    expect(api.onSystemLock).toHaveBeenCalledWith(systemCb);
    expect(api.onLockNow).toHaveBeenCalledWith(lockCb);
    off1();
    off2();
    expect(offSystem).toHaveBeenCalledTimes(1);
    expect(offLock).toHaveBeenCalledTimes(1);
    installDesktopApi({ getIdleSeconds: vi.fn(async () => Number.NaN) });
    expect(await desktopGetIdleSeconds()).toBeNull();
  });
});

describe('desktop-bridge: deep links, история обновлений, диктовка Windows', () => {
  beforeEach(clearDesktopApi);
  afterEach(clearDesktopApi);

  it('9. без моста новые функции безопасно возвращают пустые значения', async () => {
    expect(await desktopConsumeDeepLink()).toBeNull();
    expect(desktopOnDeepLink(() => {})()).toBeUndefined();
    expect(await desktopGetUpdateHistory()).toEqual([]);
    expect(await desktopGetSpeechCapabilities()).toBeNull();
    expect(await desktopRecognizeSpeech('AAAA')).toBeNull();
  });

  it('10. deep link: consume нормализует объект запуска и отбрасывает мусор', async () => {
    const api = installDesktopApi({
      consumeDeepLink: vi.fn(async () => ({
        target: 'notes',
        dayIndex: 2,
        exercise: ' Жим ',
        summaryPeriod: 'week',
        reminderId: 42,
      })),
    });
    await expect(desktopConsumeDeepLink()).resolves.toEqual({
      target: 'notes',
      dayIndex: 2,
      exercise: 'Жим',
      summaryPeriod: 'week',
      reminderId: 42,
    });
    api.consumeDeepLink.mockResolvedValueOnce({ target: '', dayIndex: 1 });
    await expect(desktopConsumeDeepLink()).resolves.toBeNull();
    api.consumeDeepLink.mockResolvedValueOnce({ target: 'training', dayIndex: -5, summaryPeriod: 'decade' });
    await expect(desktopConsumeDeepLink()).resolves.toEqual({
      target: 'training',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
      reminderId: null,
    });
    api.consumeDeepLink.mockResolvedValueOnce({ target: 'reminder', reminderId: 'не число' });
    await expect(desktopConsumeDeepLink()).resolves.toMatchObject({ target: 'reminder', reminderId: null });
    api.consumeDeepLink.mockResolvedValueOnce({ target: 'reminder', reminderId: 1000000001 });
    await expect(desktopConsumeDeepLink()).resolves.toMatchObject({ target: 'reminder', reminderId: null });
    api.consumeDeepLink.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopConsumeDeepLink()).resolves.toBeNull();
  });

  it('11. deep link: onDeepLink фильтрует некорректные события и отписывается', () => {
    const off = vi.fn();
    const api = installDesktopApi({ onDeepLink: vi.fn(() => off) });
    const received: unknown[] = [];
    const unsubscribe = desktopOnDeepLink((launch) => received.push(launch));
    const handler = (api.onDeepLink as unknown as { mock: { calls: [(l: unknown) => void][] } }).mock.calls[0][0];
    handler({ target: 'nutrition_scan', dayIndex: 0, exercise: '', summaryPeriod: 'all' });
    handler(null);
    handler({ target: '' });
    expect(received).toEqual([
      { target: 'nutrition_scan', dayIndex: 0, exercise: '', summaryPeriod: 'all', reminderId: null },
    ]);
    unsubscribe();
    expect(off).toHaveBeenCalledTimes(1);
  });

  it('12. история обновлений: нормализация событий и лимит', async () => {
    const api = installDesktopApi({
      getUpdateHistory: vi.fn(async () => [
        {
          at: 1000,
          phase: 'ready',
          fromVersion: '3.0.54',
          latestVersion: '3.0.55',
          errorCode: '',
          signatureStatus: 'unsigned',
          installerName: 'HealthEngine-Setup-3.0.55-windows-x64.exe',
          bytes: 123,
          message: '',
        },
        { at: 0, phase: 'ready' },
        { at: 2000, phase: '' },
        null,
        { at: 3000, phase: 'error', errorCode: 'network', message: 'x'.repeat(500), bytes: -1 },
      ]),
    });
    const history = await desktopGetUpdateHistory();
    expect(history).toHaveLength(2);
    expect(history[0].phase).toBe('ready');
    expect(history[1]).toMatchObject({ phase: 'error', errorCode: 'network', bytes: 0 });
    expect(history[1].message.length).toBe(300);
    api.getUpdateHistory.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopGetUpdateHistory()).resolves.toEqual([]);
  });

  it('13b. статус фоновых задач напоминаний: нормализация и ошибки IPC', async () => {
    const api = installDesktopApi({
      getReminderTaskStatus: vi.fn(async () => ({
        enabled: true,
        status: { lastSyncAt: 1000, ok: true, skipped: false, expected: 2, registered: 2, missing: 0, error: '' },
      })),
    });
    await expect(desktopGetReminderTaskStatus()).resolves.toEqual({
      enabled: true,
      status: { lastSyncAt: 1000, ok: true, skipped: false, expected: 2, registered: 2, missing: 0, error: '' },
    });
    api.getReminderTaskStatus.mockResolvedValueOnce({
      enabled: false,
      status: { lastSyncAt: -5, error: 'e'.repeat(600) },
    });
    await expect(desktopGetReminderTaskStatus()).resolves.toEqual({
      enabled: false,
      status: {
        lastSyncAt: 0,
        ok: false,
        skipped: false,
        expected: 0,
        registered: 0,
        missing: 0,
        error: 'e'.repeat(400),
      },
    });
    api.getReminderTaskStatus.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopGetReminderTaskStatus()).resolves.toBeNull();
  });

  it('13c. откат обновления и ручная пересинхронизация напоминаний', async () => {
    const api = installDesktopApi({
      getUpdateRollback: vi.fn(async () => ({
        rollback: {
          version: '3.0.56',
          installerName: 'C:\\updates\\HealthEngine-Setup-3.0.56-windows-x64.exe',
          size: 12345,
        },
        heldVersion: '3.0.57',
      })),
      installRollback: vi.fn(async () => ({ ok: true, version: '3.0.56' })),
      syncReminderTasks: vi.fn(async () => ({
        enabled: true,
        status: {
          lastSyncAt: 5000,
          ok: false,
          skipped: false,
          expected: 2,
          registered: 1,
          missing: 1,
          error: 'denied',
        },
      })),
    });
    await expect(desktopGetUpdateRollback()).resolves.toEqual({
      rollback: { version: '3.0.56', installerName: 'HealthEngine-Setup-3.0.56-windows-x64.exe', size: 12345 },
      heldVersion: '3.0.57',
    });
    await expect(desktopInstallRollback()).resolves.toEqual({ ok: true, version: '3.0.56' });

    api.getUpdateRollback.mockResolvedValueOnce({ rollback: { version: '3.0.1' }, heldVersion: 'x' });
    await expect(desktopGetUpdateRollback()).resolves.toEqual({ rollback: null, heldVersion: 'x' });
    api.getUpdateRollback.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopGetUpdateRollback()).resolves.toBeNull();

    api.installRollback.mockResolvedValueOnce({ ok: false, error: 'нет установщика' });
    await expect(desktopInstallRollback()).resolves.toEqual({ ok: false, error: 'нет установщика' });
    api.installRollback.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopInstallRollback()).resolves.toEqual({ ok: false, error: 'ipc' });

    await expect(desktopSyncReminderTasks()).resolves.toEqual({
      enabled: true,
      status: { lastSyncAt: 5000, ok: false, skipped: false, expected: 2, registered: 1, missing: 1, error: 'denied' },
    });
    api.syncReminderTasks.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopSyncReminderTasks()).resolves.toBeNull();
  });

  it('13. диктовка: capabilities и recognize передают данные как есть', async () => {
    const api = installDesktopApi({
      getSpeechCapabilities: vi.fn(async () => ({
        ok: true,
        recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer' }],
        error: '',
      })),
      recognizeSpeech: vi.fn(async () => ({ ok: true, text: 'привет', error: '' })),
    });
    await expect(desktopGetSpeechCapabilities()).resolves.toEqual({
      ok: true,
      recognizers: [{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer' }],
      error: '',
    });
    await expect(desktopRecognizeSpeech('UklGRg==', 'ru-RU')).resolves.toEqual({
      ok: true,
      text: 'привет',
      error: '',
    });
    expect(api.recognizeSpeech).toHaveBeenCalledWith('UklGRg==', 'ru-RU');
    api.getSpeechCapabilities.mockResolvedValueOnce({
      ok: false,
      recognizers: [{ culture: 1, name: 'bad' }],
      error: 'x',
    });
    await expect(desktopGetSpeechCapabilities()).resolves.toEqual({ ok: false, recognizers: [], error: 'x' });
    api.recognizeSpeech.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopRecognizeSpeech('AAAA')).resolves.toBeNull();
  });
});
