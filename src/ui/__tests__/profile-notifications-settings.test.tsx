/**
 * profile-notifications-settings.test.tsx — «Уведомления» в настройках:
 * секция видна и в web/TG, и в APK; мастер синхронизирован с профилем;
 * разрешения/статусы честные; параметры ставятся и снимаются; заметки/задачи
 * пересобирают расписание; «Очистить дневники» чистит все ключи и напоминания.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const nm = vi.hoisted(() => {
  const state = {
    capability: {
      platform: 'web' as 'web' | 'native',
      permission: 'prompt' as 'granted' | 'denied' | 'prompt' | 'unsupported',
      supported: true,
      background: false,
    },
    requestResult: 'granted' as 'granted' | 'denied' | 'prompt' | 'unsupported',
    syncResult: { scheduled: 0, platform: 'web' as 'web' | 'native', permission: 'granted' },
    prefs: { version: 1, notes: false, tasks: false },
  };
  return {
    state,
    getNotifyCapability: vi.fn(async () => ({ ...state.capability })),
    requestNotifyPermission: vi.fn(async () => state.requestResult),
    sendTestNotification: vi.fn(async () => true),
    syncDueNotifications: vi.fn(async () => ({ ...state.syncResult })),
    loadFeatureNotifyPrefs: vi.fn(() => ({ ...state.prefs })),
    saveFeatureNotifyPrefs: vi.fn((p: { notes?: boolean; tasks?: boolean }) => {
      state.prefs = { version: 1, notes: p?.notes === true, tasks: p?.tasks === true };
      return { ...state.prefs };
    }),
    isMasterNotificationsEnabled: vi.fn(() => false),
    cancelDueNotifications: vi.fn(async () => {}),
    cancelAllUserNotifications: vi.fn(async () => {
      // Мастер OFF снимает все диапазоны через мост (как реальная функция).
      const ids = [42000, 42001, 42002, 42003, 42010, 41000, 41006, 730000, 730049];
      await (globalThis as unknown as { __bmCancel?: (ids: number[]) => Promise<void> }).__bmCancel?.(ids);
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
  cancelScheduledReminders: vi.fn(async () => {}),
  openRestAlarmSettings: vi.fn(async () => true),
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
}));

vi.mock('../../core/notifications', () => nm);
vi.mock('../../core/native-bridge', () => bm);

import { ProfileSettingsTab } from '../screens/ProfileScreen_v2/ProfileSettingsTab';
import { _resetProfileModuleStateForTests, getProfile } from '../../core/profile-manager';
import { getDefaultSettings } from '../../core/types';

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
  nm.getNotifyCapability.mockClear();
  nm.requestNotifyPermission.mockClear();
  nm.sendTestNotification.mockReset().mockResolvedValue(true);
  nm.syncDueNotifications.mockClear();
  nm.loadFeatureNotifyPrefs.mockClear();
  nm.saveFeatureNotifyPrefs.mockClear();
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

  it('§4.1: мёртвые контролы убраны, Monte Carlo и имя на месте', () => {
    render(<ProfileSettingsTab />);
    fireEvent.click(screen.getByRole('button', { name: /4\.1 Системные/ }));
    expect(screen.queryByText('Единицы измерения')).toBeNull();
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
    expect(nm.saveFeatureNotifyPrefs).toHaveBeenCalledWith({ version: 1, notes: true, tasks: false });
    await waitFor(() => expect(screen.getByText(/Запланировано напоминаний: 1/)).not.toBeNull());

    fireEvent.click(screen.getByRole('switch', { name: 'Задачи календаря' }));
    await waitFor(() => expect(nm.syncDueNotifications).toHaveBeenCalledTimes(2));
    expect(nm.saveFeatureNotifyPrefs).toHaveBeenLastCalledWith({ version: 1, notes: true, tasks: true });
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
});

describe('Очистить дневники', () => {
  it('чистит все дневниковые ключи, черновики и снимает напоминания', async () => {
    const confirmSpy = vi.fn(() => true);
    const alertSpy = vi.fn();
    vi.stubGlobal('confirm', confirmSpy);
    vi.stubGlobal('alert', alertSpy);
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
    ];
    for (const k of keys) localStorage.setItem(k, '[]');
    // Разовые напоминания заметок/задач (690000+): id должны уйти в отмену,
    // даже если ключ с ними уже удалён синхронно в цикле очистки.
    localStorage.setItem('he_notify_due_ids_v1', JSON.stringify([690000, 690001]));
    localStorage.setItem('he_draft_weight', '{"kg":80}');
    sessionStorage.setItem('he_draft_sleep', '{"hours":7}');
    localStorage.setItem('he_other_key', 'keep');
    const { memoryStore } = await import('../../engines/weight-photo-store');
    memoryStore.set('2026-12-01', { photos: ['data:image/jpeg;base64,AAA'], updatedAt: Date.now() });

    try {
      render(<ProfileSettingsTab />);
      fireEvent.click(screen.getByRole('button', { name: /4\.3 Сброс/ }));
      fireEvent.click(screen.getByText('Очистить дневники'));

      expect(confirmSpy).toHaveBeenCalled();
      for (const k of keys) expect(localStorage.getItem(k), k).toBeNull();
      expect(localStorage.getItem('he_draft_weight')).toBeNull();
      expect(sessionStorage.getItem('he_draft_sleep')).toBeNull();
      expect(localStorage.getItem('he_other_key')).toBe('keep');
      expect(String(alertSpy.mock.calls[0]?.[0])).toMatch(/напоминания/i);

      await waitFor(() => expect(nm.cancelAllUserNotifications).toHaveBeenCalled());
      expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith([690000, 690001]);
      await waitFor(() => expect(bm.cancelScheduledReminders).toHaveBeenCalled());
      const ids = bm.cancelScheduledReminders.mock.calls[0][0] as number[];
      expect(ids).toEqual(expect.arrayContaining([42000, 42010, 41000, 41006]));
      await waitFor(() => expect(memoryStore.size).toBe(0));
    } finally {
      memoryStore.clear();
      vi.unstubAllGlobals();
    }
  });
});
