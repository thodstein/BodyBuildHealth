/**
 * ta-diary-trend-ui-2026-11.test.tsx — конструктор обязан считать тренд дневника
 * единым движком buildDiaryTrendSS (Brzycki/VBT), а не ручным Epley.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

beforeEach(() => {
  localStorage.clear();
});

const WM = { backSquat: 150, frontSquat: 125, deadlift: 180, snatch: 85, cleanJerk: 105, overheadPress: 60 };

function expandSection(container: HTMLElement, title: string) {
  const head = Array.from(container.querySelectorAll('.ss-sec-head')).find((h) => h.textContent?.includes(title));
  if (!head) throw new Error('section not found: ' + title);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
}

function fillWorkMax(container: HTMLElement) {
  expandSection(container, 'Рабочие максимумы');
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[placeholder="кг"]'));
  const values = [WM.backSquat, WM.frontSquat, WM.deadlift, WM.snatch, WM.cleanJerk, WM.overheadPress];
  inputs.forEach((input, i) => fireEvent.change(input, { target: { value: String(values[i]) } }));
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

describe('ТА: тренд дневника в конструкторе', () => {
  it('просадка e1RM рывка −5%+ из he_workout_log_v2 доходит до плана и карточки авторегуляции', async () => {
    // Живой дневник v2: сессии {date, exercises:[{exerciseName, sets:[{weightKg,reps}]}]}
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: isoDaysAgo(5),
          exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg: 80, reps: 2 }] }],
        },
        {
          date: isoDaysAgo(35),
          exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg: 90, reps: 2 }] }],
        },
      ]),
    );
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
    fillWorkMax(container);
    fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
    fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
    fireEvent.click(screen.getByText(/Собрать план/));
    await waitFor(() => expect(loadStrengthSportPlan()).toBeTruthy(), { timeout: 10000 });

    const plan = loadStrengthSportPlan()!;
    expect(plan.inputSnapshot?.diaryTrend?.length).toBeGreaterThan(0);
    expect(plan.inputSnapshot?.diaryTrend?.some((t: any) => t.lift === 'snatch' && t.changePct < 0)).toBe(true);
    expect(plan.autoregulation?.flags.some((f) => f.includes('e1RM'))).toBe(true);
    expect(container.textContent || '').toContain('e1RM');
  }, 30000);
});
