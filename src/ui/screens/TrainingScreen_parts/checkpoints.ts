/**
 * checkpoints.ts — именованные контрольные точки программы.
 *
 * Undo-история (`he_editor_history`) живёт 50 шагами и теряет «до» после
 * очистки; ревизии (`meta.revisions`) — только заметки. Контрольная точка —
 * полный снапшот с именем: «перед делодом», «вариант с 4 днями». Хранится
 * отдельно (`he_planner_checkpoints`), максимум 20 на программу: больше в
 * localStorage не помещается вместе с самими программами.
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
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
  /** `storage` — нет места / запись недоступна; `empty` — пустое имя. */
  error?: 'storage' | 'empty';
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

/** Контрольные точки программы: свежие первыми. */
export function loadCheckpoints(
  programId: string,
  storage: CheckpointStorage | null = defaultStorage(),
): ProgramCheckpoint[] {
  if (!storage) return [];
  return readAll(storage)
    .filter((point) => point.programId === programId)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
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
  const others = readAll(storage).filter((point) => point.programId !== program.meta.id);
  const own = loadCheckpoints(program.meta.id, storage).slice(0, MAX_CHECKPOINTS_PER_PROGRAM - 1);
  // Новые первыми; при переполнении бюджета выбрасываем самые старые точки
  // (включая чужие программы), иначе квота убьёт сохранение программ.
  let list = [checkpoint, ...own, ...others].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  let serialized = '';
  try {
    serialized = JSON.stringify(list);
    while (serialized.length > MAX_CHECKPOINT_BYTES && list.length > 1) {
      list = list.slice(0, -1);
      serialized = JSON.stringify(list);
    }
  } catch {
    return { ok: false, error: 'storage' };
  }
  try {
    storage.setItem(CHECKPOINTS_KEY, serialized);
  } catch {
    return { ok: false, error: 'storage' };
  }
  return { ok: true, checkpoint };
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

/** Разобрать снапшот точки (null — запись битая, восстановление не начинаем). */
export function parseCheckpoint(point: ProgramCheckpoint): UserProgram | null {
  try {
    const parsed = JSON.parse(point.json) as UserProgram;
    return parsed && typeof parsed === 'object' && parsed.meta?.id ? parsed : null;
  } catch {
    return null;
  }
}
