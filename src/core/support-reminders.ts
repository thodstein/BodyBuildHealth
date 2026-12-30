/**
 * support-reminders.ts — напоминания дневника поддержки БАД (F-10/F-17).
 *
 * Чистая логика: слоты напоминаний (два основных времени + пользовательские
 * времена слотов приёма), пропущенные сегодня напоминания (для честного
 * баннера «при следующем открытии»), атомарное сохранение настроек.
 * Планирование:
 *  • APK и Windows desktop — системные ежедневные напоминания через
 *    native-bridge (APK — LocalNotifications, desktop — планировщик main;
 *    свои id 43000..43005, не конфликтуют с 41000/42000);
 *  • web/TG — таймеры в открытом приложении + web push (если включён и
 *    доступен) + баннер о пропущенном напоминании при следующем открытии.
 *
 * Медицинских инструкций/интервалов здесь нет: времена задаёт пользователь.
 * F-17: времена слотов (утро/день/вечер/ночь) — только явно заданные
 * пользователем ЧЧ:ММ; пустое поле = слот выключен; никаких «за 30 минут до еды»
 * из каталожного текста не выводим.
 */
import { isDesktopApp, isNativeApp } from './app-platform';
import { cancelScheduledReminders, scheduleDailyReminders, type DailyReminder } from './native-bridge';
import type { WebPushJob } from './web-push';
import { SUPPORT_DOSE_SLOT_IDS, type SupportDoseSlotId } from './support-diary-units';
import { formatHm, isQuietActive, quietShiftNoResurrect, shiftDailyTime, type QuietHoursPrefs } from './quiet-hours';

export const SUP_REMINDER_KEY = 'he_sup_reminder_v1';
export const SUP_REMINDER_STATE_KEY = 'he_sup_reminder_state_v1';
/** База id системных уведомлений поддержки (не пересекается с 41000/42000). */
export const SUPPORT_REMINDER_ID_BASE = 43000;
/** id слотов приёма: 43002 утро, 43003 день, 43004 вечер, 43005 ночь. */
export const SUPPORT_SLOT_REMINDER_IDS: Record<SupportDoseSlotId, number> = {
  morning: 43002,
  afternoon: 43003,
  evening: 43004,
  night: 43005,
};
export const SUPPORT_REMINDER_IDS: readonly number[] = [43000, 43001, 43002, 43003, 43004, 43005];

export type SupportReminderChannel = 'primary' | 'smart' | SupportDoseSlotId;

export type SupportSlotReminderTimes = Partial<Record<SupportDoseSlotId, string>>;

export interface SupReminderSettings {
  enabled: boolean;
  time: string;
  smartEnabled: boolean;
  smartTime: string;
  /** Пользовательские времена слотов приёма (F-17); отсутствие ключа = выкл. */
  slotReminders?: SupportSlotReminderTimes;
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
  /** Даты последнего срабатывания слотовых напоминаний по слотам. */
  lastFiredSlotDates?: Partial<Record<SupportDoseSlotId, string>>;
  dismissedDate?: string;
}

const HHMM_RE = /^(\d{2}):(\d{2})$/;

const SLOT_LABEL_RU: Record<SupportDoseSlotId, string> = {
  morning: 'утро',
  afternoon: 'день',
  evening: 'вечер',
  night: 'ночь',
};

export function normalizeSupReminderTime(v: unknown, fallback = '08:00'): string {
  if (typeof v !== 'string') return fallback;
  const m = HHMM_RE.exec(v.trim());
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Необязательное время слота: '' = выключено, валидное ЧЧ:ММ — как есть, мусор — ''. */
export function normalizeOptionalSupReminderTime(v: unknown): string {
  if (typeof v !== 'string') return '';
  const m = HHMM_RE.exec(v.trim());
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeSlotReminders(raw: unknown): SupportSlotReminderTimes | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: SupportSlotReminderTimes = {};
  for (const slot of SUPPORT_DOSE_SLOT_IDS) {
    const time = normalizeOptionalSupReminderTime((raw as Record<string, unknown>)[slot]);
    if (time) out[slot] = time;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function loadSupReminderSettings(storage?: Storage | null): SupReminderSettings {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    const raw = store?.getItem(SUP_REMINDER_KEY);
    if (!raw) return { ...SUP_REMINDER_DEFAULT };
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    const slots = normalizeSlotReminders(s?.slotReminders);
    return {
      enabled: s?.enabled === true,
      time: normalizeSupReminderTime(s?.time, '08:00'),
      smartEnabled: s?.smartEnabled === true,
      smartTime: normalizeSupReminderTime(s?.smartTime, '08:00'),
      ...(slots ? { slotReminders: slots } : {}),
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
    const slots = normalizeSlotReminders(settings.slotReminders);
    const payload: SupReminderSettings = {
      enabled: settings.enabled === true,
      time: normalizeSupReminderTime(settings.time),
      smartEnabled: settings.smartEnabled === true,
      smartTime: normalizeSupReminderTime(settings.smartTime),
      ...(slots ? { slotReminders: slots } : {}),
    };
    const raw = JSON.stringify(payload);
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
    if (s.lastFiredSlotDates && typeof s.lastFiredSlotDates === 'object' && !Array.isArray(s.lastFiredSlotDates)) {
      const fired: Partial<Record<SupportDoseSlotId, string>> = {};
      for (const slot of SUPPORT_DOSE_SLOT_IDS) {
        const v = (s.lastFiredSlotDates as Record<string, unknown>)[slot];
        if (typeof v === 'string' && v) fired[slot] = v;
      }
      if (Object.keys(fired).length > 0) out.lastFiredSlotDates = fired;
    }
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
  channel: SupportReminderChannel;
  time: string;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/**
 * Активные ежедневные слоты: primary=43000, smart=43001, слоты=43002..43005.
 * `quiet` — тихие часы: время слота в окне переносится на его окончание
 * (например, 23:30 → 08:00); id/канал сохраняются. Без quiet/выключено — как есть.
 */
export function supportReminderSlotItems(
  settings: SupReminderSettings,
  quiet?: QuietHoursPrefs | null,
): SupportReminderSlot[] {
  const out: SupportReminderSlot[] = [];
  const quietActive = isQuietActive(quiet);
  const push = (id: number, channel: SupportReminderChannel, rawTime: string, body: string) => {
    const time = normalizeSupReminderTime(rawTime, '');
    if (!time) return;
    const [h, m] = time.split(':').map(Number);
    if (quietActive) {
      const t = shiftDailyTime(h, m, quiet);
      const effective = formatHm({ hour: t.hour, minute: t.minute });
      out.push({ id, channel, time: effective, hour: t.hour, minute: t.minute, title: 'BodyBuildHealth', body });
      return;
    }
    out.push({ id, channel, time, hour: h, minute: m, title: 'BodyBuildHealth', body });
  };
  if (settings.enabled) push(SUPPORT_REMINDER_ID_BASE, 'primary', settings.time, 'Пора принять БАДы!');
  if (settings.smartEnabled) {
    push(SUPPORT_REMINDER_ID_BASE + 1, 'smart', settings.smartTime, 'Напоминание: пора принять БАДы!');
  }
  const slotTimes = normalizeSlotReminders(settings.slotReminders);
  if (slotTimes) {
    for (const slot of SUPPORT_DOSE_SLOT_IDS) {
      const time = slotTimes[slot];
      if (!time) continue;
      push(SUPPORT_SLOT_REMINDER_IDS[slot], slot, time, `Пора принять БАДы: ${SLOT_LABEL_RU[slot]}`);
    }
  }
  return out;
}

export interface NativeSupportScheduleResult {
  native: boolean;
  scheduled: number;
  error?: 'permission' | 'failed';
}

/**
 * Синхронизировать системные ежедневные напоминания (id 43000..43005):
 * APK — LocalNotifications, Windows desktop — планировщик main-процесса
 * (обе ветки внутри native-bridge). Вне native/desktop — no-op.
 * Всегда снимает старые id, затем ставит активные слоты.
 */
export async function syncSupportDiaryNativeReminders(
  settings: SupReminderSettings,
  quiet?: QuietHoursPrefs | null,
): Promise<NativeSupportScheduleResult> {
  const native = isNativeApp() || isDesktopApp();
  if (!native) return { native: false, scheduled: 0 };
  try {
    await cancelScheduledReminders([...SUPPORT_REMINDER_IDS]);
  } catch {
    /* отмена старого не должна блокировать постановку нового */
  }
  const slots = supportReminderSlotItems(settings, quiet);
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
  channel: SupportReminderChannel;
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
  quiet?: QuietHoursPrefs | null,
): WebPushJob[] {
  const slots = supportReminderSlotItems(settings);
  if (slots.length === 0) return [];
  const days = Math.max(1, Math.min(14, Math.trunc(horizonDays) || 7));
  const base = new Date(nowMs);
  const jobs: WebPushJob[] = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    for (const slot of slots) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, slot.minute, 0, 0);
      let atMs = at.getTime();
      // Тихие часы: срабатывание в окне переносится на его конец (без воскрешения
      // уже прошедших слотов); ключ задачи строится по фактическому моменту.
      atMs = quietShiftNoResurrect(atMs, quiet, nowMs);
      if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
      const eff = new Date(atMs);
      const dateKey = `${eff.getFullYear()}-${String(eff.getMonth() + 1).padStart(2, '0')}-${String(eff.getDate()).padStart(2, '0')}`;
      const hm = formatHm({ hour: eff.getHours(), minute: eff.getMinutes() });
      jobs.push({
        key: `support:${slot.channel}:${dateKey}:${hm}`.slice(0, 120),
        title: slot.title,
        body: slot.body,
        atMs,
      });
    }
  }
  return jobs;
}

function dateKeyOf(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function firedDateForChannel(state: SupReminderState, channel: SupportReminderChannel): string | undefined {
  if (channel === 'primary') return state.lastFiredPrimaryDate;
  if (channel === 'smart') return state.lastFiredSmartDate;
  return state.lastFiredSlotDates?.[channel];
}

/**
 * Какие напоминания уже прошли сегодня, но не были отработаны/закрыты
 * (приложение было закрыто). Нужны для баннера при следующем открытии.
 */
export function missedSupportReminders(
  settings: SupReminderSettings,
  state: SupReminderState,
  now: Date = new Date(),
  quiet?: QuietHoursPrefs | null,
): MissedSupportReminder[] {
  const today = dateKeyOf(now);
  if (state.dismissedDate === today) return [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const missed: MissedSupportReminder[] = [];
  for (const slot of supportReminderSlotItems(settings, quiet)) {
    const slotMin = slot.hour * 60 + slot.minute;
    if (slotMin > nowMin) continue; // ещё не наступило
    if (firedDateForChannel(state, slot.channel) === today) continue; // уже отработало
    missed.push({ channel: slot.channel, time: slot.time });
  }
  return missed;
}

export function markSupReminderFired(
  state: SupReminderState,
  channel: SupportReminderChannel,
  now: Date = new Date(),
): SupReminderState {
  const today = dateKeyOf(now);
  if (channel === 'primary') return { ...state, lastFiredPrimaryDate: today };
  if (channel === 'smart') return { ...state, lastFiredSmartDate: today };
  return {
    ...state,
    lastFiredSlotDates: { ...(state.lastFiredSlotDates || {}), [channel]: today },
  };
}

export function dismissSupportRemindersToday(state: SupReminderState, now: Date = new Date()): SupReminderState {
  return { ...state, dismissedDate: dateKeyOf(now) };
}
