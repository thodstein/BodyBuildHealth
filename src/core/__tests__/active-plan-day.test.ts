import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_PLAN_DAY_KEY, clearActivePlanDay, readActivePlanDay, writeActivePlanDay } from '../active-plan-day';

const ISO = '2026-11-28';

describe('active-plan-day: точный день живой сессии', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('пишет и читает день по sessionId', () => {
    expect(writeActivePlanDay('sess_1', 2, ISO, 1000)).toBe(2);
    expect(readActivePlanDay('sess_1')).toMatchObject({
      sessionId: 'sess_1',
      date: ISO,
      dayIndex: 2,
      updatedAt: 1000,
    });
  });

  it('фиксирует отпечаток плана (дни + startDate)', () => {
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({ days: [{ exercises: [] }, { exercises: [] }], startDate: '2026-11-01' }),
    );
    writeActivePlanDay('sess_fp', 1, ISO);
    expect(readActivePlanDay('sess_fp')).toMatchObject({ planDays: 2, planAnchor: '2026-11-01' });
  });

  it('чужая сессия не подхватывает день', () => {
    writeActivePlanDay('sess_1', 2, ISO);
    expect(readActivePlanDay('sess_2')).toBeNull();
    expect(readActivePlanDay()).toBeNull();
  });

  it('битая/не-дата запись → null, отрицательный индекс не пишется', () => {
    localStorage.setItem(ACTIVE_PLAN_DAY_KEY, '{"sessionId":"s","date":"2026-13-99","dayIndex":1}');
    expect(readActivePlanDay('s')).toBeNull();
    localStorage.setItem(ACTIVE_PLAN_DAY_KEY, 'not-json');
    expect(readActivePlanDay('s')).toBeNull();
    expect(writeActivePlanDay('s', -2, ISO)).toBeNull();
    expect(writeActivePlanDay('', 1, ISO)).toBeNull();
  });

  it('clear снимает только свою сессию', () => {
    writeActivePlanDay('sess_1', 2, ISO);
    clearActivePlanDay('sess_2');
    expect(readActivePlanDay('sess_1')).not.toBeNull();
    clearActivePlanDay('sess_1');
    expect(readActivePlanDay('sess_1')).toBeNull();
  });

  it('при недоступном хранилище не врёт об успехе', () => {
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(writeActivePlanDay('s', 1, ISO)).toBeNull();
      expect(readActivePlanDay('s')).toBeNull();
      expect(() => clearActivePlanDay('s')).not.toThrow();
    } finally {
      spy.mockRestore();
    }
  });
});
