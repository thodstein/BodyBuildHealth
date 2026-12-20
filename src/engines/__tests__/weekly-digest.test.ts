import { describe, it, expect } from 'vitest';
import {
  buildWeeklyDigest,
  computeStreakWeeks,
  formatTonnage,
  formatWeeklyDigestText,
  nextWeeklyDigestAt,
} from '../weekly-digest.engine';
import type { WorkoutLog } from '../../core/types';

function mk(date: string, volume = 1000, duration = 60, exercise = 'Жим штанги лёжа'): WorkoutLog {
  return {
    id: date,
    date,
    duration,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${date}_ex`,
        date,
        exerciseId: 'bench',
        exerciseName: exercise,
        sets: [{ weight: 80, reps: 8, rir: 2 }],
        totalVolume: volume,
        estimated1RM: 100,
        isCompound: true,
      },
    ] as any,
  };
}

describe('weekly-digest.engine', () => {
  it('строит неделю Пн–Вс, дельту к прошлой и 7 дней без выдуманных нулей', () => {
    const d = buildWeeklyDigest(
      [mk('2026-12-15', 1000, 60), mk('2026-12-17', 1000, 40), mk('2026-12-08', 1000, 60)],
      '2026-12-20',
      4,
    );
    expect(d.weekStart).toBe('2026-12-14');
    expect(d.weekEnd).toBe('2026-12-20');
    expect(d.sessions).toBe(2);
    // Тоннаж считается по реальным рабочим подходам (80 кг × 8 повт. = 640 кг), а не по полю totalVolume.
    expect(d.volumeKg).toBe(1280);
    expect(d.sets).toBe(2);
    expect(d.durationMin).toBe(100);
    expect(d.prevSessions).toBe(1);
    expect(d.prevVolumeKg).toBe(640);
    expect(d.volumeDeltaPct).toBe(100);
    expect(d.sessionsDelta).toBe(1);
    expect(d.days).toHaveLength(7);
    expect(d.days[0]).toMatchObject({ date: '2026-12-14', weekday: 'Пн', trained: false });
    expect(d.days[1]).toMatchObject({ date: '2026-12-15', trained: true, sessions: 1 });
    expect(d.days[6].weekday).toBe('Вс');
  });

  it('не выдумывает длительность и дельту без базы', () => {
    const d = buildWeeklyDigest([mk('2026-12-16', 500, 0)], '2026-12-20');
    expect(d.durationMin).toBeNull();
    expect(d.volumeDeltaPct).toBeNull();
    expect(d.sessionsDelta).toBeNull();
    expect(d.topExercise).toBeNull();
    const empty = buildWeeklyDigest([], '2026-12-20');
    expect(empty.sessions).toBe(0);
    expect(empty.volumeDeltaPct).toBeNull();
    expect(empty.days.every((day) => !day.trained && day.volumeKg === 0)).toBe(true);
    expect(formatWeeklyDigestText(empty)).toContain('тренировок пока нет');
  });

  it('считает серию недель и не обнуляет её в понедельник до выполнения цели', () => {
    const workouts = [
      mk('2026-12-01'),
      mk('2026-12-02'),
      mk('2026-12-03'),
      mk('2026-12-04'),
      mk('2026-12-08'),
      mk('2026-12-09'),
      mk('2026-12-10'),
      mk('2026-12-11'),
    ];
    expect(computeStreakWeeks(workouts, '2026-12-14', 4)).toBe(2);
    expect(computeStreakWeeks(workouts, '2026-12-14', 5)).toBe(0);
    const threeWeeks = [...workouts, mk('2026-12-15'), mk('2026-12-16'), mk('2026-12-17'), mk('2026-12-18')];
    expect(computeStreakWeeks(threeWeeks, '2026-12-20', 4)).toBe(3);
    expect(computeStreakWeeks(threeWeeks, '2026-12-20', 5)).toBe(0);
  });

  it('topExercise — только реальный прирост e1RM к прошлой неделе', () => {
    const prev = mk('2026-12-08');
    const cur = mk('2026-12-15');
    (cur.exercises[0] as any).estimated1RM = 105;
    const d = buildWeeklyDigest([prev, cur], '2026-12-20');
    expect(d.topExercise).toEqual({ name: 'Жим штанги лёжа', e1rm: 105, deltaKg: 5 });
    const same = buildWeeklyDigest(
      [prev, { ...cur, exercises: cur.exercises.map((e) => ({ ...e, estimated1RM: 100 })) } as any],
      '2026-12-20',
    );
    expect(same.topExercise).toBeNull();
  });

  it('nextWeeklyDigestAt — ближайший понедельник 09:00 по локальному времени', () => {
    expect(nextWeeklyDigestAt(new Date(2026, 11, 20, 12, 0), 9).getDay()).toBe(1);
    expect(nextWeeklyDigestAt(new Date(2026, 11, 20, 12, 0), 9).getDate()).toBe(21);
    expect(nextWeeklyDigestAt(new Date(2026, 11, 21, 8, 0), 9).getDate()).toBe(21);
    expect(nextWeeklyDigestAt(new Date(2026, 11, 21, 9, 0), 9).getDate()).toBe(28);
    expect(nextWeeklyDigestAt(new Date(2026, 11, 21, 9, 1), 9).getDate()).toBe(28);
  });

  it('formatTonnage/formatWeeklyDigestText без NaN и с дельтой', () => {
    expect(formatTonnage(850)).toContain('кг');
    expect(formatTonnage(12400)).toContain('т');
    const d = buildWeeklyDigest([mk('2026-12-15', 1000), mk('2026-12-08', 1000)], '2026-12-20');
    const txt = formatWeeklyDigestText(d);
    expect(txt).toContain('1 тренировка');
    expect(txt).toContain('640 кг');
    expect(txt).toMatch(/тоннаж как на прошлой неделе/);
    expect(txt).not.toMatch(/NaN|undefined/);
  });
});
