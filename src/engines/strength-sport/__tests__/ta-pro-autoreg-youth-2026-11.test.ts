/**
 * ta-pro-autoreg-youth-2026-11.test.ts — завершение roadmap: слой авторегуляции,
 * youth-категории IWF, разминка mock-старта и заявки от прогноза пика.
 */
import { describe, it, expect } from 'vitest';
import { buildAutoregulation } from '../strength-sport-ta-autoregulation.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { getIWFCategoryForAge } from '../strength-sport-finalize.engine';
import { buildWLMeetPlan } from '../strength-sport-attempts.engine';

const WM = { snatch: 100, cleanJerk: 125, backSquat: 170, frontSquat: 145, deadlift: 200 };

describe('авторегуляция (сводный слой)', () => {
  it('без сигналов — null', () => {
    expect(buildAutoregulation({})).toBeNull();
    expect(buildAutoregulation({ acwr: { ratio: 1.1, zone: 'optimal' } })).toBeNull();
  });

  it('ACWR dangerous — high, совет билдера', () => {
    const r = buildAutoregulation({ acwr: { ratio: 1.7, zone: 'dangerous' } })!;
    expect(r.level).toBe('high');
    expect(r.flags.join(' ')).toContain('ACWR dangerous');
    expect(r.advice.join(' ')).toContain('×0.60');
    expect(r.note).toContain('только советует');
  });

  it('ACWR caution + VBT 25% + дневник −7% — несколько флагов', () => {
    const r = buildAutoregulation({
      acwr: { ratio: 1.4, zone: 'caution' },
      velocityLossPct: 25,
      diaryTrend: [{ lift: 'snatch', changePct: -7 }],
    })!;
    expect(r.flags.length).toBe(3);
    expect(r.level).toBe('caution');
    expect(r.advice.join(' ')).toContain('Pareja-Blanco');
    expect(r.advice.join(' ')).toContain('−5%');
  });

  it('HRV dangerous — high и advisory-оговорка', () => {
    const r = buildAutoregulation({ hrv: { zone: 'dangerous' } })!;
    expect(r.level).toBe('high');
    expect(r.advice.join(' ')).toContain('разгрузку');
    expect(r.advice.join(' ')).toContain('advisory');
    expect(r.advice.join(' ')).toContain('не автоправка веса');
    expect(r.advice.join(' ')).not.toContain('×0.85');
  });

  it('builder передаёт ACWR в план', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: WM,
      acwr: { ratio: 1.7, zone: 'dangerous' },
    } as any);
    expect(p.autoregulation?.level).toBe('high');
    expect(p.rationale.join(' ')).toContain('Авторегуляция');
  });

  it('hrvZone из входа доходит до авторегуляции', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: WM,
      hrvZone: 'dangerous',
    } as any);
    expect(p.autoregulation?.level).toBe('high');
    expect(p.autoregulation?.flags.join(' ')).toContain('HRV');
  });
});

describe('youth-категории IWF', () => {
  it('13-17 — youth-шкала; взрослые — сеньорская', () => {
    expect(getIWFCategoryForAge(60, 'male', 15)).toBe('60');
    expect(getIWFCategoryForAge(96, 'male', 15)).toBe('+95');
    expect(getIWFCategoryForAge(50, 'female', 15)).toBe('53');
    expect(getIWFCategoryForAge(80, 'male', 30)).toBe('85');
    expect(getIWFCategoryForAge(80, 'male', null)).toBe('85');
  });

  it('карточка попыток получает youth-категорию по возрасту', () => {
    const m = buildWLMeetPlan(60, 75, 'balanced', { bodyweight: 60, sex: 'male', age: 15 })!;
    expect(m.category).toBe('60');
  });
});

describe('mock-старт: разминка до opener', () => {
  it('5 ступеней на рывок и толчок, веса растут', () => {
    const m = buildMockMeet({ snatch: 100, cleanJerk: 125 })!;
    expect(m.snatchWarmup).toHaveLength(5);
    expect(m.cleanJerkWarmup).toHaveLength(5);
    expect(m.snatchWarmup![0].pct).toBe(0.5);
    for (let i = 1; i < m.snatchWarmup!.length; i++) {
      expect(m.snatchWarmup![i].weight).toBeGreaterThanOrEqual(m.snatchWarmup![i - 1].weight);
    }
  });
});

describe('заявки от прогноза пика', () => {
  it('по умолчанию — от текущего ПМ', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      workMax: WM,
    } as any);
    expect(p.attemptBasis).toBe('current');
    expect(p.wlMeetPlan?.snatch.opener).toBe(92);
  });

  it('attemptsFromForecast — opener выше текущего и basis=projected', () => {
    const base = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      workMax: WM,
    } as any);
    const proj = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      workMax: WM,
      attemptsFromForecast: true,
    } as any);
    expect(proj.attemptBasis).toBe('projected');
    expect(proj.wlMeetPlan?.snatch.opener).toBeGreaterThan(base.wlMeetPlan!.snatch.opener);
    expect(proj.rationale.join(' ')).toContain('прогноза пика');
  });

  it('цикл тоже умеет projected и youth-категорию', () => {
    const p = buildSSCyclePlan(
      'ss-ta-general-8',
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 5,
        workMax: WM,
        attemptsFromForecast: true,
        age: 15,
        bodyweight: 100,
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(p.attemptBasis).toBe('projected');
    expect(p.wlMeetPlan?.snatch.opener).toBeGreaterThan(92);
    expect(p.wlMeetPlan?.category).toBe('+95');
  });
});
