/**
 * manual-editor-density.test.tsx — плотность редактора программ и меню строки
 * сохранённой программы на узком экране (APK ~412dp).
 *
 * Доказываем поведением, не строками:
 *  - строка подхода несёт хук data-editor-row и на узком экране становится сеткой
 *    (jsdom не считает @media — display приходит из инлайн-значения, как и на телефоне);
 *  - EDITOR_DENSITY_CSS — тот же текст, который ProgramEditor кладёт в <style> рядом
 *    с MANUAL_STYLE_TAG: медиа 520px, 4 колонки «# | вес | повторы | RIR», min-height 40px,
 *    кнопки 44px и ни одного display:none (управление не скрывается);
 *  - контекстное меню строки программы открывается шевроном, имеет role=menu и 5 пунктов,
 *    закрывается Escape и тапом вне, удаление идёт через app-диалог, а не window.confirm;
 *  - .manual-prog-ico живёт в DOM строки — правило 44×44 из styles-native.css не мёртвое.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { BBEditor } from '../ProgramEditorComponents';
import { EDITOR_DENSITY_CSS } from '../ProgramEditorView';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { createBlank, cloneFromLibrary, saveUserProgram } from '../../../../engines/user-program/program-store';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import type { BBProgramBody, UserBlock } from '../../../../engines/user-program/user-program.types';

/** Ширина CSS-вьюпорта Huawei P70 Pro в WebView (как в manual-hub-density.test.tsx). */
function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 900 });
  window.dispatchEvent(new Event('resize'));
}

/** ББ-тело с одним упражнением и двумя подходами — минимум для строки сета. */
function bodyWithExercise(): BBProgramBody {
  const base = createBlank('bb').bb!;
  const block: UserBlock = {
    id: 'blk-1',
    type: 'compound',
    exerciseName: 'Жим лёжа',
    muscle: 'chest',
    role: 'primary',
    sets: [
      { reps: 8, rir: 2, weight: 60, restSec: 120 },
      { reps: 6, rir: 1, weight: 70, restSec: 150 },
    ],
  };
  return {
    ...base,
    weeks: [
      {
        ...base.weeks[0],
        sessions: [{ ...base.weeks[0].sessions[0], blocks: [block] }],
      },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  setViewport(412);
});

afterEach(() => {
  setViewport(1024);
  localStorage.clear();
});

describe('Редактор: строка подхода на узком экране', () => {
  it('несёт data-editor-row и раскладывается сеткой; все поля управления на месте', () => {
    const { container } = render(
      <BBEditor body={bodyWithExercise()} level="intermediate" onChange={() => undefined} />,
    );

    const row = container.querySelector('.bb-set-row[data-editor-row]') as HTMLElement | null;
    expect(row, 'нет строки подхода с хуком data-editor-row').toBeTruthy();
    expect(window.getComputedStyle(row!).display).toBe('grid');

    // Ничего из управления не скрыто: повторы, RIR, вес, отдых и удаление в строке.
    expect(row!.querySelector('input[aria-label^="Повторения"]')).toBeTruthy();
    expect(row!.querySelector('input[aria-label^="RIR"]')).toBeTruthy();
    expect(row!.querySelector('input[aria-label^="Вес"]')).toBeTruthy();
    expect(row!.querySelector('input[aria-label="Отдых в секундах"]')).toBeTruthy();
    expect(row!.querySelector('button.bb-set-delete')).toBeTruthy();
  });

  it('на широком экране та же строка остаётся flex-рядом', () => {
    const { container } = render(
      <BBEditor body={bodyWithExercise()} level="intermediate" onChange={() => undefined} />,
    );
    const row = container.querySelector('.bb-set-row[data-editor-row]') as HTMLElement;
    expect(window.getComputedStyle(row).display).toBe('grid');

    // Поворот/ресайз на планшет: хук useIsMobile пересчитывает ширину.
    act(() => setViewport(1024));
    expect(window.getComputedStyle(row).display).toBe('flex');
  });
});

describe('EDITOR_DENSITY_CSS: правила только для узкого вьюпорта', () => {
  it('медиа 520px, 4 колонки сета, тач-нормы и никаких скрытых контролов', () => {
    expect(EDITOR_DENSITY_CSS).toMatch(/@media \(max-width: 520px\)/);
    expect(EDITOR_DENSITY_CSS).toMatch(/grid-template-columns:\s*28px 1fr 1fr 1fr/);
    expect(EDITOR_DENSITY_CSS).toMatch(/min-height:\s*40px/);
    // Кнопки действий строки сета остаются тач-нормой.
    expect(EDITOR_DENSITY_CSS).toMatch(/\.bb-set-delete\s*\{[^}]*min-height:\s*44px/);
    for (const hook of [
      '.editor-week-card',
      '.editor-week-meta',
      '.editor-session-heading',
      '.editor-exercise-card',
      '.editor-exercise-heading',
      '.editor-exercise-title',
      '.editor-sets-heading',
      '.editor-kicker',
    ]) {
      expect(EDITOR_DENSITY_CSS, `в плотном блоке нет ${hook}`).toContain(hook);
    }
    // Плотность не достигается скрытием управления.
    expect(EDITOR_DENSITY_CSS).not.toMatch(/display:\s*none/);
  });
});

describe('Строка программы: контекстное меню действий', () => {
  function seedAndRender() {
    saveUserProgram(cloneFromLibrary(getAllPrograms()[0]), 'seed');
    const utils = render(<ProgramManagerPanelWithProvider />);
    const row = utils.container.querySelector('.manual-prog-row') as HTMLElement;
    expect(row, 'нет строки сохранённой программы').toBeTruthy();
    return { ...utils, row };
  }

  it('шеврон открывает role=menu с пятью пунктами, Escape и тап вне закрывают', () => {
    const { row } = seedAndRender();

    const trigger = row.querySelector('[data-manual-prog-menu]') as HTMLElement | null;
    expect(trigger, 'нет шеврона меню в строке').toBeTruthy();
    expect(trigger!.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger!.getAttribute('aria-expanded')).toBe('false');
    expect(row.querySelector('[role="menu"]')).toBeNull();

    fireEvent.click(trigger!);
    expect(trigger!.getAttribute('aria-expanded')).toBe('true');

    const menu = row.querySelector('[role="menu"]') as HTMLElement | null;
    expect(menu, 'меню не открылось').toBeTruthy();
    expect(menu!.getAttribute('role')).toBe('menu');
    for (const label of ['Открыть', 'Клон', 'Сравнить', 'Экспорт', 'Удалить']) {
      expect(within(menu!).getByRole('menuitem', { name: label })).toBeTruthy();
    }
    expect(within(menu!).getAllByRole('menuitem')).toHaveLength(5);

    // Escape закрывает.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(row.querySelector('[role="menu"]')).toBeNull();

    // pointerdown по триггеру не закрывает (клик сам переключает), по той же строке — закрывает.
    fireEvent.click(trigger!);
    expect(row.querySelector('[role="menu"]')).toBeTruthy();
    fireEvent.pointerDown(trigger!);
    expect(row.querySelector('[role="menu"]')).toBeTruthy();
    fireEvent.pointerDown(row.querySelector('[data-manual-prog-title]') as HTMLElement);
    expect(row.querySelector('[role="menu"]')).toBeNull();

    fireEvent.click(trigger!);
    expect(row.querySelector('[role="menu"]')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(row.querySelector('[role="menu"]')).toBeNull();
  });

  it('pointerdown по заголовку той же строки закрывает меню; триггер открывает/переключает', () => {
    const { row } = seedAndRender();
    const trigger = row.querySelector('[data-manual-prog-menu]') as HTMLElement;
    const title = row.querySelector('[data-manual-prog-title]') as HTMLElement;

    fireEvent.click(trigger);
    expect(row.querySelector('[role="menu"]')).toBeTruthy();
    fireEvent.click(trigger);
    expect(row.querySelector('[role="menu"]')).toBeNull();

    fireEvent.click(trigger);
    expect(row.querySelector('[role="menu"]')).toBeTruthy();
    fireEvent.pointerDown(title);
    expect(row.querySelector('[role="menu"]')).toBeNull();
  });

  it('пункт «Удалить» идёт через app-диалог, а не window.confirm', () => {
    const { row } = seedAndRender();
    fireEvent.click(row.querySelector('[data-manual-prog-menu]') as HTMLElement);
    const menu = row.querySelector('[role="menu"]') as HTMLElement;
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Удалить' }));

    // Тот же ConfirmDialog, что и у иконки: программа на месте до подтверждения.
    expect(screen.getByText(/Удалить программу безвозвратно/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByText(/Удалить программу безвозвратно/)).toBeNull();
  });

  it('.manual-prog-ico в строке: правило 44×44 из styles-native.css больше не мёртвое', () => {
    const { row } = seedAndRender();
    const ico = row.querySelector('.manual-prog-ico') as HTMLElement | null;
    expect(ico, 'нет обёртки .manual-prog-ico вокруг иконки направления').toBeTruthy();
    expect(ico!.querySelector('.manual-prog-dir')).toBeTruthy();
    expect(ico!.style.width).toBe('44px');
    expect(ico!.style.height).toBe('44px');
    // Иконки действий и «Открыть» на месте — меню дополняет, а не заменяет их.
    expect(row.querySelector('.manual-prog-actions')!.querySelectorAll('button')).toHaveLength(5);
    expect(screen.getByText('Открыть')).toBeInTheDocument();
  });
});
