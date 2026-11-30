import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthIcs } from '../strength-sport-export';

const base = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 2,
  daysPerWeek: 2,
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120, deadlift: 180, overheadPress: 60 },
  startDate: '2026-01-05',
} as any;

describe('Per-session time: утро/вечер в плане и ICS', () => {
  it('evening → 18:00–19:00, morning → 09:00–10:00', () => {
    const evening = buildStrengthSportPlan({ ...base, sessionTime: 'evening' });
    const morning = buildStrengthSportPlan({ ...base, sessionTime: 'morning' });
    expect(evening.weeksData[0].sessions.every((s) => s.time === 'evening')).toBe(true);
    expect(morning.weeksData[0].sessions.every((s) => s.time === 'morning')).toBe(true);
    const icsE = buildStrengthIcs(evening);
    const icsM = buildStrengthIcs(morning);
    expect(icsE).toContain('T180000');
    expect(icsE).toContain('T190000');
    expect(icsM).toContain('T090000');
    expect(icsM).toContain('T100000');
  });
});
