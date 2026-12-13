import { describe, it, expect } from 'vitest';
import { buildAasContext } from '../aas-context';

const testEnan = {
  substanceId: 'test_enan',
  doseValue: 500,
  doseUnit: 'мг',
  frequency: '2x/wk',
  startWeek: 1,
  endWeek: 12,
};

describe('aas-context', () => {
  it('course with test_enan: on, one compound, week in label', () => {
    const ctx = buildAasContext({ course: [testEnan], phase: 'course', week: 6 });
    expect(ctx.isOn).toBe(true);
    expect(ctx.compounds).toHaveLength(1);
    expect(ctx.compounds[0].nameRu).toBe('Тестостерон энантат');
    expect(ctx.label).toContain('Тестостерон');
    expect(ctx.label).toContain('6-я');
  });

  it('two AAS compounds: count label', () => {
    const tren = { substanceId: 'tren_acet', doseValue: 200, doseUnit: 'мг', frequency: '3x/wk' };
    const ctx = buildAasContext({ course: [testEnan, tren], phase: 'course', week: 6 });
    expect(ctx.isOn).toBe(true);
    expect(ctx.compounds).toHaveLength(2);
    expect(ctx.label).toBe('на курсе: 2 препарата · 6-я неделя');
  });

  it('baseline maps to off even with course entries', () => {
    const ctx = buildAasContext({ course: [testEnan], phase: 'baseline' });
    expect(ctx.phase).toBe('off');
    expect(ctx.isOn).toBe(false);
  });

  it('pct keeps its own label', () => {
    const ctx = buildAasContext({ course: [], phase: 'pct' });
    expect(ctx.phase).toBe('pct');
    expect(ctx.label).toContain('ПКТ');
    expect(ctx.isOn).toBe(false);
  });

  it('Rx entries (hcg) are not AAS compounds', () => {
    const ctx = buildAasContext({
      course: [{ substanceId: 'hcg', doseValue: 500, doseUnit: 'МЕ', frequency: '2x/wk' }],
      phase: 'course',
    });
    expect(ctx.compounds).toHaveLength(0);
    expect(ctx.isOn).toBe(false);
  });

  it('empty or null course is off', () => {
    const empty = buildAasContext({ course: [] });
    expect(empty.phase).toBe('off');
    expect(empty.isOn).toBe(false);
    expect(empty.label).toBe('вне курса');

    const nul = buildAasContext({ course: null });
    expect(nul.phase).toBe('off');
    expect(nul.isOn).toBe(false);
    expect(nul.label).toBe('вне курса');
  });

  it('tolerates malformed entries', () => {
    const ctx = buildAasContext({ course: [null, 42, {}, { substanceId: 7 }], phase: 'course' });
    expect(ctx.compounds).toHaveLength(0);
    expect(ctx.isOn).toBe(false);
  });

  it('bridge counts as course, trt stays on', () => {
    expect(buildAasContext({ course: [testEnan], phase: 'bridge' }).phase).toBe('course');
    expect(buildAasContext({ course: [testEnan], phase: 'bridge' }).isOn).toBe(true);
    expect(buildAasContext({ course: [testEnan], phase: 'trt' }).isOn).toBe(true);
  });
});
