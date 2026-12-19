/**
 * ss-wave16-planview-edit.test.tsx — волна 16 (ТА/стронг UI, PlanView):
 *  - «⇅ В недели» (data-ss="apply-weeks"): применяет упражнение к другим неделям
 *    (onUpdatePlan получает план с копией workSets исходного; исходная неделя не
 *    тронута), отказ родителя (return false) → warn-сообщение, повторный клик без
 *    изменений → info-сообщение без commit;
 *  - «🗑 Удалить» (data-ss="remove-exercise"): inline-подтверждение без window.confirm,
 *    «Отмена» не вызывает onUpdatePlan, подтверждение удаляет упражнение и закрывает
 *    подтверждение, единственное упражнение сессии → error-сообщение;
 *  - сброс подтверждения при смене plan.id; независимость от replaceFor.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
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

/** 2 недели: нед 1 день 1 [back_squat(источник), clean], день 2 [front_squat, ohp]; нед 2 день 1 [back_squat(старый), clean]. */
function makeEditPlan(id = 'p-w16-ui'): StrengthSportPlan {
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

function findCard(container: HTMLElement, name: string): HTMLElement {
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="exercise"]'));
  const card = cards.find((c) => textOf(c).includes(name));
  if (!card) throw new Error(`Карточка упражнения не найдена: ${name}`);
  return card;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Волна 16: PlanView — применить упражнение ко всем неделям', () => {
  it('«⇅ В недели» → onUpdatePlan получает копию workSets/веса в другой неделе; исходная не тронута; info при повторе', async () => {
    const plan = makeEditPlan('p-w16-apply');
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const card = findCard(container, 'Присед со штангой');
    const applyBtn = card.querySelector('[data-ss="apply-weeks"]') as HTMLButtonElement;
    expect(applyBtn).toBeTruthy();
    expect(applyBtn.getAttribute('type')).toBe('button');
    expect(applyBtn.getAttribute('aria-label')).toBe('Применить упражнение ко всем неделям');
    expect(parseFloat(applyBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(applyBtn)).toContain('В недели');

    fireEvent.click(applyBtn);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    const src = plan.weeksData[0].sessions[0].exercises[0];
    const w2 = next.weeksData[1].sessions[0].exercises[0];

    expect(w2.id).toBe('back_squat');
    expect(w2.name).toBe('Присед со штангой');
    expect(w2.workSets).toEqual(src.workSets);
    expect(w2.warmupSets).toEqual(src.warmupSets);
    expect(w2.sets).toBe(src.sets);
    expect(w2.reps).toBe(src.reps);
    expect(w2.rir).toBe(src.rir);
    expect(w2.weight).toBe(src.weight);
    expect(w2.tempo).toBe(src.tempo);
    expect(w2.restSeconds).toBe(src.restSeconds);
    expect(w2.comment).toBe('комментарий источника');
    expect(w2.character).toBe('тяж');
    expect(w2.workSets[0].dupLabel).toBe('тяж');
    // Исходная неделя не тронута, вход не мутирован.
    expect(next.weeksData[0]).toEqual(plan.weeksData[0]);
    expect(JSON.stringify(plan)).toBe(before);
    // Соседнее упражнение недели 2 не тронуто.
    expect(next.weeksData[1].sessions[0].exercises[1]).toEqual(plan.weeksData[1].sessions[0].exercises[1]);

    await waitFor(() => expect(control.msg).toContain('✅ Схема применена в 1 нед.'));
    // Повторный клик: неделя 2 уже совпадает → info-сообщение, нового commit нет.
    const applyAgain = findCard(container, 'Присед со штангой').querySelector(
      '[data-ss="apply-weeks"]',
    ) as HTMLButtonElement;
    fireEvent.click(applyAgain);
    expect(control.calls).toHaveLength(1);
    await waitFor(() => expect(control.msg).toContain('ℹ'));
    expect(control.msg).toContain('Изменений нет');
  });

  it('волна 17: дубль id в сессии — «В недели» со второй карточки берёт веса второго вхождения', async () => {
    const plan = makeEditPlan('p-w17-dup-apply');
    const dup = JSON.parse(JSON.stringify(plan.weeksData[0].sessions[0].exercises[0])) as StrengthSportExercise;
    dup.name = 'Присед (дубль)';
    dup.sets = 1;
    dup.reps = '5';
    dup.rir = 3;
    dup.weight = 95;
    dup.workSets = [mkSet(95, 5, 3, { pct: 63 })];
    dup.warmupSets = [];
    plan.weeksData[0].sessions[0].exercises.push(dup);
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const card = findCard(container, 'Присед (дубль)');
    fireEvent.click(card.querySelector('[data-ss="apply-weeks"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    const w2 = control.calls[0].weeksData[1].sessions[0].exercises[0];
    expect(w2.id).toBe('back_squat');
    expect(w2.name).toBe('Присед (дубль)');
    expect(w2.weight).toBe(95);
    expect(w2.workSets).toEqual([mkSet(95, 5, 3, { pct: 63 })]);
    expect(JSON.stringify(plan)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('✅ Схема применена в 1 нед.'));
  });

  it('отказ родителя (return false) → warn-сообщение, план не меняется, история пуста', async () => {
    const plan = makeEditPlan('p-w16-apply-reject');
    const { container, control } = renderHarness(plan);
    const before = JSON.stringify(plan);
    control.reject = true;

    const applyBtn = findCard(container, 'Присед со штангой').querySelector(
      '[data-ss="apply-weeks"]',
    ) as HTMLButtonElement;
    fireEvent.click(applyBtn);
    expect(control.calls).toHaveLength(1);
    expect(JSON.stringify(control.current)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('⚠'));
    expect(control.msg).toContain('Применение не сохранено (квота)');
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Волна 16: PlanView — удаление упражнения', () => {
  it('клик → inline-подтверждение; «Отмена» закрывает без onUpdatePlan; «Удалить» удаляет и закрывает', async () => {
    const plan = makeEditPlan('p-w16-remove');
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const card = findCard(container, 'Взятие на грудь');
    const removeBtn = card.querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement;
    expect(removeBtn).toBeTruthy();
    expect(removeBtn.getAttribute('type')).toBe('button');
    expect(removeBtn.getAttribute('aria-label')).toBe('Удалить упражнение');
    expect(parseFloat(removeBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(removeBtn.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(removeBtn);
    const confirm = findCard(container, 'Взятие на грудь').querySelector(
      '[data-ss="remove-exercise-confirm"]',
    ) as HTMLElement | null;
    expect(confirm).toBeTruthy();
    expect(textOf(confirm)).toContain('Удалить «Взятие на грудь» из сессии дня?');
    const okBtn = confirm!.querySelector('[data-ss="remove-exercise-ok"]') as HTMLButtonElement;
    const cancelBtn = confirm!.querySelector('[data-ss="remove-exercise-cancel"]') as HTMLButtonElement;
    expect(okBtn).toBeTruthy();
    expect(cancelBtn).toBeTruthy();
    expect(okBtn.getAttribute('type')).toBe('button');
    expect(cancelBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(okBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(cancelBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textOf(okBtn)).toBe('Удалить');
    expect(textOf(cancelBtn)).toBe('Отмена');

    // «Отмена» закрывает подтверждение, onUpdatePlan не вызывается.
    fireEvent.click(cancelBtn);
    expect(control.calls).toHaveLength(0);
    expect(container.querySelector('[data-ss="remove-exercise-confirm"]')).toBeNull();

    // Второй клик → подтверждение → «Удалить».
    fireEvent.click(
      findCard(container, 'Взятие на грудь').querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement,
    );
    const okBtn2 = container.querySelector('[data-ss="remove-exercise-ok"]') as HTMLButtonElement;
    expect(okBtn2).toBeTruthy();
    fireEvent.click(okBtn2);
    expect(control.calls).toHaveLength(1);
    const next = control.calls[0];
    expect(next.weeksData[0].sessions[0].exercises.map((e) => e.id)).toEqual(['back_squat']);
    expect(next.weeksData[0].sessions[0].exercises[0]).toEqual(plan.weeksData[0].sessions[0].exercises[0]);
    expect(JSON.stringify(plan)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('🗑 Удалено: Взятие на грудь'));
    expect(container.querySelector('[data-ss="remove-exercise-confirm"]')).toBeNull();
  });

  it('волна 17: дубль id в сессии — «Удалить» на второй карточке удаляет именно её (не error-тост)', async () => {
    const plan = makeEditPlan('p-w17-dup-remove');
    const dup = JSON.parse(JSON.stringify(plan.weeksData[0].sessions[0].exercises[0])) as StrengthSportExercise;
    dup.name = 'Присед (дубль)';
    dup.sets = 1;
    dup.reps = '5';
    dup.rir = 3;
    dup.weight = 95;
    dup.workSets = [mkSet(95, 5, 3, { pct: 63 })];
    dup.warmupSets = [];
    plan.weeksData[0].sessions[0].exercises.push(dup);
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const card = findCard(container, 'Присед (дубль)');
    fireEvent.click(card.querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement);
    const okBtn = container.querySelector('[data-ss="remove-exercise-ok"]') as HTMLButtonElement;
    expect(okBtn).toBeTruthy();
    fireEvent.click(okBtn);
    expect(control.calls).toHaveLength(1);
    const exs = control.calls[0].weeksData[0].sessions[0].exercises;
    expect(exs.map((e) => e.id)).toEqual(['back_squat', 'clean']);
    // Остался первый (оригинальный) присед, удалён именно дубль.
    expect(exs[0].name).toBe('Присед со штангой');
    expect(exs[0].weight).toBe(120);
    expect(JSON.stringify(plan)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('🗑 Удалено: Присед (дубль)'));
    expect(control.msg).not.toContain('неоднозначна');
  });

  it('удаление единственного упражнения сессии → error-сообщение, onUpdatePlan не вызывается', async () => {
    const plan = makeEditPlan('p-w16-remove-sole');
    plan.weeksData[0].sessions[0].exercises = [plan.weeksData[0].sessions[0].exercises[0]];
    const before = JSON.stringify(plan);
    const { container, control } = renderHarness(plan);

    const removeBtn = findCard(container, 'Присед со штангой').querySelector(
      '[data-ss="remove-exercise"]',
    ) as HTMLButtonElement;
    fireEvent.click(removeBtn);
    const okBtn = container.querySelector('[data-ss="remove-exercise-ok"]') as HTMLButtonElement;
    expect(okBtn).toBeTruthy();
    fireEvent.click(okBtn);
    expect(control.calls).toHaveLength(0);
    expect(JSON.stringify(control.current)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('⚠'));
    expect(control.msg).toContain('Нельзя удалить единственное упражнение сессии');
  });

  it('отказ родителя при удалении → warn-сообщение, план не меняется', async () => {
    const plan = makeEditPlan('p-w16-remove-reject');
    const { container, control } = renderHarness(plan);
    const before = JSON.stringify(plan);
    control.reject = true;

    fireEvent.click(
      findCard(container, 'Взятие на грудь').querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement,
    );
    fireEvent.click(container.querySelector('[data-ss="remove-exercise-ok"]') as HTMLButtonElement);
    expect(control.calls).toHaveLength(1);
    expect(JSON.stringify(control.current)).toBe(before);
    await waitFor(() => expect(control.msg).toContain('⚠'));
    expect(control.msg).toContain('Удаление не сохранено (квота)');
    expect((container.querySelector('[data-ss="plan-undo"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('смена plan.id сбрасывает подтверждение удаления; подтверждение не конфликтует с replaceFor', async () => {
    const plan = makeEditPlan('p-w16-reset-a');
    const { container, control } = renderHarness(plan);

    // Открываем замену, затем удаление — панель замены закрывается, подтверждение открыто.
    fireEvent.click(
      findCard(container, 'Взятие на грудь').querySelector('button[aria-label^="Заменить: "]') as HTMLButtonElement,
    );
    expect(container.querySelector('[data-replace-for]')).toBeTruthy();
    fireEvent.click(
      findCard(container, 'Взятие на грудь').querySelector('[data-ss="remove-exercise"]') as HTMLButtonElement,
    );
    expect(container.querySelector('[data-replace-for]')).toBeNull();
    expect(container.querySelector('[data-ss="remove-exercise-confirm"]')).toBeTruthy();

    // Смена plan.id сбрасывает подтверждение (и не ломает существующий сброс).
    act(() => {
      control.setPlan({ ...control.current, id: 'p-w16-reset-b' });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="remove-exercise-confirm"]')).toBeNull());
    expect(container.querySelector('[data-replace-for]')).toBeNull();
  });
});
