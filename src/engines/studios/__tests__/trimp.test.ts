/**
 * trimp.test.ts — Banister TRIMP (мужчины/женщины, клампы, null без данных),
 * TRIMP тренировки из носимого, дневная сводка по датам и wellness-эвристика
 * Strain относительно личной базы TRIMP.
 */
import { describe, expect, it } from 'vitest';
import {
  TRIMP_BASELINE_WINDOW_DAYS,
  TRIMP_DURATION_MAX_MIN,
  TRIMP_HR_MAX,
  TRIMP_HR_MIN,
  TRIMP_STRAIN_MIDPOINT,
  TRIMP_STRAIN_NOTE_RU,
  averageTrimpBaseline,
  computeTrimp,
  dailyTrimpSummary,
  strainScoreFromTrimp,
  trimpFromWorkout,
  type DailyTrimpSummary,
} from '../trimp.engine';

describe('computeTrimp: формула Banister TRIMP', () => {
  it('конкретные числа: мужчины и женщины при HRr ≈ 0.69', () => {
    // HRr = (150 − 60) / (190 − 60) = 0.692307…; 60 × HRr × 0.64 × e^(1.92·HRr)
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 60, hrMax: 190, sex: 'm' })).toBe(100.4);
    // женская поправка: k = 0.86, b = 1.67
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 60, hrMax: 190, sex: 'f' })).toBe(113.5);
    // без пола — мужские коэффициенты по умолчанию (как в cardio-physiology.engine)
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 60, hrMax: 190 })).toBe(100.4);
  });

  it('HRr = 0.5: мужчины 83.6, женщины 99.1; женщина > мужчина при том же HRr', () => {
    const male = computeTrimp({ durationMin: 100, avgHr: 125, hrRest: 60, hrMax: 190, sex: 'm' });
    const female = computeTrimp({ durationMin: 100, avgHr: 125, hrRest: 60, hrMax: 190, sex: 'f' });
    expect(male).toBe(83.6);
    expect(female).toBe(99.1);
    expect(female as number).toBeGreaterThan(male as number);
  });

  it('HRr зажимается в 0..1: avgHr ниже покоя → 0, выше максимума → 131 при HRr = 1', () => {
    expect(computeTrimp({ durationMin: 40, avgHr: 50, hrRest: 60, hrMax: 190, sex: 'm' })).toBe(0);
    expect(computeTrimp({ durationMin: 30, avgHr: 200, hrRest: 60, hrMax: 190, sex: 'm' })).toBe(131);
  });

  it('без обязательных полей или при некорректных значениях → null (не выдумываем)', () => {
    expect(computeTrimp(null)).toBeNull();
    expect(computeTrimp(undefined)).toBeNull();
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 60 })).toBeNull();
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: 60, hrRest: 60, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ avgHr: 150, hrRest: 60, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: 0, avgHr: 150, hrRest: 60, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: -10, avgHr: 150, hrRest: 60, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: Number.NaN, avgHr: 150, hrRest: 60, hrMax: 190 })).toBeNull();
    // hrMax ≤ hrRest — деление на неположительное
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 60, hrMax: 60 })).toBeNull();
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 70, hrMax: 60 })).toBeNull();
    // пульс вне диапазона 30–250
    expect(computeTrimp({ durationMin: 60, avgHr: 299, hrRest: 60, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: 60, avgHr: 20, hrRest: 60, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 10, hrMax: 190 })).toBeNull();
    expect(computeTrimp({ durationMin: 60, avgHr: 150, hrRest: 60, hrMax: 300 })).toBeNull();
    expect(TRIMP_HR_MIN).toBe(30);
    expect(TRIMP_HR_MAX).toBe(250);
  });

  it('длительность зажимается в 0..600 мин: 900 мин считается как 600', () => {
    expect(TRIMP_DURATION_MAX_MIN).toBe(600);
    const clamped = computeTrimp({ durationMin: 900, avgHr: 150, hrRest: 60, hrMax: 190, sex: 'm' });
    const max = computeTrimp({ durationMin: 600, avgHr: 150, hrRest: 60, hrMax: 190, sex: 'm' });
    expect(clamped).toBe(max);
    expect(clamped).not.toBeNull();
  });
});

describe('trimpFromWorkout: тренировка из носимого', () => {
  const profile = { hrRest: 60, hrMax: 190 };

  it('считает по durationMin и avgHr; длительность берётся из start/end, если durationMin нет', () => {
    expect(trimpFromWorkout({ durationMin: 60, avgHr: 150 }, profile)).toBe(100.4);
    expect(trimpFromWorkout({ start: '2026-03-10T08:00:00Z', end: '2026-03-10T08:45:00Z', avgHr: 150 }, profile)).toBe(
      75.3,
    );
    expect(trimpFromWorkout({ durationMin: 60, avgHr: 150 }, { ...profile, sex: 'f' })).toBe(113.5);
  });

  it('maxHr самой тренировки не подменяет hrMax профиля; без hrMax/hrRest/avgHr → null', () => {
    expect(trimpFromWorkout({ durationMin: 60, avgHr: 150, maxHr: 190 }, { hrRest: 60 })).toBeNull();
    expect(trimpFromWorkout({ durationMin: 60, avgHr: 150, maxHr: 190 }, { hrMax: 190 })).toBeNull();
    expect(trimpFromWorkout({ durationMin: 60, maxHr: 190 }, profile)).toBeNull();
    expect(trimpFromWorkout({ end: '2026-03-10T08:45:00Z', avgHr: 150 }, profile)).toBeNull();
    expect(trimpFromWorkout(null, profile)).toBeNull();
    expect(trimpFromWorkout({ durationMin: 60, avgHr: 150 }, null)).toBeNull();
  });
});

describe('dailyTrimpSummary: сводка по датам', () => {
  const entries = [
    {
      date: '2026-03-10',
      restingHR: 60,
      maxHR: 190,
      workouts: [
        { type: 'run', start: '2026-03-10T08:00:00Z', end: '2026-03-10T09:00:00Z', durationMin: 60, avgHr: 150 },
      ],
    },
    {
      // дубль той же тренировки (daily поверх history) не суммируется дважды
      date: '2026-03-10',
      restingHR: 60,
      maxHR: 190,
      workouts: [
        { type: 'run', start: '2026-03-10T08:00:00Z', end: '2026-03-10T09:00:00Z', durationMin: 60, avgHr: 150 },
      ],
    },
    {
      date: '2026-03-09',
      restingHR: 60,
      maxHR: 190,
      workouts: [
        { type: 'walk', start: '2026-03-09T08:00:00Z', end: '2026-03-09T08:30:00Z', durationMin: 30, avgHr: 125 },
        { type: 'no-hr', start: '2026-03-09T19:00:00Z', end: '2026-03-09T19:30:00Z', durationMin: 30 },
      ],
    },
    { date: 'bad-date', restingHR: 60, maxHR: 190, workouts: [{ durationMin: 30, avgHr: 140 }] },
    { date: '2026-03-08', restingHR: 60, workouts: [{ durationMin: 30, avgHr: 140 }] },
  ];

  it('группирует по дате, суммирует TRIMP, считает sessions/skipped/durationMin', () => {
    const summary = dailyTrimpSummary(entries);
    expect(summary.map((s) => s.date)).toEqual(['2026-03-09', '2026-03-10']);
    expect(summary[0]).toEqual({ date: '2026-03-09', trimp: 25.1, sessions: 1, skipped: 1, durationMin: 30 });
    expect(summary[1]).toEqual({ date: '2026-03-10', trimp: 100.4, sessions: 1, skipped: 0, durationMin: 60 });
    // день без maxHR не даёт TRIMP и в сводку не входит (честно, без выдуманного hrMax)
    expect(summary.some((s) => s.date === '2026-03-08')).toBe(false);
    expect(dailyTrimpSummary(null)).toEqual([]);
    expect(dailyTrimpSummary(undefined)).toEqual([]);
  });

  it('пол и переопределение профиля через opts меняют результат', () => {
    const female = dailyTrimpSummary(entries, { sex: 'f' });
    expect(female[1].trimp).toBe(113.5);
    const withOverride = dailyTrimpSummary([{ date: '2026-03-10', workouts: [{ durationMin: 60, avgHr: 150 }] }], {
      hrRest: 60,
      hrMax: 190,
    });
    expect(withOverride[0].trimp).toBe(100.4);
  });

  it('несколько сессий за день суммируются', () => {
    const summary = dailyTrimpSummary([
      {
        date: '2026-03-10',
        restingHR: 60,
        maxHR: 190,
        workouts: [
          { start: '2026-03-10T08:00:00Z', end: '2026-03-10T09:00:00Z', avgHr: 150 },
          { start: '2026-03-10T18:00:00Z', end: '2026-03-10T18:30:00Z', avgHr: 125 },
        ],
      },
    ]);
    expect(summary).toHaveLength(1);
    expect(summary[0].sessions).toBe(2);
    expect(summary[0].durationMin).toBe(90);
    expect(summary[0].trimp).toBe(125.5);
  });
});

describe('averageTrimpBaseline и strainScoreFromTrimp (wellness-эвристика)', () => {
  const summaries: DailyTrimpSummary[] = [
    { date: '2026-03-01', trimp: 999, sessions: 1, skipped: 0, durationMin: 60 },
    { date: '2026-03-09', trimp: 100, sessions: 1, skipped: 0, durationMin: 60 },
    { date: '2026-03-08', trimp: 50, sessions: 1, skipped: 0, durationMin: 30 },
    { date: '2026-03-10', trimp: 500, sessions: 1, skipped: 0, durationMin: 120 },
  ];

  it('средняя база — только активные дни в окне 7 дней строго до даты', () => {
    expect(TRIMP_BASELINE_WINDOW_DAYS).toBe(7);
    expect(averageTrimpBaseline(summaries, '2026-03-10')).toBe(75);
    expect(averageTrimpBaseline(summaries, '2026-03-10', { windowDays: 2 })).toBe(75);
    expect(averageTrimpBaseline(summaries, '2026-03-10', { windowDays: 1 })).toBe(100);
    expect(averageTrimpBaseline(summaries, 'bad')).toBeNull();
    expect(averageTrimpBaseline(null, '2026-03-10')).toBeNull();
    expect(
      averageTrimpBaseline([{ date: '2026-03-09', trimp: 0, sessions: 0, skipped: 1, durationMin: 0 }], '2026-03-10'),
    ).toBeNull();
  });

  it('Strain: TRIMP / база × 50, кламп 0..100, null при отсутствии/нуле', () => {
    expect(TRIMP_STRAIN_MIDPOINT).toBe(50);
    expect(strainScoreFromTrimp(100, 100)).toBe(50);
    expect(strainScoreFromTrimp(150, 100)).toBe(75);
    expect(strainScoreFromTrimp(200, 100)).toBe(100);
    expect(strainScoreFromTrimp(400, 100)).toBe(100);
    expect(strainScoreFromTrimp(50, 100)).toBe(25);
    expect(strainScoreFromTrimp(50, 30)).toBe(83);
    expect(strainScoreFromTrimp(1, 100000)).toBe(0);
    expect(strainScoreFromTrimp(0, 100)).toBeNull();
    expect(strainScoreFromTrimp(100, 0)).toBeNull();
    expect(strainScoreFromTrimp(Number.NaN, 100)).toBeNull();
    expect(strainScoreFromTrimp(100, null)).toBeNull();
    expect(strainScoreFromTrimp(undefined, undefined)).toBeNull();
    expect(TRIMP_STRAIN_NOTE_RU).toContain('wellness');
    expect(TRIMP_STRAIN_NOTE_RU).toContain('не диагноз');
  });
});
