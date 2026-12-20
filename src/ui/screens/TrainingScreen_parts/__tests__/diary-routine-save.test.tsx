/**
 * diary-routine-save.test.tsx — D5 → форма записи: старт рутины кладёт
 * одноразовый `he_diary_template`, форма забирает его при монтировании и
 * сохраняет реальные подходы, включая упражнения со своим весом (weight 0,
 * reps > 0: подтягивания/отжимания), не теряя название упражнения.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DiaryRecordingForm } from '../DiaryRecordingForm';
import { routineTemplateToDiaryPayload, type RoutineTemplate } from '../../../../engines/routine-templates.engine';
import { measuredSetRir } from '../../../../core/rir-honesty';

const flushAsyncSave = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
};

const renderForm = (saved: unknown[]) =>
  render(
    <DiaryRecordingForm
      diary={
        {
          saveWorkoutLog: async (log: unknown) => {
            saved.push(log);
          },
          saveStrengthLog: async () => {},
        } as never
      }
      selectedWeek={1}
      onSave={() => {}}
      historyWorkouts={[]}
    />,
  );

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('DiaryRecordingForm: шаблон рутины (D5)', () => {
  it('bodyweight-рутина (weight 0, reps 10) сохраняется с названием упражнения и реальными повторами', async () => {
    const tpl: RoutineTemplate = {
      id: 'r_pull',
      name: 'Турник',
      exercises: [
        {
          name: 'Подтягивания',
          exerciseId: 'custom_horizontal_pull_1',
          sets: [{ reps: 10, rir: null }],
        },
      ],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
      weekdays: [],
    };
    const payload = routineTemplateToDiaryPayload(tpl);
    expect(payload.exercises[0].sets[0]).toMatchObject({ weight: 0, reps: 10, rir: null, completed: false });
    localStorage.setItem('he_diary_template', JSON.stringify(payload));

    const saved: any[] = [];
    renderForm(saved);
    expect(await screen.findByText(/Подтягивания/)).toBeTruthy();
    // payload одноразовый — форма забрала его при монтировании.
    expect(localStorage.getItem('he_diary_template')).toBeNull();

    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved).toHaveLength(1);
    expect(saved[0].exercises).toHaveLength(1);
    const ex = saved[0].exercises[0];
    // Не сырой id, а человеческое имя из шаблона (каталог id не знает).
    expect(ex.exerciseName).toBe('Подтягивания');
    expect(ex.sets).toHaveLength(1);
    expect(ex.sets[0]).toMatchObject({ weight: 0, reps: 10 });
    // RIR не вводили в рутине → не выдумываем 0/2: измеренного RIR нет.
    expect(measuredSetRir(ex.sets[0])).toBeNull();
    expect(ex.totalVolume).toBe(0);
    expect(ex.estimated1RM).toBe(0);
    expect(JSON.stringify(saved[0])).not.toMatch(/NaN|Infinity/);
  });

  it('силовая рутина (80×5, RIR 2) сохраняется как есть: вес, повторы, RIR', async () => {
    const tpl: RoutineTemplate = {
      id: 'r_upper',
      name: 'Тяжёлый верх',
      exercises: [
        {
          name: 'Жим штанги лёжа',
          exerciseId: 'bench_bar',
          sets: [
            { weight: 80, reps: 5, rir: 2 },
            { weight: 80, reps: 5, rir: 2 },
          ],
        },
      ],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
      weekdays: [],
    };
    localStorage.setItem('he_diary_template', JSON.stringify(routineTemplateToDiaryPayload(tpl)));

    const saved: any[] = [];
    renderForm(saved);
    expect(await screen.findByText(/Жим штанги лёжа/)).toBeTruthy();
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();

    expect(saved).toHaveLength(1);
    const ex = saved[0].exercises[0];
    expect(ex.exerciseName).toBe('Жим штанги лёжа');
    expect(ex.sets).toHaveLength(2);
    expect(ex.sets[0]).toMatchObject({ weight: 80, reps: 5, rir: 2 });
    expect(ex.totalVolume).toBe(800);
  });

  it('пустая форма без подходов не «сохраняется молча»: показывается ошибка', async () => {
    const saved: any[] = [];
    const { container } = renderForm(saved);
    const search = container.querySelector('input[data-ex-search]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'жим' } });
    fireEvent.click(await screen.findByText('Жим штанги лёжа'));

    // Вес не введён (0) и упражнение не bodyweight → подходов для сохранения нет.
    fireEvent.click(screen.getByText('💾 Сохранить тренировку'));
    await flushAsyncSave();
    expect(saved).toHaveLength(0);
    expect(document.body.textContent).toContain('Нет подходов для сохранения');
  });
});
