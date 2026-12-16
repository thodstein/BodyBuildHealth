/**
 * training-calendar-today-manual.test.ts — «сегодня» и ручная отметка в календаре.
 *
 * Ловится два дефекта:
 *  1) плановая тренировка «сегодня» с 00:00 была «Пропущено» и портила compliance
 *     месяца (будущие дни тоже сидели в знаменателе);
 *  2) ручная отметка «✓ Отм.» (пустой виртуальный лог) давала 0 % и статус
 *     «Пропущено» — день не закрывался, хотя пользователь подтвердил тренировку.
 *
 * Ручная отметка не выдумывает объём: факт остаётся 0 кг, статус — done.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildActualMapFromWorkoutLogs,
  buildPlannedMapFromBridgeSessions,
  generateCalendarMonth,
  generateTrainingCalendar,
  getMesocycleOverview,
} from '../training-calendar.engine';
import { plannedEntriesToBridgeSessions } from '../../ui/screens/TrainingScreen_parts/TrainingCalendarTab';

const TODAY = '2026-12-12';
const RANGE = { start: '2026-12-01', end: '2026-12-31' } as const;

const planned = () =>
  buildPlannedMapFromBridgeSessions(
    [
      { date: '2026-12-10', focus: 'Низ', exercises: [{ exerciseName: 'Присед' }], totalSets: 3, totalVolume: 300 },
      { date: TODAY, focus: 'Верх', exercises: [{ exerciseName: 'Жим' }], totalSets: 3, totalVolume: 300 },
      { date: '2026-12-13', focus: 'Низ', exercises: [{ exerciseName: 'Тяга' }], totalSets: 3, totalVolume: 300 },
    ],
    RANGE.start,
    RANGE.end,
  );

const completedPast = () =>
  buildActualMapFromWorkoutLogs(
    [
      {
        date: '2026-12-10',
        duration: 60,
        exercises: [{ exerciseName: 'Присед', sets: [{}, {}, {}], totalVolume: 300 }],
      },
    ],
    RANGE.start,
    RANGE.end,
  );

const dayOf = (month: ReturnType<typeof generateTrainingCalendar>, date: string) =>
  month.weeks.flat().find((day) => day.date === date);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 0, 5, 0));
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('generateTrainingCalendar — сегодня не «пропущено»', () => {
  it('сегодняшний план — planned, missed только у прошедших дат', () => {
    const month = generateTrainingCalendar(2026, 11, planned(), completedPast());

    expect(dayOf(month, '2026-12-10')?.status).toBe('done');
    expect(dayOf(month, TODAY)?.status).toBe('planned');
    expect(dayOf(month, '2026-12-13')?.status).toBe('planned');
    expect(month.weeks.flat().filter((day) => day.status === 'missed')).toHaveLength(0);
  });

  it('знаменатель compliance — только наступившие/закрытые дни, а не весь месяц', () => {
    const month = generateTrainingCalendar(2026, 11, planned(), completedPast());

    // Прошлый день выполнен, сегодня и будущее в знаменатель не входят.
    expect(month.compliance).toBe(100);
    // Неделя 7–13 декабря: 10-е done, 12-е (сегодня) и 13-е ещё не наступили.
    const week = month.weekSummaries?.find((w) => w.startDate === '2026-12-07');
    expect(week?.compliance).toBe(100);
    expect(week?.dueSessions).toBe(1);

    // Мезо-обзор использует ту же базу dueSessions, а не весь план месяца.
    const overview = getMesocycleOverview(
      'meso',
      'Декабрь',
      RANGE.start,
      RANGE.end,
      (month.weekSummaries ?? []).map((w) => ({
        weekNumber: w.weekNumber,
        plannedSessions: w.plannedSessions,
        dueSessions: w.dueSessions,
        completedSessions: w.completedSessions,
        plannedVolume: w.plannedVolume,
        actualVolume: w.actualVolume,
        mesocyclePhase: w.mesocyclePhase,
      })),
    );
    expect(overview.overallCompliance).toBe(100);
  });

  it('generateCalendarMonth тоже не помечает сегодня пропущенным', () => {
    const month = generateCalendarMonth(
      2026,
      11,
      [
        { date: '2026-12-10', focus: 'Низ', exercises: 3 },
        { date: TODAY, focus: 'Верх', exercises: 3 },
        { date: '2026-12-13', focus: 'Низ', exercises: 3 },
      ],
      [{ date: '2026-12-10', completed: true, duration: 60, volume: 300 }],
    );

    expect(dayOf(month, TODAY)?.status).toBe('planned');
    expect(dayOf(month, '2026-12-13')?.status).toBe('planned');
    expect(month.compliance).toBe(100);
  });
});

describe('ручная отметка «✓ Отм.»', () => {
  it('маркер manual доходит из лога до actualMap', () => {
    const actual = buildActualMapFromWorkoutLogs(
      [{ date: TODAY, id: `cal_man_${TODAY}`, split: 'manual', exercises: [], duration: 60 }],
      RANGE.start,
      RANGE.end,
    );
    expect(actual.get(TODAY)?.manual).toBe(true);
  });

  it('закрывает плановый день как done без выдуманного объёма', () => {
    const actual = buildActualMapFromWorkoutLogs(
      [{ date: TODAY, id: `cal_man_${TODAY}`, split: 'manual', exercises: [], duration: 60 }],
      RANGE.start,
      RANGE.end,
    );
    // Только сегодняшний день в плане: проверяем вклад ручной отметки, а не
    // пропущенную прошлую тренировку (она честно тянет compliance вниз).
    const plannedToday = buildPlannedMapFromBridgeSessions(
      [{ date: TODAY, focus: 'Верх', exercises: [{ exerciseName: 'Жим' }], totalSets: 3, totalVolume: 300 }],
      RANGE.start,
      RANGE.end,
    );
    const month = generateTrainingCalendar(2026, 11, plannedToday, actual);
    const day = dayOf(month, TODAY);

    expect(day?.actualCompleted).toBe(true);
    expect(day?.status).toBe('done');
    expect(day?.compliance).toBe(100);
    // Объём и подходы не выдуманы: ручная отметка их не вводит.
    expect(day?.actualVolume).toBe(0);
    expect(day?.actualSets).toBe(0);
    expect(month.totalVolume).toBe(0);
    expect(month.compliance).toBe(100);
  });
});

describe('внеплановая тренировка не маскирует пропуск', () => {
  it('пропущенный план + закрытая внеплановая — compliance 0, а не 100', () => {
    const plannedMissed = buildPlannedMapFromBridgeSessions(
      [{ date: '2026-12-07', focus: 'Низ', exercises: [{ exerciseName: 'Присед' }], totalSets: 3, totalVolume: 300 }],
      RANGE.start,
      RANGE.end,
    );
    const unplannedDone = buildActualMapFromWorkoutLogs(
      [
        {
          date: '2026-12-09',
          duration: 60,
          exercises: [{ exerciseName: 'Жим', sets: [{}], totalVolume: 300 }],
        },
      ],
      RANGE.start,
      RANGE.end,
    );

    const month = generateTrainingCalendar(2026, 11, plannedMissed, unplannedDone);

    expect(dayOf(month, '2026-12-07')?.status).toBe('missed');
    expect(dayOf(month, '2026-12-09')?.status).toBe('done');
    // Внеплановая тренировка остаётся в объёме месяца, но не в числителе compliance.
    expect(month.totalCompleted).toBe(0);
    expect(month.compliance).toBe(0);
    expect(month.totalVolume).toBe(300);

    const week = month.weekSummaries?.find((w) => w.startDate === '2026-12-07');
    expect(week?.dueSessions).toBe(1);
    expect(week?.completedSessions).toBe(0);
    expect(week?.compliance).toBe(0);
  });
  it('частичная тренировка (150 из 300 кг) не идёт в числитель compliance', () => {
    const plannedPartial = buildPlannedMapFromBridgeSessions(
      [{ date: '2026-12-07', focus: 'Низ', exercises: [{ exerciseName: 'Присед' }], totalSets: 3, totalVolume: 300 }],
      RANGE.start,
      RANGE.end,
    );
    const halfDone = buildActualMapFromWorkoutLogs(
      [{ date: '2026-12-07', duration: 60, exercises: [{ exerciseName: 'Присед', sets: [{}], totalVolume: 150 }] }],
      RANGE.start,
      RANGE.end,
    );

    const month = generateTrainingCalendar(2026, 11, plannedPartial, halfDone);

    expect(dayOf(month, '2026-12-07')?.status).toBe('partial');
    expect(month.totalCompleted).toBe(0);
    expect(month.compliance).toBe(0);
    expect(month.totalVolume).toBe(150);
  });

  it('generateCalendarMonth: внеплановая тренировка тоже не в числителе compliance', () => {
    const month = generateCalendarMonth(
      2026,
      11,
      [{ date: '2026-12-07', focus: 'Низ', exercises: 3 }],
      [{ date: '2026-12-09', completed: true, duration: 60, volume: 300 }],
    );

    expect(dayOf(month, '2026-12-09')?.status).toBe('done');
    expect(month.totalCompleted).toBe(0);
    expect(month.compliance).toBe(0);
    // Объём месяца по-прежнему учитывает факт.
    expect(month.totalVolume).toBe(300);
  });
});

describe('невозможная дата дня плана', () => {
  it('2026-13-99 не считается датой и уходит в fallback startDate + dayOfWeek', () => {
    const sessions = plannedEntriesToBridgeSessions([
      {
        date: '2026-13-99',
        startDate: '2026-01-05', // понедельник
        dayOfWeek: 0,
        exercises: [{ name: 'Присед', targetSets: [{ weight: 100, reps: 5 }] }],
      },
    ]);

    expect(sessions).toHaveLength(1);
    expect(sessions[0].date).toBe('2026-01-05');
  });

  it('без валидного startDate невозможная дата не превращается в «1-е число»', () => {
    expect(
      plannedEntriesToBridgeSessions([
        {
          date: '2026-13-99',
          exercises: [{ name: 'Присед', targetSets: [{ weight: 100, reps: 5 }] }],
        },
      ]),
    ).toEqual([]);
  });
});
