/**
 * desktop-tab-rail.test.tsx — лента рабочих вкладок Windows-оболочки:
 * рендер (pinned/preview/dirty/secondary), ARIA tablist, переключение
 * клавиатурой, закрытие, средняя кнопка, drag-and-drop перестановка,
 * контекстное меню и меню «⋯», кнопки «+» и split.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { createInitialWorkspace, openRoute, toggleSplit, type WorkspaceTab } from '../../core/desktop-workspace';
import { DesktopTabRail, type DesktopTabRailProps } from '../desktop/DesktopTabRail';

function buildTabs(): { tabs: WorkspaceTab[]; state: ReturnType<typeof createInitialWorkspace> } {
  let state = createInitialWorkspace(1000);
  state = openRoute(state, { tab: 'labs', subTab: null });
  state = openRoute(state, { tab: 'notes', subTab: 'note:abc' }, { newTab: true, title: 'Заметка' });
  const tabs = Object.values(state.tabs);
  return { tabs, state };
}

function renderRail(overrides: Partial<DesktopTabRailProps> = {}) {
  const { tabs } = buildTabs();
  const props: DesktopTabRailProps = {
    tabs,
    activeTabId: tabs[1]?.id ?? null,
    splitEnabled: false,
    onActivate: vi.fn(),
    onClose: vi.fn(),
    onNewTab: vi.fn(),
    onToggleSplit: vi.fn(),
    onReorder: vi.fn(),
    ...overrides,
  };
  const view = render(<DesktopTabRail {...props} />);
  return { ...view, props, tabs };
}

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopTabRail — рендер и доступность', () => {
  it('1. рендерит tablist и все вкладки с aria-selected/roving tabindex/data-атрибутами', () => {
    const { container, tabs } = renderRail();
    const list = screen.getByRole('tablist', { name: 'Вкладки' });
    expect(list.getAttribute('aria-orientation')).toBe('horizontal');
    const nodes = Array.from(container.querySelectorAll('.d-tab'));
    expect(nodes).toHaveLength(3);
    expect(nodes.map((n) => n.getAttribute('data-section'))).toEqual(['home', 'labs', 'notes']);
    for (const node of nodes) {
      expect(node.getAttribute('role')).toBe('tab');
      expect(node.getAttribute('aria-controls')).toBe('d-pane-p1');
    }
    const active = nodes[1];
    expect(active.getAttribute('aria-selected')).toBe('true');
    expect(active.getAttribute('tabindex')).toBe('0');
    expect(nodes[0].getAttribute('aria-selected')).toBe('false');
    expect(nodes[0].getAttribute('tabindex')).toBe('-1');
    expect(nodes[0].getAttribute('data-pinned')).toBe('1');
    expect(container.querySelectorAll('.d-tab-close')).toHaveLength(2);
    expect(active.querySelector('.d-tab-title')?.textContent).toBe('Анализы');
    expect(tabs).toHaveLength(3);
  });

  it('2. домашняя и закреплённая вкладки без крестика; dirty показывает точку и aria-label', () => {
    const { tabs } = buildTabs();
    const dirtyTabs: WorkspaceTab[] = tabs.map((tab, index) =>
      index === 2 ? { ...tab, dirty: true } : index === 1 ? { ...tab, pinned: true } : tab,
    );
    const { container } = renderRail({ tabs: dirtyTabs, activeTabId: dirtyTabs[2].id });
    expect(container.querySelector(`[data-tab-id="${dirtyTabs[0].id}"] .d-tab-close`)).toBeNull();
    expect(container.querySelector(`[data-tab-id="${dirtyTabs[1].id}"] .d-tab-close`)).toBeNull();
    const dirty = container.querySelector(`[data-tab-id="${dirtyTabs[2].id}"]`) as HTMLElement;
    expect(dirty.getAttribute('data-dirty')).toBe('1');
    expect(dirty.getAttribute('aria-label')).toContain('несохранённые изменения');
    expect(dirty.querySelector('.d-tab-dirty')).not.toBeNull();
    expect(dirty.querySelector('.d-tab-close')).not.toBeNull();
  });

  it('3. preview-вкладка получает класс is-preview и data-preview', () => {
    const { tabs } = buildTabs();
    const previewTabs = tabs.map((tab, index) => (index === 2 ? { ...tab, preview: true } : tab));
    const { container } = renderRail({ tabs: previewTabs });
    const node = container.querySelector(`[data-tab-id="${previewTabs[2].id}"]`) as HTMLElement;
    expect(node.classList.contains('is-preview')).toBe(true);
    expect(node.getAttribute('data-preview')).toBe('1');
  });

  it('4. вкладки второй панели помечаются data-pane="p2" и классом is-secondary', () => {
    const { tabs } = buildTabs();
    const { container } = renderRail({ tabs, tabPane: (id) => (id === tabs[2].id ? 'p2' : 'p1'), splitEnabled: true });
    const node = container.querySelector(`[data-tab-id="${tabs[2].id}"]`) as HTMLElement;
    expect(node.getAttribute('data-pane')).toBe('p2');
    expect(node.classList.contains('is-secondary')).toBe(true);
    expect(container.querySelector('.d-tab-rail')?.classList.contains('is-split')).toBe(true);
  });
});

describe('DesktopTabRail — FLIP-анимация (Motion 2.3)', () => {
  it('4b. вход вкладок анимируется через WAAPI (transform/opacity); reduced-motion отключает анимацию', () => {
    const proto = HTMLElement.prototype as unknown as { animate?: (...args: unknown[]) => unknown };
    const original = proto.animate;
    const animateSpy = vi.fn(() => ({ cancel: () => {}, finish: () => {} }));
    proto.animate = animateSpy;
    try {
      renderRail();
      expect(animateSpy).toHaveBeenCalled();
      const keyframes = animateSpy.mock.calls[0]?.[0] as Array<Record<string, string>>;
      expect(Array.isArray(keyframes)).toBe(true);
      expect(keyframes[0]).toHaveProperty('opacity', 0);
      expect(String(keyframes[0]?.transform || '')).toContain('translate');

      cleanup();
      animateSpy.mockClear();
      document.documentElement.setAttribute('data-motion', 'reduced');
      renderRail();
      expect(animateSpy).not.toHaveBeenCalled();
    } finally {
      document.documentElement.removeAttribute('data-motion');
      proto.animate = original;
      cleanup();
    }
  });
});

describe('DesktopTabRail — действия', () => {
  it('5. клик по вкладке вызывает onActivate; крестик — onClose без активации', () => {
    const { container, props, tabs } = renderRail();
    fireEvent.click(container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement);
    expect(props.onActivate).toHaveBeenLastCalledWith(tabs[1].id);
    const closeBtn = container.querySelector(`[data-tab-id="${tabs[1].id}"] .d-tab-close`) as HTMLElement;
    fireEvent.click(closeBtn);
    expect(props.onClose).toHaveBeenLastCalledWith(tabs[1].id);
    expect(props.onActivate).toHaveBeenCalledTimes(1);
  });

  it('6. средняя кнопка мыши закрывает transient-вкладку', () => {
    const { container, props, tabs } = renderRail();
    const node = container.querySelector(`[data-tab-id="${tabs[2].id}"]`) as HTMLElement;
    node.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(props.onClose).toHaveBeenCalledWith(tabs[2].id);
  });

  it('7. кнопки «+» и split вызывают onNewTab/onToggleSplit; split отражает aria-pressed', () => {
    const { container, props } = renderRail({ splitEnabled: true });
    const add = container.querySelector('[data-act="new-tab"]') as HTMLElement;
    const split = container.querySelector('[data-act="split"]') as HTMLElement;
    expect(add.getAttribute('aria-label')).toBe('Новая вкладка');
    expect(split.getAttribute('aria-pressed')).toBe('true');
    expect(split.getAttribute('aria-label')).toBe('Объединить панели');
    fireEvent.click(add);
    fireEvent.click(split);
    expect(props.onNewTab).toHaveBeenCalledTimes(1);
    expect(props.onToggleSplit).toHaveBeenCalledTimes(1);
  });

  it('8. двойной клик по пустому месту ленты создаёт новую вкладку', () => {
    const { container, props } = renderRail();
    fireEvent.doubleClick(container.querySelector('.d-tab-rail-scroll') as HTMLElement);
    expect(props.onNewTab).toHaveBeenCalledTimes(1);
  });

  it('9. клавиатура: ArrowRight/ArrowLeft/Home/End активируют соседнюю вкладку, Delete закрывает', () => {
    const { container, props, tabs } = renderRail();
    const active = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
    fireEvent.keyDown(active, { key: 'ArrowRight' });
    expect(props.onActivate).toHaveBeenLastCalledWith(tabs[2].id);
    fireEvent.keyDown(active, { key: 'ArrowLeft' });
    expect(props.onActivate).toHaveBeenLastCalledWith(tabs[0].id);
    fireEvent.keyDown(active, { key: 'Home' });
    expect(props.onActivate).toHaveBeenLastCalledWith(tabs[0].id);
    fireEvent.keyDown(active, { key: 'End' });
    expect(props.onActivate).toHaveBeenLastCalledWith(tabs[2].id);
    fireEvent.keyDown(active, { key: 'Delete' });
    expect(props.onClose).toHaveBeenLastCalledWith(tabs[1].id);
  });

  it('10. Delete на домашней вкладке не закрывает её', () => {
    const { container, props, tabs } = renderRail();
    const home = container.querySelector(`[data-tab-id="${tabs[0].id}"]`) as HTMLElement;
    fireEvent.keyDown(home, { key: 'Delete' });
    expect(props.onClose).not.toHaveBeenCalled();
  });
});

describe('DesktopTabRail — контекстное меню, overflow и drag', () => {
  it('11. контекстное меню вкладки: пункты, вызовы и закрытие по Esc', () => {
    const onTogglePin = vi.fn();
    const onCloseOthers = vi.fn();
    const onCloseRight = vi.fn();
    const onMoveTab = vi.fn();
    const onSplitTab = vi.fn();
    const onDuplicateTab = vi.fn();
    const onReopenClosed = vi.fn();
    const { container, tabs } = renderRail({
      onTogglePin,
      onCloseOthers,
      onCloseRight,
      onMoveTab,
      onSplitTab,
      onDuplicateTab,
      onReopenClosed,
      closedCount: 2,
    });
    const node = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
    fireEvent.contextMenu(node, { clientX: 120, clientY: 80 });
    const menu = screen.getByRole('menu');
    expect(menu.classList.contains('d-tab-menu')).toBe(true);
    expect(menu.getAttribute('data-menu-mode')).toBe('tab');
    const labels = Array.from(container.querySelectorAll('.d-context-item')).map((b) => b.textContent);
    expect(labels).toEqual(
      expect.arrayContaining([
        'Закрепить',
        'Переместить влево',
        'Переместить вправо',
        'Открыть в новой панели',
        'Дублировать',
        'Закрыть',
        'Закрыть другие',
        'Закрыть справа',
        'Вернуть закрытую',
      ]),
    );
    const pickItem = (act: string) => screen.getByRole('menu').querySelector(`[data-act="${act}"]`) as HTMLElement;

    fireEvent.click(pickItem('pin'));
    expect(onTogglePin).toHaveBeenCalledWith(tabs[1].id);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(node, { clientX: 120, clientY: 80 });
    fireEvent.click(pickItem('close-others'));
    expect(onCloseOthers).toHaveBeenCalledWith(tabs[1].id);

    fireEvent.contextMenu(node);
    fireEvent.click(pickItem('close-right'));
    expect(onCloseRight).toHaveBeenCalledWith(tabs[1].id);

    fireEvent.contextMenu(node);
    fireEvent.click(pickItem('move-right'));
    expect(onMoveTab).toHaveBeenCalledWith(tabs[1].id, 1);

    fireEvent.contextMenu(node);
    fireEvent.click(pickItem('split'));
    expect(onSplitTab).toHaveBeenCalledWith(tabs[1].id);

    fireEvent.contextMenu(node);
    fireEvent.click(pickItem('duplicate'));
    expect(onDuplicateTab).toHaveBeenCalledWith(tabs[1].id);

    fireEvent.contextMenu(node);
    fireEvent.click(pickItem('reopen'));
    expect(onReopenClosed).toHaveBeenCalledTimes(1);

    fireEvent.contextMenu(node);
    expect(screen.getByRole('menu')).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('12. меню «⋯» (overflow): действия и список открытых вкладок', () => {
    const onNewTab = vi.fn();
    const { container, props, tabs } = renderRail({ closedCount: 1, onReopenClosed: vi.fn(), onNewTab });
    fireEvent.click(container.querySelector('[data-act="overflow"]') as HTMLElement);
    const menu = screen.getByRole('menu');
    expect(menu.getAttribute('data-menu-mode')).toBe('overflow');
    const labels = Array.from(container.querySelectorAll('.d-context-item')).map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining(['Новая вкладка', 'Вернуть закрытую вкладку', 'Разделить панели']));
    expect(labels.filter((l) => l && /•/.test(l))).toHaveLength(1);
    fireEvent.click(menu.querySelector(`[data-act="open:${tabs[0].id}"]`) as HTMLElement);
    expect(props.onActivate).toHaveBeenCalledWith(tabs[0].id);
    fireEvent.click(container.querySelector('[data-act="overflow"]') as HTMLElement);
    fireEvent.click(screen.getByRole('menu').querySelector('[data-act="new-tab"]') as HTMLElement);
    expect(onNewTab).toHaveBeenCalledTimes(1);
  });

  it('13. drag-and-drop: перестановка до/после цели по позиции курсора', () => {
    const { container, props, tabs } = renderRail();
    const source = container.querySelector(`[data-tab-id="${tabs[2].id}"]`) as HTMLElement;
    const target = container.querySelector(`[data-tab-id="${tabs[0].id}"]`) as HTMLElement;
    Object.defineProperty(target, 'getBoundingClientRect', {
      value: () => ({ left: 100, right: 200, top: 0, bottom: 32, width: 100, height: 32 }),
    });
    const dataTransfer = { effectAllowed: '', setData: vi.fn(), getData: vi.fn(() => tabs[2].id) };
    const fireDrag = (el: HTMLElement, type: string, clientX?: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: clientX ?? 0 });
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
      el.dispatchEvent(event);
    };
    act(() => {
      fireDrag(source, 'dragstart');
    });
    act(() => {
      fireDrag(target, 'dragover', 110);
    });
    expect(target.classList.contains('is-drop-before')).toBe(true);
    act(() => {
      fireDrag(target, 'drop', 110);
    });
    expect(props.onReorder).toHaveBeenLastCalledWith(tabs[2].id, tabs[0].id, 'before');

    act(() => {
      fireDrag(source, 'dragstart');
    });
    act(() => {
      fireDrag(target, 'dragover', 190);
    });
    act(() => {
      fireDrag(target, 'drop', 190);
    });
    expect(props.onReorder).toHaveBeenLastCalledWith(tabs[2].id, tabs[0].id, 'after');
    act(() => {
      fireDrag(source, 'dragend');
    });
    expect(target.classList.contains('is-drop-before')).toBe(false);
  });

  it('14. вкладка из второй панели в модели сплита остаётся доступной', () => {
    let state = createInitialWorkspace(1000);
    state = toggleSplit(state);
    const tabs = Object.values(state.tabs);
    expect(tabs.some((tab) => tab.route.tab === 'start')).toBe(true);
    const { container } = renderRail({
      tabs,
      activeTabId: state.panes.p2?.activeTabId ?? null,
      tabPane: (id) => (state.panes.p2?.tabIds.includes(id) ? 'p2' : 'p1'),
      splitEnabled: true,
    });
    const startNode = container.querySelector('[data-section="start"]') as HTMLElement;
    expect(startNode.getAttribute('data-pane')).toBe('p2');
    expect(startNode.getAttribute('aria-selected')).toBe('true');
  });

  it('15. пункт «В избранное»/«Убрать из избранного» вызывает onToggleFavorite', () => {
    const onToggleFavorite = vi.fn();
    const { container, tabs } = renderRail({
      onToggleFavorite,
      isFavorite: (tab) => tab.id === tabs[1].id,
    });
    const pinnedNode = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
    fireEvent.contextMenu(pinnedNode, { clientX: 60, clientY: 80 });
    const item = screen.getByRole('menu').querySelector('[data-act="favorite"]') as HTMLElement;
    expect(item.textContent).toBe('Убрать из избранного');
    fireEvent.click(item);
    expect(onToggleFavorite).toHaveBeenCalledWith(tabs[1].id);

    const otherNode = container.querySelector(`[data-tab-id="${tabs[2].id}"]`) as HTMLElement;
    fireEvent.contextMenu(otherNode, { clientX: 60, clientY: 80 });
    const item2 = screen.getByRole('menu').querySelector('[data-act="favorite"]') as HTMLElement;
    expect(item2.textContent).toBe('В избранное');
  });

  it('15b. пункт «Открыть в новом окне» вызывает onOpenNewWindow(tabId); без колбэка пункта нет', () => {
    const onOpenNewWindow = vi.fn();
    const { container, tabs } = renderRail({ onOpenNewWindow });
    const node = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
    fireEvent.contextMenu(node, { clientX: 60, clientY: 80 });
    const item = screen.getByRole('menu').querySelector('[data-act="open-new-window"]') as HTMLElement;
    expect(item.textContent).toBe('Открыть в новом окне');
    fireEvent.click(item);
    expect(onOpenNewWindow).toHaveBeenCalledWith(tabs[1].id);
    expect(screen.queryByRole('menu')).toBeNull();

    cleanup();
    setLocale('en');
    const en = renderRail({ onOpenNewWindow });
    const enNode = en.container.querySelector(`[data-tab-id="${en.tabs[1].id}"]`) as HTMLElement;
    fireEvent.contextMenu(enNode, { clientX: 60, clientY: 80 });
    expect(screen.getByRole('menu').querySelector('[data-act="open-new-window"]')?.textContent).toBe(
      'Open in new window',
    );

    cleanup();
    setLocale('ru');
    const plain = renderRail();
    const plainNode = plain.container.querySelector(`[data-tab-id="${plain.tabs[1].id}"]`) as HTMLElement;
    fireEvent.contextMenu(plainNode, { clientX: 60, clientY: 80 });
    expect(screen.getByRole('menu').querySelector('[data-act="open-new-window"]')).toBeNull();
  });

  it('13b. dragstart кладёт id вкладки в свой MIME application/x-he-tab', () => {
    const { container, tabs } = renderRail();
    const source = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
    const dataTransfer = { effectAllowed: '', setData: vi.fn(), getData: vi.fn() };
    const event = new MouseEvent('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
    act(() => {
      source.dispatchEvent(event);
    });
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', tabs[1].id);
    expect(dataTransfer.setData).toHaveBeenCalledWith('application/x-he-tab', tabs[1].id);
  });

  it('17. превью вкладки: появляется через 300 мс после наведения и скрывается при уходе', () => {
    vi.useFakeTimers();
    try {
      const { container, tabs } = renderRail();
      const node = container.querySelector(`[data-tab-id="${tabs[2].id}"]`) as HTMLElement;
      fireEvent.mouseEnter(node);
      expect(container.querySelector('.d-tab-preview')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(299);
      });
      expect(container.querySelector('.d-tab-preview')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      const preview = container.querySelector('.d-tab-preview') as HTMLElement;
      expect(preview).not.toBeNull();
      expect(preview.getAttribute('data-tab-id')).toBe(tabs[2].id);
      expect(preview.querySelector('.d-tab-preview-title')?.textContent).toBe('Заметка');
      expect(preview.style.left).toBeTruthy();
      expect(preview.style.top).toBeTruthy();

      fireEvent.mouseLeave(node);
      expect(container.querySelector('.d-tab-preview')).toBeNull();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('18. превью вкладки: показывается по focus, скрывается при blur и dragstart', () => {
    vi.useFakeTimers();
    try {
      const { container, tabs } = renderRail();
      const node = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
      fireEvent.focus(node);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(container.querySelector('.d-tab-preview')?.getAttribute('data-tab-id')).toBe(tabs[1].id);
      fireEvent.blur(node);
      expect(container.querySelector('.d-tab-preview')).toBeNull();

      fireEvent.focus(node);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(container.querySelector('.d-tab-preview')).not.toBeNull();
      const dataTransfer = { effectAllowed: '', setData: vi.fn(), getData: vi.fn() };
      const event = new MouseEvent('dragstart', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
      act(() => {
        node.dispatchEvent(event);
      });
      expect(container.querySelector('.d-tab-preview')).toBeNull();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('19. стрелки прокрутки ленты: видны по переполнению, скрыты без него, скроллят на ±200', () => {
    const { container } = renderRail();
    const scroll = container.querySelector('.d-tab-rail-scroll') as HTMLElement;
    const leftBtn = container.querySelector('[data-act="scroll-left"]') as HTMLButtonElement;
    const rightBtn = container.querySelector('[data-act="scroll-right"]') as HTMLButtonElement;
    expect(leftBtn.hidden).toBe(true);
    expect(rightBtn.hidden).toBe(true);
    expect(leftBtn.getAttribute('aria-label')).toBe('Прокрутить вкладки влево');
    expect(rightBtn.getAttribute('aria-label')).toBe('Прокрутить вкладки вправо');

    let scrollLeft = 0;
    Object.defineProperty(scroll, 'scrollWidth', { configurable: true, value: 600 });
    Object.defineProperty(scroll, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(scroll, 'scrollLeft', {
      configurable: true,
      get: () => scrollLeft,
      set: (value: number) => {
        scrollLeft = value;
      },
    });
    const scrollBySpy = vi.fn((options: { left?: number }) => {
      scrollLeft += options.left ?? 0;
    });
    (scroll as unknown as { scrollBy: typeof scrollBySpy }).scrollBy = scrollBySpy;

    fireEvent.scroll(scroll);
    expect(rightBtn.hidden).toBe(false);
    expect(leftBtn.hidden).toBe(true);

    fireEvent.click(rightBtn);
    expect(scrollBySpy).toHaveBeenCalledWith(expect.objectContaining({ left: 200 }));
    expect(scrollLeft).toBe(200);
    expect(leftBtn.hidden).toBe(false);
    expect(rightBtn.hidden).toBe(false);

    scrollLeft = 400;
    fireEvent.scroll(scroll);
    expect(leftBtn.hidden).toBe(false);
    expect(rightBtn.hidden).toBe(true);

    fireEvent.click(leftBtn);
    expect(scrollBySpy).toHaveBeenLastCalledWith(expect.objectContaining({ left: -200 }));
    expect(scrollLeft).toBe(200);
  });

  it('16. границы «переместить вправо» считаются внутри панели (p1 не видит вкладки p2)', () => {
    const { tabs } = buildTabs();
    const paneMap: Record<string, 'p1' | 'p2'> = {
      [tabs[0].id]: 'p1',
      [tabs[1].id]: 'p1',
      [tabs[2].id]: 'p2',
    };
    const { container } = renderRail({
      tabs,
      tabPane: (id) => paneMap[id] || 'p1',
      onMoveTab: vi.fn(),
      onCloseRight: vi.fn(),
      splitEnabled: true,
    });
    const lastP1 = container.querySelector(`[data-tab-id="${tabs[1].id}"]`) as HTMLElement;
    fireEvent.contextMenu(lastP1, { clientX: 60, clientY: 80 });
    const moveRight = screen.getByRole('menu').querySelector('[data-act="move-right"]') as HTMLButtonElement;
    expect(moveRight.disabled).toBe(true);
  });
});
