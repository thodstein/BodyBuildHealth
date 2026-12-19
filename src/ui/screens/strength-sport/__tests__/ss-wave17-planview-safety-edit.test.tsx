/**
 * ss-wave17-planview-safety-edit.test.tsx — волна 17 (ТА/стронг UI, PlanView):
 *  - «＋ Упражнение» из каталога: панель поиска (kit-инпут, чипы ≤12, ≥44px),
 *    добавление в сессию через addExerciseToSession + undo/отказ/ошибка на дубле,
 *    статус role=status, закрытие/сброс при смене plan.id, взаимное закрытие с
 *    удалением/заменой, честный warning без ПМ;
 *  - buildWarnings: отдельный блок [data-ss="plan-build-warnings"] со снимком
 *    сборки, hint про live-проверку ниже, дедуп с live-предупреждениями, cap 6 +
 *    «ещё K», без buildWarnings блок не рендерится;
 *  - safety-гейт повышения (P2-5): красная/жёлтая боль из SS_PAIN_LOG_KEY
 *    блокирует pm-calibration-apply и replan-run + hint, override с inline-
 *    подтверждением разблокирует, сбрасывается при смене safety-блокера/плана;
 *    не-safety блокеры (чек-ин) не гейтят; событие he-ss-pain-updated/storage/
 *    focus обновляет состояние без ремаунта.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import {
  buildStrengthSportPlan,
  validateStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { getExerciseMeta } from '../../../../engines/strength-sport/strength-sport-pool.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
} from '../../../../engines/strength-sport/strength-sport.types';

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

/** Родитель-обёртка как реальный конструктор: хранит plan и msg. */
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
    exercises,
  };
}

function makeEditPlan(id = 'p-w17-ui'): StrengthSportPlan {
  const clean = (weight: number): StrengthSportExercise =>
    mkEx('clean', 'Взятие на грудь', [mkSet(weight, 5, 2, { pct: 50 })], {
      group: 'back',
      pattern: 'hinge',
      role: 'accessory',
      character: 'памп',
      reps: '5',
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
        sessions: [
          mkSession(1, 1, [
            mkEx(
              'back_squat',
              'Присед со штангой',
              [
                mkSet(120, 3, 2, { pct: 80, dupLabel: 'тяж', tempo: '31X1', restSeconds: 180 }),
                mkSet(110, 3, 3, { pct: 73, dupLabel: 'сред' }),
              ],
              {
                weight: 120,
                tempo: '31X1',
                restSeconds: 180,
                comment: 'комментарий источника',
                character: 'тяж',
                warmupSets: [mkSet(60, 5, 5, { pct: 40 })],
                isCompetitionLift: true,
              },
            ),
            clean(60),
          ]),
          mkSession(1, 2, [
            mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })]),
            mkEx('ohp', 'Жим стоя', [mkSet(50, 5, 2, { pct: 70 })], {
              group: 'shoulders',
              pattern: 'vertical_push',
              role: 'accessory',
            }),
          ]),
        ],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        sessions: [
          mkSession(2, 1, [
            mkEx('back_squat', 'Присед (нед 2)', [mkSet(100, 5, 3, { pct: 65, dupLabel: 'лёг' })], {
              sets: 1,
              reps: '5',
              rir: 3,
              weight: 100,
              tempo: '20X0',
              restSeconds: 60,
              comment: 'старый комментарий',
              character: 'лёг',
              warmupSets: [mkSet(40, 8, 5)],
            }),
            clean(65),
          ]),
        ],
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

function makeWlPlan(id: string, over: Record<string, any> = {}): StrengthSportPlan {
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
    ...over,
  } as any) as StrengthSportPlan;
  return { ...built, id };
}

function planLog(planId: string, over: Record<string, any> = {}) {
  return {
    id: `log-${planId}-${over.setIndex ?? 0}`,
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
    ...over,
  };
}

const RED_PAIN = {
  location: 'patellar',
  during010: 7,
  nextMorning010: 2,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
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
  flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
};

function findCard(container: HTMLElement, name: string): HTMLElement {
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="exercise"]'));
  const card = cards.find((c) => textOf(c).includes(name));
  if (!card) throw new Error(`Карточка упражнения не найдена: ${name}`);
  return card;
}

function painHintText(container: HTMLElement): string {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-ss="safety-raise-hint"]'))
    .map((el) => textOf(el))
    .join(' | ');
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Волна 17: PlanView — «＋ Упражнение» из каталога', () => {
  it('открытие панели, поиск, добавление в сессию; статус role=status; undo возвращает план', async () => {
    const plan = makeEditPlan('p-w17-add');
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const addBtn = container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement | null;
    expect(addBtn).toBeTruthy();
    expect(addBtn!.getAttribute('type')).toBe('button');
    expect(addBtn!.getAttribute('aria-label') || '').toBeTruthy();
    expect(parseFloat(addBtn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(addBtn)).toContain('Упражнение');
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();

    fireEvent.click(addBtn!);
    const panel = container.querySelector('[data-ss="add-exercise-panel"]') as HTMLElement | null;
    expect(panel).toBeTruthy();
    const search = panel!.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement | null;
    expect(search).toBeTruthy();
    expect(search!.getAttribute('aria-label') || '').toBeTruthy();
    expect(search!.getAttribute('autocomplete')).toBe('off');
    expect(parseFloat(search!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    const initialOptions = Array.from(panel!.querySelectorAll<HTMLButtonElement>('[data-ss="add-exercise-option"]'));
    expect(initialOptions.length).toBeGreaterThan(0);
    expect(initialOptions.length).toBeLessThanOrEqual(12);
    for (const opt of initialOptions) {
      expect(opt.getAttribute('type')).toBe('button');
      expect(parseFloat(opt.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(opt.getAttribute('data-exercise-id')).toBeTruthy();
    }

    fireEvent.change(search!, { target: { value: 'snatch' } });
    const option = container.querySelector(
      '[data-ss="add-exercise-option"][data-exercise-id="snatch"]',
    ) as HTMLButtonElement | null;
    expect(option).toBeTruthy();
    expect(textOf(option)).toContain('Рывок');
    expect(textOf(option)).toContain('snatch');

    fireEvent.click(option!);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    const sess = next.weeksData[0].sessions[0];
    const added = sess.exercises[sess.exercises.length - 1];
    expect(added.id).toBe('snatch');
    expect(added.name).toBe(getExerciseMeta('snatch')?.name);
    // Волна 18 (движок): олимпийские/силовые движения получают primary-параметры builder.
    expect(added.role).toBe('primary');
    expect(added.sets).toBe(added.workSets.length);
    expect(added.weight).toBeGreaterThan(0);
    expect(added.isCompetitionLift).toBe(true);
    expect(next.weeksData[0].sessions[1]).toEqual(plan.weeksData[0].sessions[1]);
    expect(JSON.stringify(plan)).toBe(before);

    // Панель закрылась, статус role=status с успехом.
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();
    const status = container.querySelector('[data-ss="add-exercise-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.getAttribute('role')).toBe('status');
    expect(textOf(status)).toContain('Добавлено');
    expect(textOf(status)).toContain(getExerciseMeta('snatch')?.name || 'Рывок');
    await waitFor(() => expect(control.msg).toContain('Добавлено'));

    // Undo возвращает исходный состав сессии (как у остальных правок).
    const undoBtn = container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement;
    await waitFor(() => expect(undoBtn.disabled).toBe(false));
    fireEvent.click(undoBtn);
    await waitFor(() =>
      expect(control.current.weeksData[0].sessions[0].exercises.map((e) => e.id)).toEqual(
        plan.weeksData[0].sessions[0].exercises.map((e) => e.id),
      ),
    );
    expect(control.calls).toHaveLength(2);
  });

  it('«✕ Закрыть», дубль → ошибка без commit (панель остаётся), отказ родителя → статус ошибки', async () => {
    const plan = makeEditPlan('p-w17-add-dup');
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();
    const closeBtn = container.querySelector('[data-ss="add-exercise-close"]') as HTMLButtonElement;
    expect(closeBtn).toBeTruthy();
    expect(closeBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(closeBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(closeBtn)).toContain('Закрыть');
    fireEvent.click(closeBtn);
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();

    // Дубль: back_squat уже есть в сессии дня 1 — опция disabled с причиной
    // (волна 18: не получаем ошибку только по клику, клик ничего не делает).
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    const search = container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'back_squat' } });
    const dupOpt = container.querySelector(
      '[data-ss="add-exercise-option"][data-exercise-id="back_squat"]',
    ) as HTMLButtonElement | null;
    expect(dupOpt).toBeTruthy();
    expect(dupOpt!.disabled).toBe(true);
    expect(dupOpt!.getAttribute('data-available')).toBe('false');
    expect(textOf(dupOpt)).toContain('уже есть в сессии');
    fireEvent.click(dupOpt!);
    expect(control.calls).toHaveLength(0);
    expect(JSON.stringify(control.current)).toBe(before);
    // Панель остаётся открытой, чтобы выбрать другое упражнение.
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();

    // Отказ родителя при добавлении: статус ошибки, план не меняется.
    control.reject = true;
    fireEvent.change(container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement, {
      target: { value: 'snatch' },
    });
    fireEvent.click(
      container.querySelector('[data-ss="add-exercise-option"][data-exercise-id="snatch"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(1);
    expect(JSON.stringify(control.current)).toBe(before);
    await waitFor(() =>
      expect(textOf(container.querySelector('[data-ss="add-exercise-status"]'))).toContain('не сохранено'),
    );
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();
  });

  it('без ПМ: упражнение добавляется с весом 0, статус-предупреждение «ПМ не задан — задай вес вручную»', async () => {
    const plan = makeEditPlan('p-w17-add-nopm');
    delete (plan.workMax as any).snatch;
    delete (plan.workMax as any).cleanJerk;
    if (plan.inputSnapshot?.workMax) {
      delete (plan.inputSnapshot.workMax as any).snatch;
      delete (plan.inputSnapshot.workMax as any).cleanJerk;
    }
    const { container, control } = renderHarness(plan);

    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    fireEvent.change(container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement, {
      target: { value: 'snatch' },
    });
    fireEvent.click(
      container.querySelector('[data-ss="add-exercise-option"][data-exercise-id="snatch"]') as HTMLButtonElement,
    );
    expect(control.calls).toHaveLength(1);
    const added =
      control.calls[0].weeksData[0].sessions[0].exercises[
        control.calls[0].weeksData[0].sessions[0].exercises.length - 1
      ];
    expect(added.id).toBe('snatch');
    expect(added.weight).toBe(0);
    expect(added.workSets.every((s) => s.weight === 0)).toBe(true);
    const status = container.querySelector('[data-ss="add-exercise-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    const text = textOf(status);
    expect(text).toContain('ПМ не задан — задай вес вручную');
    expect(text).toContain('весом 0');
  });

  it('взаимное закрытие с удалением/заменой и сброс панели при смене plan.id', async () => {
    const plan = makeEditPlan('p-w17-add-mutual');
    const { container, control } = renderHarness(plan);

    // Панель добавления → клик «Заменить» закрывает панель и открывает замену.
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();
    fireEvent.click(
      findCard(container, 'Взятие на грудь').querySelector('button[aria-label^="Заменить: "]') as HTMLButtonElement,
    );
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();
    expect(container.querySelector('[data-replace-for]')).toBeTruthy();

    // Открываем панель добавления → удаление закрывает панель и открывает подтверждение.
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect(container.querySelector('[data-replace-for]')).toBeNull();
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();
    fireEvent.click(
      findCard(container, 'Взятие на грудь').querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement,
    );
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull();
    expect(container.querySelector('[data-ss="remove-exercise-confirm"]')).toBeTruthy();

    // Открытие добавления закрывает подтверждение удаления.
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="remove-exercise-confirm"]')).toBeNull();
    expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeTruthy();
    fireEvent.change(container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement, {
      target: { value: 'snatch' },
    });
    expect((container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement).value).toBe('snatch');

    // Смена plan.id сбрасывает панель и поиск.
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w17-add-mutual-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="add-exercise-panel"]')).toBeNull());
    fireEvent.click(container.querySelector('[data-ss="add-exercise"]') as HTMLButtonElement);
    expect((container.querySelector('[data-ss="add-exercise-search"]') as HTMLInputElement).value).toBe('');
  });
});

describe('Волна 17: PlanView — блок buildWarnings', () => {
  it('план с buildWarnings показывает отдельный блок со снимком и hint про live-проверку ниже', () => {
    const plan = makeEditPlan('p-w17-bw');
    plan.buildWarnings = ['сборочное предупреждение A', 'сборочное предупреждение B'];
    const { container } = renderHarness(plan);
    const block = container.querySelector('[data-ss="plan-build-warnings"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const text = textOf(block);
    expect(text).toContain('Предупреждения сборки/финализации');
    expect(text).toContain('снимок на момент сборки/правок; live-проверка — ниже');
    expect(text).toContain('сборочное предупреждение A');
    expect(text).toContain('сборочное предупреждение B');
    expect(block!.querySelector('[role="status"]')).toBeNull();
    expect(block!.querySelectorAll('[data-build-warning]').length).toBe(2);
  });

  it('без buildWarnings блока нет; дедуп с live-предупреждениями по точному тексту; cap 6 + «ещё K»', () => {
    const plain = makeEditPlan('p-w17-bw-empty');
    const { container } = renderHarness(plain);
    expect(container.querySelector('[data-ss="plan-build-warnings"]')).toBeNull();
    cleanup();

    const plan = makeEditPlan('p-w17-bw-many');
    // Создаём live-предупреждение (дубль id в сессии) и дублируем его в снимке сборки.
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    plan.weeksData[0].sessions[0].exercises.push(JSON.parse(JSON.stringify(ex)));
    const liveWarnings = validateStrengthSportPlan(plan).warnings;
    expect(liveWarnings.length).toBeGreaterThan(0);
    const liveText = liveWarnings[0];
    plan.buildWarnings = [liveText, ...Array.from({ length: 8 }, (_, i) => `сборочное предупреждение ${i + 1}`)];

    const view = renderHarness(plan);
    const block = view.container.querySelector('[data-ss="plan-build-warnings"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const shown = Array.from(block!.querySelectorAll('[data-build-warning]')).map((el) => textOf(el));
    expect(shown).toHaveLength(6);
    expect(shown.join(' ')).not.toContain(liveText);
    expect(shown.join(' ')).not.toContain('сборочное предупреждение 7');
    expect(textOf(block)).toContain('ещё 2');
    // Блок снимка идёт выше live-проверки (hint «ниже» честный).
    const liveBlock = view.container.querySelector('[data-ss="plan-validation"]') as HTMLElement | null;
    expect(liveBlock).toBeTruthy();
    expect(block!.compareDocumentPosition(liveBlock!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Волна 17: PlanView — safety-гейт повышения и реактивность к боли', () => {
  it('без отметки боли кнопки активны; красная боль + he-ss-pain-updated → disabled/hint без ремаунта; жёлтая → caution', async () => {
    const plan = makeWlPlan('p-w17-safety');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    const { container } = renderHarness(plan);

    const replan = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    const apply = container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement;
    expect(replan).toBeTruthy();
    expect(apply).toBeTruthy();
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);
    expect(container.querySelector('[data-ss="safety-raise-hint"]')).toBeNull();

    // Красная боль: без ремаунта, по событию he-ss-pain-updated.
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_PAIN));
    act(() => {
      window.dispatchEvent(new Event('he-ss-pain-updated'));
    });
    await waitFor(() => expect(container.querySelector('[data-closed-loop-item="safety_stop"]')).toBeTruthy());
    expect(container.querySelector('[data-ss="replan-run"]')).toBe(replan);
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);
    const hint = painHintText(container);
    expect(hint).toContain('Повышение отложено по безопасности/боли — см. блок Закрытый цикл');
    expect(replan.getAttribute('title') || '').toContain('Повышение отложено по безопасности/боли');
    expect(apply.getAttribute('title') || '').toContain('Повышение отложено по безопасности/боли');

    // Жёлтая боль → safety_caution, тоже disabled.
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(YELLOW_PAIN));
    act(() => {
      window.dispatchEvent(new Event('he-ss-pain-updated'));
    });
    await waitFor(() => expect(container.querySelector('[data-closed-loop-item="safety_caution"]')).toBeTruthy());
    expect(container.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);

    // Боль убрана → снова активны.
    localStorage.removeItem(SS_PAIN_LOG_KEY);
    act(() => {
      window.dispatchEvent(new Event('he-ss-pain-updated'));
    });
    await waitFor(() => expect(container.querySelector('[data-closed-loop-item="safety_caution"]')).toBeNull());
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);
    expect(container.querySelector('[data-ss="safety-raise-hint"]')).toBeNull();
  });

  it('override: «Всё равно применить» → подтверждение → разблокировано; отмена/смена блокера/plan.id сбрасывают override', async () => {
    const plan = makeWlPlan('p-w17-override');
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_PAIN));
    const { container, control } = renderHarness(plan);

    const replan = container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement;
    const apply = container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement;
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);

    const overrideBtn = container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement | null;
    expect(overrideBtn).toBeTruthy();
    expect(overrideBtn!.getAttribute('type')).toBe('button');
    expect(parseFloat(overrideBtn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(overrideBtn)).toBe('Всё равно применить');

    // Отмена подтверждения не разблокирует.
    fireEvent.click(overrideBtn!);
    const confirm = container.querySelector('[data-ss="safety-override-confirm"]') as HTMLElement | null;
    expect(confirm).toBeTruthy();
    const okBtn = confirm!.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement;
    const cancelBtn = confirm!.querySelector('[data-ss="safety-override-cancel"]') as HTMLButtonElement;
    expect(okBtn).toBeTruthy();
    expect(cancelBtn).toBeTruthy();
    expect(okBtn.getAttribute('type')).toBe('button');
    expect(cancelBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(okBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(cancelBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(okBtn)).toBe('Да, применить');
    expect(textOf(cancelBtn)).toBe('Отмена');
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);
    fireEvent.click(cancelBtn);
    expect(container.querySelector('[data-ss="safety-override-confirm"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();
    expect(replan.disabled).toBe(true);

    // Подтверждение разблокирует кнопки; сигнал безопасности остаётся виден.
    fireEvent.click(container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="safety-override-confirm"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeTruthy();
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);
    expect(container.querySelector('[data-closed-loop-item="safety_stop"]')).toBeTruthy();

    // Смена safety-блокера (стоп → осторожно) сбрасывает override → снова disabled.
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(YELLOW_PAIN));
    act(() => {
      window.dispatchEvent(new Event('he-ss-pain-updated'));
    });
    await waitFor(() => expect(container.querySelector('[data-closed-loop-item="safety_caution"]')).toBeTruthy());
    expect(replan.disabled).toBe(true);
    expect(apply.disabled).toBe(true);
    expect(container.querySelector('[data-ss="safety-override-active"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();

    // Осознанный override снова → разблокировано; смена plan.id сбрасывает override.
    fireEvent.click(container.querySelector('[data-ss="safety-override"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-ss="safety-override-ok"]') as HTMLButtonElement);
    expect(replan.disabled).toBe(false);
    expect(apply.disabled).toBe(false);
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w17-override-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="safety-override-active"]')).toBeNull());
    expect(container.querySelector('[data-ss="safety-override"]')).toBeTruthy();
    expect(container.querySelector('[data-closed-loop-item="safety_caution"]')).toBeTruthy();
  });

  it('не-safety блокер (чек-ин) не гейтит кнопки повышения; storage (key) и focus обновляют боль', async () => {
    const plan = makeWlPlan('p-w17-nonsafety');
    const withCheckin: StrengthSportPlan = {
      ...plan,
      inputSnapshot: { ...(plan.inputSnapshot as any), checkinScore: 1 },
    };
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([planLog(plan.id)]));
    const { container } = renderHarness(withCheckin);
    expect(container.querySelector('[data-closed-loop-item="checkin_deload"]')).toBeTruthy();
    expect((container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement).disabled).toBe(false);
    expect((container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement).disabled).toBe(false);
    expect(container.querySelector('[data-ss="safety-raise-hint"]')).toBeNull();
    expect(container.querySelector('[data-ss="safety-override"]')).toBeNull();

    // storage с чужим ключом не перечитывает боль.
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_PAIN));
    act(() => {
      const ev = new Event('storage') as any;
      Object.defineProperty(ev, 'key', { value: 'other_key' });
      window.dispatchEvent(ev);
    });
    expect(container.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();

    // storage с SS_PAIN_LOG_KEY → safety stop и disabled.
    act(() => {
      const ev = new Event('storage') as any;
      Object.defineProperty(ev, 'key', { value: SS_PAIN_LOG_KEY });
      window.dispatchEvent(ev);
    });
    await waitFor(() => expect(container.querySelector('[data-closed-loop-item="safety_stop"]')).toBeTruthy());
    expect((container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement).disabled).toBe(true);

    // focus перечитывает обновлённую жёлтую боль.
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(YELLOW_PAIN));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(container.querySelector('[data-closed-loop-item="safety_caution"]')).toBeTruthy());
    expect(container.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();
    expect((container.querySelector('[data-ss="replan-run"]') as HTMLButtonElement).disabled).toBe(true);
  });
});
