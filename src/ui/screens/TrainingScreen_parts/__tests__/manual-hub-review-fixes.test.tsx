/**
 * manual-hub-review-fixes.test.tsx — регрессы по ревью редактора/хаба ручного
 * планировщика:
 *  1. грязность синхронно (правка + мгновенный верхний выход/Android back);
 *  2. отложенное авто-заполнение после unmount/смены программы не применяется,
 *     pendingAutoFill сбрасывается и повторно не запускается;
 *  3. HybridPlanPanel.apply + handleSave: override-body не откатывается к старому;
 *  4. Undo после замены программы не сбрасывает baseline; внешнее сохранение видно;
 *  5. stepOverride очищается после применения и не срабатывает повторно на remount;
 *  6. Escape закрывает только верхний ConfirmDialog поверх TrainingModal;
 *  7. ревизия импорта/финального сохранения не теряется при следующем сохранении.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider, useConfirmDialog } from '../ConfirmDialog';
import { TrainingModal } from '../TrainingModal';
import { LMS_CYCLES } from '../../../../data/lms-cycles/lms-cycle-index';
import {
  createBlank,
  loadUserPrograms,
  saveUserProgram,
  trySaveUserProgram,
} from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import { requestConstructorExit } from '../constructor-exit-guard';
import { runBackInterceptors } from '../../../../core/native-bridge';

const autoFillDispatchMock = vi.hoisted(() =>
  vi.fn(async (_ctx: import('../auto-fill-draft').AutoFillCtx) => undefined),
);
vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return { ...actual, autoFillDraftDispatchAsync: autoFillDispatchMock };
});

function makeBBProgram(
  id: string,
  overrides: { title?: string; createdAt?: string; weeks?: number } = {},
): UserProgram {
  const p = createBlank('bb');
  const weeks = overrides.weeks ?? 1;
  p.meta.id = id;
  p.meta.createdAt = overrides.createdAt ?? '2026-03-01T00:00:00.000Z';
  p.meta.title = overrides.title ?? 'ББ программа';
  p.meta.weeks = weeks;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = Array.from({ length: weeks }, (_, i) => ({
    week: i + 1,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `${id}-s${i}`,
        name: 'День 1',
        focus: 'chest',
        dayOfWeek: 0,
        blocks: [
          {
            id: `${id}-b${i}`,
            type: 'compound' as const,
            exerciseName: 'Жим лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            sets: [
              { reps: 8, rir: 2, weight: 60, restSec: 120 },
              { reps: 8, rir: 2, weight: 60, restSec: 120 },
              { reps: 8, rir: 2, weight: 60, restSec: 120 },
              { reps: 8, rir: 2, weight: 60, restSec: 120 },
            ],
          },
        ],
      },
    ],
  }));
  return p;
}

function seedProgram(p: UserProgram): UserProgram {
  const saved = saveUserProgram(p, 'seed');
  return saved.find((x) => x.meta.id === p.meta.id) ?? p;
}

function openParamsStep(p: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: p.meta.id, step: 'params' }));
}

function clickStep(container: HTMLElement, label: string) {
  const btn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
    (b.textContent || '').includes(label),
  ) as HTMLElement | undefined;
  expect(btn, `нет кнопки шага ${label}`).toBeTruthy();
  fireEvent.click(btn!);
}

function openLibraryAndPickPL() {
  fireEvent.click(screen.getByLabelText('Ещё действия'));
  const loadButtons = screen.getAllByRole('button', { name: /Загрузить/ });
  fireEvent.click(loadButtons[0]);
  return screen.findByRole('dialog', { name: /Библиотека/ });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  autoFillDispatchMock.mockClear();
  autoFillDispatchMock.mockImplementation(async () => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('1. синхронная грязность и выход', () => {
  it('правка + мгновенный верхний выход (requestConstructorExit) спрашивает подтверждение, правки не теряются', async () => {
    const p = seedProgram(makeBBProgram('review-exit-fast', { title: 'Быстрый выход' }));
    openParamsStep(p);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    const input = (await screen.findByLabelText('Название программы')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Мгновенная правка' } });

    let pending!: Promise<boolean>;
    await act(async () => {
      pending = requestConstructorExit();
    });
    expect(
      await screen.findByText(/Есть несохранённые изменения\. Выйти из редактора без сохранения\?/),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Остаться' }));
      expect(await pending).toBe(false);
    });
    expect((screen.getByLabelText('Название программы') as HTMLInputElement).value).toBe('Мгновенная правка');
    expect(container.querySelector('.manual-constructor--editor')).toBeTruthy();
  });

  it('правка + мгновенный Android back спрашивает подтверждение', async () => {
    const p = seedProgram(makeBBProgram('review-exit-back', { title: 'Back выход' }));
    openParamsStep(p);
    render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    const input = (await screen.findByLabelText('Название программы')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Back правка' } });

    act(() => {
      runBackInterceptors();
    });
    expect(
      await screen.findByText(/Есть несохранённые изменения\. Выйти из редактора без сохранения\?/),
    ).toBeInTheDocument();
  });

  it('после сохранения onDirtyChange(false) приходит сразу, индикатор «сохранено»', async () => {
    const program = makeBBProgram('review-dirty-save', { title: 'До сохранения' });
    openParamsStep(program);
    const onSave = vi.fn(() => true);
    const dirtyStates: boolean[] = [];
    let current = program;
    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={(next) => {
              current = next;
              setP(next);
            }}
            onSave={onSave}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
            onDirtyChange={(d) => dirtyStates.push(d)}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    expect(dirtyStates.at(-1)).toBe(false);
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'После правки' } });
    expect(dirtyStates.at(-1)).toBe(true);

    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(dirtyStates.at(-1)).toBe(false);
    expect(document.querySelector('.editor-compactbar__state-text')?.textContent).toBe('сохранено');
    expect(current.meta.title).toBe('После правки');
  });
});

describe('2. отложенное авто-заполнение', () => {
  it('после перехода на «Итог» результат не применяется, pendingAutoFill снят, повтора нет', async () => {
    let resolveAuto!: () => void;
    autoFillDispatchMock.mockImplementationOnce(async (ctx) => {
      await new Promise<void>((resolve) => {
        resolveAuto = resolve;
      });
      ctx.update({
        pl: { ...ctx.program.pl!, sourceCycleId: 'STALE-CYCLE' },
      });
    });
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-manual-action="new-pl"]') as HTMLElement);
    await waitFor(() => expect(autoFillDispatchMock).toHaveBeenCalledTimes(1), { timeout: 5000 });

    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());

    await act(async () => {
      resolveAuto();
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).not.toContain('[Черновик]');
    expect(container.textContent).not.toContain('STALE-CYCLE');

    fireEvent.click(screen.getByText('← Назад к редактору'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(autoFillDispatchMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Новая ПЛ-программа');
  });

  it('после открытия другой программы результат не перетирает её и не повторяется', async () => {
    seedProgram(makeBBProgram('review-other-program', { title: 'Другая программа' }));
    let resolveAuto!: () => void;
    autoFillDispatchMock.mockImplementationOnce(async (ctx) => {
      await new Promise<void>((resolve) => {
        resolveAuto = resolve;
      });
      ctx.update({
        pl: { ...ctx.program.pl!, sourceCycleId: 'STALE-OTHER' },
      });
    });
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-manual-action="new-pl"]') as HTMLElement);
    await waitFor(() => expect(autoFillDispatchMock).toHaveBeenCalledTimes(1), { timeout: 5000 });

    // Чистый редактор: «1 Выбор» закрывает без диалога.
    clickStep(container, '1 Выбор');
    await waitFor(() => expect(screen.getByLabelText('Открыть программу')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
    expect(container.textContent).toContain('Другая программа');

    await act(async () => {
      resolveAuto();
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('Другая программа');
    expect(container.textContent).not.toContain('[Черновик]');
    expect(container.textContent).not.toContain('STALE-OTHER');
    expect(autoFillDispatchMock).toHaveBeenCalledTimes(1);
  });
});

describe('3. HybridPlanPanel.apply + handleSave', () => {
  it('новый hybrid-body и синхронные meta остаются в состоянии; повторное сохранение не откатывает', async () => {
    const cycle = LMS_CYCLES.find((c) => c.meta.direction === 'powerlifting') ?? LMS_CYCLES[0];
    const p = createBlank('hybrid');
    p.meta.id = 'review-hybrid-apply';
    p.meta.createdAt = '2026-04-01T00:00:00.000Z';
    p.meta.title = 'Hybrid тест';
    p.meta.weeks = cycle.meta.weeks;
    p.meta.level = 'intermediate';
    p.meta.daysPerWeek = 4;
    p.hybrid = {
      ...p.hybrid!,
      plRef: { sourceCycleId: cycle.meta.id, sessionIndices: [0, 1] },
      workMax: { squat: 120, bench: 100, deadlift: 140 },
      weeksOverride: cycle.meta.weeks,
      level: 'intermediate',
      notes: 'заметка',
      bbWeeks: [],
    };
    const storedSeed = seedProgram(p);
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: storedSeed.meta.id, step: 'weeks' }));
    const initial = storedSeed;
    let current: UserProgram = initial;
    function Harness() {
      const [prog, setProg] = useState(initial);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={prog}
            onChange={(next) => {
              current = next;
              setProg(next);
            }}
            onReplace={(next) => {
              current = next;
              setProg(next);
            }}
            onSave={(note, override) => {
              const target = override ?? current;
              return trySaveUserProgram(target, note).ok;
            }}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
          />
        </ConfirmDialogProvider>
      );
    }
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    const applyBtn = await screen.findByRole('button', { name: /Применить к программе/ });
    fireEvent.click(applyBtn);

    await waitFor(() => {
      const rec = loadUserPrograms().find((x) => x.meta.id === 'review-hybrid-apply');
      expect(rec?.meta.revisions?.length).toBe(2);
    });
    const stored = loadUserPrograms().find((x) => x.meta.id === 'review-hybrid-apply')!;
    const rawStored = (JSON.parse(localStorage.getItem('he_user_programs') || '[]') as UserProgram[]).find(
      (x) => x.meta.id === 'review-hybrid-apply',
    )!;
    expect(current.hybrid?.bbWeeks?.length ?? 0).toBeGreaterThan(0);
    expect(current.hybrid?.plRef?.sessionIndices?.length ?? 0).toBeGreaterThan(0);
    expect(current.hybrid).toEqual(rawStored.hybrid);
    expect(current.meta.updatedAt).toBe(stored.meta.updatedAt);
    expect(current.meta.revisions).toEqual(stored.meta.revisions);
    expect(container.textContent).toContain('Hybrid тест');

    // Повторное сохранение (Ctrl+S) не откатывает новый hybrid-body.
    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    await waitFor(() => {
      const rec = loadUserPrograms().find((x) => x.meta.id === 'review-hybrid-apply');
      expect(rec?.meta.revisions?.length).toBe(3);
    });
    const rawStored2 = (JSON.parse(localStorage.getItem('he_user_programs') || '[]') as UserProgram[]).find(
      (x) => x.meta.id === 'review-hybrid-apply',
    )!;
    expect(current.hybrid).toEqual(rawStored2.hybrid);
    expect(rawStored2.hybrid?.bbWeeks?.length ?? 0).toBeGreaterThan(0);
  });
});

describe('4. baseline после Undo/внешнего сохранения', () => {
  it('A(dirty) → replace B → Undo A: dirty=true, выход спрашивает подтверждение', async () => {
    const program = makeBBProgram('review-undo-a', { title: 'Программа A' });
    openParamsStep(program);
    const onBack = vi.fn();
    const onDirtyChange = vi.fn();
    let current = program;
    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={(next) => {
              current = next;
              setP(next);
            }}
            onReplace={(next) => {
              current = next;
              setP(next);
            }}
            onSave={() => true}
            onBack={onBack}
            mode="standard"
            onMode={() => undefined}
            onDirtyChange={onDirtyChange}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'A изменена' } });

    const dialog = await openLibraryAndPickPL();
    fireEvent.click(within(dialog).getByRole('button', { name: /ПЛ Циклы/ }));
    const rows = dialog.querySelectorAll('.lib-row');
    expect(rows.length).toBeGreaterThan(0);
    fireEvent.click(rows[0] as HTMLElement);
    expect(await screen.findByText(/Загрузить другую программу/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
    await waitFor(() => expect(current.meta.direction).toBe('pl'));

    fireEvent.click(screen.getByLabelText('Отменить последнее изменение'));
    await waitFor(() => expect(current.meta.direction).toBe('bb'));
    expect(current.meta.title).toBe('A изменена');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(await screen.findByText('не сохранено')).toBeInTheDocument();

    fireEvent.click(screen.getAllByLabelText('К списку')[0]);
    expect(await screen.findByText(/Есть несохранённые изменения/)).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('внешнее сохранение (новый updatedAt/revisions в хранилище) подхватывается как сохранённое', async () => {
    const program = makeBBProgram('review-baseline-ext', { title: 'Внешнее' });
    openParamsStep(program);
    const first = render(
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={() => undefined}
          onSave={() => true}
          onBack={() => undefined}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>,
    );
    await screen.findByLabelText('Название программы');
    first.unmount();

    seedProgram(program);
    const stored = loadUserPrograms().find((x) => x.meta.id === 'review-baseline-ext')!;
    openParamsStep(stored);
    const onBack = vi.fn();
    const onDirtyChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <ProgramEditor
          program={stored}
          onChange={() => undefined}
          onSave={() => true}
          onBack={onBack}
          mode="standard"
          onMode={() => undefined}
          onDirtyChange={onDirtyChange}
        />
      </ConfirmDialogProvider>,
    );
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
    fireEvent.click(screen.getAllByLabelText('К списку')[0]);
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Несохранённые изменения/)).toBeNull();
  });
});

describe('5. stepOverride очищается после применения', () => {
  it('после «К параметрам →» шаг применяется, а remount не прыгает по старому override', async () => {
    const p = seedProgram(makeBBProgram('review-step-override', { title: '' }));
    openParamsStep(p);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());

    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    const fixes = await screen.findAllByRole('button', { name: 'К параметрам →' });
    fireEvent.click(fixes[0]);

    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
    expect(await screen.findByText('Параметры программы')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /🗓 Недели/ }));
    expect(await screen.findByText('Недели и упражнения')).toBeInTheDocument();

    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('← Назад к редактору')).toBeTruthy());
    fireEvent.click(screen.getByText('← Назад к редактору'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
    expect(screen.getByText('Недели и упражнения')).toBeInTheDocument();
    expect(screen.queryByText('Параметры программы')).toBeNull();
  });
});

describe('6. Escape во вложенном ConfirmDialog', () => {
  function ModalHost({ onModalClose }: { onModalClose: () => void }) {
    const [open, setOpen] = useState(true);
    const { confirm } = useConfirmDialog();
    return open ? (
      <TrainingModal
        title="Тестовая модалка"
        onClose={() => {
          onModalClose();
          setOpen(false);
        }}
      >
        <button
          type="button"
          onClick={() => {
            void confirm({ title: 'Вложенный вопрос', message: 'Подтвердить?' });
          }}
        >
          open confirm
        </button>
      </TrainingModal>
    ) : null;
  }

  it('первый Escape закрывает только confirm, второй — модалку', async () => {
    const onModalClose = vi.fn();
    render(
      <ConfirmDialogProvider>
        <ModalHost onModalClose={onModalClose} />
      </ConfirmDialogProvider>,
    );
    fireEvent.click(screen.getByText('open confirm'));
    await screen.findByText('Подтвердить?');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Подтвердить?')).toBeNull());
    expect(onModalClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Тестовая модалка' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(onModalClose).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Тестовая модалка' })).toBeNull());
  });
});

describe('7. ревизии импорта и финального сохранения', () => {
  it('single JSON import: ревизия «Импорт JSON» не теряется при следующем сохранении', async () => {
    const imported = makeBBProgram('review-import-single', { title: 'Импорт V' });
    imported.meta.revisions = [];
    let capturedInput: HTMLInputElement | null = null;
    const realCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: any) => {
      const el = realCreate(tagName, options);
      if (String(tagName).toLowerCase() === 'input') capturedInput = el as HTMLInputElement;
      return el;
    }) as any);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-manual-action="import-json"]') as HTMLElement);
    createSpy.mockRestore();
    expect(capturedInput).toBeTruthy();
    Object.defineProperty(capturedInput!, 'files', {
      value: [{ text: async () => JSON.stringify(imported) }],
      configurable: true,
    });
    await act(async () => {
      await (capturedInput as any).onchange?.(new Event('change'));
    });
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy(), {
      timeout: 10000,
    });
    const afterImport = loadUserPrograms().find((x) => x.meta.id === 'review-import-single');
    expect(afterImport?.meta.revisions?.map((r) => r.note)).toEqual(['Импорт JSON']);

    fireEvent.click(screen.getByRole('button', { name: '🎛 Параметры' }));
    const input = (await screen.findByLabelText('Название программы')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Импорт изменён' } });
    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    await waitFor(() => {
      const rec = loadUserPrograms().find((x) => x.meta.id === 'review-import-single');
      expect(rec?.meta.revisions?.map((r) => r.note)).toEqual(['Импорт JSON', 'Ручная правка (Ctrl+S)']);
    });
  });

  it('«Сохранить и завершить»: ревизия остаётся после повторного сохранения', async () => {
    const p = seedProgram(makeBBProgram('review-final-save', { title: 'Финал-тест' }));
    openParamsStep(p);
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());

    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    fireEvent.click(screen.getByText('💾 Сохранить и завершить'));
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());
    let rec = loadUserPrograms().find((x) => x.meta.id === 'review-final-save');
    expect(rec?.meta.revisions?.map((r) => r.note)).toEqual(['seed', 'Сборка завершена']);

    // Повторно открыть и сохранить ещё раз — первая ревизия не пропадает.
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    fireEvent.click(screen.getByText('💾 Сохранить и завершить'));
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());
    rec = loadUserPrograms().find((x) => x.meta.id === 'review-final-save');
    expect(rec?.meta.revisions?.map((r) => r.note)).toEqual(['seed', 'Сборка завершена', 'Сборка завершена']);
  });
});
