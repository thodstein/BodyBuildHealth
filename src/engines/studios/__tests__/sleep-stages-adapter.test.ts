/**
 * sleep-stages-adapter.test.ts — сегменты стадий сна из носимого (`sleepStages`)
 * → `SriNight[]` (слоты 12:00–12:00, 1440 минут) для `computeSri`:
 * полные ночи, минутные массивы 12:00–12:00, неполные/без стадий → пусто,
 * дедупликация, старые записи без поля, сон после полудня.
 */
import { describe, expect, it } from 'vitest';
import {
  parseWearableSleepStages,
  type WearableSleepStageSegment,
  type WearableTelemetryPayload,
} from '../../../core/health-telemetry-bridge';
import { shiftIsoDate } from '../../../core/local-date';
import { computeSri, type SleepStage } from '../recovery-baseline.engine';
import { sriNightsFromWearableDaily } from '../sleep-stages-adapter';

/** Полная ночь 23:00 → 07:00 (конец — утро даты `wakeDate`, дата = дата пробуждения). */
function nightSegments(wakeDate: string): WearableSleepStageSegment[] {
  const prev = shiftIsoDate(wakeDate, -1);
  return [
    { start: `${prev}T23:00:00`, end: `${wakeDate}T01:00:00`, stage: 'light' },
    { start: `${wakeDate}T01:00:00`, end: `${wakeDate}T02:00:00`, stage: 'deep' },
    { start: `${wakeDate}T02:00:00`, end: `${wakeDate}T02:45:00`, stage: 'rem' },
    { start: `${wakeDate}T02:45:00`, end: `${wakeDate}T03:00:00`, stage: 'wake' },
    { start: `${wakeDate}T03:00:00`, end: `${wakeDate}T07:00:00`, stage: 'light' },
  ];
}

function fullDayMinutes(): SleepStage[] {
  const minutes: SleepStage[] = Array.from({ length: 1440 }, () => 'wake');
  for (let i = 660; i < 900; i += 1) minutes[i] = 'light';
  for (let i = 900; i < 1020; i += 1) minutes[i] = 'deep';
  for (let i = 1020; i < 1140; i += 1) minutes[i] = 'rem';
  return minutes;
}

describe('sriNightsFromWearableDaily: полные ночи → минуты 12:00–12:00', () => {
  it('4 полные ночи → 4 SriNight с minutes по 1440 слотов и верными стадиями', () => {
    const wakeDates = ['2026-01-11', '2026-01-12', '2026-01-13', '2026-01-14'];
    const entries: WearableTelemetryPayload[] = wakeDates.map((date) => ({
      date,
      sleepHours: 7.5,
      sleepStages: nightSegments(date),
    }));
    const nights = sriNightsFromWearableDaily(entries);
    expect(nights).toHaveLength(4);
    expect(nights.map((n) => n.date)).toEqual(wakeDates);
    for (const night of nights) {
      expect(night.minutes).toHaveLength(1440);
      expect(night.minutes[660]).toBe('light'); // 23:00
      expect(night.minutes[719]).toBe('light'); // 23:59
      expect(night.minutes[720]).toBe('light'); // 00:00
      expect(night.minutes[780]).toBe('deep'); // 01:00
      expect(night.minutes[839]).toBe('deep'); // 01:59
      expect(night.minutes[840]).toBe('rem'); // 02:00
      expect(night.minutes[884]).toBe('rem'); // 02:44
      expect(night.minutes[885]).toBe('wake'); // 02:45
      expect(night.minutes[899]).toBe('wake'); // 02:59
      expect(night.minutes[900]).toBe('light'); // 03:00
      expect(night.minutes[1139]).toBe('light'); // 06:59
      expect(night.minutes[1140]).toBeNull(); // 07:00 — вне размеченных минут
      expect(night.minutes[0]).toBeNull();
      expect(night.minutes[659]).toBeNull();
    }
  });

  it('готовый минутный массив 12:00–12:00 проходит round-trip без потерь', () => {
    const minutes = fullDayMinutes();
    const segments = parseWearableSleepStages([{ date: '2026-02-01', minutes }]);
    expect(segments.length).toBeGreaterThan(0);
    const nights = sriNightsFromWearableDaily([{ date: '2026-02-01', sleepStages: segments }]);
    expect(nights).toHaveLength(1);
    expect(nights[0].date).toBe('2026-02-01');
    expect(nights[0].minutes).toHaveLength(1440);
    expect(nights[0].minutes).toEqual(minutes);
  });

  it('интеграция с computeSri: 4 полных дня одинакового режима → SRI 100 (144 ч пар)', () => {
    const entries: WearableTelemetryPayload[] = ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04'].map(
      (date) => ({
        date,
        sleepStages: parseWearableSleepStages([{ date, minutes: fullDayMinutes() }]),
      }),
    );
    const nights = sriNightsFromWearableDaily(entries);
    expect(nights).toHaveLength(4);
    const sri = computeSri(nights);
    expect(sri).not.toBeNull();
    expect(sri!.sri).toBe(100);
    expect(sri!.validPairs).toBe(6 * 1440);
    expect(sri!.validHours).toBe(144);
  });

  it('сон после полудня (13:30–14:00) попадает в окно следующего дня (слоты 90..119)', () => {
    const nights = sriNightsFromWearableDaily([
      {
        date: '2026-01-11',
        sleepStages: [{ start: '2026-01-11T13:30:00', end: '2026-01-11T14:00:00', stage: 'light' }],
      },
    ]);
    expect(nights).toHaveLength(1);
    expect(nights[0].date).toBe('2026-01-12');
    expect(nights[0].minutes[90]).toBe('light');
    expect(nights[0].minutes[119]).toBe('light');
    expect(nights[0].minutes[89]).toBeNull();
    expect(nights[0].minutes[120]).toBeNull();
  });

  it('дубли сегментов (daily поверх history) не дают двойного счёта; старые записи без стадий игнорируются', () => {
    const seg = nightSegments('2026-01-11');
    const nights = sriNightsFromWearableDaily([
      { date: '2026-01-11', sleepStages: seg },
      { date: '2026-01-11', sleepStages: seg },
      { date: '2026-01-12', morningHRV: 60, restingHR: 55, sleepHours: 7.5 },
    ]);
    expect(nights).toHaveLength(1);
    expect(nights[0].date).toBe('2026-01-11');
  });
});

describe('sriNightsFromWearableDaily: неполные/битые данные → пусто (честно)', () => {
  it('пустой вход, записи без стадий, пустые/битые сегменты → []', () => {
    expect(sriNightsFromWearableDaily(null)).toEqual([]);
    expect(sriNightsFromWearableDaily(undefined)).toEqual([]);
    expect(sriNightsFromWearableDaily([])).toEqual([]);
    expect(sriNightsFromWearableDaily({ date: '2026-01-11', sleepHours: 7.5 })).toEqual([]);
    expect(sriNightsFromWearableDaily([{ date: '2026-01-11', sleepStages: [] }])).toEqual([]);
    expect(
      sriNightsFromWearableDaily([
        {
          date: '2026-01-11',
          sleepStages: [
            { start: 'bad', end: 'bad', stage: 'light' },
            { start: '2026-01-11T01:00:00', end: '2026-01-10T23:00:00', stage: 'deep' },
          ],
        },
      ]),
    ).toEqual([]);
  });

  it('ночь с разрывом в разметке и ночь только из бодрствования пропускаются', () => {
    const gapped: WearableSleepStageSegment[] = [
      { start: '2026-01-10T23:00:00', end: '2026-01-10T23:30:00', stage: 'light' },
      { start: '2026-01-11T01:00:00', end: '2026-01-11T02:00:00', stage: 'deep' },
    ];
    expect(sriNightsFromWearableDaily([{ date: '2026-01-11', sleepStages: gapped }])).toEqual([]);

    const wakeOnly: WearableSleepStageSegment[] = [
      { start: '2026-01-10T23:00:00', end: '2026-01-11T07:00:00', stage: 'wake' },
    ];
    expect(sriNightsFromWearableDaily([{ date: '2026-01-11', sleepStages: wakeOnly }])).toEqual([]);
  });

  it('из смеси полной и неполной ночи возвращается только полная', () => {
    const gapped: WearableSleepStageSegment[] = [
      { start: '2026-01-11T23:00:00', end: '2026-01-11T23:30:00', stage: 'light' },
      { start: '2026-01-12T01:00:00', end: '2026-01-12T02:00:00', stage: 'deep' },
    ];
    const nights = sriNightsFromWearableDaily([
      { date: '2026-01-11', sleepStages: nightSegments('2026-01-11') },
      { date: '2026-01-12', sleepStages: gapped },
    ]);
    expect(nights).toHaveLength(1);
    expect(nights[0].date).toBe('2026-01-11');
  });
});
