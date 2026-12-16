import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import {
  SESSION_LOG_KEY,
  loadSessionLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

function plan(): StrengthSportPlan {
  return {
    id: 'runner-reps-plan',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    workMax: {},
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [{ reps: 3, rir: 2, weight: 80, restSeconds: 90 }],
              },
            ],
          },
        ],
      },
    ],
  } as unknown as StrengthSportPlan;
}

afterEach(() => {
  try {
    localStorage.removeItem(SESSION_LOG_KEY);
  } catch {
    /* noop */
  }
});

describe('StrengthSessionRunner: ✓ Сделано учитывает введённые повторы сверх плана', () => {
  it('ввод 5 при цели 3 → в лог пишется actualReps=5, made=true', () => {
    render(<StrengthSessionRunner plan={plan()} />);
    const reps = screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement;
    expect(reps.value).toBe('3');
    fireEvent.change(reps, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const log = loadSessionLog();
    expect(log.length).toBe(1);
    expect(log[0].actualReps).toBe(5);
    expect(log[0].made).toBe(true);
    expect(log[0].missedReps).toBe(0);
  });

  it('ввод меньше цели (2 при цели 3) не превращает ✓ в промах — пишется цель 3', () => {
    render(<StrengthSessionRunner plan={plan()} />);
    const reps = screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement;
    fireEvent.change(reps, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const log = loadSessionLog();
    expect(log.length).toBe(1);
    expect(log[0].actualReps).toBe(3);
    expect(log[0].made).toBe(true);
  });

  it('опечатка сверх +10 (500 при цели 3) не раздувает журнал/e1RM — пишется цель 3', () => {
    render(<StrengthSessionRunner plan={plan()} />);
    const reps = screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement;
    fireEvent.change(reps, { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const log = loadSessionLog();
    expect(log.length).toBe(1);
    expect(log[0].actualReps).toBe(3);
    expect(Number.isFinite(log[0].actualReps * log[0].actualWeightKg)).toBe(true);
    expect(log[0].made).toBe(true);
  });

  it('допустимое превышение (13 при цели 3 = 3+10) фиксируется', () => {
    render(<StrengthSessionRunner plan={plan()} />);
    const reps = screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement;
    fireEvent.change(reps, { target: { value: '13' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const log = loadSessionLog();
    expect(log.length).toBe(1);
    expect(log[0].actualReps).toBe(13);
  });
});
