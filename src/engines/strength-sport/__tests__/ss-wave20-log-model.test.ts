/**
 * ss-wave20-log-model.test.ts — модель лога v3 (волна 20): B-3 `skipped` + B-4 `occurrence`.
 *
 * B-3 (skipped): пропуск закрывает плановый слот (не missing, входит в loggedSets/doneSets),
 * но не является попыткой: не входит в attempts/made/makePct/missed/missedReps/тоннаж/объём/
 * e1RM/PR/advisories/replan-факт/калибровку/closed-loop/«след. вес»/прошлые значения.
 * Реальная запись того же слота всегда побеждает skipped (даже с большим ts).
 *
 * B-4 (occurrence): дубли exerciseId в одном дне различаются 0-based occurrence вхождения;
 * ключ слота получает `#occ` только при occurrence > 0 (старые логи без occurrence = 0/первое
 * вхождение, ключ без суффикса; миграция не нужна). Дубли считаются отдельными слотами.
 */
import { describe, expect, it } from 'vitest';
import {
  appendSessionSetLog,
  buildSessionReportText,
  cyclePrEvents,
  cycleReport,
  formatSessionAnalyticsText,
  makeSetLog,
  makeSkippedSetLog,
  sessionLogAnalytics,
  sessionSummary,
  suggestNextWeight,
  upsertSessionSetLog,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import {
  buildWeekProgress,
  canonicalPlanLogs,
  comparePlanWeeksActual,
  uniquePlanLogsByWeek,
} from '../strength-sport-plan-history.engine';
import {
  historyLogsForPlan,
  lastActualForSlot,
  missingPlannedSlots,
  plannedSlotsForSession,
  previousValuesForExercise,
} from '../strength-sport-runner-history.engine';
import { buildLogProgress, formatLogProgressText } from '../strength-sport-log-progress.engine';
import { replanRemainder } from '../strength-sport-replan.engine';
import { calibrateWorkMaxFromLogs } from '../strength-sport-pm-calibration.engine';
import { buildClosedLoopAdvice } from '../strength-sport-closed-loop.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

const round1 = (n: number): number => Math.round(n * 10) / 10;

function ex(
  id: string,
  name: string,
  workSets: Array<{ weight: number; reps: number; pct?: number }>,
  extra: Record<string, unknown> = {},
): any {
  return {
    id,
    name,
    group: 'olympic',
    pattern: 'snatch',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: String(workSets[0]?.reps ?? 1),
    rir: 2,
    weight: workSets[0]?.weight ?? 0,
    workSets: workSets.map((ws) => ({ ...ws, rir: 2 })),
    ...extra,
  };
}

function makePlan(): StrengthSportPlan {
  return {
    id: 'p-w20',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 150 },
      userWorkMaxKeys: [],
    },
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
              ex('snatch', 'Рывок', [
                { weight: 80, reps: 3, pct: 80 },
                { weight: 85, reps: 3, pct: 85 },
                { weight: 90, reps: 2, pct: 90 },
              ]),
              ex('back_squat', 'Присед', [{ weight: 120, reps: 5, pct: 70 }], {
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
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
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              ex('snatch', 'Рывок', [
                { weight: 90, reps: 2, pct: 90 },
                { weight: 95, reps: 2, pct: 95 },
              ]),
              ex('back_squat', 'Присед', [{ weight: 125, reps: 3, pct: 80 }], {
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
              }),
            ],
          },
        ],
      },
    ],
  } as unknown as StrengthSportPlan;
}

/** План с двумя карточками back_squat в одном дне (occurrence 0: 2 сета; occurrence 1: 2 сета) + snatch. */
function makeDupPlan(): StrengthSportPlan {
  const exercises = () => [
    ex(
      'back_squat',
      'Присед',
      [
        { weight: 100, reps: 5 },
        { weight: 105, reps: 5 },
      ],
      {
        group: 'legs',
        pattern: 'squat',
        role: 'accessory',
      },
    ),
    ex(
      'back_squat',
      'Присед (2)',
      [
        { weight: 110, reps: 3 },
        { weight: 115, reps: 3 },
      ],
      {
        group: 'legs',
        pattern: 'squat',
        role: 'accessory',
      },
    ),
    ex('snatch', 'Рывок', [{ weight: 80, reps: 3 }]),
  ];
  return {
    id: 'p-dup',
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
        sessions: [{ day: 1, week: 1, sessionTag: 'snatch_day', character: 'тяж', exercises: exercises() }],
      },
      {
        week: 2,
        phase: 'intensification',
        sessions: [{ day: 1, week: 2, sessionTag: 'snatch_day', character: 'тяж', exercises: exercises() }],
      },
    ],
  } as unknown as StrengthSportPlan;
}

function mkLog(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: 'log-default',
    planId: 'p-w20',
    date: '2026-12-10',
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

function mkSkip(over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: 'skip-default',
    planId: 'p-w20',
    date: '2026-12-10',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 0,
    actualReps: 0,
    missedReps: 0,
    made: false,
    skipped: true,
    ts: 2000,
    ...over,
  };
}

const BASE_MAKE_PARAMS = {
  planId: 'p-w20',
  week: 1,
  day: 1,
  sessionTag: 'snatch_day',
  exerciseId: 'snatch',
  exerciseName: 'Рывок',
  setIndex: 0,
  targetWeightKg: 80,
  targetReps: 3,
  actualWeightKg: 0,
  actualReps: 0,
};

describe('B-3: skipped — запись пропуска (makeSetLog/makeSkippedSetLog)', () => {
  it('makeSkippedSetLog: цель из плана, actual=0, made=false, skipped=true, missedReps=0, валидные id/поля/ts/date, без rpe', () => {
    const now = new Date(2026, 11, 16, 12, 0, 0).getTime();
    const e = makeSkippedSetLog({
      ...BASE_MAKE_PARAMS,
      setIndex: 1,
      targetWeightKg: 85,
      date: '2026-12-16',
      now,
      note: 'устал',
    });
    expect(e.skipped).toBe(true);
    expect(e.made).toBe(false);
    expect(e.actualWeightKg).toBe(0);
    expect(e.actualReps).toBe(0);
    expect(e.missedReps).toBe(0);
    expect(e.targetWeightKg).toBe(85);
    expect(e.targetReps).toBe(3);
    expect(e.planId).toBe('p-w20');
    expect(e.week).toBe(1);
    expect(e.day).toBe(1);
    expect(e.exerciseId).toBe('snatch');
    expect(e.setIndex).toBe(1);
    expect(e.date).toBe('2026-12-16');
    expect(e.ts).toBe(now);
    expect(e.id).toContain('p-w20');
    expect(e.id).toContain('snatch');
    expect('occurrence' in e).toBe(false);
    expect('rpe' in e).toBe(false);
    expect(e.note).toBe('устал');
  });

  it('makeSetLog skipped:true принудительно обнуляет факт; legacy без skipped не получает новых полей', () => {
    const s = makeSetLog({
      ...BASE_MAKE_PARAMS,
      actualWeightKg: 99,
      actualReps: 5,
      markedMiss: true,
      skipped: true,
      rpe: 9,
      date: '2026-12-16',
      now: 1000,
    });
    expect(s.skipped).toBe(true);
    expect(s.made).toBe(false);
    expect(s.actualWeightKg).toBe(0);
    expect(s.actualReps).toBe(0);
    expect(s.missedReps).toBe(0);
    expect('rpe' in s).toBe(false);

    const legacy = makeSetLog({
      ...BASE_MAKE_PARAMS,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: 1000,
    });
    expect('skipped' in legacy).toBe(false);
    expect('occurrence' in legacy).toBe(false);
    expect(legacy.made).toBe(true);
    expect(legacy.missedReps).toBe(0);
  });

  it('occurrence > 0 пишется в запись и id, 0/undefined — не пишутся; id дублей уникальны', () => {
    const a = makeSetLog({ ...BASE_MAKE_PARAMS, occurrence: 0, date: '2026-12-16', now: 1000 });
    const b = makeSetLog({ ...BASE_MAKE_PARAMS, occurrence: 2, date: '2026-12-16', now: 1000 });
    const c = makeSetLog({ ...BASE_MAKE_PARAMS, date: '2026-12-16', now: 1000 });
    expect('occurrence' in a).toBe(false);
    expect('occurrence' in c).toBe(false);
    expect(a.id).toBe(c.id);
    expect(b.occurrence).toBe(2);
    expect(b.id).not.toBe(a.id);
    expect(b.id).toContain('#2');
  });

  it('upsert/append: skipped и реальная запись того же слота заменяют друг друга; occurrence 0 и 1 — разные слоты', () => {
    const made = makeSetLog({
      ...BASE_MAKE_PARAMS,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: 1000,
    });
    const skip = makeSkippedSetLog({ ...BASE_MAKE_PARAMS, date: '2026-12-16', now: 2000 });
    let list = upsertSessionSetLog([], made);
    list = upsertSessionSetLog(list, skip);
    expect(list).toHaveLength(1);
    expect(list[0].skipped).toBe(true);
    expect(list[0].made).toBe(false);

    const madeAgain = makeSetLog({
      ...BASE_MAKE_PARAMS,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: 3000,
    });
    list = upsertSessionSetLog(list, madeAgain);
    expect(list).toHaveLength(1);
    expect(list[0].skipped).toBeUndefined();
    expect(list[0].made).toBe(true);

    const occ1Skip = makeSkippedSetLog({ ...BASE_MAKE_PARAMS, occurrence: 1, date: '2026-12-16', now: 4000 });
    list = upsertSessionSetLog(list, occ1Skip);
    expect(list).toHaveLength(2);
    expect(list.map((x) => x.occurrence ?? 0)).toEqual([0, 1]);
    expect(list[1].skipped).toBe(true);

    // append дедуплицирует по id: тот же слот occ1 (другой статус) — замена, не дубль.
    const appended = appendSessionSetLog(list, occ1Skip);
    expect(appended).toHaveLength(2);
    const occ1Made = makeSetLog({
      ...BASE_MAKE_PARAMS,
      occurrence: 1,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: 5000,
    });
    const appendedMade = appendSessionSetLog(list, occ1Made);
    expect(appendedMade).toHaveLength(2);
    expect(appendedMade[1].made).toBe(true);
  });
});

describe('B-3/B-4: canonicalPlanLogs — skipped vs реальная запись, occurrence', () => {
  it('реальная запись слота побеждает skipped даже с меньшим ts; невалидная реальная — тоже; skipped vs skipped — ts > позиция', () => {
    const plan = makePlan();
    const real = mkLog({ id: 'real', ts: 1000 });
    const skippedNewer = mkSkip({ id: 'skip-newer', ts: 9000 });
    expect(canonicalPlanLogs(plan, [real, skippedNewer]).map((x) => x.id)).toEqual(['real']);
    expect(canonicalPlanLogs(plan, [skippedNewer, real]).map((x) => x.id)).toEqual(['real']);

    const realInvalid = mkLog({
      id: 'real-invalid',
      actualWeightKg: Number.NaN,
      actualReps: 3,
      ts: 500,
      made: false,
    });
    expect(canonicalPlanLogs(plan, [realInvalid, skippedNewer]).map((x) => x.id)).toEqual(['real-invalid']);

    const skipOld = mkSkip({ id: 'skip-old', ts: 1000 });
    expect(canonicalPlanLogs(plan, [skipOld, skippedNewer]).map((x) => x.id)).toEqual(['skip-newer']);
    const skipEqA = mkSkip({ id: 'skip-eq-a', ts: 1000 });
    const skipEqB = mkSkip({ id: 'skip-eq-b', ts: 1000 });
    expect(canonicalPlanLogs(plan, [skipEqA, skipEqB]).map((x) => x.id)).toEqual(['skip-eq-b']);
  });

  it('дубли exerciseId: occurrence 0 и 1 — разные слоты, canonical сохраняет обе записи; legacy без occurrence = occ 0', () => {
    const plan = makePlan();
    const occ0 = mkLog({ id: 'o0', setIndex: 0, ts: 1000 });
    const occ1 = mkLog({ id: 'o1', setIndex: 0, occurrence: 1, actualWeightKg: 100, actualReps: 5, ts: 1000 });
    const skip0 = mkSkip({ id: 's0', setIndex: 0 });
    const skip1 = mkSkip({ id: 's1', setIndex: 0, occurrence: 1 });
    const res = canonicalPlanLogs(plan, [occ0, occ1, skip0, skip1]);
    expect(res.map((x) => x.id)).toEqual(['o0', 'o1']);
    expect(res[0].occurrence).toBeUndefined();
    expect(res[1].occurrence).toBe(1);

    // Legacy-запись без occurrence конкурирует с явной occurrence: 0 (тот же слот).
    const legacy = mkLog({ id: 'legacy', setIndex: 0, ts: 500 });
    const explicit0 = mkLog({ id: 'explicit0', setIndex: 0, occurrence: 0, ts: 700 });
    const legacyRes = canonicalPlanLogs(plan, [legacy, explicit0]);
    expect(legacyRes).toHaveLength(1);
    expect(legacyRes[0].id).toBe('explicit0');
  });
});

describe('B-3: sessionSummary — skipped закрывает слот, но не попытка', () => {
  it('skipped не входит в made/missedReps/volume/e1RM/PR, но в loggedSets/completionPct/skippedSets', () => {
    const plan = makePlan();
    const made0 = mkLog({ id: 'm0', setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 });
    const skip1 = mkSkip({ id: 's1', setIndex: 1, targetWeightKg: 85, targetReps: 3, ts: 2000 });
    const skip2 = mkSkip({ id: 's2', setIndex: 2, targetWeightKg: 90, targetReps: 2, ts: 3000 });
    const skipSq = mkSkip({
      id: 'ssq',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 120,
      targetReps: 5,
      ts: 4000,
    });
    const s = sessionSummary(plan, [made0, skip1, skip2, skipSq], { week: 1, day: 1 });
    expect(s.plannedSets).toBe(4);
    expect(s.loggedSets).toBe(4); // слоты закрыты пропуском
    expect(s.skippedSets).toBe(3);
    expect(s.madeSets).toBe(1);
    expect(s.missedSets).toBe(0); // skipped — не промах и не попытка
    expect(s.missedReps).toBe(0);
    expect(s.volumeKg).toBe(240); // только 80×3
    expect(s.completionPct).toBe(100);
    expect(Object.keys(s.e1rmByExercise)).toEqual(['snatch']);
    expect(s.e1rmByExercise.snatch.e1rmKg).toBeCloseTo(88, 10);
    expect(s.e1rmByExercise.back_squat).toBeUndefined();
    expect(s.prs).toEqual([]);
  });

  it('skipped в прошлой неделе не создаёт историю/prevBest=0 → не PR; реальная запись перебивает skipped того же слота', () => {
    const plan = makePlan();
    const week1Skip = mkSkip({ id: 'w1-skip', week: 1, setIndex: 0, ts: 1000 });
    const week2Made = mkLog({
      id: 'w2-made',
      week: 2,
      setIndex: 0,
      targetWeightKg: 90,
      targetReps: 2,
      actualWeightKg: 90,
      actualReps: 2,
      ts: 2000,
    });
    const s2 = sessionSummary(plan, [week1Skip, week2Made], { week: 2, day: 1 });
    expect(s2.madeSets).toBe(1);
    expect(s2.loggedSets).toBe(1);
    expect(s2.skippedSets).toBe(0);
    expect(s2.e1rmByExercise.snatch.prevBestKg).toBeNull();
    expect(s2.e1rmByExercise.snatch.isPr).toBe(false);
    expect(s2.prs).toEqual([]);

    const week1Made = mkLog({ id: 'w1-made', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 });
    const week1SkipNewer = mkSkip({ id: 'w1-skip-newer', week: 1, setIndex: 0, ts: 9000 });
    const s2b = sessionSummary(plan, [week1Made, week1SkipNewer, week2Made], { week: 2, day: 1 });
    expect(s2b.e1rmByExercise.snatch.prevBestKg as number).toBeCloseTo(88, 10);
    expect(s2b.e1rmByExercise.snatch.isPr).toBe(true);
    expect(s2b.prs.map((p) => p.exerciseId)).toEqual(['snatch']);
  });

  it('legacy-записи без skipped: поведение как раньше (logged/made/missed/volume/completionPct)', () => {
    const plan = makePlan();
    const made = mkLog({ id: 'l-made', setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 });
    const miss = mkLog({
      id: 'l-miss',
      setIndex: 1,
      targetWeightKg: 85,
      targetReps: 3,
      actualWeightKg: 85,
      actualReps: 2,
      missedReps: 1,
      made: false,
      ts: 1100,
    });
    const s = sessionSummary(plan, [made, miss], { week: 1, day: 1 });
    expect(s).toMatchObject({
      plannedSets: 4,
      loggedSets: 2,
      skippedSets: 0,
      madeSets: 1,
      missedSets: 1,
      missedReps: 1,
      volumeKg: 410,
      completionPct: 50,
    });
  });
});

describe('B-4: дубли exerciseId по occurrence в sessionSummary/cycleReport', () => {
  it('sessionSummary считает обе карточки раздельно: planned = сумма, закрытые слоты по occurrence', () => {
    const plan = makeDupPlan();
    const logs = [
      mkLog({
        id: 'o0s0',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: 1000,
      }),
      mkLog({
        id: 'o0s1',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 1,
        targetWeightKg: 105,
        targetReps: 5,
        actualWeightKg: 105,
        actualReps: 5,
        ts: 1100,
      }),
      mkLog({
        id: 'o1s0',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 0,
        occurrence: 1,
        targetWeightKg: 110,
        targetReps: 3,
        actualWeightKg: 110,
        actualReps: 3,
        ts: 1200,
      }),
      mkSkip({
        id: 'o1s1-skip',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 1,
        occurrence: 1,
        targetWeightKg: 115,
        targetReps: 3,
        ts: 1300,
      }),
      mkSkip({
        id: 'sn-skip',
        planId: 'p-dup',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        ts: 1400,
      }),
    ];
    const s = sessionSummary(plan, logs, { week: 1, day: 1 });
    expect(s.plannedSets).toBe(5); // 2 + 2 + 1
    expect(s.loggedSets).toBe(5);
    expect(s.skippedSets).toBe(2);
    expect(s.madeSets).toBe(3);
    expect(s.missedSets).toBe(0);
    expect(s.volumeKg).toBe(500 + 525 + 330);
    expect(s.completionPct).toBe(100);
    expect(s.e1rmByExercise.back_squat.e1rmKg).toBeCloseTo(122.5, 10); // 105×5 по Эпли
    expect(s.e1rmByExercise.snatch).toBeUndefined();

    // Убираем лог occ1 set0 — слоты occ0 не затронуты (ключи по occurrence).
    const withoutOcc1 = sessionSummary(
      plan,
      logs.filter((l) => l.id !== 'o1s0'),
      { week: 1, day: 1 },
    );
    expect(withoutOcc1.madeSets).toBe(2);
    expect(withoutOcc1.volumeKg).toBe(1025);
  });

  it('cycleReport/cyclePrEvents: обе occurrence-карточки в недельных счётчиках и PR', () => {
    const plan = makeDupPlan();
    // week1: snatch 80×3 (e1RM 88) + back_squat occ0 100×5 (e1RM 116.7);
    // week2: back_squat occ1 115×3 (e1RM 126.5 > 116.7 → PR) + occ0 100×5 (равно базе → не PR).
    const logs = [
      mkLog({
        id: 'w1-sn',
        planId: 'p-dup',
        week: 1,
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        actualWeightKg: 80,
        actualReps: 3,
        ts: 1000,
      }),
      mkLog({
        id: 'w1-o0',
        planId: 'p-dup',
        week: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: 1100,
      }),
      mkLog({
        id: 'w2-o1',
        planId: 'p-dup',
        week: 2,
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 0,
        occurrence: 1,
        targetWeightKg: 115,
        targetReps: 3,
        actualWeightKg: 115,
        actualReps: 3,
        ts: 2000,
      }),
      mkLog({
        id: 'w2-o0',
        planId: 'p-dup',
        week: 2,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: 2100,
      }),
    ];
    const rep = cycleReport(plan, logs);
    expect(rep.weeks[0]).toMatchObject({ week: 1, plannedSets: 5, loggedSets: 2, prs: 0 });
    const w2 = rep.weeks.find((w) => w.week === 2)!;
    expect(w2.plannedSets).toBe(5);
    expect(w2.loggedSets).toBe(2);
    expect(w2.skippedSets).toBe(0);
    expect(w2.madePct).toBe(100);
    expect(w2.volumeKg).toBe(345 + 500);
    expect(w2.prs).toBe(1);
    expect(cyclePrEvents(plan, logs)).toEqual([
      { week: 2, exerciseId: 'back_squat', exerciseName: 'Присед (2)', e1rmKg: 126.5, prevBestKg: 116.7 },
    ]);
  });
});

describe('B-3: cycleReport/cyclePrEvents/buildSessionReportText — skipped', () => {
  it('loggedSets включает skipped; skippedSets; madePct = made/попытки; объём/промахи/PR без skipped', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      mkLog({ id: 'w1-m', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      mkLog({
        id: 'w1-miss',
        week: 1,
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 3,
        actualWeightKg: 85,
        actualReps: 2,
        missedReps: 1,
        made: false,
        ts: 1100,
      }),
      mkSkip({ id: 'w1-skip', week: 1, setIndex: 2, targetWeightKg: 90, targetReps: 2, ts: 1200 }),
      mkSkip({
        id: 'w1-sq-skip',
        week: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        ts: 1300,
      }),
      mkLog({
        id: 'w2-m',
        week: 2,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        ts: 2000,
      }),
      mkSkip({ id: 'w2-skip', week: 2, setIndex: 1, targetWeightKg: 95, targetReps: 2, ts: 2100 }),
      mkSkip({
        id: 'w2-sq-skip',
        week: 2,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 125,
        targetReps: 3,
        ts: 2200,
      }),
    ];
    const report = cycleReport(plan, logs);
    const w1 = report.weeks[0];
    expect(w1).toMatchObject({
      week: 1,
      plannedSets: 4,
      loggedSets: 4,
      skippedSets: 2,
      volumeKg: 410,
      madePct: 50,
      missedReps: 1,
      prs: 0,
    });
    const w2 = report.weeks[1];
    expect(w2).toMatchObject({
      week: 2,
      plannedSets: 3,
      loggedSets: 3,
      skippedSets: 2,
      volumeKg: 180,
      madePct: 100,
      missedReps: 0,
      prs: 1,
    });
    expect(report).toMatchObject({
      plannedSets: 7,
      loggedSets: 7,
      skippedSets: 4,
      volumeKg: 590,
      madePct: 66.7,
      missedReps: 1,
    });
    expect(cyclePrEvents(plan, logs)).toEqual([
      { week: 2, exerciseId: 'snatch', exerciseName: 'Рывок', e1rmKg: 96, prevBestKg: 90.7 },
    ]);

    const text = buildSessionReportText(plan, logs);
    expect(text).toContain('· пропущено 2');
    expect(text).toContain(
      'Итог цикла: план 7 сетов · сделано 7 · объём 590 кг · make 66.7% · промахи 1 повт. · пропущено 4',
    );
  });

  it('неделя только из skipped: попыток нет (madePct=null), не даёт историю/PR следующей неделе', () => {
    const plan = makePlan();
    const logs = [
      mkSkip({ id: 's0', week: 1, setIndex: 0, ts: 1000 }),
      mkSkip({ id: 's1', week: 1, setIndex: 1, ts: 1100 }),
      mkLog({
        id: 'w2',
        week: 2,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        ts: 2000,
      }),
    ];
    expect(cyclePrEvents(plan, logs)).toEqual([]);
    const rep = cycleReport(plan, logs);
    const w1 = rep.weeks[0];
    expect(w1).toMatchObject({
      plannedSets: 4,
      loggedSets: 2,
      skippedSets: 2,
      madePct: null,
      volumeKg: 0,
      missedReps: 0,
      prs: 0,
    });
    const w2 = rep.weeks[1];
    expect(w2).toMatchObject({ loggedSets: 1, skippedSets: 0, madePct: 100, prs: 0 });
    expect(rep.madePct).toBe(100);
  });
});

describe('B-3: sessionLogAnalytics/formatSessionAnalyticsText — skipped не попытка', () => {
  it('skipped исключён из attempts/made/missed/byExercise/byBand/объёма; skippedSets отдельно; только skipped — totalSets=0', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      mkLog({ id: 'a', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: NOW - 2 * DAY }),
      mkLog({
        id: 'b',
        week: 1,
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 3,
        actualWeightKg: 85,
        actualReps: 2,
        missedReps: 1,
        made: false,
        ts: NOW - 2 * DAY,
      }),
      mkSkip({ id: 'c', week: 1, setIndex: 2, targetWeightKg: 90, targetReps: 2, ts: NOW - DAY }),
      mkSkip({
        id: 'd',
        week: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        ts: NOW - DAY,
      }),
    ];
    const a = sessionLogAnalytics(plan, logs, { nowMs: NOW });
    expect(a.totalSets).toBe(2);
    expect(a.madeSets).toBe(1);
    expect(a.missedSets).toBe(1);
    expect(a.skippedSets).toBe(2);
    expect(a.makePct).toBe(50);
    expect(a.byExercise.map((x) => x.exerciseId)).toEqual(['snatch']);
    expect(a.byExercise[0]).toMatchObject({ attempts: 2, made: 1, makePct: 50 });
    const byBand = Object.fromEntries(a.byBand.map((b) => [b.band, b]));
    expect(byBand['80-90'].attempts).toBe(2);
    expect(byBand['80-90'].made).toBe(1);
    expect(byBand['>=90'].attempts).toBe(0); // skipped setIndex 2 (pct 90) не попытка
    expect(a.recent7dVolumeKg).toBe(410);
    expect(a.advisories).toEqual([]);

    const onlySkippedLogs = [mkSkip({ id: 'only', ts: NOW - DAY })];
    const onlySkipped = sessionLogAnalytics(plan, onlySkippedLogs, { nowMs: NOW });
    expect(onlySkipped.totalSets).toBe(0);
    expect(onlySkipped.skippedSets).toBe(1);
    expect(onlySkipped.makePct).toBeNull();
    expect(onlySkipped.byExercise).toEqual([]);
    expect(onlySkipped.advisories).toEqual([]);
    const txt = formatSessionAnalyticsText(plan, onlySkippedLogs, { nowMs: NOW });
    expect(txt).toContain('пропущено 1');
    expect(txt).toContain('сделано 0/0');
  });
});

describe('B-3/B-4: buildWeekProgress/comparePlanWeeksActual — skipped и occurrence', () => {
  it('skipped в doneSets/donePct/skippedSets, но не в made/madePct/тоннаже; дубли occurrence считаются раздельно', () => {
    const plan = makeDupPlan();
    const logs: SSessionSetLog[] = [
      mkLog({
        id: 'd1',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: 1000,
      }),
      mkSkip({
        id: 'd2',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 1,
        occurrence: 0,
        targetWeightKg: 105,
        targetReps: 5,
        ts: 1100,
      }),
      mkLog({
        id: 'd3',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 0,
        occurrence: 1,
        targetWeightKg: 110,
        targetReps: 3,
        actualWeightKg: 110,
        actualReps: 3,
        ts: 1200,
      }),
      mkSkip({
        id: 'd4',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 1,
        occurrence: 1,
        targetWeightKg: 115,
        targetReps: 3,
        ts: 1300,
      }),
      mkSkip({
        id: 'd5',
        planId: 'p-dup',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        ts: 1400,
      }),
    ];
    const prog = buildWeekProgress(plan, logs);
    expect(prog[0]).toMatchObject({
      week: 1,
      plannedSets: 5,
      doneSets: 5,
      skippedSets: 3,
      madeSets: 2,
      donePct: 100,
      madePct: 100, // 2 made / 2 попытки (skipped не в знаменателе)
      tonnagePlannedKg: 1940,
      tonnageDoneKg: 830,
    });
    expect(prog[1]).toMatchObject({
      week: 2,
      plannedSets: 5,
      doneSets: 0,
      skippedSets: 0,
      madeSets: 0,
      donePct: 0,
      madePct: 0,
      tonnageDoneKg: 0,
    });
    // Дедуп по occurrence: обе записи occ0/occ1 уникальных слотов сохранены (5 слотов недели).
    const uniq = uniquePlanLogsByWeek(plan, logs).get(1) ?? [];
    expect(uniq).toHaveLength(5);
    expect(uniq.map((x) => x.id).sort()).toEqual(['d1', 'd2', 'd3', 'd4', 'd5']);

    // comparePlanWeeksActual наследует те же метрики.
    const cmp = comparePlanWeeksActual(plan, 1, 2, logs);
    expect(cmp.a?.doneSets).toBe(5);
    expect(cmp.a?.madePct).toBe(100);
    expect(cmp.deltas).toMatchObject({ doneSets: -5, madeSets: -2, tonnageDoneKg: -830 });
  });

  it('legacy-логи без occurrence в плане с дублями по-прежнему дедуплицируются как один слот', () => {
    const plan = makeDupPlan();
    const legacyA = mkLog({
      id: 'leg-a',
      planId: 'p-dup',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 100,
      actualReps: 5,
      ts: 1000,
    });
    const legacyB = mkLog({
      id: 'leg-b',
      planId: 'p-dup',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 100,
      actualReps: 5,
      ts: 2000,
    });
    const [w1] = buildWeekProgress(plan, [legacyA, legacyB]);
    expect(w1.doneSets).toBe(1);
    expect(w1.madeSets).toBe(1);
    expect(w1.tonnageDoneKg).toBe(500);
  });
});

describe('B-3/B-4: buildLogProgress/formatLogProgressText — skipped и occurrence', () => {
  it('skipped/occurrence: attempts/made/e1RM/тоннаж без skipped, skipped в totals/lifts/weeks/sessions, planned = сумма карточек', () => {
    const plan = makeDupPlan();
    const logs: SSessionSetLog[] = [
      mkLog({
        id: 'l1',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: NOW - DAY,
      }),
      mkSkip({
        id: 'l2',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 1,
        occurrence: 0,
        targetWeightKg: 105,
        targetReps: 5,
        ts: NOW - DAY,
      }),
      mkLog({
        id: 'l3',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 0,
        occurrence: 1,
        targetWeightKg: 110,
        targetReps: 3,
        actualWeightKg: 110,
        actualReps: 3,
        ts: NOW - DAY,
      }),
      mkSkip({
        id: 'l4',
        planId: 'p-dup',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        ts: NOW - DAY,
      }),
    ];
    const r = buildLogProgress(plan, logs, { nowMs: NOW })!;
    expect(r.planId).toBe('p-dup');
    expect(r.hasLogs).toBe(true);
    expect(r.analytics.totalSets).toBe(2);
    expect(r.analytics.skippedSets).toBe(2);

    const squat = r.lifts.find((l) => l.exerciseId === 'back_squat')!;
    expect(squat.plannedSets).toBe(8); // 2 карточки × 2 сета × 2 недели
    expect(squat.attempts).toBe(2);
    expect(squat.made).toBe(2);
    expect(squat.makePct).toBe(100);
    expect(squat.skipped).toBe(1);
    expect(squat.bestWeightKg).toBe(110);
    expect(squat.bestE1rmKg).toBe(round1(Math.max(100 * (1 + 5 / 30), 110 * (1 + 3 / 30))));
    expect(squat.doneTonnageKg).toBe(830);
    expect(squat.adherencePct).toBe(25); // 2 попытки / 8 плановых
    const sqW1 = squat.byWeek.find((w) => w.week === 1)!;
    expect(sqW1).toMatchObject({
      week: 1,
      attempts: 2,
      made: 2,
      skipped: 1,
      plannedSets: 4,
      plannedTonnageKg: 1700,
      doneTonnageKg: 830,
      adherencePct: 50,
    });

    const snatch = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(snatch.attempts).toBe(0);
    expect(snatch.skipped).toBe(1);
    expect(snatch.makePct).toBeNull();
    expect(snatch.bestE1rmKg).toBe(0);
    expect(snatch.byWeek).toHaveLength(1);
    expect(snatch.byWeek[0]).toMatchObject({ week: 1, attempts: 0, made: 0, skipped: 1, bestE1rmKg: 0 });

    const w1 = r.weeks.find((w) => w.week === 1)!;
    expect(w1).toMatchObject({
      plannedSets: 5,
      doneSets: 4,
      skippedSets: 2,
      madeSets: 2,
      donePct: 80,
      madePct: 100,
      tonnagePlannedKg: 1940,
      tonnageDoneKg: 830,
      bestWeightKg: 110,
    });
    expect(r.weeks.find((w) => w.week === 2)).toMatchObject({ doneSets: 0, skippedSets: 0 });
    expect(r.totals).toEqual({
      plannedSets: 10,
      doneSets: 4,
      skippedSets: 2,
      madeSets: 2,
      donePct: 40,
      madePct: 100,
      tonnagePlannedKg: 3880,
      tonnageDoneKg: 830,
    });
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]).toMatchObject({
      week: 1,
      day: 1,
      plannedSets: 5,
      loggedSets: 4,
      madeSets: 2,
      missedSets: 0,
      skippedSets: 2,
      madePct: 100,
      completionPct: 80,
      volumeKg: 830,
    });

    const text = formatLogProgressText(r);
    expect(text).toContain('пропущено 2');
    expect(text).toContain('пропущено 1');
    expect(text).toContain('План vs факт: сеты 4/10 (40%)');
    expect(text).toContain('· пропущено 2');
  });

  it('журнал только из skipped: hasLogs=true, честная строка «пропущено», не «Журнал сессий пуст»', () => {
    const plan = makePlan();
    const r = buildLogProgress(plan, [mkSkip({ id: 'only', week: 1, setIndex: 0, ts: NOW - DAY })], { nowMs: NOW })!;
    expect(r.hasLogs).toBe(true);
    expect(r.analytics.totalSets).toBe(0);
    expect(r.analytics.skippedSets).toBe(1);
    expect(r.totals.skippedSets).toBe(1);
    expect(r.totals.doneSets).toBe(1);
    const snatch = r.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(snatch.attempts).toBe(0);
    expect(snatch.skipped).toBe(1);
    const text = formatLogProgressText(r);
    expect(text).toContain('Прогресс по журналу');
    expect(text).not.toContain('Журнал сессий пуст');
    expect(text).toContain('пропущено 1');
  });
});

describe('B-3/B-4: runner-history — skipped и occurrence', () => {
  it('skipped закрывает слот (не missing), total === logged + missing; skipped не прошлое значение', () => {
    const plan = makePlan();
    const logs: SSessionSetLog[] = [
      mkSkip({ id: 'w1-s0-skip', setIndex: 0, ts: 1000 }),
      mkLog({
        id: 'w1-s1-made',
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 3,
        actualWeightKg: 85,
        actualReps: 3,
        ts: 1100,
      }),
      mkSkip({
        id: 'w1-sq-skip',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        ts: 1200,
      }),
    ];
    const missW1 = missingPlannedSlots(plan, logs, { week: 1, day: 1 });
    expect(missW1.total).toBe(4);
    expect(missW1.logged).toBe(3);
    expect(missW1.missing.map((m) => [m.exerciseId, m.setIndex])).toEqual([['snatch', 2]]);
    expect(missW1.total).toBe(missW1.logged + missW1.missing.length);
    expect(missW1.ambiguousSlots).toEqual([]);
    expect(missW1.warnings).toEqual([]);

    const prev = previousValuesForExercise(plan, logs, {
      week: 2,
      day: 1,
      exerciseId: 'snatch',
      setCount: 2,
    });
    expect(prev.slots[0]).toBeNull(); // прошлый set0 — skipped
    expect(prev.slots[1]).toEqual({ weightKg: 85, reps: 3, rpe: null, week: 1, day: 1, setIndex: 1 });
    expect(prev.source).toEqual({ week: 1, day: 1 });

    const prevSq = previousValuesForExercise(plan, logs, {
      week: 2,
      day: 1,
      exerciseId: 'back_squat',
      setCount: 1,
    });
    expect(prevSq.slots).toEqual([null]);
    expect(prevSq.source).toBeNull();
    expect(lastActualForSlot(logs, { exerciseId: 'snatch', setIndex: 0 })).toBeNull();
    expect(lastActualForSlot(logs, { exerciseId: 'snatch', setIndex: 1 })).toMatchObject({
      weightKg: 85,
      reps: 3,
    });
  });

  it('дубли exerciseId: слоты/история/missing матчатся по occurrence; legacy без occurrence = occ 0', () => {
    const plan = makeDupPlan();
    const logs: SSessionSetLog[] = [
      mkLog({
        id: 'p0',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: 1000,
      }),
      mkLog({
        id: 'p1s0',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 0,
        occurrence: 1,
        targetWeightKg: 110,
        targetReps: 3,
        actualWeightKg: 110,
        actualReps: 3,
        ts: 1100,
      }),
      mkLog({
        id: 'p1s1',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 1,
        occurrence: 1,
        targetWeightKg: 115,
        targetReps: 3,
        actualWeightKg: 115,
        actualReps: 3,
        ts: 1200,
      }),
      // Текущая сессия week2/day1: закрыты occ0 set0 и occ1 set0.
      mkLog({
        id: 'w2-o0-s0',
        planId: 'p-dup',
        week: 2,
        day: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 105,
        targetReps: 5,
        actualWeightKg: 105,
        actualReps: 5,
        ts: 2000,
      }),
      mkLog({
        id: 'w2-o1-s0',
        planId: 'p-dup',
        week: 2,
        day: 1,
        exerciseId: 'back_squat',
        exerciseName: 'Присед (2)',
        setIndex: 0,
        occurrence: 1,
        targetWeightKg: 115,
        targetReps: 3,
        actualWeightKg: 115,
        actualReps: 3,
        ts: 2100,
      }),
    ];
    const prev0 = previousValuesForExercise(plan, logs, {
      week: 2,
      day: 1,
      exerciseId: 'back_squat',
      setCount: 2,
      occurrence: 0,
    });
    expect(prev0.slots[0]).toMatchObject({ weightKg: 100, reps: 5 });
    expect(prev0.slots[1]).toBeNull(); // occ0 set1 не делался
    const prev1 = previousValuesForExercise(plan, logs, {
      week: 2,
      day: 1,
      exerciseId: 'back_squat',
      setCount: 2,
      occurrence: 1,
    });
    expect(prev1.slots[0]).toMatchObject({ weightKg: 110, reps: 3 });
    expect(prev1.slots[1]).toMatchObject({ weightKg: 115, reps: 3 });

    const legacyLogs: SSessionSetLog[] = [
      mkLog({
        id: 'leg',
        planId: 'p-dup',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 100,
        targetReps: 5,
        actualWeightKg: 100,
        actualReps: 5,
        ts: 1000,
      }),
    ];
    expect(
      previousValuesForExercise(plan, legacyLogs, {
        week: 2,
        day: 1,
        exerciseId: 'back_squat',
        setCount: 2,
        occurrence: 0,
      }).slots[0],
    ).toMatchObject({ weightKg: 100 });
    expect(
      previousValuesForExercise(plan, legacyLogs, {
        week: 2,
        day: 1,
        exerciseId: 'back_squat',
        setCount: 2,
        occurrence: 1,
      }).source,
    ).toBeNull();

    expect(lastActualForSlot(logs, { exerciseId: 'back_squat', setIndex: 0, occurrence: 0 })?.weightKg).toBe(105);
    expect(lastActualForSlot(logs, { exerciseId: 'back_squat', setIndex: 0, occurrence: 1 })?.weightKg).toBe(115);
    expect(lastActualForSlot(legacyLogs, { exerciseId: 'back_squat', setIndex: 0, occurrence: 1 })).toBeNull();
    expect(lastActualForSlot(legacyLogs, { exerciseId: 'back_squat', setIndex: 0, occurrence: 0 })?.weightKg).toBe(100);

    // missing week2 day1: 5 слотов (occ0 2 + occ1 2 + snatch 1); закрыты occ0 set0 и occ1 set0.
    const miss = missingPlannedSlots(plan, logs, { week: 2, day: 1 });
    expect(miss.total).toBe(5);
    expect(miss.logged).toBe(2);
    expect(miss.missing.map((m) => [m.exerciseId, m.occurrence, m.setIndex])).toEqual([
      ['back_squat', 0, 1],
      ['back_squat', 1, 1],
      ['snatch', 0, 0],
    ]);
    const rowOcc0 = miss.missing.find((m) => m.occurrence === 0 && m.exerciseId === 'back_squat')!;
    expect(rowOcc0.previous).toBeNull(); // occ0 set1 не делался (occ1 set1 не подставляется)
    const rowOcc1 = miss.missing.find((m) => m.occurrence === 1 && m.exerciseId === 'back_squat')!;
    expect(rowOcc1.previous).toMatchObject({ weightKg: 115, reps: 3 });

    const slots = plannedSlotsForSession(plan, { week: 2, day: 1 });
    expect(slots.map((s) => [s.exerciseId, s.occurrence, s.setIndex, s.ambiguous])).toEqual([
      ['back_squat', 0, 0, false],
      ['back_squat', 0, 1, false],
      ['back_squat', 1, 0, false],
      ['back_squat', 1, 1, false],
      ['snatch', 0, 0, false],
    ]);
    // historyLogsForPlan сохраняет обе occurrence-записи (канонический дедуп не смешивает дубли):
    // week1 3 слота + week2 2 слота = 5.
    expect(historyLogsForPlan(plan, logs).length).toBe(5);
  });
});

describe('B-3: suggestNextWeight — skipped и occurrence', () => {
  it('skipped не считается последней попыткой и не даёт вес 0', () => {
    const plan = makePlan();
    const week2Snatch = plan.weeksData[1].sessions[0].exercises[0];
    const madeThenSkip = [
      mkLog({ id: 'm', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, ts: 1000 }),
      mkSkip({ id: 's', week: 1, setIndex: 1, ts: 2000 }),
    ];
    expect(suggestNextWeight(week2Snatch, 0, madeThenSkip, plan.id)).toBe(90);
    const missThenSkip = [
      mkLog({
        id: 'miss',
        week: 1,
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1000,
      }),
      mkSkip({ id: 's', week: 1, setIndex: 1, ts: 2000 }),
    ];
    expect(suggestNextWeight(week2Snatch, 0, missThenSkip, plan.id)).toBe(77.5);
    expect(suggestNextWeight(week2Snatch, 0, [mkSkip({ id: 'only', week: 1, setIndex: 0, ts: 1000 })], plan.id)).toBe(
      90,
    );
  });

  it('occurrence: история другого вхождения не влияет на «след. вес»', () => {
    const plan = makePlan();
    const week2Snatch = plan.weeksData[1].sessions[0].exercises[0];
    const logs = [
      mkLog({
        id: 'occ0-miss',
        week: 1,
        setIndex: 0,
        occurrence: 0,
        actualWeightKg: 77.5,
        actualReps: 1,
        made: false,
        missedReps: 2,
        ts: 1000,
      }),
      mkLog({
        id: 'occ1-made',
        week: 1,
        setIndex: 0,
        occurrence: 1,
        actualWeightKg: 80,
        actualReps: 3,
        ts: 2000,
      }),
    ];
    expect(suggestNextWeight(week2Snatch, 0, logs, plan.id, undefined, 0)).toBe(77.5);
    expect(suggestNextWeight(week2Snatch, 0, logs, plan.id, undefined, 1)).toBe(90);
    expect(suggestNextWeight(week2Snatch, 0, logs, plan.id)).toBe(77.5); // default = occ 0
  });
});

describe('B-3: replanRemainder / pm-calibration / closed-loop — skipped', () => {
  function replanPlan(): StrengthSportPlan {
    return buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
    });
  }

  function weekLogs(
    plan: StrengthSportPlan,
    week: number,
    opts: { made?: boolean; skipped?: boolean; scale?: number } = {},
  ): SSessionSetLog[] {
    const out: SSessionSetLog[] = [];
    let seq = 0;
    for (const wk of plan.weeksData) {
      if (Number(wk.week) !== week) continue;
      for (const sess of wk.sessions) {
        for (const e of sess.exercises) {
          (e.workSets || []).forEach((ws, setIndex) => {
            const targetWeightKg = Number(ws.weight) || 0;
            const targetReps = Number(ws.reps) || 0;
            const scale = opts.scale ?? 1;
            const actualWeightKg = targetWeightKg > 0 ? targetWeightKg * scale : targetWeightKg;
            const base = {
              id: `w${week}|d${sess.day}|${e.id}|s${setIndex}|${seq}`,
              planId: plan.id,
              date: '2026-01-05',
              week,
              day: sess.day,
              sessionTag: sess.sessionTag,
              exerciseId: e.id,
              exerciseName: e.name,
              setIndex,
              targetWeightKg,
              targetReps,
              ts: 1000 + seq,
            };
            if (opts.skipped) {
              out.push({ ...base, actualWeightKg: 0, actualReps: 0, missedReps: 0, made: false, skipped: true });
            } else {
              out.push({
                ...base,
                actualWeightKg,
                actualReps: targetReps,
                missedReps: 0,
                made: opts.made ?? true,
              });
            }
            seq += 1;
          });
        }
      }
    }
    return out;
  }

  it('replanRemainder: skipped не прожитая неделя и не факт e1RM; реальная запись перебивает skipped', () => {
    const p = replanPlan();
    // Только skipped (любые недели) — нет валидных записей: прожитые недели не определяются.
    const skipOnly = [...weekLogs(p, 1, { skipped: true }), ...weekLogs(p, 2, { skipped: true })];
    const noFact = replanRemainder(p, skipOnly);
    expect(noFact.ok).toBe(false);
    expect(noFact.error || '').toContain('Нет валидных записей');

    // Неделя 1 made ×1.1 + неделя 2 skipped: прожитая неделя = 1 (skipped не продлевает),
    // факт e1RM считается только по неделе 1.
    const madeW1 = weekLogs(p, 1, { scale: 1.1 });
    const skipW2 = weekLogs(p, 2, { skipped: true });
    const res = replanRemainder(p, [...madeW1, ...skipW2]);
    expect(res.ok).toBe(true);
    expect(res.plan).toBeTruthy();
    expect((res.plan!.rationale || []).some((r) => typeof r === 'string' && r.includes('после нед 1'))).toBe(true);
    expect(res.changedWeeks.every((w) => w > 1)).toBe(true);

    // Явная completedThroughWeek: skipped внутри прожитой недели не меняет результат пересборки.
    const withSkipInLived = replanRemainder(
      p,
      [...madeW1, ...weekLogs(p, 2, { skipped: true }), ...weekLogs(p, 3, { skipped: true })],
      { completedThroughWeek: 1 },
    );
    const withoutSkipInLived = replanRemainder(p, madeW1, { completedThroughWeek: 1 });
    expect(withSkipInLived.ok).toBe(true);
    expect(withoutSkipInLived.ok).toBe(true);
    expect(withSkipInLived.plan!.weeksData).toEqual(withoutSkipInLived.plan!.weeksData);

    // Только skipped в прожитой неделе — фактических записей нет → ошибка.
    const onlySkippedLived = replanRemainder(p, weekLogs(p, 1, { skipped: true }), { completedThroughWeek: 1 });
    expect(onlySkippedLived.ok).toBe(false);
    expect(onlySkippedLived.error || '').toContain('Нет валидных записей');
  });

  it('calibrateWorkMaxFromLogs: skipped не кандидат/не basis; реальная запись слота побеждает skipped', () => {
    const plan = makePlan();
    const onlySkipped = calibrateWorkMaxFromLogs(plan, [
      mkSkip({ id: 'only', actualWeightKg: 120, actualReps: 1, targetWeightKg: 120, targetReps: 1 }),
    ]);
    expect(onlySkipped.suggestions).toEqual([]);
    expect(onlySkipped.warnings.some((w) => w.includes('нет засчитанных подходов'))).toBe(true);

    const real = mkLog({ id: 'real', actualWeightKg: 80, actualReps: 3, ts: 1000 });
    const skipSameSlotNewer = mkSkip({
      id: 'skip-newer',
      targetWeightKg: 120,
      targetReps: 1,
      ts: 9000,
    });
    const r = calibrateWorkMaxFromLogs(plan, [real, skipSameSlotNewer]);
    const sn = r.suggestions.find((s) => s.key === 'snatch')!;
    expect(sn).toBeTruthy();
    expect(sn.suggestedMaxKg).toBe(88); // 100 × 0.88 (80×3 по Эпли)
    expect(sn.basis).toHaveLength(1);
    expect(sn.basis[0]).toMatchObject({ weightKg: 80, reps: 3 });
  });

  it('buildClosedLoopAdvice: skipped не попытка — не даёт backoff/top_band и не делает журнал «пустым»', () => {
    const plan = makePlan();
    const skippedOnly = buildClosedLoopAdvice(plan, [mkSkip({ id: 'only', ts: NOW - DAY })], { nowMs: NOW });
    expect(skippedOnly.items).toEqual([]);
    expect(skippedOnly.canScaleUp).toBe(true);
    expect(skippedOnly.note).not.toContain('журнала пока нет');

    // 5 реальных промахов + 3 skipped: попыток 5 (<6), skipped не добивают порог backoff.
    const misses = Array.from({ length: 5 }, (_, i) =>
      mkLog({
        id: `miss-${i}`,
        setIndex: i,
        made: false,
        missedReps: 1,
        actualWeightKg: 80,
        actualReps: 2,
        ts: NOW - 2 * DAY,
      }),
    );
    const skips = Array.from({ length: 3 }, (_, i) => mkSkip({ id: `skip-${i}`, setIndex: 10 + i, ts: NOW - DAY }));
    const noBackoff = buildClosedLoopAdvice(plan, [...misses, ...skips], { nowMs: NOW });
    expect(noBackoff.items.some((i) => i.id.startsWith('backoff_'))).toBe(false);
    // Контроль: 6 реальных промахов порог дают.
    const sixMisses = [
      ...misses,
      mkLog({
        id: 'miss-5',
        setIndex: 5,
        made: false,
        missedReps: 1,
        actualWeightKg: 80,
        actualReps: 2,
        ts: NOW - DAY,
      }),
    ];
    const withBackoff = buildClosedLoopAdvice(plan, sixMisses, { nowMs: NOW });
    expect(withBackoff.items.some((i) => i.id.startsWith('backoff_'))).toBe(true);
  });
});
