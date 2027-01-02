/**
 * lab-import-queue.ts — L6 «Очередь импорта анализов» студии «Здоровье» (HS-1).
 *
 * Распознанные ИИ/OCR (или введённые из бланка) строки попадают в очередь
 * «проверь → подтверждено»: ожидающие строки можно подтвердить (тогда запись
 * уходит в `labs_log` через UI-обвязку) или отклонить. Хранилище —
 * localStorage `he_lab_import_queue_v1`; список ограничен 100 последними
 * записями. Чистый модуль (без React); запись в БД делает вызывающий код.
 */
import type { LabPoint } from '../../core/types';
import { ucumInfo } from '../../core/constants';
import { localIsoDate } from '../../core/local-date';

export type LabQueueStatus = 'pending' | 'confirmed' | 'rejected';

export interface LabQueueEntry {
  id: string;
  code: string;
  name: string;
  value: number;
  unit: string;
  refLow?: number;
  refHigh?: number;
  date: string;
  phase?: string;
  /** Откуда пришло: файл/страница/«ИИ (OCR)»/ручной ввод. */
  source: string;
  status: LabQueueStatus;
  createdAt: number;
  resolvedAt?: number;
}

export type LabQueueInput = Omit<LabQueueEntry, 'id' | 'status' | 'createdAt' | 'name'> & {
  id?: string;
  name?: string;
  createdAt?: number;
};

export const LAB_IMPORT_QUEUE_KEY = 'he_lab_import_queue_v1';
export const LAB_IMPORT_QUEUE_CAP = 100;

function safeRead(): LabQueueEntry[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LAB_IMPORT_QUEUE_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is LabQueueEntry =>
        !!e &&
        typeof e === 'object' &&
        typeof e.id === 'string' &&
        typeof e.code === 'string' &&
        typeof e.value === 'number',
    );
  } catch {
    return [];
  }
}

function safeWrite(list: LabQueueEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LAB_IMPORT_QUEUE_KEY, JSON.stringify(list.slice(-LAB_IMPORT_QUEUE_CAP)));
  } catch {
    /* квота/приватный режим — очередь не сохранится, но UI не падает */
  }
}

export function getLabImportQueue(): LabQueueEntry[] {
  return safeRead();
}

export function getPendingLabQueue(): LabQueueEntry[] {
  return safeRead().filter((e) => e.status === 'pending');
}

function makeId(): string {
  return `lq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Добавить распознанную строку в очередь (статус pending). Возвращает запись или null. */
export function addLabQueueEntry(input: LabQueueInput): LabQueueEntry | null {
  const code = String(input?.code || '')
    .trim()
    .toUpperCase();
  const value = Number(input?.value);
  if (!code || !Number.isFinite(value)) return null;
  const entry: LabQueueEntry = {
    id: input.id || makeId(),
    code,
    name: input.name || ucumInfo(code)?.name || code,
    value,
    unit: input.unit || ucumInfo(code)?.prefUnit || '',
    refLow: Number.isFinite(Number(input.refLow)) ? Number(input.refLow) : undefined,
    refHigh: Number.isFinite(Number(input.refHigh)) ? Number(input.refHigh) : undefined,
    date: /^\d{4}-\d{2}-\d{2}/.test(String(input.date || '')) ? String(input.date).slice(0, 10) : '',
    phase: input.phase,
    source: String(input.source || 'ИИ/OCR').slice(0, 120),
    status: 'pending',
    createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : Date.now(),
  };
  const list = safeRead();
  list.push(entry);
  safeWrite(list);
  return entry;
}

/** Сменить статус записи очереди (подтверждено/отклонено). */
export function setLabQueueStatus(id: string, status: LabQueueStatus): boolean {
  const list = safeRead();
  const idx = list.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  list[idx] = { ...list[idx], status, resolvedAt: status === 'pending' ? undefined : Date.now() };
  safeWrite(list);
  return true;
}

/** Убрать запись из очереди. */
export function removeLabQueueEntry(id: string): boolean {
  const list = safeRead();
  const next = list.filter((e) => e.id !== id);
  if (next.length === list.length) return false;
  safeWrite(next);
  return true;
}

/** Очистить обработанные (подтверждённые/отклонённые) записи. */
export function clearResolvedLabQueue(): number {
  const list = safeRead();
  const next = list.filter((e) => e.status === 'pending');
  const removed = list.length - next.length;
  if (removed > 0) safeWrite(next);
  return removed;
}

/** Запись очереди → `LabPoint` для `labs_log` (id можно переопределить). */
export function queueEntryToLabPoint(entry: LabQueueEntry, id: string, phase?: string): LabPoint {
  const info = ucumInfo(entry.code);
  return {
    id,
    code: entry.code,
    name: entry.name || info?.name || entry.code,
    value: entry.value,
    unit: entry.unit || info?.prefUnit || '',
    date: entry.date || localIsoDate(),
    phase: phase || entry.phase || 'baseline',
    refLow: entry.refLow,
    refHigh: entry.refHigh,
    refSource: entry.refLow != null || entry.refHigh != null ? 'blank' : undefined,
  };
}
