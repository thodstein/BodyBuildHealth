import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeAllExceptHome,
  createInitialWorkspace,
  markTabPreview,
  openRoute,
  type WorkspaceState,
} from '../desktop-workspace';
import { getWorkspaceState, resetDesktopWorkspace, workspaceActions } from '../desktop-workspace-store';
import {
  SESSION_CLEAN_KEY,
  attachCleanExitListeners,
  beginSession,
  markCleanExit,
  shouldOfferRestore,
} from '../desktop-session';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function withExtraTabs(): { state: WorkspaceState; notesId: string; labsId: string } {
  let state = createInitialWorkspace(1000);
  state = openRoute(state, { tab: 'notes', subTab: null }, { newTab: true, title: 'Заметки' });
  const notesId = state.panes.p1.activeTabId as string;
  state = openRoute(state, { tab: 'labs', subTab: null }, { newTab: true, title: 'Анализы' });
  const labsId = state.panes.p1.activeTabId as string;
  return { state, notesId, labsId };
}

describe('desktop-workspace — preview и «Начать с Главной» (W5-23)', () => {
  it('1. markTabPreview: помечает вкладку preview и снимает preview с других вкладок панели', () => {
    const { state, notesId, labsId } = withExtraTabs();
    const first = markTabPreview(state, notesId);
    expect(first.tabs[notesId].preview).toBe(true);
    const second = markTabPreview(first, labsId);
    expect(second.tabs[labsId].preview).toBe(true);
    expect(second.tabs[notesId].preview).toBe(false);
    expect(markTabPreview(second, labsId)).toBe(second);
  });

  it('2. markTabPreview игнорирует home/pinned/dirty/неизвестные вкладки', () => {
    const { state, notesId } = withExtraTabs();
    const homeId = state.panes.p1.tabIds[0];
    expect(markTabPreview(state, homeId)).toBe(state);
    expect(markTabPreview(state, 'нет-такой')).toBe(state);
    const pinned = {
      ...state,
      tabs: { ...state.tabs, [notesId]: { ...state.tabs[notesId], pinned: true } },
    };
    expect(markTabPreview(pinned, notesId)).toBe(pinned);
    const dirty = {
      ...state,
      tabs: { ...state.tabs, [notesId]: { ...state.tabs[notesId], dirty: true } },
    };
    expect(markTabPreview(dirty, notesId)).toBe(dirty);
  });

  it('3. closeAllExceptHome оставляет только «Главную» в p1 и закрывает сплит', () => {
    const { state } = withExtraTabs();
    let split = openRoute(state, { tab: 'articles', subTab: null }, { newTab: true, pane: 'p2', title: 'Статьи' });
    split = { ...split, activePane: 'p2' };
    const closed = closeAllExceptHome(split);
    expect(closed.panes.p1.tabIds).toHaveLength(1);
    expect(closed.tabs[closed.panes.p1.tabIds[0]].route.tab).toBe('home');
    expect(closed.panes.p2).toBeNull();
    expect(closed.activePane).toBe('p1');
    expect(Object.keys(closed.tabs)).toHaveLength(1);
    // повторный вызов — no-op
    expect(closeAllExceptHome(closed)).toBe(closed);
  });

  it('4. store actions previewTab/closeExtraTabs работают через updateWorkspace', () => {
    const { state } = withExtraTabs();
    resetDesktopWorkspace(state, { persist: false });
    const notesId = state.panes.p1.tabIds[1];
    workspaceActions.previewTab(notesId);
    expect(getWorkspaceState().tabs[notesId].preview).toBe(true);
    workspaceActions.closeExtraTabs();
    const next = getWorkspaceState();
    expect(next.panes.p1.tabIds).toHaveLength(1);
    expect(Object.values(next.tabs)[0].route.tab).toBe('home');
  });
});

describe('desktop-session — маркер штатного выхода', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. первый запуск (ключа нет) не считается аварийным; beginSession ставит маркер 0', () => {
    const storage = memoryStorage();
    const session = beginSession(storage);
    expect(session.wasUnclean).toBe(false);
    expect(storage.data.get(SESSION_CLEAN_KEY)).toBe('0');
  });

  it('2. markCleanExit → следующий beginSession чистый; после «падения» (маркер 0) — аварийный', () => {
    const storage = memoryStorage();
    beginSession(storage);
    markCleanExit(storage);
    expect(storage.data.get(SESSION_CLEAN_KEY)).toBe('1');
    expect(beginSession(storage).wasUnclean).toBe(false);
    // имитируем падение: маркер остался '0'
    expect(storage.data.get(SESSION_CLEAN_KEY)).toBe('0');
    expect(beginSession(storage).wasUnclean).toBe(true);
  });

  it('3. shouldOfferRestore: только при аварии и > 1 вкладки', () => {
    expect(shouldOfferRestore(true, 2)).toBe(true);
    expect(shouldOfferRestore(true, 1)).toBe(false);
    expect(shouldOfferRestore(false, 4)).toBe(false);
    expect(shouldOfferRestore(true, Number.NaN)).toBe(false);
  });

  it('4. attachCleanExitListeners: beforeunload/pagehide пишут маркер, отписка снимает слушателей', () => {
    const storage = memoryStorage();
    const handlers = new Map<string, Set<() => void>>();
    const target = {
      addEventListener: (type: string, fn: () => void) => {
        if (!handlers.has(type)) handlers.set(type, new Set());
        handlers.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        handlers.get(type)?.delete(fn);
      },
    };
    const detach = attachCleanExitListeners(target, storage);
    expect(handlers.get('beforeunload')?.size).toBe(1);
    expect(handlers.get('pagehide')?.size).toBe(1);
    handlers.get('beforeunload')?.forEach((fn) => fn());
    expect(storage.data.get(SESSION_CLEAN_KEY)).toBe('1');
    detach();
    expect(handlers.get('beforeunload')?.size).toBe(0);
    expect(handlers.get('pagehide')?.size).toBe(0);
  });
});
