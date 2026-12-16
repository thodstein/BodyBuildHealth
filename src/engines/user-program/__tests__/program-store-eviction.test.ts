/**
 * trySaveUserProgram: свежесохранённая программа не вытесняет сама себя,
 * даже если у всех 30 сохранённых updatedAt в будущем.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank, loadUserPrograms, trySaveUserProgram } from '../program-store';

const KEY = 'he_user_programs';

function blank(id: string, title: string, updatedAt: string) {
  const program = createBlank('bb');
  program.meta.id = id;
  program.meta.title = title;
  program.meta.updatedAt = updatedAt;
  return program;
}

describe('trySaveUserProgram — fresh не вытесняется будущими updatedAt', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('30 программ с updatedAt в 2099 + сохранение свежей → fresh остаётся, вытесняется одна будущая', () => {
    const future = Array.from({ length: 30 }, (_, index) =>
      blank(`future_${index}`, `Future ${index}`, '2099-01-01T00:00:00.000Z'),
    );
    localStorage.setItem(KEY, JSON.stringify(future));

    const saved = trySaveUserProgram(blank('fresh', 'Fresh', '2026-12-17T12:00:00.000Z'));

    expect(saved.ok).toBe(true);
    expect(saved.programs).toHaveLength(30);
    expect(saved.programs.map((program) => program.meta.id)).toContain('fresh');
    expect(saved.evictedIds).toHaveLength(1);
    expect(saved.evictedIds).not.toContain('fresh');
    expect(saved.evictedIds![0]).toMatch(/^future_\d+$/);

    const storedIds = loadUserPrograms().map((program) => program.meta.id);
    expect(storedIds).toContain('fresh');
    expect(storedIds).toHaveLength(30);
    expect(storedIds).not.toContain(saved.evictedIds![0]);
  });
});
