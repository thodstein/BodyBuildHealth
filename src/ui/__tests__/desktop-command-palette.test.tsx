/**
 * desktop-command-palette.test.tsx — командная палитра Windows-оболочки (Ctrl+K):
 * группы/недавние, фильтрация, клавиатура (↑/↓ с закольцовыванием, Enter, Esc),
 * действия/навигация, пустой результат, клик по подложке и опциям, EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DESKTOP_COMMANDS, type DesktopCommand } from '../../core/desktop-command-palette';
import { setLocale } from '../../data/interactions-labels';
import { DesktopCommandPalette, type DesktopCommandPaletteProps } from '../desktop/DesktopCommandPalette';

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
});

afterEach(() => {
  cleanup();
  setLocale('ru');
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
});
