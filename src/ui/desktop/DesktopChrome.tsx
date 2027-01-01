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
import { desktopCheckUpdate, desktopInfoSync, type DesktopWindowRoute } from '../../core/desktop-bridge';
import * as desktopBridge from '../../core/desktop-bridge';
import { exportBackupJson, exportTrainingCsv, printWeeklyReport, type DesktopExportResult } from './desktop-export';
import {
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
  normalizeRoute,
  routeTitle,
  routesEqual,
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
import { getDesktopPrefs, setDesktopPrefs, setDesktopUiScale } from '../../core/desktop-prefs';
import { attachCleanExitListeners, beginSession, shouldOfferRestore } from '../../core/desktop-session';
import {
  captureWorkspacePreset,
  loadWorkspacePresets,
  makeWorkspacePresetId,
  removeWorkspacePreset,
  saveWorkspacePresets,
  upsertWorkspacePreset,
  type WorkspacePreset,
} from '../../core/desktop-workspaces';
import { isOnboardingDone, markOnboardingDone } from '../../core/desktop-onboarding';
import {
  WHATS_NEW_VERSION,
  loadWhatsNewSeen,
  markWhatsNewSeen,
  shouldShowWhatsNew,
} from '../../core/desktop-whats-new';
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
import { DesktopQuickCapture } from './DesktopQuickCapture';
import { DesktopOnboarding } from './DesktopOnboarding';
import { DesktopWhatsNew } from './DesktopWhatsNew';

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

/** Цикл тем палитры: dark → light → amoled → dark. */
function cycleDesktopTheme(): void {
  try {
    const current = getDesktopPrefs().theme;
    const next = current === 'dark' ? 'light' : current === 'light' ? 'amoled' : 'dark';
    setDesktopPrefs({ theme: next });
  } catch {
    /* тема — необязательный слой: без storage остаётся системная */
  }
}

interface OptionalBridgeFn {
  desktopOnDesktopCommand?: (callback: (id: string) => void) => () => void;
  desktopOnUpdateStatus?: (callback: (status: { phase?: string }) => void) => () => void;
  desktopGetUpdateState?: () => Promise<{ phase?: string } | null>;
  desktopOpenNewWindow?: (route: DesktopWindowRoute) => Promise<{ ok: boolean; error?: string }>;
}

/**
 * Опциональный вызов desktop-bridge: тесты/сборки без Electron-моста (и
 * частичные моки модуля) не должны ронять оболочку из-за отсутствующего API.
 */
function readOptionalBridgeFn<K extends keyof OptionalBridgeFn>(name: K): OptionalBridgeFn[K] | undefined {
  try {
    const candidate = (desktopBridge as unknown as Record<string, unknown>)[name];
    return typeof candidate === 'function' ? (candidate as OptionalBridgeFn[K]) : undefined;
  } catch {
    return undefined;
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
  const [paletteMode, setPaletteMode] = useState<'all' | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findNonce, setFindNonce] = useState(0);
  const [liveBadges, setLiveBadges] = useState<Record<string, string | number | undefined>>({});
  const [focusMode, setFocusMode] = useState(false);
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [switcher, setSwitcher] = useState<{ open: boolean; index: number } | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentDesktopCommands());
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [quickCaptureText, setQuickCaptureText] = useState('');
  const [workspaces, setWorkspaces] = useState<WorkspacePreset[]>(() => loadWorkspacePresets().items);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [restorePrompt, setRestorePrompt] = useState(false);
  const [restoreTabs, setRestoreTabs] = useState(0);
  const [presetName, setPresetName] = useState('');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  );
  const [updatePhase, setUpdatePhase] = useState<'ready' | 'error' | null>(null);
  const historyWrapRef = useRef<HTMLSpanElement>(null);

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
  const whatsNewVersion = version || WHATS_NEW_VERSION;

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
    quickCaptureOpen,
    saveDialogOpen,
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
    quickCaptureOpen,
    saveDialogOpen,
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

  const openPalette = useCallback(() => {
    setShortcutsOpen(false);
    setSettingsOpen(false);
    setQuickCaptureOpen(false);
    setSaveDialogOpen(false);
    setHistoryOpen(false);
    setPaletteMode('all');
  }, []);

  // Экран «Старт» (вкладка Ctrl+T) просит открыть палитру событием.
  useEffect(() => {
    const onOpenPalette = () => openPalette();
    window.addEventListener('he:desktop-open-palette', onOpenPalette);
    return () => window.removeEventListener('he:desktop-open-palette', onOpenPalette);
  }, [openPalette]);

  // Восстановление сессии после аварийного закрытия (W5-23): маркер штатного
  // выхода ставится на beforeunload/pagehide; если вкладок было больше одной,
  // а маркер остался «0» — предлагаем оставить вкладки или начать с «Главной».
  useEffect(() => {
    const session = beginSession();
    const tabCount = Object.keys(getWorkspaceState().tabs).length;
    if (shouldOfferRestore(session.wasUnclean, tabCount)) {
      setRestoreTabs(tabCount);
      setRestorePrompt(true);
    }
    return attachCleanExitListeners();
  }, []);

  // Esc в режиме фокуса (если не открыт верхний оверлей) — выйти из фокуса.
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const live = liveRef.current;
      if (
        live.paletteMode ||
        live.shortcutsOpen ||
        live.settingsOpen ||
        live.confirmCloseId ||
        live.switcher?.open ||
        live.quickCaptureOpen ||
        live.saveDialogOpen
      ) {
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

  const openQuickCapture = useCallback((text = '') => {
    setQuickCaptureText(text);
    setQuickCaptureOpen(true);
    setPaletteMode(null);
    setShortcutsOpen(false);
    setSettingsOpen(false);
    setSaveDialogOpen(false);
    setHistoryOpen(false);
  }, []);

  const saveWorkspaces = useCallback((items: WorkspacePreset[]) => {
    const next = saveWorkspacePresets({ version: 1, items });
    setWorkspaces(next.items);
  }, []);

  const applyWorkspacePreset = useCallback(
    (preset: WorkspacePreset) => {
      workspaceActions.applyPreset(preset);
      toastStore.success(ru ? `Раскладка «${preset.name}» открыта` : `Workspace “${preset.name}” opened`);
    },
    [ru],
  );

  const openSaveDialog = useCallback(() => {
    const count = loadWorkspacePresets().items.length;
    setPresetName(`${ru ? 'Раскладка' : 'Workspace'} ${count + 1}`);
    setSaveDialogOpen(true);
    setPaletteMode(null);
    setQuickCaptureOpen(false);
    setShortcutsOpen(false);
    setSettingsOpen(false);
  }, [ru]);

  const submitSaveDialog = useCallback(() => {
    const name = presetName.trim();
    if (!name) return;
    const preset = captureWorkspacePreset(getWorkspaceState(), name, makeWorkspacePresetId(workspaces));
    if (!preset) return;
    saveWorkspaces(upsertWorkspacePreset(workspaces, preset));
    toastStore.success(ru ? `Раскладка «${preset.name}» сохранена` : `Workspace “${preset.name}” saved`);
    setSaveDialogOpen(false);
  }, [presetName, workspaces, saveWorkspaces, ru]);

  const closeOnboarding = useCallback(
    (reason: 'done' | 'skip') => {
      setOnboardingOpen(false);
      markOnboardingDone();
      if (reason === 'done' && shouldShowWhatsNew(loadWhatsNewSeen(), whatsNewVersion)) {
        setWhatsNewOpen(true);
      }
    },
    [whatsNewVersion],
  );

  const closeWhatsNew = useCallback(() => {
    setWhatsNewOpen(false);
    markWhatsNewSeen(undefined, whatsNewVersion);
  }, [whatsNewVersion]);

  // Первый запуск: онбординг-тур один раз; после него — «Что нового» на версию.
  useEffect(() => {
    try {
      if (!isOnboardingDone()) {
        setOnboardingOpen(true);
      } else if (shouldShowWhatsNew(loadWhatsNewSeen(), whatsNewVersion)) {
        setWhatsNewOpen(true);
      }
    } catch {
      /* онбординг — необязательный слой */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // События оболочки/деп-линков: быстрый ввод, онбординг, «Что нового»,
  // открытие рабочего пространства по id и лист настроек.
  useEffect(() => {
    const onQuick = (event: Event) => {
      const detail = (event as CustomEvent | undefined)?.detail as { text?: unknown } | undefined;
      openQuickCapture(typeof detail?.text === 'string' ? detail.text : '');
    };
    const onOnboarding = () => setOnboardingOpen(true);
    const onWhatsNew = () => setWhatsNewOpen(true);
    const onWorkspace = (event: Event) => {
      const detail = (event as CustomEvent | undefined)?.detail as { id?: unknown } | undefined;
      const id = typeof detail?.id === 'string' ? detail.id : '';
      if (!id) return;
      const preset = loadWorkspacePresets().items.find((item) => item.id === id);
      if (preset) applyWorkspacePreset(preset);
    };
    const onSettings = () => {
      setPaletteMode(null);
      setQuickCaptureOpen(false);
      setSaveDialogOpen(false);
      setSettingsOpen(true);
    };
    // Холодный старт: deep link на рабочее пространство мог прийти до
    // монтирования оболочки — забираем отложенный id из window.
    const pendingHost = window as unknown as { __hePendingWorkspaceId?: string };
    const pendingWorkspaceId =
      typeof pendingHost.__hePendingWorkspaceId === 'string' ? pendingHost.__hePendingWorkspaceId : '';
    if (pendingWorkspaceId) {
      pendingHost.__hePendingWorkspaceId = undefined;
      const pendingPreset = loadWorkspacePresets().items.find((item) => item.id === pendingWorkspaceId);
      if (pendingPreset) applyWorkspacePreset(pendingPreset);
    }
    window.addEventListener('he:desktop-quick-capture', onQuick);
    window.addEventListener('he:desktop-onboarding', onOnboarding);
    window.addEventListener('he:desktop-whats-new', onWhatsNew);
    window.addEventListener('he:desktop-open-workspace', onWorkspace);
    window.addEventListener('he:desktop-open-settings', onSettings);
    return () => {
      window.removeEventListener('he:desktop-quick-capture', onQuick);
      window.removeEventListener('he:desktop-onboarding', onOnboarding);
      window.removeEventListener('he:desktop-whats-new', onWhatsNew);
      window.removeEventListener('he:desktop-open-workspace', onWorkspace);
      window.removeEventListener('he:desktop-open-settings', onSettings);
    };
  }, [openQuickCapture, applyWorkspacePreset]);

  // Индикатор сети в строке заголовка.
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Статус обновления (Electron main → renderer): ready/error показывают
  // кнопку-индикатор в строке заголовка.
  useEffect(() => {
    const applyStatus = (status: { phase?: unknown } | null | undefined) => {
      const phase = status && typeof status.phase === 'string' ? status.phase : '';
      setUpdatePhase(phase === 'ready' || phase === 'error' ? phase : null);
    };
    let off: (() => void) | undefined;
    const onStatus = readOptionalBridgeFn('desktopOnUpdateStatus');
    if (onStatus) {
      try {
        const unsubscribe = onStatus((status) => applyStatus(status));
        if (typeof unsubscribe === 'function') off = unsubscribe;
      } catch {
        /* мост недоступен */
      }
    }
    const getState = readOptionalBridgeFn('desktopGetUpdateState');
    if (getState) {
      try {
        void Promise.resolve(getState())
          .then(applyStatus)
          .catch(() => {});
      } catch {
        /* мост недоступен */
      }
    }
    return () => {
      try {
        off?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  // Команды нативного меню/трея/глобального хоткея (`he:desktop-command`).
  useEffect(() => {
    const subscribe = readOptionalBridgeFn('desktopOnDesktopCommand');
    if (!subscribe) return;
    let off: (() => void) | undefined;
    try {
      off = subscribe((id) => {
        const state = getWorkspaceState();
        const active = getActiveTab(state, state.activePane);
        const live = liveRef.current;
        const currentLocale = live.locale === 'en' ? 'en' : 'ru';
        switch (id) {
          case 'quick-capture':
            openQuickCapture('');
            break;
          case 'new-tab':
            workspaceActions.newStartTab(state.activePane, currentLocale);
            break;
          case 'close-tab':
            if (active) requestCloseTab(active.id);
            break;
          case 'reopen-tab':
            workspaceActions.reopenClosedTab(state.activePane);
            break;
          case 'split-toggle':
            workspaceActions.toggleSplit(currentLocale);
            break;
          case 'palette':
            openPalette();
            break;
          default:
            break;
        }
      });
    } catch {
      off = undefined;
    }
    return () => {
      try {
        off?.();
      } catch {
        /* ignore */
      }
    };
  }, [openQuickCapture, openPalette, requestCloseTab]);

  // История вкладки: закрытие меню по клику вне и Esc.
  useEffect(() => {
    if (!historyOpen) return;
    const onDown = (event: MouseEvent) => {
      if (historyWrapRef.current && !historyWrapRef.current.contains(event.target as Node)) {
        setHistoryOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [historyOpen]);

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
          {
            tab: 'start',
            target: 'start',
            label: 'Старт',
            labelEn: 'Start',
            icon: 'plus',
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
            tab: 'health',
            target: 'health',
            label: 'Здоровье',
            labelEn: 'Health',
            icon: 'health',
            badge: badges.health,
          },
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

  // Экспорт/печать из Command Center (W5-56): результат → тост; отмена
  // диалога и отсутствие моста (web/тесты) молчат.
  const reportExportResult = useCallback(
    (kind: 'backup' | 'csv' | 'print', res: DesktopExportResult | null | undefined) => {
      if (res?.ok) {
        if (kind === 'backup') toastStore.success(ru ? 'Резервная копия сохранена' : 'Backup saved');
        else if (kind === 'csv')
          toastStore.success(ru ? 'Тренировки экспортированы в CSV' : 'Workouts exported to CSV');
        else toastStore.success(ru ? 'Сводка недели отправлена на печать' : 'Weekly report sent to printer');
        return;
      }
      if (res?.cancelled) return;
      const error = typeof res?.error === 'string' ? res.error : '';
      if (error === 'no-data') {
        toastStore.warning(ru ? 'Нет данных для экспорта' : 'No data to export');
        return;
      }
      if (error === 'desktop-bridge-unavailable' || error === 'forbidden') return;
      if (kind === 'print') toastStore.error(ru ? 'Не удалось открыть печать' : 'Could not open the print dialog');
      else toastStore.error(ru ? 'Не удалось сохранить файл' : 'Could not save the file');
    },
    [ru],
  );

  // Мультиокно (W5-52): открыть вкладку в отдельном окне через мост.
  const openInNewWindow = useCallback(
    (tab: Pick<WorkspaceTab, 'route' | 'title'> | null | undefined) => {
      if (!tab) return;
      const open = readOptionalBridgeFn('desktopOpenNewWindow');
      if (!open) return;
      void Promise.resolve(open({ tab: tab.route.tab, subTab: tab.route.subTab, title: tab.title }))
        .then((res) => {
          if (res?.ok) return;
          if (res?.error === 'limit') {
            toastStore.warning(ru ? 'Открыто слишком много окон' : 'Too many windows are open');
          } else if (res?.error && res.error !== 'desktop-bridge-unavailable' && res.error !== 'forbidden') {
            toastStore.error(ru ? 'Не удалось открыть окно' : 'Could not open the new window');
          }
        })
        .catch(() => {
          toastStore.error(ru ? 'Не удалось открыть окно' : 'Could not open the new window');
        });
    },
    [ru],
  );

  const handleAction = useCallback(
    (action: DesktopCommandAction) => {
      switch (action) {
        case 'toggle-sidebar':
          toggleDesktopNav();
          break;
        case 'toggle-theme':
          toggleDesktopTheme();
          break;
        case 'theme-cycle':
          cycleDesktopTheme();
          break;
        case 'density-toggle': {
          try {
            const density = getDesktopPrefs().density === 'compact' ? 'comfortable' : 'compact';
            setDesktopPrefs({ density });
          } catch {
            /* настройки — необязательный слой */
          }
          break;
        }
        case 'glass-cycle': {
          try {
            const current = getDesktopPrefs().glass;
            const glass = current === 'on' ? 'off' : current === 'off' ? 'auto' : 'on';
            setDesktopPrefs({ glass });
          } catch {
            /* настройки — необязательный слой */
          }
          break;
        }
        case 'motion-toggle': {
          try {
            const motion = getDesktopPrefs().motion === 'reduced' ? 'full' : 'reduced';
            setDesktopPrefs({ motion });
          } catch {
            /* настройки — необязательный слой */
          }
          break;
        }
        case 'toggle-locale':
          setLocale(ru ? 'en' : 'ru');
          break;
        case 'open-shortcuts':
          setShortcutsOpen(true);
          break;
        case 'check-update':
          void runCheckUpdate(ru);
          break;
        case 'quick-capture':
          openQuickCapture('');
          break;
        case 'focus-mode':
          setFocusMode((prev) => !prev);
          break;
        case 'toggle-split':
          workspaceActions.toggleSplit(loc);
          break;
        case 'close-split':
          workspaceActions.closeSecondaryPane();
          break;
        case 'new-tab':
          workspaceActions.newStartTab(getWorkspaceState().activePane, loc);
          break;
        case 'close-tab': {
          const state = getWorkspaceState();
          const active = getActiveTab(state, state.activePane);
          if (active) requestCloseTab(active.id);
          break;
        }
        case 'reopen-tab':
          workspaceActions.reopenClosedTab(getWorkspaceState().activePane);
          break;
        case 'onboarding':
          setOnboardingOpen(true);
          break;
        case 'whats-new':
          setWhatsNewOpen(true);
          break;
        case 'workspace-save':
          openSaveDialog();
          break;
        case 'ui-scale-reset':
          try {
            setDesktopUiScale(100);
          } catch {
            /* настройки — необязательный слой */
          }
          break;
        case 'open-new-window':
          openInNewWindow(activeTabRecord);
          break;
        case 'export-backup-json':
          void exportBackupJson().then((res) => reportExportResult('backup', res));
          break;
        case 'export-training-csv':
          void exportTrainingCsv().then((res) => reportExportResult('csv', res));
          break;
        case 'print-report':
          void printWeeklyReport().then((res) => reportExportResult('print', res));
          break;
        default:
          break;
      }
    },
    [
      activeTabRecord,
      loc,
      openInNewWindow,
      openQuickCapture,
      openSaveDialog,
      reportExportResult,
      requestCloseTab,
      ru,
      runCheckUpdate,
    ],
  );

  const handleRemember = useCallback((id: string) => {
    setRecentIds(rememberDesktopCommand(id));
  }, []);

  // Открыть маршрут в активной вкладке (из палитры, листа настроек, избранного).
  const openRouteInActive = useCallback(
    (
      route: { tab: string; subTab: string | null },
      options?: { newTab?: boolean; title?: string; split?: boolean },
    ) => {
      setPaletteMode(null);
      setSettingsOpen(false);
      if (!isWorkspaceSection(route.tab)) {
        onNavigate(route.tab);
        return;
      }
      const next: WorkspaceRoute = normalizeRoute({ tab: route.tab, subTab: route.subTab });
      const state = getWorkspaceState();
      if (options?.split) {
        const existingId = state.panes.p2?.tabIds.find((id) => {
          const tab = state.tabs[id];
          return Boolean(tab && routesEqual(tab.route, next));
        });
        if (existingId) {
          workspaceActions.activateTab(existingId);
          return;
        }
        workspaceActions.openRoute(next, {
          newTab: true,
          pane: 'p2',
          title: options.title,
          locale: loc,
        });
        return;
      }
      if (options?.newTab) {
        workspaceActions.openRoute(next, {
          newTab: true,
          title: options.title,
          pane: state.activePane,
          locale: loc,
        });
        return;
      }
      workspaceActions.navigateActive(next, { title: options?.title, locale: loc });
    },
    [loc, onNavigate],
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
      const modalOpen = Boolean(
        live.paletteMode ||
        live.shortcutsOpen ||
        live.settingsOpen ||
        live.confirmCloseId ||
        live.quickCaptureOpen ||
        live.saveDialogOpen,
      );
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
        id !== 'quick-add' &&
        !(id === 'settings' && live.settingsOpen)
      ) {
        return;
      }
      if (id === 'palette') {
        event.preventDefault();
        setQuickCaptureOpen(false);
        setSaveDialogOpen(false);
        setShortcutsOpen(false);
        setPaletteMode((prev) => (prev ? null : 'all'));
        return;
      }
      if (id === 'quick-add') {
        event.preventDefault();
        openQuickCapture('');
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
  }, [onNavigate, onFocusPane, requestCloseTab, cycleTabs, openQuickCapture]);

  const activeRoute = activeTabRecord?.route ?? null;
  const subLabel = activeRoute ? routeSubLabel(activeRoute, loc) || undefined : undefined;
  const paletteOpen = paletteMode !== null;
  const favoriteActive = Boolean(activeTabRecord && isFavorite(ws, activeTabRecord.route));
  const favoriteLabel = favoriteActive
    ? ru
      ? 'Убрать из избранного'
      : 'Remove from favorites'
    : ru
      ? 'В избранное'
      : 'Add to favorites';
  const historyItems = activeTabRecord
    ? activeTabRecord.history.map((route, index) => {
        const active = index === activeTabRecord.historyIndex;
        return {
          label: routeTitle(route, loc),
          active,
          onClick: () => {
            if (active) return;
            workspaceActions.navigateActive(route, { locale: loc });
          },
        };
      })
    : [];
  const crumbRoot =
    activeRoute && activeRoute.subTab
      ? () => {
          workspaceActions.navigateActive({ tab: activeRoute.tab, subTab: null }, { locale: loc });
        }
      : undefined;
  const updateReady = updatePhase === 'ready';
  const updateError = updatePhase === 'error';
  const historyLabel = ru ? 'История вкладки' : 'Tab history';
  const updateLabel = updateError
    ? ru
      ? 'Ошибка обновления — открыть настройки'
      : 'Update error — open settings'
    : ru
      ? 'Обновление готово к установке'
      : 'Update ready to install';

  const rightControls = (
    <>
      {activeTabRecord ? (
        <button
          type="button"
          className={'d-titlebar-btn d-titlebar-fav' + (favoriteActive ? ' is-active' : '')}
          aria-pressed={favoriteActive}
          aria-label={favoriteLabel}
          title={favoriteLabel}
          onClick={() => workspaceActions.toggleFavorite(activeTabRecord.route)}
        >
          <span aria-hidden="true">{favoriteActive ? '★' : '☆'}</span>
        </button>
      ) : null}
      {activeTabRecord ? (
        <span className="d-titlebar-history-wrap" ref={historyWrapRef}>
          <button
            type="button"
            className="d-titlebar-btn d-titlebar-history"
            aria-haspopup="menu"
            aria-expanded={historyOpen}
            aria-label={historyLabel}
            title={historyLabel}
            onClick={() => setHistoryOpen((prev) => !prev)}
          >
            <DesktopIcon name="journal" size={15} />
          </button>
          {historyOpen ? (
            <div className="d-context-menu d-titlebar-history-menu" role="menu" aria-label={historyLabel}>
              {historyItems.map((item, index) => (
                <button
                  key={`${index}:${item.label}`}
                  type="button"
                  role="menuitem"
                  className={'d-context-item' + (item.active ? ' is-active' : '')}
                  data-history-index={index}
                  aria-current={item.active ? 'true' : undefined}
                  onClick={() => {
                    setHistoryOpen(false);
                    item.onClick();
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </span>
      ) : null}
      <span className="d-status-cluster">
        <span
          className="d-status-dot"
          data-state={online ? 'ok' : 'off'}
          role="img"
          aria-label={online ? (ru ? 'Онлайн' : 'Online') : ru ? 'Офлайн' : 'Offline'}
          title={online ? (ru ? 'Онлайн' : 'Online') : ru ? 'Офлайн' : 'Offline'}
        />
        {updateReady || updateError ? (
          <button
            type="button"
            className={'d-titlebar-btn d-status-btn' + (updateError ? ' is-error' : '')}
            aria-label={updateLabel}
            title={updateLabel}
            onClick={() => setSettingsOpen(true)}
          >
            <DesktopIcon name="refresh" size={15} />
          </button>
        ) : null}
      </span>
      {rightSlot}
    </>
  );

  return (
    <>
      <div className="d-ambient" aria-hidden="true">
        <DesktopAmbientArt />
      </div>
      <DesktopTitleBar
        activeLabel={activeInfo.ru}
        activeLabelEn={activeInfo.en}
        subLabel={subLabel}
        onCrumbSection={crumbRoot}
        onOpenPalette={openPalette}
        onBack={() => workspaceActions.backActive(loc)}
        onForward={() => workspaceActions.forwardActive(loc)}
        canBack={canBack}
        canForward={canForward}
        onQuickAdd={() => openQuickCapture('')}
        rightSlot={rightControls}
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
        onOpenNewWindow={(tabId) => {
          const tab = getWorkspaceState().tabs[tabId];
          if (tab) openInNewWindow(tab);
        }}
      />
      <DesktopSidebar
        groups={groups}
        footerItems={footerItems}
        activeTab={activeTab}
        onSelect={(target) => {
          if (target === 'start') {
            setPaletteMode(null);
            workspaceActions.newStartTab(getWorkspaceState().activePane, loc);
            return;
          }
          if (target === 'profile-settings') {
            setPaletteMode(null);
            setSettingsOpen(true);
            return;
          }
          onNavigate(target, { openSection: true });
        }}
        statusText={statusText}
        onOpenPalette={openPalette}
        favorites={favoritesLinks}
        recent={recentLinks}
        onSelectRoute={(route) => openRouteInActive(route)}
        workspaces={workspaces.map((preset) => ({
          id: preset.id,
          name: preset.name,
          onOpen: () => applyWorkspacePreset(preset),
          onDelete: () => saveWorkspaces(removeWorkspacePreset(workspaces, preset.id)),
        }))}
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
          if (target === 'start') {
            workspaceActions.newStartTab(getWorkspaceState().activePane, loc);
            return;
          }
          onNavigate(target, { openSection: isSectionTarget(target) });
        }}
        onAction={handleAction}
        recentIds={recentIds}
        onRemember={handleRemember}
        enableDataSearch={paletteOpen}
        openTabs={paletteOpen ? openTabsForPalette : undefined}
        onSelectTab={(tabId) => {
          workspaceActions.activateTab(tabId);
          setPaletteMode(null);
        }}
        onCloseTab={(tabId) => requestCloseTab(tabId)}
        onSplitTab={(tabId) => workspaceActions.moveTabToPane(tabId, 'p2')}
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
      {saveDialogOpen ? (
        <div
          className="d-dialog-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSaveDialogOpen(false);
          }}
        >
          <div
            className="d-dialog d-workspace-save-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="d-workspace-save-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setSaveDialogOpen(false);
              }
            }}
          >
            <div className="d-dialog-head">
              <h2 id="d-workspace-save-title" className="d-dialog-title">
                {ru ? 'Сохранить раскладку' : 'Save workspace'}
              </h2>
              <button
                type="button"
                className="d-dialog-close"
                aria-label={ru ? 'Закрыть' : 'Close'}
                onClick={() => setSaveDialogOpen(false)}
              >
                <DesktopIcon name="close" size={18} />
              </button>
            </div>
            <input
              type="text"
              className="d-dialog-input"
              value={presetName}
              onChange={(event) => setPresetName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  submitSaveDialog();
                } else if (event.key === 'Escape') {
                  event.stopPropagation();
                  setSaveDialogOpen(false);
                }
              }}
              aria-label={ru ? 'Имя раскладки' : 'Workspace name'}
              placeholder={ru ? 'Например, «Разбор крови»' : 'e.g. “Lab review”'}
              maxLength={48}
              autoFocus
            />
            <div className="d-confirm-actions">
              <button type="button" className="d-btn d-btn-ghost" onClick={() => setSaveDialogOpen(false)}>
                {ru ? 'Отмена' : 'Cancel'}
              </button>
              <button
                type="button"
                className="d-btn d-btn-primary"
                disabled={presetName.trim().length === 0}
                onClick={submitSaveDialog}
              >
                {ru ? 'Сохранить' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {restorePrompt ? (
        <div
          className="d-dialog-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRestorePrompt(false);
          }}
        >
          <div
            className="d-dialog d-restore-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="d-restore-session-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setRestorePrompt(false);
              }
            }}
          >
            <div className="d-dialog-head">
              <h2 id="d-restore-session-title" className="d-dialog-title">
                {ru ? 'Восстановить сессию?' : 'Restore session?'}
              </h2>
              <button
                type="button"
                className="d-dialog-close"
                aria-label={ru ? 'Закрыть' : 'Close'}
                onClick={() => setRestorePrompt(false)}
              >
                <DesktopIcon name="close" size={18} />
              </button>
            </div>
            <p className="d-restore-text">
              {ru
                ? `Приложение было закрыто аварийно. Открыто вкладок: ${restoreTabs}. Оставить их?`
                : `The app closed unexpectedly. Open tabs: ${restoreTabs}. Keep them?`}
            </p>
            <div className="d-confirm-actions">
              <button
                type="button"
                className="d-btn d-btn-ghost"
                onClick={() => {
                  workspaceActions.closeExtraTabs();
                  setRestorePrompt(false);
                }}
              >
                {ru ? 'Начать с Главной' : 'Start with Home'}
              </button>
              <button type="button" className="d-btn d-btn-primary" onClick={() => setRestorePrompt(false)} autoFocus>
                {ru ? 'Оставить вкладки' : 'Keep tabs'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <DesktopQuickCapture
        open={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        initialText={quickCaptureText}
      />
      <DesktopOnboarding open={onboardingOpen} onClose={closeOnboarding} />
      <DesktopWhatsNew open={whatsNewOpen} version={whatsNewVersion} onClose={closeWhatsNew} />
    </>
  );
};

export default DesktopChrome;
