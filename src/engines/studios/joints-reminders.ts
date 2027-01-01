/**
 * joints-reminders.ts — JT W11 (SX-14): локальные напоминания студии «Суставы».
 *
 * Настройки в `he_joints_reminders_v1` (3 напоминания: чек-ин боли, повторная проверка,
 * повторный анализ движения). Расписание считается локально (без сервера); фактическую
 * доставку выполняет платформа (native- bridge) или UI (in-app баннер), движок только
 * хранит настройки и вычисляет ближайшее время. Уважает выключенные напоминания.
 */
export const JOINTS_REMINDERS_KEY = 'he_joints_reminders_v1';

export type JointsReminderKind = 'pain_checkin' | 'recheck' | 'movement';

export interface JointsReminderSetting {
  kind: JointsReminderKind;
  enabled: boolean;
  /** Время дня HH:MM (локально). */
  time: string;
  /** Каждые N дней (1–30). */
  everyDays: number;
  lastDoneDate?: string;
}

export const JOINTS_REMINDER_DEFS: Array<{ kind: JointsReminderKind; ru: string; en: string }> = [
  { kind: 'pain_checkin', ru: 'Чек-ин боли в дневнике', en: 'Pain check-in in the diary' },
  { kind: 'recheck', ru: 'Повторная проверка (4 шага)', en: 'Repeat the 4-step check' },
  { kind: 'movement', ru: 'Повторный анализ движения', en: 'Repeat movement analysis' },
];

const DEFAULTS: Record<JointsReminderKind, JointsReminderSetting> = {
  pain_checkin: { kind: 'pain_checkin', enabled: false, time: '19:00', everyDays: 3 },
  recheck: { kind: 'recheck', enabled: false, time: '10:00', everyDays: 14 },
  movement: { kind: 'movement', enabled: false, time: '18:00', everyDays: 14 },
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidReminderTime(v: unknown): v is string {
  return typeof v === 'string' && TIME_RE.test(v);
}

function cleanSetting(kind: JointsReminderKind, raw: unknown): JointsReminderSetting {
  const def = DEFAULTS[kind];
  if (!raw || typeof raw !== 'object') return { ...def };
  const r = raw as Record<string, unknown>;
  const out: JointsReminderSetting = {
    kind,
    enabled: r.enabled === true,
    time: isValidReminderTime(r.time) ? r.time : def.time,
    everyDays:
      typeof r.everyDays === 'number' && Number.isFinite(r.everyDays)
        ? Math.max(1, Math.min(30, Math.round(r.everyDays)))
        : def.everyDays,
  };
  if (typeof r.lastDoneDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastDoneDate))
    out.lastDoneDate = r.lastDoneDate;
  return out;
}

export function loadJointsReminders(): JointsReminderSetting[] {
  let parsed: unknown = null;
  try {
    if (typeof localStorage === 'undefined') return JOINTS_REMINDER_DEFS.map((d) => ({ ...DEFAULTS[d.kind] }));
    const raw = localStorage.getItem(JOINTS_REMINDERS_KEY);
    if (raw) parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const byKind = new Map<JointsReminderKind, unknown>();
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item === 'object') {
        const k = (item as { kind?: unknown }).kind;
        if (typeof k === 'string') byKind.set(k as JointsReminderKind, item);
      }
    }
  }
  return JOINTS_REMINDER_DEFS.map((d) => cleanSetting(d.kind, byKind.get(d.kind)));
}

export function saveJointsReminders(list: JointsReminderSetting[]): JointsReminderSetting[] {
  const cleaned = JOINTS_REMINDER_DEFS.map((d) =>
    cleanSetting(
      d.kind,
      list.find((s) => s.kind === d.kind),
    ),
  );
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(JOINTS_REMINDERS_KEY, JSON.stringify(cleaned));
  } catch {
    /* квота/приватный режим */
  }
  return cleaned;
}

/** Изменить одно напоминание (merge) и сохранить. */
export function updateJointsReminder(
  kind: JointsReminderKind,
  patch: Partial<Pick<JointsReminderSetting, 'enabled' | 'time' | 'everyDays' | 'lastDoneDate'>>,
): JointsReminderSetting[] {
  const list = loadJointsReminders();
  const next = list.map((s) => (s.kind === kind ? cleanSetting(kind, { ...s, ...patch }) : s));
  return saveJointsReminders(next);
}

/** Отметить выполнение сегодня (сдвигает следующее напоминание). */
export function markJointsReminderDone(kind: JointsReminderKind, dateIso: string): JointsReminderSetting[] {
  return updateJointsReminder(kind, { lastDoneDate: dateIso });
}

function parseDay(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

function formatDay(utcDays: number): string {
  const d = new Date(utcDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Следующее срабатывание напоминания (ISO-место-время `YYYY-MM-DDTHH:MM`), либо null:
 *  - выключено → null;
 *  - нет lastDoneDate → сегодня в указанное время, если оно ещё не прошло, иначе завтра;
 *  - есть lastDoneDate → lastDoneDate + everyDays в указанное время (если в прошлом — сегодня/завтра).
 */
export function nextJointsReminderAt(setting: JointsReminderSetting, todayIso: string, nowHm?: string): string | null {
  if (!setting.enabled) return null;
  const today = parseDay(todayIso);
  if (!Number.isFinite(today)) return null;
  const now = nowHm && TIME_RE.test(nowHm) ? nowHm : '00:00';
  let targetDay = today;
  if (setting.lastDoneDate) {
    const last = parseDay(setting.lastDoneDate);
    if (Number.isFinite(last)) {
      targetDay = last + setting.everyDays;
      if (targetDay < today) targetDay = today;
    }
  }
  let candidate = `${formatDay(targetDay)}T${setting.time}`;
  if (targetDay === today && setting.time <= now) {
    candidate = `${formatDay(today + 1)}T${setting.time}`;
  }
  return candidate;
}

/** Все активные ближайшие напоминания по возрастанию времени. */
export function upcomingJointsReminders(
  todayIso: string,
  nowHm?: string,
): Array<{ setting: JointsReminderSetting; at: string }> {
  const out: Array<{ setting: JointsReminderSetting; at: string }> = [];
  for (const s of loadJointsReminders()) {
    const at = nextJointsReminderAt(s, todayIso, nowHm);
    if (at) out.push({ setting: s, at });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
