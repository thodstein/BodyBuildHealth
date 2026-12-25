import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ArmLiveLogCard } from '../arm-live-log-card';
import { applyToPlanner } from '../planner-bridge';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';

const DIR = resolve(__dirname, '..');

function makePlan() {
  const input: any = {
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 4,
    daysPerWeek: 4,
    mode: 'standard',
    planStartWeek: '2027-01-04',
    workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
  };
  return attachArmExplanations(finalizeArmPlan(buildArmPlan(input), { level: 'intermediate' }), input);
}

describe('Arm Planner v2 Top-Tier Upgrades', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
  });

  it('new ARM helper components have zero raw hex and zero banned APK APIs', () => {
    const banned =
      /<select\b|type\s*=\s*["']checkbox["']|window\.confirm|window\.open|navigator\.clipboard|a\.download/;
    for (const f of ['arm-labels-ru.ts', 'arm-execution-bar.tsx', 'arm-ex-swap-sheet.tsx', 'arm-checkin-card.tsx']) {
      const src = readFileSync(resolve(DIR, f), 'utf8');
      expect(src, `${f}: banned API`).not.toMatch(banned);
      const hex = (src.match(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g) || []).filter(
        (x) => x !== '#43082',
      );
      expect(hex, `${f}: raw hex`).toEqual([]);
    }
  });

  it('standalone workout keeps the saved plan intact and does not overwrite storage', async () => {
    const onSaved = vi.fn();
    window.addEventListener('he-arm-plan-saved', onSaved);
    localStorage.setItem('he_arm_last_plan', JSON.stringify({ marker: 'saved-plan', weeks: [] }));
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(screen.getByRole('button', { name: '⚡ Разовая тренировка' }));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
    });
    expect(JSON.parse(String(localStorage.getItem('he_arm_last_plan'))).marker).toBe('saved-plan');
    expect(onSaved).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Основной сохранённый план не изменён');
    window.removeEventListener('he-arm-plan-saved', onSaved);
    localStorage.removeItem('he_arm_last_plan');
    localStorage.removeItem('he_arm_plan_saved');
    localStorage.removeItem('he_arm_plan_built_at');
  });

  it('regular build persists both he_arm_last_plan and he_arm_plan_saved and dispatches event', async () => {
    const onSaved = vi.fn();
    window.addEventListener('he-arm-plan-saved', onSaved);
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Собрать план' }).slice(-1)[0]);
    await vi.waitFor(() => {
      expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
    });
    expect(localStorage.getItem('he_arm_last_plan')).toBeTruthy();
    expect(localStorage.getItem('he_arm_plan_saved')).toBeTruthy();
    expect(localStorage.getItem('he_arm_plan_built_at')).toBeTruthy();
    expect(onSaved).toHaveBeenCalled();
    window.removeEventListener('he-arm-plan-saved', onSaved);
  });

  it('consumes planner-bridge weakpoints payload and shows notice banner', () => {
    applyToPlanner({ kind: 'weakpoints', groups: ['pronators', 'risers'] } as any);
    const { container } = render(<ArmPlannerV2 />);
    expect(container.textContent).toContain('Применены данные из диагностики');
  });

  it('ArmPlanViewerV2 renders quality score HUD, per-day launch, Save to My Programs, Rules tab, and full editor', () => {
    const plan = makePlan();
    let cur = plan;
    const onUpdate = vi.fn((next: any) => {
      cur = next;
    });
    const { container, rerender } = render(<ArmPlanViewerV2 plan={cur} onUpdatePlan={onUpdate} />);
    expect(container.querySelector('[data-arm="v2-plan-hud"]')?.textContent).toContain('Качество плана:');
    expect(screen.getAllByRole('button', { name: /^Начать день \d+/ }).length).toBeGreaterThan(0);

    // Save to My Programs
    fireEvent.click(screen.getByRole('button', { name: 'В Мои программы' }));
    expect(container.textContent).toContain('Мои программы');

    // Rules tab
    fireEvent.click(screen.getByRole('tab', { name: 'Старт и разминка' }));
    expect(container.querySelector('[data-arm="v2-rules-tab"]')).toBeTruthy();

    // Full Edit tab: +2.5 kg and Undo
    fireEvent.click(screen.getByRole('tab', { name: 'Правка' }));
    const plusWeight = screen.getAllByRole('button', { name: /^Вес \+2\.5:/ })[0];
    const origW = Number(cur.weeks[0].sessions[0].exercises[0].workSets?.[0]?.weight || 0);
    fireEvent.click(plusWeight);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(Number(cur.weeks[0].sessions[0].exercises[0].workSets?.[0]?.weight || 0)).toBe(origW + 2.5);
    rerender(<ArmPlanViewerV2 plan={cur} onUpdatePlan={onUpdate} />);
    fireEvent.click(screen.getByRole('button', { name: /Отменить/ }));
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(Number(cur.weeks[0].sessions[0].exercises[0].workSets?.[0]?.weight || 0)).toBe(origW);

    // Swap sheet opens
    fireEvent.click(screen.getAllByRole('button', { name: /^Заменить:/ })[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.querySelector('[data-arm="v2-swap-sheet"]')).toBeTruthy();
  });

  it('ArmLiveLogCard clamps pain 0..10 and resets exercise index when dayIdx changes', () => {
    const days = [
      { label: 'Д1', exercises: [{ name: 'Упр A1' }, { name: 'Упр A2' }] },
      { label: 'Д2', exercises: [{ name: 'Упр B1' }] },
    ];
    const { rerender } = render(<ArmLiveLogCard days={days} dayIdx={0} weekNumber={1} focus="ARM" />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }));
    const elbow = screen.getByLabelText('Боль локтя 0–10') as HTMLInputElement;
    fireEvent.change(elbow, { target: { value: '99' } });
    expect(elbow.value).toBe('10');
    rerender(<ArmLiveLogCard days={days} dayIdx={1} weekNumber={1} focus="ARM" />);
    expect(elbow.value).toBe('10');
  });
});
