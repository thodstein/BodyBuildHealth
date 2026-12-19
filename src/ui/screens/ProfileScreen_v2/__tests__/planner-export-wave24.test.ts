/**
 * planner-export-wave24.test.ts — расширение ICS:
 *  • COUNT/UNTIL повтора хранятся в модели и переживают round-trip (COUNT приоритетнее);
 *  • LOCATION (место) пишется/читается, PRIORITY внешних событий маппится;
 *  • TZID/часовой пояс: задача с timeZone экспортируется DTSTART;TZID=…,
 *    X-WR-TIMEZONE в календаре, импорт сохраняет пояс и локальное время;
 *  • VTODO импортируется как задача (DUE, STATUS:COMPLETED, PERCENT-COMPLETE, LOCATION);
 *  • старые файлы без новых полей читаются как раньше.
 */
import { describe, expect, it } from 'vitest';
import { buildPlannerIcs, parsePlannerIcs } from '../planner-export';
import {
  addCoachTask,
  emptyCoachPlanner,
  normalizeCoachRepeatCount,
  normalizeCoachRepeatUntil,
  normalizeCoachTaskTimeZone,
  type CoachPlannerStore,
} from '../../../../engines/coach/coach-planner.engine';

const STAMP = new Date('2026-12-20T00:00:00.000Z');

function storeOf(task: Parameters<typeof addCoachTask>[1], id = 't1'): CoachPlannerStore {
  return addCoachTask(emptyCoachPlanner(), task, { id, now: '2026-12-20T00:00:00.000Z' }).store;
}

describe('planner-export wave24 — COUNT/UNTIL/LOCATION/TZID/VTODO', () => {
  it('COUNT и LOCATION: экспортируются стандартными свойствами и возвращаются при импорте', () => {
    const s = storeOf({
      title: 'Серия с местом',
      date: '2026-12-21',
      time: '09:00',
      repeat: 'daily',
      repeatCount: 3,
      location: 'Зал, ул. Ленина 1',
    });
    const raw = buildPlannerIcs(s, STAMP);
    expect(raw).toContain('RRULE:FREQ=DAILY;COUNT=3');
    // Запятая в LOCATION экранируется по RFC 5545; при импорте возвращается как есть.
    expect(raw).toContain('LOCATION:Зал\\, ул. Ленина 1');
    expect(raw).toContain('X-BBH-REPEAT-COUNT:3');
    expect(raw).toContain('X-WR-TIMEZONE:');

    const parsed = parsePlannerIcs(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.items[0]).toMatchObject({
      id: 't1',
      repeat: 'daily',
      repeatCount: 3,
      location: 'Зал, ул. Ленина 1',
    });
  });

  it('UNTIL: all-day дата и время; при COUNT+UNTIL экспортируется только COUNT', () => {
    const allDay = storeOf({ title: 'До даты', date: '2026-12-21', repeat: 'daily', repeatUntil: '2027-01-15' }, 'u1');
    const rawAll = buildPlannerIcs(allDay, STAMP);
    expect(rawAll).toContain('RRULE:FREQ=DAILY;UNTIL=20270115');
    const parsedAll = parsePlannerIcs(rawAll);
    expect(parsedAll.ok).toBe(true);
    if (parsedAll.ok) expect(parsedAll.items[0]).toMatchObject({ repeatUntil: '2027-01-15' });

    const timed = storeOf(
      { title: 'До времени', date: '2026-12-21', time: '10:00', repeat: 'weekly', repeatUntil: '2027-02-01' },
      'u2',
    );
    const rawTimed = buildPlannerIcs(timed, STAMP);
    expect(rawTimed).toContain('UNTIL=20270201T235900');
    const parsedTimed = parsePlannerIcs(rawTimed);
    // Свой X-BBH-REPEAT-UNTIL хранит исходное значение модели (дата без времени).
    if (parsedTimed.ok) expect(parsedTimed.items[0]).toMatchObject({ repeatUntil: '2027-02-01' });
    // Внешний ICS с UNTIL без X-BBH читает дату+время.
    const extUntil = parsePlannerIcs(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:ext-until',
        'DTSTART:20261221T100000',
        'SUMMARY:Внешний UNTIL',
        'RRULE:FREQ=WEEKLY;UNTIL=20270201T235900',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    );
    if (extUntil.ok) expect(extUntil.items[0]).toMatchObject({ repeatUntil: '2027-02-01T23:59' });

    const both = storeOf(
      {
        title: 'Оба',
        date: '2026-12-21',
        repeat: 'daily',
        repeatCount: 5,
        repeatUntil: '2027-01-15',
      },
      'u3',
    );
    const rawBoth = buildPlannerIcs(both, STAMP);
    expect(rawBoth).toContain('RRULE:FREQ=DAILY;COUNT=5');
    expect(rawBoth).not.toMatch(/RRULE:[^\r\n]*UNTIL=/);
  });

  it('TZID: задача с timeZone экспортируется в своём поясе и возвращает тот же момент/пояс', () => {
    const s = storeOf(
      {
        title: 'Созвон',
        date: '2026-12-21',
        time: '18:30',
        timeZone: 'Europe/Moscow',
        repeat: 'weekly',
        repeatUntil: '2027-01-31',
      },
      'tz1',
    );
    const raw = buildPlannerIcs(s, STAMP);
    expect(raw).toMatch(/DTSTART;TZID=Europe\/Moscow:\d{8}T\d{6}/);
    expect(raw).toContain('X-BBH-TZID:Europe/Moscow');
    // UNTIL при TZID обязан быть UTC (заканчивается на Z).
    expect(raw).toMatch(/RRULE:FREQ=WEEKLY;UNTIL=\d{8}T\d{6}Z/);

    const parsed = parsePlannerIcs(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.items[0]).toMatchObject({
      id: 'tz1',
      time: '18:30',
      timeZone: 'Europe/Moscow',
      repeat: 'weekly',
      repeatUntil: '2027-01-31',
    });
  });

  it('внешний VEVENT: LOCATION и PRIORITY маппятся, TZID сохраняется в timeZone', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:ext-new-1',
      'DTSTART;TZID=Europe/Moscow:20261221T183000',
      'SUMMARY:Встреча',
      'LOCATION:Офис\\, 2 этаж',
      'PRIORITY:2',
      'RRULE:FREQ=MONTHLY;COUNT=6',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.items[0]).toMatchObject({
      title: 'Встреча',
      priority: 'high',
      location: 'Офис, 2 этаж',
      repeat: 'monthly',
      repeatCount: 6,
      timeZone: 'Europe/Moscow',
    });
  });

  it('VTODO импортируется как задача: DUE, STATUS:COMPLETED, PERCENT-COMPLETE, LOCATION, RRULE', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VTODO',
      'UID:todo-42',
      'SUMMARY:Сдать анализы',
      'DUE;VALUE=DATE:20270110',
      'STATUS:COMPLETED',
      'PERCENT-COMPLETE:100',
      'PRIORITY:1',
      'LOCATION:Лаборатория',
      'DESCRIPTION:Натощак\\nПаспорт',
      'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4',
      'END:VTODO',
      'BEGIN:VTODO',
      'UID:todo-open',
      'SUMMARY:Позвонить',
      'DUE:20270111T090000Z',
      'STATUS:NEEDS-ACTION',
      'END:VTODO',
      'END:VCALENDAR',
    ].join('\r\n');
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    // Внешние UID получают префикс ics_ (как и у внешних VEVENT).
    expect(byId['ics_todo-42']).toMatchObject({
      title: 'Сдать анализы',
      date: '2027-01-10',
      time: null,
      done: true,
      priority: 'high',
      location: 'Лаборатория',
      note: 'Натощак\nПаспорт',
      repeat: 'weekdays',
      repeatDays: [0, 2],
      repeatCount: 4,
    });
    expect(byId['ics_todo-open']).toBeTruthy();
    expect(byId['ics_todo-open'].title).toBe('Позвонить');
    expect(byId['ics_todo-open'].time).toMatch(/^\d{2}:\d{2}$/);
    expect(byId['ics_todo-open'].done).toBe(false);
  });

  it('нормализаторы новых полей: невалидные значения отбрасываются', () => {
    expect(normalizeCoachRepeatCount(0)).toBeUndefined();
    expect(normalizeCoachRepeatCount(3.5)).toBeUndefined();
    expect(normalizeCoachRepeatCount(1000)).toBeUndefined();
    expect(normalizeCoachRepeatCount(10)).toBe(10);
    expect(normalizeCoachRepeatUntil('2026-02-31')).toBeUndefined();
    expect(normalizeCoachRepeatUntil('2027-01-15')).toBe('2027-01-15');
    expect(normalizeCoachRepeatUntil('2027-01-15T09:30')).toBe('2027-01-15T09:30');
    expect(normalizeCoachRepeatUntil('2027-01-15T25:00')).toBeUndefined();
    expect(normalizeCoachTaskTimeZone('Mars/Olympus')).toBeUndefined();
    expect(normalizeCoachTaskTimeZone('Europe/Moscow')).toBe('Europe/Moscow');
  });

  it('старый экспорт без новых полей читается как раньше', () => {
    const s = storeOf({ title: 'Старая', date: '2026-12-21', time: '08:00', repeat: 'daily' }, 'old1');
    const parsed = parsePlannerIcs(buildPlannerIcs(s, STAMP));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.items[0]).toMatchObject({ id: 'old1', repeat: 'daily' });
    expect(parsed.items[0].location).toBeUndefined();
    expect(parsed.items[0].repeatCount).toBeUndefined();
    expect(parsed.items[0].timeZone).toBeUndefined();
  });
});
