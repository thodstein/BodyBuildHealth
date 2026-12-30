/**
 * profile-notifications-settings.test.tsx — «Уведомления» в настройках:
 * секция видна и в web/TG, и в APK; мастер синхронизирован с профилем;
 * разрешения/статусы честные; параметры ставятся и снимаются; заметки/задачи
 * пересобирают расписание; «Очистить дневники» чистит все ключи и напоминания.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';

type SyncResultMock = {
  scheduled: number;
  platform: 'web' | 'native';
  permission: 'granted' | 'denied' | 'prompt' | 'unsupported';
  dueTruncated?: number;
  coach?: { scheduled: number; planned: number; hasTimed: boolean; truncated?: number };
};

const nm = vi.hoisted(() => {
  const state = {
    capability: {
      platform: 'web' as 'web' | 'native',
      permission: 'prompt' as 'granted' | 'denied' | 'prompt' | 'unsupported',
      supported: true,
      background: false,
    },
    requestResult: 'granted' as 'granted' | 'denied' | 'prompt' | 'unsupported',
    syncResult: { scheduled: 0, platform: 'web' as 'web' | 'native', permission: 'granted' } as SyncResultMock,
    prefs: { version: 1, notes: false, tasks: false } as {
      version: number;
      notes: boolean;
      tasks: boolean;
      noteTime?: string;
      quietEnabled?: boolean;
      quietStart?: string;
      quietEnd?: string;
    },
    clearSnoozeFails: false,
  };
  const savePrefs = (p: {
    notes?: boolean;
    tasks?: boolean;
    noteTime?: string;
    quietEnabled?: boolean;
    quietStart?: string;
    quietEnd?: string;
  }) => {
    const next: typeof state.prefs = { version: 1, notes: p?.notes === true, tasks: p?.tasks === true };
    if (typeof p?.noteTime === 'string') next.noteTime = p.noteTime;
    if (typeof p?.quietEnabled === 'boolean') next.quietEnabled = p.quietEnabled;
    if (typeof p?.quietStart === 'string') next.quietStart = p.quietStart;
    if (typeof p?.quietEnd === 'string') next.quietEnd = p.quietEnd;
    state.prefs = next;
    return { ...state.prefs };
  };
  return {
    state,
    DEFAULT_NOTE_REMINDER_TIME: '09:00',
    getNotifyCapability: vi.fn(async () => ({ ...state.capability })),
    requestNotifyPermission: vi.fn(async () => state.requestResult),
    rescheduleStoredReminderAlarms: vi.fn(async () => ({
      params: 0,
      pharma: 0,
      strengthSport: false,
      bbAuto: false,
      combat: false,
    })),
    sendTestNotification: vi.fn(async () => true),
    syncDueNotifications: vi.fn(async () => ({ ...state.syncResult })),
    loadFeatureNotifyPrefs: vi.fn(() => ({ ...state.prefs })),
    saveFeatureNotifyPrefs: vi.fn((p) => savePrefs(p)),
    saveFeatureNotifyPrefsChecked: vi.fn((p) => {
      savePrefs(p);
      return true;
    }),
    isMasterNotificationsEnabled: vi.fn(() => false),
    cancelDueNotifications: vi.fn(async () => {}),
    cancelAllUserNotifications: vi.fn(async () => {
      // Мастер OFF снимает все диапазоны через мост (как реальная функция).
      const ids = [42000, 42001, 42002, 42003, 42010, 41000, 41006, 730000, 730049];
      await (globalThis as unknown as { __bmCancel?: (ids: number[]) => Promise<void> }).__bmCancel?.(ids);
      return true;
    }),
    planDueNotifications: vi.fn(() => []),
    NOTIFY_DUE_ID_BASE: 690000,
  };
});

const bm = vi.hoisted(() => ({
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
  cancelScheduledReminders: vi.fn(async (_ids: number[]) => {}),
  registerBackInterceptor: vi.fn(() => () => {}),
  openRestAlarmSettings: vi.fn(async () => true),
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
}));

vi.mock('../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/notifications')>();
  return {
    ...actual,
    ...nm,
    clearNotifySnooze: (key: string, storage?: Storage | null, nowMs?: number) =>
      nm.state.clearSnoozeFails ? false : actual.clearNotifySnooze(key, storage, nowMs),
  };
});
vi.mock('../../core/native-bridge', () => bm);

import { ProfileSettingsTab } from '../screens/ProfileScreen_v2/ProfileSettingsTab';
import { _resetProfileModuleStateForTests, getProfile } from '../../core/profile-manager';
import { getDefaultSettings } from '../../core/types';
import { NOTIFY_SNOOZE_KEY, noteSnoozeKey } from '../../core/notifications';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../engines/coach/coach-notes.engine';

function seedProfile(notificationsEnabled: boolean) {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = notificationsEnabled;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
  _resetProfileModuleStateForTests();
}

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../core/app-platform');
  resetAppPlatformCache();
}

beforeEach(async () => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  seedProfile(false);
  nm.state.capability = { platform: 'web', permission: 'prompt', supported: true, background: false };
  nm.state.requestResult = 'granted';
  nm.state.syncResult = { scheduled: 0, platform: 'web', permission: 'granted' };
  nm.state.prefs = { version: 1, notes: false, tasks: false };
  nm.state.clearSnoozeFails = false;
  nm.getNotifyCapability.mockClear();
  nm.requestNotifyPermission.mockReset().mockImplementation(async () => nm.state.requestResult);
  nm.rescheduleStoredReminderAlarms.mockClear();
  nm.sendTestNotification.mockReset().mockResolvedValue(true);
  nm.syncDueNotifications.mockReset().mockImplementation(async () => ({ ...nm.state.syncResult }));
  nm.loadFeatureNotifyPrefs.mockClear();
  nm.saveFeatureNotifyPrefs.mockClear();
  nm.saveFeatureNotifyPrefsChecked.mockReset();
  nm.saveFeatureNotifyPrefsChecked.mockImplementation((p: Parameters<typeof nm.saveFeatureNotifyPrefs>[0]) => {
    nm.saveFeatureNotifyPrefs(p);
    return true;
  });
  bm.scheduleDailyReminders.mockReset().mockResolvedValue(0);
  bm.scheduleWeeklyReminders.mockReset().mockResolvedValue(0);
  bm.cancelScheduledReminders.mockReset().mockResolvedValue(undefined);
  (globalThis as unknown as { __bmCancel?: (ids: number[]) => Promise<void> }).__bmCancel = async (ids) => {
    await bm.cancelScheduledReminders(ids);
  };
  nm.cancelAllUserNotifications.mockClear();
  bm.openRestAlarmSettings.mockReset().mockResolvedValue(true);
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  await resetPlatform();
});

afterEach(async () => {
  cleanup();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  await resetPlatform();
});

function openNotifications() {
  fireEvent.click(screen.getByText('Уведомления'));
}

describe('секция «Уведомления»', () => {
  it('видна в web/TG, открывается и показывает мастер-переключатель (без 4.4)', () => {
    const { container } = render(<ProfileSettingsTab />);
    expect(screen.queryByText('4.4 Телефон · APK')).toBeNull();
    expect(screen.getByText('Уведомления')).not.toBeNull();
    openNotifications();
    expect(screen.getByRole('switch', { name: 'Уведомления' })).not.toBeNull();
    expect(screen.getByText('Уведомления выключены')).not.toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('initialSection="notifications" раскрывает секцию сразу', () => {
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect(screen.getByRole('switch', { name: 'Уведомления' })).not.toBeNull();
  });

  it('видна и в APK, а в §4.4 карточки напоминаний больше нет (нет дубля)', async () => {
    (window as any).Capacitor = { isNativePlatform: () => true };
    await resetPlatform();
    render(<ProfileSettingsTab />);
    expect(screen.getByText('Уведомления')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /4\.4 Телефон/ }));
    expect(screen.queryByText('Напоминания')).toBeNull();
    // В §4.4 остались только карточки APK (5 шапок), а не напоминания.
    expect(document.querySelectorAll('.native-feature-icon').length).toBeGreaterThanOrEqual(4);
  });

  it('§4.1: единицы измерения вернулись рабочим контролом, мёртвые privacy/штраф убраны', () => {
    render(<ProfileSettingsTab />);
    fireEvent.click(screen.getByRole('button', { name: /4\.1 Системные/ }));
    expect(screen.getByText('Единицы измерения')).not.toBeNull();
    expect(screen.getByText(/Влияет на показ и ввод веса\/роста/)).not.toBeNull();
    expect(screen.queryByText('Приватность')).toBeNull();
    expect(screen.queryByText('Игнорировать штраф без анализов')).toBeNull();
    expect(screen.getByText('Monte Carlo прогонов')).not.toBeNull();
    expect(screen.getByText('Имя пользователя')).not.toBeNull();
  });
});

describe('мастер-переключатель и напоминания', () => {
  it('ON: запрашивает разрешение, ставит напоминания и показывает точное число', async () => {
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.capability = { platform: 'web', permission: 'prompt', supported: true, background: false };
    nm.state.requestResult = 'granted';
    bm.scheduleDailyReminders.mockResolvedValue(1);
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(nm.requestNotifyPermission).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Поставлено напоминаний: 1')).not.toBeNull());
    expect(bm.scheduleDailyReminders).toHaveBeenCalledWith([
      expect.objectContaining({ id: 42000, hour: 7, minute: 30 }),
    ]);
    expect(getProfile().settings.system.notificationsEnabled).toBe(true);
    expect(screen.getByText('работают, пока приложение открыто; фон — в APK')).not.toBeNull();
  });

  it('ON с permission=prompt: после выдачи разрешения syncDue повторяется, статус обновляется без устаревшей ошибки', async () => {
    nm.state.capability = { platform: 'native', permission: 'prompt', supported: true, background: true };
    nm.state.requestResult = 'granted';
    nm.state.prefs = { version: 1, notes: true, tasks: false };
    nm.syncDueNotifications
      .mockImplementationOnce(async () => ({
        scheduled: 0,
        platform: 'native' as const,
        permission: 'prompt' as const,
      }))
      .mockImplementation(async () => ({ scheduled: 1, platform: 'native' as const, permission: 'granted' as const }));
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(nm.requestNotifyPermission).toHaveBeenCalled());
    await waitFor(() => expect(nm.syncDueNotifications.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(screen.getByText('Запланировано напоминаний: 1')).not.toBeNull());
    expect(screen.queryByText('Напоминания не поставлены — нет разрешения')).toBeNull();
  });

  it('ON: другие каналы пересобираются ПОСЛЕ выдачи разрешения (rescheduleStoredReminderAlarms)', async () => {
    nm.state.capability = { platform: 'native', permission: 'prompt', supported: true, background: true };
    let resolvePerm!: (v: 'granted') => void;
    const pending = new Promise<'granted'>((resolve) => {
      resolvePerm = resolve;
    });
    nm.requestNotifyPermission.mockImplementationOnce(() => pending);
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(nm.requestNotifyPermission).toHaveBeenCalled());
    expect(nm.rescheduleStoredReminderAlarms).not.toHaveBeenCalled();

    resolvePerm('granted');
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(1));
  });

  it('ON с отказом в разрешении: другие каналы не пересобираются', async () => {
    nm.state.capability = { platform: 'native', permission: 'prompt', supported: true, background: true };
    nm.state.requestResult = 'denied';
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(screen.getByText('Напоминания не поставлены — нет разрешения')).not.toBeNull());
    expect(nm.rescheduleStoredReminderAlarms).not.toHaveBeenCalled();
  });

  it('OFF: другие каналы не пересобираются (rescheduleStoredReminderAlarms не вызывается)', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'prompt', supported: true, background: true };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(nm.cancelAllUserNotifications).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Уведомления выключены')).not.toBeNull());
    expect(getProfile().settings.system.notificationsEnabled).toBe(false);
    expect(nm.rescheduleStoredReminderAlarms).not.toHaveBeenCalled();
  });

  it('переключение мастера шлёт событие he-notify-master для других карточек', async () => {
    render(<ProfileSettingsTab initialSection="notifications" />);
    const listener = vi.fn();
    window.addEventListener('he-notify-master', listener);
    try {
      fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
      await waitFor(() => expect(listener).toHaveBeenCalled());
    } finally {
      window.removeEventListener('he-notify-master', listener);
    }
  });

  it('свежая установка: включение мастера не тащит демо-дефолты в he_profile_v2', async () => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
    nm.state.capability = { platform: 'web', permission: 'granted', supported: true, background: false };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('he_profile_v2') || '{}').settings?.system?.notificationsEnabled).toBe(
        true,
      ),
    );
    const saved = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(saved.settings.system).toEqual({ notificationsEnabled: true });
    expect(saved.settings.personal).toBeUndefined();
    expect(saved.settings.training).toBeUndefined();
  });

  it('OFF: снимает allReminderIds и честно пишет «Уведомления выключены»', async () => {
    seedProfile(true);
    render(<ProfileSettingsTab initialSection="notifications" />);
    const sw = screen.getByRole('switch', { name: 'Уведомления' });
    expect(sw.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(sw);
    await waitFor(() => expect(bm.cancelScheduledReminders).toHaveBeenCalled());
    const ids = bm.cancelScheduledReminders.mock.calls[0][0] as number[];
    expect(ids).toEqual(expect.arrayContaining([42000, 42001, 42002, 42003, 42010]));
    expect(getProfile().settings.system.notificationsEnabled).toBe(false);
    expect(screen.getByText('Уведомления выключены')).not.toBeNull();
  });

  it('отказ в разрешении: не показывает успех, пишет «разрешите в настройках»', async () => {
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.capability = { platform: 'web', permission: 'denied', supported: true, background: false };
    nm.state.requestResult = 'denied';
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(screen.getByText(/разрешите в настройках/i)).not.toBeNull());
    expect(screen.queryByText(/Поставлено напоминаний/)).toBeNull();
    expect(bm.scheduleDailyReminders).not.toHaveBeenCalled();
  });

  it('schedule вернул 0 → никакого «Поставлено»', async () => {
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.capability = { platform: 'web', permission: 'granted', supported: true, background: false };
    bm.scheduleDailyReminders.mockResolvedValue(0);
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(screen.getByText(/не поставлены|недоступны/i)).not.toBeNull());
    expect(screen.queryByText(/Поставлено напоминаний/)).toBeNull();
  });

  it('native + denied: кнопки «Разрешить» и «Открыть настройки» (через openRestAlarmSettings)', async () => {
    nm.state.capability = { platform: 'native', permission: 'denied', supported: true, background: true };
    nm.state.requestResult = 'denied';
    seedProfile(true);
    render(<ProfileSettingsTab initialSection="notifications" />);

    await waitFor(() => expect(screen.getByText('уведомления приходят в фоне — APK')).not.toBeNull());
    expect(screen.getByRole('button', { name: 'Разрешить' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть настройки' }));
    await waitFor(() => expect(bm.openRestAlarmSettings).toHaveBeenCalled());
  });

  it('web без Notification API → честно «браузер не поддерживает уведомления»', async () => {
    nm.state.capability = { platform: 'web', permission: 'unsupported', supported: false, background: false };
    seedProfile(true);
    render(<ProfileSettingsTab initialSection="notifications" />);
    await waitFor(() => expect(screen.getByText('браузер не поддерживает уведомления')).not.toBeNull());
  });

  it('askPermission после выдачи разрешения пересобирает и разовые напоминания (featureStatus)', async () => {
    nm.state.capability = { platform: 'native', permission: 'denied', supported: true, background: true };
    nm.state.requestResult = 'granted';
    nm.state.prefs = { version: 1, notes: true, tasks: false };
    nm.state.syncResult = { scheduled: 1, platform: 'native', permission: 'granted' };
    seedProfile(true);
    render(<ProfileSettingsTab initialSection="notifications" />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Разрешить' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Разрешить' }));
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Запланировано напоминаний: 1')).not.toBeNull());
  });

  it('возврат из системных настроек Android перечитывает разрешение и пересобирает расписание', async () => {
    nm.state.capability = { platform: 'native', permission: 'denied', supported: true, background: true };
    nm.state.requestResult = 'denied';
    nm.state.prefs = { version: 1, notes: true, tasks: false };
    nm.state.syncResult = { scheduled: 1, platform: 'native', permission: 'granted' };
    seedProfile(true);
    render(<ProfileSettingsTab initialSection="notifications" />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Открыть настройки' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Открыть настройки' }));
    await waitFor(() => expect(bm.openRestAlarmSettings).toHaveBeenCalled());
    expect(nm.syncDueNotifications).not.toHaveBeenCalled();

    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    try {
      nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByText('Запланировано напоминаний: 1')).not.toBeNull());
    } finally {
      if (desc) Object.defineProperty(document, 'visibilityState', desc);
      else delete (document as any).visibilityState;
    }
  });
});

describe('заметки/задачи и тестовое уведомление', () => {
  it('переключатели сохраняют префы и пересобирают расписание', async () => {
    seedProfile(true);
    nm.state.syncResult = { scheduled: 1, platform: 'web', permission: 'granted' };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalledTimes(1));
    expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalledWith({ version: 1, notes: true, tasks: false });
    await waitFor(() => expect(screen.getByText(/Запланировано напоминаний: 1/)).not.toBeNull());

    fireEvent.click(screen.getByRole('switch', { name: 'Задачи календаря' }));
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalledTimes(2));
    expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenLastCalledWith({ version: 1, notes: true, tasks: true });
  });

  it('«Проверить уведомление» использует sendTestNotification и честно сообщает отказ', async () => {
    nm.sendTestNotification.mockResolvedValueOnce(true);
    nm.sendTestNotification.mockResolvedValueOnce(false);
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('button', { name: 'Проверить уведомление' }));
    await waitFor(() => expect(screen.getByText('Тестовое уведомление отправлено')).not.toBeNull());
    expect(nm.sendTestNotification).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Проверить уведомление' }));
    await waitFor(() => expect(screen.getByText(/Уведомление не показано/)).not.toBeNull());
  });

  it('мастер OFF: параметры видны со значениями, но заблокированы и не меняются', () => {
    seedProfile(false);
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: true, times: ['08:00', '13:00', '19:00'] },
        workout: { enabled: true, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.prefs = { version: 1, notes: true, tasks: true, noteTime: '07:30' };
    render(<ProfileSettingsTab initialSection="notifications" />);

    expect(screen.getByRole('switch', { name: 'Уведомления' })).not.toBeDisabled();
    for (const name of [
      'Включить напоминание о взвешивании',
      'Включить напоминания о приёмах пищи',
      'Включить напоминания о тренировках',
      'Заметки со сроком',
      'Задачи календаря',
    ]) {
      const sw = screen.getByRole('switch', { name });
      expect(sw.getAttribute('aria-checked')).toBe('true');
      expect(sw).toBeDisabled();
      expect(sw.getAttribute('aria-disabled')).toBe('true');
    }
    const weighTime = screen.getByLabelText('Время напоминания о взвешивании') as HTMLInputElement;
    expect(weighTime.value).toBe('07:30');
    expect(weighTime).toBeDisabled();
    const noteTime = screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement;
    expect(noteTime.value).toBe('07:30');
    expect(noteTime).toBeDisabled();
    expect(screen.getByLabelText('Тренировка в Пн')).toBeDisabled();
    expect(screen.getByText(/Параметры ниже недоступны/)).not.toBeNull();
    expect(screen.getByText('Уведомления выключены')).not.toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Задачи календаря' }));
    fireEvent.click(screen.getByLabelText('Тренировка в Пн'));
    expect(nm.saveFeatureNotifyPrefsChecked).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('he_reminders_v1') || '{}').workout.days).toEqual([0, 2, 4]);
  });

  it('мастер ON: время заметок настраивается, сохраняется и пересобирает расписание', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '09:00' };
    nm.state.syncResult = { scheduled: 1, platform: 'web', permission: 'granted' };
    render(<ProfileSettingsTab initialSection="notifications" />);

    expect(screen.getByRole('switch', { name: 'Заметки со сроком' })).not.toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Задачи календаря' })).not.toBeDisabled();
    const noteTime = screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement;
    expect(noteTime.value).toBe('09:00');
    expect(noteTime).not.toBeDisabled();
    expect(noteTime.style.minHeight).toBe('44px');

    fireEvent.change(noteTime, { target: { value: '07:30' } });
    await waitFor(() =>
      expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalledWith({
        version: 1,
        notes: true,
        tasks: false,
        noteTime: '07:30',
      }),
    );
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    expect((screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement).value).toBe('07:30');
  });

  it('время заметок показывается только при включённых заметках', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: false, tasks: false };
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect(screen.queryByLabelText('Время напоминания о заметке')).toBeNull();
    expect(screen.queryByText(/Время напоминаний заметок по умолчанию/)).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    await waitFor(() => expect(screen.getByLabelText('Время напоминания о заметке')).not.toBeNull());
  });

  it('время заметок подписано как время по умолчанию (если у заметки не задано своё), 44px/16px', () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '09:00' };
    render(<ProfileSettingsTab initialSection="notifications" />);
    const hint = screen.getByText('Время напоминаний заметок по умолчанию (если у заметки не задано своё)');
    expect(hint.getAttribute('data-note-time-hint')).not.toBeNull();
    const noteTime = screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement;
    expect(noteTime.type).toBe('time');
    expect(noteTime.style.minHeight).toBe('44px');
    expect(noteTime.style.fontSize).toBe('16px');
    expect(noteTime.getAttribute('aria-describedby')).toBe(hint.getAttribute('id'));
  });

  it('напоминания тренера включены: задачи не дублируются, переключатель заблокирован и подписан честно', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: false, tasks: true };
    nm.state.syncResult = { scheduled: 0, platform: 'web', permission: 'granted' };
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    render(<ProfileSettingsTab initialSection="notifications" />);

    const tasksSwitch = screen.getByRole('switch', { name: 'Задачи календаря' });
    expect(tasksSwitch.getAttribute('aria-checked')).toBe('true');
    expect(tasksSwitch).toBeDisabled();
    expect(screen.getByText(/Сейчас задачи напоминает «Неделя» тренера/)).not.toBeNull();
    expect(screen.getByRole('switch', { name: 'Заметки со сроком' })).not.toBeDisabled();
    fireEvent.click(tasksSwitch);
    expect(nm.saveFeatureNotifyPrefsChecked).not.toHaveBeenCalled();

    // При включении заметок sync возвращает 0 — статус честно говорит про канал тренера.
    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    await waitFor(() =>
      expect(screen.getByText(/задачи календаря напоминает «Неделя» тренера — дубли не создаются/i)).not.toBeNull(),
    );
  });

  it('web/TG: напоминания тренера не забирают задачи календаря — переключатель работает, статус не врёт про дубли', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'web', permission: 'granted', supported: true, background: false };
    nm.state.prefs = { version: 1, notes: true, tasks: true };
    nm.state.syncResult = { scheduled: 0, platform: 'web', permission: 'granted' };
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    render(<ProfileSettingsTab initialSection="notifications" />);
    const tasksSwitch = screen.getByRole('switch', { name: 'Задачи календаря' });
    await waitFor(() => expect(tasksSwitch).not.toBeDisabled());
    expect(tasksSwitch.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(/Сейчас задачи напоминает «Неделя» тренера/)).toBeNull();
    expect(screen.getByText('Напомнить в дату и время задачи планера')).not.toBeNull();

    fireEvent.click(tasksSwitch);
    await waitFor(() =>
      expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalledWith(
        expect.objectContaining({ notes: true, tasks: false }),
      ),
    );
    expect(tasksSwitch.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(screen.getByText(/Ближайших напоминаний нет — в браузере/)).not.toBeNull());
    expect(screen.queryByText(/задачи календаря напоминает «Неделя» тренера/i)).toBeNull();

    fireEvent.click(tasksSwitch);
    await waitFor(() =>
      expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenLastCalledWith(
        expect.objectContaining({ notes: true, tasks: true }),
      ),
    );
    await waitFor(() => expect(screen.getByText(/Ближайших напоминаний нет — в браузере/)).not.toBeNull());
    expect(screen.queryByText(/задачи календаря напоминает «Неделя» тренера/i)).toBeNull();
  });

  it('усечение лимита: статус честно предупреждает про dueTruncated и coach.truncated', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: true };
    nm.state.syncResult = {
      scheduled: 3,
      platform: 'native',
      permission: 'granted',
      dueTruncated: 2,
      coach: { scheduled: 1, planned: 2, hasTimed: true, truncated: 1 },
    };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.getByText(
          /Запланировано напоминаний: 3 · Заметки\/задачи: ещё 2 напоминания не поместились в лимит — в план вошли ближайшие/,
        ),
      ).not.toBeNull(),
    );
    expect(
      screen.getByText(/Тренер: в плане 2 из 3, ещё 1 напоминание не попало \(лимит или время уже прошло\)/),
    ).not.toBeNull();
  });

  it('без усечения предупреждения о лимите нет — статус прежний', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: false };
    nm.state.syncResult = { scheduled: 1, platform: 'web', permission: 'granted' };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    await waitFor(() =>
      expect(screen.getByText('Запланировано напоминаний: 1 (пока приложение открыто)')).not.toBeNull(),
    );
    expect(screen.queryByText(/в лимит/)).toBeNull();
    expect(screen.queryByText(/в плане \d+ из \d+/)).toBeNull();
  });

  it('web + scheduled=0 + coach.truncated: копия честно уточняет про браузер', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '09:00' };
    nm.state.syncResult = {
      scheduled: 0,
      platform: 'web',
      permission: 'granted',
      coach: { scheduled: 0, planned: 2, hasTimed: true, truncated: 1 },
    };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.change(screen.getByLabelText('Время напоминания о заметке'), { target: { value: '07:30' } });
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.getByText(
          /Ближайших напоминаний нет — в браузере работают только ближайшие 24 ч, пока приложение открыто · Тренер: в плане канала 2 из 3, ещё 1 напоминание не попало \(лимит или время уже прошло\); в браузере фоновые напоминания не ставятся — только пока приложение открыто/,
        ),
      ).not.toBeNull(),
    );
    expect(screen.queryByText(/Тренер: в плане 2 из 3/)).toBeNull();
  });

  it('web + scheduled=0 + dueTruncated: предупреждение видно в статусе «ближайших нет»', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '09:00' };
    nm.state.syncResult = {
      scheduled: 0,
      platform: 'web',
      permission: 'granted',
      dueTruncated: 2,
    };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.change(screen.getByLabelText('Время напоминания о заметке'), { target: { value: '07:30' } });
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.getByText(
          /Ближайших напоминаний нет — в браузере работают только ближайшие 24 ч, пока приложение открыто · Заметки\/задачи: ещё 2 напоминания не поместились в лимит — в план вошли ближайшие/,
        ),
      ).not.toBeNull(),
    );
  });

  it('склонения хвоста: 21 напоминание «не поместилось», 5 «не попали»', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: true, tasks: true };
    nm.state.syncResult = {
      scheduled: 1,
      platform: 'web',
      permission: 'granted',
      dueTruncated: 21,
      coach: { scheduled: 0, planned: 20, hasTimed: true, truncated: 5 },
    };
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Заметки со сроком' }));
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.getByText(
          /Запланировано напоминаний: 1 \(пока приложение открыто\) · Заметки\/задачи: ещё 21 напоминание не поместилось в лимит — в план вошли ближайшие · Тренер: в плане канала 20 из 25, ещё 5 напоминаний не попали \(лимит или время уже прошло\); в браузере фоновые напоминания не ставятся — только пока приложение открыто/,
        ),
      ).not.toBeNull(),
    );
  });
});

describe('тихие часы и другие каналы', () => {
  it('мастер ON: тихие часы включаются, время 44px сохраняется и пересобирает расписание', async () => {
    seedProfile(true);
    nm.state.prefs = {
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '09:00',
      quietEnabled: false,
      quietStart: '22:00',
      quietEnd: '08:00',
    };
    nm.state.syncResult = { scheduled: 1, platform: 'native', permission: 'granted' };
    render(<ProfileSettingsTab initialSection="notifications" />);

    const quietSwitch = screen.getByRole('switch', { name: 'Тихие часы' });
    expect(quietSwitch.getAttribute('aria-checked')).toBe('false');
    expect(quietSwitch).not.toBeDisabled();
    const start = screen.getByLabelText('Начало тихих часов') as HTMLInputElement;
    const end = screen.getByLabelText('Конец тихих часов') as HTMLInputElement;
    expect(start.type).toBe('time');
    expect(end.type).toBe('time');
    expect(start.value).toBe('22:00');
    expect(end.value).toBe('08:00');
    expect(start.style.minHeight).toBe('44px');
    expect(end.style.minHeight).toBe('44px');

    fireEvent.click(quietSwitch);
    await waitFor(() =>
      expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalledWith({
        version: 1,
        notes: true,
        tasks: false,
        noteTime: '09:00',
        quietEnabled: true,
        quietStart: '22:00',
        quietEnd: '08:00',
      }),
    );
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    expect(screen.getByRole('switch', { name: 'Тихие часы' }).getAttribute('aria-checked')).toBe('true');
    // Смена тихих часов пересобирает уже поставленные легаси-каналы (параметры/фарма/…).
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Начало тихих часов'), { target: { value: '23:00' } });
    await waitFor(() =>
      expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenLastCalledWith({
        version: 1,
        notes: true,
        tasks: false,
        noteTime: '09:00',
        quietEnabled: true,
        quietStart: '23:00',
        quietEnd: '08:00',
      }),
    );
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText('Конец тихих часов'), { target: { value: '07:30' } });
    await waitFor(() =>
      expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenLastCalledWith({
        version: 1,
        notes: true,
        tasks: false,
        noteTime: '09:00',
        quietEnabled: true,
        quietStart: '23:00',
        quietEnd: '07:30',
      }),
    );
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(3));
    expect((screen.getByLabelText('Начало тихих часов') as HTMLInputElement).value).toBe('23:00');
    expect((screen.getByLabelText('Конец тихих часов') as HTMLInputElement).value).toBe('07:30');
    expect(nm.syncDueNotifications.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('мастер OFF: тихие часы видны, но переключатель и время заблокированы', () => {
    seedProfile(false);
    nm.state.prefs = {
      version: 1,
      notes: true,
      tasks: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    };
    render(<ProfileSettingsTab initialSection="notifications" />);

    const quietSwitch = screen.getByRole('switch', { name: 'Тихие часы' });
    expect(quietSwitch.getAttribute('aria-checked')).toBe('true');
    expect(quietSwitch).toBeDisabled();
    const start = screen.getByLabelText('Начало тихих часов') as HTMLInputElement;
    const end = screen.getByLabelText('Конец тихих часов') as HTMLInputElement;
    expect(start.value).toBe('22:00');
    expect(end.value).toBe('08:00');
    expect(start).toBeDisabled();
    expect(end).toBeDisabled();
    expect(start.style.minHeight).toBe('44px');
    fireEvent.click(quietSwitch);
    fireEvent.change(start, { target: { value: '23:00' } });
    expect(nm.saveFeatureNotifyPrefsChecked).not.toHaveBeenCalled();
  });

  it('другие каналы: честная сводка по хранилищам, только чтение и подсказка где управлять', () => {
    seedProfile(true);
    localStorage.setItem('he_pharma_remind_v1', JSON.stringify({ enabled: true, time: '08:30', days: [0, 2, 4] }));
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '08:00', smartEnabled: true, smartTime: '20:00' }),
    );
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([{ id: 's1', substance: 'Тестостерон', dose: '100 мг', daysOfWeek: [3], active: true }]),
    );
    localStorage.setItem(
      'he_coach_lab_orders',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'l1',
            athleteId: 'a1',
            markers: [{ code: 'ALT', name: 'АЛТ' }],
            dueDate: '2020-01-01',
            comment: '',
            createdAt: '',
            updatedAt: '',
            doneAt: null,
          },
          {
            id: 'l2',
            athleteId: 'a1',
            markers: [{ code: 'LDL', name: 'ЛПНП' }],
            dueDate: '2999-01-01',
            comment: '',
            createdAt: '',
            updatedAt: '',
            doneAt: null,
          },
        ],
      }),
    );
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    localStorage.setItem('he_ss_reminder_ids_v1', JSON.stringify([640000, 640001]));
    render(<ProfileSettingsTab initialSection="notifications" />);

    expect(screen.getByText(/В настройках включены: 3 дн\. в 08:30/)).not.toBeNull();
    expect(screen.getByText(/Включено: 2 \(08:00, 20:00\)/)).not.toBeNull();
    expect(screen.getByText(/Активных пунктов: 1/)).not.toBeNull();
    expect(screen.getByText(/Открыто: 2 · просрочено: 1/)).not.toBeNull();
    expect(screen.getByText(/Задачи тренера \(«Неделя»\)/)).not.toBeNull();
    expect(screen.getByText(/Запланировано напоминаний: 2/)).not.toBeNull();
    expect(screen.getByText(/управление в разделе «Фарма»/)).not.toBeNull();
    // Это только статусы, а не обманчивые кнопки-ссылки.
    expect(screen.queryByRole('button', { name: /Фарма|БАДы|Тренер|силового плана/ })).toBeNull();
  });
});

describe('честность записи префов напоминаний (квота)', () => {
  it('сбой setItem для префов взвешивания: ошибка видна, состояние не притворяется сохранённым', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'web', permission: 'granted', supported: true, background: false };
    render(<ProfileSettingsTab initialSection="notifications" />);
    const sw = screen.getByRole('switch', { name: 'Включить напоминание о взвешивании' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(sw);
      await waitFor(() =>
        expect(screen.getByText('Не удалось сохранить настройки напоминаний — изменения не сохранены')).not.toBeNull(),
      );
      expect(
        screen.getByRole('switch', { name: 'Включить напоминание о взвешивании' }).getAttribute('aria-checked'),
      ).toBe('false');
      expect(localStorage.getItem('he_reminders_v1')).toBeNull();
      expect(bm.scheduleDailyReminders).not.toHaveBeenCalled();
      expect(bm.scheduleWeeklyReminders).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('сбой setItem при смене времени напоминания: значение остаётся прежним, ошибка видна', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'web', permission: 'granted', supported: true, background: false };
    render(<ProfileSettingsTab initialSection="notifications" />);
    const input = screen.getByLabelText('Время напоминания о взвешивании') as HTMLInputElement;
    expect(input.value).toBe('08:00');
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.change(input, { target: { value: '06:15' } });
      await waitFor(() =>
        expect(screen.getByText('Не удалось сохранить настройки напоминаний — изменения не сохранены')).not.toBeNull(),
      );
      expect((screen.getByLabelText('Время напоминания о взвешивании') as HTMLInputElement).value).toBe('08:00');
      expect(localStorage.getItem('he_reminders_v1')).toBeNull();
      expect(bm.scheduleDailyReminders).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('сбой записи префов функций: заметки не включаются, расписание не пересобирается, ошибка видна', async () => {
    seedProfile(true);
    nm.state.prefs = { version: 1, notes: false, tasks: false };
    render(<ProfileSettingsTab initialSection="notifications" />);
    const sw = screen.getByRole('switch', { name: 'Заметки со сроком' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    nm.saveFeatureNotifyPrefsChecked.mockReturnValueOnce(false);
    fireEvent.click(sw);
    await waitFor(() =>
      expect(screen.getByText('Не удалось сохранить параметры напоминаний — изменения не сохранены')).not.toBeNull(),
    );
    expect(screen.getByRole('switch', { name: 'Заметки со сроком' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByLabelText('Время напоминания о заметке')).toBeNull();
    expect(nm.syncDueNotifications).not.toHaveBeenCalled();
  });

  it('сбой записи при смене времени заметки и тихих часов: значения остаются прежними', async () => {
    seedProfile(true);
    nm.state.prefs = {
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '09:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    };
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect((screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement).value).toBe('09:00');

    nm.saveFeatureNotifyPrefsChecked.mockReturnValueOnce(false);
    fireEvent.change(screen.getByLabelText('Время напоминания о заметке'), { target: { value: '07:30' } });
    await waitFor(() =>
      expect(screen.getByText('Не удалось сохранить параметры напоминаний — изменения не сохранены')).not.toBeNull(),
    );
    expect((screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement).value).toBe('09:00');

    nm.saveFeatureNotifyPrefsChecked.mockReturnValueOnce(false);
    fireEvent.change(screen.getByLabelText('Начало тихих часов'), { target: { value: '23:15' } });
    await waitFor(() => expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalledTimes(2));
    expect((screen.getByLabelText('Начало тихих часов') as HTMLInputElement).value).toBe('22:00');

    nm.saveFeatureNotifyPrefsChecked.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Тихие часы' }));
    await waitFor(() => expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalledTimes(3));
    expect(screen.getByRole('switch', { name: 'Тихие часы' }).getAttribute('aria-checked')).toBe('true');
    expect(nm.syncDueNotifications).not.toHaveBeenCalled();
    expect(nm.rescheduleStoredReminderAlarms).not.toHaveBeenCalled();
  });
});

describe('обновление префов из хранилища (storage / focus / visibilitychange)', () => {
  it('storage-событие перечитывает префы и настройку тренера — coachOwnsTasks не залипает', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: false, tasks: false };
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect(screen.getByRole('switch', { name: 'Задачи календаря' })).not.toBeDisabled();
    expect(screen.queryByText(/Сейчас задачи напоминает «Неделя» тренера/)).toBeNull();

    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '06:45' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '08:20' };
    fireEvent(window, new Event('storage'));

    await waitFor(() => expect(screen.getByRole('switch', { name: 'Задачи календаря' })).toBeDisabled());
    expect(screen.getByText(/Сейчас задачи напоминает «Неделя» тренера/)).not.toBeNull();
    expect(screen.getByRole('switch', { name: 'Задачи календаря' }).getAttribute('aria-disabled')).toBe('true');
    expect((screen.getByLabelText('Время напоминания о взвешивании') as HTMLInputElement).value).toBe('06:45');
    expect(screen.getByRole('switch', { name: 'Заметки со сроком' }).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement).value).toBe('08:20');
  });

  it('focus перечитывает префы и выключение напоминаний тренера возвращает переключатель задач', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: false, tasks: true };
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect(screen.getByRole('switch', { name: 'Задачи календаря' })).toBeDisabled();
    expect(screen.getByText(/Сейчас задачи напоминает «Неделя» тренера/)).not.toBeNull();

    localStorage.setItem('he_coach_reminders', JSON.stringify({ version: 1, enabled: false, enabledAt: null }));
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '06:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.prefs = { version: 1, notes: true, tasks: true, noteTime: '07:15' };
    fireEvent(window, new Event('focus'));

    await waitFor(() => expect(screen.getByRole('switch', { name: 'Задачи календаря' })).not.toBeDisabled());
    expect(screen.queryByText(/Сейчас задачи напоминает «Неделя» тренера/)).toBeNull();
    expect(screen.getByText('Напомнить в дату и время задачи планера')).not.toBeNull();
    expect((screen.getByLabelText('Время напоминания о взвешивании') as HTMLInputElement).value).toBe('06:30');
    expect(screen.getByRole('switch', { name: 'Заметки со сроком' }).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement).value).toBe('07:15');
  });

  it('visibilitychange: hidden не перечитывает, visible обновляет префы и coachOwnsTasks', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: false, tasks: false };
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect(screen.getByRole('switch', { name: 'Задачи календаря' })).toBeDisabled();

    localStorage.setItem('he_coach_reminders', JSON.stringify({ version: 1, enabled: false, enabledAt: null }));
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '06:50' };
    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    try {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      fireEvent(document, new Event('visibilitychange'));
      expect(screen.getByRole('switch', { name: 'Задачи календаря' })).toBeDisabled();
      expect(screen.getByRole('switch', { name: 'Заметки со сроком' }).getAttribute('aria-checked')).toBe('false');

      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      fireEvent(document, new Event('visibilitychange'));
      await waitFor(() => expect(screen.getByRole('switch', { name: 'Задачи календаря' })).not.toBeDisabled());
      expect(screen.getByRole('switch', { name: 'Заметки со сроком' }).getAttribute('aria-checked')).toBe('true');
      expect((screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement).value).toBe('06:50');
    } finally {
      if (desc) Object.defineProperty(document, 'visibilityState', desc);
      else delete (document as any).visibilityState;
    }
  });

  it('снимает слушатели storage/focus/visibilitychange при размонтировании', () => {
    seedProfile(true);
    const winRemove = vi.spyOn(window, 'removeEventListener');
    const docRemove = vi.spyOn(document, 'removeEventListener');
    try {
      const { unmount } = render(<ProfileSettingsTab initialSection="notifications" />);
      unmount();
      expect(winRemove).toHaveBeenCalledWith('storage', expect.any(Function));
      expect(winRemove).toHaveBeenCalledWith('focus', expect.any(Function));
      expect(docRemove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    } finally {
      winRemove.mockRestore();
      docRemove.mockRestore();
    }
  });
});

describe('вводы времени напоминаний и тихих часов', () => {
  it('type=time, 44px/16px, без нативных checkbox/select', () => {
    seedProfile(true);
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: true, times: ['08:00', '13:00', '19:00'] },
        workout: { enabled: true, time: '18:00', days: [0, 2, 4] },
      }),
    );
    nm.state.prefs = {
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '09:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    };
    const { container } = render(<ProfileSettingsTab initialSection="notifications" />);
    const labels = [
      'Время напоминания о взвешивании',
      'Время: Завтрак',
      'Время: Обед',
      'Время: Ужин',
      'Время напоминания о тренировке',
      'Время напоминания о заметке',
      'Начало тихих часов',
      'Конец тихих часов',
    ];
    for (const label of labels) {
      const input = screen.getByLabelText(label) as HTMLInputElement;
      expect(input.type, label).toBe('time');
      expect(input.style.minHeight, label).toBe('44px');
      expect(input.style.fontSize, label).toBe('16px');
      expect(input.style.outline, label).not.toBe('none');
    }
    const card = container.querySelector('[aria-label="Напоминания"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelector('select')).toBeNull();
    expect(card.querySelector('input[type="checkbox"]')).toBeNull();
    const masterSwitch = screen.getByRole('switch', { name: 'Уведомления' });
    expect(masterSwitch.style.minHeight).toBe('44px');
  });
});

describe('Очистить дневники', () => {
  it('чистит все дневниковые ключи, черновики и снимает напоминания', async () => {
    const { toastStore } = await import('../../core/toast');
    const toasts: { type?: string; message: string }[] = [];
    const unsubToasts = toastStore.subscribe((t) => toasts.push(t));
    const keys = [
      'he_weight_log',
      'he_bp_diary',
      'he_sleep_diary',
      'he_injection_diary',
      'he_injection_schedule',
      'he_health_diary',
      'he_cardio_sessions',
      'he_symptoms_diary',
      'he_pain_diary',
      'he_neuro_diary',
      'he_acne_diary',
      'he_hemato_diary',
      'he_sleep_goals',
      'he_diary_goals',
      'he_bp_alerts_dismissed',
      'he_reminders_v1',
      'he_pharma_remind_v1',
      'he_weight_log_archive',
      'he_notify_prefs_v1',
      'he_notify_due_ids_v1',
      'he_studio_reminder_ids_v1',
      'he_protocol_reminder_ids_v1',
      'he_combat_reminder_ids_v1',
      'he_combat_reminder_settings_v1',
      'he_combat_reminder_schedule_v1',
    ];
    for (const k of keys) localStorage.setItem(k, '[]');
    // Разовые напоминания заметок/задач (690000+): id должны уйти в отмену,
    // даже если ключ с ними уже удалён синхронно в цикле очистки.
    localStorage.setItem('he_notify_due_ids_v1', JSON.stringify([690000, 690001]));
    localStorage.setItem('he_studio_reminder_ids_v1', JSON.stringify([770000, 770001]));
    localStorage.setItem('he_protocol_reminder_ids_v1', JSON.stringify([780000]));
    localStorage.setItem('he_combat_reminder_ids_v1', JSON.stringify([660000, 660001]));
    localStorage.setItem('he_draft_weight', '{"kg":80}');
    sessionStorage.setItem('he_draft_sleep', '{"hours":7}');
    localStorage.setItem('he_other_key', 'keep');
    const { memoryStore } = await import('../../engines/weight-photo-store');
    memoryStore.set('2026-12-01', { photos: ['data:image/jpeg;base64,AAA'], updatedAt: Date.now() });

    try {
      render(<ProfileSettingsTab />);
      fireEvent.click(screen.getByRole('button', { name: /4\.3 Сброс/ }));
      fireEvent.click(screen.getByText('Очистить дневники'));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить дневники' }));

      await waitFor(() => {
        for (const k of keys) expect(localStorage.getItem(k), k).toBeNull();
      });
      expect(localStorage.getItem('he_draft_weight')).toBeNull();
      expect(sessionStorage.getItem('he_draft_sleep')).toBeNull();
      expect(localStorage.getItem('he_other_key')).toBe('keep');
      await waitFor(() =>
        expect(toasts.some((t) => t.type === 'success' && /напоминания/i.test(t.message))).toBe(true),
      );

      await waitFor(() => expect(nm.cancelAllUserNotifications).toHaveBeenCalled());
      expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith([690000, 690001], [], {
        studio: [770000, 770001],
        protocol: [780000],
        combat: [660000, 660001],
      });
      await waitFor(() => expect(bm.cancelScheduledReminders).toHaveBeenCalled());
      const ids = bm.cancelScheduledReminders.mock.calls[0][0] as number[];
      expect(ids).toEqual(expect.arrayContaining([42000, 42010, 41000, 41006]));
      await waitFor(() => expect(memoryStore.size).toBe(0));
    } finally {
      memoryStore.clear();
      unsubToasts();
    }
  });
});

describe('надёжность отмены и применение префов на маунте', () => {
  it('мастер ON: открытие карточки применяет сохранённые параметры (42000+)', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'web', permission: 'granted', supported: true, background: false };
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    bm.scheduleDailyReminders.mockResolvedValue(1);
    render(<ProfileSettingsTab initialSection="notifications" />);

    await waitFor(() =>
      expect(bm.scheduleDailyReminders).toHaveBeenCalledWith([
        expect.objectContaining({ id: 42000, hour: 7, minute: 30 }),
      ]),
    );
    expect(bm.cancelScheduledReminders).toHaveBeenCalledWith(
      expect.arrayContaining([42000, 42001, 42002, 42003, 42010]),
    );
  });

  it('OFF: сбой отмены (reject) показывает честную ошибку вместо «выключены», повтор отмены работает', async () => {
    seedProfile(true);
    render(<ProfileSettingsTab initialSection="notifications" />);
    expect(screen.getByRole('switch', { name: 'Уведомления' }).getAttribute('aria-checked')).toBe('true');

    nm.cancelAllUserNotifications.mockRejectedValueOnce(new Error('cancel failed'));
    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));

    await waitFor(() => expect(screen.getByText(/Не удалось снять старые напоминания/)).not.toBeNull());
    expect(screen.queryByText('Уведомления выключены')).toBeNull();
    expect(getProfile().settings.system.notificationsEnabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Повторить отмену' }));
    await waitFor(() => expect(screen.getByText('Уведомления выключены')).not.toBeNull());
    expect(screen.queryByText(/Не удалось снять старые напоминания/)).toBeNull();
  });

  it('OFF: cancelAllUserNotifications вернул false — тоже ошибка, а не успех', async () => {
    seedProfile(true);
    nm.cancelAllUserNotifications.mockResolvedValueOnce(false);
    render(<ProfileSettingsTab initialSection="notifications" />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));

    await waitFor(() => expect(screen.getByText(/Не удалось снять старые напоминания/)).not.toBeNull());
    expect(screen.queryByText('Уведомления выключены')).toBeNull();
  });
});

describe('смена глобального времени заметок — очистка осиротевших snooze', () => {
  function localToday(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function seedNoteForSnooze(due: string) {
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      { title: 'Заметка со snooze', dueAt: due, remindTime: null },
      { id: 'n1', now: '2026-12-19T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, notes);
  }

  it('noteTime 08:00 → 04:00: старые time-keyed/чужие note-ключи снимаются, legacy и task-ключи живы', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '08:00' };
    const due = localToday();
    seedNoteForSnooze(due);
    const future = Date.now() + 3_600_000;
    const oldKey = noteSnoozeKey('n1', due, '08:00');
    const newKey = noteSnoozeKey('n1', due, '04:00');
    const legacy = noteSnoozeKey('n1', due);
    const ghost = noteSnoozeKey('ghost', due, '08:00');
    const taskKey = `task:t1:${due}:09:00`;
    localStorage.setItem(
      NOTIFY_SNOOZE_KEY,
      JSON.stringify({ [oldKey]: future, [newKey]: future, [legacy]: future, [ghost]: future, [taskKey]: future }),
    );
    render(<ProfileSettingsTab initialSection="notifications" />);
    const input = screen.getByLabelText('Время напоминания о заметке') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '04:00' } });

    await waitFor(() => expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalled());
    await waitFor(() => {
      const raw = JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}') as Record<string, number>;
      expect(raw[oldKey]).toBeUndefined();
      expect(raw[ghost]).toBeUndefined();
      expect(raw[newKey]).toBe(future);
      expect(raw[legacy]).toBe(future);
      expect(raw[taskKey]).toBe(future);
    });
  });

  it('сбой clearNotifySnooze: честная ошибка, noteTime применён, старый ключ не удалён молча', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '08:00' };
    nm.state.syncResult = { scheduled: 0, platform: 'native', permission: 'granted' };
    nm.state.clearSnoozeFails = true;
    const due = localToday();
    seedNoteForSnooze(due);
    const future = Date.now() + 3_600_000;
    const oldKey = noteSnoozeKey('n1', due, '08:00');
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify({ [oldKey]: future }));
    render(<ProfileSettingsTab initialSection="notifications" />);
    fireEvent.change(screen.getByLabelText('Время напоминания о заметке'), { target: { value: '04:00' } });

    await waitFor(() => expect(nm.saveFeatureNotifyPrefsChecked).toHaveBeenCalled());
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalled());
    // Ошибка очистки не затирается статусом синка — остаётся видна человеку.
    await waitFor(() => expect(screen.getByText(/Не удалось убрать устаревшее отложенное напоминание/)).not.toBeNull());
    const raw = JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}') as Record<string, number>;
    expect(raw[oldKey]).toBe(future);
  });

  it('сбой чтения snooze при смене времени: честная ошибка, noteTime применён', async () => {
    seedProfile(true);
    nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
    nm.state.prefs = { version: 1, notes: true, tasks: false, noteTime: '08:00' };
    nm.state.syncResult = { scheduled: 0, platform: 'native', permission: 'granted' };
    const due = localToday();
    seedNoteForSnooze(due);
    const future = Date.now() + 3_600_000;
    const oldKey = noteSnoozeKey('n1', due, '08:00');
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify({ [oldKey]: future }));
    const realGet = localStorage.getItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === NOTIFY_SNOOZE_KEY) throw new Error('storage blocked');
      return realGet(key);
    });
    try {
      render(<ProfileSettingsTab initialSection="notifications" />);
      fireEvent.change(screen.getByLabelText('Время напоминания о заметке'), { target: { value: '04:00' } });
      await waitFor(() =>
        expect(screen.getByText(/Не удалось убрать устаревшее отложенное напоминание/)).not.toBeNull(),
      );
    } finally {
      spy.mockRestore();
    }
    const raw = JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}') as Record<string, number>;
    expect(raw[oldKey]).toBe(future);
  });
});
