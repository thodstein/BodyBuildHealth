import { describe, expect, it } from 'vitest';
import { analyzeNutritionPatterns, type PatternInput } from '../patterns.engine';
import { parseLocalIsoDate, shiftIsoDate } from '../../../core/local-date';

const END = '2026-12-30';

function proteinSeries(proteins: number[], kcal = 2000): PatternInput['intakeSeries'] {
  const n = proteins.length;
  return proteins.map((proteinG, i) => ({
    date: shiftIsoDate(END, -(n - 1 - i)),
    kcal,
    proteinG,
    weekend: false,
  }));
}

function ids(r: ReturnType<typeof analyzeNutritionPatterns>): string[] {
  return r.map((x) => x.id);
}

describe('analyzeNutritionPatterns — пустые и короткие данные', () => {
  it('пустой ввод и мусор → [] (без выдуманных выводов)', () => {
    expect(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: [] })).toEqual([]);
    expect(
      analyzeNutritionPatterns({
        weightSeries: [
          { date: 'bad', weightKg: 80 },
          { date: END, weightKg: Number.NaN },
        ],
        intakeSeries: [{ date: END, kcal: -100 }],
      }),
    ).toEqual([]);
  });

  it('одного дня питания недостаточно ни для одного инсайта', () => {
    expect(
      analyzeNutritionPatterns({
        weightSeries: [],
        intakeSeries: [{ date: END, kcal: 3000, weekend: true }],
      }),
    ).toEqual([]);
  });

  it('данные за пределами 8 недель и после today отбрасываются', () => {
    const old = [
      { date: '2026-10-01', kcal: 3000, weekend: true },
      { date: '2026-10-02', kcal: 3000, weekend: true },
      { date: '2026-10-03', kcal: 2000, weekend: false },
      { date: '2026-10-04', kcal: 2000, weekend: false },
      { date: '2026-10-05', kcal: 2000, weekend: false },
    ];
    expect(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: old, today: END })).toEqual([]);

    const future = [
      { date: shiftIsoDate(END, 5), kcal: 2000, weekend: false },
      { date: shiftIsoDate(END, 6), kcal: 2000, weekend: false },
      { date: shiftIsoDate(END, 7), kcal: 2000, weekend: false },
    ];
    expect(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: future, today: END })).toEqual([]);
  });
});

describe('analyzeNutritionPatterns — выходные', () => {
  const weekday = (off: number) => ({ date: shiftIsoDate(END, off), kcal: 2000, weekend: false });
  const weekend = (off: number, kcal: number) => ({ date: shiftIsoDate(END, off), kcal, weekend: true });

  it('выходные > будней на 15% при ≥2 выходных и ≥3 буднях → warn', () => {
    const r = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: [weekday(-20), weekday(-19), weekday(-18), weekend(-16, 2800), weekend(-15, 2800)],
      today: END,
    });
    const w = r.find((i) => i.id === 'weekend_overshoot');
    expect(w).toBeTruthy();
    expect(w!.tone).toBe('warn');
    expect(w!.text).toContain('Выходные');
    expect(w!.text).toContain('+40%');
    expect(w!.evidence).toContain('Выходные: 2 дн.');
    expect(w!.evidence).toContain('будни: 3 дн.');
  });

  it('выходные в пределах +15% → инсайта нет', () => {
    const r = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: [weekday(-20), weekday(-19), weekday(-18), weekend(-16, 2200), weekend(-15, 2200)],
      today: END,
    });
    expect(ids(r)).not.toContain('weekend_overshoot');
  });

  it('выходные определяются по дате (Сб/Вс), если флаг weekend не передан', () => {
    const r = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: [
        { date: '2026-12-23', kcal: 2000 }, // Ср
        { date: '2026-12-24', kcal: 2000 }, // Чт
        { date: '2026-12-25', kcal: 2000 }, // Пт
        { date: '2026-12-26', kcal: 2800 }, // Сб
        { date: '2026-12-27', kcal: 2800 }, // Вс
      ],
      today: END,
    });
    const w = r.find((i) => i.id === 'weekend_overshoot');
    expect(w).toBeTruthy();
    expect(w!.evidence).toContain('Выходные: 2 дн.');
    expect(w!.evidence).toContain('будни: 3 дн.');
  });

  it('мало данных (1 выходной или 2 будних дня) → инсайта нет', () => {
    const oneWeekend = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: [weekday(-20), weekday(-19), weekday(-18), weekend(-16, 3000)],
      today: END,
    });
    expect(ids(oneWeekend)).not.toContain('weekend_overshoot');

    const twoWeekdays = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: [weekday(-20), weekday(-19), weekend(-16, 3000), weekend(-15, 3000)],
      today: END,
    });
    expect(ids(twoWeekdays)).not.toContain('weekend_overshoot');
  });
});

describe('analyzeNutritionPatterns — белок', () => {
  it('среднее ниже цели → protein_low (warn) со счётчиком дней ниже цели', () => {
    const proteins = [...Array(10).fill(120), ...Array(10).fill(160)]; // среднее 140 < 150
    const r = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: proteinSeries(proteins),
      proteinTargetG: 150,
      today: END,
    });
    const p = r.find((i) => i.id === 'protein_low');
    expect(p).toBeTruthy();
    expect(p!.tone).toBe('warn');
    expect(p!.text).toContain('140');
    expect(p!.text).toContain('150');
    expect(p!.text).toContain('10 из 20');
    expect(p!.evidence).toContain('Дней с белком: 20');
  });

  it('среднее в норме, но часть дней ниже цели → protein_low_days (info)', () => {
    const proteins = [...Array(15).fill(170), ...Array(5).fill(130)]; // среднее 160 ≥ 150, 5 дней ниже
    const r = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: proteinSeries(proteins),
      proteinTargetG: 150,
      today: END,
    });
    expect(ids(r)).not.toContain('protein_low');
    const p = r.find((i) => i.id === 'protein_low_days');
    expect(p).toBeTruthy();
    expect(p!.tone).toBe('info');
    expect(p!.text).toContain('5 из 20');
  });

  it('без цели или без данных о белке → инсайтов о белке нет', () => {
    const noTarget = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: proteinSeries([100, 100, 100]),
      today: END,
    });
    expect(ids(noTarget).some((id) => id.startsWith('protein_'))).toBe(false);

    const noProtein = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: proteinSeries([100, 100, 100]).map((d) => ({ date: d.date, kcal: d.kcal, weekend: d.weekend })),
      proteinTargetG: 150,
      today: END,
    });
    expect(ids(noProtein).some((id) => id.startsWith('protein_'))).toBe(false);
  });
});

describe('analyzeNutritionPatterns — вес, дисциплина, калории', () => {
  it('плато: ≥3 взвешиваний за 14 дней и разброс ≤0.3 кг → weight_plateau (info)', () => {
    const values = [80, 80.1, 79.9, 80.05, 79.95, 80.1, 79.9, 80];
    const weightSeries = values.map((weightKg, i) => ({
      date: shiftIsoDate(END, -(values.length - 1 - i)),
      weightKg,
    }));
    const r = analyzeNutritionPatterns({ weightSeries, intakeSeries: [], today: END });
    const p = r.find((i) => i.id === 'weight_plateau');
    expect(p).toBeTruthy();
    expect(p!.tone).toBe('info');
    expect(p!.text).toContain('Вес стабилен на протяжении 2 недель');
    expect(p!.evidence).toContain('разброс 0.2 кг');
  });

  it('разброс >0.3 кг или <3 точек за 14 дней → плато нет', () => {
    const wide = [80, 80.2, 80.5, 80.1].map((weightKg, i) => ({
      date: shiftIsoDate(END, -(3 - i)),
      weightKg,
    }));
    expect(ids(analyzeNutritionPatterns({ weightSeries: wide, intakeSeries: [], today: END }))).not.toContain(
      'weight_plateau',
    );

    const sparse = [-20, -16, -1].map((off, i) => ({
      date: shiftIsoDate(END, off),
      weightKg: 80 + i * 0.05,
    }));
    expect(ids(analyzeNutritionPatterns({ weightSeries: sparse, intakeSeries: [], today: END }))).not.toContain(
      'weight_plateau',
    );
  });

  it('просадка дневника: последние 7 дней < предыдущих 7 при базе ≥3 → adherence_drop (warn)', () => {
    const prev = [13, 12, 11, 10, 9].map((off) => ({
      date: shiftIsoDate(END, -off),
      kcal: 2000,
      weekend: false,
    }));
    const last = [-2, -1].map((off) => ({ date: shiftIsoDate(END, off), kcal: 2000, weekend: false }));
    const r = analyzeNutritionPatterns({ weightSeries: [], intakeSeries: [...prev, ...last], today: END });
    expect(ids(r)).toEqual(['adherence_drop']);
    const a = r[0];
    expect(a.tone).toBe('warn');
    expect(a.text).toContain('2 дн.');
    expect(a.text).toContain('5 дн.');
    expect(a.evidence).toContain('предыдущие 7 дн.: 5 дн.');
  });

  it('предыдущая неделя <3 дней или записей не меньше → просадки нет', () => {
    const prev2 = [13, 12].map((off) => ({ date: shiftIsoDate(END, -off), kcal: 2000, weekend: false }));
    const last1 = [{ date: shiftIsoDate(END, -1), kcal: 2000, weekend: false }];
    expect(
      ids(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: [...prev2, ...last1], today: END })),
    ).not.toContain('adherence_drop');

    const stable = [
      ...[13, 12, 11, 10].map((off) => ({
        date: shiftIsoDate(END, -off),
        kcal: 2000,
        weekend: false,
      })),
      ...[-4, -3, -2, -1].map((off) => ({
        date: shiftIsoDate(END, off),
        kcal: 2000,
        weekend: false,
      })),
    ];
    expect(ids(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: stable, today: END }))).not.toContain(
      'adherence_drop',
    );
  });

  it('топ-день: максимум выше среднего на 40% → high_calorie_day (info)', () => {
    const intakeSeries = Array.from({ length: 10 }, (_, i) => ({
      date: shiftIsoDate(END, -(9 - i)),
      kcal: i === 6 ? 3500 : 2000,
      weekend: false,
    }));
    const r = analyzeNutritionPatterns({ weightSeries: [], intakeSeries, today: END });
    const top = r.find((i) => i.id === 'high_calorie_day');
    expect(top).toBeTruthy();
    expect(top!.tone).toBe('info');
    expect(top!.text).toContain(shiftIsoDate(END, -3));
    expect(top!.text).toContain('3500');
    expect(top!.text).toContain('+63%');
    expect(top!.evidence).toContain('максимум 3500 ккал');
  });

  it('максимум в пределах +40% или <3 дней → high_calorie_day нет', () => {
    const below = Array.from({ length: 10 }, (_, i) => ({
      date: shiftIsoDate(END, -(9 - i)),
      kcal: i === 6 ? 2900 : 2000,
      weekend: false,
    }));
    expect(ids(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: below, today: END }))).not.toContain(
      'high_calorie_day',
    );

    const short = [
      { date: shiftIsoDate(END, -1), kcal: 5000, weekend: false },
      { date: END, kcal: 1000, weekend: false },
    ];
    expect(analyzeNutritionPatterns({ weightSeries: [], intakeSeries: short, today: END })).toEqual([]);
  });
});

describe('analyzeNutritionPatterns — 8-недельная сводка и детерминизм', () => {
  function eightWeekFixture(): PatternInput {
    const intake: PatternInput['intakeSeries'] = [];
    const weights: PatternInput['weightSeries'] = [];
    for (let i = 0; i < 56; i += 1) {
      const date = shiftIsoDate(END, -(55 - i));
      const dow = parseLocalIsoDate(date)!.getDay();
      const isWeekend = dow === 0 || dow === 6;
      intake.push({ date, kcal: isWeekend ? 2600 : 1900, proteinG: 110 });
      weights.push({ date, weightKg: 80 + (i % 2 === 0 ? 0.05 : -0.05) });
    }
    return { weightSeries: weights, intakeSeries: intake, proteinTargetG: 150, today: END };
  }

  it('синтетические 8 недель: выходные, белок, плато и никаких лишних инсайтов', () => {
    const r = analyzeNutritionPatterns(eightWeekFixture());
    const got = ids(r);
    expect(got).toContain('weekend_overshoot');
    expect(got).toContain('protein_low');
    expect(got).toContain('weight_plateau');
    expect(got).not.toContain('adherence_drop');
    expect(got).not.toContain('high_calorie_day');
  });

  it('детерминизм: одинаковый ввод → одинаковый результат', () => {
    const input = eightWeekFixture();
    expect(JSON.stringify(analyzeNutritionPatterns(input))).toBe(JSON.stringify(analyzeNutritionPatterns(input)));
  });

  it('без today якорь — самая свежая дата серии', () => {
    const r = analyzeNutritionPatterns({
      weightSeries: [],
      intakeSeries: [
        { date: shiftIsoDate(END, -20), kcal: 2000, weekend: false },
        { date: shiftIsoDate(END, -19), kcal: 2000, weekend: false },
        { date: shiftIsoDate(END, -18), kcal: 2000, weekend: false },
        { date: shiftIsoDate(END, -16), kcal: 2800, weekend: true },
        { date: shiftIsoDate(END, -15), kcal: 2800, weekend: true },
      ],
    });
    expect(ids(r)).toContain('weekend_overshoot');
  });
});
