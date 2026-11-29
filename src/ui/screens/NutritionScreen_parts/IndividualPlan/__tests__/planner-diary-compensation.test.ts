/**
 * planner-diary-compensation.test.ts — компенсация по факту дневника (rolling) и брифинг дня.
 *
 * Обещание продукта: «сегодняшние цели мягко учитывают вчерашний недобор/перебор»,
 * с жёсткими капами (±15 % ккал, ±10 % белка, ±15 % жира, ±20 % углеводов) и без
 * компенсации сегодняшнего дня самим собой.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { computeRollingCompensation } from '../planner-diary-adaptation';
import { buildDayBriefing } from '../planner-briefing';
import { writeDiaryV2 } from '../../diary-storage-v2';

const TARGET = { kcal: 2900, p: 180, f: 81, c: 363 };

const day = (kcal: number, p: number, f: number, c: number) => ({
  meals: {
    Приём: [{ name: 'test', qty: 100, kcal, p, f, c }],
  },
});

const iso = (d: string) => d;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('Компенсация по дневнику', () => {
  it('пустой дневник → без корректировки', () => {
    const r = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    expect(r.applied).toBe(false);
    expect(r.delta).toEqual({ kcal: 0, p: 0, f: 0, c: 0 });
    // Ранний выход («данных нет») не сочиняет заметку — это и есть «нет корректировки».
    expect(r.note).toBe('');
  });

  it('вчерашний недобор → сегодня добавляем (и это видно в заметке)', () => {
    writeDiaryV2({ '2026-11-28': day(1900, 150, 60, 200) } as any);
    const r = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    expect(r.applied).toBe(true);
    expect(r.delta.kcal).toBeGreaterThan(0);
    expect(r.delta.p).toBeGreaterThanOrEqual(0);
    expect(r.note).toMatch(/сегодня:/);
    expect(r.severity).toBe('high'); // недобор 1000 ккал = 34 % → high
  });

  it('вчерашний перебор → сегодня срезаем', () => {
    writeDiaryV2({ '2026-11-28': day(3900, 200, 100, 480) } as any);
    const r = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    expect(r.applied).toBe(true);
    expect(r.delta.kcal).toBeLessThan(0);
    expect(r.note).toMatch(/перебор/);
  });

  it('капы соблюдаются: гигантский недобор не «съедает» день', () => {
    writeDiaryV2({ '2026-11-28': day(500, 40, 10, 30) } as any);
    const r = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    // Вчера 50 % от недобора, но кап ±15 % ккал, финальный кап ×1.5 = ±22.5 %.
    expect(Math.abs(r.delta.kcal)).toBeLessThanOrEqual(Math.ceil(TARGET.kcal * 0.15 * 1.5) + 1);
    expect(Math.abs(r.delta.p)).toBeLessThanOrEqual(Math.ceil(TARGET.p * 0.1 * 1.5) + 1);
    expect(Math.abs(r.delta.f)).toBeLessThanOrEqual(Math.ceil(TARGET.f * 0.15 * 1.5) + 1);
    expect(Math.abs(r.delta.c)).toBeLessThanOrEqual(Math.ceil(TARGET.c * 0.2 * 1.5) + 1);
  });

  it('сам сегодняшний день не компенсируется (refDate уважается)', () => {
    // Сегодня — сильный перебор, вчера — ровно в цель. Компенсации быть не должно.
    writeDiaryV2({
      '2026-11-29': day(5000, 300, 150, 600),
      '2026-11-28': day(TARGET.kcal, TARGET.p, TARGET.f, TARGET.c),
    } as any);
    const r = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    expect(Math.abs(r.delta.kcal)).toBeLessThanOrEqual(5);
    expect(r.severity).toBe('low');
  });

  it('старшие дни (2..N) дают меньший вклад, чем вчерашний при том же недоборе', () => {
    writeDiaryV2({ '2026-11-28': day(2400, 160, 70, 300) } as any); // вчера −500
    const y = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    localStorage.clear();
    writeDiaryV2({ '2026-11-26': day(2400, 160, 70, 300) } as any); // −500 два дня назад
    const older = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    expect(y.delta.kcal).toBeGreaterThan(older.delta.kcal);
  });

  it('пустые записи дней не считаются за недобор', () => {
    writeDiaryV2({ '2026-11-28': { meals: {} } } as any);
    const r = computeRollingCompensation(TARGET as any, 7, '2026-11-29');
    expect(r.applied).toBe(false);
  });
});

describe('Брифинг дня: факт vs цель', () => {
  const briefing = (fact: { kcal: number; p: number } | null, totals: any = { kcal: 1600, p: 100 }) =>
    buildDayBriefing({
      totals: { ...totals, f: 50, c: 180 },
      goals: { kcal: 2000, p: 160, f: 70, c: 250 },
      meals: [{ label: 'Завтрак', time: '08:00', totals: { kcal: 700, p: 45 }, items: [], recipeApplied: 'Овсянка' }],
      isTrainingDay: true,
      trainTime: '18:00',
      nowTime: '09:00',
      waterL: 3,
      fact,
    } as any);

  it('пустой дневник → факт не выдумывается (null), но цель и «что готовить» есть', () => {
    const b: any = briefing(null);
    expect(b.factVsPlanPct).toBeNull();
    expect(b.remainingKcalToGoal).toBeNull();
    expect(b.cookToday).toContain('Овсянка');
    expect(typeof b.kcalDeltaPct).toBe('number');
  });

  it('факт дневника уменьшает остаток и даёт процент факт/план', () => {
    const b: any = briefing({ kcal: 800, p: 60 });
    expect(b.remainingKcalToGoal).toBeGreaterThanOrEqual(0);
    expect(b.remainingKcalToGoal).toBeLessThanOrEqual(1201);
    expect(b.factVsPlanPct).toBeGreaterThan(30);
    expect(b.factVsPlanPct).toBeLessThan(70);
  });

  it('недобор белка в плане показывает «добери N г», перебор — ноль', () => {
    const low: any = briefing(null, { kcal: 1600, p: 100 });
    const high: any = briefing(null, { kcal: 2100, p: 200 });
    expect(low.proteinLeftG).toBeGreaterThan(0);
    expect(high.proteinLeftG).toBe(0);
  });
});
