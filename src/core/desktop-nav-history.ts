/**
 * desktop-nav-history.ts — стек навигационной истории Windows-оболочки
 * (кнопки «Назад/Вперёд», Alt+←/→).
 */

export interface NavHistory<T> {
  push(next: T): void;
  back(): T | null;
  forward(): T | null;
  reset(initial?: T): void;
  readonly current: T | null;
  readonly canBack: boolean;
  readonly canForward: boolean;
  readonly size: number;
}

const DEFAULT_HISTORY_LIMIT = 50;

function defaultEquals<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  try {
    const left = JSON.stringify(a);
    const right = JSON.stringify(b);
    return left !== undefined && left === right;
  } catch {
    return false;
  }
}

function resolveHistoryLimit(limit: number | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_HISTORY_LIMIT;
  }
  return Math.max(1, Math.floor(limit));
}

export function createNavHistory<T>(options?: {
  initial?: T;
  limit?: number;
  equals?: (a: T, b: T) => boolean;
}): NavHistory<T> {
  const limit = resolveHistoryLimit(options?.limit);
  const equals = options?.equals ?? defaultEquals<T>;
  let entries: T[] = options?.initial === undefined ? [] : [options.initial];
  let index = entries.length - 1;

  const push = (next: T): void => {
    if (index >= 0 && index < entries.length && equals(entries[index], next)) return;
    if (index < entries.length - 1) {
      entries = entries.slice(0, index + 1);
    }
    entries.push(next);
    if (entries.length > limit) {
      entries = entries.slice(entries.length - limit);
    }
    index = entries.length - 1;
  };

  const back = (): T | null => {
    if (index <= 0) return null;
    index -= 1;
    return entries[index] ?? null;
  };

  const forward = (): T | null => {
    if (index < 0 || index >= entries.length - 1) return null;
    index += 1;
    return entries[index] ?? null;
  };

  const reset = (initial?: T): void => {
    entries = initial === undefined ? [] : [initial];
    index = entries.length - 1;
  };

  return {
    push,
    back,
    forward,
    reset,
    get current() {
      return index >= 0 && index < entries.length ? (entries[index] ?? null) : null;
    },
    get canBack() {
      return index > 0;
    },
    get canForward() {
      return index >= 0 && index < entries.length - 1;
    },
    get size() {
      return entries.length;
    },
  };
}
