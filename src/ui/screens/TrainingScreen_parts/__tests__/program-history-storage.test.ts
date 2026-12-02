import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank } from '../../../../engines/user-program/program-store';
import { historyKeyFor } from '../hooks/useProgramUndo';
import { pushSnapshot } from '../hooks/program-undo-history';
import { readProgramHistory } from '../ProgramHistoryCard';
import { computeStorageUsage } from '../ProgramStorageCard';
import { loadCheckpoints, parseCheckpoint, removeCheckpoint, saveCheckpoint } from '../checkpoints';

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

  it('держится лимита 20 точек на программу, свежие первыми', () => {
    const program = createBlank('bb');
    for (let i = 0; i < 23; i += 1) {
      saveCheckpoint(program, `точка ${i}`, localStorage, new Date(2026, 0, 1, 0, i));
    }
    const points = loadCheckpoints(program.meta.id);
    expect(points).toHaveLength(20);
    expect(points[0].title).toBe('точка 22');
    expect(points.some((point) => point.title === 'точка 0')).toBe(false);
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
