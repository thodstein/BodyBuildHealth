/**
 * rotation-schedule.engine.ts — L-Pd3 «Ротации и гибкое расписание» (студия нагрузки →
 * раздел «Периодизация»).
 *
 * МОДЕЛЬ
 *  - Режим 'weekdays': каждый день программы (индекс 0..N-1) привязан к дню недели
 *    0..6, где 0 = понедельник … 6 = воскресенье (как UserSession.dayOfWeek,
 *    «0 = Monday»). `weekdays[dayIndex] = weekday`, пример [0, 2, 4] = Пн/Ср/Пт.
 *    Следующая тренировка — ближайшая календарная дата (>= fromIso) с одним из
 *    выбранных дней недели.
 *  - Режим 'rotation': дни программы идут по кругу A/B/C (индекс 0..N-1). После
 *    последней записи журнала берётся следующий индекс; пропущенная сессия не
 *    «застревает» — ротация просто продолжается со следующего индекса, а запись
 *    о пропуске (`status: 'missed'`) остаётся в истории.
 *
 * ИСТОРИЯ И ПЕРЕНОСЫ
 *  - `log` хранит записи `{ date, dayIndex, status?, movedFrom?, movedTo? }`.
 *  - Перенос НЕ удаляет исходную запись: оригинал остаётся в `log` с пометкой
 *    `movedTo`; новая запись встаёт на новую дату с `movedFrom` = исходная дата;
 *    `moved` хранит аудит переносов для списка истории в UI.
 *  - `resolveRotationState` считает следующую сессию по «действующим» записям:
 *    будущие даты (> today) и оригиналы переносов (`status: 'moved'` + `movedTo`)
 *    не двигают ротацию; перенесённая на сегодня сессия ещё предстоит.
 *  - Перенос в режиме 'weekdays' — разовая запись в истории (сетка дней недели не
 *    переписывается); в режиме 'rotation' перенесённая сессия всплывает следующей
 *    на новой дате.
 *
 * ХРАНИЛИЩЕ
 *  - Только этот модуль читает/пишет guarded localStorage `he_studio_rotation_v1`
 *    в форме `{ version: 1, mode, weekdays?, activeDayIndex?, log?, moved? }`.
 *  - Битый JSON/чужая форма/неизвестный режим → дефолтное расписание; функции
 *    никогда не бросают.
 */
import { isIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';

export const ROTATION_SCHEDULE_KEY = 'he_studio_rotation_v1';
export const ROTATION_SCHEDULE_VERSION = 1 as const;
export const ROTATION_MAX_LOG = 200;
export const ROTATION_MAX_MOVED = 100;
export const WEEKDAYS_PER_WEEK = 7;

/** Короткие подписи дней недели: 0 = Пн … 6 = Вс. */
export const WEEKDAY_LABELS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

/** Дефолтная сетка дней программы: Пн · Ср · Пт · Вт · Чт · Сб · Вс (0 = Пн). */
export const DEFAULT_WEEKDAYS: readonly number[] = [0, 2, 4, 1, 3, 5, 6];

export const DEFAULT_ROTATION_MODE: RotationMode = 'weekdays';

export type RotationMode = 'weekdays' | 'rotation';
export type RotationEntryStatus = 'done' | 'missed' | 'moved';

export interface RotationLogEntry {
  /** Календарная дата YYYY-MM-DD. */
  date: string;
  /** Индекс дня программы (0-based). */
  dayIndex: number;
  status?: RotationEntryStatus;
  /** Новая дата перенесённой сессии (у записи-оригинала, status 'moved'). */
  movedTo?: string;
  /** Исходная дата (у перенесённой записи, status 'moved'). */
  movedFrom?: string;
}

export interface MovedSessionRecord {
  id: string;
  /** Новая дата переноса. */
  date: string;
  dayIndex: number;
  /** Исходная дата. */
  movedFrom: string;
}

export interface RotationSchedule {
  version: 1;
  mode: RotationMode;
  /** Для mode 'weekdays': weekdays[dayIndex] = день недели 0..6 (0 = Пн). */
  weekdays?: number[];
  /** Для mode 'rotation': индекс следующего дня программы (0-based). */
  activeDayIndex?: number;
  log?: RotationLogEntry[];
  moved?: MovedSessionRecord[];
}

export interface RotationSessionRef {
  date: string;
  dayIndex: number;
}

export interface MoveSessionResult {
  /** Исходная запись остаётся в истории и помечена `movedTo`. */
  original: RotationLogEntry;
  /** Новая запись на перенесённой дате с `movedFrom` = исходная дата. */
  moved: RotationLogEntry;
  /** Запись аудита для `schedule.moved`. */
  movedRecord: MovedSessionRecord;
}

export interface RotationState {
  nextDayIndex: number;
  nextDate?: string;
  completedInCycle: number;
  history: RotationLogEntry[];
}

export interface ScheduleState {
  mode: RotationMode;
  nextDayIndex: number;
  nextDate: string | null;
  completedInCycle: number;
  history: RotationLogEntry[];
}

export interface RotationHistoryItem {
  kind: 'move' | 'skip';
  /** Дата события (для переноса — новая дата). */
  date: string;
  /** Для переноса — исходная дата. */
  fromDate?: string;
  dayIndex: number;
}

export interface SaveRotationScheduleResult {
  ok: boolean;
  schedule: RotationSchedule;
}

/* ───────────────────────── Базовые нормализации ───────────────────────── */

function normalizeTotalDays(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(31, Math.trunc(n));
}

function isWeekdayInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < WEEKDAYS_PER_WEEK;
}

/** Валидные дни недели из сырого массива (без дефолта; пусто — не задано). */
function validWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const item of raw) {
    if (out.length >= WEEKDAYS_PER_WEEK) break;
    if (isWeekdayInt(item)) out.push(item);
  }
  return out;
}

function sanitizeWeekdays(raw: unknown): number[] {
  const list = validWeekdays(raw);
  return list.length > 0 ? list : [...DEFAULT_WEEKDAYS];
}

export function defaultRotationSchedule(): RotationSchedule {
  return {
    version: ROTATION_SCHEDULE_VERSION,
    mode: DEFAULT_ROTATION_MODE,
    weekdays: [...DEFAULT_WEEKDAYS],
    activeDayIndex: 0,
    log: [],
    moved: [],
  };
}

/* ───────────────────────── Календарь ───────────────────────── */

/** День недели для ISO-даты: 0 = Пн … 6 = Вс; null — битая дата. */
export function weekdayOfIso(iso: string): number | null {
  if (!isIsoDate(iso)) return null;
  const parsed = parseLocalIsoDate(iso);
  if (!parsed) return null;
  return (parsed.getDay() + 6) % 7;
}

/* ───────────────────────── Санитизация хранилища ───────────────────────── */

function sanitizeLogEntry(raw: unknown): RotationLogEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const date = typeof rec.date === 'string' ? rec.date.slice(0, 10) : '';
  if (!isIsoDate(date)) return null;
  const dayRaw = Number(rec.dayIndex);
  if (!Number.isFinite(dayRaw) || dayRaw < 0) return null;
  const entry: RotationLogEntry = { date, dayIndex: Math.trunc(dayRaw) };
  if (rec.status === 'done' || rec.status === 'missed' || rec.status === 'moved') entry.status = rec.status;
  if (typeof rec.movedFrom === 'string' && isIsoDate(rec.movedFrom)) entry.movedFrom = rec.movedFrom;
  if (typeof rec.movedTo === 'string' && isIsoDate(rec.movedTo)) entry.movedTo = rec.movedTo;
  return entry;
}

function logEntryKey(entry: RotationLogEntry): string {
  return `${entry.date}|${entry.dayIndex}|${entry.status || 'done'}|${entry.movedFrom || ''}|${entry.movedTo || ''}`;
}

/** Журнал сессий: только валидные записи, без дублей, по дате, хвост ≤ ROTATION_MAX_LOG. */
export function sanitizeRotationLog(raw: unknown): RotationLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: RotationLogEntry[] = [];
  for (const item of raw) {
    const entry = sanitizeLogEntry(item);
    if (!entry) continue;
    const key = logEntryKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out.length > ROTATION_MAX_LOG ? out.slice(out.length - ROTATION_MAX_LOG) : out;
}

/** Аудит переносов: только валидные записи, уникальные id, ≤ ROTATION_MAX_MOVED. */
export function sanitizeMovedRecords(raw: unknown): MovedSessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const seenKeys = new Set<string>();
  const usedIds = new Set<string>();
  const out: MovedSessionRecord[] = [];
  for (const item of raw) {
    if (out.length >= ROTATION_MAX_MOVED) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const date = typeof rec.date === 'string' ? rec.date.slice(0, 10) : '';
    const movedFrom = typeof rec.movedFrom === 'string' ? rec.movedFrom.slice(0, 10) : '';
    if (!isIsoDate(date) || !isIsoDate(movedFrom)) continue;
    const dayRaw = Number(rec.dayIndex);
    if (!Number.isFinite(dayRaw) || dayRaw < 0) continue;
    const dayIndex = Math.trunc(dayRaw);
    const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
    let id = rawId || `mv_${movedFrom}_${date}_${dayIndex}`;
    const key = `${movedFrom}|${date}|${dayIndex}`;
    if (seenKeys.has(key)) continue;
    let n = 2;
    while (usedIds.has(id)) {
      id = `${rawId || `mv_${movedFrom}_${date}_${dayIndex}`}_${n}`;
      n += 1;
    }
    seenKeys.add(key);
    usedIds.add(id);
    out.push({ id, date, dayIndex, movedFrom });
  }
  return out;
}

/** Сырое значение (JSON.parse/объект) → безопасное расписание; неизвестный режим → дефолт. */
export function sanitizeRotationSchedule(raw: unknown): RotationSchedule {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultRotationSchedule();
  const rec = raw as Record<string, unknown>;
  const mode: RotationMode = rec.mode === 'rotation' || rec.mode === 'weekdays' ? rec.mode : DEFAULT_ROTATION_MODE;
  const activeRaw = Number(rec.activeDayIndex);
  const activeDayIndex = Number.isFinite(activeRaw) && activeRaw >= 0 ? Math.trunc(activeRaw) : 0;
  return {
    version: ROTATION_SCHEDULE_VERSION,
    mode,
    weekdays: sanitizeWeekdays(rec.weekdays),
    activeDayIndex,
    log: sanitizeRotationLog(rec.log),
    moved: sanitizeMovedRecords(rec.moved),
  };
}

/* ───────────────────────── localStorage (guarded) ───────────────────────── */

export function loadRotationSchedule(): RotationSchedule {
  try {
    if (typeof localStorage === 'undefined') return defaultRotationSchedule();
    const raw = localStorage.getItem(ROTATION_SCHEDULE_KEY);
    if (!raw) return defaultRotationSchedule();
    return sanitizeRotationSchedule(JSON.parse(raw));
  } catch {
    return defaultRotationSchedule();
  }
}

export function saveRotationSchedule(
  input: RotationSchedule | Partial<RotationSchedule> | null | undefined,
): SaveRotationScheduleResult {
  const schedule = sanitizeRotationSchedule(input);
  try {
    if (typeof localStorage === 'undefined') return { ok: false, schedule };
    const payload = JSON.stringify(schedule);
    localStorage.setItem(ROTATION_SCHEDULE_KEY, payload);
    // Read-back: приватный режим/квота могут молча проигнорировать запись.
    if (localStorage.getItem(ROTATION_SCHEDULE_KEY) !== payload) {
      return { ok: false, schedule: loadRotationSchedule() };
    }
    return { ok: true, schedule };
  } catch {
    return { ok: false, schedule: loadRotationSchedule() };
  }
}

/* ───────────────────────── Расписание по дням недели ───────────────────────── */

/**
 * Ближайшая запланированная дата (>= fromIso) для режима 'weekdays'.
 * `totalDays` (необязательно) ограничивает сетку первыми N днями программы:
 * дефолтная раскладка [0, 2, 4, …] для 2 дней даёт Пн/Ср, для 3 — Пн/Ср/Пт.
 * В режиме 'rotation' календарной сетки нет — следующая сессия возможна в fromIso.
 * Битая дата или пустой список дней недели → null.
 */
export function nextScheduledDate(
  fromIso: string,
  schedule: Pick<RotationSchedule, 'mode' | 'weekdays'> | null | undefined,
  totalDays?: number,
): string | null {
  if (!isIsoDate(fromIso)) return null;
  if (schedule && schedule.mode === 'rotation') return fromIso;
  const rawWeekdays = validWeekdays(schedule?.weekdays);
  const weekdays =
    typeof totalDays === 'number' && Number.isFinite(totalDays)
      ? rawWeekdays.slice(0, normalizeTotalDays(totalDays))
      : rawWeekdays;
  if (weekdays.length === 0) return null;
  const allowed = new Set(weekdays);
  for (let offset = 0; offset <= WEEKDAYS_PER_WEEK - 1; offset += 1) {
    const date = offset === 0 ? fromIso : shiftIsoDate(fromIso, offset);
    const wd = weekdayOfIso(date);
    if (wd != null && allowed.has(wd)) return date;
  }
  return null;
}

/* ───────────────────────── Ротация A/B/C ───────────────────────── */

/**
 * Следующий индекс ротации после последнего дня. Пропуск не «застревает»:
 * ротация просто продолжается со следующего индекса (история хранит пропуск).
 */
export function nextRotationDayIndex(lastDoneDayIndex: number | null | undefined, totalDays: number): number {
  const total = normalizeTotalDays(totalDays);
  const last =
    typeof lastDoneDayIndex === 'number' && Number.isFinite(lastDoneDayIndex) ? Math.trunc(lastDoneDayIndex) : -1;
  if (last < 0) return 0;
  return (last + 1) % total;
}

/** «Действующие» записи журнала: без будущих дат и без оригиналов/поглощённых переносов. */
function effectiveRotationEntries(history: RotationLogEntry[], todayIso: string): RotationLogEntry[] {
  return history.filter((entry) => {
    if (todayIso && entry.date > todayIso) return false;
    // Оригинал переноса или поглощённая moved-from запись (есть movedTo) не считается
    // выполненной в свою дату — иначе повторный перенос давал бы двойной счёт.
    if (entry.movedTo) return false;
    // Перенесённая на сегодня сессия ещё предстоит — не двигает ротацию до завтра.
    if (entry.status === 'moved' && entry.movedFrom && todayIso && entry.date === todayIso) return false;
    return true;
  });
}

export function resolveRotationState(
  log: RotationLogEntry[] | null | undefined,
  totalDays: number,
  todayIso: string,
): RotationState {
  const total = normalizeTotalDays(totalDays);
  const today = isIsoDate(todayIso) ? todayIso : '';
  const history = sanitizeRotationLog(log).filter((entry) => entry.dayIndex < total);
  const effective = effectiveRotationEntries(history, today);
  const last = effective.length > 0 ? effective[effective.length - 1] : null;
  const nextDayIndex = nextRotationDayIndex(last ? last.dayIndex : null, total);

  let completedInCycle = 0;
  let prevDayIndex = -1;
  for (const entry of effective) {
    // Новый круг: индекс пошёл на спад (или повторился) — счётчик цикла сбрасывается.
    if (completedInCycle > 0 && entry.dayIndex <= prevDayIndex) completedInCycle = 1;
    else completedInCycle += 1;
    prevDayIndex = entry.dayIndex;
  }

  let nextDate: string | undefined;
  if (today) {
    // Только «живой» перенос: moved-from без movedTo (поглощённые переносы не считаются).
    const pendingMove = history.find(
      (entry) => entry.date >= today && entry.dayIndex === nextDayIndex && !!entry.movedFrom && !entry.movedTo,
    );
    if (pendingMove) nextDate = pendingMove.date;
    else if (last && last.date >= today) nextDate = shiftIsoDate(last.date, 1);
    else nextDate = today;
  }

  return nextDate !== undefined
    ? { nextDayIndex, nextDate, completedInCycle, history }
    : { nextDayIndex, completedInCycle, history };
}

/**
 * Состояние расписания для UI: режим, следующий день/дата, счётчик цикла и история.
 * Для 'weekdays' дата — ближайший день недели из сетки, для 'rotation' — из журнала.
 */
export function resolveScheduleState(
  schedule: RotationSchedule | null | undefined,
  totalDays: number,
  todayIso: string,
): ScheduleState {
  const clean = sanitizeRotationSchedule(schedule);
  const total = normalizeTotalDays(totalDays);
  const today = isIsoDate(todayIso) ? todayIso : '';
  const rotation = resolveRotationState(clean.log, total, todayIso);

  if (clean.mode === 'rotation') {
    return {
      mode: 'rotation',
      nextDayIndex: rotation.nextDayIndex,
      nextDate: rotation.nextDate ?? null,
      completedInCycle: rotation.completedInCycle,
      history: rotation.history,
    };
  }

  // Старт поиска — сегодня; если сегодняшняя (или более поздняя) сессия уже
  // пропущена/перенесена, ищем со следующего дня, чтобы «Пропустить» сдвигал сессию.
  let startDate = today;
  if (today) {
    let maxConsumedDate = '';
    for (const entry of rotation.history) {
      const consumed = entry.status === 'missed' || (entry.status === 'moved' && !!entry.movedTo);
      if (consumed && entry.date > maxConsumedDate) maxConsumedDate = entry.date;
    }
    if (maxConsumedDate && maxConsumedDate >= startDate) startDate = shiftIsoDate(maxConsumedDate, 1);
  }
  let nextDate = today ? nextScheduledDate(startDate, clean, total) : null;
  let nextDayIndex = typeof clean.activeDayIndex === 'number' ? clean.activeDayIndex % total : 0;
  if (nextDate) {
    const wd = weekdayOfIso(nextDate);
    const weekdays = clean.weekdays ?? [];
    const idx = wd == null ? -1 : weekdays.findIndex((value) => value === wd);
    if (idx >= 0) nextDayIndex = idx % total;
  }
  // Запланированный перенос (дата >= сегодня, без movedTo) важнее сетки дней недели.
  const pendingMove = rotation.history.find(
    (entry) => !!entry.movedFrom && !entry.movedTo && (today ? entry.date >= today : true) && entry.dayIndex < total,
  );
  if (pendingMove) {
    nextDate = pendingMove.date;
    nextDayIndex = pendingMove.dayIndex % total;
  }

  let completedInCycle = 0;
  if (today) {
    const weekStart = mondayOfIso(today);
    const weekEnd = weekStart ? shiftIsoDate(weekStart, 6) : null;
    if (weekStart && weekEnd) {
      completedInCycle = effectiveRotationEntries(rotation.history, today).filter(
        (entry) => entry.date >= weekStart && entry.date <= weekEnd,
      ).length;
    }
  }

  return {
    mode: 'weekdays',
    nextDayIndex,
    nextDate,
    completedInCycle,
    history: rotation.history,
  };
}

/* ───────────────────────── Переносы и пропуски ───────────────────────── */

/**
 * Ориентир новой даты для пропущенной сессии: если дата в прошлом — сегодня,
 * иначе (сегодня/будущее) — следующий день. Битая дата → null.
 */
export function suggestReschedule(missedDate: string, todayIso: string): string | null {
  if (!isIsoDate(missedDate)) return null;
  const today = isIsoDate(todayIso) ? todayIso : missedDate;
  if (missedDate < today) return today;
  return shiftIsoDate(missedDate, 1);
}

/**
 * Перенести сессию на новую дату без потери истории: оригинал остаётся с
 * пометкой `movedTo`, новая запись получает `movedFrom`. Та же дата/битая дата → null.
 */
export function moveSession(
  session: RotationSessionRef | null | undefined,
  newDateIso: string,
): MoveSessionResult | null {
  if (!session || typeof session !== 'object') return null;
  if (!isIsoDate(session.date) || !isIsoDate(newDateIso)) return null;
  if (newDateIso === session.date) return null;
  const dayRaw = Number(session.dayIndex);
  if (!Number.isFinite(dayRaw) || dayRaw < 0) return null;
  const dayIndex = Math.trunc(dayRaw);
  return {
    original: { date: session.date, dayIndex, status: 'moved', movedTo: newDateIso },
    moved: { date: newDateIso, dayIndex, status: 'moved', movedFrom: session.date },
    movedRecord: {
      id: `mv_${session.date}_${newDateIso}_${dayIndex}`,
      date: newDateIso,
      dayIndex,
      movedFrom: session.date,
    },
  };
}

/**
 * Применить перенос к расписанию (новый объект; исходное расписание не мутируется).
 * Повторный перенос с даты, куда сессия уже была перенесена, «поглощает» прежнюю
 * moved-from запись (ставит ей movedTo = новая дата): она не всплывает как
 * pendingMove и не считается выполненной дважды.
 */
export function applySessionMove(
  schedule: RotationSchedule | null | undefined,
  session: RotationSessionRef | null | undefined,
  newDateIso: string,
): RotationSchedule | null {
  const clean = sanitizeRotationSchedule(schedule);
  const result = moveSession(session, newDateIso);
  if (!result) return null;
  const fromDate = result.moved.movedFrom;
  const dayIndex = result.moved.dayIndex;
  const prevLog = (clean.log ?? []).map((entry) =>
    entry.date === fromDate && entry.dayIndex === dayIndex && !!entry.movedFrom && !entry.movedTo
      ? { ...entry, movedTo: newDateIso }
      : entry,
  );
  return {
    ...clean,
    log: sanitizeRotationLog([...prevLog, result.original, result.moved]),
    moved: sanitizeMovedRecords([...(clean.moved ?? []), result.movedRecord]),
  };
}

/** Запись о пропуске сессии (ротация продолжается со следующего индекса). */
export function skipSession(session: RotationSessionRef | null | undefined): RotationLogEntry | null {
  if (!session || typeof session !== 'object') return null;
  if (!isIsoDate(session.date)) return null;
  const dayRaw = Number(session.dayIndex);
  if (!Number.isFinite(dayRaw) || dayRaw < 0) return null;
  return { date: session.date, dayIndex: Math.trunc(dayRaw), status: 'missed' };
}

/** Применить пропуск к расписанию; повторный пропуск той же сессии — no-op. */
export function applySessionSkip(
  schedule: RotationSchedule | null | undefined,
  session: RotationSessionRef | null | undefined,
): RotationSchedule {
  const clean = sanitizeRotationSchedule(schedule);
  const entry = skipSession(session);
  if (!entry) return clean;
  const exists = (clean.log ?? []).some(
    (item) => item.date === entry.date && item.dayIndex === entry.dayIndex && item.status === 'missed',
  );
  if (exists) return clean;
  return { ...clean, log: sanitizeRotationLog([...(clean.log ?? []), entry]) };
}

/** Последние `limit` переносов/пропусков для истории в карточке (свежие сверху). */
export function getRotationHistory(schedule: RotationSchedule | null | undefined, limit = 3): RotationHistoryItem[] {
  const clean = sanitizeRotationSchedule(schedule);
  const max = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : 3;
  const items: RotationHistoryItem[] = [];
  for (const move of clean.moved ?? []) {
    items.push({ kind: 'move', date: move.date, fromDate: move.movedFrom, dayIndex: move.dayIndex });
  }
  for (const entry of clean.log ?? []) {
    if (entry.status === 'missed') items.push({ kind: 'skip', date: entry.date, dayIndex: entry.dayIndex });
  }
  items.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    return a.dayIndex - b.dayIndex;
  });
  return items.slice(0, max);
}
