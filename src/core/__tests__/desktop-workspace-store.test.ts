// @vitest-environment jsdom
/**
 * desktop-workspace-store.test.ts — внешний store рабочего пространства:
 * updateWorkspace (no-op без emit, persist), устойчивость к QuotaExceeded
 * (компактная запись), initDesktopWorkspaceFromStorage и resetDesktopWorkspace.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialWorkspace, openRoute, serializeWorkspace, WORKSPACE_STORAGE_KEY } from '../desktop-workspace';
import {
  getWorkspaceState,
  initDesktopWorkspaceFromStorage,
  resetDesktopWorkspace,
  subscribeWorkspace,
  updateWorkspace,
  workspaceActions,
} from '../desktop-workspace-store';

beforeEach(() => {
  localStorage.clear();
  resetDesktopWorkspace(createInitialWorkspace(1000), { persist: false });
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetDesktopWorkspace(createInitialWorkspace(1000), { persist: false });
});

describe('desktop-workspace-store', () => {
  it('1. updateWorkspace: no-op (тот же объект состояния) не уведомляет подписчиков и не пишет storage', () => {
    const listener = vi.fn();
    const off = subscribeWorkspace(listener);
    try {
      const before = getWorkspaceState();
      const result = updateWorkspace((state) => state);
      expect(result).toBe(before);
      expect(listener).not.toHaveBeenCalled();
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
    } finally {
      off();
    }
  });

  it('2. updateWorkspace: изменение уведомляет подписчиков и сохраняет состояние в he_desktop_workspace_v1', () => {
    const listener = vi.fn();
    const off = subscribeWorkspace(listener);
    try {
      const next = updateWorkspace((state) => openRoute(state, { tab: 'labs', subTab: 'diary' }));
      expect(listener).toHaveBeenCalledTimes(1);
      expect(next.panes.p1.tabIds).toHaveLength(2);
      const saved = JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY) || '{}');
      expect(saved.version).toBe(1);
      expect(saved.tabs[saved.panes.p1.activeTabId].route).toEqual({ tab: 'labs', subTab: 'diary' });
      expect(getWorkspaceState()).toBe(next);
    } finally {
      off();
    }
  });

  it('3. QuotaExceeded: первая запись падает — store пробует компактную версию и не роняет приложение', () => {
    // Наполняем историю активной вкладки, чтобы компактная запись отличалась.
    let state = openRoute(createInitialWorkspace(1000), { tab: 'labs', subTab: null });
    const id = state.panes.p1.activeTabId!;
    for (let i = 0; i < 40; i += 1) state = openRoute(state, { tab: 'labs', subTab: `h${i}` });
    resetDesktopWorkspace(state, { persist: false });
    const listener = vi.fn();
    const off = subscribeWorkspace(listener);
    const data = new Map<string, string>();
    let calls = 0;
    const customStorage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        calls += 1;
        if (key === WORKSPACE_STORAGE_KEY && calls === 1) {
          const error = new Error('QuotaExceededError');
          error.name = 'QuotaExceededError';
          throw error;
        }
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
      clear: () => {
        data.clear();
      },
    };
    const storageSpy = vi.spyOn(window, 'localStorage', 'get').mockReturnValue(customStorage as unknown as Storage);
    try {
      const next = workspaceActions.navigateActive({ tab: 'labs', subTab: 'after-quota' });
      expect(next.tabs[id].route).toEqual({ tab: 'labs', subTab: 'after-quota' });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(calls).toBe(2);
      const saved = JSON.parse(data.get(WORKSPACE_STORAGE_KEY) || '{}');
      expect(saved.version).toBe(1);
      expect(saved.tabs[id].route).toEqual({ tab: 'labs', subTab: 'after-quota' });
      // Компактная запись: история ≤ 30 (а не 42).
      expect(saved.tabs[id].history.length).toBeLessThanOrEqual(30);
    } finally {
      storageSpy.mockRestore();
      off();
    }
  });

  it('4. initDesktopWorkspaceFromStorage поднимает сохранённое состояние и уведомляет подписчиков', () => {
    const saved = serializeWorkspace(openRoute(createInitialWorkspace(1), { tab: 'training', subTab: 'diary' }));
    resetDesktopWorkspace(createInitialWorkspace(1), { persist: false });
    localStorage.setItem(WORKSPACE_STORAGE_KEY, saved);
    const listener = vi.fn();
    const off = subscribeWorkspace(listener);
    try {
      const restored = initDesktopWorkspaceFromStorage();
      expect(listener).toHaveBeenCalledTimes(1);
      const active = restored.tabs[restored.panes.p1.activeTabId!];
      expect(active.route).toEqual({ tab: 'training', subTab: 'diary' });
      expect(getWorkspaceState().tabs['tab-1'].route.tab).toBe('home');
    } finally {
      off();
    }
  });

  it('5. initDesktopWorkspaceFromStorage с битым JSON возвращает начальное состояние', () => {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, '{broken');
    const state = initDesktopWorkspaceFromStorage();
    expect(state.panes.p1.tabIds).toEqual(['tab-1']);
    expect(state.tabs['tab-1'].route).toEqual({ tab: 'home', subTab: null });
  });

  it('6. resetDesktopWorkspace(persist:false) не пишет в storage; persist по умолчанию — пишет', () => {
    resetDesktopWorkspace(createInitialWorkspace(5), { persist: false });
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
    resetDesktopWorkspace(createInitialWorkspace(6));
    const saved = JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY) || '{}');
    expect(saved.version).toBe(1);
    expect(saved.panes.p1.tabIds).toEqual(['tab-1']);
  });

  it('7. applyPreset применяет раскладку из пресета, уведомляет подписчиков и пишет storage', () => {
    const listener = vi.fn();
    const off = subscribeWorkspace(listener);
    try {
      const preset = {
        id: 'ws-a',
        name: 'Анализы',
        p1: {
          routes: [
            { tab: 'home' as const, subTab: null },
            { tab: 'labs' as const, subTab: 'trends' },
          ],
          activeIndex: 1,
        },
        p2: { routes: [{ tab: 'notes' as const, subTab: null }], activeIndex: 0 },
        ratio: 0.64,
      };
      const next = workspaceActions.applyPreset(preset);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(next.panes.p1.tabIds).toHaveLength(2);
      expect(next.tabs[next.panes.p1.activeTabId!].route).toEqual({ tab: 'labs', subTab: 'trends' });
      expect(next.panes.p2?.tabIds).toHaveLength(1);
      expect(next.tabs[next.panes.p2!.activeTabId!].route).toEqual({ tab: 'notes', subTab: null });
      expect(next.splitRatio).toBe(0.64);
      expect(next.activePane).toBe('p1');
      expect(getWorkspaceState()).toBe(next);
      const saved = JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY) || '{}');
      expect(saved.version).toBe(1);
      expect(saved.panes.p1.tabIds).toHaveLength(2);
      expect(saved.tabs[saved.panes.p1.activeTabId].route).toEqual({ tab: 'labs', subTab: 'trends' });
      expect(saved.splitRatio).toBe(0.64);
    } finally {
      off();
    }
  });
});
