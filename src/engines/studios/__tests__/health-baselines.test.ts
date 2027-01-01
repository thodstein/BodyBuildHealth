/**
 * health-baselines.test.ts — W3 «Сон и HRV база»: личная база HRV, сон-долг,
 * эффективность, регулярность, цель сна и фолбэк на носимые данные.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  HRV_WATCH_DROP_PCT,
  SLEEP_TARGET_REFERENCE_HOURS,
  buildHrvBaselineView,
  buildSleepBaselineView,
  readHrvBaselineView,
  readSleepBaselineView,
  readSleepTargetHours,
} from '../health-baselines.engine';
import { SLEEP_DIARY_KEY } from '../health-devices.engine';
import {
  WEARABLE_DAILY_KEY,
  WEARABLE_HISTORY_KEY,
  type WearableTelemetryPayload,
} from '../../../core/health-telemetry-bridge';
import type { SleepDiaryEntry } from '../../sleep-facts.engine';

const TODAY = '2026-12-30';

function sleepEntry(date: string, hours?: number, extra: Partial<SleepDiaryEntry> = {}): SleepDiaryEntry {
  return { date, ...(hours != null ? { hours } : {}), ...extra };
}

beforeEach(() => {
  localStorage.clear();
  // Фиксируем «сегодня» для окон 7/14 дней (computeSleepFacts/debt/regularity).
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 30, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('buildHrvBaselineView', () => {
  it('нет замеров → nodata, значения null, n=0', () => {
    for (const raw of [[], null, undefined, [{ date: TODAY }], [{ date: TODAY, morningHRV: 999 }]]) {
      const view = buildHrvBaselineView(raw as WearableTelemetryPayload[] | null | undefined);
      expect(view.status).toBe('nodata');
      expect(view.baseline).toBeNull();
      expect(view.last).toBeNull();
      expect(view.lastDate).toBeNull();
      expect(view.deltaPct).toBeNull();
      expect(view.n).toBe(0);
      expect(view.note).toContain('Нет замеров');
    }
  });

  it('один замер → последний показан, база null (нужно ≥2 дней)', () => {
    const view = buildHrvBaselineView([{ date: TODAY, morningHRV: 64 }]);
    expect(view.status).toBe('ok');
    expect(view.baseline).toBeNull();
    expect(view.last).toBe(64);
    expect(view.lastDate).toBe(TODAY);
    expect(view.deltaPct).toBeNull();
    expect(view.n).toBe(1);
    expect(view.note).toContain('минимум 2');
  });

  it('5 замеров: усечённое среднее и отклонение последнего от базы', () => {
    const history: WearableTelemetryPayload[] = [
      { date: '2026-12-26', morningHRV: 60 },
      { date: '2026-12-27', morningHRV: 62 },
      { date: '2026-12-28', morningHRV: 64 },
      { date: '2026-12-29', morningHRV: 66 },
      { date: TODAY, morningHRV: 68 },
    ];
    const view = buildHrvBaselineView(history);
    expect(view.baseline).toBe(64);
    expect(view.last).toBe(68);
    expect(view.lastDate).toBe(TODAY);
    expect(view.deltaPct).toBe(6.3);
    expect(view.n).toBe(5);
    expect(view.status).toBe('ok');
    expect(view.note).toContain('64 мс');
    expect(view.note).toContain('+6.3%');
    expect(view.note).toContain('не диагноз');
  });

  it('снижение более чем на 15% от личной базы → watch', () => {
    const view = buildHrvBaselineView([
      { date: '2026-12-26', morningHRV: 60 },
      { date: '2026-12-27', morningHRV: 64 },
      { date: '2026-12-28', morningHRV: 62 },
      { date: '2026-12-29', morningHRV: 66 },
      { date: TODAY, morningHRV: 48 },
    ]);
    // sorted [48,60,62,64,66] → усечённое [60,62,64] = 62; (48-62)/62 = -22.6%
    expect(view.baseline).toBe(62);
    expect(view.last).toBe(48);
    expect(view.deltaPct).toBe(-22.6);
    expect(view.status).toBe('watch');
    expect(view.note).toContain(String(HRV_WATCH_DROP_PCT));
  });

  it('ровно -15% — ещё не watch (порог строгий: ниже на >15%)', () => {
    const view = buildHrvBaselineView([
      { date: '2026-12-26', morningHRV: 60 },
      { date: '2026-12-27', morningHRV: 60 },
      { date: '2026-12-28', morningHRV: 60 },
      { date: '2026-12-29', morningHRV: 60 },
      { date: TODAY, morningHRV: 51 },
    ]);
    expect(view.baseline).toBe(60);
    expect(view.deltaPct).toBe(-15);
    expect(view.status).toBe('ok');
  });

  it('последний замер выбирается по дате, а не по порядку массива; мусор игнорируется', () => {
    const view = buildHrvBaselineView([
      { date: '2026-12-29', morningHRV: 60 },
      { date: '2026-12-28', morningHRV: 60 },
      { date: '2026-12-31', morningHRV: 999 },
      { date: TODAY, morningHRV: 66 },
    ]);
    expect(view.last).toBe(66);
    expect(view.lastDate).toBe(TODAY);
    expect(view.n).toBe(3);
    expect(view.baseline).toBe(62);
    expect(view.deltaPct).toBe(6.5);
    expect(view.status).toBe('ok');
  });
});

describe('readHrvBaselineView', () => {
  it('пустое хранилище → nodata', () => {
    expect(readHrvBaselineView().status).toBe('nodata');
  });

  it('история + текущий he_wearable_daily участвуют в базе', () => {
    localStorage.setItem(
      WEARABLE_HISTORY_KEY,
      JSON.stringify([
        { date: '2026-12-28', morningHRV: 60 },
        { date: '2026-12-29', morningHRV: 62 },
      ]),
    );
    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: TODAY, morningHRV: 50 }));
    const view = readHrvBaselineView();
    expect(view.n).toBe(3);
    expect(view.baseline).toBe(57);
    expect(view.last).toBe(50);
    expect(view.deltaPct).toBe(-12.3);
    expect(view.status).toBe('ok');
  });

  it('только daily без истории → один замер, без базы', () => {
    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: TODAY, morningHRV: 64 }));
    const view = readHrvBaselineView();
    expect(view.n).toBe(1);
    expect(view.last).toBe(64);
    expect(view.baseline).toBeNull();
    expect(view.status).toBe('ok');
  });
});

describe('buildSleepBaselineView', () => {
  it('пустой дневник → nodata и ориентир 8 ч (не медицинская норма)', () => {
    const view = buildSleepBaselineView([]);
    expect(view.status).toBe('nodata');
    expect(view.n).toBe(0);
    expect(view.avgHours).toBeNull();
    expect(view.avgEfficiency).toBeNull();
    expect(view.debt).toBeNull();
    expect(view.regularity).toBeNull();
    expect(view.targetHours).toBe(SLEEP_TARGET_REFERENCE_HOURS);
    expect(view.targetIsReference).toBe(true);
    expect(view.note).toContain('he_sleep_diary');
  });

  it('5 ночей без цели: среднее за 7 дней, эффективность, долг, регулярность, флаг watch', () => {
    const entries: SleepDiaryEntry[] = [
      sleepEntry('2026-12-26', 7.5, { bedtime: '23:00', wakeTime: '07:00' }),
      sleepEntry('2026-12-27', 8, { bedtime: '23:00', wakeTime: '07:00' }),
      sleepEntry('2026-12-28', 6.5, { bedtime: '23:00', wakeTime: '07:00' }),
      sleepEntry('2026-12-29', 7, { bedtime: '23:00', wakeTime: '07:00' }),
      sleepEntry(TODAY, 8.2, { bedtime: '23:00', wakeTime: '07:00' }),
    ];
    const view = buildSleepBaselineView(entries);
    expect(view.n).toBe(5);
    expect(view.avgHours).toBe(7.4);
    expect(view.avgEfficiency).toBe(92.5);
    expect(view.debt).toBe(3);
    expect(view.debtRecordedDays).toBe(5);
    expect(view.status).toBe('watch');
    expect(view.targetHours).toBe(8);
    expect(view.targetIsReference).toBe(true);
    expect(view.lastNightHours).toBe(8.2);
    expect(view.lastDate).toBe(TODAY);
    expect(view.regularity).not.toBeNull();
    expect(view.regularity!.samples).toBe(5);
    expect(Math.abs(view.regularity!.bedtimeStdMin)).toBe(0);
    expect(Math.abs(view.regularity!.wakeStdMin)).toBe(0);
    expect(view.note).toContain('7.4');
    expect(view.note).toContain('ориентир');
  });

  it('явная цель 7 ч: targetIsReference=false, долг меньше, статус ok', () => {
    const entries: SleepDiaryEntry[] = [
      sleepEntry('2026-12-26', 7.5),
      sleepEntry('2026-12-27', 8),
      sleepEntry('2026-12-28', 6.5),
      sleepEntry('2026-12-29', 7),
      sleepEntry(TODAY, 8.2),
    ];
    const view = buildSleepBaselineView(entries, 7);
    expect(view.targetHours).toBe(7);
    expect(view.targetIsReference).toBe(false);
    expect(view.avgHours).toBe(7.4);
    expect(view.debt).toBe(0.5);
    expect(view.status).toBe('ok');
    expect(view.avgEfficiency).toBeNull();
    expect(view.regularity).toBeNull();
    expect(view.note).toContain('цель 7');
  });

  it('без времени отбоя/подъёма эффективность и регулярность = null (не выдумываются)', () => {
    const view = buildSleepBaselineView([sleepEntry('2026-12-29', 6), sleepEntry(TODAY, 6)], 8);
    expect(view.n).toBe(2);
    expect(view.avgHours).toBe(6);
    expect(view.avgEfficiency).toBeNull();
    expect(view.regularity).toBeNull();
    expect(view.debt).toBe(4);
    expect(view.status).toBe('watch');
  });

  it('старые записи (>7 дней): avgHours/debt = null, но n>0 и статус не nodata', () => {
    const view = buildSleepBaselineView([sleepEntry('2026-12-01', 7), sleepEntry('2026-12-02', 7)], 8);
    expect(view.n).toBe(2);
    expect(view.avgHours).toBeNull();
    expect(view.debt).toBeNull();
    expect(view.debtRecordedDays).toBe(0);
    expect(view.status).toBe('ok');
    expect(view.note).toContain('За последние 7 дней записей сна нет');
  });
});

describe('readSleepTargetHours / readSleepBaselineView', () => {
  it('цель сна: he_sleep_goals приоритетнее he_diary_goals, иначе ориентир 8 ч', () => {
    expect(readSleepTargetHours()).toEqual({ hours: 8, source: 'reference' });
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 7 }));
    expect(readSleepTargetHours()).toEqual({ hours: 7, source: 'diary_goals' });
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 7.5 }));
    expect(readSleepTargetHours()).toEqual({ hours: 7.5, source: 'sleep_goals' });
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 99 }));
    expect(readSleepTargetHours()).toEqual({ hours: 7, source: 'diary_goals' });
  });

  it('дневник сна + цель 7.5 ч → расчёт по дневнику', () => {
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 7.5 }));
    localStorage.setItem(SLEEP_DIARY_KEY, JSON.stringify([sleepEntry('2026-12-29', 7), sleepEntry(TODAY, 6.5)]));
    const view = readSleepBaselineView();
    expect(view.targetHours).toBe(7.5);
    expect(view.targetIsReference).toBe(false);
    expect(view.n).toBe(2);
    expect(view.avgHours).toBe(6.8);
    expect(view.debt).toBe(1.5);
    expect(view.status).toBe('ok');
  });

  it('дневник сна пуст → сон берётся из носимого (daily)', () => {
    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: TODAY, sleepHours: 7.5 }));
    const view = readSleepBaselineView();
    expect(view.n).toBe(1);
    expect(view.avgHours).toBe(7.5);
    expect(view.targetHours).toBe(8);
    expect(view.targetIsReference).toBe(true);
    expect(view.status).toBe('ok');
    expect(view.note).toContain('ориентир');
  });

  it('дневник сна пуст, история носимого + daily → среднее и долг по носимым', () => {
    localStorage.setItem(
      WEARABLE_HISTORY_KEY,
      JSON.stringify([
        { date: '2026-12-29', sleepHours: 6 },
        { date: TODAY, sleepHours: 6.5 },
      ]),
    );
    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: TODAY, sleepHours: 6.8 }));
    const view = readSleepBaselineView();
    expect(view.n).toBe(2);
    expect(view.avgHours).toBe(6.4);
    expect(view.debt).toBe(3.2);
    expect(view.status).toBe('watch');
    expect(view.targetIsReference).toBe(true);
  });

  it('пусто везде → nodata', () => {
    const view = readSleepBaselineView();
    expect(view.status).toBe('nodata');
    expect(view.n).toBe(0);
    expect(view.targetIsReference).toBe(true);
  });
});
