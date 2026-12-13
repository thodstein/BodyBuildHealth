/**
 * sm-annual-overlay-range-2026-12.test.ts — контракт диапазона SM annual overlay.
 *
 * Баг (до 2026-12): buildSMAnnualOverlay() трактовал 2-й аргумент как АБСОЛЮТНЫЙ
 * конец года, а вызывающая сторона передаёт КОЛИЧЕСТВО недель (end - start + 1) —
 * как в TA (см. ta-annual-overlay-range-2026-12.test.ts).
 * Из-за этого start=10/count=3 давал пустой массив, а start=5/count=8 — только 5..8.
 *
 * Контракт (parity с TA): opts.totalYearWeeks = count недель; недели
 * startWeek..startWeek+count-1, клип по 52-й; невалидный старт или count <= 0 → [].
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildSMAnnualOverlay,
  saveSMAnnualOverlay,
  loadSMAnnualOverlay,
  SM_ANNUAL_SYNC_KEY,
} from '../strength-sport-sm-annual-bridge.engine';
import { buildSMSpecBlock } from '../strength-sport-sm-spec-block.engine';

const makeSpec = () => buildSMSpecBlock({ weakPoints: ['yoke_walk'], weeks: 6 });

describe('SM annual overlay: 2-й аргумент = количество недель (2026-12)', () => {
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
    const weeks = buildSMAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: 8 })!;
    expect(weeks.map((w) => w.week)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(weeks[0]).toMatchObject({ week: 5, focus: ['yoke_walk'] });
    expect(weeks[0].note).toContain('Стронг спец: ');
    expect(weeks[5]).toMatchObject({ week: 10, focus: ['yoke_walk'] });
    expect(weeks[6]).toMatchObject({ week: 11, focus: [], note: 'Стронг: поддержание фаз' });
    expect(weeks[7]).toMatchObject({ week: 12, focus: [], note: 'Стронг: поддержание фаз' });
  });

  it('start=10, count=3 → 3 недели (10,11,12) и непустой payload сохранения', () => {
    const weeks = buildSMAnnualOverlay(makeSpec(), { startWeek: 10, totalYearWeeks: 3 })!;
    expect(weeks.map((w) => w.week)).toEqual([10, 11, 12]);
    expect(saveSMAnnualOverlay(weeks, 10)).toBe(true);
    const payload = JSON.parse(store[SM_ANNUAL_SYNC_KEY]);
    expect(payload.startWeek).toBe(10);
    expect(payload.weeks).toHaveLength(3);
    expect(payload.weeks.map((w: any) => w.week)).toEqual([10, 11, 12]);
    expect(loadSMAnnualOverlay()!.weeks).toHaveLength(3);
  });

  it('start=50, count=10 → клип по 52-й неделе', () => {
    const weeks = buildSMAnnualOverlay(makeSpec(), { startWeek: 50, totalYearWeeks: 10 })!;
    expect(weeks.map((w) => w.week)).toEqual([50, 51, 52]);
  });

  it('count=0 → пустой массив (не fallback на длину спец-блока)', () => {
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: 0 })).toEqual([]);
  });

  it('невалидный start (0, -1, 1.5, NaN) → пустой массив', () => {
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: 0, totalYearWeeks: 8 })).toEqual([]);
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: -1, totalYearWeeks: 8 })).toEqual([]);
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: 1.5, totalYearWeeks: 8 })).toEqual([]);
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: NaN, totalYearWeeks: 8 })).toEqual([]);
  });

  it('невалидный count (NaN, Infinity) → пустой массив', () => {
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: NaN })).toEqual([]);
    expect(buildSMAnnualOverlay(makeSpec(), { startWeek: 5, totalYearWeeks: Infinity })).toEqual([]);
  });

  it('count не задан → spec.totalWeeks; startWeek не задан → 1', () => {
    const spec = makeSpec();
    expect(spec.totalWeeks).toBe(6);
    const fromOne = buildSMAnnualOverlay(spec)!;
    expect(fromOne.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
    const fromTen = buildSMAnnualOverlay(spec, { startWeek: 10 })!;
    expect(fromTen.map((w) => w.week)).toEqual([10, 11, 12, 13, 14, 15]);
  });
});
