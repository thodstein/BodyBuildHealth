/**
 * health-correlations.test.ts — W2 «Корреляции» студии «Здоровье» (HS-3).
 * Покрывает: pearsonR (идеальные ±1, известное значение, нулевая дисперсия, n<3,
 * нечисловые пары, кламп), alignDailySeries (лаги 0..3, знак, порядок дат),
 * laggedCorrelations, пороги силы/направления, computeHealthCorrelations
 * (8 пар, окно 14/30/90, лаг с максимальным |r|, недостаток данных, нулевой разброс,
 * округление r) и buildCorrelationSeries из реальных ключей localStorage.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CORRELATION_DISCLAIMER,
  CORRELATION_MAX_LAG,
  CORRELATION_MIN_N,
  CORRELATION_WINDOWS,
  alignDailySeries,
  buildCorrelationSeries,
  computeHealthCorrelations,
  directionFromR,
  laggedCorrelations,
  pearsonR,
  strengthFromR,
  type HealthCorrelationRow,
  type HealthCorrelationSeries,
} from '../health-correlations.engine';
import { shiftIsoDate } from '../../../core/local-date';

const PAIR_IDS = [
  'sleep_hrv',
  'sleep_rhr',
  'sleep_pain',
  'hrv_pain',
  'steps_pain',
  'load_pain',
  'weight_kcal',
  'weight_steps',
];

function mapOf(entries: Array<[string, number]>): Map<string, number> {
  return new Map(entries);
}

function dayMap(startIso: string, values: number[], offset = 0): Map<string, number> {
  return new Map(values.map((value, index) => [shiftIsoDate(startIso, index + offset), value]));
}

function rowById(rows: HealthCorrelationRow[], id: string): HealthCorrelationRow {
  const row = rows.find((item) => item.id === id);
  if (!row) throw new Error(`Нет строки ${id}`);
  return row;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('health-correlations — константы', () => {
  it('дисклеймер, MIN_N=6, лаги 0..3 и окна 14/30/90', () => {
    expect(CORRELATION_DISCLAIMER).toBe(
      'Корреляция ≠ причина: связь может быть случайной или объясняться третьим фактором.',
    );
    expect(CORRELATION_MIN_N).toBe(6);
    expect(CORRELATION_MAX_LAG).toBe(3);
    expect([...CORRELATION_WINDOWS]).toEqual([14, 30, 90]);
  });
});

describe('pearsonR — чистая математика', () => {
  it('идеальная положительная и отрицательная связь → +1 и -1', () => {
    expect(pearsonR([1, 2, 3, 4, 5, 6], [2, 4, 6, 8, 10, 12])).toBe(1);
    expect(pearsonR([1, 2, 3, 4, 5, 6], [12, 10, 8, 6, 4, 2])).toBe(-1);
  });

  it('известный массив → r ≈ 0.7746 (и в пределах [-1, 1])', () => {
    const r = pearsonR([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]);
    expect(r).not.toBeNull();
    expect(r as number).toBeCloseTo(0.7745966692, 5);
    expect(Math.abs(r as number)).toBeLessThanOrEqual(1);
  });

  it('нулевая дисперсия хотя бы одной оси → null', () => {
    expect(pearsonR([2, 2, 2, 2, 2], [1, 2, 3, 4, 5])).toBeNull();
    expect(pearsonR([1, 2, 3, 4, 5], [7, 7, 7, 7, 7])).toBeNull();
    expect(pearsonR([3, 3, 3], [3, 3, 3])).toBeNull();
  });

  it('n < 3 → null', () => {
    expect(pearsonR([], [])).toBeNull();
    expect(pearsonR([1], [2])).toBeNull();
    expect(pearsonR([1, 2], [2, 4])).toBeNull();
  });

  it('нечисловые пары отбрасываются, длина берётся по меньшему массиву', () => {
    expect(pearsonR([1, 2, 3, 4, Number.NaN], [2, 4, 6, 8, 100])).toBe(1);
    expect(pearsonR([1, 2, 3, 4, 5], [2, 4, 6])).toBe(1);
    // после фильтра NaN остались пары (1,2), (2,4), (4,8) → идеальная связь
    expect(pearsonR([1, 2, Number.NaN, 4], [2, 4, 6, 8])).toBe(1);
    expect(pearsonR([1, Number.NaN, Number.NaN], [2, 3, 4])).toBeNull();
  });

  it('симметрия и кламп результата в [-1, 1]', () => {
    const xs = [3, 1, 4, 1, 5, 9, 2, 6];
    const ys = [2, 7, 1, 8, 2, 8, 1, 8];
    const a = pearsonR(xs, ys) as number;
    const b = pearsonR(ys, xs) as number;
    expect(a).toBeCloseTo(b, 10);
    expect(a).toBeGreaterThanOrEqual(-1);
    expect(a).toBeLessThanOrEqual(1);
  });
});

describe('alignDailySeries — сдвиг b относительно a', () => {
  const a = mapOf([
    ['2026-03-03', 3],
    ['2026-03-01', 1],
    ['2026-03-02', 2],
  ]);
  const b = mapOf([
    ['2026-03-02', 20],
    ['2026-03-03', 30],
    ['2026-03-04', 40],
  ]);

  it('лаг 0 — один и тот же день, порядок по возрастанию даты a', () => {
    expect(alignDailySeries(a, b, 0)).toEqual([
      [2, 20],
      [3, 30],
    ]);
  });

  it('лаг 1: b в день d+1 сопоставляется с a в день d', () => {
    expect(alignDailySeries(a, b, 1)).toEqual([
      [1, 20],
      [2, 30],
      [3, 40],
    ]);
  });

  it('лаги 2 и 3, а также отрицательный лаг', () => {
    expect(alignDailySeries(a, b, 2)).toEqual([
      [1, 30],
      [2, 40],
    ]);
    expect(alignDailySeries(a, b, 3)).toEqual([[1, 40]]);
    expect(alignDailySeries(a, b, -1)).toEqual([[3, 20]]);
  });

  it('невалидные даты и нечисловые значения пропускаются', () => {
    const badA = mapOf([
      ['not-a-date', 1],
      ['2026-03-01', 1],
      ['2026-03-02', Number.NaN],
      ['2026-03-03', 3],
    ]);
    const badB = mapOf([
      ['2026-03-01', Number.POSITIVE_INFINITY],
      ['2026-03-03', 30],
    ]);
    expect(alignDailySeries(badA, badB, 0)).toEqual([[3, 30]]);
  });
});

describe('laggedCorrelations — лаги 0..maxLag', () => {
  const sleep = dayMap('2026-03-01', [5, 8, 6, 9, 7, 10]);
  const hrv = dayMap('2026-03-02', [50, 80, 60, 90, 70, 100]);

  it('возвращает 4 лага с n и r; сдвиг на день даёт r=1, нулевой лаг — -0.5', () => {
    const result = laggedCorrelations(sleep, hrv);
    expect(result.map((item) => item.lag)).toEqual([0, 1, 2, 3]);
    expect(result.map((item) => item.n)).toEqual([5, 6, 5, 4]);
    expect(result[0].r as number).toBeCloseTo(-0.5, 10);
    expect(result[1].r as number).toBeCloseTo(1, 10);
  });

  it('maxLag ограничивает число лагов; пустые серии → r null, n 0', () => {
    expect(laggedCorrelations(sleep, hrv, 1).map((item) => item.lag)).toEqual([0, 1]);
    expect(laggedCorrelations(new Map(), new Map())).toEqual([
      { lag: 0, r: null, n: 0 },
      { lag: 1, r: null, n: 0 },
      { lag: 2, r: null, n: 0 },
      { lag: 3, r: null, n: 0 },
    ]);
  });
});

describe('strengthFromR / directionFromR — пороги', () => {
  it('сила: <0.3 none, 0.3–0.5 weak, 0.5–0.7 moderate, ≥0.7 strong', () => {
    expect(strengthFromR(null)).toBe('none');
    expect(strengthFromR(0)).toBe('none');
    expect(strengthFromR(0.29)).toBe('none');
    expect(strengthFromR(-0.29)).toBe('none');
    expect(strengthFromR(0.3)).toBe('weak');
    expect(strengthFromR(-0.49)).toBe('weak');
    expect(strengthFromR(0.5)).toBe('moderate');
    expect(strengthFromR(0.69)).toBe('moderate');
    expect(strengthFromR(0.7)).toBe('strong');
    expect(strengthFromR(-1)).toBe('strong');
    expect(strengthFromR(Number.NaN)).toBe('none');
  });

  it('направление: none при null/0, иначе знак r (независимо от силы)', () => {
    expect(directionFromR(null)).toBe('none');
    expect(directionFromR(0)).toBe('none');
    expect(directionFromR(Number.NaN)).toBe('none');
    expect(directionFromR(0.25)).toBe('positive');
    expect(directionFromR(-0.25)).toBe('negative');
    expect(directionFromR(0.3)).toBe('positive');
    expect(directionFromR(-0.3)).toBe('negative');
    expect(directionFromR(0.9)).toBe('positive');
    expect(directionFromR(-0.9)).toBe('negative');
  });
});

describe('computeHealthCorrelations — строки пар и окна', () => {
  it('все 8 пар в детерминированном порядке; пустые данные → sufficient false, r null, note с n=0', () => {
    const rows = computeHealthCorrelations({ windowDays: 30, today: '2026-03-10', series: {} });
    expect(rows.map((row) => row.id)).toEqual(PAIR_IDS);
    for (const row of rows) {
      expect(row.r).toBeNull();
      expect(row.n).toBe(0);
      expect(row.lag).toBe(0);
      expect(row.bestLagR).toBeNull();
      expect(row.strength).toBe('none');
      expect(row.direction).toBe('none');
      expect(row.sufficient).toBe(false);
      expect(row.note).toBe('недостаточно данных (n=0 из 6)');
      expect(row.byLag).toHaveLength(4);
      expect(row.points).toEqual([]);
      expect(row.windowDays).toBe(30);
    }
    // нет NaN/Infinity
    for (const row of rows) {
      expect(row.n).not.toBeNaN();
      expect(row.r === null || Number.isFinite(row.r)).toBe(true);
    }
  });

  it('идеальная положительная связь sleep↔hrv за 6 дней в окне 14 → r=1, strong, positive', () => {
    const days = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'];
    const series: Partial<HealthCorrelationSeries> = {
      sleep: new Map(days.map((day, i) => [day, 5 + i])),
      hrv: new Map(days.map((day, i) => [day, 50 + i * 10])),
    };
    const rows = computeHealthCorrelations({ windowDays: 14, today: '2026-03-06', series });
    expect(rows.map((row) => row.id)).toEqual(PAIR_IDS);

    const row = rowById(rows, 'sleep_hrv');
    expect(row.labelA).toBe('Сон');
    expect(row.labelB).toBe('HRV');
    expect(row.unitA).toBe('ч');
    expect(row.unitB).toBe('мс');
    expect(row.windowDays).toBe(14);
    expect(row.r).toBe(1);
    expect(row.n).toBe(6);
    expect(row.lag).toBe(0);
    expect(row.bestLagR).toBe(1);
    expect(row.strength).toBe('strong');
    expect(row.direction).toBe('positive');
    expect(row.sufficient).toBe(true);
    expect(row.points).toEqual([
      [5, 50],
      [6, 60],
      [7, 70],
      [8, 80],
      [9, 90],
      [10, 100],
    ]);
    expect(row.byLag.map((item) => item.lag)).toEqual([0, 1, 2, 3]);
    expect(row.byLag.map((item) => item.n)).toEqual([6, 5, 4, 3]);
    expect(row.byLag[0]).toEqual({ lag: 0, r: 1, n: 6 });

    // Остальные пары без данных — честное «недостаточно данных».
    expect(rowById(rows, 'steps_pain').note).toBe('недостаточно данных (n=0 из 6)');
  });

  it('отрицательная связь sleep↔restingHr → r=-1, strong, negative', () => {
    const start = '2026-03-01';
    const series: Partial<HealthCorrelationSeries> = {
      sleep: dayMap(start, [5, 6, 7, 8, 9, 10]),
      restingHr: dayMap(start, [70, 66, 62, 58, 54, 50]),
    };
    const rows = computeHealthCorrelations({ windowDays: 14, today: '2026-03-06', series });
    const row = rowById(rows, 'sleep_rhr');
    expect(row.r).toBe(-1);
    expect(row.strength).toBe('strong');
    expect(row.direction).toBe('negative');
    expect(row.sufficient).toBe(true);
  });

  it('лучший лаг: сдвиг hrv на день вперёд даёт lag=1, r=1, points по лагу', () => {
    const sleep = dayMap('2026-03-01', [5, 8, 6, 9, 7, 10]);
    const hrv = dayMap('2026-03-02', [50, 80, 60, 90, 70, 100]);
    const rows = computeHealthCorrelations({
      windowDays: 14,
      today: '2026-03-07',
      series: { sleep, hrv },
    });
    const row = rowById(rows, 'sleep_hrv');
    expect(row.lag).toBe(1);
    expect(row.r).toBe(1);
    expect(row.bestLagR).toBe(1);
    expect(row.n).toBe(6);
    expect(row.sufficient).toBe(true);
    expect(row.byLag[0]).toEqual({ lag: 0, r: -0.5, n: 5 });
    expect(row.byLag[1]).toEqual({ lag: 1, r: 1, n: 6 });
    expect(row.points).toEqual([
      [5, 50],
      [8, 80],
      [6, 60],
      [9, 90],
      [7, 70],
      [10, 100],
    ]);
  });

  it('недостаточно данных: n=2 и n=5 → r null, sufficient false, точный note', () => {
    const two: Partial<HealthCorrelationSeries> = {
      sleep: dayMap('2026-03-01', [6, 7]),
      hrv: dayMap('2026-03-01', [50, 60]),
    };
    const twoRows = computeHealthCorrelations({ windowDays: 14, today: '2026-03-02', series: two });
    const twoRow = rowById(twoRows, 'sleep_hrv');
    expect(twoRow.n).toBe(2);
    expect(twoRow.r).toBeNull();
    expect(twoRow.bestLagR).toBeNull();
    expect(twoRow.sufficient).toBe(false);
    expect(twoRow.note).toBe('недостаточно данных (n=2 из 6)');
    expect(twoRow.strength).toBe('none');
    expect(twoRow.direction).toBe('none');

    const five: Partial<HealthCorrelationSeries> = {
      sleep: dayMap('2026-03-01', [5, 6, 7, 8, 9]),
      hrv: dayMap('2026-03-01', [50, 60, 70, 80, 90]),
    };
    const fiveRow = rowById(
      computeHealthCorrelations({ windowDays: 14, today: '2026-03-05', series: five }),
      'sleep_hrv',
    );
    expect(fiveRow.n).toBe(5);
    expect(fiveRow.r).toBeNull();
    expect(fiveRow.sufficient).toBe(false);
    expect(fiveRow.note).toBe('недостаточно данных (n=5 из 6)');
  });

  it('нулевая дисперсия при n=6 → sufficient true, r null, note «нет разброса данных»', () => {
    const start = '2026-03-01';
    const series: Partial<HealthCorrelationSeries> = {
      sleep: dayMap(start, [5, 6, 7, 8, 9, 10]),
      hrv: dayMap(start, [60, 60, 60, 60, 60, 60]),
    };
    const row = rowById(computeHealthCorrelations({ windowDays: 14, today: '2026-03-06', series }), 'sleep_hrv');
    expect(row.sufficient).toBe(true);
    expect(row.n).toBe(6);
    expect(row.r).toBeNull();
    expect(row.strength).toBe('none');
    expect(row.direction).toBe('none');
    expect(row.bestLagR).toBeNull();
    expect(row.note).toBe('нет разброса данных (n=6)');
  });

  it('нулевая связь (r=0) при n=6 → sufficient true, strength none, direction none, честный note', () => {
    const start = '2026-03-01';
    const series: Partial<HealthCorrelationSeries> = {
      sleep: dayMap(start, [1, 2, 3, 4, 5, 6]),
      hrv: dayMap(start, [6, 3, 6, 4, 7, 4]),
    };
    const row = rowById(computeHealthCorrelations({ windowDays: 14, today: '2026-03-06', series }), 'sleep_hrv');
    expect(row.sufficient).toBe(true);
    expect(row.n).toBe(6);
    expect(row.r).toBe(0);
    expect(row.strength).toBe('none');
    expect(row.direction).toBe('none');
    expect(row.lag).toBe(0);
    expect(row.bestLagR).toBe(0);
    expect(row.note).toBe('значимой связи нет · лаг 0 дн · r = 0.00 · n = 6');
  });

  it('окно 14/30/90 фильтрует пары по датам; по умолчанию 30; r округляется до 2 знаков', () => {
    const oldStart = '2026-03-01';
    const recentStart = '2026-04-15';
    // Сон и HRV = 10 × сон в один и тот же день → r = 1 на лаге 0 во всех окнах.
    const sleepVals = [5, 6, 7, 8, 9, 10, 5, 8, 6, 9, 7, 10, 6, 9, 7, 8];
    const hrvVals = sleepVals.map((value) => value * 10);
    const sleep = new Map<string, number>();
    const hrv = new Map<string, number>();
    for (let i = 0; i < 6; i += 1) {
      const day = shiftIsoDate(oldStart, i);
      sleep.set(day, sleepVals[i]);
      hrv.set(day, hrvVals[i]);
    }
    for (let i = 0; i < 10; i += 1) {
      const day = shiftIsoDate(recentStart, i);
      sleep.set(day, sleepVals[6 + i]);
      hrv.set(day, hrvVals[6 + i]);
    }
    const today = '2026-04-30';
    const rows14 = computeHealthCorrelations({ windowDays: 14, today, series: { sleep, hrv } });
    const rows30 = computeHealthCorrelations({ windowDays: 30, today, series: { sleep, hrv } });
    const rows90 = computeHealthCorrelations({ windowDays: 90, today, series: { sleep, hrv } });
    const rowsDefault = computeHealthCorrelations({ today, series: { sleep, hrv } });
    const rowsBadWindow = computeHealthCorrelations({ windowDays: -5, today, series: { sleep, hrv } });

    expect(rowById(rows14, 'sleep_hrv').n).toBe(8); // 17..24 апреля (окно 14 дн: 17.04–30.04)
    expect(rowById(rows30, 'sleep_hrv').n).toBe(10); // 15..24 апреля (окно 30 дн: 01.04–30.04)
    expect(rowById(rows90, 'sleep_hrv').n).toBe(16); // март + апрель (окно 90 дн: 31.01–30.04)
    expect(rowById(rows14, 'sleep_hrv').windowDays).toBe(14);
    expect(rowById(rows90, 'sleep_hrv').windowDays).toBe(90);
    expect(rowById(rowsDefault, 'sleep_hrv').n).toBe(10);
    expect(rowById(rowsDefault, 'sleep_hrv').windowDays).toBe(30);
    expect(rowById(rowsBadWindow, 'sleep_hrv').n).toBe(10);
    expect(rowById(rowsBadWindow, 'sleep_hrv').windowDays).toBe(30);

    const recent = rowById(rows30, 'sleep_hrv');
    expect(recent.sufficient).toBe(true);
    expect(recent.lag).toBe(0);
    expect(recent.r).toBe(1);
    const recentSleep = [5, 8, 6, 9, 7, 10, 6, 9, 7, 8];
    const raw = pearsonR(
      recentSleep,
      recentSleep.map((value) => value * 10),
    ) as number;
    expect(recent.r).toBe(Math.round(raw * 100) / 100);
    expect(Number(recent.r!.toFixed(2))).toBe(recent.r);
  });

  it('пары шаги↔боль, объём↔боль, вес↔калории, вес↔шаги считаются из переданных серий', () => {
    const days = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'];
    const series: Partial<HealthCorrelationSeries> = {
      pain: new Map(days.map((day, i) => [day, i === 5 ? 0 : 8 - i])),
      steps: new Map(days.map((day, i) => [day, 2000 + i * 1000])),
      workoutVolume: new Map(days.map((day, i) => [day, i === 1 ? 0 : 1000 * i])),
      weight: new Map(days.map((day, i) => [day, 80 + i * 0.2])),
      kcal: new Map(days.map((day, i) => [day, 2400 + i * 100])),
    };
    const rows = computeHealthCorrelations({ windowDays: 14, today: '2026-03-06', series });
    expect(rowById(rows, 'steps_pain').n).toBe(6);
    expect(rowById(rows, 'steps_pain').direction).toBe('negative');
    expect(rowById(rows, 'load_pain').n).toBe(6);
    expect(rowById(rows, 'weight_kcal').n).toBe(6);
    expect(rowById(rows, 'weight_kcal').direction).toBe('positive');
    expect(rowById(rows, 'weight_steps').n).toBe(6);
    for (const row of rows) {
      if (row.r !== null) {
        expect(Number.isFinite(row.r)).toBe(true);
        expect(row.r).toBeGreaterThanOrEqual(-1);
        expect(row.r).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('buildCorrelationSeries — чтение localStorage', () => {
  it('собирает сон (дневник приоритетнее носимого), HRV/пульс/шаги (история + daily), боль, вес, калории и объём', () => {
    const start = '2026-05-01';
    const days = Array.from({ length: 6 }, (_, i) => shiftIsoDate(start, i));
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify([
        { date: days[0], morningHRV: 50, restingHR: 60, sleepHours: 6, steps: 5000 },
        { date: days[1], morningHRV: 55, restingHR: 59, sleepHours: 7, steps: 6000 },
        { date: days[2], morningHRV: 60, restingHR: 58, sleepHours: 7.5, steps: 7000 },
        { date: days[3], morningHRV: 65, restingHR: 57, sleepHours: 8, steps: 8000 },
        { date: days[4], morningHRV: 70, restingHR: 56, sleepHours: 8.5, steps: 9000 },
        { date: days[5], morningHRV: 75, restingHR: 55, sleepHours: 9, steps: 10000 },
      ]),
    );
    // Текущий дневной снимок перекрывает поля дня (HRV), но не стирает шаги истории.
    localStorage.setItem('he_wearable_daily', JSON.stringify({ date: days[5], morningHRV: 80, sleepHours: 9.5 }));
    localStorage.setItem(
      'he_sleep_diary',
      JSON.stringify([
        { date: days[0], hours: 7.5 },
        { date: days[1], hours: 8 },
        { date: 'not-a-date', hours: 5 },
      ]),
    );
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        { date: days[0], pain: { zones: {}, totalScore: 3 }, symptoms: [] },
        { date: days[1], pain: { zones: {}, totalScore: 5 }, symptoms: [] },
        { date: days[2], pain: null, symptoms: [] },
      ]),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: days[0], weight: 80.5 },
        { date: days[1], weight: 81 },
        { date: days[1], weight: 81.2 },
      ]),
    );
    localStorage.setItem(
      'he_food_log',
      JSON.stringify([
        { date: days[0], kcal: 500 },
        { date: days[0], kcal: 300 },
        { date: days[1], kcal: 2000 },
      ]),
    );
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        { sessionId: 's1', date: days[0], totalVolume: 5000, exercises: [] },
        {
          sessionId: 's2',
          date: days[1],
          totalVolume: 0,
          exercises: [
            {
              exerciseName: 'Присед',
              sets: [
                { weightKg: 100, reps: 5 },
                { weightKg: 100, reps: 5 },
              ],
            },
          ],
        },
        { sessionId: 's3', date: days[2], totalVolume: 0, exercises: [] },
      ]),
    );

    const series = buildCorrelationSeries();
    // Сон: дни 1–2 из дневника сна, дни 3–6 — фолбэк на носимый.
    expect(series.sleep.get(days[0])).toBe(7.5);
    expect(series.sleep.get(days[1])).toBe(8);
    expect(series.sleep.get(days[2])).toBe(7.5);
    expect(series.sleep.get(days[5])).toBe(9.5);
    expect(series.sleep.has('not-a-date')).toBe(false);
    // HRV: daily перекрывает последний день истории; пульс и шаги — из истории.
    expect(series.hrv.get(days[5])).toBe(80);
    expect(series.hrv.get(days[0])).toBe(50);
    expect(series.restingHr.get(days[0])).toBe(60);
    expect(series.restingHr.get(days[5])).toBe(55);
    expect(series.steps.get(days[5])).toBe(10000);
    // Боль: только дни с реальной записью боли.
    expect(series.pain.get(days[0])).toBe(3);
    expect(series.pain.get(days[1])).toBe(5);
    expect(series.pain.has(days[2])).toBe(false);
    // Вес: последняя валидная запись дня.
    expect(series.weight.get(days[0])).toBe(80.5);
    expect(series.weight.get(days[1])).toBe(81.2);
    // Калории: сумма за день.
    expect(series.kcal.get(days[0])).toBe(800);
    expect(series.kcal.get(days[1])).toBe(2000);
    // Объём: totalVolume или вес × повторы; пустая сессия без объёма не создаёт день.
    expect(series.workoutVolume.get(days[0])).toBe(5000);
    expect(series.workoutVolume.get(days[1])).toBe(1000);
    expect(series.workoutVolume.has(days[2])).toBe(false);

    // Интеграция: compute без series читает localStorage и фильтрует окно.
    const rows = computeHealthCorrelations({ windowDays: 14, today: days[5] });
    const sleepHrv = rowById(rows, 'sleep_hrv');
    expect(sleepHrv.n).toBe(6);
    expect(sleepHrv.sufficient).toBe(true);
    expect(sleepHrv.r).not.toBeNull();
    const weightKcal = rowById(rows, 'weight_kcal');
    expect(weightKcal.n).toBe(2);
    expect(weightKcal.sufficient).toBe(false);
    expect(weightKcal.note).toBe('недостаточно данных (n=2 из 6)');
    const loadPain = rowById(rows, 'load_pain');
    expect(loadPain.n).toBe(2);
    expect(loadPain.sufficient).toBe(false);
  });

  it('битый JSON во всех ключах → пустые серии, без исключений; все строки insufficient', () => {
    for (const key of [
      'he_wearable_history_v1',
      'he_wearable_daily',
      'he_sleep_diary',
      'he_health_diary',
      'he_weight_log',
      'he_food_log',
      'he_workout_log_v2',
    ]) {
      localStorage.setItem(key, '{broken json');
    }
    const series = buildCorrelationSeries();
    expect(series.sleep.size).toBe(0);
    expect(series.hrv.size).toBe(0);
    expect(series.restingHr.size).toBe(0);
    expect(series.steps.size).toBe(0);
    expect(series.pain.size).toBe(0);
    expect(series.weight.size).toBe(0);
    expect(series.kcal.size).toBe(0);
    expect(series.workoutVolume.size).toBe(0);

    const rows = computeHealthCorrelations({ windowDays: 14, today: '2026-05-06' });
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(row.sufficient).toBe(false);
      expect(row.r).toBeNull();
      expect(row.note).toBe('недостаточно данных (n=0 из 6)');
    }
  });
});
