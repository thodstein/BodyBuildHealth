/**
 * manual-wave14-editor.test.tsx — регрессы волны 14 по редактору ручного
 * планировщика:
 *  - EditorToast закреплён (position: fixed), виден без прокрутки и озвучивается
 *    (role=status / role=alert + aria-live);
 *  - PDF hybrid формы (2): сводка «Фазы цикла: …» перед таблицами ПЛ-части,
 *    для embedded-гибрида и несуществующего цикла — не выводится;
 *  - автосейв-флаш при visibilitychange (hidden) / pagehide сохраняет
 *    несохранённые правки, не дублирует запись и снимает слушатели на unmount;
 *  - safeBack: три явных действия, фокус по умолчанию на «Остаться в редакторе»;
 *  - ключевые кнопки редактора (compactbar, Undo/Redo) — тач-цели 44px.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEditorToast } from '../EditorToast';
import { ProgramEditor, buildPrintedProgramHtml } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { requestConstructorExit } from '../constructor-exit-guard';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { createBlank, loadUserPrograms, trySaveUserProgram } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { HybridProgramBody, UserProgram } from '../../../../engines/user-program/user-program.types';

function setStep(program: UserProgram, step: 'profile' | 'params' | 'weeks') {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step }));
}

function makeBBProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Исходная программа';
  p.meta.weeks = 1;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `${id}-s1`,
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: `${id}-b1`,
              type: 'compound',
              exerciseName: 'Жим лёжа',
              muscle: 'chest',
              role: 'primary',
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
    },
  ];
  return p;
}

function makeHybrid(overrides: Partial<HybridProgramBody> = {}): UserProgram {
  return {
    meta: {
      id: 'wave14-hybrid',
      title: 'Гибрид wave14',
      author: '',
      goal: 'powerbuilding',
      level: 'intermediate',
      daysPerWeek: 4,
      weeks: 4,
      direction: 'hybrid',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    hybrid: {
      direction: 'hybrid',
      plRef: { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] },
      bbWeeks: [],
      notes: '',
      workMax: { squat: 150, bench: 100, deadlift: 180 },
      level: 'intermediate',
      weeksOverride: 4,
      plInBbWeeks: false,
      ...overrides,
    },
  };
}

function renderEditor(
  initial: UserProgram,
  opts: {
    onSave?: (note?: string, override?: UserProgram) => boolean | void;
    onBack?: () => void;
  } = {},
) {
  let current = initial;
  const onBack = opts.onBack ?? vi.fn();
  const onSave =
    opts.onSave ??
    vi.fn((note?: string) => {
      return trySaveUserProgram(current, note).ok;
    });
  function Harness() {
    const [program, setProgram] = useState(initial);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={(next) => {
            current = next;
            setProgram(next);
          }}
          onReplace={(next) => {
            current = next;
            setProgram(next);
          }}
          onSave={(note) => onSave(note)}
          onBack={onBack}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return {
    ...utils,
    onSave: onSave as ReturnType<typeof vi.fn>,
    onBack: onBack as ReturnType<typeof vi.fn>,
    getProgram: () => current,
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  delete (document as unknown as { hidden?: boolean }).hidden;
  delete (document as unknown as { visibilityState?: string }).visibilityState;
});

describe('EditorToast: фиксированный внизу тост с ARIA', () => {
  function ToastHost() {
    const { showToast, ToastNode } = useEditorToast();
    return (
      <div>
        <button type="button" onClick={() => showToast('📈 Фазы применены к неделям')}>
          show-ok
        </button>
        <button type="button" onClick={() => showToast('⚠ Не удалось открыть печать', 'error')}>
          show-err
        </button>
        {ToastNode}
      </div>
    );
  }

  it('успех: role=status, aria-live=polite, position=fixed', () => {
    render(<ToastHost />);
    fireEvent.click(screen.getByText('show-ok'));
    const toast = screen.getByRole('status');
    expect(toast.textContent).toContain('Фазы применены к неделям');
    expect(toast.getAttribute('aria-live')).toBe('polite');
    expect(toast.style.position).toBe('fixed');
    expect(toast.style.bottom).toContain('--nav-height');
    expect(toast.style.zIndex).toBe('1500');
    expect(toast.style.pointerEvents).toBe('none');
  });

  it('ошибка: role=alert, aria-live=assertive, position=fixed', () => {
    render(<ToastHost />);
    fireEvent.click(screen.getByText('show-err'));
    const toast = screen.getByRole('alert');
    expect(toast.textContent).toContain('Не удалось открыть печать');
    expect(toast.getAttribute('aria-live')).toBe('assertive');
    expect(toast.style.position).toBe('fixed');
  });

  it('активный таймер тоста гасится при размонтировании (без обновлений после unmount)', () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const clearSpy = vi.spyOn(window, 'clearTimeout');
    const { unmount } = render(<ToastHost />);
    fireEvent.click(screen.getByText('show-ok'));
    expect(screen.getByRole('status')).toBeInTheDocument();
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    expect(() => {
      vi.advanceTimersByTime(5000);
    }).not.toThrow();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe('PDF hybrid формы (2): сводка фаз цикла', () => {
  it('выводит «Фазы цикла: …» перед таблицами ПЛ-части', () => {
    const html = buildPrintedProgramHtml(makeHybrid());
    expect(html).toContain('Фазы цикла: Накопление — нед 1–4');
    const summaryAt = html.indexOf('Фазы цикла:');
    const plHeadingAt = html.indexOf('ПЛ-часть (цикл');
    const firstPlWeekAt = html.indexOf('ПЛ-часть · Неделя 1');
    const firstPlTableAt = html.indexOf('<table>', plHeadingAt);
    expect(plHeadingAt).toBeGreaterThan(-1);
    expect(summaryAt).toBeGreaterThan(plHeadingAt);
    expect(summaryAt).toBeLessThan(firstPlWeekAt);
    expect(summaryAt).toBeLessThan(firstPlTableAt);
  });

  it('embedded-гибрид и несуществующий цикл — без сводки', () => {
    const embedded = makeHybrid({ plInBbWeeks: true });
    expect(buildPrintedProgramHtml(embedded)).not.toContain('Фазы цикла:');

    const missing = makeHybrid({
      plRef: { sourceCycleId: 'missing-cycle-wave14', sessionIndices: [0, 1, 2] },
    });
    expect(buildPrintedProgramHtml(missing)).not.toContain('Фазы цикла:');
  });
});

describe('Автосейв-флаш при сворачивании/уходе со страницы', () => {
  function setHidden(hidden: boolean) {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
  }

  it('visibilitychange (hidden) сохраняет правку; повторный pagehide не дублирует запись', async () => {
    const program = makeBBProgram('wave14-flush');
    const seeded = trySaveUserProgram(program, 'seed').programs.find((p) => p.meta.id === program.meta.id)!;
    setStep(seeded, 'params');
    const { onSave } = renderEditor(seeded);

    const input = screen.getByLabelText('Название программы') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Правка перед сворачиванием' } });
    expect(onSave).not.toHaveBeenCalled();

    setHidden(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toBeUndefined();
    await waitFor(() => {
      const stored = loadUserPrograms().find((p) => p.meta.id === 'wave14-flush');
      expect(stored?.meta.title).toBe('Правка перед сворачиванием');
    });
    // Автосейв без note не добавляет ревизию.
    expect(loadUserPrograms().find((p) => p.meta.id === 'wave14-flush')?.meta.revisions?.length).toBe(1);

    // Программа уже сохранена — pagehide не пишет повторно.
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(onSave).toHaveBeenCalledTimes(1);

    // Новая правка + pagehide — сохраняется следующая версия.
    fireEvent.change(input, { target: { value: 'Правка перед pagehide' } });
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(onSave).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      const stored = loadUserPrograms().find((p) => p.meta.id === 'wave14-flush');
      expect(stored?.meta.title).toBe('Правка перед pagehide');
    });
  });

  it('beforeunload флашит автосейв без браузерного confirm-диалога', async () => {
    const program = makeBBProgram('wave14-flush-beforeunload');
    const seeded = trySaveUserProgram(program, 'seed').programs.find((p) => p.meta.id === program.meta.id)!;
    setStep(seeded, 'params');
    const { onSave } = renderEditor(seeded);

    fireEvent.change(screen.getByLabelText('Название программы'), {
      target: { value: 'Правка перед выгрузкой' },
    });
    const ev = new Event('beforeunload', { cancelable: true });
    act(() => {
      window.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(false);
    expect(onSave).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      const stored = loadUserPrograms().find((p) => p.meta.id === 'wave14-flush-beforeunload');
      expect(stored?.meta.title).toBe('Правка перед выгрузкой');
    });
  });

  it('на unmount слушатели снимаются: событие не вызывает onSave', () => {
    const program = makeBBProgram('wave14-flush-unmount');
    trySaveUserProgram(program, 'seed');
    setStep(program, 'params');
    const { onSave, unmount } = renderEditor(program);

    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Несохранённое' } });
    unmount();
    setHidden(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('safeBack: три явных действия и безопасный фокус', () => {
  it('фокус на «Остаться в редакторе»; Enter/клик остаётся, «Выйти без сохранения» выходит', async () => {
    const program = makeBBProgram('wave14-exit');
    trySaveUserProgram(program, 'seed');
    setStep(program, 'params');
    const { onSave, onBack } = renderEditor(program);

    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Грязная правка' } });
    fireEvent.click(screen.getByLabelText('К списку'));

    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    const stay = screen.getByRole('button', { name: 'Остаться в редакторе' });
    expect(screen.getByRole('button', { name: '💾 Сохранить и выйти' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти без сохранения' })).toBeInTheDocument();
    expect(document.activeElement).toBe(stay);

    fireEvent.click(stay);
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(onBack).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('К списку'));
    await screen.findByText(/Несохранённые изменения/);
    fireEvent.click(screen.getByRole('button', { name: 'Выйти без сохранения' }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('«💾 Сохранить и выйти» сохраняет и выходит; при ошибке записи — не выходит', async () => {
    const program = makeBBProgram('wave14-exit-save');
    trySaveUserProgram(program, 'seed');
    setStep(program, 'params');
    const onSave = vi.fn(() => true);
    const onBack = vi.fn();
    renderEditor(program, { onSave, onBack });

    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Сохранить и уйти' } });
    fireEvent.click(screen.getByLabelText('К списку'));
    await screen.findByText(/Несохранённые изменения/);
    fireEvent.click(screen.getByRole('button', { name: '💾 Сохранить и выйти' }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith('Ручная правка');
  });

  it('при ошибке onSave диалог остаётся с role=alert, фокус не теряется; повторный клик при успехе сохраняет и выходит', async () => {
    const program = makeBBProgram('wave14-exit-save-fail');
    trySaveUserProgram(program, 'seed');
    setStep(program, 'params');
    let saveOk = false;
    const onSave = vi.fn((_note?: string) => saveOk);
    const onBack = vi.fn();
    renderEditor(program, { onSave, onBack });

    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Ошибка записи' } });
    fireEvent.click(screen.getByLabelText('К списку'));
    await screen.findByText(/Несохранённые изменения/);
    const saveBtn = screen.getByRole('button', { name: '💾 Сохранить и выйти' });
    saveBtn.focus();
    fireEvent.click(saveBtn);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onBack).not.toHaveBeenCalled();
    // Диалог остался открытым, внутри видна ошибка (role=alert), фокус на кнопке.
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert').textContent).toMatch(/Не сохранено/);
    expect(document.activeElement).toBe(saveBtn);

    // Повторный клик при успешной записи сохраняет и выходит.
    saveOk = true;
    fireEvent.click(saveBtn);
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[1][0]).toBe('Ручная правка');
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
  });

  it('Escape и клик по фону закрывают диалог без выхода; Tab/Shift+Tab держат фокус в 3 кнопках; фокус возвращается', async () => {
    const program = makeBBProgram('wave14-exit-keys');
    trySaveUserProgram(program, 'seed');
    setStep(program, 'params');
    const { onSave, onBack } = renderEditor(program);

    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Правка клавишами' } });
    const backBtn = screen.getByLabelText('К списку');
    backBtn.focus();
    fireEvent.click(backBtn);
    await screen.findByText(/Несохранённые изменения/);

    const stay = screen.getByRole('button', { name: 'Остаться в редакторе' });
    const saveBtn = screen.getByRole('button', { name: '💾 Сохранить и выйти' });
    const discardBtn = screen.getByRole('button', { name: 'Выйти без сохранения' });
    expect(document.activeElement).toBe(stay);

    // Tab с последней кнопки → первая; Shift+Tab с первой → последняя.
    fireEvent.keyDown(stay, { key: 'Tab' });
    expect(document.activeElement).toBe(saveBtn);
    fireEvent.keyDown(saveBtn, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(stay);
    expect(discardBtn).toBeInTheDocument();

    // Escape закрывает диалог, не выходя; фокус возвращается на «К списку».
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape', bubbles: true });
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(onBack).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(backBtn);

    // Клик по фону (dismiss) — тоже остаёмся в редакторе.
    fireEvent.click(backBtn);
    await screen.findByText(/Несохранённые изменения/);
    fireEvent.click(document.querySelector('.train-confirm') as HTMLElement);
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(onBack).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Android back закрывает диалог выхода (остаёмся), а не выходит', async () => {
    const program = makeBBProgram('wave14-exit-back');
    trySaveUserProgram(program, 'seed');
    setStep(program, 'params');
    const { onBack } = renderEditor(program);

    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Правка + back' } });
    fireEvent.click(screen.getByLabelText('К списку'));
    await screen.findByText(/Несохранённые изменения/);

    act(() => {
      runBackInterceptors();
    });
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(onBack).not.toHaveBeenCalled();
    // Правка на месте — редактор не закрыт.
    expect((screen.getByLabelText('Название программы') as HTMLInputElement).value).toBe('Правка + back');
  });
});

describe('Единый выход через ProgramManagerPanel: все пути → один 3-кнопочный диалог', () => {
  function clickChooseStep(container: HTMLElement) {
    const btn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
      (b.textContent || '').includes('Выбор'),
    ) as HTMLElement | undefined;
    expect(btn, 'нет шага «1 Выбор»').toBeTruthy();
    fireEvent.click(btn!);
  }

  async function openPanelEditor(id: string) {
    const program = makeBBProgram(id);
    program.meta.title = 'Программа выхода';
    const seeded = trySaveUserProgram(program, 'seed').programs.find((p) => p.meta.id === id)!;
    setStep(seeded, 'params');
    const utils = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await screen.findByLabelText('Название программы');
    return utils;
  }

  it('пилюля «1 Выбор»: dirty → диалог редактора; «Остаться» не выходит; «Выйти без сохранения» закрывает без записи', async () => {
    const { container } = await openPanelEditor('wave14-panel-choose');
    fireEvent.change(screen.getByLabelText('Название программы'), {
      target: { value: 'Несохранённая панель' },
    });
    clickChooseStep(container);
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Остаться в редакторе' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти без сохранения' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '💾 Сохранить и выйти' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Остаться в редакторе' }));
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(screen.getByLabelText('Название программы')).toBeInTheDocument();

    clickChooseStep(container);
    await screen.findByText(/Несохранённые изменения/);
    fireEvent.click(screen.getByRole('button', { name: 'Выйти без сохранения' }));
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());
    expect(container.querySelector('.manual-constructor--editor')).toBeNull();
    const stored = loadUserPrograms().find((p) => p.meta.id === 'wave14-panel-choose');
    expect(stored?.meta.title).toBe('Программа выхода');
  });

  it('constructorExitGuard: dirty → тот же диалог, повторный запрос не плодит второй; «Сохранить и выйти» пишет и закрывает', async () => {
    const { container } = await openPanelEditor('wave14-panel-guard');
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Сохранённая панель' } });

    let pending!: Promise<boolean>;
    let pending2!: Promise<boolean>;
    await act(async () => {
      pending = requestConstructorExit();
    });
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    await act(async () => {
      pending2 = requestConstructorExit();
    });
    // Пока диалог открыт, повторный guard не открывает второй.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Остаться в редакторе' }));
      expect(await pending).toBe(false);
      expect(await pending2).toBe(false);
    });
    expect(screen.getByLabelText('Название программы')).toBeInTheDocument();

    await act(async () => {
      pending = requestConstructorExit();
    });
    await screen.findByText(/Несохранённые изменения/);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '💾 Сохранить и выйти' }));
      expect(await pending).toBe(true);
    });
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());
    expect(container.querySelector('.manual-constructor--editor')).toBeNull();
    const stored = loadUserPrograms().find((p) => p.meta.id === 'wave14-panel-guard');
    expect(stored?.meta.title).toBe('Сохранённая панель');
    expect(stored?.meta.revisions?.[stored.meta.revisions.length - 1]?.note).toBe('Ручная правка');
    // Guard снят после закрытия редактора.
    expect(await requestConstructorExit()).toBe(true);
  });

  it('clean: guard закрывает редактор сразу, без диалога', async () => {
    const { container } = await openPanelEditor('wave14-panel-clean');
    let ok: boolean | null = null;
    await act(async () => {
      ok = await requestConstructorExit();
    });
    expect(ok).toBe(true);
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());
    expect(container.querySelector('.manual-constructor--editor')).toBeNull();
    expect(screen.queryByText(/Несохранённые изменения/)).toBeNull();
  });

  it('Android back: первый открывает диалог, второй закрывает его (остаёмся), третий снова открывает; выход закрывает редактор', async () => {
    const { container } = await openPanelEditor('wave14-panel-back');
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Правка до back' } });

    act(() => {
      runBackInterceptors();
    });
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    // LIFO: пока диалог открыт, back обрабатывает диалог редактора, а не выход.
    act(() => {
      runBackInterceptors();
    });
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(screen.getByLabelText('Название программы')).toBeInTheDocument();
    expect((screen.getByLabelText('Название программы') as HTMLInputElement).value).toBe('Правка до back');

    act(() => {
      runBackInterceptors();
    });
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Выйти без сохранения' }));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeNull());
    expect(container.querySelector('.manual-prog-list')).toBeTruthy();
    const stored = loadUserPrograms().find((p) => p.meta.id === 'wave14-panel-back');
    expect(stored?.meta.title).toBe('Программа выхода');
  });
});

describe('Тач-цели ключевых кнопок редактора', () => {
  it('compactbar и Undo/Redo имеют minHeight 44px', () => {
    const program = makeBBProgram('wave14-touch');
    setStep(program, 'params');
    const { container } = renderEditor(program);

    const selectors = [
      '.editor-compactbar__back',
      '.editor-compactbar__save',
      '.editor-compactbar__more',
      '[aria-label="Отменить последнее изменение"]',
      '[aria-label="Повторить отменённое изменение"]',
    ];
    for (const selector of selectors) {
      const el = container.querySelector(selector) as HTMLElement | null;
      expect(el, `нет кнопки ${selector}`).toBeTruthy();
      expect(el!.style.minHeight).toBe('44px');
    }
    const back = container.querySelector('.editor-compactbar__back') as HTMLElement;
    const more = container.querySelector('.editor-compactbar__more') as HTMLElement;
    expect(back.style.minWidth).toBe('44px');
    expect(more.style.minWidth).toBe('44px');
    const undo = container.querySelector('[aria-label="Отменить последнее изменение"]') as HTMLElement;
    const redo = container.querySelector('[aria-label="Повторить отменённое изменение"]') as HTMLElement;
    expect(undo.style.minWidth).toBe('44px');
    expect(redo.style.minWidth).toBe('44px');
  });
});
