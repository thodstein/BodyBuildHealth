/**
 * profile-reset.ts — единый контур очистки дневников профиля.
 *
 * «Сбросить всё» в ProfileDiariesTab и «Очистить дневники» в ProfileSettingsTab
 * обязаны чистить один и тот же набор: живые записи/архивы/цели/метрики/алерты/
 * настройки дневника веса, черновики `he_draft_*` в обоих хранилищах и активный
 * рутинг в sessionStorage. `he_notify_snooze_v1` — общий для заметок/задач/тренера,
 * поэтому сброс дневников его НЕ трогает; его снимает только «Очистить дневники»
 * в настройках вместе с остальными настройками напоминаний.
 */

export const PROFILE_DIARY_LIVE_KEYS = [
  'he_sleep_diary',
  'he_bp_diary',
  'he_injection_diary',
  'he_symptoms_diary',
  'he_pain_diary',
  'he_neuro_diary',
  'he_acne_diary',
  'he_hemato_diary',
  'he_health_diary',
  'he_weight_log',
  'he_cardio_sessions',
  'he_injection_schedule',
] as const;

/** Ключи, которые удаляются целиком (архивы, цели, метрики, алерты, заметки отчёта). */
export const PROFILE_DIARY_REMOVE_KEYS = [
  'he_weight_log_archive',
  'he_sleep_diary_archive',
  'he_injection_diary_archive',
  'he_health_diary_archive',
  'he_bp_diary_archive',
  'he_cardio_sessions_archive',
  'he_symptom_diary',
  'he_health_diary_migrated_v1',
  'he_health_diary_symptoms_merged_v1',
  'he_diary_goals',
  'he_sleep_goals',
  'he_daily_metrics',
  'he_progress_photos',
  'he_bp_alerts_dismissed',
  'he_comprehensive_report_notes',
] as const;

/**
 * Настройки напоминаний, которые снимает именно «Очистить дневники» в настройках.
 * `he_notify_snooze_v1` общий для заметок/задач/тренера и живёт здесь, а не в
 * дневниковом контуре: обычный сброс дневников чужие snooze не стирает.
 * Напоминания студий/протоколов/единоборств (`he_studio_*`, `he_protocol_*`,
 * `he_combat_reminder_ids_v1`, `he_combat_reminder_settings_v1`,
 * `he_combat_reminder_schedule_v1`) — тоже настройки и состояние уведомлений
 * устройства: снимаются только вместе с остальными настройками напоминаний.
 */
export const PROFILE_DIARY_NOTIFICATION_SETTINGS_KEYS = [
  'he_reminders_v1',
  'he_pharma_remind_v1',
  'he_notify_prefs_v1',
  'he_notify_due_ids_v1',
  'he_ss_reminder_ids_v1',
  'he_studio_reminders_v1',
  'he_studio_reminder_ids_v1',
  'he_protocol_reminders_v1',
  'he_protocol_reminder_ids_v1',
  'he_combat_reminder_ids_v1',
  'he_combat_reminder_settings_v1',
  'he_combat_reminder_schedule_v1',
  'he_notify_snooze_v1',
] as const;

export const PROFILE_ROUTINE_SESSION_KEY = 'he_routine_active';
export const PROFILE_DIARY_SESSION_REMOVE_KEYS = [PROFILE_ROUTINE_SESSION_KEY] as const;
export const PROFILE_DIARY_LOCAL_REMOVE_PREFIXES = ['he_wd_', 'he_draft_'] as const;
export const PROFILE_DIARY_SESSION_REMOVE_PREFIXES = ['he_draft_'] as const;

export interface ProfileDiaryKeySets {
  liveLocalKeys: string[];
  removeLocalKeys: string[];
  removeSessionKeys: string[];
}

export interface ProfileDiaryClearOptions {
  /** Опция «Очистить дневники» в настройках дополнительно снимает prefs/ids напоминаний. */
  includeNotificationSettings?: boolean;
}

export interface ProfileDiaryClearResult {
  failedLocal: string[];
  failedSession: string[];
}

function collectPrefixedKeys(storage: Storage | undefined, prefixes: readonly string[]): string[] {
  const keys: string[] = [];
  if (!storage) return keys;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) keys.push(key);
    }
  } catch {
    /* хранилище недоступно — динамических ключей не видим */
  }
  return keys;
}

function safeStorage(kind: 'local' | 'session'): Storage | undefined {
  try {
    if (kind === 'local') return typeof localStorage !== 'undefined' ? localStorage : undefined;
    return typeof sessionStorage !== 'undefined' ? sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Снимок логических ключей дневникового контура, которые нужно очистить:
 * статические списки + динамические `he_wd_*` / `he_draft_*` и `he_draft_*` в session.
 */
export function collectProfileDiaryKeySets(options: ProfileDiaryClearOptions = {}): ProfileDiaryKeySets {
  const local = new Set<string>(PROFILE_DIARY_REMOVE_KEYS);
  if (options.includeNotificationSettings) {
    for (const key of PROFILE_DIARY_NOTIFICATION_SETTINGS_KEYS) local.add(key);
  }
  for (const key of collectPrefixedKeys(safeStorage('local'), PROFILE_DIARY_LOCAL_REMOVE_PREFIXES)) {
    local.add(key);
  }
  const session = new Set<string>(PROFILE_DIARY_SESSION_REMOVE_KEYS);
  for (const key of collectPrefixedKeys(safeStorage('session'), PROFILE_DIARY_SESSION_REMOVE_PREFIXES)) {
    session.add(key);
  }
  return {
    liveLocalKeys: [...PROFILE_DIARY_LIVE_KEYS],
    removeLocalKeys: [...local],
    removeSessionKeys: [...session],
  };
}

/** Удалить ключи контура из обоих хранилищ с read-back и вернуть не удалённые. */
export function clearProfileDiaryStorage(options: ProfileDiaryClearOptions = {}): ProfileDiaryClearResult {
  const sets = collectProfileDiaryKeySets(options);
  const local = safeStorage('local');
  const session = safeStorage('session');
  const failedLocal: string[] = [];
  const failedSession: string[] = [];
  const localKeys = new Set<string>([...sets.liveLocalKeys, ...sets.removeLocalKeys]);
  // Недоступное/отсутствующее хранилище — честный сбой, а не «всё удалено».
  if (!local) {
    for (const key of localKeys) failedLocal.push(key);
  } else {
    for (const key of localKeys) {
      try {
        local.removeItem(key);
        if (local.getItem(key) !== null) failedLocal.push(key);
      } catch {
        failedLocal.push(key);
      }
    }
  }
  if (!session) {
    for (const key of sets.removeSessionKeys) failedSession.push(key);
  } else {
    for (const key of sets.removeSessionKeys) {
      try {
        session.removeItem(key);
        if (session.getItem(key) !== null) failedSession.push(key);
      } catch {
        failedSession.push(key);
      }
    }
  }
  return { failedLocal, failedSession };
}
