/**
 * Stretch Session Engine — самостоятельная сессия растяжки.
 *
 * По фокусу (всё тело / ноги / верх / спина / бёдра) и длительности собирает
 * план растяжки из cooldown-day.engine (статическая растяжка рабочих зон,
 * 2 подхода, пауза 20-40с). Подходит для дней отдыха и глубокой заминки.
 *
 * Лог сессий (he_stretch_sessions): дата, фокус, минуты, выполнено, качество.
 * Статистика: счётчик, суммарные минуты, минуты по неделям.
 *
 * @module stretch-session-engine
 */

import { collectGroupCooldown } from './cooldown-day.engine';
import { cooldownLabel } from './cooldown.engine';
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../core/local-date';

export type StretchFocus = 'fullbody' | 'legs' | 'upper' | 'back' | 'hips';

export interface StretchFocusDef {
  id: StretchFocus;
  label: string;
  icon: string;
  groups: string[];
  hint: string;
}

export const STRETCH_FOCUSES: StretchFocusDef[] = [
  {
    id: 'fullbody',
    label: 'Всё тело',
    icon: '🧘',
    groups: ['chest', 'back', 'quads', 'hamstrings', 'glutes', 'shoulders'],
    hint: 'Растяжка всех рабочих зон',
  },
  {
    id: 'legs',
    label: 'Ноги',
    icon: '🦵',
    groups: ['quads', 'hamstrings', 'glutes', 'calves'],
    hint: 'Квадрицепсы, задняя поверхность, ягодицы, икры',
  },
  {
    id: 'upper',
    label: 'Верх',
    icon: '💪',
    groups: ['chest', 'back', 'shoulders', 'biceps', 'triceps'],
    hint: 'Грудь, спина, плечи, руки',
  },
  { id: 'back', label: 'Спина и кор', icon: '🫀', groups: ['back', 'core'], hint: 'Широчайшие, поясница, кор' },
  {
    id: 'hips',
    label: 'Бёдра и ягодицы',
    icon: '🦿',
    groups: ['hamstrings', 'glutes', 'quads'],
    hint: 'Глубокая растяжка нижней зоны',
  },
];

export interface StretchExercise {
  id: string;
  durationSec: number;
  /** Подходов (статическая — 2×20-40с; PNF — контракт-релакс). */
  sets: number;
  type: 'static' | 'pnf';
  note?: string;
}

export interface StretchBlock {
  /** Подпись блока (мышечная зона). */
  label: string;
  exercises: StretchExercise[];
}

export interface StretchSessionPlan {
  focus: StretchFocus;
  focusLabel: string;
  durationMin: number;
  blocks: StretchBlock[];
  totalSec: number;
}

/** Статическая растяжка: 2 подхода по 20-40с. PNF-вариант для бицепса бедра/груди. */
const SETS_BY_ID: Record<string, { sets: number; type: 'static' | 'pnf' }> = {
  hamstring_stretch: { sets: 2, type: 'static' },
  nerve_flossing: { sets: 1, type: 'static' },
  chest_stretch: { sets: 2, type: 'static' },
  quad_stretch: { sets: 2, type: 'static' },
  glute_stretch: { sets: 2, type: 'static' },
  lat_stretch: { sets: 2, type: 'static' },
  shoulder_stretch: { sets: 2, type: 'static' },
  child_pose: { sets: 2, type: 'static' },
  cat_camel: { sets: 1, type: 'static' },
  side_bend: { sets: 2, type: 'static' },
  calf_stretch: { sets: 2, type: 'static' },
  bicep_stretch: { sets: 2, type: 'static' },
  triceps_stretch: { sets: 2, type: 'static' },
  wrist_stretch: { sets: 2, type: 'static' },
  neck_cars: { sets: 1, type: 'static' },
  trap_stretch: { sets: 2, type: 'static' },
  wrist_flex_ext: { sets: 2, type: 'static' },
};

export function stretchExerciseLabel(id: string): string {
  return cooldownLabel(id);
}

/** Собрать сессию растяжки: заполняем упражнениями до лимита времени. */
export function buildStretchSession(focusId: StretchFocus, durationMin = 15): StretchSessionPlan {
  const focus = STRETCH_FOCUSES.find((f) => f.id === focusId) || STRETCH_FOCUSES[0];
  const targetSec = Math.max(5, Math.min(60, Math.round(durationMin) || 15)) * 60;
  const all = collectGroupCooldown(focus.groups);
  const blocks: StretchBlock[] = [];
  let totalSec = 0;
  for (const ex of all) {
    const meta = SETS_BY_ID[ex.id] || { sets: 2, type: 'static' as const };
    const itemSec = ex.durationSec * meta.sets;
    if (totalSec + itemSec > targetSec && blocks.length > 0) break;
    blocks.push({
      label: stretchExerciseLabel(ex.id),
      exercises: [
        {
          id: ex.id,
          durationSec: ex.durationSec,
          sets: meta.sets,
          type: meta.type,
          note: ex.note,
        },
      ],
    });
    totalSec += itemSec;
  }
  if (blocks.length === 0) {
    const fallback = [
      { id: 'hamstring_stretch', durationSec: 40 },
      { id: 'chest_stretch', durationSec: 40 },
      { id: 'child_pose', durationSec: 45 },
    ];
    for (const ex of fallback) {
      blocks.push({
        label: stretchExerciseLabel(ex.id),
        exercises: [{ id: ex.id, durationSec: ex.durationSec, sets: 2, type: 'static' }],
      });
      totalSec += ex.durationSec * 2;
    }
  }
  return {
    focus: focus.id,
    focusLabel: focus.label,
    durationMin: Math.round(targetSec / 60),
    blocks,
    totalSec,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Лог сессий растяжки
// ═══════════════════════════════════════════════════════════════════════════

export const STRETCH_LOG_KEY = 'he_stretch_sessions';

export interface StretchLogEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  focus: StretchFocus;
  durationMin: number;
  done: boolean;
  quality: number | null;
  note?: string;
}

export interface StretchStats {
  count: number;
  totalMin: number;
  weekMin: number;
  lastDate: string | null;
}

export function sanitizeStretchLog(raw: any): StretchLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(raw.date)) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date: raw.date.slice(0, 10),
    focus: STRETCH_FOCUSES.some((f) => f.id === raw.focus) ? raw.focus : 'fullbody',
    durationMin:
      typeof raw.durationMin === 'number' && Number.isFinite(raw.durationMin)
        ? Math.max(1, Math.round(raw.durationMin))
        : 10,
    done: !!raw.done,
    quality: typeof raw.quality === 'number' && raw.quality >= 1 && raw.quality <= 5 ? Math.round(raw.quality) : null,
    note: typeof raw.note === 'string' ? raw.note : undefined,
  };
}

function readJSON(key: string): any[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota — игнор */
  }
}

export function loadStretchLog(): StretchLogEntry[] {
  const list = readJSON(STRETCH_LOG_KEY)
    .map(sanitizeStretchLog)
    .filter((e): e is StretchLogEntry => !!e)
    .sort((a, b) => a.date.localeCompare(b.date));
  return list.slice(-200);
}

/** Upsert по дате (одна сессия в день). Возвращает полный лог. */
export function upsertStretchLog(input: Omit<StretchLogEntry, 'id'>): StretchLogEntry[] {
  const list = loadStretchLog();
  const date = input.date.slice(0, 10);
  const idx = list.findIndex((e) => e.date === date);
  const entry: StretchLogEntry = {
    id: idx >= 0 ? list[idx].id : `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date,
    focus: STRETCH_FOCUSES.some((f) => f.id === input.focus) ? input.focus : 'fullbody',
    durationMin: Math.max(1, Math.round(input.durationMin) || 10),
    done: !!input.done,
    quality:
      typeof input.quality === 'number' && input.quality >= 1 && input.quality <= 5 ? Math.round(input.quality) : null,
    note: typeof input.note === 'string' && input.note.trim() ? input.note.trim() : undefined,
  };
  if (idx >= 0) list[idx] = entry;
  else list.push(entry);
  writeJSON(STRETCH_LOG_KEY, list);
  return loadStretchLog();
}

export function stretchLogForDate(date: string): StretchLogEntry | null {
  return loadStretchLog().find((e) => e.date === date.slice(0, 10)) || null;
}

/** Статистика: всего сессий/минут, минуты за текущую неделю (Пн-начало). */
export function stretchStats(): StretchStats {
  const log = loadStretchLog();
  const now = new Date();
  const dow = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - dow);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, '0');
  const d = String(monday.getDate()).padStart(2, '0');
  const floor = `${y}-${m}-${d}`;
  const done = log.filter((e) => e.done);
  return {
    count: done.length,
    totalMin: done.reduce((s, e) => s + e.durationMin, 0),
    weekMin: done.filter((e) => e.date >= floor).reduce((s, e) => s + e.durationMin, 0),
    lastDate: done.length > 0 ? done[done.length - 1].date : null,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Плеер рутин мобильности/растяжки (D-10)
// ═══════════════════════════════════════════════════════════════════════════

export const MOBILITY_ROUTINES_KEY = 'he_mobility_routines_v1';
export const MOBILITY_STREAK_KEY = 'he_mobility_streak_v1';
export const MAX_ROUTINES = 30;
export const MAX_ROUTINE_STEPS = 60;
export const MAX_STEP_SECONDS = 3600;
export const MAX_STEP_REPS = 999;
const MAX_STREAK_DATES = 400;

/** Тип шага: по времени ИЛИ по повторам (никогда оба одновременно). */
export type RoutineStepType = 'time' | 'reps';

export interface RoutineStep {
  id: string;
  name: string;
  type: RoutineStepType;
  /** Для type='time' — 1..3600; для type='reps' — null. */
  seconds: number | null;
  /** Для type='reps' — 1..999; для type='time' — null. */
  reps: number | null;
  instructions: string;
}

export interface RoutineStepInput {
  id?: string;
  name: string;
  type: RoutineStepType;
  seconds?: number | null;
  reps?: number | null;
  instructions?: string;
}

export interface MobilityRoutine {
  id: string;
  name: string;
  steps: RoutineStep[];
  createdAt: string;
  updatedAt: string;
}

function makeRoutineId(): string {
  return `routine_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeStepId(): string {
  return `rstep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isPositiveIntInRange(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

/**
 * Проверить и нормализовать шаг рутины. Инвариант «время ИЛИ повторы»:
 * у шага type='time' заполнены только seconds, у type='reps' — только reps;
 * попытка задать оба или ни одного — ошибка с русским сообщением.
 */
export function validateRoutineStep(input: RoutineStepInput | RoutineStep, index = 0): RoutineStep {
  const where = `Шаг №${index + 1}`;
  if (!input || typeof input !== 'object') throw new Error(`${where}: ожидается объект шага`);
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new Error(`${where}: укажите название шага`);
  if (input.type !== 'time' && input.type !== 'reps') {
    throw new Error(`${where}: тип должен быть «time» (по времени) или «reps» (по повторам)`);
  }
  const hasSeconds = input.seconds !== undefined && input.seconds !== null;
  const hasReps = input.reps !== undefined && input.reps !== null;
  if (input.type === 'time') {
    if (hasReps) throw new Error(`${where}: шаг не может быть одновременно по времени и по повторам`);
    if (!hasSeconds) throw new Error(`${where}: для шага по времени укажите секунды`);
    if (!isPositiveIntInRange(input.seconds, MAX_STEP_SECONDS)) {
      throw new Error(`${where}: секунды — целое число от 1 до ${MAX_STEP_SECONDS}`);
    }
    return {
      id: typeof input.id === 'string' && input.id ? input.id : makeStepId(),
      name: name.slice(0, 80),
      type: 'time',
      seconds: input.seconds,
      reps: null,
      instructions: typeof input.instructions === 'string' ? input.instructions.trim().slice(0, 300) : '',
    };
  }
  if (hasSeconds) throw new Error(`${where}: шаг не может быть одновременно по времени и по повторам`);
  if (!hasReps) throw new Error(`${where}: для шага по повторам укажите количество повторов`);
  if (!isPositiveIntInRange(input.reps, MAX_STEP_REPS)) {
    throw new Error(`${where}: повторы — целое число от 1 до ${MAX_STEP_REPS}`);
  }
  return {
    id: typeof input.id === 'string' && input.id ? input.id : makeStepId(),
    name: name.slice(0, 80),
    type: 'reps',
    seconds: null,
    reps: input.reps,
    instructions: typeof input.instructions === 'string' ? input.instructions.trim().slice(0, 300) : '',
  };
}

/** Создать рутину с проверкой всех шагов. Бросает Error при пустом имени/шагах/нарушении инварианта. */
export function createMobilityRoutine(name: string, steps: RoutineStepInput[], id?: string): MobilityRoutine {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName) throw new Error('Укажите название рутины');
  if (!Array.isArray(steps) || steps.length === 0) throw new Error('В рутине должен быть хотя бы один шаг');
  if (steps.length > MAX_ROUTINE_STEPS) throw new Error(`Слишком много шагов: максимум ${MAX_ROUTINE_STEPS}`);
  const now = new Date().toISOString();
  return {
    id: typeof id === 'string' && id.trim() ? id.trim() : makeRoutineId(),
    name: cleanName.slice(0, 80),
    steps: steps.map((step, index) => validateRoutineStep(step, index)),
    createdAt: now,
    updatedAt: now,
  };
}

function parseStoredRoutine(raw: unknown): MobilityRoutine | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== 'string' || !r.name.trim()) return null;
  if (!Array.isArray(r.steps) || r.steps.length === 0 || r.steps.length > MAX_ROUTINE_STEPS) return null;
  try {
    const steps = (r.steps as RoutineStepInput[]).map((step, index) => validateRoutineStep(step, index));
    const now = new Date().toISOString();
    return {
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : makeRoutineId(),
      name: r.name.trim().slice(0, 80),
      steps,
      createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : now,
      updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function listMobilityRoutines(): MobilityRoutine[] {
  return readJSON(MOBILITY_ROUTINES_KEY)
    .map(parseStoredRoutine)
    .filter((r): r is MobilityRoutine => !!r)
    .slice(0, MAX_ROUTINES);
}

function writeRoutines(list: MobilityRoutine[]): void {
  try {
    localStorage.setItem(MOBILITY_ROUTINES_KEY, JSON.stringify(list));
  } catch {
    throw new Error('Не удалось сохранить рутину: локальное хранилище недоступно');
  }
}

/** Upsert рутины по id с валидацией шагов и лимитом MAX_ROUTINES. */
export function saveMobilityRoutine(routine: MobilityRoutine): MobilityRoutine {
  if (!routine || typeof routine !== 'object') throw new Error('Некорректные данные рутины');
  const list = listMobilityRoutines();
  const id = typeof routine.id === 'string' && routine.id.trim() ? routine.id.trim() : makeRoutineId();
  const idx = list.findIndex((r) => r.id === id);
  const built = createMobilityRoutine(routine.name, routine.steps, id);
  const now = new Date().toISOString();
  const saved: MobilityRoutine = {
    ...built,
    createdAt:
      idx >= 0
        ? list[idx].createdAt
        : typeof routine.createdAt === 'string' && routine.createdAt
          ? routine.createdAt
          : now,
    updatedAt: now,
  };
  if (idx >= 0) list[idx] = saved;
  else {
    if (list.length >= MAX_ROUTINES) throw new Error(`Достигнут лимит: максимум ${MAX_ROUTINES} рутин`);
    list.push(saved);
  }
  writeRoutines(list);
  return saved;
}

export function deleteMobilityRoutine(id: string): MobilityRoutine[] {
  const list = listMobilityRoutines().filter((r) => r.id !== id);
  writeRoutines(list);
  return list;
}

/** Суммарное время шагов по времени (шаги по повторам вклад в секунды не дают). */
export function routineTimedSeconds(routine: MobilityRoutine): number {
  return (routine.steps || []).reduce((sum, step) => sum + (step.type === 'time' ? step.seconds || 0 : 0), 0);
}

// ── CSV рутины: name,type,seconds,reps,instructions ────────────────────────

const ROUTINE_CSV_HEADER = ['name', 'type', 'seconds', 'reps', 'instructions'] as const;

function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Экспорт рутины в CSV с экранированием кавычек/переносов/запятых. */
export function exportRoutineCsv(routine: MobilityRoutine): string {
  const lines: string[] = [ROUTINE_CSV_HEADER.join(',')];
  for (const step of routine.steps || []) {
    lines.push(
      [
        csvCell(step.name),
        csvCell(step.type),
        csvCell(step.type === 'time' ? step.seconds : null),
        csvCell(step.type === 'reps' ? step.reps : null),
        csvCell(step.instructions || ''),
      ].join(','),
    );
  }
  return lines.join('\n');
}

/** Разбор CSV (RFC-подобный: кавычки, "" внутри кавычек, запятые/переносы в кавычках). */
function parseCsvRows(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let afterQuote = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        afterQuote = true;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (afterQuote) {
      if (ch === ',' || ch === '\r' || ch === '\n') {
        afterQuote = false;
      } else {
        throw new Error('Некорректный CSV: символы после закрывающей кавычки');
      }
    }
    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
        i += 1;
        continue;
      }
      throw new Error('Некорректный CSV: кавычка внутри поля без экранирования');
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      if (ch === '\r' && src[i + 1] === '\n') i += 2;
      else i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (inQuotes) throw new Error('Некорректный CSV: незакрытая кавычка');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === '') && r.length > 0);
}

/**
 * Импорт рутины из CSV (`name,type,seconds,reps,instructions`). Битый CSV,
 * чужой заголовок, нарушение «время ИЛИ повторы» — Error с номером строки.
 */
export function importRoutineCsv(text: string, routineName?: string): MobilityRoutine {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('CSV пуст: ожидается заголовок name,type,seconds,reps,instructions');
  }
  const rows = parseCsvRows(text);
  if (rows.length === 0) {
    throw new Error('CSV пуст: ожидается заголовок name,type,seconds,reps,instructions');
  }
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const expected = ROUTINE_CSV_HEADER as readonly string[];
  if (header.length !== expected.length || header.some((cell, i) => cell !== expected[i])) {
    throw new Error('Неверный заголовок CSV: ожидается name,type,seconds,reps,instructions');
  }
  if (rows.length < 2) throw new Error('В CSV нет ни одного шага');
  if (rows.length - 1 > MAX_ROUTINE_STEPS) {
    throw new Error(`Слишком много шагов: максимум ${MAX_ROUTINE_STEPS}`);
  }
  const parsePositive = (cell: string, lineNo: number, field: string, max: number): number => {
    if (!/^\d+$/.test(cell)) {
      throw new Error(`Строка ${lineNo}: ${field} — целое число от 1 до ${max}`);
    }
    const value = Number(cell);
    if (!Number.isInteger(value) || value < 1 || value > max) {
      throw new Error(`Строка ${lineNo}: ${field} — целое число от 1 до ${max}`);
    }
    return value;
  };
  const steps: RoutineStepInput[] = rows.slice(1).map((row, rowIndex) => {
    const lineNo = rowIndex + 2;
    if (row.length !== expected.length) {
      throw new Error(
        `Строка ${lineNo}: ожидается 5 колонок (name,type,seconds,reps,instructions), получено ${row.length}`,
      );
    }
    const nameCell = row[0].trim();
    if (!nameCell) throw new Error(`Строка ${lineNo}: не указано название шага`);
    const typeCell = row[1].trim().toLowerCase();
    if (typeCell !== 'time' && typeCell !== 'reps') {
      throw new Error(`Строка ${lineNo}: тип должен быть «time» (по времени) или «reps» (по повторам)`);
    }
    const secondsCell = row[2].trim();
    const repsCell = row[3].trim();
    if (secondsCell && repsCell) {
      throw new Error(`Строка ${lineNo}: шаг не может быть одновременно по времени и по повторам`);
    }
    const instructions = row[4].trim();
    if (typeCell === 'time') {
      if (repsCell) throw new Error(`Строка ${lineNo}: для шага по времени колонка reps должна быть пустой`);
      if (!secondsCell) throw new Error(`Строка ${lineNo}: для шага по времени укажите секунды`);
      return {
        name: nameCell,
        type: 'time',
        seconds: parsePositive(secondsCell, lineNo, 'секунды', MAX_STEP_SECONDS),
        reps: null,
        instructions,
      };
    }
    if (secondsCell) throw new Error(`Строка ${lineNo}: для шага по повторам колонка seconds должна быть пустой`);
    if (!repsCell) throw new Error(`Строка ${lineNo}: для шага по повторам укажите количество повторов`);
    return {
      name: nameCell,
      type: 'reps',
      seconds: null,
      reps: parsePositive(repsCell, lineNo, 'повторы', MAX_STEP_REPS),
      instructions,
    };
  });
  const cleanName =
    typeof routineName === 'string' && routineName.trim() ? routineName.trim() : 'Импортированная рутина';
  return createMobilityRoutine(cleanName, steps);
}

// ── Рутина по умолчанию из плана растяжки ──────────────────────────────────

/** Собрать рутину (шаги по времени) из плана растяжки — стартовая рутина для плеера. */
export function buildDefaultMobilityRoutine(focus: StretchFocus = 'fullbody', durationMin = 10): MobilityRoutine {
  const plan = buildStretchSession(focus, durationMin);
  const steps: RoutineStepInput[] = [];
  for (const block of plan.blocks) {
    const ex = block.exercises[0];
    if (!ex) continue;
    const sets = Math.max(1, ex.sets);
    const total = Math.max(1, Math.min(MAX_STEP_SECONDS, ex.durationSec * sets));
    steps.push({
      name: block.label,
      type: 'time',
      seconds: total,
      instructions: ex.note ? ex.note : `${sets} подхода по ${ex.durationSec} с`,
    });
  }
  return createMobilityRoutine(
    `${plan.focusLabel} — растяжка ${plan.durationMin} мин`,
    steps,
    `stretch_${focus}_${durationMin}`,
  );
}

// ── Streak: дни подряд с завершённой рутиной ───────────────────────────────

export interface MobilityStreak {
  /** Текущая серия: якорь — сегодня (если выполнено) или вчера; иначе 0. */
  current: number;
  longest: number;
  doneToday: boolean;
  totalDays: number;
  lastDate: string | null;
}

function isoDayNumber(iso: string): number | null {
  const d = parseLocalIsoDate(iso);
  if (!d) return null;
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/** Чистый расчёт серии по датам (YYYY-MM-DD): подряд идущие календарные дни, без пропусков. */
export function computeMobilityStreak(dates: readonly string[], today: string = localIsoDate()): MobilityStreak {
  const safeToday = isIsoDate(today) ? today : localIsoDate();
  const set = new Set<string>();
  for (const raw of Array.isArray(dates) ? dates : []) {
    if (typeof raw !== 'string') continue;
    const iso = raw.slice(0, 10);
    if (!isIsoDate(iso) || iso > safeToday) continue;
    set.add(iso);
  }
  const sorted = Array.from(set).sort();
  if (sorted.length === 0) {
    return { current: 0, longest: 0, doneToday: false, totalDays: 0, lastDate: null };
  }
  const daySet = new Set<number>();
  for (const iso of sorted) {
    const n = isoDayNumber(iso);
    if (n !== null) daySet.add(n);
  }
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = isoDayNumber(sorted[i - 1]);
    const cur = isoDayNumber(sorted[i]);
    if (prev !== null && cur !== null && cur - prev === 1) run += 1;
    else run = 1;
    if (run > longest) longest = run;
  }
  const doneToday = set.has(safeToday);
  const yesterday = shiftIsoDate(safeToday, -1);
  const anchor = doneToday ? safeToday : set.has(yesterday) ? yesterday : null;
  let current = 0;
  if (anchor) {
    current = 1;
    let cursor = isoDayNumber(anchor);
    if (cursor !== null) {
      while (daySet.has(cursor - 1)) {
        current += 1;
        cursor -= 1;
      }
    }
  }
  return { current, longest, doneToday, totalDays: sorted.length, lastDate: sorted[sorted.length - 1] };
}

export function loadRoutineDoneDates(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(MOBILITY_STREAK_KEY) || 'null');
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as { dates?: unknown }).dates)
        ? ((raw as { dates: unknown[] }).dates as unknown[])
        : [];
    const set = new Set<string>();
    for (const item of list) {
      if (typeof item === 'string' && isIsoDate(item.slice(0, 10))) set.add(item.slice(0, 10));
    }
    return Array.from(set).sort().slice(-MAX_STREAK_DATES);
  } catch {
    return [];
  }
}

/** Отметить рутину выполненной за дату (по умолчанию сегодня) и вернуть серию. */
export function markRoutineDone(date: string = localIsoDate()): MobilityStreak {
  const iso = isIsoDate(date) ? date : localIsoDate();
  const dates = loadRoutineDoneDates();
  if (!dates.includes(iso)) dates.push(iso);
  dates.sort();
  const trimmed = dates.slice(-MAX_STREAK_DATES);
  writeJSON(MOBILITY_STREAK_KEY, { dates: trimmed });
  return computeMobilityStreak(trimmed, iso);
}

/** Текущая серия по сохранённым датам (якорь — сегодня/вчера). */
export function mobilityRoutineStreak(today: string = localIsoDate()): MobilityStreak {
  return computeMobilityStreak(loadRoutineDoneDates(), today);
}

// ── Плеер рутины (чистая машина состояний) ─────────────────────────────────

export type RoutinePlayerStatus = 'idle' | 'running' | 'paused' | 'done';

export interface RoutinePlayerState {
  routineId: string;
  /** Индекс текущего шага (0-based). */
  stepIndex: number;
  /** Остаток секунд текущего шага по времени (для reps — 0). */
  remainingSec: number;
  /** Сделанные повторы текущего шага по повторам (для reps — 0). */
  repsDone: number;
  /** Сколько шагов засчитано выполненными. */
  completedSteps: number;
  status: RoutinePlayerStatus;
}

export interface RoutinePlayerUpdate {
  state: RoutinePlayerState;
  /** Был переход к следующему шагу. */
  advanced: boolean;
  /** Рутина завершена (последний шаг). */
  completed: boolean;
}

function stepRemaining(step: RoutineStep | undefined): number {
  return step && step.type === 'time' ? step.seconds || 0 : 0;
}

function noChange(state: RoutinePlayerState): RoutinePlayerUpdate {
  return { state, advanced: false, completed: false };
}

function advancePlayer(
  state: RoutinePlayerState,
  routine: MobilityRoutine,
  opts: { credit: boolean; keepStatus: boolean },
): RoutinePlayerUpdate {
  const steps = routine.steps || [];
  const nextIndex = state.stepIndex + 1;
  const completedSteps = state.completedSteps + (opts.credit ? 1 : 0);
  if (nextIndex >= steps.length) {
    return {
      state: { ...state, remainingSec: 0, repsDone: 0, completedSteps, status: 'done' },
      advanced: false,
      completed: true,
    };
  }
  const next = steps[nextIndex];
  return {
    state: {
      ...state,
      stepIndex: nextIndex,
      remainingSec: stepRemaining(next),
      repsDone: 0,
      completedSteps,
      status: opts.keepStatus ? state.status : 'running',
    },
    advanced: true,
    completed: false,
  };
}

/** Начальное состояние: рутина на первом шаге, готова к запуску (idle). */
export function createRoutinePlayer(routine: MobilityRoutine): RoutinePlayerState {
  const steps = routine && Array.isArray(routine.steps) ? routine.steps : [];
  if (steps.length === 0) {
    return {
      routineId: routine?.id || '',
      stepIndex: 0,
      remainingSec: 0,
      repsDone: 0,
      completedSteps: 0,
      status: 'done',
    };
  }
  return {
    routineId: routine.id,
    stepIndex: 0,
    remainingSec: stepRemaining(steps[0]),
    repsDone: 0,
    completedSteps: 0,
    status: 'idle',
  };
}

/** Остановить/сбросить плеер в начало рутины (статус idle). */
export function stopRoutinePlayer(routine: MobilityRoutine): RoutinePlayerState {
  return createRoutinePlayer(routine);
}

/** Старт/рестарт с первого шага (статус running). */
export function startRoutinePlayer(routine: MobilityRoutine): RoutinePlayerState {
  const state = createRoutinePlayer(routine);
  if (state.status === 'done') return state;
  return { ...state, status: 'running' };
}

export function pauseRoutinePlayer(state: RoutinePlayerState): RoutinePlayerState {
  return state.status === 'running' ? { ...state, status: 'paused' } : state;
}

export function resumeRoutinePlayer(state: RoutinePlayerState): RoutinePlayerState {
  return state.status === 'paused' ? { ...state, status: 'running' } : state;
}

export function toggleRoutinePause(state: RoutinePlayerState): RoutinePlayerState {
  if (state.status === 'running') return { ...state, status: 'paused' };
  if (state.status === 'paused') return { ...state, status: 'running' };
  return state;
}

/**
 * Шаг таймера: уменьшает остаток шага по времени; на нуле засчитывает шаг и
 * переходит к следующему (последний → status 'done'). Шаги по повторам тиком
 * не двигаются. Вне статуса running (или чужой рутины) — no-op.
 */
export function tickRoutinePlayer(
  state: RoutinePlayerState,
  routine: MobilityRoutine,
  elapsedSec = 1,
): RoutinePlayerUpdate {
  if (state.status !== 'running' || state.routineId !== routine.id) return noChange(state);
  const step = routine.steps[state.stepIndex];
  if (!step || step.type !== 'time') return noChange(state);
  const delta = Number.isFinite(elapsedSec) && elapsedSec > 0 ? Math.floor(elapsedSec) : 1;
  const remaining = state.remainingSec - delta;
  if (remaining > 0) return { state: { ...state, remainingSec: remaining }, advanced: false, completed: false };
  return advancePlayer({ ...state, remainingSec: 0 }, routine, { credit: true, keepStatus: false });
}

/** Прибавить повторы на шаге по повторам; на достижении цели шаг засчитывается и сменяется. */
export function incrementRoutineReps(
  state: RoutinePlayerState,
  routine: MobilityRoutine,
  delta = 1,
): RoutinePlayerUpdate {
  if (state.status !== 'running' || state.routineId !== routine.id) return noChange(state);
  const step = routine.steps[state.stepIndex];
  if (!step || step.type !== 'reps') return noChange(state);
  const target = step.reps || 0;
  const change = Number.isFinite(delta) ? Math.trunc(delta) : 1;
  const repsDone = Math.max(0, Math.min(target, state.repsDone + change));
  if (target > 0 && repsDone >= target) {
    return advancePlayer({ ...state, repsDone: target }, routine, { credit: true, keepStatus: false });
  }
  return { state: { ...state, repsDone }, advanced: false, completed: false };
}

/** «Сделано»: засчитать текущий шаг и перейти к следующему (статус сохраняется). */
export function completeRoutineStep(state: RoutinePlayerState, routine: MobilityRoutine): RoutinePlayerUpdate {
  if (state.status !== 'running' && state.status !== 'paused') return noChange(state);
  if (state.routineId !== routine.id) return noChange(state);
  return advancePlayer({ ...state, remainingSec: 0, repsDone: 0 }, routine, { credit: true, keepStatus: true });
}

/** «Следующий»: пропустить текущий шаг без зачёта (статус сохраняется). */
export function nextRoutineStep(state: RoutinePlayerState, routine: MobilityRoutine): RoutinePlayerUpdate {
  if (state.status !== 'running' && state.status !== 'paused') return noChange(state);
  if (state.routineId !== routine.id) return noChange(state);
  return advancePlayer({ ...state, remainingSec: 0, repsDone: 0 }, routine, { credit: false, keepStatus: true });
}
