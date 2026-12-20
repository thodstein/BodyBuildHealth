import { describe, expect, it } from 'vitest';
import {
  buildWorkoutSummary,
  buildWorkoutInsights,
  buildWorkoutReportText,
  buildSetDetails,
  buildNextSessionPlan,
  compareWorkoutSummaries,
  comparePlanVsActual,
  compareWeekPlanVsActual,
  dominantRepZone,
  zoneShiftNote,
  filterWorkoutsByRange,
  formatSummaryPeriod,
  monthRange,
  muscleLandmarksFor,
  volumeAdvice,
  resolveExerciseMeta,
  sessionToWorkoutLog,
  summaryWeeksCount,
  weekRangeFor,
  ALL_REPORT_BLOCKS,
} from '../workout-summary.engine';
import type { WorkoutLog, StrengthLogEntry } from '../../core/types';

function mkWorkout(
  date: string,
  rows: Array<{ name: string; id?: string; weight: number; reps: number; sets?: number; rir?: number; rpe?: number }>,
  duration = 60,
): WorkoutLog {
  const exercises: StrengthLogEntry[] = rows.map((r, i) => ({
    id: `${date}_${i}`,
    date,
    exerciseId: r.id || r.name,
    exerciseName: r.name,
    isCompound: true,
    weekNumber: 1,
    sets: Array.from({ length: r.sets ?? 2 }, () => ({
      weight: r.weight,
      reps: r.reps,
      rir: r.rir ?? 2,
      rpe: r.rpe ?? 7,
    })),
    totalVolume: r.weight * r.reps * (r.sets ?? 2),
    estimated1RM: Math.round(r.weight * (1 + r.reps / 30)),
  }));
  return {
    id: `w_${date}`,
    date,
    duration,
    exercises,
    overallRPE: 7,
    recoveryBefore: 4,
    split: 'FullBody',
  };
}

describe('workout-summary: сводка по одной тренировке', () => {
  const w = mkWorkout('2026-11-10', [
    { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
    { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 2 },
  ]);

  it('считает тоннаж, подходы и повторы', () => {
    const s = buildWorkoutSummary([w]);
    expect(s.workouts).toBe(1);
    expect(s.totals.sets).toBe(5);
    expect(s.totals.reps).toBe(34);
    expect(s.totals.tonnageKg).toBe(80 * 8 * 3 + 100 * 5 * 2);
    expect(s.totals.uniqueExercises).toBe(2);
  });

  it('раскладывает подходы по зонам повторений', () => {
    const zone = mkWorkout('2026-11-12', [
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 3, sets: 2 },
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
      { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 15, sets: 1 },
    ]);
    const s = buildWorkoutSummary([zone]);
    expect(s.totals.repZones).toEqual({ strength: 2, hypertrophy: 3, endurance: 1 });
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('Зоны повторов: 1–5 — 2 подх. (33%), 6–12 — 3 (50%), 13+ — 1 (17%)');
  });

  it('раскладывает подходы движения по зонам повторов', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 3, sets: 2 },
      ]),
    ]);
    const press = s.patterns.find((p) => p.pattern === 'horizontal_push')!;
    expect(press.repZones).toEqual({ strength: 0, hypertrophy: 3, endurance: 0 });
    // Силовая работа своя у каждого движения, а не общая на отчёт.
    expect(s.patterns.find((p) => p.repZones.strength > 0)?.repZones.strength).toBe(2);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('Горизонтальный жим: 3 подх · 24 повт · 1.9 т');
    expect(txt).toContain('повторы 1–5: 0%, 6–12: 100%, 13+: 0%');
  });

  it('группирует по мышцам и упражнениям', () => {
    const s = buildWorkoutSummary([w]);
    const muscles = s.muscles.map((m) => m.muscle);
    expect(muscles).toContain('chest');
    expect(muscles).toContain('quads');
    expect(s.muscles.reduce((x, m) => x + m.sets, 0)).toBe(5);
    expect(s.exercises[0].tonnageKg).toBeGreaterThanOrEqual(s.exercises[1].tonnageKg);
    expect(Math.round(s.exercises.reduce((x, e) => x + e.sharePct, 0))).toBe(100);
  });

  it('показывает движения (паттерны)', () => {
    const s = buildWorkoutSummary([w]);
    const labels = s.patterns.map((p) => p.label);
    expect(labels.some((l) => /Горизонтальный жим/i.test(l))).toBe(true);
    expect(labels.some((l) => /Приседание/i.test(l))).toBe(true);
    // Доля подходов складывается в 100% и не путается с долей тоннажа.
    expect(s.patterns.map((p) => p.setsSharePct)).toEqual([60, 40]);
    expect(s.patterns[0].sharePct).not.toBe(s.patterns[0].setsSharePct);
  });

  it('считает недельный тренд движений', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 4 }]),
    ]);
    const bench = s.patterns.find((p) => p.pattern === resolveExerciseMeta({ name: 'Жим штанги лёжа' }).pattern)!;
    expect(bench.weeklySets).toEqual([2, 4]);
    expect(bench.weeklyTrendPct).toBe(100);
    // Одна неделя — базы для тренда нет, нули не выдумываем.
    expect(
      buildWorkoutSummary([
        mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]),
      ]).patterns.every((p) => p.weeklyTrendPct === null),
    ).toBe(true);
  });
});

describe('workout-summary: период из нескольких тренировок', () => {
  const workouts = [
    mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8 }]),
    mkWorkout('2026-11-04', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 85, reps: 8 }]),
    mkWorkout('2026-11-09', [{ name: 'Тяга штанги в наклоне', id: 'row_bar', weight: 70, reps: 10 }]),
  ];

  it('агрегирует сессии, недели и рекорды', () => {
    const s = buildWorkoutSummary(workouts);
    expect(s.workouts).toBe(3);
    expect(s.sessions).toHaveLength(3);
    expect(s.weeks.length).toBe(2);
    expect(s.prs.length).toBeGreaterThan(0);
    expect(s.dateFrom).toBe('2026-11-02');
    expect(s.dateTo).toBe('2026-11-09');
    // e1RM вырос с 80×8 до 85×8 → это рекорд периода
    expect(s.prs.some((p) => p.exercise.includes('Жим'))).toBe(true);
    expect(s.exercises.find((e) => e.name.includes('Жим'))?.sessions).toBe(2);
  });

  it('берёт неделю мезоцикла из журнала, а без неё — null', () => {
    const s = buildWorkoutSummary(workouts);
    expect(s.sessions.map((x) => x.weekNumber)).toEqual([1, 1, 1]);
    // Неделю не писали — null, а не выдуманная единица.
    const bare = {
      ...workouts[0],
      exercises: workouts[0].exercises.map((e) => ({ ...e, weekNumber: undefined as any })),
    };
    expect(buildWorkoutSummary([bare]).sessions[0].weekNumber).toBeNull();
    // Одна устаревшая строка не переставляет сессию: берём самую частую неделю.
    const mixed = mkWorkout('2026-11-11', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8 },
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5 },
      { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10 },
    ]);
    mixed.exercises.forEach((e) => {
      e.weekNumber = 3;
    });
    mixed.exercises[2].weekNumber = 4;
    expect(buildWorkoutSummary([mixed]).sessions[0].weekNumber).toBe(3);
  });

  it('считает тренировки с мышцей и частоту, а не только подходы на все сессии', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]),
      mkWorkout('2026-11-04', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]),
      mkWorkout('2026-11-09', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 2 }]),
    ]);
    const chest = s.muscles.find((m) => m.muscle === 'chest')!;
    expect(chest.sessions).toBe(2);
    // 4 подхода за 2 тренировки с грудью, а не за 3 тренировки периода.
    expect(chest.setsPerMuscleSession).toBe(2);
    expect(chest.setsPerSession).toBe(1.3);
    // Две недели периода, грудь была в каждой — 1 раз в неделю.
    expect(chest.frequencyPerWeek).toBe(1);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('Грудь: 4 подх · 2 подх/нед · 1×/нед');
  });

  it('раскладывает подходы мышцы по зонам повторов', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
      mkWorkout('2026-11-04', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 100, reps: 3, sets: 2 }]),
    ]);
    const chest = s.muscles.find((m) => m.muscle === 'chest')!;
    expect(chest.repZones).toEqual({ strength: 2, hypertrophy: 3, endurance: 0 });
    const dz = dominantRepZone(chest.repZones)!;
    expect(dz).toMatchObject({ label: '6–12', hint: 'гипертрофия', sets: 3, total: 5, pct: 60 });
    // В тексте у мышцы — доминирующая зона, а не три числа подряд.
    expect(buildWorkoutReportText(s)).toMatch(/Грудь: 5 подх[^\n]*· зона 6–12 \(60%\)/);
  });

  it('не падает на пустом наборе и на битых записях', () => {
    expect(buildWorkoutSummary([]).totals.sessions).toBe(0);
    const broken = [
      { id: 'x', date: '2026-11-10', duration: 0, exercises: [{} as any], overallRPE: 0, recoveryBefore: 0, split: '' },
    ] as WorkoutLog[];
    expect(() => buildWorkoutSummary(broken)).not.toThrow();
    expect(buildWorkoutSummary(broken).totals.sets).toBe(0);
  });
});

describe('workout-summary: диапазоны и адаптер сессии', () => {
  it('weekRangeFor даёт пн–вс', () => {
    const r = weekRangeFor('2026-11-11'); // среда
    expect(r.from).toBe('2026-11-09');
    expect(r.to).toBe('2026-11-15');
  });

  it('monthRange даёт календарный месяц', () => {
    const r = monthRange('2026-02');
    expect(r.from).toBe('2026-02-01');
    expect(r.to).toBe('2026-02-28');
  });

  it('filterWorkoutsByRange фильтрует включительно', () => {
    const list = [
      mkWorkout('2026-10-31', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5 }]),
      mkWorkout('2026-11-03', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5 }]),
    ];
    expect(filterWorkoutsByRange(list, '2026-11-01', '2026-11-30')).toHaveLength(1);
  });

  it('sessionToWorkoutLog переносит weightKg и считает тоннаж', () => {
    const log = sessionToWorkoutLog({
      sessionId: 's1',
      date: '2026-11-10',
      focus: 'Ноги',
      durationMin: 55,
      exercises: [{ exerciseName: 'Приседания', sets: [{ weightKg: 100, reps: 5, rir: 2, rpe: 7 }] }],
    });
    expect(log.exercises[0].sets[0].weight).toBe(100);
    expect(log.exercises[0].totalVolume).toBe(500);
    const s = buildWorkoutSummary([log]);
    expect(s.totals.sets).toBe(1);
    expect(s.totals.tonnageKg).toBe(500);
  });

  it('resolveExerciseMeta распознаёт мышцу и паттерн', () => {
    expect(resolveExerciseMeta({ exerciseId: 'bench_bar', exerciseName: 'Жим штанги лёжа' }).muscle).toBe('chest');
    expect(resolveExerciseMeta({ exerciseName: 'Подъём на бицепс' }).muscle).toBe('biceps');
    expect(resolveExerciseMeta({ exerciseName: 'Сгибание ног лёжа' }).muscle).toBe('hamstrings');
  });

  it('resolveExerciseMeta работает без каталога (legacy-названия)', () => {
    const rows: Array<[string, string, string]> = [
      ['Жим гантелей лёжа', 'chest', 'horizontal_push'],
      ['Жим гантелей сидя', 'shoulders', 'vertical_push'],
      ['Тяга верхнего блока', 'back', 'vertical_pull'],
      ['Тяга штанги в наклоне', 'back', 'horizontal_pull'],
      ['Подъём на носки стоя', 'calves', 'isolation_calves'],
      ['Французский жим', 'triceps', 'isolation_arms'],
      ['Планка', 'core', 'core'],
    ];
    rows.forEach(([name, muscle, pattern]) => {
      const meta = resolveExerciseMeta({ exerciseName: name });
      expect(meta.muscle).toBe(muscle);
      expect(meta.pattern).toBe(pattern);
      expect(meta.patternLabel.length).toBeGreaterThan(0);
    });
  });

  it('formatSummaryPeriod и набор блоков по умолчанию', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-10', [{ name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10 }]),
    ]);
    expect(formatSummaryPeriod(s)).toBe('10.11.2026');
    expect(ALL_REPORT_BLOCKS).toContain('muscles');
    expect(ALL_REPORT_BLOCKS).toContain('movement');
    expect(ALL_REPORT_BLOCKS).toContain('insights');
    expect(ALL_REPORT_BLOCKS).toContain('plan');
    expect(ALL_REPORT_BLOCKS).toContain('weekplan');
  });
});

describe('workout-summary: выводы', () => {
  it('ловит перекос жимы/тяги', () => {
    const push = mkWorkout('2026-11-10', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 4 }]);
    const pull = mkWorkout('2026-11-11', [
      { name: 'Тяга штанги в наклоне', id: 'row_bar', weight: 70, reps: 10, sets: 2 },
    ]);
    const ins = buildWorkoutInsights(buildWorkoutSummary([push, pull]));
    const balance = ins.find((x) => x.id === 'pushpull');
    expect(balance?.tone).toBe('warn');
    expect(balance?.title).toMatch(/Жимы перевешивают/);
  });

  it('хвалит сбалансированные жимы и тяги', () => {
    const push = mkWorkout('2026-11-10', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]);
    const pull = mkWorkout('2026-11-11', [
      { name: 'Тяга штанги в наклоне', id: 'row_bar', weight: 70, reps: 10, sets: 3 },
    ]);
    const ins = buildWorkoutInsights(buildWorkoutSummary([push, pull]));
    expect(ins.find((x) => x.id === 'pushpull')?.tone).toBe('good');
  });

  it('видит провал тоннажа между неделями', () => {
    const heavy = mkWorkout('2026-11-02', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 100, reps: 8, sets: 3 },
    ]);
    const light = mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 50, reps: 5, sets: 1 }]);
    const ins = buildWorkoutInsights(buildWorkoutSummary([heavy, light]));
    const trend = ins.find((x) => x.id === 'trend');
    expect(trend?.tone).toBe('warn');
    expect(trend?.title).toMatch(/Тоннаж недели -/);
  });

  it('предупреждает о работе в отказ (RIR 0)', () => {
    const hard = mkWorkout('2026-11-10', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3, rir: 0, rpe: 10 },
    ]);
    const summary = buildWorkoutSummary([hard]);
    expect(summary.totals.avgRIR).toBe(0);
    const ins = buildWorkoutInsights(summary);
    expect(ins.some((x) => x.id === 'rir' && x.tone === 'warn')).toBe(true);
  });

  it('на пустой сводке молчит', () => {
    expect(buildWorkoutInsights(buildWorkoutSummary([]))).toEqual([]);
  });

  it('видит мышцы ниже MEV по недельному объёму', () => {
    const weeks = ['2026-11-02', '2026-11-09', '2026-11-16'].map((d) =>
      mkWorkout(d, [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    );
    const ins = buildWorkoutInsights(buildWorkoutSummary(weeks), 'intermediate');
    const under = ins.find((x) => x.id === 'under-mev');
    expect(under?.title).toMatch(/Ниже MEV/);
    expect(under?.title).toMatch(/Грудь/);
  });

  it('видит мышцы выше MRV', () => {
    const weeks = ['2026-11-02', '2026-11-09', '2026-11-16'].map((d) =>
      mkWorkout(d, [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 12 },
        { name: 'Жим гантелей лёжа', id: 'bench_db', weight: 30, reps: 10, sets: 13 },
      ]),
    );
    const ins = buildWorkoutInsights(buildWorkoutSummary(weeks), 'intermediate');
    expect(ins.find((x) => x.id === 'over-mrv')?.tone).toBe('warn');
  });
});

describe('workout-summary: ориентиры объёма', () => {
  it('MEV/MAV/MRV берутся из канонического движка по уровню', () => {
    const lm = muscleLandmarksFor('chest', 12, 'intermediate');
    expect(lm).toEqual({ weeklySets: 12, mev: 8, mav: 14, mrv: 20, status: 'optimal' });
    expect(muscleLandmarksFor('chest', 5, 'intermediate')?.status).toBe('below_mev');
    expect(muscleLandmarksFor('chest', 22, 'intermediate')?.status).toBe('exceeding_mrv');
  });

  it('нет ориентиров для неканонических мышц', () => {
    expect(muscleLandmarksFor('other', 10, 'intermediate')).toBeNull();
    expect(muscleLandmarksFor('fullbody', 10, 'beginner')).toBeNull();
  });

  it('summaryWeeksCount считает недели с тренировками', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8 }]),
      mkWorkout('2026-11-03', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8 }]),
    ]);
    expect(summaryWeeksCount(s)).toBe(2);
    expect(summaryWeeksCount(buildWorkoutSummary([]))).toBe(1);
  });
});

describe('workout-summary: детализация подходов', () => {
  it('отдаёт подходы как есть, свежие тренировки первыми', () => {
    const older = mkWorkout('2026-11-02', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2, rir: 2 },
    ]);
    const newer = mkWorkout('2026-11-09', [
      { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 3, rir: 1 },
    ]);
    const details = buildSetDetails([older, newer]);
    expect(details.map((d) => d.date)).toEqual(['2026-11-09', '2026-11-02']);
    expect(details[0].exercises[0].name).toBe('Тяга верхнего блока');
    expect(details[0].exercises[0].sets).toHaveLength(3);
    expect(details[0].exercises[0].sets[0]).toEqual({ weight: 60, reps: 10, rir: 1, rpe: 7, pct1RM: 75 });
    expect(details[0].tonnageKg).toBe(60 * 10 * 3);
  });

  it('RIR 0 сохраняется как значение, а не как «нет данных»', () => {
    const w = mkWorkout('2026-11-10', [
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 1, rir: 0, rpe: 10 },
    ]);
    expect(buildSetDetails([w])[0].exercises[0].sets[0].rir).toBe(0);
  });

  it('показывает интенсивность каждого подхода в % от лучшего e1RM', () => {
    const w = mkWorkout('2026-11-12', [
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 1, rir: 2 },
    ]);
    w.exercises[0].sets = [
      { weight: 100, reps: 5, rir: 2, rpe: 8 },
      { weight: 80, reps: 8, rir: 4, rpe: 6 },
    ];
    const row = buildSetDetails([w])[0].exercises[0];
    // Лучший e1RM тренировки — 100×5 (117 кг), от него и считаем проценты.
    expect(row.bestE1RM).toBe(117);
    expect(row.sets.map((s) => s.pct1RM)).toEqual([85, 68]);
    const txt = buildWorkoutReportText(buildWorkoutSummary([w]), { details: buildSetDetails([w]) });
    expect(txt).toContain('100×5@2 (85%)');
    expect(txt).toContain('80×8@4 (68%)');
  });

  it('устойчив к legacy-записям и мусору', () => {
    const legacy = {
      id: 'legacy_1',
      date: '2026-11-05',
      duration: 45,
      split: 'FullBody',
      exercises: [
        { name: 'Жим гантелей лёжа', sets: [{ weightKg: 30, reps: 12 }, { reps: 10 }] },
        { exerciseName: 'Планка', sets: [] },
        null,
      ],
    } as any;
    const details = buildSetDetails([
      legacy,
      null as any,
      { id: 'broken', date: '2026-11-06', exercises: 'oops' } as any,
    ]);
    expect(details).toHaveLength(2);
    const day = details.find((d) => d.date === '2026-11-05');
    expect(day?.exercises).toHaveLength(1);
    expect(day?.exercises[0].sets.map((s) => s.weight)).toEqual([30, 0]);
    expect(day?.exercises[0].sets[1].rir).toBeNull();
    expect(details.find((d) => d.date === '2026-11-06')?.exercises).toEqual([]);
  });

  it('блок «Подходы» есть в наборе блоков', () => {
    expect(ALL_REPORT_BLOCKS).toContain('sets');
  });
});

describe('workout-summary: недельная динамика и интенсивность', () => {
  const w1 = mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]);
  const w2 = mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 5 }]);

  it('считает КПШ по неделям', () => {
    const s = buildWorkoutSummary([w1, w2]);
    expect(s.weeks.map((w) => w.reps)).toEqual([24, 40]);
    // Плотность недели: 1920 кг / 60 мин и 3200 кг / 60 мин.
    expect(s.weeks.map((w) => w.durationMin)).toEqual([60, 60]);
    expect(s.weeks.map((w) => w.densityKgPerMin)).toEqual([32, 53.3]);
  });

  it('считает зоны повторов по неделям', () => {
    const heavy = mkWorkout('2026-11-09', [
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 },
    ]);
    const s = buildWorkoutSummary([w1, heavy]);
    // Первая неделя — три подхода на 8, вторая — три на 5: объём тот же, зона другая.
    expect(s.weeks.map((w) => w.repZones)).toEqual([
      { strength: 0, hypertrophy: 3, endurance: 0 },
      { strength: 3, hypertrophy: 0, endurance: 0 },
    ]);
  });

  it('строит подходы по неделям и тренд по мышце', () => {
    const s = buildWorkoutSummary([w1, w2]);
    const chest = s.muscles.find((m) => m.muscle === 'chest');
    expect(chest?.weeklySets).toEqual([3, 5]);
    expect(chest?.weeklyTrendPct).toBe(66.7);
  });

  it('одна неделя не даёт тренда', () => {
    const s = buildWorkoutSummary([w1]);
    expect(s.muscles[0].weeklySets).toEqual([3]);
    expect(s.muscles[0].weeklyTrendPct).toBeNull();
  });

  it('у движения есть сила: лучший e1RM и его тренд по неделям', () => {
    const heavy = mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 8, sets: 3 }]);
    const s = buildWorkoutSummary([w1, heavy]);
    const press = s.patterns.find((p) => p.pattern === 'horizontal_push')!;
    expect(press.bestE1RM).toBe(114);
    // Сила движения принадлежит конкретному упражнению, а не «паттерну».
    expect(press.bestExercise).toBe('Жим штанги лёжа');
    expect(press.e1rmTrendPct).toBe(12.9);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('e1RM 114 (+12.9% к первой неделе)');
  });

  it('одна неделя даёт силу, но не её тренд', () => {
    const press = buildWorkoutSummary([w1]).patterns.find((p) => p.pattern === 'horizontal_push')!;
    expect(press.bestE1RM).toBe(101);
    expect(press.e1rmTrendPct).toBeNull();
    // Рост объёма без роста веса — это не рост силы: 0, а не «выросло».
    const press2 = buildWorkoutSummary([w1, w2]).patterns.find((p) => p.pattern === 'horizontal_push')!;
    expect(press2.bestE1RM).toBe(101);
    expect(press2.e1rmTrendPct).toBe(0);
  });

  it('интенсивность — средний вес в % от лучшего e1RM', () => {
    const s = buildWorkoutSummary([w1]);
    // 80 кг при e1RM 101 → 79.2%
    expect(s.exercises[0].avgIntensityPct).toBe(79.2);
    expect(s.totals.avgIntensityPct).toBe(79.2);
  });

  it('считает подходы близко к отказу, а не только средний RIR', () => {
    const w = mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 1 }]);
    w.exercises[0].sets = [
      { weight: 80, reps: 8, rir: 4, rpe: 6 },
      { weight: 80, reps: 8, rir: 3, rpe: 7 },
      { weight: 80, reps: 8, rir: 1, rpe: 8 },
      { weight: 80, reps: 8, rir: 0, rpe: 10 },
    ];
    const s = buildWorkoutSummary([w]);
    expect(s.totals.rirLoggedSets).toBe(4);
    expect(s.totals.nearFailureSets).toBe(2);
    expect(s.totals.failureSets).toBe(1);
    // Средний RIR 2.0 выглядит нормально, а половина подходов была далеко от отказа.
    expect(s.totals.avgRIR).toBe(2);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('RIR ≤ 2: 2 из 4 подходов (50%)');
    expect(txt).toContain('средний RIR 2');
  });

  it('подсказывает, когда подходы далеко от отказа', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6, rir: 4 },
        { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 2, rir: 1 },
      ]),
    ]);
    const ins = buildWorkoutInsights(s).find((i) => i.id === 'hard-sets');
    expect(ins?.title).toBe('Только 25% подходов близко к отказу');
    expect(ins?.detail).toContain('2 из 8');
    // Все подходы с RIR ≤ 2 — подсказки нет, это нормальный режим.
    expect(
      buildWorkoutInsights(
        buildWorkoutSummary([
          mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6, rir: 1 }]),
        ]),
      ).some((i) => i.id === 'hard-sets'),
    ).toBe(false);
  });

  it('выводит тренд объёма мышцы по неделям', () => {
    const ins = buildWorkoutInsights(buildWorkoutSummary([w1, w2]));
    expect(ins.find((i) => i.id === 'muscle-trend')?.title).toContain('+66.7%');
  });

  it('говорит, когда объём растёт, а сила стоит', () => {
    const weeks = (weights: number[]) =>
      weights.map((weight, i) =>
        mkWorkout(['2026-11-02', '2026-11-09', '2026-11-16'][i], [
          { name: 'Жим штанги лёжа', id: 'bench_bar', weight, reps: 8, sets: 2 + i * 2 },
        ]),
      );
    const gap = buildWorkoutInsights(buildWorkoutSummary(weeks([80, 80, 80]))).find((i) => i.id === 'pattern-strength');
    expect(gap?.title).toContain('Горизонтальный жим');
    expect(gap?.title).toContain('+200%');
    // Тот же вес — сила не выросла; это и есть повод сказать.
    expect(gap?.title).toContain('сила 0%');
    expect(gap?.detail).toContain('Жим штанги лёжа');
    // Объём растёт и вес растёт — это прогресс, вывод не нужен.
    expect(
      buildWorkoutInsights(buildWorkoutSummary(weeks([80, 85, 90]))).some((i) => i.id === 'pattern-strength'),
    ).toBe(false);
  });

  it('называет упражнение, которое застряло на месте', () => {
    const flat = ['2026-11-02', '2026-11-06', '2026-11-09', '2026-11-13'].map((d) =>
      mkWorkout(d, [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    );
    const ins = buildWorkoutInsights(buildWorkoutSummary(flat)).find((i) => i.id === 'stalled');
    expect(ins?.title).toContain('Жим штанги лёжа');
    expect(ins?.title).toContain('без роста 4 тренировок');
    expect(ins?.detail).toContain('лучший 80×8');
    // Три тренировки — ещё не плато, а разовая неудача.
    expect(buildWorkoutInsights(buildWorkoutSummary(flat.slice(0, 3))).some((i) => i.id === 'stalled')).toBe(false);
    // Вес растёт — это не плато.
    const grow = flat.map((w, i) => ({
      ...w,
      exercises: w.exercises.map((e) => ({ ...e, sets: e.sets!.map((s) => ({ ...s, weight: 80 + i * 2.5 })) })),
    })) as typeof flat;
    expect(buildWorkoutInsights(buildWorkoutSummary(grow)).some((i) => i.id === 'stalled')).toBe(false);
  });

  it('считает подходы по неделям для упражнения', () => {
    const s = buildWorkoutSummary([w1, w2]);
    const bench = s.exercises[0];
    expect(bench.weeklySets).toEqual([3, 5]);
    expect(bench.weeklyTrendPct).toBe(66.7);
    // В копируемом тексте недельная строка упражнения рядом с e1RM.
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('подх по неделям 3·5 (+66.7% к первой неделе)');
  });

  it('называет движение, которое выпало из программы', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 4 },
      ]),
      mkWorkout('2026-11-09', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 8 },
      ]),
    ]);
    const ins = buildWorkoutInsights(s);
    const drop = ins.find((i) => i.id === 'pattern-drop');
    expect(drop?.title).toContain('Горизонтальный жим');
    expect(drop?.title).toContain('-66.7%');
    expect(drop?.detail).toContain('Было 6 подх/нед, стало 2');
    // Рост приседаний не подменяет просадку жима.
    expect(ins.some((i) => i.id === 'muscle-trend')).toBe(false);
  });

  it('пропорциональное снижение — это разгрузка, а не выпавшее движение', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 4 },
      ]),
      mkWorkout('2026-11-09', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 2 },
      ]),
    ]);
    expect(buildWorkoutInsights(s).some((i) => i.id === 'pattern-drop')).toBe(false);
  });

  it('замечает высокую интенсивность', () => {
    const hi = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 3, sets: 3 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 3, sets: 3 }]),
    ]);
    expect(buildWorkoutInsights(hi).some((i) => i.id === 'intensity')).toBe(true);
  });

  it('видит недобор объёма несколько недель подряд', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
      mkWorkout('2026-11-16', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    expect(buildWorkoutInsights(s).find((i) => i.id === 'mev-streak')?.title).toContain('3 нед. подряд');
  });

  it('видит перебор MRV несколько недель подряд', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 21 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 21 }]),
    ]);
    expect(buildWorkoutInsights(s).find((i) => i.id === 'mrv-streak')?.title).toContain('2 нед. подряд');
  });

  it('видит объём в норме, но собранный в одну тренировку в неделю', () => {
    const s = buildWorkoutSummary([
      // Грудь — 10 подходов за раз, раз в неделю: недельная сумма в норме,
      // но вся нагрузка в одном занятии.
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 10 }]),
      mkWorkout('2026-11-04', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 10 }]),
      mkWorkout('2026-11-11', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 }]),
    ]);
    const ins = buildWorkoutInsights(s);
    const split = ins.find((i) => i.id === 'split-volume');
    expect(split?.title).toContain('Грудь: 10 подходов за тренировку, 1×/нед');
    expect(split?.detail).toContain('в норме');
    expect(split?.detail).toContain('Две по 5');
  });

  it('видит мышцу, у которой объём собран в зоне 13+', () => {
    const s = buildWorkoutSummary([
      // 8 подходов на грудь, все по 15 повторов: по подходам объём есть,
      // но это выносливость, а не гипертрофия.
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 50, reps: 15, sets: 4 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 50, reps: 15, sets: 4 }]),
    ]);
    const ins = buildWorkoutInsights(s).find((i) => i.id === 'zone-endurance');
    expect(ins?.title).toBe('Грудь: 100% подходов в зоне 13+');
    expect(ins?.detail).toContain('8 из 8');
    // 8–12 повторов — целевая зона, подсказки нет.
    const normal = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 70, reps: 10, sets: 4 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 70, reps: 10, sets: 4 }]),
    ]);
    expect(buildWorkoutInsights(normal).some((i) => i.id === 'zone-endurance')).toBe(false);
  });

  it('не ругает частоту, когда мышца и так тренируется дважды в неделю', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 5 }]),
      mkWorkout('2026-11-04', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 5 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 5 }]),
      mkWorkout('2026-11-11', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 5 }]),
    ]);
    expect(buildWorkoutInsights(s).some((i) => i.id === 'split-volume')).toBe(false);
  });

  it('неделя отдыха сбрасывает серию', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
      mkWorkout('2026-11-16', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    expect(buildWorkoutInsights(s).some((i) => i.id === 'mev-streak')).toBe(false);
  });

  it('узнаёт разгрузку по сравнению с прошлым периодом', () => {
    const previous = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 6 },
      ]),
      mkWorkout('2026-11-04', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 6 },
      ]),
    ]);
    const current = buildWorkoutSummary([
      mkWorkout('2026-11-09', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 },
      ]),
      mkWorkout('2026-11-11', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 },
      ]),
    ]);
    const cmp = compareWorkoutSummaries(current, previous);
    const deload = buildWorkoutInsights(current, 'intermediate', cmp).find((i) => i.id === 'deload');
    expect(deload).toBeTruthy();
    expect(deload!.title).toContain('-50%');
    expect(deload!.title).toContain('2 мышц');
    expect(deload!.detail).toContain('Грудь');
  });

  it('сравнивает подходы по упражнениям, включая упражнения со своим весом', () => {
    const prev = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 5 },
        { name: 'Подтягивания', id: 'pullup', weight: 0, reps: 10, sets: 4 },
      ]),
    ]);
    const cur = buildWorkoutSummary([
      mkWorkout('2026-11-09', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Подтягивания', id: 'pullup', weight: 0, reps: 10, sets: 2 },
      ]),
    ]);
    const cmp = compareWorkoutSummaries(cur, prev);
    const bench = cmp.exercises.find((e) => e.name === 'Жим штанги лёжа')!;
    expect(bench.sets.previous).toBe(5);
    expect(bench.sets.current).toBe(3);
    expect(bench.sets.delta).toBe(-2);
    // Свой вес: e1RM не считается, но пропажа подходов всё равно видна.
    const pullup = cmp.exercises.find((e) => e.name === 'Подтягивания')!;
    expect(pullup.e1rm.current).toBe(0);
    expect(pullup.sets.delta).toBe(-2);
    const txt = buildWorkoutReportText(cur, { comparison: cmp, comparisonLabel: 'прошлой тренировкой' });
    expect(txt).toContain('Подходы по упражнениям:');
    expect(txt).toContain('Жим штанги лёжа: 5 → 3 подх. (-2)');
  });

  it('не называет разгрузкой падение объёма у одной мышцы', () => {
    const previous = buildWorkoutSummary([
      mkWorkout('2026-11-02', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 6 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 6 },
      ]),
    ]);
    const current = buildWorkoutSummary([
      mkWorkout('2026-11-09', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 6 },
      ]),
    ]);
    const cmp = compareWorkoutSummaries(current, previous);
    expect(buildWorkoutInsights(current, 'intermediate', cmp).some((i) => i.id === 'deload')).toBe(false);
  });

  it('без сравнения разгрузку не выдумывает', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    expect(buildWorkoutInsights(s).some((i) => i.id === 'deload')).toBe(false);
    expect(
      buildWorkoutInsights(s, 'intermediate', compareWorkoutSummaries(s, null)).some((i) => i.id === 'deload'),
    ).toBe(false);
  });
});

describe('workout-summary: прогрессия упражнений', () => {
  it('собирает e1RM по тренировкам и считает прирост', () => {
    const w1 = mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]);
    const w2 = mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 8, sets: 3 }]);
    const ex = buildWorkoutSummary([w1, w2]).exercises.find((e) => e.name === 'Жим штанги лёжа');
    expect(ex?.e1rmSeries).toEqual([101, 114]);
    expect(ex?.progressPct).toBe(12.9);
  });

  it('одна тренировка не выдаёт прирост', () => {
    const w = mkWorkout('2026-11-02', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5 }]);
    const ex = buildWorkoutSummary([w]).exercises[0];
    expect(ex.e1rmSeries).toHaveLength(1);
    expect(ex.progressPct).toBeNull();
  });

  it('упражнения без веса не попадают в серию e1RM', () => {
    const w = mkWorkout('2026-11-02', [{ name: 'Планка', id: 'plank', weight: 0, reps: 60, sets: 2 }]);
    const ex = buildWorkoutSummary([w]).exercises[0];
    expect(ex.e1rmSeries).toEqual([]);
    expect(ex.progressPct).toBeNull();
  });
});

describe('workout-summary: сравнение периодов', () => {
  const previous = buildWorkoutSummary([
    mkWorkout('2026-11-02', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
      { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 3 },
    ]),
  ]);
  const current = buildWorkoutSummary([
    mkWorkout('2026-11-09', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 8, sets: 3 },
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 2 },
    ]),
  ]);

  it('считает дельты объёма и движений', () => {
    const c = compareWorkoutSummaries(current, previous);
    expect(c.empty).toBe(false);
    expect(c.metrics.sets).toEqual({ current: 5, previous: 6, delta: -1, pct: -16.7 });
    expect(c.metrics.reps).toEqual({ current: 34, previous: 54, delta: -20, pct: -37 });
    expect(c.metrics.tonnage).toEqual({ current: 3160, previous: 3720, delta: -560, pct: -15.1 });
    expect(c.metrics.sessions).toEqual({ current: 1, previous: 1, delta: 0, pct: 0 });
  });

  it('видит пропавшие и новые мышцы', () => {
    const c = compareWorkoutSummaries(current, previous);
    const byMuscle = new Map(c.muscles.map((m) => [m.muscle, m]));
    expect(byMuscle.get('chest')?.sets.delta).toBe(0);
    expect(byMuscle.get('chest')?.tonnage).toEqual({ current: 2160, previous: 1920, delta: 240, pct: 12.5 });
    expect(byMuscle.get('back')?.sets).toEqual({ current: 0, previous: 3, delta: -3, pct: -100 });
    expect(byMuscle.get('quads')?.sets).toEqual({ current: 2, previous: 0, delta: 2, pct: null });
  });

  it('сравнивает лучший e1RM по упражнениям', () => {
    const c = compareWorkoutSummaries(current, previous);
    const bench = c.exercises.find((e) => e.name === 'Жим штанги лёжа');
    expect(bench?.e1rm).toEqual({ current: 114, previous: 101, delta: 13, pct: 12.9 });
    const squat = c.exercises.find((e) => e.name === 'Приседания со штангой');
    expect(squat?.e1rm).toEqual({ current: 117, previous: 0, delta: 117, pct: null });
  });

  it('без предыдущего периода помечает сравнение пустым', () => {
    const c = compareWorkoutSummaries(current, null);
    expect(c.empty).toBe(true);
    expect(c.metrics.tonnage).toEqual({ current: 3160, previous: 0, delta: 3160, pct: null });
    expect(c.muscles.every((m) => m.sets.previous === 0)).toBe(true);
  });

  it('сравнивает средний RIR, а без записи молчит', () => {
    const prev = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3, rir: 3 }]),
    ]);
    const cur = buildWorkoutSummary([
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3, rir: 1 }]),
    ]);
    const c = compareWorkoutSummaries(cur, prev);
    expect(c.metrics.rir).toEqual({ current: 1, previous: 3, delta: -2, pct: -66.7 });
    expect(compareWorkoutSummaries(cur, null).metrics.rir).toBeNull();
    expect(compareWorkoutSummaries(prev, prev).metrics.rir).toEqual({ current: 3, previous: 3, delta: 0, pct: 0 });
  });

  it('сравнивает интенсивность в процентных пунктах', () => {
    const prev = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    const cur = buildWorkoutSummary([
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 5, sets: 3 }]),
    ]);
    const c = compareWorkoutSummaries(cur, prev);
    // 90×5 при e1RM 105 — 85.7%; 80×8 при 101 — 79.2%.
    expect(c.metrics.intensity?.current).toBe(85.7);
    expect(c.metrics.intensity?.delta).toBe(6.5);
    // Относительный процент тут не нужен: это процентные пункты.
    expect(c.metrics.intensity?.pct).toBeNull();
    const txt = buildWorkoutReportText(cur, { comparison: c, comparisonLabel: 'прошлой тренировкой' });
    expect(txt).toContain('Интенсивность: 85.7% от e1RM, +6.5 п.п.');
    // Нет веса хоть в одном периоде — интенсивности не сравниваем.
    const bodyweight = buildWorkoutSummary([
      mkWorkout('2026-11-16', [{ name: 'Подтягивания', id: 'pullup', weight: 0, reps: 10, sets: 3 }]),
    ]);
    expect(compareWorkoutSummaries(bodyweight, prev).metrics.intensity).toBeNull();
  });

  it('сравнивает долю подходов в силовой зоне', () => {
    const prev = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 }]),
    ]);
    const cur = buildWorkoutSummary([
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    const c = compareWorkoutSummaries(cur, prev);
    expect(c.metrics.strengthShare).toEqual({ current: 0, previous: 100, delta: -100, pct: null });
    const txt = buildWorkoutReportText(cur, { comparison: c });
    expect(txt).toContain('Силовая работа: 0% подходов в 1–5, -100 п.п.');
    // И сразу объяснение, куда ушёл объём: подходов столько же, работа другая.
    expect(txt).toContain('Зона повторов: объём сместился в многоповторку (доля подходов 1–5 -100 п.п.)');
    // Без записанных повторов долю не выдумываем.
    const noReps = buildWorkoutSummary([
      mkWorkout('2026-11-16', [{ name: 'Планка', id: 'plank', weight: 0, reps: 0, sets: 2 }]),
    ]);
    expect(compareWorkoutSummaries(noReps, prev).metrics.strengthShare).toBeNull();
  });

  it('объясняет сдвиг зоны повторов, но молчит на шуме', () => {
    expect(zoneShiftNote(null)).toBeNull();
    // Меньше 10 п.п. — это разброс одной тренировки, а не смена работы.
    expect(zoneShiftNote({ current: 40, previous: 36, delta: 4, pct: null })).toBeNull();
    expect(zoneShiftNote({ current: 40, previous: 40, delta: 0, pct: null })).toBeNull();
    expect(zoneShiftNote({ current: 60, previous: 40, delta: 20, pct: null })).toBe(
      'объём сместился в силу (доля подходов 1–5 +20 п.п.)',
    );
    expect(zoneShiftNote({ current: 13.3, previous: 46.6, delta: -33.3, pct: null })).toBe(
      'объём сместился в многоповторку (доля подходов 1–5 -33.3 п.п.)',
    );
  });
});

describe('workout-summary: рекорды и подходы без веса', () => {
  const mkEx = (
    date: string,
    name: string,
    id: string,
    sets: Array<{ weight: number; reps: number }>,
  ): StrengthLogEntry => ({
    id: `${date}_${id}`,
    date,
    exerciseId: id,
    exerciseName: name,
    isCompound: true,
    weekNumber: 1,
    sets: sets.map((s) => ({ weight: s.weight, reps: s.reps, rir: 2, rpe: 7 })),
    totalVolume: sets.reduce((a, s) => a + s.weight * s.reps, 0),
    estimated1RM: 0,
  });
  const wrap = (date: string, exercises: StrengthLogEntry[]): WorkoutLog => ({
    id: `w_${date}`,
    date,
    duration: 60,
    exercises,
    overallRPE: 7,
    recoveryBefore: 4,
    split: 'FullBody',
  });

  it('первая тренировка периода — база, а не рекорд', () => {
    const s = buildWorkoutSummary([
      wrap('2026-11-02', [mkEx('2026-11-02', 'Жим штанги лёжа', 'bench_bar', [{ weight: 80, reps: 8 }])]),
    ]);
    expect(s.prs).toHaveLength(0);
    expect(s.totals.prs).toBe(0);
  });

  it('один рекорд на упражнение за тренировку, вес и повторы из одного подхода', () => {
    const s = buildWorkoutSummary([
      wrap('2026-11-02', [mkEx('2026-11-02', 'Жим штанги лёжа', 'bench_bar', [{ weight: 90, reps: 5 }])]),
      wrap('2026-11-09', [
        mkEx('2026-11-09', 'Жим штанги лёжа', 'bench_bar', [
          { weight: 100, reps: 3 },
          { weight: 70, reps: 12 },
          { weight: 60, reps: 15 },
        ]),
      ]),
    ]);
    expect(s.prs).toHaveLength(1);
    expect(s.prs[0]).toMatchObject({ weight: 100, reps: 3, e1rm: 110, deltaPct: 4.8 });
  });

  it('с внешней базой рекорд виден и на первой тренировке периода', () => {
    const baseline = [
      wrap('2026-10-26', [mkEx('2026-10-26', 'Жим штанги лёжа', 'bench_bar', [{ weight: 90, reps: 5 }])]),
    ];
    const s = buildWorkoutSummary(
      [wrap('2026-11-02', [mkEx('2026-11-02', 'Жим штанги лёжа', 'bench_bar', [{ weight: 100, reps: 3 }])])],
      baseline,
    );
    expect(s.prs).toHaveLength(1);
    expect(s.prs[0]).toMatchObject({ weight: 100, reps: 3, e1rm: 110, deltaPct: 4.8 });
  });

  it('вывод о рекордах называет упражнение и новый e1RM', () => {
    const s = buildWorkoutSummary([
      wrap('2026-11-02', [mkEx('2026-11-02', 'Жим штанги лёжа', 'bench_bar', [{ weight: 90, reps: 5 }])]),
      wrap('2026-11-09', [mkEx('2026-11-09', 'Жим штанги лёжа', 'bench_bar', [{ weight: 100, reps: 3 }])]),
    ]);
    const prs = buildWorkoutInsights(s).find((i) => i.id === 'prs');
    expect(prs?.title).toBe('Рекордов: 1');
    expect(prs?.detail).toContain('Жим штанги лёжа 110 кг');
  });

  it('подходы без веса считаются, но не дают тоннажа', () => {
    const s = buildWorkoutSummary([
      wrap('2026-11-02', [
        mkEx('2026-11-02', 'Подтягивания', 'pullup', [
          { weight: 0, reps: 10 },
          { weight: 0, reps: 8 },
        ]),
        mkEx('2026-11-02', 'Жим штанги лёжа', 'bench_bar', [
          { weight: 80, reps: 8 },
          { weight: 80, reps: 8 },
        ]),
      ]),
    ]);
    expect(s.totals.weightlessSets).toBe(2);
    expect(s.totals.tonnageKg).toBe(1280);
    expect(s.totals.sets).toBe(4);
    expect(s.exercises.find((e) => e.name === 'Подтягивания')?.weightlessSets).toBe(2);
    expect(s.exercises.find((e) => e.name === 'Подтягивания')?.tonnageKg).toBe(0);
  });
});

describe('workout-summary: что делать с объёмом мышцы', () => {
  const lm = (weeklySets: number, mev: number, mav: number, mrv: number, status: any) => ({
    weeklySets,
    mev,
    mav,
    mrv,
    status,
  });

  it('ниже MEV — говорит, сколько добавить', () => {
    const adv = volumeAdvice(lm(4, 8, 14, 20, 'below_mev'));
    expect(adv).toEqual(expect.objectContaining({ delta: 4, chip: '+4/нед до MEV' }));
    expect(adv!.hint).toContain('не хватает 4');
  });

  it('в норме — показывает запас до MRV', () => {
    const adv = volumeAdvice(lm(12, 8, 14, 20, 'optimal'));
    expect(adv).toEqual(expect.objectContaining({ delta: 8, chip: 'запас +8 до MRV' }));
  });

  it('близко к MRV — предупреждает, что дальше предел', () => {
    const adv = volumeAdvice(lm(19, 8, 14, 20, 'approaching_mrv'));
    expect(adv).toEqual(expect.objectContaining({ delta: 1, chip: '+1 до предела' }));
    expect(adv!.hint).toContain('близок к предельному');
  });

  it('выше MRV — говорит, сколько убрать', () => {
    const adv = volumeAdvice(lm(24, 8, 14, 20, 'exceeding_mrv'));
    expect(adv).toEqual(expect.objectContaining({ delta: -4, chip: '−4/нед' }));
    expect(adv!.hint).toContain('уберите');
  });

  it('ниже MEV не выдаёт нулевую правку', () => {
    // 7.6 округляется до 8 = MEV, но статус ещё below_mev — совет не должен стать «+0».
    expect(volumeAdvice(lm(7.6, 8, 14, 20, 'below_mev'))?.delta).toBe(1);
  });

  it('без ориентиров молчит', () => {
    expect(volumeAdvice(null)).toBeNull();
    expect(volumeAdvice(lm(NaN, 8, 14, 20, 'optimal'))).toBeNull();
  });

  it('по одной тренировке не обещает «/нед»', () => {
    const below = volumeAdvice(lm(4, 8, 14, 20, 'below_mev'), false);
    expect(below).toEqual(expect.objectContaining({ delta: 4, chip: '+4 до MEV' }));
    expect(below!.hint).toContain('Показана одна тренировка');
    expect(volumeAdvice(lm(24, 8, 14, 20, 'exceeding_mrv'), false)?.chip).toBe('−4');
    expect(volumeAdvice(lm(12, 8, 14, 20, 'optimal'), false)?.chip).toBe('запас +8 до MRV');
  });
});

describe('workout-summary: план против факта', () => {
  const actual = () =>
    buildWorkoutSummary([
      mkWorkout('2026-11-03', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 },
        { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 1 },
      ]),
    ]);

  it('совпадение с планом — всё «по плану»', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
        { name: 'Приседания со штангой', sets: [{ weight: 100, reps: 5 }] },
      ],
      actual(),
    );
    expect(pva.rows.every((r) => r.status === 'done')).toBe(true);
    expect(pva.setsPct).toBe(100);
    expect(pva.tonnagePct).toBe(100);
    expect(pva.plannedSets).toBe(3);
    expect(pva.actualSets).toBe(3);
    expect(pva.empty).toBe(false);
  });

  it('недобор подходов — «не добито» и минус в дельте', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
      ],
      actual(),
    );
    const row = pva.rows.find((r) => r.name === 'Жим штанги лёжа')!;
    expect(row.status).toBe('under');
    expect(row.setsDelta).toBe(-1);
    expect(row.setsPct).toBe(66.7);
  });

  it('упражнение из плана не сделано — «пропущено» и в списке', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'Тяга штанги в наклоне',
          sets: [
            { weight: 60, reps: 10 },
            { weight: 60, reps: 10 },
          ],
        },
      ],
      actual(),
    );
    expect(pva.skipped).toEqual(['Тяга штанги в наклоне']);
    const row = pva.rows[0];
    expect(row.status).toBe('skipped');
    expect(row.actualSets).toBe(0);
    expect(row.setsPct).toBe(0);
    expect(row.actualTonnageKg).toBe(0);
  });

  it('лишнее упражнение — «не по плану», выполнение выше 100%', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
      ],
      actual(),
    );
    expect(pva.unplanned).toEqual(['Приседания со штангой']);
    expect(pva.rows.find((r) => r.name === 'Приседания со штангой')?.setsPct).toBeNull();
    expect(pva.plannedSets).toBe(2);
    expect(pva.actualSets).toBe(3);
    expect(pva.setsPct).toBe(150);
  });

  it('склеивает названия по регистру и ё/е', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'жим штанги лежа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
        { name: 'приседания со штангой', sets: [{ weight: 100, reps: 5 }] },
      ],
      actual(),
    );
    expect(pva.unplanned).toEqual([]);
    const row = pva.rows[0];
    expect(row.status).toBe('done');
    expect(row.name).toBe('жим штанги лежа');
    expect(row.actualSets).toBe(2);
    expect(pva.skipped).toEqual([]);
  });

  it('без плана молчит и не выдумывает проценты', () => {
    const pva = comparePlanVsActual(null, actual());
    expect(pva.empty).toBe(true);
    expect(pva.rows.every((r) => r.status === 'unplanned')).toBe(true);
    expect(pva.setsPct).toBeNull();
    expect(pva.tonnagePct).toBeNull();
    expect(comparePlanVsActual([], actual()).plannedSets).toBe(0);
  });

  it('недобор плана попадает в выводы', () => {
    const summary = actual();
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
        { name: 'Тяга штанги в наклоне', sets: [{ weight: 60, reps: 10 }] },
      ],
      summary,
    );
    const gap = buildWorkoutInsights(summary, 'intermediate', null, pva).find((i) => i.id === 'plan-gap');
    expect(gap).toBeTruthy();
    expect(gap!.title).toContain('75%');
    expect(gap!.detail).toContain('не добито: Жим штанги лёжа 2/3');
    expect(gap!.detail).toContain('пропущено: Тяга штанги в наклоне');
    expect(gap!.detail).toContain(
      `слабее всего — ${resolveExerciseMeta({ name: 'Тяга штанги в наклоне' }).patternLabel} 0/1`,
    );
  });

  it('план и рекорды не вытесняются балансовыми выводами', () => {
    // Три недели, рост веса — рекорды; план недобран; «жимы/тяги» и MEV
    // дают ещё 5 выводов. Раньше план и PR обрезались седьмым слотом.
    const summary = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 85, reps: 8, sets: 4 }]),
      mkWorkout('2026-11-16', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 8, sets: 6 }]),
    ]);
    const pva = comparePlanVsActual(
      [{ name: 'Жим штанги лёжа', sets: Array.from({ length: 20 }, () => ({ weight: 90, reps: 8 })) }],
      summary,
    );
    const ins = buildWorkoutInsights(summary, 'intermediate', null, pva);
    expect(ins).toHaveLength(7);
    expect(ins.some((i) => i.id === 'plan-gap')).toBe(true);
    expect(ins.some((i) => i.id === 'prs')).toBe(true);
    // Важное — первым, общий баланс жимов и тяг уступает место новостям.
    expect(ins[0].id).toBe('plan-gap');
  });

  it('сворачивает план по движениям', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
        {
          name: 'Приседания со штангой',
          sets: [
            { weight: 100, reps: 5 },
            { weight: 100, reps: 5 },
          ],
        },
        {
          name: 'Тяга штанги в наклоне',
          sets: [
            { weight: 60, reps: 10 },
            { weight: 60, reps: 10 },
          ],
        },
      ],
      actual(),
    );
    // Факт: жим 2 подх, присед 1 подх, тяги не было.
    const bench = resolveExerciseMeta({ name: 'Жим штанги лёжа' }).pattern;
    const squat = resolveExerciseMeta({ name: 'Приседания со штангой' }).pattern;
    const row = resolveExerciseMeta({ name: 'Тяга штанги в наклоне' }).pattern;
    expect(pva.patterns.find((p) => p.pattern === bench)).toMatchObject({
      plannedSets: 3,
      actualSets: 2,
      setsDelta: -1,
      setsPct: 66.7,
    });
    expect(pva.patterns.find((p) => p.pattern === squat)).toMatchObject({
      plannedSets: 2,
      actualSets: 1,
      setsDelta: -1,
      setsPct: 50,
    });
    // Движение в плане без факта: доля 0%, а не null — план был.
    expect(pva.patterns.find((p) => p.pattern === row)).toMatchObject({ plannedSets: 2, actualSets: 0, setsPct: 0 });
    // Сортировка: сначала то, что планировали больше.
    expect(pva.patterns[0].pattern).toBe(bench);
  });

  it('сворачивает план по мышцам: грудь набрана жимом и разводкой', () => {
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
        {
          name: 'Разводка гантелями',
          sets: [
            { weight: 14, reps: 12 },
            { weight: 14, reps: 12 },
          ],
        },
        {
          name: 'Приседания со штангой',
          sets: [
            { weight: 100, reps: 5 },
            { weight: 100, reps: 5 },
          ],
        },
      ],
      actual(),
    );
    // Факт: жим 2 подх, присед 1 подх. Два упражнения на грудь дают одну строку.
    expect(pva.muscles.find((m) => m.muscle === 'chest')).toMatchObject({
      plannedSets: 5,
      actualSets: 2,
      setsDelta: -3,
      setsPct: 40,
    });
    expect(pva.muscles.find((m) => m.muscle === 'quads')).toMatchObject({
      plannedSets: 2,
      actualSets: 1,
      setsDelta: -1,
      setsPct: 50,
    });
    // Сортировка: сначала мышца с большим планом.
    expect(pva.muscles[0].muscle).toBe('chest');
    expect(pva.muscles[0].label).toBe('Грудь');
  });

  it('лишнее упражнение даёт движение «не по плану» с null-долей', () => {
    const squat = resolveExerciseMeta({ name: 'Приседания со штангой' }).pattern;
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
      ],
      actual(),
    );
    const row = pva.patterns.find((p) => p.pattern === squat)!;
    expect(row).toMatchObject({ plannedSets: 0, actualSets: 1, setsDelta: 1, setsPct: null });
    // Сортировка: сначала то, что планировали больше.
    expect(pva.patterns[0].pattern).toBe(resolveExerciseMeta({ name: 'Жим штанги лёжа' }).pattern);
  });

  it('выполненный план вывод не создаёт', () => {
    const summary = actual();
    const pva = comparePlanVsActual(
      [
        {
          name: 'Жим штанги лёжа',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
        { name: 'Приседания со штангой', sets: [{ weight: 100, reps: 5 }] },
      ],
      summary,
    );
    expect(pva.setsPct).toBe(100);
    expect(buildWorkoutInsights(summary, 'intermediate', null, pva).some((i) => i.id === 'plan-gap')).toBe(false);
    expect(buildWorkoutInsights(summary).some((i) => i.id === 'plan-gap')).toBe(false);
  });
});

describe('workout-summary: план недели (микроцикл) против журнала', () => {
  const plan = [
    {
      label: 'Верх',
      exercises: [
        { name: 'Жим штанги лёжа', targetSets: 4 },
        { name: 'Тяга верхнего блока', targetSets: [{}, {}, {}] },
      ],
    },
    {
      label: 'Низ',
      exercises: [{ name: 'Приседания со штангой', targetSets: 4 }],
    },
  ];

  it('складывает подходы плана по мышцам и сравнивает с фактом', () => {
    const week = [
      mkWorkout('2026-11-03', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 2 },
      ]),
    ];
    const wp = compareWeekPlanVsActual(plan, week);
    expect(wp.plannedSets).toBe(11);
    expect(wp.actualSets).toBe(5);
    expect(wp.setsPct).toBe(45.5);
    expect(wp.plannedDays).toBe(2);
    expect(wp.actualSessions).toBe(1);
    expect(wp.empty).toBe(false);
    // Числом плана тоже можно: массив подходов и их количество — одно и то же.
    const chest = wp.rows.find((r) => r.muscle === 'chest')!;
    expect(chest).toMatchObject({ plannedSets: 4, actualSets: 3, setsDelta: -1, setsPct: 75 });
    const back = wp.rows.find((r) => r.muscle === 'back')!;
    expect(back).toMatchObject({ plannedSets: 3, actualSets: 2, setsPct: 66.7 });
  });

  it('запланированное без факта — ноль, а не «нет данных»', () => {
    const wp = compareWeekPlanVsActual(plan, []);
    const squat = wp.rows.find((r) => r.muscle === 'quads')!;
    expect(squat.plannedSets).toBe(4);
    expect(squat.actualSets).toBe(0);
    expect(squat.setsPct).toBe(0);
    expect(wp.actualSessions).toBe(0);
    expect(wp.rows.every((r) => r.actualSets === 0)).toBe(true);
  });

  it('без плана блок пуст, а сделанное сверх плана даёт null-долю', () => {
    const week = [
      mkWorkout('2026-11-03', [{ name: 'Подъём штанги на бицепс', id: 'curl_bar', weight: 30, reps: 12, sets: 2 }]),
    ];
    expect(compareWeekPlanVsActual(null, week).empty).toBe(true);
    expect(compareWeekPlanVsActual([], week).setsPct).toBeNull();
    const wp = compareWeekPlanVsActual(plan, week);
    const extra = wp.rows.find((r) => r.muscle === 'biceps')!;
    expect(extra).toMatchObject({ plannedSets: 0, actualSets: 2, setsDelta: 2, setsPct: null });
  });

  it('говорит, сколько осталось, не называя это провалом', () => {
    const week = [
      mkWorkout('2026-11-03', [
        { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
        { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 2 },
      ]),
    ];
    const summary = buildWorkoutSummary(week);
    const wp = compareWeekPlanVsActual(plan, week);
    const ins = buildWorkoutInsights(summary, 'intermediate', null, null, wp).find((i) => i.id === 'week-plan')!;
    expect(ins.title).toContain('5 из 11 подходов (45.5%)');
    expect(ins.detail).toContain('Осталось 6 подх');
    expect(ins.tone).toBe('info');
    // В копируемом отчёте — та же сверка по мышцам.
    const txt = buildWorkoutReportText(summary, { weekPlan: wp });
    expect(txt).toContain('План недели: 5 из 11 подх (45.5%)');
    expect(txt).toContain('план 4 → факт 3');
  });
});

describe('workout-summary: следующая сессия', () => {
  it('даёт тот же вес и +1 повтор для растущего упражнения', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-10', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    const plan = buildNextSessionPlan(s);
    expect(plan[0]).toMatchObject({ name: 'Жим штанги лёжа', kind: 'reps', from: '80×8', to: '80×9' });
    const txt = buildWorkoutReportText(s, { next: true });
    expect(txt).toContain('Следующая сессия:');
    expect(txt).toContain('Жим штанги лёжа: 80×8 → 80×9 (тот же вес, +1 повтор)');
    // Без флага блок не добавляется: его включает выбор блоков.
    expect(buildWorkoutReportText(s)).not.toContain('Следующая сессия');
  });

  it('на верху диапазона добавляет 2.5 кг и снимает два повтора', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-10', [{ name: 'Приседания со штангой', id: 'squat', weight: 50, reps: 12, sets: 3 }]),
    ]);
    expect(buildNextSessionPlan(s)[0]).toMatchObject({ kind: 'weight', from: '50×12', to: '52.5×10' });
  });

  it('работает со своим весом: +1 повтор вместо блина', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-10', [{ name: 'Подтягивания', id: 'pullup', weight: 0, reps: 10, sets: 3 }]),
    ]);
    expect(buildNextSessionPlan(s)[0]).toMatchObject({ kind: 'reps', from: '×10', to: '×11' });
  });

  it('стоящее на месте упражнение получает разгрузку, а не +1 повтор', () => {
    const weeks = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map((d) =>
      mkWorkout(d, [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    );
    const s = buildWorkoutSummary(weeks);
    const item = buildNextSessionPlan(s)[0];
    expect(item.kind).toBe('deload');
    expect(item.from).toBe('80×8');
    // 90% от 80 = 72 → до блина 2.5 кг это 72.5.
    expect(item.to).toBe('72.5×8');
    expect(item.note).toContain('не растёт 4 тренировок');
  });

  it('высокий RPE даёт разгрузку даже без истории плато', () => {
    const w = mkWorkout('2026-11-10', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]);
    w.exercises[0].sets = w.exercises[0].sets.map((st) => ({ ...st, rpe: 9.5 }));
    const item = buildNextSessionPlan(buildWorkoutSummary([w]))[0];
    expect(item).toMatchObject({ kind: 'deload', from: '80×8', to: '72.5×8' });
    expect(item.note).toContain('RPE 9.5');
  });

  it('считает цель от лучшего подхода по e1RM, а не от максимумов по отдельности', () => {
    const w = mkWorkout('2026-11-12', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 100, reps: 3, sets: 1 }]);
    // 100×3 (e1RM 110) и 95×8 (e1RM 120): лучший подход — 95×8.
    w.exercises[0].sets = [
      { weight: 100, reps: 3, rir: 2, rpe: 8 },
      { weight: 95, reps: 8, rir: 2, rpe: 8 },
    ];
    const s = buildWorkoutSummary([w]);
    const bench = s.exercises[0];
    expect(bench.bestWeight).toBe(100);
    expect(bench.bestReps).toBe(8);
    expect(bench.bestE1RM).toBe(120);
    expect(bench.topSetWeight).toBe(95);
    expect(bench.topSetReps).toBe(8);
    expect(buildNextSessionPlan(s)[0]).toMatchObject({ from: '95×8', to: '95×9' });
    expect(buildWorkoutReportText(s)).toContain('лучший 95×8 (e1RM 120)');
  });

  it('молчит, когда в журнале нет повторов', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-10', [{ name: 'Планка', id: 'plank', weight: 0, reps: 0, sets: 2 }]),
    ]);
    expect(buildNextSessionPlan(s)).toEqual([]);
  });
});

describe('workout-summary: текст отчёта для копирования', () => {
  const wk = () =>
    mkWorkout('2026-11-03', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
      { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 3 },
    ]);

  it('собирает тот же отчёт, что на экране', () => {
    const txt = buildWorkoutReportText(buildWorkoutSummary([wk()]));
    expect(txt.startsWith('📊 Отчёт: ')).toBe(true);
    expect(txt).toContain('По мышцам:');
    expect(txt).toContain('Грудь');
    expect(txt).toMatch(/Грудь: 3 подх · .*· доля [\d.]+% тоннажа · 50% подходов/);
    expect(txt).toContain('По упражнениям:');
    expect(txt).toContain('Жим штанги лёжа: 3×8');
    expect(txt).toContain('Движения:');
  });

  it('пишет тренд движения по неделям', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]),
      mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 4 }]),
    ]);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('Движения:');
    expect(txt).toContain('100% подходов · e1RM 101');
    expect(txt).toContain('(+100% к первой неделе)');
    // Недельная динамика в тексте: КПШ и тоннаж по неделям.
    expect(txt).toContain('По неделям:');
    expect(txt).toContain('КПШ 16');
    expect(txt).toContain('КПШ 32');
    // Плотность недели: 1280 кг / 60 мин = 21, 2560 кг / 60 мин = 43.
    expect(txt).toContain('60 мин');
    expect(txt).toContain('21 кг/мин');
    expect(txt).toContain('43 кг/мин');
    // Зона недели: обе недели на 8 повторов — гипертрофия целиком.
    expect(txt).toContain('зона 6–12 100%');
  });

  it('своя шапка и хвост обрамляют отчёт', () => {
    const txt = buildWorkoutReportText(buildWorkoutSummary([wk()]), {
      header: '🏋️ Тренировка: FullBody — 2026-11-03',
      footer: ['📈 Следующая сессия:', '  Жим штанги лёжа → 82.5кг×8'],
    });
    expect(txt.split('\n')[0]).toBe('🏋️ Тренировка: FullBody — 2026-11-03');
    expect(txt).toContain('📈 Следующая сессия:');
    expect(txt.trimEnd().endsWith('Жим штанги лёжа → 82.5кг×8')).toBe(true);
  });

  it('план и подходы попадают в текст', () => {
    const s = buildWorkoutSummary([wk()]);
    const pva = comparePlanVsActual(
      [{ name: 'Жим штанги лёжа', sets: Array.from({ length: 4 }, () => ({ weight: 80, reps: 8 })) }],
      s,
    );
    const txt = buildWorkoutReportText(s, { plan: pva, details: buildSetDetails([wk()]) });
    expect(txt).toContain('План: 4 подх · факт: 6 подх (150%)');
    expect(txt).toContain('Жим штанги лёжа: план 4 → факт 3 (не добито)');
    expect(txt).toContain('Тяга верхнего блока: план 0 → факт 3 (не по плану)');
    expect(txt).toContain('  По движениям:');
    expect(txt).toContain(': 0 → 3 подх (не по плану)');
    // Те же строки по мышцам: план на грудь недобран, спина сделана сверх плана.
    expect(txt).toContain('  По мышцам:');
    expect(txt).toContain('Грудь: 4 → 3 подх (75%)');
    expect(txt).toContain('Спина: 0 → 3 подх (не по плану)');
    expect(txt).toContain('Подходы:');
    expect(txt).toContain('80×8@2');
  });

  it('перечисляет тренировки периода с неделей мезоцикла', () => {
    const s = buildWorkoutSummary([
      mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
      mkWorkout('2026-11-09', [{ name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 3 }]),
    ]);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('По тренировкам:');
    expect(txt).toContain('2026-11-09 · нед. 1 · FullBody');
    // Свежие тренировки первыми, как в карточке.
    expect(txt.indexOf('2026-11-09')).toBeLessThan(txt.indexOf('2026-11-02'));
    expect(txt).toContain('КПШ 24');
  });

  it('сравнение называет период и показывает движения и e1RM', () => {
    const prev = mkWorkout('2026-10-27', [
      { name: 'Приседания со штангой', id: 'squat', weight: 100, reps: 5, sets: 2 },
    ]);
    const cur = mkWorkout('2026-11-03', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]);
    const s = buildWorkoutSummary([cur]);
    const cmp = compareWorkoutSummaries(s, buildWorkoutSummary([prev]));
    const txt = buildWorkoutReportText(s, { comparison: cmp, comparisonLabel: 'прошлой тренировкой' });
    expect(txt).toContain('Сравнение с прошлой тренировкой:');
    // Сводка изменений: выросло / просело / без изменений.
    expect(txt).toContain('Подходы по мышцам: выросло 1, просело 1, без изменений 0');
    // Та же сводка по движениям: видно, что выпал присед и пришёл жим.
    expect(txt).toContain('Подходы по движениям: выросло 1, просело 1, без изменений 0');
    expect(txt).toContain('  Мышцы:');
    expect(txt).toContain('  Движения:');
    expect(txt).toContain('  e1RM по упражнениям:');
    expect(txt).toContain('Жим штанги лёжа: новое · ');
  });
});

describe('workout-summary: пустые данные, единицы и выбор блоков', () => {
  const wk = () =>
    mkWorkout('2026-11-03', [
      { name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 },
      { name: 'Тяга верхнего блока', id: 'pulldown', weight: 60, reps: 10, sets: 3 },
    ]);

  it('контракт текста: шапка, итоги и никаких NaN', () => {
    const txt = buildWorkoutReportText(buildWorkoutSummary([wk()]));
    expect(txt.split('\n')[0]).toMatch(/^📊 Отчёт: /);
    expect(txt).toContain('Тренировок: 1 · подходов: 6 · повторов: 54');
    expect(txt).toContain('Тоннаж: 3.7 т · время: 60 мин · плотность: 62 кг/мин');
    expect(txt).not.toMatch(/NaN|Infinity|undefined|null/);
  });

  it('собирает текст только из выбранных блоков', () => {
    const txt = buildWorkoutReportText(buildWorkoutSummary([wk()]), { blocks: ['exercises'] });
    expect(txt).toContain('По упражнениям:');
    // Выключенные блоки не протекают ни заголовком, ни данными.
    expect(txt).not.toContain('Тренировок:');
    expect(txt).not.toContain('По мышцам:');
    expect(txt).not.toContain('Движения:');
    expect(txt).not.toContain('Зоны повторов:');
  });

  it('без блока «Общее» не печатает итоги', () => {
    const txt = buildWorkoutReportText(buildWorkoutSummary([wk()]), { blocks: ['muscles'] });
    expect(txt).toContain('По мышцам:');
    expect(txt).not.toContain('Тренировок:');
    expect(txt).not.toContain('Тоннаж:');
  });

  it('сессия без внешнего веса не даёт NaN и не выдумывает e1RM', () => {
    const bw = mkWorkout('2026-11-18', [{ name: 'Подтягивания', id: 'pullup', weight: 0, reps: 10, sets: 2 }], 0);
    const s = buildWorkoutSummary([bw]);
    expect(s.totals.tonnageKg).toBe(0);
    expect(s.totals.densityKgPerMin).toBe(0);
    expect(s.totals.avgLoadKg).toBe(0);
    expect(s.totals.avgIntensityPct).toBeNull();
    expect(s.prs).toEqual([]);
    expect(s.exercises[0].bestE1RM).toBe(0);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('Тоннаж: 0 кг · время не записано');
    expect(txt).toContain('×10');
    expect(txt).not.toContain('e1RM 0');
    expect(txt).not.toMatch(/NaN|Infinity/);
    // Сравнение с такой же сессией: дельты нулевые, а не NaN.
    const cmp = compareWorkoutSummaries(s, buildWorkoutSummary([bw]));
    expect(cmp.metrics.tonnage.delta).toBe(0);
    expect(cmp.metrics.density.delta).toBe(0);
    expect(JSON.stringify(cmp)).not.toMatch(/NaN|Infinity/);
  });

  it('нулевая длительность не даёт плотность NaN', () => {
    const noTime = mkWorkout(
      '2026-11-18',
      [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }],
      0,
    );
    const s = buildWorkoutSummary([noTime]);
    expect(s.totals.durationMin).toBe(0);
    expect(s.totals.densityKgPerMin).toBe(0);
    expect(s.sessions[0].density).toBe(0);
    expect(s.weeks[0].densityKgPerMin).toBe(0);
    const txt = buildWorkoutReportText(s);
    expect(txt).toContain('время не записано');
    expect(txt).not.toMatch(/NaN|Infinity/);
  });

  it('спад тоннажа в сравнении тоже в тоннах, а не в килограммах', () => {
    const now = buildWorkoutSummary([
      mkWorkout('2026-11-10', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 1 }]),
    ]);
    const prev = buildWorkoutSummary([
      mkWorkout('2026-11-03', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 3 }]),
    ]);
    const txt = buildWorkoutReportText(now, { comparison: compareWorkoutSummaries(now, prev) });
    expect(txt).toContain('-1.3 т');
    expect(txt).not.toMatch(/-1[\s\u00a0]?280/);
  });
});

describe('workout-summary: единицы профиля в копируемом тексте', () => {
  const fixture = () => {
    const prev = buildWorkoutSummary([
      mkWorkout('2026-10-26', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]),
    ]);
    const w1 = mkWorkout('2026-11-02', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 80, reps: 8, sets: 2 }]);
    const w2 = mkWorkout('2026-11-09', [{ name: 'Жим штанги лёжа', id: 'bench_bar', weight: 90, reps: 8, sets: 4 }]);
    const cur = buildWorkoutSummary([w1, w2]);
    const nextPlan = buildNextSessionPlan(cur);
    const opts = {
      level: 'intermediate',
      comparison: compareWorkoutSummaries(cur, prev),
      comparisonLabel: 'прошлой тренировкой',
      plan: comparePlanVsActual(
        [
          {
            name: 'Жим штанги лёжа',
            sets: [
              { weight: 90, reps: 8 },
              { weight: 90, reps: 8 },
            ],
          },
        ],
        cur,
      ),
      details: buildSetDetails([w1, w2]),
      next: true,
      header: '📊 Отчёт: единицы',
      footer: ['📈 Следующая сессия:', `  Жим штанги лёжа: ${nextPlan[0].from} → ${nextPlan[0].to} (e1RM 114 кг)`],
    };
    return { cur, opts };
  };

  it('metric: явный параметр и дефолт дают байт-в-байт прежний текст', () => {
    const { cur, opts } = fixture();
    const base = buildWorkoutReportText(cur, opts);
    const explicit = buildWorkoutReportText(cur, opts, 'metric');
    expect(explicit).toBe(base);
    expect(base).toContain('Тоннаж: 4.2 т · время: 120 мин · плотность: 34.7 кг/мин');
    expect(base).toContain('лучший 90×8 (e1RM 114)');
    expect(base).toContain('e1RM 114 (+12.9% к первой неделе)');
    expect(base).toContain('Жим штанги лёжа: 101 → 114 кг (+13)');
    expect(base).toContain('90×8@2');
    expect(base).toContain('Жим штанги лёжа: 90×8 → 90×9 (тот же вес, +1 повтор)');
    expect(base).toContain('  Жим штанги лёжа: 90×8 → 90×9 (e1RM 114 кг)');
    expect(base).not.toContain('lb');
  });

  it('imperial: тоннаж, плотность, веса, e1RM, подходы, сравнение, план и футер — в lb без «кг»', () => {
    const { cur, opts } = fixture();
    expect(cur.totals.tonnageKg).toBe(4160);
    const txt = buildWorkoutReportText(cur, opts, 'imperial');
    expect(txt.split('\n')[0]).toBe('📊 Отчёт: единицы');
    expect(txt).toContain('Тоннаж: 9 171 lb · время: 120 мин · плотность: 76.5 lb/мин');
    expect(txt).toContain('лучший 198.4×8 (e1RM 251.3 lb)');
    expect(txt).toContain('e1RM 251.3 lb (+12.9% к первой неделе)');
    // По неделям: 1280 кг → 2 822 lb, плотность 21.3 кг/мин → 47 lb/мин.
    expect(txt).toContain('2 822 lb · 47 lb/мин');
    // 2880 кг → 6 349 lb, плотность 48 кг/мин → 105.8 lb/мин.
    expect(txt).toContain('6 349 lb · 105.8 lb/мин');
    expect(txt).toContain('По тренировкам:');
    expect(txt).toMatch(/План: .* lb → .* lb/);
    // Выводы движка (плотность и рекорд) тоже переведены.
    expect(txt).toContain('Высокая плотность: 76.5 lb/мин');
    expect(txt).toContain('Жим штанги лёжа 251.3 lb');
    // Сравнение: 4160 кг → 9 171 lb, дельта 2880 кг → +6 349 lb.
    expect(txt).toContain('Тоннаж: 9 171 lb, +6 349 lb (+225%)');
    expect(txt).toContain('Жим штанги лёжа: 222.7 lb → 251.3 lb (+28.7 lb)');
    // Подходы: 80 кг → 176.4 lb, 90 кг → 198.4 lb.
    expect(txt).toContain('176.4×8@2');
    expect(txt).toContain('198.4×8@2');
    expect(txt).toContain('Жим штанги лёжа: 198.4×8 → 198.4×9 (тот же вес, +1 повтор)');
    expect(txt).toContain('  Жим штанги лёжа: 198.4×8 → 198.4×9 (e1RM 251.3 lb)');
    expect(txt).not.toContain('кг');
    expect(txt).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('imperial: пустой отчёт остаётся честным и не выдумывает lb', () => {
    const empty = buildWorkoutSummary([]);
    const txt = buildWorkoutReportText(empty, {}, 'imperial');
    expect(txt).toContain('Тоннаж: 0 lb');
    expect(txt).not.toMatch(/NaN|Infinity|undefined/);
    expect(txt).not.toContain('кг');
  });
});
