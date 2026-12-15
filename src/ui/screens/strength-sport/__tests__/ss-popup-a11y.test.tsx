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
});
