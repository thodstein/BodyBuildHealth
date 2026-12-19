/**
 * ss-wave20-planview-interactions.test.tsx — волна 20 (ТА/стронг UI, PlanView):
 *  - B-17: панель copy-exercise-panel группирует целевые сессии по неделям
 *    (data-ss copy-exercise-week), фильтр copy-exercise-filter сужает по неделе/дню/тегу,
 *    пустой результат — copy-exercise-empty; сброс фильтра при копировании/смене plan.id;
 *  - F-12: режим «⧉ Из другой сессии…» (copy-exercise-source-open) — выбор сессии-источника
 *    (copy-exercise-source-session), упражнения-источника с occurrence (copy-exercise-source),
 *    затем цели; копируется выбранное вхождение, статус/undo, сброс/повторный toggle/закрытие;
 *  - B-25: после успешного replan статус «применено»; новый лог меняет отпечаток факта →
 *    честный статус «Факт журнала изменился после пересборки…», кнопка снова доступна;
 *    повторный replan снова «применено»; ручная правка сбрасывает replanInfo;
 *  - импорт журнала: PlanView перечитывает localStorage по событию he-ss-session-log-updated
 *    и storage(SESSION_LOG_KEY), обновляя log-progress/replan-run; cleanup снимает слушатели.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { replanRemainder } from '../../../../engines/strength-sport/strength-sport-replan.engine';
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

/** Родитель-обёртка: хранит plan и msg, как реальный конструктор. */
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
    workSets: [{ weight, reps, pct: 80, rir: 2 }],
  };
}

function mkSession(week: number, day: number, sessionTag: string, exercises: any[]): any {
  return { day, week, sessionTag, character: 'тяж', durationMin: 60, exercises };
}

function makePlan(id: string, weeksData: any[]): StrengthSportPlan {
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
  } as any;
}

/**
 * 3 недели × 2 дня. День 1 — snatch_day, день 2 — strength_day.
 * Нед 1 дн 2 содержит два вхождения id=clean с разными именами/весами (проверка occurrence).
 */
function makeCopyPlan(id = 'p-w20-copy'): StrengthSportPlan {
  return makePlan(id, [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        mkSession(1, 1, 'snatch_day', [
          mkEx('back_squat', 'Присед со штангой', 120),
          mkEx('clean', 'Взятие на грудь', 80),
        ]),
        mkSession(1, 2, 'strength_day', [
          mkEx('front_squat', 'Фронтальный присед', 90),
          mkEx('clean', 'Взятие на грудь A', 70),
          mkEx('clean', 'Взятие на грудь B', 75),
        ]),
      ],
    },
    {
      week: 2,
      phase: 'intensification',
      deload: false,
      sessions: [
        mkSession(2, 1, 'snatch_day', [mkEx('deadlift', 'Становая тяга', 150)]),
        mkSession(2, 2, 'strength_day', [mkEx('ohp', 'Жим стоя', 55)]),
      ],
    },
    {
      week: 3,
      phase: 'peaking',
      deload: false,
      sessions: [
        mkSession(3, 1, 'snatch_day', [mkEx('snatch', 'Рывок', 60)]),
        mkSession(3, 2, 'strength_day', [mkEx('squat', 'Присед', 100)]),
      ],
    },
  ]);
}

function findCard(container: HTMLElement, name: string): HTMLElement {
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="exercise"]'));
  const card = cards.find((c) => textOf(c).includes(name));
  if (!card) throw new Error(`Карточка упражнения не найдена: ${name}`);
  return card;
}

function replanPlan(id = 'p-w20-replan'): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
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

describe('Волна 20 (B-17): copy-exercise-panel — группировка по неделям и фильтр', () => {
  it('3 недели × 2 дня: заголовки недель с data-ss, чипы во flex-wrap, фильтр «нед 2»/«день 2»/тег/пусто', () => {
    const plan = makeCopyPlan('p-w20-b17-group');
    const { container } = renderHarness(plan);
    const card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    const panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    expect(panel).toBeTruthy();
    const getTargets = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-ss="copy-exercise-target"]'));
    const getWeeks = () => Array.from(panel.querySelectorAll<HTMLElement>('[data-ss="copy-exercise-week"]'));

    expect(getTargets()).toHaveLength(5);
    expect(getWeeks().map((w) => w.getAttribute('data-week'))).toEqual(['1', '2', '3']);
    expect(getWeeks().map((w) => textOf(w))).toEqual(['Нед 1 · Накопление', 'Нед 2 · Интенсификация', 'Нед 3 · Пик']);
    for (const wkHead of getWeeks()) {
      const chipsWrap = wkHead.nextElementSibling as HTMLElement;
      expect(chipsWrap.style.flexWrap).toBe('wrap');
      const weekNo = wkHead.getAttribute('data-week');
      const count = wkHead.parentElement!.querySelectorAll('[data-ss="copy-exercise-target"]').length;
      expect(count).toBe(weekNo === '1' ? 1 : 2);
    }
    // исходная сессия (нед 1 дн 1) исключена
    expect(getTargets().some((t) => t.getAttribute('data-week') === '1' && t.getAttribute('data-day') === '1')).toBe(
      false,
    );

    const filter = panel.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement;
    expect(filter).toBeTruthy();
    expect(filter.getAttribute('type')).toBe('text');
    expect(filter.getAttribute('autocomplete')).toBe('off');
    expect(filter.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(filter.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    // «нед 2»
    fireEvent.change(filter, { target: { value: 'нед 2' } });
    expect(getTargets().map((t) => `${t.getAttribute('data-week')}:${t.getAttribute('data-day')}`)).toEqual([
      '2:1',
      '2:2',
    ]);
    expect(getWeeks().map((w) => w.getAttribute('data-week'))).toEqual(['2']);
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-count"]'))).toBe('Показано 2 из 5');

    // «день 2»
    fireEvent.change(filter, { target: { value: 'день 2' } });
    expect(getTargets().map((t) => `${t.getAttribute('data-week')}:${t.getAttribute('data-day')}`)).toEqual([
      '1:2',
      '2:2',
      '3:2',
    ]);
    expect(getWeeks().map((w) => w.getAttribute('data-week'))).toEqual(['1', '2', '3']);

    // тег: русская подпись «Сила» (strength_day) и сырой тег
    fireEvent.change(filter, { target: { value: 'сила' } });
    expect(getTargets()).toHaveLength(3);
    expect(getTargets().every((t) => t.getAttribute('data-day') === '2')).toBe(true);
    fireEvent.change(filter, { target: { value: 'snatch' } });
    expect(getTargets().map((t) => `${t.getAttribute('data-week')}:${t.getAttribute('data-day')}`)).toEqual([
      '2:1',
      '3:1',
    ]);

    // пустой результат
    fireEvent.change(filter, { target: { value: 'нед 99' } });
    expect(getTargets()).toHaveLength(0);
    expect(getWeeks()).toHaveLength(0);
    const empty = panel.querySelector('[data-ss="copy-exercise-empty"]') as HTMLElement;
    expect(empty).toBeTruthy();
    expect(textOf(empty)).toBe('Нет подходящих сессий');

    // очистка фильтра — снова все цели
    fireEvent.change(filter, { target: { value: '' } });
    expect(getTargets()).toHaveLength(5);
    expect(panel.querySelector('[data-ss="copy-exercise-empty"]')).toBeNull();
  });

  it('клик по отфильтрованной цели копирует; фильтр сбрасывается после копирования и при смене plan.id', async () => {
    const plan = makeCopyPlan('p-w20-b17-copy');
    const { container, control } = renderHarness(plan);
    let card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    let panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    fireEvent.change(panel.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement, {
      target: { value: 'нед 3' },
    });
    const targets = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-ss="copy-exercise-target"]'));
    expect(targets).toHaveLength(2);
    expect(targets.every((t) => t.getAttribute('data-week') === '3')).toBe(true);

    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-target"][data-week="3"][data-day="1"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeksData[2].sessions[0].exercises.map((e: any) => e.id)).toContain('back_squat');
    await waitFor(() => expect(control.msg).toContain('Скопировано в нед 3 · дн 1'));
    card = findCard(container, 'Присед со штангой');
    expect(card.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    expect(textOf(card.querySelector('[data-ss="copy-exercise-status"]'))).toContain('Скопировано в нед 3 · дн 1');

    // повторное открытие — фильтр сброшен
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    expect((panel.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement).value).toBe('');
    fireEvent.change(panel.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement, {
      target: { value: 'нед 2' },
    });

    // смена plan.id сбрасывает панель и фильтр
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w20-b17-copy-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull());
    card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    const panelAfter = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    expect(panelAfter).toBeTruthy();
    expect((panelAfter.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement).value).toBe('');
    expect(panelAfter.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(5);
  });
});

describe('Волна 20 (F-12): «Из другой сессии» — выбор источника и цели', () => {
  it('источник → сессия → упражнение (дубль occurrence) → цель: копирует выбранное вхождение, статус и undo работают', async () => {
    const plan = makeCopyPlan('p-w20-f12-flow');
    const initialJson = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);
    const card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    const panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    const sourceOpen = panel.querySelector('[data-ss="copy-exercise-source-open"]') as HTMLButtonElement;
    expect(sourceOpen).toBeTruthy();
    expect(sourceOpen.getAttribute('type')).toBe('button');
    expect(parseFloat(sourceOpen.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(sourceOpen.getAttribute('aria-label')).toBeTruthy();
    expect(sourceOpen.getAttribute('aria-expanded')).toBe('false');
    expect(textOf(sourceOpen)).toContain('Из другой сессии');

    fireEvent.click(sourceOpen);
    expect(sourceOpen.getAttribute('aria-expanded')).toBe('true');
    expect(panel.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(0);
    const sourceSessions = () =>
      Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-ss="copy-exercise-source-session"]'));
    expect(sourceSessions()).toHaveLength(5);
    expect(
      sourceSessions().some((b) => b.getAttribute('data-week') === '1' && b.getAttribute('data-day') === '1'),
    ).toBe(false);
    expect(
      Array.from(panel.querySelectorAll('[data-ss="copy-exercise-week"]')).map((w) => w.getAttribute('data-week')),
    ).toEqual(['1', '2', '3']);

    // фильтр исходных сессий
    const filter = panel.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement;
    fireEvent.change(filter, { target: { value: 'нед 2' } });
    expect(sourceSessions()).toHaveLength(2);
    fireEvent.change(filter, { target: { value: '' } });
    expect(sourceSessions()).toHaveLength(5);

    // выбираем исходную сессию нед 1 дн 2 (дубль clean A/B)
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source-session"][data-week="1"][data-day="2"]') as HTMLButtonElement,
    );
    const sourceExButtons = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-ss="copy-exercise-source"]'));
    expect(sourceExButtons).toHaveLength(3);
    for (const b of sourceExButtons) {
      expect(b.getAttribute('type')).toBe('button');
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(b.getAttribute('aria-label') || '').toContain('Выбрать источник');
      expect(textOf(b)).toContain('кг');
    }
    const dupChip = panel.querySelector(
      '[data-ss="copy-exercise-source"][data-exercise-id="clean"][data-occurrence="1"]',
    ) as HTMLButtonElement;
    expect(dupChip).toBeTruthy();
    expect(textOf(dupChip)).toContain('Взятие на грудь B');
    expect(textOf(dupChip)).toContain('дубль 2');
    expect(panel.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(0);

    // выбираем упражнение-источник — второе вхождение clean
    fireEvent.click(dupChip);
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-heading"]'))).toContain(
      'Выбрано: Взятие на грудь B (нед 1 · дн 2) → цель',
    );
    const targets = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-ss="copy-exercise-target"]'));
    expect(targets).toHaveLength(5);
    expect(targets.some((t) => t.getAttribute('data-week') === '1' && t.getAttribute('data-day') === '2')).toBe(false);

    // цель — нед 2 дн 1
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-target"][data-week="2"][data-day="1"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    const dstExercises = next.weeksData[1].sessions[0].exercises;
    const copied = dstExercises[dstExercises.length - 1];
    expect(copied.id).toBe('clean');
    expect(copied.name).toBe('Взятие на грудь B');
    expect(next.weeksData[1].sessions[1].exercises).toEqual(plan.weeksData[1].sessions[1].exercises);
    expect(JSON.stringify(plan)).toBe(initialJson);
    await waitFor(() => expect(control.msg).toContain('Скопировано в нед 2 · дн 1'));
    const cardAfter = findCard(container, 'Присед со штангой');
    expect(cardAfter.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    const status = cardAfter.querySelector('[data-ss="copy-exercise-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(textOf(status)).toContain('Скопировано в нед 2 · дн 1');

    // undo откатывает копирование
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    fireEvent.click(undoBtn);
    expect(control.calls).toHaveLength(2);
    expect(control.current).toEqual(plan);
    expect(control.current.weeksData[1].sessions[0].exercises.map((e: any) => e.id)).not.toContain('clean');
  });

  it('сброс источника, повторный toggle, «назад к сессиям», закрытие и смена plan.id сбрасывают выбор', async () => {
    const plan = makeCopyPlan('p-w20-f12-reset');
    const { container, control } = renderHarness(plan);
    let card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    let panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    const sourceOpen = () => panel.querySelector('[data-ss="copy-exercise-source-open"]') as HTMLButtonElement;

    // вход в режим источника, выбор сессии и упражнения
    fireEvent.click(sourceOpen());
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source-session"][data-week="1"][data-day="2"]') as HTMLButtonElement,
    );
    expect(panel.querySelectorAll('[data-ss="copy-exercise-source"]')).toHaveLength(3);
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source"][data-exercise-id="front_squat"]') as HTMLButtonElement,
    );
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-heading"]'))).toContain('Выбрано: Фронтальный присед');

    // «← К сессиям» возвращает к списку исходных сессий
    fireEvent.click(panel.querySelector('[data-ss="copy-exercise-source-back"]') as HTMLButtonElement);
    expect(panel.querySelectorAll('[data-ss="copy-exercise-source-session"]')).toHaveLength(5);
    expect(panel.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(0);

    // снова выбираем и жмём «Сбросить источник»
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source-session"][data-week="1"][data-day="2"]') as HTMLButtonElement,
    );
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source"][data-exercise-id="front_squat"]') as HTMLButtonElement,
    );
    fireEvent.click(panel.querySelector('[data-ss="copy-exercise-source-reset"]') as HTMLButtonElement);
    expect(sourceOpen().getAttribute('aria-expanded')).toBe('false');
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-heading"]'))).toBe(
      'Копировать «Присед со штангой» в сессию:',
    );
    expect(panel.querySelectorAll('[data-ss="copy-exercise-source-session"]')).toHaveLength(0);
    expect(panel.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(5);

    // toggle: открыть источник, выбрать, повторный toggle выходит из режима
    fireEvent.click(sourceOpen());
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source-session"][data-week="2"][data-day="1"]') as HTMLButtonElement,
    );
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source"][data-exercise-id="deadlift"]') as HTMLButtonElement,
    );
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-heading"]'))).toContain('Выбрано: Становая тяга');
    fireEvent.click(sourceOpen());
    expect(sourceOpen().getAttribute('aria-expanded')).toBe('false');
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-heading"]'))).toBe(
      'Копировать «Присед со штангой» в сессию:',
    );
    expect(panel.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(5);

    // закрытие панели и повторное открытие сбрасывают выбор источника
    fireEvent.click(sourceOpen());
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source-session"][data-week="2"][data-day="1"]') as HTMLButtonElement,
    );
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source"][data-exercise-id="deadlift"]') as HTMLButtonElement,
    );
    fireEvent.click(panel.querySelector('[data-ss="copy-exercise-close"]') as HTMLButtonElement);
    expect(card.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull();
    card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    panel = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    expect(
      (panel.querySelector('[data-ss="copy-exercise-source-open"]') as HTMLButtonElement).getAttribute('aria-expanded'),
    ).toBe('false');
    expect(textOf(panel.querySelector('[data-ss="copy-exercise-heading"]'))).toBe(
      'Копировать «Присед со штангой» в сессию:',
    );

    // смена plan.id сбрасывает выбор источника и фильтр
    fireEvent.click(panel.querySelector('[data-ss="copy-exercise-source-open"]') as HTMLButtonElement);
    fireEvent.change(panel.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement, {
      target: { value: 'нед 2' },
    });
    fireEvent.click(
      panel.querySelector('[data-ss="copy-exercise-source-session"][data-week="2"][data-day="1"]') as HTMLButtonElement,
    );
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w20-f12-reset-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="copy-exercise-panel"]')).toBeNull());
    card = findCard(container, 'Присед со штангой');
    fireEvent.click(card.querySelector('[data-ss="copy-exercise"]') as HTMLButtonElement);
    const panelAfter = card.querySelector('[data-ss="copy-exercise-panel"]') as HTMLElement;
    expect(
      (panelAfter.querySelector('[data-ss="copy-exercise-source-open"]') as HTMLButtonElement).getAttribute(
        'aria-expanded',
      ),
    ).toBe('false');
    expect(textOf(panelAfter.querySelector('[data-ss="copy-exercise-heading"]'))).toBe(
      'Копировать «Присед со штангой» в сессию:',
    );
    expect(panelAfter.querySelectorAll('[data-ss="copy-exercise-target"]')).toHaveLength(5);
    expect((panelAfter.querySelector('[data-ss="copy-exercise-filter"]') as HTMLInputElement).value).toBe('');
  });
});

describe('Волна 20 (B-25): replan-статус учитывает факт журнала', () => {
  it('после replan «применено»; новый лог → «Факт журнала изменился…»; повторный replan снова «применено»; ручная правка сбрасывает', async () => {
    const plan = replanPlan('p-w20-b25-1');
    const logs1 = logsForPlanWeek(plan, 1, 1.1);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs1));
    const { container, control } = renderHarness(plan);
    fireEvent.click(container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement);
    await waitFor(() => expect(control.msg).toContain('♻ Остаток пересобран: нед'));
    let status = container.querySelector('[data-ss="replan-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.textContent || '').toContain('♻ Остаток пересобран: нед');
    expect(status.style.color).toBe('rgb(48, 209, 88)');
    expect(status.getAttribute('data-stale')).toBeNull();

    const afterFirst = control.current;
    // новый лог (неделя 2) → отпечаток факта меняется
    const logs2 = [
      ...logsForPlanWeek(plan, 1, 1.1),
      ...logsForPlanWeek(afterFirst, 2, 1.2).map((l, i) => ({ ...l, ts: 10_000 + i })),
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs2));
    act(() => {
      window.dispatchEvent(new Event('he-ss-session-log-updated'));
    });
    await waitFor(() => {
      const st = container.querySelector('[data-ss="replan-status"]') as HTMLElement;
      expect(st?.textContent || '').toContain('Факт журнала изменился после пересборки');
    });
    status = container.querySelector('[data-ss="replan-status"]') as HTMLElement;
    expect(status.getAttribute('data-stale')).toBe('true');
    expect(status.style.color).toBe('rgb(255, 159, 10)');
    const replanBtn = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(replanBtn.disabled).toBe(false);

    // повторный replan с учётом нового факта снова применяется
    const expected2 = replanRemainder(afterFirst, logs2, {});
    expect(expected2.ok).toBe(true);
    expect(expected2.changedWeeks.length).toBeGreaterThan(0);
    fireEvent.click(replanBtn);
    await waitFor(() => expect(control.calls).toHaveLength(2));
    await waitFor(() => {
      const st = container.querySelector('[data-ss="replan-status"]') as HTMLElement;
      expect(st?.textContent || '').toContain('♻ Остаток пересобран: нед');
    });
    status = container.querySelector('[data-ss="replan-status"]') as HTMLElement;
    expect(status.style.color).toBe('rgb(48, 209, 88)');
    expect(status.getAttribute('data-stale')).toBeNull();

    // ручная правка веса по-прежнему сбрасывает replanInfo
    const weightInput = container.querySelector(
      '[data-ss="exercise"] input[aria-label^="Вес: "]',
    ) as HTMLInputElement | null;
    expect(weightInput).toBeTruthy();
    fireEvent.change(weightInput!, { target: { value: '77.5' } });
    expect(container.querySelector('[data-ss="replan-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="replan-warnings"]')).toBeNull();
  });

  it('устаревший после нового лога статус сбрасывается ручной правкой плана', async () => {
    const plan = replanPlan('p-w20-b25-2');
    const logs1 = logsForPlanWeek(plan, 1, 1.1);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs1));
    const { container, control } = renderHarness(plan);
    fireEvent.click(container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement);
    await waitFor(() => expect(control.msg).toContain('♻ Остаток пересобран: нед'));

    const extra: SSessionSetLog = {
      ...logs1[0],
      id: `${plan.id}|extra`,
      exerciseId: 'extra_ex',
      setIndex: 0,
      ts: 99_999,
    };
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([...logs1, extra]));
    act(() => {
      window.dispatchEvent(new Event('he-ss-session-log-updated'));
    });
    await waitFor(() =>
      expect(textOf(container.querySelector('[data-ss="replan-status"]'))).toContain(
        'Факт журнала изменился после пересборки',
      ),
    );

    const weightInput = container.querySelector(
      '[data-ss="exercise"] input[aria-label^="Вес: "]',
    ) as HTMLInputElement | null;
    expect(weightInput).toBeTruthy();
    fireEvent.change(weightInput!, { target: { value: '77.5' } });
    expect(container.querySelector('[data-ss="replan-status"]')).toBeNull();
  });
});

describe('Волна 20: PlanView перечитывает журнал по he-ss-session-log-updated / storage', () => {
  it('событие и storage(SESSION_LOG_KEY) обновляют log-progress и replan-run; чужой ключ игнорируется', async () => {
    const plan = replanPlan('p-w20-log-event');
    const { container } = renderHarness(plan);
    const logProgressText = () => textOf(container.querySelector('[data-ss="log-progress"]'));
    const replanBtn = () => container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    expect(logProgressText()).toContain('журнал пуст');
    expect(replanBtn().disabled).toBe(true);

    // запись в localStorage без события состояние не меняет
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logsForPlanWeek(plan, 1, 1.1)));
    expect(replanBtn().disabled).toBe(true);

    // чужой ключ storage игнорируется
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_ss_other_key' }));
    });
    expect(replanBtn().disabled).toBe(true);

    // storage с ключом журнала — перечитываем
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_LOG_KEY }));
    });
    await waitFor(() => expect(replanBtn().disabled).toBe(false));
    expect(logProgressText()).not.toContain('журнал пуст');
    expect(logProgressText()).toMatch(/сетов/);

    // очистка журнала + событие обновления — снова пусто
    localStorage.removeItem(SESSION_LOG_KEY);
    act(() => {
      window.dispatchEvent(new Event('he-ss-session-log-updated'));
    });
    await waitFor(() => expect(replanBtn().disabled).toBe(true));
    expect(logProgressText()).toContain('журнал пуст');
  });

  it('cleanup снимает слушатели window при unmount', () => {
    const plan = replanPlan('p-w20-log-cleanup');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const view = renderHarness(plan);
    view.unmount();
    const events = removeSpy.mock.calls.map((c) => c[0]);
    expect(events).toContain('he-ss-session-log-updated');
    expect(events).toContain('storage');
    expect(events).toContain('focus');
  });
});
