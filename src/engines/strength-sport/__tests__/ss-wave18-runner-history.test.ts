/**
 * ss-wave18-runner-history.test.ts — история в раннере ТА/стронга (волна 18):
 *  - historyLogsForPlan / isSessionBefore / lastActualForSlot / previousValuesForExercise;
 *  - plannedSlotsForSession / missingPlannedSlots (total/logged/missing, legacy sets,
 *    дубли exerciseId → ambiguousSlots + warnings);
 *  - единая политика плановых сетов (plannedSetsForExerciseSS) в sessionSummary/cycleReport;
 *  - suggestNextWeight по канонической истории прошлой недели;
 *  - детерминизм и иммутабельность входа.
 */
import { describe, expect, it } from 'vitest';
import {
  historyLogsForPlan,
  isSessionBefore,
  lastActualForSlot,
  missingPlannedSlots,
  plannedSlotsForSession,
  previousValuesForExercise,
} from '../strength-sport-runner-history.engine';
import { plannedSetsForExerciseSS } from '../strength-sport-aggregates';
import {
  cycleReport,
  sessionSummary,
  suggestNextWeight,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import type { StrengthSportExercise, StrengthSportPlan, StrengthSportSet } from '../strength-sport.types';

function planFixture(): StrengthSportPlan {
  return {
    id: 'plan-w18',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 3,
                reps: '3',
                rir: 2,
                weight: 80,
                warmupSets: [{ reps: 5, rir: 5, weight: 40 }],
                workSets: [
                  { reps: 3, rir: 2, weight: 80 },
                  { reps: 3, rir: 2, weight: 85 },
                  { reps: 2, rir: 2, weight: 90 },
                ],
              },
              {
                id: 'back_squat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 120,
                workSets: [{ reps: 5, rir: 2, weight: 120 }],
              },
            ],
          },
          {
            day: 2,
            week: 1,
            sessionTag: 'clean_day',
            character: 'тяж',
            exercises: [
              {
                id: 'clean',
                name: 'Толчок',
                group: 'olympic',
                pattern: 'clean',
                role: 'primary',
                character: 'тяж',
                sets: 2,
                reps: '2',
                rir: 2,
                weight: 100,
                workSets: [
                  { reps: 2, rir: 2, weight: 100 },
                  { reps: 2, rir: 2, weight: 105 },
                ],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'intensification',
        sessions: [
          {
            day: 1,
            week: 2,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 2,
                reps: '2',
                rir: 1,
                weight: 90,
                workSets: [
                  { reps: 2, rir: 1, weight: 90 },
                  { reps: 2, rir: 1, weight: 95 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

function logEntry(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: 'log-default',
    planId: 'plan-w18',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1000,
    ...over,
  };
}

function planWithSingleExercise(ex: Record<string, unknown>): StrengthSportPlan {
  const base = planFixture();
  return {
    ...base,
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [ex as unknown as StrengthSportExercise],
          },
        ],
      },
    ],
  };
}

describe('historyLogsForPlan: каноническая политика плана', () => {
  it('фильтрует чужой planId, дедуплицирует слот канонически (валидная нагрузка > ts > позиция), вход не мутирует', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      logEntry({ id: 'a-old', setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({ id: 'a-new', setIndex: 0, actualWeightKg: 85, actualReps: 3, ts: 2000 }),
      logEntry({ id: 'b', setIndex: 1, actualWeightKg: 85, actualReps: 3, ts: 1500 }),
      // Та же позиция слота, но невалидная нагрузка и больший ts: валидная запись важнее.
      logEntry({ id: 'valid', setIndex: 2, actualWeightKg: 90, actualReps: 2, ts: 1000 }),
      logEntry({ id: 'invalid', setIndex: 2, actualWeightKg: 90, actualReps: Number.NaN, ts: 5000 }),
      // Чужие планы — шум.
      logEntry({ id: 'foreign', planId: 'other-plan', setIndex: 0, actualWeightKg: 300, actualReps: 5, ts: 9999 }),
      logEntry({ id: 'foreign2', planId: 'plan-w18-x', setIndex: 1, actualWeightKg: 300, actualReps: 5, ts: 9999 }),
    ];
    const before = JSON.stringify(logs);
    const out = historyLogsForPlan(plan, logs);
    expect(out.map((x) => x.id)).toEqual(['a-new', 'b', 'valid']);
    expect(JSON.stringify(logs)).toBe(before);
    // plan == null — без фильтра плана, но канонический дедуп слотов сохраняется (7 → 5).
    expect(historyLogsForPlan(null, logs).length).toBe(5);
    expect(historyLogsForPlan(plan, null as unknown as SSessionSetLog[])).toEqual([]);
  });
});

describe('isSessionBefore: строго раньше по неделе/дню', () => {
  it('week/day сравнение, равные/будущие/невалидные → false', () => {
    expect(isSessionBefore({ week: 1, day: 2 }, { week: 2, day: 1 })).toBe(true);
    expect(isSessionBefore({ week: 1, day: 1 }, { week: 1, day: 2 })).toBe(true);
    expect(isSessionBefore({ week: 2, day: 1 }, { week: 1, day: 2 })).toBe(false);
    expect(isSessionBefore({ week: 1, day: 2 }, { week: 1, day: 2 })).toBe(false);
    expect(isSessionBefore({ week: Number.NaN, day: 1 }, { week: 2, day: 1 })).toBe(false);
    expect(isSessionBefore({ week: 1, day: 1 }, { week: 1, day: Number.POSITIVE_INFINITY })).toBe(false);
  });
});

describe('lastActualForSlot: последняя успешная запись слота', () => {
  it('берёт последнюю по ts успешную (made:true) запись нужного упражнения/сета; rpe или null', () => {
    const history: SSessionSetLog[] = [
      logEntry({ id: 'h1', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, rpe: 7, ts: 1000 }),
      logEntry({ id: 'h2', week: 1, day: 2, setIndex: 0, actualWeightKg: 82.5, actualReps: 4, ts: 2000 }),
      logEntry({ id: 'other-set', week: 1, day: 2, setIndex: 1, actualWeightKg: 90, actualReps: 4, ts: 3000 }),
      logEntry({
        id: 'other-ex',
        exerciseId: 'clean',
        week: 1,
        day: 2,
        setIndex: 0,
        actualWeightKg: 100,
        actualReps: 2,
        ts: 4000,
      }),
    ];
    const before = JSON.stringify(history);
    expect(lastActualForSlot(history, { exerciseId: 'snatch', setIndex: 0 })).toEqual({
      weightKg: 82.5,
      reps: 4,
      rpe: null,
      week: 1,
      day: 2,
      setIndex: 0,
    });
    expect(lastActualForSlot(history, { exerciseId: 'snatch', setIndex: 1 })).toEqual({
      weightKg: 90,
      reps: 4,
      rpe: null,
      week: 1,
      day: 2,
      setIndex: 1,
    });
    expect(lastActualForSlot(history, { exerciseId: 'snatch', setIndex: 9 })).toBeNull();
    expect(JSON.stringify(history)).toBe(before);
  });

  it('равный/невалидный ts: тай-брейк по порядку, конечный ts важнее отсутствующего', () => {
    const equalTs: SSessionSetLog[] = [
      logEntry({ id: 'e1', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({ id: 'e2', week: 1, day: 1, setIndex: 0, actualWeightKg: 85, actualReps: 3, ts: 1000 }),
    ];
    expect(lastActualForSlot(equalTs, { exerciseId: 'snatch', setIndex: 0 })?.weightKg).toBe(85);

    const finiteVsMissing: SSessionSetLog[] = [
      logEntry({ id: 'f1', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 500 }),
      logEntry({
        id: 'f2',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 85,
        actualReps: 3,
        ts: Number.NaN,
      }),
    ];
    expect(lastActualForSlot(finiteVsMissing, { exerciseId: 'snatch', setIndex: 0 })?.weightKg).toBe(80);
  });

  it('промах (made:false) и невалидная нагрузка не подставляются; bodyweight 0×reps — валиден; rpe=8.5', () => {
    const missOnly: SSessionSetLog[] = [
      logEntry({
        id: 'm1',
        week: 1,
        day: 2,
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 2,
        made: false,
        missedReps: 1,
        ts: 2000,
      }),
    ];
    expect(lastActualForSlot(missOnly, { exerciseId: 'snatch', setIndex: 0 })).toBeNull();

    const withMade: SSessionSetLog[] = [
      logEntry({
        id: 'ok',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 80,
        actualReps: 3,
        rpe: 8.5,
        made: true,
        ts: 1000,
      }),
      logEntry({
        id: 'miss-later',
        week: 1,
        day: 2,
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 2,
        made: false,
        missedReps: 1,
        ts: 2000,
      }),
      logEntry({
        id: 'bad-load',
        week: 1,
        day: 2,
        setIndex: 0,
        actualWeightKg: 70,
        actualReps: 0,
        made: true,
        ts: 3000,
      }),
      logEntry({
        id: 'neg-load',
        week: 1,
        day: 2,
        setIndex: 0,
        actualWeightKg: -5,
        actualReps: 3,
        made: true,
        ts: 4000,
      }),
    ];
    const got = lastActualForSlot(withMade, { exerciseId: 'snatch', setIndex: 0 });
    expect(got).toEqual({ weightKg: 80, reps: 3, rpe: 8.5, week: 1, day: 1, setIndex: 0 });

    const bodyweight: SSessionSetLog[] = [
      logEntry({
        id: 'bw',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 0,
        actualReps: 5,
        made: true,
        ts: 1000,
      }),
    ];
    expect(lastActualForSlot(bodyweight, { exerciseId: 'snatch', setIndex: 0 })).toEqual({
      weightKg: 0,
      reps: 5,
      rpe: null,
      week: 1,
      day: 1,
      setIndex: 0,
    });
  });
});

describe('previousValuesForExercise: только строго более ранние сессии', () => {
  it('прошлая неделя/день учитываются; текущая и будущая — нет; source — самая поздняя запись', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      logEntry({ id: 'w1d1-s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, rpe: 7, ts: 1000 }),
      logEntry({ id: 'w1d1-s1', week: 1, day: 1, setIndex: 1, actualWeightKg: 85, actualReps: 3, ts: 1100 }),
      logEntry({ id: 'w1d2-s0', week: 1, day: 2, setIndex: 0, actualWeightKg: 82.5, actualReps: 4, ts: 2000 }),
      logEntry({ id: 'w1d2-s1', week: 1, day: 2, setIndex: 1, actualWeightKg: 87.5, actualReps: 4, ts: 2100 }),
      // Текущая сессия (week 2 day 1) и будущая (week 3) не подставляются.
      logEntry({ id: 'w2d1-s0', week: 2, day: 1, setIndex: 0, actualWeightKg: 95, actualReps: 2, ts: 3000 }),
      logEntry({ id: 'w2d1-s1', week: 2, day: 1, setIndex: 1, actualWeightKg: 92, actualReps: 1, ts: 3100 }),
      logEntry({ id: 'w3d1-s0', week: 3, day: 1, setIndex: 0, actualWeightKg: 100, actualReps: 1, ts: 4000 }),
    ];
    const beforeLogs = JSON.stringify(logs);
    const beforePlan = JSON.stringify(plan);
    const res = previousValuesForExercise(plan, logs, {
      week: 2,
      day: 1,
      exerciseId: 'snatch',
      setCount: 3,
    });
    expect(res.exerciseId).toBe('snatch');
    expect(res.slots).toEqual([
      { weightKg: 82.5, reps: 4, rpe: null, week: 1, day: 2, setIndex: 0 },
      { weightKg: 87.5, reps: 4, rpe: null, week: 1, day: 2, setIndex: 1 },
      null,
    ]);
    expect(res.source).toEqual({ week: 1, day: 2 });
    expect(JSON.stringify(logs)).toBe(beforeLogs);
    expect(JSON.stringify(plan)).toBe(beforePlan);
  });

  it('нет строго более ранних сессий или пустой журнал → слоты null, source null', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      logEntry({ id: 'same', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({ id: 'later', week: 1, day: 2, setIndex: 0, actualWeightKg: 82.5, actualReps: 4, ts: 2000 }),
    ];
    const atStart = previousValuesForExercise(plan, logs, {
      week: 1,
      day: 1,
      exerciseId: 'snatch',
      setCount: 2,
    });
    expect(atStart.slots).toEqual([null, null]);
    expect(atStart.source).toBeNull();

    const empty = previousValuesForExercise(plan, [], {
      week: 2,
      day: 1,
      exerciseId: 'snatch',
      setCount: 2,
    });
    expect(empty.slots).toEqual([null, null]);
    expect(empty.source).toBeNull();

    const zeroCount = previousValuesForExercise(plan, logs, {
      week: 3,
      day: 1,
      exerciseId: 'snatch',
      setCount: 0,
    });
    expect(zeroCount.slots).toEqual([]);
    expect(zeroCount.source).toBeNull();
  });

  it('чужой planId игнорируется; дубли слота дедуплицируются канонически; промах не подставляется', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      // Чужой план — не история.
      logEntry({
        id: 'foreign',
        planId: 'other-plan',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 300,
        actualReps: 5,
        ts: 9999,
      }),
      // Дубль слота week1/day1/set0: валидная запись важнее невалидной с большим ts.
      logEntry({ id: 'valid', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({
        id: 'invalid',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 95,
        actualReps: Number.NaN,
        ts: 5000,
      }),
      // Промах в более поздней сессии не заменяет успешную запись.
      logEntry({
        id: 'miss-later',
        week: 1,
        day: 2,
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 2,
        made: false,
        missedReps: 1,
        ts: 6000,
      }),
      // Слот 1: только промах → null.
      logEntry({
        id: 'miss-only',
        week: 1,
        day: 1,
        setIndex: 1,
        actualWeightKg: 82.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1500,
      }),
    ];
    const res = previousValuesForExercise(plan, logs, {
      week: 2,
      day: 1,
      exerciseId: 'snatch',
      setCount: 2,
    });
    expect(res.slots[0]).toEqual({ weightKg: 80, reps: 3, rpe: null, week: 1, day: 1, setIndex: 0 });
    expect(res.slots[1]).toBeNull();
    expect(res.source).toEqual({ week: 1, day: 1 });

    // Bodyweight (вес 0, повторы > 0) — валидная прошлая запись.
    const bwLogs: SSessionSetLog[] = [
      logEntry({
        id: 'bw',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 0,
        actualReps: 5,
        made: true,
        ts: 1000,
      }),
    ];
    const bw = previousValuesForExercise(plan, bwLogs, {
      week: 2,
      day: 1,
      exerciseId: 'snatch',
      setCount: 1,
    });
    expect(bw.slots[0]).toEqual({ weightKg: 0, reps: 5, rpe: null, week: 1, day: 1, setIndex: 0 });
    expect(bw.source).toEqual({ week: 1, day: 1 });
  });
});

describe('plannedSlotsForSession: плановые рабочие слоты', () => {
  it('workSets-план: слоты 0..N-1 с весом/повторами, warmupSets не входит, порядок упражнений сохранён', () => {
    const plan = planFixture();
    const slots = plannedSlotsForSession(plan, { week: 1, day: 1 });
    expect(
      slots.map((s) => [s.exerciseId, s.setIndex, s.plannedWeightKg, s.plannedReps, s.exIdx, s.ambiguous]),
    ).toEqual([
      ['snatch', 0, 80, 3, 0, false],
      ['snatch', 1, 85, 3, 0, false],
      ['snatch', 2, 90, 2, 0, false],
      ['back_squat', 0, 120, 5, 1, false],
    ]);
    expect(slots[0].exerciseName).toBe('Рывок');
    expect(slots[0].targetWorkSet).toEqual({ reps: 3, rir: 2, weight: 80 });
    // Warmup (40×5) не попал в слоты.
    expect(slots.some((s) => s.plannedWeightKg === 40)).toBe(false);

    const week2 = plannedSlotsForSession(plan, { week: 2, day: 1 });
    expect(week2.map((s) => [s.setIndex, s.plannedWeightKg, s.plannedReps])).toEqual([
      [0, 90, 2],
      [1, 95, 2],
    ]);
    expect(plannedSlotsForSession(plan, { week: 5, day: 1 })).toEqual([]);
  });

  it('legacy без workSets → sets слотов по полям упражнения; workSets: [] → 0 (единая политика)', () => {
    const legacyPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 2,
      reps: '3',
      rir: 2,
      weight: 80,
    });
    const legacySlots = plannedSlotsForSession(legacyPlan, { week: 1, day: 1 });
    expect(legacySlots).toHaveLength(2);
    expect(legacySlots.map((s) => [s.setIndex, s.plannedWeightKg, s.plannedReps, s.ambiguous])).toEqual([
      [0, 80, 3, false],
      [1, 80, 3, false],
    ]);
    expect(legacySlots[0].targetWorkSet).toBeUndefined();
    expect(plannedSetsForExerciseSS(legacyPlan.weeksData[0].sessions[0].exercises[0])).toBe(2);

    const emptyWsPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [],
    });
    expect(plannedSlotsForSession(emptyWsPlan, { week: 1, day: 1 })).toEqual([]);
    expect(plannedSetsForExerciseSS(emptyWsPlan.weeksData[0].sessions[0].exercises[0])).toBe(0);
  });

  it('дубли exerciseId различаются occurrence (волна 20: ambiguous=false, слоты обоих вхождений)', () => {
    const base = planFixture();
    const ex = base.weeksData[0].sessions[0].exercises[0];
    const squat = base.weeksData[0].sessions[0].exercises[1];
    const plan: StrengthSportPlan = {
      ...base,
      weeksData: [
        {
          ...base.weeksData[0],
          sessions: [
            {
              ...base.weeksData[0].sessions[0],
              exercises: [ex, { ...ex, name: 'Рывок (2)' }, squat],
            },
          ],
        },
      ],
    };
    const slots = plannedSlotsForSession(plan, { week: 1, day: 1 });
    const snatchSlots = slots.filter((s) => s.exerciseId === 'snatch');
    expect(snatchSlots).toHaveLength(6);
    expect(snatchSlots.map((s) => [s.occurrence, s.setIndex])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
    expect(snatchSlots.every((s) => s.ambiguous === false)).toBe(true);
    const squatSlots = slots.filter((s) => s.exerciseId === 'back_squat');
    expect(squatSlots).toHaveLength(1);
    expect(squatSlots[0].occurrence).toBe(0);
    expect(squatSlots[0].ambiguous).toBe(false);
  });
});

describe('missingPlannedSlots: неотмеченные плановые сеты', () => {
  it('пустой журнал: total/logged/missing по workSets-плану, previous=null, порядок слотов', () => {
    const plan = planFixture();
    const missing = missingPlannedSlots(plan, [], { week: 1, day: 1 });
    expect(missing.total).toBe(4);
    expect(missing.logged).toBe(0);
    expect(missing.missing.map((m) => [m.exerciseId, m.setIndex, m.plannedWeightKg, m.plannedReps])).toEqual([
      ['snatch', 0, 80, 3],
      ['snatch', 1, 85, 3],
      ['snatch', 2, 90, 2],
      ['back_squat', 0, 120, 5],
    ]);
    expect(missing.missing[0]).toMatchObject({
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      exIdx: 0,
      setIndex: 0,
      plannedWeightKg: 80,
      plannedReps: 3,
      previous: null,
    });
    expect(missing.ambiguousSlots).toEqual([]);
    expect(missing.warnings).toEqual([]);
  });

  it('уже залогированные слоты вычитаются (канонический дедуп), previous — только из строго ранних сессий', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      // История прошлой недели: set0 успешен (82.5×4), set1 — промах (не подставляется).
      logEntry({ id: 'prev-s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 82.5, actualReps: 4, ts: 1000 }),
      logEntry({
        id: 'prev-s1-miss',
        week: 1,
        day: 1,
        setIndex: 1,
        actualWeightKg: 87.5,
        actualReps: 1,
        made: false,
        missedReps: 1,
        ts: 1100,
      }),
      // Текущая сессия week 2 day 1: set0 залогирован дважды (дубль слота) — считается один раз.
      logEntry({ id: 'cur-s0-a', week: 2, day: 1, setIndex: 0, actualWeightKg: 90, actualReps: 2, ts: 2000 }),
      logEntry({ id: 'cur-s0-b', week: 2, day: 1, setIndex: 0, actualWeightKg: 90, actualReps: 2, ts: 3000 }),
    ];
    const before = JSON.stringify(logs);
    const res = missingPlannedSlots(plan, logs, { week: 2, day: 1 });
    expect(res.total).toBe(2);
    expect(res.logged).toBe(1);
    expect(res.missing).toHaveLength(1);
    expect(res.missing[0]).toMatchObject({
      exerciseId: 'snatch',
      exIdx: 0,
      setIndex: 1,
      plannedWeightKg: 95,
      plannedReps: 2,
      previous: null, // прошлый set1 был промахом — не подставляем
    });
    expect(res.total).toBe(res.logged + res.missing.length);
    expect(JSON.stringify(logs)).toBe(before);

    // Если set0 ещё не залогирован в текущей сессии — previous берётся из прошлой недели.
    const resBefore = missingPlannedSlots(plan, [logs[0]], { week: 2, day: 1 });
    expect(resBefore.missing[0].previous).toEqual({
      weightKg: 82.5,
      reps: 4,
      rpe: null,
      week: 1,
      day: 1,
      setIndex: 0,
    });
    expect(resBefore.missing[1].previous).toBeNull();
  });

  it('все слоты отмечены → missing пуст, logged === total', () => {
    const plan = planFixture();
    const logs: SSessionSetLog[] = [
      logEntry({ id: 's0', setIndex: 0, ts: 1000 }),
      logEntry({ id: 's1', setIndex: 1, ts: 1100 }),
      logEntry({
        id: 's2',
        setIndex: 2,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        ts: 1200,
      }),
      logEntry({
        id: 'sq0',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        actualWeightKg: 120,
        actualReps: 5,
        ts: 1300,
      }),
    ];
    const res = missingPlannedSlots(plan, logs, { week: 1, day: 1 });
    expect(res.total).toBe(4);
    expect(res.logged).toBe(4);
    expect(res.missing).toEqual([]);
  });

  it('legacy sets без workSets согласован с plannedSetsForExerciseSS; workSets: [] → 0', () => {
    const legacyPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 2,
      reps: '3',
      rir: 2,
      weight: 80,
    });
    const res = missingPlannedSlots(legacyPlan, [], { week: 1, day: 1 });
    expect(res.total).toBe(2);
    expect(res.missing.map((m) => [m.setIndex, m.plannedWeightKg, m.plannedReps])).toEqual([
      [0, 80, 3],
      [1, 80, 3],
    ]);
    expect(plannedSetsForExerciseSS(legacyPlan.weeksData[0].sessions[0].exercises[0])).toBe(res.total);

    const emptyWsPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [],
    });
    const emptyRes = missingPlannedSlots(emptyWsPlan, [], { week: 1, day: 1 });
    expect(emptyRes).toEqual({ total: 0, logged: 0, missing: [], ambiguousSlots: [], warnings: [] });
  });

  it('дубль exerciseId в сессии (волна 20): слоты обоих occurrence в total/missing; legacy-лог без occurrence закрывает только первое вхождение', () => {
    const base = planFixture();
    const ex = base.weeksData[0].sessions[0].exercises[0];
    const squat = base.weeksData[0].sessions[0].exercises[1];
    const plan: StrengthSportPlan = {
      ...base,
      weeksData: [
        {
          ...base.weeksData[0],
          sessions: [
            {
              ...base.weeksData[0].sessions[0],
              exercises: [ex, { ...ex, name: 'Рывок (2)' }, squat],
            },
          ],
        },
      ],
    };
    // Старый лог без occurrence читается как первое вхождение (occ 0) и закрывает только его слот.
    const logs: SSessionSetLog[] = [logEntry({ id: 'sn-log', setIndex: 0, ts: 1000 })];
    const res = missingPlannedSlots(plan, logs, { week: 1, day: 1 });
    expect(res.total).toBe(7); // 2 карточки Рывка × 3 сета + Присед 1
    expect(res.logged).toBe(1);
    expect(res.missing.map((m) => [m.exerciseId, m.occurrence, m.setIndex])).toEqual([
      ['snatch', 0, 1],
      ['snatch', 0, 2],
      ['snatch', 1, 0],
      ['snatch', 1, 1],
      ['snatch', 1, 2],
      ['back_squat', 0, 0],
    ]);
    expect(res.ambiguousSlots).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.total).toBe(res.logged + res.missing.length);

    // Лог второго вхождения (occurrence: 1) закрывает только слоты второй карточки.
    const occ1 = logEntry({ id: 'sn-log-2', setIndex: 0, occurrence: 1, ts: 2000 });
    const res2 = missingPlannedSlots(plan, [...logs, occ1], { week: 1, day: 1 });
    expect(res2.total).toBe(7);
    expect(res2.logged).toBe(2);
    expect(res2.missing.map((m) => [m.exerciseId, m.occurrence, m.setIndex])).toEqual([
      ['snatch', 0, 1],
      ['snatch', 0, 2],
      ['snatch', 1, 1],
      ['snatch', 1, 2],
      ['back_squat', 0, 0],
    ]);
    expect(res2.missing).toHaveLength(5);
  });

  it('несуществующая сессия → честные нули', () => {
    const plan = planFixture();
    expect(missingPlannedSlots(plan, [], { week: 9, day: 1 })).toEqual({
      total: 0,
      logged: 0,
      missing: [],
      ambiguousSlots: [],
      warnings: [],
    });
  });
});

describe('единая политика плановых сетов: sessionSummary/cycleReport', () => {
  it('учитывают shared plannedSetsForExerciseSS (legacy без workSets, workSets: [] → 0)', () => {
    const legacyPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
    });
    const legacyEx = legacyPlan.weeksData[0].sessions[0].exercises[0];
    expect(plannedSetsForExerciseSS(legacyEx)).toBe(4);
    expect(sessionSummary(legacyPlan, [], { week: 1, day: 1 }).plannedSets).toBe(4);
    expect(cycleReport(legacyPlan, []).plannedSets).toBe(4);

    const emptyWsPlan = planWithSingleExercise({
      id: 'snatch',
      name: 'Рывок',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [] as StrengthSportSet[],
    });
    const emptyEx = emptyWsPlan.weeksData[0].sessions[0].exercises[0];
    expect(plannedSetsForExerciseSS(emptyEx)).toBe(0);
    expect(sessionSummary(emptyWsPlan, [], { week: 1, day: 1 }).plannedSets).toBe(0);
    expect(cycleReport(emptyWsPlan, []).plannedSets).toBe(0);

    const wsPlan = planFixture();
    expect(plannedSetsForExerciseSS(wsPlan.weeksData[0].sessions[0].exercises[0])).toBe(3);
    expect(sessionSummary(wsPlan, [], { week: 1, day: 1 }).plannedSets).toBe(4);
    // неделя 1: 3 (Рывок) + 1 (Присед) + 2 (Толчок день 2) = 6; неделя 2: 2 → итог 8.
    expect(cycleReport(wsPlan, []).plannedSets).toBe(8);
  });
});

describe('suggestNextWeight по канонической истории прошлой недели', () => {
  it('последняя запись прошлой недели made → плановый вес текущего сета недели 2', () => {
    const plan = planFixture();
    const week2Snatch = plan.weeksData[1].sessions[0].exercises[0];
    const logs: SSessionSetLog[] = [
      logEntry({ id: 'w1-s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({ id: 'w1-s1', week: 1, day: 1, setIndex: 1, actualWeightKg: 85, actualReps: 3, ts: 2000 }),
    ];
    const canonical = historyLogsForPlan(plan, logs);
    expect(suggestNextWeight(week2Snatch, 0, canonical, plan.id)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 1, canonical, plan.id)).toBe(95);
  });

  it('B-12: miss сета 0 → фактический вес без автоповышения; без истории сета — fallback; чужой planId игнорируется', () => {
    const plan = planFixture();
    const week2Snatch = plan.weeksData[1].sessions[0].exercises[0];
    const logs: SSessionSetLog[] = [
      logEntry({ id: 'w1-s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({
        id: 'w1-s2-miss',
        week: 1,
        day: 1,
        setIndex: 2,
        actualWeightKg: 77.5,
        actualReps: 1,
        made: false,
        missedReps: 1,
        ts: 3000,
      }),
      logEntry({
        id: 'foreign-miss',
        planId: 'other-plan',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 60,
        actualReps: 1,
        made: false,
        ts: 9999,
      }),
    ];
    const canonical = historyLogsForPlan(plan, logs);
    // B-12 (волна 21): у сета 0 есть своя запись (made, 80) → плановый вес 90;
    // для сета 1 своей истории нет → fallback на последнюю запись упражнения по ts (miss 77.5).
    expect(suggestNextWeight(week2Snatch, 0, canonical, plan.id)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 1, canonical, plan.id)).toBe(77.5);
    // Сырые логи: без planId чужой промах (60, ts 9999, сет 0) был бы учтён — фильтр planId обязателен (как в UI).
    expect(suggestNextWeight(week2Snatch, 0, logs, plan.id)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 0, logs)).toBe(60);
  });

  it('текущая неделя 2: made сет 0 → плановый вес следующего сета 95', () => {
    const plan = planFixture();
    const week2Snatch = plan.weeksData[1].sessions[0].exercises[0];
    const logs: SSessionSetLog[] = [
      logEntry({ id: 'w1-s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      logEntry({ id: 'w2-s0', week: 2, day: 1, setIndex: 0, actualWeightKg: 90, actualReps: 2, ts: 5000 }),
    ];
    const canonical = historyLogsForPlan(plan, logs);
    expect(suggestNextWeight(week2Snatch, 1, canonical, plan.id)).toBe(95);
  });

  it('currentSession: логи будущих сессий игнорируются, прошлые и текущая учитываются', () => {
    const plan = planFixture();
    const week1Snatch = plan.weeksData[0].sessions[0].exercises[0];
    const logs: SSessionSetLog[] = [
      // Прошлый/текущий сет 0 сделан.
      logEntry({ id: 'w1-s0', week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      // Будущая сессия недели 2 с более поздним ts и промахом — не должна влиять на просмотр недели 1.
      logEntry({
        id: 'future-miss',
        week: 2,
        day: 1,
        setIndex: 0,
        actualWeightKg: 60,
        actualReps: 1,
        made: false,
        missedReps: 1,
        ts: 9000,
      }),
    ];
    const canonical = historyLogsForPlan(plan, logs);
    // Без currentSession — последняя запись по ts (будущий промах) даёт 60.
    expect(suggestNextWeight(week1Snatch, 1, canonical, plan.id)).toBe(60);
    // С currentSession=week1/day1 будущий лог отброшен → последняя сделанная запись → план сета 2 (85).
    expect(suggestNextWeight(week1Snatch, 1, canonical, plan.id, { week: 1, day: 1 })).toBe(85);
    // Текущая сессия (не строго раньше) входит в фильтр «не позже текущей».
    const sameDay: SSessionSetLog[] = [
      logEntry({
        id: 'same-miss',
        week: 1,
        day: 1,
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 2000,
      }),
    ];
    expect(suggestNextWeight(week1Snatch, 1, sameDay, plan.id, { week: 1, day: 1 })).toBe(77.5);
  });
});
