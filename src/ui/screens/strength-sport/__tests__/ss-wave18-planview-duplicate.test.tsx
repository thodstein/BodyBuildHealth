/**
 * ss-wave18-planview-duplicate.test.tsx — волна 18 (ТА/стронг UI, PlanView/Constructor):
 *  - кнопки дублирования недели/дня (data-ss duplicate-week/duplicate-day) через
 *    duplicateWeekInPlan/duplicateDayInPlan: undo, отказ родителя, сообщения;
 *  - копирование упражнения в другую сессию (data-ss copy-exercise/panel/target/status):
 *    исключение сессии-источника, дубль id → ошибка без commit, отказ родителя,
 *    взаимное закрытие с add/remove/replace и сброс при смене plan.id;
 *  - индекс недели: expandedWeek/onToggleWeek/onUpdateEx используют реальный индекс
 *    weeksData (нумерация [5,6], пропуск [1,3]), а не wk.week - 1;
 *  - каталог «＋ Упражнение»: available:false/дубль в сессии → disabled с причиной,
 *    подсказка «Показаны первые 12…», aria-controls, фокус в поиск/возврат на кнопку,
 *    предупреждения addExerciseToSession в статусе;
 *  - Constructor: синк weeks мастера при дублировании (4→5) без затирания обычными
 *    правками; recommendStrengthSportPattern вызывается с goal/equipment.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { recommendStrengthSportPattern } from '../../../../engines/strength-sport/strength-sport-split-patterns';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
} from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 30000;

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
    setExpanded: (_w: number | null) => {},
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
    control.setExpanded = (w: number | null) => setExpanded(w);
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

function mkSet(weight: number, reps: number, rir: number, extra: Partial<StrengthSportSet> = {}): StrengthSportSet {
  return { weight, reps, rir, ...extra };
}

function mkEx(
  id: string,
  name: string,
  workSets: StrengthSportSet[],
  over: Partial<StrengthSportExercise> = {},
): StrengthSportExercise {
  const weights = workSets.map((s) => Number(s.weight)).filter((w) => w > 0);
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: '3',
    rir: 2,
    weight: weights.length ? Math.max(...weights) : 0,
    workSets,
    ...over,
  };
}

function mkSession(week: number, day: number, exercises: StrengthSportExercise[]): StrengthSportSession {
  return {
    day,
    week,
    sessionTag: day === 1 ? 'snatch_day' : 'strength_day',
    character: 'тяж',
    durationMin: 60,
    exercises,
  };
}

function makePlan(id: string, weeksData: any[], over: Record<string, any> = {}): StrengthSportPlan {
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
      workMax: { ...WORK_MAX },
    },
    ...over,
  } as any;
}

/** 2 недели × 2 дня: в день 1 недели 1 есть back_squat+clean; clean также в дне 2 (дубль цели). */
function makeCopyPlan(id = 'p-w18-copy'): StrengthSportPlan {
  return makePlan(id, [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        mkSession(1, 1, [
          mkEx('back_squat', 'Присед со штангой', [mkSet(120, 3, 2, { pct: 80 })]),
          mkEx('clean', 'Взятие на грудь', [mkSet(80, 3, 2, { pct: 70 })]),
        ]),
        mkSession(1, 2, [
          mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })]),
          mkEx('clean', 'Взятие на грудь (день 2)', [mkSet(70, 3, 2, { pct: 65 })]),
        ]),
      ],
    },
    {
      week: 2,
      phase: 'accumulation',
      deload: false,
      sessions: [
        mkSession(2, 1, [mkEx('deadlift', 'Становая тяга', [mkSet(150, 3, 2, { pct: 80 })])]),
        mkSession(2, 2, [mkEx('ohp', 'Жим стоя', [mkSet(55, 5, 2, { pct: 75 })])]),
      ],
    },
  ]);
}

function makeNumberedPlan(id: string, nums: number[]): StrengthSportPlan {
  const weeks = nums.map((n, i) => ({
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [mkSession(n, 1, [mkEx('back_squat', `Присед W${n}`, [mkSet(100 + i * 10, 3, 2, { pct: 70 })])])],
  }));
  return makePlan(id, weeks as any);
}

function makeSixteenWeekPlan(id: string): StrengthSportPlan {
  const base = makeNumberedPlan(id, [1]).weeksData[0] as any;
  const weeksData = Array.from({ length: 16 }, (_, i) => ({
    ...JSON.parse(JSON.stringify(base)),
    week: i + 1,
    sessions: (base.sessions as any[]).map((s) => ({
      ...JSON.parse(JSON.stringify(s)),
      week: i + 1,
      day: 1,
      exercises: (s.exercises as any[]).map((e) => ({
        ...JSON.parse(JSON.stringify(e)),
        name: `Присед W${i + 1}`,
      })),
    })),
  }));
  return makePlan(id, weeksData, { weeks: 16 });
}

function sessionLogRow(planId: string, week: number, id: string): any {
  return {
    id,
    planId,
    date: `2026-01-${String(10 + week).padStart(2, '0')}`,
    week,
    day: 1,
    sessionTag: 'strength_day',
    exerciseId: 'back_squat',
    exerciseName: 'Присед со штангой',
    setIndex: 0,
    targetWeightKg: 100,
    targetReps: 3,
    actualWeightKg: 100,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1_800_000_000_000 + week,
  };
}

function findCard(container: HTMLElement, name: string): HTMLElement {
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="exercise"]'));
  const card = cards.find((c) => textOf(c).includes(name));
  if (!card) throw new Error(`Карточка упражнения не найдена: ${name}`);
  return card;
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

describe('Волна 18: PlanView — дублирование недели и дня', () => {
  it('«⧉ Дублировать неделю»: engine + commit, undo, раскрытие копии (индекс sourceIdx+1)', async () => {
    const plan = makeCopyPlan('p-w18-dup-week');
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const btn = container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute('type')).toBe('button');
    expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btn!.getAttribute('aria-label')).toContain('Дублировать неделю 1');
    expect(textOf(btn)).toContain('Дублировать неделю');

    fireEvent.click(btn!);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeks).toBe(3);
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3]);
    // Копия недели 1 вставлена после источника и содержит те же упражнения.
    expect(next.weeksData[1].sessions[0].exercises.map((e) => e.id)).toEqual(
      plan.weeksData[0].sessions[0].exercises.map((e) => e.id),
    );
    expect(control.toggleCalls).toContain(1);
    await waitFor(() => expect(control.msg).toContain('Неделя продублирована'));
    expect(control.msg).not.toContain('В журнале есть записи');
    // Копия раскрыта (индекс 1), исходная неделя свёрнута.
    const weekEls = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="week"]'));
    expect(weekEls).toHaveLength(3);
    const headButtons = weekEls.map((w) => w.querySelector('button[aria-expanded]') as HTMLButtonElement);
    expect(headButtons[0].getAttribute('aria-expanded')).toBe('false');
    expect(headButtons[1].getAttribute('aria-expanded')).toBe('true');

    // Undo возвращает исходное число недель.
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    fireEvent.click(undoBtn);
    await waitFor(() => expect(control.current.weeks).toBe(2));
    expect(control.current.weeksData.map((w) => w.week)).toEqual([1, 2]);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('«⧉ Дублировать неделю»: отказ родителя → честное сообщение, план/undo не меняются', async () => {
    const plan = makeCopyPlan('p-w18-dup-week-reject');
    const { container, control } = renderHarness(plan);
    control.reject = true;

    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(control.current).toBe(plan);
    await waitFor(() => expect(control.msg).toContain('Дублирование не сохранено (квота)'));
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
  });

  it('«⧉ День»: дублирует сессию в конец недели, не вложена в кнопку-заголовок, шапка дня работает', async () => {
    const plan = makeCopyPlan('p-w18-dup-day');
    const { container, control } = renderHarness(plan);

    const weekEl = container.querySelector('[data-ss="week"]') as HTMLElement;
    const dayBtns = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('[data-ss="duplicate-day"]'));
    expect(dayBtns).toHaveLength(2);
    const dupDay = dayBtns[0];
    expect(dupDay.getAttribute('type')).toBe('button');
    expect(parseFloat(dupDay.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(dupDay.getAttribute('aria-label')).toBe('Дублировать день 1 недели 1');
    expect(textOf(dupDay)).toContain('День');
    // Кнопка дублирования — сосед заголовка дня (не вложена в button), карточка остаётся родителем.
    const dayHead = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')).find((b) =>
      /День 1\s*·/.test(b.textContent || ''),
    );
    expect(dayHead).toBeTruthy();
    expect(dayHead!.contains(dupDay)).toBe(false);
    expect(dupDay.parentElement).toBe(dayHead!.parentElement);
    expect(within(dayHead!.parentElement as HTMLElement).getByLabelText('Вес: Присед со штангой')).toBeTruthy();

    fireEvent.click(dupDay);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeks).toBe(2);
    const sessions = next.weeksData[0].sessions;
    expect(sessions.map((s) => s.day)).toEqual([1, 2, 3]);
    expect(sessions[2].exercises.map((e) => e.id)).toEqual(plan.weeksData[0].sessions[0].exercises.map((e) => e.id));
    await waitFor(() => expect(control.msg).toContain('День продублирован (нед 1 · день 1→3)'));

    // Шапка дня по-прежнему сворачивает/разворачивает день.
    fireEvent.click(dayHead!);
    expect(dayHead!.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(dayHead!);
    expect(dayHead!.getAttribute('aria-expanded')).toBe('true');
  });

  it('«⧉ День»: отказ родителя → сообщение о квоте, план не меняется', async () => {
    const plan = makeCopyPlan('p-w18-dup-day-reject');
    const { container, control } = renderHarness(plan);
    control.reject = true;
    fireEvent.click(container.querySelector('[data-ss="duplicate-day"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(control.current).toBe(plan);
    await waitFor(() => expect(control.msg).toContain('Дублирование не сохранено (квота)'));
  });

  it('логи плана для недель > source → inline-confirm без изменений; plain оставляет номера и предупреждает (4000 мс)', async () => {
    const plan = makeCopyPlan('p-w18-dup-logs');
    const logWeek2 = sessionLogRow(plan.id, 2, 'l-w2');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logWeek2]));
    const { container, control } = renderHarness(plan);

    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(0);
    expect(control.current).toBe(plan);
    const confirm = container.querySelector('[data-ss="dup-week-logs-confirm"]') as HTMLElement | null;
    expect(confirm).toBeTruthy();
    expect(textOf(confirm)).toContain(
      'В журнале есть записи для недель > 1. При дублировании их номера нужно сдвинуть?',
    );
    expect(confirm!.querySelector('[data-ss="dup-week-logs-remap"]')).toBeTruthy();
    expect(confirm!.querySelector('[data-ss="dup-week-logs-plain"]')).toBeTruthy();
    expect(confirm!.querySelector('[data-ss="dup-week-logs-cancel"]')).toBeTruthy();

    // Повторный клик duplicate-week при открытом confirm закрывает его (без дубля).
    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeNull();
    expect(control.calls).toHaveLength(0);

    // Снова открываем confirm и выбираем «Оставить логи как есть».
    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="dup-week-logs-plain"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    await waitFor(() => expect(control.msg).toContain('Неделя продублирована'));
    expect(control.msg).toContain('⚠ В журнале есть записи для недель > 1');
    expect(control.msg).toContain('их номера не сдвинуты');
    expect(control.msg).toContain('проверьте прогресс');
    // Журнал не изменён.
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')).toEqual([logWeek2]);
  });

  it('без записей плана для недель > source предупреждения нет (логи исходной недели/чужого planId игнорируются)', async () => {
    const plan = makeCopyPlan('p-w18-dup-nologs');
    localStorage.setItem(
      SESSION_LOG_KEY,
      JSON.stringify([sessionLogRow(plan.id, 1, 'l-w1'), sessionLogRow('other-plan-id', 2, 'l-other')]),
    );
    const { container, control } = renderHarness(plan);

    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    await waitFor(() => expect(control.msg).toContain('Неделя продублирована'));
    expect(control.msg).not.toContain('В журнале есть записи');
  });

  it('план 16 недель: кнопка дубля disabled с причиной «Лимит плана — 16 недель», клик не дублирует', () => {
    const plan = makeSixteenWeekPlan('p-w18-dup-16');
    const { container, control } = renderHarness(plan, { expandedWeek: 15 });
    const btn = container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.getAttribute('title')).toBe('Лимит плана — 16 недель');
    fireEvent.click(btn);
    expect(control.calls).toHaveLength(0);
    expect(control.current).toBe(plan);
  });
});

describe('Волна 18: PlanView — копирование упражнения в другую сессию', () => {
  it('панель: цели без исходной сессии, успешное копирование, статус role=status, ошибка дубля', async () => {
    const plan = makeCopyPlan('p-w18-copy-ui');
    const { container, control } = renderHarness(plan);
    const card = findCard(container, 'Взятие на грудь');

    const copyBtn = card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement | null;
    expect(copyBtn).toBeTruthy();
    expect(copyBtn!.getAttribute('type')).toBe('button');
    expect(parseFloat(copyBtn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(copyBtn!.getAttribute('aria-label')).toBe('Копировать упражнение в другую сессию');
    expect(textOf(copyBtn)).toContain('В сессию');

    fireEvent.click(copyBtn!);
    const panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement | null;
    expect(panel).toBeTruthy();
    const targetsBox = panel!.querySelector('[data-ss="copy-exercise-targets"]') as HTMLElement;
    expect(targetsBox.style.maxHeight).toBe('180px');
    expect(targetsBox.style.overflowY).toBe('auto');
    const targets = Array.from(panel!.querySelectorAll<HTMLButtonElement>('[data-ss="copy-exercise-target"]'));
    // Исходная сессия (нед 1 день 1) исключена; остальные 3 сессии — цели.
    expect(targets).toHaveLength(3);
    expect(targets.some((t) => t.getAttribute('data-week') === '1' && t.getAttribute('data-day') === '1')).toBe(false);
    for (const t of targets) {
      expect(t.getAttribute('type')).toBe('button');
      expect(parseFloat(t.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(t.getAttribute('aria-label')).toMatch(/^Копировать в неделю \d+ день \d+$/);
      expect(textOf(t)).toMatch(/^Нед \d+ · День \d+ · /);
    }
    const closeBtn = panel!.querySelector('[data-ss="copy-exercise-close"]') as HTMLButtonElement;
    expect(closeBtn).toBeTruthy();
    expect(closeBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(closeBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(closeBtn)).toContain('Закрыть');

    // Успешное копирование в неделю 2 день 1.
    const target21 = panel!.querySelector(
      '[data-ss="copy-exercise-target"][data-week="2"][data-day="1"]',
    ) as HTMLButtonElement;
    expect(target21.getAttribute('aria-label')).toBe('Копировать в неделю 2 день 1');
    fireEvent.click(target21);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    const dst = next.weeksData[1].sessions[0];
    expect(dst.exercises[dst.exercises.length - 1].id).toBe('clean');
    expect(next.weeksData[1].sessions[1].exercises.map((e) => e.id)).toEqual(
      plan.weeksData[1].sessions[1].exercises.map((e) => e.id),
    );
    await waitFor(() => expect(control.msg).toContain('Скопировано в нед 2 · дн 1'));
    expect(card.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    const status = card.querySelector('[data-ss="copy-exercise-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.getAttribute('role')).toBe('status');
    expect(textOf(status)).toContain('Скопировано в нед 2 · дн 1');

    // Ошибка: в сессии недели 1 день 2 уже есть clean → без commit, панель остаётся, ошибка в статусе.
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    const panel2 = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    fireEvent.click(
      panel2.querySelector('[data-ss="copy-exercise-target"][data-week="1"][data-day="2"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(1);
    const statusErr = card.querySelector('[data-ss="copy-exercise-status"]') as HTMLElement;
    expect(statusErr.getAttribute('role')).toBe('status');
    expect(textOf(statusErr)).toContain('уже есть в этой сессии');
    expect(card.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();
    await waitFor(() => expect(control.msg).toContain('уже есть в этой сессии'));

    // Отказ родителя при копировании → честное сообщение о квоте, план не меняется.
    control.reject = true;
    const beforeQuota = control.current;
    fireEvent.click(
      panel2.querySelector('[data-ss="copy-exercise-target"][data-week="2"][data-day="2"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(2);
    expect(control.current).toBe(beforeQuota);
    const statusQuota = card.querySelector('[data-ss="copy-exercise-status"]') as HTMLElement;
    expect(textOf(statusQuota)).toContain('Копирование не сохранено (квота)');
    await waitFor(() => expect(control.msg).toContain('Копирование не сохранено (квота)'));
    expect(card.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();
  });

  it('дубль id в сессии: панель копирования только на выбранной карточке; закрытие и взаимное закрытие', async () => {
    const plan = makeCopyPlan('p-w18-copy-mutual');
    // Вторая карточка clean (нед 1 день 2) имеет свой ключ #1.
    const { container, control } = renderHarness(plan);
    const cardsClean = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="exercise"]')).filter((c) =>
      textOf(c).includes('Взятие на грудь'),
    );
    expect(cardsClean).toHaveLength(2);

    const first = cardsClean[0];
    const second = cardsClean[1];
    fireEvent.click(first.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();
    expect(second.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    // close закрывает панель
    fireEvent.click(first.querySelector('[data-ss="copy-exercise-close"]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();

    // Открытие add закрывает copy.
    fireEvent.click(first.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();

    // Открытие copy закрывает add.
    fireEvent.click(first.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();

    // remove закрывает copy; copy закрывает remove confirm.
    fireEvent.click(first.querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    expect(first.querySelector('[data-ss="remove-exercise-confirm"]')).toBeTruthy();
    fireEvent.click(first.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="remove-exercise-confirm"]')).toBeNull();
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();

    // replace закрывает copy; copy закрывает replace.
    fireEvent.click(first.querySelector('button[aria-label^="Заменить: "]') as HTMLButtonElement);
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    expect(first.querySelector('[data-replace-for]')).toBeTruthy();
    fireEvent.click(first.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    expect(first.querySelector('[data-replace-for]')).toBeNull();
    expect(first.querySelector('[data-ss="copy-exercise-panel"]')).toBeTruthy();

    // Смена plan.id сбрасывает панель.
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w18-copy-mutual-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull());
  });
});

describe('Волна 18: PlanView — индекс недели (реальный wkIdx)', () => {
  it('нумерация [5,6]: expandedWeek=1 открывает неделю 6; правка веса шлёт onUpdateEx с индексом 1', () => {
    const plan = makeNumberedPlan('p-w18-idx-56', [5, 6]);
    const onUpdateEx = vi.fn();
    const { container } = render(<StrengthSportPlanView {...baseProps(plan, { expandedWeek: 1, onUpdateEx })} />);
    const weekEls = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="week"]'));
    expect(weekEls).toHaveLength(2);
    const heads = weekEls.map((w) => w.querySelector('button[aria-expanded]') as HTMLButtonElement);
    expect(heads[0].getAttribute('aria-expanded')).toBe('false');
    expect(heads[1].getAttribute('aria-expanded')).toBe('true');
    expect(textOf(weekEls[1])).toContain('Неделя 6');
    expect(textOf(weekEls[1])).toContain('Присед W6');
    expect(textOf(container)).not.toContain('Присед W5');

    const card6 = findCard(container, 'Присед W6');
    const weightInput = within(card6).getByLabelText('Вес: Присед W6') as HTMLInputElement;
    weightInput.focus();
    fireEvent.change(weightInput, { target: { value: '115' } });
    fireEvent.blur(weightInput);
    expect(onUpdateEx).toHaveBeenCalledWith(1, 1, 'back_squat', { weight: 115 }, 0);
  });

  it('пропуск нумерации [1,3]: клик по второй неделе зовёт onToggleWeek(1); expandedWeek=1 правит неделю 3', () => {
    const plan = makeNumberedPlan('p-w18-idx-13', [1, 3]);
    const onToggleWeek = vi.fn();
    const { container, rerender } = render(
      <StrengthSportPlanView {...baseProps(plan, { expandedWeek: null, onToggleWeek })} />,
    );
    const heads = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="week"]')).map(
      (w) => w.querySelector('button[aria-expanded]') as HTMLButtonElement,
    );
    expect(heads).toHaveLength(2);
    fireEvent.click(heads[0]);
    expect(onToggleWeek).toHaveBeenLastCalledWith(0);
    fireEvent.click(heads[1]);
    expect(onToggleWeek).toHaveBeenLastCalledWith(1);

    const onUpdateEx = vi.fn();
    rerender(<StrengthSportPlanView {...baseProps(plan, { expandedWeek: 1, onUpdateEx })} />);
    const card3 = findCard(container, 'Присед W3');
    const rirInput = within(card3).getByLabelText('RIR: Присед W3') as HTMLInputElement;
    rirInput.focus();
    fireEvent.change(rirInput, { target: { value: '1' } });
    fireEvent.blur(rirInput);
    expect(onUpdateEx).toHaveBeenCalledWith(1, 1, 'back_squat', { rir: 1 }, 0);
  });
});

describe('Волна 18: PlanView — каталог «＋ Упражнение» (доступность, фокус, подсказка)', () => {
  it('available:false/дубль → disabled с причиной; aria-controls; подсказка 12; фокус в поиск и возврат', () => {
    const plan = makeCopyPlan('p-w18-add-ux');
    const { container, control } = renderHarness(plan);
    const addBtn = container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement;
    fireEvent.click(addBtn);
    const panel = container.querySelector('[data-ss="add-exercise-panel"]') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(addBtn.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.id).toBeTruthy();
    const search = container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement;
    expect(document.activeElement).toBe(search);

    // Пустой запрос: подсказка о лимите 12 и 12 опций.
    const hint = panel.querySelector('[data-ss="add-exercise-hint"]') as HTMLElement | null;
    expect(hint).toBeTruthy();
    expect(textOf(hint)).toContain('Показаны первые 12 — введите запрос, чтобы найти нужное');
    expect(panel.querySelectorAll('[data-ss="add-exercise-option"]').length).toBeLessThanOrEqual(12);

    // Обычная опция — доступна.
    fireEvent.change(search, { target: { value: 'snatch' } });
    const snatchOpt = panel.querySelector(
      '[data-ss="add-exercise-option"][data-exercise-id="snatch"]',
    ) as HTMLButtonElement;
    expect(snatchOpt).toBeTruthy();
    expect(snatchOpt.disabled).toBe(false);
    expect(snatchOpt.getAttribute('data-available')).toBe('true');
    expect(panel.querySelector('[data-ss="add-exercise-hint"]')).toBeNull();

    // Уже есть в сессии — disabled с причиной.
    fireEvent.change(search, { target: { value: 'back_squat' } });
    const presentOpt = panel.querySelector(
      '[data-ss="add-exercise-option"][data-exercise-id="back_squat"]',
    ) as HTMLButtonElement;
    expect(presentOpt).toBeTruthy();
    expect(presentOpt.disabled).toBe(true);
    expect(presentOpt.getAttribute('data-available')).toBe('false');
    expect(textOf(presentOpt)).toContain('уже есть в сессии');
    expect(presentOpt.getAttribute('title')).toContain('уже есть в сессии');
    fireEvent.click(presentOpt);
    expect(control.calls).toHaveLength(0);

    // Недоступно по оборудованию (в плане только штанга) — disabled с причиной движка.
    fireEvent.change(search, { target: { value: 'hack_squat' } });
    const unavail = panel.querySelector(
      '[data-ss="add-exercise-option"][data-exercise-id="hack_squat"]',
    ) as HTMLButtonElement;
    expect(unavail).toBeTruthy();
    expect(unavail.disabled).toBe(true);
    expect(unavail.getAttribute('data-available')).toBe('false');
    expect(textOf(unavail)).toContain('нужно оборудование');
    expect(unavail.getAttribute('title') || '').toContain('нужно оборудование');
    fireEvent.click(unavail);
    expect(control.calls).toHaveLength(0);

    // Пустая выдача.
    fireEvent.change(search, { target: { value: 'zzzz-no-such-exercise' } });
    expect(panel.querySelector('[data-ss="add-exercise-empty"]')).toBeTruthy();

    // Закрытие возвращает фокус на кнопку-открыватель.
    fireEvent.click(panel.querySelector('[data-ss="add-exercise-close"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();
    expect(document.activeElement).toBe(addBtn);
  });

  it('мягкая травма: успешное добавление печатает предупреждение «Ограничения/травмы не проверены…» в статусе', async () => {
    const plan = makeCopyPlan('p-w18-add-injury');
    plan.inputSnapshot = {
      ...(plan.inputSnapshot as any),
      injuries: [{ location: 'shoulder', type: 'strain', severity: 'low' }],
    };
    const { container, control } = renderHarness(plan);
    const addBtn = container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement;
    fireEvent.click(addBtn);
    const search = container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'snatch' } });
    fireEvent.click(
      container.querySelector('[data-ss="add-exercise-option"][data-exercise-id="snatch"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(1);
    expect(control.calls[0].weeksData[0].sessions[0].exercises.some((e) => e.id === 'snatch')).toBe(true);
    const status = container.querySelector('[data-ss="add-exercise-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.getAttribute('role')).toBe('status');
    expect(textOf(status)).toContain('Ограничения/травмы не проверены автоматически');
    expect(textOf(status)).toContain('Добавлено');
    await waitFor(() => expect(control.msg).toContain('Ограничения/травмы не проверены автоматически'));
    // После успешного добавления фокус возвращается на кнопку-открыватель.
    expect(document.activeElement).toBe(addBtn);
  });
});

describe('Волна 18: Constructor — синк недель мастера и рекомендация сплита', () => {
  function stepBtn(container: HTMLElement, id: string): HTMLButtonElement | null {
    return container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
  }

  function makeConstructorPlan(id: string): StrengthSportPlan {
    const built = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      bodyweight: 82,
      sex: 'male',
      workMax: { ...WORK_MAX },
    } as any) as any;
    return { ...built, id } as StrengthSportPlan;
  }

  it(
    'дублирование недели 4→5 синхронизирует weeks мастера (слайдер 5) и сохраняет план',
    async () => {
      const plan = makeConstructorPlan('p-w18-ctor-dup');
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(container.querySelector('[data-ss="duplicate-week"]')).toBeTruthy(), {
        timeout: 10000,
      });
      fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
      await waitFor(() => expect(loadStrengthSportPlan()?.weeks).toBe(5), { timeout: 8000 });
      expect(loadStrengthSportPlan()?.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4, 5]);

      fireEvent.click(stepBtn(container, 'params') as HTMLButtonElement);
      await waitFor(() => expect(container.querySelector('[data-ss="weeks-slider"]')).toBeTruthy());
      const slider = container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement;
      expect(slider.value).toBe('5');
    },
    TEST_TIMEOUT,
  );

  it(
    'reload/гидратация: сохранённый план weeks=5 при inputSnapshot.weeks=4 → слайдер 5 (длина плана приоритетнее снимка)',
    async () => {
      const built = buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 5,
        daysPerWeek: 3,
        bodyweight: 82,
        sex: 'male',
        workMax: { ...WORK_MAX },
      } as any) as any;
      const saved = {
        ...built,
        id: 'p-w18-ctor-reload',
        inputSnapshot: { ...(built.inputSnapshot || {}), weeks: 4 },
      } as StrengthSportPlan;
      expect(saved.weeks).toBe(5);
      expect(saved.inputSnapshot?.weeks).toBe(4);
      expect(saveStrengthSportPlan(saved)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'params', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(container.querySelector('[data-ss="weeks-slider"]')).toBeTruthy(), {
        timeout: 10000,
      });
      const slider = container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement;
      expect(slider.value).toBe('5');
    },
    TEST_TIMEOUT,
  );

  it(
    'обычная правка веса (без смены недель) не перезаписывает weeks мастера',
    async () => {
      const plan = makeConstructorPlan('p-w18-ctor-edit');
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'params', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(container.querySelector('[data-ss="weeks-slider"]')).toBeTruthy(), {
        timeout: 10000,
      });
      const slider = container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement;
      fireEvent.change(slider, { target: { value: '9' } });
      expect(slider.value).toBe('9');

      fireEvent.click(stepBtn(container, 'plan') as HTMLButtonElement);
      await waitFor(() => expect(container.querySelector('[data-ss="exercise"]')).toBeTruthy(), {
        timeout: 10000,
      });
      const firstCard = container.querySelector('[data-ss="exercise"]') as HTMLElement;
      const weightInput = firstCard.querySelector('input[aria-label^="Вес: "]') as HTMLInputElement;
      expect(weightInput).toBeTruthy();
      const beforeW = Number(loadStrengthSportPlan()?.weeksData[0].sessions[0].exercises[0].weight);
      const target = beforeW === 123 ? 124 : 123;
      weightInput.focus();
      fireEvent.change(weightInput, { target: { value: String(target) } });
      fireEvent.blur(weightInput);
      await waitFor(
        () => {
          const savedWeight = Number(loadStrengthSportPlan()?.weeksData[0].sessions[0].exercises[0].weight);
          expect(savedWeight).toBe(target);
        },
        { timeout: 8000 },
      );
      expect(loadStrengthSportPlan()?.weeks).toBe(4);

      fireEvent.click(stepBtn(container, 'params') as HTMLButtonElement);
      await waitFor(() => expect(container.querySelector('[data-ss="weeks-slider"]')).toBeTruthy());
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('9');
    },
    TEST_TIMEOUT,
  );

  it(
    'рекомендация сплита в UI совпадает с recommendStrengthSportPattern(mode, days, level, goal, equipment)',
    async () => {
      localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify({ equipment: ['barbell', 'sled'] }));
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({
          step: 'split',
          mode: 'strongman',
          goal: 'strength',
          level: 'intermediate',
          days: 3,
        }),
      );
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(container.querySelector('[data-ss="split-list"]')).toBeTruthy(), {
        timeout: 10000,
      });
      const legacy = recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', ['barbell', 'sled']);
      const canonical = recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', [
        'barbell',
        'specialty',
      ]);
      expect(legacy.name).toBe(canonical.name);
      expect(textOf(container)).toContain(legacy.name);

      // Вызовы в исходнике передают goal и equipment (не только mode/days/level).
      const src = readFileSync(resolve(__dirname, '..', 'StrengthSportConstructor.tsx'), 'utf8');
      const calls = src.match(/recommendStrengthSportPattern\([^)]*\)/g) || [];
      expect(calls.length).toBeGreaterThanOrEqual(4);
      for (const c of calls) {
        expect(c).toBe('recommendStrengthSportPattern(mode, days, level, goal, equipment)');
      }
    },
    TEST_TIMEOUT,
  );
});
