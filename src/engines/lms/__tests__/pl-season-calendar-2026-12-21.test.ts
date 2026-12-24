/**
 * pl-season-calendar-2026-12-21.test.ts — календарь сезона по датам стартов (P1-2):
 * дата первична, таперы канонические, недели = неделя последнего старта (+пост).
 */
import { describe, expect, it } from 'vitest';
import { synthesizePLSeasonCalendar, type PLSeasonCalendarInput } from '../pl-season-calendar.engine';

const PM = { Присед: 150, 'Жим лежа': 110, 'Жи́м лёжа': 110, 'Становая тяга': 180 };

function base(): PLSeasonCalendarInput {
  return {
    goal: 'strength',
    level: 'KMS-MS',
    direction: 'powerlifting',
    daysPerWeek: 3,
    pmMap: { Присед: 150, 'Жим лежа': 110, 'Становая тяга': 180 },
    mode: 'auto' as const,
    meets: [
      { id: 'm1', name: 'Кубок', weeksToStart: 10, taperWeeks: 2 },
      { id: 'm2', name: 'Чемпионат', weeksToStart: 22, taperWeeks: 2, postMeet: false },
    ],
  };
}

describe('synthesizePLSeasonCalendar', () => {
  it('два старта: 10 и 22 нед → 22 нед, каждый со своим тапером и стартом', () => {
    const res = synthesizePLSeasonCalendar(base());
    expect(res.ok).toBe(true);
    expect(res.output).toBeTruthy();
    expect(res.totalWeeks).toBe(22);
    expect(res.output!.weeks.length).toBe(22);
    expect(res.segments.length).toBe(2);
    expect(res.segments[0]).toMatchObject({ meetId: 'm1', meetWeek: 10, trainingWeeks: 7, taperWeeks: 2 });
    expect(res.segments[1]).toMatchObject({ meetId: 'm2', meetWeek: 22, trainingWeeks: 9, taperWeeks: 2 });
    expect(res.output!.weeks[9].meetWeek).toBe(true);
    expect(res.output!.weeks[21].meetWeek).toBe(true);
    expect(res.output!.synthProvenance?.weeks.length).toBe(22);
    expect(res.output!.synthProvenance?.weeks.filter((w) => w.kind === 'meet').length).toBe(2);
    expect(res.output!.synthProvenance?.weeks.filter((w) => w.kind === 'taper').length).toBe(4);
    expect(res.output!.synthProvenance!.blocks.length).toBeGreaterThanOrEqual(2);
    expect(res.output!.template.meta.title).toContain('Сезон: синтез');
    expect(res.rationale).toContain('дата старта первична');
  });

  it('пропущенные недели сдвигают все старты и дают предупреждение', () => {
    const input = base();
    input.skippedWeeks = 2;
    const res = synthesizePLSeasonCalendar(input);
    expect(res.ok).toBe(true);
    expect(res.totalWeeks).toBe(20);
    expect(res.segments[0]).toMatchObject({ meetWeek: 8, trainingWeeks: 5 });
    expect(res.warnings.join(' ')).toContain('Пропущено 2 нед');
    expect(res.output?.synthProvenance?.warnings.join(' ')).toContain('Пропущено 2 нед');
  });

  it('некорректные недели стартов предупреждаются, mockMeet попадает в сводный провенанс', () => {
    const input = base();
    input.meets = [
      { id: 'm1', name: 'Кубок', weeksToStart: 10, taperWeeks: 2, mockMeet: true },
      { id: 'bad', name: 'Ноль', weeksToStart: 0 },
    ];
    const res = synthesizePLSeasonCalendar(input);
    expect(res.ok).toBe(true);
    expect(res.warnings.join(' ')).toContain('bad(0)');
    expect(res.output?.synthProvenance?.mockMeet).toBe(true);
    expect(res.output?.weeks.some((w) => w.mockMeet)).toBe(true);
  });

  it('пост-неделя после первого старта сдвигает границу второго, общая длина учитывает пост', () => {
    const input = base();
    input.meets = [
      { id: 'm1', name: 'Кубок', weeksToStart: 10, taperWeeks: 2, postMeet: true },
      { id: 'm2', name: 'Чемпионат', weeksToStart: 23, taperWeeks: 2 },
    ];
    const res = synthesizePLSeasonCalendar(input);
    expect(res.ok).toBe(true);
    expect(res.segments[0]).toMatchObject({ startWeek: 1, endWeek: 11, trainingWeeks: 7, postMeet: true });
    expect(res.segments[1]).toMatchObject({ startWeek: 12, meetWeek: 23, trainingWeeks: 9 });
    expect(res.totalWeeks).toBe(23);
    expect(res.output!.weeks[10].postMeet).toBe(true);
    expect(res.output!.weeks[22].meetWeek).toBe(true);
  });

  it('слишком близкий второй старт: честный blocked с причиной, без подмены', () => {
    const input = base();
    input.meets = [
      { id: 'm1', name: 'Кубок', weeksToStart: 10, taperWeeks: 2 },
      { id: 'm2', name: 'Чемпионат', weeksToStart: 12, taperWeeks: 2 },
    ];
    const res = synthesizePLSeasonCalendar(input);
    expect(res.ok).toBe(false);
    expect(res.blocked).toBe(true);
    expect(res.output).toBeUndefined();
    expect(res.reasons[0]).toContain('не остаётся тренировочных недель');
  });

  it('дубли стартов на одной неделе и пустой список → blocked', () => {
    const dup = base();
    dup.meets = [
      { id: 'a', name: 'A', weeksToStart: 10 },
      { id: 'b', name: 'B', weeksToStart: 10 },
    ];
    expect(synthesizePLSeasonCalendar(dup).reasons[0]).toContain('два старта на одной неделе');
    const empty = base();
    empty.meets = [];
    expect(synthesizePLSeasonCalendar(empty).reasons[0]).toContain('нет стартов');
  });
});
