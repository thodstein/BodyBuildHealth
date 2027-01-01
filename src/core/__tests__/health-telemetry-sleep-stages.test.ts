/**
 * health-telemetry-sleep-stages.test.ts — расширение моста телеметрии:
 * разбор сессий Health Connect со стадиями сна (числовые коды и строки),
 * плоские сегменты, минутные массивы 12:00–12:00, лимит 14 ночей и кап объёма,
 * обратная совместимость старых записей he_wearable_daily / history,
 * приём тренировок (лимит 30 дней) и пульса покоя/макс.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  WEARABLE_DAILY_KEY,
  WEARABLE_HISTORY_KEY,
  WEARABLE_SLEEP_STAGES_MAX_NIGHTS,
  WEARABLE_SLEEP_STAGES_MAX_SEGMENTS,
  WEARABLE_WORKOUTS_MAX_DAYS,
  capSleepStageSegments,
  loadWearableHistory,
  normalizeWearableSleepStage,
  parseWearableImportText,
  parseWearableSleepStages,
  parseWearableWorkouts,
  saveWearableDaily,
  syncNativeHealthTelemetry,
  type WearableSleepStageSegment,
} from '../health-telemetry-bridge';
import { shiftIsoDate } from '../local-date';

const clearCapacitor = (): void => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
};

beforeEach(() => {
  localStorage.clear();
  clearCapacitor();
});

afterEach(() => {
  clearCapacitor();
  localStorage.clear();
});

describe('normalizeWearableSleepStage: коды Health Connect и алиасы', () => {
  it('числовые коды: 1 awake, 2 sleeping→light, 3 out_of_bed→wake, 4 light, 5 deep, 6 rem, 0/прочее → null', () => {
    expect(normalizeWearableSleepStage(1)).toBe('wake');
    expect(normalizeWearableSleepStage(2)).toBe('light');
    expect(normalizeWearableSleepStage(3)).toBe('wake');
    expect(normalizeWearableSleepStage(4)).toBe('light');
    expect(normalizeWearableSleepStage(5)).toBe('deep');
    expect(normalizeWearableSleepStage(6)).toBe('rem');
    expect(normalizeWearableSleepStage(0)).toBeNull();
    expect(normalizeWearableSleepStage(7)).toBeNull();
    expect(normalizeWearableSleepStage(Number.NaN)).toBeNull();
  });

  it('строки и строковые коды: REM/Deep SWS/Core/OUT_OF_BED/unknown', () => {
    expect(normalizeWearableSleepStage('4')).toBe('light');
    expect(normalizeWearableSleepStage('6')).toBe('rem');
    expect(normalizeWearableSleepStage('REM')).toBe('rem');
    expect(normalizeWearableSleepStage('rapid eye movement')).toBe('rem');
    expect(normalizeWearableSleepStage('Deep (SWS)')).toBe('deep');
    expect(normalizeWearableSleepStage('N3')).toBe('deep');
    expect(normalizeWearableSleepStage('Core')).toBe('light');
    expect(normalizeWearableSleepStage('N2')).toBe('light');
    expect(normalizeWearableSleepStage('sleeping')).toBe('light');
    expect(normalizeWearableSleepStage('OUT_OF_BED')).toBe('wake');
    expect(normalizeWearableSleepStage('awake')).toBe('wake');
    expect(normalizeWearableSleepStage('wakefulness')).toBe('wake');
    expect(normalizeWearableSleepStage('глубокий')).toBe('deep');
    expect(normalizeWearableSleepStage('лёгкий')).toBe('light');
    expect(normalizeWearableSleepStage('быстрый')).toBe('rem');
    expect(normalizeWearableSleepStage('бодрствование')).toBe('wake');
    expect(normalizeWearableSleepStage('unknown')).toBeNull();
    expect(normalizeWearableSleepStage('')).toBeNull();
    expect(normalizeWearableSleepStage(null)).toBeNull();
    expect(normalizeWearableSleepStage({})).toBeNull();
  });
});

describe('parseWearableSleepStages: сессии HC, плоские сегменты, минутные массивы', () => {
  it('сессия Health Connect со stages[] и числовыми кодами нормализуется в локальные сегменты', () => {
    const session = {
      startTime: '2026-01-10T23:00:00',
      endTime: '2026-01-11T07:00:00',
      stages: [
        { startTime: '2026-01-10T23:00:00', endTime: '2026-01-11T01:00:00', stage: 4 },
        { start: '2026-01-11T01:00:00', end: '2026-01-11T02:00:00', stage: 5 },
        { start: '2026-01-11T02:00:00', end: '2026-01-11T02:45:00', stage: 6 },
        { start: '2026-01-11T02:45:00', end: '2026-01-11T03:00:00', stage: 1 },
        { start: '2026-01-11T03:00:00', end: '2026-01-11T07:00:00', stage: 2 },
        // 0 unknown и инвертированный конец пропускаются
        { start: '2026-01-11T07:00:00', end: '2026-01-11T07:10:00', stage: 0 },
        { start: '2026-01-11T07:10:00', end: '2026-01-11T07:05:00', stage: 6 },
      ],
    };
    expect(parseWearableSleepStages([session])).toEqual([
      { start: '2026-01-10T23:00:00', end: '2026-01-11T01:00:00', stage: 'light' },
      { start: '2026-01-11T01:00:00', end: '2026-01-11T02:00:00', stage: 'deep' },
      { start: '2026-01-11T02:00:00', end: '2026-01-11T02:45:00', stage: 'rem' },
      { start: '2026-01-11T02:45:00', end: '2026-01-11T03:00:00', stage: 'wake' },
      { start: '2026-01-11T03:00:00', end: '2026-01-11T07:00:00', stage: 'light' },
    ]);
  });

  it('плоские сегменты {start, end, stage} и {startTime, endTime, stage} принимаются', () => {
    const segs = parseWearableSleepStages([
      { start: '2026-01-10T23:00:00', end: '2026-01-11T01:00:00', stage: 'light' },
      { startTime: '2026-01-11T01:00:00', endTime: '2026-01-11T02:00:00', stage: 'Deep (SWS)' },
      { start: '2026-01-11T02:00:00', end: '2026-01-11T02:45:00', stage: 'REM' },
      { start: '2026-01-11T02:45:00', end: '2026-01-11T07:00:00', stage: 'OUT_OF_BED' },
    ]);
    expect(segs.map((s) => s.stage)).toEqual(['light', 'deep', 'rem', 'wake']);
    expect(segs[0]).toEqual({ start: '2026-01-10T23:00:00', end: '2026-01-11T01:00:00', stage: 'light' });
  });

  it('ISO с зоной Z сохраняет момент времени (формат локального времени)', () => {
    const segs = parseWearableSleepStages([{ start: '2026-01-10T15:00:00Z', end: '2026-01-10T17:30:00Z', stage: 4 }]);
    expect(segs).toHaveLength(1);
    expect(Date.parse(segs[0].start)).toBe(Date.parse('2026-01-10T15:00:00Z'));
    expect(Date.parse(segs[0].end)).toBe(Date.parse('2026-01-10T17:30:00Z'));
  });

  it('готовый минутный массив 12:00–12:00 {date, minutes} превращается в сегменты', () => {
    const minutes: Array<string | null> = Array.from({ length: 1440 }, () => null);
    for (let i = 660; i < 900; i += 1) minutes[i] = 'light';
    for (let i = 900; i < 960; i += 1) minutes[i] = 'deep';
    for (let i = 960; i < 1140; i += 1) minutes[i] = 'rem';
    const segs = parseWearableSleepStages([{ date: '2026-01-11', minutes }]);
    expect(segs).toEqual([
      { start: '2026-01-10T23:00:00', end: '2026-01-11T03:00:00', stage: 'light' },
      { start: '2026-01-11T03:00:00', end: '2026-01-11T04:00:00', stage: 'deep' },
      { start: '2026-01-11T04:00:00', end: '2026-01-11T07:00:00', stage: 'rem' },
    ]);
    // без валидной даты минутный массив не выдумывает сегменты
    expect(parseWearableSleepStages([{ minutes }])).toEqual([]);
  });

  it('мусор и пустой вход → [] (без выдуманных значений)', () => {
    expect(parseWearableSleepStages(null)).toEqual([]);
    expect(parseWearableSleepStages(undefined)).toEqual([]);
    expect(parseWearableSleepStages([])).toEqual([]);
    expect(parseWearableSleepStages({})).toEqual([]);
    expect(parseWearableSleepStages([null, 'x', 42, { stages: 'bad' }])).toEqual([]);
    expect(
      parseWearableSleepStages([
        { start: 'not-a-date', end: '2026-01-11T01:00:00', stage: 'light' },
        { start: '2026-01-10T23:00:00', end: '2026-01-11T01:00:00', stage: 'unknown' },
        { start: '2026-01-10T23:00:00', end: '2026-01-12T01:00:00', stage: 'deep' }, // > 24 ч
      ]),
    ).toEqual([]);
  });

  it('дубли сегментов схлопываются', () => {
    const seg: WearableSleepStageSegment = {
      start: '2026-01-10T23:00:00',
      end: '2026-01-11T01:00:00',
      stage: 'light',
    };
    expect(parseWearableSleepStages([seg, { ...seg }])).toEqual([seg]);
  });
});

describe('лимит 14 ночей и кап объёма сегментов', () => {
  const twoSegmentsNight = (startDay: string): WearableSleepStageSegment[] => {
    const next = shiftIsoDate(startDay, 1);
    return [
      { start: `${startDay}T23:00:00`, end: `${next}T01:00:00`, stage: 'light' },
      { start: `${next}T01:00:00`, end: `${next}T07:00:00`, stage: 'deep' },
    ];
  };

  it('из 20 ночей остаются только последние 14', () => {
    const segments: WearableSleepStageSegment[] = [];
    for (let i = 0; i < 20; i += 1) {
      segments.push(...twoSegmentsNight(shiftIsoDate('2026-01-01', i)));
    }
    const parsed = parseWearableSleepStages(segments);
    expect(WEARABLE_SLEEP_STAGES_MAX_NIGHTS).toBe(14);
    expect(parsed).toHaveLength(28);
    expect(parsed[0].start).toBe('2026-01-07T23:00:00');
    expect(parsed[parsed.length - 1].end).toBe('2026-01-21T07:00:00');
    expect(parsed.every((s) => s.start >= '2026-01-07T23:00:00')).toBe(true);
  });

  it('кап по числу сегментов: maxSegments оставляет последние сегменты', () => {
    expect(WEARABLE_SLEEP_STAGES_MAX_SEGMENTS).toBe(420);
    const segments: WearableSleepStageSegment[] = [];
    for (let i = 0; i < 3; i += 1) segments.push(...twoSegmentsNight(shiftIsoDate('2026-02-01', i)));
    const capped = parseWearableSleepStages(segments, { maxSegments: 4 });
    expect(capped).toHaveLength(4);
    expect(capped[0].start).toBe('2026-02-02T23:00:00');
    expect(capped[3].end).toBe('2026-02-04T07:00:00');
    expect(capSleepStageSegments([...segments, ...segments])).toHaveLength(6);
  });
});

describe('обратная совместимость he_wearable_daily / history', () => {
  it('старые записи без sleepStages/workouts читаются как раньше и не перезаписываются', () => {
    const oldEntry = {
      date: '2026-01-01',
      morningHRV: 60,
      restingHR: 55,
      sleepHours: 7.5,
      source: 'health_connect',
    };
    localStorage.setItem(WEARABLE_HISTORY_KEY, JSON.stringify([oldEntry]));
    const before = loadWearableHistory();
    expect(before).toHaveLength(1);
    expect(before[0]).toEqual(oldEntry);
    expect('sleepStages' in before[0]).toBe(false);
    expect('workouts' in before[0]).toBe(false);

    saveWearableDaily({ date: '2026-01-02', morningHRV: 62 }, { appendHistory: true });
    const after = loadWearableHistory();
    expect(after.map((e) => e.date)).toEqual(['2026-01-01', '2026-01-02']);
    expect(after[0]).toEqual(oldEntry);
    expect(after[1].morningHRV).toBe(62);
  });

  it('sleepStages сохраняются в записи дня с капом 14 ночей; старые поля не теряются', () => {
    const stages: WearableSleepStageSegment[] = [];
    for (let i = 0; i < 16; i += 1) {
      const day = shiftIsoDate('2026-01-02', i);
      const prev = shiftIsoDate(day, -1);
      stages.push({ start: `${prev}T23:00:00`, end: `${day}T07:00:00`, stage: 'light' });
    }
    const saved = saveWearableDaily({ date: '2026-01-17', morningHRV: 61, sleepStages: stages });
    expect(saved).not.toBeNull();
    expect(saved!.morningHRV).toBe(61);
    expect(saved!.sleepStages).toHaveLength(14);
    expect(saved!.sleepStages![0].start).toBe('2026-01-03T23:00:00');
    expect(saved!.sleepStages![13].end).toBe('2026-01-17T07:00:00');
    const rawDaily = JSON.parse(localStorage.getItem(WEARABLE_DAILY_KEY) || '{}');
    expect(rawDaily.sleepStages).toHaveLength(14);
    expect(rawDaily.sleepHours).toBeUndefined();
  });

  it('история хранит стадии только за последние 14 ночей; старые записи теряют только sleepStages', () => {
    for (let i = 0; i < 16; i += 1) {
      const wakeDate = shiftIsoDate('2026-01-02', i);
      const prev = shiftIsoDate(wakeDate, -1);
      saveWearableDaily(
        {
          date: wakeDate,
          morningHRV: 50 + i,
          sleepStages: [{ start: `${prev}T23:00:00`, end: `${wakeDate}T07:00:00`, stage: 'light' }],
        },
        { appendHistory: true },
      );
    }
    const history = loadWearableHistory();
    expect(history).toHaveLength(16);
    expect(history[0].date).toBe('2026-01-02');
    expect(history[0].sleepStages).toBeUndefined();
    expect(history[0].morningHRV).toBe(50);
    expect(history[1].date).toBe('2026-01-03');
    expect(history[1].sleepStages).toBeUndefined();
    expect(history[2].date).toBe('2026-01-04');
    expect(history[2].sleepStages).toHaveLength(1);
    expect(history[15].date).toBe('2026-01-17');
    expect(history[15].sleepStages).toHaveLength(1);
    expect(history.filter((e) => Array.isArray(e.sleepStages)).length).toBe(14);
  });

  it('workouts и maxHR: невалидный maxHR убирается, старые тренировки >30 дней от даты отбрасываются', () => {
    const saved = saveWearableDaily(
      {
        date: '2026-03-15',
        morningHRV: 64,
        maxHR: 188,
        workouts: [
          { type: 'old', start: '2026-02-01T08:00:00', end: '2026-02-01T09:00:00', durationMin: 60 },
          { type: 'run', start: '2026-03-14T08:00:00', end: '2026-03-14T08:45:00', durationMin: 45, avgHr: 148 },
        ],
      },
      { appendHistory: true },
    );
    expect(saved!.maxHR).toBe(188);
    expect(saved!.workouts).toHaveLength(1);
    expect(saved!.workouts![0].type).toBe('run');

    const badHr = saveWearableDaily({ date: '2026-03-16', morningHRV: 60, maxHR: 500 });
    expect(badHr).not.toBeNull();
    expect('maxHR' in badHr!).toBe(false);
  });
});

describe('parseWearableWorkouts и пульс покоя/макс', () => {
  it('разбирает тренировки, длительность из start/end, HR/ккал; мусор и старые (>30 дней) отбрасывает', () => {
    const now = new Date('2026-03-15T12:00:00');
    const list = parseWearableWorkouts(
      [
        {
          type: 'running',
          start: '2026-03-14T08:00:00Z',
          end: '2026-03-14T08:45:00Z',
          activeKcal: 520,
          avgHr: 148,
          maxHr: 172,
        },
        {
          exerciseType: 7,
          startTime: new Date('2026-03-13T18:00:00Z'),
          durationMin: 60,
          averageHeartRate: 130,
          heartRate: { max: 160 },
          activeCalories: 400,
        },
        { type: 'too-old', start: '2026-01-01T10:00:00Z', end: '2026-01-01T11:00:00Z', durationMin: 60 },
        { type: 'bad', start: 'not-a-date', end: '2026-03-14T09:00:00Z' },
        { type: 'reversed', start: '2026-03-14T10:00:00Z', end: '2026-03-14T09:00:00Z' },
        {
          type: 'no-hr',
          start: '2026-03-14T12:00:00Z',
          end: '2026-03-14T12:30:00Z',
          avgHr: 300,
          maxHr: 20,
          activeKcal: -5,
        },
      ],
      { now },
    );
    expect(WEARABLE_WORKOUTS_MAX_DAYS).toBe(30);
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({
      type: '7',
      durationMin: 60,
      avgHr: 130,
      maxHr: 160,
      activeKcal: 400,
    });
    expect(list[0].start).toBe(new Date('2026-03-13T18:00:00Z').toISOString());
    expect(list[0].end).toBe(new Date('2026-03-13T19:00:00Z').toISOString());
    expect(list[1]).toMatchObject({
      type: 'running',
      start: '2026-03-14T08:00:00.000Z',
      end: '2026-03-14T08:45:00.000Z',
      durationMin: 45,
      avgHr: 148,
      maxHr: 172,
      activeKcal: 520,
    });
    expect(list[2].type).toBe('no-hr');
    expect(list[2].durationMin).toBe(30);
    expect('avgHr' in list[2]).toBe(false);
    expect('maxHr' in list[2]).toBe(false);
    expect('activeKcal' in list[2]).toBe(false);
  });

  it('граница 30 дней: ровно 30 суток назад ещё принимается, на минуту старше — нет', () => {
    const nowMs = new Date('2026-03-15T12:00:00Z').getTime();
    const atCutoff = new Date(nowMs - 30 * 86400000).toISOString();
    const tooOld = new Date(nowMs - 30 * 86400000 - 60000).toISOString();
    const make = (start: string) => ({ type: 'x', start, end: undefined, durationMin: 30 });
    const list = parseWearableWorkouts([make(atCutoff), make(tooOld)], { now: nowMs });
    expect(list).toHaveLength(1);
    expect(list[0].start).toBe(atCutoff);
  });

  it('кап количества и вложенный {workouts: [...]}; пустой вход → []', () => {
    const now = new Date('2026-03-15T12:00:00Z');
    const w = (day: string) => ({
      type: 'run',
      start: `2026-03-${day}T08:00:00Z`,
      end: `2026-03-${day}T08:30:00Z`,
    });
    const capped = parseWearableWorkouts({ workouts: [w('10'), w('11'), w('12')] }, { now, maxCount: 2 });
    expect(capped).toHaveLength(2);
    expect(capped[0].start).toBe('2026-03-11T08:00:00.000Z');
    expect(capped[1].start).toBe('2026-03-12T08:00:00.000Z');
    expect(parseWearableWorkouts(null)).toEqual([]);
    expect(parseWearableWorkouts(undefined)).toEqual([]);
    expect(parseWearableWorkouts([])).toEqual([]);
    expect(parseWearableWorkouts('garbage')).toEqual([]);
  });

  it('JSON/CSV импорт: maxHR, sleepStages и workouts подхватываются без ломки старых полей', () => {
    const jsonParsed = parseWearableImportText(
      JSON.stringify({
        date: '2026-03-15',
        steps: 8000,
        maxHR: 188,
        workouts: [{ type: 'run', start: '2026-03-14T08:00:00', end: '2026-03-14T08:30:00', avgHr: 140 }],
        sleepStages: [{ start: '2026-03-14T23:00:00', end: '2026-03-15T07:00:00', stage: 'light' }],
      }),
    );
    expect(jsonParsed.daily?.date).toBe('2026-03-15');
    expect(jsonParsed.daily?.steps).toBe(8000);
    expect(jsonParsed.daily?.maxHR).toBe(188);
    expect(jsonParsed.daily?.sleepStages).toEqual([
      { start: '2026-03-14T23:00:00', end: '2026-03-15T07:00:00', stage: 'light' },
    ]);
    expect(jsonParsed.daily?.workouts).toHaveLength(1);
    expect(jsonParsed.daily?.workouts?.[0].durationMin).toBe(30);

    const derived = parseWearableImportText(
      JSON.stringify({
        steps: 4000,
        sleepStages: [{ start: '2026-03-14T23:00:00', end: '2026-03-15T07:00:00', stage: 'light' }],
      }),
    );
    expect(derived.daily?.date).toBe('2026-03-15');

    const csv = parseWearableImportText(['date,hrv,rhr,sleep,steps,maxhr', '2026-03-15,64,54,7.5,8000,186'].join('\n'));
    expect(csv.daily?.maxHR).toBe(186);
    expect(csv.daily?.morningHRV).toBe(64);
    expect(csv.daily?.restingHR).toBe(54);
  });
});

describe('syncNativeHealthTelemetry: хранит стадии сна, тренировки и maxHR', () => {
  it('Health Connect: SleepSession.stages, ExerciseSession, HeartRate → поля payload + localStorage', async () => {
    const end = new Date();
    const startIso = new Date(end.getTime() - 45 * 60000).toISOString();
    const endIso = end.toISOString();
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        HealthConnect: {
          readRecords: async ({ type }: { type: string }) => {
            if (type === 'HeartRateVariabilityRmssd') return { records: [{ heartRateVariabilityMillis: 65 }] };
            if (type === 'RestingHeartRate') return { records: [{ beatsPerMinute: 54 }] };
            if (type === 'SleepSession') {
              return {
                records: [
                  {
                    startTime: '2026-01-10T23:00:00',
                    endTime: '2026-01-11T07:00:00',
                    stages: [
                      { startTime: '2026-01-10T23:00:00', endTime: '2026-01-11T01:00:00', stage: 4 },
                      { start: '2026-01-11T01:00:00', end: '2026-01-11T07:00:00', stage: 5 },
                    ],
                  },
                ],
              };
            }
            if (type === 'Steps') return { records: [{ count: 8400 }] };
            if (type === 'HeartRate') {
              return { records: [{ beatsPerMinute: 70 }, { beatsPerMinute: 150 }, { beatsPerMinute: 182 }] };
            }
            if (type === 'ExerciseSession') {
              return {
                records: [
                  {
                    exerciseType: 'running',
                    startTime: startIso,
                    endTime: endIso,
                    averageHeartRate: 140,
                    activeCalories: 420,
                  },
                ],
              };
            }
            return { records: [] };
          },
        },
      },
    };
    const res = await syncNativeHealthTelemetry();
    expect(res.ok).toBe(true);
    expect(res.source).toBe('health_connect');
    expect(res.data?.morningHRV).toBe(65);
    expect(res.data?.restingHR).toBe(54);
    expect(res.data?.sleepHours).toBe(8);
    expect(res.data?.steps).toBe(8400);
    expect(res.data?.maxHR).toBe(182);
    expect(res.data?.sleepStages).toEqual([
      { start: '2026-01-10T23:00:00', end: '2026-01-11T01:00:00', stage: 'light' },
      { start: '2026-01-11T01:00:00', end: '2026-01-11T07:00:00', stage: 'deep' },
    ]);
    expect(res.data?.workouts).toHaveLength(1);
    expect(res.data?.workouts?.[0]).toMatchObject({
      type: 'running',
      durationMin: 45,
      avgHr: 140,
      activeKcal: 420,
    });
    const stored = JSON.parse(localStorage.getItem(WEARABLE_DAILY_KEY) || '{}');
    expect(stored.sleepStages).toHaveLength(2);
    expect(stored.workouts).toHaveLength(1);
    expect(stored.maxHR).toBe(182);
  });
});
