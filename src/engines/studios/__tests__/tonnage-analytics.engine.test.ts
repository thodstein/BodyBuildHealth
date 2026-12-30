import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildTonnageAnalytics,
  loadTonnageAnalyticsFromStorage,
  TONNAGE_ANALYTICS_STORAGE_KEY,
  type TonnageAnalyticsResult,
} from '../tonnage-analytics.engine';
import { estimateSetE1rm } from '../strength-history.engine';
import { PRILEPIN_TABLE, inolForReps, inolScopeVerdict, prilepinZoneFor } from '../../tonnage-prilepin.engine';
import { parseLocalIsoDate } from '../../../core/local-date';

const TODAY = '2026-12-30';

/** 4 сессии в разных неделях/месяцах (даты — вторники/среда, недели с понедельника). */
const FIXTURE = [
  {
    sessionId: 's-old',
    date: '2026-08-05',
    exercises: [
      {
        exerciseId: 'deadlift',
        exerciseName: 'Становая тяга',
        sets: [
          { weightKg: 150, reps: 3 },
          { weightKg: 150, reps: 3 },
        ],
      },
    ],
  },
  {
    sessionId: 's-1201',
    date: '2026-12-01',
    exercises: [
      {
        exerciseId: 'bench_bar',
        exerciseName: 'Жим лёжа',
        sets: [
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
        ],
      },
      {
        exerciseId: 'squat',
        exerciseName: 'Присед',
        sets: [
          { weightKg: 140, reps: 5 },
          { weightKg: 140, reps: 5 },
          { weightKg: 140, reps: 5 },
          { weightKg: 140, reps: 5 },
        ],
      },
    ],
  },
  {
    sessionId: 's-1208',
    date: '2026-12-08',
    exercises: [
      {
        exerciseId: 'bench_bar',
        exerciseName: 'Жим лёжа',
        sets: [
          { weightKg: 105, reps: 5 },
          { weightKg: 105, reps: 5 },
          { weightKg: 105, reps: 5 },
        ],
      },
    ],
  },
  {
    sessionId: 's-1215',
    date: '2026-12-15',
    exercises: [
      {
        exerciseId: 'row_bar',
        exerciseName: 'Тяга штанги в наклоне',
        sets: [
          { weightKg: 80, reps: 10 },
          { weightKg: 80, reps: 10 },
          { weightKg: 80, reps: 10 },
        ],
      },
      {
        exerciseId: 'squat',
        exerciseName: 'Присед',
        sets: [
          { weightKg: 200, reps: 1 },
          { weightKg: 200, reps: 1 },
        ],
      },
    ],
  },
];

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function intensityOf(weightKg: number, reps: number): number {
  const e1rm = estimateSetE1rm(weightKg, reps);
  if (e1rm === null) throw new Error(`no e1rm for ${weightKg}x${reps}`);
  return (weightKg / e1rm) * 100;
}

function inolOf(weightKg: number, reps: number): number {
  return inolForReps(reps, intensityOf(weightKg, reps));
}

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

function build(overrides: Parameters<typeof buildTonnageAnalytics>[1] = {}): TonnageAnalyticsResult {
  return buildTonnageAnalytics(FIXTURE, { today: TODAY, ...overrides });
}

function expectEmpty(res: TonnageAnalyticsResult): void {
  expect(res.hasData).toBe(false);
  expect(res.sessions).toBe(0);
  expect(res.totalTonnageKg).toBe(0);
  expect(res.totalSets).toBe(0);
  expect(res.totalReps).toBe(0);
  expect(res.firstDate).toBeNull();
  expect(res.lastDate).toBeNull();
  expect(res.avgWeightKg).toBeNull();
  expect(res.weekly).toEqual([]);
  expect(res.monthly).toEqual([]);
  expect(res.byExercise).toEqual([]);
  expect(res.otherTonnageKg).toBe(0);
  expect(res.otherCount).toBe(0);
  expect(res.prilepin).toEqual({ zones: [], unknownSets: 0 });
  expect(res.overall).toEqual({ avgIntensityPct: null, inolAllSets: null });
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('tonnage-analytics: итоги за всё время', () => {
  it('суммирует тоннаж, КПШ, подходы, сессии, период и средний вес', () => {
    const res = build();
    expect(res.hasData).toBe(true);
    expect(res.sessions).toBe(4);
    expect(res.totalTonnageKg).toBe(10075);
    expect(res.totalReps).toBe(93);
    expect(res.totalSets).toBe(18);
    expect(res.firstDate).toBe('2026-08-05');
    expect(res.lastDate).toBe('2026-12-15');
    expect(res.avgWeightKg).toBe(108.3);
    expectAllNumbersFinite(res);
  });

  it('распределение по упражнениям: сортировка по тоннажу, доли ~100%, e1RM', () => {
    const res = build();
    expect(res.byExercise.map((e) => e.name)).toEqual(['Жим лёжа', 'Присед', 'Тяга штанги в наклоне', 'Становая тяга']);
    expect(res.byExercise.map((e) => e.tonnageKg)).toEqual([3575, 3200, 2400, 900]);
    expect(res.byExercise.map((e) => e.reps)).toEqual([35, 22, 30, 6]);
    expect(res.byExercise.map((e) => e.sets)).toEqual([7, 6, 3, 2]);
    expect(res.byExercise.map((e) => e.e1rmKg)).toEqual([122.4, 200, 106.7, 163.5]);
    expect(res.byExercise.map((e) => e.sharePct)).toEqual([35.5, 31.8, 23.8, 8.9]);
    const shareSum = res.byExercise.reduce((s, e) => s + e.sharePct, 0);
    expect(Math.abs(shareSum - 100)).toBeLessThanOrEqual(0.5);
    expect(res.otherTonnageKg).toBe(0);
    expect(res.otherCount).toBe(0);

    // topN: 2 → остальные честно сворачиваются в «Другое»
    const top2 = build({ topN: 2 });
    expect(top2.byExercise.map((e) => e.name)).toEqual(['Жим лёжа', 'Присед']);
    expect(top2.otherTonnageKg).toBe(3300);
    expect(top2.otherCount).toBe(2);

    const top1 = build({ topN: 1 });
    expect(top1.byExercise).toHaveLength(1);
    expect(top1.otherTonnageKg).toBe(6500);
    expect(top1.otherCount).toBe(3);
  });

  it('УОИ (средневзвешенная интенсивность по КПШ) и INOL за всё время', () => {
    const res = build();
    const totalReps = 6 + 20 + 20 + 15 + 30 + 2;
    const weighted =
      6 * intensityOf(150, 3) +
      20 * intensityOf(100, 5) +
      20 * intensityOf(140, 5) +
      15 * intensityOf(105, 5) +
      30 * intensityOf(80, 10) +
      2 * intensityOf(200, 1);
    expect(res.overall.avgIntensityPct).toBe(round1(weighted / totalReps));

    const inolAll =
      2 * inolOf(150, 3) +
      4 * inolOf(100, 5) +
      4 * inolOf(140, 5) +
      3 * inolOf(105, 5) +
      3 * inolOf(80, 10) +
      2 * inolOf(200, 1);
    expect(res.overall.inolAllSets).toBe(round2(inolAll));
    // 200×1 = 100% 1ПМ → INOL сета 1/(100−99) = 1.0
    expect(inolOf(200, 1)).toBe(1);
    expectAllNumbersFinite(res.overall);
  });
});

describe('tonnage-analytics: недели (календарные, с понедельника)', () => {
  it('12 недель до текущей, нулевые недели в окне, weekStart — понедельник', () => {
    const res = build();
    expect(res.weekly).toHaveLength(12);
    expect(res.weekly[0].weekStart).toBe('2026-10-12');
    expect(res.weekly[11].weekStart).toBe('2026-12-28');
    for (const w of res.weekly) {
      const d = parseLocalIsoDate(w.weekStart);
      expect(d).not.toBeNull();
      expect(d!.getDay()).toBe(1); // понедельник
    }

    // 2026-12-01 (вт) → неделя 2026-11-30; 12-08 → 12-07; 12-15 → 12-14.
    expect(res.weekly[7]).toMatchObject({
      weekStart: '2026-11-30',
      tonnageKg: 4800,
      reps: 40,
      sets: 8,
      classifiedSets: 8,
    });
    expect(res.weekly[8]).toMatchObject({
      weekStart: '2026-12-07',
      tonnageKg: 1575,
      reps: 15,
      sets: 3,
      classifiedSets: 3,
    });
    expect(res.weekly[9]).toMatchObject({
      weekStart: '2026-12-14',
      tonnageKg: 2800,
      reps: 32,
      sets: 5,
      classifiedSets: 5,
    });

    // Пропущенные недели — честные нули, а не пропуск; INOL не считался → вердикта нет.
    const zeroWeeks = res.weekly.filter((_, i) => ![7, 8, 9].includes(i));
    expect(zeroWeeks).toHaveLength(9);
    for (const w of zeroWeeks) {
      expect(w.tonnageKg).toBe(0);
      expect(w.reps).toBe(0);
      expect(w.sets).toBe(0);
      expect(w.classifiedSets).toBe(0);
      expect(w.inol).toBe(0);
      expect(w.inolVerdict).toBeNull();
    }

    // Сумма недель окна = 9175 (августовская сессия 900 кг вне 12 недель).
    const weekSum = res.weekly.reduce((s, w) => s + w.tonnageKg, 0);
    expect(weekSum).toBe(9175);
    expectAllNumbersFinite(res.weekly);
  });

  it('INOL недели = сумма inolForReps(reps, %1RM) по сетам с e1RM; вердикт — inolScopeVerdict(week)', () => {
    const res = build();
    const inolWeek7 = 4 * inolOf(100, 5) + 4 * inolOf(140, 5);
    expect(res.weekly[7].inol).toBe(round2(inolWeek7));
    expect(res.weekly[7].inolVerdict).toBe(inolScopeVerdict(inolWeek7, 'week').kind);
    expect(res.weekly[7].inolVerdict).toBe('below'); // ~2.81 из 7.2 (0.39 < 0.5)

    const inolWeek8 = 3 * inolOf(105, 5);
    expect(res.weekly[8].inol).toBe(round2(inolWeek8));
    expect(res.weekly[8].inolVerdict).toBe('below');

    const inolWeek9 = 3 * inolOf(80, 10) + 2 * inolOf(200, 1);
    expect(res.weekly[9].inol).toBe(round2(inolWeek9));
    expect(res.weekly[9].inolVerdict).toBe('below');
  });

  it('окно недель настраивается и клампится', () => {
    const four = build({ weeks: 4 });
    expect(four.weekly.map((w) => w.weekStart)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
    expect(four.weekly[0].tonnageKg).toBe(1575);
    expect(four.weekly[1].tonnageKg).toBe(2800);
    expect(four.weekly[2].tonnageKg).toBe(0);

    expect(build({ weeks: 0 }).weekly).toHaveLength(1);
    expect(build({ weeks: Number.NaN }).weekly).toHaveLength(12);
  });
});

describe('tonnage-analytics: месяцы (календарные, с нулями)', () => {
  it('последние 6 месяцев: август и декабрь, остальные — нули', () => {
    const res = build();
    expect(res.monthly.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(res.monthly[0]).toEqual({ month: '2026-07', tonnageKg: 0, reps: 0, sets: 0 });
    expect(res.monthly[1]).toEqual({ month: '2026-08', tonnageKg: 900, reps: 6, sets: 2 });
    expect(res.monthly[2]).toEqual({ month: '2026-09', tonnageKg: 0, reps: 0, sets: 0 });
    expect(res.monthly[3]).toEqual({ month: '2026-10', tonnageKg: 0, reps: 0, sets: 0 });
    expect(res.monthly[4]).toEqual({ month: '2026-11', tonnageKg: 0, reps: 0, sets: 0 });
    expect(res.monthly[5]).toEqual({ month: '2026-12', tonnageKg: 9175, reps: 87, sets: 16 });

    const monthSum = res.monthly.reduce((s, m) => s + m.tonnageKg, 0);
    expect(monthSum).toBe(res.totalTonnageKg);

    const three = build({ months: 3 });
    expect(three.monthly.map((m) => m.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(three.monthly[2].tonnageKg).toBe(9175);
  });
});

describe('tonnage-analytics: зоны Прилепина', () => {
  it('4 зоны в порядке PRILEPIN_TABLE; сеты/повторы/доли по факту интенсивности', () => {
    const res = build();
    expect(res.prilepin.zones.map((z) => z.id)).toEqual(PRILEPIN_TABLE.map((z) => z.id));
    expect(res.prilepin.zones.map((z) => z.label)).toEqual(PRILEPIN_TABLE.map((z) => z.label));
    expect(res.prilepin.zones).toEqual([
      { id: 'tech', label: PRILEPIN_TABLE[0].label, reps: 0, sets: 0, sharePct: 0 },
      { id: 'hypertrophy', label: PRILEPIN_TABLE[1].label, reps: 30, sets: 3, sharePct: 16.7 },
      { id: 'strength', label: PRILEPIN_TABLE[2].label, reps: 55, sets: 11, sharePct: 61.1 },
      { id: 'max', label: PRILEPIN_TABLE[3].label, reps: 8, sets: 4, sharePct: 22.2 },
    ]);
    expect(res.prilepin.unknownSets).toBe(0);
    const zoneSetsSum = res.prilepin.zones.reduce((s, z) => s + z.sets, 0);
    expect(zoneSetsSum).toBe(res.totalSets);
  });

  it('факт таблицы: 80% 1ПМ = нижняя граница зоны «Сила» (80–90%), а не гипертрофия', () => {
    expect(prilepinZoneFor(79.9).id).toBe('hypertrophy');
    expect(prilepinZoneFor(80).id).toBe('strength');
    expect(prilepinZoneFor(90).id).toBe('max');
    // 5×5 при 80% → inolForSet(5, 5, 80) = 5×5/(100−80) = 1.25
    expect(inolForReps(5, 80) * 5).toBeCloseTo(1.25, 6);
    // 100×5 по консенсусу e1RM 116.6 → 85.8% → strength
    expect(estimateSetE1rm(100, 5)).toBe(116.6);
    expect(prilepinZoneFor(intensityOf(100, 5)).id).toBe('strength');
    expect(prilepinZoneFor(intensityOf(80, 10)).id).toBe('hypertrophy');
    expect(prilepinZoneFor(intensityOf(200, 1)).id).toBe('max');
  });
});

describe('tonnage-analytics: честные unknown / RIR-RPE', () => {
  it('сет без веса/без e1RM → unknownSets, но входит в КПШ и подходы', () => {
    const res = buildTonnageAnalytics(
      [
        {
          date: '2026-12-29',
          exercises: [
            {
              exerciseName: 'Подтягивания',
              sets: [{ reps: 8 }, { weightKg: 0, reps: 6 }, { weightKg: 20, reps: 5 }],
            },
          ],
        },
      ],
      { today: TODAY },
    );
    expect(res.hasData).toBe(true);
    expect(res.totalSets).toBe(3);
    expect(res.totalReps).toBe(19);
    expect(res.totalTonnageKg).toBe(100);
    expect(res.prilepin.unknownSets).toBe(2);
    expect(res.prilepin.zones.reduce((s, z) => s + z.sets, 0)).toBe(1);
    expect(res.byExercise[0].sets).toBe(3);
    expect(res.byExercise[0].reps).toBe(19);
    expect(res.byExercise[0].e1rmKg).toBe(round1(estimateSetE1rm(20, 5)!));
    expect(res.overall.avgIntensityPct).not.toBeNull();
    expect(res.overall.inolAllSets).not.toBeNull();
    // Неделя: 3 подхода всего, из них в INOL вошёл только подход с весом 20 кг.
    const week = res.weekly[res.weekly.length - 1];
    expect(week.weekStart).toBe('2026-12-28');
    expect(week.sets).toBe(3);
    expect(week.classifiedSets).toBe(1);
    expect(week.inol).toBe(round2(inolOf(20, 5)));
    expect(week.inolVerdict).toBe('below');
    expectAllNumbersFinite(res);
  });

  it('неделя только с подходами без e1RM: classifiedSets 0, inol 0, inolVerdict null (не «недобор»)', () => {
    const res = buildTonnageAnalytics(
      [
        {
          date: '2026-12-29',
          exercises: [
            {
              exerciseName: 'Подтягивания',
              sets: [{ reps: 10 }, { weightKg: 0, reps: 8 }],
            },
          ],
        },
        {
          date: '2026-12-01',
          exercises: [{ exerciseName: 'Жим лёжа', sets: [{ weightKg: 100, reps: 5 }] }],
        },
      ],
      { today: TODAY },
    );
    const bodyweightWeek = res.weekly[res.weekly.length - 1];
    expect(bodyweightWeek.weekStart).toBe('2026-12-28');
    expect(bodyweightWeek.sets).toBe(2);
    expect(bodyweightWeek.reps).toBe(18);
    expect(bodyweightWeek.tonnageKg).toBe(0);
    expect(bodyweightWeek.classifiedSets).toBe(0);
    expect(bodyweightWeek.inol).toBe(0);
    expect(bodyweightWeek.inolVerdict).toBeNull();

    // Пустые недели окна тоже без вердикта.
    const emptyWeeks = res.weekly.filter((w) => w.weekStart !== '2026-11-30' && w.weekStart !== '2026-12-28');
    expect(emptyWeeks).toHaveLength(10);
    for (const w of emptyWeeks) {
      expect(w.sets).toBe(0);
      expect(w.classifiedSets).toBe(0);
      expect(w.inol).toBe(0);
      expect(w.inolVerdict).toBeNull();
    }

    // Неделя с e1RM сохраняет прежний вердикт.
    const weightedWeek = res.weekly.find((w) => w.weekStart === '2026-11-30')!;
    expect(weightedWeek.sets).toBe(1);
    expect(weightedWeek.classifiedSets).toBe(1);
    expect(weightedWeek.inolVerdict).toBe(inolScopeVerdict(inolOf(100, 5), 'week').kind);
  });

  it('только подходы без веса: hasData, но УОИ/INOL/зоны пустые (null), доли 0', () => {
    const res = buildTonnageAnalytics(
      [
        {
          date: '2026-12-29',
          exercises: [{ exerciseName: 'Отжимания', sets: [{ reps: 12 }, { weightKg: 0, reps: 10 }] }],
        },
      ],
      { today: TODAY },
    );
    expect(res.hasData).toBe(true);
    expect(res.totalTonnageKg).toBe(0);
    expect(res.totalReps).toBe(22);
    expect(res.totalSets).toBe(2);
    expect(res.avgWeightKg).toBe(0);
    expect(res.overall).toEqual({ avgIntensityPct: null, inolAllSets: null });
    expect(res.prilepin.unknownSets).toBe(2);
    expect(res.prilepin.zones.every((z) => z.sets === 0 && z.reps === 0 && z.sharePct === 0)).toBe(true);
    expect(res.byExercise[0].sharePct).toBe(0);
    expect(res.byExercise[0].e1rmKg).toBeNull();
    const week = res.weekly[res.weekly.length - 1];
    expect(week.weekStart).toBe('2026-12-28');
    expect(week.sets).toBe(2);
    expect(week.classifiedSets).toBe(0);
    expect(week.inol).toBe(0);
    expect(week.inolVerdict).toBeNull();
    expect(res.weekly.every((w) => w.classifiedSets === 0 && w.inol === 0 && w.inolVerdict === null)).toBe(true);
  });

  it('RPE меняет e1RM (эффективные повторы), rirMissing игнорирует rir 0', () => {
    const withMarks = buildTonnageAnalytics(
      [
        {
          date: '2026-12-29',
          exercises: [
            {
              exerciseName: 'Жим лёжа',
              sets: [
                { weightKg: 100, reps: 5, rpe: 8 },
                { weightKg: 100, reps: 5, rir: 0, rirMissing: true },
              ],
            },
          ],
        },
      ],
      { today: TODAY },
    );
    expect(withMarks.byExercise[0].e1rmKg).toBe(121.5); // estimateSetE1rm(100, 5, { rpe: 8 })
    expect(estimateSetE1rm(100, 5, { rpe: 8 })).toBe(121.5);
    expect(estimateSetE1rm(100, 5)).toBe(116.6);

    const plain = buildTonnageAnalytics(
      [
        {
          date: '2026-12-29',
          exercises: [
            {
              exerciseName: 'Жим лёжа',
              sets: [
                { weightKg: 100, reps: 5 },
                { weightKg: 100, reps: 5 },
              ],
            },
          ],
        },
      ],
      { today: TODAY },
    );
    expect(plain.byExercise[0].e1rmKg).toBe(116.6);
    expect(withMarks.overall.inolAllSets).not.toBe(plain.overall.inolAllSets);

    // Объект-опции RIR/RPE: rir важнее rpe (как в strength-history)
    expect(estimateSetE1rm(100, 5, { rir: 0, rpe: 8 })).toBe(116.6);
  });
});

describe('tonnage-analytics: санитизация, пустой ввод, детерминизм', () => {
  it('битые записи пропускаются, отрицательные/NaN отсекаются, числовые строки читаются', () => {
    const res = buildTonnageAnalytics(
      [
        null,
        42,
        'oops',
        { date: '' },
        { date: '2026-13-99', exercises: [{ exerciseName: 'Жим', sets: [{ weightKg: 100, reps: 5 }] }] },
        { date: '2026-12-01', exercises: 'bad' },
        {
          date: '2026-12-02',
          exercises: [
            null,
            { exerciseName: '', sets: [{ weightKg: 100, reps: 5 }] },
            { exerciseName: 'Жим', sets: 'nope' },
            {
              exerciseName: 'Жим',
              sets: [
                null,
                { weightKg: 100, reps: 0 },
                { weightKg: 100, reps: -3 },
                { weightKg: -10, reps: 5 },
                { weightKg: Number.NaN, reps: 5 },
                { weightKg: Number.POSITIVE_INFINITY, reps: 5 },
                { weightKg: 100, reps: Number.NaN },
                { reps: 5, weightKg: 'abc' },
                { reps: '5', weightKg: '100' },
                { reps: 8 },
              ],
            },
          ],
        },
      ],
      { today: TODAY },
    );
    expect(res.hasData).toBe(true);
    expect(res.sessions).toBe(1);
    expect(res.totalSets).toBe(2);
    expect(res.totalReps).toBe(13);
    expect(res.totalTonnageKg).toBe(500);
    expect(res.prilepin.unknownSets).toBe(1); // подход без веса → 0 кг, без e1RM
    expect(res.firstDate).toBe('2026-12-02');
    expect(res.lastDate).toBe('2026-12-02');
    expectAllNumbersFinite(res);
  });

  it('пустой/невалидный ввод → hasData:false, нули/null, пустые массивы', () => {
    expectEmpty(buildTonnageAnalytics([], { today: TODAY }));
    expectEmpty(buildTonnageAnalytics(null, { today: TODAY }));
    expectEmpty(buildTonnageAnalytics(undefined, { today: TODAY }));
    expectEmpty(buildTonnageAnalytics('oops', { today: TODAY }));
    expectEmpty(buildTonnageAnalytics({ length: 2 }, { today: TODAY }));
    expectEmpty(buildTonnageAnalytics([{ date: '2026-12-01', exercises: [] }], { today: TODAY }));
    expectEmpty(
      buildTonnageAnalytics([{ date: '2026-12-01', exercises: [{ exerciseName: 'Жим', sets: [] }] }], {
        today: TODAY,
      }),
    );
  });

  it('детерминизм: повторный вызов и обратный порядок входа дают одинаковый результат', () => {
    const a = build();
    const b = build();
    expect(a).toEqual(b);
    expect(buildTonnageAnalytics([...FIXTURE].reverse(), { today: TODAY })).toEqual(a);
    // Невалидный today → фолбэк на локальную дату, окно всё равно 12 недель.
    expect(buildTonnageAnalytics(FIXTURE, { today: 'not-a-date' }).weekly).toHaveLength(12);
  });

  it('loadTonnageAnalyticsFromStorage: пусто/битый JSON/не массив → пусто; сид → как buildTonnageAnalytics', () => {
    expectEmpty(loadTonnageAnalyticsFromStorage({ today: TODAY }));

    localStorage.setItem(TONNAGE_ANALYTICS_STORAGE_KEY, '{oops');
    expectEmpty(loadTonnageAnalyticsFromStorage({ today: TODAY }));

    localStorage.setItem(TONNAGE_ANALYTICS_STORAGE_KEY, '{"a":1}');
    expectEmpty(loadTonnageAnalyticsFromStorage({ today: TODAY }));

    localStorage.setItem(TONNAGE_ANALYTICS_STORAGE_KEY, JSON.stringify(FIXTURE));
    const loaded = loadTonnageAnalyticsFromStorage({ today: TODAY });
    expect(loaded).toEqual(build());
  });
});
