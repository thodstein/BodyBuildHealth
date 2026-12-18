import { describe, expect, it } from 'vitest';
import { loadUserPrograms } from '../program-store';

const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  setItem: (key: string, value: string) => storage.set(key, value),
  getItem: (key: string) => storage.get(key) || null,
};

describe('BB UserProgram legacy migration', () => {
  it('normalizes old BB weeks and missing body fields', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([{ meta: { id: 'old', direction: 'bb' }, bb: { weeks: [{ week: 1, sessions: null }] } }]),
    );
    const programs = loadUserPrograms();
    expect(programs[0].bb?.weeks[0].phase).toBe('accumulation');
    expect(programs[0].bb?.weeks[0].deload).toBe(false);
    expect(programs[0].bb?.weeks[0].sessions).toEqual([]);
    expect(programs[0].bb?.progression.loadStrategy).toBe('double_progression');
  });

  it('drops malformed records instead of exposing them to the editor', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([
        null,
        { meta: { id: 'broken', direction: 'bb' }, bb: { weeks: null } },
        { meta: { id: 'valid', title: 'Valid', direction: 'bb', daysPerWeek: 4, weeks: 4 }, bb: { weeks: [] } },
      ]),
    );
    const programs = loadUserPrograms();
    expect(programs).toHaveLength(1);
    expect(programs[0].meta.id).toBe('valid');
  });

  it('не подставляет выдуманный RIR=2 и убирает невалидный dayOfWeek при загрузке', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([
        {
          meta: { id: 'legacy-rir', title: 'Legacy', direction: 'bb', daysPerWeek: 1, weeks: 1 },
          bb: {
            weeks: [
              {
                week: 1,
                phase: 'accumulation',
                deload: false,
                sessions: [
                  {
                    id: 's1',
                    name: 'День 1',
                    dayOfWeek: 9,
                    blocks: [
                      {
                        id: 'b1',
                        type: 'compound',
                        exerciseName: 'Жим',
                        muscle: 'chest',
                        role: 'primary',
                        sets: [{ reps: 8 }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ]),
    );
    const program = loadUserPrograms().find((p) => p.meta.id === 'legacy-rir');
    expect(program).toBeTruthy();
    const session = program!.bb!.weeks[0].sessions[0];
    expect(session.dayOfWeek).toBeUndefined();
    // RIR из файла отсутствовал — миграция не превращает «нет данных» в 2.
    expect(session.blocks[0].sets[0].rir).toBeUndefined();
    expect(session.blocks[0].sets[0].weightMode).toBe('kg');
  });
});
