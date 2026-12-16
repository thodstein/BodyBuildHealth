/**
 * arm-a11y-dialogs.test.tsx — поведенческий a11y-тест шита выбора ARM
 * (паритет с BB-Auto/ТА): role=dialog + aria-modal, фокус входит в диалог
 * (первая опция или контейнер), Escape/выбор/бэкдроп закрывают и возвращают
 * фокус на триггер.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { AdSheetSelect, type AdSheetOption } from '../arm-design-system';
import { runBackInterceptors } from '../../../../core/native-bridge';

const OPTIONS: AdSheetOption[] = [
  { id: 'a', label: 'Первый', desc: 'описание' },
  { id: 'b', label: 'Второй' },
];

function openSelect(opts?: { options?: AdSheetOption[]; onChange?: (v: string) => void }) {
  const onChange = opts?.onChange ?? vi.fn();
  render(<AdSheetSelect label="Цикл" value="a" options={opts?.options ?? OPTIONS} onChange={onChange} />);
  const trigger = screen.getByRole('button', { name: /Цикл:/ });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Цикл' });
  return { trigger, dialog, onChange };
}

afterEach(() => {
  cleanup();
});

describe('AdSheetSelect: a11y шита (jsdom)', () => {
  it('открытие: role=dialog, aria-modal=true и фокус на первой опции', () => {
    const { dialog } = openSelect();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const opts = within(dialog)
      .getAllByRole('button')
      .filter((b) => b.classList.contains('ad-sheet-opt'));
    expect(opts).toHaveLength(2);
    expect(document.activeElement).toBe(opts[0]);
  });

  it('без опций фокус получает контейнер диалога', () => {
    const { dialog } = openSelect({ options: [] });
    expect(document.activeElement).toBe(dialog);
  });

  it('фокус при открытии — на выбранной опции, а не на первой', () => {
    render(<AdSheetSelect label="Цикл" value="b" options={OPTIONS} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Цикл:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Цикл' });
    const opts = within(dialog)
      .getAllByRole('button')
      .filter((b) => b.classList.contains('ad-sheet-opt'));
    expect(opts).toHaveLength(2);
    expect(document.activeElement).toBe(opts[1]);
  });

  it('aria-labelledby указывает на видимый заголовок шита', () => {
    const { dialog } = openSelect();
    const title = dialog.querySelector('.ad-sheet-title') as HTMLElement;
    expect(title).not.toBeNull();
    expect(title.id).toBeTruthy();
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id);
    expect(title.textContent).toBe('Цикл');
    expect(dialog).toHaveAccessibleName('Цикл');
  });

  it('Tab/Shift+Tab не выпускают фокус из диалога', () => {
    const { dialog } = openSelect();
    const opts = within(dialog)
      .getAllByRole('button')
      .filter((b) => b.classList.contains('ad-sheet-opt'));
    const done = within(dialog).getByRole('button', { name: 'Готово' });

    done.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(opts[0]);

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(done);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('Escape закрывает шит и возвращает фокус на триггер', () => {
    const { trigger } = openSelect();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('выбор опции отдаёт значение, закрывает шит и возвращает фокус', () => {
    const onChange = vi.fn();
    const { trigger, dialog } = openSelect({ onChange });
    fireEvent.click(within(dialog).getByText('Второй'));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('выбор уже выбранной опции тоже закрывает шит и возвращает фокус', () => {
    const onChange = vi.fn();
    const { trigger, dialog } = openSelect({ onChange });
    fireEvent.click(within(dialog).getByText('Первый'));
    expect(onChange).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('Android back закрывает шит и возвращает фокус на триггер', () => {
    const { trigger } = openSelect();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(runBackInterceptors()).toBe(false);
  });

  it('клик по бэкдропу закрывает без onChange и возвращает фокус', () => {
    const onChange = vi.fn();
    const { trigger } = openSelect({ onChange });
    fireEvent.click(document.querySelector('.ad-sheet-backdrop')!);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it('фокус на контейнере диалога не выпускается Tab/Shift+Tab', () => {
    const { dialog } = openSelect();
    const opts = within(dialog)
      .getAllByRole('button')
      .filter((b) => b.classList.contains('ad-sheet-opt'));
    const done = within(dialog).getByRole('button', { name: 'Готово' });

    dialog.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(opts[0]);

    dialog.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(done);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});
