import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REST_CLOCK_KEY,
  SESSION_CLOCK_KEY,
  clearRestClock,
  clearSessionClock,
  elapsedFromSessionClock,
  readRestClock,
  readSessionClock,
  restRemainingFromClock,
  writeRestClock,
  writeSessionClock,
} from '../session-clock-store';

const SID = 'sess_clock';
const ISO = '2026-11-29';
// Полдень локального дня ISO: `elapsedFromSessionClock` сверяет дату с локальной.
const NOW = new Date(2026, 10, 29, 12, 0, 0).getTime();

describe('session-clock-store: пауза переживает перезапуск', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('пишет/читает часы и считает прожитое время', () => {
    const startedAt = NOW - 60000;
    expect(
      writeSessionClock({
        sessionId: SID,
        baseSec: 120,
        runningSince: startedAt,
        paused: false,
        date: ISO,
        now: NOW - 55000,
      }),
    ).toBe(true);
    const clock = readSessionClock(SID);
    expect(clock).toMatchObject({ sessionId: SID, baseSec: 120, runningSince: startedAt, paused: false, date: ISO });
    expect(elapsedFromSessionClock(clock, NOW)).toBe(180);
  });

  it('часы вчерашней сессии не начисляют ночь', () => {
    const lastEvening = new Date(2026, 10, 28, 23, 10, 0).getTime();
    writeSessionClock({
      sessionId: SID,
      baseSec: 600,
      runningSince: lastEvening,
      paused: false,
      date: '2026-11-28',
      now: lastEvening,
    });
    const clock = readSessionClock(SID);
    // 29-е, полдень: 13 часов простоя не должны стать тренировкой.
    expect(elapsedFromSessionClock(clock, NOW)).toBe(600);
  });

  it('простой после последнего heartbeat не начисляется', () => {
    const started = NOW - 5 * 60_000;
    writeSessionClock({
      sessionId: SID,
      baseSec: 300,
      runningSince: started,
      paused: false,
      date: ISO,
      now: started + 60_000,
    });
    const clock = readSessionClock(SID);
    // Последний удар — через минуту; 6 часов без веба добавляют только 90 с запаса.
    expect(elapsedFromSessionClock(clock, NOW + 6 * 60 * 60_000)).toBe(450);
  });

  it('на паузе время после runningSince не идёт', () => {
    writeSessionClock({ sessionId: SID, baseSec: 600, runningSince: null, paused: true, date: ISO });
    const clock = readSessionClock(SID);
    expect(elapsedFromSessionClock(clock, Date.now() + 10 * 60_000)).toBe(600);
  });

  it('чужая сессия не подхватывает часы', () => {
    writeSessionClock({ sessionId: SID, baseSec: 10, runningSince: null, paused: false, date: ISO });
    expect(readSessionClock('other')).toBeNull();
    expect(readSessionClock()).toBeNull();
  });

  it('битая/отрицательная запись → null', () => {
    localStorage.setItem(SESSION_CLOCK_KEY, '{bad');
    expect(readSessionClock(SID)).toBeNull();
    localStorage.setItem(
      SESSION_CLOCK_KEY,
      JSON.stringify({ sessionId: SID, baseSec: -5, runningSince: null, paused: false, date: ISO }),
    );
    expect(readSessionClock(SID)).toBeNull();
  });

  it('clear снимает только свою сессию', () => {
    writeSessionClock({ sessionId: SID, baseSec: 10, runningSince: null, paused: false, date: ISO });
    clearSessionClock('other');
    expect(readSessionClock(SID)).not.toBeNull();
    clearSessionClock(SID);
    expect(readSessionClock(SID)).toBeNull();
  });
});

describe('session-clock-store: резервная копия отдыха', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('пишет/читает остаток и не путает сессии', () => {
    expect(
      writeRestClock({
        sessionId: SID,
        endAt: NOW + 60000,
        totalSec: 120,
        timerExIdx: 2,
        restAddSec: 15,
        running: true,
        date: ISO,
        now: NOW,
      }),
    ).toBe(true);
    const rest = readRestClock(SID);
    expect(rest).toMatchObject({ sessionId: SID, totalSec: 120, timerExIdx: 2, restAddSec: 15, running: true });
    expect(restRemainingFromClock(rest, NOW + 15000)).toBe(45);
    expect(readRestClock('other')).toBeNull();
  });

  it('пауза отдыха восстанавливается из pausedSec, а не из endAt', () => {
    writeRestClock({ sessionId: SID, endAt: 0, totalSec: 90, pausedSec: 37, running: false, date: ISO });
    const rest = readRestClock(SID);
    expect(restRemainingFromClock(rest, NOW + 5 * 60_000)).toBe(37);
  });

  it('битая запись → null; clear снимает только свою', () => {
    localStorage.setItem(REST_CLOCK_KEY, '{bad');
    expect(readRestClock(SID)).toBeNull();
    writeRestClock({ sessionId: SID, totalSec: 60, running: true, endAt: NOW + 60000, date: ISO });
    clearRestClock('other');
    expect(readRestClock(SID)).not.toBeNull();
    clearRestClock(SID);
    expect(readRestClock(SID)).toBeNull();
  });
});
