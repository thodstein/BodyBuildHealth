/**
 * workout-import.engine.ts — L-V8 / X-02: надёжный импорт чужих тренировок
 * без внешних библиотек (Strong / Hevy / FitNotes / Liftosaur CSV / generic
 * и wger JSON: сессии + логи).
 *
 * Чистые функции без побочных эффектов:
 *  - собственный RFC-4180-подобный парсер CSV: BOM, CRLF/LF/CR, кавычки `""`,
 *    запятые и переносы строк внутри кавычек, автоопределение разделителя
 *    (`,` / `;` / таб) по строке заголовков;
 *  - определение источника по заголовкам (case-insensitive, trim, `?` в конце
 *    заголовка игнорируется — как в Liftosaur);
 *  - вес: кг по умолчанию, lbs → кг (×0.45359237) по заголовку, колонке
 *    Weight Unit или суффиксу значения; запятая как десятичный разделитель;
 *  - дата нормализуется к YYYY-MM-DD (ISO с временем, DD.MM.YYYY, MM/DD/YYYY);
 *  - Liftosaur CSV: warmup-подходы пропускаются со счётчиком `warmupSkipped`,
 *    Completed Weight Unit (kg/lb) и RPE (Completed → Log RPE?), группировка по
 *    дате + Program + Day Name;
 *  - wger JSON: DRF-обёртки `{results}`, `{sessions, logs}` и
 *    `{workoutsessions, workoutlogs}`, вложенные логи сессий (`logs` /
 *    `workoutlog_set` / `workout_logs`), сиротские логи и мусорные даты
 *    пропускаются со счётчиком и предупреждениями;
 *  - невалидные строки пропускаются со счётчиком и предупреждениями (≤20);
 *  - слияние с дневником по сигнатуре (дата + упражнения + подходы) с
 *    дедупликацией и откатом только добавленного.
 */
import { KG_PER_LB } from '../../core/profile-units';
import { isIsoDate } from '../../core/local-date';

export interface ImportedWorkoutSet {
  weightKg: number;
  reps: number;
  rir?: number;
  rpe?: number;
}

export interface ImportedWorkoutExercise {
  exerciseName: string;
  sets: ImportedWorkoutSet[];
}

export interface ImportedWorkout {
  date: string;
  name?: string;
  exercises: ImportedWorkoutExercise[];
  source: string;
}

export type WorkoutCsvSource = 'strong' | 'hevy' | 'fitnotes' | 'liftosaur' | 'generic' | 'unknown';
export type WorkoutImportSource = WorkoutCsvSource | 'wger';

export interface WorkoutImportResult {
  source: WorkoutImportSource;
  /** Человекочитаемый формат (заполняется для Liftosaur CSV и wger JSON). */
  formatLabel?: string;
  workouts: ImportedWorkout[];
  skippedRows: number;
  /** Liftosaur CSV: сколько warmup-подходов (Is Warmup Set? = 1/true/yes) не импортировано. */
  warmupSkipped?: number;
  warnings: string[];
}

/** Русские подписи форматов для предпросмотра импорта. */
export const WORKOUT_IMPORT_SOURCE_LABELS: Record<WorkoutImportSource, string> = {
  strong: 'Strong CSV',
  hevy: 'Hevy CSV',
  fitnotes: 'FitNotes CSV',
  liftosaur: 'Liftosaur CSV',
  generic: 'универсальный CSV',
  wger: 'wger JSON',
  unknown: 'не распознан',
};

const MAX_WARNINGS = 20;
const MAX_REPS = 1000;
const RPE_MIN = 1;
const RPE_MAX = 10;
const RIR_MIN = 0;
const RIR_MAX = 10;
const LIFTOSAUR_FORMAT_LABEL = 'Liftosaur CSV';
const WGER_FORMAT_LABEL = 'wger JSON';

const DATE_HEADERS = ['date', 'start time', 'workout date', 'day', 'дата'];
const EXERCISE_HEADERS = ['exercise name', 'exercise title', 'exercise', 'упражнение'];
const REPS_HEADERS = ['reps', 'rep', 'repeats', 'повторы', 'повторения'];
const NAME_HEADERS = ['workout name', 'title', 'workout', 'workout title', 'name', 'тренировка'];
const SET_ORDER_HEADERS = ['set order', 'set index', 'set', 'set number', 'set no', 'порядок', 'подход'];
const UNIT_HEADERS = ['weight unit', 'unit', 'units', 'единицы'];

// ═══════════════════════════════════════════════════════════════════════════
// Заголовки и определение источника
// ═══════════════════════════════════════════════════════════════════════════

function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\?+$/, '')
    .trim();
}

function hasHeader(normHeaders: string[], aliases: string[]): boolean {
  return aliases.some((a) => normHeaders.includes(a));
}

export function detectWorkoutCsvSource(headers: string[]): WorkoutCsvSource {
  const norm = Array.isArray(headers) ? headers.map((h) => normalizeHeader(h)) : [];
  const hasExact = (name: string): boolean => norm.includes(name);
  if (
    hasExact('workout datetime') &&
    hasExact('exercise') &&
    (hasExact('completed reps') || hasExact('completed weight value'))
  ) {
    return 'liftosaur';
  }
  if (hasExact('exercise name') && hasExact('set order') && hasExact('date')) return 'strong';
  if (hasExact('exercise title') && (hasExact('weight kg') || hasExact('set index') || hasExact('start time'))) {
    return 'hevy';
  }
  if (
    hasExact('exercise') &&
    hasExact('weight') &&
    hasExact('reps') &&
    hasExact('date') &&
    (hasExact('weight unit') || hasExact('category'))
  ) {
    return 'fitnotes';
  }
  if (hasHeader(norm, DATE_HEADERS) && hasHeader(norm, EXERCISE_HEADERS) && hasHeader(norm, REPS_HEADERS)) {
    return 'generic';
  }
  return 'unknown';
}

function normalizeSourceHint(hint: string | undefined): WorkoutCsvSource | null {
  const h = String(hint ?? '')
    .trim()
    .toLowerCase();
  if (h === 'strong' || h === 'hevy' || h === 'fitnotes' || h === 'generic' || h === 'liftosaur') return h;
  return null;
}

interface ResolvedColumns {
  date?: number;
  exercise?: number;
  reps?: number;
  weight?: number;
  unit?: number;
  rpe?: number;
  rir?: number;
  setOrder?: number;
  name?: number;
}

function findColumn(norm: string[], predicate: (h: string) => boolean): number | undefined {
  for (let i = 0; i < norm.length; i++) {
    if (predicate(norm[i])) return i;
  }
  return undefined;
}

function resolveColumns(norm: string[]): ResolvedColumns {
  return {
    date: findColumn(norm, (h) => DATE_HEADERS.includes(h)),
    exercise: findColumn(norm, (h) => EXERCISE_HEADERS.includes(h)),
    reps: findColumn(norm, (h) => REPS_HEADERS.includes(h)),
    weight: findColumn(
      norm,
      (h) =>
        h === 'weight' || h === 'вес' || ((h.startsWith('weight ') || h.startsWith('вес ')) && !h.includes('unit')),
    ),
    unit: findColumn(norm, (h) => UNIT_HEADERS.includes(h)),
    rpe: findColumn(norm, (h) => h === 'rpe'),
    rir: findColumn(norm, (h) => h === 'rir'),
    setOrder: findColumn(norm, (h) => SET_ORDER_HEADERS.includes(h)),
    name: findColumn(norm, (h) => NAME_HEADERS.includes(h)),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// CSV-парсер
// ═══════════════════════════════════════════════════════════════════════════

interface CsvRow {
  cells: string[];
  line: number;
}

interface CsvTable {
  header: string[];
  rows: CsvRow[];
}

function detectDelimiter(src: string): ',' | ';' | '\t' {
  const counts: Record<',' | ';' | '\t', number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    if (!inQuotes && (ch === ',' || ch === ';' || ch === '\t')) counts[ch]++;
  }
  let best: ',' | ';' | '\t' = ',';
  for (const d of [';', '\t'] as const) {
    if (counts[d] > counts[best]) best = d;
  }
  return best;
}

function parseCsvTable(text: string): CsvTable {
  let src = String(text ?? '');
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  if (!src.trim()) return { header: [], rows: [] };

  const delimiter = detectDelimiter(src);
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  let i = 0;

  const finishCell = (): void => {
    cells.push(cell);
    cell = '';
  };
  const finishRow = (): void => {
    finishCell();
    if (cells.some((c) => c.trim() !== '')) rows.push({ cells, line: recordLine });
    cells = [];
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
        i += 1;
        continue;
      }
      if (ch === '\r' && src[i + 1] === '\n') {
        cell += '\n';
        line++;
        i += 2;
        continue;
      }
      if (ch === '\n' || ch === '\r') {
        cell += '\n';
        line++;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell === '') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      finishCell();
      i += 1;
      continue;
    }
    if (ch === '\r' && src[i + 1] === '\n') {
      finishRow();
      i += 2;
      line++;
      recordLine = line;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      finishRow();
      i += 1;
      line++;
      recordLine = line;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (cell !== '' || cells.length > 0) finishRow();

  if (rows.length === 0) return { header: [], rows: [] };
  const header = rows[0].cells.map((c) => c.replace(/^\uFEFF/, '').trim());
  return { header, rows: rows.slice(1) };
}

// ═══════════════════════════════════════════════════════════════════════════
// Разбор значений
// ═══════════════════════════════════════════════════════════════════════════

const pad2 = (n: number): string => String(n).padStart(2, '0');
const round2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * Контракт дат импорта (детерминированный, без пересчёта в локальный пояс):
 *  - ISO `YYYY-MM-DD` / `YYYY/MM/DD`, в т.ч. с временем (`T` или пробел) и `Z`/смещением:
 *    календарная дата берётся по части строки до `T`/пробела — это дата источника
 *    (UTC-дата для `...Z`), как её пишут Strong / Hevy / Liftosaur; локальный пояс
 *    не применяется, поэтому `2026-12-01T23:30:00Z` → `2026-12-01`;
 *  - `DD.MM.YYYY` и `DD-MM-YYYY` — день-месяц-год;
 *  - `MM/DD/YYYY` — месяц-день-год (как в Strong/Hevy); если первый компонент > 12
 *    и второй ≤ 12, строка трактуется как `DD/MM/YYYY` (`25/12/2025` → `2025-12-25`).
 */
function normalizeDate(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (iso) {
    const out = `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;
    return isIsoDate(out) ? out : null;
  }
  const dmy = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+.*)?$/.exec(s);
  if (dmy) {
    const out = `${dmy[3]}-${pad2(Number(dmy[2]))}-${pad2(Number(dmy[1]))}`;
    return isIsoDate(out) ? out : null;
  }
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+.*)?$/.exec(s);
  if (slash) {
    const first = Number(slash[1]);
    const second = Number(slash[2]);
    const dayFirst = first > 12 && second <= 12;
    const month = dayFirst ? second : first;
    const day = dayFirst ? first : second;
    const out = `${slash[3]}-${pad2(month)}-${pad2(day)}`;
    return isIsoDate(out) ? out : null;
  }
  const dashed = /^(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+.*)?$/.exec(s);
  if (dashed) {
    const out = `${dashed[3]}-${pad2(Number(dashed[2]))}-${pad2(Number(dashed[1]))}`;
    return isIsoDate(out) ? out : null;
  }
  return null;
}

function unitFromHeader(header: string): 'kg' | 'lb' {
  const h = normalizeHeader(header);
  if (/(^|[^a-z])(?:lb|lbs|pound|pounds)([^a-z]|$)/.test(h)) return 'lb';
  return 'kg';
}

function unitFromCell(raw: string): 'kg' | 'lb' | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/(^|[^a-z])(?:lbs?|pounds?)([^a-z]|$)/.test(s)) return 'lb';
  if (/(^|[^a-z])(?:kgs?|kilograms?)([^a-z]|$)/.test(s) || s.includes('кг')) return 'kg';
  return null;
}

type ParsedWeight = { ok: true; weightKg: number; fromLb: boolean } | { ok: false };

function parseWeightCell(raw: string, fallbackUnit: 'kg' | 'lb'): ParsedWeight {
  const original = String(raw ?? '').trim();
  if (!original) return { ok: true, weightKg: 0, fromLb: false };
  const lower = original.toLowerCase();
  if (lower === 'bw' || lower === 'bodyweight' || lower === 'собственный вес' || lower === 'свой вес') {
    return { ok: true, weightKg: 0, fromLb: false };
  }
  let unit: 'kg' | 'lb' | null = null;
  if (/(^|[^a-z])(?:lbs?|pounds?)([^a-z]|$)/.test(lower)) unit = 'lb';
  else if (/(^|[^a-z])(?:kgs?|kilograms?)([^a-z]|$)/.test(lower) || lower.includes('кг')) unit = 'kg';

  const cleaned = lower
    .replace(/(?:kgs?|kilograms?|lbs?|pounds?|кг|фунт\w*)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const numeric = cleaned.replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(numeric)) return { ok: false };
  const value = Number(numeric);
  if (!Number.isFinite(value) || value < 0) return { ok: false };
  const effectiveUnit = unit ?? fallbackUnit;
  const weightKg = round2(effectiveUnit === 'lb' ? value * KG_PER_LB : value);
  return { ok: true, weightKg, fromLb: effectiveUnit === 'lb' };
}

function parseReps(raw: string): number | null {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!/^\d+(?:\.0+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0 || n > MAX_REPS) return null;
  return n;
}

function parseOptionalNumber(raw: string, min: number, max: number): number | undefined {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!s) return undefined;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)) return undefined;
  const n = Number(s);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

function parseSetOrder(raw: string): number | null {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function lowerSpaces(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

// ═══════════════════════════════════════════════════════════════════════════
// Парсинг CSV тренировок
// ═══════════════════════════════════════════════════════════════════════════

interface ParsedRow {
  rowIndex: number;
  date: string;
  exerciseName: string;
  setOrder: number | null;
  weightKg: number;
  reps: number;
  rir?: number;
  rpe?: number;
  workoutName: string;
}

interface ExerciseAccumulator {
  name: string;
  sets: { order: number | null; rowIndex: number; set: ImportedWorkoutSet }[];
}

interface WorkoutAccumulator {
  date: string;
  name: string;
  source: WorkoutCsvSource;
  exercises: Map<string, ExerciseAccumulator>;
}

function parseWorkoutCsvTable(table: CsvTable, hint?: string): WorkoutImportResult {
  const warnings: string[] = [];
  const addWarning = (message: string): void => {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
  };

  if (table.header.length === 0) {
    return { source: 'unknown', workouts: [], skippedRows: 0, warnings: ['CSV пуст — нет данных для импорта.'] };
  }

  const headers = table.header;
  const normHeaders = headers.map((h) => normalizeHeader(h));
  const detected = detectWorkoutCsvSource(headers);
  const source: WorkoutCsvSource = normalizeSourceHint(hint) ?? detected;
  if (source === 'liftosaur') return parseLiftosaurTable(table);
  const cols = resolveColumns(normHeaders);

  if (cols.date === undefined || cols.exercise === undefined || cols.reps === undefined) {
    return {
      source,
      workouts: [],
      skippedRows: table.rows.length,
      warnings: ['Не найдены обязательные колонки: дата, упражнение и повторы — импорт невозможен.'],
    };
  }
  if (table.rows.length === 0) {
    return { source, workouts: [], skippedRows: 0, warnings: ['В CSV нет строк с данными.'] };
  }

  if (cols.weight === undefined) {
    addWarning('Колонка веса не найдена — вес считается 0 (собственный вес).');
  }
  const weightHeaderUnit: 'kg' | 'lb' = cols.weight !== undefined ? unitFromHeader(normHeaders[cols.weight]) : 'kg';

  let skippedRows = 0;
  let convertedFromLb = 0;
  const parsedRows: ParsedRow[] = [];

  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex++) {
    const row = table.rows[rowIndex];
    const line = row.line;
    const get = (colIdx: number | undefined): string =>
      colIdx !== undefined ? String(row.cells[colIdx] ?? '').trim() : '';

    const dateRaw = get(cols.date);
    const date = normalizeDate(dateRaw);
    if (!date) {
      skippedRows++;
      addWarning(`Строка ${line}: невалидная дата «${dateRaw}» — строка пропущена.`);
      continue;
    }
    const exerciseName = get(cols.exercise);
    if (!exerciseName) {
      skippedRows++;
      addWarning(`Строка ${line}: пустое упражнение — строка пропущена.`);
      continue;
    }
    const repsRaw = get(cols.reps);
    const reps = parseReps(repsRaw);
    if (reps === null) {
      skippedRows++;
      addWarning(`Строка ${line}: невалидные повторы «${repsRaw}» — строка пропущена.`);
      continue;
    }

    let weightKg = 0;
    let fromLb = false;
    if (cols.weight !== undefined) {
      let fallbackUnit: 'kg' | 'lb' = weightHeaderUnit;
      if (cols.unit !== undefined) {
        const rowUnit = unitFromCell(get(cols.unit));
        if (rowUnit) fallbackUnit = rowUnit;
      }
      const rawWeight = get(cols.weight);
      const parsedWeight = parseWeightCell(rawWeight, fallbackUnit);
      if (!parsedWeight.ok) {
        skippedRows++;
        addWarning(`Строка ${line}: невалидный вес «${rawWeight}» — строка пропущена.`);
        continue;
      }
      weightKg = parsedWeight.weightKg;
      fromLb = parsedWeight.fromLb;
    }
    if (fromLb) convertedFromLb++;

    const rpe = cols.rpe !== undefined ? parseOptionalNumber(get(cols.rpe), RPE_MIN, RPE_MAX) : undefined;
    const rir = cols.rir !== undefined ? parseOptionalNumber(get(cols.rir), RIR_MIN, RIR_MAX) : undefined;
    const setOrder = cols.setOrder !== undefined ? parseSetOrder(get(cols.setOrder)) : null;
    const workoutName = cols.name !== undefined ? get(cols.name) : '';

    parsedRows.push({
      rowIndex,
      date,
      exerciseName,
      setOrder,
      weightKg,
      reps,
      rir,
      rpe,
      workoutName,
    });
  }

  const groups = new Map<string, WorkoutAccumulator>();
  const useNameInKey = source === 'strong' || source === 'hevy';
  for (const r of parsedRows) {
    const nameKey = useNameInKey ? lowerSpaces(r.workoutName) : '';
    const key = `${r.date}|${nameKey}`;
    let group = groups.get(key);
    if (!group) {
      group = { date: r.date, name: r.workoutName, source, exercises: new Map() };
      groups.set(key, group);
    } else if (!group.name && r.workoutName) {
      group.name = r.workoutName;
    }
    const exKey = lowerSpaces(r.exerciseName);
    let ex = group.exercises.get(exKey);
    if (!ex) {
      ex = { name: r.exerciseName, sets: [] };
      group.exercises.set(exKey, ex);
    }
    const set: ImportedWorkoutSet = { weightKg: r.weightKg, reps: r.reps };
    if (r.rir !== undefined) set.rir = r.rir;
    if (r.rpe !== undefined) set.rpe = r.rpe;
    ex.sets.push({ order: r.setOrder, rowIndex: r.rowIndex, set });
  }

  const workouts: ImportedWorkout[] = [];
  for (const group of groups.values()) {
    const exercises: ImportedWorkoutExercise[] = [];
    for (const ex of group.exercises.values()) {
      const sorted = [...ex.sets].sort((a, b) => {
        const ao = a.order ?? Number.POSITIVE_INFINITY;
        const bo = b.order ?? Number.POSITIVE_INFINITY;
        if (ao !== bo) return ao - bo;
        return a.rowIndex - b.rowIndex;
      });
      exercises.push({ exerciseName: ex.name, sets: sorted.map((s) => s.set) });
    }
    const name = group.name.trim();
    workouts.push({
      date: group.date,
      ...(name ? { name } : {}),
      exercises,
      source: group.source,
    });
  }

  if (convertedFromLb > 0) {
    addWarning(`Пересчитано из фунтов (lb) в кг: ${convertedFromLb} подход(ов).`);
  }

  return { source, workouts, skippedRows, warnings };
}

// ═══════════════════════════════════════════════════════════════════════════
// Liftosaur CSV
// ═══════════════════════════════════════════════════════════════════════════

/** Дата Liftosaur: локальная дата из ISO-строки до `T`/пробела, иначе normalizeDate. */
function parseLiftosaurDate(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (iso) {
    const out = `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;
    if (isIsoDate(out)) return out;
  }
  return normalizeDate(s);
}

function parseLiftosaurTable(table: CsvTable): WorkoutImportResult {
  const warnings: string[] = [];
  const addWarning = (message: string): void => {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
  };
  const result = (workouts: ImportedWorkout[], skippedRows: number, warmupSkipped: number): WorkoutImportResult => ({
    source: 'liftosaur',
    formatLabel: LIFTOSAUR_FORMAT_LABEL,
    workouts,
    skippedRows,
    warmupSkipped,
    warnings,
  });

  const norm = table.header.map((h) => normalizeHeader(h));
  const find = (aliases: readonly string[]): number | undefined => findColumn(norm, (h) => aliases.includes(h));
  const dateCol = find(['workout datetime', 'workout date', 'date']);
  const programCol = find(['program']);
  const dayCol = find(['day name', 'day']);
  const exerciseCol = find(['exercise']);
  const warmupCol = find(['is warmup set', 'is warmup', 'warmup']);
  const repsCol = find(['completed reps']);
  const completedRpeCol = find(['completed rpe']);
  const logRpeCol = find(['log rpe']);
  const weightValueCol = find(['completed weight value']);
  const weightUnitCol = find(['completed weight unit']);

  if (dateCol === undefined || exerciseCol === undefined || repsCol === undefined) {
    addWarning(
      'Не найдены обязательные колонки Liftosaur: Workout DateTime, Exercise, Completed Reps — импорт невозможен.',
    );
    return result([], table.rows.length, 0);
  }
  if (table.rows.length === 0) {
    addWarning('В CSV нет строк с данными.');
    return result([], 0, 0);
  }
  if (weightValueCol === undefined) {
    addWarning('Колонка Completed Weight Value не найдена — вес считается 0 (собственный вес).');
  }

  let skippedRows = 0;
  let warmupSkipped = 0;
  let convertedFromLb = 0;
  const groups = new Map<string, { date: string; name: string; exercises: Map<string, ExerciseAccumulator> }>();

  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex++) {
    const row = table.rows[rowIndex];
    const get = (colIdx: number | undefined): string =>
      colIdx !== undefined ? String(row.cells[colIdx] ?? '').trim() : '';

    const warmupRaw = get(warmupCol).toLowerCase();
    if (warmupRaw === '1' || warmupRaw === 'true' || warmupRaw === 'yes' || warmupRaw === 'да') {
      warmupSkipped++;
      continue;
    }

    const dateRaw = get(dateCol);
    const date = parseLiftosaurDate(dateRaw);
    if (!date) {
      skippedRows++;
      addWarning(`Строка ${row.line}: невалидная дата «${dateRaw}» — строка пропущена.`);
      continue;
    }
    const exerciseName = get(exerciseCol);
    if (!exerciseName) {
      skippedRows++;
      addWarning(`Строка ${row.line}: пустое упражнение — строка пропущена.`);
      continue;
    }
    const repsRaw = get(repsCol);
    const reps = parseReps(repsRaw);
    if (reps === null) {
      skippedRows++;
      addWarning(`Строка ${row.line}: невалидные повторы «${repsRaw}» — строка пропущена.`);
      continue;
    }

    let weightKg = 0;
    let fromLb = false;
    if (weightValueCol !== undefined) {
      const rawWeight = get(weightValueCol);
      const fallbackUnit: 'kg' | 'lb' = unitFromCell(get(weightUnitCol)) ?? 'kg';
      const parsedWeight = parseWeightCell(rawWeight, fallbackUnit);
      if (!parsedWeight.ok) {
        skippedRows++;
        addWarning(`Строка ${row.line}: невалидный вес «${rawWeight}» — строка пропущена.`);
        continue;
      }
      weightKg = parsedWeight.weightKg;
      fromLb = parsedWeight.fromLb;
    }
    if (fromLb) convertedFromLb++;

    const completedRpe =
      completedRpeCol !== undefined ? parseOptionalNumber(get(completedRpeCol), RPE_MIN, RPE_MAX) : undefined;
    const rpe =
      completedRpe ?? (logRpeCol !== undefined ? parseOptionalNumber(get(logRpeCol), RPE_MIN, RPE_MAX) : undefined);

    const program = get(programCol);
    const dayName = get(dayCol);
    const workoutName = [program, dayName].filter((part) => part.length > 0).join(' — ');
    const key = `${date}|${lowerSpaces(program)}|${lowerSpaces(dayName)}`;
    let group = groups.get(key);
    if (!group) {
      group = { date, name: workoutName, exercises: new Map() };
      groups.set(key, group);
    } else if (!group.name && workoutName) {
      group.name = workoutName;
    }
    const exKey = lowerSpaces(exerciseName);
    let ex = group.exercises.get(exKey);
    if (!ex) {
      ex = { name: exerciseName, sets: [] };
      group.exercises.set(exKey, ex);
    }
    const set: ImportedWorkoutSet = { weightKg, reps };
    if (rpe !== undefined) set.rpe = rpe;
    ex.sets.push({ order: null, rowIndex, set });
  }

  if (convertedFromLb > 0) {
    addWarning(`Пересчитано из фунтов (lb) в кг: ${convertedFromLb} подход(ов).`);
  }

  const workouts: ImportedWorkout[] = [];
  for (const group of groups.values()) {
    const exercises: ImportedWorkoutExercise[] = [];
    for (const ex of group.exercises.values()) {
      exercises.push({ exerciseName: ex.name, sets: ex.sets.map((s) => s.set) });
    }
    workouts.push({
      date: group.date,
      ...(group.name ? { name: group.name } : {}),
      exercises,
      source: 'liftosaur',
    });
  }

  return result(workouts, skippedRows, warmupSkipped);
}

// ═══════════════════════════════════════════════════════════════════════════
// wger JSON (сессии + логи)
// ═══════════════════════════════════════════════════════════════════════════

const WGER_NESTED_LOG_KEYS = ['logs', 'workoutlog_set', 'workout_logs', 'workoutlogs', 'workoutLogs'] as const;
const WGER_SESSION_KEYS = ['sessions', 'workoutsessions', 'workout_sessions', 'workoutSessions'] as const;
const WGER_LOG_KEYS = ['logs', 'workoutlogs', 'workout_logs', 'workoutLogs'] as const;
const WGER_DATE_KEYS = ['date', 'datetime_start', 'datetimeStart', 'datetime', 'start', 'start_time'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unwrapResultsArray(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Array.isArray(value.results)) return value.results;
  return null;
}

function nestedLogsOf(raw: Record<string, unknown>): unknown[] | null {
  for (const key of WGER_NESTED_LOG_KEYS) {
    const arr = unwrapResultsArray(raw[key]);
    if (arr) return arr;
  }
  return null;
}

function looksLikeWgerLog(raw: Record<string, unknown>): boolean {
  if (nestedLogsOf(raw)) return false;
  return 'repetitions' in raw || 'reps' in raw || 'session' in raw || 'exercise' in raw || 'weight' in raw;
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function normalizeSessionRef(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    const fromUrl = /\/workoutsession(?:s)?\/([^/?#]+)\/?/i.exec(s);
    return fromUrl ? fromUrl[1] : s;
  }
  if (isRecord(value)) return normalizeSessionRef(value.id ?? value.sessionId ?? value.pk);
  return null;
}

function wgerSessionDate(raw: Record<string, unknown>): { date: string | null; raw: string } {
  let firstRaw = '';
  for (const key of WGER_DATE_KEYS) {
    const value = raw[key];
    const text =
      typeof value === 'string'
        ? value.trim()
        : typeof value === 'number' && Number.isFinite(value)
          ? String(value)
          : '';
    if (!text) continue;
    if (!firstRaw) firstRaw = text;
    const date = normalizeDate(text);
    if (date) return { date, raw: text };
  }
  return { date: null, raw: firstRaw };
}

function wgerWeightUnit(value: unknown): 'kg' | 'lb' {
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (/(^|[^a-z])(?:lb|lbs|pound|pounds)([^a-z]|$)/.test(s)) return 'lb';
    return 'kg';
  }
  if (isRecord(value)) {
    for (const key of ['name', 'code', 'slug', 'label', 'unit', 'abbreviation', 'short_name']) {
      if (value[key] !== undefined && wgerWeightUnit(value[key]) === 'lb') return 'lb';
    }
  }
  return 'kg';
}

function parsedWeightFromValue(value: unknown, unit: 'kg' | 'lb'): ParsedWeight {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { ok: false };
    return parseWeightCell(String(value), unit);
  }
  if (typeof value === 'string') return parseWeightCell(value, unit);
  return { ok: false };
}

function wgerWeight(raw: Record<string, unknown>): ParsedWeight {
  for (const key of ['weightKg', 'weight_kg']) {
    const explicit = raw[key];
    if (explicit !== undefined && explicit !== null && explicit !== '') {
      return parsedWeightFromValue(explicit, 'kg');
    }
  }
  const value = raw.weight;
  if (value === undefined || value === null || value === '') return { ok: true, weightKg: 0, fromLb: false };
  const unit = wgerWeightUnit(raw.weight_unit ?? raw.weightUnit ?? raw.unit);
  return parsedWeightFromValue(value, unit);
}

function wgerReps(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0 || value > MAX_REPS) return null;
    return value;
  }
  if (typeof value === 'string') return parseReps(value);
  return null;
}

function wgerOptionalNumber(value: unknown, min: number, max: number): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= min && value <= max ? value : undefined;
  }
  if (typeof value === 'string') return parseOptionalNumber(value, min, max);
  return undefined;
}

function wgerExerciseName(
  log: Record<string, unknown>,
  warnedIds: Set<string>,
  addWarning: (message: string) => void,
): string {
  const fallbackById = (id: unknown): string => {
    const text = typeof id === 'number' && Number.isFinite(id) ? String(id) : typeof id === 'string' ? id.trim() : '';
    if (!text) return '';
    if (!warnedIds.has(text)) {
      warnedIds.add(text);
      addWarning(`Упражнение #${text}: название не передано — импортировано как «Упражнение #${text}».`);
    }
    return `Упражнение #${text}`;
  };
  const resolve = (value: unknown, depth: number): string => {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return fallbackById(value);
    if (!isRecord(value) || depth > 4) return '';
    if (typeof value.name === 'string' && value.name.trim()) return value.name.trim();
    if (value.exercise !== undefined) {
      const nested = resolve(value.exercise, depth + 1);
      if (nested) return nested;
    }
    if (Array.isArray(value.translations)) {
      for (const translation of value.translations) {
        if (!isRecord(translation)) continue;
        if (typeof translation.name === 'string' && translation.name.trim()) return translation.name.trim();
      }
    }
    if (value.id !== undefined) return fallbackById(value.id);
    return '';
  };
  const rawExercise = log.exercise ?? log.exercise_name ?? log.exerciseName ?? log.exercise_title;
  return resolve(rawExercise, 0);
}

/** Ключ дедупликации лога wger по id (числовой/строковый), если он передан. */
function wgerLogDedupeId(raw: Record<string, unknown>): string | null {
  const id = raw.id;
  if (typeof id === 'number' && Number.isFinite(id)) return `id:${id}`;
  if (typeof id === 'string' && id.trim()) return `id:${id.trim()}`;
  return null;
}

function wgerLogLabel(raw: unknown, index: number): string {
  if (isRecord(raw)) {
    const id = raw.id;
    if (typeof id === 'number' && Number.isFinite(id)) return `Лог #${id}`;
    if (typeof id === 'string' && id.trim()) return `Лог #${id.trim()}`;
  }
  return `Лог ${index + 1}`;
}

interface WgerSessionInfo {
  key: string;
  id: string;
  date: string | null;
  dateRaw: string;
  name: string;
  nestedLogs: unknown[];
}

interface WgerWorkoutAcc {
  date: string;
  name: string;
  exercises: Map<string, { name: string; sets: ImportedWorkoutSet[] }>;
}

function parseWgerJson(text: string): WorkoutImportResult {
  const warnings: string[] = [];
  const addWarning = (message: string): void => {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
  };
  const build = (workouts: ImportedWorkout[], skippedRows: number): WorkoutImportResult => ({
    source: 'wger',
    formatLabel: WGER_FORMAT_LABEL,
    workouts,
    skippedRows,
    warnings,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    addWarning(`Не удалось разобрать JSON: ${message}`);
    return build([], 0);
  }

  const sessionItems: unknown[] = [];
  const logItems: unknown[] = [];
  let recognized = false;
  const pushArray = (target: unknown[], value: unknown, label: string): void => {
    const arr = unwrapResultsArray(value);
    if (arr) {
      target.push(...arr);
      return;
    }
    addWarning(`Поле «${label}» не является массивом — пропущено.`);
  };
  const splitArray = (items: unknown[]): void => {
    for (const item of items) {
      if (isRecord(item) && looksLikeWgerLog(item)) logItems.push(item);
      else sessionItems.push(item);
    }
  };

  if (Array.isArray(parsed)) {
    splitArray(parsed);
    recognized = true;
  } else if (isRecord(parsed)) {
    let hasExplicit = false;
    for (const key of WGER_SESSION_KEYS) {
      if (key in parsed) {
        hasExplicit = true;
        recognized = true;
        pushArray(sessionItems, parsed[key], key);
      }
    }
    for (const key of WGER_LOG_KEYS) {
      if (key in parsed) {
        hasExplicit = true;
        recognized = true;
        pushArray(logItems, parsed[key], key);
      }
    }
    if (!hasExplicit && 'results' in parsed) {
      const results = unwrapResultsArray(parsed.results);
      if (results) splitArray(results);
      else addWarning('Поле «results» не является массивом — пропущено.');
      recognized = true;
    }
    if (!hasExplicit && !('results' in parsed)) {
      if (looksLikeWgerLog(parsed)) {
        logItems.push(parsed);
        recognized = true;
      } else if (
        nestedLogsOf(parsed) !== null ||
        'id' in parsed ||
        'date' in parsed ||
        'datetime_start' in parsed ||
        'datetimeStart' in parsed
      ) {
        sessionItems.push(parsed);
        recognized = true;
      }
    }
  }

  if (!recognized) {
    addWarning(
      'Не найден формат wger JSON: ожидаются сессии (sessions/workoutsessions) и/или логи (logs/workoutlogs).',
    );
    return build([], 0);
  }
  if (sessionItems.length === 0 && logItems.length === 0) {
    addWarning('В wger JSON нет сессий и логов для импорта.');
    return build([], 0);
  }

  const sessions: WgerSessionInfo[] = [];
  const sessionsByRef = new Map<string, WgerSessionInfo>();
  let skippedRows = 0;
  let convertedFromLb = 0;

  sessionItems.forEach((item, index) => {
    if (!isRecord(item)) {
      skippedRows++;
      addWarning(`Сессия ${index + 1}: некорректная запись — пропущена.`);
      return;
    }
    const rawId = normalizeSessionRef(item.id ?? item.sessionId ?? item.pk);
    const id = rawId ?? String(index + 1);
    const { date, raw: dateRaw } = wgerSessionDate(item);
    const notes = textOf(item.notes);
    const name = `wger · сессия #${id}${notes ? ` — ${notes}` : ''}`;
    const info: WgerSessionInfo = {
      key: rawId ? `ref:${rawId}` : `anon:${index}`,
      id,
      date,
      dateRaw,
      name,
      nestedLogs: nestedLogsOf(item) ?? [],
    };
    sessions.push(info);
    if (rawId && !sessionsByRef.has(rawId)) sessionsByRef.set(rawId, info);
  });

  const workoutMap = new Map<string, WgerWorkoutAcc>();
  const warnedExerciseIds = new Set<string>();
  // Один и тот же лог может прийти и в sessions[].logs, и в верхнеуровневом logs
  // (или дублироваться между источниками). Дедуплицируем в рамках импорта: по id,
  // а для логов без id — по сигнатуре нормализованных значений
  // session|exerciseKey|repetitions|weightKg|rir|rpe. Логи с разными id по
  // сигнатуре не схлопываем: два одинаковых рабочих подхода — это не дубль.
  const seenLogIds = new Set<string>();
  const seenLogSignatures = new Set<string>();

  const addLog = (session: WgerSessionInfo, rawLog: unknown, label: string): void => {
    if (!isRecord(rawLog)) {
      skippedRows++;
      addWarning(`${label}: некорректная запись лога — пропущена.`);
      return;
    }
    const dedupeId = wgerLogDedupeId(rawLog);
    if (dedupeId && seenLogIds.has(dedupeId)) return;
    if (!session.date) {
      skippedRows++;
      addWarning(
        `${label}: у сессии #${session.id} невалидная дата${session.dateRaw ? ` «${session.dateRaw}»` : ''} — строка пропущена.`,
      );
      return;
    }
    const exerciseName = wgerExerciseName(rawLog, warnedExerciseIds, addWarning);
    if (!exerciseName) {
      skippedRows++;
      addWarning(`${label}: пустое упражнение — строка пропущена.`);
      return;
    }
    const repsRaw = rawLog.repetitions ?? rawLog.reps;
    const reps = wgerReps(repsRaw);
    if (reps === null) {
      skippedRows++;
      addWarning(`${label}: невалидные повторы «${textOf(repsRaw)}» — строка пропущена.`);
      return;
    }
    const weight = wgerWeight(rawLog);
    if (!weight.ok) {
      skippedRows++;
      addWarning(`${label}: невалидный вес «${textOf(rawLog.weight)}» — строка пропущена.`);
      return;
    }
    if (weight.fromLb) convertedFromLb++;

    const set: ImportedWorkoutSet = { weightKg: weight.weightKg, reps };
    const rir = wgerOptionalNumber(rawLog.rir, RIR_MIN, RIR_MAX);
    if (rir !== undefined) set.rir = rir;
    const rpe = wgerOptionalNumber(rawLog.rpe, RPE_MIN, RPE_MAX);
    if (rpe !== undefined) set.rpe = rpe;

    const exKey = lowerSpaces(exerciseName);
    const signature = dedupeId
      ? null
      : JSON.stringify([session.key, exKey, reps, weight.weightKg, rir ?? null, rpe ?? null]);
    if (signature && seenLogSignatures.has(signature)) return;

    let workout = workoutMap.get(session.key);
    if (!workout) {
      workout = { date: session.date, name: session.name, exercises: new Map() };
      workoutMap.set(session.key, workout);
    }
    let exercise = workout.exercises.get(exKey);
    if (!exercise) {
      exercise = { name: exerciseName, sets: [] };
      workout.exercises.set(exKey, exercise);
    }
    exercise.sets.push(set);
    if (dedupeId) seenLogIds.add(dedupeId);
    if (signature) seenLogSignatures.add(signature);
  };

  for (const session of sessions) {
    session.nestedLogs.forEach((rawLog, index) => {
      addLog(session, rawLog, wgerLogLabel(rawLog, index));
    });
  }

  logItems.forEach((item, index) => {
    if (!isRecord(item)) {
      skippedRows++;
      addWarning(`Лог ${index + 1}: некорректная запись — пропущена.`);
      return;
    }
    const label = wgerLogLabel(item, index);
    const sessionRef = normalizeSessionRef(item.session);
    const known = sessionRef ? sessionsByRef.get(sessionRef) : undefined;
    if (known) {
      addLog(known, item, label);
      return;
    }
    if (isRecord(item.session)) {
      const embedded = item.session;
      const { date, raw } = wgerSessionDate(embedded);
      if (!date) {
        skippedRows++;
        addWarning(`${label}: невалидная дата сессии${raw ? ` «${raw}»` : ''} — строка пропущена.`);
        return;
      }
      const embeddedId =
        normalizeSessionRef(embedded.id ?? embedded.sessionId ?? embedded.pk) ?? sessionRef ?? 'без id';
      const notes = textOf(embedded.notes);
      const info: WgerSessionInfo = {
        key: `embedded:${embeddedId}:${date}:${notes}`,
        id: embeddedId,
        date,
        dateRaw: raw,
        name: `wger · сессия #${embeddedId}${notes ? ` — ${notes}` : ''}`,
        nestedLogs: [],
      };
      addLog(info, item, label);
      return;
    }
    skippedRows++;
    addWarning(
      sessionRef
        ? `${label}: сессия #${sessionRef} не найдена — строка пропущена.`
        : `${label}: не указана сессия — строка пропущена.`,
    );
  });

  if (convertedFromLb > 0) {
    addWarning(`Пересчитано из фунтов (lb) в кг: ${convertedFromLb} подход(ов).`);
  }

  const workouts: ImportedWorkout[] = [];
  for (const workout of workoutMap.values()) {
    if (workout.exercises.size === 0) continue;
    const exercises: ImportedWorkoutExercise[] = [];
    for (const exercise of workout.exercises.values()) {
      exercises.push({ exerciseName: exercise.name, sets: exercise.sets });
    }
    workouts.push({ date: workout.date, name: workout.name, exercises, source: 'wger' });
  }
  return build(workouts, skippedRows);
}

// ═══════════════════════════════════════════════════════════════════════════
// Общая точка входа: JSON (wger) / CSV
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Разобрать импорт тренировок: JSON (wger) определяется по ведущему `{`/`[`,
 * иначе CSV (Strong / Hevy / FitNotes / Liftosaur / generic).
 */
export function parseWorkoutImport(text: string, hint?: string): WorkoutImportResult {
  const raw = String(text ?? '');
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  const hintNorm = String(hint ?? '')
    .trim()
    .toLowerCase();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return parseWgerJson(trimmed);
  if (hintNorm === 'wger') {
    return {
      source: 'wger',
      formatLabel: WGER_FORMAT_LABEL,
      workouts: [],
      skippedRows: 0,
      warnings: ['Ожидался JSON wger: текст должен начинаться с «{» или «[».'],
    };
  }
  const table = parseCsvTable(raw);
  return parseWorkoutCsvTable(table, hint);
}

/** Совместимая обёртка: теперь понимает и JSON (wger), и Liftosaur CSV. */
export function parseWorkoutCsv(csv: string, hint?: string): WorkoutImportResult {
  return parseWorkoutImport(csv, hint);
}

// ═══════════════════════════════════════════════════════════════════════════
// Слияние с дневником и откат
// ═══════════════════════════════════════════════════════════════════════════

function normalizeSigName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeSigDate(value: unknown): string {
  const s = String(value ?? '').trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return iso ? iso[1] : s;
}

function sigWeight(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? round2(n) : 0;
}

function sigReps(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

interface SignatureExercise {
  name: string;
  sets: { weight: unknown; reps: unknown }[];
}

function buildSignature(date: unknown, exercises: SignatureExercise[]): string {
  const entries = exercises
    .map((ex) => {
      const tokens = ex.sets.map((s) => `${sigWeight(s.weight)}x${sigReps(s.reps)}`).sort();
      return `${normalizeSigName(ex.name)}[${tokens.join(',')}]`;
    })
    .sort();
  return `${normalizeSigDate(date)}|${entries.join(';')}`;
}

function importedWorkoutSignature(workout: ImportedWorkout): string {
  const exercises = Array.isArray(workout?.exercises) ? workout.exercises : [];
  return buildSignature(
    workout?.date,
    exercises.map((ex) => ({
      name: ex?.exerciseName,
      sets: (Array.isArray(ex?.sets) ? ex.sets : []).map((s) => ({ weight: s?.weightKg, reps: s?.reps })),
    })),
  );
}

/** Сигнатура записи дневника вида {date, exercises:[{exerciseName, sets:[{weight,reps}]}]}; null — чужая запись. */
function diaryLogSignature(entry: unknown): string | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const log = entry as Record<string, unknown>;
  if (typeof log.date !== 'string' || !log.date.trim()) return null;
  if (!Array.isArray(log.exercises) || log.exercises.length === 0) return null;
  const exercises: SignatureExercise[] = [];
  for (const rawEx of log.exercises) {
    if (!rawEx || typeof rawEx !== 'object') return null;
    const ex = rawEx as Record<string, unknown>;
    const nameRaw = ex.exerciseName ?? ex.name ?? ex.exerciseId;
    if (typeof nameRaw !== 'string' || !nameRaw.trim()) return null;
    if (!Array.isArray(ex.sets)) return null;
    const sets: { weight: unknown; reps: unknown }[] = [];
    for (const rawSet of ex.sets) {
      if (!rawSet || typeof rawSet !== 'object') return null;
      const s = rawSet as Record<string, unknown>;
      sets.push({ weight: s.weight ?? s.weightKg ?? s.kg ?? 0, reps: s.reps ?? 0 });
    }
    exercises.push({ name: nameRaw, sets });
  }
  if (exercises.length === 0) return null;
  return buildSignature(log.date, exercises);
}

function cloneImportedWorkout(workout: ImportedWorkout): ImportedWorkout {
  const exercises = Array.isArray(workout.exercises) ? workout.exercises : [];
  const cloned: ImportedWorkoutExercise[] = exercises.map((ex) => {
    const sets = Array.isArray(ex?.sets) ? ex.sets : [];
    return {
      exerciseName: String(ex?.exerciseName ?? ''),
      sets: sets.map((s) => {
        const set: ImportedWorkoutSet = {
          weightKg: Number.isFinite(Number(s?.weightKg)) ? Number(s.weightKg) : 0,
          reps: Number.isFinite(Number(s?.reps)) ? Math.round(Number(s.reps)) : 0,
        };
        if (typeof s?.rir === 'number' && Number.isFinite(s.rir)) set.rir = s.rir;
        if (typeof s?.rpe === 'number' && Number.isFinite(s.rpe)) set.rpe = s.rpe;
        return set;
      }),
    };
  });
  const out: ImportedWorkout = {
    date: String(workout.date ?? ''),
    exercises: cloned,
    source: String(workout.source ?? 'unknown'),
  };
  if (typeof workout.name === 'string' && workout.name.trim()) out.name = workout.name.trim();
  return out;
}

function toDiaryLog(workout: ImportedWorkout): Record<string, unknown> {
  const exercises = (Array.isArray(workout.exercises) ? workout.exercises : []).map((ex) => ({
    exerciseName: String(ex?.exerciseName ?? ''),
    sets: (Array.isArray(ex?.sets) ? ex.sets : []).map((s) => {
      const set: Record<string, unknown> = {
        weight: Number.isFinite(Number(s?.weightKg)) ? Number(s.weightKg) : 0,
        reps: Number.isFinite(Number(s?.reps)) ? Math.round(Number(s.reps)) : 0,
      };
      if (typeof s?.rir === 'number' && Number.isFinite(s.rir)) set.rir = s.rir;
      if (typeof s?.rpe === 'number' && Number.isFinite(s.rpe)) set.rpe = s.rpe;
      return set;
    }),
  }));
  const name = typeof workout.name === 'string' && workout.name.trim() ? workout.name.trim() : 'Импорт';
  return {
    date: String(workout.date ?? ''),
    focus: 'import',
    name,
    exercises,
  };
}

/**
 * Добавить импортированные тренировки в дневник, пропуская дубли по сигнатуре
 * (дата + отсортированные упражнения + подходы вес×повторы). Вход не мутируется.
 */
export function mergeWorkoutsIntoDiary(
  existing: unknown[],
  imported: ImportedWorkout[],
): { merged: unknown[]; added: ImportedWorkout[]; duplicates: number } {
  const base = Array.isArray(existing) ? existing : [];
  const list = Array.isArray(imported) ? imported : [];
  const merged: unknown[] = [...base];
  const added: ImportedWorkout[] = [];
  const knownSignatures = new Set<string>();

  for (const entry of base) {
    const sig = diaryLogSignature(entry);
    if (sig) knownSignatures.add(sig);
  }

  let duplicates = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const workout = cloneImportedWorkout(raw);
    const sig = importedWorkoutSignature(workout);
    if (knownSignatures.has(sig)) {
      duplicates++;
      continue;
    }
    knownSignatures.add(sig);
    added.push(workout);
    merged.push(toDiaryLog(workout));
  }

  return { merged, added, duplicates };
}

/**
 * Откатить импорт: удалить из merged записи дневника, чья сигнатура совпадает
 * с любой из добавленных тренировок. Чужие/неузнанные записи сохраняются.
 */
export function undoImportedWorkouts(
  merged: unknown[],
  added: ImportedWorkout[],
): { merged: unknown[]; removed: number } {
  const base = Array.isArray(merged) ? merged : [];
  const list = Array.isArray(added) ? added : [];
  const addedSignatures = new Set<string>();
  for (const workout of list) {
    if (workout && typeof workout === 'object') addedSignatures.add(importedWorkoutSignature(workout));
  }
  if (addedSignatures.size === 0) return { merged: [...base], removed: 0 };

  const kept: unknown[] = [];
  let removed = 0;
  for (const entry of base) {
    const sig = diaryLogSignature(entry);
    if (sig && addedSignatures.has(sig)) {
      removed++;
      continue;
    }
    kept.push(entry);
  }
  return { merged: kept, removed };
}
