/**
 * Регрессии 2026-12-22 — остаточные P2/P3-гарды валидации legacy-калькуляторов
 * метаболики и activity-catalog: нечисловой вход не должен давать NaN/Infinity,
 * перечисления валидируются, проекция состава тела остаётся согласованной.
 */
import { describe, expect, it } from 'vitest';
import {
  buildMetHours,
  buildMetHoursPro,
  calcAdaptiveTDEE,
  calcAdaptiveTDEEv3,
  calcBodyCompProjection,
  calcMaintenanceFinder,
  calcProteinTimingPro,
  calcWater,
  parseWeeklyScheduleText,
} from '../metabolic-hub.engine';
import { DIAAS_TABLE, estimateSweatRatePopulation, parseWeeklyScheduleTextV2 } from '../../core/activity-catalog';

const base = { weight: 80, height: 180, age: 30, sex: 'male' as const };

function expectAllNumbersFinite(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} = ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => expectAllNumbersFinite(v, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) expectAllNumbersFinite(v, `${path}.${k}`);
  }
}

const impliedFfmi = (weight: number, bodyFat: number, height: number): number => {
  const hM = height / 100;
  return (weight * (1 - bodyFat / 100)) / (hM * hM) + 6.1 * (1.8 - hM);
};

const weightHistory = Array.from({ length: 8 }, (_, i) => ({
  date: `2026-01-${String(i * 3 + 1).padStart(2, '0')}`,
  kg: 83 - i * 0.3,
}));

describe('calcWater — валидация входа и конечность выхода', () => {
  it('NaN/нулевой вход не даёт NaN/Infinity ни в одном числе и в note', () => {
    const r = calcWater({
      weight: NaN,
      height: 0,
      age: NaN,
      sex: 'male',
      trainingDays: NaN,
      trimester: 99,
    } as any);
    expectAllNumbersFinite(r);
    expect(r.note).not.toMatch(/NaN|Infinity/);
    expect(r.nat).toBeGreaterThanOrEqual(0);
    expect(r.aas).toBeGreaterThanOrEqual(0);
    expect(r.perHour).toBeGreaterThanOrEqual(0);
  });

  it('беременность +300 только у женщины с триместром 1–3; мужчина/невалидный триместр — 0', () => {
    const maleBase = calcWater({ ...base, trainingDays: 0, cardioMin: 0 });
    const maleTrimester99 = calcWater({ ...base, trainingDays: 0, cardioMin: 0, trimester: 99 } as any);
    const maleTrimester2 = calcWater({ ...base, trainingDays: 0, cardioMin: 0, trimester: 2 } as any);
    expect(maleTrimester99.breakdown.pregnancy).toBe(0);
    expect(maleTrimester99.nat - maleBase.nat).toBe(0);
    expect(maleTrimester2.breakdown.pregnancy).toBe(0);
    expect(maleTrimester2.nat - maleBase.nat).toBe(0);

    const femaleBase = calcWater({ ...base, sex: 'female', trainingDays: 0, cardioMin: 0 });
    const femaleTrimester2 = calcWater({ ...base, sex: 'female', trainingDays: 0, cardioMin: 0, trimester: 2 } as any);
    expect(femaleTrimester2.breakdown.pregnancy).toBe(300);
    expect(femaleTrimester2.nat - femaleBase.nat).toBe(300);
    for (const trimester of [0, -1, 4, 99, NaN]) {
      const r = calcWater({ ...base, sex: 'female', trainingDays: 0, cardioMin: 0, trimester } as any);
      expect(r.breakdown.pregnancy, `trimester ${trimester}`).toBe(0);
      expect(r.nat - femaleBase.nat).toBe(0);
    }
  });

  it('лактация: +700 exclusive, +400 mixed у женщины; прочее/мужчина — 0', () => {
    const f = { ...base, sex: 'female' as const };
    const baseWater = calcWater({ ...f, trainingDays: 0, cardioMin: 0 });
    const ex = calcWater({ ...f, trainingDays: 0, cardioMin: 0, lactating: 'exclusive' } as any);
    const mix = calcWater({ ...f, trainingDays: 0, cardioMin: 0, lactating: 'mixed' } as any);
    const bogus = calcWater({ ...f, trainingDays: 0, cardioMin: 0, lactating: 'bogus' } as any);
    expect(ex.breakdown.pregnancy).toBe(700);
    expect(mix.breakdown.pregnancy).toBe(400);
    expect(bogus.breakdown.pregnancy).toBe(0);
    expect(ex.nat - baseWater.nat).toBe(700);
    expect(mix.nat - baseWater.nat).toBe(400);
    expect(bogus.nat - baseWater.nat).toBe(0);
    const maleLac = calcWater({ ...base, trainingDays: 0, cardioMin: 0, lactating: 'exclusive' } as any);
    expect(maleLac.breakdown.pregnancy).toBe(0);
  });

  it('лактация имеет приоритет над триместром (как в pregnancyTDEEAdd); мужчина — 0', () => {
    const both = calcWater({
      ...base,
      sex: 'female',
      trainingDays: 0,
      cardioMin: 0,
      trimester: 2,
      lactating: 'exclusive',
    } as any);
    expect(both.breakdown.pregnancy).toBe(700);
    expect(both.note).toContain('+700');
  });

  it('trainingDays NaN/Infinity → как 3 (включая электролиты); trainingHours клампится 0..14', () => {
    const nanDays = calcWater({ ...base, trainingDays: NaN, cardioMin: 0, trainingHours: undefined } as any);
    const infDays = calcWater({ ...base, trainingDays: Infinity, cardioMin: 0, trainingHours: undefined } as any);
    const threeDays = calcWater({ ...base, trainingDays: 3, cardioMin: 0 });
    expect(nanDays.breakdown.training).toBe(threeDays.breakdown.training);
    expect(nanDays.breakdown.sessionSweatMl).toBe(threeDays.breakdown.sessionSweatMl);
    expect(nanDays.electrolytes.sodiumMg).toBe(threeDays.electrolytes.sodiumMg);
    expect(infDays.breakdown.sessionSweatMl).toBe(threeDays.breakdown.sessionSweatMl);
    expect(infDays.electrolytes.sodiumMg).toBe(threeDays.electrolytes.sodiumMg);
    expectAllNumbersFinite(nanDays);
    expectAllNumbersFinite(infDays);

    const clampedHigh = calcWater({
      ...base,
      trainingDays: 1,
      cardioMin: 0,
      trainingHours: 100,
      sweatRate: 600,
      standingHours: 0,
    } as any);
    expect(clampedHigh.breakdown.training).toBe(Math.round((14 * 600 * 0.85) / 7));
    expectAllNumbersFinite(clampedHigh);

    const clampedLow = calcWater({
      ...base,
      trainingDays: 1,
      cardioMin: 0,
      trainingHours: -5,
      sweatRate: 600,
    } as any);
    expect(clampedLow.breakdown.training).toBe(0);
    expectAllNumbersFinite(clampedLow);
  });

  it('hasBF: только конечный bodyFat в (3;70), как в computeBMR', () => {
    for (const bf of [3, 70, NaN, Infinity, -5]) {
      const r = calcWater({ ...base, bodyFat: bf, trainingDays: 0, cardioMin: 0 } as any);
      expect(r.baseLeanModel, `bf=${bf}`).toBe(r.baseIOM);
      expectAllNumbersFinite(r);
    }
    const withBf = calcWater({ ...base, bodyFat: 15, trainingDays: 0, cardioMin: 0 });
    expect(withBf.baseLeanModel).not.toBe(withBf.baseIOM);
    expectAllNumbersFinite(withBf);
  });
});

describe('calcBodyCompProjection — согласованность hold_weight и hold_ffmi', () => {
  it('hold_weight: рост FFMI не опускает жир ниже 5%, ffmi согласован с weight/bodyFat', () => {
    const res = calcBodyCompProjection({ weight: 85, height: 180, bodyFat: 6, years: 10, mode: 'hold_weight' });
    expect(res).toHaveLength(11);
    for (const p of res) {
      expect(p.weight).toBe(85);
      expect(p.bodyFat).toBeGreaterThanOrEqual(5);
      expect(Math.abs(impliedFfmi(p.weight, p.bodyFat, 180) - p.ffmi)).toBeLessThan(0.15);
    }
    const last = res[res.length - 1]!;
    expect(last.bodyFat).toBe(5);
    expect(last.ffmi).toBeLessThan(26.2);
  });

  it('hold_ffmi: год 0 сохраняет 3% жира и входной вес, далее пол 5%; ffmi согласован', () => {
    const res = calcBodyCompProjection({ weight: 80, height: 180, bodyFat: 3, years: 2, mode: 'hold_ffmi' });
    expect(res[0]!.bodyFat).toBe(3);
    expect(res[0]!.weight).toBe(80);
    expect(res[1]!.bodyFat).toBe(5);
    expect(res[2]!.bodyFat).toBe(5);
    for (const p of res) {
      expect(Math.abs(impliedFfmi(p.weight, p.bodyFat, 180) - p.ffmi)).toBeLessThan(0.15);
    }
  });
});

describe('calcProteinTimingPro — валидация чисел/источника', () => {
  it('NaN/Infinity/невалидные приёмы и вес не дают NaN, неизвестный источник → mixed', () => {
    const nan = calcProteinTimingPro(NaN, NaN, NaN, 'nonsense', NaN);
    expectAllNumbersFinite(nan);
    expect(nan.perMeal).toBe(0);
    expect(nan.perMealGPerKg).toBe(0);
    expect(nan.leucinePerMeal).toBe(0);
    expect(nan.ceiling).toBe(0.55);
    expect(nan.preSleepG).toBe(35);
    expect(nan.diaas).toBe(DIAAS_TABLE.mixed.diaas);
    expect(nan.note).not.toMatch(/NaN|Infinity/);

    const inf = calcProteinTimingPro(Infinity, Infinity, Infinity, 'whey', Infinity);
    expectAllNumbersFinite(inf);
    expect(inf.perMeal).toBe(0);
    expect(inf.perMealGPerKg).toBe(0);
    expect(inf.ceiling).toBe(0.55);
    expect(inf.diaas).toBe(DIAAS_TABLE.whey.diaas);

    expect(calcProteinTimingPro(160, 80, 0, 'whey', 30).perMeal).toBe(160);
    expect(calcProteinTimingPro(160, 80, 99, 'whey', 30).perMeal).toBe(16);
    expect(calcProteinTimingPro(160, 80, NaN, 'whey', 30).perMeal).toBe(40);

    expect(calcProteinTimingPro(160, 80, 4, 'unknown_src', 30)).toEqual(calcProteinTimingPro(160, 80, 4, 'mixed', 30));
    const badWeight = calcProteinTimingPro(160, 0, 4, 'whey', 30);
    expectAllNumbersFinite(badWeight);
    expect(badWeight.perMealGPerKg).toBe(0);
    expect(badWeight.preSleepG).toBe(35);
    expect(calcProteinTimingPro(-10, 80, 4, 'whey', 30).perMeal).toBe(0);
  });
});

describe('расписание и MET-часы — нечисловые значения не протекают', () => {
  const huge = '9'.repeat(400);

  it('parseWeeklyScheduleText (legacy): огромное число → конечные часы, не NaN/Infinity', () => {
    const parsed = parseWeeklyScheduleText(`силовая ${huge}ч, бег 1.5ч`);
    expect(parsed).not.toBeNull();
    for (const s of parsed!) {
      expect(Number.isFinite(s.hours)).toBe(true);
      expect(s.hours).toBeGreaterThanOrEqual(0.25);
      expect(s.hours).toBeLessThanOrEqual(15);
    }
    expect(parsed!.find((s) => s.key === 'strength')!.hours).toBe(1);
    expect(parsed!.find((s) => s.key === 'running_moderate')!.hours).toBeCloseTo(1.5, 5);
    const minutes = parseWeeklyScheduleText(`силовая ${huge}мин`);
    expect(minutes).not.toBeNull();
    expect(minutes!.every((s) => Number.isFinite(s.hours))).toBe(true);
  });

  it('parseWeeklyScheduleTextV2: нечисловые часы отбрасываются, результат не содержит NaN', () => {
    expect(parseWeeklyScheduleTextV2(`run ${huge} km`)).toBeNull();
    expect(parseWeeklyScheduleTextV2(`swim ${huge} min`)).toBeNull();
    expect(parseWeeklyScheduleTextV2(`yoga ${huge}`)).toBeNull();
    const valid = parseWeeklyScheduleTextV2('mon: swim 45min, yoga 1h');
    expect(valid).not.toBeNull();
    expect(valid!.every((x) => Number.isFinite(x.hours) && x.hours >= 0.25 && x.hours <= 15)).toBe(true);
  });

  it('buildMetHours / buildMetHoursPro игнорируют NaN/Infinity часы', () => {
    expect(
      buildMetHours([
        { key: 'strength', hours: NaN },
        { key: 'running_moderate', hours: Infinity },
        { key: 'yoga', hours: 2 },
      ]),
    ).toBe(6);
    expect(buildMetHours([{ key: 'strength', hours: NaN }])).toBe(0);
    expect(
      buildMetHoursPro([
        { key: 'cycling', hours: NaN },
        { key: 'walking', hours: -Infinity },
        { key: 'strength', hours: 2 },
      ]),
    ).toBe(12);
    expect(buildMetHoursPro([{ key: 'strength', hours: Infinity }])).toBe(0);
  });
});

describe('estimateSweatRatePopulation — валидация enum/веса и границы', () => {
  const defaults = { intensity: 'moderate' as const, environment: 'temperate' as const, weightKg: 70 };

  it('невалидные intensity/environment/weight → безопасные дефолты', () => {
    const fallback = estimateSweatRatePopulation(defaults);
    const invalid = estimateSweatRatePopulation({
      intensity: 'sprint' as any,
      environment: 'arctic' as any,
      weightKg: NaN,
    });
    expect(invalid.rateLPerH).toBe(fallback.rateLPerH);
    expect(invalid.range).toEqual(fallback.range);
    expect(invalid.rateLPerH).toBe(1);
    expect(estimateSweatRatePopulation({ ...defaults, weightKg: 0 }).rateLPerH).toBe(1);
    expect(estimateSweatRatePopulation({ ...defaults, weightKg: -50 }).rateLPerH).toBe(1);
    expect(estimateSweatRatePopulation({ ...defaults, weightKg: Infinity }).rateLPerH).toBe(1);
  });

  it('rateLPerH и range всегда конечны и в 0.4..2.4', () => {
    const extremeHigh = estimateSweatRatePopulation({
      intensity: 'hard',
      environment: 'hot_humid',
      weightKg: 200,
      acclimated: true,
    });
    expect(extremeHigh.rateLPerH).toBe(2.4);
    const extremeLow = estimateSweatRatePopulation({ intensity: 'easy', environment: 'cool', weightKg: 35 });
    expect(extremeLow.rateLPerH).toBe(0.4);
    for (const r of [extremeHigh, extremeLow]) {
      expectAllNumbersFinite(r);
      expect(r.rateLPerH).toBeGreaterThanOrEqual(0.4);
      expect(r.rateLPerH).toBeLessThanOrEqual(2.4);
      for (const x of r.range) {
        expect(x).toBeGreaterThanOrEqual(0.4);
        expect(x).toBeLessThanOrEqual(2.4);
      }
    }
  });
});

describe('calcMaintenanceFinder / calcAdaptiveTDEE — нечисловой intake', () => {
  it('calcMaintenanceFinder: NaN/Infinity/отрицательный intake не даёт NaN, tdee = 0', () => {
    for (const intake of [NaN, Infinity, -Infinity, -100]) {
      const r = calcMaintenanceFinder(weightHistory, intake);
      expect(r, `intake ${intake}`).not.toBeNull();
      expectAllNumbersFinite(r);
      expect(r!.tdee).toBe(0);
      expect(r!.note).not.toMatch(/NaN|Infinity/);
    }
    const ok = calcMaintenanceFinder(weightHistory, 2800);
    expect(ok).not.toBeNull();
    expectAllNumbersFinite(ok);
    expect(ok!.tdee).toBeGreaterThan(0);
  });

  it('calcMaintenanceFinder: пустая/невалидная/короткая история → null', () => {
    expect(calcMaintenanceFinder([], 2800)).toBeNull();
    expect(calcMaintenanceFinder(weightHistory.slice(0, 6), 2800)).toBeNull();
    expect(
      calcMaintenanceFinder(
        Array.from({ length: 8 }, () => ({ date: 'bad', kg: NaN })),
        2800,
      ),
    ).toBeNull();
    expect(calcMaintenanceFinder(null as any, 2800)).toBeNull();
  });

  it('calcAdaptiveTDEE: NaN/Infinity/отрицательный intake → null, валидный — конечные числа', () => {
    expect(calcAdaptiveTDEE({ weightHistory, avgIntakeKcal: NaN })).toBeNull();
    expect(calcAdaptiveTDEE({ weightHistory, avgIntakeKcal: Infinity })).toBeNull();
    expect(calcAdaptiveTDEE({ weightHistory, avgIntakeKcal: -500 })).toBeNull();
    const r = calcAdaptiveTDEE({ weightHistory, avgIntakeKcal: 2800, bodyFatPct: 15, goal: 'cut' });
    expect(r).not.toBeNull();
    expectAllNumbersFinite(r);
    expect(r!.note).not.toMatch(/NaN|Infinity/);
  });

  it('дубли дат (нулевой размах) не дают выдуманный TDEE: finder/v2/v3 → null', () => {
    const sameDay = Array.from({ length: 8 }, (_, i) => ({ date: '2026-01-01', kg: 82 + i * 0.01 }));
    expect(calcMaintenanceFinder(sameDay, 2800)).toBeNull();
    expect(calcAdaptiveTDEE({ weightHistory: sameDay, avgIntakeKcal: 2800 })).toBeNull();
    expect(calcAdaptiveTDEEv3({ weightHistory: sameDay, avgIntakeKcal: 2800, logDays: 14 })).toBeNull();
  });

  it('calcAdaptiveTDEEv3: NaN/Infinity/отрицательный intake → null; валидный — конечные числа', () => {
    for (const intake of [NaN, Infinity, -Infinity, -500, 0]) {
      expect(calcAdaptiveTDEEv3({ weightHistory, avgIntakeKcal: intake, logDays: 14 }), `intake ${intake}`).toBeNull();
    }
    const r = calcAdaptiveTDEEv3({ weightHistory, avgIntakeKcal: 2800, bodyFatPct: 15, goal: 'cut', logDays: 14 });
    expect(r).not.toBeNull();
    expectAllNumbersFinite(r);
    expect(r!.note).not.toMatch(/NaN|Infinity/);
  });
});
