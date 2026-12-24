/**
 * bb-pro-evolution-ui.test.tsx — Реальные RTL UI-тесты новых компонентов Wave B/C/D:
 *  - `BbClosedLoopBanner` (применение рекомендаций к `he_pl_runtime` в 1 клик + скрытие)
 *  - `BbWearableSyncBar` (CSV-импорт с расчётом личного baseline HRV и событием `he-wearable-updated`)
 *  - `BbPrepVisualCheckinCard` (расчёт пропорций категории, сохранение и 1-клик специализация)
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BbClosedLoopBanner } from '../BbClosedLoopBanner';
import { BbWearableSyncBar } from '../BbWearableSyncBar';
import { BbPrepVisualCheckinCard } from '../BbPrepVisualCheckinCard';
import { SessionSfrFeedbackRow } from '../../SRCBBScreen_parts/SessionSfrFeedbackRow';
import { sfrOf } from '../../../../engines/bb/bb-sfr-db';
import { PERSONAL_SFR_STORAGE_KEY } from '../../../../engines/bb/bb-personal-sfr.engine';
import { saveSessions } from '../../../../engines/workout-logger.engine';
import { PL_RUNTIME_KEY } from '../../../../core/pl-runtime-events';
import { WEARABLE_DAILY_KEY, WEARABLE_UPDATED_EVENT } from '../../../../core/health-telemetry-bridge';
import { loadPrepVisualCheckins } from '../../../../engines/bb/bb-prep-checkin-visual.engine';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('BbClosedLoopBanner UI', () => {
  it('отображает рекомендацию и применяет повышение веса к активному he_pl_runtime в 1 клик', () => {
    saveSessions([
      {
        sessionId: 'sess-cl-1',
        mesocycleWeek: 1,
        date: '2026-12-10',
        startTime: '10:00',
        endTime: '11:00',
        durationMin: 60,
        focus: 'Upper',
        exercises: [
          {
            exerciseId: 'bench_bar',
            exerciseName: 'Жим штанги лёжа',
            pattern: 'horizontal_push',
            muscleGroup: 'chest',
            order: 1,
            sets: [
              { setNumber: 1, weightKg: 100, reps: 10, rpe: 6, rir: 4, plannedRir: 2, isPR: false, notes: '' },
              { setNumber: 2, weightKg: 100, reps: 10, rpe: 6, rir: 4, plannedRir: 2, isPR: false, notes: '' },
            ],
            totalVolume: 2000,
            best1RM: 133,
            avgRPE: 6,
          },
        ],
        totalVolume: 2000,
        totalSets: 2,
        totalReps: 20,
        avgIntensity: 6,
        prCount: 0,
        notes: '',
      },
    ]);

    localStorage.setItem(
      PL_RUNTIME_KEY,
      JSON.stringify({
        track: 'bb',
        startDate: '2026-12-01',
        days: [
          {
            label: 'День 1',
            exercises: [{ name: 'Жим штанги лёжа', weight: 100, sets: 3, reps: 10, rir: 2 }],
          },
        ],
      }),
    );

    const onApplied = vi.fn();
    const { container } = render(<BbClosedLoopBanner onApplied={onApplied} />);
    const banner = container.querySelector('[data-bb="closed-loop-banner"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Жим штанги лёжа');

    const applyBtn = container.querySelector('[data-bb="closed-loop-apply"]') as HTMLButtonElement;
    expect(applyBtn).not.toBeNull();
    fireEvent.click(applyBtn);

    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(banner?.textContent).toContain('Адаптация применена');

    const updatedRt = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY)!);
    expect(updatedRt.startDate).toBe('2026-12-01');
    expect(updatedRt.days[0].exercises[0].weight).toBe(102.5);
  });
});

describe('BbWearableSyncBar UI', () => {
  it('импортирует многодневный CSV, рассчитывает baseline HRV и диспатчит he-wearable-updated', () => {
    const onSynced = vi.fn();
    const eventSpy = vi.fn();
    window.addEventListener(WEARABLE_UPDATED_EVENT, eventSpy);

    const { container } = render(<BbWearableSyncBar wearableData={null} onSynced={onSynced} />);
    const toggle = container.querySelector('[data-bb="wearable-import-toggle"]') as HTMLButtonElement;
    fireEvent.click(toggle);

    const textarea = container.querySelector('[data-bb="wearable-import-textarea"]') as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: {
        value: [
          'date,hrv,rhr,sleep,steps',
          '2026-12-08,70,54,8.0,9000',
          '2026-12-09,72,53,7.8,9500',
          '2026-12-10,50,62,6.2,6500',
        ].join('\n'),
      },
    });

    const applyBtn = container.querySelector('[data-bb="wearable-import-apply"]') as HTMLButtonElement;
    fireEvent.click(applyBtn);

    expect(onSynced).toHaveBeenCalledTimes(1);
    expect(eventSpy).toHaveBeenCalled();

    const saved = JSON.parse(localStorage.getItem(WEARABLE_DAILY_KEY)!);
    expect(saved.morningHRV).toBe(50);
    expect(saved.hrvBaseline).toBeGreaterThanOrEqual(60);
    expect(container.querySelector('[data-bb="wearable-sync-status"]')?.textContent).toContain('Импортировано записей: 3');

    window.removeEventListener(WEARABLE_UPDATED_EVENT, eventSpy);
  });
});

describe('BbPrepVisualCheckinCard UI', () => {
  it('считает пропорции категории, сохраняет визуальный чек-ин и применяет слабые зоны в специализацию', () => {
    const onApplySpecTargets = vi.fn();
    const { container } = render(
      <BbPrepVisualCheckinCard
        category="bikini"
        weeksOut={8}
        defaultWeightKg={56}
        onApplySpecTargets={onApplySpecTargets}
      />,
    );

    const waist = container.querySelector('[data-bb="visual-waist"]') as HTMLInputElement;
    const shoulder = container.querySelector('[data-bb="visual-shoulder"]') as HTMLInputElement;
    const hip = container.querySelector('[data-bb="visual-hip"]') as HTMLInputElement;

    fireEvent.change(waist, { target: { value: '68' } });
    fireEvent.change(shoulder, { target: { value: '94' } });
    fireEvent.change(hip, { target: { value: '91' } });

    const metricsBox = container.querySelector('[data-bb="prep-visual-metrics"]');
    expect(metricsBox?.textContent).toContain('Плечи / Талия');
    expect(metricsBox?.textContent).toContain('Талия / Бёдра');

    const cond4 = container.querySelector('[data-bb="visual-cond-4"]') as HTMLButtonElement;
    fireEvent.click(cond4);

    const saveBtn = container.querySelector('[data-bb="prep-visual-save"]') as HTMLButtonElement;
    fireEvent.click(saveBtn);
    expect(loadPrepVisualCheckins().length).toBe(1);

    const applySpecBtn = container.querySelector('[data-bb="prep-visual-apply-spec"]') as HTMLButtonElement;
    expect(applySpecBtn).not.toBeNull();
    fireEvent.click(applySpecBtn);

    expect(onApplySpecTargets).toHaveBeenCalledTimes(1);
    const calledWith = onApplySpecTargets.mock.calls[0][0] as string[];
    expect(Array.isArray(calledWith)).toBe(true);
    expect(calledWith.length).toBeGreaterThan(0);

    const poseToggle = container.querySelector('[data-bb="prep-visual-pose-toggle"]') as HTMLButtonElement;
    expect(poseToggle).not.toBeNull();
    fireEvent.click(poseToggle);
    expect(container.querySelector('[data-bb="prep-visual-pose-panel"]')).not.toBeNull();
  });
});

describe('Waves G–H UI: SessionSfrFeedbackRow & Basic-mode stability locks', () => {
  it('SessionSfrFeedbackRow записывает отклик и обновляет персональный SFR в localStorage', () => {
    const baseSfr = sfrOf({ id: 'bench_bar', name: 'Жим штанги лёжа' })!;
    const { container } = render(
      <SessionSfrFeedbackRow exerciseId="bench_bar" exerciseName="Жим штанги лёжа" muscle="chest" />,
    );
    fireEvent.click(container.querySelector('[data-bb="session-sfr-toggle"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-bb="sfr-pump-5"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-bb="sfr-soreness-2"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-bb="sfr-joint-0"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-bb="session-sfr-save"]') as HTMLButtonElement);

    expect(container.querySelector('[data-bb="session-sfr-saved"]')?.textContent).toContain('Записано');
    expect(localStorage.getItem(PERSONAL_SFR_STORAGE_KEY)).toContain('bench_bar');
    const updatedSfr = sfrOf({ id: 'bench_bar', name: 'Жим штанги лёжа' })!;
    expect(updatedSfr).toBeGreaterThanOrEqual(baseSfr);
  });

  it('bb-step-params рендерит BbWearableSyncBar и в базовом, и в PRO-режиме; specTargets мемоизирован', () => {
    const dir = resolve(__dirname, '..');
    const paramsSrc = readFileSync(resolve(dir, 'bb-step-params.tsx'), 'utf8');
    const ctorSrc = readFileSync(resolve(dir, 'BbAutoConstructor.tsx'), 'utf8');

    expect((paramsSrc.match(/<BbWearableSyncBar/g) || []).length).toBe(2);
    expect(paramsSrc).toContain("paramsDepth === 'basic'");
    expect(ctorSrc).toContain('useMemo(() => specBlocks[0]?.targets ?? [], [specBlocks])');
  });
});
