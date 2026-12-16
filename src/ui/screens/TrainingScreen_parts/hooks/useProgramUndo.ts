/**
 * useProgramUndo — хук для Undo/Redo истории изменений UserProgram.
 *
 * Извлечено из ProgramManagerPanel.tsx (F3.1) в отдельный хук, чтобы
 * ProgramEditorView тоже мог использовать ту же историю через onChange.
 * История хранится в localStorage('he_editor_history') с cap=50; чистая логика
 * вынесена в ./program-undo-history (дедупликация двойного пуша).
 */
import { useCallback, useEffect, useRef } from 'react';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import {
  type HistoryStorage,
  pushSnapshot as pushHistorySnapshot,
  redoStep,
  undoStep,
  UNDO_HISTORY_KEY,
} from './program-undo-history';

const NOOP_STORAGE: HistoryStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/** localStorage может быть недоступен (приватный режим, SecurityError) — тогда no-op. */
function resolveStorage(): HistoryStorage {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* ignore */
  }
  return NOOP_STORAGE;
}

/**
 * Ctrl+Z приходит в оба инстанса хука (менеджер + редактор) — обрабатываем
 * событие один раз, иначе один шаг истории отменялся бы дважды.
 */
const handledKeyEvents = new WeakSet<KeyboardEvent>();

/** Ключ истории привязан к программе: undo одного черновика не подменяет другой. */
export function historyKeyFor(program: UserProgram): string {
  return `${UNDO_HISTORY_KEY}:${program.meta.id}`;
}

/**
 * @param current — текущая программа (для snapshot перед изменением)
 * @param setCurrent — функция установки новой программы (setEditing)
 * @returns { pushSnapshot, undo, redo }
 */
export function useProgramUndo(current: UserProgram | null, setCurrent: (p: UserProgram | null) => void) {
  const currentRef = useRef(current);
  currentRef.current = current;

  const pushSnapshot = useCallback((next: UserProgram) => {
    const cur = currentRef.current;
    if (!cur) return;
    try {
      pushHistorySnapshot(resolveStorage(), JSON.stringify(cur), JSON.stringify(next), historyKeyFor(cur));
    } catch {
      /* ignore */
    }
  }, []);

  const undo = useCallback(() => {
    const cur = currentRef.current;
    if (!cur) return;
    try {
      const previous = undoStep(resolveStorage(), JSON.stringify(cur), historyKeyFor(cur));
      if (previous === null) return;
      try {
        setCurrent(JSON.parse(previous));
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }, [setCurrent]);

  const redo = useCallback(() => {
    const cur = currentRef.current;
    if (!cur) return;
    try {
      const next = redoStep(resolveStorage(), JSON.stringify(cur), historyKeyFor(cur));
      if (next === null) return;
      try {
        setCurrent(JSON.parse(next));
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }, [setCurrent]);

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (раскладка-независимо по e.code; RU key — фолбэк)
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      // В полях ввода работает нативный undo поля, а не история программы.
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return;
      }
      const key = (e.key || '').toLowerCase();
      const code = e.code || '';
      const isZ = code === 'KeyZ' || key === 'z' || key === 'я';
      const isY = code === 'KeyY' || key === 'y' || key === 'н';
      const isUndo = isZ && !e.shiftKey;
      const isRedo = (isZ && e.shiftKey) || isY;
      if (!isUndo && !isRedo) return;
      if (handledKeyEvents.has(e)) return;
      handledKeyEvents.add(e);
      e.preventDefault();
      if (isUndo) undo();
      else redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, undo, redo]);

  return { pushSnapshot, undo, redo };
}
