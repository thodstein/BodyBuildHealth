/**
 * app-shell-nav.test.tsx — интеграция оболочки волны 17 (UI-W1) в App
 * (web/APK-ветка, не Windows-десктоп):
 *  - док 5 слотов (Сегодня · Тренировка · «＋» · Здоровье · Питание) + aria-current;
 *  - HealthHub: 4 карточки → labs/risks/pharma/support, док держит «Здоровье»;
 *  - ContextBar: аватар→Профиль, заголовок/крошки, назад из сегмента в хаб;
 *  - Quick Sheet «＋»: 6 быстрых действий (вода через logQuickWater) и переходы;
 *  - Command Palette: Ctrl+K / «/», поиск экранов/действий/калькуляторов/упражнений,
 *    стрелки, Enter, Escape;
 *  - свайпы APK по 4 направлениям (на web хук выключен);
 *  - бейджи: health агрегирует support, profile — на аватаре (и на web);
 *  - левый Rail на desktop-web (DOM; видимость переключает CSS ≥1180);
 *  - Windows-десктоп остаётся на DesktopChrome без lx-оболочки.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  platform: { desktop: false, native: false },
  swipe: {
    enabled: false,
    handlers: null as null | { onSwipeLeft: () => void; onSwipeRight: () => void },
  },
  badges: { support: '', profile: '' } as Record<string, string>,
  logQuickWater: vi.fn(async () => ({ ok: true, totalMl: 250 })),
  trainingEvents: [] as string[],
  haptics: vi.fn(async (_kind?: string) => {}),
}));

vi.mock('../../core/app-platform', () => ({
  getAppPlatform: () => (h.platform.desktop ? 'desktop' : h.platform.native ? 'native' : 'web'),
  detectAppPlatform: () => (h.platform.desktop ? 'desktop' : h.platform.native ? 'native' : 'web'),
  isDesktopApp: () => h.platform.desktop,
  isNativeApp: () => h.platform.native,
  isTelegramApp: () => false,
  isWebApp: () => !h.platform.desktop && !h.platform.native,
  hasDesktopApi: () => h.platform.desktop,
  resetAppPlatformCache: () => {},
}));

vi.mock('../../core/desktop-bridge', () => ({
  desktopConsumeDeepLink: async () => null,
  desktopOnDeepLink: () => () => {},
  desktopGetIdleSeconds: async () => null,
  desktopOnLockNow: () => () => {},
  desktopOnSystemLock: () => () => {},
  desktopOnWindowVisibility: () => () => {},
  desktopSetTitleBarTheme: async () => true,
  desktopInfoSync: () => null,
  desktopCheckUpdate: async () => null,
}));

vi.mock('../../core/desktop-lock', () => ({
  isDesktopLockEnabled: () => false,
  isDesktopAutoLockDue: () => false,
  loadDesktopLock: () => ({ enabled: false, pinHash: '', hello: false, autoLockMinutes: 0 }),
}));

vi.mock('../../core/native-bridge', () => ({
  setupNativeBackButton: async () => () => {},
  runBackInterceptors: () => false,
  haptics: (kind?: string) => h.haptics(kind),
  isBiometricAvailable: async () => false,
  authenticateWithBiometrics: async () => false,
  registerBackInterceptor: () => () => {},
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

vi.mock('../../core/widget-bridge', () => ({
  consumeWidgetLaunch: async () => null,
  queueWaterMl: async () => 1,
}));

vi.mock('../native/widget-sync', () => ({
  syncAllWidgets: async () => {},
  watchNutritionForWidgets: () => () => {},
}));

vi.mock('../native/useSwipeTabs', () => ({
  useSwipeTabs: (_root: unknown, enabled: boolean, handlers: { onSwipeLeft: () => void; onSwipeRight: () => void }) => {
    h.swipe.enabled = enabled;
    h.swipe.handlers = handlers;
  },
}));

vi.mock('../native/quick-water', () => ({
  logQuickWater: () => h.logQuickWater(),
}));

vi.mock('../native/nav-badges', () => ({
  getNavBadges: () => h.badges,
}));

vi.mock('../native/NativeOfflinePill', () => ({ NativeOfflinePill: () => null }));
vi.mock('../native/WebOfflinePill', () => ({ WebOfflinePill: () => null }));
vi.mock('../ToastContainer', () => ({ ToastContainer: () => null }));
vi.mock('../KvUpdateBanner', () => ({ KvUpdateBanner: () => null }));
vi.mock('../KvErrorBanner', () => ({ KvErrorBanner: () => null }));
vi.mock('../DataSpaceBanner', () => ({ DataSpaceBanner: () => null }));
vi.mock('../CoachCornerButton', () => ({ CoachCornerButton: () => null }));
vi.mock('../KvSyncButton', () => ({ KvSyncButton: () => null }));
vi.mock('../HeroImg', () => ({ HeroImg: () => null }));
vi.mock('../components/InfoErrorBoundary', () => ({
  InfoErrorBoundary: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../screens/DashboardScreen', () => ({
  DashboardScreen: () => React.createElement('div', { 'data-testid': 'screen-home' }),
}));
vi.mock('../screens/TrainingScreen', () => ({
  TrainingScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', {
      className: 'training-screen',
      'data-testid': 'screen-training',
      'data-subtab': initialSubTab ?? '',
    }),
}));
vi.mock('../screens/NutritionScreen', () => ({
  NutritionScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-nutrition', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/LabsScreen', () => ({
  LabsScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-labs', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/RiskScreen', () => ({
  RiskScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-risks', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/PharmaScreen', () => ({
  PharmaScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-pharma', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/SupportScreen', () => ({
  SupportScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-support', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/ProfileScreen_v2/ProfileScreen_v2', () => ({
  ProfileScreen_v2: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-profile', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/CalendarScreen', () => ({
  CalendarScreen: () => React.createElement('div', { 'data-testid': 'screen-calendar' }),
}));
vi.mock('../screens/NotesScreen', () => ({
  NotesScreen: () => React.createElement('div', { 'data-testid': 'screen-notes' }),
}));
vi.mock('../screens/JournalScreen', () => ({
  JournalScreen: () => React.createElement('div', { 'data-testid': 'screen-journal' }),
}));
vi.mock('../screens/CoachScreen', () => ({
  CoachScreen: () => React.createElement('div', { 'data-testid': 'screen-coach' }),
}));
vi.mock('../screens/ArticlesScreen', () => ({
  ArticlesScreen: () => React.createElement('div', { 'data-testid': 'screen-articles' }),
}));
vi.mock('../screens/MarketplaceScreen', () => ({
  MarketplaceScreen: () => React.createElement('div', { 'data-testid': 'screen-marketplace' }),
}));
vi.mock('../desktop/DesktopChrome', () => ({
  default: () => React.createElement('nav', { className: 'tabs d-sidebar', 'aria-label': 'Основная навигация' }),
}));
vi.mock('../desktop/DesktopAppLock', () => ({ default: () => null }));

// Событие тренировки (frozen-студии): фиксируем detail, не поднимая TrainingScreen.
vi.mock('../screens/TrainingScreen_parts/training-open-tab', () => ({
  TRAINING_STUDIO_REQUEST_EVENT: 'he-open-training-tab',
  dispatchTrainingOpenTab: (detail: string) => {
    h.trainingEvents.push(typeof detail === 'string' ? detail : JSON.stringify(detail));
  },
  requestTrainingStudio: (detail: unknown) => {
    h.trainingEvents.push(typeof detail === 'string' ? detail : JSON.stringify(detail));
  },
}));

import App from '../../App';
import { setLocale } from '../../data/interactions-labels';
import { getLabExerciseById } from '../../core/exercise-catalog-lab';
import { getExerciseV2 } from '../../engines/studios/exercise-catalog-v2.engine';

const dock = () => document.querySelector('nav[data-lx-nav="dock"]') as HTMLElement | null;
const rail = () => document.querySelector('nav[data-lx-nav="rail"]') as HTMLElement | null;
const dockItem = (tab: string) => dock()?.querySelector(`[data-tab="${tab}"]`) as HTMLElement | null;
const activeTab = () => dock()?.querySelector('[data-tab][aria-current="page"]')?.getAttribute('data-tab') ?? null;
const palette = () => document.querySelector('[data-testid="app-command-palette"]') as HTMLElement | null;
const quickSheet = () => document.querySelector('[data-testid="app-quick-sheet"]') as HTMLElement | null;

async function renderApp() {
  const utils = render(<App />);
  await waitFor(() => expect(document.querySelector('main')).not.toBeNull());
  await waitFor(() => expect(document.querySelector('[data-testid="screen-home"]')).not.toBeNull());
  return utils;
}

const originalScrollTo = window.scrollTo;

beforeEach(() => {
  h.platform.desktop = false;
  h.platform.native = false;
  h.swipe.enabled = false;
  h.swipe.handlers = null;
  h.badges = { support: '', profile: '' };
  h.logQuickWater.mockClear();
  h.trainingEvents.length = 0;
  h.haptics.mockClear();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  window.scrollTo = originalScrollTo;
});

describe('App shell UI-W1 — док, HealthHub, ContextBar', () => {
  it('док = 5 слотов в порядке Сегодня · Тренировка · ＋ · Здоровье · Питание; переходы работают', async () => {
    await renderApp();
    const nav = dock();
    expect(nav).not.toBeNull();
    const order = Array.from(nav!.querySelectorAll('[data-tab],[data-lx-plus]')).map(
      (el) => el.getAttribute('data-tab') ?? 'plus',
    );
    expect(order).toEqual(['home', 'training', 'plus', 'health', 'nutrition']);
    expect(activeTab()).toBe('home');
    expect(dockItem('home')?.getAttribute('aria-label')).toBe('Сегодня');

    fireEvent.click(dockItem('training')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull());
    expect(activeTab()).toBe('training');

    fireEvent.click(dockItem('nutrition')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-nutrition"]')).not.toBeNull());
    expect(activeTab()).toBe('nutrition');
  });

  it('HealthHub: 4 карточки-сегмента, док держит «Здоровье», he_sup_nav_v1 сбрасывается на БАДы', async () => {
    await renderApp();
    fireEvent.click(dockItem('health')!);
    await waitFor(() => expect(document.querySelector('[data-screen="health"]')).not.toBeNull());
    expect(activeTab()).toBe('health');
    const cards = Array.from(document.querySelectorAll('[data-screen="health"] [data-tab]')).map((el) =>
      el.getAttribute('data-tab'),
    );
    expect(cards).toEqual(['labs', 'risks', 'pharma', 'support']);

    localStorage.setItem('he_sup_nav_v1', JSON.stringify({ section: 'catalog' }));
    fireEvent.click(document.querySelector('[data-screen="health"] [data-tab="labs"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-labs"]')).not.toBeNull());
    expect(activeTab()).toBe('health');
    expect(localStorage.getItem('he_sup_nav_v1')).not.toBeNull();

    fireEvent.click(dockItem('health')!);
    await waitFor(() => expect(document.querySelector('[data-screen="health"]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-screen="health"] [data-tab="support"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-support"]')).not.toBeNull());
    expect(activeTab()).toBe('health');
    expect(localStorage.getItem('he_sup_nav_v1')).toBeNull();
  });

  it('ContextBar: аватар→Профиль, заголовок и крошки хаба, назад из сегмента в хаб', async () => {
    await renderApp();
    const avatar = document.querySelector('.lx-bar--shell .lx-bar__avatar[data-tab="profile"]') as HTMLElement | null;
    expect(avatar).not.toBeNull();
    expect(document.querySelector('.lx-bar--shell .lx-bar__title')?.textContent).toBe('Сегодня');

    fireEvent.click(avatar!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-profile"]')).not.toBeNull());
    expect(document.querySelector('.lx-bar--shell .lx-bar__title')?.textContent).toBe('Профиль');
    expect(activeTab()).toBeNull();

    // Переход в сегмент хаба: крошки «Здоровье / Анализы» и кнопка «Назад» → хаб.
    fireEvent.click(dockItem('health')!);
    await waitFor(() => expect(document.querySelector('[data-screen="health"]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-screen="health"] [data-tab="risks"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-risks"]')).not.toBeNull());
    const crumbs = document.querySelector('.lx-bar--shell .lx-bar__crumbs')?.textContent || '';
    expect(crumbs).toContain('Здоровье');
    expect(crumbs).toContain('Риски');
    const back = document.querySelector('.lx-bar--shell .lx-bar__back') as HTMLElement | null;
    expect(back).not.toBeNull();
    fireEvent.click(back!);
    await waitFor(() => expect(document.querySelector('[data-screen="health"]')).not.toBeNull());
    expect(activeTab()).toBe('health');
  });

  it('бейджи: health агрегирует support, profile — на аватаре (web тоже считает)', async () => {
    h.badges = { support: '3', profile: '!' };
    await renderApp();
    await waitFor(() => expect(dockItem('health')?.getAttribute('data-badge')).toBe('3'));
    expect(dock()?.querySelector('[data-tab="health"] .lx-dock__badge')?.textContent).toBe('3');
    const avatar = document.querySelector('.lx-bar--shell .lx-bar__avatar') as HTMLElement | null;
    expect(avatar?.getAttribute('data-badge')).toBe('!');
  });

  it('EN-локаль переключает подписи дока без перезагрузки', async () => {
    await renderApp();
    act(() => {
      setLocale('en');
    });
    await waitFor(() => expect(dockItem('home')?.getAttribute('aria-label')).toBe('Today'));
    expect(dockItem('training')?.getAttribute('aria-label')).toBe('Training');
    expect(dockItem('health')?.getAttribute('aria-label')).toBe('Health');
    expect(dockItem('nutrition')?.getAttribute('aria-label')).toBe('Nutrition');
    if (dockItem('home')) expect(dockItem('home')!.textContent).toContain('Today');
  });

  it('Rail (desktop-web ≥1180 в DOM): primary, вторичные, сегменты и Профиль внизу', async () => {
    await renderApp();
    const nav = rail();
    expect(nav).not.toBeNull();
    const tabs = Array.from(nav!.querySelectorAll('[data-tab]')).map((el) => el.getAttribute('data-tab'));
    for (const t of [
      'home',
      'training',
      'health',
      'nutrition',
      'calendar',
      'notes',
      'journal',
      'coach',
      'articles',
      'marketplace',
      'labs',
      'risks',
      'pharma',
      'support',
      'profile',
    ]) {
      expect(tabs).toContain(t);
    }
    // Профиль — в подвале рейла (последний пункт).
    const profile = nav!.querySelector('.lx-rail__foot [data-tab="profile"]') as HTMLElement | null;
    expect(profile).not.toBeNull();
    fireEvent.click(nav!.querySelector('[data-tab="notes"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-notes"]')).not.toBeNull());
  });
});

describe('App shell UI-W1 — Quick Sheet «＋»', () => {
  it('«＋» открывает лист: 6 действий и 7 переходов; действия закрывают лист', async () => {
    await renderApp();
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    const actions = Array.from(quickSheet()!.querySelectorAll('[data-quick]')).map((el) =>
      el.getAttribute('data-quick'),
    );
    expect(actions).toEqual(['meal', 'water', 'workout', 'measure', 'note', 'event']);
    const links = Array.from(quickSheet()!.querySelectorAll('[data-quick-link]')).map((el) =>
      el.getAttribute('data-quick-link'),
    );
    expect(links).toEqual(['calendar', 'notes', 'journal', 'coach', 'articles', 'marketplace', 'profile']);

    // Вода: общий хелпер (APK — очередь, web — дневник воды), лист закрывается.
    fireEvent.click(quickSheet()!.querySelector('[data-quick="water"]')!);
    await waitFor(() => expect(h.logQuickWater).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(quickSheet()).toBeNull());
    expect(activeTab()).toBe('home');

    // Еда → дневник питания сразу на добавлении.
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.click(quickSheet()!.querySelector('[data-quick="meal"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-nutrition"]')).not.toBeNull());
    expect(sessionStorage.getItem('he:nut-open')).toBe('add');
    expect(activeTab()).toBe('nutrition');

    // Замер → профиль/замеры.
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.click(quickSheet()!.querySelector('[data-quick="measure"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-profile"]')).not.toBeNull());
    expect(document.querySelector('[data-testid="screen-profile"]')?.getAttribute('data-subtab')).toBe('measurements');

    // Тренировка → дневник тренировок.
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.click(quickSheet()!.querySelector('[data-quick="workout"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull());
    expect(document.querySelector('[data-testid="screen-training"]')?.getAttribute('data-subtab')).toBe('diary');

    // Заметка и событие.
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.click(quickSheet()!.querySelector('[data-quick="note"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-notes"]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.click(quickSheet()!.querySelector('[data-quick="event"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-calendar"]')).not.toBeNull());
  });

  it('Quick Sheet: переход по вторичному экрану и закрытие по Escape', async () => {
    await renderApp();
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.click(quickSheet()!.querySelector('[data-quick-link="journal"]')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-journal"]')).not.toBeNull());
    await waitFor(() => expect(quickSheet()).toBeNull());
    expect(document.querySelector('.lx-bar--shell .lx-bar__title')?.textContent).toBe('Журнал');

    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    fireEvent.keyDown(quickSheet()!, { key: 'Escape' });
    await waitFor(() => expect(quickSheet()).toBeNull());
  });
});

describe('App shell UI-W1 — Command Palette', () => {
  it('кнопка «Поиск» в ContextBar (наведение/клик) открывает палитру', async () => {
    await renderApp();
    const searchBtn = document.querySelector('.lx-bar--shell .lx-bar__search') as HTMLElement | null;
    expect(searchBtn).not.toBeNull();
    fireEvent.mouseEnter(searchBtn!);
    fireEvent.click(searchBtn!);
    await waitFor(() => expect(palette()).not.toBeNull());
    const input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(palette()).toBeNull());
  });

  it('Ctrl+K открывает палитру, фокус в поле, Esc закрывает; «/» тоже открывает', async () => {
    await renderApp();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    const input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(palette()!.querySelector('[role="listbox"]')).not.toBeNull();
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(palette()).toBeNull());

    fireEvent.keyDown(window, { key: '/' });
    await waitFor(() => expect(palette()).not.toBeNull());
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).toBeNull());
  });

  it('поиск «анализ» → Enter открывает Анализы (док «Здоровье» активен)', async () => {
    await renderApp();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    const input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'анализ' } });
    await waitFor(() => expect(palette()!.querySelectorAll('[role="option"]').length).toBeGreaterThan(0));
    const titles = Array.from(palette()!.querySelectorAll('.lx-palette__item-title')).map((el) => el.textContent);
    expect(titles).toContain('Анализы');
    // Стрелка вниз меняет активный пункт (aria-activedescendant следует за ним).
    const before = input.getAttribute('aria-activedescendant');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => expect(input.getAttribute('aria-activedescendant')).not.toBe(before));
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    await waitFor(() => expect(input.getAttribute('aria-activedescendant')).toBe(before));
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(document.querySelector('[data-testid="screen-labs"]')).not.toBeNull());
    await waitFor(() => expect(palette()).toBeNull());
    expect(activeTab()).toBe('health');
  });

  it('действие «вода» из палитры вызывает logQuickWater; «/» внутри поля не открывает заново', async () => {
    await renderApp();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    const input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'вода' } });
    await waitFor(() => expect(palette()!.querySelector('[role="option"]')).not.toBeNull());
    const item = Array.from(palette()!.querySelectorAll('[role="option"]')).find((el) =>
      (el.textContent || '').includes('Вода'),
    ) as HTMLElement | undefined;
    expect(item).toBeTruthy();
    fireEvent.click(item!);
    await waitFor(() => expect(h.logQuickWater).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(palette()).toBeNull());

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    const input2 = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    fireEvent.keyDown(input2, { key: '/' });
    expect(palette()).not.toBeNull();
    fireEvent.keyDown(input2, { key: 'Escape' });
    await waitFor(() => expect(palette()).toBeNull());
  });

  it('калькулятор и упражнение из палитры открывают тренировку (алиас/лаборатория)', async () => {
    await renderApp();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    let input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1пм' } });
    await waitFor(() => expect(palette()!.querySelectorAll('[role="option"]').length).toBeGreaterThan(0));
    const calc = Array.from(palette()!.querySelectorAll('[role="option"]')).find((el) =>
      (el.textContent || '').includes('Калькулятор 1ПМ'),
    ) as HTMLElement | undefined;
    expect(calc).toBeTruthy();
    fireEvent.click(calc!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull());
    expect(document.querySelector('[data-testid="screen-training"]')?.getAttribute('data-subtab')).toBe('calc_1rm');

    // Упражнение: «присед» → каталог v2 (RU→EN), выбор открывает exercise_lab
    // и передаёт упражнение: selectedId (lab-id) либо pendingV2Id (v2-id).
    // Прежний выбор лаборатории при unmapped-упражнении сохраняется.
    localStorage.setItem('he_exercise_lab_v1', JSON.stringify({ selectedId: 'squat', history: ['keep'] }));
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'присед' } });
    await waitFor(() => expect(palette()!.querySelectorAll('[role="option"]').length).toBeGreaterThan(0), {
      timeout: 4000,
    });
    const ex = Array.from(palette()!.querySelectorAll('[role="option"]')).find((el) => {
      const group = el.closest('.lx-palette__group')?.getAttribute('aria-label') || '';
      return /Упражнения|Exercises/.test(group);
    }) as HTMLElement | undefined;
    expect(ex).toBeTruthy();
    fireEvent.click(ex!);
    await waitFor(() =>
      expect(document.querySelector('[data-testid="screen-training"]')?.getAttribute('data-subtab')).toBe(
        'exercise_lab',
      ),
    );
    const raw = localStorage.getItem('he_exercise_lab_v1');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw || '{}') as { selectedId?: string; pendingV2Id?: string; history?: string[] };
    // Либо выбран валидный lab-id, либо упражнение v2 ушло в pendingV2Id
    // (ExerciseLabMerged откроет «Своё упражнение» с заполненными полями).
    const preselected = parsed.selectedId ? getLabExerciseById(parsed.selectedId) : undefined;
    const pending = parsed.pendingV2Id ? getExerciseV2(parsed.pendingV2Id) : undefined;
    expect(Boolean(preselected || pending)).toBe(true);
    if (parsed.pendingV2Id) {
      expect(parsed.selectedId).toBe('squat');
      expect(parsed.history).toEqual(['keep']);
      // Уход с тренировки до монтажа лаборатории снимает отложенный pendingV2Id.
      fireEvent.click(dockItem('home')!);
      await waitFor(() => expect(document.querySelector('[data-testid="screen-home"]')).not.toBeNull());
      const after = JSON.parse(localStorage.getItem('he_exercise_lab_v1') || '{}') as {
        selectedId?: string;
        pendingV2Id?: string;
        history?: string[];
      };
      expect(after.pendingV2Id).toBeUndefined();
      expect(after.selectedId).toBe('squat');
      expect(after.history).toEqual(['keep']);
    } else {
      expect(preselected).toBeTruthy();
    }
  });

  it('frozen-студия из палитры шлёт training-open-tab после открытия тренировки', async () => {
    await renderApp();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(palette()).not.toBeNull());
    const input = palette()!.querySelector('input[role="combobox"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'биомехан' } });
    await waitFor(() => expect(palette()!.querySelectorAll('[role="option"]').length).toBeGreaterThan(0));
    const opt = Array.from(palette()!.querySelectorAll('[role="option"]')).find((el) =>
      /биомехан/i.test(el.textContent || ''),
    ) as HTMLElement | undefined;
    expect(opt).toBeTruthy();
    fireEvent.click(opt!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull());
    await waitFor(() => expect(h.trainingEvents.length).toBeGreaterThan(0), { timeout: 2000 });
    expect(h.trainingEvents.some((d) => d.includes('biomechanics'))).toBe(true);
  });
});

describe('App shell UI-W1 — свайпы и защита Windows-десктопа', () => {
  it('APK: свайпы идут по 4 направлениям (Сегодня → Тренировка → Здоровье → Питание → Сегодня)', async () => {
    h.platform.native = true;
    await renderApp();
    await waitFor(() => expect(h.swipe.enabled).toBe(true));
    const swipeLeft = () => act(() => h.swipe.handlers!.onSwipeLeft());
    const swipeRight = () => act(() => h.swipe.handlers!.onSwipeRight());

    swipeLeft();
    await waitFor(() => expect(document.querySelector('[data-testid="screen-training"]')).not.toBeNull());
    expect(activeTab()).toBe('training');

    swipeLeft();
    await waitFor(() => expect(document.querySelector('[data-screen="health"]')).not.toBeNull());
    expect(activeTab()).toBe('health');

    swipeLeft();
    await waitFor(() => expect(document.querySelector('[data-testid="screen-nutrition"]')).not.toBeNull());
    expect(activeTab()).toBe('nutrition');

    swipeLeft();
    await waitFor(() => expect(document.querySelector('[data-testid="screen-home"]')).not.toBeNull());
    expect(activeTab()).toBe('home');

    swipeRight();
    await waitFor(() => expect(document.querySelector('[data-testid="screen-nutrition"]')).not.toBeNull());
    expect(activeTab()).toBe('nutrition');

    // На вторичном экране свайп не применяется.
    fireEvent.click(document.querySelector('.lx-bar--shell .lx-bar__avatar')!);
    await waitFor(() => expect(document.querySelector('[data-testid="screen-profile"]')).not.toBeNull());
    swipeLeft();
    expect(document.querySelector('[data-testid="screen-profile"]')).not.toBeNull();
  });

  it('web: хук свайпов выключен', async () => {
    await renderApp();
    expect(h.swipe.enabled).toBe(false);
  });

  it('haptics: APK — «＋» (light) и быстрое действие (medium); web — без вызовов', async () => {
    await renderApp();
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    expect(h.haptics).not.toHaveBeenCalled();
    fireEvent.click(quickSheet()!.querySelector('[data-quick="water"]')!);
    await waitFor(() => expect(h.logQuickWater).toHaveBeenCalledTimes(1));
    expect(h.haptics).not.toHaveBeenCalled();

    cleanup();
    h.haptics.mockClear();
    h.logQuickWater.mockClear();
    h.platform.native = true;
    await renderApp();
    fireEvent.click(document.querySelector('[data-lx-plus]')!);
    await waitFor(() => expect(quickSheet()).not.toBeNull());
    await waitFor(() => expect(h.haptics).toHaveBeenCalledWith('light'));
    fireEvent.click(quickSheet()!.querySelector('[data-quick="water"]')!);
    await waitFor(() => expect(h.haptics).toHaveBeenCalledWith('medium'));
    expect(h.logQuickWater).toHaveBeenCalledTimes(1);
  });

  it('Windows-десктоп остаётся на DesktopChrome: без lx-бара, дока и рейла', async () => {
    h.platform.desktop = true;
    const { container } = render(<App />);
    await waitFor(() => expect(container.querySelector('nav.tabs.d-sidebar')).not.toBeNull());
    expect(container.querySelector('[data-lx-nav]')).toBeNull();
    expect(container.querySelector('.lx-bar--shell')).toBeNull();
    // Контент десктопа не получает отступов мобильной оболочки (P1 ревью).
    expect(container.querySelector('.lx-shell-content')).toBeNull();
    expect(container.querySelector('[data-testid="app-command-palette"]')).toBeNull();
    expect(container.querySelector('[data-testid="app-quick-sheet"]')).toBeNull();
    // Ctrl+K на десктопе не перехватывается мобильной палитрой.
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(container.querySelector('[data-testid="app-command-palette"]')).toBeNull();
  });
});
