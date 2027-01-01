/**
 * desktop-session.ts — определение аварийного завершения прошлой сессии
 * Windows-версии (W5-23): при штатном выходе (beforeunload/pagehide) в
 * localStorage пишется маркер `1`; в начале работы `beginSession()` читает
 * маркер и сразу сбрасывает его в `0`. Если приложение упало/было убито,
 * маркер остался `0` → следующий старт предлагает восстановить вкладки.
 *
 * Первый запуск (ключа ещё нет) аварийным не считается — сравнивать не с чем.
 */

export const SESSION_CLEAN_KEY = 'he_desktop_session_clean_v1';
/** Значение «сессия закрыта штатно». */
const CLEAN = '1';
/** Значение «сессия идёт» (после аварийного выхода остаётся 0). */
const DIRTY = '0';

type SessionStorage = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(storage?: SessionStorage | null): SessionStorage | null {
  if (storage) return storage;
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Отметить штатный выход (вызывается на beforeunload/pagehide). */
export function markCleanExit(storage?: SessionStorage | null): void {
  const store = safeStorage(storage);
  if (!store) return;
  try {
    store.setItem(SESSION_CLEAN_KEY, CLEAN);
  } catch {
    /* приватный режим/квота — маркер просто не сохранится */
  }
}

/**
 * Начать сессию: вернуть `wasUnclean: true`, если прошлая сессия оборвалась
 * аварийно (маркер остался `0`), и сразу выставить маркер «идёт».
 */
export function beginSession(storage?: SessionStorage | null): { wasUnclean: boolean } {
  const store = safeStorage(storage);
  let raw: string | null = null;
  try {
    raw = store?.getItem(SESSION_CLEAN_KEY) ?? null;
  } catch {
    raw = null;
  }
  const wasUnclean = raw === DIRTY;
  try {
    store?.setItem(SESSION_CLEAN_KEY, DIRTY);
  } catch {
    /* маркер не записался — восстановление просто не предложится */
  }
  return { wasUnclean };
}

/** Предлагать восстановление: аварийный выход и больше одной вкладки. */
export function shouldOfferRestore(wasUnclean: boolean, tabCount: number): boolean {
  return wasUnclean === true && Number.isFinite(tabCount) && tabCount > 1;
}

export interface CleanExitTarget {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

/** Подписать beforeunload/pagehide на отметку штатного выхода; вернуть отписку. */
export function attachCleanExitListeners(target?: CleanExitTarget | null, storage?: SessionStorage | null): () => void {
  const host = target ?? (typeof window !== 'undefined' ? (window as unknown as CleanExitTarget) : null);
  if (!host || typeof host.addEventListener !== 'function') return () => {};
  const onExit = () => markCleanExit(storage);
  try {
    host.addEventListener('beforeunload', onExit);
    host.addEventListener('pagehide', onExit);
  } catch {
    return () => {};
  }
  return () => {
    try {
      host.removeEventListener('beforeunload', onExit);
      host.removeEventListener('pagehide', onExit);
    } catch {
      /* среда без removeEventListener */
    }
  };
}
