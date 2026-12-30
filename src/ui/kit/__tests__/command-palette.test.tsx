/**
 * command-palette.test.tsx — контракт kit/CommandPalette (волна UI-W1).
 *
 * Проверяет портал в document.body, role=dialog/combobox/listbox/option,
 * aria-activedescendant, закольцованные стрелки, Home/End, Enter, Escape,
 * клик/наведение, ввод запроса, пустое состояние, focus-trap, возврат фокуса
 * на открывший элемент и сброс активного пункта при смене query/groups/открытии.
 */
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CommandPalette, type PaletteGroupView, type PaletteItemView } from '../CommandPalette';

afterEach(cleanup);

function makeGroups(): PaletteGroupView[] {
  return [
    {
      id: 'screens',
      title: 'Экраны',
      items: [
        { id: 'tab:home', icon: 'home', title: 'Сегодня', subtitle: 'BodyBuildHealth' },
        { id: 'tab:training', icon: 'dumbbell', title: 'Тренировка', hint: 'Enter' },
      ],
    },
    {
      id: 'actions',
      title: 'Действия',
      items: [{ id: 'quick:water', icon: 'droplet', title: 'Вода +250 мл', subtitle: 'Сразу в дневник воды' }],
    },
  ];
}

function flat(groups: PaletteGroupView[]): PaletteItemView[] {
  return groups.flatMap((g) => g.items);
}

function renderPalette(overrides: Partial<React.ComponentProps<typeof CommandPalette>> = {}) {
  const props: React.ComponentProps<typeof CommandPalette> = {
    open: true,
    onClose: vi.fn(),
    title: 'Поиск и команды',
    placeholder: 'Раздел, действие или упражнение…',
    query: '',
    onQueryChange: vi.fn(),
    groups: makeGroups(),
    onPick: vi.fn(),
    emptyText: 'Ничего не найдено',
    closeLabel: 'Закрыть',
    hintText: 'Стрелки — выбор, Enter — открыть, Esc — закрыть',
    testId: 'lx-palette-test',
    ...overrides,
  };
  const view = render(<CommandPalette {...props} />);
  return { props, view };
}

async function flushFocus() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
}

describe('CommandPalette — разметка и доступность', () => {
  it('закрыта — ничего не рендерит, в том числе в body', () => {
    const { view } = renderPalette({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.lx-palette')).toBeNull();
    expect(view.container.innerHTML).toBe('');
  });

  it('открыта: портал в body, dialog/combobox/listbox/option, aria-activedescendant', async () => {
    const { view } = renderPalette();
    const dialog = screen.getByRole('dialog', { name: 'Поиск и команды' });
    // Портал живёт в document.body, а не в контейнере render().
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.contains(dialog)).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-testid')).toBe('lx-palette-test');
    expect(dialog.className).toContain('lx-sheet');
    expect(dialog.className).toContain('lx-palette');

    const backdrop = document.querySelector('.lx-palette-backdrop');
    expect(backdrop?.className).toContain('lx-sheet-backdrop');

    const input = screen.getByRole('combobox');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-autocomplete')).toBe('list');
    expect(input.getAttribute('placeholder')).toBe('Раздел, действие или упражнение…');
    const listId = input.getAttribute('aria-controls');
    expect(listId).toBeTruthy();
    const list = document.getElementById(listId!);
    expect(list).not.toBeNull();
    expect(list?.getAttribute('role')).toBe('listbox');
    expect(list?.getAttribute('aria-label')).toBe('Поиск и команды');

    const groups = screen.getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Экраны', 'Действия']);
    expect(groups[0].querySelector('.lx-palette__group-title')?.textContent).toBe('Экраны');
    expect(groups[1].querySelector('.lx-palette__group-title')?.textContent).toBe('Действия');

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('false');
    expect(options[0].className).toContain('is-active');
    expect(options[0].id).toBe(input.getAttribute('aria-activedescendant'));
    expect(document.getElementById(options[0].id)).toBe(options[0]);

    expect(options[0].querySelector('.lx-palette__item-title')?.textContent).toBe('Сегодня');
    expect(options[0].querySelector('.lx-palette__item-sub')?.textContent).toBe('BodyBuildHealth');
    expect(options[1].querySelector('.lx-palette__item-hint')?.textContent).toBe('Enter');
    expect(options[0].querySelector('[data-lx-icon="home"]')).not.toBeNull();
    expect(options[2].querySelector('.lx-palette__item-sub')?.textContent).toBe('Сразу в дневник воды');
    expect(document.querySelector('.lx-palette__hint')?.textContent).toContain('Esc');

    await flushFocus();
    expect(document.activeElement).toBe(input);
  });
});

describe('CommandPalette — клавиатура и выбор', () => {
  it('ArrowDown/ArrowUp закольцовывают по всем пунктам, Home/End прыгают к краям', () => {
    const { props } = renderPalette();
    const input = screen.getByRole('combobox');
    const options = screen.getAllByRole('option');
    const activeId = () => input.getAttribute('aria-activedescendant');
    const activeIndex = () => options.findIndex((o) => o.id === activeId());

    expect(activeIndex()).toBe(0);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(activeIndex()).toBe(1);
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(activeIndex()).toBe(2);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(activeIndex()).toBe(0);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(activeIndex()).toBe(2);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(activeIndex()).toBe(1);
    fireEvent.keyDown(input, { key: 'End' });
    expect(activeIndex()).toBe(2);
    fireEvent.keyDown(input, { key: 'Home' });
    expect(activeIndex()).toBe(0);
    expect(props.onPick).not.toHaveBeenCalled();
  });

  it('Enter выбирает активный пункт; клик и наведение мышью работают', () => {
    const { props } = renderPalette();
    const input = screen.getByRole('combobox');
    const options = screen.getAllByRole('option');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onPick).toHaveBeenCalledTimes(1);
    expect(props.onPick).toHaveBeenLastCalledWith(flat(props.groups)[1]);

    // Наведение меняет активный пункт, клик выбирает именно его.
    fireEvent.mouseEnter(options[2]);
    expect(options[2].getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[2].id);
    fireEvent.mouseDown(options[2]);
    fireEvent.click(options[2]);
    expect(props.onPick).toHaveBeenCalledTimes(2);
    expect(props.onPick).toHaveBeenLastCalledWith(flat(props.groups)[2]);
  });

  it('Escape закрывает (stopPropagation не пускает событие выше диалога)', () => {
    const { props } = renderPalette();
    const onDocumentKey = vi.fn();
    document.addEventListener('keydown', onDocumentKey);
    try {
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
      expect(props.onClose).toHaveBeenCalledTimes(1);
      expect(onDocumentKey).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', onDocumentKey);
    }
  });

  it('кнопка закрытия и клик по подложке вызывают onClose; клик по диалогу — нет', () => {
    const { props } = renderPalette();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole('dialog');
    fireEvent.mouseDown(dialog);
    expect(props.onClose).toHaveBeenCalledTimes(1);

    const backdrop = document.querySelector('.lx-palette-backdrop') as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('ввод текста отдаётся наверх через onQueryChange', () => {
    const { props } = renderPalette();
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'вода' } });
    expect(props.onQueryChange).toHaveBeenCalledWith('вода');
  });

  it('пустые группы — пустое состояние emptyText, без option', () => {
    const { props } = renderPalette({ groups: [] });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    const empty = document.querySelector('.lx-palette__empty');
    expect(empty?.textContent).toBe('Ничего не найдено');
    const input = screen.getByRole('combobox');
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    // Клавиши на пустом списке не падают и не вызывают onPick.
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onPick).not.toHaveBeenCalled();
    // Группа с нулём пунктов тоже даёт пустое состояние.
    cleanup();
    renderPalette({ groups: [{ id: 'g', title: 'Пусто', items: [] }] });
    expect(document.querySelector('.lx-palette__empty')?.textContent).toBe('Ничего не найдено');
  });
});

describe('CommandPalette — сброс активности и фокус', () => {
  it('активный пункт сбрасывается в 0 при смене query, состава groups и открытии', () => {
    const { props, view } = renderPalette();
    const input = () => screen.getByRole('combobox');
    const activeIndex = () =>
      screen.getAllByRole('option').findIndex((o) => o.id === input().getAttribute('aria-activedescendant'));

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(activeIndex()).toBe(2);

    // Тот же состав групп новой ссылкой — выбор не сбивается.
    view.rerender(<CommandPalette {...props} groups={makeGroups()} />);
    expect(activeIndex()).toBe(2);

    // Смена query → сброс в 0.
    view.rerender(<CommandPalette {...props} groups={makeGroups()} query="вод" />);
    expect(activeIndex()).toBe(0);

    fireEvent.keyDown(input(), { key: 'End' });
    expect(activeIndex()).toBe(2);
    // Смена состава groups → сброс в 0.
    const changed: PaletteGroupView[] = [
      { id: 'screens', title: 'Экраны', items: [makeGroups()[0].items[0]] },
      { id: 'actions', title: 'Действия', items: makeGroups()[1].items },
    ];
    view.rerender(<CommandPalette {...props} groups={changed} query="вод" />);
    expect(activeIndex()).toBe(0);

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(activeIndex()).toBe(1);
    // Закрытие и повторное открытие → сброс в 0.
    view.rerender(<CommandPalette {...props} groups={changed} query="вод" open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    view.rerender(<CommandPalette {...props} groups={changed} query="вод" open />);
    expect(activeIndex()).toBe(0);
  });

  it('focus-trap: Tab и Shift+Tab цикличны и не выпускают фокус из диалога', async () => {
    const prevOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get(this: HTMLElement) {
        return this.parentElement;
      },
    });
    try {
      renderPalette();
      await flushFocus();
      const dialog = screen.getByRole('dialog');
      const input = screen.getByRole('combobox');
      const close = screen.getByRole('button', { name: 'Закрыть' });
      const options = screen.getAllByRole('option');
      const lastOption = options[options.length - 1];

      // Фокус в поле поиска; Tab с последнего пункта → на первый focusable (input).
      lastOption.focus();
      fireEvent.keyDown(lastOption, { key: 'Tab' });
      expect(document.activeElement).toBe(input);
      expect(dialog.contains(document.activeElement)).toBe(true);

      // Shift+Tab с первого → на последний.
      fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(lastOption);

      // Tab с первого элемента (input) не выпускает фокус из диалога.
      input.focus();
      fireEvent.keyDown(input, { key: 'Tab' });
      expect(dialog.contains(document.activeElement)).toBe(true);
      // Кнопка закрытия — часть focus-trap: фокус с неё не выходит наружу.
      close.focus();
      fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
      close.focus();
      fireEvent.keyDown(close, { key: 'Tab' });
      expect(dialog.contains(document.activeElement)).toBe(true);

      // Фокус на самом root (tabIndex=-1): Tab → первый, Shift+Tab → последний.
      dialog.focus();
      fireEvent.keyDown(dialog, { key: 'Tab' });
      expect(document.activeElement).toBe(input);
      dialog.focus();
      fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(lastOption);
    } finally {
      if (prevOffsetParent) Object.defineProperty(HTMLElement.prototype, 'offsetParent', prevOffsetParent);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetParent;
    }
  });

  it('фокус уходит в input при открытии и возвращается на открывший элемент при закрытии', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Открыть палитру
          </button>
          <CommandPalette
            open={open}
            onClose={() => setOpen(false)}
            title="Поиск"
            placeholder="Найти…"
            query=""
            onQueryChange={() => {}}
            groups={makeGroups()}
            onPick={() => {}}
            emptyText="Пусто"
          />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Открыть палитру' });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    await flushFocus();
    expect(document.activeElement).toBe(screen.getByRole('combobox'));

    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });
});
