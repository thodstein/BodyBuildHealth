/**
 * widget-calendar-agenda.test.ts — календарь виджета на полном collectAgenda:
 * привычки/взвешивание/еда и другие источники попадают в снапшот, учитываются
 * включённые источники и правки времени событий, тренировки не дублируются.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectCalendar } from '../widget-sync';
import { localIsoDate } from '../../../core/local-date';
import { writeAgendaSourcesChecked, writeAgendaTimeOverrideChecked } from '../../../engines/coach/coach-agenda.engine';

const today = () => localIsoDate();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('collectCalendar — единая агенда (collectAgenda)', () => {
  it('привычки из he_habits попадают в календарь как события supp и отражают факт', () => {
    const iso = today();
    localStorage.setItem(
      'he_habits',
      JSON.stringify([
        {
          id: 'water',
          name: 'Вода 3л+',
          category: 'nutrition',
          target: '3 литра',
          completions: [],
          streak: 0,
          bestStreak: 0,
          completionRate: 0,
        },
      ]),
    );
    const cal = collectCalendar();
    const ev = cal.items.find((i) => i.id === `agenda:habits:${iso}:water`);
    expect(ev).toBeTruthy();
    expect(ev).toMatchObject({ date: iso, kind: 'supp', done: false });
    expect(ev!.title).toContain('Вода 3л+');
    expect(ev!.title).toContain('3 литра');

    localStorage.setItem(
      'he_habits',
      JSON.stringify([
        {
          id: 'water',
          name: 'Вода 3л+',
          category: 'nutrition',
          target: '3 литра',
          completions: [{ date: iso, done: true, notes: '' }],
          streak: 1,
          bestStreak: 1,
          completionRate: 100,
        },
      ]),
    );
    const done = collectCalendar().items.find((i) => i.id === `agenda:habits:${iso}:water`);
    expect(done?.done).toBe(true);
  });

  it('правка времени события из планёра применяется в календаре виджета', () => {
    const iso = today();
    localStorage.setItem(
      'he_habits',
      JSON.stringify([
        {
          id: 'steps',
          name: '8000 шагов',
          category: 'health',
          target: '8000',
          completions: [],
          streak: 0,
          bestStreak: 0,
          completionRate: 0,
        },
      ]),
    );
    const id = `agenda:habits:${iso}:steps`;
    const res = writeAgendaTimeOverrideChecked(localStorage, id, '19:45');
    expect(res.ok).toBe(true);
    const ev = collectCalendar().items.find((i) => i.id === id);
    expect(ev?.time).toBe('19:45');
  });

  it('выключенный источник (habits) не попадает в календарь', () => {
    const iso = today();
    localStorage.setItem(
      'he_habits',
      JSON.stringify([{ id: 'water', name: 'Вода 3л+', category: 'nutrition', target: '3 литра', completions: [] }]),
    );
    expect(collectCalendar().items.some((i) => i.id.startsWith(`agenda:habits:${iso}`))).toBe(true);
    const res = writeAgendaSourcesChecked(localStorage, ['training']);
    expect(res.ok).toBe(true);
    expect(collectCalendar().items.some((i) => i.id.startsWith(`agenda:habits:${iso}`))).toBe(false);
  });

  it('тренировки приходят из агенды без дублей старых tr:-событий', () => {
    const iso = today();
    const dow = (new Date(`${iso}T00:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          training: {
            daysPerWeek: 3,
            schedule: { enabled: true, scheduleType: 'weekly', weeklyDays: Array(7).fill(true) },
          },
        },
      }),
    );
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        startDate: '2026-01-05',
        days: [
          {
            label: 'День A',
            dayOfWeek: dow,
            exercises: [{ name: 'Жим', targetSets: [{ weight: 50, reps: 8, rir: 2 }] }],
          },
        ],
      }),
    );
    const cal = collectCalendar();
    const training = cal.items.filter((i) => i.kind === 'training');
    expect(training.some((i) => i.id.startsWith('agenda:training:'))).toBe(true);
    expect(training.some((i) => i.id.startsWith('tr:'))).toBe(false);
  });
});
