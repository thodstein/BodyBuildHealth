/**
 * protocol-reminders.engine.ts — J-02: напоминания о протоколах прехаба/реабилитации.
 *
 * Чистый детерминированный движок (без React/UI):
 *  - префы в localStorage `he_protocol_reminders_v1` (вкл/выкл, время HH:MM, id протоколов,
 *    учёт тихих часов); загрузка санитизирует битый JSON;
 *  - запись префов подтверждается обратным чтением (`saveProtocolReminderPrefsChecked`);
 *  - план на 28 календарных дней от `now`: для каждого включённого протокола
 *    `frequencyPerWeek` вхождений в неделю (4 недели × freq), распределённых по дням
 *    `w*7 + floor(i*7/freq)`; моменты в прошлом пропускаются;
 *  - тихие часы (`shiftTimeOutOfQuietHours` из core/notifications) переносят напоминания
 *    на конец окна, если `quietAware && quietPrefs.quietEnabled`;
 *  - локальные уведомления — через `scheduleLocalNotificationAt`/`cancelLocalNotification`
 *    (APK/desktop; в web возвращают false — движок честно отдаёт scheduled=0);
 *  - id: `PROTOCOL_REMINDER_ID_BASE + protocolIndex*100 + occurrenceIndex`
 *    (диапазон 780000+, не пересекается с 41000–43000, 41000, 640000, 650000, 660000,
 *    690000, 730000, 760000–764999).
 *
 * Протоколы — справочные упражнения мобильности/прехаба, не диагноз и не лечение.
 *
 * @module protocol-reminders-engine
 */

import { shiftTimeOutOfQuietHours, type QuietHoursPrefs } from '../../core/notifications';
import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../core/native-bridge';
import type { JointProtocol } from './protocol-scheduler.engine';

export const PROTOCOL_REMINDER_PREFS_KEY = 'he_protocol_reminders_v1';
export const PROTOCOL_REMINDER_IDS_KEY = 'he_protocol_reminder_ids_v1';
export const PROTOCOL_REMINDER_ID_BASE = 780_000;
export const PROTOCOL_REMINDER_ID_STRIDE = 100;
export const DEFAULT_PROTOCOL_REMINDER_TIME = '09:00';

const MAX_PROTOCOL_IDS = 64;
const SCHEDULE_WEEKS = 4; // 28 дней

export interface ProtocolReminderPrefs {
  version: 1;
  enabled: boolean;
  /** Время напоминания по локальному времени, `HH:MM`. */
  time: string;
  protocolIds: string[];
  /** Учитывать тихие часы из core/notifications (дефолт true). */
  quietAware: boolean;
}

export interface ProtocolReminderEvent {
  id: number;
  protocolId: string;
  title: string;
  body: string;
  atMs: number;
}

export interface ProtocolReminderOpts {
  now?: Date;
  quietPrefs?: QuietHoursPrefs | null;
}

export interface ProtocolReminderSyncResult {
  scheduled: number;
  cancelled: number;
  shifted: number;
  ok: boolean;
}

export interface ProtocolReminderCancelResult {
  cancelled: number;
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function defaultProtocolReminderPrefs(): ProtocolReminderPrefs {
  return {
    version: 1,
    enabled: false,
    time: DEFAULT_PROTOCOL_REMINDER_TIME,
    protocolIds: [],
    quietAware: true,
  };
}

export function normalizeProtocolReminderTime(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_PROTOCOL_REMINDER_TIME;
  const trimmed = value.trim();
  return HHMM_RE.test(trimmed) ? trimmed : DEFAULT_PROTOCOL_REMINDER_TIME;
}

/** Санитизация префов: битые поля → дефолт, id протоколов — уникальные непустые строки. */
export function sanitizeProtocolReminderPrefs(raw: unknown): ProtocolReminderPrefs {
  const base = defaultProtocolReminderPrefs();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<Record<keyof ProtocolReminderPrefs, unknown>>;
  const protocolIds: string[] = [];
  if (Array.isArray(r.protocolIds)) {
    for (const value of r.protocolIds) {
      if (typeof value !== 'string') continue;
      const id = value.trim();
      if (!id || protocolIds.includes(id)) continue;
      protocolIds.push(id);
      if (protocolIds.length >= MAX_PROTOCOL_IDS) break;
    }
  }
  return {
    version: 1,
    enabled: r.enabled === true,
    time: normalizeProtocolReminderTime(r.time),
    protocolIds,
    quietAware: r.quietAware !== false,
  };
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return false;
    localStorage.setItem(key, value);
    if (typeof localStorage.getItem === 'function') return localStorage.getItem(key) === value;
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
    /* quota / приватный режим — молча */
  }
}

export function loadProtocolReminderPrefs(): ProtocolReminderPrefs {
  const raw = storageGet(PROTOCOL_REMINDER_PREFS_KEY);
  if (!raw) return defaultProtocolReminderPrefs();
  try {
    return sanitizeProtocolReminderPrefs(JSON.parse(raw));
  } catch {
    return defaultProtocolReminderPrefs();
  }
}

/**
 * Запись префов с подтверждением обратным чтением.
 * false — хранилище недоступно / квота / прочитанное значение не совпало.
 */
export function saveProtocolReminderPrefsChecked(prefs: ProtocolReminderPrefs): boolean {
  const clean = sanitizeProtocolReminderPrefs(prefs);
  return storageSet(PROTOCOL_REMINDER_PREFS_KEY, JSON.stringify(clean));
}

function loadStoredReminderIds(): number[] {
  const raw = storageGet(PROTOCOL_REMINDER_IDS_KEY);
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
  storageSet(PROTOCOL_REMINDER_IDS_KEY, JSON.stringify(ids));
}

function parseHm(time: string): { hour: number; minute: number } {
  const m = HHMM_RE.exec(time);
  if (!m) return { hour: 9, minute: 0 };
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function protocolReminderBody(protocol: JointProtocol, freq: number): string {
  const names = (Array.isArray(protocol.exercises) ? protocol.exercises : [])
    .map((ex) => (ex && typeof ex.name === 'string' ? ex.name.trim() : ''))
    .filter((name) => name.length > 0);
  let head: string;
  if (names.length === 0) head = 'Упражнения протокола';
  else if (names.length === 1) head = names[0];
  else head = `${names[0]} и ещё ${names.length - 1}`;
  return `${head} · ${freq}×/нед`;
}

function buildReminderPlanInternal(
  prefsInput: ProtocolReminderPrefs,
  protocols: JointProtocol[],
  opts?: ProtocolReminderOpts,
): { events: ProtocolReminderEvent[]; shifted: number } {
  const prefs = sanitizeProtocolReminderPrefs(prefsInput);
  const now = opts?.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : new Date();
  const nowMs = now.getTime();
  const events: ProtocolReminderEvent[] = [];
  let shifted = 0;
  if (!prefs.enabled || prefs.protocolIds.length === 0 || !Array.isArray(protocols) || protocols.length === 0) {
    return { events, shifted };
  }
  const selected = new Set(prefs.protocolIds);
  const { hour, minute } = parseHm(prefs.time);
  const quietPrefs = opts?.quietPrefs ?? null;
  const applyQuiet = prefs.quietAware && !!quietPrefs && quietPrefs.quietEnabled === true;

  protocols.forEach((protocol, protocolIndex) => {
    if (!protocol || typeof protocol.id !== 'string' || !selected.has(protocol.id)) return;
    const rawFreq = protocol.frequencyPerWeek;
    const freq = Math.max(1, Math.min(7, Math.round(Number.isFinite(rawFreq) ? rawFreq : 1)));
    const title = `Протокол: ${protocol.title || protocol.id}`;
    const body = protocolReminderBody(protocol, freq);
    for (let w = 0; w < SCHEDULE_WEEKS; w++) {
      for (let i = 0; i < freq; i++) {
        const occurrenceIndex = w * freq + i;
        const dayOffset = w * 7 + Math.floor((i * 7) / freq);
        const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hour, minute, 0, 0);
        const baseMs = baseDate.getTime();
        if (!Number.isFinite(baseMs) || baseMs <= nowMs) continue;
        let atMs = baseMs;
        if (applyQuiet) {
          const adjusted = shiftTimeOutOfQuietHours(baseMs, quietPrefs, nowMs);
          if (Number.isFinite(adjusted) && adjusted !== baseMs) {
            atMs = adjusted;
            shifted += 1;
          }
        }
        if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
        events.push({
          id: PROTOCOL_REMINDER_ID_BASE + protocolIndex * PROTOCOL_REMINDER_ID_STRIDE + occurrenceIndex,
          protocolId: protocol.id,
          title,
          body,
          atMs,
        });
      }
    }
  });

  events.sort((a, b) => a.atMs - b.atMs || a.id - b.id);
  return { events, shifted };
}

/**
 * План напоминаний на ближайшие 28 дней от `opts.now` (по умолчанию — сейчас).
 * Порядок детерминирован: по atMs, затем по id. Прошедшие моменты не попадают.
 */
export function buildProtocolReminderPlan(
  prefs: ProtocolReminderPrefs,
  protocols: JointProtocol[],
  opts?: ProtocolReminderOpts,
): ProtocolReminderEvent[] {
  return buildReminderPlanInternal(prefs, protocols, opts).events;
}

/**
 * Синхронизировать локальные напоминания: снять ранее запланированные id,
 * поставить новый план, сохранить только реально поставленные id.
 * Ничего не бросает: отказ платформы/хранилища отражается счётчиками.
 */
export async function syncProtocolReminders(
  prefs: ProtocolReminderPrefs,
  protocols: JointProtocol[],
  opts?: ProtocolReminderOpts,
): Promise<ProtocolReminderSyncResult> {
  let cancelled = 0;
  for (const id of loadStoredReminderIds()) {
    try {
      if (await cancelLocalNotification(id)) cancelled += 1;
    } catch {
      /* платформа без локальных уведомлений */
    }
  }
  storageRemove(PROTOCOL_REMINDER_IDS_KEY);

  const { events, shifted } = buildReminderPlanInternal(prefs, protocols, opts);
  const scheduledIds: number[] = [];
  for (const ev of events) {
    try {
      const ok = await scheduleLocalNotificationAt(ev.id, ev.title, ev.body, ev.atMs);
      if (ok) scheduledIds.push(ev.id);
    } catch {
      /* отказ платформы — не считаем запланированным */
    }
  }
  saveStoredReminderIds(scheduledIds);
  return { scheduled: scheduledIds.length, cancelled, shifted, ok: scheduledIds.length > 0 };
}

/** Снять все сохранённые id напоминаний протоколов и очистить ключ отслеживания. */
export async function cancelProtocolReminders(): Promise<ProtocolReminderCancelResult> {
  let cancelled = 0;
  for (const id of loadStoredReminderIds()) {
    try {
      if (await cancelLocalNotification(id)) cancelled += 1;
    } catch {
      /* платформа без локальных уведомлений */
    }
  }
  storageRemove(PROTOCOL_REMINDER_IDS_KEY);
  return { cancelled };
}
