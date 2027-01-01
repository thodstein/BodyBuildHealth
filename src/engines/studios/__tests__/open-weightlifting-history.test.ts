/**
 * Тесты истории ТА из OpenWeightlifting-подобных CSV (D-20, волна 30):
 * парсинг (`,`/`;`, кавычки RFC 4180, RU/EN-заголовки, lbs→kg, три формата
 * дат), пропуск битых строк с причинами, сводка PR, слияние/дедуп/лимит,
 * хранилище `he_ta_open_history_v1` и отсутствие UTC-срезов дат.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_OPEN_HISTORY_ENTRIES,
  MAX_OPEN_HISTORY_WARNINGS,
  OPEN_HISTORY_KEY,
  TaOpenHistoryError,
  loadOpenHistory,
  mergeOpenHistory,
  normalizeTaDate,
  parseOpenWeightliftingCsv,
  saveOpenHistory,
  summarizeOpenHistory,
  type TaOpenHistoryEntry,
} from '../open-weightlifting-history';

function catchTaError(fn: () => unknown): TaOpenHistoryError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(TaOpenHistoryError);
    return error as TaOpenHistoryError;
  }
  throw new Error('Ожидалась ошибка TaOpenHistoryError');
}

describe('open-weightlifting: normalizeTaDate', () => {
  it('приоритет форматов: ISO → DD.MM.YYYY → MM/DD/YYYY (US), fallback DD/MM при первом > 12', () => {
    expect(normalizeTaDate('2026-05-01')).toBe('2026-05-01');
    expect(normalizeTaDate('2026-05-01T18:30:00Z')).toBe('2026-05-01');
    expect(normalizeTaDate('2026-05-01 12:00')).toBe('2026-05-01');
    expect(normalizeTaDate(' 2.5.2026 ')).toBe('2026-05-02');
    expect(normalizeTaDate('02.05.2026')).toBe('2026-05-02');
    expect(normalizeTaDate('05/03/2026')).toBe('2026-05-03');
    expect(normalizeTaDate('13/05/2026')).toBe('2026-05-13');
    expect(normalizeTaDate('12/31/2026')).toBe('2026-12-31');
    // Невозможные даты и мусор → null.
    expect(normalizeTaDate('2026-02-31')).toBeNull();
    expect(normalizeTaDate('31.02.2026')).toBeNull();
    expect(normalizeTaDate('02/30/2026')).toBeNull();
    expect(normalizeTaDate('2026-13-01')).toBeNull();
    expect(normalizeTaDate('13/14/2026')).toBeNull();
    expect(normalizeTaDate('')).toBeNull();
    expect(normalizeTaDate('вчера')).toBeNull();
  });
});

describe('open-weightlifting: parseOpenWeightliftingCsv — валидные таблицы', () => {
  it('запятая, EN-заголовки, unit kg/lbs, bodyweight/age/name, даты трёх форматов', () => {
    const csv = [
      'Date,Exercise,Weight,Reps,Unit,Bodyweight,Age,Name',
      '2026-01-10,Snatch,95,1,kg,85.5,24,Иванов Иван',
      '2026-01-10,Clean & Jerk,120,2,kg,85.5,24,Иванов Иван',
      '15.01.2026,Snatch,100,1,kg,,,',
      '01/17/2026,Clean & Jerk,265,1,lbs,200,25,Петров',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.entries).toHaveLength(4);
    expect(result.entries[0]).toEqual({
      date: '2026-01-10',
      exercise: 'Snatch',
      weightKg: 95,
      reps: 1,
      unit: 'kg',
      bodyweightKg: 85.5,
      age: 24,
      name: 'Иванов Иван',
    });
    expect(result.entries[1]).toEqual({
      date: '2026-01-10',
      exercise: 'Clean & Jerk',
      weightKg: 120,
      reps: 2,
      unit: 'kg',
      bodyweightKg: 85.5,
      age: 24,
      name: 'Иванов Иван',
    });
    expect(result.entries[2]).toEqual({
      date: '2026-01-15',
      exercise: 'Snatch',
      weightKg: 100,
      reps: 1,
      unit: 'kg',
    });
    expect('bodyweightKg' in result.entries[2]).toBe(false);
    expect('age' in result.entries[2]).toBe(false);
    expect('name' in result.entries[2]).toBe(false);
    // 265 lb × 0.45359237 = 120.20197805 → 120.2 кг; тело 200 lb → 90.72 кг.
    expect(result.entries[3]).toEqual({
      date: '2026-01-17',
      exercise: 'Clean & Jerk',
      weightKg: 120.2,
      reps: 1,
      unit: 'lb',
      bodyweightKg: 90.72,
      age: 25,
      name: 'Петров',
    });
  });

  it('точка с запятой, RU-заголовки, десятичная запятая, BOM и CRLF', () => {
    const csv =
      '\uFEFF' +
      [
        'Дата;Упражнение;Вес;Повторы;Единицы;Вес тела;Возраст;Имя',
        '20.02.2026;"Рывок";102,5;1;кг;88,2;22;Сидоров',
        '21.02.2026;Толчок;125;2;kg;;;',
      ].join('\r\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.entries).toEqual([
      {
        date: '2026-02-20',
        exercise: 'Рывок',
        weightKg: 102.5,
        reps: 1,
        unit: 'kg',
        bodyweightKg: 88.2,
        age: 22,
        name: 'Сидоров',
      },
      { date: '2026-02-21', exercise: 'Толчок', weightKg: 125, reps: 2, unit: 'kg' },
    ]);
  });

  it('кавычки RFC 4180: запятая, удвоенная кавычка и перенос строки внутри поля', () => {
    const csv = [
      'date,exercise,weight,reps,unit',
      '2026-03-01,"Snatch, power",80,1,kg',
      '2026-03-02,"Clean ""Hang"" Pull",140,1,kg',
      '2026-03-03,"Jerk\nfrom rack",150,1,kg',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.entries.map((e) => e.exercise)).toEqual(['Snatch, power', 'Clean "Hang" Pull', 'Jerk from rack']);
    expect(result.entries.map((e) => e.weightKg)).toEqual([80, 140, 150]);
  });

  it('lbs из колонки units (lb/lbs/LBS./pounds) конвертируются в кг по 0.45359237', () => {
    const csv = [
      'date,exercise,weight,reps,unit',
      '2026-04-01,Snatch,225,1,lbs',
      '2026-04-02,Snatch,225,1,lb',
      '2026-04-03,Snatch,225,1,LBS.',
      '2026-04-04,Snatch,225,1,pounds',
      '2026-04-05,Snatch,225,1,kg',
      '2026-04-06,Snatch,225,1,кг',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.entries.map((e) => e.weightKg)).toEqual([102.06, 102.06, 102.06, 102.06, 225, 225]);
    expect(result.entries.map((e) => e.unit)).toEqual(['lb', 'lb', 'lb', 'lb', 'kg', 'kg']);
  });

  it('единицы из заголовка: Weight (lbs) конвертирует, BodyweightKg остаётся кг', () => {
    const csv = [
      'date,exercise,weight (lbs),reps,bodyweightkg',
      '2026-04-01,Snatch,225,1,90',
      '2026-04-02,Snatch,135.5,1,',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.entries).toEqual([
      { date: '2026-04-01', exercise: 'Snatch', weightKg: 102.06, reps: 1, unit: 'lb', bodyweightKg: 90 },
      { date: '2026-04-02', exercise: 'Snatch', weightKg: 61.46, reps: 1, unit: 'lb' },
    ]);
  });

  it('заголовки веса Weight (kg) и WeightKg распознаются как килограммы', () => {
    const paren = parseOpenWeightliftingCsv('date,exercise,weight (kg),reps\n2026-04-10,Snatch,101,1');
    expect(paren.entries).toEqual([{ date: '2026-04-10', exercise: 'Snatch', weightKg: 101, reps: 1, unit: 'kg' }]);
    const compact = parseOpenWeightliftingCsv('date,exercise,weightkg,reps\n2026-04-11,Clean,102.5,1');
    expect(compact.entries).toEqual([{ date: '2026-04-11', exercise: 'Clean', weightKg: 102.5, reps: 1, unit: 'kg' }]);
  });

  it('алиасы заголовков: movement/lift, rep, units, bodyweight, name, case/пробелы не значимы', () => {
    const csv = [
      'Дата, MOVEMENT , ВЕС, rep, unit, Body Weight, AGE, Name',
      '2026-07-01,Snatch,90,1,kg,80,30,Тест',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.entries).toEqual([
      {
        date: '2026-07-01',
        exercise: 'Snatch',
        weightKg: 90,
        reps: 1,
        unit: 'kg',
        bodyweightKg: 80,
        age: 30,
        name: 'Тест',
      },
    ]);
  });

  it('строки с пустыми ячейками внутри таблицы пропускаются, пустые строки игнорируются', () => {
    const csv = ['date,exercise,weight,reps', '2026-08-01,Snatch,90,1', '', '   ', '2026-08-02,Clean,120,1'].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.entries).toHaveLength(2);
  });
});

describe('open-weightlifting: parseOpenWeightliftingCsv — пропуски и ошибки', () => {
  it('битые строки → skipped со счётчиком и причинами в warnings', () => {
    const csv = [
      'date,exercise,weight,reps,unit',
      '2026-02-31,Snatch,100,1,kg',
      '31.02.2026,Snatch,100,1,kg',
      '2026-06-01,,100,1,kg',
      ',Snatch,100,1,kg',
      '2026-06-02,Snatch,,1,kg',
      '2026-06-03,Snatch,abc,1,kg',
      '2026-06-04,Snatch,-5,1,kg',
      '2026-06-05,Snatch,100,0,kg',
      '2026-06-06,Snatch,100,1.5,kg',
      '2026-06-07,Snatch,100,1,stone',
      '2026-06-08,Snatch,100,1,kg',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(10);
    expect(result.entries).toEqual([{ date: '2026-06-08', exercise: 'Snatch', weightKg: 100, reps: 1, unit: 'kg' }]);
    expect(result.warnings).toHaveLength(10);
    expect(result.warnings[0]).toMatch(/Строка 2.*дата/);
    expect(result.warnings[1]).toMatch(/Строка 3.*дата/);
    expect(result.warnings[2]).toMatch(/Строка 4.*упражнение/);
    expect(result.warnings[3]).toMatch(/Строка 5.*дат/);
    expect(result.warnings[4]).toMatch(/Строка 6.*вес/);
    expect(result.warnings[5]).toMatch(/Строка 7.*вес/);
    expect(result.warnings[6]).toMatch(/Строка 8.*вес/);
    expect(result.warnings[7]).toMatch(/Строка 9.*повторы/);
    expect(result.warnings[8]).toMatch(/Строка 10.*повторы/);
    expect(result.warnings[9]).toMatch(/Строка 11.*единицы/);
  });

  it('невалидные опциональные поля (вес тела/возраст) не валят строку: поле пропускается с предупреждением', () => {
    const csv = [
      'date,exercise,weight,reps,bodyweight,age,name',
      '2026-06-09,Snatch,100,1,abc,999,',
      '2026-06-10,Snatch,110,1,90,0,  Имя  ',
    ].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(0);
    expect(result.entries).toEqual([
      { date: '2026-06-09', exercise: 'Snatch', weightKg: 100, reps: 1, unit: 'kg' },
      { date: '2026-06-10', exercise: 'Snatch', weightKg: 110, reps: 1, unit: 'kg', bodyweightKg: 90, name: 'Имя' },
    ]);
    expect(result.warnings).toHaveLength(3);
    expect(result.warnings[0]).toMatch(/Строка 2.*вес тела/);
    expect(result.warnings[1]).toMatch(/Строка 2.*возраст/);
    expect(result.warnings[2]).toMatch(/Строка 3.*возраст/);
  });

  it('все строки битые → entries [], skipped > 0 (не ошибка)', () => {
    const csv = ['date,exercise,weight,reps', '2026-02-31,Snatch,100,1', 'garbage,row,1,2'].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.entries).toEqual([]);
    expect(result.skipped).toBe(2);
    expect(result.warnings).toHaveLength(2);
  });

  it('warnings ограничены MAX_OPEN_HISTORY_WARNINGS с итоговой строкой', () => {
    const rows = Array.from({ length: MAX_OPEN_HISTORY_WARNINGS + 5 }, () => 'bad-row');
    const csv = ['date,exercise,weight,reps', ...rows].join('\n');
    const result = parseOpenWeightliftingCsv(csv);
    expect(result.skipped).toBe(MAX_OPEN_HISTORY_WARNINGS + 5);
    expect(result.warnings).toHaveLength(MAX_OPEN_HISTORY_WARNINGS + 1);
    expect(result.warnings[MAX_OPEN_HISTORY_WARNINGS]).toContain('и ещё 5');
  });

  it('пустой текст → TaOpenHistoryError(empty)', () => {
    for (const empty of ['', '   \n\t  ', '\uFEFF']) {
      const err = catchTaError(() => parseOpenWeightliftingCsv(empty));
      expect(err.code).toBe('empty');
      expect(err.message).toMatch(/пуст/i);
    }
  });

  it('нет обязательных колонок → TaOpenHistoryError(no-header) с перечнем', () => {
    const err = catchTaError(() => parseOpenWeightliftingCsv('foo,bar\n1,2'));
    expect(err.code).toBe('no-header');
    expect(err.message).toContain('date/дата');
    expect(err.message).toContain('exercise/упражнение');
    expect(err.message).toContain('weight/вес');
    expect(err.message).toContain('reps/повторы');

    const parcial = catchTaError(() => parseOpenWeightliftingCsv('date,exercise,weight\n2026-01-01,Snatch,100'));
    expect(parcial.code).toBe('no-header');
    expect(parcial.message).toContain('reps/повторы');
    expect(parcial.message).not.toContain('date/дата');
  });

  it('только заголовок → TaOpenHistoryError(no-rows)', () => {
    const err = catchTaError(() => parseOpenWeightliftingCsv('date,exercise,weight,reps\n\n  \n'));
    expect(err.code).toBe('no-rows');
    expect(err.message).toMatch(/заголовок/i);
  });

  it('сломанные кавычки → TaOpenHistoryError(bad-row)', () => {
    const unclosed = catchTaError(() =>
      parseOpenWeightliftingCsv('date,exercise,weight,reps\n"2026-01-01,Snatch,100,1'),
    );
    expect(unclosed.code).toBe('bad-row');
    expect(unclosed.message).toMatch(/Строка 2.*незакрытая кавычка/);

    const afterQuote = catchTaError(() =>
      parseOpenWeightliftingCsv('date,exercise,weight,reps\n"2026-01-01"x,Snatch,100,1'),
    );
    expect(afterQuote.code).toBe('bad-row');
    expect(afterQuote.message).toMatch(/Строка 2.*закрывающей кавычки/);

    const innerQuote = catchTaError(() =>
      parseOpenWeightliftingCsv('date,exercise,weight,reps\n2026-01-01,Sn"atch,100,1'),
    );
    expect(innerQuote.code).toBe('bad-row');
    expect(innerQuote.message).toMatch(/Строка 2.*кавычка внутри/);
  });
});

describe('open-weightlifting: summarizeOpenHistory', () => {
  it('несколько упражнений, PR по весу, tie-break по повторам и ранней дате', () => {
    const entries: TaOpenHistoryEntry[] = [
      { date: '2026-01-10', exercise: 'Snatch', weightKg: 100, reps: 1 },
      { date: '2026-02-10', exercise: 'snatch', weightKg: 100, reps: 2 },
      { date: '2026-02-05', exercise: 'Snatch', weightKg: 100, reps: 2 },
      { date: '2026-03-01', exercise: 'Snatch', weightKg: 100, reps: 2 },
      { date: '2026-01-10', exercise: 'Clean & Jerk', weightKg: 120, reps: 1 },
      { date: '2026-02-01', exercise: 'Clean & Jerk', weightKg: 125, reps: 1 },
    ];
    const summary = summarizeOpenHistory(entries);
    expect(summary.total).toBe(6);
    expect(summary.dateFrom).toBe('2026-01-10');
    expect(summary.dateTo).toBe('2026-03-01');
    expect(summary.exercises).toEqual([
      {
        exercise: 'Snatch',
        attempts: 4,
        bestWeightKg: 100,
        bestRepsAtBest: 2,
        dateFrom: '2026-01-10',
        dateTo: '2026-03-01',
      },
      {
        exercise: 'Clean & Jerk',
        attempts: 2,
        bestWeightKg: 125,
        bestRepsAtBest: 1,
        dateFrom: '2026-01-10',
        dateTo: '2026-02-01',
      },
    ]);
  });

  it('тяжёлый вес важнее повторов: 105×1 лучше 100×5; равный вес → больше повторов', () => {
    const entries: TaOpenHistoryEntry[] = [
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 100, reps: 5 },
      { date: '2026-01-02', exercise: 'Snatch', weightKg: 105, reps: 1 },
      { date: '2026-01-03', exercise: 'Snatch', weightKg: 105, reps: 1 },
    ];
    const summary = summarizeOpenHistory(entries);
    expect(summary.exercises[0].bestWeightKg).toBe(105);
    expect(summary.exercises[0].bestRepsAtBest).toBe(1);
    expect(summary.exercises[0].attempts).toBe(3);
  });

  it('пустой список → нули/null; невалидные записи игнорируются', () => {
    expect(summarizeOpenHistory([])).toEqual({ total: 0, exercises: [], dateFrom: null, dateTo: null });
    const summary = summarizeOpenHistory([
      { date: 'bad', exercise: 'Snatch', weightKg: 100, reps: 1 },
      { date: '2026-01-01', exercise: '   ', weightKg: 100, reps: 1 },
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 0, reps: 1 },
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 100, reps: 0 },
    ]);
    expect(summary).toEqual({ total: 0, exercises: [], dateFrom: null, dateTo: null });
  });

  it('порядок упражнений: попытки убыв., затем лучший вес убыв., затем имя', () => {
    const entries: TaOpenHistoryEntry[] = [
      { date: '2026-01-01', exercise: 'B', weightKg: 100, reps: 1 },
      { date: '2026-01-02', exercise: 'A', weightKg: 120, reps: 1 },
      { date: '2026-01-03', exercise: 'C', weightKg: 100, reps: 1 },
      { date: '2026-01-04', exercise: 'B', weightKg: 100, reps: 2 },
    ];
    const summary = summarizeOpenHistory(entries);
    expect(summary.exercises.map((e) => e.exercise)).toEqual(['B', 'A', 'C']);
  });
});

describe('open-weightlifting: mergeOpenHistory', () => {
  it('дедуп по date|exercise|weightKg|reps: при повторе остаётся existing, вставка не мутирует входы', () => {
    const existing: TaOpenHistoryEntry[] = [
      { date: '2026-01-02', exercise: 'Snatch', weightKg: 100, reps: 1, name: 'Старое' },
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 },
    ];
    const incoming: TaOpenHistoryEntry[] = [
      { date: '2026-01-02', exercise: 'snatch', weightKg: 100, reps: 1, name: 'Новое' },
      { date: '2026-01-03', exercise: 'Clean', weightKg: 120, reps: 1 },
    ];
    const existingSnapshot = JSON.stringify(existing);
    const incomingSnapshot = JSON.stringify(incoming);
    const merged = mergeOpenHistory(existing, incoming);
    expect(JSON.stringify(existing)).toBe(existingSnapshot);
    expect(JSON.stringify(incoming)).toBe(incomingSnapshot);
    expect(merged).toHaveLength(3);
    expect(merged.map((e) => e.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
    expect(merged[1].exercise).toBe('Snatch');
    expect(merged[1].name).toBe('Старое');
    expect(merged[2]).toEqual({ date: '2026-01-03', exercise: 'Clean', weightKg: 120, reps: 1 });
    expect(merged[0]).not.toBe(existing[1]);
  });

  it('дедуп различает повторы и вес: 100×1 и 100×2 — разные записи', () => {
    const merged = mergeOpenHistory(
      [{ date: '2026-01-01', exercise: 'Snatch', weightKg: 100, reps: 1 }],
      [{ date: '2026-01-01', exercise: 'Snatch', weightKg: 100, reps: 2 }],
    );
    expect(merged).toHaveLength(2);
    expect(merged.map((e) => e.reps)).toEqual([1, 2]);
  });

  it('невалидные записи отбрасываются, вес округляется до 0.01 кг', () => {
    const merged = mergeOpenHistory(
      [],
      [
        { date: '2026-01-02', exercise: 'Snatch', weightKg: 100.126, reps: 1 },
        null as unknown as TaOpenHistoryEntry,
        { date: 'bad', exercise: 'Snatch', weightKg: 100, reps: 1 },
        { date: '2026-01-03', exercise: 'Snatch', weightKg: 0, reps: 1 },
        { date: '2026-01-04', exercise: 'Snatch', weightKg: 100, reps: 1.5 },
        { date: '2026-01-01', exercise: 'Snatch', weightKg: 95, reps: 1 },
      ],
    );
    expect(merged).toEqual([
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 95, reps: 1 },
      { date: '2026-01-02', exercise: 'Snatch', weightKg: 100.13, reps: 1 },
    ]);
  });

  it('лимит 5000: при превышении отбрасываются самые старые даты', () => {
    const isoForIndex = (i: number): string => {
      const year = 2000 + Math.floor(i / 336);
      const rem = i % 336;
      const month = Math.floor(rem / 28) + 1;
      const day = (rem % 28) + 1;
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    };
    const make = (offset: number, count: number): TaOpenHistoryEntry[] =>
      Array.from({ length: count }, (_, i) => ({
        date: isoForIndex(offset + i),
        exercise: 'Snatch',
        weightKg: 100,
        reps: 1,
      }));
    const existing = make(0, MAX_OPEN_HISTORY_ENTRIES);
    const incoming = make(MAX_OPEN_HISTORY_ENTRIES, 10);
    const merged = mergeOpenHistory(existing, incoming);
    expect(merged).toHaveLength(MAX_OPEN_HISTORY_ENTRIES);
    expect(merged[0].date).toBe(isoForIndex(10));
    expect(merged[merged.length - 1].date).toBe(isoForIndex(MAX_OPEN_HISTORY_ENTRIES + 9));
    for (let i = 1; i < merged.length; i += 1) {
      expect(merged[i - 1].date <= merged[i].date).toBe(true);
    }
  });
});

describe('open-weightlifting: хранилище he_ta_open_history_v1', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loadOpenHistory: пусто/битый JSON/не массив/мусор — безопасный результат', () => {
    expect(loadOpenHistory()).toEqual([]);
    localStorage.setItem(OPEN_HISTORY_KEY, '{"broken":');
    expect(loadOpenHistory()).toEqual([]);
    localStorage.setItem(OPEN_HISTORY_KEY, JSON.stringify({ entries: [] }));
    expect(loadOpenHistory()).toEqual([]);
    localStorage.setItem(
      OPEN_HISTORY_KEY,
      JSON.stringify([
        { date: '2026-01-02', exercise: 'Snatch', weightKg: 100, reps: 1 },
        null,
        'мусор',
        { date: '2026-02-31', exercise: 'Snatch', weightKg: 100, reps: 1 },
        { date: '2026-01-01', exercise: 'Snatch', weightKg: 0, reps: 1 },
        { date: '2026-01-03', exercise: '', weightKg: 100, reps: 1 },
        { date: '2026-01-04', exercise: 'Clean', weightKg: 120.126, reps: 1, age: 300, unit: 5 },
      ]),
    );
    expect(loadOpenHistory()).toEqual([
      { date: '2026-01-02', exercise: 'Snatch', weightKg: 100, reps: 1 },
      { date: '2026-01-04', exercise: 'Clean', weightKg: 120.13, reps: 1 },
    ]);
  });

  it('saveOpenHistory → loadOpenHistory: нормализация (сортировка/дедуп/валидация) и подтверждение записи', () => {
    const saved = saveOpenHistory([
      { date: '2026-01-03', exercise: 'Clean', weightKg: 120, reps: 1 },
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 },
      { date: '2026-01-03', exercise: 'clean', weightKg: 120, reps: 1 },
      { date: 'bad', exercise: 'Snatch', weightKg: 100, reps: 1 },
      null as unknown as TaOpenHistoryEntry,
    ]);
    expect(saved).toBe(true);
    const raw = localStorage.getItem(OPEN_HISTORY_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw as string)).toEqual([
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 },
      { date: '2026-01-03', exercise: 'Clean', weightKg: 120, reps: 1 },
    ]);
    expect(loadOpenHistory()).toEqual([
      { date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 },
      { date: '2026-01-03', exercise: 'Clean', weightKg: 120, reps: 1 },
    ]);
  });

  it('ошибка записи (квота): saveOpenHistory → false, прежние данные не теряются', () => {
    expect(saveOpenHistory([{ date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 }])).toBe(true);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(saveOpenHistory([{ date: '2026-02-01', exercise: 'Clean', weightKg: 120, reps: 1 }])).toBe(false);
    spy.mockRestore();
    expect(loadOpenHistory()).toEqual([{ date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 }]);
  });

  it('тихая потеря записи (обратное чтение не совпало) → false', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => undefined);
    expect(saveOpenHistory([{ date: '2026-01-01', exercise: 'Snatch', weightKg: 90, reps: 1 }])).toBe(false);
    spy.mockRestore();
  });

  it('ошибка чтения хранилища → loadOpenHistory возвращает []', () => {
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(loadOpenHistory()).toEqual([]);
    spy.mockRestore();
  });

  it('в исходнике движка нет UTC-срезов дат: только канон core/local-date', () => {
    const source = readFileSync(
      join(process.cwd(), 'src', 'engines', 'studios', 'open-weightlifting-history.ts'),
      'utf8',
    );
    expect(source).not.toContain('toISOString');
    expect(source).toContain("from '../../core/local-date'");
  });
});
