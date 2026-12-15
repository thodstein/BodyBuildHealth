/**
 * bp-diary-labels.test.tsx — таблица АД показывает русские подписи положения/времени
 * вместо raw id (sitting/morning → Сидя/Утро) и исправленную опечатку.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { BPDiary } from '../diaries/BPDiary/BPDiary';
import { defaultGoals, todayIso } from '../diary-helpers';

const noop = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => cleanup());

describe('BPDiary — подписи в таблице', () => {
  it('position/timeOfDay отображаются по-русски', () => {
    const today = todayIso();
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([
        {
          id: 'bp_1',
          date: today,
          timestamp: Date.now(),
          systolic: 120,
          diastolic: 80,
          hr: 70,
          position: 'sitting',
          timeOfDay: 'morning',
        },
      ]),
    );
    render(<BPDiary open onClose={noop} diaryKey="bp" goals={defaultGoals()} onDataChange={noop} />);
    expect(screen.getAllByText(/Сидя · Утро/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/sitting · morning/)).toBeNull();
  });
});
