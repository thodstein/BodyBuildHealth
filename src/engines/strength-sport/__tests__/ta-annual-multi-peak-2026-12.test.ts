import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import {
  buildAnnualMultiPeak,
  updateAnnualBlockWeeks,
  removeAnnualBlock,
  validateAnnualSS,
} from '../strength-sport-annual';

function makePlan(mode: 'weightlifting' | 'strongman', date: string, workMax: Record<string, number>) {
  return buildStrengthSportPlan({
    mode,
    goal: 'peaking',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    workMax,
    competitionDate: date,
  } as any);
}

describe('P0-6/P1-3: мультипик наследует режим сезона (ТА не подмешивает стронг)', () => {
  it('ТА: GPP и переходы — weightlifting, два ТА-блока с датами стартов', () => {
    const p1 = makePlan('weightlifting', '2027-02-01', { snatch: 100, cleanJerk: 125 });
    const p2 = makePlan('weightlifting', '2027-05-01', { snatch: 100, cleanJerk: 125 });
    const ann = buildAnnualMultiPeak([p1, p2], {
      competitions: [{ date: '2027-02-01' }, { date: '2027-05-01' }],
      gppWeeks: 4,
      transitionWeeks: 2,
    });
    expect(ann.blocks.length).toBe(4); // gpp + peak1 + transition + peak2
    expect(ann.blocks.every((b) => b.mode === 'weightlifting')).toBe(true);
    expect(ann.blocks.some((b) => b.mode === 'strongman')).toBe(false);
    const peakBlocks = ann.blocks.filter((b) => b.status === 'built');
    expect(peakBlocks.length).toBe(2);
    expect(peakBlocks.map((b) => b.competitionDate)).toEqual(['2027-02-01', '2027-05-01']);
    expect(peakBlocks.map((b) => b.mode)).toEqual(['weightlifting', 'weightlifting']);
  });

  it('стронг: поведение прежнее (режим strongman)', () => {
    const p1 = makePlan('strongman', '2027-02-01', { yokeWalk: 220, deadlift: 200 });
    const p2 = makePlan('strongman', '2027-05-01', { yokeWalk: 220, deadlift: 200 });
    const ann = buildAnnualMultiPeak([p1, p2], {
      competitions: [{ date: '2027-02-01' }, { date: '2027-05-01' }],
      gppWeeks: 4,
      transitionWeeks: 2,
    });
    expect(ann.blocks.every((b) => b.mode === 'strongman')).toBe(true);
  });

  it('год: редактор недель/удаление блока пересчитывает startWeek и валиден', () => {
    const p1 = makePlan('weightlifting', '2027-02-01', { snatch: 100, cleanJerk: 125 });
    const ann = buildAnnualMultiPeak([p1], {
      competitions: [{ date: '2027-02-01' }],
      gppWeeks: 4,
      transitionWeeks: 2,
    });
    const peak = ann.blocks.find((b) => b.status === 'built')!;
    // Блок с собранным планом: расширять без пересборки недель нельзя, сжатие синхронизирует plan.
    expect(updateAnnualBlockWeeks(ann, peak.id, 8)).toBeNull();
    const edited = updateAnnualBlockWeeks(ann, peak.id, 4)!;
    expect(edited).not.toBeNull();
    expect(edited.blocks.find((b) => b.id === peak.id)!.weeks).toBe(4);
    expect(edited.blocks.find((b) => b.id === peak.id)!.plan!.weeks).toBe(4);
    expect(edited.blocks.find((b) => b.id === peak.id)!.plan!.weeksData).toHaveLength(4);
    expect(edited.totalWeeks).toBe(ann.totalWeeks - 2);
    expect(validateAnnualSS(edited).ok).toBe(true);
    const removed = removeAnnualBlock(edited, peak.id)!;
    expect(removed.blocks.some((b) => b.id === peak.id)).toBe(false);
    expect(removed.totalWeeks).toBeLessThan(edited.totalWeeks);
  });

  it('пустые plans/competitions: не падает, возвращает валидный пустой AnnualSS', () => {
    const empty1 = buildAnnualMultiPeak([], { competitions: [{ date: '2027-02-01' }] });
    expect(empty1.blocks).toEqual([]);
    expect(empty1.totalWeeks).toBe(0);
    expect(validateAnnualSS(empty1).ok).toBe(true);
    const p1 = makePlan('weightlifting', '2027-02-01', { snatch: 100, cleanJerk: 125 });
    const empty2 = buildAnnualMultiPeak([p1], { competitions: [] });
    expect(empty2.blocks).toEqual([]);
    expect(empty2.totalWeeks).toBe(0);
    expect(validateAnnualSS(empty2).ok).toBe(true);
  });

  it('план переиспользован на 2 пика: block.id уникальны, remove/update не дублируются', () => {
    const p1 = makePlan('weightlifting', '2027-02-01', { snatch: 100, cleanJerk: 125 });
    const ann = buildAnnualMultiPeak([p1], {
      competitions: [{ date: '2027-02-01' }, { date: '2027-05-01' }],
      gppWeeks: 4,
      transitionWeeks: 2,
    });
    const peaks = ann.blocks.filter((b) => b.status === 'built');
    expect(peaks).toHaveLength(2);
    expect(new Set(peaks.map((b) => b.id)).size).toBe(2);
    expect(new Set(ann.blocks.map((b) => b.id)).size).toBe(ann.blocks.length);

    const removed = removeAnnualBlock(ann, peaks[0].id)!;
    expect(removed.blocks.filter((b) => b.status === 'built')).toHaveLength(1);
    expect(removed.blocks.some((b) => b.id === peaks[1].id)).toBe(true);

    const edited = updateAnnualBlockWeeks(ann, peaks[0].id, 4)!;
    expect(edited.blocks.find((b) => b.id === peaks[0].id)!.weeks).toBe(4);
    expect(edited.blocks.find((b) => b.id === peaks[1].id)!.weeks).toBe(peaks[1].weeks);
    expect(validateAnnualSS(edited).ok).toBe(true);
  });
});
