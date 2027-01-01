/**
 * open-weightlifting-history.ts — D-20 (волна 30): история тяжёлой атлетики
 * из CSV-выгрузок OpenWeightlifting / OpenPowerlifting-подобных таблиц.
 *
 * Чистый детерминированный движок без сети/React: парсинг CSV, сводка PR,
 * слияние с дедупликацией и локальное хранение `he_ta_open_history_v1`.
 * Источник идеи — euanwm/OpenWeightlifting (BSD-3-Clause), формат CSV гибкий:
 * колонки ищутся по RU/EN-алиасам (case-insensitive), разделитель `,` или `;`
 * определяется по строке заголовков, кавычки/переносы — как в RFC 4180.
 *
 * Календарные даты — только канон `core/local-date` (`isIsoDate`), без
 * UTC-срезов: `YYYY-MM-DD` остаётся календарём источника.
 *
 * Приоритет форматов даты в ячейке (первое совпадение):
 *  1. ISO `YYYY-MM-DD` (допускается время после `T`/пробела — берётся дата);
 *  2. `DD.MM.YYYY` — точки всегда день-месяц-год;
 *  3. `MM/DD/YYYY` — US-формат OpenPowerlifting-подобных выгрузок; если
 *     первый компонент > 12 и второй ≤ 12, строка трактуется как
 *     `DD/MM/YYYY` (`25/12/2025` → `2025-12-25`).
 * Невозможные даты (`31.02.2026`, `2026-02-31`) отбрасываются: строка
 * уходит в `skipped` с причиной.
 *
 * Единицы: `kg` (по умолчанию) или `lb`/`lbs` (колонка units/unit/единицы
 * или явный суффикс в заголовке веса `weight (lbs)`); фунты переводятся в
 * килограммы по точному коэффициенту 1 lb = 0.45359237 кг (`KG_PER_LB`).
 * История — факты тренировок/соревнований, не медицинская рекомендация.
 */
import { isIsoDate } from '../../core/local-date';
import { KG_PER_LB } from '../../core/profile-units';

export const OPEN_HISTORY_KEY = 'he_ta_open_history_v1';
export const MAX_OPEN_HISTORY_ENTRIES = 5000;
export const MAX_OPEN_HISTORY_WARNINGS = 50;
export const MAX_REPS = 1000;
export const MIN_AGE = 1;
export const MAX_AGE = 120;

export interface TaOpenHistoryEntry {
  /** Календарная дата YYYY-MM-DD. */
  date: string;
  exercise: string;
  weightKg: number;
  reps: number;
  /** Единицы источника: 'kg' | 'lb' (канонический weightKg — всегда кг). */
  unit?: string;
  bodyweightKg?: number;
  age?: number;
  name?: string;
}

export type TaOpenHistoryErrorCode = 'empty' | 'no-header' | 'no-rows' | 'bad-row';

export class TaOpenHistoryError extends Error {
  readonly code: TaOpenHistoryErrorCode;

  constructor(code: TaOpenHistoryErrorCode, message: string) {
    super(message);
    this.name = 'TaOpenHistoryError';
    this.code = code;
  }
}

export interface TaOpenHistoryParseResult {
  entries: TaOpenHistoryEntry[];
  skipped: number;
  warnings: string[];
}

export interface TaOpenHistoryExerciseSummary {
  exercise: string;
  attempts: number;
  bestWeightKg: number;
  bestRepsAtBest: number;
  dateFrom: string;
  dateTo: string;
}

export interface TaOpenHistorySummary {
  total: number;
  exercises: TaOpenHistoryExerciseSummary[];
  dateFrom: string | null;
  dateTo: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Вспомогательные преобразования
// ═══════════════════════════════════════════════════════════════════════════

const pad2 = (n: number): string => String(n).padStart(2, '0');

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function collapseSpaces(value: string): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isoFromParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  return isIsoDate(iso) ? iso : null;
}

/**
 * Нормализация даты к YYYY-MM-DD (см. приоритет форматов в шапке модуля).
 * Возвращает null для нераспознанных и невозможных дат.
 */
export function normalizeTaDate(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (iso) return isoFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+.*)?$/.exec(s);
  if (dotted) return isoFromParts(Number(dotted[3]), Number(dotted[2]), Number(dotted[1]));
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+.*)?$/.exec(s);
  if (slashed) {
    const first = Number(slashed[1]);
    const second = Number(slashed[2]);
    // US-приоритет MM/DD/YYYY; день-первым — только при явном первом компоненте > 12.
    const dayFirst = first > 12 && second <= 12;
    const month = dayFirst ? second : first;
    const day = dayFirst ? first : second;
    return isoFromParts(Number(slashed[3]), month, day);
  }
  return null;
}

/** Число из ячейки: точка или одна десятичная запятая (RU-Excel в CSV с `;`). */
function parseDecimal(raw: string): number | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const normalized = !s.includes('.') && /^[+-]?\d+,\d+$/.test(s) ? s.replace(',', '.') : s;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function parseRepsCell(raw: string): number | null {
  const s = String(raw ?? '').trim();
  if (!/^\d+(?:\.0+)?$/.test(s)) return null;
  const value = Number(s);
  if (!Number.isInteger(value) || value < 1 || value > MAX_REPS) return null;
  return value;
}

function parseUnitCell(raw: string): 'kg' | 'lb' | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  if (!s) return null;
  if (
    s === 'kg' ||
    s === 'kgs' ||
    s === 'кг' ||
    s === 'kilogram' ||
    s === 'kilograms' ||
    s === 'килограмм' ||
    s === 'килограммы'
  ) {
    return 'kg';
  }
  if (s === 'lb' || s === 'lbs' || s === 'pound' || s === 'pounds' || s === 'фунт' || s === 'фунты') {
    return 'lb';
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// CSV (RFC 4180-подобный: `,` или `;`, кавычки `""`, переносы в кавычках)
// ═══════════════════════════════════════════════════════════════════════════

interface CsvRecord {
  cells: string[];
  /** Номер физической строки (1-based), с которой началась запись. */
  line: number;
}

function detectDelimiter(src: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '"') {
      if (inQuotes && src[i + 1] === '"') {
        i += 1;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === '\r' || ch === '\n') break;
    if (ch === ',') commas += 1;
    else if (ch === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

function parseCsvRecords(text: string): CsvRecord[] {
  const src = text;
  const delimiter = detectDelimiter(src);
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let afterQuote = false;
  let line = 1;
  let recordLine = 1;
  let i = 0;

  const finishCell = (): void => {
    cells.push(cell);
    cell = '';
  };
  const finishRecord = (): void => {
    finishCell();
    if (cells.some((c) => c.trim() !== '')) records.push({ cells, line: recordLine });
    cells = [];
    afterQuote = false;
  };

  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        afterQuote = true;
        i += 1;
        continue;
      }
      if (ch === '\r' && src[i + 1] === '\n') {
        cell += '\n';
        line += 1;
        i += 2;
        continue;
      }
      if (ch === '\n' || ch === '\r') {
        cell += '\n';
        line += 1;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (afterQuote) {
      if (ch === delimiter) {
        finishCell();
        afterQuote = false;
        i += 1;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        finishRecord();
        if (ch === '\r' && src[i + 1] === '\n') i += 2;
        else i += 1;
        line += 1;
        recordLine = line;
        continue;
      }
      throw new TaOpenHistoryError(
        'bad-row',
        `Строка ${line}: после закрывающей кавычки ожидается разделитель или перенос строки`,
      );
    }
    if (ch === '"' && cell.trim() === '') {
      // RFC 4180: кавычка открывает поле в его начале (ведущие пробелы не значимы).
      cell = '';
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      throw new TaOpenHistoryError('bad-row', `Строка ${line}: кавычка внутри поля без экранирования`);
    }
    if (ch === delimiter) {
      finishCell();
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      finishRecord();
      if (ch === '\r' && src[i + 1] === '\n') i += 2;
      else i += 1;
      line += 1;
      recordLine = line;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (inQuotes) throw new TaOpenHistoryError('bad-row', `Строка ${recordLine}: незакрытая кавычка`);
  if (cell !== '' || cells.length > 0 || afterQuote) finishRecord();
  return records;
}

// ═══════════════════════════════════════════════════════════════════════════
// Заголовки (RU/EN-алиасы; пробелы и регистр не значимы)
// ═══════════════════════════════════════════════════════════════════════════

const DATE_HEADERS = ['date', 'дата'];
const EXERCISE_HEADERS = ['exercise', 'упражнение', 'movement', 'lift'];
const WEIGHT_HEADERS = ['weight', 'вес', 'weight(kg)', 'weightkg', 'weight(lb)', 'weight(lbs)', 'вес(кг)'];
const REPS_HEADERS = ['reps', 'rep', 'повторы', 'повторения'];
const UNIT_HEADERS = ['units', 'unit', 'единицы', 'единица'];
const BODYWEIGHT_HEADERS = [
  'bodyweight',
  'вестела',
  'bodyweight(kg)',
  'bodyweightkg',
  'bodyweight(lb)',
  'bodyweight(lbs)',
  'вестела(кг)',
  'вестелакг',
];
const AGE_HEADERS = ['age', 'возраст'];
const NAME_HEADERS = ['name', 'имя'];

function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, '');
}

interface ColumnMap {
  date?: number;
  exercise?: number;
  weight?: number;
  reps?: number;
  unit?: number;
  bodyweight?: number;
  age?: number;
  name?: number;
}

function resolveColumns(normHeaders: string[]): ColumnMap {
  const cols: ColumnMap = {};
  for (let i = 0; i < normHeaders.length; i += 1) {
    const h = normHeaders[i];
    if (cols.date === undefined && DATE_HEADERS.includes(h)) cols.date = i;
    else if (cols.exercise === undefined && EXERCISE_HEADERS.includes(h)) cols.exercise = i;
    else if (cols.weight === undefined && WEIGHT_HEADERS.includes(h)) cols.weight = i;
    else if (cols.reps === undefined && REPS_HEADERS.includes(h)) cols.reps = i;
    else if (cols.unit === undefined && UNIT_HEADERS.includes(h)) cols.unit = i;
    else if (cols.bodyweight === undefined && BODYWEIGHT_HEADERS.includes(h)) cols.bodyweight = i;
    else if (cols.age === undefined && AGE_HEADERS.includes(h)) cols.age = i;
    else if (cols.name === undefined && NAME_HEADERS.includes(h)) cols.name = i;
  }
  return cols;
}

/** Единицы, зашитые в заголовок (`weight (lbs)`, `bodyweightkg`, `вес (кг)`). */
function headerUnit(normHeader: string): 'kg' | 'lb' | null {
  if (/\((?:lbs?|фунты?|фунт)\)$/.test(normHeader) || /(?:lb|lbs)$/.test(normHeader)) return 'lb';
  if (/\((?:kg|кг)\)$/.test(normHeader) || /(?:kg|кг)$/.test(normHeader)) return 'kg';
  return null;
}

function cellAt(record: CsvRecord, index: number | undefined): string {
  if (index === undefined) return '';
  return String(record.cells[index] ?? '').trim();
}

// ═══════════════════════════════════════════════════════════════════════════
// Парсинг CSV
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Разобрать CSV истории ТА. Битые/неполные строки пропускаются со счётчиком
 * `skipped` и причиной в `warnings` (не больше MAX_OPEN_HISTORY_WARNINGS).
 * Пустой текст → `empty`; нет обязательных колонок → `no-header`; только
 * заголовок → `no-rows`; сломанная кавычками структура → `bad-row`.
 */
export function parseOpenWeightliftingCsv(text: string): TaOpenHistoryParseResult {
  const src = typeof text === 'string' ? text.replace(/^\uFEFF/, '') : '';
  if (!src.trim()) {
    throw new TaOpenHistoryError('empty', 'CSV пуст: ожидается таблица с колонками date/exercise/weight/reps');
  }
  const records = parseCsvRecords(src);
  if (records.length === 0) {
    throw new TaOpenHistoryError('empty', 'CSV пуст: нет ни одной строки с заголовком или данными');
  }
  const header = records[0];
  const normHeaders = header.cells.map((c) => normalizeHeader(c));
  const cols = resolveColumns(normHeaders);
  const missing: string[] = [];
  if (cols.date === undefined) missing.push('date/дата');
  if (cols.exercise === undefined) missing.push('exercise/упражнение');
  if (cols.weight === undefined) missing.push('weight/вес');
  if (cols.reps === undefined) missing.push('reps/повторы');
  const dateIdx = cols.date;
  const exerciseIdx = cols.exercise;
  const weightIdx = cols.weight;
  const repsIdx = cols.reps;
  if (dateIdx === undefined || exerciseIdx === undefined || weightIdx === undefined || repsIdx === undefined) {
    throw new TaOpenHistoryError(
      'no-header',
      `Не найдены обязательные колонки: ${missing.join(', ')} (строка ${header.line})`,
    );
  }
  if (records.length < 2) {
    throw new TaOpenHistoryError('no-rows', 'В CSV только заголовок — нет ни одной строки с результатами');
  }

  const headerWeightUnit = headerUnit(normHeaders[weightIdx]);
  const headerBodyUnit = cols.bodyweight !== undefined ? headerUnit(normHeaders[cols.bodyweight]) : null;
  const unitIdx = cols.unit;
  const bodyIdx = cols.bodyweight;
  const ageIdx = cols.age;
  const nameIdx = cols.name;

  const entries: TaOpenHistoryEntry[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  let suppressed = 0;
  const warn = (message: string): void => {
    if (warnings.length < MAX_OPEN_HISTORY_WARNINGS) warnings.push(message);
    else suppressed += 1;
  };
  const skip = (line: number, reason: string): void => {
    skipped += 1;
    warn(`Строка ${line}: пропущена — ${reason}`);
  };

  for (const record of records.slice(1)) {
    const line = record.line;

    const dateRaw = cellAt(record, dateIdx);
    const date = normalizeTaDate(dateRaw);
    if (!date) {
      skip(line, dateRaw ? `некорректная дата «${dateRaw}»` : 'нет даты');
      continue;
    }

    const exercise = collapseSpaces(cellAt(record, exerciseIdx));
    if (!exercise) {
      skip(line, 'не указано упражнение');
      continue;
    }

    const weightRaw = cellAt(record, weightIdx);
    const weightValue = parseDecimal(weightRaw);
    if (weightValue === null || weightValue <= 0) {
      skip(line, weightRaw ? `некорректный вес «${weightRaw}»` : 'нет веса');
      continue;
    }

    const repsRaw = cellAt(record, repsIdx);
    const reps = parseRepsCell(repsRaw);
    if (reps === null) {
      skip(line, repsRaw ? `некорректные повторы «${repsRaw}»` : 'нет повторов');
      continue;
    }

    let unit: 'kg' | 'lb' = headerWeightUnit ?? 'kg';
    if (unitIdx !== undefined) {
      const rawUnit = cellAt(record, unitIdx);
      if (rawUnit) {
        const parsedUnit = parseUnitCell(rawUnit);
        if (!parsedUnit) {
          skip(line, `неизвестные единицы «${rawUnit}»`);
          continue;
        }
        unit = parsedUnit;
      }
    }

    const weightKg = round2(unit === 'lb' ? weightValue * KG_PER_LB : weightValue);
    if (!(weightKg > 0)) {
      skip(line, 'вес меньше 0.01 кг');
      continue;
    }

    const entry: TaOpenHistoryEntry = { date, exercise, weightKg, reps, unit };

    if (bodyIdx !== undefined) {
      const bwRaw = cellAt(record, bodyIdx);
      if (bwRaw) {
        const bwValue = parseDecimal(bwRaw);
        if (bwValue === null || bwValue <= 0) {
          warn(`Строка ${line}: вес тела «${bwRaw}» — поле пропущено`);
        } else {
          const bwUnit = headerBodyUnit ?? unit;
          const bwKg = round2(bwUnit === 'lb' ? bwValue * KG_PER_LB : bwValue);
          if (bwKg > 0) entry.bodyweightKg = bwKg;
          else warn(`Строка ${line}: вес тела «${bwRaw}» — поле пропущено`);
        }
      }
    }

    if (ageIdx !== undefined) {
      const ageRaw = cellAt(record, ageIdx);
      if (ageRaw) {
        const ageValue = /^\d+$/.test(ageRaw) ? Number(ageRaw) : NaN;
        if (Number.isInteger(ageValue) && ageValue >= MIN_AGE && ageValue <= MAX_AGE) {
          entry.age = ageValue;
        } else {
          warn(`Строка ${line}: возраст «${ageRaw}» — поле пропущено`);
        }
      }
    }

    if (nameIdx !== undefined) {
      const name = collapseSpaces(cellAt(record, nameIdx));
      if (name) entry.name = name;
    }

    entries.push(entry);
  }

  if (suppressed > 0) {
    warnings.push(`…и ещё ${suppressed} предупреждений (сводка ограничена ${MAX_OPEN_HISTORY_WARNINGS})`);
  }

  return { entries, skipped, warnings };
}

// ═══════════════════════════════════════════════════════════════════════════
// Валидация/нормализация записи
// ═══════════════════════════════════════════════════════════════════════════

function isValidHistoryEntry(entry: unknown): entry is TaOpenHistoryEntry {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const e = entry as Record<string, unknown>;
  if (typeof e.date !== 'string' || !isIsoDate(e.date)) return false;
  if (typeof e.exercise !== 'string' || !e.exercise.trim()) return false;
  if (typeof e.weightKg !== 'number' || !Number.isFinite(e.weightKg) || e.weightKg <= 0) return false;
  if (typeof e.reps !== 'number' || !Number.isInteger(e.reps) || e.reps < 1 || e.reps > MAX_REPS) return false;
  return true;
}

function sanitizeHistoryEntry(raw: unknown): TaOpenHistoryEntry | null {
  if (!isValidHistoryEntry(raw)) return null;
  const weightKg = round2(raw.weightKg);
  if (!(weightKg > 0)) return null;
  const entry: TaOpenHistoryEntry = {
    date: raw.date,
    exercise: collapseSpaces(raw.exercise),
    weightKg,
    reps: raw.reps,
  };
  if (typeof raw.unit === 'string') {
    const unit = raw.unit.trim();
    if (unit) entry.unit = unit;
  }
  if (typeof raw.bodyweightKg === 'number' && Number.isFinite(raw.bodyweightKg) && raw.bodyweightKg > 0) {
    const bodyweightKg = round2(raw.bodyweightKg);
    if (bodyweightKg > 0) entry.bodyweightKg = bodyweightKg;
  }
  if (typeof raw.age === 'number' && Number.isInteger(raw.age) && raw.age >= MIN_AGE && raw.age <= MAX_AGE) {
    entry.age = raw.age;
  }
  if (typeof raw.name === 'string') {
    const name = collapseSpaces(raw.name);
    if (name) entry.name = name;
  }
  return entry;
}

// ═══════════════════════════════════════════════════════════════════════════
// Сводка PR
// ═══════════════════════════════════════════════════════════════════════════

/** PR: больше вес; при равном весе — больше повторов; затем — более ранняя дата. */
function isBetterPr(candidate: TaOpenHistoryEntry, current: TaOpenHistoryEntry): boolean {
  if (candidate.weightKg !== current.weightKg) return candidate.weightKg > current.weightKg;
  if (candidate.reps !== current.reps) return candidate.reps > current.reps;
  if (candidate.date !== current.date) return candidate.date < current.date;
  return false;
}

/**
 * Сводка по упражнениям: количество попыток, PR (максимальный вес; tie-break —
 * больше повторов, затем более ранняя дата), диапазон дат. Упражнения
 * группируются без учёта регистра (имя — первое встреченное) и сортируются
 * по попыткам (убыв.), лучшему весу (убыв.), затем по имени (возр.).
 * Невалидные записи игнорируются и в `total` не входят.
 */
export function summarizeOpenHistory(entries: readonly TaOpenHistoryEntry[]): TaOpenHistorySummary {
  const list: TaOpenHistoryEntry[] = [];
  if (Array.isArray(entries)) {
    for (const raw of entries) {
      const clean = sanitizeHistoryEntry(raw);
      if (clean) list.push(clean);
    }
  }
  if (list.length === 0) {
    return { total: 0, exercises: [], dateFrom: null, dateTo: null };
  }

  interface Group {
    exercise: string;
    attempts: number;
    best: TaOpenHistoryEntry;
    dateFrom: string;
    dateTo: string;
  }
  const groups = new Map<string, Group>();
  let dateFrom = list[0].date;
  let dateTo = list[0].date;

  for (const entry of list) {
    if (entry.date < dateFrom) dateFrom = entry.date;
    if (entry.date > dateTo) dateTo = entry.date;
    const key = entry.exercise.toLowerCase();
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        exercise: entry.exercise,
        attempts: 1,
        best: entry,
        dateFrom: entry.date,
        dateTo: entry.date,
      });
      continue;
    }
    group.attempts += 1;
    if (entry.date < group.dateFrom) group.dateFrom = entry.date;
    if (entry.date > group.dateTo) group.dateTo = entry.date;
    if (isBetterPr(entry, group.best)) group.best = entry;
  }

  const exercises: TaOpenHistoryExerciseSummary[] = [...groups.values()]
    .map((group) => ({
      exercise: group.exercise,
      attempts: group.attempts,
      bestWeightKg: group.best.weightKg,
      bestRepsAtBest: group.best.reps,
      dateFrom: group.dateFrom,
      dateTo: group.dateTo,
    }))
    .sort((a, b) => {
      if (b.attempts !== a.attempts) return b.attempts - a.attempts;
      if (b.bestWeightKg !== a.bestWeightKg) return b.bestWeightKg - a.bestWeightKg;
      const an = a.exercise.toLowerCase();
      const bn = b.exercise.toLowerCase();
      return an < bn ? -1 : an > bn ? 1 : 0;
    });

  return { total: list.length, exercises, dateFrom, dateTo };
}

// ═══════════════════════════════════════════════════════════════════════════
// Слияние и хранилище
// ═══════════════════════════════════════════════════════════════════════════

/** Ключ дедупликации: дата | упражнение (без регистра) | вес (кг, 2 знака) | повторы. */
function historyKey(entry: TaOpenHistoryEntry): string {
  return `${entry.date}|${entry.exercise.toLowerCase()}|${entry.weightKg}|${entry.reps}`;
}

function compareHistoryEntries(a: TaOpenHistoryEntry, b: TaOpenHistoryEntry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const ea = a.exercise.toLowerCase();
  const eb = b.exercise.toLowerCase();
  if (ea !== eb) return ea < eb ? -1 : 1;
  if (a.weightKg !== b.weightKg) return a.weightKg - b.weightKg;
  return a.reps - b.reps;
}

/**
 * Объединить истории: дедупликация по `date|exercise|weightKg|reps` (при
 * повторе остаётся запись из `existing`), сортировка по дате (при равной дате —
 * упражнение/вес/повторы), лимит MAX_OPEN_HISTORY_ENTRIES — при превышении
 * отбрасываются самые старые записи. Входные массивы не меняются.
 */
export function mergeOpenHistory(
  existing: readonly TaOpenHistoryEntry[],
  incoming: readonly TaOpenHistoryEntry[],
): TaOpenHistoryEntry[] {
  const byKey = new Map<string, TaOpenHistoryEntry>();
  const add = (list: readonly TaOpenHistoryEntry[] | undefined | null): void => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      const clean = sanitizeHistoryEntry(raw);
      if (!clean) continue;
      const key = historyKey(clean);
      if (!byKey.has(key)) byKey.set(key, clean);
    }
  };
  add(existing);
  add(incoming);
  const merged = [...byKey.values()].sort(compareHistoryEntries);
  return merged.length > MAX_OPEN_HISTORY_ENTRIES ? merged.slice(merged.length - MAX_OPEN_HISTORY_ENTRIES) : merged;
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Прочитать историю из localStorage `he_ta_open_history_v1`. Битый JSON,
 * не-массив и невалидные записи отбрасываются; результат нормализуется
 * (валидация полей, дедуп, сортировка по дате, лимит).
 */
export function loadOpenHistory(): TaOpenHistoryEntry[] {
  const raw = storageGet(OPEN_HISTORY_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return mergeOpenHistory([], parsed as TaOpenHistoryEntry[]);
}

/**
 * Сохранить историю в localStorage `he_ta_open_history_v1`: записи
 * нормализуются (валидация полей, дедуп, сортировка по дате, лимит 5000).
 * true — только если запись подтверждена обратным чтением; при сбое
 * хранилища (квота/приватный режим/SSR) → false.
 */
export function saveOpenHistory(entries: readonly TaOpenHistoryEntry[]): boolean {
  const normalized = mergeOpenHistory([], entries);
  const payload = JSON.stringify(normalized);
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(OPEN_HISTORY_KEY, payload);
    return localStorage.getItem(OPEN_HISTORY_KEY) === payload;
  } catch {
    return false;
  }
}
