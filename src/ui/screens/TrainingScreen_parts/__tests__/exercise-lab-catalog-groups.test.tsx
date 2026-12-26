/**
 * exercise-lab-catalog-groups.test.tsx — выбор группы в каталоге «Лаборатории упражнений»:
 *  - счётчики в селекте группы и показ ВСЕХ упражнений выбранной группы (не 40);
 *  - быстрые чипы групп мышц: «Все» + MUSCLE_GROUPS со счётчиками, aria-pressed,
 *    live-apply, синхронизация с PopupSelect «Группа» и сбросом фильтров;
 *  - CSS-контракт library-zone.css: токены, 44px, горизонтальный скролл, reduced-motion;
 *  - поповер фильтров выше модалки выбора упражнения ExerciseLabPicker (z > 10000),
 *    иначе «Группа» из модалки ручного редактора открывалась под модалкой и не работала.
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import ExerciseLabCatalog from '../ExerciseLabCatalog';
import { ExerciseLabPicker } from '../ExerciseLabPicker';
import { EXERCISE_CATALOG_FULL } from '../../../../core/exercise-catalog';

const MUSCLE_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'] as const;
/** Нормализация группы каталога (как broadGroupOf в компоненте). */
const broadGroupOf = (g?: string | null): string => (g === 'triceps' ? 'arms' : g === 'calves' ? 'legs' : (g ?? ''));
const groupCount = (g: string): number => EXERCISE_CATALOG_FULL.filter((e) => broadGroupOf(e.group) === g).length;

describe('ExerciseLabCatalog: группа и счётчики', () => {
  it('выбор «Грудь» показывает все упражнения группы и счётчик в опции', () => {
    const chestCount = EXERCISE_CATALOG_FULL.filter((e) => e.group === 'chest').length;
    const { container } = render(<ExerciseLabCatalog />);
    fireEvent.click(screen.getByRole('button', { name: /Показать фильтры/ }));
    fireEvent.click(container.querySelector('.lib-filters .pl-popupselect') as HTMLElement);
    const opt = screen.getByRole('button', { name: new RegExp(`Грудь \\(${chestCount}\\)`) });
    fireEvent.click(opt);
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(chestCount);
    // Группа показана целиком — кнопка «Показать ещё» не нужна и не вводит в заблуждение.
    expect(screen.queryByText(/Показать ещё/)).toBeNull();
  });

  it('«Руки» включает triceps, «Ноги» — calves; счётчик и бейдж по broad-группе', () => {
    const armsExpected = EXERCISE_CATALOG_FULL.filter((e) => e.group === 'arms' || e.group === 'triceps');
    const legsExpected = EXERCISE_CATALOG_FULL.filter((e) => e.group === 'legs' || e.group === 'calves');
    const tricepsEx = EXERCISE_CATALOG_FULL.find((e) => e.group === 'triceps');
    const calvesEx = EXERCISE_CATALOG_FULL.find((e) => e.group === 'calves');
    const { container } = render(<ExerciseLabCatalog />);
    fireEvent.click(screen.getByRole('button', { name: /Показать фильтры/ }));
    const openGroup = () => fireEvent.click(container.querySelector('.lib-filters .pl-popupselect') as HTMLElement);
    const cardOf = (name: string) =>
      Array.from(container.querySelectorAll('.lib-excard')).find((el) => el.textContent?.includes(name)) as
        HTMLElement | undefined;

    expect(tricepsEx).toBeTruthy();
    expect(calvesEx).toBeTruthy();

    openGroup();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Руки \\(${armsExpected.length}\\)`) }));
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(armsExpected.length);
    const tricepsCard = cardOf(tricepsEx!.name);
    expect(tricepsCard).toBeTruthy();
    expect(within(tricepsCard as HTMLElement).getByText('Руки')).toBeTruthy();

    openGroup();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Ноги \\(${legsExpected.length}\\)`) }));
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(legsExpected.length);
    const calvesCard = cardOf(calvesEx!.name);
    expect(calvesCard).toBeTruthy();
    expect(within(calvesCard as HTMLElement).getByText('Ноги')).toBeTruthy();
  });

  it('быстрые чипы: «Все» + все группы мышц со счётчиками, type=button и aria-pressed', () => {
    const { container } = render(<ExerciseLabCatalog />);
    const row = container.querySelector('.lib-gchips') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.getAttribute('role')).toBe('group');
    const chips = row.querySelectorAll('button.lib-gchip');
    expect(chips).toHaveLength(MUSCLE_GROUPS.length + 1);

    const all = screen.getByTestId('lab-group-chip-all');
    expect(all.getAttribute('type')).toBe('button');
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(all.textContent).toContain('Все');
    expect(all.textContent).toContain(String(EXERCISE_CATALOG_FULL.length));

    for (const g of MUSCLE_GROUPS) {
      const chip = screen.getByTestId(`lab-group-chip-${g}`);
      expect(chip.getAttribute('type')).toBe('button');
      expect(chip.getAttribute('aria-pressed')).toBe('false');
      expect(chip.textContent).toContain(String(groupCount(g)));
      // Тап-зона ≥44px продублирована инлайн-стилем (fallback без CSS).
      expect(Number.parseInt(chip.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }
    expect(Number.parseInt(all.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
  });

  it('клик по чипу группы фильтрует список, меняет счётчик на кнопке фильтров и снимает «Показать ещё»', () => {
    const chestCount = groupCount('chest');
    const backCount = groupCount('back');
    const { container } = render(<ExerciseLabCatalog />);
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(40);

    const chestChip = screen.getByTestId('lab-group-chip-chest');
    fireEvent.click(chestChip);
    expect(chestChip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('lab-group-chip-all').getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(chestCount);
    expect(container.querySelector('.lib-filter-toggle')?.textContent).toContain(`${chestCount} упр.`);
    expect(screen.queryByText(/Показать ещё/)).toBeNull();

    // «Все» возвращает общую ленту; visible сброшен к 40 (а не раздут «Показать ещё»).
    fireEvent.click(screen.getByTestId('lab-group-chip-all'));
    expect(screen.getByTestId('lab-group-chip-all').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(40);

    // «Показать ещё» увеличивает лимит; выбор чипа сбрасывает его через filterReset().
    fireEvent.click(screen.getByRole('button', { name: /Показать ещё/ }));
    expect(container.querySelectorAll('.lib-excard').length).toBeGreaterThan(40);
    fireEvent.click(screen.getByTestId('lab-group-chip-back'));
    expect(screen.getByTestId('lab-group-chip-back').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(backCount);
    fireEvent.click(screen.getByTestId('lab-group-chip-all'));
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(40);
  });

  it('чипы синхронизированы с PopupSelect «Группа» и кнопкой сброса фильтров', () => {
    const backCount = groupCount('back');
    const { container } = render(<ExerciseLabCatalog />);
    fireEvent.click(screen.getByTestId('lab-group-chip-chest'));
    fireEvent.click(screen.getByRole('button', { name: /Показать фильтры/ }));

    const select = container.querySelector('.lib-filters .pl-popupselect') as HTMLElement;
    expect(select.textContent).toContain('Грудь');
    expect(select.textContent).toContain(String(groupCount('chest')));

    // Выбор в PopupSelect обновляет активный чип и список.
    fireEvent.click(select);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Спина \\(${backCount}\\)`) }));
    expect(screen.getByTestId('lab-group-chip-back').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('lab-group-chip-chest').getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(backCount);
    expect(select.textContent).toContain('Спина');

    // Сброс фильтров снимает чип — активен «Все».
    fireEvent.click(screen.getByRole('button', { name: /Сбросить фильтры/ }));
    expect(screen.getByTestId('lab-group-chip-all').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('lab-group-chip-back').getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(40);
  });

  it('попап фильтров внутри модалки пикера выше модалки (z-index > 10000)', async () => {
    const { container } = render(<ExerciseLabPicker value="" muscle="chest" onSelect={vi.fn()} />);
    fireEvent.click(container.querySelector('.train-exlabpicker') as HTMLElement);
    await waitFor(() => expect(document.body.querySelector('.train-exlabcatalog')).toBeTruthy());
    const catalog = document.body.querySelector('.train-exlabcatalog') as HTMLElement;
    fireEvent.click(catalog.querySelector('.lib-filter-toggle') as HTMLElement);
    fireEvent.click(catalog.querySelector('.lib-filters .pl-popupselect') as HTMLElement);
    const overlay = document.body.querySelector('.pl-popupoverlay') as HTMLElement;
    expect(overlay).toBeTruthy();
    expect(Number(overlay.style.zIndex)).toBeGreaterThan(10000);
  });
});

describe('library-zone.css — чипы групп и reduced-motion', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'library-zone.css'), 'utf8');

  it('чипы групп: горизонтальный скролл без wrap, 44px, токены и focus-visible', () => {
    const start = css.indexOf('/* ── Быстрые чипы групп мышц');
    const end = css.indexOf('/* ── Фильтры', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = css.slice(start, end);
    for (const token of [
      '.train-exlabcatalog .lib-gchips',
      '.train-exlabcatalog .lib-gchip',
      'overflow-x: auto',
      'flex-wrap: nowrap',
      'min-height: 44px',
      "aria-pressed='true'",
      ':focus-visible',
      'var(--lz-accent-grad)',
      'var(--lz-surface-2)',
      'scrollbar-width: thin',
    ]) {
      expect(block, token).toContain(token);
    }
    // Никаких сырых hex-цветов в новых правилах — только токены.
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('prefers-reduced-motion отключает transitions/animations у чипов, карточек и фильтров', () => {
    const idx = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(idx).toBeGreaterThan(-1);
    const block = css.slice(idx);
    expect(block).toContain('transition: none !important');
    expect(block).toContain('animation: none !important');
    for (const sel of ['.lib-gchips', '.lib-gchip', '.lib-excard', '.lib-filters']) {
      expect(block, sel).toContain(sel);
    }
  });
});
