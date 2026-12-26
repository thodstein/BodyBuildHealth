/**
 * combat-progress-hub-2026-12-26.test.tsx — P1-3: единый экран «Прогресс»
 * планировщика единоборств (cb-progress-hub.tsx).
 *
 * Проверяем: пустые состояния без фиктивных точек/чисел, рендер e1RM/веса/
 * готовности/HRV/ACWR/adherence из реальных storage-журналов, «1 замер ≠ тренд»,
 * обновление по событиям, onBack/тапы ≥44px, отсутствие запрещённых контролов.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { CbProgressHub } from '../cb-progress-hub';
import { getCombatExerciseInfo } from '../../../../engines/combat/combat-exercise-library';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { COMBAT_1RM_KEY } from '../../../../engines/combat/combat-1rm-journal';
import { COMBAT_WIGHINS_KEY } from '../../../../engines/combat/combat-measurements.engine';
import { COMBAT_READINESS_KEY } from '../../../../engines/combat/combat-readiness.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const TODAY = '2026-01-14';
const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

function makePlan(
  opts: { startDate?: string | null; bodyweight?: number; weightClassLimitKg?: number; weeks?: number } = {},
): CombatPlan {
  const weeks = opts.weeks ?? 4;
  return {
    id: 'cb-progress-ui-fixture',
    discipline: 'mma',
    goal: 'camp',
    level: 'intermediate',
    weeks,
    patternId: 'cb_3',
    rationale: [],
    weeksData: Array.from({ length: weeks }, (_, i) => ({
      week: i + 1,
      phase: 'accumulation' as const,
      sessions: [1, 3, 5].map((day) => ({
        day,
        week: i + 1,
        sessionTag: day === 1 ? 'upper_power' : day === 3 ? 'lower_power' : 'full_conditioning',
        character: 'тяж' as const,
        exercises: [],
      })),
    })),
    inputSnapshot: {
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks,
      daysPerWeek: 3,
      startDate: opts.startDate === undefined ? '2026-01-05' : opts.startDate,
      ...(opts.bodyweight != null ? { bodyweight: opts.bodyweight } : {}),
      ...(opts.weightClassLimitKg != null ? { weightClassLimitKg: opts.weightClassLimitKg } : {}),
    },
  };
}

let seq = 0;
function session(date: string) {
  seq += 1;
  return {
    sessionId: `progress-hub-ui-${seq}`,
    date,
    startTime: '18:00',
    endTime: '19:00',
    durationMin: 60,
    focus: 'Зал',
    exercises: [
      {
        exerciseId: 'bench_press',
        exerciseName: 'Жим штанги лёжа',
        pattern: 'horizontal_push',
        muscleGroup: 'chest',
        order: 1,
        totalVolume: 500,
        best1RM: 0,
        avgRPE: 8,
        sets: [{ setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, isPR: false, notes: '' }],
      },
    ],
    totalVolume: 500,
    totalSets: 1,
    totalReps: 5,
    avgIntensity: 8,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
  };
}

const isoDay = (offset: number): string => new Date(Date.UTC(2025, 11, 1 + offset)).toISOString().slice(0, 10);

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

afterEach(() => cleanup());

describe('P1-3 UI · cb-progress-hub: пустые состояния', () => {
  it('без данных — «пока нет» в каждой карточке, без спарклайнов/прогрессбара и мусора', () => {
    const { container } = render(<CbProgressHub />);
    expect(container.querySelector('[data-cb="progress-hub"]')).toBeTruthy();
    expect(container.querySelector('[data-cb="progress-empty-all"]')!.textContent).toContain('Пока нет данных');
    expect(container.querySelector('[data-cb="progress-adherence-empty"]')!.textContent).toContain('План не выбран');
    expect(container.querySelector('[data-cb="progress-e1rm-empty"]')!.textContent).toContain('Пока нет данных 1ПМ');
    expect(container.querySelector('[data-cb="progress-weight-empty"]')!.textContent).toContain(
      'Пока нет замеров веса',
    );
    expect(container.querySelector('[data-cb="progress-readiness-empty"]')!.textContent).toContain(
      'Чек-ина на сегодня нет',
    );
    expect(container.querySelector('[data-cb="progress-hrv-empty"]')!.textContent).toContain('Пока нет HRV-замеров');
    expect(container.querySelector('[data-cb="progress-acwr-empty"]')!.textContent).toContain(
      'Пока нет данных нагрузки',
    );
    expect(container.querySelectorAll('[data-cb="progress-spark"]')).toHaveLength(0);
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    expect(container.querySelector('[data-cb="progress-back"]')).toBeNull();
    expect(container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('onBack рисует кнопку «Назад» ≥44px и вызывает колбэк', () => {
    const onBack = vi.fn();
    const { container } = render(<CbProgressHub onBack={onBack} />);
    const back = container.querySelector('[data-cb="progress-back"]') as HTMLButtonElement | null;
    expect(back).toBeTruthy();
    expect(back!.style.minHeight).toBe('44px');
    fireEvent.click(back!);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('P1-3 UI · cb-progress-hub: данные из журналов', () => {
  it('план из he_combat_plans_v1 + тренировка в дневнике → adherence и недельные чипы', () => {
    const plan = buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      startDate: '2026-01-05',
    } as any);
    localStorage.setItem('he_combat_plans_v1', JSON.stringify([plan]));
    localStorage.setItem('he_workout_log_v2', JSON.stringify([session('2026-01-05')]));
    const { container } = render(<CbProgressHub todayIso={TODAY} />);
    const summary = container.querySelector('[data-cb="progress-adherence-summary"]');
    expect(summary).toBeTruthy();
    expect(summary!.textContent).toContain('1 из ');
    expect(summary!.textContent).toMatch(/\d+%/);
    expect(container.querySelector('[role="progressbar"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-cb-week]').length).toBe(plan.weeksData.length);
    expect(container.querySelector('[data-cb="progress-adherence-empty"]')).toBeNull();
    expect(container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('e1RM: один замер — без спарклайна и тренда; два замера — линия и тренд', () => {
    localStorage.setItem(
      COMBAT_1RM_KEY,
      JSON.stringify([{ date: '2026-01-05', exerciseId: 'bench_bar', weightKg: 100, reps: 1, source: 'test_week' }]),
    );
    const r1 = render(<CbProgressHub todayIso={TODAY} />);
    const items1 = r1.container.querySelectorAll('[data-cb="progress-e1rm-item"]');
    expect(items1).toHaveLength(1);
    expect(items1[0]!.textContent).toContain(getCombatExerciseInfo('bench_bar').name);
    expect(items1[0]!.querySelector('[data-cb="progress-e1rm-single"]')).toBeTruthy();
    expect(items1[0]!.querySelector('[data-spark="e1rm"]')).toBeNull();
    expect(items1[0]!.querySelector('[data-cb="progress-e1rm-trend"]')!.getAttribute('data-trend')).toBe('none');
    expect(items1[0]!.textContent).toContain('Тренда нет: один замер');
    r1.unmount();

    localStorage.setItem(
      COMBAT_1RM_KEY,
      JSON.stringify([
        { date: '2026-01-05', exerciseId: 'bench_bar', weightKg: 100, reps: 1, source: 'test_week' },
        { date: '2026-01-12', exerciseId: 'bench_bar', weightKg: 102.5, reps: 3, source: 'test_week' },
      ]),
    );
    const r2 = render(<CbProgressHub todayIso={TODAY} />);
    const item = r2.container.querySelector('[data-cb="progress-e1rm-item"]')!;
    expect(item.querySelector('[data-cb="progress-e1rm-single"]')).toBeNull();
    expect(item.querySelector('svg[data-spark="e1rm"]')).toBeTruthy();
    expect(item.querySelector('[data-cb="progress-e1rm-trend"]')!.getAttribute('data-trend')).toBe('up');
    expect(item.querySelector('[data-cb="progress-e1rm-best"]')!.textContent).toContain('113 кг');
    expect(r2.container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('вес: 1 замер — без графика/темпа; ряд + план цели → график, темп, отклонение и совет', () => {
    localStorage.setItem(COMBAT_WIGHINS_KEY, JSON.stringify([{ date: '2026-01-05', weightKg: 82 }]));
    const r1 = render(<CbProgressHub plan={makePlan()} todayIso={TODAY} />);
    expect(r1.container.querySelector('[data-cb="progress-weight-latest"]')!.textContent).toContain('82.0 кг');
    expect(r1.container.querySelector('[data-spark="weight"]')).toBeNull();
    expect(r1.container.querySelector('[data-cb="progress-weight-cut"]')).toBeNull();
    expect(r1.container.querySelector('[data-cb="progress-weight"]')!.textContent).toContain('1 замер');
    r1.unmount();

    localStorage.setItem(
      COMBAT_WIGHINS_KEY,
      JSON.stringify([
        { date: '2026-01-05', weightKg: 82.0 },
        { date: '2026-01-08', weightKg: 81.6 },
        { date: '2026-01-12', weightKg: 81.2 },
        { date: '2026-01-15', weightKg: 80.8 },
      ]),
    );
    const r2 = render(
      <CbProgressHub plan={makePlan({ bodyweight: 82, weightClassLimitKg: 77 })} todayIso="2026-01-16" />,
    );
    const wEl = r2.container.querySelector('[data-cb="progress-weight"]')!;
    expect(wEl.querySelector('svg[data-spark="weight"]')).toBeTruthy();
    expect(wEl.querySelector('[data-cb="progress-weight-cut"]')!.textContent).toContain('Темп сгонки');
    expect(wEl.querySelector('[data-cb="progress-weight-deviation"]')!.getAttribute('data-level')).toBe('behind');
    expect(wEl.querySelector('[data-cb="progress-weight-advice"]')!.getAttribute('data-status')).toBe('too_fast');
    expect(wEl.textContent).toContain('Цель: 77.0 кг');
    expect(wEl.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('готовность: чек-ин на сегодня → вердикт; вчерашний не действует', () => {
    localStorage.setItem(
      COMBAT_READINESS_KEY,
      JSON.stringify({ date: TODAY, sleepHours: 8, soreness010: 0, energy010: 8, stress010: 0 }),
    );
    const r1 = render(<CbProgressHub todayIso={TODAY} />);
    const verdict = r1.container.querySelector('[data-cb="progress-readiness-verdict"]');
    expect(verdict).toBeTruthy();
    expect(verdict!.getAttribute('data-level')).toBe('green');
    expect(verdict!.textContent).toContain('Готовность 100/100');
    r1.unmount();

    const rStale = render(<CbProgressHub todayIso="2026-01-15" />);
    expect(rStale.container.querySelector('[data-cb="progress-readiness-verdict"]')).toBeNull();
    expect(rStale.container.querySelector('[data-cb="progress-readiness-empty"]')!.textContent).toContain(
      'вчерашний не действует',
    );
  });

  it('HRV: 1 замер — «мало данных»; 7 замеров — сводка с оценкой без NaN', () => {
    localStorage.setItem('he_hrv_log', JSON.stringify([60]));
    const r1 = render(<CbProgressHub todayIso={TODAY} />);
    expect(r1.container.querySelector('[data-cb="progress-hrv-insufficient"]')!.textContent).toContain('из 7 замеров');
    expect(r1.container.querySelector('[data-cb="progress-hrv-summary"]')).toBeNull();
    r1.unmount();

    localStorage.setItem('he_hrv_log', JSON.stringify([60, 62, 61, 63, 62, 64, 63]));
    const r7 = render(<CbProgressHub todayIso={TODAY} />);
    const sum = r7.container.querySelector('[data-cb="progress-hrv-summary"]');
    expect(sum).toBeTruthy();
    expect(['optimal', 'caution', 'dangerous']).toContain(sum!.getAttribute('data-grade'));
    expect(sum!.textContent).toContain('мс');
    expect(r7.container.querySelector('[data-cb="progress-hrv"]')!.textContent).toContain('не медицинский прогноз');
    expect(r7.container.textContent || '').not.toMatch(/NaN|undefined|Infinity/);
  });

  it('ACWR: 40 дней sRPE → последняя точка/зона, спарклайн и подпись «ориентир»', () => {
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify(
        Array.from({ length: 40 }, (_, i) => ({ date: isoDay(i), sRPE: i < 20 ? 5 : 8, durationMin: 60 })),
      ),
    );
    const { container } = render(<CbProgressHub todayIso={TODAY} />);
    const latest = container.querySelector('[data-cb="progress-acwr-latest"]');
    expect(latest).toBeTruthy();
    expect(['optimal', 'caution', 'dangerous', 'undertrained']).toContain(latest!.getAttribute('data-zone'));
    expect(container.querySelector('svg[data-spark="acwr"]')).toBeTruthy();
    const acwr = container.querySelector('[data-cb="progress-acwr"]')!;
    expect(acwr.textContent).toContain('ориентир, не прогноз травмы');
    expect(acwr.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('P1-3 UI · cb-progress-hub: события обновляют экран', () => {
  it('he-workout-finished обновляет adherence, he-combat-weighin — вес', () => {
    const { container } = render(<CbProgressHub plan={makePlan()} todayIso={TODAY} />);
    expect(container.querySelector('[data-cb="progress-adherence-empty"]')!.textContent).toContain(
      'Пока нет тренировок',
    );
    localStorage.setItem('he_workout_log_v2', JSON.stringify([session('2026-01-05')]));
    act(() => {
      window.dispatchEvent(new Event('he-workout-finished'));
    });
    expect(container.querySelector('[data-cb="progress-adherence-summary"]')!.textContent).toContain('1 из 5');

    act(() => {
      localStorage.setItem(COMBAT_WIGHINS_KEY, JSON.stringify([{ date: '2026-01-15', weightKg: 80.4 }]));
      window.dispatchEvent(new CustomEvent('he-combat-weighin'));
    });
    expect(container.querySelector('[data-cb="progress-weight-latest"]')!.textContent).toContain('80.4 кг');
  });
});

describe('P1-3 UI · source guards', () => {
  it('новый экран без запрещённых нативных контролов/API; CSS на токенах и ≥44px', () => {
    const src = read('src/ui/screens/combat/cb-progress-hub.tsx');
    for (const banned of [
      '<select',
      'type="checkbox"',
      "type='checkbox'",
      'window.confirm',
      'window.open',
      'a.download',
      'navigator.clipboard',
    ]) {
      expect(src, banned).not.toContain(banned);
    }
    expect(src).toContain('data-cb="progress-hub"');
    expect(src).toContain("import './combat-progress-hub.css'");
    expect(src).toContain('onBack');
    expect(src).toContain('buildCombatProgressHub');
    expect(src).not.toMatch(/Date\.now\s*\(/);

    const css = read('src/ui/screens/combat/combat-progress-hub.css');
    expect(css).toContain('.cb-progress-hub button:focus-visible');
    expect(css).toMatch(/min-height:\s*44px/);
    expect(css).toContain('prefers-reduced-motion');
  });
});
