/**
 * program-store: валидный JSON-массив с битой записью не должен молча терять
 * исходные данные при следующей перезаписи — сырой массив уходит в backup.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank, deleteRevision, deleteUserProgram, loadUserPrograms, trySaveUserProgram } from '../program-store';

const KEY = 'he_user_programs';
const BACKUP_KEY = 'he_user_programs_backup_corrupt';

function blank(id: string, title: string) {
  const program = createBlank('bb');
  program.meta.id = id;
  program.meta.title = title;
  return program;
}

describe('program-store — per-record corrupt массив бэкапится перед перезаписью', () => {
  beforeEach(() => localStorage.clear());

  it('[valid, broken] → trySaveUserProgram бэкапит сырой массив и сохраняет новую запись', () => {
    const valid = blank('valid', 'Valid');
    const raw = JSON.stringify([valid, { meta: { id: 'broken' } }]);
    localStorage.setItem(KEY, raw);

    const saved = trySaveUserProgram(blank('fresh', 'Fresh'));

    expect(saved.ok).toBe(true);
    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw);
    const ids = loadUserPrograms().map((program) => program.meta.id);
    expect(ids).toContain('fresh');
    expect(ids).toContain('valid');
    expect(ids).not.toContain('broken');
  });

  it('[valid, broken] → deleteUserProgram бэкапит сырой массив и удаляет запись', () => {
    const valid = blank('valid', 'Valid');
    const raw = JSON.stringify([valid, { meta: { id: 'broken' } }]);
    localStorage.setItem(KEY, raw);

    const left = deleteUserProgram('valid');

    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw);
    expect(left.map((program) => program.meta.id)).not.toContain('valid');
    expect(JSON.parse(localStorage.getItem(KEY) || 'null')).toEqual([]);
  });

  it('[valid, broken] → deleteRevision бэкапит сырой массив и удаляет ревизию', () => {
    const valid = blank('valid', 'Valid');
    valid.meta.revisions = [
      { ts: '2025-01-01T00:00:00.000Z', note: 'первая' },
      { ts: '2025-01-02T00:00:00.000Z', note: 'вторая' },
    ];
    const raw = JSON.stringify([valid, { meta: { id: 'broken' } }]);
    localStorage.setItem(KEY, raw);

    const updated = deleteRevision('valid', 0);

    expect(updated?.meta.revisions).toEqual([{ ts: '2025-01-02T00:00:00.000Z', note: 'вторая' }]);
    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw);
    const stored = loadUserPrograms();
    expect(stored.map((program) => program.meta.id)).toEqual(['valid']);
    expect(stored[0].meta.revisions).toHaveLength(1);
  });

  it('deleteRevision: бэкап битого raw невозможен → null и raw не изменён', () => {
    const valid = blank('valid', 'Valid');
    valid.meta.revisions = [{ ts: '2025-01-01T00:00:00.000Z', note: 'первая' }];
    const raw = JSON.stringify([valid, { meta: { id: 'broken' } }]);
    localStorage.setItem(KEY, raw);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === BACKUP_KEY) throw new Error('quota');
    });

    const result = deleteRevision('valid', 0);
    spy.mockRestore();

    expect(result).toBeNull();
    expect(localStorage.getItem(KEY)).toBe(raw);
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
  });
});

describe('deleteRevision — match по ts+note', () => {
  beforeEach(() => localStorage.clear());

  it('находит нужную ревизию при другом индексе', () => {
    const program = blank('prog', 'Prog');
    program.meta.revisions = [
      { ts: 't1', note: 'a' },
      { ts: 't2', note: 'b' },
      { ts: 't3', note: 'c' },
    ];
    localStorage.setItem(KEY, JSON.stringify([program]));

    const updated = deleteRevision('prog', 0, { ts: 't2', note: 'b' });

    expect(updated?.meta.revisions).toEqual([
      { ts: 't1', note: 'a' },
      { ts: 't3', note: 'c' },
    ]);
    expect(loadUserPrograms()[0]!.meta.revisions!.map((rev) => rev.note)).toEqual(['a', 'c']);
  });

  it('совпадение не найдено → null и хранилище не тронуто', () => {
    const program = blank('prog', 'Prog');
    program.meta.revisions = [
      { ts: 't1', note: 'a' },
      { ts: 't2', note: 'b' },
    ];
    const raw = JSON.stringify([program]);
    localStorage.setItem(KEY, raw);

    const result = deleteRevision('prog', 0, { ts: 't2', note: 'other' });

    expect(result).toBeNull();
    expect(localStorage.getItem(KEY)).toBe(raw);
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')[0].meta.revisions).toHaveLength(2);
  });
});

describe('program-store — вытеснение при лимите 30 (evictedIds)', () => {
  beforeEach(() => localStorage.clear());

  it('31-я программа вытесняет самую старую по updatedAt и сообщает её id', () => {
    const seeded = Array.from({ length: 30 }, (_, index) => {
      const program = blank(`old_${index}`, `Old ${index}`);
      program.meta.updatedAt = new Date(Date.UTC(2025, 0, 1 + index)).toISOString();
      return program;
    });
    localStorage.setItem(KEY, JSON.stringify(seeded));

    const saved = trySaveUserProgram(blank('fresh', 'Fresh'));

    expect(saved.ok).toBe(true);
    expect(saved.evictedIds).toEqual(['old_0']);
    expect(saved.evictedIds).not.toContain('fresh');
    expect(saved.programs).toHaveLength(30);
    expect(saved.programs.map((program) => program.meta.id)).toContain('fresh');
    expect(saved.programs.map((program) => program.meta.id)).not.toContain('old_0');
    expect(loadUserPrograms().map((program) => program.meta.id)).not.toContain('old_0');
  });

  it('при ≤30 программах evictedIds отсутствует', () => {
    const saved = trySaveUserProgram(blank('fresh', 'Fresh'));
    expect(saved.ok).toBe(true);
    expect(saved.evictedIds).toBeUndefined();
    expect('evictedIds' in saved).toBe(false);

    localStorage.setItem(KEY, JSON.stringify([blank('a', 'A'), blank('b', 'B')]));
    const second = trySaveUserProgram(blank('c', 'C'));
    expect(second.ok).toBe(true);
    expect(second.evictedIds).toBeUndefined();
    expect('evictedIds' in second).toBe(false);
  });
});
