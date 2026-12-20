/**
 * diary-logger-honesty.test.tsx — «прошлый раз» = последняя сессия и честный RIR.
 *
 * Замки на дефекты D2 (docs/WORKOUT-DIARY-WIDGET-TOP-PLAN-2026-12.md):
 *  - getPreviousWorkoutData брал лучший e1RM за всю историю и выдумывал rir: 2;
 *  - seedForNewExercise / QuickEntry / DiaryRecordingForm подставляли rir 2;
 *  - пустой RIR в подробной форме превращался в 0 («до отказа»).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { getPreviousWorkoutData, getPreviousSessionSets, seedForNewExercise } from '../diary-shared';
import { QuickEntry } from '../QuickEntry';
import { DiaryRecordingForm } from '../DiaryRecordingForm';
import { measuredSetRir } from '../../../../core/rir-honesty';
import type { WorkoutLog } from '../../../../core/types';

const mkWorkout = (id: string, date: string, exerciseName: string, sets: Array<Record<string, unknown>>): WorkoutLog =>
  ({
    id,
    date,
    duration: 60,
    overallRPE: 7,
    recoveryBefore: 5,
    split: 'PPL',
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

const BENCH = 'Жим штанги лёжа';

const flushAsyncSave = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
};

const addBenchToRecordForm = async (history: WorkoutLog[], saved?: unknown[]): Promise<{ container: HTMLElement }> => {
  const { container } = render(
    <DiaryRecordingForm
      diary={
        {
          saveWorkoutLog: async (log: unknown) => {
            saved?.push(log);
          },
          saveStrengthLog: async () => {},
        } as never
      }
      selectedWeek={1}
      onSave={() => {}}
      historyWorkouts={history}
    />,
  );
  const search = container.querySelector('input[data-ex-search]') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'жим' } });
  fireEvent.click(await screen.findByText(BENCH));
  return { container };
};

const renderQuickEntry = (history: WorkoutLog[], saved?: unknown[]) => {
  const utils = render(
    <QuickEntry
      diary={
        {
          saveWorkoutLog: async (log: unknown) => {
            saved?.push(log);
          },
          saveStrengthLog: async () => {},
        } as never
      }
      historyWorkouts={history}
      selectedWeek={1}
      onSave={() => {}}
    />,
  );
  return utils;
};

const addBenchToQuickEntry = async (): Promise<HTMLElement> => {
  const search = screen.getByPlaceholderText('🔍 Поиск упражнения...') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'жим' } });
  fireEvent.click(await screen.findByText(BENCH));
  return document.body;
};

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('getPreviousWorkoutData — последняя сессия, а не лучший e1RM за историю', () => {
  it('берёт последнюю по дате сессию при любом порядке массива', () => {
    const oldBest = mkWorkout('w_old', '2026-08-01', BENCH, [{ weight: 120, reps: 1, rir: 2, rpe: 8 }]);
    const recent = mkWorkout('w_new', '2026-09-01', BENCH, [
      { weight: 70, reps: 10, rir: 3, rpe: 7 },
      { weight: 70, reps: 8, rir: 2, rpe: 8 },
    ]);
    // 120×1 (e1RM 124) «сильнее» новой сессии, но прошлый раз — именно новая сессия.
    for (const history of [
      [oldBest, recent],
      [recent, oldBest],
    ]) {
      expect(getPreviousWorkoutData(history, BENCH)).toMatchObject({
        weight: 70,
        reps: 10,
        rir: 3,
        date: '2026-09-01',
      });
    }
  });

  it('отсутствует RIR → null, а не 2 и не 0', () => {
    const history = [mkWorkout('w1', '2026-09-01', BENCH, [{ weight: 80, reps: 8 }])];
    const prev = getPreviousWorkoutData(history, BENCH);
    expect(prev).toMatchObject({ weight: 80, reps: 8, rir: null });
    expect(prev?.rir).toBeNull();
    expect(getPreviousSessionSets(history, BENCH)[0].rir).toBeNull();
  });

  it('legacy-нули/метка rirMissing не превращаются в отказ, явный 0 = отказ', () => {
    const history = [
      mkWorkout('w1', '2026-09-01', BENCH, [
        { weight: 80, reps: 8, rir: 0, rpe: 0 },
        { weight: 80, reps: 7, rir: 0, rirMissing: true },
        { weight: 80, reps: 6, rir: 0, rpe: 10 },
      ]),
    ];
    const sets = getPreviousSessionSets(history, BENCH);
    expect(sets.map((s) => s.rir)).toEqual([null, null, 0]);
  });

  it('getPreviousSessionSets возвращает подходы последней сессии пономерно', () => {
    const history = [
      mkWorkout('w_old', '2026-08-01', BENCH, [{ weight: 100, reps: 5, rir: 2, rpe: 8 }]),
      mkWorkout('w_new', '2026-09-01', BENCH, [
        { weight: 80, reps: 8, rir: 2, rpe: 8 },
        { weight: 80, reps: 7, rir: 1, rpe: 9 },
        { weight: 75, reps: 8 },
      ]),
    ];
    const sets = getPreviousSessionSets(history, BENCH);
    expect(sets.map((s) => [s.weight, s.reps, s.rir])).toEqual([
      [80, 8, 2],
      [80, 7, 1],
      [75, 8, null],
    ]);
    expect(sets.every((s) => s.date === '2026-09-01')).toBe(true);
  });

  it('legacy-история без exercises / с не-массивом не роняет хелперы', () => {
    const legacy = [
      { id: 'l1', date: '2025-01-01', duration: 60 } as unknown as WorkoutLog,
      { id: 'l2', date: '2025-02-01', duration: 60, exercises: {} } as unknown as WorkoutLog,
      {
        id: 'l3',
        date: '2025-03-01',
        exercises: [
          null,
          { exerciseName: BENCH, sets: {} },
          { exerciseName: BENCH, sets: [null, { weight: 'x', reps: 5 }] },
        ],
      } as unknown as WorkoutLog,
    ];
    const valid = mkWorkout('w', '2026-09-01', BENCH, [{ weight: 80, reps: 8, rir: 2, rpe: 8 }]);
    expect(() => getPreviousWorkoutData([...legacy, valid], BENCH)).not.toThrow();
    expect(getPreviousWorkoutData([...legacy, valid], BENCH)).toMatchObject({ weight: 80, reps: 8 });
    expect(getPreviousWorkoutData(legacy, BENCH)).toBeNull();
    expect(getPreviousSessionSets(legacy, BENCH)).toEqual([]);
  });

  it('seedForNewExercise: вес/повторы из последней сессии, RIR только реально записанный', () => {
    const oldBest = mkWorkout('w_old', '2026-08-01', BENCH, [{ weight: 120, reps: 1, rir: 2, rpe: 8 }]);
    const recentNoRir = mkWorkout('w_new', '2026-09-01', BENCH, [{ weight: 75, reps: 9 }]);
    expect(seedForNewExercise([oldBest, recentNoRir], BENCH, false)).toEqual({ weight: 75, reps: 9, rir: null });
    expect(seedForNewExercise([], BENCH, false)).toEqual({ weight: 0, reps: 10, rir: null });

    const recentZero = mkWorkout('w_zero', '2026-09-02', BENCH, [{ weight: 80, reps: 8, rir: 0, rpe: 10 }]);
    expect(seedForNewExercise([recentZero], BENCH, false).rir).toBe(0);
    expect(seedForNewExercise([oldBest], BENCH, true).weight).toBe(0);
  });
});

describe('UI: прошлый раз = последняя сессия, пономерно', () => {
  it('DiaryRecordingForm: заголовок и подходы берут последнюю сессию, а не лучший e1RM', async () => {
    const history = [
      mkWorkout('w_old', '2026-08-01', BENCH, [{ weight: 120, reps: 1, rir: 2, rpe: 8 }]),
      mkWorkout('w_new', '2026-09-01', BENCH, [
        { weight: 70, reps: 8 },
        { weight: 70, reps: 7 },
      ]),
    ];
    const { container } = await addBenchToRecordForm(history);
    expect(container.textContent).toContain('прошлый: 70кг×8');
    expect(container.textContent).not.toContain('120кг×1');

    fireEvent.click(screen.getByText('+ Добавить подход'));
    const cells = Array.from(container.querySelectorAll('[data-prev-set]'));
    expect(cells.map((c) => (c.textContent || '').trim())).toEqual(['70×8', '70×7']);

    // RIR из последней сессии не записан → поле пустое (старая сессия с RIR 2 не протекает).
    const rirInputs = Array.from(container.querySelectorAll('input[data-set-rir="1"]')) as HTMLInputElement[];
    expect(rirInputs[0].value).toBe('');
    expect(rirInputs[0].placeholder).toBe('—');
  });

  it('QuickEntry: строка подхода показывает прошлый подход последней сессии и пустой RIR', async () => {
    const history = [
      mkWorkout('w_new', '2026-09-01', BENCH, [
        { weight: 70, reps: 8 },
        { weight: 70, reps: 7 },
      ]),
      mkWorkout('w_old', '2026-08-01', BENCH, [{ weight: 120, reps: 1, rir: 2, rpe: 8 }]),
    ];
    const { container } = renderQuickEntry(history);
    await addBenchToQuickEntry();

    expect(container.textContent).toContain('прошлый: 70кг×8');
    expect(container.textContent).not.toContain('120кг×1');
    expect(container.querySelector('[data-prev-set="0"]')?.textContent).toContain('70×8');

    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    expect(rir.value).toBe('');
    expect(rir.placeholder).toBe('—');

    fireEvent.click(screen.getByText('+ Добавить'));
    expect(container.querySelectorAll('[data-prev-set]').length).toBe(2);
    expect(container.querySelector('[data-prev-set="1"]')?.textContent).toContain('70×7');
    // Сетов больше, чем в прошлой сессии → fallback на последний доступный, без выдумки.
    fireEvent.click(screen.getByText('+ Добавить'));
    expect(container.querySelectorAll('[data-prev-set]').length).toBe(3);
    expect(container.querySelector('[data-prev-set="2"]')?.textContent).toContain('70×7');
  });
});

describe('RIR при сохранении — честно', () => {
  it('DiaryRecordingForm: пустой RIR не сохраняется как 0/2, а помечается отсутствующим', async () => {
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    expect(rir.value).toBe('');
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rir).toBeUndefined();
    expect(set.rirMissing).toBe(true);
    expect(measuredSetRir(set)).toBeNull();
  });

  it('DiaryRecordingForm: явный RIR 0 сохраняется как 0 (до отказа)', async () => {
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '0' } });
    expect(rir.value).toBe('0');
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rir).toBe(0);
    expect(set.rirMissing).toBeUndefined();
    expect(measuredSetRir(set)).toBe(0);
  });

  it('DiaryRecordingForm: введённый и затем стёртый RIR не сохраняется как 0', async () => {
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '2' } });
    fireEvent.change(rir, { target: { value: '' } });
    expect(rir.value).toBe('');
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rir).toBeUndefined();
    expect(set.rirMissing).toBe(true);
    expect(measuredSetRir(set)).toBeNull();
  });

  it('QuickEntry: пустой RIR не сохраняется как 0/2', async () => {
    const saved: any[] = [];
    const { container } = renderQuickEntry([], saved);
    await addBenchToQuickEntry();
    const weight = screen.getByPlaceholderText('кг') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    expect(rir.value).toBe('');
    fireEvent.click(screen.getByText('✓ Записать'));
    fireEvent.click(container.querySelector('.qe-save') as HTMLElement);
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rir).toBeUndefined();
    expect(set.rirMissing).toBe(true);
    expect(measuredSetRir(set)).toBeNull();
  });

  it('QuickEntry: явный RIR 0 сохраняется как 0', async () => {
    const saved: any[] = [];
    const { container } = renderQuickEntry([], saved);
    await addBenchToQuickEntry();
    const weight = screen.getByPlaceholderText('кг') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '0' } });
    fireEvent.click(screen.getByText('✓ Записать'));
    fireEvent.click(container.querySelector('.qe-save') as HTMLElement);
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rir).toBe(0);
    expect(set.rirMissing).toBeUndefined();
    expect(measuredSetRir(set)).toBe(0);
  });
});

describe('legacy-история не роняет формы', () => {
  it('DiaryRecordingForm и QuickEntry переживают записи без exercises и с exercises: {}', async () => {
    const legacy = [
      { id: 'l1', date: '2025-01-01', duration: 60 } as unknown as WorkoutLog,
      { id: 'l2', date: '2025-02-01', duration: 60, exercises: {} } as unknown as WorkoutLog,
      {
        id: 'l3',
        date: '2025-03-01',
        exercises: [{ exerciseName: BENCH, sets: 'broken' }],
      } as unknown as WorkoutLog,
    ];
    cleanup();
    expect(() => {
      render(
        <DiaryRecordingForm
          diary={{ saveWorkoutLog: async () => {}, saveStrengthLog: async () => {} } as never}
          selectedWeek={1}
          onSave={() => {}}
          historyWorkouts={legacy}
        />,
      );
    }).not.toThrow();
    const search = document.querySelector('input[data-ex-search]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'жим' } });
    expect(() => fireEvent.click(screen.getByText(BENCH))).not.toThrow();

    cleanup();
    expect(() => {
      renderQuickEntry(legacy);
    }).not.toThrow();
  });
});

describe('RPE честный: пусто ≠ 5/7; bodyweight сохраняется', () => {
  it('QuickEntry: пустой RPE не превращается в 5/7', async () => {
    const saved: any[] = [];
    const { container } = renderQuickEntry([], saved);
    await addBenchToQuickEntry();
    const weight = screen.getByPlaceholderText('кг') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    const rpeInput = container.querySelector('input[placeholder="RPE"]') as HTMLInputElement;
    expect(rpeInput.value).toBe('');
    fireEvent.click(screen.getByText('✓ Записать'));
    fireEvent.click(container.querySelector('.qe-save') as HTMLElement);
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rpe).not.toBe(5);
    expect(set.rpe).not.toBe(7);
    expect(measuredSetRir(set)).toBeNull();
  });

  it('QuickEntry: bodyweight (вес 0) можно завершить и сохранить', async () => {
    const saved: any[] = [];
    const { container } = renderQuickEntry([], saved);
    const search = screen.getByPlaceholderText('🔍 Поиск упражнения...') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Подтягивания (прямой' } });
    fireEvent.click(await screen.findByText('Подтягивания (прямой хват)'));
    const recordBtn = screen.getByText('✓ Записать');
    expect((recordBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(recordBtn);
    fireEvent.click(container.querySelector('.qe-save') as HTMLElement);
    await flushAsyncSave();

    expect(saved.length).toBeGreaterThan(0);
    const ex = saved[0].exercises[0];
    expect(ex.exerciseName).toBe('Подтягивания (прямой хват)');
    expect(ex.sets.length).toBeGreaterThan(0);
    expect(ex.sets[0].weight).toBe(0);
    expect(ex.sets[0].reps).toBeGreaterThan(0);
  });

  it('DiaryRecordingForm: RPE-поле пустое по умолчанию вместо 7 и max RIR = 10', async () => {
    const saved: any[] = [];
    const { container } = await addBenchToRecordForm([], saved);
    const weight = container.querySelectorAll('input[data-set-input="1"]')[0] as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    const rpeInput = container.querySelector('input[aria-label="RPE"]') as HTMLInputElement;
    expect(rpeInput).not.toBeNull();
    expect(rpeInput.value).toBe('');
    const rir = container.querySelector('input[data-set-rir="1"]') as HTMLInputElement;
    expect(rir.getAttribute('max')).toBe('10');
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();
    expect(saved.length).toBeGreaterThan(0);
    const set = saved[0].exercises[0].sets[0];
    expect(set.rpe).not.toBe(7);
  });
});
