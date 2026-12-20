/**
 * program-runtime-rom.test.ts — структурные ROM-флаги PROF-коррекции modifyROM
 * (`UserBlock.pauseSeconds` / `stretchPhase`, как BBExercise) пробрасываются в RuntimeExercise:
 *  - с полями → RuntimeExercise содержит pauseSeconds/stretchPhase (без потерь в клонах/JSON);
 *  - без полей → ключи не появляются (аддитивный контракт), stretchPhase:false и битый pauseSeconds
 *    не пробрасываются; исходный блок не мутируется.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createBlank } from '../program-store';
import { buildManualRuntimePayload, type RuntimeBuild } from '../program-runtime';
import type { UserBlock, UserProgram, UserSet } from '../user-program.types';
import { applyExecutionCorrectionsToUserWeeks } from '../../manual-constructor/manual-bb-corrections.engine';

function makeBlock(id: string, exerciseName: string, sets: UserSet[], extra: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName,
    muscle: 'chest',
    role: 'primary',
    sets,
    ...extra,
  };
}

function expectOk(result: RuntimeBuild): Extract<RuntimeBuild, { ok: true }> {
  if (!result.ok) throw new Error(`ожидался ok, получено: ${result.reason}`);
  return result;
}

function bbProgram(): UserProgram {
  return createBlank('bb');
}

beforeEach(() => {
  localStorage.clear();
});

describe('buildManualRuntimePayload — ROM-флаги pauseSeconds/stretchPhase', () => {
  it('UserBlock.pauseSeconds/stretchPhase → RuntimeExercise содержит их; исходный блок не мутирован', () => {
    const program = bbProgram();
    const block = makeBlock('b1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }], {
      technique: 'пауза 1с в растянутой',
      pauseSeconds: 1,
      stretchPhase: true,
    });
    program.bb!.weeks[0].sessions[0].blocks = [block];
    const snapshot = JSON.parse(JSON.stringify(block));

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const exercise = result.payload.days[0].exercises[0];

    expect(exercise.pauseSeconds).toBe(1);
    expect(exercise.stretchPhase).toBe(true);
    expect(exercise.technique).toBe('пауза 1с в растянутой');
    // Исходный блок не изменён.
    expect(JSON.parse(JSON.stringify(block))).toEqual(snapshot);
  });

  it('без флагов поля не появляются; stretchPhase:false и битый pauseSeconds не пробрасываются', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('plain', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }]),
      makeBlock('false-flag', 'Тяга штанги в наклоне', [{ reps: 10, rir: 2, weight: 80 }], {
        stretchPhase: false,
      }),
      makeBlock('bad-pause', 'Присед', [{ reps: 6, rir: 2, weight: 100 }], {
        pauseSeconds: Number.NaN,
        stretchPhase: true,
      }),
      makeBlock('zero-pause', 'Выпады', [{ reps: 10, rir: 2, weight: 40 }], {
        pauseSeconds: 0,
        stretchPhase: true,
      }),
    ];

    const result = expectOk(buildManualRuntimePayload(program, { startDate: '2026-01-05' }));
    const [plain, falseFlag, badPause, zeroPause] = result.payload.days[0].exercises;

    expect('pauseSeconds' in plain).toBe(false);
    expect('stretchPhase' in plain).toBe(false);
    expect('pauseSeconds' in falseFlag).toBe(false);
    expect('stretchPhase' in falseFlag).toBe(false);
    expect('pauseSeconds' in badPause).toBe(false);
    expect(badPause.stretchPhase).toBe(true);
    expect('pauseSeconds' in zeroPause).toBe(false);
    expect(zeroPause.stretchPhase).toBe(true);
  });

  it('клоны/сериализация payload сохраняют ROM-поля; коррекция modifyROM доезжает до RuntimeExercise', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим штанги лёжа', [{ reps: 8, rir: 2, weight: 100 }], {
        pauseSeconds: 2,
        stretchPhase: true,
      }),
    ];

    // JSON-клон (как сохранение программы) и structuredClone не теряют поля.
    const clonedProgram: UserProgram = { ...program, bb: structuredClone(program.bb!) };
    const fromClone = expectOk(buildManualRuntimePayload(clonedProgram, { startDate: '2026-01-05' }));
    expect(fromClone.payload.days[0].exercises[0].pauseSeconds).toBe(2);
    expect(fromClone.payload.days[0].exercises[0].stretchPhase).toBe(true);
    const payloadClone = structuredClone(fromClone.payload);
    expect(payloadClone.days[0].exercises[0].pauseSeconds).toBe(2);
    expect(payloadClone.days[0].exercises[0].stretchPhase).toBe(true);
    const payloadJson = JSON.parse(JSON.stringify(fromClone.payload));
    expect(payloadJson.days[0].exercises[0].pauseSeconds).toBe(2);
    expect(payloadJson.days[0].exercises[0].stretchPhase).toBe(true);

    // modifyROM через ручной движок → блоки недель → RuntimeExercise.
    const corrected = applyExecutionCorrectionsToUserWeeks(program.bb!.weeks, [
      { type: 'modifyROM', targetName: 'Жим штанги лёжа' },
    ]);
    expect(corrected.touched).toBeGreaterThan(0);
    const block = corrected.weeks[0].sessions[0].blocks[0];
    expect(block.pauseSeconds).toBe(2); // существующая пауза не перетёрта
    expect(block.stretchPhase).toBe(true);

    const freshProgram = bbProgram();
    freshProgram.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b2', 'Присед со штангой на спине', [{ reps: 6, rir: 2, weight: 120 }]),
    ];
    const rom = applyExecutionCorrectionsToUserWeeks(freshProgram.bb!.weeks, [
      { type: 'modifyROM', targetName: 'Присед со штангой на спине' },
    ]);
    freshProgram.bb!.weeks = rom.weeks;
    const romRuntime = expectOk(buildManualRuntimePayload(freshProgram, { startDate: '2026-01-05' }));
    const romExercise = romRuntime.payload.days[0].exercises[0];
    expect(romExercise.pauseSeconds).toBe(1);
    expect(romExercise.stretchPhase).toBe(true);
    expect(romExercise.technique).toContain('пауза 1с в растянутой');
  });
});
