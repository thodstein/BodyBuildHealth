/**
 * health-devices.test.ts — W1 «Центр устройств»: чистые сборщики снимка/серий,
 * чтение localStorage, сводка импорта кардио.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  BP_DIARY_KEY,
  SLEEP_DIARY_KEY,
  bridgeFromAvailability,
  buildDeviceSeries,
  buildDeviceSnapshot,
  collectDeviceSeries,
  collectDeviceSnapshot,
  summarizeCardioImport,
  type DeviceCard,
} from '../health-devices.engine';
import {
  WEARABLE_DAILY_KEY,
  WEARABLE_HISTORY_KEY,
  type WearableTelemetryPayload,
} from '../../../core/health-telemetry-bridge';
import { parseCardioImport, type CardioImportResult } from '../../cardio-import.engine';

const TODAY = '2026-12-30';

function cardById(cards: DeviceCard[], id: DeviceCard['id']): DeviceCard {
  const found = cards.find((c) => c.id === id);
  if (!found) throw new Error(`card ${id} not found`);
  return found;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('buildDeviceSnapshot — пустой вход', () => {
  it('возвращает 6 базовых карточек со status=nodata и value=null (не 0), мост web/false', () => {
    const snap = buildDeviceSnapshot();
    expect(snap.bridge).toEqual({ healthConnect: false, appleHealth: false, platform: 'web' });
    expect(snap.source).toBeNull();
    expect(snap.lastSyncAt).toBeNull();
    expect(snap.cards.map((c) => c.id)).toEqual(['sleep', 'hrv', 'rhr', 'steps', 'bp', 'weight']);
    for (const card of snap.cards) {
      expect(card.value).toBeNull();
      expect(card.status).toBe('nodata');
      expect(card.date).toBeNull();
      expect(card.source).toBe('нет данных');
      expect(card.unit.length).toBeGreaterThan(0);
      expect(card.label.length).toBeGreaterThan(0);
    }
    expect(cardById(snap.cards, 'bp').unit).toBe('мм рт. ст.');
    expect(cardById(snap.cards, 'weight').unit).toBe('кг');
  });

  it('null/undefined/мусорный вход не бросает и не выдумывает значения', () => {
    for (const raw of [null, undefined, {}]) {
      const snap = buildDeviceSnapshot(raw);
      expect(snap.cards.every((c) => c.status === 'nodata' && c.value === null)).toBe(true);
    }
  });
});

describe('buildDeviceSnapshot — реальные поля и источники', () => {
  it('daily + history + вес + АД: последние значения, даты, источники, HRV-база и флаг watch', () => {
    const snap = buildDeviceSnapshot({
      bridge: { platform: 'android', healthConnect: true, appleHealth: false },
      daily: {
        date: TODAY,
        morningHRV: 46,
        restingHR: 58,
        sleepHours: 7.4,
        steps: 8450,
        source: 'health_connect',
        syncedAt: '2026-12-30T07:30:00.000Z',
      },
      history: [
        { date: '2026-12-27', morningHRV: 60, restingHR: 57, sleepHours: 7.2, steps: 8000, source: 'health_connect' },
        { date: '2026-12-28', morningHRV: 62, restingHR: 56, sleepHours: 7.6, steps: 9100, source: 'health_connect' },
        { date: '2026-12-29', morningHRV: 64, restingHR: 55, sleepHours: 7.1, steps: 10200, source: 'health_connect' },
      ],
      weightLog: [
        { date: '2026-12-29', weight: 82.4 },
        { date: TODAY, weight: 82.1 },
        { date: TODAY, weight: Number.NaN },
      ],
      bpLog: [
        { date: '2026-12-28', systolic: 118, diastolic: 76 },
        { date: TODAY, systolic: 122, diastolic: 79 },
      ],
    });

    expect(snap.bridge).toEqual({ healthConnect: true, appleHealth: false, platform: 'android' });
    expect(snap.source).toBe('Health Connect');
    expect(snap.lastSyncAt).toBe('2026-12-30T07:30:00.000Z');

    // [60, 62, 64, 46] → среднее 58 (N<5, без усечения); 46 vs 58 = -20.7% → watch
    expect(cardById(snap.cards, 'hrv')).toMatchObject({
      value: 46,
      unit: 'мс',
      baseline: 58,
      deltaPct: -20.7,
      status: 'watch',
      date: TODAY,
      source: 'Health Connect',
    });
    expect(cardById(snap.cards, 'sleep')).toMatchObject({
      value: 7.4,
      unit: 'ч',
      date: TODAY,
      source: 'Health Connect',
      status: 'ok',
    });
    expect(cardById(snap.cards, 'rhr')).toMatchObject({
      value: 58,
      unit: 'уд/мин',
      date: TODAY,
      status: 'ok',
    });
    expect(cardById(snap.cards, 'steps')).toMatchObject({
      value: 8450,
      unit: 'шагов',
      date: TODAY,
      status: 'ok',
    });
    expect(cardById(snap.cards, 'bp')).toMatchObject({
      value: 122,
      display: '122/79',
      unit: 'мм рт. ст.',
      date: TODAY,
      source: 'Дневник давления',
      status: 'ok',
    });
    expect(cardById(snap.cards, 'weight')).toMatchObject({
      value: 82.1,
      unit: 'кг',
      date: TODAY,
      source: 'Дневник веса',
      status: 'ok',
    });
    expect(snap.cards.some((c) => c.id === 'spo2' || c.id === 'temp')).toBe(false);
  });

  it('HRV в пределах 15% от личной базы — status ok (не watch)', () => {
    const snap = buildDeviceSnapshot({
      daily: { date: TODAY, morningHRV: 60, source: 'apple_health' },
      history: [
        { date: '2026-12-25', morningHRV: 60 },
        { date: '2026-12-26', morningHRV: 62 },
        { date: '2026-12-27', morningHRV: 64 },
        { date: '2026-12-28', morningHRV: 66 },
        { date: '2026-12-29', morningHRV: 68 },
      ],
    });
    // 6 значений [60,60,62,64,66,68] → усечённое среднее [60,62,64,66] = 63; 60 vs 63 = -4.8%
    const hrv = cardById(snap.cards, 'hrv');
    expect(hrv.baseline).toBe(63);
    expect(hrv.deltaPct).toBe(-4.8);
    expect(hrv.status).toBe('ok');
  });

  it('невалидные/нулевые значения игнорируются → nodata, а не 0', () => {
    const snap = buildDeviceSnapshot({
      daily: { date: TODAY, morningHRV: 999, restingHR: 0, sleepHours: 0, steps: -5 },
      weightLog: [{ date: TODAY, weight: 5 }],
      bpLog: [{ date: TODAY, systolic: 20, diastolic: 300 }],
    });
    for (const card of snap.cards) {
      expect(card.value).toBeNull();
      expect(card.status).toBe('nodata');
    }
  });

  it('сон: фолбэк на дневник сна, а более поздняя дата побеждает', () => {
    const diaryOnly = buildDeviceSnapshot({
      daily: { date: TODAY, steps: 4000 },
      sleepDiary: [{ date: '2026-12-29', hours: 6.8 }],
    });
    expect(cardById(diaryOnly.cards, 'sleep')).toMatchObject({
      value: 6.8,
      date: '2026-12-29',
      source: 'Дневник сна',
      status: 'ok',
    });

    const sameDayWearable = buildDeviceSnapshot({
      daily: { date: TODAY, sleepHours: 7.4, source: 'health_connect' },
      sleepDiary: [{ date: TODAY, hours: 6.8 }],
    });
    expect(cardById(sameDayWearable.cards, 'sleep')).toMatchObject({
      value: 7.4,
      source: 'Health Connect',
    });

    const laterDiary = buildDeviceSnapshot({
      daily: { date: '2026-12-29', sleepHours: 7.4, source: 'health_connect' },
      sleepDiary: [{ date: TODAY, hours: 6.8 }],
    });
    expect(cardById(laterDiary.cards, 'sleep')).toMatchObject({
      value: 6.8,
      date: TODAY,
      source: 'Дневник сна',
    });
  });

  it('HRV-база: фолбэк на daily.hrvBaseline, если истории недостаточно для расчёта', () => {
    const snap = buildDeviceSnapshot({
      daily: { date: TODAY, morningHRV: 50, hrvBaseline: 62, source: 'apple_health' },
    });
    const hrv = cardById(snap.cards, 'hrv');
    expect(hrv.baseline).toBe(62);
    expect(hrv.deltaPct).toBe(-19.4);
    expect(hrv.status).toBe('watch');
  });

  it('АД/SpO2/температура из носимого (если поля есть) и дополнительные карточки', () => {
    const daily = {
      date: TODAY,
      systolic: 120,
      diastolic: 80,
      spo2: 97,
      temperature: 36.6,
      source: 'health_connect',
    } as unknown as WearableTelemetryPayload;
    const snap = buildDeviceSnapshot({ daily });
    expect(cardById(snap.cards, 'bp')).toMatchObject({
      value: 120,
      display: '120/80',
      source: 'Health Connect',
      status: 'ok',
    });
    expect(cardById(snap.cards, 'spo2')).toMatchObject({ value: 97, unit: '%', status: 'ok' });
    expect(cardById(snap.cards, 'temp')).toMatchObject({ value: 36.6, unit: '°C', status: 'ok' });
  });
});

describe('collectDeviceSnapshot — чтение localStorage', () => {
  it('собирает снимок из he_wearable_daily/history, he_weight_log, he_bp_diary, he_sleep_diary', () => {
    localStorage.setItem(
      WEARABLE_DAILY_KEY,
      JSON.stringify({
        date: TODAY,
        morningHRV: 61,
        restingHR: 54,
        steps: 9120,
        source: 'health_connect',
        syncedAt: '2026-12-30T08:00:00.000Z',
      }),
    );
    localStorage.setItem(
      WEARABLE_HISTORY_KEY,
      JSON.stringify([
        { date: '2026-12-28', morningHRV: 60, source: 'health_connect' },
        { date: '2026-12-29', morningHRV: 62, source: 'health_connect' },
      ]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: TODAY, weight: 80.5 }]));
    localStorage.setItem(BP_DIARY_KEY, JSON.stringify([{ date: TODAY, systolic: 124, diastolic: 82 }]));
    localStorage.setItem(
      SLEEP_DIARY_KEY,
      JSON.stringify([{ date: TODAY, hours: 6.9, bedtime: '23:30', wakeTime: '06:30' }]),
    );

    const snap = collectDeviceSnapshot();
    expect(snap.bridge.platform).toBe('web');
    expect(snap.bridge.healthConnect).toBe(false);
    expect(snap.bridge.appleHealth).toBe(false);
    expect(snap.source).toBe('Health Connect');
    expect(snap.lastSyncAt).toBe('2026-12-30T08:00:00.000Z');
    expect(cardById(snap.cards, 'hrv')).toMatchObject({ value: 61, status: 'ok' });
    expect(cardById(snap.cards, 'rhr')).toMatchObject({ value: 54, status: 'ok' });
    expect(cardById(snap.cards, 'steps')).toMatchObject({ value: 9120, status: 'ok' });
    expect(cardById(snap.cards, 'sleep')).toMatchObject({ value: 6.9, source: 'Дневник сна', status: 'ok' });
    expect(cardById(snap.cards, 'weight')).toMatchObject({ value: 80.5, source: 'Дневник веса', status: 'ok' });
    expect(cardById(snap.cards, 'bp')).toMatchObject({
      value: 124,
      display: '124/82',
      source: 'Дневник давления',
      status: 'ok',
    });
  });

  it('битый JSON в хранилищах не роняет сборку — карточки nodata', () => {
    localStorage.setItem(WEARABLE_DAILY_KEY, '{битый');
    localStorage.setItem(WEARABLE_HISTORY_KEY, '[битый');
    localStorage.setItem('he_weight_log', '{битый');
    localStorage.setItem(BP_DIARY_KEY, '{битый');
    localStorage.setItem(SLEEP_DIARY_KEY, '{битый');
    const snap = collectDeviceSnapshot();
    expect(snap.cards.every((c) => c.status === 'nodata' && c.value === null)).toBe(true);
    expect(snap.source).toBeNull();
  });
});

describe('bridgeFromAvailability', () => {
  it('платформа и доступность → честные флаги Health Connect / Apple Health', () => {
    expect(bridgeFromAvailability(null)).toEqual({ healthConnect: false, appleHealth: false, platform: 'web' });
    expect(
      bridgeFromAvailability({
        native: true,
        available: true,
        platform: 'android',
        pluginName: 'Health',
      }),
    ).toEqual({ healthConnect: true, appleHealth: false, platform: 'android' });
    expect(
      bridgeFromAvailability({
        native: true,
        available: true,
        platform: 'ios',
        pluginName: 'CapacitorHealthkit',
      }),
    ).toEqual({ healthConnect: false, appleHealth: true, platform: 'ios' });
    expect(
      bridgeFromAvailability({
        native: true,
        available: false,
        platform: 'android',
        pluginName: null,
        reason: 'нет плагина',
      }),
    ).toEqual({ healthConnect: false, appleHealth: false, platform: 'android' });
  });
});

describe('buildDeviceSeries / collectDeviceSeries', () => {
  const history = [
    { date: '2026-11-20', morningHRV: 50, restingHR: 60, sleepHours: 6, steps: 1000 },
    { date: '2026-12-18', morningHRV: 60, restingHR: 58, sleepHours: 7, steps: 7000 },
    { date: '2026-12-20', morningHRV: 999, restingHR: 56, sleepHours: 0, steps: -1 },
    { date: '2026-12-22', morningHRV: 62, restingHR: 57, sleepHours: 7.5, steps: 9000 },
    { date: TODAY, morningHRV: 64, restingHR: 55, sleepHours: 8, steps: 11000 },
    { date: '2026-12-31', morningHRV: 70, restingHR: 54, sleepHours: 8.5, steps: 12000 },
    { date: 'not-a-date', morningHRV: 66 },
  ];

  it('14 дней: фильтр по окну, валидация, сортировка по дате; будущее и старьё отброшены', () => {
    expect(buildDeviceSeries(history, 'hrv', 14, TODAY)).toEqual([
      { date: '2026-12-18', value: 60 },
      { date: '2026-12-22', value: 62 },
      { date: TODAY, value: 64 },
    ]);
    expect(buildDeviceSeries(history, 'rhr', 14, TODAY)).toEqual([
      { date: '2026-12-18', value: 58 },
      { date: '2026-12-20', value: 56 },
      { date: '2026-12-22', value: 57 },
      { date: TODAY, value: 55 },
    ]);
    expect(buildDeviceSeries(history, 'sleep', 14, TODAY)).toEqual([
      { date: '2026-12-18', value: 7 },
      { date: '2026-12-22', value: 7.5 },
      { date: TODAY, value: 8 },
    ]);
    expect(buildDeviceSeries(history, 'steps', 14, TODAY)).toEqual([
      { date: '2026-12-18', value: 7000 },
      { date: '2026-12-22', value: 9000 },
      { date: TODAY, value: 11000 },
    ]);
  });

  it('короткое окно и пустой вход', () => {
    expect(buildDeviceSeries(history, 'hrv', 3, TODAY)).toEqual([{ date: TODAY, value: 64 }]);
    expect(buildDeviceSeries([], 'hrv', 14, TODAY)).toEqual([]);
    expect(buildDeviceSeries(null, 'sleep', 14, TODAY)).toEqual([]);
  });

  it('collectDeviceSeries подмешивает текущий he_wearable_daily поверх истории', () => {
    localStorage.setItem(
      WEARABLE_HISTORY_KEY,
      JSON.stringify([
        { date: '2026-12-29', steps: 5000 },
        { date: TODAY, steps: 6000 },
      ]),
    );
    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify({ date: TODAY, steps: 6500 }));
    expect(collectDeviceSeries('steps', 14, TODAY)).toEqual([
      { date: '2026-12-29', value: 5000 },
      { date: TODAY, value: 6500 },
    ]);
  });
});

describe('summarizeCardioImport', () => {
  it('считает тренировки, минуты, ккал, период и переносит предупреждения', () => {
    const result: CardioImportResult = {
      format: 'csv',
      warnings: ['Строка 4: неверная дата'],
      entries: [
        { id: '1', date: '2026-12-29', type: 'zone2', durationMin: 45, calories: 430, completed: true },
        { id: '2', date: '2026-12-30', type: 'recovery', durationMin: 30, calories: 210.4, completed: true },
        { id: '3', date: '2026-12-30', type: 'zone2', durationMin: 30, completed: true },
      ],
    };

    const summary = summarizeCardioImport(result);
    expect(summary).toEqual({
      format: 'csv',
      formatLabel: 'CSV',
      workouts: 3,
      totalMinutes: 105,
      totalKcal: 640,
      dateFrom: '2026-12-29',
      dateTo: '2026-12-30',
      warnings: ['Строка 4: неверная дата'],
    });
    // warnings копируются, вход не мутируется
    expect(summary.warnings).not.toBe(result.warnings);
  });

  it('пустой результат и null: нули/— без выдуманных дат', () => {
    const empty = summarizeCardioImport({ entries: [], warnings: ['Файл пуст'], format: 'gpx' });
    expect(empty).toEqual({
      format: 'gpx',
      formatLabel: 'GPX',
      workouts: 0,
      totalMinutes: 0,
      totalKcal: 0,
      dateFrom: null,
      dateTo: null,
      warnings: ['Файл пуст'],
    });
    const none = summarizeCardioImport(null);
    expect(none).toMatchObject({
      format: 'unknown',
      workouts: 0,
      totalMinutes: 0,
      totalKcal: 0,
      dateFrom: null,
      dateTo: null,
      warnings: [],
    });
  });

  it('интеграция с реальным парсером CSV: 2 тренировки, 75 минут, 640 ккал', () => {
    const csv = 'date,duration,distance,hr,calories,type\n2026-12-29,45,8.2,142,430,run\n2026-12-30,30,,120,210,walk';
    const parsed = parseCardioImport('cardio.csv', csv);
    const summary = summarizeCardioImport(parsed);
    expect(summary.format).toBe('csv');
    expect(summary.workouts).toBe(2);
    expect(summary.totalMinutes).toBe(75);
    expect(summary.totalKcal).toBe(640);
    expect(summary.dateFrom).toBe('2026-12-29');
    expect(summary.dateTo).toBe('2026-12-30');
    expect(Array.isArray(summary.warnings)).toBe(true);
  });
});
