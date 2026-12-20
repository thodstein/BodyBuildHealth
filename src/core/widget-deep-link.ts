/**
 * widget-deep-link.ts — одноразовые ключи deep-link из виджетов W2–W4.
 *
 * Нативный тап кладёт target (+ summaryPeriod/exercise) в SharedPreferences,
 * JS забирает его как one-shot и передаёт сюда период/упражнение через
 * sessionStorage. Храним значение вместе с меткой времени и считаем ключ
 * протухшим через 2 минуты: если переход сорвался (ленивый чанк/быстрый назад),
 * старый deep-link не «выстрелит» при обычном открытии «Итогов» позже.
 * Обычная строка без метки (старые сборки/тесты) принимается как свежая.
 */
export const SUMMARY_PERIOD_KEY = 'he:summary-open-period';
export const EXERCISE_SHEET_KEY = 'he:exercise-sheet-open';
export const WIDGET_DEEP_LINK_TTL_MS = 120_000;

export type WidgetSummaryPeriod = 'week' | 'month' | 'year' | 'all';

function storage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

function writeStamped(key: string, value: string): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify({ v: value, ts: Date.now() }));
  } catch {
    /* приватный режим — deep-link необязателен */
  }
}

function removeKey(key: string): void {
  const s = storage();
  if (!s) return;
  try {
    s.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Прочитать значение с учётом TTL; протухшее/пустое удаляем. */
function readStamped(key: string, now: number): string {
  const s = storage();
  if (!s) return '';
  let raw: string | null = null;
  try {
    raw = s.getItem(key);
  } catch {
    return '';
  }
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'v' in parsed) {
      const v = String((parsed as { v?: unknown }).v ?? '').trim();
      const ts = Number((parsed as { ts?: unknown }).ts);
      if (!v || !Number.isFinite(ts) || now - ts > WIDGET_DEEP_LINK_TTL_MS || now - ts < -60_000) {
        removeKey(key);
        return '';
      }
      return v;
    }
  } catch {
    /* не JSON — legacy plain string ниже */
  }
  return raw.trim();
}

function normalizePeriod(raw: string): WidgetSummaryPeriod | null {
  return raw === 'week' || raw === 'month' || raw === 'year' || raw === 'all' ? raw : null;
}

export function storeSummaryPeriodDeepLink(period: string): void {
  const p = normalizePeriod(String(period ?? '').trim()) || 'week';
  writeStamped(SUMMARY_PERIOD_KEY, p);
  removeKey(EXERCISE_SHEET_KEY);
}

/** Сохранить упражнение W4; пустое значение удаляет старый ключ (не открываем чужой лист). */
export function storeExerciseSheetDeepLink(exercise: string): void {
  const name = String(exercise ?? '')
    .trim()
    .slice(0, 80);
  if (!name) {
    removeKey(EXERCISE_SHEET_KEY);
    return;
  }
  writeStamped(EXERCISE_SHEET_KEY, name);
  removeKey(SUMMARY_PERIOD_KEY);
}

export function clearSummaryPeriodDeepLink(): void {
  removeKey(SUMMARY_PERIOD_KEY);
}

export function clearExerciseSheetDeepLink(): void {
  removeKey(EXERCISE_SHEET_KEY);
}

/** Прочитать (не удаляя) период «Итогов»; протухший/невалидный → null. */
export function peekSummaryPeriodDeepLink(now: number = Date.now()): WidgetSummaryPeriod | null {
  return normalizePeriod(readStamped(SUMMARY_PERIOD_KEY, now));
}

/** Прочитать (не удаляя) упражнение для листа D3; протухшее/пустое → ''. */
export function peekExerciseSheetDeepLink(now: number = Date.now()): string {
  const raw = readStamped(EXERCISE_SHEET_KEY, now);
  return raw ? raw.slice(0, 80) : '';
}
