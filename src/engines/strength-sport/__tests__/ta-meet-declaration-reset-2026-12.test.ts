import { describe, it, expect } from 'vitest';
import {
  advanceMeetAttempt,
  emptyMeetSession,
  markMeetResult,
  setMeetAttemptWeight,
  type MeetSessionState,
} from '../strength-sport-ta-meet-day.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

function plan(): StrengthSportPlan {
  return {
    id: 'p',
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

describe('MeetDay: декларация ≤30 с не переносится на следующий подход', () => {
  it('advanceMeetAttempt сбрасывает declaredWithin30s (2-мин ситуация требует новой декларации)', () => {
    let s: MeetSessionState = { ...emptyMeetSession(plan()), followingSelf: true, declaredWithin30s: true };
    s = markMeetResult(s, 'snatch', 0, 'good');
    const next = advanceMeetAttempt(s);
    expect(next.currentAttempt).toBe(1);
    expect(next.declaredWithin30s).toBe(false);
    // Без новой декларации (как «нет») изменение отклоняется
    const res = setMeetAttemptWeight({ ...next, declaredWithin30s: false }, 'snatch', 1, 86, {
      declaredWithin30s: false,
    });
    expect(res.ok).toBe(false);
    expect(res.warning || '').toMatch(/6\.6\.12|потеряно/i);
    // С новой декларацией «да» изменение разрешено
    const okRes = setMeetAttemptWeight(next, 'snatch', 1, 86, { declaredWithin30s: true });
    expect(okRes.ok).toBe(true);
    expect(okRes.state.snatch[1].weightKg).toBe(86);
    expect(okRes.state.changesUsed).toBe(1);
  });

  it('переход с рывка на толчок (после 3-й попытки) тоже сбрасывает декларацию', () => {
    let s: MeetSessionState = {
      ...emptyMeetSession(plan()),
      followingSelf: true,
      declaredWithin30s: true,
      currentAttempt: 2,
    };
    s = markMeetResult(s, 'snatch', 2, 'good');
    const next = advanceMeetAttempt(s);
    expect(next.currentLift).toBe('cleanJerk');
    expect(next.currentAttempt).toBe(0);
    expect(next.declaredWithin30s).toBe(false);
  });
});
