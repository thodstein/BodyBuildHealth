/**
 * program-store: валидный JSON-массив с битой записью не должен молча терять
 * исходные данные при следующей перезаписи — сырой массив уходит в backup.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank, deleteUserProgram, loadUserPrograms, trySaveUserProgram } from '../program-store';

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
});
