import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { WeeklyDigestCard } from '../WeeklyDigestCard';
import type { WorkoutLog } from '../../../../core/types';

function mk(date: string, estimated1RM = 100): WorkoutLog {
  return {
    id: date,
    date,
    duration: 60,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${date}_ex`,
        date,
        exerciseId: 'bench',
        exerciseName: 'Жим штанги лёжа',
        sets: [{ weight: 80, reps: 8, rir: 2 }],
        totalVolume: 640,
        estimated1RM: estimated1RM,
        isCompound: true,
      },
    ] as any,
  };
}

describe('WeeklyDigestCard', () => {
  it('пустая неделя — честный текст и нет NaN', () => {
    const { container } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    expect(container.textContent).toContain('Неделя в цифрах');
    expect(container.textContent).toContain('Тренировки');
    expect(container.textContent).toContain('0/4');
    expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
    expect(container.querySelectorAll('[data-pl="weekly-digest"]').length).toBe(1);
    cleanup();
  });

  it('показывает тренировки, тоннаж, дельту, PR-прирост и открывает итоги', () => {
    const onOpen = vi.fn();
    const { container, getByRole } = render(
      <WeeklyDigestCard
        historyWorkouts={[mk('2026-12-08', 100), mk('2026-12-15', 105), mk('2026-12-17', 105)]}
        goalSessionsPerWeek={4}
        todayIso="2026-12-20"
        onOpenResults={onOpen}
      />,
    );
    expect(container.textContent).toContain('2/4');
    expect(container.textContent).toContain('Жим штанги лёжа: +5 кг e1RM');
    expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
    fireEvent.click(getByRole('button', { name: /Итоги/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    cleanup();
  });
});
