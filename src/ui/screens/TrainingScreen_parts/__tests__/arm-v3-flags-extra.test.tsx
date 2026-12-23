import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { resetArmFeatureFlags, setArmFeatureFlag } from '../../../../engines/arm/arm-feature-flags';

const INPUT: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
  daysPerWeek: 4,
  mode: 'standard',
  planStartWeek: '2027-01-04',
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  resetArmFeatureFlags();
});

afterEach(() => {
  resetArmFeatureFlags();
  cleanup();
});

describe('ARM feature flags wiring (armModes / armUnifiedMeasurements / armRuntimeBridge)', () => {
  it('armModes=false hides mode switch', () => {
    setArmFeatureFlag('armModes', false);
    const { container } = render(<ArmPlannerV2 />);
    expect(container.querySelector('[data-arm="v2-mode-switch"]')).toBeNull();
    localStorage.clear();
    resetArmFeatureFlags();
  });

  it('armUnifiedMeasurements=false hides measurements card in PRO data tab', () => {
    localStorage.setItem('he_arm_mode_v2', 'pro');
    setArmFeatureFlag('armUnifiedMeasurements', false);
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-measurements"]')).toBeNull();
    expect(container.textContent).toContain('Единый профиль замеров отключён флагом');
  });

  it('armRuntimeBridge=false hides «Начать неделю» in viewer; default shows it', () => {
    const plan = finalizeArmPlan(buildArmPlan(INPUT), { level: 'intermediate' });
    const off = render(<ArmPlanViewerV2 plan={plan} runtimeEnabled={false} />);
    expect(screen.queryByRole('button', { name: 'Начать неделю' })).toBeNull();
    off.unmount();
    render(<ArmPlanViewerV2 plan={plan} />);
    expect(screen.getByRole('button', { name: 'Начать неделю' })).toBeTruthy();
  });
});
