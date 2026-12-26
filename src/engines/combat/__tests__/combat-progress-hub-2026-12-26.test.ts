/**
 * combat-progress-hub-2026-12-26.test.ts — P1-3: агрегатор «Прогресс»
 * планировщика единоборств (adherence, e1RM, вес/весогонка, готовность, HRV, ACWR).
 *
 * Проверяем: пустые данные → null/[] без выдуманных чисел; один замер ≠ тренд;
 * граничные даты и битые записи; детерминизм без системных часов/RNG.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCombatProgressHub, aggregateCombatDailyLoads } from '../combat-progress-hub';
import { getCombatExerciseInfo } from '../combat-exercise-library';
import { epley1RM } from '../../e1rm';
import type { CombatPlan } from '../combat.types';
import type { Combat1RmEntry } from '../combat-1rm-journal';
import type { WeighIn } from '../combat-measurements.engine';
import type { CombatReadinessCheckin } from '../combat-readiness.engine';
import type { WorkoutSession } from '../../workout-logger.engine';

const TODAY = '2026-01-14';

function makePlan(
  opts: {
    startDate?: string | null;
    bodyweight?: number;
    weightClassLimitKg?: number;
    weeks?: number;
  } = {},
): CombatPlan {
  const weeks = opts.weeks ?? 4;
  return {
    id: 'cb-progress-hub-fixture',
    discipline: 'mma',
    goal: 'camp',
    level: 'intermediate',
    weeks,
    patternId: 'cb_3',
    rationale: [],
    weeksData: Array.from({ length: weeks }, (_, i) => ({
      week: i + 1,
      phase: 'accumulation' as const,
      sessions: [1, 3, 5].map((day) => ({
        day,
        week: i + 1,
        sessionTag: day === 1 ? 'upper_power' : day === 3 ? 'lower_power' : 'full_conditioning',
        character: 'тяж' as const,
        exercises: [],
      })),
    })),
    inputSnapshot: {
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks,
      daysPerWeek: 3,
      startDate: opts.startDate === undefined ? '2026-01-05' : opts.startDate,
      ...(opts.bodyweight != null ? { bodyweight: opts.bodyweight } : {}),
      ...(opts.weightClassLimitKg != null ? { weightClassLimitKg: opts.weightClassLimitKg } : {}),
    },
  };
}

let seq = 0;
function session(date: string, sets = 1): WorkoutSession {
  seq += 1;
  return {
    sessionId: `progress-hub-sess-${seq}`,
    date,
    startTime: '18:00',
    endTime: '19:00',
    durationMin: 60,
    focus: 'Зал',
    exercises:
      sets > 0
        ? [
            {
              exerciseId: 'bench_press',
              exerciseName: 'Жим штанги лёжа',
              pattern: 'horizontal_push',
              muscleGroup: 'chest',
              order: 1,
              totalVolume: 500,
              best1RM: 0,
              avgRPE: 8,
              sets: [{ setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, isPR: false, notes: '' }],
            },
          ]
        : [],
    totalVolume: sets > 0 ? 500 : 0,
    totalSets: sets,
    totalReps: sets > 0 ? 5 : 0,
    avgIntensity: 8,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
  } as WorkoutSession;
}

const rm = (
  date: string,
  exerciseId: string,
  weightKg: number,
  reps = 1,
  source: 'test_week' | 'manual' = 'test_week',
): Combat1RmEntry => ({ date, exerciseId, weightKg, reps, e1rm: epley1RM(weightKg, reps), source });

const w = (date: string, weightKg: number): WeighIn => ({ date, weightKg });

const checkin = (date: string, over: Partial<CombatReadinessCheckin> = {}): CombatReadinessCheckin => ({
  date,
  sleepHours: 8,
  soreness010: 0,
  energy010: 8,
  stress010: 0,
  ...over,
});

/** Ни одного NaN/Infinity/undefined и «NaN»/«undefined»/«null» в строках. */
function walkClean(value: unknown, path = 'hub'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} = ${value}`).toBe(true);
    return;
  }
  if (typeof value === 'string') {
    expect(value, `${path}: строка с мусором`).not.toMatch(/\bNaN\b|\bundefined\b|\bnull\b/);
    return;
  }
  if (value === undefined) {
    expect(value, `${path} === undefined`).toBeDefined();
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((x, i) => walkClean(x, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, x] of Object.entries(value as Record<string, unknown>)) walkClean(x, `${path}.${k}`);
  }
}

describe('P1-3 · combat-progress-hub: пустые данные', () => {
  it('пустой вход → null/[] без фиктивных чисел и без NaN/undefined', () => {
    const hub = buildCombatProgressHub({ today: TODAY });
    expect(hub.today).toBe(TODAY);
    expect(hub.hasAnyData).toBe(false);
    expect(hub.planFact).toBeNull();
    expect(hub.planProgress).toBeNull();
    expect(hub.e1rm.exercises).toEqual([]);
    expect(hub.e1rm.totalEntries).toBe(0);
    expect(hub.e1rm.note).toContain('Пока нет');
    expect(hub.weight.count).toBe(0);
    expect(hub.weight.points).toEqual([]);
    expect(hub.weight.latestKg).toBeNull();
    expect(hub.weight.latestDate).toBeNull();
    expect(hub.weight.firstKg).toBeNull();
    expect(hub.weight.targetKg).toBeNull();
    expect(hub.weight.trendKgPerWeek).toBeNull();
    expect(hub.weight.etaToTargetDays).toBeNull();
    expect(hub.weight.cutRateKgPerWeek).toBeNull();
    expect(hub.weight.cutLevel).toBeNull();
    expect(hub.weight.advice).toBeNull();
    expect(hub.weight.deviation).toBeNull();
    expect(hub.readiness.active).toBe(false);
    expect(hub.readiness.checkin).toBeNull();
    expect(hub.readiness.verdict).toBeNull();
    expect(hub.readiness.stale).toBe(false);
    expect(hub.hrv.readings).toBe(0);
    expect(hub.hrv.last).toBeNull();
    expect(hub.hrv.mean).toBeNull();
    expect(hub.hrv.grade).toBeNull();
    expect(hub.hrv.hasTrend).toBe(false);
    expect(hub.hrv.lnRmssd).toBeNull();
    expect(hub.acwr.points).toEqual([]);
    expect(hub.acwr.count).toBe(0);
    expect(hub.acwr.latest).toBeNull();
    expect(hub.acwr.loadDays).toBe(0);
    walkClean(hub);
  });

  it('битые записи отбрасываются, а не превращаются в числа', () => {
    const hub = buildCombatProgressHub({
      today: '2026-02-31', // несуществующая дата
      oneRm: [
        rm('2026-02-31', 'bench_bar', 100, 1),
        rm('2026-01-05', '', 100, 1),
        rm('2026-01-05', 'bench_bar', 0, 1),
        rm('2026-01-05', 'bench_bar', 100, 31),
        rm('2026-01-05', 'bench_bar', Number.NaN, 1),
      ],
      weighIns: [
        w('2026-02-31', 80),
        w('2026-01-05', 5),
        w('2026-01-06', 500),
        { date: '2026-01-07', weightKg: Number.NaN },
      ],
      hrvHistory: [0, 5, 300, Number.NaN, 10, 250],
      dailyLoads: [
        { date: '2026-02-31', load: 300 },
        { date: '2026-01-05', load: 0 },
        { date: '2026-01-06', load: -50 },
        { date: '2026-01-07', load: Number.NaN },
      ],
      readiness: checkin('2026-01-14', { sleepHours: Number.NaN }),
    });
    expect(hub.today).toBeNull();
    expect(hub.e1rm.exercises).toEqual([]);
    expect(hub.e1rm.totalEntries).toBe(0);
    expect(hub.weight.count).toBe(0);
    expect(hub.hrv.readings).toBe(0);
    expect(hub.acwr.points).toEqual([]);
    expect(hub.acwr.loadDays).toBe(0);
    expect(hub.readiness.active).toBe(false);
    expect(hub.weight.advice).toBeNull();
    expect(hub.weight.deviation).toBeNull();
    walkClean(hub);
  });

  it('без валидного today датозависимые сводки null, но остальные ряды считаются', () => {
    const plan = makePlan({ bodyweight: 82, weightClassLimitKg: 77 });
    const hub = buildCombatProgressHub({
      plan,
      sessions: [session('2026-01-05')],
      oneRm: [rm('2026-01-05', 'bench_bar', 100, 1)],
      weighIns: [w('2026-01-05', 82), w('2026-01-08', 81.6), w('2026-01-12', 81.2), w('2026-01-15', 80.8)],
      readiness: checkin(TODAY),
      today: null,
    });
    expect(hub.today).toBeNull();
    expect(hub.planFact).toBeNull();
    expect(hub.planProgress).not.toBeNull();
    expect(hub.planProgress!.status).toBe('unscheduled');
    expect(hub.readiness.active).toBe(false);
    expect(hub.readiness.verdict).toBeNull();
    expect(hub.weight.advice).toBeNull();
    expect(hub.weight.deviation).toBeNull();
    expect(hub.weight.count).toBe(4);
    expect(hub.weight.trendKgPerWeek).not.toBeNull();
    expect(hub.e1rm.exercises).toHaveLength(1);
    expect(hub.hasAnyData).toBe(true);
    walkClean(hub);
  });
});

describe('P1-3 · e1RM по журналу 1ПМ', () => {
  it('лучший/последний e1RM, тренд и сортировка по упражнениям', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      oneRm: [
        rm('2026-01-19', 'bench_bar', 105, 1), // 109
        rm('2026-01-05', 'bench_bar', 100, 1), // 103
        rm('2026-01-12', 'bench_bar', 100, 3), // 110 — лучший
        rm('2026-01-19', 'deadlift', 130, 1), // 134
        rm('2026-01-05', 'deadlift', 140, 1), // 145 — лучший, тренд вниз
      ],
    });
    expect(hub.e1rm.totalEntries).toBe(5);
    const [dl, bench] = hub.e1rm.exercises;
    expect(hub.e1rm.exercises).toHaveLength(2);
    expect(dl.exerciseId).toBe('deadlift');
    expect(bench.exerciseId).toBe('bench_bar');
    expect(dl.name).toBe(getCombatExerciseInfo('deadlift').name);
    expect(bench.name).toBe(getCombatExerciseInfo('bench_bar').name);
    expect(bench.bestE1rm).toBe(110);
    expect(bench.bestDate).toBe('2026-01-12');
    expect(bench.latestE1rm).toBe(109);
    expect(bench.latestDate).toBe('2026-01-19');
    expect(bench.pointsCount).toBe(3);
    expect(bench.series.map((p) => p.date)).toEqual(['2026-01-05', '2026-01-12', '2026-01-19']);
    expect(bench.series.map((p) => p.e1rm)).toEqual([103, 110, 109]);
    expect(bench.trend).toBe('up'); // последний 109 против первого 103
    expect(bench.changeKg).toBe(6);
    expect(bench.changePct).toBe(5.8);
    expect(dl.bestE1rm).toBe(145);
    expect(dl.latestE1rm).toBe(134);
    expect(dl.trend).toBe('down');
    expect(dl.changeKg).toBe(-11);
    walkClean(hub);
  });

  it('один замер — ещё не тренд (trend/change = null)', () => {
    const hub = buildCombatProgressHub({ today: TODAY, oneRm: [rm('2026-01-05', 'pullup', 20, 5)] });
    const ex = hub.e1rm.exercises[0];
    expect(ex.pointsCount).toBe(1);
    expect(ex.series).toHaveLength(1);
    expect(ex.trend).toBeNull();
    expect(ex.changeKg).toBeNull();
    expect(ex.changePct).toBeNull();
    expect(ex.bestE1rm).toBe(ex.latestE1rm);
    walkClean(hub);
  });

  it('дубли одной даты схлопываются в лучший e1RM дня; плоский ряд → flat', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      oneRm: [
        rm('2026-01-05', 'row_bar', 60, 5), // 70
        rm('2026-01-05', 'row_bar', 65, 3), // 72
        rm('2026-01-12', 'row_bar', 65, 3), // 72 → flat
      ],
    });
    const ex = hub.e1rm.exercises[0];
    expect(ex.exerciseId).toBe('row_bar');
    expect(ex.pointsCount).toBe(2);
    expect(ex.series.map((p) => p.e1rm)).toEqual([72, 72]);
    expect(ex.trend).toBe('flat');
    expect(ex.changeKg).toBe(0);
    expect(ex.changePct).toBe(0);
    walkClean(hub);
  });
});

describe('P1-3 · вес и весогонка', () => {
  it('один замер веса — не тренд и не темп сгонки', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      weighIns: [w('2026-01-05', 82)],
      plan: makePlan({ bodyweight: 82, weightClassLimitKg: 77 }),
    });
    expect(hub.weight.count).toBe(1);
    expect(hub.weight.latestKg).toBe(82);
    expect(hub.weight.latestDate).toBe('2026-01-05');
    expect(hub.weight.trendKgPerWeek).toBeNull();
    expect(hub.weight.etaToTargetDays).toBeNull();
    expect(hub.weight.cutRateKgPerWeek).toBeNull();
    expect(hub.weight.cutLevel).toBeNull();
    expect(hub.weight.note).toContain('Мало данных для тренда');
    // Совет по темпу требует ≥4 записей; отклонение от линии «старт → цель»
    // считается уже по одному факту веса — это не тренд, а точка против плана.
    expect(hub.weight.advice?.status).toBe('no_data');
    expect(hub.weight.deviation?.level).toBe('behind');
    expect(hub.weight.deviation?.plannedKg).not.toBeNull();
    walkClean(hub);
  });

  it('ряд веса: тренд, темп сгонки, совет, отклонение от плана и цель', () => {
    const hub = buildCombatProgressHub({
      today: '2026-01-16',
      plan: makePlan({ bodyweight: 82, weightClassLimitKg: 77, weeks: 4 }),
      weighIns: [
        w('2026-01-05', 82.0),
        w('2026-01-08', 81.6),
        w('2026-01-12', 81.2),
        w('2026-01-15', 80.8),
        w('2026-01-15', 80.6), // дубль даты — побеждает последняя запись
      ],
    });
    expect(hub.weight.count).toBe(4);
    expect(hub.weight.firstKg).toBe(82);
    expect(hub.weight.latestKg).toBe(80.6);
    expect(hub.weight.targetKg).toBe(77);
    expect(hub.weight.trendKgPerWeek).not.toBeNull();
    expect(hub.weight.trendKgPerWeek!).toBeLessThan(0);
    expect(hub.weight.etaToTargetDays).not.toBeNull();
    expect(hub.weight.etaToTargetDays!).toBeGreaterThan(0);
    expect(hub.weight.cutRateKgPerWeek).not.toBeNull();
    expect(hub.weight.cutRateKgPerWeek!).toBeGreaterThan(0);
    expect(hub.weight.cutLevel).toBe('cutting');
    expect(hub.weight.advice).not.toBeNull();
    expect(['too_fast', 'on_track', 'too_slow']).toContain(hub.weight.advice!.status);
    expect(hub.weight.advice!.weeklyChangePct).not.toBeNull();
    expect(hub.weight.deviation).not.toBeNull();
    expect(hub.weight.deviation!.level).not.toBe('unknown');
    expect(hub.weight.deviation!.plannedKg).not.toBeNull();
    expect(hub.weight.deviation!.deltaKg).not.toBeNull();
    walkClean(hub);
  });

  it('план без веса старта/категории — отклонение честно unknown, без выдуманных кг', () => {
    const hub = buildCombatProgressHub({
      today: '2026-01-16',
      plan: makePlan(),
      weighIns: [w('2026-01-05', 82), w('2026-01-12', 81.5)],
    });
    expect(hub.weight.targetKg).toBeNull();
    expect(hub.weight.deviation!.level).toBe('unknown');
    expect(hub.weight.deviation!.plannedKg).toBeNull();
    expect(hub.weight.deviation!.deltaKg).toBeNull();
    walkClean(hub);
  });
});

describe('P1-3 · готовность и HRV', () => {
  it('чек-ин строго на сегодня: активен, вчерашний — stale', () => {
    const active = buildCombatProgressHub({ today: TODAY, readiness: checkin(TODAY) });
    expect(active.readiness.active).toBe(true);
    expect(active.readiness.stale).toBe(false);
    expect(active.readiness.verdict).not.toBeNull();
    expect(active.readiness.verdict!.level).toBe('green');
    expect(active.readiness.note).toBe(active.readiness.verdict!.summary);
    walkClean(active);

    const stale = buildCombatProgressHub({ today: '2026-01-15', readiness: checkin(TODAY) });
    expect(stale.readiness.active).toBe(false);
    expect(stale.readiness.stale).toBe(true);
    expect(stale.readiness.verdict).toBeNull();
    expect(stale.readiness.note).toContain('не на сегодня');
    walkClean(stale);
  });

  it('низкая энергия эскалирует готовность в красную зону (правило движка)', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      readiness: checkin(TODAY, { energy010: 1 }),
    });
    expect(hub.readiness.active).toBe(true);
    expect(hub.readiness.verdict!.level).toBe('red');
    expect(hub.readiness.verdict!.score).toBeLessThanOrEqual(54);
    expect(hub.readiness.verdict!.volumeMultiplier).toBeLessThan(1);
    walkClean(hub);
  });

  it('HRV: 1 замер ≠ тренд; ≥7 — оценка; ≥21 — lnRMSSD/SWC', () => {
    const one = buildCombatProgressHub({ today: TODAY, hrvHistory: [60] });
    expect(one.hrv.readings).toBe(1);
    expect(one.hrv.last).toBe(60);
    expect(one.hrv.hasTrend).toBe(false);
    expect(one.hrv.mean).toBeNull();
    expect(one.hrv.grade).toBeNull();
    expect(one.hrv.ewma).toBe(60);
    expect(one.hrv.note).toContain('из 7 замеров');
    expect(one.hrv.lnRmssd).toBeNull();
    walkClean(one);

    const six = buildCombatProgressHub({ today: TODAY, hrvHistory: [60, 61, 62, 63, 64, 65] });
    expect(six.hrv.hasTrend).toBe(false);
    expect(six.hrv.grade).toBeNull();

    const seven = buildCombatProgressHub({
      today: TODAY,
      hrvHistory: [60, 62, 61, 63, 62, 64, 63],
    });
    expect(seven.hrv.readings).toBe(7);
    expect(seven.hrv.hasTrend).toBe(true);
    expect(seven.hrv.mean).not.toBeNull();
    expect(seven.hrv.sd).not.toBeNull();
    expect(['optimal', 'caution', 'dangerous']).toContain(seven.hrv.grade);
    expect(seven.hrv.note).toContain('не медицинский прогноз');
    expect(seven.hrv.lnRmssd).toBeNull(); // <21 — SWC не выдумываем
    walkClean(seven);

    const many = buildCombatProgressHub({
      today: TODAY,
      hrvHistory: Array.from({ length: 21 }, (_, i) => 58 + (i % 6)),
    });
    expect(many.hrv.lnRmssd).not.toBeNull();
    expect(many.hrv.lnRmssd!.rolling7.length).toBe(3);
    expect(many.hrv.lnRmssd!.swc).toBeGreaterThanOrEqual(0.03);
    expect(['above', 'within', 'below']).toContain(many.hrv.lnRmssd!.status);
    walkClean(many);
  });
});

describe('P1-3 · ACWR и дневная нагрузка', () => {
  const isoDay = (offset: number): string => new Date(Date.UTC(2025, 11, 1 + offset)).toISOString().slice(0, 10);

  it('aggregateCombatDailyLoads: sRPE × минуты или load, сумма за день, битые даты мимо', () => {
    const rows = aggregateCombatDailyLoads([
      { date: '2026-01-02', sRPE: 8, durationMin: 60 }, // 480
      { date: '2026-01-01', load: 300 },
      { date: '2026-01-01', sRPE: 5, durationMin: 20 }, // +100 к тому же дню
      { date: '2026-01-03', load: 0, sRPE: 0, durationMin: 60 },
      { date: '2026-02-31', load: 300 },
      { date: '', load: 300 },
      null,
    ]);
    expect(rows).toEqual([
      { date: '2026-01-01', load: 400 },
      { date: '2026-01-02', load: 480 },
    ]);
  });

  it('короткая история → пустой ряд и честная подсказка, а не ratio', () => {
    const hub = buildCombatProgressHub({ today: TODAY, dailyLoads: aggregateCombatDailyLoads([]) });
    expect(hub.acwr.points).toEqual([]);
    expect(hub.acwr.latest).toBeNull();
    expect(hub.acwr.note).toContain('Пока нет данных нагрузки');
    walkClean(hub);

    const tenDays = Array.from({ length: 10 }, (_, i) => ({ date: isoDay(i), load: 300 }));
    const short = buildCombatProgressHub({ today: TODAY, dailyLoads: tenDays });
    expect(short.acwr.points).toEqual([]);
    expect(short.acwr.latest).toBeNull();
    expect(short.acwr.loadDays).toBe(10);
    expect(short.acwr.note).toContain('≥28');
    expect(short.acwr.note).toContain('10 дн.');
    walkClean(short);
  });

  it('≥28 дней: ряд ACWR 7/28, последняя точка и зона', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({
      date: isoDay(i),
      sRPE: i < 20 ? 5 : 8,
      durationMin: 60,
    }));
    const dailyLoads = aggregateCombatDailyLoads(rows);
    expect(dailyLoads).toHaveLength(40);
    const hub = buildCombatProgressHub({ today: TODAY, dailyLoads });
    expect(hub.acwr.count).toBe(13); // дни 28..40
    expect(hub.acwr.points).toHaveLength(13);
    expect(hub.acwr.loadDays).toBe(40);
    expect(hub.acwr.latest).not.toBeNull();
    expect(hub.acwr.latest!.ratio).toBeGreaterThan(0);
    expect(['optimal', 'caution', 'dangerous', 'undertrained']).toContain(hub.acwr.latest!.zone);
    expect(hub.acwr.note).toContain('ориентир, не прогноз травмы');
    walkClean(hub);
  });
});

describe('P1-3 · план vs факт (adherence)', () => {
  it('якорь 2026-01-05, сегодня 2026-01-14: 2 из 5 закрытых плановых дней = 40%', () => {
    const hub = buildCombatProgressHub({
      today: TODAY,
      plan: makePlan(),
      sessions: [session('2026-01-05'), session('2026-01-07')],
    });
    expect(hub.planFact).not.toBeNull();
    expect(hub.planFact!.state).toBe('tracking');
    expect(hub.planFact!.plannedDue).toBe(5);
    expect(hub.planFact!.done).toBe(2);
    expect(hub.planFact!.pct).toBe(40);
    expect(hub.planFact!.weeks).toHaveLength(4);
    expect(hub.planProgress!.status).toBe('active');
    expect(hub.planProgress!.currentWeek).toBe(2);
    walkClean(hub);
  });

  it('граничные даты: до старта pct=null (не 0%); план без старта — no-plan/unscheduled', () => {
    const before = buildCombatProgressHub({
      today: '2026-01-04',
      plan: makePlan(),
      sessions: [session('2026-01-05')],
    });
    expect(before.planFact!.plannedDue).toBe(0);
    expect(before.planFact!.pct).toBeNull();
    expect(before.planProgress!.status).toBe('not_started');
    expect(before.planProgress!.percent).toBe(0);
    walkClean(before);

    const noAnchor = buildCombatProgressHub({
      today: TODAY,
      plan: makePlan({ startDate: null }),
      sessions: [session('2026-01-05')],
    });
    expect(noAnchor.planFact!.state).toBe('no-plan');
    expect(noAnchor.planFact!.pct).toBeNull();
    expect(noAnchor.planProgress!.status).toBe('unscheduled');
    walkClean(noAnchor);
  });

  it('без плана planFact/planProgress = null, даже если тренировки есть', () => {
    const hub = buildCombatProgressHub({ today: TODAY, sessions: [session('2026-01-05')] });
    expect(hub.planFact).toBeNull();
    expect(hub.planProgress).toBeNull();
    expect(hub.hasAnyData).toBe(true);
    walkClean(hub);
  });
});

describe('P1-3 · детерминизм и чистый источник', () => {
  it('без системных часов/RNG: одинаковый вход → одинаковый результат', () => {
    const input = {
      today: '2026-01-16',
      plan: makePlan({ bodyweight: 82, weightClassLimitKg: 77 }),
      sessions: [session('2026-01-05')],
      oneRm: [rm('2026-01-05', 'bench_bar', 100, 1), rm('2026-01-12', 'bench_bar', 102.5, 3)],
      weighIns: [w('2026-01-05', 82), w('2026-01-12', 81.2), w('2026-01-15', 80.8)],
      readiness: checkin('2026-01-16'),
      hrvHistory: [60, 62, 61, 63, 62, 64, 63],
      dailyLoads: Array.from({ length: 30 }, (_, i) => ({
        date: new Date(Date.UTC(2025, 11, 10 + i)).toISOString().slice(0, 10),
        load: 300 + (i % 4) * 30,
      })),
    };
    const realNow = Date.now;
    const realRandom = Math.random;
    Date.now = () => {
      throw new Error('Date.now не должен вызываться в агрегаторе');
    };
    Math.random = () => {
      throw new Error('Math.random не должен вызываться в агрегаторе');
    };
    try {
      const a = buildCombatProgressHub(input);
      const b = buildCombatProgressHub(input);
      expect(a).toEqual(b);
      walkClean(a);
    } finally {
      Date.now = realNow;
      Math.random = realRandom;
    }
  });

  it('source guard: в движке нет обращений к часам, RNG и localStorage', () => {
    const src = readFileSync(resolve(__dirname, '../combat-progress-hub.ts'), 'utf8');
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/Math\.random\s*\(/);
    expect(src).not.toMatch(/localStorage\s*\./);
  });
});
