/**
 * diary-hub-extras.test.tsx — расширения хаба дневника:
 *  • «Ещё → Виджеты» открывает «Студию виджетов» (WidgetsSetupCard) с превью и возвратом;
 *  • сезонный баннер «Год в цифрах» на «Сегодня» (декабрь/январь, честная eligibility)
 *    и переход в «Итоги» на период «год» через deep-link;
 *  • единицы профиля (E7): недельный объём и объём последней тренировки в кг/т ↔ lb.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrainingDiaryHub } from '../TrainingDiaryHub';
import { formatTonnage } from '../../../../core/profile-units';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

const baseProps: any = {
  diary: {
    checkProgressionAlerts: async () => [],
    saveWorkoutLog: async () => {},
    saveStrengthLog: async () => {},
    deleteWorkoutLog: async () => {},
    updateWorkoutLog: async () => {},
  },
  diaryStats: [],
  diaryProgress: [],
  historyWorkouts: [],
  macrocycle: null,
  selectedWeek: 1,
  level: 'intermediate',
  onRefresh: () => {},
  trainingOutput: null,
  goal: 'bulk',
  daysPerWeek: 4,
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

function makeWorkout(date: string, id: string, weight = 80, reps = 5) {
  return {
    id,
    date,
    duration: 45,
    overallRPE: 8,
    recoveryBefore: 5,
    split: 'Верх',
    notes: '',
    exercises: [
      {
        id: `${id}_bench`,
        date,
        exerciseId: 'bench_press',
        exerciseName: 'Жим штанги лёжа',
        sets: [{ weight, reps, rir: 2, rpe: 8 }],
        totalVolume: weight * reps,
        estimated1RM: Math.round(weight * 1.25),
        isCompound: true,
        weekNumber: 1,
      },
    ],
  };
}

function makeEligibleHistory(year = 2026) {
  const out = [];
  for (let i = 0; i < 12; i += 1) {
    const month = 3 + (i % 8);
    const day = 1 + (i % 20);
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    out.push(makeWorkout(date, `w${i}`));
  }
  return out;
}

function freezeDate(y: number, monthIndex: number, day: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(y, monthIndex, day, 10, 0, 0));
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  _resetProfileModuleStateForTests();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('TrainingDiaryHub — «Ещё → Виджеты» (студия виджетов)', () => {
  it('клик по пункту «Виджеты» открывает студию с превью, «← Ещё» возвращает список', async () => {
    render(<TrainingDiaryHub {...baseProps} initialMode="more" />);
    fireEvent.click(screen.getByRole('button', { name: /Виджеты/ }));
    const card = await screen.findByTestId('widgets-setup-card');
    expect(card).toBeTruthy();
    expect(screen.getByTestId('widget-preview-summary')).toBeTruthy();
    expect(screen.getByTestId('widget-preview-workout')).toBeTruthy();

    const back = document.querySelector('[data-act="widgets-back"]') as HTMLElement | null;
    expect(back).not.toBeNull();
    fireEvent.click(back as HTMLElement);
    expect(await screen.findByText('Ещё разделы дневника')).toBeTruthy();
  });

  it('SSR: режим widgets рендерит студию и превью без window/localStorage-падений', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="widgets" />);
    expect(html).toContain('widgets-setup-card');
    expect(html).toContain('widget-preview-summary');
    expect(html).not.toContain('NaN');
  });
});

describe('TrainingDiaryHub — сезонный баннер «Год в цифрах»', () => {
  it('декабрь + eligible-история: баннер показывает факты и открывает «Итоги» на годе', async () => {
    freezeDate(2026, 11, 20);
    const history = makeEligibleHistory(2026);
    const setSpy = vi.spyOn(Storage.prototype, 'setItem');

    render(<TrainingDiaryHub {...baseProps} initialMode="record" historyWorkouts={history} daysPerWeek={4} />);
    const banner = screen.getByTestId('year-in-review-banner-today');
    expect(banner.textContent).toContain('2026');
    expect(banner.textContent).toContain('12 трен.');
    expect(banner.textContent).toContain(formatTonnage(4800, 'metric'));
    expect(banner.textContent).toContain('4.8 т');

    fireEvent.click(within(banner).getByRole('button', { name: 'Открыть Год в цифрах' }));
    const yearBtn = document.querySelector('[data-period="year"]');
    expect(yearBtn?.getAttribute('aria-pressed')).toBe('true');
    const stored = setSpy.mock.calls.find(([key]) => key === 'he:summary-open-period');
    expect(stored?.[1]).toContain('"v":"year"');
    const anchor = setSpy.mock.calls.find(([key]) => key === 'he:summary-open-anchor');
    expect(anchor?.[1]).toContain('"v":"2026-12-31"');
    // Перешли в «Итоги»: экран хаба итогов на месте, баннер «Сегодня» больше не рендерится.
    expect(document.querySelector('[data-summary-hub="1"]')).not.toBeNull();
    expect(screen.queryByTestId('year-in-review-banner-today')).toBeNull();
  });

  it('январь 2027: баннер показывает eligible 2026 и открывает «Итоги» с якорем 2026-12-31', () => {
    freezeDate(2027, 0, 15);
    const history = makeEligibleHistory(2026);
    const setSpy = vi.spyOn(Storage.prototype, 'setItem');

    render(<TrainingDiaryHub {...baseProps} initialMode="record" historyWorkouts={history} daysPerWeek={4} />);
    const banner = screen.getByTestId('year-in-review-banner-today');
    expect(banner.textContent).toContain('2026');
    expect(banner.textContent).not.toContain('2027');
    expect(banner.textContent).toContain('12 трен.');
    expect(banner.textContent).toContain('4.8 т');

    fireEvent.click(within(banner).getByRole('button', { name: 'Открыть Год в цифрах' }));
    expect(document.querySelector('[data-period="year"]')?.getAttribute('aria-pressed')).toBe('true');
    const periodCall = setSpy.mock.calls.find(([key]) => key === 'he:summary-open-period');
    expect(periodCall?.[1]).toContain('"v":"year"');
    const anchorCall = setSpy.mock.calls.find(([key]) => key === 'he:summary-open-anchor');
    expect(anchorCall?.[1]).toContain('"v":"2026-12-31"');
    expect(document.querySelector('[data-summary-hub="1"]')).not.toBeNull();
    expect(screen.queryByTestId('year-in-review-banner-today')).toBeNull();
  });

  it('декабрь: мало тренировок (не eligible) → баннера нет', () => {
    freezeDate(2026, 11, 20);
    render(
      <TrainingDiaryHub
        {...baseProps}
        initialMode="record"
        historyWorkouts={[
          makeWorkout('2026-03-01', 'a'),
          makeWorkout('2026-03-02', 'b'),
          makeWorkout('2026-03-03', 'c'),
        ]}
      />,
    );
    expect(screen.queryByTestId('year-in-review-banner-today')).toBeNull();
  });

  it('не сезон (июнь): баннера нет даже с eligible-историей', () => {
    freezeDate(2026, 5, 15);
    render(
      <TrainingDiaryHub
        {...baseProps}
        initialMode="record"
        historyWorkouts={makeEligibleHistory(2026)}
        daysPerWeek={4}
      />,
    );
    expect(screen.queryByTestId('year-in-review-banner-today')).toBeNull();
  });
});

describe('TrainingDiaryHub — единицы профиля (E7)', () => {
  it('недельный объём и объём последней тренировки: metric → кг/т, imperial → lb', () => {
    freezeDate(2026, 8, 16); // сентябрь — вне сезонного баннера
    const diaryProgress = [
      {
        week: 38,
        year: 2026,
        totalVolume: 12400,
        workoutCount: 3,
        compoundWorkouts: 3,
        isolationWorkouts: 0,
        total1RM: 100,
      },
    ];
    const last = makeWorkout('2026-09-15', 'last');

    const first = render(
      <TrainingDiaryHub {...baseProps} initialMode="record" diaryProgress={diaryProgress} historyWorkouts={[last]} />,
    );
    expect(screen.getByTestId('today-week-volume').textContent).toBe('12.4 т');
    expect(screen.getByTestId('today-last-volume').textContent).toBe('400 кг');
    first.unmount();

    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ name: '', id: '', settings: { system: { preferredUnits: 'imperial' } } }),
    );
    _resetProfileModuleStateForTests();
    render(
      <TrainingDiaryHub {...baseProps} initialMode="record" diaryProgress={diaryProgress} historyWorkouts={[last]} />,
    );
    expect(screen.getByTestId('today-week-volume').textContent).toBe(formatTonnage(12400, 'imperial'));
    expect(screen.getByTestId('today-week-volume').textContent).toContain('lb');
    expect(screen.getByTestId('today-last-volume').textContent).toBe('882 lb');
  });
});
