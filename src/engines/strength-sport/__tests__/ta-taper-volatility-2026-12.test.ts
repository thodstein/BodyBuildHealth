import { describe, it, expect } from 'vitest';
import { buildTaperRationale } from '../strength-sport-taper.engine';
import { weeklyLoadVolatility } from '../strength-sport-trends.engine';
import type { StrengthSportWeek } from '../strength-sport.types';

const warning =
  'Волатильность объёма до тейпера: перепад 54.5% между неделями 2→3 (≥35% — эвристика приложения, РКИ в ТА нет).';

describe('P1-12/P0-5: волатильность и тег тейпера в rationale', () => {
  it('buildTaperRationale добавляет volatilityWarning для ТА и стронга', () => {
    const ta = buildTaperRationale(8, '2027-02-01', 'weightlifting', 1, true, { volatilityWarning: warning });
    expect(ta.some((l) => l.includes('Волатильность объёма'))).toBe(true);
    const strong = buildTaperRationale(8, '2027-02-01', 'strongman', 1, true, { volatilityWarning: warning });
    expect(strong.some((l) => l.includes('Волатильность объёма'))).toBe(true);
  });

  it('без предупреждения поведение не меняется', () => {
    const plain = buildTaperRationale(8, '2027-02-01', 'weightlifting', 1, true);
    expect(plain.some((l) => l.includes('Волатильность'))).toBe(false);
    const empty = buildTaperRationale(8, '2027-02-01', 'weightlifting', 1, true, { volatilityWarning: '  ' });
    expect(empty.some((l) => l.includes('Волатильность'))).toBe(false);
  });

  it('weeklyLoadVolatility даёт текст, который можно передать в rationale', () => {
    const mk = (week: number, tonnage: number, extra: Partial<StrengthSportWeek> = {}) =>
      ({
        week,
        phase: 'accumulation',
        sessions: [],
        totalTonnage: tonnage,
        totalSets: 20,
        ...extra,
      }) as unknown as StrengthSportWeek;
    const v = weeklyLoadVolatility([mk(1, 10000), mk(2, 10000), mk(3, 16000), mk(4, 9000, { taper: true })]);
    expect(v.warning).toBeTruthy();
    const lines = buildTaperRationale(6, undefined, 'weightlifting', 1, false, {
      volatilityWarning: v.warning || undefined,
    });
    expect(lines.some((l) => l.includes('Волатильность'))).toBe(true);
  });
});
