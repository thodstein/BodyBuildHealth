/**
 * manual-journey.test.tsx — сквозной journey ручного планировщика через реальный
 * ProgramManagerPanelWithProvider (без подмены редактора):
 *  - BB: пустой хаб → «new-bb» (скелет buildBBSkeleton) → шаг «Недели» →
 *    быстрое добавление упражнения (chest) → «Параметры»/название → «Итог» →
 *    «Сохранить и завершить» → строка в списке + loadUserPrograms → reopen →
 *    упражнение на месте → «Итог» (сохранено). Плюс панель экспорта (PDF/CSV/XLSX).
 *  - PL: «new-pl» (авто-заполнение замокано no-op, чтобы остался свой custom-цикл) →
 *    PLEditor → «Неделя 1» → быстрое добавление → название → «Итог» → сохранить →
 *    reopen.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { loadUserPrograms } from '../../../../engines/user-program/program-store';

const autoFillDispatchMock = vi.hoisted(() =>
  vi.fn(async (_ctx: import('../auto-fill-draft').AutoFillCtx) => undefined),
);
vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return { ...actual, autoFillDraftDispatchAsync: autoFillDispatchMock };
});

function clickStep(container: HTMLElement, label: string) {
  const btn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
    (b.textContent || '').includes(label),
  ) as HTMLElement | undefined;
  expect(btn, `нет кнопки шага ${label}`).toBeTruthy();
  fireEvent.click(btn!);
}

function rowByTitle(container: HTMLElement, title: string): HTMLElement | undefined {
  return Array.from(container.querySelectorAll('.manual-prog-row')).find(
    (r) => r.querySelector('[data-manual-prog-title]')?.textContent === title,
  ) as HTMLElement | undefined;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  autoFillDispatchMock.mockReset();
  autoFillDispatchMock.mockImplementation(async () => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Ручной планировщик: сквозной journey', () => {
  it('BB: new-bb → недели (quick-add) → параметры → итог → сохранить → reopen → итог; экспорт-панель', async () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);

    const newBB = container.querySelector('[data-manual-action="new-bb"]') as HTMLElement | null;
    expect(newBB, 'нет кнопки new-bb в пустом хабе').toBeTruthy();
    fireEvent.click(newBB!);
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy(), {
      timeout: 15000,
    });

    // Профиль → Параметры → Недели.
    fireEvent.click(await screen.findByText('Далее: Параметры →'));
    expect(await screen.findByText('Далее: Недели →')).toBeTruthy();
    fireEvent.click(screen.getByText('Далее: Недели →'));
    await waitFor(() => expect(screen.getByText('Недели и упражнения')).toBeTruthy(), { timeout: 15000 });

    // Быстрое добавление: группа «Грудь» → первое упражнение.
    await waitFor(() => expect(container.querySelector('[data-quick-group="chest"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-quick-group="chest"]') as HTMLElement);
    const quickList = await waitFor(() => {
      const el = container.querySelector('[data-quick-list="chest"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    const quickEx = quickList.querySelector('[data-quick-ex]') as HTMLElement | null;
    expect(quickEx).toBeTruthy();
    const addedName = /Добавить «([^»]+)»/.exec(quickEx!.getAttribute('title') ?? '')?.[1] ?? '';
    expect(addedName).not.toBe('');
    fireEvent.click(quickEx!);
    await waitFor(() => expect(container.querySelector('[data-block-id]')).toBeTruthy());
    expect(container.querySelector('.editor-exercise-title')?.textContent).toBe(addedName);

    // Панель экспорта (progressive disclosure): PDF/CSV/XLSX без скачивания.
    const exportToggle = container.querySelector('[data-editor-export-toggle]') as HTMLButtonElement | null;
    expect(exportToggle, 'нет кнопки «Экспорт»').toBeTruthy();
    fireEvent.click(exportToggle!);
    const exportPanel = await waitFor(() => {
      const el = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    expect(within(exportPanel).getByRole('button', { name: '🖨 PDF' })).toBeTruthy();
    expect(within(exportPanel).getByRole('button', { name: '📄 CSV' })).toBeTruthy();
    expect(within(exportPanel).getByRole('button', { name: '📊 XLSX' })).toBeTruthy();
    fireEvent.click(container.querySelector('[data-editor-export-toggle]') as HTMLElement);
    expect(container.querySelector('[data-editor-export-panel]')).toBeNull();

    // Назад на «Параметры» → уникальное название.
    fireEvent.click(screen.getByRole('button', { name: /🎛 Параметры/ }));
    const titleInput = (await screen.findByLabelText('Название программы')) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Journey BB' } });
    expect(titleInput.value).toBe('Journey BB');

    // «3 Итог»: сводка без блокирующей ошибки, упражнение ≥1.
    clickStep(container, '3 Итог');
    await waitFor(() => expect(container.querySelector('.manual-final')).toBeTruthy(), { timeout: 15000 });
    const finalText = container.querySelector('.manual-final')!.textContent ?? '';
    expect(finalText).toContain('Journey BB');
    expect(finalText).toMatch(/📝 Упражнений:\s*1\b/);
    expect(finalText).not.toMatch(/\d+ ошибк[аи] валидации/);

    fireEvent.click(screen.getByText('💾 Сохранить и завершить'));
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy(), { timeout: 15000 });
    await waitFor(() => expect(rowByTitle(container, 'Journey BB')).toBeTruthy());

    const saved = loadUserPrograms().find((p) => p.meta.title === 'Journey BB');
    expect(saved, 'программа не сохранилась в user-program store').toBeTruthy();
    expect(saved!.meta.direction).toBe('bb');
    expect(saved!.meta.weeks).toBe(8);
    const week1Exercises = saved!.bb!.weeks[0].sessions.flatMap((s) => s.blocks.map((b) => b.exerciseName));
    expect(week1Exercises).toContain(addedName);
    expect(saved!.meta.revisions?.some((r) => r.note === 'Сборка завершена')).toBe(true);

    // Reopen: редактор открывается с тем же названием; упражнение видно на «Неделях».
    const row = rowByTitle(container, 'Journey BB')!;
    fireEvent.click(row.querySelector('button[aria-label="Открыть программу"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy(), {
      timeout: 15000,
    });
    fireEvent.click(screen.getByRole('button', { name: /🎛 Параметры/ }));
    const reopenedTitle = (await screen.findByLabelText('Название программы')) as HTMLInputElement;
    expect(reopenedTitle.value).toBe('Journey BB');

    fireEvent.click(screen.getByRole('button', { name: /🗓 Недели/ }));
    await waitFor(() => expect(screen.getByText('Недели и упражнения')).toBeTruthy(), { timeout: 15000 });
    const reopenedBlock = await waitFor(() => {
      const el = container.querySelector('[data-block-id]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    expect(reopenedBlock.querySelector('.editor-exercise-title')?.textContent).toBe(addedName);

    // Назад на «Итог» — программа по-прежнему сохранена и валидна.
    clickStep(container, '3 Итог');
    await waitFor(() => expect(container.querySelector('.manual-final')).toBeTruthy(), { timeout: 15000 });
    const reopenedFinalText = container.querySelector('.manual-final')!.textContent ?? '';
    expect(reopenedFinalText).toContain('Journey BB');
    expect(reopenedFinalText).toMatch(/📝 Упражнений:\s*1\b/);
    expect(reopenedFinalText).not.toMatch(/\d+ ошибк[аи] валидации/);
    expect(loadUserPrograms().find((p) => p.meta.title === 'Journey BB')).toBeTruthy();
  }, 30000);

  it('PL: new-pl → редактор (свой цикл) → Неделя 1 (quick-add) → название → итог → сохранить → reopen', async () => {
    // Авто-заполнение — no-op, но с управляемым промисом: ждём наблюдаемого
    // завершения (кнопка «Авто-черновик» снова активна), без фиксированного таймера.
    let releaseAutoFill!: () => void;
    autoFillDispatchMock.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          releaseAutoFill = () => resolve(undefined);
        }),
    );
    const { container } = render(<ProgramManagerPanelWithProvider />);

    const newPL = container.querySelector('[data-manual-action="new-pl"]') as HTMLElement | null;
    expect(newPL, 'нет кнопки new-pl в пустом хабе').toBeTruthy();
    fireEvent.click(newPL!);
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy(), {
      timeout: 15000,
    });
    await waitFor(() => expect(autoFillDispatchMock).toHaveBeenCalledTimes(1), { timeout: 5000 });
    // Пока авто-заполнение в полёте, «Авто-черновик» disabled (busy-состояние).
    fireEvent.click(await screen.findByLabelText('Ещё действия'));
    const autoFillBtn = () => screen.getByRole('button', { name: /Авто-черновик/ }) as HTMLButtonElement;
    await waitFor(() => expect(autoFillBtn().disabled, 'авто-заполнение должно быть в процессе').toBe(true));
    await act(async () => {
      releaseAutoFill();
    });
    // Наблюдаемое завершение: busy снят (finally setIsAutoFilling(false));
    // микротаск-флаш даёт примениться onChangeWithUndo/onAutoFillDone.
    await waitFor(() => expect(autoFillBtn().disabled).toBe(false));
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(await screen.findByText('Далее: Параметры →'));
    expect(await screen.findByText('Далее: Недели →')).toBeTruthy();
    fireEvent.click(screen.getByText('Далее: Недели →'));
    await waitFor(() => expect(screen.getByText('Недели и упражнения')).toBeTruthy(), { timeout: 15000 });

    // PLEditor (custom-цикл): раскрываем «Неделя 1».
    fireEvent.click(await screen.findByRole('button', { name: /Неделя 1/ }));
    await waitFor(() => expect(container.querySelector('[data-pl-quick-add="1"]')).toBeTruthy());
    const plGroup = container.querySelector('[data-pl-quick-group="chest"]') as HTMLElement | null;
    expect(plGroup, 'нет быстрого добавления ПЛ по груди').toBeTruthy();
    fireEvent.click(plGroup!);
    const plList = await waitFor(() => {
      const el = container.querySelector('[data-pl-quick-list="chest"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    const plEx = plList.querySelector('[data-quick-ex]') as HTMLElement | null;
    expect(plEx).toBeTruthy();
    const plAddedName = /Добавить «([^»]+)»/.exec(plEx!.getAttribute('title') ?? '')?.[1] ?? '';
    expect(plAddedName).not.toBe('');
    fireEvent.click(plEx!);
    await waitFor(() =>
      expect(container.querySelector('[data-pl-quick-add="1"]')?.textContent ?? '').toContain(`✅ «${plAddedName}»`),
    );

    // Название программы.
    fireEvent.click(screen.getByRole('button', { name: /🎛 Параметры/ }));
    const titleInput = (await screen.findByLabelText('Название программы')) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Journey PL' } });
    expect(titleInput.value).toBe('Journey PL');

    // Итог без блокирующей ошибки → сохранить.
    clickStep(container, '3 Итог');
    await waitFor(() => expect(container.querySelector('.manual-final')).toBeTruthy(), { timeout: 15000 });
    const finalText = container.querySelector('.manual-final')!.textContent ?? '';
    expect(finalText).toContain('Journey PL');
    expect(finalText).not.toMatch(/\d+ ошибк[аи] валидации/);

    fireEvent.click(screen.getByText('💾 Сохранить и завершить'));
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy(), { timeout: 15000 });
    await waitFor(() => expect(rowByTitle(container, 'Journey PL')).toBeTruthy());

    const saved = loadUserPrograms().find((p) => p.meta.title === 'Journey PL');
    expect(saved, 'ПЛ-программа не сохранилась в user-program store').toBeTruthy();
    expect(saved!.meta.direction).toBe('pl');
    const day0Names = saved!.pl!.customWeeks![0].days[0].exercises.map((e) => e.name);
    expect(day0Names).toContain(plAddedName);

    // Reopen → «Недели» → «Неделя 1» показывает добавленное упражнение.
    const row = rowByTitle(container, 'Journey PL')!;
    fireEvent.click(row.querySelector('button[aria-label="Открыть программу"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy(), {
      timeout: 15000,
    });
    fireEvent.click(screen.getByRole('button', { name: /🗓 Недели/ }));
    await waitFor(() => expect(screen.getByText('Недели и упражнения')).toBeTruthy(), { timeout: 15000 });
    fireEvent.click(await screen.findByRole('button', { name: /Неделя 1/ }));
    await waitFor(() => expect(container.textContent ?? '').toContain(plAddedName));
  }, 30000);
});
