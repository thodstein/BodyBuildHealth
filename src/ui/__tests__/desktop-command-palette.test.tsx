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
    await waitFor(() => expect(screen.getByText('Свежий присед')).not.toBeNull());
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
});
