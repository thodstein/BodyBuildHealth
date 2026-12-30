import { describe, expect, it } from 'vitest';
import { mapTelemetryToCheckIn, type WearableReadinessTelemetry } from '../wearable-readiness.engine';

describe('mapTelemetryToCheckIn — носимые → чек-ин (L-P4)', () => {
  it('полная телеметрия: сон/RHR/HRV, подпись источника, дата и предзаполнение только сна', () => {
    const t: WearableReadinessTelemetry = {
      sleepHours: 7.5,
      restingHR: 56,
      morningHRV: 64,
      source: 'health_connect',
      date: '2026-12-30',
    };
    const m = mapTelemetryToCheckIn(t);
    expect(m.hasData).toBe(true);
    expect(m.sleepHours).toBe(7.5);
    expect(m.restingHR).toBe(56);
    expect(m.morningHRV).toBe(64);
    expect(m.source).toBe('health_connect');
    expect(m.sourceLabel).toBe('Health Connect');
    expect(m.date).toBe('2026-12-30');
    expect(m.prefill).toEqual({ sleepHours: 7.5 });
    expect(m.line).toBe('По данным носимых: сон 7.5 ч · пульс покоя 56 · HRV 64');
    expect(m.sourceNote).toBe('источник: Health Connect · 2026-12-30');
  });

  it('подписи источников — из моста (Apple Health / ручной ввод), пустой источник — «источник не указан»', () => {
    const apple = mapTelemetryToCheckIn({ sleepHours: 8, source: 'apple_health', date: '2026-12-30' });
    expect(apple.sourceLabel).toBe('Apple Health');
    expect(apple.sourceNote).toBe('источник: Apple Health · 2026-12-30');

    const manual = mapTelemetryToCheckIn({ sleepHours: 7, source: 'manual' });
    expect(manual.sourceLabel).toBe('Ручной ввод');
    expect(manual.sourceNote).toBe('источник: Ручной ввод');

    const noSource = mapTelemetryToCheckIn({ sleepHours: 7 });
    expect(noSource.source).toBeNull();
    expect(noSource.sourceLabel).toBeNull();
    expect(noSource.sourceNote).toBe('источник не указан');
  });

  it('только пульс/HRV без сна: данные показываются, но сон для чек-ина не предлагается', () => {
    const m = mapTelemetryToCheckIn({ restingHR: 61, morningHRV: 48, source: 'garmin_import' });
    expect(m.hasData).toBe(true);
    expect(m.sleepHours).toBeNull();
    expect(m.prefill).toBeNull();
    expect(m.line).toBe('По данным носимых: пульс покоя 61 · HRV 48');
    expect(m.sourceNote).toBe('источник: Garmin / импорт');
  });

  it('сон клампится в диапазон поля чек-ина 0–14 ч и округляется до 0.1', () => {
    expect(mapTelemetryToCheckIn({ sleepHours: 20 }).prefill).toEqual({ sleepHours: 14 });
    expect(mapTelemetryToCheckIn({ sleepHours: 7.36 }).prefill).toEqual({ sleepHours: 7.4 });
  });

  it('пустой, отсутствующий и мусорный вход → hasData=false без NaN и выдуманных чисел', () => {
    const cases: Array<WearableReadinessTelemetry | null | undefined | Record<string, unknown>> = [
      null,
      undefined,
      {},
      { sleepHours: Number.NaN, restingHR: Number.NaN, morningHRV: Number.NaN },
      { sleepHours: 0, restingHR: 0, morningHRV: 0 },
      { sleepHours: -5, restingHR: -60, morningHRV: 9999 },
      { sleepHours: 30, restingHR: 400, morningHRV: 1 },
      'garbage' as unknown as Record<string, unknown>,
    ];
    for (const raw of cases) {
      const m = mapTelemetryToCheckIn(raw as WearableReadinessTelemetry | null | undefined);
      expect(m).toEqual({
        hasData: false,
        sleepHours: null,
        restingHR: null,
        morningHRV: null,
        source: null,
        sourceLabel: null,
        date: null,
        prefill: null,
        line: '',
        sourceNote: '',
      });
    }
  });

  it('невалидная/неполная дата не попадает в sourceNote; лишние поля входа не мешают', () => {
    const m = mapTelemetryToCheckIn({
      sleepHours: 6.5,
      restingHR: 58,
      date: 'bad-date',
      source: 'health_connect',
      steps: 9000,
      hrvBaseline: 70,
    } as WearableReadinessTelemetry & { steps?: number; hrvBaseline?: number });
    expect(m.date).toBeNull();
    expect(m.sourceNote).toBe('источник: Health Connect');
    expect(m.line).toBe('По данным носимых: сон 6.5 ч · пульс покоя 58');
    expect(m.prefill).toEqual({ sleepHours: 6.5 });
  });

  it('детерминирован и не мутирует вход', () => {
    const t: WearableReadinessTelemetry = { sleepHours: 7.5, restingHR: 55, morningHRV: 62, source: 'health_connect' };
    const snapshot = JSON.stringify(t);
    const a = mapTelemetryToCheckIn(t);
    const b = mapTelemetryToCheckIn(t);
    expect(b).toEqual(a);
    expect(JSON.stringify(t)).toBe(snapshot);
  });
});
