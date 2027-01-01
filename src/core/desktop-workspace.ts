/**
 * desktop-workspace.ts — чистая модель рабочих вкладок Windows-оболочки
 * («Precision Glass Workspace», мастер-план §11.4).
 *
 * Состояние полностью сериализуемо (localStorage `he_desktop_workspace_v1`),
 * не зависит от React/DOM и покрыто unit-тестами. Каждая вкладка хранит свой
 * маршрут (tab + subTab), собственную историю назад/вперёд и nonce для
 * принудительного перемонтирования при повторном переходе на тот же экран.
 *
 * Панели:
 *  - `p1` — основная панель (всегда есть хотя бы одна вкладка);
 *  - `p2` — вторая панель сплита (null, если сплит выключен).
 * Вкладки живут в pane.tabIds; одна и та же вкладка не может быть в двух панелях.
 */

import type { WorkspacePreset } from './desktop-workspaces';

export type WorkspaceSection =
  | 'home'
  | 'training'
  | 'nutrition'
  | 'labs'
  | 'risks'
  | 'pharma'
  | 'support'
  | 'profile'
  | 'notes'
  | 'calendar'
  | 'journal'
  | 'coach'
  | 'articles'
  | 'marketplace'
  | 'health'
  | 'start';

export const WORKSPACE_SECTIONS: readonly WorkspaceSection[] = [
  'home',
  'training',
  'nutrition',
  'labs',
  'risks',
  'pharma',
  'support',
  'profile',
  'notes',
  'calendar',
  'journal',
  'coach',
  'articles',
  'marketplace',
  'health',
  'start',
];

export const START_SECTION: WorkspaceSection = 'start';
export const WORKSPACE_VERSION = 1;
export const WORKSPACE_STORAGE_KEY = 'he_desktop_workspace_v1';
export const WORKSPACE_MAX_TABS = 20;
export const WORKSPACE_CLOSED_LIMIT = 20;
export const WORKSPACE_RECENT_LIMIT = 8;
export const WORKSPACE_FAVORITES_LIMIT = 12;
export const WORKSPACE_SPLIT_MIN = 0.2;
export const WORKSPACE_SPLIT_MAX = 0.8;
export const WORKSPACE_SPLIT_DEFAULT = 0.5;

export type WorkspacePaneId = 'p1' | 'p2';

export interface WorkspaceRoute {
  tab: WorkspaceSection;
  subTab: string | null;
}

export interface WorkspaceTab {
  id: string;
  route: WorkspaceRoute;
  history: WorkspaceRoute[];
  historyIndex: number;
  title: string;
  pinned: boolean;
  closable: boolean;
  preview: boolean;
  dirty: boolean;
  nonce: number;
}

export interface WorkspacePaneState {
  id: WorkspacePaneId;
  tabIds: string[];
  activeTabId: string | null;
}

export interface ClosedWorkspaceTab {
  route: WorkspaceRoute;
  title: string;
  pinned: boolean;
  preview: boolean;
}

export interface WorkspaceState {
  version: number;
  tabs: Record<string, WorkspaceTab>;
  panes: {
    p1: WorkspacePaneState;
    p2: WorkspacePaneState | null;
  };
  activePane: WorkspacePaneId;
  splitRatio: number;
  recent: WorkspaceRoute[];
  favorites: WorkspaceRoute[];
  closed: ClosedWorkspaceTab[];
  updatedAt: number;
}

export const SECTION_LABELS_RU: Record<WorkspaceSection, string> = {
  home: 'Главная',
  training: 'Тренинг',
  nutrition: 'Питание',
  labs: 'Анализы',
  risks: 'Риски',
  pharma: 'Фарма',
  support: 'БАДы',
  profile: 'Профиль',
  notes: 'Заметки',
  calendar: 'Календарь',
  journal: 'Журнал',
  coach: 'AI-коуч',
  articles: 'Статьи',
  marketplace: 'Магазин',
  health: 'Здоровье',
  start: 'Старт',
};

export const SECTION_LABELS_EN: Record<WorkspaceSection, string> = {
  home: 'Home',
  training: 'Training',
  nutrition: 'Nutrition',
  labs: 'Labs',
  risks: 'Risks',
  pharma: 'Pharma',
  support: 'Stack',
  profile: 'Profile',
  notes: 'Notes',
  calendar: 'Calendar',
  journal: 'Journal',
  coach: 'AI Coach',
  articles: 'Articles',
  marketplace: 'Store',
  health: 'Health',
  start: 'Start',
};

export function isWorkspaceSection(value: unknown): value is WorkspaceSection {
  return typeof value === 'string' && (WORKSPACE_SECTIONS as readonly string[]).includes(value);
}

export function sectionLabel(section: WorkspaceSection, locale: 'ru' | 'en' = 'ru'): string {
  const map = locale === 'en' ? SECTION_LABELS_EN : SECTION_LABELS_RU;
  return map[section] || SECTION_LABELS_RU.home;
}

export function normalizeRoute(input: unknown): WorkspaceRoute {
  if (!input || typeof input !== 'object') return { tab: 'home', subTab: null };
  const source = input as { tab?: unknown; subTab?: unknown };
  const tab = isWorkspaceSection(source.tab) ? source.tab : 'home';
  const rawSub = typeof source.subTab === 'string' ? source.subTab.trim() : '';
  const subTab = tab === START_SECTION ? null : rawSub ? rawSub.slice(0, 200) : null;
  return { tab, subTab };
}

export function routeKey(route: WorkspaceRoute): string {
  return `${route.tab}|${route.subTab ?? ''}`;
}

export function routesEqual(a: WorkspaceRoute, b: WorkspaceRoute): boolean {
  return a.tab === b.tab && (a.subTab ?? null) === (b.subTab ?? null);
}

export function routeTitle(route: WorkspaceRoute, locale: 'ru' | 'en' = 'ru', explicitTitle?: string): string {
  const custom = typeof explicitTitle === 'string' ? explicitTitle.trim() : '';
  if (custom) return custom.slice(0, 80);
  return sectionLabel(route.tab, locale);
}

function pushRecent(state: WorkspaceState, route: WorkspaceRoute): WorkspaceRoute[] {
  if (route.tab === START_SECTION) return state.recent;
  const key = routeKey(route);
  const next = [route, ...state.recent.filter((item) => routeKey(item) !== key)];
  return next.slice(0, WORKSPACE_RECENT_LIMIT);
}

function nextTabId(tabs: Record<string, WorkspaceTab>): string {
  let n = 1;
  while (tabs[`tab-${n}`]) n += 1;
  return `tab-${n}`;
}

function makeTab(
  id: string,
  route: WorkspaceRoute,
  options: {
    title?: string;
    pinned?: boolean;
    closable?: boolean;
    preview?: boolean;
    dirty?: boolean;
    locale?: 'ru' | 'en';
  } = {},
): WorkspaceTab {
  return {
    id,
    route,
    history: [route],
    historyIndex: 0,
    title: routeTitle(route, options.locale || 'ru', options.title),
    pinned: options.pinned === true,
    closable: options.closable !== false,
    preview: options.preview === true,
    dirty: options.dirty === true,
    nonce: 0,
  };
}

function clampSplitRatio(ratio: unknown): number {
  const n = Number(ratio);
  if (!Number.isFinite(n)) return WORKSPACE_SPLIT_DEFAULT;
  const clamped = Math.min(WORKSPACE_SPLIT_MAX, Math.max(WORKSPACE_SPLIT_MIN, n));
  return Math.round(clamped * 1000) / 1000;
}

export function createInitialWorkspace(now: number = Date.now()): WorkspaceState {
  const homeRoute: WorkspaceRoute = { tab: 'home', subTab: null };
  const home = makeTab('tab-1', homeRoute, { pinned: true, closable: false });
  return {
    version: WORKSPACE_VERSION,
    tabs: { [home.id]: home },
    panes: {
      p1: { id: 'p1', tabIds: [home.id], activeTabId: home.id },
      p2: null,
    },
    activePane: 'p1',
    splitRatio: WORKSPACE_SPLIT_DEFAULT,
    recent: [],
    favorites: [],
    closed: [],
    updatedAt: now,
  };
}

function touch(state: WorkspaceState, patch: Partial<WorkspaceState>): WorkspaceState {
  return { ...state, ...patch, updatedAt: Date.now() };
}

export function getPaneForTab(state: WorkspaceState, tabId: string): WorkspacePaneId | null {
  if (state.panes.p1.tabIds.includes(tabId)) return 'p1';
  if (state.panes.p2 && state.panes.p2.tabIds.includes(tabId)) return 'p2';
  return null;
}

export function getActiveTab(state: WorkspaceState, paneId: WorkspacePaneId = state.activePane): WorkspaceTab | null {
  const pane = paneId === 'p2' ? state.panes.p2 : state.panes.p1;
  if (!pane || !pane.activeTabId) return null;
  return state.tabs[pane.activeTabId] || null;
}

export function getPane(state: WorkspaceState, paneId: WorkspacePaneId): WorkspacePaneState | null {
  return paneId === 'p2' ? state.panes.p2 : state.panes.p1;
}

function ensureSecondaryPane(state: WorkspaceState): WorkspaceState {
  if (state.panes.p2) return state;
  return touch(state, { panes: { ...state.panes, p2: { id: 'p2', tabIds: [], activeTabId: null } } });
}

function removeTabFromPanes(state: WorkspaceState, tabId: string): WorkspaceState {
  const p1 = { ...state.panes.p1, tabIds: state.panes.p1.tabIds.filter((id) => id !== tabId) };
  if (p1.activeTabId === tabId) p1.activeTabId = p1.tabIds[p1.tabIds.length - 1] ?? null;
  let p2 = state.panes.p2;
  if (p2) {
    const nextP2 = { ...p2, tabIds: p2.tabIds.filter((id) => id !== tabId) };
    if (nextP2.activeTabId === tabId) nextP2.activeTabId = nextP2.tabIds[nextP2.tabIds.length - 1] ?? null;
    p2 = nextP2.tabIds.length > 0 ? nextP2 : null;
  }
  return touch(state, { panes: { p1, p2 } });
}

/** Держит лимит вкладок: при переполнении закрывает самую старую не-pinned и неактивную. */
function enforceTabLimit(state: WorkspaceState, protectTabId?: string): WorkspaceState {
  let current = state;
  let guard = 0;
  while (Object.keys(current.tabs).length > WORKSPACE_MAX_TABS && guard < WORKSPACE_MAX_TABS) {
    guard += 1;
    const activeIds = new Set<string>();
    const p1Active = current.panes.p1.activeTabId;
    const p2Active = current.panes.p2?.activeTabId;
    if (p1Active) activeIds.add(p1Active);
    if (p2Active) activeIds.add(p2Active);
    const candidates = Object.values(current.tabs)
      .filter((tab) => !tab.pinned && !tab.dirty && tab.id !== protectTabId && !activeIds.has(tab.id))
      .sort((a, b) => {
        if (a.preview !== b.preview) return a.preview ? -1 : 1;
        if (a.id === 'tab-1' || b.id === 'tab-1') return a.id === 'tab-1' ? -1 : 1;
        return a.id.localeCompare(b.id, undefined, { numeric: true });
      });
    const victim = candidates[0];
    if (!victim) break;
    const next = closeTabInternal(current, victim.id, true);
    if (next === current) break;
    current = next;
  }
  return current;
}

export interface OpenRouteOptions {
  newTab?: boolean;
  preview?: boolean;
  pane?: WorkspacePaneId;
  title?: string;
  activate?: boolean;
  locale?: 'ru' | 'en';
}

/**
 * Открывает раздел: singleton-вкладка раздела фокусируется (и навигируется
 * в её истории), либо создаётся новая вкладка. `start` всегда открывается
 * новой вкладкой. Preview-вкладка переиспользует существующую preview.
 */
export function openRoute(
  state: WorkspaceState,
  input: WorkspaceRoute,
  options: OpenRouteOptions = {},
): WorkspaceState {
  const route = normalizeRoute(input);
  const paneId: WorkspacePaneId =
    options.pane === 'p2' && state.panes.p2 ? 'p2' : options.pane === 'p2' ? 'p2' : state.activePane;
  let base = paneId === 'p2' && !state.panes.p2 ? ensureSecondaryPane(state) : state;
  const activate = options.activate !== false;

  if (route.tab !== START_SECTION && !options.newTab) {
    const existing = Object.values(base.tabs).find((tab) => tab.route.tab === route.tab);
    if (existing) {
      const ownerPane = getPaneForTab(base, existing.id) || 'p1';
      base = navigateInTab(base, existing.id, route, { title: options.title, locale: options.locale });
      const pane = ownerPane === 'p2' ? base.panes.p2 : base.panes.p1;
      if (pane) {
        const panes = {
          p1: ownerPane === 'p1' ? { ...base.panes.p1, activeTabId: existing.id } : base.panes.p1,
          p2: ownerPane === 'p2' && base.panes.p2 ? { ...base.panes.p2, activeTabId: existing.id } : base.panes.p2,
        };
        base = touch(base, { panes, activePane: activate ? ownerPane : base.activePane });
      }
      return base;
    }
  }

  const targetPane = paneId === 'p2' && base.panes.p2 ? base.panes.p2 : base.panes.p1;

  if (options.preview && route.tab !== START_SECTION) {
    const existingPreviewId = targetPane.tabIds.find((id) => {
      const tab = base.tabs[id];
      return tab && tab.preview && !tab.pinned && !tab.dirty;
    });
    if (existingPreviewId) {
      const replaced = makeTab(existingPreviewId, route, {
        title: options.title,
        preview: true,
        closable: true,
        locale: options.locale,
      });
      const nextPane: WorkspacePaneState = {
        ...targetPane,
        activeTabId: activate ? existingPreviewId : targetPane.activeTabId,
      };
      const panes = {
        p1: paneId === 'p1' ? nextPane : base.panes.p1,
        p2: paneId === 'p2' ? nextPane : base.panes.p2,
      };
      return touch(base, {
        tabs: { ...base.tabs, [existingPreviewId]: replaced },
        panes,
        activePane: activate ? paneId : base.activePane,
        recent: pushRecent(base, route),
      });
    }
  }

  const id = nextTabId(base.tabs);
  const tab = makeTab(id, route, {
    title: options.title,
    preview: options.preview === true,
    closable: true,
    locale: options.locale,
  });
  const withTab = touch(base, {
    tabs: { ...base.tabs, [id]: tab },
    recent: pushRecent(base, route),
  });
  const pane = paneId === 'p2' ? withTab.panes.p2 : withTab.panes.p1;
  if (!pane) return withTab;
  const nextPane: WorkspacePaneState = {
    ...pane,
    tabIds: [...pane.tabIds, id],
    activeTabId: activate ? id : pane.activeTabId,
  };
  const panes = {
    p1: paneId === 'p1' ? nextPane : withTab.panes.p1,
    p2: paneId === 'p2' ? nextPane : withTab.panes.p2,
  };
  return enforceTabLimit(touch(withTab, { panes, activePane: activate ? paneId : withTab.activePane }), id);
}

/** Новая вкладка «Старт» (Ctrl+T) — всегда новая, не singleton. */
export function newStartTab(
  state: WorkspaceState,
  paneId: WorkspacePaneId = state.activePane,
  locale: 'ru' | 'en' = 'ru',
): WorkspaceState {
  let base = paneId === 'p2' && !state.panes.p2 ? ensureSecondaryPane(state) : state;
  const id = nextTabId(base.tabs);
  const route: WorkspaceRoute = { tab: START_SECTION, subTab: null };
  const tab = makeTab(id, route, { locale, closable: true });
  base = touch(base, { tabs: { ...base.tabs, [id]: tab } });
  const pane = paneId === 'p2' ? base.panes.p2 : base.panes.p1;
  if (!pane) return base;
  const nextPane: WorkspacePaneState = { ...pane, tabIds: [...pane.tabIds, id], activeTabId: id };
  const panes = {
    p1: paneId === 'p1' ? nextPane : base.panes.p1,
    p2: paneId === 'p2' ? nextPane : base.panes.p2,
  };
  return enforceTabLimit(touch(base, { panes, activePane: paneId }), id);
}

export function activateTab(state: WorkspaceState, tabId: string): WorkspaceState {
  const paneId = getPaneForTab(state, tabId);
  if (!paneId) return state;
  const pane = paneId === 'p2' && state.panes.p2 ? state.panes.p2 : state.panes.p1;
  if (pane.activeTabId === tabId && state.activePane === paneId) return state;
  const nextPane: WorkspacePaneState = { ...pane, activeTabId: tabId };
  return touch(state, {
    panes: {
      p1: paneId === 'p1' ? nextPane : state.panes.p1,
      p2: paneId === 'p2' ? nextPane : state.panes.p2,
    },
    activePane: paneId,
    recent: state.tabs[tabId] ? pushRecent(state, state.tabs[tabId].route) : state.recent,
  });
}

export function activatePane(state: WorkspaceState, paneId: WorkspacePaneId): WorkspaceState {
  if (paneId === 'p2' && !state.panes.p2) return state;
  if (state.activePane === paneId) return state;
  return touch(state, { activePane: paneId });
}

export interface NavigateTabOptions {
  title?: string;
  locale?: 'ru' | 'en';
  remount?: boolean;
}

export function navigateInTab(
  state: WorkspaceState,
  tabId: string,
  input: WorkspaceRoute,
  options: NavigateTabOptions = {},
): WorkspaceState {
  const tab = state.tabs[tabId];
  const paneId = getPaneForTab(state, tabId);
  if (!tab || !paneId) return state;
  const route = normalizeRoute(input);
  // Корневые вкладки (Главная/Старт, closable:false) не переписываются:
  // переход с них открывает/фокусирует singleton-вкладку раздела — инвариант
  // «Главная всегда pinned home» сохраняется даже при переходах из настроек,
  // палитры, «Старта» и «Недавних».
  const rootSection =
    tab.route.tab === 'start' ? 'start' : tab.route.tab === 'home' || tab.closable === false ? 'home' : null;
  if (rootSection) {
    if (route.tab === rootSection) {
      if (routesEqual(tab.route, route) && options.remount !== false) {
        return touch(state, { tabs: { ...state.tabs, [tabId]: { ...tab, nonce: tab.nonce + 1 } } });
      }
      return activateTab(state, tabId);
    }
    return openRoute(state, route, { title: options.title, locale: options.locale });
  }
  let nextTab: WorkspaceTab;
  if (routesEqual(tab.route, route)) {
    if (options.remount === false) return activateTab(state, tabId);
    nextTab = { ...tab, nonce: tab.nonce + 1 };
  } else {
    const history = tab.history.slice(0, tab.historyIndex + 1);
    history.push(route);
    const trimmed = history.length > 50 ? history.slice(history.length - 50) : history;
    nextTab = {
      ...tab,
      route,
      history: trimmed,
      historyIndex: trimmed.length - 1,
      title: routeTitle(route, options.locale || 'ru', options.title),
    };
  }
  const tabs = { ...state.tabs, [tabId]: nextTab };
  const pane = paneId === 'p2' && state.panes.p2 ? state.panes.p2 : state.panes.p1;
  const nextPane: WorkspacePaneState = { ...pane, activeTabId: tabId };
  return touch(state, {
    tabs,
    panes: {
      p1: paneId === 'p1' ? nextPane : state.panes.p1,
      p2: paneId === 'p2' ? nextPane : state.panes.p2,
    },
    activePane: paneId,
    recent: pushRecent(state, route),
  });
}

function stepHistory(state: WorkspaceState, tabId: string, delta: number, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
  const tab = state.tabs[tabId];
  if (!tab) return state;
  const index = tab.historyIndex + delta;
  if (index < 0 || index >= tab.history.length) return state;
  const route = tab.history[index];
  const nextTab: WorkspaceTab = {
    ...tab,
    route,
    historyIndex: index,
    title: routeTitle(route, locale),
    nonce: tab.nonce + 1,
  };
  const tabs = { ...state.tabs, [tabId]: nextTab };
  const paneId = getPaneForTab(state, tabId);
  if (!paneId) return touch(state, { tabs, recent: pushRecent(state, route) });
  const pane = paneId === 'p2' && state.panes.p2 ? state.panes.p2 : state.panes.p1;
  const nextPane: WorkspacePaneState = { ...pane, activeTabId: tabId };
  return touch(state, {
    tabs,
    panes: {
      p1: paneId === 'p1' ? nextPane : state.panes.p1,
      p2: paneId === 'p2' ? nextPane : state.panes.p2,
    },
    activePane: paneId,
    recent: pushRecent(state, route),
  });
}

export function backInTab(state: WorkspaceState, tabId: string, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
  return stepHistory(state, tabId, -1, locale);
}

export function forwardInTab(state: WorkspaceState, tabId: string, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
  return stepHistory(state, tabId, 1, locale);
}

export function tabCanBack(state: WorkspaceState, tabId: string): boolean {
  const tab = state.tabs[tabId];
  return Boolean(tab && tab.historyIndex > 0);
}

export function tabCanForward(state: WorkspaceState, tabId: string): boolean {
  const tab = state.tabs[tabId];
  return Boolean(tab && tab.historyIndex < tab.history.length - 1);
}

export function setTabTitle(state: WorkspaceState, tabId: string, title: string): WorkspaceState {
  const tab = state.tabs[tabId];
  const clean = String(title || '')
    .trim()
    .slice(0, 80);
  if (!tab || !clean || tab.title === clean) return state;
  return touch(state, { tabs: { ...state.tabs, [tabId]: { ...tab, title: clean } } });
}

export function setTabDirty(state: WorkspaceState, tabId: string, dirty: boolean): WorkspaceState {
  const tab = state.tabs[tabId];
  if (!tab || tab.dirty === dirty) return state;
  const nextTab: WorkspaceTab = { ...tab, dirty, preview: dirty ? false : tab.preview };
  return touch(state, { tabs: { ...state.tabs, [tabId]: nextTab } });
}

/**
 * Пометить существующую вкладку как preview (временную): в панели остаётся
 * только одна preview-вкладка, закреплённые/dirty/«Главная» не становятся
 * preview. Используется контекстом экранов (DesktopWorkspaceRenderContext.preview).
 */
export function markTabPreview(state: WorkspaceState, tabId: string): WorkspaceState {
  const tab = state.tabs[tabId];
  if (!tab || tab.pinned || tab.dirty || tab.preview || tab.route.tab === 'home') return state;
  const paneId = getPaneForTab(state, tabId);
  if (!paneId) return state;
  const pane = paneId === 'p2' ? state.panes.p2 : state.panes.p1;
  if (!pane) return state;
  const tabs: Record<string, WorkspaceTab> = { ...state.tabs };
  let changed = false;
  for (const id of pane.tabIds) {
    const item = tabs[id];
    if (!item || id === tabId) continue;
    if (item.preview) {
      tabs[id] = { ...item, preview: false };
      changed = true;
    }
  }
  tabs[tabId] = { ...tab, preview: true };
  if (!changed && tab.preview) return state;
  return touch(state, { tabs });
}

/**
 * «Начать с Главной» после аварийного закрытия: оставить только домашнюю
 * вкладку в основной панели, закрыть сплит и лишние вкладки.
 */
export function closeAllExceptHome(state: WorkspaceState): WorkspaceState {
  const home = Object.values(state.tabs).find((tab) => tab.route.tab === 'home');
  if (!home) return state;
  const p1 = state.panes.p1;
  if (p1.tabIds.length === 1 && p1.tabIds[0] === home.id && p1.activeTabId === home.id && !state.panes.p2) {
    return state;
  }
  const homeTab: WorkspaceTab = { ...home, preview: false, dirty: false };
  return touch(state, {
    tabs: { [homeTab.id]: homeTab },
    panes: {
      p1: { id: 'p1', tabIds: [homeTab.id], activeTabId: homeTab.id },
      p2: null,
    },
    activePane: 'p1',
  });
}

export function togglePinTab(state: WorkspaceState, tabId: string): WorkspaceState {
  const tab = state.tabs[tabId];
  if (!tab) return state;
  if (tab.id === 'tab-1' || tab.route.tab === 'home') return state;
  return touch(state, { tabs: { ...state.tabs, [tabId]: { ...tab, pinned: !tab.pinned } } });
}

export interface CloseTabOptions {
  force?: boolean;
}

function closeTabInternal(state: WorkspaceState, tabId: string, force: boolean): WorkspaceState {
  const tab = state.tabs[tabId];
  const paneId = getPaneForTab(state, tabId);
  if (!tab || !paneId) return state;
  if (tab.pinned && !force) return state;

  const closed: ClosedWorkspaceTab[] = [
    ...state.closed,
    { route: tab.route, title: tab.title, pinned: tab.pinned, preview: tab.preview },
  ].slice(-WORKSPACE_CLOSED_LIMIT);

  const tabs = { ...state.tabs };
  delete tabs[tabId];

  const pane = paneId === 'p2' && state.panes.p2 ? state.panes.p2 : state.panes.p1;
  const index = pane.tabIds.indexOf(tabId);
  const remaining = pane.tabIds.filter((id) => id !== tabId);
  let nextPane: WorkspacePaneState | null = remaining.length
    ? {
        ...pane,
        tabIds: remaining,
        activeTabId:
          pane.activeTabId === tabId
            ? // Сначала соседняя левая вкладка, иначе правая (§11.4.1).
              (remaining[index - 1] ?? remaining[index] ?? remaining[remaining.length - 1])
            : pane.activeTabId,
      }
    : null;

  let p1 = state.panes.p1;
  let p2 = state.panes.p2;
  let activePane: WorkspacePaneId = state.activePane;

  if (paneId === 'p2') {
    p2 = nextPane;
    if (!p2 && activePane === 'p2') activePane = 'p1';
  } else {
    if (nextPane) {
      p1 = nextPane;
    } else if (p2) {
      // Основная панель опустела, а вторая есть — повышаем вторую до основной.
      p1 = { ...p2, id: 'p1' };
      p2 = null;
      activePane = 'p1';
    } else {
      const home = makeTab(nextTabId(tabs), { tab: 'home', subTab: null }, { pinned: true, closable: false });
      tabs[home.id] = home;
      p1 = { id: 'p1', tabIds: [home.id], activeTabId: home.id };
      activePane = 'p1';
    }
  }

  return touch(state, {
    tabs,
    panes: { p1, p2 },
    activePane,
    closed,
  });
}

export function closeTab(state: WorkspaceState, tabId: string, options: CloseTabOptions = {}): WorkspaceState {
  const tab = state.tabs[tabId];
  if (!tab) return state;
  if (!options.force && (tab.closable === false || (tabId === 'tab-1' && tab.route.tab === 'home'))) return state;
  return closeTabInternal(state, tabId, options.force === true);
}

export function closeOtherTabs(state: WorkspaceState, tabId: string): WorkspaceState {
  if (!state.tabs[tabId]) return state;
  let next = state;
  for (const id of Object.keys(next.tabs)) {
    if (id === tabId) continue;
    const tab = next.tabs[id];
    if (!tab || tab.pinned) continue;
    next = closeTabInternal(next, id, true);
  }
  return activateTab(next, tabId);
}

export function closeTabsToRight(state: WorkspaceState, tabId: string): WorkspaceState {
  const paneId = getPaneForTab(state, tabId);
  if (!paneId) return state;
  let next = state;
  const pane = paneId === 'p2' ? next.panes.p2 : next.panes.p1;
  if (!pane) return state;
  const index = pane.tabIds.indexOf(tabId);
  if (index < 0) return state;
  const toClose = pane.tabIds.slice(index + 1).filter((id) => !next.tabs[id]?.pinned);
  for (const id of toClose) next = closeTabInternal(next, id, true);
  return next;
}

export function reopenClosedTab(state: WorkspaceState, paneId: WorkspacePaneId = state.activePane): WorkspaceState {
  const entry = state.closed[state.closed.length - 1];
  if (!entry) return state;
  const route = normalizeRoute(entry.route);
  const tabs = state.tabs;
  const id = nextTabId(tabs);
  const tab = makeTab(id, route, { title: entry.title, preview: entry.preview, closable: true });
  const closed = state.closed.slice(0, -1);
  let next = touch(state, { tabs: { ...tabs, [id]: tab }, closed });
  let targetPane: WorkspacePaneId = paneId;
  if (targetPane === 'p2' && !next.panes.p2) {
    next = ensureSecondaryPane(next);
  }
  if (targetPane === 'p2' && !next.panes.p2) targetPane = 'p1';
  const pane = targetPane === 'p2' && next.panes.p2 ? next.panes.p2 : next.panes.p1;
  const nextPane: WorkspacePaneState = { ...pane, tabIds: [...pane.tabIds, id], activeTabId: id };
  const panes = {
    p1: targetPane === 'p1' ? nextPane : next.panes.p1,
    p2: targetPane === 'p2' ? nextPane : next.panes.p2,
  };
  return enforceTabLimit(touch(next, { panes, activePane: targetPane }), id);
}

export type ReorderPosition = 'before' | 'after';

export function reorderTab(
  state: WorkspaceState,
  tabId: string,
  targetTabId: string,
  position: ReorderPosition = 'before',
): WorkspaceState {
  if (tabId === targetTabId) return state;
  const paneId = getPaneForTab(state, tabId);
  const targetPaneId = getPaneForTab(state, targetTabId);
  if (!paneId || paneId !== targetPaneId) return state;
  const pane = paneId === 'p2' && state.panes.p2 ? state.panes.p2 : state.panes.p1;
  const ids = pane.tabIds.filter((id) => id !== tabId);
  const targetIndex = ids.indexOf(targetTabId);
  if (targetIndex < 0) return state;
  const insertAt = position === 'after' ? targetIndex + 1 : targetIndex;
  ids.splice(insertAt, 0, tabId);
  const nextPane: WorkspacePaneState = { ...pane, tabIds: ids };
  return touch(state, {
    panes: {
      p1: paneId === 'p1' ? nextPane : state.panes.p1,
      p2: paneId === 'p2' ? nextPane : state.panes.p2,
    },
  });
}

export function moveTabToPane(state: WorkspaceState, tabId: string, targetPane: WorkspacePaneId): WorkspaceState {
  const fromPane = getPaneForTab(state, tabId);
  if (!fromPane || fromPane === targetPane) return state;
  const tab = state.tabs[tabId];
  if (!tab) return state;

  let next = state;
  if (targetPane === 'p2' && !next.panes.p2) next = ensureSecondaryPane(next);

  const source = fromPane === 'p2' && next.panes.p2 ? next.panes.p2 : next.panes.p1;
  const remaining = source.tabIds.filter((id) => id !== tabId);
  let p1 = next.panes.p1;
  let p2 = next.panes.p2;

  if (fromPane === 'p1') {
    if (remaining.length === 0) {
      // Не оставляем основную панель пустой — открываем в ней «Старт».
      const startId = nextTabId(next.tabs);
      const startTab = makeTab(startId, { tab: START_SECTION, subTab: null }, { closable: true });
      next = touch(next, { tabs: { ...next.tabs, [startTab.id]: startTab } });
      p1 = { id: 'p1', tabIds: [startId], activeTabId: startId };
    } else {
      p1 = {
        ...source,
        tabIds: remaining,
        activeTabId: source.activeTabId === tabId ? remaining[remaining.length - 1] : source.activeTabId,
      };
    }
  } else if (p2) {
    p2 = remaining.length
      ? {
          ...p2,
          tabIds: remaining,
          activeTabId: p2.activeTabId === tabId ? remaining[remaining.length - 1] : p2.activeTabId,
        }
      : null;
  }

  const target = targetPane === 'p2' && p2 ? p2 : p1;
  const nextTarget: WorkspacePaneState = {
    ...target,
    tabIds: [...target.tabIds, tabId],
    activeTabId: tabId,
  };
  if (targetPane === 'p2') p2 = nextTarget;
  else p1 = nextTarget;

  return touch(next, { panes: { p1, p2 }, activePane: targetPane });
}

function mergeSecondaryIntoPrimary(state: WorkspaceState): WorkspaceState {
  const p2 = state.panes.p2;
  if (!p2) return state;
  const existing = new Set(state.panes.p1.tabIds);
  const moved = p2.tabIds.filter((id) => !existing.has(id) && state.tabs[id]);
  const p1: WorkspacePaneState = {
    ...state.panes.p1,
    tabIds: [...state.panes.p1.tabIds, ...moved],
    activeTabId: p2.activeTabId && state.tabs[p2.activeTabId] ? p2.activeTabId : state.panes.p1.activeTabId,
  };
  return touch(state, { panes: { p1, p2: null }, activePane: 'p1' });
}

/** Ctrl+\\: включить сплит (вторая панель со «Старт») или свернуть его. */
export function toggleSplit(state: WorkspaceState, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
  if (state.panes.p2) return mergeSecondaryIntoPrimary(state);
  const withPane = ensureSecondaryPane(state);
  return newStartTab(withPane, 'p2', locale);
}

export function closeSecondaryPane(state: WorkspaceState): WorkspaceState {
  return mergeSecondaryIntoPrimary(state);
}

export function setSplitRatio(state: WorkspaceState, ratio: number): WorkspaceState {
  if (!Number.isFinite(Number(ratio))) return state;
  const next = clampSplitRatio(ratio);
  if (Math.abs(next - state.splitRatio) < 0.0005) return state;
  return touch(state, { splitRatio: next });
}

export function toggleFavorite(state: WorkspaceState, input: WorkspaceRoute): WorkspaceState {
  const route = normalizeRoute(input);
  const key = routeKey(route);
  const exists = state.favorites.some((item) => routeKey(item) === key);
  const favorites = exists
    ? state.favorites.filter((item) => routeKey(item) !== key)
    : [route, ...state.favorites].slice(0, WORKSPACE_FAVORITES_LIMIT);
  return touch(state, { favorites });
}

export function isFavorite(state: WorkspaceState, input: WorkspaceRoute): boolean {
  const key = routeKey(normalizeRoute(input));
  return state.favorites.some((item) => routeKey(item) === key);
}

function sanitizeRoute(value: unknown): WorkspaceRoute | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as { tab?: unknown; subTab?: unknown };
  if (!isWorkspaceSection(source.tab)) return null;
  const rawSub = typeof source.subTab === 'string' ? source.subTab.trim() : '';
  return { tab: source.tab, subTab: source.tab === START_SECTION || !rawSub ? null : rawSub.slice(0, 200) };
}

/**
 * Компактная версия состояния для записи при QuotaExceeded (§11.4.7): все
 * вкладки панелей (не более 20 — лимит), истории обрезаны до 30 записей,
 * закрытые/недавние/избранное — до разумных пределов.
 */
export function compactWorkspace(state: WorkspaceState): WorkspaceState {
  const tabs: Record<string, WorkspaceTab> = {};
  const ids: string[] = [...state.panes.p1.tabIds, ...(state.panes.p2?.tabIds ?? [])].filter(
    (id, index, list) => Boolean(state.tabs[id]) && list.indexOf(id) === index,
  );
  for (const id of ids.slice(0, WORKSPACE_MAX_TABS)) {
    const tab = state.tabs[id];
    const cut = Math.max(0, tab.history.length - 30);
    const history = cut > 0 ? tab.history.slice(cut) : tab.history;
    tabs[id] = {
      ...tab,
      history,
      historyIndex: Math.max(0, Math.min(history.length - 1, tab.historyIndex - cut)),
    };
  }
  const p1Ids = state.panes.p1.tabIds.filter((id) => tabs[id]);
  const p2Ids = state.panes.p2 ? state.panes.p2.tabIds.filter((id) => tabs[id]) : [];
  const hasHome = Object.values(tabs).some((tab) => tab.route.tab === 'home');
  if (!hasHome) {
    const homeId = nextTabId(tabs);
    const home = makeTab(homeId, { tab: 'home', subTab: null }, { pinned: true, closable: false });
    tabs[homeId] = home;
    p1Ids.unshift(homeId);
  }
  const p1: WorkspacePaneState = {
    id: 'p1',
    tabIds: p1Ids,
    activeTabId:
      state.panes.p1.activeTabId && tabs[state.panes.p1.activeTabId]
        ? state.panes.p1.activeTabId
        : (p1Ids[p1Ids.length - 1] ?? null),
  };
  const p2: WorkspacePaneState | null =
    state.panes.p2 && p2Ids.length > 0
      ? {
          id: 'p2',
          tabIds: p2Ids,
          activeTabId:
            state.panes.p2.activeTabId && tabs[state.panes.p2.activeTabId]
              ? state.panes.p2.activeTabId
              : p2Ids[p2Ids.length - 1],
        }
      : null;
  return {
    ...state,
    tabs,
    panes: { p1, p2 },
    activePane: p2 ? state.activePane : 'p1',
    closed: state.closed.slice(-10),
    recent: state.recent.slice(0, 6),
    favorites: state.favorites.slice(0, 8),
  };
}

/**
 * Открывает рабочее пространство (пресет раскладки, `desktop-workspaces.ts`)
 * в состоянии workspace: вкладки p1/p2 собираются из маршрутов пресета,
 * активная вкладка каждой панели — по `activeIndex`, доля сплита — `ratio`.
 *
 * Инварианты модели сохраняются: закреплённая «Главная» в p1 добавляется
 * первой, если её нет среди маршрутов (и не дублируется, если есть), id
 * вкладок уникальны (`tab-N`), общий лимит WORKSPACE_MAX_TABS, favorites и
 * recent остаются из текущего состояния, closed сбрасывается.
 */
export function openPresetWorkspace(state: WorkspaceState, preset: WorkspacePreset): WorkspaceState {
  const cleanRoute = (value: unknown): WorkspaceRoute | null => {
    if (!value || typeof value !== 'object') return null;
    const raw = value as { tab?: unknown; subTab?: unknown };
    if (!isWorkspaceSection(raw.tab)) return null;
    return normalizeRoute({ tab: raw.tab, subTab: raw.subTab });
  };
  const rawP1 = Array.isArray(preset?.p1?.routes) ? preset.p1.routes : [];
  let p1Routes: WorkspaceRoute[] = rawP1.map(cleanRoute).filter((route): route is WorkspaceRoute => route !== null);
  const rawP1Index = Number(preset?.p1?.activeIndex);
  let p1ActiveIndex = Number.isInteger(rawP1Index) ? rawP1Index : 0;
  p1ActiveIndex = Math.min(Math.max(p1ActiveIndex, 0), Math.max(0, p1Routes.length - 1));
  let prependedHome = false;
  if (!p1Routes.some((route) => route.tab === 'home')) {
    p1Routes = [{ tab: 'home', subTab: null }, ...p1Routes];
    prependedHome = true;
  }
  if (prependedHome && p1Routes.length > 0) p1ActiveIndex += 1;
  p1ActiveIndex = Math.min(Math.max(p1ActiveIndex, 0), Math.max(0, p1Routes.length - 1));

  const tabs: Record<string, WorkspaceTab> = {};
  let budget = WORKSPACE_MAX_TABS;
  const addTab = (route: WorkspaceRoute): string | null => {
    if (budget <= 0) return null;
    const id = nextTabId(tabs);
    const isHome = route.tab === 'home';
    tabs[id] = makeTab(id, route, { pinned: isHome, closable: !isHome });
    budget -= 1;
    return id;
  };

  const p1Ids: string[] = [];
  let p1ActiveId: string | null = null;
  for (let index = 0; index < p1Routes.length; index += 1) {
    const id = addTab(p1Routes[index]);
    if (!id) break;
    p1Ids.push(id);
    if (index === p1ActiveIndex) p1ActiveId = id;
  }
  if (p1Ids.length === 0) {
    const homeId = addTab({ tab: 'home', subTab: null });
    if (homeId) p1Ids.push(homeId);
    p1ActiveId = p1Ids[0] ?? null;
  }
  if (!p1ActiveId) p1ActiveId = p1Ids[p1Ids.length - 1] ?? null;

  let p2: WorkspacePaneState | null = null;
  const rawP2 = Array.isArray(preset?.p2?.routes) ? preset.p2.routes : [];
  const p2Routes = rawP2.map(cleanRoute).filter((route): route is WorkspaceRoute => route !== null);
  if (p2Routes.length > 0 && budget > 0) {
    const rawP2Index = Number(preset?.p2?.activeIndex);
    let p2ActiveIndex = Number.isInteger(rawP2Index) ? rawP2Index : 0;
    p2ActiveIndex = Math.min(Math.max(p2ActiveIndex, 0), p2Routes.length - 1);
    const p2Ids: string[] = [];
    let p2ActiveId: string | null = null;
    for (let index = 0; index < p2Routes.length; index += 1) {
      const id = addTab(p2Routes[index]);
      if (!id) break;
      p2Ids.push(id);
      if (index === p2ActiveIndex) p2ActiveId = id;
    }
    if (p2Ids.length > 0) {
      p2 = {
        id: 'p2',
        tabIds: p2Ids,
        activeTabId: p2ActiveId ?? p2Ids[p2Ids.length - 1],
      };
    }
  }

  const p1: WorkspacePaneState = { id: 'p1', tabIds: p1Ids, activeTabId: p1ActiveId };
  return {
    version: WORKSPACE_VERSION,
    tabs,
    panes: { p1, p2 },
    activePane: 'p1',
    splitRatio: clampSplitRatio(preset?.ratio),
    recent: [...state.recent],
    favorites: [...state.favorites],
    closed: [],
    updatedAt: Date.now(),
  };
}

export function serializeWorkspace(state: WorkspaceState): string {
  return JSON.stringify({ ...state, version: WORKSPACE_VERSION, updatedAt: Date.now() });
}

export function restoreWorkspace(raw: string | null | undefined): WorkspaceState {
  if (typeof raw !== 'string' || !raw.trim()) return createInitialWorkspace();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createInitialWorkspace();
  }
  if (!parsed || typeof parsed !== 'object') return createInitialWorkspace();
  const input = parsed as Record<string, unknown>;
  if (Number(input.version) !== WORKSPACE_VERSION) return createInitialWorkspace();
  const rawTabs = input.tabs && typeof input.tabs === 'object' ? (input.tabs as Record<string, unknown>) : {};
  const tabs: Record<string, WorkspaceTab> = {};

  for (const [id, value] of Object.entries(rawTabs)) {
    if (Object.keys(tabs).length >= WORKSPACE_MAX_TABS) break;
    if (!/^tab-[a-zA-Z0-9_-]{1,40}$/.test(id) || !value || typeof value !== 'object') continue;
    const source = value as Record<string, unknown>;
    const route = sanitizeRoute(source.route);
    if (!route) continue;
    const rawHistory = Array.isArray(source.history) ? source.history : [];
    const allHistory = rawHistory.map(sanitizeRoute).filter((item): item is WorkspaceRoute => item !== null);
    const history = allHistory.slice(-50);
    if (history.length === 0) history.push(route);
    const rawIndex = Number(source.historyIndex);
    let historyIndex = history.length - 1;
    if (Number.isInteger(rawIndex)) {
      // При обрезке истории до 50 записей индекс сдвигается вместе с ней.
      const adjusted = rawIndex - (allHistory.length - history.length);
      historyIndex = Math.min(history.length - 1, Math.max(0, adjusted));
    }
    const title =
      typeof source.title === 'string' && source.title.trim() ? source.title.trim().slice(0, 80) : routeTitle(route);
    tabs[id] = {
      id,
      route: history[historyIndex] || route,
      history,
      historyIndex,
      title,
      pinned: source.pinned === true,
      closable: source.closable !== false,
      preview: source.preview === true && source.dirty !== true,
      dirty: source.dirty === true,
      nonce: Number.isFinite(Number(source.nonce)) ? Math.max(0, Math.floor(Number(source.nonce))) : 0,
    };
  }

  if (Object.keys(tabs).length === 0) return createInitialWorkspace();

  const sanitizePaneIds = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string' || !tabs[item] || seen.has(item)) continue;
      seen.add(item);
      out.push(item);
    }
    return out;
  };

  const rawPanes = input.panes && typeof input.panes === 'object' ? (input.panes as Record<string, unknown>) : {};
  const rawP1 = rawPanes.p1 && typeof rawPanes.p1 === 'object' ? (rawPanes.p1 as Record<string, unknown>) : {};
  const rawP2 = rawPanes.p2 && typeof rawPanes.p2 === 'object' ? (rawPanes.p2 as Record<string, unknown>) : null;

  const used = new Set<string>();
  const takeUnique = (ids: string[]): string[] => {
    const out: string[] = [];
    for (const id of ids) {
      if (used.has(id)) continue;
      used.add(id);
      out.push(id);
    }
    return out;
  };
  let sourceP1 = takeUnique(sanitizePaneIds(rawP1.tabIds));
  let sourceP2 = rawP2 ? takeUnique(sanitizePaneIds(rawP2.tabIds)) : [];

  // Если p1 пуст, но есть p2 — поднимаем p2 в p1 (до распределения сирот).
  if (sourceP1.length === 0 && sourceP2.length > 0) {
    sourceP1 = sourceP2;
    sourceP2 = [];
  }
  const orphanIds = Object.keys(tabs).filter((id) => !used.has(id));
  sourceP1 = [...sourceP1, ...orphanIds];
  if (sourceP1.length === 0) {
    const fallback = Object.values(tabs).find((tab) => tab.route.tab === 'home') || Object.values(tabs)[0];
    if (fallback) sourceP1 = [fallback.id];
  }
  // Удаляем вкладки, не попавшие ни в одну панель (не должно случаться, но защита).
  const keptIds = new Set([...sourceP1, ...sourceP2]);
  const cleanTabs: Record<string, WorkspaceTab> = {};
  for (const id of keptIds) if (tabs[id]) cleanTabs[id] = tabs[id];

  const pickActive = (paneIds: string[], rawActive: unknown): string | null => {
    if (typeof rawActive === 'string' && paneIds.includes(rawActive)) return rawActive;
    return paneIds[paneIds.length - 1] ?? null;
  };

  let p1: WorkspacePaneState = {
    id: 'p1',
    tabIds: sourceP1,
    activeTabId: pickActive(sourceP1, rawP1.activeTabId),
  };
  let p2: WorkspacePaneState | null = sourceP2.length
    ? {
        id: 'p2',
        tabIds: sourceP2,
        activeTabId: pickActive(sourceP2, rawP2?.activeTabId),
      }
    : null;
  if (!p2) p2 = null;
  let activePane: WorkspacePaneId = input.activePane === 'p2' && p2 ? 'p2' : 'p1';

  const dedupeRoutes = (value: unknown, limit: number): WorkspaceRoute[] => {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const out: WorkspaceRoute[] = [];
    for (const item of value) {
      const route = sanitizeRoute(item);
      if (!route) continue;
      const key = routeKey(route);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(route);
      if (out.length >= limit) break;
    }
    return out;
  };

  const closed: ClosedWorkspaceTab[] = [];
  if (Array.isArray(input.closed)) {
    for (const item of input.closed.slice(-WORKSPACE_CLOSED_LIMIT)) {
      if (!item || typeof item !== 'object') continue;
      const source = item as Record<string, unknown>;
      const route = sanitizeRoute(source.route);
      if (!route) continue;
      closed.push({
        route,
        title:
          typeof source.title === 'string' && source.title.trim()
            ? source.title.trim().slice(0, 80)
            : routeTitle(route),
        pinned: source.pinned === true,
        preview: source.preview === true,
      });
    }
  }

  // Гарантируем, что home-вкладка существует и закреплена (не закрывается).
  const hasHome = Object.values(cleanTabs).some((tab) => tab.route.tab === 'home');
  if (!hasHome) {
    const id = nextTabId(cleanTabs);
    const home = makeTab(id, { tab: 'home', subTab: null }, { pinned: true, closable: false });
    cleanTabs[id] = home;
    p1 = { ...p1, tabIds: [id, ...p1.tabIds], activeTabId: p1.activeTabId || id };
  } else {
    for (const tab of Object.values(cleanTabs)) {
      if (tab.route.tab === 'home') {
        tab.pinned = true;
        tab.closable = false;
      }
    }
  }

  // Обрезаем превышение лимита вкладок: сначала хвост p2, затем хвост p1.
  // Закреплённые, главная и активные вкладки не удаляются.
  const protectedIds = new Set<string>([p1.activeTabId, p2?.activeTabId].filter((v): v is string => Boolean(v)));
  const trimPane = (pane: WorkspacePaneState, otherCount: number): WorkspacePaneState => {
    let budget = otherCount + pane.tabIds.length - WORKSPACE_MAX_TABS;
    const ids = [...pane.tabIds];
    for (let i = ids.length - 1; i >= 0 && budget > 0; i -= 1) {
      const id = ids[i];
      const tab = cleanTabs[id];
      if (!tab || tab.pinned || tab.route.tab === 'home' || protectedIds.has(id)) continue;
      ids.splice(i, 1);
      delete cleanTabs[id];
      budget -= 1;
    }
    const activeTabId =
      pane.activeTabId && ids.includes(pane.activeTabId) ? pane.activeTabId : (ids[ids.length - 1] ?? null);
    return { ...pane, tabIds: ids, activeTabId };
  };
  if (p2 && p1.tabIds.length + p2.tabIds.length > WORKSPACE_MAX_TABS) {
    const trimmed = trimPane(p2, p1.tabIds.length);
    p2 = trimmed.tabIds.length > 0 ? trimmed : null;
  }
  if (p1.tabIds.length + (p2?.tabIds.length ?? 0) > WORKSPACE_MAX_TABS) {
    p1 = trimPane(p1, p2?.tabIds.length ?? 0);
  }
  if (!p2 && activePane === 'p2') activePane = 'p1';
  if (p1.activeTabId && !p1.tabIds.includes(p1.activeTabId)) {
    p1 = { ...p1, activeTabId: p1.tabIds[p1.tabIds.length - 1] ?? null };
  }

  const updatedAt = Number(input.updatedAt);
  return {
    version: WORKSPACE_VERSION,
    tabs: cleanTabs,
    panes: { p1, p2 },
    activePane,
    splitRatio: clampSplitRatio(input.splitRatio),
    recent: dedupeRoutes(input.recent, WORKSPACE_RECENT_LIMIT),
    favorites: dedupeRoutes(input.favorites, WORKSPACE_FAVORITES_LIMIT),
    closed,
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? Math.floor(updatedAt) : Date.now(),
  };
}
