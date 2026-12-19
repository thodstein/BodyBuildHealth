/**
 * ss-wave21-review-fixes-ui.test.tsx — фикс-раунд волн 19–21 (ТА/стронг UI) по находкам ревью:
 *  - B-8: inline-правка веса в PlanView через реальный Constructor (updateEx) сохраняет план
 *    с buildWarningsStale === true;
 *  - F-5: тоннаж в шапке недели PlanView — силовой (wk.totalTonnage / fallback без event-сетов):
 *    strongman-план с yoke_walk (distanceM/timeCapS) не показывает тоннаж event-сетов; обычно
 *    силовые сеты считаются как раньше; конечное totalTonnage имеет приоритет;
 *  - focus-подписка PlanView перечитывает журнал и зовёт onLogChange (как updated/storage).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-finalize.engine';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const FULL_WM = {
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  snatch: 80,
  cleanJerk: 100,
  overheadPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

function textOf(el: Element | null | undefined): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function baseProps(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}): PlanViewProps {
  return {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 2,
    bodyweight: 82,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: null,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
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
    ...over,
  };
}

function mkEx(id: string, name: string, workSets: any[], over: Record<string, any> = {}): any {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: String(workSets[0]?.reps ?? 1),
    rir: 2,
    weight: workSets.reduce((a, s) => Math.max(a, Number(s.weight) || 0), 0),
    workSets,
    ...over,
  };
}

function mkSession(week: number, day: number, sessionTag: string, exercises: any[]): any {
  return { day, week, sessionTag, character: 'тяж', durationMin: 60, exercises };
}

function makePlan(id: string, mode: 'weightlifting' | 'strongman', weeksData: any[]): StrengthSportPlan {
  return {
    id,
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'pattern-3',
    weeksData,
    workMax: { ...FULL_WM },
    rationale: [],
    inputSnapshot: {
      mode,
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 2,
      workMax: { ...FULL_WM },
      sex: 'male',
    },
  } as any;
}

/** Стронг-план для проверки тоннажа шапки недели. */
function makeTonnagePlan(): StrengthSportPlan {
  const weeksData = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        mkSession(1, 1, 'event_day', [
          // 2 сета × 250 кг × 1: старый сырой расчёт дал бы 500 кг → «1т», силовой тоннаж = 0.
          mkEx(
            'yoke_walk',
            'Йок-прогулка',
            [
              { weight: 250, reps: 1, rir: 2, pct: 0, distanceM: 40, timeCapS: 60 },
              { weight: 250, reps: 1, rir: 2, pct: 0, distanceM: 40, timeCapS: 60 },
            ],
            { group: 'strongman', pattern: 'carry' },
          ),
        ]),
      ],
    },
    {
      week: 2,
      phase: 'accumulation',
      deload: false,
      sessions: [
        mkSession(2, 1, 'strength_day', [
          // Обычные силовые сеты: 2 × 100 × 5 = 1000 кг → «1т» (как раньше).
          mkEx('back_squat', 'Присед', [
            { weight: 100, reps: 5, rir: 2, pct: 80 },
            { weight: 100, reps: 5, rir: 2, pct: 80 },
          ]),
        ]),
      ],
    },
    {
      week: 3,
      phase: 'accumulation',
      deload: false,
      // Явное конечное totalTonnage имеет приоритет (5000 кг → «5т»), а не сырой пересчёт 1000 кг.
      totalTonnage: 5000,
      sessions: [
        mkSession(3, 1, 'strength_day', [
          mkEx('back_squat', 'Присед W3', [
            { weight: 100, reps: 5, rir: 2, pct: 80 },
            { weight: 100, reps: 5, rir: 2, pct: 80 },
          ]),
        ]),
      ],
    },
  ];
  return makePlan('p-w21-review-tonnage', 'strongman', weeksData);
}

function makeWlPlan(id = 'p-w21-review-focus'): StrengthSportPlan {
  const weeksData = [1, 2].map((n) => ({
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [
      mkSession(n, 1, 'strength_day', [
        mkEx('back_squat', `Присед W${n}`, [{ weight: 100 + (n - 1) * 10, reps: 3, rir: 2, pct: 80 }]),
      ]),
      mkSession(n, 2, 'snatch_day', [mkEx('snatch', `Рывок W${n}`, [{ weight: 70, reps: 2, rir: 2, pct: 80 }])]),
    ],
  }));
  return makePlan(id, 'weightlifting', weeksData);
}

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

// ───────────────────────────── B-8: inline-правка → stale ─────────────────────────────

describe('Волна 21 (B-8): inline-правка веса в PlanView (Constructor) → buildWarningsStale', () => {
  it('изменение веса упражнения в PlanView сохраняет план с buildWarningsStale === true', async () => {
    const built = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      startDate: '2027-01-04',
      bodyweight: 80,
      sex: 'male',
      workMax: { ...FULL_WM },
    } as any) as any;
    const finalized = finalizeStrengthSportPlan(built) as any;
    const initialPlan = { ...finalized, id: 'p-w21-review-ui-edit' } as StrengthSportPlan;
    expect(saveStrengthSportPlan(initialPlan)).toBe(true);
    localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));

    const { container } = render(<StrengthSportConstructor />);
    const input = await waitFor(
      () => {
        const el = container.querySelector(
          '[data-ss="exercise"] input[aria-label^="Вес: "]',
        ) as HTMLInputElement | null;
        expect(el).toBeTruthy();
        return el!;
      },
      { timeout: 12000 },
    );
    expect(loadStrengthSportPlan()?.buildWarningsStale).toBeUndefined();
    const beforeJson = JSON.stringify(loadStrengthSportPlan()?.weeksData);

    const oldValue = Number(input.value || 0);
    const nextValue = oldValue > 450 ? oldValue - 5 : oldValue + 5;
    fireEvent.change(input, { target: { value: String(nextValue) } });

    await waitFor(
      () => {
        const saved = loadStrengthSportPlan();
        expect(saved?.buildWarningsStale).toBe(true);
        expect(JSON.stringify(saved?.weeksData)).not.toBe(beforeJson);
      },
      { timeout: 8000 },
    );
  }, 30000);
});

// ───────────────────────────── F-5: тоннаж шапки недели без event-сетов ─────────────────────────────

describe('Волна 21 (F-5): тоннаж шапки недели PlanView без event-сетов', () => {
  it('yoke_walk (distanceM/timeCapS) не даёт тоннаж; обычные силовые сеты считаются как раньше; totalTonnage приоритетен', () => {
    const plan = makeTonnagePlan();
    const beforeJson = JSON.stringify(plan);
    const { container } = render(<StrengthSportPlanView {...baseProps(plan)} />);
    const weekButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="week"] > button'));
    expect(weekButtons).toHaveLength(3);

    const w1 = textOf(weekButtons[0]);
    expect(w1).toContain('· 0т');
    expect(w1).not.toContain('1т');

    const w2 = textOf(weekButtons[1]);
    expect(w2).toContain('· 1т');

    const w3 = textOf(weekButtons[2]);
    expect(w3).toContain('· 5т');

    expect(JSON.stringify(plan)).toBe(beforeJson);
  });
});

// ───────────────────────────── focus: перечитать журнал + onLogChange ─────────────────────────────

describe('Волна 21: PlanView focus перечитывает журнал и зовёт onLogChange', () => {
  function sessionLog(planId: string, over: Record<string, any> = {}): SSessionSetLog {
    return {
      id: `${planId}|2026-12-15|w1|d1|back_squat|s0`,
      planId,
      date: '2026-12-15',
      week: 1,
      day: 1,
      sessionTag: 'strength_day',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 3,
      actualWeightKg: 100,
      actualReps: 3,
      missedReps: 0,
      made: true,
      ts: 1_800_000_000_000,
      ...over,
    };
  }

  it('focus при новом логе в localStorage → журнал перечитан (лог-прогресс/replan-run) и onLogChange вызван', async () => {
    const plan = makeWlPlan('p-w21-review-focus-event');
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSportPlanView {...baseProps(plan, { onLogChange })} />);
    const logProgressText = () => textOf(container.querySelector('[data-ss="log-progress"]'));
    const replanBtn = () => container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(logProgressText()).toContain('журнал пуст');
    expect(replanBtn().disabled).toBe(true);

    // Запись в localStorage без события состояние не меняет.
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([sessionLog(plan.id)]));
    expect(replanBtn().disabled).toBe(true);
    expect(onLogChange).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(replanBtn().disabled).toBe(false));
    expect(logProgressText()).not.toContain('журнал пуст');
    expect(onLogChange).toHaveBeenCalledTimes(1);
  });
});
