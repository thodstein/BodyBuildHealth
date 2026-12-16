import { describe, it, expect } from 'vitest';
import {
  recomputeWeekTotals,
  syncExerciseFromSets,
  recomputeAllWeekTotals,
  refreshPctFromWeights,
} from '../strength-sport-aggregates';
import { buildExerciseSetsIsolated } from '../strength-sport-builder-sets.engine';
import { BAR_PATH_CORRECTION, BAR_PATH_LABELS, diagnoseBarPath } from '../strength-sport-diagnostics';
import { candidateTAWeakPointsFromDiary, detectTAWeakFromDiary } from '../strength-sport-diary-integration.engine';
import type { StrengthSportExercise, StrengthSportWeek } from '../strength-sport.types';

const mkWeek = (ex: Partial<StrengthSportExercise>[]): StrengthSportWeek =>
  ({
    week: 1,
    phase: 'accumulation',
    sessions: [
      {
        day: 1,
        week: 1,
        sessionTag: 'snatch_day',
        character: 'тяж',
        exercises: ex.map((e, i) => ({
          id: `ex_${i}`,
          name: `Ex ${i}`,
          group: 'legs',
          pattern: 'squat',
          role: 'primary',
          character: 'тяж',
          sets: 2,
          reps: '3',
          rir: 2,
          weight: 100,
          workSets: [
            { reps: 3, rir: 2, weight: 100, pct: 80 },
            { reps: 3, rir: 1, weight: 110, pct: 88 },
          ],
          ...e,
        })) as any,
      },
    ],
  }) as StrengthSportWeek;

describe('P2-4: прямые unit-тесты 4 модулей без покрытия', () => {
  it('aggregates: недельные суммы/синк упражнения/pct из весов', () => {
    const wk = mkWeek([{}]);
    recomputeWeekTotals(wk);
    expect(wk.totalSets).toBe(2);
    expect(wk.totalTonnage).toBe(100 * 3 + 110 * 3);

    const ex = wk.sessions[0].exercises[0]!;
    syncExerciseFromSets(ex);
    expect(ex.sets).toBe(2);
    expect(ex.weight).toBe(110);
    expect(ex.reps).toBe('3');
    expect(ex.rir).toBe(1);

    const weeks = [wk, mkWeek([{}])];
    recomputeAllWeekTotals(weeks);
    expect(weeks.every((w) => w.totalSets === 2)).toBe(true);

    refreshPctFromWeights(weeks, () => 200);
    expect(ex.workSets![0].pct).toBe(50);
    expect(ex.workSets![1].pct).toBe(55);
    const before = weeks[0].sessions[0].exercises[0]!.workSets![0].pct;
    refreshPctFromWeights(weeks, () => 0);
    expect(weeks[0].sessions[0].exercises[0]!.workSets![0].pct).toBe(before);
  });

  it('aggregates: syncExerciseFromSets обновляет reps-диапазон при разных повторах', () => {
    const ex: any = {
      id: 'x',
      name: 'X',
      group: 'legs',
      pattern: 'squat',
      role: 'primary',
      character: 'тяж',
      sets: 0,
      reps: '5',
      rir: 2,
      weight: 0,
      workSets: [
        { reps: 5, rir: 2, weight: 80 },
        { reps: 3, rir: 1, weight: 90 },
      ],
    };
    syncExerciseFromSets(ex);
    expect(ex.sets).toBe(2);
    expect(ex.reps).toBe('3-5');
    expect(ex.weight).toBe(90);
    expect(ex.rir).toBe(1);
  });

  it('builder-sets: изолированная функция возвращает валидный контракт', () => {
    const input: any = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    };
    const r = buildExerciseSetsIsolated('back_squat', 'strength_day', 'accumulation', input, true, 1, {
      baseWeight: 100,
      reps: [4, 4],
    });
    expect(r.sets).toBeGreaterThan(0);
    expect(r.workSets.length).toBeGreaterThan(0);
    expect(r.reps).toEqual([4, 4]);
    expect(r.weight).toBe(100);
    expect(r.workSets[0].weight).toBe(100);
    expect(typeof r.workSets[0].reps).toBe('number');
    expect(typeof r.rir).toBe('number');
  });

  it('diagnostics: отклонения барпаса → слабая фаза + коррекции', () => {
    expect(Object.keys(BAR_PATH_LABELS).sort()).toEqual(['backward', 'early_pull', 'forward', 'loop', 'soft_lockout']);
    const fwd = diagnoseBarPath('snatch', 'forward');
    expect(fwd.weak).toBe('snatch_mid');
    expect(fwd.corrections).toEqual(BAR_PATH_CORRECTION.forward);
    expect(fwd.corrections).toContain('pause_snatch');
    const clean = diagnoseBarPath('Clean', 'forward');
    expect(clean.weak).toBe('clean_mid');
    expect(diagnoseBarPath('Clean and Jerk', 'forward').weak).toBe('jerk_drive');
    const jerk = diagnoseBarPath('Split Jerk', 'soft_lockout');
    expect(jerk.weak).toBe('jerk_lockout');
    const squat = diagnoseBarPath('Back Squat', 'backward');
    expect(squat.weak).toBe('squat_bottom');
    const unknown = diagnoseBarPath('row', 'loop');
    expect(unknown.weak).toBe('snatch_pull_under');
    expect(unknown.corrections.length).toBeGreaterThan(0);
  });

  it('diary-integration: кандидаты слабых фаз по тяжёлым сетам (reps≤2 и 3–5)', () => {
    const sessionsLow = [
      {
        exercises: [
          {
            exerciseName: 'Рывок классический',
            sets: [
              { reps: 2, rpe: 9 },
              { reps: 1, rpe: 9 },
            ],
          },
        ],
      },
    ];
    const low = candidateTAWeakPointsFromDiary(sessionsLow, 'snatch');
    expect(low.length).toBeGreaterThanOrEqual(1);
    const sessionsMid = [
      {
        exercises: [
          {
            exerciseName: 'Рывок классический',
            sets: [
              { reps: 4, rpe: 8 },
              { reps: 5, rpe: 8 },
            ],
          },
        ],
      },
    ];
    const mid = candidateTAWeakPointsFromDiary(sessionsMid, 'snatch');
    expect(mid.some((p) => String(p).includes('mid'))).toBe(true);
    // лёгкие сеты (RPE<8) игнорируются
    expect(
      candidateTAWeakPointsFromDiary(
        [
          {
            exercises: [
              {
                exerciseName: 'Рывок',
                sets: [
                  { reps: 1, rpe: 6 },
                  { reps: 1, rpe: 6 },
                ],
              },
            ],
          },
        ],
        'snatch',
      ),
    ).toEqual([]);
  });

  it('diary-integration: detectTAWeakFromDiary отбирает группы legs/back/shoulders и отдаёт динамику', () => {
    const session = (date: string, weight: number) => ({
      date,
      exercises: [{ exerciseName: 'Back Squat', sets: [{ weightKg: weight, reps: 5 }] }],
    });
    const sessions = [
      session('2026-10-20', 100),
      session('2026-10-25', 100),
      session('2026-12-01', 80),
      session('2026-12-03', 80),
    ];
    const signals = detectTAWeakFromDiary(sessions);
    expect(Array.isArray(signals)).toBe(true);
    const legs = signals.find((s) => s.group === 'legs');
    expect(legs).toBeTruthy();
    expect(legs!.deltaPct).toBeLessThan(0);
    expect(['weak', 'plateau', 'ok']).toContain(legs!.status);
    expect(signals.every((s) => ['legs', 'back', 'shoulders'].includes(s.group))).toBe(true);
  });
});
