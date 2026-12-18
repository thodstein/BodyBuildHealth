/**
 * validateProgram: гэпы валидации — нулевые/битые повторы (0/null/''/NaN/отрицательные),
 * нумерация недель 1..N без дублей/пропусков и лимит 7 сессий в неделе.
 */
import { describe, expect, it } from 'vitest';
import { createBlank, validateProgram } from '../program-store';
import type { PLExercise, UserBlock, UserProgram } from '../user-program.types';

function block(id: string, overrides: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'accessory',
    exerciseName: 'Упражнение ' + id,
    muscle: 'chest',
    role: 'accessory',
    sets: [{ reps: 8, rir: 2 }],
    ...overrides,
  };
}

function withBlocks(blocks: UserBlock[]): UserProgram {
  const program = createBlank('bb');
  program.bb!.weeks[0].sessions[0].blocks = blocks;
  return program;
}

const errors = (program: UserProgram) => validateProgram(program).filter((issue) => issue.level === 'error');
const codes = (program: UserProgram) => validateProgram(program).map((issue) => issue.code);

function plProgram(exercises: PLExercise[]): UserProgram {
  const program = createBlank('pl');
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

describe('validateProgram: повторы (0/null/пусто/NaN/отрицательные)', () => {
  it.each([null, '', Number.NaN, -3, '0', 'NaN'])(
    'невалидные повторы %s без AMRAP → ошибка BLOCK_ZERO_REPS',
    (reps) => {
      const program = withBlocks([block('a', { sets: [{ reps: reps as any, rir: 2 }] })]);
      expect(errors(program).map((issue) => issue.code)).toContain('BLOCK_ZERO_REPS');
    },
  );

  it('строковые AMRAP/диапазоны/схемы допустимы', () => {
    const program = withBlocks([
      block('a', { sets: [{ reps: 'AMRAP', rir: 0 }] }),
      block('b', { sets: [{ reps: '8-10', rir: 2 }] }),
      block('c', { sets: [{ reps: '5/3/1', rir: 2 }] }),
      block('d', { sets: [{ reps: '12/leg', rir: 2 }] }),
    ]);
    expect(errors(program).filter((issue) => issue.code === 'BLOCK_ZERO_REPS')).toEqual([]);
  });

  it('ПЛ: reps 0/null/NaN/отрицательные → ошибка BLOCK_ZERO_REPS', () => {
    for (const reps of [0, null, Number.NaN, -2]) {
      const program = plProgram([
        {
          name: 'Присед',
          lift: 'squat',
          sets: [{ pct: 0.75, reps: reps as any, sets: 3, rir: 2 }],
        },
      ]);
      expect(errors(program).map((issue) => issue.code)).toContain('BLOCK_ZERO_REPS');
    }
  });
});

describe('validateProgram: нумерация недель и лимит сессий', () => {
  it('дубль номера недели → warning WEEK_NUMBERS', () => {
    const program = createBlank('bb');
    program.meta.weeks = 2;
    const first = program.bb!.weeks[0];
    program.bb!.weeks = [first, { ...first, week: 1, sessions: first.sessions.map((s) => ({ ...s })) }];

    const issues = validateProgram(program);
    const issue = issues.find((i) => i.code === 'WEEK_NUMBERS');
    expect(issue).toBeTruthy();
    expect(issue?.level).toBe('warning');
  });

  it('пропуск номера недели (1,3) → warning WEEK_NUMBERS', () => {
    const program = createBlank('bb');
    program.meta.weeks = 2;
    const first = program.bb!.weeks[0];
    program.bb!.weeks = [first, { ...first, week: 3, sessions: first.sessions.map((s) => ({ ...s })) }];

    expect(codes(program)).toContain('WEEK_NUMBERS');
  });

  it('>7 сессий в неделе → warning WEEK_TOO_MANY_SESSIONS (bb/arm/combat)', () => {
    for (const direction of ['bb', 'arm', 'combat'] as const) {
      const program = createBlank(direction);
      const body = direction === 'bb' ? program.bb! : direction === 'arm' ? program.arm! : program.combat!;
      const template = body.weeks[0].sessions[0];
      body.weeks[0].sessions = Array.from({ length: 8 }, (_, index) => ({
        ...template,
        id: `s${index}`,
        name: `День ${index + 1}`,
      }));

      const issues = validateProgram(program);
      expect(
        issues.some((issue) => issue.code === 'WEEK_TOO_MANY_SESSIONS'),
        `${direction}: ожидался WEEK_TOO_MANY_SESSIONS`,
      ).toBe(true);
    }
  });
});

describe('validateProgram: протухший sourceCycleId у ПЛ', () => {
  it('stale-цикл + customWeeks → проверяется содержимое customWeeks (BLOCK_ZERO_REPS), а не NO_CYCLE', () => {
    const program = plProgram([{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 0, sets: 3, rir: 2 }] }]);
    program.pl!.sourceCycleId = 'no-such-cycle';
    const list = codes(program);
    expect(list).not.toContain('NO_CYCLE');
    expect(list).toContain('BLOCK_ZERO_REPS');
  });

  it('stale-цикл без customWeeks → NO_CYCLE', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'no-such-cycle';
    program.pl!.customWeeks = [];
    expect(codes(program)).toContain('NO_CYCLE');
  });
});
