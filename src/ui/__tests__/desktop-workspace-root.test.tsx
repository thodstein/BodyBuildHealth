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

let captured: { route: WorkspaceRoute; key: string; open: any; tabId: string; paneId: string }[] = [];

function renderRoot() {
  const renderScreen = vi.fn((route: WorkspaceRoute, key: string, ctx: any) => {
    captured.push({ route, key, open: ctx.open, tabId: ctx.tabId, paneId: ctx.paneId });
    return (
      <div data-testid={`screen-${route.tab}-${route.subTab ?? 'main'}`}>
        <span>{key}</span>
      </div>
    );
  });
  const view = render(<DesktopWorkspaceRoot renderScreen={renderScreen} />);
  return { ...view, renderScreen };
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
