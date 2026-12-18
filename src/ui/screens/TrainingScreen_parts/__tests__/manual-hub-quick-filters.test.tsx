/**
 * manual-hub-quick-filters.test.tsx — поиск/фильтр 23 быстрых шаблонов в обеих ветках
 * ручного хаба (пустой хаб и список с сохранёнными программами):
 *  - чистые хелперы: isQuickTemplateRecommended, filterQuickTemplates, QUICK_TEMPLATE_DIRS;
 *  - пустой хаб: по умолчанию 4 плитки + «Ещё 19», поиск/чипы/«★ Рекомендованные»,
 *    счётчик найденного, «Ничего не найдено» + «Сбросить фильтр» → дефолт;
 *  - списочная ветка: свёрнутый блок показывает совпадения при активном фильтре,
 *    «Показать» раскрывает все 23 в исходном порядке, сброс возвращает свёрнутый вид;
 *  - уникальность плейсхолдера поиска шаблона и тач-цели 44px.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import {
  QUICK_TEMPLATES,
  QUICK_TEMPLATE_DIRS,
  filterQuickTemplates,
  isQuickTemplateRecommended,
  type QuickTemplate,
} from '../ProgramQuickTemplates';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, saveUserProgram } from '../../../../engines/user-program/program-store';

const RECOMMENDED_PROF = { daysPerWeek: 4, level: 'intermediate' };
const RECOMMENDED_IDS = QUICK_TEMPLATES.filter(
  (t) => t.days === RECOMMENDED_PROF.daysPerWeek && t.level === RECOMMENDED_PROF.level,
).map((t) => t.id);
const DEFAULT_FIRST_IDS = QUICK_TEMPLATES.slice(0, 4).map((t) => t.id);
const ALL_IDS = QUICK_TEMPLATES.map((t) => t.id);

function tpl(id: string): QuickTemplate {
  const found = QUICK_TEMPLATES.find((t) => t.id === id);
  if (!found) throw new Error('нет шаблона ' + id);
  return found;
}

function quick(container: HTMLElement): HTMLElement {
  const el = container.querySelector('.manual-quick') as HTMLElement | null;
  expect(el, 'нет .manual-quick').toBeTruthy();
  return el!;
}

function tileIds(scope: HTMLElement): string[] {
  return Array.from(scope.querySelectorAll('[data-quick-tpl]')).map((el) => el.getAttribute('data-quick-tpl') || '');
}

function seedProgram(title = 'Сохранённая программа'): void {
  const p = cloneFromLibrary(getAllPrograms()[0]);
  p.meta.title = title;
  saveUserProgram(p, 'seed');
}

beforeEach(() => {
  localStorage.clear();
  // Явный профиль для рекомендаций: 4 дня/нед, средний уровень (mass4 — ★).
  localStorage.setItem('he_training_profile', JSON.stringify(RECOMMENDED_PROF));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('хелперы быстрых шаблонов', () => {
  it('QUICK_TEMPLATE_DIRS: «Все» + 4 направления с RU-подписями и реальными dir', () => {
    expect(QUICK_TEMPLATE_DIRS.map((d) => d.id)).toEqual(['all', 'bb', 'pl', 'hybrid', 'arm']);
    expect(QUICK_TEMPLATE_DIRS.map((d) => d.label)).toEqual(['Все', 'ББ', 'ПЛ', 'Гибрид', 'ARM']);
    for (const t of QUICK_TEMPLATES) {
      expect(QUICK_TEMPLATE_DIRS.some((d) => d.id === t.dir)).toBe(true);
    }
  });

  it('isQuickTemplateRecommended: прежняя формула days + level (mass4 при 4 днях / среднем)', () => {
    expect(isQuickTemplateRecommended(tpl('mass4'), RECOMMENDED_PROF)).toBe(true);
    expect(isQuickTemplateRecommended(tpl('mass3'), RECOMMENDED_PROF)).toBe(false);
    expect(isQuickTemplateRecommended(tpl('mass4'), { daysPerWeek: 4, level: 'advanced' })).toBe(false);
    expect(isQuickTemplateRecommended(tpl('mass4'), { daysPerWeek: 3, level: 'intermediate' })).toBe(false);
  });

  it('filterQuickTemplates: без опций/с пустым запросом возвращает список в исходном порядке', () => {
    expect(filterQuickTemplates(QUICK_TEMPLATES)).toEqual(QUICK_TEMPLATES);
    expect(filterQuickTemplates(QUICK_TEMPLATES, { dir: 'all', query: '   ' })).toEqual(QUICK_TEMPLATES);
  });

  it('filterQuickTemplates: dir=pl — только ПЛ-шаблоны в порядке QUICK_TEMPLATES', () => {
    const pl = filterQuickTemplates(QUICK_TEMPLATES, { dir: 'pl' });
    expect(pl.map((t) => t.id)).toEqual(QUICK_TEMPLATES.filter((t) => t.dir === 'pl').map((t) => t.id));
    expect(pl.map((t) => t.id)).toEqual(['strength4', 'pl3', 'pl5']);
    expect(pl.every((t) => t.dir === 'pl')).toBe(true);
  });

  it('filterQuickTemplates: поиск case-insensitive по title/desc/note с trim', () => {
    expect(filterQuickTemplates(QUICK_TEMPLATES, { query: '  ARM  ' }).map((t) => t.id)).toEqual(['arm3']);
    expect(filterQuickTemplates(QUICK_TEMPLATES, { query: 'arm' }).map((t) => t.id)).toEqual(['arm3']);
    expect(filterQuickTemplates(QUICK_TEMPLATES, { dir: 'bb', query: 'ягодицы' }).map((t) => t.id)).toEqual([
      'glutes4',
      'glutes3',
    ]);
    expect(filterQuickTemplates(QUICK_TEMPLATES, { query: 'zzzz' })).toEqual([]);
  });

  it('filterQuickTemplates: onlyRecommended фильтрует через isQuickTemplateRecommended', () => {
    const rec = filterQuickTemplates(QUICK_TEMPLATES, { onlyRecommended: true, prof: RECOMMENDED_PROF });
    expect(rec.map((t) => t.id)).toEqual(RECOMMENDED_IDS);
    expect(rec.some((t) => t.id === 'mass4')).toBe(true);
    expect(rec.some((t) => t.id === 'mass3')).toBe(false);
    expect(rec.every((t) => isQuickTemplateRecommended(t, RECOMMENDED_PROF))).toBe(true);
  });

  it('filterQuickTemplates: комбинация dir + query + onlyRecommended', () => {
    const res = filterQuickTemplates(QUICK_TEMPLATES, {
      dir: 'bb',
      query: 'масса',
      onlyRecommended: true,
      prof: RECOMMENDED_PROF,
    });
    expect(res.map((t) => t.id)).toEqual(['mass4', 'strength_mass4']);
  });
});

describe('пустой хаб: поиск/фильтр быстрых шаблонов', () => {
  it('по умолчанию 4 плитки + «Ещё 19»; фильтры на месте, плейсхолдер уникален', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    expect(container.querySelectorAll('.manual-quick')).toHaveLength(1);
    const box = quick(container);
    expect(tileIds(box)).toEqual(DEFAULT_FIRST_IDS);
    const moreBtn = within(box).getByRole('button', { name: /Ещё 19/ });
    expect(moreBtn).toBeInTheDocument();
    expect(moreBtn.style.minHeight).toBe('44px');

    // Плейсхолдер поиска шаблонов уникален и не конфликтует с «Поиск по названию».
    expect(screen.getAllByPlaceholderText(/Поиск шаблона/)).toHaveLength(1);
    const search = screen.getByLabelText('Поиск шаблона') as HTMLInputElement;
    expect(search).toHaveAttribute('placeholder', '🔍 Поиск шаблона…');
    expect(screen.queryByPlaceholderText(/Поиск по названию/)).toBeNull();

    // Чипы направлений + тумблер рекомендаций.
    expect(within(box).getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');
    for (const label of ['ББ', 'ПЛ', 'Гибрид', 'ARM']) {
      expect(within(box).getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'false');
    }
    expect(within(box).getByRole('button', { name: '★ Рекомендованные' })).toHaveAttribute('aria-pressed', 'false');
    expect(box.querySelector('[data-quick-count]')).toBeNull();

    // Плитки несут data-quick-tpl-dir (не ломая data-quick-tpl).
    for (const tile of Array.from(box.querySelectorAll('[data-quick-tpl]'))) {
      const id = tile.getAttribute('data-quick-tpl')!;
      expect(tile.getAttribute('data-quick-tpl-dir')).toBe(tpl(id).dir);
    }
  });

  it('новые кнопки/чипы и поиск — тач-цели ≥44px', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    const input = screen.getByLabelText('Поиск шаблона') as HTMLElement;
    expect(parseInt(input.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    const dirButtons = Array.from(box.querySelectorAll('[data-quick-dir]')) as HTMLElement[];
    expect(dirButtons).toHaveLength(QUICK_TEMPLATE_DIRS.length);
    const recommended = box.querySelector('[data-quick-recommended]') as HTMLElement;
    expect(recommended).toBeTruthy();
    for (const btn of [...dirButtons, recommended]) {
      expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
  });

  it('поиск «arm»/«ARM» сужает сетку до arm3, показывает счётчик и скрывает «Ещё 19»', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    const search = screen.getByLabelText('Поиск шаблона') as HTMLInputElement;

    fireEvent.change(search, { target: { value: 'arm' } });
    expect(tileIds(box)).toEqual(['arm3']);
    expect(within(box).getByText('Найдено: 1 из 23')).toBeInTheDocument();
    expect(within(box).queryByRole('button', { name: /Ещё 19/ })).toBeNull();

    fireEvent.change(search, { target: { value: 'ARM' } });
    expect(tileIds(box)).toEqual(['arm3']);

    fireEvent.change(search, { target: { value: '' } });
    expect(tileIds(box)).toEqual(DEFAULT_FIRST_IDS);
    expect(within(box).queryByText(/Найдено:/)).toBeNull();
  });

  it('чип «ПЛ» показывает только dir=pl; клик «Все» возвращает дефолт', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    const plChip = within(box).getByRole('button', { name: 'ПЛ' });
    fireEvent.click(plChip);
    expect(plChip).toHaveAttribute('aria-pressed', 'true');
    expect(within(box).getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'false');
    expect(tileIds(box)).toEqual(['strength4', 'pl3', 'pl5']);
    expect(within(box).getByText('Найдено: 3 из 23')).toBeInTheDocument();

    fireEvent.click(within(box).getByRole('button', { name: 'Все' }));
    expect(tileIds(box)).toEqual(DEFAULT_FIRST_IDS);
    expect(box.querySelector('[data-quick-count]')).toBeNull();
  });

  it('«★ Рекомендованные» оставляет только рекомендованные под профиль', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    const recBtn = within(box).getByRole('button', { name: '★ Рекомендованные' });
    fireEvent.click(recBtn);
    expect(recBtn).toHaveAttribute('aria-pressed', 'true');
    expect(tileIds(box)).toEqual(RECOMMENDED_IDS);
    expect(tileIds(box)).toContain('mass4');
    expect(tileIds(box)).not.toContain('mass3');
    expect(within(box).getByText(`Найдено: ${RECOMMENDED_IDS.length} из 23`)).toBeInTheDocument();
  });

  it('пустой результат: «Ничего не найдено» + «Сбросить фильтр» (44px) возвращает 4 плитки', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    const search = screen.getByLabelText('Поиск шаблона') as HTMLInputElement;
    fireEvent.click(within(box).getByRole('button', { name: 'ПЛ' }));
    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(tileIds(box)).toEqual([]);
    expect(within(box).getByText('Ничего не найдено')).toBeInTheDocument();

    const reset = within(box).getByRole('button', { name: 'Сбросить фильтр' }) as HTMLElement;
    expect(parseInt(reset.style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    fireEvent.click(reset);
    expect(tileIds(box)).toEqual(DEFAULT_FIRST_IDS);
    expect(search.value).toBe('');
    expect(within(box).getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');
    expect(box.querySelector('[data-quick-count]')).toBeNull();
  });
});

describe('списочная ветка: фильтр и сворачивание', () => {
  it('свёрнут по умолчанию: плитки скрыты, но активный поиск показывает совпадения; сброс возвращает свёрнутый вид', () => {
    seedProgram();
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    expect(tileIds(box)).toEqual([]);
    expect(within(box).getByRole('button', { name: 'Показать' })).toHaveAttribute('aria-expanded', 'false');

    const search = screen.getByLabelText('Поиск шаблона') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'arm' } });
    expect(tileIds(box)).toEqual(['arm3']);
    expect(within(box).getByText('Найдено: 1 из 23')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Скрыть' })).toHaveAttribute('aria-expanded', 'true');

    // Пустой результат при свёрнутом блоке тоже виден (без «Показать»).
    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(tileIds(box)).toEqual([]);
    expect(within(box).getByText('Ничего не найдено')).toBeInTheDocument();

    fireEvent.click(within(box).getByRole('button', { name: 'Сбросить фильтр' }));
    expect(tileIds(box)).toEqual([]);
    expect(within(box).getByRole('button', { name: 'Показать' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(box).queryByText('Ничего не найдено')).toBeNull();
    expect(search.value).toBe('');
  });

  it('после «Показать» — все 23 шаблона в исходном порядке; фильтр/сброс/«Скрыть» работают', () => {
    seedProgram();
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    expect(tileIds(box)).toEqual([]);

    const showBtn = within(box).getByRole('button', { name: 'Показать' });
    expect(showBtn.style.minHeight).toBe('44px');
    fireEvent.click(showBtn);
    expect(tileIds(box)).toEqual(ALL_IDS);
    const hideBtn = within(box).getByRole('button', { name: 'Скрыть' });
    expect(hideBtn).toHaveAttribute('aria-expanded', 'true');
    expect(hideBtn.style.minHeight).toBe('44px');

    // Плейсхолдеры поиска программ и шаблонов не конфликтуют.
    expect(screen.getAllByPlaceholderText(/Поиск шаблона/)).toHaveLength(1);
    expect(screen.getAllByPlaceholderText(/Поиск по названию/)).toHaveLength(1);

    fireEvent.click(within(box).getByRole('button', { name: 'ПЛ' }));
    expect(tileIds(box)).toEqual(['strength4', 'pl3', 'pl5']);

    fireEvent.change(screen.getByLabelText('Поиск шаблона'), { target: { value: 'zzzz' } });
    expect(within(box).getByText('Ничего не найдено')).toBeInTheDocument();
    fireEvent.click(within(box).getByRole('button', { name: 'Сбросить фильтр' }));
    expect(tileIds(box)).toEqual(ALL_IDS);

    fireEvent.click(within(box).getByRole('button', { name: 'Скрыть' }));
    expect(tileIds(box)).toEqual([]);
    expect(within(box).getByRole('button', { name: 'Показать' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('раскрытый по localStorage (collapsed=0) список: фильтр работает сразу', () => {
    seedProgram();
    localStorage.setItem('he_manual_quick_collapsed', '0');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const box = quick(container);
    expect(tileIds(box)).toEqual(ALL_IDS);

    fireEvent.click(within(box).getByRole('button', { name: '★ Рекомендованные' }));
    expect(tileIds(box)).toEqual(RECOMMENDED_IDS);
    expect(within(box).getByText(`Найдено: ${RECOMMENDED_IDS.length} из 23`)).toBeInTheDocument();
  });
});
