/**
 * exec-hub-combat.test.tsx — план единоборств в хабе «Проведение тренировки».
 *
 * Контракт:
 *  1. Пока нет опубликованного ПЛ/ББ-плана, хаб не говорит «плана нет», если у
 *     человека есть план единоборств: показывается карточка с сессией дня/далее
 *     (автогенерированный микроцикл её не прячет — он есть почти у всех).
 *  2. Подписи сессий — человеческие (тег sessionTag → русский), без выдуманных
 *     названий; числа — из плана.
 *  3. Кнопка карточки ведёт в конструктор единоборств (колбэк родителя).
 *  4. План ПЛ/ББ важнее: при нём карточка единоборств не показывается.
 *  5. Даты — по канону `buildCombatPlanFact`: якорь `inputSnapshot.startDate`,
 *     `session.day` — день недели, недели повторяются каждые 7 дней; закрытые
 *     журналом/ручной отметкой дни не считаются пропущенными.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { localIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../../../../core/local-date';

const hoisted = vi.hoisted(() => {
  const base = {
    id: 'combat-test',
    discipline: 'boxing',
    weeks: 1,
    weeksData: [
      {
        week: 1,
        phase: 'gpp',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'upper_power',
            character: 'С',
            durationMin: 50,
            exercises: [{ name: 'Жим штанги', sets: 3, reps: '8-12', rir: 2, weight: 60, restSeconds: 90 }],
          },
          {
            day: 3,
            week: 1,
            sessionTag: 'neck_grip',
            character: 'С',
            exercises: [{ name: 'Шея', sets: 2, reps: '12', rir: 3, weight: 0 }],
          },
        ],
      },
    ],
  };
  return { base, current: null as any };
});

vi.mock('../../../../engines/combat/combat-storage', () => ({
  loadCombatPlan: () => hoisted.current ?? hoisted.base,
}));

import { ExecutionZone } from '../ExecutionZone';
import { readCombatPlanSummary } from '../exec-hub/other-plans';

const noop = () => {};

const microcycle = {
  mesocycleType: 'accumulation',
  days: [
    {
      day: 'Пн',
      isTraining: true,
      intensity: 'medium',
      exercises: [{ name: 'Приседания со штангой', sets: 4, reps: 6, weight: 120, restSeconds: 150 }],
    },
    { day: 'Вт', isTraining: false, exercises: [] },
  ],
} as any;

const Harness: React.FC<{ onOpenPlanner?: () => void; runtime?: any; micro?: any }> = ({
  onOpenPlanner,
  runtime,
  micro,
}) => (
  <ExecutionZone
    tab="runtime"
    goal=""
    level=""
    recovery={3}
    trainingOutput={null}
    macrocycle={micro ? ({ name: 'Микроцикл' } as any) : null}
    currentMicrocycle={micro ?? null}
    selectedWeek={1}
    runtimeDay={0}
    setRuntimeDay={noop as any}
    runtimeExIdx={0}
    setRuntimeExIdx={noop as any}
    runtimeStarted={false}
    setRuntimeStarted={noop as any}
    plRuntime={runtime ?? null}
    plRunOpen={false}
    setPlRunOpen={noop as any}
    diary={{} as any}
    onRefresh={noop}
    onOpenPlanner={onOpenPlanner}
  />
);

describe('хаб: план единоборств', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem('he_exec_scale_v1');
    hoisted.current = null;
  });
  afterEach(() => {
    cleanup();
    hoisted.current = null;
    localStorage.clear();
  });

  it('показывает карточку плана боя с сегодняшней сессией и «далее»', () => {
    const { container } = render(<Harness onOpenPlanner={noop} />);
    const card = container.querySelector('[data-other-plan="combat"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Единоборства');
    expect(card.textContent).toContain('2 в неделе');
    // Две сессии недели раскладываются по дням недели плана: «сегодня» — либо
    // сессия, либо честный «отдых», но не пустая карточка.
    expect(card.textContent).toMatch(/День \d|Сегодня отдых/);
    expect(card.textContent).toContain('Далее:');
    expect(card.textContent).not.toContain('NaN');
  });

  it('кнопка карточки зовёт родителя (вход в конструктор единоборств)', () => {
    const onOpenPlanner = vi.fn();
    const { container } = render(<Harness onOpenPlanner={onOpenPlanner} />);
    fireEvent.click(container.querySelector('[data-act="other-plan-open"]') as HTMLElement);
    expect(onOpenPlanner).toHaveBeenCalledTimes(1);
  });

  it('автогенерированный микроцикл не прячет карточку плана боя', () => {
    // На устройстве микроцикл есть почти всегда (генерируется сам), поэтому
    // гейт «только без микроцикла» скрывал карточку и человек с планом боя
    // снова видел «Плана нет». Прятать должна только ОПУБЛИКОВАННАЯ программа.
    const { container } = render(<Harness micro={microcycle} onOpenPlanner={noop} />);
    expect(container.querySelector('[data-other-plan="combat"]')).not.toBeNull();
  });

  it('при ПЛ/ББ-плане карточка единоборств не показывается', () => {
    const runtime = {
      track: 'pl',
      focus: 'Жим',
      week: 1,
      startDate: localIsoDate(),
      days: [{ label: 'День 1 · Грудь', exercises: [{ name: 'Жим', targetSets: [{ weight: 80, reps: 8, rir: 2 }] }] }],
    };
    const { container } = render(<Harness runtime={runtime} onOpenPlanner={noop} />);
    expect(container.querySelector('[data-other-plan="combat"]')).toBeNull();
  });

  it('якорь inputSnapshot.startDate и день недели: неделя 2 показывает свою сессию на сегодня', () => {
    const today = localIsoDate();
    const dow = ((parseLocalIsoDate(today)!.getDay() + 6) % 7) + 1; // 1=Пн…7=Вс
    const anchor = shiftIsoDate(mondayOfIso(today) ?? today, -7); // понедельник прошлой недели
    hoisted.current = {
      id: 'combat-anchored',
      discipline: 'mma',
      weeks: 2,
      inputSnapshot: { startDate: anchor },
      weeksData: [
        {
          week: 1,
          phase: 'gpp',
          sessions: [{ day: 1, week: 1, sessionTag: 'upper_power', exercises: [{ name: 'Жим' }] }],
        },
        {
          week: 2,
          phase: 'power',
          sessions: [{ day: dow, week: 2, sessionTag: 'neck_grip', exercises: [{ name: 'Шея' }] }],
        },
      ],
    } as any;

    const { container } = render(<Harness onOpenPlanner={noop} />);
    const card = container.querySelector('[data-other-plan="combat"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Неделя 2 из 2');
    expect(card.textContent).toContain('День 1 · шея · хват');
    expect(card.textContent).toContain('1 упр.');
    expect(card.textContent).toContain('Дальше не запланировано');
  });

  it('прошедшие дни считаются пропущенными только без факта (журнал/ручная отметка)', () => {
    const today = localIsoDate();
    const anchor = shiftIsoDate(mondayOfIso(today) ?? today, -7); // понедельник прошлой недели
    hoisted.current = {
      id: 'combat-missed',
      discipline: 'boxing',
      weeks: 1,
      inputSnapshot: { startDate: anchor },
      weeksData: [
        {
          week: 1,
          phase: 'gpp',
          sessions: [{ day: 1, week: 1, sessionTag: 'upper_power', exercises: [{ name: 'Жим' }] }],
        },
      ],
    } as any;

    const missed = readCombatPlanSummary(today);
    expect(missed?.todayText).toBe('Сегодня отдых · пропущено 1');
    expect(missed?.meta).toContain('завершён');

    const closed = readCombatPlanSummary(today, null, new Set([anchor]));
    expect(closed?.todayText).toBe('Сегодня отдых');
  });
});
