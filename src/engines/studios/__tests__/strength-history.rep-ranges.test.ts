import { describe, expect, it } from 'vitest';
import { estimate1RMConsensus } from '../../pro/estimate1rm.engine';
import {
  STRENGTH_REP_RANGES,
  buildStrengthHistory,
  loadStrengthHistoryFromStorage,
  type HistoryWorkoutInput,
  type RepRangeBest,
} from '../strength-history.engine';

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

describe('STRENGTH_REP_RANGES', () => {
  it('канонический детерминированный список диапазонов', () => {
    expect(STRENGTH_REP_RANGES).toEqual([
      { id: '1', minReps: 1, maxReps: 1, label: '1 повт' },
      { id: '2-3', minReps: 2, maxReps: 3, label: '2–3 повт' },
      { id: '4-5', minReps: 4, maxReps: 5, label: '4–5 повт' },
      { id: '6-8', minReps: 6, maxReps: 8, label: '6–8 повт' },
      { id: '9-10', minReps: 9, maxReps: 10, label: '9–10 повт' },
      { id: '11-12', minReps: 11, maxReps: 12, label: '11–12 повт' },
      { id: '13-15', minReps: 13, maxReps: 15, label: '13–15 повт' },
    ]);
  });
});

describe('buildStrengthHistory: доска рекордов по диапазонам повторов', () => {
  it('формирует repRangeBests в порядке STRENGTH_REP_RANGES (только заполненные диапазоны)', () => {
    const res = buildStrengthHistory(
      [
        {
          date: '2026-01-10',
          exercises: [
            {
              exerciseId: 'bench',
              exerciseName: 'Жим лёжа',
              sets: [
                { weightKg: 120, reps: 1 },
                { weightKg: 105, reps: 4 },
                { weightKg: 95, reps: 8 },
                { weightKg: 90, reps: 12 },
              ],
            },
          ],
        },
        {
          date: '2026-01-12',
          exercises: [
            {
              exerciseId: 'bench',
              sets: [
                { weightKg: 110, reps: 3 },
                { weightKg: 100, reps: 10 },
                { weightKg: 100, reps: 15 },
              ],
            },
          ],
        },
      ],
      { today: '2026-02-01' },
    );

    const bench = res.exercises[0];
    expect(bench.repRangeBests).toEqual<RepRangeBest[]>([
      { rangeId: '1', label: '1 повт', weightKg: 120, reps: 1, e1rm: 120, date: '2026-01-10' },
      { rangeId: '2-3', label: '2–3 повт', weightKg: 110, reps: 3, e1rm: 119.9, date: '2026-01-12' },
      { rangeId: '4-5', label: '4–5 повт', weightKg: 105, reps: 4, e1rm: 118.4, date: '2026-01-10' },
      { rangeId: '6-8', label: '6–8 повт', weightKg: 95, reps: 8, e1rm: 118.9, date: '2026-01-10' },
      { rangeId: '9-10', label: '9–10 повт', weightKg: 100, reps: 10, e1rm: 133.3, date: '2026-01-12' },
      { rangeId: '11-12', label: '11–12 повт', weightKg: 90, reps: 12, e1rm: 124.6, date: '2026-01-10' },
      { rangeId: '13-15', label: '13–15 повт', weightKg: 100, reps: 15, e1rm: 136.4, date: '2026-01-12' },
    ]);
    expect(bench.repRangeBests.map((b) => b.rangeId)).toEqual(STRENGTH_REP_RANGES.map((r) => r.id));
    expectAllNumbersFinite(res);
  });

  it('возвращает только заполненные диапазоны в каноническом порядке', () => {
    const res = buildStrengthHistory([
      {
        date: '2026-01-20',
        exercises: [
          {
            exerciseId: 'bench',
            sets: [
              { weightKg: 100, reps: 10 },
              { weightKg: 100, reps: 5 },
            ],
          },
        ],
      },
    ]);

    expect(res.exercises[0].repRangeBests.map((b) => b.rangeId)).toEqual(['4-5', '9-10']);
    expect(res.exercises[0].repRangeBests.map((b) => b.label)).toEqual(['4–5 повт', '9–10 повт']);
  });

  it('выбирает лучший подход по e1RM, а не по весу или дате', () => {
    const res = buildStrengthHistory([
      { date: '2026-02-01', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5 }] }] },
      { date: '2026-02-03', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 105, reps: 4 }] }] },
    ]);

    const best = res.exercises[0].repRangeBests.find((b) => b.rangeId === '4-5')!;
    expect(best).toEqual({
      rangeId: '4-5',
      label: '4–5 повт',
      weightKg: 105,
      reps: 4,
      e1rm: 118.4,
      date: '2026-02-03',
    });
    expect(best.e1rm).toBeGreaterThan(estimate1RMConsensus(100, 5).value);
  });

  it('учитывает RIR при выборе лучшего подхода диапазона', () => {
    const res = buildStrengthHistory([
      { date: '2026-02-01', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 105, reps: 4 }] }] },
      { date: '2026-02-02', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5, rir: 2 }] }] },
    ]);

    const best = res.exercises[0].repRangeBests.find((b) => b.rangeId === '4-5')!;
    expect(best.weightKg).toBe(100);
    expect(best.reps).toBe(5);
    expect(best.e1rm).toBe(121.5);
    expect(best.date).toBe('2026-02-02');
  });

  it('tie-break: при равном e1RM побеждает больший вес (даже с более поздней датой)', () => {
    // Консенсус для 93×4 и 90×5 даёт одинаковый e1RM 104.9.
    expect(estimate1RMConsensus(93, 4).value).toBe(estimate1RMConsensus(90, 5).value);

    const res = buildStrengthHistory([
      { date: '2026-02-01', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 90, reps: 5 }] }] },
      { date: '2026-02-02', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 93, reps: 4 }] }] },
    ]);

    expect(res.exercises[0].repRangeBests).toEqual<RepRangeBest[]>([
      { rangeId: '4-5', label: '4–5 повт', weightKg: 93, reps: 4, e1rm: 104.9, date: '2026-02-02' },
    ]);
  });

  it('tie-break: при равных e1RM и весе побеждает более ранняя дата (trim ISO-строки)', () => {
    const res = buildStrengthHistory([
      { date: '2026-03-10', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5 }] }] },
      { date: ' 2026-03-05 ', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5 }] }] },
    ]);

    expect(res.exercises[0].repRangeBests).toEqual<RepRangeBest[]>([
      { rangeId: '4-5', label: '4–5 повт', weightKg: 100, reps: 5, e1rm: 116.6, date: '2026-03-05' },
    ]);
  });

  it('reps > 15 не попадают в диапазоны, но учитываются в тоннаже и подходах', () => {
    const res = buildStrengthHistory(
      [
        {
          date: '2026-04-01',
          exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 50, reps: 20 }] }],
        },
      ],
      { today: '2026-04-02' },
    );

    const bench = res.exercises[0];
    expect(bench.repRangeBests).toEqual([]);
    expect(bench.points).toEqual([
      { date: '2026-04-01', e1rm: 68.2, bestSetWeight: 50, bestSetReps: 20, tonnage: 1000 },
    ]);
    expect(bench.totalSets).toBe(1);
    expect(bench.totalTonnage).toBe(1000);
    expect(res.totalSets).toBe(1);
    expect(res.lifetimeTonnage).toBe(1000);

    const mixed = buildStrengthHistory([
      {
        date: '2026-04-01',
        exercises: [
          {
            exerciseId: 'bench',
            sets: [
              { weightKg: 50, reps: 20 },
              { weightKg: 100, reps: 5 },
            ],
          },
        ],
      },
    ]);
    expect(mixed.exercises[0].repRangeBests.map((b) => b.rangeId)).toEqual(['4-5']);
    expect(mixed.exercises[0].totalSets).toBe(2);
    expect(mixed.exercises[0].totalTonnage).toBe(1500);
  });

  it('дробные reps не попадают в диапазоны, но считаются как раньше', () => {
    const res = buildStrengthHistory([
      {
        date: '2026-04-10',
        exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 80, reps: 4.5 }] }],
      },
    ]);

    const bench = res.exercises[0];
    expect(bench.repRangeBests).toEqual([]);
    expect(bench.totalSets).toBe(1);
    // computeSetE1rm округляет 4.5 → 5 (Math.round)
    expect(bench.points[0].e1rm).toBe(93.3);
  });

  it('невалидные подходы не попадают в диапазоны', () => {
    const res = buildStrengthHistory([
      {
        date: '2026-05-01',
        exercises: [
          {
            exerciseId: 'bench',
            sets: [
              { weightKg: 0, reps: 5 },
              { weightKg: 100, reps: 0 },
              { weightKg: -20, reps: 5 },
              { weightKg: NaN, reps: 5 },
              { weightKg: 100, reps: NaN },
              { weightKg: Infinity, reps: 5 },
              { weightKg: 100, reps: 5 },
            ],
          },
          { exerciseId: 'all-bad', sets: [{ weightKg: 0, reps: 0 }] },
        ],
      },
    ]);

    expect(res.exercises).toHaveLength(1);
    expect(res.exercises[0].exerciseId).toBe('bench');
    expect(res.exercises[0].repRangeBests).toEqual<RepRangeBest[]>([
      { rangeId: '4-5', label: '4–5 повт', weightKg: 100, reps: 5, e1rm: 116.6, date: '2026-05-01' },
    ]);
  });

  it('пустая история → нет упражнений; упражнение без валидных/подходящих подходов → repRangeBests: []', () => {
    const empty = buildStrengthHistory([], { today: '2026-05-01' });
    expect(empty.exercises).toEqual([]);
    expect(empty.totalSets).toBe(0);

    const noRanges = buildStrengthHistory([
      { date: '2026-05-02', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 40, reps: 30 }] }] },
    ]);
    const bench = noRanges.exercises[0];
    expect(Array.isArray(bench.repRangeBests)).toBe(true);
    expect(bench.repRangeBests).toEqual([]);
    expect(JSON.stringify(bench)).toContain('"repRangeBests":[]');
    expect(JSON.stringify(bench)).not.toContain('undefined');
  });

  it('round1 на weightKg и e1rm', () => {
    const res = buildStrengthHistory([
      {
        date: '2026-06-01',
        exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 102.25, reps: 5 }] }],
      },
    ]);

    const best = res.exercises[0].repRangeBests[0];
    expect(best.weightKg).toBe(102.3);
    expect(best.e1rm).toBe(119.2);
    expect(best.e1rm).toBe(estimate1RMConsensus(102.25, 5).value);
  });

  it('детерминизм: перемешанный порядок тренировок и подходов даёт те же repRangeBests', () => {
    const original: HistoryWorkoutInput[] = [
      {
        date: '2026-01-01',
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 100, reps: 5 },
              { weightKg: 110, reps: 3 },
              { weightKg: 95, reps: 8 },
            ],
          },
        ],
      },
      {
        date: '2026-01-03',
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 100, reps: 5 },
              { weightKg: 90, reps: 12 },
            ],
          },
        ],
      },
      {
        date: '2026-01-05',
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 120, reps: 1 },
              { weightKg: 100, reps: 10 },
              { weightKg: 100, reps: 15 },
            ],
          },
        ],
      },
    ];

    const shuffled: HistoryWorkoutInput[] = [
      {
        date: '2026-01-05',
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 100, reps: 15 },
              { weightKg: 100, reps: 10 },
              { weightKg: 120, reps: 1 },
            ],
          },
        ],
      },
      {
        date: '2026-01-01',
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 95, reps: 8 },
              { weightKg: 100, reps: 5 },
              { weightKg: 110, reps: 3 },
            ],
          },
        ],
      },
      {
        date: '2026-01-03',
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 90, reps: 12 },
              { weightKg: 100, reps: 5 },
            ],
          },
        ],
      },
    ];

    const a = buildStrengthHistory(original, { today: '2026-02-01' });
    const b = buildStrengthHistory(shuffled, { today: '2026-02-01' });

    expect(a.exercises[0].repRangeBests).toHaveLength(7);
    expect(b.exercises[0].repRangeBests).toEqual(a.exercises[0].repRangeBests);
    // 4–5: 100×5 встречается 01-01 и 01-03 — побеждает более ранняя дата независимо от порядка
    const range45 = a.exercises[0].repRangeBests.find((r) => r.rangeId === '4-5')!;
    expect(range45.date).toBe('2026-01-01');
  });

  it('устойчивость к мусорным workout/exercise/set', () => {
    const garbage = [
      null,
      undefined,
      42,
      {},
      { date: '', exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 100, reps: 5 }] }] },
      {
        date: '2026-07-01',
        exercises: [
          null,
          { exerciseId: '', exerciseName: '' },
          { exerciseId: 'bench', sets: 'bad' },
          { exerciseId: 'bench', sets: [null, { weightKg: null, reps: 5 }, { weightKg: 100, reps: 5 }] },
        ],
      },
    ] as unknown as HistoryWorkoutInput[];

    const res = buildStrengthHistory(garbage, { today: '2026-07-02' });
    expect(res.exercises).toHaveLength(1);
    expect(res.exercises[0].repRangeBests).toEqual<RepRangeBest[]>([
      { rangeId: '4-5', label: '4–5 повт', weightKg: 100, reps: 5, e1rm: 116.6, date: '2026-07-01' },
    ]);
    expectAllNumbersFinite(res);
  });
});

describe('loadStrengthHistoryFromStorage: repRangeBests из he_workout_log_v2', () => {
  it('читает подходы дневника и строит диапазоны (rirMissing/RPE учитываются)', () => {
    localStorage.removeItem('he_workout_log_v2');
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          sessionId: 's1',
          date: '2026-08-01',
          exercises: [
            {
              exerciseId: 'bench',
              exerciseName: 'Жим лёжа',
              sets: [
                { setNumber: 1, weightKg: 100, reps: 5, rir: 0, rpe: 0, rirMissing: true, isPR: false, notes: '' },
                { setNumber: 2, weightKg: 120, reps: 2, rir: 1, rpe: 0, isPR: false, notes: '' },
                { setNumber: 3, weightKg: 80, reps: 10, rir: 2, rpe: 8, isPR: false, notes: '' },
              ],
            },
          ],
        },
      ]),
    );
    try {
      const res = loadStrengthHistoryFromStorage({ today: '2026-08-10' });
      const bench = res.exercises.find((e) => e.exerciseId === 'bench')!;
      expect(bench.repRangeBests.map((r) => r.rangeId)).toEqual(['2-3', '4-5', '9-10']);
      const r45 = bench.repRangeBests.find((r) => r.rangeId === '4-5')!;
      expect(r45.weightKg).toBe(100);
      expect(r45.reps).toBe(5);
      expect(r45.date).toBe('2026-08-01');
      expect(r45.e1rm).toBeGreaterThan(0);
      // дробные/лишние reps в диапазоны не попадают
      expectAllNumbersFinite(bench.repRangeBests);
    } finally {
      localStorage.removeItem('he_workout_log_v2');
    }
  });
});
