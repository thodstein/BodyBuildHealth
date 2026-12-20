/**
 * diary-units.test.tsx — E7: единицы профиля (metric/imperial) в дневнике.
 *
 * Проверяем границу отображения/ввода: инпуты и подсказки в единицах профиля,
 * хранение всегда в кг; экспорт/сводки в истории — в lb для imperial.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { QuickEntry } from '../QuickEntry';
import { DiaryRecordingForm } from '../DiaryRecordingForm';
import { DiaryHistoryView } from '../DiaryHistoryView';
import {
  ProgressChartsCard,
  WarmupRampCard,
  WeeklyTargetsCard,
  WorkoutComparisonCard,
  WorkoutWeekCard,
} from '../diary-cards';
import { localIsoDate } from '../../../../core/local-date';
import { _resetProfileModuleStateForTests, updateSection } from '../../../../core/profile-manager';
import { getISOWeekNumber } from '../../../../engines/workout-logger.engine';
import type { WorkoutLog } from '../../../../core/types';

const BENCH = 'Жим штанги лёжа';

const seedUnits = (units: 'metric' | 'imperial') => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  updateSection('system', { preferredUnits: units });
};

const mockDiary = (saved: unknown[]) => ({
  saveWorkoutLog: async (log: unknown) => {
    saved.push(log);
  },
  saveStrengthLog: async () => {},
});

const mkWorkout = (id: string, date: string, exerciseName: string, sets: Array<Record<string, unknown>>): WorkoutLog =>
  ({
    id,
    date,
    duration: 60,
    overallRPE: 7,
    recoveryBefore: 5,
    split: 'PPL',
    notes: '',
    exercises: [
      {
        id: `${id}_ex`,
        date,
        exerciseId: 'bench_bar',
        exerciseName,
        sets,
        totalVolume: 0,
        estimated1RM: 0,
        isCompound: true,
        weekNumber: 1,
      },
    ],
  }) as unknown as WorkoutLog;

const flushAsyncSave = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
};

const addBenchToQuickEntry = async () => {
  const search = screen.getByPlaceholderText('🔍 Поиск упражнения...') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'жим' } });
  fireEvent.click(await screen.findByText(BENCH));
};

const addBenchToRecordForm = async (history: WorkoutLog[], saved: unknown[]) => {
  const utils = render(
    <DiaryRecordingForm
      diary={mockDiary(saved) as never}
      selectedWeek={1}
      onSave={() => {}}
      historyWorkouts={history}
    />,
  );
  const search = utils.container.querySelector('input[data-ex-search]') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'жим' } });
  fireEvent.click(await screen.findByText(BENCH));
  return utils;
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('QuickEntry: imperial ввод/подсказки/итоги, хранение в кг', () => {
  it('placeholder lb, ввод 176.4 lb сохраняет ≈80 кг, сводка тоннажа в lb', async () => {
    seedUnits('imperial');
    const saved: any[] = [];
    const { container } = render(
      <QuickEntry diary={mockDiary(saved) as never} historyWorkouts={[]} selectedWeek={1} onSave={() => {}} />,
    );
    await addBenchToQuickEntry();

    const weight = screen.getByPlaceholderText('lb') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '176.4' } });
    fireEvent.click(screen.getByText('✓ Записать'));
    fireEvent.click(container.querySelector('.qe-save') as HTMLElement);
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.weight).toBeCloseTo(80, 1);
    // Тоннаж сохранённой тренировки: 80 кг × 10 повт. = 800 кг → 1 764 lb.
    expect(container.textContent).toContain('1 764 lb');
  });

  it('seed/прошлый подход показываются в lb (80 кг → 176.4 lb)', async () => {
    seedUnits('imperial');
    const history = [mkWorkout('w1', '2026-09-01', BENCH, [{ weight: 80, reps: 8 }])];
    const { container } = render(
      <QuickEntry diary={mockDiary([]) as never} historyWorkouts={history} selectedWeek={1} onSave={() => {}} />,
    );
    await addBenchToQuickEntry();

    expect(container.textContent).toContain('прошлый: 176.4×8');
    expect(container.querySelector('[data-prev-set="0"]')?.textContent).toContain('176.4×8');
    const weight = screen.getByPlaceholderText('lb') as HTMLInputElement;
    expect(Number(weight.value)).toBeCloseTo(176.4, 1);
  });

  it('bodyweight (вес 0) в imperial завершается и сохраняется с weight 0', async () => {
    seedUnits('imperial');
    const saved: any[] = [];
    const { container } = render(
      <QuickEntry diary={mockDiary(saved) as never} historyWorkouts={[]} selectedWeek={1} onSave={() => {}} />,
    );
    const search = screen.getByPlaceholderText('🔍 Поиск упражнения...') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Подтягивания (прямой' } });
    fireEvent.click(await screen.findByText('Подтягивания (прямой хват)'));
    fireEvent.click(screen.getByText('✓ Записать'));
    fireEvent.click(container.querySelector('.qe-save') as HTMLElement);
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const ex = saved[0].exercises[0];
    expect(ex.sets[0].weight).toBe(0);
    expect(ex.sets[0].reps).toBeGreaterThan(0);
  });
});

describe('DiaryRecordingForm: imperial ввод/колонки/итоги, хранение в кг', () => {
  it('колонка lb, ввод 176.4 lb сохраняет вес 80 кг и тоннаж в lb', async () => {
    seedUnits('imperial');
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);

    expect(container.textContent).toContain('lb');
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '176.4' } });
    expect(weight.value).toBe('176.4');
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const ex = saved[0].exercises[0];
    expect(ex.sets[0].weight).toBeCloseTo(80, 1);
    expect(ex.totalVolume).toBeCloseTo(800, 1);
    expect(container.textContent).toContain('1 764 lb');
  });

  it('прошлый подход в заголовке и колонке — в lb', async () => {
    seedUnits('imperial');
    const history = [mkWorkout('w1', '2026-09-01', BENCH, [{ weight: 80, reps: 8 }])];
    const { container } = await addBenchToRecordForm(history, []);

    expect(container.textContent).toContain('прошлый: 176.4×8');
    expect(container.querySelector('[data-prev-set="0"]')?.textContent).toContain('176.4×8');
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    expect(Number(weight.value)).toBeCloseTo(176.4, 1);

    fireEvent.click(screen.getByText('+ Добавить подход'));
    const cells = Array.from(container.querySelectorAll('[data-prev-set]'));
    expect(cells.map((c) => (c.textContent || '').trim())).toEqual(['176.4×8', '176.4×8']);
  });

  it('imperial: посимвольный ввод 176.4 lb в инпут веса не искажается и сохраняет ≈80 кг', async () => {
    seedUnits('imperial');
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;

    for (const typed of ['1', '17', '176', '176.', '176.4']) {
      fireEvent.change(weight, { target: { value: typed } });
      expect(weight.value).toBe(typed);
    }
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    expect(saved[0].exercises[0].sets[0].weight).toBeCloseTo(80, 1);
  });

  it('метрика: посимвольный ввод 82.5 не искажается и сохраняет 82.5 кг', async () => {
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;

    for (const typed of ['8', '82', '82.', '82.5']) {
      fireEvent.change(weight, { target: { value: typed } });
      expect(weight.value).toBe(typed);
    }
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    expect(saved[0].exercises[0].sets[0].weight).toBeCloseTo(82.5, 1);
  });

  it('imperial: посимвольный ввод с запятой 176,4 не искажается и сохраняет ≈80 кг', async () => {
    seedUnits('imperial');
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;

    for (const typed of ['1', '17', '176', '176,', '176,4']) {
      fireEvent.change(weight, { target: { value: typed } });
      expect(weight.value).toBe(typed);
    }
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    expect(saved[0].exercises[0].sets[0].weight).toBeCloseTo(80, 1);
  });

  it('метрика: посимвольный ввод с запятой 82,5 сохраняет 82.5 кг', async () => {
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;

    for (const typed of ['8', '82', '82,', '82,5']) {
      fireEvent.change(weight, { target: { value: typed } });
      expect(weight.value).toBe(typed);
    }
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    expect(saved[0].exercises[0].sets[0].weight).toBeCloseTo(82.5, 1);
  });

  it('одиночные ".", "," и "-" не обнуляют текущий вес', async () => {
    seedUnits('imperial');
    const saved: any[] = [];
    const history = [mkWorkout('w1', '2026-09-01', BENCH, [{ weight: 80, reps: 8 }])];
    const { container } = await addBenchToRecordForm(history, saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    expect(Number(weight.value)).toBeCloseTo(176.4, 1);

    for (const bad of ['.', ',', '-']) {
      fireEvent.change(weight, { target: { value: bad } });
      expect(weight.value).toBe(bad);
      fireEvent.blur(weight);
      expect(Number(weight.value)).toBeCloseTo(176.4, 1);
    }
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();
    expect(saved.length).toBeGreaterThan(0);
    expect(saved[0].exercises[0].sets[0].weight).toBeCloseTo(80, 1);
  });

  it('imperial: blur сбрасывает черновик и показывает канонический вес (176 lb → 79.8 кг → 175.9 lb)', async () => {
    seedUnits('imperial');
    const { container } = await addBenchToRecordForm([], []);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '176' } });
    expect(weight.value).toBe('176');
    fireEvent.blur(weight);
    expect(weight.value).toBe('175.9');
  });

  it('при империале шаблон рутины (80 кг) показывается как 176.4 lb и сохраняется как 80 кг', async () => {
    seedUnits('imperial');
    localStorage.setItem(
      'he_diary_template',
      JSON.stringify({
        split: 'Верх',
        exercises: [
          {
            exerciseId: 'bench_bar',
            exerciseName: BENCH,
            sets: [{ weight: 80, reps: 5, rir: 2, rpe: 0, completed: false }],
          },
        ],
      }),
    );
    const saved: any[] = [];
    const { container } = render(
      <DiaryRecordingForm diary={mockDiary(saved) as never} selectedWeek={1} onSave={() => {}} historyWorkouts={[]} />,
    );
    expect(await screen.findByText(/Жим штанги лёжа/)).toBeTruthy();
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    expect(Number(weight.value)).toBeCloseTo(176.4, 1);
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();
    expect(saved.length).toBeGreaterThan(0);
    expect(saved[0].exercises[0].sets[0].weight).toBeCloseTo(80, 1);
  });
});

const mkHistoryWorkout = (date: string, weight = 80, reps = 8): WorkoutLog =>
  ({
    id: `w_${date}`,
    date,
    duration: 60,
    overallRPE: 7,
    recoveryBefore: 5,
    split: 'Верх',
    notes: '',
    exercises: [
      {
        id: `ex_${date}`,
        date,
        exerciseId: 'bench_bar',
        exerciseName: BENCH,
        sets: [{ weight, reps }],
        totalVolume: weight * reps,
        estimated1RM: 100,
        isCompound: true,
        weekNumber: 1,
      },
    ],
  }) as unknown as WorkoutLog;

const makeHistoryHub = (workouts: WorkoutLog[], filter = ''): any => ({
  diaryProgress: [
    {
      week: 51,
      year: 2026,
      totalVolume: 5000,
      workoutCount: workouts.length,
      compoundWorkouts: workouts.length,
      isolationWorkouts: 0,
      total1RM: 100,
    },
  ],
  historyWorkouts: workouts,
  level: 'intermediate',
  tprofile: { onCourse: false },
  linked: {},
  trainingOutput: null,
  search: '',
  setSearch: () => {},
  filterGroup: 'all',
  setFilterGroup: () => {},
  groupPickerOpen: false,
  setGroupPickerOpen: () => {},
  exPickerOpen: false,
  setExPickerOpen: () => {},
  exSearch: '',
  setExSearch: () => {},
  deferredExSearch: '',
  notesPickerOpen: false,
  setNotesPickerOpen: () => {},
  notesFilter: '',
  setNotesFilter: () => {},
  historyExerciseFilter: filter,
  setHistoryExerciseFilter: () => {},
  mesoIds: [],
  mesoFilter: 'all',
  setMesoFilter: () => {},
  allExerciseNames: workouts.flatMap((w) => w.exercises.map((e) => e.exerciseName)),
  groupedHistory: workouts.length ? [['2026-51', workouts]] : [],
  filteredHistory: workouts.length ? [['2026-51', workouts]] : [],
  filteredHistoryWorkouts: workouts,
  historyExpanded: null,
  setHistoryExpanded: () => {},
  trimWarning: null,
  setTrimWarning: () => {},
  progressionAlerts: [],
  handleEditWorkout: () => {},
  handleDeleteWorkout: () => {},
  confirmDeleteId: null,
  setConfirmDeleteId: () => {},
  setMode: () => {},
  onGoRecord: () => {},
  onRefresh: () => {},
  isPending: false,
  historyVisibleCount: 10,
  setHistoryVisibleCount: () => {},
});

describe('diary-cards: WorkoutWeekCard / WorkoutComparisonCard / ProgressChartsCard', () => {
  it('WorkoutWeekCard: метрика (640 кг, e1RM 100, копия «80×8») и imperial lb', () => {
    const w = mkHistoryWorkout('2026-09-01', 80, 8);
    const writes: string[] = [];
    const origClipboard = (navigator as any).clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (s: string) => {
          writes.push(s);
          return Promise.resolve();
        },
      },
      configurable: true,
    });
    try {
      const metric = render(<WorkoutWeekCard weekLabel="Неделя 1" workouts={[w]} expanded onToggle={() => {}} />);
      expect(metric.container.querySelector('.ww-head')?.textContent).toContain('640 кг');
      expect(metric.container.querySelector('.ww-exlist')?.textContent).toContain('100');
      fireEvent.click(metric.container.querySelector('button[title="Копировать тренировку"]') as HTMLElement);
      expect(writes[0]).toContain('80×8');
      cleanup();

      seedUnits('imperial');
      const imperial = render(<WorkoutWeekCard weekLabel="Неделя 1" workouts={[w]} expanded onToggle={() => {}} />);
      expect(imperial.container.querySelector('.ww-head')?.textContent).toContain('1 411 lb');
      expect(imperial.container.querySelector('.ww-exlist')?.textContent).toContain('220.5');
      fireEvent.click(imperial.container.querySelector('button[title="Копировать тренировку"]') as HTMLElement);
      expect(writes[1]).toContain('176.4×8');
      cleanup();
    } finally {
      if (origClipboard === undefined) {
        try {
          delete (navigator as any).clipboard;
        } catch {}
      } else {
        Object.defineProperty(navigator, 'clipboard', { value: origClipboard, configurable: true });
      }
    }
  });

  it('WorkoutComparisonCard: объёмы в кг/т метрики и lb империала', () => {
    const a = mkHistoryWorkout('2026-09-03', 80, 8); // 640 кг
    const b = mkHistoryWorkout('2026-09-01', 160, 8); // 1280 кг
    const metric = render(<WorkoutComparisonCard historyWorkouts={[a, b]} />);
    expect(metric.container.textContent).toContain('640 кг');
    expect(metric.container.textContent).toContain('1.3 т');
    cleanup();

    seedUnits('imperial');
    const imperial = render(<WorkoutComparisonCard historyWorkouts={[a, b]} />);
    expect(imperial.container.textContent).toContain('1 411 lb');
    expect(imperial.container.textContent).toContain('2 822 lb');
  });

  it('ProgressChartsCard: оси/подписи e1RM и тоннажа в единицах профиля', () => {
    const history = [mkHistoryWorkout('2026-01-05', 80, 8), mkHistoryWorkout('2026-01-12', 85, 8)];
    const wk1 = `W${getISOWeekNumber('2026-01-05')}`;
    const wk2 = `W${getISOWeekNumber('2026-01-12')}`;

    const metric = render(<ProgressChartsCard historyWorkouts={history} />);
    const mText = metric.container.textContent || '';
    expect(mText).toContain('2026-01-05: 101 кг');
    expect(mText).toContain('2026-01-12: 108 кг');
    expect(mText).toContain(`${wk1}: 640 кг`);
    expect(mText).toContain(`${wk2}: 680 кг`);
    cleanup();

    seedUnits('imperial');
    const imperial = render(<ProgressChartsCard historyWorkouts={history} />);
    const iText = imperial.container.textContent || '';
    expect(iText).toContain('2026-01-05: 223 lb');
    expect(iText).toContain('2026-01-12: 238 lb');
    expect(iText).toContain(`${wk1}: 1411 lb`);
    expect(iText).toContain(`${wk2}: 1499 lb`);
  });
});

describe('diary-cards: WeeklyTargetsCard и WarmupRampCard — единицы профиля', () => {
  it('WeeklyTargetsCard: метрика кг/т, imperial lb; ввод цели переводится в кг', () => {
    const w = mkHistoryWorkout(localIsoDate(), 100, 5); // объём 500 кг за эту неделю

    const metric = render(<WeeklyTargetsCard historyWorkouts={[w]} />);
    const mInput = metric.container.querySelector('input[data-target="tonnage"]') as HTMLInputElement;
    const mText = metric.container.textContent || '';
    expect(mText).toMatch(/1\s*\/\s*4/);
    expect(mText).toContain('500 кг');
    expect(mText).toContain('5.0 т');
    expect(mInput.value).toBe('5000');
    fireEvent.change(mInput, { target: { value: '6000' } });
    expect(mInput.value).toBe('6000');
    expect(JSON.parse(localStorage.getItem('he_weekly_targets') || '{}').tonnage).toBe(6000);
    cleanup();

    seedUnits('imperial');
    const imperial = render(<WeeklyTargetsCard historyWorkouts={[w]} />);
    const iInput = imperial.container.querySelector('input[data-target="tonnage"]') as HTMLInputElement;
    const iText = imperial.container.textContent || '';
    // 500 кг → 1 102 lb; цель 5000 кг → 11 023 lb.
    expect(iText).toContain('1 102 lb');
    expect(iText).toContain('11 023 lb');
    expect(iText).not.toContain('кг');
    expect(iInput.value).toBe('11023.1');

    fireEvent.change(iInput, { target: { value: '220.5' } }); // ≈100 кг
    expect(iInput.value).toBe('220.5');
    expect(JSON.parse(localStorage.getItem('he_weekly_targets') || '{}').tonnage).toBeCloseTo(100, 1);
    expect(imperial.container.textContent).toContain('220 lb'); // formatTonnage(100, imperial)
    fireEvent.blur(iInput);
    expect(iInput.value).toBe('220.5');
  });

  it('WeeklyTargetsCard: imperial ввод 220,5 с запятой сохраняет 100 кг; "."/","/"-" не обнуляют цель', () => {
    const w = mkHistoryWorkout(localIsoDate(), 100, 5);
    seedUnits('imperial');
    const { container } = render(<WeeklyTargetsCard historyWorkouts={[w]} />);
    const input = container.querySelector('input[data-target="tonnage"]') as HTMLInputElement;
    expect(input.value).toBe('11023.1');

    fireEvent.change(input, { target: { value: '220,5' } });
    expect(input.value).toBe('220,5');
    expect(JSON.parse(localStorage.getItem('he_weekly_targets') || '{}').tonnage).toBeCloseTo(100, 1);
    fireEvent.blur(input);
    expect(input.value).toBe('220.5');

    for (const bad of ['.', ',', '-', '']) {
      fireEvent.change(input, { target: { value: bad } });
      expect(input.value).toBe(bad);
      expect(JSON.parse(localStorage.getItem('he_weekly_targets') || '{}').tonnage).toBeCloseTo(100, 1);
      fireEvent.blur(input);
      expect(input.value).toBe('220.5');
    }
  });

  it('WarmupRampCard: запятая 242,5 / 176,4 работает как dot; "."/","/"-" не обнуляют вес', () => {
    const metric = render(<WarmupRampCard />);
    const mInput = metric.container.querySelector('input') as HTMLInputElement;
    fireEvent.change(mInput, { target: { value: '82,5' } });
    expect(mInput.value).toBe('82,5');
    expect(metric.container.textContent).toContain('82.5кг × работа');
    fireEvent.blur(mInput);
    expect(mInput.value).toBe('82.5');
    cleanup();

    seedUnits('imperial');
    const { container } = render(<WarmupRampCard />);
    const input = container.querySelector('input') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '242,5' } }); // ≈110 кг
    expect(input.value).toBe('242,5');
    expect(container.textContent).toContain('218.3 lb');
    expect(container.textContent).toContain('242.5 lb × работа');

    fireEvent.change(input, { target: { value: '176,4' } }); // ≈80 кг
    expect(input.value).toBe('176,4');
    expect(container.textContent).toContain('88.2 lb');
    expect(container.textContent).toContain('141.1 lb');
    expect(container.textContent).toContain('176.4 lb × работа');
    expect(container.textContent).not.toContain('218.3 lb');

    for (const bad of ['.', ',', '-']) {
      fireEvent.change(input, { target: { value: bad } });
      expect(input.value).toBe(bad);
      expect(container.textContent).toContain('176.4 lb × работа');
      expect(container.textContent).not.toContain('Введите рабочий вес');
      expect(container.textContent).not.toContain('кг');
      fireEvent.blur(input);
      expect(input.value).toBe('176.4');
    }
  });

  it('WarmupRampCard: метрика прежняя (кг), imperial lb; ввод рабочего веса переводится в кг', () => {
    const metric = render(<WarmupRampCard />);
    const mText = metric.container.textContent || '';
    expect(mText).toContain('Рабочий вес (кг)');
    expect(mText).toContain('Пустой гриф (20 кг)');
    expect(mText).toContain('100кг × работа');
    const mInput = metric.container.querySelector('input') as HTMLInputElement;
    expect(mInput.value).toBe('100');
    fireEvent.change(mInput, { target: { value: '82.5' } });
    expect(mInput.value).toBe('82.5');
    expect(metric.container.textContent).toContain('82.5кг × работа');
    fireEvent.blur(mInput);
    expect(mInput.value).toBe('82.5');
    cleanup();

    seedUnits('imperial');
    const imperial = render(<WarmupRampCard />);
    const iText = imperial.container.textContent || '';
    expect(iText).toContain('Рабочий вес (lb)');
    expect(iText).not.toContain('кг');
    expect(iText).toContain('Пустой гриф (44.1 lb)'); // 20 кг
    expect(iText).toContain('110.2 lb'); // 50% от 100 кг = 50 кг
    expect(iText).toContain('154.3 lb'); // 70% от 100 кг = 70 кг
    expect(iText).toContain('220.5 lb × работа');

    const iInput = imperial.container.querySelector('input') as HTMLInputElement;
    expect(iInput.value).toBe('220.5');
    // 242.5 lb ≈ 110 кг → появляется шаг 90% (99 кг → 218.3 lb).
    fireEvent.change(iInput, { target: { value: '242.5' } });
    expect(iInput.value).toBe('242.5');
    expect(imperial.container.textContent).toContain('218.3 lb');
    expect(imperial.container.textContent).toContain('242.5 lb × работа');

    fireEvent.change(iInput, { target: { value: '176.' } });
    expect(iInput.value).toBe('176.');
    fireEvent.change(iInput, { target: { value: '176.4' } }); // ≈80 кг
    expect(iInput.value).toBe('176.4');
    const after = imperial.container.textContent || '';
    // 80 кг: 50% = 40 кг → 88.2 lb, 80% = 64 кг → 141.1 lb, шаг 90% (>100 кг) скрыт.
    expect(after).toContain('88.2 lb');
    expect(after).toContain('141.1 lb');
    expect(after).toContain('176.4 lb × работа');
    expect(after).not.toContain('218.3 lb');
    expect(after).not.toContain('кг');
    fireEvent.blur(iInput);
    expect(iInput.value).toBe('176.4');
  });
});

describe('DiaryHistoryView: веса/e1RM/объём в единицах профиля', () => {
  it('метрика остаётся в кг/т; imperial показывает lb в статах, сводке и графике', () => {
    const w = mkHistoryWorkout(localIsoDate(), 80, 8);

    const metric = render(<DiaryHistoryView hub={makeHistoryHub([w], BENCH)} />);
    expect(metric.container.textContent).toContain('640 кг');
    expect(metric.container.textContent).toContain('100 кг');
    expect(metric.container.textContent).toContain('5.0 т');
    cleanup();

    seedUnits('imperial');
    const { container } = render(<DiaryHistoryView hub={makeHistoryHub([w], BENCH)} />);
    const text = container.textContent || '';
    // Статы упражнения: объём 640 кг → 1 411 lb, лучший e1RM 100 кг → 220.5 lb.
    expect(text).toContain('1 411 lb');
    expect(text).toContain('220.5 lb');
    // Объём недели 5000 кг → 11 023 lb (карточка + подпись графика).
    expect(text).toContain('11 023 lb');
    // Сводка недели для копирования — тоже в lb.
    expect(text).toContain('⚖️ Объём: 1 411 lb');
    expect(text).toContain('Лучший e1RM: Жим штанги лёжа — 220.5 lb');
    // Тепловая карта: tooltip с объёмом дня в lb.
    expect(container.querySelector('[title*="lb"]')).not.toBeNull();
  });
});
