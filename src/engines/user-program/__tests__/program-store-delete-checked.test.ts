/**
 * deleteUserProgramChecked — явный результат удаления программы: UI не должен
 * показывать «Удалено» и чистить историю/точки, если запись не легла или
 * битый raw не удалось забэкапить.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank, deleteUserProgramChecked, trySaveUserProgram } from '../program-store';

const KEY = 'he_user_programs';
const BACKUP_KEY = 'he_user_programs_backup_corrupt';

function blank(id: string, title: string) {
  const program = createBlank('bb');
  program.meta.id = id;
  program.meta.title = title;
  return program;
}

describe('deleteUserProgramChecked', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('успешное удаление: ok=true и программы без удалённой записи', () => {
    localStorage.setItem(KEY, JSON.stringify([blank('a', 'A'), blank('b', 'B')]));
    const res = deleteUserProgramChecked('a');
    expect(res.ok).toBe(true);
    expect(res.programs.map((p) => p.meta.id)).toEqual(['b']);
    expect(JSON.parse(localStorage.getItem(KEY) || '[]').map((p: { meta: { id: string } }) => p.meta.id)).toEqual([
      'b',
    ]);
  });

  it('отсутствующий id — не ошибка (удалять нечего), ok=true', () => {
    localStorage.setItem(KEY, JSON.stringify([blank('a', 'A')]));
    const res = deleteUserProgramChecked('missing');
    expect(res.ok).toBe(true);
    expect(res.programs.map((p) => p.meta.id)).toEqual(['a']);
  });

  it('битый raw + не удалось сделать бэкап → ok=false, сырой массив не тронут', () => {
    localStorage.setItem(KEY, '{oops');
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BACKUP_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });

    const res = deleteUserProgramChecked('any');

    expect(res.ok).toBe(false);
    expect(localStorage.getItem(KEY)).toBe('{oops');
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
  });

  it('ошибка записи списка → ok=false, программа остаётся в хранилище', () => {
    const saved = trySaveUserProgram(blank('keep', 'Keep'));
    expect(saved.ok).toBe(true);
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });

    const res = deleteUserProgramChecked('keep');

    expect(res.ok).toBe(false);
    expect(res.programs.map((p) => p.meta.id)).toContain('keep');
    expect(JSON.parse(localStorage.getItem(KEY) || '[]').map((p: { meta: { id: string } }) => p.meta.id)).toContain(
      'keep',
    );
  });
});
