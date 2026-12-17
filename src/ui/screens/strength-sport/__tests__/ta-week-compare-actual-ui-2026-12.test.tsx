/**
 * ta-week-compare-actual-ui-2026-12.test.tsx — UI сравнения недель по факту журнала (волна 9):
 *  - пустой журнал → честная заметка «нет записей», строк факта нет;
 *  - логи из localStorage → строки actualSets/actualMade/actualTonnage совпадают с
 *    comparePlanWeeksActual; смена недели A через kit-селект пересчитывает факт.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { comparePlanWeeksActual } from '../../../../engines/strength-sport/strength-sport-plan-history.engine';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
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

function renderView(plan: StrengthSportPlan) {
  const props: PlanViewProps = {
    plan,
    mode: plan.mode,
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
    annual: null,
    onAnnualChange: vi.fn(),
    annualCycleSel: null,
    onAnnualCycleSel: vi.fn(),
    rankedCycles: [],
    msg: '',
    setMsg: vi.fn(),
    seasonGppWeeks: 4,
    setSeasonGppWeeks: vi.fn(),
    seasonTransWeeks: 2,
    setSeasonTransWeeks: vi.fn(),
    onExportProgram: vi.fn(),
    onBuildSeason: vi.fn(),
    onBuildAnnualFromCycles: vi.fn(),
  };
  return render(<StrengthSportPlanView {...props} />);
}

function logRow(planId: string, over: Partial<SSessionSetLog> = {}): SSessionSetLog {
  return {
    id: `log-${over.week ?? 1}-${over.setIndex ?? 0}-${over.planId ?? planId}`,
    planId,
    date: '2026-03-02',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1_800_000_000_000,
    ...over,
  };
}

function cells(root: HTMLElement, metric: string): string[] {
  const row = root.querySelector(`[data-ss="compare-row"][data-metric="${metric}"]`) as HTMLElement | null;
  expect(row).toBeTruthy();
  return Array.from(row!.querySelectorAll('span')).map((s) => (s.textContent || '').trim());
}

const signed = (n: number) => {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return `${v > 0 ? '+' : ''}${v}`;
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('PlanView волна 9: сравнение недель по факту журнала', () => {
  it('пустой журнал → заметка «нет записей», строк факта нет; работают plan-строки', () => {
    const plan = planFixture('plan-cmp-actual-empty');
    const { container } = renderView(plan);
    const result = container.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement | null;
    expect(result).toBeTruthy();
    const empty = result!.querySelector('[data-ss="compare-actual-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.textContent || '').toContain('За эти недели записей в журнале нет');
    expect(result!.querySelector('[data-ss="compare-row"][data-metric="actualSets"]')).toBeNull();
    // Плановые строки остались на месте.
    expect(result!.querySelector('[data-ss="compare-row"][data-metric="sets"]')).toBeTruthy();
    expect(result!.querySelector('[data-ss="compare-row"][data-metric="topWeight"]')).toBeTruthy();
  });

  it('логи в localStorage → факт-строки A/B/Δ совпадают с comparePlanWeeksActual', () => {
    const plan = planFixture('plan-cmp-actual-logs');
    const planId = plan.id;
    const logs: SSessionSetLog[] = [
      logRow(planId, { id: 'w1s0', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      logRow(planId, {
        id: 'w1s1',
        week: 1,
        setIndex: 1,
        actualWeightKg: 80,
        actualReps: 2,
        missedReps: 1,
        made: false,
      }),
      logRow(planId, { id: 'w3s0', week: 3, setIndex: 0, actualWeightKg: 85, actualReps: 1, made: true }),
      logRow(planId, { id: 'w3s1', week: 3, setIndex: 1, actualWeightKg: 85, actualReps: 1, made: true }),
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));

    const { container } = renderView(plan);
    const result = container.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement;
    const exp = comparePlanWeeksActual(plan, 1, 3, logs);
    expect(exp.a).not.toBeNull();
    expect(exp.b).not.toBeNull();
    expect(exp.deltas).not.toBeNull();
    expect(result.querySelector('[data-ss="compare-actual-empty"]')).toBeNull();
    expect(result.querySelector('[data-ss="compare-actual"]')).toBeTruthy();

    expect(cells(result, 'actualSets').slice(1)).toEqual([
      `${exp.a!.doneSets}/${exp.a!.plannedSets}`,
      `${exp.b!.doneSets}/${exp.b!.plannedSets}`,
      signed(exp.deltas!.doneSets),
    ]);
    expect(cells(result, 'actualMade').slice(1)).toEqual([
      `${exp.a!.madeSets} · ${exp.a!.madePct}%`,
      `${exp.b!.madeSets} · ${exp.b!.madePct}%`,
      signed(exp.deltas!.madeSets),
    ]);
    expect(cells(result, 'actualTonnage').slice(1)).toEqual([
      `${exp.a!.tonnageDoneKg} кг`,
      `${exp.b!.tonnageDoneKg} кг`,
      `${signed(exp.deltas!.tonnageDoneKg)} кг`,
    ]);
    expect(exp.a!.doneSets).toBe(2);
    expect(exp.b!.doneSets).toBe(2);
    expect(exp.b!.madeSets).toBe(2);
  });

  it('смена недели A на 2 через kit-селект пересчитывает факт (у недели 2 записей нет → 0)', async () => {
    const plan = planFixture('plan-cmp-actual-switch');
    const logs: SSessionSetLog[] = [
      logRow(plan.id, { id: 'w1', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      logRow(plan.id, { id: 'w3', week: 3, setIndex: 0, actualWeightKg: 85, actualReps: 1, made: true }),
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const { container } = renderView(plan);
    const compare = container.querySelector('[data-ss="weeks-compare"]') as HTMLElement;
    fireEvent.click(within(compare).getByRole('button', { name: 'Неделя A' }));
    const dialog = await screen.findByRole('dialog', { name: 'Неделя A' });
    fireEvent.click(within(dialog).getByText('Неделя 2'));

    await waitFor(() => {
      const result = container.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement | null;
      expect(result).toBeTruthy();
      expect(result!.textContent || '').toContain('Неделя A · 2');
    });
    const result = container.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement;
    const exp = comparePlanWeeksActual(plan, 2, 3, logs);
    expect(cells(result, 'actualSets').slice(1)).toEqual([
      `${exp.a!.doneSets}/${exp.a!.plannedSets}`,
      `${exp.b!.doneSets}/${exp.b!.plannedSets}`,
      signed(exp.deltas!.doneSets),
    ]);
    expect(exp.a!.doneSets).toBe(0);
    expect(exp.b!.doneSets).toBe(1);
  });
});
