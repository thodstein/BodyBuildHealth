/**
 * activity-heatmap.test.tsx — «🔥 Тепловая карта (12 нед)»: расчёт по локальным
 * датам (12 недель, объём по дням, пады), единицы профиля в подсказках и
 * встраивание в полный отчёт (WorkoutSummaryReport) как блок «Тепловая карта».
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ActivityHeatmap, buildActivityHeatmap } from '../ActivityHeatmap';
import { PLAYER_REPORT_BLOCKS, ReportBlockPicker, WorkoutSummaryReport } from '../WorkoutSummaryReport';
import { ALL_REPORT_BLOCKS } from '../../../../engines/workout-summary.engine';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { formatWeight } from '../../../../core/profile-units';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import type { StrengthLogEntry, WorkoutLog } from '../../../../core/types';

function seedProfile(units: 'metric' | 'imperial'): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        system: { preferredUnits: units },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function mkWorkout(date: string, volume: number, id = `w_${date}_${volume}`): WorkoutLog {
  return {
    id,
    date,
    duration: 60,
    overallRPE: 7,
    recoveryBefore: 4,
    split: 'FullBody',
    exercises: [
      {
        id: `${id}_bench`,
        date,
        exerciseId: 'bench_bar',
        exerciseName: 'Жим штанги лёжа',
        isCompound: true,
        weekNumber: 1,
        sets: [{ weight: 80, reps: 8, rir: 2, rpe: 7 }],
        totalVolume: volume,
        estimated1RM: 101,
      },
    ] as StrengthLogEntry[],
  };
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('buildActivityHeatmap', () => {
  it('12 недель: суммирует объём по дням, игнорирует битые даты, считает maxVol без падов', () => {
    // Среда 2026-12-16: в сетке 12 колонок по 7 дней, хвостовые пады после
    // сегодняшнего дня, реальных дней — 77 + leadPad (78..84).
    const today = '2026-12-16';
    const data = buildActivityHeatmap(
      [
        mkWorkout(today, 640, 'a'),
        mkWorkout(today, 100, 'b'),
        mkWorkout('2026-12-01', 200, 'c'),
        { ...mkWorkout('bad-date', 999, 'd') },
      ],
      today,
    );
    expect(data.weeks).toHaveLength(12);
    const cells = data.weeks.flat();
    expect(cells).toHaveLength(84);
    const real = cells.filter((c) => !c.pad);
    expect(real.length).toBeGreaterThanOrEqual(78);
    expect(real.length).toBeLessThanOrEqual(84);
    expect(cells.find((c) => c.date === today)?.vol).toBe(740);
    expect(cells.find((c) => c.date === '2026-12-01')?.vol).toBe(200);
    // Пады — только выравнивание/будущие дни, объём у них -1 и в maxVol не входит.
    expect(cells.some((c) => c.pad && c.vol === -1)).toBe(true);
    expect(real.every((c) => c.vol >= 0)).toBe(true);
    expect(data.maxVol).toBe(740);
    expect(data.monthLabels.length).toBeGreaterThan(0);
    expect(data.monthLabels.every((m) => m.week >= 0 && m.week < 12 && !!m.label)).toBe(true);
  });

  it('пустая история и невалидный today → 12 недель без выдуманных объёмов, maxVol=1', () => {
    const data = buildActivityHeatmap([], 'nope');
    expect(data.weeks).toHaveLength(12);
    const real = data.weeks.flat().filter((c) => !c.pad);
    expect(real.every((c) => c.vol === 0)).toBe(true);
    expect(real.some((c) => c.date === localIsoDate())).toBe(true);
    expect(data.maxVol).toBe(1);
  });
});

describe('ActivityHeatmap: единицы профиля и разметка', () => {
  it('metric: подсказка/aria-подпись дня содержит объём в кг, 84 реальных дня', () => {
    seedProfile('metric');
    const today = localIsoDate();
    const { container } = render(<ActivityHeatmap workouts={[mkWorkout(today, 1280)]} />);
    expect(screen.getByTestId('activity-heatmap').textContent).toContain('Тепловая карта (12 нед)');
    const realCells = container.querySelectorAll('[role="img"]').length;
    expect(realCells).toBeGreaterThanOrEqual(78);
    expect(realCells).toBeLessThanOrEqual(84);
    const label = `${today}: ${formatWeight(1280, 'metric')}`;
    expect(screen.getByRole('img', { name: label })).toBeTruthy();
    expect(screen.getByRole('img', { name: label }).getAttribute('title')).toBe(label);
  });

  it('imperial: подсказка дня в lb, без «кг»', () => {
    seedProfile('imperial');
    const today = localIsoDate();
    render(<ActivityHeatmap workouts={[mkWorkout(today, 1280)]} />);
    const label = `${today}: ${formatWeight(1280, 'imperial')}`;
    const cell = screen.getByRole('img', { name: label });
    expect(cell.getAttribute('title')).toBe(label);
    expect(label).toContain('lb');
    expect(screen.getByTestId('activity-heatmap').textContent).not.toContain('кг');
  });
});

describe('Полный отчёт: блок «Тепловая карта»', () => {
  it('блок есть в REPORT_BLOCKS/PLAYER_REPORT_BLOCKS и рендерится в отчёте по умолчанию', () => {
    seedProfile('metric');
    expect(ALL_REPORT_BLOCKS).toContain('heatmap');
    expect(PLAYER_REPORT_BLOCKS).toContain('heatmap');
    const picker = render(<ReportBlockPicker value={ALL_REPORT_BLOCKS} onChange={() => {}} />);
    expect(picker.container.textContent).toContain('Тепловая карта');
    picker.unmount();

    const today = localIsoDate();
    const old = shiftIsoDate(today, -10);
    const { container } = render(
      <WorkoutSummaryReport
        workouts={[mkWorkout(today, 640, 'cur')]}
        baselineWorkouts={[mkWorkout(old, 320, 'old')]}
        blocks={ALL_REPORT_BLOCKS}
        showSelector={false}
      />,
    );
    expect(container.querySelector('[data-report-block="heatmap"]')).toBeTruthy();
    expect(screen.getByTestId('activity-heatmap')).toBeTruthy();
    // Карта строится по всей истории: и текущая тренировка, и база периода.
    expect(screen.getByRole('img', { name: `${today}: ${formatWeight(640, 'metric')}` })).toBeTruthy();
    expect(screen.getByRole('img', { name: `${old}: ${formatWeight(320, 'metric')}` })).toBeTruthy();
  });

  it('imperial: подсказки карты в lb; при выключенном блоке карты нет', () => {
    seedProfile('imperial');
    const today = localIsoDate();
    const first = render(
      <WorkoutSummaryReport
        workouts={[mkWorkout(today, 640, 'cur')]}
        baselineWorkouts={[]}
        blocks={ALL_REPORT_BLOCKS}
        showSelector={false}
      />,
    );
    const lbLabel = `${today}: ${formatWeight(640, 'imperial')}`;
    expect(screen.getByRole('img', { name: lbLabel }).getAttribute('title')).toBe(lbLabel);
    expect(lbLabel).toContain('lb');
    expect(first.container.querySelector('[data-report-block="heatmap"]')?.textContent).not.toContain('кг');
    first.unmount();

    const second = render(
      <WorkoutSummaryReport
        workouts={[mkWorkout(today, 640, 'cur')]}
        baselineWorkouts={[]}
        blocks={['totals']}
        showSelector={false}
      />,
    );
    expect(second.container.querySelector('[data-report-block="heatmap"]')).toBeNull();
    expect(screen.queryByTestId('activity-heatmap')).toBeNull();
  });
});
