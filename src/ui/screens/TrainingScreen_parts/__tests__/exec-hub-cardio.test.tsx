/**
 * exec-hub-cardio.test.tsx — кардио-цикл в хабе «Проведение тренировки».
 *
 * Контракт:
 *  1. Пока нет опубликованного ПЛ/ББ-плана, хаб не говорит «плана нет», если у
 *     человека есть кардио-цикл: показывается карточка «сегодня / далее»
 *     (автогенерированный микроцикл её не прячет).
 *  2. Даты кардио считает родной `cardioSessionsForDate` (у цикла есть
 *     `startDate`), а не собственная раскладка адаптера.
 *  3. Кнопка ведёт в кардио-конструктор (колбэк родителя).
 *  4. «Далее» ищется до конца цикла (не только 10 дней): цикл со стартом через
 *     месяц всё равно показывает ближайшую сессию.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';

const hoisted = vi.hoisted(() => {
  const today = new Date();
  const isoOf = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const plus = (days: number) => isoOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
  const week = { week: 1, sessions: [{ type: 'zone2', durationMin: 40 }] };
  const cycle = { id: 'cardio-1', startDate: isoOf(today), weeks: [week], config: {} };
  return {
    todayIso: isoOf(today),
    tomorrowIso: plus(1),
    futureStartIso: plus(30),
    futureSessionIso: plus(31),
    sessionIso: { value: plus(1) },
    week,
    cycle,
  };
});

vi.mock('../../../../engines/lms/cardio.engine', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    loadActiveCardioCycle: () => hoisted.cycle,
    cardioSessionsForDate: (_cycle: unknown, iso: string) =>
      iso === hoisted.sessionIso.value ? { week: hoisted.week, sessions: [{ type: 'zone2', durationMin: 40 }] } : null,
  };
});

import { ExecutionZone } from '../ExecutionZone';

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

const Harness: React.FC<{ onOpenCardio?: () => void; runtime?: any; micro?: any }> = ({
  onOpenCardio,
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
    onOpenCardio={onOpenCardio}
  />
);

describe('хаб: кардио-цикл', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem('he_exec_scale_v1');
    hoisted.sessionIso.value = hoisted.tomorrowIso;
    hoisted.cycle.startDate = hoisted.todayIso;
    hoisted.cycle.weeks = [hoisted.week];
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('показывает карточку кардио с «сегодня отдых» и ближайшей сессией', () => {
    const { container } = render(<Harness onOpenCardio={noop} />);
    const card = container.querySelector('[data-other-plan="cardio"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Кардио');
    expect(card.textContent).toContain('Сегодня отдых');
    expect(card.textContent).toContain('Далее:');
    expect(card.textContent).toContain('Zone 2 · 40 мин');
    expect(card.textContent).not.toContain('NaN');
  });

  it('кнопка зовёт родителя (кардио-конструктор)', () => {
    const onOpenCardio = vi.fn();
    const { container } = render(<Harness onOpenCardio={onOpenCardio} />);
    fireEvent.click(container.querySelector('[data-other-plan-action="cardio"]') as HTMLElement);
    expect(onOpenCardio).toHaveBeenCalledTimes(1);
  });

  it('автогенерированный микроцикл не прячет карточку кардио-цикла', () => {
    const { container } = render(<Harness micro={microcycle} onOpenCardio={noop} />);
    expect(container.querySelector('[data-other-plan="cardio"]')).not.toBeNull();
  });

  it('«далее» ищется за пределами 10 дней: цикл со стартом через месяц показывает сессию', () => {
    hoisted.sessionIso.value = hoisted.futureSessionIso;
    hoisted.cycle.startDate = hoisted.futureStartIso;
    hoisted.cycle.weeks = Array.from({ length: 8 }, (_, i) => ({
      week: i + 1,
      sessions: [{ type: 'zone2', durationMin: 40 }],
    }));
    const { container } = render(<Harness onOpenCardio={noop} />);
    const card = container.querySelector('[data-other-plan="cardio"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Сегодня отдых');
    expect(card.textContent).toContain('Далее:');
    expect(card.textContent).toContain('Zone 2 · 40 мин');
    expect(card.textContent).not.toContain('Дальше не запланировано');
  });

  it('при ПЛ/ББ-плане карточка кардио не показывается', () => {
    const runtime = {
      track: 'pl',
      focus: 'Жим',
      week: 1,
      startDate: localIsoDate(),
      days: [{ label: 'День 1 · Грудь', exercises: [{ name: 'Жим', targetSets: [{ weight: 80, reps: 8, rir: 2 }] }] }],
    };
    const { container } = render(<Harness runtime={runtime} onOpenCardio={noop} />);
    expect(container.querySelector('[data-other-plan="cardio"]')).toBeNull();
  });
});
