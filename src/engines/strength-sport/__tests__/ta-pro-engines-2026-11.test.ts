/**
 * ta-pro-engines-2026-11.test.ts — новые ТА-движки аудита 2026-11:
 * готовность новичка, соотношения лифтов, объём/интенсивность, прогноз,
 * masters, женский скрининг.
 */
import { describe, it, expect } from 'vitest';
import { READINESS_ITEMS, assessBeginnerReadiness } from '../strength-sport-ta-readiness.engine';
import { checkLiftRatios } from '../strength-sport-ta-ratios.engine';
import { auditVolumeAndIntensity } from '../strength-sport-ta-volume-audit.engine';
import { forecastPeak, progressExpectation } from '../strength-sport-ta-forecast.engine';
import { mastersInfo } from '../strength-sport-ta-masters.engine';
import { femaleScreen } from '../strength-sport-ta-female.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportWeek,
  StrengthSportWorkMax,
} from '../strength-sport.types';

function ex(
  id: string,
  sets: number,
  reps: number,
  opts: { pct?: number; weight?: number } = {},
): StrengthSportExercise {
  const workSets = Array.from({ length: sets }, () => ({
    reps,
    rir: 2,
    weight: opts.weight ?? 0,
    ...(opts.pct != null ? { pct: opts.pct } : {}),
  }));
  return {
    id,
    name: id,
    group: 'legs',
    pattern: 'hinge',
    role: 'primary',
    character: 'тяж',
    sets,
    reps: String(reps),
    rir: 2,
    weight: opts.weight ?? 0,
    workSets,
  };
}

function week(
  n: number,
  exercises: StrengthSportExercise[],
  extra: Partial<StrengthSportWeek> = {},
): StrengthSportWeek {
  return {
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [{ day: 1, week: n, sessionTag: 'snatch_day', character: 'тяж', exercises }],
    ...extra,
  };
}

function plan(weeks: StrengthSportWeek[], workMax: StrengthSportWorkMax = {}): StrengthSportPlan {
  return {
    id: 'test',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeks.length,
    patternId: 'test',
    weeksData: weeks,
    workMax,
    rationale: [],
  };
}

describe('готовность новичка (IWF L1)', () => {
  it('без оценки не блокирует классику', () => {
    const r = assessBeginnerReadiness(null);
    expect(r).toMatchObject({ assessed: false, unlocked: true, stage: 'full', missing: [] });
    expect(r.note).toContain('не оценена');
    expect(READINESS_ITEMS).toHaveLength(5);
  });

  it('частичная готовность → power_only, missing перечислен', () => {
    const r = assessBeginnerReadiness({ powerClean: true, powerSnatch: true });
    expect(r.assessed).toBe(true);
    expect(r.unlocked).toBe(false);
    expect(r.stage).toBe('power_only');
    expect(r.missing.join(' ')).toContain('Силовой толчок');
    expect(r.missing.join(' ')).toContain('Рывковый баланс');
    expect(r.note).toContain('не допуск к соревнованиям');
  });

  it('полная готовность → full, OHS рекомендателен', () => {
    const r = assessBeginnerReadiness({
      powerClean: true,
      powerSnatch: true,
      powerJerk: true,
      snatchBalance: true,
      overheadSquat: false,
    });
    expect(r.unlocked).toBe(true);
    expect(r.stage).toBe('full');
    expect(r.missing).toEqual([]);
    expect(r.note).toContain('рекомендательно');
    expect(r.note).toContain('не допуск к соревнованиям');
  });
});

describe('соотношения лифтов (мягкий чекер)', () => {
  it('в коридоре — тишина', () => {
    const w = checkLiftRatios({ snatch: 80, cleanJerk: 100, backSquat: 125, frontSquat: 105, deadlift: 140 });
    expect(w).toEqual([]);
  });

  it('вне коридора — предупреждения, ПМ не меняются', () => {
    const w = checkLiftRatios({ snatch: 70, cleanJerk: 100, backSquat: 160, frontSquat: 110, deadlift: 200 });
    expect(w).toHaveLength(4);
    for (const item of w) {
      expect(item.text).toContain('%');
      expect(item.text).toContain('не автокорректируется');
      expect(item.band[0]).toBeLessThan(item.band[1]);
    }
    const snatchCj = w.find((x) => x.id === 'snatch_cj')!;
    expect(snatchCj.value).toBe(0.7);
  });

  it('меньше двух ПМ — проверять нечего; значение округлено до 3 знаков', () => {
    expect(checkLiftRatios({})).toEqual([]);
    expect(checkLiftRatios({ snatch: 100 })).toEqual([]);
    const one = checkLiftRatios({ snatch: 100, cleanJerk: 140 });
    expect(one).toHaveLength(1);
    expect(one[0].value).toBe(0.714);
  });
});

describe('объём и интенсивность по неделям', () => {
  it('считает повторы классики, сеты, %-зоны и high/low', () => {
    const w1 = week(1, [
      ex('snatch', 3, 3, { pct: 75 }),
      ex('clean_and_jerk', 2, 2, { pct: 85 }),
      ex('back_squat', 3, 5, { weight: 120 }),
      ex('snatch_pull', 3, 3, { pct: 0.9 }),
      ex('pullup', 2, 8),
    ]);
    const w2 = week(2, [
      ex('snatch', 6, 3, { pct: 85 }),
      ex('clean_and_jerk', 4, 2, { pct: 90 }),
      ex('back_squat', 4, 5, { weight: 135 }),
      ex('snatch_pull', 4, 3, { weight: 90 }),
      ex('pullup', 2, 8),
    ]);
    const w3 = week(3, [ex('snatch', 2, 2, { pct: 60 })], { deload: true, phase: 'deload' });
    const audit = auditVolumeAndIntensity(plan([w1, w2, w3], { snatch: 100, backSquat: 150 }));

    expect(audit.weeks).toHaveLength(3);
    const a1 = audit.weeks[0];
    expect(a1.snatchReps).toBe(9);
    expect(a1.cleanReps).toBe(4);
    expect(a1.jerkReps).toBe(4);
    expect(a1.squatSets).toBe(3);
    expect(a1.pullSets).toBe(3);
    expect(a1.totalSets).toBe(13);
    // 0.9 → 90%: дробный pct нормализован; вес 120/150 → 80%.
    expect(a1.pct70_80).toBe(9);
    expect(a1.pct80_90).toBe(19);
    expect(a1.pct90plus).toBe(9);
    expect(a1.exposures90).toBe(3);
    expect(a1.avgPct).toBeCloseTo(81.8, 1);

    expect(audit.highWeeks).toEqual([2]);
    expect(audit.lowWeeks).toEqual([1]);
    expect(audit.note).toContain('Haff 2011');
  });

  it('нет данных — avgPct null; пустой план — пустые недели', () => {
    const noPct = auditVolumeAndIntensity(plan([week(1, [ex('snatch', 3, 3)])]));
    expect(noPct.weeks[0].avgPct).toBeNull();
    expect(noPct.weeks[0].pct90plus).toBe(0);
    const empty = auditVolumeAndIntensity(plan([]));
    expect(empty.weeks).toEqual([]);
    expect(empty.highWeeks).toEqual([]);
    expect(empty.lowWeeks).toEqual([]);
  });
});

describe('прогноз пика и шумовая полоса', () => {
  it('ожидания прогресса: шум 2.5/3.5%, диапазоны по уровню', () => {
    const beg = progressExpectation('beginner', 'male');
    expect(beg.noisePct).toBe(2.5);
    expect(beg.blockRangePct).toEqual([3, 10]);
    expect(progressExpectation('advanced', 'female').noisePct).toBe(3.5);
    // enhanced = advanced (ПЭД без бонуса, W1A)
    expect(progressExpectation('enhanced').blockRangePct).toEqual([0.5, 2.5]);
    expect(progressExpectation('unknown').blockRangePct).toEqual([2, 5]);
    expect(beg.source).toContain('15320651');
    expect(beg.source).toContain('31801283');
  });

  it('forecastPeak: проекция выше старта, тотал в шумовой полосе', () => {
    const f = forecastPeak(
      { snatch: 100, cleanJerk: 125, backSquat: 180, frontSquat: 150, deadlift: 210 },
      { weeks: 8, level: 'intermediate' },
    );
    expect(f).not.toBeNull();
    expect(f!.projectedMax.snatch!).toBeGreaterThan(100);
    expect(f!.projectedMax.cleanJerk!).toBeGreaterThan(125);
    expect(f!.projectedMax.backSquat!).toBeGreaterThan(180);
    const total = f!.projectedMax.snatch! + f!.projectedMax.cleanJerk!;
    expect(f!.totalRange[0]).toBeLessThanOrEqual(total);
    expect(f!.totalRange[1]).toBeGreaterThanOrEqual(total);
    expect(f!.noisePct).toBe(2.5);
    expect(f!.note).toContain('не гарантия');
    for (const v of Object.values(f!.projectedMax)) {
      expect(Math.abs(Number(v) * 2 - Math.round(Number(v) * 2))).toBeLessThan(1e-9);
    }
  });

  it('forecastPeak: без рывка/толчка — null; женщинам шире полоса', () => {
    expect(forecastPeak({ snatch: 100 }, { weeks: 8, level: 'intermediate' })).toBeNull();
    expect(forecastPeak({}, { weeks: 8, level: 'intermediate' })).toBeNull();
    const f = forecastPeak({ snatch: 60, cleanJerk: 75 }, { weeks: 8, level: 'beginner', sex: 'female' });
    expect(f!.noisePct).toBe(3.5);
  });
});

describe('masters', () => {
  it('до 35 — null; группы 5 лет; частота 3-4', () => {
    expect(mastersInfo(34)).toBeNull();
    expect(mastersInfo(null)).toBeNull();
    expect(mastersInfo(undefined)).toBeNull();
    expect(mastersInfo(40)).toMatchObject({ ageGroup: '40-44', frequencyCap: 4 });
    expect(mastersInfo(55, 'male')).toMatchObject({ ageGroup: '55-59', frequencyCap: 3 });
    expect(mastersInfo(55, 'female')).toMatchObject({ ageGroup: '55-59', frequencyCap: 4 });
    expect(mastersInfo(90)).toMatchObject({ ageGroup: '90+', frequencyCap: 3 });
    expect(mastersInfo(80)!.note).toContain('IMWA');
    expect(mastersInfo(80)!.source).toContain('33275639');
    expect(mastersInfo(80)!.source).toContain('35270401');
  });
});

describe('женский скрининг', () => {
  it('null → null; пустой ввод — только общие подсказки', () => {
    expect(femaleScreen(null)).toBeNull();
    expect(femaleScreen(undefined)).toBeNull();
    const empty = femaleScreen({})!;
    expect(empty.flags).toEqual([]);
    expect(empty.prompts.length).toBeGreaterThanOrEqual(2);
    expect(empty.note).toContain('не диагноз');
    // Политика фаз: обязательных фазовых коррекций нет (мета-анализ + RCT).
    expect(empty.phasePolicy).toContain('Фазовых коррекций объёма по умолчанию нет');
    expect(empty.ironPrompt).toContain('ферритин <40');
  });

  it('флаги тазового дна/менопаузы дают свои подсказки', () => {
    const r = femaleScreen({ pelvicFloor: true, menopause: true })!;
    expect(r.flags).toEqual(['pelvic_floor', 'menopause']);
    const text = r.prompts.join(' ');
    // Новая опора: распространённость у тяжелоатлеток (Alves 2025), не старые 50%/9.3%.
    expect(text).toContain('36.6-54.1%');
    expect(text).toContain('становой');
    expect(text).toContain('Менопауза');
    expect(r.source).toContain('39918585');
  });

  it('боль в колене включает суставную подсказку', () => {
    const r = femaleScreen({ kneePain: true })!;
    expect(r.flags).toEqual(['knee_pain']);
    expect(r.prompts.join(' ')).toContain('Колено/плечо/кисть');
  });
});
