/**
 * strength-sport-reminders.engine.ts — напоминания плана ТА/стронга (P2).
 *
 * Локальные уведомления (APK / Windows desktop) / превью расписания (web);
 * напоминания — помощник, не медицинская рекомендация; время условное,
 * расписание соревнований уточняет пользователь.
 *
 * ID: 640000..640199 — вне зарезервированных диапазонов core (41000 / 690000 / 730000).
 */
import type { StrengthSportPlan } from './strength-sport.types';
import { sessionDateIso } from './strength-sport-export';
import { isIsoDate, localIsoDate } from '../../core/local-date';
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
  desktopReminderRequestPermission,
  scheduleDesktopReminders,
} from '../../core/desktop-reminder-driver';

export const SS_REMINDER_IDS_KEY = 'he_ss_reminder_ids_v1';
export const SS_REMINDER_ID_BASE = 640_000;

const MAX_REMINDER_SLOTS = 200;
const DEFAULT_HORIZON_DAYS = 21;
const DEFAULT_MAX_ITEMS = 40;
const MAX_TRACKED_IDS = 100;

export type SSReminderKind = 'session' | 'weigh_in' | 'competition';

export interface SSReminder {
  id: number;
  kind: SSReminderKind;
  dateISO: string;
  atISO: string;
  title: string;
  body: string;
}

export interface SSReminderPlanOpts {
  now?: Date;
  horizonDays?: number;
  maxItems?: number;
  /** Тихие часы: undefined — из `he_notify_prefs_v1`; явный null — выключены. */
  quietPrefs?: QuietHoursPrefs | null;
}

type SSNotifyPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface SSReminderDeps {
  isNative?: () => boolean;
  isDesktop?: () => boolean;
  getCapability?: () => Promise<{ permission: SSNotifyPermission }>;
  requestPermission?: () => Promise<SSNotifyPermission>;
  schedule?: (
    items: Array<{ id: number; at: Date; title: string; body: string }>,
  ) => Promise<{ ok: boolean; error?: string }>;
  cancel?: (ids: number[]) => Promise<void>;
}

export interface SSSyncRemindersResult {
  status: 'scheduled' | 'preview' | 'unsupported' | 'denied' | 'error';
  scheduled: number;
  ids: number[];
  note: string;
  reminders: SSReminder[];
}

const SS_SESSION_TAG_RU: Record<string, string> = {
  snatch_day: 'Рывок',
  clean_day: 'Взятие',
  strength_day: 'Сила',
  technique_day: 'Техника',
  overhead_day: 'Жим',
  event_day: 'Ивент',
};

function localAtMs(dateISO: string, hour: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour, 0, 0, 0);
  const t = d.getTime();
  return Number.isFinite(t) ? t : null;
}

function parseAtIsoLocal(atISO: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(atISO);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), 0);
  return Number.isFinite(d.getTime()) ? d : null;
}

interface SSReminderDraft {
  kind: SSReminderKind;
  dateISO: string;
  atISO: string;
  title: string;
  body: string;
}

/**
 * Чистое планирование напоминаний в окне [now, now + horizonDays].
 * Сессии — 09:00 / 18:00 (вечер), старт — 09:00, взвешивание ТА — 07:00;
 * время условное (помощник, не медицинская рекомендация), прошедшие пропускаются.
 */
export function buildSSReminderPlan(
  plan: StrengthSportPlan | null | undefined,
  opts?: SSReminderPlanOpts,
): SSReminder[] {
  if (!plan || typeof plan !== 'object') return [];
  const rawNow = opts?.now;
  const now = rawNow instanceof Date && Number.isFinite(rawNow.getTime()) ? rawNow : new Date();
  const nowMs = now.getTime();
  const quiet = opts?.quietPrefs === undefined ? loadQuietHoursPrefs() : opts.quietPrefs;
  const rawHorizon = opts?.horizonDays;
  const horizonDays =
    typeof rawHorizon === 'number' && Number.isFinite(rawHorizon) ? Math.max(0, rawHorizon) : DEFAULT_HORIZON_DAYS;
  const horizonEndMs = nowMs + horizonDays * 86_400_000;
  const rawMax = opts?.maxItems;
  const maxItems =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(0, Math.min(MAX_REMINDER_SLOTS, Math.floor(rawMax)))
      : DEFAULT_MAX_ITEMS;
  if (maxItems <= 0) return [];

  // Слот в окне [now, now + horizonDays] с учётом тихих часов: время в окне
  // переносится на его конец (без воскрешения), дата/atISO — по факту сдвига.
  const shiftedSlot = (dateISO: string, hour: number): { dateISO: string; atISO: string } | null => {
    if (!isIsoDate(dateISO)) return null;
    const rawAtMs = localAtMs(dateISO, hour);
    if (rawAtMs == null) return null;
    const atMs = quietShiftNoResurrect(rawAtMs, quiet, nowMs);
    if (!Number.isFinite(atMs) || atMs < nowMs || atMs > horizonEndMs) return null;
    const dt = new Date(atMs);
    return { dateISO: localIsoDate(dt), atISO: formatLocalIsoSeconds(dt) };
  };

  const drafts: SSReminderDraft[] = [];
  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  for (const wk of weeksData) {
    const sessions = Array.isArray(wk?.sessions) ? wk.sessions : [];
    for (const sess of sessions) {
      if (!sess) continue;
      const dateISO = sessionDateIso(plan, wk, sess);
      if (!dateISO || !isIsoDate(dateISO)) continue;
      const hour = sess.time === 'evening' ? 18 : 9;
      const slot = shiftedSlot(dateISO, hour);
      if (!slot) continue;
      const rawTag = String(sess.sessionTag || '');
      const tag = SS_SESSION_TAG_RU[rawTag] ?? (rawTag || 'Сессия');
      const exercisesCount = Array.isArray(sess.exercises) ? sess.exercises.length : 0;
      drafts.push({
        kind: 'session',
        dateISO: slot.dateISO,
        atISO: slot.atISO,
        title: `Тренировка: ${tag}`,
        body: `Неделя ${wk.week} · ${sess.character ?? ''} · ${exercisesCount} упр.`,
      });
    }
  }

  const snap: any = (plan as any).inputSnapshot;
  const rawComp = snap?.competitionDate ?? (plan as any).competitionDate;
  const compDate = typeof rawComp === 'string' && isIsoDate(rawComp) ? rawComp : null;
  if (compDate) {
    const compSlot = shiftedSlot(compDate, 9);
    if (compSlot) {
      drafts.push({
        kind: 'competition',
        dateISO: compSlot.dateISO,
        atISO: compSlot.atISO,
        title: 'Старт: соревнование',
        body: 'Соревновательный день · время условное (09:00), уточните расписание',
      });
    }
    // Взвешивание за 2 ч до старта — правило ТА (IWF TCRR 2025); для стронга
    // правила в репозитории не заданы → нет данных, напоминание не добавляем.
    const isTA = plan.mode === 'weightlifting' || snap?.weightCutProtocolSS?.weighInType === 'same_day_2h';
    const weighSlot = isTA ? shiftedSlot(compDate, 7) : null;
    if (weighSlot) {
      drafts.push({
        kind: 'weigh_in',
        dateISO: weighSlot.dateISO,
        atISO: weighSlot.atISO,
        title: 'Взвешивание (за 2 ч до старта — IWF TCRR 2025)',
        body: 'Взвешивание начинается за 2 ч до старта; время условное (07:00), уточните расписание',
      });
    }
  }

  // Сортировка по atISO; тай-брейк детерминированный (вид/дата/заголовок),
  // затем id присваивается по индексу отсортированного списка.
  drafts.sort(
    (a, b) =>
      a.atISO.localeCompare(b.atISO) ||
      a.dateISO.localeCompare(b.dateISO) ||
      a.kind.localeCompare(b.kind) ||
      a.title.localeCompare(b.title),
  );

  const limit = Math.min(maxItems, MAX_REMINDER_SLOTS);
  const out: SSReminder[] = [];
  for (let i = 0; i < drafts.length && i < limit; i++) {
    const d = drafts[i];
    out.push({
      id: SS_REMINDER_ID_BASE + i,
      kind: d.kind,
      dateISO: d.dateISO,
      atISO: d.atISO,
      title: d.title,
      body: d.body,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Storage (tracked ids)                                               */
/* ------------------------------------------------------------------ */

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* quota / приватный режим — не роняем UI */
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Сохранённые id напоминаний ТА/стронга (пусто при битом JSON/вне диапазона). */
export function loadTrackedSSReminderIds(): number[] {
  try {
    const raw = readStorage(SS_REMINDER_IDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (x): x is number =>
        typeof x === 'number' &&
        Number.isInteger(x) &&
        x >= SS_REMINDER_ID_BASE &&
        x < SS_REMINDER_ID_BASE + MAX_REMINDER_SLOTS,
    );
  } catch {
    return [];
  }
}

function saveTrackedSSReminderIds(ids: number[]): void {
  try {
    const clean = ids
      .filter(
        (x) =>
          typeof x === 'number' &&
          Number.isInteger(x) &&
          x >= SS_REMINDER_ID_BASE &&
          x < SS_REMINDER_ID_BASE + MAX_REMINDER_SLOTS,
      )
      .slice(0, MAX_TRACKED_IDS);
    writeStorage(SS_REMINDER_IDS_KEY, JSON.stringify(clean));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Capacitor LocalNotifications (lazy, только native)                  */
/* ------------------------------------------------------------------ */

function mapDisplayPermission(v: unknown): SSNotifyPermission {
  if (v === 'granted') return 'granted';
  if (v === 'denied') return 'denied';
  if (v === 'prompt' || v === 'prompt-with-rationale') return 'prompt';
  return 'unsupported';
}

async function loadNativeNotifications(): Promise<any | null> {
  try {
    const mod: any = await import('@capacitor/local-notifications');
    const plugin = mod?.LocalNotifications ?? mod?.default?.LocalNotifications ?? mod?.default ?? null;
    return plugin || null;
  } catch {
    return null;
  }
}

async function nativeCapability(): Promise<{ available: boolean; permission: SSNotifyPermission }> {
  const plugin = await loadNativeNotifications();
  if (!plugin) return { available: false, permission: 'unsupported' };
  try {
    if (typeof plugin.checkPermissions === 'function') {
      const perm = await plugin.checkPermissions();
      return { available: true, permission: mapDisplayPermission(perm?.display) };
    }
    return { available: true, permission: 'prompt' };
  } catch {
    return { available: true, permission: 'prompt' };
  }
}

async function nativeRequestPermission(): Promise<SSNotifyPermission> {
  const plugin = await loadNativeNotifications();
  if (!plugin) return 'unsupported';
  try {
    if (typeof plugin.requestPermissions !== 'function') return 'unsupported';
    const perm = await plugin.requestPermissions();
    return mapDisplayPermission(perm?.display);
  } catch {
    return 'unsupported';
  }
}

async function nativeSchedule(
  items: Array<{ id: number; at: Date; title: string; body: string }>,
): Promise<{ ok: boolean; error?: string }> {
  const plugin = await loadNativeNotifications();
  if (!plugin || typeof plugin.schedule !== 'function') {
    return { ok: false, error: 'плагин локальных уведомлений недоступен' };
  }
  await plugin.schedule({
    notifications: items.map((it) => ({
      id: it.id,
      title: it.title,
      body: it.body,
      schedule: { at: it.at },
    })),
  });
  return { ok: true };
}

async function nativeCancel(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const plugin = await loadNativeNotifications();
  if (!plugin || typeof plugin.cancel !== 'function') {
    throw new Error('плагин локальных уведомлений недоступен');
  }
  await plugin.cancel({ notifications: ids.map((id) => ({ id })) });
}

/* ------------------------------------------------------------------ */
/* Windows desktop (main-процесс, desktop-bridge)                      */
/* ------------------------------------------------------------------ */

/**
 * Платформа локальных напоминаний: explicit deps.isNative/isDesktop (тесты),
 * иначе app-platform: desktop проверяется раньше Capacitor (как в detectAppPlatform).
 */
function resolvePlatformFlags(deps?: Pick<SSReminderDeps, 'isNative' | 'isDesktop'>): {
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

async function desktopCapability(): Promise<{ available: boolean; permission: SSNotifyPermission }> {
  const cap = await desktopReminderCapability();
  return { available: cap.available, permission: cap.permission };
}

async function desktopRequestPermission(): Promise<SSNotifyPermission> {
  return desktopReminderRequestPermission();
}

async function desktopSchedule(items: Array<{ id: number; at: Date; title: string; body: string }>): Promise<{
  ok: boolean;
  error?: string;
}> {
  const res = await scheduleDesktopReminders(items);
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

async function desktopCancel(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const ok = await cancelDesktopReminders(ids);
  if (!ok) throw new Error('планировщик уведомлений Windows недоступен');
}

/* ------------------------------------------------------------------ */
/* Sync / cancel                                                       */
/* ------------------------------------------------------------------ */

const PERM_DENIED_NOTE = 'Разрешение на уведомления не выдано — включите в настройках';
const PERM_UNSUPPORTED_NOTE = 'Локальные уведомления недоступны на этом устройстве';
const PREVIEW_NOTE =
  'В вебе напоминания не отправляются — доступны в APK (локальные уведомления); используйте календарь/.ics';
const EMPTY_NOTE = 'Нет будущих напоминаний в горизонте';

function errText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return 'неизвестная ошибка';
}

/**
 * Пересобрать локальные напоминания плана (APK) или вернуть превью (web).
 * Ошибки не бросает: статус/примечание честно отражают результат.
 * Перед планированием отменяет ранее tracked id; сохраняет новые только при успехе.
 */
export async function syncSSReminders(
  plan: StrengthSportPlan | null | undefined,
  opts?: SSReminderPlanOpts,
  deps?: SSReminderDeps,
): Promise<SSSyncRemindersResult> {
  try {
    const reminders = buildSSReminderPlan(plan, opts);
    const ids = reminders.map((r) => r.id);
    const { native, desktop } = resolvePlatformFlags(deps);
    if (reminders.length === 0) {
      // 0 будущих напоминаний: ранее запланированные tracked id всё равно снимаем,
      // а ключ очищаем только после успешной отмены.
      const tracked = loadTrackedSSReminderIds();
      if (tracked.length > 0) {
        try {
          if (typeof deps?.cancel === 'function') await deps.cancel(tracked);
          else if (native) await nativeCancel(tracked);
          else if (desktop) await desktopCancel(tracked);
          // не native/desktop и без deps.cancel — браузерных уведомлений нет, отменять нечего
        } catch (e) {
          return {
            status: 'error',
            scheduled: 0,
            ids: [],
            note: `Не удалось отменить прежние напоминания: ${errText(e)}`,
            reminders: [],
          };
        }
        removeStorage(SS_REMINDER_IDS_KEY);
      }
      return { status: 'preview', scheduled: 0, ids: [], note: EMPTY_NOTE, reminders: [] };
    }

    const injectedSchedule = typeof deps?.schedule === 'function';
    if (!injectedSchedule && !native && !desktop) {
      return { status: 'preview', scheduled: 0, ids, note: PREVIEW_NOTE, reminders };
    }

    const hasPermHooks = typeof deps?.getCapability === 'function' || typeof deps?.requestPermission === 'function';

    let permission: SSNotifyPermission = 'granted';
    if (hasPermHooks) {
      try {
        if (typeof deps?.getCapability === 'function') {
          const cap = await deps.getCapability();
          permission = cap?.permission || 'prompt';
        } else {
          permission = 'prompt';
        }
        // denied/unsupported не переспрашиваем; prompt — пробуем запросить.
        if (
          permission !== 'granted' &&
          permission !== 'denied' &&
          permission !== 'unsupported' &&
          typeof deps?.requestPermission === 'function'
        ) {
          permission = await deps.requestPermission();
        }
      } catch {
        permission = 'unsupported';
      }
    } else if (!injectedSchedule) {
      const cap = desktop ? await desktopCapability() : await nativeCapability();
      if (!cap.available) {
        return { status: 'unsupported', scheduled: 0, ids, note: PERM_UNSUPPORTED_NOTE, reminders };
      }
      permission = cap.permission;
      if (permission === 'prompt') {
        permission = desktop ? await desktopRequestPermission() : await nativeRequestPermission();
      }
    }

    if (permission === 'unsupported') {
      return { status: 'unsupported', scheduled: 0, ids, note: PERM_UNSUPPORTED_NOTE, reminders };
    }
    if (permission !== 'granted') {
      return { status: 'denied', scheduled: 0, ids, note: PERM_DENIED_NOTE, reminders };
    }

    // Отменяем прежние tracked id перед постановкой новых.
    const tracked = loadTrackedSSReminderIds();
    if (tracked.length > 0) {
      try {
        if (typeof deps?.cancel === 'function') await deps.cancel(tracked);
        else if (native) await nativeCancel(tracked);
        else if (desktop) await desktopCancel(tracked);
      } catch (e) {
        return {
          status: 'error',
          scheduled: 0,
          ids,
          note: `Не удалось отменить прежние напоминания: ${errText(e)}`,
          reminders,
        };
      }
    }

    const items: Array<{ id: number; at: Date; title: string; body: string }> = [];
    for (const r of reminders) {
      const at = parseAtIsoLocal(r.atISO);
      if (!at) {
        return {
          status: 'error',
          scheduled: 0,
          ids,
          note: `Некорректное время напоминания: ${r.atISO}`,
          reminders,
        };
      }
      items.push({ id: r.id, at, title: r.title, body: r.body });
    }

    let res: { ok: boolean; error?: string } | null = null;
    try {
      if (injectedSchedule) res = await deps!.schedule!(items);
      else if (desktop) res = await desktopSchedule(items);
      else res = await nativeSchedule(items);
    } catch (e) {
      return {
        status: 'error',
        scheduled: 0,
        ids,
        note: `Не удалось запланировать напоминания: ${errText(e)}`,
        reminders,
      };
    }
    if (!res || res.ok !== true) {
      return {
        status: 'error',
        scheduled: 0,
        ids,
        note: res?.error
          ? `Не удалось запланировать напоминания: ${res.error}`
          : 'Не удалось запланировать напоминания',
        reminders,
      };
    }

    saveTrackedSSReminderIds(ids);
    return {
      status: 'scheduled',
      scheduled: ids.length,
      ids,
      note: `Запланировано: ${ids.length}`,
      reminders,
    };
  } catch (e) {
    return {
      status: 'error',
      scheduled: 0,
      ids: [],
      note: `Ошибка напоминаний: ${errText(e)}`,
      reminders: [],
    };
  }
}

/**
 * Снять все отслеживаемые напоминания ТА/стронга и очистить ключ.
 * APK — Capacitor LocalNotifications, desktop — планировщик main-процесса;
 * на web/Telegram без deps.cancel плагин не дёргается (браузерных уведомлений нет).
 */
export async function cancelSSReminders(
  deps?: Pick<SSReminderDeps, 'cancel' | 'isNative' | 'isDesktop'>,
): Promise<{ cancelled: number }> {
  const tracked = loadTrackedSSReminderIds();
  if (tracked.length === 0) {
    removeStorage(SS_REMINDER_IDS_KEY);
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
      await nativeCancel(tracked);
      cancelled = tracked.length;
    } else {
      // не native/desktop и без deps.cancel — браузерных уведомлений нет, отменять нечего
      cancelled = tracked.length;
    }
  } catch {
    cancelled = 0;
  }
  // Ключ не трогаем при ошибке отмены: иначе напоминания останутся в системе,
  // а приложение забудет их id.
  if (cancelled === tracked.length) removeStorage(SS_REMINDER_IDS_KEY);
  return { cancelled };
}
