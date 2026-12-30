/**
 * desktop-split-pane.test.tsx — сплит на две панели: separator с ARIA,
 * клавиатурное изменение доли (±2%, Home/End, Enter), двойной клик 50/50,
 * перетаскивание указателем, активация панели по pointerdown, активная кромка.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopSplitPane, type DesktopSplitPaneProps } from '../desktop/DesktopSplitPane';

function renderSplit(overrides: Partial<DesktopSplitPaneProps> = {}) {
  const props: DesktopSplitPaneProps = {
    ratio: 0.5,
    onChangeRatio: vi.fn(),
    onResetRatio: vi.fn(),
    activePane: 'p1',
    onActivatePane: vi.fn(),
    primary: <div data-testid="primary">P1</div>,
    secondary: <div data-testid="secondary">P2</div>,
    ...overrides,
  };
  const view = render(<DesktopSplitPane {...props} />);
  return { ...view, props };
}

beforeEach(() => setLocale('ru'));
afterEach(() => {
  cleanup();
  setLocale('ru');
  vi.restoreAllMocks();
});

describe('DesktopSplitPane', () => {
  it('1. рендерит две панели, разделитель role=separator и aria-valuenow', () => {
    const { container } = renderSplit({ ratio: 0.62 });
    expect(container.querySelectorAll('.d-pane')).toHaveLength(2);
    expect(screen.getByTestId('primary')).not.toBeNull();
    expect(screen.getByTestId('secondary')).not.toBeNull();
    const sep = screen.getByRole('separator', { name: 'Разделитель панелей' });
    expect(sep.getAttribute('aria-orientation')).toBe('vertical');
    expect(sep.getAttribute('aria-valuemin')).toBe('20');
    expect(sep.getAttribute('aria-valuemax')).toBe('80');
    expect(sep.getAttribute('aria-valuenow')).toBe('62');
    expect(sep.getAttribute('tabindex')).toBe('0');
    expect(container.querySelector('.d-split')?.getAttribute('data-active-pane')).toBe('p1');
  });

  it('2. активная панель получает класс is-active', () => {
    const { container } = renderSplit({ activePane: 'p2' });
    expect(container.querySelector('[data-pane="p2"]')?.classList.contains('is-active')).toBe(true);
    expect(container.querySelector('[data-pane="p1"]')?.classList.contains('is-active')).toBe(false);
  });

  it('3. стрелки меняют долю на ±2% и клампят 0.2..0.8', () => {
    const { props } = renderSplit({ ratio: 0.5 });
    const sep = screen.getByRole('separator');
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.52);
    fireEvent.keyDown(sep, { key: 'ArrowLeft' });
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.48);
    cleanup();
    const low = renderSplit({ ratio: 0.2 });
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' });
    expect(low.props.onChangeRatio).toHaveBeenLastCalledWith(0.2);
    cleanup();
    const high = renderSplit({ ratio: 0.8 });
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowRight' });
    expect(high.props.onChangeRatio).toHaveBeenLastCalledWith(0.8);
  });

  it('4. Home/End задают границы, Enter сбрасывает на 0.5', () => {
    const { props } = renderSplit({ ratio: 0.4 });
    const sep = screen.getByRole('separator');
    fireEvent.keyDown(sep, { key: 'Home' });
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.2);
    fireEvent.keyDown(sep, { key: 'End' });
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.8);
    fireEvent.keyDown(sep, { key: 'Enter' });
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.5);
  });

  it('5. двойной клик вызывает onResetRatio, без него — 0.5', () => {
    const withReset = renderSplit();
    fireEvent.doubleClick(screen.getByRole('separator'));
    expect(withReset.props.onResetRatio).toHaveBeenCalledTimes(1);
    cleanup();
    const noReset = renderSplit({ onResetRatio: undefined });
    fireEvent.doubleClick(screen.getByRole('separator'));
    expect(noReset.props.onChangeRatio).toHaveBeenLastCalledWith(0.5);
  });

  it('6. перетаскивание разделителя считает долю по координате окна панелей', () => {
    const { container, props } = renderSplit({ ratio: 0.5 });
    const root = container.querySelector('.d-split') as HTMLElement;
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 1000,
      top: 0,
      bottom: 800,
      width: 1000,
      height: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    const fireWindowPointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX });
      window.dispatchEvent(event);
    };
    const sep = screen.getByRole('separator');
    fireEvent.pointerDown(sep, { clientX: 500 });
    expect(root.classList.contains('is-dragging')).toBe(true);
    act(() => fireWindowPointer('pointermove', 300));
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.3);
    act(() => fireWindowPointer('pointermove', 990));
    expect(props.onChangeRatio).toHaveBeenLastCalledWith(0.8);
    act(() => fireWindowPointer('pointerup', 990));
    expect(root.classList.contains('is-dragging')).toBe(false);
  });

  it('7. pointerdown по панели активирует её (только неактивную)', () => {
    const { container, props } = renderSplit({ activePane: 'p1' });
    fireEvent.pointerDown(container.querySelector('[data-pane="p1"]') as HTMLElement);
    expect(props.onActivatePane).not.toHaveBeenCalled();
    fireEvent.pointerDown(container.querySelector('[data-pane="p2"]') as HTMLElement);
    expect(props.onActivatePane).toHaveBeenCalledWith('p2');
  });
});
