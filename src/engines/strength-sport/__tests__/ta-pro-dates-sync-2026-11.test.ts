/**
 * ta-pro-dates-sync-2026-11.test.ts — per-session даты/тейпер и честная
 * синхронизация sets/workSets без синтетических подходов.
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { sessionDateFor, daysUntil } from '../strength-sport-ta-dates.engine';

const WM = { snatch: 100, cleanJerk: 125, backSquat: 170, frontSquat: 145, deadlift: 200 };

describe('per-session даты и тейпер', () => {
  it('дата сессии = startDate + (неделя-1)*7 + (день-1)', () => {
    expect(sessionDateFor('2026-01-05', 1, 1)).toBe('2026-01-05');
    expect(sessionDateFor('2026-01-05', 1, 4)).toBe('2026-01-08');
    expect(sessionDateFor('2026-01-05', 2, 1)).toBe('2026-01-12');
    expect(daysUntil('2026-01-20', '2026-01-05')).toBe(15);
  });

  it('план с startDate ставит даты сессиям', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'advanced',
      weeks: 8,
      daysPerWeek: 4,
      workMax: WM,
      startDate: '2026-01-05',
      competitionDate: '2026-03-01',
    } as any);
    const sessions = p.weeksData.flatMap((w) => w.sessions);
    expect(sessions.every((s) => !!s.date)).toBe(true);
    expect(sessions[0].date).toBe('2026-01-05');
  });

  it('сессия за 2 дня до старта легче, чем за 10 дней (per-session, не по неделе)', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'advanced',
      weeks: 8,
      daysPerWeek: 4,
      workMax: WM,
      startDate: '2026-01-05',
      competitionDate: '2026-03-01',
    } as any);
    const sessions = p.weeksData.flatMap((w) => w.sessions);
    const date = '2026-02-27';
    const near = sessions.find((s) => s.date === date);
    expect(near, 'нет сессии 2026-02-27').toBeTruthy();
    // Та же дата, но старт на неделю позже: за 9 дней сессия должна быть легче,
    // чем за 2 дня. Это доказывает, что тейпер считается по дате сессии, а не недели.
    const farPlan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'advanced',
      weeks: 8,
      daysPerWeek: 4,
      workMax: WM,
      startDate: '2026-01-05',
      competitionDate: '2026-03-08',
    } as any);
    const far = farPlan.weeksData.flatMap((w) => w.sessions).find((s) => s.date === date);
    expect(far, 'нет сессии 2026-02-27 в дальнем плане').toBeTruthy();
    const sets = (sess: any) => sess.exercises.reduce((a: number, e: any) => a + e.sets, 0);
    const maxWeight = (sess: any) => Math.max(...sess.exercises.map((e: any) => e.weight));
    expect(sets(near)).toBeLessThan(sets(far));
    expect(maxWeight(near)).toBeLessThanOrEqual(maxWeight(far));
  });
});

describe('finalize: без синтетических workSets', () => {
  it('sets > workSets синхронизируются по факту и дают предупреждение', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: WM,
    } as any);
    const ex = p.weeksData[0].sessions[0].exercises[0];
    ex.sets = 5;
    ex.workSets = ex.workSets.slice(0, 3);
    const f = finalizeStrengthSportPlan(p);
    const after = f.weeksData[0].sessions[0].exercises[0];
    expect(after.sets).toBe(3);
    expect(after.workSets.length).toBe(3);
    expect((f.validation?.warnings || []).join(' ')).toContain('без синтетики');
  });
});
