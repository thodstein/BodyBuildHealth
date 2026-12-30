/**
 * bb-reminders.engine.ts — D-10 (сборка плана 2026-12-21): напоминания ББ-авто.
 *
 * Локальные уведомления (APK / Windows desktop) / превью расписания (web):
 *  - тренировка из плана (день плана + условное время 18:00);
 *  - недельный чек-ин (конец недели, 09:00).
 *
 * Напоминания — помощник, не медицинская рекомендация; время условное.
 * ID: 650000..650199 — вне зарезервированных диапазонов (41000/42000/8801/
 * 640000/690000/730000). Планирование детерминировано при фиксированном `now`.
 */
import { isCapacitorNative, isDesktopApp } from '../../core/app-platform';
import {
  cancelDesktopReminders,
  desktopReminderCapability,
  desktopReminderRequestPermission,
  scheduleDesktopReminders,
} from '../../core/desktop-reminder-driver';
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  formatLocalIsoSeconds,
  loadQuietHoursPrefs,
  quietShiftNoResurrect,
  type QuietHoursPrefs,
} from '../../core/quiet-hours';

export const BB_REMINDER_IDS_KEY = 'he_bb_reminder_ids_v1';
export const BB_REMINDER_SOURCE_KEY = 'he_bb_reminder_source_v1';
export const BB_REMINDER_ID_BASE = 650_000;

const MAX_REMINDER_SLOTS = 200;
const DEFAULT_HORIZON_DAYS = 21;
const DEFAULT_MAX_ITEMS = 40;
const MAX_TRACKED_IDS = 100;
const DEFAULT_WORKOUT_HOUR = 18;
const DEFAULT_CHECKIN_HOUR = 9;

export type BBReminderKind = 'workout' | 'weekly_checkin';

export interface BBReminder {
  id: number;
  kind: BBReminderKind;
  dateISO: string;
  atISO: string;
  title: string;
  body: string;
}

export interface BBReminderPlanOpts {
  now?: Date;
  horizonDays?: number;
  maxItems?: number;
  workoutHour?: number;
  checkinHour?: number;
  /** Тихие часы: undefined — из `he_notify_prefs_v1`; явный null — выключены. */
  quietPrefs?: QuietHoursPrefs | null;
}

/** Компактный снимок плана для пересборки напоминаний на старте (без всего плана). */
export interface BBReminderSourceSession {
  weekOffset?: number;
  day?: number;
  sessionTag?: string;
  character?: string;
  exercisesCount?: number;
}

export interface BBReminderSourceWeek {
  week: number;
  deload?: boolean;
  isDeloadLike?: boolean;
  sessions: BBReminderSourceSession[];
}

export interface BBReminderSource {
  format: 'bb-reminder-source-v1';
  planId?: string;
  planName?: string;
  planStartWeek?: string;
  weeks: BBReminderSourceWeek[];
}

export interface BBReminderDeps {
  isNative?: () => boolean;
  isDesktop?: () => boolean;
  getCapability?: () => Promise<{ permission: BBNotifyPermission }>;
  requestPermission?: () => Promise<BBNotifyPermission>;
  schedule?: (
    items: Array<{ id: number; at: Date; title: string; body: string }>,
  ) => Promise<{ ok: boolean; error?: string }>;
  cancel?: (ids: number[]) => Promise<void>;
}

export type BBNotifyPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface BBSyncRemindersResult {
  status: 'scheduled' | 'preview' | 'unsupported' | 'denied' | 'error';
  scheduled: number;
  ids: number[];
  note: string;
  reminders: BBReminder[];
}

function normalizeHour(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(23, Math.floor(value))) : fallback;
}

function localAtMs(dateISO: string, hour: number): number | null {
  const d = parseLocalIsoDate(dateISO);
  if (!d) return null;
  d.setHours(hour, 0, 0, 0);
  const t = d.getTime();
  return Number.isFinite(t) ? t : null;
}

function parseAtIsoLocal(atISO: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(atISO);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), 0);
  return Number.isFinite(d.getTime()) ? d : null;
}

function capFirst(text: string): string {
  const s = String(text || '').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Сжать план до компактного источника напоминаний (детерминированно, без мутаций). */
export function makeBBReminderSource(plan: any): BBReminderSource {
  const src: BBReminderSource = { format: 'bb-reminder-source-v1', weeks: [] };
  if (!plan || typeof plan !== 'object') return src;
  if (typeof plan.id === 'string' && plan.id) src.planId = plan.id;
  else if (typeof plan.planId === 'string' && plan.planId) src.planId = plan.planId;
  const patternName = plan.pattern && typeof plan.pattern === 'object' ? plan.pattern.name : undefined;
  if (typeof patternName === 'string' && patternName.trim()) src.planName = patternName.trim();
  else if (typeof plan.planName === 'string' && plan.planName.trim()) src.planName = plan.planName.trim();
  const start = plan.planStartWeek ?? plan.inputSnapshot?.planStartWeek;
  if (typeof start === 'string' && isIsoDate(start)) src.planStartWeek = start;
  const rawWeeks = Array.isArray(plan.weeks) ? plan.weeks : [];
  for (let wi = 0; wi < rawWeeks.length; wi++) {
    const wk: any = rawWeeks[wi];
    if (!wk || typeof wk !== 'object') continue;
    const weekNum = Number.isFinite(Number(wk.week)) ? Number(wk.week) : wi + 1;
    const sessionsRaw = Array.isArray(wk.sessions) ? wk.sessions : [];
    const sessions: BBReminderSourceSession[] = [];
    for (const sess of sessionsRaw) {
      if (!sess || typeof sess !== 'object') continue;
      const entry: BBReminderSourceSession = {};
      const off = Number((sess as any).weekOffset);
      if (Number.isFinite(off) && off > 0) entry.weekOffset = Math.floor(off);
      const day = Number((sess as any).day);
      if (Number.isFinite(day) && day > 0) entry.day = Math.floor(day);
      const tag = String((sess as any).sessionTag || '').trim();
      if (tag) entry.sessionTag = tag;
      const ch = String((sess as any).character || '').trim();
      if (ch) entry.character = ch;
      const count = Array.isArray((sess as any).exercises)
        ? (sess as any).exercises.length
        : Number.isFinite(Number((sess as any).exercisesCount))
          ? Math.max(0, Math.floor(Number((sess as any).exercisesCount)))
          : 0;
      entry.exercisesCount = count;
      sessions.push(entry);
    }
    const w: BBReminderSourceWeek = { week: weekNum, sessions };
    if (wk.deload === true) w.deload = true;
    if (wk.isDeloadLike === true) w.isDeloadLike = true;
    src.weeks.push(w);
  }
  src.weeks.sort((a, b) => a.week - b.week);
  return src;
}

export function isBBReminderSource(value: unknown): value is BBReminderSource {
  const v: any = value;
  return !!v && typeof v === 'object' && v.format === 'bb-reminder-source-v1' && Array.isArray(v.weeks);
}

/** Достать компактный источник из localStorage (для пересборки на старте приложения). */
export function loadStoredBBReminderSource(): BBReminderSource | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BB_REMINDER_SOURCE_KEY) : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isBBReminderSource(parsed) ? makeBBReminderSource(parsed) : null;
  } catch {
    return null;
  }
}

interface ReminderDraft {
  kind: BBReminderKind;
  dateISO: string;
  atISO: string;
  title: string;
  body: string;
}

/**
 * Чистое планирование напоминаний в окне [now, now + horizonDays].
 * Тренировки — 18:00 (условно), недельный чек-ин — конец недели, 09:00.
 * Прошедшие слоты пропускаются; IDs назначаются после детерминированной сортировки.
 */
export function buildBBReminderPlan(planOrSource: any, opts?: BBReminderPlanOpts): BBReminder[] {
  const source = isBBReminderSource(planOrSource)
    ? makeBBReminderSource(planOrSource)
    : makeBBReminderSource(planOrSource);
  if (source.weeks.length === 0) return [];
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

  const workoutHour = normalizeHour(opts?.workoutHour, DEFAULT_WORKOUT_HOUR);
  const checkinHour = normalizeHour(opts?.checkinHour, DEFAULT_CHECKIN_HOUR);
  const anchorISO = source.planStartWeek && isIsoDate(source.planStartWeek) ? source.planStartWeek : localIsoDate(now);

  const drafts: ReminderDraft[] = [];
  const pushDraft = (kind: BBReminderKind, dateISO: string, hour: number, title: string, body: string) => {
    if (!isIsoDate(dateISO)) return;
    const rawAtMs = localAtMs(dateISO, hour);
    if (rawAtMs == null) return;
    // Тихие часы: срабатывание в окне переносится на его конец (без воскрешения
    // прошедших); дата/atISO — по факту перенесённого момента (может смениться день).
    const atMs = quietShiftNoResurrect(rawAtMs, quiet, nowMs);
    if (!Number.isFinite(atMs) || atMs < nowMs || atMs > horizonEndMs) return;
    const dt = new Date(atMs);
    drafts.push({
      kind,
      dateISO: localIsoDate(dt),
      atISO: formatLocalIsoSeconds(dt),
      title,
      body,
    });
  };

  for (const wk of source.weeks) {
    const weekNum = Number.isFinite(wk.week) ? wk.week : 1;
    const deload = !!(wk.deload || wk.isDeloadLike);
    for (const sess of wk.sessions) {
      const offset = (() => {
        if (typeof sess.weekOffset === 'number' && sess.weekOffset > 0) return sess.weekOffset;
        const day = typeof sess.day === 'number' && sess.day > 0 ? sess.day : 1;
        return (weekNum - 1) * 7 + day;
      })();
      const dateISO = shiftIsoDate(anchorISO, offset - 1);
      const tag = capFirst(sess.sessionTag || 'тренировка');
      const title = `Тренировка: ${tag}${deload ? ' (разгрузка)' : ''}`;
      const parts = [`Неделя ${weekNum}`];
      if (sess.character) parts.push(sess.character);
      if (sess.exercisesCount) parts.push(`${sess.exercisesCount} упр.`);
      if (deload) parts.push('разгрузка');
      pushDraft('workout', dateISO, workoutHour, title, `${parts.join(' · ')} · план ББ-авто`);
    }
    const checkinDate = shiftIsoDate(anchorISO, weekNum * 7 - 1);
    pushDraft(
      'weekly_checkin',
      checkinDate,
      checkinHour,
      'Недельный чек-ин',
      `Итоги недели ${weekNum}: вес утром натощак, талия, сон и самочувствие — запишите в дневник.`,
    );
  }

  drafts.sort(
    (a, b) =>
      a.atISO.localeCompare(b.atISO) ||
      a.dateISO.localeCompare(b.dateISO) ||
      a.kind.localeCompare(b.kind) ||
      a.title.localeCompare(b.title),
  );

  const limit = Math.min(maxItems, MAX_REMINDER_SLOTS);
  const out: BBReminder[] = [];
  for (let i = 0; i < drafts.length && i < limit; i++) {
    const d = drafts[i];
    out.push({ id: BB_REMINDER_ID_BASE + i, ...d });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Storage (tracked ids + source)                                      */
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
    /* quota / приватный режим */
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function loadTrackedBBReminderIds(): number[] {
  try {
    const raw = readStorage(BB_REMINDER_IDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (x): x is number =>
        typeof x === 'number' &&
        Number.isInteger(x) &&
        x >= BB_REMINDER_ID_BASE &&
        x < BB_REMINDER_ID_BASE + MAX_REMINDER_SLOTS,
    );
  } catch {
    return [];
  }
}

function saveTrackedBBReminderIds(ids: number[]): void {
  try {
    const clean = ids
      .filter(
        (x) =>
          typeof x === 'number' &&
          Number.isInteger(x) &&
          x >= BB_REMINDER_ID_BASE &&
          x < BB_REMINDER_ID_BASE + MAX_REMINDER_SLOTS,
      )
      .slice(0, MAX_TRACKED_IDS);
    writeStorage(BB_REMINDER_IDS_KEY, JSON.stringify(clean));
  } catch {
    /* ignore */
  }
}

function saveBBReminderSource(source: BBReminderSource): void {
  try {
    writeStorage(BB_REMINDER_SOURCE_KEY, JSON.stringify(source));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Capacitor LocalNotifications (lazy, только native)                 */
/* ------------------------------------------------------------------ */

function mapDisplayPermission(v: unknown): BBNotifyPermission {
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

async function nativeCapability(): Promise<{ available: boolean; permission: BBNotifyPermission }> {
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

async function nativeRequestPermission(): Promise<BBNotifyPermission> {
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
function resolvePlatformFlags(deps?: Pick<BBReminderDeps, 'isNative' | 'isDesktop'>): {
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

async function desktopCapability(): Promise<{ available: boolean; permission: BBNotifyPermission }> {
  const cap = await desktopReminderCapability();
  return { available: cap.available, permission: cap.permission };
}

async function desktopRequestPermission(): Promise<BBNotifyPermission> {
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
  'В вебе напоминания не отправляются — доступны в APK (локальные уведомления); используйте план и трекер.';
const EMPTY_NOTE = 'Нет будущих напоминаний в горизонте';

function errText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return 'неизвестная ошибка';
}

/**
 * Пересобрать локальные напоминания ББ-плана (APK) или вернуть превью (web).
 * Ошибки не бросает: статус/примечание честно отражают результат.
 * Перед планированием отменяет ранее tracked id; сохраняет новые только при успехе.
 */
export async function syncBBReminders(
  planOrSource: any,
  opts?: BBReminderPlanOpts,
  deps?: BBReminderDeps,
): Promise<BBSyncRemindersResult> {
  try {
    const source = isBBReminderSource(planOrSource) ? planOrSource : makeBBReminderSource(planOrSource);
    const reminders = buildBBReminderPlan(source, opts);
    const ids = reminders.map((r) => r.id);
    const { native, desktop } = resolvePlatformFlags(deps);
    if (reminders.length === 0) {
      const tracked = loadTrackedBBReminderIds();
      if (tracked.length > 0) {
        try {
          if (typeof deps?.cancel === 'function') await deps.cancel(tracked);
          else if (native) await nativeCancel(tracked);
          else if (desktop) await desktopCancel(tracked);
        } catch (e) {
          return {
            status: 'error',
            scheduled: 0,
            ids: [],
            note: `Не удалось отменить прежние напоминания: ${errText(e)}`,
            reminders: [],
          };
        }
        removeStorage(BB_REMINDER_IDS_KEY);
        removeStorage(BB_REMINDER_SOURCE_KEY);
      } else {
        removeStorage(BB_REMINDER_SOURCE_KEY);
      }
      return { status: 'preview', scheduled: 0, ids: [], note: EMPTY_NOTE, reminders: [] };
    }

    const injectedSchedule = typeof deps?.schedule === 'function';
    if (!injectedSchedule && !native && !desktop) {
      return { status: 'preview', scheduled: 0, ids, note: PREVIEW_NOTE, reminders };
    }

    const hasPermHooks = typeof deps?.getCapability === 'function' || typeof deps?.requestPermission === 'function';
    let permission: BBNotifyPermission = 'granted';
    if (hasPermHooks) {
      try {
        if (typeof deps?.getCapability === 'function') {
          const cap = await deps.getCapability();
          permission = cap?.permission || 'prompt';
        } else {
          permission = 'prompt';
        }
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

    const tracked = loadTrackedBBReminderIds();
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

    saveTrackedBBReminderIds(ids);
    saveBBReminderSource(makeBBReminderSource(source));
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
 * Снять все отслеживаемые напоминания ББ-авто и очистить ключи.
 * APK — Capacitor LocalNotifications, desktop — планировщик main-процесса;
 * на web/Telegram без deps.cancel плагин не дёргается (браузерных уведомлений нет).
 */
export async function cancelBBReminders(
  deps?: Pick<BBReminderDeps, 'cancel' | 'isNative' | 'isDesktop'>,
): Promise<{ cancelled: number }> {
  const tracked = loadTrackedBBReminderIds();
  if (tracked.length === 0) {
    removeStorage(BB_REMINDER_IDS_KEY);
    removeStorage(BB_REMINDER_SOURCE_KEY);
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
      cancelled = tracked.length;
    }
  } catch {
    cancelled = 0;
  }
  if (cancelled === tracked.length) {
    removeStorage(BB_REMINDER_IDS_KEY);
    removeStorage(BB_REMINDER_SOURCE_KEY);
  }
  return { cancelled };
}

/** Пересобрать сохранённые напоминания ББ-авто (старт приложения / возврат вкладки). */
export async function resyncBBRemindersFromStored(
  opts?: BBReminderPlanOpts,
  deps?: BBReminderDeps,
): Promise<BBSyncRemindersResult | null> {
  const source = loadStoredBBReminderSource();
  if (!source) return null;
  return syncBBReminders(source, opts, deps);
}
