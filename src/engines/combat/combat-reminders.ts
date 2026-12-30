/**
 * combat-reminders.ts — P1-2: напоминания и календарь единоборств.
 *
 * На базе `upcomingCombatReminders` (бой журнала/плана, тапер, взвешивание,
 * тестовая неделя) строит окна напоминаний: за 7 / 3 / 1 день и в день события
 * (настраивается; выкл). Планирование ЧИСТОЕ и детерминированное: `todayIso`
 * инжектируется, внутри нет `Date.now`/RNG; прошедшие даты и окна отсекаются;
 * дедуп — по id события и дате напоминания (`key = <sourceId>@<date>`), плюс
 * бой из журнала подавляет безликое `plan_fight` на ту же дату.
 *
 * Честные границы:
 *  - локальные уведомления ставятся best-effort: APK — через существующий
 *    безопасный `core/native-bridge` (`scheduleLocalNotificationAt` /
 *    `cancelScheduledReminders`), разрешение — через `core/notifications`
 *    (`getNotifyCapability`/`requestNotifyPermission`), динамическим импортом;
 *    Windows desktop — через `core/desktop-reminder-driver` (планировщик
 *    main-процесса `desktopScheduleNotification` / `desktopCancelNotifications`);
 *    ID-диапазон 660000..660199 свободен от остальных
 *    каналов (41000/42000/8801/640000-640199/650000-650199/690000+/730000+);
 *  - в вебе/Telegram фоновой доставки нет: возвращается статус `preview`,
 *    расписание сохраняется в `he_combat_reminder_schedule_v1`, а пользователь
 *    получает `.ics` (RFC 5545) и видит события в карточке;
 *  - канал встроен в авто-пересборку `core/notifications`
 *    (`rescheduleStoredReminderAlarms`, шаг 5, диапазон 660000+); вызывающие —
 *    старт приложения (`initDueNotificationsSync`), восстановление копии и
 *    замена профиля (`data-backup.ts`, `ProfileSettingsTab.tsx`), плюс сам шаг 5
 *    после reload; кнопка «Запланировать/Обновить» в карточке журнала боёв
 *    по-прежнему запускает `syncCombatReminders` напрямую. Гейт авто-пересборки:
 *    сохранённое включённое расписание с напоминаниями или tracked id;
 *    выключенный мастер уведомлений блокирует постановку (статус `master-off`,
 *    расписание сохраняется для повтора после включения мастера);
 *  - уведомления — помощник, не медицинская рекомендация; текст события берётся
 *    из `upcomingCombatReminders` без выдуманных дат (тестовая неделя без
 *    старта не планируется: у неё нет даты).
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  formatLocalIsoSeconds,
  loadQuietHoursPrefs,
  quietShiftNoResurrect,
  type QuietHoursPrefs,
} from '../../core/quiet-hours';
import { isCapacitorNative, isDesktopApp } from '../../core/app-platform';
import {
  cancelDesktopReminders,
  desktopReminderCapability,
  scheduleDesktopReminder,
} from '../../core/desktop-reminder-driver';
import {
  upcomingCombatReminders,
  loadCombatFights,
  type CombatReminder,
  type CombatReminderKind,
} from './combat-fight-journal';
import { loadCombatPlan } from './combat-plan-read';
import type { CombatFightJournalEntry, CombatPlan } from './combat.types';

export const COMBAT_REMINDER_SETTINGS_KEY = 'he_combat_reminder_settings_v1';
export const COMBAT_REMINDER_SCHEDULE_KEY = 'he_combat_reminder_schedule_v1';
export const COMBAT_REMINDER_IDS_KEY = 'he_combat_reminder_ids_v1';
/** База id локальных уведомлений единоборств; диапазон 660000..660199 свободен. */
export const COMBAT_REMINDER_ID_BASE = 660_000;
export const COMBAT_REMINDER_MAX_LEAD_DAYS = 30;
export const COMBAT_REMINDER_DEFAULT_HOUR = 9;
export const COMBAT_REMINDER_LEAD_DAYS: readonly number[] = [7, 3, 1, 0];

const MAX_REMINDER_SLOTS = 200;
const DEFAULT_MAX_ITEMS = 40;
const MAX_TRACKED_IDS = 200;

export interface CombatReminderSettings {
  enabled: boolean;
  /** За сколько дней до события напоминать (0 — в день события). */
  leadDays: number[];
  /** Локальный час напоминания (0–23), по умолчанию 09:00. */
  hour: number;
}

export const DEFAULT_COMBAT_REMINDER_SETTINGS: CombatReminderSettings = {
  enabled: true,
  leadDays: [...COMBAT_REMINDER_LEAD_DAYS],
  hour: COMBAT_REMINDER_DEFAULT_HOUR,
};

export type CombatReminderSettingsResult =
  { ok: true; settings: CombatReminderSettings } | { ok: false; error: string };

function defaultSettings(): CombatReminderSettings {
  return { ...DEFAULT_COMBAT_REMINDER_SETTINGS, leadDays: [...COMBAT_REMINDER_LEAD_DAYS] };
}

/**
 * Валидация и нормализация настроек напоминаний:
 *  - `enabled` — boolean (по умолчанию true);
 *  - `leadDays` — целые 0..30, без дублей, по убыванию (по умолчанию 7/3/1/0);
 *  - `hour` — целый 0..23 (по умолчанию 9);
 *  - включённые напоминания без окон недопустимы (нужно выбрать окно или выкл).
 */
export function validateCombatReminderSettings(input: unknown): CombatReminderSettingsResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'настройки напоминаний: ожидается объект' };
  }
  const raw = input as Record<string, unknown>;
  const enabled = raw.enabled === undefined ? true : raw.enabled;
  if (typeof enabled !== 'boolean') {
    return { ok: false, error: 'флаг включения напоминаний должен быть true/false' };
  }
  let leadDays: number[];
  if (raw.leadDays === undefined) {
    leadDays = [...COMBAT_REMINDER_LEAD_DAYS];
  } else if (!Array.isArray(raw.leadDays)) {
    return { ok: false, error: 'окно напоминаний должно быть списком дней' };
  } else {
    const clean = new Set<number>();
    for (const v of raw.leadDays) {
      const n = Number(v);
      if (typeof v !== 'number' || !Number.isInteger(n) || n < 0 || n > COMBAT_REMINDER_MAX_LEAD_DAYS) {
        return { ok: false, error: `окно напоминаний: дни должны быть целыми 0–${COMBAT_REMINDER_MAX_LEAD_DAYS}` };
      }
      clean.add(n);
    }
    leadDays = [...clean].sort((a, b) => b - a);
  }
  let hour = COMBAT_REMINDER_DEFAULT_HOUR;
  if (raw.hour !== undefined) {
    const n = Number(raw.hour);
    if (typeof raw.hour !== 'number' || !Number.isInteger(n) || n < 0 || n > 23) {
      return { ok: false, error: 'час напоминания должен быть целым 0–23' };
    }
    hour = n;
  }
  if (enabled && leadDays.length === 0) {
    return { ok: false, error: 'выберите хотя бы одно окно (7/3/1/день) или выключите напоминания' };
  }
  return { ok: true, settings: { enabled, leadDays, hour } };
}

/** Терпимая нормализация для чтения Storage: битое значение → дефолт. */
export function normalizeCombatReminderSettings(input: unknown): CombatReminderSettings {
  const res = validateCombatReminderSettings(input);
  return res.ok ? res.settings : defaultSettings();
}

export function loadCombatReminderSettings(): CombatReminderSettings {
  const raw = readStorage(COMBAT_REMINDER_SETTINGS_KEY);
  if (!raw) return defaultSettings();
  try {
    return normalizeCombatReminderSettings(JSON.parse(raw));
  } catch {
    return defaultSettings();
  }
}

/** Честная запись настроек: true — только если Storage реально принял значение. */
export function saveCombatReminderSettings(settings: CombatReminderSettings): boolean {
  const check = validateCombatReminderSettings(settings);
  if (!check.ok) return false;
  return writeStorageChecked(COMBAT_REMINDER_SETTINGS_KEY, JSON.stringify(check.settings));
}

export interface PlannedCombatReminder {
  /** Стабильный ключ дедупа: `${sourceId}@${date}`. */
  key: string;
  /** id события из `upcomingCombatReminders` (fight_/plan_fight_/taper_/weighin_/test_wN). */
  sourceId: string;
  kind: CombatReminderKind;
  /** Дата события YYYY-MM-DD. */
  eventDate: string;
  /** Дата срабатывания напоминания YYYY-MM-DD. */
  date: string;
  /** За сколько дней до события (0 — в день события). */
  leadDays: number;
  /** Дней от todayIso до даты напоминания (0 = сегодня). */
  daysLeft: number;
  /** Локальное время срабатывания: `${date}T{HH}:00:00`. */
  atISO: string;
  /** Момент срабатывания (ms, локальный календарь). */
  atMs: number;
  /** Числовой id локального уведомления (BASE + индекс после сортировки). */
  id: number;
  /** Заголовок уведомления (RU). */
  title: string;
  /** Текст уведомления (RU). */
  body: string;
  /** Исходный текст события из `upcomingCombatReminders`. */
  text: string;
}

export interface PlanCombatRemindersOpts {
  /** Инжектируемая «сегодня» (YYYY-MM-DD); без неё — локальная дата. */
  todayIso?: string;
  settings?: Partial<CombatReminderSettings> | null;
  maxItems?: number;
  /** Тихие часы: undefined — из `he_notify_prefs_v1`; явный null — выключены. */
  quietPrefs?: QuietHoursPrefs | null;
  /** Текущий момент (ms) для тихих часов; без него — Date.now(). */
  now?: number;
}

export const COMBAT_REMINDER_KIND_LABEL_RU: Record<CombatReminderKind, string> = {
  fight: 'Бой',
  weighin: 'Взвешивание',
  taper: 'Тапер',
  test: 'Тестовая неделя',
};

const REMINDER_KIND_RANK: Record<CombatReminderKind, number> = { fight: 0, weighin: 1, taper: 2, test: 3 };

/** «сегодня» / «через N дн.» — окно относительно даты события. */
export function formatCombatReminderWhen(leadDays: number): string {
  const lead = Number.isFinite(leadDays) ? Math.max(0, Math.trunc(leadDays)) : 0;
  return lead === 0 ? 'сегодня' : `через ${lead} дн.`;
}

export interface CombatReminderTextInput {
  kind: CombatReminderKind;
  text: string;
  eventDate: string;
  leadDays: number;
}

/** Текст для локального уведомления (RU): заголовок с окном, тело — событие и дата. */
export function formatCombatReminderNotification(r: CombatReminderTextInput): { title: string; body: string } {
  const label = COMBAT_REMINDER_KIND_LABEL_RU[r.kind] ?? 'Напоминание';
  return {
    title: `${label}: ${formatCombatReminderWhen(r.leadDays)}`,
    body: `${r.text} · ${r.eventDate}`,
  };
}

/** Однострочный текст напоминания для UI/шаринга (RU). */
export function formatCombatReminderText(r: CombatReminderTextInput): string {
  const { title, body } = formatCombatReminderNotification(r);
  return `${title} — ${body}`;
}

function resolvePlanSettings(input: Partial<CombatReminderSettings> | null | undefined): CombatReminderSettings {
  if (!input) return defaultSettings();
  const res = validateCombatReminderSettings(input);
  // Битые/неполные настройки не роняют планировщик: безопасный дефолт.
  return res.ok ? res.settings : defaultSettings();
}

/**
 * Чистое планирование окон напоминаний на базе `upcomingCombatReminders`.
 *
 *  • для каждого датированного события (бой журнала/плана, тапер, взвешивание,
 *    тестовая неделя) — окна из `settings.leadDays` (по умолчанию 7/3/1/0);
 *  • окно, чья дата раньше `todayIso`, отсекается; недатированные тестовые
 *    недели (нет старта) пропускаются — планировать нечего;
 *  • дедуп по `key = sourceId@date`; бой из журнала подавляет безликое
 *    `plan_fight_<date>` на ту же дату (тапер/взвешивание плана остаются);
 *  • сортировка по дате → виду → id события → окну; id уведомлений BASE+i;
 *  • `todayIso` инжектируется; системные часы (Date.now) внутри НЕ читаются:
 *    фильтр прошлого — по явному `opts.now`, а без него — по локальному началу
 *    суток `todayIso` (воспроизводимо). Продакшн-вызовы (syncCombatReminders, карточка)
 *    передают `now: Date.now()`; RNG не используется.
 */
export function planCombatReminders(
  plan: CombatPlan | null | undefined,
  fights: CombatFightJournalEntry[] | null | undefined,
  opts: PlanCombatRemindersOpts = {},
): PlannedCombatReminder[] {
  const todayIso = typeof opts.todayIso === 'string' && isIsoDate(opts.todayIso) ? opts.todayIso : localIsoDate();
  const settings = resolvePlanSettings(opts.settings);
  if (!settings.enabled || settings.leadDays.length === 0) return [];
  const quiet = opts.quietPrefs === undefined ? loadQuietHoursPrefs() : opts.quietPrefs;
  // Детерминизм: план не читает системные часы. Явный opts.now — фильтр прошлого
  // по нему; без него — локальное начало суток todayIso (воспроизводимо для тестов
  // и пересчёта на дату). syncCombatReminders/карточка передают сюда now.
  const nowMs =
    typeof opts.now === 'number' && Number.isFinite(opts.now) ? opts.now : (localDateTimeMs(todayIso, 0) ?? 0);
  const rawMax = opts.maxItems;
  const maxItems =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(0, Math.min(MAX_REMINDER_SLOTS, Math.trunc(rawMax)))
      : DEFAULT_MAX_ITEMS;
  if (maxItems <= 0) return [];

  const events: CombatReminder[] = upcomingCombatReminders(plan, fights, todayIso);
  // Бой из журнала (с названием) важнее безликого «Бой по плану» на ту же дату.
  const journalFightDates = new Set<string>();
  for (const e of events) {
    if (e.kind === 'fight' && e.id.startsWith('fight_') && isIsoDate(e.date)) journalFightDates.add(e.date);
  }

  const seenEvents = new Set<string>();
  const seenKeys = new Set<string>();
  const drafts: Array<Omit<PlannedCombatReminder, 'id'>> = [];
  for (const e of events) {
    if (!e || !isIsoDate(e.date)) continue; // тестовая неделя без старта — дата не рассчитана
    if (e.kind === 'fight' && e.id.startsWith('plan_fight_') && journalFightDates.has(e.date)) continue;
    const eventKey = `${e.id}|${e.date}`;
    if (seenEvents.has(eventKey)) continue;
    seenEvents.add(eventKey);
    for (const lead of settings.leadDays) {
      const leadDate = shiftIsoDate(e.date, -lead);
      if (!isIsoDate(leadDate)) continue;
      const rawDaysLeft = daysBetweenIso(todayIso, leadDate);
      if (rawDaysLeft == null) continue;
      const key = `${e.id}@${leadDate}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const rawAtMs = localDateTimeMs(leadDate, settings.hour);
      if (rawAtMs == null) continue;
      // Тихие часы: срабатывание в окне переносится на его конец (без воскрешения
      // прошедших); date/atISO — по фактическому моменту (день может смениться).
      const atMs = quietShiftNoResurrect(rawAtMs, quiet, nowMs);
      // Прошедшее (в т.ч. сегодняшний слот, чьё время уже прошло) не планируем.
      if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
      const dt = new Date(atMs);
      const date = localIsoDate(dt);
      // daysLeft — по исходному окну; перенос через полночь из вчера даёт 0
      // (валидация расписания не принимает отрицательные дни).
      const daysLeft = Math.max(0, rawDaysLeft);
      const text = e.text;
      const { title, body } = formatCombatReminderNotification({
        kind: e.kind,
        text,
        eventDate: e.date,
        leadDays: lead,
      });
      drafts.push({
        key,
        sourceId: e.id,
        kind: e.kind,
        eventDate: e.date,
        date,
        leadDays: lead,
        daysLeft,
        atISO: formatLocalIsoSeconds(dt),
        atMs,
        title,
        body,
        text,
      });
    }
  }

  drafts.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const ra = REMINDER_KIND_RANK[a.kind] ?? 9;
    const rb = REMINDER_KIND_RANK[b.kind] ?? 9;
    if (ra !== rb) return ra - rb;
    if (a.sourceId !== b.sourceId) return a.sourceId < b.sourceId ? -1 : 1;
    if (a.leadDays !== b.leadDays) return b.leadDays - a.leadDays;
    return a.eventDate < b.eventDate ? -1 : a.eventDate > b.eventDate ? 1 : 0;
  });

  return drafts.slice(0, maxItems).map((d, i) => ({ ...d, id: COMBAT_REMINDER_ID_BASE + i }));
}

/* ------------------------------------------------------------------ */
/* Хранение расписания и отслеживаемых id                              */
/* ------------------------------------------------------------------ */

export interface CombatReminderSchedule {
  version: 1;
  todayIso: string;
  settings: CombatReminderSettings;
  reminders: PlannedCombatReminder[];
}

function sanitizePlannedReminder(raw: any): PlannedCombatReminder | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kindRaw = raw.kind;
  const kind: CombatReminderKind | null =
    kindRaw === 'fight' || kindRaw === 'weighin' || kindRaw === 'taper' || kindRaw === 'test' ? kindRaw : null;
  if (!kind) return null;
  const eventDate = typeof raw.eventDate === 'string' ? raw.eventDate : '';
  const date = typeof raw.date === 'string' ? raw.date : '';
  if (!isIsoDate(eventDate) || !isIsoDate(date)) return null;
  const leadDays = Number(raw.leadDays);
  if (!Number.isInteger(leadDays) || leadDays < 0 || leadDays > COMBAT_REMINDER_MAX_LEAD_DAYS) return null;
  const daysLeft = Number(raw.daysLeft);
  if (!Number.isInteger(daysLeft) || daysLeft < 0) return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id < COMBAT_REMINDER_ID_BASE || id >= COMBAT_REMINDER_ID_BASE + MAX_REMINDER_SLOTS) {
    return null;
  }
  const atMs = Number(raw.atMs);
  if (!Number.isFinite(atMs)) return null;
  const sourceId = typeof raw.sourceId === 'string' ? raw.sourceId.trim() : '';
  const key = typeof raw.key === 'string' ? raw.key.trim() : '';
  const text = typeof raw.text === 'string' ? raw.text : '';
  if (!sourceId || !key || !text) return null;
  const atISO =
    typeof raw.atISO === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw.atISO)
      ? raw.atISO
      : `${date}T${pad2(COMBAT_REMINDER_DEFAULT_HOUR)}:00:00`;
  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title
      : `${COMBAT_REMINDER_KIND_LABEL_RU[kind]}: ${formatCombatReminderWhen(leadDays)}`;
  const body = typeof raw.body === 'string' && raw.body.trim() ? raw.body : `${text} · ${eventDate}`;
  return {
    key,
    sourceId,
    kind,
    eventDate,
    date,
    leadDays,
    daysLeft,
    atISO,
    atMs,
    id,
    title,
    body,
    text,
  };
}

function normalizeSchedule(raw: unknown): CombatReminderSchedule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return null;
  if (typeof obj.todayIso !== 'string' || !isIsoDate(obj.todayIso)) return null;
  const settingsRes = validateCombatReminderSettings(obj.settings);
  if (!settingsRes.ok) return null;
  const list = Array.isArray(obj.reminders) ? obj.reminders : [];
  const seen = new Set<string>();
  const reminders: PlannedCombatReminder[] = [];
  for (const item of list) {
    const r = sanitizePlannedReminder(item);
    if (!r || seen.has(r.key)) continue;
    seen.add(r.key);
    reminders.push(r);
  }
  return { version: 1, todayIso: obj.todayIso, settings: settingsRes.settings, reminders };
}

/** Честная запись расписания в `he_combat_reminder_schedule_v1` (read-back). */
export function saveCombatReminderSchedule(schedule: CombatReminderSchedule): boolean {
  try {
    const normalized = normalizeSchedule(schedule);
    if (!normalized) return false;
    return writeStorageChecked(COMBAT_REMINDER_SCHEDULE_KEY, JSON.stringify(normalized));
  } catch {
    return false;
  }
}

export function loadCombatReminderSchedule(): CombatReminderSchedule | null {
  const raw = readStorage(COMBAT_REMINDER_SCHEDULE_KEY);
  if (!raw) return null;
  try {
    return normalizeSchedule(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Сохранённые id локальных уведомлений (диапазон 660000..660199). */
export function loadTrackedCombatReminderIds(): number[] {
  const raw = readStorage(COMBAT_REMINDER_IDS_KEY);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return Array.from(
      new Set(
        arr.filter(
          (x): x is number =>
            typeof x === 'number' &&
            Number.isInteger(x) &&
            x >= COMBAT_REMINDER_ID_BASE &&
            x < COMBAT_REMINDER_ID_BASE + MAX_REMINDER_SLOTS,
        ),
      ),
    );
  } catch {
    return [];
  }
}

/** Честная запись tracked id (read-back): false — хранилище недоступно/квота. */
function saveTrackedCombatReminderIds(ids: number[]): boolean {
  const clean = Array.from(
    new Set(
      ids.filter(
        (x) =>
          typeof x === 'number' &&
          Number.isInteger(x) &&
          x >= COMBAT_REMINDER_ID_BASE &&
          x < COMBAT_REMINDER_ID_BASE + MAX_REMINDER_SLOTS,
      ),
    ),
  ).slice(0, MAX_TRACKED_IDS);
  return writeStorageChecked(COMBAT_REMINDER_IDS_KEY, JSON.stringify(clean));
}

/* ------------------------------------------------------------------ */
/* ICS (RFC 5545) для календаря                                        */
/* ------------------------------------------------------------------ */

export interface CombatRemindersIcsOpts {
  /** Дата генерации для DTSTAMP; по умолчанию — локальная сегодня. */
  todayIso?: string;
  /** Длительность события в календаре, минут (по умолчанию 30). */
  durationMinutes?: number;
  /** VALARM за N минут до события (0 — в момент события). */
  alarmMinutesBefore?: number;
}

function escapeIcsText(value: string): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function icsUtc(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function uidPart(value: string): string {
  return String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '-');
}

/** Имя файла выгрузки напоминаний: `combat-reminders-<YYYY-MM-DD>.ics`. */
export function combatRemindersIcsFilename(todayIso?: string): string {
  const date = typeof todayIso === 'string' && isIsoDate(todayIso) ? todayIso : localIsoDate();
  return `combat-reminders-${date}.ics`;
}

/**
 * ICS-календарь напоминаний (RFC 5545): VEVENT на каждое запланированное окно
 * с VALARM, без внешних серверов и разрешений. Детерминирован при заданном
 * `todayIso` (DTSTAMP); строки через CRLF, BOM не добавляется.
 */
export function buildCombatRemindersIcs(
  reminders: readonly PlannedCombatReminder[],
  opts: CombatRemindersIcsOpts = {},
): string {
  const todayIso = typeof opts.todayIso === 'string' && isIsoDate(opts.todayIso) ? opts.todayIso : localIsoDate();
  const rawDur = Number(opts.durationMinutes);
  const durationMin = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(24 * 60, Math.round(rawDur)) : 30;
  const rawAlarm = Number(opts.alarmMinutesBefore);
  const alarmBefore = Number.isFinite(rawAlarm) && rawAlarm >= 0 ? Math.min(24 * 60, Math.round(rawAlarm)) : 0;
  const stamp = `${todayIso.replace(/-/g, '')}T000000Z`;
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Combat Reminders//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  const list = Array.isArray(reminders) ? reminders : [];
  for (const r of list) {
    if (!r || !isIsoDate(r.date) || !isIsoDate(r.eventDate) || !Number.isFinite(r.atMs)) continue;
    const start = new Date(r.atMs);
    if (!Number.isFinite(start.getTime())) continue;
    const end = new Date(start.getTime() + durationMin * 60000);
    const when = formatCombatReminderWhen(r.leadDays);
    const summary = `${r.text} (${when})`;
    const windowText = r.leadDays === 0 ? 'в день события' : `за ${r.leadDays} дн.`;
    const description = `${r.text}. Дата события: ${r.eventDate}. Окно: ${windowText}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:cb-rem-${uidPart(r.sourceId)}-${r.leadDays}-${r.date}@bodybuild`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsUtc(start)}`,
      `DTEND:${icsUtc(end)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      'BEGIN:VALARM',
      `TRIGGER:${alarmBefore > 0 ? `-PT${alarmBefore}M` : 'PT0M'}`,
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(summary)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/* ------------------------------------------------------------------ */
/* Адаптер локальных уведомлений (best-effort)                        */
/* ------------------------------------------------------------------ */

export type CombatNotifyPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface CombatReminderScheduleItem {
  id: number;
  at: Date;
  title: string;
  body: string;
}

export interface CombatReminderDeps {
  isNative?: () => boolean;
  isDesktop?: () => boolean;
  getCapability?: () => Promise<{ permission: CombatNotifyPermission }>;
  requestPermission?: () => Promise<CombatNotifyPermission>;
  schedule?: (items: CombatReminderScheduleItem[]) => Promise<{ ok: boolean; error?: string }>;
  scheduleOne?: (item: CombatReminderScheduleItem) => Promise<boolean>;
  cancel?: (ids: number[]) => Promise<void>;
  /** Мастер уведомлений профиля; без инжекта и schedule читается из core/notifications. */
  isMasterEnabled?: () => boolean;
}

export type CombatSyncStatus =
  'scheduled' | 'preview' | 'unsupported' | 'denied' | 'error' | 'disabled' | 'empty' | 'master-off';

export interface SyncCombatRemindersOptions {
  plan?: CombatPlan | null;
  fights?: CombatFightJournalEntry[] | null;
  todayIso?: string;
  settings?: Partial<CombatReminderSettings> | null;
  maxItems?: number;
  /** Тихие часы: undefined — из `he_notify_prefs_v1`; явный null — выключены. */
  quietPrefs?: QuietHoursPrefs | null;
  /** Текущий момент (ms) для тихих часов при планировании; без него — Date.now(). */
  now?: number;
  deps?: CombatReminderDeps;
}

export interface SyncCombatRemindersResult {
  status: CombatSyncStatus;
  /** Сколько локальных уведомлений реально поставлено в системе (web — 0). */
  scheduled: number;
  /** id, реально поставленные в системе. */
  ids: number[];
  /** Честное RU-сообщение для UI. */
  note: string;
  reminders: PlannedCombatReminder[];
  /** Сохранено ли расписание в `he_combat_reminder_schedule_v1`. */
  persisted: boolean;
  settings: CombatReminderSettings;
}

const NOTE_DENIED = 'Разрешение на уведомления не выдано — включите в настройках; пока можно скачать .ics';
const NOTE_UNSUPPORTED = 'Локальные уведомления недоступны на этом устройстве — используйте .ics';
const NOTE_MASTER_OFF =
  'Мастер уведомлений выключен — локальные напоминания не поставлены; включите уведомления в профиле или скачайте .ics';
const NOTE_MASTER_RACE_CANCEL_FAILED =
  'Мастер уведомлений выключен во время постановки; снять только что поставленные напоминания не удалось — они останутся до следующей отмены/перезапуска';
const NOTE_MASTER_RACE_CANCEL_TRACK_FAILED =
  'Мастер уведомлений выключен во время постановки; снять только что поставленные напоминания не удалось, а их id не сохранились (хранилище недоступно) — снимите уведомления в настройках устройства.';

function errText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return 'неизвестная ошибка';
}

/**
 * Платформа локальных напоминаний: explicit deps.isNative/isDesktop (тесты),
 * иначе app-platform: desktop проверяется раньше Capacitor (как в detectAppPlatform).
 */
function resolvePlatformFlags(deps?: Pick<CombatReminderDeps, 'isNative' | 'isDesktop'>): {
  native: boolean;
  desktop: boolean;
} {
  let desktop = false;
  if (typeof deps?.isDesktop === 'function') {
    try {
      desktop = deps.isDesktop() === true;
    } catch {
      desktop = false;
    }
  } else if (typeof deps?.isNative !== 'function') {
    try {
      desktop = typeof isDesktopApp === 'function' && isDesktopApp() === true;
    } catch {
      desktop = false;
    }
  }
  let native = false;
  if (!desktop) {
    try {
      native =
        typeof deps?.isNative === 'function'
          ? deps.isNative() === true
          : typeof isCapacitorNative === 'function' && isCapacitorNative() === true;
    } catch {
      native = false;
    }
  }
  return { native, desktop };
}

async function desktopCancel(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const ok = await cancelDesktopReminders(ids);
  if (!ok) throw new Error('планировщик уведомлений Windows недоступен');
}

/**
 * Мастер уведомлений: явный инжект → инжектированная постановка (тестовый
 * стенд, как и с инжектированным разрешением) → динамический
 * `core/notifications.isMasterNotificationsEnabled()`. Ошибка импорта не
 * блокирует (недоступный модуль — не выключенный мастер).
 */
async function resolveMasterState(deps: CombatReminderDeps | undefined, injectedSchedule: boolean): Promise<boolean> {
  if (typeof deps?.isMasterEnabled === 'function') {
    try {
      return deps.isMasterEnabled() === true;
    } catch {
      return false;
    }
  }
  if (injectedSchedule) return true;
  try {
    const mod = await import('../../core/notifications');
    if (typeof mod.isMasterNotificationsEnabled === 'function') return mod.isMasterNotificationsEnabled() === true;
    return true;
  } catch {
    return true;
  }
}

/**
 * Снять только что поставленные id, если мастер выключили во время синка.
 * true — отмена прошла (или снимать было нечего); false — сбой deps.cancel /
 * native-bridge: тогда вызывающий сохраняет tracked id, чтобы следующая
 * отмена/перезапуск смогли их снять. В native используется строгая отмена
 * (`cancelScheduledRemindersStrict`), иначе ошибка плагина глоталась бы
 * best-effort обёрткой и гонка мастера не узнала бы о сбое.
 */
async function cancelScheduledForMasterRace(
  deps: CombatReminderDeps | undefined,
  ids: number[],
  desktop: boolean,
): Promise<boolean> {
  if (ids.length === 0) return true;
  try {
    if (typeof deps?.cancel === 'function') await deps.cancel(ids);
    else if (desktop) {
      await desktopCancel(ids);
    } else {
      const bridge = await import('../../core/native-bridge');
      const strict = (bridge as unknown as { cancelScheduledRemindersStrict?: (ids: number[]) => Promise<boolean> })
        .cancelScheduledRemindersStrict;
      const ok = typeof strict === 'function' ? await strict(ids) : (await bridge.cancelScheduledReminders(ids), true);
      if (!ok) throw new Error('cancelScheduledReminders failed');
    }
    return true;
  } catch {
    return false;
  }
}

async function resolvePermission(
  deps: CombatReminderDeps | undefined,
  injectedSchedule: boolean,
  desktop: boolean,
): Promise<CombatNotifyPermission> {
  const hasHooks = typeof deps?.getCapability === 'function' || typeof deps?.requestPermission === 'function';
  if (hasHooks) {
    try {
      let permission: CombatNotifyPermission = 'prompt';
      if (typeof deps?.getCapability === 'function') {
        const cap = await deps.getCapability();
        permission = cap?.permission || 'prompt';
      }
      if (
        permission !== 'granted' &&
        permission !== 'denied' &&
        permission !== 'unsupported' &&
        typeof deps?.requestPermission === 'function'
      ) {
        permission = await deps.requestPermission();
      }
      return permission;
    } catch {
      return 'unsupported';
    }
  }
  if (injectedSchedule) return 'granted';
  if (desktop) {
    try {
      const cap = await desktopReminderCapability();
      if (!cap.available) return 'unsupported';
      return cap.permission;
    } catch {
      return 'unsupported';
    }
  }
  try {
    const mod = await import('../../core/notifications');
    const cap = await mod.getNotifyCapability();
    if (!cap.supported) return 'unsupported';
    if (cap.permission === 'granted') return 'granted';
    if (cap.permission === 'denied') return 'denied';
    const req = await mod.requestNotifyPermission();
    return req === 'granted' || req === 'denied' ? req : 'unsupported';
  } catch {
    return 'unsupported';
  }
}

/**
 * Снять ранее отслеживаемые id перед пересборкой. При ошибке deps.cancel или
 * строгой отмены native-bridge (`cancelScheduledRemindersStrict` вернула false)
 * ключ tracked не чистим — следующий синк повторит отмену. Best-effort
 * `cancelScheduledReminders` используется только как fallback для частичных
 * моков без строгого экспорта.
 */
async function cancelTrackedForSync(
  deps: CombatReminderDeps | undefined,
  native: boolean,
  desktop: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const tracked = loadTrackedCombatReminderIds();
  if (tracked.length === 0) return { ok: true };
  try {
    if (typeof deps?.cancel === 'function') await deps.cancel(tracked);
    else if (desktop) await desktopCancel(tracked);
    else if (native) {
      const bridge = await import('../../core/native-bridge');
      const strict = (bridge as unknown as { cancelScheduledRemindersStrict?: (ids: number[]) => Promise<boolean> })
        .cancelScheduledRemindersStrict;
      const ok =
        typeof strict === 'function' ? await strict(tracked) : (await bridge.cancelScheduledReminders(tracked), true);
      if (!ok) throw new Error('cancelScheduledReminders failed');
    }
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
  removeStorage(COMBAT_REMINDER_IDS_KEY);
  return { ok: true };
}

/**
 * Best-effort синхронизация напоминаний единоборств:
 *  • всегда считает окна и сохраняет расписание в `he_combat_reminder_schedule_v1`;
 *  • web/Telegram → статус `preview` (фоновой доставки нет, честно в note);
 *  • APK → разрешение через `core/notifications`, отмена прежних tracked id и
 *    постановка через `core/native-bridge.scheduleLocalNotificationAt`; при
 *    отказе/частичной постановке — честные статус/счётчик/сообщение;
 *  • выключенный мастер уведомлений → статус `master-off` (tracked снимаются,
 *    расписание уже сохранено для повтора после включения мастера); если мастер
 *    выключили во время постановки — только что поставленные id снимаются, а при
 *    сбое отмены сохраняются tracked и возвращается `error` с реальным scheduled/ids;
 *  • выкл/нет событий → старые tracked id снимаются, расписание сохраняется пустым.
 * Никогда не бросает наружу.
 */
export async function syncCombatReminders(opts: SyncCombatRemindersOptions = {}): Promise<SyncCombatRemindersResult> {
  try {
    const today = typeof opts.todayIso === 'string' && isIsoDate(opts.todayIso) ? opts.todayIso : localIsoDate();
    let settings: CombatReminderSettings;
    if (opts.settings !== undefined && opts.settings !== null) {
      const check = validateCombatReminderSettings(opts.settings);
      if (!check.ok) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: `Настройки напоминаний не сохранены: ${check.error}`,
          reminders: [],
          persisted: false,
          settings: loadCombatReminderSettings(),
        };
      }
      settings = check.settings;
    } else {
      settings = loadCombatReminderSettings();
    }

    const deps = opts.deps;
    const { native, desktop } = resolvePlatformFlags(deps);

    // now: явный opts.now; при инжектированной дате (тесты/пересчёт) — начало тех
    // суток; в реальном запуске (todayIso не передан) — настоящий момент.
    const nowMs =
      typeof opts.now === 'number' && Number.isFinite(opts.now)
        ? opts.now
        : typeof opts.todayIso === 'string' && isIsoDate(opts.todayIso)
          ? (localDateTimeMs(opts.todayIso, 0) ?? Date.now())
          : Date.now();
    const reminders = settings.enabled
      ? planCombatReminders(opts.plan ?? null, opts.fights ?? null, {
          todayIso: today,
          settings,
          maxItems: opts.maxItems,
          quietPrefs: opts.quietPrefs,
          now: nowMs,
        })
      : [];
    const schedule: CombatReminderSchedule = { version: 1, todayIso: today, settings, reminders };
    const persisted = saveCombatReminderSchedule(schedule);

    if (!settings.enabled) {
      const cancelled = await cancelTrackedForSync(deps, native, desktop);
      if (!cancelled.ok) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: `Не удалось отменить прежние напоминания: ${cancelled.error}`,
          reminders: [],
          persisted,
          settings,
        };
      }
      return {
        status: 'disabled',
        scheduled: 0,
        ids: [],
        note: persisted
          ? 'Напоминания выключены — расписание сохранено без уведомлений'
          : 'Напоминания выключены; расписание не сохранено (хранилище недоступно)',
        reminders: [],
        persisted,
        settings,
      };
    }

    if (reminders.length === 0) {
      const cancelled = await cancelTrackedForSync(deps, native, desktop);
      if (!cancelled.ok) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: `Не удалось отменить прежние напоминания: ${cancelled.error}`,
          reminders: [],
          persisted,
          settings,
        };
      }
      return {
        status: 'empty',
        scheduled: 0,
        ids: [],
        note: persisted
          ? 'Нет будущих напоминаний — расписание сохранено пустым'
          : 'Нет будущих напоминаний; расписание не сохранено (хранилище недоступно)',
        reminders: [],
        persisted,
        settings,
      };
    }

    const injectedBatch = typeof deps?.schedule === 'function';
    const injectedOne = typeof deps?.scheduleOne === 'function';
    const injectedSchedule = injectedBatch || injectedOne;
    if (!injectedSchedule && !native && !desktop) {
      return {
        status: 'preview',
        scheduled: 0,
        ids: [],
        note: persisted
          ? 'В вебе системные уведомления не отправляются — расписание сохранено; скачайте .ics или откройте в APK.'
          : 'В вебе системные уведомления не отправляются; сохранить расписание не удалось — скачайте .ics.',
        reminders,
        persisted,
        settings,
      };
    }

    // Мастер уведомлений выключен: локальные будильники не ставим; сохранили
    // расписание выше, поэтому после включения мастера авто-пересборка повторит синк.
    const masterOn = await resolveMasterState(deps, injectedSchedule);
    if (!masterOn) {
      const cancelled = await cancelTrackedForSync(deps, native, desktop);
      if (!cancelled.ok) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: `Не удалось отменить прежние напоминания: ${cancelled.error}`,
          reminders,
          persisted,
          settings,
        };
      }
      return {
        status: 'master-off',
        scheduled: 0,
        ids: [],
        note: NOTE_MASTER_OFF,
        reminders,
        persisted,
        settings,
      };
    }

    const permission = await resolvePermission(deps, injectedSchedule, desktop);
    if (permission === 'unsupported') {
      return {
        status: 'unsupported',
        scheduled: 0,
        ids: [],
        note: NOTE_UNSUPPORTED,
        reminders,
        persisted,
        settings,
      };
    }
    if (permission !== 'granted') {
      return { status: 'denied', scheduled: 0, ids: [], note: NOTE_DENIED, reminders, persisted, settings };
    }

    const cancelled = await cancelTrackedForSync(deps, native, desktop);
    if (!cancelled.ok) {
      return {
        status: 'error',
        scheduled: 0,
        ids: [],
        note: `Не удалось отменить прежние напоминания: ${cancelled.error}`,
        reminders,
        persisted,
        settings,
      };
    }

    const items: CombatReminderScheduleItem[] = reminders.map((r) => ({
      id: r.id,
      at: new Date(r.atMs),
      title: r.title,
      body: r.body,
    }));
    const persistSuffix = persisted ? '' : ' (расписание не сохранено — хранилище недоступно)';

    if (injectedBatch) {
      let res: { ok: boolean; error?: string } | null = null;
      try {
        res = await deps!.schedule!(items);
      } catch (e) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: `Не удалось запланировать напоминания: ${errText(e)}`,
          reminders,
          persisted,
          settings,
        };
      }
      if (!res || res.ok !== true) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: res?.error
            ? `Не удалось запланировать напоминания: ${res.error}`
            : 'Не удалось запланировать напоминания',
          reminders,
          persisted,
          settings,
        };
      }
      const ids = items.map((it) => it.id);
      // Мастер могли выключить, пока шла постановка: снимаем поставленное. Если
      // снять не удалось — сохраняем tracked id (следующая отмена/перезапуск
      // подчистят) и честно возвращаем error с реальным scheduled/ids; если и
      // сохранить не вышло (хранилище недоступно) — note прямо просит снять
      // уведомления в настройках устройства, без ложного обещания очистки.
      if (!(await resolveMasterState(deps, injectedSchedule))) {
        if (!(await cancelScheduledForMasterRace(deps, ids, desktop))) {
          const idsSaved = saveTrackedCombatReminderIds(ids);
          return {
            status: 'error',
            scheduled: ids.length,
            ids,
            note: idsSaved ? NOTE_MASTER_RACE_CANCEL_FAILED : NOTE_MASTER_RACE_CANCEL_TRACK_FAILED,
            reminders,
            persisted,
            settings,
          };
        }
        return {
          status: 'master-off',
          scheduled: 0,
          ids: [],
          note: NOTE_MASTER_OFF,
          reminders,
          persisted,
          settings,
        };
      }
      saveTrackedCombatReminderIds(ids);
      return {
        status: 'scheduled',
        scheduled: ids.length,
        ids,
        note: `Запланировано: ${ids.length}${persistSuffix}`,
        reminders,
        persisted,
        settings,
      };
    }

    // Поштучная постановка: инжектированный scheduleOne, Windows desktop
    // (планировщик main-процесса) или штатный native-bridge (APK).
    const ids: number[] = [];
    if (injectedOne) {
      for (const it of items) {
        let ok = false;
        try {
          ok = (await deps!.scheduleOne!(it)) === true;
        } catch {
          ok = false;
        }
        if (ok) ids.push(it.id);
      }
    } else if (desktop) {
      for (const it of items) {
        let ok = false;
        try {
          ok = await scheduleDesktopReminder(it);
        } catch {
          ok = false;
        }
        if (ok) ids.push(it.id);
      }
    } else {
      try {
        const bridge = await import('../../core/native-bridge');
        for (const it of items) {
          let ok = false;
          try {
            ok = await bridge.scheduleLocalNotificationAt(it.id, it.title, it.body, it.at.getTime());
          } catch {
            ok = false;
          }
          if (ok) ids.push(it.id);
        }
      } catch (e) {
        return {
          status: 'error',
          scheduled: 0,
          ids: [],
          note: `Не удалось запланировать напоминания: ${errText(e)}`,
          reminders,
          persisted,
          settings,
        };
      }
    }

    if (ids.length === 0) {
      return {
        status: 'error',
        scheduled: 0,
        ids: [],
        note: `Не удалось запланировать напоминания — проверьте разрешение и время событий${persistSuffix}`,
        reminders,
        persisted,
        settings,
      };
    }
    // Мастер могли выключить, пока шла постановка: снимаем поставленное. Если
    // снять не удалось — сохраняем tracked id (следующая отмена/перезапуск
    // подчистят) и честно возвращаем error с реальным scheduled/ids; если и
    // сохранить не вышло (хранилище недоступно) — note прямо просит снять
    // уведомления в настройках устройства, без ложного обещания очистки.
    if (!(await resolveMasterState(deps, injectedSchedule))) {
      if (!(await cancelScheduledForMasterRace(deps, ids, desktop))) {
        const idsSaved = saveTrackedCombatReminderIds(ids);
        return {
          status: 'error',
          scheduled: ids.length,
          ids,
          note: idsSaved ? NOTE_MASTER_RACE_CANCEL_FAILED : NOTE_MASTER_RACE_CANCEL_TRACK_FAILED,
          reminders,
          persisted,
          settings,
        };
      }
      return {
        status: 'master-off',
        scheduled: 0,
        ids: [],
        note: NOTE_MASTER_OFF,
        reminders,
        persisted,
        settings,
      };
    }
    saveTrackedCombatReminderIds(ids);
    const partial = ids.length < items.length;
    return {
      status: 'scheduled',
      scheduled: ids.length,
      ids,
      note: partial
        ? `Запланировано ${ids.length} из ${items.length} (часть не поставлена — проверьте разрешение/время)${persistSuffix}`
        : `Запланировано: ${ids.length}${persistSuffix}`,
      reminders,
      persisted,
      settings,
    };
  } catch (e) {
    return {
      status: 'error',
      scheduled: 0,
      ids: [],
      note: `Ошибка напоминаний: ${errText(e)}`,
      reminders: [],
      persisted: false,
      settings: loadCombatReminderSettings(),
    };
  }
}

/**
 * Пересборка напоминаний единоборств из сохранённых плана/журнала для
 * авто-пересборки `core/notifications.rescheduleStoredReminderAlarms()` (шаг 5).
 * Гейт — сохранённое состояние, а не только tracked id: если tracked id пуст,
 * но в `he_combat_reminder_schedule_v1` лежит включённое расписание с
 * напоминаниями (после master off→on или сбоя первой постановки), синк всё
 * равно выполняется. Без tracked id и без активного расписания → `null`: канал
 * ещё не включался, тянуть модуль и трогать расписание нечего. План читается из
 * лёгкого листового `combat-plan-read` (без builder/finalize, без `combat-storage`
 * в графе `core/notifications`); битый план/журнал не роняет пересборку:
 * план → null, журнал → [], синк честно идёт дальше.
 */
export async function resyncCombatRemindersFromStored(
  opts: { todayIso?: string; now?: number; deps?: CombatReminderDeps } = {},
): Promise<SyncCombatRemindersResult | null> {
  const tracked = loadTrackedCombatReminderIds();
  const schedule = loadCombatReminderSchedule();
  const scheduleActive = !!schedule && schedule.settings.enabled && schedule.reminders.length > 0;
  if (tracked.length === 0 && !scheduleActive) return null;
  let plan: CombatPlan | null = null;
  try {
    plan = loadCombatPlan();
  } catch {
    plan = null;
  }
  let fights: CombatFightJournalEntry[] = [];
  try {
    fights = loadCombatFights();
  } catch {
    fights = [];
  }
  try {
    // В реальном запуске (без инжектированной даты) — настоящий момент; с явной
    // датой (тесты/пересчёт) — начало тех суток, чтобы результат был воспроизводим.
    const todayIso = typeof opts.todayIso === 'string' && isIsoDate(opts.todayIso) ? opts.todayIso : localIsoDate();
    const nowMs =
      typeof opts.now === 'number' && Number.isFinite(opts.now)
        ? opts.now
        : opts.todayIso !== undefined
          ? (localDateTimeMs(todayIso, 0) ?? Date.now())
          : Date.now();
    return await syncCombatReminders({ plan, fights, todayIso, now: nowMs, deps: opts.deps });
  } catch {
    return null;
  }
}

/**
 * Снять все отслеживаемые напоминания единоборств и очистить ключ tracked.
 * APK — Capacitor через native-bridge, desktop — планировщик main-процесса;
 * на web/Telegram без deps.cancel локальных уведомлений нет — забываем tracked.
 */
export async function cancelCombatReminders(
  deps?: Pick<CombatReminderDeps, 'cancel' | 'isNative' | 'isDesktop'>,
): Promise<{ cancelled: number }> {
  const tracked = loadTrackedCombatReminderIds();
  if (tracked.length === 0) {
    removeStorage(COMBAT_REMINDER_IDS_KEY);
    return { cancelled: 0 };
  }
  const { native, desktop } = resolvePlatformFlags(deps);
  let cancelled = 0;
  try {
    if (typeof deps?.cancel === 'function') {
      await deps.cancel(tracked);
      cancelled = tracked.length;
    } else if (desktop) {
      await desktopCancel(tracked);
      cancelled = tracked.length;
    } else if (native) {
      const bridge = await import('../../core/native-bridge');
      await bridge.cancelScheduledReminders(tracked);
      cancelled = tracked.length;
    } else {
      // не native/desktop и без deps.cancel: браузерных будильников нет — забываем tracked
      cancelled = tracked.length;
    }
  } catch {
    cancelled = 0;
  }
  if (cancelled === tracked.length) removeStorage(COMBAT_REMINDER_IDS_KEY);
  return { cancelled };
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const pad2 = (n: number): string => String(n).padStart(2, '0');

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorageChecked(key: string, value: string): boolean {
  try {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(key, value);
    if (typeof storage.getItem === 'function') {
      const stored = storage.getItem(key);
      if (stored !== value) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function isoDayIndex(iso: string): number | null {
  if (!isIsoDate(iso)) return null;
  return Math.round(
    Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000,
  );
}

/** Календарная разница дней fromIso→toIso (UTC-индекс, без DST-сдвига). */
function daysBetweenIso(fromIso: string, toIso: string): number | null {
  const a = isoDayIndex(fromIso);
  const b = isoDayIndex(toIso);
  if (a == null || b == null) return null;
  return b - a;
}

function localDateTimeMs(dateIso: string, hour: number): number | null {
  const d = parseLocalIsoDate(dateIso);
  if (!d) return null;
  d.setHours(hour, 0, 0, 0);
  const t = d.getTime();
  return Number.isFinite(t) ? t : null;
}
