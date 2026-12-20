import { describe, expect, it } from 'vitest';
import { MUSCLE_GROUPS, getMuscles } from 'js-rich-body-highlighter';
import {
  BODY_MAP_CANONICAL_MUSCLES,
  BODY_MAP_GROUPS,
  BODY_MAP_GROUP_TO_MUSCLE,
  BODY_MAP_LABELS,
  BODY_MAP_MUSCLE_ORDER,
  MUSCLE_TO_BODY_MAP_GROUPS,
  bodyMapGroupsFor,
  bodyMapMusclesForGroup,
  buildBodyMapHighlights,
  buildBodyMapRows,
  buildBodyMapRowsFromHighlights,
  buildSummaryKpi,
  muscleForGroup,
  periodRange,
  streakWeeks,
  weekStrip,
  workoutsForPeriod,
  type BodyMapGroup,
} from '../body-map.engine';
import {
  MUSCLE_COLORS,
  MUSCLE_LABELS,
  VOLUME_STATUS_COLOR,
  buildWorkoutSummary,
  type MuscleKey,
} from '../workout-summary.engine';
import type { StrengthLogEntry, WorkoutLog } from '../../core/types';

function mkWorkout(
  date: string,
  opts: {
    id?: string;
    duration?: number;
    exerciseName?: string;
    weight?: number;
    reps?: number;
    sets?: Array<{ weight: number; reps: number }>;
  } = {},
): WorkoutLog {
  const sets = opts.sets || [{ weight: opts.weight ?? 80, reps: opts.reps ?? 8 }];
  const exercise: StrengthLogEntry = {
    id: `${opts.id || date}_ex`,
    date,
    exerciseId: 'bench_press',
    exerciseName: opts.exerciseName || 'Жим штанги лёжа',
    sets: sets.map((s) => ({ weight: s.weight, reps: s.reps, rir: 2 })),
    totalVolume: sets.reduce((acc, s) => acc + s.weight * s.reps, 0),
    estimated1RM: 0,
    isCompound: true,
  };
  return {
    id: opts.id || `w_${date}`,
    date,
    duration: opts.duration ?? 0,
    exercises: [exercise],
    overallRPE: 8,
    recoveryBefore: 5,
    split: 'Upper',
  };
}

const EXPECTED_MAPPING: Record<MuscleKey, BodyMapGroup[]> = {
  chest: ['chest'],
  back: ['upper_back', 'lats', 'lower_back'],
  shoulders: ['shoulders'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  arms: ['biceps', 'triceps', 'forearms'],
  quads: ['quads'],
  hamstrings: ['hamstrings'],
  glutes: ['glutes'],
  calves: ['calves'],
  legs: ['quads', 'hamstrings', 'glutes', 'calves'],
  core: ['abs', 'obliques'],
  forearms: ['forearms'],
  traps: ['upper_back'],
  fullbody: [],
  other: [],
};

describe('body-map.engine — маппинг MuscleKey → группы библиотеки', () => {
  it('все 16 канонических MuscleKey разложены по таблице навыка', () => {
    expect([...BODY_MAP_MUSCLE_ORDER].sort()).toEqual(Object.keys(EXPECTED_MAPPING).sort());
    for (const muscle of BODY_MAP_MUSCLE_ORDER) {
      expect(bodyMapGroupsFor(muscle)).toEqual(EXPECTED_MAPPING[muscle]);
      expect(MUSCLE_TO_BODY_MAP_GROUPS[muscle]).toEqual(EXPECTED_MAPPING[muscle]);
    }
  });

  it('fullbody и other не рисуются на маске', () => {
    expect(bodyMapGroupsFor('fullbody')).toEqual([]);
    expect(bodyMapGroupsFor('other')).toEqual([]);
    expect(BODY_MAP_CANONICAL_MUSCLES).not.toContain('fullbody');
    expect(BODY_MAP_CANONICAL_MUSCLES).not.toContain('other');
  });

  it('14 групп адаптера совпадают с MUSCLE_GROUPS библиотеки', () => {
    expect(BODY_MAP_GROUPS).toHaveLength(14);
    expect([...BODY_MAP_GROUPS].sort()).toEqual([...MUSCLE_GROUPS].sort());
    for (const group of BODY_MAP_GROUPS) {
      expect(BODY_MAP_LABELS[group]).toBeTruthy();
      expect(BODY_MAP_GROUP_TO_MUSCLE[group]).toBeTruthy();
      expect(bodyMapMusclesForGroup(group).length).toBeGreaterThan(0);
    }
    // Библиотека реально содержит маски для male/female × front/back.
    for (const gender of ['male', 'female'] as const) {
      for (const view of ['front', 'back'] as const) {
        const masks = getMuscles(gender, view);
        expect(masks.length).toBeGreaterThan(0);
        for (const mask of masks) {
          expect(BODY_MAP_GROUPS).toContain(mask.group as BodyMapGroup);
        }
      }
    }
  });
});

describe('body-map.engine — highlights и интенсивность', () => {
  it('нет данных → пустой массив (без нулей и цветов)', () => {
    expect(buildBodyMapHighlights([])).toEqual([]);
    expect(buildBodyMapHighlights(null)).toEqual([]);
    expect(buildBodyMapHighlights(undefined)).toEqual([]);
    expect(buildBodyMapHighlights({})).toEqual([]);
    expect(buildBodyMapHighlights([{ muscle: 'chest', sets: 0 }])).toEqual([]);
    expect(buildBodyMapHighlights([{ muscle: 'fullbody', sets: 10 }])).toEqual([]);
  });

  it('интенсивность 0..100 нормируется к MRV уровня и клипуется', () => {
    const mid = buildBodyMapHighlights([{ muscle: 'chest', sets: 10 }], { level: 'intermediate', weeks: 1 });
    expect(mid).toHaveLength(1);
    expect(mid[0]).toMatchObject({ group: 'chest', color: MUSCLE_COLORS.chest, intensity: 50 });

    const big = buildBodyMapHighlights([{ muscle: 'chest', sets: 500 }], { level: 'intermediate', weeks: 1 });
    expect(big[0].intensity).toBe(100);

    const tiny = buildBodyMapHighlights([{ muscle: 'chest', sets: 1 }], { level: 'intermediate', weeks: 1 });
    expect(tiny[0].intensity).toBeGreaterThanOrEqual(1);
    expect(tiny[0].intensity).toBeLessThanOrEqual(100);
  });

  it('средние подходы/нед учитывают недели периода', () => {
    // chest MRV intermediate = 20; 12 подходов за 2 недели = 6/нед → 30%
    const twoWeeks = buildBodyMapHighlights([{ muscle: 'chest', sets: 12 }], {
      level: 'intermediate',
      weeks: 2,
    });
    expect(twoWeeks[0].intensity).toBe(30);
  });

  it('back → upper_back/lats/lower_back и core → abs/obliques с одинаковой интенсивностью', () => {
    const hl = buildBodyMapHighlights(
      [
        { muscle: 'back', sets: 12 },
        { muscle: 'core', sets: 7 },
      ],
      { level: 'intermediate', weeks: 1 },
    );
    const byGroup = new Map(hl.map((h) => [h.group, h]));
    for (const g of ['upper_back', 'lats', 'lower_back'] as const) {
      expect(byGroup.get(g)?.intensity).toBe(50); // back MRV 24 → 12/24 = 50
      expect(byGroup.get(g)?.color).toBe(MUSCLE_COLORS.back);
    }
    for (const g of ['abs', 'obliques'] as const) {
      expect(byGroup.get(g)?.intensity).toBe(byGroup.get('abs')?.intensity);
      expect(byGroup.get(g)?.intensity).toBeGreaterThan(0);
      expect(byGroup.get(g)?.color).toBe(MUSCLE_COLORS.core);
    }
    expect(hl).toHaveLength(5);
  });

  it('arms → biceps/triceps/forearms, legs → quads/hamstrings/glutes/calves одинаковой интенсивностью', () => {
    const arms = buildBodyMapHighlights([{ muscle: 'arms', sets: 11 }], { level: 'intermediate', weeks: 1 });
    expect(arms.map((h) => h.group).sort()).toEqual(['biceps', 'forearms', 'triceps']);
    expect(new Set(arms.map((h) => h.intensity)).size).toBe(1);
    expect(arms.every((h) => h.color === MUSCLE_COLORS.arms)).toBe(true);

    const legs = buildBodyMapHighlights([{ muscle: 'legs', sets: 16 }], { level: 'intermediate', weeks: 1 });
    expect(legs.map((h) => h.group).sort()).toEqual(['calves', 'glutes', 'hamstrings', 'quads']);
    expect(new Set(legs.map((h) => h.intensity)).size).toBe(1);
    expect(legs.every((h) => h.color === MUSCLE_COLORS.legs)).toBe(true);
  });

  it('конфликт верх спины (back + traps) решается по max, без суммирования', () => {
    // back 12 → 50 (MRV 24), traps 10 → 71 (MRV 14)
    const hl = buildBodyMapHighlights(
      [
        { muscle: 'back', sets: 12 },
        { muscle: 'traps', sets: 10 },
      ],
      { level: 'intermediate', weeks: 1 },
    );
    const upper = hl.filter((h) => h.group === 'upper_back');
    expect(upper).toHaveLength(1);
    expect(upper[0].intensity).toBe(71);
    expect(upper[0].color).toBe(MUSCLE_COLORS.traps);
    expect(hl.find((h) => h.group === 'lats')?.intensity).toBe(50);
    expect(hl.find((h) => h.group === 'lats')?.color).toBe(MUSCLE_COLORS.back);
  });

  it('при равной интенсивности конфликт детерминирован (ранняя канон-мышца)', () => {
    // back 12 → 50; traps 7 → 50
    const hl = buildBodyMapHighlights(
      [
        { muscle: 'traps', sets: 7 },
        { muscle: 'back', sets: 12 },
      ],
      { level: 'intermediate', weeks: 1 },
    );
    expect(hl.find((h) => h.group === 'upper_back')?.intensity).toBe(50);
    expect(hl.find((h) => h.group === 'upper_back')?.color).toBe(MUSCLE_COLORS.back);
  });

  it('принимает record подходов и фильтрует мусор', () => {
    const hl = buildBodyMapHighlights({ chest: 10, other: 5, fullbody: 9 });
    expect(hl).toHaveLength(1);
    expect(hl[0].group).toBe('chest');
    const dirty = buildBodyMapHighlights([
      { muscle: 'chest', sets: Number.NaN },
      { muscle: 'unknown' as MuscleKey, sets: 5 },
      null as unknown as { muscle: MuscleKey; sets: number },
    ]);
    expect(dirty).toEqual([]);
  });

  it('принимает сводку WorkoutSummary целиком и берёт недели из её weeks', () => {
    const summary = buildWorkoutSummary([mkWorkout('2026-12-07'), mkWorkout('2026-12-14')]);
    expect(summary.weeks.length).toBe(2);
    const hl = buildBodyMapHighlights(summary);
    expect(hl).toHaveLength(1);
    // 2 подхода / 2 недели = 1/нед; chest MRV 20 → 5%.
    expect(hl[0].intensity).toBe(5);
    const rows = buildBodyMapRows(summary);
    expect(rows.find((r) => r.muscle === 'chest')?.weeklySets).toBe(1);
  });
});

describe('body-map.engine — строки легенды', () => {
  it('все 14 мышц карты присутствуют; без данных — «нет данных», а не нули', () => {
    const rows = buildBodyMapRows([], { level: 'intermediate', weeks: 1 });
    expect(rows).toHaveLength(14);
    for (const row of rows) {
      expect(row.hasData).toBe(false);
      expect(row.status).toBeNull();
      expect(row.statusLabel).toBe('нет данных');
      expect(row.intensity).toBeNull();
      expect(row.weeklySets).toBe(0);
    }
    // Без данных нет строк «Прочее»/«Всё тело».
    expect(rows.some((r) => r.muscle === 'fullbody' || r.muscle === 'other')).toBe(false);
  });

  it('сортирует мышцы с данными по подходам и считает статус/ориентиры', () => {
    const rows = buildBodyMapRows(
      [
        { muscle: 'chest', sets: 10 },
        { muscle: 'core', sets: 30, tonnageKg: 1200 },
      ],
      { level: 'intermediate', weeks: 1 },
    );
    expect(rows[0].muscle).toBe('core');
    expect(rows[0].sets).toBe(30);
    expect(rows[0].weeklySets).toBe(30);
    expect(rows[0].status).toBe('exceeding_mrv');
    expect(rows[0].statusLabel).toBe('выше MRV');
    expect(rows[0].statusColor).toBe(VOLUME_STATUS_COLOR.exceeding_mrv);
    expect(rows[0].mev).toBeGreaterThan(0);
    expect(rows[0].label).toBe(MUSCLE_LABELS.core);
    expect(rows[0].color).toBe(MUSCLE_COLORS.core);

    const chest = rows.find((r) => r.muscle === 'chest')!;
    expect(chest.weeklySets).toBe(10);
    expect(chest.status).toBe('optimal');
    expect(chest.statusLabel).toBe('в норме');
    expect(chest.intensity).toBe(50);

    const shoulders = rows.find((r) => r.muscle === 'shoulders')!;
    expect(shoulders.hasData).toBe(false);
    expect(shoulders.statusLabel).toBe('нет данных');
    expect(shoulders.intensity).toBeNull();
  });

  it('fullbody/other попадают в легенду как «вне карты» и не получают intensity', () => {
    const rows = buildBodyMapRows(
      [
        { muscle: 'fullbody', sets: 5 },
        { muscle: 'other', sets: 2 },
        { muscle: 'chest', sets: 10 },
      ],
      { level: 'intermediate', weeks: 1 },
    );
    const full = rows.find((r) => r.muscle === 'fullbody')!;
    const other = rows.find((r) => r.muscle === 'other')!;
    expect(full.onMap).toBe(false);
    expect(full.groups).toEqual([]);
    expect(full.intensity).toBeNull();
    expect(full.statusLabel).toBe('вне карты');
    expect(full.label).toBe(MUSCLE_LABELS.fullbody);
    expect(other.onMap).toBe(false);
    expect(other.label).toBe(MUSCLE_LABELS.other);
    expect(rows.find((r) => r.muscle === 'chest')?.intensity).toBe(50);
  });

  it('строки из highlights (без сводки) показывают интенсивность, а не выдуманные подходы', () => {
    const rows = buildBodyMapRowsFromHighlights([
      { group: 'chest', intensity: 70, color: MUSCLE_COLORS.chest },
      { group: 'lats', intensity: 40, color: MUSCLE_COLORS.back },
      { group: 'chest', intensity: 20, color: MUSCLE_COLORS.chest },
      { group: 'bad' as BodyMapGroup, intensity: 50, color: MUSCLE_COLORS.other },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      muscle: 'chest',
      label: BODY_MAP_LABELS.chest,
      hasSetData: false,
      intensity: 70,
      statusLabel: '70%',
    });
    expect(rows[1]).toMatchObject({ muscle: 'back', label: BODY_MAP_LABELS.lats, intensity: 40 });
    expect(buildBodyMapRowsFromHighlights(null)).toEqual([]);
  });

  it('muscleForGroup выбирает самую объёмную каноническую мышцу или дефолт', () => {
    expect(muscleForGroup('upper_back')).toBe('back');
    expect(muscleForGroup('upper_back', [{ muscle: 'traps', sets: 12 }])).toBe('traps');
    expect(
      muscleForGroup('upper_back', [
        { muscle: 'back', sets: 10 },
        { muscle: 'traps', sets: 12 },
      ]),
    ).toBe('traps');
    expect(muscleForGroup('abs')).toBe('core');
  });
});

describe('body-map.engine — периоды и локальные даты', () => {
  it('week — понедельник–воскресенье локально, якорь нормализуется к понедельнику', () => {
    const r = periodRange('week', '2026-12-20'); // воскресенье
    expect(r.from).toBe('2026-12-14');
    expect(r.to).toBe('2026-12-20');
    expect(r.anchor).toBe('2026-12-14');
    expect(r.prevFrom).toBe('2026-12-07');
    expect(r.prevTo).toBe('2026-12-13');
    expect(r.prevAnchor).toBe('2026-12-07');
    expect(r.nextAnchor).toBe('2026-12-21');
    expect(r.label).toContain('14.12');
    expect(r.label).toContain('20.12');
    expect(r.label).toContain('2026');
  });

  it('week на стыке годов не уезжает в UTC и показывает оба года', () => {
    const r = periodRange('week', '2026-01-01'); // четверг
    expect(r.from).toBe('2025-12-29');
    expect(r.to).toBe('2026-01-04');
    expect(r.prevFrom).toBe('2025-12-22');
    expect(r.prevTo).toBe('2025-12-28');
    expect(r.label).toContain('29.12.2025');
    expect(r.label).toContain('04.01.2026');
  });

  it('month — календарный месяц, високосный февраль и переход через год', () => {
    const feb = periodRange('month', '2026-02-15');
    expect(feb.from).toBe('2026-02-01');
    expect(feb.to).toBe('2026-02-28');
    expect(feb.prevFrom).toBe('2026-01-01');
    expect(feb.prevTo).toBe('2026-01-31');
    expect(feb.prevAnchor).toBe('2026-01-01');
    expect(feb.nextAnchor).toBe('2026-03-01');
    expect(feb.label.toLowerCase()).toContain('феврал');

    const leap = periodRange('month', '2024-02-10');
    expect(leap.to).toBe('2024-02-29');

    const jan = periodRange('month', '2026-01-10');
    expect(jan.prevFrom).toBe('2025-12-01');
    expect(jan.prevTo).toBe('2025-12-31');
    expect(jan.prevAnchor).toBe('2025-12-01');
    expect(jan.nextAnchor).toBe('2026-02-01');
  });

  it('year — календарный год, prev/next якоря', () => {
    const y = periodRange('year', '2026-12-20');
    expect(y.from).toBe('2026-01-01');
    expect(y.to).toBe('2026-12-31');
    expect(y.prevFrom).toBe('2025-01-01');
    expect(y.prevTo).toBe('2025-12-31');
    expect(y.prevAnchor).toBe('2025-01-01');
    expect(y.nextAnchor).toBe('2027-01-01');
    expect(y.label).toBe('2026 год');
  });

  it('all — без границ и без предыдущего периода', () => {
    const a = periodRange('all', '2026-12-20');
    expect(a.from).toBe('');
    expect(a.to).toBe('');
    expect(a.prevFrom).toBe('');
    expect(a.prevTo).toBe('');
    expect(a.label).toBe('Всё время');
    expect(a.anchor).toBe('2026-12-20');
  });

  it('битый якорь не ломает диапазон', () => {
    const r = periodRange('week', '2026-13-99');
    expect(/^\d{4}-\d{2}-\d{2}$/.test(r.from)).toBe(true);
    expect(/^\d{4}-\d{2}-\d{2}$/.test(r.to)).toBe(true);
    const m = periodRange('month', 'not-a-date');
    expect(/^\d{4}-\d{2}-01$/.test(m.from)).toBe(true);
  });

  it('workoutsForPeriod фильтрует по локальному диапазону', () => {
    const list = [mkWorkout('2026-12-13'), mkWorkout('2026-12-14'), mkWorkout('2026-12-20'), mkWorkout('2026-12-21')];
    const week = workoutsForPeriod(list, 'week', '2026-12-20');
    expect(week.map((w) => w.date)).toEqual(['2026-12-14', '2026-12-20']);
    expect(workoutsForPeriod(list, 'all', '2026-12-20')).toHaveLength(4);
  });
});

describe('body-map.engine — полоса недели и серия', () => {
  it('weekStrip: 7 дней Пн–Вс, тренировки, сегодня и будущее', () => {
    const workouts = [mkWorkout('2026-12-14'), mkWorkout('2026-12-14', { id: 'w2' }), mkWorkout('2026-12-16')];
    const strip = weekStrip(workouts, '2026-12-14', '2026-12-16');
    expect(strip).toHaveLength(7);
    expect(strip.map((c) => c.weekday)).toEqual(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']);
    expect(strip[0]).toMatchObject({ date: '2026-12-14', sessions: 2, trained: true, isToday: false });
    expect(strip[2]).toMatchObject({ date: '2026-12-16', sessions: 1, trained: true, isToday: true });
    expect(strip[3]).toMatchObject({ date: '2026-12-17', sessions: 0, trained: false, isFuture: true });
    expect(strip[6].date).toBe('2026-12-20');
  });

  it('streakWeeks без цели — факт недель с тренировками, перерыв обрывает', () => {
    expect(streakWeeks([], undefined, '2026-12-16')).toBe(0);
    const active = [mkWorkout('2026-11-30'), mkWorkout('2026-12-07'), mkWorkout('2026-12-14')];
    expect(streakWeeks(active, undefined, '2026-12-16')).toBe(3);
    // В текущую неделю ещё не тренировались — серия с прошлой недели не рвётся.
    const beforeToday = [mkWorkout('2026-11-30'), mkWorkout('2026-12-07')];
    expect(streakWeeks(beforeToday, undefined, '2026-12-16')).toBe(2);
    // Пропущенная полная неделя — серия только с текущей.
    const withGap = [mkWorkout('2026-11-30'), mkWorkout('2026-12-14')];
    expect(streakWeeks(withGap, undefined, '2026-12-16')).toBe(1);
  });

  it('streakWeeks с целью N трен./нед: текущая неделя в процессе не обрывает серию', () => {
    const workouts = [
      mkWorkout('2026-11-30', { id: 'a1' }),
      mkWorkout('2026-11-30', { id: 'a2' }),
      mkWorkout('2026-12-01', { id: 'a3' }),
      mkWorkout('2026-12-07', { id: 'b1' }),
      mkWorkout('2026-12-08', { id: 'b2' }),
      mkWorkout('2026-12-09', { id: 'b3' }),
      mkWorkout('2026-12-14', { id: 'c1' }),
    ];
    expect(streakWeeks(workouts, 3, '2026-12-16')).toBe(2);
    expect(streakWeeks(workouts, 4, '2026-12-16')).toBe(0);
    const done = [...workouts, mkWorkout('2026-12-15', { id: 'c2' }), mkWorkout('2026-12-16', { id: 'c3' })];
    expect(streakWeeks(done, 3, '2026-12-16')).toBe(3);
  });
});

describe('body-map.engine — KPI и честные дельты', () => {
  it('пустой период: нули, null-средние, без NaN', () => {
    const kpi = buildSummaryKpi([]);
    expect(kpi.sessions).toBe(0);
    expect(kpi.sets).toBe(0);
    expect(kpi.tonnageKg).toBe(0);
    expect(kpi.durationMin).toBe(0);
    expect(kpi.durationMeasuredSessions).toBe(0);
    expect(kpi.avgSessionMin).toBeNull();
    expect(kpi.densityKgPerMin).toBeNull();
    expect(kpi.delta).toBeNull();
    expect(Number.isFinite(kpi.tonnageKg)).toBe(true);
  });

  it('время считается только по измеренным duration > 0 (0/undefined не среднее)', () => {
    const workouts = [
      mkWorkout('2026-12-14', { id: 'a', duration: 60 }),
      mkWorkout('2026-12-15', { id: 'b', duration: 0 }),
      mkWorkout('2026-12-16', { id: 'c', duration: undefined as unknown as number }),
    ];
    const kpi = buildSummaryKpi(workouts);
    expect(kpi.sessions).toBe(3);
    expect(kpi.sets).toBe(3);
    expect(kpi.tonnageKg).toBe(1920);
    expect(kpi.durationMin).toBe(60);
    expect(kpi.durationMeasuredSessions).toBe(1);
    expect(kpi.avgSessionMin).toBe(60);
    expect(kpi.densityKgPerMin).toBe(32);
    expect(kpi.delta).toBeNull(); // базы нет
  });

  it('без измеренного времени средние и плотность — null, а не 0', () => {
    const kpi = buildSummaryKpi([mkWorkout('2026-12-14', { duration: 0 }), mkWorkout('2026-12-15')]);
    expect(kpi.durationMin).toBe(0);
    expect(kpi.durationMeasuredSessions).toBe(0);
    expect(kpi.avgSessionMin).toBeNull();
    expect(kpi.densityKgPerMin).toBeNull();
  });

  it('дельта к прошлому равному периоду: числа и проценты', () => {
    const threeSets = [
      { weight: 80, reps: 8 },
      { weight: 80, reps: 8 },
      { weight: 80, reps: 8 },
    ];
    const cur = [
      mkWorkout('2026-12-14', { id: 'c1', duration: 60, sets: threeSets }),
      mkWorkout('2026-12-15', { id: 'c2', duration: 60, sets: threeSets }),
    ];
    const prev = [mkWorkout('2026-12-07', { id: 'p1', duration: 30, sets: threeSets })];
    const baseline = [mkWorkout('2026-10-01', { id: 'b1', weight: 70, reps: 8 })];
    const summary = buildWorkoutSummary(cur, baseline);
    const kpi = buildSummaryKpi(cur, prev, { baselineWorkouts: baseline, summary });
    expect(kpi.prs).toBe(1);
    expect(kpi.delta).not.toBeNull();
    expect(kpi.delta!.sessions).toMatchObject({ current: 2, previous: 1, delta: 1, pct: 100 });
    expect(kpi.delta!.sets).toMatchObject({ current: 6, previous: 3, delta: 3, pct: 100 });
    expect(kpi.delta!.tonnageKg).toMatchObject({ current: 3840, previous: 1920, delta: 1920, pct: 100 });
    expect(kpi.delta!.durationMin).toMatchObject({ current: 120, previous: 30, delta: 90, pct: 300 });
    // У прошлого периода без базы 0 рекордов — дельту PR не выдумываем.
    expect(kpi.delta!.prs).toBeNull();
  });

  it('нет базы → delta null; время без измерений в одном из периодов → delta.durationMin null', () => {
    const cur = [mkWorkout('2026-12-14', { id: 'c1', duration: 60 })];
    const prevUnmeasured = [mkWorkout('2026-12-07', { id: 'p1', duration: 0 })];
    const kpi = buildSummaryKpi(cur, prevUnmeasured);
    expect(kpi.delta).not.toBeNull();
    expect(kpi.delta!.sessions).not.toBeNull();
    expect(kpi.delta!.durationMin).toBeNull();
    expect(buildSummaryKpi(cur, []).delta).toBeNull();
    expect(buildSummaryKpi(cur, null).delta).toBeNull();
  });

  it('prevSummary можно переиспользовать, не пересчитывая', () => {
    const cur = [mkWorkout('2026-12-14', { id: 'c1', duration: 60 })];
    const prev = [mkWorkout('2026-12-07', { id: 'p1', duration: 60 })];
    const summary = buildWorkoutSummary(cur);
    const prevSummary = buildWorkoutSummary(prev);
    const kpi = buildSummaryKpi(cur, prev, { summary, prevSummary });
    expect(kpi.delta!.sessions).toMatchObject({ current: 1, previous: 1, delta: 0, pct: 0 });
    expect(kpi.sets).toBe(summary.totals.sets);
  });
});
