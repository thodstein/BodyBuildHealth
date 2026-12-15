/**
 * calendar-marks.ts — ручные отметки календаря тренировок («✓ Отм.»).
 *
 * Зачем отдельный модуль: ключ `he_cal_manual` читали и писали в двух местах —
 * `TrainingCalendarTab` (сам календарь) и хаб проведения (`exec-data`). Два
 * независимых парсера одного ключа расходятся молча: день, закрытый вручную в
 * календаре, оставался «пропущенным» в блоках «Сейчас/Пропущено/Далее».
 *
 * Контракт:
 *  - хранится массив ISO-дат (YYYY-MM-DD), дубликаты и мусор отбрасываются;
 *  - отметка означает ФАКТ тренировки без объёма: подходы/тоннаж не выдумываются;
 *  - после записи шлётся `he-cal-manual-changed` — открытые экраны (календарь,
 *    хаб, карта) обновляются без перезапуска; `storage` покрывает другие окна.
 */
import { isIsoDate } from './local-date';

export const CALENDAR_MARKS_KEY = 'he_cal_manual';
export const CALENDAR_MARKS_EVENT = 'he-cal-manual-changed';

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Отсортированный массив валидных уникальных ISO-дат из сырого значения. */
function normalize(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const out = new Set<string>();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const iso = value.slice(0, 10);
    if (isIsoDate(iso)) out.add(iso);
  }
  return Array.from(out).sort();
}

/**
 * Даты, закрытые вручную. Битый JSON/не-массив/мусорные элементы → пустое
 * множество, а не падение: календарь открывается даже с испорченным ключом.
 */
export function readManualDoneDates(): Set<string> {
  const store = storage();
  if (!store) return new Set();
  try {
    const raw = store.getItem(CALENDAR_MARKS_KEY);
    return new Set(normalize(raw ? JSON.parse(raw) : []));
  } catch {
    return new Set();
  }
}

/** Оповестить открытые экраны (без window — тихий no-op для тестов/SSR). */
export function notifyManualDoneChanged(): void {
  try {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    window.dispatchEvent(new Event(CALENDAR_MARKS_EVENT));
  } catch {
    /* noop */
  }
}

/**
 * Записать набор дат целиком. Возвращает то, что реально легло в хранилище;
 * `null` — запись не удалась (localStorage недоступен/квота), и вызывающий не
 * должен показывать «сохранено».
 */
export function writeManualDoneDates(dates: Iterable<string>): Set<string> | null {
  const normalized = normalize(Array.from(dates ?? []));
  const store = storage();
  if (!store) return null;
  try {
    store.setItem(CALENDAR_MARKS_KEY, JSON.stringify(normalized));
  } catch {
    return null;
  }
  notifyManualDoneChanged();
  return new Set(normalized);
}

/**
 * Переключить одну дату. Возвращает фактическое состояние отметки после
 * попытки записи (`false` — снята или хранилище недоступно, состояние прежнее).
 */
export function toggleManualDoneDate(iso: string): boolean {
  const date = String(iso ?? '').slice(0, 10);
  if (!isIsoDate(date)) return false;
  const current = readManualDoneDates();
  const next = new Set(current);
  const willBeDone = !next.has(date);
  if (willBeDone) next.add(date);
  else next.delete(date);
  const written = writeManualDoneDates(next);
  if (!written) return current.has(date);
  return written.has(date);
}

/** Есть ли ручная отметка на дату. */
export function isManualDone(iso: string): boolean {
  return readManualDoneDates().has(String(iso ?? '').slice(0, 10));
}
