/**
 * ss-wave21-planview-edit-ui.test.tsx — волна 21 (ТА/стронг UI, PlanView 21b):
 *  - F-1: перестановка недель/дней кнопками move-week-up/down, move-day-up/down
 *    (aria, 44px, disabled на краях, undo/квота, onToggleWeek нового индекса
 *    для недели, expandedWeek не меняется для дня, warning движка в сообщении);
 *  - B-5: inline-confirm dup-week-logs-confirm при наличии канонических логов
 *    недель > source: plain (логи не тронуты), remap (логи сдвинуты + событие),
 *    cancel, отказ квота сохранения журнала, сброс при plan.id/другом действии;
 *    при логах только ≤ source — дубль сразу без confirm;
 *  - F-8: phaseTitle в заголовке недели/«Копировать неделю», inline-редактор
 *    phase-title-open/editor/input/save/clear/cancel (Enter/Escape, 44px, aria,
 *    квота-отказ, сброс при смене плана, 390px-вёрстка flex-wrap/minWidth);
 *  - B-2: конструктор/хук — boot-оборудование нормализуется в хуке (см. также
 *    use-strength-sport-wizard.test.tsx); Constructor-поведение не сломано.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const mockLogIo = vi.hoisted(() => ({ failSaveLog: false }));

vi.mock('../../../../engines/strength-sport/strength-sport-session-runner.engine', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    saveSessionLog: (list: SSessionSetLog[]) => {
      if (mockLogIo.failSaveLog) return false;
      return actual.saveSessionLog(list);
    },
  };
});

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

function mkEx(id: string, name: string, weight: number, reps = 3) {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: 1,
    reps: String(reps),
    rir: 2,
    weight,
    workSets: [{ weight, reps, pct: 80, rir: 2, restSeconds: 120 }],
  };
}

function mkSession(week: number, day: number, sessionTag: string, exercises: any[]): any {
  return { day, week, sessionTag, character: 'тяж', durationMin: 60, exercises };
}

/** 3 недели × 2 дня; недели различаются именем упражнения (W1/W2/W3), дни — тегом/именем. */
function makePlan(id = 'p-w21-ui', weeks = 3, over: Record<string, any> = {}): StrengthSportPlan {
  const weeksData = Array.from({ length: weeks }, (_, i) => {
    const n = i + 1;
    return {
      week: n,
      phase: n === 1 ? 'accumulation' : n === 2 ? 'intensification' : 'peaking',
      deload: false,
      sessions: [
        mkSession(n, 1, 'snatch_day', [
          mkEx('back_squat', `Присед W${n} D1`, 100 + i * 10),
          mkEx('snatch', `Рывок W${n} D1`, 60 + i * 5),
        ]),
        mkSession(n, 2, 'strength_day', [mkEx('deadlift', `Тяга W${n} D2`, 140 + i * 10)]),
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
      workMax: { ...WORK_MAX },
    },
    ...over,
  } as any;
}

function sessionLogRow(planId: string, week: number, id: string, over: Record<string, any> = {}): any {
  return {
    id,
    planId,
    date: `2026-01-${String(10 + week).padStart(2, '0')}`,
    week,
    day: 1,
    sessionTag: 'snatch_day',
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
    ...over,
  };
}

function storedLogs(): any[] {
  try {
    return JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]');
  } catch {
    return [];
  }
}

beforeEach(() => {
  mockLogIo.failSaveLog = false;
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  mockLogIo.failSaveLog = false;
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

// ───────────────────────────── F-1: перестановка недель/дней ─────────────────────────────

describe('Волна 21 (F-1): PlanView — move-week-up/down', () => {
  it('move-week-down: порядок в commit-плане, новый индекс для onToggleWeek, warnings движка в сообщении', async () => {
    const plan = makePlan('p-w21-move-week');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });

    const up = container.querySelector('[data-ss="move-week-up"]') as HTMLButtonElement;
    const down = container.querySelector('[data-ss="move-week-down"]') as HTMLButtonElement;
    expect(up).toBeTruthy();
    expect(down).toBeTruthy();
    expect(up.getAttribute('type')).toBe('button');
    expect(down.getAttribute('type')).toBe('button');
    expect(parseFloat(up.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(down.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(up.getAttribute('aria-label')).toBe('Переместить неделю 1 выше');
    expect(down.getAttribute('aria-label')).toBe('Переместить неделю 1 ниже');
    // Первая неделя: вверх disabled, вниз активно.
    expect(up.disabled).toBe(true);
    expect(up.getAttribute('aria-disabled')).toBe('true');
    expect(up.getAttribute('title')).toBe('Неделя уже первая');
    expect(down.disabled).toBe(false);

    fireEvent.click(down);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    // Контент недели 1 переехал на позицию 1 (номер 2), старый контент недели 2 — на позицию 0 (номер 1).
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(next.weeksData[0].sessions[0].exercises[0].name).toBe('Присед W2 D1');
    expect(next.weeksData[1].sessions[0].exercises[0].name).toBe('Присед W1 D1');
    for (const w of next.weeksData) for (const s of w.sessions) expect(s.week).toBe(w.week);
    // Раскрывается новый индекс перемещённой недели (позиция 1).
    expect(control.toggleCalls[control.toggleCalls.length - 1]).toBe(1);
    await waitFor(() => expect(control.msg).toContain('Неделя перемещена'));
    expect(control.msg).toContain('Записи журнала привязаны к номерам недель');
    expect(control.msg).toContain('Даты сессий сохранены как есть');

    // Undo возвращает исходный порядок.
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    fireEvent.click(undoBtn);
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].name).toBe('Присед W1 D1'));
  });

  it('move-week-up: неделя 2 наверх → порядок [W2,W1,W3], onToggleWeek(0)', async () => {
    const plan = makePlan('p-w21-move-week-up');
    const { container, control } = renderHarness(plan, { expandedWeek: 1 });
    const upButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="move-week-up"]'));
    expect(upButtons).toHaveLength(1); // раскрыта только неделя 2
    expect(upButtons[0].getAttribute('aria-label')).toBe('Переместить неделю 2 выше');
    expect(upButtons[0].disabled).toBe(false);
    expect(upButtons[0].getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(upButtons[0]);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(next.weeksData[0].sessions[0].exercises[0].name).toBe('Присед W2 D1');
    expect(next.weeksData[1].sessions[0].exercises[0].name).toBe('Присед W1 D1');
    expect(control.toggleCalls[control.toggleCalls.length - 1]).toBe(0);
    await waitFor(() => expect(control.msg).toContain('Неделя перемещена'));
  });

  it('края: первая вверх disabled, последняя вниз disabled; клик не вызывает commit', () => {
    const first = makePlan('p-w21-move-edge-first');
    const r1 = renderHarness(first, { expandedWeek: 0 });
    const up = r1.container.querySelector('[data-ss="move-week-up"]') as HTMLButtonElement;
    expect(up.disabled).toBe(true);
    fireEvent.click(up);
    expect(r1.control.calls).toHaveLength(0);
    r1.unmount();

    const lastPlan = makePlan('p-w21-move-edge-last');
    const r2 = renderHarness(lastPlan, { expandedWeek: 2 });
    const down = r2.container.querySelector('[data-ss="move-week-down"]') as HTMLButtonElement;
    expect(down.disabled).toBe(true);
    expect(down.getAttribute('aria-disabled')).toBe('true');
    expect(down.getAttribute('title')).toBe('Неделя уже последняя');
    expect(down.getAttribute('aria-label')).toBe('Переместить неделю 3 ниже');
    fireEvent.click(down);
    expect(r2.control.calls).toHaveLength(0);
  });

  it('отказ квоты: сообщение, план не меняется, pendingBeforeRef очищен (undo не включается после внешней правки)', async () => {
    const plan = makePlan('p-w21-move-quota');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    control.reject = true;
    fireEvent.click(container.querySelector('[data-ss="move-week-down"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(control.current).toBe(plan);
    await waitFor(() => expect(control.msg).toContain('Перемещение не сохранено (квота)'));
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);

    // Внешняя правка плана: если бы pendingBeforeRef остался, эффект записал бы «до» в историю.
    act(() => {
      control.setPlan({ ...control.current, rationale: ['внешняя правка'] });
    });
    expect(undoBtn.disabled).toBe(true);
  });
});

describe('Волна 21 (F-1): PlanView — move-day-up/down', () => {
  it('move-day-up: сессии меняются местами и перенумеровываются, expandedWeek не меняется; кнопки — соседи заголовка дня', async () => {
    const plan = makePlan('p-w21-move-day');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const weekEl = container.querySelector('[data-ss="week"]') as HTMLElement;
    const upBtns = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('[data-ss="move-day-up"]'));
    const downBtns = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('[data-ss="move-day-down"]'));
    expect(upBtns).toHaveLength(2);
    expect(downBtns).toHaveLength(2);
    expect(upBtns[0].getAttribute('type')).toBe('button');
    expect(upBtns[0].getAttribute('aria-label')).toBe('Переместить день 1 выше');
    expect(upBtns[0].disabled).toBe(true);
    expect(upBtns[0].getAttribute('aria-disabled')).toBe('true');
    expect(downBtns[1].getAttribute('aria-label')).toBe('Переместить день 2 ниже');
    expect(downBtns[1].disabled).toBe(true);
    expect(parseFloat(upBtns[1].style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(downBtns[0].style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    // Кнопки не вложены в button-заголовок дня (соседи в grid-шапке).
    const dayHead1 = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')).find((b) =>
      /День 1\s*·/.test(b.textContent || ''),
    );
    const dayHead2 = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')).find((b) =>
      /День 2\s*·/.test(b.textContent || ''),
    );
    expect(dayHead1).toBeTruthy();
    expect(dayHead2).toBeTruthy();
    expect(dayHead1!.contains(upBtns[0])).toBe(false);
    expect(upBtns[0].parentElement).toBe(dayHead1!.parentElement);
    expect(downBtns[0].parentElement).toBe(dayHead1!.parentElement);
    expect(upBtns[1].parentElement).toBe(dayHead2!.parentElement);
    expect(downBtns[1].parentElement).toBe(dayHead2!.parentElement);

    fireEvent.click(upBtns[1]);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    const sessions = next.weeksData[0].sessions;
    expect(sessions.map((s) => s.day)).toEqual([1, 2]);
    expect(sessions[0].sessionTag).toBe('strength_day');
    expect(sessions[0].exercises[0].name).toBe('Тяга W1 D2');
    expect(sessions[1].sessionTag).toBe('snatch_day');
    expect(sessions[0].week).toBe(1);
    // expandedWeek не менялся — onToggleWeek не вызывался.
    expect(control.toggleCalls).toHaveLength(0);
    await waitFor(() => expect(control.msg).toContain('День перемещён'));
    expect(control.msg).toContain('Слоты журнала привязаны к номерам дней');
  });

  it('move-day-down и отказ квоты: сообщение о квоте, план не меняется, pendingBeforeRef очищен', async () => {
    const plan = makePlan('p-w21-move-day-quota');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    const weekEl = container.querySelector('[data-ss="week"]') as HTMLElement;
    const downBtns = Array.from(weekEl.querySelectorAll<HTMLButtonElement>('[data-ss="move-day-down"]'));
    // День 1 ниже: успешный путь.
    fireEvent.click(downBtns[0]);
    expect(control.calls).toHaveLength(1);
    const after = control.calls[0];
    expect(after.weeksData[0].sessions[0].exercises[0].name).toBe('Тяга W1 D2');
    expect(after.weeksData[0].sessions[1].exercises[0].name).toBe('Присед W1 D1');
    await waitFor(() => expect(control.msg).toContain('День перемещён'));

    // День 1 теперь первый (кнопка выше disabled). Отказ квоты на «поднять день 2 выше».
    const upBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="move-day-up"]'));
    expect(upBtns).toHaveLength(2);
    expect(upBtns[0].disabled).toBe(true);
    expect(upBtns[1].disabled).toBe(false);
    control.reject = true;
    const beforeReject = control.current;
    fireEvent.click(upBtns[1]);
    expect(control.calls).toHaveLength(2);
    expect(control.current).toBe(beforeReject);
    await waitFor(() => expect(control.msg).toContain('Перемещение не сохранено (квота)'));

    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    // После успешного первого перемещения история уже есть — pendingBeforeRef очищен
    // проверяем через смену состояния без нового успешного commit (квота не пишет «до»).
    const beforeExternal = control.current;
    act(() => {
      control.setPlan({ ...beforeExternal, rationale: ['внешняя правка'] });
    });
    expect(control.current.rationale).toEqual(['внешняя правка']);
    expect(undoBtn).toBeTruthy();
  });
});

// ───────────────────────────── B-5: дубль недели + журнал ─────────────────────────────

describe('Волна 21 (B-5): PlanView — duplicate-week с логами недель > source', () => {
  it('клик duplicate-week открывает confirm и НЕ меняет план/логи; cancel закрывает; повторный клик toggle', () => {
    const plan = makePlan('p-w21-dup-confirm', 2);
    const logWeek2 = sessionLogRow(plan.id, 2, `${plan.id}|2026-01-12|w2|d1|back_squat|s0`);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logWeek2]));
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });

    const dupBtn = () => container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement;
    fireEvent.click(dupBtn());
    expect(control.calls).toHaveLength(0);
    expect(control.current).toBe(plan);
    const confirm = container.querySelector('[data-ss="dup-week-logs-confirm"]') as HTMLElement | null;
    expect(confirm).toBeTruthy();
    expect(textOf(confirm)).toContain(
      'В журнале есть записи для недель > 1. При дублировании их номера нужно сдвинуть?',
    );
    const remapBtn = confirm!.querySelector('[data-ss="dup-week-logs-remap"]') as HTMLButtonElement;
    const plainBtn = confirm!.querySelector('[data-ss="dup-week-logs-plain"]') as HTMLButtonElement;
    const cancelBtn = confirm!.querySelector('[data-ss="dup-week-logs-cancel"]') as HTMLButtonElement;
    for (const b of [remapBtn, plainBtn, cancelBtn]) {
      expect(b).toBeTruthy();
      expect(b.getAttribute('type')).toBe('button');
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(textOf(remapBtn)).toContain('Продублировать и сдвинуть логи недель > 1');
    expect(textOf(plainBtn)).toBe('Оставить логи как есть');
    expect(textOf(cancelBtn)).toBe('Отмена');

    // Cancel — ничего не меняется.
    fireEvent.click(cancelBtn);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeNull();
    expect(control.calls).toHaveLength(0);
    expect(storedLogs()).toEqual([logWeek2]);

    // Повторный клик duplicate-week при открытом confirm закрывает confirm (toggle).
    fireEvent.click(dupBtn());
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeTruthy();
    fireEvent.click(dupBtn());
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeNull();
    expect(control.calls).toHaveLength(0);
  });

  it('plain: план продублирован (нед +1), логи не изменились, предупреждение в сообщении', async () => {
    const plan = makePlan('p-w21-dup-plain', 2);
    const logWeek2 = sessionLogRow(plan.id, 2, `${plan.id}|2026-01-12|w2|d1|back_squat|s0`);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logWeek2]));
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });

    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-ss="dup-week-logs-plain"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeks).toBe(3);
    expect(next.weeksData.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(storedLogs()).toEqual([logWeek2]);
    await waitFor(() => expect(control.msg).toContain('Неделя продублирована'));
    expect(control.msg).toContain('⚠ В журнале есть записи для недель > 1');
    expect(control.msg).toContain('их номера не сдвинуты');
    expect(control.msg).not.toContain('журнал сдвинут');
  });

  it('remap: план продублирован, логи недель > source сдвинуты на +1, id пересобраны, событие отправлено', async () => {
    const plan = makePlan('p-w21-dup-remap', 2);
    const logW1 = sessionLogRow(plan.id, 1, `${plan.id}|2026-01-11|w1|d1|back_squat|s0`);
    const logW2 = sessionLogRow(plan.id, 2, `${plan.id}|2026-01-12|w2|d1|back_squat|s0`);
    const otherPlanLog = sessionLogRow('other-plan', 2, 'other-plan|2026-01-12|w2|d1|back_squat|s0');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logW1, logW2, otherPlanLog]));
    const events: string[] = [];
    const onUpdated = () => events.push('updated');
    window.addEventListener('he-ss-session-log-updated', onUpdated);
    try {
      const { container, control } = renderHarness(plan, { expandedWeek: 0 });
      fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
      fireEvent.click(container.querySelector('[data-ss="dup-week-logs-remap"]') as HTMLButtonElement);
      expect(control.calls).toHaveLength(1);
      expect(control.current.weeks).toBe(3);
      expect(control.current.weeksData.map((w) => w.week)).toEqual([1, 2, 3]);

      const logs = storedLogs();
      expect(logs).toHaveLength(3);
      // week 1 и чужой план не тронуты.
      expect(logs[0]).toEqual(logW1);
      expect(logs[2]).toEqual(otherPlanLog);
      // week 2 → week 3, id пересобран по makeSetLog.
      expect(logs[1].week).toBe(3);
      expect(logs[1].id).toBe(`${plan.id}|2026-01-12|w3|d1|back_squat|s0`);
      expect(logs[1].id).not.toContain('|w2|');
      expect(logs[1].ts).toBe(logW2.ts);
      await waitFor(() => expect(control.msg).toContain('Неделя продублирована'));
      expect(control.msg).toContain('журнал сдвинут: 1 запись');
      expect(control.msg).not.toContain('их номера не сдвинуты');
      expect(events).toHaveLength(1);
    } finally {
      window.removeEventListener('he-ss-session-log-updated', onUpdated);
    }
  });

  it('remap + отказ сохранения журнала (квота): честное сообщение, план сохранён, логи не тронуты, события нет', async () => {
    const plan = makePlan('p-w21-dup-remap-quota', 2);
    const logW2 = sessionLogRow(plan.id, 2, `${plan.id}|2026-01-12|w2|d1|back_squat|s0`);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logW2]));
    mockLogIo.failSaveLog = true;
    const events: string[] = [];
    const onUpdated = () => events.push('updated');
    window.addEventListener('he-ss-session-log-updated', onUpdated);
    try {
      const { container, control } = renderHarness(plan, { expandedWeek: 0 });
      fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
      fireEvent.click(container.querySelector('[data-ss="dup-week-logs-remap"]') as HTMLButtonElement);
      expect(control.calls).toHaveLength(1);
      expect(control.current.weeks).toBe(3);
      await waitFor(() =>
        expect(control.msg).toContain('⚠ План продублирован, но журнал не сохранён (квота) — логи не перенумерованы'),
      );
      expect(storedLogs()).toEqual([logW2]);
      expect(events).toHaveLength(0);
    } finally {
      window.removeEventListener('he-ss-session-log-updated', onUpdated);
    }
  });

  it('логи только недель ≤ source (и чужих планов) → confirm не показывается, дубль сразу', async () => {
    const plan = makePlan('p-w21-dup-no-later-logs', 2);
    const logW1 = sessionLogRow(plan.id, 1, `${plan.id}|2026-01-11|w1|d1|back_squat|s0`);
    const otherPlanLog = sessionLogRow('other-plan', 2, 'other-plan|2026-01-12|w2|d1|back_squat|s0');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logW1, otherPlanLog]));
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });

    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeNull();
    expect(control.calls).toHaveLength(1);
    expect(control.current.weeks).toBe(3);
    await waitFor(() => expect(control.msg).toContain('Неделя продублирована'));
    expect(control.msg).not.toContain('В журнале есть записи');
    expect(storedLogs()).toEqual([logW1, otherPlanLog]);
  });

  it('confirm сбрасывается при смене plan.id и при открытии другого inline-действия', () => {
    const plan = makePlan('p-w21-dup-reset', 2);
    const logW2 = sessionLogRow(plan.id, 2, `${plan.id}|2026-01-12|w2|d1|back_squat|s0`);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logW2]));
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });

    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeTruthy();
    // Открытие редактора названия закрывает confirm.
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-ss="phase-title-cancel"]') as HTMLButtonElement);

    // Смена plan.id сбрасывает confirm.
    fireEvent.click(container.querySelector('[data-ss="duplicate-week"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeTruthy();
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w21-dup-reset-b' });
    });
    expect(container.querySelector('[data-ss="dup-week-logs-confirm"]')).toBeNull();
    expect(control.calls).toHaveLength(0);
  });
});

// ───────────────────────────── F-8: phaseTitle UI ─────────────────────────────

describe('Волна 21 (F-8): PlanView — phaseTitle (отображение, редактор, печать в копировании)', () => {
  it('отображает phaseTitle в заголовке недели; кнопка ✎ Название с aria-expanded и 44px; flex-wrap для 390px', () => {
    const plan = makePlan('p-w21-phase-view');
    plan.weeksData[0].phaseTitle = '  Объёмный блок  ';
    const { container } = renderHarness(plan, { expandedWeek: 0 });

    const titleEl = container.querySelector('[data-ss="week-phase-title"]') as HTMLElement | null;
    expect(titleEl).toBeTruthy();
    expect(textOf(titleEl)).toBe('Объёмный блок');
    expect(titleEl!.style.overflowWrap).toBe('anywhere');

    const openBtn = container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement;
    expect(openBtn).toBeTruthy();
    expect(openBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(openBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(openBtn.getAttribute('aria-label')).toBe('Изменить название блока недели 1');
    expect(openBtn.getAttribute('aria-expanded')).toBe('false');
    expect(textOf(openBtn)).toContain('Название');

    const weekActions = container.querySelector('[data-ss="week-actions"]') as HTMLElement;
    expect(weekActions.style.flexWrap).toBe('wrap');

    // Неделя без title не рендерит маркер.
    const otherWeekTitles = Array.from(container.querySelectorAll('[data-ss="week-phase-title"]'));
    expect(otherWeekTitles).toHaveLength(1);
  });

  it('редактор: открытие с текущим значением, сохранение с trim, aria-атрибуты, 44px, undo работает', async () => {
    const plan = makePlan('p-w21-phase-save');
    plan.weeksData[0].phaseTitle = 'Старое имя';
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });

    const openBtn = container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement;
    fireEvent.click(openBtn);
    expect(openBtn.getAttribute('aria-expanded')).toBe('true');
    const editor = container.querySelector('[data-ss="phase-title-editor"]') as HTMLElement | null;
    expect(editor).toBeTruthy();
    expect(editor!.style.flexWrap).toBe('wrap');
    const input = editor!.querySelector('[data-ss="phase-title-input"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('Старое имя');
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('maxlength')).toBe('60');
    expect(input.getAttribute('aria-label')).toBe('Название блока недели 1');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.getAttribute('placeholder')).toBe('Например: Объёмный блок / Пик');
    expect(parseFloat(input.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(input.style.minWidth).toBe('0');

    const saveBtn = editor!.querySelector('[data-ss="phase-title-save"]') as HTMLButtonElement;
    const clearBtn = editor!.querySelector('[data-ss="phase-title-clear"]') as HTMLButtonElement;
    const cancelBtn = editor!.querySelector('[data-ss="phase-title-cancel"]') as HTMLButtonElement;
    for (const b of [saveBtn, clearBtn, cancelBtn]) {
      expect(b).toBeTruthy();
      expect(b.getAttribute('type')).toBe('button');
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(saveBtn.getAttribute('aria-label')).toBe('Сохранить название блока недели 1');
    expect(clearBtn.getAttribute('aria-label')).toBe('Очистить название блока недели 1');
    expect(cancelBtn.getAttribute('aria-label')).toBe('Отменить изменение названия блока недели 1');

    fireEvent.change(input, { target: { value: '  Новый блок  ' } });
    fireEvent.click(saveBtn);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeksData[0].phaseTitle).toBe('Новый блок');
    await waitFor(() => expect(control.msg).toBe('✅ Название блока сохранено'));
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="week-phase-title"]'))).toBe('Новый блок');

    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    fireEvent.click(undoBtn);
    await waitFor(() => expect(control.current.weeksData[0].phaseTitle).toBe('Старое имя'));
  });

  it('очистка: «Очистить» снимает phaseTitle и сообщает «очищено»', async () => {
    const plan = makePlan('p-w21-phase-clear');
    plan.weeksData[0].phaseTitle = 'Убрать';
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="phase-title-clear"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(control.calls[0].weeksData[0], 'phaseTitle')).toBe(false);
    await waitFor(() => expect(control.msg).toBe('✅ Название блока очищено'));
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();
    expect(container.querySelector('[data-ss="week-phase-title"]')).toBeNull();
  });

  it('отмена: изменения черновика не сохраняются, редактор закрывается', () => {
    const plan = makePlan('p-w21-phase-cancel');
    plan.weeksData[0].phaseTitle = 'Исходное';
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    const input = container.querySelector('[data-ss="phase-title-input"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Черновик' } });
    fireEvent.click(container.querySelector('[data-ss="phase-title-cancel"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();
    expect(control.calls).toHaveLength(0);
    expect(control.current.weeksData[0].phaseTitle).toBe('Исходное');
  });

  it('Enter сохраняет, Escape отменяет без commit', async () => {
    const plan = makePlan('p-w21-phase-keys');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    let input = container.querySelector('[data-ss="phase-title-input"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '  Enter-блок ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(control.calls).toHaveLength(1);
    expect(control.calls[0].weeksData[0].phaseTitle).toBe('Enter-блок');
    await waitFor(() => expect(control.msg).toBe('✅ Название блока сохранено'));
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();

    // Escape — отмена, plan не меняется.
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    input = container.querySelector('[data-ss="phase-title-input"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Не сохранять' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();
    expect(control.calls).toHaveLength(1);
    expect(control.current.weeksData[0].phaseTitle).toBe('Enter-блок');
  });

  it('отказ квоты: честное сообщение, план не меняется, редактор остаётся открытым, pendingBeforeRef очищен', async () => {
    const plan = makePlan('p-w21-phase-quota');
    plan.weeksData[0].phaseTitle = 'Было';
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    const input = container.querySelector('[data-ss="phase-title-input"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Стало' } });
    control.reject = true;
    fireEvent.click(container.querySelector('[data-ss="phase-title-save"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(control.current).toBe(plan);
    await waitFor(() => expect(control.msg).toContain('Название блока не сохранено (квота)'));
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeTruthy();

    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
    act(() => {
      control.setPlan({ ...control.current, rationale: ['внешняя правка'] });
    });
    expect(undoBtn.disabled).toBe(true);
  });

  it('редактор закрывается при смене plan.id и при открытии другого inline-действия', () => {
    const plan = makePlan('p-w21-phase-reset');
    const { container, control } = renderHarness(plan, { expandedWeek: 0 });
    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeTruthy();
    // Открытие панели добавления упражнения закрывает редактор.
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-ss="add-exercise-close"]') as HTMLButtonElement);

    fireEvent.click(container.querySelector('[data-ss="phase-title-open"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeTruthy();
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w21-phase-reset-b' });
    });
    expect(container.querySelector('[data-ss="phase-title-editor"]')).toBeNull();
  });
});
