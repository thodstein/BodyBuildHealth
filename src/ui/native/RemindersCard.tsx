/**
 * RemindersCard — напоминания и уведомления (взвешивание, еда, тренировка,
 * заметки со сроком, задачи календаря).
 *
 * Видна на всех платформах: настройки сохраняются везде, но честно показываем,
 * что фоновые локальные уведомления умеет только APK, а web/TG работают, пока
 * приложение открыто. Мастер-переключатель — profile.settings.system.notificationsEnabled.
 * Настройки применяются сразу (как в напоминаниях курса) — отдельной кнопки
 * «Сохранить» нет, чтобы не забыть её нажать.
 */
import React, { useEffect, useRef, useState } from 'react';
import { isDesktopApp } from '../../core/app-platform';
import { NativeIcon } from './NativeIcons';
import {
  cancelScheduledReminders,
  scheduleDailyReminders,
  scheduleWeeklyReminders,
  type DailyReminder,
  type WeeklyReminder,
} from '../../core/native-bridge';
import {
  REMINDER_DAYS_RU,
  allReminderIds,
  defaultReminderPrefs,
  effectiveDailySlots,
  effectiveWeeklySlots,
  loadReminderPrefs,
  saveReminderPrefsChecked,
  summarizeOtherReminderChannels,
  type ReminderPrefs,
} from '../../core/reminders';
import { getProfile, updateProfile, useProfileRefresh, hasStoredProfile } from '../../core/profile-manager';
import {
  cancelAllUserNotifications,
  clearNotifySnooze,
  DEFAULT_NOTE_REMINDER_TIME,
  getNotifyCapability,
  loadFeatureNotifyPrefs,
  NOTIFY_SNOOZE_KEY,
  noteEffectiveReminderHm,
  noteSnoozeKey,
  readNotifySnoozeRaw,
  requestNotifyPermission,
  rescheduleStoredReminderAlarms,
  saveFeatureNotifyPrefsChecked,
  sendTestNotification,
  syncDueNotifications,
  type FeatureNotifyPrefs,
  type NotifyCapability,
  type SyncDueResult,
} from '../../core/notifications';
import { COACH_NOTES_KEY, readCoachNotes } from '../../engines/coach/coach-notes.engine';
import { readCoachReminderSettings } from '../../engines/coach/coach-reminders.engine';
import { ruCount, ruForm } from '../../engines/ru-plural';

const MEAL_TITLES = ['Завтрак', 'Обед', 'Ужин'];
// Дефолты тихих часов (см. DEFAULT_QUIET_START/END в core/notifications). Локально,
// чтобы не тянуть новые именованные экспорты в тесты, мокающие core/notifications.
const QUIET_DEFAULT_START = '22:00';
const QUIET_DEFAULT_END = '08:00';

const timeStyle: React.CSSProperties = {
  minHeight: 44,
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.18)',
  background: 'rgba(0,0,0,0.28)',
  color: '#fff',
  // 16px — без авто-зума/мелкого времени в APK; фокус-кольцо даёт общий :focus-visible.
  fontSize: 16,
  padding: '4px 8px',
  fontVariantNumeric: 'tabular-nums',
};

const actionBtnStyle: React.CSSProperties = {
  minHeight: 44,
  padding: '0 14px',
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,0.18)',
  background: 'rgba(255,255,255,0.08)',
  color: '#fff',
  fontSize: 12.5,
  fontWeight: 800,
  cursor: 'pointer',
};

const Switch: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-disabled={disabled || undefined}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    style={{
      minWidth: 56,
      minHeight: 44,
      padding: 0,
      border: 'none',
      background: 'transparent',
      cursor: disabled ? 'default' : 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      opacity: disabled ? 0.6 : 1,
    }}
  >
    <span
      aria-hidden="true"
      style={{
        width: 48,
        height: 28,
        borderRadius: 999,
        background: checked ? 'var(--accent)' : 'rgba(255,255,255,0.16)',
        position: 'relative',
        display: 'inline-block',
        transition: 'background 0.18s',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: checked ? 23 : 3,
          width: 22,
          height: 22,
          borderRadius: '50%',
          background: '#fff',
          transition: 'left 0.18s',
        }}
      />
    </span>
  </button>
);

function masterEnabledNow(): boolean {
  try {
    const p = getProfile() as any;
    return p?.settings?.system?.notificationsEnabled === true;
  } catch {
    return false;
  }
}

function coachRemindersEnabledNow(): boolean {
  try {
    return readCoachReminderSettings(typeof localStorage !== 'undefined' ? localStorage : null).enabled;
  } catch {
    return false;
  }
}

function notifyMasterChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-notify-master'));
  } catch {
    /* ignore */
  }
}

/**
 * Пересобрать остальные каналы напоминаний (параметры/курс/силовой/ББ/единоборства)
 * после выдачи разрешения. Динамический импорт, чтобы не тянуть новые именованные
 * экспорты в тесты, которые частично мокают core/notifications.
 */
function rescheduleOtherChannels(): void {
  void import('../../core/notifications')
    .then((m) => {
      const fn = (m as { rescheduleStoredReminderAlarms?: () => Promise<unknown> }).rescheduleStoredReminderAlarms;
      return typeof fn === 'function' ? fn() : undefined;
    })
    .catch(() => undefined);
}

/**
 * Смена тихих часов должна пересобрать УЖЕ поставленные легаси-напоминания
 * (параметры 42000+, фарма 41000+, ББ 650000+, СС 640000+, единоборства
 * 660000+, поддержка 43000+), а не оставлять старые времена до перезагрузки.
 * Ошибки каналов гасим, чтобы не ломать UI карточки; на web поддержка — no-op.
 */
function rescheduleQuietDependentChannels(): void {
  void Promise.allSettled([
    Promise.resolve()
      .then(() => rescheduleStoredReminderAlarms())
      .catch(() => undefined),
    import('../../core/support-reminders')
      .then((m) => m.syncSupportDiaryNativeReminders(m.loadSupReminderSettings(), loadFeatureNotifyPrefs()))
      .catch(() => undefined),
  ]);
}

const RU_REMINDERS = ['напоминание', 'напоминания', 'напоминаний'] as const;
const RU_DID_NOT_FIT = ['не поместилось', 'не поместились', 'не поместились'] as const;
const RU_DID_NOT_ENTER = ['не попало', 'не попали', 'не попали'] as const;

function positiveInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

/**
 * Честное предупреждение о срезе по лимиту: если планировщик отбросил часть
 * напоминаний (dueTruncated / coach.truncated), дописываем это к статусу,
 * не выдавая неполное расписание за полное.
 */
function withTruncationWarning(base: string, res: SyncDueResult | null | undefined): string {
  if (!res) return base;
  const parts: string[] = [];
  const due = positiveInt(res.dueTruncated);
  if (due > 0) {
    parts.push(
      `Заметки/задачи: ещё ${ruCount(due, RU_REMINDERS)} ${ruForm(due, RU_DID_NOT_FIT)} в лимит — в план вошли ближайшие`,
    );
  }
  const coach = res.coach;
  const coachTruncated = positiveInt(coach?.truncated);
  if (coachTruncated > 0) {
    const plannedRaw = coach?.planned;
    const planned =
      typeof plannedRaw === 'number' && Number.isFinite(plannedRaw) ? Math.max(0, Math.trunc(plannedRaw)) : 0;
    // На web/TG канал тренера — no-op (фоновой доставки нет): «в плане» не
    // должно читаться как «уже запланировано в системе».
    const isWeb = res.platform === 'web';
    const lead = isWeb ? 'в плане канала' : 'в плане';
    const webNote = isWeb ? '; в браузере фоновые напоминания не ставятся — только пока приложение открыто' : '';
    parts.push(
      `Тренер: ${lead} ${planned} из ${planned + coachTruncated}, ещё ${ruCount(
        coachTruncated,
        RU_REMINDERS,
      )} ${ruForm(coachTruncated, RU_DID_NOT_ENTER)} (лимит или время уже прошло)${webNote}`,
    );
  }
  return parts.length > 0 ? `${base} · ${parts.join(' · ')}` : base;
}

export const RemindersCard: React.FC = () => {
  const profile = useProfileRefresh();
  const masterOn = (profile.settings as any)?.system?.notificationsEnabled === true;
  const controlsDisabled = !masterOn;
  const dimmedRowStyle: React.CSSProperties | undefined = controlsDisabled ? { opacity: 0.55 } : undefined;

  const [prefs, setPrefsState] = useState<ReminderPrefs>(() => loadReminderPrefs() || defaultReminderPrefs());
  const prefsRef = useRef(prefs);
  const [featurePrefs, setFeaturePrefsState] = useState<FeatureNotifyPrefs>(() => loadFeatureNotifyPrefs());
  const featureRef = useRef(featurePrefs);
  // Напоминания тренера читаются из своего ключа: перечитываем при storage/focus/
  // visibilitychange, иначе переключатель задач и статус «дубли не создаются»
  // залипают после смены настройки в «Неделе» тренера.
  const [coachRemindersOn, setCoachRemindersOn] = useState<boolean>(() => coachRemindersEnabledNow());
  const [capability, setCapability] = useState<NotifyCapability | null>(null);
  const capabilityRef = useRef<NotifyCapability | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [featureStatus, setFeatureStatus] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const [masterOffError, setMasterOffError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  // На web/TG канал тренера не забирает задачи (core планирует их сам и при
  // включённом he_coach_reminders) — владение только на native. Пока capability
  // ещё не прочитана (первый кадр), сохраняем прежнее поведение «владеет», чтобы
  // не мигал переключатель; после ответа platform='web' владение снимается.
  const coachOwnsTasks = masterOn && coachRemindersOn && capability?.platform !== 'web';

  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const pendingRef = useRef<ReminderPrefs | null>(null);
  const featureChainRef = useRef<Promise<void>>(Promise.resolve());
  const settingsReturnRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Перечитываем префы и настройку тренера при возврате в приложение/вкладку и
  // изменениях storage (другая вкладка или другой экран): иначе карточка держит
  // значения, прочитанные только при монтировании.
  useEffect(() => {
    const reloadFromStorage = () => {
      if (!mountedRef.current) return;
      const nextPrefs = loadReminderPrefs() || defaultReminderPrefs();
      prefsRef.current = nextPrefs;
      setPrefsState(nextPrefs);
      const nextFeature = loadFeatureNotifyPrefs();
      featureRef.current = nextFeature;
      setFeaturePrefsState(nextFeature);
      setCoachRemindersOn(coachRemindersEnabledNow());
    };
    const handleStorage = () => reloadFromStorage();
    const handleFocus = () => reloadFromStorage();
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      reloadFromStorage();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorage);
      window.addEventListener('focus', handleFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener('focus', handleFocus);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);

  const setPrefs = (next: ReminderPrefs) => {
    prefsRef.current = next;
    setPrefsState(next);
  };

  const refreshCapability = async (): Promise<NotifyCapability | null> => {
    try {
      const c = await getNotifyCapability();
      capabilityRef.current = c;
      if (mountedRef.current) setCapability(c);
      return c;
    } catch {
      return null;
    }
  };

  const syncDueAndUpdateStatus = (suppressPermissionError = false, warning: string | null = null) => {
    featureChainRef.current = featureChainRef.current.then(async () => {
      try {
        const res = await syncDueNotifications();
        if (!mountedRef.current) return;
        const latest = featureRef.current;
        let nextStatus: string | null = null;
        if (!masterEnabledNow()) {
          nextStatus = withTruncationWarning(
            'Напоминания о заметках и задачах не ставятся — мастер-переключатель выключен',
            res,
          );
        } else if (res && res.permission !== 'granted') {
          // При включении мастера разрешение может ещё запрашиваться в
          // applyPrefs — не показываем устаревшую ошибку от гонки; после
          // выдачи разрешения синк повторится и обновит статус.
          if (!suppressPermissionError) {
            nextStatus = withTruncationWarning('Напоминания не поставлены — нет разрешения', res);
          }
        } else if (res && res.scheduled > 0) {
          nextStatus = withTruncationWarning(
            res.platform === 'web'
              ? `Запланировано напоминаний: ${res.scheduled} (пока приложение открыто)`
              : `Запланировано напоминаний: ${res.scheduled}`,
            res,
          );
        } else if (latest.notes || latest.tasks) {
          // Владение задачами канала тренера — только на native; на web/TG
          // core планирует задачи сам (см. notifications.ts).
          if (coachRemindersEnabledNow() && latest.tasks && capabilityRef.current?.platform !== 'web') {
            nextStatus = withTruncationWarning(
              latest.notes
                ? 'Ближайших заметок нет; задачи календаря напоминает «Неделя» тренера — дубли не создаются'
                : 'Задачи календаря напоминает «Неделя» тренера — дубли не создаются',
              res,
            );
          } else {
            nextStatus = withTruncationWarning(
              res?.platform === 'web'
                ? 'Ближайших напоминаний нет — в браузере работают только ближайшие 24 ч, пока приложение открыто'
                : 'Ближайших напоминаний нет',
              res,
            );
          }
        } else {
          nextStatus = withTruncationWarning('Напоминания о заметках и задачах выключены', res);
        }
        if (warning) nextStatus = nextStatus ? `${nextStatus} · ${warning}` : warning;
        if (nextStatus !== null) setFeatureStatus(nextStatus);
      } catch {
        if (mountedRef.current) {
          setFeatureStatus(
            warning ? `Не удалось пересчитать напоминания · ${warning}` : 'Не удалось пересчитать напоминания',
          );
        }
      }
    });
  };

  useEffect(() => {
    void refreshCapability();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Применяем сохранённые параметры при открытии карточки: после импорта профиля
  // или перезагрузки напоминания (42000+) не должны ждать ручного переключения.
  // Без выданного разрешения не пристаём с запросом — его запросит явное действие.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (!masterEnabledNow()) return;
        const c = await getNotifyCapability();
        if (!alive || !mountedRef.current) return;
        if (c && c.supported && c.permission === 'granted') {
          await runApply(prefsRef.current);
        }
      } catch {
        /* ошибки применения покажет сам applyPrefs */
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Возврат из системных настроек Android: перепроверяем разрешение и, если оно
  // выдано, пересобираем расписание (разовые + параметры).
  useEffect(() => {
    const handleReturn = () => {
      if (!settingsReturnRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      settingsReturnRef.current = false;
      void (async () => {
        const c = await refreshCapability();
        if (!mountedRef.current) return;
        if (c?.permission === 'granted') {
          if (masterEnabledNow()) void runApply(prefsRef.current);
          syncDueAndUpdateStatus();
        }
      })();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleReturn);
    if (typeof window !== 'undefined') window.addEventListener('focus', handleReturn);
    return () => {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleReturn);
      if (typeof window !== 'undefined') window.removeEventListener('focus', handleReturn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cancelMasterOff(): Promise<boolean> {
    try {
      const res = await cancelAllUserNotifications();
      return res !== false;
    } catch {
      return false;
    }
  }

  const applyPrefs = async (next: ReminderPrefs) => {
    if (!masterEnabledNow()) {
      const cancelled = await cancelMasterOff();
      if (mountedRef.current) {
        if (cancelled) {
          setMasterOffError(null);
          setStatus('Уведомления выключены');
        } else {
          setMasterOffError(
            'Не удалось снять старые напоминания — они могут всё ещё сработать. Нажмите «Повторить отмену».',
          );
          setStatus(null);
        }
      }
      return;
    }

    let cap = await refreshCapability();
    if (!cap) {
      if (mountedRef.current) setStatus('Не удалось проверить доступность уведомлений');
      return;
    }
    if (!cap.supported) {
      // Текст «браузер не поддерживает уведомления» уже показан в строке статуса возможностей.
      if (mountedRef.current) setStatus(null);
      return;
    }
    let permissionRequested = false;
    if (cap.permission !== 'granted') {
      permissionRequested = true;
      const perm = await requestNotifyPermission();
      cap = { ...cap, permission: perm };
      capabilityRef.current = cap;
      if (mountedRef.current) setCapability(cap);
    }
    if (cap.permission !== 'granted') {
      try {
        await cancelScheduledReminders(allReminderIds());
      } catch {
        /* ignore */
      }
      if (mountedRef.current) {
        // «разрешите в настройках» уже показано в блоке разрешений — не дублируем.
        setStatus('Напоминания не поставлены — нет разрешения');
      }
      return;
    }

    try {
      await cancelScheduledReminders(allReminderIds());
      // Тихие часы применяем сразу: слоты ставим уже эффективными временами,
      // без гонки с пересборкой остальных каналов в rescheduleOtherChannels().
      const quiet = loadFeatureNotifyPrefs();
      const daily: DailyReminder[] = effectiveDailySlots(next, quiet).map((s) =>
        s.kind === 'weigh'
          ? {
              id: s.id,
              hour: s.hour,
              minute: s.minute,
              title: 'Взвешивание',
              body: 'Утреннее взвешивание — запишите вес в дневник',
            }
          : {
              id: s.id,
              hour: s.hour,
              minute: s.minute,
              title: MEAL_TITLES[s.index] || 'Приём пищи',
              body: 'Пора поесть — отметьте приём в дневнике питания',
            },
      );
      const weekly: WeeklyReminder[] = effectiveWeeklySlots(next, quiet).map((s) => ({
        id: s.id,
        weekday: s.weekday,
        hour: s.hour,
        minute: s.minute,
        title: 'Тренировка',
        body: 'Плановая тренировка — не пропустите',
      }));
      const total = daily.length + weekly.length;
      const fromDaily = daily.length > 0 ? await scheduleDailyReminders(daily) : 0;
      const fromWeekly = weekly.length > 0 ? await scheduleWeeklyReminders(weekly) : 0;
      const put = fromDaily + fromWeekly;
      // Мастер включён и разрешение уже выдано (в т.ч. только что получено в
      // applyPrefs) — пересобираем остальные каналы ПОСЛЕ выдачи разрешения.
      rescheduleOtherChannels();
      if (!mountedRef.current) return;
      if (total === 0) {
        setStatus('Напоминания о параметрах выключены');
      } else if (put > 0) {
        setStatus(`Поставлено напоминаний: ${put}`);
      } else {
        setStatus(
          cap.platform === 'native'
            ? isDesktopApp()
              ? 'Напоминания не поставлены — проверьте разрешение уведомлений Windows'
              : 'Напоминания не поставлены — разрешите уведомления в настройках Android'
            : 'В браузере фоновые напоминания недоступны — они работают в APK',
        );
      }
    } catch {
      if (mountedRef.current) setStatus('Не удалось поставить напоминания');
    } finally {
      // Мастер включили при permission='prompt': первый syncDue в toggleMaster
      // мог успеть до запроса разрешения — после выдачи разрешения пересобираем
      // разовые напоминания и обновляем featureStatus.
      if (permissionRequested) syncDueAndUpdateStatus();
    }
  };

  async function runApply(next: ReminderPrefs): Promise<void> {
    if (busyRef.current) {
      pendingRef.current = next;
      return;
    }
    busyRef.current = true;
    if (mountedRef.current) setBusy(true);
    try {
      await applyPrefs(next);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (pending) void runApply(pending);
    }
  }

  const scheduleApply = (next: ReminderPrefs) => {
    if (!masterEnabledNow()) return;
    if (!saveReminderPrefsChecked(next)) {
      if (mountedRef.current) {
        setStatus('Не удалось сохранить настройки напоминаний — изменения не сохранены');
      }
      return;
    }
    setPrefs(next);
    void runApply(next);
  };

  const toggleMaster = () => {
    const next = !masterOn;
    try {
      // Как в ProfileSettingsTab: берём свежие настройки из getProfile, чтобы не было stale closure.
      // На свежей установке не тащим seeded-дефолты в первое сохранение.
      const cur = getProfile() as any;
      const settings = (hasStoredProfile() ? cur.settings || {} : {}) as any;
      const system = { ...(settings.system || {}), notificationsEnabled: next };
      updateProfile({ settings: { ...settings, system } });
    } catch {
      if (mountedRef.current) setStatus('Не удалось сохранить настройку');
      return;
    }
    setTestStatus(null);
    if (!next) {
      setFeatureStatus(null);
      setMasterOffError(null);
      setStatus(null);
    } else {
      setFeatureStatus(null);
      setMasterOffError(null);
      // Включили мастер: если разрешение уже выдано, первичный пересчёт сразу
      // покажет статус. Если разрешение будет запрашиваться в applyPrefs,
      // промежуточный отказ от этого синка не показываем — applyPrefs повторит
      // syncDue после выдачи разрешения и обновит featureStatus.
      syncDueAndUpdateStatus(true);
      // Остальные каналы (параметры/курс/силовой/ББ/единоборства) пересоберутся
      // в applyPrefs после выдачи разрешения — не раньше запроса разрешения.
    }
    notifyMasterChanged();
    // Выключение мастера тоже идёт через runApply → applyPrefs: отмена всех
    // будильников awaited и при сбое показывает честную ошибку с повтором.
    void runApply(prefsRef.current);
  };

  const retryMasterOffCancel = () => {
    setMasterOffError(null);
    void runApply(prefsRef.current);
  };

  const askPermission = async () => {
    try {
      const perm = await requestNotifyPermission();
      const c = await refreshCapability();
      if (c) {
        const nextCap = { ...c, permission: perm };
        capabilityRef.current = nextCap;
        if (mountedRef.current) setCapability(nextCap);
      }
      if (perm === 'granted') {
        void runApply(prefsRef.current);
        // Разрешение появилось — пересобираем и разовые напоминания заметок/задач.
        syncDueAndUpdateStatus();
      } else if (mountedRef.current) {
        setStatus('Напоминания не поставлены — нет разрешения');
      }
    } catch {
      if (mountedRef.current) setStatus('Не удалось запросить разрешение');
    }
  };

  const openSettings = async () => {
    try {
      const bridge = await import('../../core/native-bridge');
      const fn = (bridge as unknown as { openRestAlarmSettings?: () => Promise<boolean> }).openRestAlarmSettings;
      if (typeof fn === 'function') {
        const ok = await fn();
        if (ok) {
          // Ждём возврата в приложение (visibilitychange/focus) — тогда перечитаем разрешение.
          settingsReturnRef.current = true;
        } else if (mountedRef.current) {
          setStatus('Не удалось открыть настройки — откройте настройки приложения вручную');
        }
      } else if (mountedRef.current) {
        setStatus('Не удалось открыть настройки — откройте настройки приложения вручную');
      }
    } catch {
      if (mountedRef.current) {
        setStatus('Не удалось открыть настройки — откройте настройки приложения вручную');
      }
    }
  };

  /**
   * Честное сохранение префов заметок/задач/тихих часов: при сбое хранилища
   * (квота/недоступно) не обновляем состояние и не пересобираем расписание,
   * показываем ошибку — после перезагрузки не будет «тихого отката».
   */
  const persistFeaturePrefs = (next: FeatureNotifyPrefs): FeatureNotifyPrefs | null => {
    let ok = false;
    try {
      ok = saveFeatureNotifyPrefsChecked(next);
    } catch {
      ok = false;
    }
    if (!ok) {
      if (mountedRef.current) {
        setFeatureStatus('Не удалось сохранить параметры напоминаний — изменения не сохранены');
      }
      return null;
    }
    return loadFeatureNotifyPrefs();
  };

  const toggleFeature = (key: 'notes' | 'tasks', value: boolean) => {
    if (!masterEnabledNow()) return;
    // Пока задачи ведёт канал тренера (730000+) на native, не даём включить
    // дубль в core. На web/TG канал тренера — no-op, поэтому переключатель задач
    // остаётся рабочим (как и в notifications.ts).
    if (key === 'tasks' && coachRemindersEnabledNow() && capabilityRef.current?.platform !== 'web') return;
    const cur = loadFeatureNotifyPrefs();
    const saved = persistFeaturePrefs({ ...cur, [key]: value });
    if (!saved) return;
    featureRef.current = saved;
    setFeaturePrefsState(saved);
    setFeatureStatus(null);
    syncDueAndUpdateStatus();
  };

  const setNoteTime = (time: string) => {
    if (!time || !masterEnabledNow()) return;
    const cur = loadFeatureNotifyPrefs();
    const saved = persistFeaturePrefs({ ...cur, noteTime: time });
    if (!saved) return;
    featureRef.current = saved;
    setFeaturePrefsState(saved);
    setFeatureStatus(null);
    // Смена глобального времени: снимаем осиротевшие time-keyed snooze-ключи
    // заметок от старого времени (иначе при возврате времени они «воскреснут»).
    // Ошибки чтения/записи хранилища не глотаем — честно показываем их в статусе.
    const cleanupErrorText = 'Не удалось убрать устаревшее отложенное напоминание — проверьте хранилище.';
    let cleanupWarning: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        // readCoachNotes/readNotifySnoozeRaw внутри глотают ошибку getItem;
        // пробуем прочитать ключи напрямую, чтобы отличить сбой от пустого стора.
        localStorage.getItem(COACH_NOTES_KEY);
        localStorage.getItem(NOTIFY_SNOOZE_KEY);
        const notes = readCoachNotes(localStorage);
        const active = new Set<string>();
        for (const n of notes.items) {
          if (n.deletedAt) continue;
          const due = typeof n.dueAt === 'string' ? n.dueAt.slice(0, 10) : '';
          if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
          active.add(noteSnoozeKey(n.id, due, noteEffectiveReminderHm(n.remindTime, saved.noteTime)));
          active.add(noteSnoozeKey(n.id, due));
        }
        const raw = readNotifySnoozeRaw(localStorage);
        let ok = true;
        for (const key of Object.keys(raw)) {
          if (!key.startsWith('note:') || active.has(key)) continue;
          if (!clearNotifySnooze(key, localStorage)) ok = false;
        }
        if (!ok) cleanupWarning = cleanupErrorText;
      }
    } catch {
      cleanupWarning = cleanupErrorText;
    }
    syncDueAndUpdateStatus(false, cleanupWarning);
  };

  const toggleQuietHours = (value: boolean) => {
    if (!masterEnabledNow()) return;
    const cur = loadFeatureNotifyPrefs();
    const saved = persistFeaturePrefs({
      ...cur,
      quietEnabled: value,
      quietStart: cur.quietStart || QUIET_DEFAULT_START,
      quietEnd: cur.quietEnd || QUIET_DEFAULT_END,
    });
    if (!saved) return;
    featureRef.current = saved;
    setFeaturePrefsState(saved);
    setFeatureStatus(null);
    syncDueAndUpdateStatus();
    rescheduleQuietDependentChannels();
  };

  const setQuietTime = (which: 'quietStart' | 'quietEnd', time: string) => {
    if (!time || !masterEnabledNow()) return;
    const cur = loadFeatureNotifyPrefs();
    const next: FeatureNotifyPrefs = {
      ...cur,
      ...(which === 'quietStart' ? { quietStart: time } : { quietEnd: time }),
    };
    const saved = persistFeaturePrefs(next);
    if (!saved) return;
    featureRef.current = saved;
    setFeaturePrefsState(saved);
    setFeatureStatus(null);
    syncDueAndUpdateStatus();
    rescheduleQuietDependentChannels();
  };

  const testNotification = async () => {
    setTestBusy(true);
    setTestStatus(null);
    try {
      const ok = await sendTestNotification('Health Engine', 'Проверка уведомлений Health Engine');
      if (!mountedRef.current) return;
      setTestStatus(ok ? 'Тестовое уведомление отправлено' : 'Уведомление не показано — разрешите уведомления');
      await refreshCapability();
    } catch {
      if (mountedRef.current) setTestStatus('Не удалось отправить уведомление');
    } finally {
      if (mountedRef.current) setTestBusy(false);
    }
  };

  const toggleDay = (d: number) => {
    const cur = prefsRef.current;
    const days = cur.workout.days.includes(d)
      ? cur.workout.days.filter((x) => x !== d)
      : [...cur.workout.days, d].sort((a, b) => a - b);
    scheduleApply({ ...cur, workout: { ...cur.workout, days } });
  };

  const setMealTime = (i: number, time: string) => {
    if (!time) return;
    const cur = prefsRef.current;
    const times = cur.meals.times.slice(0, 3);
    while (times.length < 3) times.push('12:00');
    times[i] = time;
    scheduleApply({ ...cur, meals: { ...cur.meals, times } });
  };

  const desktopShell = isDesktopApp();
  const capabilityText = !capability
    ? 'проверяю доступность уведомлений…'
    : !capability.supported
      ? capability.platform === 'native'
        ? 'уведомления недоступны на этом устройстве'
        : 'браузер не поддерживает уведомления'
      : capability.platform === 'native'
        ? desktopShell
          ? 'уведомления приходят в фоне — Windows (Планировщик задач)'
          : 'уведомления приходят в фоне — APK'
        : 'работают, пока приложение открыто; фон — в APK';

  const permissionBlocked = masterOn && capability?.supported === true && capability.permission !== 'granted';
  const quietOn = featurePrefs.quietEnabled === true;
  const quietStart = featurePrefs.quietStart || QUIET_DEFAULT_START;
  const quietEnd = featurePrefs.quietEnd || QUIET_DEFAULT_END;
  const otherChannels = summarizeOtherReminderChannels();

  return (
    <div className="native-feature-card" aria-label="Напоминания">
      <div className="native-feature-head">
        <span className="native-feature-icon" style={{ color: 'var(--accent-contrast)' }}>
          <NativeIcon name="bell" size={20} />
        </span>
        <div>
          <div className="native-feature-title">Напоминания</div>
          <div className="native-feature-sub">Взвешивание, приёмы пищи, тренировка, заметки и задачи</div>
        </div>
      </div>

      <div className="native-feature-list">
        <div className="native-feature-row">
          <span className="native-feature-row-icon">
            <NativeIcon name="bell" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Уведомления</div>
            <div className="native-feature-row-desc">Мастер-переключатель всех напоминаний и уведомлений</div>
          </div>
          <Switch checked={masterOn} onChange={toggleMaster} label="Уведомления" />
        </div>

        {!masterOn ? (
          <>
            {masterOffError ? (
              <>
                <div className="native-feature-msg" role="status">
                  {masterOffError}
                </div>
                <div style={{ padding: '4px 0 8px' }}>
                  <button type="button" onClick={retryMasterOffCancel} style={actionBtnStyle}>
                    Повторить отмену
                  </button>
                </div>
              </>
            ) : (
              <div className="native-feature-msg" role="status">
                Уведомления выключены
              </div>
            )}
            <div className="native-feature-row-desc" data-notify="master-off-hint" style={{ padding: '2px 2px 0' }}>
              Параметры ниже недоступны, пока мастер-переключатель выключен — включите уведомления, чтобы менять
              расписание.
            </div>
          </>
        ) : (
          <>
            <div className="native-feature-msg" role="status">
              {capabilityText}
            </div>
            {permissionBlocked && capability && (
              <div style={{ padding: '4px 0 8px' }}>
                <div className="native-feature-row-desc" style={{ marginBottom: 8 }}>
                  {capability.permission === 'denied'
                    ? 'разрешите в настройках — уведомления запрещены'
                    : 'разрешение не выдано — нажмите «Разрешить»'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => void askPermission()} style={actionBtnStyle}>
                    Разрешить
                  </button>
                  {capability.platform === 'native' && !desktopShell && (
                    <button type="button" onClick={() => void openSettings()} style={actionBtnStyle}>
                      Открыть настройки
                    </button>
                  )}
                </div>
              </div>
            )}
            {(status || busy) && (
              <div className="native-feature-msg" role="status">
                {busy ? 'Применяю…' : status}
              </div>
            )}
          </>
        )}

        <div className="native-feature-row" data-disabled={controlsDisabled || undefined} style={dimmedRowStyle}>
          <span className="native-feature-row-icon">
            <NativeIcon name="activity" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Взвешивание утром</div>
            <div className="native-feature-row-desc">Каждый день в выбранное время</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <input
              type="time"
              value={prefs.weigh.time}
              onChange={(e) => {
                const time = e.target.value;
                if (time) scheduleApply({ ...prefsRef.current, weigh: { ...prefsRef.current.weigh, time } });
              }}
              aria-label="Время напоминания о взвешивании"
              disabled={controlsDisabled}
              style={timeStyle}
            />
            <Switch
              checked={prefs.weigh.enabled}
              onChange={(v) => scheduleApply({ ...prefsRef.current, weigh: { ...prefsRef.current.weigh, enabled: v } })}
              label="Включить напоминание о взвешивании"
              disabled={controlsDisabled}
            />
          </div>
        </div>

        <div
          className="native-feature-row"
          data-disabled={controlsDisabled || undefined}
          style={{ alignItems: 'flex-start', ...(dimmedRowStyle ?? {}) }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="bowl" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Приёмы пищи</div>
            <div className="native-feature-row-desc">Завтрак, обед и ужин по своему времени</div>
            {prefs.meals.enabled && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {MEAL_TITLES.map((label, i) => (
                  <label
                    key={label}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, opacity: 0.85 }}
                  >
                    <span>{label}</span>
                    <input
                      type="time"
                      value={prefs.meals.times[i] || '12:00'}
                      onChange={(e) => setMealTime(i, e.target.value)}
                      aria-label={`Время: ${label}`}
                      disabled={controlsDisabled}
                      style={timeStyle}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
          <Switch
            checked={prefs.meals.enabled}
            onChange={(v) => scheduleApply({ ...prefsRef.current, meals: { ...prefsRef.current.meals, enabled: v } })}
            label="Включить напоминания о приёмах пищи"
            disabled={controlsDisabled}
          />
        </div>

        <div
          className="native-feature-row"
          data-disabled={controlsDisabled || undefined}
          style={{ alignItems: 'flex-start', ...(dimmedRowStyle ?? {}) }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="dumbbell" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Тренировка</div>
            <div className="native-feature-row-desc">В выбранные дни недели</div>
            {prefs.workout.enabled && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                {REMINDER_DAYS_RU.map((label, d) => {
                  const on = prefs.workout.days.includes(d);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleDay(d)}
                      aria-pressed={on}
                      aria-label={`Тренировка в ${label}`}
                      disabled={controlsDisabled}
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: controlsDisabled ? 'default' : 'pointer',
                        opacity: controlsDisabled ? 0.6 : 1,
                        color: on ? 'var(--accent-contrast)' : '#fff',
                        background: on ? 'var(--accent)' : 'rgba(255,255,255,0.08)',
                        border: on ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.18)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
                <input
                  type="time"
                  value={prefs.workout.time}
                  onChange={(e) => {
                    const time = e.target.value;
                    if (time) scheduleApply({ ...prefsRef.current, workout: { ...prefsRef.current.workout, time } });
                  }}
                  aria-label="Время напоминания о тренировке"
                  disabled={controlsDisabled}
                  style={{ ...timeStyle, marginLeft: 4 }}
                />
              </div>
            )}
          </div>
          <Switch
            checked={prefs.workout.enabled}
            onChange={(v) =>
              scheduleApply({ ...prefsRef.current, workout: { ...prefsRef.current.workout, enabled: v } })
            }
            label="Включить напоминания о тренировках"
            disabled={controlsDisabled}
          />
        </div>

        <div className="native-feature-row" data-disabled={controlsDisabled || undefined} style={dimmedRowStyle}>
          <span className="native-feature-row-icon">
            <NativeIcon name="notebook" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Заметки со сроком</div>
            <div className="native-feature-row-desc">
              Напомнить в день срока — в своё время заметки или в общее по умолчанию
            </div>
            {featurePrefs.notes && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, opacity: 0.85 }}>
                  <span>По умолчанию</span>
                  <input
                    type="time"
                    value={featurePrefs.noteTime || DEFAULT_NOTE_REMINDER_TIME}
                    onChange={(e) => setNoteTime(e.target.value)}
                    aria-label="Время напоминания о заметке"
                    aria-describedby="note-time-default-hint"
                    disabled={controlsDisabled}
                    style={timeStyle}
                  />
                </label>
                <div
                  id="note-time-default-hint"
                  className="native-feature-row-desc"
                  data-note-time-hint
                  style={{ flexBasis: '100%' }}
                >
                  Время напоминаний заметок по умолчанию (если у заметки не задано своё)
                </div>
              </div>
            )}
          </div>
          <Switch
            checked={featurePrefs.notes}
            onChange={(v) => toggleFeature('notes', v)}
            label="Заметки со сроком"
            disabled={controlsDisabled}
          />
        </div>

        <div
          className="native-feature-row"
          data-disabled={controlsDisabled || undefined}
          data-coach-owned={coachOwnsTasks || undefined}
          style={dimmedRowStyle}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="clock" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Задачи календаря</div>
            <div className="native-feature-row-desc">
              {coachOwnsTasks
                ? 'Сейчас задачи напоминает «Неделя» тренера — дубли не создаются. Переключатель снова заработает после выключения напоминаний там.'
                : 'Напомнить в дату и время задачи планера'}
            </div>
          </div>
          <Switch
            checked={featurePrefs.tasks}
            onChange={(v) => toggleFeature('tasks', v)}
            label="Задачи календаря"
            disabled={controlsDisabled || coachOwnsTasks}
          />
        </div>

        <div
          className="native-feature-row"
          data-disabled={controlsDisabled || undefined}
          data-quiet-hours={quietOn ? 'on' : 'off'}
          style={{ alignItems: 'flex-start', ...(dimmedRowStyle ?? {}) }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="moon" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Тихие часы</div>
            <div className="native-feature-row-desc">
              Заметки со сроком и задачи календаря, время которых попадает в интервал, переносятся на время окончания.
              Параметры по времени и канал тренера не сдвигаются.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, opacity: 0.85 }}>
                <span>С</span>
                <input
                  type="time"
                  value={quietStart}
                  onChange={(e) => setQuietTime('quietStart', e.target.value)}
                  aria-label="Начало тихих часов"
                  disabled={controlsDisabled}
                  style={timeStyle}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, opacity: 0.85 }}>
                <span>До</span>
                <input
                  type="time"
                  value={quietEnd}
                  onChange={(e) => setQuietTime('quietEnd', e.target.value)}
                  aria-label="Конец тихих часов"
                  disabled={controlsDisabled}
                  style={timeStyle}
                />
              </label>
            </div>
            {quietOn && quietStart === quietEnd && (
              <div className="native-feature-row-desc" data-quiet-hours-hint style={{ marginTop: 4 }}>
                Начало и конец совпадают — перенос не применяется
              </div>
            )}
          </div>
          <Switch
            checked={quietOn}
            onChange={(v) => toggleQuietHours(v)}
            label="Тихие часы"
            disabled={controlsDisabled}
          />
        </div>

        {featureStatus && (
          <div className="native-feature-msg" role="status">
            {featureStatus}
          </div>
        )}

        <div className="native-feature-row-desc" data-other-channels="heading" style={{ padding: '4px 2px 0' }}>
          Другие каналы напоминаний — только статус, управление в разделах
          {!masterOn ? ' · мастер уведомлений выключен, напоминания не сработают' : ''}
        </div>

        <div
          className="native-feature-row"
          data-other-channel="pharma"
          style={{ minHeight: 44, alignItems: 'flex-start' }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="pill" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Курс: дни инъекций</div>
            <div className="native-feature-row-desc">
              {otherChannels.pharma.enabled
                ? otherChannels.pharma.days > 0
                  ? `В настройках включены: ${otherChannels.pharma.days} дн. в ${otherChannels.pharma.time}`
                  : 'В настройках включены, но дни не выбраны — напоминания не ставятся'
                : 'Выключены'}
              {' · управление в разделе «Фарма»'}
            </div>
          </div>
        </div>

        <div
          className="native-feature-row"
          data-other-channel="supplements"
          style={{ minHeight: 44, alignItems: 'flex-start' }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="leaf" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Добавки (БАДы)</div>
            <div className="native-feature-row-desc">
              {otherChannels.supplements.enabled
                ? `Включено: ${otherChannels.supplements.count} (${otherChannels.supplements.times.join(', ')}) · пока приложение открыто`
                : 'Выключены'}
              {' · управление в разделе «БАДы»'}
            </div>
          </div>
        </div>

        <div
          className="native-feature-row"
          data-other-channel="injections"
          style={{ minHeight: 44, alignItems: 'flex-start' }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="syringe" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Расписание инъекций</div>
            <div className="native-feature-row-desc">
              {otherChannels.injections.active > 0
                ? `Активных пунктов: ${otherChannels.injections.active} · сегодня: ${otherChannels.injections.dueToday} · пропущено за 7 дней: ${otherChannels.injections.missed}`
                : 'Расписание не задано'}
              {' · управление в дневнике инъекций'}
            </div>
          </div>
        </div>

        <div
          className="native-feature-row"
          data-other-channel="lab-orders"
          style={{ minHeight: 44, alignItems: 'flex-start' }}
        >
          <span className="native-feature-row-icon">
            <NativeIcon name="flask" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Назначения анализов</div>
            <div className="native-feature-row-desc">
              {otherChannels.labOrders.open > 0
                ? `Открыто: ${otherChannels.labOrders.open}${
                    otherChannels.labOrders.overdue > 0 ? ` · просрочено: ${otherChannels.labOrders.overdue}` : ''
                  }`
                : 'Открытых назначений нет'}
              {' · управление в разделе «Тренер»'}
            </div>
          </div>
        </div>

        {otherChannels.coachTasks.enabled && (
          <div
            className="native-feature-row"
            data-other-channel="coach-tasks"
            style={{ minHeight: 44, alignItems: 'flex-start' }}
          >
            <span className="native-feature-row-icon">
              <NativeIcon name="clock" size={15} />
            </span>
            <div className="native-feature-row-body">
              <div className="native-feature-row-name">Задачи тренера («Неделя»)</div>
              <div className="native-feature-row-desc">
                Напоминания о задачах включены в «Неделе» тренера — дубли не создаются · управление там же
              </div>
            </div>
          </div>
        )}

        {otherChannels.strengthSport.scheduled > 0 && (
          <div
            className="native-feature-row"
            data-other-channel="strength-sport"
            style={{ minHeight: 44, alignItems: 'flex-start' }}
          >
            <span className="native-feature-row-icon">
              <NativeIcon name="dumbbell" size={15} />
            </span>
            <div className="native-feature-row-body">
              <div className="native-feature-row-name">Силовой план</div>
              <div className="native-feature-row-desc">
                Запланировано напоминаний: {otherChannels.strengthSport.scheduled} · управление в разделе силового плана
              </div>
            </div>
          </div>
        )}

        <div className="native-feature-row">
          <span className="native-feature-row-icon">
            <NativeIcon name="zap" size={15} />
          </span>
          <div className="native-feature-row-body">
            <div className="native-feature-row-name">Проверка уведомлений</div>
            <div className="native-feature-row-desc">Показать тестовое уведомление сейчас</div>
          </div>
          <button
            type="button"
            onClick={() => void testNotification()}
            disabled={testBusy}
            aria-label="Проверить уведомление"
            style={{ ...actionBtnStyle, opacity: testBusy ? 0.6 : 1 }}
          >
            {testBusy ? '…' : 'Проверить уведомление'}
          </button>
        </div>
      </div>

      {testStatus && (
        <div className="native-feature-msg" role="status">
          {testStatus}
        </div>
      )}
    </div>
  );
};
