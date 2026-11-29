/**
 * useProgramUndo — тест самого хука (не копии логики).
 *
 * Регресс, который он держит: хук создаётся дважды (ProgramManagerPanel и
 * ProgramEditorView) и оба пишут в один localStorage-ключ. Одно действие
 * пушило два одинаковых снапшота, и Ctrl+Z приходилось жать дважды.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useProgramUndo } from '../hooks/useProgramUndo';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { UNDO_HISTORY_KEY } from '../hooks/program-undo-history';

function withTitle(base: UserProgram, title: string): UserProgram {
  return { ...base, meta: { ...base.meta, title } };
}

describe('useProgramUndo (хук)', () => {
  let current: UserProgram;

  beforeEach(() => {
    localStorage.clear();
    current = withTitle(createBlank('bb'), 'P0');
  });

  it('двойной пуш одного действия даёт один шаг истории', () => {
    const { result, rerender } = renderHook(
      ({ program }) => {
        const undoApi = useProgramUndo(program, (next) => {
          if (next) current = next;
        });
        return undoApi;
      },
      { initialProps: { program: current } },
    );

    const p1 = withTitle(current, 'P1');
    // Оба слоя пушат «состояние до» для одного и того же перехода.
    act(() => result.current.pushSnapshot(p1));
    act(() => result.current.pushSnapshot(p1));

    const history = JSON.parse(localStorage.getItem(UNDO_HISTORY_KEY) || '{"past":[],"future":[]}');
    expect(history.past).toHaveLength(1);

    // Один Ctrl+Z возвращает P0, а не «P0 ещё раз».
    current = p1;
    rerender({ program: p1 });
    act(() => result.current.undo());
    expect(current.meta.title).toBe('P0');
  });

  it('undo и redo ходят по шагам без потери будущего', () => {
    let program = current;
    const { result, rerender } = renderHook(
      ({ p }) => {
        const api = useProgramUndo(p, (next) => {
          if (next) program = next;
        });
        return api;
      },
      { initialProps: { p: program } },
    );

    const p1 = withTitle(program, 'P1');
    act(() => result.current.pushSnapshot(p1));
    program = p1;
    rerender({ p: program });

    const p2 = withTitle(program, 'P2');
    act(() => result.current.pushSnapshot(p2));
    program = p2;
    rerender({ p: program });

    act(() => result.current.undo());
    expect(program.meta.title).toBe('P1');
    rerender({ p: program });

    act(() => result.current.undo());
    expect(program.meta.title).toBe('P0');
    rerender({ p: program });

    act(() => result.current.redo());
    expect(program.meta.title).toBe('P1');
  });

  it('без истории undo/redo ничего не меняют', () => {
    const { result } = renderHook(({ p }) => useProgramUndo(p, () => undefined), {
      initialProps: { p: current },
    });

    act(() => result.current.undo());
    act(() => result.current.redo());

    expect(current.meta.title).toBe('P0');
  });

  it('одно нажатие Ctrl+Z отменяет ровно один шаг, даже если хук смонтирован дважды', () => {
    // Два инстанса — как в приложении (ProgramManagerPanel + ProgramEditorView).
    let first = withTitle(current, 'P0');
    const hookOne = renderHook(
      ({ p }) =>
        useProgramUndo(p, (next) => {
          if (next) first = next;
        }),
      {
        initialProps: { p: first },
      },
    );

    const p1 = withTitle(first, 'P1');
    act(() => hookOne.result.current.pushSnapshot(p1));
    first = p1;
    hookOne.rerender({ p: first });

    let second = first;
    const hookTwo = renderHook(
      ({ p }) =>
        useProgramUndo(p, (next) => {
          if (next) second = next;
        }),
      {
        initialProps: { p: second },
      },
    );
    const p2 = withTitle(second, 'P2');
    act(() => hookTwo.result.current.pushSnapshot(p2));

    const before = JSON.parse(localStorage.getItem(UNDO_HISTORY_KEY) || '{"past":[],"future":[]}');
    expect(before.past).toHaveLength(2);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    });

    const afterUndo = JSON.parse(localStorage.getItem(UNDO_HISTORY_KEY) || '{"past":[],"future":[]}');
    // Без WeakSet оба слушателя отменили бы по шагу и past опустел.
    expect(afterUndo.past).toHaveLength(1);
    expect(afterUndo.future).toHaveLength(1);
  });
});
