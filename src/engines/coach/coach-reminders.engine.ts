/**
 * coach-reminders.engine.ts — настройка напоминаний тренера (opt-in).
 *
 * Почему отдельный ключ и почему он УСТРОЙСТВЕННЫЙ (`he_coach_*`): напоминания
 * ставит телефон, на котором открыт профиль. Они не часть данных атлета и не
 * должны переключаться вместе с пространством — иначе, войдя в данные ученика,
 * тренер выключил бы себе напоминания.
 *
 * По умолчанию выключено: приложение не имеет права ставить уведомления без
 * явного согласия. Никакого «мы решили за вас».
 */
export const COACH_REMINDERS_KEY = 'he_coach_reminders';

export interface CoachReminderSettings {
  version: 1;
  /** true — тренер сам включил напоминания о задачах со временем. */
  enabled: boolean;
  /** Когда включено (ISO-событие), для честной подписи «включено …». */
  enabledAt: string | null;
}

export function emptyCoachReminderSettings(): CoachReminderSettings {
  return { version: 1, enabled: false, enabledAt: null };
}

export function parseCoachReminderSettings(raw: string | null | undefined): CoachReminderSettings {
  if (!raw) return emptyCoachReminderSettings();
  try {
    const parsed = JSON.parse(raw) as Partial<CoachReminderSettings> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return emptyCoachReminderSettings();
    }
    const enabled = parsed.enabled === true;
    return {
      version: 1,
      enabled,
      enabledAt: enabled && typeof parsed.enabledAt === 'string' ? parsed.enabledAt : null,
    };
  } catch {
    return emptyCoachReminderSettings();
  }
}

export function readCoachReminderSettings(
  storage: { getItem?: (k: string) => string | null } | null | undefined,
): CoachReminderSettings {
  if (!storage || typeof storage.getItem !== 'function') return emptyCoachReminderSettings();
  try {
    return parseCoachReminderSettings(storage.getItem(COACH_REMINDERS_KEY));
  } catch {
    return emptyCoachReminderSettings();
  }
}

/**
 * Запись с проверкой чтением: true только если хранилище приняло ровно то,
 * что записали. При частичной записи прежнее значение восстанавливается
 * best-effort; если прочитать его не удалось, ключ снимается.
 */
export function writeCoachReminderSettingsChecked(
  storage:
    | {
        getItem?: (k: string) => string | null;
        setItem?: (k: string, v: string) => void;
        removeItem?: (k: string) => void;
      }
    | null
    | undefined,
  settings: CoachReminderSettings,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const setItem = storage.setItem.bind(storage);
  const getItem = typeof storage.getItem === 'function' ? storage.getItem.bind(storage) : null;
  const removeItem = typeof storage.removeItem === 'function' ? storage.removeItem.bind(storage) : null;
  const payload = JSON.stringify(settings);
  let prev: string | null = null;
  let prevKnown = false;
  if (getItem) {
    try {
      prev = getItem(COACH_REMINDERS_KEY) ?? null;
      prevKnown = true;
    } catch {
      prevKnown = false;
    }
  }
  const restorePrevious = () => {
    try {
      if (!prevKnown) {
        removeItem?.(COACH_REMINDERS_KEY);
        return;
      }
      let cur: string | null | undefined;
      try {
        cur = getItem ? (getItem(COACH_REMINDERS_KEY) ?? null) : undefined;
      } catch {
        cur = undefined;
      }
      if (cur === prev) return;
      if (prev === null) removeItem?.(COACH_REMINDERS_KEY);
      else setItem(COACH_REMINDERS_KEY, prev);
    } catch {
      /* восстановление — best-effort */
    }
  };
  try {
    setItem(COACH_REMINDERS_KEY, payload);
  } catch {
    restorePrevious();
    return false;
  }
  if (!getItem) return false;
  let after: string | null;
  try {
    after = getItem(COACH_REMINDERS_KEY) ?? null;
  } catch {
    restorePrevious();
    return false;
  }
  if (after !== payload) {
    restorePrevious();
    return false;
  }
  return true;
}

/** Совместимая обёртка: старые вызовы не знают про квоту и проверку чтением. */
export function writeCoachReminderSettings(
  storage: { setItem?: (k: string, v: string) => void } | null | undefined,
  settings: CoachReminderSettings,
): CoachReminderSettings {
  writeCoachReminderSettingsChecked(storage, settings);
  return settings;
}

export function setCoachRemindersEnabled(
  settings: CoachReminderSettings,
  enabled: boolean,
  opts: { now?: string } = {},
): CoachReminderSettings {
  return {
    version: 1,
    enabled,
    enabledAt: enabled ? (opts.now ?? new Date().toISOString()) : null,
  };
}
