/**
 * combat-g13-first-build.test.ts — G13: факт применяется уже на ПЕРВОЙ сборке.
 *
 * Раньше `combatFactProgress` считался от плана в состоянии UI: после remount
 * состояния не было, и дневниковый факт терялся до второго клика. Теперь сборка
 * двухпроходная: пробный план текущей конфигурации → факт по нему → пересборка
 * с `diaryFactProgress`. Без факта возвращается ровно пробный план (id/байты).
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { combatFactProgress } from '../combat-diary.engine';
import type { CombatInput, CombatPlan } from '../combat.types';

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  age: 28,
  workMax: { chest: 100 } as any,
} as CombatInput;

const isoDaysAgo = (days: number): string => {
  const d = new Date(Date.now() - days * 24 * 3600 * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};
const recentDate = isoDaysAgo(2);

/** Та же двухпроходная логика, что в `build()` конструктора. */
const twoPass = (input: CombatInput, logs: unknown[] | null | undefined): CombatPlan => {
  const probe = buildCombatPlan(input);
  if (!Array.isArray(logs) || logs.length === 0) return probe;
  let fact: NonNullable<CombatInput['diaryFactProgress']> = {};
  try {
    fact = combatFactProgress(probe, logs);
  } catch {}
  return Object.keys(fact).length ? buildCombatPlan({ ...input, diaryFactProgress: fact } as CombatInput) : probe;
};

const benchOf = (plan: CombatPlan, week = 1) =>
  plan.weeksData
    .find((w) => w.week === week)
    ?.sessions.flatMap((s) => s.exercises)
    .find((e) => e.id === 'bench_bar');

describe('G13 · двухпроходная первая сборка', () => {
  it('факт верх диапазона при RIR<=2 применяется без заранее заданного diaryFactProgress', () => {
    const probe = buildCombatPlan(base);
    const logs = [{ date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 10, rir: 2 }] }];
    // Пробный план — честный диапазон текущей конфигурации, факт по нему виден.
    expect(combatFactProgress(probe, logs).bench_bar).toMatchObject({ topOfRange: true, lastWeight: 100 });
    const baseline = benchOf(probe)?.weight;
    expect(baseline).toBe(100);

    const plan = twoPass(base, logs);
    expect(benchOf(plan)?.weight).toBe(102.5);
    expect(plan.rationale.some((r) => r.startsWith('Факт: bench_bar'))).toBe(true);
    // факт — вход сборки, не часть плана/id
    expect('diaryFactProgress' in ((plan.inputSnapshot as any) || {})).toBe(false);
    expect(plan.id).toBe(probe.id);
  });

  it('без логов/без верхнего диапазона — ровно пробный план, id и байты прежние', () => {
    const probe = buildCombatPlan(base);
    for (const logs of [
      [],
      [{ date: recentDate, exerciseId: 'bench_bar', sets: [{ weight: 100, reps: 6, rir: 3 }] }],
    ]) {
      const plan = twoPass(base, logs as any);
      expect(plan.id).toBe(probe.id);
      expect(JSON.stringify(plan)).toBe(JSON.stringify(probe));
    }
  });

  it('id базовой конфигурации не изменился (старые планы байт-в-байт)', () => {
    // пин конфигурации: mma/power/intermediate/6×3/80кг/workMax chest 100
    expect(buildCombatPlan(base).id).toBe('cb_1d87lwp');
  });

  it('testWeekEvery входит в id: два плана, различающиеся только им, не делят id', () => {
    const plain = buildCombatPlan(base);
    const withTest = buildCombatPlan({ ...base, testWeekEvery: 4 } as CombatInput);
    expect(withTest.id).not.toBe(plain.id);
    expect((withTest.inputSnapshot as any)?.testWeekEvery).toBe(4);
    // 0/undefined — старый id (опция не включена)
    expect(buildCombatPlan({ ...base, testWeekEvery: 0 } as CombatInput).id).toBe(plain.id);
  });
});
