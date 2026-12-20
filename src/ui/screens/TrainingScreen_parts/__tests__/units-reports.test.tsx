/**
 * units-reports.test.tsx — единицы профиля (metric/imperial) в отчётах:
 * «Сводный отчёт» показывает веса, тоннаж, e1RM, плотность, план, подходы и
 * рекорды в lb с явными подписями; метрика по умолчанию не меняется; канон
 * данных остаётся килограммовым.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WorkoutSummaryReport } from '../WorkoutSummaryReport';
import { DiaryReportView } from '../DiaryReportView';
import { TrainingDiaryHub } from '../TrainingDiaryHub';
import type { DiaryHubCtx } from '../diary-hub-context';
import { ALL_REPORT_BLOCKS } from '../../../../engines/workout-summary.engine';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { getProfileUnits } from '../../../../core/profile-units';
import type { WorkoutLog, StrengthLogEntry } from '../../../../core/types';
import type { StrengthDiary } from '../../../../engines/strength-diary.engine';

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

const mkWorkout = (date: string, split = 'FullBody'): WorkoutLog => ({
  id: `w_${date}`,
  date,
  duration: 60,
  overallRPE: 7,
  recoveryBefore: 4,
  split,
  exercises: [
    {
      id: `${date}_bench`,
      date,
      exerciseId: 'bench_bar',
      exerciseName: 'Жим штанги лёжа',
      isCompound: true,
      weekNumber: 1,
      sets: [
        { weight: 80, reps: 8, rir: 2, rpe: 7 },
        { weight: 80, reps: 8, rir: 1, rpe: 8 },
      ],
      totalVolume: 1280,
      estimated1RM: 101,
    },
    {
      id: `${date}_squat`,
      date,
      exerciseId: 'squat',
      exerciseName: 'Приседания со штангой',
      isCompound: true,
      weekNumber: 1,
      sets: [{ weight: 100, reps: 5, rir: 2, rpe: 7 }],
      totalVolume: 500,
      estimated1RM: 117,
    },
  ] as StrengthLogEntry[],
});

const workouts = [mkWorkout('2026-11-03'), mkWorkout('2026-11-05'), mkWorkout('2026-11-10')];

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('WorkoutSummaryReport: единицы профиля', () => {
  it('metric по умолчанию: кг/т и прежние подписи без lb', () => {
    const html = renderToStaticMarkup(
      <WorkoutSummaryReport workouts={workouts} blocks={ALL_REPORT_BLOCKS} showSelector={false} />,
    );
    expect(getProfileUnits()).toBe('metric');
    // 5340 кг тоннажа → 5.3 т; подходы 80×8 и 100×5.
    expect(html).toContain('5.3 т');
    expect(html).toContain('кг/мин');
    expect(html).toContain('80×8');
    expect(html).toContain('100×5');
    const text = html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');
    expect(text).toContain('сила e1RM 117 кг');
    expect(html).not.toContain('lb');
  });

  it('imperial: веса, тоннаж, e1RM, плотность, план, подходы и рекорды — в lb без «кг»', () => {
    seedProfile('imperial');
    expect(getProfileUnits()).toBe('imperial');
    const html = renderToStaticMarkup(
      <WorkoutSummaryReport
        workouts={workouts}
        blocks={ALL_REPORT_BLOCKS}
        showSelector={false}
        previousWorkouts={[mkWorkout('2026-11-01')]}
        previousLabel="прошлой неделей"
        plan={[
          {
            name: 'Жим штанги лёжа',
            sets: [
              { weight: 80, reps: 8 },
              { weight: 80, reps: 8 },
            ],
          },
        ]}
      />,
    );
    const text = html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');
    // Тоннаж 5340 кг → 11 773 lb; 80 кг → 176.4 lb; 100 кг → 220.5 lb.
    expect(text).toContain('11 773 lb');
    expect(text).toContain('План → факт');
    expect(text).toContain('2 822 lb');
    expect(text).toContain('Плотность, lb/мин');
    expect(text).toContain('176.4 lb');
    expect(text).toContain('220.5 lb');
    expect(text).toContain('176.4×8');
    expect(text).toContain('220.5×5');
    expect(text).toContain('сила e1RM 257.9 lb');
    // Следующая сессия: тот же вес и +1 повтор, шаг +2.5 кг → +5.5 lb.
    expect(text).toContain('176.4×9');
    expect(text).toContain('220.5×6');
    expect(text).toContain('+5.5 lb');
    expect(text).not.toContain('кг');
    expect(html).not.toContain(' кг');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('imperial: рекорды и подходы показывают lb и явный e1RM', () => {
    seedProfile('imperial');
    const base = mkWorkout('2026-11-01');
    const stronger: WorkoutLog = {
      ...mkWorkout('2026-11-10'),
      id: 'w_2026-11-10_pr',
      exercises: [
        {
          id: '2026-11-10_bench',
          date: '2026-11-10',
          exerciseId: 'bench_bar',
          exerciseName: 'Жим штанги лёжа',
          isCompound: true,
          weekNumber: 1,
          sets: [{ weight: 85, reps: 8, rir: 2, rpe: 8 }],
          totalVolume: 680,
          estimated1RM: 108,
        },
      ] as StrengthLogEntry[],
    };
    const html = renderToStaticMarkup(
      <WorkoutSummaryReport
        workouts={[stronger]}
        blocks={['prs', 'sets', 'insights']}
        baselineWorkouts={[base]}
        showSelector={false}
      />,
    );
    const text = html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');
    expect(text).toContain('Рекорды периода');
    // 85 кг → 187.4 lb; e1RM 108 → 238.1 lb; подход 187.4×8.
    expect(text).toContain('187.4 lb');
    expect(text).toContain('187.4×8');
    expect(text).toContain('e1RM 238.1 lb');
    // Вывод о рекорде из движка тоже переведён в lb.
    expect(text).toContain('Жим штанги лёжа 238.1 lb');
    expect(text).not.toContain('кг');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('imperial: пустой отчёт остаётся честным', () => {
    seedProfile('imperial');
    const html = renderToStaticMarkup(<WorkoutSummaryReport workouts={[]} />);
    expect(html).toContain('Нет данных для отчёта');
    expect(html).not.toContain('lb');
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe('DiaryReportView: копируемый отчёт в единицах профиля', () => {
  it('imperial: копирование из дневника отдаёт lb-текст без «кг»', async () => {
    seedProfile('imperial');
    const writes: string[] = [];
    const orig = (navigator as any).clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (s: string) => {
          writes.push(s);
          return Promise.resolve();
        },
      },
      configurable: true,
    });
    const stubDiary = new Proxy(
      {},
      {
        get: () => () => Promise.resolve([]),
      },
    ) as unknown as StrengthDiary;
    try {
      render(
        <TrainingDiaryHub
          diary={stubDiary}
          diaryStats={[]}
          diaryProgress={[]}
          historyWorkouts={workouts}
          macrocycle={null}
          selectedWeek={1}
          level="intermediate"
          onRefresh={() => {}}
          trainingOutput={null}
          goal="bulk"
          daysPerWeek={4}
          splitType="auto"
          periodizationType="auto"
          mesoLength={12}
          tprofile={{
            weakPoints: [],
            bodyWeight: 80,
            onCourse: false,
            courseIntensity: 1,
            goal: 'bulk',
            level: 'intermediate',
          }}
          linked={{ profile: { settings: { personal: { height: 175 } } } }}
          initialMode="summary"
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /Копировать отчёт|Скопировано/ }));
      await Promise.resolve();
      const text = writes.join('\n');
      // Охват по умолчанию — одна тренировка: 1780 кг → 3 924 lb; 80 кг → 176.4 lb.
      expect(text).toContain('Тоннаж: 3 924 lb');
      expect(text).toContain('176.4×8');
      expect(text).toContain('e1RM 222.7 lb');
      expect(text).not.toContain('кг');
      expect(text).not.toMatch(/NaN|Infinity|undefined/);
    } finally {
      Object.defineProperty(navigator, 'clipboard', { value: orig, configurable: true });
    }
  });
});

describe('DiaryReportView: подписи сессий в единицах профиля', () => {
  const makeHub = () =>
    ({
      historyWorkouts: workouts,
      trainingOutput: null,
      level: 'intermediate',
      setMode: () => {},
    }) as unknown as DiaryHubCtx;

  it('imperial: пикер сессии показывает тоннаж в lb без «кг» и метричных «т»', () => {
    seedProfile('imperial');
    const { container } = render(<DiaryReportView hub={makeHub()} />);
    // Последняя тренировка: 1280 + 500 = 1780 кг → 3 924 lb.
    const pickBtn = screen.getByRole('button', { name: 'Тренировка для отчёта' });
    expect(pickBtn.textContent).toContain('3 924 lb');
    expect(pickBtn.textContent).not.toContain('кг');
    expect(pickBtn.textContent).not.toContain(' т');

    // Список «Несколько» использует тот же workoutLabel.
    fireEvent.click(screen.getByRole('button', { name: /Несколько/ }));
    const text = container.textContent || '';
    expect(text).toContain('3 924 lb');
    expect(text).not.toContain('кг');
    expect(text).not.toMatch(/\d(?:[.,]\d+)?\s*т(?![а-яё])/iu);
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('metric: подпись сессии остаётся в тоннах, как раньше', () => {
    const { container } = render(<DiaryReportView hub={makeHub()} />);
    const pickBtn = screen.getByRole('button', { name: 'Тренировка для отчёта' });
    expect(pickBtn.textContent).toContain('1.8 т');
    expect(container.textContent).not.toContain('lb');
  });
});
