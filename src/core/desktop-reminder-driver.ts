/**
 * desktop-reminder-driver.ts — платформенный драйвер локальных напоминаний
 * для Windows desktop (Electron).
 *
 * Main-процесс (`desktop/main.cjs`) держит планировщик напоминаний и создаёт
 * задачи Планировщика Windows; renderer общается с ним через `desktop-bridge`.
 * Драйвер используется remind-движками (ББ-авто 650000+, силовой план 640000+,
 * единоборства 660000+) только на desktop: на APK/iOS остаётся Capacitor
 * LocalNotifications, на web/Telegram — превью без системных уведомлений.
 *
 * Ничего не бросает наружу: отказ/недоступность моста — `false`/ошибка в
 * результате, как у остальных безопасных обёрток проекта.
 */
import {
  desktopCancelNotifications,
  desktopScheduleNotification,
  desktopScheduleRecurringNotification,
  type DesktopRecurringSpec,
} from './desktop-bridge';

export type DesktopReminderPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

/** Ответ capability на Windows desktop (совместим с native-формой движков). */
export interface DesktopReminderCapability {
  available: boolean;
  permission: DesktopReminderPermission;
  platform: 'desktop';
}

export interface DesktopReminderItem {
  id: number;
  at: Date | number;
  title: string;
  body: string;
}

export interface DesktopRecurringReminderItem {
  id: number;
  title: string;
  body: string;
  repeat: 'daily' | 'weekly';
  hour: number;
  minute: number;
  /** Capacitor-нумерация: 1 = воскресенье … 7 = суббота (обязателен для weekly). */
  weekday?: number;
}

export interface DesktopScheduleBatchResult {
  ok: boolean;
  error?: string;
  scheduled: number;
}

/** Неотрицательный целочисленный id (main-процесс отклоняет дробные/отрицательные). */
export function normalizeDesktopReminderId(id: number): number | null {
  if (typeof id !== 'number' || !Number.isFinite(id)) return null;
  const n = Math.trunc(id);
  return n >= 0 ? n : null;
}

/** Windows desktop: локальный планировщик main-процесса доступен, разрешение выдано. */
export async function desktopReminderCapability(): Promise<DesktopReminderCapability> {
  return { available: true, permission: 'granted', platform: 'desktop' };
}

/** Windows не спрашивает разрешение уведомлений у приложения. */
export async function desktopReminderRequestPermission(): Promise<DesktopReminderPermission> {
  return 'granted';
}

function reminderAtMs(at: Date | number): number | null {
  const ms = at instanceof Date ? at.getTime() : Number(at);
  return Number.isFinite(ms) ? Math.trunc(ms) : null;
}

/** Одно разовое напоминание через main-процесс; false — отказ/недоступность моста. */
export async function scheduleDesktopReminder(item: DesktopReminderItem): Promise<boolean> {
  const id = normalizeDesktopReminderId(item.id);
  const atMs = reminderAtMs(item.at);
  if (id === null || atMs === null) return false;
  try {
    return await desktopScheduleNotification(id, String(item.title ?? ''), String(item.body ?? ''), atMs);
  } catch {
    return false;
  }
}

/**
 * Пакетная постановка одноразовых напоминаний (ББ-авто, силовой план).
 * Все id/время проверяются до вызова моста. Если планировщик Windows отклонил
 * элемент, уже поставленные в этом вызове id снимаются (без «сирот»), результат
 * `{ ok: false, error }` — движок не сохраняет tracked-ключ.
 */
export async function scheduleDesktopReminders(
  items: readonly DesktopReminderItem[],
): Promise<DesktopScheduleBatchResult> {
  const prepared: Array<{ id: number; title: string; body: string; atMs: number }> = [];
  for (const it of items) {
    const id = normalizeDesktopReminderId(it.id);
    const atMs = reminderAtMs(it.at);
    if (id === null) return { ok: false, error: 'некорректный id напоминания', scheduled: 0 };
    if (atMs === null) return { ok: false, error: 'некорректное время напоминания', scheduled: 0 };
    prepared.push({ id, title: String(it.title ?? ''), body: String(it.body ?? ''), atMs });
  }
  const scheduledIds: number[] = [];
  for (const p of prepared) {
    let ok = false;
    try {
      ok = await desktopScheduleNotification(p.id, p.title, p.body, p.atMs);
    } catch {
      ok = false;
    }
    if (!ok) {
      if (scheduledIds.length > 0) {
        try {
          await desktopCancelNotifications(scheduledIds);
        } catch {
          /* откат best-effort: основная ошибка важнее */
        }
      }
      return { ok: false, error: `планировщик Windows отклонил напоминание ${p.id}`, scheduled: 0 };
    }
    scheduledIds.push(p.id);
  }
  return { ok: true, scheduled: scheduledIds.length };
}

/**
 * Ежедневный/еженедельный повтор через main-процесс.
 * `weekday` — нотация Capacitor (1 = воскресенье … 7 = суббота), совпадает с
 * `desktop/schedule.cjs` (`targetJsDay = weekday - 1`).
 */
export async function scheduleDesktopRecurringReminder(item: DesktopRecurringReminderItem): Promise<boolean> {
  const id = normalizeDesktopReminderId(item.id);
  if (id === null) return false;
  if (item.repeat !== 'daily' && item.repeat !== 'weekly') return false;
  const hour = Number(item.hour);
  const minute = Number(item.minute);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return false;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return false;
  const spec: DesktopRecurringSpec = {
    id,
    title: String(item.title ?? ''),
    body: String(item.body ?? ''),
    repeat: item.repeat,
    hour,
    minute,
  };
  if (item.repeat === 'weekly') {
    const weekday = Number(item.weekday);
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return false;
    spec.weekday = weekday;
  }
  try {
    return await desktopScheduleRecurringNotification(spec);
  } catch {
    return false;
  }
}

/**
 * Снять напоминания через main-процесс. Пустой список — успех без вызова моста.
 * true — мост принял отмену; false — мост недоступен/отклонил.
 */
export async function cancelDesktopReminders(ids: readonly number[]): Promise<boolean> {
  const clean: number[] = [];
  for (const raw of ids) {
    const id = normalizeDesktopReminderId(raw);
    if (id !== null && !clean.includes(id)) clean.push(id);
  }
  if (clean.length === 0) return true;
  try {
    return await desktopCancelNotifications(clean);
  } catch {
    return false;
  }
}
