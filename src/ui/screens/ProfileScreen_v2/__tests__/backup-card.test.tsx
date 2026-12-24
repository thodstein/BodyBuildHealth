/**
 * backup-card.test.tsx — «Полная копия данных» в настройках (4.2).
 *
 * Это не экспорт профиля: профиль без дневников/анализов после смены телефона
 * почти бесполезен. Проверяем не только кнопки, но и границы: восстановление
 * спрашивает подтверждение в app-style диалоге и показывает, что именно заменит;
 * чужой/битый файл не запускает замену; частичный сбой не выдаётся за успех;
 * в тексте честно сказано, чего в бэкапе нет.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const OK_IMPORT_RESULT: ImportBackupResult = {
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

const exportMock = vi.fn(async () => ({
  name: 'health-engine-backup-2026-11-02.json',
  text: '{"app":"health-engine","version":"2.0"}',
}));
const importMock = vi.fn(async (_b?: unknown) => OK_IMPORT_RESULT);
const notifyCancel = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('../../../../core/data-backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/data-backup')>();
  return {
    ...actual,
    backupFile: () => exportMock(),
    importBackup: (b: unknown) => importMock(b),
  };
});

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return { ...actual, cancelAllUserNotifications: notifyCancel };
});

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async () => 'saved'),
  copyOrShareText: vi.fn(async () => 'copied'),
  shareOutcomeLabel: (o: string) => `outcome:${o}`,
}));

import { saveTextFileApk } from '../../../../core/apk-share';
import type { ImportBackupResult } from '../../../../core/data-backup';
import { toastStore, type Toast } from '../../../../core/toast';

const VALID_BACKUP = JSON.stringify({
  app: 'health-engine',
  version: '2.0',
  createdAt: '2026-11-01T10:20:00.000Z',
  stores: {},
  spaceStores: {
    home: { training_log: [{}, {}] },
    asp_a1: { labs_log: [{}, {}] },
  },
  localStorage: { he_profile_v2: '{}' },
});

const BACKUP_WITH_PHOTOS = JSON.stringify({
  app: 'health-engine',
  version: '3.0',
  createdAt: '2026-11-01T10:20:00.000Z',
  stores: {},
  spaceStores: { home: { training_log: [{}] } },
  photoStores: {
    home: [{ date: '2026-10-01', photos: ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'] }],
  },
  localStorage: { he_profile_v2: '{}' },
});

describe('настройки: полная резервная копия', () => {
  let createdInputs: HTMLInputElement[] = [];
  let toasts: Toast[] = [];
  let unsubscribe: (() => void) | null = null;
  let originalCreate: typeof document.createElement;
  let reloadMock: ReturnType<typeof vi.fn>;
  let originalLocation: Location;

  beforeEach(() => {
    localStorage.clear();
    createdInputs = [];
    toasts = [];
    unsubscribe = toastStore.subscribe((t) => toasts.push(t));
    importMock.mockReset();
    importMock.mockResolvedValue(OK_IMPORT_RESULT);
    notifyCancel.mockClear();
    exportMock.mockClear();
    vi.mocked(saveTextFileApk).mockClear();
    // Нативные alert/confirm в настройках больше не используются.
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native confirm() не должен вызываться');
    });
    // Восстановление заканчивается перезагрузкой: в jsdom это «navigation»,
    // которая на самом деле не реализована — подменяем, чтобы ловить вызов.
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
    localStorage.clear();
  });

  const openExportSection = (container: HTMLElement) => {
    const header = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('4.2 Экспорт'),
    );
    if (!header) throw new Error('секция 4.2 не найдена');
    fireEvent.click(header);
  };

  const pickFile = async (container: HTMLElement, text: string): Promise<HTMLElement> => {
    fireEvent.click(container.querySelector('[data-backup="import"]') as HTMLElement);
    const input = createdInputs.find((i) => i.type === 'file');
    expect(input).toBeTruthy();
    const file = new File([text], 'backup.json', { type: 'application/json' });
    Object.defineProperty(input as HTMLInputElement, 'files', { value: [file], configurable: true });
    fireEvent.change(input as HTMLInputElement);
    return screen.findByRole('dialog');
  };

  const confirmRestore = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Восстановить' }));
    await waitFor(() => expect(importMock).toHaveBeenCalledTimes(1));
  };

  it('кнопки полной копии есть, и текст честно говорит, что входит и чего нет', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    expect(container.querySelector('[data-backup="export"]')).toBeTruthy();
    expect(container.querySelector('[data-backup="import"]')).toBeTruthy();
    const note = container.querySelector('[data-backup="note"]')?.textContent ?? '';
    // фото веса теперь входят в копию — обещание изменилось вместе с форматом 3.0
    expect(note).toContain('включая фотографии веса');
    expect(note).toContain('черновиков');
    // и прямо сказано, чем это отличается от копии профиля выше
    expect(container.textContent).toContain('Копия профиля выше несёт только профиль');
  });

  it('экспорт собирает файл и отдаёт его в сохранение', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    fireEvent.click(container.querySelector('[data-backup="export"]') as HTMLElement);
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalled());
    const call = vi.mocked(saveTextFileApk).mock.calls[0];
    expect(call[0]).toBe('health-engine-backup-2026-11-02.json');
    expect(call[1]).toContain('"app":"health-engine"');
    await waitFor(() => expect(toasts.some((t) => t.type === 'success')).toBe(true));
  });

  it('битый файл не запускает замену данных', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    fireEvent.click(container.querySelector('[data-backup="import"]') as HTMLElement);
    const input = createdInputs.find((i) => i.type === 'file') as HTMLInputElement;
    const file = new File(['{"hello":"world"}'], 'x.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(toasts.some((t) => /не файл резервной копии/i.test(t.message))).toBe(true));
    expect(importMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('подтверждение называет дату, объём и последствия до восстановления', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    const dialog = await pickFile(container, VALID_BACKUP);

    const asked = dialog.textContent ?? '';
    expect(asked).toContain('2026-11-01');
    expect(asked).toContain('2 пространств');
    expect(asked).toContain('4 записи в базе');
    expect(asked).toContain('1 настройка');
    expect(asked).toContain('ЗАМЕНИТ все данные');
    expect(asked).toContain('Фотографий веса в файле нет');
    await confirmRestore();
  });

  it('если в файле есть фотографии веса — подтверждение называет их количество', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    const dialog = await pickFile(container, BACKUP_WITH_PHOTOS);

    const asked = dialog.textContent ?? '';
    expect(asked).toContain('Фотографий веса в файле: 2');
    await confirmRestore();
  });

  it('после восстановления перезагружает приложение, чтобы не осталось старых данных в памяти', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    await pickFile(container, VALID_BACKUP);
    await confirmRestore();
    await waitFor(() => expect(reloadMock).toHaveBeenCalled());
    expect(toasts.some((t) => t.type === 'success')).toBe(true);
    // старые напоминания прежнего профиля снимаются до перезапуска
    expect(notifyCancel).toHaveBeenCalled();
  });

  it('частичный сбой импорта не выдаётся за успех и не перезагружает приложение', async () => {
    importMock.mockResolvedValueOnce({
      ...OK_IMPORT_RESULT,
      ok: false,
      failedKeys: ['he_profile_v2'],
      errors: ['не удалось записать ключ he_profile_v2: QuotaExceededError'],
    });
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    await pickFile(container, VALID_BACKUP);
    await confirmRestore();
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Восстановлено не полностью/i.test(t.message))).toBe(true),
    );
    expect(toasts.some((t) => t.type === 'success')).toBe(false);
    expect(reloadMock).not.toHaveBeenCalled();
    expect(notifyCancel).not.toHaveBeenCalled();
    const err = toasts.find((t) => t.type === 'error');
    expect(err?.message).toContain('не записано ключей: 1');
  });

  it('откат импорта честно говорит, что данные остались прежними, и не перезагружает', async () => {
    importMock.mockResolvedValueOnce({
      ...OK_IMPORT_RESULT,
      ok: false,
      rolledBack: true,
      failedKeys: ['he_profile_v2'],
      errors: ['не удалось записать ключ he_profile_v2: QuotaExceededError'],
    });
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    await pickFile(container, VALID_BACKUP);
    await confirmRestore();
    await waitFor(() =>
      expect(
        toasts.some(
          (t) =>
            t.type === 'error' && /Восстановление отменено/i.test(t.message) && /остались прежними/i.test(t.message),
        ),
      ).toBe(true),
    );
    expect(reloadMock).not.toHaveBeenCalled();
    expect(notifyCancel).not.toHaveBeenCalled();
  });

  it('отказ в подтверждении оставляет данные как были', async () => {
    const { ProfileSettingsTab } = await import('../ProfileSettingsTab');
    const { container } = render(<ProfileSettingsTab />);
    openExportSection(container);
    await pickFile(container, VALID_BACKUP);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(importMock).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
  });
});
