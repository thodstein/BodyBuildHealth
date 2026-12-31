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
  try {
    localStorage.removeItem('he_desktop_sidebar_groups_v1');
  } catch {
    /* ignore */
  }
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

  it('10. v2: поиск-пилюля палитры, избранное, недавние и мини-профиль', () => {
    const onOpenPalette = vi.fn();
    const onSelectRoute = vi.fn();
    const onProfile = vi.fn();
    const { container } = renderSidebar({
      onOpenPalette,
      favorites: [{ route: { tab: 'labs', subTab: 'diary' }, label: 'Анализы' }],
      recent: [
        { route: { tab: 'training', subTab: null }, label: 'Тренинг' },
        { route: { tab: 'notes', subTab: null }, label: 'Заметки' },
      ],
      onSelectRoute,
      profile: { name: 'Алексей', caption: 'Профиль', onOpen: onProfile },
      statusText: 'v3.0.58 · локально',
    });
    const pill = container.querySelector('.d-side-palette') as HTMLElement;
    expect(pill.getAttribute('aria-keyshortcuts')).toBe('Control+K');
    expect(pill.querySelector('.d-side-palette-kbd')?.textContent).toBe('Ctrl K');
    fireEvent.click(pill);
    expect(onOpenPalette).toHaveBeenCalledTimes(1);
    // Дополнительные ссылки не попадают в .nav-btn (контракт существующих тестов).
    expect(container.querySelectorAll('.d-sidebar-scroll .nav-btn').length).toBe(5);
    const fav = container.querySelector('[data-side-section="favorites"] .d-side-link') as HTMLElement;
    expect(fav.getAttribute('data-route-tab')).toBe('labs');
    expect(fav.textContent).toContain('Анализы');
    fireEvent.click(fav);
    expect(onSelectRoute).toHaveBeenLastCalledWith({ tab: 'labs', subTab: 'diary' });
    const recent = container.querySelectorAll('[data-side-section="recent"] .d-side-link');
    expect(recent).toHaveLength(2);
    fireEvent.click(recent[1]);
    expect(onSelectRoute).toHaveBeenLastCalledWith({ tab: 'notes', subTab: null });
    const profile = container.querySelector('.d-side-profile') as HTMLElement;
    expect(profile.querySelector('.d-side-avatar')?.textContent).toBe('А');
    expect(profile.querySelector('.d-side-profile-name')?.textContent).toBe('Алексей');
    fireEvent.click(profile);
    expect(onProfile).toHaveBeenCalledTimes(1);
  });

  it('11. v2: без новых пропсов сайдбар не рендерит пилюлю/секции/профиль', () => {
    const { container } = renderSidebar();
    expect(container.querySelector('.d-side-palette')).toBeNull();
    expect(container.querySelector('.d-side-section')).toBeNull();
    expect(container.querySelector('.d-side-profile')).toBeNull();
  });

  it('12. активный пункт прокручивается в зону видимости списка', () => {
    const scrollSpy = vi.fn();
    let scrolledTarget: unknown = null;
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolledTarget = this;
      scrollSpy({ block: 'nearest' });
    };
    try {
      renderSidebar({ activeTab: 'notes' });
      const active = document.querySelector('.nav-btn[data-tab="notes"]') as HTMLElement;
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrolledTarget).toBe(active);
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('13. сворачиваемые группы: кнопка-заголовок, aria-expanded/aria-controls, скрытие пунктов и persist', () => {
    const { container, unmount } = renderSidebar();
    const groups = Array.from(container.querySelectorAll('.d-nav-group[data-group]')) as HTMLElement[];
    expect(groups).toHaveLength(2);
    const toggle = groups[0].querySelector('.d-nav-group-toggle') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe('d-nav-group-main');
    // Заголовок — отдельный span без шеврона: e2e читает ровно текст группы.
    const titleSpan = toggle.querySelector('.d-nav-group-title') as HTMLElement;
    expect(titleSpan.textContent).toBe('Основное');
    expect(toggle.querySelector('.d-nav-group-chev')?.textContent).toBe('');
    const items = container.querySelector('#d-nav-group-main') as HTMLElement;
    expect(items.classList.contains('d-nav-group-items')).toBe(true);
    expect(items.hasAttribute('hidden')).toBe(false);
    expect(items.querySelectorAll('.nav-btn')).toHaveLength(3);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(groups[0].classList.contains('is-collapsed')).toBe(true);
    expect(items.hasAttribute('hidden')).toBe(true);
    expect(JSON.parse(localStorage.getItem('he_desktop_sidebar_groups_v1') || '{}')).toEqual({ main: true });

    // Повторное монтирование читает сохранённое состояние.
    unmount();
    const second = renderSidebar();
    const secondGroup = second.container.querySelector('.d-nav-group[data-group="main"]') as HTMLElement;
    expect(secondGroup.classList.contains('is-collapsed')).toBe(true);
    const secondToggle = secondGroup.querySelector('.d-nav-group-toggle') as HTMLButtonElement;
    expect(secondToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(secondToggle);
    expect(secondGroup.classList.contains('is-collapsed')).toBe(false);
    expect(JSON.parse(localStorage.getItem('he_desktop_sidebar_groups_v1') || '{}')).toEqual({ main: false });
  });

  it('14. битый JSON в he_desktop_sidebar_groups_v1 игнорируется (группы развёрнуты)', () => {
    localStorage.setItem('he_desktop_sidebar_groups_v1', '{broken');
    const { container } = renderSidebar();
    const toggle = container.querySelector('.d-nav-group[data-group="main"] .d-nav-group-toggle') as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.d-nav-group.is-collapsed')).toBeNull();
  });

  it('15. секция «Рабочие пространства»: список, открытие и удаление раскладки', () => {
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    const { container } = renderSidebar({
      workspaces: [
        { id: 'ws-1', name: 'Разбор крови', onOpen, onDelete },
        { id: 'ws-2', name: 'Силовая неделя', onOpen: vi.fn(), onDelete: vi.fn() },
      ],
    });
    const section = container.querySelector('[data-side-section="workspaces"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(section.querySelector('.d-nav-group-title')?.textContent).toBe('Рабочие пространства');
    const items = Array.from(section.querySelectorAll('.d-workspace-item')) as HTMLElement[];
    expect(items).toHaveLength(2);
    expect(items[0].getAttribute('data-workspace-id')).toBe('ws-1');
    const openBtn = items[0].querySelector('.d-side-link') as HTMLElement;
    expect(openBtn.textContent).toContain('Разбор крови');
    fireEvent.click(openBtn);
    expect(onOpen).toHaveBeenCalledTimes(1);
    const deleteBtn = items[0].querySelector('.d-side-link-star') as HTMLElement;
    expect(deleteBtn.getAttribute('aria-label')).toBe('Удалить раскладку');
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('16. секция «Рабочие пространства» скрыта без пресетов и переводится в EN', () => {
    const first = renderSidebar();
    expect(first.container.querySelector('[data-side-section="workspaces"]')).toBeNull();
    first.unmount();
    setLocale('en');
    const { container } = renderSidebar({
      workspaces: [{ id: 'ws-1', name: 'Work', onOpen: vi.fn(), onDelete: vi.fn() }],
    });
    const section = container.querySelector('[data-side-section="workspaces"]') as HTMLElement;
    expect(section.querySelector('.d-nav-group-title')?.textContent).toBe('Workspaces');
    expect(section.querySelector('.d-side-link-star')?.getAttribute('aria-label')).toBe('Delete workspace');
  });
});
