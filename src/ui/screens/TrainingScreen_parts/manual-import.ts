/**
 * manual-import.ts — импорт ручной программы из CSV/XLSX, которые пишет
 * `manual-export-pro.engine` (`buildProgramCsv` / `buildProgramXlsx`).
 *
 * ФОРМАТ ЭКСПОРТА (одна строка = один подход):
 *   Неделя, Фаза, День, Упражнение, Группа, Сеты, Повт, RIR, кг, %1RM,
 *   Скорость м/с (XLSX: «м/с»), Темп, Отдых с, Суперсет, Техника, Комментарий
 *
 * Что восстанавливается однозначно: недели/фазы/делод, дни, упражнения, группа
 * мышц, число подходов, повторы, RIR, вес, %1RM, скорость, темп, отдых, техника,
 * комментарий. Чего в формате нет — НЕ придумываем: тип/роль блока (в CSV их нет,
 * поэтому accessory/accessory), автор/цель/уровень (дефолты meta), связь
 * суперсета (экспорт пишет только флаг «да», без id партнёра).
 *
 * ПЛ-экспорт (одна строка на упражнение, «Сеты»=N) читается в компактной форме:
 * строка разворачивается в N одинаковых подходов — ровно то, что записано в файле.
 * Направление программы из CSV/XLSX не выводится, поэтому результат — ББ-программа.
 *
 * Пустые числовые ячейки остаются пустыми (вес/RIR/%1RM/скорость/отдых): «2 по
 * умолчанию» было бы выдуманным значением, а потребители и так читают `rir ?? 2`.
 */

import * as XLSX from 'xlsx';
import { isUserProgramShape, validateProgram } from '../../../engines/user-program/program-store';
import {
  newId,
  type BBProgramBody,
  type IntensityTechnique,
  type Phase,
  type UserBlock,
  type UserProgram,
  type UserSession,
  type UserSet,
  type UserWeek,
} from '../../../engines/user-program/user-program.types';

export interface ParseProgramOptions {
  /** Название программы (карточка передаёт имя файла без расширения). */
  title?: string;
}

export type ParseProgramResult = { ok: true; program: UserProgram } | { ok: false; error: string };

/* ───────────────────────── Колонки ───────────────────────── */

type ColKey =
  | 'week'
  | 'phase'
  | 'day'
  | 'exercise'
  | 'muscle'
  | 'sets'
  | 'reps'
  | 'rir'
  | 'weight'
  | 'pct'
  | 'velocity'
  | 'tempo'
  | 'rest'
  | 'superset'
  | 'technique'
  | 'comment';

const HEADER_ALIASES: Record<string, ColKey> = {
  неделя: 'week',
  фаза: 'phase',
  день: 'day',
  упражнение: 'exercise',
  группа: 'muscle',
  сеты: 'sets',
  повт: 'reps',
  rir: 'rir',
  кг: 'weight',
  '%1rm': 'pct',
  'скорость м/с': 'velocity',
  скорость: 'velocity',
  'м/с': 'velocity',
  темп: 'tempo',
  'отдых с': 'rest',
  отдых: 'rest',
  суперсет: 'superset',
  техника: 'technique',
  комментарий: 'comment',
};

const REQUIRED_COLUMNS: Array<{ key: ColKey; label: string }> = [
  { key: 'week', label: 'Неделя' },
  { key: 'day', label: 'День' },
  { key: 'exercise', label: 'Упражнение' },
  { key: 'sets', label: 'Сеты' },
  { key: 'reps', label: 'Повт' },
];

const PHASES: ReadonlySet<string> = new Set(['accumulation', 'intensification', 'deload', 'peaking']);

const TECHNIQUES: ReadonlySet<string> = new Set([
  'rest_pause',
  'drop_set',
  'myo_reps',
  'pause_rep',
  'mechanical_drop',
  'negative',
  'twenty_ones',
]);

const MAX_REPORTED_ERRORS = 5;
const MAX_SETS_PER_ROW = 30;
const MAX_WEEKS = 52;
const MAX_DAYS_PER_WEEK = 7;
const MAX_HEADER_SCAN_ROWS = 10;

/* ───────────────────────── Публичный API ───────────────────────── */

export function parseProgramCsv(text: string, opts?: ParseProgramOptions): ParseProgramResult {
  try {
    const rows = parseCsvRows(text);
    if (!rows.length) return fail('Файл пуст — в нём нет ни заголовка, ни строк программы.');
    return tableToProgram(rows, opts);
  } catch (err) {
    return fail(`Не удалось разобрать CSV: ${errorMessage(err)}`);
  }
}

export function parseProgramXlsx(data: ArrayBuffer | Uint8Array, opts?: ParseProgramOptions): ParseProgramResult {
  try {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (!bytes.byteLength) return fail('XLSX-файл пуст.');
    const wb = XLSX.read(bytes, { type: 'array' });
    const names: string[] = Array.isArray(wb.SheetNames) ? wb.SheetNames : [];
    if (!names.length) return fail('В XLSX нет листов — файл пуст или повреждён.');
    // buildProgramXlsx пишет лист «Программа» + «Сводка»; читаем только первый
    // лист с нашим заголовком, «Сводка» отбрасывается по несовпадению колонок.
    const ordered = [...names].sort((a, b) => Number(!isProgramSheetName(a)) - Number(!isProgramSheetName(b)));
    for (const name of ordered) {
      const ws = wb.Sheets[name];
      if (!ws) continue;
      const rows = sheetToRows(ws);
      if (rows.length && 'cols' in locateHeader(rows)) return tableToProgram(rows, opts);
    }
    return fail(
      `В XLSX нет листа с программой: нужны колонки ${REQUIRED_COLUMNS.map((c) => `«${c.label}»`).join(', ')}. ` +
        'Экспортируйте программу на шаге «Итог» → XLSX.',
    );
  } catch (err) {
    return fail(`Не удалось прочитать XLSX: файл повреждён или это не Excel (${errorMessage(err)}).`);
  }
}

/* ───────────────────────── Таблица → программа ───────────────────────── */

interface HeaderMatch {
  cols: Partial<Record<ColKey, number>>;
  missing: string[];
}

interface RowData {
  week: number;
  phase: Phase;
  deload: boolean;
  day: string;
  exercise: string;
  muscle: string;
  sets: number;
  reps: number | 'AMRAP';
  rir?: number;
  weight?: number;
  pct?: number;
  velocity?: number;
  tempo?: string;
  rest?: number;
  technique?: IntensityTechnique;
  comment?: string;
  line: number;
}

/** Последовательный ран строк одной сессии: имя дня + его строки подходов. */
interface DayRun {
  day: string;
  lines: RowData[];
}

function tableToProgram(rows: string[][], opts?: ParseProgramOptions): ParseProgramResult {
  const header = locateHeader(rows);
  if ('error' in header) return fail(header.error);

  const errors: string[] = [];
  const parsed: RowData[] = [];
  for (let i = header.headerIndex + 1; i < rows.length; i++) {
    if (errors.length >= MAX_REPORTED_ERRORS) break;
    const cells = rows[i];
    if (!cells || cells.every((cell) => !cleanCell(cell))) continue;
    const row = parseDataRow(cells, header.cols, i + 1, errors);
    if (row) parsed.push(row);
  }
  if (errors.length) return fail(errors.join('\n'));
  if (!parsed.length) {
    return fail('В файле нет строк с упражнениями — проверьте, что это экспорт программы, а не пустой шаблон.');
  }
  return buildProgram(parsed, opts);
}

function locateHeader(
  rows: string[][],
): { cols: Partial<Record<ColKey, number>>; headerIndex: number } | { error: string } {
  let best: { missing: string[] } | null = null;
  for (let i = 0; i < Math.min(rows.length, MAX_HEADER_SCAN_ROWS); i++) {
    const match = matchHeader(rows[i]);
    if (!match.missing.length) return { cols: match.cols, headerIndex: i };
    if (!best || match.missing.length < best.missing.length) best = { missing: match.missing };
  }
  if (!best) return { error: 'Файл пуст — в нём нет ни заголовка, ни строк программы.' };
  return {
    error:
      `Это не похоже на экспорт программы: в заголовке нет колонок ${best.missing.map((label) => `«${label}»`).join(', ')}. ` +
      'Экспортируйте программу на шаге «Итог» → CSV/XLSX.',
  };
}

function matchHeader(cells: string[]): HeaderMatch {
  const cols: Partial<Record<ColKey, number>> = {};
  cells.forEach((cell, index) => {
    const key = HEADER_ALIASES[normalizeHeader(cell)];
    if (key && cols[key] === undefined) cols[key] = index;
  });
  const missing = REQUIRED_COLUMNS.filter((col) => cols[col.key] === undefined).map((col) => col.label);
  return { cols, missing };
}

function parseDataRow(
  cells: string[],
  cols: Partial<Record<ColKey, number>>,
  line: number,
  errors: string[],
): RowData | null {
  const cell = (key: ColKey): string => {
    const index = cols[key];
    return index === undefined ? '' : cleanCell(cells[index]);
  };

  const exercise = cell('exercise');
  if (!exercise) return null; // ПЛ-мастер иногда пишет упражнение без названия — пропускаем, как и экспорт.

  const weekRaw = cell('week');
  const week = readNumber(weekRaw);
  if (typeof week !== 'number' || !Number.isInteger(week) || week < 1 || week > MAX_WEEKS) {
    errors.push(`Строка ${line}: «Неделя» — ожидается целое 1–${MAX_WEEKS}, получено «${show(weekRaw)}».`);
    return null;
  }

  const setsRaw = cell('sets');
  const sets = readNumber(setsRaw);
  if (typeof sets !== 'number' || !Number.isInteger(sets) || sets < 1 || sets > MAX_SETS_PER_ROW) {
    errors.push(`Строка ${line}: «Сеты» — ожидается целое 1–${MAX_SETS_PER_ROW}, получено «${show(setsRaw)}».`);
    return null;
  }

  const repsRaw = cell('reps');
  let reps: number | 'AMRAP';
  if (/^amrap$/i.test(repsRaw)) {
    reps = 'AMRAP';
  } else {
    const repsNumber = readNumber(repsRaw);
    if (typeof repsNumber !== 'number' || !Number.isInteger(repsNumber) || repsNumber < 1) {
      errors.push(`Строка ${line}: «Повт» — ожидается число повторений или AMRAP, получено «${show(repsRaw)}».`);
      return null;
    }
    reps = repsNumber;
  }

  const phaseCell = cell('phase');
  let phase: Phase = 'accumulation';
  let deload = false;
  if (phaseCell) {
    const withoutSuffix = phaseCell.replace(/\s*\(\s*deload\s*\)\s*$/i, '');
    deload = withoutSuffix !== phaseCell;
    const normalized = withoutSuffix.trim().toLowerCase();
    if (normalized === 'deload') {
      phase = 'deload';
      deload = true;
    } else if (PHASES.has(normalized)) {
      phase = normalized as Phase;
    } else {
      errors.push(
        `Строка ${line}: «Фаза» — неизвестная фаза «${phaseCell}» (ожидается accumulation/intensification/deload/peaking).`,
      );
      return null;
    }
  }

  const numberField = (
    key: ColKey,
    label: string,
    check: (value: number) => boolean,
    expected: string,
  ): number | undefined | false => {
    const raw = cell(key);
    if (!raw) return undefined;
    const value = readNumber(raw);
    if (typeof value !== 'number' || !check(value)) {
      errors.push(`Строка ${line}: «${label}» — ожидается ${expected}, получено «${show(raw)}».`);
      return false;
    }
    return value;
  };

  const rir = numberField('rir', 'RIR', (v) => v >= 0 && v <= 10, 'число 0–10');
  if (rir === false) return null;

  const weight = numberField('weight', 'кг', (v) => v >= 0, 'число ≥ 0');
  if (weight === false) return null;

  const pctRaw = numberField('pct', '%1RM', (v) => v > 0 && v <= 200, 'проценты 1–200 (например 75)');
  if (pctRaw === false) return null;

  const velocity = numberField('velocity', 'Скорость м/с', (v) => v > 0 && v <= 10, 'число 0–10');
  if (velocity === false) return null;

  const rest = numberField('rest', 'Отдых с', (v) => Number.isInteger(v) && v >= 0 && v <= 3600, 'целое 0–3600');
  if (rest === false) return null;

  const techniqueRaw = cell('technique').toLowerCase().replace(/\s+/g, '_');
  const technique = TECHNIQUES.has(techniqueRaw) ? (techniqueRaw as IntensityTechnique) : undefined;

  return {
    week,
    phase,
    deload,
    day: cell('day'),
    exercise,
    muscle: cell('muscle') || 'other',
    sets,
    reps,
    rir: rir === undefined ? undefined : rir,
    weight: weight === undefined ? undefined : weight,
    pct: pctRaw === undefined ? undefined : pctRaw / 100,
    velocity: velocity === undefined ? undefined : velocity,
    tempo: cell('tempo') || undefined,
    rest: rest === undefined ? undefined : rest,
    technique,
    comment: cell('comment') || undefined,
    line,
  };
}

function buildProgram(rows: RowData[], opts?: ParseProgramOptions): ParseProgramResult {
  const errors: string[] = [];

  // Неделя → дни последовательными ранами строк: новая сессия начинается, когда
  // «День» отличается от «Дня» предыдущей строки недели. Группировать по имени
  // нельзя: экспорт не пишет ни id, ни индекса сессии, поэтому сессии «День 1»
  // (или две без имени), разделённые другим днём, склеились бы в одну вместе с их
  // упражнениями. Два подряд идущих одинаковых «День» формат не различает — один ран.
  const byWeek = new Map<number, DayRun[]>();
  for (const row of rows) {
    let days = byWeek.get(row.week);
    if (!days) {
      days = [];
      byWeek.set(row.week, days);
    }
    const last = days[days.length - 1];
    if (last && last.day === row.day) last.lines.push(row);
    else days.push({ day: row.day, lines: [row] });
  }

  const weekNumbers = [...byWeek.keys()].sort((a, b) => a - b);
  const weeks: UserWeek[] = [];
  let daysPerWeek = 0;

  for (const weekNumber of weekNumbers) {
    const dayEntries = byWeek.get(weekNumber)!;
    if (dayEntries.length > MAX_DAYS_PER_WEEK) {
      errors.push(
        `Неделя ${weekNumber}: ${dayEntries.length} тренировочных дней — формат и meta.daysPerWeek поддерживают не больше ${MAX_DAYS_PER_WEEK}.`,
      );
      continue;
    }
    daysPerWeek = Math.max(daysPerWeek, dayEntries.length);
    const sessions: UserSession[] = dayEntries.map(({ day: dayName, lines }, index) => {
      const name = dayName || `День ${index + 1}`;
      return {
        id: newId('ses'),
        name,
        focus: '',
        blocks: buildBlocks(lines, weekNumber, name, errors),
      };
    });
    const allLines = dayEntries.flatMap((entry) => entry.lines);
    weeks.push({
      week: weekNumber,
      phase: allLines[0]?.phase ?? 'accumulation',
      deload: allLines.some((line) => line.deload),
      sessions,
    });
  }

  if (errors.length) return fail(errors.slice(0, MAX_REPORTED_ERRORS).join('\n'));

  const body: BBProgramBody = {
    direction: 'bb',
    microcycleTemplate: {
      daySlots: (weeks[0]?.sessions ?? []).map((session, index) => ({
        day: index + 1,
        label: session.name,
        muscles: [],
      })),
    },
    weeks,
    volumeBudget: {},
    progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
    constraints: { equipment: [] },
  };
  const now = new Date().toISOString();
  const program: UserProgram = {
    meta: {
      id: newId('prog'),
      title: opts?.title?.trim() || 'Импорт программы',
      author: 'Импорт',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek,
      weeks: Math.max(...weekNumbers),
      direction: 'bb',
      createdAt: now,
      updatedAt: now,
      source: 'custom',
    },
    bb: body,
  };

  if (!isUserProgramShape(program)) {
    return fail(
      'Не удалось собрать программу: структура не прошла проверку формата. Проверьте недели, дни и упражнения.',
    );
  }
  const blocking = validateProgram(program).filter((issue) => issue.level === 'error');
  if (blocking.length) {
    return fail(
      `Программа не прошла проверку: ${blocking
        .slice(0, 3)
        .map((issue) => issue.message)
        .join(' · ')}`,
    );
  }
  return { ok: true, program };
}

function buildBlocks(lines: RowData[], weekNumber: number, dayName: string, errors: string[]): UserBlock[] {
  // Подряд идущие строки одного упражнения с одинаковым «Сеты» — один блок
  // (экспорт пишет по строке на подход). Разные «Сеты» рядом = разные блоки.
  const runs: RowData[][] = [];
  for (const line of lines) {
    const last = runs[runs.length - 1];
    if (last && last[0].exercise === line.exercise && last[0].sets === line.sets) last.push(line);
    else runs.push([line]);
  }

  const blocks: UserBlock[] = [];
  for (const run of runs) {
    const declared = run[0].sets;
    const chunks: RowData[][] = [];
    if (run.length === 1) {
      // Компактная форма ПЛ-экспорта: одна строка описывает `declared` подходов.
      chunks.push(run);
    } else if (run.length % declared === 0) {
      for (let i = 0; i < run.length; i += declared) chunks.push(run.slice(i, i + declared));
    } else {
      errors.push(
        `Неделя ${weekNumber}, ${dayName}, «${run[0].exercise}»: указано ${declared} сетов, а строк ${run.length}. ` +
          'Одна строка = один подход; проверьте колонку «Сеты».',
      );
      continue;
    }

    for (const chunk of chunks) {
      const setRows = chunk.length === 1 && declared > 1 ? Array.from({ length: declared }, () => chunk[0]) : chunk;
      blocks.push({
        id: newId('blk'),
        // В CSV/XLSX нет типа и роли блока — нейтральный «аксессуар», не выдумываем базу.
        type: 'accessory',
        role: 'accessory',
        exerciseName: run[0].exercise,
        muscle: run[0].muscle,
        sets: setRows.map(rowToSet),
        comment: chunk.map((row) => row.comment).find(Boolean),
      });
    }
  }
  return blocks;
}

function rowToSet(row: RowData): UserSet {
  // `rir` в типе обязателен, но в файле его может не быть. Не подставляем 2 —
  // это было бы выдуманное число; потребители читают `set.rir ?? 2`.
  const set = { reps: row.reps } as UserSet;
  if (row.rir !== undefined) set.rir = row.rir;
  if (row.weight !== undefined) set.weight = row.weight;
  if (row.pct !== undefined) set.pctOf1RM = row.pct;
  if (row.velocity !== undefined) set.velocityMs = row.velocity;
  if (row.tempo) set.tempo = row.tempo;
  if (row.rest !== undefined) set.restSec = row.rest;
  if (row.technique) set.technique = row.technique;
  if (row.weight !== undefined) set.weightMode = 'kg';
  else if (row.pct !== undefined) set.weightMode = 'pct';
  else if (row.velocity !== undefined) set.weightMode = 'velocity';
  return set;
}

/* ───────────────────────── CSV / XLSX → строки ───────────────────────── */

function parseCsvRows(text: string): string[][] {
  const src = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const delimiter = detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (inQuotes) throw new Error('незакрытая кавычка — проверьте значения с символом «"»');
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Разделитель по первой непустой строке: наш экспорт — запятая, Excel-локаль — точка с запятой. */
function detectDelimiter(src: string): string {
  const firstLine = src.split('\n').find((line) => line.trim()) ?? '';
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch]++;
  }
  const [best] = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return best && best[1] > 0 ? best[0] : ',';
}

function sheetToRows(ws: XLSX.WorkSheet): string[][] {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  return rows.map((row) => (Array.isArray(row) ? row.map(cellText) : []));
}

function isProgramSheetName(name: string): boolean {
  return name.trim().toLowerCase() === 'программа';
}

/* ───────────────────────── Ячейки ───────────────────────── */

function normalizeHeader(value: string): string {
  return String(value ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function cellText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'да' : '';
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** trim + снятие защитного апострофа экспорта от формул Excel (`'=`, `'+`, `'-`, `'@`). */
function cleanCell(value: string): string {
  const trimmed = String(value ?? '').trim();
  return /^'[=+\-@]/.test(trimmed) ? trimmed.slice(1).trim() : trimmed;
}

/** Число из ячейки: `null` — пусто, `NaN` — не число. RU-запятая как десятичный разделитель. */
function readNumber(raw: string): number | null {
  const value = cleanCell(raw).replace(/\s+/g, '');
  if (!value) return null;
  const normalized = value.includes('.') ? value : value.replace(',', '.');
  return Number(normalized);
}

function show(raw: string): string {
  return cleanCell(raw) || 'пусто';
}

function fail(error: string): ParseProgramResult {
  return { ok: false, error };
}

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'неизвестная ошибка';
}
