/**
 * Интеграция табличной реконструкции в OCR-путь бланков.
 *
 * Tesseract замокан: проверяем, что для purpose='labs' движок просят вернуть
 * blocks, слова с боксами восстанавливают таблицу даже при перемешанном
 * текстовом слое, а без blocks/слов остаётся прежний текстовый fallback.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ocrState = vi.hoisted(() => ({
  text: '',
  blocks: null as unknown,
  calls: [] as Array<{ args: unknown[] }>,
}));

vi.mock('../app-platform', () => ({
  isNativeApp: () => true,
  isCapacitorNative: () => true,
  isDesktopApp: () => false,
}));

vi.mock('tesseract.js', () => ({
  createWorker: vi.fn(async () => ({
    setParameters: vi.fn(async () => {}),
    recognize: vi.fn(async (...args: unknown[]) => {
      ocrState.calls.push({ args });
      return { data: { text: ocrState.text, blocks: ocrState.blocks } };
    }),
    terminate: vi.fn(async () => {}),
  })),
}));

import { parseLabTextFromWords, labTableTextFromWords } from '../lab-auto-parser';
import { recognizeImageLayoutOffline, recognizeImageTextOffline, processUploadedFile } from '../ocr-engine';
import type { OcrWord } from '../ocr-table-layout';

function cellWords(text: string, x0: number, y0: number): OcrWord[] {
  let x = x0;
  return text.split(' ').map((token) => {
    const width = Math.max(6, token.length * 8);
    const word: OcrWord = { text: token, x0, y0, x1: x + width, y1: y0 + 18, confidence: 94 };
    x += width + 5;
    return word;
  });
}

function buildBlocks(rows: Array<Array<string | null>>, columns: number[]): unknown[] {
  const lines = rows.map((cells, rowIndex) => {
    const y0 = 100 + rowIndex * 34;
    const words: OcrWord[] = [];
    cells.forEach((cell, columnIndex) => {
      if (!cell || columnIndex >= columns.length) return;
      words.push(...cellWords(cell, columns[columnIndex], y0));
    });
    return {
      words: words.map((word) => ({
        text: word.text,
        confidence: word.confidence,
        bbox: { x0: word.x0, y0: word.y0, x1: word.x1, y1: word.y1 },
      })),
    };
  });
  return [{ paragraphs: [{ lines }] }];
}

const TABLE_ROWS = [
  ['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'],
  ['Креатинин', '92', 'мкмоль/л', '62-106'],
  ['ТТГ', '2,1', 'мЕд/л', '0,4-4,0'],
  ['Ферритин', '>1000', 'нг/мл', '30-400'],
];
const TABLE_COLUMNS = [40, 340, 440, 560];

describe('Табличная реконструкция в OCR-пути бланков', () => {
  beforeEach(() => {
    ocrState.text = '';
    ocrState.blocks = null;
    ocrState.calls.length = 0;
  });

  afterEach(() => {
    ocrState.text = '';
    ocrState.blocks = null;
    ocrState.calls.length = 0;
    vi.clearAllMocks();
  });

  it('для бланка запрашивает blocks и восстанавливает таблицу из перемешанного текста', async () => {
    // Текстовый слой как при колоночном обходе: строки таблицы не совпадают.
    ocrState.text = [
      'Глюкоза Креатинин ТТГ Ферритин',
      '5,4 92 2,1 >1000',
      'ммоль/л мкмоль/л мЕд/л нг/мл',
      '3,9-5,5 62-106 0,4-4,0 30-400',
    ].join('\n');
    ocrState.blocks = buildBlocks(TABLE_ROWS, TABLE_COLUMNS);

    const file = new File(['x'.repeat(64)], 'lab-table.jpg', { type: 'image/jpeg' });
    const result = await processUploadedFile(file, { purpose: 'labs' });

    const firstCallArgs = ocrState.calls[0].args;
    expect(firstCallArgs).toHaveLength(3);
    expect(firstCallArgs[2]).toEqual({ text: true, blocks: true });

    const byCode = new Map(result.labs.map((lab) => [lab.code, lab]));
    expect(byCode.get('GLU')).toMatchObject({ value: 5.4, refLow: 3.9, refHigh: 5.5 });
    expect(byCode.get('CREATININE')).toMatchObject({ value: 92, refLow: 62, refHigh: 106 });
    expect(byCode.get('TSH')).toMatchObject({ value: 2.1, refLow: 0.4, refHigh: 4 });
    const ferritin = byCode.get('FERRITIN');
    expect(ferritin).toBeDefined();
    expect(ferritin!.value).toBe(1000);
    expect(ferritin!.bound).toBe('>');
    expect(ferritin!.refLow).toBe(30);
    expect(ferritin!.refHigh).toBe(400);
    expect(ferritin!.isAbnormal).toBe(true);
  });

  it('без blocks в ответе движка остаётся текстовый fallback', async () => {
    ocrState.text = [
      'ИНВИТРО',
      'Наименование\tРезультат\tРеференс\tЕдиницы',
      'АЛТ\t35\t<41\tЕ/л',
      'Глюкоза\t5,4\t3,9-5,5\tммоль/л',
    ].join('\n');
    ocrState.blocks = null;

    const file = new File(['x'.repeat(64)], 'lab-text-fallback.jpg', { type: 'image/jpeg' });
    const result = await processUploadedFile(file, { purpose: 'labs' });

    expect(result.labs.map((lab) => lab.code)).toEqual(expect.arrayContaining(['ALT', 'GLU']));
    expect(result.labs.find((lab) => lab.code === 'GLU')).toMatchObject({
      value: 5.4,
      refLow: 3.9,
      refHigh: 5.5,
    });
  });

  it('питание не запрашивает blocks и получает пустой список слов', async () => {
    ocrState.text = 'Курица 200 г 330 ккал Б:40 Ж:10 У:0';
    const file = new File(['x'.repeat(64)], 'food.jpg', { type: 'image/jpeg' });
    const layout = await recognizeImageLayoutOffline(file, 60_000, undefined, 'nutrition');
    expect(ocrState.calls[0].args).toHaveLength(1);
    expect(layout).toEqual({ text: ocrState.text, words: [] });
  });

  it('recognizeImageTextOffline остаётся строковой обёрткой (обратная совместимость)', async () => {
    ocrState.text = 'АЛТ 35 Е/л 0-41';
    const file = new File(['x'.repeat(64)], 'compat.jpg', { type: 'image/jpeg' });
    const text = await recognizeImageTextOffline(file, 60_000, undefined, 'labs');
    expect(text).toBe('АЛТ 35 Е/л 0-41');
  });

  it('parseLabTextFromWords разбирает геометрию тем же табличным парсером', () => {
    const words = TABLE_ROWS.flatMap((cells, rowIndex) =>
      cells.flatMap((cell, columnIndex) =>
        cell ? cellWords(cell, TABLE_COLUMNS[columnIndex], 100 + rowIndex * 34) : [],
      ),
    );
    const tabText = labTableTextFromWords(words);
    expect(tabText).toContain('Глюкоза\t5.4\tммоль/л\t3.9-5.5');
    expect(tabText).toContain('Ферритин\t>1000\tнг/мл\t30-400');

    const results = parseLabTextFromWords(words);
    const glu = results.find((r) => r.marker === 'GLU' || r.marker === 'GLUCOSE');
    expect(glu).toMatchObject({ value: 5.4, unit: 'ммоль/л', refLow: 3.9, refHigh: 5.5, isAbnormal: false });
    const ferritin = results.find((r) => r.marker === 'FERRITIN');
    expect(ferritin).toMatchObject({ value: 1000, bound: '>', refLow: 30, refHigh: 400, isAbnormal: true });
  });

  it('parseLabTextFromWords без слов и с неизвестным маркером ничего не выдумывает', () => {
    expect(parseLabTextFromWords([])).toEqual([]);
    const words = cellWords('НеизвестныйМаркер', 40, 100).concat(cellWords('123', 300, 100));
    const results = parseLabTextFromWords(words);
    // Неизвестное имя не превращается в выдуманный показатель.
    expect(results.every((r) => r.marker !== 'UNKNOWN')).toBe(true);
  });
});
