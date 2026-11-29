import { describe, expect, it } from 'vitest';
import { createBlank, validateProgram } from '../program-store';
import type { UserBlock, UserProgram } from '../user-program.types';

function block(id: string, supersetWith?: string): UserBlock {
  return {
    id,
    type: 'accessory',
    exerciseName: `Упражнение ${id}`,
    muscle: 'chest',
    role: 'accessory',
    sets: [{ reps: 10, rir: 2 }],
    ...(supersetWith ? { supersetWith } : {}),
  };
}

/** Минимальная ББ-программа (createBlank('bb'): 1 неделя, 4 сессии) с заданными блоками в первом дне. */
function withDayBlocks(blocks: UserBlock[]): UserProgram {
  const program = createBlank('bb');
  program.bb!.weeks[0].sessions[0].blocks = blocks;
  return program;
}

const cycleIssues = (program: UserProgram) =>
  validateProgram(program).filter((issue) => issue.code === 'SUPERSET_CYCLE');

describe('validateProgram: superset cycle detection', () => {
  it('не помечает штатный суперсет A↔B (взаимная ссылка)', () => {
    const program = withDayBlocks([block('A', 'B'), block('B', 'A')]);
    expect(cycleIssues(program)).toHaveLength(0);
  });

  it('помечает кольцо A→B→C→A ровно одним issue', () => {
    const program = withDayBlocks([block('A', 'B'), block('B', 'C'), block('C', 'A')]);
    const issues = cycleIssues(program);
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe('warning');
    expect(issues[0].message).toContain('цикл суперсетов');
  });

  it('помечает самозамыкание A→A', () => {
    const program = withDayBlocks([block('A', 'A')]);
    expect(cycleIssues(program)).toHaveLength(1);
  });

  it('не помечает одиночную ссылку A→B без обратной', () => {
    const program = withDayBlocks([block('A', 'B'), block('B')]);
    const codes = validateProgram(program).map((issue) => issue.code);
    expect(codes).not.toContain('SUPERSET_CYCLE');
    expect(codes).not.toContain('SUPERSET_ORPHAN');
  });
});
