/**
 * app-desktop-deeplink.test.tsx — deep-link `healthengine://` Windows-версии
 * открывает те же экраны, что и тап по виджету Android:
 *  - pure-хелперы (белый список целей, нормализация, дедуп 1.5 с);
 *  - интеграция App: cold start через consumeDeepLink, live-событие onDeepLink,
 *    неизвестная цель игнорируется, один запуск из event+consume не дублируется,
 *    размонтирование снимает подписку.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => {
  type Launch = {
    target: string;
    dayIndex: number;
    exercise: string;
    summaryPeriod: string;
    reminderId?: number | null;
    noteId?: number | string | null;
    quickText?: string;
    workspaceId?: string | null;
  };
  const listeners = new Set<(launch: Launch) => void>();
  return {
    platform: { desktop: true, native: false },
    listeners,
    consumeDeepLink: vi.fn(async (): Promise<Launch | null> => null),
    onDeepLink: vi.fn((cb: (launch: Launch) => void) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    }),
    syncAllWidgets: vi.fn(async () => {}),
    emit(launch: Launch) {
      for (const cb of Array.from(listeners)) cb(launch);
    },
  };
});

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
  desktopInfoSync: () => null,
  desktopCheckUpdate: async () => null,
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

vi.mock('../screens/DashboardScreen', () => ({ DashboardScreen: () => null }));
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
vi.mock('../native/widget-sync', () => ({
  syncAllWidgets: () => h.syncAllWidgets(),
  watchNutritionForWidgets: () => () => {},
}));

// Ленивые экраны: App тянет их динамическим import при навигации.
vi.mock('../screens/TrainingScreen', () => ({ TrainingScreen: () => null }));
vi.mock('../screens/NutritionScreen', () => ({ NutritionScreen: () => null }));
vi.mock('../screens/SupportScreen', () => ({ SupportScreen: () => null }));
vi.mock('../screens/NotesScreen', () => ({
  NotesScreen: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-notes', 'data-subtab': initialSubTab ?? '' }),
}));
vi.mock('../screens/CalendarScreen', () => ({ CalendarScreen: () => null }));
vi.mock('../screens/RiskScreen', () => ({
  RiskScreen: () => React.createElement('div', { 'data-testid': 'screen-risks' }),
}));
vi.mock('../screens/PharmaScreen', () => ({
  PharmaScreen: () => React.createElement('div', { 'data-testid': 'screen-pharma' }),
}));
vi.mock('../screens/ProfileScreen_v2/ProfileScreen_v2', () => ({
  ProfileScreen_v2: ({ initialSubTab }: { initialSubTab?: string }) =>
    React.createElement('div', { 'data-testid': 'screen-profile', 'data-subtab': initialSubTab ?? '' }),
  ProfileErrorBoundary: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));
vi.mock('../screens/JournalScreen', () => ({
  JournalScreen: () => React.createElement('div', { 'data-testid': 'screen-journal' }),
}));
vi.mock('../screens/CoachScreen', () => ({
  CoachScreen: () => React.createElement('div', { 'data-testid': 'screen-coach' }),
}));
vi.mock('../screens/ArticlesScreen', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../screens/ArticlesScreen')>();
  return {
    ...actual,
    ArticlesScreen: () => React.createElement('div', { 'data-testid': 'screen-articles' }),
  };
});
vi.mock('../screens/MarketplaceScreen', () => ({
  MarketplaceScreen: () => React.createElement('div', { 'data-testid': 'screen-marketplace' }),
}));
vi.mock('../HealthHub', () => ({
  HealthHub: () => React.createElement('div', { 'data-testid': 'screen-health' }),
}));
const LandingStub = ({ tab }: { tab: string }) =>
  React.createElement('div', { 'data-testid': 'hub-landing', 'data-tab': tab });
vi.mock('../desktop/DesktopHubLanding', () => ({ default: LandingStub, DesktopHubLanding: LandingStub }));

import App from '../../App';
import {
  createDesktopDeepLinkDeduper,
  normalizeDesktopDeepLink,
  DESKTOP_DEEP_LINK_TARGETS,
} from '../../core/desktop-deep-link-target';
import { PLAN_DAY_SELECTION_KEY } from '../../core/plan-day-selection';
import { SUMMARY_PERIOD_KEY } from '../../core/widget-deep-link';
import { createInitialWorkspace } from '../../core/desktop-workspace';
import { getActiveTab, getWorkspaceState, resetDesktopWorkspace } from '../../core/desktop-workspace-store';

function activeTab(): string | null {
  return document.querySelector('nav.tabs [data-tab][aria-current="page"]')?.getAttribute('data-tab') ?? null;
}

const originalScrollTo = window.scrollTo;

beforeEach(() => {
  h.platform.desktop = true;
  h.platform.native = false;
  h.listeners.clear();
  h.consumeDeepLink.mockReset().mockResolvedValue(null);
  h.onDeepLink.mockClear();
  h.syncAllWidgets.mockClear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  try {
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
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

const EMPTY_LAUNCH = { reminderId: null, noteId: null, quickText: '', workspaceId: null };

describe('desktop-deep-link-target: нормализация', () => {
  it('принимает все цели виджетов Android/desktop и сохраняет нормализованные поля', () => {
    for (const target of DESKTOP_DEEP_LINK_TARGETS) {
      expect(normalizeDesktopDeepLink({ target, dayIndex: -1, exercise: '', summaryPeriod: '' })).toEqual({
        target,
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        ...EMPTY_LAUNCH,
      });
    }
    expect(
      normalizeDesktopDeepLink({
        target: 'training_summary',
        dayIndex: 3,
        exercise: '  Жим лёжа  ',
        summaryPeriod: 'month',
      }),
    ).toEqual({
      target: 'training_summary',
      dayIndex: 3,
      exercise: 'Жим лёжа',
      summaryPeriod: 'month',
      ...EMPTY_LAUNCH,
    });
  });

  it('desktop-цели settings/reminder и reminderId: валидный id сохраняется, битый → null', () => {
    expect(DESKTOP_DEEP_LINK_TARGETS).toEqual(expect.arrayContaining(['settings', 'reminder']));
    expect(normalizeDesktopDeepLink({ target: 'settings', dayIndex: -1, exercise: '', summaryPeriod: '' })).toEqual({
      target: 'settings',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
      ...EMPTY_LAUNCH,
    });
    expect(
      normalizeDesktopDeepLink({
        target: 'reminder',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        reminderId: 42,
      }),
    ).toEqual({ target: 'reminder', dayIndex: -1, exercise: '', summaryPeriod: '', ...EMPTY_LAUNCH, reminderId: 42 });
    expect(
      normalizeDesktopDeepLink({ target: 'reminder', dayIndex: -1, exercise: '', summaryPeriod: '', reminderId: '7' })
        ?.reminderId,
    ).toBe(7);
    for (const bad of [-1, 1.5, 1000000001, 'abc', '', null, undefined, NaN, true]) {
      const normalized = normalizeDesktopDeepLink({
        target: 'reminder',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        reminderId: bad,
      });
      expect(normalized?.target).toBe('reminder');
      expect(normalized?.reminderId).toBeNull();
    }
  });

  it('Deep links 3.0: цели всех хабов/экранов + workspace/note/quick в белом списке', () => {
    expect(DESKTOP_DEEP_LINK_TARGETS).toEqual(
      expect.arrayContaining([
        'risks',
        'pharma',
        'profile',
        'journal',
        'coach',
        'articles',
        'marketplace',
        'health',
        'start',
        'workspace',
        'note',
        'quick',
      ]),
    );
  });

  it('noteId: строка заметки и число ≤ 1e9 сохраняются, мусор → null', () => {
    expect(
      normalizeDesktopDeepLink({
        target: 'note',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        noteId: 'n_20261231123045_1',
      })?.noteId,
    ).toBe('n_20261231123045_1');
    expect(
      normalizeDesktopDeepLink({ target: 'note', dayIndex: -1, exercise: '', summaryPeriod: '', noteId: '42' })?.noteId,
    ).toBe(42);
    expect(
      normalizeDesktopDeepLink({ target: 'note', dayIndex: -1, exercise: '', summaryPeriod: '', noteId: 0 })?.noteId,
    ).toBe(0);
    expect(
      normalizeDesktopDeepLink({
        target: 'note',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        noteId: 'n'.repeat(120),
      })?.noteId,
    ).toHaveLength(80);
    for (const bad of [-1, 1.5, 1000000001, '1000000001', 'a b', '../etc', '', null, undefined, NaN, true]) {
      expect(
        normalizeDesktopDeepLink({ target: 'note', dayIndex: -1, exercise: '', summaryPeriod: '', noteId: bad })
          ?.noteId,
      ).toBeNull();
    }
  });

  it('workspaceId и quickText: допустимые символы, trim, управляющие и лимиты', () => {
    expect(
      normalizeDesktopDeepLink({
        target: 'workspace',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        workspaceId: '  ws-abc123  ',
      })?.workspaceId,
    ).toBe('ws-abc123');
    expect(
      normalizeDesktopDeepLink({
        target: 'workspace',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        workspaceId: 'x'.repeat(100),
      })?.workspaceId,
    ).toHaveLength(64);
    for (const bad of ['ws abc', '../ws', '', null, undefined, 42]) {
      expect(
        normalizeDesktopDeepLink({
          target: 'workspace',
          dayIndex: -1,
          exercise: '',
          summaryPeriod: '',
          workspaceId: bad,
        })?.workspaceId,
      ).toBeNull();
    }
    expect(
      normalizeDesktopDeepLink({
        target: 'quick',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        quickText: '  вес\t82 \n',
      })?.quickText,
    ).toBe('вес 82');
    expect(
      normalizeDesktopDeepLink({
        target: 'quick',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        quickText: 'a'.repeat(700),
      })?.quickText,
    ).toHaveLength(500);
    expect(
      normalizeDesktopDeepLink({ target: 'quick', dayIndex: -1, exercise: '', summaryPeriod: '', quickText: 42 })
        ?.quickText,
    ).toBe('');
  });

  it('неизвестная/пустая цель и не-объект → null', () => {
    expect(normalizeDesktopDeepLink({ target: 'admin', dayIndex: 0, exercise: '', summaryPeriod: '' })).toBeNull();
    expect(normalizeDesktopDeepLink({ target: '', dayIndex: 0, exercise: '', summaryPeriod: '' })).toBeNull();
    expect(normalizeDesktopDeepLink({ target: 42, dayIndex: 0, exercise: '', summaryPeriod: '' })).toBeNull();
    expect(normalizeDesktopDeepLink(null)).toBeNull();
    expect(normalizeDesktopDeepLink('healthengine://notes')).toBeNull();
  });

  it('день, упражнение и период доводятся до границ bridge', () => {
    const normalized = normalizeDesktopDeepLink({
      target: 'training_run',
      dayIndex: 9999,
      exercise: 'я'.repeat(200),
      summaryPeriod: 'decade',
    });
    expect(normalized?.dayIndex).toBe(366);
    expect(normalized?.exercise.length).toBe(120);
    expect(normalized?.summaryPeriod).toBe('');
    expect(
      normalizeDesktopDeepLink({ target: 'training', dayIndex: 'abc', exercise: 7, summaryPeriod: 'all' }),
    ).toEqual({ target: 'training', dayIndex: -1, exercise: '', summaryPeriod: 'all', ...EMPTY_LAUNCH });
  });
});

describe('desktop-deep-link-target: дедупликация', () => {
  const launch = (
    over: Partial<{
      target: string;
      dayIndex: number;
      exercise: string;
      summaryPeriod: string;
      reminderId: number | null;
      noteId: number | string | null;
      workspaceId: string | null;
      quickText: string;
    }> = {},
  ) =>
    normalizeDesktopDeepLink({
      target: 'training_run',
      dayIndex: 1,
      exercise: '',
      summaryPeriod: '',
      ...over,
    })!;

  it('одинаковый ключ в пределах 1.5 с — дубль, после окна — снова новый', () => {
    const dedupe = createDesktopDeepLinkDeduper();
    const a = launch();
    expect(dedupe(a, 1000)).toBe(true);
    expect(dedupe(a, 2499)).toBe(false);
    expect(dedupe(a, 2500)).toBe(true);
  });

  it('разные target/day/exercise/period не считаются дублем', () => {
    const dedupe = createDesktopDeepLinkDeduper();
    const base = launch();
    expect(dedupe(base, 1000)).toBe(true);
    expect(dedupe(launch({ dayIndex: 2 }), 1001)).toBe(true);
    expect(dedupe(launch({ exercise: 'Присед' }), 1002)).toBe(true);
    expect(dedupe(launch({ target: 'training_quick' }), 1003)).toBe(true);
    expect(dedupe(launch({ summaryPeriod: 'week' }), 1004)).toBe(true);
    expect(dedupe(base, 1005)).toBe(true);
  });

  it('напоминания с разным reminderId не считаются дублем, с одинаковым — дубль', () => {
    const dedupe = createDesktopDeepLinkDeduper();
    const first = launch({ target: 'reminder', reminderId: 1 });
    const second = launch({ target: 'reminder', reminderId: 2 });
    expect(dedupe(first, 1000)).toBe(true);
    expect(dedupe(first, 1001)).toBe(false);
    expect(dedupe(second, 1002)).toBe(true);
    expect(dedupe(second, 1003)).toBe(false);
  });

  it('noteId/workspaceId/quickText входят в ключ дедупликации', () => {
    const dedupe = createDesktopDeepLinkDeduper();
    expect(dedupe(launch({ target: 'note', noteId: 'n_1' }), 1000)).toBe(true);
    expect(dedupe(launch({ target: 'note', noteId: 'n_1' }), 1001)).toBe(false);
    expect(dedupe(launch({ target: 'note', noteId: 'n_2' }), 1002)).toBe(true);
    expect(dedupe(launch({ target: 'workspace', workspaceId: 'ws-a' }), 1003)).toBe(true);
    expect(dedupe(launch({ target: 'workspace', workspaceId: 'ws-a' }), 1004)).toBe(false);
    expect(dedupe(launch({ target: 'workspace', workspaceId: 'ws-b' }), 1005)).toBe(true);
    expect(dedupe(launch({ target: 'quick', quickText: 'вес 82' }), 1006)).toBe(true);
    expect(dedupe(launch({ target: 'quick', quickText: 'вес 82' }), 1007)).toBe(false);
    expect(dedupe(launch({ target: 'quick', quickText: 'вода 300' }), 1008)).toBe(true);
  });
});

describe('App: deep-link healthengine:// на Windows desktop', () => {
  it('холодный старт: consumeDeepLink применяет запуск и подписывается на live-события', async () => {
    h.consumeDeepLink.mockResolvedValueOnce({
      target: 'notes',
      dayIndex: -1,
      exercise: '',
      summaryPeriod: '',
    });
    render(<App />);
    // «Заметки» — самостоятельный экран вне нижнего навбара: ждём его desktop-оболочку.
    await waitFor(() => expect(document.querySelector('[data-desktop-shell="notes"]')).not.toBeNull(), {
      timeout: 15000,
    });
    expect(h.consumeDeepLink).toHaveBeenCalledTimes(1);
    expect(h.onDeepLink).toHaveBeenCalledTimes(1);
    expect(h.listeners.size).toBe(1);
  });

  it('live-событие training_summary открывает «Итоги», фиксирует день плана и период', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    await act(async () => {
      h.emit({ target: 'training_summary', dayIndex: 2, exercise: '', summaryPeriod: 'month' });
    });

    await waitFor(() => expect(activeTab()).toBe('training'), { timeout: 15000 });
    const periodRaw = sessionStorage.getItem(SUMMARY_PERIOD_KEY);
    expect(periodRaw).toBeTruthy();
    expect(JSON.parse(periodRaw as string).v).toBe('month');
    const dayRaw = localStorage.getItem(PLAN_DAY_SELECTION_KEY);
    expect(dayRaw).toBeTruthy();
    expect(JSON.parse(dayRaw as string).dayIndex).toBe(2);
  });

  it('live-событие training_run выставляет флаги проведения и синкает виджеты', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));

    const opened: string[] = [];
    const onOpen = (ev: Event) => opened.push(String((ev as CustomEvent).detail));
    window.addEventListener('training-open-tab', onOpen);
    try {
      await act(async () => {
        h.emit({ target: 'training_run', dayIndex: -1, exercise: 'Жим', summaryPeriod: '' });
      });
      await waitFor(() => expect(activeTab()).toBe('training'), { timeout: 15000 });
      await waitFor(() => expect(opened).toEqual(['runtime']), { timeout: 15000 });
      expect(sessionStorage.getItem('he:open-workout-once')).toBe('1');
      expect(sessionStorage.getItem('he:auto-resume-live')).toBe('1');
      expect(sessionStorage.getItem('he:focus-exercise')).toBe('Жим');
      await waitFor(() => expect(h.syncAllWidgets).toHaveBeenCalledTimes(1));
    } finally {
      window.removeEventListener('training-open-tab', onOpen);
    }
  });

  it('неизвестная цель и home игнорируются: навигации нет', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));

    await act(async () => {
      h.emit({ target: 'admin', dayIndex: 0, exercise: '', summaryPeriod: '' });
    });
    await act(async () => {
      h.emit({ target: 'home', dayIndex: 0, exercise: '', summaryPeriod: '' });
    });
    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() => expect(activeTab()).toBe('home'));
    expect(h.syncAllWidgets).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(SUMMARY_PERIOD_KEY)).toBeNull();
  });

  it('один запуск из события и consumeDeepLink применяется один раз (дедуп)', async () => {
    let resolveConsume: (launch: unknown) => void = () => {};
    h.consumeDeepLink.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConsume = resolve;
        }),
    );

    const opened: string[] = [];
    const onOpen = (ev: Event) => opened.push(String((ev as CustomEvent).detail));
    window.addEventListener('training-open-tab', onOpen);
    try {
      render(<App />);
      await waitFor(() => expect(h.listeners.size).toBe(1));
      await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

      const launch = { target: 'training_run', dayIndex: 1, exercise: '', summaryPeriod: '' };
      await act(async () => {
        h.emit(launch);
      });
      await waitFor(() => expect(opened).toEqual(['runtime']));

      await act(async () => {
        resolveConsume(launch);
        await Promise.resolve();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(opened).toEqual(['runtime']);
      await waitFor(() => expect(h.syncAllWidgets).toHaveBeenCalledTimes(1));
    } finally {
      window.removeEventListener('training-open-tab', onOpen);
    }
  });

  it('live-событие settings открывает «Профиль → Настройки»', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    await act(async () => {
      h.emit({ target: 'settings', dayIndex: -1, exercise: '', summaryPeriod: '' });
    });

    await waitFor(() => expect(document.querySelector('[data-desktop-shell="profile"]')).not.toBeNull());
    await waitFor(() =>
      expect(document.querySelector('[data-profile-section="settings"][aria-selected="true"]')).not.toBeNull(),
    );
    expect(document.querySelector('[data-desktop-shell="notes"]')).toBeNull();
    expect(h.syncAllWidgets).not.toHaveBeenCalled();
  });

  it('live-событие reminder (алиас notes) открывает «Заметки», reminderId не мешает навигации', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    await act(async () => {
      h.emit({ target: 'reminder', dayIndex: -1, exercise: '', summaryPeriod: '', reminderId: 42 });
    });

    await waitFor(() => expect(document.querySelector('[data-desktop-shell="notes"]')).not.toBeNull());
    expect(document.querySelector('[data-desktop-shell="profile"]')).toBeNull();
  });

  it('live-события risks/pharma/health открывают хабы (лендинг и HealthHub)', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    await act(async () => {
      h.emit({ target: 'risks', dayIndex: -1, exercise: '', summaryPeriod: '' });
    });
    await waitFor(() => expect(document.querySelector('[data-testid="hub-landing"][data-tab="risks"]')).not.toBeNull());
    expect(getActiveTab(getWorkspaceState())?.route.tab).toBe('risks');

    await act(async () => {
      h.emit({ target: 'pharma', dayIndex: -1, exercise: '', summaryPeriod: '' });
    });
    await waitFor(() =>
      expect(document.querySelector('[data-testid="hub-landing"][data-tab="pharma"]')).not.toBeNull(),
    );
    expect(getActiveTab(getWorkspaceState())?.route.tab).toBe('pharma');

    await act(async () => {
      h.emit({ target: 'health', dayIndex: -1, exercise: '', summaryPeriod: '' });
    });
    await waitFor(() => expect(document.querySelector('[data-testid="screen-health"]')).not.toBeNull());
    expect(getActiveTab(getWorkspaceState())?.route.tab).toBe('health');
    expect(h.syncAllWidgets).not.toHaveBeenCalled();
  });

  it('live-события profile/journal/coach/articles/marketplace открывают свои экраны', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    const cases: Array<[string, string]> = [
      ['profile', 'profile'],
      ['journal', 'journal'],
      ['coach', 'coach'],
      ['articles', 'articles'],
      ['marketplace', 'marketplace'],
    ];
    for (const [target, section] of cases) {
      await act(async () => {
        h.emit({ target, dayIndex: -1, exercise: '', summaryPeriod: '' });
      });
      await waitFor(() => expect(document.querySelector(`[data-desktop-shell="${section}"]`)).not.toBeNull());
      expect(getActiveTab(getWorkspaceState())?.route.tab).toBe(target);
    }
    expect(h.syncAllWidgets).not.toHaveBeenCalled();
  });

  it('live-событие note&id открывает «Заметки» с фокусом заметки (subTab note:<id>)', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    await act(async () => {
      h.emit({
        target: 'note',
        dayIndex: -1,
        exercise: '',
        summaryPeriod: '',
        noteId: 'n_20261231123045_1',
      });
    });
    await waitFor(() => expect(document.querySelector('[data-desktop-shell="notes"]')).not.toBeNull());
    expect(getActiveTab(getWorkspaceState())?.route.subTab).toBe('note:n_20261231123045_1');
  });

  it('live-событие quick&text шлёт he:desktop-quick-capture с текстом и не навигирует', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    const events: Array<{ text?: string }> = [];
    const onQuick = (ev: Event) => events.push(((ev as CustomEvent).detail as { text?: string }) || {});
    window.addEventListener('he:desktop-quick-capture', onQuick);
    try {
      await act(async () => {
        h.emit({ target: 'quick', dayIndex: -1, exercise: '', summaryPeriod: '', quickText: '  вес\t82 \n' });
      });
      await waitFor(() => expect(events).toEqual([{ text: 'вес 82' }]));
      expect(getActiveTab(getWorkspaceState())?.route.tab).toBe('home');
    } finally {
      window.removeEventListener('he:desktop-quick-capture', onQuick);
    }
  });

  it('live-событие workspace&id шлёт he:desktop-open-workspace с id пресета и не навигирует', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));

    const events: Array<{ id?: string }> = [];
    const onWorkspace = (ev: Event) => events.push(((ev as CustomEvent).detail as { id?: string }) || {});
    window.addEventListener('he:desktop-open-workspace', onWorkspace);
    try {
      await act(async () => {
        h.emit({ target: 'workspace', dayIndex: -1, exercise: '', summaryPeriod: '', workspaceId: 'ws-abc123' });
      });
      await waitFor(() => expect(events).toEqual([{ id: 'ws-abc123' }]));
      expect(getActiveTab(getWorkspaceState())?.route.tab).toBe('home');

      // workspace без id — событие не отправляется (нечего открывать).
      await act(async () => {
        h.emit({ target: 'workspace', dayIndex: 0, exercise: '', summaryPeriod: '' });
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(events).toEqual([{ id: 'ws-abc123' }]);
    } finally {
      window.removeEventListener('he:desktop-open-workspace', onWorkspace);
    }
  });

  it('live-событие start открывает новую вкладку «Старт» в рабочем пространстве', async () => {
    render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    await waitFor(() => expect(h.consumeDeepLink).toHaveBeenCalledTimes(1));
    const before = Object.keys(getWorkspaceState().tabs).length;

    await act(async () => {
      h.emit({ target: 'start', dayIndex: -1, exercise: '', summaryPeriod: '' });
    });
    await waitFor(() => expect(getActiveTab(getWorkspaceState())?.route.tab).toBe('start'));
    expect(Object.keys(getWorkspaceState().tabs).length).toBe(before + 1);
  });

  it('размонтирование снимает подписку onDeepLink', async () => {
    const { unmount } = render(<App />);
    await waitFor(() => expect(h.listeners.size).toBe(1));
    unmount();
    expect(h.listeners.size).toBe(0);
  });
});
