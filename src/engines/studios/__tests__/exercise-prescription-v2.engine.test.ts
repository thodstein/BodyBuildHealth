import { describe, expect, it } from 'vitest';
import {
  buildPrescriptionV2,
  doubleProgressionNext,
  estimateExerciseWeightStep,
  type PrescriptionV2Input,
  type PrescriptionV2Result,
} from '../exercise-prescription-v2.engine';

const BENCH = 'Barbell Bench Press - Medium Grip';

function input(overrides: Partial<PrescriptionV2Input> = {}): PrescriptionV2Input {
  return {
    exerciseName: BENCH,
    goal: 'strength',
    level: 'beginner',
    repsTarget: 8,
    setsTarget: 3,
    ...overrides,
  };
}

function expectWarmupRounded(res: PrescriptionV2Result): void {
  expect(res.weightKg).not.toBeNull();
  const weights = res.warmup.map((w) => w.weightKg);
  expect(weights).toEqual([...weights].sort((a, b) => a - b));
  expect(new Set(weights).size).toBe(weights.length);
  for (const w of res.warmup) {
    expect(w.weightKg).toBeGreaterThan(0);
    expect(w.weightKg).toBeLessThan(res.weightKg!);
    const ratio = w.weightKg / res.weightStepKg;
    expect(Math.abs(ratio - Math.round(ratio))).toBeLessThan(1e-6);
    expect(w.reps).toBeGreaterThanOrEqual(1);
    expect(w.pct).toBeGreaterThan(0);
  }
}

describe('estimateExerciseWeightStep — шаг веса под инвентарь', () => {
  it('без данных → fallback 2.5 кг', () => {
    expect(estimateExerciseWeightStep({ exerciseName: BENCH })).toBe(2.5);
    expect(estimateExerciseWeightStep({})).toBe(2.5);
    expect(estimateExerciseWeightStep({ exerciseName: 'Dumbbell Curl' })).toBe(2.5);
  });

  it('явный gym.weightStepKg имеет приоритет, некорректный игнорируется', () => {
    expect(estimateExerciseWeightStep({ exerciseName: BENCH, gym: { weightStepKg: 5 } })).toBe(5);
    expect(estimateExerciseWeightStep({ exerciseName: 'Dumbbell Curl', gym: { weightStepKg: 1.25 } })).toBe(1.25);
    expect(estimateExerciseWeightStep({ exerciseName: BENCH, gym: { weightStepKg: -2 } })).toBe(2.5);
    expect(estimateExerciseWeightStep({ exerciseName: BENCH, gym: { weightStepKg: Number.NaN } })).toBe(2.5);
  });

  it('штанга: шаг по двум самым маленьким блинам (через gym-profile)', () => {
    expect(estimateExerciseWeightStep({ exerciseName: BENCH, gym: { platesKg: [25, 20, 15, 10, 5, 2.5] } })).toBe(5);
    expect(
      estimateExerciseWeightStep({
        exerciseName: BENCH,
        gym: { platesKg: [25, 20, 15, 10, 5, 2.5, 1.25] },
      }),
    ).toBe(2.5);
    expect(estimateExerciseWeightStep({ equipment: 'barbell', gym: { platesKg: [25, 20, 15, 10, 5, 2.5] } })).toBe(5);
    expect(estimateExerciseWeightStep({ exerciseName: BENCH, gym: { platesKg: [] } })).toBe(2.5);
  });

  it('гантели: шаг по минимальной разнице dumbbellsKg или из equipment', () => {
    expect(
      estimateExerciseWeightStep({ exerciseName: 'Dumbbell Curl', gym: { dumbbellsKg: [5, 7.5, 10, 12.5] } }),
    ).toBe(2.5);
    expect(estimateExerciseWeightStep({ exerciseName: 'Dumbbell Curl', gym: { dumbbellsKg: [5, 10, 15] } })).toBe(5);
    expect(estimateExerciseWeightStep({ equipment: 'dumbbell', gym: { dumbbellsKg: [2, 4, 6] } })).toBe(2);
    expect(estimateExerciseWeightStep({ exerciseName: 'Dumbbell Curl', gym: { dumbbellsKg: [10] } })).toBe(2.5);
  });

  it('тренажёр/блок и мусорные значения не дают NaN', () => {
    expect(estimateExerciseWeightStep({ equipment: 'machine' })).toBe(2.5);
    expect(estimateExerciseWeightStep({ equipment: 'cable', gym: { machineStepKg: 5 } as unknown })).toBe(5);
    const dirty = estimateExerciseWeightStep({
      exerciseName: BENCH,
      gym: { platesKg: [0, -5, Number.NaN], weightStepKg: 0 },
    });
    expect(dirty).toBe(2.5);
  });
});

describe('doubleProgressionNext — double progression', () => {
  it('нет/битая история → weightKg null, reps = цель, причина заполнена', () => {
    expect(doubleProgressionNext(undefined, 8, 2.5)).toMatchObject({ weightKg: null, reps: 8 });
    expect(doubleProgressionNext([], 8, 2.5)).toMatchObject({ weightKg: null, reps: 8 });
    const junk = doubleProgressionNext(
      [
        { weightKg: Number.NaN, reps: 5 },
        { weightKg: -10, reps: 5 },
        { weightKg: 60, reps: 0 },
      ],
      8,
      2.5,
    );
    expect(junk.weightKg).toBeNull();
    expect(junk.reps).toBe(8);
    expect(junk.reason.length).toBeGreaterThan(0);
  });

  it('все рабочие подходы достигли цели → вес + шаг, повторы = цель', () => {
    const r = doubleProgressionNext(
      [
        { weightKg: 60, reps: 8 },
        { weightKg: 60, reps: 8 },
        { weightKg: 60, reps: 8 },
      ],
      8,
      2.5,
    );
    expect(r.weightKg).toBe(62.5);
    expect(r.reps).toBe(8);
    expect(r.reason.length).toBeGreaterThan(0);

    const extra = doubleProgressionNext([{ weightKg: 60, reps: 10 }], 8, 2.5);
    expect(extra.weightKg).toBe(62.5);
    expect(extra.reps).toBe(8);
  });

  it('цель не достигнута → вес сохраняется, повторы = min(цель, max + 1)', () => {
    const keep = doubleProgressionNext(
      [
        { weightKg: 60, reps: 6 },
        { weightKg: 60, reps: 5 },
        { weightKg: 60, reps: 6 },
      ],
      8,
      2.5,
    );
    expect(keep.weightKg).toBe(60);
    expect(keep.reps).toBe(7);

    const capped = doubleProgressionNext(
      [
        { weightKg: 60, reps: 8 },
        { weightKg: 60, reps: 7 },
      ],
      8,
      2.5,
    );
    expect(capped.weightKg).toBe(60);
    expect(capped.reps).toBe(8);
  });

  it('берёт самую позднюю дату; без дат считает все записи последней сессией', () => {
    const dated = doubleProgressionNext(
      [
        { date: '2026-01-01', weightKg: 60, reps: 8 },
        { date: '2026-01-01', weightKg: 60, reps: 8 },
        { date: '2026-01-08', weightKg: 62.5, reps: 5 },
      ],
      8,
      2.5,
    );
    expect(dated.weightKg).toBe(62.5);
    expect(dated.reps).toBe(6);

    const mixed = doubleProgressionNext(
      [
        { weightKg: 40, reps: 10 },
        { weightKg: 60, reps: 8 },
        { weightKg: 60, reps: 7 },
      ],
      8,
      2.5,
    );
    expect(mixed.weightKg).toBe(60);
    expect(mixed.reps).toBe(8);
  });

  it('некорректный шаг → fallback 2.5; дробный шаг сохраняется', () => {
    expect(doubleProgressionNext([{ weightKg: 60, reps: 8 }], 8, 0).weightKg).toBe(62.5);
    expect(doubleProgressionNext([{ weightKg: 60, reps: 8 }], 8, Number.NaN).weightKg).toBe(62.5);
    expect(doubleProgressionNext([{ weightKg: 60, reps: 8 }], 8, 1.25).weightKg).toBe(61.25);
  });
});

describe('buildPrescriptionV2 — нет данных', () => {
  it('без истории и инвентаря: weightKg null, source no_data, честная причина', () => {
    const res = buildPrescriptionV2(input({ repsTarget: 5, setsTarget: 4 }));
    expect(res).toMatchObject({
      sets: 4,
      reps: 5,
      weightKg: null,
      weightStepKg: 2.5,
      warmup: [],
      source: 'no_data',
      reason: 'Нет истории и инвентаря — вес не выдумывается',
    });
    expect(res.rounding).toContain('2.5');
  });

  it('пустая история → тоже no_data', () => {
    const res = buildPrescriptionV2(input({ history: [] }));
    expect(res.weightKg).toBeNull();
    expect(res.source).toBe('no_data');
    expect(res.reason).toBe('Нет истории и инвентаря — вес не выдумывается');
  });

  it('есть профиль зала, но нет истории: вес не выдумывается, source gym-step', () => {
    const res = buildPrescriptionV2(
      input({
        repsTarget: 5,
        gym: { name: 'Зал', barKg: 20, platesKg: [25, 20, 15, 10, 5, 2.5] },
      }),
    );
    expect(res.weightKg).toBeNull();
    expect(res.source).toBe('gym-step');
    expect(res.weightStepKg).toBe(5);
    expect(res.warmup).toEqual([]);
    expect(res.reason).toContain('не выдумывается');
    expect(res.rounding).toContain('5 кг');
    expect(res.rounding).toContain('Зал');
  });
});

describe('buildPrescriptionV2 — история и warm-up ramp', () => {
  it('цель достигнута: вес + шаг, reps = цель, warm-up 40/60/80% × 8/5/3', () => {
    const res = buildPrescriptionV2(
      input({
        history: [
          { weightKg: 60, reps: 8 },
          { weightKg: 60, reps: 8 },
          { weightKg: 60, reps: 8 },
        ],
      }),
    );
    expect(res.source).toBe('history');
    expect(res.weightKg).toBe(62.5);
    expect(res.reps).toBe(8);
    expect(res.sets).toBe(3);
    expect(res.weightStepKg).toBe(2.5);
    expect(res.warmup).toEqual([
      { pct: 40, weightKg: 25, reps: 8 },
      { pct: 60, weightKg: 37.5, reps: 5 },
      { pct: 80, weightKg: 50, reps: 3 },
    ]);
    expect(res.reason).toContain('62.5');
    expectWarmupRounded(res);
  });

  it('цель не достигнута: вес сохраняется, повторы ниже/к цели, warm-up от сохранённого веса', () => {
    const res = buildPrescriptionV2(
      input({
        history: [
          { weightKg: 60, reps: 6 },
          { weightKg: 60, reps: 5 },
        ],
      }),
    );
    expect(res.source).toBe('history');
    expect(res.weightKg).toBe(60);
    expect(res.reps).toBe(7);
    expect(res.warmup.map((w) => w.weightKg)).toEqual([25, 35, 47.5]);
    expect(res.warmup.map((w) => w.reps)).toEqual([7, 5, 3]);
    expectWarmupRounded(res);
  });

  it('шаг 5 кг из блинов: рабочий вес и warm-up кратны шагу', () => {
    const res = buildPrescriptionV2(
      input({
        history: [{ weightKg: 60, reps: 6 }],
        gym: { name: 'Зал', barKg: 20, platesKg: [25, 20, 15, 10, 5, 2.5] },
      }),
    );
    expect(res.weightStepKg).toBe(5);
    expect(res.weightKg).toBe(60);
    expect(res.reps).toBe(7);
    expect(res.warmup.map((w) => w.weightKg)).toEqual([25, 35, 50]);
    expect(res.warmup.map((w) => w.pct)).toEqual([40, 60, 80]);
    for (const w of res.warmup) {
      expect(w.weightKg % 5).toBe(0);
    }
    expect(res.rounding).toContain('5 кг');
    expect(res.rounding).toContain('Зал');
    expectWarmupRounded(res);
  });

  it('рабочий вес округляется к шагу, причина сообщает об округлении', () => {
    const res = buildPrescriptionV2(
      input({
        exerciseName: 'Dumbbell Curl',
        repsTarget: 10,
        history: [{ weightKg: 12, reps: 10 }],
        gym: { dumbbellsKg: [5, 7.5, 10, 12.5], weightStepKg: 2.5 },
      }),
    );
    expect(res.weightStepKg).toBe(2.5);
    expect(res.weightKg).toBe(15);
    expect(res.reps).toBe(10);
    expect(res.reason).toContain('округлено');
    expect(res.warmup.map((w) => w.weightKg)).toEqual([5, 10, 12.5]);
    expectWarmupRounded(res);
  });

  it('warm-up дедуплицируется и не доходит до рабочего веса', () => {
    const res = buildPrescriptionV2(
      input({
        exerciseName: 'Dumbbell Curl',
        repsTarget: 8,
        history: [{ weightKg: 5, reps: 6 }],
      }),
    );
    expect(res.weightKg).toBe(5);
    expect(res.reps).toBe(7);
    expect(res.warmup).toEqual([{ pct: 40, weightKg: 2.5, reps: 7 }]);
  });

  it('штанга: разминочные веса ниже грифа отбрасываются', () => {
    const res = buildPrescriptionV2(
      input({
        repsTarget: 8,
        history: [{ weightKg: 20, reps: 8 }],
        gym: { barKg: 20 },
      }),
    );
    expect(res.weightKg).toBe(22.5);
    expect(res.warmup).toEqual([]);
  });
});

describe('buildPrescriptionV2 — bodyweight', () => {
  it('без истории добавленного веса: weightKg null, source bodyweight, warm-up пуст', () => {
    const res = buildPrescriptionV2(input({ bodyweightExercise: true, bodyweightKg: 80, exerciseName: 'Pullups' }));
    expect(res.weightKg).toBeNull();
    expect(res.source).toBe('bodyweight');
    expect(res.warmup).toEqual([]);
    expect(res.reason).toContain('добавочный вес не выдумывается');
    expect(res.reason).toContain('80');
  });

  it('история с добавленным весом используется по double progression', () => {
    const res = buildPrescriptionV2(
      input({
        bodyweightExercise: true,
        exerciseName: 'Pullups',
        history: [
          { weightKg: 10, reps: 8 },
          { weightKg: 10, reps: 8 },
        ],
      }),
    );
    expect(res.source).toBe('history');
    expect(res.weightKg).toBe(12.5);
    expect(res.reps).toBe(8);
    expect(res.warmup).toEqual([]);
  });

  it('нулевой добавленный вес в истории → всё равно bodyweight/null; недобор → вес сохраняется', () => {
    const zero = buildPrescriptionV2(input({ bodyweightExercise: true, history: [{ weightKg: 0, reps: 10 }] }));
    expect(zero.weightKg).toBeNull();
    expect(zero.source).toBe('bodyweight');

    const missed = buildPrescriptionV2(
      input({
        bodyweightExercise: true,
        repsTarget: 8,
        history: [{ weightKg: 10, reps: 5 }],
      }),
    );
    expect(missed.weightKg).toBe(10);
    expect(missed.reps).toBe(6);
    expect(missed.source).toBe('history');
  });
});

describe('buildPrescriptionV2 — границы и устойчивость к мусору', () => {
  it('sets 1..10, reps 1..30', () => {
    const high = buildPrescriptionV2(input({ setsTarget: 99, repsTarget: 999 }));
    expect(high.sets).toBe(10);
    expect(high.reps).toBe(30);
    const low = buildPrescriptionV2(input({ setsTarget: 0, repsTarget: -5 }));
    expect(low.sets).toBe(1);
    expect(low.reps).toBe(1);
    const nan = buildPrescriptionV2(input({ setsTarget: Number.NaN, repsTarget: Number.NaN }));
    expect(nan.sets).toBe(3);
    expect(nan.reps).toBe(8);
  });

  it('пустой/некорректный input не бросает исключений', () => {
    const weird = buildPrescriptionV2({} as unknown as PrescriptionV2Input);
    expect(weird.sets).toBe(3);
    expect(weird.reps).toBe(8);
    expect(weird.weightKg).toBeNull();
    expect(weird.source).toBe('no_data');
    expect(weird.reason).toBe('Нет истории и инвентаря — вес не выдумывается');
  });

  it('мусорная история и инвентарь: вес null, шаг конечный положительный', () => {
    const res = buildPrescriptionV2(
      input({
        history: [
          { weightKg: Number.NaN, reps: 5 },
          { weightKg: 60, reps: Number.NaN },
        ],
        gym: { platesKg: [0, -1], weightStepKg: -5 },
      }),
    );
    expect(res.weightKg).toBeNull();
    expect(res.source).toBe('gym-step');
    expect(Number.isFinite(res.weightStepKg)).toBe(true);
    expect(res.weightStepKg).toBeGreaterThan(0);
    expect(res.rounding.length).toBeGreaterThan(0);
  });

  it('во всех сценариях rounding/reason непустые, source из допустимого множества', () => {
    const cases: PrescriptionV2Input[] = [
      input(),
      input({ gym: { name: 'Дом', platesKg: [20, 10, 5, 2.5, 1.25] } }),
      input({ history: [{ weightKg: 60, reps: 8 }] }),
      input({ bodyweightExercise: true }),
    ];
    const allowed = new Set(['history', 'gym-step', 'bodyweight', 'no_data']);
    for (const c of cases) {
      const res = buildPrescriptionV2(c);
      expect(res.rounding.length).toBeGreaterThan(0);
      expect(res.reason.length).toBeGreaterThan(0);
      expect(allowed.has(res.source)).toBe(true);
      expect(Number.isFinite(res.weightStepKg)).toBe(true);
      expect(res.weightStepKg).toBeGreaterThan(0);
    }
  });
});
