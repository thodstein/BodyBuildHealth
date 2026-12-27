import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyPendingPlanReplaceIfIdle,
  PLAN_REPLACE_PENDING_KEY,
  requestPlanExerciseReplace,
} from '../plan-exercise-replace';
import { PL_RUNTIME_KEY } from '../pl-runtime-events';
import { createBlank } from '../../engines/user-program/program-store';
import {
  PL_RUNTIME_SRC_KEY,
  readPlanRuntimeSource,
  runtimeToken,
  syncPlanWeek,
  writePlanRuntimeSource,
} from '../../engines/user-program/plan-auto-advance';
import type { UserBlock, UserProgram, UserSet } from '../../engines/user-program/user-program.types';

function makeBlock(id: string, exerciseName: string, sets: UserSet[]): UserBlock {
  return { id, type: 'compound', exerciseName, muscle: 'chest', role: 'primary', sets };
}

function twoWeekProgram(): UserProgram {
  const program = createBlank('bb');
  const first = program.bb!.weeks[0];
  first.sessions[0].blocks = [makeBlock('w1', 'Жим лёжа', [{ reps: 8, rir: 2, weight: 100 }])];
  const second = structuredClone(first);
  second.week = 2;
  second.sessions[0].blocks = [makeBlock('w2', 'Жим лёжа', [{ reps: 6, rir: 1, weight: 105 }])];
  program.bb!.weeks.push(second);
  program.meta.weeks = program.bb!.weeks.length;
  return program;
}

function runtimePayload() {
  return {
    focus: 'upper_lower',
    week: 1,
    track: 'bb',
    startDate: '2026-01-05',
    days: [
      {
        label: 'Верх A',
        exercises: [
          {
            name: 'Жим штанги лёжа',
            muscleGroup: 'Грудь',
            targetSets: [{ weight: 80, reps: 8, rir: 2 }],
            restSec: 120,
          },
        ],
      },
    ],
  };
}

describe('plan-exercise-replace: token sidecar авто-перехода недель', () => {
  beforeEach(() => localStorage.clear());

  it('после замены обновляет token sidecar, syncPlanWeek не считает план чужим и двигает неделю', () => {
    const program = twoWeekProgram();
    const initialRaw = JSON.stringify(runtimePayload());
    localStorage.setItem(PL_RUNTIME_KEY, initialRaw);
    writePlanRuntimeSource({
      programId: program.meta.id,
      week: 1,
      startDate: '2026-01-05',
      enabled: true,
      token: runtimeToken(initialRaw),
    });

    expect(requestPlanExerciseReplace('Жим штанги лёжа', { name: 'Жим гантелей лёжа', muscleGroup: 'Грудь' })).toBe(
      true,
    );
    expect(applyPendingPlanReplaceIfIdle()).toBe(true);

    const nextRaw = localStorage.getItem(PL_RUNTIME_KEY)!;
    expect(nextRaw).not.toBe(initialRaw);
    expect(JSON.parse(nextRaw).days[0].exercises[0].name).toBe('Жим гантелей лёжа');
    expect(localStorage.getItem(PLAN_REPLACE_PENDING_KEY)).toBeNull();
    expect(readPlanRuntimeSource()).toMatchObject({
      programId: program.meta.id,
      week: 1,
      startDate: '2026-01-05',
      enabled: true,
      token: runtimeToken(nextRaw),
    });

    // Та же неделя: sidecar жив, ответ actual, а не replaced.
    expect(syncPlanWeek({ today: '2026-01-07', getProgram: () => program })).toEqual({
      advanced: false,
      week: 1,
      reason: 'actual',
    });
    expect(readPlanRuntimeSource()).not.toBeNull();

    // Наступила вторая неделя — авто-переход продолжает работать.
    expect(syncPlanWeek({ today: '2026-01-12', getProgram: () => program })).toEqual({
      advanced: true,
      week: 2,
    });
    const advancedRaw = localStorage.getItem(PL_RUNTIME_KEY)!;
    expect(JSON.parse(advancedRaw).startDate).toBe('2026-01-12');
    expect(readPlanRuntimeSource()).toMatchObject({
      week: 2,
      startDate: '2026-01-12',
      token: runtimeToken(advancedRaw),
    });
  });

  it('без sidecar замена применяется, но sidecar не создаётся', () => {
    const initialRaw = JSON.stringify(runtimePayload());
    localStorage.setItem(PL_RUNTIME_KEY, initialRaw);
    expect(requestPlanExerciseReplace('Жим штанги лёжа', { name: 'Жим гантелей лёжа' })).toBe(true);
    expect(applyPendingPlanReplaceIfIdle()).toBe(true);

    const nextRaw = localStorage.getItem(PL_RUNTIME_KEY)!;
    expect(JSON.parse(nextRaw).days[0].exercises[0].name).toBe('Жим гантелей лёжа');
    expect(readPlanRuntimeSource()).toBeNull();
    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBeNull();
  });

  it('битый sidecar не перезаписывается и не превращается в валидный', () => {
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify(runtimePayload()));
    localStorage.setItem(PL_RUNTIME_SRC_KEY, '{"programId":"x","week":0,"startDate":"bad"}');
    expect(requestPlanExerciseReplace('Жим штанги лёжа', { name: 'Жим гантелей лёжа' })).toBe(true);
    expect(applyPendingPlanReplaceIfIdle()).toBe(true);

    expect(localStorage.getItem(PL_RUNTIME_SRC_KEY)).toBe('{"programId":"x","week":0,"startDate":"bad"}');
    expect(readPlanRuntimeSource()).toBeNull();
  });
});
