/**
 * desktop-windows-card.test.tsx — карточка настроек Windows-версии:
 * загрузка через desktopGetSettings(), переключатели role=switch с aria-checked,
 * сохранение патча через desktopSetSettings(patch), состояния загрузки/ошибки
 * и безопасное поведение без моста (null).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';

const bridge = vi.hoisted(() => ({
  desktopGetSettings: vi.fn(),
  desktopSetSettings: vi.fn(),
  desktopGetReminderTaskStatus: vi.fn(),
  desktopSyncReminderTasks: vi.fn(),
}));

vi.mock('../../core/desktop-bridge', () => bridge);

import { setLocale } from '../../data/interactions-labels';
import { DesktopWindowsCard } from '../desktop/DesktopWindowsCard';

const CLOSE_LABEL = 'Сворачивать в трей при закрытии';
const LOGIN_LABEL = 'Запускать при входе в Windows';

beforeEach(() => {
  setLocale('ru');
  bridge.desktopGetSettings.mockReset();
  bridge.desktopSetSettings.mockReset();
  bridge.desktopGetReminderTaskStatus.mockReset();
  bridge.desktopGetReminderTaskStatus.mockResolvedValue(null);
  bridge.desktopSyncReminderTasks.mockReset();
  bridge.desktopSyncReminderTasks.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopWindowsCard', () => {
  it('1. загружает настройки и рисует переключатели с aria-checked и заметкой о трее', async () => {
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    render(<DesktopWindowsCard />);
    const card = screen.getByTestId('desktop-windows-card');
    expect(card.getAttribute('aria-labelledby')).toBe('desktop-windows-card-title');
    expect(screen.getByRole('heading', { name: 'Windows-версия' })).not.toBeNull();

    const closeSwitch = screen.getByRole('switch', { name: CLOSE_LABEL }) as HTMLButtonElement;
    const loginSwitch = screen.getByRole('switch', { name: LOGIN_LABEL }) as HTMLButtonElement;
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));
    expect(closeSwitch.getAttribute('aria-checked')).toBe('true');
    expect(loginSwitch.getAttribute('aria-checked')).toBe('false');
    expect(loginSwitch.disabled).toBe(false);
    expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/пока приложение находится в трее/)).not.toBeNull();
  });

  it('2. пока настройки грузятся — статус загрузки и переключатели disabled', async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    bridge.desktopGetSettings.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    render(<DesktopWindowsCard />);
    expect(screen.getByRole('status').textContent).toContain('Загрузка настроек');
    const closeSwitch = screen.getByRole('switch', { name: CLOSE_LABEL }) as HTMLButtonElement;
    expect(closeSwitch.disabled).toBe(true);
    expect(closeSwitch.getAttribute('aria-checked')).toBe('true');

    await act(async () => {
      resolveLoad({ closeToTray: true, startAtLogin: true });
    });
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('switch', { name: LOGIN_LABEL }).getAttribute('aria-checked')).toBe('true');
  });

  it('3. клик по переключателю вызывает desktopSetSettings с патчем, блокирует на время сохранения и применяет ответ', async () => {
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    let resolveSave: (value: unknown) => void = () => {};
    bridge.desktopSetSettings.mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    render(<DesktopWindowsCard />);
    const closeSwitch = screen.getByRole('switch', { name: CLOSE_LABEL }) as HTMLButtonElement;
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));

    fireEvent.click(closeSwitch);
    expect(bridge.desktopSetSettings).toHaveBeenCalledWith({ closeToTray: false });
    expect(closeSwitch.disabled).toBe(true);
    expect(closeSwitch.getAttribute('aria-checked')).toBe('true');

    await act(async () => {
      resolveSave({ closeToTray: false, startAtLogin: false });
    });
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));
    expect(closeSwitch.getAttribute('aria-checked')).toBe('false');

    bridge.desktopSetSettings.mockResolvedValue({ closeToTray: false, startAtLogin: true });
    const loginSwitch = screen.getByRole('switch', { name: LOGIN_LABEL }) as HTMLButtonElement;
    fireEvent.click(loginSwitch);
    expect(bridge.desktopSetSettings).toHaveBeenLastCalledWith({ startAtLogin: true });
    await waitFor(() => expect(loginSwitch.getAttribute('aria-checked')).toBe('true'));
    expect(loginSwitch.disabled).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('4. boolean true от моста применяет переключение, false/ошибка — показывает alert и не меняет значение', async () => {
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    bridge.desktopSetSettings.mockResolvedValueOnce(true);
    render(<DesktopWindowsCard />);
    const closeSwitch = screen.getByRole('switch', { name: CLOSE_LABEL }) as HTMLButtonElement;
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));
    fireEvent.click(closeSwitch);
    await waitFor(() => expect(closeSwitch.getAttribute('aria-checked')).toBe('false'));
    expect(closeSwitch.disabled).toBe(false);

    bridge.desktopSetSettings.mockRejectedValueOnce(new Error('ipc failed'));
    fireEvent.click(closeSwitch);
    expect(await screen.findByRole('alert')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Не удалось сохранить');
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));
    expect(closeSwitch.getAttribute('aria-checked')).toBe('false');
  });

  it('5. null от desktopGetSettings (нет моста) — безопасное недоступное состояние без вызовов set', async () => {
    bridge.desktopGetSettings.mockResolvedValue(null);
    render(<DesktopWindowsCard />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('недоступны'));
    const closeSwitch = screen.getByRole('switch', { name: CLOSE_LABEL }) as HTMLButtonElement;
    expect(closeSwitch.disabled).toBe(true);
    fireEvent.click(closeSwitch);
    expect(bridge.desktopSetSettings).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('6. исключение при загрузке — alert и disabled-переключатели, без падения', async () => {
    bridge.desktopGetSettings.mockRejectedValue(new Error('bridge down'));
    render(<DesktopWindowsCard />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Не удалось загрузить');
    expect(screen.getByRole('status').textContent).toContain('недоступны');
    expect((screen.getByRole('switch', { name: CLOSE_LABEL }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('7. статус фоновых задач Планировщика: активные, ошибка, пропуск и недоступность', async () => {
    const status = (over: Record<string, unknown> = {}) => ({
      lastSyncAt: 1_700_000_000_000,
      ok: true,
      skipped: false,
      expected: 2,
      registered: 2,
      missing: 0,
      error: '',
      ...over,
    });
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    bridge.desktopGetReminderTaskStatus.mockResolvedValueOnce({ enabled: true, status: status() });
    const view = render(<DesktopWindowsCard />);
    const row = await screen.findByTestId('desktop-reminder-task-status');
    expect(row.getAttribute('data-desktop')).toBe('reminder-task-status');
    expect(row.textContent).toContain('Фоновые задачи Планировщика Windows: 2');
    view.unmount();

    bridge.desktopGetReminderTaskStatus.mockResolvedValueOnce({
      enabled: true,
      status: status({ ok: false, registered: 0, missing: 2, error: 'Access is denied' }),
    });
    const view2 = render(<DesktopWindowsCard />);
    expect((await screen.findByTestId('desktop-reminder-task-status')).textContent).toContain(
      'Фоновые задачи не созданы: Access is denied',
    );
    view2.unmount();

    bridge.desktopGetReminderTaskStatus.mockResolvedValueOnce({
      enabled: true,
      status: status({ skipped: true, registered: 0 }),
    });
    const view3 = render(<DesktopWindowsCard />);
    expect((await screen.findByTestId('desktop-reminder-task-status')).textContent).toContain('тестовом профиле');
    view3.unmount();

    bridge.desktopGetReminderTaskStatus.mockResolvedValueOnce({ enabled: false, status: status({ lastSyncAt: 0 }) });
    const view4 = render(<DesktopWindowsCard />);
    expect((await screen.findByTestId('desktop-reminder-task-status')).textContent).toContain('установленной версии');
    view4.unmount();
  });

  it('8. кнопка «Пересинхронизировать задачи» вызывает desktopSyncReminderTasks и обновляет статус', async () => {
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    const base = {
      lastSyncAt: 1_700_000_000_000,
      ok: false,
      skipped: false,
      expected: 1,
      registered: 0,
      missing: 1,
      error: 'Access is denied',
    };
    bridge.desktopGetReminderTaskStatus.mockResolvedValueOnce({ enabled: true, status: base });
    let resolveSync: (v: unknown) => void = () => {};
    bridge.desktopSyncReminderTasks.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSync = resolve;
      }),
    );
    render(<DesktopWindowsCard />);
    const btn = (await screen.findByTestId('desktop-reminder-sync-now')) as HTMLButtonElement;
    expect(btn.getAttribute('aria-label')).toContain('Пересинхронизировать');
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(bridge.desktopSyncReminderTasks).toHaveBeenCalledTimes(1);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain('Синхронизируем');

    resolveSync({
      enabled: true,
      status: { ...base, lastSyncAt: 1_700_000_100_000, ok: true, registered: 1, missing: 0, error: '' },
    });
    await waitFor(() =>
      expect(screen.getByTestId('desktop-reminder-task-status').textContent).toContain(
        'Фоновые задачи Планировщика Windows: 1',
      ),
    );
    expect((screen.getByTestId('desktop-reminder-sync-now') as HTMLButtonElement).disabled).toBe(false);

    bridge.desktopGetReminderTaskStatus.mockClear();
  });

  it('9. без включённого Планировщика кнопка пересинхронизации не показывается', async () => {
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    bridge.desktopGetReminderTaskStatus.mockResolvedValueOnce({
      enabled: false,
      status: { lastSyncAt: 0, ok: false, skipped: false, expected: 0, registered: 0, missing: 0, error: '' },
    });
    render(<DesktopWindowsCard />);
    expect(await screen.findByTestId('desktop-reminder-task-status')).not.toBeNull();
    expect(screen.queryByTestId('desktop-reminder-sync-now')).toBeNull();
  });

  it('10. EN: заголовок, переключатели, статус Планировщика, кнопка, ошибка и заметка без кириллицы', async () => {
    setLocale('en');
    bridge.desktopGetSettings.mockResolvedValue({ closeToTray: true, startAtLogin: false });
    bridge.desktopGetReminderTaskStatus.mockResolvedValue({
      enabled: true,
      status: {
        lastSyncAt: 1_700_000_000_000,
        ok: true,
        skipped: false,
        expected: 2,
        registered: 2,
        missing: 0,
        error: '',
      },
    });
    const cyrillic = /[А-Яа-яЁё]/;
    const checkNoCyrillic = (container: HTMLElement) => {
      expect(container.textContent).not.toMatch(cyrillic);
      for (const el of Array.from(container.querySelectorAll('[aria-label], [title], [placeholder]'))) {
        for (const name of ['aria-label', 'title', 'placeholder']) {
          const value = el.getAttribute(name);
          if (value) expect(value).not.toMatch(cyrillic);
        }
      }
    };

    const view = render(<DesktopWindowsCard />);
    expect(screen.getByRole('heading', { name: 'Windows version' })).not.toBeNull();
    const closeSwitch = screen.getByRole('switch', { name: 'Minimize to tray on close' }) as HTMLButtonElement;
    await waitFor(() => expect(closeSwitch.disabled).toBe(false));
    expect(closeSwitch.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Launch at Windows sign-in' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect((await screen.findByTestId('desktop-reminder-task-status')).textContent).toContain(
      'Windows Task Scheduler background tasks: 2',
    );
    expect(screen.getByTestId('desktop-reminder-sync-now').getAttribute('aria-label')).toBe(
      'Resync reminder tasks in Windows Task Scheduler',
    );
    expect(view.container.textContent).toContain('Reminders keep working while the app is in the tray');
    checkNoCyrillic(view.container);
    view.unmount();

    bridge.desktopGetSettings.mockRejectedValue(new Error('bridge down'));
    const failed = render(<DesktopWindowsCard />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load Windows version settings.');
    expect(screen.getByText('Windows version settings are unavailable.')).not.toBeNull();
    checkNoCyrillic(failed.container);
  });
});
