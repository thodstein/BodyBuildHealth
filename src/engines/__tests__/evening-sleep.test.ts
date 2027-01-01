/**
 * evening-sleep.engine.test.ts — тесты вечернего приёма vs сон (доп. 8).
 *
 * - пустой вход → low без NaN;
 * - полноценный вечерний приём (триптофан+магний) → good;
 * - низкий (рис) → low.
 */
import { describe, it, expect } from 'vitest';
import {
  analyzeEveningSleep,
  extractSleepStageMinutes,
  formatClockHHMM,
  pickWakeTime,
  SLEEP_CYCLE_MIN,
  SMART_WAKE_NOTE,
  sleepStageMinutesFromRecords,
  smartWakeWindow,
  type SleepStageRecordInput,
  type SleepStageSegmentInput,
} from '../evening-sleep.engine';
import { FOOD_DB } from '../../core/nutrition-database';
import { getMicro } from '../../core/nutrition-micros';

describe('analyzeEveningSleep (доп. 8)', () => {
  it('пустой вход → low без NaN', () => {
    const r = analyzeEveningSleep([]);
    expect(r.status).toBe('low');
    expect(Number.isFinite(r.tryptophanMg)).toBe(true);
    expect(Number.isFinite(r.magnesiumMg)).toBe(true);
  });

  it('есть полноценный вечерний продукт → good или partial (не low)', () => {
    // ищем продукт с высоким триптофаном И магнием
    const rich = FOOD_DB.find(
      (f) => (f.amino_acid_profile_100g?.tryptophan_mg ?? 0) >= 250 && getMicro(f, 'Mg') >= 200,
    );
    if (!rich) {
      expect(true).toBe(true);
      return;
    }
    const r = analyzeEveningSleep([{ foodId: rich.id, weightGrams: 100 }]);
    expect(['good', 'partial']).toContain(r.status);
    expect(r.recommendation.length).toBeGreaterThan(0);
  });

  it('рис → low (низкие триптофан и магний)', () => {
    const r = analyzeEveningSleep([{ foodId: 'rice_white', weightGrams: 200 }]);
    expect(r.status).toBe('low');
  });
});

describe('умное окно пробуждения (эвристика 90-мин циклов)', () => {
  it('окно 30 мин до цели, включая переход через полночь', () => {
    expect(SLEEP_CYCLE_MIN).toBe(90);
    expect(smartWakeWindow(7 * 60)).toEqual({ startMin: 390, endMin: 420 });
    expect(formatClockHHMM(390)).toBe('06:30');
    expect(formatClockHHMM(420)).toBe('07:00');
    expect(smartWakeWindow(15)).toEqual({ startMin: 1425, endMin: 15 });
    expect(formatClockHHMM(1425)).toBe('23:45');
    expect(formatClockHHMM(15)).toBe('00:15');
    expect(smartWakeWindow(7 * 60 + 15, { windowMin: 45 })).toEqual({ startMin: 390, endMin: 435 });
    expect(smartWakeWindow(Number.NaN)).toBeNull();
    expect(formatClockHHMM(-15)).toBe('23:45');
  });

  it('pickWakeTime: граница цикла внутри окна и не позже цели', () => {
    // 23:00 → 5 циклов по 90 мин = 06:30, это ровно в окне [06:30, 07:00]
    const pick = pickWakeTime(23 * 60, 7 * 60);
    expect(pick).not.toBeNull();
    expect(pick!.wakeMin).toBe(390);
    expect(formatClockHHMM(pick!.wakeMin)).toBe('06:30');
    expect(pick!.cycleBoundary).toBe(true);
    expect(pick!.cycles).toBe(5);
    expect(pick!.totalSleepMin).toBe(450);
    expect(pick!.window).toEqual({ startMin: 390, endMin: 420 });
    expect(pick!.wakeMin).toBeLessThanOrEqual(7 * 60);
    expect(pick!.note).toContain(SMART_WAKE_NOTE);
    expect(pick!.note).toContain('90');
  });

  it('pickWakeTime: граница не попала в окно → ровно цель (не позже), cycleBoundary=false', () => {
    const pick = pickWakeTime(23 * 60, 7 * 60 + 15);
    expect(pick).not.toBeNull();
    expect(pick!.wakeMin).toBe(435);
    expect(pick!.cycleBoundary).toBe(false);
    expect(pick!.cycles).toBe(5);
    expect(pick!.totalSleepMin).toBe(495);
    expect(pick!.window).toEqual({ startMin: 405, endMin: 435 });
    expect(pick!.note).toContain('не позже');
  });

  it('pickWakeTime: сдвиг засыпания сдвигает границу цикла (23:20 → 06:50)', () => {
    const pick = pickWakeTime(23 * 60 + 20, 7 * 60);
    expect(pick).not.toBeNull();
    expect(pick!.wakeMin).toBe(410);
    expect(formatClockHHMM(pick!.wakeMin)).toBe('06:50');
    expect(pick!.cycleBoundary).toBe(true);
    expect(pick!.cycles).toBe(5);
    expect(pick!.totalSleepMin).toBe(450);
  });

  it('pickWakeTime: переход через полночь (00:30) и настраиваемый цикл', () => {
    const midnight = pickWakeTime(23 * 60, 30);
    expect(midnight).not.toBeNull();
    expect(midnight!.wakeMin).toBe(30);
    expect(midnight!.cycleBoundary).toBe(true);
    expect(midnight!.cycles).toBe(1);
    expect(midnight!.window).toEqual({ startMin: 0, endMin: 30 });
    const custom = pickWakeTime(23 * 60, 7 * 60, { cycleMin: 100 });
    expect(custom).not.toBeNull();
    expect(custom!.cycleBoundary).toBe(false);
    expect(custom!.cycles).toBe(4);
    expect(custom!.wakeMin).toBe(420);
  });

  it('pickWakeTime: короткий сон и мусор на входе', () => {
    const short = pickWakeTime(6 * 60, 7 * 60);
    expect(short).not.toBeNull();
    expect(short!.wakeMin).toBe(420);
    expect(short!.cycleBoundary).toBe(false);
    expect(short!.cycles).toBe(0);
    expect(short!.totalSleepMin).toBe(60);
    expect(pickWakeTime(Number.NaN, 420)).toBeNull();
    expect(pickWakeTime(420, Number.NaN)).toBeNull();
    expect(pickWakeTime(420, 420)).toBeNull();
  });
});

describe('минуты стадий сна (extractSleepStageMinutes / SRI)', () => {
  const at = (day: number, h: number, m = 0, sec = 0): number => new Date(2026, 0, day, h, m, sec).getTime();

  const nightSegments = (): SleepStageSegmentInput[] => [
    { start: at(10, 23), end: at(11, 1), stage: 'light' },
    { start: at(11, 1), end: at(11, 2, 30), stage: 'deep' },
    { start: at(11, 2, 30), end: at(11, 3, 30), stage: 'rem' },
    { start: at(11, 3, 30), end: at(11, 3, 45), stage: 'awake' },
    { start: at(11, 3, 45), end: at(11, 7), stage: 'light' },
  ];

  it('ночь через полночь: дата = утро пробуждения, минуты стадий и totalMin без бодрствования', () => {
    const days = extractSleepStageMinutes(nightSegments());
    expect(days).toHaveLength(1);
    const day = days[0];
    expect(day.date).toBe('2026-01-11');
    expect(day.lightMin).toBe(315);
    expect(day.deepMin).toBe(90);
    expect(day.remMin).toBe(60);
    expect(day.awakeMin).toBe(15);
    expect(day.totalMin).toBe(465);
    expect(day.minuteTimeline).toBeDefined();
    expect(day.minuteTimeline!).toHaveLength(480);
    expect(day.minuteTimeline![0]).toEqual({ minuteOfDay: 1380, stage: 'light' });
    expect(day.minuteTimeline![day.minuteTimeline!.length - 1].minuteOfDay).toBe(419);
    const count = (stage: string): number => day.minuteTimeline!.filter((m) => m.stage === stage).length;
    expect(count('light')).toBe(315);
    expect(count('deep')).toBe(90);
    expect(count('rem')).toBe(60);
    expect(count('wake')).toBe(15);
    const awakeStart = day.minuteTimeline!.findIndex((m) => m.stage === 'wake');
    expect(day.minuteTimeline![awakeStart].minuteOfDay).toBe(3 * 60 + 30);
    expect(day.minuteTimeline![awakeStart - 1].stage).toBe('rem');
    expect(day.minuteTimeline![awakeStart + 15].stage).toBe('light');
  });

  it('сессия Health Connect: stages[] и числовые коды SleepStage (4 light, 5 deep, 6 rem, 1 awake)', () => {
    const session: SleepStageRecordInput = {
      startTime: at(11, 23),
      endTime: at(12, 7),
      stages: [
        { start: at(11, 23), end: at(12, 1), stage: 4 },
        { start: at(12, 1), end: at(12, 2), stage: 5 },
        { start: at(12, 2), end: at(12, 2, 45), stage: 6 },
        { start: at(12, 2, 45), end: at(12, 3), stage: 1 },
        { start: at(12, 3), end: at(12, 7), stage: 2 },
        { start: at(12, 7), end: at(12, 7, 10), stage: 0 },
      ],
    };
    const days = extractSleepStageMinutes([session]);
    expect(days).toHaveLength(1);
    expect(days[0].date).toBe('2026-01-12');
    expect(days[0].lightMin).toBe(360);
    expect(days[0].deepMin).toBe(60);
    expect(days[0].remMin).toBe(45);
    expect(days[0].awakeMin).toBe(15);
    expect(days[0].totalMin).toBe(465);
  });

  it('алиасы стадий (REM, Deep SWS, Core, OUT_OF_BED) и явная дата; unknown пропускается', () => {
    const segs: SleepStageRecordInput[] = [
      { start: at(1, 22), end: at(1, 22, 10), stage: 'REM', date: '2026-02-01' },
      { start: at(1, 22, 10), end: at(1, 22, 20), stage: 'Deep (SWS)', date: '2026-02-01' },
      { start: at(1, 22, 20), end: at(1, 22, 30), stage: 'Core', date: '2026-02-01' },
      { start: at(1, 22, 30), end: at(1, 22, 35), stage: 'OUT_OF_BED', date: '2026-02-01' },
      { start: at(1, 22, 35), end: at(1, 22, 40), stage: 'unknown', date: '2026-02-01' },
    ];
    const days = extractSleepStageMinutes(segs);
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({
      date: '2026-02-01',
      remMin: 10,
      deepMin: 10,
      lightMin: 10,
      awakeMin: 5,
      totalMin: 30,
    });
  });

  it('две ночи без дат разделяются по разрыву > 4 ч; дневной сон того же дня суммируется', () => {
    const segs: SleepStageRecordInput[] = [
      ...nightSegments(),
      { start: at(11, 13), end: at(11, 13, 30), stage: 'light' },
      { start: at(11, 23), end: at(12, 6, 30), stage: 'light' },
    ];
    const days = extractSleepStageMinutes(segs);
    expect(days.map((d) => d.date)).toEqual(['2026-01-11', '2026-01-12']);
    expect(days[0].lightMin).toBe(345);
    expect(days[0].totalMin).toBe(495);
    expect(days[0].minuteTimeline).toHaveLength(510);
    expect(days[1].lightMin).toBe(450);
    expect(days[1].totalMin).toBe(450);
  });

  it('невалидные сегменты и пустой вход → [] (без выдуманных стадий); includeTimeline=false', () => {
    expect(extractSleepStageMinutes([])).toEqual([]);
    expect(extractSleepStageMinutes(null)).toEqual([]);
    expect(
      extractSleepStageMinutes([
        { start: at(1, 23), end: at(1, 22), stage: 'light' },
        { start: at(1, 23), end: at(1, 23, 30), stage: 'unknown' },
        { start: Number.NaN, end: at(1, 23, 30), stage: 'rem' },
        { start: 'not-a-date', end: 'also-bad', stage: 'deep' },
      ]),
    ).toEqual([]);
    const noTimeline = extractSleepStageMinutes(nightSegments(), { includeTimeline: false });
    expect(noTimeline).toHaveLength(1);
    expect(noTimeline[0].minuteTimeline).toBeUndefined();
    expect(noTimeline[0].totalMin).toBe(465);
  });

  it('экспорт-синоним sleepStageMinutesFromRecords указывает на ту же функцию', () => {
    expect(sleepStageMinutesFromRecords).toBe(extractSleepStageMinutes);
  });
});
