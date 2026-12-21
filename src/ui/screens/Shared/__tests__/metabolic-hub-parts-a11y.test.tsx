/**
 * metabolic-hub-parts-a11y.test.tsx — доступность попапов MhNum и MhRename:
 * role=dialog/aria-modal, focus trap (Tab), возврат фокуса на триггер после
 * закрытия, Escape/Enter и aria-invalid/aria-describedby у ошибки ввода.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MhNum, MhRename } from '../metabolic-hub.parts';

afterEach(() => {
  cleanup();
  // Портал живёт в document.body — подчищаем, если что-то осталось.
  document.body.innerHTML = '';
});

const dialogButtons = (root: HTMLElement) => Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];

describe('MhNum: доступность попапа', () => {
  it('открывается по клику: role=dialog, aria-modal=true, фокус в инпуте', () => {
    render(<MhNum label="Вода факт, л/сут" optional hint="Сколько выпито за сутки" onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вода факт, л\/сут: не задано/ });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Вода факт, л/сут' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const input = dialog.querySelector('input') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(document.activeElement).toBe(input);
  });

  it('невалидный ввод + OK: role=alert, aria-invalid=true, aria-describedby ссылается на ошибку и подсказку', () => {
    render(<MhNum label="Вода факт, л/сут" value={2} optional hint="Сколько выпито за сутки" onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вода факт, л\/сут: 2/ });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    const input = dialog.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBeNull();

    fireEvent.change(input, { target: { value: 'abc' } });
    const ok = dialogButtons(dialog).find((b) => b.textContent?.trim() === 'OK')!;
    fireEvent.click(ok);

    const alert = dialog.querySelector('[role="alert"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.textContent || '').toMatch(/число/i);
    expect(alert.id).toMatch(/^mh-num-err-/);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    const describedBy = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    expect(describedBy).toContain(alert.id);
    expect(document.getElementById(alert.id)).toBe(alert);

    const hintEl = dialog.querySelector('[id^="mh-num-hint-"]') as HTMLElement;
    expect(hintEl).toBeTruthy();
    expect(describedBy).toContain(hintEl.id);
    expect(document.getElementById(hintEl.id)).toBe(hintEl);
  });

  it('Escape закрывает попап и возвращает фокус на триггер', () => {
    render(<MhNum label="Вода факт, л/сут" optional onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вода факт, л\/сут: не задано/ });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    const input = dialog.querySelector('input') as HTMLInputElement;
    input.focus();
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('Tab зацикливается внутри диалога: последний → первый, Shift+Tab первый → последний', () => {
    render(<MhNum label="Вода факт, л/сут" optional onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вода факт, л\/сут: не задано/ });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    const input = dialog.querySelector('input') as HTMLInputElement;
    const buttons = dialogButtons(dialog);
    const ok = buttons.find((b) => b.textContent?.trim() === 'OK')!;
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Очистить', 'Отмена', 'OK']);

    ok.focus();
    fireEvent.keyDown(ok, { key: 'Tab' });
    expect(document.activeElement).toBe(input);

    input.focus();
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(ok);
  });

  it('после OK / Отмена / Очистить фокус возвращается на триггер', () => {
    render(<MhNum label="Вода факт, л/сут" optional onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вода факт, л\/сут: не задано/ });
    const openDialog = () => {
      trigger.focus();
      fireEvent.click(trigger);
      return screen.getByRole('dialog');
    };
    const clickButton = (dialog: HTMLElement, text: string) =>
      fireEvent.click(dialogButtons(dialog).find((b) => b.textContent?.trim() === text)!);

    // OK с пустым полем → onChange(undefined) и закрытие
    let dialog = openDialog();
    clickButton(dialog, 'OK');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    dialog = openDialog();
    clickButton(dialog, 'Отмена');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    dialog = openDialog();
    clickButton(dialog, 'Очистить');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

const RenameHarness: React.FC<{ onSubmitSpy?: () => void; onCancelSpy?: () => void }> = ({
  onSubmitSpy,
  onCancelSpy,
}) => {
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState('Сценарий 1');
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Переименовать
      </button>
      <MhRename
        open={open}
        title="Переименовать сценарий"
        value={value}
        onChange={setValue}
        onSubmit={() => {
          onSubmitSpy?.();
          setOpen(false);
        }}
        onCancel={() => {
          onCancelSpy?.();
          setOpen(false);
        }}
      />
    </div>
  );
};

describe('MhRename: доступность попапа', () => {
  it('открывается с aria-modal=true, Escape закрывает и возвращает фокус на кнопку', () => {
    const onCancelSpy = vi.fn();
    render(<RenameHarness onCancelSpy={onCancelSpy} />);
    const trigger = screen.getByRole('button', { name: 'Переименовать' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Переименовать сценарий' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const input = dialog.querySelector('input') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onCancelSpy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(trigger);
  });

  it('Tab зацикливается внутри диалога переименования', () => {
    render(<RenameHarness />);
    const trigger = screen.getByRole('button', { name: 'Переименовать' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    const input = dialog.querySelector('input') as HTMLInputElement;
    const buttons = dialogButtons(dialog);
    const cancel = buttons.find((b) => b.textContent?.trim() === 'Отмена')!;
    const save = buttons.find((b) => b.textContent?.trim() === 'Сохранить')!;
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Отмена', 'Сохранить']);

    save.focus();
    fireEvent.keyDown(save, { key: 'Tab' });
    expect(document.activeElement).toBe(input);

    input.focus();
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(save);

    // средний элемент хук не трогает (в jsdom без браузерного default фокус остаётся на нём)
    cancel.focus();
    fireEvent.keyDown(cancel, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
  });

  it('Enter в инпуте отправляет форму и возвращает фокус на триггер', () => {
    const onSubmitSpy = vi.fn();
    render(<RenameHarness onSubmitSpy={onSubmitSpy} />);
    const trigger = screen.getByRole('button', { name: 'Переименовать' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    const input = dialog.querySelector('input') as HTMLInputElement;
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSubmitSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('MhNum: min/max и фокус без предварительного focus()', () => {
  it('значение вне min/max показывает ошибку и не закрывает попап (не «молча клампит»)', () => {
    const onChange = vi.fn();
    render(<MhNum label="Вода, л" value={15} min={10} max={20} suffix=" л" onChange={onChange} />);
    const trigger = screen.getByRole('button', { name: /Вода, л: 15 л/ });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    const input = dialog.querySelector('input') as HTMLInputElement;
    const ok = dialogButtons(dialog).find((b) => b.textContent?.trim() === 'OK')!;

    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.click(ok);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(dialog.querySelector('[role="alert"]')?.textContent || '').toMatch(/Максимум 20/);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.click(ok);
    expect(onChange).not.toHaveBeenCalled();
    expect(dialog.querySelector('[role="alert"]')?.textContent || '').toMatch(/Минимум 10/);

    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(ok);
    expect(onChange).toHaveBeenCalledWith(12);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('фокус возвращается на триггер, даже если тач-клик по кнопке не давал ей фокус', () => {
    render(<MhNum label="Вода, л" value={2} optional onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: /Вода, л: 2/ });
    // имитируем тач: activeElement остаётся body, кнопка не сфокусирована
    (document.activeElement as HTMLElement | null)?.blur?.();
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    const ok = dialogButtons(dialog).find((b) => b.textContent?.trim() === 'OK')!;
    fireEvent.click(ok);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
