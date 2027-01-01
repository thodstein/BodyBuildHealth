/**
 * desktop-quick-capture-apply.ts — запись разобранного черновика Quick Capture
 * в те же хранилища, что читают экраны (единый источник истины, план 3.0 §6.3).
 *
 * Поддержаны виды:
 *  • weight   → `he_weight_log` (`WeightEntry[]`, upsert по сегодняшней дате, сортировка по дате);
 *  • bp       → `he_bp_diary` (`BPEntry[]`, новая запись + сортировка как sortEntriesByTimestamp);
 *  • sleep    → `he_sleep_diary` (`{ date, hours }`, upsert по дате; экран достраивает остальные поля);
 *  • water    → `he_water_log` (`{ date, amountMl }[]`, кап 10000 мл/день, 90 дней — как quick-water);
 *  • meal     → `nutrition_diary_v2` (`{ [date]: { meals: { [mealType]: DiaryMealItem[] } }, __version: 2 }` —
 *               канонический дневник питания экрана, см. diary-storage-v2.ts: addMealEntryV2/writeDiaryV2);
 *  • note     → `he_coach_notes` (`CoachNotesStore` через addCoachNote/writeCoachNotesChecked);
 *  • reminder → `he_coach_notes` (заметка со сроком `dueAt = сегодня`, время — глобальное noteTime);
 *  • workout  → `he_workout_log_v2` (`WorkoutSession` через `startSession`/`saveSessions`:
 *               `focus` = текст, 0 упражнений/подходов, канонические нулевые тоталы; живая
 *               сессия `he_workout_active_v1` не создаётся; undo — `saveSessions(снимок)`).
 *
 * Все записи — read-modify-write с безопасным JSON и read-back проверкой;
 * `undo()` возвращает ровно предыдущее сырое значение ключа (или удаляет ключ).
 */

import type { QuickCaptureParse } from './desktop-quick-capture';
import { localIsoDate } from './local-date';
import { generateEntryId, normalizeBpEntry, sortEntriesByTimestamp, type BPEntry } from './bp-hr-data';
import { WEIGHT_LOG_KEY } from '../engines/profile-store';
import {
  addCoachNote,
  COACH_NOTES_KEY,
  readCoachNotes,
  serializeCoachNotes,
  writeCoachNotesChecked,
} from '../engines/coach/coach-notes.engine';
import {
  getISOWeekNumber,
  loadSessions,
  saveSessions,
  startSession,
  type WorkoutSession,
} from '../engines/workout-logger.engine';

/** Ключи хранилищ, которые читают экраны (совпадают с их константами). */
export const QUICK_CAPTURE_STORAGE_KEYS = {
  weight: WEIGHT_LOG_KEY,
  bp: 'he_bp_diary',
  sleep: 'he_sleep_diary',
  water: 'he_water_log',
  meal: 'nutrition_diary_v2',
  note: COACH_NOTES_KEY,
  reminder: COACH_NOTES_KEY,
  workout: 'he_workout_log_v2',
} as const;

/** Ключ legacy-дневника питания v1: читаем как базу, если канонического v2 ещё нет. */
const LEGACY_NUTRITION_DIARY_KEY = 'nutrition_diary';

/** Лимиты дневника воды — те же, что в quick-water.ts и NutritionDiary.tsx. */
const WATER_DAY_CAP_ML = 10000;
const WATER_LOG_CAP_DAYS = 90;

export type QuickCaptureStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

export interface ApplyQuickCaptureDeps {
  now?: number;
  storage?: QuickCaptureStorage;
}

export type QuickCaptureApplyError = 'empty' | 'unknown' | 'invalid' | 'limit' | 'storage';

export type ApplyQuickCaptureResult =
  | {
      ok: true;
      kind: 'weight' | 'bp' | 'sleep' | 'water' | 'meal' | 'note' | 'workout' | 'reminder';
      summaryRu: string;
      summaryEn: string;
      undo: () => void;
    }
  | { ok: false; error: QuickCaptureApplyError };

function safeStorage(storage?: QuickCaptureStorage | null): QuickCaptureStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(storage: QuickCaptureStorage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function restoreKey(storage: QuickCaptureStorage, key: string, prevRaw: string | null): void {
  try {
    if (prevRaw === null) {
      if (typeof storage.removeItem === 'function') storage.removeItem(key);
      else storage.setItem(key, '');
    } else {
      storage.setItem(key, prevRaw);
    }
  } catch {
    /* undo — best-effort: хранилище недоступно */
  }
}

/**
 * Пишет сырое значение с read-back проверкой. При сбое возвращает ключ к
 * прежнему значению и сообщает false — вызывающий не показывает ложный успех.
 */
function commitRaw(storage: QuickCaptureStorage, key: string, prevRaw: string | null, nextRaw: string): boolean {
  try {
    storage.setItem(key, nextRaw);
    if (storage.getItem(key) !== nextRaw) throw new Error('read-back mismatch');
    return true;
  } catch {
    restoreKey(storage, key, prevRaw);
    return false;
  }
}

function parseObjectArray(raw: string | null): Record<string, unknown>[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
  } catch {
    return [];
  }
}

function hhmm(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function ruNumber(value: number): string {
  return String(value).replace('.', ',');
}

function snippet(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function fail(error: QuickCaptureApplyError): ApplyQuickCaptureResult {
  return { ok: false, error };
}

function applyWeight(payload: { kg: number }, storage: QuickCaptureStorage, today: string): ApplyQuickCaptureResult {
  const key = QUICK_CAPTURE_STORAGE_KEYS.weight;
  const prevRaw = readRaw(storage, key);
  const byDate = new Map<string, Record<string, unknown>>();
  for (const row of parseObjectArray(prevRaw)) {
    if (typeof row.date !== 'string' || !row.date) continue;
    byDate.set(row.date, row);
  }
  const existing = byDate.get(today) ?? {};
  byDate.set(today, { ...existing, date: today, weight: payload.kg });
  const next = [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!commitRaw(storage, key, prevRaw, JSON.stringify(next))) return fail('storage');
  return {
    ok: true,
    kind: 'weight',
    summaryRu: `Вес ${ruNumber(payload.kg)} кг записан за сегодня`,
    summaryEn: `Weight ${payload.kg} kg saved for today`,
    undo: () => restoreKey(storage, key, prevRaw),
  };
}

function applyBp(
  payload: { systolic: number; diastolic: number; pulse: number | null },
  storage: QuickCaptureStorage,
  today: string,
  now: number,
): ApplyQuickCaptureResult {
  const key = QUICK_CAPTURE_STORAGE_KEYS.bp;
  const prevRaw = readRaw(storage, key);
  const existing = parseObjectArray(prevRaw).map((row) => normalizeBpEntry(row as Partial<BPEntry>));
  // Пульс не вводили → hr = 0, как в нормализации импорта АД (BPEntry.hr обязателен).
  const entry = normalizeBpEntry({
    id: generateEntryId(),
    date: today,
    timestamp: now,
    systolic: payload.systolic,
    diastolic: payload.diastolic,
    hr: payload.pulse ?? 0,
  });
  const next = sortEntriesByTimestamp([...existing, entry]);
  if (!commitRaw(storage, key, prevRaw, JSON.stringify(next))) return fail('storage');
  const pulsePartRu = payload.pulse === null ? '' : `, пульс ${payload.pulse}`;
  const pulsePartEn = payload.pulse === null ? '' : `, pulse ${payload.pulse}`;
  return {
    ok: true,
    kind: 'bp',
    summaryRu: `Давление ${payload.systolic}/${payload.diastolic}${pulsePartRu} записано`,
    summaryEn: `Blood pressure ${payload.systolic}/${payload.diastolic}${pulsePartEn} saved`,
    undo: () => restoreKey(storage, key, prevRaw),
  };
}

function applySleep(payload: { hours: number }, storage: QuickCaptureStorage, today: string): ApplyQuickCaptureResult {
  const key = QUICK_CAPTURE_STORAGE_KEYS.sleep;
  const prevRaw = readRaw(storage, key);
  const rows = parseObjectArray(prevRaw).filter((row) => typeof row.date === 'string');
  const existing = rows.find((row) => row.date === today);
  // Остальные поля (quality/bedtime/...) экран достраивает своим blankEntry при чтении,
  // поэтому в хранилище пишем только реально введённые часы.
  const merged = existing ? { ...existing, hours: payload.hours } : { date: today, hours: payload.hours };
  const next = [...rows.filter((row) => row.date !== today), merged].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)),
  );
  if (!commitRaw(storage, key, prevRaw, JSON.stringify(next))) return fail('storage');
  return {
    ok: true,
    kind: 'sleep',
    summaryRu: `Сон ${ruNumber(payload.hours)} ч записан`,
    summaryEn: `Sleep ${payload.hours} h saved`,
    undo: () => restoreKey(storage, key, prevRaw),
  };
}

function notifyWaterUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('he-water-updated'));
    }
  } catch {
    /* событие — только для живого UI */
  }
}

function applyWater(payload: { ml: number }, storage: QuickCaptureStorage, today: string): ApplyQuickCaptureResult {
  const key = QUICK_CAPTURE_STORAGE_KEYS.water;
  const prevRaw = readRaw(storage, key);
  let entries: Record<string, unknown>[] = [];
  if (prevRaw) {
    try {
      const parsed = JSON.parse(prevRaw) as unknown;
      if (Array.isArray(parsed)) {
        entries = parsed.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
      } else if (parsed && typeof parsed === 'object' && typeof (parsed as { date?: unknown }).date === 'string') {
        entries = [parsed as Record<string, unknown>];
      }
    } catch {
      entries = [];
    }
  }
  const idx = entries.findIndex((entry) => entry.date === today);
  const current = idx >= 0 ? Math.max(0, Math.round(Number(entries[idx].amountMl) || 0)) : 0;
  const total =
    idx >= 0
      ? Math.max(current, Math.min(WATER_DAY_CAP_ML, current + payload.ml))
      : Math.min(WATER_DAY_CAP_ML, payload.ml);
  const added = Math.max(0, total - current);
  if (added <= 0) return fail('invalid');
  const next =
    idx >= 0
      ? entries.map((entry, i) => (i === idx ? { ...entry, date: today, amountMl: total } : entry))
      : [...entries, { date: today, amountMl: total }];
  const nextRaw = JSON.stringify(next.slice(-WATER_LOG_CAP_DAYS));
  if (!commitRaw(storage, key, prevRaw, nextRaw)) return fail('storage');
  notifyWaterUpdated();
  return {
    ok: true,
    kind: 'water',
    summaryRu: `Вода ${added} мл записана (сегодня ${total} мл)`,
    summaryEn: `Water ${added} ml saved (today ${total} ml)`,
    undo: () => restoreKey(storage, key, prevRaw),
  };
}

/**
 * Приём пищи по времени суток — та же карта, что `mealForNow` в
 * `NutritionScreen_parts/diary/hooks/useDiaryMealTypes.ts` (5–11 завтрак,
 * 11–16 обед, 16–22 ужин, иначе перекус). Дублируется локально, чтобы core не
 * импортировал UI-хук с React.
 */
function mealForNow(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return 'Завтрак';
  if (hour >= 11 && hour < 16) return 'Обед';
  if (hour >= 16 && hour < 22) return 'Ужин';
  return 'Перекус';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function notifyDiaryUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('he-diary-updated'));
    }
  } catch {
    /* событие — только для живого UI */
  }
}

function applyMeal(
  payload: {
    kcal: number | null;
    protein: number | null;
    fat: number | null;
    carbs: number | null;
    name: string;
  },
  storage: QuickCaptureStorage,
  today: string,
  time: string,
  date: Date,
): ApplyQuickCaptureResult {
  const key = QUICK_CAPTURE_STORAGE_KEYS.meal;
  const prevRaw = readRaw(storage, key);
  // База — канонический nutrition_diary_v2; если его ещё нет, подхватываем
  // legacy-день v1 (nutrition_diary), иначе первая же запись перекрыла бы миграцию.
  let base: Record<string, unknown> = {};
  if (prevRaw) {
    try {
      const parsed = JSON.parse(prevRaw) as unknown;
      if (isPlainObject(parsed)) {
        const { __version: _version, ...rest } = parsed;
        base = rest;
      }
    } catch {
      base = {};
    }
  } else {
    const legacyRaw = readRaw(storage, LEGACY_NUTRITION_DIARY_KEY);
    if (legacyRaw) {
      try {
        const parsed = JSON.parse(legacyRaw) as unknown;
        if (isPlainObject(parsed)) base = parsed;
      } catch {
        base = {};
      }
    }
  }

  const mealType = mealForNow(date);
  const existingDay = isPlainObject(base[today]) ? (base[today] as Record<string, unknown>) : {};
  const existingMeals = isPlainObject(existingDay.meals) ? (existingDay.meals as Record<string, unknown>) : {};
  const existingItems = Array.isArray(existingMeals[mealType]) ? (existingMeals[mealType] as unknown[]) : [];
  const kcal = payload.kcal ?? 0;
  const protein = payload.protein ?? 0;
  const fat = payload.fat ?? 0;
  const carbs = payload.carbs ?? 0;
  const fallbackName = payload.kcal !== null ? `Быстрые макросы (${payload.kcal} ккал)` : 'Быстрые макросы';
  // Форма DiaryMealItem (diary-storage.ts) + штамп как у quick-макросов в NutritionDiary:
  // qty 100, category quick_macros, time HH:MM, source manual.
  const item = {
    name: payload.name || fallbackName,
    qty: 100,
    kcal,
    p: protein,
    f: fat,
    c: carbs,
    category: 'quick_macros',
    time,
    source: 'manual',
  };
  const nextDay = {
    ...existingDay,
    meals: { ...existingMeals, [mealType]: [...existingItems, item] },
  };
  const nextData = { ...base, [today]: nextDay, __version: 2 };
  if (!commitRaw(storage, key, prevRaw, JSON.stringify(nextData))) return fail('storage');
  notifyDiaryUpdated();
  const ruParts: string[] = [];
  const enParts: string[] = [];
  if (payload.kcal !== null) {
    ruParts.push(`${payload.kcal} ккал`);
    enParts.push(`${payload.kcal} kcal`);
  }
  if (payload.protein !== null) {
    ruParts.push(`Б ${ruNumber(payload.protein)} г`);
    enParts.push(`P ${payload.protein} g`);
  }
  if (payload.fat !== null) {
    ruParts.push(`Ж ${ruNumber(payload.fat)} г`);
    enParts.push(`F ${payload.fat} g`);
  }
  if (payload.carbs !== null) {
    ruParts.push(`У ${ruNumber(payload.carbs)} г`);
    enParts.push(`C ${payload.carbs} g`);
  }
  const nameRu = payload.name ? `«${snippet(payload.name, 40)}» ` : '';
  const nameEn = payload.name ? `"${snippet(payload.name, 40)}" ` : '';
  return {
    ok: true,
    kind: 'meal',
    summaryRu: `Приём пищи ${nameRu}записан: ${ruParts.join(' · ')}`,
    summaryEn: `Meal ${nameEn}saved: ${enParts.join(' · ')}`,
    undo: () => restoreKey(storage, key, prevRaw),
  };
}

function splitNote(text: string): { title: string; body: string } {
  // Первая строка — заголовок; длинный однострочный текст целиком остаётся в теле.
  const title = text.slice(0, 120);
  const body = text.length > 120 ? text : '';
  return { title, body };
}

function applyNoteText(
  kind: 'note' | 'reminder',
  text: string,
  storage: QuickCaptureStorage,
  today: string,
  now: number,
): ApplyQuickCaptureResult {
  const key = COACH_NOTES_KEY;
  const prevRaw = readRaw(storage, key);
  const store = readCoachNotes(storage);
  const { title, body } = splitNote(text);
  const input = kind === 'reminder' ? { title, body, dueAt: today } : { title, body };
  const res = addCoachNote(store, input, { now: new Date(now).toISOString() });
  if (res.error === 'limit') return fail('limit');
  if (res.error === 'empty' || !res.note) return fail('invalid');
  const expectedRaw = serializeCoachNotes(res.store);
  const written = writeCoachNotesChecked(storage, res.store);
  if (!written || readRaw(storage, key) !== expectedRaw) {
    restoreKey(storage, key, prevRaw);
    return fail('storage');
  }
  const short = snippet(text, 60);
  const undo = () => restoreKey(storage, key, prevRaw);
  if (kind === 'reminder') {
    return {
      ok: true,
      kind: 'reminder',
      summaryRu: `Напоминание создано на сегодня: «${short}»`,
      summaryEn: `Reminder created for today: "${short}"`,
      undo,
    };
  }
  return {
    ok: true,
    kind: 'note',
    summaryRu: `Заметка сохранена: «${short}»`,
    summaryEn: `Note saved: "${short}"`,
    undo,
  };
}

function uniqueWorkoutSessionId(base: string, sessions: WorkoutSession[]): string {
  const used = new Set(sessions.map((session) => session.sessionId));
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

function notifyWorkoutUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('he-workout-finished'));
    }
  } catch {
    /* событие — только для живого UI */
  }
}

/**
 * Тренировка без подходов: сессия создаётся каноническим `startSession` (focus = текст,
 * exercises = [], тоталы = 0) и кладётся в журнал через `saveSessions`. Живой ключ
 * `he_workout_active_v1` не пишется: свободный текст — запись в дневник, а не старт
 * тренировки в плеере. Движок журнала читает/пишет глобальный `localStorage`.
 */
function applyWorkout(payload: { text: string }, now: number, today: string, time: string): ApplyQuickCaptureResult {
  const text = (typeof payload.text === 'string' ? payload.text : '').trim().slice(0, 500);
  if (!text) return fail('invalid');
  const prevSessions = loadSessions();
  const base = startSession(text, getISOWeekNumber(today));
  const session: WorkoutSession = {
    ...base,
    sessionId: uniqueWorkoutSessionId(`sess_${now}`, prevSessions),
    date: today,
    startTime: time,
    focus: text,
  };
  // Новая сессия — первой в своей дате: `loadSessions` сортирует только по дате
  // (стабильно), поэтому иначе `getLastSession()` показал бы более раннюю запись дня.
  const wrote = saveSessions([session, ...prevSessions]);
  const saved = wrote && loadSessions().some((item) => item.sessionId === session.sessionId);
  if (!saved) {
    try {
      saveSessions(prevSessions);
    } catch {
      /* восстановление — best-effort */
    }
    return fail('storage');
  }
  notifyWorkoutUpdated();
  const short = snippet(text, 60);
  return {
    ok: true,
    kind: 'workout',
    summaryRu: `Тренировка: ${short}`,
    summaryEn: `Workout: ${short}`,
    undo: () => {
      try {
        saveSessions(prevSessions);
      } catch {
        /* undo — best-effort */
      }
      notifyWorkoutUpdated();
    },
  };
}

/**
 * Применяет разобранный Quick Capture к хранилищам экранов.
 * `undo()` возвращает предыдущее сырое значение затронутого ключа.
 */
export function applyQuickCapture(parse: QuickCaptureParse, deps: ApplyQuickCaptureDeps = {}): ApplyQuickCaptureResult {
  if (!parse || typeof parse !== 'object' || !parse.ok) {
    const code = parse?.error;
    return fail(code === 'empty' || code === 'unknown' || code === 'invalid' ? code : 'invalid');
  }
  const payload = parse.payload;
  if (!payload) return fail('invalid');
  const storage = safeStorage(deps.storage);
  if (!storage) return fail('storage');
  const now = typeof deps.now === 'number' && Number.isFinite(deps.now) ? deps.now : Date.now();
  const date = new Date(now);
  const today = localIsoDate(date);
  const time = hhmm(date);

  switch (payload.kind) {
    case 'weight':
      return applyWeight(payload, storage, today);
    case 'bp':
      return applyBp(payload, storage, today, now);
    case 'sleep':
      return applySleep(payload, storage, today);
    case 'water':
      return applyWater(payload, storage, today);
    case 'meal':
      return applyMeal(payload, storage, today, time, date);
    case 'note':
      return applyNoteText('note', payload.text, storage, today, now);
    case 'reminder':
      return applyNoteText('reminder', payload.text, storage, today, now);
    case 'workout':
      return applyWorkout(payload, now, today, time);
    default:
      // Все 8 видов разобраны выше; сюда попадает только битый payload извне.
      return fail('invalid');
  }
}
