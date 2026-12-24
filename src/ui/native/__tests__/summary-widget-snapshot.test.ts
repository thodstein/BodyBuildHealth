import { describe, it, expect, beforeEach, vi } from 'vitest';
import { localIsoDate, mondayOfIso, shiftIsoDate } from '../../../core/local-date';

const seedStoredProfile = (daysPerWeek: number) => {
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: '', id: '', settings: { training: { daysPerWeek } } }));
};

const isoDaysAgo = (today: string, daysAgo: number) => {
  const x = new Date(`${today}T12:00:00`);
  x.setDate(x.getDate() - daysAgo);
  return localIsoDate(x);
};

/** Сколько завершённых дней (пн..вчера) прошло с начала текущей недели. */
const completedDaysBeforeToday = (today: string) => {
  const curMon = mondayOfIso(today) || today;
  let n = 0;
  for (let i = 0; i < 7; i += 1) {
    if (shiftIsoDate(curMon, i) < today) n += 1;
  }
  return n;
};

function session(
  date: string,
  exName: string,
  sets: Array<{ weightKg: number; reps: number; setType?: string; isPR?: boolean }>,
  durationMin = 60,
) {
  return {
    sessionId: `s_${date}_${exName}`,
    date,
    startTime: '10:00',
    endTime: '11:00',
    durationMin,
    focus: 'Верх',
    exercises: [
      {
        exerciseId: exName.toLowerCase(),
        exerciseName: exName,
        pattern: 'horizontal_push',
        muscleGroup: 'chest',
        order: 1,
        sets: sets.map((s, i) => ({
          setNumber: i + 1,
          weightKg: s.weightKg,
          reps: s.reps,
          rpe: 8,
          rir: 2,
          isPR: s.isPR === true,
          notes: '',
          ...(s.setType ? { setType: s.setType } : {}),
        })),
        totalVolume: sets.reduce((a, s) => a + s.weightKg * s.reps, 0),
        best1RM: 100,
        avgRPE: 8,
      },
    ],
    totalVolume: sets.reduce((a, s) => a + s.weightKg * s.reps, 0),
    totalSets: sets.length,
    totalReps: sets.reduce((a, s) => a + s.reps, 0),
    avgIntensity: 0.8,
    prCount: sets.filter((s) => s.isPR).length,
    notes: '',
    mesocycleWeek: 1,
  };
}

describe('collectSummary / summary_json', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('строит 90 дней, 12 недель, исключает разминку из объёма/e1RM и не выдумывает базу', async () => {
    const today = localIsoDate();
    const d = new Date(`${today}T12:00:00`);
    const iso = (daysAgo: number) => {
      const x = new Date(d);
      x.setDate(x.getDate() - daysAgo);
      return localIsoDate(x);
    };
    const sessions = [
      session(iso(0), 'Жим штанги лёжа', [
        { weightKg: 100, reps: 5, isPR: true },
        { weightKg: 60, reps: 10, setType: 'warmup' },
      ]),
      session(iso(1), 'Жим штанги лёжа', [{ weightKg: 90, reps: 5 }]),
      session(iso(30), 'Жим штанги лёжа', [{ weightKg: 80, reps: 5 }]),
    ];
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));
    const { collectSummary } = await import('../widget-sync');
    const s = collectSummary();
    expect(s.version).toBe(1);
    expect(s.units).toBe('metric');
    expect(s.days).toHaveLength(90);
    expect(s.weeks).toHaveLength(12);
    expect(s.days[s.days.length - 1].date).toBe(today);
    expect(s.days[s.days.length - 1].sessions).toBe(1);
    expect(s.days[s.days.length - 1].sets).toBe(1); // warmup исключён
    expect(s.days[s.days.length - 1].volumeKg).toBe(500);
    // Свежий профиль тренировок = DEFAULT_PROFILE.daysPerWeek (4), как в хабе «Итоги».
    expect(s.goalSessionsPerWeek).toBe(4);
    expect(s.streakWeeks).toBe(0);
    expect(s.exerciseOrder[0]).toBe('Жим штанги лёжа');
    const ex = s.exercises['Жим штанги лёжа'];
    expect(ex.bestWeight).toBe(100);
    expect(ex.bestSet).toContain('100×5');
    expect(ex.lastSet).toContain('100×5');
    expect(ex.delta4wKg).toBeGreaterThan(0);
    expect(s.prs[0]).toMatchObject({ exercise: 'Жим штанги лёжа', type: 'e1rm', weight: 100, reps: 5 });
    expect(s.weekPr).not.toBeNull();
    expect(s.weekPr!.exercise).toBe('Жим штанги лёжа');
    expect(s.weekPr!.text).toBe('100×5 · e1RM 117 кг');
    expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/);
  });

  it('imperial-профиль: units=imperial, bestSet/lastSet/weekPr в lb, числовые поля остаются кг', async () => {
    const today = localIsoDate();
    const d = new Date(`${today}T12:00:00`);
    const iso = (daysAgo: number) => {
      const x = new Date(d);
      x.setDate(x.getDate() - daysAgo);
      return localIsoDate(x);
    };
    const sessions = [
      session(iso(0), 'Жим штанги лёжа', [{ weightKg: 100, reps: 5, isPR: true }]),
      session(iso(30), 'Жим штанги лёжа', [{ weightKg: 80, reps: 5 }]),
    ];
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: '',
        id: '',
        settings: { training: { daysPerWeek: 4 }, system: { preferredUnits: 'imperial' } },
      }),
    );
    const { collectSummary } = await import('../widget-sync');
    const s = collectSummary();
    expect(s.units).toBe('imperial');
    // Числовые поля/структуры — канонические кг, в lb только подписи.
    expect(s.days[s.days.length - 1].volumeKg).toBe(500);
    const ex = s.exercises['Жим штанги лёжа'];
    expect(ex.bestWeight).toBe(100);
    expect(ex.bestE1rm).toBe(117);
    expect(ex.bestSet).toBe('220.5×5');
    expect(ex.lastSet).toBe('220.5×5');
    expect(s.prs[0]).toMatchObject({ exercise: 'Жим штанги лёжа', weight: 100, reps: 5 });
    expect(s.weekPr).not.toBeNull();
    expect(s.weekPr!.text).toBe('220.5×5 · e1RM 257.9 lb');
    expect(s.weekPr!.deltaKg).toBeGreaterThan(0);
    expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/);
  });

  it('пустой журнал — честные нули/пустые структуры без NaN', async () => {
    const today = localIsoDate();
    const { collectSummary } = await import('../widget-sync');
    const s = collectSummary();
    expect(s.days.every((x) => x.sessions === 0 && x.sets === 0 && x.volumeKg === 0)).toBe(true);
    expect(s.weeks).toHaveLength(12);
    expect(s.exerciseOrder).toEqual([]);
    expect(s.exercises).toEqual({});
    expect(s.weekPr).toBeNull();
    expect(s.prs).toEqual([]);
    // Отдых — только по завершённым дням пн..вчера (сегодня ещё идёт).
    expect(s.restDaysThisWeek).toBe(completedDaysBeforeToday(today));
    expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/);
  });

  it('цель недели — из профиля тренировок; без цели (0) серия и отдых считаются по факту', async () => {
    const today = localIsoDate();
    const curMon = mondayOfIso(today) || today;
    const prevMon = shiftIsoDate(curMon, -7);
    const prev2Mon = shiftIsoDate(curMon, -14);
    // 1 тренировка на текущей неделе + по 3 на двух предыдущих.
    const sessions = [
      session(today, 'Жим штанги лёжа', [{ weightKg: 80, reps: 8 }]),
      ...Array.from({ length: 3 }, (_, i) =>
        session(shiftIsoDate(prevMon, i), 'Приседания', [{ weightKg: 100, reps: 5 }]),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        session(shiftIsoDate(prev2Mon, i), 'Становая тяга', [{ weightKg: 140, reps: 3 }]),
      ),
    ];
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));

    // Дефолтный профиль: цель 4 → текущая неделя 1 < 4 и прошлая 3 < 4 → серии нет.
    {
      const { collectSummary } = await import('../widget-sync');
      const withGoal = collectSummary();
      expect(withGoal.goalSessionsPerWeek).toBe(4);
      expect(withGoal.streakWeeks).toBe(0);
    }

    // Сохранённый профиль с daysPerWeek: 0 → цель не задана: серия фактом (3 недели),
    // счётчик «N из цель» выключается (0), отдых — завершённые дни без тренировок.
    seedStoredProfile(0);
    vi.resetModules();
    {
      const { collectSummary } = await import('../widget-sync');
      const noGoal = collectSummary();
      expect(noGoal.goalSessionsPerWeek).toBe(0);
      expect(noGoal.streakWeeks).toBe(3);
      const trainedBefore = [prevMon, shiftIsoDate(prevMon, 1), shiftIsoDate(prevMon, 2)].filter(
        (d) => d >= curMon && d < today,
      ).length;
      expect(noGoal.restDaysThisWeek).toBe(Math.max(0, completedDaysBeforeToday(today) - trainedBefore));
      expect(JSON.stringify(noGoal)).not.toMatch(/NaN|Infinity/);
    }
  });

  it('учитывает текущую цель из сохранённого профиля (daysPerWeek: 2)', async () => {
    seedStoredProfile(2);
    const today = localIsoDate();
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        session(today, 'Жим штанги лёжа', [{ weightKg: 80, reps: 8 }]),
        session(today, 'Приседания', [{ weightKg: 100, reps: 5 }]),
      ]),
    );
    const { collectSummary } = await import('../widget-sync');
    const s = collectSummary();
    expect(s.goalSessionsPerWeek).toBe(2);
    expect(s.streakWeeks).toBe(1);
  });

  it('bodyweight-подходы (weight 0) считаются, без фальшивого e1RM/тоннажа и с честной дельтой', async () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([session(today, 'Подтягивания', [{ weightKg: 0, reps: 10 }])]),
    );
    const { collectSummary } = await import('../widget-sync');
    const s = collectSummary();
    const day = s.days[s.days.length - 1];
    expect(day.sessions).toBe(1);
    expect(day.sets).toBe(1);
    expect(day.volumeKg).toBe(0);
    const ex = s.exercises['Подтягивания'];
    expect(ex.bestWeight).toBe(0);
    expect(ex.bestE1rm).toBe(0);
    expect(ex.bestSet).toContain('10');
    expect(ex.delta4wKg).toBeNull();
    expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/);
  });

  it('exerciseOrder/exercises ограничены 40 упражнениями', async () => {
    const today = localIsoDate();
    const base = session(today, 'Упражнение 1', [{ weightKg: 50, reps: 5 }]);
    base.exercises = Array.from({ length: 45 }, (_, i) => ({
      ...base.exercises[0],
      exerciseId: `ex_${i + 1}`,
      exerciseName: `Упражнение ${i + 1}`,
    })) as typeof base.exercises;
    localStorage.setItem('he_workout_log_v2', JSON.stringify([base]));
    const { collectSummary } = await import('../widget-sync');
    const s = collectSummary();
    expect(s.exerciseOrder).toHaveLength(40);
    expect(Object.keys(s.exercises)).toHaveLength(40);
    expect(new Set(s.exerciseOrder).size).toBe(40);
  });

  it('syncSummaryWidget клипает поля и пишет fallback-снапшот вне APK', async () => {
    const { syncSummaryWidget } = await import('../../../core/widget-bridge');
    const ok = await syncSummaryWidget({
      version: 1,
      updatedAt: Date.now(),
      units: 'metric',
      goalSessionsPerWeek: 99,
      streakWeeks: 999,
      restDaysThisWeek: 9,
      weeks: Array.from({ length: 20 }, (_, i) => ({
        start: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        sessions: i,
        sets: i,
        volumeKg: i * 100,
        durationMin: i,
      })),
      days: Array.from({ length: 120 }, (_, i) => ({
        date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        sessions: 0,
        sets: 0,
        volumeKg: 0,
        durationMin: 0,
      })),
      prs: [],
      weekPr: { exercise: 'Жим', text: '100×5', deltaKg: 2.5 },
      exerciseOrder: ['Жим', '  ', 'Жим', 'Присед'],
      exercises: {
        Жим: {
          bestE1rm: 116.73,
          bestWeight: 100,
          bestSet: '100×5',
          lastDate: '2026-12-18',
          lastSet: '100×5',
          delta4wKg: 2.55,
        },
        Присед: { bestE1rm: 0, bestWeight: 0, bestSet: '', lastDate: '', lastSet: '', delta4wKg: null },
      },
    });
    expect(ok).toBe(false);
    const raw = localStorage.getItem('he_widget_fallback_summary');
    expect(raw).toBeTruthy();
    const snap = JSON.parse(raw || '{}');
    expect(snap.goalSessionsPerWeek).toBe(7);
    expect(snap.streakWeeks).toBe(520);
    expect(snap.restDaysThisWeek).toBe(7);
    expect(snap.weeks).toHaveLength(12);
    expect(snap.days).toHaveLength(90);
    expect(snap.exerciseOrder).toEqual(['Жим', 'Присед']);
    expect(snap.exercises['Жим'].bestE1rm).toBe(116.7);
    expect(snap.exercises['Жим'].delta4wKg).toBe(2.6);
    expect(snap.exercises['Присед'].delta4wKg).toBeNull();
    expect(snap.weekPr).toEqual({ exercise: 'Жим', text: '100×5', deltaKg: 2.5 });
    // Без units в старом входе — метрика (обратная совместимость).
    expect(snap.units).toBe('metric');
  });

  it('syncSummaryWidget сохраняет units=imperial и санитизирует неизвестные значения в metric', async () => {
    const { syncSummaryWidget } = await import('../../../core/widget-bridge');
    const base = {
      version: 1 as const,
      updatedAt: Date.now(),
      goalSessionsPerWeek: 4,
      streakWeeks: 0,
      restDaysThisWeek: 0,
      weeks: [],
      days: [],
      prs: [],
      weekPr: null,
      exerciseOrder: [],
      exercises: {},
    };
    await syncSummaryWidget({ ...base, units: 'imperial' });
    expect(JSON.parse(localStorage.getItem('he_widget_fallback_summary') || '{}').units).toBe('imperial');
    await syncSummaryWidget({ ...base, units: 'IMPERIAL' as never });
    expect(JSON.parse(localStorage.getItem('he_widget_fallback_summary') || '{}').units).toBe('metric');
  });

  it('syncTrainingWidget/syncWorkoutWidget передают units (санитизация) и routineToday', async () => {
    const { syncTrainingWidget, syncWorkoutWidget } = await import('../../../core/widget-bridge');
    await syncTrainingWidget({
      title: 'A',
      subtitle: 'B',
      meta: 'C',
      units: 'imperial',
      routineToday: 'Спина и бицепс',
    });
    const training = JSON.parse(localStorage.getItem('he_widget_fallback_training') || '{}');
    expect(training.units).toBe('imperial');
    expect(training.routineToday).toBe('Спина и бицепс');

    await syncTrainingWidget({ title: 'A', subtitle: 'B', meta: 'C', routineToday: 'x'.repeat(60) });
    const training2 = JSON.parse(localStorage.getItem('he_widget_fallback_training') || '{}');
    expect(training2.units).toBe('metric');
    expect(training2.routineToday).toHaveLength(40);

    const workout = {
      title: 'T',
      subtitle: 'S',
      live: false,
      startedAt: '',
      setsDone: 0,
      setsPlanned: 0,
      volumeKg: 0,
      progress: 0,
      dayIndex: 0,
      exercises: [],
      units: 'imperial' as const,
    };
    await syncWorkoutWidget(workout);
    expect(JSON.parse(localStorage.getItem('he_widget_fallback_workout') || '{}').units).toBe('imperial');
    await syncWorkoutWidget({ ...workout, units: 'lbs' as never });
    expect(JSON.parse(localStorage.getItem('he_widget_fallback_workout') || '{}').units).toBe('metric');
  });

  it('collectTraining: units профиля и routineToday из рутины на сегодняшний день (≤40 символов)', async () => {
    const today = localIsoDate();
    const weekday = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_routine_templates_v1',
      JSON.stringify([
        {
          id: 'routine-1',
          name: 'Верх тела: жим и тяга — очень длинное название рутины для обрезки',
          exercises: [],
          weekdays: [weekday],
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ]),
    );
    const { collectTraining } = await import('../widget-sync');
    const metric = collectTraining();
    expect(metric.units).toBe('metric');
    expect(metric.routineToday.startsWith('Верх тела: жим')).toBe(true);
    expect(metric.routineToday.length).toBeLessThanOrEqual(40);

    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ name: '', id: '', settings: { system: { preferredUnits: 'imperial' } } }),
    );
    vi.resetModules();
    const { collectTraining: collectImperial } = await import('../widget-sync');
    const imperial = collectImperial();
    expect(imperial.units).toBe('imperial');
    expect(imperial.routineToday).toBe(metric.routineToday);
  });
});
