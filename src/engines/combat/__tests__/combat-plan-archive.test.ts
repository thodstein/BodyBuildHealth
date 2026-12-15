/**
 * combat-plan-archive.test.ts — коллизия id не теряет предыдущую версию.
 * readiness/дневниковый факт/testWeekEvery не входят в combatPlanId, поэтому
 * saveCombatPlan обязан сохранить старую версию в bounded-архив.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { loadCombatPlans, saveCombatPlan } from '../combat-storage';
import type { CombatPlan } from '../combat.types';

const mk = (sets: number, extra: any = {}): CombatPlan =>
  ({
    id: 'cb_same',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 1,
    patternId: 'combat_2a',
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [{ day: 1, week: 1, sessionTag: 'full_power', character: 'тяж', exercises: [] }],
        totalSets: sets,
      },
    ],
    ...extra,
  }) as any;

describe('combat-storage: архив коллизии id', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('другое содержимое под тем же id → старая версия в архиве', () => {
    saveCombatPlan(mk(10));
    saveCombatPlan(mk(20, { inputSnapshot: { readiness: { date: '2026-12-14' } } }));
    const list = loadCombatPlans();
    expect(list).toHaveLength(1);
    expect(list[0].weeksData[0].totalSets).toBe(20);
    const archive = JSON.parse(localStorage.getItem('he_combat_plan_archive_v1') || '[]');
    expect(archive).toHaveLength(1);
    expect(archive[0].reason).toBe('id-collision');
    expect(archive[0].plan.weeksData[0].totalSets).toBe(10);
  });

  it('то же содержимое (идемпотентная пересборка) архив не засоряет', () => {
    saveCombatPlan(mk(10));
    saveCombatPlan(mk(10));
    expect(JSON.parse(localStorage.getItem('he_combat_plan_archive_v1') || '[]')).toEqual([]);
  });

  it('ручная правка (archive:false) архив не засоряет', () => {
    saveCombatPlan(mk(10));
    saveCombatPlan(mk(20), { archive: false });
    expect(JSON.parse(localStorage.getItem('he_combat_plan_archive_v1') || '[]')).toEqual([]);
    expect(loadCombatPlans()[0].weeksData[0].totalSets).toBe(20);
  });

  it('архив ограничен 10 записями', () => {
    for (let i = 0; i < 15; i++) saveCombatPlan(mk(i + 1));
    const archive = JSON.parse(localStorage.getItem('he_combat_plan_archive_v1') || '[]');
    expect(archive.length).toBeLessThanOrEqual(10);
  });
});
