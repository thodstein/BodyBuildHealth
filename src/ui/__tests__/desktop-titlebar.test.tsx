/**
 * desktop-titlebar.test.tsx — верхняя панель Windows-оболочки (Precision Console):
 * бренд, история назад/вперёд, контекст раздела, триггер палитры (Ctrl+K),
 * быстрое действие и слот справа; RU/EN-локализация.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopTitleBar, type DesktopTitleBarProps } from '../desktop/DesktopTitleBar';

function renderTitleBar(overrides: Partial<DesktopTitleBarProps> = {}) {
  const props: DesktopTitleBarProps = {
    activeLabel: 'Главная',
    activeLabelEn: 'Home',
    onOpenPalette: vi.fn(),
    onBack: vi.fn(),
    onForward: vi.fn(),
    canBack: false,
    canForward: false,
    onQuickAdd: vi.fn(),
    ...overrides,
  };
  const view = render(<DesktopTitleBar {...props} />);
  return { ...view, props };
}

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopTitleBar', () => {
  it('1. рендерит шапку: бренд, название, контекст раздела, слот справа и распорку', () => {
    const { container } = renderTitleBar({ rightSlot: <span data-testid="slot">sync</span> });
    const header = screen.getByRole('banner');
    expect(header.classList.contains('d-titlebar')).toBe(true);
    expect(header.getAttribute('data-desktop')).toBe('titlebar');
    expect(screen.getByText('Health Engine')).not.toBeNull();
    expect(container.querySelector('.d-titlebar-logo svg')).not.toBeNull();
    expect(container.querySelector('.d-titlebar-sep')).not.toBeNull();
    expect(container.querySelector('.d-titlebar-right [data-testid="slot"]')).not.toBeNull();
    expect(container.querySelector('.d-titlebar-wc')).not.toBeNull();
    expect(container.querySelector('.d-titlebar-context')?.textContent).toBe('Главная');
  });

  it('2. кнопки истории: disabled по canBack/canForward, aria-label и title с Alt+стрелками', () => {
    const { props } = renderTitleBar({ canBack: false, canForward: false });
    const back = screen.getByRole('button', { name: 'Назад' });
    const forward = screen.getByRole('button', { name: 'Вперёд' });
    expect(back.hasAttribute('disabled')).toBe(true);
    expect(forward.hasAttribute('disabled')).toBe(true);
    expect(back.getAttribute('title')).toBe('Назад (Alt+←)');
    expect(forward.getAttribute('title')).toBe('Вперёд (Alt+→)');
    fireEvent.click(back);
    fireEvent.click(forward);
    expect(props.onBack).not.toHaveBeenCalled();
    expect(props.onForward).not.toHaveBeenCalled();
  });

  it('3. активные кнопки истории вызывают onBack и onForward', () => {
    const { props } = renderTitleBar({ canBack: true, canForward: true });
    const back = screen.getByRole('button', { name: 'Назад' });
    const forward = screen.getByRole('button', { name: 'Вперёд' });
    expect(back.hasAttribute('disabled')).toBe(false);
    expect(forward.hasAttribute('disabled')).toBe(false);
    fireEvent.click(back);
    fireEvent.click(forward);
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(props.onForward).toHaveBeenCalledTimes(1);
  });

  it('4. триггер палитры команд: aria-label, aria-keyshortcuts, Ctrl K и onOpenPalette', () => {
    const { props } = renderTitleBar();
    const trigger = screen.getByRole('button', { name: 'Поиск и команды' });
    expect(trigger.classList.contains('d-command-trigger')).toBe(true);
    expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Control+K');
    expect(trigger.querySelector('.d-command-trigger-kbd')?.textContent).toBe('Ctrl K');
    expect(trigger.querySelector('.d-command-trigger-label')?.textContent).toBe('Поиск и команды');
    expect(trigger.querySelector('svg')).not.toBeNull();
    fireEvent.click(trigger);
    expect(props.onOpenPalette).toHaveBeenCalledTimes(1);
  });

  it('5. кнопка быстрого действия вызывает onQuickAdd', () => {
    const { props } = renderTitleBar();
    const quickAdd = screen.getByRole('button', { name: 'Быстрое действие' });
    expect(quickAdd.classList.contains('d-titlebar-add')).toBe(true);
    expect(quickAdd.getAttribute('title')).toBe('Быстрое действие');
    expect(quickAdd.querySelector('svg')).not.toBeNull();
    fireEvent.click(quickAdd);
    expect(props.onQuickAdd).toHaveBeenCalledTimes(1);
  });

  it('6. EN-локаль: английские подписи и активный раздел, переключение на RU вживую', () => {
    setLocale('en');
    renderTitleBar({ canBack: true, canForward: true });
    expect(document.querySelector('.d-titlebar-context')?.textContent).toBe('Home');
    expect(screen.getByRole('button', { name: 'Back' }).getAttribute('title')).toBe('Back (Alt+←)');
    expect(screen.getByRole('button', { name: 'Forward' }).getAttribute('title')).toBe('Forward (Alt+→)');
    expect(screen.getByRole('button', { name: 'Search and commands' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Quick action' })).not.toBeNull();

    act(() => setLocale('ru'));
    expect(document.querySelector('.d-titlebar-context')?.textContent).toBe('Главная');
    expect(screen.getByRole('button', { name: 'Назад' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Поиск и команды' })).not.toBeNull();
  });

  it('7. EN-локаль без activeLabelEn показывает исходную подпись', () => {
    setLocale('en');
    renderTitleBar({ activeLabel: 'Биометрия', activeLabelEn: undefined });
    expect(document.querySelector('.d-titlebar-context')?.textContent).toBe('Биометрия');
  });

  it('8. крошки: подраздел добавляет разделитель › и .d-titlebar-crumb-sub, не меняя .d-titlebar-context', () => {
    const { container } = renderTitleBar({ subLabel: 'Дневник', subLabelEn: 'Diary' });
    expect(container.querySelector('.d-titlebar-context')?.textContent).toBe('Главная');
    expect(container.querySelector('.d-titlebar-crumb-sep')?.textContent).toBe('›');
    expect(container.querySelector('.d-titlebar-crumb-sub')?.textContent).toBe('Дневник');
    expect(container.querySelectorAll('.d-titlebar-left .d-titlebar-btn').length).toBe(2);
  });

  it('8b. кликабельная крошка раздела: кнопка .d-titlebar-crumb-btn вместо span, не меняя счёт .d-titlebar-btn', () => {
    const onCrumbSection = vi.fn();
    const { container } = renderTitleBar({ subLabel: 'Дневник', onCrumbSection });
    const crumb = container.querySelector('.d-titlebar-context') as HTMLElement;
    expect(crumb.tagName).toBe('BUTTON');
    expect(crumb.classList.contains('d-titlebar-crumb-btn')).toBe(true);
    expect(crumb.getAttribute('type')).toBe('button');
    expect(crumb.textContent).toBe('Главная');
    expect(container.querySelectorAll('.d-titlebar-left .d-titlebar-btn').length).toBe(2);
    fireEvent.click(crumb);
    expect(onCrumbSection).toHaveBeenCalledTimes(1);

    // Без onCrumbSection — прежний span без кнопки.
    const plain = renderTitleBar();
    const span = plain.container.querySelector('.d-titlebar-context') as HTMLElement;
    expect(span.tagName).toBe('SPAN');
    expect(plain.container.querySelector('.d-titlebar-crumb-btn')).toBeNull();
  });

  it('9. крошки: EN-локаль переводит подраздел; без подраздела крошек нет', () => {
    setLocale('en');
    const { container, rerender } = render(
      <DesktopTitleBar
        activeLabel="Главная"
        activeLabelEn="Home"
        subLabel="Дневник"
        subLabelEn="Diary"
        onOpenPalette={vi.fn()}
        onBack={vi.fn()}
        onForward={vi.fn()}
        canBack={false}
        canForward={false}
        onQuickAdd={vi.fn()}
      />,
    );
    expect(container.querySelector('.d-titlebar-crumb-sub')?.textContent).toBe('Diary');
    rerender(
      <DesktopTitleBar
        activeLabel="Главная"
        activeLabelEn="Home"
        onOpenPalette={vi.fn()}
        onBack={vi.fn()}
        onForward={vi.fn()}
        canBack={false}
        canForward={false}
        onQuickAdd={vi.fn()}
      />,
    );
    expect(container.querySelector('.d-titlebar-crumb-sub')).toBeNull();
    expect(container.querySelector('.d-titlebar-crumb-sep')).toBeNull();
  });
});
