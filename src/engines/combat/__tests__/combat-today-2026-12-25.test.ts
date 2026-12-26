/**
 * combat-today-2026-12-25.test.ts — P0-1: ближайшая незакрытая плановая сессия
 * для блока «Сегодня» (та же календарная арифметика, что в plan-fact).
 */
import { describe, it, expect } from 'vitest';
import { nextCombatSession } from '../combat-plan-progress';
import { COMBAT_CONTENT_COUNTS } from '../combat-content-counts';
import { COMBAT_READY_PROGRAMS } from '../combat-ready-programs';
import { listCombatExerciseLibraryIds } from '../combat-exercise-library';
import { COMBAT_GLOSSARY, COMBAT_PRINCIPLES } from '../combat-knowledge';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import type { CombatInput } from '../combat.types';

function makePlan(extra: Partial<CombatInput> = {}) {
  const input: CombatInput = {
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    periodizationModel: 'linear',
    startDate: '2026-01-05',
    ...extra,
  };
  return finalizeCombatPlan(buildCombatPlan(input));
}

describe('COMBAT_CONTENT_COUNTS · синхронность со словарями', () => {
  it('счётчики главной совпадают с реальными массивами (без расхождения после расширения контента)', () => {
    expect(COMBAT_CONTENT_COUNTS.programs).toBe(COMBAT_READY_PROGRAMS.length);
    expect(COMBAT_CONTENT_COUNTS.exercises).toBe(listCombatExerciseLibraryIds().length);
    expect(COMBAT_CONTENT_COUNTS.principles).toBe(COMBAT_PRINCIPLES.length);
    expect(COMBAT_CONTENT_COUNTS.glossary).toBe(COMBAT_GLOSSARY.length);
  });
});

describe('nextCombatSession · Сегодня', () => {
  it('сессия в день старта: isToday, неделя/день/дата/подпись', () => {
    const plan = makePlan();
    const next = nextCombatSession(plan, '2026-01-05');
    expect(next).toBeTruthy();
    expect(next!.week).toBe(1);
    expect(next!.day).toBe(1);
    expect(next!.date).toBe('2026-01-05');
    expect(next!.isToday).toBe(true);
    expect(next!.label.length).toBeGreaterThan(0);
  });

  it('закрытая дата в журнале пропускается — следующая сессия позже', () => {
    const plan = makePlan();
    const first = nextCombatSession(plan, '2026-01-05')!;
    const after = nextCombatSession(plan, '2026-01-05', [first.date]);
    expect(after).toBeTruthy();
    expect(after!.date > first.date).toBe(true);
    expect(after!.isToday).toBe(false);
  });

  it('середина недели/несколько недель: находит ближайшую по дате', () => {
    const plan = makePlan();
    const next = nextCombatSession(plan, '2026-01-12');
    expect(next).toBeTruthy();
    expect(next!.date >= '2026-01-12').toBe(true);
    expect(next!.week).toBeGreaterThanOrEqual(1);
  });

  it('до старта не выдумывает сегодняшнюю сессию; после конца — null', () => {
    const plan = makePlan();
    const early = nextCombatSession(plan, '2025-12-30');
    expect(early).toBeTruthy();
    expect(early!.date).toBe('2026-01-05');
    expect(early!.isToday).toBe(false);
    expect(nextCombatSession(plan, '2026-03-01')).toBeNull();
  });

  it('без даты старта/валидного today — null (без фиктивных дат)', () => {
    const plan = makePlan();
    const noStart = { ...plan, inputSnapshot: { ...plan.inputSnapshot!, startDate: null } };
    expect(nextCombatSession(noStart, '2026-01-05')).toBeNull();
    expect(nextCombatSession(plan, null)).toBeNull();
    expect(nextCombatSession(null, '2026-01-05')).toBeNull();
  });
});
