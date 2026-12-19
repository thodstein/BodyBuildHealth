/**
 * ss-wave18-planview-safety-occurrence.test.tsx — волна 18 (ТА/стронг UI, PlanView/Constructor):
 *  - safety-гейт: сохранённая отметка боли учитывает критерии возврата (morningStiffness/
 *    plyoTolerated) через evaluateReturnCriteriaSS/scaleUpGateSS → stop с причиной;
 *    зелёная с утром и закрытыми критериями не блокирует;
 *  - override-ключ включает id+текст сигнала: смена причины внутри того же id
 *    (красная боль → hard red flag; жёлтая боль → мягкий флаг) сбрасывает override;
 *    успешное gated-действие (калибровка ПМ / пересборка остатка) тоже сбрасывает override;
 *  - occurrence для всех правок упражнения: в сессии с двумя back_squat правка
 *    веса/повторов/RIR/подхода/↑↓/«Заменить» со второй карточки меняет именно второе
 *    вхождение (первое нетронуто), панель замены — только на выбранной карточке.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
} from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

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

function renderHarness(initial: StrengthSportPlan) {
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
    control.current = plan;
    control.msg = msg;
    control.setPlan = (p: StrengthSportPlan) => setPlanState(p);
    const props = baseProps(plan, {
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

function makeWlPlan(id: string): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: {
      snatch: 100,
      cleanJerk: 120,
      backSquat: 150,
      frontSquat: 125,
      deadlift: 190,
      overheadPress: 70,
    },
  } as any) as StrengthSportPlan;
  return { ...built, id };
}

function planLog(planId: string) {
  return {
    id: `log-${planId}`,
    planId,
    date: '2026-12-15',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 95,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1000,
  };
}

/** Логи недели 1 плана с фактическим весом ×scale (для успешной пересборки остатка). */
function logsForPlanWeek(plan: StrengthSportPlan, scale: number) {
  const out: any[] = [];
  let seq = 0;
  const week = plan.weeksData[0];
  for (const sess of week.sessions) {
    for (const ex of sess.exercises) {
      ex.workSets.forEach((ws, setIndex) => {
        const targetWeightKg = Number(ws.weight) || 0;
        const targetReps = Number(ws.reps) || 0;
        out.push({
          id: `${plan.id}|w1|d${sess.day}|${ex.id}|s${setIndex}`,
          planId: plan.id,
          date: '2026-12-15',
          week: 1,
          day: sess.day,
          sessionTag: sess.sessionTag,
          exerciseId: ex.id,
          exerciseName: ex.name,
          setIndex,
          targetWeightKg,
          targetReps,
          actualWeightKg: targetWeightKg > 0 ? targetWeightKg * scale : targetWeightKg,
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

const EMPTY_FLAGS = { acutePain: false, swelling: false, numbness: false, jointClickPain: false };

const RED_PAIN = {
  location: 'patellar',
  during010: 7,
  nextMorning010: 2,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { ...EMPTY_FLAGS },
  morningStiffness: null,
  plyoTolerated: null,
};

const YELLOW_PAIN = {
  location: 'achilles',
  during010: 2,
  nextMorning010: 2,
  nightPain: false,
  sharp: false,
  weeksRising: true,
  flags: { ...EMPTY_FLAGS },
};

const HARD_FLAG = {
  location: 'shoulder',
  during010: 0,
  nextMorning010: 0,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { ...EMPTY_FLAGS, acutePain: true },
  morningStiffness: null,
  plyoTolerated: null,
};

const SOFT_FLAG = {
  location: 'shoulder',
  during010: 1,
  nextMorning010: 1,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { ...EMPTY_FLAGS, jointClickPain: true },
  morningStiffness: null,
  plyoTolerated: null,
};

function safetyItem(container: HTMLElement, id: 'safety_stop' | 'safety_caution'): HTMLElement | null {
  return container.querySelector(`[data-closed-loop-item="${id}"]`) as HTMLElement | null;
}

function buttons(container: HTMLElement) {
  return {
    replan: container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement,
    apply: container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement,
  };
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
    sessionTag: 'snatch_day',
    character: 'тяж',
    durationMin: 60,
    exercises,
  };
}

/** Сессия с двумя back_squat (A и B): вторая карточка — occurrence=1. */
function makeOccPlan(id = 'p-w18-occ'): StrengthSportPlan {
  const exA = mkEx('back_squat', 'Присед A', [mkSet(120, 3, 2, { pct: 80 }), mkSet(110, 3, 3, { pct: 73 })]);
  const exB = mkEx('back_squat', 'Присед B', [mkSet(100, 5, 2, { pct: 70 }), mkSet(95, 5, 3, { pct: 66 })], {
    reps: '5',
    weight: 100,
  });
  return {
    id,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [mkSession(1, 1, [exA, exB])],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        sessions: [mkSession(2, 1, [mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })])])],
      },
    ],
    workMax: { ...WORK_MAX },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      equipment: ['barbell'],
      workMax: { ...WORK_MAX },
    },
  } as any;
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

describe('Волна 18: PlanView — safety-гейт учитывает критерии возврата', () => {
  it('утренняя скованность worse при зелёной боли (0/0) → stop «критерии возврата не выполнены», кнопки disabled', () => {
    const plan = makeWlPlan('p-w18-crit-stiff');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 0,
        nextMorning010: 0,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { ...EMPTY_FLAGS },
        morningStiffness: 'worse',
        plyoTolerated: null,
      }),
    );
    const { container } = renderHarness(plan);
    const stop = safetyItem(container, 'safety_stop');
    expect(stop).toBeTruthy();
    expect(textOf(stop)).toContain('критерии возврата не выполнены');
    expect(textOf(stop)).toContain('Утренняя скованность');
    expect(safetyItem(container, 'safety_caution')).toBeNull();
    const { replan, apply } = buttons(container);
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);
    expect(container.querySelector('[data-ss="safety-raise-hint"]')).toBeTruthy();
  });

  it('плиометрика не переносится (plyoTolerated:false, 0/0) → stop; формат {input, flags} тоже учитывает критерии', () => {
    const plan = makeWlPlan('p-w18-crit-plyo');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'achilles',
        during010: 0,
        nextMorning010: 0,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { ...EMPTY_FLAGS },
        morningStiffness: 'better',
        plyoTolerated: false,
      }),
    );
    const first = renderHarness(plan);
    const stop = safetyItem(first.container, 'safety_stop');
    expect(stop).toBeTruthy();
    expect(textOf(stop)).toContain('критерии возврата не выполнены');
    expect(textOf(stop)).toContain('Плиометрика');
    expect(buttons(first.container).replan.disabled).toBe(true);
    first.unmount();

    // Вложенный формат { input, flags } (как сохранённые hard red flags) тоже читает критерии.
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        input: { location: 'patellar', during010: 0, nextMorning010: 0, morningStiffness: 'worse' },
        flags: { ...EMPTY_FLAGS },
      }),
    );
    const second = renderHarness(plan);
    const stop2 = safetyItem(second.container, 'safety_stop');
    expect(stop2).toBeTruthy();
    expect(textOf(stop2)).toContain('критерии возврата не выполнены');
  });

  it('полностью зелёная отметка с утром и закрытыми критериями → safety не блокирует', () => {
    const plan = makeWlPlan('p-w18-crit-green');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 0,
        nextMorning010: 0,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { ...EMPTY_FLAGS },
        morningStiffness: 'better',
        plyoTolerated: true,
      }),
    );
    const { container } = renderHarness(plan);
    expect(safetyItem(container, 'safety_stop')).toBeNull();
    expect(safetyItem(container, 'safety_caution')).toBeNull();
    const { replan, apply } = buttons(container);
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);
    expect(container.querySelector('[data-ss="safety-raise-hint"]')).toBeNull();
  });
});

describe('Волна 18: PlanView — override сбрасывается при смене причины и после gated-действия', () => {
  it('красная боль → override → тот же id safety_stop, но hard red flag → override сброшен, кнопки снова disabled', async () => {
    const plan = makeWlPlan('p-w18-ovr-red');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_PAIN));
    const { container } = renderHarness(plan);
    const { replan, apply } = buttons(container);
    expect(safetyItem(container, 'safety_stop')).toBeTruthy();
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);

    fireEvent.click(container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeTruthy();
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);

    // Меняем причину внутри того же id safety_stop: красная боль → hard red flag.
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(HARD_FLAG));
    act(() => {
      window.dispatchEvent(new Event('he-ss-pain-updated'));
    });
    await waitFor(() => expect(textOf(safetyItem(container, 'safety_stop'))).toContain('острая боль'));
    expect(safetyItem(container, 'safety_stop')).toBeTruthy();
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);
  });

  it('жёлтая боль → override → тот же id safety_caution, но мягкий красный флаг → override сброшен', async () => {
    const plan = makeWlPlan('p-w18-ovr-yellow');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(YELLOW_PAIN));
    const { container } = renderHarness(plan);
    const { replan, apply } = buttons(container);
    expect(safetyItem(container, 'safety_caution')).toBeTruthy();
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);

    fireEvent.click(container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeTruthy();
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);

    // Меняем причину внутри того же id safety_caution: жёлтая боль → мягкий флаг (щелчки с болью).
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(SOFT_FLAG));
    act(() => {
      window.dispatchEvent(new Event('he-ss-pain-updated'));
    });
    await waitFor(() => expect(textOf(safetyItem(container, 'safety_caution'))).toContain('щелчки с болью'));
    expect(safetyItem(container, 'safety_caution')).toBeTruthy();
    expect(safetyItem(container, 'safety_stop')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);
  });

  it('после успешного применения калибровки ПМ ручной override сбрасывается (сигнал снова гейтит)', async () => {
    const plan = makeWlPlan('p-w18-ovr-apply');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_PAIN));
    const { container, control } = renderHarness(plan);
    const { replan, apply } = buttons(container);
    expect(apply).toBeTruthy();
    fireEvent.click(container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeTruthy();
    expect(apply.disabled).toBe(false);

    fireEvent.click(apply);
    expect(control.calls).toHaveLength(1);
    await waitFor(() => expect(container.querySelector('[data-ss="pm-calibration-applied"]')).toBeTruthy());
    await waitFor(() => expect(container.querySelector('[data-ss="safety-override-active"]')).toBeNull());
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();
    expect(safetyItem(container, 'safety_stop')).toBeTruthy();
    const after = buttons(container);
    expect(after.replan.disabled).toBe(true);
    if (after.apply) expect(after.apply.disabled).toBe(true);
  });

  it('после успешной пересборки остатка ручной override сбрасывается', async () => {
    const plan = makeWlPlan('p-w18-ovr-replan');
    const logs = logsForPlanWeek(plan, 1.1);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_PAIN));
    const { container, control } = renderHarness(plan);
    const { replan } = buttons(container);
    expect(replan.disabled).toBe(true);
    fireEvent.click(container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeTruthy();
    expect(replan.disabled).toBe(false);

    fireEvent.click(replan);
    expect(control.calls).toHaveLength(1);
    await waitFor(() => expect(control.msg).toContain('Остаток пересобран'));
    await waitFor(() => expect(container.querySelector('[data-ss="replan-status"]')).toBeTruthy());
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();
    expect(safetyItem(container, 'safety_stop')).toBeTruthy();
    expect(buttons(container).replan.disabled).toBe(true);
  });
});

describe('Волна 18: occurrence — правки дублей id в сессии (PlanView + Constructor)', () => {
  it(
    'вес/повторы/RIR/подход/↑↓/«Заменить» со второй карточки back_squat меняют только второе вхождение',
    async () => {
      const plan = makeOccPlan('p-w18-occ');
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          expect(container.querySelectorAll('[data-ss="exercise"]').length).toBeGreaterThanOrEqual(2);
        },
        { timeout: 10000 },
      );

      // Вес: вторая карточка (occurrence=1) — первое вхождение не тронуто.
      let cardB = findCard(container, 'Присед B');
      const weightInput = within(cardB).getByLabelText('Вес: Присед B') as HTMLInputElement;
      weightInput.focus();
      fireEvent.change(weightInput, { target: { value: '115' } });
      fireEvent.blur(weightInput);
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex[1].weight).toBe(115);
          expect(ex[1].workSets.every((s) => s.weight === 115)).toBe(true);
          expect(ex[0].weight).toBe(120);
          expect(ex[0].workSets.map((s) => s.weight)).toEqual([120, 110]);
        },
        { timeout: 8000 },
      );

      // Повторы: только второе вхождение.
      cardB = findCard(container, 'Присед B');
      const repsInput = within(cardB).getByLabelText('Повторы: Присед B') as HTMLInputElement;
      repsInput.focus();
      fireEvent.change(repsInput, { target: { value: '6' } });
      fireEvent.blur(repsInput);
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex[1].reps).toBe('6');
          expect(ex[1].workSets.every((s) => s.reps === 6)).toBe(true);
          expect(ex[0].reps).toBe('3');
          expect(ex[0].workSets.every((s) => s.reps === 3)).toBe(true);
        },
        { timeout: 8000 },
      );

      // RIR: только второе вхождение.
      cardB = findCard(container, 'Присед B');
      const rirInput = within(cardB).getByLabelText('RIR: Присед B') as HTMLInputElement;
      rirInput.focus();
      fireEvent.change(rirInput, { target: { value: '1' } });
      fireEvent.blur(rirInput);
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex[1].rir).toBe(1);
          expect(ex[1].workSets.every((s) => s.rir === 1)).toBe(true);
          expect(ex[0].rir).toBe(2);
          expect(ex[0].workSets.every((s) => s.rir !== 1)).toBe(true);
        },
        { timeout: 8000 },
      );

      // Подход (onUpdateSet): вес первого подхода второй карточки.
      cardB = findCard(container, 'Присед B');
      const setWeight = within(cardB).getByLabelText('Подход 1 вес') as HTMLInputElement;
      setWeight.focus();
      fireEvent.change(setWeight, { target: { value: '105' } });
      fireEvent.blur(setWeight);
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex[1].workSets[0].weight).toBe(105);
          expect(ex[0].workSets[0].weight).toBe(120);
        },
        { timeout: 8000 },
      );

      // ↑ со второй карточки: меняется порядок [A, B] → [B, A] (occurrence=1, не первый).
      cardB = findCard(container, 'Присед B');
      fireEvent.click(within(cardB).getByLabelText('Выше: Присед B'));
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex.map((e) => e.name)).toEqual(['Присед B', 'Присед A']);
        },
        { timeout: 8000 },
      );

      // ↓ с первой карточки (occurrence=0): возвращает порядок [A, B].
      const cardBTop = findCard(container, 'Присед B');
      fireEvent.click(within(cardBTop).getByLabelText('Ниже: Присед B'));
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex.map((e) => e.name)).toEqual(['Присед A', 'Присед B']);
        },
        { timeout: 8000 },
      );

      // «Заменить» на второй карточке: панель только там, замена меняет только second.
      cardB = findCard(container, 'Присед B');
      fireEvent.click(within(cardB).getByLabelText('Заменить: Присед B'));
      const panel = cardB.querySelector('[data-replace-for]') as HTMLElement | null;
      expect(panel).toBeTruthy();
      expect(panel!.getAttribute('data-replace-for')).toBe('1:1:back_squat#1');
      expect(findCard(container, 'Присед A').querySelector('[data-replace-for]')).toBeNull();
      const altBtns = Array.from(panel!.querySelectorAll<HTMLButtonElement>('[data-replace-alt]'));
      expect(altBtns.length).toBeGreaterThan(0);
      const altId = altBtns[0].getAttribute('data-replace-alt') as string;
      fireEvent.click(altBtns[0]);
      await waitFor(
        () => {
          const ex = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
          expect(ex[1].id).toBe(altId);
          expect(ex[0].id).toBe('back_squat');
          expect(ex[0].name).toBe('Присед A');
        },
        { timeout: 8000 },
      );
      // Первое вхождение не заменено и сохранило свои веса.
      const finalEx = loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises;
      expect(finalEx[0].workSets.map((s) => s.weight)).toEqual([120, 110]);
    },
    TEST_TIMEOUT,
  );
});
