import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import { MEET_SESSION_KEY } from '../../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import { StrengthMeetDay } from '../StrengthMeetDay';

function makePlan(): StrengthSportPlan {
  return {
    id: 'plan-decl',
    mode: 'weightlifting',
    goal: 'peaking',
    wlMeetPlan: {
      strategy: 'balanced',
      snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
      cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
      total: 200,
    },
  } as unknown as StrengthSportPlan;
}

const readSaved = (): any => JSON.parse(localStorage.getItem(MEET_SESSION_KEY) || 'null');

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
});

describe('MeetDay UI: сброс декларации ≤30 с', () => {
  it('после Good и перехода к следующей попытке «да» не переносится — изменение снова требует декларации', () => {
    render(<StrengthMeetDay plan={makePlan()} />);
    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    fireEvent.click(screen.getByRole('button', { name: 'Декларация ≤30 с: да' }));
    expect(readSaved().declaredWithin30s).toBe(true);

    const w1 = screen.getByLabelText('Вес: рывок 1') as HTMLInputElement;
    fireEvent.change(w1, { target: { value: '82' } });
    fireEvent.blur(w1);
    expect(readSaved().changesUsed).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Good: рывок 1' }));
    const saved = readSaved();
    expect(saved.currentAttempt).toBe(1);
    expect(saved.declaredWithin30s).toBe(false);
    expect(screen.getByRole('button', { name: 'Декларация ≤30 с: нет' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Декларация ≤30 с: да' }).getAttribute('aria-pressed')).toBe('false');

    const w2 = screen.getByLabelText('Вес: рывок 2') as HTMLInputElement;
    fireEvent.change(w2, { target: { value: '86' } });
    fireEvent.blur(w2);
    expect(w2.value).toBe('85');
    expect(document.body.textContent || '').toMatch(/6\.6\.12|потеряно/i);
  });

  it('смена 1:00 ↔ 2:00 сбрасывает декларацию', () => {
    render(<StrengthMeetDay plan={makePlan()} />);
    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    fireEvent.click(screen.getByRole('button', { name: 'Декларация ≤30 с: да' }));
    fireEvent.click(screen.getByRole('button', { name: '1:00' }));
    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    expect(screen.getByRole('button', { name: 'Декларация ≤30 с: нет' }).getAttribute('aria-pressed')).toBe('true');
    expect(readSaved().declaredWithin30s).toBe(false);
  });
});
