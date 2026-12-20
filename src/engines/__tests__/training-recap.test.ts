import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  buildMonthlyRecap,
  buildRecapSlides,
  buildYearInReview,
  deleteRecapSnapshot,
  loadRecapArchive,
  saveMonthlyRecapSnapshot,
  RECAP_ARCHIVE_KEY,
  RECAP_ARCHIVE_LIMIT,
  RECAP_ARCHIVE_VERSION,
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

describe('training-recap.engine — архив месячных снимков (S3)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('roundtrip: сохраняет канонический снимок, upsert по ym без дублей, newer ym первым', () => {
    expect(loadRecapArchive()).toEqual([]);

    const oct = buildMonthlyRecap([...OCT_WORKOUTS], '2026-10', '2026-12-20');
    const first = saveMonthlyRecapSnapshot(oct, { savedAt: '2026-11-01T10:00:00.000Z' });
    expect(first.ok).toBe(true);
    expect(first.saved).toBe(true);
    expect(first.updated).toBe(false);
    expect(first.archive).toHaveLength(1);
    const entry = first.archive[0];
    expect(entry.version).toBe(RECAP_ARCHIVE_VERSION);
    expect(entry.version).toBe(1);
    expect(entry.ym).toBe('2026-10');
    expect(entry.label).toBe('Октябрь 2026');
    expect(entry.savedAt).toBe('2026-11-01T10:00:00.000Z');
    expect(entry.data.tonnageKg).toBe(1835);
    expect(entry.data.hasData).toBe(true);

    const raw = JSON.parse(localStorage.getItem(RECAP_ARCHIVE_KEY) || '[]');
    expect(Array.isArray(raw)).toBe(true);
    expect(raw[0].version).toBe(1);

    const loaded = loadRecapArchive();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].ym).toBe('2026-10');
    expect(loaded[0].data.tonnageKg).toBe(1835);

    // Повторный снимок того же месяца обновляет запись, а не плодит дубль.
    const sep = buildMonthlyRecap([...OCT_WORKOUTS], '2026-10', '2026-12-20');
    const updatedData: MonthlyRecap = { ...sep, label: 'Октябрь 2026', workouts: 9 };
    const second = saveMonthlyRecapSnapshot(updatedData, { savedAt: '2026-11-02T10:00:00.000Z' });
    expect(second.ok).toBe(true);
    expect(second.saved).toBe(true);
    expect(second.updated).toBe(true);
    expect(second.archive).toHaveLength(1);
    expect(second.archive[0].savedAt).toBe('2026-11-02T10:00:00.000Z');
    expect(second.archive[0].data.workouts).toBe(9);
    expect(loadRecapArchive()).toHaveLength(1);

    // Более новый месяц встаёт первым.
    const nov = buildMonthlyRecap([mkWorkout('2026-11-05')], '2026-11', '2026-12-20');
    const third = saveMonthlyRecapSnapshot(nov, { savedAt: '2026-12-01T10:00:00.000Z' });
    expect(third.ok).toBe(true);
    expect(third.archive.map((e) => e.ym)).toEqual(['2026-11', '2026-10']);
  });

  it('держит лимит 24 записи (новые ym остаются) и удаляет снимок', () => {
    // 25 разных месяцев: 2023-12 + 2024-01..2025-12.
    const yms = ['2023-12'];
    for (let y = 2024; y <= 2025; y += 1) {
      for (let m = 1; m <= 12; m += 1) yms.push(`${y}-${String(m).padStart(2, '0')}`);
    }
    expect(yms).toHaveLength(25);

    for (const ym of yms) {
      const recap: MonthlyRecap = {
        ...buildMonthlyRecap([], ym, '2026-12-20'),
        label: `Месяц ${ym}`,
      };
      const res = saveMonthlyRecapSnapshot(recap, { savedAt: '2026-12-20T00:00:00.000Z' });
      expect(res.ok).toBe(true);
    }

    const archive = loadRecapArchive();
    expect(archive).toHaveLength(RECAP_ARCHIVE_LIMIT);
    expect(archive[0].ym).toBe('2025-12');
    expect(archive[archive.length - 1].ym).toBe('2024-01');
    expect(archive.some((e) => e.ym === '2023-12')).toBe(false);
    expect(new Set(archive.map((e) => e.ym)).size).toBe(RECAP_ARCHIVE_LIMIT);

    const del = deleteRecapSnapshot('2025-12');
    expect(del.ok).toBe(true);
    expect(del.archive).toHaveLength(RECAP_ARCHIVE_LIMIT - 1);
    expect(loadRecapArchive().some((e) => e.ym === '2025-12')).toBe(false);
    expect(deleteRecapSnapshot('не-месяц').ok).toBe(false);
  });

  it('битый JSON/мусор/несовместимая версия → пусто или только валидные записи; дубли схлопываются', () => {
    localStorage.setItem(RECAP_ARCHIVE_KEY, '{битый json');
    expect(loadRecapArchive()).toEqual([]);

    localStorage.setItem(RECAP_ARCHIVE_KEY, JSON.stringify({ version: 1, entries: 'нет' }));
    expect(loadRecapArchive()).toEqual([]);

    const oct = buildMonthlyRecap([...OCT_WORKOUTS], '2026-10', '2026-12-20');
    const raw = [
      null,
      { version: 2, savedAt: '2026-11-01T00:00:00.000Z', ym: '2026-10', label: 'X', data: oct },
      { version: 1, savedAt: '2026-11-01T00:00:00.000Z', ym: '2026-13', label: 'X', data: oct },
      { version: 1, savedAt: '', ym: '2026-10', label: 'X', data: oct },
      { version: 1, savedAt: '2026-11-01T00:00:00.000Z', ym: '2026-10', label: '', data: oct },
      {
        version: 1,
        savedAt: '2026-11-05T00:00:00.000Z',
        ym: '2026-10',
        label: 'Свежий октябрь',
        data: { ...oct, ym: '2026-10', label: 'Октябрь 2026' },
      },
      {
        version: 1,
        savedAt: '2026-11-00T00:00:00.000Z',
        ym: '2026-09',
        label: 'Сентябрь 2026',
        data: { ...oct, ym: '2026-09' },
      },
    ];
    localStorage.setItem(RECAP_ARCHIVE_KEY, JSON.stringify(raw));
    const loaded = loadRecapArchive();
    expect(loaded.map((e) => e.ym)).toEqual(['2026-10', '2026-09']);
    expect(loaded[0].label).toBe('Свежий октябрь');
    expect(loaded[0].savedAt).toBe('2026-11-05T00:00:00.000Z');
  });

  it('quota/недоступное хранилище: ok:false + честная ошибка, не бросает и не портит архив', () => {
    const oct = buildMonthlyRecap([...OCT_WORKOUTS], '2026-10', '2026-12-20');
    const saved = saveMonthlyRecapSnapshot(oct, { savedAt: '2026-11-01T00:00:00.000Z' });
    expect(saved.ok).toBe(true);
    const before = localStorage.getItem(RECAP_ARCHIVE_KEY);

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    let result: ReturnType<typeof saveMonthlyRecapSnapshot> | undefined;
    expect(() => {
      result = saveMonthlyRecapSnapshot(oct, { savedAt: '2026-11-02T00:00:00.000Z' });
    }).not.toThrow();
    expect(result?.ok).toBe(false);
    expect(result?.saved).toBe(false);
    expect(result?.updated).toBe(false);
    expect(result?.error).toBeTruthy();
    expect(result?.archive).toHaveLength(1);
    spy.mockRestore();

    expect(localStorage.getItem(RECAP_ARCHIVE_KEY)).toBe(before);
    expect(loadRecapArchive()).toHaveLength(1);
  });
});

describe('training-recap.engine — единицы профиля в слайдах (кг/lb)', () => {
  it('месяц: metric без изменений, imperial показывает lb в тоннаже/подходах/e1RM, данные остаются кг', () => {
    const recap = buildMonthlyRecap([...OCT_WORKOUTS], '2026-10', '2026-12-20');
    const metric = buildRecapSlides(recap, 'month');
    const imperial = buildRecapSlides(recap, 'month', 'imperial');
    assertSlidesClean(imperial);

    const mOverview = metric.find((s) => s.id === 'overview')!;
    expect(mOverview.sub).toContain('1,8 т');
    const iOverview = imperial.find((s) => s.id === 'overview')!;
    expect(iOverview.sub).toContain('lb');
    expect(iOverview.sub).not.toMatch(/\d т\b/);

    expect(metric.find((s) => s.id === 'top-exercise')?.value).toBe('e1RM 101 кг');
    const iTop = imperial.find((s) => s.id === 'top-exercise')!;
    expect(iTop.value).toBe('e1RM 222.7 lb');
    expect(iTop.sub).toContain('lb');
    expect(iTop.rows?.find((r) => r.label === 'Тоннаж')?.value).toContain('lb');
    expect(iTop.rows?.find((r) => r.label === 'Лучший e1RM')?.value).toBe('222.7 lb');

    const iPrs = imperial.find((s) => s.id === 'prs')!;
    expect(iPrs.rows?.[0].value).toContain('176.4×8');
    expect(iPrs.rows?.[0].value).toContain('e1RM 222.7 lb');
    const iRegularity = imperial.find((s) => s.id === 'regularity')!;
    expect(iRegularity.sub).toContain('lb');

    // В данных и в архиве — канонические кг, без пересчёта.
    expect(recap.tonnageKg).toBe(1835);
    expect(recap.topExercise?.bestE1RM).toBe(101);
  });

  it('год: imperial показывает lb во всех слайдах, без NaN/undefined', () => {
    const year = buildYearInReview(buildRichYearWorkouts(), 2026, '2026-12-31');
    const imperial = buildRecapSlides(year, 'year', 'imperial');
    assertSlidesClean(imperial);
    const serialized = JSON.stringify(imperial);
    expect(serialized).toContain('lb');
    expect(serialized).not.toContain(' кг');
    const prs = imperial.find((s) => s.id === 'prs')!;
    expect(prs.rows?.some((r) => r.value.includes('lb'))).toBe(true);
    const regularity = imperial.find((s) => s.id === 'regularity')!;
    expect(regularity.rows?.find((r) => r.label === 'Прошлый год')?.value).toContain('lb');
    expect(year.tonnageKg).toBe(4890);
  });
});
