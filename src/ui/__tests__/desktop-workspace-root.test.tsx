/**
 * desktop-workspace-root.test.tsx — корень рабочего пространства: рендер
 * активной вкладки через renderScreen, ctx.open (история/новая вкладка),
 * сплит на две панели, «Старт» на вкладке start, узкое окно (<900) без сплита.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { createInitialWorkspace, openRoute, toggleSplit, type WorkspaceRoute } from '../../core/desktop-workspace';
import { getWorkspaceState, resetDesktopWorkspace, workspaceActions } from '../../core/desktop-workspace-store';
import { DesktopWorkspaceRoot } from '../desktop/DesktopWorkspaceRoot';

let captured: {
  route: WorkspaceRoute;
  key: string;
  open: any;
  setDirty: any;
  setTitle: any;
  tabId: string;
  paneId: string;
}[] = [];

function renderRoot() {
  const renderScreen = vi.fn((route: WorkspaceRoute, key: string, ctx: any) => {
    captured.push({
      route,
      key,
      open: ctx.open,
      setDirty: ctx.setDirty,
      setTitle: ctx.setTitle,
      tabId: ctx.tabId,
      paneId: ctx.paneId,
    });
    return (
      <div data-testid={`screen-${route.tab}-${route.subTab ?? 'main'}`}>
        <span>{key}</span>
      </div>
    );
  });
  const view = render(<DesktopWorkspaceRoot renderScreen={renderScreen} />);
  return { ...view, renderScreen };
}

function fireTabDrag(el: HTMLElement, type: string, clientX: number, tabId: string | null) {
  const dataTransfer = {
    types: tabId === null ? ['text/plain'] : ['application/x-he-tab', 'text/plain'],
    dropEffect: '',
    getData: vi.fn((mime: string) => (mime === 'application/x-he-tab' ? (tabId ?? '') : '')),
    setData: vi.fn(),
  };
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 40 });
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  act(() => {
    el.dispatchEvent(event);
  });
  return { dataTransfer, event };
}

beforeEach(() => {
  setLocale('ru');
  captured = [];
  resetDesktopWorkspace(createInitialWorkspace(1000), { persist: false });
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopWorkspaceRoot', () => {
  it('1. рендерит активную вкладку через renderScreen с ключом по вкладке/nonce', () => {
    const { renderScreen } = renderRoot();
    expect(renderScreen).toHaveBeenCalledTimes(1);
    expect(captured[0].route).toEqual({ tab: 'home', subTab: null });
    expect(captured[0].key).toContain('ws-tab-1-home-main-0');
    expect(captured[0].paneId).toBe('p1');
    expect(screen.getByTestId('screen-home-main')).not.toBeNull();

    const workspace = document.getElementById('d-workspace');
    expect(workspace).not.toBeNull();
    expect(workspace?.getAttribute('tabindex')).toBe('-1');
    expect(workspace?.getAttribute('data-panes')).toBe('1');
    expect(document.querySelector('.d-pane.is-active')?.getAttribute('aria-label')).toBe('Основная панель');
  });

  it('2. openRoute меняет отображаемый экран; переключение вкладок монтирует только активную', () => {
    const { renderScreen } = renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: 'diary' });
    });
    expect(screen.getByTestId('screen-labs-diary')).not.toBeNull();
    expect(screen.queryByTestId('screen-home-main')).toBeNull();
    act(() => {
      workspaceActions.activateTab('tab-1');
    });
    expect(screen.getByTestId('screen-home-main')).not.toBeNull();
    expect(screen.queryByTestId('screen-labs-diary')).toBeNull();
    expect(renderScreen.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('3. ctx.open навигирует в конкретной вкладке и пишет историю (nonce обновляет key)', () => {
    renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'training', subTab: null });
    });
    const trainingTab = getWorkspaceState().panes.p1.activeTabId!;
    const last = captured[captured.length - 1];
    expect(last.route).toEqual({ tab: 'training', subTab: null });
    const keyBefore = last.key;
    act(() => {
      last.open({ tab: 'training', subTab: 'diary' }, { title: 'Дневник тренировок' });
    });
    const state = getWorkspaceState();
    const tab = state.tabs[trainingTab];
    expect(tab.route).toEqual({ tab: 'training', subTab: 'diary' });
    expect(tab.history).toHaveLength(2);
    expect(tab.title).toBe('Дневник тренировок');
    const after = captured[captured.length - 1];
    expect(after.key).not.toBe(keyBefore);
    expect(screen.getByTestId('screen-training-diary')).not.toBeNull();
  });

  it('4. ctx.open с newTab открывает новую вкладку (transient)', () => {
    renderRoot();
    const last = captured[captured.length - 1];
    act(() => {
      last.open({ tab: 'notes', subTab: 'note:1' }, { title: 'Заметка', newTab: true });
    });
    const state = getWorkspaceState();
    expect(state.panes.p1.tabIds).toHaveLength(2);
    expect(state.panes.p1.tabIds[0]).toBe('tab-1');
    expect(state.tabs[state.panes.p1.activeTabId!].route).toEqual({ tab: 'notes', subTab: 'note:1' });
    expect(screen.getByTestId('screen-notes-note:1')).not.toBeNull();
  });

  it('5. сплит: две панели, разделитель, изменение доли и активация панели', () => {
    const { container } = renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
      workspaceActions.toggleSplit();
    });
    expect(container.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('2');
    expect(container.querySelector('.d-workspace')?.id).toBe('d-workspace');
    expect(container.querySelector('.d-workspace')?.getAttribute('tabindex')).toBe('-1');
    expect(container.querySelectorAll('.d-pane')).toHaveLength(2);
    expect(container.querySelector('[data-pane="p1"]')?.getAttribute('aria-label')).toBe('Основная панель');
    expect(container.querySelector('[data-pane="p2"]')?.getAttribute('aria-label')).toBe('Дополнительная панель');
    const sep = screen.getByRole('separator');
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(getWorkspaceState().splitRatio).toBe(0.52);
    fireEvent.doubleClick(sep);
    expect(getWorkspaceState().splitRatio).toBe(0.5);
    // Вторая панель стартует с вкладки «Старт» (лёгкий экран).
    expect(document.querySelector('.d-start')).not.toBeNull();
    fireEvent.pointerDown(container.querySelector('[data-pane="p1"]') as HTMLElement);
    expect(getWorkspaceState().activePane).toBe('p1');
    act(() => {
      workspaceActions.closeSecondaryPane();
    });
    expect(container.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1');
  });

  it('6. узкое окно (<900): сплит не рендерится, показывается активная панель целиком', () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
    try {
      renderRoot();
      act(() => {
        workspaceActions.openRoute({ tab: 'labs', subTab: null });
        workspaceActions.toggleSplit();
      });
      expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1');
      expect(screen.queryByRole('separator')).toBeNull();
      expect(document.querySelector('.d-workspace')?.getAttribute('data-split-pending')).toBe('1');
      expect(document.querySelector('.d-start')).not.toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original });
    }
  });

  it('7. вкладка «Старт» рендерит DesktopStart с открытыми вкладками и быстрыми действиями', () => {
    renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
      workspaceActions.newStartTab();
    });
    expect(document.querySelector('.d-start')).not.toBeNull();
    expect(screen.getByText('С чего начнём?')).not.toBeNull();
    expect(document.querySelectorAll('.d-start-recent').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Командная палитра/ })).not.toBeNull();
    fireEvent.click(document.querySelector('.d-start-quick-btn') as HTMLElement);
    expect(getWorkspaceState().tabs[getWorkspaceState().panes.p1.activeTabId!].route.tab).toBe('nutrition');
  });

  it('8. ресайз окна: на узком окне сплит скрывается, при расширении возвращается', () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    try {
      renderRoot();
      act(() => {
        workspaceActions.openRoute({ tab: 'labs', subTab: null });
        workspaceActions.toggleSplit();
      });
      expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('2');
      act(() => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
        window.dispatchEvent(new Event('resize'));
      });
      expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1');
      expect(document.querySelector('.d-start')).not.toBeNull();
      act(() => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
        window.dispatchEvent(new Event('resize'));
      });
      expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('2');
      expect(document.querySelectorAll('.d-pane')).toHaveLength(2);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original });
    }
  });

  it('10. ctx.setDirty/ctx.setTitle пишут в store (dirty вкладки и её заголовок)', () => {
    renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: 'trends' });
    });
    const tabId = getWorkspaceState().panes.p1.activeTabId!;
    const last = captured[captured.length - 1];
    expect(last.tabId).toBe(tabId);
    expect(typeof last.setDirty).toBe('function');
    expect(typeof last.setTitle).toBe('function');

    act(() => {
      last.setDirty(true);
    });
    expect(getWorkspaceState().tabs[tabId].dirty).toBe(true);
    act(() => {
      last.setDirty(false);
    });
    expect(getWorkspaceState().tabs[tabId].dirty).toBe(false);

    act(() => {
      last.setTitle('Тренды анализов');
    });
    expect(getWorkspaceState().tabs[tabId].title).toBe('Тренды анализов');
  });

  it('11. drag-to-split: перетаскивание вкладки в правую половину переносит её в p2 и показывает оверлей', () => {
    const { container } = renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
    });
    const tabId = getWorkspaceState().panes.p1.activeTabId!;
    const workspace = document.getElementById('d-workspace') as HTMLElement;
    Object.defineProperty(workspace, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 0, right: 1000, top: 0, bottom: 600, width: 1000, height: 600 }),
    });

    fireTabDrag(workspace, 'dragover', 800, tabId);
    const overlay = container.querySelector('.d-split-drop') as HTMLElement;
    expect(overlay).not.toBeNull();
    expect(overlay.classList.contains('d-split-drop--right')).toBe(true);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.textContent).toBe('Открыть в сплите');

    // dragLeave за пределы root убирает оверлей.
    const leave = new MouseEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: document.body });
    Object.defineProperty(leave, 'dataTransfer', { value: { types: ['application/x-he-tab'] } });
    act(() => {
      workspace.dispatchEvent(leave);
    });
    expect(container.querySelector('.d-split-drop')).toBeNull();

    fireTabDrag(workspace, 'dragover', 800, tabId);
    expect(container.querySelector('.d-split-drop--right')).not.toBeNull();
    fireTabDrag(workspace, 'drop', 800, tabId);
    const state = getWorkspaceState();
    expect(state.panes.p1.tabIds).not.toContain(tabId);
    expect(state.panes.p2?.tabIds).toContain(tabId);
    expect(state.activePane).toBe('p2');
    expect(container.querySelector('.d-split-drop')).toBeNull();
    expect(container.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('2');
  });

  it('12. drag-to-split: левая половина возвращает вкладку из p2 в p1; чужой drag игнорируется', () => {
    const { container } = renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
    });
    const tabId = getWorkspaceState().panes.p1.activeTabId!;
    const workspace = document.getElementById('d-workspace') as HTMLElement;
    Object.defineProperty(workspace, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 0, right: 1000, top: 0, bottom: 600, width: 1000, height: 600 }),
    });

    // Чужой drag (без application/x-he-tab) не показывает оверлей и не меняет состояние.
    fireTabDrag(workspace, 'dragover', 800, null);
    expect(container.querySelector('.d-split-drop')).toBeNull();
    expect(getWorkspaceState().panes.p2).toBeNull();

    act(() => {
      workspaceActions.moveTabToPane(tabId, 'p2');
    });
    expect(getWorkspaceState().panes.p2?.tabIds).toContain(tabId);
    const workspace2 = document.getElementById('d-workspace') as HTMLElement;
    Object.defineProperty(workspace2, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 0, right: 1000, top: 0, bottom: 600, width: 1000, height: 600 }),
    });
    fireTabDrag(workspace2, 'dragover', 100, tabId);
    const overlay = container.querySelector('.d-split-drop') as HTMLElement;
    expect(overlay.classList.contains('d-split-drop--left')).toBe(true);
    fireTabDrag(workspace2, 'drop', 100, tabId);
    expect(getWorkspaceState().panes.p1.tabIds).toContain(tabId);
    expect(getWorkspaceState().panes.p2).toBeNull();
  });

  it('9. EN: d-workspace (id, tabIndex=-1) и aria-label панелей локализованы в single и split', () => {
    setLocale('en');
    renderRoot();
    let workspace = document.getElementById('d-workspace');
    expect(workspace).not.toBeNull();
    expect(workspace?.getAttribute('tabindex')).toBe('-1');
    expect(workspace?.getAttribute('data-panes')).toBe('1');
    expect(document.querySelector('.d-pane.is-active')?.getAttribute('aria-label')).toBe('Main pane');

    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
      workspaceActions.toggleSplit();
    });
    workspace = document.getElementById('d-workspace');
    expect(workspace?.id).toBe('d-workspace');
    expect(workspace?.getAttribute('tabindex')).toBe('-1');
    expect(workspace?.getAttribute('data-panes')).toBe('2');
    expect(document.querySelector('[data-pane="p1"]')?.getAttribute('aria-label')).toBe('Primary pane');
    expect(document.querySelector('[data-pane="p2"]')?.getAttribute('aria-label')).toBe('Secondary pane');
    expect(screen.getByRole('separator').getAttribute('aria-label')).toBe('Pane divider');
  });
});
