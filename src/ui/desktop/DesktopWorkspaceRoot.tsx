/**
 * DesktopWorkspaceRoot.tsx — корень рабочего пространства Windows-версии
 * (Precision Glass Workspace §11.4): рендерит активную вкладку основной панели
 * (и второй панели в режиме сплита). Неактивные вкладки размонтированы
 * (single active mount): их состояние восстанавливается из сторов экранов.
 *
 * App передаёт renderScreen(route, key, ctx); ctx.open навигирует внутри
 * конкретной вкладки (история пишется в неё, а не в глобальный роутер).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useDesktopWorkspace, workspaceActions } from '../../core/desktop-workspace-store';
import type { WorkspacePaneId, WorkspacePaneState, WorkspaceRoute, WorkspaceTab } from '../../core/desktop-workspace';
import { useLocale } from '../../data/interactions-labels';
import { DesktopSplitPane } from './DesktopSplitPane';
import { DesktopStart } from './DesktopStart';
import { tabRailSubtitle } from './DesktopTabRail';

export interface DesktopWorkspaceRenderContext {
  tabId: string;
  paneId: WorkspacePaneId;
  /** Переход внутри этой вкладки (пишет в её историю). */
  open: (route: WorkspaceRoute, options?: { title?: string; newTab?: boolean }) => void;
}

export interface DesktopWorkspaceRootProps {
  renderScreen: (route: WorkspaceRoute, key: string, ctx: DesktopWorkspaceRenderContext) => React.ReactNode;
  /** Минимальная ширина панели для сплита (px); уже — сплит не рендерится. */
  splitMinWidth?: number;
}

/** Активна ли панель (для паузы rAF/таймеров тяжёлых экранов в сплите). */
export function useDesktopPaneActive(pane: WorkspacePaneId): boolean {
  const state = useDesktopWorkspace();
  if (!state.panes.p2) return true;
  return state.activePane === pane;
}

interface PaneRender {
  tab: WorkspaceTab | null;
  node: React.ReactNode;
}

export const DesktopWorkspaceRoot: React.FC<DesktopWorkspaceRootProps> = ({ renderScreen, splitMinWidth = 1000 }) => {
  const state = useDesktopWorkspace();
  const locale = useLocale();
  const loc: 'ru' | 'en' = locale === 'en' ? 'en' : 'ru';
  const { panes, activePane, splitRatio } = state;
  const [narrow, setNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < splitMinWidth : false,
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
      const content = (
        <div
          className="d-pane-screen"
          key={key}
          data-screen-tab={tab.route.tab}
          data-screen-subtab={tab.route.subTab ?? ''}
          data-workspace-tab={tab.id}
        >
          {screen}
        </div>
      );
      return { tab, node: content };
    },
    [state.tabs, state.panes, state.favorites, renderScreen, loc],
  );

  const primary = renderPane('p1', panes.p1);
  const hasSplit = Boolean(panes.p2 && panes.p2.activeTabId && state.tabs[panes.p2.activeTabId]);
  const secondary = hasSplit ? renderPane('p2', panes.p2) : { tab: null, node: null };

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
    </div>
  );
};

export default DesktopWorkspaceRoot;
