/**
 * program-store: устойчивость хранилища к битым записям/повреждённому JSON и
 * нормализация дефолтов PL/BB/Hybrid, чтобы редактор не падал на минимальном JSON.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBlank,
  deleteUserProgram,
  isUserProgramShape,
  loadUserPrograms,
  trySaveUserProgram,
  validateProgram,
} from '../program-store';

const KEY = 'he_user_programs';
const BACKUP_KEY = 'he_user_programs_backup_corrupt';

beforeEach(() => {
  localStorage.clear();
});

describe('loadUserPrograms — per-record устойчивость', () => {
  it('битая запись (null в weeks) не обнуляет остальные программы', () => {
    const valid = createBlank('bb');
    valid.meta.id = 'valid_one';
    localStorage.setItem(
      KEY,
      JSON.stringify([
        {
          meta: { id: 'broken_week', title: 'Broken', direction: 'bb', daysPerWeek: 4, weeks: 1 },
          bb: { weeks: [null] },
        },
        valid,
      ]),
    );

    const programs = loadUserPrograms();

    expect(programs).toHaveLength(1);
    expect(programs[0].meta.id).toBe('valid_one');
  });

  it('запись без id/с не-массивом weeks отбрасывается, а не роняет весь список', () => {
    const valid = createBlank('arm');
    valid.meta.id = 'valid_arm';
    localStorage.setItem(
      KEY,
      JSON.stringify([
        null,
        { meta: { id: 'x', title: 'X', direction: 'bb', daysPerWeek: 4, weeks: 1 }, bb: { weeks: null } },
        { meta: { id: 'pl_bad', title: 'PL', direction: 'pl', daysPerWeek: 4, weeks: 4 } },
        { meta: { title: 'No id', direction: 'bb', daysPerWeek: 4, weeks: 1 }, bb: { weeks: [] } },
        valid,
      ]),
    );

    const programs = loadUserPrograms();

    expect(programs.map((p) => p.meta.id)).toEqual(['valid_arm']);
  });
});

describe('повреждённый сырой JSON не перезаписывается молча', () => {
  it.each(['{"not":"array"}', 'not-json{'])('нечитаемый/не-массив %s → бэкап + новая запись', (raw) => {
    localStorage.setItem(KEY, raw);
    const fresh = createBlank('bb');
    fresh.meta.id = 'fresh_after_corrupt';

    const saved = trySaveUserProgram(fresh);

    expect(saved.ok).toBe(true);
    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw);
    expect(loadUserPrograms().map((p) => p.meta.id)).toContain('fresh_after_corrupt');
  });

  it('если бэкап не удалось записать — сохранение отклонено, старые данные целы', () => {
    const raw = '{"not":"array"}';
    localStorage.setItem(KEY, raw);
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BACKUP_KEY) throw new Error('quota');
      originalSetItem(key, value);
    });

    let result;
    try {
      result = trySaveUserProgram(createBlank('bb'));
    } finally {
      spy.mockRestore();
    }

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('storage');
    expect(localStorage.getItem(KEY)).toBe(raw);
  });

  it('deleteUserProgram на повреждённом хранилище тоже бэкапит сырые данные', () => {
    const raw = 'not-json{';
    localStorage.setItem(KEY, raw);

    deleteUserProgram('any');

    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw);
  });
});

describe('минимальный PL JSON без workMax/weakPoints/notes', () => {
  const minimalPl = () => ({
    meta: { id: 'pl_minimal', title: 'Минимальная ПЛ', direction: 'pl', daysPerWeek: 3, weeks: 4 },
    pl: {
      sourceCycleId: 'cycle-01',
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
    },
  });

  it('loadUserPrograms и trySaveUserProgram добавляют дефолты, validateProgram не бросает', () => {
    const saved = trySaveUserProgram(minimalPl() as any);
    expect(saved.ok).toBe(true);

    const fromLoad = loadUserPrograms().find((p) => p.meta.id === 'pl_minimal')!;
    expect(fromLoad.pl?.workMax).toEqual({});
    expect(fromLoad.pl?.weakPoints).toEqual([]);
    expect(fromLoad.pl?.notes).toBe('');
    expect(() => validateProgram(fromLoad)).not.toThrow();
    expect(validateProgram(fromLoad).filter((issue) => issue.level === 'error')).toEqual([]);

    const savedProgram = saved.programs.find((p) => p.meta.id === 'pl_minimal')!;
    expect(savedProgram.pl?.workMax).toEqual({});
    expect(savedProgram.pl?.weakPoints).toEqual([]);
    expect(savedProgram.pl?.notes).toBe('');
  });

  it('isUserProgramShape нормализует минимальный PL и не падает на customWeeks не-массиве', () => {
    const candidate: any = minimalPl();
    expect(isUserProgramShape(candidate)).toBe(true);
    expect(candidate.pl.workMax).toEqual({});
    expect(candidate.pl.weakPoints).toEqual([]);
    expect(candidate.pl.notes).toBe('');

    const brokenCustomWeeks: any = minimalPl();
    brokenCustomWeeks.pl.customWeeks = 'bad';
    expect(isUserProgramShape(brokenCustomWeeks)).toBe(false);
  });

  it('BB/Hybrid получают отсутствующие массивы/дефолты после проверки формы', () => {
    const bb: any = {
      meta: { id: 'bb_shape', title: 'BB', direction: 'bb', daysPerWeek: 4, weeks: 1 },
      bb: { weeks: [] },
    };
    expect(isUserProgramShape(bb)).toBe(true);
    expect(bb.bb.microcycleTemplate).toEqual({ daySlots: [] });
    expect(bb.bb.volumeBudget).toEqual({});
    expect(bb.bb.constraints).toEqual({ equipment: [] });
    expect(bb.bb.progression.loadStrategy).toBe('double_progression');

    const hybrid: any = {
      meta: { id: 'hy_shape', title: 'Hybrid', direction: 'hybrid', daysPerWeek: 4, weeks: 1 },
      hybrid: { bbWeeks: [], plRef: { sessionIndices: [] } },
    };
    expect(isUserProgramShape(hybrid)).toBe(true);
    expect(hybrid.hybrid.bbWeeks).toEqual([]);
    expect(hybrid.hybrid.plRef.sessionIndices).toEqual([]);
    expect(hybrid.hybrid.notes).toBe('');
  });
});
