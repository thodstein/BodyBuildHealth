import { beforeEach, describe, expect, it } from 'vitest';
import {
  exportDiaryCSV,
  importDiaryCSV,
  parseDiaryCSV,
  readDiaryV2,
  writeDiaryV2,
  type DiaryMealItem,
} from '../diary-storage-v2';

beforeEach(() => {
  localStorage.clear();
});

const fullItem: DiaryMealItem = {
  name: 'Овсянка, "сухая"',
  kcal: 367,
  p: 13,
  f: 6,
  c: 60,
  qty: 40,
  foodId: 'oats_dry',
  foodState: 'dry',
  source: 'db',
  time: '08:15',
  barcode: '4600000000001',
  micros: { sugar_g: 1.2, sodium_mg: 2, fiber_g: 10 },
};

const HEADER = 'Date,Meal,Food,Qty (g),Kcal,Protein (g),Fat (g),Carbs (g)';

describe('diary CSV: round-trip export → import', () => {
  it('сохраняет все поля записи: micros, foodState, время, источник, штрихкод, кавычки/запятые', () => {
    writeDiaryV2({
      '2026-01-05': {
        meals: {
          Завтрак: [fullItem],
          'Обед, поздний': [{ name: 'Рис', kcal: 130, p: 2.7, f: 0.3, c: 28, qty: 200, time: '13:30' }],
        },
      },
    });
    const csv = exportDiaryCSV();
    expect(csv).toContain('Date,Meal,Food,Qty');
    expect(csv).toContain('Micros');

    localStorage.clear();
    const result = importDiaryCSV(csv);
    expect(result).toMatchObject({ success: true, imported: 2, skipped: 0, duplicates: 0, days: 1 });
    const data = readDiaryV2();
    expect(data['2026-01-05'].meals['Завтрак']).toHaveLength(1);
    expect(data['2026-01-05'].meals['Завтрак'][0]).toEqual(fullItem);
    expect(data['2026-01-05'].meals['Обед, поздний'][0]).toMatchObject({
      name: 'Рис',
      qty: 200,
      kcal: 130,
      time: '13:30',
    });
  });

  it('формульная защита Excel не портит название при обратном импорте', () => {
    writeDiaryV2({
      '2026-01-06': { meals: { Обед: [{ ...fullItem, name: '=SUM(A1:A2)', qty: 100 }] } },
    });
    const csv = exportDiaryCSV();
    expect(csv).toContain(`"'=SUM(A1:A2)"`);
    localStorage.clear();
    const result = importDiaryCSV(csv);
    expect(result.success).toBe(true);
    expect(readDiaryV2()['2026-01-06'].meals['Обед'][0].name).toBe('=SUM(A1:A2)');
  });

  it('старый 8-колоночный CSV (без Time/FoodId/...) тоже читается', () => {
    const csv = `${HEADER}\n"2026-01-07","Обед","Курица (варёная)","150","247.5","46.5","5.4","0"`;
    const parsed = parseDiaryCSV(csv);
    expect(parsed.error).toBeUndefined();
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].item).toEqual({
      name: 'Курица (варёная)',
      kcal: 247.5,
      p: 46.5,
      f: 5.4,
      c: 0,
      qty: 150,
    });
  });
});

describe('diary CSV: валидация строк и предпросмотр', () => {
  it('битые строки уходят в skipped с причиной и номером строки, валидные импортируются', () => {
    const csv = [
      HEADER,
      `"2026-01-02","Обед","Рис","150","195","4","0.5","42"`, // валидная (строка 2)
      `"2026-13-40","Обед","Рис","150","195","4","0.5","42"`, // строка 3 — дата
      `"2026-01-02","","Рис","150","195","4","0.5","42"`, // строка 4 — пустой приём
      `"2026-01-02","Обед","","150","195","4","0.5","42"`, // строка 5 — пустое имя
      `"2026-01-02","Обед","Рис","150","oops","4","0.5","42"`, // строка 6 — КБЖУ
      `"2026-01-02","Обед","Рис","-5","195","4","0.5","42"`, // строка 7 — количество
      `"2026-01-02","Обед","Минус","100","-10","4","0.5","42"`, // строка 8 — отрицательные ккал
    ].join('\n');
    const preview = parseDiaryCSV(csv);
    expect(preview.error).toBeUndefined();
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0].line).toBe(2);
    expect(preview.days).toEqual(['2026-01-02']);
    expect(preview.totalItems).toBe(1);
    expect(preview.skipped.map((s) => s.line)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(preview.skipped[0].reason).toContain('дата');
    expect(preview.skipped[3].reason).toContain('КБЖУ');

    const result = importDiaryCSV(csv);
    expect(result).toMatchObject({ success: true, imported: 1, skipped: 6, days: 1 });
    expect(readDiaryV2()['2026-01-02'].meals['Обед']).toHaveLength(1);
  });

  it('неверная шапка или пустой файл → ошибка, дневник не тронут', () => {
    expect(parseDiaryCSV('').error).toContain('пуст');
    const bad = parseDiaryCSV('Foo,Bar\n1,2');
    expect(bad.error).toContain('шапка');
    const res = importDiaryCSV('Foo,Bar\n1,2');
    expect(res.success).toBe(false);
    expect(res.error).toBeTruthy();
    expect(readDiaryV2()).toEqual({});
    const noRows = importDiaryCSV(`${HEADER}\n"bad","row","x","1","2","3","4","5"`);
    expect(noRows.success).toBe(false);
    expect(noRows.skipped).toBe(1);
  });

  it('битый JSON в Micros не ломает строку — импорт без микро', () => {
    const csv = `${HEADER},Micros\n"2026-01-03","Обед","Рис","100","130","2.7","0.3","28","{not json"`;
    const preview = parseDiaryCSV(csv);
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0].item.micros).toBeUndefined();
  });

  it('BOM и CRLF не мешают разбору', () => {
    const csv = `\uFEFF${HEADER}\r\n"2026-01-04","Завтрак","Каша","100","80","3","1","15"\r\n`;
    const preview = parseDiaryCSV(csv);
    expect(preview.error).toBeUndefined();
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0].item.name).toBe('Каша');
  });
});

describe('diary CSV: политика слияния', () => {
  it('повторный импорт того же CSV не удваивает позиции (дубликаты пропускаются)', () => {
    writeDiaryV2({
      '2026-02-01': { meals: { Завтрак: [fullItem] } },
    });
    const csv = exportDiaryCSV();
    const second = importDiaryCSV(csv);
    expect(second).toMatchObject({ success: true, imported: 0, duplicates: 1, days: 0 });
    expect(readDiaryV2()['2026-02-01'].meals['Завтрак']).toHaveLength(1);

    // Другой приём/позиция добавляются к существующему дню, не заменяя его.
    const extra = `${HEADER}\n"2026-02-01","Ужин","Рыба","150","200","30","8","0"`;
    const third = importDiaryCSV(extra);
    expect(third).toMatchObject({ success: true, imported: 1, duplicates: 0, days: 1 });
    const day = readDiaryV2()['2026-02-01'];
    expect(day.meals['Завтрак']).toHaveLength(1);
    expect(day.meals['Ужин']).toHaveLength(1);
  });

  it('skipDuplicates: false позволяет принудительно добавить дубликат', () => {
    writeDiaryV2({ '2026-02-02': { meals: { Обед: [{ name: 'Рис', kcal: 130, p: 2.7, f: 0.3, c: 28, qty: 100 }] } } });
    const csv = exportDiaryCSV();
    const res = importDiaryCSV(csv, { skipDuplicates: false });
    expect(res.imported).toBe(1);
    expect(res.duplicates).toBe(0);
    expect(readDiaryV2()['2026-02-02'].meals['Обед']).toHaveLength(2);
  });
});
