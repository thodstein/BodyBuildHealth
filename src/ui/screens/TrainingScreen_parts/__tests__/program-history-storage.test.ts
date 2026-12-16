import { beforeEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { createBlank } from '../../../../engines/user-program/program-store';
import { historyKeyFor } from '../hooks/useProgramUndo';
import {
  MAX_HISTORY,
  loadHistory,
  loadHistoryTimes,
  pushSnapshot,
  pushSnapshotCurrent,
} from '../hooks/program-undo-history';
import { ProgramHistoryCard, parseHistorySnapshot, readProgramHistory } from '../ProgramHistoryCard';
import { computeStorageUsage } from '../ProgramStorageCard';
import {
  CHECKPOINTS_KEY,
  MAX_CHECKPOINT_BYTES,
  loadCheckpoints,
  loadCheckpointsWithMeta,
  parseCheckpoint,
  removeCheckpoint,
  saveCheckpoint,
  type ProgramCheckpoint,
} from '../checkpoints';

function makePoint(programId: string, index: number, json = '{}'): ProgramCheckpoint {
  return {
    id: `cp_${index}`,
    programId,
    title: `точка ${index}`,
    at: new Date(2026, 0, 1, 0, index).toISOString(),
    weeks: 1,
    sessions: 1,
    json,
  };
}

describe('ProgramHistoryCard — чтение снапшотов', () => {
  beforeEach(() => localStorage.clear());

  it('возвращает сохранённый снапшот с неделями/сессиями', () => {
    const program = createBlank('bb');
    program.meta.title = 'История';
    program.meta.updatedAt = '2026-12-01T10:00:00.000Z';
    program.bb!.weeks[0].sessions[0].blocks = [];
    const next = { ...program, meta: { ...program.meta, title: 'После правки' } };

    pushSnapshot(localStorage, JSON.stringify(program), JSON.stringify(next), historyKeyFor(program));

    const items = readProgramHistory(program);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('История');
    expect(items[0].weeks).toBe(program.bb!.weeks.length);
    expect(items[0].sessions).toBe(program.bb!.weeks.reduce((sum, w) => sum + w.sessions.length, 0));
    expect(JSON.parse(items[0].json).meta.title).toBe('История');
  });

  it('битый снапшот не ломает чтение', () => {
    const program = createBlank('bb');
    localStorage.setItem(historyKeyFor(program), JSON.stringify({ past: ['not json'], future: [] }));
    expect(readProgramHistory(program)).toEqual([]);
  });

  it('снапшот не-UserProgram не показывается и не восстанавливается', () => {
    const program = createBlank('bb');
    const broken = JSON.stringify({ meta: { id: 'x', title: 'битая' } });
    localStorage.setItem(historyKeyFor(program), JSON.stringify({ past: [broken], future: [] }));

    expect(readProgramHistory(program)).toEqual([]);
    expect(parseHistorySnapshot(broken)).toBeNull();
    expect(parseHistorySnapshot('{oops')).toBeNull();
  });

  it('показывает до 50 снапшотов (как MAX_HISTORY)', () => {
    const program = createBlank('bb');
    const past: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      const snapshot = JSON.parse(JSON.stringify(program));
      snapshot.meta.title = `Версия ${i}`;
      past.push(JSON.stringify(snapshot));
    }
    localStorage.setItem(historyKeyFor(program), JSON.stringify({ past, future: [] }));

    const items = readProgramHistory(program);
    expect(items).toHaveLength(MAX_HISTORY);
    expect(items[0].title).toBe('Версия 59');
    expect(items[MAX_HISTORY - 1].title).toBe('Версия 10');
  });

  it('at берётся из метки времени пуша (pastAt), а не из meta.updatedAt', () => {
    const program = createBlank('bb');
    program.meta.title = 'Версия';
    program.meta.updatedAt = '2026-12-01T10:00:00.000Z';
    const key = historyKeyFor(program);
    const now = '2026-12-17T10:00:00.000Z';

    pushSnapshotCurrent(localStorage, JSON.stringify(program), key, now);

    const items = readProgramHistory(program);
    expect(items).toHaveLength(1);
    expect(items[0].at).toBe(now);
    expect(items[0].updatedAt).toBe('2026-12-01T10:00:00.000Z');
  });

  it('легаси-запись без pastAt → at === null, loadHistory не изменился', () => {
    const program = createBlank('bb');
    program.meta.title = 'Старая версия';
    program.meta.updatedAt = '2026-12-01T10:00:00.000Z';
    const key = historyKeyFor(program);
    const json = JSON.stringify(program);
    localStorage.setItem(key, JSON.stringify({ past: [json], future: [] }));

    const items = readProgramHistory(program);
    expect(items).toHaveLength(1);
    expect(items[0].at).toBeNull();
    expect(items[0].updatedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(loadHistoryTimes(localStorage, key)).toEqual([null]);
    expect(loadHistory(localStorage, key)).toEqual({ past: [json], future: [] });
  });

  it('элементы идут свежими первыми, at выровнен по индексам past', () => {
    const program = createBlank('bb');
    const key = historyKeyFor(program);
    const times = ['2026-12-17T10:00:00.000Z', '2026-12-17T10:05:00.000Z', '2026-12-17T11:30:00.000Z'];
    times.forEach((time, index) => {
      const snapshot = JSON.parse(JSON.stringify(program));
      snapshot.meta.title = `Версия ${index}`;
      pushSnapshotCurrent(localStorage, JSON.stringify(snapshot), key, time);
    });

    const items = readProgramHistory(program);
    expect(items.map((item) => item.title)).toEqual(['Версия 2', 'Версия 1', 'Версия 0']);
    expect(items.map((item) => item.at)).toEqual([times[2], times[1], times[0]]);
    expect(items.map((item) => item.index)).toEqual([2, 1, 0]);
  });

  it('недостающие/битые метки pastAt → at === null без сдвига индексов', () => {
    const program = createBlank('bb');
    program.meta.title = 'Версия 0';
    const key = historyKeyFor(program);
    const second = JSON.parse(JSON.stringify(program));
    second.meta.title = 'Версия 1';
    const firstAt = '2026-12-17T10:00:00.000Z';
    localStorage.setItem(
      key,
      JSON.stringify({
        past: [JSON.stringify(program), JSON.stringify(second)],
        future: [],
        pastAt: [firstAt, 'not-a-date'],
      }),
    );

    const items = readProgramHistory(program);
    expect(items.map((item) => item.title)).toEqual(['Версия 1', 'Версия 0']);
    expect(items.map((item) => item.at)).toEqual([null, firstAt]);
  });

  it('карточка показывает разные даты правок из at, а не одинаковый meta.updatedAt', () => {
    const program = createBlank('bb');
    program.meta.title = 'Общая';
    program.meta.updatedAt = '2026-12-01T10:00:00.000Z';
    const key = historyKeyFor(program);
    const times = ['2026-12-17T10:00:00.000Z', '2026-12-17T11:00:00.000Z', '2026-12-17T12:00:00.000Z'];
    times.forEach((time, index) => {
      const snapshot = JSON.parse(JSON.stringify(program));
      snapshot.meta.title = `Версия ${index}`;
      pushSnapshotCurrent(localStorage, JSON.stringify(snapshot), key, time);
    });

    const { container } = render(createElement(ProgramHistoryCard, { program, onRestore: () => undefined }));
    const labels = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[aria-label^="Восстановить версию от"]'),
    ).map((button) => button.getAttribute('aria-label'));
    expect(labels).toHaveLength(3);
    expect(new Set(labels).size).toBe(3);
    const legacyDate = new Date(program.meta.updatedAt).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    expect(labels.some((label) => label?.includes(legacyDate))).toBe(false);
  });
});

describe('ProgramStorageCard — расчёт', () => {
  it('считает программы и байты localStorage', () => {
    const program = createBlank('bb');
    const fake = {
      length: 2,
      key: (index: number) => (index === 0 ? 'he_user_programs' : index === 1 ? 'other' : null),
      getItem: (key: string) => (key === 'he_user_programs' ? JSON.stringify([program]) : 'value'),
    } as unknown as Storage;

    const usage = computeStorageUsage([program], fake);
    expect(usage.programs).toBe(1);
    expect(usage.maxPrograms).toBe(30);
    expect(usage.programBytes).toBeGreaterThan(0);
    expect(usage.totalBytes).toBeGreaterThan(usage.programBytes - 1);
  });
});

describe('checkpoints — именованные контрольные точки', () => {
  beforeEach(() => localStorage.clear());

  it('сохраняет точку и возвращает полный снапшот', () => {
    const program = createBlank('bb');
    program.meta.title = 'База';
    const result = saveCheckpoint(program, '  перед делодом  ', localStorage, new Date('2026-12-01T10:00:00Z'));

    expect(result.ok).toBe(true);
    const points = loadCheckpoints(program.meta.id);
    expect(points).toHaveLength(1);
    expect(points[0].title).toBe('перед делодом');
    expect(points[0].weeks).toBe(program.bb!.weeks.length);
    expect(parseCheckpoint(points[0])?.meta.title).toBe('База');
  });

  it('держит лимит 20 точек на программу, свежие первыми', () => {
    const program = createBlank('bb');
    for (let i = 0; i < 23; i += 1) {
      saveCheckpoint(program, `точка ${i}`, localStorage, new Date(2026, 0, 1, 0, i));
    }
    const points = loadCheckpoints(program.meta.id);
    expect(points).toHaveLength(20);
    expect(points[0].title).toBe('точка 22');
    expect(points.some((point) => point.title === 'точка 0')).toBe(false);
  });

  it('бюджет 1 МБ считается в UTF-16 байтах: старые точки удаляются, dropped сообщает', () => {
    const program = createBlank('bb');
    program.meta.title = 'x'.repeat(120_000);
    let last: ReturnType<typeof saveCheckpoint> | null = null;
    for (let i = 0; i < 5; i += 1) {
      last = saveCheckpoint(program, `точка ${i}`, localStorage, new Date(2026, 0, 1, 0, i));
      expect(last.ok).toBe(true);
    }
    const raw = localStorage.getItem(CHECKPOINTS_KEY)!;
    expect(raw.length * 2).toBeLessThanOrEqual(MAX_CHECKPOINT_BYTES);
    expect(last!.dropped).toBeGreaterThan(0);
    expect(loadCheckpoints(program.meta.id)[0].title).toBe('точка 4');
  });

  it('loadCheckpoints обрезает >20 точек на программу и сообщает dropped', () => {
    const program = createBlank('bb');
    localStorage.setItem(
      CHECKPOINTS_KEY,
      JSON.stringify(Array.from({ length: 25 }, (_, i) => makePoint(program.meta.id, i))),
    );

    const loaded = loadCheckpointsWithMeta(program.meta.id);
    expect(loaded.points).toHaveLength(20);
    expect(loaded.dropped).toBe(5);
    expect(loaded.points[0].title).toBe('точка 24');
    expect(loadCheckpoints(program.meta.id)).toHaveLength(20);
  });

  it('loadCheckpoints обрезает точки сверх 1 МБ UTF-16 и сообщает dropped', () => {
    const program = createBlank('bb');
    const huge = JSON.stringify({ ...program, meta: { ...program.meta, title: 'x'.repeat(40_000) } });
    localStorage.setItem(
      CHECKPOINTS_KEY,
      JSON.stringify(Array.from({ length: 20 }, (_, i) => makePoint(program.meta.id, i, huge))),
    );

    const loaded = loadCheckpointsWithMeta(program.meta.id);
    expect(loaded.points.length).toBeLessThan(20);
    expect(loaded.dropped).toBe(20 - loaded.points.length);
    expect(JSON.stringify(loaded.points).length * 2).toBeLessThanOrEqual(MAX_CHECKPOINT_BYTES);
  });

  it('пустое имя и недоступное хранилище — честная ошибка', () => {
    const program = createBlank('bb');
    expect(saveCheckpoint(program, '   ').error).toBe('empty');
    const broken: { getItem(): string | null; setItem(): void } = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(saveCheckpoint(program, 'точка', broken).error).toBe('storage');
  });

  it('удаляет только выбранную точку и не смешивает программы', () => {
    const first = createBlank('bb');
    const second = createBlank('bb');
    const a = saveCheckpoint(first, 'A', localStorage);
    const b = saveCheckpoint(second, 'B', localStorage);

    expect(loadCheckpoints(first.meta.id).map((point) => point.title)).toEqual(['A']);
    expect(removeCheckpoint(a.checkpoint!.id)).toBe(true);
    expect(loadCheckpoints(first.meta.id)).toEqual([]);
    expect(loadCheckpoints(second.meta.id).map((point) => point.title)).toEqual(['B']);
    expect(removeCheckpoint(b.checkpoint!.id)).toBe(true);
  });

  it('битая запись не ломает чтение', () => {
    const program = createBlank('bb');
    localStorage.setItem('he_planner_checkpoints', '{"not":"array"}');
    expect(loadCheckpoints(program.meta.id)).toEqual([]);
    expect(
      parseCheckpoint({ id: 'x', programId: 'p', title: 't', at: '', weeks: 0, sessions: 0, json: '{' }),
    ).toBeNull();
  });
});
