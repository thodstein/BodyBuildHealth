/**
 * desktop-diagnostics-panel.test.tsx — панель «Локальная диагностика»:
 * скачивание журнала через мост (desktopGetDiagnosticsBundle +
 * desktopSaveTextFile), открытие папки диагностики и папки данных, ошибки в
 * .d-error-state, статусы успеха и EN-тексты без кириллицы.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const bridgeMocks = vi.hoisted(() => ({
  desktopGetDiagnosticsBundle: vi.fn(),
  desktopOpenDiagnosticsFolder: vi.fn(),
  desktopOpenDataFolder: vi.fn(),
  desktopSaveTextFile: vi.fn(),
}));

vi.mock('../../core/desktop-bridge', () => bridgeMocks);

import { DesktopDiagnosticsPanel } from '../desktop/DesktopDiagnosticsPanel';
import { setLocale } from '../../data/interactions-labels';

const DIAG_TEXT_RU = '# Health Engine diagnostics\n{"at":"2026-12-31T10:00:00.000Z","event":"render-process-gone"}\n';
const DIAG_TEXT_EN = '# Health Engine diagnostics\n{"at":"2026-12-31T10:00:00.000Z","event":"unresponsive"}\n';

function errorText(container: HTMLElement): string {
  return container.querySelector('[data-diagnostics-error]')?.textContent || '';
}

function statusText(container: HTMLElement): string {
  return container.querySelector('[data-diagnostics-status]')?.textContent || '';
}

beforeEach(() => {
  setLocale('ru');
  localStorage.clear();
  bridgeMocks.desktopGetDiagnosticsBundle.mockReset().mockResolvedValue({ ok: true, text: DIAG_TEXT_RU });
  bridgeMocks.desktopOpenDiagnosticsFolder.mockReset().mockResolvedValue({ ok: true });
  bridgeMocks.desktopOpenDataFolder.mockReset().mockResolvedValue(true);
  bridgeMocks.desktopSaveTextFile
    .mockReset()
    .mockResolvedValue({ saved: true, path: 'C:\\Users\\user\\Desktop\\health-engine-diagnostics.txt' });
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

describe('DesktopDiagnosticsPanel: отрисовка', () => {
  it('показывает строку «Локальная диагностика», описание и три кнопки', () => {
    const { container } = render(<DesktopDiagnosticsPanel />);
    expect(screen.getByText('Локальная диагностика')).toBeTruthy();
    expect(container.textContent).toContain('JSONL-журнал в userData/diagnostics');
    expect(container.textContent).toContain('без сети');

    const download = container.querySelector('[data-diagnostics-download]') as HTMLButtonElement;
    const openFolder = container.querySelector('[data-diagnostics-open-folder]') as HTMLButtonElement;
    const openData = container.querySelector('[data-diagnostics-open-data]') as HTMLButtonElement;
    expect(download.textContent).toBe('Скачать журнал');
    expect(download.className).toContain('d-btn');
    expect(openFolder.textContent).toBe('Открыть папку');
    expect(openFolder.className).toContain('d-btn-ghost');
    expect(openData.textContent).toBe('Открыть папку данных');
    expect(openData.className).toContain('d-btn-ghost');
    expect(download.disabled).toBe(false);
  });
});

describe('DesktopDiagnosticsPanel: скачивание журнала', () => {
  it('успех: bundle → desktopSaveTextFile(health-engine-diagnostics.txt, text) → «Сохранено»', async () => {
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);

    await waitFor(() =>
      expect(bridgeMocks.desktopSaveTextFile).toHaveBeenCalledWith('health-engine-diagnostics.txt', DIAG_TEXT_RU),
    );
    expect(bridgeMocks.desktopGetDiagnosticsBundle).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(statusText(container)).toBe('Сохранено'));
    expect(container.querySelector('[data-diagnostics-error]')).toBeNull();
    expect((container.querySelector('[data-diagnostics-download]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('пока дата идёт, кнопки заблокированы и текст «Сохранение…»', async () => {
    let resolveBundle: (value: { ok: boolean; text?: string }) => void = () => {};
    bridgeMocks.desktopGetDiagnosticsBundle.mockImplementation(
      () =>
        new Promise<{ ok: boolean; text?: string }>((resolve) => {
          resolveBundle = resolve;
        }),
    );
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);

    await waitFor(() =>
      expect(container.querySelector('[data-diagnostics-download]')?.textContent).toBe('Сохранение…'),
    );
    expect((container.querySelector('[data-diagnostics-download]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-diagnostics-open-folder]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-diagnostics-open-data]') as HTMLButtonElement).disabled).toBe(true);

    resolveBundle({ ok: true, text: DIAG_TEXT_RU });
    await waitFor(() => expect(statusText(container)).toBe('Сохранено'));
    expect((container.querySelector('[data-diagnostics-download]') as HTMLButtonElement).disabled).toBe(false);
    expect(bridgeMocks.desktopSaveTextFile).toHaveBeenCalledTimes(1);
  });

  it('ошибка bundle (ok:false, error) → .d-error-state с текстом ошибки, сохранение не вызывается', async () => {
    bridgeMocks.desktopGetDiagnosticsBundle.mockResolvedValue({ ok: false, error: 'forbidden' });
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);

    await waitFor(() => expect(errorText(container)).toContain('forbidden'));
    const alert = container.querySelector('[data-diagnostics-error]') as HTMLElement;
    expect(alert.className).toContain('d-error-state');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Не удалось выполнить действие');
    expect(bridgeMocks.desktopSaveTextFile).not.toHaveBeenCalled();
    expect(statusText(container)).toBe('');
  });

  it('ошибка bundle без текста → локализованный фолбэк', async () => {
    bridgeMocks.desktopGetDiagnosticsBundle.mockResolvedValue({ ok: false });
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);
    await waitFor(() => expect(errorText(container)).toContain('Не удалось получить диагностический журнал'));
  });

  it('ошибка сохранения файла → .d-error-state, статуса «Сохранено» нет', async () => {
    bridgeMocks.desktopSaveTextFile.mockResolvedValue({ saved: false, error: 'disk full' });
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);

    await waitFor(() => expect(errorText(container)).toContain('disk full'));
    expect(bridgeMocks.desktopSaveTextFile).toHaveBeenCalledWith('health-engine-diagnostics.txt', DIAG_TEXT_RU);
    expect(statusText(container)).toBe('');
  });

  it('отмена диалога сохранения — статус «Сохранение отменено» без ошибки', async () => {
    bridgeMocks.desktopSaveTextFile.mockResolvedValue({ saved: false, canceled: true });
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);

    await waitFor(() => expect(statusText(container)).toBe('Сохранение отменено'));
    expect(container.querySelector('[data-diagnostics-error]')).toBeNull();
  });

  it('исключение моста при получении bundle → ошибка с сообщением', async () => {
    bridgeMocks.desktopGetDiagnosticsBundle.mockRejectedValue(new Error('ipc down'));
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);

    await waitFor(() => expect(errorText(container)).toContain('ipc down'));
    expect(bridgeMocks.desktopSaveTextFile).not.toHaveBeenCalled();
  });
});

describe('DesktopDiagnosticsPanel: папки', () => {
  it('«Открыть папку» вызывает desktopOpenDiagnosticsFolder и показывает «Папка открыта»', async () => {
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-open-folder]') as HTMLButtonElement);

    await waitFor(() => expect(bridgeMocks.desktopOpenDiagnosticsFolder).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(statusText(container)).toBe('Папка открыта'));
    expect(container.querySelector('[data-diagnostics-error]')).toBeNull();
  });

  it('ошибка открытия папки диагностики → .d-error-state', async () => {
    bridgeMocks.desktopOpenDiagnosticsFolder.mockResolvedValue({ ok: false, error: 'forbidden' });
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-open-folder]') as HTMLButtonElement);

    await waitFor(() => expect(errorText(container)).toContain('forbidden'));
    expect(errorText(container)).toContain('Не удалось выполнить действие');
  });

  it('«Открыть папку данных» вызывает desktopOpenDataFolder; false → ошибка', async () => {
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-open-data]') as HTMLButtonElement);
    await waitFor(() => expect(bridgeMocks.desktopOpenDataFolder).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(statusText(container)).toBe('Папка открыта'));

    bridgeMocks.desktopOpenDataFolder.mockResolvedValue(false);
    fireEvent.click(container.querySelector('[data-diagnostics-open-data]') as HTMLButtonElement);
    await waitFor(() => expect(errorText(container)).toContain('Не удалось открыть папку данных'));
    expect(statusText(container)).toBe('');
  });

  it('исключение desktopOpenDataFolder → ошибка с сообщением', async () => {
    bridgeMocks.desktopOpenDataFolder.mockRejectedValue(new Error('shell failed'));
    const { container } = render(<DesktopDiagnosticsPanel />);
    fireEvent.click(container.querySelector('[data-diagnostics-open-data]') as HTMLButtonElement);
    await waitFor(() => expect(errorText(container)).toContain('shell failed'));
  });
});

describe('DesktopDiagnosticsPanel: EN-локаль', () => {
  it('английские тексты и статусы без кириллицы (проп locale="en")', async () => {
    bridgeMocks.desktopGetDiagnosticsBundle.mockResolvedValue({ ok: true, text: DIAG_TEXT_EN });
    bridgeMocks.desktopOpenDiagnosticsFolder.mockResolvedValue({ ok: false });
    const { container } = render(<DesktopDiagnosticsPanel locale="en" />);

    expect(container.textContent).toContain('Local diagnostics');
    expect(container.textContent).toContain('JSONL log in userData/diagnostics');
    expect(container.textContent).toContain('no network');
    expect(container.querySelector('[data-diagnostics-download]')?.textContent).toBe('Download log');
    expect(container.querySelector('[data-diagnostics-open-folder]')?.textContent).toBe('Open folder');
    expect(container.querySelector('[data-diagnostics-open-data]')?.textContent).toBe('Open data folder');

    fireEvent.click(container.querySelector('[data-diagnostics-download]') as HTMLButtonElement);
    await waitFor(() => expect(statusText(container)).toBe('Saved'));
    expect(bridgeMocks.desktopSaveTextFile).toHaveBeenCalledWith('health-engine-diagnostics.txt', DIAG_TEXT_EN);

    // Ошибка без деталей → английский фолбэк, кириллицы нет.
    fireEvent.click(container.querySelector('[data-diagnostics-open-folder]') as HTMLButtonElement);
    await waitFor(() => expect(errorText(container)).toContain('Could not open the diagnostics folder'));
    expect(container.textContent || '').not.toMatch(/[А-Яа-яЁё]/);
  });

  it('без пропа берёт локаль из useLocale()', async () => {
    setLocale('en');
    const { container } = render(<DesktopDiagnosticsPanel />);
    expect(screen.getByText('Local diagnostics')).toBeTruthy();
    expect(container.querySelector('[data-diagnostics-download]')?.textContent).toBe('Download log');
    expect(container.textContent || '').not.toMatch(/[А-Яа-яЁё]/);
  });
});
