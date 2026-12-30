/**
 * desktop-start.test.tsx — вкладка «Старт» (Ctrl+T) Windows-оболочки:
 * герой (палитра/новая вкладка), «Продолжить» (до 6 вкладок, пустое
 * состояние), избранное, быстрые действия с точными маршрутами workspace
 * и sessionStorage-флагом питания, подсказки клавиш, type=button, RU/EN.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopStart } from '../desktop/DesktopStart';

const TABS = [
  { id: 'tab-1', title: 'Главная', section: 'home' },
  { id: 'tab-2', title: 'Анализы', subtitle: '12 показателей', section: 'labs' },
  { id: 'tab-3', title: 'Тренировка', section: 'training' },
  { id: 'tab-4', title: 'Питание', section: 'nutrition' },
  { id: 'tab-5', title: 'Заметки', section: 'notes' },
  { id: 'tab-6', title: 'Календарь', section: 'calendar' },
  { id: 'tab-7', title: 'Лишняя вкладка', section: 'coach' },
];

beforeEach(() => {
  setLocale('ru');
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  setLocale('ru');
});

describe('DesktopStart', () => {
  it('1. герой: eyebrow СТАРТ, h1, подзаголовок, кнопки палитры и новой вкладки', () => {
    const onOpen = vi.fn();
    const onOpenPalette = vi.fn();
    const onNewTab = vi.fn();
    const { container } = render(
      <DesktopStart tabs={[]} onOpen={onOpen} onOpenPalette={onOpenPalette} onNewTab={onNewTab} />,
    );
    const root = container.querySelector('.d-start') as HTMLElement;
    expect(root.getAttribute('data-desktop')).toBe('start');
    expect(container.querySelector('.d-start-hero')).not.toBeNull();
    expect(container.querySelector('.d-start-eyebrow')?.textContent).toBe('СТАРТ');
    expect(screen.getByRole('heading', { level: 1, name: 'С чего начнём?' })).toBeInTheDocument();
    expect(container.querySelector('.d-start-sub')?.textContent).toContain('Продолжите открытую вкладку');

    const paletteBtn = screen.getByRole('button', { name: 'Командная палитра · Ctrl K' });
    expect(paletteBtn.classList.contains('d-btn')).toBe(true);
    expect(paletteBtn.classList.contains('d-btn-primary')).toBe(true);
    fireEvent.click(paletteBtn);
    expect(onOpenPalette).toHaveBeenCalledTimes(1);

    const newTabBtn = screen.getByRole('button', { name: 'Новая вкладка' });
    expect(newTabBtn.classList.contains('d-btn')).toBe(true);
    expect(newTabBtn.classList.contains('d-btn-primary')).toBe(false);
    fireEvent.click(newTabBtn);
    expect(onNewTab).toHaveBeenCalledTimes(1);

    expect(onOpen).not.toHaveBeenCalled();
  });

  it('2. пустой список вкладок: «Открытых вкладок пока нет», без кнопок .d-start-recent', () => {
    const { container } = render(<DesktopStart tabs={[]} onOpen={vi.fn()} />);
    expect(container.querySelectorAll('.d-start-recent').length).toBe(0);
    expect(container.querySelector('.d-start-empty')?.textContent).toBe('Открытых вкладок пока нет');
  });

  it('3. «Продолжить»: максимум 6 вкладок, подзаголовок, клик вызывает onOpenTab(id)', () => {
    const onOpenTab = vi.fn();
    const { container } = render(<DesktopStart tabs={TABS} onOpen={vi.fn()} onOpenTab={onOpenTab} />);
    const recents = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-start-recent'));
    expect(recents.length).toBe(6);
    expect(recents.map((btn) => btn.querySelector('.d-start-recent-title')?.textContent)).toEqual([
      'Главная',
      'Анализы',
      'Тренировка',
      'Питание',
      'Заметки',
      'Календарь',
    ]);
    expect(container.textContent).not.toContain('Лишняя вкладка');
    expect(recents[0].querySelector('.d-start-recent-sub')).toBeNull();
    expect(recents[1].querySelector('.d-start-recent-sub')?.textContent).toBe('12 показателей');

    fireEvent.click(recents[0]);
    expect(onOpenTab).toHaveBeenCalledWith('tab-1');
    fireEvent.click(recents[1]);
    expect(onOpenTab).toHaveBeenCalledWith('tab-2');
    fireEvent.click(recents[5]);
    expect(onOpenTab).toHaveBeenCalledWith('tab-6');
    expect(onOpenTab).toHaveBeenCalledTimes(3);
  });

  it('4. «Продолжить» без onOpenTab и герой без колбэков не падают', () => {
    const { container } = render(<DesktopStart tabs={TABS} onOpen={vi.fn()} />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Командная палитра · Ctrl K' }))).not.toThrow();
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Новая вкладка' }))).not.toThrow();
    const firstRecent = container.querySelector('.d-start-recent') as HTMLButtonElement;
    expect(() => fireEvent.click(firstRecent)).not.toThrow();
  });

  it('5. быстрые действия: точные маршруты, title для приёма пищи и sessionStorage he:nut-open=add', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopStart tabs={[]} onOpen={onOpen} />);
    const quick = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-start-quick button'));
    expect(quick.length).toBe(6);
    expect(quick.map((btn) => btn.querySelector('.d-start-quick-label')?.textContent)).toEqual([
      'Приём пищи',
      'Тренировка',
      'Заметка',
      'Анализы',
      'Календарь',
      'AI-коуч',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Приём пищи' }));
    expect(sessionStorage.getItem('he:nut-open')).toBe('add');
    expect(onOpen).toHaveBeenNthCalledWith(1, { tab: 'nutrition', subTab: 'diary' }, { title: 'Дневник питания' });

    fireEvent.click(screen.getByRole('button', { name: 'Тренировка' }));
    expect(onOpen).toHaveBeenNthCalledWith(2, { tab: 'training', subTab: 'runtime' });

    fireEvent.click(screen.getByRole('button', { name: 'Заметка' }));
    expect(onOpen).toHaveBeenNthCalledWith(3, { tab: 'notes', subTab: null });

    fireEvent.click(screen.getByRole('button', { name: 'Анализы' }));
    expect(onOpen).toHaveBeenNthCalledWith(4, { tab: 'labs', subTab: 'diary' });

    fireEvent.click(screen.getByRole('button', { name: 'Календарь' }));
    expect(onOpen).toHaveBeenNthCalledWith(5, { tab: 'calendar', subTab: null });

    fireEvent.click(screen.getByRole('button', { name: 'AI-коуч' }));
    expect(onOpen).toHaveBeenNthCalledWith(6, { tab: 'coach', subTab: null });

    expect(onOpen).toHaveBeenCalledTimes(6);
    // Флаг питания выставляется только для «Приём пищи» и не перетирается остальными.
    expect(sessionStorage.getItem('he:nut-open')).toBe('add');
  });

  it('6. подсказки клавиш: 7 строк с kbd и подписями', () => {
    const { container } = render(<DesktopStart tabs={[]} onOpen={vi.fn()} />);
    const tips = Array.from(container.querySelectorAll('.d-start-tips .d-start-tip')).map((li) => ({
      keys: li.querySelector('.d-start-tip-keys')?.textContent,
      label: li.querySelector('.d-start-tip-label')?.textContent,
    }));
    expect(tips).toEqual([
      { keys: 'Ctrl+K', label: 'Командная палитра' },
      { keys: 'Ctrl+T', label: 'Новая вкладка' },
      { keys: 'Ctrl+W', label: 'Закрыть вкладку' },
      { keys: 'Ctrl+Shift+T', label: 'Вернуть вкладку' },
      { keys: 'Ctrl+Tab', label: 'Переключение вкладок' },
      { keys: 'Ctrl+\\', label: 'Сплит' },
      { keys: 'F1', label: 'Все клавиши' },
    ]);
  });

  it('7. избранное: секция появляется только при непустом списке, клик открывает маршрут', () => {
    const onOpen = vi.fn();
    const { container, rerender } = render(<DesktopStart tabs={[]} onOpen={onOpen} />);
    expect(container.textContent).not.toContain('Избранное');
    expect(container.querySelectorAll('.d-start-fav').length).toBe(0);

    rerender(
      <DesktopStart
        tabs={[]}
        onOpen={onOpen}
        favorites={[
          { tab: 'labs', subTab: null },
          { tab: 'training', subTab: 'runtime' },
        ]}
      />,
    );
    expect(container.textContent).toContain('Избранное');
    const favs = Array.from(container.querySelectorAll<HTMLButtonElement>('.d-start-fav'));
    expect(favs.length).toBe(2);
    expect(favs[0].textContent).toContain('Анализы');
    expect(favs[1].textContent).toContain('Тренинг');
    expect(favs[1].textContent).toContain('runtime');

    fireEvent.click(favs[0]);
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'labs', subTab: null });
    fireEvent.click(favs[1]);
    expect(onOpen).toHaveBeenLastCalledWith({ tab: 'training', subTab: 'runtime' });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('8. все кнопки экрана имеют type="button"', () => {
    const { container } = render(
      <DesktopStart
        tabs={TABS}
        onOpen={vi.fn()}
        favorites={[{ tab: 'home', subTab: null }]}
        onOpenPalette={vi.fn()}
        onNewTab={vi.fn()}
        onOpenTab={vi.fn()}
      />,
    );
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(10);
    for (const button of buttons) {
      expect(button.getAttribute('type')).toBe('button');
    }
  });

  it('9. EN-локаль через проп locale: все подписи, пустое состояние и title блюда', () => {
    const onOpen = vi.fn();
    const { container } = render(<DesktopStart tabs={[]} onOpen={onOpen} locale="en" />);
    expect(container.querySelector('.d-start-eyebrow')?.textContent).toBe('START');
    expect(screen.getByRole('heading', { level: 1, name: 'Where do we start?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Command palette · Ctrl K' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New tab' })).toBeInTheDocument();
    expect(container.querySelector('.d-start-empty')?.textContent).toBe('No open tabs yet');
    expect(screen.getByRole('button', { name: 'Add meal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'AI Coach' })).toBeInTheDocument();
    expect(container.querySelectorAll('.d-start-tip').length).toBe(7);

    fireEvent.click(screen.getByRole('button', { name: 'Add meal' }));
    expect(sessionStorage.getItem('he:nut-open')).toBe('add');
    expect(onOpen).toHaveBeenCalledWith({ tab: 'nutrition', subTab: 'diary' }, { title: 'Food diary' });
  });

  it('10. глобальная локаль en без пропа locale даёт английский экран', () => {
    setLocale('en');
    const { container } = render(<DesktopStart tabs={[]} onOpen={vi.fn()} />);
    expect(container.querySelector('.d-start-eyebrow')?.textContent).toBe('START');
    expect(screen.getByRole('button', { name: 'Command palette · Ctrl K' })).toBeInTheDocument();
  });
});
