/**
 * desktop-storage-panel.test.tsx — панель «Хранилище» Windows-версии:
 * локальное хранилище с префиксами, список видео подходов (loading/empty/
 * error), удаление ролика, очистка старых (>30 дней), баннер о бэкапе,
 * кнопка «Обновить» и EN-тексты без кириллицы. Ядро хранилища замокано.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

interface MockVideo {
  id: string;
  label: string;
  bytes: number;
  createdAt: number | null;
}

const storageMocks = vi.hoisted(() => ({
  estimateLocalStorageBytes: vi.fn(() => ({ keys: 5, bytes: 2048 })),
  summarizeLocalStorageByPrefix: vi.fn((_storage: unknown, _prefixes: readonly string[]) => [
    { prefix: 'he_desktop_', keys: 2, bytes: 1024 },
    { prefix: 'he_', keys: 2, bytes: 512 },
    { prefix: '*', keys: 1, bytes: 512 },
  ]),
  formatBytes: vi.fn((bytes: number, locale: 'ru' | 'en' = 'ru') => `${bytes} ${locale === 'en' ? 'B' : 'Б'}`),
  buildBackupVideoNotice: vi.fn((count: number, locale: 'ru' | 'en', opts?: { omitted?: boolean }) =>
    locale === 'en'
      ? opts?.omitted
        ? `Approach videos (${count}) go into the full backup (JSON), but some will not fit the size limit and will be skipped.`
        : `Approach videos (${count}) go into the full backup (JSON); very large archives may not fit the size limit.`
      : opts?.omitted
        ? `Видео подходов (${count}) входят в полную резервную копию (JSON), но часть не уместится в лимит и не войдёт.`
        : `Видео подходов (${count}) входят в полную резервную копию (JSON); очень большие архивы могут не уместиться в лимит.`,
  ),
  listApproachVideos: vi.fn(async (): Promise<MockVideo[]> => []),
  deleteApproachVideo: vi.fn(async (_id: string): Promise<boolean> => true),
  pruneApproachVideos: vi.fn(async (_keepDays: number): Promise<number> => 0),
}));

vi.mock('../../core/desktop-storage', () => storageMocks);

import { DesktopStoragePanel } from '../desktop/DesktopStoragePanel';
import { setLocale } from '../../data/interactions-labels';

const DAY_MS = 24 * 60 * 60 * 1000;

function sampleVideos(): MockVideo[] {
  return [
    {
      id: 'v2',
      label: 'Жим лёжа · #2',
      bytes: 2048,
      createdAt: new Date(2026, 11, 20, 12, 0, 0).getTime(),
    },
    {
      id: 'v1',
      label: 'Присед · #1',
      bytes: 512,
      createdAt: new Date(2026, 10, 1, 12, 0, 0).getTime(),
    },
  ];
}

function statusText(container: HTMLElement): string {
  return container.querySelector('[data-storage-status]')?.textContent || '';
}

beforeEach(() => {
  setLocale('ru');
  localStorage.clear();
  storageMocks.estimateLocalStorageBytes.mockReset().mockReturnValue({ keys: 5, bytes: 2048 });
  storageMocks.summarizeLocalStorageByPrefix.mockReset().mockReturnValue([
    { prefix: 'he_desktop_', keys: 2, bytes: 1024 },
    { prefix: 'he_', keys: 2, bytes: 512 },
    { prefix: '*', keys: 1, bytes: 512 },
  ]);
  storageMocks.formatBytes
    .mockReset()
    .mockImplementation((bytes: number, locale: 'ru' | 'en' = 'ru') => `${bytes} ${locale === 'en' ? 'B' : 'Б'}`);
  storageMocks.buildBackupVideoNotice
    .mockReset()
    .mockImplementation((count: number, locale: 'ru' | 'en', opts?: { omitted?: boolean }) =>
      locale === 'en'
        ? opts?.omitted
          ? `Approach videos (${count}) go into the full backup (JSON), but some will not fit the size limit and will be skipped.`
          : `Approach videos (${count}) go into the full backup (JSON); very large archives may not fit the size limit.`
        : opts?.omitted
          ? `Видео подходов (${count}) входят в полную резервную копию (JSON), но часть не уместится в лимит и не войдёт.`
          : `Видео подходов (${count}) входят в полную резервную копию (JSON); очень большие архивы могут не уместиться в лимит.`,
    );
  storageMocks.listApproachVideos.mockReset().mockResolvedValue([]);
  storageMocks.deleteApproachVideo.mockReset().mockResolvedValue(true);
  storageMocks.pruneApproachVideos.mockReset().mockResolvedValue(0);
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

describe('DesktopStoragePanel: локальное хранилище', () => {
  it('показывает ключи, размер и разбивку по префиксам; «Обновить» перечитывает', async () => {
    const { container } = render(<DesktopStoragePanel />);
    const localSummary = container.querySelector('[data-storage-local-summary]')?.textContent || '';
    expect(localSummary).toBe('Ключей: 5 · 2048 Б');
    expect(screen.getByText('Локальное хранилище')).toBeTruthy();

    const prefixRows = Array.from(container.querySelectorAll('[data-storage-prefix]'));
    expect(prefixRows.map((row) => row.getAttribute('data-storage-prefix'))).toEqual(['he_desktop_', 'he_', '*']);
    expect(prefixRows[0].textContent).toContain('he_desktop_');
    expect(prefixRows[0].textContent).toContain('1024 Б');
    expect(prefixRows[1].textContent).toContain('he_');
    expect(prefixRows[2].textContent).toContain('прочее');
    expect(container.querySelector('[data-storage-prefix="*"]')?.textContent).toContain('512 Б');

    storageMocks.estimateLocalStorageBytes.mockReturnValue({ keys: 7, bytes: 4096 });
    fireEvent.click(screen.getByRole('button', { name: 'Обновить' }));
    expect(container.querySelector('[data-storage-local-summary]')?.textContent).toBe('Ключей: 7 · 4096 Б');
    expect(storageMocks.estimateLocalStorageBytes).toHaveBeenCalledTimes(2);
    expect(storageMocks.summarizeLocalStorageByPrefix).toHaveBeenCalledTimes(2);
    await screen.findByText('Видео подходов нет');
  });
});

describe('DesktopStoragePanel: видео подходов', () => {
  it('рендерит список с размерами и датами и баннер о бэкапе', async () => {
    storageMocks.listApproachVideos.mockResolvedValue(sampleVideos());
    const { container } = render(<DesktopStoragePanel />);

    expect(await screen.findByText('Жим лёжа · #2')).toBeTruthy();
    expect(container.querySelector('[data-storage-videos-summary]')?.textContent).toBe('Видео: 2 · 2560 Б');

    const rows = Array.from(container.querySelectorAll('tr[data-video-id]'));
    expect(rows.map((row) => row.getAttribute('data-video-id'))).toEqual(['v2', 'v1']);
    expect(rows[0].textContent).toContain('2048 Б');
    expect(rows[0].textContent).toContain('20.12.2026');
    expect(rows[1].textContent).toContain('512 Б');
    expect(rows[1].textContent).toContain('01.11.2026');

    expect(screen.getByText('Видео подходов')).toBeTruthy();
    const notice = container.querySelector('[data-storage-notice]');
    expect(notice?.textContent).toContain('Видео подходов (2) входят в полную резервную копию (JSON)');
    expect(notice?.querySelector('.d-banner')?.getAttribute('data-tone')).toBe('info');
    expect(storageMocks.buildBackupVideoNotice).toHaveBeenCalledWith(2, 'ru');
    expect(storageMocks.listApproachVideos).toHaveBeenCalledTimes(1);

    // Кнопка очистки активна, пока есть ролики.
    const prune = container.querySelector('[data-storage-prune]') as HTMLButtonElement;
    expect(prune.disabled).toBe(false);
    expect(prune.textContent).toBe('Очистить старые (>30 дней)');
  });

  it('пустое состояние: «Видео подходов нет», очистка недоступна, баннера нет', async () => {
    storageMocks.listApproachVideos.mockResolvedValue([]);
    const { container } = render(<DesktopStoragePanel />);

    expect(await screen.findByText('Видео подходов нет')).toBeTruthy();
    expect(container.querySelector('[data-storage-state="empty"]')).not.toBeNull();
    expect(container.querySelector('[data-storage-notice]')).toBeNull();
    expect(storageMocks.buildBackupVideoNotice).not.toHaveBeenCalled();
    const prune = container.querySelector('[data-storage-prune]') as HTMLButtonElement;
    expect(prune.disabled).toBe(true);
    expect(container.querySelector('[data-storage-videos-summary]')?.textContent).toBe('Видео: 0 · 0 Б');
  });

  it('показывает состояние загрузки до ответа listApproachVideos', async () => {
    let resolveList: (videos: MockVideo[]) => void = () => {};
    storageMocks.listApproachVideos.mockImplementation(
      () =>
        new Promise<MockVideo[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    const { container } = render(<DesktopStoragePanel />);

    expect(container.querySelector('[data-storage-state="loading"]')?.textContent).toContain('Загрузка видео…');
    const prune = container.querySelector('[data-storage-prune]') as HTMLButtonElement;
    expect(prune.disabled).toBe(true);

    resolveList(sampleVideos());
    expect(await screen.findByText('Жим лёжа · #2')).toBeTruthy();
    expect(container.querySelector('[data-storage-state="loading"]')).toBeNull();
  });

  it('ошибка загрузки → .d-error-state, «Повторить» перечитывает список', async () => {
    storageMocks.listApproachVideos
      .mockRejectedValueOnce(new Error('idb broken'))
      .mockResolvedValueOnce(sampleVideos());
    const { container } = render(<DesktopStoragePanel />);

    const alert = await screen.findByRole('alert');
    expect(alert.className).toContain('d-error-state');
    expect(alert.textContent).toContain('Не удалось прочитать видео подходов');
    expect(container.querySelector('[data-storage-state="error"]')).not.toBeNull();
    expect((container.querySelector('[data-storage-prune]') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Жим лёжа · #2')).toBeTruthy();
    expect(container.querySelector('[data-storage-state="error"]')).toBeNull();
    expect(storageMocks.listApproachVideos).toHaveBeenCalledTimes(2);
  });

  it('удаление вызывает deleteApproachVideo, обновляет список и пишет статус', async () => {
    storageMocks.listApproachVideos.mockResolvedValueOnce(sampleVideos()).mockResolvedValueOnce([sampleVideos()[1]]);
    const { container } = render(<DesktopStoragePanel />);
    await screen.findByText('Жим лёжа · #2');

    const deleteV2 = container.querySelector('[data-video-delete="v2"]') as HTMLButtonElement;
    expect(deleteV2.getAttribute('aria-label')).toBe('Удалить видео: Жим лёжа · #2');
    fireEvent.click(deleteV2);

    await waitFor(() => expect(storageMocks.deleteApproachVideo).toHaveBeenCalledWith('v2'));
    await waitFor(() => expect(statusText(container)).toBe('Видео удалено'));
    expect(storageMocks.listApproachVideos).toHaveBeenCalledTimes(2);
    expect(container.querySelector('tr[data-video-id="v2"]')).toBeNull();
    expect(container.querySelector('tr[data-video-id="v1"]')).not.toBeNull();
  });

  it('ошибка удаления (false) показывает честный статус и не убирает строку', async () => {
    storageMocks.listApproachVideos.mockResolvedValue(sampleVideos());
    storageMocks.deleteApproachVideo.mockResolvedValue(false);
    const { container } = render(<DesktopStoragePanel />);
    await screen.findByText('Жим лёжа · #2');

    fireEvent.click(container.querySelector('[data-video-delete="v2"]') as HTMLButtonElement);
    await waitFor(() => expect(statusText(container)).toBe('Не удалось удалить видео'));
    expect(container.querySelector('tr[data-video-id="v2"]')).not.toBeNull();
    expect(storageMocks.listApproachVideos).toHaveBeenCalledTimes(2);
  });

  it('очистка старых (>30 дней): pruneApproachVideos(30), обновление и статус', async () => {
    storageMocks.listApproachVideos.mockResolvedValue(sampleVideos());
    storageMocks.pruneApproachVideos.mockResolvedValue(1);
    const { container } = render(<DesktopStoragePanel />);
    await screen.findByText('Жим лёжа · #2');

    fireEvent.click(container.querySelector('[data-storage-prune]') as HTMLButtonElement);
    await waitFor(() => expect(storageMocks.pruneApproachVideos).toHaveBeenCalledWith(30));
    await waitFor(() => expect(statusText(container)).toBe('Удалено старых видео: 1'));
    expect(storageMocks.listApproachVideos).toHaveBeenCalledTimes(2);
  });

  it('очистка без старых роликов пишет «Старых видео (>30 дней) нет»', async () => {
    storageMocks.listApproachVideos.mockResolvedValue(sampleVideos());
    storageMocks.pruneApproachVideos.mockResolvedValue(0);
    const { container } = render(<DesktopStoragePanel />);
    await screen.findByText('Жим лёжа · #2');

    fireEvent.click(container.querySelector('[data-storage-prune]') as HTMLButtonElement);
    await waitFor(() => expect(statusText(container)).toBe('Старых видео (>30 дней) нет'));
    expect(storageMocks.pruneApproachVideos).toHaveBeenCalledWith(30);
  });

  it('ошибка prune → статус и разблокировка кнопки', async () => {
    storageMocks.listApproachVideos.mockResolvedValue(sampleVideos());
    storageMocks.pruneApproachVideos.mockRejectedValue(new Error('boom'));
    const { container } = render(<DesktopStoragePanel />);
    await screen.findByText('Жим лёжа · #2');

    fireEvent.click(container.querySelector('[data-storage-prune]') as HTMLButtonElement);
    await waitFor(() => expect(statusText(container)).toBe('Не удалось очистить старые видео'));
    expect((container.querySelector('[data-storage-prune]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('DesktopStoragePanel: EN-локаль', () => {
  it('рендерит английские тексты без кириллицы (проп locale="en")', async () => {
    storageMocks.listApproachVideos.mockResolvedValue([
      {
        id: 'v-en',
        label: 'Bench press · #2',
        bytes: 2048,
        createdAt: new Date(2026, 11, 20, 12, 0, 0).getTime(),
      },
    ]);
    const { container } = render(<DesktopStoragePanel locale="en" />);
    await screen.findByText('Bench press · #2');

    expect(container.textContent).toContain('Local storage');
    expect(container.textContent).toContain('Keys: 5 · 2048 B');
    expect(container.textContent).toContain('Refresh');
    expect(container.textContent).toContain('Approach videos');
    expect(container.textContent).toContain('Clean up old (>30 days)');
    expect(container.textContent).toContain('other');
    expect(container.textContent).toContain('2026-12-20');
    expect(container.textContent).toContain('Videos: 1 · 2048 B');
    expect(container.textContent).toContain('Approach videos (1) go into the full backup (JSON)');
    expect(storageMocks.buildBackupVideoNotice).toHaveBeenCalledWith(1, 'en');

    // Удаление → английский статус, кириллица не появляется.
    fireEvent.click(container.querySelector('[data-video-delete="v-en"]') as HTMLButtonElement);
    await waitFor(() => expect(statusText(container)).toBe('Video deleted'));
    expect(container.textContent || '').not.toMatch(/[А-Яа-яЁё]/);
    expect(storageMocks.formatBytes).toHaveBeenCalledWith(2048, 'en');
  });

  it('без пропа берёт локаль из useLocale()', async () => {
    setLocale('en');
    storageMocks.listApproachVideos.mockResolvedValue([]);
    const { container } = render(<DesktopStoragePanel />);
    expect(await screen.findByText('No approach videos')).toBeTruthy();
    expect(container.textContent).toContain('Local storage');
    expect(container.textContent).toContain('Refresh');
    expect(container.textContent || '').not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('DesktopStoragePanel: расчёт дат и форматирование', () => {
  it('для createdAt = null показывает «—» и не падает', async () => {
    storageMocks.listApproachVideos.mockResolvedValue([
      { id: 'v-null', label: 'Без даты', bytes: 0, createdAt: null },
      { id: 'v-iso', label: 'С датой', bytes: 1024, createdAt: 1_800_000_000_000 + DAY_MS },
    ]);
    const { container } = render(<DesktopStoragePanel />);
    await screen.findByText('Без даты');
    expect(container.querySelector('tr[data-video-id="v-null"]')?.textContent).toContain('—');
    expect(container.querySelector('tr[data-video-id="v-iso"]')?.textContent).toContain('1024 Б');
  });
});
