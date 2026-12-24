import { describe, expect, it } from 'vitest';
import { plannedEntriesToBridgeSessions, runtimeDaysToBridgeSessions } from '../TrainingCalendarTab';

describe('training runtime bridge', () => {
  it('converts BB runtime days to calendar sessions with exact set data', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 3,
      focus: 'BB',
      days: [
        {
          date: '2026-08-05',
          label: 'Нед3 Д1',
          exercises: [
            {
              name: 'Жим',
              muscleGroup: 'chest',
              targetSets: [
                { weight: 80, reps: 10, rir: 2 },
                { weight: 82.5, reps: 8, rir: 1 },
              ],
            },
          ],
        },
      ],
    });

    expect(sessions).toHaveLength(1);
    expect(sessions?.[0].source).toBe('BB');
    expect(sessions?.[0].weekNumber).toBe(3);
    expect(sessions?.[0].exercises[0].sets.map((set: { weightKg: number }) => set.weightKg)).toEqual([80, 82.5]);
    expect(sessions?.[0].totalSets).toBe(2);
  });

  it('maps ARM runtime sessions and planned set targets', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'arm',
      week: 2,
      focus: 'ARM',
      days: [
        {
          date: '2026-10-05',
          label: 'Нед2 Д1',
          durationMin: 55,
          exercises: [
            {
              name: 'Жим',
              muscleGroup: 'chest',
              targetSets: [{ weight: 60, reps: 6, rir: 2 }],
            },
          ],
        },
      ],
    });

    expect(sessions?.[0].source).toBe('ARM');
    expect(sessions?.[0].duration).toBe(55);
    expect(sessions?.[0].exercises[0].sets[0].plannedWeight).toBe(60);
    expect(sessions?.[0].exercises[0].sets[0].plannedReps).toBe(6);
  });

  it('rejects malformed runtime payloads', () => {
    expect(runtimeDaysToBridgeSessions(null)).toBeNull();
    expect(runtimeDaysToBridgeSessions({ days: [] })).toBeNull();
  });
});

describe('даты и объёмы плана — без выдумок', () => {
  const exercises = [{ name: 'Жим', targetSets: [{ weight: 80, reps: 10, rir: 2 }] }];

  it('ставит дни плана на startDate + dayOfWeek, а не на 1/2-е число', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      startDate: '2026-11-02',
      days: [
        { label: 'Д1', dayOfWeek: 0, exercises },
        { label: 'Д2', dayOfWeek: 2, exercises },
      ],
    });

    expect(sessions?.map((s: any) => s.date)).toEqual(['2026-11-02', '2026-11-04']);
    expect(sessions?.[0].date).not.toBe('2026-11-01');
    expect(sessions?.[1].date).not.toBe('2026-11-02');
  });

  it('4-дневный план важнее 3-дневного профиля; старт в среду — Пн на +7', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { daysPerWeek: 3 } } }));

    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      startDate: '2026-11-25',
      days: [0, 2, 4, 5].map((dayOfWeek, index) => ({
        label: `Д${index + 1}`,
        dayOfWeek,
        exercises,
      })),
    });

    expect(sessions?.map((s: any) => s.date)).toEqual([
      '2026-11-30', // Пн до старта → следующая неделя
      '2026-11-25', // старт, Ср
      '2026-11-27', // Пт
      '2026-11-28', // Сб
    ]);
  });

  it('пустой день плана не выводится тренировкой в календаре', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      startDate: '2026-11-23',
      days: [
        { label: 'Пусто', dayOfWeek: 0, exercises: [] },
        { label: 'Ср', dayOfWeek: 2, exercises },
      ],
    });

    expect(sessions?.map((s: any) => s.date)).toEqual(['2026-11-25']);
  });

  it('legacy-день без полного расписания ставится на неделю старта (Пн + dayOfWeek)', () => {
    // Профиль без тренировочных дней: planDatesForIndexes не даёт дат, и
    // срабатывает fallback resolvePlannedDate.
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          training: {
            daysPerWeek: 3,
            schedule: {
              enabled: true,
              scheduleType: 'weekly',
              weeklyDays: [false, false, false, false, false, false, false],
            },
          },
        },
      }),
    );

    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      startDate: '2026-11-25',
      days: [
        { label: 'Сб', dayOfWeek: 5, exercises },
        { label: 'Без дня', exercises },
      ],
    });

    // planDayOfWeeks [5, undefined] неполный → fallback resolvePlannedDate:
    // Пн 11-23 + 5 = Сб 11-28 (раньше было start + 5 = Пн 11-30).
    expect(sessions?.map((s: any) => s.date)).toEqual(['2026-11-28']);
  });

  it('legacy-массив: пустая запись не тренировка; dayOfWeek ""/null не даёт Пн', () => {
    expect(plannedEntriesToBridgeSessions([{ date: '2026-11-02', exercises: [] }])).toEqual([]);
    expect(
      plannedEntriesToBridgeSessions([{ date: '2026-11-02', exercises: [{ name: 'X', targetSets: [] }] }]),
    ).toEqual([]);

    const base = {
      startDate: '2026-11-25',
      exercises: [{ name: 'X', targetSets: [{ weight: 50, reps: 5 }] }],
    };
    expect(plannedEntriesToBridgeSessions([{ ...base, dayOfWeek: '' }])).toEqual([]);
    expect(plannedEntriesToBridgeSessions([{ ...base, dayOfWeek: null }])).toEqual([]);
  });

  it('не ставит день плана без даты: дата по индексу — выдумка', () => {
    const sessions = runtimeDaysToBridgeSessions({
      track: 'bb',
      week: 1,
      days: [{ label: 'Без даты', exercises }],
    });

    expect(sessions).toEqual([]);
  });

  it('пропускает явную ISO-дату дня без изменений', () => {
    const sessions = runtimeDaysToBridgeSessions({
      days: [{ label: 'Д', date: '2026-11-15', exercises }],
    });

    expect(sessions?.[0].date).toBe('2026-11-15');
  });

  it('берёт объём и подходы из targetSets, а не из заглушек 3000/15', () => {
    const sessions = plannedEntriesToBridgeSessions([
      {
        date: '2026-11-02',
        focus: 'Жим',
        exercises: [
          {
            name: 'Жим',
            targetSets: [
              { weight: 80, reps: 10 },
              { weight: 82.5, reps: 8 },
            ],
          },
        ],
      },
    ]);

    expect(sessions).toHaveLength(1);
    expect(sessions[0].totalVolume).toBe(1460);
    expect(sessions[0].totalSets).toBe(2);
    expect(sessions[0].totalVolume).not.toBe(3000);
    expect(sessions[0].totalSets).not.toBe(15);
  });

  it('массив плана без дат не превращается в дни по индексу', () => {
    expect(plannedEntriesToBridgeSessions([{ focus: 'День', exercises }])).toEqual([]);
  });
});
