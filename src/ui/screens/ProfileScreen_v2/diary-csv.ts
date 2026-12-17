/**
 * diary-csv.ts — единый CSV-слой для дневников Профиля v2.
 *
 * Правила:
 *  - RFC 4180: поле с разделителем/кавычкой/переводом строки оборачивается в кавычки,
 *    внутренние кавычки удваиваются; парсер понимает кавычки, CRLF/LF и авто-разделитель.
 *  - Защита от формульной инъекции (Excel/Sheets): значения, начинающиеся с = + - @,
 *    таба или перевода строки, получают префикс «'».
 *  - BOM для Excel добавляется на уровне сборки (`bom: true`) или силами saveCsvApk.
 */

export const CSV_BOM = '\ufeff';

/** Нейтрализация формульной инъекции: = + - @ tab CR LF → префикс «'». */
export function neutralizeCsvFormula(value: string): string {
  return /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
}

/** Обратная операция к нейтрализации для импорта заметок (снимает только наш guard). */
export function unwrapCsvFormula(value: string): string {
  return value.length > 1 && value[0] === "'" && /^[=+\-@\t\r\n]/.test(value.slice(1)) ? value.slice(1) : value;
}

/**
 * RFC 4180 escape одного поля + защита от формул.
 * Разделитель учитывается в кавычках: для `;`-CSV запятая кавычек не требует.
 */
export function csvEscape(value: unknown, delimiter = ','): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const guarded = neutralizeCsvFormula(raw);
  const needsQuotes =
    guarded.includes(delimiter) || guarded.includes('"') || guarded.includes('\n') || guarded.includes('\r');
  return needsQuotes ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/** Одна строка CSV (без завершающего перевода строки). */
export function csvRow(values: unknown[], delimiter = ','): string {
  return values.map((v) => csvEscape(v, delimiter)).join(delimiter);
}

export interface BuildCsvOptions {
  delimiter?: string;
  /** Добавить UTF-8 BOM (Excel). saveCsvApk добавляет BOM сам — там не нужно. */
  bom?: boolean;
  eol?: string;
}

/** Собрать CSV из массива строк (RFC 4180: CRLF по умолчанию). */
export function buildCsv(rows: Iterable<unknown[]>, options: BuildCsvOptions = {}): string {
  const { delimiter = ',', bom = false, eol = '\r\n' } = options;
  const body = Array.from(rows)
    .map((r) => csvRow(r, delimiter))
    .join(eol);
  return `${bom ? CSV_BOM : ''}${body}`;
}

/** Определить разделитель по первой записи (вне кавычек): `,`, `;` или таб. */
export function detectCsvDelimiter(text: string): string {
  let inQuotes = false;
  let counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (inQuotes) continue;
    if (ch === '\n' || ch === '\r') break;
    if (ch in counts) counts[ch]++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : ',';
}

/**
 * Разбор CSV в матрицу строк. Поддерживает кавычки RFC 4180 (включая переводы строк
 * внутри поля), удвоенные кавычки, CRLF/LF, BOM и авто-определение `,`/`;`/таб.
 */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const src = String(text ?? '').replace(/^\ufeff/, '');
  if (!src.trim()) return [];
  const sep = delimiter ?? detectCsvDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const pushRow = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }
    if (ch === sep) {
      row.push(field);
      field = '';
      fieldStarted = false;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      pushRow();
      continue;
    }
    field += ch;
    fieldStarted = true;
  }
  // незакрытая последняя запись (файл без завершающего перевода строки)
  if (field !== '' || row.length > 0 || fieldStarted) pushRow();
  return rows;
}

/** Нормализованный заголовок CSV: без BOM, нижний регистр, схлопнутые пробелы. */
export function normalizeCsvHeader(value: string): string {
  return String(value ?? '')
    .replace(/^\ufeff/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
