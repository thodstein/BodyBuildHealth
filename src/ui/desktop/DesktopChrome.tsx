/**
 * DesktopChrome.tsx — Windows-only оболочка рабочего стола (Electron):
 * строка заголовка с крошками, лента рабочих вкладок (40px), сайдбар v2
 * (избранное/недавние/поиск-пилюля), командная палитра Ctrl+K v2, оверлей
 * переключения вкладок Ctrl+Tab, лист настроек Ctrl+, , диалог горячих
 * клавиш F1, режим фокуса и подтверждение закрытия dirty-вкладки.
 *
 * Загружается лениво только при platform === 'desktop' (APK/iOS/web этот
 * чанк не получают). Стили — styles-desktop.css + styles-desktop-workspace.css.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, setLocale } from '../../data/interactions-labels';
import { desktopCheckUpdate, desktopInfoSync } from '../../core/desktop-bridge';
import {
  DESKTOP_COMMANDS,
  loadRecentDesktopCommands,
  rememberDesktopCommand,
  type DesktopCommandAction,
} from '../../core/desktop-command-palette';
import { isEditableTarget, matchDesktopShortcut } from '../../core/desktop-shortcuts';
import { toggleDesktopNav } from '../../core/desktop-shell';
import { toastStore } from '../../core/toast';
import {
  isFavorite,
  isWorkspaceSection,
  routeTitle,
  sectionLabel,
  type WorkspaceRoute,
  type WorkspaceTab,
} from '../../core/desktop-workspace';
import {
  getActiveTab,
  getWorkspaceState,
  useDesktopWorkspace,
  workspaceActions,
} from '../../core/desktop-workspace-store';
import { getDesktopPrefs, setDesktopPrefs } from '../../core/desktop-prefs';
import { DesktopTitleBar } from './DesktopTitleBar';
import { DesktopSidebar, type DesktopNavGroup, type DesktopNavItem } from './DesktopSidebar';
import { DesktopTabRail, routeSubLabel } from './DesktopTabRail';
import { DesktopTabSwitcher } from './DesktopTabSwitcher';
import { DesktopCommandPalette } from './DesktopCommandPalette';
import { DesktopShortcutsDialog } from './DesktopShortcutsDialog';
import { DesktopSettingsSheet } from './DesktopSettingsSheet';
import { DesktopFindBar } from './DesktopFindBar';
import { DesktopAmbientArt } from './DesktopAmbientArt';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopChromeProps {
  /** Текущая вкладка App (home | training | nutrition | labs | ...). */
  activeTab: string;
  /** Счётчики-бейджи для навигации (getNavBadges). */
  navBadges: Record<string, number | string | undefined>;
  /** Навигация по NAV-целям App (handleNavigate). openSection — уровень раздела. */
  onNavigate: (screen: string, options?: { openSection?: boolean }) => void;
  /** F6-фокус на панель (для тестов/расширений). */
  onFocusPane?: (pane: 'p1' | 'p2') => void;
  /** Правые слоты строки заголовка: синк и переключатель языка. */
  rightSlot?: React.ReactNode;
}

const HUB_TARGETS = ['dashboard', 'training', 'nutrition', 'labs', 'risks', 'pharma', 'support'] as const;

// Цели уровня раздела: клик из сайдбара/палитры открывает или фокусирует
// singleton-вкладку раздела (без дублей). Внутренние цели (add-meal,
// training:runtime и т.п.) навигируют внутри текущей вкладки.
const SECTION_TARGETS = new Set<string>([
  'dashboard',
  'home',
  'training',
  'nutrition',
  'labs',
  'risks',
  'pharma',
  'support',
  'profile',
  'profile-user',
  'profile-diaries',
  'profile-settings',
  'profile-reports-archive',
  'profile-reports-custom',
  'notes',
  'calendar',
  'athlete-log',
  'coach',
  'articles',
  'marketplace',
  'health',
]);

function isSectionTarget(target: string): boolean {
  return SECTION_TARGETS.has(target) || target.startsWith('notes:') || target.startsWith('calendar:');
}

const TAB_LABELS: Record<string, { ru: string; en: string }> = {
  home: { ru: 'Главная', en: 'Home' },
  training: { ru: 'Тренинг', en: 'Training' },
  nutrition: { ru: 'Питание', en: 'Nutrition' },
  labs: { ru: 'Анализы', en: 'Labs' },
  risks: { ru: 'Риски', en: 'Risks' },
  pharma: { ru: 'Фарма', en: 'Pharma' },
  support: { ru: 'БАДы', en: 'Stack' },
  profile: { ru: 'Профиль', en: 'Profile' },
  notes: { ru: 'Заметки', en: 'Notes' },
  calendar: { ru: 'Календарь', en: 'Calendar' },
  journal: { ru: 'Журнал', en: 'Journal' },
  coach: { ru: 'AI-коуч', en: 'AI Coach' },
  articles: { ru: 'Статьи', en: 'Articles' },
  marketplace: { ru: 'Магазин', en: 'Store' },
  health: { ru: 'Здоровье', en: 'Health' },
  start: { ru: 'Старт', en: 'Start' },
};

function toggleDesktopTheme(): void {
  try {
    // AMOLED → тёмная, тёмная → светлая, светлая → тёмная.
    const current = getDesktopPrefs().theme;
    setDesktopPrefs({ theme: current === 'light' ? 'dark' : 'light' });
  } catch {
    /* тема — необязательный слой: без storage остаётся системная */
  }
}

function orderedTabs(ws: ReturnType<typeof getWorkspaceState>): WorkspaceTab[] {
  const out: WorkspaceTab[] = [];
  const seen = new Set<string>();
  for (const id of ws.panes.p1.tabIds) {
    const tab = ws.tabs[id];
    if (tab) {
      out.push(tab);
      seen.add(id);
    }
  }
  if (ws.panes.p2) {
    for (const id of ws.panes.p2.tabIds) {
      const tab = ws.tabs[id];
      if (tab && !seen.has(id)) {
        out.push(tab);
        seen.add(id);
      }
    }
  }
  return out;
}

export const DesktopChrome: React.FC<DesktopChromeProps> = ({
  activeTab,
  navBadges,
  onNavigate,
  onFocusPane,
  rightSlot,
}) => {
  const locale = useLocale();
  const ru = locale !== 'en';
  const loc: 'ru' | 'en' = ru ? 'ru' : 'en';
  const ws = useDesktopWorkspace();
  const [paletteMode, setPaletteMode] = useState<'all' | 'quick' | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findNonce, setFindNonce] = useState(0);
  const [liveBadges, setLiveBadges] = useState<Record<string, string | number | undefined>>({});
  const [focusMode, setFocusMode] = useState(false);
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [switcher, setSwitcher] = useState<{ open: boolean; index: number } | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentDesktopCommands());

  const activeTabRecord = getActiveTab(ws, ws.activePane);
  const activeId = activeTabRecord?.id ?? null;
  const allTabs = useMemo(() => orderedTabs(ws), [ws]);

  // Живые бейджи разделов: App на desktop их не считает (у оболочки свой
  // источник) — обновляем при смене активной вкладки и возврате фокуса окна.
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void import('../native/nav-badges')
        .then((m) => {
          if (!alive) return;
          try {
            setLiveBadges(m.getNavBadges());
          } catch {
            /* бейджи — необязательный слой */
          }
        })
        .catch(() => {
          /* бейджи — необязательный слой */
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      alive = false;
      window.removeEventListener('focus', refresh);
    };
  }, [activeId]);
  const badges = useMemo<Record<string, number | string | undefined>>(
    () => ({ ...liveBadges, ...navBadges }),
    [liveBadges, navBadges],
  );
  const canBack = Boolean(activeTabRecord && activeTabRecord.historyIndex > 0);
  const canForward = Boolean(activeTabRecord && activeTabRecord.historyIndex < activeTabRecord.history.length - 1);

  const version = useMemo(() => {
    try {
      return desktopInfoSync()?.version || '';
    } catch {
      return '';
    }
  }, []);

  // Свежие значения для глобальных обработчиков клавиатуры.
  const liveRef = useRef({
    ws,
    allTabs,
    activeId,
    activePane: ws.activePane,
    paletteMode,
    shortcutsOpen,
    settingsOpen,
    findOpen,
    focusMode,
    confirmCloseId,
    switcher,
    locale,
    onNavigate,
  });
  liveRef.current = {
    ws,
    allTabs,
    activeId,
    activePane: ws.activePane,
    paletteMode,
    shortcutsOpen,
    settingsOpen,
    findOpen,
    focusMode,
    confirmCloseId,
    switcher,
    locale,
    onNavigate,
  };

  useEffect(() => {
    const root = document.documentElement;
    if (focusMode) root.setAttribute('data-focus-mode', 'on');
    else root.removeAttribute('data-focus-mode');
    return () => {
      root.removeAttribute('data-focus-mode');
    };
  }, [focusMode]);

  // Доменный раздел для CSS-тинта «Bioforge Atlas» (html[data-desktop-section]):
  // активная вкладка панели задаёт --g-domain и видимые группы фонового арта.
  const domainSection = activeTabRecord?.route.tab ?? activeTab;
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-desktop-section', domainSection);
    return () => {
      root.removeAttribute('data-desktop-section');
    };
  }, [domainSection]);

  // Экран «Старт» (вкладка Ctrl+T) просит открыть палитру событием.
  useEffect(() => {
    const onOpenPalette = () => {
      setShortcutsOpen(false);
      setSettingsOpen(false);
      setPaletteMode('all');
    };
    window.addEventListener('he:desktop-open-palette', onOpenPalette);
    return () => window.removeEventListener('he:desktop-open-palette', onOpenPalette);
  }, []);

  // Esc в режиме фокуса (если не открыт верхний оверлей) — выйти из фокуса.
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const live = liveRef.current;
      if (live.paletteMode || live.shortcutsOpen || live.settingsOpen || live.confirmCloseId || live.switcher?.open) {
        return;
      }
      setFocusMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode]);

  const requestCloseTab = useCallback((tabId: string) => {
    const tab = getWorkspaceState().tabs[tabId];
    if (!tab || !tab.closable || tab.route.tab === 'home' || tab.pinned) return;
    if (tab.dirty) {
      setConfirmCloseId(tabId);
      return;
    }
    workspaceActions.closeTab(tabId);
  }, []);

  const cycleTabs = useCallback((delta: number) => {
    const list = orderedTabs(getWorkspaceState());
    if (list.length === 0) return;
    setSwitcher((prev) => {
      if (!prev) {
        const state = getWorkspaceState();
        const active = getActiveTab(state, state.activePane);
        const currentIdx = active ? list.findIndex((tab) => tab.id === active.id) : -1;
        const base = currentIdx < 0 ? 0 : currentIdx;
        return { open: true, index: (base + delta + list.length) % list.length };
      }
      return { open: true, index: (prev.index + delta + list.length) % list.length };
    });
  }, []);

  // Отпускание Ctrl при открытом switcher активирует выбранную вкладку.
  useEffect(() => {
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Control' && event.key !== 'Meta') return;
      const live = liveRef.current;
      if (!live.switcher?.open) return;
      const tab = live.allTabs[live.switcher.index];
      setSwitcher(null);
      if (tab) workspaceActions.activateTab(tab.id);
    };
    window.addEventListener('keyup', onKeyUp, true);
    return () => window.removeEventListener('keyup', onKeyUp, true);
  }, []);

  const groups = useMemo<DesktopNavGroup[]>(
    () => [
      {
        id: 'overview',
        title: 'Обзор',
        titleEn: 'Overview',
        items: [
          {
            tab: 'home',
            target: 'dashboard',
            label: 'Главная',
            labelEn: 'Home',
            icon: 'home',
            badge: badges.home,
            shortcut: 'Ctrl+1',
          },
        ],
      },
      {
        id: 'training',
        title: 'Тренировки',
        titleEn: 'Training',
        items: [
          {
            tab: 'training',
            target: 'training',
            label: 'Тренинг',
            labelEn: 'Training',
            icon: 'training',
            badge: badges.training,
            shortcut: 'Ctrl+2',
          },
          {
            tab: 'nutrition',
            target: 'nutrition',
            label: 'Питание',
            labelEn: 'Nutrition',
            icon: 'nutrition',
            badge: badges.nutrition,
            shortcut: 'Ctrl+3',
          },
        ],
      },
      {
        id: 'health',
        title: 'Здоровье',
        titleEn: 'Health',
        items: [
          {
            tab: 'labs',
            target: 'labs',
            label: 'Анализы',
            labelEn: 'Labs',
            icon: 'labs',
            badge: badges.labs,
            shortcut: 'Ctrl+4',
          },
          {
            tab: 'risks',
            target: 'risks',
            label: 'Риски',
            labelEn: 'Risks',
            icon: 'risks',
            badge: badges.risks,
            shortcut: 'Ctrl+5',
          },
          {
            tab: 'pharma',
            target: 'pharma',
            label: 'Фарма',
            labelEn: 'Pharma',
            icon: 'pharma',
            badge: badges.pharma,
            shortcut: 'Ctrl+6',
          },
          {
            tab: 'support',
            target: 'support',
            label: 'БАДы',
            labelEn: 'Stack',
            icon: 'support',
            badge: badges.support,
            shortcut: 'Ctrl+7',
          },
        ],
      },
      {
        id: 'personal',
        title: 'Личное',
        titleEn: 'Personal',
        items: [
          {
            tab: 'profile',
            target: 'profile',
            label: 'Профиль',
            labelEn: 'Profile',
            icon: 'profile',
            badge: badges.profile,
          },
          {
            tab: 'notes',
            target: 'notes',
            label: 'Заметки',
            labelEn: 'Notes',
            icon: 'notes',
            badge: badges.notes,
          },
          {
            tab: 'calendar',
            target: 'calendar',
            label: 'Календарь',
            labelEn: 'Calendar',
            icon: 'calendar',
            badge: badges.calendar,
          },
          {
            tab: 'journal',
            target: 'athlete-log',
            label: 'Журнал',
            labelEn: 'Journal',
            icon: 'journal',
            badge: badges.journal,
          },
          {
            tab: 'coach',
            target: 'coach',
            label: 'AI-коуч',
            labelEn: 'AI Coach',
            icon: 'coach',
            badge: badges.coach,
          },
        ],
      },
    ],
    [badges],
  );

  const footerItems = useMemo<DesktopNavItem[]>(
    () => [
      {
        tab: 'articles',
        target: 'articles',
        label: 'Статьи',
        labelEn: 'Articles',
        icon: 'articles',
        badge: badges.articles,
      },
      {
        tab: 'marketplace',
        target: 'marketplace',
        label: 'Магазин',
        labelEn: 'Store',
        icon: 'marketplace',
        badge: badges.marketplace,
      },
      {
        tab: 'settings',
        target: 'profile-settings',
        label: 'Настройки',
        labelEn: 'Settings',
        icon: 'settings',
      },
    ],
    [badges],
  );

  const activeInfo = TAB_LABELS[activeTab] || {
    ru: isWorkspaceSection(activeTab) ? sectionLabel(activeTab, 'ru') : activeTab,
    en: isWorkspaceSection(activeTab) ? sectionLabel(activeTab, 'en') : activeTab,
  };
  const statusText = version ? `v${version} · ${ru ? 'локально' : 'local'}` : ru ? 'локально' : 'local';

  const quickCommands = useMemo(() => DESKTOP_COMMANDS.filter((c) => c.id.startsWith('action:')), []);

  const runCheckUpdate = useCallback(async (isRu: boolean) => {
    try {
      const status = await desktopCheckUpdate();
      if (!status) {
        toastStore.warning(isRu ? 'Не удалось проверить обновления' : 'Could not check for updates');
        return;
      }
      if (status.phase === 'up-to-date') {
        toastStore.success(isRu ? 'Обновлений нет — у вас последняя версия' : 'You are up to date');
      } else if (status.phase === 'error') {
        toastStore.error(status.error || (isRu ? 'Не удалось проверить обновления' : 'Could not check for updates'));
      } else if (status.latestVersion) {
        toastStore.info(
          isRu ? `Доступно обновление ${status.latestVersion}` : `Update ${status.latestVersion} is available`,
        );
      }
    } catch {
      toastStore.warning(isRu ? 'Не удалось проверить обновления' : 'Could not check for updates');
    }
  }, []);

  const handleAction = useCallback(
    (action: DesktopCommandAction) => {
      switch (action) {
        case 'toggle-sidebar':
          toggleDesktopNav();
          break;
        case 'toggle-theme':
          toggleDesktopTheme();
          break;
        case 'toggle-locale':
          setLocale(ru ? 'en' : 'ru');
          break;
        case 'open-shortcuts':
          setShortcutsOpen(true);
          break;
        case 'check-update':
          void runCheckUpdate(ru);
          break;
        default:
          break;
      }
    },
    [ru, runCheckUpdate],
  );

  const handleRemember = useCallback((id: string) => {
    setRecentIds(rememberDesktopCommand(id));
  }, []);

  // Открыть маршрут в активной вкладке (из палитры, листа настроек, избранного).
  const openRouteInActive = useCallback(
    (route: { tab: string; subTab: string | null }, options?: { newTab?: boolean; title?: string }) => {
      setPaletteMode(null);
      setSettingsOpen(false);
      if (!isWorkspaceSection(route.tab)) {
        onNavigate(route.tab);
        return;
      }
      const next: WorkspaceRoute = { tab: route.tab, subTab: route.subTab };
      if (options?.newTab) {
        workspaceActions.openRoute(next, { newTab: true, title: options.title, pane: ws.activePane });
        return;
      }
      workspaceActions.navigateActive(next, { title: options?.title });
    },
    [onNavigate, ws.activePane],
  );

  const handleTabReorder = useCallback((tabId: string, targetTabId: string, position: 'before' | 'after') => {
    workspaceActions.reorderTab(tabId, targetTabId, position);
  }, []);

  const handleMoveTab = useCallback((tabId: string, direction: -1 | 1) => {
    const state = getWorkspaceState();
    const paneId = state.panes.p1.tabIds.includes(tabId) ? 'p1' : state.panes.p2?.tabIds.includes(tabId) ? 'p2' : null;
    if (!paneId) return;
    const ids = paneId === 'p2' && state.panes.p2 ? state.panes.p2.tabIds : state.panes.p1.tabIds;
    const index = ids.indexOf(tabId);
    const swapWith = ids[index + direction];
    if (index < 0 || !swapWith) return;
    workspaceActions.reorderTab(tabId, swapWith, direction < 0 ? 'before' : 'after');
  }, []);

  const openTabsForPalette = useMemo(
    () =>
      allTabs.map((tab) => ({
        id: tab.id,
        title: tab.title,
        subtitle: sectionLabel(tab.route.tab, loc),
        active: tab.id === activeId,
      })),
    [allTabs, activeId, loc],
  );

  const favoritesLinks = useMemo(
    () =>
      ws.favorites.map((route) => ({
        route,
        label: routeTitle(route, loc),
      })),
    [ws.favorites, loc],
  );

  const recentLinks = useMemo(
    () =>
      ws.recent.slice(0, 6).map((route) => ({
        route,
        label: routeTitle(route, loc),
      })),
    [ws.recent, loc],
  );

  const profileName = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_user_profile');
      if (!raw) return ru ? 'Атлет' : 'Athlete';
      const parsed = JSON.parse(raw) as { name?: string; profile?: { name?: string } };
      const name = parsed?.name || parsed?.profile?.name;
      return typeof name === 'string' && name.trim() ? name.trim().slice(0, 32) : ru ? 'Атлет' : 'Athlete';
    } catch {
      return ru ? 'Атлет' : 'Athlete';
    }
  }, [ru]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const id = matchDesktopShortcut(event);
      if (!id) return;
      const live = liveRef.current;
      const modalOpen = Boolean(live.paletteMode || live.shortcutsOpen || live.settingsOpen || live.confirmCloseId);
      // В полях ввода не перехватываем команды вкладок/разделов: остаются
      // только палитра, поиск по странице и справка.
      if (isEditableTarget(event.target) && id !== 'palette' && id !== 'shortcuts-help' && id !== 'find-in-page') {
        return;
      }
      // Под открытым оверлеем (палитра/настройки/справка/подтверждение) не
      // управляем вкладками; Ctrl+Tab продолжает работать в switcher, Ctrl+,
      // и Ctrl+K — переключать/закрывать свои панели.
      if (
        modalOpen &&
        id !== 'palette' &&
        id !== 'shortcuts-help' &&
        id !== 'find-in-page' &&
        id !== 'next-tab' &&
        id !== 'prev-tab' &&
        !(id === 'settings' && live.settingsOpen)
      ) {
        return;
      }
      if (id === 'palette') {
        event.preventDefault();
        setShortcutsOpen(false);
        setPaletteMode((prev) => (prev ? null : 'all'));
        return;
      }
      if (id === 'quick-add') {
        event.preventDefault();
        setShortcutsOpen(false);
        setSettingsOpen(false);
        setPaletteMode((prev) => (prev === 'quick' ? null : 'quick'));
        return;
      }
      if (id === 'shortcuts-help') {
        event.preventDefault();
        setPaletteMode(null);
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (id === 'settings') {
        event.preventDefault();
        setPaletteMode(null);
        setSettingsOpen((prev) => !prev);
        return;
      }
      if (id === 'find-in-page') {
        event.preventDefault();
        setPaletteMode(null);
        setShortcutsOpen(false);
        setSettingsOpen(false);
        setFindOpen(true);
        setFindNonce((n) => n + 1);
        return;
      }
      if (id === 'back') {
        event.preventDefault();
        workspaceActions.backActive(live.locale === 'en' ? 'en' : 'ru');
        return;
      }
      if (id === 'forward') {
        event.preventDefault();
        workspaceActions.forwardActive(live.locale === 'en' ? 'en' : 'ru');
        return;
      }
      if (id === 'new-tab') {
        event.preventDefault();
        workspaceActions.newStartTab(live.activePane, live.locale === 'en' ? 'en' : 'ru');
        return;
      }
      if (id === 'close-tab') {
        event.preventDefault();
        if (live.activeId) requestCloseTab(live.activeId);
        return;
      }
      if (id === 'reopen-tab') {
        event.preventDefault();
        workspaceActions.reopenClosedTab(live.activePane);
        return;
      }
      if (id === 'next-tab') {
        event.preventDefault();
        cycleTabs(1);
        return;
      }
      if (id === 'prev-tab') {
        event.preventDefault();
        cycleTabs(-1);
        return;
      }
      if (id === 'last-tab') {
        event.preventDefault();
        const last = live.allTabs[live.allTabs.length - 1];
        if (last) workspaceActions.activateTab(last.id);
        return;
      }
      if (id === 'split') {
        event.preventDefault();
        workspaceActions.toggleSplit(live.locale === 'en' ? 'en' : 'ru');
        return;
      }
      if (id === 'close-split') {
        event.preventDefault();
        workspaceActions.closeSecondaryPane();
        return;
      }
      if (id === 'focus-pane') {
        event.preventDefault();
        const state = getWorkspaceState();
        if (!state.panes.p2) return;
        const next = state.activePane === 'p1' ? 'p2' : 'p1';
        workspaceActions.activatePane(next);
        window.requestAnimationFrame(() => {
          try {
            document.getElementById(`d-pane-${next}`)?.focus?.();
          } catch {
            /* фокус — необязательный слой */
          }
        });
        onFocusPane?.(next);
        return;
      }
      if (id === 'focus-mode') {
        event.preventDefault();
        setFocusMode((prev) => !prev);
        return;
      }
      if (id === 'toggle-sidebar') {
        // Ctrl+B обрабатывает нативное меню «Вид» (he:toggle-nav) — здесь не
        // дублируем, чтобы не переключать панель дважды.
        return;
      }
      if (id.startsWith('hub-')) {
        const idx = Number(id.slice(4));
        const target = HUB_TARGETS[idx - 1];
        if (target) {
          event.preventDefault();
          onNavigate(target, { openSection: true });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onNavigate, onFocusPane, requestCloseTab, cycleTabs]);

  const activeRoute = activeTabRecord?.route ?? null;
  const subLabel = activeRoute ? routeSubLabel(activeRoute, loc) || undefined : undefined;
  const paletteOpen = paletteMode !== null;

  return (
    <>
      <div className="d-ambient" aria-hidden="true">
        <DesktopAmbientArt />
      </div>
      <DesktopTitleBar
        activeLabel={activeInfo.ru}
        activeLabelEn={activeInfo.en}
        subLabel={subLabel}
        onOpenPalette={() => {
          setShortcutsOpen(false);
          setSettingsOpen(false);
          setPaletteMode('all');
        }}
        onBack={() => workspaceActions.backActive()}
        onForward={() => workspaceActions.forwardActive()}
        canBack={canBack}
        canForward={canForward}
        onQuickAdd={() => {
          setShortcutsOpen(false);
          setSettingsOpen(false);
          setPaletteMode('quick');
        }}
        rightSlot={rightSlot}
      />
      <DesktopTabRail
        tabs={allTabs}
        activeTabId={activeId}
        pane={ws.activePane}
        splitEnabled={Boolean(ws.panes.p2)}
        tabPane={(tabId) => (ws.panes.p2?.tabIds.includes(tabId) ? 'p2' : 'p1')}
        closedCount={ws.closed.length}
        onActivate={(tabId) => workspaceActions.activateTab(tabId)}
        onClose={requestCloseTab}
        onNewTab={() => workspaceActions.newStartTab(ws.activePane, loc)}
        onToggleSplit={() => workspaceActions.toggleSplit(loc)}
        onReorder={handleTabReorder}
        onTogglePin={(tabId) => workspaceActions.togglePinTab(tabId)}
        onMoveTab={handleMoveTab}
        onSplitTab={(tabId) => workspaceActions.moveTabToPane(tabId, 'p2')}
        onDuplicateTab={(tabId) => {
          const tab = getWorkspaceState().tabs[tabId];
          if (!tab) return;
          workspaceActions.openRoute(tab.route, { newTab: true, title: tab.title, pane: ws.activePane });
        }}
        onCloseOthers={(tabId) => workspaceActions.closeOtherTabs(tabId)}
        onCloseRight={(tabId) => workspaceActions.closeTabsToRight(tabId)}
        onReopenClosed={() => workspaceActions.reopenClosedTab(ws.activePane)}
        isFavorite={(tab) => isFavorite(ws, tab.route)}
        onToggleFavorite={(tabId) => {
          const tab = getWorkspaceState().tabs[tabId];
          if (tab) workspaceActions.toggleFavorite(tab.route);
        }}
      />
      <DesktopSidebar
        groups={groups}
        footerItems={footerItems}
        activeTab={activeTab}
        onSelect={(target) => {
          if (target === 'profile-settings') {
            setPaletteMode(null);
            setSettingsOpen(true);
            return;
          }
          onNavigate(target, { openSection: true });
        }}
        statusText={statusText}
        onOpenPalette={() => {
          setShortcutsOpen(false);
          setSettingsOpen(false);
          setPaletteMode('all');
        }}
        favorites={favoritesLinks}
        recent={recentLinks}
        onSelectRoute={(route) => openRouteInActive(route)}
        profile={{
          name: profileName,
          caption: ru ? 'Профиль' : 'Profile',
          onOpen: () => onNavigate('profile', { openSection: true }),
        }}
      />
      <DesktopCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteMode(null)}
        onNavigate={(target) => {
          setPaletteMode(null);
          onNavigate(target, { openSection: isSectionTarget(target) });
        }}
        onAction={handleAction}
        recentIds={recentIds}
        onRemember={handleRemember}
        commands={paletteMode === 'quick' ? quickCommands : undefined}
        title={paletteMode === 'quick' ? (ru ? 'Быстрое действие' : 'Quick action') : undefined}
        placeholder={paletteMode === 'quick' ? (ru ? 'Что записать?' : 'What do you want to log?') : undefined}
        enableDataSearch={paletteMode === 'all'}
        openTabs={paletteMode === 'all' ? openTabsForPalette : undefined}
        onSelectTab={(tabId) => {
          workspaceActions.activateTab(tabId);
          setPaletteMode(null);
        }}
        onOpenRoute={(route, options) => openRouteInActive(route, options)}
      />
      <DesktopSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenRoute={(route, title) => openRouteInActive(route, { title })}
        onOpenShortcuts={() => {
          setSettingsOpen(false);
          setShortcutsOpen(true);
        }}
      />
      <DesktopShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <DesktopFindBar open={findOpen} focusToken={findNonce} onClose={() => setFindOpen(false)} />
      <DesktopTabSwitcher
        open={Boolean(switcher?.open)}
        tabs={allTabs}
        activeIndex={switcher?.index ?? 0}
        activeTabId={activeId}
        onMove={(delta) => {
          setSwitcher((prev) => {
            if (!prev || allTabs.length === 0) return prev;
            return { open: true, index: (prev.index + delta + allTabs.length) % allTabs.length };
          });
        }}
        onHover={(index) => setSwitcher((prev) => (prev ? { open: true, index } : prev))}
        onSelect={(tabId) => {
          setSwitcher(null);
          workspaceActions.activateTab(tabId);
        }}
        onCancel={() => setSwitcher(null)}
      />
      {confirmCloseId ? (
        <div
          className="d-dialog-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmCloseId(null);
          }}
        >
          <div
            className="d-dialog d-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="d-confirm-close-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setConfirmCloseId(null);
              }
            }}
          >
            <div className="d-dialog-head">
              <h2 id="d-confirm-close-title">{ru ? 'Закрыть вкладку?' : 'Close tab?'}</h2>
              <button
                type="button"
                className="d-dialog-close"
                aria-label={ru ? 'Закрыть' : 'Close'}
                onClick={() => setConfirmCloseId(null)}
              >
                <DesktopIcon name="close" size={18} />
              </button>
            </div>
            <div className="d-confirm-body">
              <p>
                {ru
                  ? `Во вкладке «${ws.tabs[confirmCloseId]?.title || ''}» есть несохранённые изменения. Закрыть без сохранения?`
                  : `The tab “${ws.tabs[confirmCloseId]?.title || ''}” has unsaved changes. Close without saving?`}
              </p>
              <div className="d-confirm-actions">
                <button type="button" className="d-btn" onClick={() => setConfirmCloseId(null)} autoFocus>
                  {ru ? 'Отмена' : 'Cancel'}
                </button>
                <button
                  type="button"
                  className="d-btn d-btn-danger"
                  onClick={() => {
                    const idToClose = confirmCloseId;
                    setConfirmCloseId(null);
                    workspaceActions.closeTab(idToClose, { force: true });
                  }}
                >
                  {ru ? 'Закрыть без сохранения' : 'Close without saving'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};

export default DesktopChrome;
