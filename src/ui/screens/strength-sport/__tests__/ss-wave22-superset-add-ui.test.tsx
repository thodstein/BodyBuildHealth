/**
 * ss-wave22-superset-add-ui.test.tsx — волна 22 (F-7): расширение суперсета до 3+ через UI.
 *  - кнопка superset-add-next рендерится только у упражнения в группе; type=button,
 *    aria-label, minHeight ≥44; у не-группы кнопки нет;
 *  - 3 упражнения без групп → superset-toggle у A создаёт A,B (sg1); add-next у B активна →
 *    клик → C добавлен в sg1 (все 3 sg1, бейджи «Суперсет A» у всех трёх, commit/undo);
 *  - у C (последний в группе) add-next disabled «Нет следующего упражнения»;
 *    у A (следующее уже в группе) disabled «Следующее уже в суперсете»;
 *  - следующий в другом суперсете → disabled с причиной; группа из 4 → disabled «максимум 4»;
 *  - дубль exerciseId (occurrence): add-next на второй карточке добавляет следующее в sg1;
 *  - superset-toggle по-прежнему разъединяет.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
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

function renderHarness(initial: StrengthSportPlan, opts: { expandedWeek?: number | null } = {}) {
  const control = {
    reject: false,
    calls: [] as StrengthSportPlan[],
    current: initial,
    msg: '',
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
      onToggleWeek: (w) => setExpanded(w),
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

/** Неделя 1 день 1 — переданные упражнения; день 2 — одно упражнение. */
function makePlan(id: string, day1Exercises: any[]): StrengthSportPlan {
  const day1 = cloneJson(day1Exercises);
  const weeksData = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        mkSession(1, 1, 'snatch_day', day1),
        mkSession(1, 2, 'strength_day', [mkEx('clean_and_jerk', 'Толчок', 90)]),
      ],
    },
  ];
  return {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData,
    workMax: { ...WORK_MAX },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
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

function addBtn(card: HTMLElement): HTMLButtonElement | null {
  return card.querySelector('[data-ss="superset-add-next"]') as HTMLButtonElement | null;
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

describe('Волна 22 (F-7): PlanView — superset-add-next', () => {
  it('3 упражнения без групп: у A add-next нет; toggle A → A,B sg1; add-next у B → C в sg1, бейджи A у всех 3, undo', async () => {
    const plan = makePlan('p-w22-super-add', [
      mkEx('back_squat', 'Присед', 100),
      mkEx('snatch', 'Рывок', 60),
      mkEx('deadlift', 'Тяга', 140),
    ]);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const initialCards = cards(container);
    expect(initialCards.length).toBe(4); // день 1: 3 упражнения + день 2: 1
    // Вне группы кнопка add-next не рендерится (для этого есть superset-toggle).
    for (const c of initialCards.slice(0, 3)) {
      expect(addBtn(c)).toBeNull();
    }
    expect(badges(container)).toHaveLength(0);

    // Связываем A и B через superset-toggle.
    fireEvent.click(toggleBtn(initialCards[0]));
    expect(control.calls).toHaveLength(1);
    const linked = control.calls[0].weeksData[0].sessions[0].exercises;
    expect(linked[0].supersetGroup).toBe('sg1');
    expect(linked[1].supersetGroup).toBe('sg1');
    expect(linked[2].supersetGroup).toBeUndefined();
    await waitFor(() => expect(control.msg).toContain('Суперсет: связано'));
    expect(badges(container)).toHaveLength(2);

    // B в группе, следующее C не в группе, участников 2 < 4 → add-next активна.
    const cardsAfterToggle = cards(container);
    const btnA = addBtn(cardsAfterToggle[0]);
    expect(btnA).toBeTruthy();
    expect(btnA!.getAttribute('type')).toBe('button');
    expect(parseFloat(btnA!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btnA!.getAttribute('aria-label')).toBe('Добавить следующее упражнение в суперсет A');
    expect(textOf(btnA)).toContain('В суперсет');
    expect(btnA!.disabled).toBe(true);
    expect(btnA!.getAttribute('title')).toBe('Следующее уже в суперсете');

    const btnB = addBtn(cardsAfterToggle[1]);
    expect(btnB).toBeTruthy();
    expect(btnB!.disabled).toBe(false);
    expect(btnB!.getAttribute('aria-label')).toBe('Добавить следующее упражнение в суперсет A');
    expect(btnB!.getAttribute('title')).toBeNull();

    // C последний в группе (после добавления будет последним; пока C ещё не в группе — кнопки нет).
    expect(addBtn(cardsAfterToggle[2])).toBeNull();

    // Клик по add-next у B → C добавлен в sg1.
    fireEvent.click(btnB!);
    expect(control.calls).toHaveLength(2);
    const three = control.calls[1].weeksData[0].sessions[0].exercises;
    expect(three.map((e: any) => e.supersetGroup)).toEqual(['sg1', 'sg1', 'sg1']);
    await waitFor(() => expect(control.msg).toContain('⛓'));
    await waitFor(() => expect(control.msg).toContain('добавлено'));

    const badges3 = badges(container);
    expect(badges3).toHaveLength(3);
    for (const b of badges3) {
      expect(textOf(b)).toBe('⛓ Суперсет A');
      expect(b.getAttribute('aria-label')).toBe('Упражнение в суперсете A');
    }
    const cards3 = cards(container);
    for (const i of [0, 1, 2]) {
      expect(cards3[i].querySelector('[data-ss="superset-badge"]')).toBeTruthy();
    }
    // C теперь последний в группе → disabled «Нет следующего упражнения».
    const btnC = addBtn(cards3[2]);
    expect(btnC).toBeTruthy();
    expect(btnC!.disabled).toBe(true);
    expect(btnC!.getAttribute('title')).toBe('Нет следующего упражнения');
    expect(btnC!.getAttribute('aria-label')).toBe('Добавить следующее упражнение в суперсет A');

    // Undo возвращает план из 2 участников (A,B) и снимает бейдж C.
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    fireEvent.click(undoBtn);
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[2].supersetGroup).toBeUndefined());
    expect(badges(container)).toHaveLength(2);
    expect(control.current.weeksData[0].sessions[0].exercises[0].supersetGroup).toBe('sg1');
    expect(control.current.weeksData[0].sessions[0].exercises[1].supersetGroup).toBe('sg1');
  });

  it('следующий в другом суперсете: add-next disabled с понятной причиной; кнопка в группе из 4 disabled «максимум 4»', () => {
    const otherGroupPlan = makePlan('p-w22-super-other', [
      mkEx('back_squat', 'Присед', 100, { supersetGroup: 'sg1' }),
      mkEx('snatch', 'Рывок', 60, { supersetGroup: 'sg1' }),
      mkEx('deadlift', 'Тяга', 140, { supersetGroup: 'sg2' }),
      mkEx('front_squat', 'Фронт-присед', 90, { supersetGroup: 'sg2' }),
    ]);
    const view1 = renderHarness(otherGroupPlan, { expandedWeek: 0 });
    const c1 = cards(view1.container);
    const btnB = addBtn(c1[1]);
    expect(btnB).toBeTruthy();
    expect(btnB!.disabled).toBe(true);
    expect(btnB!.getAttribute('title')).toBe('Следующее упражнение уже в другом суперсете');
    // Внутри sg2 (C → D та же группа) — «Следующее уже в суперсете».
    const btnC = addBtn(c1[2]);
    expect(btnC!.disabled).toBe(true);
    expect(btnC!.getAttribute('title')).toBe('Следующее уже в суперсете');
    const btnD = addBtn(c1[3]);
    expect(btnD!.disabled).toBe(true);
    expect(btnD!.getAttribute('title')).toBe('Нет следующего упражнения');
    cleanup();

    const fullPlan = makePlan('p-w22-super-max4', [
      mkEx('e1', 'E1', 100, { supersetGroup: 'sg1' }),
      mkEx('e2', 'E2', 100, { supersetGroup: 'sg1' }),
      mkEx('e3', 'E3', 100, { supersetGroup: 'sg1' }),
      mkEx('e4', 'E4', 100, { supersetGroup: 'sg1' }),
      mkEx('e5', 'E5', 100),
    ]);
    const view2 = renderHarness(fullPlan, { expandedWeek: 0 });
    const c2 = cards(view2.container);
    for (const i of [0, 1, 2, 3]) {
      const b = addBtn(c2[i]);
      expect(b, `card ${i}`).toBeTruthy();
      expect(b!.disabled, `card ${i}`).toBe(true);
      expect(b!.getAttribute('title'), `card ${i}`).toBe('В суперсете уже максимум 4 упражнения');
    }
    expect(addBtn(c2[4])).toBeNull();
    expect(badges(view2.container)).toHaveLength(4);
  });

  it('дубль exerciseId (occurrence): add-next на второй карточке добавляет следующее в sg1', () => {
    const plan = makePlan('p-w22-super-dup', [
      mkEx('snatch', 'Рывок A', 60, { supersetGroup: 'sg1' }),
      mkEx('snatch', 'Рывок B', 65, { supersetGroup: 'sg1' }),
      mkEx('deadlift', 'Тяга', 140),
      mkEx('back_squat', 'Присед', 100),
    ]);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const c = cards(container);
    const btnSecond = addBtn(c[1]);
    expect(btnSecond).toBeTruthy();
    expect(btnSecond!.disabled).toBe(false);
    fireEvent.click(btnSecond!);
    expect(control.calls).toHaveLength(1);
    const exs = control.calls[0].weeksData[0].sessions[0].exercises;
    expect(exs.map((e: any) => e.supersetGroup)).toEqual(['sg1', 'sg1', 'sg1', undefined]);
    expect(badges(container)).toHaveLength(3);
  });

  it('superset-toggle по-прежнему разъединяет: из группы 3 удаляется выбранное упражнение', async () => {
    const plan = makePlan('p-w22-super-toggle', [
      mkEx('back_squat', 'Присед', 100, { supersetGroup: 'sg1' }),
      mkEx('snatch', 'Рывок', 60, { supersetGroup: 'sg1' }),
      mkEx('deadlift', 'Тяга', 140, { supersetGroup: 'sg1' }),
    ]);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    expect(badges(container)).toHaveLength(3);
    const btnToggle = toggleBtn(cards(container)[1]);
    expect(btnToggle.getAttribute('aria-label')).toBe('Убрать упражнение из суперсета');
    fireEvent.click(btnToggle);
    expect(control.calls).toHaveLength(1);
    const exs = control.calls[0].weeksData[0].sessions[0].exercises;
    expect('supersetGroup' in exs[1]).toBe(false);
    expect(exs[0].supersetGroup).toBe('sg1');
    expect(exs[2].supersetGroup).toBe('sg1');
    await waitFor(() => expect(control.msg).toContain('Суперсет: разъединено'));
    expect(badges(container)).toHaveLength(2);
  });

  it('отказ квоты (onUpdatePlan → false): add-next честно сообщает «не сохранён», план/бейджи не меняются', async () => {
    const plan = makePlan('p-w22-super-reject', [
      mkEx('snatch', 'Рывок A', 60, { supersetGroup: 'sg1' }),
      mkEx('snatch', 'Рывок B', 65, { supersetGroup: 'sg1' }),
      mkEx('deadlift', 'Становая', 140),
    ]);
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const c = cards(container);
    const btn = addBtn(c[1]);
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(false);
    control.reject = true;
    fireEvent.click(btn!);
    expect(control.calls).toHaveLength(1);
    // План не изменился: C остаётся без группы, бейджи только у A и B.
    const exs = control.current.weeksData[0].sessions[0].exercises;
    expect(exs.map((e: any) => e.supersetGroup)).toEqual(['sg1', 'sg1', undefined]);
    expect(badges(container)).toHaveLength(2);
    await waitFor(() => expect(control.msg).toContain('Суперсет не сохранён'));
    // Повторная попытка без отказа применяется штатно (pending после отказа очищен).
    control.reject = false;
    fireEvent.click(btn!);
    expect(control.calls).toHaveLength(2);
    expect(control.current.weeksData[0].sessions[0].exercises.map((e: any) => e.supersetGroup)).toEqual([
      'sg1',
      'sg1',
      'sg1',
    ]);
    await waitFor(() => expect(badges(container)).toHaveLength(3));
  });
});
