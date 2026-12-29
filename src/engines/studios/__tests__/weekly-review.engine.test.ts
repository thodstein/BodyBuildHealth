import { describe, expect, it } from 'vitest';
import { buildWeeklyReview, type WeeklyReviewInput, type WeeklyReviewResult } from '../weekly-review.engine';
import { shiftIsoDate } from '../../../core/local-date';

/** Серия значений с шагом 1 день, заканчивающаяся на endIso (значения — в хронологическом порядке). */
function dailySeries<T extends { date: string }>(
  endIso: string,
  values: number[],
  make: (date: string, value: number) => T,
): T[] {
  const n = values.length;
  return values.map((v, i) => make(shiftIsoDate(endIso, i - (n - 1)), v));
}

function flagIds(r: WeeklyReviewResult): string[] {
  return r.flags.map((f) => f.id);
}

describe('buildWeeklyReview — отсутствие данных', () => {
  it('нет данных: hasData=false, прочерки, честный info-флаг, без предложений', () => {
    const r = buildWeeklyReview({ acwrRatio: null, readiness: null });
    expect(r.hasData).toBe(false);
    expect(r.summary).toEqual({
      acwr: '—',
      readiness: '—',
      weightDeltaKg: null,
      avgKcal: null,
      avgProtein: null,
      strengthTop: [],
    });
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0]).toMatchObject({ id: 'no_data', tone: 'info' });
    expect(r.flags[0].text.length).toBeGreaterThan(0);
    expect(r.suggestions).toEqual([]);
  });

  it('пустые массивы и отрицательные/нечисловые скаляры — тоже нет данных', () => {
    const r = buildWeeklyReview({
      acwrRatio: -0.5,
      readiness: -10,
      weightSeries: [],
      intakeSeries: [],
      proteinSeries: [],
      strengthDeltas: [],
    });
    expect(r.hasData).toBe(false);
    expect(r.summary.acwr).toBe('—');
    expect(r.summary.readiness).toBe('—');
    expect(r.flags.map((f) => f.id)).toEqual(['no_data']);
  });

  it('NaN в скалярах не считается данными', () => {
    const r = buildWeeklyReview({ acwrRatio: Number.NaN, readiness: Number.NaN });
    expect(r.hasData).toBe(false);
    expect(r.summary.acwr).toBe('—');
    expect(r.summary.readiness).toBe('—');
  });
});

describe('buildWeeklyReview — зоны ACWR', () => {
  const cases: [number, string, 'ok' | 'warn' | 'danger' | 'info'][] = [
    [1.6, 'acwr_danger', 'danger'],
    [1.5, 'acwr_danger', 'danger'],
    [1.49, 'acwr_caution', 'warn'],
    [1.35, 'acwr_caution', 'warn'],
    [1.3, 'acwr_ok', 'ok'],
    [1.05, 'acwr_ok', 'ok'],
    [0.8, 'acwr_ok', 'ok'],
    [0.79, 'acwr_undertrained', 'info'],
    [0.4, 'acwr_undertrained', 'info'],
  ];

  for (const [ratio, id, tone] of cases) {
    it(`ACWR ${ratio} → ${id} (${tone})`, () => {
      const r = buildWeeklyReview({ acwrRatio: ratio, readiness: null });
      expect(r.hasData).toBe(true);
      const f = r.flags.find((x) => x.id === id);
      expect(f).toBeTruthy();
      expect(f!.tone).toBe(tone);
      expect(f!.text.length).toBeGreaterThan(5);
      expect(r.summary.acwr).toContain(ratio.toFixed(2));
      expect(flagIds(r)).toHaveLength(1);
    });
  }

  it('опасная зона и осторожная дают предложения; недотрен — только info-флаг', () => {
    const danger = buildWeeklyReview({ acwrRatio: 1.8, readiness: null });
    expect(danger.suggestions.some((s) => s.id === 'acwr_reduce')).toBe(true);

    const caution = buildWeeklyReview({ acwrRatio: 1.4, readiness: null });
    expect(caution.suggestions.some((s) => s.id === 'acwr_hold')).toBe(true);

    const under = buildWeeklyReview({ acwrRatio: 0.5, readiness: null });
    expect(under.flags.find((f) => f.id === 'acwr_undertrained')!.tone).toBe('info');
    expect(under.flags.some((f) => f.tone === 'danger')).toBe(false);
  });

  it('0 — валидное числовое значение (недотрен), не прочерк', () => {
    const r = buildWeeklyReview({ acwrRatio: 0, readiness: null });
    expect(r.hasData).toBe(true);
    expect(r.summary.acwr).toContain('0.00');
    expect(flagIds(r)).toContain('acwr_undertrained');
  });
});

describe('buildWeeklyReview — готовность', () => {
  it('форматирует готовность и выбирает тон флага', () => {
    const ok = buildWeeklyReview({ acwrRatio: null, readiness: 82 });
    expect(ok.summary.readiness).toBe('82/100');
    expect(ok.flags.find((f) => f.id === 'readiness_ok')?.tone).toBe('ok');

    const mid = buildWeeklyReview({ acwrRatio: null, readiness: 55 });
    expect(mid.summary.readiness).toBe('55/100');
    expect(mid.flags.find((f) => f.id === 'readiness_mid')?.tone).toBe('info');

    const low = buildWeeklyReview({ acwrRatio: null, readiness: 35.6 });
    expect(low.summary.readiness).toBe('36/100');
    expect(low.flags.find((f) => f.id === 'readiness_low')?.tone).toBe('warn');
    expect(low.suggestions.some((s) => s.text.includes('Восстановление'))).toBe(true);
  });

  it('готовность >100 клампится к 100', () => {
    const r = buildWeeklyReview({ acwrRatio: null, readiness: 140 });
    expect(r.summary.readiness).toBe('100/100');
  });
});

describe('buildWeeklyReview — 4-недельные фикстуры: нагрузка ↔ вес ↔ сила', () => {
  it('сила падает на дефиците: окно 7 дней, средние ккал/белок, топ-3 по |Δ|, флаг и совет', () => {
    const END = '2026-02-28';
    // 4 недели веса: 21 день ровно 82.0, последние 7 дней снижение 81.8 → 80.8 (Δ = −1.0)
    const oldWeights = dailySeries(
      shiftIsoDate(END, -7),
      Array.from({ length: 21 }, () => 82.0),
      (date, weightKg) => ({ date, weightKg }),
    );
    const lastWeekWeights = dailySeries(END, [81.8, 81.7, 81.5, 81.3, 81.1, 80.9, 80.8], (date, weightKg) => ({
      date,
      weightKg,
    }));
    const weightSeries = [...oldWeights, ...lastWeekWeights];

    // Питание заканчивается на день раньше (своё окно от своей последней даты):
    // 8 точек, самая старая (3000 ккал) вне 7-дневного окна.
    const intakeSeries = dailySeries('2026-02-27', [3000, 2000, 2100, 2200, 2000, 2100, 2200, 2400], (date, kcal) => ({
      date,
      kcal,
    }));
    const proteinSeries = dailySeries(END, [160, 160, 160, 160, 160, 160, 160], (date, proteinG) => ({
      date,
      proteinG,
    }));

    const strengthDeltas = [
      { exercise: 'Присед', deltaPct: -3.4 },
      { exercise: 'Жим лёжа', deltaPct: 1.2 },
      { exercise: 'Становая тяга', deltaPct: 4.5 },
      { exercise: 'Подтягивания', deltaPct: -0.5 },
      { exercise: 'Тяга штанги', deltaPct: 2.0 },
    ];

    const r = buildWeeklyReview({
      acwrRatio: 1.1,
      readiness: 75,
      weightSeries,
      intakeSeries,
      proteinSeries,
      strengthDeltas,
    });

    expect(r.hasData).toBe(true);
    expect(r.summary.weightDeltaKg).toBe(-1.0);
    expect(r.summary.avgKcal).toBe(2143); // 15000 / 7, старая точка 3000 не входит
    expect(r.summary.avgProtein).toBe(160);
    // Топ-3 по модулю изменения: 4.5, 3.4, 2.0
    expect(r.summary.strengthTop).toEqual([
      { exercise: 'Становая тяга', deltaPct: 4.5 },
      { exercise: 'Присед', deltaPct: -3.4 },
      { exercise: 'Тяга штанги', deltaPct: 2.0 },
    ]);

    const deficit = r.flags.find((f) => f.id === 'strength_on_deficit');
    expect(deficit).toBeTruthy();
    expect(deficit!.tone).toBe('warn');
    expect(deficit!.text.toLowerCase()).toContain('сила падает на дефиците');
    expect(deficit!.text).toContain('Присед');
    expect(r.flags.find((f) => f.id === 'weight_down')?.tone).toBe('info');
    expect(r.flags.find((f) => f.id === 'acwr_ok')?.tone).toBe('ok');
    expect(r.flags.find((f) => f.id === 'readiness_ok')?.tone).toBe('ok');

    const slow = r.suggestions.find((s) => s.id === 'slow_deficit');
    expect(slow).toBeTruthy();
    expect(slow!.text).toContain('Восстановление');
    expect(slow!.text.toLowerCase()).toContain('дефицит');
  });

  it('вес стабилен и сила растёт → ok-флаг, без флага дефицита', () => {
    const END = '2026-03-07';
    const weightSeries = dailySeries(END, [80.0, 80.1, 80.0, 80.2, 80.1, 80.0, 80.2], (date, weightKg) => ({
      date,
      weightKg,
    }));
    const strengthDeltas = [
      { exercise: 'Присед', deltaPct: 3.5 },
      { exercise: 'Жим лёжа', deltaPct: 2.5 },
      { exercise: 'Тяга штанги', deltaPct: 1.0 },
    ];
    const r = buildWeeklyReview({ acwrRatio: 1.05, readiness: 80, weightSeries, strengthDeltas });

    expect(r.summary.weightDeltaKg).toBe(0.2);
    const recomp = r.flags.find((f) => f.id === 'recomp_ok');
    expect(recomp).toBeTruthy();
    expect(recomp!.tone).toBe('ok');
    expect(recomp!.text).toContain('Вес стабилен');
    expect(r.flags.some((f) => f.id === 'strength_on_deficit')).toBe(false);
    expect(r.suggestions.some((s) => s.id === 'slow_deficit')).toBe(false);
    expect(r.flags.find((f) => f.id === 'weight_flat')).toBeTruthy();
    expect(r.flags.find((f) => f.id === 'strength_up')).toBeFalsy();
  });

  it('сила проседает без снижения веса → warn-флаг, но не «на дефиците»', () => {
    const END = '2026-03-07';
    const weightSeries = dailySeries(END, [80.0, 80.0, 80.1, 80.0, 80.1, 80.0, 80.1], (date, weightKg) => ({
      date,
      weightKg,
    }));
    const r = buildWeeklyReview({
      acwrRatio: null,
      readiness: null,
      weightSeries,
      strengthDeltas: [{ exercise: 'Присед', deltaPct: -2.2 }],
    });
    const falling = r.flags.find((f) => f.id === 'strength_falling');
    expect(falling).toBeTruthy();
    expect(falling!.tone).toBe('warn');
    expect(r.flags.some((f) => f.id === 'strength_on_deficit')).toBe(false);
    expect(r.suggestions.some((s) => s.id === 'slow_deficit')).toBe(false);
    expect(r.suggestions.some((s) => s.id === 'strength_checkin')).toBe(true);
  });

  it('рост силы при снижении веса (без падения) → strength_up ok, не дефицитный флаг', () => {
    const END = '2026-03-07';
    const weightSeries = dailySeries(END, [81.0, 80.9, 80.8, 80.7, 80.6, 80.5, 80.4], (date, weightKg) => ({
      date,
      weightKg,
    }));
    const r = buildWeeklyReview({
      acwrRatio: null,
      readiness: null,
      weightSeries,
      strengthDeltas: [{ exercise: 'Присед', deltaPct: 3.0 }],
    });
    expect(r.flags.find((f) => f.id === 'strength_up')?.tone).toBe('ok');
    expect(r.flags.some((f) => f.id === 'strength_on_deficit')).toBe(false);
  });

  it('только ACWR: отсутствующие серии честно null, подсказка заполнить питание', () => {
    const r = buildWeeklyReview({ acwrRatio: 1.1, readiness: null });
    expect(r.hasData).toBe(true);
    expect(r.summary.weightDeltaKg).toBeNull();
    expect(r.summary.avgKcal).toBeNull();
    expect(r.summary.avgProtein).toBeNull();
    expect(r.summary.strengthTop).toEqual([]);
    expect(flagIds(r)).toEqual(['acwr_ok']);
    expect(r.suggestions.some((s) => s.id === 'fill_nutrition')).toBe(true);
  });
});

describe('buildWeeklyReview — окна, мусор и детерминизм', () => {
  it('окно 7 дней считается от последней даты серии, а не от текущих часов', () => {
    // Даты в далёком прошлом: результат всё равно считается (нет зависимости от wall-clock).
    const weightSeries = [
      { date: '2020-01-01', weightKg: 70.0 },
      { date: '2020-01-07', weightKg: 69.5 },
      { date: '2019-12-01', weightKg: 90.0 }, // вне окна
    ];
    const r = buildWeeklyReview({ acwrRatio: null, readiness: null, weightSeries });
    expect(r.summary.weightDeltaKg).toBe(-0.5);
    expect(r.flags.find((f) => f.id === 'weight_down')).toBeTruthy();
  });

  it('ровно 7 дней включаются, 8-й день отбрасывается (включая границу latest − 6)', () => {
    const END = '2026-03-10';
    const weightSeries = [
      { date: shiftIsoDate(END, -7), weightKg: 100 }, // 8-й день — вне окна
      { date: shiftIsoDate(END, -6), weightKg: 80.0 }, // первый день окна
      { date: END, weightKg: 79.4 },
    ];
    const r = buildWeeklyReview({ acwrRatio: null, readiness: null, weightSeries });
    expect(r.summary.weightDeltaKg).toBe(-0.6);
  });

  it('отрицательные/нулевые/NaN значения санитизируются', () => {
    const r = buildWeeklyReview({
      acwrRatio: null,
      readiness: null,
      weightSeries: [
        { date: '2026-03-02', weightKg: 0 },
        { date: '2026-03-02', weightKg: -5 },
        { date: '2026-03-02', weightKg: Number.NaN },
        { date: '2026-03-02', weightKg: 80 },
      ],
      intakeSeries: [
        { date: '2026-03-01', kcal: -100 },
        { date: '2026-03-02', kcal: 0 },
        { date: '2026-03-02', kcal: 2000 },
      ],
      proteinSeries: [
        { date: '2026-03-02', proteinG: -10 },
        { date: '2026-03-02', proteinG: 0 },
      ],
      strengthDeltas: [
        { exercise: '', deltaPct: 5 },
        { exercise: 'Жим', deltaPct: Number.NaN },
        { exercise: '  Присед  ', deltaPct: 0 },
      ],
    });
    // Валидный вес только один (80) → дельты нет, но данные есть.
    expect(r.hasData).toBe(true);
    expect(r.summary.weightDeltaKg).toBeNull();
    expect(r.suggestions.some((s) => s.id === 'more_weights')).toBe(true);
    expect(r.summary.avgKcal).toBe(1000); // (0 + 2000) / 2, отрицательная точка отброшена
    expect(r.summary.avgProtein).toBe(0); // ноль — валидное значение, не null
    expect(r.summary.strengthTop).toEqual([{ exercise: 'Присед', deltaPct: 0 }]);
    expect(r.flags.find((f) => f.id === 'strength_flat')?.tone).toBe('info');
  });

  it('невалидные даты и пустые серии игнорируются', () => {
    const r = buildWeeklyReview({
      acwrRatio: null,
      readiness: null,
      weightSeries: [
        { date: '2026-02-31', weightKg: 90 },
        { date: 'garbage', weightKg: 91 },
        { date: '2026-03-01', weightKg: 80 },
      ],
      intakeSeries: [{ date: '', kcal: 2000 }],
      proteinSeries: [{ date: '2026-13-01', proteinG: 150 }],
    });
    expect(r.summary.weightDeltaKg).toBeNull();
    expect(r.summary.avgKcal).toBeNull();
    expect(r.summary.avgProtein).toBeNull();
    expect(r.summary.strengthTop).toEqual([]);
    expect(r.hasData).toBe(true); // одна валидная точка веса
    expect(r.flags.some((f) => f.id === 'weight_flat' || f.id === 'weight_down' || f.id === 'weight_up')).toBe(false);
  });

  it('детерминирован, не мутирует вход и не зависит от порядка серий', () => {
    const input: WeeklyReviewInput = {
      acwrRatio: 1.42,
      readiness: 68,
      weightSeries: dailySeries('2026-03-10', [80.4, 80.2, 80.1, 79.9, 79.8, 79.7, 79.6], (date, weightKg) => ({
        date,
        weightKg,
      })),
      intakeSeries: dailySeries('2026-03-10', [2200, 2300, 2100, 2400, 2000, 2200, 2300], (date, kcal) => ({
        date,
        kcal,
      })),
      proteinSeries: dailySeries('2026-03-10', [150, 155, 160, 150, 155, 160, 150], (date, proteinG) => ({
        date,
        proteinG,
      })),
      strengthDeltas: [
        { exercise: 'Б', deltaPct: 2.0 },
        { exercise: 'А', deltaPct: -2.0 },
        { exercise: 'В', deltaPct: 2.0 },
        { exercise: 'Г', deltaPct: -1.0 },
      ],
    };
    const snapshot = JSON.stringify(input);
    const first = buildWeeklyReview(input);
    const second = buildWeeklyReview(input);
    expect(second).toEqual(first);
    expect(JSON.stringify(input)).toBe(snapshot);

    const reversed: WeeklyReviewInput = {
      ...input,
      weightSeries: [...input.weightSeries!].reverse(),
      intakeSeries: [...input.intakeSeries!].reverse(),
      proteinSeries: [...input.proteinSeries!].reverse(),
      strengthDeltas: [...input.strengthDeltas!].reverse(),
    };
    expect(buildWeeklyReview(reversed)).toEqual(first);

    // Тай-брейк топа: |Δ| равны → сначала большее deltaPct, затем имя по коду.
    expect(first.summary.strengthTop).toEqual([
      { exercise: 'Б', deltaPct: 2.0 },
      { exercise: 'В', deltaPct: 2.0 },
      { exercise: 'А', deltaPct: -2.0 },
    ]);
  });
});
