/**
 * desktop-screen-shell.test.tsx — desktop-оболочка внутренних экранов
 * (W5-31…W5-34, W5-40…W5-46): DesktopScreenShell (панель раздела role=toolbar,
 * «К обзору», заголовок RU/EN, eyebrow, слот действий, тело) и 14 тонких
 * обёрток-пресетов (`Desktop*Workspace`, `DesktopHealthHub`).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../desktop/DesktopScreenShell';
import DefaultTrainingWorkspace, { DesktopTrainingWorkspace } from '../desktop/screens/DesktopTrainingWorkspace';
import DefaultNutritionWorkspace, { DesktopNutritionWorkspace } from '../desktop/screens/DesktopNutritionWorkspace';
import DefaultLabsWorkspace, { DesktopLabsWorkspace } from '../desktop/screens/DesktopLabsWorkspace';
import DefaultRisksWorkspace, { DesktopRisksWorkspace } from '../desktop/screens/DesktopRisksWorkspace';
import DefaultPharmaWorkspace, { DesktopPharmaWorkspace } from '../desktop/screens/DesktopPharmaWorkspace';
import DefaultSupportWorkspace, { DesktopSupportWorkspace } from '../desktop/screens/DesktopSupportWorkspace';
import DefaultNotesWorkspace, { DesktopNotesWorkspace } from '../desktop/screens/DesktopNotesWorkspace';
import DefaultCalendarWorkspace, { DesktopCalendarWorkspace } from '../desktop/screens/DesktopCalendarWorkspace';
import DefaultJournalWorkspace, { DesktopJournalWorkspace } from '../desktop/screens/DesktopJournalWorkspace';
import DefaultCoachWorkspace, { DesktopCoachWorkspace } from '../desktop/screens/DesktopCoachWorkspace';
import DefaultArticlesWorkspace, { DesktopArticlesWorkspace } from '../desktop/screens/DesktopArticlesWorkspace';
import DefaultMarketplaceWorkspace, {
  DesktopMarketplaceWorkspace,
} from '../desktop/screens/DesktopMarketplaceWorkspace';
import DefaultProfileWorkspace, { DesktopProfileWorkspace } from '../desktop/screens/DesktopProfileWorkspace';
import DefaultHealthHub, { DesktopHealthHub } from '../desktop/screens/DesktopHealthHub';

interface WrapperCase {
  name: string;
  Component: React.ComponentType<DesktopScreenWrapperProps>;
  DefaultExport: React.ComponentType<DesktopScreenWrapperProps>;
  section: string;
  ru: string;
  en: string;
}

const WRAPPERS: WrapperCase[] = [
  {
    name: 'Training',
    Component: DesktopTrainingWorkspace,
    DefaultExport: DefaultTrainingWorkspace,
    section: 'training',
    ru: 'Тренировки',
    en: 'Training',
  },
  {
    name: 'Nutrition',
    Component: DesktopNutritionWorkspace,
    DefaultExport: DefaultNutritionWorkspace,
    section: 'nutrition',
    ru: 'Питание',
    en: 'Nutrition',
  },
  {
    name: 'Labs',
    Component: DesktopLabsWorkspace,
    DefaultExport: DefaultLabsWorkspace,
    section: 'labs',
    ru: 'Анализы',
    en: 'Labs',
  },
  {
    name: 'Risks',
    Component: DesktopRisksWorkspace,
    DefaultExport: DefaultRisksWorkspace,
    section: 'risks',
    ru: 'Риски',
    en: 'Risks',
  },
  {
    name: 'Pharma',
    Component: DesktopPharmaWorkspace,
    DefaultExport: DefaultPharmaWorkspace,
    section: 'pharma',
    ru: 'Фарма',
    en: 'Pharma',
  },
  {
    name: 'Support',
    Component: DesktopSupportWorkspace,
    DefaultExport: DefaultSupportWorkspace,
    section: 'support',
    ru: 'БАДы',
    en: 'Stack',
  },
  {
    name: 'Notes',
    Component: DesktopNotesWorkspace,
    DefaultExport: DefaultNotesWorkspace,
    section: 'notes',
    ru: 'Заметки',
    en: 'Notes',
  },
  {
    name: 'Calendar',
    Component: DesktopCalendarWorkspace,
    DefaultExport: DefaultCalendarWorkspace,
    section: 'calendar',
    ru: 'Календарь',
    en: 'Calendar',
  },
  {
    name: 'Journal',
    Component: DesktopJournalWorkspace,
    DefaultExport: DefaultJournalWorkspace,
    section: 'journal',
    ru: 'Журнал',
    en: 'Journal',
  },
  {
    name: 'Coach',
    Component: DesktopCoachWorkspace,
    DefaultExport: DefaultCoachWorkspace,
    section: 'coach',
    ru: 'AI-коуч',
    en: 'AI Coach',
  },
  {
    name: 'Articles',
    Component: DesktopArticlesWorkspace,
    DefaultExport: DefaultArticlesWorkspace,
    section: 'articles',
    ru: 'Статьи',
    en: 'Articles',
  },
  {
    name: 'Marketplace',
    Component: DesktopMarketplaceWorkspace,
    DefaultExport: DefaultMarketplaceWorkspace,
    section: 'marketplace',
    ru: 'Магазин',
    en: 'Store',
  },
  {
    name: 'Profile',
    Component: DesktopProfileWorkspace,
    DefaultExport: DefaultProfileWorkspace,
    section: 'profile',
    ru: 'Профиль',
    en: 'Profile',
  },
  {
    name: 'HealthHub',
    Component: DesktopHealthHub,
    DefaultExport: DefaultHealthHub,
    section: 'health',
    ru: 'Здоровье',
    en: 'Health',
  },
];

const CYRILLIC = /[А-Яа-яЁё]/;

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopScreenShell', () => {
  it('1. панель раздела role=toolbar, «К обзору», заголовок, слот действий и тело', () => {
    const onBackHub = vi.fn();
    const onAction = vi.fn();
    const { container } = render(
      <DesktopScreenShell
        section="labs"
        titleRu="Анализы"
        titleEn="Labs"
        onBackHub={onBackHub}
        actions={
          <button type="button" onClick={onAction}>
            Добавить
          </button>
        }
      >
        <p data-testid="legacy">legacy-экран</p>
      </DesktopScreenShell>,
    );

    const shell = container.querySelector('section.d-screen-shell') as HTMLElement | null;
    expect(shell).not.toBeNull();
    expect(shell?.getAttribute('data-desktop-shell')).toBe('labs');
    expect(shell?.getAttribute('data-section')).toBe('labs');

    const bar = screen.getByRole('toolbar', { name: 'Анализы — панель экрана' });
    expect(bar.className).toBe('d-screen-bar');
    expect(bar.parentElement).toBe(shell);

    const back = screen.getByRole('button', { name: /К обзору/ });
    expect(back.className).toBe('d-btn d-btn-ghost d-screen-back');
    expect(back.textContent).toBe('← К обзору');
    fireEvent.click(back);
    expect(onBackHub).toHaveBeenCalledTimes(1);

    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Анализы');
    const actions = container.querySelector('.d-screen-bar-actions');
    expect(actions?.querySelector('button')?.textContent).toBe('Добавить');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    expect(onAction).toHaveBeenCalledTimes(1);

    const body = container.querySelector('.d-screen-shell-body');
    expect(body?.contains(screen.getByTestId('legacy'))).toBe(true);
  });

  it('2. без onBackHub нет кнопки назад, без actions нет слота действий, eyebrow рендерится по локали', () => {
    const { container, rerender } = render(
      <DesktopScreenShell section="risks" titleRu="Риски" titleEn="Risks">
        <p>тело</p>
      </DesktopScreenShell>,
    );
    expect(container.querySelector('.d-screen-back')).toBeNull();
    expect(container.querySelector('.d-screen-bar-actions')).toBeNull();
    expect(container.querySelector('.d-screen-bar-eyebrow')).toBeNull();

    rerender(
      <DesktopScreenShell section="risks" titleRu="Риски" titleEn="Risks" eyebrowRu="Аналитика" eyebrowEn="Analytics">
        <p>тело</p>
      </DesktopScreenShell>,
    );
    expect(container.querySelector('.d-screen-bar-eyebrow')?.textContent).toBe('Аналитика');
    act(() => {
      setLocale('en');
    });
    expect(container.querySelector('.d-screen-bar-eyebrow')?.textContent).toBe('Analytics');
  });

  it('3. EN-локаль: заголовок, «Back to overview», aria-label и eyebrow без кириллицы; переключение реактивно', () => {
    const { container } = render(
      <DesktopScreenShell
        section="labs"
        titleRu="Анализы"
        titleEn="Labs"
        eyebrowRu="Аналитика"
        eyebrowEn="Analytics"
        onBackHub={() => {}}
        actions={<button type="button">Add</button>}
      >
        <p>legacy</p>
      </DesktopScreenShell>,
    );
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Анализы');
    expect(screen.getByRole('button', { name: /К обзору/ })).toBeInTheDocument();

    act(() => {
      setLocale('en');
    });

    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Labs');
    expect(container.querySelector('.d-screen-bar-eyebrow')?.textContent).toBe('Analytics');
    expect(screen.getByRole('button', { name: /Back to overview/ })).toBeInTheDocument();
    const bar = screen.getByRole('toolbar', { name: 'Labs — screen bar' });
    expect(CYRILLIC.test(bar.getAttribute('aria-label') ?? '')).toBe(false);
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Add');
    expect(container.querySelector('.d-screen-shell-body')?.textContent).toBe('legacy');
  });
});

describe('DesktopScreenShell — 14 обёрток экранов', () => {
  // Обёртки, у которых тело по умолчанию — нативная desktop-раскладка
  // (3 панели / list-detail / 2 колонки), а legacy-экран (`children`) доступен
  // через переключатель «Классический вид» (data-desktop-classic-toggle).
  const LAYOUT_WRAPPERS = new Set(['Notes', 'Articles', 'Journal', 'Marketplace', 'Profile']);

  it('4. все 14 обёрток: section, заголовок RU, тело (legacy или desktop-раскладка), default === named', () => {
    expect(WRAPPERS).toHaveLength(14);
    for (const item of WRAPPERS) {
      const Component = item.Component;
      const { container, unmount } = render(
        <Component>
          <p data-testid="legacy">legacy</p>
        </Component>,
      );
      const shell = container.querySelector('[data-desktop-shell]') as HTMLElement | null;
      expect(shell, item.name).not.toBeNull();
      expect(shell?.getAttribute('data-desktop-shell'), item.name).toBe(item.section);
      expect(shell?.getAttribute('data-section'), item.name).toBe(item.section);
      expect(container.querySelector('.d-screen-bar-title')?.textContent, item.name).toBe(item.ru);
      const body = container.querySelector('.d-screen-shell-body');
      if (LAYOUT_WRAPPERS.has(item.name)) {
        // нативная раскладка: legacy не смонтирован, есть переключатель вида
        expect(container.querySelector('[data-testid="legacy"]'), item.name).toBeNull();
        const toggle = container.querySelector('[data-desktop-classic-toggle]');
        expect(toggle, item.name).not.toBeNull();
        fireEvent.click(toggle as Element);
        expect(container.querySelector('[data-testid="legacy"]'), item.name).not.toBeNull();
      } else {
        expect(body?.textContent, item.name).toBe('legacy');
      }
      expect(container.querySelector('.d-screen-back'), item.name).toBeNull();
      expect(container.querySelector('.d-screen-bar-actions'), item.name).toBeNull();
      expect(item.DefaultExport, item.name).toBe(item.Component);
      unmount();
    }
  });

  it('5. обёртка пробрасывает onBackHub и actions, переключает заголовок в EN', () => {
    const onBackHub = vi.fn();
    const { container, rerender } = render(
      <DesktopTrainingWorkspace onBackHub={onBackHub} actions={<button type="button">Экспорт</button>}>
        <p>legacy</p>
      </DesktopTrainingWorkspace>,
    );
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Тренировки');
    fireEvent.click(screen.getByRole('button', { name: /К обзору/ }));
    expect(onBackHub).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Экспорт');

    act(() => {
      setLocale('en');
    });
    rerender(
      <DesktopTrainingWorkspace onBackHub={onBackHub} actions={<button type="button">Export</button>}>
        <p>legacy</p>
      </DesktopTrainingWorkspace>,
    );
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Training');
    expect(screen.getByRole('button', { name: /Back to overview/ })).toBeInTheDocument();
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Export');
  });

  it('6. EN-заголовки всех 14 обёрток: хром без кириллицы', () => {
    setLocale('en');
    for (const item of WRAPPERS) {
      const Component = item.Component;
      const { container, unmount } = render(
        <Component>
          <p>legacy</p>
        </Component>,
      );
      expect(container.querySelector('.d-screen-bar-title')?.textContent, item.name).toBe(item.en);
      const barText = container.querySelector('.d-screen-bar')?.textContent ?? '';
      expect(CYRILLIC.test(barText), `${item.name}: ${barText}`).toBe(false);
      if (!LAYOUT_WRAPPERS.has(item.name)) {
        expect(container.querySelector('.d-screen-shell-body')?.textContent, item.name).toBe('legacy');
      } else {
        expect(container.querySelector('[data-desktop-classic-toggle]'), item.name).not.toBeNull();
      }
      unmount();
    }
  });
});
