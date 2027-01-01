/**
 * desktop-command-palette.test.tsx — командная палитра Windows-оболочки (Ctrl+K):
 * группы/недавние, фильтрация, клавиатура (↑/↓ с закольцовыванием, Enter, Esc),
 * действия/навигация, пустой результат, клик по подложке и опциям, EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DESKTOP_COMMANDS, type DesktopCommand } from '../../core/desktop-command-palette';
import type { DesktopDataHit } from '../../core/desktop-data-search';
import { setLocale } from '../../data/interactions-labels';
import { DesktopCommandPalette, type DesktopCommandPaletteProps } from '../desktop/DesktopCommandPalette';

const dataSearchMock = vi.hoisted(() => vi.fn());

vi.mock('../../core/desktop-data-search', () => ({
  searchDesktopData: dataSearchMock,
  DESKTOP_DATA_KIND_LABELS: {
    exercise: 'Упражнение',
    food: 'Продукт',
    lab: 'Анализ',
    note: 'Заметка',
    task: 'Задача',
    article: 'Статья',
    workout: 'Тренировка',
    supplement: 'Добавка',
    calendar: 'Событие',
    biomech: 'Биомеханика',
  },
}));

const DATA_HITS: DesktopDataHit[] = [
  {
    id: 'exercise:bench_press',
    kind: 'exercise',
    title: 'Жим штанги лёжа',
    subtitle: 'Упражнение · Грудь',
    route: { tab: 'training', subTab: 'library' },
    keywords: ['жим'],
  },
  {
    id: 'food:oats',
    kind: 'food',
    title: 'Овсяные хлопья',
    subtitle: 'Продукт · 352 ккал/100 г',
    route: { tab: 'nutrition', subTab: 'diary' },
    keywords: ['овсян'],
  },
];

const CUSTOM_COMMANDS: DesktopCommand[] = [
  {
    id: 'nav:home',
    title: 'Главная',
    subtitle: 'Обзор',
    group: 'navigation',
    keywords: ['home', 'главная'],
    shortcut: 'Ctrl+1',
    target: 'dashboard',
    icon: 'home',
  },
  {
    id: 'nav:training',
    title: 'Тренинг',
    subtitle: 'Тренировки',
    group: 'navigation',
    keywords: ['training', 'тренинг'],
    shortcut: 'Ctrl+2',
    target: 'training',
    icon: 'training',
  },
];

function renderPalette(overrides: Partial<DesktopCommandPaletteProps> = {}) {
  const props: DesktopCommandPaletteProps = {
    open: true,
    onClose: vi.fn(),
    onNavigate: vi.fn(),
    onAction: vi.fn(),
    onRemember: vi.fn(),
    ...overrides,
  };
  const view = render(<DesktopCommandPalette {...props} />);
  return { ...view, props };
}

function optionTitles(): string[] {
  return screen
    .getAllByRole('option')
    .map((option) => option.querySelector('.d-palette-item-title')?.textContent ?? '');
}

beforeEach(() => {
  setLocale('ru');
  dataSearchMock.mockReset();
  dataSearchMock.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  dataSearchMock.mockReset();
});

describe('DesktopCommandPalette', () => {
  it('1. закрытая палитра возвращает null', () => {
    const { container } = renderPalette({ open: false });
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('2. открытая палитра: dialog, input в фокусе, aria-атрибуты, подвал с подсказками', () => {
    const { container } = renderPalette();
    const dialog = screen.getByRole('dialog', { name: 'Поиск и команды' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.classList.contains('d-palette')).toBe(true);
    const input = screen.getByRole('combobox', { name: 'Поиск и команды' }) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-controls')).toBe('d-palette-list');
    expect(input.getAttribute('aria-autocomplete')).toBe('list');
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');
    expect(input.getAttribute('placeholder')).toBe('Раздел, действие или команда…');
    expect(container.querySelector('.d-palette-esc')?.textContent).toBe('Esc');
    const list = screen.getByRole('listbox', { name: 'Поиск и команды' });
    expect(list.id).toBe('d-palette-list');
    expect(dialog.textContent).toContain('выбор');
    expect(dialog.textContent).toContain('открыть');
    expect(dialog.textContent).toContain('закрыть');
    expect(screen.getAllByRole('option').length).toBeGreaterThan(10);
  });

  it('3. пустой запрос: группы разделов + «Недавние» при recentIds, плохая нумерация сквозная', () => {
    renderPalette({ recentIds: ['nav:labs'] });
    const recentGroup = screen.getByRole('group', { name: 'Недавние' });
    const recentOption = within(recentGroup).getByRole('option');
    expect(recentOption.id).toBe('d-palette-opt-0');
    expect(recentOption.getAttribute('aria-selected')).toBe('true');
    expect(recentOption.textContent).toContain('Анализы');
    expect(screen.getByRole('group', { name: 'Разделы' })).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Тренировки' })).not.toBeNull();
    const navGroup = screen.getByRole('group', { name: 'Разделы' });
    expect(within(navGroup).queryByText('Анализы')).toBeNull();
    const firstNavOption = within(navGroup).getAllByRole('option')[0];
    expect(firstNavOption.id).toBe('d-palette-opt-1');
    expect(firstNavOption.textContent).toContain('Главная');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');
  });

  it('4. ввод «анализ» фильтрует команды, скрывает недавние и сбрасывает активный пункт', () => {
    const { props } = renderPalette({ recentIds: ['nav:home'] });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'анализ' } });
    expect(input.value).toBe('анализ');
    const titles = optionTitles();
    expect(titles).toContain('Анализы');
    expect(titles).toContain('Дневник анализов');
    expect(titles).toContain('Отчёты анализов');
    expect(titles).not.toContain('Тренинг');
    expect(titles).not.toContain('Питание');
    expect(titles[0]).toBe('Анализы');
    expect(screen.queryByRole('group', { name: 'Недавние' })).toBeNull();
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');
    const options = screen.getAllByRole('option');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('false');
    expect(options[0].classList.contains('is-active')).toBe(true);
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onAction).not.toHaveBeenCalled();
  });

  it('5. клавиатура: ↑/↓ закольцовываются, Enter выбирает активный пункт и запоминает его', () => {
    const { props } = renderPalette({ commands: CUSTOM_COMMANDS });
    expect(optionTitles()).toEqual(['Главная', 'Тренинг']);
    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-1');
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-1');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(props.onRemember).toHaveBeenCalledWith('nav:training');
    expect(props.onNavigate).toHaveBeenCalledWith('training');
    expect(props.onAction).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('6. системная команда действия: «свернуть» → Enter вызывает onAction("toggle-sidebar")', () => {
    const toggleCommands = DESKTOP_COMMANDS.filter((command) => command.id === 'sys:toggle-sidebar');
    expect(toggleCommands.length).toBe(1);
    const { props } = renderPalette({ commands: toggleCommands });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'свернуть' } });
    const options = screen.getAllByRole('option');
    expect(options.length).toBe(1);
    expect(options[0].textContent).toContain('Свернуть/развернуть навигацию');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onAction).toHaveBeenCalledWith('toggle-sidebar');
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onRemember).toHaveBeenCalledWith('sys:toggle-sidebar');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('6b. клик по системной команде действия в полном каталоге вызывает onAction', () => {
    const { props } = renderPalette();
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'свернуть' } });
    const toggle = screen
      .getAllByRole('option')
      .find((option) => option.textContent?.includes('Свернуть/развернуть навигацию'));
    expect(toggle).toBeDefined();
    fireEvent.click(toggle as HTMLElement);
    expect(props.onAction).toHaveBeenCalledWith('toggle-sidebar');
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onRemember).toHaveBeenCalledWith('sys:toggle-sidebar');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('7. клик по опции выбирает её (onRemember + onNavigate + onClose), mouseEnter меняет активный', () => {
    const { props } = renderPalette({ commands: CUSTOM_COMMANDS });
    const options = screen.getAllByRole('option');
    fireEvent.mouseEnter(options[1]);
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(options[0].getAttribute('aria-selected')).toBe('false');
    fireEvent.mouseDown(options[1]);
    fireEvent.click(options[1]);
    expect(props.onRemember).toHaveBeenCalledWith('nav:training');
    expect(props.onNavigate).toHaveBeenCalledWith('training');
    expect(props.onAction).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('8. Escape закрывает палитру и не всплывает до document', () => {
    const { props } = renderPalette();
    const docSpy = vi.fn();
    document.addEventListener('keydown', docSpy);
    try {
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
      expect(props.onClose).toHaveBeenCalledTimes(1);
      expect(docSpy).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', docSpy);
    }
  });

  it('9. пустой результат: «Ничего не найдено», Enter/стрелки безопасны', () => {
    const { props } = renderPalette({ commands: CUSTOM_COMMANDS });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'щщщщ' } });
    expect(screen.queryAllByRole('option').length).toBe(0);
    expect(screen.getByText('Ничего не найдено')).not.toBeNull();
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onAction).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('10. подложка закрывает по mousedown, клик внутри палитры — нет', () => {
    const { container, props } = renderPalette();
    const overlay = container.querySelector('.d-palette-overlay') as HTMLElement;
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(overlay);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('11. повторное открытие сбрасывает запрос, активный пункт и фокус', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    const onAction = vi.fn();
    const { rerender } = render(
      <DesktopCommandPalette open={false} onClose={onClose} onNavigate={onNavigate} onAction={onAction} />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<DesktopCommandPalette open onClose={onClose} onNavigate={onNavigate} onAction={onAction} />);
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'анализ' } });
    expect(input.value).toBe('анализ');
    rerender(<DesktopCommandPalette open={false} onClose={onClose} onNavigate={onNavigate} onAction={onAction} />);
    rerender(<DesktopCommandPalette open onClose={onClose} onNavigate={onNavigate} onAction={onAction} />);
    const reopened = screen.getByRole('combobox') as HTMLInputElement;
    expect(reopened.value).toBe('');
    expect(document.activeElement).toBe(reopened);
    expect(reopened.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');
  });

  it('12. пропсы commands/title/placeholder и EN-локаль', () => {
    setLocale('en');
    renderPalette({ commands: CUSTOM_COMMANDS, title: 'Commands', placeholder: 'Find…' });
    expect(screen.getByRole('dialog', { name: 'Commands' })).not.toBeNull();
    const input = screen.getByRole('combobox', { name: 'Commands' }) as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('Find…');
    expect(optionTitles()).toEqual(['Главная', 'Тренинг']);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('select');
    expect(dialog.textContent).toContain('open');
    expect(dialog.textContent).toContain('close');
    fireEvent.change(input, { target: { value: 'щщщщ' } });
    expect(screen.getByText('No results')).not.toBeNull();
  });

  it('13. EN-локаль по умолчанию: заголовок, placeholder и подсказки на английском', () => {
    setLocale('en');
    renderPalette({ commands: CUSTOM_COMMANDS });
    expect(screen.getByRole('dialog', { name: 'Search and commands' })).not.toBeNull();
    const input = screen.getByRole('combobox', { name: 'Search and commands' }) as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('Section, action or command…');
  });

  it('14. openTabs: группа «Открытые вкладки» первой, бейдж «активна», выбор вкладки и скрытие при поиске', () => {
    const { props } = renderPalette({
      commands: CUSTOM_COMMANDS,
      openTabs: [
        { id: 'tab-1', title: 'Тренинг', subtitle: 'Тренировки', active: true },
        { id: 'tab-2', title: 'Анализы', subtitle: 'Дневник анализов' },
      ],
      onSelectTab: vi.fn(),
    });
    const tabsGroup = screen.getByRole('group', { name: 'Открытые вкладки' });
    const tabOptions = within(tabsGroup).getAllByRole('option');
    expect(tabOptions.length).toBe(2);
    expect(tabOptions[0].textContent).toContain('Тренинг');
    expect(tabOptions[0].textContent).toContain('активна');
    expect(tabOptions[1].textContent).toContain('Анализы');
    expect(tabOptions[1].textContent).not.toContain('активна');
    expect(optionTitles().slice(0, 4)).toEqual(['Тренинг', 'Анализы', 'Главная', 'Тренинг']);

    const options = screen.getAllByRole('option');
    expect(options[0].id).toBe('d-palette-opt-0');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].id).toBe('d-palette-opt-1');
    expect(options[2].id).toBe('d-palette-opt-2');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-1');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onSelectTab).toHaveBeenCalledWith('tab-2');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('option')[1]);
    expect(props.onSelectTab).toHaveBeenCalledTimes(2);
    expect(props.onSelectTab).toHaveBeenLastCalledWith('tab-2');

    fireEvent.change(input, { target: { value: 'тренинг' } });
    expect(screen.queryByRole('group', { name: 'Открытые вкладки' })).toBeNull();
    expect(optionTitles()).toEqual(['Тренинг']);
  });

  it('15. подсказки футера: Ctrl+Enter при onOpenRoute/onOpenInNewTab, Ctrl+Tab при tabSwitchHint', () => {
    const { rerender } = render(
      <DesktopCommandPalette
        open
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        onAction={vi.fn()}
        commands={CUSTOM_COMMANDS}
      />,
    );
    expect(screen.getByRole('dialog').textContent).not.toContain('Ctrl+Enter');
    expect(screen.getByRole('dialog').textContent).not.toContain('Ctrl+Tab');

    rerender(
      <DesktopCommandPalette
        open
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        onAction={vi.fn()}
        commands={CUSTOM_COMMANDS}
        onOpenRoute={vi.fn()}
        tabSwitchHint
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Ctrl+Enter');
    expect(dialog.textContent).toContain('новой вкладке');
    expect(dialog.textContent).toContain('Ctrl+Tab');
    expect(dialog.textContent).toContain('вкладки');
  });

  it('16. поиск по данным: debounce 180 мс, busy-индикатор, группа «Данные» в конце, Enter → onOpenRoute', async () => {
    dataSearchMock.mockResolvedValue(DATA_HITS);
    const onOpenRoute = vi.fn();
    const { props } = renderPalette({ commands: CUSTOM_COMMANDS, enableDataSearch: true, onOpenRoute });
    const input = screen.getByRole('combobox') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'ж' } });
    expect(dataSearchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Ищем по данным…')).toBeNull();

    fireEvent.change(input, { target: { value: 'жим' } });
    expect(dataSearchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Ищем по данным…')).not.toBeNull();
    expect(document.querySelector('.d-palette-searching')).not.toBeNull();

    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(dataSearchMock).toHaveBeenCalledWith('жим', { limitPerKind: 4 });

    const dataGroup = await screen.findByRole('group', { name: 'Данные' });
    expect(screen.queryByText('Ищем по данным…')).toBeNull();
    const groups = screen.getAllByRole('group');
    expect(groups[groups.length - 1].getAttribute('aria-label')).toBe('Данные');
    const dataOptions = within(dataGroup).getAllByRole('option');
    expect(dataOptions.length).toBe(2);
    expect(dataOptions[0].textContent).toContain('Жим штанги лёжа');
    expect(dataOptions[0].textContent).toContain('Упражнение · Грудь');
    expect(dataOptions[0].querySelector('.d-palette-kind')?.textContent).toBe('Упражнение');
    expect(dataOptions[1].querySelector('.d-palette-kind')?.textContent).toBe('Продукт');

    const targetIndex = Number(dataOptions[0].id.replace('d-palette-opt-', ''));
    for (let i = 0; i < targetIndex; i += 1) {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    }
    expect(input.getAttribute('aria-activedescendant')).toBe(dataOptions[0].id);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onOpenRoute).toHaveBeenCalledWith(DATA_HITS[0].route, { newTab: false });
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('17. Ctrl+Enter по данным передаёт newTab: true в onOpenRoute', async () => {
    dataSearchMock.mockResolvedValue(DATA_HITS);
    const onOpenRoute = vi.fn();
    renderPalette({ commands: CUSTOM_COMMANDS, enableDataSearch: true, onOpenRoute });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'жим' } });
    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });
    const dataGroup = await screen.findByRole('group', { name: 'Данные' });
    const option = within(dataGroup).getAllByRole('option')[0];
    const targetIndex = Number(option.id.replace('d-palette-opt-', ''));
    for (let i = 0; i < targetIndex; i += 1) {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    }
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(onOpenRoute).toHaveBeenCalledWith(DATA_HITS[0].route, { newTab: true });
  });

  it('18. data hit без onOpenRoute: fallback onNavigate; при enableDataSearch=false поиск не запускается', async () => {
    dataSearchMock.mockResolvedValueOnce([DATA_HITS[1]]);
    const { props, unmount } = renderPalette({ commands: CUSTOM_COMMANDS, enableDataSearch: true });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'овсян' } });
    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });
    const dataGroup = await screen.findByRole('group', { name: 'Данные' });
    const option = within(dataGroup).getAllByRole('option')[0];
    expect(option.textContent).toContain('Овсяные хлопья');
    const targetIndex = Number(option.id.replace('d-palette-opt-', ''));
    for (let i = 0; i < targetIndex; i += 1) {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    }
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onNavigate).toHaveBeenCalledWith('nutrition');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    unmount();

    dataSearchMock.mockClear();
    const off = renderPalette({ commands: CUSTOM_COMMANDS });
    const offInput = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(offInput, { target: { value: 'тренинг' } });
    fireEvent.keyDown(offInput, { key: 'Enter' });
    expect(dataSearchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Ищем по данным…')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Данные' })).toBeNull();
    expect(off.props.onNavigate).toHaveBeenCalledWith('training');
  });

  it('19. устаревший ответ поиска по данным игнорируется', async () => {
    let resolveFirst: (hits: DesktopDataHit[]) => void = () => {};
    let resolveSecond: (hits: DesktopDataHit[]) => void = () => {};
    dataSearchMock
      .mockImplementationOnce(
        () =>
          new Promise<DesktopDataHit[]>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<DesktopDataHit[]>((resolve) => {
            resolveSecond = resolve;
          }),
      );
    renderPalette({ commands: CUSTOM_COMMANDS, enableDataSearch: true });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'жим' } });
    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });

    fireEvent.change(input, { target: { value: 'присед' } });
    await act(async () => {
      resolveFirst([{ ...DATA_HITS[0], id: 'exercise:stale', title: 'Устаревший жим' }]);
    });
    expect(screen.queryByText('Устаревший жим')).toBeNull();

    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(2), { timeout: 1500 });
    await act(async () => {
      resolveSecond([{ ...DATA_HITS[0], id: 'exercise:fresh', title: 'Свежий присед' }]);
    });
    await waitFor(() => expect(within(screen.getByRole('listbox')).getByText('Свежий присед')).not.toBeNull());
    expect(screen.queryByText('Устаревший жим')).toBeNull();
    expect(screen.queryByText('Ищем по данным…')).toBeNull();
  });

  it('20. Ctrl+Enter по команде с onOpenInNewTab открывает новую вкладку', () => {
    const onOpenInNewTab = vi.fn();
    const { props } = renderPalette({ commands: CUSTOM_COMMANDS, onOpenInNewTab });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'тренинг' } });
    const option = screen.getAllByRole('option')[0];
    expect(option.textContent).toContain('Тренинг');
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(onOpenInNewTab).toHaveBeenCalledWith('training', 'Тренинг');
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('21. ошибка поиска по данным гасится: индикатор исчезает, палитра не падает', async () => {
    dataSearchMock.mockRejectedValueOnce(new Error('data search failed'));
    renderPalette({ commands: CUSTOM_COMMANDS, enableDataSearch: true });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'жим' } });
    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });
    await waitFor(() => expect(screen.queryByText('Ищем по данным…')).toBeNull());
    expect(screen.queryByRole('group', { name: 'Данные' })).toBeNull();
    expect(screen.getByText('Ничего не найдено')).not.toBeNull();
  });

  it('22. режимы: префиксы задают placeholder, пустые состояния и фильтруют выдачу', () => {
    renderPalette({
      commands: CUSTOM_COMMANDS,
      enableDataSearch: true,
      openTabs: [{ id: 'tab-1', title: 'Анализы', subtitle: 'Дневник анализов' }],
      onSelectTab: vi.fn(),
      onOpenRoute: vi.fn(),
    });
    const input = screen.getByRole('combobox') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '> тр' } });
    expect(input.getAttribute('placeholder')).toBe('Команда…');
    expect(optionTitles()).toEqual(['Тренинг']);
    expect(screen.queryByRole('group', { name: 'Открытые вкладки' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Данные' })).toBeNull();

    fireEvent.change(input, { target: { value: '@ тр' } });
    expect(input.getAttribute('placeholder')).toBe('Раздел…');
    expect(optionTitles()).toEqual(['Тренинг']);

    fireEvent.change(input, { target: { value: '#' } });
    expect(input.getAttribute('placeholder')).toBe('Вкладка…');
    expect(optionTitles()).toEqual(['Анализы']);

    fireEvent.change(input, { target: { value: '# анал' } });
    expect(optionTitles()).toEqual(['Анализы']);

    fireEvent.change(input, { target: { value: '#щщщ' } });
    expect(screen.getByText('Нет подходящих вкладок')).not.toBeNull();

    fireEvent.change(input, { target: { value: '/' } });
    expect(input.getAttribute('placeholder')).toBe('Поиск по данным…');
    expect(screen.getByText('Ничего не найдено в данных')).not.toBeNull();

    fireEvent.change(input, { target: { value: '? щщщщ' } });
    expect(input.getAttribute('placeholder')).toBe('Справка…');
    expect(screen.getByText('Справка не найдена')).not.toBeNull();

    expect(dataSearchMock).not.toHaveBeenCalled();
  });

  it('23. режим > не запускает поиск по данным и не показывает вкладки', async () => {
    renderPalette({
      commands: CUSTOM_COMMANDS,
      enableDataSearch: true,
      openTabs: [{ id: 'tab-1', title: 'Тренинг' }],
    });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '>жим' } });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(dataSearchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Данные' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Открытые вкладки' })).toBeNull();
    expect(screen.getByText('Нет подходящих действий')).not.toBeNull();
  });

  it('24. режим /: поиск по данным без префикса, только группа «Данные», превью data', async () => {
    dataSearchMock.mockResolvedValue(DATA_HITS);
    const onOpenRoute = vi.fn();
    renderPalette({ commands: CUSTOM_COMMANDS, enableDataSearch: true, onOpenRoute });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '/жим' } });
    expect(screen.getByText('Ищем по данным…')).not.toBeNull();
    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(dataSearchMock).toHaveBeenCalledWith('жим', { limitPerKind: 4 });
    const dataGroup = await screen.findByRole('group', { name: 'Данные' });
    expect(screen.getAllByRole('group')).toHaveLength(1);
    const dataOptions = within(dataGroup).getAllByRole('option');
    expect(dataOptions.map((option) => option.querySelector('.d-palette-item-title')?.textContent)).toEqual([
      'Жим штанги лёжа',
      'Овсяные хлопья',
    ]);
    expect(screen.queryByRole('group', { name: 'Разделы' })).toBeNull();

    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('d-palette-with-preview')).toBe(true);
    const preview = dialog.querySelector('.d-palette-preview') as HTMLElement;
    expect(preview.getAttribute('data-preview-kind')).toBe('data');
    expect(preview.querySelector('.d-palette-preview-title')?.textContent).toBe('Жим штанги лёжа');
    expect(preview.querySelector('.d-palette-preview-sub')?.textContent).toBe('Упражнение · Грудь');
    expect(preview.querySelector('.d-palette-preview-meta')?.textContent).toBe('Упражнение');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onOpenRoute).toHaveBeenCalledWith(DATA_HITS[0].route, { newTab: false });
  });

  it('25. режим @: только nav-команды; > показывает и action-команды', () => {
    const mixed: DesktopCommand[] = [
      ...CUSTOM_COMMANDS,
      {
        id: 'action:home-extra',
        title: 'Главная команда',
        subtitle: 'Быстрое действие',
        group: 'actions',
        keywords: ['главная'],
        action: 'workspace-save',
        icon: 'plan',
      },
    ];
    renderPalette({ commands: mixed });
    const input = screen.getByRole('combobox') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '@ главн' } });
    expect(optionTitles()).toEqual(['Главная']);

    fireEvent.change(input, { target: { value: '> главн' } });
    const titles = optionTitles();
    expect(titles).toContain('Главная');
    expect(titles).toContain('Главная команда');
    expect(titles).toHaveLength(2);

    fireEvent.change(input, { target: { value: '@щщщ' } });
    expect(screen.getByText('Нет подходящих разделов')).not.toBeNull();
  });

  it('26. режим ?: справка со списком клавиш и режимов, без опций, preview help, Enter ничего не делает', () => {
    const { props } = renderPalette({ commands: CUSTOM_COMMANDS });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '?' } });
    expect(input.getAttribute('placeholder')).toBe('Справка…');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(input.getAttribute('aria-activedescendant')).toBeNull();

    const shortcutsGroup = screen.getByRole('group', { name: 'Горячие клавиши' });
    expect(screen.getByRole('group', { name: 'Режимы поиска' })).not.toBeNull();
    expect(within(shortcutsGroup).getByText('Палитра команд')).not.toBeNull();
    expect(within(shortcutsGroup).getByText('Быстрый ввод')).not.toBeNull();
    expect(within(shortcutsGroup).getByText('Ctrl+Shift+N')).not.toBeNull();

    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('d-palette-with-preview')).toBe(true);
    const preview = dialog.querySelector('.d-palette-preview') as HTMLElement;
    expect(preview.getAttribute('data-preview-kind')).toBe('help');
    expect(preview.querySelector('.d-palette-preview-title')?.textContent).toBe('Палитра команд');
    expect(preview.querySelector('.d-palette-preview-kbd')?.textContent).toBe('Ctrl+K');

    const quickRow = within(shortcutsGroup).getByText('Быстрый ввод').closest('.d-palette-help-row') as HTMLElement;
    fireEvent.mouseEnter(quickRow);
    expect(preview.querySelector('.d-palette-preview-title')?.textContent).toBe('Быстрый ввод');
    expect(preview.querySelector('.d-palette-preview-kbd')?.textContent).toBe('Ctrl+Shift+N');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onNavigate).not.toHaveBeenCalled();
    expect(props.onAction).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('27. превью меняется с активным пунктом: вкладка → команда → пусто', () => {
    const { props } = renderPalette({
      commands: CUSTOM_COMMANDS,
      openTabs: [{ id: 'tab-1', title: 'Анализы', subtitle: 'Дневник анализов', active: true }],
      onSelectTab: vi.fn(),
    });
    const dialog = screen.getByRole('dialog');
    const readPreview = () => dialog.querySelector('.d-palette-preview') as HTMLElement | null;
    expect(dialog.classList.contains('d-palette-with-preview')).toBe(true);
    let preview = readPreview() as HTMLElement;
    expect(preview.getAttribute('data-preview-kind')).toBe('tab');
    expect(preview.querySelector('.d-palette-preview-title')?.textContent).toBe('Анализы');
    expect(preview.querySelector('.d-palette-preview-sub')?.textContent).toBe('Дневник анализов');
    expect(preview.querySelector('.d-palette-preview-meta')?.textContent).toBe('Активна');

    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    preview = readPreview() as HTMLElement;
    expect(preview.getAttribute('data-preview-kind')).toBe('command');
    expect(preview.querySelector('.d-palette-preview-title')?.textContent).toBe('Главная');
    expect(preview.querySelector('.d-palette-preview-sub')?.textContent).toBe('Обзор');
    expect(preview.querySelector('.d-palette-preview-meta')?.textContent).toBe('nav:home · Разделы');
    expect(preview.querySelector('.d-palette-preview-kbd')?.textContent).toBe('Ctrl+1');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    preview = readPreview() as HTMLElement;
    expect(preview.querySelector('.d-palette-preview-title')?.textContent).toBe('Тренинг');
    expect(preview.querySelector('.d-palette-preview-meta')?.textContent).toBe('nav:training · Разделы');
    expect(preview.querySelector('.d-palette-preview-kbd')?.textContent).toBe('Ctrl+2');

    fireEvent.change(input, { target: { value: 'щщщщ' } });
    expect(readPreview()).toBeNull();
    expect(dialog.classList.contains('d-palette-with-preview')).toBe(false);
    expect(props.onNavigate).not.toHaveBeenCalled();
  });

  it('28. Home/End/PageUp/PageDown прыгают по списку с ограничением диапазона', () => {
    renderPalette();
    const input = screen.getByRole('combobox') as HTMLInputElement;
    const last = DESKTOP_COMMANDS.length - 1;
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');

    fireEvent.keyDown(input, { key: 'End' });
    expect(input.getAttribute('aria-activedescendant')).toBe(`d-palette-opt-${last}`);
    fireEvent.keyDown(input, { key: 'Home' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');
    fireEvent.keyDown(input, { key: 'PageDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-5');
    fireEvent.keyDown(input, { key: 'PageDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-10');
    fireEvent.keyDown(input, { key: 'PageUp' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-5');
    fireEvent.keyDown(input, { key: 'Home' });
    fireEvent.keyDown(input, { key: 'PageUp' });
    expect(input.getAttribute('aria-activedescendant')).toBe('d-palette-opt-0');
    fireEvent.keyDown(input, { key: 'End' });
    fireEvent.keyDown(input, { key: 'PageDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe(`d-palette-opt-${last}`);
  });

  it('29. live-region: «Найдено N» меняется с числом результатов', () => {
    renderPalette({ commands: CUSTOM_COMMANDS });
    const live = document.querySelector('.d-palette-live') as HTMLElement;
    expect(live).not.toBeNull();
    expect(live.classList.contains('d-sr-only')).toBe(true);
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe('Найдено 2');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'тренинг' } });
    expect(live.textContent).toBe('Найдено 1');
    fireEvent.change(input, { target: { value: 'щщщщ' } });
    expect(live.textContent).toBe('Найдено 0');
  });

  it('30. EN-локаль: live-region «N results» и плейсхолдер данных', () => {
    setLocale('en');
    renderPalette({ commands: CUSTOM_COMMANDS });
    expect(document.querySelector('.d-palette-live')?.textContent).toBe('2 results');
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '/ ' } });
    expect(input.getAttribute('placeholder')).toBe('Search data…');
    expect(screen.getByText('No data found')).not.toBeNull();
  });

  it('31. Alt+Enter: данные → onOpenRoute со split, вкладка → onSplitTab', async () => {
    dataSearchMock.mockResolvedValue(DATA_HITS);
    const onOpenRoute = vi.fn();
    const onSelectTab = vi.fn();
    const onSplitTab = vi.fn();
    const first = renderPalette({
      commands: CUSTOM_COMMANDS,
      enableDataSearch: true,
      onOpenRoute,
      onSelectTab,
      onSplitTab,
      openTabs: [{ id: 'tab-1', title: 'Анализы' }],
    });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '/жим' } });
    await waitFor(() => expect(dataSearchMock).toHaveBeenCalledTimes(1), { timeout: 1500 });
    const dataGroup = await screen.findByRole('group', { name: 'Данные' });
    const dataOption = within(dataGroup).getAllByRole('option')[0];
    const dataIndex = Number(dataOption.id.replace('d-palette-opt-', ''));
    for (let i = 0; i < dataIndex; i += 1) {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    }
    fireEvent.keyDown(input, { key: 'Enter', altKey: true });
    expect(onOpenRoute).toHaveBeenCalledWith(DATA_HITS[0].route, { newTab: false, split: true });
    expect(onSplitTab).not.toHaveBeenCalled();
    first.unmount();

    const second = renderPalette({
      commands: CUSTOM_COMMANDS,
      onSelectTab: vi.fn(),
      onSplitTab,
      openTabs: [{ id: 'tab-1', title: 'Анализы', active: true }],
    });
    const input2 = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input2, { target: { value: '#анал' } });
    expect(optionTitles()).toEqual(['Анализы']);
    fireEvent.keyDown(input2, { key: 'Enter', altKey: true });
    expect(onSplitTab).toHaveBeenCalledWith('tab-1');
    expect(second.props.onSelectTab).not.toHaveBeenCalled();
    expect(second.props.onClose).toHaveBeenCalledTimes(1);
  });

  it('32. nav:health находится и открывается через onNavigate("health")', () => {
    const { props } = renderPalette();
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'здоровье' } });
    const options = screen.getAllByRole('option');
    expect(options[0].textContent).toContain('Здоровье');
    expect(options[0].id).toBe('d-palette-opt-0');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onNavigate).toHaveBeenCalledWith('health');
    expect(props.onRemember).toHaveBeenCalledWith('nav:health');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('33. props placeholder/title перекрывают режимные плейсхолдеры', () => {
    renderPalette({ commands: CUSTOM_COMMANDS, title: 'Commands', placeholder: 'Find…' });
    expect(screen.getByRole('dialog', { name: 'Commands' })).not.toBeNull();
    const input = screen.getByRole('combobox', { name: 'Commands' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '/жим' } });
    expect(input.getAttribute('placeholder')).toBe('Find…');
  });

  it('34. закрытие возвращает фокус на элемент-источник (а не в удалённое поле)', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    const onAction = vi.fn();
    const host = document.createElement('div');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.textContent = 'Открыть';
    host.appendChild(trigger);
    document.body.appendChild(host);
    try {
      trigger.focus();
      expect(document.activeElement).toBe(trigger);
      const { rerender } = render(
        <DesktopCommandPalette open={false} onClose={onClose} onNavigate={onNavigate} onAction={onAction} />,
      );
      rerender(<DesktopCommandPalette open onClose={onClose} onNavigate={onNavigate} onAction={onAction} />);
      expect(document.activeElement).toBe(screen.getByRole('combobox'));
      rerender(<DesktopCommandPalette open={false} onClose={onClose} onNavigate={onNavigate} onAction={onAction} />);
      expect(document.activeElement).toBe(trigger);
    } finally {
      host.remove();
    }
  });
});
