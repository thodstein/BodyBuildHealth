/**
 * calc-quality-tab-mev.test.tsx — Quality Hub (CalcQualityTab): личная MEV-калибровка
 * в ББ-режиме меняет итог/V2; после сброса значения возвращаются; PL-раздел hybrid
 * остаётся строго популяционным.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { CalcQualityTab } from '../CalcQualityTab';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import {
  clearMEVCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

const MEV_KEY = 'he_bb_mev_calibration';
const PROGRAMS_KEY = 'he_user_programs';
const HISTORY_KEY = 'he_quality_history_v1';

const CAL: MEVCalibration = {
  id: 'mev-quality-tab',
  level: 'intermediate',
  startedAt: '2026-01-01T00:00:00.000Z',
  startSetsByMuscle: { chest: 6, back: 8 },
  weeks: [],
  resolvedAt: '2026-01-08T00:00:00.000Z',
  userMevByMuscle: { chest: 4 },
  userMrvByMuscle: { chest: 16 },
};

function bbWeeks(): UserWeek[] {
  return [1, 2].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [0, 3].map((dayOfWeek) => ({
      id: `s-${week}-${dayOfWeek}`,
      name: `День ${dayOfWeek === 0 ? 'A' : 'B'}`,
      focus: 'chest',
      dayOfWeek,
      blocks: [
        {
          id: `b-chest-${week}-${dayOfWeek}`,
          type: 'compound' as const,
          exerciseName: 'Жим штанги лёжа',
          muscle: 'chest',
          role: 'primary' as const,
          sets: Array.from({ length: 6 }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
        },
        {
          id: `b-back-${week}-${dayOfWeek}`,
          type: 'compound' as const,
          exerciseName: 'Тяга штанги в наклоне',
          muscle: 'back',
          role: 'accessory' as const,
          sets: Array.from({ length: 5 }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
        },
      ],
    })),
  }));
}

function makeBBProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'BB качество + MEV';
  p.meta.weeks = 2;
  p.meta.daysPerWeek = 2;
  p.meta.level = 'intermediate';
  p.meta.goal = 'hypertrophy';
  p.bb!.weeks = bbWeeks();
  return p;
}

function makeHybridProgram(id: string): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Hybrid качество + MEV';
  p.meta.weeks = 2;
  p.meta.daysPerWeek = 2;
  p.meta.level = 'intermediate';
  p.hybrid!.bbWeeks = bbWeeks();
  // BB-недели без PL-цикла: hybridWeeksForVolume берёт только bbWeeks.
  p.hybrid!.plRef = { sourceCycleId: '', sessionIndices: [] };
  p.hybrid!.weeksOverride = 2;
  (p as any).pl = {
    direction: 'pl',
    sourceCycleId: null,
    schedule: [],
    weakPoints: [],
    notes: '',
    workMax: {},
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Жим',
            exercises: [
              { name: 'Жим лёжа', lift: 'bench', muscle: 'chest', sets: [{ pct: 0.75, reps: 5, sets: 5, rir: 2 }] },
            ],
          },
        ],
      },
    ],
  };
  return p;
}

const v2Text = (container: HTMLElement): string => container.querySelector('[data-q="v2-score"]')?.textContent ?? '';

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(PROGRAMS_KEY);
  localStorage.removeItem(HISTORY_KEY);
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(PROGRAMS_KEY);
  localStorage.removeItem(HISTORY_KEY);
});

describe('CalcQualityTab — MEV-калибровка в ББ-режиме', () => {
  it('сохранённая BB-программа: калибровка меняет итог/V2, после сброса — возвращает', () => {
    saveUserProgram(makeBBProgram('cal-bb-1'), 'seed');
    const view = render(<CalcQualityTab onBuildPlan={() => {}} />);
    const baseline = view.container.textContent ?? '';
    const baselineV2 = v2Text(view.container);
    expect(baseline).toContain('MEV 8 · MAV 14 · MRV 20');
    expect(baselineV2).toContain('/100');

    saveMEVCalibration(CAL);
    view.rerender(<CalcQualityTab onBuildPlan={() => {}} calVersion={1} />);
    const calibrated = view.container.textContent ?? '';
    expect(calibrated).toContain('MEV 4 · MAV 7 · MRV 16');
    expect(v2Text(view.container)).not.toBe(baselineV2);
    expect(calibrated).not.toBe(baseline);

    clearMEVCalibration();
    view.rerender(<CalcQualityTab onBuildPlan={() => {}} calVersion={2} />);
    expect(view.container.textContent).toBe(baseline);
    expect(v2Text(view.container)).toBe(baselineV2);
  });

  it('гибрид, раздел ПЛ: сохранённая BB-калибровка не меняет рендер', () => {
    saveUserProgram(makeHybridProgram('cal-hybrid-1'), 'seed');
    const view = render(<CalcQualityTab onBuildPlan={() => {}} />);
    fireEvent.click(view.getByText(/ПЛ — сила/));
    const plBaseline = view.container.textContent ?? '';
    expect(plBaseline).toContain('ПЛ-сила');

    saveMEVCalibration(CAL);
    view.rerender(<CalcQualityTab onBuildPlan={() => {}} calVersion={1} />);
    expect(view.container.textContent).toBe(plBaseline);
  });
});
