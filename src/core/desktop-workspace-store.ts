/**
 * desktop-workspace-store.ts — внешний store рабочего пространства Windows
 * (React 18 useSyncExternalStore) поверх чистой модели desktop-workspace.ts.
 *
 * Персистентность — localStorage `he_desktop_workspace_v1`; битый/чужой JSON
 * восстанавливается в начальное состояние. Лёгкий core-модуль (без UI и
 * тяжёлых зависимостей): его читает App для маршрутизации, а всё desktop-UI
 * (tab rail, сплит, панели, палитра, настройки) живёт в desktop-only чанках.
 */

import { useSyncExternalStore } from 'react';
import {
  activatePane,
  activateTab,
  backInTab,
  closeAllExceptHome,
  closeOtherTabs,
  closeSecondaryPane,
  closeTab,
  closeTabsToRight,
  compactWorkspace,
  createInitialWorkspace,
  forwardInTab,
  getActiveTab,
  getPaneForTab,
  markTabPreview,
  moveTabToPane,
  navigateInTab,
  newStartTab,
  openPresetWorkspace,
  openRoute,
  reopenClosedTab,
  reorderTab,
  restoreWorkspace,
  serializeWorkspace,
  setSplitRatio,
  setTabDirty,
  setTabTitle,
  toggleFavorite,
  togglePinTab,
  toggleSplit,
  WORKSPACE_STORAGE_KEY,
  type CloseTabOptions,
  type NavigateTabOptions,
  type OpenRouteOptions,
  type ReorderPosition,
  type WorkspacePaneId,
  type WorkspaceRoute,
  type WorkspaceSection,
  type WorkspaceState,
} from './desktop-workspace';
import type { WorkspacePreset } from './desktop-workspaces';

/** Реэкспорт для потребителей store (App/оболочка). */
export { getActiveTab } from './desktop-workspace';

let current: WorkspaceState | null = null;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function persist(state: WorkspaceState): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(WORKSPACE_STORAGE_KEY, serializeWorkspace(state));
  } catch {
    // QuotaExceeded: пробуем компактную версию (истории ≤ 30, без лишних
    // закрытых/недавних); если и она не влезает — состояние живёт до
    // перезапуска, приложение продолжает работать.
    try {
      store.setItem(WORKSPACE_STORAGE_KEY, serializeWorkspace(compactWorkspace(state)));
    } catch {
      /* приватный режим/квота */
    }
  }
}

function emit(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      /* подписчик не должен ломать остальных */
    }
  }
}

export function getWorkspaceState(): WorkspaceState {
  if (!current) {
    let raw: string | null = null;
    try {
      raw = storage()?.getItem(WORKSPACE_STORAGE_KEY) ?? null;
    } catch {
      raw = null;
    }
    current = restoreWorkspace(raw);
  }
  return current;
}

/**
 * Поднять рабочее пространство из localStorage (старт App): перечитывает
 * сохранённое состояние и уведомляет подписчиков. В тестах изолирует
 * модульный singleton между монтированиями App.
 */
export function initDesktopWorkspaceFromStorage(): WorkspaceState {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(WORKSPACE_STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  return resetDesktopWorkspace(restoreWorkspace(raw), { persist: false });
}

export function subscribeWorkspace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Применяет чистый редьюсер к состоянию. Persist-ошибки и no-op (тот же объект)
 * не уведомляют подписчиков.
 */
export function updateWorkspace(reducer: (state: WorkspaceState) => WorkspaceState): WorkspaceState {
  const prev = getWorkspaceState();
  const next = reducer(prev);
  if (!next || next === prev) return prev;
  current = { ...next, updatedAt: Date.now() };
  persist(current);
  emit();
  return current;
}

/** Сброс состояния (используется при импорте/сбросе данных и в тестах). */
export function resetDesktopWorkspace(next?: WorkspaceState, options?: { persist?: boolean }): WorkspaceState {
  current = next ?? createInitialWorkspace();
  if (options?.persist !== false) persist(current);
  emit();
  return current;
}

export const workspaceActions = {
  openRoute(route: WorkspaceRoute, options?: OpenRouteOptions): WorkspaceState {
    return updateWorkspace((state) => openRoute(state, route, options));
  },
  openSection(section: WorkspaceSection, subTab: string | null = null, options?: OpenRouteOptions): WorkspaceState {
    return updateWorkspace((state) => openRoute(state, { tab: section, subTab }, options));
  },
  newStartTab(pane?: WorkspacePaneId, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
    return updateWorkspace((state) => newStartTab(state, pane, locale));
  },
  activateTab(tabId: string): WorkspaceState {
    return updateWorkspace((state) => activateTab(state, tabId));
  },
  activatePane(pane: WorkspacePaneId): WorkspaceState {
    return updateWorkspace((state) => activatePane(state, pane));
  },
  navigateInTab(tabId: string, route: WorkspaceRoute, options?: NavigateTabOptions): WorkspaceState {
    return updateWorkspace((state) => navigateInTab(state, tabId, route, options));
  },
  /** Навигация в активной вкладке активной панели. */
  navigateActive(route: WorkspaceRoute, options?: NavigateTabOptions): WorkspaceState {
    return updateWorkspace((state) => {
      const active = getActiveTab(state, state.activePane);
      if (!active) return openRoute(state, route, options);
      return navigateInTab(state, active.id, route, options);
    });
  },
  backInTab(tabId: string, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
    return updateWorkspace((state) => backInTab(state, tabId, locale));
  },
  forwardInTab(tabId: string, locale: 'ru' | 'en' = 'ru'): WorkspaceState {
    return updateWorkspace((state) => forwardInTab(state, tabId, locale));
  },
  backActive(locale: 'ru' | 'en' = 'ru'): WorkspaceState {
    return updateWorkspace((state) => {
      const active = getActiveTab(state);
      return active ? backInTab(state, active.id, locale) : state;
    });
  },
  forwardActive(locale: 'ru' | 'en' = 'ru'): WorkspaceState {
    return updateWorkspace((state) => {
      const active = getActiveTab(state);
      return active ? forwardInTab(state, active.id, locale) : state;
    });
  },
  closeTab(tabId: string, options?: CloseTabOptions): WorkspaceState {
    return updateWorkspace((state) => closeTab(state, tabId, options));
  },
  closeOtherTabs(tabId: string): WorkspaceState {
    return updateWorkspace((state) => closeOtherTabs(state, tabId));
  },
  closeTabsToRight(tabId: string): WorkspaceState {
    return updateWorkspace((state) => closeTabsToRight(state, tabId));
  },
  reopenClosedTab(pane?: WorkspacePaneId): WorkspaceState {
    return updateWorkspace((state) => reopenClosedTab(state, pane));
  },
  togglePinTab(tabId: string): WorkspaceState {
    return updateWorkspace((state) => togglePinTab(state, tabId));
  },
  setTabTitle(tabId: string, title: string): WorkspaceState {
    return updateWorkspace((state) => setTabTitle(state, tabId, title));
  },
  setTabDirty(tabId: string, dirty: boolean): WorkspaceState {
    return updateWorkspace((state) => setTabDirty(state, tabId, dirty));
  },
  reorderTab(tabId: string, targetTabId: string, position: ReorderPosition = 'before'): WorkspaceState {
    return updateWorkspace((state) => reorderTab(state, tabId, targetTabId, position));
  },
  moveTabToPane(tabId: string, pane: WorkspacePaneId): WorkspaceState {
    return updateWorkspace((state) => moveTabToPane(state, tabId, pane));
  },
  toggleSplit(locale: 'ru' | 'en' = 'ru'): WorkspaceState {
    return updateWorkspace((state) => toggleSplit(state, locale));
  },
  closeSecondaryPane(): WorkspaceState {
    return updateWorkspace((state) => closeSecondaryPane(state));
  },
  setSplitRatio(ratio: number): WorkspaceState {
    return updateWorkspace((state) => setSplitRatio(state, ratio));
  },
  toggleFavorite(route: WorkspaceRoute): WorkspaceState {
    return updateWorkspace((state) => toggleFavorite(state, route));
  },
  /** Пометить вкладку как preview (временную) в её панели. */
  previewTab(tabId: string): WorkspaceState {
    return updateWorkspace((state) => markTabPreview(state, tabId));
  },
  /** «Начать с Главной»: оставить только домашнюю вкладку (после сбоя). */
  closeExtraTabs(): WorkspaceState {
    return updateWorkspace((state) => closeAllExceptHome(state));
  },
  /** Применить рабочее пространство (пресет раскладки) к текущему состоянию. */
  applyPreset(preset: WorkspacePreset): WorkspaceState {
    return updateWorkspace((state) => openPresetWorkspace(state, preset));
  },
};

export function useDesktopWorkspace(): WorkspaceState {
  return useSyncExternalStore(subscribeWorkspace, getWorkspaceState, getWorkspaceState);
}

/** Активная вкладка активной панели (удобный селектор). */
export function activeWorkspaceTab(state: WorkspaceState): ReturnType<typeof getActiveTab> {
  return getActiveTab(state, state.activePane);
}

export function tabPane(state: WorkspaceState, tabId: string): WorkspacePaneId | null {
  return getPaneForTab(state, tabId);
}
