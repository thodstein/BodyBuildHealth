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
  clearHistoryFuture,
  emptyHistory,
  loadHistory,
  loadHistoryTimes,
  pushSnapshot,
  pushSnapshotCurrent,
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

  it('saveHistory без pastAt не пишет поле pastAt в JSON (старый формат)', () => {
    const storage = createStorage();

    const saved = saveHistory(storage, { past: ['a'], future: [] });

    expect(saved).toEqual({ past: ['a'], future: [] });
    const raw = JSON.parse(storage.data.get(UNDO_HISTORY_KEY)!);
    expect(raw).toEqual({ past: ['a'], future: [] });
    expect('pastAt' in raw).toBe(false);
    expect(loadHistoryTimes(storage)).toEqual([null]);
  });

  it('saveHistory нормализует pastAt под длину past (недостающие → null, лишние отбрасываются)', () => {
    const storage = createStorage();
    const first = '2026-12-17T10:00:00.000Z';
    const second = '2026-12-17T10:01:00.000Z';

    saveHistory(storage, { past: ['a', 'b', 'c'], future: [] }, UNDO_HISTORY_KEY, [first]);
    expect(loadHistoryTimes(storage)).toEqual([first, null, null]);

    saveHistory(storage, { past: ['a'], future: [] }, UNDO_HISTORY_KEY, [first, second]);
    expect(loadHistoryTimes(storage)).toEqual([first]);
  });

  it('pushSnapshotCurrent пишет ISO-метку пуша, не меняя форму loadHistory', () => {
    const storage = createStorage();
    const now = '2026-12-17T10:00:00.000Z';

    pushSnapshotCurrent(storage, 'A', UNDO_HISTORY_KEY, now);

    expect(loadHistory(storage)).toEqual({ past: ['A'], future: [] });
    expect(loadHistoryTimes(storage)).toEqual([now]);
    expect(JSON.parse(storage.data.get(UNDO_HISTORY_KEY)!).pastAt).toEqual([now]);
  });

  it('pushSnapshot ставит ISO-метку времени пуша', () => {
    const storage = createStorage();

    pushSnapshot(storage, 'A', 'B');

    const times = loadHistoryTimes(storage);
    expect(times).toHaveLength(1);
    expect(typeof times[0]).toBe('string');
    expect(Number.isNaN(Date.parse(times[0] as string))).toBe(false);
  });

  it('дедуп по вершине past не перезаписывает метку уже лежащего снапшота', () => {
    const storage = createStorage();
    const first = '2026-12-17T10:00:00.000Z';
    const later = '2026-12-17T10:05:00.000Z';

    pushSnapshotCurrent(storage, 'A', UNDO_HISTORY_KEY, first);
    pushSnapshotCurrent(storage, 'A', UNDO_HISTORY_KEY, later);

    expect(loadHistory(storage).past).toEqual(['A']);
    expect(loadHistoryTimes(storage)).toEqual([first]);
  });

  it('undoStep снимает метку вместе со снапшотом, redoStep добавляет метку повторного применения', () => {
    const storage = createStorage();
    const t1 = '2026-12-17T10:00:00.000Z';
    const t2 = '2026-12-17T10:01:00.000Z';
    const t3 = '2026-12-17T10:02:00.000Z';
    pushSnapshotCurrent(storage, 'A', UNDO_HISTORY_KEY, t1);
    pushSnapshotCurrent(storage, 'B', UNDO_HISTORY_KEY, t2);
    expect(loadHistoryTimes(storage)).toEqual([t1, t2]);

    expect(undoStep(storage, 'C')).toBe('B');
    expect(loadHistory(storage).past).toEqual(['A']);
    expect(loadHistory(storage).future).toEqual(['C']);
    expect(loadHistoryTimes(storage)).toEqual([t1]);

    expect(redoStep(storage, 'B', UNDO_HISTORY_KEY, t3)).toBe('C');
    expect(loadHistory(storage).past).toEqual(['A', 'B']);
    expect(loadHistory(storage).future).toEqual([]);
    expect(loadHistoryTimes(storage)).toEqual([t1, t3]);
  });

  it('легаси-запись без pastAt: loadHistoryTimes даёт null-метки длины past, loadHistory не меняется', () => {
    const storage = createStorage();
    storage.data.set(UNDO_HISTORY_KEY, JSON.stringify({ past: ['A', 'B'], future: ['C'] }));

    expect(loadHistory(storage)).toEqual({ past: ['A', 'B'], future: ['C'] });
    expect(loadHistoryTimes(storage)).toEqual([null, null]);
  });

  it('недостающие/битые метки pastAt → null, битый JSON → []', () => {
    const storage = createStorage();
    const good = '2026-12-17T10:00:00.000Z';

    storage.data.set(
      UNDO_HISTORY_KEY,
      JSON.stringify({ past: ['A', 'B', 'C'], future: [], pastAt: [good, 42, 'not-a-date'] }),
    );
    expect(loadHistoryTimes(storage)).toEqual([good, null, null]);

    storage.data.set(UNDO_HISTORY_KEY, JSON.stringify({ past: ['A', 'B'], future: [], pastAt: [good] }));
    expect(loadHistoryTimes(storage)).toEqual([good, null]);

    storage.data.set(UNDO_HISTORY_KEY, 'not-json');
    expect(loadHistoryTimes(storage)).toEqual([]);
  });

  it('обрезка > MAX_HISTORY синхронно режет past и pastAt', () => {
    const storage = createStorage();
    for (let i = 0; i < MAX_HISTORY + 10; i += 1) {
      const now = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
      pushSnapshotCurrent(storage, `{"v":${i}}`, UNDO_HISTORY_KEY, now);
    }

    const hist = loadHistory(storage);
    const times = loadHistoryTimes(storage);
    expect(hist.past).toHaveLength(MAX_HISTORY);
    expect(hist.past[0]).toBe('{"v":10}');
    expect(times).toHaveLength(MAX_HISTORY);
    expect(times[0]).toBe(new Date(Date.UTC(2026, 0, 1, 0, 10)).toISOString());
    expect(times[MAX_HISTORY - 1]).toBe(new Date(Date.UTC(2026, 0, 1, 0, MAX_HISTORY + 9)).toISOString());
  });

  it('saveHistory при QuotaExceeded сдвигает pastAt вместе с past', () => {
    const storage = createStorage();
    const times = ['2026-12-17T10:00:00.000Z', '2026-12-17T10:01:00.000Z', '2026-12-17T10:02:00.000Z'];
    storage.failSets = 1;

    const saved = saveHistory(storage, { past: ['a', 'b', 'c'], future: [] }, UNDO_HISTORY_KEY, times);

    expect(saved.past).toEqual(['b', 'c']);
    const loadedTimes = loadHistoryTimes(storage);
    expect(loadedTimes).toEqual([times[1], times[2]]);
    expect(loadedTimes).toHaveLength(saved.past.length);
    expect(loadHistory(storage)).toEqual(saved);
  });

  it('clearHistoryFuture очищает future, сохраняя past и метки pastAt', () => {
    const storage = createStorage();
    const first = '2026-12-17T10:00:00.000Z';
    const second = '2026-12-17T10:01:00.000Z';
    storage.data.set(
      UNDO_HISTORY_KEY,
      JSON.stringify({ past: ['A', 'B'], future: ['C', 'D'], pastAt: [first, second] }),
    );

    const cleared = clearHistoryFuture(storage);
    expect(cleared).toEqual({ past: ['A', 'B'], future: [] });
    expect(loadHistory(storage)).toEqual({ past: ['A', 'B'], future: [] });
    expect(loadHistoryTimes(storage)).toEqual([first, second]);
  });

  it('clearHistoryFuture выравнивает неполные pastAt null-ами и не добавляет лишние метки', () => {
    const storage = createStorage();
    const first = '2026-12-17T10:00:00.000Z';
    storage.data.set(UNDO_HISTORY_KEY, JSON.stringify({ past: ['A', 'B', 'C'], future: ['D'], pastAt: [first] }));

    clearHistoryFuture(storage);
    expect(loadHistory(storage)).toEqual({ past: ['A', 'B', 'C'], future: [] });
    expect(loadHistoryTimes(storage)).toEqual([first, null, null]);
  });

  it('clearHistoryFuture на легаси-записи без pastAt не падает и не теряет past', () => {
    const storage = createStorage();
    storage.data.set(UNDO_HISTORY_KEY, JSON.stringify({ past: ['A'], future: ['B'] }));

    const cleared = clearHistoryFuture(storage);
    expect(cleared).toEqual({ past: ['A'], future: [] });
    expect(loadHistory(storage)).toEqual({ past: ['A'], future: [] });
    expect(loadHistoryTimes(storage)).toEqual([null]);
  });

  it('clearHistoryFuture на пустой/битой истории возвращает пустую историю', () => {
    const storage = createStorage();
    expect(clearHistoryFuture(storage)).toEqual(emptyHistory());

    storage.data.set(UNDO_HISTORY_KEY, 'not-json');
    expect(clearHistoryFuture(storage)).toEqual(emptyHistory());
  });
});
