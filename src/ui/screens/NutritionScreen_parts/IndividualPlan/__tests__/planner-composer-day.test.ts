/**
 * planner-composer-day.test.ts — button-audit: компоновщик должен показывать и править ОДИН день.
 * Регрессия, которую ловим: `dayIdx` считался отдельно от рендеримого дня, и в 3/7-дневном виде
 * правки уходили в week/three-копию, а на экране оставался прежний `dayPlan`.
 */
import { describe, it, expect } from 'vitest';
import { resolveComposerDay } from '../planner-composer-day';

const d = (tag: string) => ({ meals: [{ label: tag, items: [] }], tag });
const threeDay = { days: [d('three-0'), d('three-1'), d('three-2')] };
const week = { days: [d('week-0'), d('week-1'), d('week-2'), d('week-3'), d('week-4'), d('week-5'), d('week-6')] };

describe('resolveComposerDay: пара «день ⇄ dayIdx» (конвенция _resolvePlanDay)', () => {
  it('1 день → dayPlan и dayIdx 0', () => {
    const r = resolveComposerDay({
      planDays: 1,
      selectedDayIndex: 0,
      dayPlan: d('day'),
      threeDayPlan: threeDay,
      weekPlan: week,
    });
    expect(r.kind).toBe('day');
    expect(r.dayIdx).toBe(0);
    expect(r.day.tag).toBe('day');
  });

  it('3 дня → threeDayPlan.days[idx] и dayIdx idx+1', () => {
    const r = resolveComposerDay({
      planDays: 3,
      selectedDayIndex: 1,
      dayPlan: d('day'),
      threeDayPlan: threeDay,
      weekPlan: week,
    });
    expect(r.kind).toBe('three');
    expect(r.dayIdx).toBe(2);
    expect(r.day.tag).toBe('three-1');
    // dayIdx 2 в конвенции контекста резолвится в threeDayPlan.days[1] — та же пара
    expect(threeDay.days[r.dayIdx - 1]).toBe(r.day);
  });

  it('7 дней → weekPlan.days[idx] и dayIdx idx+7', () => {
    const r = resolveComposerDay({
      planDays: 7,
      selectedDayIndex: 3,
      dayPlan: d('day'),
      threeDayPlan: threeDay,
      weekPlan: week,
    });
    expect(r.kind).toBe('week');
    expect(r.dayIdx).toBe(10);
    expect(r.day.tag).toBe('week-3');
    expect(week.days[r.dayIdx - 7]).toBe(r.day);
  });

  it('7 дней без недельного плана → фолбэк на dayPlan с dayIdx 0 (не «чужой» день)', () => {
    const r = resolveComposerDay({ planDays: 7, selectedDayIndex: 3, dayPlan: d('day') });
    expect(r.kind).toBe('day');
    expect(r.dayIdx).toBe(0);
    expect(r.day.tag).toBe('day');
  });

  it('3 дня без threeDayPlan → берём недельный день и его день-индекс (без рассинхрона)', () => {
    const r = resolveComposerDay({ planDays: 3, selectedDayIndex: 2, dayPlan: d('day'), weekPlan: week });
    expect(r.kind).toBe('week');
    expect(r.dayIdx).toBe(9);
    expect(r.day.tag).toBe('week-2');
  });

  it('dayIdx всегда неотрицательный и целый (мусорный selectedDayIndex не ломает пару)', () => {
    const r = resolveComposerDay({ planDays: 7, selectedDayIndex: -5, dayPlan: d('day'), weekPlan: week });
    expect(r.dayIdx).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(r.dayIdx)).toBe(true);
    expect(r.day.tag).toBe('week-0');
  });
});
