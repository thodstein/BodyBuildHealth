/**
 * ss-wave21-supersets-ui.test.tsx — волна 21 (F-7): суперсеты в UI ТА/стронга.
 *  - PlanView: кнопка superset-toggle в ex-actions (type=button, aria-label, 44px) —
 *    клик связывает упражнение со следующим (оба sg1, commit), бейджи superset-badge
 *    «⛓ Суперсет A» + aria-label на обоих; повторный клик разъединяет и снимает бейджи;
 *    у последнего упражнения без группы кнопка disabled с title; undo; отказ квоты
 *    (pendingBeforeRef очищен, undo не включается); дубль exerciseId — вторая карточка
 *    связывает именно своё вхождение (occurrence); 390px-safe flex-wrap; «Копировать
 *    неделю» не сломан и помечает упражнения группы; badge не интерактивный;
 *  - Runner: бейдж superset-badge у упражнений группы (A) и отсутствие вне группы;
 *    aria-label; сетка заголовка flex-wrap; отдых/таймер не меняются.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const copyTextMock = vi.hoisted(() => vi.fn());
vi.mock('../clipboard', () => ({ copyText: copyTextMock }));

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

function renderHarness(
  initial: StrengthSportPlan,
  opts: { expandedWeek?: number | null; spies?: Partial<PlanViewProps> } = {},
) {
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
      ...(opts.spies || {}),
    });
    return <StrengthSportPlanView {...props} />;
  }
  const view = render(<Harness />);
  return { ...view, control };
}

function mkEx(id: string, name: string, weight = 100, over: Record<string, any> = {}) {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: 1,
    reps: '5',
    rir: 2,
    weight,
    workSets: [{ weight, reps: 5, pct: 80, rir: 2, restSeconds: 120 }],
    ...over,
  };
}

function mkSession(week: number, day: number, sessionTag: string, exercises: any[]): any {
  return { day, week, sessionTag, character: 'тяж', durationMin: 60, exercises };
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** 2 недели; день 1 недели 1 — переданные упражнения (по умолчанию 3 без групп), день 2 — одно. */
function makePlan(id = 'p-w21-super-ui', day1Exercises?: any[], opts: { weeks?: number } = {}): StrengthSportPlan {
  const weekCount = opts.weeks ?? 2;
  const defaultDay1 = [mkEx('back_squat', 'Присед'), mkEx('snatch', 'Рывок'), mkEx('deadlift', 'Тяга')];
  const day1 = day1Exercises ?? defaultDay1;
  const weeksData = Array.from({ length: weekCount }, (_, i) => {
    const n = i + 1;
    const d1 =
      n === 1
        ? cloneJson(day1)
        : [mkEx('back_squat', `Присед W${n}`, 100 + i * 10), mkEx('snatch', `Рывок W${n}`, 60 + i * 5)];
    return {
      week: n,
      phase: n === 1 ? 'accumulation' : 'intensification',
      deload: false,
      sessions: [
        mkSession(n, 1, 'snatch_day', d1),
        mkSession(n, 2, 'strength_day', [mkEx('clean_and_jerk', `Толчок W${n}`, 80 + i * 5)]),
      ],
    };
  });
  return {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test',
    weeksData,
    workMax: { ...WORK_MAX },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 2,
      equipment: ['barbell'],
      sex: 'male',
      workMax: { ...WORK_MAX },
    },
  } as any;
}

function cards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-ss="exercise"]'));
}

function toggleBtn(card: HTMLElement): HTMLButtonElement {
  return card.querySelector('[data-ss="superset-toggle"]') as HTMLButtonElement;
}

function badges(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-ss="superset-badge"]'));
}

beforeEach(() => {
  copyTextMock.mockReset();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  copyTextMock.mockReset();
  localStorage.clear();
});

describe('Волна 21 (F-7): PlanView — суперсет toggle и бейджи', () => {
  it('ссылка на следующее: оба sg1, бейджи «Суперсет A» с aria-label, последний disabled с title; undo', async () => {
    const plan = makePlan('p-w21-super-link');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const cards0 = cards(container);
    expect(cards0.length).toBe(4); // день 1: 3 упражнения + день 2: 1
    expect(badges(container)).toHaveLength(0);

    const btn = toggleBtn(cards0[0]);
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('type')).toBe('button');
    expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btn.getAttribute('aria-label')).toBe('Связать с следующим упражнением в суперсете');
    expect(btn.disabled).toBe(false);
    expect(textOf(btn)).toContain('В суперсет');
    // Последнее упражнение дня 1 без группы — disabled + причина.
    const lastBtn0 = toggleBtn(cards0[2]);
    expect(lastBtn0.disabled).toBe(true);
    expect(lastBtn0.getAttribute('title')).toBe('Нет следующего упражнения для суперсета');
    expect(lastBtn0.getAttribute('aria-disabled')).toBe('true');

    fireEvent.click(btn);
    expect(control.calls).toHaveLength(1);
    const linked = control.calls[0];
    const day1Ex = linked.weeksData[0].sessions[0].exercises;
    expect(day1Ex[0].supersetGroup).toBe('sg1');
    expect(day1Ex[1].supersetGroup).toBe('sg1');
    expect(day1Ex[2].supersetGroup).toBeUndefined();
    await waitFor(() => expect(control.msg).toContain('Суперсет: связано'));

    const badges1 = badges(container);
    expect(badges1).toHaveLength(2);
    for (const b of badges1) {
      expect(textOf(b)).toBe('⛓ Суперсет A');
      expect(b.getAttribute('aria-label')).toBe('Упражнение в суперсете A');
      // Бейдж не интерактивный (span), карточка 390px-safe: ряд бейджей с flex-wrap.
      expect(b.tagName).toBe('SPAN');
      expect((b.parentElement as HTMLElement).style.flexWrap).toBe('wrap');
    }
    expect(cards(container)[0].querySelector('[data-ss="superset-badge"]')).toBeTruthy();
    expect(cards(container)[1].querySelector('[data-ss="superset-badge"]')).toBeTruthy();
    expect(cards(container)[2].querySelector('[data-ss="superset-badge"]')).toBeNull();

    // Кнопка на первой карточке теперь «Разъединить»; на второй (в группе) — тоже.
    const firstAfter = toggleBtn(cards(container)[0]);
    expect(firstAfter.getAttribute('aria-label')).toBe('Убрать упражнение из суперсета');
    expect(textOf(firstAfter)).toContain('Разъединить');
    expect(firstAfter.disabled).toBe(false);
    const secondAfter = toggleBtn(cards(container)[1]);
    expect(secondAfter.getAttribute('aria-label')).toBe('Убрать упражнение из суперсета');

    // Undo возвращает план без групп и снимает бейджи.
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    fireEvent.click(undoBtn);
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].supersetGroup).toBeUndefined());
    expect(badges(container)).toHaveLength(0);
  });

  it('повторный клик по упражнению в группе разъединяет (unlink), группа из 2 снимается у обоих', async () => {
    const plan = makePlan('p-w21-super-unlink');
    plan.weeksData[0].sessions[0].exercises[0].supersetGroup = 'sg1';
    plan.weeksData[0].sessions[0].exercises[1].supersetGroup = 'sg1';
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    expect(badges(container)).toHaveLength(2);

    const btn = toggleBtn(cards(container)[0]);
    expect(btn.getAttribute('aria-label')).toBe('Убрать упражнение из суперсета');
    expect(textOf(btn)).toContain('Разъединить');
    fireEvent.click(btn);
    expect(control.calls).toHaveLength(1);
    const nextEx = control.calls[0].weeksData[0].sessions[0].exercises;
    expect('supersetGroup' in nextEx[0]).toBe(false);
    expect('supersetGroup' in nextEx[1]).toBe(false);
    expect(nextEx[0].supersetGroup).toBeUndefined();
    expect(nextEx[1].supersetGroup).toBeUndefined();
    await waitFor(() => expect(control.msg).toContain('Суперсет: разъединено'));
    expect(badges(container)).toHaveLength(0);
  });

  it('отказ квоты: сообщение, план не меняется, pendingBeforeRef очищен (undo не включается после внешней правки)', async () => {
    const plan = makePlan('p-w21-super-quota');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    control.reject = true;
    fireEvent.click(toggleBtn(cards(container)[0]));
    expect(control.calls).toHaveLength(1);
    expect(control.current).toBe(plan);
    await waitFor(() => expect(control.msg).toContain('Суперсет не сохранён (квота)'));

    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
    act(() => {
      control.setPlan({ ...control.current, rationale: ['внешняя правка'] });
    });
    expect(undoBtn.disabled).toBe(true);
  });

  it('дубль exerciseId: кнопка на второй карточке связывает именно её вхождение (occurrence)', () => {
    const plan = makePlan('p-w21-super-dup', [
      mkEx('snatch', 'Рывок A'),
      mkEx('back_squat', 'Присед'),
      mkEx('snatch', 'Рывок B'),
      mkEx('deadlift', 'Тяга'),
    ]);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const cards0 = cards(container);
    // Вторая карточка с id snatch — индекс 2; следующее за ней — deadlift (индекс 3).
    fireEvent.click(toggleBtn(cards0[2]));
    expect(control.calls).toHaveLength(1);
    const exs = control.calls[0].weeksData[0].sessions[0].exercises;
    expect(exs[0].supersetGroup).toBeUndefined();
    expect(exs[1].supersetGroup).toBeUndefined();
    expect(exs[2].supersetGroup).toBe('sg1');
    expect(exs[3].supersetGroup).toBe('sg1');

    expect(badges(container)).toHaveLength(2);
    expect(cards(container)[0].querySelector('[data-ss="superset-badge"]')).toBeNull();
    expect(cards(container)[1].querySelector('[data-ss="superset-badge"]')).toBeNull();
    expect(cards(container)[2].querySelector('[data-ss="superset-badge"]')).toBeTruthy();
    expect(cards(container)[3].querySelector('[data-ss="superset-badge"]')).toBeTruthy();
  });

  it('«Копировать неделю» не сломан: текст копии помечает упражнения группы «⛓ суперсет A»', async () => {
    const plan = makePlan('p-w21-super-copyweek');
    plan.weeksData[0].sessions[0].exercises[0].supersetGroup = 'sg1';
    plan.weeksData[0].sessions[0].exercises[1].supersetGroup = 'sg1';
    copyTextMock.mockResolvedValueOnce(true);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const weekCopy = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Копировать неделю'),
    ) as HTMLButtonElement;
    expect(weekCopy).toBeTruthy();
    expect(weekCopy.getAttribute('type')).toBe('button');
    fireEvent.click(weekCopy);
    await waitFor(() => expect(copyTextMock).toHaveBeenCalledTimes(1));
    const copied = String(copyTextMock.mock.calls[0][0]);
    expect(copied).toContain('⛓ суперсет A: Присед');
    expect(copied).toContain('⛓ суперсет A: Рывок');
    expect(copied).not.toContain('⛓ суперсет A: Тяга');
    await waitFor(() => expect(control.msg).toContain('Неделя 1 скопирована'));
  });
});

describe('Волна 21 (F-7): Runner — бейдж суперсета', () => {
  it('superset-badge отображается у упражнений группы A с aria-label, вне группы — нет; заголовок flex-wrap', () => {
    const plan = makePlan('p-w21-super-runner');
    plan.weeksData[0].sessions[0].exercises[0].supersetGroup = 'sg1';
    plan.weeksData[0].sessions[0].exercises[1].supersetGroup = 'sg1';
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    const cardEls = cards(container);
    expect(cardEls.length).toBe(3);
    const badges1 = badges(container);
    expect(badges1).toHaveLength(2);
    for (const b of badges1) {
      expect(textOf(b)).toBe('⛓ Суперсет A');
      expect(b.getAttribute('aria-label')).toBe('Упражнение в суперсете A');
      expect(b.tagName).toBe('SPAN');
    }
    const cardByExId = (id: string) => cardEls.find((c) => c.getAttribute('data-exercise-id') === id) as HTMLElement;
    expect(cardByExId('back_squat').querySelector('[data-ss="superset-badge"]')).toBeTruthy();
    expect(cardByExId('snatch').querySelector('[data-ss="superset-badge"]')).toBeTruthy();
    expect(cardByExId('deadlift').querySelector('[data-ss="superset-badge"]')).toBeNull();

    // Бейдж живёт в flex-wrap контейнере рядом с именем (390px-safe).
    const badge = cardByExId('back_squat').querySelector('[data-ss="superset-badge"]') as HTMLElement;
    const nameRow = badge.parentElement as HTMLElement;
    expect(nameRow.style.flexWrap).toBe('wrap');
    expect(nameRow.textContent).toContain('Присед');
  });
});
