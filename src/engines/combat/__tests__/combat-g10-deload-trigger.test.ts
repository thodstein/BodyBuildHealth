/**
 * combat-g10-deload-trigger.test.ts — G10: авто-делод по триггерам мониторинга.
 *
 * Порогов не добавляем: ACWR `dangerous` = уже существующая зона (>1.5 в
 * combat-monitoring), HRV `dangerous` = существующий грейд. Триггер:
 *  - ACWR dangerous в двух последних оценках подряд;
 *  - последний HRV dangerous;
 *  - >=2 пропущенные плановые сессии.
 * Пустая/короткая история — без повода. Билдер форсит делод на триггерной неделе
 * и сдвигает ATR-фазы после неё; тапер/после боя/сезон/последняя/уже делод —
 * не трогает.
 */
import { describe, it, expect } from 'vitest';
import { evaluateCombatDeloadTriggers } from '../combat-deload-trigger';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import type { CombatInput, CombatPlan } from '../combat.types';

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 10,
  daysPerWeek: 3,
  bodyweight: 80,
  startDate: '2026-01-05',
  periodizationModel: 'atr_10',
} as CombatInput;

const build = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...base, ...over } as CombatInput);
const weekOf = (p: CombatPlan, w: number) => p.weeksData.find((x) => x.week === w)!;
const autoKeys = (p: CombatPlan) =>
  Object.keys((p.inputSnapshot as any) || {}).filter((k) => k === 'autoDeloadWeek' || k === 'autoDeloadReasons');

describe('G10 · evaluateCombatDeloadTriggers', () => {
  it('ACWR dangerous две последние оценки → trigger', () => {
    expect(evaluateCombatDeloadTriggers({ acwrZones: ['optimal', 'dangerous', 'dangerous'] })).toMatchObject({
      trigger: true,
    });
    expect(evaluateCombatDeloadTriggers({ acwrZones: ['dangerous', 'dangerous'] }).reasons.join(' ')).toContain('ACWR');
  });

  it('одна dangerous (или dangerous → caution) → нет', () => {
    expect(evaluateCombatDeloadTriggers({ acwrZones: ['optimal', 'dangerous'] }).trigger).toBe(false);
    expect(evaluateCombatDeloadTriggers({ acwrZones: ['dangerous', 'caution'] }).trigger).toBe(false);
    expect(evaluateCombatDeloadTriggers({ acwrZones: ['dangerous'] }).trigger).toBe(false);
  });

  it('последний HRV dangerous → trigger; caution/optimal → нет', () => {
    expect(evaluateCombatDeloadTriggers({ hrvGrades: ['optimal', 'dangerous'] })).toMatchObject({ trigger: true });
    expect(evaluateCombatDeloadTriggers({ hrvGrades: ['dangerous', 'caution'] }).trigger).toBe(false);
    expect(evaluateCombatDeloadTriggers({ hrvGrades: ['optimal'] }).trigger).toBe(false);
  });

  it('>=2 пропущенные сессии → trigger; 1/0 → нет', () => {
    expect(evaluateCombatDeloadTriggers({ missedSessions: 2 }).trigger).toBe(true);
    expect(evaluateCombatDeloadTriggers({ missedSessions: 2 }).reasons.join(' ')).toContain('2');
    expect(evaluateCombatDeloadTriggers({ missedSessions: 1 }).trigger).toBe(false);
    expect(evaluateCombatDeloadTriggers({ missedSessions: 0 }).trigger).toBe(false);
  });

  it('пустая/нечисловая история → нет триггера и пустые причины', () => {
    expect(evaluateCombatDeloadTriggers({})).toEqual({ trigger: false, reasons: [] });
    expect(evaluateCombatDeloadTriggers({ acwrZones: [], hrvGrades: [], missedSessions: NaN })).toEqual({
      trigger: false,
      reasons: [],
    });
    expect(evaluateCombatDeloadTriggers({ acwrZones: ['dangerous', 'dangerous'], hrvGrades: ['dangerous'] })).toEqual({
      trigger: true,
      reasons: ['ACWR dangerous две оценки подряд', 'HRV dangerous (последний грейд)'],
    });
  });
});

describe('G10 · билдер: форс делода и сдвиг фаз ATR', () => {
  const deloadWeeks = (p: CombatPlan) => p.weeksData.filter((w) => w.deload).map((w) => w.week);
  const noAdjacentDeloads = (p: CombatPlan) => {
    for (let i = 1; i < p.weeksData.length; i++)
      expect(p.weeksData[i].deload && p.weeksData[i - 1].deload, `два делода подряд: Н${i}/${i + 1}`).toBe(false);
  };

  it('10 нед ATR, кандидат 3: рядом натуральный делод W4 → выбирается свободная W6, форс один', () => {
    const plain = build();
    const plan = build({
      autoDeloadWeek: 3,
      autoDeloadReasons: ['ACWR dangerous две оценки подряд'],
    });
    // W3 не годится: следующая W4 — уже делод; W4 — делод; W5 — рядом с делодом.
    expect((plan.inputSnapshot as any).autoDeloadWeek).toBe(6);
    const w6 = weekOf(plan, 6);
    expect(w6.phase).toBe('deload');
    expect(w6.deload).toBe(true);
    expect(w6.taper).toBe(false);
    // натуральный делод W4 не тронут, соседней недели-делода нет
    expect(weekOf(plan, 4).deload).toBe(true);
    expect(weekOf(plan, 5).deload).toBe(false);
    expect(weekOf(plan, 7).deload).toBe(false);
    expect(deloadWeeks(plan)).toEqual([4, 6]);
    noAdjacentDeloads(plan);
    // realization не потеряна; натуральный W8 после сдвига не стал вторым делодом
    expect(weekOf(plan, 9).taper).toBe(true);
    expect(weekOf(plan, 10).taper).toBe(true);
    expect(weekOf(plan, 8).deload).toBe(false);
    expect(plan.rationale.some((r) => r.startsWith('Авто-делод нед 6:'))).toBe(true);
    expect(plan.rationale.join(' ')).toContain('ACWR dangerous две оценки подряд');
    expect(plan.id).not.toBe(plain.id);
  });

  it('кандидат 2: единственный форс-делод, натуральные делоды после него не дублируются', () => {
    const plan = build({ autoDeloadWeek: 2, autoDeloadReasons: ['HRV dangerous (последний грейд)'] });
    expect((plan.inputSnapshot as any).autoDeloadWeek).toBe(2);
    expect(deloadWeeks(plan)).toEqual([2]);
    noAdjacentDeloads(plan);
    expect(weekOf(plan, 9).taper).toBe(true);
    expect(weekOf(plan, 10).taper).toBe(true);
  });

  it('6 нед: кандидат 3 рядом с натуральным делодом W4 → делода нет (и нет трёх подряд)', () => {
    const declined = build({ weeks: 6, autoDeloadWeek: 3, autoDeloadReasons: ['x'] });
    expect((declined.inputSnapshot as any).autoDeloadWeek).toBeUndefined();
    expect(deloadWeeks(declined)).toEqual([4]);
    noAdjacentDeloads(declined);
    // старый applied-маркер с конфликтом не сохраняется «как есть»
    const legacyApplied = build({ weeks: 6, autoDeloadWeek: 3, autoDeloadAppliedWeek: 3 });
    expect((legacyApplied.inputSnapshot as any).autoDeloadWeek).toBeUndefined();
    expect(deloadWeeks(legacyApplied)).toEqual([4]);
    // кандидат 2 свободен: один форс, тапер W6 сохранён
    const accepted = build({ weeks: 6, autoDeloadWeek: 2, autoDeloadReasons: ['x'] });
    expect((accepted.inputSnapshot as any).autoDeloadWeek).toBe(2);
    expect(deloadWeeks(accepted)).toEqual([2]);
    expect(weekOf(accepted, 6).taper).toBe(true);
    noAdjacentDeloads(accepted);
  });

  it('уже делод/тапер/последняя/в сезоне/после боя — занятые/соседние недели не форсятся', () => {
    const plain = build();
    // W4 — натуральный делод; W3/W5 рядом с ним, поэтому ближайшая свободная W6.
    const already = build({ autoDeloadWeek: 4, autoDeloadReasons: ['x'] });
    expect((already.inputSnapshot as any).autoDeloadWeek).toBe(6);
    expect(weekOf(already, 4).deload).toBe(true);
    // тапер (ATR 10: W9 — realization/taper) и последняя — отказ
    expect(weekOf(plain, 9).taper).toBe(true);
    for (const bad of [9, 10]) {
      const blocked = build({ autoDeloadWeek: bad, autoDeloadReasons: ['x'] });
      expect(weekOf(blocked, bad).deload, `Н${bad}`).toBe(bad === 10 ? false : weekOf(plain, bad).deload);
      expect((blocked.inputSnapshot as any).autoDeloadWeek).toBeUndefined();
    }
    // в сезоне
    const season = build({ weeks: 6, seasonMode: 'in_season', inSeasonSessions: 2, autoDeloadWeek: 2 });
    expect(weekOf(season, 2).inSeason).toBe(true);
    expect(weekOf(season, 2).deload).toBe(false);
    expect(autoKeys(season)).toEqual([]);
    // после боя (бой в неделе 5 → переходная W6); W6 и соседние W5/W7 заняты
    const postFight = build({
      fightDate: '2026-02-02',
      taperWeeks: 2,
      autoDeloadWeek: 6,
      autoDeloadReasons: ['x'],
    });
    expect(weekOf(postFight, 6).postFight).toBe(true);
    expect(autoKeys(postFight)).toEqual([]);
  });

  it('пересборка с уже применённым делодом не добавляет второй', () => {
    const first = build({ autoDeloadWeek: 3, autoDeloadReasons: ['ACWR dangerous две оценки подряд'] });
    const applied = (first.inputSnapshot as any).autoDeloadWeek;
    expect(applied).toBe(6);
    const second = build({
      autoDeloadWeek: applied,
      autoDeloadAppliedWeek: applied,
      autoDeloadReasons: ['ACWR dangerous две оценки подряд'],
    });
    expect(second.id).toBe(first.id);
    expect(deloadWeeks(second)).toEqual(deloadWeeks(first));
    expect((second.inputSnapshot as any).autoDeloadWeek).toBe(applied);
    expect((second.inputSnapshot as any).autoDeloadAppliedWeek).toBeUndefined();
  });

  it('тестовая неделя не встаёт в неделю авто-делода', () => {
    const p = finalizeCombatPlan(
      build({ autoDeloadWeek: 3, autoDeloadReasons: ['x'], testWeekEvery: 6 } as Partial<CombatInput>),
    );
    expect((p.inputSnapshot as any).autoDeloadWeek).toBe(6);
    expect(weekOf(p, 6).testWeek).toBeUndefined();
    expect(weekOf(p, 6).sessions.some((s) => s.sessionTag === 'test')).toBe(false);
    // ближайший натуральный делод W4 — хозяин теста
    expect(weekOf(p, 4).testWeek).toBe(true);
  });

  it('без autoDeloadWeek — старый снимок/id байт-в-байт, новых ключей нет', () => {
    const plain = build();
    expect(autoKeys(plain)).toEqual([]);
    expect(JSON.stringify(plain.inputSnapshot)).not.toContain('autoDeload');
    // пин базовой конфигурации (до G10 id не менялся)
    expect(plain.id).toBe('cb_0jx6osk');
  });
});
