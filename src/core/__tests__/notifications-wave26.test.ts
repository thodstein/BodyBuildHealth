/**
 * notifications-wave26.test.ts — планировщик разовых напоминаний, волна 26:
 *  • несколько времён заметки (`remindTimes` + `remindTime` → глобальное noteTime):
 *    по кандидату на каждое время, snooze-ключ на время, слияние одинаковых
 *    моментов, прежний ключ `note:<id>:<atMs>` у обычной заметки;
 *  • повторяющиеся заметки (`repeat`): срабатывания в пределах горизонта 60 дней
 *    (потолок 30), ключ `note:<id>:<occDue>:<atMs>`, snooze/тихие часы/лимит,
 *    прошедшее сегодня время не воскрешается.
 */
import { describe, expect, it } from 'vitest';
import { noteSnoozeKey, planDueNotifications, planDueNotificationsInfo, type PlanDueOptions } from '../notifications';

const local = (y: number, mo: number, d: number, h: number, mi: number): number =>
  new Date(y, mo, d, h, mi, 0, 0).getTime();

describe('заметки: несколько напоминаний', () => {
  const now = local(2026, 11, 15, 10, 0); // 15 декабря 2026, 10:00

  it('по кандидату на каждое валидное время, сортировка и прежний ключ note:<id>:<atMs>', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [
        {
          id: 'n1',
          title: 'Три времени',
          dueAt: '2026-12-16',
          remindTime: '14:00',
          remindTimes: ['20:00', '09:00', '14:00'],
        },
      ],
    });
    expect(out.map((x) => x.atMs)).toEqual([
      local(2026, 11, 16, 9, 0),
      local(2026, 11, 16, 14, 0),
      local(2026, 11, 16, 20, 0),
    ]);
    for (const item of out) {
      expect(item.source).toBe('note');
      expect(item.key).toBe(`note:n1:${item.atMs}`);
      expect(item.key).not.toContain('2026-12-16');
    }
  });

  it('без валидных времён — глобальное noteTime; битые значения игнорируются', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '08:15',
      notes: [
        { id: 'bad', title: 'Битые', dueAt: '2026-12-16', remindTime: '99:99', remindTimes: ['25:00', 'abc'] },
        { id: 'own', title: 'Своё', dueAt: '2026-12-16', remindTimes: ['bad', '07:05'] },
      ],
    });
    expect(out.find((x) => x.key.startsWith('note:bad:'))?.atMs).toBe(local(2026, 11, 16, 8, 15));
    expect(out.find((x) => x.key.startsWith('note:own:'))?.atMs).toBe(local(2026, 11, 16, 7, 5));
    expect(out).toHaveLength(2);
  });

  it('snooze применяется к своему времени: одно время переносится, второе остаётся', () => {
    const until = local(2026, 11, 16, 11, 0);
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Два', dueAt: '2026-12-16', remindTimes: ['09:00', '14:00'] }],
      snooze: { [noteSnoozeKey('n1', '2026-12-16', '09:00')]: until },
    });
    expect(out.map((x) => x.atMs)).toEqual([until, local(2026, 11, 16, 14, 0)]);
    expect(out[0].key).toBe(`note:n1:${until}`);
  });

  it('слившиеся в один момент времена (тихие часы) не дублируют уведомление', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
      notes: [{ id: 'n1', title: 'Ночные', dueAt: '2026-12-16', remindTimes: ['23:00', '23:30'] }],
    });
    expect(out).toHaveLength(1);
    expect(out[0].atMs).toBe(local(2026, 11, 17, 8, 0));
    expect(out[0].key).toBe(`note:n1:${out[0].atMs}`);
  });
});

describe('повторяющиеся заметки в планировщике', () => {
  const now = local(2026, 11, 15, 10, 0); // 15 декабря 2026, 10:00

  it('weekly: срабатывания в окне горизонта, ключ с датой срабатывания', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Отчёт', dueAt: '2026-12-10', repeat: 'weekly', remindTime: '09:00' }],
    });
    expect(out).toHaveLength(9);
    expect(out[0].atMs).toBe(local(2026, 11, 17, 9, 0));
    expect(out[0].key).toBe(`note:n1:2026-12-17:${out[0].atMs}`);
    expect(out[out.length - 1].atMs).toBe(local(2027, 1, 11, 9, 0));
    expect(out[out.length - 1].key).toBe(`note:n1:2027-02-11:${out[out.length - 1].atMs}`);
    for (const item of out) {
      expect(item.key).toMatch(/^note:n1:\d{4}-\d{2}-\d{2}:\d+$/);
    }
  });

  it('daily: прошедшее сегодня время не воскрешается, потолок 30 срабатываний', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Каждый день', dueAt: '2026-12-10', repeat: 'daily', remindTime: '09:00' }],
    });
    expect(out).toHaveLength(29);
    expect(out[0].atMs).toBe(local(2026, 11, 16, 9, 0));
    expect(out[0].key.startsWith('note:n1:2026-12-16:')).toBe(true);
    expect(out.some((x) => x.key.startsWith('note:n1:2026-12-15:'))).toBe(false);
  });

  it('тихие часы и snooze применяются к каждому срабатыванию, лимит честный', () => {
    const until = local(2026, 11, 17, 11, 0);
    const base: PlanDueOptions = {
      now,
      notesEnabled: true,
      tasksEnabled: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
      notes: [{ id: 'n1', title: 'Недельное', dueAt: '2026-12-10', repeat: 'weekly', remindTime: '09:00' }],
      snooze: { [noteSnoozeKey('n1', '2026-12-17', '09:00')]: until },
    };
    const info = planDueNotificationsInfo({ ...base, limit: 2 });
    expect(info.total).toBe(9);
    expect(info.planned).toHaveLength(2);
    expect(info.truncated).toBe(7);
    expect(info.planned[0].atMs).toBe(until);
    expect(info.planned[0].key).toBe(`note:n1:2026-12-17:${until}`);
    expect(info.planned[1].atMs).toBe(local(2026, 11, 24, 9, 0));

    // Время 23:00 в тихих 22–08 переносится на 08:00 следующего дня.
    const quietOut = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
      notes: [{ id: 'n2', title: 'Ночь', dueAt: '2026-12-10', repeat: 'weekly', remindTime: '23:00' }],
    });
    expect(quietOut[0].atMs).toBe(local(2026, 11, 18, 8, 0));
    expect(quietOut[0].key).toBe(`note:n2:2026-12-17:${quietOut[0].atMs}`);
  });

  it('monthly: конец месяца сохраняется, якорь в прошлом стартует с ближайшего месяца', () => {
    const febNow = local(2026, 1, 1, 0, 0); // 1 февраля 2026 00:00 (месяц 1 = февраль)
    const out = planDueNotifications({
      now: febNow,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Месяц', dueAt: '2026-01-31', repeat: 'monthly', remindTime: '09:00' }],
    });
    expect(out.map((x) => x.key.split(':')[2])).toEqual(['2026-02-28', '2026-03-31']);
    expect(out[0].atMs).toBe(local(2026, 1, 28, 9, 0));
  });

  it('обычная заметка без repeat сохраняет прежний ключ и поведение', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Разово', dueAt: '2026-12-16', remindTime: '09:52' }],
    });
    expect(out).toHaveLength(1);
    expect(out[0].atMs).toBe(local(2026, 11, 16, 9, 52));
    expect(out[0].key).toBe(`note:n1:${out[0].atMs}`);
  });
});
