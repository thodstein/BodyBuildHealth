/**
 * ss-wave19-planview-fixes.test.tsx — волна 19 (ТА/стронг UI, PlanView/Calendar):
 *  - B-11: canReplanRemainder считает фактические недели weeksData, а не устаревший plan.weeks;
 *  - B-20: duplicate-week disabled на 16 неделях с причиной «Лимит плана — 16 недель»;
 *    14→15 и 15→16 активны, на 16 клик не вызывает duplicateWeekInPlan;
 *  - B-21: «Показать все (N)»/«Свернуть» для plan-build-warnings и plan-validation,
 *    прежние 6 + «ещё K» в свёрнутом виде, сброс раскрытия при смене plan.id;
 *  - B-28: календарь/напоминания/ICS после duplicateWeekInPlan отражают новую неделю.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthCalendarCard } from '../StrengthCalendarCard';
import {
  buildStrengthSportPlan,
  validateStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { duplicateWeekInPlan } from '../../../../engines/strength-sport/strength-sport-plan-edit.engine';
import { buildStrengthIcs } from '../../../../engines/strength-sport/strength-sport-export';
import { buildSSReminderPlan } from '../../../../engines/strength-sport/strength-sport-reminders.engine';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WORK_MAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function textOf(el: Element | null): string {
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
    expandedWeek: 0,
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

function renderView(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}) {
  return render(<StrengthSportPlanView {...baseProps(plan, over)} />);
}

function renderHarness(initial: StrengthSportPlan, opts: { expandedWeek?: number | null } = {}) {
  const control = {
    reject: false,
    calls: [] as StrengthSportPlan[],
    current: initial,
    msg: '',
    toggleCalls: [] as Array<number | null>,
    setPlan: (_p: StrengthSportPlan) => {},
  };
  function Harness() {
    const [plan, setPlanState] = React.useState<StrengthSportPlan>(initial);
    const [msg, setMsgState] = React.useState('');
    const [expanded, setExpanded] = React.useState<number | null>(
      opts.expandedWeek === undefined ? 0 : opts.expandedWeek,
    );
    control.current = plan;
    control.msg = msg;
    control.setPlan = (p: StrengthSportPlan) => setPlanState(p);
    const props = baseProps(plan, {
      expandedWeek: expanded,
      onToggleWeek: (w) => {
        control.toggleCalls.push(w);
        setExpanded(w);
      },
      msg,
      setMsg: setMsgState,
      onUpdatePlan: (next: StrengthSportPlan) => {
        control.calls.push(next);
        if (control.reject) return false;
        setPlanState(next);
        return true;
      },
    });
    return <StrengthSportPlanView {...props} />;
  }
  const view = render(<Harness />);
  return { ...view, control };
}

function makeBuiltPlan(id: string, weeks: number): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WORK_MAX },
  } as any) as StrengthSportPlan;
  return { ...built, id };
}

/** Валидные записи журнала за неделю плана: факт = план × weightScale. */
function logsForPlanWeek(plan: StrengthSportPlan, weekNo: number, weightScale = 1): SSessionSetLog[] {
  const out: SSessionSetLog[] = [];
  const wk = plan.weeksData.find((w) => Number(w.week) === weekNo);
  if (!wk) return out;
  let seq = 0;
  for (const sess of wk.sessions) {
    for (const ex of sess.exercises) {
      ex.workSets.forEach((ws, setIndex) => {
        const targetWeightKg = Number(ws.weight) || 0;
        const targetReps = Number(ws.reps) || 0;
        const actualWeightKg = targetWeightKg > 0 ? targetWeightKg * weightScale : targetWeightKg;
        out.push({
          id: `${plan.id}|w${weekNo}|d${sess.day}|${ex.id}|s${setIndex}`,
          planId: plan.id,
          date: '2026-01-05',
          week: weekNo,
          day: sess.day,
          sessionTag: sess.sessionTag,
          exerciseId: ex.id,
          exerciseName: ex.name,
          setIndex,
          targetWeightKg,
          targetReps,
          actualWeightKg,
          actualReps: targetReps,
          missedReps: 0,
          made: true,
          ts: 1000 + seq,
        });
        seq += 1;
      });
    }
  }
  return out;
}

/** Компактный план из N недель по одной сессии/упражнению — для границ лимита 16 недель. */
function makeWeeksPlan(id: string, count: number): StrengthSportPlan {
  const baseWeek: any = {
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        day: 1,
        week: 1,
        sessionTag: 'strength_day',
        character: 'тяж',
        durationMin: 60,
        exercises: [
          {
            id: 'back_squat',
            name: 'Присед со штангой',
            group: 'legs',
            pattern: 'squat',
            role: 'primary',
            character: 'тяж',
            sets: 1,
            reps: '3',
            rir: 2,
            weight: 120,
            workSets: [{ weight: 120, reps: 3, pct: 80, rir: 2 }],
          },
        ],
      },
    ],
  };
  const weeksData = Array.from({ length: count }, (_, i) => {
    const wk = JSON.parse(JSON.stringify(baseWeek));
    wk.week = i + 1;
    wk.sessions[0].week = i + 1;
    wk.sessions[0].exercises[0].name = `Присед W${i + 1}`;
    return wk;
  });
  return {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: count,
    patternId: 'test',
    weeksData,
    workMax: { ...WORK_MAX },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: count,
      daysPerWeek: 1,
      equipment: ['barbell'],
      workMax: { ...WORK_MAX },
    },
  } as any;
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

describe('Волна 19 (B-11): canReplanRemainder по фактическим неделям weeksData', () => {
  it('3 недели в weeksData + устаревший plan.weeks=1 + логи → replan-run активна и пересобирает', async () => {
    const base = makeBuiltPlan('p-w19-replan-stale', 3);
    const plan: StrengthSportPlan = { ...base, weeks: 1 };
    expect(plan.weeksData).toHaveLength(3);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logsForPlanWeek(plan, 1, 1.1)));

    const { container, control } = renderHarness(plan);
    const btn = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
    expect(btn.style.cursor).toBe('pointer');
    expect(btn.getAttribute('title')).toBeNull();

    fireEvent.click(btn);
    expect(control.calls).toHaveLength(1);
    await waitFor(() => expect(control.msg).toContain('♻ Остаток пересобран: нед'));
  });

  it('1 неделя в weeksData + устаревший plan.weeks=5 + логи → replan-run disabled «Нужно минимум 2 недели»', () => {
    const base = makeBuiltPlan('p-w19-replan-one', 3);
    const plan: StrengthSportPlan = {
      ...base,
      weeks: 5,
      weeksData: [base.weeksData[0]],
    };
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logsForPlanWeek(plan, 1, 1.1)));

    const { container } = renderView(plan);
    const btn = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.style.opacity).toBe('0.45');
    expect(btn.style.cursor).toBe('not-allowed');
    expect(btn.getAttribute('title')).toBe('Нужно минимум 2 недели');
  });
});

describe('Волна 19 (B-20): duplicate-week и лимит 16 недель', () => {
  it('14 недель → дубль недели даёт 15 (кнопка активна)', () => {
    const plan = makeWeeksPlan('p-w19-dup-14', 14);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const btn = container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('title')).toBeNull();

    fireEvent.click(btn);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeks).toBe(15);
    expect(next.weeksData.map((w) => w.week)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(control.toggleCalls).toContain(1);
  });

  it('15 недель → дубль недели даёт 16, кнопка ещё активна', () => {
    const plan = makeWeeksPlan('p-w19-dup-15', 15);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const btn = container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(btn.getAttribute('title')).toBeNull();

    fireEvent.click(btn);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeks).toBe(16);
    expect(next.weeksData.map((w) => w.week)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it('16 недель → duplicate-week disabled с причиной «Лимит плана — 16 недель», клик не дублирует', () => {
    const plan = makeWeeksPlan('p-w19-dup-16', 16);
    const { container, control } = renderHarness(plan, { expandedWeek: 15 });
    const btn = container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('type')).toBe('button');
    expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btn.getAttribute('aria-label')).toBe('Дублировать неделю 16');
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.getAttribute('title')).toBe('Лимит плана — 16 недель');
    expect(btn.style.opacity).toBe('0.45');
    expect(btn.style.cursor).toBe('not-allowed');

    fireEvent.click(btn);
    expect(control.calls).toHaveLength(0);
    expect(control.current).toBe(plan);
    expect(control.msg).not.toContain('Неделя продублирована');
  });
});

describe('Волна 19 (B-21): «Показать все» для plan-build-warnings и plan-validation', () => {
  it('plan-validation: 6 + «ещё K» по умолчанию, раскрытие всех пунктов и сворачивание', () => {
    const plan = makeBuiltPlan('p-w19-val-many', 3);
    const exs = plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
    expect(exs.length).toBeGreaterThanOrEqual(9);
    for (const ex of exs.slice(0, 9)) ex.sets = (Number(ex.sets) || 0) + 1;
    const live = validateStrengthSportPlan(plan);
    expect(live.errors.length).toBeGreaterThanOrEqual(9);
    const total = live.errors.length + live.warnings.length;
    expect(total).toBeGreaterThan(6);

    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="plan-validation"]') as HTMLElement;
    expect(block).toBeTruthy();
    const toggle = block.querySelector('[data-ss="plan-validation-toggle"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('type')).toBe('button');
    expect(parseFloat(toggle.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe(`Показать все (${total})`);
    expect(textOf(toggle)).toBe(`Показать все (${total})`);
    expect(block.querySelectorAll('[data-validation-kind]')).toHaveLength(6);
    expect(textOf(block.querySelector('[data-ss="plan-validation-more"]'))).toBe(`ещё ${total - 6}`);
    expect(textOf(block)).not.toContain(live.errors[6]);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Свернуть');
    expect(textOf(toggle)).toBe('Свернуть');
    const expandedRows = Array.from(block.querySelectorAll<HTMLElement>('[data-validation-kind]'));
    expect(expandedRows).toHaveLength(total);
    expect(expandedRows[0].getAttribute('data-validation-kind')).toBe('error');
    expect(expandedRows[6].textContent || '').toContain(live.errors[6]);
    expect(block.querySelector('[data-ss="plan-validation-more"]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe(`Показать все (${total})`);
    expect(textOf(toggle)).toBe(`Показать все (${total})`);
    expect(block.querySelectorAll('[data-validation-kind]')).toHaveLength(6);
    expect(textOf(block.querySelector('[data-ss="plan-validation-more"]'))).toBe(`ещё ${total - 6}`);
  });

  it('plan-build-warnings: 6 + «ещё K» по умолчанию, раскрытие всех пунктов и сворачивание', () => {
    const plan = makeBuiltPlan('p-w19-bw-many', 3);
    plan.buildWarnings = Array.from({ length: 8 }, (_, i) => `сборочное предупреждение ${i + 1}`);
    expect(validateStrengthSportPlan(plan).errors).toEqual([]);

    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="plan-build-warnings"]') as HTMLElement;
    expect(block).toBeTruthy();
    const toggle = block.querySelector('[data-ss="plan-build-warnings-toggle"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('type')).toBe('button');
    expect(parseFloat(toggle.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Показать все (8)');
    expect(textOf(toggle)).toBe('Показать все (8)');
    const collapsedRows = Array.from(block.querySelectorAll('[data-build-warning]')).map((el) => textOf(el));
    expect(collapsedRows).toHaveLength(6);
    expect(collapsedRows[5]).toContain('сборочное предупреждение 6');
    expect(textOf(block.querySelector('[data-ss="plan-build-warnings-more"]'))).toBe('ещё 2');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Свернуть');
    expect(textOf(toggle)).toBe('Свернуть');
    const expandedRows = Array.from(block.querySelectorAll('[data-build-warning]')).map((el) => textOf(el));
    expect(expandedRows).toHaveLength(8);
    expect(expandedRows[6]).toContain('сборочное предупреждение 7');
    expect(expandedRows[7]).toContain('сборочное предупреждение 8');
    expect(block.querySelector('[data-ss="plan-build-warnings-more"]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(block.querySelectorAll('[data-build-warning]')).toHaveLength(6);
    expect(textOf(block.querySelector('[data-ss="plan-build-warnings-more"]'))).toBe('ещё 2');
  });

  it('смена plan.id сбрасывает раскрытие обоих блоков', async () => {
    const plan = makeBuiltPlan('p-w19-reset-a', 3);
    const exs = plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
    for (const ex of exs.slice(0, 9)) ex.sets = (Number(ex.sets) || 0) + 1;
    plan.buildWarnings = Array.from({ length: 8 }, (_, i) => `сборочное предупреждение ${i + 1}`);

    const { container, control } = renderHarness(plan);
    const valToggle = container.querySelector('[data-ss="plan-validation-toggle"]') as HTMLButtonElement;
    const bwToggle = container.querySelector('[data-ss="plan-build-warnings-toggle"]') as HTMLButtonElement;
    expect(valToggle).toBeTruthy();
    expect(bwToggle).toBeTruthy();
    fireEvent.click(valToggle);
    fireEvent.click(bwToggle);
    expect(valToggle.getAttribute('aria-expanded')).toBe('true');
    expect(bwToggle.getAttribute('aria-expanded')).toBe('true');

    act(() => {
      control.setPlan({ ...control.current, id: 'p-w19-reset-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="plan-validation-toggle"]')).toBeTruthy());
    const valAfter = container.querySelector('[data-ss="plan-validation-toggle"]') as HTMLButtonElement;
    const bwAfter = container.querySelector('[data-ss="plan-build-warnings-toggle"]') as HTMLButtonElement;
    await waitFor(() => expect(valAfter.getAttribute('aria-expanded')).toBe('false'));
    expect(bwAfter.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelectorAll('[data-validation-kind]')).toHaveLength(6);
    expect(container.querySelectorAll('[data-build-warning]')).toHaveLength(6);
  });
});

describe('Волна 19 (B-28): календарь/напоминания/ICS после дублирования недели', () => {
  it('4 недели → duplicateWeekInPlan → 5 недель: календарь показывает неделю 5 с новыми датами, напоминания/ICS согласованы', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      startDate: '2027-01-04',
      workMax: { ...WORK_MAX },
    } as any) as StrengthSportPlan;
    const res = duplicateWeekInPlan(plan, { week: 4 });
    expect(res.ok).toBe(true);
    const next = res.plan as StrengthSportPlan;
    expect(next.weeks).toBe(5);
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4, 5]);
    const totalSessions = next.weeksData.reduce((sum, wk) => sum + wk.sessions.length, 0);

    const { container } = render(<StrengthCalendarCard plan={next} />);
    // Свёрнутая карточка показывает summary по фактическим неделям weeksData (5), а не plan.weeks-фолбэк.
    expect(container.textContent).toContain(`5 нед · ${totalSessions} сессий`);
    const head = container.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
    expect(head).toBeTruthy();
    fireEvent.click(head!);
    const weekEls = Array.from(container.querySelectorAll<HTMLElement>('[data-calendar-week]'));
    expect(weekEls.map((el) => el.getAttribute('data-calendar-week'))).toEqual(['1', '2', '3', '4', '5']);
    const week5 = container.querySelector('[data-calendar-week="5"]') as HTMLElement;
    expect(week5).toBeTruthy();
    expect(week5.textContent || '').toContain('Неделя 5');
    const week5Sessions = Array.from(week5.querySelectorAll<HTMLElement>('[data-calendar-session]'));
    expect(week5Sessions.length).toBe(next.weeksData[4].sessions.length);
    expect(week5Sessions.length).toBeGreaterThan(0);
    const week4Dates = Array.from(
      container.querySelectorAll<HTMLElement>('[data-calendar-week="4"] [data-calendar-session]'),
    ).map((el) => el.getAttribute('data-session-date') || '');
    const week5Dates = week5Sessions.map((el) => el.getAttribute('data-session-date') || '');
    for (const d of week5Dates) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const maxDate4 = week4Dates.slice().sort().pop() || '';
    const maxDate5 = week5Dates.slice().sort().pop() || '';
    expect(maxDate5 > maxDate4).toBe(true);

    // Напоминания и ICS (существующие функции) читают weeksData и не падают на новой неделе.
    const ics = buildStrengthIcs(next, undefined, new Date('2026-12-01T00:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toMatch(/SUMMARY:weightlifting Н5 /);
    expect((ics.match(/BEGIN:VEVENT/g) || []).length).toBe(totalSessions);
    const reminders = buildSSReminderPlan(next, { now: new Date(2026, 11, 1), horizonDays: 90 });
    expect(reminders.length).toBeGreaterThan(0);
    expect(reminders.some((r) => r.body.includes('Неделя 5'))).toBe(true);
  });
});
