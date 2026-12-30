import { afterEach, describe, expect, it } from 'vitest';
import { icsUnfold } from '../../../../engines/ics-format';
import { createDiagCase, type DiagnosticCase } from '../diagnostic-studio-case';
import {
  DIAG_RETEST_ID_BASE,
  DIAG_RETEST_ID_SPAN,
  buildDiagRetestIcs,
  cancelDiagRetestReminders,
  diagReminderEventCount,
  diagReminderId,
  pendingRetestEvents,
  scheduleDiagRetestReminders,
} from '../diagnostic-studio-reminders';

const caseWithRetests = (): DiagnosticCase => ({
  ...createDiagCase('wl', new Date('2026-12-28T10:00:00.000Z')),
  retests: [
    { id: 'r1', factId: 'OHS', dueAt: '2027-01-10', conditions: 'утро, та же обувь' },
    {
      id: 'r2',
      factId: 'e1RM присед',
      dueAt: '2027-01-20T09:00:00.000Z',
      doneAt: '2027-01-02T09:00:00.000Z',
      delta: 2.5,
    },
    { id: 'r3', factId: 'без даты', dueAt: '' },
    { id: 'r4', factId: 'прошлое', dueAt: '2026-01-01' },
  ],
});

describe('diagnostic-studio-reminders: ретесты → уведомления и .ics', () => {
  it('pendingRetestEvents берёт только незакрытые с валидной датой; date-only → 09:00 локально', () => {
    const c = caseWithRetests();
    const now = new Date(2026, 11, 28, 12, 0).getTime();
    const events = pendingRetestEvents(c, now);
    expect(events.map((e) => e.retestId)).toEqual(['r1', 'r4']);

    const r1 = events[0];
    const due = new Date(r1.atMs);
    expect(due.getFullYear()).toBe(2027);
    expect(due.getMonth()).toBe(0);
    expect(due.getDate()).toBe(10);
    expect(due.getHours()).toBe(9);
    expect(due.getMinutes()).toBe(0);
    expect(r1.title).toContain('OHS');
    expect(r1.body).toContain('условия: утро, та же обувь');
    expect(diagReminderEventCount(c, now)).toBe(1);
    expect(diagReminderEventCount(c, new Date(2027, 0, 11).getTime())).toBe(0);
  });

  it('diagReminderId детерминирован и лежит в диапазоне студии', () => {
    const a = diagReminderId('case_1', 'r1');
    expect(diagReminderId('case_1', 'r1')).toBe(a);
    expect(a).toBeGreaterThanOrEqual(DIAG_RETEST_ID_BASE);
    expect(a).toBeLessThan(DIAG_RETEST_ID_BASE + DIAG_RETEST_ID_SPAN);
    expect(diagReminderId('case_1', 'r2')).not.toBe(a);
    expect(diagReminderId('case_2', 'r1')).not.toBe(a);
  });

  it('.ics: валидный VCALENDAR/VEVENT/VALARM, только незакрытые, экранирование и складывание строк', () => {
    const c = caseWithRetests();
    c.retests.push({
      id: 'r5',
      factId: 'тест, с запятой; и точкой с запятой',
      dueAt: '2027-02-01',
      conditions: 'очень длинное условие '.repeat(12),
    });
    const ics = buildDiagRetestIcs(c, new Date('2026-12-28T10:00:00.000Z'));

    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//BodyBuildHealth//Diagnostic Studio//');
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(3);
    expect(ics).toContain('DTSTART:');
    expect(ics).toContain('SUMMARY:Повторная проверка: OHS');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT0M');
    expect(ics).toContain('@bodybuildhealth.local');
    // Закрытый/битый ретест не попадает в календарь
    expect(ics).not.toContain('e1RM присед');
    expect(ics).not.toContain('без даты');
    // Экранирование спецсимволов ICS (после разворачивания складывания строк)
    expect(icsUnfold(ics)).toContain('тест\\, с запятой\\; и точкой с запятой');
    // Ни одна физическая строка не длиннее 75 октетов UTF-8 (складывание продолжений)
    const enc = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(enc.encode(line).length, `line too long: ${line.slice(0, 30)}`).toBeLessThanOrEqual(75);
    }
    // Календарь пустого кейса — валидный пустой VCALENDAR
    const emptyIcs = buildDiagRetestIcs(createDiagCase('bb'));
    expect(emptyIcs).toContain('BEGIN:VCALENDAR');
    expect(emptyIcs).not.toContain('BEGIN:VEVENT');
  });

  it('в web/jsdom локальные уведомления недоступны — честные счётчики, без исключений', async () => {
    const c = caseWithRetests();
    const now = new Date(2026, 11, 28, 12, 0).getTime();
    const res = await scheduleDiagRetestReminders(c, now);
    expect(res.scheduled).toBe(0);
    expect(res.supported).toBe(false);
    expect(res.failed + res.skipped).toBeGreaterThan(0);
    expect(res.skipped).toBeGreaterThanOrEqual(1);
    expect(await cancelDiagRetestReminders(c)).toBe(0);
  });
});

describe('diagnostic-studio-reminders: тихие часы', () => {
  const quiet22 = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
  const caseQuiet = (): DiagnosticCase => ({
    ...createDiagCase('bb', new Date('2026-12-28T10:00:00.000Z')),
    retests: [
      { id: 'r_day', factId: 'OHS', dueAt: '2027-01-10' }, // date-only → 09:00 локально
      { id: 'r_late', factId: 'Присед', dueAt: '2027-01-05T23:30:00' }, // локальное 23:30
    ],
  });
  const now = new Date(2026, 11, 28, 12, 0, 0).getTime();

  afterEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('дневное окно 08:00–10:00: date-only 09:00 → 10:00; вечерний 23:30 вне окна не меняется', () => {
    const events = pendingRetestEvents(caseQuiet(), now, 'ru', {
      quietEnabled: true,
      quietStart: '08:00',
      quietEnd: '10:00',
    });
    expect(events.find((e) => e.retestId === 'r_day')!.atMs).toBe(new Date(2027, 0, 10, 10, 0, 0).getTime());
    expect(events.find((e) => e.retestId === 'r_late')!.atMs).toBe(new Date(2027, 0, 5, 23, 30, 0).getTime());
  });

  it('ночное окно 22:00–08:00: ISO ...T23:30:00 → следующий день 08:00; date-only 09:00 без сдвига', () => {
    const events = pendingRetestEvents(caseQuiet(), now, 'ru', quiet22);
    expect(events.find((e) => e.retestId === 'r_late')!.atMs).toBe(new Date(2027, 0, 6, 8, 0, 0).getTime());
    expect(events.find((e) => e.retestId === 'r_day')!.atMs).toBe(new Date(2027, 0, 10, 9, 0, 0).getTime());
  });

  it('тихие часы выключены (null/чистый localStorage) → времена как раньше', () => {
    const c = caseQuiet();
    const raw = pendingRetestEvents(c, now, 'ru', null);
    expect(raw.find((e) => e.retestId === 'r_late')!.atMs).toBe(new Date(2027, 0, 5, 23, 30, 0).getTime());
    expect(raw.find((e) => e.retestId === 'r_day')!.atMs).toBe(new Date(2027, 0, 10, 9, 0, 0).getTime());
    expect(pendingRetestEvents(c, now)).toEqual(raw);
  });

  it('тихие часы из localStorage: ICS DTSTART отражает сдвинутое время', () => {
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({ quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' }),
    );
    const ics = buildDiagRetestIcs(caseQuiet(), new Date(now), 'ru');
    const pad = (n: number) => String(n).padStart(2, '0');
    const utc = (d: Date) =>
      `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(
        d.getUTCMinutes(),
      )}${pad(d.getUTCSeconds())}Z`;
    expect(ics).toContain(`DTSTART:${utc(new Date(2027, 0, 6, 8, 0, 0))}`);
    // Ночной слот 23:30 больше не стоит на 23:30.
    expect(ics).not.toContain(`DTSTART:${utc(new Date(2027, 0, 5, 23, 30, 0))}`);
  });

  it('scheduleDiagRetestReminders: сдвинутый в будущее слот не пропускается (skipped 0)', async () => {
    const res = await scheduleDiagRetestReminders(
      { ...caseQuiet(), retests: [{ id: 'r_late', factId: 'Присед', dueAt: '2027-01-05T23:30:00' }] },
      now,
      'ru',
      quiet22,
    );
    expect(res.skipped).toBe(0);
    expect(res.failed + res.scheduled).toBe(1);
  });
});
