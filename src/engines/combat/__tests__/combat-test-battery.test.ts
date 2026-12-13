/**
 * combat-test-battery.test.ts — G7: тест-батарея в календаре единоборств.
 *
 * Фикстуры детерминированы: якорь 2026-03-02 (Пн), тестовая неделя 4,
 * тестовая сессия — день 4 (Чт) → 2026-03-26. Для старта в среду проверяется
 * тот же +7 дней, что в combat-plan-fact: Пн недели 1 уезжает на 09.03, а
 * недели 2+ не сдвигаются повторно.
 *
 * Инварианты:
 *  - нет тестовой недели → [] (старые планы без testWeekEvery не меняются);
 *  - в тестовую неделю ровно 4 события: 1rm + grip + cmj + field;
 *  - даты — та же локальная арифметика, что в плане/факте;
 *  - статус done только по факту (вес 1ПМ / дата журнала), иначе pending;
 *  - будущая дата всегда pending, «пропущено» у теста не бывает;
 *  - заметки несут существующие оговорки источников, своих норм/порогов нет.
 */
import { describe, it, expect } from 'vitest';
import {
  combatTestBatterySchedule,
  loadCombatTestBatteryFacts,
  type CombatTestBatteryStorage,
} from '../combat-test-battery';
import type { CombatPlan, CombatSession, CombatWeek } from '../combat.types';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { COMBAT_TEST_EXERCISE_COMMENT, COMBAT_TEST_SESSION_TAG } from '../combat-test-week';
import {
  COMBAT_GRIP_KEY,
  COMBAT_TEST_BATTERY,
  COMBAT_TESTS_KEY,
  GRIP_SOURCE,
  TEST_BATTERY_CAVEAT,
  type GripHand,
} from '../combat-measurements.engine';
import { CMJ_SCREENING_NOTE } from '../../pro/intelligence-cmj.engine';

const START = '2026-03-02'; // понедельник
const MIDWEEK_START = '2026-03-04'; // среда

interface PlanOpts {
  startDate?: string | null;
  testWeeks?: number[];
  testDay?: number;
  weight?: number;
  testWeekEvery?: number | null;
  weeks?: number;
  /** Флаг `week.testWeek` без тег-сессии — фолбэк на последний день недели. */
  flagWithoutSession?: boolean;
  /** Вес обычной базы недели (bench_bar без провенанса теста) — не закрывает 1ПМ. */
  normalBenchWeight?: number;
}

function testExercise(weight: number) {
  return {
    id: 'bench_bar',
    name: 'Жим штанги лёжа',
    group: 'chest',
    pattern: 'horizontal_push',
    role: 'primary' as const,
    character: 'лёг' as const,
    sets: 1,
    reps: '1',
    rir: 1,
    weight,
    workSets: [{ reps: 1, rir: 1, weight }],
    provenanceSource: 'combat-test-week' as const,
  };
}

/** Та же база, но обычная тренировка недели: провенанса теста нет. */
function normalExercise(weight: number) {
  return { ...testExercise(weight), provenanceSource: undefined };
}

function makePlan(opts: PlanOpts = {}): CombatPlan {
  const total = opts.weeks ?? 6;
  const testWeeks = new Set(opts.testWeeks ?? []);
  const weeksData: CombatWeek[] = Array.from({ length: total }, (_, i) => {
    const week = i + 1;
    const isTest = testWeeks.has(week);
    const normalExercises = opts.normalBenchWeight ? [normalExercise(opts.normalBenchWeight)] : [];
    const sessions: CombatSession[] = [
      { day: 1, week, sessionTag: 'upper_power', character: 'тяж', exercises: normalExercises },
    ];
    if (isTest && !opts.flagWithoutSession) {
      sessions.push({
        day: opts.testDay ?? 4,
        week,
        sessionTag: COMBAT_TEST_SESSION_TAG,
        character: 'лёг',
        exercises: [testExercise(opts.weight ?? 0)],
      });
    } else if (isTest && opts.flagWithoutSession) {
      sessions.push({ day: 5, week, sessionTag: 'full_conditioning', character: 'памп', exercises: [] });
    }
    return {
      week,
      phase: 'accumulation',
      testWeek: isTest,
      sessions,
    };
  });

  return {
    id: 'cb-test-battery-fixture',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: total,
    patternId: 'cb_3',
    rationale: [],
    weeksData,
    inputSnapshot: {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: total,
      daysPerWeek: 3,
      startDate: opts.startDate === undefined ? START : opts.startDate,
      testWeekEvery: opts.testWeekEvery === undefined ? 4 : (opts.testWeekEvery ?? undefined),
    },
  };
}

const kindMap = (events: ReturnType<typeof combatTestBatterySchedule>) =>
  events.reduce<Record<string, (typeof events)[number]>>((acc, e) => {
    acc[e.kind] = e;
    return acc;
  }, {});

describe('G7: без тестовой недели расписание пустое', () => {
  it('нет testWeekEvery и нет тест-сессии → []', () => {
    expect(combatTestBatterySchedule(makePlan({ testWeeks: [], testWeekEvery: null }))).toEqual([]);
    expect(combatTestBatterySchedule(makePlan({ testWeeks: [], testWeekEvery: 0 }))).toEqual([]);
  });

  it('пустой/битый план и пустой weeksData → [], без исключений', () => {
    expect(combatTestBatterySchedule(null as unknown as CombatPlan)).toEqual([]);
    expect(combatTestBatterySchedule({} as CombatPlan)).toEqual([]);
    expect(combatTestBatterySchedule({ ...makePlan(), weeksData: [] })).toEqual([]);
  });

  it('тест-сессия без якоря дат не выдумывает — []', () => {
    expect(combatTestBatterySchedule(makePlan({ testWeeks: [4], startDate: null }))).toEqual([]);
    expect(combatTestBatterySchedule(makePlan({ testWeeks: [4], startDate: '2026-02-31' }))).toEqual([]);
  });
});

describe('G7: даты тестовой батареи', () => {
  it('якорь-понедельник: неделя 4, день 4 → 2026-03-26', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4], testDay: 4 }), { today: '2026-03-01' });
    expect(events).toHaveLength(4);
    for (const e of events) {
      expect(e.week).toBe(4);
      expect(e.day).toBe(4);
      expect(e.date).toBe('2026-03-26');
    }
    expect(events.map((e) => e.kind)).toEqual(['1rm', 'grip', 'cmj', 'field']);
  });

  it('якорь-среда: Пн недели 1 уезжает на +7, недели 2+ не сдвигаются повторно', () => {
    const events = combatTestBatterySchedule(makePlan({ startDate: MIDWEEK_START, testWeeks: [1, 2], testDay: 1 }), {
      today: '2026-03-01',
    });
    const week1 = events.filter((e) => e.week === 1);
    const week2 = events.filter((e) => e.week === 2);
    expect(week1).toHaveLength(4);
    expect(week2).toHaveLength(4);
    expect(week1.every((e) => e.date === '2026-03-09')).toBe(true);
    expect(week2.every((e) => e.date === '2026-03-16')).toBe(true);
    expect(events.some((e) => e.date === '2026-03-02')).toBe(false);
  });

  it('якорь-среда, день 3 (сам старт) → дата старта, без сдвига', () => {
    const events = combatTestBatterySchedule(makePlan({ startDate: MIDWEEK_START, testWeeks: [1], testDay: 3 }), {
      today: '2026-03-01',
    });
    expect(events.every((e) => e.date === MIDWEEK_START)).toBe(true);
  });

  it('флаг testWeek без тег-сессии: дата — последний день недели, батарея та же', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4], flagWithoutSession: true }), {
      today: '2026-03-01',
    });
    expect(events).toHaveLength(4);
    expect(events.every((e) => e.day === 5)).toBe(true);
    expect(events.every((e) => e.date === '2026-03-27')).toBe(true);
  });
});

describe('G7: состав батареи и оговорки источников', () => {
  const events = combatTestBatterySchedule(makePlan({ testWeeks: [4] }), { today: '2026-03-01' });
  const byKind = kindMap(events);

  it('4 вида: 1rm, grip, cmj, field', () => {
    expect(Object.keys(byKind).sort()).toEqual(['1rm', 'cmj', 'field', 'grip']);
    for (const e of events) {
      expect(e.title.length).toBeGreaterThan(0);
      expect(e.note.length).toBeGreaterThan(0);
    }
  });

  it('1ПМ: id — тестовые упражнения сессии; вес не выдумывается', () => {
    expect(byKind['1rm'].testIds).toEqual(['bench_bar']);
    expect(byKind['1rm'].note).toBe(COMBAT_TEST_EXERCISE_COMMENT);
  });

  it('поле: ровно существующая батарея COMBAT_TEST_BATTERY, без своих норм', () => {
    expect(byKind.field.testIds).toEqual(COMBAT_TEST_BATTERY.map((t) => t.id));
    expect(byKind.field.note).toContain(TEST_BATTERY_CAVEAT);
    expect(byKind.field.note).toContain('нужны все 7 тестов');
  });

  it('хват и CMJ несут оговорки своих журналов', () => {
    expect(byKind.grip.note).toContain(GRIP_SOURCE);
    expect(byKind.grip.note).toContain('обе руки (L+R)');
    expect(byKind.cmj.note).toBe(CMJ_SCREENING_NOTE);
    expect(GRIP_SOURCE).toContain('без популяционной нормы');
    expect(CMJ_SCREENING_NOTE).toContain('НЕ тест готовности');
    expect(TEST_BATTERY_CAVEAT).toContain('а не норма');
  });
});

describe('G7: статус по факту, будущее — не «пропущено»', () => {
  const TODAY = '2026-03-27';
  const TEST_DATE = '2026-03-26';
  const ALL_FIELD_IDS = COMBAT_TEST_BATTERY.map((t) => t.id);

  /** Полный факт батареи на дату: обе руки хвата + вся батарея поля + CMJ. */
  const fullFacts = (date: string) => ({
    gripDates: [date],
    gripHandsByDate: { [date]: ['L', 'R'] as GripHand[] },
    cmjDates: [date],
    fieldDates: [date],
    fieldTestIdsByDate: { [date]: ALL_FIELD_IDS },
  });

  it('полный факт в плановую дату → done; без CMJ/в чужую дату → pending', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 100 }), {
      today: TODAY,
      ...fullFacts(TEST_DATE),
      cmjDates: ['2026-03-25'],
    });
    const byKind = kindMap(events);
    expect(byKind['1rm'].status).toBe('done');
    expect(byKind.grip.status).toBe('done');
    expect(byKind.cmj.status).toBe('pending');
    expect(byKind.field.status).toBe('done');
  });

  it('хват: одна рука — pending 1/2, обе руки — done 2/2', () => {
    const one = combatTestBatterySchedule(makePlan({ testWeeks: [4] }), {
      today: TODAY,
      gripDates: [TEST_DATE],
      gripHandsByDate: { [TEST_DATE]: ['R'] },
    });
    const oneGrip = kindMap(one).grip;
    expect(oneGrip.status).toBe('pending');
    expect(oneGrip.doneCount).toBe(1);
    expect(oneGrip.total).toBe(2);
    expect(oneGrip.title).toContain('L+R');

    const both = combatTestBatterySchedule(makePlan({ testWeeks: [4] }), {
      today: TODAY,
      gripDates: [TEST_DATE],
      gripHandsByDate: { [TEST_DATE]: ['L', 'R'] },
    });
    const bothGrip = kindMap(both).grip;
    expect(bothGrip.status).toBe('done');
    expect(bothGrip.doneCount).toBe(2);
    expect(bothGrip.total).toBe(2);
  });

  it('поле: pushup-only — pending 1/7, вся батарея — done 7/7', () => {
    const pushupOnly = combatTestBatterySchedule(makePlan({ testWeeks: [4] }), {
      today: TODAY,
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: ['pushup'] },
    });
    const partial = kindMap(pushupOnly).field;
    expect(partial.status).toBe('pending');
    expect(partial.doneCount).toBe(1);
    expect(partial.total).toBe(COMBAT_TEST_BATTERY.length);
    expect(partial.note).toContain('нужны все 7 тестов');

    const all = combatTestBatterySchedule(makePlan({ testWeeks: [4] }), {
      today: TODAY,
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: ALL_FIELD_IDS },
    });
    const done = kindMap(all).field;
    expect(done.status).toBe('done');
    expect(done.doneCount).toBe(COMBAT_TEST_BATTERY.length);
    expect(done.total).toBe(COMBAT_TEST_BATTERY.length);
  });

  it('1ПМ без вписанного веса — pending 0/1, а не «выполнено» по нулю', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 0 }), { today: TODAY });
    const oneRm = kindMap(events)['1rm'];
    expect(oneRm.status).toBe('pending');
    expect(oneRm.doneCount).toBe(0);
    expect(oneRm.total).toBe(1);
  });

  it('1ПМ: обычная база недели с тем же id не закрывает тест — нужен вес тест-сессии', () => {
    // В неделе есть обычный bench_bar 80 кг (не тест), тестовая сессия — 0 кг.
    const normalOnly = combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 0, normalBenchWeight: 80 }), {
      today: TODAY,
    });
    const pending = kindMap(normalOnly)['1rm'];
    expect(pending.testIds).toEqual(['bench_bar']);
    expect(pending.status).toBe('pending');
    expect(pending.doneCount).toBe(0);

    // Вес вписан именно в тестовую сессию (provenance test-week) — тест закрыт.
    const withTest = combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 100, normalBenchWeight: 80 }), {
      today: TODAY,
    });
    const done = kindMap(withTest)['1rm'];
    expect(done.status).toBe('done');
    expect(done.doneCount).toBe(1);
    expect(done.total).toBe(1);
  });

  it('1ПМ: вес, вписанный заранее в будущую дату, не делает тест выполненным', () => {
    // Тестовая сессия 26.03 уже несёт вес 100 кг (перенос/ранний ввод), но
    // «сегодня» ещё 20.03: до дня теста это план, а не факт.
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 100 }), { today: '2026-03-20' });
    const oneRm = kindMap(events)['1rm'];
    expect(oneRm.date).toBe(TEST_DATE);
    expect(oneRm.status).toBe('pending');
    expect(oneRm.doneCount).toBe(0);
    expect(oneRm.total).toBe(1);
    // в сам день теста тот же вес уже считается фактом
    const onDay = kindMap(combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 100 }), { today: TEST_DATE }))[
      '1rm'
    ];
    expect(onDay.status).toBe('done');
    expect(onDay.doneCount).toBe(1);
  });

  it('будущая тестовая неделя pending даже при датах в журналах', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4, 6], weight: 0 }), {
      today: TODAY,
      ...fullFacts('2026-04-09'),
    });
    const future = events.filter((e) => e.week === 6);
    expect(future).toHaveLength(4);
    expect(future.every((e) => e.date === '2026-04-09')).toBe(true);
    expect(future.every((e) => e.status === 'pending')).toBe(true);
    // Прошедшая неделя с теми же журнальными датами не закрыта — даты чужие.
    expect(events.filter((e) => e.week === 4).every((e) => e.status === 'pending')).toBe(true);
  });

  it('статус всегда done|pending: «пропущено» у теста не существует', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4] }), { today: '2026-12-31' });
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(['done', 'pending']).toContain(e.status);
      expect(e).not.toHaveProperty('missed');
      expect(e.doneCount).toBeGreaterThanOrEqual(0);
      expect(e.doneCount).toBeLessThanOrEqual(e.total);
    }
  });

  it('невалидные/будущие даты фактов не считаются', () => {
    const events = combatTestBatterySchedule(makePlan({ testWeeks: [4], weight: 100 }), {
      today: TODAY,
      gripDates: ['2026-02-31', '26.03.2026', '2026-12-31'],
      gripHandsByDate: { [TEST_DATE]: ['L', 'R'] },
      cmjDates: '2026-03-26' as unknown as string[],
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: ALL_FIELD_IDS },
    });
    const byKind = kindMap(events);
    expect(byKind.grip.status).toBe('pending');
    expect(byKind.cmj.status).toBe('pending');
    expect(byKind.field.status).toBe('done');
  });
});

describe('G7: чтение журналов для UI', () => {
  const fakeStorage = (data: Record<string, string>): CombatTestBatteryStorage => ({
    getItem: (key: string) => data[key] ?? null,
  });

  it('берёт только валидные записи существующих журналов', () => {
    const facts = loadCombatTestBatteryFacts(
      fakeStorage({
        [COMBAT_GRIP_KEY]: JSON.stringify([
          { date: '2026-03-26', hand: 'R', gripKg: 52 },
          { date: '2026-03-26', hand: 'X', gripKg: 50 },
        ]),
        he_intelligence_cmj_v1: JSON.stringify([{ date: '2026-03-25', heightCm: 41.2 }, { date: '2026-03-24' }]),
        [COMBAT_TESTS_KEY]: JSON.stringify([
          { date: '2026-03-26', testId: 'pushup', value: 40 },
          { date: '2026-03-27', testId: 'unknown', value: 40 },
        ]),
      }),
    );
    expect(facts).toEqual({
      gripDates: ['2026-03-26'],
      cmjDates: ['2026-03-25'],
      fieldDates: ['2026-03-26'],
      gripHandsByDate: { '2026-03-26': ['R'] },
      fieldTestIdsByDate: { '2026-03-26': ['pushup'] },
    });
  });

  it('битый JSON/не массив → пустые даты и составы, без исключений', () => {
    const empty = {
      gripDates: [],
      cmjDates: [],
      fieldDates: [],
      gripHandsByDate: {},
      fieldTestIdsByDate: {},
    };
    expect(loadCombatTestBatteryFacts(fakeStorage({ [COMBAT_GRIP_KEY]: '{oops' }))).toEqual(empty);
    expect(
      loadCombatTestBatteryFacts(fakeStorage({ [COMBAT_TESTS_KEY]: '{"date":"2026-03-26"}' as unknown as string })),
    ).toEqual(empty);
  });
});

describe('G7: реальный план с тестовой неделей', () => {
  it('тестовая сессия финализатора попадает в расписание с теми же id', () => {
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 3,
        bodyweight: 80,
        startDate: START,
        testWeekEvery: 4,
      }),
    );
    const testSessions = plan.weeksData.flatMap((w) =>
      w.sessions.filter((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG),
    );
    expect(testSessions.length).toBeGreaterThan(0);

    const events = combatTestBatterySchedule(plan, { today: START });
    expect(events).toHaveLength(4);
    expect(new Set(events.map((e) => e.kind))).toEqual(new Set(['1rm', 'grip', 'cmj', 'field']));
    expect(events.every((e) => e.date.startsWith('2026-03-'))).toBe(true);
    const oneRm = events.find((e) => e.kind === '1rm')!;
    expect(oneRm.testIds).toEqual(testSessions[0].exercises.map((e) => e.id));
  });
});
