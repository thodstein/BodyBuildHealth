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

/** ISO-метки времени пуша снапшотов `past`, выровненные по индексам.
 *  null — легаси-запись без метки или битая метка. */
export type HistoryTimes = Array<string | null>;

/** История и метки времени, прочитанные за один разбор JSON. */
export interface LoadedUndoHistory {
  history: UndoHistory;
  pastAt: HistoryTimes;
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

/** Валидная ISO-дата или null (не строка / пустая / не парсится как дата). */
function normalizeHistoryTime(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

/** Один разбор JSON: история (как в loadHistory) + метки pastAt, выровненные по past. */
function parseHistory(storage: HistoryStorage, key: string): LoadedUndoHistory {
  try {
    const raw = storage.getItem(key);
    if (!raw) return { history: emptyHistory(), pastAt: [] };
    const parsed = JSON.parse(raw) as { past?: unknown; future?: unknown; pastAt?: unknown } | null;
    if (!parsed || !Array.isArray(parsed.past) || !Array.isArray(parsed.future)) {
      return { history: emptyHistory(), pastAt: [] };
    }
    const rawTimes = Array.isArray(parsed.pastAt) ? parsed.pastAt : [];
    const past: string[] = [];
    const pastAt: HistoryTimes = [];
    // Индексы меток должны совпадать с отфильтрованным past: не-строки пропускаем вместе с их метками.
    for (let index = 0; index < parsed.past.length; index += 1) {
      const item = parsed.past[index];
      if (typeof item !== 'string') continue;
      past.push(item);
      pastAt.push(normalizeHistoryTime(rawTimes[index]));
    }
    if (past.length > MAX_HISTORY) {
      past.splice(0, past.length - MAX_HISTORY);
      pastAt.splice(0, pastAt.length - MAX_HISTORY);
    }
    return { history: { past, future: onlyStrings(parsed.future) }, pastAt };
  } catch {
    return { history: emptyHistory(), pastAt: [] };
  }
}

/** Читает историю; битые данные (не JSON, past/future не массивы) → пустая история. */
export function loadHistory(storage: HistoryStorage, key: string = UNDO_HISTORY_KEY): UndoHistory {
  return parseHistory(storage, key).history;
}

/** Читает ISO-метки пуша снапшотов past (выровнены по индексам с loadHistory(...).past).
 *  Недостающие/битые/не строки → null; битый JSON → []. */
export function loadHistoryTimes(storage: HistoryStorage, key: string = UNDO_HISTORY_KEY): HistoryTimes {
  return parseHistory(storage, key).pastAt;
}

/** История и метки за один JSON.parse (для карточки истории, чтобы не парсить контейнер дважды). */
export function loadHistoryWithTimes(storage: HistoryStorage, key: string = UNDO_HISTORY_KEY): LoadedUndoHistory {
  return parseHistory(storage, key);
}

/**
 * Сохраняет историю с обрезкой: past ≤ MAX_HISTORY, сериализованный размер ≤ MAX_STORAGE_BYTES.
 * `pastAt` — необязательные ISO-метки пуша, выровненные по индексам с `hist.past`: недостающие → null,
 * обрезаются синхронно с past; в JSON пишутся, только если есть хотя бы одна не-null метка
 * (старый формат без pastAt остаётся прежним).
 * При QuotaExceededError выбрасывает самые старые снапшоты (вместе с метками) и повторяет запись.
 * Возвращает реально сохранённое состояние (может быть короче переданного).
 */
export function saveHistory(
  storage: HistoryStorage,
  hist: UndoHistory,
  key: string = UNDO_HISTORY_KEY,
  pastAt?: ReadonlyArray<string | null>,
): UndoHistory {
  const truncated = hist.past.length > MAX_HISTORY;
  const next: UndoHistory = {
    past: truncated ? hist.past.slice(-MAX_HISTORY) : hist.past.slice(),
    future: hist.future.slice(),
  };
  let nextPastAt: HistoryTimes | null = null;
  if (pastAt && pastAt.length > 0 && hist.past.length > 0) {
    const aligned = hist.past.map((_, index) => normalizeHistoryTime(pastAt[index]));
    nextPastAt = truncated ? aligned.slice(-MAX_HISTORY) : aligned;
  }
  while (next.past.length + next.future.length > 0) {
    const payload: UndoHistory & { pastAt?: HistoryTimes } = { past: next.past, future: next.future };
    if (nextPastAt && nextPastAt.some((time) => time !== null)) payload.pastAt = nextPastAt;
    const serialized = JSON.stringify(payload);
    if (serialized.length <= MAX_STORAGE_BYTES) {
      try {
        storage.setItem(key, serialized);
        notifyEditorHistoryChanged();
        return next;
      } catch {
        // QuotaExceededError: отбрасываем самые старые записи и пробуем снова.
      }
    }
    if (next.past.length > 0) {
      next.past.shift();
      nextPastAt?.shift();
    } else if (next.future.length > 0) {
      next.future.shift();
    } else {
      break;
    }
  }
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
  return emptyHistory();
}

/**
 * Пушит «состояние до изменения» (currentJson), когда вызывающий уже знает,
 * что состояние изменилось (не нужно сериализовать next ради сравнения).
 * Дедуплицирует повторный пуш того же состояния на вершине past.
 * `now` — ISO-метка времени пуша (для детерминированных тестов); по умолчанию текущее время.
 */
export function pushSnapshotCurrent(
  storage: HistoryStorage,
  currentJson: string,
  key: string = UNDO_HISTORY_KEY,
  now?: string,
): UndoHistory {
  const { history: hist, pastAt } = parseHistory(storage, key);
  if (hist.past[hist.past.length - 1] === currentJson) return hist;
  hist.past.push(currentJson);
  pastAt.push(now ?? new Date().toISOString());
  hist.future = [];
  return saveHistory(storage, hist, key, pastAt);
}

/**
 * Очищает future (redo-ветку), сохраняя past и его метки времени `pastAt`.
 * Читает историю вместе с метками, чтобы не потерять их (в отличие от saveHistory
 * с переданной историей без pastAt). Недостающие метки выравниваются null.
 */
export function clearHistoryFuture(storage: HistoryStorage, key: string = UNDO_HISTORY_KEY): UndoHistory {
  const { history: hist, pastAt } = parseHistory(storage, key);
  if (hist.future.length === 0) return hist;
  hist.future = [];
  return saveHistory(storage, hist, key, pastAt);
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
  return pushSnapshotCurrent(storage, currentJson, key);
}

/** Отменяет последний шаг: снимает past (вместе с его меткой времени), кладёт currentJson в future,
 *  возвращает снятое «до». */
export function undoStep(storage: HistoryStorage, currentJson: string, key: string = UNDO_HISTORY_KEY): string | null {
  const { history: hist, pastAt } = parseHistory(storage, key);
  if (hist.past.length === 0) return null;
  const previous = hist.past.pop() as string;
  pastAt.pop();
  hist.future.push(currentJson);
  saveHistory(storage, hist, key, pastAt);
  return previous;
}

/**
 * Повторяет отменённый шаг: снимает future, кладёт currentJson в past, возвращает снятое «после».
 * Метка времени для вернувшегося в past состояния — момент повторного применения (`now`/сейчас),
 * а не момент отмены: именно сейчас это состояние снова стало текущим и снова «состояние до правки».
 */
export function redoStep(
  storage: HistoryStorage,
  currentJson: string,
  key: string = UNDO_HISTORY_KEY,
  now?: string,
): string | null {
  const { history: hist, pastAt } = parseHistory(storage, key);
  if (hist.future.length === 0) return null;
  const next = hist.future.pop() as string;
  hist.past.push(currentJson);
  pastAt.push(now ?? new Date().toISOString());
  saveHistory(storage, hist, key, pastAt);
  return next;
}
