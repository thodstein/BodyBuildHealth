import { describe, expect, it } from 'vitest';
import { planActiveWeekdays, planDayHasContent } from '../training-day.engine';

describe('planDayHasContent — legacy числовой sets', () => {
  it('день с числовым sets > 0 считается содержательным', () => {
    expect(planDayHasContent({ exercises: [{ name: 'Жим', sets: 4, reps: '8-12', weight: 60 }] })).toBe(true);
  });

  it('нулевой/отрицательный/нечисловой sets и пустой exercises — не содержание', () => {
    expect(planDayHasContent({ exercises: [] })).toBe(false);
    expect(planDayHasContent({ exercises: [{ name: 'Жим', sets: 0 }] })).toBe(false);
    expect(planDayHasContent({ exercises: [{ name: 'Жим', sets: -3 }] })).toBe(false);
    expect(planDayHasContent({ exercises: [{ name: 'Жим', sets: 'abc' }] })).toBe(false);
    expect(planDayHasContent({ exercises: [{ name: 'Жим', targetSets: [] }] })).toBe(false);
    expect(planDayHasContent(null)).toBe(false);
  });

  it('массивы targetSets/sets остаются содержанием', () => {
    expect(planDayHasContent({ exercises: [{ targetSets: [{ reps: 5 }] }] })).toBe(true);
    expect(planDayHasContent({ exercises: [{ sets: [{ reps: 5 }] }] })).toBe(true);
    expect(planDayHasContent({ exercises: [{ targetSets: [], sets: [{ reps: 5 }] }] })).toBe(true);
  });

  it('planActiveWeekdays включает legacy-день с числовым sets и не включает пустой', () => {
    const days = [
      { dayOfWeek: 0, exercises: [{ name: 'Жим', sets: 3, reps: 8 }] },
      { dayOfWeek: 2, exercises: [{ name: 'Пусто', sets: 0 }] },
      { dayOfWeek: 4, exercises: [{ name: 'Тяга', targetSets: [{ reps: 5 }] }] },
    ];
    expect(planActiveWeekdays(days)).toEqual([0, 4]);
  });
});
