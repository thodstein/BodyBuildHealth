/**
 * diary-summary-recap-integration.test.tsx — интеграция S3 в «Итоги» дневника:
 * кнопки «Месяц в цифрах» / «Год в цифрах» открывают TrainingRecapOverlay с
 * текущим якорем (сегодня — если период не месяц/год), Escape закрывает;
 * без тренировок кнопок нет; SSR не падает.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiarySummaryHub } from '../DiarySummaryHub';
// deep-link из виджетов W2/W3/W4: period/exercise через sessionStorage
import { DiaryHubContext, type DiaryHubCtx } from '../diary-hub-context';
import { localIsoDate, mondayOfIso, shiftIsoDate } from '../../../../core/local-date';
import type { StrengthLogEntry, WorkoutLog } from '../../../../core/types';

function makeHub(workouts: WorkoutLog[], daysPerWeek = 0): DiaryHubCtx {
  return {
    historyWorkouts: workouts,
    daysPerWeek,
    level: 'intermediate',
    linked: null,
    trainingOutput: null,
    onGoRecord: undefined,
    onRefresh: () => {},
  } as unknown as DiaryHubCtx;
}

function mkWorkout(date: string): WorkoutLog {
  const exercises: StrengthLogEntry[] = [
    {
      id: `${date}_bench`,
      date,
      exerciseId: 'bench_press',
      exerciseName: 'Жим штанги лёжа',
      sets: [
        { weight: 80, reps: 8, rir: 2 },
        { weight: 80, reps: 8, rir: 2 },
      ],
      totalVolume: 1280,
      estimated1RM: 101,
      isCompound: true,
    },
  ];
  return {
    id: `w_${date}`,
    date,
    duration: 55,
    exercises,
    overallRPE: 8,
    recoveryBefore: 5,
    split: 'Upper',
  };
}

beforeEach(() => {
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('DiarySummaryHub + TrainingRecapOverlay (S3)', () => {
  it('deep-link W2/W3: he:summary-open-period открывает нужный период один раз и очищается', () => {
    const today = localIsoDate();
    sessionStorage.setItem('he:summary-open-period', 'month');
    render(
      <DiaryHubContext.Provider value={makeHub([mkWorkout(today)])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    const monthBtn = document.querySelector('button[data-period="month"]') as HTMLButtonElement | null;
    expect(monthBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(sessionStorage.getItem('he:summary-open-period')).toBeNull();

    // Повторный монтаж без флага возвращается к неделе по умолчанию.
    cleanup();
    render(
      <DiaryHubContext.Provider value={makeHub([mkWorkout(today)])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    expect(document.querySelector('button[data-period="week"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('deep-link W4: he:exercise-sheet-open открывает лист упражнения и очищает флаг', () => {
    const today = localIsoDate();
    sessionStorage.setItem('he:exercise-sheet-open', 'Жим штанги лёжа');
    render(
      <DiaryHubContext.Provider value={makeHub([mkWorkout(today)])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    const sheet = document.querySelector('[data-pl="exercise-history-sheet"]') as HTMLElement | null;
    expect(sheet).not.toBeNull();
    expect(sheet?.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(
      'История упражнения: Жим штанги лёжа',
    );
    expect(sessionStorage.getItem('he:exercise-sheet-open')).toBeNull();
  });
  it('без тренировок кнопок «Месяц/Год в цифрах» нет (и SSR не падает)', () => {
    const html = renderToStaticMarkup(
      <DiaryHubContext.Provider value={makeHub([])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    expect(html).not.toContain('Месяц в цифрах');
    expect(html).not.toContain('Год в цифрах');
    expect(html).not.toContain('NaN');
  });

  it('клик «Месяц в цифрах» открывает оверлей на текущем месяце, Escape закрывает', () => {
    const today = localIsoDate();
    const hub = makeHub([mkWorkout(today)]);
    render(
      <DiaryHubContext.Provider value={hub}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    const btnMonth = screen.getByTestId('summary-open-recap-month');
    expect(btnMonth.textContent).toContain('Месяц в цифрах');
    fireEvent.click(btnMonth);
    expect(document.querySelector('[data-recap-backdrop="1"]')).not.toBeNull();
    expect(document.body.textContent).toContain('Месяц в цифрах ·');
    expect(document.body.textContent).not.toContain('NaN');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('[data-recap-backdrop="1"]')).toBeNull();
  });

  it('клик «Год в цифрах» открывает годовой обзор без NaN/undefined и закрывается кнопкой', () => {
    const today = localIsoDate();
    const hub = makeHub([mkWorkout(today)]);
    render(
      <DiaryHubContext.Provider value={hub}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('summary-open-recap-year'));
    expect(document.querySelector('[data-recap-backdrop="1"]')).not.toBeNull();
    expect(document.body.textContent).toContain(`Год в цифрах · ${today.slice(0, 4)}`);
    expect(document.body.textContent).not.toContain('NaN');
    expect(document.body.textContent).not.toContain('undefined');
    const close = document.querySelector('[data-recap-backdrop="1"] [aria-label="Закрыть"]') as HTMLElement | null;
    expect(close).not.toBeNull();
    fireEvent.click(close as HTMLElement);
    expect(document.querySelector('[data-recap-backdrop="1"]')).toBeNull();
  });

  it('серия недель в recap считается по той же цели, что и «Итоги» хаба (goal 4 → нет серии; без цели → факт)', () => {
    const today = localIsoDate();
    const curMon = mondayOfIso(today) || today;
    const prevMon = shiftIsoDate(curMon, -7);
    const prev2Mon = shiftIsoDate(curMon, -14);
    const workouts = [
      mkWorkout(today),
      ...Array.from({ length: 3 }, (_, i) => mkWorkout(shiftIsoDate(prevMon, i))),
      ...Array.from({ length: 3 }, (_, i) => mkWorkout(shiftIsoDate(prev2Mon, i))),
    ];

    // Цель 4/нед: 1 на текущей и по 3 на прошлых → серии нет (как в хабе/виджете «Серия»).
    render(
      <DiaryHubContext.Provider value={makeHub(workouts, 4)}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('summary-open-recap-month'));
    expect(document.body.textContent).toContain('Серия недель');
    expect(document.body.textContent).toContain('нет серии');
    cleanup();

    // Цель не задана (0): серия фактом — текущая неделя + 2 прошлых = 3 недели.
    render(
      <DiaryHubContext.Provider value={makeHub(workouts, 0)}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('summary-open-recap-month'));
    expect(document.body.textContent).toContain('Серия недель');
    expect(document.body.textContent).toContain('3 недели');
  });

  it('кнопки — настоящие <button> с тач-целью ≥44px и без вложенной интерактивности', () => {
    const today = localIsoDate();
    render(
      <DiaryHubContext.Provider value={makeHub([mkWorkout(today)])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    for (const id of ['summary-open-recap-month', 'summary-open-recap-year']) {
      const el = screen.getByTestId(id) as HTMLButtonElement;
      expect(el.tagName).toBe('BUTTON');
      expect(el.getAttribute('type')).toBe('button');
      expect(el.querySelector('button,a,[role="button"]')).toBeNull();
      expect(parseInt(el.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }
  });
});
