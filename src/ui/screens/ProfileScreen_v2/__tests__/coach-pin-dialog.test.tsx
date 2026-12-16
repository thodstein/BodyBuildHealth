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
