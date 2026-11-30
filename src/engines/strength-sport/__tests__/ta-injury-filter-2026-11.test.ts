import { describe, expect, it } from 'vitest';
import { filterByInjury } from '../strength-sport-selection';

describe('filterByInjury: плечо исключает жимы', () => {
  it('shoulder exclude убирает ohp/db_press/pin_press/bench_bar, не трогает присед', () => {
    const out = filterByInjury(
      ['ohp', 'db_press', 'pin_press', 'bench_bar', 'push_press', 'snatch', 'back_squat'],
      [{ location: 'shoulder', exclude: true }],
    );
    expect(out).toEqual(['back_squat']);
  });

  it('back exclude убирает тяги/становую, не трогает жим', () => {
    const out = filterByInjury(['deadlift', 'snatch_pull', 'rdl', 'ohp'], [{ location: 'back', exclude: true }]);
    expect(out).toEqual(['ohp']);
  });

  it('не-exclude травма не фильтрует', () => {
    expect(filterByInjury(['ohp'], [{ location: 'shoulder', exclude: false }])).toEqual(['ohp']);
  });
});
