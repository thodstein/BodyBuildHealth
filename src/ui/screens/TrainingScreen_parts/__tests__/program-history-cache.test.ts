import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank } from '../../../../engines/user-program/program-store';
import { historyKeyFor } from '../hooks/useProgramUndo';
import { pushSnapshotCurrent } from '../hooks/program-undo-history';
import { clearHistorySnapshotCacheForTests, readProgramHistory } from '../ProgramHistoryCard';

function setupHistory(count: number) {
  const program = createBlank('bb');
  const past: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const snapshot = JSON.parse(JSON.stringify(program));
    snapshot.meta.title = `Версия ${i}`;
    past.push(JSON.stringify(snapshot));
  }
  const raw = JSON.stringify({ past, future: [] });
  localStorage.setItem(historyKeyFor(program), raw);
  return { program, past, raw };
}

describe('ProgramHistoryCard — кэш разбора снапшотов', () => {
  beforeEach(() => {
    localStorage.clear();
    clearHistorySnapshotCacheForTests();
  });
  afterEach(() => {
  vi.restoreAllMocks();
});

  it('повторное чтение той же истории не парсит снапшоты заново', () => {
    const { program, past, raw } = setupHistory(5);
    const snapshotSet = new Set(past);
    const parseSpy = vi.spyOn(JSON, 'parse');
    const snapshotParses = () =>
      parseSpy.mock.calls
        .map(([arg]) => arg)
        .filter((arg): arg is string => typeof arg === 'string' && snapshotSet.has(arg));

    const first = readProgramHistory(program);
    expect(first).toHaveLength(5);
    expect(first[0].title).toBe('Версия 4');
    expect(snapshotParses()).toHaveLength(5);

    parseSpy.mockClear();
    const second = readProgramHistory(program);
    expect(second).toEqual(first);
    expect(snapshotParses()).toEqual([]);
    // Контейнер истории по-прежнему читается (только он один).
    expect(parseSpy.mock.calls.map(([arg]) => arg)).toEqual([raw]);
  });

  it('новый снапшот сверху парсится только он один', () => {
    const { program, past } = setupHistory(5);
    readProgramHistory(program);

    const nextSnapshot = JSON.parse(past[past.length - 1]);
    nextSnapshot.meta.title = 'Новая версия';
    const newJson = JSON.stringify(nextSnapshot);
    localStorage.setItem(historyKeyFor(program), JSON.stringify({ past: [...past, newJson], future: [] }));

    const snapshotSet = new Set([...past, newJson]);
    const parseSpy = vi.spyOn(JSON, 'parse');
    const items = readProgramHistory(program);
    const parsedSnapshots = parseSpy.mock.calls
      .map(([arg]) => arg)
      .filter((arg): arg is string => typeof arg === 'string' && snapshotSet.has(arg));

    expect(items).toHaveLength(6);
    expect(items[0].title).toBe('Новая версия');
    expect(parsedSnapshots).toEqual([newJson]);
  });

  it('3 пуша с разными now и одинаковым meta.updatedAt → разные at у снапшотов', () => {
    const program = createBlank('bb');
    program.meta.updatedAt = '2026-12-01T10:00:00.000Z';
    const key = historyKeyFor(program);
    const times = ['2026-12-17T10:00:00.000Z', '2026-12-17T10:01:00.000Z', '2026-12-17T10:02:00.000Z'];
    times.forEach((time, index) => {
      const snapshot = JSON.parse(JSON.stringify(program));
      snapshot.meta.title = `Правка ${index}`;
      // meta.updatedAt у всех трёх снапшотов одинаковый — как между сохранениями.
      pushSnapshotCurrent(localStorage, JSON.stringify(snapshot), key, time);
    });

    const items = readProgramHistory(program);
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.updatedAt)).toEqual([
      '2026-12-01T10:00:00.000Z',
      '2026-12-01T10:00:00.000Z',
      '2026-12-01T10:00:00.000Z',
    ]);
    expect(items.map((item) => item.at)).toEqual([times[2], times[1], times[0]]);
    expect(new Set(items.map((item) => item.at)).size).toBe(3);
  });
});
