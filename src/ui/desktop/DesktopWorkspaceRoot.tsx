/**
 * DesktopWorkspaceRoot.tsx — корень рабочего пространства Windows-версии
 * (Precision Glass Workspace §11.4): рендерит активную вкладку основной панели
 * (и второй панели в режиме сплита). Неактивные вкладки размонтированы
 * (single active mount): их состояние восстанавливается из сторов экранов.
 *
 * App передаёт renderScreen(route, key, ctx); ctx.open навигирует внутри
 * конкретной вкладки (история пишется в неё, а не в глобальный роутер).
 */

import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useDesktopWorkspace, workspaceActions } from '../../core/desktop-workspace-store';
import type { WorkspacePaneId, WorkspacePaneState, WorkspaceRoute, WorkspaceTab } from '../../core/desktop-workspace';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopSplitPane } from './DesktopSplitPane';
import { DesktopStart } from './DesktopStart';
import { tabRailSubtitle } from './DesktopTabRail';

export interface DesktopWorkspaceRenderContext {
  tabId: string;
  paneId: WorkspacePaneId;
  /** Переход внутри этой вкладки (пишет в её историю). */
  open: (route: WorkspaceRoute, options?: { title?: string; newTab?: boolean }) => void;
  /** Пометить вкладку как имеющую несохранённые изменения (подтверждение закрытия). */
  setDirty: (dirty: boolean) => void;
  /** Задать заголовок вкладки (отображается в ленте/крошках). */
  setTitle: (title: string) => void;
  /** Пометить вкладку как preview (временную) — заменится следующей навигацией. */
  preview: () => void;
}

export interface DesktopWorkspaceRootProps {
  renderScreen: (route: WorkspaceRoute, key: string, ctx: DesktopWorkspaceRenderContext) => React.ReactNode;
  /** Минимальная ширина панели для сплита (px); уже — сплит не рендерится. */
  splitMinWidth?: number;
}

/**
 * Контекст активной панели: провайдер оборачивает содержимое каждой панели
 * (в сплите — `activePane === paneId`, без сплита — `true`). Вне провайдера
 * панель считается активной (дефолт `true`).
 */
export const DesktopPaneActiveContext = React.createContext<boolean>(true);

/**
 * Активна ли панель (для паузы rAF/таймеров тяжёлых экранов в сплите).
 * Без аргумента берёт значение из контекста текущей панели (вне провайдера —
 * `true`); с `pane` считает по состоянию workspace (как раньше).
 */
export function useDesktopPaneActive(pane?: WorkspacePaneId): boolean {
  const state = useDesktopWorkspace();
  const contextActive = useContext(DesktopPaneActiveContext);
  if (pane === undefined) return contextActive;
  if (!state.panes.p2) return true;
  return state.activePane === pane;
}

interface PaneRender {
  tab: WorkspaceTab | null;
  node: React.ReactNode;
}

const TAB_DRAG_MIME = 'application/x-he-tab';

/** Несёт ли drag вкладку рабочего пространства (свой MIME из DesktopTabRail). */
function isTabDragEvent(event: React.DragEvent<HTMLElement>): boolean {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return false;
  const types = dataTransfer.types as unknown;
  if (!types) return false;
  if (Array.isArray(types)) return types.includes(TAB_DRAG_MIME);
  if (typeof types === 'string') return types.includes(TAB_DRAG_MIME);
  if (typeof (types as DOMStringList).contains === 'function') {
    try {
      return (types as DOMStringList).contains(TAB_DRAG_MIME);
    } catch {
      return false;
    }
  }
  try {
    return Array.from(types as ArrayLike<string>).includes(TAB_DRAG_MIME);
  } catch {
    return false;
  }
}

export const DesktopWorkspaceRoot: React.FC<DesktopWorkspaceRootProps> = ({ renderScreen, splitMinWidth = 1000 }) => {
  const state = useDesktopWorkspace();
  const locale = useLocale();
  const loc: 'ru' | 'en' = locale === 'en' ? 'en' : 'ru';
  const { panes, activePane, splitRatio } = state;
  const [narrow, setNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < splitMinWidth : false,
  );
  const [dropSide, setDropSide] = useState<'left' | 'right' | null>(null);

  const sideForEvent = useCallback((event: React.DragEvent<HTMLElement>): 'left' | 'right' => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left + rect.width / 2 ? 'left' : 'right';
  }, []);

  const handleDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!isTabDragEvent(event)) return;
      event.preventDefault();
      try {
        event.dataTransfer.dropEffect = 'move';
      } catch {
        /* dataTransfer может быть только для чтения */
      }
      const side = sideForEvent(event);
      setDropSide((prev) => (prev === side ? prev : side));
    },
    [sideForEvent],
  );

  const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    const related = event.relatedTarget as Node | null;
    if (related && typeof event.currentTarget.contains === 'function' && event.currentTarget.contains(related)) {
      return;
    }
    setDropSide(null);
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!isTabDragEvent(event)) return;
      event.preventDefault();
      let tabId = '';
      try {
        tabId = event.dataTransfer.getData(TAB_DRAG_MIME);
      } catch {
        tabId = '';
      }
      const side = sideForEvent(event);
      setDropSide(null);
      if (!tabId) return;
      workspaceActions.moveTabToPane(tabId, side === 'right' ? 'p2' : 'p1');
    },
    [sideForEvent],
  );

  // Сплит недоступен на узком окне: следим за ресайзом (расширение окна
  // возвращает вторую панель, сужение — показывает активную панель целиком).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setNarrow(window.innerWidth < splitMinWidth);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [splitMinWidth]);

  const renderPane = useCallback(
    (paneId: WorkspacePaneId, pane: WorkspacePaneState | null): PaneRender => {
      if (!pane || !pane.activeTabId) return { tab: null, node: null };
      const tab = state.tabs[pane.activeTabId];
      if (!tab) return { tab: null, node: null };
      const key = `ws-${tab.id}-${tab.route.tab}-${tab.route.subTab ?? 'main'}-${tab.nonce}`;
      const ctx: DesktopWorkspaceRenderContext = {
        tabId: tab.id,
        paneId,
        open: (route, options) => {
          if (options?.newTab) {
            workspaceActions.openRoute(route, { newTab: true, title: options.title, pane: paneId });
            return;
          }
          workspaceActions.navigateInTab(tab.id, route, { title: options?.title });
        },
        setDirty: (dirty) => {
          workspaceActions.setTabDirty(tab.id, dirty === true);
        },
        setTitle: (title) => {
          workspaceActions.setTabTitle(tab.id, title);
        },
        preview: () => {
          workspaceActions.previewTab(tab.id);
        },
      };
      let screen: React.ReactNode;
      if (tab.route.tab === 'start' && !tab.route.subTab) {
        // Вкладка «Старт» (Ctrl+T): лёгкий экран без тяжёлых данных.
        const list = [...state.panes.p1.tabIds, ...(state.panes.p2?.tabIds ?? [])]
          .map((id) => state.tabs[id])
          .filter((item): item is WorkspaceTab => Boolean(item) && item.id !== tab.id)
          .slice(0, 8)
          .map((item) => ({
            id: item.id,
            title: item.title,
            subtitle: tabRailSubtitle(item, loc),
            section: item.route.tab,
          }));
        screen = (
          <DesktopStart
            tabs={list}
            favorites={state.favorites}
            onOpenTab={(id) => workspaceActions.activateTab(id)}
            onOpen={(route, opts) => workspaceActions.navigateInTab(tab.id, route, { title: opts?.title })}
            onOpenPalette={() => window.dispatchEvent(new Event('he:desktop-open-palette'))}
            onNewTab={() => workspaceActions.newStartTab(paneId, loc)}
            locale={loc}
          />
        );
      } else {
        screen = renderScreen(tab.route, key, ctx);
      }
      const paneActive = !state.panes.p2 || state.activePane === paneId;
      const content = (
        <DesktopPaneActiveContext.Provider value={paneActive} key={key}>
          <div
            className="d-pane-screen"
            data-screen-tab={tab.route.tab}
            data-screen-subtab={tab.route.subTab ?? ''}
            data-workspace-tab={tab.id}
          >
            {screen}
          </div>
        </DesktopPaneActiveContext.Provider>
      );
      return { tab, node: content };
    },
    [state.tabs, state.panes, state.activePane, state.favorites, renderScreen, loc],
  );

  const primary = renderPane('p1', panes.p1);
  const hasSplit = Boolean(panes.p2 && panes.p2.activeTabId && state.tabs[panes.p2.activeTabId]);
  const secondary = hasSplit ? renderPane('p2', panes.p2) : { tab: null, node: null };

  const dropHandlers = {
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
  };
  const dropOverlay = dropSide ? (
    <div className={`d-split-drop d-split-drop--${dropSide}`} aria-hidden="true">
      {pick(loc, 'Открыть в сплите', 'Open in split')}
    </div>
  ) : null;

  // Сплит недоступен на узком окне: вторая панель скрыта, вкладки остаются в
  // общем пуле и доступны из ленты.
  if (hasSplit && !narrow) {
    return (
      <div
        className="d-workspace"
        id="d-workspace"
        tabIndex={-1}
        data-desktop="workspace"
        data-panes="2"
        data-active-pane={activePane}
        {...dropHandlers}
      >
        <DesktopSplitPane
          ratio={splitRatio}
          onChangeRatio={(ratio) => workspaceActions.setSplitRatio(ratio)}
          onResetRatio={() => workspaceActions.setSplitRatio(0.5)}
          activePane={activePane}
          onActivatePane={(pane) => workspaceActions.activatePane(pane)}
          primary={primary.node}
          secondary={secondary.node}
        />
        {dropOverlay}
      </div>
    );
  }

  // На узком окне показываем активную панель целиком (вкладки обеих панелей
  // доступны из ленты; сплит вернётся при расширении окна).
  const singlePaneId: WorkspacePaneId = activePane === 'p2' && panes.p2 ? 'p2' : 'p1';
  const single = singlePaneId === 'p2' ? secondary : primary;

  return (
    <div
      className="d-workspace"
      id="d-workspace"
      tabIndex={-1}
      data-desktop="workspace"
      data-panes="1"
      data-active-pane={singlePaneId}
      data-split-pending={hasSplit ? '1' : undefined}
      {...dropHandlers}
    >
      <section
        className="d-pane is-active"
        data-pane={singlePaneId}
        id={`d-pane-${singlePaneId}`}
        aria-label={loc === 'en' ? 'Main pane' : 'Основная панель'}
        tabIndex={-1}
      >
        <div className="d-pane-body" id={`d-pane-body-${singlePaneId}`}>
          {single.node}
        </div>
      </section>
      {dropOverlay}
    </div>
  );
};

export default DesktopWorkspaceRoot;
