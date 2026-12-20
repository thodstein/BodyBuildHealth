/**
 * support-reminders.ts — напоминания дневника поддержки БАД (F-10/F-17).
 *
 * Чистая логика: слоты напоминаний, пропущенные сегодня напоминания (для
 * честного баннера «при следующем открытии»), атомарное сохранение настроек.
 * Планирование:
 *  • APK — системные ежедневные LocalNotifications через native-bridge
 *    (работают в фоне, свои id 43000/43001, не конфликтуют с 41000/42000);
 *  • web/TG — таймеры в открытом приложении + web push (если включён и
 *    доступен) + баннер о пропущенном напоминании при следующем открытии.
 *
 * Медицинских инструкций/интервалов здесь нет: времена задаёт пользователь.
 */
import { isNativeApp } from './app-platform';
import { cancelScheduledReminders, scheduleDailyReminders, type DailyReminder } from './native-bridge';
import type { WebPushJob } from './web-push';

export const SUP_REMINDER_KEY = 'he_sup_reminder_v1';
export const SUP_REMINDER_STATE_KEY = 'he_sup_reminder_state_v1';
/** База id системных уведомлений поддержки (не пересекается с 41000/42000). */
export const SUPPORT_REMINDER_ID_BASE = 43000;
export const SUPPORT_REMINDER_IDS: readonly number[] = [43000, 43001];

export interface SupReminderSettings {
  enabled: boolean;
  time: string;
  smartEnabled: boolean;
  smartTime: string;
}

export const SUP_REMINDER_DEFAULT: SupReminderSettings = {
  enabled: false,
  time: '08:00',
  smartEnabled: false,
  smartTime: '08:00',
};

export interface SupReminderState {
  lastFiredPrimaryDate?: string;
  lastFiredSmartDate?: string;
  dismissedDate?: string;
}

const HHMM_RE = /^(\d{2}):(\d{2})$/;

export function normalizeSupReminderTime(v: unknown, fallback = '08:00'): string {
  if (typeof v !== 'string') return fallback;
  const m = HHMM_RE.exec(v.trim());
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function loadSupReminderSettings(storage?: Storage | null): SupReminderSettings {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    const raw = store?.getItem(SUP_REMINDER_KEY);
    if (!raw) return { ...SUP_REMINDER_DEFAULT };
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    return {
      enabled: s?.enabled === true,
      time: normalizeSupReminderTime(s?.time, '08:00'),
      smartEnabled: s?.smartEnabled === true,
      smartTime: normalizeSupReminderTime(s?.smartTime, '08:00'),
    };
  } catch {
    return { ...SUP_REMINDER_DEFAULT };
  }
}

/** Честная запись настроек: true только если хранилище приняло ровно записанное. */
export function saveSupReminderSettingsChecked(settings: SupReminderSettings, storage?: Storage | null): boolean {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    if (!store || typeof store.setItem !== 'function') return false;
    const raw = JSON.stringify({
      enabled: settings.enabled === true,
      time: normalizeSupReminderTime(settings.time),
      smartEnabled: settings.smartEnabled === true,
      smartTime: normalizeSupReminderTime(settings.smartTime),
    });
    store.setItem(SUP_REMINDER_KEY, raw);
    if (typeof store.getItem === 'function') {
      const back = store.getItem(SUP_REMINDER_KEY);
      if (back !== null && back !== raw) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function loadSupReminderState(storage?: Storage | null): SupReminderState {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    const raw = store?.getItem(SUP_REMINDER_STATE_KEY);
    if (!raw) return {};
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    if (!s || typeof s !== 'object') return {};
    const out: SupReminderState = {};
    if (typeof s.lastFiredPrimaryDate === 'string') out.lastFiredPrimaryDate = s.lastFiredPrimaryDate;
    if (typeof s.lastFiredSmartDate === 'string') out.lastFiredSmartDate = s.lastFiredSmartDate;
    if (typeof s.dismissedDate === 'string') out.dismissedDate = s.dismissedDate;
    return out;
  } catch {
    return {};
  }
}

export function saveSupReminderState(state: SupReminderState, storage?: Storage | null): void {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    store?.setItem(SUP_REMINDER_STATE_KEY, JSON.stringify(state));
  } catch {
    /* quota/private — состояние пропущенных напоминаний просто не запомнится */
  }
}

export interface SupportReminderSlot {
  id: number;
  channel: 'primary' | 'smart';
  time: string;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/** Активные ежедневные слоты напоминаний (primary=43000, smart=43001). */
export function supportReminderSlotItems(settings: SupReminderSettings): SupportReminderSlot[] {
  const out: SupportReminderSlot[] = [];
  const push = (id: number, channel: 'primary' | 'smart', rawTime: string, body: string) => {
    const time = normalizeSupReminderTime(rawTime, '');
    if (!time) return;
    const [h, m] = time.split(':').map(Number);
    out.push({ id, channel, time, hour: h, minute: m, title: 'BodyBuildHealth', body });
  };
  if (settings.enabled) push(SUPPORT_REMINDER_ID_BASE, 'primary', settings.time, 'Пора принять БАДы!');
  if (settings.smartEnabled) {
    push(SUPPORT_REMINDER_ID_BASE + 1, 'smart', settings.smartTime, 'Напоминание: пора принять БАДы!');
  }
  return out;
}

export interface NativeSupportScheduleResult {
  native: boolean;
  scheduled: number;
  error?: 'permission' | 'failed';
}

/**
 * Синхронизировать системные ежедневные напоминания APK (id 43000/43001).
 * Всегда снимает старые id, затем ставит активные слоты; вне native — no-op.
 */
export async function syncSupportDiaryNativeReminders(
  settings: SupReminderSettings,
): Promise<NativeSupportScheduleResult> {
  const native = isNativeApp();
  if (!native) return { native: false, scheduled: 0 };
  try {
    await cancelScheduledReminders([...SUPPORT_REMINDER_IDS]);
  } catch {
    /* отмена старого не должна блокировать постановку нового */
  }
  const slots = supportReminderSlotItems(settings);
  if (slots.length === 0) return { native: true, scheduled: 0 };
  try {
    const items: DailyReminder[] = slots.map((s) => ({
      id: s.id,
      hour: s.hour,
      minute: s.minute,
      title: s.title,
      body: s.body,
    }));
    const scheduled = await scheduleDailyReminders(items);
    if (scheduled < slots.length) {
      return { native: true, scheduled, error: scheduled === 0 ? 'permission' : 'failed' };
    }
    return { native: true, scheduled };
  } catch {
    return { native: true, scheduled: 0, error: 'failed' };
  }
}

export interface MissedSupportReminder {
  channel: 'primary' | 'smart';
  time: string;
}

/**
 * Будущие web-push задачи дневника поддержки (F-10): ближайшие `horizonDays`
 * ежедневных срабатываний для активных слотов. Ключи стабильны по дате/времени,
 * поэтому повторная синхронизация идемпотентна на сервере.
 */
export function buildSupportWebPushJobs(
  settings: SupReminderSettings,
  nowMs: number = Date.now(),
  horizonDays = 7,
): WebPushJob[] {
  const slots = supportReminderSlotItems(settings);
  if (slots.length === 0) return [];
  const days = Math.max(1, Math.min(14, Math.trunc(horizonDays) || 7));
  const base = new Date(nowMs);
  const jobs: WebPushJob[] = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    const dateKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    for (const slot of slots) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, slot.minute, 0, 0);
      const atMs = at.getTime();
      if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
      jobs.push({
        key: `support:${slot.channel}:${dateKey}:${slot.time}`.slice(0, 120),
        title: slot.title,
        body: slot.body,
        atMs,
      });
    }
  }
  return jobs;
}

/**
 * Какие напоминания уже прошли сегодня, но не были отработаны/закрыты
 * (приложение было закрыто). Нужны для баннера при следующем открытии.
 */
export function missedSupportReminders(
  settings: SupReminderSettings,
  state: SupReminderState,
  now: Date = new Date(),
): MissedSupportReminder[] {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (state.dismissedDate === today) return [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const missed: MissedSupportReminder[] = [];
  const check = (channel: 'primary' | 'smart', enabled: boolean, rawTime: string, firedDate?: string) => {
    if (!enabled) return;
    const time = normalizeSupReminderTime(rawTime, '');
    if (!time) return;
    const [h, m] = time.split(':').map(Number);
    if (h * 60 + m > nowMin) return; // ещё не наступило
    if (firedDate === today) return; // уже отработало при открытом приложении
    missed.push({ channel, time });
  };
  check('primary', settings.enabled, settings.time, state.lastFiredPrimaryDate);
  check('smart', settings.smartEnabled, settings.smartTime, state.lastFiredSmartDate);
  return missed;
}

export function markSupReminderFired(
  state: SupReminderState,
  channel: 'primary' | 'smart',
  now: Date = new Date(),
): SupReminderState {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return channel === 'primary' ? { ...state, lastFiredPrimaryDate: today } : { ...state, lastFiredSmartDate: today };
}

export function dismissSupportRemindersToday(state: SupReminderState, now: Date = new Date()): SupReminderState {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { ...state, dismissedDate: today };
}
