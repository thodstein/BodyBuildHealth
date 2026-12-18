/**
 * ta-plan-coach-ui-2026-12.test.tsx — UI план-осознанного коуча (волна 8):
 * рендер подсказок/статусов/источников/действий, пустое состояние, lazyBody,
 * fallback журнала из localStorage, APK-контракт (kit, 44px, без hostile API).
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrengthPlanCoachCard } from '../StrengthPlanCoachCard';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { PLAN_COACH_DISCLAIMER } from '../../../../engines/strength-sport/strength-sport-plan-coach.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthPlanCoachCard.tsx'), 'utf8');

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function planFixture(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-coach-ui',
    mode: 'weightlifting',
    goal: 'peaking',
    level: 'intermediate',
    weeks: 4,
    patternId: 'pattern-3',
    weeksData: [{ week: 1, phase: 'peaking', deload: false, sessions: [] }],
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'peaking', level: 'intermediate', weeks: 4, daysPerWeek: 3 },
    usedPlaceholderWorkMax: ['snatch'],
    mockMeetWarnings: ['Mock-предупреждение'],
    ...over,
  } as any;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('StrengthPlanCoachCard: структура, действия, lazyBody', () => {
  it('рендер: root, статус, подсказки/источники, действия вызывают onOpenStep', () => {
    const onOpenStep = vi.fn();
    const { container } = render(
      <StrengthPlanCoachCard plan={planFixture()} logs={[]} checkins={[]} onOpenStep={onOpenStep} defaultOpen />,
    );
    expect(container.querySelector('[data-ss="plan-coach"]')).toBeTruthy();
    const status = container.querySelector('[data-ss="plan-coach-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(textOf(status)).toContain('подсказок');

    const tips = container.querySelectorAll('[data-ss="plan-coach-tip"]');
    expect(tips.length).toBeGreaterThan(0);
    const placeholder = container.querySelector('[data-coach-tip="coach_placeholder"]') as HTMLElement | null;
    expect(placeholder).toBeTruthy();
    expect(placeholder!.getAttribute('data-coach-severity')).toBe('warn');
    expect(textOf(placeholder)).toContain('60/80/100/120');
    expect(textOf(placeholder)).toContain('Источник:');
    expect(container.querySelector('[data-ss="plan-coach-empty"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="plan-coach-disclaimer"]'))).toBe(PLAN_COACH_DISCLAIMER);

    const action = placeholder!.querySelector('[data-ss="plan-coach-action"]') as HTMLButtonElement | null;
    expect(action).toBeTruthy();
    expect(action!.getAttribute('type')).toBe('button');
    expect(action!.getAttribute('data-coach-action')).toBe('params');
    expect(parseFloat(action!.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(action!);
    expect(onOpenStep).toHaveBeenCalledWith('params');

    const peaking = container.querySelector('[data-coach-tip="coach_peaking_no_date"]');
    expect(peaking).toBeTruthy();
  });

  it('без onOpenStep кнопки действий не рендерятся; без пропсов logs читает localStorage', () => {
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([]));
    const { container } = render(<StrengthPlanCoachCard plan={planFixture()} checkins={[]} defaultOpen />);
    expect(container.querySelector('[data-ss="plan-coach-action"]')).toBeNull();
    expect(container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeTruthy();
  });

  it('refreshTick перечитывает журнал из localStorage (coach_log_empty исчезает после записи сета)', () => {
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([]));
    const { container, rerender } = render(
      <StrengthPlanCoachCard plan={planFixture()} checkins={[]} defaultOpen refreshTick={0} />,
    );
    expect(container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeTruthy();
    localStorage.setItem(
      SESSION_LOG_KEY,
      JSON.stringify([
        {
          id: 'log-1',
          planId: 'p-coach-ui',
          date: '2026-12-01',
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
          ts: Date.now() - 1000,
        },
      ]),
    );
    rerender(<StrengthPlanCoachCard plan={planFixture()} checkins={[]} defaultOpen refreshTick={1} />);
    expect(container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-coach-tip"]')).toBeTruthy();
  });

  it('defaultOpen=false + lazyBody: тело не в DOM до первого раскрытия; plan=null → пустое состояние', () => {
    const closed = render(<StrengthPlanCoachCard plan={planFixture()} logs={[]} checkins={[]} />);
    expect(closed.container.querySelectorAll('[data-ss="plan-coach-tip"]').length).toBe(0);
    const head = closed.container.querySelector('.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(textOf(closed.container)).toContain('подсказок');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(closed.container.querySelectorAll('[data-ss="plan-coach-tip"]').length).toBeGreaterThan(0);
    closed.unmount();

    const empty = render(<StrengthPlanCoachCard plan={null} logs={[]} checkins={[]} defaultOpen />);
    const emptyEl = empty.container.querySelector('[data-ss="plan-coach-empty"]') as HTMLElement | null;
    expect(emptyEl).toBeTruthy();
    expect(emptyEl!.getAttribute('role')).toBe('status');
    expect(textOf(emptyEl)).toContain('Пока нет плана');
    expect(empty.container.querySelectorAll('[data-ss="plan-coach-tip"]').length).toBe(0);
  });

  it('все тап-цели ≥44px, type=button; статусы role=status', () => {
    const { container } = render(
      <StrengthPlanCoachCard plan={planFixture()} logs={[]} checkins={[]} defaultOpen onOpenStep={() => {}} />,
    );
    const controls = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(controls.length).toBeGreaterThan(0);
    for (const el of controls) {
      expect(parseFloat(el.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      if (el.tagName === 'BUTTON') expect(el.getAttribute('type')).toBe('button');
    }
    expect(container.querySelector('[data-ss="plan-coach-status"]')?.getAttribute('role')).toBe('status');
  });
});

describe('StrengthPlanCoachCard: APK-контракт', () => {
  it('без select/checkbox/confirm/window.open/download/clipboard', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);

    const { container } = render(<StrengthPlanCoachCard plan={planFixture()} logs={[]} checkins={[]} defaultOpen />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('пустой план без ошибок → честное пустое состояние (status)', () => {
    const clean = planFixture({
      goal: 'strength',
      weeksData: [{ week: 1, phase: 'accumulation', deload: false, sessions: [] }],
      inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 4, daysPerWeek: 3 },
      usedPlaceholderWorkMax: undefined,
      mockMeetWarnings: [],
    });
    const { container } = render(<StrengthPlanCoachCard plan={clean} logs={[]} checkins={[]} defaultOpen />);
    // остаётся coach_log_empty (info), критичных warn нет
    expect(container.querySelector('[data-coach-tip="coach_placeholder"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-coach-status"]')?.getAttribute('role')).toBe('status');
  });
});
