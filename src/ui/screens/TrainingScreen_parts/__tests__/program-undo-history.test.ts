/**
 * Тесты чистой логики Undo/Redo (program-undo-history) на фейковом хранилище.
 *
 * Главный регресс — двойной пуш одного действия разными слоями UI
 * (ProgramManagerPanel + ProgramEditorView): в past должен остаться один снапшот,
 * иначе Ctrl+Z приходится жать дважды.
 */
import { describe, it, expect } from 'vitest';
import {
  MAX_HISTORY,
  UNDO_HISTORY_KEY,
  emptyHistory,
  loadHistory,
  pushSnapshot,
  redoStep,
  saveHistory,
  undoStep,
} from '../hooks/program-undo-history';
import type { HistoryStorage } from '../hooks/program-undo-history';

interface FakeStorage extends HistoryStorage {
  data: Map<string, string>;
  /** Сколько вызовов setItem было (для проверки повтора после квоты). */
  setCalls: number;
  /** Сколько следующих setItem должны бросить ошибку квоты. */
  failSets: number;
}

function createStorage(): FakeStorage {
  const storage: FakeStorage = {
    data: new Map<string, string>(),
    setCalls: 0,
    failSets: 0,
    getItem(key) {
      return storage.data.has(key) ? storage.data.get(key)! : null;
    },
    setItem(key, value) {
      storage.setCalls++;
      if (storage.failSets > 0) {
        storage.failSets--;
        throw new Error('QuotaExceededError');
      }
      storage.data.set(key, value);
    },
    removeItem(key) {
      storage.data.delete(key);
    },
  };
  return storage;
}

describe('program-undo-history', () => {
  it('один пуш сохраняет состояние ДО изменения', () => {
    const storage = createStorage();
    pushSnapshot(storage, 'before', 'after');

    const hist = loadHistory(storage);
    expect(hist.past).toEqual(['before']);
    expect(hist.future).toEqual([]);
  });

  it('двойной пуш одного действия (два слоя UI) даёт один снапшот', () => {
    const storage = createStorage();
    // ProgramManagerPanel.onEditChange и ProgramEditorView.onChangeWithUndo
    pushSnapshot(storage, 'before', 'after');
    pushSnapshot(storage, 'before', 'after');

    expect(loadHistory(storage).past).toEqual(['before']);
    // Один Ctrl+Z отменяет изменение целиком.
    expect(undoStep(storage, 'after')).toBe('before');
  });

  it('пуш без изменений (current === next) ничего не пишет', () => {
    const storage = createStorage();
    pushSnapshot(storage, 'same', 'same');

    expect(loadHistory(storage)).toEqual(emptyHistory());
  });

  it('разные состояния подряд пушатся (дедупликация не съедает реальные шаги)', () => {
    const storage = createStorage();
    pushSnapshot(storage, 'A', 'B');
    pushSnapshot(storage, 'B', 'C');

    expect(loadHistory(storage).past).toEqual(['A', 'B']);
  });

  it('undoStep возвращает «до» и переносит текущее в future; без истории → null', () => {
    const storage = createStorage();
    pushSnapshot(storage, 'A', 'B');

    expect(undoStep(storage, 'B')).toBe('A');
    const hist = loadHistory(storage);
    expect(hist.past).toEqual([]);
    expect(hist.future).toEqual(['B']);

    expect(undoStep(storage, 'A')).toBeNull();
    expect(loadHistory(storage)).toEqual(hist);
  });

  it('redoStep возвращает отменённое состояние', () => {
    const storage = createStorage();
    pushSnapshot(storage, 'A', 'B');
    undoStep(storage, 'B');

    expect(redoStep(storage, 'A')).toBe('B');
    const hist = loadHistory(storage);
    expect(hist.past).toEqual(['A']);
    expect(hist.future).toEqual([]);
  });

  it('новый пуш после undo очищает future', () => {
    const storage = createStorage();
    pushSnapshot(storage, 'A', 'B');
    undoStep(storage, 'B');

    pushSnapshot(storage, 'A', 'C');
    const hist = loadHistory(storage);
    expect(hist.past).toEqual(['A']);
    expect(hist.future).toEqual([]);
  });

  it('лимит истории: 60 пушей → past ≤ MAX_HISTORY, старые отброшены', () => {
    const storage = createStorage();
    for (let i = 0; i < 60; i++) {
      pushSnapshot(storage, `{"v":${i}}`, `{"v":${i + 1}}`);
    }

    const hist = loadHistory(storage);
    expect(hist.past.length).toBeLessThanOrEqual(MAX_HISTORY);
    expect(hist.past).toHaveLength(MAX_HISTORY);
    expect(hist.past[hist.past.length - 1]).toBe('{"v":59}');
    expect(hist.past[0]).toBe('{"v":10}');
  });

  it('битые данные в хранилище → пустая история', () => {
    const storage = createStorage();
    storage.data.set(UNDO_HISTORY_KEY, 'not-json');
    expect(loadHistory(storage)).toEqual({ past: [], future: [] });

    storage.data.set(UNDO_HISTORY_KEY, JSON.stringify({ past: 'not-array', future: [] }));
    expect(loadHistory(storage)).toEqual(emptyHistory());

    storage.data.set(UNDO_HISTORY_KEY, JSON.stringify({ past: [], future: 42 }));
    expect(loadHistory(storage)).toEqual(emptyHistory());
  });

  it('saveHistory при разовой ошибке квоты обрезает историю, но не теряет её всю', () => {
    const storage = createStorage();
    storage.failSets = 1;

    const saved = saveHistory(storage, { past: ['a', 'b', 'c'], future: [] });

    expect(storage.setCalls).toBe(2);
    expect(saved.past).toEqual(['b', 'c']);
    expect(loadHistory(storage)).toEqual(saved);
  });
});
