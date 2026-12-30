import { beforeEach, describe, expect, it } from 'vitest';
import {
  applySessionMove,
  applySessionSkip,
  DEFAULT_WEEKDAYS,
  defaultRotationSchedule,
  getRotationHistory,
  loadRotationSchedule,
  moveSession,
  nextRotationDayIndex,
  nextScheduledDate,
  resolveRotationState,
  resolveScheduleState,
  ROTATION_SCHEDULE_KEY,
  saveRotationSchedule,
  sanitizeRotationSchedule,
  skipSession,
  suggestReschedule,
  weekdayOfIso,
  type RotationLogEntry,
  type RotationSchedule,
} from '../rotation-schedule.engine';

const weekdaysSchedule = (weekdays: number[]): RotationSchedule => ({
  version: 1,
  mode: 'weekdays',
  weekdays,
  activeDayIndex: 0,
  log: [],
  moved: [],
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('rotation-schedule: дни недели (0 = Пн … 6 = Вс)', () => {
  it('weekdayOfIso: 2026-01-04 — воскресенье (6), 2026-01-05 — понедельник (0), битая дата → null', () => {
    expect(weekdayOfIso('2026-01-04')).toBe(6);
    expect(weekdayOfIso('2026-01-05')).toBe(0);
    expect(weekdayOfIso('2026-01-07')).toBe(2);
    expect(weekdayOfIso('2026-02-31')).toBeNull();
    expect(weekdayOfIso('')).toBeNull();
  });

  it('nextScheduledDate: Пн/Ср/Пт — в сам тренировочный день, из вторника, и обёртка Вс → Пн', () => {
    const schedule = weekdaysSchedule([0, 2, 4]);
    // понедельник — тренировочный день, остаёмся на нём
    expect(nextScheduledDate('2026-01-05', schedule)).toBe('2026-01-05');
    // вторник → среда
    expect(nextScheduledDate('2026-01-06', schedule)).toBe('2026-01-07');
    // воскресенье → понедельник следующей недели (обёртка)
    expect(nextScheduledDate('2026-01-04', schedule)).toBe('2026-01-05');
    // пятница — тренировочный день; суббота → понедельник следующей недели (обёртка через выходные)
    expect(nextScheduledDate('2026-01-09', schedule)).toBe('2026-01-09');
    expect(nextScheduledDate('2026-01-10', schedule)).toBe('2026-01-12');
  });

  it('nextScheduledDate: битая дата/пустые дни → null; режим rotation → та же дата', () => {
    expect(nextScheduledDate('2026-13-40', weekdaysSchedule([0, 2, 4]))).toBeNull();
    expect(nextScheduledDate('2026-01-05', weekdaysSchedule([]))).toBeNull();
    expect(nextScheduledDate('2026-01-05', { mode: 'rotation' })).toBe('2026-01-05');
  });

  it('nextScheduledDate: totalDays ограничивает дефолтную сетку первыми N днями программы', () => {
    const schedule = weekdaysSchedule([...DEFAULT_WEEKDAYS]);
    // 2-дневная программа: Пн/Ср; со вторника следующая — среда
    expect(nextScheduledDate('2026-01-06', schedule, 2)).toBe('2026-01-07');
    // 3-дневная: Пн/Ср/Пт; со вторника среда, с четверга пятница
    expect(nextScheduledDate('2026-01-06', schedule, 3)).toBe('2026-01-07');
    expect(nextScheduledDate('2026-01-08', schedule, 3)).toBe('2026-01-09');
    // без totalDays сетка полная (7 дней) → та же дата
    expect(nextScheduledDate('2026-01-06', schedule)).toBe('2026-01-06');
    // resolveScheduleState учитывает N: 2-дневная программа во вторник → среда = день 2 (индекс 1)
    const state = resolveScheduleState(schedule, 2, '2026-01-06');
    expect(state.nextDate).toBe('2026-01-07');
    expect(state.nextDayIndex).toBe(1);
  });

  it('resolveScheduleState (weekdays): дата и индекс дня программы из сетки', () => {
    const schedule = weekdaysSchedule([0, 2, 4]);
    // вторник → ближайшая среда = индекс 1 (второй день программы)
    const state = resolveScheduleState(schedule, 3, '2026-01-06');
    expect(state.mode).toBe('weekdays');
    expect(state.nextDate).toBe('2026-01-07');
    expect(state.nextDayIndex).toBe(1);
    // понедельник → сам понедельник = индекс 0
    expect(resolveScheduleState(schedule, 3, '2026-01-05')).toMatchObject({
      nextDate: '2026-01-05',
      nextDayIndex: 0,
    });
  });

  it('Пропустить в режиме дней недели сдвигает следующую сессию на следующий тренировочный день', () => {
    // Пн/Ср/Пт, понедельник 2026-01-05 — тренировочный день.
    const schedule = weekdaysSchedule([0, 2, 4]);
    const before = resolveScheduleState(schedule, 3, '2026-01-05');
    expect(before.nextDate).toBe('2026-01-05');
    expect(before.nextDayIndex).toBe(0);

    const skipped = applySessionSkip(schedule, { date: before.nextDate!, dayIndex: before.nextDayIndex });
    expect(skipped.log?.[0]).toMatchObject({ date: '2026-01-05', dayIndex: 0, status: 'missed' });
    const after = resolveScheduleState(skipped, 3, '2026-01-05');
    // Следующая — среда (день 2), а не пропущенный понедельник.
    expect(after.nextDate).toBe('2026-01-07');
    expect(after.nextDayIndex).toBe(1);

    // Пропуск пятницы 2026-01-09 → следующая в понедельник 2026-01-12 (день 1).
    const fridaySkip = applySessionSkip(schedule, { date: '2026-01-09', dayIndex: 2 });
    const nextWeek = resolveScheduleState(fridaySkip, 3, '2026-01-09');
    expect(nextWeek.nextDate).toBe('2026-01-12');
    expect(nextWeek.nextDayIndex).toBe(0);

    // Вчерашний пропуск не сдвигает сегодняшний тренировочный день.
    const oldSkip = applySessionSkip(schedule, { date: '2026-01-05', dayIndex: 0 });
    const today = resolveScheduleState(oldSkip, 3, '2026-01-07');
    expect(today.nextDate).toBe('2026-01-07');
    expect(today.nextDayIndex).toBe(1);
  });
});

describe('rotation-schedule: ротация A/B/C и пропуски', () => {
  it('nextRotationDayIndex идёт по кругу 0→1→2→0; без истории — 0; вырожденный totalDays → 0', () => {
    expect(nextRotationDayIndex(null, 3)).toBe(0);
    expect(nextRotationDayIndex(undefined, 3)).toBe(0);
    expect(nextRotationDayIndex(-1, 3)).toBe(0);
    expect(nextRotationDayIndex(0, 3)).toBe(1);
    expect(nextRotationDayIndex(1, 3)).toBe(2);
    expect(nextRotationDayIndex(2, 3)).toBe(0);
    expect(nextRotationDayIndex(5, 0)).toBe(0);
    expect(nextRotationDayIndex(-2, Number.NaN)).toBe(0);
  });

  it('пропуск не «застревает»: после A и пропущенного B следующий — C (история пропуска сохранена)', () => {
    // Без записи о пропуске: после A (0) следующий — B (1).
    const noSkip: RotationLogEntry[] = [{ date: '2026-12-28', dayIndex: 0 }];
    expect(resolveRotationState(noSkip, 3, '2026-12-30').nextDayIndex).toBe(1);

    // Пропуск B (1) в среду: ротация продолжается со следующего индекса — C (2).
    const log: RotationLogEntry[] = [
      { date: '2026-12-28', dayIndex: 0 },
      { date: '2026-12-30', dayIndex: 1, status: 'missed' },
    ];
    const state = resolveRotationState(log, 3, '2026-12-31');
    expect(state.nextDayIndex).toBe(2);
    expect(state.nextDate).toBe('2026-12-31');
    expect(state.completedInCycle).toBe(2);
    expect(state.history).toHaveLength(2);
    expect(state.history[1]).toMatchObject({ date: '2026-12-30', dayIndex: 1, status: 'missed' });
  });

  it('completedInCycle сбрасывается на новом круге (A,B,C,A → 1) и считает записи цикла', () => {
    const log: RotationLogEntry[] = [
      { date: '2026-12-21', dayIndex: 0 },
      { date: '2026-12-22', dayIndex: 1 },
      { date: '2026-12-23', dayIndex: 2 },
      { date: '2026-12-24', dayIndex: 0 },
    ];
    const state = resolveRotationState(log, 3, '2026-12-25');
    expect(state.nextDayIndex).toBe(1);
    expect(state.completedInCycle).toBe(1);
    expect(state.history).toHaveLength(4);
  });

  it('applySessionSkip добавляет missed-запись один раз, повторный пропуск — no-op', () => {
    const base = defaultRotationSchedule();
    const session = { date: '2026-12-29', dayIndex: 1 };
    const once = applySessionSkip(base, session);
    expect(once.log).toHaveLength(1);
    expect(once.log?.[0]).toMatchObject({ date: '2026-12-29', dayIndex: 1, status: 'missed' });
    expect(base.log).toHaveLength(0);
    const twice = applySessionSkip(once, session);
    expect(twice.log).toHaveLength(1);
    expect(skipSession(null)).toBeNull();
    expect(skipSession({ date: '2026-02-31', dayIndex: 0 })).toBeNull();
  });
});

describe('rotation-schedule: перенос сессии без потери истории', () => {
  it('moveSession: оригинал помечен movedTo, новая запись — movedFrom; та же/битая дата → null', () => {
    const result = moveSession({ date: '2026-12-28', dayIndex: 0 }, '2026-12-30');
    expect(result).not.toBeNull();
    expect(result!.original).toMatchObject({ date: '2026-12-28', dayIndex: 0, status: 'moved', movedTo: '2026-12-30' });
    expect(result!.moved).toMatchObject({ date: '2026-12-30', dayIndex: 0, status: 'moved', movedFrom: '2026-12-28' });
    expect(result!.movedRecord).toMatchObject({ date: '2026-12-30', dayIndex: 0, movedFrom: '2026-12-28' });

    expect(moveSession({ date: '2026-12-28', dayIndex: 0 }, '2026-12-28')).toBeNull();
    expect(moveSession({ date: '2026-12-28', dayIndex: 0 }, '2026-02-31')).toBeNull();
    expect(moveSession({ date: '2026-02-31', dayIndex: 0 }, '2026-12-30')).toBeNull();
    expect(moveSession(null, '2026-12-30')).toBeNull();
  });

  it('applySessionMove сохраняет прежние записи и добавляет оригинал + перенесённую запись', () => {
    const base: RotationSchedule = {
      version: 1,
      mode: 'rotation',
      weekdays: [...DEFAULT_WEEKDAYS],
      activeDayIndex: 0,
      log: [{ date: '2026-12-21', dayIndex: 0 }],
      moved: [],
    };
    const next = applySessionMove(base, { date: '2026-12-28', dayIndex: 1 }, '2026-12-30');
    expect(next).not.toBeNull();
    // История не потеряна: старая запись + оригинал + перенесённая.
    expect(next!.log).toHaveLength(3);
    expect(next!.log!.some((e) => e.date === '2026-12-21' && e.dayIndex === 0)).toBe(true);
    const original = next!.log!.find((e) => e.date === '2026-12-28');
    expect(original).toMatchObject({ dayIndex: 1, status: 'moved', movedTo: '2026-12-30' });
    const moved = next!.log!.find((e) => e.date === '2026-12-30');
    expect(moved).toMatchObject({ dayIndex: 1, status: 'moved', movedFrom: '2026-12-28' });
    expect(next!.moved).toHaveLength(1);
    expect(next!.moved![0]).toMatchObject({ date: '2026-12-30', movedFrom: '2026-12-28', dayIndex: 1 });
    // Исходное расписание не мутировано.
    expect(base.log).toHaveLength(1);
    expect(base.moved).toHaveLength(0);
  });

  it('resolveRotationState после переноса: до новой даты следующая та же сессия на новой дате, после — следующая по кругу', () => {
    const moved = applySessionMove(defaultRotationSchedule(), { date: '2026-12-28', dayIndex: 0 }, '2026-12-30')!;
    const log = moved.log!;

    // 29 декабря: A перенесена на 30-е — следующая A, дата 30-е, история цела.
    const before = resolveRotationState(log, 3, '2026-12-29');
    expect(before.nextDayIndex).toBe(0);
    expect(before.nextDate).toBe('2026-12-30');
    expect(before.history).toHaveLength(2);

    // 30 декабря: A ещё предстоит сегодня.
    const onDay = resolveRotationState(log, 3, '2026-12-30');
    expect(onDay.nextDayIndex).toBe(0);
    expect(onDay.nextDate).toBe('2026-12-30');
    expect(onDay.history).toHaveLength(2);

    // 31 декабря: A закрыта перенесённой датой → следующая B (1).
    const after = resolveRotationState(log, 3, '2026-12-31');
    expect(after.nextDayIndex).toBe(1);
    expect(after.nextDate).toBe('2026-12-31');
    expect(after.history).toHaveLength(2);
  });

  it('повторный перенос (Y→Z) поглощает старую moved-from запись: nextDate = Z, без двойного счёта', () => {
    const first = applySessionMove(
      { ...defaultRotationSchedule(), mode: 'rotation' },
      { date: '2026-12-28', dayIndex: 0 },
      '2026-12-30',
    )!;
    expect(resolveRotationState(first.log!, 3, '2026-12-29').nextDate).toBe('2026-12-30');

    const second = applySessionMove(first, { date: '2026-12-30', dayIndex: 0 }, '2026-12-31')!;
    // Старая moved-from запись на 30-е поглощена (movedTo = 31-е), а не висит «живой».
    const stale = second.log!.find((e) => e.date === '2026-12-30' && e.movedFrom === '2026-12-28');
    expect(stale).toMatchObject({ date: '2026-12-30', movedFrom: '2026-12-28', movedTo: '2026-12-31' });
    // История не потеряна: оригинал 28-го и обе записи переносов на месте.
    expect(second.log!.some((e) => e.date === '2026-12-28' && e.movedTo === '2026-12-30')).toBe(true);
    expect(second.log!.some((e) => e.date === '2026-12-31' && e.movedFrom === '2026-12-30')).toBe(true);
    expect(second.moved).toHaveLength(2);

    // До новой даты следующая — та же сессия на Z (31-е), а не на устаревшем Y (30-е).
    const before = resolveRotationState(second.log!, 3, '2026-12-29');
    expect(before.nextDayIndex).toBe(0);
    expect(before.nextDate).toBe('2026-12-31');
    const onY = resolveRotationState(second.log!, 3, '2026-12-30');
    expect(onY.nextDayIndex).toBe(0);
    expect(onY.nextDate).toBe('2026-12-31');
    // В день Z сессия ещё предстоит.
    const onZ = resolveRotationState(second.log!, 3, '2026-12-31');
    expect(onZ.nextDayIndex).toBe(0);
    expect(onZ.nextDate).toBe('2026-12-31');
    // После Z сессия засчитана ровно один раз: следующий день ротации B (1), цикл = 1.
    const after = resolveRotationState(second.log!, 3, '2027-01-01');
    expect(after.nextDayIndex).toBe(1);
    expect(after.completedInCycle).toBe(1);
  });

  it('suggestReschedule: пропуск в прошлом → сегодня; сегодня/будущее → следующий день; битая дата → null', () => {
    expect(suggestReschedule('2026-12-28', '2026-12-30')).toBe('2026-12-30');
    expect(suggestReschedule('2026-12-30', '2026-12-30')).toBe('2026-12-31');
    expect(suggestReschedule('2027-01-02', '2026-12-30')).toBe('2027-01-03');
    expect(suggestReschedule('2026-02-31', '2026-12-30')).toBeNull();
  });
});

describe('rotation-schedule: guarded localStorage he_studio_rotation_v1', () => {
  it('битый JSON и чужая форма → дефолтное расписание, без исключений', () => {
    localStorage.setItem(ROTATION_SCHEDULE_KEY, '{not-json');
    expect(loadRotationSchedule()).toEqual(defaultRotationSchedule());
    localStorage.setItem(ROTATION_SCHEDULE_KEY, JSON.stringify(['array']));
    expect(loadRotationSchedule()).toEqual(defaultRotationSchedule());
    localStorage.setItem(ROTATION_SCHEDULE_KEY, JSON.stringify({ mode: 42, weekdays: 'Пн', log: {}, moved: 7 }));
    const loaded = loadRotationSchedule();
    expect(loaded.mode).toBe('weekdays');
    expect(loaded.weekdays).toEqual([...DEFAULT_WEEKDAYS]);
    expect(loaded.log).toEqual([]);
    expect(loaded.moved).toEqual([]);
  });

  it('неизвестный режим → дефолтный (weekdays); битые записи журнала/переносов отбрасываются', () => {
    const clean = sanitizeRotationSchedule({
      version: 99,
      mode: 'teleport',
      weekdays: [9, 'x', 2, 4],
      activeDayIndex: -5,
      log: [
        { date: '2026-12-01', dayIndex: 0 },
        { date: '2026-02-31', dayIndex: 0 },
        { date: '2026-12-02', dayIndex: -1 },
        { date: '2026-12-03', dayIndex: 1, status: 'missed' },
        { date: '2026-12-01', dayIndex: 0 },
      ],
      moved: [
        { date: '2026-12-05', dayIndex: 0, movedFrom: '2026-12-01' },
        { date: 'bad', dayIndex: 0, movedFrom: '2026-12-01' },
      ],
    });
    expect(clean.version).toBe(1);
    expect(clean.mode).toBe('weekdays');
    expect(clean.weekdays).toEqual([2, 4]);
    expect(clean.activeDayIndex).toBe(0);
    expect(clean.log).toHaveLength(2);
    expect(clean.log![1]).toMatchObject({ date: '2026-12-03', dayIndex: 1, status: 'missed' });
    expect(clean.moved).toHaveLength(1);
    expect(clean.moved![0]).toMatchObject({ date: '2026-12-05', movedFrom: '2026-12-01' });
  });

  it('saveRotationSchedule → loadRotationSchedule: round-trip и санитизация; ok=true', () => {
    const saved = saveRotationSchedule({
      mode: 'rotation',
      activeDayIndex: 2,
      weekdays: [0, 2, 4],
      log: [{ date: '2026-12-28', dayIndex: 0 }],
      moved: [{ date: '2026-12-30', dayIndex: 0, movedFrom: '2026-12-28' }],
    });
    expect(saved.ok).toBe(true);
    const loaded = loadRotationSchedule();
    expect(loaded.mode).toBe('rotation');
    expect(loaded.activeDayIndex).toBe(2);
    expect(loaded.log).toHaveLength(1);
    expect(loaded.moved).toHaveLength(1);
  });

  it('getRotationHistory: свежие переносы/пропуски сверху, лимит 3, битые данные не ломают', () => {
    const schedule: RotationSchedule = {
      version: 1,
      mode: 'rotation',
      weekdays: [...DEFAULT_WEEKDAYS],
      activeDayIndex: 0,
      log: [
        { date: '2026-12-21', dayIndex: 0, status: 'missed' },
        { date: '2026-12-23', dayIndex: 2, status: 'missed' },
      ],
      moved: [
        { id: 'm1', date: '2026-12-24', movedFrom: '2026-12-22', dayIndex: 1 },
        { id: 'm2', date: '2026-12-28', movedFrom: '2026-12-26', dayIndex: 0 },
      ],
    };
    const history = getRotationHistory(schedule, 3);
    expect(history).toHaveLength(3);
    expect(history[0]).toMatchObject({ kind: 'move', date: '2026-12-28', fromDate: '2026-12-26', dayIndex: 0 });
    expect(history[1]).toMatchObject({ kind: 'move', date: '2026-12-24', fromDate: '2026-12-22', dayIndex: 1 });
    expect(history[2]).toMatchObject({ kind: 'skip', date: '2026-12-23', dayIndex: 2 });
    expect(getRotationHistory(null, 3)).toEqual([]);
  });
});
