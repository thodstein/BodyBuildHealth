/**
 * diary-summary-recap-integration.test.tsx — интеграция S3 в «Итоги» дневника:
 * кнопки «Месяц в цифрах» / «Год в цифрах» открывают TrainingRecapOverlay с
 * текущим якорем (сегодня — если период не месяц/год), Escape закрывает;
 * без тренировок кнопок нет; SSR не падает.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiarySummaryHub } from '../DiarySummaryHub';
// deep-link из виджетов W2/W3/W4: period/exercise через sessionStorage
import { DiaryHubContext, type DiaryHubCtx } from '../diary-hub-context';
import { localIsoDate, mondayOfIso, shiftIsoDate } from '../../../../core/local-date';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { SUMMARY_ANCHOR_KEY, SUMMARY_PERIOD_KEY, storeSummaryPeriodDeepLink } from '../../../../core/widget-deep-link';
import {
  buildMonthlyRecap,
  loadRecapArchive,
  saveMonthlyRecapSnapshot,
} from '../../../../engines/training-recap.engine';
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
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  try {
    sessionStorage.clear();
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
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

function eligibleYearWorkouts(year: number): WorkoutLog[] {
  const list: WorkoutLog[] = [];
  for (let m = 1; m <= 12; m += 1) {
    list.push(mkWorkout(`${year}-${String(m).padStart(2, '0')}-10`));
  }
  return list;
}

describe('DiarySummaryHub — архив снимков и сезонный баннер (S3)', () => {
  it('архив: чип «Архив: <label>» открывает оверлей месяца по anchor ym-15 и закрывается', () => {
    const ym = '2026-10';
    const octWorkout = mkWorkout('2026-10-15');
    const recap = buildMonthlyRecap([octWorkout], ym, '2026-12-20');
    const saved = saveMonthlyRecapSnapshot(recap, { savedAt: '2026-11-01T00:00:00.000Z' });
    expect(saved.ok).toBe(true);

    render(
      <DiaryHubContext.Provider value={makeHub([octWorkout])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );

    const archiveRow = screen.getByTestId('recap-archive');
    expect(archiveRow.textContent).toContain('Архив:');
    expect(archiveRow.textContent).toContain('Октябрь 2026');

    const chip = screen.getByTestId('recap-archive-2026-10') as HTMLButtonElement;
    expect(chip.tagName).toBe('BUTTON');
    expect(chip.getAttribute('type')).toBe('button');
    expect(parseInt(chip.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(chip);

    expect(document.querySelector('[data-recap-backdrop="1"]')).not.toBeNull();
    expect(document.body.textContent).toContain('Месяц в цифрах · Октябрь 2026');
    expect(document.body.textContent).not.toContain('NaN');

    fireEvent.click(document.querySelector('[data-recap-backdrop="1"] [aria-label="Закрыть"]') as HTMLElement);
    expect(document.querySelector('[data-recap-backdrop="1"]')).toBeNull();
  });

  it('ручное сохранение снимка в оверлее обновляет архив после закрытия', () => {
    const today = localIsoDate();
    render(
      <DiaryHubContext.Provider value={makeHub([mkWorkout(today)])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    expect(screen.queryByTestId('recap-archive')).toBeNull();

    fireEvent.click(screen.getByTestId('summary-open-recap-month'));
    const saveBtn = document.querySelector('[data-recap-save="1"]') as HTMLElement | null;
    expect(saveBtn).not.toBeNull();
    fireEvent.click(saveBtn as HTMLElement);
    fireEvent.click(document.querySelector('[data-recap-backdrop="1"] [aria-label="Закрыть"]') as HTMLElement);
    expect(document.querySelector('[data-recap-backdrop="1"]')).toBeNull();

    expect(screen.getByTestId('recap-archive')).toBeTruthy();
    expect(screen.getByTestId(`recap-archive-${today.slice(0, 7)}`)).toBeTruthy();
  });

  it('сезонный баннер в декабре: eligible фикстура показывает «Год в цифрах готов» и открывает год', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
    try {
      render(
        <DiaryHubContext.Provider value={makeHub(eligibleYearWorkouts(2026))}>
          <DiarySummaryHub />
        </DiaryHubContext.Provider>,
      );
      const banner = screen.getByTestId('year-in-review-banner');
      expect(banner.textContent).toContain('Год в цифрах готов');
      expect(banner.textContent).toContain('2026');
      expect(banner.textContent).toContain('12');

      const openBtn = screen.getByTestId('year-in-review-open') as HTMLButtonElement;
      expect(openBtn.tagName).toBe('BUTTON');
      expect(parseInt(openBtn.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
      fireEvent.click(openBtn);
      expect(document.querySelector('[data-recap-backdrop="1"]')).not.toBeNull();
      expect(document.body.textContent).toContain('Год в цифрах · 2026');
      expect(document.body.textContent).not.toContain('NaN');
    } finally {
      vi.useRealTimers();
    }
  });

  it('сезонный баннер не показывается для незрелого года и вне декабря–января', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
      render(
        <DiaryHubContext.Provider value={makeHub([mkWorkout('2026-01-10'), mkWorkout('2026-02-10')])}>
          <DiarySummaryHub />
        </DiaryHubContext.Provider>,
      );
      expect(screen.queryByTestId('year-in-review-banner')).toBeNull();
      cleanup();

      // Июнь: даже eligible-история не показывает сезонный баннер.
      vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
      const summerWorkouts: WorkoutLog[] = [];
      for (let d = 1; d <= 12; d += 1) summerWorkouts.push(mkWorkout(`2026-01-${String(d).padStart(2, '0')}`));
      render(
        <DiaryHubContext.Provider value={makeHub(summerWorkouts)}>
          <DiarySummaryHub />
        </DiaryHubContext.Provider>,
      );
      expect(screen.queryByTestId('year-in-review-banner')).toBeNull();
      // Это самый обычный экран «Итоги» без NaN.
      expect(document.body.textContent).not.toContain('NaN');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('DiarySummaryHub — архивный снимок и deep-link anchor (S3/P1)', () => {
  it('архив при пустой истории: чип остаётся, открывает entry.data, не перезаписывает архив', () => {
    const ym = '2025-11';
    const archivedWorkouts = [mkWorkout(`${ym}-05`), mkWorkout(`${ym}-12`)];
    const recap = buildMonthlyRecap(archivedWorkouts, ym, '2026-12-20');
    const saved = saveMonthlyRecapSnapshot(recap, { savedAt: '2025-12-01T00:00:00.000Z' });
    expect(saved.ok).toBe(true);

    // Текущая история пустая — архивный чип всё равно видим.
    render(
      <DiaryHubContext.Provider value={makeHub([])}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );
    const row = screen.getByTestId('recap-archive');
    expect(row.textContent).toContain('Архив:');
    expect(row.textContent).toContain('Ноябрь 2025');

    const chip = screen.getByTestId(`recap-archive-${ym}`) as HTMLButtonElement;
    expect(chip.tagName).toBe('BUTTON');
    expect(parseInt(chip.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    const setSpy = vi.spyOn(localStorage, 'setItem');
    fireEvent.click(chip);

    expect(document.querySelector('[data-recap-backdrop="1"]')).not.toBeNull();
    expect(document.querySelector('[data-recap-archived="1"]')).toBeTruthy();
    expect(document.body.textContent).toContain('Месяц в цифрах · Ноябрь 2025');
    expect(document.body.textContent).toContain('2 тренировки');
    expect(document.body.textContent).not.toContain('NaN');
    // Архивный просмотр не автосохраняется и не перезаписывает снимок.
    expect(setSpy).not.toHaveBeenCalled();
    expect(loadRecapArchive()[0].savedAt).toBe('2025-12-01T00:00:00.000Z');
    setSpy.mockRestore();
  });

  it('deep-link year + anchor 2025-12-31 открывает период 2025 и годовой оверлей 2025; ключи очищены', () => {
    storeSummaryPeriodDeepLink('year', '2025-12-31');
    render(
      <DiaryHubContext.Provider value={makeHub(eligibleYearWorkouts(2025))}>
        <DiarySummaryHub />
      </DiaryHubContext.Provider>,
    );

    const yearBtn = document.querySelector('button[data-period="year"]') as HTMLButtonElement | null;
    expect(yearBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-summary-hub="1"]')?.textContent || '').toContain('2025');
    // Deep-link одноразовый: clearSummaryPeriodDeepLink снимает и период, и анкер.
    expect(sessionStorage.getItem(SUMMARY_PERIOD_KEY)).toBeNull();
    expect(sessionStorage.getItem(SUMMARY_ANCHOR_KEY)).toBeNull();

    fireEvent.click(screen.getByTestId('summary-open-recap-year'));
    expect(document.body.textContent).toContain('Год в цифрах · 2025');
    expect(document.body.textContent).not.toContain('NaN');
  });
});
