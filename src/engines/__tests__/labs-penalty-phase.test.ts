/**
 * labs-penalty-phase.test.ts — фаза fertility как в labs-schedule,
 * безопасное сопоставление фаз в calculateDynamicPenalty (нет throw на
 * отсутствующих phase/type), синонимы course/on_cycle для mid_course/end_course.
 */
import { describe, it, expect } from 'vitest';
import { calculateDynamicPenalty, calculatePenaltyCoefficients, resolvePhaseKey } from '../labs-penalty.engine';
import { generateLabSchedule } from '../labs-schedule.engine';
import { REQUIRED_LABS_PER_PHASE } from '../../core/constants';
import type { LabCheckpoint, LabPoint } from '../../core/types';

const NOW = new Date('2026-09-20T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function checkpoint(over: Partial<LabCheckpoint> = {}): LabCheckpoint {
  return {
    id: 'cp',
    type: 'baseline',
    weekOffset: 0,
    status: 'pending',
    dueDate: '2026-09-10',
    requiredMarkers: [],
    ...over,
  };
}

function lab(over: Partial<LabPoint> = {}): LabPoint {
  return {
    id: 'lab1',
    code: 'ALT',
    name: 'ALT',
    value: 30,
    unit: 'U/L',
    date: '2026-09-12',
    phase: 'baseline',
    ...over,
  };
}

const recentDate = new Date(NOW.getTime() - 2 * DAY).toISOString().slice(0, 10);
const oldDate = new Date(NOW.getTime() - 10 * 7 * DAY).toISOString().slice(0, 10);

describe('labs-penalty: phase resolution aligned with labs-schedule', () => {
  it('fertility resolves to its own key, like labs-schedule treats it', () => {
    expect(resolvePhaseKey('fertility')).toBe('fertility');
    expect(resolvePhaseKey('Fertility program')).toBe('fertility');
    const schedule = generateLabSchedule({
      phase: 'fertility',
      courseStartDate: '2026-09-01',
      courseEntries: [],
    });
    expect(schedule.length).toBeGreaterThan(0);
    expect(schedule.every((s) => s.phaseSegment === 'fertility')).toBe(true);
    // У фертильности есть свой гормональный список (не пустые labs у недель 0/12).
    expect(schedule.find((s) => s.week === 0)!.labs.length).toBeGreaterThan(0);
    expect(schedule.find((s) => s.week === 12)!.labs.length).toBeGreaterThan(0);
    expect(schedule.find((s) => s.week === 0)!.labs).toContain('TT');

    const res = calculatePenaltyCoefficients('fertility', [], [], 1, [], false);
    const expected = (REQUIRED_LABS_PER_PHASE as Record<string, string[]>)['fertility'].map((c) => c.toUpperCase());
    expect(expected).toContain('TT');
    expect(expected).toContain('AMH');
    expect(expected.length).toBeGreaterThan(0);
    expect(res.missingLabsForPhase).toEqual(expected);
    expect(res.noLabsPenalty).toBe(true);
    expect(res.totalMultiplier).toBeGreaterThan(1);

    const fresh = calculatePenaltyCoefficients(
      'fertility',
      expected.map((code) => ({ code, date: recentDate }) as LabPoint),
      [],
      1,
      [],
      false,
    );
    expect(fresh.missingLabsForPhase).toEqual([]);
    expect(fresh.noLabsPenalty).toBe(false);
    expect(fresh.totalMultiplier).toBe(1.0);
  });

  it('mirrors schedule phase tokens', () => {
    expect(resolvePhaseKey('baseline')).toBe('baseline');
    expect(resolvePhaseKey('on_cycle')).toBe('on_cycle');
    expect(resolvePhaseKey('course')).toBe('on_cycle');
    expect(resolvePhaseKey('bridge')).toBe('bridge');
    expect(resolvePhaseKey('pct')).toBe('pct');
    expect(resolvePhaseKey('post_pct')).toBe('post_pct');
    expect(resolvePhaseKey('post-pct')).toBe('post_pct');
    expect(resolvePhaseKey('')).toBe('baseline');
  });

  it('baseline/on_cycle behavior preserved', () => {
    const baseline = calculatePenaltyCoefficients(
      'baseline',
      [{ code: 'ALT', date: oldDate } as LabPoint],
      ['echocg'],
      1,
      [],
      false,
    );
    expect(baseline.missingLabsForPhase.includes('ALT')).toBe(false);

    const onCycle = calculatePenaltyCoefficients(
      'on_cycle',
      [{ code: 'ALT', date: oldDate } as LabPoint],
      ['echocg'],
      1,
      [],
      false,
    );
    expect(onCycle.missingLabsForPhase.includes('ALT')).toBe(true);

    const baselineRequired = (REQUIRED_LABS_PER_PHASE as Record<string, string[]>).baseline;
    const fresh = calculatePenaltyCoefficients(
      'baseline',
      baselineRequired.map((code) => ({ code: code.toLowerCase(), date: recentDate }) as LabPoint),
      [],
      1,
      [],
      false,
    );
    expect(fresh.missingLabsForPhase).toEqual([]);
    expect(fresh.totalMultiplier).toBe(1.0);
  });
});

describe('labs-penalty: calculateDynamicPenalty safe phase matching', () => {
  it('missing lab.phase does not throw', () => {
    const cp = checkpoint({ type: 'mid_course' });
    const labs = [lab({ phase: undefined as unknown as string })];
    expect(() => calculateDynamicPenalty([cp], labs, NOW)).not.toThrow();
    const res = calculateDynamicPenalty([cp], labs, NOW);
    expect(res.affectsTrust).toBe(true);
    expect(res.score).toBe(25);
  });

  it('missing checkpoint type does not throw', () => {
    const cp = checkpoint({ type: undefined as unknown as string });
    expect(() => calculateDynamicPenalty([cp], [lab()], NOW)).not.toThrow();
    const res = calculateDynamicPenalty([cp], [lab()], NOW);
    expect(res.affectsTrust).toBe(true);
  });

  it('mid_course checkpoint recognizes course and on_cycle labs', () => {
    for (const phase of ['course', 'on_cycle']) {
      const cp = checkpoint({ type: 'mid_course' });
      const res = calculateDynamicPenalty([cp], [lab({ phase })], NOW);
      expect(res.affectsTrust, phase).toBe(false);
      expect(res.score, phase).toBe(0);
    }
  });

  it('end_course checkpoint recognizes course/on_cycle labs', () => {
    const cp = checkpoint({ type: 'end_course' });
    const res = calculateDynamicPenalty([cp], [lab({ phase: 'on_cycle' })], NOW);
    expect(res.affectsTrust).toBe(false);
    expect(res.score).toBe(0);
  });

  it('baseline checkpoint still matches baseline lab; mid_course does not match baseline lab', () => {
    const baseCp = checkpoint({ type: 'baseline' });
    const baseRes = calculateDynamicPenalty([baseCp], [lab({ phase: 'baseline' })], NOW);
    expect(baseRes.affectsTrust).toBe(false);
    expect(baseRes.score).toBe(0);

    const midCp = checkpoint({ type: 'mid_course' });
    const midRes = calculateDynamicPenalty([midCp], [lab({ phase: 'baseline' })], NOW);
    expect(midRes.affectsTrust).toBe(true);
    expect(midRes.score).toBe(25);
  });
});
