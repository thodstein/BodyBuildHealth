/**
 * volume-optimizer-mev.test.tsx — VolumeOptimizerTab/VolumeHub:
 *  - ББ-режим с MEV-калибровкой показывает персональные MEV/MAV/MRV, меняет частотные флаги и скор;
 *  - division="pl" и глобальный контекст без division — строго популяционный рендер, калибровка игнорируется;
 *  - calVersion перерисовывает после смены/сброса калибровки в localStorage.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { VolumeOptimizerTab } from '../VolumeOptimizerTab';
import { VolumeHub } from '../VolumeHub';
import type { ProExerciseRow } from '../../../../engines/volume-optimizer-pro.engine';
import {
  clearMEVCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';

const MEV_KEY = 'he_bb_mev_calibration';

const CAL: MEVCalibration = {
  id: 'mev-volume-opt',
  level: 'intermediate',
  startedAt: '2026-01-01T00:00:00.000Z',
  startSetsByMuscle: { chest: 6, back: 8 },
  weeks: [],
  resolvedAt: '2026-01-08T00:00:00.000Z',
  userMevByMuscle: { chest: 4 },
  userMrvByMuscle: { chest: 16 },
};

// 18 сетов груди за 2 сессии (9+9): популяционно 18 ≤ MRV 20, персонально 18 > MRV 16.
const ROWS: ProExerciseRow[] = [
  { id: 'c1', exerciseId: 'bench_bar', week: 1, day: 1, weight: 80, reps: 8, sets: 9, rpe: 8 },
  { id: 'c2', exerciseId: 'bench_bar', week: 1, day: 3, weight: 80, reps: 8, sets: 9, rpe: 8 },
];

const chestCardText = (c: HTMLElement): string => c.querySelector('[data-v="per-muscle-card"]')?.textContent ?? '';
const qualityText = (c: HTMLElement): string => c.querySelector('[data-v="quality-card"]')?.textContent ?? '';
const scoreText = (c: HTMLElement): string => c.querySelector('[data-v="quality-score"]')?.textContent ?? '';

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(MEV_KEY);
});

describe('VolumeOptimizerTab — MEV-калибровка', () => {
  it('ББ-режим: калибровка меняет per-muscle, частотный флаг и скор; сброс возвращает', () => {
    const view = render(<VolumeOptimizerTab rows={ROWS} division="bb" />);
    const baselineAll = view.container.textContent ?? '';
    expect(chestCardText(view.container)).toContain('MEV 8');
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(scoreText(view.container)).toBe('100/100');
    expect(qualityText(view.container)).not.toContain('Превышение MRV');

    saveMEVCalibration(CAL);
    view.rerender(<VolumeOptimizerTab rows={ROWS} division="bb" calVersion={1} />);
    const cards = chestCardText(view.container);
    expect(cards).toContain('MEV 4');
    expect(cards).toContain('MAV 7');
    expect(cards).toContain('MRV 16');
    expect(cards).toContain('18 > MRV 16');
    expect(qualityText(view.container)).toContain('Превышение MRV: Грудь');
    expect(scoreText(view.container)).toBe('88/100');

    clearMEVCalibration();
    view.rerender(<VolumeOptimizerTab rows={ROWS} division="bb" calVersion={2} />);
    expect(view.container.textContent).toBe(baselineAll);
  });

  it('division="pl": калибровка игнорируется, рендер идентичен без калибровки', () => {
    const view = render(<VolumeOptimizerTab rows={ROWS} division="pl" />);
    const plBaseline = view.container.textContent ?? '';
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(qualityText(view.container)).not.toContain('Превышение MRV');

    saveMEVCalibration(CAL);
    view.rerender(<VolumeOptimizerTab rows={ROWS} division="pl" calVersion={1} />);
    expect(view.container.textContent).toBe(plBaseline);
    expect(chestCardText(view.container)).toContain('MRV 20');
  });

  it('useCalibration=false отключает калибровку даже в ББ-режиме', () => {
    saveMEVCalibration(CAL);
    const view = render(<VolumeOptimizerTab rows={ROWS} division="bb" useCalibration={false} />);
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(scoreText(view.container)).toBe('100/100');
  });

  it('без division: калибровка не применяется — рендер совпадает с популяционным', () => {
    const baseline = render(<VolumeOptimizerTab rows={ROWS} />);
    const baselineText = baseline.container.textContent ?? '';
    expect(chestCardText(baseline.container)).toContain('MEV 8');
    expect(chestCardText(baseline.container)).toContain('MRV 20');
    expect(scoreText(baseline.container)).toBe('100/100');
    baseline.unmount();

    saveMEVCalibration(CAL);
    const view = render(<VolumeOptimizerTab rows={ROWS} />);
    expect(view.container.textContent).toBe(baselineText);
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(chestCardText(view.container)).not.toContain('MRV 16');

    view.rerender(<VolumeOptimizerTab rows={ROWS} calVersion={1} />);
    expect(view.container.textContent).toBe(baselineText);
  });
});

describe('VolumeHub — проброс division/calVersion', () => {
  it('ББ-хаб: calVersion обновляет персональные ориентиры, сброс возвращает', () => {
    const view = render(<VolumeHub initialMode="volume" division="bb" />);
    expect(chestCardText(view.container)).toContain('MRV 20');

    saveMEVCalibration(CAL);
    view.rerender(<VolumeHub initialMode="volume" division="bb" calVersion={1} />);
    expect(chestCardText(view.container)).toContain('MRV 16');

    clearMEVCalibration();
    view.rerender(<VolumeHub initialMode="volume" division="bb" calVersion={2} />);
    expect(chestCardText(view.container)).toContain('MRV 20');
  });

  it('ПЛ-хаб: калибровка не меняет популяционные ориентиры', () => {
    saveMEVCalibration(CAL);
    const view = render(<VolumeHub initialMode="volume" division="pl" />);
    expect(chestCardText(view.container)).toContain('MRV 20');
    view.rerender(<VolumeHub initialMode="volume" division="pl" calVersion={1} />);
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(chestCardText(view.container)).not.toContain('MRV 16');
  });

  it('глобальный хаб без division: калибровка не применяется (популяционные ориентиры)', () => {
    saveMEVCalibration(CAL);
    const view = render(<VolumeHub initialMode="volume" />);
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(chestCardText(view.container)).not.toContain('MRV 16');
    view.rerender(<VolumeHub initialMode="volume" calVersion={1} />);
    expect(chestCardText(view.container)).toContain('MRV 20');
    expect(chestCardText(view.container)).not.toContain('MRV 16');
  });
});
