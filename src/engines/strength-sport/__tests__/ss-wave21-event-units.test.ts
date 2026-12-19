/**
 * ss-wave21-event-units.test.ts — волна 21 (F-5): единицы стронг-ивентов (дистанция/время).
 *  - схема лога: makeSetLog actualDistanceM/actualTimeSec (конечные >0; 0/NaN/Infinity/skip не пишутся);
 *  - политика: event-сеты — полноценные попытки (attempts/made/makePct/skipped/adherence), но
 *    исключены из силового тоннажа/e1RM/весовых PR/7д-объёма в sessionSummary/sessionLogAnalytics/
 *    cycleReport/cyclePrEvents/buildLogProgress, а плановый тоннаж event-упражнений = 0;
 *  - buildEventUnitRecords: distance max, time min по бакетам (дистанция+вес; без дистанции —
 *    отдельный бакет), weightBest, тай-брейки, skipped/чужие планы/нулевые значения не мешают;
 *  - buildEventUnitPrEvents: хронология по ts, база без события, равные значения не PR, новый рекорд;
 *  - цели: loadEventGoals/saveEventGoal/removeEventGoal (sanitize/trim/cap/quota),
 *    evaluateEventGoal(s) (все условия одновременно, skipped/чужой planId не считаются);
 *  - CSV/JSON: SESSION_LOG_CSV_COLUMNS + actualDistanceM/actualTimeSec, roundtrip, валидация/merge;
 *  - eventSetMetricsFor/isEventExercise/plannedStrengthTonnageForExercise.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cyclePrEvents,
  cycleReport,
  makeSetLog,
  makeSkippedSetLog,
  sessionLogAnalytics,
  sessionSummary,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import { buildLogProgress, formatLogProgressText } from '../strength-sport-log-progress.engine';
import {
  EVENT_GOALS_CAP,
  EVENT_GOALS_KEY,
  buildEventUnitPrEvents,
  buildEventUnitRecords,
  evaluateEventGoal,
  evaluateEventGoals,
  eventGoalStorageKey,
  eventSetMetricsFor,
  formatEventUnitPrText,
  formatEventUnitRecordText,
  isEventExercise,
  isEventUnitLog,
  loadEventGoals,
  plannedStrengthTonnageForExercise,
  removeEventGoal,
  saveEventGoal,
  type EventUnitGoal,
} from '../strength-sport-event-units.engine';
import {
  SESSION_LOG_CSV_COLUMNS,
  buildSessionLogBackupJson,
  buildSessionLogCsv,
  importSessionLogJson,
  mergeSessionLogImport,
  parseSessionLogImportJson,
} from '../strength-sport-log-io.engine';
import type { StrengthSportExercise, StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const T0 = 1_800_000_000_000;
const PLAN_ID = 'p-ev';

function mkEx(over: Partial<StrengthSportExercise> & { id: string; name: string }): StrengthSportExercise {
  return {
    group: 'strongman',
    pattern: 'carry',
    role: 'primary',
    character: 'тяж',
    sets: 3,
    reps: '1',
    rir: 2,
    weight: 250,
    workSets: [],
    ...over,
  } as StrengthSportExercise;
}

function mkPlan(weeksData: StrengthSportPlan['weeksData'], id = PLAN_ID): StrengthSportPlan {
  return {
    id,
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData,
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 2,
      workMax: {},
    },
  } as unknown as StrengthSportPlan;
}

function yokeWorkSets() {
  return [
    { reps: 1, rir: 2, weight: 250, pct: 0, distanceM: 40, timeCapS: 60 },
    { reps: 1, rir: 2, weight: 250, pct: 0, distanceM: 40, timeCapS: 60 },
    { reps: 1, rir: 2, weight: 250, pct: 0, distanceM: 40, timeCapS: 60 },
  ];
}

/** План для политики: ивент yoke + силовой snatch + skipped farmers. */
function policyPlan(): StrengthSportPlan {
  return mkPlan([
    {
      week: 1,
      phase: 'accumulation',
      sessions: [
        {
          day: 1,
          week: 1,
          date: '2026-12-01',
          sessionTag: 'event_day',
          character: 'тяж',
          exercises: [
            mkEx({
              id: 'yoke_walk',
              name: 'Йок',
              sets: 1,
              workSets: [{ reps: 1, rir: 2, weight: 250, pct: 0, distanceM: 40, timeCapS: 60 }],
            }),
            mkEx({
              id: 'snatch',
              name: 'Рывок',
              group: 'olympic',
              pattern: 'snatch',
              sets: 1,
              workSets: [{ reps: 3, rir: 2, weight: 80, pct: 80 }],
            }),
          ],
        },
        {
          day: 2,
          week: 1,
          date: '2026-12-02',
          sessionTag: 'event_day',
          character: 'тяж',
          exercises: [
            mkEx({
              id: 'farmers_walk_heavy',
              name: 'Фермер',
              sets: 1,
              workSets: [{ reps: 1, rir: 2, weight: 120, pct: 0, distanceM: 40, timeCapS: 60 }],
            }),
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
          date: '2026-12-08',
          sessionTag: 'event_day',
          character: 'тяж',
          exercises: [
            mkEx({
              id: 'yoke_walk',
              name: 'Йок',
              sets: 1,
              workSets: [{ reps: 1, rir: 2, weight: 260, pct: 0, distanceM: 40, timeCapS: 60 }],
            }),
            mkEx({
              id: 'snatch',
              name: 'Рывок',
              group: 'olympic',
              pattern: 'snatch',
              sets: 1,
              workSets: [{ reps: 2, rir: 1, weight: 90, pct: 90 }],
            }),
          ],
        },
      ],
    },
  ]);
}

function baseParams(over: Partial<Parameters<typeof makeSetLog>[0]> = {}): Parameters<typeof makeSetLog>[0] {
  return {
    planId: PLAN_ID,
    week: 1,
    day: 1,
    sessionTag: 'event_day',
    exerciseId: 'yoke_walk',
    exerciseName: 'Йок',
    setIndex: 0,
    targetWeightKg: 250,
    targetReps: 1,
    actualWeightKg: 250,
    actualReps: 1,
    date: '2026-12-01',
    now: T0,
    ...over,
  };
}

function policyLogs(): SSessionSetLog[] {
  return [
    makeSetLog(baseParams({ actualDistanceM: 40, actualTimeSec: 45 })),
    makeSetLog(
      baseParams({
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        sessionTag: 'snatch_day',
        targetWeightKg: 80,
        targetReps: 3,
        actualWeightKg: 80,
        actualReps: 3,
      }),
    ),
    makeSkippedSetLog(
      baseParams({
        week: 1,
        day: 2,
        date: '2026-12-02',
        exerciseId: 'farmers_walk_heavy',
        exerciseName: 'Фермер',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 1,
        now: T0 + 1000,
      }),
    ),
    makeSetLog(
      baseParams({
        week: 2,
        day: 1,
        date: '2026-12-08',
        actualWeightKg: 260,
        targetWeightKg: 260,
        actualReps: 1,
        actualDistanceM: 45,
        actualTimeSec: 38,
        now: T0 + 5 * DAY,
      }),
    ),
    makeSetLog(
      baseParams({
        week: 2,
        day: 1,
        date: '2026-12-08',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        sessionTag: 'snatch_day',
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        now: T0 + 5 * DAY + 10,
      }),
    ),
  ];
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('F-5 схема лога: makeSetLog/makeSkippedSetLog/isEventUnitLog', () => {
  it('конечные >0 пишутся; 0/отрицательные/NaN/Infinity/пустые/skipped — не пишутся', () => {
    const ok = makeSetLog(baseParams({ actualDistanceM: 40.5, actualTimeSec: 38 }));
    expect(ok.actualDistanceM).toBe(40.5);
    expect(ok.actualTimeSec).toBe(38);

    const zero = makeSetLog(baseParams({ actualDistanceM: 0, actualTimeSec: 0 }));
    expect('actualDistanceM' in zero).toBe(false);
    expect('actualTimeSec' in zero).toBe(false);

    const invalid = makeSetLog(baseParams({ actualDistanceM: -5, actualTimeSec: Number.POSITIVE_INFINITY }));
    expect('actualDistanceM' in invalid).toBe(false);
    expect('actualTimeSec' in invalid).toBe(false);

    const nan = makeSetLog(baseParams({ actualDistanceM: Number.NaN, actualTimeSec: Number.NaN }));
    expect('actualDistanceM' in nan).toBe(false);
    expect('actualTimeSec' in nan).toBe(false);

    const skipped = makeSetLog(baseParams({ skipped: true, actualDistanceM: 40, actualTimeSec: 30 }));
    expect(skipped.skipped).toBe(true);
    expect('actualDistanceM' in skipped).toBe(false);
    expect('actualTimeSec' in skipped).toBe(false);

    const skip = makeSkippedSetLog(baseParams({ setIndex: 1 }));
    expect('actualDistanceM' in skip).toBe(false);
    expect('actualTimeSec' in skip).toBe(false);

    const legacy = makeSetLog(baseParams());
    expect('actualDistanceM' in legacy).toBe(false);
    expect('actualTimeSec' in legacy).toBe(false);
    expect(legacy.made).toBe(true);
  });

  it('isEventUnitLog: true для distance/time >0; false для skipped/нулей/обычной записи/не-объекта', () => {
    expect(isEventUnitLog({ actualDistanceM: 40 } as any)).toBe(true);
    expect(isEventUnitLog({ actualTimeSec: 30 } as any)).toBe(true);
    expect(isEventUnitLog({ actualDistanceM: 0 } as any)).toBe(false);
    expect(isEventUnitLog({ actualTimeSec: -1 } as any)).toBe(false);
    expect(isEventUnitLog({ skipped: true, actualDistanceM: 40 } as any)).toBe(false);
    expect(isEventUnitLog({ actualWeightKg: 80, actualReps: 3 } as any)).toBe(false);
    expect(isEventUnitLog(null)).toBe(false);
    expect(isEventUnitLog(undefined)).toBe(false);
    expect(isEventUnitLog([] as any)).toBe(false);
  });

  it('eventSetMetricsFor: приоритет workSet, фолбэк EVENT_META/carry/loading; обычный сет — не event', () => {
    const customCarry = eventSetMetricsFor({ weight: 120, reps: 1, distanceM: 30 }, 'custom_carry');
    expect(customCarry).toEqual({
      isEventSet: true,
      showDistanceInput: true,
      showTimeInput: false,
      plannedDistanceM: 30,
    });

    const timed = eventSetMetricsFor({ weight: 100, reps: 1, timeCapS: 45 }, 'timed_ev');
    expect(timed).toEqual({
      isEventSet: true,
      showDistanceInput: false,
      showTimeInput: true,
      plannedTimeCapS: 45,
    });

    const both = eventSetMetricsFor({ weight: 250, reps: 1, distanceM: 20, timeCapS: 60 }, 'yoke_walk');
    expect(both).toMatchObject({
      isEventSet: true,
      showDistanceInput: true,
      showTimeInput: true,
      plannedDistanceM: 20,
      plannedTimeCapS: 60,
    });

    // id из EVENT_META без полей workSet: фолбэк на defaultDistanceM/defaultTimeCapS
    const metaFallback = eventSetMetricsFor({ weight: 200, reps: 1 }, 'yoke_walk');
    expect(metaFallback).toMatchObject({
      isEventSet: true,
      showDistanceInput: true,
      showTimeInput: true,
      plannedDistanceM: 20,
      plannedTimeCapS: 60,
    });

    const normal = eventSetMetricsFor({ weight: 80, reps: 3 }, 'snatch');
    expect(normal).toEqual({
      isEventSet: false,
      showDistanceInput: false,
      showTimeInput: false,
    });
  });

  it('isEventExercise/plannedStrengthTonnageForExercise: event-сеты и упражнения не дают силового тоннажа', () => {
    expect(isEventExercise({ id: 'yoke_walk', workSets: [{ weight: 250, reps: 1, distanceM: 40 }] as any })).toBe(true);
    expect(isEventExercise({ id: 'snatch', workSets: [{ weight: 80, reps: 3 }] as any })).toBe(false);
    expect(isEventExercise({ id: 'yoke_walk' } as any)).toBe(true);
    expect(isEventExercise({ id: 'sandbag_load' } as any)).toBe(true);
    expect(isEventExercise({ id: 'snatch' } as any)).toBe(false);

    const strength = {
      id: 'snatch',
      workSets: [{ weight: 80, reps: 3 }],
    };
    expect(plannedStrengthTonnageForExercise(strength)).toBe(240);

    const eventOnly = {
      id: 'yoke_walk',
      workSets: [{ weight: 250, reps: 1, distanceM: 40, timeCapS: 60 }],
    };
    expect(plannedStrengthTonnageForExercise(eventOnly)).toBe(0);

    const mixed = {
      id: 'mixed_ev',
      workSets: [
        { weight: 80, reps: 3 },
        { weight: 250, reps: 1, distanceM: 40 },
        { weight: 250, reps: 1, timeCapS: 60 },
      ],
    };
    expect(plannedStrengthTonnageForExercise(mixed)).toBe(240);

    // legacy без workSets: обычное упражнение считается, event по id/мете — 0
    expect(plannedStrengthTonnageForExercise({ id: 'snatch', sets: 3, reps: '3', weight: 80 })).toBe(720);
    expect(plannedStrengthTonnageForExercise({ id: 'yoke_walk', sets: 2, reps: '1', weight: 250 })).toBe(0);
  });
});

describe('F-5 политика: event-сеты исключены из тоннажа/e1RM/весовых PR', () => {
  it('sessionSummary: attempts/made/completion включают event; volumeKg/e1rmByExercise/prs — нет', () => {
    const plan = policyPlan();
    const logs = policyLogs();

    const w1 = sessionSummary(plan, logs, { week: 1, day: 1 });
    expect(w1.loggedSets).toBe(2);
    expect(w1.madeSets).toBe(2);
    expect(w1.missedSets).toBe(0);
    expect(w1.completionPct).toBe(100);
    expect(w1.volumeKg).toBe(240); // 80×3; event 250×1 исключён
    expect(Object.keys(w1.e1rmByExercise)).toEqual(['snatch']);
    expect(w1.e1rmByExercise.yoke_walk).toBeUndefined();
    expect(w1.e1rmByExercise.snatch.e1rmKg).toBeCloseTo(88, 10);
    expect(w1.prs).toHaveLength(0);

    const w2 = sessionSummary(plan, logs, { week: 2, day: 1 });
    expect(w2.loggedSets).toBe(2);
    expect(w2.madeSets).toBe(2);
    expect(w2.volumeKg).toBe(180); // 90×2; event 260×1 исключён
    expect(Object.keys(w2.e1rmByExercise)).toEqual(['snatch']);
    expect(w2.e1rmByExercise.snatch.e1rmKg).toBeCloseTo(96, 10);
    expect(w2.e1rmByExercise.snatch.prevBestKg).toBeCloseTo(88, 10);
    expect(w2.e1rmByExercise.snatch.isPr).toBe(true);
    expect(w2.prs.map((p) => p.exerciseId)).toEqual(['snatch']);

    // skipped-only событие: слот закрыт, попыток нет
    const skipSession = sessionSummary(plan, logs, { week: 1, day: 2 });
    expect(skipSession.loggedSets).toBe(1);
    expect(skipSession.skippedSets).toBe(1);
    expect(skipSession.madeSets).toBe(0);
    expect(skipSession.volumeKg).toBe(0);
    expect(Object.keys(skipSession.e1rmByExercise)).toEqual([]);
  });

  it('cycleReport/cyclePrEvents: event-сеты — попытки, но не тоннаж и не e1RM-PR', () => {
    const plan = policyPlan();
    const logs = policyLogs();
    const report = cycleReport(plan, logs);
    expect(report.weeks[0]).toMatchObject({
      week: 1,
      loggedSets: 3,
      skippedSets: 1,
      volumeKg: 240,
      prs: 0,
    });
    expect(report.weeks[1]).toMatchObject({
      week: 2,
      loggedSets: 2,
      skippedSets: 0,
      volumeKg: 180,
      prs: 1,
    });
    expect(report.volumeKg).toBe(420); // 240 + 180; event-тоннаж не добавлен
    expect(report.loggedSets).toBe(5);
    expect(report.skippedSets).toBe(1);
    expect(report.madePct).toBe(100); // 4 made / 4 попытки

    const prs = cyclePrEvents(plan, logs);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ week: 2, exerciseId: 'snatch', e1rmKg: 96, prevBestKg: 88 });
    expect(prs.some((p) => p.exerciseId === 'yoke_walk')).toBe(false);
  });

  it('sessionLogAnalytics: attempts/byExercise учитывают event; 7д-объём — только силовой', () => {
    const plan = policyPlan();
    const logs = policyLogs();
    const nowMs = T0 + 6 * DAY;
    const a = sessionLogAnalytics(plan, logs, { nowMs });
    expect(a.totalSets).toBe(4); // 2 event + 2 snatch; skipped — не попытка
    expect(a.skippedSets).toBe(1);
    expect(a.madeSets).toBe(4);
    expect(a.makePct).toBe(100);
    const byEx = Object.fromEntries(a.byExercise.map((e) => [e.exerciseId, e]));
    expect(byEx.yoke_walk).toMatchObject({ attempts: 2, made: 2, makePct: 100 });
    expect(byEx.snatch).toMatchObject({ attempts: 2, made: 2, makePct: 100 });
    expect(byEx.farmers_walk_heavy).toBeUndefined();
    // 7д: 240 (snatch w1) + 180 (snatch w2); event 250×1 и 260×1 не входят
    expect(a.recent7dVolumeKg).toBe(420);
    expect(a.prev7dVolumeKg).toBe(0);
  });

  it('buildLogProgress: lifts/byWeek/weeks/totals/sessions без event-тоннажа/e1RM; eventRecords/PR заполнены', () => {
    const plan = policyPlan();
    const logs = policyLogs();
    const nowMs = T0 + 6 * DAY;
    const r = buildLogProgress(plan, logs, { nowMs })!;

    const yoke = r.lifts.find((l) => l.exerciseId === 'yoke_walk')!;
    expect(yoke.attempts).toBe(2);
    expect(yoke.made).toBe(2);
    expect(yoke.makePct).toBe(100);
    expect(yoke.bestE1rmKg).toBe(0);
    expect(yoke.bestWeightKg).toBe(0);
    expect(yoke.doneTonnageKg).toBe(0);
    expect(yoke.plannedTonnageKg).toBe(0);
    expect(yoke.plannedSets).toBe(2);
    expect(yoke.adherencePct).toBe(100);
    expect(yoke.byWeek).toHaveLength(2);
    expect(yoke.byWeek[0]).toMatchObject({
      week: 1,
      attempts: 1,
      made: 1,
      bestE1rmKg: 0,
      bestWeightKg: 0,
      doneTonnageKg: 0,
      plannedTonnageKg: 0,
      plannedSets: 1,
    });

    const farmers = r.lifts.find((l) => l.exerciseId === 'farmers_walk_heavy')!;
    expect(farmers).toMatchObject({ attempts: 0, made: 0, skipped: 1, adherencePct: 0 });
    expect(farmers.byWeek[0]).toMatchObject({ skipped: 1, attempts: 0, made: 0 });

    const snatch = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(snatch).toMatchObject({
      attempts: 2,
      made: 2,
      bestE1rmKg: 96,
      bestWeightKg: 90,
      doneTonnageKg: 420,
      plannedTonnageKg: 420,
    });

    expect(r.totals).toMatchObject({
      plannedSets: 5,
      doneSets: 5,
      skippedSets: 1,
      madeSets: 4,
      tonnagePlannedKg: 420,
      tonnageDoneKg: 420,
    });
    expect(r.weeks.map((w) => w.tonnageDoneKg)).toEqual([240, 180]);
    expect(r.weeks.map((w) => w.tonnagePlannedKg)).toEqual([240, 180]);
    expect(r.weeks[0].bestE1rmKg).toBe(88);
    expect(r.weeks[1].bestE1rmKg).toBe(96);

    const s1 = r.sessions.find((s) => s.week === 1 && s.day === 1)!;
    expect(s1).toMatchObject({ loggedSets: 2, madeSets: 2, volumeKg: 240 });
    const sSkip = r.sessions.find((s) => s.week === 1 && s.day === 2)!;
    expect(sSkip).toMatchObject({ loggedSets: 1, skippedSets: 1, volumeKg: 0 });

    expect(r.prEvents.map((p) => p.exerciseId)).toEqual(['snatch']);
    expect(r.eventRecords.length).toBeGreaterThan(0);
    expect(r.eventRecords.some((x) => x.exerciseId === 'yoke_walk' && x.kind === 'distance' && x.value === 45)).toBe(
      true,
    );
    expect(r.eventPrEvents.some((p) => p.exerciseId === 'yoke_walk' && p.kind === 'distance')).toBe(true);

    const text = formatLogProgressText(r);
    expect(text).toContain('Ивенты (дистанция/время');
    expect(text).toContain('дальше: 45 м');
    expect(text).toContain('PR ивентов');
    expect(text).toContain('дальше: 45 м (было 40 м)');
    expect(text).not.toContain('yoke_walk: e1RM');
  });
});

describe('F-5 buildEventUnitRecords: лучшие результаты и бакеты', () => {
  function recordsPlan(): StrengthSportPlan {
    return mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            date: '2026-12-01',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
          },
          {
            day: 2,
            week: 1,
            date: '2026-12-02',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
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
            date: '2026-12-08',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
          },
        ],
      },
    ]);
  }

  function recordsLogs(): SSessionSetLog[] {
    const row = (
      week: number,
      day: number,
      date: string,
      setIndex: number,
      ts: number,
      actualDistanceM: number,
      actualTimeSec: number,
      actualWeightKg: number,
      over: Partial<Parameters<typeof makeSetLog>[0]> = {},
    ) =>
      makeSetLog(
        baseParams({
          week,
          day,
          date,
          setIndex,
          now: ts,
          targetWeightKg: actualWeightKg,
          actualWeightKg,
          actualDistanceM,
          actualTimeSec,
          ...over,
        }),
      );
    return [
      row(1, 1, '2026-12-01', 0, 1000, 40, 45, 250),
      row(1, 1, '2026-12-01', 1, 1001, 50, 50, 250),
      row(1, 2, '2026-12-02', 0, 2000, 40, 42, 250),
      row(1, 2, '2026-12-02', 1, 2001, 50, 40, 260),
      // точный дубль лучшего времени в том же бакете (позже) — тай-брейк оставляет раннюю запись
      row(1, 2, '2026-12-02', 2, 2002, 50, 40, 260),
      row(2, 1, '2026-12-08', 0, 3000, 40, 39, 250),
      // skipped с огромными значениями — игнорируется
      {
        ...makeSkippedSetLog(
          baseParams({
            week: 2,
            day: 1,
            date: '2026-12-08',
            setIndex: 1,
            targetWeightKg: 999,
            targetReps: 1,
            now: 3100,
          }),
        ),
        actualDistanceM: 999,
        actualTimeSec: 1,
      } as SSessionSetLog,
      // чужой план — игнорируется
      makeSetLog(
        baseParams({
          planId: 'other-plan',
          week: 2,
          day: 1,
          date: '2026-12-08',
          setIndex: 2,
          targetWeightKg: 999,
          actualWeightKg: 999,
          actualDistanceM: 999,
          actualTimeSec: 1,
          now: 3200,
        }),
      ),
      // нулевые/отрицательные единицы — не event-запись
      makeSetLog(
        baseParams({
          week: 2,
          day: 1,
          date: '2026-12-08',
          setIndex: 2,
          targetWeightKg: 500,
          actualWeightKg: 500,
          actualDistanceM: 0,
          actualTimeSec: -5,
          now: 3300,
        }),
      ),
    ];
  }

  it('distanceBest (max, тай-брейк вес), timeBest по бакетам (dist+weight) и общий, weightBest; чужие/skipped/нули не мешают', () => {
    const plan = recordsPlan();
    const logs = recordsLogs();
    const snapshot = JSON.stringify(logs);
    const res = buildEventUnitRecords(plan, logs);
    // вход не мутирован
    expect(JSON.stringify(logs)).toBe(snapshot);

    expect(Object.keys(res.byExercise)).toEqual(['yoke_walk']);
    const ex = res.byExercise.yoke_walk;
    expect(ex.exerciseName).toBe('Йок');
    expect(ex.distanceBest).toMatchObject({
      kind: 'distance',
      value: 50,
      unit: 'м',
      weightKg: 260,
      week: 1,
      day: 2,
      date: '2026-12-02',
    });
    expect(ex.weightBest).toMatchObject({ kind: 'weight', value: 260, unit: 'кг', distanceM: 50, week: 1, day: 2 });

    // бакеты: (40,250)→39, (50,260)→40, (50,250)→50; сортировка: дистанция ↑, затем вес ↓
    expect(ex.timeBestByBucket.map((r) => [r.distanceM, r.weightKg, r.value])).toEqual([
      [40, 250, 39],
      [50, 260, 40],
      [50, 250, 50],
    ]);
    expect(ex.timeBest).toMatchObject({
      kind: 'time',
      value: 39,
      unit: 'с',
      distanceM: 40,
      weightKg: 250,
      week: 2,
      day: 1,
    });

    // плоские records: distance + 3 бакета time + weight
    expect(res.records.map((r) => r.kind)).toEqual(['distance', 'time', 'time', 'time', 'weight']);
    expect(res.distanceBests).toHaveLength(1);
    expect(res.weightBests).toHaveLength(1);
    expect(formatEventUnitRecordText(ex.distanceBest!)).toBe('Йок: дальше: 50 м · вес 260 кг · нед 1 · дн 2');
    expect(formatEventUnitRecordText(ex.timeBest!)).toBe(
      'Йок: быстрее: 39 с · дистанция 40 м · вес 250 кг · нед 2 · дн 1',
    );
  });

  it('записи без дистанции — отдельный бакет «без дистанции» (по exercise+weight)', () => {
    const plan = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            date: '2026-12-01',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [
              mkEx({
                id: 'husafell_carry',
                name: 'Хусафелл',
                workSets: [{ reps: 1, rir: 2, weight: 120, pct: 0, timeCapS: 60 }],
              }),
            ],
          },
        ],
      },
    ]);
    const logs = [
      makeSetLog(
        baseParams({
          exerciseId: 'husafell_carry',
          exerciseName: 'Хусафелл',
          targetWeightKg: 120,
          actualWeightKg: 120,
          actualTimeSec: 30,
          date: '2026-12-01',
          now: 1000,
        }),
      ),
      makeSetLog(
        baseParams({
          exerciseId: 'husafell_carry',
          exerciseName: 'Хусафелл',
          setIndex: 1,
          targetWeightKg: 120,
          actualWeightKg: 120,
          actualTimeSec: 28,
          date: '2026-12-01',
          now: 1100,
        }),
      ),
    ];
    const res = buildEventUnitRecords(plan, logs);
    const ex = res.byExercise.husafell_carry;
    expect(ex.distanceBest).toBeNull();
    expect(ex.weightBest).toMatchObject({ value: 120, kind: 'weight' });
    expect(ex.timeBestByBucket).toHaveLength(1);
    expect(ex.timeBest).toMatchObject({ value: 28, weightKg: 120 });
    expect('distanceM' in ex.timeBest!).toBe(false);
  });

  it('пустой журнал/только не-event записи → пустой результат', () => {
    const plan = policyPlan();
    expect(buildEventUnitRecords(plan, []).records).toEqual([]);
    const strengthOnly = makeSetLog(
      baseParams({
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        targetWeightKg: 80,
        targetReps: 3,
        actualWeightKg: 80,
        actualReps: 3,
      }),
    );
    expect(buildEventUnitRecords(plan, [strengthOnly]).records).toEqual([]);
  });
});

describe('F-5 buildEventUnitPrEvents: хронология, повторы, новый рекорд', () => {
  function prPlan(): StrengthSportPlan {
    return mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            date: '2026-12-01',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
          },
          {
            day: 2,
            week: 1,
            date: '2026-12-02',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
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
            date: '2026-12-08',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
          },
          {
            day: 2,
            week: 2,
            date: '2026-12-09',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [mkEx({ id: 'yoke_walk', name: 'Йок', workSets: yokeWorkSets() })],
          },
        ],
      },
    ]);
  }

  it('сортировка по ts (вход перемешан); база без события; равные/меньшие не PR; новый рекорд с previous', () => {
    const plan = prPlan();
    const mk = (
      week: number,
      day: number,
      date: string,
      setIndex: number,
      ts: number,
      actualDistanceM: number,
      actualTimeSec: number,
      actualWeightKg: number,
    ) =>
      makeSetLog(
        baseParams({
          week,
          day,
          date,
          setIndex,
          now: ts,
          targetWeightKg: actualWeightKg,
          actualWeightKg,
          actualDistanceM,
          actualTimeSec,
        }),
      );
    const A = mk(2, 1, '2026-12-08', 0, 3000, 45, 38, 260);
    const B = mk(1, 1, '2026-12-01', 0, 1000, 40, 45, 250); // база — не PR
    const C = mk(1, 2, '2026-12-02', 0, 2000, 40, 44, 250); // time 44 < 45 → PR
    const D = mk(2, 2, '2026-12-09', 0, 4000, 45, 38, 260); // равно лучшему — не PR
    const E = mk(2, 2, '2026-12-09', 1, 5000, 50, 40, 270); // distance 50>45, weight 270>260; time — новый бакет
    const skipped = {
      ...makeSkippedSetLog(
        baseParams({ week: 2, day: 2, date: '2026-12-09', setIndex: 2, now: 9000, targetWeightKg: 900 }),
      ),
      actualDistanceM: 900,
      actualTimeSec: 1,
      actualWeightKg: 900,
    } as SSessionSetLog;
    const other = makeSetLog(
      baseParams({
        planId: 'other',
        week: 2,
        day: 2,
        date: '2026-12-09',
        setIndex: 2,
        now: 9500,
        targetWeightKg: 999,
        actualWeightKg: 999,
        actualDistanceM: 999,
        actualTimeSec: 1,
      }),
    );

    const input = [E, skipped, D, A, other, C, B];
    const res = buildEventUnitPrEvents(plan, input);
    expect(res.map((e) => [e.kind, e.value, e.previous, e.week, e.day, e.unit])).toEqual([
      ['time', 44, 45, 1, 2, 'с'],
      ['distance', 45, 40, 2, 1, 'м'],
      ['weight', 260, 250, 2, 1, 'кг'],
      ['distance', 50, 45, 2, 2, 'м'],
      ['weight', 270, 260, 2, 2, 'кг'],
    ]);
    expect(res[0].exerciseName).toBe('Йок');
    expect(res[0].text).toBe('быстрее: 44 с (было 45 с)');
    expect(formatEventUnitPrText(res[1])).toBe('Йок: дальше: 45 м (было 40 м) · нед 2 · дн 1');
    expect(res[3].text).toBe('дальше: 50 м (было 45 м)');

    // первая (базовая) запись одна — событий нет
    expect(buildEventUnitPrEvents(plan, [B])).toEqual([]);
    // ухудшение/равенство не создают PR
    expect(
      buildEventUnitPrEvents(plan, [B, { ...B, id: 'b2', actualDistanceM: 39, actualTimeSec: 50, now: 1100 }]),
    ).toEqual([]);
  });

  it('time PR — только в том же бакете (дистанция+вес); быстрее на другой дистанции — не PR', () => {
    const plan = prPlan();
    const mk = (setIndex: number, ts: number, dist: number, time: number, weight: number) =>
      makeSetLog(
        baseParams({
          week: 1,
          day: 1,
          date: '2026-12-01',
          setIndex,
          now: ts,
          targetWeightKg: weight,
          actualWeightKg: weight,
          actualDistanceM: dist,
          actualTimeSec: time,
        }),
      );
    const logs = [
      mk(0, 1000, 40, 45, 250), // база: dist40/w250 time45
      mk(1, 2000, 50, 30, 250), // другой dist → новый бакет, не PR
      mk(2, 3000, 40, 44, 250), // тот же бакет → time PR 44 (было 45)
    ];
    const res = buildEventUnitPrEvents(plan, logs);
    const timeEvents = res.filter((e) => e.kind === 'time');
    expect(timeEvents).toHaveLength(1);
    expect(timeEvents[0]).toMatchObject({
      value: 44,
      previous: 45,
      week: 1,
      day: 1,
      exerciseId: 'yoke_walk',
      unit: 'с',
    });
    // weight не менялся → weight PR нет
    expect(res.some((e) => e.kind === 'weight')).toBe(false);
  });
});

describe('F-5 цели ивентов: storage (he_ss_event_goals_v1) и оценка', () => {
  it('константы и ключ map planId|exerciseId', () => {
    expect(EVENT_GOALS_KEY).toBe('he_ss_event_goals_v1');
    expect(EVENT_GOALS_CAP).toBe(200);
    expect(eventGoalStorageKey('p1', 'yoke_walk')).toBe('p1|yoke_walk');
    expect(eventGoalStorageKey('a|b', 'c')).toBe('a/b|c');
  });

  it('loadEventGoals: пусто/битый JSON/не объект → {}; sanitize/trim/fallback id/пустые поля отброшены', () => {
    expect(loadEventGoals()).toEqual({});
    localStorage.setItem(EVENT_GOALS_KEY, '{oops');
    expect(loadEventGoals()).toEqual({});
    localStorage.setItem(EVENT_GOALS_KEY, JSON.stringify([1, 2]));
    expect(loadEventGoals()).toEqual({});
    localStorage.setItem(EVENT_GOALS_KEY, JSON.stringify('str'));
    expect(loadEventGoals()).toEqual({});

    localStorage.setItem(
      EVENT_GOALS_KEY,
      JSON.stringify({
        'p1|yoke_walk': { exerciseId: '  yoke_walk ', distanceM: 60, timeSec: 0, weightKg: -5 },
        'p1|fallback': { distanceM: 15 },
        'p1|empty': { exerciseId: 'empty', distanceM: 0 },
        'p1|bad': { exerciseId: 'bad', distanceM: '60' },
        'p1|str': 'nope',
        'p1|array': [1],
        'p1|ok2': { exerciseId: 'ok2', timeSec: 30.5, weightKg: 200 },
      }),
    );
    const got = loadEventGoals();
    expect(Object.keys(got).sort()).toEqual(['p1|fallback', 'p1|ok2', 'p1|yoke_walk']);
    expect(got['p1|yoke_walk']).toEqual({ exerciseId: 'yoke_walk', distanceM: 60 });
    expect('timeSec' in got['p1|yoke_walk']).toBe(false);
    expect('weightKg' in got['p1|yoke_walk']).toBe(false);
    expect(got['p1|fallback']).toEqual({ exerciseId: 'fallback', distanceM: 15 });
    expect(got['p1|ok2']).toEqual({ exerciseId: 'ok2', timeSec: 30.5, weightKg: 200 });
  });

  it('saveEventGoal: upsert, trim, пустые не хранятся; невалидные → false; removeEventGoal удаляет только свой ключ', () => {
    expect(saveEventGoal('p1', { exerciseId: ' yoke_walk ', distanceM: 60, timeSec: 0, weightKg: Number.NaN })).toBe(
      true,
    );
    let all = JSON.parse(localStorage.getItem(EVENT_GOALS_KEY) || '{}');
    expect(all).toEqual({ 'p1|yoke_walk': { exerciseId: 'yoke_walk', distanceM: 60 } });

    expect(saveEventGoal('p1', { exerciseId: 'yoke_walk', distanceM: 70, weightKg: 260 })).toBe(true);
    all = JSON.parse(localStorage.getItem(EVENT_GOALS_KEY) || '{}');
    expect(all).toEqual({ 'p1|yoke_walk': { exerciseId: 'yoke_walk', distanceM: 70, weightKg: 260 } });

    expect(saveEventGoal('p2', { exerciseId: 'yoke_walk', timeSec: 40 })).toBe(true);
    expect(saveEventGoal('p1', { exerciseId: '', distanceM: 10 })).toBe(false);
    expect(saveEventGoal('p1', { exerciseId: 'snatch' })).toBe(false);
    expect(saveEventGoal('p1', { exerciseId: 'snatch', distanceM: -1, timeSec: 0, weightKg: Number.NaN })).toBe(false);
    expect(Object.keys(loadEventGoals()).sort()).toEqual(['p1|yoke_walk', 'p2|yoke_walk']);

    expect(removeEventGoal('p1', 'yoke_walk')).toBe(true);
    const after = loadEventGoals();
    expect(Object.keys(after)).toEqual(['p2|yoke_walk']);

    // удаление отсутствующей цели — идемпотентно
    expect(removeEventGoal('p1', 'absent')).toBe(true);
    expect(loadEventGoals()).toEqual(after);
  });

  it('cap 200: сохраняются последние 200 (свежий ключ в конце)', () => {
    for (let i = 0; i < EVENT_GOALS_CAP + 5; i++) {
      expect(saveEventGoal('p1', { exerciseId: `ex${i}`, distanceM: 10 + i })).toBe(true);
    }
    const all = loadEventGoals();
    const keys = Object.keys(all);
    expect(keys).toHaveLength(EVENT_GOALS_CAP);
    expect(keys[0]).toBe(`p1|ex5`);
    expect(keys[keys.length - 1]).toBe(`p1|ex${EVENT_GOALS_CAP + 4}`);
    // повторное сохранение существующего ключа переносит его в конец
    saveEventGoal('p1', { exerciseId: 'ex5', distanceM: 99 });
    const rotated = Object.keys(loadEventGoals());
    expect(rotated).toHaveLength(EVENT_GOALS_CAP);
    expect(rotated[rotated.length - 1]).toBe('p1|ex5');
    expect(loadEventGoals()['p1|ex5']).toEqual({ exerciseId: 'ex5', distanceM: 99 });
  });

  it('quota/storage errors: save/remove → false, load → {} (не бросает)', () => {
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(saveEventGoal('p1', { exerciseId: 'yoke_walk', distanceM: 60 })).toBe(false);
    expect(removeEventGoal('p1', 'yoke_walk')).toBe(false);
    setSpy.mockRestore();

    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadEventGoals()).toEqual({});
    getSpy.mockRestore();
  });

  function evalLogs(): SSessionSetLog[] {
    return [
      makeSetLog(
        baseParams({
          planId: 'p1',
          week: 1,
          day: 1,
          date: '2026-12-01',
          actualWeightKg: 250,
          actualDistanceM: 40,
          actualTimeSec: 45,
          now: 1000,
        }),
      ),
      makeSetLog(
        baseParams({
          planId: 'p1',
          week: 2,
          day: 1,
          date: '2026-12-08',
          actualWeightKg: 260,
          targetWeightKg: 260,
          actualDistanceM: 45,
          actualTimeSec: 50,
          now: 2000,
        }),
      ),
      {
        ...makeSkippedSetLog(
          baseParams({
            planId: 'p1',
            week: 2,
            day: 2,
            date: '2026-12-09',
            setIndex: 1,
            now: 2500,
            targetWeightKg: 999,
          }),
        ),
        actualWeightKg: 999,
        actualDistanceM: 999,
        actualTimeSec: 1,
      } as SSessionSetLog,
      makeSetLog(
        baseParams({
          planId: 'other',
          week: 1,
          day: 1,
          date: '2026-12-01',
          actualWeightKg: 300,
          targetWeightKg: 300,
          actualDistanceM: 80,
          actualTimeSec: 20,
          now: 3000,
        }),
      ),
    ];
  }

  it('evaluateEventGoal: ВСЕ условия одновременно; skipped/чужой planId не считаются; matched — самая ранняя', () => {
    const logs = evalLogs();
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 45 }, logs, 'p1')).toEqual({
      achieved: true,
      matched: {
        week: 2,
        day: 1,
        date: '2026-12-08',
        actualDistanceM: 45,
        actualTimeSec: 50,
        actualWeightKg: 260,
      },
    });
    // distance+weight одновременно: запись w2 (45/260) подходит
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 45, weightKg: 260 }, logs, 'p1').achieved).toBe(
      true,
    );
    // 45 м и 300 кг одновременно нет (300 кг только в чужом плане, 999 — skipped)
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 45, weightKg: 300 }, logs, 'p1')).toEqual({
      achieved: false,
    });
    // time ≤ 45: запись w1 (45 с) подходит
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', timeSec: 45 }, logs, 'p1')).toMatchObject({
      achieved: true,
      matched: { week: 1, day: 1 },
    });
    // time ≤ 44: w1 45 с и w2 50 с не подходят
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', timeSec: 44 }, logs, 'p1')).toEqual({ achieved: false });
    // time+dist+weight одновременно: w1 (40м,45с,250) подходит, w2 (45м,50с,260) — нет
    expect(
      evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 40, timeSec: 45, weightKg: 250 }, logs, 'p1').matched,
    ).toMatchObject({ week: 1, day: 1 });
    // 45м + ≤45с: w2 50с не подходит
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 45, timeSec: 45 }, logs, 'p1').achieved).toBe(false);
    // skipped-запись (999/1/999) не достигает цель
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 999 }, logs, 'p1').achieved).toBe(false);
    // фильтр planId: без p1 чужой план даёт 80 м / 300 кг / 20 с
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 80 }, logs, 'p1').achieved).toBe(false);
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 80 }, logs).achieved).toBe(true);
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', weightKg: 300 }, logs).achieved).toBe(true);
    // пустая/невалидная цель — false
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk' }, logs, 'p1')).toEqual({ achieved: false });
    expect(evaluateEventGoal({ exerciseId: '', distanceM: 10 }, logs, 'p1')).toEqual({ achieved: false });
    expect(evaluateEventGoal({ exerciseId: 'yoke_walk', distanceM: 0 }, logs, 'p1')).toEqual({ achieved: false });
  });

  it('evaluateEventGoals: только цели нужного плана; achieved/matched; key/goal сохранены', () => {
    const logs = evalLogs();
    const goals: Record<string, EventUnitGoal> = {
      'p1|yoke_walk': { exerciseId: 'yoke_walk', distanceM: 45, weightKg: 260 },
      'p1|far': { exerciseId: 'yoke_walk', distanceM: 100 },
      'p2|yoke_walk': { exerciseId: 'yoke_walk', distanceM: 10 },
      'p1|broken': { exerciseId: 'x' },
    };
    const res = evaluateEventGoals(goals, logs, 'p1');
    expect(res.map((r) => [r.key, r.achieved])).toEqual([
      ['p1|yoke_walk', true],
      ['p1|far', false],
    ]);
    expect(res[0].goal).toEqual({ exerciseId: 'yoke_walk', distanceM: 45, weightKg: 260 });
    expect(res[0].matched).toMatchObject({ week: 2, day: 1 });
    expect('matched' in res[1]).toBe(false);

    // без planId — planId берётся из ключа (p2|yoke_walk проверяется по логам p2 → нет записей)
    const all = evaluateEventGoals(goals, logs);
    expect(all.find((r) => r.key === 'p2|yoke_walk')!.achieved).toBe(false);
    expect(all.find((r) => r.key === 'p1|yoke_walk')!.achieved).toBe(true);
    expect(evaluateEventGoals(null, logs)).toEqual([]);
  });
});

describe('F-5 CSV/JSON: колонки actualDistanceM/actualTimeSec, roundtrip и валидация', () => {
  function eventLog(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
    return {
      id: 'p1|2026-12-01|w1|d1|yoke_walk|s0',
      planId: 'p1',
      date: '2026-12-01',
      week: 1,
      day: 1,
      sessionTag: 'event_day',
      exerciseId: 'yoke_walk',
      exerciseName: 'Йок',
      setIndex: 0,
      targetWeightKg: 250,
      targetReps: 1,
      actualWeightKg: 250,
      actualReps: 1,
      missedReps: 0,
      made: true,
      ts: T0,
      ...over,
    } as SSessionSetLog;
  }

  it('SESSION_LOG_CSV_COLUMNS: добавлены actualDistanceM/actualTimeSec в конец; пустые → пустые ячейки', () => {
    expect(SESSION_LOG_CSV_COLUMNS[SESSION_LOG_CSV_COLUMNS.length - 2]).toBe('actualDistanceM');
    expect(SESSION_LOG_CSV_COLUMNS[SESSION_LOG_CSV_COLUMNS.length - 1]).toBe('actualTimeSec');
    const header = SESSION_LOG_CSV_COLUMNS.join(';');
    expect(header.endsWith(';occurrence;actualDistanceM;actualTimeSec')).toBe(true);

    const withEvent = buildSessionLogCsv([eventLog({ actualDistanceM: 40, actualTimeSec: 38.5 })]).split('\n');
    expect(withEvent[1].endsWith(';40;38.5')).toBe(true);
    const plain = buildSessionLogCsv([eventLog()]).split('\n');
    expect(plain[1].endsWith(';;')).toBe(true);
  });

  it('JSON roundtrip сохраняет actualDistanceM/actualTimeSec (включая пропуск полей) без warnings', () => {
    const logs = [eventLog({ id: 'a', actualDistanceM: 40, actualTimeSec: 38.5 }), eventLog({ id: 'b', setIndex: 1 })];
    const json = buildSessionLogBackupJson(logs);
    const res = parseSessionLogImportJson(json);
    expect(res.ok).toBe(true);
    expect(res.warnings).toEqual([]);
    expect(res.logs).toEqual(logs);
    expect(res.logs![0].actualDistanceM).toBe(40);
    expect(res.logs![0].actualTimeSec).toBe(38.5);
    expect('actualDistanceM' in res.logs![1]).toBe(false);
    expect('actualTimeSec' in res.logs![1]).toBe(false);
  });

  it('parse: валидные >0 принимаются; 0/отрицательные/строки/NaN снимаются с предупреждением', () => {
    const raw = {
      planId: 'p9',
      date: '2026-12-05',
      week: 1,
      day: 1,
      sessionTag: 'event_day',
      exerciseId: 'yoke_walk',
      exerciseName: 'Йок',
      setIndex: 0,
      targetWeightKg: 250,
      targetReps: 1,
      actualWeightKg: 250,
      actualReps: 1,
      missedReps: 0,
      actualDistanceM: 42.5,
      actualTimeSec: 39,
    };
    const good = parseSessionLogImportJson(JSON.stringify([raw]));
    expect(good.ok).toBe(true);
    expect(good.warnings).toEqual([]);
    expect(good.logs![0].actualDistanceM).toBe(42.5);
    expect(good.logs![0].actualTimeSec).toBe(39);

    const bad = parseSessionLogImportJson(
      JSON.stringify([
        { ...raw, actualDistanceM: 0, actualTimeSec: -5 },
        { ...raw, setIndex: 1, actualDistanceM: '40', actualTimeSec: null },
      ]),
    );
    expect(bad.ok).toBe(true);
    expect(bad.logs).toHaveLength(2);
    expect('actualDistanceM' in bad.logs![0]).toBe(false);
    expect('actualTimeSec' in bad.logs![0]).toBe(false);
    expect('actualDistanceM' in bad.logs![1]).toBe(false);
    expect('actualTimeSec' in bad.logs![1]).toBe(false);
    const warnings = bad.warnings!.join('\n');
    expect(warnings).toContain('поле actualDistanceM 0 снято');
    expect(warnings).toContain('поле actualTimeSec -5 снято');
    expect(warnings).toContain('поле actualDistanceM "40" снято');
  });

  it('merge/import: одинаковые event-поля → skipped; изменённые → updated; import сохраняет в localStorage', () => {
    const a = eventLog({ id: 'a', actualDistanceM: 40, actualTimeSec: 45 });
    const same = mergeSessionLogImport([a], [{ ...a }]);
    expect(same).toMatchObject({ added: 0, updated: 0, skipped: 1 });
    expect(same.logs).toEqual([a]);

    const changed = mergeSessionLogImport([a], [{ ...a, actualDistanceM: 45 }]);
    expect(changed).toMatchObject({ added: 0, updated: 1, skipped: 0 });
    expect(changed.logs[0].actualDistanceM).toBe(45);

    const rem = mergeSessionLogImport([a], [eventLog({ id: 'a' })]);
    expect(rem).toMatchObject({ updated: 1 });
    expect('actualDistanceM' in rem.logs[0]).toBe(false);

    const res = importSessionLogJson(buildSessionLogBackupJson([a]));
    expect(res).toMatchObject({ ok: true, added: 1, updated: 0, skipped: 0, saved: true });
    expect(JSON.parse(localStorage.getItem('he_ss_session_log_v1') || '[]')[0]).toMatchObject({
      actualDistanceM: 40,
      actualTimeSec: 45,
    });
  });
});
