import { describe, it, expect } from 'vitest';
import {
  computeBMR,
  calcTrendFromHistory,
  calcTrendWithConfidence,
  calcAdaptiveAdjustment,
  reverseDietPlan,
  calcJPBodyFat,
  calcDurninBodyFat,
  energyDensityPerKg,
} from '../metabolic-constants';

const dayIso = (i: number) => `2026-01-${String(i + 1).padStart(2, '0')}`;

describe('metabolic-constants: guard-ы computeBMR', () => {
  it('NaN/0/отрицательные/Infinity входы санитизируются в дефолты 70/175/30/male', () => {
    const fallback = computeBMR({ weight: 70, height: 175, age: 30, sex: 'male' });
    const cases = [
      computeBMR({ weight: Number.NaN, height: Number.NaN, age: Number.NaN, sex: 'male' }),
      computeBMR({ weight: 0, height: 0, age: 0, sex: 'male' }),
      computeBMR({ weight: -80, height: -180, age: -30, sex: 'male' }),
      computeBMR({
        weight: Number.POSITIVE_INFINITY,
        height: Number.POSITIVE_INFINITY,
        age: Number.POSITIVE_INFINITY,
        sex: 'male',
      }),
      computeBMR({
        weight: Number.NEGATIVE_INFINITY,
        height: Number.NEGATIVE_INFINITY,
        age: Number.NEGATIVE_INFINITY,
        sex: 'male',
      }),
      computeBMR({ weight: Number.NaN, height: 0, age: -1, sex: 'unknown' as any }),
    ];
    for (const r of cases) {
      expect(r.bmr).toBe(fallback.bmr);
      expect(r.lean).toBe(fallback.lean);
      expect(r.method).toBe(fallback.method);
    }
  });

  it('с bodyFat и без, включая бариатрию/гипотиреоз, bmr/lean конечны и bmr >= 800', () => {
    const inputs = [
      { weight: Number.NaN, height: Number.NaN, age: Number.NaN, sex: 'female' as const },
      { weight: 0, height: 0, age: 0, sex: 'male' as const, bodyFat: Number.NaN },
      { weight: -50, height: -160, age: -20, sex: 'male' as const, bodyFat: 12 },
      { weight: 70, height: 175, age: 30, sex: 'male' as const, bodyFat: Number.POSITIVE_INFINITY },
      { weight: 1, height: 1, age: 500, sex: 'female' as const, postBariatric: true, untreatedHypothyroid: true },
      { weight: Number.MAX_VALUE, height: 175, age: 30, sex: 'male' as const },
      { weight: Number.MAX_VALUE, height: 175, age: 30, sex: 'male' as const, bodyFat: 15 },
    ];
    for (const input of inputs) {
      const r = computeBMR(input as any);
      expect(Number.isFinite(r.bmr)).toBe(true);
      expect(Number.isFinite(r.lean)).toBe(true);
      expect(r.bmr).toBeGreaterThanOrEqual(800);
      expect(r.lean).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(r.bmr)).toBe(true);
    }
    // нижний кламп держится даже после бариатрии/гипотиреоза (иначе 800→704)
    const low = computeBMR({
      weight: 1,
      height: 1,
      age: 80,
      sex: 'female',
      postBariatric: true,
      untreatedHypothyroid: true,
    } as any);
    expect(low.bmr).toBe(800);
  });
});

describe('metabolic-constants: guard-ы тренда веса', () => {
  const clean = [
    { date: '2026-01-01', kg: 80 },
    { date: '2026-01-05', kg: 79.6 },
    { date: '2026-01-09', kg: 79.2 },
    { date: '2026-01-13', kg: 78.8 },
  ];

  it('игнорирует невалидные даты/кг/выбросы диапазона и сортирует по времени', () => {
    const dirty = [
      ...clean,
      { date: 'not-a-date', kg: 70 },
      { date: '2026-01-03', kg: Number.NaN },
      { date: '2026-01-04', kg: Number.POSITIVE_INFINITY },
      { date: '2026-01-05', kg: 10 },
      { date: '2026-01-06', kg: 450 },
      { date: '2026-01-07', kg: 20 },
      { date: '2026-01-08', kg: 400 },
    ];
    const cleanTrend = calcTrendFromHistory(clean);
    expect(Number.isFinite(cleanTrend)).toBe(true);
    expect(calcTrendFromHistory(dirty)).toBe(cleanTrend);
    expect(calcTrendFromHistory([...clean].reverse())).toBe(cleanTrend);

    const cleanConf = calcTrendWithConfidence(clean);
    const dirtyConf = calcTrendWithConfidence(dirty);
    expect(dirtyConf).toEqual(cleanConf);
    expect(Number.isFinite(dirtyConf.trend)).toBe(true);
    expect(Number.isFinite(dirtyConf.r2)).toBe(true);
    expect(Number.isFinite(dirtyConf.days)).toBe(true);
    expect(dirtyConf.days).toBe(12);
  });

  it('невалидная история и короткий span → 0 / нулевой объект, без NaN', () => {
    const junk = [
      { date: 'bad', kg: 80 },
      { date: '2026-01-02', kg: Number.NaN },
      { date: '2026-01-03', kg: 400 },
    ];
    expect(calcTrendFromHistory(junk)).toBe(0);
    expect(calcTrendWithConfidence(junk)).toEqual({ trend: 0, r2: 0, n: 0, days: 0 });

    const shortSpan = [
      { date: '2026-01-01', kg: 80 },
      { date: '2026-01-02', kg: 79.5 },
      { date: '2026-01-03', kg: 79 },
    ];
    expect(calcTrendFromHistory(shortSpan)).toBe(0);
    expect(calcTrendWithConfidence(shortSpan)).toEqual({ trend: 0, r2: 0, n: 0, days: 0 });
  });

  it('монотонный 14-точечный тренд −5кг не сплющивается фильтром выбросов', () => {
    const h = Array.from({ length: 14 }, (_, i) => ({ date: dayIso(i), kg: 85 - (5 * i) / 13 }));
    const t = calcTrendFromHistory(h);
    // 5кг за 13 дней = -2.6923 кг/нед
    expect(t).toBeCloseTo(-2.69, 1);
  });

  it('реальный тренд −10кг на 3 точках не стирается (старый медианный фильтр давал 0)', () => {
    const h = [
      { date: '2026-01-01', kg: 80 },
      { date: '2026-01-06', kg: 75 },
      { date: '2026-01-11', kg: 70 },
    ];
    const t = calcTrendFromHistory(h);
    // 10кг за 10 дней = -7 кг/нед; старый медианный фильтр оставлял 1 точку → 0
    expect(t).toBeCloseTo(-7, 1);
  });

  it('одиночный спайк-выброс отфильтровывается', () => {
    const spikes = Array.from({ length: 14 }, (_, i) => ({
      date: dayIso(i),
      kg: i === 7 ? 85.3 : 80 - 0.1 * i,
    }));
    const t = calcTrendFromHistory(spikes);
    // базовый тренд −0.1 кг/д = −0.7 кг/нед; спайк +6кг не должен его перевернуть
    expect(t).toBeCloseTo(-0.7, 1);
  });
});

describe('metabolic-constants: guard-ы reverseDietPlan', () => {
  it('нечисловые current/target → []', () => {
    expect(reverseDietPlan(Number.NaN, 2600)).toEqual([]);
    expect(reverseDietPlan(2200, Number.NaN)).toEqual([]);
    expect(reverseDietPlan(Number.POSITIVE_INFINITY, 2600)).toEqual([]);
    expect(reverseDietPlan(2200, Number.NEGATIVE_INFINITY)).toEqual([]);
  });

  it('step/stepDays <= 0 или нечисловые → дефолты 100/7', () => {
    const expected = reverseDietPlan(2200, 2600);
    expect(expected[0]).toEqual({ week: 1, kcal: 2300, note: '+100ккал /7д' });
    expect(reverseDietPlan(2200, 2600, 0, 0)).toEqual(expected);
    expect(reverseDietPlan(2200, 2600, -100, -5)).toEqual(expected);
    expect(reverseDietPlan(2200, 2600, Number.NaN, Number.NaN)).toEqual(expected);
    expect(reverseDietPlan(2200, 2600, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)).toEqual(expected);
  });

  it('current >= target → одна неделя с текущей ккал (не двигает вниз к target)', () => {
    expect(reverseDietPlan(2600, 2200)).toEqual([{ week: 1, kcal: 2600, note: 'Цель достигнута' }]);
    expect(reverseDietPlan(2200, 2200)).toEqual([{ week: 1, kcal: 2200, note: 'Цель достигнута' }]);
  });

  it('не больше 12 недель, значения монотонно растут и конечны', () => {
    const far = reverseDietPlan(1500, 5000, 100, 7);
    expect(far.length).toBe(12);
    for (let i = 0; i < far.length; i++) {
      expect(far[i].week).toBe(i + 1);
      expect(Number.isFinite(far[i].kcal)).toBe(true);
      if (i > 0) expect(far[i].kcal).toBeGreaterThan(far[i - 1].kcal);
    }
    const near = reverseDietPlan(2000, 2350, 100, 7);
    expect(near.map((p) => p.kcal)).toEqual([2100, 2200, 2300, 2350]);
  });
});

describe('metabolic-constants: guard-ы body fat (JP/Durnin)', () => {
  it('JP: невалидные sum/age/sex → null (без NaN), валидные значения сохранены', () => {
    expect(calcJPBodyFat(Number.NaN, 30, 'male')).toBeNull();
    expect(calcJPBodyFat(Number.POSITIVE_INFINITY, 30, 'male')).toBeNull();
    expect(calcJPBodyFat(50, Number.NaN, 'male')).toBeNull();
    expect(calcJPBodyFat(50, Number.POSITIVE_INFINITY, 'male')).toBeNull();
    expect(calcJPBodyFat(50, 9, 'male')).toBeNull();
    expect(calcJPBodyFat(50, 101, 'male')).toBeNull();
    expect(calcJPBodyFat(50, 30, 'other' as any)).toBeNull();
    expect(calcJPBodyFat(4, 30, 'male')).toBeNull();
    expect(calcJPBodyFat(201, 30, 'male')).toBeNull();
    const valid = calcJPBodyFat(50, 30, 'male');
    expect(valid).not.toBeNull();
    expect(valid!).toBeGreaterThan(8);
    expect(valid!).toBeLessThan(25);
    expect(calcJPBodyFat(50, 30, 'female')).not.toBeNull();
  });

  it('Durnin: невалидные sum/age/sex → null (без NaN), валидные значения сохранены', () => {
    expect(calcDurninBodyFat(Number.NaN, 30, 'male')).toBeNull();
    expect(calcDurninBodyFat(Number.NEGATIVE_INFINITY, 30, 'male')).toBeNull();
    expect(calcDurninBodyFat(45, Number.NaN, 'male')).toBeNull();
    expect(calcDurninBodyFat(45, 9, 'male')).toBeNull();
    expect(calcDurninBodyFat(45, 101, 'male')).toBeNull();
    expect(calcDurninBodyFat(45, 30, 'other' as any)).toBeNull();
    expect(calcDurninBodyFat(8, 30, 'male')).toBeNull();
    expect(calcDurninBodyFat(301, 30, 'male')).toBeNull();
    expect(calcDurninBodyFat(45, 30, 'male')).not.toBeNull();
    expect(calcDurninBodyFat(45, 30, 'female')).not.toBeNull();
  });
});

describe('metabolic-constants: guard-ы energyDensityPerKg и adaptive', () => {
  it('energyDensityPerKg: нечисловой bodyFat → fallback 18%, результат конечен', () => {
    const fallback = energyDensityPerKg(18);
    expect(Number.isFinite(fallback)).toBe(true);
    expect(energyDensityPerKg(Number.NaN)).toBe(fallback);
    expect(energyDensityPerKg(Number.POSITIVE_INFINITY)).toBe(fallback);
    expect(energyDensityPerKg(Number.NEGATIVE_INFINITY)).toBe(fallback);
    expect(energyDensityPerKg(undefined)).toBe(fallback);
    expect(Number.isFinite(energyDensityPerKg(35))).toBe(true);
    expect(energyDensityPerKg(35)).toBeGreaterThan(5000);
  });

  it('calcAdaptiveAdjustment: нечисловой тренд → нулевая поправка и «нет данных»', () => {
    expect(calcAdaptiveAdjustment(Number.NaN, 'cut', 2600)).toEqual({
      adjustment: 0,
      expected: -0.5,
      trend: 0,
      suggest: 'Недостаточно данных о тренде',
    });
    expect(calcAdaptiveAdjustment(Number.POSITIVE_INFINITY, 'bulk', 2600)).toEqual({
      adjustment: 0,
      expected: 0.25,
      trend: 0,
      suggest: 'Недостаточно данных о тренде',
    });
    expect(calcAdaptiveAdjustment(Number.NEGATIVE_INFINITY, 'health', 2600)).toEqual({
      adjustment: 0,
      expected: 0,
      trend: 0,
      suggest: 'Недостаточно данных о тренде',
    });
  });

  it('calcAdaptiveAdjustment: прежние знаки для конечного тренда сохранены', () => {
    expect(calcAdaptiveAdjustment(0, 'cut', 2600).adjustment).toBeLessThan(-200);
    expect(calcAdaptiveAdjustment(0, 'cut', 2600).adjustment).toBeGreaterThanOrEqual(-500);
    expect(calcAdaptiveAdjustment(0, 'bulk', 2600).adjustment).toBeGreaterThan(0);
    expect(calcAdaptiveAdjustment(-0.5, 'cut', 2600).adjustment).toBe(0);
    expect(calcAdaptiveAdjustment(-0.5, 'cut', 2600).suggest).toBe('Тренд совпадает с целью');
    expect(calcAdaptiveAdjustment(0, 'health', 2600).adjustment).toBe(0);
    expect(calcAdaptiveAdjustment(0, 'health', 2600).suggest).toBe('Вес стабилен — здоровье');
  });
});

describe('metabolic-constants: спайки на малых выборках и согласованность тренда', () => {
  it('4 точки 80/80/80/90 и 5 точек с +10кг спайком не дают ложный тренд', () => {
    const four = [
      { date: '2026-01-01', kg: 80 },
      { date: '2026-01-02', kg: 80 },
      { date: '2026-01-03', kg: 80 },
      { date: '2026-01-04', kg: 90 },
    ];
    expect(Math.abs(calcTrendFromHistory(four))).toBeLessThan(1);
    expect(Math.abs(calcTrendWithConfidence(four).trend)).toBeLessThan(1);
    const five = [
      { date: '2026-01-01', kg: 80 },
      { date: '2026-01-02', kg: 79.9 },
      { date: '2026-01-03', kg: 79.8 },
      { date: '2026-01-04', kg: 79.7 },
      { date: '2026-01-05', kg: 89.7 },
    ];
    expect(calcTrendFromHistory(five)).toBeCloseTo(-0.7, 1);
  });

  it('calcTrendFromHistory и calcTrendWithConfidence используют один отфильтрованный тренд/r2', () => {
    const spikes = Array.from({ length: 14 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      kg: i === 7 ? 85.3 : 80 - 0.1 * i,
    }));
    const trend = calcTrendFromHistory(spikes);
    const conf = calcTrendWithConfidence(spikes);
    expect(conf.trend).toBe(trend);
    expect(trend).toBeCloseTo(-0.7, 1);
    expect(conf.r2).toBeGreaterThan(0.35);
    expect(conf.n).toBe(13);
  });

  it('reverseDietPlan: последний частичный шаг пишет фактический прирост, а не полный step', () => {
    const plan = reverseDietPlan(2000, 2350, 100, 7);
    expect(plan.map((p) => p.kcal)).toEqual([2100, 2200, 2300, 2350]);
    expect(plan[plan.length - 1]!.note).toBe('+50ккал /7д');
    expect(plan[0]!.note).toBe('+100ккал /7д');
  });
});
