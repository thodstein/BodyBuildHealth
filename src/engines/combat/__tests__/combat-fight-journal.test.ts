/**
 * combat-fight-journal.test.ts — C-P2-6: журнал боёв, синхронизация с годовым
 * планом (без потери ручных боёв) и напоминания на фиксированных датах.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  COMBAT_FIGHT_STORAGE_ERROR,
  COMBAT_FIGHT_VALIDATION_ERROR,
  COMBAT_FIGHTS_CAP,
  COMBAT_FIGHTS_KEY,
  addCombatFight,
  addCombatFightDetailed,
  loadCombatFights,
  removeCombatFight,
  saveCombatFights,
  syncCombatFightsToAnnual,
  upcomingCombatReminders,
  validateCombatFightEntry,
} from '../combat-fight-journal';
import { isAnnualCBShape, loadAnnualCB, saveAnnualCB, type AnnualCB } from '../combat-annual';
import { combatTestBatterySchedule } from '../combat-test-battery';
import { shiftIsoDate } from '../../../core/local-date';
import type { CombatPlan } from '../combat.types';

describe('combat-fight-journal · журнал боёв', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('addCombatFight: валидация даты/имени, детерминированный id, дедуп', () => {
    const e = addCombatFight({
      date: '2027-03-01',
      name: '  Кубок  ',
      discipline: 'mma',
      result: 'win',
      weightKg: 70.5,
      notes: ' ok ',
    });
    expect(e).toBeTruthy();
    expect(e!.id).toMatch(/^f_2027-03-01_[a-z0-9]+$/);
    expect(e).toMatchObject({
      date: '2027-03-01',
      name: 'Кубок',
      discipline: 'mma',
      result: 'win',
      weightKg: 70.5,
      notes: 'ok',
    });
    expect(loadCombatFights()).toEqual([e]);

    // Тот же бой (регистр/пробелы не важны) — тот же id, дубль не растёт.
    const again = addCombatFight({ date: '2027-03-01', name: 'кубок' });
    expect(again!.id).toBe(e!.id);
    expect(loadCombatFights()).toHaveLength(1);
    expect(loadCombatFights()[0].name).toBe('кубок');

    // Невалидные дата/имя отбрасываются.
    expect(addCombatFight({ date: '2027-02-30', name: 'Бой' })).toBeNull();
    expect(addCombatFight({ date: '01.03.2027', name: 'Бой' })).toBeNull();
    expect(addCombatFight({ date: '2027-03-02', name: '   ' })).toBeNull();
    expect(addCombatFight(null as any)).toBeNull();
    expect(loadCombatFights()).toHaveLength(1);
  });

  it('validateCombatFightEntry / addCombatFightDetailed: validation vs storage failure различаются', () => {
    const invalid = validateCombatFightEntry({ date: '2027-02-30', name: 'Бой' });
    expect(invalid).toEqual({ ok: false, error: COMBAT_FIGHT_VALIDATION_ERROR });
    expect(COMBAT_FIGHT_VALIDATION_ERROR).toContain('проверьте дату (ГГГГ-ММ-ДД) и название');
    expect(validateCombatFightEntry({ date: '01.03.2027', name: 'Бой' })).toEqual({
      ok: false,
      error: COMBAT_FIGHT_VALIDATION_ERROR,
    });
    expect(validateCombatFightEntry({ date: '2027-03-01', name: '   ' })).toEqual({
      ok: false,
      error: COMBAT_FIGHT_VALIDATION_ERROR,
    });

    const valid = validateCombatFightEntry({ date: '2027-03-01', name: '  Кубок  ' });
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.entry).toMatchObject({ date: '2027-03-01', name: 'Кубок' });
    expect(addCombatFightDetailed({ date: 'bad', name: 'Кубок' })).toEqual({
      ok: false,
      error: COMBAT_FIGHT_VALIDATION_ERROR,
    });
    expect(loadCombatFights()).toEqual([]);

    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COMBAT_FIGHTS_KEY) throw new Error('QuotaExceededError');
      origSet(key, value);
    });
    try {
      const fail = addCombatFightDetailed({ date: '2027-03-01', name: 'Кубок' });
      expect(fail).toEqual({ ok: false, error: COMBAT_FIGHT_STORAGE_ERROR });
      expect(COMBAT_FIGHT_STORAGE_ERROR).toContain('не удалось сохранить журнал');
      expect(loadCombatFights()).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('cap 50, сортировка по дате, removeCombatFight и битый JSON', () => {
    for (let i = 0; i < 55; i++) {
      const r = addCombatFight({ date: shiftIsoDate('2027-01-01', i), name: `Бой ${i}` });
      expect(r).toBeTruthy();
    }
    const list = loadCombatFights();
    expect(list).toHaveLength(COMBAT_FIGHTS_CAP);
    expect(list[0].date).toBe(shiftIsoDate('2027-01-01', 5));
    const dates = list.map((x) => x.date);
    expect([...dates].sort()).toEqual(dates);

    const victim = list[10];
    expect(removeCombatFight(victim.id)).toBe(true);
    expect(loadCombatFights()).toHaveLength(COMBAT_FIGHTS_CAP - 1);
    expect(loadCombatFights().some((x) => x.id === victim.id)).toBe(false);
    expect(removeCombatFight('нет-такого')).toBe(false);
    expect(removeCombatFight('')).toBe(false);

    localStorage.setItem(COMBAT_FIGHTS_KEY, '{oops');
    expect(loadCombatFights()).toEqual([]);

    expect(saveCombatFights([{ date: 'bad', name: 'x' } as any, { id: 'f', date: '2027-04-01', name: 'Финал' }])).toBe(
      true,
    );
    expect(loadCombatFights().map((x) => x.name)).toEqual(['Финал']);
  });
});

describe('combat-fight-journal · синхронизация с годовым планом', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  const annual = (competitions: AnnualCB['competitions'] = []): AnnualCB => ({
    id: 'ann_test',
    totalWeeks: 52,
    discipline: 'mma',
    blocks: [{ id: 'b1', startWeek: 1, weeks: 52, discipline: 'mma', phase: 'accumulation', status: 'planned' }],
    competitions,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  it('добавляет бой как secondary, сохраняет ручные бои, дедуп по id и date+name, не мутирует вход', () => {
    const entry = addCombatFight({ date: '2027-03-01', name: 'Кубок', discipline: 'mma' })!;
    const src = annual([{ id: 'comp_1', name: 'Ручной', date: '2027-01-10', priority: 'main' }]);
    const out = syncCombatFightsToAnnual(src, [entry]);
    expect(isAnnualCBShape(out)).toBe(true);
    expect(out.id).toBe('ann_test');
    expect(out.totalWeeks).toBe(52);
    expect(out.competitions.map((c) => c.date)).toEqual(['2027-01-10', '2027-03-01']);
    expect(out.competitions[0]).toMatchObject({ id: 'comp_1', name: 'Ручной', priority: 'main' });
    expect(out.competitions[1]).toEqual({
      id: `fight_${entry.id}`,
      name: 'Кубок',
      date: '2027-03-01',
      priority: 'secondary',
    });
    // Вход не мутирован.
    expect(src.competitions).toHaveLength(1);
    expect(out.competitions).not.toBe(src.competitions);

    // Повторная синхронизация идемпотентна.
    const twice = syncCombatFightsToAnnual(out, [entry]);
    expect(twice.competitions).toHaveLength(2);

    // Ручной бой с той же парой (date, name) не дублируется.
    const manualSame = annual([{ id: 'manual_x', name: 'Кубок', date: '2027-03-01' }]);
    const dedup = syncCombatFightsToAnnual(manualSame, [entry]);
    expect(dedup.competitions).toHaveLength(1);
    expect(dedup.competitions[0].id).toBe('manual_x');

    // Существующий id fight_* не дублируется.
    const existingFight = annual([{ id: `fight_${entry.id}`, name: 'Старое имя', date: '2027-02-01' }]);
    const byId = syncCombatFightsToAnnual(existingFight, [entry]);
    expect(byId.competitions).toHaveLength(1);
    expect(byId.competitions[0].name).toBe('Старое имя');

    // id записи журнала сохраняется при синхронизации (fight_<entry.id>).
    const custom = syncCombatFightsToAnnual(annual(), [{ id: 'f_custom', date: '2027-05-01', name: 'Кастом' } as any]);
    expect(custom.competitions[0].id).toBe('fight_f_custom');

    // Round-trip через Storage года: результат синхронизации читается обратно.
    saveAnnualCB(out);
    expect(loadAnnualCB()?.competitions.map((c) => c.id)).toEqual(['comp_1', `fight_${entry.id}`]);
  });

  it('annual === null → минимальный валидный год с боями', () => {
    const entry = addCombatFight({ date: '2027-03-01', name: 'Кубок', discipline: 'boxing' })!;
    const out = syncCombatFightsToAnnual(null, [entry]);
    expect(isAnnualCBShape(out)).toBe(true);
    expect(out.totalWeeks).toBe(52);
    expect(out.blocks.reduce((s, b) => s + b.weeks, 0)).toBe(52);
    expect(out.discipline).toBe('boxing');
    expect(out.competitions).toHaveLength(1);
    expect(out.competitions[0].id).toBe(`fight_${entry.id}`);

    const empty = syncCombatFightsToAnnual(null, []);
    expect(isAnnualCBShape(empty)).toBe(true);
    expect(empty.competitions).toEqual([]);
  });

  it('удаление из журнала убирает fight_* из года, ручные соревнования сохраняются', () => {
    const a = { id: 'f_a', date: '2027-03-01', name: 'Кубок А' };
    const b = { id: 'f_b', date: '2027-04-01', name: 'Кубок Б' };
    const src = annual([{ id: 'comp_manual', name: 'Ручной', date: '2027-01-10', priority: 'main' }]);
    const withBoth = syncCombatFightsToAnnual(src, [a, b]);
    expect(withBoth.competitions.map((c) => c.id)).toEqual(['comp_manual', 'fight_f_a', 'fight_f_b']);

    const afterDelete = syncCombatFightsToAnnual(withBoth, [b]);
    expect(afterDelete.competitions.map((c) => c.id)).toEqual(['comp_manual', 'fight_f_b']);
    expect(afterDelete.competitions[0]).toMatchObject({ id: 'comp_manual', name: 'Ручной', priority: 'main' });

    const empty = syncCombatFightsToAnnual(afterDelete, []);
    expect(empty.competitions.map((c) => c.id)).toEqual(['comp_manual']);
    expect(empty.competitions[0]).toMatchObject({ id: 'comp_manual', name: 'Ручной', priority: 'main' });
  });
});

describe('combat-fight-journal · напоминания', () => {
  const makePlan = (over: Record<string, unknown> = {}): CombatPlan =>
    ({
      id: 'cb_rem',
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks: 6,
      patternId: 'combat_3',
      rationale: [],
      weeksData: [
        { week: 1, phase: 'accumulation', sessions: [] },
        { week: 2, phase: 'accumulation', sessions: [] },
        {
          week: 3,
          phase: 'accumulation',
          testWeek: true,
          sessions: [{ day: 1, week: 3, sessionTag: 'test', character: 'лёг', exercises: [] }],
        },
        { week: 4, phase: 'transmutation', sessions: [] },
        {
          week: 5,
          phase: 'realization',
          testWeek: true,
          sessions: [{ day: 1, week: 5, sessionTag: 'upper_power', character: 'тяж', exercises: [] }],
        },
        { week: 6, phase: 'taper', sessions: [] },
      ],
      inputSnapshot: {
        discipline: 'mma',
        goal: 'camp',
        level: 'intermediate',
        weeks: 6,
        daysPerWeek: 3,
        startDate: '2027-02-01',
        fightDate: '2027-03-15',
        taperWeeks: 2,
        weightCutProtocol: { weighInType: 'day_before_24h' },
        ...over,
      },
    }) as any;

  it('сегодня/будущее: бои журнала, бой плана, тапер, взвешивание, тестовая неделя; сортировка по дате', () => {
    const fights = [
      { id: 'f1', date: '2027-02-20', name: 'Спарринг' },
      { id: 'f2', date: '2027-03-10', name: 'Турнир' },
      { id: 'f3', date: '2027-02-19', name: 'Прошлый' },
      { id: 'f4', date: '2027-02-30', name: 'Битый' },
    ];
    const res = upcomingCombatReminders(makePlan(), fights, '2027-02-20');
    expect(res.map((r) => ({ date: r.date, kind: r.kind, daysLeft: r.daysLeft }))).toEqual([
      { date: '2027-02-20', kind: 'fight', daysLeft: 0 },
      { date: '2027-03-01', kind: 'taper', daysLeft: 9 },
      { date: '2027-03-01', kind: 'test', daysLeft: 9 },
      { date: '2027-03-10', kind: 'fight', daysLeft: 18 },
      { date: '2027-03-14', kind: 'weighin', daysLeft: 22 },
      { date: '2027-03-15', kind: 'fight', daysLeft: 23 },
    ]);
    expect(res.find((r) => r.date === '2027-02-20')!.text).toBe('Бой: Спарринг');
    expect(res.find((r) => r.kind === 'taper')!.text).toBe('Тапер 2 нед к бою 2027-03-15');
    expect(res.find((r) => r.kind === 'weighin')!.text).toBe('Взвешивание за 24 ч до боя');
    expect(res.find((r) => r.kind === 'test')!.text).toBe('Тестовая неделя 5');
    expect(res.some((r) => r.text.includes('Прошлый') || r.text.includes('Битый'))).toBe(false);
  });

  it('same_day_2h: взвешивание в день боя; прошедший бой плана не даёт напоминаний', () => {
    const sameDay = upcomingCombatReminders(
      makePlan({ weightCutProtocol: { weighInType: 'same_day_2h' } }),
      [],
      '2027-02-20',
    );
    const weigh = sameDay.find((r) => r.kind === 'weighin')!;
    expect(weigh.date).toBe('2027-03-15');
    expect(weigh.daysLeft).toBe(23);
    expect(weigh.text).toBe('Взвешивание в день боя');

    const pastFight = upcomingCombatReminders(makePlan({ fightDate: '2027-01-01' }), [], '2027-02-20');
    expect(pastFight.some((r) => r.kind === 'fight' || r.kind === 'taper' || r.kind === 'weighin')).toBe(false);
    expect(pastFight.map((r) => r.kind)).toEqual(['test']); // week 5 = 2027-03-01; week 3 в прошлом

    const invalidFight = upcomingCombatReminders(makePlan({ fightDate: '2027-02-30' }), [], '2027-02-20');
    expect(invalidFight.some((r) => r.kind === 'fight' || r.kind === 'taper' || r.kind === 'weighin')).toBe(false);
  });

  const oneWeekTestPlan = (startDate: string, day = 4): CombatPlan => {
    const p = makePlan({ startDate, fightDate: undefined });
    p.weeks = 1;
    p.weeksData = [
      {
        week: 1,
        phase: 'accumulation',
        testWeek: true,
        sessions: [{ day, week: 1, sessionTag: 'test', character: 'лёг', exercises: [] }],
      },
    ] as any;
    return p;
  };

  it('среда старта + тест-сессия день 4 → дата совпадает с каноном battery (четверг той же недели)', () => {
    const plan = oneWeekTestPlan('2027-02-03', 4);
    const battery = combatTestBatterySchedule(plan, { today: '2027-02-01' });
    const batteryDate = battery.find((e) => e.kind === '1rm')!.date;
    expect(batteryDate).toBe('2027-02-04');
    const res = upcomingCombatReminders(plan, [], '2027-02-01');
    const test = res.find((r) => r.kind === 'test')!;
    expect(test.date).toBe(batteryDate);
    expect(test.date).toBe('2027-02-04');
    expect(test.daysLeft).toBe(3);
  });

  it('понедельник старта + день 4 → +3 дня от старта, а не дата старта', () => {
    const plan = oneWeekTestPlan('2027-02-01', 4);
    const res = upcomingCombatReminders(plan, [], '2027-02-01');
    const test = res.find((r) => r.kind === 'test')!;
    expect(test.date).toBe('2027-02-04');
    expect(test.daysLeft).toBe(3);
  });

  it('без валидного startDate тестовая неделя — честный текст без даты (date="", daysLeft=null)', () => {
    const res = upcomingCombatReminders(makePlan({ startDate: undefined, fightDate: undefined }), [], '2027-02-20');
    const tests = res.filter((r) => r.kind === 'test');
    expect(tests).toHaveLength(2);
    for (const t of tests) {
      expect(t.date).toBe('');
      expect(t.daysLeft).toBeNull();
    }
    expect(tests.map((t) => t.text)).toEqual([
      'тестовая неделя 3 (дата не рассчитана — нет старта)',
      'тестовая неделя 5 (дата не рассчитана — нет старта)',
    ]);
  });
});
