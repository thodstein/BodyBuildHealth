import { beforeEach, describe, expect, it } from 'vitest';
import { estimate1RMConsensus } from '../../pro/estimate1rm.engine';
import {
  buildStrengthHistory,
  estimateSetE1rm,
  loadStrengthHistoryFromStorage,
  type HistorySetInput,
  type HistoryWorkoutInput,
  type StrengthHistoryResult,
} from '../strength-history.engine';

const STORAGE_KEY = 'he_workout_log_v2';

function expectAllNumbersFinite(value: unknown): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value)).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(expectAllNumbersFinite);
    return;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) expectAllNumbersFinite(v);
  }
}

function milestoneById(result: StrengthHistoryResult, id: string) {
  return result.milestones.find((m) => m.id === id);
}

const FIXTURE: HistoryWorkoutInput[] = [
  {
    date: '2026-01-08',
    exercises: [
      { exerciseId: 'bench', exerciseName: 'Жим лёжа', sets: [{ weightKg: 105, reps: 5 }] },
      { exerciseId: 'squat', exerciseName: 'Присед', sets: [{ weightKg: 150, reps: 5 }] },
    ],
  },
  {
    date: '2026-01-01',
    exercises: [
      {
        exerciseId: 'bench',
        exerciseName: 'Жим лёжа',
        sets: [
          { weightKg: 100, reps: 5 },
          { weightKg: 90, reps: 5, rir: 2 },
          { weightKg: 0, reps: 5 },
          { weightKg: 100, reps: 0 },
        ],
      },
      {
        exerciseId: 'squat',
        exerciseName: 'Присед',
        sets: [
          { weightKg: 140, reps: 5 },
          { weightKg: 140, reps: 5 },
        ],
      },
    ],
  },
  {
    date: '2026-01-15',
    exercises: [
      {
        exerciseId: 'bench',
        exerciseName: 'Жим лёжа',
        sets: [
          { weightKg: 100, reps: 5 },
          { weightKg: 95, reps: 8, rpe: 8 },
        ],
      },
    ],
  },
  {
    date: '2026-02-01',
    exercises: [{ exerciseId: 'bench', exerciseName: 'Жим лёжа', sets: [{ weightKg: 90, reps: 5 }] }],
  },
];

describe('estimateSetE1rm (L-S4)', () => {
  it('битые подходы → null', () => {
    expect(estimateSetE1rm(0, 5)).toBeNull();
    expect(estimateSetE1rm(-10, 5)).toBeNull();
    expect(estimateSetE1rm(100, 0)).toBeNull();
    expect(estimateSetE1rm(100, -2)).toBeNull();
    expect(estimateSetE1rm(NaN, 5)).toBeNull();
    expect(estimateSetE1rm(100, NaN)).toBeNull();
    expect(estimateSetE1rm(Infinity, 5)).toBeNull();
    expect(estimateSetE1rm(100, Infinity)).toBeNull();
  });

  it('базовый e1RM — консенсус estimate1RMConsensus', () => {
    expect(estimateSetE1rm(100, 5)).toBe(estimate1RMConsensus(100, 5).value);
    expect(estimateSetE1rm(100, 5)).toBe(116.6);
    expect(estimateSetE1rm(100, 1)).toBe(100);
  });

  it('RIR добавляет эффективные повторы: reps + max(0, rir)', () => {
    const base = estimateSetE1rm(100, 5)!;
    expect(estimateSetE1rm(100, 5, { rir: 2 })).toBe(estimate1RMConsensus(100, 7).value);
    expect(estimateSetE1rm(100, 5, { rir: 2 })).toBe(121.5);
    expect(estimateSetE1rm(100, 5, { rir: 2 })!).toBeGreaterThan(base);
    expect(estimateSetE1rm(100, 5, { rir: -3 })).toBe(base);
    // явный RIR приоритетнее RPE
    expect(estimateSetE1rm(100, 5, { rir: 0, rpe: 8 })).toBe(base);
  });

  it('RPE переводится в RIR = 10 − RPE', () => {
    expect(estimateSetE1rm(100, 5, { rpe: 8 })).toBe(estimate1RMConsensus(100, 7).value);
    expect(estimateSetE1rm(100, 5, { rpe: 8 })).toBe(121.5);
    expect(estimateSetE1rm(100, 5, { rpe: 10 })).toBe(estimateSetE1rm(100, 5));
  });

  it('повторы клампятся к 15; RIR не добавляется выше капа движения', () => {
    expect(estimateSetE1rm(100, 20)).toBe(estimate1RMConsensus(100, 15).value);
    expect(estimateSetE1rm(100, 20)).toBe(136.4);

    // дефолтный кап liftRepsCap(null) = 12: при 13 повторах RIR уже не добавляем
    expect(estimateSetE1rm(100, 13, { rir: 2 })).toBe(estimate1RMConsensus(100, 13).value);
    expect(estimateSetE1rm(100, 13, { rir: 2 })).toBe(133.4);

    // при 12 повторах кап позволяет поправку: эффективно 14
    expect(estimateSetE1rm(100, 12, { rir: 2 })).toBe(estimate1RMConsensus(100, 14).value);
  });
});

describe('buildStrengthHistory (L-S2)', () => {
  it('пустая история → пустые списки, нулевой тоннаж, вехи не достигнуты', () => {
    const res = buildStrengthHistory([], { today: '2026-01-01' });

    expect(res.exercises).toEqual([]);
    expect(res.prs).toEqual([]);
    expect(res.lifetimeTonnage).toBe(0);
    expect(res.totalSets).toBe(0);
    expect(res.milestones).toHaveLength(7);
    expect(res.milestones.every((m) => m.achieved === false)).toBe(true);
    expect(res.milestones.every((m) => m.value === 0)).toBe(true);
    expect(res.milestones.some((m) => m.id.startsWith('pr_'))).toBe(false);
    expectAllNumbersFinite(res);
  });

  it('несколько дат/подходов: точки по датам, PR-лента, тоннаж, дни с последней тренировки', () => {
    const res = buildStrengthHistory(FIXTURE, { today: '2026-02-11' });

    expect(res.exercises).toHaveLength(2);
    expect(res.exercises.map((e) => e.exerciseId)).toEqual(['squat', 'bench']);

    const squat = res.exercises.find((e) => e.exerciseId === 'squat')!;
    expect(squat.exerciseName).toBe('Присед');
    expect(squat.points).toEqual([
      { date: '2026-01-01', e1rm: 163.2, bestSetWeight: 140, bestSetReps: 5, tonnage: 1400 },
      { date: '2026-01-08', e1rm: 174.9, bestSetWeight: 150, bestSetReps: 5, tonnage: 750 },
    ]);
    expect(squat.bestE1rm).toBe(174.9);
    expect(squat.bestDate).toBe('2026-01-08');
    expect(squat.latestE1rm).toBe(174.9);
    expect(squat.prDeltaKg).toBe(0);
    expect(squat.lastDoneDate).toBe('2026-01-08');
    expect(squat.daysSince).toBe(34);
    expect(squat.totalTonnage).toBe(2150);
    expect(squat.totalSets).toBe(3);

    const bench = res.exercises.find((e) => e.exerciseId === 'bench')!;
    expect(bench.exerciseName).toBe('Жим лёжа');
    expect(bench.points).toEqual([
      { date: '2026-01-01', e1rm: 116.6, bestSetWeight: 100, bestSetReps: 5, tonnage: 950 },
      { date: '2026-01-08', e1rm: 122.4, bestSetWeight: 105, bestSetReps: 5, tonnage: 525 },
      { date: '2026-01-15', e1rm: 126.7, bestSetWeight: 95, bestSetReps: 8, tonnage: 1260 },
      { date: '2026-02-01', e1rm: 104.9, bestSetWeight: 90, bestSetReps: 5, tonnage: 450 },
    ]);
    expect(bench.bestE1rm).toBe(126.7);
    expect(bench.bestDate).toBe('2026-01-15');
    expect(bench.latestE1rm).toBe(104.9);
    expect(bench.prDeltaKg).toBe(-21.8);
    expect(bench.lastDoneDate).toBe('2026-02-01');
    expect(bench.daysSince).toBe(10);
    expect(bench.totalTonnage).toBe(3185);
    expect(bench.totalSets).toBe(6);

    expect(res.lifetimeTonnage).toBe(5335);
    expect(res.totalSets).toBe(9);

    expect(res.prs).toEqual([
      { exerciseName: 'Жим лёжа', date: '2026-01-01', e1rm: 116.6, previousBest: null },
      { exerciseName: 'Присед', date: '2026-01-01', e1rm: 163.2, previousBest: null },
      { exerciseName: 'Жим лёжа', date: '2026-01-08', e1rm: 122.4, previousBest: 116.6 },
      { exerciseName: 'Присед', date: '2026-01-08', e1rm: 174.9, previousBest: 163.2 },
      { exerciseName: 'Жим лёжа', date: '2026-01-15', e1rm: 126.7, previousBest: 122.4 },
    ]);
    expectAllNumbersFinite(res);
  });

  it('вехи тоннажа/подходов и per-exercise PR count', () => {
    const fixtureRes = buildStrengthHistory(FIXTURE, { today: '2026-02-11' });
    expect(milestoneById(fixtureRes, 'tonnage_10000')).toEqual({
      id: 'tonnage_10000',
      label: '10 тонн поднято',
      achieved: false,
      value: 5335,
      target: 10_000,
    });
    expect(milestoneById(fixtureRes, 'pr_bench')).toEqual({
      id: 'pr_bench',
      label: 'Личный рекорд: Жим лёжа',
      achieved: true,
      value: 3,
      target: 1,
    });
    expect(milestoneById(fixtureRes, 'pr_squat')).toMatchObject({ achieved: true, value: 2, target: 1 });
    expect(fixtureRes.milestones.filter((m) => m.id.startsWith('tonnage_')).map((m) => m.target)).toEqual([
      10_000, 50_000, 100_000, 500_000,
    ]);
    expect(fixtureRes.milestones.filter((m) => m.id.startsWith('sets_')).map((m) => m.target)).toEqual([
      100, 500, 1000,
    ]);

    const sets = Array.from({ length: 100 }, () => ({ weightKg: 20, reps: 5 }));
    const res = buildStrengthHistory(
      [{ date: '2026-03-01', exercises: [{ exerciseId: 'curl', exerciseName: 'Сгибания', sets }] }],
      { today: '2026-03-01' },
    );
    expect(res.totalSets).toBe(100);
    expect(res.lifetimeTonnage).toBe(10_000);
    expect(milestoneById(res, 'tonnage_10000')?.achieved).toBe(true);
    expect(milestoneById(res, 'tonnage_50000')?.achieved).toBe(false);
    expect(milestoneById(res, 'sets_100')?.achieved).toBe(true);
    expect(milestoneById(res, 'sets_500')?.achieved).toBe(false);
    expect(milestoneById(res, 'pr_curl')).toMatchObject({ achieved: true, value: 1, target: 1 });
  });

  it('битые подходы пропускаются и не попадают в тоннаж/подсчёт', () => {
    const res = buildStrengthHistory(
      [
        {
          date: '2026-01-01',
          exercises: [
            {
              exerciseId: 'bench',
              sets: [
                { weightKg: 0, reps: 5 },
                { weightKg: 100, reps: 0 },
                { weightKg: -50, reps: 5 },
                { weightKg: NaN, reps: 5 },
                { weightKg: 100, reps: NaN },
                { weightKg: Infinity, reps: 5 },
                { weightKg: 100, reps: 5 },
              ],
            },
            { exerciseId: 'empty', sets: [{ weightKg: 0, reps: 10 }] },
          ],
        },
      ],
      { today: '2026-01-02' },
    );

    expect(res.exercises).toHaveLength(1);
    expect(res.exercises[0].exerciseId).toBe('bench');
    expect(res.exercises[0].points).toHaveLength(1);
    expect(res.exercises[0].totalTonnage).toBe(500);
    expect(res.exercises[0].totalSets).toBe(1);
    expect(res.lifetimeTonnage).toBe(500);
    expect(res.totalSets).toBe(1);
    expectAllNumbersFinite(res);
  });

  it('RIR/RPE в истории меняют e1RM, но не фактический тоннаж', () => {
    const res = buildStrengthHistory(
      [
        { date: '2026-05-01', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5 }] }] },
        { date: '2026-05-02', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5, rpe: 8 }] }] },
        { date: '2026-05-03', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5, rir: 2 }] }] },
      ],
      { today: '2026-05-04' },
    );

    const bench = res.exercises[0];
    expect(bench.points.map((p) => p.e1rm)).toEqual([116.6, 121.5, 121.5]);
    expect(bench.points.map((p) => p.tonnage)).toEqual([500, 500, 500]);
    expect(bench.bestDate).toBe('2026-05-02');
    // равный рекорду e1RM (121.5) PR не создаёт: первая точка + улучшение на 2026-05-02
    expect(res.prs).toHaveLength(2);
    expect(res.prs.map((p) => [p.date, p.previousBest])).toEqual([
      ['2026-05-01', null],
      ['2026-05-02', 116.6],
    ]);
  });

  it('rirMissing не считается RIR 0, но валидный RPE из записи используется', () => {
    const res = buildStrengthHistory(
      [
        {
          date: '2026-07-01',
          exercises: [
            {
              exerciseId: 'bench',
              sets: [{ weightKg: 100, reps: 5, rir: 0, rpe: 0, rirMissing: true } as unknown as HistorySetInput],
            },
          ],
        },
        {
          date: '2026-07-02',
          exercises: [
            {
              exerciseId: 'bench',
              sets: [{ weightKg: 100, reps: 5, rir: 0, rpe: 8, rirMissing: true } as unknown as HistorySetInput],
            },
          ],
        },
      ],
      { today: '2026-07-03' },
    );

    expect(res.exercises[0].points.map((p) => p.e1rm)).toEqual([116.6, 121.5]);
  });

  it('кап повторов движения из LIFT_REPS_CAP применяется в истории', () => {
    const res = buildStrengthHistory(
      [
        {
          date: '2026-03-01',
          exercises: [
            // присед: кап 10 → 10 повторов позволяют поправку RIR (эффективно 12)
            { exerciseId: 'squat', exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 10, rir: 2 }] },
            // жим: кап 12 → 13 повторов выше капа, RIR не добавляется (эффективно 13)
            { exerciseId: 'bench', exerciseName: 'Жим лёжа', sets: [{ weightKg: 100, reps: 13, rir: 2 }] },
          ],
        },
      ],
      { today: '2026-03-01' },
    );

    expect(res.exercises.find((e) => e.exerciseId === 'squat')!.bestE1rm).toBe(estimate1RMConsensus(100, 12).value);
    expect(res.exercises.find((e) => e.exerciseId === 'bench')!.bestE1rm).toBe(estimate1RMConsensus(100, 13).value);
  });

  it('один и тот же день: одна точка с максимальным e1RM и суммой тоннажа', () => {
    const res = buildStrengthHistory(
      [
        { date: '2026-04-05', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 80, reps: 5 }] }] },
        { date: '2026-04-05', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 90, reps: 5 }] }] },
      ],
      { today: '2026-04-06' },
    );

    expect(res.exercises[0].points).toEqual([
      { date: '2026-04-05', e1rm: 104.9, bestSetWeight: 90, bestSetReps: 5, tonnage: 850 },
    ]);
    expect(res.totalSets).toBe(2);
    expect(res.prs).toHaveLength(1);
  });

  it('группировка по exerciseName (lowercase trim), если exerciseId отсутствует', () => {
    const res = buildStrengthHistory(
      [
        { date: '2026-03-02', exercises: [{ exerciseName: '  Присед  ', sets: [{ weightKg: 100, reps: 5 }] }] },
        { date: '2026-03-01', exercises: [{ exerciseName: 'присед', sets: [{ weightKg: 90, reps: 5 }] }] },
      ],
      { today: '2026-03-03' },
    );

    expect(res.exercises).toHaveLength(1);
    const ex = res.exercises[0];
    expect(ex.exerciseId).toBe('присед');
    expect(ex.exerciseName).toBe('Присед');
    expect(ex.points.map((p) => p.date)).toEqual(['2026-03-01', '2026-03-02']);
    expect(ex.points.map((p) => p.e1rm)).toEqual([104.9, 116.6]);
    expect(ex.daysSince).toBe(1);
    expect(ex.totalSets).toBe(2);
  });
});

describe('loadStrengthHistoryFromStorage', () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
  });

  it('отсутствует ключ / битый JSON / не массив → пустой результат', () => {
    expect(typeof localStorage).not.toBe('undefined');

    const empty = loadStrengthHistoryFromStorage({ today: '2026-06-01' });
    expect(empty).toEqual(buildStrengthHistory([], { today: '2026-06-01' }));
    expect(empty.exercises).toEqual([]);
    expect(empty.lifetimeTonnage).toBe(0);
    expect(empty.totalSets).toBe(0);

    localStorage.setItem(STORAGE_KEY, '{oops');
    const badJson = loadStrengthHistoryFromStorage({ today: '2026-06-01' });
    expect(badJson.exercises).toEqual([]);
    expect(badJson.lifetimeTonnage).toBe(0);

    localStorage.setItem(STORAGE_KEY, '{"a":1}');
    expect(loadStrengthHistoryFromStorage({ today: '2026-06-01' }).exercises).toEqual([]);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([null, 42, { date: '2026-06-01', exercises: 'bad' }, { date: '', exercises: [] }]),
    );
    const malformed = loadStrengthHistoryFromStorage({ today: '2026-06-01' });
    expect(malformed.exercises).toEqual([]);
    expect(malformed.totalSets).toBe(0);
    expectAllNumbersFinite(malformed);
  });

  it('читает he_workout_log_v2 и строит историю как buildStrengthHistory', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          sessionId: 's1',
          date: '2026-06-01',
          exercises: [
            {
              exerciseId: 'bench',
              exerciseName: 'Жим лёжа',
              sets: [
                { setNumber: 1, weightKg: 100, reps: 5, rir: 0, rpe: 0, isPR: false, notes: '' },
                { setNumber: 2, weightKg: 90, reps: 5, rir: 2, rpe: 8, isPR: false, notes: '' },
              ],
            },
            {
              exerciseId: 'squat',
              exerciseName: 'Присед',
              sets: [
                { setNumber: 1, weightKg: 140, reps: 5, rir: 0, rpe: 0, rirMissing: true, isPR: false, notes: '' },
              ],
            },
          ],
        },
        {
          sessionId: 's2',
          date: '2026-06-05',
          exercises: [
            {
              exerciseId: 'bench',
              exerciseName: 'Жим лёжа',
              sets: [{ setNumber: 1, weightKg: 105, reps: 5, rir: 0, rpe: 10, isPR: true, notes: '' }],
            },
          ],
        },
      ]),
    );

    const res = loadStrengthHistoryFromStorage({ today: '2026-06-10' });
    expect(res.exercises).toHaveLength(2);

    const bench = res.exercises.find((e) => e.exerciseId === 'bench')!;
    expect(bench.points).toEqual([
      { date: '2026-06-01', e1rm: 116.6, bestSetWeight: 100, bestSetReps: 5, tonnage: 950 },
      { date: '2026-06-05', e1rm: 122.4, bestSetWeight: 105, bestSetReps: 5, tonnage: 525 },
    ]);
    expect(bench.bestE1rm).toBe(122.4);
    expect(bench.latestE1rm).toBe(122.4);
    expect(bench.lastDoneDate).toBe('2026-06-05');
    expect(bench.daysSince).toBe(5);
    expect(bench.totalTonnage).toBe(1475);
    expect(bench.totalSets).toBe(3);

    const squat = res.exercises.find((e) => e.exerciseId === 'squat')!;
    expect(squat.points).toEqual([
      { date: '2026-06-01', e1rm: 163.2, bestSetWeight: 140, bestSetReps: 5, tonnage: 700 },
    ]);
    expect(res.lifetimeTonnage).toBe(2175);
    expect(res.totalSets).toBe(4);
    expect(res.prs).toEqual([
      { exerciseName: 'Жим лёжа', date: '2026-06-01', e1rm: 116.6, previousBest: null },
      { exerciseName: 'Присед', date: '2026-06-01', e1rm: 163.2, previousBest: null },
      { exerciseName: 'Жим лёжа', date: '2026-06-05', e1rm: 122.4, previousBest: 116.6 },
    ]);
    expectAllNumbersFinite(res);
  });
});
