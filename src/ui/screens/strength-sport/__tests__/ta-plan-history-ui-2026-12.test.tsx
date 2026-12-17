/**
 * ta-plan-history-ui-2026-12.test.tsx — UI верхнего уровня PlanView ТА/стронга (Волна 6):
 *  - undo/redo правок через harness-родителя (onUpdateEx / onUpdatePlan / onReplaceExercise);
 *  - отказ onUpdatePlan (false) → сообщение, история не меняется;
 *  - смена plan.id сбрасывает историю;
 *  - сдвиг дат цикла (+1д / −1н) с записью в историю и без мутации исходника;
 *  - прогресс недель по журналу localStorage (he_ss_session_log_v1);
 *  - сравнение недель через kit-селекты (StrengthPopupSelect).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  buildWeekProgress,
  comparePlanWeeks,
} from '../../../../engines/strength-sport/strength-sport-plan-history.engine';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { shiftIsoDate } from '../../../../core/local-date';
import type { StrengthSportPlan, StrengthSportInput } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WORK_MAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function makeUiPlan(id: string, over: Partial<StrengthSportInput> = {}): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    daysPerWeek: 2,
    bodyweight: 80,
    sex: 'male',
    workMax: WORK_MAX,
    startDate: '2026-03-01',
    competitionDate: '2026-04-15',
    ...over,
  } as StrengthSportInput) as StrengthSportPlan;
  return { ...built, id };
}

function renderHarness(initial: StrengthSportPlan, opts: { viaReplace?: boolean } = {}) {
  const control = {
    rejectWhole: false,
    wholeCalls: 0,
    current: initial,
    setPlan: (_p: StrengthSportPlan) => {},
    msgCalls: [] as string[],
  };

  function Harness() {
    const [plan, setPlanState] = React.useState<StrengthSportPlan>(initial);
    const [msg, setMsgState] = React.useState('');
    control.current = plan;
    control.setPlan = (p: StrengthSportPlan) => setPlanState(p);

    const applyWhole = (next: StrengthSportPlan) => {
      control.wholeCalls += 1;
      if (control.rejectWhole) return false;
      setPlanState(next);
      return true;
    };
    const setMsg = (s: string) => {
      control.msgCalls.push(s);
      setMsgState(s);
    };
    const updateEx: PlanViewProps['onUpdateEx'] = (wkIdx, day, exId, patch) => {
      setPlanState((prev) => {
        const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
        const ex = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day)?.exercises.find((e) => e.id === exId);
        if (!ex) return prev;
        if (patch.weight != null) {
          ex.weight = patch.weight;
          ex.workSets = ex.workSets.map((s) => ({ ...s, weight: patch.weight! }));
        }
        if (patch.reps != null) ex.reps = patch.reps;
        if (patch.rir != null) ex.rir = patch.rir;
        return copy;
      });
    };
    const updateSet: PlanViewProps['onUpdateSet'] = (wkIdx, day, exId, setIdx, patch) => {
      setPlanState((prev) => {
        const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
        const ex = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day)?.exercises.find((e) => e.id === exId);
        if (!ex || !ex.workSets[setIdx]) return prev;
        if (patch.weight != null) ex.workSets[setIdx].weight = patch.weight;
        if (patch.reps != null) ex.workSets[setIdx].reps = patch.reps;
        return copy;
      });
    };

    const props: PlanViewProps = {
      plan,
      mode: plan.mode,
      modeColor: '#00e68a',
      days: 2,
      bodyweight: 80,
      sex: 'male',
      outside: null,
      outsideMetrics: null,
      expandedWeek: 0,
      onToggleWeek: vi.fn(),
      onUpdateEx: updateEx,
      onUpdateSet: updateSet,
      onMoveEx: vi.fn(),
      onUpdatePlan: opts.viaReplace ? undefined : applyWhole,
      onReplaceExercise: opts.viaReplace ? applyWhole : undefined,
      onMedleyChange: vi.fn(),
      annual: null,
      onAnnualChange: vi.fn(),
      annualCycleSel: null,
      onAnnualCycleSel: vi.fn(),
      rankedCycles: [],
      msg,
      setMsg,
      seasonGppWeeks: 4,
      setSeasonGppWeeks: vi.fn(),
      seasonTransWeeks: 2,
      setSeasonTransWeeks: vi.fn(),
      onExportProgram: vi.fn(),
      onBuildSeason: vi.fn(),
      onBuildAnnualFromCycles: vi.fn(),
    };
    return <StrengthSportPlanView {...props} />;
  }

  const view = render(<Harness />);
  return { view, control };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function firstExerciseCard(container: HTMLElement): HTMLElement {
  const card = container.querySelector('[data-ss="exercise"]') as HTMLElement | null;
  if (!card) throw new Error('нет карточки упражнения [data-ss="exercise"]');
  return card;
}

function button(container: HTMLElement, sel: string): HTMLButtonElement {
  const el = container.querySelector(sel) as HTMLButtonElement | null;
  if (!el) throw new Error(`нет кнопки ${sel}`);
  return el;
}

describe('PlanView Волна 6: undo/redo правок', () => {
  it('изменение веса через UI → undo возвращает прежнее значение, redo повторяет; исходник не мутирован', async () => {
    const initial = makeUiPlan('plan-ui-undo');
    const initialSnapshot = JSON.stringify(initial);
    const { view, control } = renderHarness(initial);
    const { container } = view;
    const ex0 = initial.weeksData[0].sessions[0].exercises[0];
    const exName = ex0.name;
    const weight0 = ex0.weight;

    const undoBtn = button(container, '[data-ss="plan-undo"]');
    const redoBtn = button(container, '[data-ss="plan-redo"]');
    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);
    expect(parseFloat(undoBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(redoBtn.style.minHeight)).toBeGreaterThanOrEqual(44);

    const card = firstExerciseCard(container);
    const weightInput = within(card).getByLabelText(`Вес: ${exName}`) as HTMLInputElement;
    expect(weightInput.value).toBe(String(weight0));
    fireEvent.change(weightInput, { target: { value: '77.5' } });

    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(77.5));
    await waitFor(() => expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(false));
    expect((within(firstExerciseCard(container)).getByLabelText(`Вес: ${exName}`) as HTMLInputElement).value).toBe(
      '77.5',
    );

    fireEvent.click(button(container, '[data-ss="plan-undo"]'));
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(weight0));
    await waitFor(() => expect(button(container, '[data-ss="plan-redo"]').disabled).toBe(false));
    expect((within(firstExerciseCard(container)).getByLabelText(`Вес: ${exName}`) as HTMLInputElement).value).toBe(
      String(weight0),
    );
    expect(container.querySelector('[data-ss="history-msg"]')?.textContent || '').toContain('↶ Правка отменена');
    expect(control.msgCalls).toContain('↶ Правка отменена');

    fireEvent.click(button(container, '[data-ss="plan-redo"]'));
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(77.5));
    expect(container.querySelector('[data-ss="history-msg"]')?.textContent || '').toContain('↷ Правка повторена');
    expect(control.msgCalls).toContain('↷ Правка повторена');

    // Исходный план, переданный в рендер, не мутирован.
    expect(JSON.stringify(initial)).toBe(initialSnapshot);
  });

  it('fallback на onReplaceExercise (без onUpdatePlan): undo/redo работают через него', async () => {
    const initial = makeUiPlan('plan-ui-replace-fallback');
    const { view, control } = renderHarness(initial, { viaReplace: true });
    const { container } = view;
    const exName = initial.weeksData[0].sessions[0].exercises[0].name;
    const weight0 = initial.weeksData[0].sessions[0].exercises[0].weight;

    const card = firstExerciseCard(container);
    fireEvent.change(within(card).getByLabelText(`Вес: ${exName}`), { target: { value: '64' } });
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(64));
    await waitFor(() => expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(false));

    fireEvent.click(button(container, '[data-ss="plan-undo"]'));
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(weight0));
    expect(control.wholeCalls).toBe(1);
  });

  it('onUpdatePlan вернул false → сообщение об ошибке, план и история не меняются', async () => {
    const initial = makeUiPlan('plan-ui-reject');
    const { view, control } = renderHarness(initial);
    const { container } = view;
    const exName = initial.weeksData[0].sessions[0].exercises[0].name;

    fireEvent.change(within(firstExerciseCard(container)).getByLabelText(`Вес: ${exName}`), {
      target: { value: '88' },
    });
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(88));
    await waitFor(() => expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(false));

    control.rejectWhole = true;
    const msgBefore = control.msgCalls.length;
    fireEvent.click(button(container, '[data-ss="plan-undo"]'));

    await waitFor(() =>
      expect(container.querySelector('[data-ss="history-msg"]')?.textContent || '').toContain('Правка не сохранена'),
    );
    expect(control.msgCalls.slice(msgBefore)).toContain('⚠ Правка не сохранена');
    expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(88);
    expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(false);
    expect(button(container, '[data-ss="plan-redo"]').disabled).toBe(true);
    expect(control.msgCalls).not.toContain('↶ Правка отменена');
  });

  it('смена plan.id сбрасывает историю — кнопки снова disabled', async () => {
    const initial = makeUiPlan('plan-ui-id-a');
    const { view, control } = renderHarness(initial);
    const { container } = view;
    const exName = initial.weeksData[0].sessions[0].exercises[0].name;

    fireEvent.change(within(firstExerciseCard(container)).getByLabelText(`Вес: ${exName}`), {
      target: { value: '71' },
    });
    await waitFor(() => expect(control.current.weeksData[0].sessions[0].exercises[0].weight).toBe(71));
    await waitFor(() => expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(false));

    act(() => {
      control.setPlan({ ...control.current, id: 'plan-ui-id-b' });
    });

    await waitFor(() => expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(true));
    expect(button(container, '[data-ss="plan-redo"]').disabled).toBe(true);
    expect(container.querySelector('[data-ss="history-msg"]')).toBeNull();
  });
});

describe('PlanView Волна 6: сдвиг дат цикла', () => {
  it('+1д и −1н сдвигают startDate/competitionDate/даты сессий, пишутся в историю и не мутируют исходник', async () => {
    const initial = makeUiPlan('plan-ui-shift');
    const initialSnapshot = JSON.stringify(initial);
    const { view, control } = renderHarness(initial);
    const { container } = view;

    const start0 = initial.inputSnapshot!.startDate!;
    expect(start0).toBe('2026-03-01');
    expect(initial.inputSnapshot!.competitionDate).toBe('2026-04-15');
    const sessionDates0 = initial.weeksData.flatMap((w) => w.sessions.map((s) => s.date));
    expect(sessionDates0.some((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))).toBe(true);
    expect(container.querySelector('[data-ss="date-shift-start"]')?.textContent || '').toContain('Старт: 2026-03-01');

    const plusDay = button(container, '[data-ss="shift-plus-day"]');
    expect(parseFloat(plusDay.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(plusDay);

    await waitFor(() => expect(control.current.inputSnapshot!.startDate).toBe('2026-03-02'));
    expect(control.current.inputSnapshot!.competitionDate).toBe('2026-04-16');
    const dates1 = control.current.weeksData.flatMap((w) => w.sessions.map((s) => s.date));
    expect(dates1).toEqual(
      sessionDates0.map((d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? shiftIsoDate(d, 1) : d)),
    );
    expect(container.querySelector('[data-ss="date-shift-start"]')?.textContent || '').toContain('Старт: 2026-03-02');
    expect(JSON.stringify(initial)).toBe(initialSnapshot);

    // Сдвиг записан в историю: undo возвращает исходные даты.
    await waitFor(() => expect(button(container, '[data-ss="plan-undo"]').disabled).toBe(false));
    fireEvent.click(button(container, '[data-ss="plan-undo"]'));
    await waitFor(() => expect(control.current.inputSnapshot!.startDate).toBe('2026-03-01'));
    expect(control.current).toEqual(initial);

    // −1 неделя от восстановленного плана.
    fireEvent.click(button(container, '[data-ss="shift-minus-week"]'));
    await waitFor(() => expect(control.current.inputSnapshot!.startDate).toBe('2026-02-22'));
    expect(control.current.inputSnapshot!.competitionDate).toBe('2026-04-08');
    const datesMinusWeek = control.current.weeksData.flatMap((w) => w.sessions.map((s) => s.date));
    expect(datesMinusWeek).toEqual(
      sessionDates0.map((d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? shiftIsoDate(d, -7) : d)),
    );
    expect(JSON.stringify(initial)).toBe(initialSnapshot);
  });

  it('без валидной startDate → сообщение, onUpdatePlan не вызывается', () => {
    const base = makeUiPlan('plan-ui-nodate');
    const noDate: StrengthSportPlan = {
      ...base,
      inputSnapshot: { ...base.inputSnapshot!, startDate: undefined },
    };
    const { view, control } = renderHarness(noDate);
    const { container } = view;
    expect(container.querySelector('[data-ss="date-shift-start"]')?.textContent || '').toContain('Старт: —');

    fireEvent.click(button(container, '[data-ss="shift-plus-day"]'));
    expect(control.wholeCalls).toBe(0);
    expect(control.msgCalls).toContain('⚠ Дата старта не задана или некорректна');
    expect(container.textContent || '').toContain('⚠ Дата старта не задана или некорректна');
  });
});

describe('PlanView Волна 6: прогресс недель по журналу', () => {
  it('без логов — 0% и полоса 0; с логами в localStorage — текст/полоса по buildWeekProgress', async () => {
    const plan = makeUiPlan('plan-ui-progress');
    const emptyProg = buildWeekProgress(plan, []);
    expect(emptyProg.length).toBe(plan.weeksData.length);
    expect(emptyProg[0].plannedSets).toBeGreaterThanOrEqual(2);

    const noLogs = renderHarness(plan);
    const wp0 = noLogs.view.container.querySelector('[data-ss="week-progress"][data-week="1"]') as HTMLElement | null;
    expect(wp0).toBeTruthy();
    expect(noLogs.view.container.querySelectorAll('[data-ss="week-progress"]').length).toBe(plan.weeksData.length);
    expect(wp0!.textContent || '').toContain(`Выполнено 0/${emptyProg[0].plannedSets} сетов · 0%`);
    expect(wp0!.textContent || '').not.toContain('сделано');
    const bar0 = wp0!.querySelector('[role="progressbar"]') as HTMLElement | null;
    expect(bar0).toBeTruthy();
    expect(bar0!.getAttribute('aria-valuemin')).toBe('0');
    expect(bar0!.getAttribute('aria-valuemax')).toBe('100');
    expect(bar0!.getAttribute('aria-valuenow')).toBe('0');
    const fill0 = bar0!.firstElementChild as HTMLElement;
    expect(fill0.style.width).toBe('0%');
    expect(parseFloat(fill0.style.height)).toBeGreaterThanOrEqual(6);
    noLogs.view.unmount();

    // Логи в localStorage (ключ движка журнала) — для недели 1, плюс чужой planId.
    const s0 = plan.weeksData[0].sessions[0];
    const ex0 = s0.exercises[0];
    const baseLog: Omit<SSessionSetLog, 'id' | 'setIndex' | 'made' | 'actualReps' | 'missedReps'> = {
      planId: plan.id,
      date: '2026-03-01',
      week: 1,
      day: s0.day,
      sessionTag: s0.sessionTag,
      exerciseId: ex0.id,
      exerciseName: ex0.name,
      targetWeightKg: 80,
      targetReps: 5,
      actualWeightKg: 80,
      actualReps: 5,
      ts: 1000,
    };
    const logs: Array<Partial<SSessionSetLog>> = [
      { ...baseLog, id: 'l1', setIndex: 0, made: true, missedReps: 0 },
      { ...baseLog, id: 'l2', setIndex: 1, made: false, actualReps: 3, missedReps: 2 },
      { ...baseLog, id: 'foreign', planId: 'other-plan', setIndex: 2, made: true, missedReps: 0 },
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const expected = buildWeekProgress(plan, logs)[0];
    expect(expected.doneSets).toBe(2);
    expect(expected.madeSets).toBe(1);

    const withLogs = renderHarness(plan);
    const wp1 = withLogs.view.container.querySelector('[data-ss="week-progress"][data-week="1"]') as HTMLElement | null;
    expect(wp1).toBeTruthy();
    expect(wp1!.textContent || '').toContain(`Выполнено 2/${expected.plannedSets} сетов · ${expected.donePct}%`);
    expect(wp1!.textContent || '').toContain(`сделано ${expected.madeSets} (${expected.madePct}%)`);
    expect(wp1!.textContent || '').toContain(`тоннаж ${expected.tonnageDoneKg}/${expected.tonnagePlannedKg} кг`);
    const bar1 = wp1!.querySelector('[role="progressbar"]') as HTMLElement | null;
    expect(bar1).toBeTruthy();
    expect(bar1!.getAttribute('aria-valuenow')).toBe(String(expected.donePct));
    const fill1 = bar1!.firstElementChild as HTMLElement;
    expect(fill1.style.width).toBe(`${expected.donePct}%`);
    expect(parseFloat(fill1.style.height)).toBeGreaterThanOrEqual(6);
  });

  it('запись сета через раннер (onLogChange) обновляет прогресс недели без смены плана', async () => {
    const plan = makeUiPlan('plan-ui-progress-live');
    const planSnapshot = JSON.stringify(plan);
    const { view, control } = renderHarness(plan);
    const { container } = view;
    const wpBefore = container.querySelector('[data-ss="week-progress"][data-week="1"]')!.textContent || '';
    expect(wpBefore).toContain('Выполнено 0/');

    fireEvent.click(screen.getByRole('button', { name: /🏋 Тренировка/ }));
    const made = container.querySelector('[data-ss="made-btn"]') as HTMLButtonElement | null;
    expect(made).toBeTruthy();
    fireEvent.click(made!);

    await waitFor(() => {
      const txt = container.querySelector('[data-ss="week-progress"][data-week="1"]')!.textContent || '';
      expect(txt).not.toContain('Выполнено 0/');
    });
    // Волна 11: «Профиль интенсивности» получает logs={sessionLogs} и обновляет факт по журналу.
    const intensityRoot = container.querySelector('[data-ss="plan-intensity"]') as HTMLElement | null;
    expect(intensityRoot).toBeTruthy();
    const intensityHead = intensityRoot!.querySelector('.ss-sec-head') as HTMLElement | null;
    if (intensityHead && intensityHead.getAttribute('aria-expanded') === 'false') fireEvent.click(intensityHead);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="plan-intensity-fact-total"]')?.textContent || '').toContain(
        'Факт по журналу: 1/1',
      );
    });
    // План не пересобирался/не менялся — обновился только журнал сессий.
    expect(JSON.stringify(control.current)).toBe(planSnapshot);
  });
});

describe('PlanView Волна 6: сравнение недель', () => {
  it('по умолчанию A=1-я, B=последняя; значения из движка; смена A через kit-селект пересчитывает', async () => {
    const plan = makeUiPlan('plan-ui-compare', { weeks: 3 });
    const { view } = renderHarness(plan);
    const { container } = view;

    const compare = container.querySelector('[data-ss="weeks-compare"]') as HTMLElement | null;
    expect(compare).toBeTruthy();
    const result = compare!.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement | null;
    expect(result).toBeTruthy();

    const exp13 = comparePlanWeeks(plan, 1, 3);
    expect(exp13.a).not.toBeNull();
    expect(exp13.b).not.toBeNull();
    expect(exp13.deltas).not.toBeNull();
    expect(result!.textContent || '').toContain('Неделя A · 1');
    expect(result!.textContent || '').toContain('Неделя B · 3');

    const cells = (root: HTMLElement, metric: string) => {
      const row = root.querySelector(`[data-ss="compare-row"][data-metric="${metric}"]`) as HTMLElement | null;
      expect(row).toBeTruthy();
      return Array.from(row!.querySelectorAll('span')).map((s) => s.textContent || '');
    };
    const signed = (n: number) => {
      const v = Math.round((Number(n) || 0) * 10) / 10;
      return `${v > 0 ? '+' : ''}${v}`;
    };
    expect(cells(result!, 'sets').slice(1)).toEqual([
      String(exp13.a!.sets),
      String(exp13.b!.sets),
      signed(exp13.deltas!.sets),
    ]);
    expect(cells(result!, 'tonnage')).toContain(`${exp13.a!.tonnageKg} кг`);
    expect(cells(result!, 'tonnage')).toContain(`${exp13.b!.tonnageKg} кг`);
    expect(cells(result!, 'topWeight')).toContain(`${exp13.a!.topWeightKg} кг`);
    expect(cells(result!, 'topWeight')).toContain(`${exp13.b!.topWeightKg} кг`);
    expect(cells(result!, 'phase')[1]).toBeTruthy();
    expect(cells(result!, 'phase')[2]).toBeTruthy();

    // Меняем A на неделю 2 через StrengthPopupSelect.
    fireEvent.click(within(compare!).getByRole('button', { name: 'Неделя A' }));
    const dialog = await screen.findByRole('dialog', { name: 'Неделя A' });
    fireEvent.click(within(dialog).getByText('Неделя 2'));

    await waitFor(() => {
      const resultAfter = container.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement | null;
      expect(resultAfter).toBeTruthy();
      expect(resultAfter!.textContent || '').toContain('Неделя A · 2');
    });
    const exp23 = comparePlanWeeks(plan, 2, 3);
    const resultAfter = container.querySelector('[data-ss="weeks-compare-result"]') as HTMLElement;
    expect(cells(resultAfter, 'sets').slice(1)).toEqual([
      String(exp23.a!.sets),
      String(exp23.b!.sets),
      signed(exp23.deltas!.sets),
    ]);
  });

  it('меньше 2 недель → «Нужно минимум 2 недели», без таблицы результата', () => {
    const base = makeUiPlan('plan-ui-one-week');
    const oneWeek: StrengthSportPlan = {
      ...base,
      weeks: 1,
      weeksData: [base.weeksData[0]],
    };
    const { view } = renderHarness(oneWeek);
    const compare = view.container.querySelector('[data-ss="weeks-compare"]') as HTMLElement | null;
    expect(compare).toBeTruthy();
    expect(compare!.textContent || '').toContain('Нужно минимум 2 недели');
    expect(compare!.querySelector('[data-ss="weeks-compare-result"]')).toBeNull();
  });
});
