/**
 * combat-plan-fact-card.test.tsx — G4: карточка «План vs факт» в CombatPlanView.
 *
 * Проверяем: карточка читает журнал `he_workout_log_v2`, показывает «N из M · X%»
 * только при реальных тренировках, молчит без якоря плана, обновляется по
 * `he-workout-finished` и не ломает существующие cb-plan-* маркеры.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, cleanup, act } from '@testing-library/react';
import { CombatPlanView } from '../CombatPlanView';
import { CbPlanFactCard } from '../cb-plan-fact';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const noop = () => undefined;
const LOG_KEY = 'he_workout_log_v2';

/** Якорь 2020-01-06 (Пн) — все недели давно завершены при любой реальной «сегодня». */
const PLAN: CombatPlan = buildCombatPlan({
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  startDate: '2020-01-06',
} as any);

const PLANNED_TOTAL = PLAN.weeksData.reduce((n, wk) => n + wk.sessions.length, 0);

function loggedSession(date: string, weekNumber: number) {
  return {
    sessionId: `plan-fact-${date}`,
    date,
    startTime: '18:00',
    endTime: '19:00',
    durationMin: 60,
    focus: 'Зал',
    exercises: [
      {
        exerciseId: 'bench_press',
        exerciseName: 'Жим штанги лёжа',
        pattern: 'horizontal_push',
        muscleGroup: 'chest',
        order: 1,
        totalVolume: 500,
        best1RM: 0,
        avgRPE: 8,
        sets: [{ setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, isPR: false, notes: '' }],
      },
    ],
    totalVolume: 500,
    totalSets: 1,
    totalReps: 5,
    avgIntensity: 8,
    prCount: 0,
    notes: '',
    weekNumber,
    mesocycleWeek: 1,
  };
}

const renderPlanView = (plan: CombatPlan = PLAN) =>
  render(<CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />);

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

afterEach(() => cleanup());

describe('G4 карточка «План vs факт»', () => {
  it('с журналом показывает «1 из M · X%» и недельные чипы', () => {
    localStorage.setItem(LOG_KEY, JSON.stringify([loggedSession('2020-01-06', 1)]));
    const { container } = renderPlanView();
    const card = container.querySelector('[data-cb="plan-fact"]');
    expect(card, 'карточка смонтирована').not.toBeNull();
    expect(screen.getByText('План vs факт')).toBeInTheDocument();
    const expectedPct = Math.round((1 / PLANNED_TOTAL) * 100);
    expect(card!.textContent).toContain(`1 из ${PLANNED_TOTAL}`);
    expect(card!.textContent).toContain(`${expectedPct}%`);
    expect(card!.querySelectorAll('[data-cb-week]')).toHaveLength(PLAN.weeksData.length);
    // неделя 1 закрыта одной тренировкой из трёх плановых дней — отставание, не «done»
    expect(card!.querySelector('[data-cb-week="1"]')!.getAttribute('data-status')).toBe('behind');
    // пропуски названы, а не спрятаны
    expect(card!.querySelector('[data-cb="plan-fact-missed"]')!.textContent).toContain('пропущено');
  });

  it('пустой журнал — «пока нет тренировок» и никаких «0%»', () => {
    const { container } = renderPlanView();
    const card = container.querySelector('[data-cb="plan-fact"]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('пока нет тренировок');
    expect(card!.textContent).not.toContain('0%');
    expect(card!.querySelectorAll('[data-cb-week]')).toHaveLength(PLAN.weeksData.length);
  });

  it('без startDate карточка не рисуется (нет дат — нет процентов)', () => {
    const noAnchor: CombatPlan = { ...PLAN, inputSnapshot: { ...PLAN.inputSnapshot!, startDate: null } };
    const { container } = render(<CbPlanFactCard plan={noAnchor} />);
    expect(container.querySelector('[data-cb="plan-fact"]')).toBeNull();
  });

  it('подхватывает завершённую тренировку по he-workout-finished', () => {
    const { container } = render(<CbPlanFactCard plan={PLAN} />);
    expect(container.textContent).toContain('пока нет тренировок');
    localStorage.setItem(LOG_KEY, JSON.stringify([loggedSession('2020-01-06', 1)]));
    act(() => {
      window.dispatchEvent(new Event('he-workout-finished'));
    });
    expect(container.textContent).toContain(`1 из ${PLANNED_TOTAL}`);
  });

  it('существующие cb-plan-* маркеры не тронуты, карточка смонтирована в PlanView', () => {
    const { container } = renderPlanView();
    for (const cls of [
      'cb-plan-actions',
      'cb-plan-summary',
      'cb-plan-stats',
      'cb-plan-week',
      'cb-plan-weekhead',
      'cb-plan-weeknum',
      'cb-plan-weekchips',
      'cb-plan-weekbody',
      'cb-plan-sess',
      'cb-plan-ex',
      'cb-plan-export',
    ]) {
      expect(container.querySelector(`.${cls}`), cls).not.toBeNull();
    }
    expect(container.querySelectorAll('.cb-plan-week')).toHaveLength(PLAN.weeksData.length);
  });
});

describe('G4 source-guard CombatPlanView', () => {
  const ROOT = resolve(__dirname, '../../../../..');
  const source = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatPlanView.tsx'), 'utf8');

  it('карточка импортирована и стоит сразу после CbQualityMap, получает показанный вариант', () => {
    expect(source).toContain("import { CbPlanFactCard } from './cb-plan-fact'");
    const qualityAt = source.indexOf('<CbQualityMap plan={shown} />');
    const factAt = source.indexOf('<CbPlanFactCard plan={shown} />');
    expect(qualityAt).toBeGreaterThanOrEqual(0);
    expect(factAt).toBeGreaterThan(qualityAt);
  });

  it('старые маркеры карточки плана остались в исходнике', () => {
    for (const marker of [
      'cb-plan-actions',
      'cb-plan-summary',
      'cb-plan-week',
      'cb-plan-weekhead',
      'cb-plan-weekchips',
      'cb-plan-sess',
      'cb-plan-ex',
      'cb-plan-export',
    ]) {
      expect(source, marker).toContain(marker);
    }
  });
});
