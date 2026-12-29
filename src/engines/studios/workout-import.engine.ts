/**
 * workout-import.engine.ts — L-V8 / X-02: надёжный импорт чужих CSV тренировок
 * без внешних библиотек (Strong / Hevy / FitNotes / generic).
 *
 * Чистые функции без побочных эффектов:
 *  - собственный RFC-4180-подобный парсер CSV: BOM, CRLF/LF/CR, кавычки `""`,
 *    запятые и переносы строк внутри кавычек, автоопределение разделителя
 *    (`,` / `;` / таб) по строке заголовков;
 *  - определение источника по заголовкам (case-insensitive, trim);
 *  - вес: кг по умолчанию, lbs → кг (×0.45359237) по заголовку, колонке
 *    Weight Unit или суффиксу значения; запятая как десятичный разделитель;
 *  - дата нормализуется к YYYY-MM-DD (ISO с временем, DD.MM.YYYY, MM/DD/YYYY);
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

export type WorkoutCsvSource = 'strong' | 'hevy' | 'fitnotes' | 'generic' | 'unknown';

export interface WorkoutImportResult {
  source: WorkoutCsvSource;
  workouts: ImportedWorkout[];
  skippedRows: number;
  warnings: string[];
}

const MAX_WARNINGS = 20;
const MAX_REPS = 1000;
const RPE_MIN = 1;
const RPE_MAX = 10;
const RIR_MIN = 0;
const RIR_MAX = 10;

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
    .trim();
}

function hasHeader(normHeaders: string[], aliases: string[]): boolean {
  return aliases.some((a) => normHeaders.includes(a));
}

export function detectWorkoutCsvSource(headers: string[]): WorkoutCsvSource {
  const norm = Array.isArray(headers) ? headers.map((h) => normalizeHeader(h)) : [];
  const hasExact = (name: string): boolean => norm.includes(name);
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
  if (h === 'strong' || h === 'hevy' || h === 'fitnotes' || h === 'generic') return h;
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

export function parseWorkoutCsv(csv: string, hint?: string): WorkoutImportResult {
  const warnings: string[] = [];
  const addWarning = (message: string): void => {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
  };

  const table = parseCsvTable(csv);
  if (table.header.length === 0) {
    return { source: 'unknown', workouts: [], skippedRows: 0, warnings: ['CSV пуст — нет данных для импорта.'] };
  }

  const headers = table.header;
  const normHeaders = headers.map((h) => normalizeHeader(h));
  const detected = detectWorkoutCsvSource(headers);
  const source: WorkoutCsvSource = normalizeSourceHint(hint) ?? detected;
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
