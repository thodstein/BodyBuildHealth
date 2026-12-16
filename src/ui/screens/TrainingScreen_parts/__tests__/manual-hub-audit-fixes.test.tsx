/**
 * manual-hub-audit-fixes.test.tsx — регрессы ручного планировщика по аудиту:
 *  - мастер из пустого состояния (порядок хуков) + сетка направлений 2×2;
 *  - числовые черновики недель в мастере;
 *  - статус восстановления бэкапа переживает переход пусто → список;
 *  - одиночный JSON-импорт в списке и счётчик дубликатов;
 *  - чистка compareIds после удаления;
 *  - контекстное меню: клавиатура/фокус/back/клик по другой строке/длинный тап;
 *  - CSS-сторож мобильной строки программы;
 *  - реальное авто-заполнение нового ПЛ ровно один раз.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { ManualProgramWizard, type WizardStep } from '../ManualProgramWizard';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { MANUAL_BACKUP_KIND, MANUAL_BACKUP_VERSION, USER_PROGRAMS_KEY } from '../manual-backup';
import { runBackInterceptors } from '../../../../core/native-bridge';

const autoFillDispatchMock = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return { ...actual, autoFillDraftDispatchAsync: autoFillDispatchMock };
});

function seedProgram(title: string, index = 0, mutate?: (p: UserProgram) => void): UserProgram {
  const p = cloneFromLibrary(getAllPrograms()[index]);
  p.meta.title = title;
  mutate?.(p);
  const saved = saveUserProgram(p, 'seed');
  return saved.find((x) => x.meta.id === p.meta.id) ?? p;
}

function wizardProps(overrides: Record<string, unknown> = {}) {
  return {
    open: true,
    embedded: true,
    step: 1 as WizardStep,
    direction: 'bb' as const,
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    pro: true,
    onClose: vi.fn(),
    onStep: vi.fn(),
    onDirection: vi.fn(),
    onGoal: vi.fn(),
    onLevel: vi.fn(),
    onDays: vi.fn(),
    onWeeks: vi.fn(),
    onCreate: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  autoFillDispatchMock.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('мастер: хуки и мобильная раскладка', () => {
  it('ManualProgramWizard: open=false → open=true на одном инстансе не падает', () => {
    const { rerender } = render(<ManualProgramWizard {...wizardProps()} open={false} />);
    expect(() => rerender(<ManualProgramWizard {...wizardProps()} open />)).not.toThrow();
    expect(screen.getByText(/Визард — шаг 1 из 3/)).toBeInTheDocument();
  });

  it('пустой хаб: кнопка «Визард» открывает мастер; направления 2×2; недели «12» набираются', async () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const wizardBtn = container.querySelector('[data-manual-action="wizard"]') as HTMLElement | null;
    expect(wizardBtn, 'нет кнопки Визард в пустом хабе').toBeTruthy();
    fireEvent.click(wizardBtn!);

    expect(await screen.findByText(/Визард — шаг 1 из 3/)).toBeInTheDocument();
    expect(screen.getByText('Шаг 1 из 3: что вы тренируете?')).toBeInTheDocument();

    const dir = container.querySelector('.manual-wiz-dir') as HTMLElement;
    const grid = dir.querySelector('button')!.parentElement as HTMLElement;
    expect(grid.style.display).toBe('grid');
    expect(grid.style.gridTemplateColumns).toContain('repeat(2');

    fireEvent.click(screen.getByText('Далее →'));
    const weeks = (await screen.findByLabelText('Недель в программе')) as HTMLInputElement;
    fireEvent.change(weeks, { target: { value: '1' } });
    fireEvent.change(weeks, { target: { value: '12' } });
    expect(weeks.value).toBe('12');
    expect(container.querySelector('.manual-wiz-summary')!.textContent).toContain('× 12 нед');
    fireEvent.blur(weeks);
    expect(weeks.value).toBe('12');
  });

  it('ManualProgramWizard с контролируемым состоянием: blur клампит пустое/невалидное значение', () => {
    const onWeeks = vi.fn();
    const Host = () => {
      const [weeks, setWeeks] = useState(8);
      return (
        <>
          <span data-testid="weeks-live">{weeks}</span>
          <ManualProgramWizard
            {...wizardProps({
              step: 2,
              weeks,
              onWeeks: (v: number) => {
                onWeeks(v);
                setWeeks(v);
              },
            })}
          />
        </>
      );
    };
    const { container } = render(<Host />);
    const input = screen.getByLabelText('Недель в программе') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('8');
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.blur(input);
    expect(input.value).toBe('24');
    expect(screen.getByTestId('weeks-live').textContent).toBe('24');
    expect(onWeeks).toHaveBeenCalledWith(24);
  });
});

describe('бэкап: статус восстановления переживает переход пусто → список', () => {
  it('после восстановления из пустого состояния отчёт виден в списочной ветке', async () => {
    const program = cloneFromLibrary(getAllPrograms()[0]);
    program.meta.title = 'Из бэкапа';
    const backup = JSON.stringify({
      app: 'bodybuildhealth',
      kind: MANUAL_BACKUP_KIND,
      version: MANUAL_BACKUP_VERSION,
      createdAt: '2026-12-01T10:00:00.000Z',
      keys: { [USER_PROGRAMS_KEY]: JSON.stringify([program]) },
      droppedPrograms: 0,
    });
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    const file = { name: 'backup.json', size: backup.length, type: 'application/json', text: async () => backup };
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);

    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);
    await waitFor(() => expect(screen.getByText(/Восстановить бэкап\?/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Восстановить' }));

    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());
    const status = container.querySelector('[data-manual-backup-status="ok"]') as HTMLElement | null;
    expect(status, 'отчёт восстановления исчез вместе с пустой веткой').toBeTruthy();
    expect(status!.textContent).toContain('Восстановлено');
    expect(status!.textContent).toContain('1 программа');
  });
});

describe('JSON-импорт в списочной ветке', () => {
  it('принимает одиночный объект, сообщает дубликаты; кнопка «Визард» есть в списке', async () => {
    seedProgram('Сид', 0);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    expect(container.querySelector('[data-manual-action="wizard"]')).toBeTruthy();

    const input = container.querySelector(
      'input[aria-label="Импортировать все программы из JSON"]',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();

    const imported = cloneFromLibrary(getAllPrograms()[1]);
    imported.meta.title = 'Одиночный импорт';
    fireEvent.change(input, {
      target: { files: [new File([JSON.stringify(imported)], 'one.json', { type: 'application/json' })] },
    });
    await waitFor(() => expect(loadUserPrograms().some((p) => p.meta.title === 'Одиночный импорт')).toBe(true));
    await waitFor(() => expect(container.querySelector('[data-manual-toast]')!.textContent).toContain('Импортировано'));

    fireEvent.change(input, {
      target: { files: [new File([JSON.stringify(imported)], 'one.json', { type: 'application/json' })] },
    });
    await waitFor(() =>
      expect(container.querySelector('[data-manual-toast]')!.textContent).toContain('пропущено дубликатов: 1'),
    );
  });
});

describe('сравнение программ: compareIds чистится после удаления', () => {
  it('удаление P2 не оставляет мёртвый id: следующая пара сравнивается корректно', async () => {
    seedProgram('P1', 0);
    seedProgram('P2', 1);
    seedProgram('P3', 2);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const rowByTitle = (title: string) =>
      Array.from(container.querySelectorAll('.manual-prog-row')).find(
        (r) => r.querySelector('[data-manual-prog-title]')?.textContent === title,
      ) as HTMLElement | undefined;
    const compareBtn = (title: string) =>
      rowByTitle(title)!.querySelector(
        'button[aria-label="Сравнить программы"], button[aria-label="Убрать программу из сравнения"]',
      ) as HTMLElement;

    fireEvent.click(compareBtn('P2'));
    fireEvent.click(compareBtn('P3'));
    expect(container.querySelector('.manual-compare')).toBeTruthy();

    fireEvent.click(rowByTitle('P2')!.querySelector('button[aria-label="Удалить программу"]') as HTMLElement);
    expect(await screen.findByText(/Удалить программу безвозвратно/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(rowByTitle('P2')).toBeUndefined());
    await waitFor(() => expect(container.querySelector('.manual-compare')).toBeNull());

    fireEvent.click(compareBtn('P1'));
    const panel = container.querySelector('.manual-compare') as HTMLElement | null;
    expect(panel, 'сравнение P3+P1 не открылось после чистки compareIds').toBeTruthy();
    expect(panel!.textContent).toContain('P3');
    expect(panel!.textContent).toContain('P1');
  });
});

describe('контекстное меню строки программы', () => {
  it('фокус на первый пункт, Arrow/Home/End, Escape возвращает фокус на триггер', () => {
    seedProgram('Меню-программа', 0);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const row = container.querySelector('.manual-prog-row') as HTMLElement;
    const trigger = row.querySelector('[data-manual-prog-menu]') as HTMLButtonElement;
    fireEvent.click(trigger);
    const menu = row.querySelector('[role="menu"]') as HTMLElement;
    expect(menu).toBeTruthy();
    const items = within(menu).getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[items.length - 1]);

    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(row.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('Android back и клик по другой строке закрывают меню; pointerdown в панели — нет', () => {
    seedProgram('Первая', 0);
    seedProgram('Вторая', 1);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const rows = Array.from(container.querySelectorAll('.manual-prog-row')) as HTMLElement[];
    const row1 = rows.find((r) => r.querySelector('[data-manual-prog-title]')?.textContent === 'Первая')!;
    const row2 = rows.find((r) => r.querySelector('[data-manual-prog-title]')?.textContent === 'Вторая')!;
    const trigger1 = row1.querySelector('[data-manual-prog-menu]') as HTMLElement;

    fireEvent.click(trigger1);
    const menu = row1.querySelector('[role="menu"]') as HTMLElement;
    expect(menu).toBeTruthy();
    fireEvent.pointerDown(menu);
    expect(row1.querySelector('[role="menu"]')).toBeTruthy();
    fireEvent.pointerDown(row2.querySelector('[data-manual-prog-title]') as HTMLElement);
    expect(row1.querySelector('[role="menu"]')).toBeNull();

    fireEvent.click(trigger1);
    expect(row1.querySelector('[role="menu"]')).toBeTruthy();
    act(() => {
      runBackInterceptors();
    });
    expect(row1.querySelector('[role="menu"]')).toBeNull();
  });

  it('длинный тап: смещение 2px не отменяет, >8px — отменяет', () => {
    vi.useFakeTimers();
    try {
      seedProgram('Долгий тап', 0);
      const { container } = render(<ProgramManagerPanelWithProvider />);
      const row = container.querySelector('.manual-prog-row') as HTMLElement;
      const pointer = (type: string, x: number, y: number) => {
        fireEvent(row, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      };

      pointer('pointerdown', 10, 10);
      pointer('pointermove', 12, 10);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(row.querySelector('[role="menu"]')).toBeTruthy();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(row.querySelector('[role="menu"]')).toBeNull();

      pointer('pointerdown', 10, 10);
      pointer('pointermove', 30, 10);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(row.querySelector('[role="menu"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('структурный сторож CSS: мобильная сетка строки программы', () => {
  it('styles.css: одна колонка на узком экране, метрики и действия переносятся', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toContain('grid-template-columns: minmax(0, 1fr) !important');
    expect(css).toMatch(/grid-template-areas:\s*'head'\s*'metrics'\s*'actions'\s*!important/);
    expect(css).toMatch(
      /\.manual-constructor \.manual-prog-row \.manual-prog-metrics\s*\{[^}]*flex-wrap:\s*wrap\s*!important/,
    );
    expect(css).toMatch(
      /\.manual-constructor \.manual-prog-row \.manual-prog-actions\s*\{[^}]*flex-wrap:\s*wrap\s*!important/,
    );
  });
});

describe('первичное создание ПЛ: авто-заполнение один раз', () => {
  it('после авто-заполнения переход в «Итог» и назад не запускает повторную сборку', async () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-manual-action="new-pl"]') as HTMLElement);
    await waitFor(() => expect(screen.getByText('Далее: Параметры →')).toBeTruthy(), { timeout: 20000 });
    await waitFor(() => expect(autoFillDispatchMock).toHaveBeenCalledTimes(1), { timeout: 5000 });

    const finalBtn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
      (b.textContent || '').includes('3 Итог'),
    ) as HTMLElement | undefined;
    expect(finalBtn).toBeTruthy();
    fireEvent.click(finalBtn!);
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    fireEvent.click(screen.getByText('← Назад к редактору'));
    await waitFor(() => expect(screen.getByText('Далее: Параметры →')).toBeTruthy(), { timeout: 20000 });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(autoFillDispatchMock).toHaveBeenCalledTimes(1);
  }, 30000);
});
