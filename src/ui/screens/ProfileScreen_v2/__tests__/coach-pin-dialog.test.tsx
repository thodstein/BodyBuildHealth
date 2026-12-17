import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { CoachPinDialog } from '../../../CoachPinDialog';
import { runBackInterceptors } from '../../../../core/native-bridge';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('PIN-диалог: аппаратная «назад»', () => {
  it('отменяет диалог через onCancel, а не оставляет его на экране', () => {
    const cancel = vi.fn();
    const confirm = vi.fn();
    const { container } = render(<CoachPinDialog purpose="Войти в данные" onCancel={cancel} onConfirm={confirm} />);
    expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
    expect(runBackInterceptors()).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('кнопка «Отмена» по-прежнему работает', () => {
    const cancel = vi.fn();
    const { container } = render(<CoachPinDialog purpose="Войти" onCancel={cancel} onConfirm={() => {}} />);
    fireEvent.click(container.querySelector('[data-coach="pin-dialog-cancel"]') as HTMLElement);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('PIN-диалог: модальная доступность', () => {
  it('Escape отменяет из любого места, Tab не выходит за диалог, фокус возвращается', () => {
    const cancel = vi.fn();
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    const { container, unmount } = render(<CoachPinDialog purpose="Войти" onCancel={cancel} onConfirm={() => {}} />);
    const dialog = container.querySelector('[data-coach="pin-dialog"]') as HTMLElement;
    const input = container.querySelector('[data-coach="pin-dialog-input"]') as HTMLInputElement;
    input.focus();
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Escape работает, даже когда фокус на кнопке, а не в поле PIN.
    fireEvent.keyDown(container.querySelector('[data-coach="pin-dialog-cancel"]') as HTMLElement, { key: 'Escape' });
    expect(cancel).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});
