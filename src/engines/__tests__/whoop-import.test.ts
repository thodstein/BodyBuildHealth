/**
 * whoop-import.test.ts — D-14: импорт Whoop CSV (сон + восстановление).
 *
 * Проверяем: устойчивый разбор заголовков и единиц (чч:мм:сс, h/m, ms, %, bpm),
 * пропуск битых строк со счётчиком, честные WhoopImportError (пусто/не тот CSV),
 * объединение записей и безопасный merge в wearable-хранилище без перезаписи
 * существующих значений.
 */
import { describe, expect, it } from 'vitest';
import {
  WhoopImportError,
  detectWhoopCsvKind,
  mergeWhoopIntoWearableDaily,
  mergeWhoopRecords,
  parseWhoopCsv,
  parseWhoopRecoveryCsv,
  parseWhoopSleepCsv,
  type WhoopDayRecord,
} from '../whoop-import.engine';
import { WEARABLE_HISTORY_MAX_DAYS } from '../../core/health-telemetry-bridge';
import { shiftIsoDate } from '../../core/local-date';

const SLEEP_CSV = [
  'Date,Sleep Onset,Wake Onset,Asleep Duration,REM Duration,Deep (SWS) Duration,Light Sleep Duration,Awake Duration',
  '2026-01-10,2026-01-09 23:15:00,2026-01-10 07:05:00,7:30:00,1:45:00,1:20:00,4:25:00,0:20:00',
  '2026-01-11,2026-01-10 23:40:00,2026-01-11 07:00:00,7:05:00,1:30:00,1:10:00,4:25:00,0:15:00',
].join('\n');

const RECOVERY_CSV = [
  'Date,Recovery,HRV (ms),RHR (bpm)',
  '2026-01-10,72%,45 ms,58 bpm',
  '2026-01-11,64,48,55',
  '2026-01-12,81 %,52 ms,54 bpm',
].join('\n');

const catchError = (fn: () => unknown): WhoopImportError => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(WhoopImportError);
    return err as WhoopImportError;
  }
  throw new Error('ожидалась WhoopImportError');
};

describe('parseWhoopSleepCsv', () => {
  it('разбирает сон Whoop: даты, onset/wake, длительности чч:мм:сс', () => {
    const res = parseWhoopSleepCsv(SLEEP_CSV);
    expect(res.kind).toBe('sleep');
    expect(res.records).toHaveLength(2);
    expect(res.skipped).toBe(0);
    expect(res.totalRows).toBe(2);
    expect(res.dateFrom).toBe('2026-01-10');
    expect(res.dateTo).toBe('2026-01-11');
    const first = res.records[0];
    expect(first.date).toBe('2026-01-10');
    expect(first.sleepOnset).toBe('2026-01-09T23:15:00');
    expect(first.wakeOnset).toBe('2026-01-10T07:05:00');
    expect(first.asleepMin).toBe(450);
    expect(first.remMin).toBe(105);
    expect(first.deepMin).toBe(80);
    expect(first.lightMin).toBe(265);
    expect(first.awakeMin).toBe(20);
  });

  it('единицы из заголовка и значений: часы, «1h 30m», «90 min», минуты без единицы', () => {
    const csv = [
      'Sleep Onset,Wake Onset,Asleep Duration (hours),REM Duration,Deep Sleep Duration,Light Sleep Duration,Awake Duration',
      '2026-02-01 23:00,2026-02-02 07:00,7.5,90 min,1h 30m,270 min,15',
    ].join('\n');
    const res = parseWhoopSleepCsv(csv);
    expect(res.records).toHaveLength(1);
    const rec = res.records[0];
    expect(rec.date).toBe('2026-02-02');
    expect(rec.asleepMin).toBe(450);
    expect(rec.remMin).toBe(90);
    expect(rec.deepMin).toBe(90);
    expect(rec.lightMin).toBe(270);
    expect(rec.awakeMin).toBe(15);
  });

  it('точка с запятой, кавычки и русские/альтернативные названия колонок', () => {
    const csv = [
      '"Дата";"Начало сна";"Пробуждение";"Total Sleep Duration";"Быстрый сон";"Глубокий сон";"Лёгкий сон";"Бодрствование"',
      '2026-03-01;23:00;07:00;"450 min";"1.5 h";"80 min";"250 min";"10 min"',
    ].join('\n');
    const res = parseWhoopSleepCsv(csv);
    expect(res.records).toHaveLength(1);
    const rec = res.records[0];
    expect(rec.date).toBe('2026-03-01');
    expect(rec.sleepOnset).toBe('23:00');
    expect(rec.wakeOnset).toBe('07:00');
    expect(rec.asleepMin).toBe(450);
    expect(rec.remMin).toBe(90);
    expect(rec.deepMin).toBe(80);
    expect(rec.lightMin).toBe(250);
    expect(rec.awakeMin).toBe(10);
  });

  it('без колонки даты дата берётся из Wake Onset; вечерний Sleep Onset без пробуждения → следующий день', () => {
    const fromWake = parseWhoopSleepCsv(
      ['Sleep Onset,Wake Onset,Asleep Duration', '2026-06-01 23:30:00,2026-06-02 07:00:00,7:30:00'].join('\n'),
    );
    expect(fromWake.records[0].date).toBe('2026-06-02');
    const fromOnset = parseWhoopSleepCsv(['Sleep Onset,Asleep Duration', '2026-06-01 23:30:00,7:30:00'].join('\n'));
    expect(fromOnset.records[0].date).toBe('2026-06-02');
    const earlyOnset = parseWhoopSleepCsv(['Sleep Onset,Asleep Duration', '2026-06-02 00:30:00,6:00:00'].join('\n'));
    expect(earlyOnset.records[0].date).toBe('2026-06-02');
  });

  it('битые строки пропускаются со счётчиком, валидные не теряются', () => {
    const csv = [
      'Sleep Onset,Wake Onset,Asleep Duration',
      '2026-05-01 23:00,2026-05-02 07:00,abc',
      'garbage,garbage,garbage',
      '2026-05-03 23:00,2026-05-04 07:00,7:00:00',
    ].join('\n');
    const res = parseWhoopSleepCsv(csv);
    expect(res.totalRows).toBe(3);
    expect(res.skipped).toBe(1);
    expect(res.records.map((r) => r.date)).toEqual(['2026-05-02', '2026-05-04']);
    expect(res.records[0].asleepMin).toBeUndefined();
    expect(res.records[0].sleepOnset).toBe('2026-05-01T23:00:00');
    expect(res.records[1].asleepMin).toBe(420);
    expect(res.warnings.some((w) => w.includes('Строка 2') && w.includes('Asleep Duration'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('Строка 3') && w.includes('пропущена'))).toBe(true);
  });

  it('все строки битые → пустой результат со счётчиком, без исключения', () => {
    const res = parseWhoopSleepCsv(
      ['Sleep Onset,Wake Onset,Asleep Duration', 'bad,bad,bad', 'nope,nope,nope'].join('\n'),
    );
    expect(res.records).toEqual([]);
    expect(res.skipped).toBe(2);
    expect(res.dateFrom).toBeNull();
  });

  it('повтор даты дополняет поля и предупреждает, а не плодит дубли', () => {
    const csv = ['Date,Sleep Onset,REM Duration', '2026-07-01,2026-06-30 23:00:00,90', '2026-07-01,,80'].join('\n');
    const res = parseWhoopSleepCsv(csv);
    expect(res.records).toHaveLength(1);
    expect(res.records[0].remMin).toBe(90);
    expect(res.records[0].sleepOnset).toBe('2026-06-30T23:00:00');
    expect(res.warnings.some((w) => w.includes('уже встречалась'))).toBe(true);
  });
});

describe('parseWhoopRecoveryCsv', () => {
  it('разбирает восстановление: Recovery %, HRV ms, RHR bpm; разделитель ;', () => {
    const csv = [
      '"Date";"Recovery";"HRV (ms)";"RHR (bpm)"',
      '2026-03-01;72%;45 ms;58 bpm',
      '2026-03-02;64;0.05 s;55',
    ].join('\n');
    const res = parseWhoopRecoveryCsv(csv);
    expect(res.kind).toBe('recovery');
    expect(res.records).toHaveLength(2);
    expect(res.records[0]).toMatchObject({ date: '2026-03-01', recoveryPct: 72, hrvMs: 45, rhrBpm: 58 });
    expect(res.records[1]).toMatchObject({ date: '2026-03-02', recoveryPct: 64, hrvMs: 50, rhrBpm: 55 });
  });

  it('битые/вне диапазона поля пропускаются поштучно, строка с другими метриками остаётся', () => {
    const csv = [
      'Date,Recovery,HRV (ms),RHR (bpm)',
      'not-a-date,70,40,55',
      '2026-04-01,70,,abc',
      '2026-04-02,101,40,55',
      '2026-04-03,55,42,54',
    ].join('\n');
    const res = parseWhoopRecoveryCsv(csv);
    expect(res.totalRows).toBe(4);
    expect(res.skipped).toBe(1);
    expect(res.records.map((r) => r.date)).toEqual(['2026-04-01', '2026-04-02', '2026-04-03']);
    expect(res.records[0]).toMatchObject({ recoveryPct: 70 });
    expect(res.records[0].rhrBpm).toBeUndefined();
    expect(res.records[1]).toMatchObject({ hrvMs: 40, rhrBpm: 55 });
    expect(res.records[1].recoveryPct).toBeUndefined();
    expect(res.records[2]).toMatchObject({ recoveryPct: 55, hrvMs: 42, rhrBpm: 54 });
    expect(res.warnings.some((w) => w.includes('Recovery') && w.includes('101'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('RHR') && w.includes('abc'))).toBe(true);
  });

  it('поддержка US/EU дат и имени файла в авто-разборе', () => {
    const csv = ['Date,Recovery,HRV,RHR', '08/01/2026,72,45,58', '02.01.2026,64,48,55'].join('\n');
    const res = parseWhoopRecoveryCsv(csv);
    expect(res.records.map((r) => r.date)).toEqual(['2026-01-02', '2026-08-01']);
    expect(parseWhoopCsv(RECOVERY_CSV, 'recovery.csv').kind).toBe('recovery');
    expect(parseWhoopCsv(SLEEP_CSV, 'sleeps.csv').kind).toBe('sleep');
    expect(detectWhoopCsvKind(SLEEP_CSV)).toBe('sleep');
    expect(detectWhoopCsvKind(RECOVERY_CSV)).toBe('recovery');
  });
});

describe('WhoopImportError: честные ошибки структуры', () => {
  it('пустой файл → code empty', () => {
    const err = catchError(() => parseWhoopSleepCsv('  \n\r\n'));
    expect(err.code).toBe('empty');
    expect(err.name).toBe('WhoopImportError');
    const err2 = catchError(() => parseWhoopRecoveryCsv(''));
    expect(err2.code).toBe('empty');
    expect(err2 instanceof Error).toBe(true);
  });

  it('не тот CSV → понятное сообщение и code not-whoop-csv', () => {
    const notCsv = catchError(() => parseWhoopSleepCsv('a,b\n1,2'));
    expect(notCsv.code).toBe('not-whoop-csv');
    expect(notCsv.message).toContain('Не удалось распознать');
    const recoveryInSleep = catchError(() => parseWhoopSleepCsv(RECOVERY_CSV));
    expect(recoveryInSleep.code).toBe('not-whoop-csv');
    expect(recoveryInSleep.message).toContain('восстановления');
    const sleepInRecovery = catchError(() => parseWhoopRecoveryCsv(SLEEP_CSV));
    expect(sleepInRecovery.code).toBe('not-whoop-csv');
    expect(sleepInRecovery.message).toContain('сна');
    expect(catchError(() => parseWhoopCsv('foo,bar\n1,2')).code).toBe('not-whoop-csv');
    expect(catchError(() => parseWhoopCsv('')).code).toBe('empty');
  });
});

describe('mergeWhoopRecords и mergeWhoopIntoWearableDaily', () => {
  it('слияние сна и восстановления по дате без потери полей', () => {
    const sleep = parseWhoopSleepCsv(SLEEP_CSV).records;
    const recovery = parseWhoopRecoveryCsv(RECOVERY_CSV).records;
    const merged = mergeWhoopRecords(sleep, recovery);
    expect(merged.map((r) => r.date)).toEqual(['2026-01-10', '2026-01-11', '2026-01-12']);
    const day10 = merged[0];
    expect(day10.asleepMin).toBe(450);
    expect(day10.recoveryPct).toBe(72);
    expect(day10.hrvMs).toBe(45);
    expect(day10.rhrBpm).toBe(58);
    const day12 = merged[2];
    expect(day12.asleepMin).toBeUndefined();
    expect(day12.recoveryPct).toBe(81);
    expect(day12.hrvMs).toBe(52);
  });

  it('merge в wearable: существующие значения не перезаписываются, пустые заполняются', () => {
    const existing = [
      {
        date: '2026-01-10',
        morningHRV: 55,
        sleepHours: 6,
        steps: 8000,
        source: 'health_connect' as const,
        whoop: { hrvMs: 40 },
      },
      { date: '2026-01-05', restingHR: 61 },
    ];
    const records: WhoopDayRecord[] = [
      {
        date: '2026-01-10',
        hrvMs: 70,
        rhrBpm: 58,
        asleepMin: 450,
        remMin: 105,
        deepMin: 80,
        lightMin: 265,
        awakeMin: 20,
      },
      { date: '2026-01-11', hrvMs: 48, rhrBpm: 52, asleepMin: 420 },
      { date: '2026-01-12', sleepOnset: '2026-01-11T23:00:00', wakeOnset: '2026-01-12T07:00:00' },
      { date: '2026-01-13', remMin: 90, deepMin: 80, lightMin: 270 },
    ];
    const merged = mergeWhoopIntoWearableDaily(records, existing);
    expect(merged.map((d) => d.date)).toEqual(['2026-01-05', '2026-01-10', '2026-01-11', '2026-01-12', '2026-01-13']);
    const day10 = merged.find((d) => d.date === '2026-01-10')!;
    expect(day10.morningHRV).toBe(55); // существующее значение приоритетнее
    expect(day10.sleepHours).toBe(6);
    expect(day10.restingHR).toBe(58); // пустое поле заполнено
    expect(day10.source).toBe('health_connect');
    expect(day10.steps).toBe(8000);
    expect(day10.whoop).toMatchObject({
      hrvMs: 40, // существующий whoop-блок не перезаписан
      rhrBpm: 58,
      asleepMin: 450,
      remMin: 105,
      deepMin: 80,
      lightMin: 265,
      awakeMin: 20,
    });
    const day11 = merged.find((d) => d.date === '2026-01-11')!;
    expect(day11).toMatchObject({
      morningHRV: 48,
      restingHR: 52,
      sleepHours: 7,
      source: 'garmin_import',
    });
    expect(day11.whoop).toMatchObject({ hrvMs: 48, rhrBpm: 52, asleepMin: 420 });
    // Часы сна из onset/wake (8 ч) и из суммы стадий (440 мин → 7.3 ч).
    expect(merged.find((d) => d.date === '2026-01-12')!.sleepHours).toBe(8);
    expect(merged.find((d) => d.date === '2026-01-13')!.sleepHours).toBe(7.3);
    // Существующий день без Whoop-записи сохранён как есть.
    expect(merged.find((d) => d.date === '2026-01-05')).toEqual({ date: '2026-01-05', restingHR: 61 });
  });

  it('принимает один дневной срез и null; игнорирует записи с невалидной датой', () => {
    const single = mergeWhoopIntoWearableDaily([{ date: '2026-01-11', hrvMs: 50 }], {
      date: '2026-01-09',
      restingHR: 60,
    });
    expect(single.map((d) => d.date)).toEqual(['2026-01-09', '2026-01-11']);
    expect(single[0].restingHR).toBe(60);
    expect(single[1].morningHRV).toBe(50);
    const fromNull = mergeWhoopIntoWearableDaily([{ date: '2026-01-11', rhrBpm: 51 }], null);
    expect(fromNull).toHaveLength(1);
    expect(fromNull[0].restingHR).toBe(51);
    const withBad = mergeWhoopIntoWearableDaily(
      [
        { date: '2026-02-31', hrvMs: 50 },
        { date: '2026-01-11', hrvMs: 50 },
      ],
      [],
    );
    expect(withBad.map((d) => d.date)).toEqual(['2026-01-11']);
  });

  it('история ограничена WEARABLE_HISTORY_MAX_DAYS, старые даты отбрасываются', () => {
    expect(WEARABLE_HISTORY_MAX_DAYS).toBe(180);
    const records: WhoopDayRecord[] = Array.from({ length: 190 }, (_, i) => ({
      date: shiftIsoDate('2026-01-01', i),
      hrvMs: 50 + (i % 5),
    }));
    const merged = mergeWhoopIntoWearableDaily(records, []);
    expect(merged).toHaveLength(WEARABLE_HISTORY_MAX_DAYS);
    expect(merged[0].date).toBe(shiftIsoDate('2026-01-01', 10));
    expect(merged[merged.length - 1].date).toBe(shiftIsoDate('2026-01-01', 189));
  });
});
