/**
 * desktop-settings-sheet.test.tsx — лист настроек Windows-оболочки:
 * закрытый → null; заголовок/eyebrow/категории/aria и фокус на закрытии;
 * переключение категорий и карточки; сегменты внешнего вида → setDesktopPrefs
 * и атрибуты <html>; маршруты «Данные»/«О приложении»; фолбэк версии;
 * Escape/подложка/крестик → onClose; фокус-трап, возврат фокуса и блокировка
 * прокрутки body; стрелки/Home/End на навигации; EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const bridge = vi.hoisted(() => ({
  desktopInfoSync: vi.fn(),
  desktopGetSettings: vi.fn(),
  desktopSetSettings: vi.fn(),
}));

vi.mock('../../core/desktop-bridge', () => bridge);

vi.mock('../desktop/DesktopWindowsCard', () => ({
  DesktopWindowsCard: () => React.createElement('div', { 'data-testid': 'mock-windows-card' }, 'Windows card'),
  default: () => React.createElement('div', { 'data-testid': 'mock-windows-card' }, 'Windows card'),
}));

vi.mock('../desktop/DesktopUpdateCard', () => ({
  DesktopUpdateCard: () => React.createElement('div', { 'data-testid': 'mock-updates-card' }, 'Updates card'),
  default: () => React.createElement('div', { 'data-testid': 'mock-updates-card' }, 'Updates card'),
}));

vi.mock('../desktop/DesktopSecurityCard', () => ({
  DesktopSecurityCard: () => React.createElement('div', { 'data-testid': 'mock-security-card' }, 'Security card'),
  default: () => React.createElement('div', { 'data-testid': 'mock-security-card' }, 'Security card'),
}));

vi.mock('../desktop/DesktopStoragePanel', () => ({
  DesktopStoragePanel: () => React.createElement('div', { 'data-testid': 'mock-storage-panel' }, 'Storage panel'),
  default: () => React.createElement('div', { 'data-testid': 'mock-storage-panel' }, 'Storage panel'),
}));

vi.mock('../desktop/DesktopDiagnosticsPanel', () => ({
  DesktopDiagnosticsPanel: () =>
    React.createElement('div', { 'data-testid': 'mock-diagnostics-panel' }, 'Diagnostics panel'),
  default: () => React.createElement('div', { 'data-testid': 'mock-diagnostics-panel' }, 'Diagnostics panel'),
}));

import { DESKTOP_PREFS_KEYS, resetDesktopPrefsForTests } from '../../core/desktop-prefs';
import { KEYBINDINGS_STORAGE_KEY, REBINDABLE_KEYBINDINGS, saveKeybindings } from '../../core/desktop-keybindings';
import { ONBOARDING_STORAGE_KEY } from '../../core/desktop-onboarding';
import { setLocale } from '../../data/interactions-labels';
import { DesktopSettingsSheet, type DesktopSettingsSheetProps } from '../desktop/DesktopSettingsSheet';

const HTML_PREF_ATTRS = ['data-theme', 'data-theme-mode', 'data-density', 'data-glass', 'data-motion'] as const;

function clearHtmlPrefAttrs(): void {
  for (const attr of HTML_PREF_ATTRS) document.documentElement.removeAttribute(attr);
}

function renderSheet(overrides: Partial<DesktopSettingsSheetProps> = {}) {
  const props: DesktopSettingsSheetProps = {
    open: true,
    onClose: vi.fn(),
    onOpenRoute: vi.fn(),
    onOpenShortcuts: vi.fn(),
    ...overrides,
  };
  const view = render(<DesktopSettingsSheet {...props} />);
  return { ...view, props };
}

beforeEach(() => {
  setLocale('ru');
  resetDesktopPrefsForTests();
  localStorage.clear();
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  document.body.style.overflow = '';
  clearHtmlPrefAttrs();
  bridge.desktopInfoSync.mockReset();
  bridge.desktopInfoSync.mockReturnValue({
    version: '3.2.1',
    platform: 'win32',
    arch: 'x64',
    electron: '30.0.0',
    chrome: '124.0.0',
  });
  bridge.desktopGetSettings.mockReset();
  bridge.desktopGetSettings.mockResolvedValue({
    closeToTray: true,
    startAtLogin: false,
    quickCaptureHotkey: false,
    betaChannel: false,
  });
  bridge.desktopSetSettings.mockReset();
  bridge.desktopSetSettings.mockImplementation(async (patch: Record<string, unknown>) => ({
    closeToTray: true,
    startAtLogin: false,
    quickCaptureHotkey: false,
    betaChannel: false,
    ...patch,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setLocale('ru');
  resetDesktopPrefsForTests();
  localStorage.clear();
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  document.body.style.overflow = '';
  clearHtmlPrefAttrs();
});

describe('DesktopSettingsSheet', () => {
  it('1. закрытый лист возвращает null и не перехватывает Esc', () => {
    const { container, props } = renderSheet({ open: false });
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).not.toHaveBeenCalled();
    expect(document.body.style.overflow).toBe('');
  });

  it('2. открытый лист: подложка, заголовок, eyebrow, 8 категорий, aria и фокус на закрытии', () => {
    const { container } = renderSheet();
    const overlay = container.querySelector('.d-drawer-overlay.d-settings-overlay');
    expect(overlay).not.toBeNull();

    const dialog = screen.getByRole('dialog', { name: 'Настройки' });
    expect(dialog.classList.contains('d-sheet')).toBe(true);
    expect(dialog.classList.contains('d-settings-sheet')).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('d-settings-title');
    expect(container.querySelector('.d-sheet-head .d-home-eyebrow')?.textContent).toBe('WINDOWS');

    const heading = screen.getByRole('heading', { level: 2, name: 'Настройки' });
    expect(heading.id).toBe('d-settings-title');

    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    expect(closeBtn.classList.contains('d-sheet-close')).toBe(true);
    expect(closeBtn.querySelector('svg')).not.toBeNull();
    expect(document.activeElement).toBe(closeBtn);

    const tablist = screen.getByRole('tablist', { name: 'Разделы настроек' });
    expect(tablist.classList.contains('d-sheet-nav')).toBe(true);
    expect(tablist.getAttribute('aria-orientation')).toBe('vertical');
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      'Внешний вид',
      'Windows',
      'Клавиши',
      'Обновления',
      'Безопасность входа',
      'Данные',
      'Диагностика',
      'О приложении',
    ]);
    expect(tabs.map((tab) => tab.id)).toEqual([
      'd-settings-tab-appearance',
      'd-settings-tab-windows',
      'd-settings-tab-keys',
      'd-settings-tab-updates',
      'd-settings-tab-security',
      'd-settings-tab-data',
      'd-settings-tab-diagnostics',
      'd-settings-tab-about',
    ]);
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
      'false',
      'false',
      'false',
      'false',
      'false',
    ]);
    expect(tabs.map((tab) => tab.getAttribute('aria-controls'))).toEqual(Array(8).fill('d-settings-panel'));
    expect(tabs[0].classList.contains('d-sheet-nav-item')).toBe(true);
    expect(tabs[0].classList.contains('is-active')).toBe(true);
    expect(tabs[0].tabIndex).toBe(0);
    expect(tabs[1].tabIndex).toBe(-1);

    const panel = screen.getByRole('tabpanel');
    expect(panel.id).toBe('d-settings-panel');
    expect(panel.classList.contains('d-sheet-body')).toBe(true);
    expect(panel.getAttribute('aria-labelledby')).toBe('d-settings-tab-appearance');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('3. переключение категорий показывает нужную секцию и карточку', async () => {
    const { container, props } = renderSheet();
    expect(container.querySelector('[data-settings-section="appearance"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Windows' }));
    expect(screen.getByRole('tab', { name: 'Windows' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Внешний вид' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('d-settings-tab-windows');
    expect(screen.getByTestId('mock-windows-card')).not.toBeNull();
    expect(container.querySelector('[data-settings-section="appearance"]')).toBeNull();
    await waitFor(() => expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('tab', { name: 'Клавиши' }));
    expect(container.querySelector('[data-settings-section="keys"]')).not.toBeNull();
    expect(screen.queryByTestId('mock-windows-card')).toBeNull();
    expect(container.querySelectorAll('.d-keybinding-row').length).toBe(REBINDABLE_KEYBINDINGS.length);

    fireEvent.click(screen.getByRole('tab', { name: 'Обновления' }));
    expect(screen.getByTestId('mock-updates-card')).not.toBeNull();
    expect(screen.queryByTestId('mock-windows-card')).toBeNull();
    await waitFor(() => expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('tab', { name: 'Безопасность входа' }));
    expect(screen.getByTestId('mock-security-card')).not.toBeNull();
    expect(screen.queryByTestId('mock-updates-card')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Диагностика' }));
    expect(container.querySelector('[data-settings-section="diagnostics"]')).not.toBeNull();
    expect(screen.getByTestId('mock-diagnostics-panel')).not.toBeNull();

    expect(props.onClose).not.toHaveBeenCalled();
    expect(props.onOpenRoute).not.toHaveBeenCalled();
  });

  it('4. «Внешний вид»: сегменты меняют prefs, aria-pressed и атрибуты <html>', () => {
    const { container } = renderSheet();

    const themeGroup = screen.getByRole('group', { name: 'Тема' });
    const dark = within(themeGroup).getByRole('button', { name: 'Тёмная' });
    const light = within(themeGroup).getByRole('button', { name: 'Светлая' });
    const amoled = within(themeGroup).getByRole('button', { name: 'AMOLED' });
    expect(dark.classList.contains('d-seg-btn')).toBe(true);
    expect(dark.classList.contains('is-active')).toBe(true);
    expect(dark.getAttribute('aria-pressed')).toBe('true');
    expect(light.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(light);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme-mode')).toBe('manual');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.theme)).toBe('light');
    expect(light.getAttribute('aria-pressed')).toBe('true');
    expect(light.classList.contains('is-active')).toBe(true);
    expect(dark.getAttribute('aria-pressed')).toBe('false');
    expect(dark.classList.contains('is-active')).toBe(false);

    fireEvent.click(amoled);
    expect(document.documentElement.getAttribute('data-theme')).toBe('amoled');
    expect(amoled.getAttribute('aria-pressed')).toBe('true');

    // «Тонкий арт в AMOLED» — opt-in (по умолчанию выкл; data-amoled-art на html).
    const amoledArtGroup = screen.getByRole('group', { name: 'Тонкий арт в AMOLED' });
    const artOff = within(amoledArtGroup).getByRole('button', { name: 'Выкл' });
    const artOn = within(amoledArtGroup).getByRole('button', { name: 'Вкл' });
    expect(artOff.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.getAttribute('data-amoled-art')).toBe('off');
    fireEvent.click(artOn);
    expect(document.documentElement.getAttribute('data-amoled-art')).toBe('on');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.amoledArt)).toBe('1');
    expect(artOn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(artOff);
    expect(document.documentElement.getAttribute('data-amoled-art')).toBe('off');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.amoledArt)).toBe('0');

    const densityGroup = screen.getByRole('group', { name: 'Плотность' });
    const comfortable = within(densityGroup).getByRole('button', { name: 'Комфортная' });
    const compact = within(densityGroup).getByRole('button', { name: 'Компактная' });
    expect(comfortable.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(compact);
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.density)).toBe('compact');
    expect(compact.getAttribute('aria-pressed')).toBe('true');
    expect(comfortable.getAttribute('aria-pressed')).toBe('false');

    const glassGroup = screen.getByRole('group', { name: 'Стекло' });
    const glassOn = within(glassGroup).getByRole('button', { name: 'Вкл' });
    const glassOff = within(glassGroup).getByRole('button', { name: 'Выкл' });
    const glassAuto = within(glassGroup).getByRole('button', { name: 'Авто' });
    expect(glassOn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(glassAuto);
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.glass)).toBe('auto');
    expect(glassAuto.getAttribute('aria-pressed')).toBe('true');
    // «Авто» при обычных системных настройках разрешает стекло.
    expect(document.documentElement.getAttribute('data-glass')).toBe('on');
    fireEvent.click(glassOff);
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.glass)).toBe('off');
    expect(document.documentElement.getAttribute('data-glass')).toBe('off');

    const motionGroup = screen.getByRole('group', { name: 'Анимации' });
    const full = within(motionGroup).getByRole('button', { name: 'Полные' });
    const reduced = within(motionGroup).getByRole('button', { name: 'Уменьшенные' });
    expect(full.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(reduced);
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.motion)).toBe('reduced');
    expect(reduced.getAttribute('aria-pressed')).toBe('true');
    expect(full.getAttribute('aria-pressed')).toBe('false');

    expect(container.querySelectorAll('.d-settings-row').length).toBe(9);
  });

  it('5. кнопка «Горячие клавиши» вызывает onOpenShortcuts и безопасна без обработчика', () => {
    const { props } = renderSheet();
    const btn = screen.getByRole('button', { name: 'Горячие клавиши' });
    expect(btn.classList.contains('d-btn')).toBe(true);
    expect(btn.querySelector('svg')).not.toBeNull();
    fireEvent.click(btn);
    expect(props.onOpenShortcuts).toHaveBeenCalledTimes(1);

    cleanup();
    const view = renderSheet({ onOpenShortcuts: undefined });
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Горячие клавиши' }))).not.toThrow();
    expect(view.props.onClose).not.toHaveBeenCalled();
  });

  it('6. «Данные»: кнопки ведут на точные маршруты профиля и показывают заметку local-first', () => {
    const { props } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Данные' }));

    const exportBtn = screen.getByRole('button', { name: 'Экспорт и резервная копия' });
    const resetBtn = screen.getByRole('button', { name: 'Сброс данных' });
    const notifyBtn = screen.getByRole('button', { name: 'Уведомления и напоминания' });
    for (const btn of [exportBtn, resetBtn, notifyBtn]) expect(btn.classList.contains('d-btn')).toBe(true);
    expect(resetBtn.classList.contains('d-btn-danger')).toBe(true);

    fireEvent.click(exportBtn);
    expect(props.onOpenRoute).toHaveBeenNthCalledWith(
      1,
      { tab: 'profile', subTab: 'settings-export' },
      'Экспорт и резервная копия',
    );
    fireEvent.click(resetBtn);
    expect(props.onOpenRoute).toHaveBeenNthCalledWith(2, { tab: 'profile', subTab: 'settings-reset' }, 'Сброс данных');
    fireEvent.click(notifyBtn);
    expect(props.onOpenRoute).toHaveBeenNthCalledWith(
      3,
      { tab: 'profile', subTab: 'notifications' },
      'Уведомления и напоминания',
    );
    expect(props.onOpenRoute).toHaveBeenCalledTimes(3);

    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toContain('local-first');
    expect(panel.textContent).toContain('локально на этом компьютере');
    expect(panel.textContent).toContain('Профиль → Настройки');
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('7. «О приложении»: название, версия, платформа, маршруты и правовая заметка', () => {
    const { container, props } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'О приложении' }));

    expect(container.querySelector('[data-setting-value="app-name"]')?.textContent).toBe('Health Engine');
    expect(container.querySelector('[data-setting-value="version"]')?.textContent).toBe('3.2.1');
    expect(container.querySelector('[data-setting-value="platform"]')?.textContent).toBe('Windows · x64');
    expect(bridge.desktopInfoSync).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Диагностика обновлений' }));
    expect(props.onOpenRoute).toHaveBeenNthCalledWith(
      1,
      { tab: 'profile', subTab: 'settings-system' },
      'Диагностика обновлений',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт настроек' }));
    expect(props.onOpenRoute).toHaveBeenNthCalledWith(
      2,
      { tab: 'profile', subTab: 'settings-export' },
      'Экспорт настроек',
    );
    expect(props.onOpenRoute).toHaveBeenCalledTimes(2);

    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toContain('Не является медицинским изделием');
    expect(panel.textContent).toContain('не заменяет консультацию врача');
  });

  it('8. «О приложении» без моста, при исключении и на другой платформе: безопасные значения', () => {
    bridge.desktopInfoSync.mockReturnValue(null);
    const first = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'О приложении' }));
    expect(first.container.querySelector('[data-setting-value="version"]')?.textContent).toBe('—');
    expect(first.container.querySelector('[data-setting-value="platform"]')?.textContent).toBe('—');
    expect(first.container.querySelector('[data-setting-value="app-name"]')?.textContent).toBe('Health Engine');
    first.unmount();

    bridge.desktopInfoSync.mockImplementation(() => {
      throw new Error('ipc down');
    });
    const second = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'О приложении' }));
    expect(second.container.querySelector('[data-setting-value="version"]')?.textContent).toBe('—');
    expect(second.container.querySelector('[data-setting-value="platform"]')?.textContent).toBe('—');
    second.unmount();

    bridge.desktopInfoSync.mockReturnValue({
      version: '3.3.0',
      platform: 'darwin',
      arch: 'arm64',
      electron: '',
      chrome: '',
    });
    const third = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'О приложении' }));
    expect(third.container.querySelector('[data-setting-value="version"]')?.textContent).toBe('3.3.0');
    expect(third.container.querySelector('[data-setting-value="platform"]')?.textContent).toBe('macOS · arm64');
  });

  it('9. Escape закрывает лист (изнутри диалога и с документа), прочие клавиши — нет', () => {
    const { props } = renderSheet();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Закрыть' }), { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.keyDown(document, { key: 'a' });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('10. крестик и mousedown по подложке закрывают, mousedown внутри листа — нет', () => {
    const { container, props } = renderSheet();
    const overlay = container.querySelector('.d-drawer-overlay') as HTMLElement;
    const dialog = screen.getByRole('dialog');

    fireEvent.mouseDown(dialog);
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole('heading', { level: 2, name: 'Настройки' }));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(overlay);
    expect(props.onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('11. Tab/Shift+Tab удерживают фокус внутри листа и закольцовывают его', () => {
    renderSheet();
    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    const lastBtn = screen.getByRole('button', { name: 'Горячие клавиши' });
    expect(document.activeElement).toBe(closeBtn);

    lastBtn.focus();
    expect(document.activeElement).toBe(lastBtn);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(lastBtn);

    const outside = document.createElement('button');
    outside.textContent = 'outside';
    document.body.appendChild(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(closeBtn);
      outside.focus();
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(lastBtn);
    } finally {
      outside.remove();
    }
  });

  it('12. блокировка прокрутки body сохраняется и восстанавливается, фокус возвращается на источник', () => {
    document.body.style.overflow = 'scroll';
    const trigger = document.createElement('button');
    trigger.textContent = 'trigger';
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const view = renderSheet();
    expect(document.body.style.overflow).toBe('hidden');
    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    expect(document.activeElement).toBe(closeBtn);

    view.rerender(
      <DesktopSettingsSheet
        open={false}
        onClose={view.props.onClose}
        onOpenRoute={view.props.onOpenRoute}
        onOpenShortcuts={view.props.onOpenShortcuts}
      />,
    );
    expect(document.body.style.overflow).toBe('scroll');
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole('dialog')).toBeNull();
    trigger.remove();
  });

  it('13. размонтирование открытого листа возвращает фокус и прокрутку', () => {
    document.body.style.overflow = 'auto';
    const trigger = document.createElement('button');
    trigger.textContent = 'trigger';
    document.body.appendChild(trigger);
    trigger.focus();

    const view = renderSheet();
    expect(document.body.style.overflow).toBe('hidden');
    view.unmount();
    expect(document.body.style.overflow).toBe('auto');
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('14. повторное открытие сбрасывает категорию на «Внешний вид» и фокусирует закрытие', () => {
    const onClose = vi.fn();
    const onOpenRoute = vi.fn();
    const { rerender } = render(<DesktopSettingsSheet open onClose={onClose} onOpenRoute={onOpenRoute} />);
    fireEvent.click(screen.getByRole('tab', { name: 'О приложении' }));
    expect(screen.getByRole('tab', { name: 'О приложении' }).getAttribute('aria-selected')).toBe('true');

    rerender(<DesktopSettingsSheet open={false} onClose={onClose} onOpenRoute={onOpenRoute} />);
    rerender(<DesktopSettingsSheet open onClose={onClose} onOpenRoute={onOpenRoute} />);
    expect(screen.getByRole('tab', { name: 'Внешний вид' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'О приложении' }).getAttribute('aria-selected')).toBe('false');
    expect(document.querySelector('[data-settings-section="appearance"]')).not.toBeNull();
    expect(document.querySelector('[data-settings-section="about"]')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Закрыть' }));
  });

  it('15. стрелки, Home и End переключают категории и переводят фокус по вкладкам', () => {
    renderSheet();
    const appearanceTab = screen.getByRole('tab', { name: 'Внешний вид' });
    appearanceTab.focus();

    fireEvent.keyDown(appearanceTab, { key: 'ArrowDown' });
    const windowsTab = screen.getByRole('tab', { name: 'Windows' });
    expect(windowsTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(windowsTab);
    expect(screen.getByTestId('mock-windows-card')).not.toBeNull();

    fireEvent.keyDown(windowsTab, { key: 'ArrowDown' });
    const keysTab = screen.getByRole('tab', { name: 'Клавиши' });
    expect(keysTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(keysTab);
    expect(document.querySelector('[data-settings-section="keys"]')).not.toBeNull();

    fireEvent.keyDown(keysTab, { key: 'ArrowDown' });
    const updatesTab = screen.getByRole('tab', { name: 'Обновления' });
    expect(updatesTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(updatesTab);

    fireEvent.keyDown(updatesTab, { key: 'ArrowUp' });
    expect(screen.getByRole('tab', { name: 'Клавиши' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Клавиши' }));

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Клавиши' }), { key: 'ArrowUp' });
    expect(screen.getByRole('tab', { name: 'Windows' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Windows' }));

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Windows' }), { key: 'End' });
    const aboutTab = screen.getByRole('tab', { name: 'О приложении' });
    expect(aboutTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(aboutTab);

    fireEvent.keyDown(aboutTab, { key: 'Home' });
    const firstTab = screen.getByRole('tab', { name: 'Внешний вид' });
    expect(firstTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(firstTab);

    fireEvent.keyDown(firstTab, { key: 'ArrowUp' });
    expect(screen.getByRole('tab', { name: 'О приложении' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'О приложении' }), { key: 'ArrowDown' });
    expect(screen.getByRole('tab', { name: 'Внешний вид' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Внешний вид' }));
  });

  it('16. EN-локаль: заголовок, категории, подписи и маршруты на английском', () => {
    setLocale('en');
    const { container, props } = renderSheet();
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).not.toBeNull();

    const tabs = within(screen.getByRole('tablist', { name: 'Settings sections' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      'Appearance',
      'Windows',
      'Shortcuts',
      'Updates',
      'Sign-in security',
      'Data',
      'Diagnostics',
      'About',
    ]);
    expect(screen.getByRole('group', { name: 'Theme' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    fireEvent.click(screen.getByRole('tab', { name: 'Data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export and backup' }));
    expect(props.onOpenRoute).toHaveBeenLastCalledWith(
      { tab: 'profile', subTab: 'settings-export' },
      'Export and backup',
    );
    expect(screen.getByRole('tabpanel').textContent).toContain('local-first');

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(screen.getByRole('button', { name: 'Update diagnostics' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Export settings' })).not.toBeNull();
    expect(container.querySelector('[data-setting-value="platform"]')?.textContent).toBe('Windows · x64');
    expect(screen.getByRole('tabpanel').textContent).toContain('not a medical device');
  });

  it('17. тема «Системная»: следует prefers-color-scheme, сохраняет режим; ручной выбор → manual', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    renderSheet();

    const initialGroup = screen.getByRole('group', { name: 'Тема' });
    const system = within(initialGroup).getByRole('button', { name: 'Системная' });
    expect(system.getAttribute('aria-pressed')).toBe('false');
    expect(within(initialGroup).getByRole('button', { name: 'Тёмная' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(system);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme-mode')).toBe('system');
    expect(localStorage.getItem('he_app_theme')).toBe('light');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('system');
    const activeGroup = screen.getByRole('group', { name: 'Тема' });
    expect(within(activeGroup).getByRole('button', { name: 'Системная' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(activeGroup).getByRole('button', { name: 'Тёмная' }).getAttribute('aria-pressed')).toBe('false');

    // Ручной выбор после системного режима возвращает manual.
    fireEvent.click(within(activeGroup).getByRole('button', { name: 'Тёмная' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme-mode')).toBe('manual');
    expect(localStorage.getItem('he_app_theme')).toBe('dark');
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.themeMode)).toBe('manual');
    const manualGroup = screen.getByRole('group', { name: 'Тема' });
    expect(within(manualGroup).getByRole('button', { name: 'Тёмная' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(manualGroup).getByRole('button', { name: 'Системная' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('18. масштаб интерфейса: 125% сохраняется и вызывает window.heDesktop.setUiZoom', () => {
    const setUiZoom = vi.fn(async (percent: number) => ({ ok: true, percent }));
    (window as unknown as { heDesktop?: unknown }).heDesktop = { isDesktop: true, setUiZoom };
    renderSheet();

    const scaleGroup = screen.getByRole('group', { name: 'Масштаб интерфейса' });
    expect(within(scaleGroup).getByRole('button', { name: '100%' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(scaleGroup).getByRole('button', { name: '125%' }));

    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.uiScale)).toBe('125');
    expect(setUiZoom).toHaveBeenCalledWith(125);
    const activeGroup = screen.getByRole('group', { name: 'Масштаб интерфейса' });
    expect(within(activeGroup).getByRole('button', { name: '125%' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(activeGroup).getByRole('button', { name: '100%' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(within(activeGroup).getByRole('button', { name: '150%' }));
    expect(localStorage.getItem(DESKTOP_PREFS_KEYS.uiScale)).toBe('150');
    expect(setUiZoom).toHaveBeenLastCalledWith(150);
  });

  it('19. язык: English сохраняет he_locale_v1 и перерисовывает лист; Русский возвращает RU', () => {
    renderSheet();
    const langGroup = screen.getByRole('group', { name: 'Язык' });
    expect(within(langGroup).getByRole('button', { name: 'Русский' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(within(langGroup).getByRole('button', { name: 'English' }));
    expect(localStorage.getItem('he_locale_v1')).toBe('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).not.toBeNull();
    expect(screen.getByRole('tab', { name: 'Appearance' })).not.toBeNull();

    const enGroup = screen.getByRole('group', { name: 'Language' });
    expect(within(enGroup).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(enGroup).getByRole('button', { name: 'Русский' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(within(enGroup).getByRole('button', { name: 'Русский' }));
    expect(localStorage.getItem('he_locale_v1')).toBe('ru');
    expect(screen.getByRole('heading', { level: 2, name: 'Настройки' })).not.toBeNull();
    expect(screen.getByRole('tab', { name: 'Внешний вид' })).not.toBeNull();
  });

  it('20. «Клавиши»: запись Alt+K для палитры сохраняется в he_desktop_keybindings_v1', () => {
    const { container } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Клавиши' }));
    expect(container.querySelector('[data-settings-section="keys"]')).not.toBeNull();
    expect(container.querySelectorAll('.d-keybinding-row').length).toBe(REBINDABLE_KEYBINDINGS.length);
    expect(container.querySelectorAll('[data-keybinding-group]').length).toBe(4);

    const keyBtn = container.querySelector('button.d-keybinding-key[data-id="palette"]') as HTMLButtonElement;
    expect(keyBtn).not.toBeNull();
    expect(keyBtn.classList.contains('d-keybinding-key')).toBe(true);
    expect(keyBtn.textContent).toBe('Ctrl+K');
    expect(keyBtn.getAttribute('aria-label')).toContain('Палитра команд');
    expect(keyBtn.getAttribute('data-recording')).toBeNull();

    fireEvent.click(keyBtn);
    expect(keyBtn.getAttribute('data-recording')).toBe('1');
    expect(keyBtn.textContent).toBe('Нажмите клавиши…');

    fireEvent.keyDown(window, { key: 'k', code: 'KeyK', altKey: true });
    expect(keyBtn.getAttribute('data-recording')).toBeNull();
    expect(keyBtn.textContent).toBe('Alt+K');
    expect(JSON.parse(localStorage.getItem(KEYBINDINGS_STORAGE_KEY) || 'null')).toEqual({
      version: 1,
      overrides: { palette: 'Alt+K' },
    });
    expect(container.querySelector('[data-keybinding-saved]')?.textContent).toBe('Сохранено');
    const resetBtn = container.querySelector('button[data-keybinding-reset="palette"]') as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    const resetHub = container.querySelector('button[data-keybinding-reset="hub-1"]') as HTMLButtonElement;
    expect(resetHub.disabled).toBe(true);
  });

  it('21. «Клавиши»: конфликт Ctrl+W для палитры — ошибка с названием команды, override не меняется', () => {
    saveKeybindings({ palette: 'Alt+K' });
    const { container } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Клавиши' }));
    const keyBtn = container.querySelector('button.d-keybinding-key[data-id="palette"]') as HTMLButtonElement;
    expect(keyBtn.textContent).toBe('Alt+K');

    fireEvent.click(keyBtn);
    fireEvent.keyDown(window, { key: 'w', code: 'KeyW', ctrlKey: true });
    expect(keyBtn.textContent).toBe('Alt+K');
    const error = container.querySelector('.d-keybinding-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toBe('Занято командой «Закрыть вкладку»');
    expect(JSON.parse(localStorage.getItem(KEYBINDINGS_STORAGE_KEY) || 'null')).toEqual({
      version: 1,
      overrides: { palette: 'Alt+K' },
    });
  });

  it('22. «Клавиши»: Esc отменяет запись; невалидная, зарезервированная и Win/Meta комбинации отклоняются', () => {
    const { container, props } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Клавиши' }));
    const keyBtn = container.querySelector('button.d-keybinding-key[data-id="hub-1"]') as HTMLButtonElement;
    expect(keyBtn.textContent).toBe('Ctrl+1');

    fireEvent.click(keyBtn);
    expect(keyBtn.getAttribute('data-recording')).toBe('1');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(keyBtn.getAttribute('data-recording')).toBeNull();
    expect(keyBtn.textContent).toBe('Ctrl+1');
    expect(props.onClose).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEYBINDINGS_STORAGE_KEY)).toBeNull();

    fireEvent.click(keyBtn);
    fireEvent.keyDown(window, { key: '?', code: '' });
    expect(keyBtn.getAttribute('data-recording')).toBeNull();
    expect(container.querySelector('.d-keybinding-error')?.textContent).toBe('Недопустимая комбинация');
    expect(keyBtn.textContent).toBe('Ctrl+1');

    fireEvent.click(keyBtn);
    fireEvent.keyDown(window, { key: 'F4', code: 'F4', altKey: true });
    expect(container.querySelector('.d-keybinding-error')?.textContent).toBe('Зарезервировано системой');
    expect(keyBtn.textContent).toBe('Ctrl+1');

    fireEvent.click(keyBtn);
    fireEvent.keyDown(window, { key: 'k', code: 'KeyK', metaKey: true });
    expect(container.querySelector('.d-keybinding-error')?.textContent).toBe('Зарезервировано системой');
    expect(keyBtn.textContent).toBe('Ctrl+1');
    expect(localStorage.getItem(KEYBINDINGS_STORAGE_KEY)).toBeNull();
  });

  it('23. «Клавиши»: сброс строки и «Сбросить все» возвращают дефолты и очищают overrides', () => {
    saveKeybindings({ palette: 'Alt+K', 'quick-add': 'Alt+Q' });
    const { container } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Клавиши' }));
    const paletteBtn = container.querySelector('button.d-keybinding-key[data-id="palette"]') as HTMLButtonElement;
    const quickBtn = container.querySelector('button.d-keybinding-key[data-id="quick-add"]') as HTMLButtonElement;
    expect(paletteBtn.textContent).toBe('Alt+K');
    expect(quickBtn.textContent).toBe('Alt+Q');

    const resetPalette = container.querySelector('button[data-keybinding-reset="palette"]') as HTMLButtonElement;
    expect(resetPalette.disabled).toBe(false);
    expect((container.querySelector('button[data-keybinding-reset="hub-1"]') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(resetPalette);
    expect(paletteBtn.textContent).toBe('Ctrl+K');
    expect(quickBtn.textContent).toBe('Alt+Q');
    expect(JSON.parse(localStorage.getItem(KEYBINDINGS_STORAGE_KEY) || 'null')).toEqual({
      version: 1,
      overrides: { 'quick-add': 'Alt+Q' },
    });

    const resetAll = container.querySelector('button[data-keybinding-reset-all]') as HTMLButtonElement;
    expect(resetAll.disabled).toBe(false);
    fireEvent.click(resetAll);
    expect(quickBtn.textContent).toBe('Ctrl+Shift+N');
    expect(JSON.parse(localStorage.getItem(KEYBINDINGS_STORAGE_KEY) || 'null')).toEqual({
      version: 1,
      overrides: {},
    });
    expect((container.querySelector('button[data-keybinding-reset-all]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('24. «Windows»: глобальный хоткей включается; при отказе ОС — «Сочетание занято» и перечитывание', async () => {
    const base = { closeToTray: true, startAtLogin: false, quickCaptureHotkey: false, betaChannel: false };
    bridge.desktopGetSettings.mockResolvedValue(base);
    bridge.desktopSetSettings.mockImplementation(async (patch: Record<string, unknown>) => ({
      ...base,
      ...patch,
    }));
    const first = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Windows' }));
    const quickGroup = await screen.findByRole('group', { name: 'Быстрый ввод' });
    await waitFor(() => expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(1));
    expect(within(quickGroup).getByRole('button', { name: 'Выкл' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(quickGroup).getByRole('button', { name: 'Вкл' }));
    await waitFor(() => expect(bridge.desktopSetSettings).toHaveBeenCalledWith({ quickCaptureHotkey: true }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('group', { name: 'Быстрый ввод' }))
          .getByRole('button', { name: 'Вкл' })
          .getAttribute('aria-pressed'),
      ).toBe('true'),
    );
    expect(first.props.onClose).not.toHaveBeenCalled();
    first.unmount();

    bridge.desktopGetSettings.mockReset();
    bridge.desktopSetSettings.mockReset();
    bridge.desktopGetSettings.mockResolvedValue(base);
    bridge.desktopSetSettings.mockResolvedValue({ ...base, quickCaptureHotkey: false });
    renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Windows' }));
    await screen.findByRole('group', { name: 'Быстрый ввод' });
    await waitFor(() => expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(1));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Быстрый ввод' })).getByRole('button', {
        name: 'Вкл',
      }),
    );
    await waitFor(() => expect(screen.getByText('Сочетание занято')).not.toBeNull());
    expect(bridge.desktopSetSettings).toHaveBeenCalledWith({ quickCaptureHotkey: true });
    await waitFor(() => expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(2));
    const failedGroup = screen.getByRole('group', { name: 'Быстрый ввод' });
    expect(within(failedGroup).getByRole('button', { name: 'Выкл' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(failedGroup).getByRole('button', { name: 'Вкл' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('25. «Обновления»: бета-канал читается из настроек и сохраняется через desktopSetSettings', async () => {
    const base = { closeToTray: true, startAtLogin: false, quickCaptureHotkey: false, betaChannel: false };
    bridge.desktopGetSettings.mockResolvedValue(base);
    bridge.desktopSetSettings.mockImplementation(async (patch: Record<string, unknown>) => ({
      ...base,
      ...patch,
    }));
    renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Обновления' }));
    const group = await screen.findByRole('group', { name: 'Бета-канал' });
    await waitFor(() => expect(bridge.desktopGetSettings).toHaveBeenCalledTimes(1));
    expect(within(group).getByRole('button', { name: 'Выкл' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'Вкл' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(within(group).getByRole('button', { name: 'Вкл' }));
    await waitFor(() => expect(bridge.desktopSetSettings).toHaveBeenCalledWith({ betaChannel: true }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('group', { name: 'Бета-канал' }))
          .getByRole('button', { name: 'Вкл' })
          .getAttribute('aria-pressed'),
      ).toBe('true'),
    );

    fireEvent.click(within(screen.getByRole('group', { name: 'Бета-канал' })).getByRole('button', { name: 'Выкл' }));
    await waitFor(() => expect(bridge.desktopSetSettings).toHaveBeenLastCalledWith({ betaChannel: false }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('group', { name: 'Бета-канал' }))
          .getByRole('button', { name: 'Выкл' })
          .getAttribute('aria-pressed'),
      ).toBe('true'),
    );
  });

  it('26. «Что нового» в «Обновлениях» и «О приложении» шлёт he:desktop-whats-new и не закрывает лист', () => {
    const seen: Event[] = [];
    const listener = (event: Event) => seen.push(event);
    window.addEventListener('he:desktop-whats-new', listener);
    try {
      const { props } = renderSheet();
      fireEvent.click(screen.getByRole('tab', { name: 'Обновления' }));
      fireEvent.click(screen.getByRole('button', { name: 'Что нового' }));
      expect(seen).toHaveLength(1);
      expect(seen[0]).toBeInstanceOf(CustomEvent);
      expect((seen[0] as CustomEvent).type).toBe('he:desktop-whats-new');

      fireEvent.click(screen.getByRole('tab', { name: 'О приложении' }));
      fireEvent.click(screen.getByRole('button', { name: 'Что нового' }));
      expect(seen).toHaveLength(2);
      expect(props.onClose).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('he:desktop-whats-new', listener);
    }
  });

  it('27. «Диагностика»: панель, сброс онбординга, событие he:desktop-onboarding и закрытие листа', () => {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({ version: 1, doneAt: 12345 }));
    const seen: Event[] = [];
    const listener = (event: Event) => seen.push(event);
    window.addEventListener('he:desktop-onboarding', listener);
    try {
      const { container, props } = renderSheet();
      fireEvent.click(screen.getByRole('tab', { name: 'Диагностика' }));
      expect(container.querySelector('[data-settings-section="diagnostics"]')).not.toBeNull();
      expect(screen.getByTestId('mock-diagnostics-panel')).not.toBeNull();

      const replay = screen.getByRole('button', { name: 'Пройти обучение заново' });
      expect(replay.classList.contains('d-btn')).toBe(true);
      fireEvent.click(replay);
      expect(seen).toHaveLength(1);
      expect(seen[0].type).toBe('he:desktop-onboarding');
      expect(props.onClose).toHaveBeenCalledTimes(1);
      expect(JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) || 'null')).toEqual({
        version: 1,
        doneAt: null,
      });
    } finally {
      window.removeEventListener('he:desktop-onboarding', listener);
    }
  });

  it('28. «Данные»: панель хранилища встроена после разделителя, прежние маршруты сохранены', () => {
    const { container, props } = renderSheet();
    fireEvent.click(screen.getByRole('tab', { name: 'Данные' }));
    const section = container.querySelector('[data-settings-section="data"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(within(section).getByTestId('mock-storage-panel')).not.toBeNull();
    expect(section.querySelector('[role="separator"]')).not.toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: 'Экспорт и резервная копия' }));
    expect(props.onOpenRoute).toHaveBeenCalledWith(
      { tab: 'profile', subTab: 'settings-export' },
      'Экспорт и резервная копия',
    );
  });

  it("29. EN-локаль: новые разделы и строки (Keys, Diagnostics, Beta, What's new, hotkey, onboarding)", async () => {
    setLocale('en');
    const { container } = renderSheet();
    const tabs = within(screen.getByRole('tablist', { name: 'Settings sections' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      'Appearance',
      'Windows',
      'Shortcuts',
      'Updates',
      'Sign-in security',
      'Data',
      'Diagnostics',
      'About',
    ]);

    fireEvent.click(screen.getByRole('tab', { name: 'Shortcuts' }));
    expect(screen.getByRole('button', { name: 'Change shortcut: Command palette' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Reset all' })).not.toBeNull();
    expect(container.querySelector('[data-settings-section="keys"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Windows' }));
    const quickGroup = await screen.findByRole('group', { name: 'Quick capture' });
    expect(within(quickGroup).getByRole('button', { name: 'Off' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('tab', { name: 'Updates' }));
    expect(await screen.findByRole('group', { name: 'Beta channel' })).not.toBeNull();
    expect(screen.getByRole('button', { name: "What's new" })).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Diagnostics' }));
    expect(screen.getByTestId('mock-diagnostics-panel')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Replay onboarding' })).not.toBeNull();
  });
});
