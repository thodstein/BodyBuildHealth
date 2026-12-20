/**
 * med-schedule-calendar-support.test.tsx — трек «БАД» календаря уколы/БАД/тренировки
 * читает основной дневник поддержки he_support_diary (дни с принятым веществом),
 * а не только legacy-ключи he_supplement_diary / he_pharma_diary.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildDayStatus, buildWeekMatrix } from '../MedScheduleCalendar';

describe('MedScheduleCalendar + he_support_diary', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('день с принятым веществом из he_support_diary считается БАД-днём', () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        { date: '2026-12-21', substances: { creatine: { taken: true } } },
        { date: '2026-12-20', substances: { creatine: { taken: false } } },
        { date: '2026-12-19', substances: {}, notes: 'только заметка' },
      ]),
    );
    expect(buildDayStatus('2026-12-21').supps).toBe(1);
    expect(buildDayStatus('2026-12-20').supps).toBe(0);
    expect(buildDayStatus('2026-12-19').supps).toBe(0);
  });

  it('недельная матрица ставит точку в день приёма и не падает на мусоре', () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify(['scalar', null, { date: '2026-12-21', substances: { a: { taken: true } } }]),
    );
    const m = buildWeekMatrix('2026-12-21');
    const row = m.rows.find((r) => r.key === 'supps')!;
    expect(row.cells[0]).toBe(true);
    expect(row.cells[1]).toBe(false);
  });

  it('legacy-ключи всё ещё учитываются', () => {
    localStorage.setItem('he_pharma_diary', JSON.stringify([{ date: '2026-12-21', substance: 'x' }]));
    expect(buildDayStatus('2026-12-21').supps).toBe(1);
  });

  it('F-03: день с принятым слотом дозы (doses) тоже считается БАД-днём', () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        {
          date: '2026-12-21',
          substances: { a: { taken: false, doses: [{ slot: 'morning', taken: true }] } },
        },
      ]),
    );
    expect(buildDayStatus('2026-12-21').supps).toBe(1);
  });
});
