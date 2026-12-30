/**
 * desktop-tab-switcher.test.tsx — оверлей переключения вкладок Ctrl+Tab:
 * закрытое состояние, диалог/список/опции, активная опция, стрелки/Home/End,
 * Enter/клик выбирают, Esc и подложка отменяют.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { createInitialWorkspace, openRoute } from '../../core/desktop-workspace';
import { DesktopTabSwitcher, type DesktopTabSwitcherProps } from '../desktop/DesktopTabSwitcher';

function buildTabs() {
  let state = createInitialWorkspace(1000);
  state = openRoute(state, { tab: 'labs', subTab: 'diary' });
  state = openRoute(state, { tab: 'notes', subTab: null });
  return Object.values(state.tabs);
}

function renderSwitcher(overrides: Partial<DesktopTabSwitcherProps> = {}) {
  const tabs = buildTabs();
  const props: DesktopTabSwitcherProps = {
    open: true,
    tabs,
    activeIndex: 1,
    activeTabId: tabs[1]?.id ?? null,
    onMove: vi.fn(),
    onSelect: vi.fn(),
    onCancel: vi.fn(),
    onHover: vi.fn(),
    ...overrides,
  };
  const view = render(<DesktopTabSwitcher {...props} />);
  return { ...view, props, tabs };
}

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopTabSwitcher', () => {
  it('1. закрытый switcher → null', () => {
    const { container } = renderSwitcher({ open: false });
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('2. открытый: dialog aria-modal, заголовок «Вкладки», опции с aria-selected и активацией', () => {
    const { container } = renderSwitcher();
    const dialog = screen.getByRole('dialog', { name: 'Вкладки' });
    expect(dialog.classList.contains('d-switcher')).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('tabindex')).toBe('-1');
    expect(screen.getByRole('heading', { name: 'Вкладки' })).not.toBeNull();
    expect(container.querySelector('.d-switcher-count')?.textContent).toBe('3');
    const list = screen.getByRole('listbox', { name: 'Вкладки' });
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    expect(list.getAttribute('aria-activedescendant')).toBe(options[1].id);
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(options[1].classList.contains('is-active')).toBe(true);
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });

  it('3. подписи: раздел · подраздел, бейдж текущей/закреплённой', () => {
    const { container } = renderSwitcher();
    const options = screen.getAllByRole('option');
    expect(options[0].querySelector('.d-switcher-name')?.textContent).toBe('Главная');
    expect(options[1].querySelector('.d-switcher-sub')?.textContent).toBe('Анализы · diary');
    expect(options[0].querySelector('.d-switcher-badge')?.textContent).toBe('★');
    expect(container.querySelectorAll('.d-switcher-card.is-current')).toHaveLength(1);
  });

  it('4. стрелки вправо/влево/вниз/вверх вызывают onMove(±1)', () => {
    const { props } = renderSwitcher();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(props.onMove).toHaveBeenNthCalledWith(1, 1);
    expect(props.onMove).toHaveBeenNthCalledWith(2, 1);
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(props.onMove).toHaveBeenNthCalledWith(3, -1);
    expect(props.onMove).toHaveBeenNthCalledWith(4, -1);
  });

  it('5. Home/End перемещают выбор на первый/последний, Enter выбирает активный', () => {
    const { props, tabs } = renderSwitcher();
    fireEvent.keyDown(document, { key: 'Home' });
    expect(props.onHover).toHaveBeenCalledWith(0);
    fireEvent.keyDown(document, { key: 'End' });
    expect(props.onHover).toHaveBeenCalledWith(2);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(props.onSelect).toHaveBeenCalledWith(tabs[1].id);
  });

  it('6. Space выбирает активный, Esc отменяет', () => {
    const { props, tabs } = renderSwitcher();
    fireEvent.keyDown(document, { key: ' ' });
    expect(props.onSelect).toHaveBeenCalledWith(tabs[1].id);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('7. мышь: наведение меняет индекс, клик выбирает, подложка отменяет', () => {
    const { container, props, tabs } = renderSwitcher();
    const options = screen.getAllByRole('option');
    fireEvent.mouseEnter(options[2]);
    expect(props.onHover).toHaveBeenCalledWith(2);
    fireEvent.click(options[0]);
    expect(props.onSelect).toHaveBeenCalledWith(tabs[0].id);
    fireEvent.mouseDown(container.querySelector('.d-switcher-overlay') as HTMLElement);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('8. EN-локаль переводит заголовок и подсказку', () => {
    setLocale('en');
    renderSwitcher();
    expect(screen.getByRole('dialog', { name: 'Tabs' })).not.toBeNull();
    expect(document.querySelector('.d-switcher-foot')?.textContent).toContain('Release Ctrl');
  });
});
