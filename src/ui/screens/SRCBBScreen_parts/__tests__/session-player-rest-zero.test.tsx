/**
 * SessionPlayer: явный restSec=0 — «без отдыха», а не подмена дефолтом 90с;
 * отсутствующее поле по-прежнему даёт 90с по умолчанию.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { SessionPlayer, planRestSec, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const dayWithRest = (restSec: number | undefined): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим лёжа',
      muscleGroup: 'chest',
      ...(restSec !== undefined ? { restSec } : {}),
      targetSets: [{ weight: 80, reps: 8, rir: 2 }],
    },
  ],
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('planRestSec — различает «не задано» и явный 0', () => {
  it('0 → 0, 120 → 120, undefined/null/отрицательное/NaN → 90', () => {
    expect(planRestSec(0)).toBe(0);
    expect(planRestSec(120)).toBe(120);
    expect(planRestSec(undefined)).toBe(90);
    expect(planRestSec(null)).toBe(90);
    expect(planRestSec(-5)).toBe(90);
    expect(planRestSec(Number.NaN)).toBe(90);
  });
});

describe('SessionPlayer — отображение явного restSec', () => {
  it('restSec:0 даёт «~0с отдых» (ноль не теряется), без restSec — «отдых не задан»', () => {
    const zero = render(<SessionPlayer days={[dayWithRest(0)]} weekNumber={1} focus="BB" />);
    expect(zero.container.textContent).toContain('~0с отдых');
    zero.unmount();

    const missing = render(<SessionPlayer days={[dayWithRest(undefined)]} weekNumber={1} focus="BB" />);
    expect(missing.container.textContent).toContain('отдых не задан');
    missing.unmount();
  });
});
