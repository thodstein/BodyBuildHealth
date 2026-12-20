import { describe, it, expect } from 'vitest';
import { applyLiveEditsToDay, appendExtraExerciseMeta, addExtraSetTarget } from '../session-player/live-edits';
import type { PlayerDay } from '../SessionPlayer';
import type { WorkoutSession } from '../../../../engines/workout-logger.engine';

function makeDay(): PlayerDay {
  return {
    label: 'Верх',
    exercises: [
      {
        name: 'Жим лёжа',
        muscleGroup: 'Грудь',
        targetSets: [
          { weight: 80, reps: 8, rir: 2 },
          { weight: 82.5, reps: 8, rir: 2 },
        ],
      },
      {
        name: 'Тяга блока',
        muscleGroup: 'Спина',
        targetSets: [{ weight: 50, reps: 10, rir: 2 }],
      },
    ],
  };
}

function makeSession(partial?: Partial<WorkoutSession>): WorkoutSession {
  return {
    sessionId: 'sess_1',
    date: '2026-12-20',
    startTime: '10:00',
    endTime: '',
    durationMin: 0,
    focus: 'Верх',
    exercises: [
      {
        exerciseId: 'Жим лёжа',
        exerciseName: 'Жим лёжа',
        pattern: '',
        muscleGroup: 'Грудь',
        order: 1,
        sets: [],
        totalVolume: 0,
        best1RM: 0,
        avgRPE: 0,
      },
      {
        exerciseId: 'Тяга блока',
        exerciseName: 'Тяга блока',
        pattern: '',
        muscleGroup: 'Спина',
        order: 2,
        sets: [],
        totalVolume: 0,
        best1RM: 0,
        avgRPE: 0,
      },
    ],
    totalVolume: 0,
    totalSets: 0,
    totalReps: 0,
    avgIntensity: 0,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
    ...partial,
  };
}

describe('live-edits: гибкий зал без переписывания плана', () => {
  it('без правок возвращает исходный день тем же объектом', () => {
    const day = makeDay();
    expect(applyLiveEditsToDay(day, makeSession())).toBe(day);
  });

  it('добавленный подход сверх плана появляется в целях упражнения', () => {
    const day = makeDay();
    let session = makeSession();
    session = {
      ...session,
      liveEdits: addExtraSetTarget(session.liveEdits, 'Жим лёжа', { weight: 85, reps: 6, rir: 1 }),
    };
    const eff = applyLiveEditsToDay(day, session);
    expect(eff.exercises[0].targetSets).toHaveLength(3);
    expect(eff.exercises[0].targetSets[2]).toMatchObject({ weight: 85, reps: 6, rir: 1, extra: true });
    // исходный день не мутирован
    expect(day.exercises[0].targetSets).toHaveLength(2);
  });

  it('внеплановое упражнение добавляется в конец и видно в эффективном дне', () => {
    const day = makeDay();
    let session = makeSession();
    session = {
      ...session,
      liveEdits: appendExtraExerciseMeta(session.liveEdits, { name: 'Планка', muscleGroup: 'Кор' }),
    };
    session.liveEdits = { ...session.liveEdits, extraSets: { Планка: [{ weight: 0, reps: 60, rir: 2 }] } };
    const eff = applyLiveEditsToDay(day, session);
    expect(eff.exercises.map((e) => e.name)).toEqual(['Жим лёжа', 'Тяга блока', 'Планка']);
    expect(eff.exercises[2].targetSets[0]).toMatchObject({ reps: 60 });
  });

  it('пользовательский порядок применяется, план не меняется', () => {
    const day = makeDay();
    const session = makeSession({ liveEdits: { order: ['Тяга блока', 'Жим лёжа'] } });
    const eff = applyLiveEditsToDay(day, session);
    expect(eff.exercises.map((e) => e.name)).toEqual(['Тяга блока', 'Жим лёжа']);
    expect(day.exercises.map((e) => e.name)).toEqual(['Жим лёжа', 'Тяга блока']);
  });

  it('фактический подход сверх плана (например, с виджета) не теряется', () => {
    const day = makeDay();
    const session = makeSession();
    session.exercises[0].sets = [
      { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, isPR: false, notes: '' },
      { setNumber: 2, weightKg: 82.5, reps: 8, rpe: 8, rir: 2, isPR: false, notes: '' },
      { setNumber: 3, weightKg: 85, reps: 6, rpe: 9, rir: 1, isPR: false, notes: '' },
      { setNumber: 4, weightKg: 87.5, reps: 6, rpe: 9, rir: 1, isPR: false, notes: '' },
    ];
    const eff = applyLiveEditsToDay(day, session);
    expect(eff.exercises[0].targetSets).toHaveLength(4);
    expect(eff.exercises[0].targetSets[2]).toMatchObject({ weight: 85, reps: 6, extra: true });
    expect(eff.exercises[0].targetSets[3]).toMatchObject({ weight: 87.5, reps: 6, extra: true });
  });
});
