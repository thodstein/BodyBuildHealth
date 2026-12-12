/**
 * Валидация сохранения: блок без упражнения/подходов и numeric reps=0 без AMRAP —
 * ошибки (блокируют сохранение), строковые повторы и диапазоны — допустимы.
 * `%1RM` вне 0.3…1.1 остаётся предупреждением, а не ошибкой.
 */
import { describe, expect, it, vi } from 'vitest';
import { createBlank, deleteRevision, loadUserPrograms, trySaveUserProgram, validateProgram } from '../program-store';
import type { PLExercise, UserBlock, UserProgram } from '../user-program.types';

function block(id: string, overrides: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'accessory',
    exerciseName: 'Упражнение ' + id,
    muscle: 'chest',
    role: 'accessory',
    sets: [{ reps: 10, rir: 2 }],
    ...overrides,
  };
}

function withBlocks(blocks: UserBlock[]): UserProgram {
  const program = createBlank('bb');
  program.bb!.weeks[0].sessions[0].blocks = blocks;
  return program;
}

const issuesOf = (program: UserProgram) => validateProgram(program);
const errors = (program: UserProgram) => issuesOf(program).filter((issue) => issue.level === 'error');
const codes = (program: UserProgram) => issuesOf(program).map((issue) => issue.code);

describe('validateProgram — содержимое блоков', () => {
  it('блок без exerciseName с реальной нагрузкой — error', () => {
    expect(
      errors(withBlocks([block('a', { exerciseName: '  ', sets: [{ reps: 10, rir: 2, weight: 40 }] })])).map(
        (issue) => issue.code,
      ),
    ).toContain('NO_EXERCISE_NAME');
  });

  it('блок-заготовка без имени (1 подход, без нагрузки) не блокирует сохранение', () => {
    const program = withBlocks([
      block('a', { exerciseName: '', sets: [{ reps: 8, rir: 2, weight: 0, restSec: 120 }] }),
      block('b', { exerciseName: '', sets: [{ reps: 15, rir: 4, weight: 0, restSec: 60 }] }),
    ]);
    expect(errors(program)).toEqual([]);
  });

  it('блок с 0 подходов — error', () => {
    expect(errors(withBlocks([block('a', { sets: [] })])).map((issue) => issue.code)).toContain('BLOCK_EMPTY_SETS');
  });

  it('numeric reps=0 без AMRAP — error', () => {
    expect(errors(withBlocks([block('a', { sets: [{ reps: 0, rir: 2 }] })])).map((issue) => issue.code)).toContain(
      'BLOCK_ZERO_REPS',
    );
  });

  it('строковый reps (AMRAP/диапазон) и AMRAP-сет с reps=0 допустимы', () => {
    const program = withBlocks([
      block('a', { sets: [{ reps: 'AMRAP', rir: 0 }] }),
      block('b', { sets: [{ reps: '8-10', rir: 2 }] }),
      block('c', { sets: [{ reps: 0, rir: 0, setKind: 'amrap' }] }),
    ]);
    expect(errors(program).filter((issue) => issue.code.startsWith('BLOCK_'))).toEqual([]);
  });

  it('AMRAP-строка в соседнем сете не оправдывает numeric 0: блок [AMRAP, 0] — error', () => {
    const program = withBlocks([
      block('a', {
        sets: [
          { reps: 'AMRAP', rir: 0 },
          { reps: 0, rir: 0 },
        ],
      }),
    ]);
    expect(errors(program).map((issue) => issue.code)).toContain('BLOCK_ZERO_REPS');
  });

  it('%1RM вне 0.3…1.1 — warning, а не error', () => {
    const program = withBlocks([block('a', { sets: [{ reps: 5, rir: 2, pctOf1RM: 1.5 }] })]);
    const all = issuesOf(program);
    expect(all.find((issue) => issue.code === 'PCT_RANGE')?.level).toBe('warning');
    expect(errors(program).some((issue) => issue.code === 'PCT_RANGE')).toBe(false);
  });

  it('валидные данные не получают новых ошибок', () => {
    const program = withBlocks([block('a'), block('b', { sets: [{ reps: '6-8', rir: 2, pctOf1RM: 0.8 }] })]);
    expect(errors(program)).toEqual([]);
    expect(codes(program)).not.toContain('BLOCK_EMPTY_SETS');
    expect(codes(program)).not.toContain('BLOCK_ZERO_REPS');
  });

  it('hybrid BB-блоки проверяются тем же правилом', () => {
    const program = createBlank('hybrid');
    program.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'hy-ses',
            name: 'Гибрид',
            focus: '',
            blocks: [block('hy', { sets: [] })],
          },
        ],
      },
    ];
    expect(errors(program).map((issue) => issue.code)).toContain('BLOCK_EMPTY_SETS');
  });
});

describe('validateProgram — custom ПЛ', () => {
  function plProgram(exercises: PLExercise[]): UserProgram {
    const program = createBlank('pl');
    program.meta.weeks = 1;
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [{ name: 'Присед', dayOfWeek: 0, exercises }],
      },
    ];
    return program;
  }
  const plExercise = (overrides: Partial<PLExercise> = {}): PLExercise => ({
    name: 'Присед',
    lift: 'squat',
    sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
    ...overrides,
  });

  it('пустое имя упражнения — предупреждение (runtime не теряет данные)', () => {
    const issues = validateProgram(plProgram([plExercise({ name: '  ' })]));
    expect(issues.map((issue) => issue.code)).toContain('NO_EXERCISE_NAME');
    expect(issues.find((issue) => issue.code === 'NO_EXERCISE_NAME')?.level).toBe('warning');
  });

  it('0 подходов — error', () => {
    expect(errors(plProgram([plExercise({ sets: [] })])).map((issue) => issue.code)).toContain('BLOCK_EMPTY_SETS');
  });

  it('0 повторов — error', () => {
    expect(
      errors(plProgram([plExercise({ sets: [{ pct: 0.75, reps: 0, sets: 3, rir: 2 }] })])).map((issue) => issue.code),
    ).toContain('BLOCK_ZERO_REPS');
  });

  it('валидный custom-ПЛ не получает ошибок содержимого', () => {
    expect(errors(plProgram([plExercise()])).filter((issue) => issue.code.startsWith('BLOCK_'))).toEqual([]);
    expect(errors(plProgram([plExercise()])).some((issue) => issue.code === 'NO_EXERCISE_NAME')).toBe(false);
  });
});

describe('deleteRevision', () => {
  it('удаляет ревизию и пересохраняет программу', () => {
    localStorage.clear();
    const program = createBlank('bb');
    const first = trySaveUserProgram(program, 'первая').programs[0];
    const second = trySaveUserProgram(first, 'вторая').programs.find((p) => p.meta.id === program.meta.id)!;
    expect(second.meta.revisions).toHaveLength(2);

    const updated = deleteRevision(program.meta.id, 0);

    expect(updated?.meta.revisions).toHaveLength(1);
    expect(loadUserPrograms().find((p) => p.meta.id === program.meta.id)?.meta.revisions).toHaveLength(1);
  });

  it('ошибка записи: возвращает null и не теряет ревизию', () => {
    localStorage.clear();
    const program = createBlank('bb');
    const saved = trySaveUserProgram(program, 'единственная').programs.find((p) => p.meta.id === program.meta.id)!;
    expect(saved.meta.revisions).toHaveLength(1);

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const result = deleteRevision(program.meta.id, 0);
    spy.mockRestore();

    expect(result).toBeNull();
    const stored = loadUserPrograms().find((p) => p.meta.id === program.meta.id)!;
    expect(stored.meta.revisions).toHaveLength(1);
  });
});
