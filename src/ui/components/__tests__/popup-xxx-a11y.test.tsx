/**
 * popup-xxx-a11y.test.tsx — контракт PopupXxx: диалог с aria-modal, Escape закрывает,
 * пустое число не пишет min, range имеет тач-зону 44px.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PopupBool, PopupNumber, PopupSelect, PopupText } from '../PopupXxx';

describe('PopupXxx: доступность и честность ввода', () => {
  it('триггеры имеют aria-haspopup/expanded, лист — role=dialog', () => {
    render(<PopupBool label="Флаг" value={false} onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Флаг/i });
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('dialog', { name: 'Флаг' }).getAttribute('aria-modal')).toBe('true');
  });

  it('Escape закрывает лист PopupSelect', () => {
    render(
      <PopupSelect
        label="Выбор"
        value="a"
        options={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' },
        ]}
        onChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Выбор/i }));
    expect(screen.getByRole('dialog', { name: 'Выбор' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Выбор' })).toBeNull();
  });

  it('PopupNumber: пустой ввод не вызывает onChange и не подставляет min; range 44px', () => {
    const onChange = vi.fn();
    render(<PopupNumber label="Вес" value={75} min={30} max={200} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Вес/i }));
    const input = screen.getByRole('dialog', { name: 'Вес' }).querySelector('input[type="range"]') as HTMLElement;
    expect(input.style.height).toBe('44px');
    const num = screen.getByRole('dialog', { name: 'Вес' }).querySelector('input[type="number"]') as HTMLInputElement;
    fireEvent.change(num, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('PopupText открывается и имеет aria-label диалога', () => {
    render(<PopupText label="Комментарий" value="x" onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Комментарий/i }));
    expect(screen.getByRole('dialog', { name: 'Комментарий' })).toBeTruthy();
  });
});
