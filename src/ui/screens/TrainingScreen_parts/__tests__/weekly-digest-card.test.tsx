import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { WeeklyDigestCard } from '../WeeklyDigestCard';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import type { WorkoutLog } from '../../../../core/types';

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

afterEach(() => {
  cleanup();
  localStorage.removeItem('he_profile_v2');
  _resetProfileModuleStateForTests();
});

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

  it('империал: тоннаж и прирост e1RM в lb с явными подписями, без кг', () => {
    seedProfile('imperial');
    const { container } = render(
      <WeeklyDigestCard
        historyWorkouts={[mk('2026-12-08', 100), mk('2026-12-15', 105), mk('2026-12-17', 105)]}
        goalSessionsPerWeek={4}
        todayIso="2026-12-20"
      />,
    );
    const text = container.textContent || '';
    // 1280 кг тоннажа → 2 822 lb; прирост e1RM 5 кг → +11 lb.
    expect(text).toContain('2 822 lb');
    expect(text).toContain('Жим штанги лёжа: +11 lb e1RM');
    expect(text).not.toContain('кг');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('империал: пустая неделя — честный 0 lb без выдуманных приростов', () => {
    seedProfile('imperial');
    const { container } = render(
      <WeeklyDigestCard historyWorkouts={[]} goalSessionsPerWeek={4} todayIso="2026-12-20" />,
    );
    const text = container.textContent || '';
    expect(text).toContain('0 lb');
    expect(text).toContain('0/4');
    expect(text).not.toContain('e1RM');
    expect(text).not.toContain('PR');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});
