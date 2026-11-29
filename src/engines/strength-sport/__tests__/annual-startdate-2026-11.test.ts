import { describe, expect, it } from 'vitest';
import { buildAnnualFromSSCycles } from '../strength-sport-ss-annual.engine';

const base = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 20,
  daysPerWeek: 5,
  workMax: { snatch: 85, cleanJerk: 105, backSquat: 150, frontSquat: 125, deadlift: 180, overheadPress: 60 },
  startDate: '2026-01-05',
  competitionDate: '2026-06-01',
} as any;

describe('Годовой план: даты блоков', () => {
  it('второй блок стартует после первого, а не от начала года', () => {
    const annual = buildAnnualFromSSCycles(['ss-ta-general-8', 'ss-ta-comp-12'], base);
    const first = annual.blocks[0].plan!;
    const second = annual.blocks[1].plan!;
    expect(first.weeksData[0].sessions[0].date).toBe('2026-01-05');
    // 8 недель первого блока = 56 дней
    expect(second.weeksData[0].sessions[0].date).toBe('2026-03-02');
    expect(second.weeksData[0].sessions[0].date).not.toBe(first.weeksData[0].sessions[0].date);
  });
});
