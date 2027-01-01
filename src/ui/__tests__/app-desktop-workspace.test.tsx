/**
 * app-desktop-workspace.test.tsx — интеграция App с рабочим пространством
 * Windows-версии (Precision Glass Workspace §11.4, W4-02/03/04/05):
 * вкладки из сайдбара, hub-лендинг → подраздел внутри вкладки, история
 * активной вкладки, Ctrl+T/W/Shift+T, сплит Ctrl+\\, Ctrl+Tab switcher,
 * персистентность между монтированиями, лист настроек Ctrl+, , фокус-режим
 * и неизменность web/APK-ветки.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  platform: { desktop: true, native: false },
  consumeDeepLink: vi.fn(async () => null),
  onDeepLink: vi.fn(() => () => {}),
}));

vi.mock('../../core/app-platform', () => ({
  getAppPlatform: () => (h.platform.desktop ? 'desktop' : 'web'),
  detectAppPlatform: () => (h.platform.desktop ? 'desktop' : 'web'),
  isDesktopApp: () => h.platform.desktop,
  isNativeApp: () => h.platform.native,
  isTelegramApp: () => false,
  isWebApp: () => !h.platform.desktop && !h.platform.native,
  hasDesktopApi: () => h.platform.desktop,
  resetAppPlatformCache: () => {},
}));

vi.mock('../../core/desktop-bridge', () => ({
  desktopConsumeDeepLink: () => h.consumeDeepLink(),
  desktopOnDeepLink: (cb: (launch: unknown) => void) => h.onDeepLink(cb as (launch: any) => void),
  desktopGetIdleSeconds: async () => null,
  desktopOnLockNow: () => () => {},
  desktopOnSystemLock: () => () => {},
  desktopOnWindowVisibility: () => () => {},
  desktopSetTitleBarTheme: async () => true,
  desktopInfoSync: () => ({ version: '3.0.58', platform: 'win32', arch: 'x64', electron: '33', chrome: '130' }),
  desktopCheckUpdate: async () => null,
  desktopGetUpdateState: async () => null,
  desktopGetSettings: async () => null,
  desktopSetSettings: async () => null,
  desktopSetWakeLock: async () => true,
  desktopGetReminderTaskStatus: async () => null,
  desktopSyncReminderTasks: async () => null,
  desktopHasApi: () => false,
  hasDesktopApi: () => true,
}));

vi.mock('../../core/desktop-lock', () => ({
  isDesktopLockEnabled: () => false,
  loadDesktopLock: () => ({ enabled: false, pinHash: '', hello: false, autoLockMinutes: 0 }),
  isDesktopAutoLockDue: () => false,
}));

vi.mock('../../core/native-bridge', () => ({
  setupNativeBackButton: async () => () => {},
  runBackInterceptors: () => false,
  haptics: async () => {},
  isBiometricAvailable: async () => false,
  authenticateWithBiometrics: async () => false,
}));

vi.mock('../../core/data/registry', () => ({
  registry: { init: async () => {} },
}));

vi.mock('../../core/space-return', () => ({
  rememberScreen: () => {},
  restoreScreen: () => null,
}));

vi.mock('../../core/toast', () => ({
  toastStore: { warning: () => {}, error: () => {}, success: () => {}, info: () => {} },
}));

vi.mock('../../core/notifications', () => ({
  initDueNotificationsSync: () => undefined,
}));

vi.mock('../../data/interactions-labels', () => ({
  setLocale: () => {},
  getLocale: () => 'ru',
  useLocale: () => 'ru',
  pick: (_locale: string, ru: unknown) => ru,
}));

const hubMock = (exportName: string, tab: string) => {
  const Component = ({ onOpen }: { onOpen: (route: any) => void }) =>
    React.createElement(
      'div',
      { 'data-testid': `hub-${tab}` },
      React.createElement(
        'button',
        {
          type: 'button',
          'data-testid': `hub-${tab}-open`,
          onClick: () => onOpen({ tab, subTab: 'diary', title: 'Дневник' }),
        },
        'Открыть дневник',
      ),
    );
  return { [`DesktopHub${exportName}`]: Component };
};

vi.mock('../desktop/screens/DesktopHubTraining', () => hubMock('Training', 'training'));
vi.mock('../desktop/screens/DesktopHubNutrition', () => hubMock('Nutrition', 'nutrition'));
vi.mock('../desktop/screens/DesktopHubLabs', () => hubMock('Labs', 'labs'));
vi.mock('../desktop/screens/DesktopHubRisks', () => hubMock('Risks', 'risks'));
vi.mock('../desktop/screens/DesktopHubPharma', () => hubMock('Pharma', 'pharma'));
vi.mock('../desktop/screens/DesktopHubSupport', () => hubMock('Support', 'support'));

vi.mock('../desktop/DesktopWindowsCard', () => ({
  DesktopWindowsCard: () => React.createElement('div', { 'data-testid': 'win-card' }),
}));
vi.mock('../desktop/DesktopUpdateCard', () => ({ DesktopUpdateCard: () => React.createElement('div', null) }));
vi.mock('../desktop/DesktopSecurityCard', () => ({ DesktopSecurityCard: () => React.createElement('div', null) }));

vi.mock('../screens/DashboardScreen', () => ({
  DashboardScreen: () => React.createElement('div', { 'data-testid': 'screen-dashboard' }),
}));
vi.mock('../components/InfoErrorBoundary', () => ({ InfoErrorBoundary: ({ children }: any) => children }));
vi.mock('../ToastContainer', () => ({ ToastContainer: () => null }));
vi.mock('../KvUpdateBanner', () => ({ KvUpdateBanner: () => null }));
vi.mock('../KvErrorBanner', () => ({ KvErrorBanner: () => null }));
vi.mock('../DataSpaceBanner', () => ({ DataSpaceBanner: () => null }));
vi.mock('../CoachCornerButton', () => ({ CoachCornerButton: () => null }));
vi.mock('../KvSyncButton', () => ({ KvSyncButton: () => null }));
vi.mock('../HeroImg', () => ({ HeroImg: () => null }));
vi.mock('../native/useSwipeTabs', () => ({ useSwipeTabs: () => {} }));
vi.mock('../native/NativeFab', () => ({ NativeFab: () => null }));
vi.mock('../native/NativeOfflinePill', () => ({ NativeOfflinePill: () => null }));
vi.mock('../native/WebOfflinePill', () => ({ WebOfflinePill: () => null }));
vi.mock('../native/nav-badges', () => ({ getNavBadges: () => ({}) }));
vi.mock('../native/widget-sync', () => ({ syncAllWidgets: async () => {}, watchNutritionForWidgets: () => () => {} }));

vi.mock('../screens/TrainingScreen', () => ({
  TrainingScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-training', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/NutritionScreen', () => ({
  NutritionScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-nutrition', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/SupportScreen', () => ({ SupportScreen: () => null }));
vi.mock('../screens/LabsScreen', () => ({
  LabsScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-labs', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/RiskScreen', () => ({ RiskScreen: () => null }));
vi.mock('../screens/PharmaScreen', () => ({ PharmaScreen: () => null }));
vi.mock('../screens/ProfileScreen_v2/ProfileScreen_v2', () => ({ ProfileScreen_v2: () => null }));
vi.mock('../screens/NotesScreen', () => ({ NotesScreen: () => null }));
vi.mock('../screens/CalendarScreen', () => ({ CalendarScreen: () => null }));
vi.mock('../screens/JournalScreen', () => ({ JournalScreen: () => null }));
vi.mock('../screens/CoachScreen', () => ({ CoachScreen: () => null }));
vi.mock('../screens/ArticlesScreen', () => ({ ArticlesScreen: () => null }));
vi.mock('../screens/MarketplaceScreen', () => ({ MarketplaceScreen: () => null }));

import App from '../../App';
import { createInitialWorkspace, WORKSPACE_STORAGE_KEY } from '../../core/desktop-workspace';
import { getActiveTab, resetDesktopWorkspace, workspaceActions } from '../../core/desktop-workspace-store';

const originalScrollTo = window.scrollTo;

function workspace() {
  return JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY) || '{}');
}

function tabCount(): number {
  return document.querySelectorAll('.d-tab-rail .d-tab').length;
}

async function bootApp() {
  const view = render(<App />);
  await waitFor(() => expect(document.querySelector('.d-workspace')).not.toBeNull(), { timeout: 8000 });
  await waitFor(() => expect(document.querySelector('.d-tab-rail')).not.toBeNull(), { timeout: 8000 });
  return view;
}

beforeEach(() => {
  h.platform.desktop = true;
  h.platform.native = false;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  resetDesktopWorkspace(createInitialWorkspace(1000), { persist: false });
});

afterEach(() => {
  cleanup();
  window.scrollTo = originalScrollTo;
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.documentElement.removeAttribute('data-focus-mode');
});

describe('App + Precision Glass Workspace (desktop)', () => {
  it('1. старт: рабочее пространство, лента с «Главной», title bar, ambient и сайдбар', async () => {
    await bootApp();
    expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1');
    expect(tabCount()).toBe(1);
    expect(document.querySelector('.d-tab .d-tab-title')?.textContent).toBe('Главная');
    expect(document.querySelector('.d-tab .d-tab-close')).toBeNull();
    expect(document.querySelector('.d-titlebar')).not.toBeNull();
    expect(document.querySelector('.d-ambient')).not.toBeNull();
    const ambientArt = document.querySelector('.d-ambient svg.d-ambient-art');
    expect(ambientArt).not.toBeNull();
    expect(ambientArt?.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('home');
    await waitFor(() =>
      expect(Array.from(document.querySelectorAll('.d-nav-group-title')).map((e) => e.textContent)).toEqual([
        'Обзор',
        'Тренировки',
        'Здоровье',
        'Личное',
      ]),
    );
  });

  it('2. сайдбар открывает hub-лендинг в новой вкладке; карточка хаба навигирует внутри вкладки', async () => {
    await bootApp();
    const trainingNav = document.querySelector('.nav-btn[data-tab="training"]') as HTMLElement;
    fireEvent.click(trainingNav);
    await waitFor(() => expect(document.querySelector('[data-testid="hub-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
    expect(tabCount()).toBe(2);
    expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('training');
    expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Тренинг');
    expect(document.querySelector('.nav-btn[data-tab="training"]')?.getAttribute('aria-current')).toBe('page');

    const backBtn = () => document.querySelectorAll('.d-titlebar-left .d-titlebar-btn')[0] as HTMLButtonElement;
    const forwardBtn = () => document.querySelectorAll('.d-titlebar-left .d-titlebar-btn')[1] as HTMLButtonElement;
    expect(backBtn().disabled).toBe(true);

    fireEvent.click(document.querySelector('[data-testid="hub-training-open"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
    expect(document.querySelector('[data-testid="screen-training"]')?.getAttribute('data-subtab')).toBe('diary');
    expect(tabCount()).toBe(2);
    await waitFor(() => expect(backBtn().disabled).toBe(false));
    expect(document.querySelector('.d-titlebar-crumb-sub')?.textContent).toBe('Дневник');
    expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Дневник');

    fireEvent.click(backBtn());
    await waitFor(() => expect(document.querySelector('[data-testid="hub-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
    expect(backBtn().disabled).toBe(true);
    await waitFor(() => expect(forwardBtn().disabled).toBe(false));
    fireEvent.click(forwardBtn());
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
  });

  it('3. singleton-раздел фокусируется без дублей; повторный клик возвращает на корень', async () => {
    await bootApp();
    fireEvent.click(document.querySelector('.nav-btn[data-tab="labs"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="hub-labs"]')).not.toBeNull(), { timeout: 8000 });
    expect(tabCount()).toBe(2);
    fireEvent.click(document.querySelector('[data-testid="hub-labs-open"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-labs"]')).not.toBeNull(), {
      timeout: 8000,
    });
    expect(document.querySelector('[data-testid="screen-labs"]')?.getAttribute('data-subtab')).toBe('diary');

    // Уходим на Главную и возвращаемся в тот же раздел — вкладка та же.
    fireEvent.click(document.querySelector('.nav-btn[data-tab="home"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Главная'));
    fireEvent.click(document.querySelector('.nav-btn[data-tab="labs"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="hub-labs"]')).not.toBeNull(), { timeout: 8000 });
    expect(tabCount()).toBe(2);
    // Повторный клик по активному разделу — возврат на корень (hub уже открыт).
    expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('labs');
  });

  it('4. Ctrl+T открывает «Старт», Ctrl+W закрывает, Ctrl+Shift+T возвращает закрытую', async () => {
    await bootApp();
    fireEvent.keyDown(window, { key: 't', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-start')).not.toBeNull(), { timeout: 8000 });
    expect(tabCount()).toBe(2);
    expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Старт');
    expect(document.querySelectorAll('.d-start-recent').length).toBe(1);

    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    await waitFor(() => expect(tabCount()).toBe(1));
    await waitFor(() => expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Главная'));

    fireEvent.keyDown(window, { key: 't', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(tabCount()).toBe(2));
    await waitFor(() => expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Старт'));

    // Главная не закрывается Ctrl+W.
    fireEvent.click(document.querySelector('.nav-btn[data-tab="home"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Главная'));
    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    expect(tabCount()).toBe(2);
  });

  it('5. Ctrl+\\ включает и выключает сплит (две панели + разделитель)', async () => {
    await bootApp();
    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('2'));
    expect(document.querySelectorAll('.d-pane')).toHaveLength(2);
    expect(document.querySelector('[role="separator"]')).not.toBeNull();
    expect(document.querySelector('.d-split-divider')?.getAttribute('aria-valuenow')).toBe('50');
    expect(tabCount()).toBe(2);

    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1'));
    expect(document.querySelector('[role="separator"]')).toBeNull();
    expect(tabCount()).toBe(2);
  });

  it('6. Ctrl+Tab: удержание открывает switcher, отпускание Ctrl активирует выбранную вкладку', async () => {
    await bootApp();
    fireEvent.click(document.querySelector('.nav-btn[data-tab="labs"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="hub-labs"]')).not.toBeNull(), { timeout: 8000 });
    expect(tabCount()).toBe(2);

    fireEvent.keyDown(window, { key: 'Tab', code: 'Tab', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-switcher')).not.toBeNull());
    const options = Array.from(document.querySelectorAll('.d-switcher-card'));
    expect(options).toHaveLength(2);
    expect(options[0].classList.contains('is-active')).toBe(true);
    expect(options[0].querySelector('.d-switcher-name')?.textContent).toBe('Главная');

    fireEvent.keyUp(window, { key: 'Control' });
    await waitFor(() => expect(document.querySelector('.d-switcher')).toBeNull());
    await waitFor(() => expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('home'));

    // Повторное удержание: активным сразу становится следующий пункт («Анализы»).
    fireEvent.keyDown(window, { key: 'Tab', code: 'Tab', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-switcher')).not.toBeNull());
    expect(document.querySelector('.d-switcher-card.is-active .d-switcher-name')?.textContent).toBe('Анализы');
    // Стрелка влево возвращает выбор на «Главную», стрелка вправо — снова «Анализы».
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(document.querySelector('.d-switcher-card.is-active .d-switcher-name')?.textContent).toBe('Главная');
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(document.querySelector('.d-switcher-card.is-active .d-switcher-name')?.textContent).toBe('Анализы');
    fireEvent.keyUp(window, { key: 'Control' });
    await waitFor(() => expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('labs'));
  });

  it('6b. e2e-сценарий: сплит → закрытие панели → Ctrl+W → Ctrl+Tab переключает на «Главную»', async () => {
    await bootApp();
    fireEvent.click(document.querySelector('.nav-btn[data-tab="labs"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="hub-labs"]')).not.toBeNull(), { timeout: 8000 });

    // Ctrl+T → «Старт», Ctrl+W → назад на «Анализы».
    fireEvent.keyDown(window, { key: 't', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-start')).not.toBeNull(), { timeout: 8000 });
    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    await waitFor(() => expect(tabCount()).toBe(2));
    await waitFor(() => expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Анализы'));

    // Ctrl+Shift+T → вернуть «Старт», Ctrl+W → закрыть снова.
    fireEvent.keyDown(window, { key: 't', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(tabCount()).toBe(3));
    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    await waitFor(() => expect(tabCount()).toBe(2));

    // Сплит → вторая панель с «Стартом».
    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('2'));
    expect(tabCount()).toBe(3);

    // Ctrl+Shift+W закрывает вторую панель → снова одна панель, 3 вкладки.
    fireEvent.keyDown(window, { key: 'W', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1'));
    expect(tabCount()).toBe(3);

    // Ctrl+W закрывает «Старт», активной остаётся «Анализы».
    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    await waitFor(() => expect(tabCount()).toBe(2));
    await waitFor(() => expect(document.querySelector('.d-tab.is-active .d-tab-title')?.textContent).toBe('Анализы'));

    // Ctrl+Tab: следующий после «Анализов» — «Главная».
    fireEvent.keyDown(window, { key: 'Tab', code: 'Tab', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-switcher')).not.toBeNull());
    expect(document.querySelector('.d-switcher-card.is-active .d-switcher-name')?.textContent).toBe('Главная');
    fireEvent.keyUp(window, { key: 'Control' });
    await waitFor(() => expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('home'));
  });

  it('7. персистентность: вкладки и активный маршрут сохраняются и восстанавливаются после перемонтирования', async () => {
    const first = await bootApp();
    fireEvent.click(document.querySelector('.nav-btn[data-tab="training"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="hub-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
    fireEvent.click(document.querySelector('[data-testid="hub-training-open"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
    await waitFor(() => {
      const saved = workspace();
      expect(saved.version).toBe(1);
      expect(Array.isArray(saved.panes?.p1?.tabIds)).toBe(true);
      expect(saved.panes.p1.tabIds).toHaveLength(2);
    });
    const savedTab = workspace().tabs[workspace().panes.p1.activeTabId];
    expect(savedTab.route).toEqual({ tab: 'training', subTab: 'diary' });
    expect(savedTab.history).toHaveLength(2);

    first.unmount();
    await bootApp();
    expect(tabCount()).toBe(2);
    expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('training');
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull(), {
      timeout: 8000,
    });
    expect(document.querySelector('[data-testid="screen-training"]')?.getAttribute('data-subtab')).toBe('diary');
  });

  it('8. Ctrl+, открывает лист настроек; Escape закрывает; Ctrl+Shift+F — режим фокуса', async () => {
    await bootApp();
    fireEvent.keyDown(window, { key: ',', code: 'Comma', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.d-settings-sheet')).not.toBeNull(), { timeout: 8000 });
    expect(document.querySelector('.d-settings-sheet')?.getAttribute('role')).toBe('dialog');
    expect(document.querySelectorAll('.d-sheet-nav-item').length).toBe(8);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(document.querySelector('.d-settings-sheet')).toBeNull());

    fireEvent.keyDown(window, { key: 'f', code: 'KeyF', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(document.documentElement.getAttribute('data-focus-mode')).toBe('on'));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(document.documentElement.getAttribute('data-focus-mode')).toBeNull());
  });

  it('9. side-панель «Настройки» открывает лист, а не уводит с текущей вкладки', async () => {
    await bootApp();
    const settingsBtn = document.querySelector('.d-sidebar-foot .nav-btn[data-tab="settings"]') as HTMLElement;
    fireEvent.click(settingsBtn);
    await waitFor(() => expect(document.querySelector('.d-settings-sheet')).not.toBeNull(), { timeout: 8000 });
    expect(document.querySelector('main')?.getAttribute('data-desktop-tab')).toBe('home');
    expect(tabCount()).toBe(1);
  });

  it('10. web-ветка не монтирует рабочее пространство и desktop-ленту', async () => {
    h.platform.desktop = false;
    render(<App />);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-dashboard"]')).not.toBeNull(), {
      timeout: 8000,
    });
    expect(document.querySelector('.d-workspace')).toBeNull();
    expect(document.querySelector('.d-tab-rail')).toBeNull();
    expect(document.querySelector('.d-titlebar')).toBeNull();
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
  });

  it('11. store: activeTab/workspaceActions доступны как единый источник (sanity)', () => {
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: 'trends' });
    });
    const saved = workspace();
    expect(saved.tabs[saved.panes.p1.activeTabId].route).toEqual({ tab: 'labs', subTab: 'trends' });
    const state = getActiveTab(createInitialWorkspace(1), 'p1');
    expect(state?.route.tab).toBe('home');
  });
});
