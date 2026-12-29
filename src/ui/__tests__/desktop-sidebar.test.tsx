/**
 * desktop-sidebar.test.tsx — глобальная навигация Windows-оболочки:
 * группы разделов, активный пункт, бейджи, шорткаты, футер со статусом,
 * локализация RU/EN.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import {
  DesktopSidebar,
  type DesktopNavGroup,
  type DesktopNavItem,
  type DesktopSidebarProps,
} from '../desktop/DesktopSidebar';

const GROUPS: DesktopNavGroup[] = [
  {
    id: 'main',
    title: 'Основное',
    titleEn: 'Main',
    items: [
      { tab: 'home', target: 'dashboard', label: 'Главная', labelEn: 'Home', icon: 'home', shortcut: 'Ctrl+1' },
      {
        tab: 'training',
        target: 'training',
        label: 'Тренинг',
        labelEn: 'Training',
        icon: 'training',
        badge: 3,
        shortcut: 'Ctrl+2',
      },
      { tab: 'nutrition', target: 'nutrition', label: 'Питание', labelEn: 'Nutrition', icon: 'nutrition', badge: '' },
    ],
  },
  {
    id: 'more',
    title: 'Здоровье',
    titleEn: 'Health',
    items: [
      { tab: 'labs', target: 'labs', label: 'Анализы', labelEn: 'Labs', icon: 'labs', badge: 0 },
      { tab: 'notes', target: 'notes', label: 'Заметки', labelEn: 'Notes', icon: 'notes' },
    ],
  },
];

const FOOTER_ITEMS: DesktopNavItem[] = [
  { tab: 'settings', target: 'profile-settings', label: 'Настройки', labelEn: 'Settings', icon: 'settings' },
];

function renderSidebar(overrides: Partial<DesktopSidebarProps> = {}) {
  const props: DesktopSidebarProps = {
    groups: GROUPS,
    footerItems: FOOTER_ITEMS,
    activeTab: 'home',
    onSelect: vi.fn(),
    statusText: 'v3.0.58 · локально',
    ...overrides,
  };
  const view = render(<DesktopSidebar {...props} />);
  return { ...view, props };
}

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopSidebar', () => {
  it('1. рендерит nav с группами, всеми пунктами и иконками; первый span — .d-nav-label', () => {
    const { container } = renderSidebar();
    const nav = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(nav.id).toBe('desktop-global-nav');
    expect(nav.classList.contains('tabs')).toBe(true);
    expect(nav.classList.contains('d-sidebar')).toBe(true);
    const groupTitles = Array.from(container.querySelectorAll('.d-nav-group-title')).map((el) => el.textContent);
    expect(groupTitles).toEqual(['Основное', 'Здоровье']);
    const buttons = Array.from(container.querySelectorAll('.d-sidebar-scroll .nav-btn'));
    expect(buttons.map((btn) => btn.getAttribute('data-tab'))).toEqual([
      'home',
      'training',
      'nutrition',
      'labs',
      'notes',
    ]);
    expect(buttons.map((btn) => btn.getAttribute('data-target'))).toEqual([
      'dashboard',
      'training',
      'nutrition',
      'labs',
      'notes',
    ]);
    for (const btn of buttons) {
      const firstSpan = btn.querySelector('span');
      expect(firstSpan?.classList.contains('d-nav-label')).toBe(true);
      expect(btn.querySelector('svg')).not.toBeNull();
    }
    expect(container.querySelector('.d-sidebar-scroll .nav-btn[data-tab="home"] .d-nav-label')?.textContent).toBe(
      'Главная',
    );
  });

  it('2. активный пункт получает active и aria-current="page", остальные — нет', () => {
    const { container } = renderSidebar({ activeTab: 'training' });
    const active = container.querySelector('.nav-btn[data-tab="training"]') as HTMLElement;
    const inactive = container.querySelector('.nav-btn[data-tab="home"]') as HTMLElement;
    expect(active.classList.contains('active')).toBe(true);
    expect(active.getAttribute('aria-current')).toBe('page');
    expect(inactive.classList.contains('active')).toBe(false);
    expect(inactive.getAttribute('aria-current')).toBeNull();
  });

  it('3. бейджи: число > 0 и непустая строка видны, 0 и пустая строка скрыты', () => {
    const { container } = renderSidebar();
    const training = container.querySelector('.nav-btn[data-tab="training"]') as HTMLElement;
    expect(training.querySelector('.d-nav-badge')?.textContent).toBe('3');
    expect(training.getAttribute('data-badge')).toBe('3');
    expect(training.getAttribute('data-badge-value')).toBe('3');

    const nutrition = container.querySelector('.nav-btn[data-tab="nutrition"]') as HTMLElement;
    expect(nutrition.querySelector('.d-nav-badge')).toBeNull();
    expect(nutrition.getAttribute('data-badge')).toBe('');

    const labs = container.querySelector('.nav-btn[data-tab="labs"]') as HTMLElement;
    expect(labs.querySelector('.d-nav-badge')).toBeNull();
    expect(labs.getAttribute('data-badge')).toBe('0');
    expect(labs.getAttribute('data-badge-value')).toBe('0');

    const notes = container.querySelector('.nav-btn[data-tab="notes"]') as HTMLElement;
    expect(notes.querySelector('.d-nav-badge')).toBeNull();
    expect(notes.getAttribute('data-badge-value')).toBeNull();
  });

  it('4. title содержит шорткат, kbd показывается только при наличии shortcut', () => {
    const { container } = renderSidebar();
    const training = container.querySelector('.nav-btn[data-tab="training"]') as HTMLElement;
    expect(training.getAttribute('title')).toBe('Тренинг (Ctrl+2)');
    expect(training.querySelector('.d-nav-kbd')?.textContent).toBe('Ctrl+2');
    expect(training.getAttribute('aria-label')).toBe('Тренинг');

    const notes = container.querySelector('.nav-btn[data-tab="notes"]') as HTMLElement;
    expect(notes.getAttribute('title')).toBe('Заметки');
    expect(notes.querySelector('.d-nav-kbd')).toBeNull();
  });

  it('5. клик по пункту передаёт target в onSelect (включая футер)', () => {
    const { container, props } = renderSidebar();
    fireEvent.click(container.querySelector('.nav-btn[data-tab="training"]') as HTMLElement);
    expect(props.onSelect).toHaveBeenLastCalledWith('training');
    fireEvent.click(container.querySelector('.nav-btn[data-tab="notes"]') as HTMLElement);
    expect(props.onSelect).toHaveBeenLastCalledWith('notes');
    fireEvent.click(container.querySelector('.d-sidebar-foot .nav-btn[data-tab="settings"]') as HTMLElement);
    expect(props.onSelect).toHaveBeenLastCalledWith('profile-settings');
    expect(props.onSelect).toHaveBeenCalledTimes(3);
  });

  it('6. футер: вторичные кнопки .d-nav-secondary и строка статуса', () => {
    const { container } = renderSidebar();
    const footer = container.querySelector('.d-sidebar-foot') as HTMLElement;
    const settings = footer.querySelector('.nav-btn[data-tab="settings"]') as HTMLElement;
    expect(settings.classList.contains('d-nav-secondary')).toBe(true);
    expect(settings.getAttribute('aria-label')).toBe('Настройки');
    expect(settings.querySelector('span')?.classList.contains('d-nav-label')).toBe(true);
    const status = footer.querySelector('.d-sidebar-status') as HTMLElement;
    expect(status.textContent).toBe('v3.0.58 · локально');
    expect(status.getAttribute('title')).toBe('v3.0.58 · локально');
  });

  it('7. без statusText и footerItems футер не показывает статус и вторичных кнопок', () => {
    const { container } = renderSidebar({ footerItems: undefined, statusText: undefined });
    expect(container.querySelector('.d-sidebar-status')).toBeNull();
    expect(container.querySelectorAll('.d-nav-secondary').length).toBe(0);
  });

  it('8. EN-локаль: группы и пункты переводятся, переключение с RU вживую', () => {
    const { container } = renderSidebar();
    act(() => setLocale('en'));
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav).not.toBeNull();
    const groupTitles = Array.from(container.querySelectorAll('.d-nav-group-title')).map((el) => el.textContent);
    expect(groupTitles).toEqual(['Main', 'Health']);
    const training = container.querySelector('.nav-btn[data-tab="training"]') as HTMLElement;
    expect(training.getAttribute('aria-label')).toBe('Training');
    expect(training.getAttribute('title')).toBe('Training (Ctrl+2)');
    expect(training.querySelector('.d-nav-label')?.textContent).toBe('Training');
    const settings = container.querySelector('.d-sidebar-foot .nav-btn[data-tab="settings"]') as HTMLElement;
    expect(settings.getAttribute('aria-label')).toBe('Settings');
    expect(container.querySelector('.d-sidebar-status')?.textContent).toBe('v3.0.58 · локально');
  });

  it('9. EN-локаль без titleEn/labelEn использует русские значения', () => {
    setLocale('en');
    const { container } = renderSidebar({
      groups: [
        {
          id: 'x',
          title: 'Прочее',
          items: [{ tab: 'home', target: 'dashboard', label: 'Главная', icon: 'home' }],
        },
      ],
      footerItems: [],
    });
    expect(container.querySelector('.d-nav-group-title')?.textContent).toBe('Прочее');
    expect(container.querySelector('.nav-btn .d-nav-label')?.textContent).toBe('Главная');
  });
});
