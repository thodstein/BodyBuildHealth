/**
 * desktop-pane-active.test.tsx — контекст активной панели рабочего пространства
 * Windows-оболочки и пауза count-up в неактивной панели сплита:
 * - useDesktopPaneActive(): значение провайдера (без аргумента) и состояние
 *   workspace (с paneId); без сплита панель всегда активна;
 * - useCountUp: в неактивной панели сплита rAF не вызывается и сразу
 *   возвращается target; активная панель/без сплита анимирует через rAF.
 */
import React, { useContext } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import {
  activatePane,
  createInitialWorkspace,
  openRoute,
  toggleSplit,
  type WorkspaceRoute,
  type WorkspaceState,
} from '../../core/desktop-workspace';
import { resetDesktopWorkspace, workspaceActions } from '../../core/desktop-workspace-store';
import {
  DesktopPaneActiveContext,
  DesktopWorkspaceRoot,
  useDesktopPaneActive,
  type DesktopWorkspaceRenderContext,
} from '../desktop/DesktopWorkspaceRoot';
import { useCountUp } from '../desktop/useCountUp';

function ContextProbe({ testId = 'context' }: { testId?: string }) {
  const fromContext = useContext(DesktopPaneActiveContext);
  const fromHook = useDesktopPaneActive();
  return (
    <span data-testid={testId} data-ctx={String(fromContext)} data-hook={String(fromHook)}>
      {String(fromHook)}
    </span>
  );
}

function ArgProbe({ pane, testId }: { pane: 'p1' | 'p2'; testId: string }) {
  const active = useDesktopPaneActive(pane);
  return (
    <span data-testid={testId} data-active={String(active)}>
      {String(active)}
    </span>
  );
}

function CountProbe({ target, testId }: { target: number; testId: string }) {
  const value = useCountUp(target);
  return <span data-testid={testId}>{String(value)}</span>;
}

function stubRaf() {
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  const raf = vi.fn((cb: FrameRequestCallback) => {
    const id = nextId++;
    callbacks.set(id, cb);
    return id;
  });
  const caf = vi.fn((id: number) => {
    callbacks.delete(id);
  });
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', caf);
  const flushFrame = (ts: number) => {
    const entries = Array.from(callbacks.values());
    callbacks.clear();
    act(() => {
      for (const cb of entries) cb(ts);
    });
  };
  return { raf, caf, callbacks, flushFrame };
}

let originalInnerWidth = 1024;

beforeEach(() => {
  originalInnerWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
  setLocale('ru');
  resetDesktopWorkspace(createInitialWorkspace(1000), { persist: false });
  localStorage.clear();
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
  setLocale('ru');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Корневой рендер: пробы активной панели и count-up монтируются только для
 * рабочих вкладок labs/nutrition — стартовая home не шумит вызовами rAF.
 */
function renderRoot() {
  const renderScreen = vi.fn((route: WorkspaceRoute, _key: string, ctx: DesktopWorkspaceRenderContext) => {
    const withProbes = route.tab === 'labs' || route.tab === 'nutrition';
    return (
      <div data-testid={`screen-${ctx.paneId}-${route.tab}`}>
        {withProbes ? (
          <>
            <ContextProbe testId={`ctx-${ctx.paneId}`} />
            <ArgProbe pane={ctx.paneId} testId={`arg-${ctx.paneId}`} />
            <CountProbe target={100} testId={`count-${ctx.paneId}`} />
          </>
        ) : null}
      </div>
    );
  });
  const view = render(<DesktopWorkspaceRoot renderScreen={renderScreen} />);
  return { ...view, renderScreen };
}

/** Сплит: p1 — labs, p2 — nutrition; активна p1. */
function setupSplit() {
  act(() => {
    workspaceActions.openRoute({ tab: 'labs', subTab: null });
    workspaceActions.toggleSplit();
    workspaceActions.openRoute({ tab: 'nutrition', subTab: null }, { pane: 'p2' });
    workspaceActions.activatePane('p1');
  });
}

/** Тот же сплит чистым редьюсером — для рендера сразу в конечном состоянии. */
function splitWorkspace(): WorkspaceState {
  let state = openRoute(createInitialWorkspace(1000), { tab: 'labs', subTab: null });
  state = toggleSplit(state, 'ru');
  state = openRoute(state, { tab: 'nutrition', subTab: null }, { pane: 'p2' });
  state = activatePane(state, 'p1');
  return state;
}

describe('useDesktopPaneActive: контекст и состояние workspace', () => {
  it('1. вне провайдера — true по умолчанию; провайдер задаёт значение для useContext и хука без аргумента', () => {
    const first = render(<ContextProbe />);
    expect(screen.getByTestId('context').getAttribute('data-ctx')).toBe('true');
    expect(screen.getByTestId('context').getAttribute('data-hook')).toBe('true');
    expect(screen.getByTestId('context').textContent).toBe('true');
    first.unmount();

    render(
      <DesktopPaneActiveContext.Provider value={false}>
        <ContextProbe />
      </DesktopPaneActiveContext.Provider>,
    );
    expect(screen.getByTestId('context').getAttribute('data-ctx')).toBe('false');
    expect(screen.getByTestId('context').getAttribute('data-hook')).toBe('false');
    expect(screen.getByTestId('context').textContent).toBe('false');
  });

  it('2. без сплита панель активна; в сплите активна только activePane, переключение обновляет контекст и аргумент pane', () => {
    renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
    });
    expect(screen.getByTestId('ctx-p1').getAttribute('data-hook')).toBe('true');
    expect(screen.getByTestId('arg-p1').getAttribute('data-active')).toBe('true');

    setupSplit();
    expect(screen.getByTestId('ctx-p1').getAttribute('data-hook')).toBe('true');
    expect(screen.getByTestId('ctx-p2').getAttribute('data-hook')).toBe('false');
    expect(screen.getByTestId('arg-p1').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('arg-p2').getAttribute('data-active')).toBe('false');

    act(() => {
      workspaceActions.activatePane('p2');
    });
    expect(screen.getByTestId('ctx-p1').getAttribute('data-hook')).toBe('false');
    expect(screen.getByTestId('ctx-p2').getAttribute('data-hook')).toBe('true');
    expect(screen.getByTestId('arg-p1').getAttribute('data-active')).toBe('false');
    expect(screen.getByTestId('arg-p2').getAttribute('data-active')).toBe('true');
  });

  it('3. узкое окно прячет сплит: видимая активная панель остаётся активной', () => {
    renderRoot();
    setupSplit();
    act(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.querySelector('.d-workspace')?.getAttribute('data-panes')).toBe('1');
    expect(screen.queryByTestId('count-p2')).toBeNull();
    expect(screen.getByTestId('ctx-p1').getAttribute('data-hook')).toBe('true');
    expect(screen.getByTestId('arg-p1').getAttribute('data-active')).toBe('true');
  });
});

describe('useCountUp: пауза rAF в неактивной панели сплита', () => {
  it('4. неактивная панель сплита не вызывает rAF и сразу возвращает target; активная — анимирует до target', () => {
    const { raf, callbacks, flushFrame } = stubRaf();
    resetDesktopWorkspace(splitWorkspace(), { persist: false });
    renderRoot();

    // p1 активна → один запуск rAF, значение стартует с 0.
    // p2 неактивна → rAF не запускается, значение сразу 100.
    expect(screen.getByTestId('count-p1').textContent).toBe('0');
    expect(screen.getByTestId('count-p2').textContent).toBe('100');
    expect(raf).toHaveBeenCalledTimes(1);
    expect(callbacks.size).toBe(1);

    flushFrame(1000);
    expect(screen.getByTestId('count-p1').textContent).toBe('0');
    expect(screen.getByTestId('count-p2').textContent).toBe('100');
    flushFrame(1300);
    expect(screen.getByTestId('count-p1').textContent).toBe('87.5');
    expect(screen.getByTestId('count-p2').textContent).toBe('100');
    flushFrame(1600);
    expect(screen.getByTestId('count-p1').textContent).toBe('100');
    expect(screen.getByTestId('count-p2').textContent).toBe('100');
    expect(callbacks.size).toBe(0);
  });

  it('5. без сплита useCountUp анимирует через rAF (панель активна по умолчанию)', () => {
    const { raf, callbacks, flushFrame } = stubRaf();
    renderRoot();
    act(() => {
      workspaceActions.openRoute({ tab: 'labs', subTab: null });
    });

    expect(screen.getByTestId('count-p1').textContent).toBe('0');
    expect(raf).toHaveBeenCalledTimes(1);
    expect(callbacks.size).toBe(1);

    flushFrame(1000);
    flushFrame(1600);
    expect(screen.getByTestId('count-p1').textContent).toBe('100');
    expect(callbacks.size).toBe(0);
  });

  it('6. деактивация панели посреди анимации отменяет rAF и сразу выставляет целевое значение', () => {
    const { raf, caf, callbacks, flushFrame } = stubRaf();
    resetDesktopWorkspace(splitWorkspace(), { persist: false });
    renderRoot();

    expect(raf).toHaveBeenCalledTimes(1);
    flushFrame(1000);
    flushFrame(1300);
    expect(screen.getByTestId('count-p1').textContent).toBe('87.5');
    expect(callbacks.size).toBe(1);

    act(() => {
      workspaceActions.activatePane('p2');
    });
    expect(caf).toHaveBeenCalled();
    expect(callbacks.size).toBe(0);
    expect(screen.getByTestId('count-p1').textContent).toBe('100');
    // p2 уже была в целевом значении (неактивная панель), поэтому анимация
    // не перезапускается: новых вызовов rAF после переключения нет.
    expect(screen.getByTestId('count-p2').textContent).toBe('100');
    expect(raf).toHaveBeenCalledTimes(3);
  });
});
