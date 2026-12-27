/**
 * manual-import.ts — импорт ручной программы из CSV/XLSX, которые пишет
 * `manual-export-pro.engine` (`buildProgramCsv` / `buildProgramXlsx`).
 *
 * ФОРМАТ ЭКСПОРТА (одна строка = один подход, ПЛ — одна строка = один блок):
 *   Неделя, Фаза, День, Упражнение, Группа, Сеты, Повт, RIR, кг, %1RM,
 *   Скорость м/с (XLSX: «м/с»), Темп, Отдых с, Суперсет, Техника, Комментарий, Сессия, Блок
 *
 * Базовые 18 колонок — исторический контракт. Экспорт добавляет в конец
 * опциональные колонки, только если в данных есть соответствующее поле:
 *   День недели, Заметка недели, Заметка сессии, Разминка сессии, Заминка сессии,
 *   Длительность мин, Холд с, Тип сета, Режим веса, Делод применён, Свой вес,
 *   Разминочный активатор, Фокус дня, Техника блока, Тапер применён.
 * Импорт ищет колонки по заголовку (порядок не важен) и читает их опционально:
 * старые 18-колоночные файлы продолжают читаться без изменений.
 *
 * «Сессия» — 1-based индекс сессии внутри недели (для ПЛ — индекс дня). Колонка
 * необязательна: по ней строки группируются в сессии, поэтому два подряд идущих
 * одинаковых «День» (в том числе пустые) остаются разными сессиями. Пустая
 * ячейка наследует последний непустой маркер той же недели+дня, текстовая
 * («Утро», «Вечер») считается отсутствием маркера. В старых файлах без этой
 * колонки работает прежняя логика последовательных ранов.
 *
 * «Блок» — маркер компактной ПЛ-строки (1-based индекс упражнения в дне). Если
 * он заполнен, строка разворачивается в «Сеты» подходов именно этого блока и не
 * склеивается с соседними строками того же упражнения. Пустой «Блок» (ББ-строки)
 * — прежняя логика: одна строка = один подход. Старые файлы без колонки читаются
 * так же, как раньше.
 *
 * Что восстанавливается однозначно: недели/фазы/делод (включая deloadApplied и
 * taperApplied из колонок «Делод применён»/«Тапер применён»), дни/день недели, упражнения, группа мышц, число
 * подходов, повторы, RIR, вес, %1RM, скорость, темп, отдых, техника (включая
 * мульти-техники через `/`), холд, тип сета, режим веса, заметка/комментарий
 * блока, заметки/разминка/заминка/длительность сессии, заметка недели,
 * собственный вес, флаг разминочного активатора блока, фокус дня и техника
 * блока (cue). Чего в формате нет — НЕ придумываем: тип/роль блока
 * (в CSV их нет, поэтому accessory/accessory), автор/цель/уровень (дефолты meta),
 * связь суперсета (экспорт пишет только флаг «да», без id партнёра).
 *
 * ПЛ-экспорт (одна строка на упражнение, «Сеты»=N) читается в компактной форме:
 * строка разворачивается в N одинаковых подходов — ровно то, что записано в файле.
 * Направление программы из CSV/XLSX не выводится, поэтому результат — ББ-программа.
 *
 * Пустые числовые ячейки остаются пустыми (вес/RIR/%1RM/скорость/отдых/холд):
 * «2 по умолчанию» было бы выдуманным значением, а потребители и так читают
 * `rir ?? 2`. `0` в «%1RM» и «Скорости м/с» тоже читается как «не задано»
 * (старые экспорты писали 0 вместо пустой ячейки); отрицательные значения и
 * выход за диапазон остаются ошибкой строки.
 *
 * Краевые случаи проверяются явно, а не теряются молча: пустое «Упражнение» —
 * ошибка строки (иначе подходы частично заполненной ПЛ-программы исчезали без
 * сообщения), недели обязаны идти подряд 1..N (runtime читает `weeks[week - 1]`),
 * нечисловые/неконечные значения («Infinity», «1e309») — ошибка строки. Повторы-
 * диапазоны «8-10»/«8–10» сохраняются строкой (UserSet.reps — number | string),
 * одиночное число — числом, AMRAP — как раньше. «%1RM» — проценты 1–150
 * (72.5 → 0.725); значение 0 < x < 1 — ошибка «укажите проценты, а не долю».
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
  | 'comment'
  | 'session'
  | 'block'
  | 'dayOfWeek'
  | 'holdSeconds'
  | 'setKind'
  | 'weightMode'
  | 'weekNote'
  | 'sessionNote'
  | 'sessionWarmup'
  | 'sessionCooldown'
  | 'sessionMin'
  | 'deloadApplied'
  | 'taperApplied'
  | 'bodyweight'
  | 'warmupActivator'
  | 'sessionFocus'
  | 'blockTechnique'
  | 'sessionPhase'
  | 'sessionCharacter';

const HEADER_ALIASES: Record<string, ColKey> = {
  неделя: 'week',
  фаза: 'phase',
  день: 'day',
  'день недели': 'dayOfWeek',
  'день недели (0-6)': 'dayOfWeek',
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
  сессия: 'session',
  блок: 'block',
  // Опциональные колонки расширенного round-trip (в старых файлах их нет).
  'холд с': 'holdSeconds',
  холд: 'holdSeconds',
  'удержание с': 'holdSeconds',
  'тип сета': 'setKind',
  'тип подхода': 'setKind',
  'режим веса': 'weightMode',
  'заметка недели': 'weekNote',
  'заметка сессии': 'sessionNote',
  'заметка дня': 'sessionNote',
  'разминка сессии': 'sessionWarmup',
  разминка: 'sessionWarmup',
  'заминка сессии': 'sessionCooldown',
  заминка: 'sessionCooldown',
  'длительность мин': 'sessionMin',
  длительность: 'sessionMin',
  'делод применён': 'deloadApplied',
  'делод применен': 'deloadApplied',
  'тапер применён': 'taperApplied',
  'тапер применен': 'taperApplied',
  taperapplied: 'taperApplied',
  тапер: 'taperApplied',
  'свой вес': 'bodyweight',
  'разминочный активатор': 'warmupActivator',
  warmupactivator: 'warmupActivator',
  активатор: 'warmupActivator',
  'фокус дня': 'sessionFocus',
  фокус: 'sessionFocus',
  focus: 'sessionFocus',
  'focus of day': 'sessionFocus',
  'техника блока': 'blockTechnique',
  'block technique': 'blockTechnique',
  'technique block': 'blockTechnique',
  'technique cue': 'blockTechnique',
  cue: 'blockTechnique',
  'фаза сессии': 'sessionPhase',
  'фаза сессии (override)': 'sessionPhase',
  phaseoverride: 'sessionPhase',
  'phase override': 'sessionPhase',
  'характер сессии': 'sessionCharacter',
  характер: 'sessionCharacter',
  sessioncharacter: 'sessionCharacter',
  character: 'sessionCharacter',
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

const SET_KINDS = ['normal', 'amrap', 'emom', 'cluster', 'dropset', 'myo'] as const;
type SetKind = (typeof SET_KINDS)[number];

const WEIGHT_MODES = ['kg', 'pct', 'rpe', 'velocity'] as const;
type WeightMode = (typeof WEIGHT_MODES)[number];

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
  /** Число повторений, диапазон/схема строкой («8-10», «5/3/1+», «AMRAP-2»). */
  reps: number | string;
  rir?: number;
  weight?: number;
  pct?: number;
  velocity?: number;
  tempo?: string;
  rest?: number;
  technique?: IntensityTechnique;
  techniques?: IntensityTechnique[];
  comment?: string;
  dayOfWeek?: number;
  holdSeconds?: number;
  setKind?: SetKind;
  weightMode?: WeightMode;
  weekNote?: string;
  sessionNote?: string;
  sessionWarmup?: string;
  sessionCooldown?: string;
  sessionMin?: number;
  deloadApplied?: boolean;
  taperApplied?: boolean;
  bodyweight?: boolean;
  warmupActivator?: boolean;
  sessionFocus?: string;
  blockTechnique?: string;
  sessionPhase?: 'accumulation' | 'intensification' | 'deload' | 'peaking';
  sessionCharacter?: 'тяж' | 'памп' | 'лёг';
  /** 1-based маркер сессии из колонки «Сессия»; нет колонки/ячейки — undefined. */
  session?: number;
  /** В «Сессии» текст, а не индекс: не ошибка, строка идёт легаси-раном. */
  sessionText?: boolean;
  /** Непустой маркер «Блок»: компактная ПЛ-строка (одна строка = `sets` подходов). */
  block?: string;
  line: number;
}

/** Ран строк одной сессии: имя дня + его строки подходов. */
interface DayRun {
  day: string;
  session?: number;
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
  return buildProgram(
    parsed,
    opts,
    header.cols.session !== undefined,
    header.cols.deloadApplied !== undefined,
    header.cols.taperApplied !== undefined,
  );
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
  if (!exercise) {
    // ПЛ-мастер и ручные файлы пишут упражнение без названия — подходы такой
    // строки терять молча нельзя: сообщаем номер строки и просим заполнить.
    errors.push(`Строка ${line}: «Упражнение» пустое — в строке нет названия упражнения.`);
    return null;
  }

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
  let reps: number | string;
  if (/^amrap$/i.test(repsRaw)) {
    reps = 'AMRAP';
  } else {
    const repsNumber = readNumber(repsRaw);
    if (typeof repsNumber === 'number' && Number.isInteger(repsNumber) && repsNumber >= 1) {
      reps = repsNumber;
    } else {
      // Диапазон/схема редактора («8-10», «5/3/1+», «AMRAP-2», «12+AMRAP», «15 + 5×3»):
      // UserSet.reps допускает строку — сохраняем смысл строкой, не теряя в число.
      const scheme = parseRepsScheme(repsRaw);
      if (!scheme) {
        errors.push(
          `Строка ${line}: «Повт» — ожидается число повторений, диапазон/схема (8-10, 5/3/1+, AMRAP-2) или AMRAP, получено «${show(repsRaw)}».`,
        );
        return null;
      }
      reps = scheme;
    }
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

  const rir = numberField('rir', 'RIR', (v) => v >= 0 && v <= 5, 'число 0–5');
  if (rir === false) return null;

  const weight = numberField('weight', 'кг', (v) => v >= 0, 'число ≥ 0');
  if (weight === false) return null;

  const pctCell = cell('pct');
  let pctPercent: number | undefined;
  if (pctCell) {
    const value = readNumber(pctCell);
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`Строка ${line}: «%1RM» — ожидаются проценты 1–150 (например 75), получено «${show(pctCell)}».`);
      return null;
    }
    // 0 — «не задано»: старые экспорты писали 0 вместо пустой ячейки, это не ошибка строки.
    if (value !== 0) {
      if (value > 0 && value < 1) {
        // Частая ошибка ручного файла: записали долю (0.75) вместо процентов (75).
        // 1–9 % — это уже проценты (скорость/реабилитация), а не доля.
        errors.push(`Строка ${line}: «%1RM» — укажите проценты (75), а не долю (0.75), получено «${show(pctCell)}».`);
        return null;
      }
      if (value < 1 || value > 150) {
        errors.push(`Строка ${line}: «%1RM» — ожидаются проценты 1–150 (например 75), получено «${show(pctCell)}».`);
        return null;
      }
      pctPercent = value;
    }
  }

  // 0 м/с — «не задано» (как пустая ячейка); отрицательное и >10 — ошибка строки.
  const velocityField = numberField('velocity', 'Скорость м/с', (v) => v >= 0 && v <= 10, 'число 0–10');
  if (velocityField === false) return null;
  const velocity = velocityField === 0 ? undefined : velocityField;

  const rest = numberField('rest', 'Отдых с', (v) => Number.isInteger(v) && v >= 0 && v <= 3600, 'целое 0–3600');
  if (rest === false) return null;

  const sessionRaw = cell('session');
  let session: number | undefined;
  let sessionText = false;
  if (sessionRaw) {
    const numeric = Number(normalizeNumberText(sessionRaw));
    if (Number.isNaN(numeric)) {
      // «Утро»/«Вечер» и прочий текст — не ошибка: маркера для этой строки нет,
      // читаем её легаси-раном, как файл без колонки «Сессия».
      sessionText = true;
    } else if (!Number.isFinite(numeric)) {
      // «Infinity»/«1e309» — не текст, а битое число: сообщаем строку.
      errors.push(`Строка ${line}: «Сессия» — ожидается целое ≥ 1, получено «${show(sessionRaw)}».`);
      return null;
    } else if (!Number.isInteger(numeric) || numeric < 1) {
      errors.push(`Строка ${line}: «Сессия» — ожидается целое ≥ 1, получено «${show(sessionRaw)}».`);
      return null;
    } else {
      session = numeric;
    }
  }

  let dayOfWeek: number | undefined;
  const dayOfWeekRaw = cell('dayOfWeek');
  if (dayOfWeekRaw) {
    const dow = readNumber(dayOfWeekRaw);
    if (typeof dow !== 'number' || !Number.isInteger(dow) || dow < 0 || dow > 6) {
      errors.push(`Строка ${line}: «День недели» — ожидается целое 0–6, получено «${show(dayOfWeekRaw)}».`);
      return null;
    }
    dayOfWeek = dow;
  }

  const holdSeconds = numberField('holdSeconds', 'Холд с', (v) => v >= 1 && v <= 600, 'число 1–600');
  if (holdSeconds === false) return null;

  const setKindRaw = cell('setKind');
  let setKind: SetKind | undefined;
  if (setKindRaw) {
    const normalized = setKindRaw.toLowerCase();
    if (!(SET_KINDS as readonly string[]).includes(normalized)) {
      errors.push(`Строка ${line}: «Тип сета» — ожидается ${SET_KINDS.join('/')}, получено «${show(setKindRaw)}».`);
      return null;
    }
    setKind = normalized as SetKind;
  }

  const weightModeRaw = cell('weightMode');
  let weightMode: WeightMode | undefined;
  if (weightModeRaw) {
    const normalized = weightModeRaw.toLowerCase();
    if (!(WEIGHT_MODES as readonly string[]).includes(normalized)) {
      errors.push(
        `Строка ${line}: «Режим веса» — ожидается ${WEIGHT_MODES.join('/')}, получено «${show(weightModeRaw)}».`,
      );
      return null;
    }
    weightMode = normalized as WeightMode;
  }

  const sessionMin = numberField(
    'sessionMin',
    'Длительность мин',
    (v) => Number.isInteger(v) && v > 0 && v <= 480,
    'целое 1–480',
  );
  if (sessionMin === false) return null;

  const readTriStateBool = (key: ColKey, label: string): boolean | undefined | null => {
    const raw = cell(key);
    if (!raw) return undefined;
    const normalized = raw.toLowerCase();
    if (['да', 'true', '1', 'yes'].includes(normalized)) return true;
    if (['нет', 'false', '0', 'no'].includes(normalized)) return false;
    errors.push(`Строка ${line}: «${label}» — ожидается «да» или «нет», получено «${show(raw)}».`);
    return null;
  };
  const deloadAppliedField = readTriStateBool('deloadApplied', 'Делод применён');
  if (deloadAppliedField === null) return null;
  const taperAppliedField = readTriStateBool('taperApplied', 'Тапер применён');
  if (taperAppliedField === null) return null;
  const bodyweightField = readTriStateBool('bodyweight', 'Свой вес');
  if (bodyweightField === null) return null;
  const warmupActivatorField = readTriStateBool('warmupActivator', 'Разминочный активатор');
  if (warmupActivatorField === null) return null;

  const techniqueCell = cell('technique');
  let technique: IntensityTechnique | undefined;
  let techniques: IntensityTechnique[] | undefined;
  if (techniqueCell) {
    // Экспорт пишет мульти-техники через `/` (`rest_pause/drop_set`); понимаем и запятую.
    const tokens = techniqueCell
      .split(/\s*[/,;]\s*/)
      .map((token) => token.trim().toLowerCase().replace(/\s+/g, '_'))
      .filter(Boolean);
    const known: IntensityTechnique[] = [];
    for (const token of tokens) {
      if (TECHNIQUES.has(token) && !known.includes(token as IntensityTechnique)) {
        known.push(token as IntensityTechnique);
      }
    }
    if (known.length === 1 && tokens.length === 1) {
      technique = known[0];
    } else if (known.length > 0) {
      techniques = known;
      technique = known[0];
    }
  }

  const sessionPhaseRaw = cell('sessionPhase');
  let sessionPhase: RowData['sessionPhase'];
  if (sessionPhaseRaw) {
    const normalized = sessionPhaseRaw.toLowerCase();
    if (!['accumulation', 'intensification', 'deload', 'peaking'].includes(normalized)) {
      errors.push(
        `Строка ${line}: «Фаза сессии» — ожидается accumulation/intensification/deload/peaking, получено «${show(sessionPhaseRaw)}».`,
      );
      return null;
    }
    sessionPhase = normalized as RowData['sessionPhase'];
  }
  const sessionCharacterRaw = cell('sessionCharacter');
  let sessionCharacter: RowData['sessionCharacter'];
  if (sessionCharacterRaw) {
    const normalized = sessionCharacterRaw.toLowerCase();
    if (!['тяж', 'памп', 'лёг'].includes(normalized)) {
      errors.push(
        `Строка ${line}: «Характер сессии» — ожидается тяж/памп/лёг, получено «${show(sessionCharacterRaw)}».`,
      );
      return null;
    }
    sessionCharacter = normalized as RowData['sessionCharacter'];
  }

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
    pct: pctPercent === undefined ? undefined : pctPercent / 100,
    velocity: velocity === undefined ? undefined : velocity,
    tempo: cell('tempo') || undefined,
    rest: rest === undefined ? undefined : rest,
    technique,
    techniques,
    comment: cell('comment') || undefined,
    dayOfWeek,
    holdSeconds: holdSeconds === undefined ? undefined : holdSeconds,
    setKind,
    weightMode,
    weekNote: cell('weekNote') || undefined,
    sessionNote: cell('sessionNote') || undefined,
    sessionWarmup: cell('sessionWarmup') || undefined,
    sessionCooldown: cell('sessionCooldown') || undefined,
    sessionMin: sessionMin === undefined ? undefined : sessionMin,
    deloadApplied: deloadAppliedField === undefined ? undefined : deloadAppliedField,
    taperApplied: taperAppliedField === undefined ? undefined : taperAppliedField,
    bodyweight: bodyweightField === undefined ? undefined : bodyweightField,
    warmupActivator: warmupActivatorField === undefined ? undefined : warmupActivatorField,
    sessionFocus: cell('sessionFocus') || undefined,
    blockTechnique: cell('blockTechnique') || undefined,
    sessionPhase,
    sessionCharacter,
    session,
    sessionText: sessionText || undefined,
    block: cell('block') || undefined,
    line,
  };
}

function buildProgram(
  rows: RowData[],
  opts?: ParseProgramOptions,
  hasSessionColumn = false,
  hasDeloadAppliedColumn = false,
  hasTaperAppliedColumn = false,
): ParseProgramResult {
  const errors: string[] = [];

  // Дни внутри недели. Новый формат пишет «Сессия» (1-based индекс в неделе):
  // строки группируются по (неделя, индекс) в порядке первого появления, имя дня
  // берётся из первой строки группы — поэтому две подряд идущие сессии «День 1»
  // (и две пустые) остаются разными. Пустая ячейка наследует последний непустой
  // маркер той же недели+дня: экспорт может заполнить только первую строку
  // сессии. Если наследовать нечего (или в ячейке текст вроде «Утро»), строка
  // идёт легаси-раном. Старый формат без колонки читается последовательными
  // ранами: сессия начинается, когда «День» отличается от предыдущего; два
  // подряд идущих одинаковых «День» он не различает — один ран.
  const byWeek = new Map<number, DayRun[]>();
  const lastSessionByDay = new Map<string, number>();
  for (const row of rows) {
    let days = byWeek.get(row.week);
    if (!days) {
      days = [];
      byWeek.set(row.week, days);
    }
    const dayKey = `${row.week}\u0000${row.day}`;
    let session = row.session;
    if (hasSessionColumn && session === undefined && !row.sessionText) {
      session = lastSessionByDay.get(dayKey);
    }
    if (hasSessionColumn && session !== undefined) {
      lastSessionByDay.set(dayKey, session);
      const existing = days.find((run) => run.session === session);
      if (existing) existing.lines.push(row);
      else days.push({ day: row.day, session, lines: [row] });
      continue;
    }
    const last = days[days.length - 1];
    if (last && last.session === undefined && last.day === row.day) last.lines.push(row);
    else days.push({ day: row.day, lines: [row] });
  }

  const weekNumbers = [...byWeek.keys()].sort((a, b) => a - b);
  const weeks: UserWeek[] = [];
  let daysPerWeek = 0;

  // Runtime читает неделю как `weeks[week - 1]`: файл с неделями 1,5 или только 2
  // дал бы программу, где часть недель недоступна. Ошибка безопаснее тихой
  // перенумерации — пользователь видит, что экспорт неполный.
  const lastWeek = weekNumbers[weekNumbers.length - 1] ?? 0;
  if (weekNumbers[0] !== 1 || lastWeek !== weekNumbers.length) {
    errors.push(
      `Недели должны идти подряд 1..${weekNumbers.length} (без пропусков): в файле ${weekNumbers.join(', ')}.`,
    );
  }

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
      const dayOfWeek = lines.map((line) => line.dayOfWeek).find((value) => value !== undefined);
      const note = lines.map((line) => line.sessionNote).find((value) => value !== undefined);
      const warmup = lines.map((line) => line.sessionWarmup).find((value) => value !== undefined);
      const cooldown = lines.map((line) => line.sessionCooldown).find((value) => value !== undefined);
      const estimatedMin = lines.map((line) => line.sessionMin).find((value) => value !== undefined);
      const focus = lines.map((line) => line.sessionFocus).find((value) => value !== undefined);
      const phaseOverride = lines.map((line) => line.sessionPhase).find((value) => value !== undefined);
      const character = lines.map((line) => line.sessionCharacter).find((value) => value !== undefined);
      return {
        id: newId('ses'),
        name,
        focus: focus ?? '',
        ...(dayOfWeek !== undefined ? { dayOfWeek } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(warmup !== undefined ? { warmup } : {}),
        ...(cooldown !== undefined ? { cooldown } : {}),
        ...(estimatedMin !== undefined ? { estimatedMin } : {}),
        ...(phaseOverride !== undefined ? { phaseOverride } : {}),
        ...(character !== undefined ? { character } : {}),
        blocks: buildBlocks(lines, weekNumber, name, errors),
      };
    });
    const allLines = dayEntries.flatMap((entry) => entry.lines);
    const deload = allLines.some((line) => line.deload);
    const weekNote = allLines.map((line) => line.weekNote).find((value) => value !== undefined);
    let deloadApplied: boolean | undefined;
    if (hasDeloadAppliedColumn) {
      deloadApplied = allLines.map((line) => line.deloadApplied).find((value) => value !== undefined);
    } else if (deload) {
      // Старый файл без колонки: в нём записаны уже итоговые подходы делод-недели —
      // повторно протокол не режем.
      deloadApplied = true;
    }
    let taperApplied: boolean | undefined;
    if (hasTaperAppliedColumn) {
      taperApplied = allLines.map((line) => line.taperApplied).find((value) => value !== undefined);
    }
    weeks.push({
      week: weekNumber,
      phase: allLines[0]?.phase ?? 'accumulation',
      deload,
      ...(deloadApplied !== undefined ? { deloadApplied } : {}),
      ...(taperApplied !== undefined ? { taperApplied } : {}),
      ...(weekNote !== undefined ? { note: weekNote } : {}),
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
      // Недели проверены на непрерывность 1..N выше — их число и есть длина цикла.
      weeks: weeks.length,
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
  // Непустой «Блок» — компактная ПЛ-строка: одна строка описывает `Сеты`
  // подходов этого блока и не склеивается с соседними строками того же
  // упражнения (иначе два одинаковых упражнения с равным числом сетов терялись).
  // Строки без маркера — прежняя логика ББ-экспорта: подряд идущие строки одного
  // упражнения с одинаковым «Сеты» — один блок (одна строка = один подход).
  const segments: Array<{ rows: RowData[]; compact: boolean }> = [];
  for (const line of lines) {
    if (line.block !== undefined) {
      segments.push({ rows: [line], compact: true });
      continue;
    }
    const last = segments[segments.length - 1];
    if (last && !last.compact && last.rows[0].exercise === line.exercise && last.rows[0].sets === line.sets) {
      last.rows.push(line);
    } else {
      segments.push({ rows: [line], compact: false });
    }
  }

  const blocks: UserBlock[] = [];
  for (const { rows: run, compact } of segments) {
    const declared = run[0].sets;
    const chunks: RowData[][] = [];
    if (compact || run.length === 1) {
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
      // Колонка «Комментарий» — это заметка к упражнению из редактора (`b.note`).
      // Пишем в оба поля: редактор читает `note`, экспорт/старые потребители — `comment`.
      const comment = chunk.map((row) => row.comment).find(Boolean);
      const bodyweight = chunk.map((row) => row.bodyweight).find((value) => value !== undefined);
      const warmupActivator = chunk.map((row) => row.warmupActivator).find((value) => value !== undefined);
      const blockTechnique = chunk.map((row) => row.blockTechnique).find((value) => value !== undefined);
      blocks.push({
        id: newId('blk'),
        // В CSV/XLSX нет типа и роли блока — нейтральный «аксессуар», не выдумываем базу.
        type: 'accessory',
        role: 'accessory',
        exerciseName: run[0].exercise,
        muscle: run[0].muscle,
        sets: setRows.map(rowToSet),
        comment,
        ...(comment ? { note: comment } : {}),
        ...(blockTechnique ? { technique: blockTechnique } : {}),
        ...(bodyweight !== undefined ? { isBodyweight: bodyweight } : {}),
        ...(warmupActivator !== undefined ? { warmupActivator } : {}),
      });
    }
  }
  return blocks;
}

function rowToSet(row: RowData): UserSet {
  // `rir` опционален (undefined = не задано); записывается только если определён.
  // Не подставляем 2 — это было бы выдуманное число; потребители читают `set.rir ?? 2`.
  const set = { reps: row.reps } as UserSet;
  if (row.rir !== undefined) set.rir = row.rir;
  if (row.weight !== undefined) set.weight = row.weight;
  if (row.pct !== undefined) set.pctOf1RM = row.pct;
  if (row.velocity !== undefined) set.velocityMs = row.velocity;
  if (row.tempo) set.tempo = row.tempo;
  if (row.rest !== undefined) set.restSec = row.rest;
  if (row.technique) set.technique = row.technique;
  if (row.techniques?.length) set.techniques = [...row.techniques];
  if (row.holdSeconds !== undefined) set.holdSeconds = row.holdSeconds;
  if (row.setKind) set.setKind = row.setKind;
  if (row.weightMode) set.weightMode = row.weightMode;
  else if (row.weight !== undefined) set.weightMode = 'kg';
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
  // Неконечное число не должно становиться пустой ячейкой: отдаём «Infinity»/«NaN»
  // текстом, чтобы readNumber пометил строку ошибкой, а не потерял значение.
  if (typeof value === 'number') return String(value);
  // Excel-логическое FALSE — это явное «нет» (tri-state колонки «Делод применён»/
  // «Тапер применён»/«Свой вес»/«Разминочный активатор»), а не пустая ячейка:
  // раньше false превращался в '' и терялся как «не задано».
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** trim + снятие одного защитного апострофа экспорта от формул Excel.
 *  Обратимо к escCsv: он добавляет один `'` к значениям, начинающимся с серии
 *  апострофов + формульный символ (`=+-@`), поэтому легитимный текст «'+2.5…»
 *  переживает round-trip без потери апострофа. */
function cleanCell(value: string): string {
  const trimmed = String(value ?? '').trim();
  return /^'+[=+\-@]/.test(trimmed) ? trimmed.slice(1).trim() : trimmed;
}

/** Текст ячейки к виду числа: RU-запятая как десятичный разделитель, пробелы-разряды убраны. */
function normalizeNumberText(raw: string): string {
  const value = cleanCell(raw).replace(/\s+/g, '');
  if (!value) return '';
  return value.includes('.') ? value : value.replace(',', '.');
}

/**
 * Число из ячейки: `null` — пусто, `NaN` — не число. «Infinity»/«1e309» тоже
 * `NaN`: неконечные значения не должны просачиваться в программу.
 */
function readNumber(raw: string): number | null {
  const normalized = normalizeNumberText(raw);
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : NaN;
}

/**
 * Диапазон/схема повторов из CSV: «8-10»/«8–10» → «8-10»; схемы редактора
 * (`5/3/1+`, `AMRAP-2`, `12+AMRAP`, `8-10+`, `15 + 5×3`) сохраняются строкой.
 */
function parseRepsScheme(raw: string): string | undefined {
  const text = cleanCell(raw);
  if (!text) return undefined;
  const range = text.match(/^(\d{1,3})\s*[-–—]\s*(\d{1,3})$/);
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    if (min < 1 || max < min) return undefined;
    return `${min}-${max}`;
  }
  if (/^amrap$/i.test(text)) return 'AMRAP';
  if (/^amrap(?:[-–—/].+)?$/i.test(text)) return text;
  // Числовая запись, которую readNumber отверг (0/дробь/1e309) — не схема повторов.
  if (/^[-+]?(?:\d+[.,]?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(text)) return undefined;
  if (/\d/.test(text) && /^[\d\s+\-–—/×xX*.,()A-Za-zА-Яа-яЁё]+$/.test(text) && !/^[-+]/.test(text)) {
    return text;
  }
  return undefined;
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
