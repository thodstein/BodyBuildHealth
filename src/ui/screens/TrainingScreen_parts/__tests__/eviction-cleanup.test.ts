/**
 * eviction-cleanup.test.ts — уборка сирот вытесненных программ (лимит 30).
 *
 * `trySaveUserProgram` возвращает `evictedIds`, но история правок
 * (`he_editor_history:<id>`) и контрольные точки вытесненной программы иначе
 * остаются в localStorage сиротами и занимают квоту.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupEvictedPrograms, evictedNote } from '../eviction-cleanup';
import { clearHistoryFor, UNDO_HISTORY_KEY } from '../hooks/program-undo-history';
import { CHECKPOINTS_KEY, loadCheckpoints, saveCheckpoint } from '../checkpoints';
import { createBlank } from '../../../../engines/user-program/program-store';
import { PL_RUNTIME_EVENT, PL_RUNTIME_KEY } from '../../../../core/pl-runtime-events';

const PL_RUNTIME_SRC_KEY = 'he_pl_runtime_src';

describe('eviction-cleanup', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
  vi.restoreAllMocks();
});

  it('удаляет историю правок и контрольные точки вытесненных программ', () => {
    const evicted = createBlank('bb');
    evicted.meta.id = 'prog_evicted';
    const alive = createBlank('bb');
    alive.meta.id = 'prog_alive';

    const historyKey = `${UNDO_HISTORY_KEY}:${evicted.meta.id}`;
    localStorage.setItem(historyKey, JSON.stringify({ past: ['{"meta":{"id":"prog_evicted"}}'], future: [] }));
    localStorage.setItem(`${UNDO_HISTORY_KEY}:${alive.meta.id}`, JSON.stringify({ past: ['{}'], future: [] }));
    expect(saveCheckpoint(evicted, 'точка', localStorage).ok).toBe(true);
    expect(saveCheckpoint(alive, 'точка', localStorage).ok).toBe(true);

    const result = cleanupEvictedPrograms([evicted.meta.id]);

    expect(result.cleaned).toBe(1);
    expect(result.removedCheckpoints).toBe(1);
    expect(localStorage.getItem(historyKey)).toBeNull();
    expect(localStorage.getItem(`${UNDO_HISTORY_KEY}:${alive.meta.id}`)).not.toBeNull();
    expect(loadCheckpoints(evicted.meta.id)).toEqual([]);
    expect(loadCheckpoints(alive.meta.id)).toHaveLength(1);
    // Формат хранилища точек остался валидным JSON-массивом.
    expect(Array.isArray(JSON.parse(localStorage.getItem(CHECKPOINTS_KEY) || '[]'))).toBe(true);
  });

  it('пустой/битый список id — no-op без исключений', () => {
    expect(cleanupEvictedPrograms([])).toEqual({ cleaned: 0, removedCheckpoints: 0, removedRuntime: false });
    expect(cleanupEvictedPrograms(undefined)).toEqual({ cleaned: 0, removedCheckpoints: 0, removedRuntime: false });
    expect(cleanupEvictedPrograms(['', null as unknown as string, 'x']).cleaned).toBe(1);
  });

  it('cleaned не врёт: если история не удалилась (хранилище бросает) — cleaned 0', () => {
    const historyKey = `${UNDO_HISTORY_KEY}:stuck`;
    localStorage.setItem(historyKey, JSON.stringify({ past: ['{}'], future: [] }));
    const realRemoveItem = localStorage.removeItem.bind(localStorage);
    vi.spyOn(localStorage, 'removeItem').mockImplementation((key: string) => {
      if (key === historyKey) throw new DOMException('blocked', 'SecurityError');
      realRemoveItem(key);
    });

    const result = cleanupEvictedPrograms(['stuck']);

    expect(result.cleaned).toBe(0);
    expect(localStorage.getItem(historyKey)).not.toBeNull();
  });

  it('опубликованный runtime очищается для совпавшего programId', () => {
    localStorage.setItem(PL_RUNTIME_SRC_KEY, JSON.stringify({ programId: 'prog_evicted' }));
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify({ days: [{ label: 'День 1' }] }));
    const listener = vi.fn();
    window.addEventListener(PL_RUNTIME_EVENT, listener);

    const result = cleanupEvictedPrograms(['prog_evicted']);

    window.removeEventListener(PL_RUNTIME_EVENT, listener);
    expect(result.removedRuntime).toBe(true);
    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBeNull();
    expect(localStorage.getItem(PL_RUNTIME_KEY)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('опубликованный runtime чужой программы не трогается', () => {
    localStorage.setItem(PL_RUNTIME_SRC_KEY, JSON.stringify({ programId: 'prog_alive' }));
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify({ days: [{ label: 'День 1' }] }));
    const listener = vi.fn();
    window.addEventListener(PL_RUNTIME_EVENT, listener);

    const result = cleanupEvictedPrograms(['prog_evicted']);

    window.removeEventListener(PL_RUNTIME_EVENT, listener);
    expect(result.removedRuntime).toBe(false);
    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).not.toBeNull();
    expect(localStorage.getItem(PL_RUNTIME_KEY)).not.toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it('evictedNote: пусто без вытеснения, с числом — честная приписка', () => {
    expect(evictedNote([])).toBe('');
    expect(evictedNote(undefined)).toBe('');
    expect(evictedNote(['a', 'a', 'b'])).toContain('2');
    expect(evictedNote(['a'])).toContain('лимита 30');
    // Дубликаты id не удваивают счётчик.
    expect(evictedNote(['a', 'a'])).toContain(': 1');
  });

  it('clearHistoryFor убирает только ключ своей программы', () => {
    localStorage.setItem(`${UNDO_HISTORY_KEY}:one`, '{"past":[],"future":[]}');
    localStorage.setItem(`${UNDO_HISTORY_KEY}:two`, '{"past":[],"future":[]}');
    clearHistoryFor('one', localStorage);
    expect(localStorage.getItem(`${UNDO_HISTORY_KEY}:one`)).toBeNull();
    expect(localStorage.getItem(`${UNDO_HISTORY_KEY}:two`)).not.toBeNull();
  });
});
