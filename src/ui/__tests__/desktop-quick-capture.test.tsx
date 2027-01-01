/**
 * desktop-quick-capture.test.tsx — Spotlight быстрого ввода: фокус, живой
 * разбор, подсказки ошибок, Enter-сохранение с undo, Esc/подложка, фокус-трап
 * и EN-подписи.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import { setLocale } from '../../data/interactions-labels';
import { QUICK_CAPTURE_EXAMPLES } from '../../core/desktop-quick-capture';
import { applyQuickCapture } from '../../core/desktop-quick-capture-apply';
import { DesktopQuickCapture } from '../desktop/DesktopQuickCapture';

vi.mock('../../core/desktop-quick-capture-apply', () => ({
  applyQuickCapture: vi.fn(),
}));

const applyMock = vi.mocked(applyQuickCapture);

function renderOpen(props: Partial<React.ComponentProps<typeof DesktopQuickCapture>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const view = render(<DesktopQuickCapture open onClose={onClose} onSaved={onSaved} {...props} />);
  const input = view.container.querySelector('.d-qc-input') as HTMLInputElement;
  return { ...view, onClose, onSaved, input };
}

beforeEach(() => {
  applyMock.mockReset();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  vi.useRealTimers();
});

describe('DesktopQuickCapture', () => {
  it('1. закрытый оверлей ничего не рендерит', () => {
    const onClose = vi.fn();
    const { container } = render(<DesktopQuickCapture open={false} onClose={onClose} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('2. открытый: роль dialog, автофокус в поле, примеры, пустая подсказка', () => {
    const { container, input } = renderOpen();
    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('d-qc-panel')).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Быстрый ввод');
    expect(container.querySelector('.d-qc-overlay')?.classList.contains('d-dialog-overlay')).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(input.placeholder).toContain('вес 82,5');

    const examples = Array.from(container.querySelectorAll('.d-qc-example')).map((el) => el.textContent);
    expect(examples).toEqual([...QUICK_CAPTURE_EXAMPLES]);
    const error = container.querySelector('.d-qc-error');
    expect(error?.textContent).toContain('Введите запись');
    const help = container.querySelector('.d-qc-help') as HTMLElement;
    expect(help.textContent).toContain('Enter');
    expect(help.textContent).toContain('Esc');
  });

  it('3. живой разбор: чип типа и превью для веса/давления/воды', () => {
    const { container, input } = renderOpen();
    fireEvent.change(input, { target: { value: 'вес 82,5' } });
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Вес');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('82,5');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('кг');
    expect(container.querySelector('.d-qc-error')).toBeNull();

    fireEvent.change(input, { target: { value: 'давление 120/80 пульс 64' } });
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Давление');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('120/80');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('пульс 64');

    fireEvent.change(input, { target: { value: 'вода 300' } });
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Вода');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('300 мл');
  });

  it('4. Enter сохраняет: applyQuickCapture, onSaved, очистка поля и Отменить', () => {
    const undo = vi.fn();
    applyMock.mockReturnValue({
      ok: true,
      kind: 'weight',
      summaryRu: 'Вес 82,5 кг записан за сегодня',
      summaryEn: 'Weight 82.5 kg saved for today',
      undo,
    });
    const { container, input, onSaved, onClose } = renderOpen();
    fireEvent.change(input, { target: { value: 'вес 82,5' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(applyMock).toHaveBeenCalledTimes(1);
    expect(applyMock.mock.calls[0][0]).toMatchObject({
      ok: true,
      kind: 'weight',
      payload: { kind: 'weight', kg: 82.5 },
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved.mock.calls[0][0]).toMatchObject({
      kind: 'weight',
      summary: 'Вес 82,5 кг записан за сегодня',
      undo,
    });
    expect(onClose).not.toHaveBeenCalled();

    const saved = container.querySelector('.d-qc-saved') as HTMLElement;
    expect(saved.textContent).toContain('Вес 82,5 кг записан за сегодня');
    expect(input.value).toBe('');
    expect(container.querySelector('.d-qc-preview')).toBeNull();

    const undoBtn = screen.getByRole('button', { name: 'Отменить' });
    expect(undoBtn.classList.contains('d-qc-undo')).toBe(true);
    fireEvent.click(undoBtn);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.d-qc-saved')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('5. разные подсказки для empty/unknown/invalid', () => {
    const { container, input } = renderOpen();
    const text = () => container.querySelector('.d-qc-error')?.textContent ?? '';
    const emptyText = text();
    expect(emptyText).toContain('Введите запись');

    fireEvent.change(input, { target: { value: 'просто текст' } });
    const unknownText = text();
    expect(unknownText).toContain('не распознан');
    expect(container.querySelector('.d-qc-chip')?.classList.contains('d-qc-chip--error')).toBe(true);
    expect(container.querySelector('.d-qc-preview')).toBeNull();

    fireEvent.change(input, { target: { value: 'вес 500' } });
    const invalidText = text();
    expect(invalidText).toContain('диапазона');
    expect(new Set([emptyText, unknownText, invalidText]).size).toBe(3);
  });

  it('6. ошибка applyQuickCapture показывается в .d-qc-error, onSaved не вызывается (D-31: без ветки unsupported)', () => {
    applyMock.mockReturnValue({ ok: false, error: 'limit' });
    const { container, input, onSaved } = renderOpen();
    fireEvent.change(input, { target: { value: 'тренировка: жим лёжа 5x5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(applyMock).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    const errors = Array.from(container.querySelectorAll('.d-qc-error')).map((el) => el.textContent);
    expect(errors.join(' ')).toContain('лимит');
    expect(container.querySelector('.d-qc-saved')).toBeNull();

    applyMock.mockReturnValue({ ok: false, error: 'storage' });
    fireEvent.change(input, { target: { value: 'вес 82,5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(container.querySelector('.d-qc-error')?.textContent).toContain('хранилище');

    // Неизвестный код ошибки → общий честный текст (недостижимой ветки «пока нельзя сохранить» нет).
    applyMock.mockReturnValue({ ok: false, error: 'unknown' as never });
    fireEvent.change(input, { target: { value: 'вода 300' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(container.querySelector('.d-qc-error')?.textContent).toContain('Не удалось сохранить запись');
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'desktop', 'DesktopQuickCapture.tsx'), 'utf-8');
    expect(src).not.toContain('пока нельзя сохранить');
    expect(src).not.toContain("case 'unsupported'");
  });

  it('7. Enter при невалидном вводе не вызывает applyQuickCapture', () => {
    const { input } = renderOpen();
    fireEvent.change(input, { target: { value: 'вес 500' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(applyMock).not.toHaveBeenCalled();
  });

  it('8. Esc и клик по подложке закрывают, клик внутри панели — нет', () => {
    const { container, onClose } = renderOpen();
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(container.querySelector('.d-qc-overlay') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('9. закрытие возвращает фокус предыдущему элементу', () => {
    const onClose = vi.fn();
    const trigger = document.createElement('button');
    trigger.textContent = 'trigger';
    document.body.appendChild(trigger);
    try {
      const { rerender } = render(<DesktopQuickCapture open={false} onClose={onClose} />);
      trigger.focus();
      expect(document.activeElement).toBe(trigger);
      rerender(<DesktopQuickCapture open onClose={onClose} />);
      const input = document.querySelector('.d-qc-input') as HTMLInputElement;
      expect(document.activeElement).toBe(input);
      rerender(<DesktopQuickCapture open={false} onClose={onClose} />);
      expect(document.activeElement).toBe(trigger);
    } finally {
      trigger.remove();
    }
  });

  it('10. initialText подставляется при открытии, пример кликом заполняет поле', () => {
    const { container, input } = renderOpen({ initialText: 'вода 300' });
    expect(input.value).toBe('вода 300');
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Вода');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('300 мл');

    fireEvent.click(screen.getByRole('button', { name: 'вес 82,5' }));
    expect(input.value).toBe('вес 82,5');
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Вес');
  });

  it('11. фокус-трап: Tab снаружи/с последнего и Shift+Tab с первого остаются в панели', () => {
    const { container, input } = renderOpen();
    const examples = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-qc-example'));
    const last = examples[examples.length - 1];

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    try {
      outside.focus();
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(input);

      last.focus();
      expect(document.activeElement).toBe(last);
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(input);

      input.focus();
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(last);
    } finally {
      outside.remove();
    }
  });

  it('12. «Отменить» исчезает через 5 секунд', () => {
    vi.useFakeTimers();
    applyMock.mockReturnValue({
      ok: true,
      kind: 'water',
      summaryRu: 'Вода 300 мл записана',
      summaryEn: 'Water 300 ml saved',
      undo: vi.fn(),
    });
    const { container, input } = renderOpen();
    fireEvent.change(input, { target: { value: 'вода 300' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(container.querySelector('.d-qc-saved')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(container.querySelector('.d-qc-saved')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(container.querySelector('.d-qc-saved')).toBeNull();
  });

  it('13. EN-локаль: подписи, чипы, превью, ошибки и кнопка Undo', () => {
    setLocale('en');
    applyMock.mockReturnValue({
      ok: true,
      kind: 'weight',
      summaryRu: 'Вес 82,5 кг записан за сегодня',
      summaryEn: 'Weight 82.5 kg saved for today',
      undo: vi.fn(),
    });
    const { container, input, onSaved } = renderOpen();
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Quick capture');
    expect(input.placeholder).toContain('weight 82.5');
    expect(container.querySelector('.d-qc-error')?.textContent).toContain('Type an entry');
    expect(container.querySelector('.d-qc-help')?.textContent).toContain('save');

    fireEvent.change(input, { target: { value: 'weight 82.5' } });
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Weight');
    expect(container.querySelector('.d-qc-preview')?.textContent).toContain('Weight 82.5 kg');

    fireEvent.change(input, { target: { value: 'просто текст' } });
    expect(container.querySelector('.d-qc-error')?.textContent).toContain('not recognized');

    fireEvent.change(input, { target: { value: 'weight 82.5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSaved.mock.calls[0][0].summary).toBe('Weight 82.5 kg saved for today');
    expect(container.querySelector('.d-qc-saved')?.textContent).toContain('Weight 82.5 kg saved');
    expect(screen.getByRole('button', { name: 'Undo' })).not.toBeNull();
  });

  it('14. тренировка: превью ведёт в журнал тренировок (RU/EN)', () => {
    const { container, input } = renderOpen();
    fireEvent.change(input, { target: { value: 'тренировка: жим лёжа 5x5' } });
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Тренировка');
    expect(container.querySelector('.d-qc-preview')?.textContent).toBe('Тренировка: жим лёжа 5x5 → журнал тренировок');
    act(() => {
      setLocale('en');
    });
    expect(container.querySelector('.d-qc-chip')?.textContent).toContain('Workout');
    expect(container.querySelector('.d-qc-preview')?.textContent).toBe('Workout: жим лёжа 5x5 → training log');
  });
});
