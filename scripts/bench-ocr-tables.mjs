// Бенчмарк табличной реконструкции лабораторных бланков по словам OCR.
// Запуск: `node scripts/bench-ocr-tables.mjs`.
// TS-модуль src/core/ocr-table-layout.ts собирается esbuild в память (без
// временных файлов) и импортируется как ESM. Фикстуры детерминированные:
// сетка колонок/строк + шум OCR + эталон полей. Exit 1, если точность ниже
// порога (строки ≥ 95%, поля ≥ 90%) или результат недетерминирован.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROW_MIN_ACCURACY = 0.95;
const FIELD_MIN_ACCURACY = 0.9;
const TIMING_ITERATIONS = 300;
const WARMUP_ITERATIONS = 20;
const CELL_SEPARATOR = '\u241f';

async function loadTableLayoutModule() {
  const bundle = await build({
    entryPoints: [join(ROOT, 'src/core/ocr-table-layout.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  });
  const code = bundle.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function makeWord(text, x0, y0, opts = {}) {
  const height = opts.height ?? 18;
  const width = opts.width ?? Math.max(6, text.length * 8);
  return {
    text,
    x0,
    y0,
    x1: x0 + width,
    y1: y0 + height,
    confidence: opts.confidence ?? 94,
  };
}

function makeCellWords(text, x0, y0, opts = {}) {
  const gap = opts.gap ?? 5;
  const height = opts.height ?? 18;
  const confidence = opts.confidence ?? 94;
  let x = x0;
  const words = [];
  for (const token of text.split(' ')) {
    const width = Math.max(6, token.length * 8);
    words.push({
      text: token,
      x0: x,
      y0,
      x1: x + width,
      y1: y0 + height,
      confidence,
    });
    x += width + gap;
  }
  return words;
}

function addRow(words, cells, columns, y0, opts = {}) {
  const jitter = opts.jitter ?? 0;
  cells.forEach((cell, index) => {
    if (!cell || index >= columns.length) return;
    const dy = jitter === 0 ? 0 : ((index % 3) - 1) * jitter;
    words.push(...makeCellWords(cell, columns[index], y0 + dy));
  });
}

function buildThreeColumnFixture() {
  const columns = [40, 360, 520];
  const rows = [
    ['Глюкоза', '5,4', '3,9-5,5'],
    ['Креатинин', '92', '62-106'],
    ['АЛТ', '35', '<41'],
    ['ТТГ', '2,1', '0,4-4,0'],
    ['Ферритин', '>1000', '30-400'],
    ['Холестерин общий', '5,2', '<5,2'],
    ['СРБ', '3,8', null],
    ['Витамин D 25-OH', '42', '30-100'],
  ];
  const words = [];
  rows.forEach((cells, index) => addRow(words, cells, columns, 100 + index * 34));
  return {
    id: '3 колонки: имя / значение / референс',
    words,
    expectedRows: rows.map((cells) => cells.filter(Boolean)),
    expectedLines: [
      { name: 'Глюкоза', value: 5.4, reference: '3.9-5.5' },
      { name: 'Креатинин', value: 92, reference: '62-106' },
      { name: 'АЛТ', value: 35, reference: '<41' },
      { name: 'ТТГ', value: 2.1, reference: '0.4-4.0' },
      { name: 'Ферритин', value: 1000, bound: '>', reference: '30-400' },
      { name: 'Холестерин общий', value: 5.2, reference: '<5.2' },
      { name: 'СРБ', value: 3.8 },
      { name: 'Витамин D 25-OH', value: 42, reference: '30-100' },
    ],
  };
}

function buildFourColumnFixture() {
  const columns = [40, 330, 430, 560];
  const header = ['Показатель', 'Результат', 'Единицы', 'Референс'];
  const dataRows = [
    ['АЛТ', '35', 'Е/л', '<41'],
    ['Глюкоза', '5,4', 'ммоль/л', '3,9-5,5'],
    ['Креатинин', '92', 'мкмоль/л', '62-106'],
    ['Гемоглобин', '145', 'г/л', '130-170'],
    ['Тромбоциты', '250', '10^9/л', '180-320'],
    ['ТТГ', '2,1', 'мЕд/л', '0,4-4,0'],
    ['Ферритин', '>1000', 'нг/мл', '30-400'],
    ['Холестерин общий', '5,2', 'ммоль/л', '<5,2'],
    ['ЛПВП', '1,1', 'ммоль/л', '>1,0'],
    ['Мочевая кислота', '310', 'мкмоль/л', '200-420'],
  ];
  const words = [];
  addRow(words, header, columns, 64);
  dataRows.forEach((cells, index) => addRow(words, cells, columns, 100 + index * 34));
  // Шум OCR: пунктуация, низкая уверенность, дубль слова поверх строки.
  words.push(
    makeWord('|||', 300, 64),
    makeWord('...', 300, 120),
    makeWord('###', 310, 140, { confidence: 5 }),
    makeWord('999', 380, 150, { confidence: 8 }),
    makeWord('=', 610, 190),
    { ...makeWord('Глюкоза', 41, 135), confidence: 70 },
  );
  return {
    id: '4 колонки: имя / значение / единица / референс',
    words,
    expectedRows: [header, ...dataRows],
    expectedLines: [
      { name: 'АЛТ', value: 35, unit: 'Е/л', reference: '<41' },
      { name: 'Глюкоза', value: 5.4, unit: 'ммоль/л', reference: '3.9-5.5' },
      { name: 'Креатинин', value: 92, unit: 'мкмоль/л', reference: '62-106' },
      { name: 'Гемоглобин', value: 145, unit: 'г/л', reference: '130-170' },
      { name: 'Тромбоциты', value: 250, unit: '10^9/л', reference: '180-320' },
      { name: 'ТТГ', value: 2.1, unit: 'мЕд/л', reference: '0.4-4.0' },
      { name: 'Ферритин', value: 1000, bound: '>', unit: 'нг/мл', reference: '30-400' },
      { name: 'Холестерин общий', value: 5.2, unit: 'ммоль/л', reference: '<5.2' },
      { name: 'ЛПВП', value: 1.1, unit: 'ммоль/л', reference: '>1.0' },
      { name: 'Мочевая кислота', value: 310, unit: 'мкмоль/л', reference: '200-420' },
    ],
  };
}

function buildMultilineFixture() {
  const columns = [40, 360, 460, 580];
  const words = [];
  words.push(...makeCellWords('Биохимия', 40, 64));
  // Многострочное название: строка только с названием + строка значения.
  words.push(...makeCellWords('Витамин D', 40, 100));
  addRow(words, ['25-OH', '42', 'нг/мл', '30-100'], columns, 122);
  words.push(...makeCellWords('Аланинаминотрансфераза', 40, 160));
  addRow(words, ['(АЛТ)', '35', 'Е/л', '<41'], columns, 182);
  // Строка с небольшим вертикальным разбросом слов (перекрытие по y).
  addRow(words, ['Глюкоза', '4,9', 'ммоль/л', '3,9-5,5'], columns, 220, { jitter: 2 });
  // Пропуск значения: есть единица и референс.
  addRow(words, ['СОЭ', null, 'мм/ч', '2-20'], columns, 262);
  // Пропуск единицы: есть значение и референс.
  addRow(words, ['Калий', '4,5', null, '3,5-5,1'], columns, 304);
  // Шум.
  words.push(
    makeWord('|||', 520, 340),
    makeWord('...', 500, 250),
    makeWord('777', 400, 240, { confidence: 6 }),
    makeWord('###', 700, 300),
  );
  const expectedRows = [
    ['Биохимия'],
    ['Витамин D'],
    ['25-OH', '42', 'нг/мл', '30-100'],
    ['Аланинаминотрансфераза'],
    ['(АЛТ)', '35', 'Е/л', '<41'],
    ['Глюкоза', '4,9', 'ммоль/л', '3,9-5,5'],
    ['СОЭ', 'мм/ч', '2-20'],
    ['Калий', '4,5', '3,5-5,1'],
  ];
  return {
    id: 'многострочные названия, шум, пропуски',
    words: [...words].reverse(),
    expectedRows,
    expectedLines: [
      { name: 'Витамин D 25-OH', value: 42, unit: 'нг/мл', reference: '30-100' },
      { name: 'Аланинаминотрансфераза (АЛТ)', value: 35, unit: 'Е/л', reference: '<41' },
      { name: 'Глюкоза', value: 4.9, unit: 'ммоль/л', reference: '3.9-5.5' },
      { name: 'СОЭ', unit: 'мм/ч', reference: '2-20' },
      { name: 'Калий', value: 4.5, reference: '3.5-5.1' },
    ],
  };
}

function countSignatures(signatures) {
  const counts = new Map();
  for (const sig of signatures) counts.set(sig, (counts.get(sig) ?? 0) + 1);
  return counts;
}

function evaluateFixture(fixture, api) {
  const rows = api.reconstructTableRows(fixture.words);
  const lines = api.mapTableRowsToLabLines(rows);
  const again = api.wordsToLabLines(fixture.words);
  const deterministic = JSON.stringify(lines) === JSON.stringify(again);

  const expectedSignatures = fixture.expectedRows.map((cells) => cells.join(CELL_SEPARATOR));
  const actualSignatures = rows.map((row) => row.cells.join(CELL_SEPARATOR));
  const available = countSignatures(actualSignatures);
  let matchedRows = 0;
  for (const sig of expectedSignatures) {
    const left = available.get(sig) ?? 0;
    if (left > 0) {
      matchedRows += 1;
      available.set(sig, left - 1);
    }
  }
  const rowAccuracy =
    expectedSignatures.length === 0 ? 1 : matchedRows / Math.max(expectedSignatures.length, rows.length);

  const unmatched = new Set(lines.map((_, index) => index));
  let correctFields = 0;
  let matchedLines = 0;
  for (const expected of fixture.expectedLines) {
    const index = lines.findIndex((line, lineIndex) => unmatched.has(lineIndex) && line.name === expected.name);
    if (index < 0) continue;
    unmatched.delete(index);
    matchedLines += 1;
    const actual = lines[index];
    correctFields += 1; // name
    if (actual.value === expected.value && (actual.bound ?? null) === (expected.bound ?? null)) correctFields += 1;
    if ((actual.unit ?? null) === (expected.unit ?? null)) correctFields += 1;
    if ((actual.reference ?? null) === (expected.reference ?? null)) correctFields += 1;
  }
  const extraLines = unmatched.size;
  const fieldDenominator = fixture.expectedLines.length * 4 + extraLines * 4;
  const fieldAccuracy = fieldDenominator === 0 ? 1 : correctFields / fieldDenominator;

  const fullFn = () => api.wordsToLabLines(fixture.words);
  for (let i = 0; i < WARMUP_ITERATIONS; i++) fullFn();
  const started = process.hrtime.bigint();
  for (let i = 0; i < TIMING_ITERATIONS; i++) fullFn();
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const msPerRun = elapsedMs / TIMING_ITERATIONS;

  const reconstructFn = () => api.reconstructTableRows(fixture.words);
  for (let i = 0; i < WARMUP_ITERATIONS; i++) reconstructFn();
  const startedRows = process.hrtime.bigint();
  for (let i = 0; i < TIMING_ITERATIONS; i++) reconstructFn();
  const reconstructMsPerRun = Number(process.hrtime.bigint() - startedRows) / 1e6 / TIMING_ITERATIONS;

  return {
    id: fixture.id,
    words: fixture.words.length,
    expectedRows: fixture.expectedRows.length,
    actualRows: rows.length,
    matchedRows,
    expectedLines: fixture.expectedLines.length,
    actualLines: lines.length,
    matchedLines,
    correctFields,
    totalFields: fieldDenominator,
    rowAccuracy,
    fieldAccuracy,
    msPerRun,
    reconstructMsPerRun,
    deterministic,
  };
}

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function padStart(value, width) {
  const text = String(value);
  return text.length >= width ? text : ' '.repeat(width - text.length) + text;
}

function printReport(results, totalRowAccuracy, totalFieldAccuracy) {
  const lines = [];
  lines.push('Бенчмарк табличной реконструкции OCR (TS, src/core/ocr-table-layout.ts)');
  lines.push('');
  lines.push(
    [
      pad('Фикстура', 41),
      padStart('Слов', 5),
      padStart('Строки', 12),
      padStart('Точн.строк', 11),
      padStart('Поля', 12),
      padStart('Точн.полей', 11),
      padStart('мс/полн', 9),
      padStart('мс/строк', 9),
      padStart('Детерм.', 8),
    ].join(' '),
  );
  lines.push('-'.repeat(122));
  for (const r of results) {
    lines.push(
      [
        pad(r.id, 41),
        padStart(r.words, 5),
        padStart(`${r.matchedRows}/${r.expectedRows}/${r.actualRows}`, 12),
        padStart(percent(r.rowAccuracy), 11),
        padStart(`${r.correctFields}/${r.totalFields}`, 12),
        padStart(percent(r.fieldAccuracy), 11),
        padStart(r.msPerRun.toFixed(4), 9),
        padStart(r.reconstructMsPerRun.toFixed(4), 9),
        padStart(r.deterministic ? 'да' : 'НЕТ', 8),
      ].join(' '),
    );
  }
  lines.push('-'.repeat(122));
  lines.push(
    [
      pad('ИТОГО', 41),
      padStart('', 5),
      padStart('', 12),
      padStart(percent(totalRowAccuracy), 11),
      padStart('', 12),
      padStart(percent(totalFieldAccuracy), 11),
      padStart('', 9),
      padStart('', 9),
      padStart(results.every((r) => r.deterministic) ? 'да' : 'НЕТ', 8),
    ].join(' '),
  );
  lines.push('');
  lines.push(
    `Порог: строки >= ${percent(ROW_MIN_ACCURACY)}, поля >= ${percent(FIELD_MIN_ACCURACY)}; прогонов на замер: ${TIMING_ITERATIONS}.`,
  );
  const deterministic = results.every((r) => r.deterministic);
  const passed = deterministic && totalRowAccuracy >= ROW_MIN_ACCURACY && totalFieldAccuracy >= FIELD_MIN_ACCURACY;
  lines.push(
    `Итог: ${passed ? 'PASS' : 'FAIL'} (строки ${percent(totalRowAccuracy)}, поля ${percent(totalFieldAccuracy)}, детерминизм: ${deterministic ? 'да' : 'нет'}).`,
  );
  console.log(lines.join('\n'));
  return passed;
}

async function main() {
  const api = await loadTableLayoutModule();
  const fixtures = [buildThreeColumnFixture(), buildFourColumnFixture(), buildMultilineFixture()];
  const results = fixtures.map((fixture) => evaluateFixture(fixture, api));
  const expectedRowsTotal =
    results.reduce((sum, r) => sum + r.matchedRows, 0) /
    results.reduce((sum, r) => sum + Math.max(r.expectedRows, r.actualRows), 0);
  const fieldsTotal =
    results.reduce((sum, r) => sum + r.correctFields, 0) / results.reduce((sum, r) => sum + r.totalFields, 0);
  const passed = printReport(results, expectedRowsTotal, fieldsTotal);
  if (!passed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Бенчмарк упал: ${error?.message || String(error)}`);
  process.exitCode = 1;
});
