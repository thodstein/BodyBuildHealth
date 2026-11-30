import { describe, expect, it } from 'vitest';
import { buildMeetDayPlan } from '../strength-sport-ta-meet-day.engine';

describe('Meet day: разминка и окно попытки', () => {
  it('7 шагов, opener 100 → 58/78/93/100, окно по потоку', () => {
    const p = buildMeetDayPlan({ snatchOpener: 100, cleanJerkOpener: 130, flightSize: 10 });
    expect(p.snatch).toHaveLength(7);
    expect(p.snatch.map((s) => s.minutesBefore)).toEqual([60, 45, 35, 25, 18, 10, 5]);
    expect(p.snatch.filter((s) => s.weight != null).map((s) => s.weight)).toEqual([57, 78, 93, 100]);
    expect(p.cleanJerk.filter((s) => s.weight != null).map((s) => s.weight)).toEqual([75, 101, 120, 130]);
    expect(p.attemptWindowMin).toBe(10);
    expect(p.followingSelfMin).toBe(2);
    expect(p.source).toContain('IWF');
  });

  it('без opener — пустые шаги, без окна', () => {
    const p = buildMeetDayPlan({ snatchOpener: 0, cleanJerkOpener: 0 });
    expect(p.snatch).toEqual([]);
    expect(p.cleanJerk).toEqual([]);
    expect(p.attemptWindowMin).toBeNull();
  });
});
