/**
 * training-diary-start.test.tsx — «Начать тренировку» из дневника.
 *
 * Дневник дергал onGoWorkout, а тот ставил только runtimeStarted. При
 * сохранённом плане ПЛ/ББ зона проведения рисует лишь карточку плана, поэтому
 * клик не запускал тренировку и человек оставался на свёрнутой карточке.
 * Теперь дневник шлёт he-workout-open — тот же путь, что виджеты.
 *
 * Вторая часть замка: подпись старта в дневнике обязана называть тот же день
 * runtime-плана (`he_pl_runtime`), который откроет зона выполнения, а не день
 * недели из `trainingOutput.plan`.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { TrainingScreen } from '../../TrainingScreen';
import { TrainingDiaryHub } from '../TrainingDiaryHub';
import { pickPlanDayIndex } from '../../../../engines/training-day.engine';
import { planDayWithSelection, todayPlanDate } from '../../../../core/plan-day-selection';
import { getProfile } from '../../../../core/profile-manager';

const day = (label: string, exercise: string, sets = 2) => ({
  label,
  exercises: [
    {
      name: exercise,
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: Array.from({ length: sets }, () => ({ weight: 80, reps: 8, rir: 2 })),
    },
  ],
});

const runtimePlan = (days = 3) => ({
  focus: 'Сплит',
  week: 1,
  track: 'pl',
  startDate: todayPlanDate(),
  days: [
    day('День 1 · Грудь', 'Жим штанги лёжа'),
    day('День 2 · Спина', 'Тяга штанги'),
    day('День 3 · Ноги', 'Приседания со штангой'),
  ].slice(0, days),
});

const expectedRuntimeDay = (days: number): number => {
  let training: any = null;
  try {
    training = (getProfile() as any)?.settings?.training ?? null;
  } catch {
    training = null;
  }
  return planDayWithSelection(
    todayPlanDate(),
    days,
    pickPlanDayIndex({
      iso: todayPlanDate(),
      training,
      planDays: days,
      startDate: todayPlanDate(),
    }),
  );
};

const hubProps = {
  diary: { checkProgressionAlerts: async () => [] } as any,
  diaryStats: [],
  diaryProgress: [],
  historyWorkouts: [],
  macrocycle: null,
  selectedWeek: 1,
  level: 'intermediate',
  onRefresh: () => {},
  trainingOutput: null as any,
  goal: 'bulk',
  daysPerWeek: 3,
  splitType: 'auto',
  periodizationType: 'auto',
  mesoLength: 12,
  tprofile: {
    weakPoints: [],
    bodyWeight: 80,
    onCourse: false,
    courseIntensity: 1,
    goal: 'bulk',
    level: 'intermediate',
  },
  linked: { profile: { settings: { personal: { height: 175 } } } },
};

describe('TrainingScreen: старт тренировки из дневника', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('с планом ПЛ открывает проведение, а не оставляет карточку свёрнутой', async () => {
    localStorage.setItem('he_pl_runtime', JSON.stringify(runtimePlan(1)));
    const { container } = render(<TrainingScreen initialSubTab="diary" />);

    await waitFor(() => expect(container.querySelector('[data-act="diary-start"]')).not.toBeNull(), { timeout: 5000 });
    await act(async () => {
      fireEvent.click(container.querySelector('[data-act="diary-start"]') as HTMLElement);
    });

    await waitFor(() => expect(container.querySelector('.hub-exec')).not.toBeNull(), { timeout: 5000 });
    // data-act="session-start" — это и есть свёрнутая карточка плана.
    expect(container.querySelector('[data-act="session-start"]')).toBeNull();
    expect(container.textContent).toContain('Проведение тренировки');
  });

  it('подпись дневника называет тот же день плана, что откроет зона выполнения', async () => {
    const runtime = runtimePlan(3);
    localStorage.setItem('he_pl_runtime', JSON.stringify(runtime));
    const expected = expectedRuntimeDay(3);
    const expectedLabel = runtime.days[expected].label;

    const { container } = render(<TrainingScreen initialSubTab="diary" />);
    await waitFor(() => expect(container.querySelector('[data-act="diary-start"]')).not.toBeNull(), { timeout: 5000 });

    const diaryStart = container.querySelector('[data-act="diary-start"]') as HTMLElement;
    expect(diaryStart.textContent).toContain(expectedLabel);
    expect(diaryStart.textContent).toContain('1 упр.');
    expect(diaryStart.textContent).toContain('2 подх.');
    expect(diaryStart.textContent).toContain(`День ${expected + 1}/3`);

    await act(async () => {
      fireEvent.click(diaryStart);
    });
    await waitFor(() => expect(container.querySelector('.hub-exec')).not.toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(container.querySelector('[data-session="player"] [role="tab"]')).not.toBeNull(), {
      timeout: 5000,
    });

    // Тот же день: активный чип плеера — подпись из дневника.
    const active = container.querySelector(
      `[aria-label="Выбрать ${expectedLabel}"][aria-pressed="true"]`,
    ) as HTMLElement | null;
    expect(active).not.toBeNull();
  });
});

describe('TrainingDiaryHub: подпись старта — runtime-план, а не день недели', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('runtime-план важнее weekday trainingOutput.plan и получает hint «День N/M»', () => {
    const runtime = runtimePlan(3);
    localStorage.setItem('he_pl_runtime', JSON.stringify(runtime));

    const todayIdx = (new Date().getDay() + 6) % 7;
    const weekdayPlan = Array.from({ length: 7 }, () => ({ name: 'Отдых', duration: 0, exercises: [] as any[] }));
    weekdayPlan[todayIdx] = {
      name: 'НЕДЕЛЬНЫЙ ПЛАН',
      duration: 55,
      exercises: [
        { name: 'Старое упражнение A', sets: 3, reps: 8 },
        { name: 'Старое упражнение B', sets: 4, reps: 10 },
      ],
    } as any;

    const { container } = render(
      <TrainingDiaryHub
        {...hubProps}
        trainingOutput={{ plan: weekdayPlan } as any}
        initialMode="record"
        onStartSession={() => {}}
      />,
    );
    const start = container.querySelector('[data-act="diary-start"]') as HTMLElement;
    expect(start).not.toBeNull();
    const expected = expectedRuntimeDay(3);
    const expectedLabel = runtime.days[expected].label;
    expect(start.textContent).toContain(expectedLabel);
    expect(start.textContent).not.toContain('НЕДЕЛЬНЫЙ ПЛАН');
    expect(start.textContent).toContain('1 упр.');
    expect(start.textContent).toContain('2 подх.');
    expect(start.textContent).toContain(`День ${expected + 1}/3`);
  });
});
