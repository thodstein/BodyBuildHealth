/**
 * ta-annual-history-ui-2026-12.test.tsx — undo/redo годового редактора в PlanView (волна 9):
 *  - кнопки annual-undo/annual-redo неактивны без истории, ≥44px, type=button;
 *  - правка недель/порядка/удаление блока → undo возвращает прежний год, redo повторяет; msg role=status;
 *  - отказ родителя (onAnnualChange === false): правка не применяется, история не пишется,
 *    success-тост не показывается; отказ при undo — история не двигается;
 *  - внешнее изменение с тем же id после отказа не создаёт stale-снимок;
 *  - смена annual.id (и annual → null) сбрасывает историю и сообщение.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import type { AnnualSS } from '../../../../engines/strength-sport/strength-sport-annual';
import type { StrengthSportInput, StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WORK_MAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function planFixture(id: string): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    daysPerWeek: 2,
    bodyweight: 80,
    sex: 'male',
    workMax: WORK_MAX,
    startDate: '2026-03-01',
    competitionDate: '2026-04-15',
  } as StrengthSportInput) as StrengthSportPlan;
  return { ...built, id };
}

function annualFixture(): AnnualSS {
  return {
    id: 'ann-ui-history',
    totalWeeks: 10,
    blocks: [
      { id: 'b1', startWeek: 1, weeks: 5, mode: 'weightlifting', status: 'planned' },
      { id: 'b2', startWeek: 6, weeks: 5, mode: 'strongman', status: 'planned' },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

function renderHarness(initialPlan: StrengthSportPlan, initialAnnual: AnnualSS | null) {
  const control = {
    currentAnnual: initialAnnual,
    annualCalls: [] as AnnualSS[],
    msgCalls: [] as string[],
    reject: false,
    setAnnualExternal: (_a: AnnualSS | null) => {},
  };

  function Harness() {
    const [annual, setAnnualState] = React.useState<AnnualSS | null>(initialAnnual);
    control.currentAnnual = annual;
    control.setAnnualExternal = (a: AnnualSS | null) => setAnnualState(a);
    const setMsg = (s: string) => {
      control.msgCalls.push(s);
    };
    const props: PlanViewProps = {
      plan: initialPlan,
      mode: initialPlan.mode,
      modeColor: '#00e68a',
      days: 2,
      bodyweight: 80,
      sex: 'male',
      outside: null,
      outsideMetrics: null,
      expandedWeek: 0,
      onToggleWeek: vi.fn(),
      onUpdateEx: vi.fn(),
      onUpdateSet: vi.fn(),
      onMoveEx: vi.fn(),
      onUpdatePlan: vi.fn(() => true),
      onMedleyChange: vi.fn(),
      annual,
      onAnnualChange: (ann: AnnualSS) => {
        control.annualCalls.push(ann);
        if (control.reject) return false;
        setAnnualState(ann);
        return true;
      },
      annualCycleSel: null,
      onAnnualCycleSel: vi.fn(),
      rankedCycles: [],
      msg: '',
      setMsg,
      seasonGppWeeks: 4,
      setSeasonGppWeeks: vi.fn(),
      seasonTransWeeks: 2,
      setSeasonTransWeeks: vi.fn(),
      onExportProgram: vi.fn(),
      onBuildSeason: vi.fn(),
      onBuildAnnualFromCycles: vi.fn(),
    };
    return <StrengthSportPlanView {...props} />;
  }

  return { view: render(<Harness />), control };
}

function btn(container: HTMLElement, sel: string): HTMLButtonElement {
  const el = container.querySelector(sel) as HTMLButtonElement | null;
  if (!el) throw new Error(`нет кнопки ${sel}`);
  return el;
}

function openAnnualSection(container: HTMLElement): HTMLElement {
  const undoBtn = container.querySelector('[data-ss="annual-undo"]') as HTMLElement | null;
  const section = undoBtn?.closest('section') as HTMLElement | null;
  if (!section) throw new Error('нет секции годового плана');
  const head = section.querySelector('.ss-sec-head') as HTMLElement | null;
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  return section;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('PlanView волна 9: undo/redo годового редактора', () => {
  it('без истории кнопки неактивны; ≥44px/type=button', () => {
    const { view } = renderHarness(planFixture('plan-annual-history-1'), annualFixture());
    const { container } = view;
    const undo = btn(container, '[data-ss="annual-undo"]');
    const redo = btn(container, '[data-ss="annual-redo"]');
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(true);
    expect(undo.getAttribute('type')).toBe('button');
    expect(redo.getAttribute('type')).toBe('button');
    expect(parseFloat(undo.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(redo.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(container.querySelector('[data-ss="annual-history-msg"]')).toBeNull();
  });

  it('правка недель блока → undo возвращает прежний год, redo повторяет; msg role=status', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-2'), annualFixture());
    const { container } = view;
    openAnnualSection(container);

    const dec = container.querySelector(
      '[data-annual-action="weeks-dec"][data-annual-id="b1"]',
    ) as HTMLButtonElement | null;
    expect(dec).toBeTruthy();
    fireEvent.click(dec!);
    await waitFor(() => expect(control.currentAnnual?.blocks[0].weeks).toBe(4));
    await waitFor(() => expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(false));
    expect(control.annualCalls.length).toBe(1);
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(true);

    fireEvent.click(btn(container, '[data-ss="annual-undo"]'));
    await waitFor(() => expect(control.currentAnnual?.blocks[0].weeks).toBe(5));
    const msg = container.querySelector('[data-ss="annual-history-msg"]');
    expect(msg).toBeTruthy();
    expect(msg!.getAttribute('role')).toBe('status');
    expect(msg!.textContent || '').toContain('↶ Годовая правка отменена');
    expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(true);
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(false);

    fireEvent.click(btn(container, '[data-ss="annual-redo"]'));
    await waitFor(() => expect(control.currentAnnual?.blocks[0].weeks).toBe(4));
    expect(container.querySelector('[data-ss="annual-history-msg"]')?.textContent || '').toContain(
      '↷ Годовая правка повторена',
    );
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(true);
  });

  it('перестановка блоков → undo восстанавливает порядок [b1, b2]', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-3'), annualFixture());
    const { container } = view;
    openAnnualSection(container);
    expect(control.currentAnnual?.blocks.map((b) => b.id)).toEqual(['b1', 'b2']);

    const moveLater = container.querySelector('[aria-label="Переместить блок 1 позже"]') as HTMLButtonElement | null;
    expect(moveLater).toBeTruthy();
    fireEvent.click(moveLater!);
    await waitFor(() => expect(control.currentAnnual?.blocks.map((b) => b.id)).toEqual(['b2', 'b1']));
    await waitFor(() => expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(false));

    fireEvent.click(btn(container, '[data-ss="annual-undo"]'));
    await waitFor(() => expect(control.currentAnnual?.blocks.map((b) => b.id)).toEqual(['b1', 'b2']));
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(false);
  });

  it('удаление блока → undo возвращает удалённый блок', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-3b'), annualFixture());
    const { container } = view;
    openAnnualSection(container);
    const remove = container.querySelector(
      '[data-annual-action="remove"][data-annual-id="b1"]',
    ) as HTMLButtonElement | null;
    expect(remove).toBeTruthy();
    fireEvent.click(remove!);
    await waitFor(() => expect(control.currentAnnual?.blocks.map((b) => b.id)).toEqual(['b2']));
    await waitFor(() => expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(false));

    fireEvent.click(btn(container, '[data-ss="annual-undo"]'));
    await waitFor(() => expect(control.currentAnnual?.blocks.map((b) => b.id)).toEqual(['b1', 'b2']));
    expect(control.currentAnnual?.totalWeeks).toBe(10);
  });

  it('отказ родителя (false): правка не применена, история не пишется, success-тоста нет', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-reject'), annualFixture());
    const { container } = view;
    openAnnualSection(container);
    control.reject = true;
    const dec = container.querySelector(
      '[data-annual-action="weeks-dec"][data-annual-id="b1"]',
    ) as HTMLButtonElement | null;
    fireEvent.click(dec!);
    await waitFor(() => expect(control.annualCalls.length).toBe(1));
    expect(control.currentAnnual?.blocks[0].weeks).toBe(5);
    expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(true);
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(true);
    const msg = container.querySelector('[data-ss="annual-history-msg"]');
    expect(msg?.textContent || '').toContain('⚠ Правка не сохранена');
    expect(control.msgCalls).not.toContain('Блок 1: 5 → 4 нед');
  });

  it('отказ при undo: история и год не двигаются; после снятия отказа undo срабатывает', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-undo-reject'), annualFixture());
    const { container } = view;
    openAnnualSection(container);
    const dec = container.querySelector(
      '[data-annual-action="weeks-dec"][data-annual-id="b1"]',
    ) as HTMLButtonElement | null;
    fireEvent.click(dec!);
    await waitFor(() => expect(control.currentAnnual?.blocks[0].weeks).toBe(4));
    await waitFor(() => expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(false));

    control.reject = true;
    fireEvent.click(btn(container, '[data-ss="annual-undo"]'));
    await waitFor(() =>
      expect(container.querySelector('[data-ss="annual-history-msg"]')?.textContent || '').toContain(
        '⚠ Правка не сохранена',
      ),
    );
    expect(control.currentAnnual?.blocks[0].weeks).toBe(4);
    expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(false);
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(true);
    expect(control.msgCalls).not.toContain('↶ Годовая правка отменена');

    control.reject = false;
    fireEvent.click(btn(container, '[data-ss="annual-undo"]'));
    await waitFor(() => expect(control.currentAnnual?.blocks[0].weeks).toBe(5));
    expect(container.querySelector('[data-ss="annual-history-msg"]')?.textContent || '').toContain(
      '↶ Годовая правка отменена',
    );
  });

  it('внешнее изменение с тем же id после отказа не создаёт stale-снимок в истории', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-stale'), annualFixture());
    const { container } = view;
    openAnnualSection(container);
    control.reject = true;
    const dec = container.querySelector(
      '[data-annual-action="weeks-dec"][data-annual-id="b1"]',
    ) as HTMLButtonElement | null;
    fireEvent.click(dec!);
    await waitFor(() => expect(control.annualCalls.length).toBe(1));
    expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(true);

    // Внешнее изменение (тот же id, другой год) — не должно записать отклонённый снимок «до».
    act(() => {
      control.setAnnualExternal({
        ...annualFixture(),
        blocks: [
          { id: 'b1', startWeek: 1, weeks: 3, mode: 'weightlifting', status: 'planned' },
          { id: 'b2', startWeek: 4, weeks: 5, mode: 'strongman', status: 'planned' },
        ],
        totalWeeks: 8,
      });
    });
    await waitFor(() => expect(control.currentAnnual?.blocks[0].weeks).toBe(3));
    expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(true);
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(true);
  });

  it('смена annual.id и annual → null сбрасывают историю и сообщение', async () => {
    const { view, control } = renderHarness(planFixture('plan-annual-history-4'), annualFixture());
    const { container } = view;
    openAnnualSection(container);
    const dec = container.querySelector(
      '[data-annual-action="weeks-dec"][data-annual-id="b1"]',
    ) as HTMLButtonElement | null;
    fireEvent.click(dec!);
    await waitFor(() => expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(false));
    fireEvent.click(btn(container, '[data-ss="annual-undo"]'));
    await waitFor(() => expect(container.querySelector('[data-ss="annual-history-msg"]')).toBeTruthy());

    act(() => {
      control.setAnnualExternal({ ...annualFixture(), id: 'ann-other' });
    });
    await waitFor(() => expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(true));
    expect(btn(container, '[data-ss="annual-redo"]').disabled).toBe(true);
    expect(container.querySelector('[data-ss="annual-history-msg"]')).toBeNull();

    // annual → null (сброс года) → возврат года с прежним id: история пуста.
    act(() => {
      control.setAnnualExternal(null);
    });
    await waitFor(() => expect(container.querySelector('[data-ss="annual-undo"]')).toBeNull());
    act(() => {
      control.setAnnualExternal({ ...annualFixture(), id: 'ann-other' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="annual-undo"]')).toBeTruthy());
    expect(btn(container, '[data-ss="annual-undo"]').disabled).toBe(true);
    expect(container.querySelector('[data-ss="annual-history-msg"]')).toBeNull();
  });
});
