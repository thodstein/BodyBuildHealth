import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_CLOCK_KEY,
  clearSessionClock,
  elapsedFromSessionClock,
  readSessionClock,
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
