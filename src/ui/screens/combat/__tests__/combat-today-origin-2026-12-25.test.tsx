/**
 * combat-today-origin-2026-12-25.test.tsx — P0-1 «Сегодня» на главной и
 * P0-2 чтение origin/возврат в план на нужной неделе.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import { CombatPlanView } from '../CombatPlanView';
import { CbTopHome } from '../cb-top-home';
import { readCombatSessionOrigin, publishCombatSession, clearCombatSessionOrigin } from '../combat-start-session';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const noop = () => undefined;
const PLAN: CombatPlan = finalizeCombatPlan(
  buildCombatPlan({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    periodizationModel: 'linear',
    startDate: '2026-01-05',
  } as any),
);

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

const homeProps = {
  plan: PLAN,
  todayIso: '2026-01-05',
  programCount: 40,
  exerciseCount: 86,
  principleCount: 19,
  glossaryCount: 50,
  onReady: noop,
  onFast: noop,
  onWizard: noop,
  onExercises: noop,
  onKnowledge: noop,
  onOpenPlan: noop,
  onApplyPreset: noop,
};

describe('P0-1: блок «Сегодня» на главной', () => {
  it('показывает следующую сессию на сегодня и вызывает onStartSession', () => {
    const onStart = vi.fn();
    const { container } = render(<CbTopHome {...homeProps} onStartSession={onStart} />);
    const today = container.querySelector('[data-cb="home-today"]') as HTMLElement;
    expect(today).toBeTruthy();
    expect(today.textContent).toContain('Сегодня');
    expect(today.textContent).toContain('Сегодня: неделя 1');
    const start = today.querySelector('[data-cb="home-start-session"]') as HTMLButtonElement;
    expect(start).toBeTruthy();
    expect(start.style.minHeight).toBe('44px');
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart.mock.calls[0]![0]).toBe(1);
    expect(onStart.mock.calls[0]![1]).toBeGreaterThanOrEqual(1);
  });

  it('закрытая тренировка сегодня → показывает следующую; finished → «План завершён»', () => {
    const first = render(<CbTopHome {...homeProps} loggedDates={['2026-01-05']} onStartSession={noop} />);
    const today = first.container.querySelector('[data-cb="home-today"]') as HTMLElement;
    expect(today.textContent).toContain('Следующая: неделя 1');
    expect(today.textContent).not.toContain('Сегодня: неделя 1');
    first.unmount();

    const donePlan: CombatPlan = { ...PLAN, inputSnapshot: { ...PLAN.inputSnapshot!, startDate: '2020-01-06' } };
    const second = render(<CbTopHome {...homeProps} plan={donePlan} todayIso="2026-01-05" />);
    expect(second.container.querySelector('[data-cb="home-today"]')!.textContent).toContain('План завершён');
  });

  it('origin-сессия и чек-ин: кнопки «Вернуться в план» и «Чек-ин» работают', () => {
    const onOpenWeek = vi.fn();
    const onCheckin = vi.fn();
    const { container } = render(
      <CbTopHome
        {...homeProps}
        originWeek={3}
        originLabel="Верх · тяж"
        onOpenWeek={onOpenWeek}
        onCheckin={onCheckin}
        readinessSummary="сон 8ч · энергия 7/10"
      />,
    );
    const resume = container.querySelector('[data-cb="home-resume"]') as HTMLButtonElement;
    expect(resume.textContent).toContain('Вернуться в план');
    fireEvent.click(resume);
    expect(onOpenWeek).toHaveBeenCalledWith(3);
    const checkin = container.querySelector('[data-cb="home-checkin"]') as HTMLButtonElement;
    expect(checkin.textContent).toContain('сон 8ч');
    fireEvent.click(checkin);
    expect(onCheckin).toHaveBeenCalled();
  });
});

describe('P0-2: origin-сессия читается и возвращает в план', () => {
  it('publishCombatSession → readCombatSessionOrigin → clearCombatSessionOrigin', () => {
    const res = publishCombatSession(PLAN, 2, 3, { programId: PLAN.id });
    expect(res.ok).toBe(true);
    const origin = readCombatSessionOrigin();
    expect(origin).toBeTruthy();
    expect(origin!.planId).toBe(PLAN.id);
    expect(origin!.week).toBe(2);
    expect(origin!.dayIndex).toBeGreaterThanOrEqual(0);
    clearCombatSessionOrigin();
    expect(readCombatSessionOrigin()).toBeNull();
  });

  it('битый/пустой origin → null (без падения)', () => {
    localStorage.setItem('he_combat_session_origin_v1', '{"planId":"","week":0}');
    expect(readCombatSessionOrigin()).toBeNull();
    localStorage.setItem('he_combat_session_origin_v1', 'not-json');
    expect(readCombatSessionOrigin()).toBeNull();
  });

  it('Constructor: сохранённый план + origin недели 3 → «Открыть план» раскрывает неделю 3', () => {
    localStorage.setItem('he_combat_plans_v1', JSON.stringify([PLAN]));
    localStorage.setItem(
      'he_combat_session_origin_v1',
      JSON.stringify({ planId: PLAN.id, week: 3, dayIndex: 0, dayLabel: 'Верх · тяж', savedAt: Date.now() }),
    );
    const { container } = render(<CombatConstructor />);
    const today = container.querySelector('[data-cb="home-today"]') as HTMLElement;
    expect(today).toBeTruthy();
    expect(today.querySelector('[data-cb="home-resume"]')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-cb="home-open-plan"]')!);
    expect(container.querySelector('.cb-plan-actions')).toBeTruthy();
    const week3 = container.querySelector('#cb-wk-3') as HTMLElement;
    expect(week3).toBeTruthy();
    const head3 = container.querySelector('.cb-plan-weekhead[aria-controls="cb-wk-3"]') as HTMLElement;
    expect(head3.getAttribute('aria-expanded')).toBe('true');
  }, 30000);

  it('CombatPlanView принимает initialWeek и раскрывает нужную неделю', () => {
    const { container } = render(
      <CombatPlanView
        plan={PLAN}
        initialWeek={2}
        historyLen={0}
        onUndo={noop}
        onUpdateEx={noop}
        onMoveEx={noop}
        onSwapEx={noop}
      />,
    );
    const head2 = container.querySelector('.cb-plan-weekhead[aria-controls="cb-wk-2"]') as HTMLElement;
    expect(head2.getAttribute('aria-expanded')).toBe('true');
    const head1 = container.querySelector('.cb-plan-weekhead[aria-controls="cb-wk-1"]') as HTMLElement;
    expect(head1.getAttribute('aria-expanded')).toBe('false');
  }, 30000);
});
