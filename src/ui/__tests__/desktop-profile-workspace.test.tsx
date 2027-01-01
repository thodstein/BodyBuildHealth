/**
 * desktop-profile-workspace.test.tsx — двухколоночный desktop-адаптер экрана
 * «Профиль» (W5-46): rail разделов + lazy-вкладки, deep-link `subTab` (как в
 * ProfileScreen_v2), быстрые переходы, «Классический вид» с legacy-children,
 * клавиатура tablist, EN-хром без кириллицы и ProfileErrorBoundary с retry.
 *
 * Тяжёлые вкладки профиля замоканы лёгкими компонентами: тест проверяет
 * адаптер (маршрутизацию, пропсы initialView/initialSection/onNavigate,
 * состояния), а не 100КБ разметки самих вкладок.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';

const mocks = vi.hoisted(() => ({ failUser: false }));

vi.mock('../screens/ProfileScreen_v2/ProfileUserTab', () => ({
  ProfileUserTab: () => {
    if (mocks.failUser) throw new Error('user tab failed');
    return React.createElement('div', { 'data-testid': 'mock-user' }, 'USER TAB');
  },
}));

vi.mock('../screens/ProfileScreen_v2/ProfileDiariesTab', () => ({
  ProfileDiariesTab: (props: { initialView?: string; onNavigate?: (screen: string) => void }) =>
    React.createElement(
      'div',
      {
        'data-testid': 'mock-diaries',
        'data-initial-view': props.initialView ?? '',
        'data-has-navigate': props.onNavigate ? '1' : '0',
      },
      React.createElement(
        'button',
        {
          type: 'button',
          'data-testid': 'mock-diaries-navigate',
          onClick: () => props.onNavigate?.('journal'),
        },
        'DIARIES TAB',
      ),
    ),
}));

vi.mock('../screens/ProfileScreen_v2/ProfileReportsTab', () => ({
  ProfileReportsTab: (props: { initialView?: string; onNavigate?: (screen: string) => void }) =>
    React.createElement(
      'div',
      {
        'data-testid': 'mock-reports',
        'data-initial-view': props.initialView ?? '',
        'data-has-navigate': props.onNavigate ? '1' : '0',
      },
      'REPORTS TAB',
    ),
}));

vi.mock('../screens/ProfileScreen_v2/ProfileSettingsTab', () => ({
  ProfileSettingsTab: (props: { initialSection?: string; onNavigate?: (screen: string) => void }) =>
    React.createElement(
      'div',
      {
        'data-testid': 'mock-settings',
        'data-initial-section': props.initialSection ?? '',
        'data-has-navigate': props.onNavigate ? '1' : '0',
      },
      'SETTINGS TAB',
    ),
}));

import DefaultProfileWorkspace, { DesktopProfileWorkspace } from '../desktop/screens/DesktopProfileWorkspace';

type WorkspaceProps = React.ComponentProps<typeof DesktopProfileWorkspace>;

const CYRILLIC = /[А-Яа-яЁё]/;
const legacyChild = <div data-testid="legacy-profile">LEGACY PROFILE</div>;

function makeTree(props: Partial<WorkspaceProps> = {}) {
  const { children, ...rest } = props;
  return <DesktopProfileWorkspace {...rest}>{children ?? legacyChild}</DesktopProfileWorkspace>;
}

const renderWorkspace = (props: Partial<WorkspaceProps> = {}) => render(makeTree(props));

beforeEach(() => {
  setLocale('ru');
  mocks.failUser = false;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  mocks.failUser = false;
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('DesktopProfileWorkspace — shell и rail (W5-46)', () => {
  it('1. по умолчанию: rail из 4 разделов + lazy-вкладка «Пользователь», legacy не в DOM', async () => {
    const onBackHub = vi.fn();
    const { container } = renderWorkspace({
      onBackHub,
      actions: <button type="button">Экспорт</button>,
    });

    expect(DefaultProfileWorkspace).toBe(DesktopProfileWorkspace);
    const shell = container.querySelector('section.d-screen-shell[data-desktop-shell="profile"]');
    expect(shell).not.toBeNull();
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Профиль');
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Экспорт');
    fireEvent.click(screen.getByRole('button', { name: /К обзору/ }));
    expect(onBackHub).toHaveBeenCalledTimes(1);

    const profile = container.querySelector('.d-profile');
    expect(profile).not.toBeNull();
    expect(profile?.querySelector('.d-profile-rail')).not.toBeNull();
    expect(profile?.querySelector('.d-profile-content')).not.toBeNull();

    const tablist = screen.getByRole('tablist', { name: 'Разделы профиля' });
    expect(tablist.getAttribute('aria-orientation')).toBe('vertical');
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('data-profile-section'))).toEqual([
      'user',
      'diaries',
      'reports',
      'settings',
    ]);
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Пользователь', 'Дневники', 'Отчёты', 'Настройки']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
    for (const tab of tabs.slice(1)) {
      expect(tab.getAttribute('aria-selected')).toBe('false');
      expect(tab.getAttribute('tabindex')).toBe('-1');
    }

    // lazy-вкладка «Пользователь» (мок) появляется после Suspense.
    await screen.findByTestId('mock-user');
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('data-profile-panel')).toBe('user');
    expect(panel.id).toBe(tabs[0].getAttribute('aria-controls'));
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    expect(container.querySelector('.d-profile-loading')).toBeNull();

    // legacy-экран из children в DOM не попадает, пока не включён «Классический вид».
    expect(screen.queryByTestId('legacy-profile')).toBeNull();
    expect(container.textContent).not.toContain('LEGACY PROFILE');
  });

  it('2. без onOpenRoute быстрые переходы отключены, а onNavigate вкладкам не передаётся', async () => {
    renderWorkspace();

    for (const label of ['Календарь', 'Заметки', 'Журнал', 'AI-коуч']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled();
    }

    await screen.findByTestId('mock-user');
    fireEvent.click(screen.getByRole('tab', { name: 'Дневники' }));
    expect((await screen.findByTestId('mock-diaries')).getAttribute('data-has-navigate')).toBe('0');
    fireEvent.click(screen.getByRole('tab', { name: 'Отчёты' }));
    expect((await screen.findByTestId('mock-reports')).getAttribute('data-has-navigate')).toBe('0');
    fireEvent.click(screen.getByRole('tab', { name: 'Настройки' }));
    expect((await screen.findByTestId('mock-settings')).getAttribute('data-has-navigate')).toBe('0');
  });
});

describe('DesktopProfileWorkspace — переключение разделов', () => {
  it('3. клики по rail переключают контент, aria-selected и aria-labelledby', async () => {
    renderWorkspace({ onOpenRoute: vi.fn() });
    await screen.findByTestId('mock-user');

    fireEvent.click(screen.getByRole('tab', { name: 'Дневники' }));
    const diaries = await screen.findByTestId('mock-diaries');
    expect(diaries.getAttribute('data-initial-view')).toBe('diary');
    const diariesTab = screen.getByRole('tab', { name: 'Дневники' });
    expect(diariesTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Пользователь' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.queryByTestId('mock-user')).toBeNull();
    const diariesPanel = screen.getByRole('tabpanel');
    expect(diariesPanel.getAttribute('data-profile-panel')).toBe('diaries');
    expect(diariesPanel.getAttribute('aria-labelledby')).toBe(diariesTab.id);
    expect(diariesPanel.id).toBe(diariesTab.getAttribute('aria-controls'));

    fireEvent.click(screen.getByRole('tab', { name: 'Отчёты' }));
    const reports = await screen.findByTestId('mock-reports');
    expect(reports.getAttribute('data-initial-view')).toBe('');
    expect(screen.getByRole('tab', { name: 'Отчёты' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Дневники' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.queryByTestId('mock-diaries')).toBeNull();
    expect(screen.getByRole('tabpanel').getAttribute('data-profile-panel')).toBe('reports');

    fireEvent.click(screen.getByRole('tab', { name: 'Настройки' }));
    const settings = await screen.findByTestId('mock-settings');
    expect(settings.getAttribute('data-initial-section')).toBe('');
    expect(screen.getByRole('tab', { name: 'Настройки' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('mock-reports')).toBeNull();
    expect(screen.getByRole('tabpanel').getAttribute('data-profile-panel')).toBe('settings');

    fireEvent.click(screen.getByRole('tab', { name: 'Пользователь' }));
    await screen.findByTestId('mock-user');
    expect(screen.getByRole('tab', { name: 'Пользователь' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('mock-settings')).toBeNull();
  });

  it('4. onNavigate вкладок при наличии onOpenRoute ведёт в WorkspaceRoute', async () => {
    const onOpenRoute = vi.fn();
    renderWorkspace({ onOpenRoute });
    await screen.findByTestId('mock-user');

    fireEvent.click(screen.getByRole('tab', { name: 'Дневники' }));
    const diaries = await screen.findByTestId('mock-diaries');
    expect(diaries.getAttribute('data-has-navigate')).toBe('1');
    fireEvent.click(screen.getByTestId('mock-diaries-navigate'));
    expect(onOpenRoute).toHaveBeenCalledWith({ tab: 'journal', subTab: null });
  });
});

describe('DesktopProfileWorkspace — deep-link subTab', () => {
  it('5. subTab="sleep" открывает «Дневники» и передаёт initialView="sleep"', async () => {
    renderWorkspace({ subTab: 'sleep' });
    const diaries = await screen.findByTestId('mock-diaries');
    expect(diaries.getAttribute('data-initial-view')).toBe('sleep');
    expect(screen.getByRole('tab', { name: 'Дневники' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').getAttribute('data-profile-panel')).toBe('diaries');
    expect(screen.queryByTestId('mock-user')).toBeNull();
  });

  it('6. subTab="settings-notifications" открывает «Настройки» + initialSection="notifications"', async () => {
    renderWorkspace({ subTab: 'settings-notifications' });
    const settings = await screen.findByTestId('mock-settings');
    expect(settings.getAttribute('data-initial-section')).toBe('notifications');
    expect(screen.getByRole('tab', { name: 'Настройки' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').getAttribute('data-profile-panel')).toBe('settings');
    expect(screen.queryByTestId('mock-user')).toBeNull();
  });

  it.each([
    ['user', 'mock-user', '', ''],
    [undefined, 'mock-user', '', ''],
    ['unknown-section', 'mock-user', '', ''],
    ['diaries', 'mock-diaries', 'data-initial-view', 'diary'],
    ['bp', 'mock-diaries', 'data-initial-view', 'bp'],
    ['weight', 'mock-diaries', 'data-initial-view', 'weight'],
    ['measurements', 'mock-diaries', 'data-initial-view', 'measurements'],
    ['injection', 'mock-diaries', 'data-initial-view', 'injection'],
    ['cardio', 'mock-diaries', 'data-initial-view', 'cardio'],
    ['health', 'mock-diaries', 'data-initial-view', 'health'],
    ['reports', 'mock-reports', 'data-initial-view', ''],
    ['custom-report', 'mock-reports', 'data-initial-view', 'comprehensive'],
    ['archive', 'mock-reports', 'data-initial-view', 'archive'],
    ['settings', 'mock-settings', 'data-initial-section', ''],
    ['notifications', 'mock-settings', 'data-initial-section', 'notifications'],
    ['settings-system', 'mock-settings', 'data-initial-section', 'system'],
    ['settings-export', 'mock-settings', 'data-initial-section', 'export'],
    ['settings-reset', 'mock-settings', 'data-initial-section', 'reset'],
    // D-25: на desktop секции «Телефон · APK» нет — deep-link ведёт в «Windows · система».
    ['settings-apk', 'mock-settings', 'data-initial-section', 'windows'],
    ['settings-sync', 'mock-settings', 'data-initial-section', 'sync'],
  ])('7. subTab=%s → %s %s=%s', async (subTab, testId, attr, expected) => {
    const { container } = renderWorkspace({ subTab });
    const tab = await screen.findByTestId(testId);
    if (attr) expect(tab.getAttribute(attr)).toBe(expected);
    const activeTab = screen.getAllByRole('tab').find((item) => item.getAttribute('aria-selected') === 'true');
    expect(activeTab).toBeDefined();
    expect(screen.getByRole('tabpanel').getAttribute('data-profile-panel')).toBe(
      activeTab?.getAttribute('data-profile-section'),
    );
    expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(1);
  });

  it('8. смена subTab снаружи переключает раздел; повтор того же значения не сбрасывает локальный выбор', async () => {
    const { rerender } = render(makeTree({ subTab: 'user' }));
    await screen.findByTestId('mock-user');

    // Локальный выбор по rail.
    fireEvent.click(screen.getByRole('tab', { name: 'Отчёты' }));
    await screen.findByTestId('mock-reports');

    // Ререндер с тем же subTab — локальный выбор сохраняется.
    rerender(makeTree({ subTab: 'user' }));
    expect(screen.queryByTestId('mock-reports')).not.toBeNull();
    expect(screen.getByRole('tab', { name: 'Отчёты' }).getAttribute('aria-selected')).toBe('true');

    // Новый subTab — раздел переключается и получает initialView.
    rerender(makeTree({ subTab: 'weight' }));
    const diaries = await screen.findByTestId('mock-diaries');
    expect(diaries.getAttribute('data-initial-view')).toBe('weight');
    expect(screen.getByRole('tab', { name: 'Дневники' }).getAttribute('aria-selected')).toBe('true');

    // Локальный выбор снова не перетирается тем же subTab.
    fireEvent.click(screen.getByRole('tab', { name: 'Настройки' }));
    await screen.findByTestId('mock-settings');
    rerender(makeTree({ subTab: 'weight' }));
    expect(screen.queryByTestId('mock-settings')).not.toBeNull();

    // Другой deep-link в тот же раздел применяется заново (новый initialSection).
    rerender(makeTree({ subTab: 'settings-notifications' }));
    const settings = await screen.findByTestId('mock-settings');
    expect(settings.getAttribute('data-initial-section')).toBe('notifications');
    expect(screen.getByRole('tab', { name: 'Настройки' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('DesktopProfileWorkspace — быстрые переходы и классический вид', () => {
  it('9. быстрые переходы вызывают onOpenRoute с нужным tab', async () => {
    const onOpenRoute = vi.fn();
    renderWorkspace({ onOpenRoute });
    await screen.findByTestId('mock-user');

    const group = screen.getByRole('group', { name: 'Быстрые переходы' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((btn) => btn.textContent),
    ).toEqual(['Календарь', 'Заметки', 'Журнал', 'AI-коуч']);

    const quick: Array<[string, string]> = [
      ['calendar', 'Календарь'],
      ['notes', 'Заметки'],
      ['journal', 'Журнал'],
      ['coach', 'AI-коуч'],
    ];
    for (const [tab, label] of quick) {
      const button = screen.getByRole('button', { name: label });
      expect(button.getAttribute('data-profile-quick')).toBe(tab);
      expect(button).toBeEnabled();
      fireEvent.click(button);
      expect(onOpenRoute).toHaveBeenLastCalledWith({ tab, subTab: null });
    }
    expect(onOpenRoute).toHaveBeenCalledTimes(4);
  });

  it('10. «Классический вид» рендерит children, скрывает вкладки и возвращается по клику/табу', async () => {
    const { container } = renderWorkspace({ onOpenRoute: vi.fn() });
    await screen.findByTestId('mock-user');

    const toggle = container.querySelector('[data-desktop-classic-toggle]') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(toggle?.textContent).toContain('Классический вид');

    fireEvent.click(toggle as HTMLButtonElement);
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('legacy-profile')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-user')).toBeNull();
    expect(screen.queryByRole('tabpanel')).toBeNull();
    // В классическом виде aria-controls не ссылается на отсутствующую панель.
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.hasAttribute('aria-controls')).toBe(false);
    }

    // Возврат в рабочий вид.
    fireEvent.click(toggle as HTMLButtonElement);
    await screen.findByTestId('mock-user');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('legacy-profile')).toBeNull();
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();

    // Из классического вида клик по разделу rail открывает раздел.
    fireEvent.click(toggle as HTMLButtonElement);
    expect(screen.getByTestId('legacy-profile')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Отчёты' }));
    const reports = await screen.findByTestId('mock-reports');
    expect(reports).toBeInTheDocument();
    expect(screen.queryByTestId('legacy-profile')).toBeNull();
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('tab', { name: 'Отчёты' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('DesktopProfileWorkspace — клавиатура и доступность', () => {
  it('11. ArrowUp/ArrowDown/Home/End перемещают фокус и выбор (roving tabIndex)', async () => {
    renderWorkspace();
    await screen.findByTestId('mock-user');

    const userTab = screen.getByRole('tab', { name: 'Пользователь' });
    userTab.focus();
    expect(document.activeElement).toBe(userTab);

    fireEvent.keyDown(userTab, { key: 'ArrowDown' });
    const diariesTab = screen.getByRole('tab', { name: 'Дневники' });
    expect(diariesTab.getAttribute('aria-selected')).toBe('true');
    expect(diariesTab.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(diariesTab);
    expect(userTab.getAttribute('tabindex')).toBe('-1');
    expect(userTab.getAttribute('aria-selected')).toBe('false');

    fireEvent.keyDown(diariesTab, { key: 'ArrowDown' });
    const reportsTab = screen.getByRole('tab', { name: 'Отчёты' });
    expect(reportsTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(reportsTab);

    fireEvent.keyDown(reportsTab, { key: 'End' });
    const settingsTab = screen.getByRole('tab', { name: 'Настройки' });
    expect(settingsTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(settingsTab);

    fireEvent.keyDown(settingsTab, { key: 'Home' });
    expect(userTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(userTab);

    // Циклический переход вверх с первого раздела.
    fireEvent.keyDown(userTab, { key: 'ArrowUp' });
    expect(settingsTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(settingsTab);

    // Посторонние клавиши не меняют выбор.
    fireEvent.keyDown(settingsTab, { key: 'Escape' });
    expect(settingsTab.getAttribute('aria-selected')).toBe('true');
    await screen.findByTestId('mock-settings');
  });

  it('12. EN-хром без кириллицы + реактивное переключение локали', async () => {
    setLocale('en');
    const { container } = renderWorkspace({ onBackHub: () => {} });
    await screen.findByTestId('mock-user');

    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Profile');
    expect(screen.getByRole('button', { name: /Back to overview/ })).toBeInTheDocument();
    const tablist = screen.getByRole('tablist', { name: 'Profile sections' });
    expect(
      within(tablist)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['User', 'Diaries', 'Reports', 'Settings']);
    expect(screen.getByRole('tab', { name: 'User' }).getAttribute('aria-selected')).toBe('true');
    const quick = screen.getByRole('group', { name: 'Quick links' });
    expect(
      within(quick)
        .getAllByRole('button')
        .map((btn) => btn.textContent),
    ).toEqual(['Calendar', 'Notes', 'Journal', 'AI Coach']);
    expect(container.querySelector('[data-desktop-classic-toggle]')?.textContent).toContain('Classic view');
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
    for (const el of Array.from(container.querySelectorAll('[aria-label]'))) {
      const label = el.getAttribute('aria-label') ?? '';
      expect(CYRILLIC.test(label), label).toBe(false);
    }

    // Обратное переключение на RU — подписи реактивны.
    act(() => {
      setLocale('ru');
    });
    expect(screen.getByRole('tablist', { name: 'Разделы профиля' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Пользователь' })).toBeInTheDocument();
    expect(container.querySelector('[data-desktop-classic-toggle]')?.textContent).toContain('Классический вид');
  });
});

describe('DesktopProfileWorkspace — ошибка вкладки', () => {
  it('13. ProfileErrorBoundary ловит падение вкладки и «Попробовать снова» пересоздаёт lazy-вкладку', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.failUser = true;
    const { container } = renderWorkspace();

    await waitFor(() => {
      expect(container.querySelector('[data-profile-error-boundary="1"]')).not.toBeNull();
    });
    expect(screen.getByRole('alert').textContent).toContain('Не удалось открыть вкладку «Пользователь»');

    mocks.failUser = false;
    const retry = container.querySelector('.pf-error-retry') as HTMLButtonElement | null;
    expect(retry).not.toBeNull();
    fireEvent.click(retry as HTMLButtonElement);

    await screen.findByTestId('mock-user');
    expect(container.querySelector('[data-profile-error-boundary="1"]')).toBeNull();
    consoleError.mockRestore();
  });
});
