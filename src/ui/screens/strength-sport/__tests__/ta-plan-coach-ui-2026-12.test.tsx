/**
 * ta-plan-coach-ui-2026-12.test.tsx — UI «Коуч по плану» (Волна 8):
 * рендер с фикстурой/без плана, status/lazyBody/empty, severity/секции/
 * источник, кнопки действий только при onOpenStep и ≥44px, дисклеймер,
 * fallback localStorage для logs/checkins, без hostile-API.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthPlanCoachCard } from '../StrengthPlanCoachCard';
import {
  buildPlanCoach,
  PLAN_COACH_DISCLAIMER,
} from '../../../../engines/strength-sport/strength-sport-plan-coach.engine';
import {
  SESSION_LOG_KEY,
  makeSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_CHECKIN_KEY } from '../../../../engines/strength-sport/strength-sport-planner-pro.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthPlanCoachCard.tsx'), 'utf8');
const NOW = Date.now();
const DAY = 86_400_000;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

beforeEach(() => {
  localStorage.clear();
});

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function makeInput(over: Partial<StrengthSportInput> = {}): StrengthSportInput {
  return {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 1,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    startDate: '2026-01-01',
    competitionDate: '2026-03-01',
    ...over,
  };
}

function basePlan(over: Partial<StrengthSportPlan> = {}): StrengthSportPlan {
  const base: StrengthSportPlan = {
    id: 'coach-ui-clean',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'p',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [],
          },
        ],
      },
    ],
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    rationale: [],
    validation: { ok: true, warnings: [], errors: [] },
    inputSnapshot: makeInput(),
  };
  return { ...base, ...over };
}

function cleanLog(planId = 'coach-ui-clean'): SSessionSetLog {
  return makeSetLog({
    planId,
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
    date: '2026-12-15',
    now: NOW - DAY,
  });
}

function missedLogs(planId: string): SSessionSetLog[] {
  const out: SSessionSetLog[] = [];
  for (let i = 0; i < 6; i++) {
    out.push(
      makeSetLog({
        planId,
        week: 1,
        day: 1,
        sessionTag: 'snatch_day',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        actualWeightKg: 80,
        actualReps: 1,
        occurrence: i,
        date: '2026-12-15',
        now: NOW - DAY + i,
      }),
    );
  }
  return out;
}

function richPlan(): StrengthSportPlan {
  return basePlan({
    id: 'coach-ui-rich',
    validation: { ok: false, warnings: [], errors: ['Ошибка тестовая'] },
    usedPlaceholderWorkMax: ['snatch'],
    ratioWarnings: [
      {
        id: 'snatch_cj',
        label: 'Рывок / толчок',
        value: 0.55,
        band: [0.75, 0.9],
        text: 'Рывок / толчок: 55.0% — мягкая проверка, ПМ не автокорректируется.',
        source: 'Everett 2013',
      },
    ],
    inputSnapshot: makeInput({ startDate: '2026-03-10', competitionDate: '2026-03-01' }),
  });
}

describe('StrengthPlanCoachCard: структура и контент', () => {
  it('план null → root, пустое состояние «Пока нет плана», дисклеймер', () => {
    const { container } = render(<StrengthPlanCoachCard plan={null} logs={[]} checkins={[]} />);
    const root = container.querySelector('[data-ss="plan-coach"]') as HTMLElement | null;
    expect(root).toBeTruthy();
    expect(textOf(root)).toContain('Коуч по плану');
    expect(textOf(root)).toContain('что проверить в текущем плане · данные · объём · тейпер · журнал');

    const status = container.querySelector('[data-ss="plan-coach-status"]') as HTMLElement | null;
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(textOf(status)).toBe('0 подсказок: 0 важных · 0 к сведению');

    const empty = container.querySelector('[data-ss="plan-coach-empty"]') as HTMLElement | null;
    expect(empty?.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toBe('Пока нет плана — соберите план, и коуч разберёт его.');
    expect(container.querySelector('[data-ss="plan-coach-list"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="plan-coach-disclaimer"]'))).toBe(PLAN_COACH_DISCLAIMER);
  });

  it('богатый план + logs=[] → status/счётчики, все tips с severity/section/источник, warn/info бейджи', () => {
    const plan = richPlan();
    const expected = buildPlanCoach(plan, { logs: [], checkins: [] });
    expect(expected.tips.length).toBeGreaterThanOrEqual(4);
    expect(expected.counts.warn).toBeGreaterThan(0);
    expect(expected.counts.info).toBeGreaterThan(0);

    const { container } = render(<StrengthPlanCoachCard plan={plan} logs={[]} checkins={[]} />);
    const status = container.querySelector('[data-ss="plan-coach-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(textOf(status)).toBe(
      `${expected.tips.length} подсказок: ${expected.counts.warn} важных · ${expected.counts.info} к сведению`,
    );

    const list = container.querySelector('[data-ss="plan-coach-list"]');
    expect(list).toBeTruthy();
    const tipEls = Array.from(container.querySelectorAll('[data-ss="plan-coach-tip"]'));
    expect(tipEls).toHaveLength(expected.tips.length);
    for (const tip of expected.tips) {
      const el = container.querySelector(`[data-coach-tip="${tip.id}"]`) as HTMLElement | null;
      expect(el, tip.id).toBeTruthy();
      expect(el!.getAttribute('data-coach-severity')).toBe(tip.severity);
      expect(el!.getAttribute('data-coach-section')).toBe(tip.section);
      const txt = textOf(el);
      expect(txt, tip.id).toContain(tip.title);
      expect(txt, tip.id).toContain(tip.text);
      expect(txt, tip.id).toContain('Источник:');
      expect(txt, tip.id).toContain(tip.source);
      expect(txt, tip.id).toContain(tip.severity === 'warn' ? 'важно' : 'к сведению');
    }
    expect(container.querySelector('[data-ss="plan-coach-empty"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="plan-coach-disclaimer"]'))).toBe(PLAN_COACH_DISCLAIMER);
    expect(textOf(container.querySelector('[data-coach-tip="coach_dates_order"]'))).toContain(
      'Дата старта позже даты соревнования — тейпер не построится',
    );
  });

  it('чистый план + валидный сет в журнале → пустое состояние «Критичных подсказок нет»', () => {
    const plan = basePlan();
    const logs = [cleanLog(plan.id)];
    const expected = buildPlanCoach(plan, { logs, checkins: [] });
    expect(expected.tips).toEqual([]);
    const { container } = render(<StrengthPlanCoachCard plan={plan} logs={logs} checkins={[]} />);
    const empty = container.querySelector('[data-ss="plan-coach-empty"]') as HTMLElement | null;
    expect(empty?.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toBe(
      'Критичных подсказок нет — план выглядит согласованным; проверьте свежим взглядом и подтвердите ПМ.',
    );
    expect(container.querySelector('[data-ss="plan-coach-list"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="plan-coach-status"]'))).toBe(
      '0 подсказок: 0 важных · 0 к сведению',
    );
  });
});

describe('StrengthPlanCoachCard: действия и свёрнутое состояние', () => {
  it('кнопки действий только при onOpenStep, type=button, ≥44px, вызов с нужным шагом', () => {
    const plan = richPlan();
    const onOpenStep = vi.fn();
    const { container, unmount } = render(
      <StrengthPlanCoachCard plan={plan} logs={[]} checkins={[]} onOpenStep={onOpenStep} />,
    );
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="plan-coach-action"]'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect(b.getAttribute('type')).toBe('button');
      expect(b.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(['params', 'athlete', 'quality', 'plan']).toContain(b.getAttribute('data-coach-action'));
    }
    const athleteBtn = container.querySelector(
      '[data-ss="plan-coach-action"][data-coach-action="athlete"]',
    ) as HTMLButtonElement | null;
    expect(athleteBtn).toBeTruthy();
    expect(athleteBtn!.getAttribute('aria-label')).toBe('К атлету');
    fireEvent.click(athleteBtn!);
    expect(onOpenStep).toHaveBeenCalledWith('athlete');

    const paramsBtn = container.querySelector(
      '[data-ss="plan-coach-action"][data-coach-action="params"]',
    ) as HTMLButtonElement | null;
    expect(paramsBtn).toBeTruthy();
    fireEvent.click(paramsBtn!);
    expect(onOpenStep).toHaveBeenCalledWith('params');

    const allButtons = Array.from(container.querySelectorAll<HTMLElement>('button'));
    for (const b of allButtons) {
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }

    unmount();
    const noHandler = render(<StrengthPlanCoachCard plan={plan} logs={[]} checkins={[]} />);
    expect(noHandler.container.querySelectorAll('[data-ss="plan-coach-action"]')).toHaveLength(0);
  });

  it('defaultOpen=false + lazyBody: body не в DOM до клика, summary виден; после клика появляется', () => {
    const plan = richPlan();
    const logs: SSessionSetLog[] = [];
    const expected = buildPlanCoach(plan, { logs, checkins: [] });
    const { container } = render(<StrengthPlanCoachCard plan={plan} logs={logs} checkins={[]} defaultOpen={false} />);
    const root = container.querySelector('[data-ss="plan-coach"]') as HTMLElement;
    expect(textOf(root)).toContain('Коуч по плану');
    expect(textOf(container.querySelector('.ss-sec-sum'))).toBe(
      `${expected.tips.length} подсказок: ${expected.counts.warn} важных · ${expected.counts.info} к сведению`,
    );
    expect(container.querySelector('[data-ss="plan-coach-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-coach-list"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-coach-disclaimer"]')).toBeNull();

    const head = container.querySelector('button.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-ss="plan-coach-status"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-ss="plan-coach-tip"]')).toHaveLength(expected.tips.length);
    expect(container.querySelector('[data-ss="plan-coach-disclaimer"]')).toBeTruthy();
  });
});

describe('StrengthPlanCoachCard: fallback localStorage', () => {
  it('logs не переданы → читает loadSessionLog(); пустой ключ → coach_log_empty, seed промахов → backoff', () => {
    const plan = basePlan();
    const first = render(<StrengthPlanCoachCard plan={plan} checkins={[]} />);
    expect(textOf(first.container.querySelector('[data-coach-tip="coach_log_empty"]'))).toContain('Журнал сессий пуст');
    first.unmount();

    const logs = missedLogs(plan.id);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const second = render(<StrengthPlanCoachCard plan={plan} checkins={[]} />);
    expect(second.container.querySelector('[data-coach-tip="coach_log_backoff_snatch"]')).toBeTruthy();
    expect(second.container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeNull();
  });

  it('logs=[] передан явно → localStorage игнорируется', () => {
    const plan = basePlan();
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(missedLogs(plan.id)));
    const { container } = render(<StrengthPlanCoachCard plan={plan} logs={[]} checkins={[]} />);
    expect(container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeTruthy();
    expect(container.querySelector('[data-coach-tip="coach_log_backoff_snatch"]')).toBeNull();
  });

  it('checkins не переданы → читает loadCheckins(); передан checkins=[] → localStorage игнорируется', () => {
    const plan = basePlan();
    localStorage.setItem(
      SS_CHECKIN_KEY,
      JSON.stringify([{ date: '2026-12-15', eventFatigue: 1, grip: 1, back: 1, sleep: 1, appetite: 1 }]),
    );
    const withStorage = render(<StrengthPlanCoachCard plan={plan} logs={[cleanLog(plan.id)]} />);
    expect(withStorage.container.querySelector('[data-coach-tip="coach_checkin"]')).toBeTruthy();
    withStorage.unmount();

    const explicitEmpty = render(<StrengthPlanCoachCard plan={plan} logs={[cleanLog(plan.id)]} checkins={[]} />);
    expect(explicitEmpty.container.querySelector('[data-coach-tip="coach_checkin"]')).toBeNull();
  });
});

describe('StrengthPlanCoachCard: APK-контракт', () => {
  it('исходник без hostile-API/select/checkbox; DOM без select/checkbox', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);
    expect(SOURCE).not.toMatch(/clipboard\.writeText/);
    expect(SOURCE).not.toMatch(/URL\.createObjectURL/);

    const { container } = render(
      <StrengthPlanCoachCard plan={richPlan()} logs={[]} checkins={[]} onOpenStep={() => {}} />,
    );
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
  });

  it('все кнопки ≥44px, статус и пустое состояние role=status', () => {
    const { container } = render(
      <StrengthPlanCoachCard plan={richPlan()} logs={[]} checkins={[]} onOpenStep={() => {}} />,
    );
    const buttons = Array.from(container.querySelectorAll<HTMLElement>('button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('[data-ss="plan-coach-status"]')?.getAttribute('role')).toBe('status');
    cleanup();
    const empty = render(<StrengthPlanCoachCard plan={null} logs={[]} checkins={[]} />);
    expect(empty.container.querySelector('[data-ss="plan-coach-empty"]')?.getAttribute('role')).toBe('status');
  });
});
