/**
 * eviction-cleanup.ts — уборка сирот вытесненных программ (лимит 30).
 *
 * `trySaveUserProgram` при переполнении лимита 30 вытесняет самые старые
 * программы (по `updatedAt`) и возвращает их id в `evictedIds`. Если не
 * убрать за ними `he_editor_history:<id>` и контрольные точки, они остаются
 * в localStorage сиротами и занимают квоту, хотя программы уже нет.
 */
import { loadCheckpoints, removeCheckpointsForProgram } from './checkpoints';
import { clearHistoryFor, UNDO_HISTORY_KEY } from './hooks/program-undo-history';
import { notifyPlRuntimeSaved, PL_RUNTIME_KEY } from '../../../core/pl-runtime-events';

/** Sidecar опубликованного плана: `{ programId, ... }` (тот же ключ, что в program-store). */
const PL_RUNTIME_SRC_KEY = 'he_pl_runtime_src';

export interface EvictionCleanupResult {
  /** Сколько вытесненных программ очищено без ошибок. */
  cleaned: number;
  /** Сколько контрольных точек удалено. */
  removedCheckpoints: number;
  /** Убран ли опубликованный runtime (`he_pl_runtime`) вытесненной программы. */
  removedRuntime: boolean;
}

/** Удалить историю правок и контрольные точки вытесненных программ. */
export function cleanupEvictedPrograms(evictedIds?: readonly string[] | null): EvictionCleanupResult {
  const ids = Array.from(
    new Set((evictedIds ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0)),
  );
  let cleaned = 0;
  let removedCheckpoints = 0;
  for (const id of ids) {
    let ok = true;
    let hadCheckpoints = false;
    try {
      if (typeof localStorage !== 'undefined') hadCheckpoints = loadCheckpoints(id, localStorage).length > 0;
    } catch {
      hadCheckpoints = false;
    }
    try {
      removedCheckpoints += removeCheckpointsForProgram(id);
    } catch {
      ok = false;
    }
    if (hadCheckpoints) {
      try {
        if (typeof localStorage !== 'undefined' && loadCheckpoints(id, localStorage).length > 0) ok = false;
      } catch {
        ok = false;
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const historyKey = `${UNDO_HISTORY_KEY}:${id}`;
        clearHistoryFor(id, localStorage);
        // clearHistoryFor глотает ошибки хранилища — проверяем, что ключ реально удалён.
        if (localStorage.getItem(historyKey) != null) ok = false;
      }
    } catch {
      ok = false;
    }
    if (ok) cleaned += 1;
  }

  // Опубликованный план вытесненной программы (`he_pl_runtime_src.programId`)
  // не должен оставаться в плеере/календаре сиротой.
  let removedRuntime = false;
  if (ids.length > 0 && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(PL_RUNTIME_SRC_KEY);
      const sidecar = raw ? (JSON.parse(raw) as { programId?: unknown } | null) : null;
      const ownerId =
        sidecar && typeof sidecar === 'object' && typeof sidecar.programId === 'string' ? sidecar.programId : null;
      if (ownerId && ids.includes(ownerId)) {
        localStorage.removeItem(PL_RUNTIME_SRC_KEY);
        localStorage.removeItem(PL_RUNTIME_KEY);
        removedRuntime = true;
        notifyPlRuntimeSaved();
      }
    } catch {
      /* хранилище недоступно/битый sidecar — runtime не трогаем */
    }
  }

  return { cleaned, removedCheckpoints, removedRuntime };
}

/** Приписка к тосту сохранения/импорта, если лимит 30 вытеснил старые программы. */
export function evictedNote(evictedIds?: readonly string[] | null): string {
  const count = new Set((evictedIds ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0)).size;
  if (count === 0) return '';
  return ` · вытеснено старых программ из-за лимита 30: ${count} (их история и точки очищены)`;
}
