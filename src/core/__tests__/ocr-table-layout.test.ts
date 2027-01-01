import { describe, expect, it } from 'vitest';
import {
  extractOcrWordsFromTesseract,
  labTableLinesToTabText,
  mapTableRowsToLabLines,
  reconstructTableRows,
  wordsToLabLines,
  type OcrTableRow,
  type OcrWord,
} from '../ocr-table-layout';

interface CellOptions {
  height?: number;
  gap?: number;
  confidence?: number;
}

function cellWords(text: string, x0: number, y0: number, opts?: CellOptions): OcrWord[] {
  const height = opts?.height ?? 18;
  const gap = opts?.gap ?? 5;
  const confidence = opts?.confidence ?? 92;
  let x = x0;
  return text
    .split(' ')
    .filter(Boolean)
    .map((token) => {
      const width = Math.max(6, token.length * 8);
      const word: OcrWord = { text: token, x0: x, y0, x1: x + width, y1: y0 + height, confidence };
      x += width + gap;
      return word;
    });
}

function rowWords(cells: Array<string | null>, columns: number[], y0: number, opts?: CellOptions): OcrWord[] {
  const words: OcrWord[] = [];
  cells.forEach((cell, index) => {
    if (!cell || index >= columns.length) return;
    words.push(...cellWords(cell, columns[index], y0, opts));
  });
  return words;
}

function word(
  text: string,
  x0: number,
  y0: number,
  opts?: { confidence?: number; width?: number; height?: number },
): OcrWord {
  const width = opts?.width ?? Math.max(6, text.length * 8);
  const height = opts?.height ?? 18;
  return { text, x0, y0, x1: x0 + width, y1: y0 + height, confidence: opts?.confidence ?? 92 };
}

describe('reconstructTableRows', () => {
  it('собирает 3-колоночную таблицу: строки сверху вниз, ячейки слева направо', () => {
    const cols = [40, 360, 520];
    const words = [
      ...rowWords(['Глюкоза', '5,4', '3,9-5,5'], cols, 100),
      ...rowWords(['Креатинин', '92', '62-106'], cols, 136),
      ...rowWords(['АЛТ', '35', '<41'], cols, 172),
    ];
    // Перемешиваем вход: результат не должен зависеть от порядка слов.
    const shuffled = [...words].reverse();
    const rows = reconstructTableRows(shuffled);
    expect(rows.map((r) => r.cells)).toEqual([
      ['Глюкоза', '5,4', '3,9-5,5'],
      ['Креатинин', '92', '62-106'],
      ['АЛТ', '35', '<41'],
    ]);
    expect(rows.map((r) => r.text)).toEqual(['Глюкоза\t5,4\t3,9-5,5', 'Креатинин\t92\t62-106', 'АЛТ\t35\t<41']);
  });

  it('4 колонки с единицами; шум, пунктуация, низкая уверенность и дубли отброшены', () => {
    const cols = [40, 340, 440, 560];
    const words: OcrWord[] = [
      ...rowWords(['АЛТ', '35', 'Е/л', '<41'], cols, 100),
      ...rowWords(['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'], cols, 136),
      ...rowWords(['Ферритин', '>1000', 'нг/мл', '30-400'], cols, 172),
      word('|||', 300, 100),
      word('...', 320, 136),
      word('###', 700, 136, { confidence: 5 }),
      word('999', 450, 150, { confidence: 4 }),
      { text: '   ', x0: 10, y0: 10, x1: 20, y1: 20, confidence: 95 },
      // дубль слова на почти том же месте (повторный проход)
      { ...word('Глюкоза', 41, 137), confidence: 80 },
    ];
    const rows = reconstructTableRows(words);
    expect(rows.map((r) => r.cells)).toEqual([
      ['АЛТ', '35', 'Е/л', '<41'],
      ['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'],
      ['Ферритин', '>1000', 'нг/мл', '30-400'],
    ]);
  });

  it('кластеризует слова с небольшим перекрытием по y в одну строку', () => {
    const words = [
      word('Глюкоза', 40, 100),
      // соседние слова строки смещены на ±2 px по вертикали
      word('5,4', 360, 102),
      word('3,9-5,5', 520, 99),
      word('Креатинин', 40, 133),
      word('92', 360, 135),
    ];
    const rows = reconstructTableRows(words);
    expect(rows).toHaveLength(2);
    expect(rows[0].cells).toEqual(['Глюкоза', '5,4', '3,9-5,5']);
    expect(rows[1].cells).toEqual(['Креатинин', '92']);
  });

  it('многострочное название даёт отдельные физические строки, не склеивая их', () => {
    const cols = [40, 360, 520];
    const words = [...cellWords('Витамин D', 40, 100), ...rowWords(['25-OH', '42', '30-100'], cols, 122)];
    const rows = reconstructTableRows(words);
    expect(rows.map((r) => r.cells)).toEqual([['Витамин D'], ['25-OH', '42', '30-100']]);
  });

  it('одна колонка и пустой ввод: строка из одного слова сохраняется', () => {
    expect(reconstructTableRows([word('Биохимия', 40, 100)])).toEqual([
      { y0: 100, y1: 118, cells: ['Биохимия'], text: 'Биохимия' },
    ]);
    expect(reconstructTableRows([])).toEqual([]);
    expect(reconstructTableRows([word('|||', 0, 0), word('...', 10, 10)])).toEqual([]);
  });

  it('вырожденные боксы и NaN отбрасываются, строки сортируются сверху вниз', () => {
    const words: OcrWord[] = [
      word('Креатинин', 40, 160),
      { text: 'битый', x0: 0, y0: 0, x1: 0, y1: 0 },
      { text: 'nan', x0: Number.NaN, y0: 0, x1: 10, y1: 10 },
      word('АЛТ', 40, 100),
    ];
    const rows = reconstructTableRows(words);
    expect(rows.map((r) => r.cells[0])).toEqual(['АЛТ', 'Креатинин']);
  });

  it('делит ячейки по горизонтальному зазору и уважает columnGapFactor', () => {
    // Зазор 8 px при высоте 18 px: 0.44H — внутри ячейки; 14 px (0.78H) — новая ячейка при 0.6.
    const words = [
      word('Холестерин', 40, 100, { width: 88 }),
      word('общий', 40 + 88 + 5, 100, { width: 40 }),
      word('5,2', 40 + 88 + 5 + 40 + 15, 100, { width: 24 }),
    ];
    expect(reconstructTableRows(words)[0].cells).toEqual(['Холестерин общий', '5,2']);
    expect(reconstructTableRows(words, { columnGapFactor: 1.2 })[0].cells).toEqual(['Холестерин общий 5,2']);
  });

  it('детерминирован: перемешанный вход даёт тот же результат', () => {
    const cols = [40, 360, 520];
    const words = [
      ...rowWords(['Глюкоза', '5,4', '3,9-5,5'], cols, 100),
      ...rowWords(['АЛТ', '35', '<41'], cols, 136),
      ...rowWords(['ТТГ', '2,1', '0,4-4,0'], cols, 172),
    ];
    const first = reconstructTableRows(words);
    const second = reconstructTableRows([...words].reverse());
    const third = reconstructTableRows([...words].sort(() => 0.5 - 0.123));
    expect(second).toEqual(first);
    expect(third).toEqual(first);
  });
});

describe('mapTableRowsToLabLines', () => {
  function rowsOf(...cellsList: string[][]): OcrTableRow[] {
    return cellsList.map((cells, index) => ({
      y0: 100 + index * 30,
      y1: 118 + index * 30,
      cells,
      text: cells.join('\t'),
    }));
  }

  it('разбирает имя, значение, единицу и референс; десятичная запятая и пробелы', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(
        ['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'],
        ['Креатинин', ' 92 ', 'мкмоль/л', '62 - 106'],
        ['Холестерин общий', '5,2', 'ммоль/л', '<5,2'],
        ['ЛПВП', '1,1', 'ммоль/л', '>1,0'],
      ),
    );
    expect(lines).toMatchObject([
      { name: 'Глюкоза', value: 5.4, unit: 'ммоль/л', reference: '3.9-5.5' },
      { name: 'Креатинин', value: 92, unit: 'мкмоль/л', reference: '62-106' },
      { name: 'Холестерин общий', value: 5.2, unit: 'ммоль/л', reference: '<5.2' },
      { name: 'ЛПВП', value: 1.1, unit: 'ммоль/л', reference: '>1.0' },
    ]);
    expect(lines[0].raw).toBe('Глюкоза\t5,4\tммоль/л\t3,9-5,5');
  });

  it('знак границы значения и односторонний референс', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(
        ['Ферритин', '>1000', 'нг/мл', '30-400'],
        ['АЛТ', '35', 'Е/л', '<41'],
        ['СРБ', '3,8', 'мг/л', '<5'],
        ['Тромбоциты', '250', '10^9/л', '180-320'],
      ),
    );
    expect(lines[0]).toMatchObject({ name: 'Ферритин', value: 1000, bound: '>', unit: 'нг/мл', reference: '30-400' });
    expect(lines[1]).toMatchObject({ name: 'АЛТ', value: 35, unit: 'Е/л', reference: '<41' });
    expect(lines[2]).toMatchObject({ name: 'СРБ', value: 3.8, unit: 'мг/л', reference: '<5' });
    expect(lines[3]).toMatchObject({ name: 'Тромбоциты', value: 250, unit: '10^9/л', reference: '180-320' });
  });

  it('отсутствующие поля не выдумываются', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(['СРБ', '3,8', 'мг/л'], ['СОЭ', 'мм/ч', '2-20'], ['Биохимия'], ['Витамин D']),
    );
    expect(lines[0]).toMatchObject({ name: 'СРБ', value: 3.8, unit: 'мг/л' });
    expect(lines[0].reference).toBeUndefined();
    expect(lines[1]).toMatchObject({ name: 'СОЭ', unit: 'мм/ч', reference: '2-20' });
    expect(lines[1].value).toBeUndefined();
    // «Биохимия» — заголовок секции и отброшена; одинокая строка «Витамин D»
    // остаётся кандидатом без значения.
    expect(lines.map((l) => l.name)).toEqual(['СРБ', 'СОЭ', 'Витамин D']);
    expect(lines[2].value).toBeUndefined();
  });

  it('заголовки таблиц провайдеров и служебные коды отбрасываются', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(
        ['Наименование', 'Результат', 'Референсные значения', 'Единицы'],
        ['A09.05.023', 'Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'],
        ['Тест', 'Значение', 'Норма', 'Ед.'],
        ['ТТГ', '2,1', 'мЕд/л', '0,4-4,0'],
      ),
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ name: 'Глюкоза', value: 5.4, unit: 'ммоль/л', reference: '3.9-5.5' });
    expect(lines[1]).toMatchObject({ name: 'ТТГ', value: 2.1, unit: 'мЕд/л', reference: '0.4-4.0' });
  });

  it('склеивает многострочные названия с ближайшей строкой значения', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(
        ['Витамин D'],
        ['25-OH', '42', 'нг/мл', '30-100'],
        ['Аланинаминотрансфераза'],
        ['(АЛТ)', '35', 'Е/л', '<41'],
        ['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'],
      ),
    );
    expect(lines.map((l) => l.name)).toEqual(['Витамин D 25-OH', 'Аланинаминотрансфераза (АЛТ)', 'Глюкоза']);
    expect(lines[0]).toMatchObject({ value: 42, unit: 'нг/мл', reference: '30-100' });
    expect(lines[0].raw).toContain('Витамин D');
    expect(lines[0].raw).toContain('25-OH\t42');
    expect(lines[1]).toMatchObject({ value: 35, unit: 'Е/л', reference: '<41' });
  });

  it('единицы с пробелами и склеенные ячейки «значение единица»/«референс единица»', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(
        ['Креатинин', '92', 'мк моль / л', '62-106'],
        ['Глюкоза', '5,4 ммоль/л', '3,9-5,5'],
        ['Ферритин', '85 нг/мл', '30-400'],
        ['Т4 свободный', '14,2', '10,0-19,0 пмоль/л'],
      ),
    );
    expect(lines[0]).toMatchObject({ value: 92, unit: 'мкмоль/л', reference: '62-106' });
    expect(lines[1]).toMatchObject({ value: 5.4, unit: 'ммоль/л', reference: '3.9-5.5' });
    expect(lines[2]).toMatchObject({ value: 85, unit: 'нг/мл', reference: '30-400' });
    expect(lines[3]).toMatchObject({ value: 14.2, unit: 'пмоль/л', reference: '10.0-19.0' });
  });

  it('референс «от … до …», «до …», «не менее» и флаги отклонения у значения', () => {
    const lines = mapTableRowsToLabLines(
      rowsOf(
        ['Показатель1', '5,4++', 'от 3,5 до 5,5'],
        ['Показатель2', '2,0', 'не более 4,0'],
        ['Показатель3', '10', 'не менее 8'],
        ['Показатель4', '7,26 ↑', 'мЕд/л', '0,27-4,2'],
      ),
    );
    expect(lines[0]).toMatchObject({ value: 5.4, reference: '3.5-5.5' });
    expect(lines[1]).toMatchObject({ value: 2, reference: '<4.0' });
    expect(lines[2]).toMatchObject({ value: 10, reference: '>8' });
    expect(lines[3]).toMatchObject({ value: 7.26, unit: 'мЕд/л', reference: '0.27-4.2' });
  });

  it('не принимает дату/номер за значение и голое второе число за референс', () => {
    const lines = mapTableRowsToLabLines(rowsOf(['Дата исследования', '12.08.2026'], ['Глюкоза', '5,4', '5,5']));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ name: 'Глюкоза', value: 5.4 });
    expect(lines[0].reference).toBeUndefined();
  });

  it('пустой ввод → пустой список', () => {
    expect(mapTableRowsToLabLines([])).toEqual([]);
    expect(mapTableRowsToLabLines([{ y0: 0, y1: 10, cells: [], text: '' }])).toEqual([]);
  });
});

describe('wordsToLabLines и labTableLinesToTabText', () => {
  it('сквозная связка: слова с боксами → кандидаты lab-строк', () => {
    const cols = [40, 340, 440, 560];
    const words: OcrWord[] = [
      ...rowWords(['АЛТ', '35', 'Е/л', '<41'], cols, 100),
      ...cellWords('Витамин D', 40, 132),
      ...rowWords(['25-OH', '42', 'нг/мл', '30-100'], cols, 154),
      ...rowWords(['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'], cols, 196),
      word('|||', 700, 200),
      word('777', 450, 220, { confidence: 3 }),
    ];
    const lines = wordsToLabLines([...words].reverse());
    expect(lines).toEqual([
      expect.objectContaining({ name: 'АЛТ', value: 35, unit: 'Е/л', reference: '<41' }),
      expect.objectContaining({ name: 'Витамин D 25-OH', value: 42, unit: 'нг/мл', reference: '30-100' }),
      expect.objectContaining({ name: 'Глюкоза', value: 5.4, unit: 'ммоль/л', reference: '3.9-5.5' }),
    ]);
    const tabText = labTableLinesToTabText(lines);
    expect(tabText).toBe(
      ['АЛТ\t35\tЕ/л\t<41', 'Витамин D 25-OH\t42\tнг/мл\t30-100', 'Глюкоза\t5.4\tммоль/л\t3.9-5.5'].join('\n'),
    );
  });

  it('labTableLinesToTabText пропускает строки без значения и пустой ввод', () => {
    expect(labTableLinesToTabText([])).toBe('');
    expect(
      labTableLinesToTabText([
        { name: 'СОЭ', unit: 'мм/ч', reference: '2-20', raw: 'СОЭ\tмм/ч\t2-20' },
        { name: 'Ферритин', value: 1000, bound: '>', unit: 'нг/мл', reference: '30-400', raw: '' },
      ]),
    ).toBe('Ферритин\t>1000\tнг/мл\t30-400');
  });

  it('wordsToLabLines без слов → пустой список', () => {
    expect(wordsToLabLines([])).toEqual([]);
  });
});

describe('extractOcrWordsFromTesseract', () => {
  it('достаёт слова из blocks → paragraphs → lines → words', () => {
    const data = {
      text: 'АЛТ 35',
      blocks: [
        {
          text: 'АЛТ 35',
          paragraphs: [
            {
              lines: [
                {
                  words: [
                    { text: 'АЛТ', confidence: 95, bbox: { x0: 10, y0: 20, x1: 50, y1: 38 } },
                    { text: '35', confidence: 91, bbox: { x0: 200, y0: 21, x1: 220, y1: 39 } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(extractOcrWordsFromTesseract(data)).toEqual([
      { text: 'АЛТ', x0: 10, y0: 20, x1: 50, y1: 38, confidence: 95 },
      { text: '35', x0: 200, y0: 21, x1: 220, y1: 39, confidence: 91 },
    ]);
  });

  it('поддерживает плоский data.words и переживает битые элементы', () => {
    const flat = {
      words: [
        { text: ' Глюкоза ', confidence: 90, bbox: { x0: 1, y0: 2, x1: 60, y1: 20 } },
        { text: '', confidence: 90, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } },
        { text: 'без бокса', confidence: 90 },
        null,
      ],
    };
    expect(extractOcrWordsFromTesseract(flat)).toEqual([
      { text: 'Глюкоза', x0: 1, y0: 2, x1: 60, y1: 20, confidence: 90 },
    ]);
    expect(extractOcrWordsFromTesseract({ blocks: null })).toEqual([]);
    expect(extractOcrWordsFromTesseract(null)).toEqual([]);
    expect(
      extractOcrWordsFromTesseract({
        blocks: [
          {
            paragraphs: [
              { lines: [{ words: [{ text: 'x', bbox: { x0: 0, y0: 0, x1: 1, y1: 1, confidence: 'bad' } }] }] },
            ],
          },
        ],
      }),
    ).toEqual([{ text: 'x', x0: 0, y0: 0, x1: 1, y1: 1 }]);
  });
});
