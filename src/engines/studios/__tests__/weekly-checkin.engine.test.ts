import { describe, expect, it } from 'vitest';
import { buildWeeklyCheckIn, distributeTrainingDayTargets, type WeeklyCheckInInput } from '../weekly-checkin.engine';
import { shiftIsoDate } from '../../../core/local-date';

const END = '2026-12-30';

/**
 * Линейная серия веса: `days` дней подряд, заканчивается на endIso.
 * kgPerWeek — наклон в кг/нед: разница средних двух 7-дневных окон равна kgPerWeek.
 */
function linearWeights(endIso: string, days: number, endKg: number, kgPerWeek: number) {
  const out: { date: string; weightKg: number }[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = shiftIsoDate(endIso, -(days - 1 - i));
    const weightKg = endKg - ((days - 1 - i) * kgPerWeek) / 7;
    out.push({ date, weightKg: Math.round(weightKg * 1000) / 1000 });
  }
  return out;
}

function flatIntake(endIso: string, days: number, kcal: number, proteinG?: number) {
  const out: { date: string; kcal: number; proteinG?: number }[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = shiftIsoDate(endIso, -(days - 1 - i));
    out.push(proteinG === undefined ? { date, kcal } : { date, kcal, proteinG });
  }
  return out;
}

function flagIds(r: ReturnType<typeof buildWeeklyCheckIn>): string[] {
  return r.flags.map((f) => f.id);
}

const LOSE_FIXTURE: WeeklyCheckInInput = {
  weightSeries: linearWeights(END, 28, 82, -0.5),
  intakeSeries: flatIntake(END, 28, 2000, 160),
  goal: 'lose',
  currentTargetKcal: 2000,
  targetWeightKg: 78,
  trainingDaysPerWeek: 4,
  today: END,
};

describe('buildWeeklyCheckIn — отсутствие и нехватка данных', () => {
  it('пустой ввод: hasData=false, честные null, insufficient_data, info-флаг и совет', () => {
    const r = buildWeeklyCheckIn({ weightSeries: [], intakeSeries: [] });
    expect(r.hasData).toBe(false);
    expect(r.windowDays).toBe(7);
    expect(r.weightTrendKgPerWeek).toBeNull();
    expect(r.avgKcal).toBeNull();
    expect(r.avgProteinG).toBeNull();
    expect(r.energyBalanceKcalPerDay).toBeNull();
    expect(r.suggestedTargetKcal).toBeNull();
    expect(r.action).toBe('insufficient_data');
    expect(r.etaWeeks).toBeNull();
    expect(r.confidence).toBe('low');
    expect(r.trainingDayKcal).toBeNull();
    expect(r.restDayKcal).toBeNull();
    expect(r.flags.map((f) => f.id)).toEqual(['no_data']);
    expect(r.flags[0].tone).toBe('info');
    expect(r.flags[0].text.length).toBeGreaterThan(5);
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect(r.reason).toContain('Нет данных');
  });

  it('мало данных: 3 взвешивания за 5 дней и 2 дня питания → тренд/среднее null, info-флаги', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 3, 82, -0.5),
      intakeSeries: flatIntake(END, 2, 2000),
      goal: 'lose',
      today: END,
    });
    expect(r.hasData).toBe(true);
    expect(r.weightTrendKgPerWeek).toBeNull();
    expect(r.avgKcal).toBeNull();
    expect(r.energyBalanceKcalPerDay).toBeNull();
    expect(r.suggestedTargetKcal).toBeNull();
    expect(r.action).toBe('insufficient_data');
    expect(r.etaWeeks).toBeNull();
    expect(r.trainingDayKcal).toBeNull();
    expect(r.restDayKcal).toBeNull();
    expect(r.confidence).toBe('low');
    expect(r.flags.find((f) => f.id === 'insufficient_weight')?.tone).toBe('info');
    expect(r.flags.find((f) => f.id === 'insufficient_intake')?.tone).toBe('info');
    expect(r.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(r.reason).toContain('Недостаточно данных');
  });

  it('тренд есть, но дней питания <3 → avgKcal null, insufficient_data, только флаг питания', () => {
    const weightSeries = [END, shiftIsoDate(END, -3), shiftIsoDate(END, -6), shiftIsoDate(END, -9)].map((date, i) => ({
      date,
      weightKg: 82 - i * 0.2,
    }));
    const r = buildWeeklyCheckIn({
      weightSeries,
      intakeSeries: flatIntake(END, 2, 2000),
      goal: 'lose',
      currentTargetKcal: 2000,
      today: END,
    });
    expect(r.weightTrendKgPerWeek).not.toBeNull();
    expect(r.avgKcal).toBeNull();
    expect(r.action).toBe('insufficient_data');
    expect(r.suggestedTargetKcal).toBeNull();
    expect(r.confidence).toBe('low');
    expect(flagIds(r)).toContain('insufficient_intake');
    expect(flagIds(r)).not.toContain('insufficient_weight');
  });

  it('мусорные значения (NaN/отрицательные/невалидные даты) не дают NaN в результате', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: [
        { date: END, weightKg: Number.NaN },
        { date: '2026-13-99', weightKg: 80 },
        { date: shiftIsoDate(END, -1), weightKg: -5 },
      ],
      intakeSeries: [
        { date: END, kcal: Number.NaN },
        { date: shiftIsoDate(END, -1), kcal: 0 },
      ],
      goal: 'lose',
      currentTargetKcal: Number.NaN,
      targetWeightKg: Number.NaN,
      today: END,
    });
    expect(r.hasData).toBe(false);
    expect(r.action).toBe('insufficient_data');
    const numbers = [
      r.windowDays,
      r.weightTrendKgPerWeek,
      r.avgKcal,
      r.avgProteinG,
      r.energyBalanceKcalPerDay,
      r.suggestedTargetKcal,
      r.etaWeeks,
    ].filter((v): v is number => typeof v === 'number');
    expect(numbers.every((v) => Number.isFinite(v))).toBe(true);
  });
});

describe('buildWeeklyCheckIn — тренд, энергобаланс и адаптивная цель', () => {
  it('4-недельный дефицит −0.5 кг/нед: темп в коридоре → hold, высокая уверенность, ETA и сплит дней', () => {
    const r = buildWeeklyCheckIn(LOSE_FIXTURE);
    expect(r.hasData).toBe(true);
    expect(r.weightTrendKgPerWeek).toBe(-0.5);
    expect(r.avgKcal).toBe(2000);
    expect(r.avgProteinG).toBe(160);
    expect(r.energyBalanceKcalPerDay).toBe(-550);
    expect(r.action).toBe('hold');
    expect(r.suggestedTargetKcal).toBe(2000);
    expect(r.confidence).toBe('high');
    expect(r.etaWeeks).toBe(8);
    expect(r.flags.find((f) => f.id === 'on_track')?.tone).toBe('ok');
    expect(r.trainingDayKcal).toBe(2200);
    expect(r.restDayKcal).toBe(1733);
    expect(r.trainingDayKcal!).toBeGreaterThan(r.restDayKcal!);
    const weekly = r.trainingDayKcal! * 4 + r.restDayKcal! * 3;
    expect(Math.abs(weekly - 2000 * 7)).toBeLessThanOrEqual(3);
    expect(r.reason).toContain('Тренд веса -0.50 кг/нед');
    expect(r.reason).toContain('2000 ккал/сут');
    expect(r.reason).toContain('снижение');
  });

  it('снижение слишком медленное (−0.1 кг/нед) → decrease −10%; без currentTargetKcal база = avgKcal', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 82, -0.1),
      intakeSeries: flatIntake(END, 28, 2000),
      goal: 'lose',
      currentTargetKcal: null,
      today: END,
    });
    expect(r.weightTrendKgPerWeek).toBe(-0.1);
    expect(r.action).toBe('decrease');
    expect(r.suggestedTargetKcal).toBe(1800);
    expect(r.energyBalanceKcalPerDay).toBe(-110);
    expect(r.suggestions.some((s) => s.id === 'reduce_target')).toBe(true);
    expect(r.reason).toContain('медленнее 0,25 кг/нед');
  });

  it('снижение слишком быстрое (−1.2 кг/нед) → increase +10%, warn too_fast_loss, ETA', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 82, -1.2),
      intakeSeries: flatIntake(END, 28, 2000),
      goal: 'lose',
      currentTargetKcal: 2000,
      targetWeightKg: 70,
      today: END,
    });
    expect(r.weightTrendKgPerWeek).toBe(-1.2);
    expect(r.energyBalanceKcalPerDay).toBe(-1320);
    expect(r.action).toBe('increase');
    expect(r.suggestedTargetKcal).toBe(2200);
    expect(r.flags.find((f) => f.id === 'too_fast_loss')?.tone).toBe('warn');
    expect(r.suggestions.some((s) => s.id === 'slow_down_loss')).toBe(true);
    expect(r.etaWeeks).toBe(10); // (82 − 70) / 1.2
  });

  it('набор слишком быстрый (+0.8 кг/нед) → decrease −10% и предупреждение', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 82, 0.8),
      intakeSeries: flatIntake(END, 28, 2800),
      goal: 'gain',
      currentTargetKcal: 2500,
      today: END,
    });
    expect(r.weightTrendKgPerWeek).toBe(0.8);
    expect(r.action).toBe('decrease');
    expect(r.suggestedTargetKcal).toBe(2250);
    expect(r.flags.find((f) => f.id === 'too_fast_gain')?.tone).toBe('warn');
    expect(r.suggestions.some((s) => s.id === 'slow_gain')).toBe(true);
    expect(r.reason).toContain('набор');
  });

  it('набор +0.65 кг/нед → decrease −5% (диапазон 5–10%)', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 82, 0.65),
      intakeSeries: flatIntake(END, 28, 2800),
      goal: 'gain',
      currentTargetKcal: 2000,
      today: END,
    });
    expect(r.weightTrendKgPerWeek).toBe(0.65);
    expect(r.action).toBe('decrease');
    expect(r.suggestedTargetKcal).toBe(1900);
  });

  it('набор слишком медленный (0 кг/нед) → increase +10%', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 82, 0),
      intakeSeries: flatIntake(END, 28, 2800),
      goal: 'gain',
      currentTargetKcal: 2500,
      today: END,
    });
    expect(r.weightTrendKgPerWeek).toBe(0);
    expect(r.action).toBe('increase');
    expect(r.suggestedTargetKcal).toBe(2750);
  });

  it('поддержание: стабильный вес → hold; +0.5 → decrease −5%; −0.5 → increase +5%', () => {
    const base = {
      intakeSeries: flatIntake(END, 28, 2400),
      goal: 'maintain' as const,
      currentTargetKcal: 2500,
      today: END,
    };
    const stable = buildWeeklyCheckIn({ ...base, weightSeries: linearWeights(END, 28, 80, 0) });
    expect(stable.weightTrendKgPerWeek).toBe(0);
    expect(stable.action).toBe('hold');
    expect(stable.suggestedTargetKcal).toBe(2500);
    expect(stable.flags.find((f) => f.id === 'on_track')?.tone).toBe('ok');

    const up = buildWeeklyCheckIn({ ...base, weightSeries: linearWeights(END, 28, 80, 0.5) });
    expect(up.weightTrendKgPerWeek).toBe(0.5);
    expect(up.action).toBe('decrease');
    expect(up.suggestedTargetKcal).toBe(2375);

    const down = buildWeeklyCheckIn({ ...base, weightSeries: linearWeights(END, 28, 80, -0.5) });
    expect(down.weightTrendKgPerWeek).toBe(-0.5);
    expect(down.action).toBe('increase');
    expect(down.suggestedTargetKcal).toBe(2625);
  });

  it('цель не задана → ведём как поддержание', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 80, 0),
      intakeSeries: flatIntake(END, 28, 2300),
      currentTargetKcal: 2300,
      today: END,
    });
    expect(r.action).toBe('hold');
    expect(r.suggestedTargetKcal).toBe(2300);
    expect(r.reason).toContain('цель не задана');
  });

  it('уверенность: low при 4 точках за 9 дней; medium при 10 точках и 3 днях питания', () => {
    const sparseWeights = [-9, -6, -3, 0].map((off, i) => ({
      date: shiftIsoDate(END, off),
      weightKg: 82 - i * 0.2,
    }));
    const low = buildWeeklyCheckIn({
      weightSeries: sparseWeights,
      intakeSeries: flatIntake(END, 3, 2000),
      today: END,
    });
    expect(low.weightTrendKgPerWeek).not.toBeNull();
    expect(low.confidence).toBe('low');

    const medium = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 10, 82, -0.5),
      intakeSeries: flatIntake(END, 3, 2000),
      today: END,
    });
    expect(medium.weightTrendKgPerWeek).not.toBeNull();
    expect(medium.confidence).toBe('medium');
  });

  it('ETA: без цели/целевого веса или при движении от цели → null', () => {
    const noTarget = buildWeeklyCheckIn({ ...LOSE_FIXTURE, targetWeightKg: null });
    expect(noTarget.etaWeeks).toBeNull();

    const noGoal = buildWeeklyCheckIn({ ...LOSE_FIXTURE, goal: undefined });
    expect(noGoal.etaWeeks).toBeNull();

    const movingAway = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 80, 0.5),
      intakeSeries: flatIntake(END, 28, 2400),
      goal: 'lose',
      currentTargetKcal: 2400,
      targetWeightKg: 70,
      today: END,
    });
    expect(movingAway.etaWeeks).toBeNull();
  });

  it('детерминизм: одинаковый ввод → одинаковый результат', () => {
    expect(JSON.stringify(buildWeeklyCheckIn(LOSE_FIXTURE))).toBe(JSON.stringify(buildWeeklyCheckIn(LOSE_FIXTURE)));
  });
});

describe('buildWeeklyCheckIn — мягкая посадка у цели', () => {
  it('до цели ≤1.5 кг: soft_landing info, половина дефицита к поддержке → increase', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 81, -0.5),
      intakeSeries: flatIntake(END, 28, 2000),
      goal: 'lose',
      currentTargetKcal: 2000,
      targetWeightKg: 80,
      today: END,
    });
    expect(r.energyBalanceKcalPerDay).toBe(-550);
    expect(r.flags.find((f) => f.id === 'soft_landing')?.tone).toBe('info');
    expect(r.flags.find((f) => f.id === 'soft_landing')?.text).toContain('≤1,5 кг');
    expect(r.suggestions.some((s) => s.id === 'soft_landing_step')).toBe(true);
    expect(r.action).toBe('increase');
    expect(r.suggestedTargetKcal).toBe(2275); // 2000 + 550/2
    expect(r.reason).toContain('до цели');
  });

  it('у цели даже при медленном темпе (−0.1 кг/нед) — не режем, а мягко выходим из дефицита', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 81, -0.1),
      intakeSeries: flatIntake(END, 28, 2000),
      goal: 'lose',
      currentTargetKcal: 2000,
      targetWeightKg: 80,
      today: END,
    });
    expect(flagIds(r)).toContain('soft_landing');
    expect(r.action).toBe('increase');
    expect(r.suggestedTargetKcal).toBe(2050); // 2000 + 110/2 = 2055 → 2050
  });

  it('у цели при нулевом тренде → hold, без флага on_track', () => {
    const r = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 80.2, 0),
      intakeSeries: flatIntake(END, 28, 2200),
      goal: 'lose',
      currentTargetKcal: 2200,
      targetWeightKg: 80,
      today: END,
    });
    expect(r.flags.find((f) => f.id === 'soft_landing')?.tone).toBe('info');
    expect(r.action).toBe('hold');
    expect(r.suggestedTargetKcal).toBe(2200);
    expect(flagIds(r)).not.toContain('on_track');
  });

  it('далеко от цели → soft_landing не появляется', () => {
    const r = buildWeeklyCheckIn({ ...LOSE_FIXTURE, targetWeightKg: 70 });
    expect(flagIds(r)).not.toContain('soft_landing');
    expect(r.action).toBe('hold');
  });
});

describe('buildWeeklyCheckIn — сила и белок', () => {
  it('сила падает на дефиците → warn strength_falling и совет замедлиться (R-09)', () => {
    const r = buildWeeklyCheckIn({
      ...LOSE_FIXTURE,
      strengthDeltas: [
        { exercise: 'Присед', deltaPct: -5 },
        { exercise: 'Жим лёжа', deltaPct: -2 },
        { exercise: 'Тяга', deltaPct: 3 },
      ],
    });
    const flag = r.flags.find((f) => f.id === 'strength_falling');
    expect(flag?.tone).toBe('warn');
    expect(flag?.text).toContain('Сила падает на дефиците');
    expect(flag?.text).toContain('Присед -5.0%');
    expect(flag?.text).not.toContain('Тяга');
    expect(r.suggestions.some((s) => s.id === 'slow_deficit')).toBe(true);
  });

  it('сила не падает или вес не снижается → флага strength_falling нет', () => {
    const noDrop = buildWeeklyCheckIn({
      ...LOSE_FIXTURE,
      strengthDeltas: [{ exercise: 'Присед', deltaPct: 2 }],
    });
    expect(flagIds(noDrop)).not.toContain('strength_falling');

    const noLoss = buildWeeklyCheckIn({
      weightSeries: linearWeights(END, 28, 80, 0),
      intakeSeries: flatIntake(END, 28, 2400),
      goal: 'maintain',
      currentTargetKcal: 2400,
      today: END,
      strengthDeltas: [{ exercise: 'Присед', deltaPct: -5 }],
    });
    expect(flagIds(noLoss)).not.toContain('strength_falling');
  });

  it('белок ниже цели (proteinTargetGPerKg) → info-флаг; без цели или при достатке — нет', () => {
    const base: WeeklyCheckInInput = {
      weightSeries: linearWeights(END, 28, 80, -0.5),
      intakeSeries: flatIntake(END, 28, 2000, 100),
      goal: 'lose',
      currentTargetKcal: 2000,
      today: END,
    };
    const flagged = buildWeeklyCheckIn({ ...base, proteinTargetGPerKg: 1.6 }); // цель 128 г
    expect(flagged.avgProteinG).toBe(100);
    const flag = flagged.flags.find((f) => f.id === 'protein_low');
    expect(flag?.tone).toBe('info');
    expect(flag?.text).toContain('128');
    expect(flagged.suggestions.some((s) => s.id === 'protein_up')).toBe(true);

    const noTarget = buildWeeklyCheckIn(base);
    expect(flagIds(noTarget)).not.toContain('protein_low');

    const enough = buildWeeklyCheckIn({
      ...base,
      intakeSeries: flatIntake(END, 28, 2000, 160),
      proteinTargetGPerKg: 1.6,
    });
    expect(enough.avgProteinG).toBe(160);
    expect(flagIds(enough)).not.toContain('protein_low');
  });
});

describe('distributeTrainingDayTargets', () => {
  it('сдвиг 10%: тренировочные дни дороже, сумма недели сохраняется в пределах округления', () => {
    const r = distributeTrainingDayTargets(14000, 4, 3);
    expect(r.trainingDayKcal).toBe(2200);
    expect(r.restDayKcal).toBe(1733);
    expect(r.trainingDayKcal).toBeGreaterThan(r.restDayKcal);
    expect(r.weeklyTotal).toBe(r.trainingDayKcal * 4 + r.restDayKcal * 3);
    expect(Math.abs(r.weeklyTotal - 14000)).toBeLessThanOrEqual(3);
  });

  it('разные соотношения дней: тренировочный > отдыха, сумма близка к неделе', () => {
    const cases: [number, number][] = [
      [3, 4],
      [5, 2],
      [2, 5],
      [6, 1],
    ];
    for (const [td, rd] of cases) {
      const r = distributeTrainingDayTargets(17500, td, rd, 10);
      expect(r.trainingDayKcal).toBeGreaterThan(r.restDayKcal);
      expect(r.weeklyTotal).toBe(r.trainingDayKcal * td + r.restDayKcal * rd);
      expect(Math.abs(r.weeklyTotal - 17500)).toBeLessThanOrEqual(rd / 2 + 1);
    }
  });

  it('carbShiftPct=0 → равные дни', () => {
    const r = distributeTrainingDayTargets(14000, 4, 3, 0);
    expect(r.trainingDayKcal).toBe(2000);
    expect(r.restDayKcal).toBe(2000);
    expect(r.weeklyTotal).toBe(14000);
  });

  it('trainingDays<=0 или restDays<=0 → равное распределение', () => {
    const noTraining = distributeTrainingDayTargets(14000, 0, 7);
    expect(noTraining.trainingDayKcal).toBe(2000);
    expect(noTraining.restDayKcal).toBe(2000);
    expect(noTraining.weeklyTotal).toBe(14000);

    const noRest = distributeTrainingDayTargets(14000, 7, 0);
    expect(noRest.trainingDayKcal).toBe(2000);
    expect(noRest.restDayKcal).toBe(2000);
    expect(noRest.weeklyTotal).toBe(14000);
  });

  it('пустые/некорректные входы → нули, без NaN; детерминизм', () => {
    expect(distributeTrainingDayTargets(0, 4, 3)).toEqual({ trainingDayKcal: 0, restDayKcal: 0, weeklyTotal: 0 });
    expect(distributeTrainingDayTargets(14000, 0, 0)).toEqual({ trainingDayKcal: 0, restDayKcal: 0, weeklyTotal: 0 });
    expect(distributeTrainingDayTargets(Number.NaN, Number.NaN, Number.NaN)).toEqual({
      trainingDayKcal: 0,
      restDayKcal: 0,
      weeklyTotal: 0,
    });
    expect(distributeTrainingDayTargets(15000, 3, 4, 12)).toEqual(distributeTrainingDayTargets(15000, 3, 4, 12));
  });
});
