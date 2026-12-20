import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ExerciseHistorySheet, buildExerciseHistory } from '../ExerciseHistorySheet';
import type { WorkoutLog } from '../../../../core/types';

function mkWorkout(date: string, weight: number, reps: number, id = date): WorkoutLog {
  return {
    id,
    date,
    duration: 60,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${id}_ex`,
        date,
        exerciseId: 'bench',
        exerciseName: 'Жим штанги лёжа',
        sets: [
          { weight, reps, rir: 2 },
          { weight, reps: reps - 1, rir: 2 },
        ],
        totalVolume: weight * (reps + reps - 1),
        estimated1RM: 100,
        isCompound: true,
      },
    ] as any,
  };
}

describe('ExerciseHistorySheet', () => {
  it('закрыт при exerciseName=null и ничего не рисует', () => {
    const { container } = render(<ExerciseHistorySheet exerciseName={null} historyWorkouts={[]} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
    cleanup();
  });

  it('buildExerciseHistory сортирует по свежести и считает лучший подход/e1RM без NaN', () => {
    const rows = buildExerciseHistory(
      [
        mkWorkout('2026-11-03', 90, 5),
        mkWorkout('2026-11-10', 100, 5),
        { ...mkWorkout('2026-11-01', 0, 0), exercises: {} as any },
      ],
      'Жим штанги лёжа',
    );
    expect(rows.map((r) => r.date)).toEqual(['2026-11-10', '2026-11-03']);
    expect(rows[0].topWeight).toBe(100);
    expect(rows[0].topReps).toBe(5);
    expect(rows[0].topE1rm).toBeGreaterThan(rows[1].topE1rm);
    expect(Number.isFinite(rows[0].topE1rm)).toBe(true);
    expect(rows[0].note).toBe('');
  });

  it('рендерит историю, итоги и закрывается кнопкой/Backdrop', () => {
    const onClose = vi.fn();
    const { container, getByRole, getByText } = render(
      <ExerciseHistorySheet
        exerciseName="Жим штанги лёжа"
        historyWorkouts={[mkWorkout('2026-11-03', 90, 5), mkWorkout('2026-11-10', 100, 5)]}
        onClose={onClose}
      />,
    );
    expect(getByRole('dialog').getAttribute('aria-label')).toContain('Жим штанги лёжа');
    expect(container.textContent).toContain('Лучший e1RM');
    expect(container.textContent).toContain('e1RM по сессиям');
    expect(container.textContent).toContain('100 кг × 5');
    expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
    fireEvent.click(getByRole('button', { name: /Закрыть историю упражнения/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(getByText('Закрыть'));
    expect(onClose).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it('пустое состояние без выдуманных цифр', () => {
    const { container } = render(
      <ExerciseHistorySheet exerciseName="Становая тяга" historyWorkouts={[]} onClose={() => {}} />,
    );
    expect(container.textContent).toContain('Пока нет истории по этому упражнению');
    expect(container.textContent).not.toMatch(/NaN|Infinity/);
    cleanup();
  });
});
