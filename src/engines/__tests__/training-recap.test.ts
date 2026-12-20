import { describe, it, expect } from 'vitest';
import {
  buildMonthlyRecap,
  buildRecapSlides,
  buildYearInReview,
  type MonthlyRecap,
  type RecapSlide,
  type YearInReview,
} from '../training-recap.engine';
import type { StrengthLogEntry, WorkoutLog } from '../../core/types';

interface ExSpec {
  name: string;
  exerciseId?: string;
  sets: Array<{ weight: number; reps: number; rir?: number }>;
}

function mkWorkout(date: string, opts?: { duration?: number; exercises?: ExSpec[] }): WorkoutLog {
  const exercises: StrengthLogEntry[] = (
    opts?.exercises || [{ name: 'Жим штанги лёжа', exerciseId: 'bench', sets: [{ weight: 80, reps: 5, rir: 2 }] }]
  ).map((ex, i) => {
    const sets = ex.sets.map((s) => ({ weight: s.weight, reps: s.reps, rir: s.rir ?? 2 }));
    return {
      id: `${date}_${i}`,
      date,
      exerciseId: ex.exerciseId || ex.name,
      exerciseName: ex.name,
      sets,
      totalVolume: sets.reduce((acc, s) => acc + s.weight * s.reps, 0),
      estimated1RM: Math.max(0, ...sets.map((s) => s.weight * (1 + s.reps / 30))),
      isCompound: true,
    };
  });
  return {
    id: date,
    date,
    duration: opts?.duration ?? 60,
    exercises,
    overallRPE: 8,
    recoveryBefore: 8,
    split: 'Тренировка',
  };
}

function assertSlidesClean(slides: RecapSlide[]): void {
  expect(Array.isArray(slides)).toBe(true);
  expect(slides.length).toBeGreaterThan(0);
  for (const s of slides) {
    expect(s.id.trim().length).toBeGreaterThan(0);
    expect(s.kicker.trim().length).toBeGreaterThan(0);
    expect(s.title.trim().length).toBeGreaterThan(0);
    if (s.value !== undefined) {
      expect(typeof s.value).toBe('string');
      expect(s.value.trim().length).toBeGreaterThan(0);
    }
    if (s.sub !== undefined) {
      expect(s.sub.trim().length).toBeGreaterThan(0);
    }
    for (const row of s.rows || []) {
      expect(row.label.trim().length).toBeGreaterThan(0);
      expect(typeof row.value).toBe('string');
      expect(row.value.trim().length).toBeGreaterThan(0);
    }
    const serialized = JSON.stringify(s);
    expect(serialized).not.toMatch(/NaN|undefined|Infinity/);
  }
}

const OCT_WORKOUTS: WorkoutLog[] = [
  // Прошлый месяц — база для PR и дельт (только жим 80×5 = 400 кг).
  mkWorkout('2026-09-10', {
    duration: 50,
    exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 80, reps: 5 }] }],
  }),
  // Неделя 5 окт: жим 85×5 + 80×8 (лучший e1RM 101, PR к 93 из сентября), присед 100×5.
  mkWorkout('2026-10-06', {
    duration: 60,
    exercises: [
      {
        name: 'Жим штанги лёжа',
        sets: [
          { weight: 85, reps: 5 },
          { weight: 80, reps: 8 },
        ],
      },
      { name: 'Приседания со штангой', sets: [{ weight: 100, reps: 5 }] },
    ],
  }),
  // Неделя 12 окт: жим 90×3 (e1RM 99 < 101 — не PR), подтягивания своим весом, длительность не записана.
  mkWorkout('2026-10-13', {
    duration: 0,
    exercises: [
      { name: 'Жим штанги лёжа', sets: [{ weight: 90, reps: 3 }] },
      { name: 'Подтягивания', sets: [{ weight: 0, reps: 10 }] },
    ],
  }),
  // Неделя 19 окт: только подтягивания, 30 мин.
  mkWorkout('2026-10-21', {
    duration: 30,
    exercises: [{ name: 'Подтягивания', sets: [{ weight: 0, reps: 8 }] }],
  }),
];

describe('training-recap.engine — месячный отчёт', () => {
  it('считает реальные тоннаж/подходы/время, топ-упражнение, мышцы, PR, прошлый месяц и дельты', () => {
    const recap = buildMonthlyRecap([mkWorkout('2026-11-05'), ...OCT_WORKOUTS], '2026-10', '2026-12-20');

    expect(recap.ym).toBe('2026-10');
    expect(recap.label).toBe('Октябрь 2026');
    expect(recap.from).toBe('2026-10-01');
    expect(recap.to).toBe('2026-10-31');
    expect(recap.hasData).toBe(true);

    expect(recap.workouts).toBe(3);
    expect(recap.sets).toBe(6);
    expect(recap.tonnageKg).toBe(1835);
    // Время — только измеренные duration > 0 (60 + 30), запись с duration 0 не считается.
    expect(recap.durationMin).toBe(90);

    expect(recap.topExercise).toEqual({
      name: 'Жим штанги лёжа',
      sets: 3,
      tonnageKg: 1335,
      bestE1RM: 101,
    });

    expect(recap.topMuscles.map((m) => [m.muscle, m.label, m.sets])).toEqual([
      ['chest', 'Грудь', 3],
      ['back', 'Спина', 2],
      ['quads', 'Квадрицепсы', 1],
    ]);

    expect(recap.prs).toHaveLength(1);
    expect(recap.prs[0]).toMatchObject({
      exercise: 'Жим штанги лёжа',
      weight: 80,
      reps: 8,
      e1rm: 101,
      date: '2026-10-06',
    });

    expect(recap.prev).toEqual({
      ym: '2026-09',
      label: 'Сентябрь 2026',
      workouts: 1,
      tonnageKg: 400,
      sets: 1,
    });
    expect(recap.deltas).toEqual({ workoutsPct: 200, tonnagePct: 358.8, setsPct: 500 });

    // Недели 5, 12, 19 октября подряд; неделя 26 октября пустая — серия 3.
    expect(recap.streakWeeks).toBe(3);
  });

  it('без базы и без длительности честно отдаёт null, а не нули/проценты', () => {
    const recap = buildMonthlyRecap(
      [
        mkWorkout('2026-05-15', {
          duration: 0,
          exercises: [{ name: 'Подтягивания', sets: [{ weight: 0, reps: 10 }] }],
        }),
      ],
      '2026-05',
      '2026-12-20',
    );

    expect(recap.label).toBe('Май 2026');
    expect(recap.hasData).toBe(true);
    expect(recap.workouts).toBe(1);
    expect(recap.sets).toBe(1);
    expect(recap.tonnageKg).toBe(0);
    expect(recap.durationMin).toBeNull();
    expect(recap.prev).toBeNull();
    expect(recap.deltas).toEqual({ workoutsPct: null, tonnagePct: null, setsPct: null });
    expect(recap.prs).toEqual([]);
    expect(recap.topExercise).toEqual({ name: 'Подтягивания', sets: 1, tonnageKg: 0, bestE1RM: 0 });
    expect(recap.topMuscles).toEqual([{ muscle: 'back', label: 'Спина', sets: 1 }]);
    assertSlidesClean(buildRecapSlides(recap, 'month'));
  });

  it('держит границу месяца по локальным датам и не роняет битые записи', () => {
    const workouts = [
      mkWorkout('2026-08-31', {
        duration: 0,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 50, reps: 5 }] }],
      }),
      mkWorkout('2026-10-01', {
        duration: 0,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 60, reps: 5 }] }],
      }),
      mkWorkout('2026-10-31', {
        duration: 0,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
      }),
      mkWorkout('2026-11-01', {
        duration: 0,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 80, reps: 5 }] }],
      }),
      null,
      undefined,
      { date: '2026-10-15', duration: -10, exercises: null },
      { date: '2026-13-99', duration: 60, exercises: [] },
      { date: 'не дата', duration: 60, exercises: [] },
    ] as unknown as WorkoutLog[];

    const recap = buildMonthlyRecap(workouts, '2026-10', '2026-12-20');
    expect(recap.workouts).toBe(3); // 01.10 + 15.10 (битые поля) + 31.10; 30.09 и 01.11 вне месяца, мусор отброшен
    expect(recap.sets).toBe(2);
    expect(recap.tonnageKg).toBe(60 * 5 + 70 * 5);
    // Отрицательная длительность не считается измеренной.
    expect(recap.durationMin).toBeNull();
    expect(recap.deltas.workoutsPct).toBeNull();

    // Невалидный ym не роняет: берётся текущий месяц из todayIso.
    const fallback = buildMonthlyRecap([], 'не-месяц', '2026-12-20');
    expect(fallback.ym).toBe('2026-12');
    expect(fallback.label).toBe('Декабрь 2026');
    expect(fallback.from).toBe('2026-12-01');
    expect(fallback.to).toBe('2026-12-31');
  });

  it('пустой месяц — hasData:false, без выдуманных значений и с честным слайдом', () => {
    const recap = buildMonthlyRecap([], '2026-12', '2026-12-20');
    expect(recap.hasData).toBe(false);
    expect(recap.workouts).toBe(0);
    expect(recap.sets).toBe(0);
    expect(recap.tonnageKg).toBe(0);
    expect(recap.durationMin).toBeNull();
    expect(recap.topExercise).toBeNull();
    expect(recap.topMuscles).toEqual([]);
    expect(recap.prs).toEqual([]);
    expect(recap.prev).toBeNull();
    expect(recap.deltas).toEqual({ workoutsPct: null, tonnagePct: null, setsPct: null });
    expect(recap.streakWeeks).toBe(0);

    const slides = buildRecapSlides(recap, 'month');
    expect(slides).toHaveLength(1);
    expect(slides[0].id).toBe('empty');
    expect(slides[0].value).toBeUndefined();
    expect(slides[0].sub).toContain('Пока нет тренировок за период — запишите первую');
    assertSlidesClean(slides);
  });

  it('строит слайды месяца без NaN/undefined и пустых значений', () => {
    const recap = buildMonthlyRecap([...OCT_WORKOUTS], '2026-10', '2026-12-20');
    const slides = buildRecapSlides(recap, 'month');
    expect(slides.map((s) => s.id)).toEqual(['overview', 'top-exercise', 'prs', 'muscles', 'regularity']);
    assertSlidesClean(slides);

    const overview = slides.find((s) => s.id === 'overview')!;
    expect(overview.title).toBe('Октябрь 2026');
    expect(overview.value).toBe('3 тренировки');
    expect(overview.sub).toContain('6 сетов');
    expect(overview.sub).toContain('1,8 т');
    expect(overview.accent).toBe(true);

    const top = slides.find((s) => s.id === 'top-exercise')!;
    expect(top.title).toBe('Жим штанги лёжа');
    expect(top.value).toBe('e1RM 101 кг');

    const prs = slides.find((s) => s.id === 'prs')!;
    expect(prs.value).toBe('1');
    expect(prs.rows?.[0].label).toBe('Жим штанги лёжа');
    expect(prs.rows?.[0].value).toContain('80×8');
    expect(prs.rows?.[0].value).toContain('e1RM 101 кг');

    const muscles = slides.find((s) => s.id === 'muscles')!;
    expect(muscles.rows).toEqual([
      { label: 'Грудь', value: '3 сета' },
      { label: 'Спина', value: '2 сета' },
      { label: 'Квадрицепсы', value: '1 сет' },
    ]);

    const regularity = slides.find((s) => s.id === 'regularity')!;
    expect(regularity.value).toBe('3 недели');
    expect(regularity.rows).toEqual([
      { label: 'Тренировки', value: '+200%' },
      { label: 'Тоннаж', value: '+358,8%' },
      { label: 'Подходы', value: '+500%' },
    ]);
  });
});

function buildRichYearWorkouts(): WorkoutLog[] {
  const rows: WorkoutLog[] = [
    // Прошлый год: 2 тренировки, 700 кг.
    mkWorkout('2025-03-10', {
      duration: 50,
      exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
    }),
    mkWorkout('2025-04-10', {
      duration: 50,
      exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
    }),
  ];
  // 2026: 12 тренировок с ростом веса (76..87 кг × 5) — каждый месяц даёт PR.
  for (let i = 1; i <= 12; i += 1) {
    const month = String(i).padStart(2, '0');
    const date = i === 12 ? '2026-12-28' : `2026-${month}-10`;
    rows.push(
      mkWorkout(date, {
        duration: 60,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 75 + i, reps: 5 }] }],
      }),
    );
  }
  return rows;
}

describe('training-recap.engine — «Год в цифрах»', () => {
  it('считает год: порог eligibility, топ-5 PR, лучший месяц, прошлый год, дельты, серию и среднее', () => {
    const year = buildYearInReview(buildRichYearWorkouts(), 2026, '2026-12-31');

    expect(year.year).toBe(2026);
    expect(year.eligible).toBe(true);
    expect(year.reason).toBeNull();
    expect(year.hasData).toBe(true);
    expect(year.workouts).toBe(12);
    expect(year.sets).toBe(12);
    expect(year.tonnageKg).toBe(4890);
    expect(year.durationMin).toBe(720);
    expect(year.hours).toBe(12);
    expect(year.activeMonths).toBe(12);
    expect(year.firstWorkoutDate).toBe('2026-01-10');

    expect(year.topExercise).toEqual({
      name: 'Жим штанги лёжа',
      sets: 12,
      tonnageKg: 4890,
      bestE1RM: 102,
    });
    expect(year.topMuscles).toEqual([{ muscle: 'chest', label: 'Грудь', sets: 12 }]);

    expect(year.topPrs).toHaveLength(5);
    expect(year.topPrs[0]).toMatchObject({
      exercise: 'Жим штанги лёжа',
      weight: 87,
      reps: 5,
      e1rm: 102,
      date: '2026-12-28',
    });

    expect(year.bestMonth).toEqual({
      ym: '2026-12',
      label: 'Декабрь 2026',
      workouts: 1,
      tonnageKg: 435,
    });
    expect(year.prevYear).toEqual({ year: 2025, workouts: 2, tonnageKg: 700 });
    expect(year.deltas).toEqual({ workoutsPct: 500, tonnagePct: 598.6 });

    // Последняя неделя года (28.12) закрыта, предыдущая пустая — серия 1.
    expect(year.streakWeeks).toBe(1);
    // 12 тренировок с 10 января по 31 декабря: 12 / (356 / 7) = 0.236 → 0.2 в неделю.
    expect(year.weeklyAverage).toBe(0.2);

    const slides = buildRecapSlides(year, 'year');
    expect(slides.map((s) => s.id)).toEqual(['overview', 'top-exercise', 'prs', 'muscles', 'regularity']);
    assertSlidesClean(slides);
    const overview = slides.find((s) => s.id === 'overview')!;
    expect(overview.title).toBe('2026');
    expect(overview.value).toBe('12 тренировок');
    expect(overview.rows).toEqual(
      expect.arrayContaining([
        { label: 'Время', value: '12 ч (720 мин)' },
        { label: 'Активных месяцев', value: '12 из 12' },
        { label: 'В среднем в неделю', value: '0,2 трен./нед' },
        { label: 'Серия недель', value: '1 неделя' },
      ]),
    );
    const prsSlide = slides.find((s) => s.id === 'prs')!;
    expect(prsSlide.rows).toHaveLength(5);
  });

  it('порог eligibility: <12 тренировок и первая запись позже 31 октября дают причину', () => {
    const eleven = buildRichYearWorkouts().filter((w) => !w.date.startsWith('2026-12'));
    // 11 тренировок 2026 года (январь–ноябрь).
    const shortYear = buildYearInReview(eleven, 2026, '2026-12-20');
    expect(shortYear.hasData).toBe(true);
    expect(shortYear.eligible).toBe(false);
    expect(shortYear.reason).toContain('нужно ≥12 тренировок до ноября');
    expect(shortYear.reason).toContain('сейчас 11');
    assertSlidesClean(buildRecapSlides(shortYear, 'year'));

    // 12 тренировок, но первая — 5 ноября: поздно для годового отчёта.
    const late: WorkoutLog[] = [];
    for (let i = 0; i < 12; i += 1) {
      const day = String(5 + i).padStart(2, '0');
      late.push(
        mkWorkout(`2026-11-${day}`, {
          duration: 45,
          exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
        }),
      );
    }
    const lateYear = buildYearInReview(late, 2026, '2026-12-20');
    expect(lateYear.workouts).toBe(12);
    expect(lateYear.eligible).toBe(false);
    expect(lateYear.reason).toContain('1 ноября');
    expect(lateYear.reason).toContain('05.11.2026');

    // Граница: первая запись 31 октября — уже достаточно (12 тренировок).
    const boundary = [
      mkWorkout('2026-10-31', {
        duration: 0,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
      }),
    ];
    for (let i = 1; i <= 11; i += 1) {
      boundary.push(
        mkWorkout(`2026-11-${String(i).padStart(2, '0')}`, {
          duration: i <= 6 ? 60 : 0,
          exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
        }),
      );
    }
    const boundaryYear = buildYearInReview(boundary, 2026, '2026-12-20');
    expect(boundaryYear.workouts).toBe(12);
    expect(boundaryYear.eligible).toBe(true);
    expect(boundaryYear.reason).toBeNull();
    // Измеренные длительности: 6 × 60 = 360 мин → 6 ч; остальные duration 0 не считаются.
    expect(boundaryYear.durationMin).toBe(360);
    expect(boundaryYear.hours).toBe(6);
    expect(boundaryYear.firstWorkoutDate).toBe('2026-10-31');
  });

  it('пустой год и битые записи: без выдуманных итогов, NaN и падений', () => {
    const empty = buildYearInReview(
      [null, undefined, { date: '2026-02-31' }, { date: 'bad', exercises: [] }] as unknown as WorkoutLog[],
      2026,
      '2026-12-20',
    );
    expect(empty.hasData).toBe(false);
    expect(empty.eligible).toBe(false);
    expect(empty.reason).toContain('сейчас 0');
    expect(empty.workouts).toBe(0);
    expect(empty.sets).toBe(0);
    expect(empty.tonnageKg).toBe(0);
    expect(empty.durationMin).toBeNull();
    expect(empty.hours).toBeNull();
    expect(empty.topExercise).toBeNull();
    expect(empty.topMuscles).toEqual([]);
    expect(empty.topPrs).toEqual([]);
    expect(empty.activeMonths).toBe(0);
    expect(empty.bestMonth).toBeNull();
    expect(empty.prevYear).toBeNull();
    expect(empty.deltas).toEqual({ workoutsPct: null, tonnagePct: null });
    expect(empty.weeklyAverage).toBeNull();
    expect(empty.streakWeeks).toBe(0);
    expect(empty.firstWorkoutDate).toBeNull();

    const slides = buildRecapSlides(empty, 'year');
    expect(slides).toHaveLength(1);
    expect(slides[0].id).toBe('empty');
    expect(slides[0].sub).toContain('Пока нет тренировок за период — запишите первую');
    assertSlidesClean(slides);

    // Год без длительностей: часы не выдумываются, дельт без прошлого года нет.
    const noTime = buildYearInReview(boundaryWorkoutsNoTime(), 2026, '2026-12-20');
    expect(noTime.eligible).toBe(true);
    expect(noTime.durationMin).toBeNull();
    expect(noTime.hours).toBeNull();
    expect(noTime.prevYear).toBeNull();
    expect(noTime.deltas).toEqual({ workoutsPct: null, tonnagePct: null });
    assertSlidesClean(buildRecapSlides(noTime, 'year'));
  });
});

function boundaryWorkoutsNoTime(): WorkoutLog[] {
  const list: WorkoutLog[] = [];
  for (let i = 0; i < 12; i += 1) {
    const day = String(1 + i).padStart(2, '0');
    list.push(
      mkWorkout(`2026-09-${day}`, {
        duration: 0,
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 70, reps: 5 }] }],
      }),
    );
  }
  return list;
}

describe('training-recap.engine — типы данных', () => {
  it('возвращает согласованные типы MonthlyRecap / YearInReview', () => {
    const month: MonthlyRecap = buildMonthlyRecap(OCT_WORKOUTS, '2026-10', '2026-12-20');
    const year: YearInReview = buildYearInReview(OCT_WORKOUTS, 2026, '2026-12-20');
    expect(typeof month.hasData).toBe('boolean');
    expect(typeof year.hasData).toBe('boolean');
    expect(year.bestMonth?.ym).toBe('2026-10');
  });

  it('prTotal считает все PR периода, даже когда список summary.prs ограничен 20', () => {
    const workouts: WorkoutLog[] = Array.from({ length: 25 }, (_, i) =>
      mkWorkout(`2026-10-${String(i + 1).padStart(2, '0')}`, {
        exercises: [{ name: 'Жим штанги лёжа', sets: [{ weight: 80 + i, reps: 5 }] }],
      }),
    );
    const month = buildMonthlyRecap(workouts, '2026-10', '2026-12-20');
    // 25 тренировок с ростом веса: первая — база, дальше 24 рекорда; список обрезан до 20.
    expect(month.prTotal).toBe(24);
    expect(month.prs.length).toBe(20);
    const monthSlide = buildRecapSlides(month, 'month').find((s) => s.id === 'prs');
    expect(monthSlide?.value).toBe('24');
    expect(monthSlide?.rows?.some((r) => r.label === 'И ещё')).toBe(true);

    const year = buildYearInReview(workouts, 2026, '2026-12-20');
    expect(year.prTotal).toBe(24);
    expect(year.topPrs.length).toBe(5);
    const yearSlide = buildRecapSlides(year, 'year').find((s) => s.id === 'prs');
    expect(yearSlide?.value).toBe('24');
  });
});
