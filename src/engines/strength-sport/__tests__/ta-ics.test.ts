import { describe, it, expect } from 'vitest';
import { buildTAIcs } from '../strength-sport-ta-ics.engine';
import { buildTASpecBlock } from '../strength-sport-ta-spec-block.engine';
import { buildStrengthIcs, sessionDateIso } from '../strength-sport-export';

describe('TA ICS E15', () => {
  it('пустой спец → null', () => {
    expect(buildTAIcs(null)).toBeNull();
    expect(buildTAIcs({ weeks: [] } as any)).toBeNull();
  });
  it('6 недель → 6 VEVENT + экранирование', () => {
    const spec = buildTASpecBlock({ weakPoints: ['snatch_mid', 'jerk_dip'], weeks: 6 });
    const ics = buildTAIcs(spec, { startDate: '2026-09-07' });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics?.split('BEGIN:VEVENT').length).toBe(7);
    expect(ics).toContain('DTSTART;VALUE=DATE:20260907');
    expect(ics).toContain('snatch_mid');
  });
  it('мусорная дата → сегодня, без throw', () => {
    const spec = buildTASpecBlock({ weakPoints: ['snatch_mid'], weeks: 4 });
    const ics = buildTAIcs(spec, { startDate: 'nope' });
    expect(ics).toContain('BEGIN:VEVENT');
  });
  it('несуществующая дата (2026-02-31) отклоняется → неделя от now, без переноса на март', () => {
    const spec = buildTASpecBlock({ weakPoints: ['snatch_mid'], weeks: 4 });
    const now = new Date(2026, 11, 18, 12, 0, 0);
    const ics = buildTAIcs(spec, { startDate: '2026-02-31', now })!;
    // 2026-12-18 — пятница, понедельник недели — 2026-12-14.
    expect(ics).toContain('DTSTART;VALUE=DATE:20261214');
    expect(ics).not.toContain('DTSTART;VALUE=DATE:20260302');
    expect(ics).toContain('BEGIN:VEVENT');
  });
  it('валидная startDate по-прежнему задаёт неделю 1', () => {
    const spec = buildTASpecBlock({ weakPoints: ['snatch_mid'], weeks: 4 });
    const ics = buildTAIcs(spec, { startDate: '2026-09-07', now: new Date(2026, 11, 18, 12, 0, 0) })!;
    expect(ics).toContain('DTSTART;VALUE=DATE:20260907');
  });
  it('DTSTAMP в UTC Z, дата от w.week - 1 (не индекса массива)', () => {
    const spec: any = {
      weakPoints: ['snatch_mid'],
      weeks: [
        { week: 3, targetSets: { snatch: 3 }, note: 'a' },
        { week: 5, targetSets: { jerk: 2 }, note: 'b' },
      ],
    };
    const ics = buildTAIcs(spec, { startDate: '2026-09-07', now: new Date('2026-12-18T01:02:03.000Z') })!;
    expect(ics).toContain('DTSTAMP:20261218T010203Z');
    // 2026-09-07 — понедельник; неделя 3 → +14д = 2026-09-21, неделя 5 → +28д = 2026-10-05.
    expect(ics).toContain('DTSTART;VALUE=DATE:20260921');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261005');
  });
});

describe('Strength plan ICS', () => {
  const mkPlan = (): any => ({
    id: 'ics-plan',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test',
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 2,
      workMax: { snatch: 80 },
      startDate: '2026-12-07',
    },
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        taper: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day;x,y',
            character: 'тяж',
            date: '2026-12-07',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок; A,B\\C\nD',
                sets: 3,
                reps: '3',
                weight: 80,
                workSets: [{ reps: 3, rir: 2, weight: 80 }],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'accumulation',
        taper: false,
        sessions: [
          {
            day: 1,
            week: 2,
            sessionTag: 'snatch_day',
            character: 'тяж',
            date: '2026-12-14',
            exercises: [],
          },
        ],
      },
    ],
  });

  it('DTSTAMP в UTC Z, RFC-5545 экранирование SUMMARY/DESCRIPTION, UID сохранён', () => {
    const ics = buildStrengthIcs(mkPlan(), undefined, new Date('2026-12-18T01:02:03.000Z'));
    expect(ics).toContain('DTSTAMP:20261218T010203Z');
    expect(ics).toContain('UID:ss-ics-plan-1-1@bbhealth');
    expect(ics).toContain('UID:ss-ics-plan-2-1@bbhealth');
    expect(ics).toContain('SUMMARY:weightlifting Н1 snatch_day\\;x\\,y (тяж)');
    expect(ics).toContain('DESCRIPTION:Рывок\\; A\\,B\\\\C\\nD 3x3 80кг');
    expect(ics).not.toContain('Рывок; A,B\\C\nD');
  });

  it('sessionDateIso: валидный startDateOverride пересчитывает дату даже при sess.date; ICS сдвигается', () => {
    const p = mkPlan();
    const wk = p.weeksData[0];
    const sess = wk.sessions[0];
    expect(sessionDateIso(p, wk, sess)).toBe('2026-12-07');
    expect(sessionDateIso(p, wk, sess, '2027-01-04')).toBe('2027-01-04');
    const ics = buildStrengthIcs(p, '2027-01-04', new Date('2026-12-18T01:02:03.000Z'));
    expect(ics).toContain('DTSTART:20270104T090000');
    expect(ics).not.toContain('DTSTART:20261207T090000');
  });
});
