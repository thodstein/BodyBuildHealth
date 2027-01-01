/**
 * health-telemetry-history.test.ts — R6 (W2): история носимого устройства
 * хранит до 180 дней (было 30), чтобы 90-дневное окно корреляций и HRV-baseline
 * работали на реальных данных.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  WEARABLE_HISTORY_KEY,
  WEARABLE_HISTORY_MAX_DAYS,
  loadWearableHistory,
  saveWearableDaily,
} from '../health-telemetry-bridge';
import { computeHealthCorrelations } from '../../engines/studios/health-correlations.engine';
import { localIsoDate, shiftIsoDate } from '../local-date';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

function seedDays(count: number, endIso: string, hrvBase = 60): void {
  for (let i = count - 1; i >= 0; i -= 1) {
    const date = shiftIsoDate(endIso, -i);
    saveWearableDaily(
      { date, morningHRV: hrvBase + (i % 5), restingHR: 55, sleepHours: 7.5, steps: 8000 + i },
      { appendHistory: true },
    );
  }
}

describe('health-telemetry-bridge — длинная история носимого (R6)', () => {
  it('константа и реальный кап: 180 дней вместо 30', () => {
    expect(WEARABLE_HISTORY_MAX_DAYS).toBe(180);
    const today = localIsoDate();
    seedDays(200, today);
    const history = loadWearableHistory();
    expect(history).toHaveLength(180);
    // Оставлены последние 180 дат по возрастанию (старые 20 отброшены).
    expect(history[0].date).toBe(shiftIsoDate(today, -179));
    expect(history[history.length - 1].date).toBe(today);
  });

  it('импорт из 100 дней не урезается до 30 — 90-дневное окно корреляций видит все дни', () => {
    const today = localIsoDate();
    seedDays(100, today);
    const history = loadWearableHistory();
    expect(history).toHaveLength(100);

    const rows = computeHealthCorrelations({ windowDays: 90, today });
    const sleepHrv = rows.find((r) => r.id === 'sleep_hrv');
    expect(sleepHrv).toBeTruthy();
    // 90-дневное окно: пар с HRV/соном достаточно (>= 6), и их больше, чем могло быть при 30 днях.
    expect(sleepHrv!.n).toBeGreaterThan(30);
  });

  it('повторная запись за ту же дату обновляет запись, а не дублирует', () => {
    const today = localIsoDate();
    saveWearableDaily({ date: today, morningHRV: 55 }, { appendHistory: true });
    saveWearableDaily({ date: today, morningHRV: 62 }, { appendHistory: true });
    const history = loadWearableHistory();
    expect(history).toHaveLength(1);
    expect(history[0].morningHRV).toBe(62);
    expect(localStorage.getItem(WEARABLE_HISTORY_KEY)).toContain('"morningHRV":62');
  });
});
