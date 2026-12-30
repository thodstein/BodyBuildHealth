/**
 * studio-reminders.engine.ts — R13 «Напоминания и тихие часы» для студий.
 *
 * Чистый детерминированный движок (без React/UI):
 *  - префы в localStorage `he_studio_reminders_v1`: недельный чек-ин, тренировка
 *    (дни недели 0=Пн…6=Вс), отдых (дни без тренировки), пересдача анализов
 *    (дата/время/подпись) и флаг `quietAware`; загрузка санитизирует битый JSON;
 *  - запись префов подтверждается обратным чтением (`saveStudioReminderPrefsChecked`);
 *  - `buildStudioReminderPlan` — расписание ближайших вхождений: чек-ин 4 раза,
 *    тренировка 4 недели × выбранные дни (≤28), отдых 7 раз, пересдача анализов 1 раз.
 *    Прошедшие/битые даты пропускаются, порядок стабилен (atMs, затем id);
 *  - тихие часы (`shiftTimeOutOfQuietHours` из core/notifications): если
 *    `prefs.quietAware && quietPrefs.quietEnabled`, срабатывание переносится на
 *    конец окна; флаг `shifted` показывает факт переноса;
 *  - локальные уведомления — через `scheduleLocalNotificationAt`/`cancelLocalNotification`
 *    (APK/desktop; в web возвращают false — движок честно отдаёт scheduled=0);
 *  - id: `STUDIO_REMINDER_ID_BASE + kindIndex*100 + slot` (диапазон 770000+,
 *    не пересекается с 41000–43000, 42000, 640000, 650000, 660000, 690000,
 *    730000, 760000–764999, 780000+).
 *
 * Напоминания — помощник, не медицинская рекомендация.
 *
 * @module studio-reminders-engine
 */
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import { shiftTimeOutOfQuietHours, type QuietHoursPrefs } from '../../core/notifications';
import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../core/native-bridge';

export const STUDIO_REMINDERS_KEY = 'he_studio_reminders_v1';
export const STUDIO_REMINDER_IDS_KEY = 'he_studio_reminder_ids_v1';
export const STUDIO_REMINDER_ID_BASE = 770_000;
export const STUDIO_REMINDER_ID_STRIDE = 100;

/** Короткие подписи дней недели: 0 = Пн … 6 = Вс (как UserSession.dayOfWeek). */
export const STUDIO_WEEKDAY_LABELS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export const STUDIO_WEEKLY_CHECKIN_DEFAULT_TIME = '10:00';
export const STUDIO_TRAINING_DEFAULT_TIME = '18:00';
export const STUDIO_REST_DEFAULT_TIME = '10:00';
export const STUDIO_LAB_RETEST_DEFAULT_TIME = '09:00';
export const STUDIO_LAB_RETEST_LABEL_MAX = 120;

const WEEKLY_CHECKIN_COUNT = 4;
const TRAINING_WEEKS = 4;
const REST_COUNT = 7;
/** 7 недель + запас: даже при 6 тренировочных днях (1 день отдыха в неделю) наберём 7 вхождений. */
const REST_SCAN_DAYS = 50;

export type StudioReminderKind = 'weekly_checkin' | 'training' | 'rest' | 'lab_retest';

export interface StudioWeeklyCheckinPrefs {
  enabled: boolean;
  /** День недели: 0 = Пн … 6 = Вс. */
  weekday: number;
  /** Локальное время `HH:MM`. */
  time: string;
}

export interface StudioTrainingPrefs {
  enabled: boolean;
  /** Дни недели тренировок: 0 = Пн … 6 = Вс, уникальные, по возрастанию. */
  days: number[];
  /** Локальное время `HH:MM`. */
  time: string;
}

export interface StudioRestPrefs {
  enabled: boolean;
  /** Локальное время `HH:MM`. */
  time: string;
}

export interface StudioLabRetestPrefs {
  enabled: boolean;
  /** Дата `YYYY-MM-DD` или `''`. */
  date: string;
  /** Локальное время `HH:MM`. */
  time: string;
  /** Что пересдать (подпись в уведомлении). */
  label: string;
}

export interface StudioReminderPrefs {
  version: 1;
  weeklyCheckin: StudioWeeklyCheckinPrefs;
  training: StudioTrainingPrefs;
  rest: StudioRestPrefs;
  labRetest: StudioLabRetestPrefs;
  /** Учитывать тихие часы из core/notifications (дефолт true). */
  quietAware: boolean;
}

export interface StudioReminderPlanEntry {
  id: number;
  kind: StudioReminderKind;
  title: string;
  body: string;
  atMs: number;
  /** Время перенесено из тихих часов на конец окна. */
  shifted: boolean;
}

export interface StudioReminderBuildOpts {
  now?: Date;
  quietPrefs?: QuietHoursPrefs | null;
}

export interface StudioReminderSyncResult {
  /** Сколько уведомлений реально поставлено (schedule вернул true). */
  scheduled: number;
  cancelled: number;
  /** Сколько из запланированных перенесено из тихих часов. */
  shifted: number;
  ok: boolean;
}

export interface StudioReminderCancelResult {
  cancelled: number;
}

const HHMM_RE = /^(\d{1,2}):(\d{2})$/;

function parseStudioTime(value: unknown): { hour: number; minute: number } | null {
  if (typeof value !== 'string') return null;
  const m = HHMM_RE.exec(value.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function formatHm(hm: { hour: number; minute: number }): string {
  return `${String(hm.hour).padStart(2, '0')}:${String(hm.minute).padStart(2, '0')}`;
}

/** `HH:MM` из ввода/хранилища (допускает `H:MM` → `HH:MM`); битое → fallback. */
export function normalizeStudioReminderTime(value: unknown, fallback: string): string {
  const parsed = parseStudioTime(value);
  return parsed ? formatHm(parsed) : fallback;
}

function sanitizeWeekday(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6 ? value : fallback;
}

function sanitizeTrainingDays(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const set = new Set<number>();
  for (const item of value) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6) set.add(item);
  }
  return [...set].sort((a, b) => a - b);
}

function sanitizeIsoDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return isIsoDate(trimmed) ? trimmed : '';
}

function sanitizeLabel(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, STUDIO_LAB_RETEST_LABEL_MAX);
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

export function defaultStudioReminderPrefs(): StudioReminderPrefs {
  return {
    version: 1,
    weeklyCheckin: { enabled: false, weekday: 6, time: STUDIO_WEEKLY_CHECKIN_DEFAULT_TIME },
    training: { enabled: false, days: [], time: STUDIO_TRAINING_DEFAULT_TIME },
    rest: { enabled: false, time: STUDIO_REST_DEFAULT_TIME },
    labRetest: { enabled: false, date: '', time: STUDIO_LAB_RETEST_DEFAULT_TIME, label: '' },
    quietAware: true,
  };
}

/** Санитизация префов: битые поля → дефолт; дни недели 0..6 уникальные, время `HH:MM`, дата ISO или `''`. */
export function sanitizeStudioReminderPrefs(raw: unknown): StudioReminderPrefs {
  const base = defaultStudioReminderPrefs();
  const r = asRecord(raw);
  if (!r) return base;
  const wc = asRecord(r.weeklyCheckin);
  const tr = asRecord(r.training);
  const re = asRecord(r.rest);
  const lr = asRecord(r.labRetest);
  return {
    version: 1,
    weeklyCheckin: {
      enabled: wc?.enabled === true,
      weekday: sanitizeWeekday(wc?.weekday, base.weeklyCheckin.weekday),
      time: normalizeStudioReminderTime(wc?.time, base.weeklyCheckin.time),
    },
    training: {
      enabled: tr?.enabled === true,
      days: sanitizeTrainingDays(tr?.days),
      time: normalizeStudioReminderTime(tr?.time, base.training.time),
    },
    rest: {
      enabled: re?.enabled === true,
      time: normalizeStudioReminderTime(re?.time, base.rest.time),
    },
    labRetest: {
      enabled: lr?.enabled === true,
      date: sanitizeIsoDate(lr?.date),
      time: normalizeStudioReminderTime(lr?.time, base.labRetest.time),
      label: sanitizeLabel(lr?.label),
    },
    quietAware: r.quietAware !== false,
  };
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSetChecked(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return false;
    localStorage.setItem(key, value);
    if (typeof localStorage.getItem === 'function' && localStorage.getItem(key) !== value) return false;
    return true;
  } catch {
    return false;
  }
}

function storageRemove(key: string): void {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.removeItem !== 'function') return;
    localStorage.removeItem(key);
  } catch {
    /* квота / приватный режим — молча */
  }
}

export function loadStudioReminderPrefs(): StudioReminderPrefs {
  const raw = storageGet(STUDIO_REMINDERS_KEY);
  if (!raw) return defaultStudioReminderPrefs();
  try {
    return sanitizeStudioReminderPrefs(JSON.parse(raw));
  } catch {
    return defaultStudioReminderPrefs();
  }
}

/**
 * Запись префов с подтверждением обратным чтением.
 * false — хранилище недоступно / квота / прочитанное значение не совпало.
 */
export function saveStudioReminderPrefsChecked(prefs: StudioReminderPrefs): boolean {
  const clean = sanitizeStudioReminderPrefs(prefs);
  return storageSetChecked(STUDIO_REMINDERS_KEY, JSON.stringify(clean));
}

/** Есть ли хоть одна включённая группа напоминаний. */
export function hasEnabledStudioReminders(prefsInput: StudioReminderPrefs): boolean {
  const prefs = sanitizeStudioReminderPrefs(prefsInput);
  return prefs.weeklyCheckin.enabled || prefs.training.enabled || prefs.rest.enabled || prefs.labRetest.enabled;
}

function loadStoredReminderIds(): number[] {
  const raw = storageGet(STUDIO_REMINDER_IDS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: number[] = [];
    for (const value of parsed) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
      const id = Math.trunc(value);
      if (!out.includes(id)) out.push(id);
    }
    return out;
  } catch {
    return [];
  }
}

function saveStoredReminderIds(ids: number[]): void {
  storageSetChecked(STUDIO_REMINDER_IDS_KEY, JSON.stringify(ids));
}

function localDateTimeMs(dateIso: string, hour: number, minute: number): number | null {
  if (!isIsoDate(dateIso)) return null;
  const d = parseLocalIsoDate(dateIso);
  if (!d) return null;
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute, 0, 0).getTime();
  return Number.isFinite(t) ? t : null;
}

function weekdayOfDate(date: Date): number {
  return (date.getDay() + 6) % 7; // 0 = Пн … 6 = Вс
}

interface ReminderDraft {
  id: number;
  kind: StudioReminderKind;
  title: string;
  body: string;
  baseMs: number;
}

/**
 * Проверка пользовательских префов перед планированием (текст ошибки или null).
 * Времена санитизируются; проверяются только смысловые пропуски: тренировка без
 * дней и пересдача анализов без валидной будущей даты/времени.
 */
export function validateStudioReminderPrefs(prefsInput: StudioReminderPrefs, now: Date = new Date()): string | null {
  const prefs = sanitizeStudioReminderPrefs(prefsInput);
  const nowDate = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  if (prefs.training.enabled && prefs.training.days.length === 0) {
    return 'Выберите хотя бы один день тренировки';
  }
  if (prefs.labRetest.enabled) {
    if (!isIsoDate(prefs.labRetest.date)) return 'Укажите дату пересдачи анализов';
    const hm = parseStudioTime(prefs.labRetest.time);
    const atMs = hm ? localDateTimeMs(prefs.labRetest.date, hm.hour, hm.minute) : null;
    if (atMs == null || atMs <= nowDate.getTime()) {
      return 'Дата и время пересдачи уже прошли — выберите будущие';
    }
  }
  return null;
}

/**
 * План локальных напоминаний от `opts.now` (по умолчанию — сейчас).
 * Прошедшие/битые даты пропускаются; порядок детерминирован: по atMs, затем по id.
 */
export function buildStudioReminderPlan(
  prefsInput: StudioReminderPrefs,
  opts?: StudioReminderBuildOpts,
): StudioReminderPlanEntry[] {
  const prefs = sanitizeStudioReminderPrefs(prefsInput);
  const nowDate = opts?.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : new Date();
  const nowMs = nowDate.getTime();
  const quietPrefs = opts?.quietPrefs ?? null;
  const applyQuiet = prefs.quietAware && !!quietPrefs && quietPrefs.quietEnabled === true;
  const todayIso = localIsoDate(nowDate);
  const monday = mondayOfIso(todayIso) ?? todayIso;
  const drafts: ReminderDraft[] = [];

  // Недельный чек-ин: ближайшие 4 вхождения (только будущие).
  if (prefs.weeklyCheckin.enabled) {
    const hm = parseStudioTime(prefs.weeklyCheckin.time) ?? { hour: 10, minute: 0 };
    let count = 0;
    for (let w = 0; w < WEEKLY_CHECKIN_COUNT + 1 && count < WEEKLY_CHECKIN_COUNT; w += 1) {
      const dateIso = shiftIsoDate(monday, w * 7 + prefs.weeklyCheckin.weekday);
      const baseMs = localDateTimeMs(dateIso, hm.hour, hm.minute);
      if (baseMs == null || baseMs <= nowMs) continue;
      drafts.push({
        id: STUDIO_REMINDER_ID_BASE + 0 * STUDIO_REMINDER_ID_STRIDE + count,
        kind: 'weekly_checkin',
        title: 'Недельный чек-ин',
        body: 'Взвесьтесь и обновите чек-ин в студии „Восстановление“',
        baseMs,
      });
      count += 1;
    }
  }

  // Тренировка: 4 недели × выбранные дни (слот id стабилен: w*days + d).
  if (prefs.training.enabled && prefs.training.days.length > 0) {
    const hm = parseStudioTime(prefs.training.time) ?? { hour: 18, minute: 0 };
    const days = prefs.training.days;
    for (let w = 0; w < TRAINING_WEEKS; w += 1) {
      for (let d = 0; d < days.length; d += 1) {
        const dateIso = shiftIsoDate(monday, w * 7 + days[d]);
        const baseMs = localDateTimeMs(dateIso, hm.hour, hm.minute);
        if (baseMs == null || baseMs <= nowMs) continue;
        drafts.push({
          id: STUDIO_REMINDER_ID_BASE + 1 * STUDIO_REMINDER_ID_STRIDE + w * days.length + d,
          kind: 'training',
          title: 'Тренировка',
          body: 'Тренировочный день по плану — откройте студию „Нагрузка“',
          baseMs,
        });
      }
    }
  }

  // Отдых: дни, не входящие в training.days (или все дни, если тренировки не выбраны).
  if (prefs.rest.enabled) {
    const hm = parseStudioTime(prefs.rest.time) ?? { hour: 10, minute: 0 };
    const trainingSet = new Set(prefs.training.days);
    let count = 0;
    for (let offset = 0; offset < REST_SCAN_DAYS && count < REST_COUNT; offset += 1) {
      const dayDate = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + offset);
      const wd = weekdayOfDate(dayDate);
      if (trainingSet.size > 0 && trainingSet.has(wd)) continue;
      const dateIso = localIsoDate(dayDate);
      const baseMs = localDateTimeMs(dateIso, hm.hour, hm.minute);
      if (baseMs == null || baseMs <= nowMs) continue;
      drafts.push({
        id: STUDIO_REMINDER_ID_BASE + 2 * STUDIO_REMINDER_ID_STRIDE + count,
        kind: 'rest',
        title: 'Отдых и восстановление',
        body: 'День без тренировки: сон, прогулка, растяжка',
        baseMs,
      });
      count += 1;
    }
  }

  // Пересдача анализов: одно вхождение в будущем.
  if (prefs.labRetest.enabled) {
    const hm = parseStudioTime(prefs.labRetest.time) ?? { hour: 9, minute: 0 };
    const baseMs = localDateTimeMs(prefs.labRetest.date, hm.hour, hm.minute);
    if (baseMs != null && baseMs > nowMs) {
      drafts.push({
        id: STUDIO_REMINDER_ID_BASE + 3 * STUDIO_REMINDER_ID_STRIDE,
        kind: 'lab_retest',
        title: 'Пересдача анализов',
        body: prefs.labRetest.label
          ? `Повторить: ${prefs.labRetest.label}`
          : 'Пора пересдать анализы — откройте раздел лаборатории',
        baseMs,
      });
    }
  }

  const out: StudioReminderPlanEntry[] = [];
  for (const d of drafts) {
    let atMs = d.baseMs;
    let shifted = false;
    if (applyQuiet && quietPrefs) {
      const adjusted = shiftTimeOutOfQuietHours(d.baseMs, quietPrefs, nowMs);
      if (Number.isFinite(adjusted) && adjusted !== d.baseMs) {
        atMs = adjusted;
        shifted = true;
      }
    }
    if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
    out.push({ id: d.id, kind: d.kind, title: d.title, body: d.body, atMs, shifted });
  }
  out.sort((a, b) => a.atMs - b.atMs || a.id - b.id);
  return out;
}

/**
 * Синхронизировать локальные напоминания: снять ранее запланированные id,
 * построить план, поставить новые, сохранить только реально поставленные id.
 * Ничего не бросает: отказ платформы/хранилища отражается честными счётчиками.
 */
export async function syncStudioReminders(
  prefs: StudioReminderPrefs,
  opts?: StudioReminderBuildOpts,
): Promise<StudioReminderSyncResult> {
  let cancelled = 0;
  let scheduled = 0;
  let shifted = 0;
  const scheduledIds: number[] = [];
  try {
    for (const id of loadStoredReminderIds()) {
      try {
        if (await cancelLocalNotification(id)) cancelled += 1;
      } catch {
        /* платформа без локальных уведомлений */
      }
    }
    storageRemove(STUDIO_REMINDER_IDS_KEY);
    const plan = buildStudioReminderPlan(prefs, opts);
    for (const ev of plan) {
      try {
        const ok = await scheduleLocalNotificationAt(ev.id, ev.title, ev.body, ev.atMs);
        if (ok) {
          scheduledIds.push(ev.id);
          scheduled += 1;
          if (ev.shifted) shifted += 1;
        }
      } catch {
        /* отказ платформы — не считаем запланированным */
      }
    }
  } catch {
    /* непредвиденный сбой — возвращаем то, что успели */
  }
  saveStoredReminderIds(scheduledIds);
  return { scheduled, cancelled, shifted, ok: scheduled > 0 };
}

/** Снять все сохранённые id напоминаний студий и очистить ключ отслеживания. */
export async function cancelStudioReminders(): Promise<StudioReminderCancelResult> {
  let cancelled = 0;
  for (const id of loadStoredReminderIds()) {
    try {
      if (await cancelLocalNotification(id)) cancelled += 1;
    } catch {
      /* платформа без локальных уведомлений */
    }
  }
  storageRemove(STUDIO_REMINDER_IDS_KEY);
  return { cancelled };
}
