/**
 * Удаление программы не должно оставлять её опубликованный план в runtime.
 *
 * `PlanManagerPanel` чистит undo-историю и контрольные точки, а `he_pl_runtime`
 * и sidecar `he_pl_runtime_src` оставались: плеер/календарь продолжали показывать
 * тренировки удалённой программы. Чужой runtime трогать нельзя.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank, deleteUserProgram, loadUserPrograms, saveUserProgram } from '../program-store';
import { PL_RUNTIME_KEY } from '../../../core/pl-runtime-events';

const SRC_KEY = 'he_pl_runtime_src';
const EDITOR_HISTORY_EVENT = 'he-editor-history-changed';

function blank(title: string) {
  const program = createBlank('bb');
  program.meta.id = 'prog_' + title;
  program.meta.title = title;
  return program;
}

describe('deleteUserProgram — жизненный цикл опубликованного плана', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('чистит he_pl_runtime и he_pl_runtime_src своей программы и шлёт события', () => {
    const program = blank('mine');
    saveUserProgram(program);
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify({ days: [{ label: 'День' }] }));
    localStorage.setItem(
      SRC_KEY,
      JSON.stringify({ programId: program.meta.id, week: 1, startDate: '2026-12-01', enabled: true, token: 't' }),
    );
    const runtimeChanged = vi.fn();
    const historyChanged = vi.fn();
    window.addEventListener('he-pl-runtime-updated', runtimeChanged);
    window.addEventListener(EDITOR_HISTORY_EVENT, historyChanged);

    const left = deleteUserProgram(program.meta.id);

    expect(left).toEqual([]);
    expect(loadUserPrograms()).toEqual([]);
    expect(localStorage.getItem('he_pl_runtime')).toBeNull();
    expect(localStorage.getItem(SRC_KEY)).toBeNull();
    expect(runtimeChanged).toHaveBeenCalledTimes(1);
    expect(historyChanged).toHaveBeenCalledTimes(1);

    window.removeEventListener('he-pl-runtime-updated', runtimeChanged);
    window.removeEventListener(EDITOR_HISTORY_EVENT, historyChanged);
  });

  it('не трогает runtime другой программы', () => {
    const mine = blank('mine');
    saveUserProgram(mine);
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify({ days: [{ label: 'Другой' }] }));
    localStorage.setItem(
      SRC_KEY,
      JSON.stringify({ programId: 'prog_other', week: 2, startDate: '2026-12-08', enabled: true, token: 't' }),
    );

    deleteUserProgram(mine.meta.id);

    expect(localStorage.getItem(PL_RUNTIME_KEY)).not.toBeNull();
    expect(localStorage.getItem(SRC_KEY)).not.toBeNull();
  });

  it('если запись списка не удалась — программа остаётся, runtime не чистится', () => {
    const program = blank('quota');
    saveUserProgram(program);
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify({ days: [{ label: 'День' }] }));
    localStorage.setItem(
      SRC_KEY,
      JSON.stringify({ programId: program.meta.id, week: 1, startDate: '2026-12-01', enabled: true, token: 't' }),
    );
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });

    const left = deleteUserProgram(program.meta.id);
    spy.mockRestore();

    // Возвращается реальное персистентное состояние: программа не «удалена».
    expect(left.map((p) => p.meta.id)).toContain(program.meta.id);
    expect(localStorage.getItem(PL_RUNTIME_KEY)).not.toBeNull();
    expect(localStorage.getItem(SRC_KEY)).not.toBeNull();
  });
});
