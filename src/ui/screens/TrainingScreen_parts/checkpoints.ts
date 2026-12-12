/**
 * checkpoints.ts — именованные контрольные точки программы.
 *
 * Undo-история (`he_editor_history`) живёт 50 шагами и теряет «до» после
 * очистки; ревизии (`meta.revisions`) — только заметки. Контрольная точка —
 * полный снапшот с именем: «перед делодом», «вариант с 4 днями». Хранится
 * отдельно (`he_planner_checkpoints`), максимум 20 на программу и 1 МБ UTF-16
 * на всё: больше в localStorage не помещается вместе с самими программами.
 * Переполнение не глотается — `saveCheckpoint` возвращает `dropped`, а
 * `loadCheckpointsWithMeta` — сколько старых точек скрыто лимитом.
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
import { isUserProgramShape } from '../../../engines/user-program/program-store';
import { programCounts } from './program-counts';

export const CHECKPOINTS_KEY = 'he_planner_checkpoints';
export const MAX_CHECKPOINTS_PER_PROGRAM = 20;
export const MAX_CHECKPOINT_TITLE = 60;
/** Общий бюджет на все контрольные точки: 20 полных JSON 52-недельной
 *  программы — это ~1.6 МБ и заблокировали бы сохранение самих программ. */
export const MAX_CHECKPOINT_BYTES = 1_000_000;

/** Минимум localStorage, который нужен модулю. */
export interface CheckpointStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ProgramCheckpoint {
  id: string;
  programId: string;
  title: string;
  /** ISO-время создания точки. */
  at: string;
  weeks: number;
  sessions: number;
  /** Полный JSON программы на момент точки. */
  json: string;
}

export interface SaveCheckpointResult {
  ok: boolean;
  checkpoint?: ProgramCheckpoint;
  /** Сколько самых старых точек удалено, чтобы уложиться в лимит 20/1 МБ. */
  dropped?: number;
  /** `storage` — нет места / запись недоступна; `empty` — пустое имя;
   *  `oversize` — снапшот самой точки больше бюджета 1 МБ. */
  error?: 'storage' | 'empty' | 'oversize';
}

export interface CheckpointTrimResult {
  points: ProgramCheckpoint[];
  /** Сколько точек удалено: сверх 20 на программу или сверх бюджета 1 МБ. */
  dropped: number;
}

export interface CheckpointLoadResult {
  points: ProgramCheckpoint[];
  /** Сколько точек этой программы скрыто лимитом 20 или бюджетом 1 МБ. */
  dropped: number;
}

function defaultStorage(): CheckpointStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function isCheckpoint(value: unknown): value is ProgramCheckpoint {
  if (!value || typeof value !== 'object') return false;
  const point = value as Partial<ProgramCheckpoint>;
  return (
    typeof point.id === 'string' &&
    typeof point.programId === 'string' &&
    typeof point.title === 'string' &&
    typeof point.at === 'string' &&
    typeof point.json === 'string'
  );
}

function readAll(storage: CheckpointStorage): ProgramCheckpoint[] {
  try {
    const raw = storage.getItem(CHECKPOINTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isCheckpoint) : [];
  } catch {
    return [];
  }
}

function byNewest(a: ProgramCheckpoint, b: ProgramCheckpoint): number {
  return a.at < b.at ? 1 : a.at > b.at ? -1 : 0;
}

/**
 * Уложить точки в лимиты: ≤20 на программу и ≤1 МБ UTF-16 на всё.
 * Удаляются только самые старые точки — новые не трогаем, пока они влезают.
 */
export function trimCheckpoints(points: readonly ProgramCheckpoint[]): CheckpointTrimResult {
  const sorted = points.slice().sort(byNewest);
  const perProgram = new Map<string, number>();
  const kept: ProgramCheckpoint[] = [];
  let dropped = 0;
  for (const point of sorted) {
    const count = perProgram.get(point.programId) ?? 0;
    if (count >= MAX_CHECKPOINTS_PER_PROGRAM) {
      dropped += 1;
      continue;
    }
    perProgram.set(point.programId, count + 1);
    kept.push(point);
  }
  let serialized = JSON.stringify(kept);
  // Бюджет — в UTF-16 байтах (`length * 2`), как его считает localStorage.
  while (kept.length > 0 && serialized.length * 2 > MAX_CHECKPOINT_BYTES) {
    kept.pop();
    dropped += 1;
    serialized = JSON.stringify(kept);
  }
  return { points: kept, dropped };
}

/** Оставить только точки, чей `json` разбирается в валидную UserProgram. */
export function sanitizeCheckpoints(values: readonly unknown[]): {
  points: ProgramCheckpoint[];
  dropped: number;
} {
  const points: ProgramCheckpoint[] = [];
  let dropped = 0;
  for (const value of values) {
    if (isCheckpoint(value) && parseCheckpoint(value)) points.push(value);
    else dropped += 1;
  }
  return { points, dropped };
}

/** Контрольные точки программы: свежие первыми, ≤20 и ≤1 МБ. */
export function loadCheckpointsWithMeta(
  programId: string,
  storage: CheckpointStorage | null = defaultStorage(),
): CheckpointLoadResult {
  if (!storage) return { points: [], dropped: 0 };
  const all = readAll(storage);
  const before = all.filter((point) => point.programId === programId).length;
  const points = trimCheckpoints(all).points.filter((point) => point.programId === programId);
  return { points, dropped: Math.max(0, before - points.length) };
}

/** Контрольные точки программы: свежие первыми (без метаданных обрезки). */
export function loadCheckpoints(
  programId: string,
  storage: CheckpointStorage | null = defaultStorage(),
): ProgramCheckpoint[] {
  return loadCheckpointsWithMeta(programId, storage).points;
}

/** Тело программы для счётчиков в списке (без полного разбора в UI). */
function countsOf(program: UserProgram): { weeks: number; sessions: number } {
  return programCounts(program);
}

/**
 * Сохранить точку. Ошибка записи (квота) возвращается, а не глотается:
 * пользователь должен знать, что точка не создана.
 */
export function saveCheckpoint(
  program: UserProgram,
  title: string,
  storage: CheckpointStorage | null = defaultStorage(),
  now: Date = new Date(),
): SaveCheckpointResult {
  const clean = title.trim().slice(0, MAX_CHECKPOINT_TITLE);
  if (!clean) return { ok: false, error: 'empty' };
  if (!storage) return { ok: false, error: 'storage' };
  let json: string;
  try {
    json = JSON.stringify(program);
  } catch {
    return { ok: false, error: 'storage' };
  }
  const { weeks, sessions } = countsOf(program);
  const checkpoint: ProgramCheckpoint = {
    id: newId('cp'),
    programId: program.meta.id,
    title: clean,
    at: now.toISOString(),
    weeks,
    sessions,
    json,
  };
  const all = readAll(storage).filter((point) => point.id !== checkpoint.id);
  const own = all.filter((point) => point.programId === program.meta.id);
  const others = all.filter((point) => point.programId !== program.meta.id);
  // Новые первыми; при переполнении бюджета/лимита выбрасываем самые старые
  // точки (включая чужие программы), иначе квота убьёт сохранение программ.
  const trimmed = trimCheckpoints([checkpoint, ...own, ...others]);
  if (!trimmed.points.some((point) => point.id === checkpoint.id)) {
    // Сама новая точка не влезает в 1 МБ — не затираем существующие точки.
    return { ok: false, error: 'oversize' };
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(trimmed.points);
  } catch {
    return { ok: false, error: 'storage' };
  }
  try {
    storage.setItem(CHECKPOINTS_KEY, serialized);
  } catch {
    return { ok: false, error: 'storage' };
  }
  return { ok: true, checkpoint, dropped: trimmed.dropped };
}

/** Удалить точку по id (чужая программа не затрагивается). */ export function removeCheckpoint(
  id: string,
  storage: CheckpointStorage | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  const all = readAll(storage);
  const next = all.filter((point) => point.id !== id);
  if (next.length === all.length) return false;
  try {
    storage.setItem(CHECKPOINTS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** Удалить все точки программы (при удалении программы — чтобы не висели
 *  сиротами и не занимали квоту). Возвращает число удалённых. */
export function removeCheckpointsForProgram(
  programId: string,
  storage: CheckpointStorage | null = defaultStorage(),
): number {
  if (!storage) return 0;
  const all = readAll(storage);
  const next = all.filter((point) => point.programId !== programId);
  const removed = all.length - next.length;
  if (removed === 0) return 0;
  try {
    if (next.length) storage.setItem(CHECKPOINTS_KEY, JSON.stringify(next));
    else storage.setItem(CHECKPOINTS_KEY, '[]');
    return removed;
  } catch {
    return 0;
  }
}

/** Разобрать снапшот точки (null — запись битая или не UserProgram: не восстанавливаем). */
export function parseCheckpoint(point: ProgramCheckpoint): UserProgram | null {
  try {
    const parsed: unknown = JSON.parse(point.json);
    return isUserProgramShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
