/**
 * combat-p1-2026-12-26.test.tsx — P1-улучшения 26.12.2026:
 * EN-слой/переключатель, библиотека ↔ план (usage/фильтр/фокус/видео),
 * drag&drop-перестановка (onReorderEx) и меню продуктами из КБЖУ весогонки.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import { CombatPlanView } from '../CombatPlanView';
import { CbExerciseLibrary } from '../cb-exercise-library';
import { CbWeightCutMenu } from '../cb-weight-cut-menu';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { combatExerciseUsage } from '../../../../engines/combat/combat-exercise-links';
import type { CombatInput, CombatPlan } from '../../../../engines/combat/combat.types';

vi.mock('../../NutritionScreen_parts/IndividualPlan/meal-plan-engine', () => ({
  buildDayPlan: vi.fn(() => ({
    meals: [
      { title: 'Завтрак', kcal: 400, items: [{ name: 'Овсянка', grams: 80 }] },
      { title: 'Обед', kcal: 600, items: [{ foodName: 'Курица', grams: 180 }] },
    ],
  })),
}));

const noop = () => undefined;

function mkPlan(extra: Partial<CombatInput> = {}): CombatPlan {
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

const PLAN = mkPlan();

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('P1-1: RU/EN переключатель', () => {
  it('переключает ключевые поверхности и сохраняет he_locale_v1', async () => {
    const { container } = render(<CombatConstructor />);
    const toggle = container.querySelector('[data-cb="locale-toggle"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.style.minHeight).toBe('44px');
    expect(container.textContent).toContain('Быстрый старт и обзор');
    fireEvent.click(toggle);
    expect(localStorage.getItem('he_locale_v1')).toBe('en');
    await waitFor(() => expect(container.textContent).toContain('Quick start & overview'));
    expect(container.textContent).toContain('Combat sports planner');
    expect(container.textContent).toContain('Ready programs');
    expect(container.textContent).toContain('Today');
    fireEvent.click(container.querySelector('[data-cb="locale-toggle"]')!);
    await waitFor(() => expect(localStorage.getItem('he_locale_v1')).toBe('ru'));
    await waitFor(() => expect(container.textContent).toContain('Быстрый старт и обзор'));
  }, 30000);
});

describe('P1-4/P2-3: библиотека упражнений ↔ план и видео', () => {
  const planWithBench = mkPlan();
  const firstExId = planWithBench.weeksData[0]!.sessions[0]!.exercises[0]!.id;

  it('usage: находит упражнение плана и пуст для неизвестного', () => {
    const usage = combatExerciseUsage(planWithBench, firstExId);
    expect(usage.length).toBeGreaterThan(0);
    expect(usage[0]!.week).toBe(1);
    expect(usage[0]!.sets).toBeGreaterThan(0);
    expect(combatExerciseUsage(planWithBench, 'nope_unknown')).toEqual([]);
  });

  it('библиотека с планом: usage, фильтр доступности, фокус, видео-контекст', () => {
    const { container } = render(<CbExerciseLibrary onBack={noop} plan={planWithBench} focusId={firstExId} />);
    const lib = container.querySelector('[data-cb="exercise-library"]') as HTMLElement;
    expect(lib).toBeTruthy();
    expect(lib.querySelector('[data-cb="exercise-usage"]')?.textContent || '').toMatch(/В плане:|не используется/);
    expect(lib.querySelector(`#cb-ex-${firstExId}`)).toBeTruthy();
    expect(lib.querySelector(`#cb-ex-${firstExId}-detail`)).toBeTruthy();
    const admitted = lib.querySelector('[data-cb="exercise-admitted"]') as HTMLButtonElement;
    expect(admitted).toBeTruthy();
    const before = lib.querySelectorAll('[data-cb="exercise-card"]').length;
    fireEvent.click(admitted);
    const after = lib.querySelectorAll('[data-cb="exercise-card"]').length;
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThanOrEqual(before);
    const video = lib.querySelector('[data-cb="exercise-video"]') as HTMLButtonElement;
    expect(video).toBeTruthy();
    fireEvent.click(video);
    const ctx = JSON.parse(localStorage.getItem('he_video_hub_context_v1') || 'null');
    expect(ctx?.sport === 'pl' || ctx?.sport === 'bb').toBe(true);
    expect(typeof ctx?.exercise).toBe('string');
  }, 30000);

  it('PlanView: кнопка «В библиотеку» вызывает onOpenExerciseLibrary(id)', () => {
    const spy = vi.fn();
    const { container } = render(
      <CombatPlanView
        plan={planWithBench}
        historyLen={0}
        onUndo={noop}
        onUpdateEx={noop}
        onMoveEx={noop}
        onSwapEx={noop}
        onOpenExerciseLibrary={spy}
      />,
    );
    const btn = container.querySelector('[data-cb="cb-ex-library"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(typeof spy.mock.calls[0]![0]).toBe('string');
  }, 30000);
});

describe('P1-5: drag&drop-перестановка с кнопочной альтернативой', () => {
  it('dragStart → drop вызывает onReorderEx(from→to); кнопки ↑/↓ остаются', () => {
    const spy = vi.fn();
    const { container } = render(
      <CombatPlanView
        plan={PLAN}
        historyLen={0}
        onUndo={noop}
        onUpdateEx={noop}
        onMoveEx={noop}
        onReorderEx={spy}
        onSwapEx={noop}
      />,
    );
    const rows = Array.from(container.querySelectorAll('[data-cb="ex-drag"]')) as HTMLElement[];
    expect(rows.length).toBeGreaterThan(1);
    const firstId = PLAN.weeksData[0]!.sessions[0]!.exercises[0]!.id;
    const secondId = PLAN.weeksData[0]!.sessions[0]!.exercises[1]!.id;
    fireEvent.dragStart(rows[0]!, { dataTransfer: { setData: () => {}, effectAllowed: '' } });
    fireEvent.dragOver(rows[1]!, { dataTransfer: {} });
    fireEvent.drop(rows[1]!, { dataTransfer: {} });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]!.slice(1)).toEqual([PLAN.weeksData[0]!.sessions[0]!.day, firstId, secondId]);
    // кнопочная/клавиатурная альтернатива не удалена
    expect(container.querySelectorAll('.cb-plan-move').length).toBeGreaterThanOrEqual(2);
  }, 30000);

  it('Constructor: reorderEx реально меняет порядок и пишет историю/сохранение', async () => {
    localStorage.setItem('he_combat_plans_v1', JSON.stringify([PLAN]));
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="home-open-plan"]')!);
    await screen.findByText('Сводка плана', {}, { timeout: 25000 });
    const rows = Array.from(container.querySelectorAll('[data-cb="ex-drag"]')) as HTMLElement[];
    expect(rows.length).toBeGreaterThan(1);
    const firstId = PLAN.weeksData[0]!.sessions[0]!.exercises[0]!.id;
    const secondId = PLAN.weeksData[0]!.sessions[0]!.exercises[1]!.id;
    fireEvent.dragStart(rows[0]!, { dataTransfer: { setData: () => {}, effectAllowed: '' } });
    fireEvent.dragOver(rows[1]!, { dataTransfer: {} });
    fireEvent.drop(rows[1]!, { dataTransfer: {} });
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('he_combat_plan_v1') || 'null');
      const ids = (saved?.weeksData?.[0]?.sessions?.[0]?.exercises || []).map((e: any) => e.id);
      expect(ids.indexOf(secondId)).toBeLessThan(ids.indexOf(firstId));
    });
  }, 40000);
});

describe('P1-3: вход «Прогресс» с главной', () => {
  it('home-progress открывает lazy progress-hub и возвращает на главную', async () => {
    const { container } = render(<CombatConstructor />);
    const btn = container.querySelector('[data-cb="home-progress"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.style.minHeight).toBe('44px');
    fireEvent.click(btn);
    await waitFor(() => expect(container.querySelector('[data-cb="progress-hub"]')).toBeTruthy(), { timeout: 10000 });
    const back = container.querySelector('[data-cb="progress-back"]') as HTMLButtonElement;
    expect(back).toBeTruthy();
    expect(back.style.minHeight).toBe('44px');
    fireEvent.click(back);
    expect(container.querySelector('[data-cb="top-home"]')).toBeTruthy();
  }, 30000);
});

describe('P1-6: таймер раунда из плана', () => {
  it('кнопка «Таймер раунда» открывает/закрывает CbRoundTimer', async () => {
    const { container } = render(
      <CombatPlanView plan={PLAN} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />,
    );
    const btn = container.querySelector('[data-cb="plan-round-timer"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.style.minHeight).toBe('44px');
    expect(container.querySelector('[data-cb="round-timer"]')).toBeNull();
    fireEvent.click(btn);
    await waitFor(() => expect(container.querySelector('[data-cb="round-timer"]')).toBeTruthy(), { timeout: 15000 });
    fireEvent.click(btn);
    expect(container.querySelector('[data-cb="round-timer"]')).toBeNull();
  }, 30000);
});

describe('P1-8: меню продуктами из КБЖУ весогонки', () => {
  it('строит меню из существующего генератора и не выдумывает без протокола', async () => {
    const cut = mkPlan({ goal: 'weight_cut', weightCutKg: 2, bodyweight: 80 });
    const { container } = render(<CbWeightCutMenu plan={cut} />);
    const btn = container.querySelector('[data-cb="wc-menu-build"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.style.minHeight).toBe('44px');
    fireEvent.click(btn);
    await waitFor(() => expect(container.querySelector('[data-cb="wc-menu-result"]')).toBeTruthy(), { timeout: 5000 });
    expect(container.textContent).toContain('Овсянка 80 г');
    expect(container.textContent).toContain('Курица 180 г');
    const noCut = render(<CbWeightCutMenu plan={PLAN} />);
    expect(noCut.container.querySelector('[data-cb="wc-menu"]')).toBeNull();
  }, 30000);
});
