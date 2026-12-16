/**
 * Второй проход аудита данных/runtime:
 *  - силовые BW-движения (Мёртвый жук/Лодочка/Ягодичный мост) получают isBodyweight;
 *  - AMRAP-подход имеет amrap-признак и не превращается в «цель 0»;
 *  - null-элементы sets не роняют валидацию/runtime;
 *  - RIR>5 и %1RM>150 отклоняются валидацией.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank, isUserProgramShape, validateProgram } from '../program-store';
import { buildManualRuntimePayload } from '../program-runtime';
import { isBodyweightExercise } from '../../movement-pattern';
import { isCatalogBodyweightExerciseName } from '../program-store';
import type { UserBlock, UserProgram, UserSet } from '../user-program.types';

function makeBlock(id: string, exerciseName: string, sets: UserSet[], extra: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'accessory',
    exerciseName,
    muscle: 'core',
    role: 'accessory',
    sets,
    ...extra,
  };
}

function expectOk(result: ReturnType<typeof buildManualRuntimePayload>) {
  if (!result.ok) throw new Error(`ожидался ok, получено: ${result.reason}`);
  return result;
}

beforeEach(() => {
  localStorage.clear();
});

describe('bodyweight-вывод для силовых BW-движений', () => {
  it('isBodyweightExercise знает Мёртвый жук / Лодочку / Ягодичный мост, но не мост со штангой', () => {
    for (const name of ['Мёртвый жук', 'Лодочка', 'Ягодичный мост', 'Планка', 'Подтягивания']) {
      expect(isBodyweightExercise({ name }), name).toBe(true);
    }
    expect(isBodyweightExercise({ name: 'Ягодичный мост со штангой' })).toBe(false);
    expect(isBodyweightExercise({ name: 'Жим лёжа' })).toBe(false);
    expect(isCatalogBodyweightExerciseName('Мёртвый жук')).toBe(true);
    expect(isCatalogBodyweightExerciseName('Ягодичный мост')).toBe(true);
    expect(isCatalogBodyweightExerciseName('Жим лёжа')).toBe(false);
  });

  it.each(['Мёртвый жук', 'Лодочка', 'Ягодичный мост'])('%s с весом 0 → publish помечает isBodyweight', (name) => {
    const program = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', name, [{ reps: 10, rir: 2, weight: 0 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    expect(result.payload.days[0].exercises[0].isBodyweight).toBe(true);
  });

  it('«Ягодичный мост со штангой» с весом 60 не помечается bodyweight', () => {
    const program = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Ягодичный мост со штангой', [{ reps: 8, rir: 2, weight: 60 }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    expect(result.payload.days[0].exercises[0].isBodyweight).toBeUndefined();
  });
});

describe('AMRAP-подход в runtime', () => {
  it("сет {reps:'AMRAP', setKind:'amrap'} → target.amrap и setKind (не «0 без признака»)", () => {
    const program = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', [{ reps: 'AMRAP', rir: 1, weight: 60, setKind: 'amrap' }]),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const target = result.payload.days[0].exercises[0].targetSets[0];

    expect(target.amrap).toBe(true);
    expect(target.setKind).toBe('amrap');
    expect(target.reps).toBe(0);
  });

  it("строка 'AMRAP' без setKind тоже даёт amrap-признак", () => {
    const program = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 'AMRAP', rir: 1, weight: 60 }])];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const target = result.payload.days[0].exercises[0].targetSets[0];

    expect(target.amrap).toBe(true);
    expect(target.setKind).toBe('amrap');
  });
});

describe('null-элементы в block.sets отклоняются без краша', () => {
  function programWithNullSet(): UserProgram {
    const program = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [null as unknown as UserSet])];
    return program;
  }

  it('isUserProgramShape отклоняет sets:[null]', () => {
    expect(isUserProgramShape(programWithNullSet())).toBe(false);
  });

  it('validateProgram не бросает и сообщает ошибку', () => {
    const program = programWithNullSet();
    let issues: ReturnType<typeof validateProgram> = [];
    expect(() => {
      issues = validateProgram(program);
    }).not.toThrow();
    expect(issues.some((issue) => issue.code === 'BLOCK_ZERO_REPS' && issue.level === 'error')).toBe(true);
  });

  it('buildManualRuntimePayload не бросает (возвращает ok:false)', () => {
    const program = programWithNullSet();
    let result: ReturnType<typeof buildManualRuntimePayload> | null = null;
    expect(() => {
      result = buildManualRuntimePayload(program, { startDate: '2026-01-05' });
    }).not.toThrow();
    expect(result!.ok).toBe(false);
  });
});

describe('валидация границ RIR и %1RM (те же, что рантайм)', () => {
  it('RIR 6 — ошибка; RIR 5 — допустим', () => {
    const bad = createBlank('bb');
    bad.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 6, weight: 60 }])];
    const good = createBlank('bb');
    good.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 5, weight: 60 }])];

    expect(validateProgram(bad).some((issue) => issue.code === 'RIR_RANGE' && issue.level === 'error')).toBe(true);
    expect(validateProgram(good).some((issue) => issue.code === 'RIR_RANGE')).toBe(false);
  });

  it('%1RM 1.5 (150%) — warning, без ошибки; 1.6 (160%) — ошибка PCT_LIMIT', () => {
    const boundary = createBlank('bb');
    boundary.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 5, rir: 2, pctOf1RM: 1.5 }])];
    const over = createBlank('bb');
    over.bb!.weeks[0].sessions[0].blocks = [makeBlock('b1', 'Жим лёжа', [{ reps: 5, rir: 2, pctOf1RM: 1.6 }])];

    expect(validateProgram(boundary).filter((issue) => issue.level === 'error')).toEqual([]);
    expect(validateProgram(boundary).find((issue) => issue.code === 'PCT_RANGE')?.level).toBe('warning');
    expect(validateProgram(over).some((issue) => issue.code === 'PCT_LIMIT' && issue.level === 'error')).toBe(true);
  });
});
