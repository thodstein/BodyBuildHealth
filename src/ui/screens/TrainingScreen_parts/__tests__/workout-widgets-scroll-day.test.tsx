/**
 * workout-widgets-scroll-day: in-app виджеты показывают СЕГОДНЯШНИЙ день плана
 * (а не последнюю тренировку), все упражнения — в скролле, и дают выбрать день.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { WorkoutDayCard, WorkoutMiniPult } from '../WorkoutSessionWidgets';
import { saveActiveSession, saveSessions, type WorkoutSession } from '../../../../engines/workout-logger.engine';
import { PLAN_DAY_SELECTION_KEY, todayPlanDate, writePlanDaySelection } from '../../../../core/plan-day-selection';
import { resolveWorkoutPlan } from '../../../native/widget-sync';

function planExercises(prefix: string, count: number, sets = 2) {
  return Array.from({ length: count }, (_, i) => ({
    name: `${prefix} ${i + 1}`,
    muscleGroup: 'chest',
    targetSets: Array.from({ length: sets }, (_, s) => ({ weight: 50 + i + s, reps: 8, rir: 2 })),
  }));
}

function seedPlan(days: Array<{ label: string; exercises: any[] }>) {
  localStorage.setItem('he_pl_runtime', JSON.stringify({ days, focus: 'upper_lower', week: 1, track: 'bb' }));
}

function makeSession(
  exercises: Array<{ name: string; sets: number }>,
  index = 0,
  date = todayPlanDate(),
): WorkoutSession {
  return {
    sessionId: `sess_widget_day_${index}`,
    date,
    startTime: '10:00',
    endTime: '',
    durationMin: 0,
    focus: 'Верх',
    exercises: exercises.map((e, exIdx) => ({
      exerciseId: `ex_${exIdx}`,
      exerciseName: e.name,
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
      order: exIdx + 1,
      sets: Array.from({ length: e.sets }, (_, i) => ({
        setNumber: i + 1,
        weightKg: 80,
        reps: 8,
        rpe: 8,
        rir: 2,
        isPR: false,
        notes: '',
      })),
      totalVolume: e.sets * 640,
      best1RM: 100,
      avgRPE: 8,
    })),
    totalVolume: exercises.reduce((sum, e) => sum + e.sets * 640, 0),
    totalSets: exercises.reduce((sum, e) => sum + e.sets, 0),
    totalReps: exercises.reduce((sum, e) => sum + e.sets * 8, 0),
    avgIntensity: 8,
    prCount: 0,
    notes: '',
    weekNumber: 1,
    mesocycleWeek: 1,
  };
}

describe('in-app виджеты: день плана, все упражнения, выбор дня', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('(a) без живой сессии: 7 упражнений дня плана и заголовок «День N/M · label»', () => {
    seedPlan([{ label: 'Верх A', exercises: planExercises('Верх', 7) }]);

    const { container, unmount } = render(<WorkoutDayCard />);
    const scroll = container.querySelector('[data-widget-scroll]') as HTMLElement;
    expect(scroll).not.toBeNull();
    expect(scroll.querySelectorAll('[data-ex]')).toHaveLength(7);
    expect(container.querySelectorAll('[data-ex]')).toHaveLength(7);
    // Ни «+ ещё», ни среза до 4/6: все упражнения доступны через скролл.
    expect(container.querySelector('[data-daycard-more]')).toBeNull();
    expect(scroll.style.overflowY).toBe('auto');
    expect(scroll.style.maxHeight).toBe('300px');
    expect(container.textContent).toContain('День 1/1 · Верх A');
    unmount();
  });

  it('(b) сохранённый день 2 из 3: упражнения дня 2 и активный чип', () => {
    seedPlan([
      { label: 'Верх', exercises: planExercises('Верх', 2) },
      { label: 'Низ', exercises: planExercises('Низ', 3) },
      { label: 'Ноги', exercises: planExercises('Ноги', 2) },
    ]);
    writePlanDaySelection(todayPlanDate(), 1);

    const { container, unmount } = render(<WorkoutDayCard />);
    const names = [...container.querySelectorAll('[data-ex]')].map((n) => n.getAttribute('data-ex'));
    expect(names).toHaveLength(3);
    expect(names.every((n) => !!n?.startsWith('Низ'))).toBe(true);
    expect(container.textContent).toContain('День 2/3 · Низ');
    const active = container.querySelector('[data-act="day-pick"][aria-pressed="true"]') as HTMLElement;
    expect(active).not.toBeNull();
    expect(active.getAttribute('data-day')).toBe('1');
    expect(active.textContent).toContain('День 2');
    unmount();
  });

  it('(c) клик по другому дню сохраняет выбор и перерисовывает карточку', () => {
    seedPlan([
      { label: 'Верх', exercises: planExercises('Верх', 2) },
      { label: 'Низ', exercises: planExercises('Низ', 3) },
      { label: 'Ноги', exercises: planExercises('Ноги', 2) },
    ]);
    writePlanDaySelection(todayPlanDate(), 0);

    const { container, unmount } = render(<WorkoutDayCard />);
    expect(container.textContent).toContain('День 1/3 · Верх');
    fireEvent.click(container.querySelector('[data-act="day-pick"][data-day="2"]') as HTMLElement);

    const saved = JSON.parse(localStorage.getItem(PLAN_DAY_SELECTION_KEY) || 'null');
    expect(saved?.date).toBe(todayPlanDate());
    expect(saved?.dayIndex).toBe(2);
    expect(container.textContent).toContain('День 3/3 · Ноги');
    const names = [...container.querySelectorAll('[data-ex]')].map((n) => n.getAttribute('data-ex'));
    expect(names).toHaveLength(2);
    expect(names.every((n) => !!n?.startsWith('Ноги'))).toBe(true);
    expect(container.querySelector('[data-act="day-pick"][data-day="2"]')?.getAttribute('aria-pressed')).toBe('true');
    unmount();
  });

  it('(d) живая сессия: прогресс из сессии, день из плана, внеплановое упражнение в списке', () => {
    seedPlan([
      {
        label: 'Верх',
        exercises: [
          {
            name: 'Жим лёжа',
            targetSets: [
              { weight: 80, reps: 8, rir: 2 },
              { weight: 80, reps: 8, rir: 1 },
            ],
          },
          { name: 'Разводка', targetSets: [{ weight: 20, reps: 12, rir: 3 }] },
        ],
      },
      { label: 'Низ', exercises: [{ name: 'Присед', targetSets: [{ weight: 100, reps: 5 }] }] },
    ]);
    writePlanDaySelection(todayPlanDate(), 0);
    // Один подход планового упражнения + два подхода упражнения вне плана.
    saveActiveSession(
      makeSession([
        { name: 'Жим лёжа', sets: 1 },
        { name: 'Тяга в наклоне', sets: 2 },
      ]),
    );

    const { container, unmount } = render(<WorkoutDayCard />);
    // Прогресс живой сессии: 3 подхода из (2 плановых + 2 внеплановых) = 75%.
    expect(container.textContent).toContain('3 подх. · 75%');
    // День и подпись — из плана, а не из live.focus («Верх»).
    expect(container.textContent).toContain('День 1/2 · Верх');
    expect(container.querySelector('[data-ex="Жим лёжа"]')).not.toBeNull();
    expect(container.querySelector('[data-ex="Тяга в наклоне"]')).not.toBeNull();
    const plannedRow = container.querySelector('[data-ex="Жим лёжа"]') as HTMLElement;
    expect(plannedRow.textContent).toContain('1 подх.');
    unmount();
  });

  it('(e) без плана и сессии: честное пустое состояние, старт работает', () => {
    let opened = 0;
    const onOpen = () => {
      opened += 1;
    };
    window.addEventListener('he-workout-open', onOpen);
    const { container, unmount } = render(<WorkoutDayCard />);
    expect(container.querySelectorAll('[data-ex]')).toHaveLength(0);
    expect(container.querySelector('[data-widget-scroll]')).toBeNull();
    expect(container.textContent).toContain('Сессия не начата');
    expect(container.textContent).not.toContain('0/0');
    const start = container.querySelector('[data-act="day-start"]') as HTMLElement;
    expect(start).not.toBeNull();
    fireEvent.click(start);
    expect(opened).toBe(1);
    window.removeEventListener('he-workout-open', onOpen);
    unmount();
  });

  it('(f) паритет с resolveWorkoutPlan: legacy-план без startDate после сессий недели', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          training: {
            daysPerWeek: 3,
            schedule: { enabled: true, scheduleType: 'pattern', pattern: { work: 2, off: 1 } },
          },
        },
      }),
    );
    seedPlan([
      { label: 'A', exercises: planExercises('A', 1) },
      { label: 'B', exercises: planExercises('B', 1) },
      { label: 'C', exercises: planExercises('C', 1) },
    ]);
    // Две завершённые сессии на этой неделе → ротация legacy-плана на день 3.
    saveSessions([makeSession([{ name: 'A 1', sets: 1 }], 0), makeSession([{ name: 'A 1', sets: 1 }], 1)]);

    const expected = resolveWorkoutPlan(todayPlanDate())?.dayIndex;
    expect(expected).toBe(2);
    const { container, unmount } = render(<WorkoutDayCard />);
    const card = container.querySelector('[data-widget="workout-daycard"]') as HTMLElement;
    expect(Number(card.getAttribute('data-plan-day'))).toBe(expected);
    expect(container.textContent).toContain('День 3/3 · C');
    unmount();
  });

  it('(g) подходы плана берутся из выбранного дня, а не max по всем дням', () => {
    seedPlan([
      {
        label: 'Верх',
        exercises: [
          {
            name: 'Жим лёжа',
            targetSets: [
              { weight: 80, reps: 8 },
              { weight: 80, reps: 8 },
              { weight: 80, reps: 8 },
            ],
          },
        ],
      },
      {
        label: 'Низ',
        exercises: [{ name: 'Жим лёжа', targetSets: Array.from({ length: 5 }, () => ({ weight: 70, reps: 10 })) }],
      },
    ]);
    writePlanDaySelection(todayPlanDate(), 0);
    saveActiveSession(makeSession([{ name: 'Жим лёжа', sets: 1 }]));

    const { container, unmount } = render(<WorkoutMiniPult />);
    const bar = container.querySelector('[role="progressbar"]') as HTMLElement;
    // День 1 — 3 плановых подхода (1/3 = 33%), а не max(3,5) = 5 (20%).
    expect(bar.getAttribute('aria-valuenow')).toBe('33');
    unmount();
  });

  it('(h) карточка дня с выбором дня доступна из дока зала', async () => {
    seedPlan([
      { label: 'Верх', exercises: planExercises('Верх', 2) },
      { label: 'Низ', exercises: planExercises('Низ', 3) },
    ]);
    writePlanDaySelection(todayPlanDate(), 0);
    const { SessionWidgetsDock } = await import('../SessionWidgetsDock');
    const { container, unmount } = render(<SessionWidgetsDock />);
    fireEvent.click(container.querySelector('[data-act="dock-toggle"]') as HTMLElement);
    expect(container.querySelector('[data-sub="day"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-sub="day"]') as HTMLElement);
    expect(container.querySelector('[data-widget="workout-daycard"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-ex]')).toHaveLength(2);
    expect(container.querySelector('[data-act="day-start"]')).not.toBeNull();
    unmount();
  });
});
