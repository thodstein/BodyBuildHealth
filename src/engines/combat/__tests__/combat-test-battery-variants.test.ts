/**
 * combat-test-battery-variants.test.ts — C-P1-5: дисциплина-специфичные тесты
 * в тест-батарее единоборств.
 *
 * Инварианты:
 *  - базовая `COMBAT_TEST_BATTERY` остаётся 7 тестов (старые планы байт-в-байт);
 *  - SJFT добавляется вариантам борьбы/БЖЖ, TKD-кик-тест — кикбоксингу/муай-тай;
 *  - при `styleVariant` полевая батарея требует 7 базовых + вариант (8 тестов);
 *  - без варианта расписание и оговорка не меняются;
 *  - оговорки честные: SJFT — нормативы дзюдо (S57), TKD — тхэквондо (S58),
 *    для других дисциплин ориентир, не норма.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  combatFieldBatteryFor,
  combatTestBatterySchedule,
  loadCombatTestBatteryFacts,
  variantTestCaveat,
  type CombatTestBatteryStorage,
} from '../combat-test-battery';
import type {
  CombatDiscipline,
  CombatInput,
  CombatPlan,
  CombatSession,
  CombatStyleVariant,
  CombatWeek,
} from '../combat.types';
import { COMBAT_TEST_SESSION_TAG } from '../combat-test-week';
import {
  COMBAT_GRIP_KEY,
  COMBAT_TESTS_KEY,
  COMBAT_TEST_BATTERY,
  COMBAT_VARIANT_TEST_BATTERY,
  TEST_BATTERY_CAVEAT,
  addTest,
  loadTests,
  normalizeTests,
  testBattery,
  type GripHand,
} from '../combat-measurements.engine';
import { COMBAT_STYLE_VARIANTS, getCombatStyleVariant, variantTestIds } from '../combat-discipline-variants';

const START = '2026-03-02'; // понедельник
const TEST_DATE = '2026-03-26'; // неделя 4, день 4
const TODAY = '2026-03-27';
const BASE_IDS = COMBAT_TEST_BATTERY.map((t) => t.id);

function testExercise(weight = 0) {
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

interface PlanOpts {
  discipline?: CombatDiscipline;
  styleVariant?: CombatStyleVariant | null;
  testWeeks?: number[];
  startDate?: string;
}

function makePlan(opts: PlanOpts = {}): CombatPlan {
  const testWeeks = new Set(opts.testWeeks ?? [4]);
  const styleInfo = opts.styleVariant ? getCombatStyleVariant(opts.styleVariant) : null;
  const discipline: CombatDiscipline = opts.discipline ?? styleInfo?.parent ?? 'mma';
  const weeksData: CombatWeek[] = Array.from({ length: 6 }, (_, i) => {
    const week = i + 1;
    const isTest = testWeeks.has(week);
    const sessions: CombatSession[] = [{ day: 1, week, sessionTag: 'upper_power', character: 'тяж', exercises: [] }];
    if (isTest) {
      sessions.push({
        day: 4,
        week,
        sessionTag: COMBAT_TEST_SESSION_TAG,
        character: 'лёг',
        exercises: [testExercise(100)],
      });
    }
    return { week, phase: 'accumulation', testWeek: isTest, sessions };
  });
  const snapshot: CombatInput = {
    discipline,
    goal: 'power',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    startDate: opts.startDate ?? START,
    testWeekEvery: 4,
  };
  if (opts.styleVariant !== undefined) snapshot.styleVariant = opts.styleVariant;
  return {
    id: 'cb-variant-battery-fixture',
    discipline,
    goal: 'power',
    level: 'intermediate',
    weeks: 6,
    patternId: 'cb_3',
    rationale: [],
    weeksData,
    inputSnapshot: snapshot,
  };
}

const fieldEvent = (events: ReturnType<typeof combatTestBatterySchedule>) => {
  const e = events.find((x) => x.kind === 'field');
  if (!e) throw new Error('field event missing');
  return e;
};

const fullFacts = (date: string, ids: readonly string[]) => ({
  gripDates: [date],
  gripHandsByDate: { [date]: ['L', 'R'] as GripHand[] },
  cmjDates: [date],
  fieldDates: [date],
  fieldTestIdsByDate: { [date]: ids as any },
});

beforeEach(() => localStorage.clear());

describe('C-P1-5: состав вариантной батареи', () => {
  it('базовая батарея остаётся 7 тестов, вариантные — два отдельных теста', () => {
    expect(COMBAT_TEST_BATTERY).toHaveLength(7);
    expect(COMBAT_TEST_BATTERY.map((t) => t.id)).toEqual([
      'pushup',
      'pullup',
      'squat_bw',
      'standing_long_jump',
      'med_ball_throw',
      'plank',
      'shuttle_4x10',
    ]);
    expect(COMBAT_VARIANT_TEST_BATTERY.map((t) => t.id)).toEqual(['field_sjft', 'field_tkd_kick']);
    const sjft = COMBAT_VARIANT_TEST_BATTERY.find((t) => t.id === 'field_sjft')!;
    expect(sjft.label).toBe('SJFT (полевой тест борьбы/дзюдо)');
    expect(sjft.caveat).toBe(
      'Нормативы SJFT опубликованы для дзюдо (мужчины, S57); для других дисциплин — ориентир, не норма.',
    );
    const tkd = COMBAT_VARIANT_TEST_BATTERY.find((t) => t.id === 'field_tkd_kick')!;
    expect(tkd.label).toBe('TKD-кик-тест (10с/30с)');
    expect(tkd.caveat).toBe('Тест описан для тхэквондо (S58); для кикбоксинга/муай-тай — ориентир, данных мало.');
    for (const def of COMBAT_VARIANT_TEST_BATTERY) {
      expect(def.label.length).toBeGreaterThan(2);
      expect(def.unit.length).toBeGreaterThan(0);
      expect(def.plausible[0]).toBeLessThan(def.plausible[1]);
    }
  });

  it('SJFT привязан к борьбе/БЖЖ, TKD — к кикбоксингу/муай-тай', () => {
    const byVariant = Object.fromEntries(COMBAT_STYLE_VARIANTS.map((v) => [v.id, v.testIds]));
    for (const id of ['wrestling_freestyle', 'wrestling_greco', 'bjj_gi', 'bjj_nogi']) {
      expect(byVariant[id], id).toContain('field_sjft');
      expect(variantTestIds(id), id).toContain('field_sjft');
    }
    for (const id of ['kickboxing_full', 'kickboxing_light', 'kickboxing_point', 'muay_thai']) {
      expect(byVariant[id], id).toContain('field_tkd_kick');
      expect(variantTestIds(id), id).toContain('field_tkd_kick');
    }
    for (const v of COMBAT_STYLE_VARIANTS) {
      for (const testId of variantTestIds(v.id)) {
        expect(
          COMBAT_VARIANT_TEST_BATTERY.map((t) => t.id),
          `${v.id}:${testId}`,
        ).toContain(testId);
      }
    }
  });

  it('variantTestCaveat отдаёт оговорку своего теста и пуст без варианта', () => {
    expect(variantTestCaveat('wrestling_freestyle')).toContain('S57');
    expect(variantTestCaveat('wrestling_freestyle')).toContain('не норма');
    expect(variantTestCaveat('bjj_gi')).toContain('дзюдо');
    expect(variantTestCaveat('kickboxing_full')).toContain('S58');
    expect(variantTestCaveat('muay_thai')).toContain('данных мало');
    expect(variantTestCaveat(undefined)).toBe('');
    expect(variantTestCaveat(null)).toBe('');
    expect(variantTestCaveat('mma')).toBe('');
  });
});

describe('C-P1-5: расписание без варианта не меняется', () => {
  it('4 события, 7 базовых тестов, прежняя оговорка и заголовок', () => {
    const events = combatTestBatterySchedule(makePlan(), { today: '2026-03-01' });
    expect(events).toHaveLength(4);
    expect(events.map((e) => e.kind)).toEqual(['1rm', 'grip', 'cmj', 'field']);
    const field = fieldEvent(events);
    expect(field.testIds).toEqual(BASE_IDS);
    expect(field.total).toBe(7);
    expect(field.title).toBe('Батарея поля (7 тестов)');
    expect(field.note).toBe(`${TEST_BATTERY_CAVEAT} Для «выполнено» нужны все 7 тестов батареи в плановую дату.`);
  });

  it('styleVariant: null даёт то же расписание, что и отсутствие поля', () => {
    const withNull = combatTestBatterySchedule(makePlan({ styleVariant: null }), { today: '2026-03-01' });
    const without = combatTestBatterySchedule(makePlan(), { today: '2026-03-01' });
    expect(withNull).toEqual(without);
  });

  it('вариантный id в журнале не раздувает базовую батарею без styleVariant', () => {
    const onlyVariant = combatTestBatterySchedule(makePlan(), {
      today: TODAY,
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: ['field_sjft'] },
    });
    const pending = fieldEvent(onlyVariant);
    expect(pending.total).toBe(7);
    expect(pending.doneCount).toBe(0);
    expect(pending.status).toBe('pending');

    const withExtra = combatTestBatterySchedule(makePlan(), {
      today: TODAY,
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: [...BASE_IDS, 'field_sjft'] },
    });
    const done = fieldEvent(withExtra);
    expect(done.total).toBe(7);
    expect(done.doneCount).toBe(7);
    expect(done.status).toBe('done');
  });
});

describe('C-P1-5: вариант добавляет свой тест в полевое событие', () => {
  const cases: { variant: CombatStyleVariant; extra: string; caveatPart: string }[] = [
    { variant: 'wrestling_freestyle', extra: 'field_sjft', caveatPart: 'S57' },
    { variant: 'bjj_gi', extra: 'field_sjft', caveatPart: 'не норма' },
    { variant: 'kickboxing_full', extra: 'field_tkd_kick', caveatPart: 'S58' },
    { variant: 'muay_thai', extra: 'field_tkd_kick', caveatPart: 'данных мало' },
  ];

  for (const c of cases) {
    it(`${c.variant}: батарея = 7 базовых + ${c.extra}, оговорка честная`, () => {
      const events = combatTestBatterySchedule(makePlan({ styleVariant: c.variant }), { today: '2026-03-01' });
      expect(events).toHaveLength(4);
      expect(events.map((e) => e.kind)).toEqual(['1rm', 'grip', 'cmj', 'field']);
      const field = fieldEvent(events);
      expect(field.date).toBe(TEST_DATE);
      expect(field.testIds).toEqual([...BASE_IDS, c.extra]);
      expect(field.total).toBe(8);
      expect(field.title).toBe('Батарея поля (8 тестов)');
      expect(field.note).toContain(TEST_BATTERY_CAVEAT);
      expect(field.note).toContain(variantTestCaveat(c.variant));
      expect(field.note).toContain(c.caveatPart);
      expect(field.note).toContain('нужны все 8 тестов');
      expect(field.note).toContain('ориентир');
    });
  }
});

describe('C-P1-5: done требует все тесты плана (7 базовых + вариант)', () => {
  it('7 базовых без варианта — pending 7/8; все 8 — done 8/8', () => {
    const partial = combatTestBatterySchedule(makePlan({ styleVariant: 'wrestling_freestyle' }), {
      today: TODAY,
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: BASE_IDS },
    });
    const p = fieldEvent(partial);
    expect(p.status).toBe('pending');
    expect(p.doneCount).toBe(7);
    expect(p.total).toBe(8);

    const all = combatTestBatterySchedule(makePlan({ styleVariant: 'wrestling_freestyle' }), {
      today: TODAY,
      ...fullFacts(TEST_DATE, [...BASE_IDS, 'field_sjft']),
    });
    const full = fieldEvent(all);
    expect(full.status).toBe('done');
    expect(full.doneCount).toBe(8);
    expect(full.total).toBe(8);
  });

  it('только вариант без базовых — pending 1/8', () => {
    const events = combatTestBatterySchedule(makePlan({ styleVariant: 'kickboxing_full' }), {
      today: TODAY,
      fieldDates: [TEST_DATE],
      fieldTestIdsByDate: { [TEST_DATE]: ['field_tkd_kick'] },
    });
    const field = fieldEvent(events);
    expect(field.status).toBe('pending');
    expect(field.doneCount).toBe(1);
    expect(field.total).toBe(8);
  });

  it('будущая тестовая неделя pending даже при полном вариантном факте', () => {
    const ids = [...BASE_IDS, 'field_tkd_kick'];
    const events = combatTestBatterySchedule(makePlan({ styleVariant: 'muay_thai', testWeeks: [4, 6] }), {
      today: TODAY,
      ...fullFacts('2026-04-09', ids),
      fieldTestIdsByDate: { '2026-04-09': ids as any },
    });
    const future = events.filter((e) => e.week === 6);
    expect(future).toHaveLength(4);
    expect(future.every((e) => e.status === 'pending')).toBe(true);
    const futureField = fieldEvent(future);
    expect(futureField.total).toBe(8);
    expect(futureField.doneCount).toBe(0);
  });

  it('окна допуска нет: вариант в чужую дату не засчитывается', () => {
    const events = combatTestBatterySchedule(makePlan({ styleVariant: 'bjj_gi' }), {
      today: TODAY,
      fieldDates: ['2026-03-25'],
      fieldTestIdsByDate: { '2026-03-25': [...BASE_IDS, 'field_sjft'] as any },
    });
    const field = fieldEvent(events);
    expect(field.status).toBe('pending');
    expect(field.doneCount).toBe(0);
  });
});

describe('C-P1-5: variant чужой дисциплины не подключается', () => {
  it('mma + kickboxing_full → только базовая батарея, без TKD-теста и его оговорки', () => {
    const plan = makePlan({ discipline: 'mma', styleVariant: 'kickboxing_full' });
    expect(combatFieldBatteryFor(plan).map((t) => t.id)).toEqual(BASE_IDS);
    const events = combatTestBatterySchedule(plan, { today: '2026-03-01' });
    const field = fieldEvent(events);
    expect(field.testIds).toEqual(BASE_IDS);
    expect(field.total).toBe(7);
    expect(field.title).toBe('Батарея поля (7 тестов)');
    expect(field.note).not.toContain('S58');
    expect(field.note).not.toContain(variantTestCaveat('kickboxing_full'));
  });

  it('combatFieldBatteryFor: валидная пара дисциплина+вариант даёт 7+вариант; явный variant id тоже работает', () => {
    const kick = makePlan({ discipline: 'kickboxing', styleVariant: 'kickboxing_full' });
    expect(combatFieldBatteryFor(kick).map((t) => t.id)).toEqual([...BASE_IDS, 'field_tkd_kick']);
    expect(
      combatFieldBatteryFor({ discipline: 'wrestling', styleVariant: 'wrestling_freestyle' }).map((t) => t.id),
    ).toEqual([...BASE_IDS, 'field_sjft']);
    expect(combatFieldBatteryFor('bjj_gi').map((t) => t.id)).toEqual([...BASE_IDS, 'field_sjft']);
    expect(combatFieldBatteryFor('unknown').map((t) => t.id)).toEqual(BASE_IDS);
  });
});

describe('C-P1-5: testBattery показывает строки активных вариант-тестов', () => {
  it('валидный вариант добавляет строку и учитывает её в testsWithData; чужой — нет', () => {
    const rows = [
      { date: '2026-09-01', testId: 'field_tkd_kick' as const, value: 30 },
      { date: '2026-09-10', testId: 'field_tkd_kick' as const, value: 40 },
    ];
    const valid = testBattery(rows, makePlan({ discipline: 'kickboxing', styleVariant: 'kickboxing_full' }));
    const line = valid.lines.find((l) => l.testId === 'field_tkd_kick');
    expect(line).toBeTruthy();
    expect(line!.latest).toBe(40);
    expect(line!.trend).toBe('up');
    expect(valid.testsWithData).toBe(1);
    expect(valid.lines.some((l) => l.testId === 'field_sjft')).toBe(false);

    const mismatch = testBattery(rows, makePlan({ discipline: 'mma', styleVariant: 'kickboxing_full' }));
    expect(mismatch.lines.map((l) => l.testId)).toEqual(BASE_IDS);
    expect(mismatch.testsWithData).toBe(0);
  });
});

describe('C-P1-5: журнал и факты понимают вариантные id', () => {
  it('normalizeTests принимает валидный variant-замер и отсекает мусор', () => {
    const rows = [
      { date: '2026-09-01', testId: 'field_sjft', value: 70 },
      { date: '2026-09-02', testId: 'field_tkd_kick', value: 40 },
      { date: '2026-09-03', testId: 'field_sjft', value: 99999 },
      { date: '2026-09-04', testId: 'field_tkd_kick', value: -1 },
    ] as any;
    const out = normalizeTests(rows);
    expect(out.map((e) => e.testId).sort()).toEqual(['field_sjft', 'field_tkd_kick']);
  });

  it('addTest/loadTests сохраняют variant-тест', () => {
    expect(addTest('2026-09-10', 'field_sjft', 70)).toBe(true);
    expect(addTest('2026-09-10', 'field_sjft', 99999)).toBe(false);
    const rows = loadTests();
    expect(rows).toHaveLength(1);
    expect(rows[0].testId).toBe('field_sjft');
  });

  it('loadCombatTestBatteryFacts отдаёт variant-id в fieldTestIdsByDate', () => {
    const fakeStorage = (data: Record<string, string>): CombatTestBatteryStorage => ({
      getItem: (key: string) => data[key] ?? null,
    });
    const facts = loadCombatTestBatteryFacts(
      fakeStorage({
        [COMBAT_GRIP_KEY]: JSON.stringify([{ date: TEST_DATE, hand: 'L', gripKg: 50 }]),
        [COMBAT_TESTS_KEY]: JSON.stringify([
          ...COMBAT_TEST_BATTERY.map((t) => ({
            date: TEST_DATE,
            testId: t.id,
            value: (t.plausible[0] + t.plausible[1]) / 2,
          })),
          { date: TEST_DATE, testId: 'field_sjft', value: 70 },
          { date: TEST_DATE, testId: 'field_tkd_kick', value: 99999 },
        ]),
      }),
    );
    expect(facts.fieldDates).toEqual([TEST_DATE]);
    expect(facts.fieldTestIdsByDate[TEST_DATE]).toContain('field_sjft');
    expect(facts.fieldTestIdsByDate[TEST_DATE]).not.toContain('field_tkd_kick');
    expect(facts.fieldTestIdsByDate[TEST_DATE]).toHaveLength(8);
  });

  it('загрузка фактов + расписание с вариантом закрывают поле только всеми 8', () => {
    const fakeStorage = (data: Record<string, string>): CombatTestBatteryStorage => ({
      getItem: (key: string) => data[key] ?? null,
    });
    const storage = fakeStorage({
      [COMBAT_TESTS_KEY]: JSON.stringify(
        [...BASE_IDS, 'field_sjft'].map((id) => {
          const def =
            COMBAT_TEST_BATTERY.find((t) => t.id === id) ?? COMBAT_VARIANT_TEST_BATTERY.find((t) => t.id === id)!;
          return {
            date: TEST_DATE,
            testId: id,
            value: (def.plausible[0] + def.plausible[1]) / 2,
          };
        }),
      ),
    });
    const facts = loadCombatTestBatteryFacts(storage);
    const events = combatTestBatterySchedule(makePlan({ styleVariant: 'wrestling_greco' }), {
      today: TODAY,
      ...facts,
    });
    const field = fieldEvent(events);
    expect(field.status).toBe('done');
    expect(field.doneCount).toBe(8);
    expect(field.total).toBe(8);
  });
});
