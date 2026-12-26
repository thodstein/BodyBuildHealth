/**
 * diary-csv-tz-alerts.test.ts — единый CSV-слой дневников, календарные окна
 * (TZ-безопасные) и гигиена алертов АД.
 *
 * Обещания:
 *  • `buildCsv` экранирует запятые/кавычки/переносы (RFC 4180) и нейтрализует
 *    формулы; `parseCsv` читает `,`/`;` и кавычки обратно;
 *  • `filterByRange`/`compareWithLastWeek`/`computePace`/`computeSleepTrends`
 *    считают окна по локальным календарным дням (сегодня входит, N-й день назад — нет);
 *  • `groupEntriesByPeriod` относит запись к неделе по локальному дню;
 *  • «Пропущено измерение» скрывается на неделю (id недели), а не возвращается
 *    каждый день; напоминание о лекарствах — только по сегодняшнему повышенному
 *    замеру с отметкой «не принято»; `dismissAll` скрывает все алерты разом.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import {
  buildCsv,
  csvEscape,
  neutralizeCsvFormula,
  normalizeCsvHeader,
  parseCsv,
  unwrapCsvFormula,
} from '../diary-csv';
import {
  buildWeeklyHistogram,
  compareWithLastWeek,
  computePace,
  computeSleepTrends,
  filterByRange,
  groupEntriesByPeriod,
  type DiaryEntryLike,
} from '../diary-helpers';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { useBPAlerts } from '../diaries/BPDiary/useBPAlerts';
import type { BPEntry } from '../../../../core/bp-hr-data';

const sleepEntry = (date: string, hours: number, quality = 4): DiaryEntryLike => ({
  date,
  fields: [
    { label: 'Часы', value: String(hours), unit: 'ч' },
    { label: 'Качество', value: String(quality), unit: '/5' },
  ],
});

describe('diary-csv: RFC 4180 + формулы', () => {
  it('экранирует запятую, кавычки и перенос строки', () => {
    expect(csvEscape('a, b')).toBe('"a, b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"');
  });

  it('нейтрализует формулы и снимает только свой guard', () => {
    expect(neutralizeCsvFormula('=1+1')).toBe("'=1+1");
    expect(neutralizeCsvFormula('+5')).toBe("'+5");
    expect(neutralizeCsvFormula('обычный')).toBe('обычный');
    expect(unwrapCsvFormula("'=1+1")).toBe('=1+1');
    expect(unwrapCsvFormula('обычный')).toBe('обычный');
  });

  it('buildCsv → parseCsv: round-trip с запятыми, кавычками и формулами', () => {
    const csv = buildCsv([
      ['date', 'weight', 'notes'],
      ['2026-01-01', 80.5, 'a, "b"\n=1+1'],
    ]);
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1][0]).toBe('2026-01-01');
    expect(rows[1][2]).toBe('a, "b"\n=1+1');
  });

  it('parseCsv понимает `;`-разделитель и BOM', () => {
    const rows = parseCsv('\ufeffdate;weight;notes\r\n2026-01-01;80;утро\r\n');
    expect(rows).toEqual([
      ['date', 'weight', 'notes'],
      ['2026-01-01', '80', 'утро'],
    ]);
  });

  it('normalizeCsvHeader: без BOM, нижний регистр, пробелы схлопнуты', () => {
    expect(normalizeCsvHeader('\ufeff Weight  (LBS) ')).toBe('weight (lbs)');
  });
});

describe('календарные окна diary-helpers (TZ-безопасные)', () => {
  const today = localIsoDate();
  const day = (offset: number) => shiftIsoDate(today, offset);

  it('filterByRange: «7» = сегодня и 6 предыдущих дней', () => {
    const entries = [sleepEntry(day(0), 7), sleepEntry(day(-6), 7), sleepEntry(day(-7), 7), sleepEntry(day(-30), 7)];
    expect(filterByRange(entries, '7').map((e) => e.date)).toEqual([day(0), day(-6)]);
    expect(filterByRange(entries, '30').map((e) => e.date)).toEqual([day(0), day(-6), day(-7)]);
  });

  it('compareWithLastWeek: эта неделя = 0…-6, прошлая = -7…-13', () => {
    const r = compareWithLastWeek([
      { date: day(0), value: 8 },
      { date: day(-6), value: 7 },
      { date: day(-7), value: 6 },
      { date: day(-13), value: 5 },
      { date: day(-14), value: 100 },
    ]);
    expect(r.thisWeek).toEqual({ mean: 7.5, count: 2 });
    expect(r.lastWeek).toEqual({ mean: 5.5, count: 2 });
  });

  it('computePace: окно 7 дней — сегодня и 6 предыдущих', () => {
    const entries = Array.from({ length: 7 }, (_, i) => ({ date: day(-i) }));
    expect(computePace('sleep', entries)?.achieved).toBe(7);
    expect(computePace('sleep', [{ date: day(-7) }])?.achieved).toBe(0);
    expect(computePace('sleep', [{ date: day(-6) }])?.achieved).toBe(1);
  });

  it('computeSleepTrends: та же недельная граница', () => {
    const trends = computeSleepTrends([sleepEntry(day(0), 8), sleepEntry(day(-7), 6), sleepEntry(day(-14), 4)]);
    const hours = trends.find((t) => t.label === 'Часы');
    expect(hours?.thisWeek).toBe(8);
    expect(hours?.lastWeek).toBe(6);
  });

  it('groupEntriesByPeriod относит воскресенье и понедельник к разным неделям', () => {
    // 2026-12-13 — воскресенье, 2026-12-14 — понедельник.
    const groups = groupEntriesByPeriod([sleepEntry('2026-12-13', 7), sleepEntry('2026-12-14', 8)]);
    expect(groups).toHaveLength(2);
    expect(groups[0].entries[0].date).toBe('2026-12-14');
    expect(groups[1].entries[0].date).toBe('2026-12-13');
  });

  it('buildWeeklyHistogram считает неделю с понедельника по локальному дню (UTC-ловушка)', () => {
    const prevTz = process.env.TZ;
    try {
      process.env.TZ = 'America/New_York';
      // 2026-12-13 — воскресенье, 2026-12-14 — понедельник. new Date('2026-12-14')
      // в отрицательном поясе — это ещё воскресенье 13-го, и неделя уезжала на 07.12.
      const out = buildWeeklyHistogram([
        { date: '2026-12-13', value: 7 },
        { date: '2026-12-14', value: 8 },
      ]);
      expect(out.map((w) => w.weekStart)).toEqual(['2026-12-07', '2026-12-14']);
      expect(out.map((w) => w.count)).toEqual([1, 1]);
    } finally {
      if (prevTz === undefined) delete process.env.TZ;
      else process.env.TZ = prevTz;
    }
  });
});

describe('алерты АД: кулдаун и гигиена', () => {
  const TODAY = '2026-12-17';
  const WEEK_KEY = '2026-12-14';

  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 17, 10, 0, 0));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  const bp = (o: Partial<BPEntry> & { date: string }): BPEntry => ({
    systolic: 120,
    diastolic: 80,
    hr: 70,
    ...o,
  });

  it('«Пропущено измерение»: один id на неделю, скрытие держится до новой недели', () => {
    const entries = [bp({ date: '2026-12-15' })];
    const { result, rerender } = renderHook(() => useBPAlerts({ entries, lastMeasurementDate: '2026-12-15' }));
    const missed = result.current[0].find((a) => a.type === 'missed_measurement');
    expect(missed?.id).toBe(`missed-${WEEK_KEY}`);

    act(() => result.current[1](missed!.id));
    expect(result.current[0].find((a) => a.type === 'missed_measurement')?.dismissed).toBe(true);

    // Перезагрузка/повторный рендер в ту же неделю — алерт остаётся скрытым.
    rerender();
    expect(result.current[0].find((a) => a.type === 'missed_measurement')?.dismissed).toBe(true);

    // Новая неделя — новый id, напоминание возвращается.
    vi.setSystemTime(new Date(2026, 11, 22, 10, 0, 0));
    const nextWeekEntries = [bp({ date: '2026-12-20' })];
    const { result: nextWeek } = renderHook(() =>
      useBPAlerts({ entries: nextWeekEntries, lastMeasurementDate: '2026-12-20' }),
    );
    const fresh = nextWeek.current[0].find((a) => a.type === 'missed_measurement');
    expect(fresh).toBeTruthy();
    expect(fresh!.id).toBe('missed-2026-12-21');
    expect(fresh!.dismissed).toBe(false);
  });

  it('напоминание о лекарствах — только по сегодняшнему повышенному замеру с отметкой «не принято»', () => {
    const oldEntries = [bp({ date: '2026-12-01', systolic: 150, diastolic: 95, medicationTaken: false })];
    const old = renderHook(() => useBPAlerts({ entries: oldEntries }));
    expect(old.result.current[0].some((a) => a.type === 'medication_reminder')).toBe(false);
    old.unmount();

    const todayNormalEntries = [bp({ date: TODAY, systolic: 125, diastolic: 80, medicationTaken: false })];
    const todayNormal = renderHook(() => useBPAlerts({ entries: todayNormalEntries }));
    expect(todayNormal.result.current[0].some((a) => a.type === 'medication_reminder')).toBe(false);
    todayNormal.unmount();

    const todayHighEntries = [bp({ date: TODAY, systolic: 150, diastolic: 95, medicationTaken: false })];
    const todayHigh = renderHook(() => useBPAlerts({ entries: todayHighEntries }));
    const med = todayHigh.result.current[0].find((a) => a.type === 'medication_reminder');
    expect(med).toBeTruthy();
    expect(med!.id).toBe(`med-${TODAY}`);
    todayHigh.unmount();

    // Нормальная систола при высоком диастолическом и «лекарство принято» — без напоминания.
    const lowSysEntries = [bp({ date: TODAY, systolic: 135, diastolic: 95, medicationTaken: false })];
    const lowSys = renderHook(() => useBPAlerts({ entries: lowSysEntries }));
    expect(lowSys.result.current[0].some((a) => a.type === 'medication_reminder')).toBe(false);
    lowSys.unmount();

    const takenEntries = [bp({ date: TODAY, systolic: 150, diastolic: 95, medicationTaken: true })];
    const taken = renderHook(() => useBPAlerts({ entries: takenEntries }));
    expect(taken.result.current[0].some((a) => a.type === 'medication_reminder')).toBe(false);
    taken.unmount();

    const optOutEntries = [bp({ date: TODAY, systolic: 150, diastolic: 95, medicationTaken: false })];
    const optOut = renderHook(() => useBPAlerts({ entries: optOutEntries, medicationReminderEnabled: false }));
    expect(optOut.result.current[0].some((a) => a.type === 'medication_reminder')).toBe(false);
    optOut.unmount();
  });

  it('скрытое напоминание о лекарствах не возвращается N дней (кулдаун), затем снова актуально', () => {
    const todayEntry = [bp({ date: TODAY, systolic: 150, diastolic: 95, medicationTaken: false })];
    const { result, unmount } = renderHook(() => useBPAlerts({ entries: todayEntry }));
    const med = result.current[0].find((a) => a.type === 'medication_reminder');
    expect(med).toBeTruthy();
    act(() => result.current[1](med!.id));
    expect(result.current[0].find((a) => a.type === 'medication_reminder')?.dismissed).toBe(true);
    unmount();

    // На следующий день новый замер снова повышен — кулдаун держит напоминание скрытым.
    vi.setSystemTime(new Date(2026, 11, 18, 10, 0, 0));
    const nextDayEntry = [bp({ date: '2026-12-18', systolic: 150, diastolic: 95, medicationTaken: false })];
    const nextDay = renderHook(() => useBPAlerts({ entries: nextDayEntry }));
    expect(nextDay.result.current[0].find((a) => a.type === 'medication_reminder')?.dismissed).toBe(true);
    nextDay.unmount();

    // После 7 дней кулдаун истёк.
    vi.setSystemTime(new Date(2026, 11, 25, 10, 0, 0));
    const afterCooldownEntry = [bp({ date: '2026-12-25', systolic: 150, diastolic: 95, medicationTaken: false })];
    const afterCooldown = renderHook(() => useBPAlerts({ entries: afterCooldownEntry }));
    const fresh = afterCooldown.result.current[0].find((a) => a.type === 'medication_reminder');
    expect(fresh).toBeTruthy();
    expect(fresh!.dismissed).toBe(false);
    afterCooldown.unmount();
  });

  it('dismissAll скрывает все видимые алерты разом', () => {
    const entries = [bp({ date: '2026-12-15', systolic: 165, diastolic: 100 })];
    const { result } = renderHook(() => useBPAlerts({ entries, lastMeasurementDate: '2026-12-15' }));
    expect(result.current[0].filter((a) => !a.dismissed).length).toBeGreaterThanOrEqual(2);
    act(() => result.current[3]());
    expect(result.current[0].filter((a) => !a.dismissed)).toHaveLength(0);
  });
});
