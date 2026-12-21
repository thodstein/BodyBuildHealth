/**
 * ss-mode-gates-2026-11.test.ts — гейты режима (аудит ТА-планировщика, п.18 и п.21):
 * гибридный подбор не берёт ТА/стронг-циклы, годовой план не смешивает режимы
 * (кроме гибридных циклов в любом году и явного hybrid-года).
 */
import { describe, it, expect } from 'vitest';
import { getSSCyclesByMode } from '../../../data/ss-cycles/ss-cycle-index';
import { rankSSCycle } from '../strength-sport-ss-selector.engine';
import { buildAnnualFromSSCycles } from '../strength-sport-ss-annual.engine';

const inputTA = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 12,
  daysPerWeek: 5,
  workMax: { snatch: 85, cleanJerk: 105, backSquat: 150, frontSquat: 125, deadlift: 180, overheadPress: 60 },
} as any;

describe('getSSCyclesByMode: hybrid — только гибридные циклы', () => {
  it('hybrid возвращает 9 циклов, у всех meta.mode=hybrid', () => {
    const hybrid = getSSCyclesByMode('hybrid');
    expect(hybrid.length).toBe(9);
    expect(hybrid.every((c) => c.meta.mode === 'hybrid')).toBe(true);
  });
  it('другие режимы: 19 ТА + 19 стронг', () => {
    const ta = getSSCyclesByMode('weightlifting');
    const sm = getSSCyclesByMode('strongman');
    expect(ta.length).toBe(19);
    expect(sm.length).toBe(19);
    expect(ta.every((c) => c.meta.mode === 'weightlifting')).toBe(true);
    expect(sm.every((c) => c.meta.mode === 'strongman')).toBe(true);
  });
  it('rankSSCycle hybrid не содержит циклов weightlifting/strongman', () => {
    const ranked = rankSSCycle({ mode: 'hybrid', level: 'intermediate', daysPerWeek: 4, weeks: 8 });
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.every((r) => r.cycle.meta.mode === 'hybrid')).toBe(true);
  });
});

describe('buildAnnualFromSSCycles: гейт режима года', () => {
  it('стронг-цикл в ТА-годе → throw до сборки блоков', () => {
    expect(() => buildAnnualFromSSCycles(['ss-sm-start-12'], inputTA)).toThrow(
      /Кросс-режимный год: цикл ss-sm-start-12 \(strongman\) несовместим с режимом weightlifting/,
    );
  });
  it('явный mode: hybrid разрешает стронг-цикл в году', () => {
    expect(() => buildAnnualFromSSCycles(['ss-sm-start-12'], inputTA, { mode: 'hybrid' })).not.toThrow();
  });
  it('гибридный цикл допустим в ТА-годе', () => {
    const annual = buildAnnualFromSSCycles(['ss-ta-comp-12', 'ss-hb-base-10'], inputTA);
    expect(annual.blocks.length).toBe(2);
    expect(annual.totalWeeks).toBe(22);
  });
});
