/**
 * ta-annual-overlay-range-2026-12.test.ts — контракт диапазона TA annual overlay.
 *
 * Баг (до 2026-12): buildTAAnnualOverlay() трактовал 2-й аргумент как АБСОЛЮТНЫЙ
 * конец года, а WLDiagnosticsHub передаёт КОЛИЧЕСТВО недель (end - start + 1).
 * Из-за этого start=5/count=8 давал только недели 5..8, а start=10/count=3 —
 * пустой массив и ложное «Годовой синк не записан».
 *
 * Контракт: opts.totalYearWeeks = count недель; недели startWeek..startWeek+count-1,
 * клип по 52-й; невалидный старт или count <= 0 → [].
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildTAAnnualOverlay,
  saveTAAnnualOverlay,
  TA_ANNUAL_SYNC_KEY,
} from '../strength-sport-ta-annual-bridge.engine';
import { buildTASpecBlock } from '../strength-sport-ta-spec-block.engine';

const makeSpec = () => buildTASpecBlock({ weakPoints: ['snatch_off_floor'], weeks: 6 });

describe('TA annual overlay: 2-й аргумент = количество недель (2026-12)', () => {
  let store: any = {};
  let orig: any;
  beforeEach(() => {
    orig = (global as any).localStorage;
    store = {};
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    } as any;
  });
  afterEach(() => {
    (global as any).localStorage = orig;
  });

  it('start=5, count=8 → 8 недель 5..12 (6 нед спец-блока + 2 нед поддержания)', () => {
    const weeks = buildTAAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: 8 })!;
    expect(weeks.map((w) => w.week)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(weeks[0]).toMatchObject({ week: 5, focus: ['snatch_off_floor'] });
    expect(weeks[5]).toMatchObject({ week: 10, focus: ['snatch_off_floor'] });
    expect(weeks[6]).toMatchObject({ week: 11, focus: [] });
    expect(weeks[7]).toMatchObject({ week: 12, focus: [] });
  });

  it('start=10, count=3 → 3 недели (10,11,12) и непустой payload сохранения', () => {
    const weeks = buildTAAnnualOverlay(makeSpec(), { startWeek: 10, totalYearWeeks: 3 })!;
    expect(weeks.map((w) => w.week)).toEqual([10, 11, 12]);
    expect(saveTAAnnualOverlay(weeks, 10)).toBe(true);
    const payload = JSON.parse(store[TA_ANNUAL_SYNC_KEY]);
    expect(payload.startWeek).toBe(10);
    expect(payload.weeks).toHaveLength(3);
    expect(payload.weeks.map((w: any) => w.week)).toEqual([10, 11, 12]);
  });

  it('start=50, count=10 → клип по 52-й неделе', () => {
    const weeks = buildTAAnnualOverlay(makeSpec(), { startWeek: 50, totalYearWeeks: 10 })!;
    expect(weeks.map((w) => w.week)).toEqual([50, 51, 52]);
  });

  it('count=0 → пустой массив (не fallback на длину спец-блока)', () => {
    expect(buildTAAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: 0 })).toEqual([]);
  });

  it('невалидные start/count (0, NaN, Infinity) → пустой массив', () => {
    expect(buildTAAnnualOverlay(makeSpec(), { startWeek: 0, totalYearWeeks: 8 })).toEqual([]);
    expect(buildTAAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: NaN })).toEqual([]);
    expect(buildTAAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: Infinity })).toEqual([]);
  });
});
