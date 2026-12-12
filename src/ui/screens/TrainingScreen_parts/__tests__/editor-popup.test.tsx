/**
 * editor-popup.test.tsx — EditorPopupSelect/EditorPopupNumber (общий попап-выбор
 * ручного конструктора). Кнопка-триггер → тёмный sheet в portal на body.
 * a11y: dialog + listbox, roving tabindex, фокус-трап и возврат фокуса на триггер.
 */
import React from 'react';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { EditorPopupSelect, EditorPopupNumber } from '../EditorPopup';

const OPTIONS = [
  { id: 'hypertrophy', label: '💪 Мышечная масса', desc: 'Фазы набора' },
  { id: 'cut', label: '✂️ Сушка' },
  { id: 'maintenance', label: '⚖ Поддержание' },
];

afterEach(() => cleanup());

describe('EditorPopupSelect', () => {
  it('показывает выбранную опцию на кнопке-триггере', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />);
    expect(screen.getByText('✂️ Сушка')).toBeTruthy();
  });

  it('без выбранного значения показывает placeholder', () => {
    render(<EditorPopupSelect value="" options={OPTIONS} onChange={() => {}} placeholder="Выбрать" />);
    expect(screen.getByText('Выбрать')).toBeTruthy();
  });

  it('открывает попап по клику и выбирает опцию с onChange', () => {
    let picked = '';
    render(<EditorPopupSelect value="hypertrophy" options={OPTIONS} onChange={(v) => (picked = v)} title="Цель" />);
    fireEvent.click(screen.getByRole('button', { name: '💪 Мышечная масса' }));
    fireEvent.click(screen.getByText('⚖ Поддержание'));
    expect(picked).toBe('maintenance');
  });

  it('показывает desc выбранной/доступных опций в попапе', () => {
    render(<EditorPopupSelect value="hypertrophy" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Фазы набора')).toBeTruthy();
  });

  it('закрывается по клику на подложку', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Закрыть')).toBeTruthy();
    fireEvent.click(screen.getByTestId('editor-popup-overlay'));
    expect(screen.queryByText('Закрыть')).toBeNull();
  });

  it('disabled блокирует открытие', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} disabled />);
    const btn = screen.getByRole('button');
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(btn);
    expect(screen.queryByText('Закрыть')).toBeNull();
  });

  it('aria-label передаётся на триггер', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} ariaLabel="Цель программы" />);
    expect(screen.getByRole('button', { name: 'Цель программы' })).toBeTruthy();
  });

  it('открывается как dialog и закрывается по Escape', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} title="Цель" />);
    fireEvent.click(screen.getByRole('button', { name: '✂️ Сушка' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Цель');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('связывает триггер со списком: aria-haspopup/aria-expanded/aria-controls, listbox aria-labelledby', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} title="Цель" />);
    const trigger = screen.getByRole('button', { name: '✂️ Сушка' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-controls')).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const listbox = screen.getByRole('listbox');
    expect(listbox.id).toBeTruthy();
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
    expect(listbox.getAttribute('aria-labelledby')).toBe(screen.getByText('Цель').id);
  });

  it('при открытии фокус на выбранной опции, без выбора — на первой', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '✂️ Сушка' }));
    expect(document.activeElement).toBe(screen.getAllByRole('option')[1]);
    cleanup();

    render(<EditorPopupSelect value="" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '—' }));
    expect(document.activeElement).toBe(screen.getAllByRole('option')[0]);
  });

  it('ArrowDown/ArrowUp/Home/End перемещают фокус по опциям', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '✂️ Сушка' }));
    const options = screen.getAllByRole('option');
    expect(document.activeElement).toBe(options[1]);

    fireEvent.keyDown(options[1], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[2]);
    fireEvent.keyDown(options[2], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(options[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[2]);
    fireEvent.keyDown(options[2], { key: 'Home' });
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(options[0], { key: 'End' });
    expect(document.activeElement).toBe(options[2]);
  });

  it('Tab/Shift+Tab не выпускают фокус из диалога', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '✂️ Сушка' }));
    const dialog = screen.getByRole('dialog');
    const options = screen.getAllByRole('option');
    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });

    closeBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(options[1]);
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(closeBtn);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('после Escape фокус возвращается на триггер', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />);
    const trigger = screen.getByRole('button', { name: '✂️ Сушка' });
    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
  });

  it('после выбора, «Закрыть» и клика по подложке фокус возвращается на триггер', () => {
    let picked = '';
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={(v) => (picked = v)} />);
    const trigger = screen.getByRole('button', { name: '✂️ Сушка' });

    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('⚖ Поддержание'));
    expect(picked).toBe('maintenance');
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByTestId('editor-popup-overlay'));
    expect(document.activeElement).toBe(trigger);
  });
});

describe('EditorPopupNumber', () => {
  it('показывает текущее число на кнопке-триггере', () => {
    render(<EditorPopupNumber value={3} min={1} max={7} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: '3' })).toBeTruthy();
  });

  it('открывает диапазон и выбирает число', () => {
    let picked = 0;
    render(<EditorPopupNumber value={3} min={1} max={4} onChange={(v) => (picked = v)} title="Тренировок в неделе" />);
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(screen.getByText('Тренировок в неделе')).toBeTruthy();
    fireEvent.click(screen.getByText('2'));
    expect(picked).toBe(2);
  });

  it('format применяется к отображению и опциям', () => {
    render(<EditorPopupNumber value={2} min={1} max={3} onChange={() => {}} format={(v) => `${v} дн`} />);
    expect(screen.getByRole('button', { name: '2 дн' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2 дн' }));
    expect(screen.getByText('1 дн')).toBeTruthy();
    expect(screen.getByText('3 дн')).toBeTruthy();
  });

  it('dialog/aria/listbox: aria-haspopup, aria-controls, фокус на текущем числе', () => {
    render(<EditorPopupNumber value={3} min={1} max={4} onChange={() => {}} title="Тренировок в неделе" />);
    const trigger = screen.getByRole('button', { name: '3' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Тренировок в неделе');

    const listbox = screen.getByRole('listbox');
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
    expect(listbox.getAttribute('aria-labelledby')).toBe(screen.getByText('Тренировок в неделе').id);

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(4);
    expect(document.activeElement).toBe(options[2]);

    fireEvent.keyDown(options[2], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(options[1], { key: 'End' });
    expect(document.activeElement).toBe(options[3]);

    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    closeBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(options[3]);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('после выбора числа фокус возвращается на триггер', () => {
    let picked = 0;
    render(<EditorPopupNumber value={3} min={1} max={4} onChange={(v) => (picked = v)} />);
    const trigger = screen.getByRole('button', { name: '3' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('2'));
    expect(picked).toBe(2);
    expect(document.activeElement).toBe(trigger);
  });
});

describe('фон, Android back и scroll lock', () => {
  let app: HTMLDivElement;

  const historyMarker = () => (window.history.state as Record<string, unknown> | null)?.['__editorPopup'] === true;

  beforeEach(() => {
    window.history.replaceState(null, '');
    document.body.style.overflow = '';
    app = document.createElement('div');
    app.id = 'app';
    document.body.appendChild(app);
  });

  afterEach(() => {
    cleanup();
    app.remove();
    document.body.style.overflow = '';
    window.history.replaceState(null, '');
  });

  it('пока попап открыт, #app inert + aria-hidden, после закрытия — снято', () => {
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />, { container: app });
    const trigger = screen.getByRole('button', { name: '✂️ Сушка' });
    fireEvent.click(trigger);

    expect(app.hasAttribute('inert')).toBe(true);
    expect(app.getAttribute('aria-hidden')).toBe('true');

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.hasAttribute('inert')).toBe(false);
    expect(app.getAttribute('aria-hidden')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('popstate (Android back) закрывает попап и возвращает фокус на триггер', () => {
    render(<EditorPopupNumber value={3} min={1} max={4} onChange={() => {}} />, { container: app });
    const trigger = screen.getByRole('button', { name: '3' });
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(historyMarker()).toBe(true);
    expect(app.hasAttribute('inert')).toBe(true);

    fireEvent.popState(window);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(app.hasAttribute('inert')).toBe(false);
  });

  it('блокирует скролл body и восстанавливает прежнее значение', () => {
    document.body.style.overflow = 'auto';
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />, { container: app });
    const trigger = screen.getByRole('button', { name: '✂️ Сушка' });

    fireEvent.click(trigger);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.style.overflow).toBe('auto');
  });

  it('не перезаписывает чужой scroll lock (body уже hidden)', () => {
    document.body.style.overflow = 'hidden';
    render(<EditorPopupSelect value="cut" options={OPTIONS} onChange={() => {}} />, { container: app });
    fireEvent.click(screen.getByRole('button', { name: '✂️ Сушка' }));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.style.overflow).toBe('hidden');
  });
});
