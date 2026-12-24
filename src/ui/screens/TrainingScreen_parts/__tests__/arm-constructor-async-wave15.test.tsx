/**
 * arm-constructor-async-wave15.test.tsx — wave 15: одиночная сборка ARM-плана
 * через `buildArmPlanAsync` (Worker) с busy-состоянием и stale-seq guard.
 * Синхронный fallback (jsdom без Worker) покрыт всем остальным набором тестов.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';

const mocks = vi.hoisted(() => ({
  supported: vi.fn(() => true),
  buildAsync: vi.fn(),
  yearAsync: vi.fn(async (..._args: unknown[]) => []),
  prewarm: vi.fn(() => true),
}));

vi.mock('../../../../engines/arm/arm-build-async', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    buildArmPlanAsync: (...args: unknown[]) => mocks.buildAsync(...args),
    buildArmYearAsync: (...args: unknown[]) => mocks.yearAsync(...args),
    isArmBuildWorkerSupported: () => mocks.supported(),
    prewarmArmBuildWorker: () => mocks.prewarm(),
  };
});

import { ArmAutoConstructor } from '../ArmAutoConstructor';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

function openSplitAndBuild() {
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  fireEvent.click(screen.getByText('⚡ Собрать план'));
}

describe('ARM wave 15: async build в конструкторе', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.supported.mockReturnValue(true);
    mocks.buildAsync.mockReset();
    mocks.prewarm.mockClear();
  });

  it('Worker-путь: busy/disabled → результат применяется и сохраняется; prewarm на mount', async () => {
    let resolvePlan: ((p: any) => void) | null = null;
    mocks.buildAsync.mockImplementation(
      (input: any) =>
        new Promise((res) => {
          resolvePlan = () => res(buildArmPlan(input));
        }),
    );
    render(<ArmAutoConstructor />);
    expect(mocks.prewarm).toHaveBeenCalled();
    openSplitAndBuild();

    const busyBtn = screen.getByRole('button', { name: /Собираем/ }) as HTMLButtonElement;
    expect(busyBtn.disabled).toBe(true);
    expect(document.querySelector('.train-arm')?.getAttribute('aria-busy')).toBe('true');
    expect(mocks.buildAsync).toHaveBeenCalledTimes(1);
    const inputArg = mocks.buildAsync.mock.calls[0][0];
    expect(inputArg.discipline).toBe('armwrestling');
    expect(inputArg.weeks).toBeGreaterThanOrEqual(2);

    await act(async () => {
      resolvePlan?.(undefined);
      await Promise.resolve();
    });
    expect(await screen.findByText(/План собран/)).toBeTruthy();
    expect(localStorage.getItem('he_arm_last_plan')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    const again = screen.getByRole('button', { name: '⚡ Собрать план' }) as HTMLButtonElement;
    expect(again.disabled).toBe(false);
    expect(document.querySelector('.train-arm')?.getAttribute('aria-busy')).toBeNull();
    expect(screen.getByText(/План собран/)).toBeTruthy();
  });

  it('stale-ответ после unmount не применяется и не пишет план', async () => {
    let resolvePlan: ((p: any) => void) | null = null;
    mocks.buildAsync.mockImplementation(
      (input: any) =>
        new Promise((res) => {
          resolvePlan = () => res(buildArmPlan(input));
        }),
    );
    const { unmount } = render(<ArmAutoConstructor />);
    openSplitAndBuild();
    expect(mocks.buildAsync).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      resolvePlan?.(undefined);
      await Promise.resolve();
    });
    expect(localStorage.getItem('he_arm_last_plan')).toBeNull();
  });

  it('source-guard: worker-ветка, seq guard, disabled и sync-fallback на месте', () => {
    expect(SRC).toContain('buildArmPlanAsync(buildInput)');
    expect(SRC).toContain('if (!isArmBuildWorkerSupported())');
    expect(SRC).toContain('applyBuiltPlan(buildArmPlan(buildInput))');
    expect(SRC).toContain('if (seq !== buildSeqRef.current) return');
    expect(SRC).toContain('disabled={buildingPlan}');
    expect(SRC).toContain('prewarmArmBuildWorker()');
    expect(SRC).toContain('⏳ Собираем…');
    expect(SRC).toContain('busy={buildingPlan}');
    expect(SRC).toContain('planStartWeek: isIsoDate(planStartDate) ? planStartDate : localIsoDate()');
  });
});
