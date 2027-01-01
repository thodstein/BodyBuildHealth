/**
 * notifications.ts — единый слой уведомлений пользователя.
 *
 * Что здесь:
 *  • мастер-переключатель — `profile.settings.system.notificationsEnabled`
 *    (реально гасит/включает все напоминания, а не «для красоты»);
 *  • параметры по функциям — `he_notify_prefs_v1` (заметки со сроком, задачи
 *    планера со временем напоминания);
 *  • честная проверка возможностей платформы: APK — Capacitor LocalNotifications
 *    (фон), web/TG — Notification API, только пока приложение открыто;
 *  • `planDueNotifications` — чистая функция планирования ближайших срабатываний;
 *  • `syncDueNotifications` — пересобирает расписание после правок заметок/задач
 *    и смены настроек; старые id отменяются, дубли не копятся.
 *
 * Никаких выдуманных «успехов»: без разрешения возвращается 0 и статус
 * permission, интерфейс показывает это прямо.
 */
import { getProfile } from './profile-manager';
import { isIsoDate, localIsoDate } from './local-date';
import { isCapacitorNative, isDesktopApp } from './app-platform';
import { desktopNotify } from './desktop-bridge';
import { readCoachReminderSettings } from '../engines/coach/coach-reminders.engine';
import { noteOccurrenceDates } from '../engines/coach/coach-notes.engine';
import {
  DEFAULT_QUIET_END,
  DEFAULT_QUIET_START,
  dedupeWeeklySlots,
  formatHm,
  normalizeQuietTime,
  parseHm,
  quietShiftNoResurrect,
  shiftDailyTime,
  shiftTimeOutOfQuietHours,
  shiftWeeklySlot,
  type QuietHoursPrefs,
} from './quiet-hours';

// Публичный контракт тихих часов остаётся на прежнем месте (core/notifications);
// сама реализация — в чистом модуле quiet-hours без зависимостей от приложения.
export {
  DEFAULT_QUIET_END,
  DEFAULT_QUIET_START,
  normalizeQuietTime,
  quietShiftNoResurrect,
  shiftTimeOutOfQuietHours,
} from './quiet-hours';
export type { QuietHoursPrefs } from './quiet-hours';

export const NOTIFY_PREFS_KEY = 'he_notify_prefs_v1';
export const NOTIFY_DUE_IDS_KEY = 'he_notify_due_ids_v1';
/** Отложенные разовые напоминания: `{ [baseKey]: untilMs }` (key — note:/task:/coach:). */
export const NOTIFY_SNOOZE_KEY = 'he_notify_snooze_v1';
/** Отслеживаемые напоминания силового плана (`he_ss_reminder_ids_v1`, канал 640000+). */
export const SS_REMINDER_IDS_KEY = 'he_ss_reminder_ids_v1';
const SS_REMINDER_ID_BASE = 640_000;
const SS_REMINDER_ID_END = 640_200;
/** D-10: отслеживаемые напоминания ББ-авто (`he_bb_reminder_ids_v1`, канал 650000+). */
export const BB_REMINDER_IDS_KEY = 'he_bb_reminder_ids_v1';
const BB_REMINDER_ID_BASE = 650_000;
const BB_REMINDER_ID_END = 650_200;
/** Отслеживаемые напоминания единоборств (`he_combat_reminder_ids_v1`, канал 660000+). */
export const COMBAT_REMINDER_IDS_KEY = 'he_combat_reminder_ids_v1';
const COMBAT_REMINDER_ID_BASE = 660_000;
const COMBAT_REMINDER_ID_END = 660_200;
/** Сохранённое расписание единоборств: гейт авто-пересборки, когда tracked id пуст. */
const COMBAT_REMINDER_SCHEDULE_KEY = 'he_combat_reminder_schedule_v1';
/** Отслеживаемые напоминания студий (`he_studio_reminder_ids_v1`, канал 770000+). */
export const STUDIO_REMINDER_IDS_KEY = 'he_studio_reminder_ids_v1';
const STUDIO_REMINDER_ID_BASE = 770_000;
const STUDIO_REMINDER_ID_END = 780_000;
/** Отслеживаемые напоминания протоколов (`he_protocol_reminder_ids_v1`, канал 780000+). */
export const PROTOCOL_REMINDER_IDS_KEY = 'he_protocol_reminder_ids_v1';
const PROTOCOL_REMINDER_ID_BASE = 780_000;
const PROTOCOL_REMINDER_ID_END = 790_000;
/** Отслеживаемые напоминания студии «Здоровье» (`he_health_reminder_ids_v1`, канал 790000+). */
export const HEALTH_REMINDER_IDS_KEY = 'he_health_reminder_ids_v1';
const HEALTH_REMINDER_ID_BASE = 790_000;
const HEALTH_REMINDER_ID_END = 795_000;
/** База id разовых напоминаний о заметках/задачах (не пересекается с 41000/42000/730000). */
export const NOTIFY_DUE_ID_BASE = 690_000;
/** Фиксированный диапазон разовых напоминаний тренера: 730000..730049. */
const COACH_REMINDER_ID_BASE = 730_000;
const COACH_REMINDER_ID_COUNT = 50;
function coachReminderIdRange(): number[] {
  return Array.from({ length: COACH_REMINDER_ID_COUNT }, (_, i) => COACH_REMINDER_ID_BASE + i);
}
/** Время напоминания о заметках со сроком по умолчанию (локальное). */
export const DEFAULT_NOTE_REMINDER_TIME = '09:00';

export interface FeatureNotifyPrefs {
  version: 1;
  /** Напоминать о заметках со сроком (dueAt) в noteTime по местному времени. */
  notes: boolean;
  /** Напоминать о задачах планера со временем напоминания. */
  tasks: boolean;
  /**
   * Глобальное время напоминания о заметках со сроком, `HH:MM` (по умолчанию 09:00).
   * Используется, только если у заметки не задано своё `remindTime`.
   */
  noteTime?: string;
  /** Тихие часы: переносить напоминания заметок/задач, попавшие в интервал. */
  quietEnabled?: boolean;
  /** Начало тихих часов, `HH:MM` (по умолчанию 22:00). */
  quietStart?: string;
  /** Конец тихих часов, `HH:MM` (по умолчанию 08:00). */
  quietEnd?: string;
}

function normalizeHm(value: unknown, fallback: string): string {
  const hm = parseHm(value);
  if (!hm) return fallback;
  return `${String(hm.hour).padStart(2, '0')}:${String(hm.minute).padStart(2, '0')}`;
}

/** `HH:MM` из пользовательского ввода/хранилища; битое значение → 09:00. */
export function normalizeNoteReminderTime(value: unknown): string {
  return normalizeHm(value, DEFAULT_NOTE_REMINDER_TIME);
}

export function emptyFeatureNotifyPrefs(): FeatureNotifyPrefs {
  return {
    version: 1,
    notes: false,
    tasks: false,
    noteTime: DEFAULT_NOTE_REMINDER_TIME,
    quietEnabled: false,
    quietStart: DEFAULT_QUIET_START,
    quietEnd: DEFAULT_QUIET_END,
  };
}

export function loadFeatureNotifyPrefs(): FeatureNotifyPrefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(NOTIFY_PREFS_KEY) : null;
    if (!raw) return emptyFeatureNotifyPrefs();
    const p = JSON.parse(raw) as Partial<FeatureNotifyPrefs> | null;
    if (!p || typeof p !== 'object') return emptyFeatureNotifyPrefs();
    return {
      version: 1,
      notes: p.notes === true,
      tasks: p.tasks === true,
      noteTime: normalizeNoteReminderTime(p.noteTime),
      quietEnabled: p.quietEnabled === true,
      quietStart: normalizeQuietTime(p.quietStart, DEFAULT_QUIET_START),
      quietEnd: normalizeQuietTime(p.quietEnd, DEFAULT_QUIET_END),
    };
  } catch {
    return emptyFeatureNotifyPrefs();
  }
}

function normalizeFeatureNotifyPrefs(p: FeatureNotifyPrefs): FeatureNotifyPrefs {
  return {
    version: 1,
    notes: p.notes === true,
    tasks: p.tasks === true,
    noteTime: normalizeNoteReminderTime(p.noteTime),
    quietEnabled: p.quietEnabled === true,
    quietStart: normalizeQuietTime(p.quietStart, DEFAULT_QUIET_START),
    quietEnd: normalizeQuietTime(p.quietEnd, DEFAULT_QUIET_END),
  };
}

function persistFeatureNotifyPrefs(next: FeatureNotifyPrefs): boolean {
  try {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    if (!storage || typeof storage.setItem !== 'function') return false;
    const raw = JSON.stringify(next);
    storage.setItem(NOTIFY_PREFS_KEY, raw);
    if (typeof storage.getItem === 'function') {
      const stored = storage.getItem(NOTIFY_PREFS_KEY);
      if (stored !== raw) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Честная запись префов функций: true — только если хранилище реально приняло
 * ровно записанное (setItem не бросил, а при доступном getItem чтение совпало).
 * false — квота/приватный режим/нет storage/значение не сохранилось.
 */
export function saveFeatureNotifyPrefsChecked(p: FeatureNotifyPrefs): boolean {
  return persistFeatureNotifyPrefs(normalizeFeatureNotifyPrefs(p));
}

/** Совместимая обёртка: возвращает нормализованные префы, как раньше (ошибку квоты не сообщает). */
export function saveFeatureNotifyPrefs(p: FeatureNotifyPrefs): FeatureNotifyPrefs {
  const next = normalizeFeatureNotifyPrefs(p);
  persistFeatureNotifyPrefs(next);
  return next;
}

/** Мастер-переключатель уведомлений из профиля (settings.system.notificationsEnabled). */
export function isMasterNotificationsEnabled(): boolean {
  try {
    const prof = getProfile() as { settings?: { system?: { notificationsEnabled?: boolean } } } | null;
    return prof?.settings?.system?.notificationsEnabled === true;
  } catch {
    return false;
  }
}

export type NotifyPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface NotifyCapability {
  platform: 'native' | 'web';
  permission: NotifyPermission;
  supported: boolean;
  /**
   * true — уведомления доставляются системой в фоне (APK — LocalNotifications,
   * Windows — задачи Планировщика срабатывают и при закрытом приложении);
   * false — только пока приложение открыто (web/TG).
   */
  background: boolean;
}

function mapCapPermission(v: unknown): NotifyPermission {
  if (v === 'granted') return 'granted';
  if (v === 'denied') return 'denied';
  return 'prompt';
}

export async function getNotifyCapability(): Promise<NotifyCapability> {
  if (isDesktopApp()) {
    // Windows desktop: Electron Notification + планировщик в main-процессе
    // (работает, пока приложение запущено, включая свёрнутое окно) + фоновые
    // задачи Планировщика Windows, которые срабатывают и при закрытом
    // приложении. Формат ответа как у native, чтобы общий планировщик
    // использовал каналы id.
    return { platform: 'native', permission: 'granted', supported: true, background: true };
  }
  if (isCapacitorNative()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      let permission: NotifyPermission = 'prompt';
      try {
        const perm = await LocalNotifications.checkPermissions();
        permission = mapCapPermission(perm?.display);
      } catch {
        /* checkPermissions недоступен — считаем prompt */
      }
      return { platform: 'native', permission, supported: true, background: true };
    } catch {
      return { platform: 'native', permission: 'unsupported', supported: false, background: true };
    }
  }
  try {
    if (typeof Notification === 'undefined') {
      return { platform: 'web', permission: 'unsupported', supported: false, background: false };
    }
    return {
      platform: 'web',
      permission: mapCapPermission(Notification.permission === 'default' ? 'prompt' : Notification.permission),
      supported: true,
      background: false,
    };
  } catch {
    return { platform: 'web', permission: 'unsupported', supported: false, background: false };
  }
}

export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (isDesktopApp()) return 'granted'; // Windows не спрашивает разрешение у приложения
  if (isCapacitorNative()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const perm = await LocalNotifications.requestPermissions();
      return mapCapPermission(perm?.display);
    } catch {
      return 'unsupported';
    }
  }
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    if (typeof Notification.requestPermission !== 'function') return 'unsupported';
    const r = await Notification.requestPermission();
    return mapCapPermission(r);
  } catch {
    return 'unsupported';
  }
}

/**
 * Показать уведомление сейчас (тестовая кнопка / web-таймер).
 * Возвращает true только если уведомление действительно показано/поставлено.
 */
export async function sendTestNotification(
  title = 'Health Engine',
  body = 'Уведомления работают ✅',
): Promise<boolean> {
  const cap = await getNotifyCapability();
  if (!cap.supported) return false;
  let permission = cap.permission;
  if (permission !== 'granted') permission = await requestNotifyPermission();
  if (permission !== 'granted') return false;
  if (isDesktopApp()) {
    return desktopNotify(title, body);
  }
  if (cap.platform === 'native') {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor((Date.now() % 2_000_000_000) + 1000),
            title,
            body,
            schedule: { at: new Date(Date.now() + 1000) },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }
  try {
    try {
      const reg =
        typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => null)
          : null;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, { body, tag: 'health-engine-test' });
        return true;
      }
    } catch {
      /* ServiceWorker недоступен — пробуем Notification напрямую */
    }
    new Notification(title, { body, tag: 'health-engine-test' });
    return true;
  } catch {
    return false;
  }
}

export interface PlannedDueNotification {
  /** Уникальный ключ («note:<id>:<atMs>» / «task:<id>:<atMs>»). */
  key: string;
  source: 'note' | 'task';
  title: string;
  body: string;
  /** Локальное время срабатывания (ms). */
  atMs: number;
}

export interface DueNoteLike {
  id: string;
  title?: string;
  body?: string;
  dueAt?: string | null;
  /** Своё время напоминания заметки, `HH:MM` (локальное); нет/битое → глобальное `noteTime`. */
  remindTime?: string | null;
  /** Дополнительные времена напоминаний заметки (`HH:MM`), до 3 вместе с `remindTime`. */
  remindTimes?: readonly string[] | null;
  /** Повтор заметки: следующие срабатывания после `dueAt` в пределах горизонта. */
  repeat?: 'daily' | 'weekly' | 'monthly' | null;
  /** Заметка под PIN: уведомление не раскрывает заголовок/текст. */
  locked?: boolean;
  deletedAt?: string | null;
}

export interface DueTaskLike {
  id: string;
  title?: string;
  note?: string;
  date?: string;
  time?: string | null;
  reminder?: string | null;
  /** Дополнительные времена напоминаний (`HH:MM`), до 3 вместе с `reminder`. */
  reminders?: readonly string[] | null;
  done?: boolean;
}

export interface PlanDueOptions {
  now?: number;
  notesEnabled: boolean;
  tasksEnabled: boolean;
  notes?: readonly DueNoteLike[];
  tasks?: readonly DueTaskLike[];
  /** Время напоминания о заметках, `HH:MM` (по умолчанию 09:00). */
  noteTime?: string;
  /** Тихие часы: переносить срабатывания заметок/задач на конец интервала. */
  quietEnabled?: boolean;
  quietStart?: string;
  quietEnd?: string;
  /** Отложенные срабатывания: baseKey (`note:<id>:<due>[:<HH:MM>]`, `task:<id>:<date>:<hm>`) → untilMs. */
  snooze?: Record<string, number>;
  limit?: number;
}

function localDateTimeMs(dateIso: string, hour: number, minute: number): number | null {
  if (!isIsoDate(dateIso)) return null;
  const [y, m, d] = dateIso.split('-').map(Number);
  const t = new Date(y, m - 1, d, hour, minute, 0, 0).getTime();
  return Number.isFinite(t) ? t : null;
}

const DEFAULT_NOTE_REMINDER_HM: { hour: number; minute: number } = { hour: 9, minute: 0 };

/**
 * Эффективное время напоминания заметки, нормализованное `HH:MM`:
 * валидное своё `remindTime` заметки → иначе валидное глобальное `noteTime`
 * → иначе 09:00 (`DEFAULT_NOTE_REMINDER_TIME`).
 *
 * Контракт для UI (snooze/чистка устаревших snooze): ключ заметки =
 * `noteSnoozeKey(id, due, noteEffectiveReminderHm(remindTime, prefs.noteTime))`.
 */
export function noteEffectiveReminderHm(remindTime?: string | null, noteTime?: string | null): string {
  return formatHm(parseHm(remindTime) ?? parseHm(noteTime) ?? DEFAULT_NOTE_REMINDER_HM);
}

/* ── Отложенные разовые напоминания (snooze) ───────────────────────── */

function resolveSnoozeStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage ?? null;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function finiteNow(nowMs?: number): number {
  return typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
}

/** Только конечные положительные записи (без проверки срока). */
function validSnoozeEntries(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    out[key] = value;
  }
  return out;
}

/**
 * Только конечные положительные записи. Истёкшие (`until <= now`) отбрасываются,
 * кроме quiet-deferred: если `quietShiftNoResurrect(value, quiet, now) > now`,
 * планировщик ещё перенесёт срабатывание на конец текущих тихих часов.
 */
function pruneSnoozeMap(raw: unknown, nowMs: number, quiet?: QuietHoursPrefs): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(validSnoozeEntries(raw))) {
    if (value <= nowMs && (!quiet || quietShiftNoResurrect(value, quiet, nowMs) <= nowMs)) continue;
    out[key] = value;
  }
  return out;
}

function quietPrefsOf(
  prefs: Pick<FeatureNotifyPrefs, 'quietEnabled' | 'quietStart' | 'quietEnd'> | null | undefined,
): QuietHoursPrefs {
  return {
    quietEnabled: prefs?.quietEnabled === true,
    quietStart: prefs?.quietStart,
    quietEnd: prefs?.quietEnd,
  };
}

/** Тихие часы из сохранённых префов (только чтение storage). */
function currentQuietPrefs(): QuietHoursPrefs {
  return quietPrefsOf(loadFeatureNotifyPrefs());
}

/** Чтение карты snooze без отбрасывания истёкших записей (нужно синку перед сдвигом тихих часов). */
export function readNotifySnoozeRaw(storage?: Storage | null): Record<string, number> {
  const st = resolveSnoozeStorage(storage);
  if (!st || typeof st.getItem !== 'function') return {};
  try {
    const raw = st.getItem(NOTIFY_SNOOZE_KEY);
    if (!raw) return {};
    return validSnoozeEntries(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

/**
 * Чтение карты snooze: битый JSON/мусор → {}, истёкшие записи отбрасываются
 * (кроме ещё активных quiet-deferred, которые sync перенесёт на конец тихих часов).
 * Побочных эффектов нет.
 */
export function readNotifySnooze(storage?: Storage | null, nowMs?: number): Record<string, number> {
  const st = resolveSnoozeStorage(storage);
  if (!st || typeof st.getItem !== 'function') return {};
  try {
    const raw = st.getItem(NOTIFY_SNOOZE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    const valid = validSnoozeEntries(parsed);
    const now = finiteNow(nowMs);
    // Быстрый путь: все записи ещё в будущем — префы тихих часов не нужны.
    let hasExpired = false;
    for (const value of Object.values(valid)) {
      if (value <= now) {
        hasExpired = true;
        break;
      }
    }
    if (!hasExpired) return valid;
    return pruneSnoozeMap(parsed, now, currentQuietPrefs());
  } catch {
    return {};
  }
}

/**
 * Чтение карты snooze для синка + best-effort чистка истёкших записей.
 * Quiet-deferred записи (которые ещё переносятся на конец текущих тихих часов)
 * сохраняются; чистятся только действительно прошедшие. Само чтение sync
 * по-прежнему не побочное — запись лишь best-effort явная.
 */
function readSnoozeForSync(storage: Storage | null, prefs: FeatureNotifyPrefs): Record<string, number> {
  const raw = readNotifySnoozeRaw(storage);
  const nowMs = Date.now();
  const pruned = pruneSnoozeMap(raw, nowMs, quietPrefsOf(prefs));
  if (JSON.stringify(pruned) !== JSON.stringify(raw)) writeNotifySnooze(pruned, storage, nowMs);
  return pruned;
}

/** Чтение карты для изменения: отличает сбой getItem от пустого/битого значения. */
function readSnoozeForMutation(st: Storage | null, nowMs: number): { ok: boolean; map: Record<string, number> } {
  if (!st || typeof st.getItem !== 'function') return { ok: false, map: {} };
  let raw: string | null;
  try {
    raw = st.getItem(NOTIFY_SNOOZE_KEY);
  } catch {
    return { ok: false, map: {} };
  }
  if (!raw) return { ok: true, map: {} };
  try {
    return { ok: true, map: pruneSnoozeMap(JSON.parse(raw) as unknown, nowMs, currentQuietPrefs()) };
  } catch {
    // Битый JSON: валидной карты нет, но сам getItem не падал — можно записать заново.
    return { ok: true, map: {} };
  }
}

/**
 * Запись карты snooze с честным итогом: `false` — хранилище не приняло данные
 * (квота/приватный режим/нет storage). Истёкшие записи вычищаются перед записью,
 * но quiet-deferred (ещё переносимые на конец текущих тихих часов) сохраняются.
 */
export function writeNotifySnooze(map: Record<string, number>, storage?: Storage | null, nowMs?: number): boolean {
  const st = resolveSnoozeStorage(storage);
  if (!st || typeof st.setItem !== 'function') return false;
  try {
    const now = finiteNow(nowMs);
    st.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify(pruneSnoozeMap(map, now, currentQuietPrefs())));
    return true;
  } catch {
    return false;
  }
}

/** Отложить напоминание `key` до `untilMs`; false — невалидные аргументы/сбой хранилища (без записи). */
export function setNotifySnooze(key: string, untilMs: number, storage?: Storage | null, nowMs?: number): boolean {
  if (
    typeof key !== 'string' ||
    key.length === 0 ||
    typeof untilMs !== 'number' ||
    !Number.isFinite(untilMs) ||
    untilMs <= 0
  ) {
    return false;
  }
  const now = finiteNow(nowMs);
  const st = resolveSnoozeStorage(storage);
  if (!st || typeof st.setItem !== 'function') return false;
  const { ok, map } = readSnoozeForMutation(st, now);
  if (!ok) return false;
  map[key] = untilMs;
  return writeNotifySnooze(map, st, now);
}

/** Снять отложенное напоминание `key` (остальные записи сохраняются, истёкшие чистятся). */
export function clearNotifySnooze(key: string, storage?: Storage | null, nowMs?: number): boolean {
  const now = finiteNow(nowMs);
  const st = resolveSnoozeStorage(storage);
  if (!st || typeof st.setItem !== 'function') return false;
  const { ok, map } = readSnoozeForMutation(st, now);
  if (!ok) return false;
  if (typeof key === 'string' && key.length > 0) delete map[key];
  return writeNotifySnooze(map, st, now);
}

/**
 * Базовый ключ snooze заметки:
 *  • `hm` — валидное `HH:MM` (своё/эффективное время напоминания) → `note:<id>:<due>:<HH:MM>`;
 *  • `hm` не передан/null/битый → легаси-ключ `note:<id>:<due>` (совместимость
 *    со старыми записями и вызовами без времени).
 * Смена времени заметки меняет time-keyed ключ, поэтому старая отложка не
 * перекрывает новое время.
 */
export function noteSnoozeKey(id: string, due: string, hm?: string | null): string {
  const base = `note:${id}:${String(due ?? '').slice(0, 10)}`;
  const parsed = parseHm(hm);
  return parsed ? `${base}:${formatHm(parsed)}` : base;
}

/** Базовый ключ snooze задачи: `task:<id>:<date YYYY-MM-DD>:<HH:MM>`. */
export function taskSnoozeKey(id: string, date: string, hm: string): string {
  const parsed = parseHm(hm);
  const time = parsed
    ? `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}`
    : String(hm ?? '').trim();
  return `task:${id}:${String(date ?? '').slice(0, 10)}:${time}`;
}

/** Базовый ключ snooze канала тренера: `coach:<key из planCoachReminders>`. */
export function coachSnoozeKey(key: string): string {
  return `coach:${String(key ?? '')}`;
}

function validSnoozeUntil(snooze: Record<string, number> | undefined, key: string): number | null {
  if (!snooze) return null;
  const until = snooze[key];
  if (typeof until !== 'number' || !Number.isFinite(until) || until <= 0) return null;
  return until;
}

/**
 * Одна семантика snooze для заметок/задач/канала тренера: если отложенное
 * время `until` позже raw-срабатывания, кандидат — `until` (даже если `until`
 * уже в прошлом — его отсеет проверка `<= now`/тихие часы; так snooze
 * «поднимает» уже прошедшее сегодня напоминание и переживает resync внутри
 * тихих часов). Иначе — raw.
 */
function snoozedCandidateAt(rawAtMs: number, baseKey: string, snooze: Record<string, number> | undefined): number {
  const until = validSnoozeUntil(snooze, baseKey);
  if (until == null) return rawAtMs;
  if (until > rawAtMs) return until;
  return rawAtMs;
}

/**
 * Snooze заметки: приоритет у нового time-keyed ключа
 * (`note:<id>:<due>:<HH:MM>` по эффективному времени); если такой записи нет —
 * читается легаси-ключ `note:<id>:<due>` (совместимость со старыми записями).
 * При смене `remindTime` старый time-keyed ключ не совпадает с новым, поэтому
 * отложка не перекрывает новое время.
 */
function noteSnoozedCandidateAt(
  rawAtMs: number,
  id: string,
  due: string,
  hm: string,
  snooze: Record<string, number> | undefined,
): number {
  const timeKeyedUntil = validSnoozeUntil(snooze, noteSnoozeKey(id, due, hm));
  if (timeKeyedUntil != null) return timeKeyedUntil > rawAtMs ? timeKeyedUntil : rawAtMs;
  return snoozedCandidateAt(rawAtMs, noteSnoozeKey(id, due), snooze);
}

export interface PlanDueNotificationsInfo {
  /** Успели в лимит (отсортированы по времени, затем по ключу). */
  planned: PlannedDueNotification[];
  /** Кандидаты после фильтров (прошедшие/тихие часы/snooze) до среза по лимиту. */
  total: number;
  /** Сколько кандидатов сверх лимита не попало в `planned`. */
  truncated: number;
}

/**
 * Чистое планирование ближайших напоминаний + честная метаинформация о лимите.
 * `total` — кандидаты после фильтров (тихие часы/snooze уже применены, прошедшие
 * не считаются), `truncated` — сколько из них не поместилось в `limit`
 * (по умолчанию 60, максимум 200).
 */
export function planDueNotificationsInfo(opts: PlanDueOptions): PlanDueNotificationsInfo {
  const now = Number.isFinite(opts.now) ? Number(opts.now) : Date.now();
  const requestedLimit = Math.trunc(opts.limit ?? 60);
  const limit = Number.isFinite(requestedLimit) ? Math.max(0, Math.min(200, requestedLimit)) : 60;
  const out: PlannedDueNotification[] = [];
  const noteTime = parseHm(opts.noteTime) ?? DEFAULT_NOTE_REMINDER_HM;
  const quiet: QuietHoursPrefs = {
    quietEnabled: opts.quietEnabled === true,
    quietStart: opts.quietStart,
    quietEnd: opts.quietEnd,
  };

  if (opts.notesEnabled && Array.isArray(opts.notes)) {
    for (const n of opts.notes) {
      if (!n || !n.id || n.deletedAt) continue;
      const due = typeof n.dueAt === 'string' ? n.dueAt.slice(0, 10) : '';
      if (!due) continue;
      // Несколько напоминаний заметки: все валидные времена (remindTimes + remindTime),
      // иначе глобальное noteTime. Дубли и битые значения отбрасываются.
      const hmList: { hour: number; minute: number }[] = [];
      const rawTimes: readonly (string | null | undefined)[] = [
        ...(Array.isArray(n.remindTimes) ? n.remindTimes : []),
        n.remindTime ?? '',
      ];
      for (const raw of rawTimes) {
        const parsed = parseHm(raw);
        if (parsed && !hmList.some((x) => x.hour === parsed.hour && x.minute === parsed.minute)) hmList.push(parsed);
      }
      if (hmList.length === 0) hmList.push(noteTime);
      hmList.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
      const locked = n.locked === true;
      const title = (n.title || '').trim() || 'Заметка со сроком';
      const notifTitle = locked ? 'Заметка: Заблокировано' : `Заметка: ${title}`.slice(0, 120);
      const notifBody = locked
        ? 'Заблокированная заметка — откройте приложение, чтобы разблокировать'
        : (n.body || '').trim().slice(0, 140) || 'Срок заметки — откройте и проверьте, всё ли сделано';
      const repeat = n.repeat === 'daily' || n.repeat === 'weekly' || n.repeat === 'monthly' ? n.repeat : null;
      const seenKeys = new Set<string>();
      const pushOccurrence = (occDue: string, recurring: boolean): void => {
        for (const hm of hmList) {
          const rawAtMs = localDateTimeMs(occDue, hm.hour, hm.minute);
          if (rawAtMs == null) continue;
          const hmText = formatHm(hm);
          // snooze-ключ — по дате и времени срабатывания (как и раньше).
          const candidateAt = noteSnoozedCandidateAt(rawAtMs, n.id, occDue, hmText, opts.snooze);
          const atMs = quietShiftNoResurrect(candidateAt, quiet, now);
          if (atMs <= now) continue;
          // Разные времена/срабатывания после тихих часов могли слиться в один
          // момент — не дублируем уведомление и его id для той же заметки.
          // Обычная заметка сохраняет прежний ключ `note:<id>:<atMs>`; повторяющаяся
          // добавляет дату срабатывания, чтобы ключи разных дней не совпадали.
          const key = recurring ? `note:${n.id}:${occDue}:${atMs}` : `note:${n.id}:${atMs}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          out.push({ key, source: 'note', title: notifTitle, body: notifBody, atMs });
        }
      };
      if (repeat) {
        const today = localIsoDate(new Date(now));
        for (const occDue of noteOccurrenceDates({ dueAt: due, repeat }, today)) {
          pushOccurrence(occDue, true);
        }
      } else {
        pushOccurrence(due, false);
      }
    }
  }

  if (opts.tasksEnabled && Array.isArray(opts.tasks)) {
    const seenTaskKeys = new Set<string>();
    for (const t of opts.tasks) {
      if (!t || !t.id || t.done) continue;
      const date = typeof t.date === 'string' ? t.date.slice(0, 10) : '';
      if (!date) continue;
      // Несколько напоминаний задачи: все валидные времена (reminders + reminder),
      // иначе время самой задачи. Дубли и невалидные значения отбрасываются.
      const hmList: { hour: number; minute: number }[] = [];
      const rawList = [...(Array.isArray(t.reminders) ? t.reminders : []), t.reminder ?? ''];
      for (const raw of rawList) {
        const parsed = parseHm(raw);
        if (parsed && !hmList.some((x) => x.hour === parsed.hour && x.minute === parsed.minute)) hmList.push(parsed);
      }
      if (hmList.length === 0) {
        const fallback = parseHm(t.time);
        if (fallback) hmList.push(fallback);
      }
      hmList.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
      const title = (t.title || '').trim() || 'Задача';
      for (const hm of hmList) {
        const rawAtMs = localDateTimeMs(date, hm.hour, hm.minute);
        if (rawAtMs == null) continue;
        const hmText = `${String(hm.hour).padStart(2, '0')}:${String(hm.minute).padStart(2, '0')}`;
        const candidateAt = snoozedCandidateAt(rawAtMs, taskSnoozeKey(t.id, date, hmText), opts.snooze);
        const atMs = quietShiftNoResurrect(candidateAt, quiet, now);
        if (atMs <= now) continue;
        // Разные времена после тихих часов/перевода часов могут слиться в один
        // момент — не дублируем уведомление и его id.
        const dueKey = `task:${t.id}:${atMs}`;
        if (seenTaskKeys.has(dueKey)) continue;
        seenTaskKeys.add(dueKey);
        out.push({
          key: dueKey,
          source: 'task',
          title: `Задача: ${title}`.slice(0, 120),
          body: (t.note || '').trim().slice(0, 140) || 'Пора выполнить задачу из календаря',
          atMs,
        });
      }
    }
  }

  out.sort((a, b) => a.atMs - b.atMs || a.key.localeCompare(b.key));
  const planned = out.slice(0, limit);
  return { planned, total: out.length, truncated: Math.max(0, out.length - planned.length) };
}

/**
 * Чистое планирование ближайших напоминаний (массив, как раньше).
 *  • заметка: срок — дата (`YYYY-MM-DD`), напоминание в своём `remindTime`, иначе в
 *    глобальном `noteTime` (по умолчанию 09:00) по местному времени;
 *  • задача: дата + `reminder` (или `time`), выполненные и без времени пропускаются;
 *  • snooze (`opts.snooze`): отложенное время `until > rawAtMs` становится
 *    кандидатом (в т.ч. для уже прошедшего сегодня raw-напоминания); разово — после `until` не повторяется;
 *  • срабатывания, попавшие в тихие часы, переносятся на время их окончания (и snooze-кандидат тоже),
 *    но только если этот конец ещё впереди (вчерашнее сырое не «воскрешается»);
 *  • прошедшие моменты не планируются (не «догоняем» пользователя пачкой).
 * Метаинформация о лимите — в `planDueNotificationsInfo`.
 */
export function planDueNotifications(opts: PlanDueOptions): PlannedDueNotification[] {
  return planDueNotificationsInfo(opts).planned;
}

function readTrackedIds(): number[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(NOTIFY_DUE_IDS_KEY) : null;
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is number => Number.isInteger(x) && (x as number) >= NOTIFY_DUE_ID_BASE);
  } catch {
    return [];
  }
}

function writeTrackedIds(ids: number[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
}

export interface CoachSyncSummary {
  /** Сколько напоминаний тренера реально поставлено в 730000+. */
  scheduled: number;
  /** Сколько задач со временем в будущем (после тихих часов). */
  planned: number;
  /** Есть ли у задач время вообще — чтобы честно отличить «всё уже прошло». */
  hasTimed: boolean;
  /** Сколько подходящих напоминаний не попало в план (лимит канала и/или уже прошли); нет поля при 0. */
  truncated?: number;
}

export interface SyncDueResult {
  /** Всего поставлено напоминаний (заметки/задачи core + канал тренера). */
  scheduled: number;
  platform: 'native' | 'web';
  permission: NotifyPermission;
  /** Итог канала тренера (730000+), если he_coach_reminders.enabled. */
  coach?: CoachSyncSummary;
  /** Сколько напоминаний заметок/задач не поместилось в лимит планировщика; нет поля при 0. */
  dueTruncated?: number;
}

const ls = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/** Таймеры web-режима (работают, пока приложение открыто). */
let webTimers: ReturnType<typeof setTimeout>[] = [];

function clearWebTimers(): void {
  for (const t of webTimers) {
    try {
      clearTimeout(t);
    } catch {
      /* ignore */
    }
  }
  webTimers = [];
}

/**
 * Пересобрать расписание напоминаний о заметках/задачах.
 * Вызывается после сохранения заметки/задачи и при смене настроек.
 * Безопасна для частых вызовов; ошибки не бросает. Вызовы сериализуются:
 * параллельные cancel/schedule гоняли бы одни и те же id.
 */
let syncChain: Promise<unknown> = Promise.resolve();

export function syncDueNotifications(): Promise<SyncDueResult> {
  const run = (): Promise<SyncDueResult> => runSyncDueNotifications();
  const next = syncChain.then(run, run);
  syncChain = next.catch(() => undefined);
  return next;
}

let queuedSyncTimer: ReturnType<typeof setTimeout> | null = null;
let queuedSyncWaiters: Array<(result: SyncDueResult | null) => void> = [];

function flushQueuedSyncWaiters(result: SyncDueResult | null): void {
  const waiters = queuedSyncWaiters;
  queuedSyncWaiters = [];
  for (const waiter of waiters) {
    try {
      waiter(result);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Отложенная пересборка расписания для частых правок (планер/заметки):
 * несколько сохранений подряд схлопываются в один пересчёт, а не дёргают
 * cancel/schedule нативных уведомлений на каждое изменение.
 *
 * Возвращает промис с результатом фактической пересборки (или null при сбое):
 * вызывающий UI может показать честный итог, не запуская второй синк.
 */
export function queueDueNotificationSync(delayMs = 350): Promise<SyncDueResult | null> {
  const promise = new Promise<SyncDueResult | null>((resolve) => {
    queuedSyncWaiters.push(resolve);
  });
  try {
    if (queuedSyncTimer) clearTimeout(queuedSyncTimer);
  } catch {
    /* ignore */
  }
  const runQueuedSync = () => {
    const waiters = queuedSyncWaiters;
    queuedSyncWaiters = [];
    void syncDueNotifications().then(
      (res) => {
        for (const waiter of waiters) {
          try {
            waiter(res);
          } catch {
            /* ignore */
          }
        }
      },
      () => {
        for (const waiter of waiters) {
          try {
            waiter(null);
          } catch {
            /* ignore */
          }
        }
      },
    );
  };
  try {
    queuedSyncTimer = setTimeout(
      () => {
        queuedSyncTimer = null;
        runQueuedSync();
      },
      Math.max(0, Number(delayMs) || 0),
    );
  } catch {
    queuedSyncTimer = null;
    runQueuedSync();
  }
  return promise;
}

/** Только для тестов: снять отложенный таймер очереди. */
export function _resetQueuedDueNotificationSyncForTests(): void {
  if (queuedSyncTimer) {
    try {
      clearTimeout(queuedSyncTimer);
    } catch {
      /* ignore */
    }
  }
  queuedSyncTimer = null;
  flushQueuedSyncWaiters(null);
}

let dueVisibilityHandler: (() => void) | null = null;
let dueVisibilityTimer: ReturnType<typeof setTimeout> | null = null;
const DUE_VISIBILITY_DEBOUNCE_MS = 300;

/**
 * Запуск пересборки разовых напоминаний (заметки/задачи) после старта приложения:
 * сразу при вызове (если мастер включён) и при возврате на вкладку
 * (visibilitychange → visible, с debounce). Нужен, чтобы web-таймеры
 * пересоздавались после перезагрузки страницы, а не терялись до следующей правки.
 */
export function initDueNotificationsSync(): void {
  if (isMasterNotificationsEnabled()) {
    // Сначала пересобираем заметки/задачи/канал тренера, затем — остальные
    // каналы: последовательно, чтобы не дёргать проверку разрешения параллельно.
    void syncDueNotifications()
      .catch(() => undefined)
      .then(() => rescheduleStoredReminderAlarms())
      .catch(() => undefined);
  } else {
    // Мастер выключен: в системе могли остаться будильники любого канала
    // (взвешивание/еда/тренировка 42000+, инъекции 41000+, тренер 730000+,
    // отдых 8801, силовой план 640000+, ББ-авто 650000+, единоборства 660000+,
    // заметки/задачи 690000+). Снимаем все
    // через cancelAllUserNotifications — он же чистит tracked/SS/BB/combat/studio/protocol-ключи,
    // расписание единоборств и гасит
    // he_coach_reminders, чтобы UI не показывал включённый канал при выключенном
    // мастере. Сбой отмены оставляет id/ключи до следующего запуска.
    void cancelAllUserNotifications().catch(() => undefined);
  }
  if (typeof document === 'undefined' || dueVisibilityHandler) return;
  const handler = () => {
    try {
      if (document.visibilityState !== 'visible') return;
      if (!isMasterNotificationsEnabled()) return;
      if (dueVisibilityTimer) {
        try {
          clearTimeout(dueVisibilityTimer);
        } catch {
          /* ignore */
        }
      }
      dueVisibilityTimer = setTimeout(() => {
        dueVisibilityTimer = null;
        if (!isMasterNotificationsEnabled()) return;
        void syncDueNotifications().catch(() => undefined);
      }, DUE_VISIBILITY_DEBOUNCE_MS);
    } catch {
      /* ignore */
    }
  };
  dueVisibilityHandler = handler;
  try {
    document.addEventListener('visibilitychange', handler);
  } catch {
    /* ignore */
  }
}

/** Только для тестов: снять visibilitychange-слушатель и отложенный таймер. */
export function _resetDueNotificationsSyncForTests(): void {
  if (dueVisibilityTimer) {
    try {
      clearTimeout(dueVisibilityTimer);
    } catch {
      /* ignore */
    }
  }
  dueVisibilityTimer = null;
  if (dueVisibilityHandler && typeof document !== 'undefined') {
    try {
      document.removeEventListener('visibilitychange', dueVisibilityHandler);
    } catch {
      /* ignore */
    }
  }
  dueVisibilityHandler = null;
}

/**
 * Поколение пересборки разовых напоминаний. cancelAllUserNotifications и
 * cancelDueNotifications увеличивают его, чтобы уже запущенный sync не
 * допланировал id после отмены (мастер выключили во время синка).
 */
let dueSyncEpoch = 0;

async function runSyncDueNotifications(): Promise<SyncDueResult> {
  let cap: NotifyCapability;
  try {
    cap = await getNotifyCapability();
  } catch {
    cap = { platform: 'web', permission: 'unsupported', supported: false, background: false };
  }
  // Каждый запуск получает своё поколение: отмена/новый синк меняет epoch,
  // и этот запуск перестаёт иметь право писать tracked ids/планировать.
  const epoch = ++dueSyncEpoch;
  const master = isMasterNotificationsEnabled();
  const prefs = loadFeatureNotifyPrefs();
  const snooze = readSnoozeForSync(ls(), prefs);
  const tracked = readTrackedIds();
  clearWebTimers();

  // Единственный владелец напоминаний о задачах: если тренер включил
  // напоминания в «Неделе» (канал 730000+, he_coach_reminders), core на
  // native пересобирает их диапазон и не ставит задачи дублем в 690000+.
  // Но на web/TG канал тренера — честный no-op (фоновой доставки нет), поэтому
  // там задачи остаются в core-канале (web-таймеры): иначе устаревший флаг
  // тренера молча гасил бы напоминания о задачах. Старые tracked id (включая
  // прежние задачи) всё равно снимаются ниже, а заметки продолжают планироваться
  // в своём диапазоне.
  const coachEnabled = readCoachReminderSettings(ls()).enabled;
  const notesEnabled = prefs.notes;
  const tasksEnabled = prefs.tasks && !(coachEnabled && cap.platform === 'native');
  const coachActive = master && coachEnabled;
  const anyActive = notesEnabled || tasksEnabled || coachActive;

  const cancelNative = async (): Promise<boolean> => {
    if (cap.platform !== 'native' || tracked.length === 0) return true;
    try {
      const { cancelScheduledReminders } = await import('./native-bridge');
      await cancelScheduledReminders(tracked);
    } catch {
      // Сбой отмены: tracked ids не чистим — следующий синк повторит отмену.
      return false;
    }
    if (epoch === dueSyncEpoch) writeTrackedIds([]);
    return true;
  };

  const cancelCoachRange = async () => {
    if (cap.platform !== 'native') return;
    try {
      const { cancelScheduledReminders } = await import('./native-bridge');
      await cancelScheduledReminders(coachReminderIdRange());
    } catch {
      /* ignore */
    }
  };

  if (!master || !anyActive || !cap.supported || cap.permission !== 'granted') {
    const trackedCancelled = await cancelNative();
    // Мастер выключен/канал тренера выключен/нет разрешения — старый диапазон
    // 730000+ не должен остаться в системе.
    await cancelCoachRange();
    // Ранее загруженные web push задания тоже снимаем: push-сервер не должен
    // доставлять напоминания при выключенных уведомлениях/потере разрешения.
    try {
      const webPush = await import('./web-push');
      if (webPush.isWebPushEnabled()) await webPush.clearWebPushJobs();
    } catch {
      /* ignore */
    }
    // Если отменять было нечего (web/TG или пустой список) или отмена прошла —
    // чистим tracked-хвост; при сбое native-отмены id остаются до следующего синка.
    if ((!master || !anyActive) && trackedCancelled && epoch === dueSyncEpoch) {
      writeTrackedIds([]);
    }
    return {
      scheduled: 0,
      platform: cap.platform,
      permission: cap.permission,
      ...(coachEnabled ? { coach: { scheduled: 0, planned: 0, hasTimed: false } } : {}),
    };
  }

  let notes: DueNoteLike[] = [];
  let tasks: DueTaskLike[] = [];
  try {
    if (notesEnabled) {
      const mod = await import('../engines/coach/coach-notes.engine');
      const res = mod.readCoachNotesResult(ls());
      notes = (res?.store?.items ?? []) as unknown as DueNoteLike[];
    }
  } catch {
    notes = [];
  }
  try {
    if (tasksEnabled) {
      const mod = await import('../engines/coach/coach-planner.engine');
      const st = mod.readCoachPlanner(ls());
      tasks = (st?.items ?? []) as unknown as DueTaskLike[];
    }
  } catch {
    tasks = [];
  }

  // Канал тренера: те же правила, что были в CoachWeekView (только незакрытые
  // задачи со временем, начиная с сегодня, разово на дату+время), плюс тихие
  // часы из общих префов. Планирование — чистое; планировщик ниже только
  // раскладывает готовые atMs по фиксированным id 730000+.
  let coachItems: Array<{ title: string; body: string; atMs: number }> = [];
  let coachHasTimed = false;
  let coachTruncated = 0;
  if (coachEnabled) {
    try {
      const [plannerMod, weekMod] = await Promise.all([
        import('../engines/coach/coach-planner.engine'),
        import('../engines/coach/coach-week.engine'),
      ]);
      const st = plannerMod.readCoachPlanner(ls());
      const coachTasks = (st?.items ?? []) as unknown as import('../engines/coach/coach-planner.engine').CoachTask[];
      const today = localIsoDate();
      const now = Date.now();
      // Без now: сегодняшние прошедшие напоминания не отбрасываем здесь — их
      // «спасает» quietShiftNoResurrect (конец тихих часов ещё впереди) или
      // snooze; вчерашние отсекаются по date >= today, а всё оставшееся в
      // прошлом — проверкой atMs <= now ниже.
      // Берём ВСЕХ кандидатов (без среза по лимиту), чтобы отсеять прошедшие/
      // тихие/отложенные до применения лимита плана: иначе уже прошедшие
      // сегодня занимали бы слоты будущих напоминаний.
      const coachCandidates = weekMod.collectCoachReminderCandidates(coachTasks, { today });
      const quiet: QuietHoursPrefs = {
        quietEnabled: prefs.quietEnabled === true,
        quietStart: prefs.quietStart,
        quietEnd: prefs.quietEnd,
      };
      const shifted: typeof coachCandidates = [];
      for (const item of coachCandidates) {
        // Snooze канала тренера: тот же контракт, что у заметок/задач, базовый
        // ключ coachSnoozeKey(item.key) (`coach:<key>` из planCoachReminders).
        const candidateAt = snoozedCandidateAt(item.atMs, coachSnoozeKey(item.key), snooze);
        const atMs = quietShiftNoResurrect(candidateAt, quiet, now);
        if (atMs > now) shifted.push({ ...item, atMs });
      }
      // Лимит плана канала — как planCoachReminders по умолчанию (20), а не
      // весь диапазон id 730000+ (50): больше 20 напоминаний тренера не планируем.
      // Хронологический порядок после сдвигов + дедуп слившихся моментов.
      // Стабильная сортировка по моменту: равные времена сохраняют порядок задач.
      shifted.sort((a, b) => a.atMs - b.atMs);
      const shiftedUnique: typeof shifted = [];
      const seenCoachKeys = new Set<string>();
      for (const item of shifted) {
        // Разные задачи с одинаковым названием/датой в один момент — разные
        // уведомления; сливаем только времена одной задачи (body = её название).
        const k = `${item.date}|${item.body}|${item.atMs}`;
        if (seenCoachKeys.has(k)) continue;
        seenCoachKeys.add(k);
        shiftedUnique.push(item);
      }
      coachItems = shiftedUnique.slice(0, weekMod.DEFAULT_COACH_REMINDER_LIMIT);
      coachHasTimed = coachCandidates.length > 0;
      // Честно: `planned + truncated` = все валидные кандидаты (`total`):
      // срез по лимиту плана + кандидаты, отсеянные тихими часами/прошедшим.
      coachTruncated = Math.max(0, coachCandidates.length - coachItems.length);
    } catch {
      coachItems = [];
      coachHasTimed = false;
      coachTruncated = 0;
    }
  }

  const dueInfo = planDueNotificationsInfo({
    notesEnabled,
    tasksEnabled,
    notes,
    tasks,
    noteTime: prefs.noteTime,
    quietEnabled: prefs.quietEnabled === true,
    quietStart: prefs.quietStart,
    quietEnd: prefs.quietEnd,
    snooze,
  });
  const planned = dueInfo.planned;
  const truncationFields = dueInfo.truncated > 0 ? { dueTruncated: dueInfo.truncated } : {};

  const coachSummary: CoachSyncSummary | undefined = coachEnabled
    ? {
        scheduled: 0,
        planned: coachItems.length,
        hasTimed: coachHasTimed,
        ...(coachTruncated > 0 ? { truncated: coachTruncated } : {}),
      }
    : undefined;

  if (cap.platform === 'native') {
    const trackedCancelled = await cancelNative();
    // Старый диапазон тренера снимаем целиком перед пересборкой: так не
    // остаётся хвостов от удалённых задач и отключённого канала.
    await cancelCoachRange();
    const ids: number[] = [];
    let scheduled = 0;
    const coachIds: number[] = [];
    let coachScheduled = 0;
    const abort = async (bridge: typeof import('./native-bridge')) => {
      const toCancel = [...ids, ...coachIds];
      if (toCancel.length === 0) return;
      try {
        await bridge.cancelScheduledReminders(toCancel);
      } catch {
        /* ignore */
      }
    };
    try {
      const bridge = await import('./native-bridge');
      for (let i = 0; i < planned.length; i++) {
        if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled()) {
          // Мастер выключили/отменили, пока шёл синк — не планируем новые id.
          await abort(bridge);
          return {
            scheduled: 0,
            platform: 'native',
            permission: cap.permission,
            ...truncationFields,
            ...(coachSummary ? { coach: { ...coachSummary, scheduled: 0 } } : {}),
          };
        }
        const item = planned[i];
        const id = NOTIFY_DUE_ID_BASE + i;
        const ok = await bridge.scheduleLocalNotificationAt(id, item.title, item.body, item.atMs);
        if (ok) {
          ids.push(id);
          scheduled += 1;
        }
      }
      if (coachEnabled) {
        for (let i = 0; i < coachItems.length; i++) {
          if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled() || !readCoachReminderSettings(ls()).enabled) {
            await abort(bridge);
            return {
              scheduled: 0,
              platform: 'native',
              permission: cap.permission,
              ...truncationFields,
              ...(coachSummary ? { coach: { ...coachSummary, scheduled: 0 } } : {}),
            };
          }
          if (i >= COACH_REMINDER_ID_COUNT) break;
          const item = coachItems[i];
          const id = COACH_REMINDER_ID_BASE + i;
          const ok = await bridge.scheduleLocalNotificationAt(id, item.title, item.body, item.atMs);
          if (ok) {
            coachIds.push(id);
            coachScheduled += 1;
          }
        }
      }
    } catch {
      /* ignore */
    }
    if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled()) {
      try {
        const bridge = await import('./native-bridge');
        const toCancel = [...ids, ...coachIds];
        if (toCancel.length > 0) await bridge.cancelScheduledReminders(toCancel);
      } catch {
        /* ignore */
      }
      return {
        scheduled: 0,
        platform: 'native',
        permission: cap.permission,
        ...truncationFields,
        ...(coachSummary ? { coach: { ...coachSummary, scheduled: 0 } } : {}),
      };
    }
    // Если отмена старых id не удалась — не теряем их: следующий синк снова
    // попробует снять и старые, и только что поставленные.
    writeTrackedIds(trackedCancelled ? ids : Array.from(new Set([...tracked, ...ids])));
    return {
      scheduled: scheduled + coachScheduled,
      platform: 'native',
      permission: cap.permission,
      ...truncationFields,
      ...(coachSummary ? { coach: { ...coachSummary, scheduled: coachScheduled } } : {}),
    };
  }

  // Web/TG: фоновых уведомлений нет — ставим таймеры только на ближайшие 24 ч,
  // пока приложение открыто (честно отражено в UI статуса).
  // Мастер могли выключить/отменить, пока шли await'ы выше — не планируем.
  if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled()) {
    clearWebTimers();
    return {
      scheduled: 0,
      platform: 'web',
      permission: cap.permission,
      ...truncationFields,
      ...(coachSummary ? { coach: { ...coachSummary, scheduled: 0 } } : {}),
    };
  }
  let scheduled = 0;
  // Если пользователь включил Web Push — план уходит на push-сервер
  // (edge-функция push-dispatch доставит его в фоне и при закрытой вкладке),
  // а локальные таймеры не ставим, чтобы не дублировать уведомления.
  let webPushActive = false;
  try {
    const webPush = await import('./web-push');
    // Пропускаем локальные таймеры только если push реально доступен и план
    // успешно загружен; иначе (нет VAPID/токена/сервер вернул ошибку) — таймеры.
    if (webPush.isWebPushEnabled() && webPush.getWebPushCapability().supported) {
      const jobs = [
        ...planned.map((item) => ({
          key: String(item.key || `${item.atMs}`),
          title: String(item.title || ''),
          body: String(item.body || ''),
          atMs: Number(item.atMs),
        })),
        ...(coachEnabled
          ? coachItems.map((item) => ({
              key: `coach:${Number(item.atMs)}:${String(item.title || '')}:${String(item.body || '')}`.slice(0, 120),
              title: String(item.title || ''),
              body: String(item.body || ''),
              atMs: Number(item.atMs),
            }))
          : []),
        // Дополнительные каналы (например, дневник поддержки БАД, F-10).
        ...webPush.collectWebPushProviderJobs(Date.now()),
      ];
      const pushRes = await webPush.syncWebPushJobs(jobs);
      webPushActive = pushRes.ok;
    }
  } catch {
    /* модуль web-push недоступен — остаёмся на локальных таймерах */
  }
  const horizon = Date.now() + 24 * 3600 * 1000;
  if (!webPushActive) {
    for (const item of planned) {
      if (item.atMs > horizon) continue;
      const delay = item.atMs - Date.now();
      if (delay <= 0) continue;
      const timer = setTimeout(
        () => {
          void sendTestNotification(item.title, item.body);
        },
        Math.min(delay, 2_000_000_000),
      );
      webTimers.push(timer);
      scheduled += 1;
    }
  }
  // В web/TG напоминания тренера — честный no-op: фоновой доставки нет,
  // поэтому scheduled=0, а planned/hasTimed показывают, что было в плане.
  return {
    scheduled,
    platform: 'web',
    permission: cap.permission,
    ...truncationFields,
    ...(coachSummary ? { coach: { ...coachSummary, scheduled: 0 } } : {}),
  };
}

/**
 * Снять все запланированные разовые напоминания из этого блока.
 * trackedOverride — id, уже убранные из хранилища вызывающим кодом (например,
 * «Очистить дневники» удаляет ключ синхронно), чтобы всё равно их отменить.
 */
export async function cancelDueNotifications(trackedOverride?: number[], epochToken?: number): Promise<void> {
  const myEpoch = epochToken ?? ++dueSyncEpoch;
  const tracked = trackedOverride && trackedOverride.length > 0 ? trackedOverride : readTrackedIds();
  clearWebTimers();
  if (tracked.length === 0) return;
  try {
    const bridge = await import('./native-bridge');
    await bridge.cancelScheduledReminders(tracked);
  } catch {
    // Сбой отмены: tracked ids не чистим — следующий синк повторит отмену.
    return;
  }
  // Не затираем tracked ids, если за время await уже стартовал новый синк/отмена.
  if (dueSyncEpoch === myEpoch) writeTrackedIds([]);
}

const PHARMA_REMINDERS_KEY = 'he_pharma_remind_v1';

interface StoredPharmaReminders {
  enabled: boolean;
  hour: number;
  minute: number;
  days: number[];
}

/** Чтение сохранённых напоминаний о днях инъекций (тот же контракт, что pharma-reminders). */
function readStoredPharmaReminders(): StoredPharmaReminders {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PHARMA_REMINDERS_KEY) : null;
    if (!raw) return { enabled: false, hour: 9, minute: 0, days: [] };
    const p = JSON.parse(raw) as Record<string, unknown> | null;
    if (!p || typeof p !== 'object') return { enabled: false, hour: 9, minute: 0, days: [] };
    let hour = 9;
    let minute = 0;
    if (typeof p.time === 'string') {
      const m = /^(\d{1,2}):(\d{2})$/.exec(p.time.trim());
      if (m) {
        hour = Math.max(0, Math.min(23, parseInt(m[1], 10)));
        minute = Math.max(0, Math.min(59, parseInt(m[2], 10)));
      }
    }
    const days = Array.isArray(p.days)
      ? Array.from(
          new Set(p.days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)),
        ).sort((a, b) => a - b)
      : [0, 3];
    return { enabled: p.enabled === true, hour, minute, days };
  } catch {
    return { enabled: false, hour: 9, minute: 0, days: [] };
  }
}

export interface RescheduleStoredRemindersResult {
  /** Сколько поставлено напоминаний-параметров (42000+) в этот запуск. */
  params: number;
  /** Сколько поставлено напоминаний курса (41000+) в этот запуск. */
  pharma: number;
  /** Удалось ли пересобрать напоминания силового плана (640000+). */
  strengthSport: boolean;
  /** D-10: удалось ли пересобрать напоминания ББ-авто (650000+). */
  bbAuto: boolean;
  /** удалось ли пересобрать напоминания единоборств (660000+). */
  combat: boolean;
}

/**
 * Пересобрать в системе напоминания, которые живут вне канала заметок/задач/тренера:
 * параметры (взвешивание/еда/тренировка, 42000+), курс (41000+), силовой план (640000+),
 * ББ-авто (650000+) и единоборства (660000+).
 * Локальные каналы работают на APK (Capacitor LocalNotifications) и Windows desktop
 * (планировщик main-процесса через desktop-bridge); на web/TG остаётся превью.
 * Вызывается на старте приложения (после reload/импорта профиля/восстановления копии)
 * и из карточки напоминаний: cancel-only снятие будильников не меняет сохранённые
 * префы, поэтому включённые напоминания должны вернуться в расписание.
 * Ничего не делает при выключенном мастере или без выданного разрешения.
 */
export async function rescheduleStoredReminderAlarms(): Promise<RescheduleStoredRemindersResult> {
  const out: RescheduleStoredRemindersResult = {
    params: 0,
    pharma: 0,
    strengthSport: false,
    bbAuto: false,
    combat: false,
  };
  if (!isMasterNotificationsEnabled()) return out;
  let cap: NotifyCapability;
  try {
    cap = await getNotifyCapability();
  } catch {
    return out;
  }
  if (!cap.supported || cap.permission !== 'granted') return out;
  if (!isMasterNotificationsEnabled()) return out;
  // Windows desktop отдаёт capability в native-форме (platform:'native'), но
  // локальный канал там — планировщик main-процесса; проверяем явно, чтобы
  // шаги 640000+/650000+/660000+ не зависели от формы ответа capability.
  const supportsLocalReminders = cap.platform === 'native' || isDesktopApp();

  // Тихие часы (he_notify_prefs_v1) для легаси-каналов: слоты, попавшие в окно,
  // ставятся на его окончание; выключено/битые префы → времена не меняются.
  const quiet = loadFeatureNotifyPrefs();

  // 1) Параметры: взвешивание, приёмы пищи, тренировки (диапазон 42000+).
  // Без сохранённого ключа префов все напоминания выключены — тяжёлый модуль
  // reminders на старте не импортируем.
  let hasStoredReminderPrefs = false;
  try {
    hasStoredReminderPrefs = typeof localStorage !== 'undefined' && !!localStorage.getItem('he_reminders_v1');
  } catch {
    hasStoredReminderPrefs = false;
  }
  try {
    if (hasStoredReminderPrefs) {
      const reminders = await import('./reminders');
      const prefs = reminders.loadReminderPrefs();
      // Эффективные слоты с учётом тихих часов; слившиеся недельные слоты
      // дедуплицируются (id не меняются, лишний id уже снят общим cancel выше).
      const dailySlots = reminders.dailySlots(prefs).map((s) => {
        const t = shiftDailyTime(s.hour, s.minute, quiet);
        return { ...s, hour: t.hour, minute: t.minute };
      });
      const weeklySlots = dedupeWeeklySlots(
        reminders.weeklySlots(prefs).map((s) => {
          const t = shiftWeeklySlot(s.weekday, s.hour, s.minute, quiet);
          return { ...s, weekday: t.weekday, hour: t.hour, minute: t.minute };
        }),
      );
      if (dailySlots.length > 0 || weeklySlots.length > 0) {
        const bridge = await import('./native-bridge');
        await bridge.cancelScheduledReminders(reminders.allReminderIds());
        if (!isMasterNotificationsEnabled()) return out;
        if (dailySlots.length > 0) {
          const mealTitles = ['Завтрак', 'Обед', 'Ужин'];
          const daily = dailySlots.map((s) =>
            s.kind === 'weigh'
              ? {
                  id: s.id,
                  hour: s.hour,
                  minute: s.minute,
                  title: 'Взвешивание',
                  body: 'Утреннее взвешивание — запишите вес в дневник',
                }
              : {
                  id: s.id,
                  hour: s.hour,
                  minute: s.minute,
                  title: mealTitles[s.index] || 'Приём пищи',
                  body: 'Пора поесть — отметьте приём в дневнике питания',
                },
          );
          const n = await bridge.scheduleDailyReminders(daily);
          out.params += typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
        }
        if (weeklySlots.length > 0) {
          const weekly = weeklySlots.map((s) => ({
            id: s.id,
            weekday: s.weekday,
            hour: s.hour,
            minute: s.minute,
            title: 'Тренировка',
            body: 'Плановая тренировка — не пропустите',
          }));
          const n = await bridge.scheduleWeeklyReminders(weekly);
          out.params += typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
        }
      }
    }
  } catch {
    /* напоминания-параметры — необязательный слой */
  }

  // 2) Дни инъекций курса (диапазон 41000+).
  try {
    if (isMasterNotificationsEnabled()) {
      const pharma = readStoredPharmaReminders();
      if (pharma.enabled && pharma.days.length > 0) {
        const bridge = await import('./native-bridge');
        await bridge.cancelScheduledReminders([...PHARMA_REMINDER_IDS]);
        if (!isMasterNotificationsEnabled()) return out;
        const weekly = dedupeWeeklySlots(
          pharma.days.map((d) => {
            const base = {
              id: PHARMA_REMINDER_IDS[d] ?? 41000 + d,
              weekday: bridge.jsDayToCapacitorWeekday(d),
              hour: pharma.hour,
              minute: pharma.minute,
              title: 'Инъекции по курсу',
              body: 'День приёма — отметься в дневнике курса',
            };
            const t = shiftWeeklySlot(base.weekday, base.hour, base.minute, quiet);
            return { ...base, weekday: t.weekday, hour: t.hour, minute: t.minute };
          }),
        );
        const n = await bridge.scheduleWeeklyReminders(weekly);
        out.pharma = typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
      }
    }
  } catch {
    /* напоминания курса — необязательный слой */
  }

  // 3) Силовой план (диапазон 640000+): id отслеживаются, времена выводятся из плана.
  try {
    // На web/TG локальных будильников нет: не трогаем tracked-ключ силового плана.
    if (supportsLocalReminders && readSSReminderIds().length > 0 && isMasterNotificationsEnabled()) {
      const [storage, strength] = await Promise.all([
        import('../engines/strength-sport/strength-sport-storage'),
        import('../engines/strength-sport/strength-sport-reminders.engine'),
      ]);
      const plan = storage.loadStrengthSportPlan();
      const res = await strength.syncSSReminders(plan);
      out.strengthSport = res.status === 'scheduled';
    }
  } catch {
    /* напоминания силового плана — необязательный слой */
  }

  // 4) D-10: ББ-авто (диапазон 650000+): компактный источник плана сохранён при включении.
  try {
    if (supportsLocalReminders && readBBReminderIds().length > 0 && isMasterNotificationsEnabled()) {
      const bb = await import('../engines/bb/bb-reminders.engine');
      const res = await bb.resyncBBRemindersFromStored();
      out.bbAuto = !!res && res.status === 'scheduled';
    }
  } catch {
    /* напоминания ББ-авто — необязательный слой */
  }

  // 5) Напоминания единоборств (диапазон 660000+): tracked id в he_combat_reminder_ids_v1
  //    или сохранённое АКТИВНОЕ расписание he_combat_reminder_schedule_v1 (после
  //    master off→on / сбоя первой постановки tracked-ключ мог быть очищен).
  try {
    if (
      supportsLocalReminders &&
      isMasterNotificationsEnabled() &&
      (readCombatReminderIds().length > 0 || hasActiveCombatReminderSchedule())
    ) {
      const combat = await import('../engines/combat/combat-reminders');
      if (!isMasterNotificationsEnabled()) return out;
      const res = await combat.resyncCombatRemindersFromStored();
      out.combat = !!res && res.status === 'scheduled';
    }
  } catch {
    /* напоминания единоборств — необязательный слой */
  }

  return out;
}

/** Фиксированные диапазоны id всех пользовательских напоминаний устройства. */
export const PHARMA_REMINDER_IDS: readonly number[] = [0, 1, 2, 3, 4, 5, 6].map((d) => 41000 + d);
export const COACH_REMINDER_IDS: readonly number[] = coachReminderIdRange();
/** Таймер отдыха между подходами (SessionPlayer). */
export const REST_TIMER_NOTIFICATION_ID = 8801;

function normalizeSSReminderIds(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr.filter(
        (x): x is number =>
          typeof x === 'number' && Number.isInteger(x) && x >= SS_REMINDER_ID_BASE && x < SS_REMINDER_ID_END,
      ),
    ),
  );
}

function readSSReminderIds(): number[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SS_REMINDER_IDS_KEY) : null;
    if (!raw) return [];
    return normalizeSSReminderIds(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function clearSSReminderIds(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(SS_REMINDER_IDS_KEY);
  } catch {
    /* ignore */
  }
}

function normalizeBBReminderIds(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr.filter(
        (x): x is number =>
          typeof x === 'number' && Number.isInteger(x) && x >= BB_REMINDER_ID_BASE && x < BB_REMINDER_ID_END,
      ),
    ),
  );
}

function readBBReminderIds(): number[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BB_REMINDER_IDS_KEY) : null;
    if (!raw) return [];
    return normalizeBBReminderIds(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function clearBBReminderIds(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(BB_REMINDER_IDS_KEY);
      localStorage.removeItem('he_bb_reminder_source_v1');
    }
  } catch {
    /* ignore */
  }
}

function normalizeCombatReminderIds(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr.filter(
        (x): x is number =>
          typeof x === 'number' && Number.isInteger(x) && x >= COMBAT_REMINDER_ID_BASE && x < COMBAT_REMINDER_ID_END,
      ),
    ),
  );
}

function readCombatReminderIds(): number[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(COMBAT_REMINDER_IDS_KEY) : null;
    if (!raw) return [];
    return normalizeCombatReminderIds(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function clearCombatReminderIds(): void {
  clearTrackedStorageKey(COMBAT_REMINDER_IDS_KEY);
}

function clearTrackedStorageKey(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Валидация id трекаемого канала: целые числа в полуинтервале [min, max), без дублей. */
function normalizeTrackedIdsByRange(arr: unknown, min: number, max: number): number[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(arr.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x < max)),
  );
}

/** Безопасное чтение tracked id канала из localStorage (битый JSON/чужие значения → []). */
function readTrackedReminderIdsByRange(key: string, min: number, max: number): number[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (!raw) return [];
    return normalizeTrackedIdsByRange(JSON.parse(raw) as unknown, min, max);
  } catch {
    return [];
  }
}

/**
 * Есть ли сохранённое АКТИВНОЕ расписание единоборств (version 1, settings.enabled,
 * непустой reminders): пустое/выключенное/битое расписание не должно тянуть чанк
 * combat-reminders и вызывать resync на каждом старте.
 */
function hasActiveCombatReminderSchedule(): boolean {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY) : null;
    if (typeof raw !== 'string' || !raw) return false;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) return false;
    const settings = obj.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return false;
    if ((settings as Record<string, unknown>).enabled !== true) return false;
    return Array.isArray(obj.reminders) && obj.reminders.length > 0;
  } catch {
    return false;
  }
}

function normalizeTrackedDueIds(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(arr.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= NOTIFY_DUE_ID_BASE)),
  );
}

/** Переопределения tracked id каналов, уже удалённых из хранилища вызывающим кодом. */
export interface TrackedReminderOverrides {
  studio?: number[];
  protocol?: number[];
  combat?: number[];
  health?: number[];
}

/**
 * Отмена через native-bridge: строгий вариант (реальный мост отдаёт false при сбое
 * плагина — тогда tracked-ключи не чистим), с откатом на best-effort cancel для
 * частичных моков/старых сборок. Любая ошибка → false.
 */
async function cancelScheduledViaBridge(ids: number[]): Promise<boolean> {
  try {
    const bridge = await import('./native-bridge');
    let strict: ((list: number[]) => Promise<boolean>) | undefined;
    try {
      // В vitest мок без экспорта бросает при чтении свойства — читаем в try.
      const candidate = (bridge as { cancelScheduledRemindersStrict?: unknown }).cancelScheduledRemindersStrict;
      if (typeof candidate === 'function') strict = candidate as (list: number[]) => Promise<boolean>;
    } catch {
      strict = undefined;
    }
    if (strict) return (await strict(ids)) === true;
    await bridge.cancelScheduledReminders(ids);
    return true;
  } catch {
    return false;
  }
}

/**
 * Cancel-only помощник: снимает все будильники пользователя (параметры 42000+,
 * курс 41000+, тренер 730000+, таймер отдыха 8801, силовой план 640000+,
 * ББ-авто 650000+, единоборства 660000+, разовые заметки/задачи 690000+,
 * студии 770000+, протоколы 780000+),
 * НО НЕ мутирует сохранённые настройки: не трогает he_coach_reminders,
 * tracked/SS/BB/combat/studio/protocol-ключи, prefs и snooze.
 * Нужен перед перезагрузкой после импорта профиля / восстановления копии,
 * когда состояние напоминаний должно пережить reload и быть пересобрано заново.
 * Возвращает true, только если мост реально принял отмену.
 */
export async function cancelUserNotificationAlarms(
  trackedDueOverride?: number[],
  trackedSSOverride?: number[],
  trackedOverrides?: TrackedReminderOverrides,
): Promise<boolean> {
  dueSyncEpoch++;
  let paramsIds: number[] = [];
  try {
    const mod = await import('./reminders');
    paramsIds = mod.allReminderIds();
  } catch {
    paramsIds = [];
  }
  const ssIds =
    trackedSSOverride && trackedSSOverride.length > 0 ? normalizeSSReminderIds(trackedSSOverride) : readSSReminderIds();
  const bbIds = readBBReminderIds();
  const combatIds =
    trackedOverrides?.combat && trackedOverrides.combat.length > 0
      ? normalizeCombatReminderIds(trackedOverrides.combat)
      : readCombatReminderIds();
  const studioIds =
    trackedOverrides?.studio && trackedOverrides.studio.length > 0
      ? normalizeTrackedIdsByRange(trackedOverrides.studio, STUDIO_REMINDER_ID_BASE, STUDIO_REMINDER_ID_END)
      : readTrackedReminderIdsByRange(STUDIO_REMINDER_IDS_KEY, STUDIO_REMINDER_ID_BASE, STUDIO_REMINDER_ID_END);
  const protocolIds =
    trackedOverrides?.protocol && trackedOverrides.protocol.length > 0
      ? normalizeTrackedIdsByRange(trackedOverrides.protocol, PROTOCOL_REMINDER_ID_BASE, PROTOCOL_REMINDER_ID_END)
      : readTrackedReminderIdsByRange(PROTOCOL_REMINDER_IDS_KEY, PROTOCOL_REMINDER_ID_BASE, PROTOCOL_REMINDER_ID_END);
  const healthIds =
    trackedOverrides?.health && trackedOverrides.health.length > 0
      ? normalizeTrackedIdsByRange(trackedOverrides.health, HEALTH_REMINDER_ID_BASE, HEALTH_REMINDER_ID_END)
      : readTrackedReminderIdsByRange(HEALTH_REMINDER_IDS_KEY, HEALTH_REMINDER_ID_BASE, HEALTH_REMINDER_ID_END);
  const dueIds =
    trackedDueOverride && trackedDueOverride.length > 0 ? normalizeTrackedDueIds(trackedDueOverride) : readTrackedIds();
  clearWebTimers();
  const ids = Array.from(
    new Set([
      ...paramsIds,
      ...PHARMA_REMINDER_IDS,
      ...COACH_REMINDER_IDS,
      REST_TIMER_NOTIFICATION_ID,
      ...ssIds,
      ...bbIds,
      ...combatIds,
      ...studioIds,
      ...protocolIds,
      ...healthIds,
      ...dueIds,
    ]),
  );
  return cancelScheduledViaBridge(ids);
}

/**
 * Мастер-переключатель «Уведомления» выключен: снимаем ВСЕ диапазоны —
 * взвешивание/еда/тренировка (42000+), инъекции курса (41000+), напоминания
 * тренера (730000+), таймер отдыха (8801), напоминания силового плана (640000+,
 * tracked ids), ББ-авто (650000+, tracked ids), единоборства (660000+, tracked
 * ids), студии (770000+, tracked ids), протоколы (780000+, tracked ids) и
 * разовые заметки/задачи (690000+, tracked ids), а также гасим
 * сохранённую настройку напоминаний тренера.
 * trackedDueOverride/trackedSSOverride — id, уже убранные из хранилища вызывающим
 * кодом (например, «Очистить дневники» удаляет ключи синхронно), чтобы всё равно
 * их отменить; options.studio/protocol/combat — то же для каналов 770000+/780000+/660000+.
 * preserveState: true — cancel-only режим (см. cancelUserNotificationAlarms):
 * снять будильники, не меняя сохранённые настройки напоминаний/tracked-ключи.
 * Возвращает true, только если отмена прошла успешно.
 */
export async function cancelAllUserNotifications(
  trackedDueOverride?: number[],
  trackedSSOverride?: number[],
  options?: { preserveState?: boolean } & TrackedReminderOverrides,
): Promise<boolean> {
  if (options?.preserveState === true) {
    return cancelUserNotificationAlarms(trackedDueOverride, trackedSSOverride, options);
  }
  const myEpoch = ++dueSyncEpoch;
  let paramsIds: number[] = [];
  try {
    const mod = await import('./reminders');
    paramsIds = mod.allReminderIds();
  } catch {
    paramsIds = [];
  }
  const ssIds =
    trackedSSOverride && trackedSSOverride.length > 0 ? normalizeSSReminderIds(trackedSSOverride) : readSSReminderIds();
  const bbIds = readBBReminderIds();
  const combatIds =
    options?.combat && options.combat.length > 0 ? normalizeCombatReminderIds(options.combat) : readCombatReminderIds();
  const studioIds =
    options?.studio && options.studio.length > 0
      ? normalizeTrackedIdsByRange(options.studio, STUDIO_REMINDER_ID_BASE, STUDIO_REMINDER_ID_END)
      : readTrackedReminderIdsByRange(STUDIO_REMINDER_IDS_KEY, STUDIO_REMINDER_ID_BASE, STUDIO_REMINDER_ID_END);
  const protocolIds =
    options?.protocol && options.protocol.length > 0
      ? normalizeTrackedIdsByRange(options.protocol, PROTOCOL_REMINDER_ID_BASE, PROTOCOL_REMINDER_ID_END)
      : readTrackedReminderIdsByRange(PROTOCOL_REMINDER_IDS_KEY, PROTOCOL_REMINDER_ID_BASE, PROTOCOL_REMINDER_ID_END);
  const healthIds =
    options?.health && options.health.length > 0
      ? normalizeTrackedIdsByRange(options.health, HEALTH_REMINDER_ID_BASE, HEALTH_REMINDER_ID_END)
      : readTrackedReminderIdsByRange(HEALTH_REMINDER_IDS_KEY, HEALTH_REMINDER_ID_BASE, HEALTH_REMINDER_ID_END);
  const ids = Array.from(
    new Set([
      ...paramsIds,
      ...PHARMA_REMINDER_IDS,
      ...COACH_REMINDER_IDS,
      REST_TIMER_NOTIFICATION_ID,
      ...ssIds,
      ...bbIds,
      ...combatIds,
      ...studioIds,
      ...protocolIds,
      ...healthIds,
    ]),
  );
  const cancelOk = await cancelScheduledViaBridge(ids);
  if (cancelOk) {
    try {
      const coach = await import('../engines/coach/coach-reminders.engine');
      const storage = typeof localStorage !== 'undefined' ? localStorage : null;
      const cur = coach.readCoachReminderSettings(storage);
      coach.writeCoachReminderSettings(storage, coach.setCoachRemindersEnabled(cur, false));
    } catch {
      /* ignore */
    }
    // cancelDueNotifications сам очистит tracked ids только после успешной отмены.
    await cancelDueNotifications(trackedDueOverride, myEpoch);
  }
  if (cancelOk && dueSyncEpoch === myEpoch) {
    // tracked-ключ очищает cancelDueNotifications после успешной отмены; если
    // записей не было — фиксируем пустой список, как раньше.
    if (readTrackedIds().length === 0) writeTrackedIds([]);
    clearSSReminderIds();
    clearBBReminderIds();
    clearCombatReminderIds();
    // Расписание единоборств — гейт авто-пересборки: после полной отмены оно не
    // должно воскрешать напоминания на следующем старте.
    clearTrackedStorageKey(COMBAT_REMINDER_SCHEDULE_KEY);
    clearTrackedStorageKey(STUDIO_REMINDER_IDS_KEY);
    clearTrackedStorageKey(PROTOCOL_REMINDER_IDS_KEY);
    clearTrackedStorageKey(HEALTH_REMINDER_IDS_KEY);
  }
  return cancelOk;
}
