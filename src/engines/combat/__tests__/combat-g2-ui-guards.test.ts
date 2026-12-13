/**
 * combat-g2-ui-guards.test.ts — G2: UI не имеет права молча показывать 0 кг
 * у тестового упражнения и обязан предлагать подтверждение workMax.
 *
 * Source-guard: поведение движка покрыто combat-test-week.test.ts, а здесь
 * фиксируем точки UI, без которых «предложение» остаётся данными в никуда.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { combatTestWeekSuggestion } from '../combat-test-week';
import { SESSION_TAG_RU } from '../../../ui/screens/combat/CombatUI';

const ROOT = resolve(__dirname, '../../../..');
const PLAN_VIEW = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatPlanView.tsx'), 'utf8');
const CONSTRUCTOR = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');

describe('G2 UI: тестовая неделя и %1RM', () => {
  it('тестовое упражнение печатается как «вписать вес», а не 0 кг', () => {
    const p = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 3,
        bodyweight: 80,
        testWeekEvery: 4,
      } as any),
    );
    const testEx = p.weeksData
      .flatMap((w) => w.sessions.flatMap((s) => s.exercises))
      .filter((e) => e.provenanceSource === 'combat-test-week');
    expect(testEx.length).toBeGreaterThan(0);
    expect(testEx.every((e) => e.weight === 0)).toBe(true);
    expect(PLAN_VIEW).toContain('вписать вес');
    expect(CONSTRUCTOR).toContain('Впишите фактический вес');
  });

  it('подтверждение предложения и ручное включение тест-недели есть в конструкторе', () => {
    expect(CONSTRUCTOR).toContain('combatTestWeekSuggestion');
    expect(CONSTRUCTOR).toContain('applyTestSuggestion');
    expect(CONSTRUCTOR).toContain('Взять из теста');
    expect(CONSTRUCTOR).toContain('setTestWeekEvery');
    expect(PLAN_VIEW).toContain('% 1ПМ');
  });

  it('сессия test имеет русское имя, а не сырой тег', () => {
    expect(SESSION_TAG_RU.test).toBe('Тест');
  });

  it('suggestion после вписанного веса даёт e1RM, pending пуст', () => {
    const p = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 3,
        bodyweight: 80,
        testWeekEvery: 4,
      } as any),
    );
    const testEx = p.weeksData
      .flatMap((w) => w.sessions.flatMap((s) => s.exercises))
      .find((e) => e.provenanceSource === 'combat-test-week')!;
    testEx.weight = 100;
    testEx.workSets = testEx.workSets.map((s) => ({ ...s, weight: 100 }));
    const sug = combatTestWeekSuggestion(p);
    expect(sug.patch[testEx.id]).toBeGreaterThanOrEqual(100);
    expect(sug.pending).not.toContain(testEx.id);
  });
});
