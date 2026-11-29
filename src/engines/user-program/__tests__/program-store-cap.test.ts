/**
 * Потолок 30 программ: обрезка идёт по свежести (`updatedAt`), а не по порядку
 * массива — иначе программа, открытая на 31-м месте, выбрасывалась сразу после
 * сохранения.
 *
 * Тест намеренно проверяет ГРАНИЦУ (какая именно программа вылетела): при старом
 * поведении `all.unshift(fresh)` + `slice(0,30)` в списке остаётся `old0`, и
 * проверка «old0 отсутствует» падает.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank, loadUserPrograms, saveUserProgram, trySaveUserProgram } from '../program-store';

function blank(title: string, updatedAt: string) {
  const program = createBlank('bb');
  program.meta.id = 'prog_' + title;
  program.meta.title = title;
  program.meta.updatedAt = updatedAt;
  return program;
}

describe('saveUserProgram — потолок 30', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('выбрасывает самую старую по updatedAt, сохраняя свежую', () => {
    // Уникальные даты: old0 — самая старая (2026-01-01), old29 — самая свежая.
    const old = Array.from({ length: 30 }, (_, i) =>
      blank('old' + i, `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`),
    );
    localStorage.setItem('he_user_programs', JSON.stringify(old));

    const fresh = blank('fresh', '2026-11-01T00:00:00.000Z');
    saveUserProgram(fresh);

    const titles = loadUserPrograms().map((p) => p.meta.title);
    expect(titles).toHaveLength(30);
    expect(titles).toContain('fresh');
    // Граница: самая старая запись вылетела, следующая — осталась.
    expect(titles).not.toContain('old0');
    expect(titles).toContain('old1');
  });

  it('обновление существующей программы не увеличивает список', () => {
    localStorage.setItem('he_user_programs', JSON.stringify([blank('one', '2026-11-01T00:00:00.000Z')]));
    const updated = blank('one', '2026-11-01T00:00:00.000Z');

    saveUserProgram(updated);

    const programs = loadUserPrograms();
    expect(programs).toHaveLength(1);
    expect(programs[0].meta.updatedAt).toBe('2026-11-29T12:00:00.000Z');
  });

  it('переполнение хранилища → ok:false, а не ложный успех', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });

    const result = trySaveUserProgram(blank('quota', '2026-11-29T00:00:00.000Z'));

    expect(result.ok).toBe(false);
    spy.mockRestore();
  });

  it('неверный формат → reason:invalid, в хранилище ничего не появляется', () => {
    const broken = blank('broken', '2026-11-29T00:00:00.000Z') as any;
    broken.meta.direction = 'strength';

    const result = trySaveUserProgram(broken);

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid');
    expect(result.programs).toEqual([]);
    expect(localStorage.getItem('he_user_programs')).toBeNull();
  });
});
