/**
 * quiet-hours.ts — чистые тихие часы (`he_notify_prefs_v1`: quietEnabled/quietStart/quietEnd).
 *
 * Зачем отдельный модуль: перенос срабатываний из тихих часов нужен не только
 * каналу заметок/задач/тренера (`core/notifications`), но и легаси-каналам
 * напоминаний (параметры 42000+, курс 41000+, поддержка 43000+, ББ-авто 650000+,
 * силовой план 640000+, единоборства 660000+, ретесты 760000+ и пульт desktop).
 * Модуль без единого импорта из приложения — поэтому его можно подключать
 * откуда угодно без циклов зависимостей.
 *
 * Семантика:
 *  • ночной интервал (`start > end`, напр. 22:00–08:00): вечер → конец на следующий
 *    день, утро → конец в этот же день;
 *  • дневной интервал (`start < end`, напр. 13:00–15:00): → конец в этот же день;
 *  • ровно в `end` уже не тихо; `start === end` — пустой интервал, без переноса;
 *  • выключено/битые значения — время не меняется.
 */

/** Границы тихих часов по умолчанию (локальное время): 22:00–08:00. */
export const DEFAULT_QUIET_START = '22:00';
export const DEFAULT_QUIET_END = '08:00';
/** Ключ настроек уведомлений в localStorage (те же поля читает core/notifications). */
export const QUIET_PREFS_STORAGE_KEY = 'he_notify_prefs_v1';

export interface Hm {
  hour: number;
  minute: number;
}

/** Настройки тихих часов (подмножество `FeatureNotifyPrefs`). */
export interface QuietHoursPrefs {
  quietEnabled?: boolean;
  quietStart?: string;
  quietEnd?: string;
}

const TIME_RE = /^(\d{1,2}):(\d{2})$/;

/** Разбор `HH:MM` → часы/минуты; битое значение/вне диапазона → null. */
export function parseHm(v: unknown): Hm | null {
  if (typeof v !== 'string') return null;
  const m = TIME_RE.exec(v.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

/** `HH:MM` с ведущими нулями. */
export function formatHm(hm: Hm): string {
  return `${String(hm.hour).padStart(2, '0')}:${String(hm.minute).padStart(2, '0')}`;
}

/** `HH:MM` границы тихих часов; битое значение → fallback (22:00 / 08:00). */
export function normalizeQuietTime(value: unknown, fallback: string = DEFAULT_QUIET_START): string {
  const hm = parseHm(value);
  if (!hm) return fallback;
  return formatHm(hm);
}

/** Тихие часы из localStorage; ошибка/битый JSON/нет storage → выключены, 22:00–08:00. */
export function loadQuietHoursPrefs(): { quietEnabled: boolean; quietStart: string; quietEnd: string } {
  const fallback = {
    quietEnabled: false,
    quietStart: DEFAULT_QUIET_START,
    quietEnd: DEFAULT_QUIET_END,
  };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(QUIET_PREFS_STORAGE_KEY) : null;
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<QuietHoursPrefs> | null;
    if (!p || typeof p !== 'object') return fallback;
    return {
      quietEnabled: p.quietEnabled === true,
      quietStart: normalizeQuietTime(p.quietStart, DEFAULT_QUIET_START),
      quietEnd: normalizeQuietTime(p.quietEnd, DEFAULT_QUIET_END),
    };
  } catch {
    return fallback;
  }
}

/** Тихие часы реально включены и задают непустой валидный интервал. */
export function isQuietActive(prefs: QuietHoursPrefs | null | undefined): boolean {
  if (!prefs || prefs.quietEnabled !== true) return false;
  const start = parseHm(prefs.quietStart ?? DEFAULT_QUIET_START);
  const end = parseHm(prefs.quietEnd ?? DEFAULT_QUIET_END);
  if (!start || !end) return false;
  return start.hour * 60 + start.minute !== end.hour * 60 + end.minute;
}

/**
 * Перенос времени из тихих часов на их окончание (локальное время).
 *
 *  • ночной интервал (`start > end`, напр. 22:00–08:00): вечерняя часть → конец
 *    интервала на следующий день, утренняя → в этот же день;
 *  • дневной интервал (`start < end`, напр. 13:00–15:00): → конец в этот же день;
 *  • ровно в `end` уже не тихо; `start === end` — пустой интервал, без переноса;
 *  • выключено/битые значения — время не меняется;
 *  • результат никогда не окажется в прошлом относительно `now` (при необходимости
 *    переносится на следующие сутки на то же локальное время окончания).
 */
export function shiftTimeOutOfQuietHours(
  atMs: number,
  prefs: QuietHoursPrefs | null | undefined,
  now?: number,
): number {
  if (!Number.isFinite(atMs) || !prefs || prefs.quietEnabled !== true) return atMs;
  const start = parseHm(prefs.quietStart ?? DEFAULT_QUIET_START);
  const end = parseHm(prefs.quietEnd ?? DEFAULT_QUIET_END);
  if (!start || !end) return atMs;
  const startMin = start.hour * 60 + start.minute;
  const endMin = end.hour * 60 + end.minute;
  if (startMin === endMin) return atMs;

  const at = new Date(atMs);
  if (!Number.isFinite(at.getTime())) return atMs;
  const curMs = (at.getHours() * 60 + at.getMinutes()) * 60_000 + at.getSeconds() * 1000 + at.getMilliseconds();
  const startMs = startMin * 60_000;
  const endMs = endMin * 60_000;
  const overnight = startMin > endMin;
  const inQuiet = overnight ? curMs >= startMs || curMs < endMs : curMs >= startMs && curMs < endMs;
  if (!inQuiet) return atMs;

  const endDate = new Date(at.getFullYear(), at.getMonth(), at.getDate(), end.hour, end.minute, 0, 0);
  // Ночной интервал: вечер (>= start) переносится на следующее утро.
  if (overnight && curMs >= startMs) endDate.setDate(endDate.getDate() + 1);
  let shifted = endDate.getTime();
  if (!Number.isFinite(shifted)) return atMs;
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  // Не планируем в прошлое: если конец тихих часов уже прошёл — следующие сутки
  // на то же локальное время (шагаем по календарным дням, чтобы пережить DST).
  if (shifted <= nowMs) {
    const approxDays = Math.max(1, Math.floor((nowMs - shifted) / 86_400_000));
    endDate.setDate(endDate.getDate() + approxDays);
    shifted = endDate.getTime();
    while (shifted <= nowMs) {
      endDate.setDate(endDate.getDate() + 1);
      shifted = endDate.getTime();
    }
  }
  return shifted;
}

/**
 * Перенос из тихих часов на естественный конец интервала, но БЕЗ переноса
 * прошедших суток на будущее: если естественный конец уже прошёл (вчерашнее
 * сырое срабатывание), возвращается исходное время — вызывающий отбросит его
 * как прошедшее. Нужен для пересборки расписания: напоминание 07:00 в тихих
 * 22:00–08:00, пересобранное в 07:05, остаётся на 08:00, а вчерашнее 07:00
 * в 06:00 не «воскресает» на сегодняшние 08:00.
 */
export function quietShiftNoResurrect(atMs: number, prefs: QuietHoursPrefs | null | undefined, now: number): number {
  if (!Number.isFinite(atMs) || !prefs || prefs.quietEnabled !== true) return atMs;
  const start = parseHm(prefs.quietStart ?? DEFAULT_QUIET_START);
  const end = parseHm(prefs.quietEnd ?? DEFAULT_QUIET_END);
  if (!start || !end) return atMs;
  const startMin = start.hour * 60 + start.minute;
  const endMin = end.hour * 60 + end.minute;
  if (startMin === endMin) return atMs;
  const at = new Date(atMs);
  if (!Number.isFinite(at.getTime())) return atMs;
  const curMs = (at.getHours() * 60 + at.getMinutes()) * 60_000 + at.getSeconds() * 1000 + at.getMilliseconds();
  const startMs = startMin * 60_000;
  const endMs = endMin * 60_000;
  const overnight = startMin > endMin;
  const inQuiet = overnight ? curMs >= startMs || curMs < endMs : curMs >= startMs && curMs < endMs;
  if (!inQuiet) return atMs;
  const endDate = new Date(at.getFullYear(), at.getMonth(), at.getDate(), end.hour, end.minute, 0, 0);
  if (overnight && curMs >= startMs) endDate.setDate(endDate.getDate() + 1);
  const naturalEnd = endDate.getTime();
  if (!Number.isFinite(naturalEnd) || naturalEnd <= now) return atMs;
  return naturalEnd;
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/**
 * Перенос ежедневного слота (время суток, без даты): эталонный день —
 * понедельник 5 января 2026. Возвращает стенное время `HH:MM` после сдвига;
 * `shifted` — менялось ли время. Выключенные тихие часы → те же значения.
 */
export function shiftDailyTime(
  hour: number,
  minute: number,
  prefs: QuietHoursPrefs | null | undefined,
): { hour: number; minute: number; shifted: boolean } {
  const h = clampInt(hour, 0, 23, 0);
  const m = clampInt(minute, 0, 59, 0);
  if (!isQuietActive(prefs)) return { hour: h, minute: m, shifted: false };
  const ref = new Date(2026, 0, 5, h, m, 0, 0);
  const refMs = ref.getTime();
  if (!Number.isFinite(refMs)) return { hour: h, minute: m, shifted: false };
  const shiftedMs = shiftTimeOutOfQuietHours(refMs, prefs, refMs);
  if (shiftedMs === refMs) return { hour: h, minute: m, shifted: false };
  const d = new Date(shiftedMs);
  return { hour: d.getHours(), minute: d.getMinutes(), shifted: true };
}

/**
 * Перенос недельного слота (день недели Capacitor 1=Вс…7=Сб): эталонная неделя —
 * воскресенье 4 января 2026 (weekday 1). Возвращает день недели/время после
 * сдвига (например, Вс 23:30 → Пн 08:00 = weekday 2); `shifted` — менялось ли что-то.
 */
export function shiftWeeklySlot(
  weekday: number,
  hour: number,
  minute: number,
  prefs: QuietHoursPrefs | null | undefined,
): { weekday: number; hour: number; minute: number; shifted: boolean } {
  const wd = clampInt(weekday, 1, 7, 1);
  const h = clampInt(hour, 0, 23, 0);
  const m = clampInt(minute, 0, 59, 0);
  if (!isQuietActive(prefs)) return { weekday: wd, hour: h, minute: m, shifted: false };
  const ref = new Date(2026, 0, 4 + (wd - 1), h, m, 0, 0);
  const refMs = ref.getTime();
  if (!Number.isFinite(refMs)) return { weekday: wd, hour: h, minute: m, shifted: false };
  const shiftedMs = shiftTimeOutOfQuietHours(refMs, prefs, refMs);
  const shifted = shiftedMs !== refMs;
  const d = new Date(shiftedMs);
  return {
    weekday: d.getDay() + 1,
    hour: d.getHours(),
    minute: d.getMinutes(),
    shifted,
  };
}

/** Убрать повторы недельных слотов с одинаковым днём недели и временем (оставить первый). */
export function dedupeWeeklySlots<T extends { weekday: number; hour: number; minute: number }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of Array.isArray(items) ? items : []) {
    const key = `${item.weekday}|${item.hour}|${item.minute}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Локальный момент `YYYY-MM-DDTHH:MM:SS` (без UTC-сдвига) — формат `atISO` напоминаний. */
export function formatLocalIsoSeconds(d: Date): string {
  if (!d || !Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}:${pad(d.getSeconds())}`;
}
