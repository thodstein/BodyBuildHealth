/**
 * profile-settings-honesty.test.tsx — настройки профиля без нативных
 * confirm()/alert(): подтверждения через app-style диалог, статус через
 * toastStore, честный сброс (только профиль+снимки), полный набор ключей
 * «Очистить дневники» и защита от повторного запуска экспорта.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const nm = vi.hoisted(() => ({
  cancelAllUserNotifications: vi.fn(async (...args: unknown[]) => {
    const opts = args[2] as { preserveState?: boolean } | undefined;
    if (opts?.preserveState === true) return true;
    // Полная отмена («выключить всё») гасит настройку тренера и чистит tracked-ключи;
    // cancel-only режим (preserveState) их не трогает.
    try {
      localStorage.setItem('he_coach_reminders', JSON.stringify({ version: 1, enabled: false, enabledAt: null }));
      localStorage.removeItem('he_notify_due_ids_v1');
      localStorage.removeItem('he_ss_reminder_ids_v1');
    } catch {
      /* ignore */
    }
    return true;
  }),
  rescheduleStoredReminderAlarms: vi.fn(async () => ({ params: 0, pharma: 0, strengthSport: false })),
  getNotifyCapability: vi.fn(async () => ({
    platform: 'web',
    permission: 'prompt',
    supported: true,
    background: false,
  })),
  requestNotifyPermission: vi.fn(async () => 'prompt'),
  sendTestNotification: vi.fn(async () => false),
  syncDueNotifications: vi.fn(async () => ({ scheduled: 0, platform: 'web', permission: 'prompt' })),
  loadFeatureNotifyPrefs: vi.fn(() => ({ version: 1, notes: false, tasks: false })),
  saveFeatureNotifyPrefs: vi.fn((p: { notes?: boolean; tasks?: boolean }) => ({
    version: 1,
    notes: p?.notes === true,
    tasks: p?.tasks === true,
  })),
  isMasterNotificationsEnabled: vi.fn(() => false),
  cancelDueNotifications: vi.fn(async () => {}),
  planDueNotifications: vi.fn(() => []),
  NOTIFY_DUE_ID_BASE: 690000,
}));

const photoMock = vi.hoisted(() => ({ failClear: false }));
const backupMock = vi.hoisted(() => ({
  parseBackup: vi.fn(),
  describeBackup: vi.fn(),
  importBackup: vi.fn(),
  backupFile: vi.fn(),
}));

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
  registerBackInterceptor: vi.fn(() => () => {}),
}));

vi.mock('../../../../core/notifications', () => nm);
vi.mock('../../../../core/native-bridge', () => bm);
vi.mock('../../../../core/data-backup', () => backupMock);
vi.mock('../../../../engines/weight-photo-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/weight-photo-store')>();
  return {
    ...actual,
    clearAllWeightPhotos: async () => {
      if (photoMock.failClear) throw new Error('idb failed');
      return actual.clearAllWeightPhotos();
    },
  };
});
vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async () => 'saved'),
  copyOrShareText: vi.fn(async () => 'copied'),
  shareOutcomeLabel: (o: string) => `outcome:${o}`,
}));

import { ProfileSettingsTab } from '../ProfileSettingsTab';
import { saveTextFileApk } from '../../../../core/apk-share';
import { toastStore, type Toast } from '../../../../core/toast';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { getDefaultSettings } from '../../../../core/types';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

const VALID_PROFILE = JSON.stringify({ name: 'Импорт', settings: { system: { mcRuns: 500 } } });

describe('ProfileSettingsTab — честный UX и замена confirm/alert', () => {
  let toasts: Toast[] = [];
  let unsubscribe: (() => void) | null = null;
  let createdInputs: HTMLInputElement[] = [];
  let originalCreate: typeof document.createElement;
  let reloadMock: ReturnType<typeof vi.fn>;
  let originalLocation: Location;

  beforeEach(() => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    memoryStore.clear();
    toasts = [];
    unsubscribe = toastStore.subscribe((t) => toasts.push(t));
    createdInputs = [];
    photoMock.failClear = false;
    backupMock.parseBackup.mockReset();
    backupMock.describeBackup.mockReset();
    backupMock.importBackup.mockReset();
    nm.rescheduleStoredReminderAlarms.mockClear();
    nm.cancelAllUserNotifications.mockClear();
    vi.mocked(saveTextFileApk).mockReset();
    vi.mocked(saveTextFileApk).mockResolvedValue('saved');
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native confirm() не должен вызываться');
    });
    originalLocation = window.location;
    reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: reloadMock },
    });
    originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string, ...rest: unknown[]) => {
      const el = (originalCreate as unknown as (t: string, ...r: unknown[]) => HTMLElement)(tag, ...rest);
      if (tag === 'input') createdInputs.push(el as HTMLInputElement);
      return el;
    }) as unknown as typeof document.createElement);
  });

  afterEach(() => {
    cleanup();
    unsubscribe?.();
    unsubscribe = null;
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    memoryStore.clear();
  });

  const openSection = (name: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name }));
  };

  const pickFile = (button: HTMLElement, text: string, filename = 'file.json') => {
    fireEvent.click(button);
    const input = createdInputs[createdInputs.length - 1];
    expect(input).toBeTruthy();
    const file = new File([text], filename, { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
  };

  it('экспорт профиля даёт тост по факту и блокирует повторный запуск, пока идёт сохранение', async () => {
    let resolveSave: (v: 'saved' | 'failed') => void = () => {};
    vi.mocked(saveTextFileApk).mockImplementationOnce(
      () =>
        new Promise<'saved' | 'failed'>((resolve) => {
          resolveSave = resolve;
        }),
    );
    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    const btn = screen.getByRole('button', { name: /Экспорт в файл/ }) as HTMLButtonElement;

    fireEvent.click(btn);
    await waitFor(() => expect(btn.disabled).toBe(true));
    // второй клик во время сохранения не запускает второй экспорт
    fireEvent.click(btn);
    expect(saveTextFileApk).toHaveBeenCalledTimes(1);
    resolveSave('saved');
    await waitFor(() => expect(btn.disabled).toBe(false));
    await waitFor(() => expect(toasts.some((t) => t.type === 'success' && /outcome:saved/.test(t.message))).toBe(true));

    vi.mocked(saveTextFileApk).mockResolvedValueOnce('failed');
    fireEvent.click(btn);
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Не удалось экспортировать профиль/.test(t.message))).toBe(true),
    );
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('импорт профиля: app-диалог вместо confirm, ошибки — тостом', async () => {
    localStorage.setItem('he_profile_snapshots_v1', '[]');
    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    const importBtn = screen.getByRole('button', { name: /Импорт из файла/ });

    pickFile(importBtn, VALID_PROFILE);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Текущий профиль будет заменён');
    expect(dialog.textContent).toContain('Дневники, заметки, анализы и данные атлетов останутся');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Импортировать' }));

    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'success' && /Профиль импортирован/.test(t.message))).toBe(true),
    );
    expect(JSON.parse(localStorage.getItem('he_profile_v2') || '{}').name).toBe('Импорт');
    expect(localStorage.getItem('he_profile_snapshots_v1')).toBeNull();
    // Как у полной копии: старые будильники снимаются, приложение перезапускается.
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledTimes(1);
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();

    await waitFor(() => expect((importBtn as HTMLButtonElement).disabled).toBe(false));
    pickFile(importBtn, '{"hello":"world"}');
    await waitFor(() => expect(toasts.some((t) => /Файл не содержит профиль/.test(t.message))).toBe(true));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('импорт профиля: битая форма отклоняется до подтверждения, профиль и снимки не тронуты', async () => {
    const oldRaw = JSON.stringify({ id: 'old', name: 'Старый', role: 'user', settings: { personal: { age: 41 } } });
    localStorage.setItem('he_profile_v2', oldRaw);
    localStorage.setItem('he_profile_snapshots_v1', '[1]');
    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    const importBtn = screen.getByRole('button', { name: /Импорт из файла/ });
    const malformed = [
      JSON.stringify({ name: 'Взлом', settings: 'не объект' }),
      JSON.stringify({ settings: { system: { mcRuns: 'много' } } }),
      JSON.stringify({ settings: { personal: [] } }),
      JSON.stringify([{ settings: {} }]),
      JSON.stringify({ settings: { health: { chronicConditions: 42 } } }),
      JSON.stringify({ settings: { health: { chronicConditions: { diabetes: true } } } }),
      JSON.stringify({ settings: { age: { value: 30 } } }),
      JSON.stringify({ settings: { unknownLegacyField: 1 } }),
      '{"settings":{"health":{"chronicConditions":["ok"]},"__proto__":{"polluted":true}}}',
    ];
    for (let i = 0; i < malformed.length; i++) {
      pickFile(importBtn, malformed[i], `bad-${i}.json`);
      await waitFor(() => expect(toasts.filter((t) => /Файл не содержит профиль/.test(t.message))).toHaveLength(i + 1));
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect((importBtn as HTMLButtonElement).disabled).toBe(false));
    }
    expect(localStorage.getItem('he_profile_v2')).toBe(oldRaw);
    expect(localStorage.getItem('he_profile_snapshots_v1')).toBe('[1]');
    expect(nm.cancelAllUserNotifications).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('импорт профиля: сбой read-back откатывает прежний профиль и не перезагружает', async () => {
    const oldRaw = JSON.stringify({ id: 'old', name: 'Старый', role: 'user', settings: { system: { mcRuns: 100 } } });
    localStorage.setItem('he_profile_v2', oldRaw);
    localStorage.setItem('he_profile_snapshots_v1', '[1]');
    const origGet = localStorage.getItem.bind(localStorage);
    const origSet = localStorage.setItem.bind(localStorage);
    let corruptReads = false;
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      origSet(key, value);
      if (key === 'he_profile_v2') corruptReads = true;
    });
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (corruptReads && key === 'he_profile_v2') return '{"broken":true}';
      return origGet(key);
    });
    try {
      render(<ProfileSettingsTab />);
      openSection(/4\.2 Экспорт/);
      const importBtn = screen.getByRole('button', { name: /Импорт из файла/ });
      pickFile(importBtn, VALID_PROFILE);
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Импортировать' }));
      await waitFor(() =>
        expect(toasts.some((t) => t.type === 'error' && /Ошибка импорта/.test(t.message))).toBe(true),
      );
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
    expect(localStorage.getItem('he_profile_v2')).toBe(oldRaw);
    expect(localStorage.getItem('he_profile_snapshots_v1')).toBe('[1]');
    expect(nm.cancelAllUserNotifications).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('сброс профиля описывает последствия честно и не трогает дневники/заметки', async () => {
    localStorage.setItem('he_profile_v2', '{"name":"Старый"}');
    localStorage.setItem('he_profile_snapshots_v1', '[1]');
    localStorage.setItem('he_weight_log', '[{"date":"2026-12-01","weight":80}]');
    localStorage.setItem('he_coach_notes', '[]');
    render(<ProfileSettingsTab />);
    openSection(/4\.3 Сброс/);
    fireEvent.click(screen.getByRole('button', { name: /Сбросить профиль/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Профиль и снимки истории вернутся к значениям по умолчанию');
    expect(dialog.textContent).toContain('Дневники, заметки, анализы и данные атлетов останутся');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сбросить профиль' }));

    await waitFor(() => expect(reloadMock).toHaveBeenCalled());
    expect(localStorage.getItem('he_profile_v2')).toBeNull();
    expect(localStorage.getItem('he_profile_snapshots_v1')).toBeNull();
    expect(localStorage.getItem('he_weight_log')).toContain('80');
    expect(localStorage.getItem('he_coach_notes')).toBe('[]');
    // старые будильники прежнего профиля сняты до перезагрузки
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledTimes(1);
    expect(toasts.some((t) => t.type === 'success' && /Профиль и снимки сброшены/.test(t.message))).toBe(true);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('initialSection раскрывает нужную секцию, включая алиас import и subTab settings-*', () => {
    const cases: Array<[string, string]> = [
      ['notifications', 'profile-settings-notifications'],
      ['system', 'profile-settings-system'],
      ['export', 'profile-settings-export'],
      ['import', 'profile-settings-export'],
      ['reset', 'profile-settings-reset'],
      ['sync', 'profile-settings-sync'],
      ['settings-export', 'profile-settings-export'],
    ];
    for (const [initialSection, id] of cases) {
      const { container, unmount } = render(<ProfileSettingsTab initialSection={initialSection} />);
      expect(container.querySelector(`#${id}`), initialSection).not.toBeNull();
      expect(container.querySelector(`#${id}`)?.getAttribute('data-open'), initialSection).toBe('true');
      unmount();
    }
  });

  it('очистка дневников спрашивает подтверждение и удаляет новые ключи + he_wd_*', async () => {
    const keys = [
      'he_weight_log',
      'he_bp_diary',
      'he_sleep_diary',
      'he_sleep_diary_archive',
      'he_injection_diary',
      'he_injection_diary_archive',
      'he_injection_schedule',
      'he_health_diary',
      'he_health_diary_archive',
      'he_symptom_diary',
      'he_health_diary_migrated_v1',
      'he_health_diary_symptoms_merged_v1',
      'he_cardio_sessions',
      'he_symptoms_diary',
      'he_pain_diary',
      'he_neuro_diary',
      'he_acne_diary',
      'he_hemato_diary',
      'he_sleep_goals',
      'he_diary_goals',
      'he_bp_alerts_dismissed',
      'he_daily_metrics',
      'he_progress_photos',
      'he_comprehensive_report_notes',
      'he_reminders_v1',
      'he_pharma_remind_v1',
      'he_weight_log_archive',
      'he_notify_prefs_v1',
      'he_notify_due_ids_v1',
      'he_ss_reminder_ids_v1',
      'he_studio_reminder_ids_v1',
      'he_protocol_reminder_ids_v1',
      'he_combat_reminder_ids_v1',
      'he_combat_reminder_settings_v1',
      'he_combat_reminder_schedule_v1',
      'he_notify_snooze_v1',
      'he_wd_units_v1',
      'he_wd_cols_v1',
    ];
    for (const k of keys) localStorage.setItem(k, '[]');
    localStorage.setItem('he_notify_due_ids_v1', JSON.stringify([690000, 690001]));
    localStorage.setItem('he_ss_reminder_ids_v1', JSON.stringify([640000, 640001]));
    localStorage.setItem('he_studio_reminder_ids_v1', JSON.stringify([770000, 770001]));
    localStorage.setItem('he_protocol_reminder_ids_v1', JSON.stringify([780000]));
    localStorage.setItem('he_combat_reminder_ids_v1', JSON.stringify([660000, 660001]));
    localStorage.setItem('he_notify_snooze_v1', JSON.stringify({ 'note:n1:2026-01-01:09:00': 123456 }));
    localStorage.setItem('he_draft_weight', '{"kg":80}');
    localStorage.setItem('he_draft_health_edit:2026-01-01', '{"notes":"draft"}');
    sessionStorage.setItem('he_draft_sleep', '{"hours":7}');
    sessionStorage.setItem('he_draft_health', '{"notes":"session"}');
    sessionStorage.setItem('he_routine_active', JSON.stringify({ kind: 'morning', step: 'bp' }));
    // Чужие контуры профиля не должны пострадать от очистки дневников.
    localStorage.setItem('he_profile_v2', '{"name":"Профиль","settings":{}}');
    localStorage.setItem('he_coach_notes', '[]');
    localStorage.setItem('he_planner_tasks_v1', '[]');
    localStorage.setItem('he_other_key', 'keep');
    memoryStore.set('2026-12-01', { photos: ['data:image/jpeg;base64,AAA'], updatedAt: Date.now() });

    render(<ProfileSettingsTab />);
    openSection(/4\.3 Сброс/);
    fireEvent.click(screen.getByRole('button', { name: /Очистить дневники/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('фото прогресса');
    expect(dialog.textContent).toContain('Профиль, заметки и данные атлетов останутся');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить дневники' }));

    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'success' && /напоминания отключены/.test(t.message))).toBe(true),
    );
    for (const k of keys) expect(localStorage.getItem(k), k).toBeNull();
    expect(localStorage.getItem('he_draft_weight')).toBeNull();
    expect(localStorage.getItem('he_draft_health_edit:2026-01-01')).toBeNull();
    expect(sessionStorage.getItem('he_draft_sleep')).toBeNull();
    expect(sessionStorage.getItem('he_draft_health')).toBeNull();
    expect(sessionStorage.getItem('he_routine_active')).toBeNull();
    expect(localStorage.getItem('he_profile_v2')).toBe('{"name":"Профиль","settings":{}}');
    expect(localStorage.getItem('he_coach_notes')).toBe('[]');
    expect(localStorage.getItem('he_planner_tasks_v1')).toBe('[]');
    expect(localStorage.getItem('he_other_key')).toBe('keep');
    expect(memoryStore.size).toBe(0);
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith([690000, 690001], [640000, 640001], {
      studio: [770000, 770001],
      protocol: [780000],
      combat: [660000, 660001],
    });
    expect(window.confirm).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('импорт профиля: cancel-only сохраняет настройки напоминаний и пересобирает их до reload', async () => {
    const coachRaw = JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' });
    const dueRaw = JSON.stringify([690000, 690001]);
    const ssRaw = JSON.stringify([640000, 640001]);
    const remRaw = JSON.stringify({
      weigh: { enabled: true, time: '07:30' },
      meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
      workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
    });
    localStorage.setItem('he_coach_reminders', coachRaw);
    localStorage.setItem('he_notify_due_ids_v1', dueRaw);
    localStorage.setItem('he_ss_reminder_ids_v1', ssRaw);
    localStorage.setItem('he_reminders_v1', remRaw);

    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    pickFile(screen.getByRole('button', { name: /Импорт из файла/ }), VALID_PROFILE);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Импортировать' }));

    await waitFor(() => expect(reloadMock).toHaveBeenCalled());
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith(undefined, undefined, { preserveState: true });
    expect(localStorage.getItem('he_coach_reminders')).toBe(coachRaw);
    expect(localStorage.getItem('he_notify_due_ids_v1')).toBe(dueRaw);
    expect(localStorage.getItem('he_ss_reminder_ids_v1')).toBe(ssRaw);
    expect(localStorage.getItem('he_reminders_v1')).toBe(remRaw);
    expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalled();
    expect(toasts.some((t) => t.type === 'success' && /Профиль импортирован/.test(t.message))).toBe(true);
  });

  it('экспорт → импорт профиля: круговой рейс сохраняет настройки без потерь', async () => {
    const settings = getDefaultSettings();
    settings.personal.age = 34;
    settings.personal.weight = 81.5;
    settings.health.chronicConditions = ['Диабет 2 типа', 'Гипертония'];
    settings.nutrition.foodAllergies = ['орехи'];
    settings.nutrition.tasteProfile = ['сладкое'];
    settings.system.notificationsEnabled = true;
    const original = { id: 'p1', name: 'Круговой', role: 'user', settings };
    localStorage.setItem('he_profile_v2', JSON.stringify(original));

    let exportedText = '';
    vi.mocked(saveTextFileApk).mockImplementationOnce(async (_name, text) => {
      exportedText = String(text);
      return 'saved';
    });
    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    fireEvent.click(screen.getByRole('button', { name: /Экспорт в файл/ }));
    await waitFor(() => expect(exportedText).not.toBe(''));
    const exportedProfile = JSON.parse(exportedText);
    expect(exportedProfile.settings.personal.age).toBe(34);

    localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Заменить', settings: {} }));
    const importBtn = screen.getByRole('button', { name: /Импорт из файла/ });
    await waitFor(() => expect((importBtn as HTMLButtonElement).disabled).toBe(false));
    pickFile(importBtn, exportedText, 'roundtrip.json');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(reloadMock).toHaveBeenCalled());

    const saved = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(saved.name).toBe('Круговой');
    expect(saved.settings).toEqual(exportedProfile.settings);
    expect(saved.settings.health.chronicConditions).toEqual(['Диабет 2 типа', 'Гипертония']);
  });

  it('импорт профиля: легаси-плоские поля и CSV-строки нормализуются в секции и массивы', async () => {
    const legacyText = JSON.stringify({
      name: 'Легаси',
      settings: {
        age: 34,
        weight: 82,
        height: 180,
        sex: 'male',
        trainingExperience: 5,
        workoutsPerWeek: 4,
        primaryGoal: 'strength',
        chronicConditions: 'Диабет 2 типа, Гипертония',
        foodAllergies: 'орехи; молоко',
        excludedFoods: 'сахар, фастфуд',
        sleepHours: 6.5,
        notificationsEnabled: true,
        health: { excludedMeds: ' ibuprofen , аспирин ', excludedSupplements: '["креатин","витамин D"]' },
        nutrition: { foodIntolerances: '{"lactose":true}', tasteProfile: '["сладкое","солёное"]' },
        training: { weakPoints: 'руки; плечи', equipment: 'barbell, dumbbells', daysOfWeek: '0,2,4' },
      },
    });
    localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Старый', settings: {} }));
    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    pickFile(screen.getByRole('button', { name: /Импорт из файла/ }), legacyText, 'legacy.json');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(reloadMock).toHaveBeenCalled());

    const saved = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    const s = saved.settings;
    expect(s.personal).toMatchObject({ age: 34, weight: 82, height: 180, sex: 'male' });
    expect(s.training).toMatchObject({
      experience: 5,
      daysPerWeek: 4,
      primaryGoal: 'strength',
      weakPoints: ['руки', 'плечи'],
      equipment: ['barbell', 'dumbbells'],
      daysOfWeek: [0, 2, 4],
    });
    expect(s.health.chronicConditions).toEqual(['Диабет 2 типа', 'Гипертония']);
    expect(s.health.excludedMeds).toEqual(['ibuprofen', 'аспирин']);
    expect(s.health.excludedSupplements).toEqual(['креатин', 'витамин D']);
    expect(s.nutrition.foodAllergies).toEqual(['орехи', 'молоко']);
    expect(s.nutrition.excludedFoods).toEqual(['сахар', 'фастфуд']);
    expect(s.nutrition.foodIntolerances).toEqual({ lactose: true });
    expect(s.nutrition.tasteProfile).toEqual(['сладкое', 'солёное']);
    expect(s.lifestyle.sleepHours).toBe(6.5);
    expect(s.system.notificationsEnabled).toBe(true);
    expect(s.age).toBeUndefined();
    expect(s.chronicConditions).toBeUndefined();
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith(undefined, undefined, { preserveState: true });
  });

  it('восстановление полной копии: cancel-only сохраняет настройки напоминаний и не затирает device-only ключи', async () => {
    const localRemindersRaw = JSON.stringify({
      weigh: { enabled: true, time: '06:45' },
      meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
      workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
    });
    const localPharmaRaw = JSON.stringify({ enabled: true, time: '08:30', days: [0, 4] });
    const localPrefsRaw = JSON.stringify({ version: 1, notes: true, tasks: true, noteTime: '08:00' });
    const localDueRaw = JSON.stringify([690000, 690002]);
    localStorage.setItem('he_reminders_v1', localRemindersRaw);
    localStorage.setItem('he_pharma_remind_v1', localPharmaRaw);
    localStorage.setItem('he_notify_prefs_v1', localPrefsRaw);
    localStorage.setItem('he_notify_due_ids_v1', localDueRaw);

    const backupLocal = {
      he_profile_v2: JSON.stringify({
        name: 'Копия',
        id: 'c1',
        role: 'user',
        settings: { system: { notificationsEnabled: true } },
      }),
      he_coach_reminders: JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-02T10:00:00.000Z' }),
      he_ss_reminder_ids_v1: JSON.stringify([640001]),
      // device-only ключи в файле не должны перетирать локальные значения
      he_reminders_v1: JSON.stringify({
        weigh: { enabled: false, time: '23:00' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    };
    backupMock.parseBackup.mockReturnValue({
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-01T10:00:00.000Z',
      stores: {},
      spaceStores: { home: {} },
      localStorage: backupLocal,
    });
    backupMock.describeBackup.mockReturnValue({
      spaces: 1,
      records: 0,
      keys: Object.keys(backupLocal).length,
      photos: 0,
      photoBytes: 0,
      photosOmitted: false,
      noteMedia: 0,
      noteMediaBytes: 0,
      noteMediaOmitted: false,
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    backupMock.importBackup.mockImplementation(async () => {
      // Как реальный importBackup: device-only ключи не трогает, остальные берёт
      // из файла, затем полный cancelAllUserNotifications гасит тренера и чистит tracked.
      for (const key of ['he_profile_v2', 'he_coach_reminders', 'he_ss_reminder_ids_v1'] as const) {
        localStorage.setItem(key, backupLocal[key]);
      }
      localStorage.setItem('he_coach_reminders', JSON.stringify({ version: 1, enabled: false, enabledAt: null }));
      localStorage.setItem('he_notify_due_ids_v1', '[]');
      localStorage.removeItem('he_ss_reminder_ids_v1');
      return {
        ok: true,
        keysWritten: Object.keys(backupLocal).length,
        keysRemoved: 0,
        failedKeys: [],
        failedRemovals: [],
        photosWritten: 0,
        failedPhotos: [],
        spacesRemoved: 0,
        noteMediaWritten: 0,
        noteMediaFailed: 0,
        errors: [],
      };
    });

    render(<ProfileSettingsTab />);
    openSection(/4\.2 Экспорт/);
    fireEvent.click(screen.getByRole('button', { name: /Восстановить всё из файла/ }));
    const input = createdInputs[createdInputs.length - 1];
    const file = new File([JSON.stringify({})], 'backup.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Восстановить' }));

    await waitFor(() => expect(reloadMock).toHaveBeenCalled());
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith(undefined, undefined, { preserveState: true });
    expect(JSON.parse(localStorage.getItem('he_coach_reminders') || '{}')).toMatchObject({ enabled: true });
    expect(localStorage.getItem('he_ss_reminder_ids_v1')).toBe(JSON.stringify([640001]));
    // device-only ключи остались локальными (в файле лежал другой he_reminders_v1)
    expect(localStorage.getItem('he_reminders_v1')).toBe(localRemindersRaw);
    expect(localStorage.getItem('he_pharma_remind_v1')).toBe(localPharmaRaw);
    expect(localStorage.getItem('he_notify_prefs_v1')).toBe(localPrefsRaw);
    expect(localStorage.getItem('he_notify_due_ids_v1')).toBe(localDueRaw);
    expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalled();
  });

  it('очистка дневников: частичные сбои ключей, фото и напоминаний показываются все вместе', async () => {
    localStorage.setItem('he_weight_log', '[]');
    photoMock.failClear = true;
    nm.cancelAllUserNotifications.mockRejectedValueOnce(new Error('cancel failed'));
    const origRemove = localStorage.removeItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation((key: string) => {
      if (key === 'he_weight_log') throw new Error('quota');
      origRemove(key);
    });
    try {
      render(<ProfileSettingsTab />);
      openSection(/4\.3 Сброс/);
      fireEvent.click(screen.getByRole('button', { name: /Очистить дневники/ }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить дневники' }));

      await waitFor(() => expect(toasts.some((t) => /очищены не полностью/i.test(t.message))).toBe(true));
      const msg = toasts
        .filter((t) => /очищены не полностью/i.test(t.message))
        .map((t) => t.message)
        .join(' | ');
      expect(msg).toMatch(/часть ключей удалить не удалось/);
      expect(msg).toMatch(/фото веса удалить не удалось/);
      expect(msg).toMatch(/напоминания отключить не удалось/);
    } finally {
      spy.mockRestore();
      photoMock.failClear = false;
    }
  });
});
