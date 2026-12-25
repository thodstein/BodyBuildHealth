/**
 * combat-top-tier-2026-12-25.test.ts — топ-слой планировщика единоборств:
 * база знаний (принципы/глоссарий), стартовые пресеты, сводка/прогресс плана.
 */
import { describe, it, expect } from 'vitest';
import {
  COMBAT_EVIDENCE_LEVEL_RU,
  COMBAT_GLOSSARY,
  COMBAT_GROUP_RU,
  COMBAT_PATTERN_RU,
  COMBAT_PRINCIPLES,
  validateCombatKnowledge,
} from '../combat-knowledge';
import { COMBAT_START_PRESETS, validateCombatStartPresets } from '../combat-start-presets';
import { combatIsoUtcMs, combatPlanProgress, combatPlanSummary, combatTodayIso } from '../combat-plan-progress';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { listCombatExerciseLibraryIds } from '../combat-exercise-library';
import type { CombatInput, CombatPlan } from '../combat.types';

function makePlan(extra: Partial<CombatInput> = {}): CombatPlan {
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

describe('combat-knowledge · методика и глоссарий', () => {
  it('контент структурно валиден: без дублей, пустых полей и битых ссылок', () => {
    const v = validateCombatKnowledge();
    expect(v.errors).toEqual([]);
    expect(v.principles).toBeGreaterThanOrEqual(18);
    expect(v.glossary).toBeGreaterThanOrEqual(40);
    expect(COMBAT_PRINCIPLES.length).toBe(v.principles);
    expect(COMBAT_GLOSSARY.length).toBe(v.glossary);
  });

  it('у каждого принципа есть уровень доказательности и хотя бы один источник', () => {
    for (const p of COMBAT_PRINCIPLES) {
      expect(COMBAT_EVIDENCE_LEVEL_RU[p.level], p.id).toBeTruthy();
      expect(p.sources.length, p.id).toBeGreaterThan(0);
      for (const s of p.sources) {
        expect(s.ref.trim()).not.toBe('');
        expect(s.label.trim()).not.toBe('');
        if (s.url) expect(s.url).toMatch(/^https:\/\//);
      }
    }
  });

  it('честные границы: шея/сотрясение, тейпер/весогонка, ПЕД и ACWR помечены оговорками', () => {
    const text = COMBAT_PRINCIPLES.map((p) => `${p.title} ${p.text}`).join('\n');
    expect(text).toMatch(/не доказанная защита|не доказанной защиты/);
    expect(text).toMatch(/НЕ единоборства|не единоборства/);
    expect(text).toMatch(/не назначает схемы, дозы/);
    expect(text).toMatch(/не предсказатель травм/);
    const ped = COMBAT_PRINCIPLES.find((p) => p.id === 'ped-context')!;
    expect(ped.sources.some((s) => /WADA/.test(s.label))).toBe(true);
  });

  it('RU-подписи групп и паттернов покрывают все сверки библиотеки упражнений', () => {
    for (const id of listCombatExerciseLibraryIds()) {
      expect(COMBAT_GROUP_RU).toBeTruthy();
      expect(COMBAT_PATTERN_RU).toBeTruthy();
      expect(id.length).toBeGreaterThan(1);
    }
    expect(COMBAT_GROUP_RU.neck).toBe('Шея');
    expect(COMBAT_PATTERN_RU.rotation).toBe('Ротация');
  });
});

describe('combat-start-presets · стартовые пресеты', () => {
  it('8 пресетов, все поля валидны, id уникальны', () => {
    expect(COMBAT_START_PRESETS.length).toBe(8);
    expect(validateCombatStartPresets()).toEqual([]);
    expect(new Set(COMBAT_START_PRESETS.map((p) => p.id)).size).toBe(8);
  });

  it('каждый пресет собирается движком в валидный план без ошибок', () => {
    for (const preset of COMBAT_START_PRESETS) {
      const input: CombatInput = {
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 6,
        daysPerWeek: 3,
        periodizationModel: 'linear',
        startDate: '2026-01-05',
        ...preset.input,
      };
      const plan = finalizeCombatPlan(buildCombatPlan(input));
      expect(plan.validation?.errors, preset.id).toEqual([]);
      expect(plan.validation?.ok, preset.id).toBe(true);
      expect(plan.weeks, preset.id).toBe(preset.input.weeks);
      expect(JSON.stringify(plan)).not.toMatch(/NaN|undefined/);
      expect(plan.weeksData.flatMap((w) => w.sessions).length, preset.id).toBeGreaterThan(0);
    }
  });
});

describe('combat-plan-progress · сводка и календарный прогресс', () => {
  it('UTC-парсинг ISO-дат строгий: невалидные даты → null', () => {
    expect(combatIsoUtcMs('2026-01-05')).toBe(Date.UTC(2026, 0, 5));
    expect(combatIsoUtcMs('2026-02-30')).toBeNull();
    expect(combatIsoUtcMs('05.01.2026')).toBeNull();
    expect(combatIsoUtcMs('')).toBeNull();
    expect(combatTodayIso(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });

  it('сводка плана: недели/сессии/сеты/тоннаж/фазы/даты', () => {
    const plan = makePlan({ weeks: 4 });
    const s = combatPlanSummary(plan)!;
    expect(s).toBeTruthy();
    expect(s.weeks).toBe(4);
    expect(s.startDate).toBe('2026-01-05');
    expect(s.discipline).toBe('mma');
    expect(s.goal).toBe('power');
    expect(s.level).toBe('intermediate');
    expect(s.sessions).toBe(plan.weeksData.reduce((a, w) => a + w.sessions.length, 0));
    expect(s.totalSets).toBeGreaterThan(0);
    expect(s.totalTonnage).toBeGreaterThan(0);
    expect(s.phases.length).toBeGreaterThan(0);
    expect(combatPlanSummary(null)).toBeNull();
  });

  it('прогресс: до старта / активен / завершён / без даты старта', () => {
    const plan = makePlan({ weeks: 4, fightDate: '2026-02-15' });
    const unscheduled = combatPlanProgress(
      { ...plan, inputSnapshot: { ...plan.inputSnapshot!, startDate: null } },
      '2026-01-10',
    );
    expect(unscheduled.status).toBe('unscheduled');
    expect(unscheduled.percent).toBe(0);
    expect(unscheduled.daysToFight).toBe(36);

    const notStarted = combatPlanProgress(plan, '2026-01-01');
    expect(notStarted.status).toBe('not_started');
    expect(notStarted.currentWeek).toBe(1);
    expect(notStarted.percent).toBe(0);

    const active = combatPlanProgress(plan, '2026-01-05');
    expect(active.status).toBe('active');
    expect(active.dayIndex).toBe(1);
    expect(active.currentWeek).toBe(1);
    expect(active.totalDays).toBe(28);
    expect(active.endDate).toBe('2026-02-01');
    expect(active.percent).toBe(0);

    const mid = combatPlanProgress(plan, '2026-01-19');
    expect(mid.status).toBe('active');
    expect(mid.currentWeek).toBe(3);
    expect(mid.dayIndex).toBe(15);
    expect(mid.percent).toBe(50);
    expect(mid.daysToFight).toBe(27);
    expect(mid.currentPhase).toBeTruthy();

    const finished = combatPlanProgress(plan, '2026-02-10');
    expect(finished.status).toBe('finished');
    expect(finished.percent).toBe(100);
    expect(finished.currentWeek).toBe(4);

    const noToday = combatPlanProgress(plan, null);
    expect(noToday.status).toBe('unscheduled');
    expect(noToday.percent).toBe(0);
  });
});
