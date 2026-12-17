/**
 * ss-popup-a11y.test.tsx — поведенческий a11y-тест попапов SS (jsdom):
 * Escape закрывает диалог, фокус возвращается на кнопку-триггер (а не теряется
 * на autoFocus-инпуте), Select переводит фокус внутрь диалога.
 */
import React from 'react';
import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StrengthPopupSelect, StrengthPopupNumber } from '../StrengthUI';

beforeEach(() => localStorage.clear());

describe('попапы SS: Escape и возврат фокуса (jsdom)', () => {
  it('StrengthPopupNumber: Escape закрывает и возвращает фокус на триггер', () => {
    render(<StrengthPopupNumber label="Вес" value={60} onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вес/ });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Вес' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Вес' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('StrengthPopupSelect: фокус входит в диалог, Escape закрывает и возвращает на триггер', () => {
    render(
      <StrengthPopupSelect
        label="Цикл"
        value="a"
        options={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' },
        ]}
        onChange={() => {}}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Цикл' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Цикл' });
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Цикл' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('StrengthPopupSelect: выбор опции вызывает onChange и закрывает диалог', () => {
    let picked = 'a';
    render(
      <StrengthPopupSelect
        label="Цикл"
        value="a"
        options={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' },
        ]}
        onChange={(v) => {
          picked = v;
        }}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Цикл' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('B'));
    expect(picked).toBe('b');
    expect(screen.queryByRole('dialog', { name: 'Цикл' })).toBeNull();
  });

  it('StrengthPopupSelect: Tab/Shift+Tab зациклены внутри диалога, зоны ≥44px и type=button', () => {
    render(
      <StrengthPopupSelect
        label="Цикл"
        value="a"
        options={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' },
        ]}
        onChange={() => {}}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Цикл' }) as HTMLButtonElement;
    expect(trigger.getAttribute('type')).toBe('button');
    expect(parseFloat(trigger.style.minHeight)).toBeGreaterThanOrEqual(44);
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Цикл' });
    expect(document.activeElement).toBe(dialog);

    const options = Array.from(dialog.querySelectorAll('button.ss-apk-option')) as HTMLButtonElement[];
    const closeBtn = dialog.querySelector('button.ss-apk-done') as HTMLButtonElement;
    expect(options).toHaveLength(2);
    for (const b of [...options, closeBtn]) {
      expect(b.getAttribute('type')).toBe('button');
      expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(44);
    }

    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Цикл' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('StrengthPopupNumber: фокус на autoFocus-инпуте, Tab зациклен, кнопки ≥44px и type=button', () => {
    render(<StrengthPopupNumber label="Вес" value={60} onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вес/ }) as HTMLButtonElement;
    expect(trigger.getAttribute('type')).toBe('button');
    expect(parseFloat(trigger.style.minHeight)).toBeGreaterThanOrEqual(44);
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Вес' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const input = dialog.querySelector('input') as HTMLInputElement;
    // autoFocus-инпут не перетирается фокусом на контейнер (иначе в APK не открыть клавиатуру)
    expect(document.activeElement).toBe(input);
    const cancel = screen.getByRole('button', { name: 'Отмена' }) as HTMLButtonElement;
    const ok = screen.getByRole('button', { name: 'OK' }) as HTMLButtonElement;
    for (const el of [input, cancel, ok]) {
      expect(parseFloat(el.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    expect(cancel.getAttribute('type')).toBe('button');
    expect(ok.getAttribute('type')).toBe('button');
    expect(parseFloat(cancel.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(ok.style.minWidth)).toBeGreaterThanOrEqual(44);

    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(ok);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(ok);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Вес' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
