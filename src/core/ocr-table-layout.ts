/**
 * ocr-table-layout.ts — восстановление таблицы лабораторного бланка по словам
 * OCR с боксами.
 *
 * Tesseract отдаёт текст в порядке обхода блоков: у табличных бланков колонки
 * (название / результат / единица / референс) нередко склеиваются в одну строку
 * или перемешиваются, и построчный regex-разбор теряет строки. Геометрия слов
 * (`bbox`) сохраняет раскладку: строки собираются по вертикальному перекрытию,
 * ячейки — по горизонтальным зазорам, а затем эвристики раскладывают ячейки на
 * поля лабораторной строки (`name`, `value`, `unit`, `reference`).
 *
 * Модуль чистый и детерминированный: без DOM, сети и состояния. Если слов с
 * боксами нет, вызывающий код остаётся на прежнем текстовом парсере.
 */
import { isGroupHeaderLine } from './lab-providers';

export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Уверенность слова в шкале tesseract.js (0–100). */
  confidence?: number;
}

export interface OcrTableRow {
  y0: number;
  y1: number;
  /** Ячейки строки слева направо (слова одной колонки склеены пробелом). */
  cells: string[];
  /** Ячейки через табуляцию — формат, который ждёт табличный парсер бланка. */
  text: string;
}

export interface LabTableLine {
  name: string;
  value?: number;
  bound?: '<' | '>';
  unit?: string;
  reference?: string;
  raw: string;
}

export interface TableLayoutOptions {
  /**
   * Минимальная уверенность слова (0–100). Слова ниже порога считаются шумом
   * OCR. `0` отключает фильтр по уверенности.
   */
  minConfidence?: number;
  /**
   * Горизонтальный зазор между колонками в долях высоты строки. Зазор больше
   * порога начинает новую ячейку; пробел внутри названия/фразы — меньше.
   */
  columnGapFactor?: number;
}

const DEFAULT_MIN_CONFIDENCE = 20;
const DEFAULT_COLUMN_GAP_FACTOR = 0.6;
const EPS = 1e-9;

interface NormalizedWord extends OcrWord {
  centerY: number;
  height: number;
}

function normalizeConfidence(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 100;
  // Доля 0..1 (если источник отдаёт вероятность) переводится в проценты.
  // Ровно 1 на шкале 0–100 — почти нулевая уверенность, её не трогаем.
  if (value > 0 && value < 1) return value * 100;
  return value;
}

function normalizeWordText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function isMeaningfulToken(text: string): boolean {
  if (/[\p{L}\p{N}%]/u.test(text)) return true;
  // Одиночное тире может разделять диапазон, если OCR разбил «3,9-5,5».
  return /^[-–—]$/.test(text);
}

function isDegenerateBox(word: OcrWord): boolean {
  return (
    !Number.isFinite(word.x0) ||
    !Number.isFinite(word.y0) ||
    !Number.isFinite(word.x1) ||
    !Number.isFinite(word.y1) ||
    !(word.x1 > word.x0) ||
    !(word.y1 > word.y0)
  );
}

function boxesOverlapMostly(a: OcrWord, b: OcrWord): boolean {
  const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (ix <= 0 || iy <= 0) return false;
  const areaA = (a.x1 - a.x0) * (a.y1 - a.y0);
  const areaB = (b.x1 - b.x0) * (b.y1 - b.y0);
  const minArea = Math.min(areaA, areaB);
  return minArea > 0 && (ix * iy) / minArea > 0.7;
}

interface RowBucket {
  words: NormalizedWord[];
  y0: number;
  y1: number;
}

function buildRowText(bucket: RowBucket, columnGapFactor: number): OcrTableRow {
  const words = bucket.words.slice().sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1 || a.text.localeCompare(b.text, 'ru'));
  const height = Math.max(1, bucket.y1 - bucket.y0);
  const threshold = Math.max(1e-6, columnGapFactor) * height;
  const cells: string[] = [];
  let current = words[0].text;
  let prevX1 = words[0].x1;
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const gap = word.x0 - prevX1;
    if (gap > threshold) {
      cells.push(current);
      current = word.text;
    } else {
      current = `${current} ${word.text}`;
    }
    prevX1 = Math.max(prevX1, word.x1);
  }
  cells.push(current);
  const cleanCells = cells.map((cell) => normalizeWordText(cell)).filter(Boolean);
  return { y0: bucket.y0, y1: bucket.y1, cells: cleanCells, text: cleanCells.join('\t') };
}

/**
 * Собрать строки таблицы из слов OCR с боксами.
 *
 * 1. Шум отбрасывается: пустой текст, вырожденные боксы, пунктуация без букв и
 *    цифр, слова ниже порога уверенности, дубли одного слова в том же месте.
 * 2. Слова кластеризуются в строки по вертикальному перекрытию/центру.
 * 3. Внутри строки слова упорядочиваются слева направо и группируются в
 *    ячейки по горизонтальным зазорам.
 *
 * Пустая строка или строка из одной колонки — тоже валидная строка результата.
 */
export function reconstructTableRows(words: OcrWord[], options?: TableLayoutOptions): OcrTableRow[] {
  if (!Array.isArray(words) || words.length === 0) return [];
  const minConfidence = options?.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
  const columnGapFactor = options?.columnGapFactor ?? DEFAULT_COLUMN_GAP_FACTOR;

  const prepared: NormalizedWord[] = [];
  for (const raw of words) {
    if (!raw || typeof raw.text !== 'string') continue;
    const text = normalizeWordText(raw.text);
    if (!text || !isMeaningfulToken(text)) continue;
    if (isDegenerateBox(raw)) continue;
    if (minConfidence > 0 && normalizeConfidence(raw.confidence) < minConfidence) continue;
    prepared.push({
      text,
      x0: raw.x0,
      y0: raw.y0,
      x1: raw.x1,
      y1: raw.y1,
      ...(typeof raw.confidence === 'number' ? { confidence: raw.confidence } : {}),
      centerY: (raw.y0 + raw.y1) / 2,
      height: Math.max(EPS, raw.y1 - raw.y0),
    });
  }
  if (prepared.length === 0) return [];

  prepared.sort((a, b) => a.centerY - b.centerY || a.x0 - b.x0 || a.text.localeCompare(b.text, 'ru'));

  // Дубликаты одного слова на почти совпадающих боксах (двойная разметка или
  // повторный проход) схлопываются до одного вхождения.
  const deduped: NormalizedWord[] = [];
  for (const word of prepared) {
    let duplicate = false;
    for (let i = deduped.length - 1; i >= 0; i--) {
      const kept = deduped[i];
      if (kept.y0 > word.y1) continue;
      if (kept.text.toLowerCase() === word.text.toLowerCase() && boxesOverlapMostly(kept, word)) {
        duplicate = true;
        break;
      }
    }
    if (!duplicate) deduped.push(word);
  }

  const buckets: RowBucket[] = [];
  for (const word of deduped) {
    let best = -1;
    let bestOverlap = -1;
    let bestCenter = Infinity;
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i];
      const bucketHeight = Math.max(EPS, bucket.y1 - bucket.y0);
      const overlap = Math.min(bucket.y1, word.y1) - Math.max(bucket.y0, word.y0);
      const overlapRatio = overlap > 0 ? overlap / Math.min(bucketHeight, word.height) : 0;
      const centerDistance = Math.abs((bucket.y0 + bucket.y1) / 2 - word.centerY);
      const joins = overlapRatio >= 0.5 || centerDistance <= 0.5 * Math.min(bucketHeight, word.height);
      if (!joins) continue;
      const better =
        overlapRatio > bestOverlap + EPS ||
        (Math.abs(overlapRatio - bestOverlap) <= EPS && centerDistance < bestCenter - EPS);
      if (best < 0 || better) {
        best = i;
        bestOverlap = overlapRatio;
        bestCenter = centerDistance;
      }
    }
    if (best >= 0) {
      const bucket = buckets[best];
      bucket.words.push(word);
      bucket.y0 = Math.min(bucket.y0, word.y0);
      bucket.y1 = Math.max(bucket.y1, word.y1);
    } else {
      buckets.push({ words: [word], y0: word.y0, y1: word.y1 });
    }
  }

  buckets.sort((a, b) => {
    const centerDiff = (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2;
    if (Math.abs(centerDiff) > EPS) return centerDiff;
    if (Math.abs(a.y0 - b.y0) > EPS) return a.y0 - b.y0;
    const minXa = Math.min(...a.words.map((w) => w.x0));
    const minXb = Math.min(...b.words.map((w) => w.x0));
    return minXa - minXb;
  });

  return buckets.map((bucket) => buildRowText(bucket, columnGapFactor));
}

const UNIT_COMPACT_RE =
  /^(?:[xх×]?10(?:\^\d+|\*\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)\/(?:л|l|мкл|ul|dl|дл)?|(?:мк|н|п)?(?:моль|кат)\/(?:л|l|мл|ml)|(?:мкмоль|нмоль|пмоль|ммоль|моль|мкг|мг|нг|пг|г|мл|л|фл)\/(?:дл|мл|л|мкл|dl|ml|l|ul)|(?:мкме|мкед|мме|мед|ме|ед|е|кое|кве|ieu|uiu|miu|iu|u|mu)(?:\/(?:мл|л|ml|l))?|(?:umol|mmol|nmol|pmol|mg|ng|pg|ug|mcg|g|fl)\/(?:dl|ml|l|ul)|(?:мм\/час|мм\/ч|mm\/h|mm\/hr|сек|sec|мин|min|%|‰|б\/к|клеток\/пз|вп\/з|ед\/пз|тыс\/мкл|млн\/мкл)|фл|fl|пг|pg)$/iu;

function compactUnit(raw: string): string {
  return raw.replace(/\s+/g, '').trim();
}

function isUnitCell(raw: string): boolean {
  const compact = compactUnit(raw);
  if (!compact) return false;
  return UNIT_COMPACT_RE.test(compact);
}

function normalizeUnit(raw: string): string {
  return compactUnit(raw);
}

function canonicalNumber(raw: string): string {
  return raw.replace(',', '.');
}

function normalizeBound(raw: string | undefined): '<' | '>' | undefined {
  if (!raw) return undefined;
  const token = raw.trim();
  if (token === '<' || token === '<=' || token === '≤') return '<';
  if (token === '>' || token === '>=' || token === '≥') return '>';
  return undefined;
}

interface ReferenceMatch {
  reference: string;
  unit?: string;
}

function parseRangeExpression(raw: string): ReferenceMatch | null {
  const text = raw.replace(/\s+/g, ' ').trim();
  const match = text.match(/^(?:(?:от|from)\s+)?(\d+(?:[.,]\d+)?)\s*(?:[-–—]|\.\.|до|to)\s*(\d+(?:[.,]\d+)?)(.*)$/iu);
  if (!match) return null;
  let tail = match[3].trim();
  let unit: string | undefined;
  if (tail) {
    if (!isUnitCell(tail)) return null;
    unit = normalizeUnit(tail);
  }
  const low = Number(canonicalNumber(match[1]));
  const high = Number(canonicalNumber(match[2]));
  if (!Number.isFinite(low) || !Number.isFinite(high) || low < 0 || low >= high) return null;
  return {
    reference: `${canonicalNumber(match[1])}-${canonicalNumber(match[2])}`,
    ...(unit ? { unit } : {}),
  };
}

function parseBoundReferenceExpression(raw: string): ReferenceMatch | null {
  const text = raw.replace(/\s+/g, ' ').trim();
  const match = text.match(/^(не\s+более|не\s+менее|более|менее|<=|>=|[<>≤≥]|до|от)\s*(\d+(?:[.,]\d+)?)(.*)$/iu);
  if (!match) return null;
  let tail = match[3].trim();
  let unit: string | undefined;
  if (tail) {
    if (!isUnitCell(tail)) return null;
    unit = normalizeUnit(tail);
  }
  const value = Number(canonicalNumber(match[2]));
  if (!Number.isFinite(value) || value < 0) return null;
  const op = match[1].toLowerCase().replace(/\s+/g, ' ');
  const bound: '<' | '>' =
    op === '<' || op === '<=' || op === '≤' || op === 'до' || op === 'не более' || op === 'менее' ? '<' : '>';
  return {
    reference: `${bound}${canonicalNumber(match[2])}`,
    ...(unit ? { unit } : {}),
  };
}

function parseReferenceExpression(raw: string): ReferenceMatch | null {
  return parseRangeExpression(raw) ?? parseBoundReferenceExpression(raw);
}

interface ValueCell {
  value: number;
  numberText: string;
  bound?: '<' | '>';
  unit?: string;
  reference?: string;
}

function parseValueCell(raw: string): ValueCell | null {
  let text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  text = text.replace(/^[↑⬆↓⬇]\s*/, '');
  const match = text.match(/^(<=|>=|[<>≤≥])?\s*(\d+(?:[.,]\d+)?)(.*)$/);
  if (!match) return null;
  let rest = match[3].trim();
  const flag = rest.match(/^(?:\+{1,3}|\*|[↑⬆↓⬇]+|-{1,2})(?=\s|$)/);
  if (flag) rest = rest.slice(flag[0].length).trim();
  const numberText = canonicalNumber(match[2]);
  const value = Number(numberText);
  if (!Number.isFinite(value) || value < 0) return null;
  const bound = normalizeBound(match[1]);
  if (!rest) {
    return { value, numberText, ...(bound ? { bound } : {}) };
  }
  const directReference = parseReferenceExpression(rest);
  if (directReference) {
    return {
      value,
      numberText,
      ...(bound ? { bound } : {}),
      ...(directReference.unit ? { unit: directReference.unit } : {}),
      reference: directReference.reference,
    };
  }
  if (isUnitCell(rest)) {
    return { value, numberText, ...(bound ? { bound } : {}), unit: normalizeUnit(rest) };
  }
  // Склеенные ячейки: «ммоль/л 3,9-5,5» — единица и референс через пробел.
  const tokens = rest.split(' ').filter(Boolean);
  for (let cut = 1; cut < tokens.length; cut++) {
    const head = tokens.slice(0, cut).join(' ');
    if (!isUnitCell(head)) continue;
    const tailRef = parseReferenceExpression(tokens.slice(cut).join(' '));
    if (!tailRef) continue;
    return {
      value,
      numberText,
      ...(bound ? { bound } : {}),
      unit: normalizeUnit(head),
      reference: tailRef.reference,
    };
  }
  return null;
}

type CellKind =
  | { kind: 'text'; text: string }
  | { kind: 'ignore' }
  | { kind: 'unit'; unit: string }
  | { kind: 'reference'; reference: string; unit?: string }
  | {
      kind: 'value';
      value: number;
      numberText: string;
      bound?: '<' | '>';
      unit?: string;
      reference?: string;
    };

const SERVICE_CODE_RE =
  /^(?:[ABАВ]\d{2}\.\d{2}\.\d{3}(?:\.\d{3})?|\[\d{2}[-–]\d{3}\]|\d{1,2}\.\d{1,2}(?:\.\d{1,2})?\.?)$/;

function classifyCell(raw: string): CellKind {
  const cell = raw.replace(/\s+/g, ' ').trim();
  if (!cell || /^[-–—]+$/.test(cell) || /^[•·▪◦]+$/.test(cell)) return { kind: 'ignore' };
  if (SERVICE_CODE_RE.test(cell) || /приказ\s+мз\s+рф/i.test(cell)) return { kind: 'ignore' };
  const range = parseRangeExpression(cell);
  if (range) {
    return {
      kind: 'reference',
      reference: range.reference,
      ...(range.unit ? { unit: range.unit } : {}),
    };
  }
  // Односторонние границы словами («до 5», «не более 4,0», «от 3,5») — это
  // референс, а не результат; границы знаком («<5», «>1.0») разбирает
  // parseValueCell, потому что первая такая ячейка может быть значением.
  if (!/^(?:<=|>=|[<>≤≥])/.test(cell)) {
    const keywordRef = parseBoundReferenceExpression(cell);
    if (keywordRef) {
      return {
        kind: 'reference',
        reference: keywordRef.reference,
        ...(keywordRef.unit ? { unit: keywordRef.unit } : {}),
      };
    }
  }
  const value = parseValueCell(cell);
  if (value) {
    return {
      kind: 'value',
      value: value.value,
      numberText: value.numberText,
      ...(value.bound ? { bound: value.bound } : {}),
      ...(value.unit ? { unit: value.unit } : {}),
      ...(value.reference ? { reference: value.reference } : {}),
    };
  }
  if (isUnitCell(cell)) return { kind: 'unit', unit: normalizeUnit(cell) };
  return { kind: 'text', text: cell };
}

const HEADER_TOKENS_RE =
  /(?<![а-яёa-z])(?:наименование|показател[а-яё]*|исследовани[а-яё]*|тест|результат[а-яё]*|значени[а-яё]*|референс[а-яё]*|норм[а-яё]*|единиц[а-яё]*|ед\.?)(?![а-яёa-z])/gi;

function isTableHeaderRow(cells: string[]): boolean {
  const text = cells.join(' ').toLowerCase();
  if (!text) return false;
  const tokens = text.match(HEADER_TOKENS_RE) ?? [];
  const distinct = new Set(tokens.map((token) => token.replace(/\.$/, '')));
  return distinct.size >= 2;
}

const SECTION_HEADER_RE =
  /^(?:биохимия|гормоны|витамины|электролиты|липидный профиль|общий анализ крови|биохимический анализ крови|иммунология|гематология|коагулограмма|моча|общий анализ мочи)$/i;

function isSectionOrMetaName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  if (isGroupHeaderLine(trimmed)) return true;
  if (SECTION_HEADER_RE.test(trimmed)) return true;
  if (/^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(trimmed)) return true;
  return false;
}

/**
 * Разложить восстановленные строки таблицы на кандидатов лабораторных строк.
 *
 * Название — текстовая часть строки до первого числового/ссылочного поля;
 * значение — первое число (со знаком границы `<`/`>` при наличии); единица —
 * токен единицы измерения; референс — диапазон `3.5-5.0` или граница `<5`.
 * Многострочные названия (строка только с названием над строкой со значением)
 * склеиваются с ближайшей строкой данных. Строки-заголовки таблиц и секций
 * отбрасываются. Отсутствующие поля не выдумываются: строка без результата
 * получает `value: undefined`.
 */
export function mapTableRowsToLabLines(rows: OcrTableRow[]): LabTableLine[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const result: LabTableLine[] = [];
  let pendingNames: string[] = [];
  let pendingRaw: string[] = [];

  const flushPending = () => {
    if (pendingNames.length === 0) return;
    const name = pendingNames.join(' ').replace(/\s+/g, ' ').trim();
    if (name) result.push({ name, raw: pendingRaw.join('\n') });
    pendingNames = [];
    pendingRaw = [];
  };

  for (const row of rows) {
    if (!row || !Array.isArray(row.cells)) continue;
    const cells = row.cells
      .map((cell) =>
        String(cell ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter(Boolean);
    if (cells.length === 0) continue;
    if (isTableHeaderRow(cells)) {
      flushPending();
      continue;
    }

    const textCells: string[] = [];
    const dataCells: Exclude<CellKind, { kind: 'text' } | { kind: 'ignore' }>[] = [];
    for (const cell of cells) {
      const info = classifyCell(cell);
      if (info.kind === 'text') {
        if (dataCells.length === 0) textCells.push(info.text);
        continue;
      }
      if (info.kind === 'ignore') continue;
      dataCells.push(info);
    }

    let value: number | undefined;
    let bound: '<' | '>' | undefined;
    let unit: string | undefined;
    let reference: string | undefined;
    let seenValue = false;
    for (const info of dataCells) {
      if (info.kind === 'unit') {
        if (!unit) unit = info.unit;
        continue;
      }
      if (info.kind === 'reference') {
        if (!reference) reference = info.reference;
        if (!unit && info.unit) unit = info.unit;
        continue;
      }
      // kind === 'value'
      if (!seenValue) {
        value = info.value;
        bound = info.bound;
        seenValue = true;
        if (!unit && info.unit) unit = info.unit;
        if (!reference && info.reference) reference = info.reference;
        continue;
      }
      // Второе числовое поле: граница без диапазона — это референс («<41»),
      // голое число без знака референсом не считаем и значение не подменяем.
      if (!reference && info.reference) {
        reference = info.reference;
        if (!unit && info.unit) unit = info.unit;
      } else if (!reference && info.bound) {
        reference = `${info.bound}${info.numberText}`;
        if (!unit && info.unit) unit = info.unit;
      }
    }

    const name = textCells.join(' ').replace(/\s+/g, ' ').trim();
    const raw = typeof row.text === 'string' && row.text.trim() ? row.text.trim() : cells.join('\t');
    const hasData = value !== undefined || unit !== undefined || reference !== undefined;

    if (!hasData) {
      if (!name) continue;
      if (isSectionOrMetaName(name) || isTableHeaderRow([name])) {
        flushPending();
        continue;
      }
      pendingNames.push(name);
      pendingRaw.push(raw);
      continue;
    }

    if (isSectionOrMetaName(name)) {
      flushPending();
      continue;
    }
    if (!name && pendingNames.length === 0) continue;
    const fullName = [...pendingNames, name].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const mergedRaw = pendingRaw.length > 0 ? [...pendingRaw, raw].join('\n') : raw;
    pendingNames = [];
    pendingRaw = [];
    if (!fullName) continue;
    const line: LabTableLine = { name: fullName, raw: mergedRaw };
    if (value !== undefined) line.value = value;
    if (bound) line.bound = bound;
    if (unit) line.unit = unit;
    if (reference) line.reference = reference;
    result.push(line);
  }

  flushPending();
  return result;
}

/** Связка: слова OCR с боксами → восстановленные строки → кандидаты lab-строк. */
export function wordsToLabLines(words: OcrWord[], options?: TableLayoutOptions): LabTableLine[] {
  return mapTableRowsToLabLines(reconstructTableRows(words, options));
}

/**
 * Кандидаты → таб-разделённый текст для существующего табличного парсера.
 * Строки без числа результата не выводятся: качественные тесты и заголовки
 * остаются на текстовом fallback.
 */
export function labTableLinesToTabText(lines: LabTableLine[]): string {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  const out: string[] = [];
  for (const line of lines) {
    const name = line.name.replace(/\s+/g, ' ').trim();
    if (!name || line.value === undefined || !Number.isFinite(line.value)) continue;
    const valueText = `${line.bound ?? ''}${line.value}`;
    const cells: string[] = [name, valueText];
    if (line.unit) cells.push(line.unit);
    if (line.reference) cells.push(line.reference);
    out.push(cells.join('\t'));
  }
  return out.join('\n');
}

interface TesseractBboxLike {
  x0: unknown;
  y0: unknown;
  x1: unknown;
  y1: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readOcrWord(raw: unknown): OcrWord | null {
  if (!isRecord(raw)) return null;
  const text = typeof raw.text === 'string' ? normalizeWordText(raw.text) : '';
  if (!text) return null;
  const bbox = raw.bbox;
  if (!isRecord(bbox)) return null;
  const coords = bbox as unknown as TesseractBboxLike;
  const x0 = Number(coords.x0);
  const y0 = Number(coords.y0);
  const x1 = Number(coords.x1);
  const y1 = Number(coords.y1);
  if (![x0, y0, x1, y1].every((n) => Number.isFinite(n))) return null;
  const word: OcrWord = { text, x0, y0, x1, y1 };
  if (typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)) {
    word.confidence = raw.confidence;
  }
  return word;
}

/**
 * Достать слова с боксами из `data` ответа tesseract.js 7.x
 * (`blocks → paragraphs → lines → words`) или из плоского `data.words`.
 * Битые элементы пропускаются; при отсутствии блоков возвращается `[]`.
 */
export function extractOcrWordsFromTesseract(data: unknown): OcrWord[] {
  if (!isRecord(data)) return [];
  const words: OcrWord[] = [];
  if (Array.isArray(data.words)) {
    for (const item of data.words) {
      const word = readOcrWord(item);
      if (word) words.push(word);
    }
    if (words.length > 0) return words;
  }
  const blocks = data.blocks;
  if (!Array.isArray(blocks)) return words;
  for (const block of blocks) {
    if (!isRecord(block) || !Array.isArray(block.paragraphs)) continue;
    for (const paragraph of block.paragraphs) {
      if (!isRecord(paragraph) || !Array.isArray(paragraph.lines)) continue;
      for (const line of paragraph.lines) {
        if (!isRecord(line) || !Array.isArray(line.words)) continue;
        for (const rawWord of line.words) {
          const word = readOcrWord(rawWord);
          if (word) words.push(word);
        }
      }
    }
  }
  return words;
}
