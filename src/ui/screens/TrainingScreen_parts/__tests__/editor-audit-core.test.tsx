/**
 * editor-audit-core.test.tsx — регрессы аудита ручного редактора:
 * baseline после remount, ошибка сохранения, поле «Недель», Arrow-навигация,
 * «К выполнению», удаление ревизии без потери правок, coalesce undo, RU-раскладка,
 * авто-периодизация.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import { saveUserProgram, loadUserPrograms, trySaveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeBBProgram(id: string, weeks = 4, withSets = true): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Исходная программа';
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
            sets: withSets
              ? [
                  { reps: 8, rir: 2, weight: 60, restSec: 120 },
                  { reps: 8, rir: 2, weight: 60, restSec: 120 },
                  { reps: 8, rir: 2, weight: 60, restSec: 120 },
                  { reps: 8, rir: 2, weight: 60, restSec: 120 },
                ]
              : [],
          },
        ],
      },
    ],
  }));
  return p;
}

function setStep(program: UserProgram, step: 'profile' | 'params' | 'weeks') {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step }));
}

function renderEditor(
  initial: UserProgram,
  opts: {
    onSave?: (note?: string, override?: UserProgram) => boolean | void;
    onBack?: () => void;
    onNext?: () => void;
    onAutoFillDone?: () => void;
    onDirtyChange?: (d: boolean) => void;
    autoFillOnMount?: boolean;
    passOnReplace?: boolean;
  } = {},
) {
  let current = initial;
  let setExternal: ((p: UserProgram) => void) | null = null;
  const onSave = opts.onSave ?? vi.fn(() => true);
  const onBack = opts.onBack ?? vi.fn();
  const onNext = opts.onNext ?? vi.fn();
  function Harness() {
    const [program, setProgram] = useState(initial);
    setExternal = setProgram;
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={(p) => {
            current = p;
            setProgram(p);
          }}
          onReplace={
            opts.passOnReplace === false
              ? undefined
              : (p) => {
                  current = p;
                  setProgram(p);
                }
          }
          onSave={onSave}
          onBack={onBack}
          onNext={onNext}
          mode="standard"
          onMode={() => undefined}
          autoFillOnMount={opts.autoFillOnMount}
          onAutoFillDone={opts.onAutoFillDone}
          onDirtyChange={opts.onDirtyChange}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return {
    ...utils,
    onSave: onSave as ReturnType<typeof vi.fn>,
    onBack: onBack as ReturnType<typeof vi.fn>,
    onNext: onNext as ReturnType<typeof vi.fn>,
    getProgram: () => current,
    setProgram: (p: UserProgram) => {
      current = p;
      setExternal?.(p);
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('1. baseline «сохранено» переживает remount', () => {
  it('после правки + размонтирования/ремонта показывает «не сохранено» и safeBack спрашивает', async () => {
    const program = makeBBProgram('bug1-baseline');
    setStep(program, 'params');
    const first = renderEditor(program);
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Изменённая программа' } });
    await screen.findByText('не сохранено');
    const edited = first.getProgram();
    first.unmount();

    // Тот же объект состояния (как в ProgramManagerPanel при возврате с «Итога»).
    renderEditor(edited);
    expect(await screen.findByText('не сохранено')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('К списку'));
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
  });
});

describe('2. ошибка сохранения видна в редакторе', () => {
  it('блокирующая валидация: Ctrl+S не вызывает onSave и показывает «Не сохранено»', async () => {
    const program = makeBBProgram('bug2-validation');
    program.meta.title = '';
    setStep(program, 'params');
    const { onSave } = renderEditor(program);
    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Не сохранено/);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('onSave вернул false → alert с ошибкой, не «Сохранено»', async () => {
    const program = makeBBProgram('bug2-quota');
    setStep(program, 'params');
    const onSave = vi.fn(() => false);
    renderEditor(program, { onSave });
    fireEvent.click(screen.getByRole('button', { name: /💾 Сохранить/ }));
    expect(onSave).toHaveBeenCalled();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Не сохранено/);
    expect(alert.textContent).not.toMatch(/Сохранено/);
  });
});

describe('7. поле «Недель»: черновик + коммит по blur/Enter', () => {
  it('посимвольный ввод «12» не открывает диалог «до 1», после blur недель = 12', async () => {
    const program = makeBBProgram('bug7-weeks', 8);
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);
    const input = screen.getByLabelText('Количество недель программы') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.change(input, { target: { value: '12' } });
    expect(screen.queryByText(/Сократить до/)).toBeNull();
    fireEvent.blur(input);
    await waitFor(() => expect(getProgram().meta.weeks).toBe(12));
  });

  it('пустое значение не обнуляет недели', async () => {
    const program = makeBBProgram('bug7-weeks-empty', 8);
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);
    const input = screen.getByLabelText('Количество недель программы') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(getProgram().meta.weeks).toBe(8);
    expect(input.value).toBe('8');
  });

  it('устаревший confirm сокращения не откатывает уже изменённое число недель', async () => {
    const program = makeBBProgram('bug7-weeks-stale', 8);
    setStep(program, 'params');
    const { getProgram, setProgram } = renderEditor(program);
    const input = screen.getByLabelText('Количество недель программы') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2' } });
    fireEvent.blur(input);
    await screen.findByText(/Сократить до/);
    // Пока диалог открыт, число недель уже стало 5 (например, другое действие).
    act(() => {
      setProgram({ ...getProgram(), meta: { ...getProgram().meta, weeks: 5 } });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(screen.queryByText(/Сократить до/)).toBeNull());
    expect(getProgram().meta.weeks).toBe(5);
  });
});

describe('8. Arrow-навигация не срабатывает с интерактивного фокуса', () => {
  it('фокус на кнопке → ArrowRight не вызывает onNext', () => {
    const program = makeBBProgram('bug8-arrows');
    setStep(program, 'weeks');
    const { onNext } = renderEditor(program);
    const btn = screen.getByRole('button', { name: /💾 Сохранить/ });
    btn.focus();
    fireEvent.keyDown(btn, { key: 'ArrowRight', bubbles: true });
    expect(onNext).not.toHaveBeenCalled();
  });

  it('ArrowRight с body на последнем шаге всё ещё вызывает onNext', () => {
    const program = makeBBProgram('bug8-arrows-body');
    setStep(program, 'weeks');
    const { onNext } = renderEditor(program);
    document.body.focus();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('10. «К выполнению»: validate payload → handleSave', () => {
  it('после «К вып.» индикатор сохранён и лишнее автосохранение не вызывается', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const program = makeBBProgram('bug10-exec');
    setStep(program, 'weeks');
    const onSave = vi.fn((_note?: string) => true);
    const { getProgram } = renderEditor(program, { onSave });
    // Небольшая несохранённая правка, чтобы handleSave обновил baseline.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /🚚 К вып\./ }));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toBe('Публикация в выполнение');
    expect(document.querySelector('.editor-compactbar__state-text')?.textContent).toBe('сохранено');
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(getProgram().meta.id).toBe('bug10-exec');
  });

  it('битый payload: onSave не вызывается', () => {
    const program = makeBBProgram('bug10-bad', 1, false);
    // Уберём упражнения, чтобы runtime не собрал payload, но валидатор не блокировал кнопку.
    program.meta.weeks = 1;
    setStep(program, 'weeks');
    const onSave = vi.fn(() => true);
    renderEditor(program, { onSave });
    const btn = screen.queryByRole('button', { name: /🚚 К вып\./ });
    if (btn && !(btn as HTMLButtonElement).disabled) {
      fireEvent.click(btn);
    }
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('11. удаление ревизии не затирает несохранённые правки', () => {
  it('правка названия сохраняется, ревизия удалена', async () => {
    const program = makeBBProgram('bug11-rev');
    program.meta.revisions = [
      { ts: '2026-01-01T00:00:00.000Z', note: 'rev1' },
      { ts: '2026-01-02T00:00:00.000Z', note: 'rev2' },
    ];
    saveUserProgram(program, 'seed');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Несохранённая правка' } });
    expect(loadUserPrograms().find((p) => p.meta.id === 'bug11-rev')?.meta.revisions?.length).toBe(3);
    const stepButtons = screen.getAllByRole('button', { name: /Недели/ });
    fireEvent.click(stepButtons[0]);
    fireEvent.click(screen.getByRole('button', { name: /🔧 Инструменты/ }));
    await screen.findAllByText('📜 История правок');
    const delButtons = screen.getAllByTitle('Удалить запись');
    fireEvent.click(delButtons[0]);
    await waitFor(() =>
      expect(loadUserPrograms().find((p) => p.meta.id === 'bug11-rev')?.meta.revisions).toHaveLength(2),
    );
    const storedRevs = loadUserPrograms().find((p) => p.meta.id === 'bug11-rev')?.meta.revisions;
    await waitFor(() => expect(getProgram().meta.revisions).toEqual(storedRevs));
    expect(getProgram().meta.revisions?.map((r) => r.note)).toEqual(['rev1', 'seed']);
    expect(getProgram().meta.title).toBe('Несохранённая правка');
    expect(loadUserPrograms().find((p) => p.meta.id === 'bug11-rev')?.meta.revisions).toHaveLength(2);
  });
});

describe('12/19. Undo: coalesce текста, игнор в полях, RU-раскладка', () => {
  it('быстрый набор в поле — один снапшот; Ctrl+Z в поле игнорируется, на body отменяет', async () => {
    const program = makeBBProgram('bug12-undo');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);
    const input = screen.getByLabelText('Название программы') as HTMLInputElement;
    for (const value of ['И', 'Из', 'Изв']) {
      fireEvent.change(input, { target: { value } });
    }
    const histKey = `he_editor_history:bug12-undo`;
    const hist = JSON.parse(localStorage.getItem(histKey) || '{"past":[],"future":[]}');
    expect(hist.past).toHaveLength(1);

    // Ctrl+Z внутри input не трогает историю программы.
    fireEvent.keyDown(input, { key: 'я', code: 'KeyZ', ctrlKey: true });
    expect(getProgram().meta.title).toBe('Изв');

    // Ctrl+Z на body (в т.ч. RU key 'я') откатывает серию.
    fireEvent.keyDown(document.body, { key: 'я', code: 'KeyZ', ctrlKey: true });
    await waitFor(() => expect(getProgram().meta.title).toBe('Исходная программа'));
  });

  it('Ctrl+S на русской раскладке (code KeyS, key ы) сохраняет', () => {
    const program = makeBBProgram('bug19-ctrl-s');
    setStep(program, 'params');
    const onSave = vi.fn(() => true);
    renderEditor(program, { onSave });
    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe('21. meta.revisions/updatedAt возвращаются после сохранения', () => {
  it('два ручных сохранения подряд → обе ревизии в состоянии и в хранилище', async () => {
    const program = makeBBProgram('bug21-revs');
    setStep(program, 'params');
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
            onSave={(note) => {
              const res = trySaveUserProgram(current, note);
              return res.ok;
            }}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    await waitFor(() => expect(current.meta.revisions?.length).toBe(1));
    fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true });
    await waitFor(() => expect(current.meta.revisions?.length).toBe(2));
    const stored = loadUserPrograms().find((p) => p.meta.id === 'bug21-revs');
    expect(stored?.meta.revisions).toHaveLength(2);
    expect(current.meta.updatedAt).toBe(stored?.meta.updatedAt);
  });
});

describe('15. авто-периодизация: deload-неделя + deloadApplied, снятие фазы снимает флаг', () => {
  it('8 недель → есть deload с протоколом; бывшая deload-неделя при accumulation теряет флаг', async () => {
    const program = makeBBProgram('bug15-periodization', 8);
    program.bb!.weeks[0] = { ...program.bb!.weeks[0], phase: 'deload', deload: true, deloadApplied: true };
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);
    fireEvent.click(screen.getByRole('button', { name: /Применить периодизацию/ }));
    await waitFor(() => {
      const weeks = getProgram().bb!.weeks;
      expect(weeks.some((w) => w.phase === 'deload' && w.deload && w.deloadApplied)).toBe(true);
    });
    const weeks = getProgram().bb!.weeks;
    // Бывшая deload-неделя 1 получила accumulation и флаг снят.
    expect(weeks[0].phase).not.toBe('deload');
    expect(weeks[0].deload).toBe(false);
    // Делод-неделя получила протокол: 4 подхода → 3, RIR 2 → 4.
    const deloadWeek = weeks.find((w) => w.phase === 'deload')!;
    const sets = deloadWeek.sessions[0].blocks[0].sets;
    expect(sets).toHaveLength(3);
    expect(sets[0].rir).toBe(4);
  });
});
