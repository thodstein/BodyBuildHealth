/**
 * program-undo-history — чистая логика Undo/Redo истории UserProgram.
 *
 * Раньше она жила внутри useProgramUndo и читала localStorage напрямую, поэтому
 * два инстанса хука (ProgramManagerPanel и ProgramEditorView) на одно действие
 * пушили два одинаковых снапшота, и Ctrl+Z приходилось жать дважды. Здесь
 * хранилище передаётся явно, а pushSnapshot дедуплицирует повторный пуш
 * того же «состояния до».
 *
 * Модуль не зависит от React и глобалов: его можно тестировать на фейковом
 * хранилище (см. __tests__/program-undo-history.test.ts).
 */

export interface UndoHistory {
  past: string[];
  future: string[];
}

/** Минимальный контракт хранилища: localStorage или фейк в тестах. */
export interface HistoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Должен совпадать с MANUAL_STORAGE_KEYS.EDITOR_HISTORY. Базовый ключ;
 *  фактический ключ скоупится по id программы (`<base>:<id>`), чтобы undo не
 *  подменял открытую программу состоянием другой. */
export const UNDO_HISTORY_KEY = 'he_editor_history';
export const MAX_HISTORY = 50;

/** Событие «история правок изменилась»: карточка истории в редакторе слушает
 *  его, иначе список оставался снимком на момент монтирования. */
export const EDITOR_HISTORY_EVENT = 'he-editor-history-changed';

/** Сообщить UI, что past/future истории переписаны (undo/redo/push). */
export function notifyEditorHistoryChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(EDITOR_HISTORY_EVENT));
  } catch {
    /* среда без window (SSR/тест) — сигнал не нужен */
  }
}

/** Удалить историю правок программы (при удалении программы — чтобы снапшоты
 *  не висели сиротами и не занимали квоту). */
export function clearHistoryFor(programId: string, storage: HistoryStorage): void {
  try {
    storage.removeItem(`${UNDO_HISTORY_KEY}:${programId}`);
    notifyEditorHistoryChanged();
  } catch {
    /* среда без записи — чистить нечего */
  }
}
export const MAX_STORAGE_BYTES = 2_000_000;

export function emptyHistory(): UndoHistory {
  return { past: [], future: [] };
}

function onlyStrings(value: unknown[]): string[] {
  return value.filter((item): item is string => typeof item === 'string');
}

/** Читает историю; битые данные (не JSON, past/future не массивы) → пустая история. */
export function loadHistory(storage: HistoryStorage, key: string = UNDO_HISTORY_KEY): UndoHistory {
  try {
    const raw = storage.getItem(key);
    if (!raw) return emptyHistory();
    const parsed = JSON.parse(raw) as { past?: unknown; future?: unknown } | null;
    if (!parsed || !Array.isArray(parsed.past) || !Array.isArray(parsed.future)) {
      return emptyHistory();
    }
    const past = onlyStrings(parsed.past);
    const future = onlyStrings(parsed.future);
    return {
      past: past.length > MAX_HISTORY ? past.slice(-MAX_HISTORY) : past,
      future,
    };
  } catch {
    return emptyHistory();
  }
}

/**
 * Сохраняет историю с обрезкой: past ≤ MAX_HISTORY, сериализованный размер ≤ MAX_STORAGE_BYTES.
 * При QuotaExceededError выбрасывает самые старые снапшоты и повторяет запись.
 * Возвращает реально сохранённое состояние (может быть короче переданного).
 */
export function saveHistory(storage: HistoryStorage, hist: UndoHistory, key: string = UNDO_HISTORY_KEY): UndoHistory {
  const next: UndoHistory = {
    past: hist.past.length > MAX_HISTORY ? hist.past.slice(-MAX_HISTORY) : hist.past.slice(),
    future: hist.future.slice(),
  };
  while (next.past.length + next.future.length > 0) {
    const serialized = JSON.stringify(next);
    if (serialized.length <= MAX_STORAGE_BYTES) {
      try {
        storage.setItem(key, serialized);
        notifyEditorHistoryChanged();
        return next;
      } catch {
        // QuotaExceededError: отбрасываем самые старые записи и пробуем снова.
      }
    }
    if (next.past.length > 0) next.past.shift();
    else if (next.future.length > 0) next.future.shift();
    else break;
  }
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
  return emptyHistory();
}

/**
 * Пушит «состояние до изменения» (currentJson) при переходе currentJson → nextJson.
 * Ничего не делает, если состояния совпадают или если currentJson уже на вершине
 * past (двойной пуш одного действия разными слоями UI).
 */
export function pushSnapshot(
  storage: HistoryStorage,
  currentJson: string,
  nextJson: string,
  key: string = UNDO_HISTORY_KEY,
): UndoHistory {
  if (currentJson === nextJson) return loadHistory(storage, key);
  const hist = loadHistory(storage, key);
  if (hist.past[hist.past.length - 1] === currentJson) return hist;
  hist.past.push(currentJson);
  hist.future = [];
  return saveHistory(storage, hist, key);
}

/** Отменяет последний шаг: снимает past, кладёт currentJson в future, возвращает снятое «до». */
export function undoStep(storage: HistoryStorage, currentJson: string, key: string = UNDO_HISTORY_KEY): string | null {
  const hist = loadHistory(storage, key);
  if (hist.past.length === 0) return null;
  const previous = hist.past.pop() as string;
  hist.future.push(currentJson);
  saveHistory(storage, hist, key);
  return previous;
}

/** Повторяет отменённый шаг: снимает future, кладёт currentJson в past, возвращает снятое «после». */
export function redoStep(storage: HistoryStorage, currentJson: string, key: string = UNDO_HISTORY_KEY): string | null {
  const hist = loadHistory(storage, key);
  if (hist.future.length === 0) return null;
  const next = hist.future.pop() as string;
  hist.past.push(currentJson);
  saveHistory(storage, hist, key);
  return next;
}
