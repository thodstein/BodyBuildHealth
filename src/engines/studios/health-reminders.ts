/**
 * health-reminders.ts — Pr5/X1 «Локальные напоминания о профилактике»
 * студии «Здоровье» (HS-волна 23).
 *
 * Источник пунктов — существующий календарь профилактики (`buildPreventionPlan`):
 *  1) просроченные и «сейчас» пункты (кроме пересдачи панели — она идёт окном);
 *  2) ретейст-окно пересдачи панели: за 3 дня до срока и в сам срок.
 *
 * Планирование переиспользует существующие механизмы приложения:
 *  - тихие часы — `shiftTimeOutOfQuietHours`/`quietShiftNoResurrect` из
 *    `core/notifications` (настройки `he_notify_prefs_v1`, вкладка «Напоминания»);
 *  - разрешение/мастер-переключатель — `getNotifyCapability` и
 *    `isMasterNotificationsEnabled` из `core/notifications`;
 *  - локальные уведомления — `scheduleLocalNotificationAt`/`cancelLocalNotification`
 *    из `core/native-bridge` (APK/desktop; в web возвращают false — движок честно
 *    отдаёт scheduled = 0).
 *
 * Собственные ключи (новые, существующие не трогаются):
 *  - `he_health_reminders_v1` — префы `{ version: 1, enabled }`;
 *  - `he_health_reminder_ids_v1` — реально поставленные id (диапазон 790000–794999,
 *    свободен: 41000–43000, 640000–660199, 690000+, 730000+, 760000–764999,
 *    770000–789999 заняты другими каналами).
 *
 * Напоминания — помощник, не медицинская рекомендация; даты и тексты берутся
 * только из календаря профилактики.
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import type { LabPoint } from '../../core/types';
import { buildPreventionPlan, type PreventionItem } from './prevention-due.engine';
import {
  getNotifyCapability,
  isMasterNotificationsEnabled,
  loadFeatureNotifyPrefs,
  quietShiftNoResurrect,
  type NotifyPermission,
  type QuietHoursPrefs,
} from '../../core/notifications';
import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../core/native-bridge';

export const HEALTH_REMINDERS_KEY = 'he_health_reminders_v1';
export const HEALTH_REMINDER_IDS_KEY = 'he_health_reminder_ids_v1';
export const HEALTH_REMINDER_ID_BASE = 790_000;
export const HEALTH_REMINDER_ID_SPAN = 5_000;
export const HEALTH_REMINDER_TIME = '09:00';
/** За сколько дней до срока пересдачи панели ставить первое напоминание. */
export const HEALTH_RETEST_LEAD_DAYS: number = 3;

export interface HealthReminderPrefs {
  version: 1;
  enabled: boolean;
}

export type HealthReminderKind = 'prevention' | 'retest';
export type HealthReminderTone = 'danger' | 'warn' | 'signal';

export interface HealthReminderItem {
  /** С префиксом `health:`. */
  id: string;
  title: string;
  body: string;
  dueDate: string;
  kind: HealthReminderKind;
  tone: HealthReminderTone;
}

export interface HealthReminderInput {
  labs?: LabPoint[] | null;
  phase?: string;
  /** Готовый план профилактики; если не передан — из labs/phase. */
  prevention?: PreventionItem[] | null;
  now?: Date;
}

export interface HealthReminderPlanPrefs extends QuietHoursPrefs {
  enabled: boolean;
}

export interface PlannedHealthReminder {
  /** С префиксом `health:`; стабилен для отмены. */
  id: string;
  title: string;
  body: string;
  dueDate: string;
  atMs: number;
  kind: HealthReminderKind;
  /** Время перенесено из тихих часов на конец окна. */
  shifted: boolean;
}

export interface HealthReminderStatus {
  permission: NotifyPermission;
  masterEnabled: boolean;
  enabled: boolean;
}

export interface HealthReminderSyncResult {
  /** Сколько уведомлений реально поставлено. */
  scheduled: number;
  /** Сколько ранее сохранённых id снято. */
  cancelled: number;
  /** Сколько запланированных пунктов перенесено из тихих часов. */
  shifted: number;
  /** Сколько пунктов попало в план (будущие срабатывания). */
  planned: number;
  ok: boolean;
}

export interface HealthReminderCancelResult {
  cancelled: number;
}

export interface HealthReminderSyncOpts {
  now?: Date;
  /** Тихие часы; undefined → из `he_notify_prefs_v1`, null → выключены. */
  quietPrefs?: QuietHoursPrefs | null;
}

function validDate(d: Date | undefined | null): Date | null {
  return d instanceof Date && Number.isFinite(d.getTime()) ? d : null;
}

function ensureHealthPrefix(id: string): string {
  const raw = String(id || '').trim();
  if (!raw) return 'health:reminder';
  return raw.startsWith('health:') ? raw : `health:${raw}`;
}

function localDateTimeMs(dateIso: string, time: string): number | null {
  if (!isIsoDate(dateIso)) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  const day = parseLocalIsoDate(dateIso);
  if (!day) return null;
  const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0).getTime();
  return Number.isFinite(t) ? t : null;
}

/**
 * Пункты-напоминания из календаря профилактики:
 *  - просрочено/сейчас → kind `prevention`, tone danger/warn;
 *  - пересдача панели → kind `retest`: за 3 дня до срока (если эта дата не в
 *    прошлом) и в сам срок; просроченная дата остаётся в списке с tone danger.
 * Просроченный пункт без даты (анализов ещё не было) получает срок «сегодня».
 */
export function buildHealthReminderItems(input: HealthReminderInput = {}, now?: Date): HealthReminderItem[] {
  const data = input && typeof input === 'object' ? input : {};
  const nowDate = validDate(now) || validDate(data.now) || new Date();
  const today = localIsoDate(nowDate);
  const plan: PreventionItem[] = Array.isArray(data.prevention)
    ? data.prevention
    : buildPreventionPlan({ labs: data.labs ?? [], phase: String(data.phase ?? ''), now: nowDate });

  const byId = new Map<string, HealthReminderItem>();
  for (const item of plan) {
    if (!item || typeof item !== 'object') continue;
    if (item.source === 'retest') {
      const due = typeof item.dueDate === 'string' && isIsoDate(item.dueDate) ? item.dueDate : '';
      if (!due) continue;
      const dueId = ensureHealthPrefix(`${item.id || 'retest:panel'}:due`);
      byId.set(dueId, {
        id: dueId,
        title: 'Пересдача панели анализов',
        body: item.detail || 'Панель анализов по графику: шаг 4 недели от последнего бланка',
        dueDate: due,
        kind: 'retest',
        tone: due < today ? 'danger' : due === today ? 'warn' : 'signal',
      });
      const leadDate = shiftIsoDate(due, -HEALTH_RETEST_LEAD_DAYS);
      if (isIsoDate(leadDate) && leadDate >= today) {
        const leadId = ensureHealthPrefix(`${item.id || 'retest:panel'}:t${HEALTH_RETEST_LEAD_DAYS}`);
        byId.set(leadId, {
          id: leadId,
          title: `Пересдача панели анализов через ${HEALTH_RETEST_LEAD_DAYS} ${HEALTH_RETEST_LEAD_DAYS === 1 ? 'день' : 'дня'}`,
          body: `Срок ${due}: ${item.detail || 'панель анализов по графику'}`,
          dueDate: leadDate,
          kind: 'retest',
          tone: 'signal',
        });
      }
      continue;
    }
    if (item.state !== 'overdue' && item.state !== 'now') continue;
    const dueDate = typeof item.dueDate === 'string' && isIsoDate(item.dueDate) ? item.dueDate : today;
    const id = ensureHealthPrefix(item.id || 'prevention');
    byId.set(id, {
      id,
      title: item.title || 'Пункт профилактики',
      body: item.detail || 'Пункт календаря профилактики',
      dueDate,
      kind: 'prevention',
      tone: item.state === 'overdue' ? 'danger' : 'warn',
    });
  }

  return Array.from(byId.values()).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}

/**
 * Чистый план локальных уведомлений: только при `prefs.enabled === true`,
 * только будущие срабатывания (09:00 локального времени даты срока), тихие
 * часы переносят срабатывание на конец окна (без «воскрешения» прошедших).
 */
export function planHealthReminders(
  items: readonly HealthReminderItem[] | null | undefined,
  prefs: HealthReminderPlanPrefs | null | undefined,
  now?: Date,
): PlannedHealthReminder[] {
  if (!prefs || prefs.enabled !== true) return [];
  const nowDate = validDate(now) || new Date();
  const nowMs = nowDate.getTime();
  const quiet: QuietHoursPrefs = {
    quietEnabled: prefs.quietEnabled === true,
    quietStart: prefs.quietStart,
    quietEnd: prefs.quietEnd,
  };
  const out: PlannedHealthReminder[] = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object') continue;
    const dueDate = typeof item.dueDate === 'string' && isIsoDate(item.dueDate) ? item.dueDate : '';
    if (!dueDate) continue;
    const baseAtMs = localDateTimeMs(dueDate, HEALTH_REMINDER_TIME);
    if (baseAtMs == null) continue;
    let atMs = baseAtMs;
    if (quiet.quietEnabled === true) {
      const adjusted = quietShiftNoResurrect(baseAtMs, quiet, nowMs);
      if (Number.isFinite(adjusted)) atMs = adjusted;
    }
    if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
    out.push({
      id: `${ensureHealthPrefix(item.id)}:${dueDate}`,
      title: item.title,
      body: item.body,
      dueDate,
      atMs,
      kind: item.kind === 'retest' ? 'retest' : 'prevention',
      shifted: atMs !== baseAtMs,
    });
  }
  return out.sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id));
}

/** Детерминированный числовой id уведомления из строкового ключа (`health:...`). */
export function healthReminderNotificationId(key: string): number {
  const s = String(key || '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return HEALTH_REMINDER_ID_BASE + (h % HEALTH_REMINDER_ID_SPAN);
}

/* ── Префы (he_health_reminders_v1) ─────────────────────────────────────── */

export function defaultHealthReminderPrefs(): HealthReminderPrefs {
  return { version: 1, enabled: false };
}

function sanitizePrefs(raw: unknown): HealthReminderPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultHealthReminderPrefs();
  const r = raw as { enabled?: unknown };
  return { version: 1, enabled: r.enabled === true };
}

export function loadHealthReminderPrefs(): HealthReminderPrefs {
  try {
    const raw = localStorage.getItem(HEALTH_REMINDERS_KEY);
    if (!raw) return defaultHealthReminderPrefs();
    return sanitizePrefs(JSON.parse(raw) as unknown);
  } catch {
    return defaultHealthReminderPrefs();
  }
}

/** Запись префов с подтверждением обратным чтением; false — хранилище не приняло. */
export function saveHealthReminderPrefsChecked(prefs: HealthReminderPrefs): boolean {
  const clean = sanitizePrefs(prefs);
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return false;
    const raw = JSON.stringify(clean);
    localStorage.setItem(HEALTH_REMINDERS_KEY, raw);
    if (typeof localStorage.getItem === 'function' && localStorage.getItem(HEALTH_REMINDERS_KEY) !== raw) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function setHealthRemindersEnabled(enabled: boolean): boolean {
  return saveHealthReminderPrefsChecked({ version: 1, enabled: enabled === true });
}

/* ── Отслеживание поставленных id (he_health_reminder_ids_v1) ───────────── */

function loadStoredReminderIds(): number[] {
  try {
    const raw = localStorage.getItem(HEALTH_REMINDER_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: number[] = [];
    for (const value of parsed) {
      if (typeof value !== 'number' || !Number.isInteger(value)) continue;
      if (value < HEALTH_REMINDER_ID_BASE || value >= HEALTH_REMINDER_ID_BASE + HEALTH_REMINDER_ID_SPAN) continue;
      if (!out.includes(value)) out.push(value);
    }
    return out;
  } catch {
    return [];
  }
}

function saveStoredReminderIds(ids: number[]): void {
  try {
    localStorage.setItem(HEALTH_REMINDER_IDS_KEY, JSON.stringify(ids));
  } catch {
    /* квота/приватный режим — id не сохранились, следующий синк не сможет их отменить */
  }
}

function removeStoredReminderIds(): void {
  try {
    localStorage.removeItem(HEALTH_REMINDER_IDS_KEY);
  } catch {
    /* ignore */
  }
}

function currentQuietPrefs(): QuietHoursPrefs {
  try {
    const p = loadFeatureNotifyPrefs();
    return { quietEnabled: p.quietEnabled === true, quietStart: p.quietStart, quietEnd: p.quietEnd };
  } catch {
    return { quietEnabled: false };
  }
}

/**
 * Статус напоминаний: честное разрешение платформы (`unsupported`/`denied`/
 * `prompt`/`granted`), мастер-переключатель профиля и собственный флаг вкл/выкл.
 */
export async function getHealthReminderStatus(): Promise<HealthReminderStatus> {
  let permission: NotifyPermission = 'unsupported';
  try {
    permission = (await getNotifyCapability()).permission;
  } catch {
    permission = 'unsupported';
  }
  let masterEnabled = false;
  try {
    masterEnabled = isMasterNotificationsEnabled();
  } catch {
    masterEnabled = false;
  }
  return { permission, masterEnabled, enabled: loadHealthReminderPrefs().enabled };
}

/**
 * Синхронизировать локальные напоминания: снять ранее поставленные id,
 * построить план (с учётом вкл/выкл, мастера, тихих часов) и поставить новые.
 * Ничего не бросает: отказ платформы/хранилища отражается честными счётчиками.
 */
export async function syncHealthReminders(
  items: readonly HealthReminderItem[] | null | undefined,
  prefsInput?: HealthReminderPrefs | null,
  opts?: HealthReminderSyncOpts,
): Promise<HealthReminderSyncResult> {
  const prefs = sanitizePrefs(prefsInput ?? loadHealthReminderPrefs());
  const nowDate = validDate(opts?.now) || new Date();
  let cancelled = 0;
  for (const id of loadStoredReminderIds()) {
    try {
      if (await cancelLocalNotification(id)) cancelled += 1;
    } catch {
      /* платформа без локальных уведомлений */
    }
  }
  removeStoredReminderIds();

  if (!prefs.enabled) {
    return { scheduled: 0, cancelled, shifted: 0, planned: 0, ok: false };
  }

  const quiet = opts?.quietPrefs === undefined ? currentQuietPrefs() : opts.quietPrefs;
  const plan = planHealthReminders(
    items,
    {
      enabled: true,
      quietEnabled: quiet?.quietEnabled === true,
      quietStart: quiet?.quietStart,
      quietEnd: quiet?.quietEnd,
    },
    nowDate,
  );

  let masterEnabled = false;
  try {
    masterEnabled = isMasterNotificationsEnabled();
  } catch {
    masterEnabled = false;
  }
  const shifted = plan.filter((p) => p.shifted).length;
  if (!masterEnabled) {
    return { scheduled: 0, cancelled, shifted, planned: plan.length, ok: false };
  }

  const scheduledIds: number[] = [];
  for (const ev of plan) {
    const numericId = healthReminderNotificationId(ev.id);
    try {
      const ok = await scheduleLocalNotificationAt(numericId, ev.title, ev.body, ev.atMs);
      if (ok && !scheduledIds.includes(numericId)) scheduledIds.push(numericId);
    } catch {
      /* отказ платформы — не считаем запланированным */
    }
  }
  saveStoredReminderIds(scheduledIds);
  return {
    scheduled: scheduledIds.length,
    cancelled,
    shifted,
    planned: plan.length,
    ok: scheduledIds.length > 0,
  };
}

/** Снять все сохранённые локальные напоминания о профилактике. */
export async function cancelHealthReminders(): Promise<HealthReminderCancelResult> {
  let cancelled = 0;
  for (const id of loadStoredReminderIds()) {
    try {
      if (await cancelLocalNotification(id)) cancelled += 1;
    } catch {
      /* платформа без локальных уведомлений */
    }
  }
  removeStoredReminderIds();
  return { cancelled };
}
