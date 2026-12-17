/**
 * profile-settings-honesty.test.tsx — настройки профиля без нативных
 * confirm()/alert(): подтверждения через app-style диалог, статус через
 * toastStore, честный сброс (только профиль+снимки), полный набор ключей
 * «Очистить дневники» и защита от повторного запуска экспорта.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const nm = vi.hoisted(() => ({
  cancelAllUserNotifications: vi.fn(async () => {}),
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
vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async () => 'saved'),
  copyOrShareText: vi.fn(async () => 'copied'),
  shareOutcomeLabel: (o: string) => `outcome:${o}`,
}));

import { ProfileSettingsTab } from '../ProfileSettingsTab';
import { saveTextFileApk } from '../../../../core/apk-share';
import { toastStore, type Toast } from '../../../../core/toast';
import { memoryStore } from '../../../../engines/weight-photo-store';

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
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    memoryStore.clear();
    toasts = [];
    unsubscribe = toastStore.subscribe((t) => toasts.push(t));
    createdInputs = [];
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
    expect(window.confirm).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();

    await waitFor(() => expect((importBtn as HTMLButtonElement).disabled).toBe(false));
    pickFile(importBtn, '{"hello":"world"}');
    await waitFor(() => expect(toasts.some((t) => /Файл не содержит профиль/.test(t.message))).toBe(true));
    expect(screen.queryByRole('dialog')).toBeNull();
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
      'he_wd_units_v1',
      'he_wd_cols_v1',
    ];
    for (const k of keys) localStorage.setItem(k, '[]');
    localStorage.setItem('he_notify_due_ids_v1', JSON.stringify([690000, 690001]));
    localStorage.setItem('he_ss_reminder_ids_v1', JSON.stringify([640000, 640001]));
    localStorage.setItem('he_draft_weight', '{"kg":80}');
    localStorage.setItem('he_draft_health_edit:2026-01-01', '{"notes":"draft"}');
    sessionStorage.setItem('he_draft_sleep', '{"hours":7}');
    sessionStorage.setItem('he_draft_health', '{"notes":"session"}');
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
    expect(localStorage.getItem('he_other_key')).toBe('keep');
    expect(memoryStore.size).toBe(0);
    expect(nm.cancelAllUserNotifications).toHaveBeenCalledWith([690000, 690001], [640000, 640001]);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
  });
});
