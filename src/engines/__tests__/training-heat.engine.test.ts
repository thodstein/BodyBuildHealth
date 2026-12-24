/**
 * training-heat.engine — реальная карта тренировок и блоки «сейчас/пропущено/далее».
 *
 * Проверяем свойства, которые видит человек:
 *  1. день плана привязан к дате якорем и расписанием, без выдуманных дат;
 *  2. прошедший день без факта → «пропущено», сегодня → «сегодня», будущее → «план»;
 *  3. сегодняшняя тренировка не «пропущена» с полуночи;
 *  4. тепловая карта считает ФАКТ (подходы/тоннаж), а не план;
 *  5. дни недели агрегируются по фактическим сессиям;
 *  6. интенсивность 0 — только когда тренировки не было.
 */
import { describe, it, expect } from 'vitest';
import {
  actualByDateFromWorkouts,
  buildMonthHeat,
  buildPlanSessions,
  buildWeekHeat,
  classifyPlanSessions,
  heatStatus,
  intensityBucket,
  planDatesByIndex,
  planExerciseRows,
  planRowsTotals,
  planSessionsForRange,
  weekdayHeat,
  type SessionActual,
} from '../training-heat.engine';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  buildActualMapFromWorkoutLogs,
  buildPlannedMapFromBridgeSessions,
  generateTrainingCalendar,
} from '../training-calendar.engine';

const TODAY = '2026-12-13'; // воскресенье
const training4 = { daysPerWeek: 4, schedule: null } as any;

const slot = (label: string, name: string, sets = 3, weight = 80) => ({
  label,
  dayOfWeek: undefined,
  exercises: [
    {
      name,
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: Array.from({ length: sets }, () => ({ weight, reps: 8, rir: 2 })),
    },
  ],
});
const day = (label: string, name: string, dayOfWeek?: number, sets = 3, weight = 80) => ({
  ...slot(label, name, sets, weight),
  ...(dayOfWeek == null ? {} : { dayOfWeek }),
});

const actual = (date: string, sets: number, volume: number, exercises = 1): SessionActual => ({
  date,
  sets,
  volume,
  durationMin: 60,
  exercises,
});

describe('даты дней плана', () => {
  it('берёт явную дату слота, остальные — из якоря по графику', () => {
    const days = [
      { ...day('Д1', 'Жим', 0), date: '2026-12-07' },
      day('Д2', 'Тяга', 2),
      day('Д3', 'Присед', 4),
      day('Д4', 'Тяга-2', 6),
    ];
    const dates = planDatesByIndex({ days, startDate: '2026-12-07', training: training4 });
    expect(dates[0]).toBe('2026-12-07');
    expect(dates[1]).toBe('2026-12-09');
    expect(dates[2]).toBe('2026-12-11');
    expect(dates[3]).toBe('2026-12-13');
  });

  it('без якоря и расписания дата не выдумывается', () => {
    const dates = planDatesByIndex({ days: [day('Д1', 'Жим')], startDate: undefined, training: null });
    expect(dates).toEqual([null]);
  });

  it('legacy-день с dayOfWeek ставится на неделю старта (как календарь)', () => {
    // Полного уникального расписания нет (один день) → действует правило
    // «понедельник недели старта + dayOfWeek»; день до старта уезжает на +7.
    const dates = planDatesByIndex({
      days: [day('Д1', 'Жим', 5), day('Д2', 'Тяга', 1)],
      startDate: '2026-11-25', // среда
      training: null,
    });
    expect(dates).toEqual(['2026-11-28', '2026-12-01']);
  });

  it('битая явная дата игнорируется (2026-02-31 не дата)', () => {
    const dates = planDatesByIndex({
      days: [{ ...day('Д1', 'Жим'), date: '2026-02-31' }],
      startDate: undefined,
      training: null,
    });
    expect(dates).toEqual([null]);
  });
});

describe('строки упражнений', () => {
  it('подходы = длина targetSets, RIR из первого подхода', () => {
    const rows = planExerciseRows({
      exercises: [{ name: 'Жим', targetSets: [{ weight: 82.5, reps: 6, rir: 1 }], restSec: 120 }],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Жим', sets: 1, reps: 6, weight: 82.5, rir: 1, restSec: 120 });
  });

  it('нет RIR в плане — null, а не выдуманные 2', () => {
    const rows = planExerciseRows({ exercises: [{ name: 'Тяга', targetSets: [{ weight: 100, reps: 5 }] }] });
    expect(rows[0].rir).toBeNull();
  });

  it('legacy-форма (sets/reps/weight в упражнении) читается', () => {
    const rows = planExerciseRows({ exercises: [{ name: 'Присед', sets: 5, reps: 5, weight: 140 }] });
    expect(rows[0]).toMatchObject({ sets: 5, reps: 5, weight: 140, rir: null });
  });

  it('повторы-диапазон «8-12» дают нижнюю границу, а не 0 и не «0 кг»', () => {
    // Микроцикл пишет повторы строкой; Number('8-12') → NaN → 0 → «0 кг».
    const rows = planExerciseRows({
      exercises: [{ name: 'Жим', sets: 4, reps: '8-12', weight: 60 }],
    });
    expect(rows[0]).toMatchObject({ sets: 4, reps: 8, weight: 60 });
    expect(planRowsTotals(rows).volume).toBe(4 * 8 * 60);
  });

  it('нечисловые повторы не превращаются в выдуманный тоннаж', () => {
    const rows = planExerciseRows({ exercises: [{ name: 'Планка', sets: 3, reps: 'до отказа', weight: 0 }] });
    expect(rows[0].reps).toBe(0);
    expect(planRowsTotals(rows).volume).toBe(0);
  });

  it('пирамида: тоннаж по КАЖДОМУ подходу, а не «первый × N»', () => {
    // Раньше 10×60 / 8×80 / 6×100 давало 3×10×60 = 1800-«по первому» (или 1440
    // при среднем) вместо честных 1840.
    const rows = planExerciseRows({
      exercises: [
        {
          name: 'Жим',
          targetSets: [
            { weight: 60, reps: 10 },
            { weight: 80, reps: 8 },
            { weight: 100, reps: 6 },
          ],
        },
      ],
    });
    expect(rows[0].sets).toBe(3);
    expect(rows[0].volume).toBe(600 + 640 + 600);
    expect(rows[0].repsLabel).toBe('10/8/6');
    expect(rows[0].weightLabel).toBe('60–100 кг');
    expect(rows[0].repsUniform).toBe(false);
    expect(planRowsTotals(rows).volume).toBe(1840);
  });

  it('одинаковые подходы дают «4×8» и один вес', () => {
    const rows = planExerciseRows({
      exercises: [
        {
          name: 'Тяга',
          targetSets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
      ],
    });
    expect(rows[0].repsUniform).toBe(true);
    expect(rows[0].repsLabel).toBe('8');
    expect(rows[0].weightLabel).toBe('80 кг');
  });
});

describe('день с числовым `sets` — не пустой слот', () => {
  it('микроцикл (sets числом) считается содержательным днём', () => {
    // `planDayHasContent` принимает только массивы, поэтому день с 4×8 молча
    // становился «отдыхом»: блоки писали «плана нет», карта — «план не задан».
    const sessions = buildPlanSessions({
      days: [
        {
          label: 'Вс',
          dayOfWeek: 6,
          exercises: [{ name: 'Жим', sets: 4, reps: '8-12', weight: 60, restSeconds: 90 }],
        },
      ],
      startDate: '2026-12-07',
      training: null,
      today: TODAY,
    });
    expect(sessions).not.toHaveLength(0);
    expect(sessions[0].hasContent).toBe(true);
    expect(sessions[0].sets).toBe(4);
    expect(sessions[0].volume).toBe(4 * 8 * 60);
    expect(sessions[0].exercises[0].restSec).toBe(0); // restSeconds движок не знает — это забота адаптера
    const buckets = classifyPlanSessions(sessions, TODAY);
    expect(buckets.current?.date).toBe(TODAY);
  });
});

describe('статус дня', () => {
  it('план в прошлом без факта → пропущено', () => {
    expect(heatStatus({ planned: true, hasActual: false, date: '2026-12-10', today: TODAY })).toBe('missed');
  });
  it('план сегодня → сегодня (не пропущено), завтра → план', () => {
    expect(heatStatus({ planned: true, hasActual: false, date: TODAY, today: TODAY })).toBe('today');
    expect(heatStatus({ planned: true, hasActual: false, date: '2026-12-14', today: TODAY })).toBe('planned');
  });
  it('факт без плана → выполнено', () => {
    expect(heatStatus({ planned: false, hasActual: true, date: '2026-12-10', today: TODAY })).toBe('done');
  });
  it('частичное выполнение (30–79 %) → partial, ниже 30 % → пропущено', () => {
    expect(heatStatus({ planned: true, hasActual: true, date: '2026-12-10', today: TODAY, compliance: 50 })).toBe(
      'partial',
    );
    expect(heatStatus({ planned: true, hasActual: true, date: '2026-12-10', today: TODAY, compliance: 10 })).toBe(
      'missed',
    );
  });
});

describe('блоки: сейчас / пропущено / следующая', () => {
  const days = [day('Д1', 'Жим', 0), day('Д2', 'Тяга', 2), day('Д3', 'Присед', 4), day('Д4', 'Тяга-2', 6)];

  it('текущая — сегодняшняя дата, пропущенные — прошедшие без факта, следующая — ближайшая будущая', () => {
    const actualByDate = new Map<string, SessionActual>([['2026-12-07', actual('2026-12-07', 3, 1920)]]);
    const sessions = buildPlanSessions({
      days,
      startDate: '2026-12-07',
      training: training4,
      actualByDate,
      today: TODAY,
    });
    const buckets = classifyPlanSessions(sessions, TODAY);
    expect(buckets.current?.date).toBe(TODAY);
    expect(buckets.current?.label).toBe('Д4');
    expect(buckets.done.map((s) => s.date)).toEqual(['2026-12-07']);
    expect(buckets.missed.map((s) => s.date)).toEqual(['2026-12-11', '2026-12-09']);
    // План повторяется: после воскресенья снова понедельник (Д1), а не «конец».
    expect(buckets.next?.date).toBe('2026-12-14');
    expect(buckets.next?.label).toBe('Д1');
  });

  it('сегодня отдых — current null, next — ближайший будущий день', () => {
    const sessions = buildPlanSessions({
      days: [day('Д1', 'Жим', 1), day('Д2', 'Тяга', 3)],
      startDate: '2026-12-07',
      training: training4,
      actualByDate: null,
      today: TODAY,
    });
    const buckets = classifyPlanSessions(sessions, TODAY);
    expect(buckets.current).toBeNull();
    expect(buckets.missed.map((s) => s.date)).toEqual(['2026-12-10', '2026-12-08']);
    // Вторник следующей недели — тот же цикл, а не «дальше не запланировано».
    expect(buckets.next?.date).toBe('2026-12-15');
    expect(buckets.next?.label).toBe('Д1');
  });

  it('план старше недели не «заканчивается»: сегодня и следующая есть', () => {
    // Регресс на главную ошибку: «одна дата на день плана» давала пустые блоки
    // уже со второй недели плана, хотя плеер и виджет крутят тот же цикл.
    const sessions = buildPlanSessions({
      days,
      startDate: '2026-11-02', // 6 недель назад
      training: training4,
      actualByDate: new Map(),
      today: TODAY,
    });
    const buckets = classifyPlanSessions(sessions, TODAY);
    expect(buckets.current).not.toBeNull();
    expect(buckets.current?.date).toBe(TODAY);
    expect(buckets.next?.date).toBe('2026-12-14');
    // Прошлое ограничено окном 4 недели: 28 дней / 7 × 4 дня = до 16 вхождений.
    expect(buckets.missed.length).toBeGreaterThan(0);
    expect(buckets.missed.length).toBeLessThanOrEqual(16);
  });

  it('день без даты попадает в undated, а не в «пропущено»', () => {
    const sessions = buildPlanSessions({ days: [day('Д1', 'Жим')], training: null, today: TODAY });
    const buckets = classifyPlanSessions(sessions, TODAY);
    expect(buckets.missed).toHaveLength(0);
    expect(buckets.undated).toHaveLength(1);
  });
});

describe('интенсивность', () => {
  it('0 — тренировки не было, самый тяжёлый день периода — 4', () => {
    expect(intensityBucket(0, 20)).toBe(0);
    expect(intensityBucket(-5, 20)).toBe(0);
    expect(intensityBucket(20, 20)).toBe(4);
    expect(intensityBucket(10, 20)).toBe(3);
    expect(intensityBucket(5, 20)).toBe(2);
    expect(intensityBucket(2, 20)).toBe(1);
  });
});

describe('месячная тепловая карта', () => {
  const days = [day('Д1', 'Жим', 0), day('Д2', 'Тяга', 2), day('Д3', 'Присед', 4), day('Д4', 'Тяга-2', 6)];
  const sessions = buildPlanSessions({ days, startDate: '2026-12-07', training: training4, today: TODAY });
  const actualByDate = new Map<string, SessionActual>([
    ['2026-12-07', actual('2026-12-07', 3, 1920)],
    ['2026-12-09', actual('2026-12-09', 6, 3840)],
  ]);

  it('сетка Пн…Вс: 7 колонок, дни месяца на своих местах', () => {
    const heat = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate, today: TODAY });
    expect(heat.weeks.every((week) => week.length === 7)).toBe(true);
    // 1 декабря 2026 — вторник: первый понедельник недели пустой.
    expect(heat.weeks[0][0]).toBeNull();
    expect(heat.weeks[0][1]?.date).toBe('2026-12-01');
    expect(heat.cells).toHaveLength(31);
  });

  it('считает факт, а не план: выполнено/пропущено/тоннаж', () => {
    const heat = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate, today: TODAY });
    expect(heat.doneSessions).toBe(2);
    // Пропущен только 11.12 (Д3): сегодня тренировка ещё не «пропущена».
    expect(heat.missedSessions).toBe(1);
    const todayCell = heat.cells.find((cell) => cell.isToday)!;
    expect(todayCell.status).toBe('today');
    expect(todayCell.hasPlan).toBe(true);
    expect(heat.totalSets).toBe(9);
    expect(heat.totalVolume).toBe(5760);
    // Знаменатель — наступившие дни: 07, 09 (закрыты) и 11 (пропущен) → 2/3.
    expect(heat.compliance).toBe(67);
  });

  it('интенсивность в месяце относительна максимуму подходов', () => {
    const heat = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate, today: TODAY });
    const heavy = heat.cells.find((cell) => cell.date === '2026-12-09')!;
    const light = heat.cells.find((cell) => cell.date === '2026-12-07')!;
    // 1 декабря — вторник: в недельном плане Пн/Ср/Пт/Вс это день отдыха.
    const rest = heat.cells.find((cell) => cell.date === '2026-12-01')!;
    expect(heavy.intensity).toBe(4);
    expect(light.intensity).toBe(3);
    expect(rest.intensity).toBe(0);
    expect(rest.status).toBe('rest');
    expect(rest.hasPlan).toBe(false);
  });

  it('внеплановая тренировка не закрывает пропущенный день в compliance', () => {
    const extra = new Map(actualByDate);
    extra.set('2026-12-10', actual('2026-12-10', 4, 2000)); // внеплановый четверг
    const heat = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate: extra, today: TODAY });
    expect(heat.actualSessions).toBe(3);
    expect(heat.doneSessions).toBe(2);
    expect(heat.missedSessions).toBe(1);
    expect(heat.compliance).toBe(67);
  });

  it('метрика интенсивности: подходы и тоннаж дают разные цвета', () => {
    // День A: 10 подходов по 20 кг = 200 кг. День B: 2 подхода по 150 кг = 300 кг.
    // По подходам максимум — A, по тоннажу — B.
    const actuals = new Map<string, SessionActual>([
      ['2026-12-07', actual('2026-12-07', 10, 200)],
      ['2026-12-09', actual('2026-12-09', 2, 300)],
    ]);
    const bySets = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate: actuals, today: TODAY });
    const byVolume = buildMonthHeat({
      year: 2026,
      month: 11,
      sessions,
      actualByDate: actuals,
      today: TODAY,
      intensityBy: 'volume',
    });
    const setsA = bySets.cells.find((cell) => cell.date === '2026-12-07')!;
    const setsB = bySets.cells.find((cell) => cell.date === '2026-12-09')!;
    const volA = byVolume.cells.find((cell) => cell.date === '2026-12-07')!;
    const volB = byVolume.cells.find((cell) => cell.date === '2026-12-09')!;
    expect(setsA.intensity).toBe(4);
    expect(setsB.intensity).toBe(1);
    expect(volA.intensity).toBe(3);
    expect(volB.intensity).toBe(4);
  });

  it('день недели агрегируется по фактическим сессиям', () => {
    const heat = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate, today: TODAY });
    const monday = heat.weekday[0];
    const wednesday = heat.weekday[2];
    expect(monday.sessions).toBe(1);
    expect(monday.sets).toBe(3);
    expect(wednesday.sets).toBe(6);
    expect(wednesday.avgSets).toBe(6);
    expect(heat.weekday[5].sessions).toBe(0);
    expect(heat.weekday[5].intensity).toBe(0);
  });
});

describe('недельная карта', () => {
  it('ровно 7 ячеек Пн…Вс и сумма по факту', () => {
    const sessions = buildPlanSessions({
      days: [day('Д1', 'Жим', 0)],
      startDate: '2026-12-07',
      training: training4,
      today: TODAY,
    });
    const heat = buildWeekHeat({
      weekStart: '2026-12-13',
      sessions,
      actualByDate: new Map([['2026-12-07', actual('2026-12-07', 3, 1920)]]),
      today: TODAY,
    });
    expect(heat.weekStart).toBe('2026-12-07');
    expect(heat.cells).toHaveLength(7);
    expect(heat.cells[0].date).toBe('2026-12-07');
    expect(heat.cells[6].isToday).toBe(true);
    expect(heat.doneSessions).toBe(1);
    expect(heat.totalVolume).toBe(1920);
  });
});

describe('факт из журнала', () => {
  it('WorkoutSession: подходы и тоннаж из сессии', () => {
    const map = actualByDateFromWorkouts([
      { date: '2026-12-07', totalSets: 12, totalVolume: 6400, durationMin: 65, exercises: [{}, {}] },
    ]);
    expect(map.get('2026-12-07')).toEqual({
      date: '2026-12-07',
      sets: 12,
      volume: 6400,
      durationMin: 65,
      exercises: 2,
    });
  });

  it('WorkoutLog без totalSets: подходы по упражнениям, тоннаж по подходам', () => {
    const map = actualByDateFromWorkouts([
      {
        date: '2026-12-07',
        exercises: [
          {
            sets: [
              { weightKg: 80, reps: 8 },
              { weightKg: 80, reps: 8 },
            ],
          },
          { sets: [{ weightKg: 100, reps: 5 }] },
        ],
      },
    ]);
    expect(map.get('2026-12-07')?.sets).toBe(3);
    expect(map.get('2026-12-07')?.volume).toBe(80 * 8 * 2 + 100 * 5);
  });

  it('две тренировки в один день суммируются, битая дата отбрасывается', () => {
    const map = actualByDateFromWorkouts([
      { date: '2026-12-07', totalSets: 3, totalVolume: 1000 },
      { date: '2026-12-07', totalSets: 4, totalVolume: 2000 },
      { date: '2026-02-31', totalSets: 9, totalVolume: 9000 },
      { date: 'не дата', totalSets: 9, totalVolume: 9000 },
    ]);
    expect(map.size).toBe(1);
    expect(map.get('2026-12-07')?.sets).toBe(7);
    expect(map.get('2026-12-07')?.volume).toBe(3000);
  });

  it('ручная отметка из журнала (cal_man_ / split=manual / manual) сохраняет флаг manual', () => {
    const map = actualByDateFromWorkouts([
      { id: 'cal_man_2026-12-09', date: '2026-12-09', split: 'manual', exercises: [] },
      { date: '2026-12-10', manual: true, exercises: [] },
    ]);
    expect(map.get('2026-12-09')?.manual).toBe(true);
    expect(map.get('2026-12-10')?.manual).toBe(true);
    // Без флага manual день плана с sets=0 считался бы «пропущенным».
    const sessions = buildPlanSessions({
      days: [day('Д1', 'Жим', 2)],
      startDate: '2026-12-07',
      training: null,
      actualByDate: map,
      today: '2026-12-13',
    });
    expect(sessions.find((s) => s.date === '2026-12-09')?.status).toBe('done');
  });

  it('мусор на входе — пустая карта, а не падение', () => {
    expect(actualByDateFromWorkouts(null).size).toBe(0);
    expect(actualByDateFromWorkouts('nope').size).toBe(0);
    expect(actualByDateFromWorkouts([{}]).size).toBe(0);
  });
});

describe('ручные отметки календаря', () => {
  const days = [day('Д1', 'Жим', 0), day('Д2', 'Тяга', 2)];

  it('отмеченный вручную день закрыт, но без выдуманного тоннажа', () => {
    const manual = new Map<string, SessionActual>([
      ['2026-12-09', { date: '2026-12-09', sets: 0, volume: 0, durationMin: 0, exercises: 0, manual: true }],
    ]);
    const sessions = buildPlanSessions({
      days,
      startDate: '2026-12-07',
      training: null,
      actualByDate: manual,
      today: '2026-12-13',
    });
    const marked = sessions.find((s) => s.date === '2026-12-09')!;
    expect(marked.status).toBe('done');
    expect(marked.sets).toBe(3); // план остаётся планом
    expect(marked.actual?.sets).toBe(0); // а факта-объёма нет
    const buckets = classifyPlanSessions(sessions, '2026-12-13');
    expect(buckets.missed.map((s) => s.date)).not.toContain('2026-12-09');
    expect(buckets.done.map((s) => s.date)).toContain('2026-12-09');
  });

  it('внеплановая ручная отметка: день выполнен, но не закрывает пропущенный плановый', () => {
    const manual = new Map<string, SessionActual>([
      ['2026-12-10', { date: '2026-12-10', sets: 0, volume: 0, durationMin: 0, exercises: 0, manual: true }],
    ]);
    const sessions = buildPlanSessions({
      days,
      startDate: '2026-12-07',
      training: null,
      actualByDate: manual,
      today: '2026-12-13',
    });
    const heat = buildMonthHeat({ year: 2026, month: 11, sessions, actualByDate: manual, today: '2026-12-13' });
    const cell = heat.cells.find((c) => c.date === '2026-12-10')!;
    expect(cell.status).toBe('done');
    expect(cell.manualDone).toBe(true);
    expect(cell.actualVolume).toBe(0);
    expect(heat.actualSessions).toBe(1);
    // Плановый понедельник 07.12 и среда 09.12 остались пропущенными.
    expect(heat.missedSessions).toBe(2);
    expect(heat.compliance).toBe(0);
  });

  it('пустой слот без содержания не попадает в корзину done, даже если в дату была тренировка', () => {
    const emptySlot = {
      dayIndex: 0,
      date: '2026-12-10',
      label: 'Отдых',
      exerciseCount: 0,
      sets: 0,
      volume: 0,
      durationMin: null,
      exercises: [],
      actual: { date: '2026-12-10', sets: 4, volume: 2000, durationMin: 60, exercises: 1 },
      status: 'done',
      hasContent: false,
    } as any;
    expect(classifyPlanSessions([emptySlot], '2026-12-13').done).toHaveLength(0);
  });

  it('день недели считает ручную отметку сессией, но не подходами', () => {
    const cells = buildWeekHeat({
      weekStart: '2026-12-07',
      sessions: [],
      actualByDate: new Map([
        ['2026-12-10', { date: '2026-12-10', sets: 0, volume: 0, durationMin: 0, exercises: 0, manual: true }],
      ]),
      today: '2026-12-13',
    }).cells;
    const thursday = weekdayHeat(cells)[3];
    expect(thursday.sessions).toBe(1);
    expect(thursday.sets).toBe(0);
    expect(thursday.intensity).toBe(0);
  });
});

describe('единый compliance: хаб ↔ календарь', () => {
  const DATE = '2026-12-10';
  const RANGE = { start: '2026-12-01', end: '2026-12-31' } as const;
  const plannedExercise = {
    name: 'Присед',
    // 4 подхода × (25 кг × 4 повтора) = 400 кг тоннажа.
    targetSets: Array.from({ length: 4 }, () => ({ weight: 25, reps: 4 })),
  };

  const calendarDay = (actualSets: number, actualVolume: number) => {
    const planned = buildPlannedMapFromBridgeSessions(
      [
        {
          date: DATE,
          focus: 'Низ',
          exercises: [{ exerciseName: 'Присед' }],
          totalSets: 4,
          totalVolume: 400,
        },
      ],
      RANGE.start,
      RANGE.end,
    );
    const actual = buildActualMapFromWorkoutLogs(
      [
        {
          date: DATE,
          duration: 60,
          exercises: [
            {
              exerciseName: 'Присед',
              sets: Array.from({ length: actualSets }, () => ({})),
              totalVolume: actualVolume,
            },
          ],
        },
      ],
      RANGE.start,
      RANGE.end,
    );
    return generateTrainingCalendar(2026, 11, planned, actual)
      .weeks.flat()
      .find((day) => day.date === DATE);
  };

  const hubSession = (actualSets: number, actualVolume: number) => {
    const sessions = buildPlanSessions({
      days: [{ date: DATE, label: 'Низ', exercises: [plannedExercise] }],
      startDate: '2026-12-07',
      training: null,
      actualByDate: new Map([
        [DATE, { date: DATE, sets: actualSets, volume: actualVolume, durationMin: 60, exercises: 1 }],
      ]),
      today: '2026-12-13',
    });
    return sessions.find((session) => session.date === DATE)!;
  };

  it('все подходы при половине тоннажа — done в обоих движках (подходы важнее тоннажа)', () => {
    // Старый календарь смотрел на тоннаж (50 % → partial), хаб — на подходы (100 % → done).
    const hub = hubSession(4, 200);
    const calendar = calendarDay(4, 200);
    expect(hub.sets).toBe(4);
    expect(hub.volume).toBe(400);
    expect(hub.status).toBe('done');
    expect(calendar?.status).toBe('done');
    expect(calendar?.compliance).toBe(100);
  });

  it('половина подходов при полном тоннаже — partial в обоих движках', () => {
    // Старый календарь давал 100 % по тоннажу (done), хаб — 50 % по подходам (partial).
    const hub = hubSession(2, 400);
    const calendar = calendarDay(2, 400);
    expect(hub.status).toBe('partial');
    expect(calendar?.status).toBe('partial');
    expect(calendar?.compliance).toBe(50);
  });

  it('агрегат compliance совпадает при частичном дне: partial в знаменателе, не в числителе', () => {
    const actualDay: SessionActual = { date: DATE, sets: 2, volume: 400, durationMin: 60, exercises: 1 };
    const sessions = buildPlanSessions({
      days: [{ date: DATE, label: 'Низ', exercises: [plannedExercise] }],
      startDate: '2026-12-07',
      training: null,
      actualByDate: new Map([[DATE, actualDay]]),
      today: '2026-12-13',
    });
    const heatMonth = buildMonthHeat({
      year: 2026,
      month: 11,
      sessions,
      actualByDate: new Map([[DATE, actualDay]]),
      today: '2026-12-13',
    });
    const planned = buildPlannedMapFromBridgeSessions(
      [
        {
          date: DATE,
          focus: 'Низ',
          exercises: [{ exerciseName: 'Присед' }],
          totalSets: 4,
          totalVolume: 400,
        },
      ],
      RANGE.start,
      RANGE.end,
    );
    const actualMap = buildActualMapFromWorkoutLogs(
      [
        {
          date: DATE,
          duration: 60,
          exercises: [
            {
              exerciseName: 'Присед',
              sets: Array.from({ length: 2 }, () => ({})),
              totalVolume: 400,
            },
          ],
        },
      ],
      RANGE.start,
      RANGE.end,
    );
    const cal = generateTrainingCalendar(2026, 11, planned, actualMap);
    // Частичный день не «выполнен»: 0 из 1 наступившего дня у обоих движков.
    expect(heatMonth.doneSessions).toBe(0);
    expect(heatMonth.compliance).toBe(0);
    expect(cal.compliance).toBe(0);
    const weekSummary = cal.weekSummaries?.find((week) => week.days.some((day) => day.date === DATE));
    expect(weekSummary?.compliance).toBe(0);
  });
});

describe('диапазон вхождений', () => {
  it('from/to ограничивают карту: за пределами месяца вхождений нет', () => {
    const days = [day('Д1', 'Жим', 0), day('Д2', 'Тяга', 3)];
    const args = { days, startDate: '2026-12-07', training: null, today: TODAY };
    // 7–13 декабря: понедельник и четверг текущей недели.
    const week = planSessionsForRange({ ...args, from: '2026-12-07', to: '2026-12-13' });
    expect(week.map((s) => s.date)).toEqual(['2026-12-07', '2026-12-10']);
    // Диапазон до старта плана — пусто, а не «дни по индексу».
    expect(planSessionsForRange({ ...args, from: '2026-11-01', to: '2026-11-30' })).toEqual([]);
  });

  it('частично датированный план: явная дата фиксирована, остальные дни — по ротации', () => {
    // Д1 прибит к конкретной дате (опубликованное занятие), Д2 живёт по графику.
    const days = [{ ...day('Д1', 'Жим', 0), date: '2026-12-09' }, day('Д2', 'Тяга', 2)];
    const sessions = planSessionsForRange({
      days,
      startDate: '2026-12-07',
      training: null,
      today: '2026-12-13',
      from: '2026-12-07',
      to: '2026-12-20',
    });
    const first = sessions.filter((s) => s.dayIndex === 0);
    // Датированный день не повторяется: ровно одна дата, та, что в payload.
    expect(first.map((s) => s.date)).toEqual(['2026-12-09']);
    // Недатированный день продолжает ротацию по средам.
    expect(sessions.filter((s) => s.dayIndex === 1).map((s) => s.date)).toEqual(['2026-12-09', '2026-12-16']);
    // Двойного счёта нет: на 09.12 ровно два вхождения (по одному на день плана).
    expect(sessions.filter((s) => s.date === '2026-12-09')).toHaveLength(2);
  });
});

describe('локальные даты', () => {
  it('сегодняшняя дата считается локально, а не по UTC', () => {
    expect(localIsoDate(new Date(2026, 11, 13, 23, 30))).toBe('2026-12-13');
    expect(shiftIsoDate('2026-12-13', -6)).toBe('2026-12-07');
  });

  it('weekdayHeat без данных не выдумывает сессии', () => {
    const cells = buildWeekHeat({ weekStart: '2026-12-07', sessions: [], today: TODAY }).cells;
    const weekday = weekdayHeat(cells);
    expect(weekday).toHaveLength(7);
    expect(weekday.every((d) => d.sessions === 0 && d.intensity === 0)).toBe(true);
  });
});
