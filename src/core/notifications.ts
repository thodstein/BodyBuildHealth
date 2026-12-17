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
import { isIsoDate } from './local-date';
import { isCapacitorNative } from './app-platform';
import { readCoachReminderSettings } from '../engines/coach/coach-reminders.engine';

export const NOTIFY_PREFS_KEY = 'he_notify_prefs_v1';
export const NOTIFY_DUE_IDS_KEY = 'he_notify_due_ids_v1';
/** База id разовых напоминаний о заметках/задачах (не пересекается с 41000/42000/730000). */
export const NOTIFY_DUE_ID_BASE = 690_000;
/** Время напоминания о заметках со сроком по умолчанию (локальное). */
export const DEFAULT_NOTE_REMINDER_TIME = '09:00';

export interface FeatureNotifyPrefs {
  version: 1;
  /** Напоминать о заметках со сроком (dueAt) в noteTime по местному времени. */
  notes: boolean;
  /** Напоминать о задачах планера со временем напоминания. */
  tasks: boolean;
  /** Время напоминания о заметках со сроком, `HH:MM` (по умолчанию 09:00). */
  noteTime?: string;
}

/** `HH:MM` из пользовательского ввода/хранилища; битое значение → 09:00. */
export function normalizeNoteReminderTime(value: unknown): string {
  const hm = parseHm(value);
  if (!hm) return DEFAULT_NOTE_REMINDER_TIME;
  return `${String(hm.hour).padStart(2, '0')}:${String(hm.minute).padStart(2, '0')}`;
}

export function emptyFeatureNotifyPrefs(): FeatureNotifyPrefs {
  return { version: 1, notes: false, tasks: false, noteTime: DEFAULT_NOTE_REMINDER_TIME };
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
    };
  } catch {
    return emptyFeatureNotifyPrefs();
  }
}

export function saveFeatureNotifyPrefs(p: FeatureNotifyPrefs): FeatureNotifyPrefs {
  const next: FeatureNotifyPrefs = {
    version: 1,
    notes: p.notes === true,
    tasks: p.tasks === true,
    noteTime: normalizeNoteReminderTime(p.noteTime),
  };
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* quota — останется в памяти вызывающего */
  }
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
  /** true — уведомления приходят в фоне (APK); false — только пока приложение открыто (web/TG). */
  background: boolean;
}

function mapCapPermission(v: unknown): NotifyPermission {
  if (v === 'granted') return 'granted';
  if (v === 'denied') return 'denied';
  return 'prompt';
}

export async function getNotifyCapability(): Promise<NotifyCapability> {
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
  deletedAt?: string | null;
}

export interface DueTaskLike {
  id: string;
  title?: string;
  note?: string;
  date?: string;
  time?: string | null;
  reminder?: string | null;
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
  limit?: number;
}

const TIME_RE = /^(\d{1,2}):(\d{2})$/;

function localDateTimeMs(dateIso: string, hour: number, minute: number): number | null {
  if (!isIsoDate(dateIso)) return null;
  const [y, m, d] = dateIso.split('-').map(Number);
  const t = new Date(y, m - 1, d, hour, minute, 0, 0).getTime();
  return Number.isFinite(t) ? t : null;
}

function parseHm(v: unknown): { hour: number; minute: number } | null {
  if (typeof v !== 'string') return null;
  const m = TIME_RE.exec(v.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

/**
 * Чистое планирование ближайших напоминаний.
 *  • заметка: срок — дата (`YYYY-MM-DD`), напоминание в `noteTime` (по умолчанию 09:00) по местному времени;
 *  • задача: дата + `reminder` (или `time`), выполненные и без времени пропускаются;
 *  • прошедшие моменты не планируются (не «догоняем» пользователя пачкой).
 */
export function planDueNotifications(opts: PlanDueOptions): PlannedDueNotification[] {
  const now = Number.isFinite(opts.now) ? Number(opts.now) : Date.now();
  const limit = Math.max(0, Math.min(200, opts.limit ?? 60));
  const out: PlannedDueNotification[] = [];
  const noteTime = parseHm(opts.noteTime) ?? { hour: 9, minute: 0 };

  if (opts.notesEnabled && Array.isArray(opts.notes)) {
    for (const n of opts.notes) {
      if (!n || !n.id || n.deletedAt) continue;
      const due = typeof n.dueAt === 'string' ? n.dueAt.slice(0, 10) : '';
      if (!due) continue;
      const atMs = localDateTimeMs(due, noteTime.hour, noteTime.minute);
      if (atMs == null || atMs <= now) continue;
      const title = (n.title || '').trim() || 'Заметка со сроком';
      out.push({
        key: `note:${n.id}:${atMs}`,
        source: 'note',
        title: `Заметка: ${title}`.slice(0, 120),
        body: (n.body || '').trim().slice(0, 140) || 'Срок заметки — откройте и проверьте, всё ли сделано',
        atMs,
      });
    }
  }

  if (opts.tasksEnabled && Array.isArray(opts.tasks)) {
    for (const t of opts.tasks) {
      if (!t || !t.id || t.done) continue;
      const date = typeof t.date === 'string' ? t.date.slice(0, 10) : '';
      if (!date) continue;
      const hm = parseHm(t.reminder) || parseHm(t.time);
      if (!hm) continue;
      const atMs = localDateTimeMs(date, hm.hour, hm.minute);
      if (atMs == null || atMs <= now) continue;
      const title = (t.title || '').trim() || 'Задача';
      out.push({
        key: `task:${t.id}:${atMs}`,
        source: 'task',
        title: `Задача: ${title}`.slice(0, 120),
        body: (t.note || '').trim().slice(0, 140) || 'Пора выполнить задачу из календаря',
        atMs,
      });
    }
  }

  out.sort((a, b) => a.atMs - b.atMs || a.key.localeCompare(b.key));
  return out.slice(0, limit);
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

export interface SyncDueResult {
  scheduled: number;
  platform: 'native' | 'web';
  permission: NotifyPermission;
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

/**
 * Отложенная пересборка расписания для частых правок (планер/заметки):
 * несколько сохранений подряд схлопываются в один пересчёт, а не дёргают
 * cancel/schedule нативных уведомлений на каждое изменение.
 */
export function queueDueNotificationSync(delayMs = 350): void {
  try {
    if (queuedSyncTimer) clearTimeout(queuedSyncTimer);
  } catch {
    /* ignore */
  }
  try {
    queuedSyncTimer = setTimeout(
      () => {
        queuedSyncTimer = null;
        void syncDueNotifications().catch(() => undefined);
      },
      Math.max(0, Number(delayMs) || 0),
    );
  } catch {
    void syncDueNotifications().catch(() => undefined);
  }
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
    void syncDueNotifications().catch(() => undefined);
  } else {
    // Мастер выключен, но в хранилище могли остаться id от прерванной
    // пересборки/импорта — снимаем их, чтобы напоминания не всплыли.
    void cancelDueNotifications().catch(() => undefined);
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
  const tracked = readTrackedIds();
  clearWebTimers();

  // Единственный владелец напоминаний о задачах: если тренер включил
  // напоминания в «Неделе» (канал 730000+, he_coach_reminders), core не ставит
  // их повторно в 690000+. Старые tracked id (включая прежние задачи) всё равно
  // снимаются ниже, а заметки продолжают планироваться в своём диапазоне.
  const coachOwnsTasks = prefs.tasks && readCoachReminderSettings(ls()).enabled;
  const notesEnabled = prefs.notes;
  const tasksEnabled = prefs.tasks && !coachOwnsTasks;

  const cancelNative = async () => {
    if (cap.platform !== 'native' || tracked.length === 0) return;
    try {
      const { cancelScheduledReminders } = await import('./native-bridge');
      await cancelScheduledReminders(tracked);
    } catch {
      /* ignore */
    }
    if (epoch === dueSyncEpoch) writeTrackedIds([]);
  };

  if (!master || (!notesEnabled && !tasksEnabled) || !cap.supported || cap.permission !== 'granted') {
    await cancelNative();
    if ((!master || (!notesEnabled && !tasksEnabled)) && epoch === dueSyncEpoch) writeTrackedIds([]);
    return { scheduled: 0, platform: cap.platform, permission: cap.permission };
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

  const planned = planDueNotifications({
    notesEnabled,
    tasksEnabled,
    notes,
    tasks,
    noteTime: prefs.noteTime,
  });

  if (cap.platform === 'native') {
    await cancelNative();
    const ids: number[] = [];
    let scheduled = 0;
    try {
      const bridge = await import('./native-bridge');
      for (let i = 0; i < planned.length; i++) {
        if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled()) {
          // Мастер выключили/отменили, пока шёл синк — не планируем новые id.
          if (ids.length > 0) {
            try {
              await bridge.cancelScheduledReminders(ids);
            } catch {
              /* ignore */
            }
          }
          return { scheduled: 0, platform: 'native', permission: cap.permission };
        }
        const item = planned[i];
        const id = NOTIFY_DUE_ID_BASE + i;
        const ok = await bridge.scheduleLocalNotificationAt(id, item.title, item.body, item.atMs);
        if (ok) {
          ids.push(id);
          scheduled += 1;
        }
      }
    } catch {
      /* ignore */
    }
    if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled()) {
      try {
        const bridge = await import('./native-bridge');
        if (ids.length > 0) await bridge.cancelScheduledReminders(ids);
      } catch {
        /* ignore */
      }
      return { scheduled: 0, platform: 'native', permission: cap.permission };
    }
    writeTrackedIds(ids);
    return { scheduled, platform: 'native', permission: cap.permission };
  }

  // Web/TG: фоновых уведомлений нет — ставим таймеры только на ближайшие 24 ч,
  // пока приложение открыто (честно отражено в UI статуса).
  // Мастер могли выключить/отменить, пока шли await'ы выше — не планируем.
  if (epoch !== dueSyncEpoch || !isMasterNotificationsEnabled()) {
    clearWebTimers();
    return { scheduled: 0, platform: 'web', permission: cap.permission };
  }
  let scheduled = 0;
  const horizon = Date.now() + 24 * 3600 * 1000;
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
  return { scheduled, platform: 'web', permission: cap.permission };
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
    /* ignore */
  }
  // Не затираем tracked ids, если за время await уже стартовал новый синк/отмена.
  if (dueSyncEpoch === myEpoch) writeTrackedIds([]);
}

/** Фиксированные диапазоны id всех пользовательских напоминаний устройства. */
export const PHARMA_REMINDER_IDS: readonly number[] = [0, 1, 2, 3, 4, 5, 6].map((d) => 41000 + d);
export const COACH_REMINDER_IDS: readonly number[] = Array.from({ length: 50 }, (_, i) => 730_000 + i);
/** Таймер отдыха между подходами (SessionPlayer). */
export const REST_TIMER_NOTIFICATION_ID = 8801;

/**
 * Мастер-переключатель «Уведомления» выключен: снимаем ВСЕ диапазоны —
 * взвешивание/еда/тренировка (42000+), инъекции курса (41000+), напоминания
 * тренера (730000+), таймер отдыха (8801) и разовые заметки/задачи (690000+,
 * tracked ids), а также гасим сохранённую настройку напоминаний тренера.
 */
export async function cancelAllUserNotifications(trackedDueOverride?: number[]): Promise<void> {
  const myEpoch = ++dueSyncEpoch;
  let paramsIds: number[] = [];
  try {
    const mod = await import('./reminders');
    paramsIds = mod.allReminderIds();
  } catch {
    paramsIds = [];
  }
  const ids = [...paramsIds, ...PHARMA_REMINDER_IDS, ...COACH_REMINDER_IDS, REST_TIMER_NOTIFICATION_ID];
  try {
    const bridge = await import('./native-bridge');
    await bridge.cancelScheduledReminders(ids);
  } catch {
    /* ignore */
  }
  try {
    const coach = await import('../engines/coach/coach-reminders.engine');
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    const cur = coach.readCoachReminderSettings(storage);
    coach.writeCoachReminderSettings(storage, coach.setCoachRemindersEnabled(cur, false));
  } catch {
    /* ignore */
  }
  await cancelDueNotifications(trackedDueOverride, myEpoch);
  if (dueSyncEpoch === myEpoch) writeTrackedIds([]);
}
